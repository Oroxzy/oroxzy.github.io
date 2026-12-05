// Tests für angle.js (Winkeleinheiten, Parser, Zahlenformat) und die Xojo-Hilfen aus trig-math.js.
// Die ersten Gruppen sind die Winkel-/DMS-/Gon-/π-Fälle aus TrigoSelfTest.Run (Desktop 15.3.0) mit
// gleichen Eingaben und Sollwerten, danach eigene Grenzfälle der Web-Fassung. Läuft ohne DOM.
import {
  convert, parseAngleText, parseNumberText, toRadians, fromRadians, formatNumber, formatForUnit,
  formatDmsFromDegrees, formatGonComponentsFromGon, normalizeUnit, displayName, shortSymbol, description,
  maxValue, formatMeasure, formatExact, formatMeasureForUnit, formatExactForUnit,
} from './angle.js';
import { text as l10nText } from './i18n.js';
import {
  piValue, valueIsFinite, cstr, xTrim, textContains, textEquals, textSplit, textReplaceAll, textNthField,
  textBeginsWith, textEndsWith, textIndexOf, relativeTolerance, triangleArea, circleArea, circleCircumference,
  radiusFromCircleArea, radiusFromCircleCircumference,
} from './trig-math.js';

function group(title) {
  const checks = [];
  return {
    title,
    checks,
    check(ok, text) {
      checks.push({ ok: Boolean(ok), text });
    },
    // CheckClose aus TrigoSelfTest
    close(name, actual, expected, tolerance) {
      const ok = valueIsFinite(actual) && valueIsFinite(expected) && valueIsFinite(tolerance) && tolerance >= 0 && Math.abs(actual - expected) <= tolerance;
      checks.push({ ok, text: ok ? `${name}: ${cstr(actual)}` : `FEHLER: ${name} erwartet ${cstr(expected)}, erhalten ${cstr(actual)}` });
    },
    equal(name, actual, expected) {
      const ok = actual === expected;
      checks.push({ ok, text: ok ? `${name}: ${JSON.stringify(actual)}` : `FEHLER: ${name} erwartet ${JSON.stringify(expected)}, erhalten ${JSON.stringify(actual)}` });
    },
  };
}

// CheckAngleParseAccepted / CheckAngleParseRejected aus TrigoSelfTest
function accepted(g, name, angleText, unitName, expectedValue) {
  const parsed = parseAngleText(angleText, unitName);
  if (parsed.ok) {
    g.close(name, parsed.value, expectedValue, 0.000001);
  } else {
    g.check(false, `FEHLER: ${name} wurde als gültiger Winkel abgelehnt: ${parsed.error}`);
  }
}

function rejected(g, name, angleText, unitName, expectedError = '') {
  const parsed = parseAngleText(angleText, unitName);
  if (parsed.ok) {
    g.check(false, `FEHLER: ${name} wurde trotz ungültigem Format als Winkel akzeptiert.`);
  } else if (xTrim(parsed.error) === '') {
    g.check(false, `FEHLER: ${name} wurde ohne verständliche Fehlermeldung abgelehnt.`);
  } else if (expectedError !== '' && parsed.error !== expectedError) {
    g.check(false, `FEHLER: ${name} liefert „${parsed.error}“ statt „${expectedError}“.`);
  } else {
    g.check(true, `${name} abgelehnt: ${parsed.error}`);
  }
}

function desktopAngleChecks() {
  const g = group('Winkel: Selbsttest Desktop (Umrechnung, π, DMS, Gon)');
  const kPi = piValue();

  const converted = convert('1', 'Umdrehung', 'Gon', 6);
  if (converted.ok) g.close('1 Umdrehung = 400 Gon', converted.value, 400, 0.000001);
  else g.check(false, 'FEHLER: Winkelumrechnung fehlgeschlagen: ' + converted.error);

  let parsed = parseAngleText('π/2', 'Radiant');
  if (parsed.ok) g.close('Radiant π/2', parsed.value, kPi / 2, 0.000001);
  else g.check(false, 'FEHLER: Radiant π/2 konnte nicht gelesen werden: ' + parsed.error);

  parsed = parseAngleText('2*pi/3', 'Radiant');
  if (parsed.ok) g.close('Radiant 2*pi/3', parsed.value, 2 * kPi / 3, 0.000001);
  else g.check(false, 'FEHLER: Radiant 2*pi/3 konnte nicht gelesen werden: ' + parsed.error);

  parsed = parseAngleText('1.570796 rad', 'Radiant');
  if (parsed.ok) g.close('Radiant Dezimalwert mit rad', parsed.value, 1.570796, 0.000001);
  else g.check(false, 'FEHLER: Radiant-Dezimalwert konnte nicht gelesen werden: ' + parsed.error);

  accepted(g, 'DMS aus Formatter', formatDmsFromDegrees(30.5041666666667), 'Grad, Minute, Sekunde', 30.5041666666667);
  accepted(g, 'DMS mit UI-Sekundenzeichen', '30° 30\' 15"', 'Grad, Minute, Sekunde', 30.5041666666667);
  accepted(g, 'DMS nur Minuten', "30° 30'", 'Grad, Minute, Sekunde', 30.5);
  accepted(g, 'DMS nur Grad', '30°', 'Grad, Minute, Sekunde', 30);
  accepted(g, 'DMS dezimale Grad', '30.5°', 'Grad, Minute, Sekunde', 30.5);
  accepted(g, 'DMS dezimale Minuten', "30°30.5'", 'Grad, Minute, Sekunde', 30.5083333333333);
  accepted(g, 'DMS dezimale Sekunden', '30°30\'15.5"', 'Grad, Minute, Sekunde', 30.5043055555556);
  accepted(g, 'Gon-Komponenten aus Formatter', formatGonComponentsFromGon(100.255), 'Gon, Neuminute, Neusekunde', 100.255);
  accepted(g, 'Gon nur Neuminuten', '100g 25c', 'Gon, Neuminute, Neusekunde', 100.25);
  accepted(g, 'Gon ohne Komponenten', '100g', 'Gon, Neuminute, Neusekunde', 100);
  accepted(g, 'Gon dezimaler Hauptwert', '100.5g', 'Gon, Neuminute, Neusekunde', 100.5);
  accepted(g, 'Gon dezimale Neuminuten', '100g25.5c', 'Gon, Neuminute, Neusekunde', 100.255);
  accepted(g, 'Gon dezimale Neusekunden', '100g25c50.5cc', 'Gon, Neuminute, Neusekunde', 100.25505);

  rejected(g, 'DMS mit Resttext nach Grad', '30°abc', 'Grad, Minute, Sekunde');
  rejected(g, 'DMS mit Resttext nach Minuten', "30°30'junk", 'Grad, Minute, Sekunde');
  rejected(g, 'DMS mit Resttext nach Sekunden', '30°30\'15"junk', 'Grad, Minute, Sekunde');
  rejected(g, 'DMS mit doppeltem Gradsymbol', '30°°', 'Grad, Minute, Sekunde');
  rejected(g, 'DMS negatives Null-Grad-Vorzeichen', "-0°30'", 'Grad, Minute, Sekunde');
  rejected(g, 'DMS negatives Null-Minuten-Vorzeichen', "30°-0'", 'Grad, Minute, Sekunde');
  rejected(g, 'DMS negatives Null-Sekunden-Vorzeichen', '30°30\'-0"', 'Grad, Minute, Sekunde');
  rejected(g, 'DMS Dezimalgrad mit Minuten', "30.5°30'", 'Grad, Minute, Sekunde');
  rejected(g, 'DMS Dezimalminute mit Sekunden', '30°30.5\'15"', 'Grad, Minute, Sekunde');
  rejected(g, 'Gon-Komponenten mit Resttext nach Gon', '100g abc', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon-Komponenten mit Resttext nach Neuminuten', '100g 25c junk', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon-Komponenten mit Resttext nach Neusekunden', '100g 25c 50cc junk', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon mit doppeltem Hauptsymbol', '100gg', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon negatives Null-Hauptvorzeichen', '-0g25c', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon negatives Null-Neuminuten-Vorzeichen', '100g-0c', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon negatives Null-Neusekunden-Vorzeichen', '100g25c-0cc', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon Dezimalhauptwert mit Neuminuten', '100.5g25c', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Gon Dezimalneuminuten mit Neusekunden', '100g25.5c50cc', 'Gon, Neuminute, Neusekunde');
  rejected(g, 'Nicht-endlicher Dezimalwinkel', '1e309', 'Grad');
  rejected(g, 'Radiant-Ueberlauf nach Pi-Multiplikation', '1e308*pi', 'Radiant');
  rejected(g, 'Unbekannte Winkeleinheit', '30', 'Grad-Fantasie');
  rejected(g, 'Negatives Dezimal-Nullvorzeichen', '-0', 'Grad');
  rejected(g, 'Negatives Radiant-Nullvorzeichen', '-0*pi', 'Radiant');

  const scientificNumber = parseNumberText('1e2');
  if (scientificNumber === null) g.check(false, 'FEHLER: Endliche wissenschaftliche Schreibweise wurde abgelehnt.');
  else g.close('Endliche wissenschaftliche Schreibweise', scientificNumber, 100, 0.000001);

  // Desktop: ByRef-Wert wird bei Ablehnung auf 0 gesetzt; im Web liefert parseNumberText null.
  g.check(parseNumberText('1e309') === null, 'Zahlenüberlauf 1e309 wird abgelehnt (null)');

  const unknownOutput = convert('30', 'Grad', 'Grad-Fantasie', 4);
  if (unknownOutput.ok) g.check(false, 'FEHLER: Unbekannte Ausgabe-Winkeleinheit wurde akzeptiert.');
  else if (xTrim(unknownOutput.error) === '') g.check(false, 'FEHLER: Unbekannte Ausgabe-Winkeleinheit wurde ohne Fehlermeldung abgelehnt.');
  else g.equal('Unbekannte Ausgabe-Winkeleinheit', unknownOutput.error, 'Unbekannte Ausgabeeinheit: Grad-Fantasie.');

  return g;
}

function ownParserChecks() {
  const g = group('Winkel: Parser-Grenzfälle Web (Komma, Tausender, ′″, &h, -0)');

  g.equal('Dezimalkomma 30,5', parseNumberText('30,5'), 30.5);
  g.equal('Punkt und Komma 1.234,5', parseNumberText('1.234,5'), 1234.5);
  g.equal('Komma und Punkt 1,234.5', parseNumberText('1,234.5'), 1234.5);
  g.equal("Tausender-Apostroph 1'234.5", parseNumberText("1'234.5"), 1234.5);
  g.equal('Leerzeichen als Tausender 1 234', parseNumberText('1 234'), 1234);
  g.equal('NBSP als Tausender', parseNumberText('1 234,25'), 1234.25);
  g.equal('Mehrere Kommas 1,2,3 abgelehnt', parseNumberText('1,2,3'), null);
  g.equal('&hFF abgelehnt', parseNumberText('&hFF'), null);
  g.equal('&b101 abgelehnt', parseNumberText('&b101'), null);
  g.equal('&o17 abgelehnt', parseNumberText('&o17'), null);
  g.equal('Leertext', parseNumberText('   '), null);
  g.equal('Text abc', parseNumberText('abc'), null);
  g.equal('Exponent 2.5E-3', parseNumberText('2.5E-3'), 0.0025);
  g.equal('Führendes Plus +7', parseNumberText('+7'), 7);
  g.equal('Nur Punkt .5', parseNumberText('.5'), 0.5);
  g.equal('Negative Zahl -3 (Zahlparser)', parseNumberText('-3'), -3);

  let parsed = parseAngleText('30,5', 'Grad');
  g.check(parsed.ok && parsed.value === 30.5, 'Grad mit Dezimalkomma 30,5 → 30.5');
  g.equal('Berechnungsweg Dezimalwert', parsed.steps, 'Dezimalwert direkt aus Eingabe: 30.5');
  parsed = parseAngleText("1'000", 'Grad');
  g.equal("Tausender 1'000 Grad über Maximum", parsed.error, 'Der eingegebene Winkel (1000) überschreitet den Maximalwert für Grad (360).');
  rejected(g, '&h10 als Grad', '&h10', 'Grad', 'Ungültiger Winkelwert.');
  rejected(g, '-0 mit Leerzeichen', ' - 0 ', 'Grad', 'Winkelwerte dürfen nicht negativ sein.');
  rejected(g, '-0 Gon', '-0', 'Gon', 'Winkelwerte dürfen nicht negativ sein.');
  rejected(g, 'Text als Grad', 'abc', 'Grad', 'Ungültiger Winkelwert.');
  parsed = parseAngleText('', 'Grad');
  g.check(parsed.ok && parsed.value === 0, 'Leere Eingabe gilt als 0 (nicht gegeben)');

  accepted(g, 'Typografische ′ ″', '30° 30′ 15″', 'Grad, Minute, Sekunde', 30.5041666666667);
  accepted(g, 'Typografisches ’ als Minute', '30°30’', 'Grad, Minute, Sekunde', 30.5);
  accepted(g, 'ʹ und ʺ als Minute/Sekunde', '30°30ʹ15ʺ', 'Grad, Minute, Sekunde', 30.5041666666667);
  accepted(g, 'DMS mit Dezimalkomma', '30°30,5\'', 'Grad, Minute, Sekunde', 30.5083333333333);
  accepted(g, 'DMS mit NBSP', '30° 30\'', 'Grad, Minute, Sekunde', 30.5);
  rejected(g, 'DMS ohne Gradzeichen', "30 30'", 'Grad, Minute, Sekunde', 'Grad-Symbol fehlt.');
  rejected(g, 'DMS Minuten 60', "30° 60'", 'Grad, Minute, Sekunde', 'Minuten müssen zwischen 0 und 59 liegen.');
  rejected(g, 'DMS Sekunden 60', '30° 1\' 60"', 'Grad, Minute, Sekunde', 'Sekunden müssen zwischen 0 und 59 liegen.');
  // Xojo vergleicht Contains/Split/EndsWith ohne Gross-/Kleinschreibung: G, C, CC gelten wie g, c, cc.
  accepted(g, 'Gon in Grossbuchstaben', '100G 25C 50CC', 'Gon, Neuminute, Neusekunde', 100.255);
  rejected(g, 'Gon ohne g', '100', 'Gon, Neuminute, Neusekunde', "Gon-Symbol 'g' fehlt.");
  rejected(g, 'Gon Neuminuten 100', '100g 100c', 'Gon, Neuminute, Neusekunde', 'Neuminuten müssen zwischen 0 und 99 liegen.');
  accepted(g, 'Radiant Π/2 (Grossbuchstabe)', 'Π/2', 'Radiant', piValue() / 2);
  accepted(g, 'Radiant PI/4 rad', 'PI/4 rad', 'Radiant', piValue() / 4);
  accepted(g, 'Radiant 2·π/3', '2·π/3', 'Radiant', 2 * piValue() / 3);
  accepted(g, 'Radiant π*0,5', 'π*0,5', 'Radiant', piValue() / 2);
  accepted(g, 'Radiant 1,5 radiant', '1,5 radiant', 'Radiant', 1.5);
  rejected(g, 'Radiant zwei Bruchstriche', 'pi/2/2', 'Radiant', 'Ungültiger Radiantwert. Es ist höchstens ein Bruchstrich erlaubt.');
  rejected(g, 'Radiant Nenner 0', 'pi/0', 'Radiant', 'Ungültiger Nenner im Radiantwert.');
  rejected(g, 'Radiant nur rad', 'rad', 'Radiant', 'Ungültiger Radiantwert.');
  rejected(g, 'Radiant ohne pi', 'zwei', 'Radiant', 'Ungültiger Radiantwert. Erlaubt sind Dezimalwerte oder π-Schreibweisen wie π/2, pi/3 oder 2*pi/3.');
  rejected(g, 'Radiant pi pi', 'pipi', 'Radiant', 'Ungültiger Radiantwert. Nutze z. B. π/2, pi/3 oder 2*pi/3.');
  rejected(g, 'Radiant über 2π', '7', 'Radiant', 'Der eingegebene Winkel (7) überschreitet den Maximalwert für Radiant (6.283185).');
  parsed = parseAngleText('π/2', 'Radiant');
  g.equal('Berechnungsweg π-Schreibweise', parsed.steps, 'Radiantwert mit π-Schreibweise: π/2 = 1.570796 rad');
  accepted(g, 'Gon 400 ist erlaubt', '400', 'Gon', 400);
  rejected(g, 'Gon 400.1 zu gross', '400.1', 'Gon', 'Der eingegebene Winkel (400.1) überschreitet den Maximalwert für Gon (400).');
  return g;
}

function ownFormatChecks() {
  const g = group('Winkel: Zahlenformat und Einheiten (FormatNumber, DMS, CStr)');

  g.equal('Tausendertrenner', formatNumber(1234567.891, 2), "1'234'567.89");
  g.equal('Ganzzahl 1000', formatNumber(1000, 0), "1'000");
  g.equal('Übertrag 999.5 → 1000', formatNumber(999.5, 0), "1'000");
  g.equal('Kaufmännisch 22.5 → 23', formatNumber(22.5, 0), '23');
  g.equal('Kaufmännisch -1.5 → -2', formatNumber(-1.5, 0), '-2');
  g.equal('Kein -0 bei -0.0001', formatNumber(-0.0001, 2), '0');
  g.equal('Kein -0 bei -0', formatNumber(-0, 3), '0');
  g.equal('Keine überflüssigen Nullen', formatNumber(2.5, 4), '2.5');
  g.equal('Ganzzahl mit Stellen', formatNumber(3, 4), '3');
  g.equal('Floor(x·100+0.5) wie Desktop (2.675 → 2.68)', formatNumber(2.675, 2), '2.68');
  g.equal('Floor(x·100+0.5) wie Desktop (1.005·100 = 100.49999… → 1)', formatNumber(1.005, 2), '1');
  g.equal('Negative Zahl', formatNumber(-1234.5678, 2), "-1'234.57");
  g.equal('Kleine Zahl', formatNumber(0.000123, 6), '0.000123');
  g.equal('Grosse Zahl ab 1e15 ohne Vorrundung', formatNumber(1e22, 2), "10'000'000'000'000'000'000'000");
  g.equal('NaN', formatNumber(NaN, 2), 'NaN');
  // kürzeste Darstellung statt Binärentwicklung (toFixed allein: „.69999999“, „.299999“, „…667'584“)
  g.equal('Kürzeste Darstellung 300000000.7 bei 8 Stellen', formatNumber(300000000.7, 8), "300'000'000.7");
  g.equal('Kürzeste Darstellung 20000000000.3 bei 6 Stellen', formatNumber(20000000000.3, 6), "20'000'000'000.3");
  g.equal('Kürzeste Darstellung 1.2345678901234567e20', formatNumber(1.2345678901234567e20, 3), "123'456'789'012'345'670'000");
  g.equal('Kürzeste Darstellung ab 1e21 ausgeschrieben', formatNumber(1.2345678901234567e25, 2), "12'345'678'901'234'566'000'000'000");
  g.equal('Kleine Zahl mit Exponent 1.5e-7 bei 8 Stellen', formatNumber(1.5e-7, 8), '0.00000015');
  g.equal('Kleine Zahl mit Exponent 1e-7 bei 3 Stellen', formatNumber(1e-7, 3), '0');
  g.equal('Ab 1e15 ohne Vorrundung, kürzeste Darstellung', formatNumber(1234567890123456.7, 3), "1'234'567'890'123'456.8");
  g.equal('Mehr Stellen als gewünscht: toFixed (0.1 + 0.2 bei 3 Stellen)', formatNumber(0.1 + 0.2, 3), '0.3');

  g.equal('DMS-Format (Web: ′ ″)', formatDmsFromDegrees(30.5041666666667), '30° 30′ 15″');
  g.equal('DMS-Format mit Stellen', formatDmsFromDegrees(30.5043055555556, 2), '30° 30′ 15.5″');
  g.equal('DMS-Übertrag auf volle Grad', formatDmsFromDegrees(29.99999999, 0), '30° 0′ 0″');
  g.equal('Gon-Format', formatGonComponentsFromGon(100.255), '100g 25c 50cc');
  g.equal('Gon-Übertrag', formatGonComponentsFromGon(99.99999999, 0), '100g 0c 0cc');
  g.equal('FormatForUnit DMS', formatForUnit(45.5, 'Grad, Minute, Sekunde', 0), '45° 30′ 0″');
  g.equal('FormatForUnit Zahl', formatForUnit(1.23456, 'Radiant', 3), '1.235');

  const dms = convert('30.5041666666667', 'Grad', 'Grad, Minute, Sekunde', 0);
  g.equal('Convert Grad → DMS', dms.result, '30° 30′ 15″');
  g.check(textContains(dms.steps, 'Normalisierte Umrechnung:') && textContains(dms.steps, '  • Ausgabe in Grad, Minute, Sekunde = '), 'Convert liefert den Berechnungsweg wie Desktop');
  const mil = convert('3200', 'NATO Mil', 'Grad', 4);
  g.check(mil.ok && mil.result === '180', 'NATO Mil 3200 = 180 Grad');
  const turn = convert("1'600", 'NATO Mil', 'Umdrehung', 4);
  g.check(turn.ok && turn.result === '0.25', "1'600 NATO Mil = 0.25 Umdrehung");

  g.close('toRadians 180 Grad', toRadians(180, 'Grad'), piValue(), 1e-15);
  g.close('toRadians ohne Gross-/Kleinschreibung (grad)', toRadians(180, 'grad'), piValue(), 1e-15);
  g.close('toRadians Degrees (englischer Name)', toRadians(90, 'Degrees'), piValue() / 2, 1e-15);
  g.close('fromRadians Gon', fromRadians(piValue(), 'Gon'), 200, 1e-12);
  g.close('fromRadians Bogensekunde', fromRadians(piValue() / 180, 'Bogensekunde'), 3600, 1e-9);
  g.close('Sowjetischer Mil', fromRadians(2 * piValue(), 'Sowjetischer Mil'), 6000, 1e-9);
  g.equal('toRadians unbekannte Einheit', toRadians(10, 'Fantasie'), 0);
  g.equal('NormalizeUnit Degree', normalizeUnit(' Degree '), 'Grad');
  g.equal('NormalizeUnit NATO mil (artillery ‰)', normalizeUnit('NATO mil (artillery ‰)'), 'NATO Mil');
  g.equal('NormalizeUnit Soviet Mil', normalizeUnit('Soviet Mil'), 'Sowjetischer Mil');
  g.equal('NormalizeUnit Degrees, minutes, seconds', normalizeUnit('Degrees, minutes, seconds'), 'Grad, Minute, Sekunde');
  g.equal('NormalizeUnit unbekannt bleibt', normalizeUnit('  Fantasie '), 'Fantasie');
  g.equal('MaxValue Bogenminute', maxValue('Bogenminute'), 21600);
  g.close('MaxValue Radiant', maxValue('Radiant'), 2 * piValue(), 0);
  g.equal('MaxValue unbekannt', maxValue('Fantasie'), 0);
  g.equal('ShortSymbol Grad', shortSymbol('Grad'), '°');
  g.equal('ShortSymbol NATO Mil', shortSymbol('NATO Mil (Artillerie ‰)'), 'mil NATO');
  g.equal('DisplayName Gon', displayName('Gon'), 'Gon');
  g.equal('DisplayName Grad (Sprache)', displayName('Degree'), l10nText('Grad', 'Degree'));
  g.equal('DisplayName NATO Mil (Sprache)', displayName('NATO Mil'), l10nText('NATO Mil (Artillerie ‰)', 'NATO mil (artillery ‰)'));
  g.equal('DisplayName unbekannt', displayName('Fantasie'), 'Fantasie');
  g.equal('Description Gon (Sprache)', description('Gon, Neuminute, Neusekunde'), l10nText('Das Gon (auch Neugrad genannt) ist eine Winkelmasseinheit, bei der ein Vollkreis 400 Gon entspricht.', 'The gon (also called gradian) is an angular unit where a full circle equals 400 gon.'));
  g.equal('Description unbekannt', description('Fantasie'), '');
  return g;
}

// Nur Web (Prüfrunde 05.12., TB-2/TB-20): Messwerte mit genug gültigen Ziffern, Eingaben wie eingegeben
function measureFormatChecks() {
  const g = group('Winkel: Messwerte und Eingaben (formatMeasure, formatExact)');
  g.equal('0.0036056 bei 3 Stellen → 0.00361 (nicht 0.004)', formatMeasure(0.0036055512754639895, 3), '0.00361');
  g.equal('5.196e-6 bei 3 Stellen nicht 0', formatMeasure(5.196152422706632e-6, 3), '0.0000052');
  g.equal('0.4 bei 0 Stellen → 0.4 (nicht 0)', formatMeasure(0.4, 0), '0.4');
  g.equal('12.3456 bei 2 Stellen wie formatNumber', formatMeasure(12.3456, 2), '12.35');
  g.equal('negativ klein', formatMeasure(-0.00012345, 2), '-0.00012');
  g.equal('höchstens 15 gültige Ziffern (2.5e12 + 0.001)', formatMeasure(2500000000000.001, 3), "2'500'000'000'000");
  g.equal('ab 1e15 auf 15 Ziffern', formatMeasure(3141592653589793.5, 3), "3'141'592'653'589'790");
  g.equal('ab 1e21 Exponent', formatMeasure(3.141592653589793e24, 3), '3.14e24');
  g.equal('unter 1e-9 Exponent', formatMeasure(1.23456e-12, 4), '1.235e-12');
  g.equal('0 bleibt 0', formatMeasure(0, 4), '0');
  g.equal('Eingabe 60 aus Bogenmass zurück (59.99999999999999)', formatExact(59.99999999999999), '60');
  g.equal('Eingabe 0.8660254 bleibt', formatExact(0.8660254), '0.8660254');
  g.equal('Eingabe 6.7857142857 bleibt', formatExact(6.7857142857), '6.7857142857');
  g.equal('Eingabe 0.1 + 0.2 → 0.3', formatExact(0.1 + 0.2), '0.3');
  g.equal('Eingabe 12345678.9 mit Apostroph', formatExact(12345678.9), "12'345'678.9");
  g.equal('Winkel in Grad wie eingegeben', formatExactForUnit(33.333299999999994, 'Grad', 2), '33.3333');
  g.equal('kleiner Winkel nicht 0', formatMeasureForUnit(0.00001234, 'Grad', 3), '0.0000123');
  return g;
}

// Nur Web (Prüfrunde 05.12., TB-6/TB-24): Gradzeichen und Gon-Zeichen im Feld, Umrechner ohne Grenzen
function reviewRoundAngleChecks() {
  const g = group('Winkel: Gradzeichen, Gon-Zeichen, Umrechner ohne Grenzen (TB-6, TB-24)');
  accepted(g, '„30°“ in Grad', '30°', 'Grad', 30);
  accepted(g, '„45,5°“ in Grad', '45,5°', 'Grad', 45.5);
  accepted(g, '„45.5 °“ in Grad', '45.5 °', 'Grad', 45.5);
  accepted(g, '„30°15\'20"“ in Grad', '30°15\'20"', 'Grad', 30 + 15 / 60 + 20 / 3600);
  accepted(g, '„30° 15′ 20″“ in Grad', '30° 15′ 20″', 'Grad', 30 + 15 / 60 + 20 / 3600);
  accepted(g, '„30° 30′“ in Grad', '30° 30′', 'Grad', 30.5);
  rejected(g, '„1\'000°“: Apostroph bleibt Tausendertrenner, dann über dem Maximalwert', '1\'000°', 'Grad',
    'Der eingegebene Winkel (1000) überschreitet den Maximalwert für Grad (360).');
  rejected(g, '„30°°“ in Grad', '30°°', 'Grad');
  rejected(g, '„30°15\'70"“ in Grad', '30°15\'70"', 'Grad', 'Sekunden müssen zwischen 0 und 59 liegen.');
  accepted(g, '„100g“ in Gon', '100g', 'Gon', 100);
  accepted(g, '„100 gon“ in Gon', '100 gon', 'Gon', 100);
  accepted(g, '„50,5 Gon“ in Gon', '50,5 Gon', 'Gon', 50.5);
  accepted(g, '„100g 25c 50cc“ in Gon', '100g 25c 50cc', 'Gon', 100.255);
  rejected(g, '„100gg“ in Gon', '100gg', 'Gon');
  rejected(g, 'Dreieck: negativer Winkel bleibt verboten', '-45', 'Grad', 'Winkelwerte dürfen nicht negativ sein.');
  rejected(g, 'Dreieck: 400° bleibt über dem Maximalwert', '400', 'Grad');
  g.equal('Tausenderpunkte 1.234.567', parseNumberText('1.234.567'), 1234567);
  g.equal('Tausenderkommas 1,234,567.5', parseNumberText('1,234,567.5'), 1234567.5);
  g.equal('1.234 bleibt Dezimalpunkt', parseNumberText('1.234'), 1.234);

  const over = convert('400', 'Grad', 'Gon', 3);
  g.check(over.ok && over.result === '444.444', `Umrechner 400° → ${over.result || over.error}`);
  const negative = convert('-45', 'Grad', 'Gon', 3);
  g.check(negative.ok && negative.result === '-50', `Umrechner −45° → ${negative.result || negative.error}`);
  const negativeDms = convert('-30.5', 'Grad', 'Grad, Minute, Sekunde', 0);
  g.check(negativeDms.ok && negativeDms.result === '-30° 30′ 0″', `Umrechner −30.5° → ${negativeDms.result || negativeDms.error}`);
  const negativeGon = convert('−100.255', 'Gon', 'Gon, Neuminute, Neusekunde', 0);
  g.check(negativeGon.ok && negativeGon.result === '-100g 25c 50cc', `Umrechner −100.255 gon → ${negativeGon.result || negativeGon.error}`);
  const back = convert('-30° 30′ 0″', 'Grad, Minute, Sekunde', 'Grad', 3);
  g.check(back.ok && back.result === '-30.5', `Umrechner liest die eigene Ausgabe −30° 30′ 0″ → ${back.result || back.error}`);
  const turns = convert('-π/2', 'Radiant', 'Grad', 3);
  g.check(turns.ok && turns.result === '-90', `Umrechner −π/2 → ${turns.result || turns.error}`);
  g.equal('Nullwinkel ohne Vorzeichen', formatDmsFromDegrees(-0.00000001, 0), '0° 0′ 0″');
  return g;
}

function xojoHelperChecks() {
  const g = group('Xojo-Hilfen und TrigoMath (CStr, Vergleiche, Kreis)');
  g.equal('CStr 6.785714285', cstr(6.785714285), '6.785714');
  g.equal('CStr 12345678', cstr(12345678), '1.234568e+7');
  g.equal('CStr 1234567', cstr(1234567), '1234567');
  g.equal('CStr 1e-7', cstr(1e-7), '1e-7');
  g.equal('CStr 0.0001', cstr(0.0001), '0.0001');
  g.equal('CStr 0.00001234', cstr(0.00001234), '1.234e-5');
  g.equal('CStr 360', cstr(360), '360');
  g.equal('CStr 2π', cstr(2 * piValue()), '6.283185');
  g.equal('CStr -2.5', cstr(-2.5), '-2.5');
  g.equal('CStr 9999999.5 (Rundung auf 1e+7)', cstr(9999999.5), '1e+7');
  g.equal('CStr 1e300', cstr(1e300), '1e+300');
  g.check(textContains('Fehler: Seite A', 'seite a'), 'Contains ohne Gross-/Kleinschreibung');
  g.check(textEquals('Rechtwinklig', 'RECHTWINKLIG'), '= ohne Gross-/Kleinschreibung');
  g.equal('Split ohne Gross-/Kleinschreibung', textSplit('100G25g', 'g').join('|'), '100|25|');
  g.equal('ReplaceAll ohne Gross-/Kleinschreibung', textReplaceAll('PiPI', 'pi', 'x'), 'xx');
  g.equal('NthField', textNthField('Seiten b und c aus Fläche F aus U', ' aus ', 2), 'Fläche F');
  g.check(textBeginsWith('Abc', 'aB') && textEndsWith('xyzCC', 'cc'), 'BeginsWith/EndsWith ohne Gross-/Kleinschreibung');
  g.equal('IndexOf', textIndexOf('1.234,5', ','), 5);
  g.equal('Trim', xTrim(' \t a b \r\n'), 'a b');
  g.equal('Trim mit Unicode-Leerraum (U+202F, U+00A0, U+2009, U+3000)', xTrim('  5 　'), '5');
  const narrow = parseAngleText('5 ', 'Grad');
  g.check(narrow.ok && narrow.value === 5, `parseAngleText('5\\u202f', 'Grad') angenommen (${narrow.ok ? narrow.value : narrow.error})`);
  g.equal('parseNumberText mit schmalem geschütztem Leerzeichen am Rand', parseNumberText(' 7.5 '), 7.5);
  g.check(!valueIsFinite(NaN) && !valueIsFinite(Infinity) && valueIsFinite(-0) && valueIsFinite(1.7e308), 'ValueIsFinite');
  g.equal('RelativeTolerance(0)', relativeTolerance(0), 1e-15);
  g.equal('RelativeTolerance(5e-324)', relativeTolerance(5e-324), 5e-324);
  g.close('Kahan-Heron 3-4-5', triangleArea(3, 4, 5), 6, 1e-12);
  g.equal('TriangleArea entartet 1-1-2', triangleArea(1, 1, 2), 0);
  g.close('CircleArea', circleArea(2), 4 * piValue(), 1e-12);
  g.close('CircleCircumference', circleCircumference(2), 4 * piValue(), 1e-12);
  g.close('RadiusFromCircleArea', radiusFromCircleArea(4 * piValue()), 2, 1e-12);
  g.close('RadiusFromCircleCircumference', radiusFromCircleCircumference(4 * piValue()), 2, 1e-12);
  g.equal('CircleArea negativ', circleArea(-1), 0);
  return g;
}

export function testGroups() {
  return [desktopAngleChecks(), ownParserChecks(), ownFormatChecks(), measureFormatChecks(), reviewRoundAngleChecks(), xojoHelperChecks()];
}
