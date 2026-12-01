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

// ---------- Form als Text mit Winkeln (zum Kopieren) ----------
const cmTxt = (mm) => {
  const v = Math.round(Number(mm) || 0) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};
const angTxt = (a) => {
  const v = Math.round(Number(a) * 10) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};
// «45/90-15/-90-50»: jede Biegung mit Winkel, damit die Form beim Einfügen genau gleich wird
export function formTextFull(schenkel) {
  const legs = (Array.isArray(schenkel) ? schenkel : []).filter((s) => Number(s && s.L) > 0);
  return legs.map((s, i) => `${cmTxt(s.L)}${i < legs.length - 1 ? `/${angTxt(s.A)}` : ''}`).join('-');
}

// ---------- Schnelleingabe ----------
// «4 Ø12 45-15-54-50 untere Lage» → Position. Erkannt werden: Stückzahl (erstes Wort, auch «4x», «2×14»),
// Ø («Ø12», «d12», «D12», «Ø 12»), Biegerolle («d1», «d2», «d3»), Masse in cm («45-15-54-50», Winkel nach «/», eine
// Zahl = gerader Stab); was nach den Massen steht, ist die Bemerkung. Fehlt Stk., Ø oder Rolle, gilt defaults.
// Ergebnis { position } oder { error }.
const ROLL_WORD = /^d[123]$/i;
const DS_WORD = /^(?:[ØøΦφ∅]|d)\s*(\d{1,2}(?:[.,]\d)?)$/i;
export function parseQuickLine(text, defaults = {}) {
  const src = String(text ?? '').trim().replace(/[ØøΦφ∅]\s+(?=\d)/g, 'Ø');
  if (!src) return { error: 'Leere Zeile.' };
  const words = src.split(/\s+/);
  const out = { stk: null, ds: null, rolle: null, formText: null, bemerkung: [] };
  words.forEach((w, i) => {
    if (out.formText !== null) { out.bemerkung.push(w); return; }
    if (i === 0) {
      const m = /^(.+?)\s*(?:x|×|stk\.?)?$/i.exec(w);
      const v = m && /^[\d+×xX*()]+$/.test(m[1]) && !/^\d+-/.test(w) ? evalExpr(m[1]) : NaN;
      if (Number.isFinite(v) && v > 0 && Number.isInteger(v) && (/[x×*+(]|stk/i.test(w) || words.length > 1)) { out.stk = v; return; }
    }
    if (ROLL_WORD.test(w)) { out.rolle = w.toLowerCase(); return; }
    const d = DS_WORD.exec(w);
    if (d) {
      const ds = Number(d[1].replace(',', '.'));
      if (ds >= 4 && ds <= 60) { out.ds = ds; return; }
    }
    if (parseFormText(w)) { out.formText = w; return; }
    out.bemerkung.push(w);
  });
  if (out.formText === null) return { error: 'Masse fehlen – z. B. «4 Ø12 45-15-54-50 untere Lage».' };
  const form = applyFormText({ vorlage: null, params: null, schenkel: [] }, out.formText);
  return {
    position: {
      stk: out.stk ?? defaults.stk ?? 1,
      ds: out.ds ?? defaults.ds ?? 10,
      rolle: out.rolle ?? defaults.rolle ?? 'd3',
      form,
      bemerkung: out.bemerkung.join(' '),
    },
  };
}

// ---------- Positionen als Tabelle (Kopieren / Einfügen, auch mit Excel) ----------
// Tabulator-getrennt mit Kopfzeile: Pos. | Stk. | Ø | Form (cm, Winkel nach /) | Rolle | Bemerkung
export const TSV_HEAD = ['Pos.', 'Stk.', 'Ø', 'Form (cm, Winkel nach /)', 'Rolle', 'Bemerkung'];
const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
export function positionsToTsv(positions) {
  const rows = (positions || []).map((p) => [p.pos, p.stk, p.ds, formTextFull(p.form && p.form.schenkel), typeof p.rolle === 'number' ? `⌀${p.rolle}` : (p.rolle || 'd3'), p.bemerkung].map(clean).join('\t'));
  return [TSV_HEAD.join('\t'), ...rows].join('\r\n');
}

// Tabelle (Tabulator oder Semikolon) → { positions, errors }. Mit Kopfzeile zählen die Spalten nach Namen (Stk, Ø,
// Form, Rolle, Bemerkung; Reihenfolge egal), ohne Kopfzeile in der Reihenfolge von positionsToTsv.
export function tsvToPositions(text) {
  const lines = String(text ?? '').split(/\r\n|\n|\r/).filter((l) => l.trim());
  if (!lines.length) return { positions: [], errors: ['Leer.'] };
  const sep = lines[0].includes('\t') ? '\t' : ';';
  const cells = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
  const head = cells[0].map((c) => c.toLowerCase());
  const hasHead = head.some((c) => /stk|form|bemerk|ø|durchm/.test(c));
  const col = (re, fallback) => {
    const i = hasHead ? head.findIndex((c) => re.test(c)) : -1;
    return hasHead ? i : fallback;
  };
  const iStk = col(/stk|anzahl/, 1);
  const iDs = col(/^ø|durchm|^d\b|ø\s*mm/, 2);
  const iForm = col(/form|masse/, 3);
  const iRolle = col(/rolle/, 4);
  const iBem = col(/bemerk/, 5);
  const positions = [];
  const errors = [];
  for (const [n, row] of (hasHead ? cells.slice(1) : cells).entries()) {
    const line = n + (hasHead ? 2 : 1);
    const formTxt = iForm >= 0 ? row[iForm] : '';
    const form = formTxt ? applyFormText({ vorlage: null, params: null, schenkel: [] }, formTxt) : null;
    if (!form) { errors.push(`Zeile ${line}: Form «${formTxt || '–'}» nicht lesbar`); continue; }
    const stk = iStk >= 0 ? evalExpr(row[iStk]) : 1;
    const ds = iDs >= 0 ? Number(String(row[iDs]).replace(/[^\d.,]/g, '').replace(',', '.')) : 10;
    let rolle = iRolle >= 0 ? String(row[iRolle] || '').trim().toLowerCase() : 'd3';
    if (/^⌀?\s*\d+$/.test(rolle)) rolle = Number(rolle.replace(/\D/g, ''));
    else if (!/^d[123]$/.test(rolle)) rolle = 'd3';
    positions.push({
      stk: Number.isFinite(stk) && stk >= 0 ? Math.round(stk) : 1,
      ds: ds > 0 ? ds : 10,
      rolle,
      form,
      bemerkung: iBem >= 0 ? row[iBem] || '' : '',
    });
  }
  return { positions, errors };
}
