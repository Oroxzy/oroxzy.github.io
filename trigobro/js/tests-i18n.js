// Tests für js/i18n.js (Port von L10n.xojo_code). Kern ist der Abgleich mit dem Python-Port der Desktop-Übersetzung
// über die deutschen String-Literale des Projekts (js/tests-i18n-fixtures.js).
import {
  setLanguage, currentLanguage, isUsingSystemLanguage, t, text, auto, formula, languageDisplayName, appName,
  onLanguageChange, translationTables,
} from './i18n.js';
import { AUTO_PAIRS, FORMULA_PAIRS, T_PAIRS, TABLE_FINGERPRINTS } from './tests-i18n-fixtures.js';

const MAX_LISTED = 25;
const inBrowser = typeof window !== 'undefined';

const show = (value) => JSON.stringify(value);
const stripMnemonics = (value) => value.replace(/&(&?)/g, '$1');

function check(checks, ok, message) {
  checks.push({ ok: Boolean(ok), text: message });
}

// Ein Sammeltest pro Liste, dazu jede Abweichung einzeln (höchstens MAX_LISTED).
function comparePairs(checks, label, pairs, fn) {
  let bad = 0;
  for (const [de, en] of pairs) {
    const got = fn(de);
    if (got === en) continue;
    bad++;
    if (bad <= MAX_LISTED) check(checks, false, `${label}(${show(de)}) → ${show(got)}, erwartet ${show(en)}`);
  }
  if (bad > MAX_LISTED) check(checks, false, `${label}: ${bad - MAX_LISTED} weitere Abweichungen`);
  check(checks, bad === 0, `${label}: ${pairs.length - bad}/${pairs.length} Paare wie die Referenz-Übersetzung`);
}

// FNV-1a (32 Bit) über UTF-8, wie im Generator der Fixture.
function fingerprint(rows) {
  const bytes = new TextEncoder().encode(rows.map((row) => row.join('\x1f')).join('\x1e'));
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function groupKeys() {
  const checks = [];
  const keys = translationTables().t;
  check(checks, keys.length === T_PAIRS.length && keys.every((key, i) => key === T_PAIRS[i][0]),
    `${keys.length} Schlüssel in derselben Reihenfolge wie L10n.T (${T_PAIRS.length})`);

  for (const [language, column] of [['de', 1], ['en', 2]]) {
    setLanguage(language);
    let empty = 0;
    let wrong = 0;
    let ampersand = 0;
    for (const row of T_PAIRS) {
      const value = t(row[0]);
      if (typeof value !== 'string' || value.trim() === '' || value === row[0]) empty++;
      if (value !== stripMnemonics(row[column])) {
        wrong++;
        if (wrong <= MAX_LISTED) check(checks, false, `${language}: t(${show(row[0])}) → ${show(value)}, erwartet ${show(stripMnemonics(row[column]))}`);
      }
      if (value.includes('&')) ampersand++;
    }
    check(checks, empty === 0, `${language}: alle ${T_PAIRS.length} Schlüssel liefern einen nicht-leeren Text`);
    check(checks, wrong === 0, `${language}: alle Texte wie Pick(…) in L10n.T`);
    check(checks, ampersand === 0, `${language}: keine Menü-Kürzel „&“ in den Texten`);
  }

  setLanguage('de');
  check(checks, t('menu.about') === 'Über TrigoBro' && t('menu.cut') === 'Ausschneiden', 'de: menu.about „Über TrigoBro“, menu.cut „Ausschneiden“');
  check(checks, t('toolbar.solution') === 'Lösung' && t('section.extra_values') === 'Zusatzwerte', 'de: toolbar.solution, section.extra_values');
  check(checks, t('MENU.About') === 'Über TrigoBro', 'Schlüssel ohne Gross-/Kleinschreibung (Select Case)');
  check(checks, t('gibt.es.nicht') === 'gibt.es.nicht', 'unbekannter Schlüssel kommt unverändert zurück');
  check(checks, t('app.window_title') === 'TrigoBro 15.3.0 - Jeremy Meile', 'app.window_title: Fenstertitel mit Versionsnummer');
  check(checks, t('ui.core_only_tip_long').split('\n').length === 2, 'EndOfLine als Zeilenumbruch');
  setLanguage('en');
  check(checks, t('menu.about') === 'About TrigoBro' && t('menu.cut') === 'Cut', 'en: menu.about „About TrigoBro“, menu.cut „Cut“');
  check(checks, t('toolbar.solution') === 'Solution' && t('section.extra_values') === 'Derived values', 'en: toolbar.solution, section.extra_values');
  check(checks, t('app.developer') === 'Jeremy Meile' && t('button.ok') === 'OK', 'en: app.developer und button.ok ohne Übersetzung');
  return { title: 'i18n: Schlüssel t()', checks };
}

function groupLanguage() {
  const checks = [];
  setLanguage('en');
  check(checks, currentLanguage() === 'en' && !isUsingSystemLanguage(), 'setLanguage(\'en\') → en, nicht System');
  setLanguage(' DE ');
  check(checks, currentLanguage() === 'de' && !isUsingSystemLanguage(), 'setLanguage(\' DE \') → de (Trim, Lowercase)');
  for (const code of ['', 'system', 'fr', null, undefined]) {
    setLanguage(code);
    const ok = isUsingSystemLanguage() && ['de', 'en'].includes(currentLanguage()) && (inBrowser || currentLanguage() === 'de');
    check(checks, ok, `setLanguage(${show(code) ?? 'undefined'}) → System (${currentLanguage()}${inBrowser ? '' : ', ohne Browser Deutsch'})`);
  }

  setLanguage('de');
  const seen = [];
  const off = onLanguageChange((language) => seen.push(language));
  setLanguage('en');
  check(checks, seen.join() === 'en', 'onLanguageChange: Wechsel de → en meldet en');
  setLanguage('EN');
  check(checks, seen.join() === 'en', 'onLanguageChange: gleiche Sprache meldet nichts');
  setLanguage('de');
  check(checks, seen.join() === 'en,de', 'onLanguageChange: Wechsel en → de meldet de');
  setLanguage('');
  check(checks, seen.length === 3 && seen[2] === currentLanguage(), 'onLanguageChange: Wechsel auf System wird gemeldet');
  off();
  setLanguage('en');
  setLanguage('de');
  check(checks, seen.length === 3, 'onLanguageChange: nach der Abmeldung keine Meldung mehr');

  setLanguage('de');
  check(checks, languageDisplayName('de') === 'Deutsch' && languageDisplayName(' EN ') === 'English', 'languageDisplayName: Deutsch, English');
  check(checks, languageDisplayName('') === 'Systemsprache' && languageDisplayName('System') === 'Systemsprache', 'languageDisplayName: System (de)');
  setLanguage('en');
  check(checks, languageDisplayName('system') === 'System language', 'languageDisplayName: System (en)');
  check(checks, languageDisplayName('fr') === 'fr', 'languageDisplayName: unbekannter Code unverändert');
  check(checks, appName() === 'TrigoBro', 'appName() = TrigoBro');
  return { title: 'i18n: Sprache', checks };
}

function groupText() {
  const checks = [];
  setLanguage('de');
  check(checks, text('Seite', 'Side') === 'Seite', 'text(): Deutsch');
  const de = AUTO_PAIRS.every(([value]) => auto(value) === value) && FORMULA_PAIRS.every(([value]) => formula(value) === value);
  check(checks, de, `auto()/formula() geben im Deutschen alle ${AUTO_PAIRS.length + FORMULA_PAIRS.length} Texte unverändert zurück`);
  setLanguage('en');
  check(checks, text('Seite', 'Side') === 'Side', 'text(): Englisch');
  check(checks, text('', 'x') === 'x' && text('x', '') === '', 'text(): leere Texte bleiben leer');
  return { title: 'i18n: text()', checks };
}

function groupTables() {
  const checks = [];
  setLanguage('en');
  const tables = translationTables();
  const resolve = (value) => (typeof value === 'string' ? value : t(value.key));
  const caseRows = [];
  const labels = new Set();
  for (const [label, value] of tables.cases) {
    if (labels.has(label.toLowerCase())) continue;
    labels.add(label.toLowerCase());
    caseRows.push([label.toLowerCase(), resolve(value)]);
  }
  const rows = {
    t: tables.t.map((key) => [key]),
    cases: caseRows,
    prefixes: tables.prefixes,
    parts: tables.parts.map(([source, translation]) => [source, resolve(translation)]),
    formula: tables.formula,
  };
  const names = { t: 'Schlüssel von T', cases: 'Select Case in EnglishText', prefixes: 'Präfixe in EnglishText', parts: 'ProtectEnglishPart in EnglishText', formula: 'ReplaceAll in EnglishFormula' };
  for (const [name, list] of Object.entries(rows)) {
    const want = TABLE_FINGERPRINTS[name];
    const ok = list.length === want.count && fingerprint(list) === want.hash;
    check(checks, ok, `${names[name]}: ${list.length} Einträge (erwartet ${want.count}), Inhalt und Reihenfolge wie die Vorlage`);
  }
  return { title: 'i18n: Übersetzungstabellen vollständig', checks };
}

function groupAuto() {
  const checks = [];
  setLanguage('en');
  comparePairs(checks, 'auto', AUTO_PAIRS, auto);
  return { title: 'i18n: auto() gegen den Python-Port', checks };
}

function groupFormula() {
  const checks = [];
  setLanguage('en');
  comparePairs(checks, 'formula', FORMULA_PAIRS, formula);
  return { title: 'i18n: formula() gegen den Python-Port', checks };
}

function groupSemantics() {
  const checks = [];
  setLanguage('en');
  const cases = [
    ['Rechtwinklig', 'Right triangle', 'exakter Vergleich „Rechtwinklig“'],
    ['rechtwinklig', 'right-angled', 'exakter Vergleich „rechtwinklig“'],
    ['RECHTWINKLIG', 'RECHTWINKLIG', 'weder exakt noch als ganzes Wort klein geschrieben: unverändert'],
    ['BEREIT.', 'Ready.', 'Select Case ohne Gross-/Kleinschreibung'],
    ['formel', 'Formula', 'Select Case mit T("formula.formula")'],
    ['FEHLER: Kein Dreieck möglich.', 'Error: No triangle possible.', 'BeginsWith ohne Gross-/Kleinschreibung, Rest rekursiv'],
    ['Fehler: Fehler: Rechtwinklig', 'Error: Error: Right triangle', 'Präfix mehrfach'],
    ['Höhenwinkel', 'height angle', 'Wortgrenzen: „Höhen“ und „Winkel“ nicht im Wort ersetzt'],
    ['Seitenlängen', 'side lengths', 'Wortgrenzen: „Seiten“ nicht im Wort ersetzt'],
    ['seite', 'seite', 'ProtectEnglishPart vergleicht exakt'],
    ['   ', '   ', 'nur Leerzeichen: unverändert'],
  ];
  for (const [de, en, note] of cases) check(checks, auto(de) === en, `auto(${show(de)}) → ${show(auto(de))} (${note})`);
  const formulas = [
    ['\\TEXT{GLEICHSEITIG}', '\\text{equilateral}', 'ReplaceAll ohne Gross-/Kleinschreibung'],
    ['UNGLEICHSEITIG', 'scalene', 'ReplaceAll ohne Gross-/Kleinschreibung'],
    ['\\Rightarrow \\text{gleichschenklig, rechtwinklig}', '\\Rightarrow \\text{isosceles, right-angled}', 'Dreiecksart'],
  ];
  for (const [de, en, note] of formulas) check(checks, formula(de) === en, `formula(${show(de)}) → ${show(formula(de))} (${note})`);
  // Prüfrunde 05.12., TB-14: Die Web-Texte schreiben ss statt ß und werden trotzdem wie die Desktop-Texte übersetzt
  const swiss = [
    ['Grösster Gegenwinkel', 'Largest opposite angle'],
    ['Masswerte', 'Measures'],
    ['F/U/s können Massstab oder fehlende Seiten liefern.', 'Area, perimeter or semiperimeter can provide scale or missing sides.'],
    ['Fehler: Höhe hA ist grösser als Seite b.', 'Error: Height hA is greater than side b.'],
    ['4. Die Abweichungen werden zum Fehlermass E zusammengefasst.', '4. The deviations are combined into the error measure E.'],
    ['Noch hilfreich: Mass/Kreiswert: zwei Winkel', 'Still useful: size/circle value: two angles'],
  ];
  for (const [de, en] of swiss) check(checks, auto(de) === en, `ss statt ß: auto(${show(de)}) → ${show(auto(de))}`);
  check(checks, formula('\\text{Fehlermass }E') === '\\text{error measure }E', `ss statt ß: formula(„\\text{Fehlermass }E“) → ${show(formula('\\text{Fehlermass }E'))}`);
  return { title: 'i18n: Textvergleiche (Gross-/Kleinschreibung, ss statt ß)', checks };
}

export function testGroups() {
  // Die Tests wechseln die Sprache; danach gilt wieder die Einstellung von vorher (im Browser: localStorage).
  const saved = isUsingSystemLanguage() ? '' : currentLanguage();
  try {
    return [groupKeys(), groupLanguage(), groupText(), groupTables(), groupAuto(), groupFormula(), groupSemantics()];
  } finally {
    setLanguage(saved);
  }
}
