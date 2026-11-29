// Bemessungskarte: Träger und Stütze in Stahl und Holz. Die Profiltabelle wird erst beim ersten Gebrauch
// nachgeladen (data/profiles.js; Querschnittswerte selbst gerechnet, keine Werte aus Tabellenwerken).
//   Träger: wie im Unterricht und in StatiCulator Web – Biegung, Querkraft bzw. Schub, Querdruck (Holz) und
//   Durchbiegung; Rechnung und Lösungsweg gemeinsam mit StatiCulator (shared/beam-check.js, shared/beam-steps.js).
//   Die Profilliste (Filter, Ausnutzung, Eigengewicht je Profil, 2x Profil, „Profil übernehmen“) wie die
//   Profilbibliothek der Desktop-App.
//   Stütze: Liste und Filter wie der Stützenfinder der Desktop-App (Knicken um y und z), Rechnung und Lösungsweg
//   gemeinsam mit StatiCulator Web (shared/column-check.js, shared/column-steps.js: SIA 263 mit Klasse 4 nach
//   EN 1993-1-5, SIA 265); Seiten der SZS C4/C5 und der HBT nur zum Nachschlagen.
// Der Lösungsweg hat dieselbe Form wie in StatiCulator Web (shared/steps.js): Schritte 1 … n, Formelzeichen wie im
// Unterricht, am Schluss der Schritt „Nachweis“ mit  M_d / M_Rd = … < 1.0.
import {
  buildLibrary, beamCandidates, columnCandidates, beamFilterOptions, columnFilterOptions, beamFilterContext,
  columnFilterContext, BEAM_PRESETS, EULER_CASES, EXPOSURES, effectiveArea, inertia, selfWeight, elasticModulus,
  timberDims, isPerMetreWall, isUsuallyVertical, cmSection, tensionCandidates,
} from './bemessung.js';
import { solve, internalForces } from './statik.js';
import { deflectionSpans } from './beam-line.js';
import {
  step as baseStep, res, note, given, why, unit, underlined, proofLine, proofStep, designHead, percentText,
} from '../shared/steps.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
// Trägernachweis gemeinsam mit StatiCulator Web
import { TIMBER_BEAM, TIMBER_EXPOSURE, DEFLECTION_LIMITS, timberHeights, governingDeflection } from '../shared/beam-check.js';
import {
  failText, governingText, deflectionText, deflectionCell, actionsStep, steelBeamSteps, timberBeamSteps,
} from '../shared/beam-steps.js';
// Stützennachweis gemeinsam mit StatiCulator Web
import { columnLengths, steelGeometry } from '../shared/column-check.js';
import {
  manualLoadStep, lengthStep, steelColumnSteps, timberColumnSteps, axialProofItems, steelTensionSteps, timberTensionSteps,
} from '../shared/column-steps.js';
import { termsBox } from '../shared/design-terms.js';
// Erklärmodus: „Warum?“-Boxen gemeinsam mit StatiCulator Web
import { beamWhy, columnWhy, tensionWhy } from '../shared/explain.js';
import { enhanceSteps } from '../shared/step-list.js';
import { fixed, escapeHtml, parseNumber, plain } from '../shared/format.js';
// gespeicherte Auswahl älterer Versionen: „ROR 168x5“ heisst jetzt „ROR 168.3x5“ (Nenndurchmesser nach EN 10220)
import { nominalRoundName } from '../shared/steel-sections.js';

const $ = (id) => document.getElementById(id);

let data = null; // { library }
let loading = null;
let ctx = null; // { getDesign, getLast, getDecimals, getExplain, getLayout, getEnabled, setEnabled, onChange, getModel, applyProfile }
let explainOn = false; // Erklärmodus des Lösungswegs: „Warum?“-Boxen auch in der Bemessung
let supportSignature = ''; // Lager mit Auflagerkraft im Formular der Stütze (Formular passt sich an)
let applyTarget = null; // gewähltes Trägerprofil für „Profil übernehmen“

function ensureData() {
  if (data) return true;
  if (!loading) {
    loading = import('../data/profiles.js')
      .then((profiles) => {
        data = { library: buildLibrary(profiles.PROFILES, profiles.SOURCES) };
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
    // Träger: Profilliste (Verwendung, Filter, Achse, 2x Profil, Eigengewicht) wie die Desktop-App, Nachweis wie im
    // Unterricht: Lastbeiwert γ_F (1.0 = Lasten im System sind Bemessungswerte), Widerstand plastisch/elastisch,
    // Durchbiegung (Grenze l/…, auch für die Wahl), Holz: Feuchte und Auflagerlänge l_A (leer = nötige Länge).
    // Schnittgrössen aus dem System oben oder wie in StatiCulator Web von Hand (M_d, V_d; dann ohne Durchbiegung)
    beam: {
      source: 'system', M: null, V: null,
      preset: 'beam', category: '', family: 'IPE', grade: 'S235', search: '',
      axis: 'y', double: false, selfWeight: false, onlyFit: true, profile: '',
      gamma: 1, plastic: true, limit: 400, sls: false, exposure: 'dry', lA: null, qSpan: null,
    },
    // Stütze (Stützenfinder): N_d aus einem Auflager (R_k · γ_F) oder von Hand (N · γ_F, gammaN), Länge, Eulerfall
    // oder eigenes β, um die schwache Achse z anders gehalten (eigene Länge L_z, Fall bzw. β_z) wie in StatiCulator Web,
    // Filter, Witterung, k_c wie aus der HBT-Tabelle
    column: {
      source: 'support', support: '', gamma: 1.5, N: null, gammaN: 1, L: 3, euler: 2, beta: null,
      zOwn: false, Lz: null, eulerZ: 2, betaZ: null,
      category: '', family: 'HEB', grade: 'S235', search: '', exposure: 0, kcTable: true, onlyFit: true, profile: '',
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
    source: pick(b.source, ['system', 'manual'], 'system'),
    M: num(b.M, -1e6, 1e6, null),
    V: num(b.V, -1e6, 1e6, null),
    preset: pick(b.preset, BEAM_PRESETS.map((p) => p.id), 'beam'),
    category: typeof b.category === 'string' ? text(b.category, 40) : d.beam.category,
    family: typeof b.family === 'string' ? text(b.family, 40) : d.beam.family,
    grade: typeof b.grade === 'string' ? text(b.grade, 12) : d.beam.grade,
    search: text(b.search, 40),
    axis: pick(b.axis, ['y', 'z'], 'y'),
    double: b.double === true,
    selfWeight: b.selfWeight === true,
    onlyFit: b.onlyFit !== false,
    profile: text(b.profile, 80),
    // früherer Nachweis „M_R/M_d“ der Desktop-App (mode): gilt nicht mehr, der Lastbeiwert beginnt wie in StatiCulator bei 1.0
    gamma: num(b.gamma, 0.1, 10, 1),
    plastic: b.plastic !== false,
    limit: pick(b.limit, DEFLECTION_LIMITS.map(([v]) => v), 400),
    sls: b.sls === true,
    exposure: pick(b.exposure, TIMBER_EXPOSURE.map((e) => e.id), 'dry'),
    lA: num(b.lA, 10, 2000, null),
    // grösste Spannweite für diese Gleichlast q_d (kN/m), wie StatiCulator Web; leer = kein Schritt
    qSpan: num(b.qSpan, 0.001, 1e5, null),
  });
  const c = raw.column && typeof raw.column === 'object' ? raw.column : {};
  // Zustand der früheren Bemessungskarte (mit „material“): dort war gamma der Lastbeiwert γ_F = 1 der Bemessungswerte
  const legacy = 'material' in c;
  Object.assign(d.column, {
    source: c.source === 'manual' || (c.source === 'direct' && typeof c.N === 'number') ? 'manual' : 'support',
    support: legacy ? '' : text(c.support, 20),
    gamma: legacy ? 1.5 : num(c.gamma, 0.01, 10, 1.5),
    N: num(c.N, 1e-9, 1e7, null),
    // Lastbeiwert zu N von Hand; frühere Zustände hatten N_d direkt (= γ_F 1.0)
    gammaN: num(c.gammaN, 0.1, 10, 1),
    L: num(c.L, 0.01, 200, 3),
    euler: pick(c.euler, EULER_CASES.map((e) => e.id), 2),
    beta: num(c.beta, 0.1, 10, null),
    zOwn: c.zOwn === true,
    Lz: num(c.Lz, 0.01, 200, null),
    eulerZ: pick(c.eulerZ, EULER_CASES.map((e) => e.id), 2),
    betaZ: num(c.betaZ, 0.1, 10, null),
    category: typeof c.category === 'string' ? text(c.category, 40) : d.column.category,
    family: typeof c.family === 'string' ? text(c.family, 40) : d.column.family,
    grade: typeof c.grade === 'string' ? text(c.grade, 12) : d.column.grade,
    search: text(c.search, 40),
    exposure: pick(c.exposure, EXPOSURES.map((e) => e.id), 0),
    kcTable: c.kcTable !== false,
    onlyFit: c.onlyFit !== false,
    profile: nominalRoundName(text(c.profile, 80)),
  });
  d.beam.profile = nominalRoundName(d.beam.profile);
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
  // wie StatiCulator Web: Schnittgrössen aus dem System oben mit Lastbeiwert oder von Hand (M_d, V_d)
  rows.push(`<div class="d-row">${selectField('beam.source', 'Schnittgrössen', [['system', 'aus dem System oben (grösstes M und V)'], ['manual', 'von Hand eingeben']], b.source, { title: 'Aus dem System: M und V wie oben berechnet (mit dem Eigengewicht des Profils, wenn der Haken gesetzt ist). Von Hand: Bemessungswerte M_d und V_d eingeben – dann ohne Durchbiegung und Querdruck.' })}`
    + (b.source === 'manual'
      ? `${inputField('beam.M', 'M<sub>d</sub>', b.M, { unit: 'kNm' })}${inputField('beam.V', 'V<sub>d</sub>', b.V, { unit: 'kN' })}<span class="d-hint">Bemessungswerte; ohne System keine Durchbiegung und kein Querdruck</span>`
      : `${inputField('beam.gamma', 'Lastbeiwert γ<sub>F</sub>', b.gamma, { placeholder: '1.0' })}<span class="d-hint">1.0 = Lasten oben sind Bemessungswerte (q<sub>d</sub>, F<sub>d</sub>)</span>`)
    + '</div>');
  rows.push(`<div class="d-row"><span class="d-label">Achse</span>${segmented('beam.axis', [['y', 'y (stark)', 'Biegung um die starke Achse y'], ['z', 'z (schwach)', 'Biegung um die schwache Achse z (Holz: Balken liegt flach)']], b.axis, 'Achse')}`
    + (context.onlyTimber ? '' : selectField('beam.plastic', 'Widerstand', [['true', 'plastisch (Wpl)'], ['false', 'elastisch (Wel)']], String(b.plastic)))
    + checkField('beam.double', '2x Profil', b.double && !context.onlyTimber, context.onlyTimber ? 'Holzprofile werden als Einzelprofile bemessen.' : 'Zwei gleiche Profile nebeneinander: W, A_v, I und Eigengewicht doppelt (Holz einzeln)', context.onlyTimber)
    + checkField('beam.selfWeight', 'Eigengewicht', b.selfWeight, 'Das System wird für jedes Profil mit seinem Eigengewicht g_k und seinem EI neu gerechnet')
    + '</div>');
  rows.push(`<div class="d-row">${selectField('beam.limit', 'Durchbiegung', DEFLECTION_LIMITS, b.limit)}${checkField('beam.sls', 'Profil auch nach Durchbiegung wählen', b.sls, 'Die Durchbiegung zählt dann auch für die Ausnutzung in der Liste und für die automatische Wahl')}</div>`);
  // wie StatiCulator Web: grösste Spannweite eines Einfeldträgers mit Gleichlast q_d für das gewählte Profil
  rows.push(`<div class="d-row">${inputField('beam.qSpan', 'Grösste Spannweite für q<sub>d</sub> =', b.qSpan, { unit: 'kN/m', placeholder: 'optional' })}<span class="d-hint">Einfeldträger mit Gleichlast: l aus V<sub>Rd</sub> und M<sub>Rd</sub> des gewählten Querschnitts</span></div>`);
  if (context.mayIncludeTimber) {
    rows.push(`<div class="d-row">${selectField('beam.exposure', 'Feuchte (Holz)', TIMBER_EXPOSURE.map((e) => [e.id, e.text]), b.exposure)}${inputField('beam.lA', 'Auflagerlänge l<sub>A</sub>', b.lA, { unit: 'mm', placeholder: 'berechnen' })}</div>`);
  }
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
  let source = `<span class="d-label">Normalkraft</span>${segmented('column.source', [['support', 'aus Auflager', 'Nd = Rk · γF aus der Auflagerkraft eines Lagers'], ['manual', 'N von Hand', 'Druckkraft selbst eingeben, Nd = N · γF (γF = 1.0: N ist schon der Bemessungswert)']], c.source, 'Normalkraft')}`;
  if (c.source === 'support') {
    // Lager mit Auflagerkraft nach unten: der Stab darunter ist ein Zugstab
    source += selectField('column.support', 'Lager', [['', 'grösste Auflagerkraft'], ...supports.map((s) => [s.name, `Lager ${s.name} · ${SUPPORT_NAMES[s.type] || s.type} · x = ${fixed(s.x, 2)} m · Rk = ${fixed(s.Rz, 2)} kN${s.Rz < -1e-9 ? ' (zieht: Zugstab)' : ''}`])], c.support)
      + inputField('column.gamma', 'Lastbeiwert γ<sub>F</sub>', c.gamma, { placeholder: '1.5' });
  } else {
    // wie StatiCulator Web: N mit Lastbeiwert (leer = 1.0)
    source += inputField('column.N', 'N', c.N, { unit: 'kN', placeholder: 'Druck' })
      + inputField('column.gammaN', 'Lastbeiwert γ<sub>F</sub>', c.gammaN, { placeholder: '1.0' });
  }
  rows.push(`<div class="d-row">${source}</div>`);
  // Knicklänge wie StatiCulator Web: Eulerfall oder eigenes β, um die schwache Achse z wahlweise anders gehalten
  rows.push(`<div class="d-row">${inputField('column.L', 'Stützenlänge L', c.L, { unit: 'm' })}${eulerPicker('column.euler', c.euler)}${inputField('column.beta', 'eigenes β', c.beta, { placeholder: 'optional' })}</div>`);
  rows.push(`<div class="d-row">${checkField('column.zOwn', 'um die schwache Achse z anders gehalten', c.zOwn, 'z. B. Riegel oder Wand in halber Höhe: eigene Länge und Lagerung für das Knicken um z')}`
    + (c.zOwn
      ? inputField('column.Lz', 'Länge L<sub>z</sub>', c.Lz, { unit: 'm', placeholder: plain(c.L) })
        + selectField('column.eulerZ', 'Eulerfall um z', EULER_CASES.map((e) => [e.id, `Fall ${e.id} (β = ${e.k})`]), c.eulerZ)
        + inputField('column.betaZ', 'eigenes β<sub>z</sub>', c.betaZ, { placeholder: 'optional' })
      : '')
    + '</div>');
  const context = columnFilterContext(c);
  rows.push(`<div class="d-row">${filterRow('column', c, options)}`
    + (context.mayIncludeTimber
      ? selectField('column.exposure', 'Witterung (Holz)', EXPOSURES.map((e) => [e.id, e.label]), c.exposure, { title: 'Abminderung ηw der Druckfestigkeit von Holz' })
        + checkField('column.kcTable', 'k<sub>c</sub> wie aus der HBT-Tabelle', c.kcTable, 'Wie an der Bauschule üblich: λrel auf zwei Stellen runden; liegt der Wert zwischen zwei Zeilen (Schritt 0.02), die nächsthöhere nehmen, dann kc ablesen')
      : '')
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

// Letzter Schritt „Nachweis“: je Bedingung eine Zeile  N_d / N_K,Rd = … < 1.0 (shared/steps.js)
function proof(number, items, key = 'eta') {
  const lines = items.filter(Boolean);
  const html = lines.map(proofLine).join('');
  return proofStep(number, lines, (explainOn ? termsBox(html, termsSeen) : '') + explanation(key));
}

// Schritt-Hüllen für den Trägernachweis (shared/beam-steps.js): „Warum?“-Box nach dem Titel, Nachweis mit Hinweis
const beamHooks = {
  step: (number, title, hint, body) => step(number, title, hint, body),
  proof: (number, items, extra = '') => {
    const lines = items.filter(Boolean);
    return proofStep(number, lines, extra + (explainOn ? termsBox(lines.map(proofLine).join(''), termsSeen) : '') + explanation('Nachweis'));
  },
};

const kn = (value) => fixed(value, Math.abs(value) >= 100 ? 1 : 2);

// „Warum?“-Boxen: gemeinsam mit StatiCulator Web (shared/explain.js). Hier nur, was BeamSmith anders anbietet:
// Profilliste mit Filtern, Eigengewicht-Haken, 2x Profil, Achse z, Stütze auf einem Lager des Trägers.
function beamContext(x) {
  const r = x.r;
  const steel = x.kind === 'steelBeam';
  // Katalogprofile (Spundwand, Larssen, Kanaldiele, Leichtprofil): ohne Geometrie, elastisch mit den Katalogwerten
  const catalog = steel && !steelGeometry(cmSection(r.profile));
  return {
    kind: x.kind,
    actions: x.actions,
    plastic: x.plastic,
    wBar: x.wBar,
    axis: r.axis,
    sls: x.sls,
    deflection: governingDeflection(r.sls),
    b: r.b,
    loadNote: x.selfWeight
      ? `Mit dem Haken „Eigengewicht“ rechnet BeamSmith das System für jedes Profil neu: sein g<sub>k</sub> als Streckenlast über den ganzen Träger, dazu E · I des Profils. Darum hat jedes Profil eigene M<sub>d</sub> und V<sub>d</sub>${r.gk > 0 ? ` (hier g<sub>k</sub> = ${fixed(r.gk, 3)} kN/m)` : ''}.`
      : x.excludes ? 'Ohne Haken „Eigengewicht“ zählen nur die eingegebenen Lasten: Das Eigengewicht eines früher übernommenen Profils ist herausgerechnet.' : '',
    pick: steel
      ? [
        'Die Profilliste oben zeigt alle Profile der gewählten Filter; ein Klick auf eine Zeile wählt ein anderes.',
        catalog
          ? 'Katalogprofile (Spundwand, Kanaldiele, Leichtprofil) rechnen immer elastisch mit den Katalogwerten.'
          : '',
        r.n > 1 ? `„2x Profil“: ${r.n} gleiche Profile nebeneinander tragen gemeinsam, W, A<sub>v</sub>, I und Eigengewicht zählen ${r.n}-fach.` : '',
        x.gradeStar ? `${escapeHtml(r.profile.name)} hat keine eigene Güte: gerechnet wird mit ${escapeHtml(r.grade)} (Anzeige ${escapeHtml(r.gradeText)}).` : '',
      ]
      : ['Die Profilliste oben enthält diese Querschnitte; die Karte nimmt den leichtesten passenden, ein Klick auf eine Zeile wählt einen anderen.'],
    list: [
      'Die Profilliste zeigt dieselbe Ausnutzung η je Profil. Mit „nur passende zeigen“ steht das leichteste passende Profil oben, und dieses wählt die Karte.',
      '„Profil übernehmen“ setzt E, I und A (mit Haken auch das Eigengewicht) in die Karte „Träger“; dann rechnet das System oben mit diesem Profil.',
    ],
  };
}

function columnContext(x) {
  const r = x.r;
  const p = r ? r.profile : null;
  return {
    timber: p ? !!p.timber : !!x.timber,
    r: r ? r.shared : null,
    name: p && !p.timber ? r.section.n : '',
    family: p && !p.timber ? r.section.f : '',
    k: x.k,
    material: r ? r.material : null,
    table: x.table,
    // Lastbeiwert zu N von Hand (Schritt „Bemessungslast“); aus dem Lager erklärt BeamSmith selbst
    gamma: x.fromSupport ? 1 : x.gamma || 1,
    list: ['Die Profilliste zeigt zuerst die passenden Profile, das leichteste oben – es wird gewählt (bei gleichem Gewicht das mit der kleineren Fläche) –, danach die zu schwachen, das knappste zuerst. Ein Klick auf eine Zeile wählt ein anderes.'],
  };
}

function explanation(t) {
  if (!explainOn || !exp) return '';
  const x = exp;
  if (x.kind === 'steelBeam' || x.kind === 'timberBeam') return beamWhy(t, beamContext(x));
  if (x.kind === 'tension') {
    // nur BeamSmith: Zugstab auf einem Lager, das den Träger nach unten zieht
    if (String(t).replace(/<[^>]+>/g, '').startsWith('Zugstab an Lager')) {
      return why('Warum Zug – und warum kein Knicken?', [
        `Die Auflagerkraft von Lager ${escapeHtml(x.support)} zeigt nach unten: Ohne diesen Stab würde der Träger dort abheben. Der Stab hält ihn fest und wird gezogen; γ<sub>F</sub> = ${factor(x.gamma)} macht aus der charakteristischen Kraft den Bemessungswert.`,
        'Knicken ist ein Ausweichen unter Druck. Ein gezogener Stab wird dagegen gerade gezogen – er kann nicht ausknicken. Darum gibt es keine Knicklänge, und die Länge spielt für die Tragfähigkeit keine Rolle.',
        'Nachgewiesen wird nur, dass der Querschnitt die Zugkraft aushält: N<sub>d</sub> ≤ N<sub>t,Rd</sub>. Das Eigengewicht des Stabs ist (wie an der Bauschule üblich) nicht eingerechnet.',
      ]);
    }
    return tensionWhy(t, {
      timber: x.timber,
      list: ['Die Profilliste zeigt zuerst die passenden Profile, das leichteste oben – es wird gewählt –, danach die zu schwachen, das knappste zuerst. Ein Klick auf eine Zeile wählt ein anderes.'],
    });
  }
  if (x.kind === 'column') {
    // nur BeamSmith: Stütze auf einem Lager des Trägers (StatiCulator erklärt seine Stütze aus der Skizze selbst)
    if (String(t).replace(/<[^>]+>/g, '').startsWith('Stütze auf Lager')) {
      return why('Woher kommt N<sub>d</sub>?', [
        `Die Auflagerkraft R<sub>k</sub> von Lager ${escapeHtml(x.support)} läuft als Normalkraft durch die Stütze darunter. Sie ist charakteristisch (aus den eingegebenen Lasten); γ<sub>F</sub> = ${factor(x.gamma)} macht daraus den Bemessungswert. Einspannungen bietet der Stützenfinder nicht an.`,
        'Der Widerstandsbeiwert γ<sub>M1</sub> = 1.05 steht nur auf der Widerstandsseite (in N<sub>K,Rd</sub>), nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.',
      ]);
    }
    return columnWhy(t, columnContext(x));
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

// Masse der Skizzen wie shared/section-svg.js (250 × 228 px, Querschnitt um 128/116)
const SKETCH = { W: 250, H: 228, CX: 128, CY: 116, BOX: 132 };
const r1 = (v) => Math.round(v * 10) / 10;
const mmText = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : fixed(v, 1));

function sketchFrame(body, title) {
  return `<svg class="sec-svg" viewBox="0 0 ${SKETCH.W} ${SKETCH.H}" width="${SKETCH.W}" height="${SKETCH.H}" role="img" aria-label="Querschnitt ${escapeHtml(title)}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${body}</svg>`;
}

// Rundrohr ROR: Ring aus Aussendurchmesser h und Wanddicke t, Achsen y und z
function roundTubeSvg(p, buckling) {
  const { CX, CY, BOX } = SKETCH;
  const R = BOX / 2;
  const ri = p.h > 0 && p.t > 0 ? Math.max(0, R * (1 - (2 * p.t) / p.h)) : R * 0.9;
  const ring = `M${r1(CX - R)},${CY} A${R},${R} 0 1 0 ${r1(CX + R)},${CY} A${R},${R} 0 1 0 ${r1(CX - R)},${CY} Z`
    + ` M${r1(CX - ri)},${CY} A${r1(ri)},${r1(ri)} 0 1 0 ${r1(CX + ri)},${CY} A${r1(ri)},${r1(ri)} 0 1 0 ${r1(CX - ri)},${CY} Z`;
  const yCls = buckling === 'y' ? 'sec-axis sec-buckle' : 'sec-axis';
  const zCls = buckling === 'z' ? 'sec-axis sec-buckle' : 'sec-axis';
  const body = `<path class="sec-steel" fill-rule="evenodd" d="${ring}"/>`
    + `<line class="${yCls}" x1="${r1(CX - R - 16)}" y1="${CY}" x2="${r1(CX + R + 16)}" y2="${CY}"/><text class="sec-axis-label" x="${r1(CX + R + 20)}" y="${CY + 4}">y</text>`
    + `<line class="${zCls}" x1="${CX}" y1="${r1(CY - R - 14)}" x2="${CX}" y2="${r1(CY + R + 14)}"/><text class="sec-axis-label" x="${CX + 4}" y="${r1(CY + R + 24)}">z</text>`
    + `<text class="sec-text dim-text" x="${CX}" y="${r1(CY - R - 22)}" text-anchor="middle">Ø ${mmText(p.h)} × ${mmText(p.t)}</text>`;
  return sketchFrame(body, p.name);
}

// Spundwand, Larssen, Kanaldiele, Leichtprofil: Umriss aus der Profildatenbank (wie die Profilbibliothek der
// Desktop-App), y-Achse auf halber Höhe, darunter b und h
function outlineSvg(p) {
  const [vx, vy, vw, vh] = String(p.outline.viewBox).trim().split(/[\s,]+/).map(Number);
  if (![vx, vy, vw, vh].every(Number.isFinite) || !(vw > 0) || !(vh > 0)) return '';
  const s = Math.min(220 / vw, 150 / vh);
  const ox = (SKETCH.W - vw * s) / 2 - vx * s;
  const oy = 30 + (150 - vh * s) / 2 - vy * s;
  const yAxis = oy + (p.h > 0 ? (p.h / 2) * s : (vh / 2 + vy) * s);
  const body = `<g transform="translate(${r1(ox)} ${r1(oy)}) scale(${s.toFixed(5)})"><path class="sec-steel" vector-effect="non-scaling-stroke" d="${escapeHtml(p.outline.path)}"/></g>`
    + `<line class="sec-axis" x1="${r1(ox + vx * s - 6)}" y1="${r1(yAxis)}" x2="${r1(ox + (vx + vw) * s + 6)}" y2="${r1(yAxis)}"/>`
    + `<text class="sec-axis-label" x="${r1(Math.min(SKETCH.W - 10, ox + (vx + vw) * s + 8))}" y="${r1(yAxis + 4)}">y</text>`
    + `<text class="sec-text dim-text" x="${SKETCH.W / 2}" y="${SKETCH.H - 18}" text-anchor="middle">b = ${mmText(p.b)}, h = ${mmText(p.h)}${p.t > 0 ? `, t = ${mmText(p.t)}` : ''}</text>`;
  return sketchFrame(body, p.name);
}

function sketchOf(p, buckling = null) {
  if (p.timber) return timberSectionSvg({ shape: 'rect', b: p.b, h: p.h }, { buckling, title: `${p.name} ${p.grade}` });
  if (p.outline) return outlineSvg(p);
  if (String(p.family).trim().toUpperCase() === 'ROR') return roundTubeSvg(p, buckling);
  return steelSectionSvg(p, { buckling });
}

const WALL_STRIP = 'Die Querschnittswerte und Momentenwiderstände beziehen sich auf einen 1 m breiten Wandstreifen.';
const VERTICAL_SELF_WEIGHT = 'Hinweis: Eigengewicht wird hier als vertikale Querlinienlast für liegende Träger gerechnet. Bei stehenden Larssen-/Spundwandprofilen wirkt das Eigengewicht normalerweise axial und sollte für den Biegenachweis aus Erddruck/Wasserdruck meist nicht aktiviert werden.';


// ---------- Träger (wie im Unterricht, gleicher Lösungsweg wie StatiCulator Web) ----------

let swCache = new Map(); // Schnittgrössen je Systemzustand und Profil (Neuberechnung mit dem Eigengewicht)
let swKey = '';

function systemKey(model) {
  const { design, beam, title, ...system } = model || {};
  return JSON.stringify(system);
}

// Schnittgrössen eines gerechneten Systems ohne Lastbeiwert: grösster Betrag von M und V (mit Ort), Auflagerkräfte
// für den Querdruck (nur Lager, die nach oben drücken, ohne Einspannungen) und die Biegelinie (beam-line.js)
function rawDemand(result) {
  const forces = internalForces(result);
  if (!forces || !forces.ok) return { error: forces && forces.reason ? forces.reason : 'Keine Schnittgrössen.' };
  const mGov = Math.abs(forces.mMin.m) > Math.abs(forces.mMax.m) ? forces.mMin : forces.mMax;
  const vGov = Math.abs(forces.vMin.v) > Math.abs(forces.vMax.v) ? forces.vMin : forces.vMax;
  return {
    M: mGov.m, xM: mGov.x, V: vGov.v, xV: vGov.x,
    reactions: result.reactions.filter((r) => r.type !== 'einspannung' && r.Rz > 1e-9).map((r) => ({ name: r.name, Rk: r.Rz })),
    clamps: result.reactions.filter((r) => r.type === 'einspannung').map((r) => r.name),
    spans: deflectionSpans(result),
  };
}

// Bemessungswerte mit γ_F (die Durchbiegung bleibt ohne γ_F)
function withGamma(raw, gamma, extra = {}) {
  return { ...raw, gamma, Md: gamma * Math.abs(raw.M), Vd: gamma * Math.abs(raw.V), reactions: raw.reactions.map((r) => ({ ...r, Rd: gamma * r.Rk })), ...extra };
}

// System ohne das Eigengewicht eines früher übernommenen Profils (ProfileBaseMomentKNM der Desktop-App)
function baseSystem(last, model) {
  const beam = model && model.beam;
  if (beam && beam.selfWeight && Number.isFinite(beam.g) && Math.abs(beam.g) > 1e-9) {
    const result = solve({ ...model, beam: { ...beam, selfWeight: false } });
    if (result.ok && result.core) return { result, excludes: true };
  }
  return { result: last.result, excludes: false };
}

// Schnittgrössen mit Eigengewicht g_k · n, E, I · n und A · n des Profils (ProfileCanvasMomentKNMWithStatus)
function selfWeightDemand(model, axis) {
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
      if (result.ok && result.core) {
        const raw = rawDemand(result);
        value = raw.error ? null : raw;
      }
    } catch (error) {
      value = null;
    }
    swCache.set(id, value);
    return value;
  };
}

// Kein Profil der Liste reicht: die Bedingung nennen, an der alle Profile scheitern (Biegung, Querkraft bzw. Schub,
// Querschnittsklasse 4, mit Haken die Durchbiegung; der Querdruck bestimmt die Wahl nicht, wie in StatiCulator Web).
// Beim Holz kein „2x Profil“ vorschlagen (gilt nur für Stahl).
function noProfileReason(list, b, actions, etaW) {
  const rows = list.all;
  const timber = rows.length > 0 && rows.every((x) => x.timber);
  const conditions = ['Biegung', 'Querkraft', 'Schub', 'Querschnittsklasse', ...(b.sls ? ['Durchbiegung'] : [])];
  const etaOf = (x, name) => { const part = x.parts.find(([n]) => n === name); return part ? part[1] : null; };
  const failing = conditions.filter((name) => {
    const having = rows.filter((x) => etaOf(x, name) !== null);
    return having.length > 0 && having.every((x) => etaOf(x, name) > 1 + 1e-9);
  });
  const texts = failing.map((name) => {
    const best = Math.max(...rows.map((x) => (name === 'Biegung' ? x.mRd : x.vRd) || 0));
    if (name === 'Biegung') return `Biegung: M<sub>d</sub> = ${kn(actions.Md)} kNm, der stärkste Querschnitt der Liste hat M<sub>Rd</sub> = ${kn(best)} kNm`;
    if (name === 'Querkraft' || name === 'Schub') return `${name}: V<sub>d</sub> = ${kn(actions.Vd)} kN, der stärkste Querschnitt der Liste hat V<sub>Rd</sub> = ${kn(best)} kN`;
    if (name === 'Querschnittsklasse') return 'Querschnittsklasse 4: alle Profile beulen (W<sub>eff</sub> nötig)';
    return `Durchbiegung: kein Profil der Liste hält l/${b.limit} ein`;
  });
  const what = texts.length ? `${texts.join('. ')}.` : 'Jedes Profil scheitert an mindestens einer Bedingung (Liste mit „nur passende zeigen“ aus ansehen).';
  const advice = timber
    ? ` Andere Holzklasse oder Kategorie wählen${etaW < 1 ? ' (die Feuchte mindert alle Festigkeiten mit η<sub>w</sub>)' : ''}.`
    : ` Andere Familie, Güte, Achse oder „2x Profil“ wählen${b.sls ? ' (eine höhere Güte hilft bei der Durchbiegung nicht)' : ''}.`;
  return what + advice;
}

// Schnittgrössen von Hand wie in StatiCulator Web: Bemessungswerte M_d und V_d, ohne Biegelinie (keine Durchbiegung)
// und ohne Auflagerkräfte (kein Querdruck); das Eigengewicht eines Profils kommt nicht dazu
function manualActions(b) {
  if (!Number.isFinite(b.M)) return { error: 'Bitte das Bemessungsmoment M<sub>d</sub> eingeben.' };
  if (Math.abs(b.M) < 1e-9 && !(Math.abs(b.V || 0) > 1e-9)) return { error: 'M<sub>d</sub> und V<sub>d</sub> sind 0 – es gibt nichts zu bemessen.' };
  const V = Number.isFinite(b.V) ? b.V : 0;
  return { M: b.M, V, Md: Math.abs(b.M), Vd: Math.abs(V), gamma: 1, manual: true, reactions: [], clamps: [], spans: null };
}

function beamResult(d, last) {
  const b = d.beam;
  applyTarget = null;
  const manualSource = b.source === 'manual';
  const handActions = manualSource ? manualActions(b) : null;
  if (handActions && handActions.error) return `<p class="d-empty">${handActions.error}</p>`;
  if (!manualSource && (!last || !last.result || !last.result.ok || !last.result.core)) {
    return '<p class="d-empty">Das System oben ist noch nicht lösbar – ohne Schnittgrössen gibt es keinen Trägernachweis. System vervollständigen oder die Schnittgrössen von Hand eingeben.</p>';
  }
  const model = ctx.getModel ? ctx.getModel() : null;
  const decimals = ctx.getDecimals ? ctx.getDecimals() : 2;
  const gamma = b.gamma > 0 ? b.gamma : 1;
  const base = manualSource ? { result: null, excludes: false } : baseSystem(last, model);
  const raw = manualSource ? null : rawDemand(base.result);
  if (raw && raw.error) return `<p class="d-empty">${escapeHtml(raw.error)} Für den Trägernachweis das System vervollständigen oder die Schnittgrössen von Hand eingeben.</p>`;
  const baseActions = manualSource ? handActions : withGamma(raw, gamma);
  const sw = !manualSource && b.selfWeight && model ? selfWeightDemand(model, b.axis) : null;
  const actionsFor = sw
    ? (p, n) => { const own = sw(p, n); return own ? withGamma(own, gamma, { selfWeight: selfWeight(p) * n }) : baseActions; }
    : () => baseActions;
  const exposure = TIMBER_EXPOSURE.find((e) => e.id === b.exposure) || TIMBER_EXPOSURE[0];
  const filter = { preset: b.preset, category: b.category, family: b.family, grade: b.grade, search: b.search };
  const list = beamCandidates({
    library: data.library, filter, actionsFor, double: b.double, onlyFit: b.onlyFit,
    axis: b.axis, plastic: b.plastic, limit: b.limit, sls: b.sls, etaW: exposure.factor, lA: b.lA,
  });
  const rows = list.rows.slice();
  let chosen = b.profile ? rows.find((r) => r.profile.key === b.profile) : null;
  if (b.profile && !chosen) {
    // von Hand gewählt, aber (z. B. nach einer Änderung im System) nicht mehr passend: unten anzeigen
    chosen = list.all.find((r) => r.profile.key === b.profile) || null;
    if (chosen) rows.push(chosen);
  }
  const manual = !!chosen;
  if (!chosen && list.hasDemand) {
    // automatisch wie in StatiCulator Web: das leichteste passende Profil (bei gleichem Gewicht die kleinere Fläche)
    chosen = list.lightest ? rows.find((r) => r.profile.key === list.lightest.profile.key) || list.lightest : null;
  }
  const axis = b.axis;
  // Spundwand-Liste: alles je Meter Wand (Einzelprofile umgerechnet), die Spaltenköpfe ebenso
  const allWall = rows.length > 0 && rows.every((r) => isPerMetreWall(r.profile));
  const wallUnit = allWall ? '/m' : '';
  const nText = list.multiplier > 1 ? ` · ${list.multiplier}x Profil` : '';
  const demandLabel = !list.hasDemand
    ? 'Keine wirksame Last im System – nur Profilwerte'
    : b.selfWeight && !manualSource
      ? `M<sub>d</sub> und V<sub>d</sub> je Profil mit seinem Eigengewicht (γ<sub>F</sub> = ${fixed(gamma, 2)})${nText}. Filter: η ≤ 100 %`
      : `M<sub>d</sub> = ${kn(baseActions.Md)} kNm${wallUnit}, V<sub>d</sub> = ${kn(baseActions.Vd)} kN${wallUnit} ${manualSource ? '(von Hand)' : `(γ<sub>F</sub> = ${fixed(gamma, 2)})`}${base.excludes ? ' ohne Eigengewicht des bisherigen Profils' : ''}${nText}. Filter: η ≤ 100 %`;

  // Profilliste wie in der Desktop-App, Spalten wie die Profilreihe in StatiCulator Web
  const famCol = !b.family;
  const slsCol = !!b.limit;
  const headRow = `<tr><th>Profil</th>${famCol ? '<th>Familie</th>' : ''}<th>Güte</th><th class="num"${allWall ? ' title="je Meter Wand"' : ''}>${allWall ? 'kg/m²' : 'kg/m'}</th><th class="num" title="Stahl: ${b.plastic ? 'plastisch' : 'elastisch'}, Holz: b · h² / 6${allWall ? ', je Meter Wand' : ''}">W<sub>${axis}</sub> [cm³${wallUnit}]</th><th class="num">M<sub>Rd</sub> [kNm${wallUnit}]</th><th class="num">η<sub>M</sub></th><th class="num" title="Querkraft (Holz: Schub)">η<sub>V</sub></th>${slsCol ? '<th class="num" title="massgebende Durchbiegung, K = am Kragarm">w [mm]</th>' : ''}<th class="num" title="massgebende Ausnutzung${b.lA ? ' ohne Querdruck (eigene Nachweiszeile)' : ''}">η</th><th class="c"></th></tr>`;
  const cellPct = (eta) => (Number.isFinite(eta) && list.hasDemand ? `<span style="white-space:nowrap">${percentText(eta)} %</span>` : '–');
  const body = rows.map((r) => {
    const p = r.profile;
    const good = r.fits !== false;
    const cls = [r === chosen ? 'chosen' : '', r.fits === false ? 'fail' : ''].filter(Boolean).join(' ');
    const parts = r.parts.map(([name, eta]) => `${name} ${percentText(eta)} %`).join(', ');
    return `<tr data-profile="${escapeHtml(p.key)}" class="${cls}" tabindex="0" aria-selected="${r === chosen}"><td style="white-space:nowrap">${escapeHtml(r.label)}</td>${famCol ? `<td>${escapeHtml(p.family)}</td>` : ''}<td>${escapeHtml(r.gradeText)}</td>`
      + `<td class="num">${fixed(p.g * r.n, 1)}</td><td class="num">${fixed(r.W, 1)}</td><td class="num">${fixed(r.mRd, 1)}</td><td class="num">${cellPct(r.r.etaM)}</td><td class="num">${cellPct(r.r.etaV)}</td>`
      + `${slsCol ? `<td class="num">${deflectionCell(r.sls)}</td>` : ''}<td class="num"${list.hasDemand ? ` title="${escapeHtml(parts)}"` : ''}>${cellPct(r.eta)}</td><td class="c ${good ? 'yes' : 'no'}">${r.fits === null ? '' : good ? '✓' : '✕'}</td></tr>`;
  }).join('');
  const converted = rows.some((r) => r.profile.perMetreFrom);
  const wallHint = !rows.some((r) => isPerMetreWall(r.profile)) ? ''
    : allWall
      ? `<br>Alle Werte je Meter Wand (kg/m², cm²/m, cm⁴/m, cm³/m, kNm/m)${converted ? '; Kanaldielen und Leichtprofile sind mit ihrer Breite b auf 1 m Wand umgerechnet' : ''}. Sortiert nach kg/m², das leichteste passende oben.`
      : '<br>Spundwand und Larssen: Werte je Meter Wand (kg/m², cm²/m, cm⁴/m, cm³/m, kNm/m), die übrigen Profile je Profil.';
  const table = candidateBox('Profilliste (Zeile anklicken = dieses Profil nehmen)', headRow, body, countText(rows.length, list.total, list.limited), b.onlyFit, `<span class="d-hint">${demandLabel}${wallHint}</span>`);

  if (!chosen) {
    const empty = !list.matched;
    const noLoad = !list.hasDemand && !empty;
    const reason = !empty && !noLoad ? noProfileReason(list, b, baseActions, exposure.factor) : '';
    const topHtml = designHead({
      title: empty ? 'Kein Profil in der Liste' : noLoad ? 'Kein Nachweis' : 'Kein Profil reicht',
      eta: 2,
      bar: !empty && !noLoad,
      state: noLoad ? 'warn' : 'bad',
      warn: 'Keine wirksame Last im System',
      verdict: empty ? '✕ kein Nachweis' : '',
      detail: empty
        ? 'Kein Profil für diese Filter – Verwendung, Kategorie, Familie, Güte oder Suche ändern.'
        : noLoad
          ? 'M und V sind überall 0 – es gibt nichts zu bemessen. Lasten eingeben; die Liste zeigt bis dahin nur Profilwerte.'
          : reason,
    });
    return { top: `${topHtml}${table}`, steps: noLoad || empty ? '' : actionsStep(baseActions, decimals, beamHooks.step) };
  }

  const r = chosen;
  const p = r.profile;
  applyTarget = { profile: p, n: r.n, axis, selfWeight: b.selfWeight };
  const steel = !p.timber;
  const nameText = `${r.n > 1 ? `${r.n}x ` : ''}${p.name}`;
  const actions = { ...r.actions };
  // Eigengewicht des Profils als Angabe (Schritt 1), das System ist damit gerechnet
  if (b.selfWeight && actions.selfWeight > 0) {
    actions.given = given(`Eigengewicht ${escapeHtml(nameText)}: g<sub>k</sub> = ${r.n > 1 ? `${r.n} · ${fixed(selfWeight(p), 3)} = ` : ''}${fixed(actions.selfWeight, 3)} kN/m über die ganze Länge, im System mitgerechnet${steel ? '' : ` (γ<sub>g</sub> = ${fixed((selfWeight(p) * 1e6) / p.A, 1)} kN/m³)`}`);
  } else if (base.excludes) {
    actions.given = note('Ohne das Eigengewicht des früher übernommenen Profils (Haken „Eigengewicht“ ist aus).');
  }
  exp = { kind: steel ? 'steelBeam' : 'timberBeam', r, actions, plastic: steel ? r.r.plastic : b.plastic, wBar: steel && !!r.r.wBar, sls: b.sls, selfWeight: b.selfWeight && !manualSource, excludes: base.excludes, gradeStar: String(r.gradeText).includes('*') };
  const sls = r.sls;
  const wGov = governingDeflection(sls);
  const fails = [];
  const cautions = [];
  let title;
  let detail;
  let lines = '';
  let steps;
  let sketch;
  let caption;
  const badge = manual ? '' : ' <span class="d-auto">automatisch gewählt</span>';
  // Untertitel „Gewählt“ wie in StatiCulator Web
  const hint = manual ? 'von Hand gewählt' : b.sls ? 'leichtestes Profil, das auch die Durchbiegung einhält' : 'leichtestes Profil, das reicht';
  // reicht ein anderes Profil der Liste auch für die Durchbiegung: das leichteste davon nennen
  const better = () => {
    const ok = list.all.filter((x) => x.all);
    return ok.length ? ok.reduce((m, x) => (x.profile.g * x.n < m.profile.g * m.n ? x : m), ok[0]) : null;
  };
  const deflectionFail = () => {
    if (!sls || sls.good) return;
    const other = better();
    fails.push(`Durchbiegung${other && other !== r ? ` – mit Durchbiegung reicht ${escapeHtml(other.label)}${other.profile.timber ? ` ${escapeHtml(other.profile.grade)}` : ''}` : ''}`);
  };
  if (steel) {
    if (r.r.etaM > 1 + 1e-9) fails.push('Biegung');
    if (r.r.etaV > 1 + 1e-9) fails.push('Querkraft');
    if (r.r.class4) fails.push('Querschnittsklasse 4 (W<sub>eff</sub> nötig, hier nicht nachgewiesen)');
    deflectionFail();
    title = `${escapeHtml(nameText)} · ${escapeHtml(r.gradeText)}${badge}`;
    const wall = isPerMetreWall(p) ? '/m' : '';
    detail = `M<sub>Rd</sub> = ${fixed(r.mRd, 1)} kNm${wall} · V<sub>Rd</sub> = ${r.vRd ? `${fixed(r.vRd, 0)} kN${wall}` : '– (nicht nachgewiesen)'}${wGov ? ` · ${deflectionText(wGov)}` : ''}`;
    // Hinweise zur Spundwand unter der Zeile mit den Werten (nach g_k und „Profil übernehmen“)
    lines += (isPerMetreWall(p) ? `<br><span class="d-hint">${WALL_STRIP}</span>` : '')
      + (b.selfWeight && isUsuallyVertical(p) ? `<br><span class="d-warn">${VERTICAL_SELF_WEIGHT}</span>` : '');
    const section = r.section;
    steps = steelBeamSteps({
      actions, decimals, profile: section, name: nameText, chosen: r.r, grade: r.grade, fy: r.fy, plastic: b.plastic, hint, limit: b.limit,
      // Spannweite eines Einfeldträgers; bei Spundwand und Larssen (Werte je Meter Wand) nicht sinnvoll
      qSpan: isPerMetreWall(p) ? 0 : b.qSpan,
      sketch: p.outline || String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p) : undefined, perMetre: isPerMetreWall(p), perMetreFrom: p.perMetreFrom,
      gradeNote: String(r.gradeText).includes('*') ? `${escapeHtml(p.name)} hat keine eigene Güte: gerechnet mit ${escapeHtml(r.grade)} (Anzeige ${escapeHtml(r.gradeText)}).` : '',
    }, beamHooks);
    sketch = p.outline || String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p) : steelSectionSvg(section);
    caption = String(p.family).trim().toUpperCase() === 'ROR'
      ? `${escapeHtml(nameText)} · D = ${mmText(p.h)}, t = ${mmText(p.t)} mm`
      : `${escapeHtml(nameText)} · h = ${fixed(p.h, 0)}, b = ${fixed(p.b, 0)} mm`;
  } else {
    const tb = r.r;
    const bearing = r.bearing;
    if (tb.etaM > 1 + 1e-9) fails.push('Biegung');
    if (tb.etaV > 1 + 1e-9) fails.push('Schub');
    if (!bearing.ok) fails.push(`Querdruck (l<sub>A</sub> ≥ ${fixed(bearing.lAerfMax, 0)} mm nötig)`);
    deflectionFail();
    const { b: bw, h: hw } = timberDims(p, axis);
    if (bearing.list.length && !bearing.lAGiven) cautions.push(`Auflagerlänge l<sub>A</sub> ≥ ${fixed(bearing.lAerfMax, 0)} mm (Querdruck)`);
    if (hw / bw > 6) cautions.push(`sehr schlank (h/b = ${fixed(hw / bw, 1)}): Breite erhöhen – Kippen ist hier nicht untersucht`);
    if (actions.clamps.length) cautions.push(`Querdruck an der Einspannung ${actions.clamps.map(escapeHtml).join(', ')} nicht nachgewiesen`);
    title = `${escapeHtml(p.grade)} · b/h = ${fixed(bw, 0)}/${fixed(hw, 0)} mm${badge}`;
    detail = `M<sub>Rd</sub> = ${fixed(tb.mRd, 1)} kNm · V<sub>Rd</sub> = ${fixed(tb.vRd, 1)} kN${wGov ? ` · ${deflectionText(wGov)}` : ''}`;
    const material = TIMBER_BEAM[r.grade];
    const { hM, hV } = timberHeights({ Md: actions.Md, Vd: actions.Vd, fmd: tb.fmd, fvd: tb.fvd, b: bw });
    const lead = Math.max(hM, hV) < 1e-9 ? '' : hV > hM ? ' Die Höhe bestimmt hier der Schub (h<sub>V</sub> &gt; h<sub>M</sub>).' : ' Die Höhe bestimmt hier die Biegung (h<sub>M</sub> &gt; h<sub>V</sub>).';
    const flat = axis === 'z' ? ` Biegung um z: Der Balken ${escapeHtml(p.name)} liegt flach, Breite und Höhe sind vertauscht.` : '';
    const heightNote = manual
      ? `Der Querschnitt ist von Hand gewählt (Zeile der Profilliste).${flat}`
      : `Aus der Profilliste: der leichteste passende Querschnitt${b.sls ? ', auch nach Durchbiegung' : ''} (Brettschichtholz in Lamellen zu 40 mm, Vollholz in Schritten von 20 mm).${lead}${flat}`;
    steps = timberBeamSteps({
      actions, decimals, material, grade: r.grade, etaW: exposure.factor, exposureText: escapeHtml(exposure.text.split(':')[0]),
      b: bw, h: hw, hM, hV, auto: !manual, heightNote, r: tb, EI: r.EI, bearing, lA: b.lA, limit: b.limit, axis, qSpan: b.qSpan,
      bearingNote: actions.clamps.length ? `An der Einspannung ${actions.clamps.map(escapeHtml).join(', ')} ist der Querdruck nicht nachgewiesen.` : '',
    }, beamHooks);
    sketch = timberSectionSvg({ shape: 'rect', b: bw, h: hw }, { title: `${p.name} ${p.grade}` });
    caption = `b/h = ${fixed(bw, 0)}/${fixed(hw, 0)} mm`;
  }
  const top = designHead({
    title,
    eta: r.etaAll,
    state: r.all ? 'good' : 'bad',
    govern: governingText(r.parts),
    detail: `${detail}${r.gk > 0 ? ` · g<sub>k</sub> = ${fixed(r.gk, 3)} ${isPerMetreWall(p) ? 'kN/m²' : 'kN/m'}` : ''}`
      + ` <button type="button" class="small" data-apply title="E, I und A dieses Profils${b.selfWeight ? ' und sein Eigengewicht' : ''} in die Karte „Träger“ übernehmen (wie in der Desktop-App)">Profil übernehmen</button>`
      + `${lines}${cautions.length ? `<br><span class="d-caution">${cautions.join(' · ')}</span>` : ''}${failText(fails)}`,
  });
  return { top: resultTop(top, table, sketch, caption), steps, part: `Träger in ${steel ? 'Stahl' : 'Holz'}` };
}

// ---------- Stütze ----------

function columnInput(c, last) {
  if (c.source === 'manual') {
    if (!(c.N > 0)) return { error: 'Die Druckkraft N muss eine Zahl grösser als 0 kN sein.' };
    // wie StatiCulator Web: N_d = γ_F · N (leer = 1.0, N ist dann schon der Bemessungswert)
    const gamma = c.gammaN > 0 ? c.gammaN : 1;
    return { NEd: gamma * c.N, N: c.N, gamma, fromSupport: false };
  }
  if (!(c.gamma > 0)) return { error: 'Der Lastbeiwert muss eine Zahl grösser als 0 sein.' };
  if (!last || !last.result || !last.result.ok) return { error: 'Das System oben ist noch nicht lösbar – ohne Auflagerkraft keine Normalkraft. System vervollständigen oder „N von Hand“ wählen.' };
  const supports = supportOptions(last);
  if (!supports.length) return { error: 'Im System gibt es nur Einspannungen – der Stützenfinder bietet ihre Auflagerkraft nicht an. „N von Hand“ wählen.' };
  // HighestSupportRow: ohne Wahl das Lager mit der grössten Auflagerkraft
  let support = c.support ? supports.find((s) => s.name === c.support) : null;
  if (!support) support = supports.reduce((best, s) => (s.Rz > best.Rz ? s : best), supports[0]);
  // Auflagerkraft nach unten: Das Lager zieht den Träger nach unten, der Stab darunter ist ein Zugstab (wie in
  // StatiCulator Web: kein Knicken, Zugnachweis)
  if (support.Rz < -1e-9) return { NEd: -support.Rz * c.gamma, Rk: support.Rz, gamma: c.gamma, support, fromSupport: true, tension: true };
  const Rk = support.Rz > 0 ? support.Rz : 0;
  return { NEd: Rk * c.gamma, Rk, gamma: c.gamma, support, fromSupport: true };
}

// Stütze: Liste und Filter wie der Stützenfinder der Desktop-App (Last aus dem Lager mit γ_F oder von Hand,
// Eulerfall, Profilliste mit N_cr und Achse), gewählt wird wie in StatiCulator Web das leichteste passende Profil;
// Rechnung und Lösungsweg gemeinsam mit StatiCulator Web (shared/column-check.js, shared/column-steps.js)
function columnResult(d, last) {
  const c = d.column;
  if (!(c.L > 0)) return '<p class="d-empty">Die Stützenlänge muss eine Zahl grösser als 0 m sein.</p>';
  const input = columnInput(c, last);
  if (input.error) return `<p class="d-empty">${input.error}</p>`;
  if (input.tension) return tensionResult(c, input);
  const euler = EULER_CASES.find((e) => e.id === c.euler) || EULER_CASES[1];
  // Knicklängen wie StatiCulator Web (shared/column-check.js): Eulerfall oder eigenes β, um z wahlweise eigene Länge
  // und Lagerung
  const k = columnLengths({ L: c.L, euler: euler.id, beta: c.beta, zOwn: c.zOwn, Lz: c.Lz, eulerZ: c.eulerZ, betaZ: c.betaZ });
  const lcrMM = { y: k.LkY * 1000, z: k.LkZ * 1000 };
  // „L_K = 3.00 m“ bzw. „L_K,y = 5.00 m, L_K,z = 2.50 m“ (für Liste und Hinweise)
  const lengthText = k.zOwn
    ? `L<sub>K,y</sub> = ${fixed(k.LkY, 2)} m, L<sub>K,z</sub> = ${fixed(k.LkZ, 2)} m`
    : `L<sub>K</sub> = ${fixed(k.LkY, 2)} m`;
  if (!(input.NEd > 0)) {
    return `<p class="d-empty">Keine Druckkraft gewählt: ${input.support ? `Lager ${escapeHtml(input.support.name)} hat R<sub>k</sub> = ${det(input.support.Rz)} kN (nach oben positiv). Ein Lager mit Druck wählen oder „N von Hand“.` : ''}</p>`;
  }
  const exposure = EXPOSURES.find((e) => e.id === c.exposure) || EXPOSURES[0];
  const filter = { category: c.category, family: c.family, grade: c.grade, search: c.search };
  const all = columnCandidates({ library: data.library, filter, NEd: input.NEd, lcrMM, exposureFactor: exposure.factor, onlyFit: false, table: c.kcTable });
  let chosen = c.profile ? all.rows.find((r) => r.profile.key === c.profile) : null;
  const manual = !!chosen;
  const rows = c.onlyFit ? all.rows.filter((r) => r.ok || r === chosen) : all.rows;
  // automatisch wie in StatiCulator Web: das leichteste passende Profil (oben in der Liste); reicht keins, keines
  if (!chosen) chosen = all.lightest;
  const demandText = `N<sub>d</sub> = ${kn(input.NEd)} kN, ${lengthText}`;
  // Rundrohre der Klasse 4 (Schalenbeulen, EN 1993-1-6) weist die App nicht nach: sie fehlen in der Liste
  const outText = all.unsupported ? ` · ${all.unsupported} Rundrohr${all.unsupported === 1 ? '' : 'e'} der Klasse 4 nicht nachgewiesen` : '';
  const famCol = !c.family;
  const headRow = `<tr><th>Profil</th>${famCol ? '<th>Familie</th>' : ''}<th>Güte</th><th class="num">kg/m</th><th class="num">A [cm²]</th><th class="num" title="ideale Euler-Knicklast (zur Information)">N<sub>cr</sub> [kN]</th><th class="num">N<sub>K,Rd</sub> [kN]</th><th class="num">η</th><th class="c"></th><th class="c">Achse</th></tr>`;
  // EffectiveGradeText: Güte des Profils, sonst die gewählte (bzw. S355) mit *
  const gradeText = (p) => ((String(p.grade).trim() || p.timber) ? p.grade : `${c.grade || 'S355'}*`);
  // N_K,Rd in der Liste: Stahl auf ganze kN, Holz auf 0.1 kN (Kopf und Lösungsweg genauer)
  const nrdText = (r) => fixed(r.nrd, r.profile.timber ? 1 : 0);
  const body = rows.map((r) => {
    const p = r.profile;
    const good = r.ok;
    const cls = [r === chosen ? 'chosen' : '', good ? '' : 'fail'].filter(Boolean).join(' ');
    return `<tr data-profile="${escapeHtml(p.key)}" class="${cls}" tabindex="0" aria-selected="${r === chosen}"><td style="white-space:nowrap">${escapeHtml(p.name)}</td>${famCol ? `<td>${escapeHtml(p.family)}</td>` : ''}<td>${escapeHtml(gradeText(p))}</td>`
      + `<td class="num">${fixed(p.g, 1)}</td><td class="num" style="white-space:nowrap">${fixed(effectiveArea(p) / 100, 2)}</td><td class="num" style="white-space:nowrap">${fixed(r.ncr, 0)}</td><td class="num" style="white-space:nowrap"${r.cls === 4 ? ' title="Querschnittsklasse 4: mit der wirksamen Fläche A_eff (EN 1993-1-5)"' : ''}>${nrdText(r)}${r.cls === 4 ? '<sup>A<sub>eff</sub></sup>' : ''}</td><td class="num" style="white-space:nowrap">${percentText(r.eta)} %</td><td class="c ${good ? 'yes' : 'no'}">${good ? '✓' : '✕'}</td><td class="c">${r.axis}</td></tr>`;
  }).join('');
  const table = candidateBox('Profilliste (Zeile anklicken = dieses Profil nehmen)', headRow, body, `${countText(rows.length, rows.length, false)}${outText}`, c.onlyFit, `<span class="d-hint">${demandText} · das leichteste passende oben</span>`);
  exp = { kind: 'column', r: null, timber: false, k, fromSupport: input.fromSupport, support: input.support ? input.support.name : '', gamma: input.gamma, table: c.kcTable };
  if (!chosen) {
    // keine Zeile: entweder reicht keins oder die App weist die Profile nicht nach
    const none = !all.rows.length;
    const reason = none && all.unsupported
      ? `${all.unsupported === 1 ? 'Das Rundrohr ist' : `Alle ${all.unsupported} Rundrohre sind`} in dieser Güte Querschnittsklasse 4 (d/t &gt; 90 ε²): Das örtliche Beulen der Rohrwand (EN 1993-1-6) rechnet die App nicht. Dickeres Rohr, tiefere Güte oder andere Familie wählen.`
      : none ? 'Kein Profil für diese Filter.' : `N<sub>d</sub> = ${kn(input.NEd)} kN, ${lengthText} – andere Kategorie, Familie, Güte oder kürzere Knicklänge wählen.`;
    const topHtml = designHead({ title: none ? 'Kein Profil in der Liste' : 'Kein Profil reicht', eta: 2, bar: !none, state: 'bad', verdict: none ? '✕ kein Nachweis' : '', detail: reason });
    let steps = '';
    if (!none) {
      // wie StatiCulator Web: Last und Knicklänge stehen trotzdem im Lösungsweg
      steps = columnIntro(input, k).html;
    }
    return { top: `${topHtml}${table}`, steps, part: 'Stütze (Knicken)' };
  }
  const r = chosen;
  const p = r.profile;
  exp.r = r;
  const badge = manual ? '' : ' <span class="d-auto">automatisch gewählt</span>';
  const sameAxes = Math.abs(r.y.nrd - r.z.nrd) < 1e-9;
  // Kopf wie in StatiCulator Web („HEB 200 · S235“, „C24 · b/h = 120/220 mm“), dazu Lager und Knicklänge (Stützenfinder)
  const where = input.fromSupport ? ` · Stütze auf Lager ${escapeHtml(input.support.name)}` : '';
  const caseText = (beta, own, id) => (own > 0 ? `β = ${plain(own)}` : `Fall ${id}, β = ${beta}`);
  const lengthHead = k.zOwn
    ? `L<sub>K,y</sub> = ${fixed(k.LkY, 2)} m (${caseText(k.beta, c.beta, euler.id)}) · L<sub>K,z</sub> = ${fixed(k.LkZ, 2)} m (${caseText(k.betaZ, c.betaZ, c.eulerZ)})`
    : `L<sub>K</sub> = ${fixed(k.LkY, 2)} m (${caseText(k.beta, c.beta, euler.id)})`;
  const detail = `N<sub>K,Rd</sub> = ${kn(r.nrd)} kN${sameAxes ? '' : ` (Knicken um ${r.axis})`} · N<sub>d</sub> = ${kn(input.NEd)} kN${where} · ${lengthHead}`;
  const top = designHead({
    title: `${p.timber ? `${escapeHtml(p.grade)} · b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : `${escapeHtml(p.name)} · ${escapeHtml(gradeText(p))}`}${badge}`,
    eta: r.eta,
    state: r.ok ? 'good' : 'bad',
    govern: sameAxes ? 'beide Achsen gleich' : `Knicken um ${r.axis} massgebend`,
    detail,
  });
  const label = p.timber ? `b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : escapeHtml(p.name);
  const caption = sameAxes ? `${label}${p.timber ? '' : ' · beide Achsen gleich'}` : `${label} · <b class="d-sec-red">rot</b>: knickt um ${r.axis}`;
  return { top: resultTop(top, table, sketchOf(p, sameAxes ? null : r.axis), caption), steps: columnSteps(r, input, k, exposure, c), part: `Stütze in ${p.timber ? 'Holz' : 'Stahl'} (Knicken)` };
}

// Schritte 1 und 2: Last (BeamSmith: aus dem Lager mit γ_F oder von Hand, wie in StatiCulator Web) und Knicklänge
function columnIntro(input, k) {
  let html = '';
  let n = 1;
  if (input.fromSupport) {
    const s = input.support;
    let body = given(`R<sub>k</sub> = ${kn(input.Rk)} kN: Auflagerkraft von Lager ${escapeHtml(s.name)} (${escapeHtml(SUPPORT_NAMES[s.type] || s.type)}, x = ${fixed(s.x, 2)} m) aus der Berechnung oben`);
    body += res(`N_d = R_k \\cdot \\gamma_F = ${kn(input.Rk)} \\cdot ${fixed(input.gamma, 2)} = ${underlined(`${kn(input.NEd)}${unit('kN')}`)}`);
    body += note('Die Auflagerkraft läuft als Normalkraft durch die Stütze; γ<sub>F</sub> macht aus dem charakteristischen Wert den Bemessungswert. Das Eigengewicht der Stütze ist nicht eingerechnet.');
    html += step(n++, `Stütze auf Lager ${escapeHtml(s.name)}`, 'aus dem System oben', body);
  } else {
    html += manualLoadStep(n++, { N: input.N, gamma: input.gamma }, step);
  }
  html += lengthStep(n++, k, step);
  return { html, next: n };
}

// Lösungsweg der Stütze, gleich wie in StatiCulator Web: 1 Bemessungslast bzw. Stütze auf Lager, 2 Knicklänge,
// 3 Querschnittswerte, 4 Schlankheit, 5 Knickspannungskurve und Abminderung (Stahl) bzw. Knickbeiwert k_c (Holz),
// 6 Knickwiderstand, 7 Nachweis (shared/column-steps.js)
function columnSteps(r, input, k, exposure, c) {
  const p = r.profile;
  const intro = columnIntro(input, k);
  let html = intro.html;
  let n = intro.next;
  if (p.timber) {
    const moisture = TIMBER_EXPOSURE[exposure.id] || TIMBER_EXPOSURE[0];
    const out = timberColumnSteps({
      start: n, r: r.shared, material: r.material, grade: p.grade, etaW: exposure.factor, exposureText: escapeHtml(moisture.text.split(':')[0]),
      table: c.kcTable, zOwn: k.zOwn,
    }, step);
    html += out.html;
    n = out.next;
  } else {
    const same = Math.abs(r.y.nrd - r.z.nrd) < 1e-9;
    const out = steelColumnSteps({
      start: n, chosen: r.shared, profile: r.section, grade: r.grade, zOwn: k.zOwn,
      sketch: String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p, same ? null : r.axis) : undefined,
    }, step);
    html += out.html;
    n = out.next;
  }
  html += proof(n++, axialProofItems('Knicken', 'N_d', 'N_{K,Rd}', input.NEd, r.nrd, r.eta), 'Nachweis');
  return html;
}

// Zugstab (Lager mit Auflagerkraft nach unten), gleich wie in StatiCulator Web: Rechnung (shared/column-check.js),
// Schritte (shared/column-steps.js) und Erklärungen (shared/explain.js) gemeinsam; nur der erste Schritt (Stab auf
// dem Lager) ist BeamSmith. Liste wie beim Stützenfinder: passende nach Gewicht, das leichteste oben und gewählt.
function tensionResult(c, input) {
  const s = input.support;
  const Nd = input.NEd;
  const exposure = EXPOSURES.find((e) => e.id === c.exposure) || EXPOSURES[0];
  const filter = { category: c.category, family: c.family, grade: c.grade, search: c.search };
  const all = tensionCandidates({ library: data.library, filter, Nd, exposureFactor: exposure.factor, onlyFit: false });
  let chosen = c.profile ? all.rows.find((r) => r.profile.key === c.profile) : null;
  const manual = !!chosen;
  const rows = c.onlyFit ? all.rows.filter((r) => r.ok || r === chosen) : all.rows;
  if (!chosen) chosen = all.lightest;
  const famCol = !c.family;
  const gradeText = (p) => ((String(p.grade).trim() || p.timber) ? p.grade : `${c.grade || 'S355'}*`);
  const headRow = `<tr><th>Profil</th>${famCol ? '<th>Familie</th>' : ''}<th>Güte</th><th class="num">kg/m</th><th class="num">A [cm²]</th><th class="num">N<sub>t,Rd</sub> [kN]</th><th class="num">η</th><th class="c"></th></tr>`;
  const body = rows.map((r) => {
    const p = r.profile;
    const cls = [r === chosen ? 'chosen' : '', r.ok ? '' : 'fail'].filter(Boolean).join(' ');
    return `<tr data-profile="${escapeHtml(p.key)}" class="${cls}" tabindex="0" aria-selected="${r === chosen}"><td style="white-space:nowrap">${escapeHtml(p.name)}</td>${famCol ? `<td>${escapeHtml(p.family)}</td>` : ''}<td>${escapeHtml(gradeText(p))}</td>`
      + `<td class="num">${fixed(p.g, 1)}</td><td class="num" style="white-space:nowrap">${fixed(effectiveArea(p) / 100, 2)}</td><td class="num" style="white-space:nowrap">${fixed(r.nrd, p.timber ? 1 : 0)}</td><td class="num" style="white-space:nowrap">${percentText(r.eta)} %</td><td class="c ${r.ok ? 'yes' : 'no'}">${r.ok ? '✓' : '✕'}</td></tr>`;
  }).join('');
  const table = candidateBox('Profilliste (Zeile anklicken = dieses Profil nehmen)', headRow, body, countText(rows.length, rows.length, false), c.onlyFit, `<span class="d-hint">N<sub>d</sub> = ${kn(Nd)} kN Zug · kein Knicken · das leichteste passende oben</span>`);
  exp = { kind: 'tension', timber: !!(chosen && chosen.profile.timber), support: s.name, gamma: input.gamma };
  // 1 Zugstab auf dem Lager (nur BeamSmith: die Auflagerkraft zeigt nach unten)
  const title = `Zugstab an Lager ${escapeHtml(s.name)}`;
  let load = given(`R<sub>k</sub> = ${kn(input.Rk)} kN: Auflagerkraft von Lager ${escapeHtml(s.name)} (${escapeHtml(SUPPORT_NAMES[s.type] || s.type)}, x = ${fixed(s.x, 2)} m) aus der Berechnung oben – sie zeigt nach unten`);
  load += res(`N_d = -R_k \\cdot \\gamma_F = ${kn(-input.Rk)} \\cdot ${fixed(input.gamma, 2)} = ${underlined(`${kn(Nd)}${unit('kN')}`)}\\quad (\\text{Zug})`);
  load += note('Das Lager zieht den Träger nach unten: Der Stab darunter hält ihn fest (Zuganker) und ist auf Zug beansprucht. Ein gezogener Stab knickt nicht – darum gibt es keine Knicklänge, sondern den Zugnachweis. Das Eigengewicht des Stabs ist nicht eingerechnet.');
  let html = step(1, title, 'aus dem System oben', load);
  let n = 2;
  if (!chosen) {
    const none = !all.rows.length;
    const topHtml = designHead({
      title: none ? 'Kein Profil in der Liste' : 'Kein Profil reicht',
      eta: 2, bar: !none, state: 'bad', verdict: none ? '✕ kein Nachweis' : '',
      detail: none ? 'Kein Profil für diese Filter.' : `N<sub>d</sub> = ${kn(Nd)} kN Zug – andere Kategorie, Familie oder Güte wählen.`,
    });
    return { top: `${topHtml}${table}`, steps: html, part: 'Zugstab (Zug)' };
  }
  const r = chosen;
  const p = r.profile;
  exp.timber = !!p.timber;
  if (p.timber) {
    const moisture = TIMBER_EXPOSURE[exposure.id] || TIMBER_EXPOSURE[0];
    const out = timberTensionSteps({
      start: n, r: r.shared, material: r.material, grade: p.grade, etaW: exposure.factor,
      exposureText: escapeHtml(moisture.text.split(':')[0]), auto: !manual,
    }, step);
    html += out.html;
    n = out.next;
  } else {
    const out = steelTensionSteps({
      start: n, Nd, fy: r.fy, chosen: r.shared, profile: r.section, grade: r.grade,
      hint: manual ? 'von Hand gewählt' : 'leichtestes Profil, das reicht',
      sketch: String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p, null) : undefined,
    }, step);
    html += out.html;
    n = out.next;
  }
  html += proof(n++, axialProofItems('Zug', 'N_d', 'N_{t,Rd}', Nd, r.nrd, r.eta), 'Nachweis');
  const badge = manual ? '' : ' <span class="d-auto">automatisch gewählt</span>';
  const top = designHead({
    title: `${p.timber ? `${escapeHtml(p.grade)} · b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : `${escapeHtml(p.name)} · ${escapeHtml(gradeText(p))}`}${badge}`,
    eta: r.eta,
    state: r.ok ? 'good' : 'bad',
    govern: 'Zug massgebend',
    detail: `N<sub>t,Rd</sub> = ${kn(r.nrd)} kN · N<sub>d</sub> = ${kn(Nd)} kN Zug · ${title}`,
  });
  const label = p.timber ? `b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : escapeHtml(p.name);
  return { top: resultTop(top, table, sketchOf(p, null), `${label} · auf Zug trägt die ganze Fläche`), steps: html, part: `Zugstab in ${p.timber ? 'Holz' : 'Stahl'} (Zug)` };
}

// ---------- Ohne Browser (Tests) ----------

// Ergebnis und Lösungsweg der Bemessung als HTML, ohne DOM (die Tests in Node prüfen damit die Form des
// Lösungswegs). tables: { library } wie nach dem Nachladen; model: das System (Lastfaktor, Eigengewicht).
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

// { top, steps, part } der aktuellen Karte (Träger oder Stütze)
function designOutput(d, last) {
  const out = d.tab === 'beam' ? beamResult(d, last) : columnResult(d, last);
  return typeof out === 'string' ? { top: out, steps: '', part: '' } : { part: '', ...out };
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
  const { top, steps, part } = designOutput(d, last);
  const what = part || (d.tab === 'beam' ? 'Träger' : 'Stütze (Knicken)');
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
    // Witterung der Stütze als Zahl (Desktop-App), Feuchte des Trägers wie in StatiCulator Web als Kennwort
    if (path === 'column.exposure' || path === 'column.eulerZ') return Number(element.value);
    if (key === 'plastic') return element.value === 'true';
    if (key === 'limit') return Number(element.value);
    return element.value;
  }
  if (element.getAttribute('data-kind') === 'text') return element.value.slice(0, 40);
  const value = parseNumber(element.value);
  const range = FIELD_RANGES[path] || [1e-9, 1e6];
  const bad = Number.isNaN(value) || (value !== null && (value < range[0] || value > range[1])) || (value === null && REQUIRED.includes(path));
  element.classList.toggle('invalid', bad);
  element.title = bad ? `Bitte eine Zahl ${range[0] < 1e-6 ? 'grösser als 0' : `ab ${range[0]}`} und höchstens ${range[1]} eingeben` : '';
  return !bad && Number.isFinite(value) ? value : null;
}

// Grenzen wie sanitizeDesign; leer heisst beim Träger: γ_F = 1.0 bzw. l_A wird berechnet, bei der Stütze: γ_F zu N von
// Hand 1.0, β und β_z aus dem Eulerfall, L_z = L
const FIELD_RANGES = {
  'column.gamma': [1e-9, 10], 'column.N': [1e-9, 1e7], 'column.L': [1e-9, 200],
  'column.gammaN': [0.1, 10], 'column.beta': [0.1, 10], 'column.betaZ': [0.1, 10], 'column.Lz': [0.01, 200],
  'beam.gamma': [0.1, 10], 'beam.lA': [10, 2000], 'beam.qSpan': [1e-3, 1e5], 'beam.M': [-1e6, 1e6], 'beam.V': [-1e6, 1e6],
};
const REQUIRED = ['column.gamma', 'column.L'];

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

