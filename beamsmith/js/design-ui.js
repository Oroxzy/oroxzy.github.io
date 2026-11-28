// Bemessungskarte wie in der Desktop-App BeamSmith: Träger (Profilbibliothek, Momentennachweis M_d ≤ M_R bzw.
// M_d ≤ M_Rd) und Stütze (Stützenfinder, Knicken um y und z) in Stahl und Holz. Die Rechnung steht in bemessung.js;
// die Profiltabellen werden erst beim ersten Gebrauch nachgeladen (data/profiles.js, data/c4.js).
// Der Lösungsweg hat dieselbe Form wie in StatiCulator Web (shared/steps.js): Schritte 1 … n, Formelzeichen wie im
// Unterricht, am Schluss der Schritt „Nachweis“ mit  M_d / M_R = … < 1.0.
import {
  buildLibrary, beamCandidates, columnCandidates, beamFilterOptions, columnFilterOptions, beamFilterContext,
  columnFilterContext, BEAM_PRESETS, EULER_CASES, EXPOSURES, LOAD_FACTOR, MOMENT_FACTOR,
  EPS, effectiveArea, inertia, selfWeight, elasticModulus, elasticSectionModulus,
} from './bemessung.js';
import { solve } from './statik.js';
import {
  step as baseStep, eq, res, note, given, eqSrc, givenSrc, resSrc, why, unit, underlined, checkMark, proofLine, proofStep, designHead,
} from '../shared/steps.js';
import { c4Page, c5Page, hbtPage } from '../shared/sources.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
import { termsBox } from './design-terms.js';
import { enhanceSteps } from '../shared/step-list.js';
import { fixed, escapeHtml, parseNumber, plain } from '../shared/format.js';

// Holzfestigkeiten aus den Holzbautabellen: f_m,d (und f_v,d) von Brettschichtholz mit Seite (sources.js), alles
// andere (f_c,0,d, E, Vollholz) ohne belegte Seite nur „HBT“
const HBT_PLAIN = { book: 'HBT', page: null, what: 'Bemessungswerte der Festigkeiten' };
const hbtStrength = (grade) => hbtPage('strength', grade) || HBT_PLAIN;

const $ = (id) => document.getElementById(id);

// Lastfaktor γ_F des Trägernachweises: 1.5 wie in der Desktop-App, ausser eine Desktop-Datei gibt in
// „integration.profileDemandFactor“ einen eigenen Wert vor (BeamModel.ProfileDemandFactor)
function loadFactor() {
  const model = ctx && ctx.getModel ? ctx.getModel() : null;
  const f = model && model.profileFactor;
  return typeof f === 'number' && Number.isFinite(f) && f > 0 && f <= 10 ? f : LOAD_FACTOR;
}

let data = null; // { library, c4 }
let loading = null;
let ctx = null; // { getDesign, getLast, getDecimals, getExplain, getLayout, getEnabled, setEnabled, onChange, getModel, applyProfile }
let explainOn = false; // Erklärmodus des Lösungswegs: „Warum?“-Boxen auch in der Bemessung
let supportSignature = ''; // Lager mit Auflagerkraft im Formular der Stütze (Formular passt sich an)
let applyTarget = null; // gewähltes Trägerprofil für „Profil übernehmen“

function ensureData() {
  if (data) return true;
  if (!loading) {
    loading = Promise.all([import('../data/profiles.js'), import('../data/c4.js')])
      .then(([profiles, c4]) => {
        data = { library: buildLibrary(profiles.PROFILES, profiles.SOURCES), c4: { GRIDS: c4.GRIDS, TABLE: c4.TABLE } };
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
    // Träger (Profilbibliothek): Verwendung, Filter, Achse, 2x Profil, Eigengewicht, Nachweis MR/Md bzw. MRd/MEd
    beam: {
      preset: 'beam', category: '', family: 'IPE', grade: 'S235', search: '',
      axis: 'y', double: false, selfWeight: false, mode: 'mr', onlyFit: true, profile: '',
    },
    // Stütze (Stützenfinder): N_Ed aus einem Auflager (R_k · γ_F) oder von Hand, Länge, Eulerfall, Filter, Witterung
    column: {
      source: 'support', support: '', gamma: 1.5, N: null, L: 3, euler: 2,
      category: '', family: 'HEB', grade: 'S235', search: '', exposure: 0, onlyFit: true, profile: '',
    },
  };
}

const num = (value, min, max, fallback) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback);
const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
const text = (value, max = 60) => (typeof value === 'string' ? value.slice(0, max) : '');

export function sanitizeDesign(raw) {
  const d = defaultDesign();
  if (!raw || typeof raw !== 'object') return d;
  d.tab = pick(raw.tab, ['beam', 'column'], 'beam');
  const b = raw.beam && typeof raw.beam === 'object' ? raw.beam : {};
  Object.assign(d.beam, {
    preset: pick(b.preset, BEAM_PRESETS.map((p) => p.id), 'beam'),
    category: typeof b.category === 'string' ? text(b.category, 40) : d.beam.category,
    family: typeof b.family === 'string' ? text(b.family, 40) : d.beam.family,
    grade: typeof b.grade === 'string' ? text(b.grade, 12) : d.beam.grade,
    search: text(b.search, 40),
    axis: pick(b.axis, ['y', 'z'], 'y'),
    double: b.double === true,
    selfWeight: b.selfWeight === true,
    mode: pick(b.mode, ['mr', 'mrd'], 'mr'),
    onlyFit: b.onlyFit !== false,
    profile: text(b.profile, 80),
  });
  const c = raw.column && typeof raw.column === 'object' ? raw.column : {};
  // Zustand der früheren Bemessungskarte (mit „material“): dort war gamma der Lastbeiwert γ_F = 1 der Bemessungswerte
  const legacy = 'material' in c;
  Object.assign(d.column, {
    source: c.source === 'manual' || (c.source === 'direct' && typeof c.N === 'number') ? 'manual' : 'support',
    support: legacy ? '' : text(c.support, 20),
    gamma: legacy ? 1.5 : num(c.gamma, 0.01, 10, 1.5),
    N: num(c.N, 1e-9, 1e7, null),
    L: num(c.L, 0.01, 200, 3),
    euler: pick(c.euler, EULER_CASES.map((e) => e.id), 2),
    category: typeof c.category === 'string' ? text(c.category, 40) : d.column.category,
    family: typeof c.family === 'string' ? text(c.family, 40) : d.column.family,
    grade: typeof c.grade === 'string' ? text(c.grade, 12) : d.column.grade,
    search: text(c.search, 40),
    exposure: pick(c.exposure, EXPOSURES.map((e) => e.id), 0),
    onlyFit: c.onlyFit !== false,
    profile: text(c.profile, 80),
  });
  return d;
}

// ---------- Zahlen (wie FormatDetailNumber der Desktop-App) ----------

const shown = () => Math.max(1, Math.min(5, Math.round(ctx && ctx.getDecimals ? ctx.getDecimals() : 2)));

// Anzeigestellen, mindestens min, abschliessende Nullen weg
function det(value, min = 0) {
  if (!Number.isFinite(value)) return '–';
  let s = fixed(value, Math.min(6, Math.max(shown(), min)));
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}
// Beiwerte (1.5, 1.05): so viele Stellen wie der Wert braucht, mindestens zwei
function factor(value) {
  let d = 2;
  while (d < 5 && Math.abs(value * 10 ** d - Math.round(value * 10 ** d)) > 1e-6) d++;
  return det(value, d);
}
// FormatDetailMathNumber: sehr kleine Werte als a · 10^n statt „0“
function mathNum(value, min = 0) {
  const s = det(value, min);
  if (value === 0 || s !== '0') return s;
  let scaled = Math.abs(value);
  let exponent = 0;
  while (scaled > 0 && scaled < 1) { scaled *= 10; exponent--; }
  while (scaled >= 10) { scaled /= 10; exponent++; }
  return `${value < 0 ? '-' : ''}${det(scaled)}\\cdot10^{${exponent}}`;
}
// Ausnutzung in Prozent: knapp über 100 % als „> 100“
function pct(eta) {
  const p = eta * 100;
  const scale = 10 ** shown();
  if (eta > 1 && Math.round(p * scale) / scale <= 100) return `> ${det(100)}`;
  return det(p);
}
// in Formeln: lange Zahlen in Dreiergruppen
function tn(value, min = 0) {
  const s = typeof value === 'string' ? value : det(value, min);
  const m = s.match(/^(-?)(\d+)(\.\d+)?$/);
  if (!m || m[2].length < 5) return s;
  return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, '\\,') + (m[3] || '');
}
// Tabellenwerte (FormatProfileNumber / FormatValue)
const t3 = (value) => {
  if (!(value > 0)) return '';
  const text = Math.abs(value - Math.round(value)) < 1e-7 ? fixed(value, 0) : fixed(value, 3).replace(/0+$/, '').replace(/\.$/, '');
  const [int, dec] = text.split('.');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + (dec ? `.${dec}` : '');
};

// ---------- Formular ----------

function inputField(path, labelText, value, opts = {}) {
  const kind = opts.text ? ' data-kind="text"' : ' inputmode="decimal"';
  const shownValue = opts.text ? value || '' : plain(value);
  return `<label class="d-field"><span>${labelText}</span><span class="d-in"><input type="text"${kind} autocomplete="off" data-d="${path}" value="${escapeHtml(shownValue)}"${opts.placeholder ? ` placeholder="${escapeHtml(opts.placeholder)}"` : ''}${opts.wide ? ' style="width:130px"' : ''}>${opts.unit ? `<em>${opts.unit}</em>` : ''}</span></label>`;
}

function selectField(path, labelText, options, value, opts = {}) {
  const list = options.map(([v, t]) => `<option value="${escapeHtml(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
  return `<label class="d-field"${opts.title ? ` title="${escapeHtml(opts.title)}"` : ''}><span>${labelText}</span><select data-d="${path}"${opts.disabled ? ' disabled' : ''}>${list}</select></label>`;
}

function checkField(path, labelText, checked, title = '', disabled = false) {
  return `<label class="d-check"${title ? ` title="${escapeHtml(title)}"` : ''}><input type="checkbox" data-d="${path}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}><span>${labelText}</span></label>`;
}

function segmented(path, options, value, label = '') {
  return `<div class="d-seg" role="radiogroup"${label ? ` aria-label="${escapeHtml(label)}"` : ''}>${options.map(([v, t, title]) => `<button type="button" role="radio" aria-checked="${v === value}" data-set="${path}" data-value="${v}" class="${v === value ? 'on' : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}>${t}</button>`).join('')}</div>`;
}

// Eulerfälle als kleine Bilder: Lagerung, Knickfigur (gestrichelt), Knicklängenbeiwert k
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
  return `<svg viewBox="0 0 60 88" width="54" height="80" aria-hidden="true"><line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke-width="2.4" class="col"/>`
    + `<path d="${shapes[id]}" fill="none" stroke-width="1.6" stroke-dasharray="4 3" class="buckle"/>${supports}</svg>`;
}

function eulerPicker(path, value) {
  return `<div class="d-euler" role="radiogroup" aria-label="Knickfall">${EULER_CASES.map((c) => `<button type="button" role="radio" aria-checked="${c.id === value}" class="${c.id === value ? 'on' : ''}" data-set="${path}" data-value="${c.id}" title="${escapeHtml(c.name)}">${eulerIcon(c.id)}<span>Fall ${c.id}<br><b>β = ${c.k}</b></span></button>`).join('')}</div>`;
}

// Auswahl gegen die Liste prüfen: unbekannte Werte (anderer Filter, alter Zustand) gelten als „Alle“
function validFilters(group) {
  const d = ctx.getDesign();
  const f = d[group];
  if (!data) return;
  if (group === 'beam') {
    let o = beamFilterOptions(data.library, f);
    if (f.category && !o.categories.includes(f.category)) { f.category = ''; o = beamFilterOptions(data.library, f); }
    if (f.family && !o.families.includes(f.family)) { f.family = ''; o = beamFilterOptions(data.library, f); }
    if (f.grade && !o.grades.includes(f.grade)) f.grade = '';
  } else {
    let o = columnFilterOptions(data.library, f);
    if (f.category && !o.categories.includes(f.category)) { f.category = ''; o = columnFilterOptions(data.library, f); }
    if (f.family && !o.families.includes(f.family)) { f.family = ''; o = columnFilterOptions(data.library, f); }
    if (f.grade && !o.grades.includes(f.grade)) f.grade = '';
  }
}

const withAll = (list) => [['', 'Alle'], ...list.map((v) => [v, v])];

function filterRow(group, f, options) {
  return selectField(`${group}.category`, 'Kategorie', withAll(options.categories), f.category)
    + selectField(`${group}.family`, 'Familie', withAll(options.families), f.family)
    + selectField(`${group}.grade`, group === 'beam' ? 'Güte' : 'Klasse', withAll(options.grades), f.grade, { title: 'Profile ohne eigene Güte (UPE, UPN, RRW, RRK) rechnen mit der gewählten Güte, bei „Alle“ mit S355 (Anzeige S355*)' })
    + inputField(`${group}.search`, 'Suche', f.search, { text: true, placeholder: 'Profilname', wide: true });
}

function beamForm(d) {
  const b = d.beam;
  const options = data ? beamFilterOptions(data.library, b) : { categories: [b.category].filter(Boolean), families: [b.family].filter(Boolean), grades: [b.grade].filter(Boolean) };
  const context = beamFilterContext(b);
  const rows = [];
  rows.push(`<div class="d-row">${selectField('beam.preset', 'Verwendung', BEAM_PRESETS.map((p) => [p.id, p.text]), b.preset)}${filterRow('beam', b, options)}</div>`);
  rows.push(`<div class="d-row"><span class="d-label">Achse</span>${segmented('beam.axis', [['y', 'y (stark)', 'Biegung um die starke Achse y'], ['z', 'z (schwach)', 'Biegung um die schwache Achse z']], b.axis, 'Achse')}`
    + `<span class="d-label">Nachweis</span>${segmented('beam.mode', [['mr', 'M<sub>R</sub> ≥ M<sub>d</sub>', 'MR/Md: Md = |Mmax| · γF · γM1 (1.05 auf der Lastseite), MR = W · fy'], ['mrd', 'M<sub>Rd</sub> ≥ M<sub>d</sub>', 'MRd/Md: Md = |Mmax| · γF, MRd = W · fy / γM1 (Holz immer so)']], b.mode, 'Nachweis')}</div>`);
  rows.push(`<div class="d-row">${checkField('beam.double', '2x Profil', b.double && !context.onlyTimber, context.onlyTimber ? 'Holzprofile werden als Einzelprofile bemessen.' : 'Zwei gleiche Profile nebeneinander: Widerstand, I, A und Eigengewicht doppelt (Holz einzeln)', context.onlyTimber)}`
    + checkField('beam.selfWeight', 'Eigengewicht', b.selfWeight, 'Mmax wird für jeden Kandidaten mit dessen gk und EI neu berechnet')
    + `<span class="d-hint">γ<sub>F</sub> = ${factor(loadFactor())}${b.mode === 'mr' ? `, im M<sub>R</sub>/M<sub>d</sub>-Nachweis × ${factor(MOMENT_FACTOR)}` : ''}</span></div>`);
  return rows.join('');
}

// Lager mit Auflagerkraft für die Stütze: alle ausser Einspannungen (wie der Stützenfinder)
function supportOptions(last) {
  if (!last || !last.result || !last.result.ok) return [];
  return last.result.reactions.filter((r) => r.type !== 'einspannung');
}

const SUPPORT_NAMES = { fest: 'Gelenklager', rolle: 'Rollenlager', einspannung: 'Einspannung' };

function columnForm(d) {
  const c = d.column;
  const options = data ? columnFilterOptions(data.library, c) : { categories: [c.category].filter(Boolean), families: [c.family].filter(Boolean), grades: [c.grade].filter(Boolean) };
  const rows = [];
  const supports = supportOptions(ctx.getLast());
  supportSignature = supports.map((s) => `${s.name}:${s.type}:${s.x}:${fixed(s.Rz, 2)}`).join(',');
  let source = `<span class="d-label">Normalkraft</span>${segmented('column.source', [['support', 'aus Auflager', 'Nd = Rk · γQ aus der Auflagerkraft eines Lagers'], ['manual', 'N<sub>d</sub> von Hand', 'Bemessungs-Druckkraft selbst eingeben']], c.source, 'Normalkraft')}`;
  if (c.source === 'support') {
    source += selectField('column.support', 'Lager', [['', 'grösste Auflagerkraft'], ...supports.map((s) => [s.name, `Lager ${s.name} · ${SUPPORT_NAMES[s.type] || s.type} · x = ${fixed(s.x, 2)} m · Rk = ${fixed(s.Rz, 2)} kN`])], c.support)
      + inputField('column.gamma', 'Lastbeiwert γ<sub>F</sub>', c.gamma, { placeholder: '1.5' });
  } else {
    source += inputField('column.N', 'N<sub>d</sub>', c.N, { unit: 'kN', placeholder: 'Druck' });
  }
  rows.push(`<div class="d-row">${source}</div>`);
  rows.push(`<div class="d-row">${inputField('column.L', 'Stützenlänge L', c.L, { unit: 'm' })}${eulerPicker('column.euler', c.euler)}</div>`);
  const context = columnFilterContext(c);
  rows.push(`<div class="d-row">${filterRow('column', c, options)}`
    + (context.mayIncludeTimber ? selectField('column.exposure', 'Witterung (Holz)', EXPOSURES.map((e) => [e.id, e.label]), c.exposure, { title: 'Abminderung ηw der Druckfestigkeit von Holz' }) : '')
    + '</div>');
  return rows.join('');
}

export function renderDesignForm() {
  if (!ctx) return;
  const d = ctx.getDesign();
  if (data) validFilters(d.tab);
  document.querySelectorAll('#designTabs [data-tab]').forEach((button) => {
    const on = button.dataset.tab === d.tab;
    button.classList.toggle('on', on);
    button.setAttribute('aria-selected', String(on));
  });
  const form = $('designForm');
  const focused = document.activeElement && form.contains(document.activeElement) ? document.activeElement.getAttribute('data-d') || document.activeElement.getAttribute('data-set') : null;
  const caret = focused && document.activeElement.selectionStart !== undefined ? document.activeElement.selectionStart : null;
  form.innerHTML = d.tab === 'beam' ? beamForm(d) : columnForm(d);
  if (focused) {
    const again = form.querySelector(`[data-d="${focused}"], [data-set="${focused}"].on`);
    if (again) {
      again.focus();
      if (caret !== null && typeof again.setSelectionRange === 'function') {
        try { again.setSelectionRange(caret, caret); } catch (error) { /* Auswahlfeld ohne Cursor */ }
      }
    }
  }
}

// ---------- Erklärmodus: „Warum?“-Boxen und Begriffe ----------

let exp = null; // Werte der aktuellen Aufgabe für die Erklärungen
let termsSeen = new Set(); // im Erklärmodus schon erklärte Formelzeichen (pro Lösungsweg)

// key wählt die „Warum?“-Box (explanation); Begriffe nur im Erklärmodus
function step(number, title, hint, body, key = title) {
  return baseStep(number, title, hint, body + (explainOn ? termsBox(body, termsSeen) : '') + explanation(key));
}

// Letzter Schritt „Nachweis“: je Bedingung eine Zeile  M_d / M_R = … < 1.0 (shared/steps.js)
function proof(number, items, key = 'eta') {
  const lines = items.filter(Boolean);
  const html = lines.map(proofLine).join('');
  return proofStep(number, lines, (explainOn ? termsBox(html, termsSeen) : '') + explanation(key));
}

// Querschnittsskizze neben den Formeln (auf schmalen Bildschirmen darunter), wie in StatiCulator Web
function withSketch(svg, caption, body) {
  return `<div class="d-sec-wrap"><div class="d-sec-main">${body}</div><figure class="d-sec">${svg}<figcaption>${caption}</figcaption></figure></div>`;
}

function explanation(t) {
  if (!explainOn || !exp) return '';
  const x = exp;
  if (x.kind === 'beam') {
    const r = x.r;
    if (t === 'section') {
      return why('Warum zählt die Höhe so stark?', [
        'Beim Rechteck ist W = b · h² / 6 und I = b · h³ / 12: Die Höhe geht im Quadrat bzw. hoch drei ein, die Breite nur einfach. Darum stellt man Balken hochkant. Biegung um z vertauscht b und h.',
        `Das Eigengewicht ist g<sub>k</sub> = γ<sub>g</sub> · A mit der Raumlast γ<sub>g</sub> = 5 kN/m³ für Nadelholz und Brettschichtholz (Laubholz D30: 7.5 kN/m³). Hier ${det(r.gk)} kN/m.`,
        'Bei Brettschichtholz hängt die Biegefestigkeit von der Höhe ab: Niedrige Träger sind etwas fester (k<sub>h</sub> bis 1.1 bei Biegung um y unter 600 mm Höhe), bei Biegung um z tragen alle Lamellen gemeinsam (k<sub>sys</sub> bis 1.2).',
      ]);
    }
    if (t === 'moment') {
      return why('Warum γ<sub>F</sub> und 1.05?', [
        `M<sub>max</sub> kommt aus der Berechnung oben mit den eingegebenen (charakteristischen) Lasten. Der Lastfaktor γ<sub>F</sub> = ${factor(loadFactor())} macht daraus den Bemessungswert.`,
        r.useMRd
          ? 'Im M<sub>Rd</sub>/M<sub>d</sub>-Nachweis steht der Widerstandsbeiwert auf der Widerstandsseite: M<sub>d</sub> = |M<sub>max</sub>| · γ<sub>F</sub> und M<sub>Rd</sub> = W · f<sub>y</sub> / γ<sub>M1</sub>. Holz rechnet immer so; f<sub>m,d</sub> enthält die Sicherheit schon.'
          : `Im M<sub>R</sub>/M<sub>d</sub>-Nachweis wandert γ<sub>M1</sub> = ${factor(MOMENT_FACTOR)} auf die Lastseite: M<sub>d</sub> = |M<sub>max</sub>| · γ<sub>F</sub> · γ<sub>M1</sub>, verglichen wird mit dem vollen Widerstand M<sub>R</sub> = W · f<sub>y</sub>. Die Ausnutzung ist dieselbe wie im M<sub>Rd</sub>/M<sub>d</sub>-Nachweis.`,
        x.selfWeight ? 'Mit dem Haken „Eigengewicht“ rechnet BeamSmith das System für jedes Profil neu: dessen g<sub>k</sub> als Streckenlast über den ganzen Träger, dazu E · I und A des Profils. Darum hat jedes Profil sein eigenes M<sub>max,p</sub>.' : 'Ohne Haken „Eigengewicht“ zählen nur die eingegebenen Lasten. Ein Eigengewicht, das mit einem früher übernommenen Profil in den Träger kam, wird dabei herausgerechnet.',
      ]);
    }
    if (t === 'resistance') {
      return why('Woher kommt der Widerstand?', [
        r.profile.timber
          ? 'M<sub>Rd</sub> = W · f<sub>m,d,eff</sub>: W aus b und h, f<sub>m,d</sub> der Festigkeitsklasse nach SIA 265 (Feuchteklasse 1, η<sub>t</sub> = 1.0, Träger gegen Kippen gehalten).'
          : 'BeamSmith rechnet elastisch mit W<sub>el</sub>: Nur die äusserste Faser erreicht f<sub>y</sub>. Das liegt auf der sicheren Seite gegenüber dem plastischen W<sub>pl</sub>. W<sub>el</sub> steht in der Profiltabelle.',
        'Achse y ist die starke Achse (Steg senkrecht, Biegung in der Ebene der Last), z die schwache. Um z hat ein I-Profil nur einen Bruchteil des Widerstands.',
        r.n > 1 ? `„2x Profil“: zwei gleiche Profile nebeneinander tragen gemeinsam, Widerstand, I, A und Eigengewicht zählen ${r.n}-fach.` : '',
      ]);
    }
    if (t === 'wreq') {
      return why('Wozu W<sub>erf</sub>?', [
        'Aus M<sub>d</sub> ≤ M<sub>R</sub> = W · f<sub>y</sub> folgt das kleinste Widerstandsmoment, das reicht: W<sub>erf</sub> = M<sub>d</sub> / f<sub>y</sub>. In der Profiltabelle sucht man das erste Profil mit W ≥ W<sub>erf</sub>.',
        '<i>Einheiten:</i> M in kNm · 10⁶ = Nmm, geteilt durch f<sub>y</sub> in N/mm² gibt mm³; durch 1000 sind es cm³ wie in der Tabelle.',
      ]);
    }
    if (t === 'eta') {
      return why('Wie liest man die Liste?', [
        `η = ${r.useMRd ? 'M<sub>d</sub> / M<sub>Rd</sub>' : 'M<sub>d</sub> / M<sub>R</sub>'}: bis 100 % (Verhältnis bis 1.0) ist der Nachweis erfüllt.`,
        'Mit „nur passende zeigen“ stehen nur Profile mit η ≤ 100 % in der Liste, das am stärksten ausgenutzte oben, und dieses wählt die Karte (wie die Desktop-App). Das ist nicht unbedingt das leichteste Profil: Ein anderes Profil der Liste kann bei kleinerer Ausnutzung weniger wiegen – kg/m vergleichen. Ohne Haken stehen alle Profile nach Namen geordnet.',
        'Nicht nachgewiesen sind hier Querkraft, Durchbiegung und Kippen. „Profil übernehmen“ setzt E, I und A (und mit Haken das Eigengewicht) in die Karte „Träger“; dann rechnet das System oben mit diesem Profil.',
      ]);
    }
  }
  if (x.kind === 'column') {
    const r = x.r;
    if (t === 'ned') {
      return why('Woher kommt N<sub>d</sub>?', [
        x.fromSupport ? `Die Auflagerkraft R<sub>k</sub> von Lager ${escapeHtml(x.support)} läuft als Normalkraft durch die Stütze darunter. Sie ist charakteristisch (aus den eingegebenen Lasten); γ<sub>F</sub> = ${factor(x.gamma)} macht daraus den Bemessungswert. Einspannungen bietet der Stützenfinder nicht an.` : 'N<sub>d</sub> ist hier von Hand eingegeben und schon ein Bemessungswert.',
        'Der Widerstandsbeiwert γ<sub>M1</sub> = 1.05 steht nur auf der Widerstandsseite (in N<sub>K,Rd</sub> und in den C4-Tabellen), nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist nicht eingerechnet.',
      ]);
    }
    if (t === 'length') {
      return why('Was ist die Knicklänge?', [
        'L<sub>K</sub> ist die Länge, auf der die Stütze wie ein beidseitig gelenkiger Stab ausknickt (eine halbe Sinuswelle). Je fester die Enden gehalten sind, desto kürzer: Fall 1 (eingespannt – frei) 2 · L, Fall 2 (gelenkig – gelenkig) 1 · L, Fall 3 (eingespannt – gelenkig) 0.7 · L, Fall 4 (beidseitig eingespannt) 0.5 · L.',
        'Im Zweifel nimmt man Fall 2 (β = 1). BeamSmith rechnet um beide Achsen mit derselben Knicklänge.',
      ]);
    }
    if (t === 'axes') {
      return why('Warum zwei Achsen?', [
        'Ob ein Stab knickt, hängt davon ab, wie weit sein Material von der Achse entfernt liegt: i = √(I/A). Ein I-Profil hat um y ein grosses, um z ein kleines i – um z knickt es zuerst. Beim quadratischen Hohlprofil sind beide gleich.',
        'N<sub>cr</sub> ist die ideale Euler-Knicklast eines vollkommen geraden Stabs. Echte Stützen tragen weniger; das erfasst der Abminderungsbeiwert im nächsten Schritt.',
      ]);
    }
    if (t === 'steel') {
      return why('Knicklinie, χ<sub>K</sub> und C4-Tabelle', [
        'λ̄<sub>K</sub> = √(A · f<sub>y</sub> / N<sub>cr</sub>) vergleicht Fliessen und Knicken: unter 0.2 knickt nichts (χ<sub>K</sub> = 1), um 1 sind beide gleich wichtig.',
        'Die Knicklinie fasst Vorkrümmung und Eigenspannungen zusammen (α<sub>K</sub>: a 0.21, b 0.34, c 0.49, d 0.76). Warmgefertigte Hohlprofile RRW: a. Kaltgefertigte RRK und U-Profile: c. Gewalzte I-Profile mit h/b > 1.2 und t<sub>f</sub> ≤ 40 mm: um y a, um z b; sonst um y b, um z c; t<sub>f</sub> > 100 mm: d.',
        'Gibt es für das Profil eine Reihe in den SZS-C4-Tabellen, nimmt BeamSmith den kleineren Wert aus Formel und Tabelle (zwischen zwei Tabellenlängen linear interpoliert). Liegt L<sub>K</sub> über der längsten Tabellenlänge, fällt das Profil aus der Liste.',
      ]);
    }
    if (t === 'timber') {
      return why('Wie knickt Holz?', [
        `λ = L<sub>K</sub> / i, bezogen auf λ<sub>0</sub> = ${r.gov.lambda0 || 57} (57 für Vollholz, 60 für Brettschichtholz): λ<sub>rel</sub> = λ / λ<sub>0</sub>. Bis λ<sub>rel</sub> = 0.3 ist k<sub>c</sub> = 1.`,
        'Brettschichtholz ist gerader und gleichmässiger als Vollholz: β<sub>c</sub> = 0.1 statt 0.2, darum ein etwas höheres k<sub>c</sub>.',
        'Die Witterung mindert die Druckfestigkeit: η<sub>w</sub> = 1.0 geschützt, 0.8 teilweise geschützt, 0.6 direkt bewittert oder feucht.',
      ]);
    }
    if (t === 'eta') {
      return why('Wie liest man die Liste?', [
        'η = N<sub>d</sub> / N<sub>K,Rd</sub>: bis 100 % (Verhältnis bis 1.0) ist der Nachweis erfüllt.',
        'Die Liste zeigt zuerst die passenden Profile, das am stärksten ausgenutzte oben (es wird gewählt, wie in der Desktop-App; nicht unbedingt das leichteste – die Fläche A vergleichen), danach die zu schwachen, das knappste zuerst. Bei gleicher Ausnutzung steht das Profil mit der kleineren Fläche vorne.',
        'Nicht nachgewiesen sind hier Biegung in der Stütze, Anschlüsse und Fundament.',
      ]);
    }
  }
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

// Ergebnis oben: links Kopf und Profilliste, rechts gross die Querschnittsskizze (schmal: darunter)
function resultTop(headHtml, tableHtml, sketchSvg, caption) {
  return `<div class="d-top"><div class="d-top-main">${headHtml}${tableHtml}</div><figure class="d-top-sec">${sketchSvg}<figcaption>${caption}</figcaption></figure></div>`;
}

function candidateBox(summary, headRow, body, countText, onlyFit, tools = '') {
  return `<details class="sol-details d-candidates" open><summary>${summary}</summary>`
    + `<div class="d-cand-tools"><label class="check"><input type="checkbox" data-only-fit${onlyFit ? ' checked' : ''}> nur passende zeigen</label><span class="d-cand-count">${countText}</span>${tools}</div>`
    + `<div class="d-cand-scroll"><table class="sol-table d-table"><thead>${headRow}</thead><tbody>${body || `<tr><td colspan="10" class="d-hint">${onlyFit ? 'Kein passendes Profil – „nur passende zeigen“ ausschalten, um alle zu sehen.' : 'Kein Profil für diese Filter.'}</td></tr>`}</tbody></table></div></details>`;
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

function countText(count, total, limited) {
  if (limited && total > count) return `Top ${count} von ${total}`;
  return count === 1 ? '1 Profil' : `${count} Profile`;
}

function sketchOf(p, buckling = null) {
  if (p.timber) return timberSectionSvg({ shape: 'rect', b: p.b, h: p.h }, { buckling, title: `${p.name} ${p.grade}` });
  return steelSectionSvg(p, { buckling });
}

// Woher die Grunddaten stammen (SourceProvenanceText der Desktop-App). Seitenangaben stehen als Marke an der
// Zeile (shared/sources.js), nicht hier.
function provenance(p) {
  const doc = String(p.doc || '').trim();
  if (doc.toUpperCase().includes('ARCELORMITTAL')) return 'Grunddaten (Gewicht, A, I, W, Abmessungen) aus der öffentlichen ArcelorMittal-Profiltabelle, wie in der Desktop-App normalisiert; Nachweiswerte rechnet BeamSmith selbst.';
  if (p.timber) return 'Berechnete Rechteckquerschnitte: A, I, W und Eigengewicht aus b, h und der Holzart, Bemessungswerte nach SIA 265 der gewählten Festigkeitsklasse.';
  return `Grunddaten aus ${doc ? `„${escapeHtml(doc)}“` : 'der angegebenen Quelle'}, wie in der Desktop-App normalisiert; Nachweiswerte rechnet BeamSmith selbst.`;
}

// Zahlen für die Nachweiszeile (proofTex): Werte als Text in den Anzeigestellen, Verhältnis exakt
// Zahlen mit einer Stelle wie in StatiCulator Web (gleiche Nachweiszeile in beiden Apps)
const proofItem = (numName, denName, num, den, eta, label = '') => ({ label, numName, denName, num: fixed(num, 1), den: fixed(den, 1), eta });

// ---------- Träger ----------

let swCache = new Map(); // M_max,p je Systemzustand und Profil (Neuberechnung mit dem Eigengewicht)
let swKey = '';

function systemKey(model) {
  const { design, beam, title, ...system } = model || {};
  return JSON.stringify(system);
}

// |M_max| ohne das Eigengewicht eines früher übernommenen Profils (ProfileBaseMomentKNM)
function baseMoment(last, model) {
  const canvas = Math.abs(last.result.core ? last.result.core.maxMoment : 0);
  if (!(canvas > EPS) || !model || !model.beam) return { moment: canvas, excludes: false };
  const beam = model.beam;
  if (beam.selfWeight && Number.isFinite(beam.g) && Math.abs(beam.g) > 1e-9) {
    const result = solve({ ...model, beam: { ...beam, selfWeight: false } });
    if (result.ok && result.core) return { moment: Math.abs(result.core.maxMoment), excludes: true };
  }
  return { moment: canvas, excludes: false };
}

// M_max,p mit Eigengewicht g_k · n, E, I · n und A · n des Profils (ProfileCanvasMomentKNMWithStatus)
function momentWithSelfWeight(model, axis) {
  const key = `${systemKey(model)}|${model.beam ? model.beam.A : ''}`;
  if (key !== swKey) { swKey = key; swCache = new Map(); }
  return (p, n) => {
    const g = selfWeight(p) * n;
    const I = inertia(p, axis) * n;
    if (!(g > 0) || !(I > 0)) return null;
    const A = p.A > 0 ? (p.A * n) / 100 : model.beam.A;
    const E = elasticModulus(p);
    const id = `${E}|${I}|${A}|${g}`;
    if (swCache.has(id)) return swCache.get(id);
    let value = null;
    try {
      const result = solve({ ...model, beam: { ...model.beam, E, I: I / 1e4, A, selfWeight: true, g } });
      if (result.ok && result.core) value = { moment: Math.abs(result.core.maxMoment), reanalyzed: true };
    } catch (error) {
      value = null;
    }
    swCache.set(id, value);
    return value;
  };
}

function beamResult(d, last) {
  const b = d.beam;
  applyTarget = null;
  if (!last || !last.result || !last.result.ok || !last.result.core) {
    return '<p class="d-empty">Das System oben ist noch nicht lösbar – ohne M<sub>max</sub> gibt es keinen Trägernachweis. System vervollständigen.</p>';
  }
  const model = ctx.getModel ? ctx.getModel() : null;
  const base = baseMoment(last, model);
  const designMode = b.mode === 'mrd';
  const filter = { preset: b.preset, category: b.category, family: b.family, grade: b.grade, search: b.search };
  const list = beamCandidates({
    library: data.library, filter, axis: b.axis, double: b.double, selfWeight: b.selfWeight && !!model, designMode, onlyFit: b.onlyFit,
    baseMoment: base.moment, momentFor: b.selfWeight && model ? momentWithSelfWeight(model, b.axis) : null, loadFactor: loadFactor(),
  });
  const rows = list.rows.slice();
  let chosen = b.profile ? rows.find((r) => r.profile.key === b.profile) : null;
  if (b.profile && !chosen) {
    // von Hand gewählt, aber (z. B. nach einer Änderung im System) nicht mehr passend: unten anzeigen
    chosen = list.all.find((r) => r.profile.key === b.profile) || null;
    if (chosen) rows.push(chosen);
  }
  const manual = !!chosen;
  const hasDemand = list.requiredMoment > 0;
  if (!chosen) {
    const fitting = list.all.filter((r) => r.fits);
    // automatisch wie die Desktop-Liste mit „nur passende“: das am stärksten ausgenutzte passende Profil
    chosen = fitting.length ? fitting.reduce((best, r) => (r.utilization > best.utilization + 0 ? r : best), fitting[0]) : null;
    if (!hasDemand) chosen = rows[0] || null;
  }
  // Spaltenkopf wie UpdateResistanceHeader: nur Holz oder MRd/MEd → M_Rd, gemischt → M_R/M_Rd
  const resLabel = designMode || list.context.onlyTimber ? 'M<sub>Rd</sub>' : list.context.mayIncludeTimber ? 'M<sub>R</sub>/M<sub>Rd</sub>' : 'M<sub>R</sub>';
  const axis = b.axis;
  const demandName = 'M<sub>d</sub>';
  const filterText = designMode || list.context.onlyTimber ? 'M<sub>Rd</sub> ≥ M<sub>d</sub>' : list.context.mayIncludeTimber ? 'M<sub>R</sub> ≥ M<sub>d</sub>, Holz: M<sub>Rd</sub> ≥ M<sub>d</sub>' : 'M<sub>R</sub> ≥ M<sub>d</sub>';
  const baseNote = base.excludes ? ' (ohne Eigengewicht des bisherigen Profils)' : '';
  const nText = list.multiplier > 1 ? ` / ${list.multiplier}x` : '';
  const demandLabel = !hasDemand && !base.moment
    ? 'Kein M<sub>max</sub> im System – nur Profilwerte'
    : b.selfWeight
      ? `Basis-M<sub>max</sub> ${det(base.moment)} kNm${baseNote}; M<sub>max</sub> wird für jedes Profil mit g<sub>k</sub> und EI neu berechnet${nText}. Filter: ${filterText}`
      : `M<sub>max</sub> ${det(base.moment)} kNm${baseNote} → ${demandName} ${det(list.context.onlyTimber ? base.moment * loadFactor() : list.requiredMoment)} kNm${nText}. Filter: ${filterText}`;

  // Profilliste wie in der Desktop-App
  const famCol = !b.family;
  const headRow = `<tr><th>Profil</th>${famCol ? '<th>Familie</th>' : ''}<th>Güte</th><th class="num">kg/m</th><th class="num">A [cm²]</th><th class="num">I<sub>${axis}</sub> [cm⁴]</th><th class="num">W<sub>el,${axis}</sub> [cm³]</th><th class="num">${resLabel} [kNm]</th><th class="num">η</th><th class="c"></th></tr>`;
  const body = rows.map((r) => {
    const p = r.profile;
    const good = r.fits !== false;
    const cls = [r === chosen ? 'chosen' : '', r.fits === false ? 'fail' : ''].filter(Boolean).join(' ');
    return `<tr data-profile="${escapeHtml(p.key)}" class="${cls}" tabindex="0" aria-selected="${r === chosen}"><td style="white-space:nowrap">${escapeHtml(r.label)}</td>${famCol ? `<td>${escapeHtml(p.family)}</td>` : ''}<td>${escapeHtml(r.gradeText)}</td>`
      + `<td class="num" style="white-space:nowrap">${t3(p.g * r.n)}</td><td class="num" style="white-space:nowrap">${t3((effectiveArea(p) * r.n) / 100)}</td><td class="num" style="white-space:nowrap">${t3(r.I / 1e4)}</td><td class="num" style="white-space:nowrap">${t3((elasticSectionModulus(p, axis) * r.n) / 1000)}</td><td class="num" style="white-space:nowrap">${t3(r.checkResistance)}</td>`
      + `<td class="num" style="white-space:nowrap">${r.required > 0 && r.checkResistance > 0 ? `${pct(r.utilization)} %` : ''}</td><td class="c ${good ? 'yes' : 'no'}">${r.fits === null ? (r.required > 0 ? '?' : '') : good ? '✓' : '✕'}</td></tr>`;
  }).join('');
  const table = candidateBox('Profilliste (Zeile anklicken = dieses Profil nehmen)', headRow, body, countText(rows.length, list.total, list.limited), b.onlyFit, `<span class="d-hint">${demandLabel}</span>`);

  if (!chosen) {
    const empty = !list.matched;
    const topHtml = designHead({
      title: empty ? 'Kein Profil in der Liste' : 'Kein Profil reicht',
      eta: 2,
      bar: !empty,
      state: 'bad',
      verdict: empty ? '✕ kein Nachweis' : '',
      detail: empty ? 'Kein Profil für diese Filter – Verwendung, Kategorie, Familie, Güte oder Suche ändern.' : `Erforderlich: ${demandName} = ${det(list.requiredMoment)} kNm${nText}. Andere Familie, Güte, Achse oder „2x Profil“ wählen.`,
    });
    return { top: `${topHtml}${table}`, steps: '' };
  }

  const r = chosen;
  const p = r.profile;
  applyTarget = { profile: p, n: r.n, axis, selfWeight: b.selfWeight };
  exp = { kind: 'beam', r, selfWeight: b.selfWeight };
  const tot = r.n > 1 ? ',tot' : '';
  // Kursschreibweise: M_d, M_Rd; im M_R/M_d-Nachweis der Desktop-App ehrlich M_R (Widerstand ohne γ_M1)
  const resistance = r.useMRd ? `M_{Rd${tot}}` : `M_{R${tot}}`;
  const resHtml = r.useMRd ? `M<sub>Rd${tot}</sub>` : `M<sub>R${tot}</sub>`;
  const momentHtml = r.reanalyzed ? 'M<sub>max,p</sub>' : 'M<sub>max</sub>';
  const nameText = `${r.n > 1 ? `${r.n}x ` : ''}${p.name}`;
  const badge = manual ? '' : ' <span class="d-auto">automatisch gewählt</span>';
  const fyText = p.timber ? '' : ` · f<sub>y</sub> = ${det(r.fy)} N/mm²`;
  const detail = `${momentHtml} = ${det(r.maxMoment)} kNm · M<sub>d</sub> = ${det(r.requiredMoment)} kNm · ${resHtml} = ${det(r.checkResistance)} kNm · ${escapeHtml(r.gradeText)}${fyText} · g<sub>k${tot}</sub> = ${det(r.gk)} kN/m`
    + ` <button type="button" class="small" data-apply title="E, I und A dieses Profils${b.selfWeight ? ' und sein Eigengewicht' : ''} in die Karte „Träger“ übernehmen (wie in der Desktop-App)">Profil übernehmen</button>`;
  const top = designHead({
    title: `${escapeHtml(nameText)} ${escapeHtml(r.gradeText)}${badge}`,
    eta: r.eta,
    bar: r.hasCheck,
    state: !r.hasCheck ? 'warn' : r.ok ? 'good' : 'bad',
    warn: 'Kein Momentennachweis',
    detail,
  });
  const caption = `${escapeHtml(nameText)} · ${p.timber ? `${escapeHtml(p.family)}, ` : ''}Biegung um ${axis}`;
  return { top: resultTop(top, table, sketchOf(p), caption), steps: beamSteps(r, base, { resistance, resHtml, momentHtml, nameText, manual }) };
}

// Lösungsweg des Trägers. Stahl: 1 Bemessungsmoment, 2 Erforderliches Widerstandsmoment, 3 Gewählt (Profilwerte,
// Widerstand), 4 Nachweis. Holz: 1 Querschnittswerte (b, h, Festigkeit), 2 Bemessungsmoment, 3 Erforderliches
// Widerstandsmoment, 4 Momentenwiderstand, 5 Nachweis. Ohne Moment im System nur die Profilwerte, ohne Nachweis.
function beamSteps(r, base, names) {
  const p = r.profile;
  const axis = r.axis;
  const n = r.n;
  const { resistance, resHtml, momentHtml, nameText, manual } = names;
  const tot = n > 1 ? ',tot' : '';
  const nPart = n > 1 ? `${n} \\cdot ` : '';
  const wKind = r.wKind === 'pl' ? 'pl' : 'el';
  const wName = p.timber ? `W_${axis}` : `W_{${wKind},${axis}}`;
  const wHtml = p.timber ? `W<sub>${axis}</sub>` : `W<sub>${wKind},${axis}</sub>`;
  const wErfName = p.timber ? `W_{${axis},erf}` : `W_{${wKind},${axis},erf}`;
  const mMath = r.reanalyzed ? '|M_{max,p}|' : '|M_{max}|';
  const kNm = (value) => underlined(`${det(value)}${unit('kNm')}`);
  let num = 1;
  let html = '';

  // Holz: Querschnittswerte aus b und h, Festigkeiten der Klasse
  if (p.timber) {
    const hb = axis === 'z' ? [p.h, p.b] : [p.b, p.h]; // Breite und Höhe für die Biegung um die Achse
    let body = note('A (Querschnittsfläche), I (Flächenträgheitsmoment) und W (Widerstandsmoment) werden aus b (Breite) und h (Höhe) hergeleitet. I ist die geometrische Querschnittsgrösse; zusammen mit E beschreibt EI die Biegesteifigkeit. W ist die Grundlage für den Momentennachweis um die gewählte Achse.');
    body += eq(`A = b \\cdot h = ${tn(p.b)} \\cdot ${tn(p.h)} = ${tn(p.A)}${unit('mm^2')}`);
    body += eq(`I_${axis} = \\frac{${axis === 'z' ? 'h \\cdot b^3' : 'b \\cdot h^3'}}{12} = \\frac{${tn(hb[0])} \\cdot ${tn(hb[1])}^3}{12} = ${tn(inertia(p, axis))}${unit('mm^4')}`);
    body += eq(`${wName} = \\frac{${axis === 'z' ? 'h \\cdot b^2' : 'b \\cdot h^2'}}{6} = \\frac{${tn(hb[0])} \\cdot ${tn(hb[1])}^2}{6} = ${tn(r.W)}${unit('mm^3')}`);
    body += note(`Das charakteristische Eigengewicht g<sub>k</sub> je Meter folgt aus der normativen Raumlast γ<sub>g</sub> der Holzart und der Querschnittsfläche. Die Festigkeitswerte stammen aus der Klasse ${escapeHtml(p.grade)}.`);
    body += eq(`g_k = \\frac{\\gamma_g \\cdot A}{10^6} = \\frac{${factor(r.unitWeight)} \\cdot ${tn(p.A)}}{10^6} = ${det(selfWeight(p))}${unit('kN/m')}`);
    body += givenSrc(`${escapeHtml(p.grade)}: f<sub>m,d</sub> = ${det(r.timberBase)} N/mm²`, hbtStrength(p.grade));
    body += givenSrc(`f<sub>m,k</sub> = ${det(r.fy)} N/mm², E<sub>0,mean</sub> = ${det(r.E)} N/mm²`, HBT_PLAIN);
    body += given('η<sub>w</sub> = 1.0, η<sub>t</sub> = 1.0, k<sub>m</sub> = 1.0');
    body += note('Nachweis nach SIA 265 für einen geraden, konstant rechteckigen, gegen Kippen gehaltenen Träger in Feuchteklasse 1 (η<sub>w</sub>) bei allgemeiner Einwirkung (η<sub>t</sub>, k<sub>m</sub>).');
    if (r.kKind === 'kh') {
      body += note('Bei Brettschichtholz mit Biegung um die y-Achse und h &lt; 600 mm wird der Bemessungswert mit dem Höhenbeiwert k<sub>h</sub> bestimmt.');
      body += eq(`k_h = \\min\\left(1.1, \\left(\\frac{600}{h}\\right)^{0.1}\\right) = \\min\\left(1.1, \\left(\\frac{600}{${tn(p.h)}}\\right)^{0.1}\\right) = ${det(r.kFactor, 3)}`);
      body += eq(`f_{m,d,eff} = k_h \\cdot f_{m,d} = ${det(r.kFactor, 3)} \\cdot ${det(r.timberBase)} = ${det(r.designStrength)}${unit('N/mm^2')}`);
    } else if (r.kKind === 'ksys') {
      body += note('Bei Brettschichtholz mit Biegung um die z-Achse erfasst k<sub>sys</sub> den Systemeffekt der 40 mm starken Lamellen.');
      body += eq(`n_{lam} = \\frac{h}{40} = \\frac{${tn(p.h)}}{40} = ${det(p.h / 40)},\\quad k_{sys} = \\min\\left(1.2, 1 + 0.2 \\cdot \\frac{n_{lam} - 1}{3}\\right) = ${det(r.kFactor, 3)}`);
      body += eq(`f_{m,d,eff} = k_{sys} \\cdot f_{m,d} = ${det(r.kFactor, 3)} \\cdot ${det(r.timberBase)} = ${det(r.designStrength)}${unit('N/mm^2')}`);
    } else {
      body += eq(`f_{m,d,eff} = f_{m,d} = ${det(r.designStrength)}${unit('N/mm^2')}`);
    }
    body += res(`${wName} = ${underlined(`${tn(r.W)}${unit('mm^3')}`)},\\qquad f_{m,d,eff} = ${underlined(`${det(r.designStrength)}${unit('N/mm^2')}`)}`);
    body += note(provenance(p));
    html += step(num++, `Querschnittswerte ${escapeHtml(p.name)}`, `${escapeHtml(p.family)}, ${escapeHtml(p.grade)}`,
      withSketch(sketchOf(p), `${escapeHtml(p.name)} · Biegung um ${axis}${axis === 'y' ? ': die Höhe h zählt im Quadrat' : ''}. Masse in mm.`, body), 'section');
  }

  // Bemessungsmoment aus der Berechnung oben
  if (r.hasCheck) {
    let body = note(r.reanalyzed
      ? `<b>Ausgangspunkt:</b> ${momentHtml} wird mit dem Eigengewicht g<sub>k${tot}</sub> = ${det(r.gk)} kN/m und der Biegesteifigkeit EI${n > 1 ? '<sub>tot</sub>' : ''} ${n > 1 ? 'der Profilgruppe' : 'dieses Profils'} berechnet.`
      : base.excludes
        ? '<b>Ausgangspunkt:</b> M<sub>max</sub> stammt aus der aktuellen Trägerberechnung ohne das Eigengewicht des zuvor übernommenen Profils.'
        : '<b>Ausgangspunkt:</b> M<sub>max</sub> stammt aus der aktuellen Trägerberechnung.');
    if (r.useMRd) {
      body += note(p.timber
        ? `Für Holz wird der Nachweis mit Bemessungswerten geführt. ${momentHtml} wird mit dem Lastfaktor multipliziert; daraus ergibt sich M<sub>d</sub>.`
        : `Das maximale Moment ${momentHtml} wird mit dem Lastfaktor multipliziert. Daraus ergibt sich das Bemessungsmoment M<sub>d</sub>.`);
      body += res(`M_d = ${mMath} \\cdot \\gamma_F = ${det(r.maxMoment)} \\cdot ${factor(loadFactor())} = ${kNm(r.requiredMoment)}`);
    } else {
      body += note(`Im M<sub>R</sub>/M<sub>d</sub>-Nachweis wird ${momentHtml} mit dem Lastfaktor γ<sub>F</sub> und mit γ<sub>M1</sub> = ${factor(MOMENT_FACTOR)} multipliziert (der Widerstandsbeiwert steht hier auf der Lastseite). Daraus ergibt sich M<sub>d</sub>.`);
      body += res(`M_d = ${mMath} \\cdot \\gamma_F \\cdot \\gamma_{M1} = ${det(r.maxMoment)} \\cdot ${factor(loadFactor())} \\cdot ${factor(MOMENT_FACTOR)} = ${kNm(r.requiredMoment)}`);
    }
    html += step(num++, 'Bemessungsmoment', r.useMRd ? 'M<sub>Rd</sub>/M<sub>d</sub>-Nachweis' : 'M<sub>R</sub>/M<sub>d</sub>-Nachweis', body, 'moment');
  }

  // Erforderliches Widerstandsmoment
  if (r.hasCheck && r.fy > EPS) {
    const cm3 = (value) => `${det(value)}${unit('cm^3')}`;
    let body = note(`Aus dem Bemessungsmoment wird das erforderliche Widerstandsmoment für die Achse ${axis} berechnet.`);
    if (!p.timber) body += given(`f<sub>y</sub> = ${det(r.fy)} N/mm² (${escapeHtml(r.gradeText)})${r.useMRd ? `, γ<sub>M1</sub> = ${factor(r.safety)}` : ''}`);
    if (!p.timber && r.gradeText.includes('*')) body += note('Das * kennzeichnet die für die Widerstandsberechnung verwendete Stahlgüte (das Profil hat keine eigene).');
    const line = p.timber
      ? `${wErfName} = \\frac{M_d \\cdot 10^6}{f_{m,d,eff}} = \\frac{${det(r.requiredMoment)} \\cdot 10^6}{${det(r.designStrength)}} = ${tn(r.wReq * 1000)}${unit('mm^3')}`
      : r.useMRd
        ? `${wErfName} = \\frac{M_d \\cdot \\gamma_{M1} \\cdot 10^6}{f_y} = \\frac{${det(r.requiredMoment)} \\cdot ${factor(r.safety)} \\cdot 10^6}{${det(r.fy)}} = ${tn(r.wReq * 1000)}${unit('mm^3')}`
        : `${wErfName} = \\frac{M_d \\cdot 10^6}{f_y} = \\frac{${det(r.requiredMoment)} \\cdot 10^6}{${det(r.fy)}} = ${tn(r.wReq * 1000)}${unit('mm^3')}`;
    if (n > 1) {
      body += eq(`${line} = ${cm3(r.wReq)}`);
      body += res(`W_{${wKind},${axis},erf,1} = \\frac{${wErfName}}{${n}} = ${underlined(cm3(r.wReq1))}`);
      body += note(`Je Profil: ${n} gleiche Profile teilen sich das Moment.`);
    } else {
      body += res(`${line} = ${underlined(cm3(r.wReq))}`);
    }
    // Holz: das Auswahlkriterium gleich hier (beim Stahl im Schritt „Gewählt“)
    if (p.timber) {
      const wHave = r.W / 1000;
      const enough = wHave >= r.wReq1 - 1e-9;
      body += eq(`${wName} = ${cm3(wHave)} ${enough ? '\\ge' : '<'} ${cm3(r.wReq1)}${checkMark(enough)}`);
    }
    html += step(num++, 'Erforderliches Widerstandsmoment', '', body, 'wreq');
  }

  // Stahl: gewähltes Profil mit Tabellenwerten, Auswahlkriterium und Widerstand
  if (!p.timber && r.checkResistance > EPS) {
    const wHave = r.W / 1000;
    let body = givenSrc(`${escapeHtml(p.name)}: ${wHtml} = ${det(wHave)} cm³, I<sub>${axis}</sub> = ${det(inertia(p, axis) / 1e4)} cm⁴, A = ${det(effectiveArea(p) / 100)} cm², ${det(p.g)} kg/m${n > 1 ? ' (je Profil)' : ''}`, c5Page(p.family, 'section', p.name, r.grade));
    if (r.hasCheck) {
      const enough = wHave >= r.wReq1 - 1e-9;
      body += eq(`${wName} = ${det(wHave)}${unit('cm^3')} ${enough ? '\\ge' : '<'} ${det(r.wReq1)}${unit('cm^3')}${checkMark(enough)}`);
    }
    if (r.tableResistance > 0) {
      const tableName = `M_{Rd,${r.wKind || 'el'},${axis}}`;
      body += resSrc(r.useMRd
        ? `${resistance} = ${nPart}${tableName} = ${nPart}${det(r.tableResistance)} = ${kNm(r.checkResistance)}`
        : `${resistance} = ${nPart}${tableName} \\cdot \\gamma_{M1} = ${nPart}${det(r.tableResistance)} \\cdot ${factor(r.safety)} = ${kNm(r.checkResistance)}`, r.wKind === 'pl' ? c5Page(p.family, 'resistance', p.name, r.grade) : null);
    } else if (r.useMRd) {
      body += res(`${resistance} = ${nPart}\\frac{${wName} \\cdot f_y}{\\gamma_{M1} \\cdot 10^6} = ${nPart}\\frac{${tn(r.W)} \\cdot ${det(r.fy)}}{${factor(r.safety)} \\cdot 10^6} = ${kNm(r.checkResistance)}`);
    } else {
      body += res(`${resistance} = ${nPart}\\frac{${wName} \\cdot f_y}{10^6} = ${nPart}\\frac{${tn(r.W)} \\cdot ${det(r.fy)}}{10^6} = ${kNm(r.checkResistance)}`);
    }
    if (n > 1) body += note(`Der Momentenwiderstand der Profilgruppe ${resHtml} ist die Summe der Widerstände von ${n} identischen Profilen.`);
    else body += note(`${resHtml} wird aus ${wHtml}${r.useMRd ? ', ' : ' und '}f<sub>y</sub> der Stahlgüte ${escapeHtml(r.gradeText)}${r.useMRd ? ' und γ<sub>M1</sub>' : ' ohne Widerstandsbeiwert'} berechnet. ${r.wKind === 'pl' ? 'Plastisches' : 'Elastisches'} Widerstandsmoment aus der Profiltabelle.`);
    body += note(provenance(p));
    const hint = `Biegung um ${axis} · ${manual ? 'von Hand gewählt' : 'am stärksten ausgenutztes passendes Profil'}`;
    html += step(num++, `Gewählt: ${escapeHtml(nameText)}`, hint,
      withSketch(sketchOf(p), `${escapeHtml(p.name)} · Biegung um ${axis}${axis === 'y' ? ' (die starke Achse)' : ' (die schwache Achse)'}. Masse in mm.`, body), 'resistance');
  }

  // Holz: Momentenwiderstand
  if (p.timber && r.checkResistance > EPS) {
    let body = note('M<sub>Rd</sub> wird aus W und der Bemessungsbiegefestigkeit f<sub>m,d,eff</sub> berechnet.');
    body += res(`${resistance} = \\frac{${wName} \\cdot f_{m,d,eff}}{10^6} = \\frac{${tn(r.W)} \\cdot ${det(r.designStrength)}}{10^6} = ${kNm(r.checkResistance)}`);
    html += step(num++, 'Momentenwiderstand', `Biegung um ${axis}`, body, 'resistance');
  }

  // Nachweis
  if (r.hasCheck) html += proof(num++, [proofItem('M_d', resistance, r.requiredMoment, r.checkResistance, r.eta)]);
  return html;
}

// ---------- Stütze ----------

function columnInput(c, last) {
  if (c.source === 'manual') {
    if (!(c.N > 0)) return { error: 'Die Bemessungs-Druckkraft N<sub>d</sub> muss eine Zahl grösser als 0 kN sein.' };
    return { NEd: c.N, fromSupport: false };
  }
  if (!(c.gamma > 0)) return { error: 'Der Lastbeiwert muss eine Zahl grösser als 0 sein.' };
  if (!last || !last.result || !last.result.ok) return { error: 'Das System oben ist noch nicht lösbar – ohne Auflagerkraft keine Normalkraft. System vervollständigen oder „N<sub>d</sub> von Hand“ wählen.' };
  const supports = supportOptions(last);
  if (!supports.length) return { error: 'Im System gibt es nur Einspannungen – der Stützenfinder bietet ihre Auflagerkraft nicht an. „N<sub>d</sub> von Hand“ wählen.' };
  // HighestSupportRow: ohne Wahl das Lager mit der grössten Auflagerkraft
  let support = c.support ? supports.find((s) => s.name === c.support) : null;
  if (!support) support = supports.reduce((best, s) => (s.Rz > best.Rz ? s : best), supports[0]);
  const Rk = support.Rz > 0 ? support.Rz : 0;
  return { NEd: Rk * c.gamma, Rk, gamma: c.gamma, support, fromSupport: true };
}

function columnResult(d, last) {
  const c = d.column;
  if (!(c.L > 0)) return '<p class="d-empty">Die Stützenlänge muss eine Zahl grösser als 0 m sein.</p>';
  const input = columnInput(c, last);
  if (input.error) return `<p class="d-empty">${input.error}</p>`;
  const euler = EULER_CASES.find((e) => e.id === c.euler) || EULER_CASES[1];
  const lengthMM = c.L * 1000;
  const lcrMM = lengthMM * euler.k;
  if (!(input.NEd > 0)) {
    return `<p class="d-empty">Keine Druckkraft gewählt: ${input.support ? `Lager ${escapeHtml(input.support.name)} hat R<sub>k</sub> = ${det(input.support.Rz)} kN (nach oben positiv). Ein Lager mit Druck wählen oder „N<sub>d</sub> von Hand“.` : ''}</p>`;
  }
  const exposure = EXPOSURES.find((e) => e.id === c.exposure) || EXPOSURES[0];
  const filter = { category: c.category, family: c.family, grade: c.grade, search: c.search };
  const all = columnCandidates({ library: data.library, filter, NEd: input.NEd, lcrMM, exposureFactor: exposure.factor, c4: data.c4, onlyFit: false });
  let chosen = c.profile ? all.rows.find((r) => r.profile.key === c.profile) : null;
  const manual = !!chosen;
  const rows = c.onlyFit ? all.rows.filter((r) => r.eta <= 1 || r === chosen) : all.rows;
  if (!chosen) chosen = rows[0] || null;
  const demandText = `N<sub>d</sub> = ${fixed(input.NEd, 2)} kN, L<sub>K</sub> = ${fixed(lcrMM, 0)} mm`;
  const outText = all.outOfRange ? ` · ${all.outOfRange} ausserhalb der C4-Tabelle` : '';
  const famCol = !c.family;
  const headRow = `<tr><th>Profil</th>${famCol ? '<th>Familie</th>' : ''}<th>Klasse</th><th class="num">A [cm²]</th><th class="num">N<sub>cr</sub> [kN]</th><th class="num">N<sub>K,Rd</sub> [kN]</th><th class="num">η</th><th class="c"></th><th class="c">Achse</th></tr>`;
  // EffectiveGradeText: Güte des Profils, sonst die gewählte (bzw. S355) mit *
  const gradeText = (p) => ((String(p.grade).trim() || p.timber) ? p.grade : `${c.grade || 'S355'}*`);
  const body = rows.map((r) => {
    const p = r.profile;
    const good = r.eta <= 1;
    const cls = [r === chosen ? 'chosen' : '', good ? '' : 'fail'].filter(Boolean).join(' ');
    return `<tr data-profile="${escapeHtml(p.key)}" class="${cls}" tabindex="0" aria-selected="${r === chosen}"><td style="white-space:nowrap">${escapeHtml(p.name)}</td>${famCol ? `<td>${escapeHtml(p.family)}</td>` : ''}<td>${escapeHtml(gradeText(p))}</td>`
      + `<td class="num" style="white-space:nowrap">${fixed(effectiveArea(p) / 100, 2)}</td><td class="num" style="white-space:nowrap">${fixed(r.ncr, 1)}</td><td class="num" style="white-space:nowrap">${fixed(r.nrd, 1)}</td><td class="num" style="white-space:nowrap">${pct(r.eta)} %</td><td class="c ${good ? 'yes' : 'no'}">${good ? '✓' : '✕'}</td><td class="c">${r.axis}</td></tr>`;
  }).join('');
  const table = candidateBox('Profilliste (Zeile anklicken = dieses Profil nehmen)', headRow, body, `${countText(rows.length, rows.length, false)}${outText}`, c.onlyFit, `<span class="d-hint">${demandText}</span>`);
  if (!chosen) {
    // keine Zeile: entweder reicht keins (mit „nur passende“ ausgeblendet) oder alle liegen ausserhalb der C4-Tabelle
    const none = !all.rows.length;
    const reason = none && all.outOfRange
      ? `L<sub>K</sub> = ${det(lcrMM)} mm liegt bei ${all.outOfRange === 1 ? 'dem Profil' : `allen ${all.outOfRange} Profilen`} über der längsten Knicklänge der SZS-C4-Tabelle – solche Profile fallen wie in der Desktop-App aus der Liste. Kürzere Knicklänge oder andere Filter wählen.`
      : none ? 'Kein Profil für diese Filter.' : `N<sub>d</sub> = ${det(input.NEd)} kN, L<sub>K</sub> = ${det(lcrMM)} mm – andere Kategorie, Familie, Güte oder kürzere Knicklänge wählen.`;
    const topHtml = designHead({ title: none ? 'Kein Profil in der Liste' : 'Kein Profil reicht', eta: 2, bar: !none, state: 'bad', verdict: none ? '✕ kein Nachweis' : '', detail: reason });
    return { top: `${topHtml}${table}`, steps: '' };
  }
  const r = chosen;
  const p = r.profile;
  const gov = r.gov;
  exp = { kind: 'column', r, fromSupport: input.fromSupport, support: input.support ? input.support.name : '', gamma: input.gamma };
  const strength = p.timber ? gov.fc0d : gov.fy;
  const fyText = p.timber ? '' : ` · ${det(strength)} N/mm²`;
  const badge = manual ? '' : ' <span class="d-auto">automatisch gewählt</span>';
  const sameAxes = r.y.ok && r.z.ok && Math.abs(r.y.nrd - r.z.nrd) < 1e-9;
  const detail = `N<sub>K,Rd</sub> = ${det(r.nrd)} kN${sameAxes ? '' : ` (Knicken um ${r.axis})`} · N<sub>d</sub> = ${det(input.NEd)} kN · L<sub>K</sub> = ${det(lcrMM)} mm · ${escapeHtml(euler.name)}, β = ${det(euler.k, 2)} · ${escapeHtml(gradeText(p))}${fyText}`;
  const top = designHead({
    title: `${escapeHtml(p.name)} ${escapeHtml(gradeText(p))}${badge}`,
    eta: r.eta,
    state: r.ok ? 'good' : 'bad',
    govern: sameAxes ? 'beide Achsen gleich' : `Knicken um ${r.axis} massgebend`,
    detail,
  });
  const caption = sameAxes ? `${escapeHtml(p.name)} · beide Achsen gleich` : `${escapeHtml(p.name)} · <b class="d-sec-red">rot</b>: knickt um ${r.axis}`;
  return { top: resultTop(top, table, sketchOf(p, sameAxes ? null : r.axis), caption), steps: columnSteps(r, input, euler, lengthMM, lcrMM, exposure, gradeText(p)) };
}

// weakAxis: Achse mit dem kleineren Trägheitsradius (Stahl meist z)
function bucklingCaption(axis, weakAxis = 'z') {
  return `<b class="d-sec-red">Rot</b>: Knicken um ${axis} – die Stütze weicht in Pfeilrichtung aus (${axis === weakAxis ? 'das ist die schwache Achse' : 'das ist die starke Achse'}). Masse in mm.`;
}

// Lösungsweg der Stütze, Schritte wie in StatiCulator Web: 1 Bemessungslast, 2 Knicklänge, 3 Querschnittswerte,
// 4 Schlankheit, 5 Knickspannungskurve und Abminderung (Stahl) bzw. Knickbeiwert k_c (Holz), 6 Knickwiderstand,
// 7 Nachweis. Gerechnet wie im Stützenfinder der Desktop-App (λ̄_K über N_cr, C4-Tabelle, Längen in mm).
function columnSteps(r, input, euler, lengthMM, lcrMM, exposure, gradeText) {
  const p = r.profile;
  const gov = r.gov;
  const axis = r.axis;
  // beide Achsen zeigen; ist eine nicht rechenbar, nur die andere (dann ohne Achsindex)
  const ax = [r.y, r.z].filter((a) => a && a.ok);
  const both = ax.length > 1;
  const same = both && Math.abs(r.y.nrd - r.z.nrd) < 1e-9;
  const sc = (a) => (both ? `,${a.axis}` : '');
  const kN = (value) => underlined(`${det(value)}${unit('kN')}`);
  const grade = canonicalGrade(p, gradeText);
  let num = 1;

  // 1. Bemessungslast
  let body = note(input.fromSupport ? 'N<sub>d</sub> wird aus der Auflagerkraft R<sub>k</sub> und dem Lastbeiwert γ<sub>F</sub> berechnet.' : 'N<sub>d</sub> ist der eingegebene Wert der Druckkraft.');
  if (input.fromSupport) {
    body += given(`R<sub>k</sub> = ${det(input.Rk)} kN: Auflagerkraft von Lager ${escapeHtml(input.support.name)} (${escapeHtml(SUPPORT_NAMES[input.support.type] || input.support.type)}, x = ${fixed(input.support.x, 2)} m) aus der Berechnung oben`);
    body += res(`N_d = R_k \\cdot \\gamma_F = ${det(input.Rk)} \\cdot ${det(input.gamma, 2)} = ${kN(input.NEd)}`);
  } else {
    body += res(`N_d = ${kN(input.NEd)}`);
  }
  // Titel wie in StatiCulator Web: Stütze auf dem Lager bzw. Bemessungslast von Hand
  let html = step(num++, input.fromSupport ? `Stütze auf Lager ${escapeHtml(input.support.name)}` : 'Bemessungslast', input.fromSupport ? 'aus dem System oben' : 'von Hand', body, 'ned');

  // 2. Knicklänge
  body = given(`${escapeHtml(euler.name)}, β = ${det(euler.k, 2)}`);
  body += note(`${escapeHtml(euler.text)} BeamSmith rechnet um beide Achsen mit derselben Knicklänge.`);
  body += res(`L_{K} = \\beta \\cdot L = ${det(euler.k, 2)} \\cdot ${tn(lengthMM)} = ${underlined(`${tn(lcrMM)}${unit('mm')}`)}`);
  html += step(num++, 'Knicklänge', 'Eulerfall', body, 'length');

  // 3. Querschnittswerte
  if (p.timber) {
    body = eq(`A = b \\cdot h = ${tn(p.b)} \\cdot ${tn(p.h)} = ${tn(effectiveArea(p))}${unit('mm^2')}`);
    body += eq(`I_y = \\frac{b \\cdot h^3}{12} = \\frac{${tn(p.b)} \\cdot ${tn(p.h)}^3}{12} = ${tn(inertia(p, 'y'))}${unit('mm^4')},\\qquad I_z = \\frac{h \\cdot b^3}{12} = \\frac{${tn(p.h)} \\cdot ${tn(p.b)}^3}{12} = ${tn(inertia(p, 'z'))}${unit('mm^4')}`);
  } else {
    body = eqSrc(`A = ${tn(effectiveArea(p))}${unit('mm^2')},\\qquad I_y = ${tn(inertia(p, 'y'))}${unit('mm^4')},\\qquad I_z = ${tn(inertia(p, 'z'))}${unit('mm^4')}`, c5Page(p.family, 'section', p.name, grade));
    body += given(`${escapeHtml(p.name)}: h = ${det(p.h)} mm, b = ${det(p.b)} mm${p.tf ? `, t<sub>f</sub> = ${det(p.tf)} mm` : ''}${p.t ? `, t = ${det(p.t)} mm` : ''}, ${det(p.g)} kg/m`);
  }
  body += note('Verwendet werden die Querschnittsfläche A sowie die Flächenträgheitsmomente I<sub>y</sub> und I<sub>z</sub> des gewählten Profils.');
  body += note(provenance(p));
  const weak = both && r.y.radius < r.z.radius ? 'y' : 'z';
  html += step(num++, `Querschnittswerte ${escapeHtml(p.name)}`, p.timber ? `${escapeHtml(p.family)}, ${escapeHtml(p.grade)}` : 'Profiltabelle',
    withSketch(sketchOf(p, same ? null : axis), same ? `${escapeHtml(p.name)} · beide Achsen gleich. Masse in mm.` : bucklingCaption(axis, weak), body));

  // 4. Schlankheit
  body = p.timber
    ? given(`λ<sub>0</sub> = ${det(gov.lambda0)} (${gov.lambda0 === 60 ? 'Brettschichtholz' : 'Vollholz'})`)
    : given(`f<sub>y</sub> = ${det(gov.fy)} N/mm² (${escapeHtml(gradeText)}), E = ${det(gov.E)} N/mm²`);
  body += ax.map((a) => eq(`i_${a.axis} = \\sqrt{\\frac{I_${a.axis}}{A}} = \\sqrt{\\frac{${tn(a.I)}}{${tn(a.A)}}} = ${det(a.radius)}${unit('mm')}`)).join('');
  if (p.timber) {
    body += ax.map((a) => eq(`\\lambda_${a.axis} = \\frac{L_{K}}{i_${a.axis}} = \\frac{${tn(lcrMM)}}{${det(a.radius)}} = ${det(a.slenderness)}`)).join('');
    body += ax.map((a) => res(`\\lambda_{rel${sc(a)}} = \\frac{\\lambda_${a.axis}}{\\lambda_0} = \\frac{${det(a.slenderness)}}{${det(a.lambda0)}} = ${underlined(det(a.lambdaRel, 3))}`)).join('');
    body += note('Die bezogene Schlankheit λ<sub>rel</sub> wird aus λ und dem Referenzwert λ<sub>0</sub> berechnet: 57 für Vollholz und 60 für Brettschichtholz.');
    body += note(`Zur Information: Die ideale Euler-Knicklast ist N<sub>cr,${axis}</sub> = ${det(gov.ncr)} kN; der Holznachweis verwendet sie nicht.`);
  } else {
    // wie im Unterricht und in StatiCulator Web: λ_K = L_K / i, λ̄_K = λ_K / λ_E (gleicher Wert wie über N_cr)
    const lambdaE = Math.PI * Math.sqrt(gov.E / gov.fy);
    body += ax.map((a) => eq(`\\lambda_{K${sc(a)}} = \\frac{L_{K}}{i_${a.axis}} = \\frac{${tn(lcrMM)}}{${det(a.radius)}} = ${det(a.slenderness, 1)}`)).join('');
    body += eq(`\\lambda_E = \\pi \\sqrt{\\frac{E}{f_y}} = \\pi \\sqrt{\\frac{${tn(gov.E)}}{${det(gov.fy)}}} = ${det(lambdaE, 1)}`);
    body += ax.map((a) => res(`\\bar{\\lambda}_{K${sc(a)}} = \\frac{\\lambda_{K${sc(a)}}}{\\lambda_E} = \\frac{${det(a.slenderness, 1)}}{${det(lambdaE, 1)}} = ${underlined(det(a.lambdaRel, 3))}`)).join('');
    body += note(`λ<sub>E</sub> ist die Schlankheit, bei der die Euler-Knickspannung gerade f<sub>y</sub> erreicht. Zur Information: die ideale Euler-Knicklast ist N<sub>cr,${axis}</sub> = ${det(gov.ncr)} kN.`);
  }
  html += step(num++, 'Schlankheit', same ? 'beide Achsen gleich' : `massgebend: Knicken um ${axis}`, body, 'axes');

  // 5. Abminderung: Knickspannungskurve und χ_K (Stahl) bzw. Knickbeiwert k_c (Holz)
  if (p.timber) {
    body = given(`β<sub>c</sub> = ${det(gov.betaC, 2)} (${gov.betaC === 0.1 ? 'Brettschichtholz' : 'Vollholz'})`);
    for (const a of ax) {
      if (a.lambdaRel < 0.3) {
        body += res(`\\lambda_{rel${sc(a)}} = ${det(a.lambdaRel, 3)} < 0.3 \\;\\Rightarrow\\; k_{c${sc(a)}} = ${underlined('1.0')}`);
      } else {
        body += eq(`k${both ? `_${a.axis}` : ''} = 0.5 \\left[1 + \\beta_c (\\lambda_{rel} - 0.3) + \\lambda_{rel}^2\\right] = 0.5 \\left[1 + ${det(a.betaC, 2)} \\cdot (${det(a.lambdaRel, 3)} - 0.3) + ${det(a.lambdaRel, 3)}^2\\right] = ${det(a.k, 3)}`);
        body += res(`k_{c${sc(a)}} = \\frac{1}{k + \\sqrt{k^2 - \\lambda_{rel}^2}} = \\frac{1}{${det(a.k, 3)} + \\sqrt{${det(a.k, 3)}^2 - ${det(a.lambdaRel, 3)}^2}} = ${underlined(mathNum(a.reduction, 4))}`);
      }
    }
    body += note('Bis λ<sub>rel</sub> = 0.3 ist k<sub>c</sub> = 1.0; darüber folgen k und der Knickbeiwert k<sub>c</sub> aus λ<sub>rel</sub> und β<sub>c</sub> (Formel nach SIA 265, nicht aus der Tabelle abgelesen).');
    html += step(num++, 'Knickbeiwert k<sub>c</sub>', `β<sub>c</sub> = ${det(gov.betaC, 2)} (${gov.betaC === 0.1 ? 'Brettschichtholz' : 'Vollholz'})`, body, 'timber');
  } else {
    body = ax.map((a) => given(`Achse ${a.axis}: Knickspannungskurve ${a.curve}, α<sub>K</sub> = ${det(a.alpha, 2)}`)
      + note(`Kurve ${a.curve}: ${curveReason(p, a.axis)}.`)
      + eq(`\\Phi_{K${sc(a)}} = 0.5 \\left[1 + \\alpha_K (\\bar{\\lambda}_K - 0.2) + \\bar{\\lambda}_K^2\\right] = 0.5 \\left[1 + ${det(a.alpha, 2)} \\cdot (${det(a.lambdaRel, 3)} - 0.2) + ${det(a.lambdaRel, 3)}^2\\right] = ${det(a.phi, 3)}`)
      + res(`\\chi_{K${sc(a)}} = \\frac{1}{\\Phi_K + \\sqrt{\\Phi_K^2 - \\bar{\\lambda}_K^2}} = \\frac{1}{${det(a.phi, 3)} + \\sqrt{${det(a.phi, 3)}^2 - ${det(a.lambdaRel, 3)}^2}} = ${underlined(mathNum(a.reduction, 4))}`)).join('');
    html += step(num++, 'Knickspannungskurve und Abminderung', 'SIA 263', body, 'steel');
  }

  // 6. Knickwiderstand
  if (p.timber) {
    body = givenSrc(`${escapeHtml(p.grade)}: f<sub>c,0,d</sub> = ${det(gov.fc0dBase)} N/mm²`, HBT_PLAIN);
    body += given(`η<sub>w</sub> = ${fixed(exposure.factor, 1)} (${escapeHtml(exposure.text)}), η<sub>t</sub> = 1.0 (allgemeine Einwirkung)`);
    body += eq(`f_{c,0,d,eff} = \\eta_w \\cdot \\eta_t \\cdot f_{c,0,d} = ${fixed(exposure.factor, 1)} \\cdot 1.0 \\cdot ${det(gov.fc0dBase)} = ${det(gov.fc0d)}${unit('N/mm^2')}`);
    body += ax.map((a) => eq(`N_{K,Rd${sc(a)}} = \\frac{k_{c${sc(a)}} \\cdot f_{c,0,d,eff} \\cdot A}{1000} = \\frac{${mathNum(a.reduction, 4)} \\cdot ${det(a.fc0d)} \\cdot ${tn(a.A)}}{1000} = ${det(a.nrd)}${unit('kN')}`)).join('');
  } else {
    body = '';
    for (const a of ax) {
      const t = a.c4;
      const formula = `\\frac{\\chi_{K${sc(a)}} \\cdot A \\cdot f_y}{\\gamma_{M1} \\cdot 1000} = \\frac{${mathNum(a.reduction, 4)} \\cdot ${tn(a.A)} \\cdot ${det(a.fy)}}{${det(a.gammaM, 2)} \\cdot 1000}`;
      if (t && t.status === 'found') {
        // Seite nur, weil der Wert hier wirklich aus der C4-Tabelle kommt
        const ref = c4Page(p.family, grade, a.axis, lcrMM / 1000, p.name);
        body += eq(`N_{K,Rd,calc${sc(a)}} = ${formula} = ${det(a.formulaNrd)}${unit('kN')}`);
        if (t.interpolated) {
          body += note(`Der Tabellenwert (SZS C4, ${escapeHtml(grade)}, Knicken um ${a.axis}) wird zwischen den benachbarten tabellierten Knicklängen L<sub>1</sub> = ${det(t.lower.L)} mm und L<sub>2</sub> = ${det(t.upper.L)} mm linear auf L<sub>K</sub> = ${det(lcrMM)} mm interpoliert.`);
          body += eqSrc(`N_{K,Rd,tab${sc(a)}} = N_1 + (N_2 - N_1) \\cdot \\frac{L_{K} - L_1}{L_2 - L_1} = ${det(t.lower.N)} + (${det(t.upper.N)} - ${det(t.lower.N)}) \\cdot \\frac{${tn(lcrMM)} - ${tn(t.lower.L)}}{${tn(t.upper.L)} - ${tn(t.lower.L)}} = ${det(t.resistance)}${unit('kN')}`, ref);
        } else {
          body += note(Math.abs(lcrMM - t.upper.L) <= 0.001
            ? `L<sub>K</sub> = ${det(lcrMM)} mm entspricht der tabellierten Knicklänge L<sub>tab</sub> (SZS C4); der Tabellenwert wird ohne Interpolation verwendet.`
            : `L<sub>K</sub> = ${det(lcrMM)} mm liegt unterhalb der ersten verwertbaren tabellierten Knicklänge L<sub>tab</sub> = ${det(t.upper.L)} mm. Der Tabellenwert bei L<sub>tab</sub> wird ohne Interpolation verwendet; das liegt auf der sicheren Seite.`);
          body += eqSrc(`N_{K,Rd,tab${sc(a)}} = N_{K,Rd,tab}(L_{tab} = ${tn(t.upper.L)}\\,\\mathrm{mm}) = ${det(t.resistance)}${unit('kN')}`, ref);
        }
        body += eq(`N_{K,Rd${sc(a)}} = \\min(N_{K,Rd,calc}, N_{K,Rd,tab}) = \\min(${det(a.formulaNrd)}, ${det(t.resistance)}) = ${det(a.nrd)}${unit('kN')}`);
        body += note(a.fromTable
          ? 'Massgebend ist der Tabellenwert N<sub>K,Rd,tab</sub>. Der Abminderungsfaktor χ<sub>K</sub> oben gehört zum berechneten Widerstand N<sub>K,Rd,calc</sub>; N<sub>K,Rd</sub> folgt hier aus der Tabelle und nicht aus χ<sub>K</sub> · A · f<sub>y</sub> / γ<sub>M1</sub>.'
          : 'Massgebend ist der berechnete Widerstand N<sub>K,Rd,calc</sub>.');
      } else {
        body += eq(`N_{K,Rd${sc(a)}} = ${formula} = ${det(a.nrd)}${unit('kN')}`);
        body += note(`Für ${escapeHtml(p.name)} in ${escapeHtml(grade)} gibt es keine Reihe in den SZS-C4-Tabellen: Es gilt die Formel.`);
      }
    }
  }
  body += both
    ? res(`N_{K,Rd} = \\min(N_{K,Rd,y}, N_{K,Rd,z}) = \\min(${det(r.y.nrd)}, ${det(r.z.nrd)}) = ${kN(r.nrd)}\\quad (\\text{${same ? 'beide Achsen gleich' : `Knicken um ${axis}`}})`)
    : res(`N_{K,Rd} = ${kN(r.nrd)}\\quad (\\text{Knicken um ${axis}})`);
  html += step(num++, 'Knickwiderstand', p.timber ? `${escapeHtml(p.family)}, ${escapeHtml(p.grade)}` : `${escapeHtml(gradeText)}, f<sub>y</sub> in N/mm², A in mm²`, body, '');

  // 7. Nachweis
  html += proof(num++, [proofItem('N_d', 'N_{K,Rd}', input.NEd, r.nrd, r.eta)]);
  return html;
}

const canonicalGrade = (p, gradeText) => String(gradeText).replace('*', '');

// Begründung der Knicklinie (wie die Zuordnung in bemessung.js)
function curveReason(p, axis) {
  const family = String(p.family).toUpperCase();
  if (family === 'RRW') return 'warmgefertigtes Hohlprofil';
  if (family === 'RRK') return 'kaltgefertigtes Hohlprofil';
  if (family === 'UPE' || family === 'UPN') return 'U-Profil';
  const tf = p.tf || 0;
  if (tf > 100) return `t<sub>f</sub> = ${det(tf)} mm &gt; 100 mm`;
  const ratio = p.h / p.b;
  return `gewalztes I-Profil, Achse ${axis}, h/b = ${det(ratio, 2)} ${ratio > 1.2 ? '&gt;' : '≤'} 1.2, t<sub>f</sub> = ${det(tf)} mm`;
}

// ---------- Ohne Browser (Tests) ----------

// Ergebnis und Lösungsweg der Bemessung als HTML, ohne DOM (die Tests in Node prüfen damit die Form des
// Lösungswegs). tables: { library, c4 } wie nach dem Nachladen; model: das System (Lastfaktor, Eigengewicht).
// Der Zustand der Karte bleibt unverändert.
export function renderDesignHtml(design, last, { tables, decimals = 2, explain = false, model = null } = {}) {
  const saved = { ctx, data, explainOn, exp, termsSeen, applyTarget };
  ctx = { getDesign: () => design, getLast: () => last, getDecimals: () => decimals, getModel: () => model };
  data = tables;
  explainOn = explain;
  termsSeen = new Set();
  exp = null;
  try {
    return designOutput(design, last);
  } finally {
    ({ ctx, data, explainOn, exp, termsSeen, applyTarget } = saved);
  }
}

// { top, steps } der aktuellen Karte (Träger oder Stütze)
function designOutput(d, last) {
  const out = d.tab === 'beam' ? beamResult(d, last) : columnResult(d, last);
  return typeof out === 'string' ? { top: out, steps: '' } : out;
}

// ---------- Aktualisieren ----------

export function updateDesign() {
  if (!ctx) return;
  const d = ctx.getDesign();
  const last = ctx.getLast();
  // Standardmässig aus: nur die Kopfzeile mit dem Haken, kein Rechenweg
  const enabled = !ctx.getEnabled || ctx.getEnabled();
  $('designCard').classList.toggle('is-off', !enabled);
  $('designCheck').checked = enabled;
  if (!enabled) {
    setResult('');
    setSteps('');
    return;
  }
  // Lager oder Auflagerkräfte geändert: Auswahl im Formular der Stütze neu aufbauen
  if (d.tab === 'column' && d.column.source === 'support') {
    const signature = supportOptions(last).map((s) => `${s.name}:${s.type}:${s.x}:${fixed(s.Rz, 2)}`).join(',');
    if (signature !== supportSignature) renderDesignForm();
  }
  if (!ensureData()) {
    setResult('<p class="d-empty">Profiltabellen werden geladen …</p>');
    return;
  }
  explainOn = !!(ctx.getExplain && ctx.getExplain());
  termsSeen = new Set();
  exp = null;
  // Ungültige Eingabe (rot): nicht mit einem Ersatzwert weiterrechnen, sondern sagen, was fehlt
  const invalid = $('designForm').querySelector('input.invalid');
  if (invalid) {
    const label = invalid.closest('label') ? invalid.closest('label').querySelector('span').textContent : 'Ein Feld';
    setResult(`<p class="d-empty"><b class="d-warn">„${escapeHtml(label)}“ ist ungültig</b> (rot markiert). ${escapeHtml(invalid.title || 'Bitte eine gültige Zahl eingeben')}.</p>`);
    setSteps('');
    return;
  }
  // Oben das Ergebnis (Kopf, Profilliste), der Lösungsweg steht unten in der Karte „Lösungsweg“
  const { top, steps } = designOutput(d, last);
  const what = d.tab === 'beam' ? 'Träger (Momentennachweis)' : 'Stütze (Knicknachweis)';
  setResult(top + (steps ? '<p class="d-to-steps"><a href="#designSteps">Lösungsweg der Bemessung unten ↓</a></p>' : ''));
  setSteps(steps ? `<h3 class="sol-part">Bemessung: ${what}</h3>${steps}` : '');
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

// Filter, die die Liste neu aufbauen: das von Hand gewählte Profil gilt dann nicht mehr
const RESET_PROFILE = ['preset', 'category', 'family', 'grade', 'search'];

function setPath(path, value) {
  const d = ctx.getDesign();
  const [group, key] = path.split('.');
  if (group === 'tab') { d.tab = value; return; }
  const g = d[group];
  g[key] = value;
  if (RESET_PROFILE.includes(key)) g.profile = '';
  // Popups der Desktop-App: neue Verwendung → Kategorie und Familie „Alle“; neue Kategorie (Träger) → Familie „Alle“
  if (group === 'beam' && key === 'preset') { g.category = ''; g.family = ''; }
  if (group === 'beam' && key === 'category') g.family = '';
  if (data) validFilters(group);
}

function readValue(element) {
  const path = element.getAttribute('data-d');
  const key = path.split('.')[1];
  if (element.type === 'checkbox') return element.checked;
  if (element.tagName === 'SELECT') {
    if (key === 'exposure') return Number(element.value);
    return element.value;
  }
  if (element.getAttribute('data-kind') === 'text') return element.value.slice(0, 40);
  const value = parseNumber(element.value);
  const range = FIELD_RANGES[key] || [1e-9, 1e6];
  const bad = Number.isNaN(value) || (value !== null && (value < range[0] || value > range[1])) || (value === null && REQUIRED.includes(key));
  element.classList.toggle('invalid', bad);
  element.title = bad ? `Bitte eine Zahl grösser als 0 und höchstens ${range[1]} eingeben` : '';
  return !bad && Number.isFinite(value) ? value : null;
}

const FIELD_RANGES = { gamma: [1e-9, 10], N: [1e-9, 1e7], L: [1e-9, 200] };
const REQUIRED = ['gamma', 'L'];

// „Profil übernehmen“: E, I der Achse · n, A · n und Eigengewicht g · n in die Karte „Träger“ (ApplySteelProfile)
function applyChosenProfile() {
  if (!applyTarget || !ctx.applyProfile) return;
  const { profile: p, n, axis, selfWeight: withSelfWeight } = applyTarget;
  const name = `${n > 1 ? `${n}x ` : ''}${p.name}${String(p.grade).trim() ? ` ${p.grade}` : ''}`;
  ctx.applyProfile({
    name,
    E: elasticModulus(p),
    I: (inertia(p, axis) * n) / 1e4,
    A: (effectiveArea(p) * n) / 100,
    g: selfWeight(p) * n,
    selfWeight: withSelfWeight,
  });
}

function changed() {
  updateDesign();
  ctx.onChange();
}

export function initDesign(context) {
  ctx = context;
  const card = $('designCard');
  $('designCheck').addEventListener('change', (event) => {
    if (ctx.setEnabled) ctx.setEnabled(event.target.checked);
    ctx.onChange();
    renderDesignForm();
    updateDesign();
  });
  // „nur passende zeigen“: Liste der aktuellen Karte neu aufbauen
  $('designResult').addEventListener('change', (event) => {
    if (!event.target.matches('input[data-only-fit]')) return;
    const d = ctx.getDesign();
    d[d.tab].onlyFit = event.target.checked;
    changed();
  });
  // Tastatur: Profilzeile mit Enter/Leertaste wählen, Tabs mit Pfeil links/rechts wechseln
  card.addEventListener('keydown', (event) => {
    const row = event.target.closest('tr[data-profile]');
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
    if (event.target.closest('[data-apply]')) {
      applyChosenProfile();
      return;
    }
    const tab = event.target.closest('[data-tab]');
    if (tab) {
      setPath('tab', tab.dataset.tab);
      renderDesignForm();
      changed();
      return;
    }
    const set = event.target.closest('[data-set]');
    if (set) {
      const raw = set.dataset.value;
      setPath(set.dataset.set, /^\d+$/.test(raw) ? Number(raw) : raw);
      renderDesignForm();
      changed();
      return;
    }
    const row = event.target.closest('tr[data-profile]');
    if (row) {
      const d = ctx.getDesign();
      d[d.tab].profile = row.dataset.profile;
      changed();
    }
  });
  const form = $('designForm');
  form.addEventListener('input', (event) => {
    const element = event.target;
    if (!element.matches('input[type="text"][data-d]')) return;
    setPath(element.getAttribute('data-d'), readValue(element));
    changed();
  });
  form.addEventListener('change', (event) => {
    const element = event.target;
    if (!element.matches('select[data-d], input[type="checkbox"][data-d]')) return;
    setPath(element.getAttribute('data-d'), readValue(element));
    renderDesignForm();
    changed();
  });
  renderDesignForm();
}

