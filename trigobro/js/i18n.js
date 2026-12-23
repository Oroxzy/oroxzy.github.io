// Sprache und Texte von TrigoBro Web: 1:1-Port von L10n.xojo_code (Desktop 15.3.0).
//
// Der Rechenkern liefert Meldungen, Schritttitel und Formeln wie die Desktop-App auf Deutsch. Die Anzeige
// übersetzt sie mit auto() bzw. formula(), sobald Englisch aktiv ist; im Deutschen kommen sie unverändert zurück.
// Die Tabellen unten sind aus L10n.xojo_code übernommen, in derselben Reihenfolge (die Reihenfolge ist Teil der
// Logik: längere Sätze und Phrasen stehen vor den Einzelwörtern).
//
// Nachgebildete Xojo-Semantik:
// - Select Case, =, BeginsWith und ReplaceAll vergleichen in Xojo ohne Gross-/Kleinschreibung (caseless()).
//   Das gilt für T(), die Select-Case-Liste und die Präfixe in EnglishText sowie für alle ReplaceAll in
//   EnglishFormula.
// - Exakt (ComparisonOptions.CaseSensitive) vergleichen: die Abfrage „Rechtwinklig“/„rechtwinklig“ vor dem
//   Select Case, ProtectEnglishPart, ReplaceWholeWordsCaseSensitive und ReplaceAllCaseSensitive.
// - Xojo zählt Zeichen als Codepunkte, JavaScript in UTF-16-Einheiten. Die Indizes bleiben in sich stimmig;
//   die Wortgrenzen-Prüfung (IsWordLetter) liest darum immer den ganzen Codepunkt vor und nach dem Treffer.
//
// Abweichungen von der Desktop-Fassung (nur Umgebung, nicht Inhalt):
// - Die Sprachwahl steht im localStorage unter 'baustatik-web-lang' ('de' oder 'en'; gemeinsam für alle Web-Apps,
//   shared/i18n.js) statt in settings.json. Beim Start gilt ?lang=de bzw. ?lang=en in der Adresse, sonst die
//   gespeicherte Wahl, sonst einmalig der frühere eigene Schlüssel 'trigobro-web-language' (shared/i18n.js pickLang
//   und chooseLang, die ihn übernehmen). Ohne localStorage (Node, gesperrter Speicher) gilt sie nur zur Laufzeit.
// - Ohne Wahl („System“, setLanguage('')): die erste von Deutsch und Englisch in den Browsersprachen, sonst Deutsch
//   (shared/i18n.js browserLang, wie in den anderen Apps) statt Locale.Current; ohne Browser (Node) Deutsch.
//   „System“ folgt einem Sprachwechsel des Browsers (Ereignis languagechange). Die Kopfzeile bietet nur DE | EN.
// - t() entfernt die Menü-Kürzel der Desktop-Menüs: „&Über TrigoBro“ → „Über TrigoBro“, „&&“ → „&“.
// - EndOfLine ist '\n'.
// - Block „nur Web“ (vor englishText, von Hand gepflegt): Übersetzungen für Texte, die die Web-Fassung zur Laufzeit
//   mit Werten zusammensetzt. auto() prüft ihn zuerst; die Ergebnisse für die Desktop-Literale bleiben gleich.

import { LANG_KEY, pickLang, chooseLang, browserLang } from '../shared/i18n.js';

export const STORAGE_KEY = LANG_KEY;

const APP_NAME = 'TrigoBro';
// Version wie in TrigoBro.xojo_project (MajorVersion, MinorVersion, SubVersion, NonRelease).
const APP_VERSION = { major: 15, minor: 3, bug: 0, nonRelease: 0 };
const EOL = '\n';

// ---------- Hilfen für die Xojo-Semantik ----------

// Vergleichsschlüssel für Xojo-Vergleiche ohne Gross-/Kleinschreibung.
function caseless(value) {
  return value.toLowerCase();
}

function trimLower(value) {
  return String(value ?? '').trim().toLowerCase();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Codepunkt ab Index index (wie Xojo Middle(index, 1)); '' am Ende.
function charAt(value, index) {
  if (index < 0 || index >= value.length) return '';
  return String.fromCodePoint(value.codePointAt(index));
}

// Codepunkt, der unmittelbar vor Index index endet; '' am Anfang.
function charBefore(value, index) {
  if (index <= 0) return '';
  const unit = value.charCodeAt(index - 1);
  if (unit >= 0xdc00 && unit <= 0xdfff && index >= 2) {
    const high = value.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) return value.slice(index - 2, index);
  }
  return value.slice(index - 1, index);
}

function lastChar(value) {
  return charBefore(value, value.length);
}

// ---------- Sprache ----------

let languageOverride = '';
const listeners = new Set();

function inBrowser() {
  return typeof window !== 'undefined';
}

// localStorage nur im Browser: Node 26 warnt schon beim Zugriff auf globalThis.localStorage.
function storage() {
  if (!inBrowser()) return null;
  try {
    const store = window.localStorage;
    return store && typeof store.getItem === 'function' ? store : null;
  } catch {
    return null;
  }
}

function isSupportedLanguageCode(value) {
  const code = trimLower(value);
  return code === 'de' || code === 'en';
}

function systemLanguageCode() {
  if (!inBrowser()) return 'de';
  try {
    return browserLang();
  } catch {
    return 'de';
  }
}

// ?lang= in der Adresse, die gespeicherte Wahl oder einmalig der alte Schlüssel von TrigoBro (bzw. Fachwerker);
// sonst bleibt es bei „System“. chooseLang() speichert ?lang= und den alten Wert unter baustatik-web-lang und nimmt
// ?lang= aus der Adresse.
function loadSavedLanguageOverride() {
  if (!inBrowser()) return;
  try {
    const store = storage();
    const asked = new URLSearchParams(window.location.search).get('lang');
    const { code, from } = pickLang({ asked, get: (key) => (store ? store.getItem(key) : null), browser: systemLanguageCode() });
    if (from === 'browser') return;
    if (from !== 'stored') chooseLang();
    languageOverride = code;
  } catch {
    // Speicher gesperrt: Systemsprache
  }
}

// gewählt: 'de' oder 'en' speichern; „System“: keine Wahl gespeichert
function saveLanguagePreference() {
  const store = storage();
  if (!store) return;
  try {
    if (isSupportedLanguageCode(languageOverride)) store.setItem(STORAGE_KEY, languageOverride);
    else store.removeItem(STORAGE_KEY);
  } catch {
    // privates Fenster o. Ä.: dann eben nur für diese Sitzung
  }
}

function stateKey() {
  return `${languageOverride}|${currentLanguage()}`;
}

let notifiedState = '';

function notifyIfChanged() {
  const state = stateKey();
  if (state === notifiedState) return;
  notifiedState = state;
  const language = currentLanguage();
  for (const listener of [...listeners]) {
    try {
      listener(language);
    } catch (error) {
      console.error(error);
    }
  }
}

// Desktop: SetLanguageOverride. 'de' | 'en' | '' (System); alles andere gilt als System.
export function setLanguage(code) {
  const value = trimLower(code);
  languageOverride = isSupportedLanguageCode(value) ? value : '';
  saveLanguagePreference();
  notifyIfChanged();
  return currentLanguage();
}

// Desktop: CurrentLanguageCode.
export function currentLanguage() {
  if (isSupportedLanguageCode(languageOverride)) return languageOverride;
  const systemCode = systemLanguageCode();
  if (isSupportedLanguageCode(systemCode)) return systemCode;
  return 'en';
}

export function isUsingSystemLanguage() {
  return !isSupportedLanguageCode(languageOverride);
}

// listener(language) nach jedem wirksamen Wechsel (Sprache oder Einstellung „System“). Gibt eine Abmeldung zurück.
export function onLanguageChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function languageDisplayName(code) {
  switch (trimLower(code)) {
    case 'system':
    case '':
      return t('menu.language_system');
    case 'de':
      return 'Deutsch';
    case 'en':
      return 'English';
    default:
      return code;
  }
}

export function appName() {
  return APP_NAME;
}

function pick(deValue, enValue) {
  return currentLanguage() === 'de' ? deValue : enValue;
}

export function text(deValue, enValue) {
  return pick(deValue, enValue);
}

// ---------- T ----------

function windowTitle() {
  let versionText = `${APP_VERSION.major}.${APP_VERSION.minor}.${APP_VERSION.bug}`;
  if (APP_VERSION.nonRelease > 0) versionText = `${versionText}.${APP_VERSION.nonRelease}`;
  return `${appName()} ${versionText} - Jeremy Meile`;
}

// [Schlüssel, Deutsch, Englisch] = Pick(Deutsch, Englisch); [Schlüssel, Wert] = ohne Pick (beide Sprachen).
const T_ENTRIES = [
  ['app.developer', 'Jeremy Meile'],
  ['app.window_title', windowTitle],
  ['button.ok', 'OK'],
  ['menu.file', '&Datei', '&File'],
  ['menu.edit', '&Bearbeiten', '&Edit'],
  ['menu.triangle', '&Dreieck', '&Triangle'],
  ['menu.language', '&Sprache', '&Language'],
  ['menu.language_system', 'Systemsprache', 'System language'],
  ['menu.debug', '&Debug', '&Debug'],
  ['menu.help', '&Hilfe', '&Help'],
  ['menu.about', '&Über TrigoBro', '&About TrigoBro'],
  ['menu.quit', '&Beenden', '&Quit'],
  ['menu.undo', '&Rückgängig', '&Undo'],
  ['menu.cut', 'A&usschneiden', 'Cu&t'],
  ['menu.copy', '&Kopieren', '&Copy'],
  ['menu.paste', '&Einfügen', '&Paste'],
  ['menu.delete', '&Löschen', '&Delete'],
  ['menu.select_all', 'Alles &auswählen', 'Select &All'],
  ['menu.calculate', 'Berechnen', 'Calculate'],
  ['menu.clear_all', 'Alles leeren', 'Clear all'],
  ['menu.random_triangle', 'Zufallsdreieck erzeugen', 'Generate random triangle'],
  ['menu.self_test', 'Selbsttest ausführen', 'Run self-test'],
  ['menu.random_fuzz', 'Random-Fuzz ausführen', 'Run random fuzz'],
  ['toolbar.calculate', 'Berechnen', 'Calculate'],
  ['toolbar.calculate_tip', 'Dreieck berechnen', 'Calculate triangle'],
  ['toolbar.clear', 'Alles leeren', 'Clear all'],
  ['toolbar.clear_tip', 'Alle Eingaben leeren', 'Clear all inputs'],
  ['toolbar.solution', 'Lösung', 'Solution'],
  ['toolbar.solution_none_tip', 'Noch keine berechnete Lösung.', 'No calculated solution yet.'],
  ['toolbar.solution_one_tip', 'Aktuelle Lösung anzeigen.', 'Show current solution.'],
  ['toolbar.solution_many_tip', 'Zwischen den möglichen Dreieckslösungen wechseln.', 'Switch between possible triangle solutions.'],
  ['toolbar.font_size', 'Schriftgrösse', 'Font size'],
  ['toolbar.font_size_tip', 'Schriftgrösse im Diagramm ändern', 'Change diagram font size'],
  ['toolbar.decimals', 'Dezimalstellen', 'Decimals'],
  ['toolbar.decimals_tip', 'Dezimalstellen ändern', 'Change decimal places'],
  ['toolbar.angle_converter', 'Winkelumrechner', 'Angle converter'],
  ['toolbar.angle_converter_tip', 'Winkel in andere Einheiten umrechnen', 'Convert angles to other units'],
  ['ui.right_triangle', 'Dreieck ist rechtwinklig', 'Triangle is right-angled'],
  ['ui.right_triangle_tip', 'Erzwingt einen Winkel von 90° für die Berechnung.', 'Forces one 90° angle for the calculation.'],
  ['ui.core_only', 'Nur Seiten/Winkel', 'Sides/angles only'],
  ['ui.core_only_tip', 'Berechnet nur Seiten und Winkel. Fläche, Umfang, Höhen und Kreiswerte werden nicht automatisch ergänzt.', 'Calculates only sides and angles. Area, perimeter, heights and circle values are not filled automatically.'],
  ['ui.core_only_tip_long', 'Berechnet nur Seiten und Winkel, bis das Dreieck vollständig ist.' + EOL + 'Fläche, Umfang, Höhen und Kreiswerte werden nicht automatisch ergänzt; die Grafik zeigt nur Seiten und Winkel.', 'Calculates only sides and angles until the triangle is complete.' + EOL + 'Area, perimeter, heights and circle values are not filled automatically; the graphic shows only sides and angles.'],
  ['ui.output_show', 'Berechnung einblenden', 'Show calculation'],
  ['ui.output_hide', 'Berechnung ausblenden', 'Hide calculation'],
  ['group.sides', 'Seiten', 'Sides'],
  ['group.angles', 'Winkel', 'Angles'],
  ['group.heights', 'Höhen', 'Heights'],
  ['group.triangle', 'Dreieck', 'Triangle'],
  ['group.incircle', 'Inkreis', 'Incircle'],
  ['group.circumcircle', 'Umkreis', 'Circumcircle'],
  ['status.ready', 'Bereit.', 'Ready.'],
  ['status.ready_hint', 'Bereit. Gib eine bekannte Seite, einen Winkel, eine Höhe, Fläche, Umfang oder einen Kreiswert ein.', 'Ready. Enter a known side, angle, height, area, perimeter or circle value.'],
  ['status.calculation_ready', 'Bereit zur Berechnung. Die vorhandene Kombination sollte einen Rechenweg liefern; Widersprüche werden im Protokoll markiert.', 'Ready to calculate. The current combination should produce a calculation path; contradictions are marked in the log.'],
  ['section.status', 'Status', 'Status'],
  ['section.given', 'Gegeben', 'Given'],
  ['section.calculation', 'Berechnung', 'Calculation'],
  ['section.details', 'Details', 'Details'],
  ['section.result', 'Ergebnis', 'Result'],
  ['section.direct_values', 'Direkte Werte', 'Direct values'],
  ['section.circle_values', 'Kreiswerte', 'Circle values'],
  ['section.extra_values', 'Zusatzwerte', 'Derived values'],
  ['section.extra_formulas', 'Zusätzliche Formeln', 'Additional formulas'],
  ['section.other_solution', 'Andere mögliche Lösung', 'Other possible solution'],
  ['formula.formula', 'Formel', 'Formula'],
  ['formula.substituted', 'Eingesetzt', 'Substituted'],
  ['source.given', 'gegeben', 'given'],
  ['source.normalized', 'normalisiert', 'normalized'],
  ['source.calculated', 'berechnet', 'calculated'],
  ['source.derived', 'abgeleitet', 'derived'],
  ['source.detected', 'erkannt', 'detected'],
  ['input.side_a', 'Seite a', 'Side a'],
  ['input.side_b', 'Seite b', 'Side b'],
  ['input.side_c', 'Seite c', 'Side c'],
  ['input.height_a', 'Höhe zu a', 'Height to a'],
  ['input.height_b', 'Höhe zu b', 'Height to b'],
  ['input.height_c', 'Höhe zu c', 'Height to c'],
  ['input.area', 'Fläche F', 'Area F'],
  ['input.perimeter', 'Umfang U', 'Perimeter U'],
  ['input.semiperimeter', 's = U/2', 's = U/2'],
  ['input.inradius', 'Inkreis r', 'Incircle r'],
  ['input.circumradius', 'Umkreis R', 'Circumcircle R'],
  ['input.incircle_diameter', 'Inkreis dᵢ', 'Incircle dᵢ'],
  ['input.circumcircle_diameter', 'Umkreis dᵤ', 'Circumcircle dᵤ'],
  ['input.incircle_circumference', 'Inkreis Uᵢ', 'Incircle Uᵢ'],
  ['input.circumcircle_circumference', 'Umkreis Uᵤ', 'Circumcircle Uᵤ'],
  ['input.incircle_area', 'Inkreis Fᵢ', 'Incircle Fᵢ'],
  ['input.circumcircle_area', 'Umkreis Fᵤ', 'Circumcircle Fᵤ'],
  ['converter.title', 'Winkel Umrechner', 'Angle Converter'],
  ['converter.input', 'Eingabe', 'Input'],
  ['converter.output', 'Ausgabe', 'Output'],
  ['converter.initial_title', 'Winkelumrechnung', 'Angle conversion'],
  ['converter.initial_detail', 'Winkel eingeben, Einheiten wählen. Die Berechnung erscheint hier schlicht als Formelweg.', 'Enter an angle and choose units. The calculation appears here as a clean formula path.'],
  ['converter.empty', 'Winkeltext ist leer.', 'Angle text is empty.'],
  ['converter.choose_units', 'Bitte wählen Sie eine Eingabe- und Ausgabeeinheit aus.', 'Please choose an input and output unit.'],
  ['converter.processing_error', 'Fehler bei der Verarbeitung der Eingaben.', 'Error while processing the inputs.'],
  ['converter.calculation_error', 'Fehler bei der Berechnung.', 'Error during calculation.'],
  ['converter.cannot_convert', 'Die Eingabe konnte nicht umgerechnet werden.', 'The input could not be converted.'],
  ['about.explanation', 'Trigonometrierechner für Dreiecke mit Seiten, Winkeln, Höhen, Fläche, Umfang sowie In- und Umkreiswerten.' + EOL + 'Mit nachvollziehbaren Lösungswegen, Formelanzeige, Diagramm und Winkelumrechner.' + EOL + EOL + 'Entwicklung: Jeremy Meile' + EOL + '© 2024–2026 Jeremy Meile', 'Trigonometry calculator for triangles with sides, angles, heights, area, perimeter, incircle and circumcircle values.' + EOL + 'Includes traceable solution paths, formula display, diagram and angle converter.' + EOL + EOL + 'Developer: Jeremy Meile' + EOL + '© 2024–2026 Jeremy Meile'],
];

const T_TABLE = new Map();
for (const entry of T_ENTRIES) {
  if (!T_TABLE.has(caseless(entry[0]))) T_TABLE.set(caseless(entry[0]), entry); // Select Case: erster Treffer
}

function rawT(key) {
  const name = String(key ?? '');
  const entry = T_TABLE.get(caseless(name));
  if (!entry) return name;
  if (entry.length === 2) return typeof entry[1] === 'function' ? entry[1]() : entry[1];
  return pick(entry[1], entry[2]);
}

function stripMnemonics(value) {
  return value.replace(/&(&?)/g, '$1');
}

// Desktop: L10n.T, ohne Menü-Kürzel „&“. Unbekannte Schlüssel kommen unverändert zurück.
export function t(key) {
  return stripMnemonics(rawT(key));
}

// ---------- Auto / Formula ----------

// Desktop: L10n.Auto (im Web zuerst mit dem Block „nur Web“ weiter unten, siehe webEnglishText)
export function auto(value) {
  if (currentLanguage() === 'de') return value;
  return webEnglishText(value === null || value === undefined ? '' : String(value));
}

// Desktop: L10n.Formula
export function formula(value) {
  if (currentLanguage() === 'de') return value;
  let text = value === null || value === undefined ? '' : String(value);
  // nur Web: Formeltexte, die es am Desktop nicht gibt (Prüfrunde 2, TB2-16: Regelzeile „grösster Winkel = 90°“)
  for (const [de, en] of WEB_FORMULA_REPLACEMENTS) text = text.split(de).join(en);
  return englishFormula(desktopSpelling(text));
}

const WEB_FORMULA_REPLACEMENTS = [
  ['\\text{grösster Winkel}', '\\text{largest angle}'],
];

// Übersetzung, die erst beim Aufruf über T() geholt wird (wie T("…") im Xojo-Code).
function tRef(key) {
  return { key };
}

function resolve(value) {
  return typeof value === 'string' ? value : rawT(value.key);
}

// Select Case text in EnglishText (ohne Gross-/Kleinschreibung).
const ENGLISH_CASES = [
  ['Bereit.', 'Ready.'],
  ['Keine Eingaben vorhanden.', 'No inputs available.'],
  ['siehe Details', 'see details'],
  ['geprüft', 'checked'],
  ['fehlt', 'missing'],
  ['Bestanden', 'Passed'],
  ['Fehler', 'Error'],
  ['Formel', tRef('formula.formula')],
  ['Eingesetzt', tRef('formula.substituted')],
  ['Seitenart', 'Side type'],
  ['Winkelart über längste Seite', 'Angle type via longest side'],
  ['Größter Gegenwinkel', 'Largest opposite angle'],
  ['Gegenwinkel über Sinussatz', 'Opposite angle via sine rule'],
  ['Zweiter möglicher Gegenwinkel', 'Second possible opposite angle'],
  ['Winkelangaben normalisieren', 'Normalize angle values'],
  ['Inkreisradius normalisieren', 'Normalize inradius'],
  ['Umkreisradius normalisieren', 'Normalize circumradius'],
  ['Inkreisradius aus Durchmesser', 'Incircle radius from the diameter'],
  ['Umkreisradius aus Durchmesser', 'Circumcircle radius from the diameter'],
  ['Maximale Fläche im Umkreis', 'Maximum area in the circumcircle'],
  ['Seite und Umkreisradius', 'Side and circumradius'],
  ['Umfang und Halbumfang', 'Perimeter and semiperimeter'],
  ['Dreiecksungleichung', 'Triangle inequality'],
  ['Dreiecksart', 'Triangle type'],
  ['Seiten/Winkel', 'Sides/angles'],
  ['Gesamt', 'Overall'],
  ['Dreieck', 'Triangle'],
  ['Maßwerte', 'Measures'],
  ['Höhen', 'Heights'],
  ['Kreise', 'Circles'],
  ['Keine', 'None'],
  ['Unmöglich', 'Impossible'],
  ['Numerisch', 'Numeric'],
  ['Grad', 'Degree'],
  ['Radiant', 'Radian'],
  ['Umdrehung', 'Turn'],
  ['Bogenminute', 'Arcminute'],
  ['Bogensekunde', 'Arcsecond'],
  ['NATO Mil (Artillerie ‰)', 'NATO mil (artillery ‰)'],
  ['NATO Mil', 'NATO mil'],
  ['Sowjetischer Mil', 'Soviet mil'],
  ['Gon, Neuminute, Neusekunde', 'Gon, centesimal minute, centesimal second'],
  ['Grad, Minute, Sekunde', 'Degree, minute, second'],
  ['Zusatzwert aus dem vollständigen Dreieck berechnet.', 'Derived value calculated from the complete triangle.'],
  ['Winkel Alpha mit Kosinussatz aus drei Seiten berechnet.', 'Angle Alpha calculated with the cosine rule from three sides.'],
  ['Winkel Beta mit Kosinussatz aus drei Seiten berechnet.', 'Angle Beta calculated with the cosine rule from three sides.'],
  ['Winkel Gamma mit Kosinussatz aus drei Seiten berechnet.', 'Angle Gamma calculated with the cosine rule from three sides.'],
  ['Kosinussatz', 'Cosine rule'],
  ['Sinussatz', 'Sine rule'],
  ['Winkelsumme', 'Angle sum'],
  ['Sinussatz-Faktor', 'Sine-rule factor'],
  ['Seiten aus Sinussatz', 'Sides from sine rule'],
  ['Seiten aus drei Höhen', 'Sides from three heights'],
  ['Vollständiges Dreieck', 'Complete triangle'],
  ['Fläche über Heron', 'Area via Heron'],
  ['Fläche über Seite und Höhe', 'Area via side and height'],
  ['Fläche über zwei Seiten und Winkel', 'Area via two sides and angle'],
  ['Kreisbezug', 'Circle relation'],
  ['Rechter Winkel', 'Right angle'],
  ['Halber Umfang', 'Semiperimeter'],
  ['ungleichseitig', 'scalene'],
  ['ungleichseitig, rechtwinklig', 'scalene, right-angled'],
  ['ungleichseitig, spitzwinklig', 'scalene, acute'],
  ['ungleichseitig, stumpfwinklig', 'scalene, obtuse'],
  ['gleichseitig', 'equilateral'],
  ['gleichseitig, spitzwinklig', 'equilateral, acute'],
  ['gleichschenklig', 'isosceles'],
  ['gleichschenklig, rechtwinklig', 'isosceles, right-angled'],
  ['gleichschenklig, spitzwinklig', 'isosceles, acute'],
  ['gleichschenklig, stumpfwinklig', 'isosceles, obtuse'],
  ['spitzwinklig', 'acute'],
  ['stumpfwinklig', 'obtuse'],
];

const ENGLISH_CASE_TABLE = new Map();
for (const [label, value] of ENGLISH_CASES) {
  if (!ENGLISH_CASE_TABLE.has(caseless(label))) ENGLISH_CASE_TABLE.set(caseless(label), value);
}

// If text.BeginsWith(…) Then Return … + EnglishText(Mid(text, Len(…) + 1)) (ohne Gross-/Kleinschreibung).
const ENGLISH_PREFIXES = [
  ['Fehler: ', 'Error: '],
  ['Nicht lösbar: ', 'Not solvable: '],
  ['Noch hilfreich: ', 'Still useful: '],
  ['Zufallsdreieck erzeugt: ', 'Random triangle generated: '],
];

// ProtectEnglishPart(text, Quelle, Übersetzung, translatedParts) in Quelltext-Reihenfolge.
const ENGLISH_PARTS = [
  ['Die vorhandenen Angaben reichen aus. Der Ablauf darunter zeigt, welche Werte zuerst normalisiert wurden und welche Ableitungen danach zum vollständigen Dreieck geführt haben.', 'The available data is sufficient. The path below shows which values were normalized first and which derivations then completed the triangle.'],
  ['Alle Prüfungen laufen ohne Fehler.', 'All checks pass without errors.'],
  ['Mindestens eine Prüfung ist fehlgeschlagen.', 'At least one check failed.'],
  ['Formeln kommen vollständig aus dem Solver.', 'Formulas come entirely from the solver.'],
  ['Rohes Selbsttest-Protokoll', 'Raw self-test log'],
  ['Selbsttest ausgeführt. Ergebnis steht in der Ausgabe.', 'Self-test completed. The result is shown in the output.'],
  ['Formelprovider', 'Formula provider'],
  ['Zufallsdreieck erzeugt, aber die Testwerte wurden nicht geloest.', 'Random triangle generated, but the test values were not solved.'],
  ['Random-Fuzz-Test laeuft gerade. Berechnung ist kurz gesperrt, damit Solver-Daten nicht kollidieren.', 'Random fuzz test is running. Calculation is briefly locked so solver data does not collide.'],
  ['Random-Fuzz-Test abgebrochen.', 'Random fuzz test cancelled.'],
  ['Random-Fuzz-Test ausgefuehrt. Report steht in der Ausgabe.', 'Random fuzz test completed. The report is shown in the output.'],
  ['Random-Fuzz-Test laeuft bereits im Hintergrund.', 'Random fuzz test is already running in the background.'],
  ['Random-Fuzz-Test laeuft im Hintergrund.', 'Random fuzz test is running in the background.'],
  ['Random-Fuzz-Test laeuft gerade. Selbsttest bitte danach starten.', 'Random fuzz test is running. Please start the self-test afterwards.'],
  ['Selbsttest', 'Self-test'],
  ['Direkte Werte berechnet. Für das ganze Dreieck ggf. weitere Angaben ergänzen.', 'Direct values calculated. Add more data if needed for the full triangle.'],
  ['Mehr als ein Dreieck passt zu den Angaben.', 'More than one triangle matches the data.'],
  ['Weitere Angaben ergänzen.', 'Add more data.'],
  ['Sinussatz/Winkelsumme reichen aus.', 'Sine rule/angle sum are sufficient.'],
  ['SAS/SSA kann eindeutig oder mehrdeutig sein.', 'SAS/SSA can be unique or ambiguous.'],
  ['F/U/s können Maßstab oder fehlende Seiten liefern.', 'Area, perimeter or semiperimeter can provide scale or missing sides.'],
  ['Nicht nötig, aber oft als Skalierung hilfreich.', 'Not required, but often useful as scale information.'],
  ['Drei Höhen bestimmen das Dreieck.', 'Three heights determine the triangle.'],
  ['Eine Höhe braucht passende Seite/Fläche/Winkel.', 'One height needs a matching side, area or angle.'],
  ['Es gilt immer R ≥ 2r.', 'R ≥ 2r always applies.'],
  ['R = 2r bestimmt die Form.', 'R = 2r determines the shape.'],
  ['R > 2r erlaubt mehrere Formen.', 'R > 2r allows multiple shapes.'],
  ['Kreiswert ist noch kein gültiger positiver Zahlenwert.', 'Circle value is not yet a valid positive number.'],
  ['Eingabe ist noch kein gültiger positiver Zahlenwert.', 'Input is not yet a valid positive number.'],
  ['Kreiswert ist noch kein gültiger Zahlenwert.', 'Circle value is not yet a valid number.'],
  ['Kreiswerte dürfen nicht negativ sein.', 'Circle values must not be negative.'],
  ['Ein Kreiswert allein bestimmt noch keine Form.', 'One circle value alone does not determine a shape yet.'],
  ['Ergänze eine formbestimmende Angabe: z. B. eine Seite plus zwei Winkel, drei Seiten, zwei Seiten mit eingeschlossenem Winkel oder bei Kreis-/Maßwerten mindestens zwei Winkel.', 'Add shape-defining data: for example one side plus two angles, three sides, two sides with the included angle, or at least two angles when using circle or size values.'],
  ['Prüfe die Winkel: In jedem Dreieck gilt α + β + γ = 180°. Im rechtwinkligen Modus gilt zusätzlich α + β = 90°.', 'Check the angles: every triangle has α + β + γ = 180°. In right-angled mode, α + β = 90° also applies.'],
  ['Prüfe die Seiten: Jede Seite muss kleiner sein als die Summe der beiden anderen Seiten.', 'Check the sides: each side must be smaller than the sum of the other two sides.'],
  ['Mindestens eine Eingabe ist rechnerisch unvereinbar mit den anderen. Entferne testweise den zuletzt ergänzten Wert oder vergleiche die Formel direkt darunter.', 'At least one input is mathematically incompatible with the others. Try removing the most recently added value or compare the formula directly below.'],
  ['Die Form ist bekannt, aber die Größe fehlt. Ergänze eine Seite, Fläche, Umfang, Inkreisradius oder Umkreisradius.', 'The shape is known, but the size is missing. Add a side, area, perimeter, inradius or circumradius.'],
  ['Eine einzelne Höhe bestimmt noch kein Dreieck. Ergänze eine passende Seite/Fläche/Winkelangabe oder gib alle drei Höhen an.', 'A single height does not determine a triangle yet. Add a matching side, area or angle value, or enter all three heights.'],
  ['Für ein eindeutiges Dreieck braucht der Solver genug Form und Größe. Typische sichere Kombinationen sind SSS, SAS, ASA/AAS oder im rechtwinkligen Modus zwei passende Angaben.', 'For a unique triangle, the solver needs enough shape and size information. Typical safe combinations are SSS, SAS, ASA/AAS, or two matching values in right-angled mode.'],
  ['Die App bleibt bedienbar; der Report erscheint automatisch nach Abschluss.', 'The app remains usable; the report appears automatically after completion.'],
  ['Maß/Kreiswert: zwei Winkel', 'Size/circle value: two angles'],
  ['Skalierung: Seite, Fläche, Umfang oder Kreiswert', 'Scale: side, area, perimeter or circle value'],
  ['Bereit. Eingaben können beliebig kombiniert werden.', 'Ready. Inputs can be combined freely.'],
  ['Bereit. Gib eine bekannte Seite, einen Winkel, eine Höhe, Fläche, Umfang oder einen Kreiswert ein.', 'Ready. Enter a known side, angle, height, area, perimeter or circle value.'],
  ['Bereit zur Berechnung. Die vorhandene Kombination sollte einen Rechenweg liefern; Widersprüche werden im Protokoll markiert.', 'Ready to calculate. The current combination should produce a calculation path; contradictions are marked in the log.'],
  ['Bereit zur Berechnung. Falls es nicht eindeutig ist, zeigt der Lösungsweg den Hinweis.', 'Ready to calculate. If it is ambiguous, the solution path will show the note.'],
  ['Lösbar. Es gibt zwei mögliche Dreiecke; beide werden in der Ausgabe angezeigt.', 'Solvable. There are two possible triangles; both are shown in the output.'],
  ['Lösbar. Nur Seiten und Winkel wurden ergänzt.', 'Solvable. Only sides and angles were filled in.'],
  ['Lösbar. Alle berechneten Werte sind eingetragen.', 'Solvable. All calculated values are filled in.'],
  ['Es gibt zwei mögliche Dreiecke; die zweite Lösung wird weiter unten separat angezeigt.', 'There are two possible triangles; the second solution is shown separately below.'],
  ['Es gibt eine Mehrdeutigkeit; der Hinweis unter der Berechnung erklärt, warum zusätzliche Angaben hilfreich sind.', 'There is an ambiguity; the note below the calculation explains why additional data is helpful.'],
  ['Modus Nur Seiten/Winkel ist aktiv: Zusatzwerte werden nicht automatisch ergänzt.', 'Sides/angles only mode is active: derived values are not filled automatically.'],
  ['Modus Nur Seiten/Winkel ist aktiv.', 'Sides/angles only mode is active.'],
  ['Oben in der Toolbar im Menü Lösung wechseln.', 'Use the Solution menu in the toolbar above to switch.'],
  ['Der Solver hat hier aber keine zweite vollständige passende Lösung gespeichert; es ist nur ein Hinweis auf eine mögliche Mehrdeutigkeit.', 'The solver did not store a second complete matching solution here; this is only a note about a possible ambiguity.'],
  ['Im Toolbar-Menü Lösung kannst du zwischen den Lösungen wechseln.', 'You can switch between the solutions in the toolbar Solution menu.'],
  ['Nächster sinnvoller Schritt:', 'Next useful step:'],
  ['Warum nicht eindeutig:', 'Why not unique:'],
  ['Warum:', 'Why:'],
  ['Zusatzwert aus dem vollständigen Dreieck berechnet.', 'Derived value calculated from the complete triangle.'],
  ['mit Kosinussatz aus drei Seiten berechnet.', 'calculated with the cosine rule from three sides.'],
  ['aus dem vollständigen Dreieck berechnet.', 'calculated from the complete triangle.'],
  ['aus dem vollständigen Dreieck', 'from the complete triangle'],
  ['aus drei Seiten', 'from three sides'],
  ['Fall ', 'Case '],

  ['Seite-Seite-Seite: drei Seiten sind bekannt.', 'Side-side-side: three sides are known.'],
  ['Seite-Winkel-Seite: zwei Seiten und der eingeschlossene Winkel sind bekannt.', 'Side-angle-side: two sides and the included angle are known.'],
  ['Winkel-Seite-Winkel oder Winkel-Winkel-Seite: zwei Winkel und eine Seite sind bekannt.', 'Angle-side-angle or angle-angle-side: two angles and one side are known.'],
  ['Seite-Seite-Winkel: zwei Seiten und ein nicht eingeschlossener Winkel sind bekannt; das kann zwei Lösungen geben.', 'Side-side-angle: two sides and a non-included angle are known; this can produce two solutions.'],
  ['Höhe-Höhe-Höhe: die drei Höhen bestimmen die Seiten.', 'Height-height-height: the three heights determine the sides.'],
  ['rechtwinkliges Dreieck: ein Winkel ist 90 Grad, dadurch greifen Kurzformeln.', 'right-angled triangle: one angle is 90 degrees, so shortcut formulas apply.'],
  ['allgemeines Gleichungssystem: alle nutzbaren Eingaben werden zusammen numerisch gelöst.', 'general equation system: all usable inputs are solved numerically together.'],
  ['schrittweise Ableitung: Zusatzwerte liefern nach und nach genug Angaben.', 'stepwise derivation: derived values gradually provide enough information.'],

  // Neue Solver-Meldungen; greifen auch ohne Präfix "Fehler: " oder nach "Nicht lösbar: ".
  ['Kein Dreieck möglich. Die Seite gegenüber dem gegebenen Winkel ist zu kurz, um das Dreieck zu schliessen.', 'No triangle possible. The side opposite the given angle is too short to close the triangle.'],
  ['Kein Dreieck möglich. Einem stumpfen oder rechten Winkel muss die längste Seite gegenüberliegen.', 'No triangle possible. An obtuse or right angle must be opposite the longest side.'],
  ['Die Seite gegenüber dem gegebenen Winkel ist zu kurz, um das Dreieck zu schliessen.', 'The side opposite the given angle is too short to close the triangle.'],
  ['Einem stumpfen oder rechten Winkel muss die längste Seite gegenüberliegen.', 'An obtuse or right angle must be opposite the longest side.'],
  ['Kein Dreieck möglich.', 'No triangle possible.'],
  ['SSA: zweite Lösung mit dem Supplementwinkel.', 'SSA: second solution with the supplementary angle.'],
  ['Fläche und zwei Seiten: zweite Lösung mit dem Supplementwinkel.', 'Area and two sides: second solution with the supplementary angle.'],
  ['Höhe und Seite: zweite Lösung mit dem Supplementwinkel.', 'Height and side: second solution with the supplementary angle.'],
  ['Umkreisradius und Seite: zweite Lösung mit dem Supplementwinkel.', 'Circumradius and side: second solution with the supplementary angle.'],
  ['Zweite Lösung mit dem Supplementwinkel vorhanden.', 'Second solution with the supplementary angle available.'],
  ['Dies ist die zweite mögliche Lösung mit dem Supplementwinkel.', 'This is the second possible solution with the supplementary angle.'],
  ['Zweite Lösung mit vertauschten Seiten vorhanden.', 'Second solution with swapped sides available.'],
  ['Dies ist die zweite mögliche Lösung mit vertauschten Seiten.', 'This is the second possible solution with swapped sides.'],
  ['Der allgemeine Gleichungslöser hat mehrere passende Dreiecke gefunden; Lösung 2 zeigt ein weiteres.', 'The general equation solver found several matching triangles; solution 2 shows another one.'],
  ['Dies ist ein weiteres passendes Dreieck des allgemeinen Gleichungslösers.', 'This is another matching triangle from the general equation solver.'],
  ['Durch Vertauschen von b und c entstehen weitere Lösungen.', 'Swapping b and c gives further solutions.'],
  ['Durch Vertauschen von a und c entstehen weitere Lösungen.', 'Swapping a and c gives further solutions.'],
  ['Durch Vertauschen von a und b entstehen weitere Lösungen.', 'Swapping a and b gives further solutions.'],
  ['Es gibt weitere passende Dreiecke; angezeigt werden zwei davon.', 'There are further matching triangles; two of them are shown.'],
  ['Kathete b = h_a (Höhe zu a ist im rechtwinkligen Dreieck die Kathete b).', 'Leg b = h_a (in a right triangle the height to a is leg b).'],
  ['Kathete a = h_b (Höhe zu b ist im rechtwinkligen Dreieck die Kathete a).', 'Leg a = h_b (in a right triangle the height to b is leg a).'],
  ['h_c muss kleiner als die Kathete a sein.', 'h_c must be smaller than leg a.'],
  ['h_c muss kleiner als die Kathete b sein.', 'h_c must be smaller than leg b.'],
  ['Katheten a und b vertauscht beschriftet.', 'Legs a and b labelled the other way round.'],
  ['Summe S und Produkt P der Seiten b und c geprüft.', 'Sum S and product P of sides b and c checked.'],
  ['Summe S und Produkt P der Seiten a und c geprüft.', 'Sum S and product P of sides a and c checked.'],
  ['Summe S und Produkt P der Seiten a und b geprüft.', 'Sum S and product P of sides a and b checked.'],
  ['Summe S und Produkt P der Katheten a und b geprüft.', 'Sum S and product P of legs a and b checked.'],
  ['Hypotenuse c aus Fläche F und Umfang U berechnet.', 'Hypotenuse c calculated from area F and perimeter U.'],
  ['Dritter Winkel über Winkelsumme berechnet.', 'Third angle calculated from the angle sum.'],
  // Schritt-Titel "X aus Y berechnet." in englischer Wortstellung "X calculated from Y.".
  // Zusammengesetzte Titel aus SetSidesFromPerimeterIncludedAngle, SetSidesFromAreaPerimeterIncludedAngle
  // und SetDerivedAngleFromHeightRatio (vor den kürzeren Formen mit " und Seite " bzw. " und Winkel ").
  [' aus Umfang U, Seite c und Winkel α berechnet.', ' calculated from perimeter U, side c and angle α.'],
  [' aus Umfang U, Seite b und Winkel α berechnet.', ' calculated from perimeter U, side b and angle α.'],
  [' aus Umfang U, Seite c und Winkel β berechnet.', ' calculated from perimeter U, side c and angle β.'],
  [' aus Umfang U, Seite a und Winkel β berechnet.', ' calculated from perimeter U, side a and angle β.'],
  [' aus Umfang U, Seite b und Winkel γ berechnet.', ' calculated from perimeter U, side b and angle γ.'],
  [' aus Umfang U, Seite a und Winkel γ berechnet.', ' calculated from perimeter U, side a and angle γ.'],
  [' aus Umfang U, Seite c und Seite b berechnet.', ' calculated from perimeter U, side c and side b.'],
  [' aus Umfang U, Seite b und Seite c berechnet.', ' calculated from perimeter U, side b and side c.'],
  [' aus Umfang U, Seite c und Seite a berechnet.', ' calculated from perimeter U, side c and side a.'],
  [' aus Umfang U, Seite a und Seite c berechnet.', ' calculated from perimeter U, side a and side c.'],
  [' aus Umfang U, Seite b und Seite a berechnet.', ' calculated from perimeter U, side b and side a.'],
  [' aus Umfang U, Seite a und Seite b berechnet.', ' calculated from perimeter U, side a and side b.'],
  [' aus Fläche F, Umfang U und Winkel α berechnet.', ' calculated from area F, perimeter U and angle α.'],
  [' aus Fläche F, Umfang U und Winkel β berechnet.', ' calculated from area F, perimeter U and angle β.'],
  [' aus Fläche F, Umfang U und Winkel γ berechnet.', ' calculated from area F, perimeter U and angle γ.'],
  [' aus h_a und Seite c berechnet.', ' calculated from h_a and side c.'],
  [' aus h_a und Seite b berechnet.', ' calculated from h_a and side b.'],
  [' aus h_b und Seite c berechnet.', ' calculated from h_b and side c.'],
  [' aus h_b und Seite a berechnet.', ' calculated from h_b and side a.'],
  [' aus h_c und Seite b berechnet.', ' calculated from h_c and side b.'],
  [' aus h_c und Seite a berechnet.', ' calculated from h_c and side a.'],
  [' aus Fläche F, Umkreisradius R und den Seiten b, c berechnet.', ' calculated from area F, circumradius R and sides b, c.'],
  [' aus Fläche F, Umkreisradius R und den Seiten a, c berechnet.', ' calculated from area F, circumradius R and sides a, c.'],
  [' aus Fläche F, Umkreisradius R und den Seiten a, b berechnet.', ' calculated from area F, circumradius R and sides a, b.'],
  [' aus Inkreisradius r und Halbumfang s berechnet.', ' calculated from inradius r and semiperimeter s.'],
  [' aus Inkreisradius r und Hypotenuse c berechnet.', ' calculated from inradius r and hypotenuse c.'],
  [' aus Fläche F, Umfang U und Seite c berechnet.', ' calculated from area F, perimeter U and side c.'],
  [' aus Fläche F, Umfang U und Seite b berechnet.', ' calculated from area F, perimeter U and side b.'],
  [' aus Fläche F, Umfang U und Seite a berechnet.', ' calculated from area F, perimeter U and side a.'],
  [' aus Inkreisradius r und Kathete b berechnet.', ' calculated from inradius r and leg b.'],
  [' aus Inkreisradius r und Kathete a berechnet.', ' calculated from inradius r and leg a.'],
  [' aus h_c und Kathete a berechnet.', ' calculated from h_c and leg a.'],
  [' aus h_c und Kathete b berechnet.', ' calculated from h_c and leg b.'],
  [' aus Fläche F und Inkreisradius r berechnet.', ' calculated from area F and inradius r.'],
  [' aus Umfang U und den Seiten b, c berechnet.', ' calculated from perimeter U and sides b, c.'],
  [' aus Umfang U und den Seiten a, c berechnet.', ' calculated from perimeter U and sides a, c.'],
  [' aus Umfang U und den Seiten a, b berechnet.', ' calculated from perimeter U and sides a, b.'],
  [' aus Fläche F und den Seiten b, c berechnet.', ' calculated from area F and sides b, c.'],
  [' aus Fläche F und den Seiten a, c berechnet.', ' calculated from area F and sides a, c.'],
  [' aus Fläche F und den Seiten a, b berechnet.', ' calculated from area F and sides a, b.'],
  [' aus Seite a und Umkreisradius R berechnet.', ' calculated from side a and circumradius R.'],
  [' aus Seite b und Umkreisradius R berechnet.', ' calculated from side b and circumradius R.'],
  [' aus Seite c und Umkreisradius R berechnet.', ' calculated from side c and circumradius R.'],
  [' mit Kosinussatz aus b, c und α berechnet.', ' calculated with the cosine rule from b, c and α.'],
  [' mit Kosinussatz aus a, c und β berechnet.', ' calculated with the cosine rule from a, c and β.'],
  [' mit Kosinussatz aus a, b und γ berechnet.', ' calculated with the cosine rule from a, b and γ.'],
  [' mit Heron aus den drei Seiten berechnet.', " calculated with Heron's formula from the three sides."],
  [' aus Fläche F und Halbumfang s berechnet.', ' calculated from area F and semiperimeter s.'],
  [' aus Hypotenuse c und Fläche F berechnet.', ' calculated from hypotenuse c and area F.'],
  [' aus Umfang U und Hypotenuse c berechnet.', ' calculated from perimeter U and hypotenuse c.'],
  [' aus den Höhen zu a, b und c übernommen.', ' taken from the heights to a, b and c.'],
  [' aus den Höhen zu a, b und c übernommen', ' taken from the heights to a, b and c'],
  [' aus Fläche F, Seite c und γ berechnet.', ' calculated from area F, side c and γ.'],
  [' aus Umfang U, Seite c und α berechnet.', ' calculated from perimeter U, side c and α.'],
  [' aus Umfang U, Seite c und γ berechnet.', ' calculated from perimeter U, side c and γ.'],
  [' aus Fläche F, Seite b und β berechnet.', ' calculated from area F, side b and β.'],
  [' aus Umfang U, Seite b und α berechnet.', ' calculated from perimeter U, side b and α.'],
  [' aus Umfang U, Seite b und β berechnet.', ' calculated from perimeter U, side b and β.'],
  [' aus Umfang U, Seite c und β berechnet.', ' calculated from perimeter U, side c and β.'],
  [' aus Fläche F, Seite a und α berechnet.', ' calculated from area F, side a and α.'],
  [' aus Umfang U, Seite a und α berechnet.', ' calculated from perimeter U, side a and α.'],
  [' aus Umfang U, Seite a und β berechnet.', ' calculated from perimeter U, side a and β.'],
  [' aus Umfang U, Seite b und γ berechnet.', ' calculated from perimeter U, side b and γ.'],
  [' aus Umfang U, Seite a und γ berechnet.', ' calculated from perimeter U, side a and γ.'],
  [' aus Umfang U und Kathete a berechnet.', ' calculated from perimeter U and leg a.'],
  [' aus Umfang U und Kathete b berechnet.', ' calculated from perimeter U and leg b.'],
  [' aus Fläche F und Kathete b berechnet.', ' calculated from area F and leg b.'],
  [' aus Hypotenuse c und Alpha berechnet.', ' calculated from hypotenuse c and Alpha.'],
  [' aus Fläche F und Kathete a berechnet.', ' calculated from area F and leg a.'],
  [' aus Fläche F und Höhe zu a berechnet.', ' calculated from area F and height to a.'],
  [' aus Fläche F und Höhe zu b berechnet.', ' calculated from area F and height to b.'],
  [' aus Fläche F und Höhe zu c berechnet.', ' calculated from area F and height to c.'],
  [' aus Seite a und Höhe zu a berechnet.', ' calculated from side a and height to a.'],
  [' aus Seite b und Höhe zu b berechnet.', ' calculated from side b and height to b.'],
  [' aus Seite c und Höhe zu c berechnet.', ' calculated from side c and height to c.'],
  [' aus Inkreisradius r und α berechnet.', ' calculated from inradius r and α.'],
  [' aus Hypotenuse c und Beta berechnet.', ' calculated from hypotenuse c and Beta.'],
  [' aus Hypotenuse und Winkel berechnet.', ' calculated from the hypotenuse and angle.'],
  [' aus Fläche F und Umfang U berechnet.', ' calculated from area F and perimeter U.'],
  [' aus Umkreisradius R und α berechnet.', ' calculated from circumradius R and α.'],
  [' aus Umkreisradius R und β berechnet.', ' calculated from circumradius R and β.'],
  [' aus Umkreisradius R und γ berechnet.', ' calculated from circumradius R and γ.'],
  [' aus Fläche F und Seite a berechnet.', ' calculated from area F and side a.'],
  [' aus Fläche F und Seite b berechnet.', ' calculated from area F and side b.'],
  [' aus Fläche F und Seite c berechnet.', ' calculated from area F and side c.'],
  [' aus Kathete a und Alpha berechnet.', ' calculated from leg a and Alpha.'],
  [' aus Kathete b und Alpha berechnet.', ' calculated from leg b and Alpha.'],
  [' aus Kathete a und Beta berechnet.', ' calculated from leg a and Beta.'],
  [' aus Kathete b und Beta berechnet.', ' calculated from leg b and Beta.'],
  [' aus den drei Seiten berechnet.', ' calculated from the three sides.'],
  [' aus Umkreisradius R berechnet.', ' calculated from circumradius R.'],
  [' aus Höhe zu b und γ berechnet.', ' calculated from height to b and γ.'],
  [' aus Höhe zu c und β berechnet.', ' calculated from height to c and β.'],
  [' aus Höhe zu a und γ berechnet.', ' calculated from height to a and γ.'],
  [' aus Höhe zu c und α berechnet.', ' calculated from height to c and α.'],
  [' aus Höhe zu a und β berechnet.', ' calculated from height to a and β.'],
  [' aus Höhe zu b und α berechnet.', ' calculated from height to b and α.'],
  [' aus Fläche F und α berechnet.', ' calculated from area F and α.'],
  [' aus Umfang U und α berechnet.', ' calculated from perimeter U and α.'],
  [' aus den drei Höhen berechnet.', ' calculated from the three heights.'],
  [' aus Halbumfang s berechnet.', ' calculated from semiperimeter s.'],
  [' aus Umfang U berechnet.', ' calculated from perimeter U.'],
  // Ganze Meldungen und Phrasen vor den Einzelwörtern weiter unten.
  // Diese Sätze enthalten " und Seite " bzw. " und Winkel " und müssen davor stehen.
  ['Zweite Lösung möglich, weil Höhe und Seite über den Sinus zwei Winkel liefern können.', 'Second solution possible because height and side can give two angles via the sine.'],
  ['Zweite Lösung möglich, weil ein Sinuswert zwei Winkel liefern kann.', 'Second solution possible because one sine value can give two angles.'],
  ['Prüfe die Seite gegenüber dem gegebenen Winkel: Sie muss lang genug sein, und einem stumpfen Winkel muss die längste Seite gegenüberliegen. Verlängere diese Seite oder verkleinere den Winkel.', 'Check the side opposite the given angle: it must be long enough, and an obtuse angle must be opposite the longest side. Lengthen that side or reduce the angle.'],
  ['Die Seitenlängen verletzen die Dreiecksungleichung.', 'The side lengths violate the triangle inequality.'],
  ['Das berechnete Ergebnis verletzt die Dreiecksungleichung.', 'The calculated result violates the triangle inequality.'],
  ['Das berechnete Ergebnis enthält keinen vollständigen endlichen Zahlensatz.', 'The calculated result does not contain a complete set of finite numbers.'],
  ['Das berechnete Ergebnis enthält ungültige Dreieckswinkel.', 'The calculated result contains invalid triangle angles.'],
  ['Das berechnete Dreieck liegt ausserhalb des darstellbaren Zahlenbereichs.', 'The calculated triangle lies outside the representable number range.'],
  ['Das Dreieck aus den drei Höhen liegt ausserhalb des darstellbaren Zahlenbereichs.', 'The triangle from the three heights lies outside the representable number range.'],
  ['Abgeleitete Dreieckswerte liegen ausserhalb des darstellbaren Zahlenbereichs.', 'Derived triangle values lie outside the representable number range.'],
  ['Der Winkel liegt ausserhalb des darstellbaren Zahlenbereichs.', 'The angle lies outside the representable number range.'],
  ['Das Umrechnungsergebnis liegt ausserhalb des darstellbaren Zahlenbereichs.', 'The conversion result lies outside the representable number range.'],
  ['Die Winkelsumme muss 180° betragen.', 'The angle sum must be 180°.'],
  ['Jeder Dreieckswinkel muss kleiner als 180 Grad sein.', 'Every triangle angle must be less than 180 degrees.'],
  ['Jeder Dreieckswinkel muss kleiner als 180° sein.', 'Every triangle angle must be less than 180°.'],
  ['Alpha und Beta müssen in einem rechtwinkligen Dreieck kleiner als 90° sein.', 'Alpha and Beta must be less than 90° in a right-angled triangle.'],
  ['In einem rechtwinkligen Dreieck müssen Alpha und Beta zusammen 90° ergeben.', 'In a right-angled triangle, Alpha and Beta must add up to 90°.'],
  ['Der angegebene Winkel ist zu gross für ein rechtwinkliges Dreieck.', 'The given angle is too large for a right-angled triangle.'],
  ['Die angegebenen Seiten bilden kein rechtwinkliges Dreieck.', 'The given sides do not form a right-angled triangle.'],
  ['Die angegebenen Winkel ergeben kein gültiges Dreieck.', 'The given angles do not form a valid triangle.'],
  ['Bei zwei Winkeln muss mindestens eine passende Seite bekannt sein.', 'With two angles, at least one matching side must be known.'],
  ['Für die Berechnung eines Dreiecks müssen mindestens drei verwertbare Angaben vorhanden sein. Höhen brauchen dafür eine passende Winkelangabe oder alle drei Höhen.', 'Calculating a triangle needs at least three usable inputs. Heights need a matching angle value or all three heights.'],
  ['Für ein rechtwinkliges Dreieck werden mindestens zwei verwertbare Angaben benötigt, darunter eine Seite.', 'A right-angled triangle needs at least two usable inputs, including one side.'],
  ['NaN oder unendliche Eingabewerte sind nicht gültig.', 'NaN or infinite input values are not valid.'],
  ['Negative Seiten, Höhen, Winkel, Flächen oder Kreiswerte sind nicht gültig.', 'Negative sides, heights, angles, areas or circle values are not valid.'],
  ['R = 2r beschreibt ein gleichseitiges Dreieck, aber kein rechtwinkliges Dreieck.', 'R = 2r describes an equilateral triangle, but not a right-angled triangle.'],
  ['R = 2r wäre gleichseitig, passt aber nicht zum rechtwinkligen Dreieck.', 'R = 2r would be equilateral, but does not match the right-angled triangle.'],
  ['Umfang U und Halbumfang s widersprechen sich. Es muss U = 2s gelten.', 'Perimeter U and semiperimeter s contradict each other. U = 2s must hold.'],
  ['Diese Kombination aus Angaben kann nicht eindeutig berechnet werden.', 'This combination of inputs cannot be calculated uniquely.'],
  ['Diese Angaben bestimmen das Dreieck nicht eindeutig. Es bleiben mehrere passende Dreiecke möglich.', 'These inputs do not determine the triangle uniquely. Several matching triangles remain possible.'],
  ['r und R bestimmen ein Dreieck nicht eindeutig. Nur im Sonderfall R = 2r ist das Dreieck gleichseitig; bei R > 2r gibt es mehrere mögliche Dreiecke. Ergänze z. B. eine Seite, zwei Winkel, Fläche oder Umfang.', 'r and R do not determine a triangle uniquely. Only in the special case R = 2r is the triangle equilateral; for R > 2r there are several possible triangles. Add, for example, a side, two angles, area or perimeter.'],
  ['Eine Seite, ihr Gegenwinkel und der Umkreisradius bestimmen das Dreieck nicht eindeutig. Diese drei Angaben hängen über Seite = 2R sin(Gegenwinkel) zusammen; ergänze z. B. noch einen weiteren Winkel, eine weitere Seite, eine Höhe, Fläche oder Umfang.', 'A side, its opposite angle and the circumradius do not determine the triangle uniquely. These three values are linked by side = 2R sin(opposite angle); add, for example, another angle, another side, a height, area or perimeter.'],
  ['Maß- und Kreiswerte legen die Größe fest, aber ohne genug Seiten- oder Winkelinformation nicht eindeutig die Form. Ergänze mindestens eine Seite mit passenden Winkeln, zwei Winkel oder weitere Seitenangaben.', 'Size and circle values fix the size, but without enough side or angle information they do not determine the shape uniquely. Add at least one side with matching angles, two angles or more side values.'],
  ['Aus den berechneten Seiten kann keine gültige Fläche für die Höhenprüfung bestimmt werden.', 'No valid area for the height check can be determined from the calculated sides.'],
  ['Der Inkreisradius kann mit diesen Winkeln nicht skaliert werden.', 'The inradius cannot be scaled with these angles.'],
  ['Die Fläche kann mit diesen Winkeln nicht im darstellbaren Zahlenbereich skaliert werden.', 'The area cannot be scaled within the representable number range with these angles.'],
  ['Die Fläche kann mit diesen Winkeln nicht skaliert werden.', 'The area cannot be scaled with these angles.'],
  ['Fläche F konnte nicht in Höhen umgerechnet werden.', 'Area F could not be converted into heights.'],
  ['Inkreisradius r und Umkreisradius R sind unmöglich.', 'Inradius r and circumradius R are impossible.'],
  ['Für jedes Dreieck gilt R ≥ 2r.', 'Every triangle has R ≥ 2r.'],
  ['Maximal wäre bei diesem Halbumfang ein gleichseitiges Dreieck möglich.', 'At most, an equilateral triangle would be possible for this semiperimeter.'],
  ['Maximal wäre ein gleichseitiges Dreieck im Umkreis möglich.', 'At most, an equilateral triangle in the circumcircle would be possible.'],
  ['Jede Seite muss höchstens 2R sein.', 'Each side must be at most 2R.'],
  ['In jedem Dreieck gilt', 'In every triangle,'],
  ['Die Hypotenuse c muss grösser als Kathete a sein.', 'Hypotenuse c must be longer than leg a.'],
  ['Die Hypotenuse c muss grösser als Kathete b sein.', 'Hypotenuse c must be longer than leg b.'],
  ['Der Umfang ist für Hypotenuse c zu klein.', 'The perimeter is too small for hypotenuse c.'],
  ['Der Umfang ist für Kathete a zu klein.', 'The perimeter is too small for leg a.'],
  ['Der Umfang ist für Kathete b zu klein.', 'The perimeter is too small for leg b.'],
  ['Umfang U ist für Seite a zu klein.', 'Perimeter U is too small for side a.'],
  ['Umfang U ist für Seite b zu klein.', 'Perimeter U is too small for side b.'],
  ['Umfang U ist für Seite c zu klein.', 'Perimeter U is too small for side c.'],
  ['Die Angaben ergeben keine darstellbaren Katheten.', 'The inputs do not give representable legs.'],
  ['Die Angaben ergeben keine gültigen Katheten.', 'The inputs do not give valid legs.'],
  ['Die Angaben ergeben keine positiven Katheten.', 'The inputs do not give positive legs.'],
  ['Die Angaben ergeben keine reellen Katheten.', 'The inputs do not give real legs.'],
  ['Die Angaben ergeben keine darstellbaren Seiten', 'The inputs do not give representable sides'],
  ['Die Angaben ergeben keine gültigen Seiten', 'The inputs do not give valid sides'],
  ['Die Angaben ergeben keine reellen Seiten', 'The inputs do not give real sides'],
  ['Die Angaben ergeben keine gültige Seite', 'The inputs do not give a valid side'],
  ['Die Angaben ergeben keinen gültigen Wert für', 'The inputs do not give a valid value for'],
  ['Die Angaben ergeben keinen gültigen Winkel', 'The inputs do not give a valid angle'],
  ['Die Angaben widersprechen sich bei Seite', 'The inputs contradict each other for side'],
  ['Die Angaben widersprechen sich bei Winkel', 'The inputs contradict each other for angle'],
  ['Die Angaben widersprechen sich bei Fläche F', 'The inputs contradict each other for area F'],
  ['Die Angaben widersprechen sich bei Umfang U', 'The inputs contradict each other for perimeter U'],
  ['Die Angaben widersprechen sich bei Halbumfang s', 'The inputs contradict each other for semiperimeter s'],
  ['Die Angaben widersprechen sich bei Inkreisradius r', 'The inputs contradict each other for inradius r'],
  ['Die Angaben widersprechen sich.', 'The inputs contradict each other.'],
  [' eingegeben, berechnet wäre ', ' as entered, but the calculation gives '],
  [', berechnet wäre ', ', calculated: '],
  ['Eingegeben ist ', 'Entered: '],
  ['Bekannt ist ', 'Known: '],
  [', aus dem Schritt „', '; the step “'],
  ['“ folgt ', '” gives '],
  [', aus der Lösung folgt ', ', the solution gives '],
  [' passt nicht zur berechneten Lösung.', ' does not match the calculated solution.'],
  ['Der eingegebene Winkel (', 'The entered angle ('],
  ['Die eingegebene Inkreisangabe', 'The entered incircle value'],
  ['Die eingegebene Umkreisangabe', 'The entered circumcircle value'],
  ['Die eingegebene ', 'The entered '],
  ['Der eingegebene ', 'The entered '],
  [' ist größer als Seite ', ' is greater than side '],
  ['; daraus kann kein gültiger Winkel ', '; therefore no valid angle '],
  [' entstehen.', ' can result.'],
  [' passen nicht zum Winkel ', ' do not match angle '],
  [' ist für den Umfang zu gross', ' is too large for the perimeter'],
  [' ist für den Umkreisradius R zu gross', ' is too large for the circumradius R'],
  [' ist für die Seiten a und b zu gross', ' is too large for sides a and b'],
  [' ist für die Seiten a und c zu gross', ' is too large for sides a and c'],
  [' ist für die Seiten b und c zu gross', ' is too large for sides b and c'],
  [' ist für Kathete a zu gross', ' is too large for leg a'],
  [' ist für Kathete b zu gross', ' is too large for leg b'],
  [' und die zwei bekannten Winkel', ' and the two known angles'],
  [' und die bekannten Winkel', ' and the known angles'],
  [' ergeben kein gültiges Dreieck', ' do not form a valid triangle'],
  [' ergeben kein rechtwinkliges Dreieck', ' do not form a right-angled triangle'],
  [' ergeben keine gültigen Seiten', ' do not give valid sides'],
  [' ergeben keine gültige Fläche', ' do not give a valid area'],
  [' ergeben keine gültige Hypotenuse', ' do not give a valid hypotenuse'],
  [' ergeben keine darstellbare Hypotenuse', ' do not give a representable hypotenuse'],
  ['Fläche F, Umfang U und Winkel ', 'Area F, perimeter U and angle '],
  ['Umfang U, Seite ', 'Perimeter U, side '],
  [' und Winkel ', ' and angle '],
  [' und Seite ', ' and side '],
  ['Der Inkreisradius r', 'The inradius r'],
  ['Die Fläche F', 'The area F'],
  ['Die drei Höhen', 'The three heights'],
  ['Ungültiger Radiantwert. Erlaubt sind Dezimalwerte oder π-Schreibweisen wie π/2, pi/3 oder 2*pi/3.', 'Invalid radian value. Decimal values or π notation such as π/2, pi/3 or 2*pi/3 are allowed.'],
  ['Ungültiger Radiantwert. Es ist höchstens ein Bruchstrich erlaubt.', 'Invalid radian value. At most one fraction bar is allowed.'],
  ['Ungültiger Radiantwert. Nutze z. B. π/2, pi/3 oder 2*pi/3.', 'Invalid radian value. Use e.g. π/2, pi/3 or 2*pi/3.'],
  ['Ungültiger Nenner im Radiantwert.', 'Invalid denominator in the radian value.'],
  ['Ungültiger Radiantwert.', 'Invalid radian value.'],
  ['Ungültiger Winkelwert.', 'Invalid angle value.'],
  ['Ungültiges Grad/Minute/Sekunde-Format.', 'Invalid degree/minute/second format.'],
  ['Ungültiges Gon/Neuminute/Neusekunde-Format.', 'Invalid gon/centesimal minute/centesimal second format.'],
  ['Grad-Symbol fehlt.', 'Degree symbol is missing.'],
  ["Gon-Symbol 'g' fehlt.", "Gon symbol 'g' is missing."],
  ['Gradwert ist ungültig.', 'Degree value is invalid.'],
  ['Minutenwert ist ungültig.', 'Minute value is invalid.'],
  ['Sekundenwert ist ungültig.', 'Second value is invalid.'],
  ['Gonwert ist ungültig.', 'Gon value is invalid.'],
  ['Neuminutenwert ist ungültig.', 'Centesimal-minute value is invalid.'],
  ['Neusekundenwert ist ungültig.', 'Centesimal-second value is invalid.'],
  ['Minuten müssen zwischen 0 und 59 liegen.', 'Minutes must be between 0 and 59.'],
  ['Sekunden müssen zwischen 0 und 59 liegen.', 'Seconds must be between 0 and 59.'],
  ['Neuminuten müssen zwischen 0 und 99 liegen.', 'Centesimal minutes must be between 0 and 99.'],
  ['Neusekunden müssen zwischen 0 und 99 liegen.', 'Centesimal seconds must be between 0 and 99.'],
  ['Unbekannte Eingabeeinheit: ', 'Unknown input unit: '],
  ['Unbekannte Ausgabeeinheit: ', 'Unknown output unit: '],
  ['Unbekannte Winkeleinheit: ', 'Unknown angle unit: '],
  [') überschreitet den Maximalwert für ', ') exceeds the maximum value for '],
  ['Gleichseitiges Dreieck aus R = 2r erkannt', 'Equilateral triangle detected from R = 2r'],
  ['; Seite a berechnet.', '; side a calculated.'],
  ['; Seite b berechnet.', '; side b calculated.'],
  ['; Seite c berechnet.', '; side c calculated.'],
  ['Seiten aus Umkreisradius R und den Winkeln über a = 2R sin(α) berechnet.', 'Sides calculated from circumradius R and the angles via a = 2R sin(α).'],
  ['Seiten aus Umfang U und den Winkeln über den Sinussatz berechnet.', 'Sides calculated from perimeter U and the angles via the sine rule.'],
  ['Seiten aus Halbumfang s und den Winkeln über den Sinussatz berechnet.', 'Sides calculated from semiperimeter s and the angles via the sine rule.'],
  ['Seiten aus Fläche F und den Winkeln über die Sinussatz-Skala berechnet.', 'Sides calculated from area F and the angles via the sine-rule scale.'],
  ['Seiten aus Inkreisradius r und den Winkeln über die Sinussatz-Skala berechnet.', 'Sides calculated from inradius r and the angles via the sine-rule scale.'],
  ['Seiten aus den drei Höhen über inverse Seitenverhältnisse', 'Sides from the three heights via inverse side ratios'],
  ['Dritten Winkel über Winkelsumme und Seiten über Sinussatz', 'Third angle via angle sum and sides via sine rule'],
  [' über Sinussatz berechnet.', ' calculated via the sine rule.'],
  [' über Winkelsumme berechnet.', ' calculated from the angle sum.'],
  [' mit Pythagoras berechnet.', ' calculated with Pythagoras.'],
  [' aus Umfang U und Winkeln berechnet.', ' calculated from perimeter U and the angles.'],
  [' aus Halbumfang s und Winkeln berechnet.', ' calculated from semiperimeter s and the angles.'],
  [' aus Fläche F und Winkeln berechnet.', ' calculated from area F and the angles.'],
  [' aus Inkreisradius r und Winkeln berechnet.', ' calculated from inradius r and the angles.'],
  [' aus Winkeln berechnet.', ' calculated from the angles.'],
  [' aus numerischer Lösung übernommen.', ' taken from the numerical solution.'],
  [' als letzter Winkel aus Winkelsumme und ', ' as the last angle from the angle sum and '],
  ['Zweite mögliche SSA-Lösung vorhanden.', 'Second possible SSA solution available.'],
  ['Zweite Lösung aus Fläche und zwei Seiten vorhanden.', 'Second solution from area and two sides available.'],
  ['Zweite Lösung durch Vertauschen von ', 'Second solution by swapping '],
  ['Dies ist die zweite mögliche SSA-Lösung.', 'This is the second possible SSA solution.'],
  ['Dies ist die zweite mögliche Lösung aus Fläche und zwei Seiten.', 'This is the second possible solution from area and two sides.'],
  ['Dies ist die zweite mögliche Beschriftung der Katheten.', 'This is the second possible labelling of the legs.'],
  ['Die beiden Katheten können ohne eine Angabe zu a, b, Alpha oder Beta vertauscht beschriftet werden.', 'Without a value for a, b, Alpha or Beta, the two legs can be labelled the other way round.'],
  ['Dieser Wert ist Teil der gefundenen Seiten a, b und c.', 'This value is part of the found sides a, b and c.'],
  ['Der allgemeine Gleichungslöser hat mehrere passende Dreiecke gefunden; angezeigt wird eine gültige Lösung.', 'The general equation solver found several matching triangles; one valid solution is shown.'],
  ['Numerischer Lösungsweg.', 'Numerical solution path.'],
  ['Zielwerte aus deinen Eingaben: ', 'Target values from your inputs: '],
  ['deine Eingaben', 'your inputs'],
  ['Ablauf:', 'Procedure:'],
  ['1. Die App probiert Startwerte für a, b und c.', '1. The app tries start values for a, b and c.'],
  ['2. Aus diesen Seiten berechnet sie Winkel, Höhen, Umfang und Kreiswerte zurück.', '2. From these sides it calculates the angles, heights, perimeter and circle values back.'],
  ['3. Jeder berechnete Wert wird mit deinem Zielwert verglichen.', '3. Each calculated value is compared with your target value.'],
  ['4. Die Abweichungen werden zum Fehlermaß E zusammengefasst.', '4. The deviations are combined into the error measure E.'],
  ['5. Dann werden a, b und c verbessert, bis E fast 0 ist und alle Angaben gleichzeitig passen.', '5. Then a, b and c are improved until E is almost 0 and all inputs match at the same time.'],
  ['Dieser Lauf: ', 'This run: '],
  [' Startversuche, ', ' start attempts, '],
  [' Fehlerprüfungen, ', ' error checks, '],
  [' Verbesserungsrunden.', ' improvement rounds.'],
  ['Seite kleiner als Halbumfang', 'Side smaller than semiperimeter'],
  ['Maximale Fläche bei gegebenem Umfang', 'Maximum area for the given perimeter'],
  ['Maximaler Inkreisradius bei gegebenem Umfang', 'Maximum inradius for the given perimeter'],
  ['Euler-Ungleichung für Inkreis und Umkreis', 'Euler inequality for incircle and circumcircle'],
  ['Kein eindeutiger Rechenweg', 'No unique calculation path'],
  ['Aus den verwertbaren Angaben konnte kein vollständiges Dreieck aufgebaut werden.', 'No complete triangle could be built from the usable inputs.'],
  ['Der Solver konnte die Angaben nicht zu einem vollständigen Dreieck auflösen.', 'The solver could not resolve the inputs into a complete triangle.'],
  ['Die eingegebenen Werte reichen unmittelbar für den gewählten Dreiecksfall.', 'The entered values are directly sufficient for the selected triangle case.'],
  ['Direkt lösbar', 'Directly solvable'],
  ['Nicht lösbar', 'Not solvable'],
  ['Halbumfang in Umfang umrechnen', 'Convert semiperimeter to perimeter'],
  ['Der Solver arbeitet intern bei Umfangsbeziehungen mit U.', 'Internally, the solver uses U for perimeter relations.'],
  ['Aus dem eingegebenen Inkreisdurchmesser wird r gebildet.', 'r is derived from the entered incircle diameter.'],
  ['Aus dem eingegebenen Inkreisumfang wird r gebildet.', 'r is derived from the entered incircle circumference.'],
  ['Aus der eingegebenen Inkreisfläche wird r gebildet.', 'r is derived from the entered incircle area.'],
  ['Aus dem eingegebenen Umkreisdurchmesser wird R gebildet.', 'R is derived from the entered circumcircle diameter.'],
  ['Aus dem eingegebenen Umkreisumfang wird R gebildet.', 'R is derived from the entered circumcircle circumference.'],
  ['Aus der eingegebenen Umkreisfläche wird R gebildet.', 'R is derived from the entered circumcircle area.'],

  ['Nicht eindeutig lösbar', 'Not uniquely solvable'],
  ['Eindeutig lösbar', 'Uniquely solvable'],
  ['Nicht eindeutig', 'Not unique'],
  ['Nicht möglich', 'Not possible'],
  ['Noch offen', 'Still open'],
  ['Mehrdeutig', 'Ambiguous'],
  ['Berechenbar', 'Solvable'],
  ['Lösbar', 'Solvable'],
  ['Unvollständig', 'Incomplete'],
  ['Form bestimmbar', 'Shape determinable'],
  ['Form bestimmt', 'Shape determined'],
  ['Prüfbar', 'Checkable'],
  ['Vorhanden', 'Available'],
  ['Ungleichseitig', 'scalene'],
  ['ungleichseitig', 'scalene'],
  ['Gleichschenklig', 'isosceles'],
  ['gleichschenklig', 'isosceles'],
  ['gleichseitig', 'equilateral'],
  ['Gleichseitig', 'Equilateral'],
  ['Skalierung', 'Scale'],
  ['Teilinfo', 'Partial info'],
  ['Optional.', 'Optional.'],
  ['spitzwinklig', 'acute'],
  ['stumpfwinklig', 'obtuse'],

  ['Zusätzliche Formeln andere Lösung', 'Additional formulas for other solution'],
  ['Zusatzwerte andere Lösung', 'Derived values for other solution'],
  ['Neuminutenwert muss ganzzahlig sein, sobald Neusekunden angegeben sind.', 'Centesimal-minute value must be an integer when centesimal seconds are provided.'],
  ['Minutenwert muss ganzzahlig sein, sobald Sekunden angegeben sind.', 'Minute value must be an integer when seconds are provided.'],
  ['Gonwert muss ganzzahlig sein, sobald Neuminuten angegeben sind.', 'Gon value must be an integer when centesimal minutes are provided.'],
  ['Gradwert muss ganzzahlig sein, sobald Minuten angegeben sind.', 'Degree value must be an integer when minutes are provided.'],
  ['Winkelwerte dürfen nicht negativ sein.', 'Angle values must not be negative.'],
  ['Gamma muss im rechtwinkligen Modus 90° betragen.', 'Gamma must be 90° in right-angled mode.'],
  ['konnte beim Einheitenwechsel nicht umgerechnet werden', 'could not be converted when changing units'],
  ['passt nicht zum bereits eingegebenen Wert', 'does not match the already entered value'],
  ['ist kein gültiger Zahlenwert', 'is not a valid number'],
  ['darf nicht negativ sein', 'must not be negative'],
  ['Andere mögliche Lösung', tRef('section.other_solution')],
  ['Zusätzliche Formeln', tRef('section.extra_formulas')],
  ['Direkte Werte', tRef('section.direct_values')],
  ['Kreiswerte', tRef('section.circle_values')],
  ['Zusatzwerte', tRef('section.extra_values')],
  ['Berechnung', tRef('section.calculation')],
  ['Gegeben', tRef('section.given')],
  ['Ergebnis', tRef('section.result')],
  ['Details', tRef('section.details')],

  // Mehrwortphrasen vor den Einzelwörtern "nicht", " Seiten" und "Höhen" weiter unten.
  ['zu gross', 'too large'],
  ['zu klein', 'too small'],
  ['zu kurz', 'too short'],
  ['kleiner als', 'less than'],
  ['grösser als', 'greater than'],
  ['größer als', 'greater than'],
  ['passt nicht zur', 'does not match the'],
  ['passt nicht zum', 'does not match the'],
  ['passen nicht zum', 'do not match the'],
  ['passt nicht', 'does not match'],
  ['passen nicht', 'do not match'],
  ['den drei Seiten', 'the three sides'],
  ['den drei Höhen', 'the three heights'],
  ['den Winkeln', 'the angles'],
  ['den Seiten', 'the sides'],
  ['den Höhen', 'the heights'],

  ['Inkreisdurchmesser', 'Incircle diameter'],
  ['Inkreisumfang', 'Incircle circumference'],
  ['Inkreisfläche', 'Incircle area'],
  ['Inkreisradius', 'Incircle radius'],
  ['Umkreisdurchmesser', 'Circumcircle diameter'],
  ['Umkreisumfang', 'Circumcircle circumference'],
  ['Umkreisfläche', 'Circumcircle area'],
  ['Umkreisradius', 'Circumcircle radius'],
  ['Inkreis', 'Incircle'],
  ['Umkreis', 'Circumcircle'],
  ['Kosinussatz', 'cosine rule'],
  ['Sinussatz', 'sine rule'],
  ['Winkelsumme', 'angle sum'],
  ['Halber Umfang', 'Semiperimeter'],
  ['Zusatzwert', 'Derived value'],
  ['vollständigen', 'complete'],
  ['vollständig', 'complete'],
  ['Halbumfang', 'Semiperimeter'],
  ['Umfang', 'Perimeter'],
  ['Fläche', 'Area'],
  ['Höhen', 'Heights'],
  ['Höhe zu a', 'Height to a'],
  ['Höhe zu b', 'Height to b'],
  ['Höhe zu c', 'Height to c'],
  ['Höhe', 'Height'],
  ['Hypotenuse c', 'Hypotenuse c'],
  ['Katheten a und b', 'Legs a and b'],
  ['Kathete a', 'Leg a'],
  ['Kathete b', 'Leg b'],
  ['Seite a', 'Side a'],
  ['Seite b', 'Side b'],
  ['Seite c', 'Side c'],
  ['1 Seiten', '1 side'],
  [' Seiten', ' sides'],
  ['Seiten', 'Sides'],
  ['Winkel Alpha', 'Angle Alpha'],
  ['Winkel Beta', 'Angle Beta'],
  ['Winkel Gamma', 'Angle Gamma'],
  ['Winkelangaben normalisieren', 'Normalize angle values'],
  ['Winkel α', 'Angle α'],
  ['Winkel β', 'Angle β'],
  ['Winkel γ', 'Angle γ'],
  ['1 Winkel', '1 angle'],
  [' Winkel', ' angles'],
  ['Winkel', 'Angle'],
  ['Dreiecksart', 'Triangle type'],
  ['Dreieck', 'Triangle'],
  ['Kreise', 'Circles'],
  ['Gesamt', 'Overall'],

  ['normalisieren', 'normalize'],
  ['umrechnen', 'convert'],
  ['berechnet', 'calculated'],
  ['berechnen', 'calculate'],
  ['über', 'via'],
  [' aus ', ' from '],
  [' mit ', ' using '],
  [' und ', ' and '],
  [' der ', ' the '],
  [' die ', ' the '],
  [' das ', ' the '],
  ['Ungültiger', 'Invalid'],
  ['Ungültiges', 'Invalid'],
  ['Ungültigen', 'Invalid'],
  ['Ungültige', 'Invalid'],
  ['ungültigen', 'invalid'],
  ['ungültiges', 'invalid'],
  ['ungültiger', 'invalid'],
  ['ungültige', 'invalid'],
  ['ungültig', 'invalid'],
  ['möglichen', 'possible'],
  ['mögliches', 'possible'],
  ['möglicher', 'possible'],
  ['mögliche', 'possible'],
  ['möglich', 'possible'],
  ['gültigen', 'valid'],
  ['gültiges', 'valid'],
  ['gültiger', 'valid'],
  ['gültige', 'valid'],
  ['gültig', 'valid'],
  ['nicht', 'not'],
  ['mehrere', 'multiple'],
  ['eindeutig', 'unique'],
  ['rechtwinkligen', 'right-angled'],
  ['rechtwinkliges', 'right-angled'],
  ['rechtwinkliger', 'right-angled'],
  ['rechtwinklige', 'right-angled'],
  ['rechtwinklig', 'right-angled'],
  ['normalisiert', tRef('source.normalized')],
  ['abgeleitet', tRef('source.derived')],
  ['erkannt', tRef('source.detected')],

  // Restwörter und kurze Phrasen. Dank Wortgrenzen ersetzen sie nur ganze Wörter.
  ['numerischer Lösung', 'numerical solution'],
  ['Numerischer', 'Numerical'],
  ['numerischen', 'numerical'],
  ['Seitenlängen', 'side lengths'],
  ['Dreiecksungleichung', 'triangle inequality'],
  ['Dreieckswinkel', 'triangle angles'],
  ['Dreiecke', 'triangles'],
  ['Winkeln', 'angles'],
  ['Lösungsweg', 'solution path'],
  ['Lösungen', 'solutions'],
  ['Lösung', 'solution'],
  ['Katheten', 'legs'],
  ['Kathete', 'leg'],
  ['Seite', 'side'],
  ['Angaben', 'inputs'],
  ['Angabe', 'input'],
  ['Werte', 'values'],
  ['Wert', 'value'],
  ['Supplementwinkel', 'supplementary angle'],
  ['Gegenwinkel', 'opposite angle'],
  ['Höhenwinkel', 'height angle'],
  ['Höhenprüfung', 'height check'],
  ['Kreisprüfung', 'Circle check'],
  ['Winkeleinheit', 'angle unit'],
  ['Winkelwert', 'angle value'],
  ['Winkelumrechnung', 'angle conversion'],
  ['Zusatzwerten', 'derived values'],
  ['Kreisfläche', 'circle area'],
  ['Kreisumfang', 'circle circumference'],
  ['eindeutiger', 'unique'],
  ['eindeutiges', 'unique'],
  ['eindeutigen', 'unique'],
  ['eindeutige', 'unique'],
  ['Mehrdeutiger', 'Ambiguous'],
  ['Mehrdeutige', 'Ambiguous'],
  ['mehrdeutiges', 'ambiguous'],
  ['mehrdeutiger', 'ambiguous'],
  ['mehrdeutige', 'ambiguous'],
  ['Gleichseitiges', 'Equilateral'],
  ['Gleichseitiger', 'Equilateral'],
  ['gleichseitiges', 'equilateral'],
  ['gleichseitiger', 'equilateral'],
  ['gleichseitigen', 'equilateral'],
  ['Unmögliche', 'Impossible'],
  ['Unmöglich', 'Impossible'],
  ['unmöglich', 'impossible'],
  ['berechneten', 'calculated'],
  ['berechnete', 'calculated'],
  ['eingegebenen', 'entered'],
  ['eingegebene', 'entered'],
  ['angegebenen', 'given'],
  ['angegebene', 'given'],
  ['normalisierte', 'normalized'],
  ['vollständiges', 'complete'],
  ['unvollständigen', 'incomplete'],
  ['darstellbaren', 'representable'],
  ['verwertbaren', 'usable'],
  ['verwertbare', 'usable'],
  ['passenden', 'matching'],
  ['passender', 'matching'],
  ['passende', 'matching'],
  ['bekannten', 'known'],
  ['bekannt', 'known'],
  ['Zweite', 'Second'],
  ['zweiter', 'second'],
  ['zweite', 'second'],
  ['Dritter', 'Third'],
  ['dritte', 'third'],
  ['letzter', 'last'],
  ['weitere', 'further'],
  ['übernommen', 'taken over'],
  ['bestätigt', 'confirmed'],
  ['vorhanden', 'available'],
  ['Vertauschen', 'swapping'],
  ['verletzen', 'violate'],
  ['verletzt', 'violates'],
  ['ergeben', 'give'],
  ['bestimmen', 'determine'],
  ['liefern', 'provide'],
  ['Ergänze', 'Add'],
  ['ergänze', 'add'],
  ['mindestens', 'at least'],
  ['höchstens', 'at most'],
  ['müssen', 'must'],
  ['muss', 'must'],
  ['können', 'can'],
  ['kann', 'can'],
  ['konnte', 'could'],
  ['Dies ist', 'This is'],
  ['Hier ist', 'Here'],
  ['Hier:', 'Here:'],
  ['Dieser', 'This'],
  ['Diese', 'These'],
  ['Die ', 'The '],
  ['Der ', 'The '],
  ['Das ', 'The '],
  ['Für', 'For'],
  ['für', 'for'],
  ['ist', 'is'],
  ['sind', 'are'],
  ['zur', 'to the'],
  ['zum', 'to the'],
  ['zu', 'to'],
  ['keinen', 'no'],
  ['keine', 'no'],
  ['kein', 'no'],
  ['oder', 'or'],
  ['nur', 'only'],
  ['Nur', 'Only'],
  ['noch', 'still'],
  ['ohne', 'without'],
  ['weil', 'because'],
  ['durch', 'by'],
  ['zwischen', 'between'],
  ['zwei', 'two'],
  ['drei', 'three'],
  ['jedes', 'every'],
  ['jedem', 'every'],
  ['Jede', 'Every'],
  ['Jeder', 'Every'],
  ['aber', 'but'],
  ['alle', 'all'],
  ['auch', 'also'],
  ['im', 'in the'],
  ['von', 'of'],
  ['den', 'the'],
  ['dem', 'the'],
  ['des', 'of the'],
  ['aus', 'from'],
  ['einen', 'a'],
  ['einem', 'a'],
  ['einer', 'a'],
  ['eines', 'of a'],
  ['eine', 'a'],
  ['ein', 'a'],
];

// text = text.ReplaceAll(…, …) in EnglishFormula (ohne Gross-/Kleinschreibung).
const FORMULA_REPLACEMENTS = [
  ['\\text{gleichseitig}', '\\text{equilateral}'],
  ['\\text{gleichschenklig}', '\\text{isosceles}'],
  ['\\text{ungleichseitig}', '\\text{scalene}'],
  ['\\text{rechtwinklig}', '\\text{right-angled}'],
  ['\\text{spitzwinklig}', '\\text{acute}'],
  ['\\text{stumpfwinklig}', '\\text{obtuse}'],
  ['Ungleichseitig', 'scalene'],
  ['ungleichseitig', 'scalene'],
  ['Gleichschenklig', 'isosceles'],
  ['gleichschenklig', 'isosceles'],
  ['Gleichseitig', 'equilateral'],
  ['gleichseitig', 'equilateral'],
  ['rechtwinklig', 'right-angled'],
  ['spitzwinklig', 'acute'],
  ['stumpfwinklig', 'obtuse'],
  ['\\text{Dreiecksart}', '\\text{Triangle type}'],
  ['\\text{gesucht}', '\\text{wanted}'],
  ['\\text{Fehlermaß }', '\\text{error measure }'],
  ['\\text{berechnet}', '\\text{calculated}'],
  ['\\text{Ziel}', '\\text{target}'],
  ['\\text{alle Eingaben passen}', '\\text{all inputs match}'],
  ['\\text{mehrere Formen möglich}', '\\text{multiple shapes possible}'],
  ['\\text{nur, wenn dadurch ein gültiger dritter Winkel bleibt}', '\\text{only if this leaves a valid third angle}'],
  ['\\text{ nur, wenn dadurch ein gültiger dritter Winkel bleibt}', '\\text{ only if this leaves a valid third angle}'],
  ['\\text{zwei bekannte Winkel}', '\\text{two known angles}'],
  ['\\text{ aus numerischer Lösung}', '\\text{ from numerical solution}'],
  ['\\text{Zielwerte}', '\\text{target values}'],
  ['\\text{Suche}', '\\text{search}'],
  ['\\text{ Starts}', '\\text{ starts}'],
  ['\\text{ Prüfungen}', '\\text{ checks}'],
  ['\\text{ Runden}', '\\text{ rounds}'],
  ['\\text{Eingaben}', '\\text{inputs}'],
  ['\\text{ nicht möglich}', '\\text{ not possible}'],
  ['\\text{ möglich, aber allein nicht eindeutig}', '\\text{ possible, but not unique on its own}'],
];

const FORMULA_PATTERNS = FORMULA_REPLACEMENTS.map(([find, replacement]) => [new RegExp(escapeRegExp(find), 'giu'), replacement]);

// =================================================================================================================
// nur Web – Zusätze, die es in L10n.xojo_code nicht gibt (von Hand gepflegt, nicht vom Generator)
// =================================================================================================================
// Texte, die die Web-Fassung erst zur Laufzeit zusammensetzt und die die Desktop-Übersetzung nur teilweise kennt:
// das Protokoll des Winkelparsers mit den eingesetzten Werten („Dezimalwert direkt aus Eingabe: 50“), die Meldung
// zum Maximalwert einer Einheit, die Statuszeile „Noch hilfreich: …“ und ein Ratschlag, den es nur im Web gibt.
// Sie greifen in auto() VOR den Desktop-Einträgen, aber nur auf diese vollständigen Formen (mit Werten bzw. als
// ganzer Text). Die einzelnen Literale des Desktops ergeben darum dasselbe wie vorher – das prüft tests-i18n.js gegen
// tests-i18n-fixtures.js; ändert ein Zusatz dort ein Ergebnis, ist er hier falsch gefasst. Übersetzte Stellen
// schützt ein eigener Platzhalter (Zeichen aus dem privaten Unicode-Bereich, ohne Buchstaben und Ziffern), damit die
// Desktop-Tabellen sie nicht noch einmal anfassen. translationTables() liefert diesen Block nicht mit.

// Einheiten mit den deutschen Desktop-Namen (js/angle.js) in Sätzen wie „maximum value for degrees (360)“
const WEB_UNIT_NAMES = new Map([
  ['grad', 'degrees'], ['gon', 'gon'], ['radiant', 'radians'], ['umdrehung', 'turns'], ['bogenminute', 'arcminutes'],
  ['bogensekunde', 'arcseconds'], ['nato mil', 'NATO mils'], ['sowjetischer mil', 'Soviet mils'],
  ['grad, minute, sekunde', 'degrees, minutes, seconds'], ['gon, neuminute, neusekunde', 'gon, centesimal minutes, centesimal seconds'],
]);

function webUnitName(unit) {
  return WEB_UNIT_NAMES.get(trimLower(unit)) ?? unit;
}

// Vorschläge der Statuszeile (MainWindow.UpdateInputGuidance), nur zusammen mit „Noch hilfreich: “
const WEB_SUGGESTIONS = new Map([
  ['klassisch: fehlende Seite/Winkel', 'classic: a missing side or angle'],
  ['2 Seiten: dritte Seite, eingeschlossener Winkel, Fläche, Umfang oder R', '2 sides: third side, included angle, area, perimeter or R'],
  ['Seite+Winkel: zweiter Winkel oder passende zweite Seite', 'side + angle: a second angle or a matching second side'],
  ['Höhen: passenden Winkel oder alle drei Höhen', 'heights: a matching angle or all three heights'],
  ['Mass/Kreiswert: zwei Winkel', 'size/circle value: two angles'],
  ['Skalierung: Seite, Fläche, Umfang oder Kreiswert', 'scale: side, area, perimeter or circle value'],
  ['Fläche: zweite Seite oder passender Winkel', 'area: a second side or a matching angle'],
  ['rechtwinklig: Seite oder α/β', 'right-angled: a side or α/β'],
]);
const WEB_SUGGESTION_PATTERN = `(?:${[...WEB_SUGGESTIONS.keys()].map(escapeRegExp).join('|')})`;

// ganze Texte, exakt (mit Gross-/Kleinschreibung): Ratschläge, die es nur im Web gibt (js/solution.js failureAdvice).
// „Inkreisradius/Umkreisradius aus Durchmesser“ übersetzt inzwischen L10n.xojo_code selbst.
const WEB_CASES = new Map([
  // Prüfrunde 3 (T2, T10, T13): Fehlerseite bei ungültiger Eingabe, „Rechenkern“ statt „Solver“
  ['Der Rechenkern konnte die Angaben nicht zu einem vollständigen Dreieck auflösen.', 'The calculation could not turn the inputs into a complete triangle.'],
  ['Eingabe prüfen', 'Check the input'],
  // Prüfrunde 3 (T9): deutsche Fallkürzel im deutschen Text (T11: „Es fehlen Angaben.“ weiter unten ohne zweiten Doppelpunkt)
  ['SWS/SSW kann eindeutig oder mehrdeutig sein.', 'SAS/SSA can be unique or ambiguous.'],
  ['Gerechnet wird erst, wenn das rot markierte Feld einen gültigen Wert hat.', 'The calculation runs once the field marked in red has a valid value.'],
  ['Es fehlen Angaben. Ein Dreieck braucht drei unabhängige Werte, darunter mindestens eine Länge.',
    'Data is missing. A triangle needs three independent values, at least one of them a length.'],
  ['Nur, wenn dadurch ein gültiger dritter Winkel bleibt.', 'Only if this leaves a valid third angle.'],
  // Prüfrunde 2, TB2-4: Kachel „Seiten/Winkel“ bei einem Widerspruch
  ['Überbestimmt', 'Overdetermined'],
  ['Widersprüchlich', 'Contradictory'],
  // Prüfrunde 05.12., TB-16: Rat bei Eingabefehlern
  ['Gib eine Zahl mit Punkt oder Komma ein, ohne Einheit, z. B. 4.5 oder 4,5.',
    'Enter a number with a decimal point or comma and without a unit, e.g. 4.5 or 4,5.'],
  ['Gib den Winkel als Zahl in der gewählten Einheit ein, z. B. 30 oder 30,5; in Grad auch 30°15′20″, in Radiant auch π/3.',
    'Enter the angle as a number in the selected unit, e.g. 30 or 30.5; in degrees also 30°15′20″, in radians also π/3.'],
  ['Im Dreieck sind alle Längen, Flächen und Winkel positiv. Gib den Wert ohne Minuszeichen ein.',
    'In a triangle, all lengths, areas and angles are positive. Enter the value without a minus sign.'],
  ['Gib einen Wert grösser als 0 ein oder lass das Feld leer, wenn der Wert nicht gegeben ist.',
    'Enter a value greater than 0, or leave the field empty if the value is not given.'],
  ['Rechne zum Beispiel in Kilometern statt in Millimetern (oder umgekehrt) und rechne das Ergebnis danach zurück.',
    'For example, calculate in kilometres instead of millimetres (or the other way round) and convert the result back afterwards.'],
  ['Prüfe die Eingaben: Bei so flachen Dreiecken genügen kleine Rundungen, damit die Werte nicht mehr zusammenpassen. Gib die Werte wenn möglich genauer an.',
    'Check the inputs: with such flat triangles, small roundings are enough to make the values inconsistent. Enter the values more precisely if possible.'],
  ['Prüfe die Eingaben auf Tippfehler und darauf, ob jeder Wert im richtigen Feld steht (z. B. h_a und h_b).',
    'Check the inputs for typos and whether each value is in the right field (e.g. h_a and h_b).'],
]);

// Zeilen bzw. Sätze mit eingesetzten Werten: [RegExp, Ersatz (Funktion mit den Gruppen des Treffers)]
const WEB_PATTERNS = [
  [/Dezimalwert direkt aus Eingabe: (\S+)/g, (m, value) => `Decimal value taken directly from the input: ${value}`],
  [/Radiantwert direkt aus Eingabe: (\S+)/g, (m, value) => `Radian value taken directly from the input: ${value}`],
  [/Radiantwert mit π-Schreibweise: ([^\n]+?) = (\S+) rad/g, (m, input, value) => `Radian value in π notation: ${input} = ${value} rad`],
  [/Eingabe in Grad\/Minute\/Sekunde:(\r?\n[ \t]*)• Dezimalgrad = ([^\n]+)/g,
    (m, gap, value) => `Input in degrees/minutes/seconds:${gap}• decimal degrees = ${value}`],
  [/Eingabe in Gon\/Neuminute\/Neusekunde:(\r?\n[ \t]*)• Dezimalgon = ([^\n]+)/g,
    (m, gap, value) => `Input in gon/centesimal minutes/centesimal seconds:${gap}• decimal gon = ${value}`],
  [/Normalisierte Umrechnung:(\r?\n[ \t]*)• Eingabe in Radiant = ([^\n]+)(\r?\n[ \t]*)• Ausgabe in ([^\n=]+?) = ([^\n]*)/g,
    (m, gap1, radians, gap2, unit, value) => `Normalized conversion:${gap1}• input in radians = ${radians}${gap2}• output in ${webUnitName(unit)} = ${value}`],
  [/Der eingegebene Winkel \(([^()\n]+)\) überschreitet den Maximalwert für ([^()\n]+?) \(([^()\n]+)\)\./g,
    (m, value, unit, maximum) => `The entered angle (${value}) exceeds the maximum value for ${webUnitName(unit)} (${maximum}).`],
  [new RegExp(`^Noch hilfreich: (${WEB_SUGGESTION_PATTERN}(?:, ${WEB_SUGGESTION_PATTERN})*)$`, 'g'), (m, list) => {
    const items = [];
    let rest = list;
    while (rest) {
      const known = [...WEB_SUGGESTIONS.keys()].find((item) => rest === item || rest.startsWith(`${item}, `));
      if (!known) return m; // nicht vollständig bekannt: unverändert (dann übersetzt der Desktop-Teil)
      items.push(WEB_SUGGESTIONS.get(known));
      rest = rest.slice(known.length + 2);
    }
    return `Still useful: ${items.join(', ')}`;
  }],
  // Prüfrunde 05.12., TB-15: „Angabe a muss grösser als 0 sein.“, „Winkel Alpha muss grösser als 0 sein.“
  [/muss grösser als 0 sein\./g, () => 'must be greater than 0.'],
  // Nicht mehr hier: der Fall „nach den ersten Schritten“ (der Rechenkern meldet dann „Propagation“) und die
  // zusammengesetzten Schritttitel „Seite b aus Umfang U, Seite a und Winkel γ berechnet.“ usw. (L10n.xojo_code).
];

// Ganze Sätze, die es nur im Web gibt (Prüfrunde 05.12.), auch mit Vorsatz wie „Fehler: “ oder „Nicht lösbar: “
const WEB_SENTENCES = [
  ['Zu diesen Angaben wurde kein passendes Dreieck gefunden. Prüfe die Werte; bei sehr flachen Dreiecken hilft eine Seite oder ein Winkel als zusätzliche Angabe.',
    'No matching triangle was found for these inputs. Check the values; for very flat triangles, an additional side or angle helps.'],
  ['Die Zahlen sind zu gross oder zu klein, um genau zu rechnen. Wähle eine andere Einheit, damit die Werte näher bei 1 liegen.',
    'The numbers are too large or too small to calculate accurately. Choose a different unit so that the values are closer to 1.'],
  ['Das Dreieck ist zu flach, um seine Fläche genau zu berechnen (ein Winkel liegt unter etwa 0.001°).',
    'The triangle is too flat to calculate its area accurately (one angle is below about 0.001°).'],
  // TB-22: Schritttitel als Sätze und mit Formelzeichen statt „Alpha“/„Beta“ (js/trig-core.js)
  ['α über den Sinus aus a und c berechnet.', 'α calculated with the sine from a and c.'],
  ['β über den Sinus aus b und c berechnet.', 'β calculated with the sine from b and c.'],
  ['α als Ergänzung von β zu 90° berechnet.', 'α calculated as the complement of β to 90°.'],
  ['β als Ergänzung von α zu 90° berechnet.', 'β calculated as the complement of α to 90°.'],
  ...['α', 'β'].flatMap((angle) => [
    ...['a', 'b'].map((leg) => [`Kathete ${leg} aus Hypotenuse c und ${angle} berechnet.`, `Leg ${leg} calculated from hypotenuse c and ${angle}.`]),
    ...['a', 'b'].map((leg) => [`Hypotenuse c aus Kathete ${leg} und ${angle} berechnet.`, `Hypotenuse c calculated from leg ${leg} and ${angle}.`]),
    ...[['a', 'b'], ['b', 'a']].map(([leg, other]) => [`Kathete ${leg} aus Kathete ${other} und ${angle} berechnet.`, `Leg ${leg} calculated from leg ${other} and ${angle}.`]),
  ]),
];
for (const [de, en] of WEB_SENTENCES) WEB_PATTERNS.push([new RegExp(escapeRegExp(de), 'g'), () => en]);

// Schweizer Schreibweise (Prüfrunde 05.12., TB-14): Die Web-Texte schreiben ss statt ß. Die Desktop-Tabellen kennen
// diese Texte nur mit ß; darum vor englishText bzw. englishFormula auf die Desktop-Schreibweise zurückführen.
const WEB_SWISS_SPELLING = [
  ['Grösster Gegenwinkel', 'Größter Gegenwinkel'],
  ['Masswerte', 'Maßwerte'],
  ['Massstab oder', 'Maßstab oder'],
  ['Kreis-/Masswerten', 'Kreis-/Maßwerten'],
  ['die Grösse fehlt', 'die Größe fehlt'],
  ['Form und Grösse', 'Form und Größe'],
  ['Mass- und Kreiswerte legen die Grösse fest', 'Maß- und Kreiswerte legen die Größe fest'],
  [' ist grösser als Seite ', ' ist größer als Seite '],
  ['Fehlermass E', 'Fehlermaß E'],
  ['\\text{Fehlermass }', '\\text{Fehlermaß }'],
];

function desktopSpelling(text) {
  let result = text;
  for (const [swiss, desktop] of WEB_SWISS_SPELLING) result = result.split(swiss).join(desktop);
  return result;
}

function webToken(index) {
  return `${String.fromCharCode(0xe100 + index)}`;
}

// auto() im Web: erst die Zusätze oben (als Platzhalter geschützt), dann wie Desktop EnglishText
function webEnglishText(value) {
  if (value.trim() === '') return value;
  if (WEB_CASES.has(value)) return WEB_CASES.get(value);
  const parts = [];
  let text = value;
  for (const [pattern, replace] of WEB_PATTERNS) {
    text = text.replace(pattern, (...match) => {
      const translated = replace(...match);
      if (translated === match[0]) return match[0];
      parts.push(translated);
      return webToken(parts.length - 1);
    });
  }
  if (!parts.length) return englishText(desktopSpelling(value));
  let result = englishText(desktopSpelling(text));
  parts.forEach((part, index) => { result = replaceAllCaseSensitive(result, webToken(index), part); });
  return result;
}

// Für die Tests: die Zusätze dieses Blocks (deutsche Ganztexte bzw. Vorschläge)
export function webTranslationTables() {
  return { cases: [...WEB_CASES], suggestions: [...WEB_SUGGESTIONS], units: [...WEB_UNIT_NAMES], patterns: WEB_PATTERNS.length };
}

// ================================================ Ende „nur Web“ ================================================

function englishText(value) {
  let text = value;
  if (text.trim() === '') return text;
  const translatedParts = [];

  // Select Case vergleicht ohne Gross-/Kleinschreibung. Diese beiden Bezeichnungen haben bewusst verschiedene
  // Bedeutungen und brauchen darum einen exakten Vergleich.
  if (text === 'Rechtwinklig') return 'Right triangle';
  if (text === 'rechtwinklig') return 'right-angled';

  const hit = ENGLISH_CASE_TABLE.get(caseless(text));
  if (hit !== undefined) return resolve(hit);

  for (const [prefix, english] of ENGLISH_PREFIXES) {
    if (caseless(text.slice(0, prefix.length)) === caseless(prefix)) {
      return english + englishText(text.slice(prefix.length)); // Mid(text, Len(prefix) + 1)
    }
  }

  for (const [source, translation] of ENGLISH_PARTS) {
    text = protectEnglishPart(text, source, resolve(translation), translatedParts);
  }

  for (let i = 0; i < translatedParts.length; i++) {
    text = replaceAllCaseSensitive(text, englishPartToken(i), translatedParts[i]);
  }
  return text;
}

function englishPartToken(index) {
  return `\x1eL10N_${index}\x1f`; // Chr(30) + "L10N_" + CStr(index) + Chr(31)
}

// Xojo: Sub ProtectEnglishPart(ByRef text, source, translation, ByRef translatedParts()); hier mit Rückgabe.
function protectEnglishPart(text, source, translation, translatedParts) {
  if (source === '' || text.indexOf(source) < 0) return text;

  // Nur ganze Wörter ersetzen, sonst entstehen Mischformen wie "anglesn" oder "vianommen".
  const token = englishPartToken(translatedParts.length);
  const replaced = replaceWholeWordsCaseSensitive(text, source, token);
  if (replaced.indexOf(token) < 0) return text;

  translatedParts.push(translation);
  return replaced;
}

function isWordLetter(zeichen) {
  if (zeichen === '') return false;
  // "ß" explizit, weil Uppercase je nach Plattform "ß" unverändert lässt.
  if (zeichen === 'ß') return true;
  return zeichen.toUpperCase() !== zeichen.toLowerCase();
}

// Beginnt die Quelle mit einem Buchstaben, darf davor keiner stehen. Endet sie mit einem Buchstaben, darf danach
// keiner stehen.
function replaceWholeWordsCaseSensitive(value, source, replacement) {
  if (source === '') return value;

  const checkStart = isWordLetter(charAt(source, 0));
  const checkEnd = isWordLetter(lastChar(source));
  const parts = [];
  let copyStart = 0;
  let searchStart = 0;
  let matchIndex = value.indexOf(source, searchStart);

  while (matchIndex >= 0) {
    const matchEnd = matchIndex + source.length;
    let isWholeWord = true;
    if (checkStart && matchIndex > 0) {
      if (isWordLetter(charBefore(value, matchIndex))) isWholeWord = false;
    }
    if (isWholeWord && checkEnd && matchEnd < value.length) {
      if (isWordLetter(charAt(value, matchEnd))) isWholeWord = false;
    }

    if (isWholeWord) {
      parts.push(value.slice(copyStart, matchIndex));
      parts.push(replacement);
      copyStart = matchEnd;
      searchStart = matchEnd;
    } else {
      searchStart = matchIndex + 1;
    }
    matchIndex = value.indexOf(source, searchStart);
  }

  parts.push(value.slice(copyStart));
  return parts.join('');
}

function replaceAllCaseSensitive(value, source, replacement) {
  if (source === '') return value;
  return value.split(source).join(replacement);
}

function englishFormula(value) {
  let text = value;
  if (text.trim() === '') return text;
  for (const [pattern, replacement] of FORMULA_PATTERNS) {
    text = text.replace(pattern, () => replacement);
  }
  return text;
}

// Für die Tests (tests-i18n.js): die übernommenen Tabellen in Quelltext-Reihenfolge, Verweise auf T() als { key }.
export function translationTables() {
  const copy = (rows) => rows.map((row) => row.slice());
  return {
    t: T_ENTRIES.map((entry) => entry[0]),
    cases: copy(ENGLISH_CASES),
    prefixes: copy(ENGLISH_PREFIXES),
    parts: copy(ENGLISH_PARTS),
    formula: copy(FORMULA_REPLACEMENTS),
  };
}

// ---------- Start ----------

loadSavedLanguageOverride();
notifiedState = stateKey();

if (inBrowser() && typeof window.addEventListener === 'function') {
  // „System“ folgt dem Browser, wenn dort die Sprache wechselt.
  window.addEventListener('languagechange', notifyIfChanged);
}
