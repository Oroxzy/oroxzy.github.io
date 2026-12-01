// Eingabehilfen von Eisenlister Web (ohne DOM, in Node testbar):
//   evalExpr       Stückzahl als Rechnung: «2×14+3», «4*12», «(3+2)x8», Dezimalkomma erlaubt
//   barsFromSpacing Stückzahl aus Verteillänge und Abstand (e): ⌈L / e⌉ Abstände, mit Randstab +1, mal Felder
//   parseFormText  Masse als Text wie in BenderPro: «45-15-54-50» (cm), Winkel nach «/»: «45/90-15/-90-50»
//   applyFormText  Text auf eine Form anwenden: fehlende Winkel und Biegerollen bleiben von der bisherigen Form,
//                  passt das Ergebnis noch zur Vorlage, bleibt sie; sonst die Palettenform, die genau passt (sonst frei)
import { TEMPLATES, templateById, matchTemplate } from './shapes.js';

// ---------- Rechnung ----------
// kleiner Parser für + − × ÷ und Klammern (kein eval); null = leer, NaN = ungültig
export function evalExpr(text) {
  const src = String(text ?? '').trim();
  if (!src) return null;
  const s = src.replace(/[×xX·*]/g, '*').replace(/[÷:]/g, '/').replace(/−/g, '-').replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, '');
  if (!/^[\d.+\-*/()]+$/.test(s)) return NaN;
  let i = 0;
  const peek = () => s[i];
  const number = () => {
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (!m) throw new Error('Zahl erwartet');
    i += m[0].length;
    return Number(m[0]);
  };
  const factor = () => {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    if (peek() === '(') {
      i++;
      const v = sum();
      if (peek() !== ')') throw new Error(') fehlt');
      i++;
      return v;
    }
    return number();
  };
  const product = () => {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = s[i++];
      const w = factor();
      v = op === '*' ? v * w : v / w;
    }
    return v;
  };
  function sum() {
    let v = product();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++];
      const w = product();
      v = op === '+' ? v + w : v - w;
    }
    return v;
  }
  try {
    const v = sum();
    return i === s.length && Number.isFinite(v) ? v : NaN;
  } catch {
    return NaN;
  }
}

// Ist der Text eine Rechnung (nicht bloss eine Zahl)?
export const isExpression = (text) => /[+\-×xX·*÷/:()]/.test(String(text ?? '').trim().replace(/^[+-]/, ''));

// ---------- Verteilung ----------
// lengthMm = Verteillänge, spacingMm = Abstand e; ends = Stab an beiden Rändern (+1); times = Felder bzw. Lagen
export function barsFromSpacing(lengthMm, spacingMm, { ends = true, times = 1 } = {}) {
  const L = Number(lengthMm);
  const e = Number(spacingMm);
  const n = Math.max(1, Math.round(Number(times) || 1));
  if (!(L > 0) || !(e > 0)) return null;
  const gaps = Math.ceil(L / e - 1e-9);
  const each = Math.max(1, gaps + (ends ? 1 : 0));
  return { gaps, each, total: each * n, real: L / gaps }; // real = tatsächlicher Abstand
}

// ---------- Masse als Text ----------
const NUM = '\\d+(?:[.,]\\d+)?';
const TOKEN = new RegExp(`^(${NUM})(?:/(-?${NUM}))?$`);

// «45-15-54-50» bzw. mit Winkeln «45/90-15/-90-50» → [{ L (mm), A (Grad oder null) }]; null = ungültig
export function parseFormText(text) {
  const src = String(text ?? '').trim().replace(/−/g, '-');
  if (!src) return null;
  // Trenner: «-» zwischen zwei Zahlen (nicht das Minus eines Winkels nach «/»), Leerzeichen oder Semikolon
  const tokens = src.split(/(?<=\d)\s*-\s*(?=\d)|[\s;]+/).filter(Boolean);
  const legs = [];
  for (const t of tokens) {
    const m = TOKEN.exec(t);
    if (!m) return null;
    const L = Math.round(Number(m[1].replace(',', '.')) * 10);
    const A = m[2] === undefined ? null : Number(m[2].replace(',', '.'));
    if (!(L > 0) || (A !== null && !(Math.abs(A) <= 180))) return null;
    legs.push({ L, A });
  }
  return legs.length ? legs : null;
}

// Text als Form: Längen aus dem Text; Winkel aus dem Text, sonst vom bisherigen Schenkel, sonst 90°; am letzten
// Schenkel 0. Biegerollen (R) bleiben je Schenkel. Vorlage bleibt, wenn die Form noch dazu passt.
export function applyFormText(form, text) {
  const parsed = parseFormText(text);
  if (!parsed) return null;
  const old = Array.isArray(form && form.schenkel) ? form.schenkel : [];
  const schenkel = parsed.map((p, i) => {
    const last = i === parsed.length - 1;
    const prev = old[i];
    const A = last ? 0 : (p.A !== null ? p.A : (prev && i < old.length - 1 && Number(prev.A) ? Number(prev.A) : 90));
    const leg = { L: p.L, A };
    if (!last && prev && prev.R !== undefined && prev.R !== null) leg.R = prev.R;
    return leg;
  });
  const current = templateById(form && form.vorlage);
  for (const tpl of current ? [current, ...TEMPLATES.filter((t) => t !== current)] : TEMPLATES) {
    const params = matchTemplate(tpl, schenkel);
    if (params) return { vorlage: tpl.id, params, schenkel };
  }
  return { vorlage: null, params: null, schenkel };
}
