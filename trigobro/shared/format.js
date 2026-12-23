// Zahlen lesen und formatieren.
import { t, tr, isEnglish } from './i18n.js';

// Liest eine Benutzereingabe: Komma oder Punkt als Dezimaltrennzeichen, ' und Leerzeichen als Tausendertrenner
// (nur zwischen Dreiergruppen: „1 500“ ja, „1 5“ ist keine Zahl),
// Minus auch als „−“, „–“ oder „—“ (Word macht aus „-“ einen Halbgeviertstrich). Stehen Punkt und Komma beide
// in der Zahl, trennt das letzte die Dezimalen („1.000,5“ und „1,000.5“ → 1000.5). Auf Englisch trennt ein Komma
// Tausender, wenn genau drei Ziffern folgen und 1 bis 3 Ziffern ohne führende Null davor stehen („1,500“ → 1500,
// „1,500,000“ → 1500000; „1,5“, „1,50“ und „0,500“ bleiben Dezimalzahlen); auf Deutsch ist „1,500“ immer 1.5 (RE-5).
// Wer getippten Text aufhebt und später wieder liest, hält beim Sprachwechsel den Wert mit neutralNumber() fest; die
// Modelle der Apps speichern Zahlen. Ein Name davor („a = 3“, „F1 = 10“) fällt weg. Eine angehängte Einheit
// („12.5 kN“, „2,4m“) gilt, wenn sie zur Einheit des Felds passt (expected, z. B. 'kN' oder ['kN', 'kN/m']); Längen
// werden umgerechnet („240 cm“ in einem m-Feld → 2.4).
// Ohne expected oder mit fremder Einheit ist der Wert ungültig – den Grund sagt numberIssue().
// Leere Eingabe → null, ungültige Eingabe → NaN. (Prüfrunde 2: SC2-13, BS2-15, FW2-7, TB2-20)
export function parseNumber(text, expected) {
  return readNumber(text, expected).value;
}

// Einheiten gleich schreiben: „kN·m“ = „kNm“, „N/mm²“ = „N/mm2“ = „MPa“, Gross/klein egal
const unitKey = (u) => {
  const k = String(u).toLowerCase().replace(/[·.\s]/g, '').replace(/²/g, '2').replace(/³/g, '3').replace(/⁴/g, '4');
  return k === 'mpa' ? 'n/mm2' : k;
};
const LENGTH = { mm: 0.001, cm: 0.01, m: 1, km: 1000 };

// Name vor der Zahl („a = “, „F1=“) und Zahl mit Einheit dahinter („12.5 kN“, „2,4m“, „10 kN/m“)
const NAME = /^[A-Za-zΑ-Ωα-ω][\w,{}]*\s*=\s*/;
const WITH_UNIT = /^(.*?[\d.])\s*([A-Za-zµμ°%][A-Za-z0-9µμ°%²³⁴/·.]*)$/;
// Zahl, in der das Englische die Kommas als Tausendertrennung liest (RE-5)
const THOUSANDS = /^[-+]?[1-9]\d{0,2}(,\d{3})+(e[-+]?\d+)?$/i;
// ohne ' und Leerzeichen, jedes Minus als „-“
const compact = (text) => String(text).replace(/[’'\s]/g, '').replace(/[−–—]/g, '-');
// Leerzeichen und ' trennen nur Tausender: vor dem ersten 1 bis 3 Ziffern ohne führende Null, danach Dreiergruppen bis
// zu den Dezimalen („1 500“, „12’345.5“, „1 500,25“). „1 5“, „12 34“ oder „0.5 5“ sind keine Zahl (vorher still 15,
// 1234, 0.55; Prüfrunde 19.12.). Ein Leerzeichen nach dem Vorzeichen („- 5“) stört nicht.
const GROUP_SEP = /[’'\s]/;
function groupsOk(text) {
  // mehrere Leerzeichen zwischen zwei Gruppen wie eines („1  500“, Gegenprüfung 22.12.)
  const s = String(text).trim().replace(/^[-+−–—]\s*/, '').replace(/\s+/g, ' ');
  if (!GROUP_SEP.test(s)) return true;
  const m = s.match(/^(\d+(?:[’'\s]\d+)*)(.*)$/);
  if (!m || GROUP_SEP.test(m[2])) return false;
  const [first, ...rest] = m[1].split(GROUP_SEP);
  return /^[1-9]\d{0,2}$/.test(first) && rest.every((g) => g.length === 3);
}

// Zahl ohne Einheit lesen (Trenner, Minuszeichen, Punkt und Komma wie oben); ungültig → NaN
function toNumber(text) {
  if (!groupsOk(text)) return NaN;
  let n = compact(text);
  if (n.includes(',') && n.includes('.')) {
    n = n.lastIndexOf(',') > n.lastIndexOf('.') ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '');
  } else {
    n = isEnglish() && THOUSANDS.test(n) ? n.replace(/,/g, '') : n.replace(',', '.');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(n)) return NaN;
  // ±Infinity: richtig geschrieben, aber zu gross für eine Zahl („1e400“); readNumber meldet das als 'big'
  return Number(n);
}

// Wie parseNumber, mit Grund: { value, issue, unit, converted }. issue: '' (gültig oder leer), 'number' (keine
// Zahl), 'big' (Zahl zu gross, z. B. „1e400“; Prüfrunde 12.12., R-A8) oder 'unit' (Einheit passt nicht zum Feld). converted: Länge umgerechnet (die App darf das kurz melden).
export function readNumber(text, expected) {
  const result = (value, issue = '', unit = '', converted = false) => ({ value, issue, unit, converted });
  if (text === null || text === undefined) return result(null);
  if (typeof text === 'number') return Number.isFinite(text) ? result(text) : result(NaN, 'number');
  const s = String(text).trim().replace(NAME, '');
  if (s === '') return result(null);
  const direct = toNumber(s);
  if (Number.isFinite(direct)) return result(direct);
  if (Math.abs(direct) === Infinity) return result(NaN, 'big');
  const match = s.match(WITH_UNIT);
  if (!match) return result(NaN, 'number');
  const unit = match[2].replace(/\.$/, '');
  let value = toNumber(match[1]);
  if (Math.abs(value) === Infinity) return result(NaN, 'big', unit);
  if (!Number.isFinite(value)) return result(NaN, 'number', unit);
  const wanted = (Array.isArray(expected) ? expected : expected ? [expected] : []).map(unitKey);
  const key = unitKey(unit);
  if (wanted.includes(key)) return result(value, '', unit);
  // Länge in einem Längenfeld: umrechnen
  const target = wanted.find((w) => LENGTH[w]);
  if (target && LENGTH[key]) {
    value = (value * LENGTH[key]) / LENGTH[target];
    return result(Math.round(value * 1e9) / 1e9, '', unit, true);
  }
  return result(NaN, 'unit', unit);
}

// Getippten Text so schreiben, dass ihn beide Sprachen gleich lesen, und zwar wie die, in der er getippt wurde
// (typedIn 'de' oder 'en'): „1,500 kN“ wird auf Deutsch „1.500 kN“, auf Englisch „1500 kN“. Alles andere (auch
// „1,500,000“ auf Deutsch, keine gültige Zahl) bleibt, wie es ist.
export function neutralNumber(text, typedIn) {
  const s = String(text ?? '').trim();
  const name = (s.match(NAME) || [''])[0];
  const rest = s.slice(name.length);
  const number = (rest.match(WITH_UNIT) || ['', rest])[1];
  if (!THOUSANDS.test(compact(number))) return text;
  if (typedIn === 'en') return name + rest.replace(/,/g, '');
  return rest.indexOf(',') === rest.lastIndexOf(',') ? name + rest.replace(',', '.') : text;
}

// Kurzer Grund zu einer ungültigen Eingabe (übersetzt): „Einheit passt nicht: erwartet kN“, „Zahl ohne Einheit
// eingeben“ (Feld ohne Einheit) oder „keine gültige Zahl“; gültig oder leer: ''
export function numberIssue(text, expected) {
  const read = readNumber(text, expected);
  if (!read.issue) return '';
  if (read.issue === 'big') return t('Zahl zu gross');
  if (read.issue === 'unit') {
    const first = Array.isArray(expected) ? expected[0] : expected;
    return first ? tr`Einheit passt nicht: erwartet ${first}` : t('Zahl ohne Einheit eingeben');
  }
  return t('keine gültige Zahl');
}

// Zahl mit Tausendertrennung durch ein schmales Leerzeichen (U+202F) und Minus „−“: „17 556“, „8 360“ – eine
// Schreibweise für Lösungsweg, Flächen und Bild (statt toLocaleString mit „17'556“, BS2-16)
export const THIN = ' ';
export function grouped(value, decimals = 0) {
  const text = fixed(value, decimals);
  if (text === '–') return text;
  const [int, dec] = text.replace('-', '').split('.');
  const body = int.replace(/\B(?=(\d{3})+(?!\d))/g, THIN);
  return `${text.startsWith('-') ? '−' : ''}${body}${dec ? `.${dec}` : ''}`;
}

// Fester Dezimalstellen-Text ohne „-0.00“, kaufmännisch gerundet: toFixed allein rundet
// 3.425 zu 3.42 (binäre Darstellung 3.42499…), hier wird es 3.43. Der Zuschlag dafür wächst mit dem Betrag, aber
// höchstens bis 0.001 der letzten Stelle: sonst kippte er bei sehr grossen Zahlen die letzte Stelle
// (6300000000.00 wurde 6300000000.01).
export function fixed(value, decimals = 2) {
  if (!Number.isFinite(value)) return '–';
  const factor = Math.pow(10, decimals);
  const scaled = Math.abs(value) * factor;
  const rounded = (Math.sign(value) * Math.round(scaled + Math.min(scaled * 1e-12, 1e-3))) / factor;
  const v = Math.abs(rounded) < 0.5 / factor ? 0 : rounded;
  return v.toFixed(decimals);
}

// Für Eingabefelder: kurze Darstellung ohne überflüssige Nullen.
export function plain(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return String(Math.round(value * 1e6) / 1e6);
}

// Text mit echtem Minuszeichen für Grafiken.
export function label(value, decimals = 2) {
  return fixed(value, decimals).replace('-', '−');
}

// Kurzform für Masse: 2.5 statt 2.50, aber höchstens drei Nachkommastellen.
export function measure(value) {
  if (!Number.isFinite(value)) return '–';
  let rounded = Math.round(value * 1000) / 1000;
  if (Math.abs(rounded) < 1e-9) rounded = 0;
  const twoDecimals = Math.abs(rounded - Math.round(rounded * 100) / 100) < 1e-9;
  return rounded.toFixed(twoDecimals ? 2 : 3).replace('-', '−');
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Bezeichnung wie „F1“ → TeX „F_{1}“, „A_z“ → „A_{z}“.
export function texName(name) {
  const text = String(name);
  const underscore = text.indexOf('_');
  if (underscore > 0) return `${texText(text.slice(0, underscore))}_{${texText(text.slice(underscore + 1))}}`;
  const match = text.match(/^([A-Za-z]+)(\d+)$/);
  if (match) return `${match[1]}_{${match[2]}}`;
  return texText(text);
}

function texText(text) {
  if (/^[A-Za-z]$/.test(text)) return text;
  return `\\text{${text.replace(/[\\{}$&#^_%~]/g, '')}}`;
}

// Name mit Index als HTML: „F_A“ → F<sub>A</sub>, „B_z“ → B<sub>z</sub>.
export function htmlName(name) {
  const text = String(name);
  const i = text.indexOf('_');
  // „F1“ wie im Lösungsweg (texName) mit tiefgestellter Nummer: F<sub>1</sub> (X-10)
  const numbered = text.match(/^([A-Za-z]+)(\d+)$/);
  if (i < 0 && numbered) return `${numbered[1]}<sub>${numbered[2]}</sub>`;
  if (i <= 0 || i === text.length - 1) return escapeHtml(text);
  return `${escapeHtml(text.slice(0, i))}<sub>${escapeHtml(text.slice(i + 1))}</sub>`;
}

// Länge mit mindestens `decimals` Stellen, aber ohne Informationsverlust: 3.425 bleibt 3.425, 3.25 bei einer
// Dezimale 3.25 (nicht 3.250), 6 wird 6.00 (höchstens drei Nachkommastellen, wie die Masse in der Skizze).
// Auch für Lastwerte im Lösungsweg (0.42 kN/m bleibt 0.42 bei einer Dezimale).
export function length(value, decimals = 2) {
  if (!Number.isFinite(value)) return '–';
  if (decimals >= 3) return fixed(value, decimals);
  for (let d = Math.max(0, decimals); d < 3; d++) {
    if (Math.abs(value - Math.round(value * Math.pow(10, d)) / Math.pow(10, d)) < 1e-9) return fixed(value, d);
  }
  return fixed(value, 3);
}

// Name für Beschriftungen in Skizzen mit Index-Strich: „F1“ → „F_1“ (Nummer tiefgestellt wie im Lösungsweg),
// „q2 (Teil 1)“ → „q_2 (Teil 1)“; „A_z“, Namen ohne Ziffer am Ende und Nummern über 3 Stellen bleiben (X-10, BS2-18)
export function indexName(name) {
  const text = String(name);
  return text.includes('_') ? text : text.replace(/^([A-Za-z]+)(\d{1,3})(?=\s|$)/, '$1_$2');
}

// Name, Index und Rest eines Texts mit Index: „A_z = 20.00 kN“ → ['A', 'z', ' = 20.00 kN'], sonst null. Ein Index ist
// höchstens 3 Zeichen lang und endet vor einem Leerzeichen oder „=“; länger („Schnee_Dach“) ist er Teil des Namens
// und bleibt normaler Text (BS2-18).
export function indexParts(content) {
  const match = String(content).match(/^([^\s_=]+)_([^\s_=]{1,3})(?=[\s=]|$)(.*)$/);
  return match ? [match[1], match[2], match[3]] : null;
}

// SVG-Text mit tiefgestelltem Index wie im Lösungsweg (X-10): „A_z = 20.00 kN“ → A mit z tiefgestellt, „M_max = …“.
// Ein Index pro Text (indexParts); size: Schriftgrösse des Texts in px. Mit dy statt baseline-shift, das nicht jeder
// Browser kann. Ohne Index: nur maskiert. ratio: Grösse des Index (Skizzen 0.84: bei 12 px noch 10 px, SC2-3).
export function svgIndexText(content, size, ratio = 0.78) {
  const parts = indexParts(content);
  if (!parts) return escapeHtml(content);
  const shift = Math.round(size * 0.28 * 10) / 10;
  return `${escapeHtml(parts[0])}<tspan dy="${shift}" font-size="${Math.round(size * ratio * 10) / 10}">${escapeHtml(parts[1])}</tspan>`
    + `<tspan dy="${-shift}">${escapeHtml(parts[2])}</tspan>`;
}
