// Eingabehilfen von Eisenlister Web (ohne DOM, in Node testbar):
//   evalExpr       Stückzahl als Rechnung: «2×14+3», «4*12», «(3+2)x8», Dezimalkomma erlaubt
//   barsFromSpacing Stückzahl aus Verteillänge und Abstand (e): ⌈L / e⌉ Abstände, mit Randstab +1, mal Felder
//   parseFormText  Masse als Text wie in BenderPro: «45-15-54-50» (cm), Winkel nach «/»: «45/90-15/-90-50»
//   applyFormText  Text auf eine Form anwenden: fehlende Winkel und Biegerollen bleiben von der bisherigen Form,
//                  passt das Ergebnis noch zur Vorlage, bleibt sie; sonst die Palettenform, die genau passt (sonst frei)
import { TEMPLATES, templateById, matchTemplate } from './shapes.js';
import { DIAMETERS, rollText, rollLabel, sanitizeRoll } from './rebar-core.js';
import { LIMITS } from './model.js';

// ---------- Rechnung ----------
// kleiner Parser für + − × ÷ und Klammern (kein eval); null = leer, NaN = ungültig
export function evalExpr(text) {
  const src = String(text ?? '').trim();
  if (!src) return null;
  if (/\d\s+[\d.,]/.test(src)) return NaN; // «2 3» ist keine Zahl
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
const DS_WORD = /^(?:[ØøΦφ∅⌀]|d)\s*(\d{1,4}(?:[.,]\d)?)$/i;
const STK_WORD = /^(?:stk|stück)\.?$/i;
const MULTI_LEG = /\d[-/]/; // Massangabe mit mehreren Schenkeln oder Winkel
const stkValue = (w) => {
  const m = /^(.+?)\s*(?:x|×|stk\.?)?$/i.exec(w);
  const v = m && /^[\d+×xX*()]+$/.test(m[1]) && !/^\d+-/.test(w) ? evalExpr(m[1]) : NaN;
  return Number.isFinite(v) && v > 0 && Number.isInteger(v) ? v : null;
};
export function parseQuickLine(text, defaults = {}) {
  const src = String(text ?? '').trim()
    .replace(/[ØøΦφ∅⌀]\s+(?=\d)/g, 'Ø') // «Ø 12» → «Ø12»
    .replace(/(^|\s)d\s+(?=\d)/gi, '$1d') // «d 12» → «d12»
    .replace(/(\d)\s*([-/])\s*(?=-?\d)/g, '$1$2') // «45 - 15 - 54» → «45-15-54»
    .replace(/(\d)\s*([×*+])\s*(?=\d)/g, '$1$2'); // «2 × 14» → «2×14»
  if (!src) return { error: 'Leere Zeile.' };
  const words = src.split(/\s+/);
  const out = { stk: null, ds: null, rolle: null, formText: null, bemerkung: [] };
  words.forEach((w, i) => {
    if (out.formText !== null) { out.bemerkung.push(w); return; }
    if (STK_WORD.test(w)) return; // «4 Stk Ø12 …»
    const next = words[i + 1];
    const nextIsForm = next !== undefined && Boolean(parseFormText(next));
    const laterForm = words.slice(i + 1).some((x) => parseFormText(x)) || (next !== undefined && (DS_WORD.test(next) || ROLL_WORD.test(next) || STK_WORD.test(next))) || /[x×*+(]|stk/i.test(w);
    if (out.stk === null && ((i === 0 && laterForm) || nextIsForm) && /^[\d+×xX*()]+(?:x|×|stk\.?)?$/i.test(w)) {
      const v = stkValue(w);
      if (v === null || v > LIMITS.stk) { out.error = `Stk. «${w}» ungültig – eine ganze Zahl von 1 bis ${LIMITS.stk}.`; return; }
      out.stk = v;
      return;
    }
    if (ROLL_WORD.test(w)) { out.rolle = w.toLowerCase(); return; }
    const d = DS_WORD.exec(w);
    if (d) {
      const v = Number(d[1].replace(',', '.'));
      if (out.ds === null && DIAMETERS.includes(v)) { out.ds = v; return; }
      if (out.ds !== null && out.rolle === null && sanitizeRoll(v, null) !== null) { out.rolle = Math.round(v); return; } // «⌀120» = eigene Biegerolle
      out.error = `Ø ${d[1]} gibt es nicht – üblich sind ${DIAMETERS.join(', ')} mm.`;
      return;
    }
    // «4 12 45-15-54»: blosse Zahl vor den Massen = Ø, wenn sie einer der üblichen Durchmesser ist
    if (out.ds === null && out.stk !== null && nextIsForm && /^\d{1,2}$/.test(w) && DIAMETERS.includes(Number(w))) { out.ds = Number(w); return; }
    if (parseFormText(w)) { out.formText = w; return; }
    out.bemerkung.push(w);
  });
  if (out.error) return { error: out.error };
  if (out.formText === null) return { error: 'Masse fehlen – z. B. «4 Ø12 45-15-54-50 untere Lage».' };
  if (parseFormText(out.formText).some((p) => p.L > LIMITS.laenge)) return { error: `Ein Schenkel ist länger als ${LIMITS.laenge / 1000} m.` };
  const second = out.bemerkung[0];
  // «2,5 Ø12 300»: die Kommazahl wurde als Mass gelesen, Ø und Masse landeten in der Bemerkung
  if (second && out.ds === null && DS_WORD.test(second)) return { error: `«${out.formText}» vor «${second}»: Stk. als ganze Zahl zuerst, dann Ø und Masse (z. B. «4 Ø12 300»).` };
  if (second && MULTI_LEG.test(second) && parseFormText(second)) return { error: `Zwei Massangaben («${out.formText}» und «${second}») – Ø als «Ø12» schreiben, Stk. zuerst.` };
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
  const rows = (positions || []).map((p) => [p.pos, p.stk, p.ds, formTextFull(p.form && p.form.schenkel), rollText(p) || rollLabel(p.rolle), p.bemerkung].map(clean).join('\t'));
  return [TSV_HEAD.join('\t'), ...rows].join('\r\n');
}

// Tabellen-Text in Zeilen und Zellen wie Excel und CSV: Trenner Tabulator (sonst Semikolon, gezählt ausserhalb von
// Anführungszeichen), Zellen in «"…"» mit «""» und Zeilenumbrüchen; jede Zeile behält ihre Zeilennummer
export function parseTable(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  let tabsN = 0;
  let semis = 0;
  for (let i = 0, q = false; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') q = !q;
    else if (!q && ch === '\t') tabsN++;
    else if (!q && ch === ';') semis++;
  }
  const sep = tabsN > 0 || semis === 0 ? '\t' : ';';
  const rows = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let start = true; // am Anfang einer Zelle
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    cells.push(cell);
    rows.push({ line: rowLine, cells: cells.map((c) => c.trim()) });
    cells = [];
    cell = '';
    start = true;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false;
      else {
        if (ch === '\n' || (ch === '\r' && src[i + 1] !== '\n')) line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && start) { quoted = true; start = false; continue; }
    if (ch === sep) { cells.push(cell); cell = ''; start = true; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
      continue;
    }
    cell += ch;
    start = false;
  }
  if (cell || cells.length) endRow();
  return { sep, rows: rows.filter((r) => r.cells.some(Boolean)) };
}

// Spalten nach dem Kopf (Reihenfolge egal); «Ø↵mm» aus Excel, ⌀ und ∅ gehen auch
const HEADS = {
  stk: /^(stk|stück|stueck|anz|menge)/,
  ds: /^([øØ⌀∅φ]|durchm|ds\b|d\s*mm\b|d$|dm\b)/,
  form: /^(biege)?(form|mass|maß)|^abmess|^schenkel/, // Wortanfang: «Information» ist keine Form-Spalte
  rolle: /rolle|dorn/,
  bem: /^(bem|notiz|hinweis)/,
};
const headName = (c) => String(c).toLowerCase().replace(/["\s]+/g, ' ').replace(/[.:]/g, '').trim();
function headColumns(cells) {
  const names = cells.map(headName);
  const cols = {};
  for (const [key, re] of Object.entries(HEADS)) {
    const i = names.findIndex((n, k) => re.test(n) && !Object.values(cols).includes(k));
    if (i >= 0) cols[key] = i;
  }
  return cols;
}

// Zelle Biegerolle: «d3», «⌀120» bzw. «d3; B2 d1; B4 ⌀120» (wie rollText) → { base, perBend: [[k, rolle]] }; null = unlesbar
function parseRollCell(text) {
  const parts = String(text ?? '').split(';').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const one = (t) => {
    const s = t.replace(/\s+/g, '');
    if (/^d[123]$/.test(s)) return s;
    const m = /^[⌀øØ∅]?(\d+)(mm)?$/.exec(s);
    const r = m ? sanitizeRoll(Number(m[1]), null) : null;
    return r === null ? undefined : r;
  };
  if (!parts.length) return { base: 'd3', perBend: [] };
  const base = one(parts[0]);
  if (base === undefined) return null;
  const perBend = [];
  for (const p of parts.slice(1)) {
    const m = /^b\s*(\d+)\s+(.+)$/.exec(p);
    const r = m ? one(m[2]) : undefined;
    if (r === undefined) return null;
    perBend.push([Number(m[1]), r]);
  }
  return { base, perBend };
}

// Tabelle (Tabulator oder Semikolon) → { positions, errors, warnings }. Mit Kopfzeile zählen die Spalten nach Namen
// (Stk., Ø, Form, Rolle, Bemerkung); Zeilen davor (Titel) fallen weg. Ohne Kopfzeile gilt die Reihenfolge von
// positionsToTsv. Unlesbare Zeilen kommen nicht in die Liste, sondern in errors – nie ein stiller Standardwert.
export function tsvToPositions(text) {
  const { rows } = parseTable(text);
  if (!rows.length) return { positions: [], errors: ['Leer.'], warnings: [] };
  let cols = null;
  let body = rows;
  // eine Zeile mit blossen Zahlen oder Massen («4», «45-15-54») ist eine Datenzeile, kein Kopf (auch wenn «Ø12» darin steht)
  const dataLike = (cells) => cells.some((c) => /^\s*\d+(?:[.,]\d+)?\s*$/.test(c) || (MULTI_LEG.test(c) && Boolean(parseFormText(c.trim()))));
  for (let k = 0; k < Math.min(rows.length, 4); k++) {
    if (dataLike(rows[k].cells)) break;
    const c = headColumns(rows[k].cells);
    if (c.form !== undefined && (c.stk !== undefined || c.ds !== undefined)) { cols = c; body = rows.slice(k + 1); break; }
  }
  if (cols && (cols.stk === undefined || cols.ds === undefined)) {
    const missing = [cols.stk === undefined ? '«Stk.»' : '', cols.ds === undefined ? '«Ø»' : ''].filter(Boolean).join(' und ');
    return { positions: [], errors: [`Spalte ${missing} in der Kopfzeile nicht gefunden`], warnings: [] };
  }
  if (!cols) {
    // ohne Kopf: Pos., Stk., Ø, Form … wie positionsToTsv – oder ohne Pos.-Spalte (Stk., Ø, Form …). Welche Anordnung
    // gilt, sagen die Zeilen selbst: wo Stk., Ø und Form lesbar sind (auch wenn oben nur gerade Stäbe stehen).
    // Gleichstand: wie positionsToTsv.
    const withPos = { stk: 1, ds: 2, form: 3, rolle: 4, bem: 5 };
    const noPos = { stk: 0, ds: 1, form: 2, rolle: 3, bem: 4 };
    const fits = (c, l) => {
      const dm = /^[øØ⌀∅φΦd]?\s*(\d+)\s*(?:mm)?$/i.exec(c[l.ds] || '');
      const formTxt = (c[l.form] || '').trim();
      return (dm && DIAMETERS.includes(Number(dm[1])) ? 1 : 0) + (/^\d+$/.test(c[l.stk] || '') ? 1 : 0)
        + (formTxt && parseFormText(formTxt) ? 1 : 0) + (MULTI_LEG.test(formTxt) ? 1 : 0);
    };
    const score = (l) => body.slice(0, 30).reduce((sum, r) => sum + fits(r.cells, l), 0);
    cols = score(noPos) > score(withPos) ? noPos : withPos;
  }
  const positions = [];
  const errors = [];
  const warnings = [];
  for (const { line, cells } of body) {
    const get = (key) => (cols[key] !== undefined ? cells[cols[key]] ?? '' : '');
    const formTxt = get('form');
    const parsed = parseFormText(formTxt);
    const form = parsed && applyFormText({ vorlage: null, params: null, schenkel: [] }, formTxt);
    if (!form) { errors.push(`Zeile ${line}: Form «${formTxt || '–'}» nicht lesbar`); continue; }
    const stk = evalExpr(get('stk'));
    if (parsed.some((p) => p.L > LIMITS.laenge)) { errors.push(`Zeile ${line}: Schenkel über ${LIMITS.laenge / 1000} m`); continue; }
    if (!(Number.isFinite(stk) && stk >= 0 && stk <= LIMITS.stk)) { errors.push(`Zeile ${line}: Stk. «${get('stk') || '–'}» nicht lesbar`); continue; }
    if (!Number.isInteger(stk)) { errors.push(`Zeile ${line}: Stk. «${get('stk')}» ist keine ganze Zahl`); continue; }
    const dm = /^[øØ⌀∅φΦd]?\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?$/i.exec(get('ds'));
    const ds = dm ? Number(dm[1].replace(',', '.')) : NaN;
    if (!(ds >= 4 && ds <= 60)) { errors.push(`Zeile ${line}: Ø «${get('ds') || '–'}» nicht lesbar`); continue; }
    let roll = parseRollCell(cols.rolle !== undefined ? get('rolle') : '');
    if (!roll) { warnings.push(`Zeile ${line}: Biegerolle «${get('rolle')}» unbekannt, d3 gesetzt`); roll = { base: 'd3', perBend: [] }; }
    const bends = form.schenkel.map((s, i) => i).filter((i) => i < form.schenkel.length - 1 && Math.abs(form.schenkel[i].A) >= 0.5);
    for (const [k, r] of roll.perBend) if (bends[k - 1] !== undefined && String(r) !== String(roll.base)) form.schenkel[bends[k - 1]].R = r;
    if (parsed.length > 2 && parsed.slice(0, -1).every((p) => p.A === null)) warnings.push(`Zeile ${line}: «${formTxt}» ohne Winkel – alle Biegungen mit 90° angenommen`);
    positions.push({ stk: Math.round(stk), ds, rolle: roll.base, form, bemerkung: get('bem') });
  }
  return { positions, errors, warnings };
}
