// TrigoBro Web – Ergebnis- und Lösungsweg-Karten.
// Port der Ausgabe von MainWindow.xojo_window (ShowSolutionOutput, ShowFailureOutput, OrderedSolutionStepsHtml,
// GivenInputsHtml, ResultHtml, SolverMatrixHtml, FailureAdviceHtml …) und von TriangleOutputHtml.xojo_code
// (KeysForText, ScrollKeysForText, PrimaryKeyForText, ThemeClassForText). Statt einer eigenen HTML-Seite entstehen
// die Karten im Stil von StatiCulator Web mit shared/steps.js (step, eq, res, note) und shared/step-list.js.
//
// Alles hier ist rein (ohne DOM) und in Node testbar: renderOutput(output, ctx) liefert das HTML der drei Karten.
// ctx hält den Stand der Eingabe zum Zeitpunkt der Rechnung (wie die CurrentGiven*-Werte im Desktop):
//   { decimals, coreOnly, right, units: { alpha, beta, gamma }, given: { a, b, c, alpha, beta, gamma, heightA,
//     heightB, heightC, area, perimeter, semiperimeter, inradius, circumradius, inradiusSourceKind,
//     inradiusSourceValue, circumradiusSourceKind, circumradiusSourceValue },
//     manualPerimeterSourceKind, manualPerimeterSourceValue, explain }
//   explain: Stufe „Erklärt“ – jeder Schritt bekommt einen Erklärsatz, beim ersten Vorkommen eines Formelzeichens
//   die Box „Begriffe“ (js/terms.js) und eine „Warum?“-Box (js/explain.js); in „Übersicht“ und „Prüfung“ nichts davon.
// output: { kind: 'ready' } | { kind: 'preview', groups: [{ title, steps, values }] }
//       | { kind: 'failure', message, solution|null, rawSteps } | { kind: 'solution', solution, parseLog }
//
// Texte: Meldungen und Titel aus Desktop und Rechenkern bleiben deutsch und laufen beim Anzeigen durch auto(),
// Formeln durch formula(); Texte, die es nur im Web gibt, stehen mit text(de, en) hier.
import { escapeHtml } from '../shared/format.js';
import {
  tex, step, note, underlined, relation, approxMark, roundingNote,
} from '../shared/steps.js';
import { auto, formula, t, text } from './i18n.js';
// step() schlägt Titel mit shared/i18n.js nach: dessen Sprache folgt der von TrigoBro (js/shared-lang.js)
import './shared-lang.js';
import {
  additionalFormulaSteps, classificationFormulaSteps, derivedValueFormulaSteps, failureFormulaSteps, resultFormulaSteps,
  traceApproxRelations,
} from './trig-core.js';
import {
  formatMeasure, formatExact, formatMeasureForUnit, formatExactForUnit, fromRadians, shortSymbol,
} from './angle.js';
import { relativeTolerance } from './trig-math.js';
import { explainStep, explainSentence, explainKind } from './explain.js';
import { termsBox } from '../shared/design-terms.js';
import { TRIGO_TERMS } from './terms.js';

// ---------- Hilfen mit Xojo-Semantik (Contains, IndexOf = 0 ohne Gross-/Kleinschreibung) ----------

const lower = (value) => String(value ?? '').toLowerCase();
const has = (value, part) => lower(value).includes(lower(part));
const starts = (value, part) => lower(value).startsWith(lower(part));
const trimmed = (value) => String(value ?? '').trim();
const html = (value) => escapeHtml(String(value ?? ''));
const multiline = (value) => html(value).replace(/\r\n|\r|\n/g, '<br>');

// ---------- Zahlen und TeX (MainWindow: SideTex, AngleResultText, AngleTex, AngleDegreesTex) ----------

// Desktop EscapeTexText: Text für \text{…}; der Backslash zuerst über einen Platzhalter
export function escapeTexText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\u0001')
    .replace(/\{/g, '\\{').replace(/\}/g, '\\}')
    .replace(/%/g, '\\%').replace(/#/g, '\\#').replace(/&/g, '\\&').replace(/_/g, '\\_').replace(/\$/g, '\\$')
    .replace(/\^/g, '\\textasciicircum{}').replace(/~/g, '\\textasciitilde{}')
    .replace(/\u0001/g, '\\textbackslash{}');
}

// Nur Web (Prüfrunde 05.12., TB-2/TB-11): Messwerte mit genug gültigen Ziffern (formatMeasure), eingegebene Werte so,
// wie sie eingegeben wurden (formatExact), „≈“ statt „=“ nach einem gerundeten Ergebnis
export function formatValue(value, decimals) {
  return formatMeasure(value, decimals);
}

export function sideTex(value, decimals) {
  return `\\text{${escapeTexText(formatMeasure(value, decimals))}}`;
}

export function exactSideTex(value) {
  return `\\text{${escapeTexText(formatExact(value))}}`;
}

// „=\text{6.283}“ für das Ergebnis einer Zeile. Prüfrunde 2 (X-4): Rundungsregel der Statik-Apps – „≈“ nur, wenn die
// gezeigten Zahlen das gezeigte Ergebnis nicht ergeben. Die Umrechnungen hier setzen nur eingegebene Werte ein (genau),
// also steht immer „=“ (vorher „≈“ bei jedem gerundeten Ergebnis).
export function resultSideTex(value, decimals) {
  return `=\\text{${escapeTexText(formatMeasure(value, decimals))}}`;
}

// Gradzeichen, Bogenminute und -sekunde hängen direkt an der Zahl („41.81°“), Einheiten aus Buchstaben stehen mit
// Abstand dahinter („50 gon“, „1.047 rad“; geschütztes Leerzeichen, damit die Einheit nicht umbricht)
const ATTACHED_SYMBOL_TEX = { '°': '^{\\circ}', "'": '^{\\prime}', "''": '^{\\prime\\prime}' };

export function angleResultText(radians, unit, decimals) {
  const result = formatMeasureForUnit(fromRadians(radians, unit), unit, decimals);
  const symbol = shortSymbol(unit);
  if (!symbol) return result;
  return ATTACHED_SYMBOL_TEX[symbol] ? `${result}${symbol}` : `${result} ${symbol}`;
}

// Winkel als TeX wie im Lösungsweg: „41.81^{\circ}“, „\text{50}\,\text{gon}“
export function angleValueTex(radians, unit, decimals, exact = false) {
  const value = fromRadians(radians, unit);
  const number = exact ? formatExactForUnit(value, unit, decimals) : formatMeasureForUnit(value, unit, decimals);
  const symbol = shortSymbol(unit);
  if (symbol === '°' && /^[\d.]+$/.test(number)) return `${number}^{\\circ}`;
  const numberTex = `\\text{${escapeTexText(number)}}`;
  if (!symbol) return numberTex;
  if (ATTACHED_SYMBOL_TEX[symbol]) return `${numberTex}${ATTACHED_SYMBOL_TEX[symbol]}`;
  return `${numberTex}\\,\\text{${escapeTexText(symbol)}}`;
}

export function angleTex(radians, unit, decimals) {
  return angleValueTex(radians, unit, decimals);
}

// eingegebener Winkel in seiner Einheit, wie eingegeben
export function exactAngleTex(radians, unit, decimals) {
  return angleValueTex(radians, unit, decimals, true);
}

// eingegebener Winkel als Text in seiner Einheit (Liste „Gegeben“)
export function exactAngleText(radians, unit, decimals) {
  const result = formatExactForUnit(fromRadians(radians, unit), unit, decimals);
  const symbol = shortSymbol(unit);
  if (!symbol) return result;
  return ATTACHED_SYMBOL_TEX[symbol] ? `${result}${symbol}` : `${result} ${symbol}`;
}

// wie die Schritte des Rechenkerns, die alle in Grad weiterrechnen
export function angleDegreesTex(radians, decimals) {
  return `${formatMeasure(fromRadians(radians, 'Grad'), decimals)}^{\\circ}`;
}

// „=41.81^{\circ}“ (eingegebener Winkel in Grad umgerechnet; wie resultSideTex immer „=“)
export function resultAngleDegreesTex(radians, decimals) {
  return `=${formatMeasure(fromRadians(radians, 'Grad'), decimals)}^{\\circ}`;
}

export function stripErrorPrefix(message) {
  return String(message ?? '').replace('Fehler: ', '').replace('Error: ', '');
}

function cleanSolverStepText(stepText) {
  return trimmed(String(stepText ?? '').trim().replace(/•/g, ''));
}

// ---------- Schlüssel für Hover und Farben (TriangleOutputHtml) ----------
// Abweichung: „r=“ und „R=“ (Inkreis- bzw. Umkreisradius) werden mit Gross-/Kleinschreibung verglichen. In Xojo
// ohne, dort bekäme jede R-Formel auch die Inkreis-Schlüssel; im Web werden alle passenden Stellen zugleich
// hervorgehoben, darum wäre das sichtbar falsch.

export function keysForText(title, symbolicFormula, substitutedFormula) {
  const titleText = String(title ?? '');
  const value = `${titleText} ${symbolicFormula ?? ''} ${substitutedFormula ?? ''}`;
  const symbolic = trimmed(symbolicFormula);
  const keys = [];
  const add = (key) => { if (!keys.includes(key)) keys.push(key); };
  const T = (part) => has(titleText, part);
  const V = (part) => has(value, part);
  const S = (part) => starts(symbolic, part);
  const smallR = symbolic.startsWith('r=') || value.includes('r&=');
  const bigR = symbolic.startsWith('R=') || value.includes('R&=');

  if (T('Höhe zu a') || V('h_a') || V('h_a&=')) add('heightA');
  if (T('Höhe zu b') || V('h_b') || V('h_b&=')) add('heightB');
  if (T('Höhe zu c') || V('h_c') || V('h_c&=')) add('heightC');
  if (T('Inkreisradius') || T('Inkreis r') || smallR) add('inradius');
  if (T('Inkreisdurchmesser') || T('Inkreis d') || V('d_i')) add('incircleDiameter');
  if (T('Inkreisumfang') || T('Inkreis U') || V('U_i')) add('incircleCircumference');
  if (T('Inkreisfläche') || T('Inkreis F') || V('F_i')) add('incircleArea');
  if (T('Inkreis') || V('d_i') || V('U_i') || V('F_i') || smallR) add('incircle');
  if (T('Umkreisradius') || T('Umkreis R') || bigR) add('circumradius');
  if (T('Umkreisdurchmesser') || T('Umkreis d') || V('d_u')) add('circumcircleDiameter');
  if (T('Umkreisumfang') || T('Umkreis U') || V('U_u')) add('circumcircleCircumference');
  if (T('Umkreisfläche') || T('Umkreis F') || V('F_u')) add('circumcircleArea');
  if (T('Umkreis') || V('d_u') || V('U_u') || V('F_u') || bigR) add('circumcircle');
  if (T('Seite a') || T('Kathete a') || S('a=') || S('a_') || V('a&=') || V('\\quad a=')) add('a');
  if (T('Seite b') || T('Kathete b') || S('b=') || S('b_') || V('b&=') || V('\\quad b=')) add('b');
  if (T('Seite c') || T('Hypotenuse c') || S('c=') || S('c_') || V('c&=') || V('\\quad c=')) add('c');
  if (T('Winkel Alpha') || T('Winkel α') || T('Alpha') || T('α') || V('\\alpha') || V('\\alpha&=')) add('alpha');
  if (T('Winkel Beta') || T('Winkel β') || T('Beta') || T('β') || V('\\beta') || V('\\beta&=')) add('beta');
  if (T('Winkel Gamma') || T('Winkel γ') || T('Gamma') || T('γ') || V('\\gamma') || V('\\gamma&=') || T('Rechter Winkel')) add('gamma');
  if (!T('Inkreis') && !T('Umkreis')) {
    if (T('Fläche') || T('Skala aus Fläche') || S('F=') || V('F&=')) add('area');
  }
  if (T('Halbumfang') || T('Halber Umfang') || T('s = U/2') || S('s=') || V('s&=')) add('semiperimeter');
  if (starts(titleText, 'Umfang') || T('Umfang U') || S('U=') || V('U&=')) add('perimeter');
  return keys;
}

export function scrollKeysForText(title, symbolicFormula) {
  const titleText = String(title ?? '');
  const symbolic = trimmed(symbolicFormula);
  const keys = [];
  const add = (key) => { if (!keys.includes(key)) keys.push(key); };
  const T = (part) => has(titleText, part);
  const B = (part) => starts(titleText, part);
  const S = (part) => starts(symbolic, part);

  if (B('Höhe zu a') || B('Höhe a') || S('h_a')) add('heightA');
  if (B('Höhe zu b') || B('Höhe b') || S('h_b')) add('heightB');
  if (B('Höhe zu c') || B('Höhe c') || S('h_c')) add('heightC');
  if (B('Seite a') || B('Kathete a') || S('a=') || S('a_')) add('a');
  if (B('Seite b') || B('Kathete b') || S('b=') || S('b_')) add('b');
  if (B('Seite c') || B('Hypotenuse c') || S('c=') || S('c_')) add('c');
  if (B('Seiten aus') || B('Skalierte Seiten') || B('a, b und c aus')) { add('a'); add('b'); add('c'); }
  if (B('Seiten a und b') || B('Katheten a und b') || B('a und b aus')) { add('a'); add('b'); }
  if (B('Seiten a und c') || B('a und c aus')) { add('a'); add('c'); }
  if (B('Seiten b und c') || B('b und c aus')) { add('b'); add('c'); }
  if (T('Winkel Alpha') || T('Winkel α') || T('Alpha') || T('α') || S('\\alpha')) add('alpha');
  if (T('Winkel Beta') || T('Winkel β') || T('Beta') || T('β') || S('\\beta')) add('beta');
  if (T('Winkel Gamma') || T('Winkel γ') || T('Gamma') || T('γ') || T('Rechter Winkel') || S('\\gamma')) add('gamma');
  if (B('Fläche') || T('Skala aus Fläche') || S('F=')) add('area');
  if (B('Halbumfang') || T('Halber Umfang') || T('s = U/2') || S('s=')) add('semiperimeter');
  if (B('Umfang') || T('Umfang U') || S('U=')) add('perimeter');
  if (B('Inkreisdurchmesser') || T('Inkreis d') || S('d_i')) add('incircleDiameter');
  if (B('Inkreisumfang') || T('Inkreis U') || S('U_i')) add('incircleCircumference');
  if (B('Inkreisfläche') || T('Inkreis F') || S('F_i')) add('incircleArea');
  if (B('Inkreisradius') || B('Inkreis r')) add('inradius');
  if (B('Umkreisdurchmesser') || T('Umkreis d') || S('d_u')) add('circumcircleDiameter');
  if (B('Umkreisumfang') || T('Umkreis U') || S('U_u')) add('circumcircleCircumference');
  if (B('Umkreisfläche') || T('Umkreis F') || S('F_u')) add('circumcircleArea');
  if (B('Umkreisradius') || B('Umkreis R')) add('circumradius');
  return keys;
}

export function primaryKeyForText(title, symbolicFormula) {
  const keys = scrollKeysForText(title, symbolicFormula);
  return keys.length ? keys[0] : '';
}

const THEME_BY_KEY = {
  a: 'theme-side-a', b: 'theme-side-b', c: 'theme-side-c',
  alpha: 'theme-angle-alpha', beta: 'theme-angle-beta', gamma: 'theme-angle-gamma',
  heightA: 'theme-height-a', heightB: 'theme-height-b', heightC: 'theme-height-c',
  area: 'theme-area', perimeter: 'theme-perimeter', semiperimeter: 'theme-semiperimeter',
  inradius: 'theme-incircle', incircle: 'theme-incircle', incircleDiameter: 'theme-incircle-diameter',
  incircleCircumference: 'theme-incircle-circumference', incircleArea: 'theme-incircle-area',
  circumradius: 'theme-circumcircle', circumcircle: 'theme-circumcircle', circumcircleDiameter: 'theme-circumcircle-diameter',
  circumcircleCircumference: 'theme-circumcircle-circumference', circumcircleArea: 'theme-circumcircle-area',
};

export function themeClassForText(title, symbolicFormula, substitutedFormula) {
  const titleText = String(title ?? '');
  const value = `${titleText} ${symbolicFormula ?? ''} ${substitutedFormula ?? ''}`;
  const symbolic = trimmed(symbolicFormula);
  const primary = primaryKeyForText(titleText, symbolicFormula);
  if (THEME_BY_KEY[primary]) return THEME_BY_KEY[primary];
  const T = (part) => has(titleText, part);
  const V = (part) => has(value, part);
  const S = (part) => starts(symbolic, part);
  if (T('Winkel Alpha') || T('Winkel α') || T('Alpha') || T('α') || S('\\alpha')) return 'theme-angle-alpha';
  if (T('Winkel Beta') || T('Winkel β') || T('Beta') || T('β') || S('\\beta')) return 'theme-angle-beta';
  if (T('Winkel Gamma') || T('Winkel γ') || T('Gamma') || T('γ') || T('Rechter Winkel') || S('\\gamma')) return 'theme-angle-gamma';
  if (T('Inkreisdurchmesser') || V('d_i')) return 'theme-incircle-diameter';
  if (T('Inkreisumfang') || V('U_i')) return 'theme-incircle-circumference';
  if (T('Inkreisfläche') || V('F_i')) return 'theme-incircle-area';
  if (T('Inkreis')) return 'theme-incircle';
  if (T('Umkreisdurchmesser') || V('d_u')) return 'theme-circumcircle-diameter';
  if (T('Umkreisumfang') || V('U_u')) return 'theme-circumcircle-circumference';
  if (T('Umkreisfläche') || V('F_u')) return 'theme-circumcircle-area';
  if (T('Umkreis')) return 'theme-circumcircle';
  if (T('Kreis')) return 'theme-circle';
  if (T('Höhe zu a') || S('h_a')) return 'theme-height-a';
  if (T('Höhe zu b') || S('h_b')) return 'theme-height-b';
  if (T('Höhe zu c') || S('h_c')) return 'theme-height-c';
  if (T('Fläche') || T('Skala aus Fläche') || V('F=')) return 'theme-area';
  if (T('Halbumfang') || T('Halber Umfang') || T('s = U/2')) return 'theme-semiperimeter';
  if (T('Umfang') || T('Skala')) return 'theme-perimeter';
  if (T('Seite a') || T('Kathete a') || S('a=') || S('a_')) return 'theme-side-a';
  if (T('Seite b') || T('Kathete b') || S('b=') || S('b_')) return 'theme-side-b';
  if (T('Seite c') || T('Hypotenuse c') || S('c=') || S('c_')) return 'theme-side-c';
  if (T('Seiten') || T('Dreieck') || T('Sinussatz') || T('Kosinussatz')) return 'theme-triangle';
  return 'theme-neutral';
}

const STROKE_BY_THEME = {
  'theme-side-a': 'a', 'theme-side-b': 'b', 'theme-side-c': 'c',
  'theme-angle-alpha': 'alpha', 'theme-angle-beta': 'beta', 'theme-angle-gamma': 'gamma',
  'theme-height-a': 'heightA', 'theme-height-b': 'heightB', 'theme-height-c': 'heightC',
  'theme-area': 'area', 'theme-perimeter': 'perimeter', 'theme-semiperimeter': 'semiperimeter',
  'theme-incircle': 'incircle', 'theme-incircle-diameter': 'incircle', 'theme-incircle-circumference': 'incircle', 'theme-incircle-area': 'incircle',
  'theme-circumcircle': 'circumcircle', 'theme-circumcircle-diameter': 'circumcircle', 'theme-circumcircle-circumference': 'circumcircle', 'theme-circumcircle-area': 'circumcircle',
  'theme-circle': 'circle', 'theme-triangle': 'triangle', 'theme-neutral': 'neutral',
};

// Attribute für Hover und Scrollen (TriangleOutputHtml.KeyAttributes) plus Farbe als CSS-Variable
export function keyAttributes(title, symbolicFormula, substitutedFormula) {
  const keys = keysForText(title, symbolicFormula, substitutedFormula);
  const scrollKeys = scrollKeysForText(title, symbolicFormula);
  const primary = primaryKeyForText(title, symbolicFormula);
  const theme = themeClassForText(title, symbolicFormula, substitutedFormula);
  let attrs = '';
  if (keys.length) attrs += ` data-keys="${html(keys.join(' '))}"`;
  if (scrollKeys.length) attrs += ` data-scroll-keys="${html(scrollKeys.join(' '))}"`;
  if (primary) attrs += ` data-primary-key="${html(primary)}"`;
  return { attrs, theme, style: ` style="--s: var(--s-${STROKE_BY_THEME[theme] || 'neutral'})"` };
}

// ---------- Quellen der Ergebniswerte (ResultSourceForLabel, ResultSourceClass) ----------

export function resultSourceForLabel(label, given) {
  const g = given || {};
  switch (lower(label)) {
    case 'seite a': return g.a > 0 ? 'gegeben' : 'berechnet';
    case 'seite b': return g.b > 0 ? 'gegeben' : 'berechnet';
    case 'seite c': return g.c > 0 ? 'gegeben' : 'berechnet';
    case 'winkel alpha': return g.alpha > 0 ? 'gegeben' : 'berechnet';
    case 'winkel beta': return g.beta > 0 ? 'gegeben' : 'berechnet';
    case 'winkel gamma': return g.gamma > 0 ? 'gegeben' : 'berechnet';
    case 'höhe zu a': return g.heightA > 0 ? 'gegeben' : 'abgeleitet';
    case 'höhe zu b': return g.heightB > 0 ? 'gegeben' : 'abgeleitet';
    case 'höhe zu c': return g.heightC > 0 ? 'gegeben' : 'abgeleitet';
    case 'fläche': case 'fläche f': return g.area > 0 ? 'gegeben' : 'abgeleitet';
    case 'umfang': case 'umfang u': return g.perimeter > 0 ? 'gegeben' : 'abgeleitet';
    case 'halbumfang': case 'halbumfang s': return g.semiperimeter > 0 ? 'gegeben' : 'abgeleitet';
    case 'inkreisradius': case 'inkreisradius r':
      if (g.inradius > 0) return g.inradiusSourceKind === 'r' ? 'gegeben' : 'normalisiert';
      return 'abgeleitet';
    case 'inkreisdurchmesser': return g.inradiusSourceKind === 'd' ? 'gegeben' : 'abgeleitet';
    case 'inkreisumfang': return g.inradiusSourceKind === 'u' ? 'gegeben' : 'abgeleitet';
    case 'inkreisfläche': return g.inradiusSourceKind === 'f' ? 'gegeben' : 'abgeleitet';
    case 'umkreisradius': case 'umkreisradius r':
      if (g.circumradius > 0) return g.circumradiusSourceKind === 'R' ? 'gegeben' : 'normalisiert';
      return 'abgeleitet';
    case 'umkreisdurchmesser': return g.circumradiusSourceKind === 'd' ? 'gegeben' : 'abgeleitet';
    case 'umkreisumfang': return g.circumradiusSourceKind === 'u' ? 'gegeben' : 'abgeleitet';
    case 'umkreisfläche': return g.circumradiusSourceKind === 'f' ? 'gegeben' : 'abgeleitet';
    case 'dreiecksart': return 'erkannt';
    default: return 'abgeleitet';
  }
}

export function resultSourceClass(sourceText) {
  switch (sourceText) {
    case 'gegeben': return 'source-given';
    case 'normalisiert': return 'source-normalized';
    case 'berechnet': return 'source-calculated';
    default: return 'source-derived';
  }
}

const SOURCE_KEYS = { gegeben: 'source.given', normalisiert: 'source.normalized', berechnet: 'source.calculated', abgeleitet: 'source.derived', erkannt: 'source.detected' };

export function sourceLabelText(sourceText) {
  return SOURCE_KEYS[sourceText] ? t(SOURCE_KEYS[sourceText]) : auto(sourceText);
}

// ---------- Texte zum Fall und zur Lage (SolverCaseExplanation, SolverMatrixHtml, FailureAdviceHtml) ----------

export function solverCaseExplanation(caseName) {
  switch (trimmed(caseName)) {
    case 'SSS': return 'Seite-Seite-Seite: drei Seiten sind bekannt.';
    case 'SAS': return 'Seite-Winkel-Seite: zwei Seiten und der eingeschlossene Winkel sind bekannt.';
    case 'ASA/AAS': return 'Winkel-Seite-Winkel oder Winkel-Winkel-Seite: zwei Winkel und eine Seite sind bekannt.';
    case 'SSA': return 'Seite-Seite-Winkel: zwei Seiten und ein nicht eingeschlossener Winkel sind bekannt; das kann zwei Lösungen geben.';
    case 'HHH': return 'Höhe-Höhe-Höhe: die drei Höhen bestimmen die Seiten.';
    case 'Rechtwinklig': return 'rechtwinkliges Dreieck: ein Winkel ist 90 Grad, dadurch greifen Kurzformeln.';
    case 'Numerisch': return 'allgemeines Gleichungssystem: alle nutzbaren Eingaben werden zusammen numerisch gelöst.';
    case 'Propagation': return 'schrittweise Ableitung: Zusatzwerte liefern nach und nach genug Angaben.';
    default: return '';
  }
}

// Nur Web (Prüfrunde 2, TB2-14): ein Satz zum Fall, ohne Fachjargon, mit den Kürzeln der Auswahl (deutsch SSS, SWS,
// WSW, SSW; englisch SSS, SAS, ASA, SSA). Schon in der Sprache der Oberfläche (nicht durch auto()).
export function caseSentence(caseName, coreOnly = false) {
  const sentences = {
    SSS: ['Drei Seiten sind gegeben (SSS).', 'Three sides are given (SSS).'],
    SAS: ['Zwei Seiten und der Winkel dazwischen sind gegeben (SWS).', 'Two sides and the angle between them are given (SAS).'],
    'ASA/AAS': ['Zwei Winkel und eine Seite sind gegeben (WSW).', 'Two angles and one side are given (ASA).'],
    SSA: ['Zwei Seiten und ein Winkel, der nicht dazwischen liegt, sind gegeben (SSW).', 'Two sides and an angle that is not between them are given (SSA).'],
    HHH: ['Die drei Höhen sind gegeben; sie bestimmen die Seiten.', 'The three heights are given; they determine the sides.'],
    Rechtwinklig: ['Das Dreieck ist rechtwinklig; dafür genügen kürzere Formeln.', 'The triangle is right-angled, so shorter formulas suffice.'],
    Numerisch: ['Die Angaben werden zusammen als Gleichungssystem gelöst.', 'The inputs are solved together as a system of equations.'],
    Propagation: ['Aus den Angaben folgen Schritt für Schritt die fehlenden Seiten und Winkel.', 'The missing sides and angles follow step by step from the inputs.'],
  };
  const pair = sentences[trimmed(caseName)];
  let sentence = pair ? text(pair[0], pair[1]) : '';
  if (coreOnly) sentence = `${sentence} ${text('Ergänzt werden nur Seiten und Winkel.', 'Only sides and angles are completed.')}`.trim();
  return sentence;
}

// Der Rechenkern meldet SSS, SAS, ASA/AAS und SSA nur, wenn die Ausgangswerte dieser Route eingegeben sind; sonst
// „Propagation“. Darum passt die Erklärung oben (wie im Desktop) ohne Abgleich mit der Eingabe.

const inputTolerance = (reference) => relativeTolerance(reference);

const counts = (g) => ({
  sides: (g.a > 0) + (g.b > 0) + (g.c > 0),
  angles: (g.alpha > 0) + (g.beta > 0) + (g.gamma > 0),
  heights: (g.heightA > 0) + (g.heightB > 0) + (g.heightC > 0),
  measures: (g.area > 0) + (g.perimeter > 0) + (g.semiperimeter > 0),
  circles: (g.inradius > 0) + (g.circumradius > 0),
});

// Karten der Lage: [{ title, value, detail, cls }] (Texte deutsch, Anzeige mit auto())
export function solverMatrix(solution, failureMessage, given) {
  const g = given || {};
  const n = counts(g);
  const cards = [];
  const card = (title, value, detail, cls) => cards.push({ title, value, detail, cls });
  const message = String(failureMessage ?? '');
  if (solution) {
    if (solution.success) {
      if (solution.alternativeSolution || trimmed(solution.ambiguousMessage)) {
        card('Gesamt', 'Mehrdeutig', 'Mehr als ein Dreieck passt zu den Angaben.', 'status-warn');
      } else {
        // Prüfrunde 2 (TB2-14): derselbe Satz wie im Kasten darüber (schon übersetzt)
        cards.push({ title: 'Gesamt', value: 'Eindeutig lösbar', detail: caseSentence(solution.caseName), cls: 'status-ok', localized: true });
      }
    }
  } else if (has(message, 'nicht eindeutig') || has(message, 'mehrere')) {
    card('Gesamt', 'Nicht eindeutig', stripErrorPrefix(message), 'status-warn');
  } else if (trimmed(message)) {
    card('Gesamt', 'Nicht möglich', stripErrorPrefix(message), 'status-bad');
  } else {
    card('Gesamt', 'Noch offen', 'Weitere Angaben ergänzen.', 'status-neutral');
  }

  // Nur Web (Prüfrunde 2, TB2-4): Bei einem Widerspruch ist die Form nicht „bestimmt“ (grün neben rot „Nicht möglich“),
  // sondern überbestimmt bzw. widersprüchlich – neutral grau
  const contradiction = !solution && trimmed(message) && !has(message, 'nicht eindeutig') && !has(message, 'mehrere');
  if (contradiction && (n.sides >= 3 || (n.sides >= 1 && n.angles >= 2))) {
    card('Seiten/Winkel', n.sides + n.angles > 3 ? 'Überbestimmt' : 'Widersprüchlich', `${n.sides} Seiten, ${n.angles} Winkel`, 'status-neutral');
  } else if (n.sides >= 3) card('Seiten/Winkel', 'Form bestimmt', `${n.sides} Seiten, ${n.angles} Winkel`, 'status-ok');
  else if (n.sides >= 1 && n.angles >= 2) card('Seiten/Winkel', 'Form bestimmt', 'Sinussatz/Winkelsumme reichen aus.', 'status-ok');
  else if (n.sides >= 2 && n.angles >= 1) card('Seiten/Winkel', 'Prüfbar', 'SWS/SSW kann eindeutig oder mehrdeutig sein.', 'status-warn');
  else card('Seiten/Winkel', 'Unvollständig', `${n.sides} Seiten, ${n.angles} Winkel`, 'status-neutral');

  if (n.measures > 0) card('Masswerte', 'Vorhanden', 'F/U/s können Massstab oder fehlende Seiten liefern.', 'status-ok');
  else card('Masswerte', 'Keine', 'Nicht nötig, aber oft als Skalierung hilfreich.', 'status-neutral');

  if (n.heights === 3) card('Höhen', 'Form bestimmbar', 'Drei Höhen bestimmen das Dreieck.', 'status-ok');
  else if (n.heights > 0) card('Höhen', 'Teilinfo', 'Eine Höhe braucht passende Seite/Fläche/Winkel.', 'status-warn');
  else card('Höhen', 'Keine', 'Optional.', 'status-neutral');

  if (g.inradius > 0 && g.circumradius > 0) {
    const minimum = 2 * g.inradius;
    if (g.circumradius < minimum - inputTolerance(minimum)) card('Kreise', 'Unmöglich', 'Es gilt immer R ≥ 2r.', 'status-bad');
    else if (Math.abs(g.circumradius - minimum) <= inputTolerance(minimum)) card('Kreise', 'Gleichseitig', 'R = 2r bestimmt die Form.', 'status-ok');
    else card('Kreise', 'Nicht eindeutig', 'R > 2r erlaubt mehrere Formen.', 'status-warn');
  } else if (n.circles > 0) {
    card('Kreise', 'Skalierung', 'Ein Kreiswert allein bestimmt noch keine Form.', 'status-warn');
  } else {
    card('Kreise', 'Keine', 'Optional.', 'status-neutral');
  }
  return cards;
}

// Teile von Meldungen, die auf unvereinbare bzw. unmögliche Angaben zeigen (failureAdvice)
const CONTRADICTION_PARTS = ['zu gross', 'zu klein', 'muss grösser', 'unmöglich', 'keine reellen', 'kein gültiges', 'keine gültige',
  'keine positiven', 'kein rechtwinkliges', 'grösser als Seite', 'kleiner als 90°', 'kleiner als die Kathete'];

export function failureAdvice(fullMessage, given) {
  // Ein zitierter Schritt („… und Winkel γ berechnet.“) zählt nicht: der Rat richtet sich nach der Meldung (wie Desktop).
  const message = String(fullMessage ?? '').split('„')[0];
  const g = given || {};
  const n = counts(g);
  const hasScale = g.area > 0 || g.perimeter > 0 || g.semiperimeter > 0 || g.inradius > 0 || g.circumradius > 0;
  // Nur Web (Prüfrunde 05.12., TB-16): Eingabefehler bekommen einen Rat zur Eingabe, nicht zur Dreiecksform
  if (has(message, 'kein gültiger Zahlenwert')) return 'Gib eine Zahl mit Punkt oder Komma ein, ohne Einheit, z. B. 4.5 oder 4,5.';
  if (has(message, 'darf nicht negativ') || has(message, 'dürfen nicht negativ')) {
    return 'Im Dreieck sind alle Längen, Flächen und Winkel positiv. Gib den Wert ohne Minuszeichen ein.';
  }
  if (has(message, 'Winkel') && has(message, 'ist ungültig') && !has(message, 'Maximalwert')) {
    return 'Gib den Winkel als Zahl in der gewählten Einheit ein, z. B. 30 oder 30,5; in Grad auch 30°15′20″, in Radiant auch π/3.';
  }
  if (has(message, 'muss grösser als 0 sein')) return 'Gib einen Wert grösser als 0 ein oder lass das Feld leer, wenn der Wert nicht gegeben ist.';
  if (has(message, 'zu gross oder zu klein, um genau zu rechnen')) {
    return 'Rechne zum Beispiel in Kilometern statt in Millimetern (oder umgekehrt) und rechne das Ergebnis danach zurück.';
  }
  if (has(message, 'zu flach, um seine Fläche')) {
    return 'Prüfe die Eingaben: Bei so flachen Dreiecken genügen kleine Rundungen, damit die Werte nicht mehr zusammenpassen. Gib die Werte wenn möglich genauer an.';
  }
  if (has(message, 'kein passendes Dreieck gefunden')) {
    return 'Prüfe die Eingaben auf Tippfehler und darauf, ob jeder Wert im richtigen Feld steht (z. B. h_a und h_b).';
  }
  if (has(message, 'nicht eindeutig') || has(message, 'Mass- und Kreiswerte')) {
    return 'Ergänze eine formbestimmende Angabe: z. B. eine Seite plus zwei Winkel, drei Seiten, zwei Seiten mit eingeschlossenem Winkel oder bei Kreis-/Masswerten mindestens zwei Winkel.';
  }
  if (has(message, 'Kein Dreieck möglich')) {
    return 'Prüfe die Seite gegenüber dem gegebenen Winkel: Sie muss lang genug sein, und einem stumpfen Winkel muss die längste Seite gegenüberliegen. Verlängere diese Seite oder verkleinere den Winkel.';
  }
  // Abweichung vom Desktop: „mindestens drei/zwei verwertbare Angaben“ (enthält „Winkelangabe“) traf dort den Zweig
  // „Prüfe die Winkel“
  if (has(message, 'mindestens drei') || has(message, 'mindestens zwei') || has(message, 'mindestens eine passende Seite')) {
    return 'Es fehlen Angaben. Ein Dreieck braucht drei unabhängige Werte, darunter mindestens eine Länge.';
  }
  if (has(message, 'Winkelsumme') || has(message, 'Winkel') || has(message, 'Alpha und Beta')) {
    return 'Prüfe die Winkel: In jedem Dreieck gilt α + β + γ = 180°. Im rechtwinkligen Modus gilt zusätzlich α + β = 90°.';
  }
  if (has(message, 'Dreiecksungleichung')) return 'Prüfe die Seiten: Jede Seite muss kleiner sein als die Summe der beiden anderen Seiten.';
  // Widersprüche und Unmögliches (zu gross, zu klein, keine reellen Seiten …) wie widersprechende Angaben behandeln,
  // nicht mit dem allgemeinen Rat „braucht der Solver genug Form und Grösse“
  if (has(message, 'widersprechen') || has(message, 'passt nicht')
    || CONTRADICTION_PARTS.some((part) => has(message, part))) {
    return 'Mindestens eine Eingabe ist rechnerisch unvereinbar mit den anderen. Entferne testweise den zuletzt ergänzten Wert oder vergleiche die Formel direkt darunter.';
  }
  if (n.sides === 0 && n.angles >= 2 && !hasScale) return 'Die Form ist bekannt, aber die Grösse fehlt. Ergänze eine Seite, Fläche, Umfang, Inkreisradius oder Umkreisradius.';
  if (n.heights > 0 && n.heights < 3 && n.sides === 0 && n.angles === 0) {
    return 'Eine einzelne Höhe bestimmt noch kein Dreieck. Ergänze eine passende Seite/Fläche/Winkelangabe oder gib alle drei Höhen an.';
  }
  return 'Für ein eindeutiges Dreieck braucht der Solver genug Form und Grösse. Typische sichere Kombinationen sind SSS, SAS, ASA/AAS oder im rechtwinkligen Modus zwei passende Angaben.';
}

// ---------- Gegeben (GivenInputsHtml) ----------

export function givenInputs(ctx) {
  const g = ctx.given || {};
  const d = ctx.decimals;
  const units = ctx.units || {};
  const items = [];
  const add = (label, value) => { if (trimmed(value)) items.push({ label, value }); };
  if (g.a > 0) add('Seite a', formatExact(g.a));
  if (g.b > 0) add('Seite b', formatExact(g.b));
  if (g.c > 0) add('Seite c', formatExact(g.c));
  // Winkel mit π (π/3 rad) so, wie getippt; sonst der Wert in seiner Einheit
  const givenAngle = (key) => {
    const unit = units[key] || 'Grad';
    const typed = trimmed(g[`${key}Text`]);
    if (typed && /π|pi/i.test(typed)) {
      const symbol = shortSymbol(unit);
      return symbol ? `${typed} ${symbol}` : typed;
    }
    return exactAngleText(g[key], unit, d);
  };
  if (g.alpha > 0) add('Winkel α', givenAngle('alpha'));
  if (g.beta > 0) add('Winkel β', givenAngle('beta'));
  if (g.gamma > 0) add('Winkel γ', givenAngle('gamma'));
  if (g.heightA > 0) add('Höhe zu a', formatExact(g.heightA));
  if (g.heightB > 0) add('Höhe zu b', formatExact(g.heightB));
  if (g.heightC > 0) add('Höhe zu c', formatExact(g.heightC));
  if (g.area > 0) add('Fläche F', formatExact(g.area));
  if (g.perimeter > 0) add('Umfang U', formatExact(g.perimeter));
  if (g.semiperimeter > 0) add('s = U/2', formatExact(g.semiperimeter));
  const inLabels = { r: 'Inkreis r', d: 'Inkreis dᵢ', u: 'Inkreis Uᵢ', f: 'Inkreis Fᵢ' };
  const circumLabels = { R: 'Umkreis R', d: 'Umkreis dᵤ', u: 'Umkreis Uᵤ', f: 'Umkreis Fᵤ' };
  if (inLabels[g.inradiusSourceKind]) add(inLabels[g.inradiusSourceKind], formatExact(g.inradiusSourceValue));
  if (circumLabels[g.circumradiusSourceKind]) add(circumLabels[g.circumradiusSourceKind], formatExact(g.circumradiusSourceValue));
  return items;
}

// ---------- Ablauf der Rechnung (OrderedSolutionStepsHtml) als Liste von Schritten ----------

function angleInputNeedsNormalizationStep(unit) {
  return Boolean(unit) && unit !== 'Grad';
}

// AngleNormalizationTimelineFormula: { symbolic, substituted } oder null
function angleNormalizationTimelineFormula(ctx) {
  const g = ctx.given || {};
  const units = ctx.units || {};
  const d = ctx.decimals;
  const input = escapeTexText(t('converter.input'));
  const symbolic = [];
  const substituted = [];
  for (const [key, name] of [['alpha', '\\alpha'], ['beta', '\\beta'], ['gamma', '\\gamma']]) {
    if (g[key] > 0 && angleInputNeedsNormalizationStep(units[key])) {
      symbolic.push(`${name}_{\\text{${input}}}\\rightarrow${name}`);
      substituted.push(`${name}=${exactAngleTex(g[key], units[key], d)}${resultAngleDegreesTex(g[key], d)}`);
    }
  }
  if (!symbolic.length) return null;
  return {
    symbolic: `\\begin{aligned}${symbolic.join('\\\\')}\\end{aligned}`,
    substituted: `\\begin{aligned}${substituted.join('\\\\')}\\end{aligned}`,
  };
}

function shouldSkipCoreOnlyTimelineStep(stepText, ctx) {
  if (!ctx.coreOnly) return false;
  const g = ctx.given || {};
  const value = trimmed(stepText);
  if (has(value, 'Umfang U aus den drei Seiten') && !(g.perimeter > 0)) return true;
  if (has(value, 'Halbumfang s aus den drei Seiten') && !(g.semiperimeter > 0)) return true;
  if (has(value, 'Fläche F mit Heron') && !(g.area > 0)) return true;
  if (has(value, 'Inkreisradius r aus Fläche F und Halbumfang s') && !(g.inradius > 0)) return true;
  if (has(value, 'Höhe zu a aus Fläche F und Seite a') && !(g.heightA > 0) && !(g.area > 0)) return true;
  if (has(value, 'Höhe zu b aus Fläche F und Seite b') && !(g.heightB > 0) && !(g.area > 0)) return true;
  if (has(value, 'Höhe zu c aus Fläche F und Seite c') && !(g.heightC > 0) && !(g.area > 0)) return true;
  return false;
}

const record = (title, detail = '', symbolicFormula = '', substitutedFormula = '') => ({ title, detail, symbolicFormula, substitutedFormula });

export function orderedSolutionSteps(solution, parseLog, ctx, rawSteps = '') {
  const g = ctx.given || {};
  const d = ctx.decimals;
  const steps = [];
  if (trimmed(parseLog)) {
    const f = angleNormalizationTimelineFormula(ctx);
    steps.push(f ? record('Winkelangaben normalisieren', parseLog, f.symbolic, f.substituted) : record('Winkelangaben normalisieren', parseLog));
  }
  if (g.semiperimeter > 0 && (!(g.perimeter > 0) || ctx.manualPerimeterSourceKind === 's')) {
    let semiperimeter = g.semiperimeter;
    if (ctx.manualPerimeterSourceKind === 's' && ctx.manualPerimeterSourceValue > 0) semiperimeter = ctx.manualPerimeterSourceValue;
    steps.push(record('Halbumfang in Umfang umrechnen', 'Der Solver arbeitet intern bei Umfangsbeziehungen mit U.', 'U=2s',
      `U=2\\cdot ${exactSideTex(semiperimeter)}${resultSideTex(2 * semiperimeter, d)}`));
  }
  const inSource = exactSideTex(g.inradiusSourceValue);
  const inRadius = resultSideTex(g.inradius, d);
  switch (g.inradiusSourceKind) {
    case 'd': steps.push(record('Inkreisradius normalisieren', 'Aus dem eingegebenen Inkreisdurchmesser wird r gebildet.', 'r=\\frac{d_i}{2}', `r=\\frac{${inSource}}{2}${inRadius}`)); break;
    case 'u': steps.push(record('Inkreisradius normalisieren', 'Aus dem eingegebenen Inkreisumfang wird r gebildet.', 'r=\\frac{U_i}{2\\pi}', `r=\\frac{${inSource}}{2\\pi}${inRadius}`)); break;
    case 'f': steps.push(record('Inkreisradius normalisieren', 'Aus der eingegebenen Inkreisfläche wird r gebildet.', 'r=\\sqrt{\\frac{F_i}{\\pi}}', `r=\\sqrt{\\frac{${inSource}}{\\pi}}${inRadius}`)); break;
    default: break;
  }
  const circumSource = exactSideTex(g.circumradiusSourceValue);
  const circumRadius = resultSideTex(g.circumradius, d);
  switch (g.circumradiusSourceKind) {
    case 'd': steps.push(record('Umkreisradius normalisieren', 'Aus dem eingegebenen Umkreisdurchmesser wird R gebildet.', 'R=\\frac{d_u}{2}', `R=\\frac{${circumSource}}{2}${circumRadius}`)); break;
    case 'u': steps.push(record('Umkreisradius normalisieren', 'Aus dem eingegebenen Umkreisumfang wird R gebildet.', 'R=\\frac{U_u}{2\\pi}', `R=\\frac{${circumSource}}{2\\pi}${circumRadius}`)); break;
    case 'f': steps.push(record('Umkreisradius normalisieren', 'Aus der eingegebenen Umkreisfläche wird R gebildet.', 'R=\\sqrt{\\frac{F_u}{\\pi}}', `R=\\sqrt{\\frac{${circumSource}}{\\pi}}${circumRadius}`)); break;
    default: break;
  }

  let usedStructuredTrace = false;
  if (solution && Array.isArray(solution.traceSteps) && solution.traceSteps.length) {
    for (const stepInfo of solution.traceSteps) {
      if (!stepInfo) continue;
      const title = cleanSolverStepText(stepInfo.title);
      if (!title || shouldSkipCoreOnlyTimelineStep(title, ctx)) continue;
      steps.push(record(title, stepInfo.detail || '', stepInfo.symbolicFormula || '', stepInfo.substitutedFormula || ''));
    }
    usedStructuredTrace = true;
  }
  const solverSteps = solution ? String(solution.steps ?? '') : String(rawSteps ?? '');
  if (!usedStructuredTrace && trimmed(solverSteps)) {
    for (const rawLine of solverSteps.replace(/\r\n|\r/g, '\n').split('\n')) {
      const line = cleanSolverStepText(rawLine);
      if (line && !shouldSkipCoreOnlyTimelineStep(line, ctx)) steps.push(record(line));
    }
  }
  if (solution && solution.success && !ctx.coreOnly) {
    for (const stepInfo of derivedValueFormulaSteps(solution, d)) {
      if (stepInfo) steps.push({ ...record(stepInfo.title, 'Zusatzwert aus dem vollständigen Dreieck berechnet.', stepInfo.symbolicFormula, stepInfo.substitutedFormula), derived: true });
    }
  }
  if (!steps.length) {
    if (!solution) steps.push(record('Kein eindeutiger Rechenweg', 'Aus den verwertbaren Angaben konnte kein vollständiges Dreieck aufgebaut werden.'));
    else if (!solution.success) steps.push(record('Kein eindeutiger Rechenweg', 'Der Rechenkern konnte die Angaben nicht zu einem vollständigen Dreieck auflösen.'));
    else steps.push(record('Direkt lösbar', 'Die eingegebenen Werte reichen unmittelbar für den gewählten Dreiecksfall.'));
  }
  return steps;
}

// ---------- Darstellung eines Schritts im Web-Stil ----------

// Formel an den „=“ der obersten Ebene teilen (nicht in {…}, nicht in \left( … \right))
function splitTopLevel(source, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') { i++; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === separator && depth === 0) {
      parts.push(source.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(source.slice(start));
  return parts;
}

const PLAIN_VALUE = /^\s*(?:\\text\{[^{}]*\}|[-+−]?[\d.,'’]+)\s*(?:\^\{?\\circ\}?)?\s*(?:\\,?\s*\\text\{[^{}]*\})?\s*$/;
const PLAIN_SYMBOL = /^\s*(?:\\?[A-Za-z]+(?:_\{?[A-Za-z0-9]+\}?)?|\\(?:alpha|beta|gamma))\s*$/;

// Ergebnis eines Schritts: „c = 5.000“ aus „c=\sqrt{…}=\text{5.000}“; null, wenn die Formel kein einfaches
// Ergebnis hat (mehrzeilig, Vergleich, Folgerung)
export function resultOfFormula(substituted) {
  // „\approx“ vor dem Ergebnis (gerundet, Prüfrunde 05.12.) trennt wie „=“; approx merkt sich, welches Zeichen
  // vor dem Ergebnis steht
  const source = trimmed(substituted).replace(/\\approx\s*/g, '≈');
  if (!source || source.includes('\\\\') || source.includes('aligned') || /\\Rightarrow|<|>|\\le(?![a-z])|\\leq|\\ge(?![a-z])|\\geq|\\neq/.test(source)) return null;
  // Mehrere Angaben in einer Zeile („S=…,\quad P=…,\quad b=…=9.131“): das Ergebnis gehört zum letzten Teil,
  // sonst stünde neben dem Titel „S = 9.131“. Die ganze Zeile bleibt dann sichtbar (onlyResult false).
  const segments = splitTopLevel(source, ',').map((part) => part.replace(/^\s*\\quad\s*/, ''));
  const lastSegment = segments.length > 1 ? segments[segments.length - 1] : source;
  const parts = splitTopLevel(lastSegment, '=').flatMap((part) => splitTopLevel(part, '≈'));
  if (parts.length < 2) return null;
  const lhs = parts[0].trim();
  const value = parts[parts.length - 1].trim();
  if (!PLAIN_SYMBOL.test(lhs) || !PLAIN_VALUE.test(value) || value.includes('≈')) return null;
  const approx = lastTopLevelSeparator(lastSegment, '=≈') === '≈';
  return { lhs, value, approx, onlyResult: segments.length === 1 && parts.length === 2 };
}

function lastTopLevelSeparator(source, separators) {
  let depth = 0;
  let found = '';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') { i++; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (depth === 0 && separators.includes(ch)) found = ch;
  }
  return found;
}

// Prüfrunde 2 (TB2-16): „⇒ Ergebnis“ bricht nicht um („… = 74 ⇒“ | „spitzwinklig“); \mathrel hält Pfeil und Wort
// zusammen, der Abstand bleibt wie bei einem einzelnen Pfeil
const keepConclusion = (source) => String(source).replace(/\\Rightarrow\s*(\\text\{[^{}]*\})/g, '\\mathrel{\\Rightarrow $1}');

// Prüfrunde 2 (TB2-13): Brüche in den Formelzeilen in voller Grösse (\dfrac statt \frac; im Textstil waren Zähler und
// Nenner die kleinste Schrift der Seite). Ein Bruch in Zähler oder Nenner eines anderen bleibt \frac, sonst wird die
// Zeile übermässig hoch.
export function displayFractions(source) {
  const s = String(source);
  let out = '';
  let depth = 0;
  let pendingAt = -1;
  let pending = 0;
  const fracGroups = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const word = (/^\\(?:[a-zA-Z]+|.)/.exec(s.slice(i)) || ['\\'])[0];
      if (word === '\\frac') {
        out += fracGroups.length ? word : '\\dfrac';
        pendingAt = depth;
        pending = 2;
      } else {
        out += word;
      }
      i += word.length - 1;
      continue;
    }
    if (c === '{') {
      if (pending > 0 && depth === pendingAt) {
        fracGroups.push(depth);
        pending--;
      }
      depth++;
    } else if (c === '}') {
      depth--;
      if (fracGroups.length && fracGroups[fracGroups.length - 1] === depth) fracGroups.pop();
    }
    out += c;
  }
  return out;
}

// TeX einer Formelzeile des Lösungswegs (auch im Winkelumrechner)
export const stepTex = (source) => tex(displayFractions(keepConclusion(formula(source))));
const texHtml = stepTex;

// Nur Web (Prüfrunde 2, X-8 und TB2-8): Titel als Stichwort, der Rest als graue Hinweiszeile – „Seite c“ und darunter
// „über Sinussatz“ statt „Seite c über Sinussatz berechnet.“; einheitlich ohne Schlusspunkt. Nur die Anzeige:
// Schlüssel, „Warum?“-Boxen und Tests arbeiten weiter mit dem deutschen Titel des Rechenkerns.
export function stepTitleParts(title) {
  const shown = trimmed(auto(title));
  const match = text(
    /^(.+?) ((?:aus|über|mit|als) .+?)(?: berechnet)?\.?$/.exec(shown),
    /^(.+?) (?:calculated )?((?:from|via|with|as) .+?)\.?$/.exec(shown),
  );
  // „SSA: …“ heisst auf Deutsch wie in der Beispielauswahl „SSW“
  const keyword = (match ? match[1] : shown.replace(/\.$/, '')).replace(/^SSA:/, text('SSW:', 'SSA:'));
  return { keyword, hint: match ? match[2] : '' };
}

// TeX der Formelzeilen in der Form, in der KaTeX es als Annotation ablegt (Quelle für termsBox)
const texAnnotations = (sources) => sources.filter(Boolean)
  .map((source) => `<annotation encoding="application/x-tex">${html(formula(source))}</annotation>`).join('');

// Ein Schritt mit Nummer, Titel (übersetzt), Erklärung (nur Erklärt/aufgeklappt), allgemeiner Formel (nicht im
// Prüfungsmodus), eingesetzter Formel und Ergebnis (in der Übersicht neben dem Titel). x: Zusammenhang für die
// „Warum?“-Box (explainContext); ohne x bzw. ausserhalb der Stufe „Erklärt“ keine Box. seenWhy: Titel der Boxen, die
// in dieser Gruppe von Zusatzwerten schon stehen (Prüfrunde 2, TB2-8: „Welche Kreisformel?“ nur einmal).
export function stepHtml(number, item, x = null, seenWhy = null) {
  const key = keyAttributes(item.title, item.symbolicFormula, item.substitutedFormula);
  const symbolic = trimmed(item.symbolicFormula);
  const substituted = trimmed(item.substitutedFormula);
  let body = '';
  // Zusatzwerte: der gemeinsame Satz steht einmal über der Gruppe (stepsHtml)
  if (trimmed(item.detail) && !item.derived) body += note(multiline(auto(item.detail)));
  if (symbolic) body += `<div class="sol-eq sol-symbolic">${texHtml(symbolic)}</div>`;
  // Prüfrunde 2 (Restpunkte): Die „≈“ der Formeln hat relation() (shared/steps.js) im Rechenkern gesetzt, meist schon
  // beim Rechnen. Hier, beim Aufbau des Lösungswegs, bekommt relation() dieselben Zahlen noch einmal: So zählt jedes
  // gezeigte „≈“ für den gemeinsamen Hinweis (roundingNote in renderOutput), ein „≈“ in einer „Warum?“-Box nicht.
  for (const source of [symbolic, substituted]) {
    for (const [calc, shown] of traceApproxRelations(source)) relation(calc, shown);
  }
  if (substituted) {
    const result = resultOfFormula(substituted);
    // Prüfrunde 2 (TB2-8): Steht das Ergebnis am Ende der Einsetzzeile, ist es dort doppelt unterstrichen; „Prüfung“
    // und der Druck zeigen dann die grüne Ergebniszeile nicht noch einmal (tb-res-dup, css/trigobro.css)
    const final = Boolean(result && !result.onlyResult && substituted.endsWith(result.value));
    if (!result || !result.onlyResult) {
      const source = final ? `${substituted.slice(0, substituted.length - result.value.length)}${underlined(result.value)}` : substituted;
      body += `<div class="sol-eq${final ? ' tb-eq-final' : ''}">${texHtml(source)}</div>`;
    }
    if (result) body += `<div class="sol-res${final ? ' tb-res-dup' : ''}">${texHtml(`${result.lhs}${result.approx ? '\\approx ' : '='}${underlined(result.value)}`)}</div>`;
  }
  if (x) {
    // Stufe „Erklärt“: Erklärsatz (sofern der Schritt nicht schon einen Hinweis aus dem Rechenkern hat; das Protokoll
    // beim Umrechnen der Winkel zählt nicht als Erklärung), dann die Box
    // „Begriffe“ mit den Formelzeichen, die in diesem Lösungsweg zum ersten Mal vorkommen. Die Box liest das TeX der
    // Formeln selbst (wie die KaTeX-Annotation), damit sie auch ohne KaTeX (Node, Tests) gleich ausfällt.
    if (!(trimmed(item.detail) && !item.derived) || explainKind(item, x) === 'units') body += explainSentence(item, x);
    if (x.terms) body += termsBox(texAnnotations([symbolic, substituted]), x.terms, TRIGO_TERMS);
    let box = explainStep(item, x);
    const boxTitle = (/<summary[^>]*>([\s\S]*?)<\/summary>/.exec(box) || [])[1] || '';
    if (seenWhy && item.derived && boxTitle) {
      if (seenWhy.has(boxTitle)) box = '';
      else seenWhy.add(boxTitle);
    }
    body += box;
  }
  const title = stepTitleParts(item.title);
  const head = step(number, html(title.keyword), html(title.hint), body);
  return head.replace('<section class="sol-step">', `<section class="sol-step ${key.theme}${item.derived ? ' sol-derived' : ''}"${key.attrs}${key.style}>`);
}

// Nur Web (Prüfrunde 05.12., TB-26): aufeinanderfolgende Zusatzwerte (Umfang bis Kreisflächen) in einer Gruppe; der
// Ausdruck setzt sie zweispaltig. Prüfrunde 2 (TB2-8): Die Gruppe hat eine Zwischenüberschrift; der Satz „Zusatzwert
// aus dem vollständigen Dreieck berechnet.“ steht nicht mehr bei jedem Schritt, gleiche „Warum?“-Boxen nur einmal.
function stepsHtml(items, start = 1, x = null) {
  let out = '';
  let group = '';
  const seenWhy = new Set();
  const closeGroup = () => {
    if (group) out += `<h4 class="sol-sub tb-derived-head">${html(text('Zusatzwerte aus dem vollständigen Dreieck', 'Derived values from the complete triangle'))}</h4><div class="tb-derived">${group}</div>`;
    group = '';
  };
  items.forEach((item, i) => {
    const itemHtml = stepHtml(start + i, item, x, seenWhy);
    if (item.derived) {
      group += itemHtml;
      return;
    }
    closeGroup();
    out += itemHtml;
  });
  closeGroup();
  return out;
}

// Zusammenhang für die „Warum?“-Boxen eines Abschnitts (null ausserhalb der Stufe „Erklärt“). terms: Formelzeichen,
// die in diesem Lösungsweg schon in einer Box „Begriffe“ stehen (renderOutput legt die Menge an; extra kann sie für
// einen eigenen Lösungsweg ersetzen)
export function explainContext(ctx, section, solution = null, extra = {}) {
  if (!ctx || !ctx.explain) return null;
  return {
    section,
    solution,
    given: ctx.given || {},
    units: ctx.units || {},
    decimals: ctx.decimals,
    right: Boolean(ctx.right),
    coreOnly: Boolean(ctx.coreOnly),
    manualPerimeterSourceValue: ctx.manualPerimeterSourceValue || 0,
    terms: ctx.seenTerms || null,
    ...extra,
  };
}

function givenGridHtml(ctx) {
  const items = givenInputs(ctx);
  if (!items.length) return `<p class="tb-empty">${html(auto('Keine Eingaben vorhanden.'))}</p>`;
  return `<div class="tb-given">${items.map((item) => {
    const key = keyAttributes(item.label, '', '');
    return `<div class="tb-given-item ${key.theme}"${key.attrs}${key.style}><span class="tb-given-label">${html(auto(item.label))}</span><span class="tb-given-value">${html(item.value)}</span></div>`;
  }).join('')}</div>`;
}

// Winkel im Ergebnis: Zahl und Einheit wie im Lösungsweg (Grad direkt angehängt, gon/rad mit schmalem Abstand)
const RESULT_ANGLES = { 'Winkel Alpha': ['alpha', '\\alpha', 'α'], 'Winkel Beta': ['beta', '\\beta', 'β'], 'Winkel Gamma': ['gamma', '\\gamma', 'γ'] };

function resultGridHtml(solution, ctx) {
  const d = ctx.decimals;
  const units = ctx.units || {};
  const items = resultFormulaSteps(solution, d,
    angleResultText(solution.alpha, units.alpha || 'Grad', d),
    angleResultText(solution.beta, units.beta || 'Grad', d),
    angleResultText(solution.gamma, units.gamma || 'Grad', d),
    Boolean(ctx.coreOnly));
  return `<div class="tb-result-grid">${items.filter(Boolean).map((item) => {
    const angle = RESULT_ANGLES[item.title];
    const value = angle
      ? `${angle[1]}=${angleValueTex(solution[angle[0]], units[angle[0]] || 'Grad', d)}`
      : trimmed(item.substitutedFormula) ? item.substitutedFormula : item.symbolicFormula;
    const source = resultSourceForLabel(item.title, ctx.given);
    const key = keyAttributes(item.title, value, '');
    // reiner Text (Dreiecksart) als Text, damit er umbrechen kann
    const plain = /^\s*\\text\{([^{}]*)\}\s*$/.exec(formula(value));
    const valueHtml = plain ? `<span class="tb-value-text">${html(plain[1])}</span>` : texHtml(value);
    // Prüfrunde 2 (TB2-14): „Winkel α“ wie im Lösungsweg (die Schlüssel bleiben beim Titel „Winkel Alpha“)
    const label = angle ? text(`Winkel ${angle[2]}`, `Angle ${angle[2]}`) : auto(item.title);
    return `<div class="tb-result-item ${key.theme}${plain ? ' is-text' : ''}"${key.attrs}${key.style}><div class="tb-label-row"><span>${html(label)}</span>`
      + `<span class="tb-badge ${resultSourceClass(source)}">${html(sourceLabelText(source))}</span></div>`
      + `<div class="tb-value">${valueHtml}</div></div>`;
  }).join('')}</div>`;
}

function statusGridHtml(cards) {
  return `<div class="tb-status-grid">${cards.map((c) => `<div class="tb-status-card ${c.cls}"><div class="tb-status-title">${html(auto(c.title))}</div>`
    + `<div class="tb-status-value">${html(auto(c.value))}</div>${trimmed(c.detail) ? `<div class="tb-status-detail">${html(c.localized ? c.detail : auto(c.detail))}</div>` : ''}</div>`).join('')}</div>`;
}

function infoNoteHtml(title, detail, cls) {
  return `<div class="tb-note ${cls}"><strong>${html(auto(title))}</strong>${trimmed(detail) ? `<div>${multiline(auto(detail))}</div>` : ''}</div>`;
}

function partHtml(title, section, inner) {
  return `<div data-section="${section}"><h3 class="sol-part tb-part">${html(title)}</h3>${inner}</div>`;
}

function detailsHtml(title, section, inner, extraClass = '') {
  if (!trimmed(inner)) return '';
  return `<details class="tb-section ${extraClass}" data-section="${section}"><summary>${html(title)}</summary>${inner}</details>`;
}

function classificationHtml(solution, ctx) {
  return `<p class="tb-kind">${html(auto('Dreieck'))}: <strong>${html(auto(solution.triangleKind))}</strong></p>`;
}

function classificationStepsHtml(solution, ctx) {
  const items = classificationFormulaSteps(solution, ctx.decimals).filter(Boolean)
    .map((s) => record(s.title, '', s.symbolicFormula, s.substitutedFormula));
  return items.length ? stepsHtml(items, 1, explainContext(ctx, 'classification', solution)) : '';
}

// Kasten über dem Ergebnis (ShowSolutionOutput). Nur Web (Prüfrunde 2, TB2-14): ein Satz statt „Berechenbar“ mit
// Programmierersprache und eigener Fallzeile; zwei Lösungen nennt nur der gelbe Hinweis darunter.
function solvedNoteHtml(solution, ctx) {
  const sentence = caseSentence(solution.caseName, ctx.coreOnly);
  return `<div class="tb-note is-ok is-inline"><strong>${html(text('Lösbar.', 'Solvable.'))}</strong>${sentence ? ` ${html(sentence)}` : ''}</div>`;
}

// Hinweis zur Rundung über dem Ablauf (nur Web): Die Schritte rechnen mit den ungerundeten Zwischenwerten, angezeigt
// sind gerundete – sonst wirkt z. B. „F = 6 · 7.6 / 2 = 22.801“ falsch. Im Prüfungsmodus (und in dessen Druck)
// ausgeblendet (css/trigobro.css). Prüfrunde 2 (X-4): „≈“ erklärt der gemeinsame Hinweis oben (shared/steps.js,
// roundingNote).
function unroundedNoteHtml() {
  return `<p class="tb-round-note">${html(text(
    'Gerechnet wird mit ungerundeten Werten. Eingaben stehen so da, wie sie eingegeben wurden, Zwischenwerte mit zwei Stellen mehr als das Ergebnis.',
    'The calculation uses unrounded values. Inputs are shown as entered, intermediate values with two more digits than the result.',
  ))}</p>`;
}

function matrixDetailsHtml(cards, open) {
  return `<details class="tb-more"${open ? ' open' : ''}><summary>${html(text('Lage der Angaben', 'Overview of the inputs'))}</summary>${statusGridHtml(cards)}</details>`;
}

// ---------- Karten ----------

const EMPTY_SOLUTION = () => `<p class="tb-empty">${html(text(
  'Noch keine Berechnung. Gib die bekannten Werte in der Eingabe ein – gerechnet wird, sobald sie reichen.',
  'No calculation yet. Enter the known values – the calculation follows as soon as they suffice.',
))}</p>`;

function renderSolutionOutput(output, ctx) {
  const solution = output.solution;
  const d = ctx.decimals;
  // Ergebnis-Kopf
  let summary = '<div class="tb-stack">';
  summary += solvedNoteHtml(solution, ctx);
  if (solution.alternativeSolution) {
    // Nur Web (Prüfrunde 05.12., TB-7): Auf Papier kann man nicht umschalten; der Ausdruck hängt die andere Lösung an.
    // Prüfrunde 2 (TB2-14): am Bildschirm nennt nur der gelbe Hinweis die zweite Lösung (keine Zeile „Aktiv: …“ mehr)
    summary += `<p class="tb-case tb-print-only">${html(text(`Es gibt zwei Lösungen. Hier steht Lösung ${solution.solutionIndex}; Lösung ${solution.alternativeSolution.solutionIndex} folgt vollständig am Ende.`,
      `There are two solutions. This is solution ${solution.solutionIndex}; solution ${solution.alternativeSolution.solutionIndex} follows in full at the end.`))}</p>`;
  }
  if (trimmed(solution.ambiguousMessage)) {
    // Prüfrunde 2 (TB2-14): auf Deutsch heisst der Fall wie in der Auswahl und im Kasten darüber „SSW“
    const ambiguityText = text(String(solution.ambiguousMessage).replace(/\bSSA-Lösung/g, 'SSW-Lösung'), auto(solution.ambiguousMessage));
    const ambiguity = html(ambiguityText) + (solution.alternativeSolution
      ? `<span class="tb-screen-only">${html(text(' Mit „Lösung 1 / Lösung 2“ beim Ergebnis kannst du zwischen den Lösungen wechseln.', ' Use “Solution 1 / Solution 2” next to the result to switch between the solutions.'))}</span>`
      : html(auto(' Der Solver hat hier aber keine zweite vollständige passende Lösung gespeichert; es ist nur ein Hinweis auf eine mögliche Mehrdeutigkeit.')));
    summary += `<p class="tb-warning"><strong>${html(text('Hinweis:', 'Note:'))}</strong> ${ambiguity}</p>`;
  }
  summary += matrixDetailsHtml(solverMatrix(solution, '', ctx.given), false);
  summary += '</div>';

  // Ergebnis
  let result = resultGridHtml(solution, ctx);
  const other = solution.alternativeSolution;
  if (other) {
    result += `<p class="tb-other">${html(text('Andere Lösung', 'Other solution'))}: a = ${html(formatMeasure(other.a, d))}, b = ${html(formatMeasure(other.b, d))}, `
      + `c = ${html(formatMeasure(other.c, d))}<button type="button" class="small" data-solution="${other.solutionIndex}">${html(t('toolbar.solution'))} ${other.solutionIndex}</button></p>`;
  }

  // Lösungsweg
  const steps = orderedSolutionSteps(solution, output.parseLog, ctx);
  let body = partHtml(t('section.given'), 'given', givenGridHtml(ctx));
  body += partHtml(t('section.calculation'), 'calculation', unroundedNoteHtml() + stepsHtml(steps, 1, explainContext(ctx, 'calculation', solution)));
  const classification = classificationStepsHtml(solution, ctx);
  if (classification) body += partHtml(text('Dreiecksart', 'Triangle type'), 'classification', classification);
  if (!ctx.coreOnly) {
    const extra = additionalFormulaSteps(solution, d).filter(Boolean).map((s) => record(s.title, s.detail || '', s.symbolicFormula, s.substitutedFormula));
    body += detailsHtml(t('section.extra_formulas'), 'formulas', stepsHtml(extra, 1, explainContext(ctx, 'formulas', solution)));
  }
  if (other) {
    // eigener Lösungsweg: die Begriffe stehen darin noch einmal beim ersten Vorkommen
    const otherSteps = stepsHtml(orderedSolutionSteps(other, '', ctx), 1, explainContext(ctx, 'other', other, { terms: new Set() }));
    // Nur Web (Prüfrunde 05.12., TB-7): Ergebnis vor dem Rechenweg wie oben bei Lösung 1; die Skizze setzt app.js vor
    // dem Druck in .tb-print-figure (am Bildschirm leer)
    const otherInner = `<div data-section="other"><div class="tb-print-figure" data-other-figure></div>${resultGridHtml(other, ctx)}${otherSteps}${classificationHtml(other, ctx)}</div>`;
    body += detailsHtml(`${t('section.other_solution')} (${t('toolbar.solution')} ${other.solutionIndex})`, 'other', otherInner);
  }
  return { summary, result, solution: body, showResult: true };
}

function failureExplanation(message, ctx) {
  const g = ctx.given || {};
  const steps = failureFormulaSteps(message, ctx.decimals, g.inradius || 0, g.circumradius || 0, g.perimeter || 0, g.semiperimeter || 0,
    g.area || 0, g.a || 0, g.b || 0, g.c || 0).filter(Boolean);
  // Nur Web (Prüfrunde 05.12., TB-16): keine Zeile „Warum: …“ mehr. Sie wiederholte wörtlich die Meldung, die
  // schon in der Karte darüber steht; die Gründe stehen in „Widerspruch prüfen“ bzw. in den Boxen der Stufe „Erklärt“.
  const warning = '';
  const advice = `<p class="tb-advice"><strong>${html(auto('Nächster sinnvoller Schritt:'))}</strong> ${html(auto(failureAdvice(message, g)))}</p>`;
  return { warning, advice, steps: steps.map((s) => record(s.title, s.detail || '', s.symbolicFormula, s.substitutedFormula)) };
}

function renderFailureOutput(output, ctx) {
  const message = String(output.message ?? '');
  const solution = output.solution || null;
  const title = has(message, 'nicht eindeutig') || has(message, 'mehrere') ? 'Nicht eindeutig lösbar' : 'Nicht lösbar';
  const explanation = failureExplanation(message, ctx);
  let summary = '<div class="tb-stack">';
  // Prüfrunde 2 (X-5): roter Kasten wie in den Statik-Apps, Titel und Meldung als ein Satz
  summary += `<div class="sol-error tb-failure"><strong>${html(auto(title))}:</strong> ${multiline(auto(stripErrorPrefix(message)))}</div>`;
  summary += explanation.warning + explanation.advice;
  // Nur Web (Prüfrunde 05.12., TB-16): Bei einem Lesefehler (ungültige Zahl, negativ, 0) ist nichts gelesen; die
  // „Lage der Angaben“ zeigte dann „0 Seiten, 0 Winkel“ und noch einmal die Meldung.
  if (solution || String(output.rawSteps ?? '').trim()) summary += matrixDetailsHtml(solverMatrix(null, message, ctx.given), true);
  summary += '</div>';

  // Prüfrunde 3 (T2, T10): Bei einem Lesefehler ist nichts gelesen. „Gegeben: Keine Eingaben vorhanden.“ stimmte dann
  // nicht (andere Felder sind gültig), und Schritt 1 „Kein eindeutiger Rechenweg“ nannte einen falschen Grund.
  const readError = !solution && !String(output.rawSteps ?? '').trim();
  let body = readError ? '' : partHtml(t('section.given'), 'given', givenGridHtml(ctx));
  if (explanation.steps.length) body += partHtml(text('Widerspruch prüfen', 'Check the contradiction'), 'status', stepsHtml(explanation.steps, 1, explainContext(ctx, 'status', solution, { message })));
  const calculationSteps = readError
    ? [record('Eingabe prüfen', 'Gerechnet wird erst, wenn das rot markierte Feld einen gültigen Wert hat.')]
    : orderedSolutionSteps(solution, '', ctx, output.rawSteps || '');
  body += partHtml(t('section.calculation'), 'calculation', stepsHtml(calculationSteps, 1, explainContext(ctx, 'calculation', solution, { message })));
  let detailText = message;
  const rawSteps = solution ? String(solution.steps ?? '') : String(output.rawSteps ?? '');
  if (trimmed(rawSteps)) detailText += `\n${rawSteps}`;
  if (trimmed(detailText)) body += detailsHtml(t('section.details'), 'details', `<pre class="tb-pre">${html(auto(detailText))}</pre>`, 'tb-raw');
  return { summary, result: '', solution: body, showResult: false };
}

function renderPreviewOutput(output, ctx) {
  const groups = (output.groups || []).filter((group) => group && group.steps && group.steps.length);
  const summary = `<div class="tb-stack">${infoNoteHtml(text('Direktberechnung', 'Direct calculation'),
    'Direkte Werte berechnet. Für das ganze Dreieck ggf. weitere Angaben ergänzen.', 'is-preview')}</div>`;
  const sectionId = { Kreiswerte: 'circle', 'Direkte Werte': 'direct' };
  const body = groups.map((group) => {
    const section = sectionId[group.title] || 'direct';
    // Direktwerte: Werte aus der Vorschau, nicht aus einer früheren Rechnung
    const x = explainContext({ ...ctx, given: {} }, section, null, { values: group.values || {} });
    return partHtml(auto(group.title), section, stepsHtml(group.steps, 1, x));
  }).join('');
  return { summary, result: '', solution: body || EMPTY_SOLUTION(), showResult: false };
}

// HTML der Karten: { summary, result, solution, showResult }
export function renderOutput(output, ctx) {
  const kind = output && output.kind;
  const context = ctx || {};
  const render = { solution: output && output.solution ? renderSolutionOutput : null, failure: renderFailureOutput, preview: renderPreviewOutput }[kind];
  if (!render) return { summary: '', result: '', solution: EMPTY_SOLUTION(), showResult: false };
  // Prüfrunde 2 (X-4, Restpunkte): gemeinsamer Hinweis zu „≈“ (shared/steps.js) wie in den anderen Apps zuoberst im
  // Lösungsweg, unter dessen Kopf – nur wenn beim Aufbau ein „≈“ aus relation() entstand (stepHtml zählt mit)
  const mark = approxMark();
  // Stufe „Erklärt“: jedes Formelzeichen nur einmal je Lösungsweg in einer Box „Begriffe“
  const cards = render(output, context.explain ? { ...context, seenTerms: new Set() } : context);
  cards.solution = roundingNote(mark) + cards.solution;
  return cards;
}

// Text der Lösungsauswahl (SolutionMenuItemText)
export function solutionMenuItemText(solution, decimals) {
  if (!solution) return text('Keine Lösung', 'No solution');
  return `${t('toolbar.solution')} ${solution.solutionIndex}: a = ${formatMeasure(solution.a, decimals)}, b = ${formatMeasure(solution.b, decimals)}, c = ${formatMeasure(solution.c, decimals)}`;
}
