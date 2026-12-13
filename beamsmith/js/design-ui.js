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
  timberDims, isPerMetreWall, isUsuallyVertical, cmSection, tensionCandidates, isTimberGrade, isSteelGrade, yieldStrength,
  flatProfiles, flatKey, isFlat, FLAT_FAMILY, FLAT_CATEGORY,
} from './bemessung.js';
// Formular und Listen gemeinsam mit StatiCulator Web (gleiche Wörter, Bausteine und Spalten)
import {
  inputField, selectField, checkField, segmentedField, materialRow, gradeOptions, beamSourceRow, limitField, spanRow,
  lengthRows, kcTableField, flatFields, candidateBox, cantileverNote, rowKeys, countText, beamListParts, columnListParts, tensionListParts, lengthHead, WORDS,
} from '../shared/design-form.js';
import { solve, internalForces } from './statik.js';
import { deflectionSpans } from './beam-line.js';
import {
  step as baseStep, res, note, given, why, unit, underlined, proofLine, proofStep, designHead, percentText, relation,
} from '../shared/steps.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
// Trägernachweis gemeinsam mit StatiCulator Web
import { TIMBER_BEAM, TIMBER_EXPOSURE, DEFLECTION_LIMITS, timberHeights, governingDeflection } from '../shared/beam-check.js';
import {
  failText, deflectionOnlyText, deflectionChoice, governingText, deflectionText, deflectionCell, actionsStep, steelBeamSteps, timberBeamSteps,
  ceilMm, designDigits,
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
import { fixed, escapeHtml, parseNumber, numberIssue, plain, texName } from '../shared/format.js';
// gespeicherte Auswahl älterer Versionen: „ROR 168x5“ heisst jetzt „ROR 168.3x5“ (Nenndurchmesser nach EN 10220)
import { nominalRoundName } from '../shared/steel-sections.js';
// Sprache: Texte werden hier übersetzt, wo sie entstehen; Schritt-Titel und -Untertitel bleiben deutsch und nur markiert
// (t_), weil explain.js und die Tests die Schritte daran erkennen – übersetzt erst steps.step()
import { t, t_, tr } from '../shared/i18n.js';

const $ = (id) => document.getElementById(id);

let data = null; // { library }
let loading = null;
let ctx = null; // { getDesign, getLast, getDecimals, getExplain, getLayout, getEnabled, setEnabled, onChange, getModel, applyProfile }
let explainOn = false; // Erklärmodus des Lösungswegs: „Warum?“-Boxen auch in der Bemessung
let supportSignature = ''; // Lager mit Auflagerkraft im Formular der Stütze (Formular passt sich an)
let applyTarget = null; // gewähltes Trägerprofil für „Profil übernehmen“
let designLine = null; // gewählter Träger für die Biegelinie unter der M-Fläche: { result, EI, E, I, name, selfWeight, checks }

// Biegelinie des gewählten Trägers (Reiter „Träger“, Bemessung eingeschaltet, Schnittgrössen aus dem System) oder null
export function designBeamLine() {
  if (!ctx || (ctx.getEnabled && !ctx.getEnabled())) return null;
  const d = ctx.getDesign();
  return d && d.tab === 'beam' ? designLine : null;
}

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
        setResult(`<div class="sol-error">${t('Die Profiltabellen konnten nicht geladen werden.')}</div>`);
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
      material: 'steel', source: 'system', M: null, V: null,
      preset: 'beam', category: '', family: 'IPE', grade: 'S235', search: '',
      axis: 'y', double: false, selfWeight: false, onlyFit: true, profile: '',
      // Flachstahl, Blech (Familie FL): Breite b, Höhe h in Lastrichtung (leer = automatisch), wie StatiCulator Web
      flatB: 100, flatH: null,
      gamma: 1, plastic: true, limit: 400, sls: false, exposure: 'dry', lA: null, qSpan: null,
    },
    // Stütze (Stützenfinder): N_d aus einem Auflager (γ_F · B_z) oder von Hand (N · γ_F, gammaN), Länge, Eulerfall
    // oder eigenes β, um die schwache Achse z anders gehalten (eigene Länge L_z, Fall bzw. β_z) wie in StatiCulator Web,
    // Filter, Witterung, Tabellenzeile HBT zur Erklärung (gerechnet mit dem genauen k_c). γ_F aus dem Auflager wie beim Träger und in StatiCulator Web
    // 1.0 (Lasten im System sind Bemessungswerte); bis 13.12. 1.5, dieselben Lasten galten so beim Träger als
    // Bemessungs- und bei der Stütze als charakteristische Werte (G-R14)
    column: {
      material: 'steel', source: 'support', support: '', gamma: 1, N: null, gammaN: 1, L: 3, euler: 2, beta: null,
      zOwn: false, Lz: null, eulerZ: 2, betaZ: null,
      category: '', family: 'HEB', grade: 'S235', search: '', exposure: 0, kcTable: true, onlyFit: true, profile: '',
    },
  };
}

const num = (value, min, max, fallback) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback);
const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
const text = (value, max = 60) => (typeof value === 'string' ? value.slice(0, max) : '');

// Werkstoff (Umschalter wie in StatiCulator Web); ältere Zustände ohne ihn: aus Kategorie, Güte und Familie
function materialOf(g) {
  if (g.material === 'steel' || g.material === 'timber') return g.material;
  const holz = String(g.category || '').trim().toLowerCase() === 'holz' || isTimberGrade(g.grade || '') || /holz|brettschicht/i.test(String(g.family || ''));
  return holz ? 'timber' : 'steel';
}

export function sanitizeDesign(raw) {
  const d = defaultDesign();
  if (!raw || typeof raw !== 'object') return d;
  d.tab = pick(raw.tab, ['beam', 'column'], 'beam');
  const b = raw.beam && typeof raw.beam === 'object' ? raw.beam : {};
  Object.assign(d.beam, {
    material: materialOf(b),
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
    flatB: num(b.flatB, 1, 2000, 100),
    flatH: num(b.flatH, 1, 2000, null),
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
  // Zustand der früheren Bemessungskarte (mit „material“, ohne Filter wie „category“): dort war gamma der Lastbeiwert
  // γ_F = 1 der Bemessungswerte. Seit dem Werkstoff-Umschalter hat auch der heutige Zustand „material“, aber Filter.
  // Ohne γ_F (oder im früheren Format) gilt die Vorgabe 1 (G-R14); ein gespeicherter Wert bleibt, auch 1.5.
  const legacy = 'material' in c && !('category' in c);
  Object.assign(d.column, {
    material: materialOf(c),
    source: c.source === 'manual' || (c.source === 'direct' && typeof c.N === 'number') ? 'manual' : 'support',
    support: legacy ? '' : text(c.support, 20),
    gamma: legacy ? 1 : num(c.gamma, 0.01, 10, 1),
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

// Satz zu γ_F der Stütze bzw. des Zugstabs aus dem Lager (G-R14): bei der Vorgabe 1 wie beim Träger
// (shared/beam-steps.js), sonst macht γ_F aus der charakteristischen Lagerkraft den Bemessungswert
function supportGammaText(gamma) {
  return Math.abs(gamma - 1) > 1e-9
    ? tr`γ<sub>F</sub> = ${factor(gamma)} macht aus der charakteristischen Lagerkraft den Bemessungswert.`
    : t('Lastbeiwert γ<sub>F</sub> = 1: Die Lasten im System sind schon Bemessungswerte. Für charakteristische Lasten γ<sub>F</sub> eintragen (z. B. 1.5).');
}

// ---------- Formular ----------
// Bausteine, Wörter und gleiche Zeilen gemeinsam mit StatiCulator Web (shared/design-form.js); hier nur, was
// BeamSmith dazu hat: Verwendung, Kategorie, Suche, Achse, 2x Profil, Eigengewicht, Lager mit Auflagerkraft.

// Auswahl gegen die Liste prüfen: unbekannte Werte (anderer Filter, alter Zustand) gelten als „Alle“
function validFilters(group) {
  const d = ctx.getDesign();
  const f = d[group];
  if (!data) return;
  const options = (g) => (group === 'beam' ? beamFilterOptions(beamLibrary(g), filterOf(g)) : columnFilterOptions(data.library, filterOf(g)));
  let o = options(f);
  if (f.category && !o.categories.includes(f.category)) { f.category = ''; o = options(f); }
  if (f.family && !o.families.includes(f.family)) { f.family = ''; o = options(f); }
  if (f.grade && !o.grades.includes(f.grade)) f.grade = '';
}

const withAll = (list) => [['', t('Alle')], ...list];

// Kategorien der Profiltabelle (data/profiles.js) und Holz (bemessung.js): Die Namen sind zugleich Kennungen der
// Filter und bleiben deutsch, angezeigt wird t(name). Hier nur für tools/i18n-check.mjs markiert (die Holzarten
// „Vollholz Rechteck“ und „Brettschichtholz Rechteck“ markiert bemessung.js).
const LIBRARY_NAMES = [t_('Holz'), t_('I/H-Profil'), t_('U-Profil'), t_('Rohr'), t_('Larssen'), t_('Spundwand-Z-Profil'), t_('Kanaldiele'), t_('Leichtprofil')];

// Bibliothek des Trägers: die Profiltabelle und dazu Flachstahl/Blech für die Breite b (shared/steel-sections.js
// flatRecord; in der Liste nur, wenn Kategorie oder Familie ihn wählt). Zwischengespeichert je b und h.
let flatCache = { id: '', library: null };
function beamLibrary(b) {
  const id = `${b.flatB}|${b.flatH}`;
  if (flatCache.library && flatCache.id === id && flatCache.base === data.library) return flatCache.library;
  const flats = flatProfiles(b.flatB > 0 ? b.flatB : 100, b.flatH, data.library.length);
  flatCache = { id, base: data.library, library: [...data.library, ...flats] };
  return flatCache.library;
}
// Flachstahl gewählt (Familie FL oder Kategorie Flachstahl/Blech): Masse b und h statt Profil
const flatMode = (b) => b.material !== 'timber' && (b.family === FLAT_FAMILY || b.category === FLAT_CATEGORY);
// Profilreihen in der Auswahl: FL mit Erklärung (Text wie in StatiCulator Web), die übrigen mit ihrem Namen
const familyText = (v) => (v === FLAT_FAMILY ? t('Flachstahl / Blech (b × h frei)') : t(v));

// Filter der Liste mit dem Werkstoff (Holz: alle Holzquerschnitte, die Verwendung zählt dort nicht)
const filterOf = (f) => ({ preset: f.material === 'timber' ? 'beam' : f.preset, category: f.category, family: f.family, grade: f.grade, search: f.search, material: f.material });

// Filterzeile: Stahl Kategorie · Profilreihe · Stahlsorte (mit f_y) · Suche; Holz Holzart · Holzklasse · Suche
function filterRow(group, f, options) {
  const timber = f.material === 'timber';
  const grades = gradeOptions(options.grades, (g) => (isSteelGrade(g) ? yieldStrength(g) : null));
  return (timber ? '' : selectField(`${group}.category`, t('Kategorie'), withAll(options.categories.map((v) => [v, t(v)])), f.category))
    + selectField(`${group}.family`, timber ? t('Holzart') : t(WORDS.family), withAll(options.families.map((v) => [v, familyText(v)])), f.family)
    + selectField(`${group}.grade`, timber ? t(WORDS.timberGrade) : t(WORDS.grade), withAll(grades), f.grade, timber ? {} : { title: t('Profile ohne eigene Güte (UPE, UPN, RRW, RRK, Flachstahl) rechnen mit der gewählten Stahlsorte, bei „Alle“ mit S355 (Anzeige S355*)') })
    + inputField(`${group}.search`, t('Suche'), f.search, { text: true, placeholder: t('Profilname'), wide: true });
}

function beamForm(d) {
  const b = d.beam;
  const timber = b.material === 'timber';
  const filter = filterOf(b);
  const options = data ? beamFilterOptions(beamLibrary(b), filter) : { categories: [b.category].filter(Boolean), families: [b.family].filter(Boolean), grades: [b.grade].filter(Boolean) };
  const context = beamFilterContext(filter);
  const rows = [];
  // wie StatiCulator Web: Werkstoff, Schnittgrössen, Querschnitt, Durchbiegung, grösste Spannweite
  rows.push(materialRow('beam.material', b.material, timber ? '' : selectField('beam.preset', t('Verwendung'), BEAM_PRESETS.map((p) => [p.id, t(p.text)]), b.preset)));
  rows.push(beamSourceRow(b));
  rows.push(`<div class="d-row">${filterRow('beam', b, options)}</div>`);
  // Flachstahl, Blech: Breite b und Höhe h (leer = die kleinste passende Höhe), wie StatiCulator Web
  if (flatMode(b)) rows.push(`<div class="d-row">${flatFields(b)}</div>`);
  // Umschalter mit der Beschriftung darüber wie die übrigen Felder (shared/design-form.js segmentedField, BS2-11)
  rows.push(`<div class="d-row">${segmentedField('beam.axis', t('Achse'), [['y', t('y (stark)'), t('Biegung um die starke Achse y')], ['z', t('z (schwach)'), t('Biegung um die schwache Achse z (Holz: Balken liegt flach)')]], b.axis)}`
    + (timber ? '' : selectField('beam.plastic', t('Widerstand'), [['true', t('plastisch (Wpl)')], ['false', t('elastisch (Wel)')]], String(b.plastic)))
    + (timber ? '' : checkField('beam.double', t('2× Profil'), b.double, t('Zwei gleiche Profile nebeneinander: W, A_v, I und Eigengewicht doppelt')))
    + checkField('beam.selfWeight', t('Eigengewicht'), b.selfWeight, t('Das System wird für jedes Profil mit seinem Eigengewicht g_k und seinem EI neu gerechnet'))
    + '</div>');
  if (context.mayIncludeTimber) {
    rows.push(`<div class="d-row">${selectField('beam.exposure', t(WORDS.exposure), TIMBER_EXPOSURE.map((e) => [e.id, t(e.text)]), b.exposure)}${inputField('beam.lA', t('Auflagerlänge l<sub>A</sub>'), b.lA, { unit: 'mm', placeholder: t('berechnen') })}</div>`);
  }
  rows.push(`<div class="d-row">${limitField(b)}${checkField('beam.sls', flatMode(b) ? t('Höhe auch nach Durchbiegung wählen') : t('Profil auch nach Durchbiegung wählen'), b.sls, t('Die Durchbiegung zählt dann auch für die Ausnutzung in der Liste und für die automatische Wahl'))}</div>`);
  rows.push(spanRow(b));
  return rows.join('');
}

// Lager mit Auflagerkraft für die Stütze: alle ausser Einspannungen (wie der Stützenfinder)
function supportOptions(last) {
  if (!last || !last.result || !last.result.ok) return [];
  return last.result.reactions.filter((r) => r.type !== 'einspannung');
}

// Stützen im System wie in StatiCulator Web: Lager, die in der Skizze nach unten (Stützenfuss) oder oben (Hänger)
// gezogen sind; die Länge ist der Höhenunterschied zur Achse. Unter der Achse drückt eine Auflagerkraft nach oben
// auf die Stütze, über der Achse zieht sie am Hänger. Einspannungen liegen immer auf der Achse.
export function systemColumns(last) {
  if (!last || !last.result || !last.result.ok) return [];
  return last.result.reactions
    .filter((r) => r.type !== 'einspannung' && Number.isFinite(r.axisZ) && Number.isFinite(r.z) && Math.abs(r.axisZ - r.z) > 1e-6)
    .map((r) => {
      const below = r.z < r.axisZ;
      return { name: r.name, type: r.type, x: r.x, L: Math.abs(r.axisZ - r.z), below, top: r.axisZ, foot: r.z, Rz: r.Rz, compression: below ? r.Rz : -r.Rz };
    });
}

// Kennung für das Formular: kommt eine Stütze dazu, fällt eine weg oder wechselt eine zwischen Druck und Zug, zeigt
// es andere Felder (Auswahl des Lagers, Länge und Eulerfall nur bei Druck)
const columnSignature = (columns) => columns.map((x) => `${x.name}${x.below ? 'u' : 'o'}${x.compression < -1e-9 ? 'z' : 'd'}`).join(',');

// Bezeichnung der Stütze (Schritt, Kopf): wie in StatiCulator Web. Deutsch (Schritt-Titel, die Erklärungen erkennen
// den Stab daran), angezeigt ausserhalb von step() mit t(columnLabel(…))
function columnLabel(col) {
  const name = escapeHtml(col.name);
  if (col.compression < -1e-9) return col.below ? t_`Zugstab an Lager ${name}` : t_`Hänger an Lager ${name}`;
  return col.below ? t_`Stütze auf Lager ${name}` : t_`Druckstab an Lager ${name}`;
}

// Gewählte Stütze: von Hand ein Lager, sonst (leer) die am stärksten gedrückte
function pickColumn(c, columns) {
  if (!columns.length) return null;
  const named = c.support ? columns.find((x) => x.name === c.support) : null;
  if (named) return named;
  return columns.reduce((best, x) => (x.compression > best.compression ? x : best), columns[0]);
}

// Zeile unter der Auswahl: welche Stütze, Länge aus der Skizze, Auflagerkraft (wie StatiCulator Web)
function columnInfo(c, last) {
  // ohne lösbares System oder ohne Stütze steht der Hinweis im Kasten darunter (columnResult), nicht doppelt (BS2-11)
  if (!last || !last.result || !last.result.ok) return '';
  const col = pickColumn(c, systemColumns(last));
  if (!col) return '';
  if (col.compression < -1e-9) return `<span class="d-col-chip">${t(columnLabel(col))}: L = ${fixed(col.L, 2)} m · ${tr`N = ${kn(-col.compression)} kN Zug → Zugnachweis`}</span>`;
  return `<span class="d-col-chip">${t(columnLabel(col))}: L = ${fixed(col.L, 2)} m · ${escapeHtml(col.name)}<sub>z</sub> = ${kn(col.Rz)} kN</span>`;
}

function columnForm(d) {
  const c = d.column;
  const timber = c.material === 'timber';
  const filter = filterOf(c);
  const options = data ? columnFilterOptions(data.library, filter) : { categories: [c.category].filter(Boolean), families: [c.family].filter(Boolean), grades: [c.grade].filter(Boolean) };
  const rows = [];
  const last = ctx.getLast();
  const columns = systemColumns(last);
  supportSignature = columnSignature(columns);
  rows.push(materialRow('column.material', c.material));
  const fromSketch = c.source === 'support';
  // wie StatiCulator Web: Stütze bzw. Hänger aus der Skizze (Länge = Höhenunterschied) oder N und L von Hand
  let source = segmentedField('column.source', t('Normalkraft und Länge'), [['support', t('aus der Skizze'), t('Stütze oder Hänger: ein Lager in der Skizze nach unten bzw. oben ziehen; Länge und Lagerkraft kommen von dort')], ['manual', t('N und L von Hand'), t('Druckkraft und Länge selbst eingeben, Nd = γF · N (γF = 1.0: N ist schon der Bemessungswert)')]], c.source);
  if (fromSketch) {
    source += (columns.length > 1 ? selectField('column.support', t('an Lager'), [['', t('automatisch (Stütze vor Hänger)')], ...columns.map((x) => [x.name, tr`Lager ${x.name}`])], c.support) : '')
      + inputField('column.gamma', t('Lastbeiwert γ<sub>F</sub>'), c.gamma, { placeholder: '1.0' })
      + `<span class="d-hint">${t('1.0 = Lasten oben sind Bemessungswerte (q<sub>d</sub>, F<sub>d</sub>)')}</span>`
      + `<span id="designColumnInfo" class="d-take">${columnInfo(c, last)}</span>`;
  } else {
    // wie StatiCulator Web: N mit Lastbeiwert (leer = 1.0)
    source += inputField('column.N', 'N', c.N, { unit: 'kN', placeholder: t('Druck') })
      + inputField('column.gammaN', t('Lastbeiwert γ<sub>F</sub>'), c.gammaN, { placeholder: '1.0' });
  }
  rows.push(`<div class="d-row">${source}</div>`);
  // Zugstab bzw. Hänger (die Auflagerkraft zieht): kein Knicken – Länge und Eulerfall entfallen (wie StatiCulator Web)
  const col = fromSketch ? pickColumn(c, columns) : null;
  const tension = !!col && col.compression < -1e-9;
  if (!tension && !(fromSketch && !col)) {
    // Knicklänge wie StatiCulator Web: aus der Skizze bzw. von Hand, Eulerfall oder eigenes β, um z wahlweise anders gehalten
    rows.push(lengthRows(c, { withL: !fromSketch, L: col ? col.L : c.L }));
  }
  rows.push(`<div class="d-row">${filterRow('column', c, options)}`
    + (timber
      ? selectField('column.exposure', t(WORDS.exposure), EXPOSURES.map((e) => [e.id, t(e.label)]), c.exposure, { title: t('Abminderung ηw der Festigkeit von Holz') }) + (tension ? '' : kcTableField(c))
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
// „=“ oder „≈“ aus den gezeigten Zahlen (shared/steps.js relation), wie StatiCulator Web
const toNum = (text) => Number(text);

// „Warum?“-Boxen: gemeinsam mit StatiCulator Web (shared/explain.js). Hier nur, was BeamSmith anders anbietet:
// Profilliste mit Filtern, Eigengewicht-Haken, 2x Profil, Achse z, Stütze auf einem Lager des Trägers.
// Die Absätze, die BeamSmith mitgibt (loadNote, pick, list), kommen schon übersetzt (explain.js übersetzt sie nicht).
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
      ? tr`Mit dem Haken „Eigengewicht“ rechnet BeamSmith das System für jedes Profil neu: sein g<sub>k</sub> als Streckenlast über den ganzen Träger, dazu E · I des Profils. Darum hat jedes Profil eigene M<sub>d</sub> und V<sub>d</sub>${r.gk > 0 ? tr` (hier g<sub>k</sub> = ${fixed(r.gk, 3)} kN/m)` : ''}.`
      : x.excludes ? t('Ohne Haken „Eigengewicht“ zählen nur die eingegebenen Lasten: Das Eigengewicht eines früher übernommenen Profils ist herausgerechnet.') : '',
    pick: steel
      ? [
        t('Die Profilliste oben zeigt alle Profile der gewählten Filter; ein Klick auf eine Zeile wählt ein anderes.'),
        catalog
          ? t('Katalogprofile (Spundwand, Kanaldiele, Leichtprofil) rechnen immer elastisch mit den Katalogwerten.')
          : '',
        r.n > 1 ? tr`„2× Profil“: ${r.n} gleiche Profile nebeneinander tragen gemeinsam, W, A<sub>v</sub>, I und Eigengewicht zählen ${r.n}-fach.` : '',
        x.gradeStar ? tr`${escapeHtml(r.profile.name)} hat keine eigene Güte: gerechnet wird mit ${escapeHtml(r.grade)} (Anzeige ${escapeHtml(r.gradeText)}).` : '',
      ]
      : [t('Die Profilliste oben enthält diese Querschnitte; die Karte nimmt den leichtesten passenden, ein Klick auf eine Zeile wählt einen anderen.')],
    list: [
      t('Die Profilliste zeigt dieselbe Ausnutzung η je Profil. Mit „nur passende zeigen“ steht das leichteste passende Profil oben, und dieses wählt die Karte.'),
      t('„Profil übernehmen“ setzt E, I und A (mit Haken auch das Eigengewicht) in die Karte „Träger“; dann rechnet das System oben mit diesem Profil.'),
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
    list: [t('Die Profilliste zeigt zuerst die passenden Profile, das leichteste oben – es wird gewählt (bei gleichem Gewicht das mit der kleineren Fläche) –, danach die zu schwachen, das knappste zuerst. Ein Klick auf eine Zeile wählt ein anderes.')],
  };
}

// key: deutscher Titel des Schritts (wählt die Box)
function explanation(key) {
  if (!explainOn || !exp) return '';
  const x = exp;
  // ohne passendes Profil (x.r leer) erklärt nur Schritt 1 „Bemessungsschnittgrössen“, dafür genügen die Schnittgrössen
  if (x.kind === 'steelBeam' || x.kind === 'timberBeam') return beamWhy(key, x.r ? beamContext(x) : { kind: x.kind, actions: x.actions });
  if (x.kind === 'tension') {
    // nur BeamSmith: Zugstab auf einem Lager, das den Träger nach unten zieht
    const plainKey = String(key).replace(/<[^>]+>/g, '');
    // Zugstab unter der Achse (der Träger würde abheben) oder Hänger über der Achse (der Träger hängt daran)
    if (plainKey.startsWith('Zugstab an Lager') || plainKey.startsWith('Hänger an Lager')) {
      return why(t('Warum Zug – und warum kein Knicken?'), [
        plainKey.startsWith('Hänger')
          ? `${tr`Lager ${escapeHtml(x.support)} liegt über der Trägerachse: Der Träger hängt an diesem Stab. Die Lagerkraft zeigt nach oben, der Stab trägt sie nach oben weiter und wird gezogen.`} ${supportGammaText(x.gamma)}`
          : `${tr`Die Lagerkraft von Lager ${escapeHtml(x.support)} zeigt nach unten: Ohne diesen Stab würde der Träger dort abheben. Der Stab hält ihn fest und wird gezogen.`} ${supportGammaText(x.gamma)}`,
        t('Knicken ist ein Ausweichen unter Druck. Ein gezogener Stab wird dagegen gerade gezogen – er kann nicht ausknicken. Darum gibt es keine Knicklänge, und die Länge spielt für die Tragfähigkeit keine Rolle.'),
        t('Nachgewiesen wird nur, dass der Querschnitt die Zugkraft aushält: N<sub>d</sub> ≤ N<sub>t,Rd</sub>. Das Eigengewicht des Stabs ist (wie an der Bauschule üblich) nicht eingerechnet.'),
      ]);
    }
    return tensionWhy(key, {
      timber: x.timber,
      list: [t('Die Profilliste zeigt zuerst die passenden Profile, das leichteste oben – es wird gewählt –, danach die zu schwachen, das knappste zuerst. Ein Klick auf eine Zeile wählt ein anderes.')],
    });
  }
  if (x.kind === 'column') {
    // nur BeamSmith: Stütze auf einem Lager des Trägers (StatiCulator erklärt seine Stütze aus der Skizze selbst)
    if (/^(Stütze auf|Druckstab an) Lager/.test(String(key).replace(/<[^>]+>/g, ''))) {
      return why(t('Woher kommt N<sub>d</sub>?'), [
        `${tr`Die Lagerkraft ${escapeHtml(x.support)}<sub>z</sub> von Lager ${escapeHtml(x.support)} läuft als Normalkraft durch die Stütze darunter.`} ${supportGammaText(x.gamma)} ${t('Unter einer Einspannung lässt sich keine Stütze wählen.')}`,
        // wie shared/explain.js columnWhy „Bemessungslast“: beim Holz steckt die Sicherheit in f_c,0,d
        (x.r && x.r.profile ? x.r.profile.timber : x.timber)
          ? t('Die Sicherheit des Holzes steckt in f<sub>c,0,d</sub> = f<sub>c,0,k</sub> / γ<sub>M</sub>, nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.')
          : t('Der Widerstandsbeiwert γ<sub>M1</sub> = 1.05 steht nur auf der Widerstandsseite (in N<sub>K,Rd</sub>), nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.'),
      ]);
    }
    return columnWhy(key, columnContext(x));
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
  // erst vor dem nächsten Bild messen: sonst rechnet der Browser mitten in der Neuberechnung das ganze Layout
  // (bei vielen Lasten rund 100 ms je Tastendruck) und danach wegen Skizze und Lösungsweg gleich noch einmal
  cancelAnimationFrame(centerFrame);
  centerFrame = requestAnimationFrame(() => centerChosenRow(element));
}
let centerFrame = 0;

// Ergebnis oben: links Kopf und Profilliste, rechts gross die Querschnittsskizze (schmal: darunter)
function resultTop(headHtml, tableHtml, sketchSvg, caption) {
  return `<div class="d-top"><div class="d-top-main">${headHtml}${tableHtml}</div><figure class="d-top-sec">${sketchSvg}<figcaption>${caption}</figcaption></figure></div>`;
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

// Masse der Skizzen wie shared/section-svg.js (250 × 228 px, Querschnitt um 128/116)
const SKETCH = { W: 250, H: 228, CX: 128, CY: 116, BOX: 132 };
const r1 = (v) => Math.round(v * 10) / 10;
const mmText = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : fixed(v, 1));

function sketchFrame(body, title) {
  return `<svg class="sec-svg" viewBox="0 0 ${SKETCH.W} ${SKETCH.H}" width="${SKETCH.W}" height="${SKETCH.H}" role="img" aria-label="${tr`Querschnitt ${escapeHtml(title)}`}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${body}</svg>`;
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

// (auf Modulebene nur markiert, übersetzt bei der Ausgabe)
const WALL_STRIP = t_('Die Querschnittswerte und Momentenwiderstände beziehen sich auf einen 1 m breiten Wandstreifen.');
const VERTICAL_SELF_WEIGHT = t_('Hinweis: Eigengewicht wird hier als vertikale Querlinienlast für liegende Träger gerechnet. Bei stehenden Larssen-/Spundwandprofilen wirkt das Eigengewicht normalerweise axial und sollte für den Biegenachweis aus Erddruck/Wasserdruck meist nicht aktiviert werden.');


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
  if (!forces || !forces.ok) return { error: forces && forces.reason ? forces.reason : t('Keine Schnittgrössen.') };
  const mGov = Math.abs(forces.mMin.m) > Math.abs(forces.mMax.m) ? forces.mMin : forces.mMax;
  const vGov = Math.abs(forces.vMin.v) > Math.abs(forces.vMax.v) ? forces.vMin : forces.vMax;
  return {
    M: mGov.m, xM: mGov.x, V: vGov.v, xV: vGov.x,
    reactions: result.reactions.filter((r) => r.type !== 'einspannung' && r.Rz > 1e-9).map((r) => ({ name: r.name, Rk: r.Rz })),
    clamps: result.reactions.filter((r) => r.type === 'einspannung').map((r) => r.name),
    spans: deflectionSpans(result),
    segments: systemSegments(result),
    result, // für die Biegelinie des gewählten Profils unter der M-Fläche (app.js)
  };
}

// Felder und Kragarme des Systems (Abschnitte zwischen und neben den Lagern). Bei mehr als einem kann eine feldweise
// ungünstige Laststellung (z. B. nur jedes zweite Feld belastet) grössere Werte ergeben; gerechnet wird nur die
// eingegebene Last – die Bemessung sagt das (Prüfrunde 12.12., Abnahme)
function systemSegments(result) {
  if (!result || !result.ok || !result.resolved || !result.reactions.length) return 1;
  const xs = result.resolved.axis.map((p) => p.x);
  const start = Math.min(...xs);
  const end = Math.max(...xs);
  const at = [...result.reactions.map((r) => r.x)].sort((a, b) => a - b);
  let n = at[0] - start > 1e-6 ? 1 : 0;
  for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > 1e-6) n++;
  if (end - at[at.length - 1] > 1e-6) n++;
  return n;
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

// Das Eigengewicht des Profils ist ein charakteristischer Wert: In M_d, V_d und R_d zählt es mindestens mit
// γ_G = 1.35 (EN 1990 Tab. A1.2(B), SIA 260), auch wenn die Lasten oben schon Bemessungswerte sind (γ_F = 1).
// Die Durchbiegung bleibt charakteristisch (g_k). Prüfrunde 12.12.: vorher g_k · γ_F, bei γ_F = 1 zu wenig.
const GAMMA_G = 1.35;

// Schnittgrössen mit Eigengewicht g_k · n, E, I · n und A · n des Profils (ProfileCanvasMomentKNMWithStatus);
// gFactor > 1: Eigengewicht so vergrössert, dass γ_F · (Lasten + gFactor · g_k) = γ_F · Lasten + γ_G · g_k
function selfWeightDemand(model, axis, gFactor = 1) {
  const key = `${systemKey(model)}|${model.beam ? model.beam.A : ''}`;
  if (key !== swKey) { swKey = key; swCache = new Map(); }
  return (p, n) => {
    const g = selfWeight(p) * n * gFactor;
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
  // Namen der Bedingungen deutsch wie in bemessung.js (beamCheck parts), angezeigt mit t()
  const conditions = ['Biegung', 'Querkraft', 'Schub', 'Querschnittsklasse', ...(b.sls ? ['Durchbiegung'] : [])];
  const etaOf = (x, name) => { const part = x.parts.find(([n]) => n === name); return part ? part[1] : null; };
  const failing = conditions.filter((name) => {
    const having = rows.filter((x) => etaOf(x, name) !== null);
    return having.length > 0 && having.every((x) => etaOf(x, name) > 1 + 1e-9);
  });
  const texts = failing.map((name) => {
    const best = Math.max(...rows.map((x) => (name === 'Biegung' ? x.mRd : x.vRd) || 0));
    if (name === 'Biegung') return tr`Biegung: M<sub>d</sub> = ${kn(actions.Md)} kNm, der stärkste Querschnitt der Liste hat M<sub>Rd</sub> = ${kn(best)} kNm`;
    if (name === 'Querkraft' || name === 'Schub') return tr`${t(name)}: V<sub>d</sub> = ${kn(actions.Vd)} kN, der stärkste Querschnitt der Liste hat V<sub>Rd</sub> = ${kn(best)} kN`;
    if (name === 'Querschnittsklasse') return t('Querschnittsklasse 4: alle Profile beulen (W<sub>eff</sub> nötig)');
    return tr`Durchbiegung: kein Profil der Liste hält l/${b.limit} ein`;
  });
  const what = texts.length ? `${texts.join('. ')}.` : t('Jedes Profil scheitert an mindestens einer Bedingung (Liste mit „nur passende zeigen“ aus ansehen).');
  let advice;
  if (timber) advice = etaW < 1 ? t('Andere Holzart oder Holzklasse wählen (die Feuchte mindert alle Festigkeiten mit η<sub>w</sub>).') : t('Andere Holzart oder Holzklasse wählen.');
  else advice = b.sls ? t('Andere Profilreihe, Stahlsorte, Achse oder „2× Profil“ wählen (eine höhere Güte hilft bei der Durchbiegung nicht).') : t('Andere Profilreihe, Stahlsorte, Achse oder „2× Profil“ wählen.');
  return `${what} ${advice}`;
}

// Kein Flachstahl reicht (wie StatiCulator Web): Reichen Höhen für Biegung und Querkraft, aber keine für die
// Durchbiegung, hilft eine höhere Stahlsorte nicht (gleicher E-Modul)
function noFlatReason(list, b) {
  const strength = (x) => !x.tooThick && x.parts.every(([name, eta]) => name === 'Durchbiegung' || name === 'Querdruck' || eta <= 1 + 1e-9);
  const highest = Math.max(...list.all.map((x) => x.profile.h));
  return b.sls && list.all.some(strength)
    ? tr`Für Biegung und Querkraft gäbe es passende Höhen, aber keine hält bei b = ${fixed(b.flatB, 0)} mm die Durchbiegung (l/${b.limit}) ein. Eine höhere Stahlsorte hilft nicht (gleicher E-Modul): Breite b vergrössern oder die Grenze prüfen.`
    : tr`Keine Höhe bis ${fixed(highest, 0)} mm reicht bei b = ${fixed(b.flatB, 0)} mm – Breite b vergrössern oder höhere Stahlsorte wählen.`;
}

// Schnittgrössen von Hand wie in StatiCulator Web: Bemessungswerte M_d und V_d, ohne Biegelinie (keine Durchbiegung)
// und ohne Auflagerkräfte (kein Querdruck); das Eigengewicht eines Profils kommt nicht dazu
function manualActions(b) {
  if (!Number.isFinite(b.M)) return { error: t('Bitte das Bemessungsmoment M<sub>d</sub> eingeben.') };
  if (Math.abs(b.M) < 1e-9 && !(Math.abs(b.V || 0) > 1e-9)) return { error: t('M<sub>d</sub> und V<sub>d</sub> sind 0 – es gibt nichts zu bemessen.') };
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
    return `<p class="d-empty">${t('Das System oben ist noch nicht lösbar – ohne Schnittgrössen gibt es keinen Trägernachweis. System vervollständigen oder die Schnittgrössen von Hand eingeben.')}</p>`;
  }
  const model = ctx.getModel ? ctx.getModel() : null;
  const decimals = ctx.getDecimals ? ctx.getDecimals() : 2;
  const gamma = b.gamma > 0 ? b.gamma : 1;
  const base = manualSource ? { result: null, excludes: false } : baseSystem(last, model);
  const raw = manualSource ? null : rawDemand(base.result);
  if (raw && raw.error) return `<p class="d-empty">${escapeHtml(raw.error)} ${t('Für den Trägernachweis das System vervollständigen oder die Schnittgrössen von Hand eingeben.')}</p>`;
  const baseActions = manualSource ? handActions : withGamma(raw, gamma);
  const sw = !manualSource && b.selfWeight && model ? selfWeightDemand(model, b.axis) : null;
  // Eigengewicht für die Tragsicherheit mit γ_G = max(γ_F, 1.35); Durchbiegung (spans, result) mit g_k
  const gammaSelf = Math.max(gamma, GAMMA_G);
  const swUls = sw && gammaSelf > gamma + 1e-9 ? selfWeightDemand(model, b.axis, gammaSelf / gamma) : null;
  const actionsFor = sw
    ? (p, n) => {
      const own = sw(p, n);
      if (!own) return baseActions;
      const extra = { selfWeight: selfWeight(p) * n, gammaSelf };
      const uls = swUls ? swUls(p, n) : null;
      return uls ? { ...withGamma(uls, gamma, extra), spans: own.spans, result: own.result } : withGamma(own, gamma, extra);
    }
    : () => baseActions;
  const exposure = TIMBER_EXPOSURE.find((e) => e.id === b.exposure) || TIMBER_EXPOSURE[0];
  const filter = filterOf(b);
  // Flachstahl, Blech: Liste der Höhen für die Breite b (Höhe von Hand oder die kleinste passende, wie StatiCulator Web)
  const flat = flatMode(b);
  if (flat && !(b.flatB > 0)) return `<p class="d-empty">${t('Bitte die Breite b eingeben.')}</p>`;
  const list = beamCandidates({
    library: beamLibrary(b), filter, actionsFor, double: b.double, onlyFit: b.onlyFit,
    axis: b.axis, plastic: b.plastic, limit: b.limit, sls: b.sls, etaW: exposure.factor, lA: b.lA,
  });
  const rows = list.rows.slice();
  // von Hand: die Zeile der Liste bzw. beim Flachstahl die Höhe h im Formular
  const wanted = flat && b.flatH > 0 ? flatKey(b.flatB, b.flatH) : b.profile;
  let chosen = wanted ? rows.find((r) => r.profile.key === wanted) : null;
  if (wanted && !chosen) {
    // von Hand gewählt, aber (z. B. nach einer Änderung im System) nicht mehr passend: unten anzeigen
    chosen = list.all.find((r) => r.profile.key === wanted) || null;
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
  const nText = list.multiplier > 1 ? ` · ${tr`${list.multiplier}× Profil`}` : '';
  const demandLabel = !list.hasDemand
    ? t('Keine wirksame Last im System – nur Profilwerte')
    : b.selfWeight && !manualSource
      ? `${gammaSelf > gamma + 1e-9 ? tr`M<sub>d</sub> und V<sub>d</sub> je Profil mit seinem Eigengewicht (γ<sub>F</sub> = ${fixed(gamma, 2)}, Eigengewicht γ<sub>G</sub> = ${fixed(gammaSelf, 2)})` : tr`M<sub>d</sub> und V<sub>d</sub> je Profil mit seinem Eigengewicht (γ<sub>F</sub> = ${fixed(gamma, 2)})`}${nText}. ${t('Filter: η ≤ 100 %')}`
      : `M<sub>d</sub> = ${kn(baseActions.Md)} kNm${wallUnit}, V<sub>d</sub> = ${kn(baseActions.Vd)} kN${wallUnit} ${manualSource ? t('(von Hand)') : `(γ<sub>F</sub> = ${fixed(gamma, 2)})`}${base.excludes ? ` ${t('ohne Eigengewicht des bisherigen Profils')}` : ''}${nText}. ${t('Filter: η ≤ 100 %')}`;

  // Profilliste wie in StatiCulator Web (shared/design-form.js): Profil · ✓ · η vorne, Profilreihe nur ohne Filter,
  // Stahlsorte nur, wenn mehrere in der Liste stehen. ✓ = alle Nachweise erfüllt, auch die Durchbiegung (wie der Kopf);
  // η wie der Kopf ohne den Querdruck (eigene Nachweiszeile). Gewählt wird nach der Einstellung „auch nach Durchbiegung“.
  // ✓, η und „… passen“ mit allen Nachweisen, auch dem Querdruck, wenn l_A vorgegeben ist (dann hat er ein η): Die Wahl
  // bleibt ohne Querdruck (wie StatiCulator Web), aber kein ✓ für einen Querschnitt, dessen Querdruck nicht reicht.
  // Prüfrunde 12.12.: vorher ✓ 94 % in der Liste, oben 118 % ✕ für denselben Querschnitt
  const crushing = (r) => { const part = r.parts.find(([name]) => name === 'Querdruck'); return part && Number.isFinite(part[1]) ? part[1] : 0; };
  const okAll = (r) => r.fits !== false && !(r.sls && r.sls.eta > 1 + 1e-9) && !(crushing(r) > 1 + 1e-9);
  const etaShown = (r) => r.parts.reduce((m, [, eta]) => Math.max(m, eta), 0);
  const listRows = rows.map((r) => ({
    key: r.profile.key, label: r.label, chosen: r === chosen, good: r.fits === null ? null : okAll(r),
    eta: etaShown(r), etaTitle: list.hasDemand ? r.parts.map(([name, eta]) => `${t(name)} ${percentText(eta)} %`).join(', ') : '',
    family: t(r.profile.family), grade: r.gradeText, gradeTitle: String(r.gradeText).includes('*') ? tr`ohne eigene Güte: gerechnet mit ${r.grade}` : '',
    g: r.profile.g * r.n, W: r.W, mRd: r.mRd, etaM: r.r.etaM, etaV: r.r.etaV, sls: r.sls,
  }));
  const gradesShown = new Set(listRows.map((r) => r.grade));
  const { head: headRow, body } = beamListParts(listRows, {
    nameHead: flat ? 'b/h [mm]' : undefined,
    axis, wall: allWall, deflection: !!b.limit, hasDemand: list.hasDemand, family: new Set(listRows.map((x) => x.family)).size > 1, grade: gradesShown.size > 1,
    familyHead: b.material === 'timber' ? t('Holzart') : t(WORDS.family), gradeHead: b.material === 'timber' ? t(WORDS.timberGrade) : t(WORDS.grade),
    wTitle: `${b.plastic ? t('Stahl: plastisch, Holz: b · h² / 6') : t('Stahl: elastisch, Holz: b · h² / 6')}${allWall ? `, ${t('je Meter Wand')}` : ''}`,
  });
  const fitCount = list.hasDemand ? list.all.filter(okAll).length : null;
  const converted = rows.some((r) => r.profile.perMetreFrom);
  const wallHint = !rows.some((r) => isPerMetreWall(r.profile)) ? ''
    : allWall
      ? `<br>${converted
        ? t('Alle Werte je Meter Wand (kg/m², cm²/m, cm⁴/m, cm³/m, kNm/m); Kanaldielen und Leichtprofile sind mit ihrer Breite b auf 1 m Wand umgerechnet. Sortiert nach kg/m², das leichteste passende oben.')
        : t('Alle Werte je Meter Wand (kg/m², cm²/m, cm⁴/m, cm³/m, kNm/m). Sortiert nach kg/m², das leichteste passende oben.')}`
      : `<br>${t('Spundwand und Larssen: Werte je Meter Wand (kg/m², cm²/m, cm⁴/m, cm³/m, kNm/m), die übrigen Profile je Profil.')}`;
  // „K“ in der Spalte w heisst Kragarm: unter der Liste erklärt, sobald eins vorkommt (SC2-24, wie StatiCulator)
  const kNote = b.limit ? cantileverNote(listRows.map((r) => r.sls)) : '';
  const flatTitle = flat ? tr`Höhen bei b = ${fixed(b.flatB, 0)} mm (Zeile anklicken = diese Höhe nehmen)` : undefined;
  const table = candidateBox({ title: flatTitle, head: headRow, body, count: countText(fitCount, list.all.length, list.limited ? rows.length : null), onlyFit: b.onlyFit, tools: `<span class="d-hint">${demandLabel}${wallHint}</span>`, note: kNote });

  if (!chosen) {
    const empty = !list.matched;
    const noLoad = !list.hasDemand && !empty;
    const reason = empty || noLoad ? '' : flat ? noFlatReason(list, b) : noProfileReason(list, b, baseActions, exposure.factor);
    const topHtml = designHead({
      // ohne gerechnete Auslastung: roter Balken mit „– %“ (vorher fest 200 %, eine erfundene Zahl – Abnahme 2)
      title: empty ? t('Kein Profil in der Liste') : noLoad ? t('Kein Nachweis') : flat ? t('Kein Flachstahl reicht') : t('Kein Profil reicht'),
      eta: NaN,
      bar: !empty && !noLoad,
      state: noLoad ? 'warn' : 'bad',
      warn: t('Keine wirksame Last im System'),
      verdict: empty ? t('✕ kein Nachweis') : '',
      detail: empty
        ? (b.material === 'timber' ? t('Kein Profil für diese Filter – Holzart, Holzklasse oder Suche ändern.') : t('Kein Profil für diese Filter – Verwendung, Kategorie, Profilreihe, Stahlsorte oder Suche ändern.'))
        : noLoad
          ? t('M und V sind überall 0 – es gibt nichts zu bemessen. Lasten eingeben; die Liste zeigt bis dahin nur Profilwerte.')
          : reason,
    });
    // „Warum?“ zu Schritt 1 auch ohne passendes Profil (wie mit Profil)
    exp = { kind: b.material === 'timber' ? 'timberBeam' : 'steelBeam', r: null, actions: baseActions };
    return { top: `${topHtml}${table}`, steps: noLoad || empty ? '' : actionsStep(baseActions, decimals, beamHooks.step) };
  }

  const r = chosen;
  const p = r.profile;
  applyTarget = { profile: p, n: r.n, axis, selfWeight: b.selfWeight };
  const steel = !p.timber;
  const nameText = `${r.n > 1 ? `${r.n}× ` : ''}${p.name}`;
  // Biegelinie unter der M-Fläche wie in StatiCulator Web: mit dem gewählten Profil und dem Grenzwert
  if (r.actions && r.actions.result && r.EI > 0) {
    // E in N/mm², I in cm⁴ (samt Anzahl Profile) für den Schritt „Biegelinie“ im Lösungsweg (gleiche Linie wie im Bild)
    const E = elasticModulus(p);
    designLine = {
      result: r.actions.result, EI: r.EI, E, I: (r.EI * 1e5) / E,
      name: steel ? `${nameText} · ${r.gradeText}` : `${r.grade} ${fixed(r.b, 0)}/${fixed(r.h, 0)}`,
      selfWeight: b.selfWeight && r.actions.selfWeight > 0 ? r.actions.selfWeight : 0,
      checks: r.sls ? r.sls.checks : [],
    };
  }
  const actions = { ...r.actions };
  // Eigengewicht des Profils als Angabe (Schritt 1), das System ist damit gerechnet
  if (b.selfWeight && actions.selfWeight > 0) {
    const gk = `${r.n > 1 ? `${r.n} · ${fixed(selfWeight(p), 3)} = ` : ''}${fixed(actions.selfWeight, 3)}`;
    const unitWeight = steel ? '' : ` (γ<sub>g</sub> = ${fixed((selfWeight(p) * 1e6) / p.A, 1)} kN/m³)`;
    actions.given = given(tr`Eigengewicht ${escapeHtml(nameText)}: g<sub>k</sub> = ${gk} kN/m über die ganze Länge, im System mitgerechnet${unitWeight}`)
      // γ_G für das Eigengewicht, wenn es grösser ist als γ_F (siehe GAMMA_G)
      + (actions.gammaSelf > actions.gamma + 1e-9
        ? note(tr`Für M<sub>d</sub> und V<sub>d</sub> zählt das Eigengewicht mit γ<sub>G</sub> = ${fixed(actions.gammaSelf, 2)}: g<sub>d</sub> = ${fixed(actions.gammaSelf, 2)} · ${fixed(actions.selfWeight, 3)} = ${fixed(actions.gammaSelf * actions.selfWeight, 3)} kN/m. Die Durchbiegung rechnet mit g<sub>k</sub>.`)
        : '');
  } else if (base.excludes) {
    actions.given = note(t('Ohne das Eigengewicht des früher übernommenen Profils (Haken „Eigengewicht“ ist aus).'));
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
  const badge = manual ? '' : ` <span class="d-auto">${flat ? t('Höhe automatisch') : t('automatisch gewählt')}</span>`;
  // Untertitel „Gewählt“ wie in StatiCulator Web (übersetzt erst steps.step())
  const autoHint = flat
    ? (b.sls ? t_('kleinste Höhe, die auch die Durchbiegung einhält') : t_('kleinste Höhe, die reicht'))
    : (b.sls ? t_('leichtestes Profil, das auch die Durchbiegung einhält') : t_('leichtestes Profil, das reicht'));
  const hint = manual ? t_('von Hand gewählt') : autoHint;
  // reicht ein anderes Profil der Liste auch für die Durchbiegung: das leichteste davon nennen
  const better = () => {
    const ok = list.all.filter((x) => x.all);
    return ok.length ? ok.reduce((m, x) => (x.profile.g * x.n < m.profile.g * m.n ? x : m), ok[0]) : null;
  };
  const deflectionFail = () => {
    if (!sls || sls.good) return;
    const other = better();
    fails.push(other && other !== r
      ? tr`Durchbiegung – mit Durchbiegung reicht ${escapeHtml(other.label)}${other.profile.timber ? ` ${escapeHtml(other.profile.grade)}` : ''}`
      : t('Durchbiegung'));
  };
  // fails: nur angezeigt (failText), darum gleich übersetzt
  if (steel) {
    if (r.r.etaM > 1 + 1e-9) fails.push(t('Biegung'));
    if (r.r.etaV > 1 + 1e-9) fails.push(t('Querkraft'));
    if (r.r.class4) fails.push(t('Querschnittsklasse 4 (W<sub>eff</sub> nötig, hier nicht nachgewiesen)'));
    if (r.tooThick) fails.push(t('Dicke über 80 mm (f<sub>y</sub> nicht geregelt)'));
    deflectionFail();
    // Flachstahl hochkant (höher als breit in Lastrichtung): seitliches Ausweichen (Kippen) ist hier nicht untersucht
    if (isFlat(p)) {
      const depth = axis === 'z' ? p.b : p.h;
      const width = axis === 'z' ? p.h : p.b;
      if (depth > width + 1e-9) cautions.push(tr`hochkant (h/b = ${fixed(depth / width, 1)}): Kippen ist hier nicht untersucht – seitlich halten oder Breite erhöhen`);
    }
    // Offene Profile (I/H, U) um die starke Achse: Kippen ist nicht nachgewiesen. Der Satz im Schritt „Querkraft“ ist in
    // der Stufe „Prüfung“ ausgeblendet und in „Übersicht“ zugeklappt – hier im Kopf in jeder Stufe sichtbar (Prüfrunde 12.12.)
    const openSection = ['i/h-profil', 'u-profil'].includes(String(p.category).trim().toLowerCase());
    if (openSection && axis !== 'z') cautions.push(t('Kippen nicht untersucht: Druckgurt seitlich gehalten angenommen'));
    // „S355*“: Profil ohne eigene Güte – der Stern bekommt seine Erklärung als Tooltip
    const gradeShown = String(r.gradeText).includes('*') ? `<span title="${tr`${escapeHtml(p.name)} hat keine eigene Güte: gerechnet mit ${escapeHtml(r.grade)}`}">${escapeHtml(r.gradeText)}</span>` : escapeHtml(r.gradeText);
    title = `${escapeHtml(nameText)} · ${gradeShown}${badge}`;
    const wall = isPerMetreWall(p) ? '/m' : '';
    detail = `M<sub>Rd</sub> = ${fixed(r.mRd, r.mRd < 1 ? 3 : 1)} kNm${wall} · V<sub>Rd</sub> = ${r.vRd ? `${fixed(r.vRd, 0)} kN${wall}` : t('– (nicht nachgewiesen)')}${wGov ? ` · ${deflectionText(wGov)}` : ''}`;
    // Hinweise zur Spundwand unter der Zeile mit den Werten (nach g_k und „Profil übernehmen“)
    lines += (isPerMetreWall(p) ? `<br><span class="d-hint">${t(WALL_STRIP)}</span>` : '')
      + (b.selfWeight && isUsuallyVertical(p) ? `<br><span class="d-warn">${t(VERTICAL_SELF_WEIGHT)}</span>` : '');
    const section = r.section;
    steps = steelBeamSteps({
      actions, decimals, profile: section, name: nameText, chosen: r.r, grade: r.grade, fy: r.fy, plastic: b.plastic, hint, limit: b.limit,
      // Spannweite eines Einfeldträgers; bei Spundwand und Larssen (Werte je Meter Wand) nicht sinnvoll
      qSpan: isPerMetreWall(p) ? 0 : b.qSpan,
      sketch: p.outline || String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p) : undefined, perMetre: isPerMetreWall(p), perMetreFrom: p.perMetreFrom,
      gradeNote: String(r.gradeText).includes('*') ? tr`${escapeHtml(p.name)} hat keine eigene Güte: gerechnet mit ${escapeHtml(r.grade)} (Anzeige ${escapeHtml(r.gradeText)}).` : '',
    }, beamHooks);
    sketch = p.outline || String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p) : steelSectionSvg(section);
    caption = String(p.family).trim().toUpperCase() === 'ROR'
      ? `${escapeHtml(nameText)} · D = ${mmText(p.h)}, t = ${mmText(p.t)} mm`
      : `${escapeHtml(nameText)} · h = ${fixed(p.h, 0)}, b = ${fixed(p.b, 0)} mm`;
  } else {
    const tb = r.r;
    const bearing = r.bearing;
    if (tb.etaM > 1 + 1e-9) fails.push(t('Biegung'));
    if (tb.etaV > 1 + 1e-9) fails.push(t('Schub'));
    if (!bearing.ok) fails.push(tr`Querdruck (l<sub>A</sub> ≥ ${ceilMm(bearing.lAerfMax)} mm nötig)`);
    deflectionFail();
    const { b: bw, h: hw } = timberDims(p, axis);
    if (bearing.list.length && !bearing.lAGiven) cautions.push(tr`Auflagerlänge l<sub>A</sub> ≥ ${ceilMm(bearing.lAerfMax)} mm (Querdruck)`);
    if (hw / bw > 6) cautions.push(tr`sehr schlank (h/b = ${fixed(hw / bw, 1)}): Breite erhöhen – Kippen ist hier nicht untersucht`);
    // hochkant, aber nicht „sehr schlank“: Kippen ist trotzdem nicht nachgewiesen – GL24h 100/520 über 6 m ohne seitliche
    // Halterung käme auf 111–120 % statt 94 % (Prüfrunde 12.12.); vorher stand das nur in „Erklärt“
    else if (hw > bw + 1e-9) cautions.push(t('Kippen nicht untersucht: Druckrand seitlich gehalten angenommen'));
    if (actions.clamps.length) cautions.push(tr`Querdruck an der Einspannung ${actions.clamps.map(escapeHtml).join(', ')} nicht nachgewiesen`);
    title = `${escapeHtml(p.grade)} · b/h = ${fixed(bw, 0)}/${fixed(hw, 0)} mm${badge}`;
    detail = `M<sub>Rd</sub> = ${fixed(tb.mRd, 1)} kNm · V<sub>Rd</sub> = ${fixed(tb.vRd, 1)} kN${wGov ? ` · ${deflectionText(wGov)}` : ''}`;
    const material = TIMBER_BEAM[r.grade];
    const { hM, hV } = timberHeights({ Md: actions.Md, Vd: actions.Vd, fmd: tb.fmd, fvd: tb.fvd, b: bw });
    const lead = Math.max(hM, hV) < 1e-9 ? '' : ` ${hV > hM ? t('Die Höhe bestimmt hier der Schub (h<sub>V</sub> &gt; h<sub>M</sub>).') : t('Die Höhe bestimmt hier die Biegung (h<sub>M</sub> &gt; h<sub>V</sub>).')}`;
    const flat = axis === 'z' ? ` ${tr`Biegung um z: Der Balken ${escapeHtml(p.name)} liegt flach, Breite und Höhe sind vertauscht.`}` : '';
    const heightNote = manual
      ? `${t('Der Querschnitt ist von Hand gewählt (Zeile der Profilliste).')}${flat}`
      : `${b.sls
        ? t('Aus der Profilliste: der leichteste passende Querschnitt, auch nach Durchbiegung (Brettschichtholz in Lamellen zu 40 mm, Vollholz in Schritten von 20 mm).')
        : t('Aus der Profilliste: der leichteste passende Querschnitt (Brettschichtholz in Lamellen zu 40 mm, Vollholz in Schritten von 20 mm).')}${lead}${flat}`;
    steps = timberBeamSteps({
      // „Feuchteklasse 1“: Teil vor dem ersten Doppelpunkt (auch englisch so gebaut), wie StatiCulator Web
      actions, decimals, material, grade: r.grade, etaW: exposure.factor, exposureText: escapeHtml(t(exposure.text).split(':')[0]),
      b: bw, h: hw, hM, hV, auto: !manual, heightNote, r: tb, EI: r.EI, bearing, lA: b.lA, limit: b.limit, axis, qSpan: b.qSpan,
      bearingNote: actions.clamps.length ? tr`An der Einspannung ${actions.clamps.map(escapeHtml).join(', ')} ist der Querdruck nicht nachgewiesen.` : '',
    }, beamHooks);
    sketch = timberSectionSvg({ shape: 'rect', b: bw, h: hw }, { title: `${p.name} ${p.grade}` });
    caption = `b/h = ${fixed(bw, 0)}/${fixed(hw, 0)} mm`;
  }
  // Nur die Durchbiegung fehlt: Tragsicherheit erfüllt – orange statt rot, mit Knopf „mit Durchbiegung wählen“
  // (gleich wie StatiCulator Web, shared/beam-steps.js)
  const strength = r.parts.filter(([name]) => name !== 'Durchbiegung');
  const slsOnly = !r.all && fails.length === 1 && !!sls && !sls.good;
  const other = slsOnly ? better() : null;
  const top = designHead({
    title,
    eta: slsOnly ? Math.max(...strength.map(([, eta]) => eta)) : r.etaAll,
    state: r.all ? 'good' : slsOnly ? 'warn' : 'bad',
    warn: slsOnly ? deflectionOnlyText(sls) : '',
    govern: governingText(slsOnly ? strength : r.parts),
    detail: `${detail}${r.gk > 0 ? ` · g<sub>k</sub> = ${fixed(r.gk, 3)} ${isPerMetreWall(p) ? 'kN/m²' : 'kN/m'}` : ''}`
      + ` <button type="button" class="small" data-apply title="${b.selfWeight ? t('E, I und A dieses Profils und sein Eigengewicht in die Karte „Träger“ übernehmen') : t('E, I und A dieses Profils in die Karte „Träger“ übernehmen')}">${t('Profil übernehmen')}</button>`
      + `${lines}${cautions.length || actions.segments > 1 ? `<br><span class="d-caution">${[...cautions, ...(actions.segments > 1 ? [t('Ungünstige feldweise Laststellung nicht untersucht: gerechnet mit den eingegebenen Lasten')] : [])].join(' · ')}</span>` : ''}`
      + (slsOnly ? deflectionChoice(other && other !== r ? `${other.label}${other.profile.timber ? ` ${other.profile.grade}` : ''}` : '') : failText(fails)),
  });
  return { top: resultTop(top, table, sketch, caption), steps, part: steel ? t('Träger in Stahl') : t('Träger in Holz') };
}

// ---------- Stütze ----------

function columnInput(c, last) {
  if (c.source === 'manual') {
    if (!(c.N > 0)) return { error: t('Die Druckkraft N muss eine Zahl grösser als 0 kN sein.') };
    // wie StatiCulator Web: N_d = γ_F · N (leer = 1.0, N ist dann schon der Bemessungswert)
    const gamma = c.gammaN > 0 ? c.gammaN : 1;
    if (!(c.L > 0)) return { error: t('Die Stützenlänge muss eine Zahl grösser als 0 m sein.') };
    return { NEd: gamma * c.N, N: c.N, gamma, L: c.L, fromSupport: false };
  }
  // leer = 1.0 wie der Platzhalter, beim Träger und wie eine Datei oder ein Link ohne γ_F (sanitizeDesign, G-R14)
  if (c.gamma === null || c.gamma === undefined || c.gamma === '') c = { ...c, gamma: 1 };
  if (!(c.gamma > 0)) return { error: t('Der Lastbeiwert muss eine Zahl grösser als 0 sein.') };
  if (!last || !last.result || !last.result.ok) return { error: t('Das System oben ist noch nicht lösbar. System vervollständigen oder „N und L von Hand“ wählen.') };
  // Stütze aus der Skizze (wie StatiCulator Web): ein Lager unter der Achse (Stützenfuss) bzw. darüber (Hänger)
  const col = pickColumn(c, systemColumns(last));
  if (!col) {
    return { error: t('Im System liegen alle Lager auf der Trägerachse – es gibt keine Stütze. Ein Lager in der Skizze nach unten ziehen (Stützenfuss) oder sein z eingeben: Dann kommen Länge und Normalkraft von dort. Oder „N und L von Hand“ wählen.') };
  }
  const support = last.result.reactions.find((r) => r.name === col.name);
  if (Math.abs(col.compression) <= 1e-9) {
    return { error: tr`Lager ${escapeHtml(col.name)} nimmt keine senkrechte Kraft auf (${escapeHtml(col.name)}<sub>z</sub> = 0): Der Stab ist ohne Normalkraft.` };
  }
  // Zug: Stab unter der Achse, der den Träger nach unten hält, bzw. Hänger über der Achse – kein Knicken, Zugnachweis
  if (col.compression < -1e-9) return { NEd: -col.compression * c.gamma, Rk: support.Rz, gamma: c.gamma, support, column: col, L: col.L, fromSupport: true, tension: true };
  return { NEd: col.compression * c.gamma, Rk: support.Rz, gamma: c.gamma, support, column: col, L: col.L, fromSupport: true };
}

// Stütze: Liste und Filter wie der Stützenfinder der Desktop-App (Last aus dem Lager mit γ_F oder von Hand,
// Eulerfall, Profilliste mit N_cr und Achse), gewählt wird wie in StatiCulator Web das leichteste passende Profil;
// Rechnung und Lösungsweg gemeinsam mit StatiCulator Web (shared/column-check.js, shared/column-steps.js)
function columnResult(d, last) {
  const c = d.column;
  const input = columnInput(c, last);
  if (input.error) return `<p class="d-empty">${input.error}</p>`;
  if (input.tension) return tensionResult(c, input);
  const euler = EULER_CASES.find((e) => e.id === c.euler) || EULER_CASES[1];
  // Knicklängen wie StatiCulator Web (shared/column-check.js): Eulerfall oder eigenes β, um z wahlweise eigene Länge
  // und Lagerung; L aus der Skizze (Stütze auf dem Lager) bzw. von Hand
  const k = columnLengths({ L: input.L, euler: euler.id, beta: c.beta, zOwn: c.zOwn, Lz: c.Lz, eulerZ: c.eulerZ, betaZ: c.betaZ });
  const lcrMM = { y: k.LkY * 1000, z: k.LkZ * 1000 };
  // „L_K = 3.00 m“ bzw. „L_K,y = 5.00 m, L_K,z = 2.50 m“ (für Liste und Hinweise)
  const lengthText = k.zOwn
    ? `L<sub>K,y</sub> = ${fixed(k.LkY, 2)} m, L<sub>K,z</sub> = ${fixed(k.LkZ, 2)} m`
    : `L<sub>K</sub> = ${fixed(k.LkY, 2)} m`;
  if (!(input.NEd > 0)) {
    return `<p class="d-empty">${input.support
      ? tr`Keine Druckkraft: Lager ${escapeHtml(input.support.name)} hat ${escapeHtml(input.support.name)}<sub>z</sub> = ${det(input.support.Rz)} kN (nach oben positiv). „N und L von Hand“ wählen.`
      : t('Keine Druckkraft: „N und L von Hand“ wählen.')}</p>`;
  }
  const exposure = EXPOSURES.find((e) => e.id === c.exposure) || EXPOSURES[0];
  const filter = filterOf(c);
  const all = columnCandidates({ library: data.library, filter, NEd: input.NEd, lcrMM, exposureFactor: exposure.factor, onlyFit: false, table: c.kcTable });
  let chosen = c.profile ? all.rows.find((r) => r.profile.key === c.profile) : null;
  const manual = !!chosen;
  const rows = c.onlyFit ? all.rows.filter((r) => r.ok || r === chosen) : all.rows;
  // automatisch wie in StatiCulator Web: das leichteste passende Profil (oben in der Liste); reicht keins, keines
  if (!chosen) chosen = all.lightest;
  const demandText = `N<sub>d</sub> = ${kn(input.NEd)} kN, ${lengthText}`;
  // Rundrohre der Klasse 4 (Schalenbeulen, EN 1993-1-6) weist die App nicht nach: sie fehlen in der Liste
  const outText = all.unsupported
    ? ` · ${all.unsupported === 1 ? tr`${all.unsupported} Rundrohr der Klasse 4 nicht nachgewiesen` : tr`${all.unsupported} Rundrohre der Klasse 4 nicht nachgewiesen`}`
    : '';
  // EffectiveGradeText: Güte des Profils, sonst die gewählte (bzw. S355) mit *
  const gradeText = (p) => ((String(p.grade).trim() || p.timber) ? p.grade : `${c.grade || 'S355'}*`);
  // Liste wie in StatiCulator Web (shared/design-form.js): N_K,Rd um y und z, der massgebende fett
  const listRows = rows.map((r) => {
    const p = r.profile;
    const same = Math.abs(r.y.nrd - r.z.nrd) < 1e-9;
    return {
      key: p.key, label: p.name, chosen: r === chosen, good: r.ok, eta: r.eta, family: p.family, grade: gradeText(p),
      g: p.g, A: effectiveArea(p) / 100, nY: r.y.nrd, nZ: r.z.nrd, gov: same ? null : r.axis, digits: p.timber ? 1 : 0, eff: r.cls === 4,
    };
  });
  const { head: headRow, body } = columnListParts(listRows, {
    family: new Set(listRows.map((r) => r.family)).size > 1, grade: new Set(listRows.map((r) => r.grade)).size > 1,
    familyHead: c.material === 'timber' ? t('Holzart') : t(WORDS.family), gradeHead: c.material === 'timber' ? t(WORDS.timberGrade) : t(WORDS.grade),
  });
  const table = candidateBox({ head: headRow, body, count: `${countText(all.rows.filter((r) => r.ok).length, all.rows.length)}${outText}`, onlyFit: c.onlyFit, tools: `<span class="d-hint">${demandText} · ${t('das leichteste passende oben')}</span>` });
  exp = { kind: 'column', r: null, timber: false, k, fromSupport: input.fromSupport, support: input.support ? input.support.name : '', gamma: input.gamma, table: c.kcTable };
  if (!chosen) {
    // keine Zeile: entweder reicht keins oder die App weist die Profile nicht nach
    const none = !all.rows.length;
    const reason = none && all.unsupported
      ? (all.unsupported === 1
        ? t('Das Rundrohr ist in dieser Güte Querschnittsklasse 4 (d/t &gt; 90 ε²): Das örtliche Beulen der Rohrwand (EN 1993-1-6) rechnet die App nicht. Dickeres Rohr, tiefere Güte oder andere Familie wählen.')
        : tr`Alle ${all.unsupported} Rundrohre sind in dieser Güte Querschnittsklasse 4 (d/t &gt; 90 ε²): Das örtliche Beulen der Rohrwand (EN 1993-1-6) rechnet die App nicht. Dickeres Rohr, tiefere Güte oder andere Familie wählen.`)
      : none ? t('Kein Profil für diese Filter.') : c.material === 'timber'
        ? tr`N<sub>d</sub> = ${kn(input.NEd)} kN, ${lengthText} – andere Holzart, Holzklasse oder kürzere Knicklänge wählen.`
        : tr`N<sub>d</sub> = ${kn(input.NEd)} kN, ${lengthText} – andere Kategorie, Profilreihe, Stahlsorte oder kürzere Knicklänge wählen.`;
    const topHtml = designHead({ title: none ? t('Kein Profil in der Liste') : t('Kein Profil reicht'), eta: NaN, bar: !none, state: 'bad', verdict: none ? t('✕ kein Nachweis') : '', detail: reason });
    let steps = '';
    if (!none) {
      // wie StatiCulator Web: Last und Knicklänge stehen trotzdem im Lösungsweg
      steps = columnIntro(input, k).html;
    }
    return { top: `${topHtml}${table}`, steps, part: t('Stütze (Knicken)') };
  }
  const r = chosen;
  const p = r.profile;
  exp.r = r;
  const badge = manual ? '' : ` <span class="d-auto">${t('automatisch gewählt')}</span>`;
  const sameAxes = Math.abs(r.y.nrd - r.z.nrd) < 1e-9;
  // Kopf wie in StatiCulator Web („HEB 200 · S235“, „C24 · b/h = 120/220 mm“), dazu Lager und Knicklänge (Stützenfinder)
  const where = input.column ? ` · ${t(columnLabel(input.column))}` : '';
  // Knicklänge im Kopf wie in StatiCulator Web (shared/design-form.js)
  const detail = `N<sub>K,Rd</sub> = ${kn(r.nrd)} kN${sameAxes ? '' : ` ${tr`(Knicken um ${r.axis})`}`} · N<sub>d</sub> = ${kn(input.NEd)} kN${where} · ${lengthHead(k, { ...c, euler: euler.id })}`;
  const top = designHead({
    title: `${p.timber ? `${escapeHtml(p.grade)} · b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : `${escapeHtml(p.name)} · ${escapeHtml(gradeText(p))}`}${badge}`,
    eta: r.eta,
    state: r.ok ? 'good' : 'bad',
    govern: sameAxes ? t('beide Achsen gleich') : tr`Knicken um ${r.axis} massgebend`,
    detail,
  });
  const label = p.timber ? `b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : escapeHtml(p.name);
  const caption = sameAxes ? `${label}${p.timber ? '' : ` · ${t('beide Achsen gleich')}`}` : `${label} · ${tr`<b class="d-sec-red">rot</b>: knickt um ${r.axis}`}`;
  return { top: resultTop(top, table, sketchOf(p, sameAxes ? null : r.axis), caption), steps: columnSteps(r, input, k, exposure, c), part: p.timber ? t('Stütze in Holz (Knicken)') : t('Stütze in Stahl (Knicken)') };
}

// Länge der Stütze bzw. des Hängers aus der Skizze (wie StatiCulator Web): Höhenunterschied zwischen Achse und Lager
function sketchLengthLine(col) {
  const L = underlined(`${fixed(col.L, 2)}${unit('m')}`);
  return res(col.below
    ? tr`L = z_{\\text{Achse}} - z_{${col.name}} = ${fixed(col.top, 2)} - (${fixed(col.foot, 2)}) = ${L}`
    : tr`L = z_{${col.name}} - z_{\\text{Achse}} = ${fixed(col.foot, 2)} - (${fixed(col.top, 2)}) = ${L}`);
}

// Schritte 1 und 2: Last (aus der Skizze mit γ_F oder von Hand, wie in StatiCulator Web) und Knicklänge
function columnIntro(input, k) {
  let html = '';
  let n = 1;
  if (input.fromSupport) {
    // wie StatiCulator Web: Länge aus der Skizze, N_d = γ_F · B_z (unter der Achse) bzw. γ_F · (−B_z) (darüber)
    const col = input.column;
    const force = col.below ? texName(`${col.name}_z`) : `-${texName(`${col.name}_z`)}`;
    const gText = fixed(input.gamma, 2);
    const forceText = (value) => fixed(value, designDigits(ctx.getDecimals ? ctx.getDecimals() : 2));
    let body = sketchLengthLine(col);
    body += res(Math.abs(input.gamma - 1) > 1e-9
      ? `N_d = \\gamma_F \\cdot ${col.below ? force : `(${force})`} = ${gText} \\cdot ${forceText(col.compression)} ${relation(toNum(gText) * toNum(forceText(col.compression)), kn(input.NEd))} ${underlined(`${kn(input.NEd)}${unit('kN')}`)}`
      : `N_d = ${force} = ${underlined(`${kn(input.NEd)}${unit('kN')}`)}`);
    const name = escapeHtml(col.name);
    body += note(`${col.below
      ? tr`Länge und Normalkraft kommen aus der Skizze: Lager ${name} ist der Stützenfuss, die Lagerkraft ${name}<sub>z</sub> ist die Normalkraft der Stütze.`
      : tr`Länge und Normalkraft kommen aus der Skizze: Lager ${name} liegt über der Achse und drückt nach unten, der Stab dazwischen ist gedrückt.`} ${supportGammaText(input.gamma)} ${t('Das Eigengewicht der Stütze ist nicht eingerechnet.')}`);
    html += step(n++, columnLabel(col), t_('aus dem System oben'), body);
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
      start: n, r: r.shared, material: r.material, grade: p.grade, etaW: exposure.factor, exposureText: escapeHtml(t(moisture.text).split(':')[0]),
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
  html += proof(n++, axialProofItems(t_('Knicken'), 'N_d', 'N_{K,Rd}', input.NEd, r.nrd, r.eta), 'Nachweis');
  return html;
}

// Zugstab (Lager mit Auflagerkraft nach unten), gleich wie in StatiCulator Web: Rechnung (shared/column-check.js),
// Schritte (shared/column-steps.js) und Erklärungen (shared/explain.js) gemeinsam; nur der erste Schritt (Stab auf
// dem Lager) ist BeamSmith. Liste wie beim Stützenfinder: passende nach Gewicht, das leichteste oben und gewählt.
function tensionResult(c, input) {
  const s = input.support;
  const Nd = input.NEd;
  const exposure = EXPOSURES.find((e) => e.id === c.exposure) || EXPOSURES[0];
  const filter = filterOf(c);
  const all = tensionCandidates({ library: data.library, filter, Nd, exposureFactor: exposure.factor, onlyFit: false });
  let chosen = c.profile ? all.rows.find((r) => r.profile.key === c.profile) : null;
  const manual = !!chosen;
  const rows = c.onlyFit ? all.rows.filter((r) => r.ok || r === chosen) : all.rows;
  if (!chosen) chosen = all.lightest;
  const gradeText = (p) => ((String(p.grade).trim() || p.timber) ? p.grade : `${c.grade || 'S355'}*`);
  const listRows = rows.map((r) => ({
    key: r.profile.key, label: r.profile.name, chosen: r === chosen, good: r.ok, eta: r.eta, family: r.profile.family, grade: gradeText(r.profile),
    g: r.profile.g, A: effectiveArea(r.profile) / 100, nRd: r.nrd, digits: r.profile.timber ? 1 : 0,
  }));
  const { head: headRow, body } = tensionListParts(listRows, {
    family: new Set(listRows.map((r) => r.family)).size > 1, grade: new Set(listRows.map((r) => r.grade)).size > 1,
    familyHead: c.material === 'timber' ? t('Holzart') : t(WORDS.family), gradeHead: c.material === 'timber' ? t(WORDS.timberGrade) : t(WORDS.grade),
  });
  const table = candidateBox({ head: headRow, body, count: countText(all.rows.filter((r) => r.ok).length, all.rows.length), onlyFit: c.onlyFit, tools: `<span class="d-hint">${tr`N<sub>d</sub> = ${kn(Nd)} kN Zug · kein Knicken · das leichteste passende oben`}</span>` });
  exp = { kind: 'tension', timber: !!(chosen && chosen.profile.timber), support: s.name, gamma: input.gamma };
  // 1 Zugstab auf dem Lager (nur BeamSmith: die Auflagerkraft zeigt nach unten)
  // wie StatiCulator Web: Zuganker unter der Achse (die Auflagerkraft zeigt nach unten) bzw. Hänger über der Achse
  const col = input.column;
  const title = columnLabel(col);
  const force = col.below ? `-${texName(`${s.name}_z`)}` : texName(`${s.name}_z`);
  const gText = fixed(input.gamma, 2);
  const forceText = (value) => fixed(value, designDigits(ctx.getDecimals ? ctx.getDecimals() : 2));
  let load = sketchLengthLine(col);
  load += res(Math.abs(input.gamma - 1) > 1e-9
    ? `N_d = \\gamma_F \\cdot ${col.below ? `(${force})` : force} = ${gText} \\cdot ${forceText(-col.compression)} ${relation(toNum(gText) * toNum(forceText(-col.compression)), kn(Nd))} ${underlined(`${kn(Nd)}${unit('kN')}`)}\\quad (\\text{${t('Zug')}})`
    : `N_d = ${force} = ${underlined(`${kn(Nd)}${unit('kN')}`)}\\quad (\\text{${t('Zug')}})`);
  load += note(`${col.below
    ? tr`Lager ${escapeHtml(s.name)} liegt unter der Achse, die Lagerkraft zeigt aber nach unten: Der Stab hält den Träger nach unten fest (Zuganker) und ist auf Zug beansprucht.`
    : tr`Lager ${escapeHtml(s.name)} liegt über der Achse und die Lagerkraft zeigt nach oben: Der Träger hängt an diesem Stab, er ist auf Zug beansprucht.`} ${t('Ein gezogener Stab knickt nicht – darum gibt es hier keine Knicklänge, sondern den Zugnachweis. Das Eigengewicht des Stabs ist nicht eingerechnet.')}`);
  let html = step(1, title, t_('aus dem System oben'), load);
  let n = 2;
  if (!chosen) {
    const none = !all.rows.length;
    const topHtml = designHead({
      title: none ? t('Kein Profil in der Liste') : t('Kein Profil reicht'),
      eta: NaN, bar: !none, state: 'bad', verdict: none ? t('✕ kein Nachweis') : '',
      detail: none ? t('Kein Profil für diese Filter.') : c.material === 'timber' ? tr`N<sub>d</sub> = ${kn(Nd)} kN Zug – andere Holzart oder Holzklasse wählen.` : tr`N<sub>d</sub> = ${kn(Nd)} kN Zug – andere Kategorie, Profilreihe oder Stahlsorte wählen.`,
    });
    return { top: `${topHtml}${table}`, steps: html, part: t('Zugstab (Zug)') };
  }
  const r = chosen;
  const p = r.profile;
  exp.timber = !!p.timber;
  if (p.timber) {
    const moisture = TIMBER_EXPOSURE[exposure.id] || TIMBER_EXPOSURE[0];
    const out = timberTensionSteps({
      start: n, r: r.shared, material: r.material, grade: p.grade, etaW: exposure.factor,
      exposureText: escapeHtml(t(moisture.text).split(':')[0]), auto: !manual,
    }, step);
    html += out.html;
    n = out.next;
  } else {
    const out = steelTensionSteps({
      start: n, Nd, fy: r.fy, chosen: r.shared, profile: r.section, grade: r.grade,
      hint: manual ? t_('von Hand gewählt') : t_('leichtestes Profil, das reicht'),
      sketch: String(p.family).trim().toUpperCase() === 'ROR' ? sketchOf(p, null) : undefined,
    }, step);
    html += out.html;
    n = out.next;
  }
  html += proof(n++, axialProofItems(t_('Zug'), 'N_d', 'N_{t,Rd}', Nd, r.nrd, r.eta), 'Nachweis');
  const badge = manual ? '' : ` <span class="d-auto">${t('automatisch gewählt')}</span>`;
  const top = designHead({
    title: `${p.timber ? `${escapeHtml(p.grade)} · b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : `${escapeHtml(p.name)} · ${escapeHtml(gradeText(p))}`}${badge}`,
    eta: r.eta,
    state: r.ok ? 'good' : 'bad',
    govern: t('Zug massgebend'),
    detail: `N<sub>t,Rd</sub> = ${kn(r.nrd)} kN · ${tr`N<sub>d</sub> = ${kn(Nd)} kN Zug`} · ${t(title)}`,
  });
  const label = p.timber ? `b/h = ${fixed(p.b, 0)}/${fixed(p.h, 0)} mm` : escapeHtml(p.name);
  return { top: resultTop(top, table, sketchOf(p, null), `${label} · ${t('auf Zug trägt die ganze Fläche')}`), steps: html, part: p.timber ? t('Zugstab in Holz (Zug)') : t('Zugstab in Stahl (Zug)') };
}

// ---------- Ohne Browser (Tests) ----------

// Ergebnis und Lösungsweg der Bemessung als HTML, ohne DOM (die Tests in Node prüfen damit die Form des
// Lösungswegs). tables: { library } wie nach dem Nachladen; model: das System (Lastfaktor, Eigengewicht).
// Der Zustand der Karte bleibt unverändert.
export function renderDesignHtml(design, last, { tables, decimals = 2, explain = false, model = null } = {}) {
  const saved = { ctx, data, explainOn, exp, termsSeen, applyTarget, designLine };
  ctx = { getDesign: () => design, getLast: () => last, getDecimals: () => decimals, getModel: () => model };
  data = tables;
  explainOn = explain;
  termsSeen = new Set();
  exp = null;
  try {
    return designOutput(design, last);
  } finally {
    ({ ctx, data, explainOn, exp, termsSeen, applyTarget, designLine } = saved);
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
  const before = designLine;
  designLine = null;
  updateDesignCard();
  // Biegelinie unter der M-Fläche nachführen (gewähltes Profil mit Grenzwert, sonst E und I der Karte „Träger“)
  if ((before || designLine) && ctx.redrawDeflection) ctx.redrawDeflection();
}

function updateDesignCard() {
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
  // Stütze aus der Skizze: kommt eine dazu oder fällt eine weg, das Formular neu aufbauen; Länge und Auflagerkraft
  // in der Zeile unter der Auswahl immer nachführen (wie StatiCulator Web)
  if (d.tab === 'column' && d.column.source === 'support') {
    if (columnSignature(systemColumns(last)) !== supportSignature) renderDesignForm();
    const info = $('designColumnInfo');
    const html = columnInfo(d.column, last);
    if (info && info.__html !== html) { info.__html = html; info.innerHTML = html; }
  }
  if (!ensureData()) {
    setResult(`<p class="d-empty">${t('Profiltabellen werden geladen …')}</p>`);
    return;
  }
  explainOn = !!(ctx.getExplain && ctx.getExplain());
  termsSeen = new Set();
  exp = null;
  // Ungültige Eingabe (rot): nicht mit einem Ersatzwert weiterrechnen, sondern sagen, was fehlt
  const invalid = $('designForm').querySelector('input.invalid');
  if (invalid) {
    const label = invalid.closest('label') ? invalid.closest('label').querySelector('span').textContent : t('Ein Feld');
    setResult(`<p class="d-empty">${tr`<b class="d-warn">„${escapeHtml(label)}“ ist ungültig</b> (rot markiert). ${escapeHtml(invalid.title && invalid.title !== t('keine gültige Zahl') ? invalid.title : t('Bitte eine gültige Zahl eingeben'))}.`}</p>`);
    setSteps('');
    return;
  }
  // Oben das Ergebnis (Kopf, Profilliste), der Lösungsweg steht unten in der Karte „Lösungsweg“
  const { top, steps, part } = designOutput(d, last);
  const what = part || (d.tab === 'beam' ? t('Träger') : t('Stütze (Knicken)'));
  setResult(top + (steps ? `<p class="d-to-steps"><a href="#designSteps">${t('Lösungsweg der Bemessung unten ↓')}</a></p>` : ''));
  setSteps(steps ? `<h3 class="sol-part">${tr`Bemessung: ${what}`}</h3>${steps}` : '');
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
const RESET_PROFILE = ['material', 'preset', 'category', 'family', 'grade', 'search'];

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
  // Werkstoff gewechselt (wie StatiCulator Web): Filter auf die Standardwerte des Werkstoffs
  if (key === 'material') {
    Object.assign(g, { category: '', search: '' }, value === 'timber'
      ? { family: '', grade: 'GL24h' }
      : { family: group === 'beam' ? 'IPE' : 'HEB', grade: 'S235' });
    if (group === 'beam' && value === 'timber') g.preset = 'beam';
  }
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
  // Einheit des Felds (hinter dem Feld, z. B. mm): „0.16 m“ wird umgerechnet, „16 kN“ in einem mm-Feld gemeldet
  // (BS2-15, wie StatiCulator SC2-13)
  const unitText = element.parentElement && element.parentElement.querySelector('em');
  const unit = unitText ? unitText.textContent.trim() : undefined;
  const value = parseNumber(element.value, unit);
  const range = FIELD_RANGES[path] || [1e-9, 1e6];
  const bad = Number.isNaN(value) || (value !== null && (value < range[0] || value > range[1])) || (value === null && REQUIRED.includes(path));
  element.classList.toggle('invalid', bad);
  let hint = Number.isNaN(value) ? numberIssue(element.value, unit) : '';
  if (bad && !hint) hint = range[0] < 1e-6 ? tr`Bitte eine Zahl grösser als 0 und höchstens ${range[1]} eingeben` : tr`Bitte eine Zahl ab ${range[0]} und höchstens ${range[1]} eingeben`;
  element.title = hint;
  return !bad && Number.isFinite(value) ? value : null;
}

// Grenzen wie sanitizeDesign; leer heisst beim Träger: γ_F = 1.0 bzw. l_A wird berechnet, bei der Stütze: γ_F aus dem
// Auflager 1.0 (Platzhalter, G-R14), γ_F zu N von Hand 1.0, β und β_z aus dem Eulerfall, L_z = L
const FIELD_RANGES = {
  'column.gamma': [1e-9, 10], 'column.N': [1e-9, 1e7], 'column.L': [1e-9, 200],
  'column.gammaN': [0.1, 10], 'column.beta': [0.1, 10], 'column.betaZ': [0.1, 10], 'column.Lz': [0.01, 200],
  'beam.gamma': [0.1, 10], 'beam.lA': [10, 2000], 'beam.flatB': [1, 2000], 'beam.flatH': [1, 2000], 'beam.qSpan': [1e-3, 1e5], 'beam.M': [-1e6, 1e6], 'beam.V': [-1e6, 1e6],
};
const REQUIRED = ['column.L'];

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
  // Tastatur: Profilzeile mit Enter/Leertaste wählen (der Fokus bleibt auf der gewählten Zeile), mit ↑ ↓ Pos1 Ende
  // wechseln (nur eine Zeile im Tab-Lauf, BS2-19; shared/design-form.js rowKeys wie StatiCulator); Tabs mit Pfeil
  // links/rechts wechseln
  card.addEventListener('keydown', (event) => {
    const rowSelector = 'tr[data-profile]';
    const row = event.target.closest(rowSelector);
    if (row && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      row.click();
      const chosen = $('designResult').querySelector('tr[aria-selected="true"]');
      if (chosen) chosen.focus({ preventScroll: true });
      return;
    }
    if (rowKeys(event, rowSelector)) return;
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
      const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      $('designSteps').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    if (event.target.closest('[data-apply]')) {
      applyChosenProfile();
      return;
    }
    // „mit Durchbiegung wählen“: auch nach Durchbiegung wählen, das Profil wieder automatisch (wie StatiCulator Web)
    if (event.target.closest('[data-sls-choose]')) {
      const d = ctx.getDesign();
      d.beam.sls = true;
      d.beam.profile = '';
      d.beam.flatH = null;
      renderDesignForm();
      changed();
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
      // Flachstahl: die Zeile setzt die Höhe h im Formular (wie StatiCulator Web)
      const p = d.tab === 'beam' && data ? beamLibrary(d.beam).find((x) => x.key === row.dataset.profile) : null;
      if (p && isFlat(p)) {
        d.beam.flatH = p.h;
        d.beam.profile = '';
        renderDesignForm();
        changed();
        return;
      }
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

