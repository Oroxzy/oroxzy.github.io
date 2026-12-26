// Eingabehilfen von Eisenlister Web (ohne DOM, in Node testbar):
//   evalExpr       Stückzahl als Rechnung: «2×14+3», «4*12», «(3+2)x8», Dezimalkomma erlaubt
//   stkCheck       Stk.-Feld prüfen: ganze Zahl, sonst Meldung mit Wert und Grund (nie still gerundet)
//   barsFromSpacing Stückzahl aus Verteillänge und Abstand (e): ⌈L / e⌉ Abstände, mit Randstab +1, mal Felder
//   spacingFromFields Felder des Dialogs «Verteilung» prüfen und rechnen
//   legLengthCheck, accessoryHeight  Schenkellänge (freie Form) und Zubehör-Höhe prüfen, nie still 0
//   angleCheck     Winkel eines Felds (Vorlage, Schenkeltabelle) prüfen: über 180° rot mit Meldung, nie still gekappt
//   parseFormText  Masse als Text wie in BenderPro: «45-15-54-50» (cm), Winkel nach «/»: «45/90-15/-90-50»
//   applyFormText  Text auf eine Form anwenden: fehlende Winkel und Biegerollen bleiben von der bisherigen Form,
//                  passt das Ergebnis noch zur Vorlage, bleibt sie; sonst die Palettenform, die genau passt (sonst frei)
import { TEMPLATES, templateById, matchTemplate } from './shapes.js';
import { DIAMETERS, rollText, rollLabel, sanitizeRoll } from './rebar-core.js';
import { LIMITS } from './model.js';
import { parseNumber } from '../shared/format.js';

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

// Eingabe für eine Meldung: getrimmt, mit echtem Minus
const shown = (text) => String(text ?? '').trim().replace(/-/g, '−');
// ganze Zahl trotz Rundungsrest einer Rechnung (0.1×30 = 3.0000000000000004)
const whole = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : null);
const num3 = (v) => String(Math.round(v * 1000) / 1000);

// ---------- Stückzahl prüfen ----------
// Text eines Stk.-Felds (auch als Rechnung) → { value, error }: value = ganze Zahl von 0 bis max, null = leer;
// error = Meldung mit Feld, Wert und Grund – dann gilt kein Wert (nie still gerundet oder gekappt, wie der
// Tabellen-Import: «Stk. «2,5» ist keine ganze Zahl»)
export function stkCheck(text, { label = 'Stk.', max = LIMITS.stk } = {}) {
  const v = evalExpr(text);
  if (v === null) return { value: null, error: '' };
  const t = shown(text);
  if (Number.isNaN(v)) return { value: null, error: `${label} «${t}» ist keine gültige Zahl – eine ganze Zahl oder eine Rechnung eingeben (z. B. 2×14).` };
  if (v < 0) return { value: null, error: `${label} «${t}» ist negativ – eine ganze Zahl ab 0 eingeben.` };
  const w = whole(v);
  if (w === null) return { value: null, error: `${label} «${t}» ist keine ganze Zahl${isExpression(text) ? ` (= ${num3(v)})` : ''} – ganze Stückzahl eingeben.` };
  if (w > max) return { value: null, error: `${label} «${t}» ist mehr als die Höchstzahl ${max} – Stückzahl prüfen.` };
  return { value: w, error: '' };
}

// Ungültige Eingaben der übrigen Felder des Entwurfs (draft.roh: Feld → { t: Text, b: überdeckter Wert }): nach dem
// Neuzeichnen (Rolle, Kachel, Rückgängig) und Neuladen steht die Eingabe wieder rot mit Meldung im Feld, statt still eines
// Zwischenstands («2500» → 250) oder eines gekappten Werts, den «Hinzufügen» sonst nähme (Gesamtprüfung 26.12.2026, E-2).
// Ändert sich der überdeckte Wert auf anderem Weg (Ziehen in der Skizze, andere Kachel, Schenkel gelöscht), gilt der
// Rohtext nicht mehr. Schlüssel: pos, rolleMm, param:<A…>, leg:<i>, ang:<i>
function rohBasis(d, key) {
  if (key === 'pos') return d.pos ?? null;
  if (key === 'rolleMm') return d.rolle ?? null;
  const [art, k] = key.split(':');
  const form = d.form || {};
  if (art === 'param') return [form.vorlage || null, form.params ? form.params[k] ?? null : null];
  const s = Array.isArray(form.schenkel) ? form.schenkel[Number(k)] : undefined;
  if (!s) return '–';
  return [form.schenkel.length, art === 'leg' ? s.L : s.A];
}
export function rohText(d, key) {
  const e = d && d.roh && d.roh[key];
  return e && typeof e.t === 'string' && e.b === JSON.stringify(rohBasis(d, key)) ? e.t : null;
}
export function rohSetzen(d, key, text) {
  d.roh = { ...(d.roh && typeof d.roh === 'object' ? d.roh : {}), [key]: { t: String(text ?? '').slice(0, 40), b: JSON.stringify(rohBasis(d, key)) } };
}
export function rohWeg(d, key) {
  if (!d.roh || !(key in d.roh)) return;
  const r = { ...d.roh };
  delete r[key];
  if (Object.keys(r).length) d.roh = r;
  else delete d.roh;
}
// Felder mit gültigem Rohtext, in fester Reihenfolge
export const rohAktiv = (d) => Object.keys((d && d.roh && typeof d.roh === 'object' && d.roh) || {}).sort().filter((k) => rohText(d, k) !== null);

// Stk.-Feld des Entwurfs: eine ungültige Eingabe (draft.stkText) bleibt mit ihrer Meldung stehen, auch nach dem
// Neuladen – sonst zeigte das Feld still den letzten gültigen Wert, und «Hinzufügen» nähme ihn
export function stkFieldText(draft) {
  const d = draft || {};
  if (typeof d.stkText === 'string') {
    const c = stkCheck(d.stkText);
    if (c.error) return { text: d.stkText, error: c.error };
  }
  return { text: d.stk === null || d.stk === undefined ? '' : String(d.stk), error: '' };
}

// Schenkellänge in cm aus der Schenkeltabelle (freie Form) → { mm, error }: −5, 0 oder 0.000001 sind nicht still 0 mm
// (die Meldung hiesse sonst nur «Länge fehlt»), sondern rot mit Wert und Grund. n = Nummer des Schenkels.
export function legLengthCheck(text, n) {
  const v = parseNumber(text);
  const t = shown(text);
  if (v === null) return { mm: null, error: `Schenkel ${n}: Länge fehlt – Länge in cm eingeben oder den Schenkel löschen.` };
  if (Number.isNaN(v)) return { mm: null, error: `Schenkel ${n}: «${t}» ist keine gültige Länge – Länge in cm eingeben.` };
  const mm = Math.round(v * 10);
  if (mm < 1) return { mm: null, error: `Schenkel ${n}: Länge «${t}» cm ist nicht grösser als 0 – mindestens 0.1 cm eingeben oder den Schenkel löschen.` };
  if (mm > LIMITS.laenge) return { mm: null, error: `Schenkel ${n}: Länge «${t}» cm ist länger als ${LIMITS.laenge / 10} cm.` };
  return { mm, error: '' };
}

// Zubehör: Höhe in cm → { mm, error }; leer = keine Höhe (0); «12a», −5 und über 500 cm sind nicht still 0 bzw. 500 cm
export function accessoryHeight(text) {
  const v = parseNumber(text);
  if (v === null) return { mm: 0, error: '' };
  const t = shown(text);
  if (Number.isNaN(v)) return { mm: null, error: `Zubehör Höhe «${t}» cm ist keine gültige Zahl – Höhe in cm eingeben oder leer lassen.` };
  if (v < 0) return { mm: null, error: `Zubehör Höhe «${t}» cm ist negativ – Höhe in cm eingeben oder leer lassen.` };
  const mm = Math.round(v * 10);
  if (mm > 5000) return { mm: null, error: `Zubehör Höhe «${t}» cm ist höher als 500 cm – Höhe prüfen.` };
  return { mm, error: '' };
}

// Winkel in Grad aus einem Feld (Vorlage «Winkel α», Schenkeltabelle «Winkel danach») → { value, error }: 200 oder −200
// sind nicht still ±180, sondern rot mit Feld, Wert und Grund (wie das Biegefeld und die Eingabe in der Skizze).
// min/max: engere Grenzen einer Vorlage (falls eine sie angibt), ebenso gemeldet statt gekappt. label = Feldname.
export function angleCheck(text, { label = 'Winkel', min = -180, max = 180 } = {}) {
  const v = parseNumber(text);
  const t = shown(text);
  const how = 'Winkel in Grad eingeben (höchstens 180°, die Gegenrichtung mit −)';
  if (v === null) return { value: null, error: `${label} fehlt – ${how}.` };
  if (Number.isNaN(v)) return { value: null, error: `${label} «${t}» ist keine gültige Zahl – ${how}.` };
  if (Math.abs(v) > 180) return { value: null, error: `${label} «${t}°» ist mehr als 180° – höchstens 180° eingeben, die Gegenrichtung mit −.` };
  if (v < min || v > max) return { value: null, error: `${label} «${t}°» liegt ausserhalb von ${shown(String(min))} bis ${shown(String(max))}° – einen Winkel in diesem Bereich eingeben.` };
  return { value: v, error: '' };
}

// ---------- Verteilung ----------
// lengthMm = Verteillänge, spacingMm = Abstand e; ends = Stab an beiden Rändern (+1); times = Felder bzw. Lagen
// (ganze Zahl ab 1, sonst kein Ergebnis)
export function barsFromSpacing(lengthMm, spacingMm, { ends = true, times = 1 } = {}) {
  const L = Number(lengthMm);
  const e = Number(spacingMm);
  const n = Number(times);
  if (!(L > 0) || !(e > 0) || !Number.isInteger(n) || n < 1) return null;
  const gaps = Math.ceil(L / e - 1e-9);
  const each = Math.max(1, gaps + (ends ? 1 : 0));
  return { gaps, each, total: each * n, real: L / gaps }; // real = tatsächlicher Abstand
}

// Dialog «Stückzahl aus Verteilung»: Texte der Felder (Länge in m, Abstand in cm, Felder/Lagen) → { r, e, errors,
// error }. errors je Feld (laenge, abstand, mal) mit Wert und Grund, error = die erste Meldung; r nur ohne Fehler.
// Nie still ersetzt: Felder 0, −5, «12a», «2,5» und ein Ergebnis über der Höchstzahl (LIMITS.stk) sind Fehler.
// ds = Ø des Stabs (mm): ein Abstand kleiner als der Stab geht nicht (die Stäbe lägen ineinander).
export function spacingFromFields({ laenge = '', abstand = '', mal = '', ends = true, ds = 0 } = {}) {
  const errors = {};
  const L = evalExpr(laenge);
  const e = evalExpr(abstand);
  const n = evalExpr(mal);
  if (L !== null && !(L > 0)) errors.laenge = `Verteillänge «${shown(laenge)}» m ist ${Number.isNaN(L) ? 'keine gültige Zahl' : 'nicht grösser als 0'} – Länge in m eingeben (z. B. 6.40).`;
  if (e !== null && !(e > 0)) errors.abstand = `Abstand e «${shown(abstand)}» cm ist ${Number.isNaN(e) ? 'keine gültige Zahl' : 'nicht grösser als 0'} – Abstand in cm eingeben (z. B. 15).`;
  else if (e > 0 && ds > 0 && e * 10 < ds) errors.abstand = `Abstand e «${shown(abstand)}» cm ist kleiner als der Stab (Ø ${ds} mm) – die Stäbe lägen ineinander. Abstand in cm eingeben (z. B. 15).`;
  if (n !== null) {
    const w = Number.isNaN(n) ? null : whole(n);
    if (Number.isNaN(n)) errors.mal = `Felder/Lagen «${shown(mal)}» ist keine gültige Zahl – eine ganze Zahl ab 1 eingeben.`;
    else if (w === null) errors.mal = `Felder/Lagen «${shown(mal)}» ist keine ganze Zahl – eine ganze Zahl ab 1 eingeben.`;
    else if (w < 1) errors.mal = `Felder/Lagen «${shown(mal)}» – mindestens 1 eingeben.`;
  }
  const first = () => errors.laenge || errors.abstand || errors.mal || '';
  if (first() || L === null || e === null) return { r: null, e, errors, error: first() };
  const r = barsFromSpacing(L * 1000, e * 10, { ends, times: n === null ? 1 : whole(n) });
  if (r && r.total > LIMITS.stk) {
    errors.abstand = `= ${r.total} Stk. – mehr als die Höchstzahl ${LIMITS.stk}: Abstand e «${shown(abstand)}» cm und Verteillänge prüfen.`;
    return { r: null, e, errors, error: errors.abstand };
  }
  return { r, e, errors, error: '' };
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

// Warum ein Mass-Text nicht lesbar ist (für die Meldung der Schnelleingabe): der erste ungültige Teil mit Grund
function formTextProblem(text) {
  const src = String(text ?? '').trim().replace(/−/g, '-');
  const tokens = src.split(/(?<=\d)\s*-\s*(?=\d)|[\s;]+/).filter(Boolean);
  for (const [k, t] of tokens.entries()) {
    const m = TOKEN.exec(t);
    if (!m) return `«${t}» ist keine Länge in cm – Längen als Zahlen mit «-» dazwischen, Winkel nach «/» (z. B. «45/90-15/-90-50»).`;
    const v = Number(m[1].replace(',', '.'));
    if (!(Math.round(v * 10) > 0)) return `Schenkel ${k + 1} ist ${m[1]} cm lang, ${v > 0 ? 'auf ganze mm gerundet 0' : 'nicht grösser als 0'} – Länge in cm eingeben (mindestens 0.1 cm).`;
    const A = m[2] === undefined ? null : Number(m[2].replace(',', '.'));
    if (A !== null && !(Math.abs(A) <= 180)) return `der Winkel nach Schenkel ${k + 1} ist ${shown(m[2])}°, mehr als 180° – höchstens 180° eingeben, die Gegenrichtung mit −.`;
  }
  return 'Längen in cm eingeben, z. B. «4 Ø12 45-15-54-50».';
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
// sieht aus wie eine Zahl (Ziffer, Vorzeichen −/-/+, auch «1e400», «12a»): vor Ø oder Massen keine Bemerkung
const NUM_LIKE = /^[-−+]?(?:\d|[.,]\d)/;
const stkValue = (w) => {
  const m = /^(.+?)\s*(?:x|×|stk\.?)?$/i.exec(w);
  const v = m && /^[\d+×xX*()]+$/.test(m[1]) && !/^\d+-/.test(w) ? evalExpr(m[1]) : NaN;
  return Number.isFinite(v) && v > 0 && Number.isInteger(v) ? v : null;
};
export function parseQuickLine(text, defaults = {}) {
  const src = String(text ?? '').trim()
    .replace(/[ØøΦφ∅⌀]\s+(?=\d)/g, 'Ø') // «Ø 12» → «Ø12»
    .replace(/(^|\s)d\s+(?=\d)/gi, '$1d') // «d 12» → «d12»
    .replace(/^([-−])\s+(?=\d)/, '$1') // «- 5 Ø12 300» → «-5 …»: das Vorzeichen gehört zur Zahl (wird gemeldet)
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
      out.error = `Ø ${d[1]} mm ist kein Stab-Ø – möglich sind ${DIAMETERS.join(', ')} mm.`;
      return;
    }
    // «4 12 45-15-54»: blosse Zahl vor den Massen = Ø, wenn sie einer der üblichen Durchmesser ist
    if (out.ds === null && out.stk !== null && nextIsForm && /^\d{1,2}$/.test(w) && DIAMETERS.includes(Number(w))) { out.ds = Number(w); return; }
    if (parseFormText(w)) { out.formText = w; out.vorne = out.bemerkung.length; return; } // vorne: Bemerkungswörter vor den Massen
    // Eine Zahl vor Ø oder Massen wird nie still zur Bemerkung (die Position bekäme sonst Stk. oder Masse von
    // anderswo): an der Stelle der Stückzahl («-5 Ø12 300», «12a Ø12 300», «1e400 Ø12 300») gemeldet wie im Stk.-Feld,
    // sonst und bei einer Massangabe («45/200-30 Rand 2», «4 Ø12 0 Rand 2») als ungültiges Mass mit Grund
    if (NUM_LIKE.test(w) && words.slice(i + 1).some((x) => DS_WORD.test(x) || parseFormText(x))) {
      const massLike = MULTI_LEG.test(w.replace(/^[-−+]/, '')) || /[-−/]$/.test(w);
      if (!out.error) {
        out.error = out.stk === null && !massLike
          ? stkCheck(w).error || `Stk. «${shown(w)}» ungültig – eine ganze Zahl von 1 bis ${LIMITS.stk}.`
          : `Masse «${w}» ungültig: ${formTextProblem(w)}`;
      }
      return;
    }
    // «Ø12 -5 300» wird oben zu «Ø12-5»: ein Wort mit Ø vorne, das kein Ø ist, nie still zur Bemerkung (sonst gälte
    // der Ø der Vorgaben)
    if (/^[ØøΦφ∅⌀]/.test(w) && !out.error) {
      out.error = `«${w}» ist kein Ø – Ø, Stk. und Masse mit Leerzeichen trennen, z. B. «4 Ø12 45-15-54».`;
      return;
    }
    out.bemerkung.push(w);
  });
  if (out.error) return { error: out.error };
  if (out.formText === null) {
    // «4 Ø12 0», «4 Ø12 1e400», «4 Ø12 45/200-30»: steht an der Stelle der Masse eine Zahl, das ungültige Mass mit
    // Grund nennen; «45-» (noch am Tippen) und keine Zahl dort («4 Ø12 Rand»): «Masse fehlen»
    const bad = out.bemerkung[0];
    if (bad && NUM_LIKE.test(bad) && !/[-−/.,]$/.test(bad)) return { error: `Masse «${bad}» ungültig: ${formTextProblem(bad)}` };
    return { error: 'Masse fehlen – z. B. «4 Ø12 45-15-54-50 untere Lage».' };
  }
  const tooLong = parseFormText(out.formText).findIndex((p) => p.L > LIMITS.laenge);
  if (tooLong >= 0) return { error: `Schenkel ${tooLong + 1}: ${parseFormText(out.formText)[tooLong].L / 10} cm – höchstens ${LIMITS.laenge / 10} cm.` };
  const second = out.bemerkung[0];
  // «2,5 Ø12 300»: die Kommazahl wurde als Mass gelesen, Ø und Masse landeten in der Bemerkung; ebenso «Rand 4 Ø12 300»
  // (Bemerkung vorne: «4» wurde Mass). Massgebend ist das erste Wort nach den Massen – ein Ø weiter hinten in der
  // Bemerkung bleibt Bemerkung («6 120 Zulage zu Ø16», Ä3-1)
  const afterForm = out.bemerkung[out.vorne || 0];
  const dsInBem = out.ds === null && afterForm && DS_WORD.test(afterForm) ? afterForm : undefined;
  if (dsInBem) return { error: `«${out.formText}» vor «${dsInBem}»: Stk. als ganze Zahl zuerst, dann Ø und Masse (z. B. «4 Ø12 300»).` };
  if (second && MULTI_LEG.test(second) && parseFormText(second)) return { error: `Zwei Massangaben («${out.formText}» und «${second}») – Ø als «Ø12» schreiben, Stk. zuerst.` };
  // direkt nach den Massen nie still zur Bemerkung (Gesamtprüfung 26.12.2026, E-6): eine Einheit («2.5 m» gäbe 2.5 cm),
  // ein Ø («120 Ø16») oder nur Zahlen («45 15 54 50» gäbe einen geraden Stab 45 cm); eine Biegerolle («300 d1») gilt wie vorne
  // «m.» mit weiterem Text ist die Abkürzung «mit» («300 m. Anschluss»), keine Einheit (Änderungsprüfung 1, A1)
  // «mm.», «cm.», «dm.» bleiben Einheiten (Änderungsprüfung 2, Ä2-2)
  const einheit = /^(?:mm|cm|dm|m)$/i.test(afterForm || '') || /^(?:mm|cm|dm)\.$/i.test(afterForm || '') || (/^m\.$/i.test(afterForm || '') && out.bemerkung.length - (out.vorne || 0) === 1);
  if (afterForm && einheit) return { error: `Einheit «${afterForm}» nach den Massen: Masse immer in cm ohne Einheit eingeben – «${out.formText}» wären ${out.formText} cm (z. B. 2.5 m als «250»).` };
  if (afterForm && DS_WORD.test(afterForm) && !ROLL_WORD.test(afterForm)) return { error: `«${afterForm}» nach den Massen: Ø und eigene Biegerolle vor die Masse schreiben, z. B. «4 Ø12 ⌀48 300» (eine Bemerkung nicht mit Ø beginnen).` };
  if (afterForm && ROLL_WORD.test(afterForm)) {
    if (out.rolle !== null && String(out.rolle) !== afterForm.toLowerCase()) return { error: `Zwei Biegerollen («${out.rolle}» und «${afterForm}») – nur eine angeben.` };
    out.rolle = afterForm.toLowerCase();
    out.bemerkung.splice(out.vorne || 0, 1);
  }
  const nachMassen = out.bemerkung.slice(out.vorne || 0);
  // zweite Position: Stk. wie vorne («2», «2x», «2×», «2 x», «2 Stk.»), Ø, allenfalls Biegerolle («d1», «⌀48») und gleich
  // danach Masse («… 2x Ø16 ⌀48 400»; Änderungsprüfung 2, Ä2-1) – nicht jede Bemerkung mit Ø und einer Zahl («Zulage zu
  // Ø16 alle 20», «Stoss mit Ø16 50 cm»; Änderungsprüfung 1, A1)
  const stkVor = (i) => {
    const w = nachMassen[i - 1] || '';
    if (/^[\d+×xX*()]+(?:x|×|stk\.?)?$/i.test(w) && stkValue(w) !== null) return true;
    return (/^[x×]$/i.test(w) || STK_WORD.test(w)) && /^\d+$/.test(nachMassen[i - 2] || '');
  };
  const massNach = (i) => {
    const r = nachMassen[i + 1] || '';
    const rd = DS_WORD.exec(r);
    const rolle = ROLL_WORD.test(r) || (rd && sanitizeRoll(Number(rd[1].replace(',', '.')), null) !== null);
    const w = nachMassen[rolle ? i + 2 : i + 1];
    return Boolean(w) && NUM_LIKE.test(w) && Boolean(parseFormText(w));
  };
  const zweiteDs = nachMassen.findIndex((w, i) => i > 0 && DS_WORD.test(w) && !ROLL_WORD.test(w) && stkVor(i) && massNach(i));
  if (zweiteDs >= 0) return { error: `Zwei Positionen in einer Zeile («${nachMassen.join(' ')}» nach den Massen) – eine Position pro Zeile, oder die Tabelle einfügen.` };
  if (nachMassen.length && nachMassen.every((w) => /^\d+(?:[.,]\d+)?$/.test(w))) return { error: `Nach den Massen nur Zahlen («${nachMassen.join(' ')}»): mehrere Schenkel mit «-» trennen, z. B. «${[out.formText, ...nachMassen].join('-')}»; eine Bemerkung mit einem Wort beginnen.` };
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
// Bemerkung mit = + - @ am Anfang: «'» davor wie in der CSV (csv.js), sonst nähme Excel sie beim Einfügen als Formel
// («=HYPERLINK(…)», «-2 Stk.»); tsvToPositions nimmt das «'» wieder weg (Gesamtprüfung 26.12.2026, Sicherheit G-5)
// auch vor «'=…», sonst ginge beim Einfügen ein eigenes «'» verloren (A3)
// beliebig viele «'» vor = + - @ («''-Haken»): genau die Umkehrung des Entfernens beim Einfügen (Änderungsprüfung 2, Ä2-3)
const formelSchutz = (s) => ((/^[=+\-@]/.test(s) || /^'+[=+\-@]/.test(s)) && !/^[-+]?\d+(?:[.,]\d+)?$/.test(s) ? `'${s}` : s);
export function positionsToTsv(positions) {
  const rows = (positions || []).map((p) => [p.pos, p.stk, p.ds, formTextFull(p.form && p.form.schenkel), rollText(p) || rollLabel(p.rolle), formelSchutz(clean(p.bemerkung))].map(clean).join('\t'));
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

// Zelle Biegerolle: «d3», «Ø 120 mm» bzw. «d3; Biegung 2 d1; Biegung 4 Ø 120 mm» (wie rollText; ältere Dateien:
// «⌀120», «B2 d1») → { base, perBend: [[k, rolle]] }; null = unlesbar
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
    const m = /^(?:biegung|b)\s*(\d+)\s+(.+)$/.exec(p);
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
  if (!rows.length) return { positions: [], errors: ['Tabelle leer'], warnings: [] };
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
    if (parsed.some((p) => p.L > LIMITS.laenge)) { errors.push(`Zeile ${line}: Schenkel über ${LIMITS.laenge / 1000} m`); continue; }
    // Stk. mit Grund wie im Stk.-Feld (negativ, keine ganze Zahl, über der Höchstzahl, keine gültige Zahl); ohne
    // Schlusspunkt, die Meldung des Einfügens setzt ihn
    const sc = stkCheck(get('stk'));
    if (sc.value === null) { errors.push(`Zeile ${line}: ${sc.error ? sc.error.replace(/\.$/, '') : 'Stk. fehlt – eine ganze Zahl ab 0 eingeben'}`); continue; }
    const stk = sc.value;
    const dm = /^[øØ⌀∅φΦd]?\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?$/i.exec(get('ds'));
    const ds = dm ? Number(dm[1].replace(',', '.')) : NaN;
    if (!(ds >= 4 && ds <= 60)) { errors.push(`Zeile ${line}: Ø «${get('ds') || '–'}» nicht lesbar`); continue; }
    let roll = parseRollCell(cols.rolle !== undefined ? get('rolle') : '');
    if (!roll) { warnings.push(`Zeile ${line}: Biegerolle «${get('rolle')}» unbekannt, d3 gesetzt`); roll = { base: 'd3', perBend: [] }; }
    const bends = form.schenkel.map((s, i) => i).filter((i) => i < form.schenkel.length - 1 && Math.abs(form.schenkel[i].A) >= 0.5);
    for (const [k, r] of roll.perBend) if (bends[k - 1] !== undefined && String(r) !== String(roll.base)) form.schenkel[bends[k - 1]].R = r;
    if (parsed.length > 2 && parsed.slice(0, -1).every((p) => p.A === null)) warnings.push(`Zeile ${line}: «${formTxt}» ohne Winkel – alle Biegungen mit 90° angenommen`);
    // Formel-Schutz der CSV («'» vor = + - @, siehe csv.js) beim Einfügen wieder weg (Gesamtprüfung 26.12.2026)
    positions.push({ stk, ds, rolle: roll.base, form, bemerkung: get('bem').replace(/^'(?='*[=+\-@\t\r])/, '') }); // auch «'''-…» → «''-…» (A3, Ä2-3), Tab vorne aus der CSV (Abnahme N-1)
  }
  return { positions, errors, warnings };
}
