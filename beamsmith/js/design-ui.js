// Bemessungskarte wie in der Desktop-App BeamSmith: Träger (Profilbibliothek, Momentennachweis M_d ≤ M_R bzw.
// M_Ed ≤ M_Rd) und Stütze (Stützenfinder, Knicken um y und z) in Stahl und Holz. Die Rechnung steht in bemessung.js;
// die Profiltabellen werden erst beim ersten Gebrauch nachgeladen (data/profiles.js, data/c4.js).
import {
  buildLibrary, beamCandidates, columnCandidates, beamFilterOptions, columnFilterOptions, beamFilterContext,
  columnFilterContext, BEAM_PRESETS, EULER_CASES, EXPOSURES, LOAD_FACTOR, MOMENT_FACTOR,
  EPS, effectiveArea, inertia, selfWeight, elasticModulus, elasticSectionModulus, TIMBER_TABLE,
} from './bemessung.js';
import { solve } from './statik.js';
import { tex, step as baseStep, why } from './solution.js';
import { steelSectionSvg, timberSectionSvg } from './section-svg.js';
import { termsBox } from './design-terms.js';
import { enhanceSteps } from './step-list.js';
import { fixed, escapeHtml, parseNumber, plain } from './format.js';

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
    // Stütze (Stützenfinder): N_Ed aus einem Auflager (R_k · γ_Q) oder von Hand, Länge, Eulerfall, Filter, Witterung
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

const unit = (u) => `\\,\\text{${u.replace(/\^(\d)/g, '}^{$1}\\text{')}}`;
const ok = (good) => (good ? '\\ {\\color{#15803d}\\checkmark}' : '\\ {\\color{#b91c1c}\\times}');

function bar(eta) {
  if (!Number.isFinite(eta)) return '<span class="d-bar bad"><span style="width:100%"></span></span><strong class="d-eta bad">– %</strong>';
  const value = Math.max(0, eta * 100);
  const cls = eta > 1 + 1e-9 ? 'bad' : eta > 0.9 ? 'tight' : 'good';
  return `<span class="d-bar ${cls}" title="Ausnutzung ${pct(eta)} %"><span style="width:${Math.min(100, value).toFixed(1)}%"></span></span><strong class="d-eta ${cls}">${pct(eta)} %</strong>`;
}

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
  return `<div class="d-euler" role="radiogroup" aria-label="Knickfall">${EULER_CASES.map((c) => `<button type="button" role="radio" aria-checked="${c.id === value}" class="${c.id === value ? 'on' : ''}" data-set="${path}" data-value="${c.id}" title="${escapeHtml(c.name)}">${eulerIcon(c.id)}<span>Fall ${c.id}<br><b>k = ${c.k}</b></span></button>`).join('')}</div>`;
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
    + `<span class="d-label">Nachweis</span>${segmented('beam.mode', [['mr', 'M<sub>R</sub> ≥ M<sub>d</sub>', 'MR/Md: Md = |Mmax| · γF · 1.05, MR = W · fy'], ['mrd', 'M<sub>Rd</sub> ≥ M<sub>Ed</sub>', 'MRd/MEd: MEd = |Mmax| · γF, MRd = W · fy / γM (Holz immer so)']], b.mode, 'Nachweis')}</div>`);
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
  let source = `<span class="d-label">Normalkraft</span>${segmented('column.source', [['support', 'aus Auflager', 'NEd = Rk · γQ aus der Auflagerkraft eines Lagers'], ['manual', 'N<sub>Ed</sub> von Hand', 'Bemessungs-Druckkraft selbst eingeben']], c.source, 'Normalkraft')}`;
  if (c.source === 'support') {
    source += selectField('column.support', 'Lager', [['', 'grösste Auflagerkraft'], ...supports.map((s) => [s.name, `Lager ${s.name} · ${SUPPORT_NAMES[s.type] || s.type} · x = ${fixed(s.x, 2)} m · Rk = ${fixed(s.Rz, 2)} kN`])], c.support)
      + inputField('column.gamma', 'Lastbeiwert γ<sub>Q</sub>', c.gamma, { placeholder: '1.5' });
  } else {
    source += inputField('column.N', 'N<sub>Ed</sub>', c.N, { unit: 'kN', placeholder: 'Druck' });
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

function step(number, title, hint, body, key = title) {
  return baseStep(number, title, hint, body + (explainOn ? termsBox(body, termsSeen) : '') + explanation(key));
}

// Schritt ohne Nummer (wie in der Desktop-App: Herkunft von N_Ed, Querschnittswerte des Holzprofils)
function freeStep(title, hint, body, key = title) {
  return `<section class="sol-step"><h3>${title}${hint ? `<span class="sol-hint">${hint}</span>` : ''}</h3>${body}${explainOn ? termsBox(body, termsSeen) : ''}${explanation(key)}</section>`;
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
          ? 'Im M<sub>Rd</sub>/M<sub>Ed</sub>-Nachweis steht der Widerstandsbeiwert auf der Widerstandsseite: M<sub>Ed</sub> = |M<sub>max</sub>| · γ<sub>F</sub> und M<sub>Rd</sub> = W · f<sub>y</sub> / γ<sub>M</sub>. Holz rechnet immer so; f<sub>m,d</sub> enthält die Sicherheit schon.'
          : `Im M<sub>R</sub>/M<sub>d</sub>-Nachweis wandert γ<sub>M</sub> = ${factor(MOMENT_FACTOR)} auf die Lastseite: M<sub>d</sub> = |M<sub>max</sub>| · γ<sub>F</sub> · γ<sub>M</sub>, verglichen wird mit dem vollen Widerstand M<sub>R</sub> = W · f<sub>y</sub>. Die Ausnutzung ist dieselbe wie im M<sub>Rd</sub>/M<sub>Ed</sub>-Nachweis.`,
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
      return why('Wozu W<sub>req</sub>?', [
        'Aus M<sub>d</sub> ≤ M<sub>R</sub> = W · f<sub>y</sub> folgt das kleinste Widerstandsmoment, das reicht: W<sub>req</sub> = M<sub>d</sub> / f<sub>y</sub>. In der Profiltabelle sucht man das erste Profil mit W ≥ W<sub>req</sub>.',
        '<i>Einheiten:</i> M in kNm · 10⁶ = Nmm, geteilt durch f<sub>y</sub> in N/mm² gibt mm³; durch 1000 sind es cm³ wie in der Tabelle.',
      ]);
    }
    if (t === 'eta') {
      return why('Wie liest man die Liste?', [
        `η = ${r.useMRd ? 'M<sub>Ed</sub> / M<sub>Rd</sub>' : 'M<sub>d</sub> / M<sub>R</sub>'}: bis 100 % ist der Nachweis erfüllt.`,
        'Mit „nur passende zeigen“ stehen nur Profile mit η ≤ 100 % in der Liste, das am stärksten ausgenutzte oben, und dieses wählt die Karte (wie die Desktop-App). Das ist nicht unbedingt das leichteste Profil: Ein anderes Profil der Liste kann bei kleinerer Ausnutzung weniger wiegen – kg/m vergleichen. Ohne Haken stehen alle Profile nach Namen geordnet.',
        'Nicht nachgewiesen sind hier Querkraft, Durchbiegung und Kippen. „Profil übernehmen“ setzt E, I und A (und mit Haken das Eigengewicht) in die Karte „Träger“; dann rechnet das System oben mit diesem Profil.',
      ]);
    }
  }
  if (x.kind === 'column') {
    const r = x.r;
    if (t === 'ned') {
      return why('Woher kommt N<sub>Ed</sub>?', [
        x.fromSupport ? `Die Auflagerkraft R<sub>k</sub> von Lager ${escapeHtml(x.support)} läuft als Normalkraft durch die Stütze darunter. Sie ist charakteristisch (aus den eingegebenen Lasten); γ<sub>Q</sub> = ${factor(x.gamma)} macht daraus den Bemessungswert. Einspannungen bietet der Stützenfinder nicht an.` : 'N<sub>Ed</sub> ist hier von Hand eingegeben und schon ein Bemessungswert.',
        'Der Widerstandsbeiwert γ<sub>M1</sub> = 1.05 steht nur auf der Widerstandsseite (in N<sub>Rd</sub> und in den C4-Tabellen), nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist nicht eingerechnet.',
      ]);
    }
    if (t === 'length') {
      return why('Was ist die Knicklänge?', [
        'L<sub>cr</sub> ist die Länge, auf der die Stütze wie ein beidseitig gelenkiger Stab ausknickt (eine halbe Sinuswelle). Je fester die Enden gehalten sind, desto kürzer: Fall 1 (eingespannt – frei) 2 · L, Fall 2 (gelenkig – gelenkig) 1 · L, Fall 3 (eingespannt – gelenkig) 0.7 · L, Fall 4 (beidseitig eingespannt) 0.5 · L.',
        'Im Zweifel nimmt man Fall 2 (k = 1). BeamSmith rechnet um beide Achsen mit derselben Knicklänge.',
      ]);
    }
    if (t === 'axes') {
      return why('Warum zwei Achsen?', [
        'Ob ein Stab knickt, hängt davon ab, wie weit sein Material von der Achse entfernt liegt: i = √(I/A). Ein I-Profil hat um y ein grosses, um z ein kleines i – um z knickt es zuerst. Beim quadratischen Hohlprofil sind beide gleich.',
        'N<sub>cr</sub> ist die ideale Euler-Knicklast eines vollkommen geraden Stabs. Echte Stützen tragen weniger; das erfasst der Abminderungsbeiwert im nächsten Schritt.',
      ]);
    }
    if (t === 'steel') {
      return why('Knicklinie, χ und C4-Tabelle', [
        'λ̄ = √(A · f<sub>y</sub> / N<sub>cr</sub>) vergleicht Fliessen und Knicken: unter 0.2 knickt nichts (χ = 1), um 1 sind beide gleich wichtig.',
        'Die Knicklinie fasst Vorkrümmung und Eigenspannungen zusammen (α: a 0.21, b 0.34, c 0.49, d 0.76). Warmgefertigte Hohlprofile RRW: a. Kaltgefertigte RRK und U-Profile: c. Gewalzte I-Profile mit h/b > 1.2 und t<sub>f</sub> ≤ 40 mm: um y a, um z b; sonst um y b, um z c; t<sub>f</sub> > 100 mm: d.',
        'Gibt es für das Profil eine Reihe in den SZS-C4-Tabellen, nimmt BeamSmith den kleineren Wert aus Formel und Tabelle (zwischen zwei Tabellenlängen linear interpoliert). Liegt L<sub>cr</sub> über der längsten Tabellenlänge, fällt das Profil aus der Liste.',
      ]);
    }
    if (t === 'timber') {
      return why('Wie knickt Holz?', [
        `λ = L<sub>cr</sub> / i, bezogen auf λ<sub>0</sub> = ${r.gov.lambda0 || 57} (57 für Vollholz, 60 für Brettschichtholz): λ<sub>rel</sub> = λ / λ<sub>0</sub>. Bis λ<sub>rel</sub> = 0.3 ist k<sub>c</sub> = 1.`,
        'Brettschichtholz ist gerader und gleichmässiger als Vollholz: β<sub>c</sub> = 0.1 statt 0.2, darum ein etwas höheres k<sub>c</sub>.',
        'Die Witterung mindert die Druckfestigkeit: η<sub>w</sub> = 1.0 geschützt, 0.8 teilweise geschützt, 0.6 direkt bewittert oder feucht.',
      ]);
    }
    if (t === 'eta') {
      return why('Wie liest man die Liste?', [
        'η = N<sub>Ed</sub> / N<sub>Rd</sub>: bis 100 % ist der Nachweis erfüllt.',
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

// Kopf des Ergebnisses: Titel, Ausnutzung, Urteil, Werte
function head(title, eta, state, verdict, detail) {
  return `<div class="d-head ${state}"><div class="d-head-title">${title}</div><div class="d-head-eta">${Number.isFinite(eta) ? bar(eta) : ''}<span class="d-verdict">${verdict}</span></div>${detail ? `<div class="d-head-detail">${detail}</div>` : ''}</div>`;
}

const eq = (source) => `<div class="sol-eq">${tex(source)}</div>`;
const note = (html) => `<p class="sol-note">${html}</p>`;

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
  const offset = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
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

const sourceText = (p) => {
  let reference = String(p.doc || '').trim();
  if (String(p.pages || '').trim()) reference += `${reference ? ', ' : ''}Seite ${String(p.pages).trim()}`;
  let table = String(p.table || '').trim();
  if (table === TIMBER_TABLE) table = 'Berechnete Rechteckquerschnitte Holz';
  if (table) reference += `${reference ? ' / ' : ''}${table}`;
  return reference;
};

// Woher die Grunddaten stammen (SourceProvenanceText der Desktop-App)
function provenance(p) {
  const doc = String(p.doc || '').toUpperCase();
  if (doc.includes('ARCELORMITTAL')) return 'Grunddaten (Gewicht, A, I, W, Abmessungen) aus der öffentlichen ArcelorMittal-Profiltabelle, wie in der Desktop-App normalisiert; Nachweiswerte rechnet BeamSmith selbst.';
  if (p.timber) return 'Berechnete Rechteckquerschnitte: A, I, W und Eigengewicht aus b, h und der Holzart, Bemessungswerte nach SIA 265 der gewählten Festigkeitsklasse.';
  return 'Grunddaten aus der angegebenen Quelle, wie in der Desktop-App normalisiert; Nachweiswerte rechnet BeamSmith selbst.';
}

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
  const demandName = designMode || list.context.onlyTimber ? 'M<sub>Ed</sub>' : 'M<sub>d</sub>';
  const filterText = designMode || list.context.onlyTimber ? 'M<sub>Rd</sub> ≥ M<sub>Ed</sub>' : list.context.mayIncludeTimber ? 'M<sub>R</sub> ≥ M<sub>d</sub>, Holz: M<sub>Rd</sub> ≥ M<sub>Ed</sub>' : 'M<sub>R</sub> ≥ M<sub>d</sub>';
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
    const topHtml = head(empty ? 'Kein Profil in der Liste' : 'Kein Profil reicht', empty ? NaN : 2, 'bad', empty ? '✕ kein Nachweis' : '✕ Nachweis nicht erfüllt',
      empty ? 'Kein Profil für diese Filter – Verwendung, Kategorie, Familie, Güte oder Suche ändern.' : `Erforderlich: ${demandName} = ${det(list.requiredMoment)} kNm${nText}. Andere Familie, Güte, Achse oder „2x Profil“ wählen.`);
    return { top: `${topHtml}${table}`, steps: '' };
  }

  const r = chosen;
  const p = r.profile;
  applyTarget = { profile: p, n: r.n, axis, selfWeight: b.selfWeight };
  exp = { kind: 'beam', r, selfWeight: b.selfWeight };
  const demand = r.useMRd ? 'M_{Ed}' : 'M_d';
  const resistance = r.useMRd ? (r.n > 1 ? 'M_{Rd,tot}' : 'M_{Rd}') : r.n > 1 ? 'M_{R,tot}' : 'M_R';
  const resHtml = r.useMRd ? `M<sub>Rd${r.n > 1 ? ',tot' : ''}</sub>` : `M<sub>R${r.n > 1 ? ',tot' : ''}</sub>`;
  const demandHtml = r.useMRd ? 'M<sub>Ed</sub>' : 'M<sub>d</sub>';
  const momentHtml = r.reanalyzed ? 'M<sub>max,p</sub>' : 'M<sub>max</sub>';
  const nameText = `${r.n > 1 ? `${r.n}x ` : ''}${p.name}`;
  const badge = manual ? '' : ' <span class="d-auto">automatisch gewählt</span>';
  const state = !r.hasCheck ? 'warn' : r.ok ? 'good' : 'bad';
  const verdict = !r.hasCheck ? '⚠ Kein Momentennachweis' : r.ok ? '✓ Nachweis erfüllt' : '✕ Nachweis nicht erfüllt';
  const fyText = p.timber ? '' : ` · f<sub>y</sub> = ${det(r.fy)} N/mm²`;
  const detail = `${momentHtml} = ${det(r.maxMoment)} kNm · ${demandHtml} = ${det(r.requiredMoment)} kNm · ${resHtml} = ${det(r.checkResistance)} kNm · ${escapeHtml(r.gradeText)}${fyText} · g<sub>k${r.n > 1 ? ',tot' : ''}</sub> = ${det(r.gk)} kN/m`
    + ` <button type="button" class="small" data-apply title="E, I und A dieses Profils${b.selfWeight ? ' und sein Eigengewicht' : ''} in die Karte „Träger“ übernehmen (wie in der Desktop-App)">Profil übernehmen</button>`;
  const top = head(`${escapeHtml(nameText)} ${escapeHtml(r.gradeText)}${badge}`, r.hasCheck ? r.eta : NaN, state, verdict, detail);
  const caption = `${escapeHtml(nameText)} · ${p.timber ? `${escapeHtml(p.family)}, ` : ''}Biegung um ${axis}`;
  return { top: resultTop(top, table, sketchOf(p), caption), steps: beamSteps(r, b, base, { demand, resistance, demandHtml, resHtml, momentHtml }) };
}

function beamSteps(r, b, base, names) {
  const p = r.profile;
  const axis = r.axis;
  const n = r.n;
  const { demand, resistance, demandHtml, resHtml, momentHtml } = names;
  const wMath = r.wKind === 'pl' ? `W_{pl,${axis}}` : r.wKind === 'el' ? `W_{el,${axis}}` : `W_{${axis}}`;
  const mMath = r.reanalyzed ? '|M_{max,p}|' : '|M_{max}|';
  let html = '';
  // Holz: Querschnittswerte aus b und h (ohne Nummer, wie in der Desktop-App)
  if (p.timber) {
    const iFormula = axis === 'z' ? `I_{z${n > 1 ? ',tot' : ''}} = ${n > 1 ? `${n} \\cdot ` : ''}\\frac{h \\cdot b^3}{12}` : `I_{y${n > 1 ? ',tot' : ''}} = ${n > 1 ? `${n} \\cdot ` : ''}\\frac{b \\cdot h^3}{12}`;
    const wFormula = axis === 'z' ? `W_{z} = \\frac{h \\cdot b^2}{6}` : `W_{y} = \\frac{b \\cdot h^2}{6}`;
    let body = note('A (Querschnittsfläche), I (Flächenträgheitsmoment) und W (Widerstandsmoment) werden aus b (Breite) und h (Höhe) hergeleitet. I ist die geometrische Querschnittsgrösse; zusammen mit E beschreibt EI die Biegesteifigkeit. W ist die Grundlage für den Momentennachweis um die gewählte Achse.');
    body += eq(`A = b \\cdot h = ${tn(p.b)} \\cdot ${tn(p.h)} \\approx ${tn(p.A)}${unit('mm^2')}`);
    body += eq(`${iFormula} \\approx ${tn(inertia(p, axis) * n)}${unit('mm^4')},\\quad ${wFormula} \\approx ${tn(r.W)}${unit('mm^3')}`);
    body += note(`Das charakteristische Eigengewicht g<sub>k</sub> je Meter folgt aus der normativen Raumlast γ<sub>g</sub> der Holzart und der Querschnittsfläche. Die Festigkeitswerte stammen aus der Klasse ${escapeHtml(p.grade)}.`);
    body += eq(`g_k = \\gamma_g \\cdot A / 10^6 = ${factor(r.unitWeight)} \\cdot ${tn(p.A)} / 10^6 \\approx ${det(selfWeight(p))}${unit('kN/m')}`);
    body += eq(`E_{0,mean} = ${tn(r.E)}${unit('N/mm^2')},\\quad f_{m,k} = ${det(r.fy)}${unit('N/mm^2')},\\quad f_{m,d} = ${det(r.timberBase)}${unit('N/mm^2')}`);
    if (r.kKind === 'kh') {
      body += note('Bei Brettschichtholz mit Biegung um die y-Achse und h &lt; 600 mm wird der Bemessungswert mit dem Höhenbeiwert k<sub>h</sub> bestimmt.');
      body += eq(`k_h = \\min\\left(1.1, \\left(\\frac{600}{h}\\right)^{0.1}\\right) = \\min\\left(1.1, \\left(\\frac{600}{${tn(p.h)}}\\right)^{0.1}\\right) \\approx ${det(r.kFactor, 3)}`);
      body += eq(`f_{m,d,eff} = k_h \\cdot f_{m,d} = ${det(r.kFactor, 3)} \\cdot ${det(r.timberBase)} \\approx ${det(r.designStrength)}${unit('N/mm^2')}`);
    } else if (r.kKind === 'ksys') {
      body += note('Bei Brettschichtholz mit Biegung um die z-Achse erfasst k<sub>sys</sub> den Systemeffekt der 40 mm starken Lamellen.');
      body += eq(`n_{lam} = \\frac{h}{40} = \\frac{${tn(p.h)}}{40} \\approx ${det(p.h / 40)},\\quad k_{sys} = \\min\\left(1.2, 1 + 0.2 \\cdot \\frac{n_{lam} - 1}{3}\\right) \\approx ${det(r.kFactor, 3)}`);
      body += eq(`f_{m,d,eff} = k_{sys} \\cdot f_{m,d} = ${det(r.kFactor, 3)} \\cdot ${det(r.timberBase)} \\approx ${det(r.designStrength)}${unit('N/mm^2')}`);
    } else {
      body += eq(`f_{m,d,eff} = f_{m,d} = ${det(r.designStrength)}${unit('N/mm^2')}`);
    }
    body += note('Nachweis nach SIA 265 für einen geraden, konstant rechteckigen, gegen Kippen gehaltenen Träger in Feuchteklasse 1 (η<sub>w</sub> = 1.0) bei allgemeiner Einwirkung (η<sub>t</sub> = 1.0, k<sub>m</sub> = 1.0).');
    html += freeStep(n > 1 ? 'Querschnittswerte der Holzprofilgruppe' : 'Querschnittswerte des Holzprofils', `${escapeHtml(p.family)}, ${escapeHtml(p.grade)}`, body, 'section');
  }
  if (r.hasCheck) {
    // 1. Bemessungsmoment
    let body = note(r.reanalyzed
      ? `<b>Ausgangspunkt:</b> ${momentHtml} wird mit dem Eigengewicht g<sub>k${n > 1 ? ',tot' : ''}</sub> = ${det(r.gk)} kN/m und der Biegesteifigkeit EI${n > 1 ? '<sub>tot</sub>' : ''} ${n > 1 ? 'der Profilgruppe' : 'dieses Profils'} berechnet.`
      : base.excludes
        ? '<b>Ausgangspunkt:</b> M<sub>max</sub> stammt aus der aktuellen Trägerberechnung ohne das Eigengewicht des zuvor übernommenen Profils.'
        : '<b>Ausgangspunkt:</b> M<sub>max</sub> stammt aus der aktuellen Trägerberechnung.');
    if (r.useMRd) {
      body += note(p.timber
        ? `Für Holz wird der Nachweis mit Bemessungswerten geführt. ${momentHtml} wird mit dem Lastfaktor multipliziert; daraus ergibt sich M<sub>Ed</sub>.`
        : `Das maximale Moment ${momentHtml} wird mit dem Lastfaktor multipliziert. Daraus ergibt sich das Bemessungsmoment M<sub>Ed</sub>.`);
      body += eq(`M_{Ed} = ${mMath} \\cdot \\gamma_F = ${det(r.maxMoment)} \\cdot ${factor(loadFactor())} \\approx ${det(r.requiredMoment)}${unit('kNm')}`);
    } else {
      body += note(`Im M<sub>R</sub>/M<sub>d</sub>-Nachweis wird ${momentHtml} mit dem Lastfaktor und γ<sub>M</sub> = ${factor(MOMENT_FACTOR)} multipliziert. Daraus ergibt sich M<sub>d</sub>.`);
      body += eq(`M_d = ${mMath} \\cdot \\gamma_F \\cdot \\gamma_M = ${det(r.maxMoment)} \\cdot ${factor(loadFactor())} \\cdot ${factor(MOMENT_FACTOR)} \\approx ${det(r.requiredMoment)}${unit('kNm')}`);
    }
    html += step(1, 'Bemessungsmoment', r.useMRd ? 'M<sub>Rd</sub>/M<sub>Ed</sub>-Nachweis' : 'M<sub>R</sub>/M<sub>d</sub>-Nachweis', body, 'moment');
  }
  // 2. Profilwiderstand
  if (r.checkResistance > EPS) {
    let body = '';
    if (r.hasCheck) {
      if (n > 1) body += note(`Der Momentenwiderstand der Profilgruppe ${resHtml} ist die Summe der Widerstände von ${n} identischen Profilen und beträgt ${det(r.checkResistance)} kNm. ${demandHtml} wird mit ${resHtml} verglichen.`);
      else if (p.timber) body += note('M<sub>Rd</sub> wird aus W und der Bemessungsbiegefestigkeit f<sub>m,d,eff</sub> berechnet. M<sub>Ed</sub> wird mit M<sub>Rd</sub> verglichen.');
      else body += note(`${resHtml} wird aus W${r.useMRd ? ', ' : ' und '}f<sub>y</sub> der gewählten Stahlgüte ${escapeHtml(r.gradeText)}${r.useMRd ? ' und γ<sub>M</sub>' : ''} berechnet. ${demandHtml} wird mit ${resHtml} verglichen.${r.gradeText.includes('*') ? ' Das * kennzeichnet die für die Widerstandsberechnung verwendete Stahlgüte (das Profil hat keine eigene).' : ''}`);
    }
    const nPart = n > 1 ? `${n} \\cdot ` : '';
    if (p.timber) {
      body += eq(`${resistance} = ${nPart}\\frac{${wMath} \\cdot f_{m,d,eff}}{10^6} = ${nPart}\\frac{${tn(r.W)} \\cdot ${det(r.designStrength)}}{10^6} \\approx ${det(r.checkResistance)}${unit('kNm')}`);
    } else if (r.tableResistance > 0) {
      body += eq(r.useMRd
        ? `${resistance} = ${nPart}M_{Rd,${r.wKind || 'el'},${axis}} \\approx ${det(r.checkResistance)}${unit('kNm')}`
        : `${resistance} = ${nPart}M_{Rd,${r.wKind || 'el'},${axis}} \\cdot \\gamma_M = ${nPart}${det(r.tableResistance)} \\cdot ${factor(r.safety)} \\approx ${det(r.checkResistance)}${unit('kNm')}`);
    } else if (r.useMRd) {
      body += eq(`${resistance} = ${nPart}\\frac{${wMath} \\cdot f_y}{\\gamma_M \\cdot 10^6} = ${nPart}\\frac{${tn(r.W)} \\cdot ${det(r.fy)}}{${factor(r.safety)} \\cdot 10^6} \\approx ${det(r.checkResistance)}${unit('kNm')}`);
    } else {
      body += eq(`${resistance} = ${nPart}\\frac{${wMath} \\cdot f_y}{10^6} = ${nPart}\\frac{${tn(r.W)} \\cdot ${det(r.fy)}}{10^6} \\approx ${det(r.checkResistance)}${unit('kNm')}`);
    }
    if (!p.timber) body += note(`${escapeHtml(p.name)}: ${r.wKind === 'pl' ? 'plastisches' : 'elastisches'} Widerstandsmoment ${r.wKind === 'pl' ? 'W<sub>pl' : 'W<sub>el'},${axis}</sub> aus der Profiltabelle, f<sub>y</sub> = ${det(r.fy)} N/mm² (${escapeHtml(r.grade)}).`);
    html += step(r.hasCheck ? 2 : 1, 'Profilwiderstand', `Biegung um ${axis}`, body, 'resistance');
  }
  if (r.hasCheck && r.fy > EPS) {
    // 3. Erforderliches Widerstandsmoment
    let body = note(`Aus dem Bemessungsmoment wird W<sub>req</sub> berechnet, das erforderliche Mindestwiderstandsmoment für die Achse ${axis}.`);
    if (p.timber) body += eq(`W_{req} = \\frac{M_{Ed} \\cdot 10^6}{f_{m,d,eff}} = \\frac{${det(r.requiredMoment)} \\cdot 10^6}{${det(r.designStrength)}} \\approx ${tn(r.wReq * 1000)}${unit('mm^3')} \\approx ${det(r.wReq)}${unit('cm^3')}`);
    else if (r.useMRd) body += eq(`W_{req} = \\frac{M_{Ed} \\cdot \\gamma_M \\cdot 10^6}{f_y} = \\frac{${det(r.requiredMoment)} \\cdot ${factor(r.safety)} \\cdot 10^6}{${det(r.fy)}} \\approx ${tn(r.wReq * 1000)}${unit('mm^3')} \\approx ${det(r.wReq)}${unit('cm^3')}`);
    else body += eq(`W_{req} = \\frac{M_d \\cdot 10^6}{f_y} = \\frac{${det(r.requiredMoment)} \\cdot 10^6}{${det(r.fy)}} \\approx ${tn(r.wReq * 1000)}${unit('mm^3')} \\approx ${det(r.wReq)}${unit('cm^3')}`);
    if (n > 1) body += eq(`W_{req,1} = \\frac{W_{req}}{${n}} \\approx ${det(r.wReq1)}${unit('cm^3')}`);
    const wHave = r.W / 1000;
    body += note(`Vorhanden: ${r.wKind === 'pl' ? 'W<sub>pl' : 'W<sub>el'},${axis}</sub> = ${det(wHave)} cm³ je Profil ${wHave >= r.wReq1 - 1e-9 ? '≥' : '&lt;'} W<sub>req${n > 1 ? ',1' : ''}</sub>.`);
    html += step(3, 'Erforderliches Widerstandsmoment', '', body, 'wreq');
  }
  if (r.hasCheck) {
    // 4. Ausnutzung
    const good = r.eta <= 1;
    const over = pct(r.eta).startsWith('>');
    let body = note(`η ist das Verhältnis von ${demandHtml} zu ${resHtml}. ${over ? 'Die Ausnutzung liegt über 100 %. ' : `Die Ausnutzung beträgt ${pct(r.eta)} %. `}${good ? 'Der Momentennachweis ist erfüllt.' : 'Das Bemessungsmoment übersteigt den Momentenwiderstand.'}`);
    const line = over
      ? `\\eta = \\frac{${demand}}{${resistance}} \\approx \\frac{${det(r.requiredMoment)}}{${det(r.checkResistance)}} \\quad\\Rightarrow\\quad \\eta > 100\\,\\%${ok(false)}`
      : `\\eta = \\frac{${demand}}{${resistance}} \\approx \\frac{${det(r.requiredMoment)}}{${det(r.checkResistance)}} \\approx ${pct(r.eta)}\\,\\% \\ ${good ? '\\le' : '>'} 100\\,\\%${ok(good)}`;
    body = `<div class="d-check-line">${tex(line)} ${bar(r.eta)}</div>${body}`;
    html += step(4, 'Ausnutzung', '', body, 'eta');
  }
  const wLabel = `${r.wKind === 'pl' ? 'W<sub>pl' : 'W<sub>el'},${axis}${n > 1 ? ',tot' : ''}</sub>`;
  html += `<p class="sol-note">${wLabel} = ${det((r.W * n) / 1000)} cm³, I<sub>${axis}${n > 1 ? ',tot' : ''}</sub> = ${det(r.I / 1e4)} cm⁴, A${n > 1 ? '<sub>tot</sub>' : ''} = ${det(r.A / 100)} cm² · Quelle: ${escapeHtml(sourceText(p))}. ${provenance(p)}</p>`;
  return html;
}

// ---------- Stütze ----------

function columnInput(c, last) {
  if (c.source === 'manual') {
    if (!(c.N > 0)) return { error: 'Die Bemessungs-Druckkraft N<sub>Ed</sub> muss eine Zahl grösser als 0 kN sein.' };
    return { NEd: c.N, fromSupport: false };
  }
  if (!(c.gamma > 0)) return { error: 'Der Lastbeiwert muss eine Zahl grösser als 0 sein.' };
  if (!last || !last.result || !last.result.ok) return { error: 'Das System oben ist noch nicht lösbar – ohne Auflagerkraft keine Normalkraft. System vervollständigen oder „N<sub>Ed</sub> von Hand“ wählen.' };
  const supports = supportOptions(last);
  if (!supports.length) return { error: 'Im System gibt es nur Einspannungen – der Stützenfinder bietet ihre Auflagerkraft nicht an. „N<sub>Ed</sub> von Hand“ wählen.' };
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
    return `<p class="d-empty">Keine Druckkraft gewählt: ${input.support ? `Lager ${escapeHtml(input.support.name)} hat R<sub>k</sub> = ${det(input.support.Rz)} kN (nach oben positiv). Ein Lager mit Druck wählen oder „N<sub>Ed</sub> von Hand“.` : ''}</p>`;
  }
  const exposure = EXPOSURES.find((e) => e.id === c.exposure) || EXPOSURES[0];
  const filter = { category: c.category, family: c.family, grade: c.grade, search: c.search };
  const all = columnCandidates({ library: data.library, filter, NEd: input.NEd, lcrMM, exposureFactor: exposure.factor, c4: data.c4, onlyFit: false });
  let chosen = c.profile ? all.rows.find((r) => r.profile.key === c.profile) : null;
  const manual = !!chosen;
  const rows = c.onlyFit ? all.rows.filter((r) => r.eta <= 1 || r === chosen) : all.rows;
  if (!chosen) chosen = rows[0] || null;
  const demandText = `N<sub>Ed</sub> = ${fixed(input.NEd, 2)} kN, L<sub>cr</sub> = ${fixed(lcrMM, 0)} mm`;
  const outText = all.outOfRange ? ` · ${all.outOfRange} ausserhalb der C4-Tabelle` : '';
  const famCol = !c.family;
  const headRow = `<tr><th>Profil</th>${famCol ? '<th>Familie</th>' : ''}<th>Klasse</th><th class="num">A [cm²]</th><th class="num">N<sub>cr</sub> [kN]</th><th class="num">N<sub>Rd</sub> [kN]</th><th class="num">η</th><th class="c"></th><th class="c">Achse</th></tr>`;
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
    const why = none && all.outOfRange
      ? `L<sub>cr</sub> = ${det(lcrMM)} mm liegt bei ${all.outOfRange === 1 ? 'dem Profil' : `allen ${all.outOfRange} Profilen`} über der längsten Knicklänge der SZS-C4-Tabelle – solche Profile fallen wie in der Desktop-App aus der Liste. Kürzere Knicklänge oder andere Filter wählen.`
      : none ? 'Kein Profil für diese Filter.' : `N<sub>Ed</sub> = ${det(input.NEd)} kN, L<sub>cr</sub> = ${det(lcrMM)} mm – andere Kategorie, Familie, Güte oder kürzere Knicklänge wählen.`;
    const topHtml = head(none ? 'Kein Profil in der Liste' : 'Kein Profil reicht', none ? NaN : 2, 'bad', none ? '✕ kein Nachweis' : '✕ Nachweis nicht erfüllt', why);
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
  const detail = `N<sub>Rd</sub> = ${det(r.nrd)} kN (Knicken um ${r.axis}) · N<sub>Ed</sub> = ${det(input.NEd)} kN · L<sub>cr</sub> = ${det(lcrMM)} mm · ${escapeHtml(euler.name)} | k = ${det(euler.k, 2)} · ${escapeHtml(gradeText(p))}${fyText}`;
  const top = head(`${escapeHtml(p.name)} ${escapeHtml(gradeText(p))}${badge}`, r.eta, r.ok ? 'good' : 'bad', r.ok ? '✓ Ausnutzung ≤ 100 %' : '✕ N<sub>Ed</sub> &gt; N<sub>Rd</sub>', detail);
  const caption = sameAxes ? `${escapeHtml(p.name)} · beide Achsen gleich` : `${escapeHtml(p.name)} · <b class="d-sec-red">rot</b>: knickt um ${r.axis}`;
  return { top: resultTop(top, table, sketchOf(p, sameAxes ? null : r.axis), caption), steps: columnSteps(r, input, euler, lengthMM, lcrMM, exposure, gradeText(p)) };
}

function columnSteps(r, input, euler, lengthMM, lcrMM, exposure, gradeText) {
  const p = r.profile;
  const gov = r.gov;
  const axis = r.axis;
  let html = '';
  // Herkunft von N_Ed
  let body = note(input.fromSupport ? 'N<sub>Ed</sub> wird aus Auflagerreaktion und Lastbeiwert γ<sub>Q</sub> berechnet.' : 'N<sub>Ed</sub> ist der eingegebene Wert der Druckkraft.');
  body += input.fromSupport
    ? eq(`N_{Ed} = R_k \\cdot \\gamma_Q = ${det(input.Rk)} \\cdot ${det(input.gamma, 2)} \\approx ${det(input.NEd)}${unit('kN')}`)
    : eq(`N_{Ed} = ${det(input.NEd)}${unit('kN')}`);
  if (input.fromSupport) body += note(`R<sub>k</sub>: Auflagerkraft von Lager ${escapeHtml(input.support.name)} (${escapeHtml(SUPPORT_NAMES[input.support.type] || input.support.type)}, x = ${fixed(input.support.x, 2)} m) aus der Berechnung oben.`);
  html += freeStep('Bemessungs-Druckkraft N<sub>Ed</sub>', input.fromSupport ? `aus Lager ${escapeHtml(input.support.name)}` : 'von Hand', body, 'ned');
  // 1. Querschnitt und Knicklänge
  body = note('Verwendet werden die Querschnittsfläche A sowie die Flächenträgheitsmomente I<sub>y</sub> und I<sub>z</sub> des gewählten Profils.');
  body += eq(`A = ${tn(effectiveArea(p))}${unit('mm^2')},\\quad I_y = ${tn(inertia(p, 'y'))}${unit('mm^4')},\\quad I_z = ${tn(inertia(p, 'z'))}${unit('mm^4')}`);
  body += note(`Die wirksame Knicklänge L<sub>cr</sub> ergibt sich aus der Stützenlänge und dem gewählten Knickfall: ${escapeHtml(euler.text)}`);
  body += eq(`L_{cr} = k \\cdot L = ${det(euler.k, 2)} \\cdot ${tn(lengthMM)} \\approx ${tn(lcrMM)}${unit('mm')}`);
  html += step(1, 'Querschnitt und Knicklänge', '', body, 'length');
  // 2. Vergleich der Knickachsen
  body = '';
  if (r.y.ok && r.z.ok) {
    body += note('Die Druckwiderstände werden für die Knickachsen y und z berechnet. Der kleinere Widerstand bestimmt die massgebende Achse.');
    body += `<div class="sol-res">${tex(`N_{Rd} = \\min(N_{Rd,y}, N_{Rd,z}) = \\min(${det(r.y.nrd)}, ${det(r.z.nrd)}) \\approx ${det(r.nrd)}${unit('kN')} \\;\\Rightarrow\\; N_{Rd} = N_{Rd,${axis}}`)}</div>`;
  }
  body += note(`Für die massgebende Knickachse ${axis} wird der Trägheitsradius i aus I<sub>${axis}</sub> und A berechnet.`);
  body += eq(`i_${axis} = \\sqrt{\\frac{I_${axis}}{A}} = \\sqrt{\\frac{${tn(gov.I)}}{${tn(gov.A)}}} \\approx ${det(gov.radius)}${unit('mm')}`);
  body += note(p.timber
    ? 'Die ideale Euler-Knicklast N<sub>cr</sub> wird nur zur Information angegeben. Der Holznachweis verwendet sie nicht; die bezogene Schlankheit λ<sub>rel</sub> folgt unten aus λ und λ<sub>0</sub>.'
    : 'Die ideale Euler-Knicklast N<sub>cr</sub> wird aus E, dem Flächenträgheitsmoment der massgebenden Achse und L<sub>cr</sub> berechnet.');
  body += eq(`N_{cr,${axis}} = \\frac{\\pi^2 \\cdot E \\cdot I_${axis}}{L_{cr}^2 \\cdot 1000} = \\frac{\\pi^2 \\cdot ${tn(gov.E)} \\cdot ${tn(gov.I)}}{${tn(lcrMM)}^2 \\cdot 1000} \\approx ${det(gov.ncr)}${unit('kN')}`);
  html += step(2, 'Vergleich der Knickachsen', `massgebend: ${axis}`, body, 'axes');
  // 3. Holz bzw. Stahl
  if (p.timber) {
    body = note('Die Schlankheit λ wird aus L<sub>cr</sub> und i berechnet.');
    body += eq(`\\lambda_${axis} = \\frac{L_{cr}}{i_${axis}} = \\frac{${tn(lcrMM)}}{${det(gov.radius)}} \\approx ${det(gov.slenderness)}`);
    body += note('Die bezogene Schlankheit λ<sub>rel</sub> wird aus λ und dem Referenzwert λ<sub>0</sub> berechnet: 57 für Vollholz und 60 für Brettschichtholz.');
    body += eq(`\\lambda_{rel} = \\frac{\\lambda_${axis}}{\\lambda_0} = \\frac{${det(gov.slenderness)}}{${det(gov.lambda0)}} \\approx ${det(gov.lambdaRel, 3)}`);
    if (gov.lambdaRel < 0.3) {
      body += note('Da λ<sub>rel</sub> kleiner als 0.3 ist, wird der Knickbeiwert k<sub>c</sub> = 1.0 angesetzt.');
      body += eq('\\lambda_{rel} < 0.3 \\;\\Rightarrow\\; k_c = 1.0');
    } else {
      body += note('Mit λ<sub>rel</sub> und β<sub>c</sub> werden k und der Knickbeiwert k<sub>c</sub> berechnet.');
      body += eq(`k = 0.5 \\cdot (1 + \\beta_c (\\lambda_{rel} - 0.3) + \\lambda_{rel}^2) = 0.5 \\cdot (1 + ${det(gov.betaC, 2)} \\cdot (${det(gov.lambdaRel, 3)} - 0.3) + ${det(gov.lambdaRel, 3)}^2) \\approx ${det(gov.k, 3)}`);
      body += eq(`k_c = \\min\\left(1, \\frac{1}{k + \\sqrt{k^2 - \\lambda_{rel}^2}}\\right) = \\min\\left(1, \\frac{1}{${det(gov.k, 3)} + \\sqrt{${det(gov.k, 3)}^2 - ${det(gov.lambdaRel, 3)}^2}}\\right) \\approx ${mathNum(gov.reduction, 4)}`);
    }
    body += note(`Für die Witterung „${escapeHtml(exposure.text)}“ wird die Bemessungs-Druckfestigkeit mit η<sub>w</sub> = ${det(exposure.factor, 2)} und für eine allgemeine Einwirkung mit η<sub>t</sub> = 1.0 berechnet.`);
    body += eq(`f_{c,0,d,eff} = \\eta_w \\cdot \\eta_t \\cdot f_{c,0,d} = ${det(exposure.factor, 2)} \\cdot 1.0 \\cdot ${det(gov.fc0dBase)} \\approx ${det(gov.fc0d)}${unit('N/mm^2')}`);
    body += `<div class="sol-res">${tex(`N_{Rd} = k_c \\cdot f_{c,0,d,eff} \\cdot A / 1000 = ${mathNum(gov.reduction, 4)} \\cdot ${det(gov.fc0d)} \\cdot ${tn(gov.A)} / 1000 \\approx ${det(gov.nrd)}${unit('kN')}`)}</div>`;
    html += step(3, 'Holz: Schlankheit und Knickbeiwert', `${escapeHtml(p.family)}, ${escapeHtml(p.grade)}`, body, 'timber');
  } else {
    body = note(`Die bezogene Schlankheit wird aus A, der Streckgrenze f<sub>y</sub> der Stahlgüte ${escapeHtml(gradeText)} und N<sub>cr</sub> berechnet.`);
    body += eq(`\\bar{\\lambda} = \\sqrt{\\frac{A \\cdot f_y}{N_{cr} \\cdot 1000}} = \\sqrt{\\frac{${tn(gov.A)} \\cdot ${det(gov.fy)}}{${det(gov.ncr)} \\cdot 1000}} \\approx ${det(gov.lambdaRel, 3)}`);
    body += note(`Verwendet wird Knickkurve ${gov.curve} mit α = ${det(gov.alpha, 2)} (${curveReason(p, axis)}). Daraus werden Φ und der auf 1 begrenzte Reduktionsbeiwert χ berechnet.`);
    body += eq(`\\Phi = 0.5 \\cdot (1 + \\alpha (\\bar{\\lambda} - 0.2) + \\bar{\\lambda}^2) = 0.5 \\cdot (1 + ${det(gov.alpha, 2)} \\cdot (${det(gov.lambdaRel, 3)} - 0.2) + ${det(gov.lambdaRel, 3)}^2) \\approx ${det(gov.phi, 3)}`);
    body += eq(`\\chi = \\min\\left(1, \\frac{1}{\\Phi + \\sqrt{\\Phi^2 - \\bar{\\lambda}^2}}\\right) = \\min\\left(1, \\frac{1}{${det(gov.phi, 3)} + \\sqrt{${det(gov.phi, 3)}^2 - ${det(gov.lambdaRel, 3)}^2}}\\right) \\approx ${mathNum(gov.reduction, 4)}`);
    body += note(`Der Knickwiderstand wird aus χ, A, f<sub>y</sub> und γ<sub>M</sub> = ${det(gov.gammaM, 2)} berechnet.`);
    const formula = `\\chi \\cdot A \\cdot f_y / \\gamma_M / 1000 = ${mathNum(gov.reduction, 4)} \\cdot ${tn(gov.A)} \\cdot ${det(gov.fy)} / ${det(gov.gammaM, 2)} / 1000`;
    const t = gov.c4;
    if (t && t.status === 'found') {
      body += eq(`N_{b,Rd,calc} = ${formula} \\approx ${det(gov.formulaNrd)}${unit('kN')}`);
      if (t.interpolated) {
        body += note(`Der Tabellenwiderstand (SZS C4, ${escapeHtml(canonicalGrade(p, gradeText))}) wird zwischen den benachbarten tabellierten Knicklängen L<sub>1</sub> = ${det(t.lower.L)} mm und L<sub>2</sub> = ${det(t.upper.L)} mm linear auf L<sub>cr</sub> = ${det(lcrMM)} mm interpoliert.`);
        body += eq(`N_{Rd,\\mathrm{tab}} = N_1 + (N_2 - N_1) \\cdot \\frac{L_{cr} - L_1}{L_2 - L_1} = ${det(t.lower.N)} + (${det(t.upper.N)} - ${det(t.lower.N)}) \\cdot \\frac{${tn(lcrMM)} - ${tn(t.lower.L)}}{${tn(t.upper.L)} - ${tn(t.lower.L)}} \\approx ${det(t.resistance)}${unit('kN')}`);
      } else {
        body += note(Math.abs(lcrMM - t.upper.L) <= 0.001
          ? `L<sub>cr</sub> = ${det(lcrMM)} mm entspricht der tabellierten Knicklänge L<sub>tab</sub> (SZS C4); der Tabellenwert wird ohne Interpolation verwendet.`
          : `L<sub>cr</sub> = ${det(lcrMM)} mm liegt unterhalb der ersten verwertbaren tabellierten Knicklänge L<sub>tab</sub> = ${det(t.upper.L)} mm. Der Tabellenwert bei L<sub>tab</sub> wird ohne Interpolation verwendet; das liegt auf der sicheren Seite.`);
        body += eq(`N_{Rd,\\mathrm{tab}} = N_{Rd,\\mathrm{tab}}(L_{tab} = ${tn(t.upper.L)}\\,\\mathrm{mm}) = ${det(t.resistance)}${unit('kN')}`);
      }
      body += note('N<sub>Rd</sub> wird als kleinerer Wert aus dem berechneten und dem tabellierten Widerstand angesetzt.');
      body += `<div class="sol-res">${tex(`N_{Rd} = \\min(N_{b,Rd,calc}, N_{Rd,\\mathrm{tab}}) = \\min(${det(gov.formulaNrd)}, ${det(t.resistance)}) \\approx ${det(gov.nrd)}${unit('kN')} \\;\\Rightarrow\\; N_{Rd} = ${gov.fromTable ? 'N_{Rd,\\mathrm{tab}}' : 'N_{b,Rd,calc}'}`)}</div>`;
      body += note(gov.fromTable
        ? 'Massgebend ist der Tabellenwert N<sub>Rd,tab</sub>. Der Reduktionsbeiwert χ oben gehört zum berechneten Widerstand N<sub>b,Rd,calc</sub>; N<sub>Rd</sub> folgt hier aus der Tabelle und nicht aus χ · A · f<sub>y</sub> / γ<sub>M</sub>.'
        : 'Massgebend ist der berechnete Widerstand N<sub>b,Rd,calc</sub>.');
    } else {
      body += `<div class="sol-res">${tex(`N_{Rd} = N_{b,Rd,calc} = ${formula} \\approx ${det(gov.nrd)}${unit('kN')}`)}</div>`;
      body += note(`Für ${escapeHtml(p.name)} in ${escapeHtml(canonicalGrade(p, gradeText))} gibt es keine Reihe in den SZS-C4-Tabellen: Es gilt die Formel.`);
    }
    html += step(3, 'Stahl: Schlankheit und Knickkurve', `${escapeHtml(gradeText)}, Knickkurve ${gov.curve}`, body, 'steel');
  }
  // 4. Ausnutzung
  const good = r.eta <= 1;
  const over = pct(r.eta).startsWith('>');
  const line = over
    ? `\\eta = \\frac{N_{Ed}}{N_{Rd}} \\approx \\frac{${det(input.NEd)}}{${det(r.nrd)}} \\;\\Rightarrow\\; \\eta > 100\\,\\%${ok(false)}`
    : `\\eta = \\frac{N_{Ed}}{N_{Rd}} \\approx \\frac{${det(input.NEd)}}{${det(r.nrd)}} \\approx ${pct(r.eta)}\\,\\% \\ ${good ? '\\le' : '>'} 100\\,\\%${ok(good)}`;
  body = `<div class="d-check-line">${tex(line)} ${bar(r.eta)}</div>`;
  body += note(`Die Ausnutzung η entspricht dem Verhältnis von N<sub>Ed</sub> zu N<sub>Rd</sub>. ${good ? `Die Ausnutzung beträgt ${pct(r.eta)} %. Der Drucknachweis ist erfüllt.` : `N<sub>Ed</sub> = ${det(input.NEd)} kN übersteigt N<sub>Rd</sub> = ${det(r.nrd)} kN.`}`);
  html += step(4, 'Ausnutzung', '', body, 'eta');
  html += `<p class="sol-note">Quelle: ${escapeHtml(sourceText(p))}. ${provenance(p)}</p>`;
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
  const out = d.tab === 'beam' ? beamResult(d, last) : columnResult(d, last);
  // Oben das Ergebnis (Kopf, Profilliste), der Lösungsweg steht unten in der Karte „Lösungsweg“
  const top = typeof out === 'string' ? out : out.top;
  const steps = typeof out === 'string' ? '' : out.steps;
  const what = d.tab === 'beam' ? 'Träger (Momentennachweis)' : 'Stütze (Knicknachweis)';
  setResult(top + (steps ? '<p class="d-to-steps"><a href="#designSteps">Lösungsweg der Bemessung unten ↓</a></p>' : ''));
  setSteps(steps ? `<h3 class="sol-part">Bemessung: ${what}</h3>${steps}` : '');
}

function setSteps(html) {
  const element = $('designSteps');
  if (!element || element.__html === html) return;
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

