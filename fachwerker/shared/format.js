// Zahlen lesen und formatieren.

// Liest eine Benutzereingabe: Komma oder Punkt als Dezimaltrennzeichen, ' als Tausendertrenner.
// Leere Eingabe → null, ungültige Eingabe → NaN.
export function parseNumber(text) {
  if (text === null || text === undefined) return null;
  if (typeof text === 'number') return Number.isFinite(text) ? text : NaN;
  const t = String(text).trim().replace(/[’'\s]/g, '').replace(',', '.').replace('−', '-');
  if (t === '') return null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;
  const value = Number(t);
  return Number.isFinite(value) ? value : NaN;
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
