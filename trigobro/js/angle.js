// TrigoBro Web – Winkeleinheiten, Parser (DMS, Gon, π-Ausdrücke) und Zahlenformat.
// 1:1-Port von AngleConverter.xojo_code (TrigoBro 15.3.0). Einheiten intern mit den deutschen
// Desktop-Namen. Wie in Xojo sind Einheiten- und Symbolvergleiche ohne Gross-/Kleinschreibung.
// Meldungstexte bleiben deutsch (Anzeige übersetzt sie mit i18n.auto()).
import { text as l10nText } from './i18n.js';
import {
  piValue, valueIsFinite, cstr, cstrInt, EOL, xTrim,
  textContains, textIndexOf, textBeginsWith, textEndsWith, textReplaceAll, textSplit,
} from './trig-math.js';

const NBSP = ' ';
const QUOTE = '"';

// Select Case vergleicht in Xojo ohne Gross-/Kleinschreibung: daher switch über key().
const key = (value) => String(value).toLowerCase();

/**
 * Convert(winkelText, eingabeEinheit, ausgabeEinheit, dezimalstellen, ByRef ...) As Boolean.
 * → { ok, result (Ergebnistext), value (Ergebniswert), steps (Berechnungsweg), description (Erklärung), error }
 */
export function convert(winkelText, eingabeEinheit, ausgabeEinheit, dezimalstellen) {
  const out = { ok: false, result: '', value: 0, steps: '', description: '', error: '' };

  const normalisierteEingabe = normalizeUnit(eingabeEinheit);
  const normalisierteAusgabe = normalizeUnit(ausgabeEinheit);

  if (maxValue(normalisierteEingabe) <= 0) {
    out.error = 'Unbekannte Eingabeeinheit: ' + eingabeEinheit + '.';
    return out;
  }
  if (maxValue(normalisierteAusgabe) <= 0) {
    out.error = 'Unbekannte Ausgabeeinheit: ' + ausgabeEinheit + '.';
    return out;
  }

  // Nur Web (Prüfrunde 05.12., TB-24): im Umrechner beliebige Winkel, auch negativ und über eine Umdrehung
  const parsed = parseAngleText(winkelText, normalisierteEingabe, { unbounded: true });
  if (!parsed.ok) {
    out.steps = parsed.steps;
    out.error = parsed.error;
    return out;
  }
  const eingabeWert = parsed.value;
  const parseLog = parsed.steps;

  const radiant = toRadians(eingabeWert, normalisierteEingabe);
  if (!valueIsFinite(radiant)) {
    out.error = 'Der Winkel liegt ausserhalb des darstellbaren Zahlenbereichs.';
    return out;
  }
  out.value = fromRadians(radiant, normalisierteAusgabe);
  if (!valueIsFinite(out.value)) {
    out.error = 'Das Umrechnungsergebnis liegt ausserhalb des darstellbaren Zahlenbereichs.';
    return out;
  }
  out.result = formatForUnit(out.value, normalisierteAusgabe, dezimalstellen);
  out.description = description(normalisierteEingabe);

  let berechnungsweg = parseLog;
  if (xTrim(berechnungsweg) !== '') berechnungsweg = berechnungsweg + EOL;
  berechnungsweg = berechnungsweg + 'Normalisierte Umrechnung:' + EOL;
  berechnungsweg = berechnungsweg + '  • Eingabe in Radiant = ' + formatNumber(radiant, dezimalstellen) + ' rad' + EOL;
  berechnungsweg = berechnungsweg + '  • Ausgabe in ' + normalisierteAusgabe + ' = ' + out.result;
  out.steps = berechnungsweg;

  out.ok = true;
  return out;
}

export function description(einheit) {
  switch (key(normalizeUnit(einheit))) {
    case 'grad':
    case 'grad, minute, sekunde':
      return l10nText('Der Grad ist eine Masseinheit für ebene Winkel. Ein Vollkreis entspricht 360 Grad.', 'The degree is a unit of measure for plane angles. A full circle equals 360 degrees.');
    case 'gon':
    case 'gon, neuminute, neusekunde':
      return l10nText('Das Gon (auch Neugrad genannt) ist eine Winkelmasseinheit, bei der ein Vollkreis 400 Gon entspricht.', 'The gon (also called gradian) is an angular unit where a full circle equals 400 gon.');
    case 'radiant':
      return l10nText('Der Radiant ist die SI-Einheit des Winkels und definiert den Winkel als Verhältnis des Kreisbogens zum Radius.', 'The radian is the SI angle unit and defines an angle as the ratio of arc length to radius.');
    case 'umdrehung':
      return l10nText('Die Umdrehung beschreibt einen vollen Kreis mit 360 Grad oder 2π Radiant.', 'A turn describes one full circle with 360 degrees or 2π radians.');
    case 'bogenminute':
      return l10nText('Die Bogenminute ist ein Sechzigstel eines Grades und wird häufig in der Navigation verwendet.', 'An arcminute is one sixtieth of a degree and is often used in navigation.');
    case 'bogensekunde':
      return l10nText('Die Bogensekunde ist ein Sechzigstel einer Bogenminute und wird oft für astronomische Winkel verwendet.', 'An arcsecond is one sixtieth of an arcminute and is often used for astronomical angles.');
    case 'nato mil':
      return l10nText('Das NATO Mil ist eine militärische Winkelmasseinheit, bei der ein Vollkreis 6400 Mil entspricht.', 'The NATO mil is a military angular unit where a full circle equals 6400 mils.');
    case 'sowjetischer mil':
      return l10nText('Der sowjetische Mil ist eine alternative militärische Winkelmasseinheit, bei der ein Vollkreis 6000 Mil entspricht.', 'The Soviet mil is an alternative military angular unit where a full circle equals 6000 mils.');
    default:
      return '';
  }
}

// Nur Web (Prüfrunde 05.12., TB-24): Minuten und Sekunden mit ′ und ″ (statt ' und ''), negative Winkel mit
// Vorzeichen vor dem Ganzen (−30° 30′ statt −31° 30′).
export function formatDmsFromDegrees(degreesValue, dezimalstellen = 0) {
  if (degreesValue < 0) return signedComponents(formatDmsFromDegrees(-degreesValue, dezimalstellen));
  let gradGanzzahl = Math.floor(degreesValue);
  const dezimalMinuten = (degreesValue - gradGanzzahl) * 60;
  let minutenGanzzahl = Math.floor(dezimalMinuten);
  let sekunden = roundToDecimalPlaces((dezimalMinuten - minutenGanzzahl) * 60, dezimalstellen);

  // Sekunden, die auf 60 runden, gehen als volle Minute in den Übertrag.
  if (sekunden >= 60) {
    sekunden = 0;
    minutenGanzzahl = minutenGanzzahl + 1;
  }
  if (minutenGanzzahl >= 60) {
    minutenGanzzahl = 0;
    gradGanzzahl = gradGanzzahl + 1;
  }

  return cstrInt(gradGanzzahl) + '° ' + cstrInt(minutenGanzzahl) + '′ ' + formatComponentValue(sekunden, dezimalstellen) + '″';
}

function signedComponents(text) {
  return /[1-9]/.test(text) ? '-' + text : text;
}

export function formatForUnit(wert, einheit, dezimalstellen) {
  switch (key(normalizeUnit(einheit))) {
    case 'grad, minute, sekunde':
      return formatDmsFromDegrees(wert, dezimalstellen);
    case 'gon, neuminute, neusekunde':
      return formatGonComponentsFromGon(wert, dezimalstellen);
    default:
      return formatNumber(wert, dezimalstellen);
  }
}

// Nur Web: wie formatForUnit, Dezimaleinheiten aber mit formatMeasure (kleine Winkel nicht als 0)
export function formatMeasureForUnit(wert, einheit, dezimalstellen) {
  switch (key(normalizeUnit(einheit))) {
    case 'grad, minute, sekunde':
    case 'gon, neuminute, neusekunde':
      return formatForUnit(wert, einheit, dezimalstellen);
    default:
      return formatMeasure(wert, dezimalstellen);
  }
}

// Nur Web: eingegebener Winkel in seiner Einheit, wie er eingegeben wurde (Dezimaleinheiten mit 12 gültigen Ziffern)
export function formatExactForUnit(wert, einheit, dezimalstellen) {
  switch (key(normalizeUnit(einheit))) {
    case 'grad, minute, sekunde':
    case 'gon, neuminute, neusekunde':
      return formatForUnit(wert, einheit, dezimalstellen);
    default:
      return formatExact(wert, 12);
  }
}

export function formatGonComponentsFromGon(gonValue, dezimalstellen = 0) {
  if (gonValue < 0) return signedComponents(formatGonComponentsFromGon(-gonValue, dezimalstellen));
  let gonGanzzahl = Math.floor(gonValue);
  const dezimalNeuminuten = (gonValue - gonGanzzahl) * 100;
  let neuminutenGanzzahl = Math.floor(dezimalNeuminuten);
  let neusekunden = roundToDecimalPlaces((dezimalNeuminuten - neuminutenGanzzahl) * 100, dezimalstellen);

  // Neusekunden, die auf 100 runden, gehen als volle Neuminute in den Übertrag.
  if (neusekunden >= 100) {
    neusekunden = 0;
    neuminutenGanzzahl = neuminutenGanzzahl + 1;
  }
  if (neuminutenGanzzahl >= 100) {
    neuminutenGanzzahl = 0;
    gonGanzzahl = gonGanzzahl + 1;
  }

  return cstrInt(gonGanzzahl) + 'g ' + cstrInt(neuminutenGanzzahl) + 'c ' + formatComponentValue(neusekunden, dezimalstellen) + 'cc';
}

/** Immer Punkt, ' als Tausendertrenner, kaufmännisch gerundet, kein „-0“. */
export function formatNumber(wert, dezimalstellen) {
  // Locale.Raw garantiert den Punkt als Dezimaltrenner.
  let absWert = Math.abs(wert);
  // Vorher kaufmännisch runden (wie früher Format): ToString könnte exakte Halbwerte sonst
  // zur geraden Ziffer runden (22.5 -> "22").
  if (dezimalstellen >= 0 && dezimalstellen <= 12 && absWert < 1000000000000000.0) absWert = roundToDecimalPlaces(absWert, dezimalstellen);
  const formatiertWert = rawToString(absWert, dezimalstellen);
  const teile = formatiertWert.split('.');
  const integerTeil = teile[0];
  let dezimalTeil = '';

  if (teile.length > 1 && dezimalstellen > 0 && teile[1] !== '') {
    dezimalTeil = '.' + teile[1];
  }

  let ergebnis = '';
  let zaehler = 0;

  for (let i = integerTeil.length; i >= 1; i--) {
    ergebnis = integerTeil.charAt(i - 1) + ergebnis;
    zaehler = zaehler + 1;
    if (zaehler === 3 && i > 1) {
      ergebnis = "'" + ergebnis;
      zaehler = 0;
    }
  }

  // Kein "-0": Rundet der Betrag auf lauter Nullen, entfällt das Vorzeichen.
  if (wert < 0 && !formattedNumberIsZero(formatiertWert)) ergebnis = '-' + ergebnis;
  return ergebnis + dezimalTeil;
}

// Nur Web (Prüfrunde 05.12., TB-2/TB-20): Messwert mit `dezimalstellen` Nachkommastellen wie formatNumber, aber
// - Beträge unter 1 mit mindestens max(dezimalstellen, 1) gültigen Ziffern (0.00361 statt 0.004, nie 0 für x ≠ 0),
// - höchstens 15 gültige Ziffern (keine Scheingenauigkeit wie 2'500'000'000'000.001),
// - ausserhalb von 1e-9 … 1e21 in Exponentschreibweise (1.235e-12).
export function formatMeasure(wert, dezimalstellen) {
  const places = Math.max(0, Math.trunc(Number(dezimalstellen) || 0));
  if (!Number.isFinite(wert) || wert === 0) return formatNumber(wert, places);
  const absWert = Math.abs(wert);
  if (absWert < 1e-9 || absWert >= 1e21) return exponentText(wert, Math.min(15, Math.max(1, places)));
  if (absWert >= 1e15) return formatNumber(Number(wert.toPrecision(15)), 0);
  return formatNumber(wert, measurePlaces(wert, places));
}

// Nachkommastellen, auf die formatMeasure im Bereich 1e-9 … 1e15 rundet (ausserhalb: `dezimalstellen`). Der Text
// zeigt sie nicht immer: Nullen am Ende fallen weg („25“ steht bei drei Stellen für 25.000).
export function measurePlaces(wert, dezimalstellen) {
  const places = Math.max(0, Math.trunc(Number(dezimalstellen) || 0));
  const absWert = Math.abs(wert);
  if (!Number.isFinite(wert) || wert === 0 || absWert < 1e-9 || absWert >= 1e15) return places;
  const magnitude = Math.floor(Math.log10(absWert));
  let shown = places;
  if (magnitude < 0) shown = Math.max(shown, -magnitude - 1 + Math.max(places, 1));
  return Math.min(shown, Math.max(0, 14 - magnitude));
}

// Nur Web: eingegebener Wert, wie er getippt wurde (höchstens `gueltigeZiffern` gültige Ziffern, ohne Rauschen aus
// Umrechnungen wie 59.99999999999999 statt 60)
export function formatExact(wert, gueltigeZiffern = 15) {
  if (!Number.isFinite(wert) || wert === 0) return formatNumber(wert, 0);
  const absWert = Math.abs(wert);
  const digits = Math.max(1, Math.min(15, Math.trunc(gueltigeZiffern)));
  if (absWert < 1e-9 || absWert >= 1e21) return exponentText(wert, digits);
  return formatNumber(Number(wert.toPrecision(digits)), 40);
}

// 1.2345e-12 (Mantisse ohne Nullen am Ende)
function exponentText(wert, gueltigeZiffern) {
  const [mantisse, exponent] = Math.abs(wert).toExponential(Math.max(0, gueltigeZiffern - 1)).split('e');
  const kurz = mantisse.includes('.') ? mantisse.replace(/0+$/, '').replace(/\.$/, '') : mantisse;
  return (wert < 0 ? '-' : '') + kurz + 'e' + (exponent.startsWith('+') ? exponent.slice(1) : exponent);
}

// Nachbildung von Double.ToString(Locale.Raw, "0.###…") für nichtnegative Werte: höchstens
// `places` Nachkommastellen, ohne Nullen am Ende, ohne Tausendergruppierung.
// Ausgangspunkt ist die kürzeste Darstellung (String(value), Exponent ausgeschrieben) wie in Xojo: toFixed allein
// schriebe die Binärentwicklung aus (300000000.7 → „300000000.69999999“, 1.2345678901234567e20 → „…667584“).
// Hat sie höchstens `places` Nachkommastellen, gilt sie direkt; sonst toFixed(places) ohne Nullen am Ende. Gerundet
// wird vorher (formatNumber: RoundToDecimalPlaces).
function rawToString(value, places) {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value < 0 ? '-INF' : 'INF';
  const digits = Math.max(0, Math.min(100, Math.trunc(places)));
  const shortest = plainDecimalText(String(value));
  const point = shortest.indexOf('.');
  if (point < 0 || shortest.length - point - 1 <= digits) return shortest;
  let text = value.toFixed(digits);
  if (digits > 0 && text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return text;
}

// „1.2345678901234567e+25“ → „12345678901234567000000000“, „1.5e-7“ → „0.00000015“ (ohne Exponent unverändert)
function plainDecimalText(text) {
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(text);
  if (!match) return text;
  const [, sign, whole, fraction = '', exponent] = match;
  const allDigits = whole + fraction;
  const point = whole.length + Number(exponent);
  let plain;
  if (point <= 0) plain = `0.${'0'.repeat(-point)}${allDigits}`;
  else if (point >= allDigits.length) plain = allDigits + '0'.repeat(point - allDigits.length);
  else plain = `${allDigits.slice(0, point)}.${allDigits.slice(point)}`;
  return sign + plain;
}

function formatComponentValue(wert, dezimalstellen) {
  // Sekunden-/Neusekundenanteil locale-unabhängig, ohne Tausendergruppierung und ohne
  // überflüssige Nullen am Ende.
  const stellen = limitDecimalPlaces(dezimalstellen);
  let ergebnis = rawToString(wert < 0 ? -wert : wert, stellen);
  if (wert < 0 && !formattedNumberIsZero(ergebnis)) ergebnis = '-' + ergebnis;
  if (ergebnis.endsWith('.')) ergebnis = ergebnis.slice(0, -1);
  return ergebnis;
}

function formattedNumberIsZero(text) {
  // True, wenn der formatierte Text Ziffern enthält und alle davon 0 sind.
  let hatZiffer = false;

  for (let i = 0; i < text.length; i++) {
    const zeichen = text.charAt(i);
    if (zeichen >= '0' && zeichen <= '9') {
      hatZiffer = true;
      if (zeichen !== '0') return false;
    }
  }

  return hatZiffer;
}

function limitDecimalPlaces(dezimalstellen) {
  if (dezimalstellen < 0) return 0;
  if (dezimalstellen > 12) return 12;
  return dezimalstellen;
}

/** RoundToDecimalPlaces: Floor(|x|·10^d + 0.5)/10^d mit Vorzeichen (d auf 0…12 begrenzt). */
export function roundToDecimalPlaces(wert, dezimalstellen) {
  let faktor = 1;
  const stellen = limitDecimalPlaces(dezimalstellen);
  for (let i = 1; i <= stellen; i++) {
    faktor = faktor * 10;
  }

  // Floor(x + 0.5) statt Round: hier soll 22.5 überall zu 23 werden (kaufmännisch).
  const gerundet = Math.floor(Math.abs(wert) * faktor + 0.5) / faktor;
  if (wert < 0) return -gerundet;
  return gerundet;
}

export function fromRadians(winkelInRadiant, einheit) {
  const kPi = piValue();

  switch (key(normalizeUnit(einheit))) {
    case 'gon':
    case 'gon, neuminute, neusekunde':
      return winkelInRadiant * 200 / kPi;
    case 'grad':
    case 'grad, minute, sekunde':
      return winkelInRadiant * 180 / kPi;
    case 'radiant':
      return winkelInRadiant;
    case 'umdrehung':
      return winkelInRadiant / (2 * kPi);
    case 'bogenminute':
      return (winkelInRadiant * 180 / kPi) * 60;
    case 'bogensekunde':
      return (winkelInRadiant * 180 / kPi) * 3600;
    case 'nato mil':
      return winkelInRadiant * 6400 / (2 * kPi);
    case 'sowjetischer mil':
      return winkelInRadiant * 6000 / (2 * kPi);
    default:
      return 0;
  }
}

export function maxValue(einheit) {
  const kPi = piValue();

  switch (key(normalizeUnit(einheit))) {
    case 'grad':
    case 'grad, minute, sekunde':
      return 360;
    case 'gon':
    case 'gon, neuminute, neusekunde':
      return 400;
    case 'radiant':
      return 2 * kPi;
    case 'umdrehung':
      return 1;
    case 'bogenminute':
      return 360 * 60;
    case 'bogensekunde':
      return 360 * 3600;
    case 'nato mil':
      return 6400;
    case 'sowjetischer mil':
      return 6000;
    default:
      return 0;
  }
}

export function normalizeUnit(einheit) {
  const text = xTrim(einheit == null ? '' : einheit);

  switch (key(text)) {
    case 'degree':
    case 'degrees':
      return 'Grad';
    case 'radian':
    case 'radians':
      return 'Radiant';
    case 'turn':
    case 'turns':
      return 'Umdrehung';
    case 'arcminute':
    case 'arcminutes':
      return 'Bogenminute';
    case 'arcsecond':
    case 'arcseconds':
      return 'Bogensekunde';
    case 'nato mil (artillerie ‰)':
    case 'nato mil':
      return 'NATO Mil';
    case 'nato mil (artillery ‰)':
      return 'NATO Mil';
    case 'soviet mil':
      return 'Sowjetischer Mil';
    case 'gon, centesimal minute, centesimal second':
      return 'Gon, Neuminute, Neusekunde';
    case 'degree, minute, second':
    case 'degrees, minutes, seconds':
      return 'Grad, Minute, Sekunde';
    default:
      return text;
  }
}

export function displayName(einheit) {
  switch (key(normalizeUnit(einheit))) {
    case 'gon':
      return 'Gon';
    case 'grad':
      return l10nText('Grad', 'Degree');
    case 'radiant':
      return l10nText('Radiant', 'Radian');
    case 'umdrehung':
      return l10nText('Umdrehung', 'Turn');
    case 'bogenminute':
      return l10nText('Bogenminute', 'Arcminute');
    case 'bogensekunde':
      return l10nText('Bogensekunde', 'Arcsecond');
    case 'nato mil':
      return l10nText('NATO Mil (Artillerie ‰)', 'NATO mil (artillery ‰)');
    case 'sowjetischer mil':
      return l10nText('Sowjetischer Mil', 'Soviet mil');
    case 'gon, neuminute, neusekunde':
      return l10nText('Gon, Neuminute, Neusekunde', 'Gon, centesimal minute, centesimal second');
    case 'grad, minute, sekunde':
      return l10nText('Grad, Minute, Sekunde', 'Degree, minute, second');
    default:
      return einheit;
  }
}

/**
 * ParseNumberText(text, ByRef value) As Boolean → Zahl oder null.
 * Dezimalkomma oder -punkt, ' / Leerzeichen als Tausendertrenner; &h, &b, &o werden abgelehnt.
 */
// Nur Web (Prüfrunde 3, R8): Leerzeichen und Apostroph trennen nur Tausender wie in shared/format.js: „1 500“, „1'500“
// ja, „1 5“ oder „12 34“ sind keine Zahl (vorher still 15 bzw. 1234, in Winkel- und Längenfeldern). Nach dem
// Dezimalzeichen sind Dreiergruppen erlaubt („3,141 59“, „0,000 5“), „0.5 5“ nicht. Andere Formen (Exponent, Einheit,
// Minutenzeichen wie „45'“) prüft diese Funktion nicht; sie gehen wie bisher an den Zahlenleser.
export function numberGroupsOk(text) {
  const s = String(text ?? '').trim().replace(/^[-+−–—]\s*/, '').replace(/\s+/g, ' ');
  const m = s.match(/^(\d+(?:['\s]\d+)*)(?:([.,])(\d+(?: \d+)*))?$/);
  if (!m) return true;
  const [first, ...rest] = m[1].split(/['\s]/);
  if (rest.length && !(/^[1-9]\d{0,2}$/.test(first) && rest.every((group) => group.length === 3))) return false;
  const decimals = m[3] ? m[3].split(' ') : [];
  return decimals.slice(0, -1).every((group) => group.length === 3);
}

export function parseNumberText(text) {
  let normalized = xTrim(text == null ? '' : text);
  if (normalized === '') return null;
  if (!numberGroupsOk(normalized)) return null;

  normalized = textReplaceAll(normalized, ' ', '');
  normalized = textReplaceAll(normalized, NBSP, '');
  normalized = textReplaceAll(normalized, "'", '');

  // Nur Web (Prüfrunde 05.12., TB-24): mehrere Punkte bzw. Kommas in Dreiergruppen sind Tausendertrenner
  if (/^[+-]?\d{1,3}(\.\d{3}){2,}(,\d*)?$/.test(normalized)) normalized = textReplaceAll(normalized, '.', '');
  else if (/^[+-]?\d{1,3}(,\d{3}){2,}(\.\d*)?$/.test(normalized)) normalized = textReplaceAll(normalized, ',', '');

  if (textContains(normalized, ',')) {
    if (textContains(normalized, '.')) {
      if (textIndexOf(normalized, ',') > textIndexOf(normalized, '.')) {
        normalized = textReplaceAll(normalized, '.', '');
        normalized = textReplaceAll(normalized, ',', '.');
      } else {
        normalized = textReplaceAll(normalized, ',', '');
      }
    } else {
      normalized = textReplaceAll(normalized, ',', '.');
    }
  }

  // IsNumeric/Val lesen &hFF, &b101 und &o17 als Hex-/Binär-/Oktalzahlen.
  if (textContains(normalized, '&')) return null;
  if (!isNumeric(normalized)) return null;

  const value = Number(normalized);
  if (!valueIsFinite(value)) return null;
  return value;
}

// Xojo IsNumeric für die oben normalisierte Zeichenkette (Vorzeichen, Ziffern, Punkt, Exponent).
function isNumeric(text) {
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text);
}

/**
 * ParseAngleText(winkelText, einheit, ByRef wert, ByRef berechnungsweg, ByRef errorMessage) As Boolean
 * → { ok, value (in der Eingabeeinheit), steps, error }.
 */
// Nur Web (Prüfrunde 05.12., TB-24): optionen.unbounded (Winkelumrechner) lässt negative Winkel und Werte über
// einer Umdrehung zu; die Grenzen gelten nur im Dreieck.
export function parseAngleText(winkelText, einheit, optionen = {}) {
  const out = { ok: false, value: 0, steps: '', error: '' };
  let text = xTrim(winkelText == null ? '' : winkelText);
  const normalisierteEinheit = normalizeUnit(einheit);
  const unbounded = optionen.unbounded === true;

  if (maxValue(normalisierteEinheit) <= 0) {
    out.value = 0;
    out.error = 'Unbekannte Winkeleinheit: ' + einheit + '.';
    return out;
  }

  if (text === '') {
    out.value = 0;
    out.ok = true;
    return out;
  }

  const signText = textReplaceAll(textReplaceAll(text, ' ', ''), NBSP, '');
  let negative = false;
  if (textBeginsWith(signText, '-') || textBeginsWith(signText, '−')) {
    if (!unbounded) {
      out.value = 0;
      out.error = 'Winkelwerte dürfen nicht negativ sein.';
      return out;
    }
    negative = true;
    text = xTrim(text.replace(/^[\s ]*[-−]/, ''));
  }

  let parsed;
  switch (key(normalisierteEinheit)) {
    case 'grad, minute, sekunde':
      parsed = parseDms(text);
      break;
    case 'gon, neuminute, neusekunde':
      parsed = parseGonComponents(text);
      break;
    case 'radiant':
      parsed = parseRadiantText(text);
      break;
    default: {
      parsed = parseDecimalAngle(text, normalisierteEinheit);
      if (parsed === null) {
        out.value = 0;
        out.error = 'Ungültiger Winkelwert.';
        return out;
      }
    }
  }
  out.steps = parsed.steps;
  out.error = parsed.error;
  if (parsed.value !== undefined) out.value = negative ? -parsed.value : parsed.value;
  if (!parsed.ok) return out;

  const wert = out.value;
  if (!valueIsFinite(wert)) {
    out.value = 0;
    out.error = 'Der Winkel liegt ausserhalb des darstellbaren Zahlenbereichs.';
    return out;
  }
  if (unbounded) {
    out.ok = true;
    return out;
  }

  if (wert < 0) {
    out.error = 'Winkelwerte dürfen nicht negativ sein.';
    return out;
  }

  const maxWert = maxValue(normalisierteEinheit);
  if (maxWert > 0 && wert > maxWert) {
    out.error = 'Der eingegebene Winkel (' + cstr(wert) + ') überschreitet den Maximalwert für ' + normalisierteEinheit + ' (' + cstr(maxWert) + ').';
    return out;
  }

  out.ok = true;
  return out;
}

// Dezimalwert in Grad, Gon usw. → { ok, value, steps, error } oder null (ungültig).
// Nur Web (Prüfrunde 05.12., TB-6): In Grad ein angehängtes „°“ dulden und eine Eingabe mit °, ′, ″ als
// Grad-Minute-Sekunde lesen (30°15′20″); in Gon „g“ oder „gon“ dulden, mit Neuminuten c und Neusekunden cc auch
// als Gon-Neuminute-Neusekunde (100g 25c 50cc).
function parseDecimalAngle(text, einheit) {
  const decimal = (value) => (value === null ? null
    : { ok: true, value, steps: 'Dezimalwert direkt aus Eingabe: ' + cstr(value), error: '' });
  const unit = key(einheit);
  if (unit === 'grad' && textContains(text, '°')) {
    const withoutSymbol = text.replace(/[\s ]*°$/, '');
    if (!textContains(withoutSymbol, '°')) {
      const value = parseNumberText(withoutSymbol);
      if (value !== null) return decimal(value);
    }
    return parseDms(text);
  }
  if (unit === 'gon' && /g/i.test(text)) {
    const withoutSymbol = text.replace(/[\s ]*(gon|g)$/i, '');
    if (!/g/i.test(withoutSymbol)) {
      const value = parseNumberText(withoutSymbol);
      if (value !== null) return decimal(value);
    }
    return parseGonComponents(text);
  }
  return decimal(parseNumberText(text));
}

// ParsePiFactor(term, ByRef factor) As Boolean → Faktor oder null.
function parsePiFactor(term) {
  const normalized = xTrim(term);
  if (normalized === '') return null;

  const parts = textSplit(normalized, 'pi');
  if (parts.length - 1 !== 1) return null;

  let beforePi = parts[0];
  let afterPi = parts[1];
  let beforeFactor = 1;
  let afterFactor = 1;

  if (textEndsWith(beforePi, '*')) beforePi = beforePi.slice(0, beforePi.length - 1);
  if (beforePi === '' || beforePi === '+') {
    beforeFactor = 1;
  } else if (beforePi === '-') {
    beforeFactor = -1;
  } else {
    const value = parseNumberText(beforePi);
    if (value === null) return null;
    beforeFactor = value;
  }

  if (afterPi !== '') {
    if (afterPi.charAt(0) !== '*') return null;
    afterPi = afterPi.slice(1);
    if (afterPi === '') return null;
    const value = parseNumberText(afterPi);
    if (value === null) return null;
    afterFactor = value;
  }

  return beforeFactor * afterFactor;
}

// ParseRadiantText(text, ByRef radians, ByRef berechnungsweg, ByRef errorMessage) As Boolean
function parseRadiantText(text) {
  const out = { ok: false, value: 0, steps: '', error: '' };
  let normalized = xTrim(text).toLowerCase();

  normalized = textReplaceAll(normalized, ' ', '');
  normalized = textReplaceAll(normalized, NBSP, '');
  normalized = textReplaceAll(normalized, 'π', 'pi');
  normalized = textReplaceAll(normalized, '·', '*');

  if (textEndsWith(normalized, 'radiant')) {
    normalized = normalized.slice(0, normalized.length - 'radiant'.length);
  } else if (textEndsWith(normalized, 'radian')) {
    normalized = normalized.slice(0, normalized.length - 'radian'.length);
  } else if (textEndsWith(normalized, 'rad')) {
    normalized = normalized.slice(0, normalized.length - 'rad'.length);
  }

  if (normalized === '') {
    out.error = 'Ungültiger Radiantwert.';
    return out;
  }

  const direct = parseNumberText(normalized);
  if (direct !== null) {
    out.value = direct;
    out.steps = 'Radiantwert direkt aus Eingabe: ' + cstr(direct);
    out.ok = true;
    return out;
  }

  if (!textContains(normalized, 'pi')) {
    out.error = 'Ungültiger Radiantwert. Erlaubt sind Dezimalwerte oder π-Schreibweisen wie π/2, pi/3 oder 2*pi/3.';
    return out;
  }

  const fractionParts = textSplit(normalized, '/');
  if (fractionParts.length - 1 > 1) {
    out.error = 'Ungültiger Radiantwert. Es ist höchstens ein Bruchstrich erlaubt.';
    return out;
  }

  const numeratorText = fractionParts[0];
  let denominator = 1;
  if (fractionParts.length - 1 === 1) {
    const value = fractionParts[1] === '' ? null : parseNumberText(fractionParts[1]);
    if (value === null || value === 0) {
      out.error = 'Ungültiger Nenner im Radiantwert.';
      return out;
    }
    denominator = value;
  }

  const piFactor = parsePiFactor(numeratorText);
  if (piFactor === null) {
    out.error = 'Ungültiger Radiantwert. Nutze z. B. π/2, pi/3 oder 2*pi/3.';
    return out;
  }

  out.value = piFactor * piValue() / denominator;
  out.steps = 'Radiantwert mit π-Schreibweise: ' + text + ' = ' + cstr(out.value) + ' rad';
  out.ok = true;
  return out;
}

function hasNegativeComponentSign(value) {
  const normalized = textReplaceAll(textReplaceAll(textReplaceAll(xTrim(value), ' ', ''), NBSP, ''), "'", '');
  return textBeginsWith(normalized, '-');
}

// ParseDms(text, ByRef dezimalGrad, ByRef berechnungsweg, ByRef errorMessage) As Boolean.
// Bei Fehlschlag bleibt der Wert wie in Xojo unverändert (value: undefined).
function parseDms(text) {
  const fail = (error) => ({ ok: false, value: undefined, steps: '', error });
  let normalized = xTrim(textReplaceAll(text, NBSP, ' '));
  // Typografische Zeichen aus kopierten Texten: ′ ’ ʹ als Minute, ″ ʺ als Sekunde.
  normalized = textReplaceAll(textReplaceAll(textReplaceAll(normalized, '′', "'"), '’', "'"), 'ʹ', "'");
  normalized = textReplaceAll(textReplaceAll(normalized, '″', QUOTE), 'ʺ', QUOTE);
  if (!textContains(normalized, '°')) return fail('Grad-Symbol fehlt.');

  const gradParts = textSplit(normalized, '°');
  if (gradParts.length - 1 !== 1) return fail('Ungültiges Grad/Minute/Sekunde-Format.');

  const gradText = xTrim(gradParts[0]);
  const grad = parseNumberText(gradText);
  if (grad === null) return fail('Gradwert ist ungültig.');
  if (hasNegativeComponentSign(gradText)) return fail('Winkelwerte dürfen nicht negativ sein.');

  let minuten = 0;
  let sekunden = 0;
  const rest = xTrim(gradParts[1]);

  if (rest !== '') {
    let minutenText = '';
    let sekundenText = '';
    let hatSekunden = false;

    // Die Eingabe verwendet ", der Formatter ''. Beide Varianten müssen am Textende stehen.
    if (textContains(rest, QUOTE)) {
      const sekundenTeile = textSplit(rest, QUOTE);
      if (sekundenTeile.length - 1 !== 1 || xTrim(sekundenTeile[1]) !== '') return fail('Ungültiges Grad/Minute/Sekunde-Format.');

      const minutenTeile = textSplit(xTrim(sekundenTeile[0]), "'");
      if (minutenTeile.length - 1 !== 1) return fail('Ungültiges Grad/Minute/Sekunde-Format.');

      minutenText = xTrim(minutenTeile[0]);
      sekundenText = xTrim(minutenTeile[1]);
      hatSekunden = true;
    } else if (textEndsWith(rest, "''")) {
      const vorSekunden = xTrim(rest.slice(0, rest.length - 2));
      const minutenTeile = textSplit(vorSekunden, "'");
      if (minutenTeile.length - 1 !== 1) return fail('Ungültiges Grad/Minute/Sekunde-Format.');

      minutenText = xTrim(minutenTeile[0]);
      sekundenText = xTrim(minutenTeile[1]);
      hatSekunden = true;
    } else {
      const minutenTeile = textSplit(rest, "'");
      if (minutenTeile.length - 1 !== 1 || xTrim(minutenTeile[1]) !== '') return fail('Ungültiges Grad/Minute/Sekunde-Format.');

      minutenText = xTrim(minutenTeile[0]);
    }

    const minutenWert = minutenText === '' ? null : parseNumberText(minutenText);
    if (minutenWert === null) return fail('Minutenwert ist ungültig.');
    minuten = minutenWert;
    if (hasNegativeComponentSign(minutenText)) return fail('Winkelwerte dürfen nicht negativ sein.');

    if (hatSekunden) {
      const sekundenWert = sekundenText === '' ? null : parseNumberText(sekundenText);
      if (sekundenWert === null) return fail('Sekundenwert ist ungültig.');
      sekunden = sekundenWert;
      if (hasNegativeComponentSign(sekundenText)) return fail('Winkelwerte dürfen nicht negativ sein.');
    }

    if (grad !== Math.floor(grad)) return fail('Gradwert muss ganzzahlig sein, sobald Minuten angegeben sind.');
    if (hatSekunden && minuten !== Math.floor(minuten)) return fail('Minutenwert muss ganzzahlig sein, sobald Sekunden angegeben sind.');
  }

  if (minuten < 0 || minuten >= 60) return fail('Minuten müssen zwischen 0 und 59 liegen.');
  if (sekunden < 0 || sekunden >= 60) return fail('Sekunden müssen zwischen 0 und 59 liegen.');

  const dezimalGrad = grad + (minuten / 60) + (sekunden / 3600);
  let berechnungsweg = 'Eingabe in Grad/Minute/Sekunde:' + EOL;
  berechnungsweg = berechnungsweg + '  • Dezimalgrad = ' + cstr(grad) + ' + ' + cstr(minuten) + '/60 + ' + cstr(sekunden) + '/3600 = ' + cstr(dezimalGrad);

  return { ok: true, value: dezimalGrad, steps: berechnungsweg, error: '' };
}

// ParseGonComponents(text, ByRef dezimalGon, ByRef berechnungsweg, ByRef errorMessage) As Boolean.
// Wie in Xojo sind g, c und cc ohne Gross-/Kleinschreibung.
function parseGonComponents(text) {
  const fail = (error) => ({ ok: false, value: undefined, steps: '', error });
  const normalized = xTrim(textReplaceAll(text, NBSP, ' '));
  if (!textContains(normalized, 'g')) return fail("Gon-Symbol 'g' fehlt.");

  const gonParts = textSplit(normalized, 'g');
  if (gonParts.length - 1 !== 1) return fail('Ungültiges Gon/Neuminute/Neusekunde-Format.');

  const gonText = xTrim(gonParts[0]);
  const gon = parseNumberText(gonText);
  if (gon === null) return fail('Gonwert ist ungültig.');
  if (hasNegativeComponentSign(gonText)) return fail('Winkelwerte dürfen nicht negativ sein.');

  let neuminuten = 0;
  let neusekunden = 0;
  const rest = xTrim(gonParts[1]);

  if (rest !== '') {
    let neuminutenText = '';
    let neusekundenText = '';
    let hatNeusekunden = false;

    // Von rechts prüfen, damit das Sekunden-Suffix cc nicht als zwei Minuten-Symbole gilt.
    if (textEndsWith(rest, 'cc')) {
      const vorNeusekunden = xTrim(rest.slice(0, rest.length - 2));
      const neuminutenTeile = textSplit(vorNeusekunden, 'c');
      if (neuminutenTeile.length - 1 !== 1) return fail('Ungültiges Gon/Neuminute/Neusekunde-Format.');

      neuminutenText = xTrim(neuminutenTeile[0]);
      neusekundenText = xTrim(neuminutenTeile[1]);
      hatNeusekunden = true;
    } else {
      const neuminutenTeile = textSplit(rest, 'c');
      if (neuminutenTeile.length - 1 !== 1 || xTrim(neuminutenTeile[1]) !== '') return fail('Ungültiges Gon/Neuminute/Neusekunde-Format.');

      neuminutenText = xTrim(neuminutenTeile[0]);
    }

    const neuminutenWert = neuminutenText === '' ? null : parseNumberText(neuminutenText);
    if (neuminutenWert === null) return fail('Neuminutenwert ist ungültig.');
    neuminuten = neuminutenWert;
    if (hasNegativeComponentSign(neuminutenText)) return fail('Winkelwerte dürfen nicht negativ sein.');

    if (hatNeusekunden) {
      const neusekundenWert = neusekundenText === '' ? null : parseNumberText(neusekundenText);
      if (neusekundenWert === null) return fail('Neusekundenwert ist ungültig.');
      neusekunden = neusekundenWert;
      if (hasNegativeComponentSign(neusekundenText)) return fail('Winkelwerte dürfen nicht negativ sein.');
    }

    if (gon !== Math.floor(gon)) return fail('Gonwert muss ganzzahlig sein, sobald Neuminuten angegeben sind.');
    if (hatNeusekunden && neuminuten !== Math.floor(neuminuten)) return fail('Neuminutenwert muss ganzzahlig sein, sobald Neusekunden angegeben sind.');
  }

  if (neuminuten < 0 || neuminuten >= 100) return fail('Neuminuten müssen zwischen 0 und 99 liegen.');
  if (neusekunden < 0 || neusekunden >= 100) return fail('Neusekunden müssen zwischen 0 und 99 liegen.');

  const dezimalGon = gon + (neuminuten / 100) + (neusekunden / 10000);
  let berechnungsweg = 'Eingabe in Gon/Neuminute/Neusekunde:' + EOL;
  berechnungsweg = berechnungsweg + '  • Dezimalgon = ' + cstr(gon) + ' + ' + cstr(neuminuten) + '/100 + ' + cstr(neusekunden) + '/10000 = ' + cstr(dezimalGon);

  return { ok: true, value: dezimalGon, steps: berechnungsweg, error: '' };
}

export function shortSymbol(einheit) {
  switch (key(normalizeUnit(einheit))) {
    case 'gon':
      return 'gon';
    case 'grad':
      return '°';
    case 'radiant':
      return 'rad';
    case 'umdrehung':
      return 'U';
    case 'bogenminute':
      return "'";
    case 'bogensekunde':
      return "''";
    case 'nato mil':
      return 'mil NATO';
    case 'sowjetischer mil':
      return 'mil';
    default:
      return '';
  }
}

export function toRadians(wert, einheit) {
  const kPi = piValue();

  switch (key(normalizeUnit(einheit))) {
    case 'gon':
    case 'gon, neuminute, neusekunde':
      return wert * kPi / 200;
    case 'grad':
    case 'grad, minute, sekunde':
      return wert * kPi / 180;
    case 'radiant':
      return wert;
    case 'umdrehung':
      return wert * 2 * kPi;
    case 'bogenminute':
      return (wert / 60) * kPi / 180;
    case 'bogensekunde':
      return (wert / 3600) * kPi / 180;
    case 'nato mil':
      return wert * 2 * kPi / 6400;
    case 'sowjetischer mil':
      return wert * 2 * kPi / 6000;
    default:
      return 0;
  }
}
