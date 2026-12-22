// Bemessungskarte: Träger (Biegung, Querkraft, Durchbiegung), Stütze (Knicken) und Hänger (Zug), in Stahl und Holz.
// Die Profiltabelle wird erst beim ersten Gebrauch nachgeladen (data/profiles.js, Querschnittswerte selbst gerechnet).
// Knickwiderstände rechnet die App selbst (bemessung.js mit shared/steel-buckling.js); Seitenangaben der SZS C4/C5
// und der HBT stehen nur zum Nachschlagen an den gerechneten Zeilen.
// Der Lösungsweg hat dieselbe Form wie in BeamSmith Web (shared/steps.js): Schritte 1 … n, am Schluss der Schritt
// „Nachweis“ mit  N_d / N_K,Rd = 850 / 877 = 0.97 < 1.0 ✓; Prozent und Balken nur im Ergebniskopf.
import {
  STEEL_GRADES, STEEL_FAMILIES, EULER_CASES, GAMMA_M1, TIMBER, TIMBER_EXPOSURE,
  steelColumn, familyProfiles, timberColumn, steelBeam, timberBeam, deflection,
  timberBearing, maxSpan, steelTension, timberTension, flatProfiles,
} from './bemessung.js';
import {
  tex, step as baseStep, eq, res, note, given, eqSrc, givenSrc, resSrc, src, why, unit, underlined, checkMark,
  proofLine, proofStep, designHead, percentText, lookupRef, relation,
} from '../shared/steps.js';
import { c4Page, c5Page, hbtPage } from '../shared/sources.js';
// Trägernachweis (Rechnung und Lösungsweg) gemeinsam mit BeamSmith Web
import { DEFLECTION_LIMITS, serviceabilityChecks, governingDeflection, timberHeights, timberBearings } from '../shared/beam-check.js';
import {
  hbtStrength, withSketch, failText, deflectionOnlyText, notCheckedText, deflectionChoice, governingText as governing, deflectionText, deflectionCell,
  actionsStep as sharedActionsStep, steelBeamSteps, timberBeamSteps, ceilMm, designDigits, downFixed,
} from '../shared/beam-steps.js';
// Stützennachweis (Rechnung und Lösungsweg) gemeinsam mit BeamSmith Web
import { columnLengths as sharedLengths, tooSlender, slenderLast } from '../shared/column-check.js';
import {
  manualLoadStep, lengthStep, steelColumnSteps, timberColumnSteps, axialProofItems, steelTensionSteps, timberTensionSteps,
} from '../shared/column-steps.js';
import { renderDeflection } from '../shared/diagrams.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
import { termsBox } from '../shared/design-terms.js';
// Erklärmodus: „Warum?“-Boxen gemeinsam mit BeamSmith Web
import { beamWhy, columnWhy, tensionWhy } from '../shared/explain.js';
import { enhanceSteps } from '../shared/step-list.js';
import { flash } from '../shared/flash.js';
import { fixed, escapeHtml, parseNumber, numberIssue, plain } from '../shared/format.js';
import { timberCharacteristic, GAMMA_M_TIMBER } from '../shared/timber-values.js';
// Formular und Listen gemeinsam mit BeamSmith Web (gleiche Wörter, Bausteine und Spalten)
import {
  inputField, selectField, checkField, segmentedField, materialRow, gradeOptions, exposureOptions, beamSourceRow, limitField,
  spanRow, lengthRows, kcTableField, flatFields, candidateBox, cantileverNote, rowEntry, rowKeys, countText, beamListParts, columnListParts, tensionListParts, lengthHead, WORDS, watchSelectTexts,
} from '../shared/design-form.js';
// Sprache: Texte werden hier übersetzt, wo sie entstehen; Schritt-Titel und -Untertitel, Nachweis-Labels und Texte,
// an denen Logik hängt (Bezeichnung der Stütze, „Höhe automatisch“ …), bleiben deutsch und sind nur markiert (t_) –
// übersetzt erst steps.step() bzw. t() bei der Ausgabe (wie BeamSmith Web)
import { t, t_, tr } from '../shared/i18n.js';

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
        setResult(`<div class="sol-error">${t('Die Profiltabellen konnten nicht geladen werden.')}</div>`);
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
      // Flachstahl, Blech (Profilreihe FL): Breite b, Höhe h in Lastrichtung (leer = automatisch)
      flatB: 100, flatH: null,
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
  // Flachstahl nur beim Träger
  const columnFamilies = STEEL_FAMILIES.filter((f) => !f.beamOnly).map((f) => f.id);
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
    flatB: num(b.flatB, 1, 2000, 100),
    flatH: num(b.flatH, 1, 2000, null),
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
    family: pick(c.family, columnFamilies, 'HEB'),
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
// Widerstand wie kn, aber abgerundet wie in den Schritten (Kopf und Schritt zeigten N_K,Rd 892.8 und 892.7)
const knDown = (value) => downFixed(value, Math.abs(value) >= 100 ? 1 : 2);
// Ausnutzung in Prozent (Profilliste, Ergebniskopf): wie in BeamSmith Web aus shared/steps.js
const pctText = percentText;
// Ergebnis doppelt unterstrichen mit Einheit (TeX)
const uu = (value, u) => underlined(`${value}${unit(u)}`);
// „=“ nur, wenn die gezeigten Zahlen aufgehen, sonst „≈“ (calc aus den gezeigten Texten, wie shared/beam-steps.js)
const rel = (calc, shown) => relation(calc, shown);
const toNum = (text) => Number(text);
// Holzfestigkeiten mit Seitenangabe (hbtStrength, HBT_PLAIN) und Nachweiszeile (proofItem): shared/beam-steps.js

// ---------- Formular ----------

// Stahlsorte mit f_y (shared/design-form.js)
const steelGrades = () => gradeOptions(Object.keys(STEEL_GRADES), (g) => STEEL_GRADES[g]);
// Holzklasse „C24 (Vollholz)“: text deutsch (bemessung.js, nur markiert), angezeigt mit t()
const timberOptions = () => Object.entries(TIMBER).map(([id, m]) => [id, t(m.text)]);
// Profilreihe „RRW (warmgefertigt)“: text deutsch (bemessung.js, nur markiert); IPE, HEB … bleiben. Flachstahl und
// Blech nur beim Träger (beam = true)
const familyOptions = (beam = false) => STEEL_FAMILIES.filter((x) => beam || !x.beamOnly).map((x) => [x.id, t(x.text)]);

function profileOptions(family) {
  const list = data ? familyProfiles(data.profiles, family) : [];
  return [['', t('automatisch: leichtestes, das reicht')], ...list.map((p) => [p.n, `${p.n} (${f(p.g, 1)} kg/m)`])];
}

// als Funktion: übersetzt erst beim Aufbau des Formulars (nach der Wahl der Sprache)
const stepOptions = () => [['auto', t('automatisch (Träger aus BSH 40 mm, sonst 20 mm)')], [10, '10 mm'], [20, '20 mm'], [40, '40 mm']];

// Rundungsschritt: Trägerhöhe aus Brettschichtholz in Lamellen zu 40 mm, sonst 20 mm
function timberStep(choice, material, beam = true) {
  if (choice !== 'auto') return choice;
  return beam && material.glulam ? 40 : 20;
}

function beamForm(d) {
  const b = d.beam;
  const rows = [];
  // wie BeamSmith Web: Werkstoff, Schnittgrössen, Querschnitt, Durchbiegung, grösste Spannweite
  rows.push(materialRow('beam.material', b.material));
  rows.push(beamSourceRow(b));
  if (b.material === 'steel') {
    rows.push(`<div class="d-row">${selectField('beam.family', t(WORDS.family), familyOptions(true), b.family)}${selectField('beam.grade', t(WORDS.grade), steelGrades(), b.grade)}${selectField('beam.plastic', t('Widerstand'), [['true', t('plastisch (Wpl)')], ['false', t('elastisch (Wel)')]], String(b.plastic))}</div>`);
    if (b.family === 'FL') {
      // Flachstahl, Blech: Masse statt Profil (shared/design-form.js), die Höhe wahlweise automatisch
      rows.push(`<div class="d-row">${flatFields(b)}</div>`);
      rows.push(`<div class="d-row">${limitField(b)}${checkField('beam.sls', t('Höhe auch nach Durchbiegung wählen'), b.sls, t('Die Durchbiegung zählt dann auch für die automatische Wahl'))}</div>`);
    } else {
      rows.push(`<div class="d-row">${selectField('beam.profile', t('Profil'), profileOptions(b.family), b.profile)}${limitField(b)}${checkField('beam.sls', t('Profil auch nach Durchbiegung wählen'), b.sls, t('Die Durchbiegung zählt dann auch für die automatische Wahl'))}</div>`);
    }
  } else {
    rows.push(`<div class="d-row">${selectField('beam.timber', t(WORDS.timberGrade), timberOptions(), b.timber)}${selectField('beam.exposure', t(WORDS.exposure), exposureOptions(), b.exposure)}</div>`);
    rows.push(`<div class="d-row">${inputField('beam.b', t('Breite b'), b.b, { unit: 'mm' })}${inputField('beam.h', t('Höhe h'), b.h, { unit: 'mm', placeholder: t('automatisch') })}${selectField('beam.step', t('Höhe aufrunden'), stepOptions(), b.step)}${inputField('beam.lA', t('Auflagerlänge l<sub>A</sub>'), b.lA, { unit: 'mm', placeholder: t('berechnen') })}</div>`);
    rows.push(`<div class="d-row">${limitField(b)}${checkField('beam.sls', t('Höhe auch nach Durchbiegung wählen'), b.sls, t('Die Durchbiegung zählt dann auch für die automatische Wahl'))}</div>`);
  }
  rows.push(spanRow(b));
  return rows.join('');
}

function columnForm(d) {
  const c = d.column;
  const rows = [];
  rows.push(materialRow('column.material', c.material));
  const columns = systemColumns(ctx.getLast());
  const fromSystem = c.source === 'system';
  const systemL = fromSystem && columns.length ? pickColumn(c, columns).L : c.L;
  // Zugstab aus der Skizze (Hänger): keine Knicklänge, kein k_c
  const tension = fromSystem && columns.length > 0 && pickColumn(c, columns).compression < -1e-9;
  const sources = [['system', t('aus der Skizze (Stütze oder Hänger)')], ['direct', t('N und L von Hand')], ['area', t('N aus Flächenlasten, L von Hand')]];
  let sourceFields = '';
  if (fromSystem) {
    sourceFields = (columns.length > 1 ? selectField('column.support', t('an Lager'), [['auto', t('automatisch (Stütze vor Hänger)')], ...['A', 'B'].map((name) => [name, tr`Lager ${name}`])], c.support) : '')
      + inputField('column.gamma', t('Lastbeiwert γ<sub>F</sub>'), c.gamma, { placeholder: '1.0' })
      + '<span id="designColumnInfo" class="d-take"></span>';
  } else if (c.source === 'area') {
    sourceFields = inputField('column.gk', 'g<sub>k</sub>', c.gk, { unit: 'kN/m²' }) + inputField('column.qk', 'q<sub>k</sub>', c.qk, { unit: 'kN/m²' }) + inputField('column.area', t('Einzugsfläche'), c.area, { unit: 'm²' });
  } else {
    sourceFields = `${inputField('column.N', 'N', c.N, { unit: 'kN', placeholder: t('Druck') })}${inputField('column.gamma', t('Lastbeiwert γ<sub>F</sub>'), c.gamma, { placeholder: '1.0' })}<span id="designReactions" class="d-take"></span>`;
  }
  rows.push(`<div class="d-row">${selectField('column.source', t('Normalkraft und Länge'), sources, c.source)}${sourceFields}</div>`);
  // Länge (aus der Skizze oder von Hand), Eulerfall, eigenes β, um z anders gehalten: wie BeamSmith Web
  if (!tension) rows.push(lengthRows(c, { withL: !fromSystem, L: systemL }));
  if (c.material === 'steel') {
    rows.push(`<div class="d-row">${selectField('column.family', t(WORDS.family), familyOptions(), c.family)}${selectField('column.grade', t(WORDS.grade), steelGrades(), c.grade)}${selectField('column.profile', t('Profil'), profileOptions(c.family), c.profile)}</div>`);
  } else {
    rows.push(`<div class="d-row">${selectField('column.timber', t(WORDS.timberGrade), timberOptions(), c.timber)}${selectField('column.exposure', t(WORDS.exposure), exposureOptions(), c.exposure)}${tension ? '' : kcTableField(c)}</div>`);
    const dims = c.shape === 'round'
      ? inputField('column.d', t('Durchmesser d'), c.d, { unit: 'mm', placeholder: t('automatisch') })
      : inputField('column.b', t('Breite b'), c.b, { unit: 'mm', placeholder: t('automatisch') }) + inputField('column.h', t('Höhe h'), c.h, { unit: 'mm', placeholder: t('automatisch') });
    // Hinweis als ganzer Satz je Fall (Rundholz, um z anders gehalten, quadratisch)
    const emptyHint = c.shape === 'round'
      ? t('leer = kleinster passender Querschnitt')
      : c.zOwn ? t('leer = kleinster passender Querschnitt (beide leer: Rechteck mit der kleinsten Fläche)') : t('leer = kleinster passender Querschnitt (beide leer: quadratisch)');
    rows.push(`<div class="d-row">${segmentedField('column.shape', t('Querschnitt'), [['rect', t('Rechteck')], ['round', t('Rundholz')]], c.shape)}${dims}${selectField('column.step', t('aufrunden'), stepOptions(), c.step)}<span class="d-hint">${emptyHint}</span></div>`);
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
  columnSignature = columnsSignature(ctx.getLast());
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
// Die Absätze, die StatiCulator mitgibt (pick, list), kommen schon übersetzt (explain.js übersetzt sie nicht).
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
      ? [t('Ohne eingegebene Höhe sucht die App die kleinste passende Höhe in diesen Schritten.')]
      : [t('Die Tabelle „Profilliste“ oben im Bereich Bemessung zeigt alle Profile der Reihe; ein Klick auf eine Zeile wählt ein anderes.')],
    list: [timber
      ? t('Die Liste „Höhen bei b = …“ oben zeigt dieselben Nachweise je Höhe; ein Klick auf eine Zeile wählt eine andere.')
      : t('Die Profilliste oben zeigt dieselbe Ausnutzung η je Profil; automatisch gewählt wird das leichteste, das reicht.')],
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
      ? t('Ohne eingegebene Masse sucht die App den kleinsten passenden Querschnitt (mit einer Horizontalkraft aus dem System muss auch die Biegung allein reichen); die Liste oben zeigt die Querschnitte daneben.')
      : t('Automatisch nimmt die App das leichteste Profil der Reihe, das den Nachweis erfüllt (mit einer Horizontalkraft aus dem System muss auch die Biegung allein reichen). In der Profilliste oben wählt ein Klick auf eine Zeile ein anderes.')],
  };
}

// title: deutscher Schritt-Titel (wählt die Box)
function explanation(title) {
  if (!explainOn || !exp) return '';
  // (key statt t: t ist die Übersetzung)
  const key = String(title).replace(/<[^>]+>/g, '');
  const x = exp;
  if (key.startsWith('Stütze auf Lager') && x.input && x.input.column) {
    const col = x.input.column;
    return why(t('Warum ist die Lagerkraft die Normalkraft?'), [
      tr`Die Stütze steht auf Lager ${escapeHtml(col.name)}. Was der Träger dort abgibt (${col.name}<sub>z</sub> = ${kn(col.Rz)} kN), läuft durch die Stütze in den Boden. Ohne Last entlang der Stütze ist die Normalkraft über die ganze Höhe gleich.`,
      tr`Die Länge ist der Höhenunterschied zwischen Trägerachse und Stützenfuss: ${f(col.L, 2)} m. Zieht man das Lager in der Skizze tiefer, wird die Stütze länger und knickt leichter.`,
      t('Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.'),
    ]);
  }
  if ((key.startsWith('Hänger an Lager') || key.startsWith('Zugstab an Lager')) && x.input && x.input.column) {
    const col = x.input.column;
    return why(t('Warum Zug – und warum kein Knicken?'), [
      col.below
        ? tr`Lager ${escapeHtml(col.name)} liegt unter der Achse, aber die Lagerkraft zeigt nach unten (${col.name}<sub>z</sub> = ${kn(col.Rz)} kN): Der Stab muss den Träger festhalten, damit er nicht abhebt. Er wird gezogen.`
        : tr`Lager ${escapeHtml(col.name)} liegt über der Achse, und die Lagerkraft zeigt nach oben (${col.name}<sub>z</sub> = ${kn(col.Rz)} kN): Der Träger hängt an diesem Stab wie an einem Seil. Der Stab wird gezogen.`,
      t('Knicken ist ein Ausweichen unter Druck. Ein gezogener Stab wird dagegen gerade gezogen – er kann nicht ausknicken. Darum gibt es keine Knicklänge, und die Länge spielt für die Tragfähigkeit keine Rolle.'),
      t('Nachgewiesen wird nur, dass der Querschnitt die Zugkraft aushält: N<sub>d</sub> ≤ N<sub>t,Rd</sub>. Das Eigengewicht des Stabs ist (wie an der Bauschule üblich) nicht eingerechnet.'),
    ]);
  }
  // Zugstab: gemeinsam mit BeamSmith Web (shared/explain.js)
  if (x.kind === 'steelTension' || x.kind === 'timberTension') {
    return tensionWhy(title, {
      timber: x.kind === 'timberTension',
      list: [x.kind === 'timberTension'
        ? t('Ohne eingegebene Masse sucht die App den kleinsten passenden Querschnitt (mit einer Horizontalkraft aus dem System muss auch die Biegung allein reichen); die Liste oben zeigt die Querschnitte daneben.')
        : t('Automatisch nimmt die App das leichteste Profil der Reihe, das reicht (mit einer Horizontalkraft aus dem System auch für die Biegung allein). In der Profilliste oben wählt ein Klick auf eine Zeile ein anderes.')],
    });
  }
  if (key === 'Bemessungslast' && x.c && x.c.source === 'area') {
    return why(t('Woher kommt N<sub>d</sub>?'), [
      t('Jede Stütze trägt die Lasten ihrer Einzugsfläche: in jeder Richtung bis zur halben Distanz zur nächsten Stütze oder Wand.'),
      t('Ständige Lasten mit γ<sub>G</sub> = 1.35, Nutzlasten mit γ<sub>Q</sub> = 1.5 (SIA 260).'),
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
  const Rx = kn(Math.abs(col.Rx));
  // je als ganzer Satz (Zug bzw. Knicken; reicht bzw. reicht nicht)
  const first = input.tension
    ? tr`${name}<sub>x</sub> = ${Rx} kN wirkt quer zum Stab: am Träger M = ${factor}${name}<sub>x</sub> · L = ${kn(M)} kNm. Zug mit Biegung ist hier nicht nachgewiesen.`
    : tr`${name}<sub>x</sub> = ${Rx} kN wirkt quer zum Stab: am Träger M = ${factor}${name}<sub>x</sub> · L = ${kn(M)} kNm. Knicken mit Biegung ist hier nicht nachgewiesen.`;
  const second = enough
    ? tr`Zum Vergleich reine Biegung: M<sub>Rd</sub> = ${knDown(mRd)} kNm (${how}) – reicht für die Biegung allein.`
    : tr`Zum Vergleich reine Biegung: M<sub>Rd</sub> = ${knDown(mRd)} kNm (${how}) – <b>reicht schon für die Biegung allein nicht</b>.`;
  return {
    M,
    mRd,
    enough,
    mRdTex,
    text: `${first} ${second}`,
  };
}

// Schritt „Biegung aus R_x“ (nur zum Vergleich, ohne Interaktion): Moment am Stabende und reiner Biegewiderstand
function bendingStep(number, input, bending) {
  const col = input.column;
  const gamma = input.gamma || 1;
  const factor = Math.abs(gamma - 1) > 1e-9;
  const [gText, rxText, lText, mText] = [f(gamma, 2), kn(Math.abs(col.Rx)), f(col.L, 2), kn(bending.M)];
  let body = res(`M_d = ${factor ? '\\gamma_F \\cdot ' : ''}${col.name}_x \\cdot L = ${factor ? `${gText} \\cdot ` : ''}${rxText} \\cdot ${lText} ${rel((factor ? toNum(gText) : 1) * toNum(rxText) * toNum(lText), mText)} ${uu(mText, 'kNm')}`);
  body += res(`M_{Rd} = ${bending.mRdTex ? `${bending.mRdTex} = ` : ''}${uu(knDown(bending.mRd), 'kNm')}`);
  body += note(input.tension
    ? tr`${escapeHtml(col.name)}<sub>x</sub> wirkt quer zum Stab und biegt ihn am Stabende. Zug mit Biegung (Interaktion) ist hier nicht nachgewiesen; verglichen wird nur mit der reinen Biegung.`
    : tr`${escapeHtml(col.name)}<sub>x</sub> wirkt quer zum Stab und biegt ihn am Stabende. Knicken mit Biegung (Interaktion) ist hier nicht nachgewiesen; verglichen wird nur mit der reinen Biegung.`);
  return step(number, t_`Biegung aus ${escapeHtml(col.name)}<sub>x</sub>`, t_('nur zum Vergleich'), body);
}

// Nachweiszeilen eines Stabs mit Normalkraft: ohne Horizontalkraft eine Zeile, sonst dazu die Biegung allein
// (shared/column-steps.js, gleich in BeamSmith Web)
const axialProof = axialProofItems;

// Massgebender Nachweis (governing), massgebende Durchbiegung, Querschnittsskizze neben den Formeln (withSketch):
// shared/beam-steps.js und shared/beam-check.js; Bildunterschrift „Knicken um …“: shared/column-steps.js

// Schnittgrössen für den Träger: aus dem System (mit Lastbeiwert) oder von Hand
function beamActions(b, last) {
  if (b.source === 'manual') {
    if (!Number.isFinite(b.M)) return { error: t('Bitte das Bemessungsmoment M<sub>d</sub> eingeben.') };
    // leeres V_d nicht still als 0 nehmen (sonst „Querkraft ✓“ ohne Querkraft, Prüfrunde 12.12., R-B6)
    if (!Number.isFinite(b.V)) return { error: t('Bitte die Querkraft V<sub>d</sub> eingeben (0, wenn es keine gibt).') };
    if (Math.abs(b.M) < 1e-9 && !(Math.abs(b.V || 0) > 1e-9)) return { error: t('M<sub>d</sub> und V<sub>d</sub> sind 0 – es gibt nichts zu bemessen.') };
    const [Md, Vd] = [Math.abs(b.M), Math.abs(b.V || 0)];
    return { Md, Vd, manual: true, N: 0, pairs: [{ x: null, M: Md, V: Vd, manual: true }] };
  }
  const forces = last && last.forces;
  if (!last || !last.result || !last.result.ok) return { error: t('Das System oben ist noch nicht lösbar. Schnittgrössen von Hand eingeben oder das System vervollständigen.') };
  if (!forces || !forces.ok) {
    // Den echten Grund nennen: Lager oder Last ausserhalb des Trägers ist ein Eingabefehler, kein abgestufter Träger.
    // forces.reason kommt aus statik.js (internalForces) schon in der Sprache der App, darum erkannt an forces.outside
    // (nur bei Lager oder Last ausserhalb des Trägers gesetzt)
    const reason = forces && forces.reason ? escapeHtml(forces.reason) : '';
    if (reason && forces.outside) return { error: `<b class="d-warn">${reason}</b> ${t('Danach rechnet die Bemessung mit den Schnittgrössen des Systems.')}` };
    return { error: `${reason ? `${reason} ` : ''}${t('Für die Bemessung M<sub>d</sub> und V<sub>d</sub> von Hand eingeben (Schnittgrössen: „von Hand eingeben“).')}` };
  }
  const mPos = forces.mMax;
  const mNeg = forces.mMin;
  const mGov = Math.abs(mNeg.m) > Math.abs(mPos.m) ? mNeg : mPos;
  const vGov = Math.abs(forces.vMin.v) > Math.abs(forces.vMax.v) ? forces.vMin : forces.vMax;
  // ohne wirksame Last kein „Nachweis erfüllt“ mit 0 %
  if (Math.abs(mGov.m) < 1e-9 && Math.abs(vGov.v) < 1e-9) return { error: t('Das System oben hat keine wirksame Last (M und V sind überall 0) – es gibt nichts zu bemessen. Lasten eingeben oder M<sub>d</sub> und V<sub>d</sub> von Hand.') };
  const gamma = b.gamma || 1;
  const supportsX = last.result.reactions.map((r) => r.x);
  // Querdruck nur, wo das Lager nach oben drückt (abhebende Kräfte drücken nicht auf das Holz)
  const reactions = last.result.reactions.filter((r) => r.Rz > 1e-9).map((r) => ({ name: r.name, Rk: r.Rz, Rd: gamma * r.Rz }));
  return {
    Md: gamma * Math.abs(mGov.m), Vd: gamma * Math.abs(vGov.v), M: mGov.m, xM: mGov.x, V: vGov.v, xV: vGov.x, gamma, forces, supportsX, reactions,
    N: beamAxial(last.result, gamma), pairs: momentShearPairs(forces, gamma),
  };
}

// Normalkraft im Träger aus dem System: Horizontalkräfte und waagrechte Lagerkräfte, von links aufsummiert; grösster
// Betrag mit Lastbeiwert, Zug positiv, 0 ohne. Der Trägernachweis rechnet nur M und V – mit Normalkraft steht der Kopf
// deshalb nicht auf grün (Prüfrunde 12.12.: IPE 180 mit 400 kN Druck zeigte „81 % ✓“)
export function beamAxial(result, gamma = 1) {
  const list = [];
  for (const p of (result.resolved && result.resolved.points) || []) if (Math.abs(p.fx) > 1e-9) list.push({ x: p.x, fx: p.fx });
  for (const r of result.reactions || []) if (Math.abs(r.Rx) > 1e-9) list.push({ x: r.x, fx: r.Rx });
  list.sort((a, b) => a.x - b.x);
  let sum = 0;
  let worst = 0;
  for (let i = 0; i < list.length - 1; i++) {
    sum += list[i].fx;
    if (list[i + 1].x - list[i].x > 1e-9 && Math.abs(sum) > Math.abs(worst) + 1e-9) worst = sum;
  }
  // links vom Schnitt wirkt Σ F_x = worst, am linken Teil also N = −worst (Zug positiv)
  return Math.abs(worst) > 1e-6 ? -gamma * worst : 0;
}

// Querkraft am Ort des grössten und des kleinsten Moments (an einem Sprung die grössere Seite), mit Lastbeiwert: für
// den Hinweis auf die Interaktion von Biegung und Querkraft (V_d > 0.5 · V_Rd an derselben Stelle)
export function momentShearPairs(forces, gamma = 1) {
  return [forces.mMax, forces.mMin].filter((m) => m && Math.abs(m.m) > 1e-9).map((m) => {
    const e = (forces.events || []).find((ev) => Math.abs(ev.x - m.x) < 1e-7);
    const v = e ? Math.max(Math.abs(e.vLeft), Math.abs(e.vRight)) : Math.abs(forces.valueAt ? forces.valueAt(m.x).v : 0);
    return { x: m.x, M: gamma * Math.abs(m.m), V: gamma * v };
  });
}

// Was der Trägernachweis nicht abdeckt, hier aber vorkommt: Normalkraft aus dem System und (Stahl) V_d > 0.5 · V_Rd am
// Ort des Moments. texts: ganze Sätze für den Kopf, short: kurz für „⚠ …“; beide schon übersetzt
export function beamGaps(actions, vRd, steel) {
  const texts = [];
  const short = [];
  if (actions.N) {
    texts.push(actions.N < 0
      ? tr`N<sub>d</sub> = ${kn(-actions.N)} kN Druck im Träger (aus den Horizontalkräften): Knicken mit Biegung ist hier nicht nachgewiesen.`
      : tr`N<sub>d</sub> = ${kn(actions.N)} kN Zug im Träger (aus den Horizontalkräften): Zug mit Biegung ist hier nicht nachgewiesen.`);
    short.push(t('Normalkraft nicht nachgewiesen'));
  }
  const pair = steel && vRd > 0 ? (actions.pairs || []).find((x) => x.M > 1e-9 && x.V > 0.5 * vRd + 1e-9) : null;
  if (pair) {
    texts.push(pair.manual
      ? tr`V<sub>d</sub> = ${kn(pair.V)} kN &gt; 0.5 · V<sub>Rd</sub> = ${kn(0.5 * vRd)} kN: Wirken M<sub>d</sub> und V<sub>d</sub> an derselben Stelle, ist die Interaktion von Biegung und Querkraft hier nicht nachgewiesen.`
      : tr`Am Ort von M<sub>d</sub> (x = ${f(pair.x, 2)} m) ist V<sub>d</sub> = ${kn(pair.V)} kN &gt; 0.5 · V<sub>Rd</sub> = ${kn(0.5 * vRd)} kN: Die Interaktion von Biegung und Querkraft ist hier nicht nachgewiesen.`);
    short.push(t('Interaktion M/V nicht nachgewiesen'));
  }
  return { texts, short };
}

// Text hinter „⚠“ im Kopf: Lücken (beamGaps) und, wenn nur die Durchbiegung fehlt, diese; ohne Lücke wie bisher
// „Tragsicherheit erfüllt, Durchbiegung nicht erfüllt (… %)“
function beamWarn(gaps, slsOnly, sls) {
  if (!gaps.short.length) return slsOnly ? deflectionOnlyText(sls) : '';
  return [...gaps.short, ...(slsOnly ? [tr`Durchbiegung nicht erfüllt (${percentText(sls.eta)} %)`] : [])].join(' · ');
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
  // what deutsch (Logik in shared/beam-check.js, beam-steps.js), nur markiert
  return serviceabilityChecks([{ what: t_('Feld'), length: line.span, max: line.max, maxUp: line.maxUp }], line.cantilevers, limit);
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
  // Flachstahl, Blech: Profile b × h für die Breite b (Höhe von Hand oder die kleinste passende)
  const flat = b.family === 'FL';
  if (flat && !(b.flatB > 0)) return `<p class="d-empty">${t('Bitte die Breite b eingeben.')}</p>`;
  const list = flat ? flatProfiles(b.flatB, b.flatH) : familyProfiles(data.profiles, b.family);
  const evaluate = (profile) => {
    const r = steelBeam({ ...options, profile });
    r.sls = serviceability(actions, 2.1 * profile.Iy, b.limit);
    r.all = r.ok && (!r.sls || r.sls.good);
    return r;
  };
  const results = list.map(evaluate);
  const byHand = flat ? (b.flatH > 0 ? results.find((r) => Math.abs(r.profile.h - b.flatH) < 1e-9) : null) : b.profile ? results.find((r) => r.profile.n === b.profile) : null;
  let chosen = byHand;
  const auto = !chosen;
  if (!chosen) chosen = results.find((r) => (b.sls ? r.all : r.ok)) || null;
  const fy = STEEL_GRADES[b.grade];
  const W = b.plastic ? 'W_{pl,y}' : 'W_{el,y}';
  const wErf = (actions.Md * GAMMA_M1 * 1000) / fy;
  let html = '';
  if (!chosen && flat) {
    // keine Höhe bis 500 mm reicht (bzw. hält die Durchbiegung ein)
    const onlySls = b.sls && results.some((r) => r.ok);
    const detail = onlySls
      ? tr`Für Biegung und Querkraft gäbe es passende Höhen, aber keine hält bei b = ${f(b.flatB, 0)} mm die Durchbiegung (l/${b.limit}) ein. Eine höhere Stahlsorte hilft nicht (gleicher E-Modul): Breite b vergrössern oder die Grenze prüfen.`
      : tr`Keine Höhe bis ${f(list[list.length - 1].h, 0)} mm reicht bei b = ${f(b.flatB, 0)} mm – Breite b vergrössern oder höhere Stahlsorte wählen.`;
    return { top: head(t('Kein Flachstahl reicht'), 2, false, detail), steps: actionsStep(actions, decimals) };
  }
  if (!chosen) {
    // Reicht ein Profil für Biegung und Schub, aber keines für die Durchbiegung, hilft eine höhere Stahlsorte nicht (gleiches E)
    const onlySls = b.sls && results.some((r) => r.ok);
    const detail = onlySls
      ? tr`Für Biegung und Schub gäbe es passende Profile, aber kein ${escapeHtml(b.family)} hält die Durchbiegung (l/${b.limit}) ein. Eine höhere Stahlsorte hilft nicht (gleicher E-Modul): andere Profilreihe wählen oder die Grenze prüfen.`
      : tr`Erforderlich ${tex(`${W} \\ge ${f(wErf, 1)}${unit('cm^3')}`)} – andere Profilreihe oder höhere Stahlsorte wählen.`;
    return { top: head(tr`Kein ${escapeHtml(b.family)} reicht`, 2, false, detail), steps: actionsStep(actions, decimals) };
  }
  const p = chosen.profile;
  // tatsächlich gerechneter Widerstand (Klasse 3 elastisch, auch wenn plastisch gewählt) für die Erklärungen
  exp.plastic = chosen.plastic;
  exp.wBar = !!chosen.wBar;
  const eta = Math.max(chosen.etaM, chosen.etaV || 0, chosen.sls ? chosen.sls.eta : 0, chosen.classEta || 0);
  setBeamLine(actions, 2.1 * p.Iy, chosen.sls, `${p.n} · ${b.grade}`);
  // fails: nur angezeigt (failText), darum gleich übersetzt
  const fails = [];
  if (chosen.etaM > 1 + 1e-9) fails.push(t('Biegung'));
  if (chosen.etaV > 1 + 1e-9) fails.push(t('Querkraft'));
  if (chosen.class4) fails.push(t('Querschnittsklasse 4 (W<sub>eff</sub> nötig, hier nicht nachgewiesen)'));
  const better = chosen.sls && !chosen.sls.good ? results.slice(results.indexOf(chosen) + 1).find((x) => x.all) : null;
  if (chosen.sls && !chosen.sls.good) fails.push(better ? tr`Durchbiegung – mit Durchbiegung reicht ${escapeHtml(better.profile.n)}` : t('Durchbiegung'));
  const wGov = governingDeflection(chosen.sls);
  exp.deflection = wGov;
  // Nur die Durchbiegung fehlt: Tragsicherheit erfüllt – orange statt rot, mit Knopf „mit Durchbiegung wählen“
  // (gleich wie BeamSmith Web, shared/beam-steps.js). Namen deutsch (governingText übersetzt), nur markiert
  const slsOnly = !chosen.all && fails.length === 1 && !!chosen.sls && !chosen.sls.good;
  const strength = [[t_('Biegung'), chosen.etaM], [t_('Querkraft'), chosen.etaV], [t_('Querschnittsklasse'), chosen.classEta]];
  if (chosen.tooThick) fails.push(t('Dicke über 80 mm (f<sub>y</sub> nicht geregelt)'));
  // Flachstahl hochkant (h > b): seitliches Ausweichen (Kippen) ist hier nicht untersucht
  const cautions = flat && p.h > p.b + 1e-9 ? `<br><span class="d-caution">${tr`hochkant (h/b = ${f(p.h / p.b, 1)}): Kippen ist hier nicht untersucht – seitlich halten oder Breite erhöhen`}</span>` : '';
  const mRdText = chosen.mRd < 1 ? downFixed(chosen.mRd, 3) : downFixed(chosen.mRd, 1);
  // Lücken des Nachweises (Normalkraft, Interaktion M/V) gelb im Kopf, nie grün (Prüfrunde 12.12., R-B1/R-B2)
  const gaps = beamGaps(actions, chosen.vRd, true);
  const gapHtml = gaps.texts.map((text) => `<br><span class="d-caution">${text}</span>`).join('');
  // Zahl, Balken und „… massgebend“ wie die Spalte η der Profilliste, auch wenn nur die Durchbiegung fehlt (U4)
  const top = head(`${escapeHtml(p.n)} · ${b.grade}${auto ? ` <span class="d-auto">${flat ? t('Höhe automatisch') : t('automatisch gewählt')}</span>` : ''}`,
    eta, chosen.all || slsOnly,
    `M<sub>Rd</sub> = ${mRdText} kNm · V<sub>Rd</sub> = ${chosen.vRd ? downFixed(chosen.vRd, 0) : '–'} kN${wGov ? ` · ${deflectionText(wGov)}` : ''}${cautions}${gapHtml}${cautions ? '' : `<br>${notCheckedText()}`}${slsOnly ? deflectionChoice(better ? better.profile.n : '') : failText(fails)}`,
    { warn: beamWarn(gaps, slsOnly, chosen.sls), govern: governing([...strength.slice(0, 2), [t_('Durchbiegung'), chosen.sls ? chosen.sls.eta : null], strength[2]]) });
  // Untertitel „Gewählt“ (übersetzt erst steps.step())
  const autoHint = flat
    ? (b.sls ? t_('kleinste Höhe, die auch die Durchbiegung einhält') : t_('kleinste Höhe, die reicht'))
    : (b.sls ? t_('leichtestes Profil, das auch die Durchbiegung einhält') : t_('leichtestes Profil, das reicht'));
  html += steelBeamSteps({
    actions, decimals, profile: p, chosen, grade: b.grade, fy, plastic: b.plastic, limit: b.limit, qSpan: b.qSpan,
    hint: auto ? autoHint : t_('von Hand gewählt'),
  }, beamHooks());
  return { top: resultTop(top, candidateTable(flat ? flatWindow(results, chosen) : results, chosen, 'beam', flat ? { flat: true } : {}), steelSectionSvg(p), `${escapeHtml(p.n)} · h = ${f(p.h, 0)}, b = ${f(p.b, 0)} mm`), steps: html };
}

// Ergebnis oben: links Kopf und Profilreihe, rechts gross die Querschnittsskizze (schmal: darunter)
function resultTop(headHtml, tableHtml, sketchSvg, caption) {
  return `<div class="d-top"><div class="d-top-main">${headHtml}${tableHtml}</div><figure class="d-top-sec">${sketchSvg}<figcaption>${caption}</figcaption></figure></div>`;
}

// „nur passende zeigen“ in der Profilreihe, gemerkt im Browser
const ONLY_FIT_KEY = 'staticulator-only-fit';
let onlyFit = (() => {
  // wie BeamSmith Web standardmässig an; „0“ = ausgeschaltet
  try { return localStorage.getItem(ONLY_FIT_KEY) !== '0'; } catch (error) { return true; }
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

// extra.fits / extra.eta: bei Stütze und Zugstab mit Horizontalkraft zählt auch die Biegung (wie die automatische Wahl).
// Spalten gemeinsam mit BeamSmith Web (shared/design-form.js): Profil · ✓ · η vorne, dann die Werte der Reihe.
function candidateTable(results, chosen, kind, extra = {}) {
  const fits = extra.fits || ((r) => (kind === 'beam' ? r.all : r.ok));
  const etaOf = extra.eta || ((r) => r.eta);
  const count = results.filter(fits).length;
  // Flachstahl: Zeile = Höhe h (ein Klick setzt das Feld „Höhe h“)
  const base = (r) => ({ key: extra.flat ? r.profile.h : r.profile.n, label: r.profile.n, chosen: r === chosen, good: fits(r), g: r.profile.g });
  let parts;
  if (kind === 'beam') {
    parts = beamListParts(results.map((r) => ({
      ...base(r), eta: Math.max(r.etaM, r.etaV || 0, r.sls ? r.sls.eta : 0, r.classEta || 0),
      W: r.W, mRd: r.mRd, etaM: r.etaM, etaV: r.etaV, sls: r.sls,
    })), { axis: 'y', deflection: results.some((r) => r.sls), attr: extra.flat ? 'data-flat' : undefined, nameHead: extra.flat ? 'b/h [mm]' : undefined });
  } else if (kind === 'tension') {
    parts = tensionListParts(results.map((r) => ({ ...base(r), eta: etaOf(r), A: r.profile.A, nRd: r.nRd })));
  } else {
    parts = columnListParts(results.map((r) => ({
      ...base(r), eta: etaOf(r), A: r.profile.A, nY: r.y.nRd, nZ: r.z.nRd,
      gov: Math.abs(r.y.nRd - r.z.nRd) < 1e-9 ? null : r.governing.axis, eff: r.cls === 4,
    })));
  }
  const note = kind === 'beam' ? cantileverNote(results.map((r) => r.sls)) : '';
  const title = extra.flat && results.length ? tr`Höhen bei b = ${f(results[0].profile.b, 0)} mm (Zeile anklicken = diese Höhe nehmen)` : undefined;
  return candidateBox({ title, head: parts.head, body: parts.body, count: countText(count, results.length), onlyFit, note });
}

// Flachstahl: von den Höhen nur die um die kleinste passende und die gewählte (vier darunter, fünf darüber, wie die
// Höhenliste beim Holz)
function flatWindow(results, chosen) {
  const first = results.findIndex((r) => r.all);
  const at = results.indexOf(chosen);
  const marks = [first, at].filter((i) => i >= 0);
  if (!marks.length) return results;
  return results.slice(Math.max(0, Math.min(...marks) - 4), Math.max(...marks) + 6);
}

// Holz hat keine Profilreihe: stattdessen eine Liste der Masse in den Rundungsschritten der automatischen
// Wahl, vom kleinsten passenden Mass aus ein paar Schritte darunter und darüber, das gewählte markiert.
// rows: [{ value, label, good, cells }]; pick: Pfad der Eingabe, die ein Klick auf die Zeile setzt
function sizeTable(summary, head, rows, current, pick, note = '') {
  // Kopf: ✓ gleich nach dem Mass (wie die Profilliste, shared/design-form.js)
  const headRow = head.replace('<th class="c"></th></tr>', '</tr>').replace(/^<tr><th>([^<]*)<\/th>/, `<tr><th class="col-name">$1</th><th class="c" title="${t('✓: alle Nachweise erfüllt')}"></th>`);
  const entry = rowEntry(rows.map((row) => ({ chosen: Math.abs(row.value - current) < 1e-9, good: row.good })));
  const body = rows.map((row, index) => {
    const chosen = Math.abs(row.value - current) < 1e-9;
    const cls = [chosen ? 'chosen' : '', row.good ? '' : 'fail'].filter(Boolean).join(' ');
    return `<tr data-pick="${pick}" data-value="${row.value}" class="${cls}" tabindex="${index === entry ? 0 : -1}" aria-selected="${chosen}"><td class="col-name">${row.label}</td><td class="c ${row.good ? 'yes' : 'no'}">${row.good ? '✓' : '✕'}</td>${row.cells}</tr>`;
  }).join('');
  // summary schon übersetzt
  return candidateBox({ title: tr`${summary} (Zeile anklicken = dieses Mass nehmen)`, head: headRow, body, count: countText(rows.filter((row) => row.good).length, rows.length), onlyFit, note });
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
  const summary = { d: t('Durchmesser'), square: t('Quadratische Querschnitte'), h: tr`Höhen bei b = ${f(chosen.bw, 0)} mm`, b: tr`Breiten bei h = ${f(chosen.hw, 0)} mm` }[mode];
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
  if (!(b.b > 0)) return `<p class="d-empty">${t('Bitte die Breite b eingeben.')}</p>`;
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
  // fails: nur angezeigt (failText), darum gleich übersetzt
  const fails = [];
  if (r.etaM > 1 + 1e-9) fails.push(t('Biegung'));
  if (r.etaV > 1 + 1e-9) fails.push(t('Schub'));
  if (!bearingsOk) fails.push(tr`Querdruck (l<sub>A</sub> ≥ ${ceilMm(lAerfMax)} mm nötig)`);
  if (r.sls && !r.sls.good) fails.push(t('Durchbiegung'));
  const slender = h / b.b;
  const cautions = [];
  if (bearings.length && !lAGiven) cautions.push(tr`Auflagerlänge l<sub>A</sub> ≥ ${ceilMm(lAerfMax)} mm (Querdruck)`);
  if (slender > 6) cautions.push(tr`sehr schlank (h/b = ${f(slender, 1)}): Breite erhöhen – Kippen ist hier nicht untersucht`);
  const wGov = governingDeflection(r.sls);
  exp.deflection = wGov;
  // Nur die Durchbiegung fehlt: orange, bei automatischer Höhe mit Knopf „mit Durchbiegung wählen“ (wie beim Stahl).
  // Namen deutsch (governingText übersetzt), nur markiert
  const slsOnly = !good && fails.length === 1 && !!r.sls && !r.sls.good;
  const strength = [[t_('Biegung'), r.etaM], [t_('Schub'), r.etaV], [t_('Querdruck'), bearingEta]];
  // Normalkraft aus dem System gelb im Kopf, nie grün (R-B1); Zahl und Balken wie die Spalte η der Höhenliste (U4)
  const gaps = beamGaps(actions, r.vRd, false);
  // was nicht nachgewiesen ist (Kippen nennt bei h/b > 6 schon der Hinweis „sehr schlank“), in jeder Stufe sichtbar (R-A6)
  const scope = slender > 6 ? (r.sls ? t('Nicht nachgewiesen: Kriechen (Durchbiegung ohne Kriechen).') : '') : notCheckedText(true, !!r.sls);
  const gapHtml = gaps.texts.map((text) => `<br><span class="d-caution">${text}</span>`).join('');
  const top = head(`${material.text.split(' ')[0]} · b/h = ${f(b.b, 0)}/${f(h, 0)} mm${auto ? ` <span class="d-auto">${t('Höhe automatisch')}</span>` : ''}`,
    eta, good || slsOnly,
    `M<sub>Rd</sub> = ${downFixed(r.mRd, 1)} kNm · V<sub>Rd</sub> = ${downFixed(r.vRd, 1)} kN${wGov ? ` · ${deflectionText(wGov)}` : ''}${cautions.length ? `<br><span class="d-caution">${cautions.join(' · ')}</span>` : ''}${gapHtml}${scope ? `<br>${scope}` : ''}${slsOnly && auto ? deflectionChoice() : failText(fails)}`,
    { warn: beamWarn(gaps, slsOnly, r.sls), govern: governing([...strength.slice(0, 2), [t_('Durchbiegung'), r.sls ? r.sls.eta : null], strength[2]]) });
  // Hinweis unter der Höhe: je Teil ein ganzer Satz (Brettschichtholz, wegen der Durchbiegung erhöht)
  const noDemand = Math.max(hM, hV) < 1e-9;
  let rounded;
  if (material.glulam) rounded = bySls ? tr`Aufgerundet auf ein Vielfaches von ${stepMm} mm (Brettschichtholz: Lamellen zu 40 mm); wegen der Durchbiegung erhöht.` : tr`Aufgerundet auf ein Vielfaches von ${stepMm} mm (Brettschichtholz: Lamellen zu 40 mm).`;
  else rounded = bySls ? tr`Aufgerundet auf ein Vielfaches von ${stepMm} mm; wegen der Durchbiegung erhöht.` : tr`Aufgerundet auf ein Vielfaches von ${stepMm} mm.`;
  const heightNote = auto
    ? `${rounded} ${noDemand || bySls ? '' : hV > hM ? t('Die Höhe bestimmt hier der Schub (h<sub>V</sub> &gt; h<sub>M</sub>).') : t('Die Höhe bestimmt hier die Biegung (h<sub>M</sub> &gt; h<sub>V</sub>).')}${noDemand ? '' : ` ${t('Nach dem Aufrunden kann ein anderer Nachweis knapper sein – massgebend ist, was oben im Ergebnis steht.')}`}`
    : tr`Die Höhe h = ${f(h, 0)} mm ist von Hand eingegeben.`;
  const html = timberBeamSteps({
    actions, decimals, material, grade: b.timber, etaW,
    // „Feuchteklasse 1“: Teil vor dem ersten Doppelpunkt (auch englisch so gebaut)
    exposureText: escapeHtml(t(TIMBER_EXPOSURE.find((e) => e.id === b.exposure).text).split(':')[0]),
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
      sls,
      cells: `<td class="num">${pctText(Math.max(x.etaM, x.etaV, sls ? sls.eta : 0))} %</td><td class="num">${downFixed(x.mRd, 1)}</td><td class="num">${downFixed(x.vRd, 1)}</td><td class="num col-opt">${pctText(x.etaM)} %</td><td class="num col-opt">${pctText(x.etaV)} %</td><td class="num">${deflectionCell(sls)}</td>`,
    };
  });
  const list = sizeTable(tr`Höhen bei b = ${f(b.b, 0)} mm`,
    `<tr><th>b/h [mm]</th><th class="num" title="${t('massgebende Ausnutzung')}">η</th><th class="num">M<sub>Rd</sub> [kNm]</th><th class="num">V<sub>Rd</sub> [kN]</th><th class="num col-opt">η<sub>M</sub></th><th class="num col-opt">η<sub>V</sub></th><th class="num" title="${t('massgebende Durchbiegung, K = am Kragarm')}">w [mm]</th><th class="c"></th></tr>`,
    rows, h, 'beam.h', cantileverNote(rows.map((row) => row.sls)));
  return { top: resultTop(top, list, timberSectionSvg({ shape: 'rect', b: b.b, h }), `b/h = ${f(b.b, 0)}/${f(h, 0)} mm`), steps: html };
}

// ---------- Stütze ----------

// Stützen im System: Lager, die nicht auf der Trägerachse liegen. Unter der Achse ist es ein
// Stützenfuss (Druck bei Lagerkraft nach oben), über der Achse ein Hänger (Zug).
export function systemColumns(last) {
  if (!last || !last.result || !last.result.ok) return [];
  return last.result.reactions
    .filter((r) => Number.isFinite(r.axisZ) && Number.isFinite(r.z) && Math.abs(r.axisZ - r.z) > 1e-6)
    .map((r) => {
      const below = r.z < r.axisZ;
      // hMissing: Festlager, dem die Rechnung bei zwei Festlagern keine waagrechte Kraft gibt (Name des Lagers mit H)
      const hIn = last.result.hAssumedIn;
      const hMissing = r.type === 'fest' && hIn && hIn !== r.name ? hIn : null;
      return { name: r.name, L: Math.abs(r.axisZ - r.z), below, top: r.axisZ, foot: r.z, Rz: r.Rz, Rx: r.Rx, compression: below ? r.Rz : -r.Rz, hMissing };
    });
}

// Welche Stäbe das System hat und ob sie gedrückt oder gezogen sind: Ändert sich das, baut updateDesign das Formular
// neu auf (andere Felder für Zug und Druck). renderDesignForm merkt sich denselben Schlüssel – früher fehlte dort
// Zug/Druck, dann wurde das Formular bei jedem Tastendruck neu aufgebaut und getippte Werte gingen verloren
// (Prüfrunde 12.12., Abnahme AR-1: „1.5“ als γF endete als leeres Feld, gerechnet mit γF = 1).
export function columnsSignature(last) {
  return systemColumns(last).map((x) => `${x.name}${x.below ? 'u' : 'o'}${x.compression < -1e-9 ? 'z' : 'd'}`).join(',');
}

// Zwei Festlager mit waagrechter Last: die Stütze am Lager ohne H ist nur unter dieser Annahme nachgewiesen (gelber
// Kopf statt grün; Abnahme AR-2 – im biegesteifen Rahmen bekäme auch sie Horizontalkraft und Biegung)
export function hMissingText(col) {
  return col && col.hMissing ? tr`H-Anteil nicht erfasst (Annahme: H ganz in Lager ${escapeHtml(col.hMissing)})` : '';
}

// Bezeichnung der Stütze im Lösungsweg. Deutsch (Schritt-Titel, die Erklärungen erkennen den Stab daran), angezeigt
// ausserhalb von step() mit t(columnLabel(…)) (wie BeamSmith Web)
function columnLabel(col) {
  const name = escapeHtml(col.name);
  if (col.compression < -1e-9) return col.below ? t_`Zugstab an Lager ${name}` : t_`Hänger an Lager ${name}`;
  return col.below ? t_`Stütze auf Lager ${name}` : t_`Druckstab an Lager ${name}`;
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
    if (!last || !last.result || !last.result.ok) return { error: t('Das System oben ist noch nicht lösbar. System vervollständigen oder „N und L von Hand“ wählen.') };
    const columns = systemColumns(last);
    const col = pickColumn(c, columns);
    if (!col) {
      return { error: t('Im System oben liegen beide Lager auf der Trägerachse – es gibt keine Stütze. Ein Lager in der Skizze nach unten ziehen (Stützenfuss): Dann kommen Länge und Normalkraft von dort. Oder „N und L von Hand“ wählen.') };
    }
    if (Math.abs(col.compression) <= 1e-9) {
      return { error: tr`Lager ${escapeHtml(col.name)} nimmt keine senkrechte Kraft auf (${escapeHtml(col.name)}<sub>z</sub> = 0): Der Stab ist ohne Normalkraft.` };
    }
    const name = col.name;
    const lengthLine = res(col.below
      ? tr`L = z_{\\text{Achse}} - z_{${name}} = ${f(col.top, 2)} - (${f(col.foot, 2)}) = ${uu(f(col.L, 2), 'm')}`
      : tr`L = z_{${name}} - z_{\\text{Achse}} = ${f(col.foot, 2)} - (${f(col.top, 2)}) = ${uu(f(col.L, 2), 'm')}`);
    // Schritt-Untertitel deutsch (übersetzt erst steps.step())
    const hint = t_('aus dem System oben');
    const factorText = factor ? 'γ<sub>F</sub> · ' : '';
    // γ_F · Lagerkraft: die Kraft mit mindestens 2 Dezimalen (wie die Schnittgrössen der Bemessung), „≈“ wenn nötig
    const gText = f(gamma, 2);
    const forceText = (value) => f(value, designDigits(decimals));
    if (col.compression < 0) {
      // Zug: Hänger über der Achse (Lagerkraft nach oben) oder Stab unter der Achse, der den Träger nach unten hält
      const Nt = gamma * -col.compression;
      const force = col.below ? `-${name}_z` : `${name}_z`;
      let body = lengthLine + res(factor
        ? `N_d = \\gamma_F \\cdot ${col.below ? `(${force})` : force} = ${gText} \\cdot ${forceText(-col.compression)} ${rel(toNum(gText) * toNum(forceText(-col.compression)), kn(Nt))} ${uu(kn(Nt), 'kN')}\\quad (\\text{${t('Zug')}})`
        : `N_d = ${force} = ${uu(f(Nt, decimals), 'kN')}\\quad (\\text{${t('Zug')}})`);
      let text = col.below
        ? tr`Lager ${escapeHtml(name)} liegt unter der Achse, die Lagerkraft zeigt aber nach unten: Der Stab hält den Träger nach unten fest (Zuganker) und ist auf Zug beansprucht.`
        : tr`Lager ${escapeHtml(name)} liegt über der Achse und die Lagerkraft zeigt nach oben: Der Träger hängt an diesem Stab, er ist auf Zug beansprucht.`;
      text += ` ${t('Ein gezogener Stab knickt nicht – darum gibt es hier keine Knicklänge, sondern den Zugnachweis.')}`;
      if (Math.abs(col.Rx) > 1e-6) {
        text += ` ${tr`<b class="d-warn">${name}<sub>x</sub> = ${kn(Math.abs(col.Rx))} kN</b> wirkt quer zum Stab und erzeugt am Träger ein Biegemoment von ${factorText}${name}<sub>x</sub> · L = ${kn(gamma * Math.abs(col.Rx) * col.L)} kNm – Zug mit Biegung ist hier nicht nachgewiesen.`}`;
      }
      if (!factor) text += ` ${t('Lastbeiwert γ<sub>F</sub> = 1: Die Lasten im System sind Bemessungswerte.')}`;
      body += note(text);
      return { L: col.L, Nd: Nt, gamma, tension: true, column: col, step: { title: columnLabel(col), hint, body } };
    }
    const Nd = gamma * col.compression;
    // Stütze unter der Achse: Druck bei Lagerkraft nach oben. Stab über der Achse: Druck, wenn das Lager nach unten drückt.
    const force = col.below ? `${name}_z` : `-${name}_z`;
    let body = lengthLine + res(factor
      ? `N_d = \\gamma_F \\cdot ${col.below ? force : `(${force})`} = ${gText} \\cdot ${forceText(col.compression)} ${rel(toNum(gText) * toNum(forceText(col.compression)), kn(Nd))} ${uu(kn(Nd), 'kN')}`
      : `N_d = ${force} = ${uu(f(Nd, decimals), 'kN')}`);
    let text = col.below
      ? tr`Länge und Normalkraft kommen aus der Skizze: Lager ${escapeHtml(name)} ist der Stützenfuss, die Lagerkraft ${name}<sub>z</sub> ist die Normalkraft der Stütze.`
      : tr`Länge und Normalkraft kommen aus der Skizze: Lager ${escapeHtml(name)} liegt über der Achse und drückt nach unten, der Stab dazwischen ist gedrückt.`;
    if (Math.abs(col.Rx) > 1e-6) {
      text += ` ${tr`<b class="d-warn">${name}<sub>x</sub> = ${kn(Math.abs(col.Rx))} kN</b> wirkt quer zur Stütze und erzeugt am Träger ein Biegemoment von ${factorText}${name}<sub>x</sub> · L = ${kn(gamma * Math.abs(col.Rx) * col.L)} kNm – Knicken mit Biegung ist hier nicht nachgewiesen.`}`;
    }
    if (!factor) text += ` ${t('Lastbeiwert γ<sub>F</sub> = 1: Die Lasten im System sind Bemessungswerte.')}`;
    body += note(text);
    return { L: col.L, Nd, gamma, column: col, step: { title: columnLabel(col), hint, body } };
  }
  if (!(c.L > 0)) return { error: t('Bitte die Stützenlänge L eingeben.') };
  if (c.source === 'area') {
    const hasLoad = Number.isFinite(c.gk) || Number.isFinite(c.qk);
    if (!(c.area > 0) || !hasLoad) return { error: t('Bitte g<sub>k</sub>, q<sub>k</sub> (kN/m²) und die Einzugsfläche (m²) eingeben.') };
    const g = c.gk || 0;
    const q = c.qk || 0;
    const qd = 1.35 * g + 1.5 * q;
    const Nd = qd * c.area;
    return {
      L: c.L,
      Nd,
      step: {
        // Titel und Untertitel deutsch (explanation erkennt den Schritt daran), übersetzt erst steps.step()
        title: t_('Bemessungslast'),
        hint: t_('aus Flächenlasten'),
        body: res(`N_d = (1.35 \\cdot g_k + 1.5 \\cdot q_k) \\cdot A_E = (1.35 \\cdot ${f(g, 2)} + 1.5 \\cdot ${f(q, 2)}) \\cdot ${f(c.area, 2)} ${rel(1.35 * toNum(f(g, 2)) + 1.5 * toNum(f(q, 2)), f(qd, 3))} ${f(qd, 3)} \\cdot ${f(c.area, 2)} ${rel(toNum(f(qd, 3)) * toNum(f(c.area, 2)), kn(Nd))} ${uu(kn(Nd), 'kN')}`)
          + note(t('A<sub>E</sub> = Einzugsfläche der Stütze. Das Eigengewicht der Stütze ist nicht eingerechnet.')),
      },
    };
  }
  if (!(c.N > 0)) return { error: t('Bitte die Normalkraft N (Druck, kN) eingeben – oder eine Lagerkraft aus dem System übernehmen.') };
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
    const how = `${escapeHtml(profile.n)}, ${wText} · f<sub>y</sub> / γ<sub>M1</sub>`;
    // kNcm aus dem gezeigten W und f_y (eine Stelle), damit die Zeile mit den gezeigten Zahlen aufgeht (wie beam-steps.js)
    const [wShown, fyShown] = [f(r.W, 1), f(fy / 10, 1)];
    const bending = columnBending(input, r.mRd, r.cls ? tr`${how}, Querschnittsklasse ${r.cls}` : how,
      `\\dfrac{${W} \\cdot f_y}{\\gamma_{M1}} = \\dfrac{${wShown} \\cdot ${fyShown}}{${GAMMA_M1}} = ${f((Number(wShown) * Number(fyShown)) / GAMMA_M1, 0)}\\,\\text{kNcm}`);
    if (bending && r.class4) {
      bending.enough = false;
      bending.text += ` ${t('Querschnittsklasse 4 bei Biegung: W<sub>eff</sub> rechnet die App nicht.')}`;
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
  // Überschrift „Bemessung: …“ (nur angezeigt)
  const part = col.below ? t('Zugstab in Stahl (Zug)') : t('Hänger in Stahl (Zug)');
  let n = 1;
  let html = step(n++, input.step.title, input.step.hint, input.step.body);
  if (!chosen) {
    // 2 Erforderliche Querschnittsfläche (shared/column-steps.js, gleich in BeamSmith Web)
    html += steelTensionSteps({ start: n, Nd, fy, chosen: null, grade: c.grade }, step).html;
    return { top: head(tr`Kein ${escapeHtml(c.family)} reicht`, 2, false, tr`N<sub>d</sub> = ${kn(Nd)} kN Zug, A<sub>erf</sub> = ${f(aErf, 2)} cm² – andere Profilreihe oder höhere Stahlsorte wählen.`), steps: html, part };
  }
  const p = chosen.profile;
  const bending = bendingOf(p);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  const top = head(`${escapeHtml(p.n)} · ${c.grade}${auto ? ` <span class="d-auto">${t('automatisch gewählt')}</span>` : ''}`, Math.max(chosen.eta, bendEta), chosen.ok && (!bending || bending.enough),
    `N<sub>t,Rd</sub> = ${knDown(chosen.nRd)} kN · ${tr`N<sub>d</sub> = ${kn(Nd)} kN Zug`} · ${t(columnLabel(col))}, L = ${f(input.L, 2)} m${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}`,
    { warn: [bending ? t('Nur Zug geprüft') : '', hMissingText(col)].filter(Boolean).join(' · '), govern: bendEta > chosen.eta ? tr`Biegung aus ${escapeHtml(col.name)}<sub>x</sub> massgebend` : t('Zug massgebend') });
  // Hat die Biegung aus der Horizontalkraft das Profil bestimmt (leichtere reichen nur auf Zug)?
  const byBending = auto && results.find((r) => r.ok) !== chosen;
  // Untertitel „Gewählt“ (übersetzt erst steps.step())
  const chosenHint = !auto ? t_('von Hand gewählt') : byBending ? t_`leichtestes Profil, das auch die Biegung aus ${escapeHtml(col.name)}<sub>x</sub> aufnimmt` : t_('leichtestes Profil, das reicht');
  // 2 Erforderliche Querschnittsfläche · 3 Gewählt (shared/column-steps.js, gleich in BeamSmith Web)
  const out = steelTensionSteps({ start: n, Nd, fy, chosen, profile: p, grade: c.grade, hint: chosenHint }, step);
  html += out.html;
  n = out.next;
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof(t_('Zug'), 'N_d', 'N_{t,Rd}', Nd, chosen.nRd, chosen.eta, bending));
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
    return `<td class="num">${pctText(Math.max(x.eta, bend ? bend.M / bend.mRd : 0))} %</td><td class="num">${f(x.section.A / 100, 1)}</td><td class="num">${downFixed(x.nRd, 0)}</td>`;
  }, `<tr><th>{label}</th><th class="num" title="${t('massgebende Ausnutzung')}">η</th><th class="num">A [cm²]</th><th class="num">N<sub>t,Rd</sub> [kN]</th><th class="c"></th></tr>`);
  // Überschrift „Bemessung: …“ (nur angezeigt)
  const part = col.below ? t('Zugstab in Holz (Zug)') : t('Hänger in Holz (Zug)');
  // auto deutsch (searchTimberSection, Vergleich), angezeigt mit t()
  const top = head(`${material.text.split(' ')[0]} · ${name}${auto ? ` <span class="d-auto">${t(auto)}</span>` : ''}`, Math.max(r.eta, bendEta), r.ok && (!bending || bending.enough),
    `N<sub>t,Rd</sub> = ${knDown(r.nRd)} kN · ${tr`N<sub>d</sub> = ${kn(Nd)} kN Zug`} · ${t(columnLabel(col))}, L = ${f(input.L, 2)} m${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}`
    + (auto && !r.ok ? failText([t('auch der grösste gesuchte Querschnitt reicht nicht – Last oder Holzklasse prüfen')]) : ''),
    { warn: [bending ? t('Nur Zug geprüft') : '', hMissingText(col)].filter(Boolean).join(' · '), govern: bendEta > r.eta ? tr`Biegung aus ${escapeHtml(col.name)}<sub>x</sub> massgebend` : t('Zug massgebend') });
  // „Feuchteklasse 1“: Teil vor dem ersten Doppelpunkt (auch englisch so gebaut)
  const exposureText = escapeHtml(t(TIMBER_EXPOSURE.find((e) => e.id === c.exposure).text).split(':')[0]);
  let n = 1;
  let html = step(n++, input.step.title, input.step.hint, input.step.body);
  // 2 Zugfestigkeit · 3 Erforderliche Querschnittsfläche · 4 Zugwiderstand (shared/column-steps.js, gleich in BeamSmith Web)
  const out = timberTensionSteps({ start: n, r, material, grade: c.timber, etaW, exposureText, auto: !!auto }, step);
  html += out.html;
  n = out.next;
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof(t_('Zug'), 'N_d', 'N_{t,Rd}', Nd, r.nRd, r.eta, bending));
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
  // automatisch: leichtestes Profil, das knickt sicher hält und auch die Biegung allein aufnimmt; zu schlanke
  // (λ_K > 200) erst danach (gleich wie BeamSmith Web, shared/column-check.js)
  if (!chosen) chosen = slenderLast(results.filter((r) => r.ok && (!bendingOf(r.profile) || bendingOf(r.profile).enough)), (r) => r)[0] || null;
  if (!chosen) {
    return { top: head(tr`Kein ${escapeHtml(c.family)} reicht`, 2, false, tr`N<sub>d</sub> = ${kn(Nd)} kN – andere Profilreihe, höhere Stahlsorte oder kürzere Knicklänge wählen.`), steps: intro.html };
  }
  const p = chosen.profile;
  exp.chosen = chosen;
  const fy = chosen.fy;
  const gov = chosen.governing;
  const bending = bendingOf(p);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  // quadratische Hohlprofile: beide Achsen gleich, keine „massgebende“ Achse
  const sameSteelAxes = Math.abs(chosen.y.nRd - chosen.z.nRd) < 1e-9;
  // Hat die Biegung das Profil bestimmt? Nur wenn es Biegung gibt und die Wahl ohne sie (gleiche Reihenfolge, zu
  // schlanke zuletzt) ein anderes Profil wäre. Der Vergleich mit dem ersten passenden Profil war auch ohne Biegung
  // wahr, sobald slenderLast ein zu schlankes nach hinten schob – bei „von Hand“ ohne Stütze aus der Skizze stürzte
  // dann input.column.name ab (z. B. HEM, 131.4 kN, 5.21 m, Eulerfall 1)
  const byBending = auto && !!bending && slenderLast(results.filter((r) => r.ok), (r) => r)[0] !== chosen;
  const slender = slenderNote(chosen, true);
  const top = head(`${escapeHtml(p.n)} · ${c.grade}${auto ? ` <span class="d-auto">${t('automatisch gewählt')}</span>` : ''}`, Math.max(chosen.eta, bendEta), chosen.ok && (!bending || bending.enough),
    `N<sub>K,Rd</sub> = ${knDown(chosen.nRd)} kN${sameSteelAxes ? '' : ` ${tr`(Knicken um ${gov.axis})`}`} · N<sub>d</sub> = ${kn(Nd)} kN${input.column ? ` · ${t(columnLabel(input.column))}` : ''} · ${lengthHead(k, c)}${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}${slender ? slender.html : ''}`,
    { warn: [slender ? slender.short : '', bending ? t('Nur Knicken geprüft') : '', hMissingText(input.column)].filter(Boolean).join(' · '), govern: bendEta > chosen.eta ? tr`Biegung aus ${escapeHtml(input.column.name)}<sub>x</sub> massgebend` : sameSteelAxes ? t('beide Achsen gleich') : tr`Knicken um ${gov.axis} massgebend` });
  let html = intro.html;
  let n = intro.next;
  // 3 Querschnittswerte · 4 Schlankheit · 5 Knickspannungskurve und Abminderung · 6 Knickwiderstand (gleich in BeamSmith Web)
  const out = steelColumnSteps({
    start: n, chosen, profile: p, grade: c.grade, zOwn: c.zOwn,
    // Untertitel „Querschnittswerte“ (übersetzt erst steps.step())
    hint: byBending ? t_`Profiltabelle · gewählt wegen der Biegung aus ${escapeHtml(input.column.name)}<sub>x</sub>` : t_('Profiltabelle'),
  }, step);
  html += out.html;
  n = out.next;
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof(t_('Knicken'), 'N_d', 'N_{K,Rd}', Nd, chosen.nRd, chosen.eta, bending));
  return { top: resultTop(top, candidateTable(results, chosen, 'column', withBending(bendingOf)), steelSectionSvg(p, { buckling: sameSteelAxes ? null : gov.axis }), sameSteelAxes ? `${escapeHtml(p.n)} · ${t('beide Achsen gleich')}` : `${escapeHtml(p.n)} · ${tr`<b class="d-sec-red">rot</b>: knickt um ${gov.axis}`}`), steps: html };
}

// Stütze über der Schlankheitsgrenze (shared/column-check.js: Stahl λ_K ≤ 200, Holz λ ≤ 150): Kopf gelb statt grün,
// mit demselben Satz wie im Schritt „Schlankheit“ (Prüfrunde 12.12., R-B5: λ 277 zeigte „✓ Nachweis erfüllt“)
function slenderNote(result, steel) {
  if (!tooSlender(result)) return null;
  const value = f(steel ? Math.max(result.y.lambdaK, result.z.lambdaK) : Math.max(result.y.lambda, result.z.lambda), 0);
  const text = steel
    ? tr`λ<sub>K</sub> = ${value} &gt; 200: zu schlank für ein Haupttragelement (Grenzen: 200 Haupttragelemente, 250 Verbände) – grösseres Profil oder kürzere Knicklänge wählen.`
    : tr`λ = ${value} &gt; 150: zu schlank (Grenze 150, Windverbände 200) – grösseren Querschnitt oder kürzere Knicklänge wählen.`;
  return { short: steel ? tr`zu schlank (λ<sub>K</sub> = ${value} &gt; 200)` : tr`zu schlank (λ = ${value} &gt; 150)`, html: `<br><span class="d-caution">${text}</span>` };
}

// Biegung aus der Horizontalkraft am Stabende (Moment Rx · L) gegen W · f_m,d, nur zum Vergleich
function timberBendingAt(input, material, etaW, round) {
  return (bb, hh, dd) => {
    const wBend = round ? (Math.PI * dd ** 3) / 32 : (Math.min(bb, hh) * Math.max(bb, hh) ** 2) / 6;
    const fmd = material.fmd * etaW;
    const wTex = round ? `\\dfrac{\\pi \\cdot ${f(dd, 0)}^3}{32}` : `\\dfrac{${f(Math.min(bb, hh), 0)} \\cdot ${f(Math.max(bb, hh), 0)}^2}{6}`;
    return columnBending(input, (wBend * fmd) / 1e6, `W · f<sub>m,d</sub>${etaW < 1 ? ' · η<sub>w</sub>' : ''}`,
      `W \\cdot f_{m,d}${etaW < 1 ? ' \\cdot \\eta_w' : ''} = ${wTex} \\cdot ${f(fmd, 2)}\\,\\text{Nmm}`);
  };
}

// Kleinster passender Holzquerschnitt (Stütze und Zugstab): fehlende Masse in Schritten von stepMm suchen
function searchTimberSection(c, stepMm, fits) {
  let bw = c.b;
  let hw = c.h;
  let dw = c.d;
  // auto: deutsch, nur markiert (timberColumnResult vergleicht mit „Höhe automatisch“), angezeigt mit t()
  let auto = '';
  if (c.shape === 'round') {
    if (!(dw > 0)) {
      auto = t_('Durchmesser automatisch');
      dw = roundUp(60, stepMm);
      while (dw < 2000 && !fits(0, 0, dw)) dw += stepMm;
      dw = Math.min(dw, 2000);
    }
  } else if (!(bw > 0) && !(hw > 0)) {
    auto = t_('quadratisch, automatisch');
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
        auto = t_('Rechteck, automatisch (kleinste Fläche)');
        bw = best.b;
        hw = best.h;
      }
    }
  } else if (!(hw > 0)) {
    auto = t_('Höhe automatisch');
    hw = roundUp(Math.max(bw, stepMm), stepMm);
    // höchstens 400 Schritte (Schutz vor absurden Eingaben)
    for (let guard = 0; guard < 400 && hw < 8 * bw && !fits(bw, hw); guard++) hw += stepMm;
  } else if (!(bw > 0)) {
    auto = t_('Breite automatisch');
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
  // automatisch: kleinster Querschnitt, der hält und die Schlankheitsgrenze λ ≤ 150 einhält (wie BeamSmith Web)
  const { bw, hw, dw, auto } = searchTimberSection(c, stepMm, (bb, hh, dd) => fits(bb, hh, dd) && !tooSlender(calc(bb, hh, dd)));
  const r = calc(bw, hw, dw);
  exp.r = r;
  const name = round ? `Ø ${f(dw, 0)} mm` : `b/h = ${f(bw, 0)}/${f(hw, 0)} mm`;
  const bending = bendingAt(bw, hw, dw);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  const list = timberMemberList(c, stepMm, { bw, hw, dw }, fits, (bb, hh, dd) => {
    const x = calc(bb, hh, dd);
    const bend = bendingAt(bb, hh, dd);
    const same = Math.abs(x.y.nRd - x.z.nRd) < 1e-9;
    const n = (a) => (!same && x.governing.axis === a.axis ? `<b>${downFixed(a.nRd, 0)}</b>` : downFixed(a.nRd, 0));
    return `<td class="num">${pctText(Math.max(x.eta, bend ? bend.M / bend.mRd : 0))} %</td><td class="num col-opt">${f(x.section.A / 100, 1)}</td><td class="num">${n(x.y)}</td><td class="num">${n(x.z)}</td>`;
  }, `<tr><th>{label}</th><th class="num" title="${t('massgebende Ausnutzung')}">η</th><th class="num col-opt">A [cm²]</th><th class="num" title="${t('Knickwiderstand um y (fett: massgebend)')}">N<sub>K,Rd,y</sub> [kN]</th><th class="num" title="${t('Knickwiderstand um z (fett: massgebend)')}">N<sub>K,Rd,z</sub> [kN]</th><th class="c"></th></tr>`);
  // gleiche Widerstände (auch Rundholz nur mit gleicher Knicklänge): sonst die massgebende Richtung nennen
  const sameAxes = Math.abs(r.y.nRd - r.z.nRd) < 1e-9;
  const slender = slenderNote(r, false);
  // auto deutsch (searchTimberSection, Vergleich unten), angezeigt mit t()
  const top = head(`${material.text.split(' ')[0]} · ${name}${auto ? ` <span class="d-auto">${t(auto)}</span>` : ''}`, Math.max(r.eta, bendEta), r.ok && (!bending || bending.enough),
    `N<sub>K,Rd</sub> = ${knDown(r.nRd)} kN${sameAxes ? '' : ` ${tr`(Knicken um ${r.governing.axis})`}`} · N<sub>d</sub> = ${kn(Nd)} kN${input.column ? ` · ${t(columnLabel(input.column))}` : ''} · ${lengthHead(k, c)}${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}${slender ? slender.html : ''}`
    + (auto && !r.ok ? failText([t('auch der grösste gesuchte Querschnitt reicht nicht – Last, Knicklänge oder Holzklasse prüfen')]) : ''),
    { warn: [slender ? slender.short : '', bending ? t('Nur Knicken geprüft') : '', hMissingText(input.column)].filter(Boolean).join(' · '), govern: bendEta > r.eta ? tr`Biegung aus ${escapeHtml(input.column.name)}<sub>x</sub> massgebend` : sameAxes ? (round ? '' : t('beide Achsen gleich')) : tr`Knicken um ${r.governing.axis} massgebend` });
  let html = intro.html;
  let n = intro.next;
  // 3 Querschnittswerte · 4 Schlankheit · 5 Knickbeiwert k_c · 6 Knickwiderstand (gleich in BeamSmith Web)
  const fc0d = r.y.fc0d;
  const heightNote = !round && auto === 'Höhe automatisch' && r.governing.axis === 'z'
    ? tr`Gesuchte Höhe: h<sub>erf</sub> = N<sub>d</sub> / (k<sub>c,z</sub> · f<sub>c,0,d</sub> · b) = ${f((Nd * 1000) / (r.z.kc * fc0d * bw), 0)} mm → gewählt ${f(hw, 0)} mm.`
    : '';
  const out = timberColumnSteps({
    // „Feuchteklasse 1“: Teil vor dem ersten Doppelpunkt (auch englisch so gebaut)
    start: n, r, material, grade: c.timber, etaW, exposureText: escapeHtml(t(TIMBER_EXPOSURE.find((e) => e.id === c.exposure).text).split(':')[0]),
    table: c.kcTable, zOwn: c.zOwn, heightNote,
  }, step);
  html += out.html;
  n = out.next;
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof(t_('Knicken'), 'N_d', 'N_{K,Rd}', Nd, r.nRd, r.eta, bending));
  return { top: resultTop(top, list, timberSectionSvg({ shape: c.shape, b: bw, h: hw, d: dw }, { buckling: sameAxes ? null : r.governing.axis }), sameAxes ? name : `${name} · ${tr`<b class="d-sec-red">rot</b>: knickt um ${r.governing.axis}`}`), steps: html };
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

// Meldung zu einem ungültigen Feld der Bemessung: Feld, eingegebener Wert, Grund und was zu tun ist (der Grund steht
// klein nach dem Gedankenstrich; bei verletzten Grenzen sagt er schon „Bitte …“). issue: 'number' oder 'range'
export function invalidFieldMessage(label, value, reason, issue = 'number') {
  const entered = String(value || '').trim();
  const shown = entered.length > 24 ? `${entered.slice(0, 23)}…` : entered;
  if (issue === 'range') return tr`<b class="d-warn">„${escapeHtml(label)}“: „${escapeHtml(shown)}“ ist ungültig</b> (rot markiert). ${escapeHtml(reason)}.`;
  return `${tr`<b class="d-warn">„${escapeHtml(label)}“: „${escapeHtml(shown)}“ ist ungültig</b> (rot markiert) – ${escapeHtml(reason || t('keine gültige Zahl'))}.`} ${t('Bitte eine Zahl eintragen, z. B. 2.5 (Komma oder Punkt).')}`;
}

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
  if (d.tab === 'column' && columnsSignature(last) !== columnSignature) renderDesignForm();
  const info = $('designColumnInfo');
  if (info) {
    const col = pickColumn(d.column, columns);
    let html;
    // ohne lösbares System oder ohne Lager neben der Achse sagt es der Kasten darunter (columnInput), nicht noch
    // einmal hier (BS2-11, wie BeamSmith)
    if (!last || !last.result || !last.result.ok || !col) html = '';
    else if (col.compression < -1e-9) html = `<span class="d-col-chip">${t(columnLabel(col))}: L = ${f(col.L, 2)} m · ${tr`N = ${kn(-col.compression)} kN Zug → Zugnachweis`}</span>`;
    // „Druckstab an Lager A“ bzw. „Stütze auf Lager A“ (columnLabel, deutsch gleich)
    else if (!col.below) html = `<span class="d-col-chip">${t(columnLabel(col))}: L = ${f(col.L, 2)} m · N = ${kn(col.compression)} kN</span>`;
    else html = `<span class="d-col-chip">${t(columnLabel(col))}: L = ${f(col.L, 2)} m · ${escapeHtml(col.name)}<sub>z</sub> = ${kn(col.Rz)} kN</span>`;
    if (info.__html !== html) { info.__html = html; info.innerHTML = html; }
  }
  const take = $('designReactions');
  if (take) {
    // nur drückende Lagerkräfte (nach oben) als Normalkraft anbieten
    const reactions = last && last.result && last.result.ok ? last.result.reactions.filter((r) => r.Rz > 1e-9) : [];
    const html = reactions.length
      ? `<span>${t('aus dem System:')}</span>${reactions.map((r) => `<button type="button" class="small" data-take="${Math.abs(r.Rz)}" title="${t('Lagerkraft als Normalkraft übernehmen')}">${escapeHtml(r.name)}<sub>z</sub> = ${kn(Math.abs(r.Rz))} kN</button>`).join('')}`
      : '';
    if (take.__html !== html) { take.__html = html; take.innerHTML = html; }
  }
  if (!ensureData()) {
    setResult(`<p class="d-empty">${t('Profiltabellen werden geladen …')}</p>`);
    return;
  }
  explainOn = !!(ctx.getExplain && ctx.getExplain());
  termsSeen = new Set();
  beamLine = null;
  // Ungültige Eingabe (rot): nicht mit einem Ersatzwert weiterrechnen, sondern sagen, was fehlt
  const invalid = $('designForm').querySelector('input.invalid');
  if (invalid) {
    // Feldname (Label) schon übersetzt, title aus readValue ebenso
    const label = invalid.closest('label') ? invalid.closest('label').querySelector('span').textContent : t('Ein Feld');
    setResult(`<p class="d-empty">${invalidFieldMessage(label, invalid.value, invalid.title, invalid.dataset.issue)}</p>`);
    setSteps('');
    renderBeamLine(d, last);
    return;
  }
  // Oben das Ergebnis (Kopf, Nachbarprofile), der Lösungsweg steht unten in der Karte „Lösungsweg“.
  // part kommt schon übersetzt (Zugstab, Hänger)
  const { top, steps, part } = designOutput(d, last, decimals);
  const steel = (d.tab === 'beam' ? d.beam.material : d.column.material) === 'steel';
  const what = part || (d.tab === 'beam'
    ? (steel ? t('Träger in Stahl') : t('Träger in Holz'))
    : (steel ? t('Stütze in Stahl (Knicken)') : t('Stütze in Holz (Knicken)')));
  setResult(top + (steps ? `<p class="d-to-steps"><a href="#designSteps">${t('Lösungsweg der Bemessung unten ↓')}</a></p>` : ''));
  setSteps(steps ? `<h3 class="sol-part">${tr`Bemessung: ${what}`}</h3>${steps}` : '');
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
  const textScale = ctx.getTextScale ? ctx.getTextScale() : 1;
  const html = ok ? renderDeflection(beamLine, layout, last.result.reactions.map((s) => [s.x, s.name]), events, ctx.getDecimals ? ctx.getDecimals() : 1, { textScale }) : '';
  if (box.__html !== html) { box.__html = html; box.innerHTML = html; }
  box.hidden = !html;
  // Kartentitel mit der Biegelinie wie in BeamSmith Web („Querkraft, Moment und Biegelinie“)
  const title = $('diagramTitle');
  if (title) title.textContent = html ? t('Querkraft, Moment und Biegelinie') : t('Querkraft- und Momentenfläche');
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
  // Einheit des Felds (hinter dem Feld, z. B. mm): „0.16 m“ wird umgerechnet, „16 kN“ in einem mm-Feld gemeldet (SC2-13)
  const unitText = element.parentElement && element.parentElement.querySelector('em');
  const unit = unitText ? unitText.textContent.trim() : undefined;
  const value = parseNumber(element.value, unit);
  // M und V dürfen negativ sein, g_k und q_k null; alles andere muss grösser als 0 sein (Grenzen wie sanitizeDesign)
  const range = FIELD_RANGES[key] || [1e-9, 1e6];
  const bad = Number.isNaN(value) || (value !== null && (value < range[0] || value > range[1]));
  element.classList.toggle('invalid', bad);
  if (bad) element.setAttribute('aria-invalid', 'true');
  else element.removeAttribute('aria-invalid');
  let tip = Number.isNaN(value) ? numberIssue(element.value, unit) : '';
  if (bad && !tip) tip = range[0] < 1e-6 && range[0] > 0 ? tr`Bitte eine Zahl grösser als 0 und höchstens ${range[1]} eingeben` : tr`Bitte eine Zahl ab ${range[0]} und höchstens ${range[1]} eingeben`;
  element.title = tip;
  if (bad) element.dataset.issue = Number.isNaN(value) ? 'number' : 'range';
  else delete element.dataset.issue;
  return !bad && Number.isFinite(value) ? value : null;
}

const FIELD_RANGES = {
  M: [-1e6, 1e6], V: [-1e6, 1e6], gamma: [0.1, 10], gk: [0, 1e4], qk: [0, 1e4], area: [1e-9, 1e6], N: [1e-9, 1e6],
  L: [0.01, 200], Lz: [0.01, 200], beta: [0.1, 10], betaZ: [0.1, 10],
  b: [20, 2000], h: [20, 4000], d: [20, 2000], lA: [10, 2000], qSpan: [1e-3, 1e5], flatB: [1, 2000], flatH: [1, 2000],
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
  // Tastatur: Profilzeile mit Enter/Leertaste wählen (der Fokus bleibt auf der gewählten Zeile), mit Pfeil auf/ab
  // wechseln (nur eine Zeile im Tab-Lauf, SC2-18); Tabs mit Pfeil links/rechts wechseln
  card.addEventListener('keydown', (event) => {
    const rowSelector = 'tr[data-profile], tr[data-pick], tr[data-flat]';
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
    // „mit Durchbiegung wählen“: auch nach Durchbiegung wählen, das Profil wieder automatisch (wie BeamSmith Web)
    if (event.target.closest('[data-sls-choose]')) {
      const d = ctx.getDesign();
      d.beam.sls = true;
      d.beam.profile = '';
      d.beam.flatH = null;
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
    // Flachstahl: Zeile der Höhenliste setzt die Höhe h
    const flatRow = event.target.closest('tr[data-flat]');
    if (flatRow) {
      setPath('beam.flatH', Number(flatRow.dataset.flat));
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
  // am Handy: zu langer Auswahltext klein unter dem Feld (BT-2)
  watchSelectTexts(form);
}
