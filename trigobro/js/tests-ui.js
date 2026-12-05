// Tests der Oberfläche von TrigoBro Web (js/app.js, js/solution.js, js/explain.js, js/converter.js, js/examples.js),
// ohne Browser lauffähig (node tools/run-web-tests.mjs) und in tests.html. Die Logik des Desktop-Fensters
// (MainWindow) läuft hier mit einer Ansicht ohne DOM (NullView); geprüft werden die Beispiele, der Ablauf der Eingabe
// wie im Desktop (Direktwerte, Kreisgruppen, U↔s, Fehlerseite, Lösung 1/2), die gerundete Anzeige grau ergänzter
// Felder, die „Warum?“-Boxen der Stufe „Erklärt“ und das HTML der Karten in Deutsch und Englisch (deutsche Reste in
// der englischen Ausgabe sind Fehler).
import {
  MainWindow, NullView, inputNumberText, sanitizeModel, uiTextTable, FIELDS, autoFieldDisplayText, startupSequence,
  SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_STEP, clampSplit, parseSplit, splitFr, splitForKey, splitAt, decodeModel, modelFromData,
  splitBounds, effectiveSplit, SPLIT_SKETCH_MIN_PX, SPLIT_SOLUTION_MIN_PX,
} from './app.js';
import {
  renderOutput, keysForText, scrollKeysForText, themeClassForText, resultSourceForLabel, resultOfFormula, orderedSolutionSteps, givenInputs,
  failureAdvice, solverCaseExplanation,
} from './solution.js';
import { explainKind } from './explain.js';
import { convertAngle } from './converter.js';
import { EXAMPLES } from './examples.js';
import { fromRadians } from './angle.js';
import { setLanguage, currentLanguage, isUsingSystemLanguage, auto } from './i18n.js';
import { additionalFormulaSteps, classificationFormulaSteps, failureFormulaSteps } from './trig-core.js';
import { renderTriangleSvg } from './figure.js';

const TOLERANCE = 1e-4;
const ANGLES = new Set(['alpha', 'beta', 'gamma']);
const near = (actual, expected) => Number.isFinite(actual) && Math.abs(actual - expected) <= TOLERANCE * Math.max(1, Math.abs(expected));
const valueOf = (solution, key) => (ANGLES.has(key) ? fromRadians(solution[key], 'Grad') : solution[key]);
const fmt = (value) => (Number.isFinite(value) ? String(Math.round(value * 1e6) / 1e6) : String(value));

function windowFor(model) {
  const win = new MainWindow(new NullView());
  win.applyModel(model);
  return win;
}

function cardsHtml(win, explain = false) {
  const cards = renderOutput(win.output, { ...win.outputCtx, explain });
  return `${cards.summary}${cards.result}${cards.solution}`;
}

// „Warum?“-Boxen und Schritte im HTML
const whyBoxes = (html) => String(html).match(/<details class="why">[\s\S]*?<\/details>/g) || [];
const stepCount = (html) => (String(html).match(/<section class="sol-step[ "]/g) || []).length;

// Fenster für die Prüfungen der Oberfläche: alle Beispiele (mit Lösung 2), Direktwerte, Fehlerseiten, numerisch
function sampleWindows() {
  const list = [];
  for (const example of EXAMPLES) {
    list.push([example.id, windowFor(example.model)]);
    const second = windowFor(example.model);
    if (second.currentSolution && second.currentSolution.alternativeSolution) {
      second.selectSolutionIndex(second.currentSolution.alternativeSolution.solutionIndex);
      list.push([`${example.id} (Lösung 2)`, second]);
    }
  }
  const typed = (id, entries, calculate = true) => {
    const win = new MainWindow(new NullView());
    for (const [name, value] of entries) win.textChanged(name, value);
    if (calculate) win.calculate();
    list.push([id, win]);
  };
  typed('Vorschau Kreis + Seite', [['InputIncircleDiameter', '2'], ['InputSideA', '3']], false);
  typed('Vorschau drei Seiten', [['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5']], false);
  typed('Vorschau R < 2r', [['InputInradius', '2'], ['InputCircumradius', '3']], false);
  typed('Numerisch a, b, r', [['InputSideA', '3'], ['InputSideB', '4'], ['InputInradius', '1']]);
  typed('Fehler Winkelsumme', [['InputAngleAlpha', '100'], ['InputAngleBeta', '100'], ['InputSideA', '3']]);
  typed('Fehler SSW zu kurz', [['InputSideA', '2'], ['InputSideB', '8'], ['InputAngleAlpha', '60']]);
  typed('Fehler R < 2r', [['InputInradius', '2'], ['InputCircumradius', '3']]);
  typed('Fehler r, R nicht eindeutig', [['InputInradius', '1'], ['InputCircumradius', '3']]);
  typed('Fehler zu wenig', [['InputSideA', '3']]);
  typed('Fehler negative Seite', [['InputSideA', '-3']]);
  typed('Fehler Maximalwert', [['InputAngleAlpha', '500'], ['InputSideA', '3'], ['InputSideB', '4']]);
  typed('Fehler U und s', [['InputPerimeter', '10'], ['InputSemiperimeter', '6'], ['InputSideA', '3']]);
  typed('Hinweise', [['InputSideA', '5'], ['InputHeightA', '3']], false);
  return list;
}

// Schritte einer Ausgabe wie in den Karten (für die Art der „Warum?“-Box)
function outputSteps(win) {
  const out = win.output;
  const ctx = win.outputCtx;
  if (out.kind === 'solution') {
    const solution = out.solution;
    const items = [...orderedSolutionSteps(solution, out.parseLog, ctx), ...classificationFormulaSteps(solution, ctx.decimals)];
    if (!ctx.coreOnly) items.push(...additionalFormulaSteps(solution, ctx.decimals));
    if (solution.alternativeSolution) items.push(...orderedSolutionSteps(solution.alternativeSolution, '', ctx));
    return items.filter(Boolean).map((item) => [item, solution]);
  }
  if (out.kind === 'preview') return out.groups.flatMap((group) => group.steps.map((item) => [item, null]));
  if (out.kind === 'failure') {
    const g = ctx.given;
    const status = failureFormulaSteps(out.message, ctx.decimals, g.inradius || 0, g.circumradius || 0, g.perimeter || 0, g.semiperimeter || 0, g.area || 0, g.a || 0, g.b || 0, g.c || 0);
    return [...status, ...orderedSolutionSteps(out.solution || null, '', ctx, out.rawSteps || '')].filter(Boolean).map((item) => [item, out.solution || null]);
  }
  return [];
}

// Deutsche Wörter (Hinweis auf eine fehlende Übersetzung); Gross-/Kleinschreibung zählt, damit z. B. „GRAD“
// (Taschenrechner-Modus) oder englische Wörter nicht treffen
const GERMAN_RESIDUE = /(?<![\p{L}\p{N}])(?:der|die|das|und|nicht|ist|mit|aus|oder|über|für|von|zum|zur|dem|den|ein|eine|einen|wird|sind|gilt|auch|hier|Hier|Warum|Seite|Seiten|Winkel|Höhe|Höhen|Fläche|Umfang|Halbumfang|Inkreis|Umkreis|Dreieck|Dreiecks|Lösung|Eingabe|Ausgabe|gegeben|berechnet|Kontrolle|Typischer|Typische|Fehler|Gegenwinkel|Kathete|Katheten|Ankathete|Gegenkathete|Grad|Bogenmass|Radiant|Dezimalwert|Radiantwert|Schreibweise|Umrechnung|Normalisierte|möglich|eindeutig|klassisch|fehlende|gleichseitig|rechtwinklig|spitzwinklig|stumpfwinklig|ungleichseitig|gleichschenklig|Durchmesser|Kreis|Kreiswert|Neuminute|Neusekunde|Suche|Prüfungen|Runden)(?![\p{L}\p{N}])/gu;
// Eigennamen, die in beiden Sprachen gleich bleiben
const KNOWN_NAMES = ['Jeremy Meile', 'TrigoBro', 'StatiCulator', 'Heron', 'Pythagoras', 'Thales', 'Euler', 'KaTeX', 'Cloudflare', 'NATO'];

function germanResidues(textValue) {
  let value = String(textValue);
  for (const name of KNOWN_NAMES) value = value.split(name).join(' ');
  return [...new Set(value.match(GERMAN_RESIDUE) || [])];
}

// Text in \text{…} der Formeln (in Node setzt shared/steps.js Formeln als <code>)
function texTexts(html) {
  const out = [];
  for (const code of String(html).matchAll(/<code>([\s\S]*?)<\/code>/g)) {
    for (const part of code[1].matchAll(/\\text\{([^{}]*)\}/g)) out.push(part[1]);
  }
  return out.join(' · ');
}

// sichtbarer Text ohne Tags und ohne Formel-Quelltext (in Node setzt shared/steps.js Formeln als <code>)
function plainText(html) {
  return String(html)
    .replace(/<code>[\s\S]*?<\/code>/g, ' ')
    .replace(/<annotation[\s\S]*?<\/annotation>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function badTokens(html) {
  const found = [];
  if (/\bundefined\b/.test(html)) found.push('undefined');
  if (/\bNaN\b/.test(html)) found.push('NaN');
  if (/\[object /.test(html)) found.push('[object …]');
  if (/\bInfinity\b/.test(html)) found.push('Infinity');
  return found;
}

function exampleChecks() {
  const checks = [];
  for (const example of EXAMPLES) {
    let win;
    try {
      win = windowFor(example.model);
    } catch (error) {
      checks.push({ ok: false, text: `${example.id}: Absturz ${error && error.stack ? error.stack : error}` });
      continue;
    }
    const expect = example.expect;
    const solution = win.currentSolution;
    const success = Boolean(solution && solution.success);
    checks.push({ ok: success === expect.success, text: `${example.id}: ${expect.success ? 'lösbar' : 'nicht lösbar'} (Ausgabe ${win.output.kind}${win.output.kind === 'failure' ? `: ${win.output.message}` : ''})` });
    if (!expect.success) {
      checks.push({ ok: win.output.kind === 'failure' && win.status.level === 'error', text: `${example.id}: Fehlerseite und rote Statuszeile („${win.status.text}“)` });
      continue;
    }
    if (!success) continue;
    if (expect.solutions) {
      const count = solution.alternativeSolution ? 2 : 1;
      checks.push({ ok: count === expect.solutions, text: `${example.id}: ${expect.solutions} Lösung(en), gefunden ${count}` });
    }
    for (const [key, expected] of Object.entries(expect)) {
      if (['success', 'solutions', 'betaOther'].includes(key)) continue;
      const actual = valueOf(solution, key);
      checks.push({ ok: near(actual, expected), text: `${example.id}: ${key} = ${fmt(expected)} (ist ${fmt(actual)})` });
    }
    if (expect.betaOther !== undefined && solution.alternativeSolution) {
      const betas = [valueOf(solution, 'beta'), valueOf(solution.alternativeSolution, 'beta')].sort((x, y) => x - y);
      const wanted = [expect.beta, expect.betaOther].sort((x, y) => x - y);
      checks.push({ ok: near(betas[0], wanted[0]) && near(betas[1], wanted[1]), text: `${example.id}: β der beiden Lösungen ${wanted.map(fmt).join(' / ')} (ist ${betas.map(fmt).join(' / ')})` });
    }
    // Lösung in die Felder geschrieben: gegebene Werte schwarz, gerechnete grau
    const autoSides = ['InputSideA', 'InputSideB', 'InputSideC'].filter((name) => win.isAutoFilledInputField(name)).length;
    const givenSides = ['InputSideA', 'InputSideB', 'InputSideC'].filter((name) => example.model.fields[name] !== undefined).length;
    checks.push({ ok: autoSides === 3 - givenSides, text: `${example.id}: ${3 - givenSides} Seite(n) grau ergänzt (ist ${autoSides})` });
    checks.push({ ok: win.status.level === 'ok', text: `${example.id}: Statuszeile „Lösbar …“ (${win.status.text})` });
  }
  return checks;
}

function htmlChecks() {
  const checks = [];
  for (const language of ['de', 'en']) {
    setLanguage(language);
    for (const example of EXAMPLES) {
      let html = '';
      try {
        const win = windowFor(example.model);
        html = cardsHtml(win);
        // die zweite Lösung ebenfalls
        if (win.currentSolution && win.currentSolution.alternativeSolution) {
          win.selectSolutionIndex(win.currentSolution.alternativeSolution.solutionIndex);
          html += cardsHtml(win);
        }
      } catch (error) {
        checks.push({ ok: false, text: `${language} ${example.id}: Absturz ${error && error.stack ? error.stack : error}` });
        continue;
      }
      const bad = badTokens(html);
      checks.push({ ok: !bad.length && html.length > 200, text: `${language} ${example.id}: Lösungsweg-HTML ohne undefined/NaN${bad.length ? ` – gefunden: ${bad.join(', ')}` : ''}` });
    }
  }
  return checks;
}

// Deutsche Texte, die nur aus dieser Oberfläche stammen; im Englischen darf keiner davon stehen
const OWN_GERMAN = ['Lage der Angaben', 'Widerspruch prüfen', 'Dreiecksart', 'Andere Lösung', 'Beim Ergebnis zwischen', 'Noch keine Berechnung',
  'Direktberechnung', 'Hinweis:', 'Aktiv:', 'Fall:', 'Gegeben', 'Berechnung', 'Ergebnis', 'Lösung 1', 'Lösung 2', 'gegeben', 'berechnet',
  'abgeleitet', 'normalisiert', 'Eingabe normalisieren', 'Eingabe in Radiant', 'Radiant in Ausgabe', 'Ausgabe formatieren', 'Winkel eingeben',
  'Warum', 'Typischer Fehler', 'Kontrolle:', 'Hier:'];

function englishChecks() {
  const checks = [];
  // 1. jeder eigene Text hat eine englische Fassung
  const table = uiTextTable();
  const same = new Set(['Name', '◐ Auto']);
  const missing = Object.entries(table).filter(([, [de, en]]) => !String(en || '').trim() || (en === de && !same.has(de)));
  checks.push({ ok: !missing.length, text: `${Object.keys(table).length} Texte der Oberfläche mit englischer Fassung${missing.length ? ` – fehlt: ${missing.map(([key]) => key).join(', ')}` : ''}` });

  // 2. die ganze englische Ausgabe: Karten in Übersicht und Erklärt (mit Formeltexten), Statuszeilen, Beispiele,
  //    Winkelumrechner, Texte der Oberfläche und der Skizze
  setLanguage('en');
  const leftovers = new Map();
  const residues = new Map();
  const outputs = [];
  for (const [id, win] of sampleWindows()) {
    const overview = cardsHtml(win, false);
    const explained = cardsHtml(win, true);
    outputs.push([id, plainText(explained)]);
    outputs.push([`${id} (Formeln)`, texTexts(overview)]);
    outputs.push([`${id} (Statuszeile)`, auto(win.status.text)]);
    if (win.currentSolution) {
      const svg = renderTriangleSvg({ solution: win.currentSolution, showHints: true });
      outputs.push([`${id} (Skizze)`, plainText(svg.replace(/<title>/g, ' '))]);
    }
  }
  outputs.push(['Bereit', plainText(cardsHtml(new MainWindow(new NullView())))]);
  outputs.push(['Beispiele', EXAMPLES.map((e) => `${e.titleEn} – ${e.sourceEn}`).join(' · ')]);
  outputs.push(['Texte der Oberfläche', Object.values(uiTextTable()).map(([, en]) => en).join(' · ')]);
  const conversions = [['30', 'Grad', 'Radiant'], ['50', 'Gon', 'Grad, Minute, Sekunde'], ["30°15'20\"", 'Grad, Minute, Sekunde', 'Gon'],
    ['50g 20c', 'Gon, Neuminute, Neusekunde', 'Grad'], ['2*pi/3', 'Radiant', 'Umdrehung'], ['1', 'Umdrehung', 'NATO Mil'],
    ['abc', 'Radiant', 'Grad'], ["30°75'", 'Grad, Minute, Sekunde', 'Grad'], ['500', 'Grad', 'Gon'], ['', 'Grad', 'Gon']];
  for (const [input, from, to] of conversions) {
    const converted = convertAngle(input, from, to, 3);
    outputs.push([`Winkelumrechner ${input || '(leer)'} ${from} → ${to}`, `${plainText(converted.html)} · ${texTexts(converted.html)}`]);
  }
  for (const [id, textValue] of outputs) {
    const own = OWN_GERMAN.filter((word) => new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(textValue));
    if (own.length) leftovers.set(id, own);
    const words = germanResidues(textValue);
    if (words.length) residues.set(id, words);
  }
  checks.push({ ok: !leftovers.size, text: `Englische Ausgabe ohne deutsche Texte der Oberfläche${leftovers.size ? ` – gefunden: ${[...leftovers].map(([id, words]) => `${id}: ${words.join(', ')}`).join('; ')}` : ''}` });
  checks.push({
    ok: !residues.size,
    text: `Englische Ausgabe (${outputs.length} Teile: Karten, Formeln, Statuszeilen, Skizze, Beispiele, Umrechner) ohne deutsche Wörter ausser Eigennamen`
      + `${residues.size ? ` – gefunden: ${[...residues].map(([id, words]) => `${id}: ${words.join(', ')}`).join('; ')}` : ''}`,
  });

  // 3. Block „nur Web“ in i18n.js: zusammengesetzte Texte mit Werten; Deutsch bleibt unverändert
  const webTexts = [
    ['Beta:\nDezimalwert direkt aus Eingabe: 50\nGamma:\nRadiantwert mit π-Schreibweise: π/3 = 1.047198 rad',
      'Beta:\nDecimal value taken directly from the input: 50\nGamma:\nRadian value in π notation: π/3 = 1.047198 rad'],
    ['Fehler: Winkel Alpha ist ungültig. Der eingegebene Winkel (500) überschreitet den Maximalwert für Grad (360).',
      'Error: Angle Alpha is invalid. The entered angle (500) exceeds the maximum value for degrees (360).'],
    ['Noch hilfreich: klassisch: fehlende Seite/Winkel, Höhen: passenden Winkel oder alle drei Höhen',
      'Still useful: classic: a missing side or angle, heights: a matching angle or all three heights'],
    ['Inkreisradius aus Durchmesser', 'Incircle radius from the diameter'],
  ];
  const wrong = webTexts.filter(([de, en]) => auto(de) !== en);
  checks.push({ ok: !wrong.length, text: `Übersetzungen nur Web (Protokoll des Winkelparsers, Maximalwert, „Noch hilfreich“, Kreistitel)${wrong.length ? ` – falsch: ${wrong.map(([de]) => `${JSON.stringify(de)} → ${JSON.stringify(auto(de))}`).join('; ')}` : ''}` });
  setLanguage('de');
  checks.push({ ok: webTexts.every(([de]) => auto(de) === de), text: 'Übersetzungen nur Web: im Deutschen unverändert' });
  setLanguage('en');
  return checks;
}

// ---------- Grau ergänzte Felder: gerundet angezeigt, voll gerechnet und gespeichert ----------

// Ansicht wie im Browser: graue Felder zeigen den gerundeten Wert (autoFieldDisplayText), getippte den Text
class DisplayView extends NullView {
  constructor() {
    super();
    this.win = null;
    this.autoFields = {};
    this.shown = {};
  }

  render(name) {
    const full = this.win ? this.win.fieldText(name) : '';
    this.shown[name] = this.autoFields[name] ? autoFieldDisplayText(full, this.win.dezimalstellen) : full;
  }

  setFieldText(name) { this.render(name); }

  setFieldVisual(name, { auto: isAuto }) {
    this.autoFields[name] = isAuto;
    this.render(name);
  }
}

function displayWindow(model) {
  const view = new DisplayView();
  const win = new MainWindow(view);
  view.win = win;
  win.applyModel(model);
  return { win, view };
}

function autoFieldChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });

  check(autoFieldDisplayText('11.40033918527', 3) === '11.4' && autoFieldDisplayText('75.00000000000001', 3) === '75'
    && autoFieldDisplayText('12345.6789', 2) === '12345.68' && autoFieldDisplayText('0.0001234', 3) === '0.000123' && autoFieldDisplayText('', 3) === '',
  'Anzeige grauer Felder: 11.40033918527 → 11.4, 75.00000000000001 → 75, 12345.6789 → 12345.68 (ohne Apostroph), 0.0001234 → 0.000123');

  const ssa = EXAMPLES.find((e) => e.id === 'ssa-two');
  const { win, view } = displayWindow(ssa.model);
  const first = win.currentSolution;
  const fullC = win.fieldText('InputSideC');
  check(first && win.isAutoFilledInputField('InputSideC') && fullC === inputNumberText(first.c) && fullC.length > 8,
    `Modell behält den vollen Wert: c = ${fullC} (14 Stellen wie Desktop)`);
  check(view.shown.InputSideC === '11.4' && view.shown.InputAngleBeta === '41.81' && view.shown.InputSideA === '6',
    `Anzeige: c = ${view.shown.InputSideC}, β = ${view.shown.InputAngleBeta} (gerundet), a = ${view.shown.InputSideA} (getippt, unverändert)`);
  const read = win.readCalculationInputs();
  check(read.ok && read.input.c === 0 && read.input.beta === 0 && read.input.area === 0 && read.input.heightA === 0 && read.input.a === 6,
    'Einlesen überspringt graue Felder (c, β, F, hₐ = 0), getippte Werte zählen (a = 6)');
  win.setDecimals(0);
  check(view.shown.InputSideC === '11' && win.fieldText('InputSideC') === fullC, `Dezimalstellen 0: Anzeige ${view.shown.InputSideC}, Modell unverändert`);
  win.calculate();
  check(win.currentSolution && Object.is(win.currentSolution.c, first.c) && Object.is(win.currentSolution.beta, first.beta),
    'Neu rechnen (Enter auf grauem Feld, andere Rundung): Lösung bitgenau gleich, kein Rundungsfehler');
  const snapshot = win.snapshot('x');
  check(JSON.stringify(snapshot.fields) === JSON.stringify({ InputSideA: '6', InputSideB: '8', InputAngleAlpha: '30' }),
    `Speichern, Link, Zuletzt, ↶↷: nur die Eingaben (${Object.keys(snapshot.fields).join(', ')})`);
  const reloaded = displayWindow(sanitizeModel(snapshot)).win;
  check(reloaded.currentSolution && Object.is(reloaded.currentSolution.c, first.c), 'Aus dem gespeicherten Stand geladen: dieselbe Lösung, bitgenau');

  // Direktwerte (ohne Rechnung): ebenfalls gerundet angezeigt, beim Einlesen übersprungen
  const direct = displayWindow({ fields: {} });
  direct.win.textChanged('InputSideA', '3');
  direct.win.textChanged('InputSideB', '4');
  direct.win.textChanged('InputSideC', '5.5');
  const area = direct.win.fieldText('InputArea');
  check(direct.win.isAutoFilledInputField('InputArea') && area.length > 6 && direct.view.shown.InputArea === autoFieldDisplayText(area, 3)
    && direct.view.shown.InputArea.split('.')[1].length <= 3, `Direktwert F (Heron): Modell ${area}, Anzeige ${direct.view.shown.InputArea}`);
  check(direct.win.readDirectValues().area === 0 && direct.win.readCalculationInputs().input.area === 0, 'Direktwert F zählt beim Einlesen nicht als Eingabe');
  return checks;
}

// ---------- Ergebnisraster und Beispielnamen ----------

function resultAndNameChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });
  setLanguage('de');
  const ssaWin = windowFor(EXAMPLES.find((e) => e.id === 'ssa-two').model);
  const ssaHtml = renderOutput(ssaWin.output, ssaWin.outputCtx).result;
  check(ssaHtml.includes('\\beta=41.81^{\\circ}') && !/\d\s+°|\\text\{[^{}]*°\}/.test(ssaHtml),
    'Ergebnis: Gradzeichen direkt an der Zahl wie im Lösungsweg (β = 41.81°), ohne Leerzeichen');
  const unitsWin = windowFor(EXAMPLES.find((e) => e.id === 'units').model);
  const unitsHtml = renderOutput(unitsWin.output, unitsWin.outputCtx).result;
  check(unitsHtml.includes('\\beta=\\text{50}\\,\\text{gon}') && unitsHtml.includes('\\gamma=\\text{1.047}\\,\\text{rad}') && unitsHtml.includes('\\alpha=75^{\\circ}'),
    'Ergebnis: gon und rad mit schmalem Abstand (50 gon, 1.047 rad), Grad angehängt (75°)');
  const given = givenInputs(unitsWin.outputCtx);
  check(given.some((g) => g.value === '50 gon') && given.some((g) => g.value === 'π/3 rad'), 'Gegeben: „50 gon“, „π/3 rad“ (wie eingegeben) mit geschütztem Leerzeichen');
  const sssGiven = givenInputs({ ...windowFor(EXAMPLES.find((e) => e.id === 'sas').model).outputCtx });
  check(sssGiven.some((g) => g.value === '60°'), 'Gegeben: „60°“ ohne Leerzeichen');

  const titles = EXAMPLES.flatMap((e) => [e.title, e.titleEn]);
  const badTitle = titles.filter((title) => !/^[^:]+: \S.*=/.test(title) || /_|ₐ/.test(title));
  check(!badTitle.length, `Beispielnamen einheitlich „Fall: Werte“, ohne „_“ oder Einzel-Tiefstellung${badTitle.length ? ` – ${badTitle.join('; ')}` : ''}`);
  check(new Set(EXAMPLES.map((e) => e.title)).size === EXAMPLES.length && new Set(EXAMPLES.map((e) => e.titleEn)).size === EXAMPLES.length,
    'Beispielnamen eindeutig (de und en)');
  return checks;
}

// ---------- Stufe „Erklärt“: „Warum?“-Boxen ----------

function explainChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });
  for (const language of ['de', 'en']) {
    setLanguage(language);
    const missing = [];
    const extra = [];
    const bad = [];
    const generic = [];
    const german = [];
    let steps = 0;
    for (const [id, win] of sampleWindows()) {
      const explained = cardsHtml(win, true);
      const boxes = whyBoxes(explained);
      steps += stepCount(explained);
      if (boxes.length !== stepCount(explained)) missing.push(`${id}: ${stepCount(explained)} Schritte, ${boxes.length} Boxen`);
      if (whyBoxes(cardsHtml(win, false)).length) extra.push(id);
      for (const box of boxes) {
        const textValue = plainText(box);
        const found = badTokens(box);
        // fehlender Wert: „–“ direkt nach einem Rechenzeichen (als Gedankenstrich steht es zwischen Wörtern)
        if (/(?:[=·(/+−]|^)\s*–(?=\s*(?:[,.;)·/=+−]|$))/u.test(textValue)) found.push('fehlender Wert „–“');
        if (found.length) bad.push(`${id}: ${found.join(', ')}`);
        if (language === 'en') {
          const words = germanResidues(textValue);
          if (words.length) german.push(`${id}: ${words.join(', ')} („${textValue.slice(0, 60)}“)`);
        }
      }
      if (language === 'de') {
        for (const [item, solution] of outputSteps(win)) {
          if (explainKind(item, { section: 'formulas', solution, given: win.outputCtx.given }) === 'generic') generic.push(`${id}: ${item.title}`);
        }
      }
    }
    check(!missing.length && steps > 300, `${language}: Erklärt – jeder Schritt hat eine „Warum?“-Box (${steps} Schritte)${missing.length ? ` – ${missing.join('; ')}` : ''}`);
    check(!extra.length, `${language}: Übersicht ohne „Warum?“-Boxen${extra.length ? ` – ${extra.join(', ')}` : ''}`);
    check(!bad.length, `${language}: Boxen ohne undefined/NaN und ohne fehlende Werte${bad.length ? ` – ${bad.slice(0, 5).join('; ')}` : ''}`);
    if (language === 'de') check(!generic.length, `de: jeder Schritt hat eine passende Box, keine allgemeine${generic.length ? ` – ${generic.slice(0, 8).join('; ')}` : ''}`);
    if (language === 'en') check(!german.length, `en: Boxen ohne deutsche Reste${german.length ? ` – ${german.slice(0, 5).join('; ')}` : ''}`);
  }
  // Inhalt einzelner Boxen: Werte der Aufgabe und Begründung
  setLanguage('de');
  const ssaWin = windowFor(EXAMPLES.find((e) => e.id === 'ssa-two').model);
  const ssaBoxes = whyBoxes(cardsHtml(ssaWin, true)).map(plainText);
  check(ssaBoxes.some((b) => b.includes('sin β = 8 · sin 30° / 6 = 0.667') && b.includes('180° − β₁ = 138.19°') && b.includes('Hier passen beide')),
    'SSW-Box: sin β mit den Zahlen, zweite Lösung 180° − β₁ = 138.19° und warum beide passen');
  const unitBoxes = whyBoxes(cardsHtml(windowFor(EXAMPLES.find((e) => e.id === 'units').model), true)).map(plainText);
  check(unitBoxes.some((b) => b.includes('β = 50 gon = 45°') && b.includes('γ = 1.047 rad = 60°') && b.includes('Modus')),
    'Einheiten-Box: 50 gon = 45°, 1.047 rad = 60° und der Taschenrechner-Modus als typischer Fehler');
  const impossibleBoxes = whyBoxes(cardsHtml(windowFor(EXAMPLES.find((e) => e.id === 'impossible').model), true)).map(plainText);
  check(impossibleBoxes.some((b) => b.includes('a + b = 2 + 3 = 5, c = 10')), 'Unmöglich-Box: a + b = 2 + 3 = 5 ist kleiner als c = 10');
  return checks;
}

function logicChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });

  check(inputNumberText(3) === '3' && inputNumberText(0.1 + 0.2) === '0.3' && inputNumberText(-2.5) === '-2.5' && inputNumberText(1e-14) === '0',
    'InputNumberText: 3, 0.3, -2.5, 0 (bis 14 Stellen, ohne Nullen am Ende)');

  // Direktwerte beim Tippen (UpdateDirectMeasurementFields)
  let win = new MainWindow(new NullView());
  win.textChanged('InputSideA', '3');
  win.textChanged('InputSideB', '4');
  win.textChanged('InputSideC', '5');
  check(win.fieldText('InputPerimeter') === '12' && win.isAutoFilledInputField('InputPerimeter'), 'Direktwert: U = 12 grau aus a, b, c');
  check(win.fieldText('InputSemiperimeter') === '6' && win.isAutoFilledInputField('InputSemiperimeter'), 'Direktwert: s = 6 grau');
  check(win.fieldText('InputArea') === '6' && win.isAutoFilledInputField('InputArea'), 'Direktwert: F = 6 grau (Heron)');
  check(win.output.kind === 'preview' && !win.currentSolution, 'Direktberechnung als Vorschau, noch keine Lösung');
  check(win.status.text.startsWith('Direkte Werte berechnet'), `Statuszeile Direktwerte (${win.status.text})`);

  // Berechnen, dann ändern: Lösung weg, Ausgabe bleibt als veraltet
  win.calculate();
  check(win.currentSolution && win.currentSolution.success && win.lastOutputFromCalculation, 'Berechnen: Lösung und LastOutputFromCalculation');
  check(win.isAutoFilledInputField('InputHeightA') && win.solutionFilledFieldNames.includes('InputHeightA'), 'Lösungswerte grau und als Lösungswerte gemerkt');
  win.textChanged('InputSideC', '10');
  check(!win.currentSolution && !win.lastOutputFromCalculation, 'Änderung nach der Rechnung: Lösung verworfen');
  check(win.fieldText('InputPerimeter') === '17' && !win.solutionFilledFieldNames.includes('InputPerimeter'), 'U neu als Direktwert 17 (gehört nicht mehr der Lösung)');
  win.calculate();
  check(win.output.kind === 'failure' && win.status.text.startsWith('Nicht lösbar'), `a = 3, b = 4, c = 10: Fehlerseite (${win.status.text})`);
  check(win.fieldText('InputPerimeter') === '17', 'Fehler: nur Lösungswerte geleert, Direktwert U bleibt (Fix 24.11.2026)');
  check(win.fieldText('InputHeightA') === '', 'Fehler: grauer Lösungswert hₐ geleert');

  // Lesefehler mit Markierung des Felds
  win = new MainWindow(new NullView());
  win.textChanged('InputSideA', '-3');
  win.calculate();
  check(win.output.kind === 'failure' && win.marks.InputSideA === 'invalid' && win.status.level === 'error',
    `Negative Seite: Fehlerseite, Feld a rot (${win.status.text})`);
  win = new MainWindow(new NullView());
  win.textChanged('InputAngleAlpha', 'abc');
  win.calculate();
  check(win.output.kind === 'failure' && win.marks.InputAngleAlpha === 'invalid', 'Ungültiger Winkel: Fehlerseite, Feld α rot');

  // Kreisgruppe: Quelle dᵢ, r/Uᵢ/Fᵢ grau
  win = new MainWindow(new NullView());
  win.textChanged('InputIncircleDiameter', '2');
  check(win.fieldText('InputInradius') === '1' && win.isAutoFilledInputField('InputInradius') && win.manualInradiusSourceKind === 'd',
    'Inkreis dᵢ = 2: r = 1 grau, Quelle d (ManualInradiusSourceKind)');
  check(win.isAutoFilledInputField('InputIncircleCircumference') && win.isAutoFilledInputField('InputIncircleArea'), 'Inkreis: Uᵢ und Fᵢ grau');
  win.textChanged('InputIncircleDiameter', '');
  check(win.fieldText('InputInradius') === '' && win.manualInradiusSourceKind === '', 'dᵢ geleert: Kreisgruppe leer, Quelle weg');

  // Kreisprüfung R ≥ 2r
  win = new MainWindow(new NullView());
  win.textChanged('InputInradius', '2');
  win.textChanged('InputCircumradius', '3');
  check(win.status.level === 'error' && win.status.text.includes('R ≥ 2r') && win.marks.InputInradius === 'invalid', `R < 2r: Hinweis und rote Kreisfelder (${win.status.text})`);

  // U ↔ s
  win = new MainWindow(new NullView());
  win.textChanged('InputPerimeter', '12');
  check(win.fieldText('InputSemiperimeter') === '6' && win.manualPerimeterSourceKind === 'U', 'U = 12: s = 6 grau, Quelle U');
  win.textChanged('InputPerimeter', '');
  check(win.fieldText('InputSemiperimeter') === '' && win.manualPerimeterSourceKind === '', 'U geleert: grauer Partner s geleert');

  // Hinweise zur Eingabe (UpdateInputGuidance)
  win = new MainWindow(new NullView());
  win.textChanged('InputSideA', '5');
  check(win.status.level === 'hint' && win.marks.InputSideB === 'suggest', `Nur a: „Noch hilfreich …“, fehlende Felder gelb (${win.status.text})`);
  win.textChanged('InputAngleAlpha', '40');
  win.textChanged('InputAngleBeta', '60');
  check(win.status.text.startsWith('Bereit zur Berechnung'), 'a, α, β: bereit zur Berechnung');

  // Rechtwinklig: γ = 90° fest
  win = new MainWindow(new NullView());
  win.checkRightTriangleChanged(true);
  check(win.fieldText('InputAngleGamma') === '90' && win.readOnly.InputAngleGamma && win.units.gamma === 'Grad', 'Rechtwinklig: γ = 90 fest in Grad');
  win.textChanged('InputSideA', '3');
  win.textChanged('InputSideB', '4');
  win.calculate();
  check(win.currentSolution && near(win.currentSolution.c, 5), 'Rechtwinklig mit a = 3, b = 4: c = 5');
  const rightHtml = cardsHtml(win);
  check(!/Winkelangaben normalisieren/.test(rightHtml), 'Rechtwinklig in Grad: kein Schritt „Winkelangaben normalisieren“');

  // Lösung 2 bleibt bei Anzeigeeinstellungen (RecalculateKeepingSolution)
  const ssa = EXAMPLES.find((e) => e.id === 'ssa-two');
  win = windowFor(ssa.model);
  if (win.currentSolution && win.currentSolution.alternativeSolution) {
    win.selectSolutionIndex(2);
    win.setDecimals(2);
    check(win.currentSolution && win.currentSolution.solutionIndex === 2, 'Dezimalstellen ändern: Lösung 2 bleibt gewählt');
    win.checkCoreTriangleOnlyChanged(true);
    check(win.currentSolution && win.currentSolution.solutionIndex === 2 && win.fieldText('InputArea') === '', 'Nur Seiten/Winkel: Lösung 2 bleibt, Fläche nicht ergänzt');
  } else {
    check(false, 'SSA-Beispiel ohne zweite Lösung');
  }

  // Sprachwechsel ohne Rechnung: keine Fehlerseite
  win = new MainWindow(new NullView());
  win.textChanged('InputSideA', '3');
  win.applyLanguage();
  check(win.output.kind === 'ready' && !win.lastOutputFromCalculation, 'Sprachwechsel bei halb ausgefülltem Formular: keine Fehlerseite');
  win.dezimalstellen = 4;
  win.setDecimals(4);
  check(win.output.kind !== 'failure', 'Dezimalstellen ohne Rechnung: keine Fehlerseite');

  // Einheitenwechsel rechnet den Text um
  win = new MainWindow(new NullView());
  win.textChanged('InputAngleAlpha', '90');
  win.angleUnitChanged('alpha', 'Gon');
  check(win.fieldText('InputAngleAlpha') === '100' && win.units.alpha === 'Gon', `α = 90° → 100 gon (ist ${win.fieldText('InputAngleAlpha')})`);

  // Speichern/Laden: nur von Hand getippte Werte
  const snapshot = windowFor(EXAMPLES[0].model).snapshot('x');
  check(JSON.stringify(Object.keys(snapshot.fields)) === JSON.stringify(['InputSideA', 'InputSideB', 'InputSideC']) && snapshot.calculated,
    'Zustand: nur a, b, c (grau Ergänztes nicht), gerechnet');
  const clean = sanitizeModel({ fields: { InputSideA: '3', Unsinn: '5' }, units: { alpha: 'Parsec' }, decimals: 99 });
  check(!clean.fields.Unsinn && clean.units.alpha === 'Grad' && clean.decimals === 3, 'Zustand aus Datei/Link: unbekannte Felder und Werte verworfen');
  check(FIELDS.length === 20, '20 Eingabefelder wie Desktop');

  // Schlüssel und Quellen (TriangleOutputHtml, ResultSourceForLabel)
  check(keysForText('Seite c', 'c=\\sqrt{a^2+b^2}', '').includes('c'), 'KeysForText: Seite c → c');
  check(scrollKeysForText('Höhe zu a aus Fläche', 'h_a=\\frac{2F}{a}').join(' ') === 'heightA', 'ScrollKeysForText: Höhe zu a → heightA');
  check(!keysForText('Umkreisradius', 'R=\\frac{a}{2\\sin\\alpha}', '').includes('inradius'), 'KeysForText: R-Formel ohne Inkreis-Schlüssel');
  check(themeClassForText('Winkel Beta', '', '') === 'theme-angle-beta', 'ThemeClassForText: Winkel Beta');
  check(resultSourceForLabel('Fläche F', { area: 6 }) === 'gegeben' && resultSourceForLabel('Fläche', {}) === 'abgeleitet', 'ResultSourceForLabel mit „Fläche F“');
  check(resultSourceForLabel('Inkreisradius', { inradius: 1, inradiusSourceKind: 'd' }) === 'normalisiert', 'ResultSourceForLabel: r aus dᵢ normalisiert');
  const result = resultOfFormula('c=\\sqrt{\\text{3}^2+\\text{4}^2}=\\text{5.000}');
  check(result && result.lhs === 'c' && result.value === '\\text{5.000}', 'Ergebnis eines Schritts aus der eingesetzten Formel');
  check(resultOfFormula('R=\\text{3}<2r=\\text{4}\\Rightarrow\\text{ nicht möglich}') === null, 'Vergleich ohne einfaches Ergebnis');

  // Winkelumrechner
  const converted = convertAngle('90', 'Grad', 'Gon', 3);
  check(converted.ok && converted.result.startsWith('100') && !badTokens(converted.html).length, `Winkelumrechner: 90° → ${converted.result} gon`);
  const dms = convertAngle('30°15\'', 'Grad, Minute, Sekunde', 'Grad', 3);
  check(dms.ok && dms.result.startsWith('30.25'), `Winkelumrechner: 30°15' → ${dms.result}°`);
  const empty = convertAngle('', 'Grad', 'Gon', 3);
  check(!empty.ok && empty.html.includes('tb-note'), 'Winkelumrechner: leere Eingabe meldet „Winkeltext ist leer.“');
  return checks;
}

// ---------- Befunde aus dem Review (Oberfläche U1–U5, Lösungsweg und Erklärungen E1–E12) ----------

// Datei der Web-Fassung lesen (Node: fs, Browser: fetch); '' wenn nicht lesbar
async function readWebFile(path) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(path, import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

function typedWindow(entries, { right = false, decimals = null, calculate = true } = {}) {
  const win = new MainWindow(new NullView());
  if (right) win.checkRightTriangleChanged(true);
  if (decimals !== null) win.setDecimals(decimals);
  for (const [name, value] of entries) win.textChanged(name, value);
  if (calculate) win.calculate();
  return win;
}

// Boxen als Text; „&gt;“ bleibt als „>“ lesbar
const explainedBoxes = (win) => whyBoxes(cardsHtml(win, true).replace(/&gt;/g, '>')).map(plainText);

async function reviewChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });
  setLanguage('de');

  // U1: Start mit Link – erst der gespeicherte Stand, dann der Link (der alte Stand kommt in „Zuletzt“ und ↶)
  const order = [];
  const linked = startupSequence({ loadStored: () => order.push('gespeichert'), recordHistory: () => order.push('↶-Anfang'), loadLinkedHash: () => { order.push('Link'); return true; } });
  check(order.join(' → ') === 'gespeichert → ↶-Anfang → Link' && linked === true, `U1: Start ${order.join(' → ')}`);

  // U2: Änderung nach einer Lösung leert deren graue Werte, Direktwerte kommen neu
  let win = typedWindow([['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5']]);
  win.textChanged('InputSideC', '6');
  const stale = ['InputAngleAlpha', 'InputAngleBeta', 'InputAngleGamma', 'InputCircumradius'].filter((name) => win.fieldText(name) !== '' || win.isAutoFilledInputField(name));
  check(!stale.length && win.fieldText('InputPerimeter') === '13' && win.isAutoFilledInputField('InputPerimeter') && !win.solutionFilledFieldNames.length,
    `U2: 3/4/5 rechnen, c → 6: α, β, γ, R geleert${stale.length ? ` – stehen noch: ${stale.join(', ')}` : ''}, U = 13 als Direktwert`);
  win = typedWindow([['InputSideA', '5'], ['InputAngleAlpha', '40'], ['InputAngleBeta', '60']]);
  win.textChanged('InputAngleAlpha', '45');
  check(win.fieldText('InputSideB') === '' && win.fieldText('InputAngleGamma') === '' && win.fieldText('InputArea') === '', 'U2: Winkel nach der Lösung geändert: b, γ, F der alten Lösung geleert');
  win = typedWindow([['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5']]);
  win.textChanged('InputInradius', '1.2');
  check(win.fieldText('InputCircumradius') === '' && win.fieldText('InputIncircleDiameter') === '2.4' && win.isAutoFilledInputField('InputIncircleDiameter'),
    'U2: Kreiswert nach der Lösung geändert: R der alten Lösung weg, dᵢ = 2.4 neu aus r');

  // U3: Dezimalstellen formatieren eine Direktwert-Vorschau neu (dieselben Schritte, Felder unverändert)
  win = typedWindow([['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5.5']], { calculate: false });
  const titlesBefore = win.output.groups.flatMap((group) => group.steps.map((s) => s.title)).join('|');
  const fieldsBefore = JSON.stringify(win.texts);
  win.setDecimals(1);
  const area = win.output.kind === 'preview' ? win.output.groups[0].steps.find((s) => s.title === 'Fläche aus drei Seiten') : null;
  check(win.output.kind === 'preview' && win.outputCtx.decimals === 1 && area && area.substitutedFormula.endsWith('=\\text{5.9}')
    && win.output.groups.flatMap((group) => group.steps.map((s) => s.title)).join('|') === titlesBefore && JSON.stringify(win.texts) === fieldsBefore,
  `U3: Vorschau in 1 Stelle neu (F = ${area ? area.substitutedFormula.split('=').pop() : '–'}), gleiche Schritte, Felder unverändert`);
  win = typedWindow([['InputIncircleDiameter', '2.5']], { calculate: false });
  win.setDecimals(1);
  const circleStep = win.output.kind === 'preview' ? win.output.groups[0].steps[0] : null;
  check(circleStep && circleStep.substitutedFormula.endsWith('=\\text{1.3}'), `U3: Kreisvorschau dᵢ = 2.5 in 1 Stelle: r = ${circleStep ? circleStep.substitutedFormula.split('=').pop() : '–'}`);

  // U5: Tooltip „Zurücksetzen“ und Standard der Hinweise
  const indexHtml = await readWebFile('../index.html');
  const resetTip = uiTextTable().figureResetTip;
  check(indexHtml.includes('(Strg+Doppelklick: nur Lage und Drehung)') && resetTip && resetTip[0].includes('nur Lage und Drehung') && resetTip[1].includes('position and rotation only'),
    'U5: Tooltip „Zurücksetzen“: Strg+Doppelklick setzt nur Lage und Drehung zurück (de/en)');
  check(/<input type="checkbox" id="showHints">/.test(indexHtml), 'U5: „Hinweise in der Skizze“ in index.html ohne checked (Standard aus)');

  // E1: SSW mit sin = 1
  let boxes = explainedBoxes(typedWindow([['InputSideA', '4'], ['InputSideB', '8'], ['InputAngleAlpha', '30']]));
  let ssa = boxes.find((b) => b.includes('sin β = 8 · sin 30° / 4 = 1'));
  check(ssa && ssa.includes('sin β = 1, also β = 90° – genau ein rechtwinkliges Dreieck') && !/spitz\)|stumpf\)/.test(ssa), 'E1: SSW a = 4, b = 8, α = 30°: nur β = 90°, weder „spitz“ noch „stumpf“');
  boxes = explainedBoxes(typedWindow([['InputSideA', '4'], ['InputSideB', '8'], ['InputAngleAlpha', '30']], { decimals: 8 }));
  ssa = boxes.find((b) => b.includes('sin β = 8 · sin 30° / 4 = 1'));
  check(ssa && ssa.includes('sin β = 1, also β = 90° – genau ein rechtwinkliges Dreieck') && !ssa.includes('bis auf Rundung'), 'E1: bei 8 Stellen ebenfalls genau 90° (der Kern setzt β = 90° statt 89.99999915°)');

  // E2: Fläche + zwei Seiten, Lösung 2
  win = typedWindow([['InputSideA', '5'], ['InputSideB', '6'], ['InputArea', '12']]);
  win.selectSolutionIndex(2);
  boxes = explainedBoxes(win);
  check(boxes.some((b) => b.includes('γ = arcsin(0.8) = 53.13°; diese Lösung rechnet mit γ₂ = 180° − 53.13° = 126.87°')) && !boxes.some((b) => /0\.8, γ = 126\.87°/.test(b)),
    'E2: Lösung 2: γ = arcsin(0.8) = 53.13°, dann γ₂ = 126.87° (nicht „γ = 126.87°“ aus arcsin)');
  check(boxes.some((b) => b.includes('Warum 180° − γ?') && b.includes('ausser bei 90°, wo sie zusammenfallen') && !b.includes('Gültig ist diese zweite Lösung nur')),
    'E2: Supplement-Box bei Fläche + zwei Seiten: beide Winkel möglich ausser bei 90°');

  // E3: Höhen- und Umkreisroute: arcsin liefert den spitzen Winkel, der stumpfe ist Lösung 2 (Kern-Runde 2)
  boxes = explainedBoxes(typedWindow([['InputSideA', '5'], ['InputSideB', '6'], ['InputHeightA', '4']]));
  const heightBox = boxes.find((b) => b.includes('sin γ = 4 / 6 = 0.667'));
  check(heightBox && heightBox.includes('Diese Lösung rechnet mit dem spitzen, die andere mit dem stumpfen') && !heightBox.includes('entscheidet die übrige Rechnung')
    && heightBox.includes('bildet mit der Seite b ein rechtwinkliges Dreieck (bei stumpfem γ liegt es ausserhalb'), 'E3: a = 5, b = 6, hₐ = 4: arcsin-Hinweis nennt Lösung 1 (spitz) und 2 (stumpf), Höhe im (ggf. äusseren) rechtwinkligen Dreieck');
  check(boxes.some((b) => b.includes('Warum 180° − γ?') && b.includes('Höhe und Seite liefern nur sin γ = Höhe / Seite.')), 'E3: a = 5, b = 6, hₐ = 4: Lösung 2 mit Supplement-Box „Höhe und Seite liefern nur sin γ“');
  boxes = explainedBoxes(typedWindow([['InputSideA', '5'], ['InputSideB', '7'], ['InputCircumradius', '4']]));
  const circumBoxes = boxes.filter((b) => /Warum sin [αβγ] = [abc] \/ 2R\?/.test(b));
  check(circumBoxes.length >= 2 && circumBoxes.every((b) => b.includes('Achtung: arcsin liefert nur den spitzen Winkel.'))
    && circumBoxes.some((b) => b.includes('ergibt er hier aber kein passendes Dreieck')) && circumBoxes.some((b) => b.includes('Diese Lösung rechnet mit dem spitzen, die andere mit dem stumpfen'))
    && circumBoxes.some((b) => b.includes('Diese Lösung rechnet mit dem stumpfen, die andere mit dem spitzen')),
  'E3: a = 5, b = 7, R = 4: Umkreis-Boxen: α nur spitz, β spitz in Lösung 1 und stumpf in Lösung 2');
  // Titel und Text mit Winkel und Seite des Schritts; im stumpfen Zweig arcsin (spitz) und 180° − …
  win = typedWindow([['InputSideA', '5'], ['InputSideB', '7'], ['InputCircumradius', '4']]);
  win.selectSolutionIndex(2);
  boxes = explainedBoxes(win);
  const betaCircumBox = boxes.find((b) => b.startsWith('Warum sin β = b / 2R?'));
  check(betaCircumBox && betaCircumBox.includes('Aus dem erweiterten Sinussatz b / sin β = 2R folgt sin β = b / 2R') && betaCircumBox.includes('sin β = 7 / (2 · 4) = 0.875, β = arcsin(0.875) = 61.045°, stumpf: β = 180° − 61.045° = 118.955°')
    && !boxes.some((b) => b.includes('0.875, β = 118.955°')) && boxes.some((b) => b.startsWith('Warum sin α = a / 2R?')),
  'E3: a = 5, b = 7, R = 4, Lösung 2: Box „Warum sin β = b / 2R?“ mit β = arcsin(0.875) = 61.045°, stumpf 180° − 61.045° = 118.955°');

  // E4: numerischer Weg
  boxes = explainedBoxes(typedWindow([['InputHeightC', '2.4'], ['InputInradius', '1']], { right: true }));
  check(boxes.some((b) => b.includes('Für diese Kombination hat die App keinen direkten Formelweg hinterlegt')) && !boxes.some((b) => b.includes('gibt es keine Formel')),
    'E4: numerischer Weg (rechtwinklig h_c = 2.4, r = 1): „keinen direkten Formelweg hinterlegt“');
  win = typedWindow([['InputSideA', '3'], ['InputHeightC', '2.4']], { right: true });
  boxes = explainedBoxes(win);
  check(win.currentSolution && win.currentSolution.traceSteps.some((s) => s.title === 'β aus h_c und Kathete a berechnet.') && !boxes.some((b) => b.includes('keinen direkten Formelweg')) && boxes.some((b) => b.includes('sin β = 2.4 / 3 = 0.8')),
    'E4: rechtwinklig a = 3, h_c = 2.4: direkter Weg über sin β = h_c / a (kein numerischer Weg mehr)');

  // E5: Ratschlag auf der Fehlerseite und Box
  const advice = (message) => failureAdvice(message, {});
  check(advice('Fehler: Für die Berechnung eines Dreiecks müssen mindestens drei verwertbare Angaben vorhanden sein. Höhen brauchen dafür eine passende Winkelangabe oder alle drei Höhen.').startsWith('Es fehlen Angaben')
    && advice('Fehler: Für ein rechtwinkliges Dreieck werden mindestens zwei verwertbare Angaben benötigt, darunter eine Seite.').startsWith('Es fehlen Angaben'),
  'E5: „mindestens drei/zwei verwertbare Angaben“ → „Es fehlen Angaben …“ (nicht „Prüfe die Winkel“)');
  const contradiction = ['Fehler: Seite a ist für den Umfang zu gross.', 'Fehler: Die Hypotenuse c muss grösser als Kathete a sein.', 'Fehler: Inkreisradius r und Umkreisradius R sind unmöglich. Für jedes Dreieck gilt R ≥ 2r. Hier ist R = 1 und 2r = 2.',
    'Fehler: Die Angaben ergeben keine reellen Seiten b und c.', 'Fehler: Die drei Höhen ergeben kein gültiges Dreieck.', 'Fehler: h_c muss kleiner als die Kathete a sein.']
    .filter((message) => !advice(message).startsWith('Mindestens eine Eingabe ist rechnerisch unvereinbar'));
  check(!contradiction.length, `E5: Widersprüche (zu gross, muss grösser, unmöglich, keine reellen, kein gültiges) → Rat für unvereinbare Angaben${contradiction.length ? ` – nicht: ${contradiction.join(' | ')}` : ''}`);
  check(advice('Fehler: Alpha und Beta müssen in einem rechtwinkligen Dreieck kleiner als 90° sein.').startsWith('Prüfe die Winkel'), 'E5: „Alpha und Beta … kleiner als 90°“ → Rat zu den Winkeln');
  // Widerspruch mit zitiertem Schritt: Rat und rote Felder richten sich nach dem Teil vor „…“ (wie Desktop)
  win = typedWindow([['InputSideA', '3'], ['InputAngleBeta', '40'], ['InputAngleGamma', '60'], ['InputCircumradius', '3']]);
  const quotedConflict = String(win.output.message ?? '');
  check(quotedConflict.includes('aus dem Schritt „Seiten aus Umkreisradius R und den Winkeln') && advice(quotedConflict).startsWith('Mindestens eine Eingabe ist rechnerisch unvereinbar')
    && win.marks.InputSideA === 'invalid' && win.marks.InputCircumradius !== 'invalid' && win.marks.InputAngleBeta !== 'invalid',
  `E5: Widerspruch mit Schritt „… und den Winkeln …“: Rat für unvereinbare Angaben, nur Seite a rot (${quotedConflict})`);
  boxes = explainedBoxes(typedWindow([['InputAngleAlpha', '95'], ['InputSideC', '5']], { right: true }));
  check(boxes.some((b) => b.includes('Warum passen die Winkel nicht?')), 'E5: Box zu „Alpha und Beta … kleiner als 90°“: „Warum passen die Winkel nicht?“');
  setLanguage('en');
  check(auto(advice('Fehler: Für die Berechnung eines Dreiecks müssen mindestens drei verwertbare Angaben vorhanden sein.')) === 'Data is missing: a triangle needs three independent values, at least one of them a length.',
    'E5: Ratschlag „Es fehlen Angaben“ auf Englisch');
  setLanguage('de');

  // E6: unmögliche SSW und Höhen mit Zahlen
  boxes = explainedBoxes(typedWindow([['InputSideA', '3'], ['InputSideB', '8'], ['InputAngleAlpha', '30']]));
  check(boxes.some((b) => b.includes('sin β = 8 · sin 30° / 3 = 1.333 > 1')), 'E6: unmögliche SSW: sin β = 8 · sin 30° / 3 = 1.333 > 1');
  boxes = explainedBoxes(typedWindow([['InputSideA', '5'], ['InputSideB', '5.1'], ['InputAngleAlpha', '120']]));
  check(boxes.some((b) => b.includes('schon α + β = 182.049° ≥ 180°')), 'E6: stumpfer Winkel gegenüber der kürzeren Seite: α + β = 182.049° ≥ 180°');
  for (const [ha, hb, hc, line] of [['1', '1', '0.4', '1/h c = 1/0.4 = 2.5 ist nicht kleiner als 1/h a + 1/h b = 1 + 1 = 2'],
    ['0.4', '1', '1', '1/h a = 1/0.4 = 2.5 ist nicht kleiner als 1/h b + 1/h c = 1 + 1 = 2'], ['1', '0.4', '1', '1/h b = 1/0.4 = 2.5 ist nicht kleiner als 1/h a + 1/h c = 1 + 1 = 2']]) {
    boxes = explainedBoxes(typedWindow([['InputHeightA', ha], ['InputHeightB', hb], ['InputHeightC', hc]]));
    check(boxes.some((b) => b.includes(line) && b.includes('Dreiecksungleichung der Kehrwerte')), `E6: Höhen ${ha}, ${hb}, ${hc}: ${line}`);
  }

  // E7: Summe und Produkt: die Herleitung mit den Zahlen der Aufgabe steht in der Formel des Rechenkerns, die Box
  // begründet sie und nennt S (und P) mit denselben Werten
  const sumProductCases = [
    ['a = 5, α = 30°, U = 20', [['InputSideA', '5'], ['InputAngleAlpha', '30'], ['InputPerimeter', '20']], false,
      'S=\\text{20}-\\text{5}=\\text{15},\\quad P=\\frac{\\text{15}^2-\\text{5}^2}{2(1+\\cos(30^{\\circ}))}\\approx \\text{53.59}', 'P = (S² − a²) / (2(1 + cos α))'],
    ['F = 10, U = 20, a = 6', [['InputArea', '10'], ['InputPerimeter', '20'], ['InputSideA', '6']], false,
      's=\\frac{\\text{20}}{2}=\\text{10},\\quad S=\\text{20}-\\text{6}=\\text{14},\\quad P=\\text{10}\\cdot \\text{4}+\\frac{\\text{10}^2}{\\text{10}\\cdot \\text{4}}=\\text{42.5}', 'P = s(s − a) + F² / (s(s − a))'],
    ['F = 10, a = 5, α = 30°', [['InputArea', '10'], ['InputSideA', '5'], ['InputAngleAlpha', '30']], false,
      'P=\\frac{2\\cdot \\text{10}}{\\sin(30^{\\circ})}=\\text{40},\\quad S=\\sqrt{\\text{5}^2+2\\cdot \\text{40}(1+\\cos(30^{\\circ}))}\\approx \\text{13.202}', 'S = √(a² + 2P(1 + cos α))'],
    ['F = 10, U = 20, α = 30°', [['InputArea', '10'], ['InputPerimeter', '20'], ['InputAngleAlpha', '30']], false,
      'P=\\frac{2\\cdot \\text{10}}{\\sin(30^{\\circ})}=\\text{40},\\quad S=\\frac{\\text{20}^2+2\\cdot \\text{40}(1+\\cos(30^{\\circ}))}{2\\cdot \\text{20}}\\approx \\text{13.732}', 'S = (U² + 2P(1 + cos α)) / (2U)'],
    ['rechtwinklig c = 10, F = 20', [['InputSideC', '10'], ['InputArea', '20']], true, 'S=\\sqrt{\\text{10}^2+4\\cdot \\text{20}}\\approx \\text{13.416}', 'a + b = √(c² + 4F)'],
  ];
  for (const [id, entries, right, coreTex, reason] of sumProductCases) {
    win = typedWindow(entries, { right });
    // Schritte beider Lösungen (die vertauschte Lösung 2 hat ihre eigenen Summe/Produkt-Schritte)
    const shown = win.currentSolution ? [win.currentSolution, win.currentSolution.alternativeSolution].filter(Boolean) : [];
    const sumSteps = shown.flatMap((solution) => orderedSolutionSteps(solution, '', win.outputCtx).filter((s) => /S\^2-(?:4P|8F)/.test(s.symbolicFormula)));
    boxes = explainedBoxes(win).filter((b) => b.startsWith('Zwei Seiten aus Summe und Produkt?'));
    // S aus der Herleitung im Rechenkern („S=\text{20}-\text{5}=\text{15}“ bzw. „S=\sqrt{…}=\text{13.202}“)
    const coreS = sumSteps.map((s) => (/(?:^|,\\quad )S(?:=|\\approx )(?:[^,]*?(?:=|\\approx ))?\\text\{([^{}]+)\}(?=,|$)/.exec(s.substitutedFormula) || [])[1]);
    check(sumSteps.length >= 1 && sumSteps.every((s) => s.substitutedFormula.startsWith(coreTex)) && boxes.length === sumSteps.length
      && boxes.every((b, i) => b.includes(reason) && b.includes(`Hier: S = ${coreS[i]}`)),
    `E7: ${id}: Herleitung im Rechenkern (${coreTex}), Box mit „${reason}“ und S = ${coreS.join(', ')}`);
  }

  // E7b: Prüfschritt S² − 8F (rechtwinklig, Produkt der Katheten P = 2F): die Box nennt P = 2F und F
  win = typedWindow([['InputSideC', '5'], ['InputHeightC', '3']], { right: true });
  boxes = explainedBoxes(win).filter((b) => b.startsWith('Zwei Seiten aus Summe und Produkt?'));
  check(win.output.kind === 'failure' && boxes.length === 1 && boxes[0].includes('P = a · b = 2F') && boxes[0].includes('darum S² − 4P = S² − 8F')
    && boxes[0].includes('Hier: S = 7.416, F = 7.5') && boxes[0].includes('S² − 8F darf nicht negativ sein') && !boxes[0].includes('S² − 4P darf'),
  `E7b: rechtwinklig c = 5, h_c = 3: Prüfschritt-Box mit P = 2F, S² − 8F und F = 7.5${boxes.length ? '' : ' – keine Box'}`);

  // E8: Massstab: die Formel des Rechenkerns zeigt m mit eingesetzten Werten, die Box begründet m und nennt den Wert
  win = typedWindow([['InputArea', '20'], ['InputAngleAlpha', '50'], ['InputAngleBeta', '60']]);
  boxes = explainedBoxes(win);
  const areaScaleStep = orderedSolutionSteps(win.currentSolution, '', win.outputCtx).find((s) => s.title === 'Seite a aus Fläche F und Winkeln berechnet.');
  check(areaScaleStep && areaScaleStep.substitutedFormula === 'm=\\sqrt{\\frac{2\\cdot \\text{20}}{\\sin(50^{\\circ})\\sin(60^{\\circ})\\sin(70^{\\circ})}}\\approx \\text{8.01},\\quad a=\\text{8.01023}\\cdot\\sin(50^{\\circ})\\approx \\text{6.136}'
    && boxes.some((b) => b.includes('m = √(2F / (sin α · sin β · sin γ))') && b.includes('Hier: m = 8.01, a = 6.136')), 'E8: F = 20, α = 50°, β = 60°: m = 8.01, a = m · sin 50° = 6.136 (Formel und Box)');
  boxes = explainedBoxes(typedWindow([['InputPerimeter', '20'], ['InputAngleAlpha', '50'], ['InputAngleBeta', '60']]));
  check(boxes.some((b) => b.includes('m = U / (sin α + sin β + sin γ)') && b.includes('Hier: m = 7.777, b = 6.735')), 'E8: U = 20: m = U / (Σ sin) = 7.777');
  boxes = explainedBoxes(typedWindow([['InputInradius', '1.5'], ['InputAngleAlpha', '50'], ['InputAngleBeta', '60']]));
  check(boxes.some((b) => b.includes('m = r · (sin α + sin β + sin γ) / (sin α · sin β · sin γ)') && b.includes('Hier: m = 6.188')), 'E8: r = 1.5: m = r · Σ sin / Π sin = 6.188');

  // E9: Wortlaut
  boxes = explainedBoxes(typedWindow([['InputSideA', '8'], ['InputSideB', '6'], ['InputAngleAlpha', '50']]));
  check(boxes.some((b) => b.includes('der längeren oder gleich langen der beiden Seiten gegenüber')), 'E9: Faustregel „der längeren oder gleich langen“');
  boxes = explainedBoxes(typedWindow([['InputSideB', '4'], ['InputSideC', '5'], ['InputAngleAlpha', '60']]));
  check(boxes.some((b) => b.includes('Bekannt sind zwei Seiten und der Winkel dazwischen')) && !boxes.some((b) => b.includes('Gegeben sind zwei Seiten und der Winkel dazwischen')), 'E9: Kosinussatz-Box „Bekannt sind …“');
  boxes = explainedBoxes(typedWindow([['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5']]));
  const sideKindBox = boxes.find((b) => b.startsWith('Wie erkennt man die Seitenart?'));
  check(sideKindBox && sideKindBox.includes('→ ungleichseitig') && !sideKindBox.includes('rechtwinklig'), 'E9: Seitenart-Box nur „ungleichseitig“ (ohne „rechtwinklig“)');

  // E10: Falletikett passend zur Eingabe (im Rechenkern: „Propagation“, wenn die Route nicht von Eingaben ausgeht)
  const caseText = (entries) => {
    const w = typedWindow(entries);
    return w.currentSolution ? `${w.currentSolution.caseName}: ${solverCaseExplanation(w.currentSolution.caseName)}` : '–';
  };
  const propagationText = 'Propagation: schrittweise Ableitung: Zusatzwerte liefern nach und nach genug Angaben.';
  const derivedSss = caseText([['InputSideA', '5'], ['InputAngleGamma', '40'], ['InputPerimeter', '20']]);
  check(derivedSss === propagationText, `E10: a, γ, U: ${derivedSss}`);
  check(caseText([['InputInradius', '1'], ['InputCircumradius', '2']]) === propagationText, 'E10: r = 1, R = 2: Propagation statt SSS');
  check(caseText([['InputSideA', '5'], ['InputCircumradius', '5'], ['InputAngleBeta', '40']]) === propagationText, 'E10: a, R, β: Propagation statt SSS');
  check(caseText([['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5']]) === 'SSS: Seite-Seite-Seite: drei Seiten sind bekannt.', 'E10: drei eingegebene Seiten: „drei Seiten sind bekannt“ wie bisher');
  check(caseText([['InputSideA', '5'], ['InputSideB', '6'], ['InputHeightA', '4']]) === propagationText, 'E10: SAS ohne eingegebenen Winkel: Propagation');
  check(caseText([['InputSideA', '5'], ['InputHeightA', '4'], ['InputAngleBeta', '50']]) === propagationText, 'E10: a, h_a, β: Propagation statt SAS');
  check(caseText([['InputSideB', '4'], ['InputSideC', '5'], ['InputAngleAlpha', '60']]) === 'SAS: Seite-Winkel-Seite: zwei Seiten und der eingeschlossene Winkel sind bekannt.', 'E10: SAS mit zwei Seiten und Winkel unverändert');
  win = typedWindow([['InputSideA', '5'], ['InputAngleGamma', '40'], ['InputPerimeter', '20']]);
  setLanguage('en');
  const englishSummary = plainText(cardsHtml(win));
  check(englishSummary.includes('Case: Propagation – stepwise derivation: derived values gradually provide enough information.') && englishSummary.includes('Case Propagation: stepwise derivation: derived values gradually provide enough information.'),
    'E10: englisch in der Fallzeile und in „Lage der Angaben“');
  setLanguage('de');

  // E11: Rundungshinweis nur bei einer Lösung, im Prüfungsmodus ausgeblendet
  const solutionHtml = cardsHtml(typedWindow([['InputSideA', '3'], ['InputSideB', '4'], ['InputSideC', '5']]));
  const failureHtml = cardsHtml(typedWindow([['InputSideA', '3']]));
  const css = await readWebFile('../css/trigobro.css');
  check(solutionHtml.includes('class="tb-round-note"') && solutionHtml.includes('Gerechnet wird mit ungerundeten Werten') && !failureHtml.includes('tb-round-note')
    && /html\[data-sol-mode="exam"\] \.tb-round-note \{ display: none; \}/.test(css), 'E11: Rundungshinweis im Lösungsweg, nicht auf der Fehlerseite, im Prüfungsmodus (und dessen Druck) ausgeblendet');

  // E12: englische Schritttitel aus dem Rechenkern (zusammengesetzt, keine Desktop-Literale)
  const titles = [
    ['Seite b aus Umfang U, Seite a und Winkel γ berechnet.', 'Side b calculated from perimeter U, side a and angle γ.'],
    ['Seite c aus Umfang U, Seite a und Seite b berechnet.', 'Side c calculated from perimeter U, side a and side b.'],
    ['Seite a aus Fläche F, Umfang U und Winkel β berechnet.', 'Side a calculated from area F, perimeter U and angle β.'],
    ['β aus h_a und Seite c berechnet.', 'β calculated from h_a and side c.'],
  ];
  setLanguage('en');
  const wrongTitles = titles.filter(([de, en]) => auto(de) !== en);
  setLanguage('de');
  check(!wrongTitles.length && titles.every(([de]) => auto(de) === de), `E12: Titelmuster „X aus Y berechnet.“ englisch mit „calculated from …“${wrongTitles.length ? ` – falsch: ${wrongTitles.map(([de]) => de).join(' | ')}` : ''}`);
  return checks;
}

// ---------- Breitbild-Modus: Grenze zwischen Skizze und Lösungsweg, Aufbau in index.html und CSS ----------

async function wideChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });
  const same = (a, b) => Math.abs(a - b) < 1e-9;

  check(SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_STEP === 0.03 && SPLIT_DEFAULT > SPLIT_MIN && SPLIT_DEFAULT < SPLIT_MAX,
    `Anteil der Skizze ${SPLIT_MIN * 100}–${SPLIT_MAX * 100} %, Schritt ${SPLIT_STEP * 100} %, Standard ${SPLIT_DEFAULT * 100} %`);
  check(clampSplit(0.1) === SPLIT_MIN && clampSplit(0.9) === SPLIT_MAX && clampSplit(0.5) === 0.5, 'clampSplit begrenzt auf 25–75 %');

  // gespeicherter Anteil: nur gültige Zahlen im Bereich, sonst Standard (null)
  const parsed = [null, undefined, '', '  ', 'abc', 'NaN', '0.1', '0.9', '-0.5', 'Infinity'].map(parseSplit);
  check(parsed.every((value) => value === null), `parseSplit: Leeres, Unlesbares und Werte ausserhalb 25–75 % gelten als Standard (${parsed.join(', ')})`);
  check(parseSplit('0.25') === 0.25 && parseSplit('0.75') === 0.75 && parseSplit('0.583') === 0.583, 'parseSplit: 0.25, 0.75 und 0.583 bleiben');

  // Tasten: ← → in 3-%-Schritten ohne Rundungsfehler, an den Grenzen Schluss, Pos1 = Standard, sonst nichts
  check(same(splitForKey(null, 'ArrowRight'), SPLIT_DEFAULT + SPLIT_STEP) && same(splitForKey(null, 'ArrowLeft'), SPLIT_DEFAULT - SPLIT_STEP),
    'Pfeiltasten ohne gespeicherten Anteil gehen vom Standard aus');
  let r = SPLIT_DEFAULT;
  for (let i = 0; i < 3; i++) r = splitForKey(r, 'ArrowRight');
  check(r === 0.51, `3 × → ab 42 %: ${r} (genau 0.51)`);
  r = SPLIT_DEFAULT;
  for (let i = 0; i < 40; i++) r = splitForKey(r, 'ArrowRight');
  const top = r;
  for (let i = 0; i < 40; i++) r = splitForKey(r, 'ArrowLeft');
  check(top === SPLIT_MAX && r === SPLIT_MIN, `40 × → endet bei ${top}, 40 × ← bei ${r}`);
  check(splitForKey(0.6, 'Home') === null, 'Pos1 setzt auf den Standard zurück');
  check(['ArrowUp', 'ArrowDown', 'End', 'Enter', 'a'].every((key) => splitForKey(0.5, key) === undefined), 'andere Tasten verschieben nichts');

  // Spaltenanteile: Summe immer 100fr (nie unter 1fr), eine Stelle
  const fr = splitFr(SPLIT_DEFAULT);
  check(fr.sketch === '42.0fr' && fr.solution === '58.0fr', `splitFr(0.42) → ${fr.sketch} / ${fr.solution}`);
  const sums = [SPLIT_MIN, 0.333, 0.5, 0.667, SPLIT_MAX].map((value) => { const f = splitFr(value); return parseFloat(f.sketch) + parseFloat(f.solution); });
  check(sums.every((sum) => same(sum, 100)), `Spaltenanteile ergeben zusammen 100fr (${sums.join(', ')})`);

  // Zeigerposition → Anteil: Ergebnisspalte 939 px, Griffspalte 20 px und zwei Abstände à 6 px, Mitte des Griffs 16 px
  // rechts der Skizze; Schrift-Zoom rechnet um
  const width = 939;
  const mid = 16 + 0.5 * (width - 32);
  check(same(splitAt(mid, 1, width), 0.5), `Griff in der Mitte (${mid} px) → 50 %`);
  check(same(splitAt(mid * 1.2, 1.2, width), 0.5), 'mit Schrift-Zoom 120 % → ebenfalls 50 %');
  check(splitAt(-50, 1, width) === SPLIT_MIN && splitAt(5000, 1, width) === SPLIT_MAX, 'Zeiger weit links/rechts → 25 % / 75 %');
  check(splitAt(100, 1, 20) === SPLIT_DEFAULT && splitAt(NaN, 1, width) === SPLIT_DEFAULT && same(splitAt(mid, 0, width), 0.5),
    'ohne Platz oder ohne Zeigerposition → Standard; Zoom 0 gilt als 100 %');

  // Texte zweisprachig
  const table = uiTextTable();
  const keys = ['wide', 'wideTip', 'wideOffTip', 'wideOn', 'wideOff', 'wideSplit', 'wideSplitTip', 'wideSplitReset'];
  const missing = keys.filter((key) => !table[key] || !table[key][0] || !table[key][1] || table[key][0] === table[key][1]);
  check(!missing.length, `Texte zum Breitbild deutsch und englisch${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`);
  check(table.wide[0].startsWith('▥ ') && table.wide[1].startsWith('▥ ') && table.wideSplitTip[0].includes('Pos1') && table.wideSplitTip[1].includes('Home'),
    `Knopf „${table.wide[0]}“ / „${table.wide[1]}“, Tooltip des Griffs nennt Pos1/Home`);

  // Aufbau: Knopf, Griff und rechte Spalte in index.html, Gleichlauf mit dem Skript im Kopf
  const html = await readWebFile('../index.html');
  check(/<button type="button" id="wideButton" class="wide-button" aria-pressed="false"[^>]*data-l10n="wide"/.test(html), 'index.html: Knopf #wideButton mit aria-pressed und Text aus i18n');
  const splitTag = (html.match(/<div class="wide-split" id="wideSplit"[^>]*><span class="wide-split-grip" id="wideSplitGrip"[^>]*>/) || [''])[0];
  check(['role="separator"', 'aria-orientation="vertical"', 'tabindex="0"', 'aria-valuemin="25"', 'aria-valuemax="75"', 'data-l10n-aria="wideSplit"', 'data-l10n-title="wideSplitTip"'].every((attr) => splitTag.includes(attr))
    && !/<div class="wide-split"[^>]*tabindex/.test(html),
    'index.html: Leiste #wideSplit mit Griffstück als bedienbarem Trenner (role, tabindex, Wertebereich, Texte; fokussierbar nur das Griffstück)');
  const order = ['id="figureCard"', 'id="wideSplit"', 'id="solutionCol"', 'id="resultCard"', 'id="solutionCard"', 'id="converterCard"'].map((needle) => html.indexOf(needle));
  check(order.every((pos, i) => pos > 0 && (i === 0 || pos > order[i - 1])) && html.indexOf('class="card result-head"') < order[0],
    'index.html: Aufgabe, Skizze, Griff, dann Ergebnis, Lösungsweg und Winkelumrechner in der rechten Spalte (Reihenfolge wie bisher)');
  check(html.includes("localStorage.getItem('trigobro-wide') === '1'") && html.includes("localStorage.getItem('trigobro-wide-split')")
    && html.includes(`split >= ${SPLIT_MIN} && split <= ${SPLIT_MAX}`), 'index.html setzt Breitbild und Anteil vor dem ersten Zeichnen (gleiche Schlüssel und Grenzen wie app.js)');

  // CSS: nur am Bildschirm ab 1400 px, Standard wie SPLIT_DEFAULT, Knopf und Griff nicht im Druck
  const css = await readWebFile('../css/trigobro.css');
  const screenBlock = css.slice(css.indexOf('@media screen {\n  @container app (min-width: 1400px) {'));
  check(screenBlock.startsWith('@media screen') && /html\.wide \.results \{[^}]*var\(--wide-sketch, 42fr\)[^}]*var\(--wide-solution, 58fr\)/.test(screenBlock)
    && same(SPLIT_DEFAULT, 0.42), 'CSS: Breitbild nur am Bildschirm ab 1400 px, Standardaufteilung 42 : 58 wie SPLIT_DEFAULT');
  check(/@container app \(max-width: 1399px\) \{ #wideButton \{ display: none; \} \}/.test(css), 'CSS: unter 1400 px kein Knopf');
  check(/@media print \{ #wideButton, \.wide-split \{ display: none !important; \} \}/.test(css), 'CSS: Knopf und Griff nicht im Druck');
  check(/html\.wide #figureCard \{[^}]*position: sticky;/.test(css), 'CSS: Skizze bleibt im Breitbild beim Blättern oben (sticky)');

  // Griff wie in Eisenlister: Spalte 20 px (passt zu splitAt), runder Griff 18 × 60 px mit sechs Punkten, durchgehende Linie
  check(/html\.wide \.results \{[^}]*42fr\)\) 20px minmax\(420px[^}]*column-gap: 6px;/.test(css) && same(splitAt(16, 1, 432), 0.25) && same(splitAt(216, 1, 432), 0.5),
    'CSS: Griffspalte 20 px und Abstände 6 px, gleich wie in der Rechnung von splitAt (Mitte des Griffs 16 px rechts der Skizze)');
  const grip = (css.match(/\n\.wide-split-grip \{[^}]*\}/) || [''])[0];
  check(['position: sticky;', 'width: 18px;', 'height: 60px;', 'border-radius: 10px;', 'border: 1px solid #cbd5e1;', 'color: #64748b;'].every((part) => grip.includes(part)),
    'CSS: Griffstück 18 × 60 px, Radius 10 px, Rand #cbd5e1, Punkte #64748b, bleibt beim Blättern oben');
  check(/\n\.wide-split::before \{[^}]*top: 6px; bottom: 6px;[^}]*width: 2px;[^}]*background: #cbd5e1;/.test(css)
    && /\.wide-split:has\(\.wide-split-grip:focus-visible\)::before \{ background: var\(--accent\); width: 3px;/.test(css),
    'CSS: Linie durchgehend 2 px, bei Hover, Ziehen und Tastaturfokus 3 px in der Akzentfarbe');
  check(/html\[data-theme="dark"\] \.wide-split-grip \{ border-color: #64748b; color: #cbd5e1; background: #1e2633;/.test(css)
    && /html\[data-theme="dark"\] \.wide-split::before \{ background: #475569; \}/.test(css), 'CSS: Griff und Linie im dunklen Modus wie in Eisenlister');
  const dots = (html.match(/<span class="wide-split-grip"[^>]*><svg viewBox="0 0 10 24"[^>]*aria-hidden="true"[^>]*>(.*?)<\/svg><\/span>/) || ['', ''])[1];
  check((dots.match(/<circle /g) || []).length === 6 && dots.includes('fill="currentColor"'), 'index.html: Griffstück mit sechs Punkten (SVG, für Vorleser verborgen)');
  return checks;
}

// Prüfrunde 05.12.: Befunde an der Oberfläche
async function reviewRoundDecemberChecks() {
  const checks = [];
  const check = (ok, textValue) => checks.push({ ok: Boolean(ok), text: textValue });
  setLanguage('de');
  const invalid = (win) => FIELDS.map((field) => field.name).filter((name) => win.marks[name] === 'invalid');

  // TB-15: 0 mit eigener Meldung und markiertem Feld; Winkel ab 180° und Winkelsumme markieren; leeres β nicht
  let win = typedWindow([['InputSideA', '0'], ['InputSideB', '4'], ['InputSideC', '5']]);
  check(win.status.text === 'Nicht lösbar: Angabe a muss grösser als 0 sein.' && invalid(win).join() === 'InputSideA',
    `TB-15: Seite a = 0 → „${win.status.text}“, rot: ${invalid(win).join(', ')}`);
  win = typedWindow([['InputSideA', '3'], ['InputSideB', '4'], ['InputAngleGamma', '0']]);
  check(win.status.text === 'Nicht lösbar: Winkel Gamma muss grösser als 0 sein.' && invalid(win).join() === 'InputAngleGamma',
    `TB-15: γ = 0 → „${win.status.text}“, rot: ${invalid(win).join(', ')}`);
  win = typedWindow([['InputSideA', '3'], ['InputAngleAlpha', '180'], ['InputAngleBeta', '20']]);
  check(invalid(win).join() === 'InputAngleAlpha', `TB-15: α = 180° markiert α (${win.status.text}; rot: ${invalid(win).join(', ')})`);
  win = typedWindow([['InputSideA', '3'], ['InputAngleAlpha', '100'], ['InputAngleBeta', '50'], ['InputAngleGamma', '40']]);
  check(invalid(win).join() === 'InputAngleAlpha,InputAngleBeta,InputAngleGamma', `TB-15: Winkelsumme 190° markiert α, β, γ (${win.status.text}; rot: ${invalid(win).join(', ')})`);
  win = typedWindow([['InputAngleAlpha', '95'], ['InputSideC', '5']], { right: true });
  check(invalid(win).includes('InputAngleAlpha') && !invalid(win).includes('InputAngleBeta'), `TB-15: rechtwinklig α = 95°: α rot, das leere β nicht (rot: ${invalid(win).join(', ')})`);

  // TB-16: keine „Warum“-Zeile mit derselben Meldung; Rat passend zum Eingabefehler, zweisprachig
  win = typedWindow([['InputSideA', 'abc'], ['InputSideB', '4'], ['InputSideC', '5']]);
  const summary = renderOutput(win.output, { ...win.outputCtx, explain: false }).summary;
  check(!summary.includes('Warum:') && (summary.match(/kein gültiger Zahlenwert/g) || []).length === 1 && summary.includes('Gib eine Zahl mit Punkt oder Komma ein, ohne Einheit'),
    `TB-16: „abc“: Meldung einmal in der Karte, kein „Warum:“, Rat „Zahl mit Punkt oder Komma, ohne Einheit“ (${plainText(summary).slice(0, 300)})`);
  win = typedWindow([['InputSideA', '-3'], ['InputSideB', '4'], ['InputSideC', '5']]);
  check(cardsHtml(win).includes('Gib den Wert ohne Minuszeichen ein'), 'TB-16: negativer Wert → Rat „ohne Minuszeichen“');
  const advices = [
    'Fehler: Angabe a ist kein gültiger Zahlenwert.', 'Fehler: Winkel Alpha ist ungültig. Ungültiger Winkelwert.',
    'Fehler: Angabe a darf nicht negativ sein.', 'Fehler: Angabe a muss grösser als 0 sein.',
    'Fehler: Die Zahlen sind zu gross oder zu klein, um genau zu rechnen. Wähle eine andere Einheit, damit die Werte näher bei 1 liegen.',
    'Fehler: Das Dreieck ist zu flach, um seine Fläche genau zu berechnen (ein Winkel liegt unter etwa 0.001°).',
    'Fehler: Zu diesen Angaben wurde kein passendes Dreieck gefunden. Prüfe die Werte; bei sehr flachen Dreiecken hilft eine Seite oder ein Winkel als zusätzliche Angabe.',
  ].map((message) => failureAdvice(message, {}));
  check(new Set(advices).size === advices.length && advices.every((advice) => !advice.startsWith('Für ein eindeutiges Dreieck') && !advice.startsWith('Mindestens eine Eingabe')),
    'TB-16: eigener Rat für ungültige Zahl, ungültigen Winkel, negativ, 0, Grössenordnung, zu flach, nichts gefunden');
  setLanguage('en');
  const english = advices.map((advice) => auto(advice));
  check(english.every((textValue, i) => textValue !== advices[i] && !germanResidues(textValue).length),
    `TB-16: Ratschläge auf Englisch (${english.filter((textValue) => germanResidues(textValue).length).join(' | ') || 'alle übersetzt'})`);
  check(auto('Fehler: Angabe a muss grösser als 0 sein.') === 'Error: input a must be greater than 0.', `TB-15: Meldung auf Englisch: ${auto('Fehler: Angabe a muss grösser als 0 sein.')}`);
  setLanguage('de');

  // TB-17: Link ohne Felder ist kein Dreieck (Meldung, Stand bleibt); gültige Links wie bisher
  const encode = (value) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const throws = (fn) => { try { fn(); return false; } catch { return true; } };
  check(throws(() => decodeModel('eyJ4IjoxfQ')) && throws(() => decodeModel(encode({ v: 1, model: { title: 'x' } })))
    && throws(() => decodeModel(encode({ v: 1, model: { fields: [] } }))) && throws(() => decodeModel('kaputt!!')),
  'TB-17: {"x":1}, Modell ohne Felder, Felder als Liste und kaputtes Base64 gelten als ungültiger Link');
  const linked = decodeModel(encode({ v: 1, model: { fields: { InputSideA: '3', InputSideB: '4' }, decimals: 2 } }));
  const bare = modelFromData({ fields: { InputSideC: '5' } });
  check(linked.fields.InputSideA === '3' && linked.decimals === 2 && bare.fields.InputSideC === '5', 'TB-17: gültiger Link und Datei ohne Hülle werden gelesen');

  // TB-18: wirksamer Bereich des Breitbild-Griffs aus den Mindestbreiten; Pfeiltasten laufen nicht mehr ins Leere
  const bounds = splitBounds(900); // Ergebnisspalte bei 1400 px: 868 px ohne Griff und Abstände
  check(bounds.min === 0.415 && bounds.max === 0.516, `TB-18: bei 900 px wirksam ${bounds.min}–${bounds.max} (360 px Skizze, 420 px Lösungsweg)`);
  let r = SPLIT_DEFAULT;
  let presses = 0;
  while (presses < 20 && effectiveSplit(splitForKey(r, 'ArrowRight'), 900) !== r) { r = effectiveSplit(splitForKey(r, 'ArrowRight'), 900); presses++; }
  const back = effectiveSplit(splitForKey(r, 'ArrowLeft'), 900);
  check(r === 0.516 && presses === 4 && back < r, `TB-18: → bis ${r} nach ${presses} Schritten, ein ← bewegt sofort wieder (${back})`);
  const wide = splitBounds(1500);
  check(wide.min === SPLIT_MIN && wide.max === 0.713 && effectiveSplit(0.9, 1500) === 0.713 && splitBounds(500).max === SPLIT_MAX,
    `TB-18: bei 1500 px ${wide.min}–${wide.max}; zu schmal für beide Mindestbreiten → 25–75 %`);
  const css = await readWebFile('../css/trigobro.css');
  check(css.includes(`minmax(${SPLIT_SKETCH_MIN_PX}px, var(--wide-sketch, 42fr)) 20px minmax(${SPLIT_SOLUTION_MIN_PX}px, var(--wide-solution, 58fr))`),
    'TB-18: Mindestbreiten in app.js wie in css/trigobro.css');

  // TB-8: graue Feldwerte mit mindestens 4.5 : 1 auf allen hellen Feldfarben
  const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
  const autoColor = (css.match(/:root \{[^}]*--tb-auto: (#[0-9a-f]{6});/) || [])[1] || '';
  const backgrounds = [...css.slice(0, css.indexOf('--s-a')).matchAll(/--k-[a-zA-Z]+: (#[0-9a-f]{6})/g)].map((m) => m[1]);
  const worst = backgrounds.length ? Math.min(...backgrounds.map((bg) => contrast(autoColor, bg))) : 0;
  check(autoColor && backgrounds.length === 20 && worst >= 4.5 && /\.tb-in\.auto \{ color: var\(--tb-auto\); font-style: italic; \}/.test(css),
    `TB-8: graue Feldwerte ${autoColor} kursiv, schlechtester Kontrast ${worst.toFixed(2)} : 1 auf ${backgrounds.length} Feldfarben`);

  // TB-13: zu lange Werte mit kleinerer Schrift statt abgeschnitten; TB-19: Kopfzeile bei 1400–1600 px einzeilig
  check(/input\.tb-in \{[^}]*text-overflow: ellipsis;/.test(css) && /\.tb-in\.tb-fit-1 \{ font-size: 88%; \}/.test(css) && /\.tb-in\.tb-fit-2 \{ font-size: 76%;/.test(css),
    'TB-13: Feldschrift in zwei Stufen kleiner (tb-fit-1/-2), danach „…“');
  check(/@container app \(min-width: 1400px\) and \(max-width: 1600px\) \{\n {2}\.example-picker > span \{ position: absolute;/.test(css)
    && uiTextTable().recentPick.join('|') === 'Verlauf …|History …',
  'TB-19: bei 1400–1600 px Beschriftungen nur für Vorleser; Platzhalter „Verlauf …“ / „History …“');

  // TB-23: Namen für Vorleser (Dreh- und Schriftknöpfe, Einheiten, Titel/Name, Eingabefelder)
  const page = await readWebFile('../index.html');
  const named = ['figureRotateLeft', 'figureRotateRight', 'figureFontDown', 'figureFontUp', 'titleInput', 'nameInput', 'PopupAngleAlphaUnit', 'PopupAngleBetaUnit', 'PopupAngleGammaUnit']
    .filter((id) => !new RegExp(`id="${id}"[^>]*aria-label="[^"]+"[^>]*data-l10n-aria="[^"]+"`).test(page));
  const table = uiTextTable();
  check(!named.length && ['unitAlpha', 'unitBeta', 'unitGamma'].every((key) => table[key] && table[key][0] !== table[key][1]),
    `TB-23: aria-label mit Übersetzungsschlüssel${named.length ? ` – fehlt: ${named.join(', ')}` : ''}`);

  // TB-7: Bedienhinweise nur am Bildschirm, im Druck ein Satz zur Lösung 2 und Platz für ihre Skizze
  setLanguage('de');
  const twoWin = windowFor(EXAMPLES.find((e) => e.id === 'ssa-two').model);
  const two = renderOutput(twoWin.output, twoWin.outputCtx);
  const onPaper = (html) => html.replace(/<(p|span) class="[^"]*tb-screen-only[^"]*">[\s\S]*?<\/\1>/g, '');
  check(/umschalten/.test(two.summary) && /wechseln/.test(two.summary) && !/umschalten|wechseln/.test(plainText(onPaper(two.summary)))
    && two.summary.includes('class="tb-case tb-print-only">Es gibt zwei Lösungen. Hier steht Lösung 1; Lösung 2 folgt vollständig am Ende.'),
  'TB-7: „umschalten“/„wechseln“ nur am Bildschirm, im Druck „Lösung 2 folgt vollständig am Ende“');
  const otherPart = two.solution.slice(two.solution.indexOf('<div data-section="other">'));
  check(otherPart.startsWith('<div data-section="other"><div class="tb-print-figure" data-other-figure></div><div class="tb-result-grid">'),
    'TB-7: Lösung 2 mit Platz für die Skizze, Ergebnis vor dem Rechenweg');
  check(css.includes('@media screen { .tb-print-only, .tb-print-figure { display: none; } }') && css.includes(', .tb-screen-only { display: none !important; }')
    && css.includes('.tb-print-figure svg {') && css.includes('[data-section="other"] .why { display: none; }'),
  'TB-7: Druck-CSS: Bedienhinweise aus, Drucktext und zweite Skizze nur im Druck, „Warum?“ nur bei Lösung 1');
  setLanguage('en');
  const twoEn = renderOutput(twoWin.output, twoWin.outputCtx).summary;
  check(twoEn.includes('There are two solutions. This is solution 1; solution 2 follows in full at the end.') && !germanResidues(plainText(twoEn)).length,
    'TB-7: Drucksatz zur Lösung 2 auf Englisch');
  setLanguage('de');

  // TB-26: Zusatzwerte als Gruppe (im Druck zweispaltig, der Satz nur einmal), Ergebnisraster ohne Umbruch
  const groups = two.solution.split('<div class="tb-derived">').slice(1);
  const derivedSteps = (two.solution.match(/class="sol-step [^"]*sol-derived/g) || []).length;
  check(groups.length === 2 && derivedSteps >= 26 && groups.every((group) => group.includes('Umfang') && group.includes('Umkreisfläche')),
    `TB-26: Zusatzwerte je Lösung in einer Gruppe (${groups.length} Gruppen, ${derivedSteps} Schritte)`);
  check(css.includes('.tb-derived { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);')
    && css.includes('.tb-derived .sol-derived:not(:first-child) .sol-note { display: none; }') && css.includes('.tb-result-grid { break-inside: avoid; }'),
  'TB-26: Druck zweispaltig, Satz „Zusatzwert …“ nur beim ersten, Ergebnisraster mit break-inside: avoid');

  // TB-28: Schriften der Formeln früh laden (nur die beiden häufigsten, mit crossorigin)
  const preloads = page.match(/<link rel="preload" as="font" type="font\/woff2" crossorigin href="vendor\/katex\/fonts\/KaTeX_[A-Za-z-]+\.woff2">/g) || [];
  const fontFiles = await Promise.all(['KaTeX_Main-Regular', 'KaTeX_Math-Italic'].map((name) => readWebFile(`../vendor/katex/fonts/${name}.woff2`)));
  check(preloads.length === 2 && ['KaTeX_Main-Regular', 'KaTeX_Math-Italic'].every((name) => preloads.some((link) => link.includes(name)))
    && fontFiles.every((file) => file.length > 1000),
  `TB-28: Preload für KaTeX Main-Regular und Math-Italic (${preloads.length} Links, Dateien vorhanden)`);

  // TB-22: neue Schritttitel auf Englisch (Ganztext und in der Textfassung des Ablaufs mit Aufzählungszeichen)
  setLanguage('en');
  const newTitles = ['α über den Sinus aus a und c berechnet.', 'β über den Sinus aus b und c berechnet.', 'α als Ergänzung von β zu 90° berechnet.',
    'β als Ergänzung von α zu 90° berechnet.', 'Kathete a aus Hypotenuse c und α berechnet.', 'Hypotenuse c aus Kathete b und β berechnet.',
    'Kathete b aus Kathete a und α berechnet.', 'γ mit Kosinussatz aus drei Seiten berechnet.', 'Halbumfang'];
  const englishTitles = newTitles.map((title) => auto(title));
  const listed = auto(newTitles.slice(0, 4).map((title) => `  • ${title}`).join('\n'));
  const residues = [...englishTitles, listed].filter((textValue) => germanResidues(textValue).length || /Ergänzung|über den|Kathete|berechnet/.test(textValue));
  check(!residues.length && englishTitles[0] === 'α calculated with the sine from a and c.' && englishTitles[8] === 'Semiperimeter',
    `TB-22: neue Schritttitel auf Englisch (${residues.length ? `Reste: ${residues.join(' | ')}` : englishTitles.slice(0, 3).join(' | ')})`);
  setLanguage('de');
  return checks;
}

export async function testGroups() {
  const before = isUsingSystemLanguage() ? '' : currentLanguage();
  const groups = [];
  try {
    setLanguage('de');
    groups.push({ title: 'Oberfläche: Beispiele lösen', checks: exampleChecks() });
    setLanguage('de');
    groups.push({ title: 'Oberfläche: Eingabelogik wie Desktop', checks: logicChecks() });
    groups.push({ title: 'Oberfläche: Lösungsweg-HTML (de/en)', checks: htmlChecks() });
    setLanguage('de');
    groups.push({ title: 'Oberfläche: grau ergänzte Felder gerundet, gerechnet mit vollen Werten', checks: autoFieldChecks() });
    groups.push({ title: 'Oberfläche: Ergebnisraster und Beispielnamen', checks: resultAndNameChecks() });
    groups.push({ title: 'Oberfläche: Stufe „Erklärt“ mit „Warum?“-Boxen', checks: explainChecks() });
    groups.push({ title: 'Oberfläche: englische Fassung', checks: englishChecks() });
    setLanguage('de');
    groups.push({ title: 'Oberfläche: Befunde aus dem Review (U1–U5, E1–E12)', checks: await reviewChecks() });
    groups.push({ title: 'Oberfläche: Breitbild (Grenze zwischen Skizze und Lösungsweg, Aufbau)', checks: await wideChecks() });
    groups.push({ title: 'Oberfläche: Prüfrunde 05.12. (Meldungen, Markierungen, Druck, Barrierefreiheit)', checks: await reviewRoundDecemberChecks() });
  } finally {
    setLanguage(before);
  }
  return groups;
}
