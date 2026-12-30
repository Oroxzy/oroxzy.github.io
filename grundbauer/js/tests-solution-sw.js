// Tests: Lösungsweg Spundwand (solution-sheet.js) und Stützmauer (solution-wall.js). Läuft ohne DOM.
// Geprüft wird je Fall in allen drei Stufen (Übersicht, Prüfung, Erklärt) und in beiden Sprachen: gültiges HTML ohne
// NaN/undefined, steps = Anzahl der Schritte, Nummern ab start, why() nur im Erklärmodus, dieselben Schritte in allen
// Stufen, englische Titel ohne deutsche Wörter, „=“/„≈“ passend zu den gezeigten Zahlen, und die gezeigten Ergebnisse
// = Werte der Rechenmodule.
// Beiwerte α, β, δ sind frei erfundene Zahlen (keine Tabellenwerte aus einer Unterlage).
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone, emptyModel, defaultWall } from './model.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeSheetPile, coefSituationKey } from './sheet-pile.js';
import { KAP8 } from './kap8-table.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { sheetSolution, mergeByWeight, sheetRoundingNote, coefNum } from './solution-sheet.js';
import { unhold } from './solution-base.js';
import { wallSolution } from './solution-wall.js';
import { sheetHtml, wallHtml, statusOf, atLeast } from './app.js';
import { fixed } from '../shared/format.js';
import { fixedUp, eavPlaced } from './verdict.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const MODES = ['overview', 'exam', 'explain'];
const LANGS = ['de', 'en'];

// Erfundene Beiwerte für die Tests
const COEF = { coefAlpha: 1.37, coefBeta: 0.183, coefDelta: 137 };

// ---------- HTML lesen ----------

// ohne die \mathord-Klammern von hold() (untrennbare Stücke): die Tests lesen und rechnen die Formel selbst
const unescape = (text) => unhold(text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));

// TeX aller Formelzeilen (Node: tex() gibt <code>…</code>)
function texLines(html, cls = null) {
  const out = [];
  const re = /<div class="(sol-res|sol-eq)"><code>([\s\S]*?)<\/code><\/div>/g;
  let m;
  while ((m = re.exec(html))) if (!cls || m[1] === cls) out.push(unescape(m[2]));
  return out;
}

// Unterstrichene Ergebnisse der Zeilen „lhs = …“
function results(html, lhs) {
  const out = [];
  for (const tex of texLines(html, 'sol-res')) {
    if (!tex.startsWith(`${lhs} =`)) continue;
    const m = tex.match(/\\underline\{\\underline\{(-?[\d.]+|\\infty)/);
    if (m) out.push(m[1]);
  }
  return out;
}
const result = (html, lhs) => results(html, lhs)[0];
// Gezeigter Wert der Zeilen „lhs = …“, ob Ergebnis (unterstrichen) oder Zwischenwert (Formelzeile): die letzte Zahl
// mit Einheit bzw. die unterstrichene
function shownValues(html, lhs) {
  const out = [];
  for (const tex of texLines(html)) {
    if (!tex.startsWith(`${lhs} =`)) continue;
    const u = tex.match(/\\underline\{\\underline\{(-?[\d.]+|\\infty)/);
    const all = [...tex.matchAll(/(-?\d[\d.]*)\\,\\text\{/g)];
    if (u) out.push(u[1]);
    else if (all.length) out.push(all[all.length - 1][1]);
  }
  return out;
}

function titles(html) {
  const out = [];
  const re = /<h3><span class="sol-num">(\d+)<\/span>([\s\S]*?)<\/h3>/g;
  let m;
  // ohne Knopf „Skizze“ (js/solution-sketch.js, dessen Bild-ID hängt an der Schrittnummer; geprüft in tests-sketch.js)
  while ((m = re.exec(html))) out.push({ n: Number(m[1]), title: m[2].replace(/<button type="button" class="sol-sk-btn"[\s\S]*?<\/button>/, '').replace(/<span class="sol-hint">[\s\S]*?<\/span>/, '') });
  return out;
}

// Tags verschachtelt und geschlossen, kein loses „<“ oder „&“ (Attributnamen mit Ziffern wie x1 in den Skizzen)
const VOID = new Set(['br', 'hr', 'img', 'input', 'wbr']);
function htmlProblems(html) {
  const problems = [];
  const stack = [];
  for (let i = 0; i < html.length; i++) {
    if (html[i] === '&') {
      if (!/^&(amp|lt|gt|quot|#39|nbsp);/.test(html.slice(i, i + 6))) problems.push(`loses & bei ${i}`);
      continue;
    }
    if (html[i] !== '<') continue;
    const m = html.slice(i).match(/^<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z:][a-zA-Z0-9:-]*(?:="[^"<>]*")?)*)\s*(\/?)>/);
    if (!m) {
      problems.push(`loses < bei ${i}: ${html.slice(i, i + 20)}`);
      continue;
    }
    const [, closing, name, , self] = m;
    const tag = name.toLowerCase();
    if (closing) {
      const open = stack.pop();
      if (open !== tag) problems.push(`</${tag}> schliesst <${open}>`);
    } else if (!self && !VOID.has(tag)) {
      stack.push(tag);
    }
    i += m[0].length - 1;
  }
  if (stack.length) problems.push(`offen: ${stack.join(', ')}`);
  return problems;
}

const BAD_TEXT = /NaN|undefined|\[object|Infinity|null\b|\$\{|&lt;\/?su[bp]/; // auch ein nicht eingesetztes „${…}“ und Tags als Text

// ---------- „=“ bzw. „≈“ nachrechnen ----------

// TeX an „=“ und „\approx“ ausserhalb von Klammern teilen
function splitChain(tex) {
  const segs = [];
  const rels = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '\\') {
      if (depth === 0 && tex.startsWith('\\approx', i)) {
        segs.push(tex.slice(start, i));
        rels.push('≈');
        i += 6;
        start = i + 1;
        continue;
      }
      i++;
      continue;
    }
    if (c === '{' || c === '(') depth++;
    else if (c === '}' || c === ')') depth--;
    else if (c === '=' && depth === 0) {
      segs.push(tex.slice(start, i));
      rels.push('=');
      start = i + 1;
    }
  }
  segs.push(tex.slice(start));
  return { segs, rels };
}

// Gezeigte Zahl eines Glieds („4.40\,\text{m}“, „\underline{\underline{2.43}} \ge 1.0“), sonst null
function shownValue(seg) {
  const s = seg.trim().replace(/^\\underline\{\\underline\{/, '');
  const m = s.match(/^(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const rest = s.slice(m[1].length).trim();
  if (/^(\\cdot|\\times|[+\-*/^]|\\allowbreak|\d)/.test(rest)) return null;
  return m[1];
}

// Rechenausdruck aus gezeigten Zahlen → Zahl, sonst null; room: dazu, wie weit das Runden der gezeigten Zahlen (je ± eine halbe
// letzte Stelle) das Ergebnis verschieben kann → [Zahl, Spielraum]. Ganze Zahlen gelten als genau.
function evaluate(seg, room = false) {
  let s = seg;
  s = s.replace(/\\allowbreak/g, ' ');
  s = s.replace(/\\left\|/g, 'ABS(').replace(/\\right\|/g, ')');
  s = s.replace(/\\left|\\right/g, '');
  s = s.replace(/\\,\\text\{[^{}]*\}(\^\{\d+\}\\text\{[^{}]*\})*/g, '');
  // Winkel in Grad, auch negativ oder als Differenz in Klammern; in „max(0, Zeichen = Zahlen)“ zählt der Teil mit den Zahlen
  s = s.replace(/\\mathord/g, '').replace(/\^\{\\circ\}/g, '').replace(/\\sqrt/g, 'SQRT');
  s = s.replace(/\\(tan|sin|cos)\s*(-?[\d.]+)/g, (m, f, a) => `${f.toUpperCase()}(${a})`).replace(/\\(tan|sin|cos)(?=\s*\()/g, (m, f) => f.toUpperCase());
  s = s.replace(/(\\max\(0,\\ )[^=]*= /g, '$1');
  let guard = 0;
  while (s.includes('\\dfrac') && guard++ < 50) {
    const i = s.indexOf('\\dfrac');
    const group = (from) => {
      if (s[from] !== '{') return null;
      let depth = 0;
      for (let j = from; j < s.length; j++) {
        if (s[j] === '{') depth++;
        else if (s[j] === '}') {
          depth--;
          if (depth === 0) return { text: s.slice(from + 1, j), end: j + 1 };
        }
      }
      return null;
    };
    const a = group(i + 6);
    const b = a && group(a.end);
    if (!a || !b) return null;
    s = `${s.slice(0, i)}((${a.text})/(${b.text}))${s.slice(b.end)}`;
  }
  s = s.replace(/\\cdot|\\times/g, '*').replace(/\\max/g, 'MAX').replace(/\\ /g, ' ');
  s = s.replace(/\^\{(\d+)\}/g, '**$1').replace(/\^(\d)/g, '**$1');
  s = s.replace(/\{/g, '(').replace(/\}/g, ')');
  const FUNCS = /ABS|MAX|TAN|SIN|COS|SQRT/g;
  if (!/^[\d.\s+\-*/(),]*$/.test(s.replace(FUNCS, ''))) return null;
  if (!/[+\-*/]/.test(s.replace(/^\s*-/, '')) && !/ABS|MAX|TAN|SIN|COS|SQRT/.test(s)) return null;
  try {
    // eslint-disable-next-line no-new-func
    const deg = (f) => (x) => f((x * Math.PI) / 180);
    const value = new Function('ABS', 'MAX', 'TAN', 'SIN', 'COS', 'SQRT', `return (${s});`)(Math.abs, Math.max, deg(Math.tan), deg(Math.sin), deg(Math.cos), Math.sqrt);
    if (!Number.isFinite(value)) return null;
    if (!room) return value;
    const nums = [];
    const body = s.replace(/\d+(?:\.\d+)?/g, (t) => `(n[${nums.push(t) - 1}])`);
    // eslint-disable-next-line no-new-func
    const f = new Function('ABS', 'MAX', 'TAN', 'SIN', 'COS', 'SQRT', 'n', `return (${body});`);
    const at = (list) => f(Math.abs, Math.max, deg(Math.tan), deg(Math.sin), deg(Math.cos), Math.sqrt, list);
    const exact = nums.map(Number);
    const shift = nums.reduce((sum, t, i) => {
      const digits = (t.split('.')[1] || '').length;
      if (!digits) return sum;
      return sum + Math.max(...[-1, 1].map((sign) => Math.abs(at(exact.map((x, k) => (k === i ? x + (sign * 0.5) / 10 ** digits : x))) - value)));
    }, 0);
    return [value, shift];
  } catch {
    return null;
  }
}

// Alle Paare „Ausdruck =|≈ Zahl“ prüfen → { checked, errors }
function relationErrors(html) {
  let checked = 0;
  const errors = [];
  for (const tex of texLines(html)) {
    const { segs, rels } = splitChain(tex);
    for (let i = 1; i < segs.length; i++) {
      const value = shownValue(segs[i]);
      if (value === null || shownValue(segs[i - 1]) !== null) continue;
      const calc = evaluate(segs[i - 1]);
      if (calc === null) continue;
      checked++;
      const digits = (value.split('.')[1] || '').length;
      const same = fixed(calc, digits) === fixed(Number(value), digits);
      if ((rels[i - 1] === '=') !== same) errors.push(`${segs[i - 1].trim()} ${rels[i - 1]} ${value} (gerechnet ${fixed(calc, digits)})`);
    }
  }
  return { checked, errors };
}

// „≈“ darf nur das Runden verdecken: Weicht das Ergebnis stärker ab, als die gezeigten Zahlen erlauben, ist die Zeile falsch
function gapErrors(html) {
  const errors = [];
  for (const tex of texLines(html)) {
    const { segs } = splitChain(tex);
    for (let i = 1; i < segs.length; i++) {
      const value = shownValue(segs[i]);
      if (value === null || shownValue(segs[i - 1]) !== null) continue;
      const calc = evaluate(segs[i - 1], true);
      const half = 0.5 / 10 ** (value.split('.')[1] || '').length;
      if (calc && !(Math.abs(calc[0] - Number(value)) <= 1.01 * (calc[1] + half) + 1e-9)) errors.push(`${segs[i - 1].trim()} ≠ ${value} (gerechnet ${calc[0].toFixed(4)} ± ${calc[1].toFixed(4)})`);
    }
  }
  return errors;
}

// „− −14.46“: eine negative Zahl hinter einem Rechenzeichen gehört in Klammern
const doubleSigns = (html) => texLines(html).filter((x) => /[-+](\\,|\s)*-\s*\d/.test(x)).map((x) => `zwei Rechenzeichen: ${x}`);

// ---------- deutsche Wörter in englischen Titeln ----------
const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|mit|für|aus|deiner|Boden|Wand|Mauer|Fall|Grundwasser|Höhe|Beiwerte|Länge|Einbindetiefe|Biegemoment|Ankerkraft|Widerstandsmoment|Profilvorschlag|Grundbruch|Massgebende|Abmessungen|Kippachse|Fundament|Fläche|Schwerpunkt|Eigengewicht|Stützmauer|Erdlast|Ferse|Sporn|Auflast|Erddruck|Anteile|Hebel|Momente|Kippen|Gleiten|Sohldruck|Setzung|Hinweis|Nicht|berechnet|Spundwand|Voraussetzungen|Fiktive|Erforderliche|Grösstes)\b/;

// ---------- Fall in allen Stufen und Sprachen ----------

// render(lang, mode, start) → { html, steps }; values(html) → [[Bezeichnung, gezeigt, erwartet]] (nur Deutsch)
function caseChecks(name, render, { values = null, expectWhy = true, minSteps = 1 } = {}) {
  const checks = [];
  for (const lang of LANGS) {
    setLanguage(lang, { store: false });
    const outs = {};
    let crashed = '';
    for (const [i, mode] of MODES.entries()) {
      const start = [1, 5, 12][i];
      try {
        outs[mode] = { ...render(mode, start), start };
      } catch (error) {
        crashed = `${mode}: ${error && error.stack ? error.stack : error}`;
      }
    }
    const tag = `${name} [${lang}]`;
    checks.push(check(!crashed, `${tag}: kein Absturz${crashed ? ` – ${crashed}` : ''}`));
    if (crashed) continue;
    const problems = [];
    for (const mode of MODES) {
      const { html } = outs[mode];
      if (typeof html !== 'string' || !html) problems.push(`${mode}: leer`);
      else {
        for (const p of htmlProblems(html)) problems.push(`${mode}: ${p}`);
        const text = html.replace(/<[^>]*>/g, ' ');
        const bad = text.match(BAD_TEXT);
        if (bad) problems.push(`${mode}: „${bad[0]}“`);
      }
    }
    checks.push(check(!problems.length, `${tag}: gültiges HTML ohne NaN/undefined${problems.length ? ` – ${problems.slice(0, 3).join('; ')}` : ''}`));
    const numbering = [];
    for (const mode of MODES) {
      const { html, steps, start } = outs[mode];
      const list = titles(html);
      const nums = list.map((t) => t.n);
      const expected = Array.from({ length: steps }, (_, k) => start + k);
      if (!(steps >= minSteps) || JSON.stringify(nums) !== JSON.stringify(expected)) numbering.push(`${mode}: steps ${steps}, Nummern ${nums.join(',')} (start ${start})`);
    }
    checks.push(check(!numbering.length, `${tag}: steps = Anzahl Schritte, Nummern ab start${numbering.length ? ` – ${numbering.join('; ')}` : ''}`));
    const sameSteps = MODES.every((mode) => JSON.stringify(titles(outs[mode].html).map((t) => t.title)) === JSON.stringify(titles(outs.overview.html).map((t) => t.title)));
    checks.push(check(sameSteps, `${tag}: dieselben Schritte in allen drei Stufen`));
    const whyOk = !outs.overview.html.includes('class="why"') && !outs.exam.html.includes('class="why"')
      && (!expectWhy || outs.explain.html.includes('class="why"'));
    checks.push(check(whyOk, `${tag}: „Warum?“-Boxen nur im Erklärmodus`));
    const rel = relationErrors(outs.exam.html);
    checks.push(check(!rel.errors.length, `${tag}: „=“/„≈“ passen zu den gezeigten Zahlen (${rel.checked} Zeilen)${rel.errors.length ? ` – ${rel.errors.slice(0, 3).join('; ')}` : ''}`));
    if (lang === 'en') {
      const german = titles(outs.overview.html).map((t) => t.title).filter((t) => GERMAN.test(t));
      checks.push(check(!german.length, `${tag}: englische Titel ohne deutsche Wörter${german.length ? ` – ${german.join(' | ')}` : ''}`));
    }
    if (lang === 'de' && values) {
      const wrong = values(outs.overview.html).filter(([, got, want]) => got !== want).map(([label, got, want]) => `${label}: ${got} statt ${want}`);
      checks.push(check(!wrong.length, `${tag}: gezeigte Ergebnisse = Rechenmodul${wrong.length ? ` – ${wrong.join('; ')}` : ''}`));
    }
  }
  setLanguage('de', { store: false });
  return checks;
}

// ---------- Spundwand ----------

// Spundwand-Beispiel mit den erfundenen Beiwerten COEF. Die Beispiele haben φ auf einer Zeile der Tabelle Kap. 8; dann
// gälte die Tabelle. Darum rückt φ hier um 0.5° zwischen die Zeilen (Eingabe gilt) – ausser mit { table: true }.
const offTable = (model) => {
  for (const layer of model.layers) if (KAP8.phi.some((phi) => Math.abs(phi - layer.phi) < 1e-9)) layer.phi += 0.5;
  return model;
};
function sheetModel(id, patch = {}, sheetPatch = {}, { table = false } = {}) {
  const ex = EXAMPLES.find((e) => e.id === id);
  const model = sanitizeModel(clone(ex.model));
  Object.assign(model.sheetPile, COEF, sheetPatch);
  Object.assign(model, patch);
  if (!table) offTable(model);
  if (!('coefFor' in sheetPatch)) model.sheetPile.coefFor = coefSituationKey(model);
  return model;
}

function sheetRun(model, opts = {}) {
  const ep = computeEarthPressure(model);
  const sheet = computeSheetPile(model, ep);
  return { ep, sheet, render: (mode, start) => sheetSolution(model, ep, sheet, { mode, decimals: opts.decimals ?? 2, start }) };
}

function sheetValues(sheet, d = 2) {
  return (html) => {
    const list = [];
    const add = (label, lhs, value, digits = d, up = false) => {
      if (typeof value === 'number' && Number.isFinite(value)) list.push([label, result(html, lhs), up ? fixedUp(value, digits) : fixed(value, digits)]);
    };
    add("H'", "H'", sheet.Hfict);
    add('L_erf', 'L_{\\text{erf}}', sheet.L);
    add('T_erf', 'T_{\\text{erf}}', sheet.Treq);
    add('M_max', 'M_{\\max}', sheet.M);
    if (sheet.anchored) add('A', 'A', sheet.A);
    if (sheet.W) for (const steel of ['S240', 'S270', 'S355']) add(`W_erf ${steel}`, `W_{\\text{erf},\\,\\text{${steel}}}`, sheet.W[steel]);
    const hyd = sheet.hydraulic;
    if (hyd && hyd.needed && hyd.valid) {
      add('h_w', 'h_w', hyd.hw, Math.max(2, d));
      add('F', 'F', hyd.F, Math.max(2, d));
      if (!hyd.treqInfinite) add('t_hyd', 't_{\\text{hyd}}', hyd.treq, d, true); // Mindestmasse aufgerundet (Prüfrunde 10.12.2026)
    }
    if (Number.isFinite(sheet.Tgov)) {
      add('T_massg', 'T_{\\text{massg}}', sheet.Tgov, d, true);
      add('L_Profil', 'L_{\\text{Profil}}', sheet.length, d, true);
    }
    if (sheet.Tgov === Infinity) list.push(['T_massg ∞', result(html, 'T_{\\text{massg}}'), '\\infty']);
    return list;
  };
}

function sheetGroups() {
  const groups = [];
  const cases = [];

  // Beispiele mit erfundenen Beiwerten (Fall 1 unverankert, Fall 3 verankert, Grundbruch massgebend)
  const free = sheetRun(sheetModel('spundwand-frei'));
  cases.push(['Beispiel unverankert (Fall 1)', free, { values: sheetValues(free.sheet), sheet: free.sheet, case: 1 }]);
  const anchor = sheetRun(sheetModel('spundwand-anker'));
  cases.push(['Beispiel verankert (Fall 3, Grundbruch massgebend)', anchor, { values: sheetValues(anchor.sheet), sheet: anchor.sheet, case: 3 }]);
  // Fall 2: H ≤ GWS ≤ H + T; Fall 4: GWS < H/2
  const c2 = sheetRun(sheetModel('spundwand-frei', { H: 4, T: 3, gws: 5 }));
  cases.push(['Fall 2', c2, { values: sheetValues(c2.sheet), sheet: c2.sheet, case: 2 }]);
  const c4 = sheetRun(sheetModel('spundwand-anker', { H: 6, T: 5, gws: 2 }));
  cases.push(['Fall 4 verankert', c4, { values: sheetValues(c4.sheet), sheet: c4.sheet, case: 4 }]);
  // Beiwerte fehlen
  const missing = sheetRun(sheetModel('spundwand-anker', {}, { coefAlpha: null, coefBeta: null, coefDelta: null, coefFor: '' }));
  cases.push(['Beiwerte fehlen', missing, { values: sheetValues(missing.sheet), sheet: missing.sheet }]);
  const onlyAlpha = sheetRun(sheetModel('spundwand-frei', {}, { coefBeta: null }));
  cases.push(['nur α eingegeben', onlyAlpha, { values: sheetValues(onlyAlpha.sheet), sheet: onlyAlpha.sheet }]);
  // δ als Dezimalzahl
  const deltaDec = sheetRun(sheetModel('spundwand-anker', {}, { coefDelta: 0.137 }));
  cases.push(['δ als Dezimalzahl', deltaDec, { values: sheetValues(deltaDec.sheet), sheet: deltaDec.sheet }]);
  // Beiwerte für eine andere Situation eingegeben
  const stale = sheetRun(sheetModel('spundwand-frei', {}, { coefFor: 'verankert|Fall 4|phi 25' }));
  cases.push(['Beiwerte für andere Situation', stale, { values: sheetValues(stale.sheet), sheet: stale.sheet }]);
  // Geschichteter Boden: Kap. 8 gilt nicht, Grundbruch über zwei Schichten
  const layered = sheetModel('spundwand-anker');
  layered.layers = [
    { id: 0, side: 'active', h: 7, gamma: 20, phi: 32.5, c: 0, ME: null },
    { id: 1, side: 'active', h: 6, gamma: 19, phi: 27.5, c: 0, ME: null },
  ];
  const lay = sheetRun(sanitizeModel(layered));
  cases.push(['geschichteter Boden (Kap. 8 gilt nicht)', lay, { values: sheetValues(lay.sheet), sheet: lay.sheet }]);
  // γ = 10: γ′ = 0, erforderliche Tiefe unendlich
  const inf = sheetRun(sheetModel('spundwand-anker', { layers: [{ id: 0, side: 'active', h: 20, gamma: 10, phi: 30, c: 0, ME: null }] }));
  cases.push(['γ′ = 0 (t_hyd unendlich)', inf, { values: sheetValues(inf.sheet), sheet: inf.sheet }]);
  // T = 0 mit Grundwasser über der Sohle, Kopfüberstand u
  const t0 = sheetRun(sheetModel('spundwand-anker', { T: 0 }));
  cases.push(['T = 0', t0, { values: sheetValues(t0.sheet), sheet: t0.sheet }]);
  const withU = sheetRun(sheetModel('spundwand-frei', {}, { u: 0.5 }));
  cases.push(['Kopfüberstand u = 0.5 m', withU, { values: sheetValues(withU.sheet), sheet: withU.sheet }]);
  // Auflast ≠ 10 kN/m²: fiktive Höhe H′ = H − 0.5 + q/γ (γ = 19)
  const q0 = sheetRun(sheetModel('spundwand-frei', { q: 0 }));
  cases.push(['q = 0 (H′ = H − 0.5)', q0, { values: sheetValues(q0.sheet), sheet: q0.sheet }]);
  const q15 = sheetRun(sheetModel('spundwand-frei', { q: 15 }));
  cases.push(['q = 15 (H′ = H − 0.5 + q/γ)', q15, { values: sheetValues(q15.sheet), sheet: q15.sheet }]);
  // andere Dezimalstellen
  const d0 = sheetRun(sheetModel('spundwand-anker'), { decimals: 0 });
  cases.push(['0 Dezimalstellen', d0, { values: sheetValues(d0.sheet, 0), sheet: d0.sheet }]);
  const d3 = sheetRun(sheetModel('spundwand-anker'), { decimals: 3 });
  cases.push(['3 Dezimalstellen', d3, { values: sheetValues(d3.sheet, 3), sheet: d3.sheet }]);

  const checks = [];
  for (const [name, run, opts] of cases) checks.push(...caseChecks(`Spundwand ${name}`, run.render, { values: opts.values }));
  groups.push({ title: 'Lösungsweg Spundwand: Stufen, Sprachen, Zahlen', checks });

  // Inhalt einzelner Fälle
  const content = [];
  setLanguage('de', { store: false });
  for (const [name, run, opts] of cases) {
    if (!opts.case) continue;
    const html = run.render('overview', 1).html;
    content.push(check(html.includes(`<b class="gb-case-tag">Fall ${opts.case}</b>`) && !html.includes('\\text{Fall}') && opts.sheet.case === opts.case, `Spundwand ${name}: Grundwasserfall ${opts.case} gezeigt`));
  }
  {
    const html = anchor.render('exam', 1).html;
    content.push(check(anchor.sheet.TgovBy === 'hydraulic' && html.includes('Massgebend ist der hydraulische Grundbruch'), 'Spundwand verankert: Grundbruch als massgebend genannt'));
    content.push(check(html.includes('φ ist keine Zeile der Tabelle Kap. 8 – für') && html.includes('Beiwerte selbst eingegeben'), 'Spundwand, φ zwischen den Tabellenzeilen: Beiwerte heissen „selbst eingegeben“'));
    content.push(check(html.includes('einfach verankert, Fall 3, φ = 33°'), 'Spundwand: Situation der Beiwerte (verankert, Fall, φ) genannt'));
    content.push(check(html.includes('\\delta = \\dfrac{137}{1000} = 0.137'), 'Spundwand: δ als Tausenderwert umgerechnet'));
    setLanguage('en', { store: false });
    const en = anchor.render('exam', 1).html;
    content.push(check(en.includes('entered by you for') && en.includes('User-defined coefficients'), 'Spundwand EN: „User-defined coefficients“'));
    setLanguage('de', { store: false });
  }
  {
    // Beispiel mit φ auf einer Tabellenzeile: Beiwerte aus der Tabelle Kap. 8, die eingegebenen gelten nicht
    const tab = sheetRun(sheetModel('spundwand-anker', {}, {}, { table: true }));
    const t = tab.sheet.coef.table || {};
    const html = tab.render('exam', 1).html;
    content.push(check(tab.sheet.coef.source === 'table' && tab.sheet.coef.alpha === t.alpha && html.includes('Aus der Tabelle Kap. 8 für einfach verankert, Fall 3, φ = 32.5°:')
      && html.includes('Beiwerte aus der Tabelle Kap. 8') && html.includes(`\\delta = \\dfrac{${t.deltaPerMille}}{1000} = ${t.delta}`) && !html.includes('\\alpha = 1.37'),
    'Spundwand, φ auf einer Tabellenzeile: Beiwerte aus der Tabelle Kap. 8 (Zeile φ, Spalte Fall), δ aus ‰'));
    setLanguage('en', { store: false });
    const en = tab.render('exam', 1).html;
    content.push(check(en.includes('From the chapter-8 table for') && en.includes('Coefficients from the chapter-8 table'), 'Spundwand EN: „from the chapter-8 table“'));
    setLanguage('de', { store: false });
  }
  {
    const html = missing.render('overview', 1).html;
    content.push(check(!results(html, 'L_{\\text{erf}}').length && !results(html, 'M_{\\max}').length && html.includes('Hydraulischer Grundbruch'), 'Spundwand ohne Beiwerte: keine Länge, kein Moment, Grundbruch trotzdem'));
    const dec = deltaDec.render('overview', 1).html;
    content.push(check(result(dec, 'A') === result(anchor.render('overview', 1).html, 'A'), 'Spundwand: δ = 0.137 und δ = 137 ergeben dieselbe Ankerkraft'));
    const st = stale.render('overview', 1).html;
    content.push(check(stale.sheet.coef.stale && st.includes('Achtung: Die Beiwerte wurden für einfach verankert, Fall 4, φ = 25° eingegeben, gerechnet wird jetzt für unverankert, Fall 1, φ = 30.5°.'), 'Spundwand: Hinweis bei Beiwerten für eine andere Situation'));
    const ly = lay.render('overview', 1).html;
    content.push(check(!lay.sheet.soil && ly.includes('Kap. 8 ist hier nicht anwendbar') && results(ly, 'F').length === 1, 'Spundwand geschichtet: Kap. 8 nicht anwendbar, Grundbruch gerechnet'));
    const inff = inf.render('overview', 1).html;
    content.push(check(inf.sheet.hydraulic.treqInfinite && inff.includes('\\infty'), 'Spundwand γ′ = 0: erforderliche Tiefe ∞'));
    const fr = free.render('overview', 1).html;
    content.push(check(free.sheet.qStandard && texLines(fr, 'sol-res').some((t) => t.startsWith("H' = H = ")) && !fr.includes('\\dfrac{10}{19}'),
      'Spundwand q = 10 kN/m², γ = 19: H′ = H ohne Umrechnung'));
    const q15h = q15.render('overview', 1).html;
    content.push(check(!q15.sheet.qStandard && texLines(q15h, 'sol-eq').some((t) => t.startsWith('\\dfrac{p}{\\gamma} = \\dfrac{15}{19} = 0.789'))
      && texLines(q15h, 'sol-res').some((t) => t.startsWith("H' = H - 0.5 + \\dfrac{p}{\\gamma} = 3.50 - 0.5 + 0.789")),
      'Spundwand q = 15 kN/m²: p/γ = 15/19 = 0.789 m, H′ = H − 0.5 + p/γ'));
    const uu = withU.render('overview', 1).html;
    content.push(check(texLines(uu, 'sol-res').some((t) => t.startsWith('L_{\\text{Profil}} = u + H + T_{\\text{massg}}')), 'Spundwand: Profillänge mit Kopfüberstand u'));
    // Fable-Prüfung 06.12.2026: Kopfüberstand nur erwähnen, wenn es ihn gibt; ohne Auflast kein „p = 0 kN/m² wiegt so viel wie …“
    const fe = free.render('explain', 1).html;
    content.push(check(/Kopfüberstand u plus/.test(uu) && !/Kopfüberstand/.test(fe) && /Die Profillänge ist die Wandhöhe H plus die Einbindetiefe\./.test(fe) && !/Beide Einbindetiefen/.test(fe),
      'Spundwand: Text zur Profillänge nennt u nur mit Kopfüberstand'));
    // Änderungsprüfung 20.12.2026: Ohne Nachweis des Grundbruchs gibt es nur eine Tiefe, also auch keinen Vergleich
    const larger = /Warum die grössere Tiefe\?/;
    const heave = sheetRun(sheetModel('spundwand-fall4', {})).render('explain', 1).html;
    content.push(check(!larger.test(fe) && larger.test(heave) && /Beide Einbindetiefen/.test(heave),
      'Spundwand: „Warum die grössere Tiefe?“ steht nur mit Nachweis des Grundbruchs'));
    const noQh = sheetRun(sheetModel('spundwand-frei', { q: 0 })).render('explain', 1).html;
    content.push(check(!/wiegt so viel wie/.test(noQh) && /keine Auflast \(p = 0\)/.test(noQh) && /wiegt so viel wie/.test(q15.render('explain', 1).html),
      'Spundwand ohne Auflast: „Warum“ ohne „Eine Auflast p = 0 kN/m² wiegt so viel wie …“'));
    const wetH = sheetRun(sheetModel('spundwand-anker')).render('explain', 1).html;
    const dryH = sheetRun(sheetModel('spundwand-anker', { gws: null })).render('explain', 1).html;
    content.push(check(/\(E<sub>ah<\/sub>, E<sub>ph<\/sub>, Wasserdruck\)/.test(wetH) && /\(E<sub>ah<\/sub>, E<sub>ph<\/sub>\) dient der Anschauung/.test(dryH),
      'Spundwand Schritt 1: „Wasserdruck“ in der Erddruckfigur nur mit Grundwasser'));
    const best = free.sheet.profiles;
    const names = Array.isArray(best) ? best.map((p) => (p && p.profile ? p.profile.name : p && p.name)).filter(Boolean) : [];
    const html2 = free.render('overview', 1).html;
    content.push(check(names.length === 0 || names.some((n) => html2.includes(n)), 'Spundwand: vorgeschlagenes Profil steht im Lösungsweg'));
  }
  // Leere und kaputte Eingaben
  const empties = [
    ['null', () => sheetSolution(null, null, null, { mode: 'explain', start: 3 })],
    ['{}', () => sheetSolution({}, {}, {}, { mode: 'exam', start: 3 })],
    ['undefined', () => sheetSolution(undefined, undefined, undefined)],
    ['Fehlerergebnis', () => {
      const model = sheetModel('spundwand-frei', { H: -1 });
      return sheetSolution(model, null, computeSheetPile(model), { mode: 'overview', start: 3 });
    }],
  ];
  for (const [name, fn] of empties) {
    let out = null;
    let error = '';
    try {
      out = fn();
    } catch (e) {
      error = String(e && e.stack ? e.stack : e);
    }
    const start = name === 'undefined' ? 1 : 3;
    const ok = !error && out && out.steps >= 1 && titles(out.html)[0]?.n === start && !htmlProblems(out.html).length && !BAD_TEXT.test(out.html.replace(/<[^>]*>/g, ' '));
    content.push(check(ok, `Spundwand ${name}: kein Absturz, Hinweis-Schritt ab start${error ? ` – ${error}` : ''}`));
  }
  groups.push({ title: 'Lösungsweg Spundwand: Inhalt', checks: content });

  // Befunde der Lösungsweg-Prüfung vom 06.12.2026 (Spundwand A1–A7, B1–B18, Entscheide)
  const audit = [];
  setLanguage('de', { store: false });
  const givenText = (html) => [...html.matchAll(/<p class="sol-note sol-given">([\s\S]*?)<\/p>/g)].map((x) => x[1].replace(/<[^>]+>/g, '')).join(' | ');
  const stepHtml = (html, title) => html.split('<section class="sol-step">').find((s) => s.includes(`</span>${title}`)) || '';
  const partKeys = (html) => [...html.matchAll(/<h3 class="sol-part[^>]* data-part="([^"]+)"/g)].map((x) => x[1]).join(',');
  const skRows = (html) => [...html.matchAll(/ data-sk="([^"]+)"/g)].flatMap((x) => x[1].split(' '));
  {
    const exam = anchor.render('exam', 1).html;
    const lines = texLines(exam);
    // A1: ein Satz Zeichen
    audit.push(check(lines.some((t) => t.startsWith("L_{\\text{erf}} = \\gamma_G \\cdot \\alpha \\cdot H'")) && lines.some((t) => t.startsWith('T_{\\text{erf}} = L_{\\text{erf}} - H'))
      && !lines.some((t) => /^L = /.test(t)) && lines.some((t) => t.startsWith('T_{\\text{massg}} = \\max(T_{\\text{erf}},\\ t_{\\text{hyd}})')) && lines.some((t) => t.startsWith('L_{\\text{Profil}} = H + T_{\\text{massg}}')),
    'Zeichen: L_erf, T_erf, t_hyd, T_massg, L_Profil (kein nacktes L)'));
    // A2/B8: p = q, Grund für H′ = H bleibt in „Prüfung“
    audit.push(check(/p = q = 10 kN\/m² \(Terrainauflast\)/.test(givenText(exam)) && /gelten für p = 10 kN\/m²: keine Umrechnung/.test(givenText(exam)), 'Fiktive Höhe: „p = q = 10 kN/m² (Terrainauflast)“ und der Grund für H′ = H als given'));
    // B1: GWS nicht als kursive Buchstabenfolge
    audit.push(check(!lines.some((t) => /(^|[^{])GWS/.test(t)) && lines.some((t) => t.includes('z_{\\text{GWS}} = 4.00')) && lines.some((t) => t.startsWith('h_w = H - z_{\\text{GWS}}')), 'Formeln: z_GWS als Zeichen mit Index, kein kursives „GWS“'));
    // B2: γ_G und σ_zul eingeführt
    audit.push(check(/Teilsicherheitsbeiwert γG = 1\.0 \(Eingabe\)/.test(givenText(exam)) && /Zulässige Spannung σzul \(Eingabe\): S240 = \d+, S270 = \d+, S355 = \d+ N\/mm²/.test(givenText(exam)), 'γ_G und σ_zul stehen als Gegeben da'));
    // B3/Entscheid: Profiltabelle mit σ = M·1000/W gegen σ_zul
    const prof = stepHtml(exam, 'Profilvorschlag');
    const rows = [...prof.matchAll(/<tr data-sk="(S\d+)"><td>S\d+<\/td><td><strong>([^<]+)<\/strong><\/td><td>[^<]+<\/td><td class="num">([\d.]+)<\/td><td class="num">([\d.]+)<\/td><td class="num">([\d.]+)<\/td><td class="num">([\d.]+)<\/td>/g)];
    const sigmaOk = rows.length === 3 && rows.every((r) => fixed((anchor.sheet.M * 1000) / Number(r[4]), 2) === r[5] && Number(r[5]) <= Number(r[6]) && Number(r[4]) >= Number(r[3]) && fixed(anchor.sheet.W[r[1]], 2) === r[3]);
    audit.push(check(sigmaOk && lines.some((t) => t.startsWith('\\sigma = \\dfrac{M_{\\max} \\cdot 1000}{W} \\le \\sigma_{\\text{zul}}')) && !/Profilreihe: /.test(prof) && /class="sol-table gb-sol-profile"/.test(prof),
      'Profilvorschlag: Tabelle Stahl · Profil · Reihe · W_erf · W · σ · σ_zul, σ = M·1000/W ≤ σ_zul'));
    // B16: Vergleich mit dem Grenzwert als untrennbares Stück
    audit.push(check(/\\mathord\{F_\{\\min\} = 1\.78/.test(exam), 'Grundbruch: „≥ F_min = 1.78 ✓“ als untrennbares Stück'));
    // Abschnittstitel und Zeilen für die Skizze
    audit.push(check(partKeys(exam) === 'sheet,design,heave,length', `Abschnittstitel: ${partKeys(exam)}`));
    audit.push(check(['H', 'T', 'soil', 'gws', 'case', 'p', 'Hf', 'cell', 'L', 'Tin', 'M', 'a', 'A', 'S240', 'hw', 'G', 'W', 'Greq', 't', 'Tg', 'Lp'].every((id) => skRows(exam).includes(id)), 'Zeilen mit data-sk in allen Spundwand-Schritten'));
    // Entscheid: Erddruckfigur zur Anschauung (Schritt 1), Erklärung zu − 0.5 m in eigenen Worten
    audit.push(check(/Die Erddruckfigur oben \(E<sub>ah<\/sub>, E<sub>ph<\/sub>, Wasserdruck\) dient der Anschauung/.test(stepHtml(exam, 'Boden und Voraussetzungen')), 'Schritt 1: Die Erddruckfigur ist zur Anschauung'));
    const q15x = q15.render('explain', 1).html;
    audit.push(check(/übliche Terrainauflast von 10 kN\/m²\. Bei γ ≈ 20 kN\/m³ entspricht das etwa 0\.5 m Boden/.test(q15x) && !/gehört zur Formel aus Kap\. 8/.test(q15x), 'Fiktive Höhe: Abzug 0.5 m erklärt'));
  }
  {
    // A4: wenige Stellen – weitergerechnet wird mit drei gültigen Ziffern, Hinweis oben
    const run0 = sheetRun(sheetModel('spundwand-frei'), { decimals: 0 });
    const html0 = run0.render('exam', 1).html;
    const l0 = texLines(html0);
    audit.push(check(l0.some((t) => t.startsWith("H' = H = 3.5\\,\\text{m} \\approx \\underline{\\underline{4")) && l0.some((t) => t.includes('\\cdot 3.5^3}{6}')) && !l0.some((t) => t.includes('\\cdot 4^3')),
      '0 Stellen: H′ = H = 3.5 m ≈ 4 m, das Moment rechnet mit 3.5 (nicht mit 4)'));
    audit.push(check(html0.startsWith(sheetRoundingNote(0)) && !free.render('exam', 1).html.includes('sol-rounding') && /drei gültigen Ziffern/.test(sheetRoundingNote(1)), '0/1 Stellen: Rundungshinweis über dem Lösungsweg'));
    // A6: keine „Reserve“ aus ungerundeten Zahlen
    const fr = free.render('exam', 1).html;
    audit.push(check(!/Reserve/.test(fr) && texLines(fr, 'sol-eq').some((t) => t.startsWith(`T = ${fixed(free.sheet.T, 2)}\\,\\text{m} \\ge T_{\\text{erf}} = ${fixed(free.sheet.Treq, 2)}\\,\\text{m}`)), 'Länge: Vergleich T ≥ T_erf mit den gezeigten Zahlen statt „Reserve“'));
    // Prüfrunde 26-12, Frage 10: T_erf = L_erf − min(H, H′) mit beiden Zahlen, wenn H′ ≠ H (q = 0: H′ abgezogen, q = 15: H)
    const tLine = (r) => texLines(r.render('exam', 1).html, 'sol-res').map(unhold).find((t) => t.startsWith('T_{\\text{erf}} ='));
    const [lq0, lq15, lq10] = [q0, q15, free].map(tLine);
    const minLine = (r, sub) => `T_{\\text{erf}} = L_{\\text{erf}} - \\min(H,\\ H') = ${fixed(r.sheet.L, 2)} - \\min(${fixed(r.sheet.H, 2)},\\ ${fixed(r.sheet.Hfict, 2)}) = ${fixed(r.sheet.L, 2)} - ${fixed(sub, 2)} = \\underline{\\underline{${fixed(r.sheet.Treq, 2)}`;
    audit.push(check(q0.sheet.Hfict < q0.sheet.H && Math.abs(q0.sheet.Treq - (q0.sheet.L - q0.sheet.Hfict)) < 1e-9 && lq0 && lq0.startsWith(minLine(q0, q0.sheet.Hfict))
      && q15.sheet.Hfict > q15.sheet.H && Math.abs(q15.sheet.Treq - (q15.sheet.L - q15.sheet.H)) < 1e-9 && lq15 && lq15.startsWith(minLine(q15, q15.sheet.H))
      && lq10 && lq10.startsWith('T_{\\text{erf}} = L_{\\text{erf}} - H = ') && !/\\min/.test(lq10),
    `Länge: T_erf = L_erf − min(H, H′) mit den Zahlen (q = 0: ${lq0}; q = 15: ${lq15}), mit q = 10 wie bisher L_erf − H`));
  }
  {
    // A5: ein Boden unter der Sohle → einfache Formel, auch wenn die Schicht nach unten fortgesetzt wird
    const short = sheetRun(sheetModel('spundwand-anker', { T: 2, gws: 3 }));
    const html = short.render('explain', 1).html;
    const hyd = short.sheet.hydraulic;
    audit.push(check(hyd.steps.length >= 1 && hyd.treq > 2 && texLines(html).some((t) => t.startsWith("t_{\\text{hyd}} = \\dfrac{G'_{\\text{erf}}}{\\gamma'} = "))
      && !/Warum stückweise\?/.test(html) && !/reichen noch nicht/.test(html), 'erforderliche Tiefe im einheitlichen Boden: t_hyd = G′_erf / γ′ (nicht „schichtweise“)'));
    const merged = mergeByWeight([{ top: 6, bottom: 8, h: 2, gammaEff: 10, G: 20, nr: 1 }, { top: 8, bottom: 9.5, h: 1.5, gammaEff: 10, G: 15, nr: 1, reached: true, continued: true }, { top: 9.5, bottom: 10, h: 0.5, gammaEff: 8, G: 4, nr: 2 }]);
    audit.push(check(merged.length === 2 && merged[0].bottom === 9.5 && merged[0].h === 3.5 && merged[0].G === 35 && merged[0].continued && merged[1].gammaEff === 8, 'mergeByWeight: gleiche γ′ nacheinander werden ein Stück'));
    // B7: GWS auf der Fallgrenze
    audit.push(check(short.sheet.warnings.some((w) => w.code === 'spCaseNearBoundary') && /Fallgrenze/.test(givenText(stepHtml(html, 'Grundwasserfall'))), 'Grundwasserfall: Hinweis bei GWS auf der Fallgrenze'));
  }
  {
    // geneigtes Gelände (β, β_p ≠ 0): der Boden passt, Kap. 8 gilt trotzdem nicht – Text, Skizze, Schluss sagen es
    const tiltRun = sheetRun(sheetModel('spundwand-anker', { beta: -10, betaP: -10 }));
    const tiltHtml = tiltRun.render('explain', 1).html;
    const tiltSoil = stepHtml(tiltHtml, 'Boden und Voraussetzungen (Kap. 8)');
    audit.push(check(tiltRun.sheet.soil && !/Kap\. 8 ist anwendbar/.test(tiltSoil) && /Der Boden passt/.test(tiltSoil) && /Kap\. 8 ist hier trotzdem nicht anwendbar/.test(tiltSoil),
      'geneigtes Gelände: „Der Boden passt“, aber „Kap. 8 ist hier trotzdem nicht anwendbar“ (nicht „Kap. 8 ist anwendbar“)'));
    audit.push(check(/<g data-sk="tilt"/.test(tiltSoil) && /β = −10°/.test(tiltSoil) && /data-sk="tilt"><p class="sol-note sol-given">/.test(tiltSoil),
      'geneigtes Gelände: System-Skizze zeigt die Neigung rot (β = −10°), Zeile und Bild verknüpft (data-sk="tilt")'));
    audit.push(check(!/Kap\. 8 ist nicht vollständig/.test(tiltHtml) || /Wand oder Gelände sind geneigt/.test(tiltHtml), 'geneigtes Gelände: Schluss nennt die Neigung als Grund'));
    // A7/B12/B14/B15: geschichteter Boden – kein Grundwasserfall, Tabelle der Stücke, Schluss mit L_hyd
    const html = lay.render('explain', 1).html;
    const names = titles(html).map((t) => t.title);
    audit.push(check(!names.includes('Grundwasserfall') && names[names.length - 1] === 'Massgebende Einbindetiefe' && partKeys(html) === 'sheet,heave,length', `geschichtet: kein Schritt „Grundwasserfall“, Schluss-Schritt (${names.join(' · ')})`));
    const last = stepHtml(html, 'Massgebende Einbindetiefe');
    audit.push(check(texLines(last).some((t) => t.startsWith('L_{\\text{hyd}} = H + t_{\\text{hyd}} = ') && t.includes(fixedUp(lay.sheet.hydraulic.length, 2))) && /Der Boden erfüllt die Voraussetzungen nicht \(Schritt 1\)/.test(last), `geschichtet: Schluss mit L_hyd = H + t_hyd und dem Grund (Verweis auf Schritt 1: ${(last.match(/Voraussetzungen nicht[^<]{0,20}/) || [''])[0]})`));
    audit.push(check(!html.includes('${'), 'kein Platzhalter „${…}“ im Text'));
    audit.push(check(/<p class="sol-note sol-given">Kap\. 8 ist hier nicht anwendbar:<\/p><p class="sol-note sol-given">/.test(html), 'nicht anwendbar: Gründe als eigener Absatz'));
    const two = sheetModel('spundwand-anker', { T: 2, gws: 3 });
    two.layers = [
      { id: 0, side: 'active', h: 7, gamma: 18, phi: 30, c: 0, ME: null },
      { id: 1, side: 'active', h: 8, gamma: 21, phi: 30, c: 0, ME: null },
    ];
    const twoRun = sheetRun(sanitizeModel(two));
    const th = twoRun.render('explain', 1).html;
    const heave = stepHtml(th, 'Hydraulischer Grundbruch');
    const depth = stepHtml(th, 'Erforderliche Einbindetiefe (hydraulischer Grundbruch)');
    audit.push(check(/<tr data-sk="g1"><td>1<\/td><td class="num">0\.00 – 1\.00<\/td><td class="num">8<\/td><td class="num">1\.00<\/td><td class="num">8\.00<\/td><\/tr><tr data-sk="g2">/.test(heave)
      && texLines(heave).some((t) => t.startsWith("G' = \\sum \\gamma'_i \\cdot \\Delta z_i = 8.00 + 11.00 = ")), 'Grundbruch über zwei Böden: Tabelle der Stücke, Summe mit denselben Zahlen'));
    audit.push(check(/class="sol-table gb-sol-heave"/.test(depth) && /Warum stückweise\?/.test(depth) && texLines(depth).some((t) => t.startsWith('t_{\\text{hyd}} = 1.00 + \\dfrac{53.40 - 8.00}{11}')), 'erforderliche Tiefe über zwei Böden: Tabelle und Σ-Formel'));
  }
  {
    // B13: γ′ ≤ 0 – Satz statt „L_Profil = ∞“
    const html = inf.render('exam', 1).html;
    audit.push(check(!texLines(html).some((t) => t.startsWith('L_{\\text{Profil}}')) && /lässt sich der hydraulische Grundbruch nicht nachweisen/.test(givenText(html)), 'T_massg = ∞: Satz, keine Zeile L_Profil = ∞'));
    // B11: H′ = 0 – Hinweis statt einer Kette aus Nullen
    const zero = sheetRun(sheetModel('spundwand-frei', { H: 0.4, T: 1, q: 0 }));
    const zh = zero.render('exam', 1).html;
    audit.push(check(zero.sheet.Hfict === 0 && /Keine Bemessung: L_?erf = 0\.00 m ist nicht länger als die fiktive Höhe H′ = 0\.00 m\. Mit H′ kleiner als H = 0\.4 m gilt T_?erf = L_?erf − H′/.test(givenText(zh).replace(/<[^>]*>/g, '')) && !/0\.00\^3/.test(zh) && !titles(zh).some((t) => t.title === 'Profilvorschlag'), `H′ = 0: Satz „Keine Bemessung“ statt einer Kette aus Nullen (${givenText(zh).replace(/<[^>]*>/g, '').slice(-200)})`));
    // fiktive Wand unter 0.5 m (Prüfrunde 26-12, A33R): eigener Schritt „Fiktive Wand zu niedrig“ mit H′ < 0.5 m, keine
    // falsche Zeile „L_erf ≤ H′“
    const low = sheetRun(sheetModel('spundwand-frei', { H: 0.6, T: 1, q: 0 }));
    const lh = low.render('exam', 1).html;
    audit.push(check(Math.abs(low.sheet.Hfict - 0.1) < 1e-9 && /Fiktive Wand zu niedrig/.test(lh) && !/Länge reicht nicht unter die Sohle/.test(lh) && texLines(lh).some((t) => /^H' = 0\.10/.test(t) && /0\.5/.test(t))
      && !texLines(lh).some((t) => /\\le/.test(t) && /H'/.test(t)) && /fiktive Wand von nur H′ = 0\.1 m/.test(givenText(lh).replace(/<[^>]*>/g, '')),
      'H = 0.6 m, q = 0: Schritt „Fiktive Wand zu niedrig“ mit H′ = 0.10 m < 0.5 m'));
    // L_erf bleibt hergeleitet (Karte, eigene Lösung); H′ knapp unter 0.5 m mit so vielen Stellen, dass es sichtbar darunter liegt (A34R)
    audit.push(check(texLines(lh).some((t) => /^L_\{\\text\{/.test(t) && /\\alpha/.test(t)), 'H′ < 0.5 m: L_erf = γ_G · α · H′ bleibt im Schritt'));
    const edge = sheetRun(sheetModel('spundwand-frei', { H: 0.9, T: 1, q: 1.898 }));
    const eh = edge.render('exam', 1).html;
    audit.push(check(edge.sheet.Hfict < 0.5 && /Fiktive Wand zu niedrig/.test(eh) && texLines(eh).some((t) => /^H' = 0\.4999/.test(t)), `H′ = ${edge.sheet.Hfict}: im Schritt als 0.4999 < 0.5`));
    // 0 Stellen: H′ = 0.1 statt „0“; H′ knapp unter 0.5 (0.49996): abgeschnitten 0.4999 statt „0.5000“ (A35R)
    const d0 = sheetRun(sheetModel('spundwand-frei', { H: 0.6, T: 1, q: 0 }), { decimals: 0 }).render('exam', 1).html;
    audit.push(check(texLines(d0).some((t) => /^H' = 0\.1\b/.test(t)) && !texLines(d0).some((t) => /^H' = 0\\/.test(t) || /^H' = 0 /.test(t)), '0 Stellen: H′ = 0.1 m < 0.5 m'));
    const tight = sheetRun(sheetModel('spundwand-frei', { H: 0.9, T: 1, q: 1.8993 }));
    const th = tight.render('exam', 1).html;
    audit.push(check(tight.sheet.Hfict < 0.5 && tight.sheet.Hfict > 0.49995 && texLines(th).some((t) => /^H' = 0\.4999/.test(t)) && /H′ = 0\.4999 m, niedriger als 0\.5 m/.test(givenText(th).replace(/<[^>]*>/g, '')),
      `H′ = ${tight.sheet.Hfict}: Schritt und Meldung 0.4999`));
    // A36R: L_erf-Zeile, H′-Zeile und Meldung zeigen dieselbe Zahl, auch bei sehr kleinem H′ (nie „0.00“ oder „0 m“)
    for (const [patch, decimals, want] of [[{ H: 0.504, q: 0 }, 2, '0.004'], [{ H: 0.9, q: 1.8993 }, 2, '0.4999'], [{ H: 0.5004, q: 0 }, 2, '0.0004'], [{ H: 0.50003, q: 0 }, 2, '0.00003'],
      [{ H: 0.50003, q: 0 }, 0, '0.00003'], [{ H: 0.5005, q: 0 }, 4, '0.0005'], [{ H: 0.6, q: 0 }, 2, '0.10'], [{ H: 0.75, q: 0 }, 1, '0.25']]) {
      const run = sheetRun(sheetModel('spundwand-frei', { ...patch, T: 1 }), { decimals });
      const step = stepHtml(run.render('exam', 1).html, 'Fiktive Wand zu niedrig');
      const lines = texLines(step);
      const inL = (lines.map((t) => t.match(/^L_\{\\text\{erf\}\} = .* = [\d.]+ \\cdot [\d.]+ \\cdot ([\d.]+) (?:=|\\approx)/)).find(Boolean) || [])[1];
      const inH = (lines.map((t) => t.match(/^H' = ([\d.]+)\\,/)).find(Boolean) || [])[1];
      const told = (givenText(step).replace(/<[^>]*>/g, '').match(/fiktive Wand von nur H′ = ([\d.]+) m/) || [])[1];
      audit.push(check(inL === want && inH === want && Number(told) === Number(want), `H = ${patch.H} m, q = ${patch.q}, ${decimals} Stellen: H′ = ${want} in L_erf-Zeile (${inL}), H′-Zeile (${inH}) und Meldung (${told})`));
    }
    // B4: kein Profil reicht
    const big = sheetRun(sheetModel('spundwand-anker', { H: 14, T: 10 }, { coefBeta: 0.9 }));
    const bh = stepHtml(big.render('exam', 1).html, 'Profilvorschlag');
    const none = ['S240', 'S270', 'S355'].every((steel) => !big.sheet.profiles.some((p) => p.steel === steel && p.name));
    audit.push(check(none && /kein Profil reicht/.test(bh) && /höhere Stahlsorte wählen, die Wand zusätzlich verankern oder abstützen/.test(givenText(bh)) && !/sol-details/.test(bh), 'kein Profil reicht: Hinweis, was zu tun ist; keine leere Reihen-Tabelle'));
    // B10: T überall mit denselben Stellen
    const longT = sheetRun(sheetModel('spundwand-anker', { T: 3.333 }));
    audit.push(check(texLines(longT.render('exam', 1).html).some((t) => t.startsWith("G' = (\\gamma - \\gamma_w) \\cdot T = (20 - 10) \\cdot 3.333")), 'T = 3.333 m: auch im Grundbruch mit drei Stellen'));
    // ohne Beiwerte: Schluss-Schritt sagt, was fehlt
    const mh = missing.render('exam', 1).html;
    audit.push(check(/Der Beiwert α ist noch nicht eingegeben/.test(givenText(mh)) && titles(mh).some((t) => t.title === 'Massgebende Einbindetiefe'), 'ohne Beiwerte: Schluss-Schritt nennt den Grund'));
  }
  {
    setLanguage('en', { store: false });
    const en = anchor.render('explain', 1).html;
    audit.push(check(en.includes('<b class="gb-case-tag">Case 3</b>') &&en.includes('\\sigma_{\\text{allow}}') && !en.includes('\\sigma_{\\text{lim}}') && /(head projection u above ground plus )?the wall height H plus this depth/.test(en) && /α gives the required wall length/.test(en)
      && /the base heaves and fails/.test(en) && /p = q = 10 kN\/m² \(surcharge on the ground\)/.test(en) && en.includes('z_{\\text{GWL}}'), 'englisch: Case 3, σ_allow, z_GWL, head projection, „α gives …“'));
    setLanguage('de', { store: false });
  }
  {
    // A1: Ergebniskarte und Kopfzeile mit denselben Zeichen wie der Lösungsweg
    const m = sheetModel('spundwand-anker');
    const card = sheetHtml(anchor.sheet, { decimals: 2, T: m.T });
    const head = statusOf(m, { ep: anchor.ep, sheet: anchor.sheet, crashed: [] }, { earth: true, sheet: true, wall: true }).html;
    audit.push(check(card.includes('L<sub>erf</sub>') && card.includes('T<sub>erf</sub>') && card.includes('t<sub>hyd</sub>') && card.includes(`T<sub>massg</sub> = ${fixed(anchor.sheet.Tgov, 2)} m`) && card.includes(`L<sub>Profil</sub> = ${fixed(anchor.sheet.length, 2)} m`) && !/Wandlänge/.test(card),
      'Ergebniskarte: L_erf, T_erf, t_hyd, T_massg, L_Profil'));
    audit.push(check(head.includes(`L<sub>Profil</sub> = ${fixed(anchor.sheet.length, 2)} m`) && head.includes(`T<sub>massg</sub> = ${fixed(anchor.sheet.Tgov, 2)} m`), 'Kopfzeile: L_Profil und T_massg'));
  }
  {
    // Prüfung 07.12.2026: Beiwerte mit Endnullen wie in der Tabelle (α 2, β und δ 3 Stellen, längere Eingaben
    // ungerundet), Länge allein aus dem Grundbruch L_hyd in Karte und Schritt, „Tabelle Kap. 8“ statt „deiner Tabelle“
    audit.push(check(coefNum('alpha', 2.1) === '2.10' && coefNum('alpha', 2) === '2.00' && coefNum('beta', 0.5) === '0.500' && coefNum('delta', 0.17) === '0.170'
      && coefNum('alpha', 1.375) === '1.375' && atLeast(2.1, 2) === '2.10' && atLeast(0.1375, 3) === '0.1375' && atLeast(-1.5, 2) === '−1.50',
    'Beiwerte mit Endnullen: 2.10, 0.500, 0.170; längere Eingaben bleiben'));
    const tab = sheetRun(sheetModel('spundwand-anker', {}, {}, { table: true }));
    const k = tab.sheet.coef;
    const html = tab.render('exam', 1).html;
    const lines = texLines(html).join('\n');
    const hyd = tab.sheet.hydraulic;
    const card = sheetHtml(tab.sheet, { decimals: 2, T: tab.sheet.T });
    // die abgelesenen Werte stehen in einer Zeile sol-res gb-res-given (nicht in texLines)
    const plainHtml = unescape(html);
    audit.push(check(k.source === 'table' && plainHtml.includes(`\\alpha = ${k.alpha.toFixed(2)}`) && plainHtml.includes(`\\beta = ${k.beta.toFixed(3)}`)
      && card.includes(k.alpha.toFixed(2)) && card.includes(k.beta.toFixed(3)),
    'Tabellenwerte im Lösungsweg und in der Karte mit Endnullen'));
    audit.push(check(hyd.needed && Number.isFinite(hyd.length) && Number.isFinite(tab.sheet.Treq) && lines.includes('L_{\\text{hyd}} = H + t_{\\text{hyd}}')
      && lines.includes(fixed(hyd.length, 2)) && card.includes('L<sub>hyd</sub>') && card.includes(fixed(hyd.length, 2)),
    `Länge allein aus dem Grundbruch L_hyd = ${fixed(hyd.length, 2)} m in Schritt und Karte`));
    audit.push(check(!/deiner Tabelle|your table/.test(tab.render('explain', 1).html), 'Kein „deiner Tabelle“ mehr (Tabelle Kap. 8 im Web)'));
  }
  groups.push({ title: 'Lösungsweg Spundwand: Befunde der Prüfung vom 06.12.2026', checks: audit });

  // Fable-Prüfung O7: In der Übersicht hat jeder Schritt ein Ergebnis neben dem Titel (eine .sol-res-Zeile) – auch
  // Boden, Beiwerte, Profilvorschlag und ein entfallender Grundbruch; der Profilvorschlag trägt ein Urteil
  const overview = [];
  {
    const sections = (html) => html.split('<section class="sol-step">').slice(1);
    const full = anchor.render('overview', 1).html;
    overview.push(check(sections(full).length >= 10 && sections(full).every((s) => s.includes('class="sol-res')), 'verankert: jeder Schritt hat eine Ergebniszeile'));
    overview.push(check(full.includes('<b class="gb-case-tag">Kap. 8 anwendbar</b>') && full.includes('<div class="sol-res gb-res-given"><code>\\alpha = 1.37,\\qquad \\beta = 0.183'), 'Boden: „Kap. 8 anwendbar“; Beiwerte als Ergebnis in Textfarbe'));
    const best = ['S240', 'S270', 'S355'].map((steel) => anchor.sheet.profiles.filter((p) => p.steel === steel && p.name)).filter((list) => list.length);
    const picks = full.match(/<div class="sol-res gb-res-text gb-res-picks" data-verdict="(ok|bad)">([\s\S]*?)<\/div>/);
    overview.push(check(picks && picks[1] === 'ok' && (picks[2].match(/class="gb-pick"/g) || []).length === best.length && !full.includes('W_{\\text{erf},\\,S'), 'Profilvorschlag: gewähltes Profil je Stahlsorte mit Urteil; Stahlsorte im Index aufrecht'));
    const dry = sheetRun(sheetModel('spundwand-frei', { gws: null })).render('overview', 1).html;
    overview.push(check(sections(dry).every((s) => s.includes('class="sol-res')) && dry.includes('<b class="gb-case-tag">Nachweis entfällt</b> <span class="gb-case-what">kein Grundwasser</span>'), 'ohne Grundwasser: „Nachweis entfällt“ als Ergebnis'));
    const ly = lay.render('overview', 1).html;
    overview.push(check(ly.includes('<b class="gb-case-tag is-bad">Kap. 8 nicht anwendbar</b> <span class="gb-case-what">Boden nicht einheitlich</span>'), 'geschichtet: rote Marke „Kap. 8 nicht anwendbar“ mit Grund'));
    const mh = missing.render('overview', 1).html;
    const oa = onlyAlpha.render('overview', 1).html;
    overview.push(check(mh.includes('<b class="gb-case-tag is-bad">α, β und δ fehlen</b>') && oa.includes('<b class="gb-case-tag is-bad">β fehlt</b>'), 'fehlende Beiwerte: rote Marke „… fehlt/fehlen“'));
    setLanguage('en', { store: false });
    const en = anchor.render('overview', 1).html;
    overview.push(check(en.includes('Chapter 8 applies') && /class="gb-pick"/.test(en) && !/Kap\. 8|entfällt|fehlt/.test(en), 'englisch: „Chapter 8 applies“, Profile, keine deutschen Marken'));
    setLanguage('de', { store: false });
  }
  groups.push({ title: 'Lösungsweg Spundwand: Ergebnis jedes Schritts in der Übersicht (Fable O7)', checks: overview });
  return groups;
}

// ---------- Stützmauer ----------

function wallModel(wallPatch = {}, patch = {}, layerPatch = null) {
  const ex = EXAMPLES.find((e) => e.id === 'stuetzmauer');
  const model = sanitizeModel(clone(ex.model));
  Object.assign(model.wall, wallPatch);
  Object.assign(model, patch);
  if (layerPatch) layerPatch(model.layers);
  return model;
}

function wallRun(model, { options = {}, decimals = 2, ep: epOverride } = {}) {
  const ep = epOverride !== undefined ? epOverride : computeEarthPressure(model, wallEarthPressureOptions(model));
  const wall = computeWall(model, ep, options);
  return { ep, wall, render: (mode, start) => wallSolution(model, ep, wall, { mode, decimals, start }) };
}

function wallValues(wall, d = 2) {
  const m = Math.max(2, d);
  const m3 = Math.max(3, d);
  return (html) => {
    const list = [];
    const add = (label, lhs, value, digits = d, index = 0) => {
      if (typeof value === 'number' && Number.isFinite(value)) list.push([label, shownValues(html, lhs)[index], fixed(value, digits)]);
    };
    // Flächen: so viele Stellen, wie das Gewicht braucht (m oder eine mehr)
    const area = (label, lhs, value) => add(label, lhs, value, Math.max(m, (String(shownValues(html, lhs)[0]).split('.')[1] || '').length));
    const g = wall.geometry;
    add('b', 'b', g.b, m);
    add('D', 'D', g.D, m);
    add('T', 'T', g.T, m);
    // neue Formen: geneigte Sohle (Δh_s, D_R, b′), Schubnocke (T_N, A_N, x_N)
    const inclined = g.drop > 0;
    if (inclined) {
      add('Δh_s', '\\Delta h_s', g.drop, m3);
      add('D_R', 'D_R', g.D + g.drop, m3);
      add("b'", "b'", g.bSlope, m3);
    }
    if (g.key) {
      if (Number.isFinite(g.H)) add('T_N', 'T_N', g.T + g.key.low, m3);
      area('A_N', 'A_N', wall.bodies.key.A);
      add('x_N', 'x_N', wall.bodies.key.xs, m3);
      add('y_N', 'y_N', wall.bodies.key.ys, m3);
    }
    add('y_F', 'y_F', wall.bodies.footing.ys, m3);
    add('y_W', 'y_W', wall.bodies.wall.ys, m3);
    area('A_F', 'A_F', wall.bodies.footing.A);
    add('x_F', 'x_F', wall.bodies.footing.xs, m3);
    area('A_W', 'A_W', wall.bodies.wall.A);
    add('x_W', 'x_W', wall.bodies.wall.xs, m3);
    area('A', 'A', wall.bodies.total.A);
    add('x_Mauer', 'x_{\\text{Mauer}}', wall.bodies.total.xs, m3);
    add('G_Mauer', 'G_{\\text{Mauer}}', wall.bodies.total.G, d);
    if (wall.earthLoads && wall.earthLoads.total) {
      add('G_Erde', 'G_{\\text{Erde}}', wall.earthLoads.total.G, d);
      add('x_Erde', 'x_{\\text{Erde}}', wall.earthLoads.total.xs, m3);
    }
    if (wall.surcharge && wall.surcharge.G > 0) {
      add('G_q', 'G_q', wall.surcharge.G, d);
      add('x_q', 'x_q', wall.surcharge.x, m3);
    }
    // Sohlwasserdruck (eigener Schritt vor den Momenten): u an Spornspitze und Ferse, U und seine Lage x_U
    const u = wall.uplift;
    if (u) {
      add('u_Sp', 'u_{\\text{Sp}}', u.uToe, d);
      add('u_F', 'u_{\\text{F}}', u.uHeel, d);
      add('U', 'U', u.U, d);
      add('x_U', wall.geometry.soleAngle > 0 ? "x'_U" : 'x_U', u.s, m3);
    }
    // Schritt „Anhebender Erddruck“ (Entscheide 28.12.2026): E_av und M_av um die Kippachse, Bemessungswerte in Kippen und Gleiten
    if (wall.vertical && wall.vertical.lift) {
      const v = wall.vertical;
      add('E_av', v.items.some((item) => item.group === 'w') ? 'E_{\\text{av,ges}}' : 'E_{\\text{av}}', v.V, d);
      add('M_av', 'M_{\\text{av}}', v.M - v.V * wall.axis.x, d);
      if (wall.tipping && wall.tipping.lift && !(wall.tipping.lift.raw < 0)) add('M_av,d', 'M_{\\text{av},d}', wall.tipping.lift.design, d);
      if (wall.sliding && wall.sliding.lift && !(wall.sliding.lift.raw < 0)) add('E_av,d', 'E_{\\text{av},d}', wall.sliding.lift.design, d);
    }
    if (wall.moments) {
      add('ΣM_stb', '\\Sigma M_{\\text{stb}}', wall.moments.sums.stabRaw, d);
      add('ΣM_dst', '\\Sigma M_{\\text{dst}}', wall.moments.sums.driveRaw, d);
      if (wall.moments.sums.passiveRaw > 0 || (wall.moments.signed && wall.moments.rows.some((r) => r.use === 'passive'))) add('ΣM_p', '\\Sigma M_{\\text{p}}', wall.moments.sums.passiveRaw, d);
      if (wall.moments.sums.cohesionRaw > 0) add('ΣM_c', '\\Sigma M_{\\text{c}}', wall.moments.sums.cohesionRaw, d);
    }
    const t = wall.tipping;
    if (t) {
      add('M_stb,d', 'M_{\\text{stb},d}', t.MstabDesign, d);
      add('M_dst,d', 'M_{\\text{dst},d}', t.MdriveDesign, d);
      if (t.noDrive) list.push(['F_K', result(html, 'F_K'), '\\infty']);
      else list.push(['F_K', result(html, 'F_K'), fixed(t.S, Math.max(m, (result(html, 'F_K') || '').split('.')[1]?.length || 0))]);
    }
    // Zeilen mit gleichem Zeichen in Gleiten, tieferer Fuge und Sohldruck (mit und ohne q): laufender Zähler je Zeichen
    const seen = {};
    const nx = (lhs) => {
      const i = seen[lhs] || 0;
      seen[lhs] = i + 1;
      return i;
    };
    const s = wall.sliding;
    if (s) {
      if (s.inclined) {
        add('V (Gleiten)', 'V', s.N, d, nx('V'));
        add('V_d (Gleiten)', 'V_d', s.Nd, d, nx('V_d')); // γ_G = 0.8 auf der Eigenlast (Prüfrunde 26-12)
        add('H_d', 'H_d', s.Hd, d, nx('H_d'));
        add('H (Gleiten)', 'H_k', s.Hk, d, nx('H_k'));
        add("N' (Gleiten)", "N'", s.Nnormal, d, nx("N'"));
        add('T_d', 'T_d', s.Td, d, nx('T_d'));
      } else {
        add('N (Gleiten)', 'N', s.N, d, nx('N'));
        add('N_d (Gleiten)', 'N_d', s.Nd, d, nx('N_d')); // γ_G = 0.8 auf der Eigenlast (Prüfrunde 26-12)
        if (s.U > 0 || (s.lift && s.lift.design > 0)) add("N' (Gleiten)", "N'", s.Nnormal, d, nx("N'"));
        add('H_d', 'H_d', s.denominator, d, nx('H_d'));
      }
      // Kohäsion nur auf der gedrückten Breite: e (und x_R, b_c) aus den Lasten des Gleitens
      const cw = s.cohesionWidth;
      if (cw && s.cohesionUsed && s.sole.c > 0 && Number.isFinite(cw.e)) {
        if (cw.full) add('e_G (Kohäsion)', 'e_{\\text{G}}', cw.e, m3);
        else {
          add('x_R,G (Kohäsion)', s.inclined ? "x'_{R,\\text{G}}" : 'x_{R,\\text{G}}', cw.xR, m3);
          add('e_G (Kohäsion)', 'e_{\\text{G}}', cw.e, m3);
          add('b_c', 'b_c', cw.L, m3);
        }
      }
      add('R_d', 'R_d', s.numerator, d, nx('R_d'));
      if (s.trivial) list.push(['F_G', result(html, 'F_G'), '\\infty']);
      else list.push(['F_G', result(html, 'F_G'), fixed(s.F, Math.max(m, (result(html, 'F_G') || '').split('.')[1]?.length || 0))]);
      // tiefere Fuge unter der Schubnocke
      const k = s.deep;
      if (k && !k.skipped) {
        add('V (Fuge)', 'V', k.V, d, nx('V'));
        add('V_d (Fuge)', 'V_d', k.Vd, d, nx('V_d'));
        add('H (Fuge)', 'H_k', k.H, d, nx('H_k'));
        add('H_d (Fuge)', 'H_d', k.Hd, d, nx('H_d'));
        add("N' (Fuge)", "N'", k.N, d, nx("N'"));
        add('T_d (Fuge)', 'T_d', k.Td, d, nx('T_d'));
        add('R_d (Fuge)', 'R_d', k.Rd, d, nx('R_d'));
        add('G_K', 'G_K', k.Gwedge, d);
        if (k.Rcohesion > 0) add('l', 'l', k.l, m3); // nur mit Kohäsion gebraucht
      }
    }
    const eav = wall.soilPressureEav; // Sätze ohne und mit E_av (Entscheide 28.12.2026); oben steht immer der ohne E_av
    const top = eav ? eav.without : wall.soilPressure;
    // ausführlich steht der Fall mit der Auflast (soilPressure.cases.withQ), kurz danach der ohne q
    const sp = top && top.cases ? top.cases.withQ : top;
    const spU = sp && sp.U > 0;
    const spCase = (c, first) => {
      if (c.inclined) {
        add('V_S', 'V_S', c.V, d, nx('V_S'));
        if (Number.isFinite(c.M)) {
          add('H', 'H_k', c.H, d, nx('H_k'));
          add("N'_S", "N'_S", c.N, d, nx("N'_S"));
          if (first) add("b' (Sohldruck)", "b'", c.b, m3, 1);
        }
      } else if (spU) {
        add('V_S', 'V_S', c.V, d, nx('V_S'));
        add('N_S', 'N_S', c.N, d, nx('N_S'));
      } else add('N_S', 'N_S', c.N, d, nx('N_S'));
      if (Number.isFinite(c.M)) {
        add('M_V', 'M_V', c.Mv.total, d, nx('M_V'));
        add('M_H', 'M_H', c.Mh, d, nx('M_H'));
        if (spU) add('M_U', 'M_U', c.MU, d, nx('M_U'));
        const xs = c.inclined ? "x'_R" : 'x_R';
        add(xs, xs, c.xR, m3, nx(xs));
        add('e', 'e', c.e, m3, nx('e'));
        nx('e'); // Urteilszeile e ≤ b/6, e > b/6 bzw. (Resultierende ausserhalb) e ≥ b/2
      }
    };
    if (sp && t) {
      spCase(sp, true);
      if (sp.valid) {
        add('σ_max', '\\sigma_{\\max}', sp.sigmaMax, d);
        if (sp.inCore) {
          add('σ_m', '\\sigma_m', sp.sigmaMean, d);
          add('σ_min', '\\sigma_{\\min}', sp.sigmaMin, d);
        } else {
          add('a_R', 'a_R', sp.a, m3);
          add('b_Druck', 'b_{\\text{Druck}}', sp.bContact, m3);
        }
      }
      // ohne die veränderliche Auflast: dieselben Zeilen kurz (die Zeilen V/N, M_V, x_R, e folgen in derselben Reihenfolge)
      if (top.cases && Number.isFinite(sp.M)) {
        const c0 = top.cases.withoutQ;
        spCase(c0, false);
        if (c0.valid) {
          add('σ_max (ohne q)', '\\sigma_{\\max}', c0.sigmaMax, d, 1);
          if (c0.inCore) add('σ_min (ohne q)', '\\sigma_{\\min}', c0.sigmaMin, d, 1);
        }
      }
      // mit E_av: beide Fälle, wenn er die Ausmitte vergrössert, sonst nur der mit dem grössten Druck
      if (eav && (eav.applied || eav.larger) && Number.isFinite(sp.M) && sp.valid && (!top.cases || top.cases.withoutQ.valid)) {
        const more = eav.with.cases ? (eav.applied ? ['withQ', 'withoutQ'] : [eav.with.sigmaCase]).map((key) => eav.with.cases[key]) : [eav.with];
        const first = top.cases ? 2 : 1;
        more.forEach((c, i) => {
          if (c.inclined || spU) add('V_S (mit E_av)', 'V_S', c.V, d, nx('V_S'));
          const NS = c.inclined ? "N'_S" : 'N_S';
          add(`${NS} (mit E_av)`, NS, c.N, d, nx(NS));
          const xs = c.inclined ? "x'_R" : 'x_R';
          add(`${xs} (mit E_av)`, xs, c.xR, m3, nx(xs));
          add('e (mit E_av)', 'e', c.e, m3, nx('e'));
          nx('e');
          if (c.valid) add('σ_max (mit E_av)', '\\sigma_{\\max}', c.sigmaMax, d, first + i);
        });
      }
    }
    const set = wall.settlement;
    if (set) {
      add('M_E,m', 'M_{E,m}', set.MEm, d);
      add('s', 's', set.sCm, d);
    }
    return list;
  };
}

// Neue Mauerformen (schräge Krone, geneigte Sohle, Schubnocke): jeder Schritt rechnet sie vor – kein Platzhalter mehr
function newShapeGroup(cases) {
  const checks = [];
  setLanguage('de', { store: false });
  const runOf = (name) => cases.find((c) => c[0] === name)[1];
  const html = (name, mode = 'overview') => runOf(name).render(mode, 1).html;
  const eqsOf = (text) => texLines(text);
  const names = cases.map((c) => c[0]).filter((n) => /schräge Krone|geneigte Sohle|Schubnocke|neuen Formen/.test(n));
  checks.push(check(names.length >= 12 && names.every((n) => runOf(n).wall.geometry.special && !/noch nicht Schritt für Schritt|Besondere Mauerform|Ergebnisse der Nachweise/.test(html(n, 'explain'))),
    `neue Formen: kein Platzhalter mehr, alle Schritte (${names.length} Fälle)`));
  checks.push(check(names.every((n) => runOf(n).render('overview', 1).steps >= 8), 'neue Formen: mindestens acht Schritte je Fall'));
  {
    // schräge Krone: Dreieck „Krone“ in der Tabelle der Wand, Summe = Rechenkern (wallValues prüft A_W, x_W, y_W)
    const text = html('schräge Krone');
    const wall = runOf('schräge Krone').wall;
    const row = (text.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*Krone, Dreieck[\s\S]*?<\/tr>/) || [''])[0];
    const dh = Math.abs(wall.geometry.crownDrop);
    checks.push(check(row.includes(`· ${fixed(dh, 2)}`) && text.includes('Δh<sub>K</sub> = 0.15 m') && text.includes('data-sk="crown"') && text.includes('Schräge Krone: Ein waagrechter Schnitt'),
      'schräge Krone: Δh_K in Schritt 1, Teilfläche „Krone, Dreieck“ mit der Höhe Δh_K'));
    const up = html('schräge Krone, luftseitig höher');
    checks.push(check(up.includes('höher als die erdseitige') && /Krone, Dreieck/.test(up) && !up.includes('aus den Eckpunkten'), 'schräge Krone (luftseitig höher): Text und Teilfläche'));
    checks.push(check(!html('Beispiel').includes('Krone, Dreieck') && !html('Beispiel').includes('Sohlkeil'), 'gewöhnliche Form: keine Teilflächen der neuen Formen'));
  }
  {
    // geneigte Sohle: Δh_s, D_R, b′; Sohlkeil; Gleiten in der schiefen Fuge; Sohldruck auf b′
    const run = runOf('geneigte Sohle');
    const text = html('geneigte Sohle');
    const eqs = eqsOf(text);
    const s = run.wall.sliding;
    checks.push(check(eqs.some((t) => t.startsWith('\\Delta h_s = b \\cdot \\tan \\alpha_s')) && eqs.some((t) => t.startsWith('D_R = D + \\Delta h_s')) && eqs.some((t) => t.startsWith("b' = \\dfrac{b}{\\cos \\alpha_s}"))
      && text.includes('α<sub>s</sub> = 8°') && ['drop', 'D_R'].every((id) => text.includes(`data-sk="${id}"`)), 'geneigte Sohle: Δh_s, D_R und b′ in Schritt 1 hergeleitet'));
    const wedge = (text.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*Sohlkeil, Dreieck[\s\S]*?<\/tr>/) || [''])[0];
    checks.push(check(wedge.includes('−') && text.includes('Der Sohlkeil liegt unter y = 0'), 'geneigte Sohle: Sohlkeil als Dreieck mit negativem y_i'));
    // Prüfrunde 26-12: γ_G = 0.8 auf der Eigenlast (V_d = γ_G·V in N′ und T_d), kein Faktor mehr vor N′·tan φ
    checks.push(check(s.inclined && !s.trivial && eqs.some((t) => t.startsWith('V = G_{\\text{Mauer}}')) && eqs.some((t) => t.startsWith('V_d = \\gamma_{G,\\text{stb}} \\cdot V = 0.8 \\cdot '))
      && eqs.some((t) => t.startsWith("N' = V_d \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s"))
      && eqs.some((t) => t.startsWith('H_k = H_{\\text{dst}}')) && text.includes('N′ rechnet mit dem charakteristischen H<sub>k</sub>: Der Teilsicherheitsbeiwert erhöht nur die treibende Kraft')
      && eqs.some((t) => t.startsWith('T_d = H_d \\cdot \\cos \\alpha_s - V_d \\cdot \\sin \\alpha_s')) && eqs.some((t) => t.startsWith("R_d = N' \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}"))
      && !eqs.some((t) => t.startsWith("R_d = 0.8")) && text.includes('Fester Faktor: γ<sub>G,stb</sub> = 0.8 auf der Eigenlast (Gleiten)')
      && eqs.some((t) => t.startsWith('F_G = \\dfrac{R_d}{T_d}')) && !eqs.some((t) => t.startsWith('N = ')) && ['V', 'T_d', 'N', 'H_d', 'R_d'].every((id) => new RegExp(`data-sk="[^"]*\\b${id}\\b`).test(text)),
    'geneigte Sohle: Gleiten mit V, V_d = γ_G·V, H → N′ (H charakteristisch, Satz zum Teilsicherheitsbeiwert), H_d → T_d und F_G = R_d / T_d'));
    const order = ['H_d =', 'H_k =', "N' =", 'T_d =', 'R_d ='].map((p) => eqs.findIndex((t) => t.startsWith(p)));
    checks.push(check(order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1])), 'geneigte Sohle: Reihenfolge H_d → H → N′ → T_d → R_d'));
    checks.push(check(eqs.some((t) => t.startsWith("N'_S = V_S \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s")) && eqs.some((t) => t.startsWith("x'_R = \\dfrac{M_V + M_H}{N'_S}"))
      && eqs.some((t) => t.startsWith("\\sigma_m = \\dfrac{N'_S}{b'}")) && eqs.some((t) => t.startsWith('H_k = H_{\\text{dst}}')) && !eqs.some((t) => t.startsWith('x_R = ')),
    'geneigte Sohle: Sohldruck mit N′_S auf b′, x′_R entlang der Sohle'));
    const bad = runOf('geneigte Sohle, Gleiten nicht erfüllt');
    checks.push(check(!bad.wall.sliding.ok && html('geneigte Sohle, Gleiten nicht erfüllt').includes('Der Widerstand in der geneigten Sohle reicht nicht') && bad.wall.soilPressure.gaping
      && eqsOf(html('geneigte Sohle, Gleiten nicht erfüllt')).some((t) => t.startsWith("a_R = \\dfrac{b'}{2} - e")), 'geneigte Sohle: Gleiten nicht erfüllt, klaffende Fuge mit b′'));
    // Prüfrunde 26-12: mit V_d = 0.8·V in T_d bleibt bei α_s = 8° ein kleiner Schub (T_d > 0); T_d ≤ 0 hier mit α_s = 10°
    const all = runOf('alle neuen Formen, Sohle 10°');
    const allText = html('alle neuen Formen, Sohle 10°');
    checks.push(check(all.wall.sliding.trivial && all.wall.sliding.Td <= 0 && allText.includes('T<sub>d</sub> ≤ 0') && eqsOf(allText).some((t) => t.startsWith('F_G = ') && t.includes('\\infty')),
      'geneigte Sohle: T_d ≤ 0 → F_G = ∞ mit Begründung'));
    const coh = eqsOf(html('geneigte Sohle, Sohlkohäsion'));
    checks.push(check(runOf('geneigte Sohle, Sohlkohäsion').wall.sliding.Rcohesion > 0 && coh.some((t) => t.startsWith('R_d =') && t.includes("\\dfrac{c}{\\gamma_c} \\cdot b'")), 'geneigte Sohle: Sohlkohäsion auf der schiefen Länge b′'));
    const axis = html('geneigte Sohle, Kippachse Wand rechts');
    const aw = runOf('geneigte Sohle, Kippachse Wand rechts').wall;
    checks.push(check(aw.axis.y < 0 && eqsOf(axis).some((t) => t.startsWith('y_K = -x_K \\cdot \\tan \\alpha_s')) && axis.includes('y − y<sub>K</sub> mit y = D − z') && axis.includes(`y<sub>K</sub> = ${fixed(aw.axis.y, 3).replace('-', '−')} m`),
      'geneigte Sohle, Kippachse nicht am Sporn: y_K hergeleitet, Hebel y − y_K mit y = D − z'));
    const set = html('geneigte Sohle, Setzung');
    checks.push(check(runOf('geneigte Sohle, Setzung').wall.settlement && set.includes('ab der mittleren Tiefe der Sohle') && eqsOf(set).some((t) => t.includes("B = b'")), 'geneigte Sohle: Setzung mit B = b′ ab der mittleren Sohltiefe'));
  }
  {
    // Schubnocke: eigener Schritt, T_N, Gewicht der Nocke in A und im Schwerpunkt
    const text = html('Schubnocke');
    const eqs = eqsOf(text);
    const list = titles(text).map((t) => t.title.replace(/Skizze$/, ''));
    checks.push(check(list.includes('Schubnocke: Fläche und Schwerpunkt') && list.indexOf('Schubnocke: Fläche und Schwerpunkt') === list.findIndex((t) => t.startsWith('Wand')) + 1
      && eqs.some((t) => t.startsWith('A_N = b_N \\cdot t_N')) && eqs.some((t) => t.startsWith('x_N = a_N + \\dfrac{b_N}{2}')) && eqs.some((t) => t.startsWith('y_N = -\\dfrac{t_N}{2}')),
    'Schubnocke: eigener Schritt nach der Wand mit A_N, x_N, y_N'));
    checks.push(check(eqs.some((t) => t.startsWith('A = A_F + A_W + A_N')) && eqs.some((t) => t.includes('A_N \\cdot x_N')) && eqs.some((t) => t.startsWith('T_N = T + t_N')) && text.includes('Der Erdwiderstand E<sub>ph</sub> reicht bis zur Unterkante der Nocke')
      && ['T_N', 'S_N'].every((id) => new RegExp(`data-sk="[^"]*\\b${id}\\b`).test(text)), 'Schubnocke: T_N, Eigengewicht mit A_N, Hinweis beim Gleiten'));
    checks.push(check(!titles(html('Beispiel')).some((t) => /Schubnocke/.test(t.title)) && eqsOf(html('Beispiel')).some((t) => t.startsWith('A = A_F + A_W =')), 'gewöhnliche Form: kein Nocken-Schritt, A = A_F + A_W'));
    const incl = eqsOf(allTextOf());
    function allTextOf() { return html('alle neuen Formen'); }
    checks.push(check(incl.some((t) => t.startsWith('T_N = T + a_N \\cdot \\tan \\alpha_s + t_N')) && incl.some((t) => t.startsWith('y_N = -x_N \\cdot \\tan \\alpha_s - \\dfrac{t_N}{2}')), 'Schubnocke unter geneigter Sohle: T_N und y_N mit tan α_s'));
  }
  {
    // Momente: Anteile unter der Kippachse mit negativem Hebel, in ihrer Summe mit Minus
    for (const name of ['alle neuen Formen', 'alle neuen Formen, Grundwasser', 'Schubnocke vorn, H = 5']) {
      const wall = runOf(name).wall;
      const text = html(name);
      const contrary = wall.moments.rows.filter((r) => r.kind === 'pressure' && ((r.use === 'drive' && r.M > 0) || (r.use === 'passive' && r.M < 0)));
      const rows = [...text.matchAll(/<tr[^>]* data-sk="([^"]+)">[\s\S]*?<\/tr>/g)].filter((r) => /unter der Kippachse/.test(r[0]));
      const cellsOk = rows.every((r) => /<td class="num">−\d+\.\d{3}<\/td>/.test(r[0]));
      const turnOk = rows.length === contrary.length && rows.every((r, i) => r[0].includes(contrary[i].M >= 0 ? '↻' : '↺'));
      const dst = eqsOf(text).find((t) => t.startsWith('\\Sigma M_{\\text{dst}} = ')) || '';
      const driveContrary = contrary.some((r) => r.use === 'drive');
      checks.push(check(wall.moments.signed && contrary.length > 0 && cellsOk && turnOk && (!driveContrary || dst.includes(' - ')) && text.includes('Anteile unter der Kippachse stehen in ihrer Summe mit Minus'),
        `${name}: ${contrary.length} Anteil(e) unter der Kippachse mit negativem Hebel, Drehsinn und Minus in der Summe`));
    }
    const all = html('alle neuen Formen');
    // Prüfrunde 26-12: mit Schubnocke zählt der Erdwiderstand beim Kippen mit seinem Vorzeichen (kein max(0, …)); der Text sagt,
    // welcher Teil hält und welcher kippt, und F_K rechnet mit ΣM_p
    const allTip = runOf('alle neuen Formen').wall.tipping;
    const pas = fixed(allTip.passiveRaw, 2);
    const mstb = eqsOf(all).find((t) => t.startsWith('M_{\\text{stb},d} = ')) || '';
    const splitText = allTip.passiveAboveRaw > 1e-9 && allTip.passiveBelowRaw < -1e-9
      ? all.includes('Der Teil über der Achse hält (↻), der Teil darunter dreht die Mauer nach vorn (↺).')
      : allTip.passiveBelowRaw < -1e-9 && all.includes('Der Erdwiderstand greift ganz unter der Kippachse an');
    // kippt er im Ganzen, ohne 0.7: ganz oder mit f_ph (Entscheid 26.12.2026)
    const allFactor = allTip.passive.limited ? allTip.gammaPassive.toFixed(4) : allTip.passiveRaw < 0 ? '1.0' : '0.7';
    checks.push(check(allTip.passiveSigned && Math.abs(allTip.passiveRaw - (allTip.passiveAboveRaw + allTip.passiveBelowRaw)) < 1e-9 && allTip.passiveBelowRaw < 0
      && !eqsOf(all).some((t) => t.startsWith('\\Sigma M_{\\text{p}} = \\max(0,')) && !all.includes('Beim Kippen hält er nicht') && splitText
      && (Math.abs(allTip.passiveRaw) < 1e-9 || mstb.includes(`${allFactor} \\cdot ${allTip.passiveRaw < 0 ? `(${pas})` : pas}`))
      && (allTip.passiveRaw >= 0 || all.includes('F<sub>K</sub> enthält das')),
    `Schubnocke: ΣM_p = ${pas} vorzeichenrichtig (über der Achse ${fixed(allTip.passiveAboveRaw, 2)}, darunter ${fixed(allTip.passiveBelowRaw, 2)}), × ${allFactor} in M_stb,d`));
    checks.push(check(!html('Beispiel').includes('unter der Kippachse') && html('Beispiel').includes('y = D − z mit D ='), 'gewöhnliche Form: Momententabelle und Hebeltext unverändert'));
  }
  {
    // Englisch: neue Begriffe übersetzt, keine deutschen Reste
    setLanguage('en', { store: false });
    const en = html('alle neuen Formen', 'explain').replace(/<figure[\s\S]*?<\/figure>/g, '').replace(/ data-sk="[^"]*"/g, '').replace(/<[^>]+>/g, ' ').replace(/from German “\w+”/g, '');
    setLanguage('de', { store: false });
    checks.push(check(['base wedge', 'crest', 'Shear key: area and centroid', 'inclined joint', 'below the axis', 'Inclined base'].every((w) => en.includes(w))
      && !/[äöüÄÖÜ]|Sohle|Gleiten|Kippen|Mauer|Nocke|Krone|Ferse|Sporn/.test(en), 'neue Formen EN: Begriffe übersetzt, keine deutschen Reste'));
  }
  return { title: 'Lösungsweg Stützmauer: schräge Krone, geneigte Sohle, Schubnocke', checks };
}

// Rechenprüfung 26.12.2026: falsche Begründungen, fehlende Zwischenwerte und nicht nachrechenbare Zahlen im Lösungsweg
function checkedTextGroup() {
  const checks = [];
  setLanguage('de', { store: false });
  const text = (html) => unescape(html.replace(/<figure[\s\S]*?<\/figure>/g, ' ').replace(/<sub>([\s\S]*?)<\/sub>/g, '_$1').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
  const page = (run, start = 1) => run.render('exam', start).html;
  const RECT = { bL: 80, bW: 50, bWtop: 50, bR: 220, hFL: 60, hFM: 60, hFR: 60, hW: 400, crown: 0 };
  const soils = (c = 0) => (layers) => { layers[0].h = 2; layers[1].c = c; layers[1].h = 6; };
  const sticky = (layers) => { Object.assign(layers[0], { h: 2, gamma: 19, phi: 25, c: 12 }); Object.assign(layers[1], { h: 6, phi: 27.5, c: 8 }); }; // ohne q wird der Mindesterddruck massgebend
  const plain = wallRun(wallModel());
  const inclined = wallRun(wallModel({ ...RECT, bWtop: 30, hFR: 40 }, { alpha: 5, beta: 15 }, soils()));
  const key = { keyX: 50, keyB: 40, keyT: 40 };

  // Gewicht: Der Grund für den waagrechten Hebel ist die lotrechte Richtung, nicht die Lage der Achse in der Sohle
  checks.push(check(text(page(plain)).includes('Das Gewicht wirkt lotrecht, darum zählt für sein Moment nur der waagrechte Abstand zur Kippachse') && !page(plain).includes('alle Kippachsen liegen in der Sohle, darum'),
    'Eigengewicht: Hebel mit der lotrechten Richtung begründet'));

  // Erdlast: A jedes Erdkörpers aus den gezeigten Massen nachrechnen (Rechteck, Dreieck, Trapez, Viereck, Vieleck)
  {
    const runs = [
      ['Beispiel', plain], ['α 5°, β 15°, h_FR kleiner', inclined],
      ['α −8°, β 12°', wallRun(wallModel({ ...RECT, bWtop: 30 }, { alpha: -8, beta: 12 }, soils()))],
      ['α 6°, β −10°', wallRun(wallModel({ ...RECT, hFR: 35 }, { alpha: 6, beta: -10 }, soils()))],
      ['Wandrücken, β −12°', wallRun(wallModel({ ...RECT, pressureOn: 'back' }, { beta: -12 }))],
      ['Gelände vorn fällt über dem schrägen Sporn', wallRun(wallModel({ ...RECT, hFL: 20 }, { betaP: -10 }))],
      ['ohne Sporn, Vorderseite geneigt', wallRun(wallModel({ ...RECT, bL: 0, bW: 170, bWtop: 50, hW: 420 }))],
    ];
    const wrong = [];
    let bodies = 0;
    let split = 0;
    for (const [name, r] of runs) {
      const html = page(r);
      const table = html.slice(html.indexOf('Erdkörper (Masse in m)'));
      const rows = [...table.slice(0, table.indexOf('</table>')).matchAll(/<tr[^>]*data-sk="part\d+"[^>]*>([\s\S]*?)<\/tr>/g)].map((x) => x[1].split('</td>').map((cell) => text(cell).trim()));
      if (rows.length !== r.wall.earthLoads.faces.length) wrong.push(`${name}: ${rows.length} Zeilen`);
      for (const cells of rows) {
        const form = cells[0].match(/(?:Rechteck|Dreieck|Trapez|Viereck, lotrecht geteilt:|Vieleck, lotrecht geteilt:) ([\d.½ ·×+()]+)$/);
        const expr = form ? form[1].replace(/½/g, '0.5').replace(/[·×]/g, '*') : '';
        const A = /^[\d.\s*+()]+$/.test(expr) ? Function(`return ${expr}`)() : NaN; // nur Ziffern, Klammern und + *
        bodies += 1;
        if (/geteilt/.test(cells[0])) split += 1;
        if (!(Math.abs(A - Number(cells[2])) <= 0.006)) wrong.push(`${name}: „${cells[0]}“ gibt ${A}, gezeigt ${cells[2]}`);
      }
    }
    checks.push(check(bodies >= 12 && split >= 4 && !wrong.length, `Erdlast: A von ${bodies} Erdkörpern aus den gezeigten Massen nachrechenbar${wrong.length ? ` – ${wrong.slice(0, 3).join(' | ')}` : ''}`));
    const t = text(page(inclined));
    checks.push(check(!/Trapez/.test(t.slice(t.indexOf('Erdkörper (Masse in m)'), t.indexOf('G_{\\text{Erde}}'))) && t.includes('Beispiel Erdkörper'), 'Erdlast: Viereck ohne parallele Seiten heisst nicht „Trapez“, grösster Körper mit Schwerpunkt vorgerechnet'));
    const noToe = text(page(runs[6][1]));
    checks.push(check(noToe.includes('Vorderseite, passive Schicht') && !/Sporn, passive Schicht|Boden über dem Sporn/.test(noToe), 'Erdlast ohne Sporn: Boden auf der Vorderseite, nicht „über dem Sporn“'));
  }

  // Flächen mit genug Stellen: 25 · A gibt das gezeigte Gewicht
  {
    const wrong = [];
    for (const hFR of [35, 40, 45, 55]) {
      for (const bWtop of [25, 30, 35]) {
        const html = page(wallRun(wallModel({ ...RECT, bWtop, hFR, hFL: 45 })));
        const g = texLines(html).map((x) => x.match(/^G_\{\\text\{Mauer\}\} = .*= 25 \\cdot ([\d.]+) .*?\{([\d.]+)/)).find(Boolean);
        if (!g || Math.abs(25 * Number(g[1]) - Number(g[2])) > 0.0126 + 0.005) wrong.push(`h_FR ${hFR}, b_Wo ${bWtop}: ${g ? `25·${g[1]} statt ${g[2]}` : 'Zeile fehlt'}`);
      }
    }
    checks.push(check(!wrong.length, `Eigengewicht: 25 · A mit der gezeigten Fläche${wrong.length ? ` – ${wrong.slice(0, 2).join(' | ')}` : ''}`));
  }

  // geneigte Wand und geneigtes Gelände: b_β und die obere vordere Ecke hergeleitet; fallendes Gelände mit |β|, erste Schicht genannt
  {
    const eqs = texLines(page(inclined));
    checks.push(check(eqs.some((x) => x.startsWith('b_{\\beta} = b_R - h_W \\cdot \\tan \\alpha')) && eqs.some((x) => x.startsWith('x = b_L + b_W + h_W \\cdot \\tan \\alpha - b_{\\text{Wo}}')), 'α ≠ 0: b_β und die obere vordere Ecke der Wand hergeleitet'));
    const falling = page(wallRun(wallModel({ ...RECT, bR: 320 }, { beta: -10 }, (layers) => { layers[0].h = 0.5; layers[1].h = 8; })));
    checks.push(check(texLines(falling).some((x) => x.startsWith('\\Delta h = b_{\\beta} \\cdot \\tan |\\beta|')) && text(falling).includes('beginnt der Boden mit Schicht 2 bei z = 0.564'),
      'β < 0: Δh aus |β|; die Ebene beginnt in Schicht 2, wenn Schicht 1 vorher endet'));
  }

  // geneigter Wandrücken: Lage in der Höhe y (Ecken der Erdkörper), beide oberen Ecken der Wand
  {
    const eqs = texLines(page(inclined));
    const g = inclined.wall.geometry;
    const back = eqs.find((x) => x.startsWith('x = b_L + b_W + (y - h_{FM}) \\cdot \\tan \\alpha = '));
    const nums = back && back.match(/= ([\d.]+) \+ \(y - ([\d.]+)\) \\cdot \\tan ([\d.]+)\^/);
    const corner = nums ? Number(nums[1]) + (g.D - Number(nums[2])) * Math.tan((Number(nums[3]) * Math.PI) / 180) : NaN;
    checks.push(check(Math.abs(corner - g.wallTop.right.x) < 1e-6 && eqs.some((x) => /^x = b_L \+ b_W \+ h_W \\cdot \\tan \\alpha = /.test(x)), 'α ≠ 0: Lage des Wandrückens in der Höhe y und die obere hintere Ecke angegeben'));
    checks.push(check(!texLines(page(plain)).some((x) => x.startsWith('x = b_L + b_W + (y')), 'lotrechter Wandrücken: keine Formel für die Neigung'));
  }

  // Erdlast: Weichen Produkte mit den gezeigten Zahlen ab, sagt es ein Satz; „≈“ ist oben einmal erklärt; γ_W beim Gleiten gegen Kippen
  {
    const wrong = [];
    let told = 0;
    for (const r of [plain, inclined, wallRun(wallModel({ ...RECT, bWtop: 30 }, { alpha: -8, beta: 12 }, soils())), wallRun(wallModel({}, { beta: 17, q: 0 }))]) {
      const html = page(r);
      const from = html.slice(html.indexOf('Erdkörper (Masse in m)'));
      const step = from.slice(0, from.indexOf('G_{\\text{Erde}}') < 0 ? undefined : from.indexOf('G_{\\text{Erde}}'));
      const rows = [...step.slice(0, step.indexOf('</table>')).matchAll(/<tr[^>]*data-sk="part\d+"[^>]*>([\s\S]*?)<\/tr>/g)].map((x) => x[1].split('</td>').slice(1, 6).map((cell) => Number(text(cell).replace('−', '-'))));
      const off = rows.some(([g, A, G, x, M]) => Math.abs(g * A - G) > 0.0151 || Math.abs(G * x - M) > 0.0151);
      const says = text(step).includes('Gerechnet ist mit ungerundeten Werten');
      const strips = step.includes('Beispiel Erdkörper'); // dort kann der Satz auch zu A · x gehören
      if (says) told += 1;
      if (!rows.length || (off && !says) || (says && !off && !strips)) wrong.push(`${rows.length} Zeilen, Abweichung ${off}, Satz ${says}`);
    }
    checks.push(check(!wrong.length && told > 0, `Erdlast: Satz zu ungerundeten Werten genau dort, wo ein Produkt abweicht${wrong.length ? ` – ${wrong[0]}` : ''}`));
    checks.push(check(page(plain).split('sol-round-note').length === 2, '„≈“ ist im Lösungsweg einmal erklärt'));
    checks.push(check(text(page(wallRun(wallModel({}, { gws: 2 })))).includes('Wasserdruck × γ_W = 1.2 (beim Kippen 1.05)'), 'Gleiten: γ_W mit dem anderen Wert vom Kippen genannt'));
  }

  // Mindesterddruck ohne q: Grund, Vergleich mit Zahlen, Auflast-Anteil aus K_min
  {
    const run = wallRun(wallModel({ ...RECT, bWtop: 30 }, {}, sticky));
    const html = page(run);
    const t = text(html);
    checks.push(check(t.includes('weil ohne q die Zugzone tiefer reicht oder der Mindesterddruck bis in eine grössere Tiefe massgebend ist') && t.includes('Er ersetzt die Werte der Schichten, die unten stehen; in den übrigen fällt nur E_aq weg'),
      'ohne q: Grund „Mindesterddruck“ genannt; gesagt, was ersetzt ist und was wegfällt'));
    // Teilung ohne q (Entscheid 26.12.2026): Tiefe der Kreuzung vorgerechnet, tiefer als mit q; jede Kraft aus gezeigten Ordinaten
    const free = html.slice(html.indexOf('Ohne die veränderliche Auflast q'));
    const s0 = run.wall.soilPressure.cases.withoutQ;
    const [up, low] = ((s0.active || {}).parts || []).filter((p) => p.nr === 2);
    const zLine = texLines(free).map((x) => x.match(/^z_\{\\text\{gleich\}\} = .* = ([\d.]+) \+ \\dfrac\{([\d.]+) - \(([\d.]+) - (\d+)\)\}\{(\d+)\} (?:=|\\approx) ([\d.]+)/)).find(Boolean);
    checks.push(check(up && low && up.governs === 'min' && low.governs === 'net' && zLine && Number(zLine[6]) === Number(up.bottom.toFixed(3)) && Math.abs(Number(zLine[1]) + (Number(zLine[2]) - (Number(zLine[3]) - Number(zLine[4]))) / Number(zLine[5]) - Number(zLine[6])) < 0.0011
      && up.bottom > run.ep.active.parts.filter((p) => p.nr === 2)[0].bottom + 0.1, `ohne q: z_gleich = ${zLine ? zLine[6] : 'fehlt'} m vorgerechnet, tiefer als mit q`));
    const areas = texLines(free).map((x) => x.match(/^E_\{\\text\{(ah2\.[12]),\\(square|triangle)\}\} = .*?= (?:\\dfrac\{([\d.]+) - ([\d.]+)\}\{2\}|([\d.]+)) \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/) || x.match(/^E_\{\\text\{(ah2\.[12])\},\\(square|triangle)\} = .*?= (?:\\dfrac\{([\d.]+) - ([\d.]+)\}\{2\}|([\d.]+)) \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/)).filter(Boolean);
    checks.push(check(areas.length === 4 && areas.every((m) => Math.abs((m[5] ? Number(m[5]) : (Number(m[3]) - Number(m[4])) / 2) * Number(m[6]) - Number(m[7])) < 0.011),
      `ohne q: Rechteck und Dreieck beider Teile aus gezeigten Ordinaten (${areas.length} Zeilen)`));
    // Erdlast: 2.1 und 2.2 trennt nicht das Wasser, sondern der Erddruck – das steht dabei, sonst nicht
    const same = 'Die Teilschichten sind die des Erddrucks (geteilt, wo dort der massgebende Druck wechselt); für das Gewicht ändert die Teilung nichts.';
    const plainWall = page(wallRun(wallModel({ ...RECT, bWtop: 30 }, { q: 10, minPressure: false }, (layers) => { layers.forEach((l) => { l.c = 0; }); })));
    checks.push(check(html.includes(same) && !plainWall.includes(same), 'Erdlast: Teilung durch den Erddruck erklärt, ohne solche Teilung kein Satz'));
    checks.push(check(texLines(html).some((x) => x.startsWith('E_{\\text{aq1}} = K_{\\text{ah1},min} \\cdot q') || x.startsWith('E_{\\text{aq1}} = K_{\\text{ah1,min}} \\cdot q')) && !/ e_q \\cdot/.test(texLines(html).join('\n')), 'Mindesterddruck: Auflast-Anteil als K_ah,min · q · h, kein unerklärtes e_q'));
  }

  // geneigte Sohle mit Nocke: H_stb gebildet, l nur mit Kohäsion, Einleitung nennt H_d, Masse ab der Spornspitze
  {
    const without = page(wallRun(wallModel({ ...RECT, ...key, soleAngle: 5 })));
    const withC = page(wallRun(wallModel({ ...RECT, ...key, soleAngle: 5, slidingCohesion: true }, { minPressure: false }, soils(10))));
    const hold = texLines(withC).find((x) => x.startsWith('H_{\\text{stb}} = '));
    checks.push(check(hold && hold.startsWith('H_{\\text{stb}} = E_{\\text{c}} + 0.7 \\cdot E_{\\text{ph}} = ') && texLines(without).some((x) => x.startsWith('H_{\\text{stb}} = 0.7 \\cdot E_{\\text{ph}} = ')), 'geneigte Sohle: H_stb aus E_c und 0.7·E_ph gebildet, bevor es in H_k steht'));
    checks.push(check(!texLines(without).some((x) => x.startsWith('l = ')) && texLines(withC).some((x) => x.startsWith('l = ')), 'tiefere Fuge: Länge l nur, wo die Kohäsion sie braucht'));
    checks.push(check(text(without).includes('N′ senkrecht zur Fuge (mit H_k ohne Faktoren) und T_d in der Fuge (mit H_d)') && text(without).includes('zählen ab der Waagrechten durch die Spornspitze'), 'geneigte Sohle: T_d mit H_d angekündigt, Höhen ab der Spornspitze'));
    // Fall ohne q mit Kohäsion: Summen vorgerechnet
    const changed = page(wallRun(wallModel({ ...RECT, bWtop: 30, ...key, soleAngle: 5, slidingCohesion: true }, {}, sticky)));
    const part = changed.slice(changed.indexOf('Ohne die veränderliche Auflast q'));
    checks.push(check(['dst', 'stb'].every((k) => texLines(part).some((x) => x.startsWith(`H_{\\text{${k}}} = `))) && texLines(part).some((x) => /^H_\{\\text\{dst\}\} = [\d.]+ \+ /.test(x)), 'ohne q: H_dst und H_stb als Summe der neuen Anteile'));
  }

  // Sohldruck: M_H nicht doppelt, Hinweis auf ungerundete Werte genau dann, wenn eine Zeile um mehr als eine Einheit abweicht
  {
    const twice = [];
    for (const H of [4, 4.6]) {
      for (const q of [0, 10]) {
        const html = page(wallRun(wallModel(RECT, { H, q })));
        texLines(html).filter((x) => x.startsWith('M_H = ')).forEach((x) => { const v = x.replace(/\\text\{[^}]*\}|\\[,;]|\s/g, '').match(/(-?[\d.]+)(?:=|\\approx)(-?[\d.]+)$/); if (v && v[1] === v[2]) twice.push(`H ${H}, q ${q}: ${x}`); });
      }
    }
    checks.push(check(!twice.length, `M_H: kein Wert doppelt${twice.length ? ` – ${twice[0]}` : ''}`));
    const told = 'Gerechnet ist mit den ungerundeten Werten von x und e';
    const coarse = wallRun(wallModel());
    const fine = wallRun(wallModel({ ...RECT, bL: 0, bR: 0, bW: 200, bWtop: 200 }, { q: 0, delta: '0' }), { decimals: 0 });
    checks.push(check(text(page(coarse)).split(told).length === 2 && !text(page(fine)).includes(told), 'Sohldruck: ein Satz zu den ungerundeten Werten, wo die letzten Stellen abweichen'));
  }

  // Sohlkohäsion bei klaffender Fuge: e_G gegen den Kern, Fundstelle von M_V und M_H
  {
    const run = wallRun(wallModel({ ...RECT, bL: 40, bR: 130, slidingCohesion: true }, { q: 10 }, soils(10)));
    const html = page(run);
    checks.push(check(run.wall.sliding.cohesionWidth && !run.wall.sliding.cohesionWidth.full && texLines(html).some((x) => /^e_\{\\text\{G\}\} = [\d.]+ > \\dfrac\{b\}\{6\} = [\d.]+/.test(x))
      && text(html).includes('M_V,G ist dort M_V im Fall ohne q, M_H steht beim Fall mit q'), 'Gleiten mit Kohäsion: „ausserhalb des Kerns“ mit Zahlen, Fundstelle von M_V und M_H'));
  }

  // Kohäsion nur unter der Kippachse: ΣM_c negativ, erklärt und in M_dst,d mit Klammer eingesetzt
  {
    const run = wallRun(wallModel({ ...RECT, soleAngle: 10 }, { minPressure: false }, (layers) => { layers[0].h = 4.7; layers[1].h = 5; layers[1].c = 6; }));
    const html = page(run);
    checks.push(check(run.wall.tipping.cohesionRaw < 0 && text(html).includes('ΣM_c ist negativ') && texLines(html).some((x) => /^M_\{\\text\{dst\},d\} = 1\.35 \\cdot \([\d.]+ - \(-[\d.]+\)\)/.test(x)),
      'Kohäsion unter der Kippachse: negatives ΣM_c erklärt und eingesetzt'));
  }

  // Dreht der Erddruck im Ganzen zurück, steht ΣM_dst mit seinem Vorzeichen da, max(0, …) kommt erst nach der Kohäsion
  {
    const low = wallRun(wallModel({ ...RECT, bL: 50, bW: 30, bWtop: 30, bR: 400, hFL: 30, hFM: 30, hFR: 30, hW: 70, soleAngle: 20 }, { H: 0.8, q: 0, minPressure: false }, (layers) => { layers[0].h = 1; layers[1].h = 10; layers[1].c = 4; }));
    const html = page(low);
    checks.push(check(low.wall.tipping.driveRaw < 0 && low.wall.tipping.noDrive && texLines(html).some((x) => /^M_\{\\text\{dst\},d\} = 1\.35 \\cdot \\max\(0,\\ -[\d.]+ - \(-[\d.]+\)\) = 0\.00/.test(x)) && text(html).includes('Auch so dreht der Erddruck aus dem Boden die Mauer im Ganzen zurück') && !text(html).includes('Das kippende Moment wird dadurch grösser'),
      'Erddruck im Ganzen unter der Kippachse: kein kippendes Moment aus dem negativen ΣM_c'));
    const above = page(wallRun(wallModel(RECT, { minPressure: false }, (layers) => { layers[0].c = 4; })));
    checks.push(check(texLines(above).some((x) => x.startsWith('\\Sigma M_{\\text{c}} = ')) && !text(above).includes('ΣM_c ist negativ'), 'Kohäsion über der Kippachse: ΣM_c ohne den Satz zum negativen Vorzeichen'));
  }

  // dasselbe mit Auflast: Die negative „Kohäsion“ mindert den Anteil der Auflast nicht, und kein Satz behauptet es
  {
    const run = wallRun(wallModel({ ...RECT, bL: 50, bW: 30, bWtop: 30, bR: 150, hFL: 30, hFM: 30, hFR: 30, hW: 70, soleAngle: 20 }, { H: 0.8, q: 10, minPressure: false }, (layers) => { layers[0].h = 1; layers[1].h = 10; layers[1].c = 3; }));
    const html = page(run);
    const t = run.wall.tipping;
    checks.push(check(t.cohesionRaw < 0 && t.surchargeRaw > 0 && t.earthRaw < t.cohesionRaw && Math.abs(t.MdriveDesign - 1.5 * t.surchargeRaw) < 1e-9 && !text(html).includes('der Rest mindert den Anteil aus der Auflast'), 'negatives ΣM_c mit Auflast: Anteil der Auflast bleibt ganz, kein Satz zum Rest der Kohäsion'));
  }

  // Zugzone ohne q (ohne Mindesterddruck): t_0 und h_p aus den gezeigten Ordinaten; Satz zu den übrigen Schichten nur, wenn es sie gibt
  {
    const zone = page(wallRun(wallModel({ ...RECT, bWtop: 30 }, { q: 10, minPressure: false }, (layers) => { Object.assign(layers[0], { h: 1.2, gamma: 19, phi: 20, c: 4 }); Object.assign(layers[1], { h: 8, gamma: 20, phi: 20, c: 0 }); })));
    const eqs = texLines(zone);
    const last = (list) => list.filter(Boolean).at(-1);
    const t0 = last(eqs.map((x) => x.match(/^t_0 = .*\\dfrac\{([\d.]+) - ([\d.]+)\}\{([\d.]+) \\cdot ([\d.]+)\} (?:=|\\approx) ([\d.]+)/)));
    const hp = last(eqs.map((x) => x.match(/^h_p = h - t_0 = ([\d.]+) - ([\d.]+) (?:=|\\approx) ([\d.]+)/)));
    checks.push(check(t0 && hp && Math.abs((t0[1] - t0[2]) / (t0[3] * t0[4]) - t0[5]) < 0.0011 && hp[2] === t0[5] && Math.abs(hp[1] - hp[2] - hp[3]) < 0.0011 && Number(t0[2]) === 0, `ohne q mit Zugzone: t_0 = ${t0 ? t0[5] : '–'} m und h_p = ${hp ? hp[3] : '–'} m gehen aus den gezeigten Zahlen auf`));
    const one = text(page(wallRun(wallModel({ ...RECT, bWtop: 30 }, { q: 10 }, (layers) => { Object.assign(layers[0], { h: 1.2, gamma: 19, phi: 20, c: 4 }); Object.assign(layers[1], { h: 8, gamma: 20, phi: 20, c: 8 }); }))));
    checks.push(check(text(zone).includes('in den übrigen fällt nur E_aq weg') && one.includes('Die Werte unten ersetzen die von oben') && !one.includes('in den übrigen fällt'), 'ohne q: „in den übrigen“ nur, wenn es übrige Schichten gibt'));
  }

  // Wandrücken vor der Spornspitze: x_tR negativ in Klammern; schräge Krone: Punkt auf dem Wandrücken in der Höhe der vorderen Ecke
  {
    const over = texLines(page(wallRun(wallModel({ ...RECT, bL: 10, bW: 60, bWtop: 60, bR: 200, hW: 450 }, { alpha: -12 }))));
    checks.push(check(over.some((x) => /^b_q = b - x_\{tR\} = [\d.]+ - \(-[\d.]+\) = /.test(x)), 'x_tR < 0: b_q mit Klammer'));
    const crown = wallRun(wallModel({ ...RECT, bWtop: 30, crownDrop: 20 }, { alpha: 5 }));
    const g = crown.wall.geometry;
    const line = texLines(page(crown)).find((x) => /^x = b_L \+ b_W \+ h \\cdot \\tan \\alpha = /.test(x));
    checks.push(check(line && Math.abs(Number(line.match(/(?:=|\\approx) ([\d.]+)\\,/)[1]) - (g.wallTop.left.x + 0.3)) < 6e-4 && text(page(crown)).includes('Punkt auf dem Wandrücken in der Höhe der vorderen Ecke'), 'schräge Krone: Punkt auf dem Wandrücken hergeleitet'));
  }

  // Streifenbeispiel: jede Zeile aus den gezeigten Massen, Summe und Schwerpunkt aus der Tabelle; auch bei einem kleinen Körper
  {
    const wrong = [];
    let rowsSeen = 0;
    const small = wallRun(wallModel({ ...RECT, bL: 20, bR: 20, hFM: 90, bW: 100, bWtop: 40, hFL: 30, hFR: 40 }, { H: 4.2 }));
    for (const r of [inclined, small, wallRun(wallModel({ ...RECT, bWtop: 30 }, { alpha: -8, beta: 12 }, soils())), wallRun(wallModel({ ...RECT, hFR: 35 }, { alpha: 6, beta: -10 }, soils()))]) {
      const html = page(r);
      const at = html.indexOf('Beispiel Erdkörper');
      if (at < 0) continue;
      const nr = Number(html.slice(at).match(/Beispiel Erdkörper (\d+)/)[1]);
      const face = r.wall.earthLoads.faces[nr - 1];
      const table = html.slice(at).slice(html.slice(at).indexOf('<table'), html.slice(at).indexOf('</table>'));
      const rows = [...table.matchAll(/<tr[^>]*data-sk="part\d+"[^>]*>([\s\S]*?)<\/tr>/g)].map((x) => x[1].split('</td>').slice(0, 7).map((c) => Number(text(c).replace('−', '-')))).filter((c) => c.every((v) => Number.isFinite(v)) && c[1] > 0);
      let [A, Ax] = [0, 0];
      for (const [xl, b, hl, hr, a, x, ax] of rows) {
        rowsSeen += 1;
        const [area, xs] = [(b * (hl + hr)) / 2, xl + ((b / 3) * (hl + 2 * hr)) / (hl + hr)];
        if (Math.abs(area - a) > 0.004 || Math.abs(xs - x) > 0.004 || Math.abs(a * x - ax) > 0.004) wrong.push(`Körper ${nr}: ${[xl, b, hl, hr, a, x, ax].join(' | ')}`);
        A += a;
        Ax += ax;
      }
      if (!(Math.abs(A - face.A) < 0.004) || !(Math.abs(Ax / A - face.xs) < 0.004)) wrong.push(`Körper ${nr}: ΣA ${A}, x ${Ax / A} statt ${face.xs}`);
    }
    checks.push(check(!wrong.length && rowsSeen >= 6, `Erdlast: Streifenbeispiel geht auf (${rowsSeen} Zeilen)${wrong.length ? ` – ${wrong[0]}` : ''}`));
  }

  // Wasser an der Nocke, nicht angesetzte lotrechte Anteile, Schicht der Sohle, Grund ohne Sohldruck
  {
    const wet = text(page(wallRun(wallModel({ ...RECT, ...key }, { gws: 2 }))));
    checks.push(check(wet.includes('heben sich fast auf; der Rest ist nicht angesetzt') && !wet.includes('Seitenflächen heben sich auf'), 'Nocke im Wasser: Seitendrücke heben sich nur fast auf'));
    const smooth = text(page(wallRun(wallModel({}, { delta: '0', q: 0 }))));
    checks.push(check(text(page(plain)).includes('die lotrechten (E_av, E_pv) sind nicht angesetzt') && !smooth.includes('E_av, E_pv)'), 'lotrechte Erddruck-Anteile: als nicht angesetzt genannt, wo es sie gibt'));
    checks.push(check(text(page(plain)).includes('Sohle in Schicht 2 (hinter der Mauer)'), 'Gleiten: Sohlschicht aus dem Profil hinter der Mauer'));
    // Normalkraft ≤ 0: mit H_k ≥ 0 (Entscheid 26.12.2026) gibt es sie bei gültigen Eingaben nicht mehr; der Satz bleibt als
    // Sicherung und ist hier am veränderten Ergebnis geprüft
    const noForce = (q) => {
      const model = wallModel(RECT, { q });
      const ep = computeEarthPressure(model, wallEarthPressureOptions(model));
      const wall = computeWall(model, ep);
      const cut = ({ M, xR, e, sigmaMean, sigmaMax, sigmaMin, a, bContact, ...rest }) => ({ ...rest, N: -1, valid: false, inCore: false, gaping: false, ok: false });
      const sp = wall.soilPressure;
      const cases = sp.cases && { withQ: cut(sp.cases.withQ), withoutQ: cut(sp.cases.withoutQ) };
      const none = { ...cut(sp), ...(cases ? { cases, sigmaCase: null } : {}) };
      const changed = { ...wall, soilPressure: none, soilPressureEav: wall.soilPressureEav && { ...wall.soilPressureEav, applied: false, larger: false, without: none } };
      return { ep, wall: changed, render: (mode, start) => wallSolution(model, ep, changed, { mode, decimals: 2, start }) };
    };
    const [lift, both] = [noForce(0), noForce(1)];
    checks.push(check(both.wall.soilPressure.cases && Object.values(both.wall.soilPressure.cases).every((c) => !(c.N > 0)) && text(page(both)).includes('in beiden Fällen bleibt keine Druckkraft auf die Sohle') && !text(page(both)).includes('in beiden Fällen liegt die Resultierende'), 'kein Sohldruck mit und ohne q: derselbe Grund auch beim massgebenden Fall'));
    checks.push(check(lift.wall.soilPressure && !(lift.wall.soilPressure.N > 0) && text(page(lift)).includes('Senkrecht zur Sohle bleibt keine Druckkraft'), 'kein Sohldruck: Der Grund steht da (Normalkraft nicht grösser als 0)'));
  }

  // Erdwiderstand grösser als der Schub (Entscheid 26.12.2026): Es zählt E_ph,k = min(0.7·E_ph, H_dst − E_c), H_k = 0. Der Lösungsweg
  // zeigt Vergleich, Anteil f_ph und M_H mit Zahlen, die sich nachrechnen lassen – in allen Stufen, Sprachen und Stellen
  {
    const small = { ...RECT, hW: 200, bW: 40, bWtop: 40, bL: 40, bR: 120, hFL: 50, hFM: 50, hFR: 50 };
    const strong = (c = 0) => (layers) => { Object.assign(layers[0], { h: 1.5, gamma: 19, phi: 30, c }); Object.assign(layers[1], { h: 5, gamma: 20, phi: 32, c: c / 2 }); Object.assign(layers[2], { h: 4, gamma: 20, phi: 34, c: 0 }); };
    const cuts = [
      ['waagrecht', small, { H: 1.5, q: 5 }, strong(), [true, true]], ['mit Kohäsion', small, { H: 1.5, q: 5 }, strong(2), [true, true]],
      ['geneigt', { ...small, soleAngle: 6 }, { H: 1.5, q: 5 }, strong(), [true, true]], ['geneigt, Kohäsion, Wasser, Nocke', { ...small, soleAngle: 4, keyX: 60, keyB: 30, keyT: 60 }, { H: 1.5, q: 5, gws: 1.8 }, strong(3), [true, true]],
      ['nur ohne q', { ...small, hW: 220 }, { H: 1.8, q: 20 }, (layers) => { strong()(layers); layers[2].phi = 30; }, [false, true]], ['nicht begrenzt', RECT, { q: 10 }, null, [false, false]],
    ];
    const wrong = [];
    let [shownCuts, tipSeen] = [0, 0];
    for (const [name, patch, model, layers, limited] of cuts) {
      for (const lang of ['de', 'en']) {
        for (const decimals of [0, 1, 2, 3]) {
          setLanguage(lang, { store: false });
          const run = wallRun(wallModel(patch, { delta: '2/3', ...model }, layers), { decimals });
          const [withQ, withoutQ] = ['withQ', 'withoutQ'].map((k) => ({ passive: {}, ...run.wall.soilPressure.cases[k] })); // {}: rot statt Abbruch am alten Stand
          const where = `${name}, ${lang}, ${decimals} Stellen`;
          if (withQ.passive.limited !== limited[0] || withoutQ.passive.limited !== limited[1]) wrong.push(`${where}: begrenzt ${withQ.passive.limited}/${withoutQ.passive.limited}`);
          for (const mode of ['overview', 'exam', 'explain']) {
            const html = run.render(mode, 1).html;
            const at = html.lastIndexOf(lang === 'de' ? '>Sohldruck<' : '>Base pressure<');
            // Kippen: dieselbe Grenze mit dem Schub mit q; M_stb,d aus den gezeigten Zahlen, im Text davor und in der Tabelle f_ph
            const tip = run.wall.tipping;
            const from = html.lastIndexOf(lang === 'de' ? '>Kippen<' : '>Overturning<');
            const tipLines = texLines(html.slice(from, html.indexOf(lang === 'de' ? '>Gleiten<' : '>Sliding<', from)), 'sol-eq').map((t) => t.replace(/\\(?:left|right|,)/g, ''));
            const row = tipLines.find((t) => t.startsWith('M_{\\text{stb},d} = ')) || '';
            const numbers = row.match(/= ([\d.]+) \\cdot ([\d.]+) \+ ([\d.]+) \\cdot \(?(-?[\d.]+)\)? (?:=|\\approx) (-?[\d.]+)/);
            const table = html.slice(0, from).replace(/<[^>]+>/g, '');
            const fCells = (table.match(/ · fph/g) || []).length;
            const cutTip = limited[0];
            const shownF = numbers ? numbers[3] : '';
            const share = tipLines.find((t) => t.startsWith('f_{\\text{ph}} = ')) || '';
            // ΣM_p < 0 (Nocke): die Grenze trägt Lastfaktoren und heisst E_ph,d (dritter Entscheid vom 26.12.2026)
            const tipCut = { factor: 0, used: 0, ...tip.passive };
            const cap = tipLines.find((t) => t.startsWith(`E_{\\text{ph,${tip.passiveRaw < 0 ? 'd' : 'k'}}} = \\min(`)) || '';
            const okTip = numbers && Math.abs(Number(numbers[1]) * Number(numbers[2]) + Number(shownF) * Number(numbers[4]) - Number(numbers[5])) < 1.2 * 10 ** -decimals
              && numbers[5] === tip.MstabDesign.toFixed(decimals) && shownF === (cutTip ? tipCut.factor.toFixed(Math.max(3, decimals + 2)) : '0.7')
              && (cutTip ? share.includes(shownF) && cap.includes(tipCut.used.toFixed(decimals)) && tipLines.some((t) => t.startsWith('H_{\\text{dst}} = ')) && tipLines.some((t) => t.startsWith('E_{\\text{ph}} = ')) && fCells > 0
                : !share && !cap && fCells === 0 && tipLines.some((t) => t.startsWith('0.7 \\cdot E_{\\text{ph}} = ')))
              && tipLines.some((t) => t.includes(`${cutTip ? 'f_{\\text{ph}}' : '0.7'} \\cdot \\Sigma M_{\\text{p}}`));
            if (!okTip) wrong.push(`${where}, ${mode}, Kippen: ${row} | ${share} | ${cap} | ${fCells}`);
            tipSeen += 1;
            const split = html.indexOf(lang === 'de' ? 'Ohne die veränderliche Auflast q' : 'Without the variable surcharge q', at);
            for (const [c, part] of [[withQ, html.slice(at, split)], [withoutQ, html.slice(split)]]) {
              const lines = texLines(part, 'sol-eq').map((t) => t.replace(/\\(?:left|right|,)/g, ''));
              const cap = lines.find((t) => t.startsWith('E_{\\text{ph,k}} = \\min('));
              const share = lines.find((t) => t.startsWith('f_{\\text{ph}} = '));
              const mh = lines.find((t) => t.startsWith('M_H = ')) || '';
              if (!c.passive.limited) {
                if (cap || share || !/= 0\.7 \\cdot/.test(mh)) wrong.push(`${where}, ${mode}: begrenzt gezeigt`);
                continue;
              }
              const nums = cap && cap.match(/\\min\(0\.7 \\cdot ([\d.]+),\\? ([\d. -]+)\)/);
              const thrust = nums ? nums[2].split(' - ').reduce((sum, v, i) => sum + (i ? -1 : 1) * Number(v), 0) : NaN;
              const step = 2.1 * 10 ** -decimals;
              const f = share && Number((share.match(/([\d.]+)\}*$/) || share.match(/([\d.]+)[^\d]*$/))[1]);
              if (!nums || !(Math.abs(Math.min(0.7 * Number(nums[1]), thrust) - c.passive.used) < step) || !cap.includes(c.passive.used.toFixed(decimals)) || !(Math.abs(f - c.passiveFactor) < 6e-4) || !mh.includes(`${f.toFixed(Math.max(3, decimals + 2))} \\cdot`) || !mh.includes(Math.abs(c.Mh).toFixed(decimals))) wrong.push(`${where}, ${mode}: ${cap} | ${share} | ${mh}`);
              const hk = lines.filter((t) => t.startsWith('H_k = '));
              if (patch.soleAngle && !(hk.length === 1 && Number(hk[0].match(/([\d.]+)(?=[^\d]*$)/)[1]) === 0)) wrong.push(`${where}, ${mode}: ${hk.join(' | ')}`);
              shownCuts += 1;
            }
            if (/H_k = [^<]*= -|\\underline\{-?0?\.?0*\}[^<]*H_k/.test(html)) wrong.push(`${where}, ${mode}: H_k negativ`);
          }
        }
      }
    }
    setLanguage('de', { store: false });
    checks.push(check(!wrong.length && shownCuts >= 200 && tipSeen >= 140, `Erdwiderstand nur bis H_k = 0: E_ph,k, f_ph, M_H, H_k und im Kippen M_stb,d nachrechenbar (${shownCuts} + ${tipSeen} Stellen)${wrong.length ? ` – ${wrong.length}: ${wrong.slice(0, 2).join(' || ')}` : ''}`));
    const [cutText, freeText] = [text(page(wallRun(wallModel(small, { delta: '2/3', H: 1.5, q: 5 }, strong())))), text(page(wallRun(wallModel(RECT))))];
    checks.push(check(cutText.includes('Vorn wirkt nicht mehr Widerstand, als hinten schiebt') && !freeText.includes('Vorn wirkt nicht mehr Widerstand') && freeText.includes('Er ist auch nie grösser als der Schub von hinten'), 'Erdwiderstand nur bis H_k = 0: Der Grund steht da, sonst nur der Vergleich'));
  }

  // Tiefe Nocke, ΣM_p < 0: Der Erdwiderstand kippt, die Grenze ist der Schub mit Lastfaktoren (dritter Entscheid vom 26.12.2026),
  // ohne den Faktor 0.7 (vierter Entscheid): E_ph,d = min(E_ph, H_d,dst). H_d,dst, E_ph,d, f_ph und M_stb,d gehen mit den gezeigten Zahlen auf
  {
    const deep = { ...RECT, hW: 200, bW: 40, bWtop: 40, bL: 40, bR: 120, hFL: 50, hFM: 50, hFR: 50, keyX: 60, keyB: 40, keyT: 150 };
    const soils = (phiP, c = 0) => (layers) => { Object.assign(layers[0], { h: 1.5, gamma: 19, phi: 30, c }); Object.assign(layers[1], { h: 6, gamma: 20, phi: 32, c: c / 2 }); Object.assign(layers[2], { h: 5, gamma: 20, phi: phiP, c: 0 }); };
    const list = [
      ['ohne q', deep, { H: 2, q: 0 }, soils(34), 'cut'], ['q veränderlich', deep, { H: 2, q: 5, qCategory: 'Q1' }, soils(34), 'cut'], ['q ständig, Kohäsion', deep, { H: 2, q: 5, qCategory: 'G' }, soils(34, 2), 'cut'],
      ['Wasser', deep, { H: 2, q: 5, gws: 1.5 }, soils(34), 'cut'], ['früher mit 0.7', { ...deep, hW: 310, bR: 200, keyT: 90 }, { H: 3, q: 0 }, soils(20), 'cut'],
      ['Schub grösser', { ...deep, hW: 360, bR: 200, keyT: 90 }, { H: 3.6, q: 5 }, soils(18), 'full'],
    ];
    const wrong = [];
    let seen = 0;
    const last = (line, decimals) => { const all = line.match(new RegExp(`-?\\d+${decimals ? `\\.\\d{${decimals}}` : ''}(?=[^\\d.]*$)`)); return all ? Number(all[0]) : NaN; };
    // „1.35 · (a − b) + 1.5 · c“ mit den gezeigten Zahlen
    const value = (tex) => tex.split(' + ').reduce((sum, part) => { const [f, rest] = part.split(' \\cdot '); return sum + Number(f) * rest.replace(/\\max\(0,|[()\s\\]/g, ' ').trim().split(/\s+-\s+/).reduce((acc, v, i) => (i ? acc - Number(v) : Number(v)), 0); }, 0);
    for (const [name, patch, model, layers, kind] of list) {
      for (const lang of ['de', 'en']) {
        for (const decimals of [0, 2, 3]) {
          setLanguage(lang, { store: false });
          const run = wallRun(wallModel(patch, { delta: '2/3', ...model }, layers), { decimals });
          const t = run.wall.tipping;
          const p = { thrust: NaN, used: NaN, factor: NaN, ...t.passive };
          const step = 2.2 * 10 ** -decimals;
          for (const mode of ['overview', 'exam', 'explain']) {
            const html = run.render(mode, 1).html;
            const from = html.lastIndexOf(lang === 'de' ? '>Kippen<' : '>Overturning<');
            const lines = texLines(html.slice(from, html.indexOf(lang === 'de' ? '>Gleiten<' : '>Sliding<', from)), 'sol-eq').map((x) => x.replace(/\\(?:left|right|,)/g, ''));
            const find = (start) => lines.find((x) => x.startsWith(start)) || '';
            const [drive, cap, share, soil] = [find('H_{d,\\text{dst}} = '), find('E_{\\text{ph,d}} = '), find('f_{\\text{ph}} = '), find('H_{\\text{E}} = ')];
            const middle = (drive.match(/ = ((?:[\d.]+ \\cdot [^=]+?)) (?:=|\\approx) /) || [])[1];
            const bad = [];
            if (!(t.passiveRaw < 0)) bad.push('ΣM_p nicht negativ');
            if (!middle || !(Math.abs(value(middle) - p.thrust) < step) || !(Math.abs(last(drive, decimals) - p.thrust) < step)) bad.push(`Schub ${drive}`);
            if (Boolean(soil) !== Boolean(model.q || model.gws)) bad.push(`H_E ${soil}`);
            const sum = find('M_{\\text{stb},d} = ');
            const pair = (cap.match(/\\min\(([\d.]+),\\ ([\d.]+)\)/) || []).slice(1).map(Number);
            const close = (x, y) => Math.abs(x - y) <= 0.5001 * 10 ** -decimals;
            if (!(close(pair[0], p.EPass) && close(pair[1], p.thrust) && last(cap, decimals) === Math.min(...pair) && close(last(cap, decimals), p.used))) bad.push(`Grenze ${cap}`);
            if (kind === 'cut' ? !(p.EPass > p.thrust && share.includes(p.factor.toFixed(Math.max(3, decimals + 2)))) : share || t.gammaPassive !== 1 || !sum.includes('+ 1.0 \\cdot (-')) bad.push(`Anteil ${share} | ${sum}`);
            if (lines.some((x) => x.includes('0.7 \\cdot'))) bad.push('0.7 in der Rechnung');
            if (bad.length) wrong.push(`${name}, ${lang}, ${decimals} Stellen, ${mode}: ${bad.join('; ')}`);
            seen += 1;
          }
        }
      }
    }
    setLanguage('de', { store: false });
    checks.push(check(!wrong.length && seen === 108, `Kippen mit tiefer Nocke: H_d,dst, E_ph,d und f_ph nachrechenbar (${seen} Stellen)${wrong.length ? ` – ${wrong.length}: ${wrong.slice(0, 3).join(' || ')}` : ''}`));
  }

  // Englisch: dieselben Stellen ohne deutsche Wörter
  setLanguage('en', { store: false });
  const en = text(page(wallRun(wallModel({ ...RECT, ...key, bWtop: 30, hFR: 40, soleAngle: 5 }, { alpha: 5, beta: 15 }, soils(10)))));
  checks.push(check(['split vertically', 'the weight acts vertically', 'behind the wall', 'along the joint (with H_d)', 'are measured from the horizontal'].every((s) => en.includes(s)) && !/Viereck|Trapez|geteilt|Sohle in Schicht/.test(en), 'Englisch: neue Sätze übersetzt'));
  setLanguage('de', { store: false });
  return { title: 'Lösungsweg Stützmauer: Rechenprüfung 26.12.2026', checks };
}

// Entscheide 28.12.2026: E_av im Lösungsweg – anhebend mit eigenem Schritt und in den Nachweisen, sonst nur als Zusatz im Sohldruck
function upliftGroup() {
  const checks = [];
  const text = (html) => unescape(html.replace(/<figure[\s\S]*?<\/figure>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  const lay = (gamma, phi) => (layers) => layers.splice(0, layers.length, { id: 0, side: 'active', h: 9, gamma, phi, c: 0, ME: null });
  const own = { crown: 0, crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0, axis: 'toeL' };
  // dieselben zwei Mauern wie in tests-wall.js (dort von Hand nachgerechnet)
  const lean = wallRun(wallModel({ ...own, pressureOn: 'back', hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 60, bW: 120, bWtop: 60, bR: 0 }, { H: 4, q: 0, gws: null, alpha: 12, beta: 0, delta: '0' }, lay(19, 35)));
  const usual = wallRun(wallModel({ ...own, pressureOn: 'heel', hW: 300, hFL: 40, hFM: 40, hFR: 40, bL: 70, bW: 30, bWtop: 30, bR: 180 }, { H: 3, q: 0, gws: null, alpha: 0, beta: 0, delta: '2/3' }, lay(21, 30)));
  const need = (name, html, tex, words) => {
    const lines = texLines(html);
    const shown = text(html).replace(/\s/g, ''); // Indizes stehen in eigenen Tags
    const missing = [...tex.filter((x) => !lines.some((line) => line.includes(x))), ...words.filter((x) => !shown.includes(x.replace(/\s/g, '')))];
    checks.push(check(!missing.length, `${name}${missing.length ? ` – fehlt: ${missing.join(' | ')}` : ''}`));
  };
  for (const mode of ['overview', 'exam', 'explain']) {
    setLanguage('de', { store: false });
    need(`Anhebend (${mode}): Schritt, Kippen und Gleiten mit E_av`, lean.render(mode, 1).html,
      ['E_{\\text{av}} = ', 'M_{\\text{av},d} = \\gamma_E \\cdot \\left|M_{\\text{av}}\\right| = 1.35 \\cdot 15.97', 'E_{\\text{av},d} = \\gamma_E \\cdot \\left|E_{\\text{av}}\\right| = 1.35 \\cdot 7.89', "N' = N_d - E_{\\text{av},d}"],
      ['Anhebender Erddruck', 'Weglassen wäre hier unsicher', 'Eav zählt hier beim Kippen und beim Gleiten', 'Zum Vergleich: Ohne Eav wäre FG = 1.05']);
    need(`Übliche Mauer (${mode}): σ_max mit E_av als Zusatz, der Hauptwert bleibt`, usual.render(mode, 1).html, [],
      ['Mit dem senkrechten Erddruck Eav', 'Mit Eav ist σmax = 80.69 kN/m² statt 63.09 kN/m². Im Ergebnis bleibt der Wert ohne Eav der Hauptwert']);
    setLanguage('en', { store: false });
    need(`Uplift (${mode}): step and checks in English`, lean.render(mode, 1).html, ['M_{\\text{av},d} = '],
      ['Uplifting earth pressure', 'Leaving it out would be unsafe here', 'Here Eav counts for overturning and for sliding', 'For comparison: without Eav, FG would be 1.05']);
    need(`Usual wall (${mode}): additional σ_max in English`, usual.render(mode, 1).html, [],
      ['With the vertical earth pressure Eav', 'With Eav, σmax = 80.69 kN/m² instead of 63.09 kN/m². In the result the value without Eav remains the main value']);
  }
  setLanguage('de', { store: false });
  const plainWall = usual.render('exam', 1).html;
  checks.push(check(!plainWall.includes('Anhebender Erddruck') && !texLines(plainWall).some((x) => x.includes('M_{\\text{av},d}') || x.includes('E_{\\text{av},d}')), 'Übliche Mauer: kein Schritt „Anhebender Erddruck“, kein E_av,d in Kippen und Gleiten'));
  // überhängende Wand, die oben über die Ferse hinausragt: Es gibt eine Ferse, der Satz darf nicht „Ohne Ferse“ sagen
  const over = wallRun(wallModel({ ...own, pressureOn: 'heel', hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 60, bW: 120, bWtop: 60, bR: 30 }, { H: 4, q: 0, gws: null, alpha: 12, beta: 0, delta: '0' }, lay(19, 35)));
  const overText = text(over.render('exam', 1).html);
  checks.push(check(overText.includes('Die Wand ragt oben über das Fersenende hinaus') && !overText.includes('Ohne Ferse') && text(lean.render('exam', 1).html).includes('Ohne Ferse wirkt er direkt auf den Wandrücken'), 'Wand ragt über die Ferse: eigener Satz statt „Ohne Ferse“'));
  return { title: 'Lösungsweg Stützmauer: senkrechter Erddruck E_av (Entscheide 28.12.2026)', checks };
}

// Anhebender Erddruck: Mauern an den Grenzen, je mit dem Satz, der dort stehen muss (Gegenprüfung 28.12.2026)
const OWN = { crown: 0, crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0, axis: 'toeL', pressureOn: 'back', bR: 0, slidingCohesion: false, influenceDepth: null, Js: null };
const eavWall = (wallPatch, patch, layers, options) => wallRun(wallModel({ ...OWN, ...wallPatch }, { q: 0, gws: null, beta: 0, ...patch },
  (list) => list.splice(0, list.length, ...layers.map(([h, gamma, phi, c = 0], id) => ({ id, side: 'active', h, gamma, phi, c, ME: null })))), options);
function upliftSentences() {
  const checks = [];
  const plain = (html) => unescape(html.replace(/<figure[\s\S]*?<\/figure>/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ');
  const foot = { hFL: 50, hFM: 50, hFR: 50 };
  const slim = { hFL: 40, hFM: 40, hFR: 40, hW: 480, bL: 30, bW: 60, bWtop: 20 };
  const spur = { keyX: 20, keyB: 20 };
  const cases = [
    ['Eigenlast kleiner als E_av,d, geneigte Sohle', eavWall({ ...slim, soleAngle: 4 }, { H: 4.8, q: 15, alpha: 22, delta: '0' }, [[12, 20, 25]]), (w) => w.sliding.level.Nred < 0 && w.sliding.level.N === 0 && w.sliding.Nred < 0,
      ["N' = \\max(0,\\ V'_d) = \\max(0,\\ -", "R_d = N' \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}} = 0.00", '- (-'], ['Die Resultierende liegt aber schon ohne ihn ausserhalb der Sohle', 'Beim Sohldruck liegt die Resultierende schon ohne Eav ausserhalb der Sohle'], ['Ausmitte und σmax mit ihm aber nicht grösser']],
    ['nur das Wasser hebt, mit Lastfaktoren kippt nichts', eavWall({ ...foot, hW: 450, bL: 60, bW: 200, bWtop: 40 }, { H: 4.5, q: 22, qCategory: 'Q1', gws: 1.6, alpha: 12, delta: '2/3' }, [[2, 21, 23, 9], [12, 20, 34, 9]]), (w) => w.tipping.liftNone && !w.tipping.lift && w.tipping.liftNone.sum > 0,
      ['M_{\\text{av},d} = \\max(0,\\ '], ['Das Wasser drückt rechtwinklig auf sie', 'Der lotrechte Anteil Eav,ges hebt die Mauer an', 'Es bleibt kein kippendes Moment'], ['darum zeigt der Erddruck nach oben', 'dreht sie aber um diese Kippachse nicht nach vorn']],
    ['Gleiten: E_av nur für die gedrückte Breite', eavWall({ ...foot, hW: 300, bL: 80, bW: 160, bWtop: 40, slidingCohesion: true }, { H: 3, gws: 2.5, alpha: 19, delta: '2/3' }, [[12, 18, 21, 10]]), (w) => w.sliding.lift && w.sliding.lift.design === 0 && w.sliding.cohesionWidth.Mav !== undefined,
      ['E_{\\text{av},d} = \\max(0,\\ ', '\\left|E_{\\text{av,ges}}\\right|', ' - M_U - \\left|M_{\\text{av}}\\right| = '], ['Mit den Lastfaktoren bleibt in der Sohle keine anhebende Kraft übrig. Eav,ges zählt hier nur ohne Faktoren für die gedrückte Breite bc.', 'Eav,ges ändert FG hier fast nicht'], ['macht FG hier aber nicht kleiner']],
    ['hebt an, aber kein Nachweis wird schlechter', eavWall({ ...foot, hW: 250, axis: 'wallL', bL: 140, bW: 200, bWtop: 40, slidingCohesion: true }, { H: 2.5, q: 25, gws: 0.5, alpha: 4, delta: '1/3' }, [[12, 18, 23, 5]]), (w) => w.vertical.lift && !w.tipping.lift && !w.sliding.lift && !w.soilPressureEav.applied && !w.soilPressureEav.larger,
      [], ['Er zählt in jedem Nachweis, der damit schlechter wird; hier ist das keiner'], ['zählt in den Nachweisen', 'Weglassen wäre hier unsicher', 'Hier schadet er']],
    ['Teile heben sich fast auf: keine Lage x_av', eavWall({ ...foot, hW: 500, bL: 140, bW: 280, bWtop: 40 }, { H: 5, q: 25, qCategory: 'G', gws: 4.5, alpha: 15, delta: '2/3' }, [[3, 18, 35, 10], [12, 20, 20]]), (w) => w.vertical.lift && !eavPlaced(w),
      [], ['Die Teile heben sich fast auf', 'Der Sohldruck rechnet ohne Faktoren'], ['Jeder Teil bekommt dort denselben Faktor wie seine waagrechte Kraft'], ['The parts almost cancel out']],
    // Nachbarfälle der Nachprüfung (28.12.2026)
    ['Gleiten: E_av nur für die gedrückte Breite und in der waagrechten Fuge', eavWall({ ...foot, hW: 350, axis: 'wallL', bL: 40, bW: 160, bWtop: 40, bR: 40, slidingCohesion: true, ...spur, keyT: 30 }, { H: 3.5, q: 40, qCategory: 'Q1', gws: 2.5, alpha: 10, delta: '1/3' }, [[3.5, 19, 36], [12, 19, 32]]), (w) => w.sliding.lift.design === 0 && w.sliding.cohesionWidth && !w.sliding.cohesionWidth.full && w.sliding.level.lift.design > 0,
      [], ['zählt hier nur ohne Faktoren für die gedrückte Breite bc und in der waagrechten Fuge (Unterkante Nocke).'], ['ist beim Gleiten darum nicht angesetzt'], ['With the load factors no uplifting force remains in the base. Eav,tot only counts without factors for the compressed width bc and in the horizontal joint (key underside) here.']],
    ['Gleiten: E_av nur in der waagrechten Fuge, ohne Sohlkohäsion', eavWall({ ...foot, hW: 300, bL: 20, bW: 160, bWtop: 40, ...spur, keyT: 60 }, { H: 3, q: 40, qCategory: 'G', gws: 1.5, alpha: 12, delta: '2/3' }, [[12, 19, 24, 10]]), (w) => w.sliding.lift.design === 0 && !w.sliding.cohesionWidth && w.sliding.level.lift.design > 0,
      [], ['Eav,ges zählt hier nur in der waagrechten Fuge (Unterkante Nocke).'], ['ohne Faktoren für die gedrückte Breite', 'ist beim Gleiten darum nicht angesetzt'], ['Eav,tot only counts in the horizontal joint (key underside) here.']],
    ['Kippen: M_av hält ohne Faktoren und kippt mit ihnen', eavWall({ ...foot, hW: 450, axis: 'heelR', bL: 80, bW: 160, bWtop: 40, bR: 100 }, { H: 4.5, q: 20, qCategory: 'Q1', gws: 1.5, alpha: 10, delta: '2/3' }, [[12, 19, 24]]), (w) => w.tipping.lift.sum < 0 && w.tipping.lift.design > 0,
      [], ['Ohne Faktoren hält Mav um diese Kippachse noch, mit den Lastfaktoren kippt es.'], ['hebt die Mauer an und kippt sie dabei'], ['Without factors Mav still stabilises about this overturning axis, with the load factors it overturns.']],
    ['Gleiten: mit Lastfaktoren hebt nichts mehr', eavWall({ ...foot, hW: 300, axis: 'heelR', bL: 40, bW: 120, bWtop: 40, bR: 40, ...spur, keyT: 60 }, { H: 3, q: 20, qCategory: 'Q1', gws: 1, alpha: 6, delta: '1/3' }, [[12, 18, 24, 10]]), (w) => w.sliding.liftNone && !w.sliding.lift && w.sliding.liftNone.design === 0,
      [], ['Mit den Lastfaktoren bleibt keine anhebende Kraft übrig. Eav,ges ist beim Gleiten darum nicht angesetzt.'], ['macht FG hier aber nicht kleiner'], ['With the load factors no uplifting force remains. Eav,tot is therefore not used for sliding.']],
    ['Kippachse Ferse: E_av dreht die Mauer nicht nach vorn', eavWall({ ...foot, hW: 350, axis: 'heelR', bL: 60, bW: 160, bWtop: 40, bR: 40 }, { H: 3.5, q: 20, qCategory: 'Q1', gws: 2, alpha: 4, delta: '0' }, [[12, 21, 30]]), (w) => w.vertical.lift && !w.tipping.lift && !w.tipping.liftNone,
      [], ['hebt die Mauer an, dreht sie aber um diese Kippachse nicht nach vorn. Beim Kippen ist er darum nicht angesetzt.', 'darum zeigt der Erddruck nach oben'], ['überwiegt der haltende Teil'], ['lifts the wall but does not turn it forwards about this overturning axis. It is therefore not used for overturning.']],
    ['starker Überhang: x_av liegt weit hinten, aber noch bei der Krone', eavWall({ ...foot, hW: 500, axis: 'heelR', bL: 100, bW: 160, bWtop: 40, ...spur, keyT: 30 }, { H: 5, alpha: 20, delta: '2/3' }, [[3, 21, 20], [12, 20, 36, 10]]), (w) => w.vertical.x > 2 * w.geometry.b && eavPlaced(w),
      ['x_{\\text{av}} ='], [], ['Die Teile heben sich fast auf']],
    ['nur Wasser: Kohäsion hebt den Erddruck auf', eavWall({ ...foot, hW: 400, bL: 80, bW: 160, bWtop: 40 }, { H: 4, gws: 0.5, alpha: 14, delta: '2/3' }, [[12, 20, 28, 30]], { options: { minPressure: false } }), (w) => w.vertical.lift && w.vertical.soil[0] + w.vertical.coh[0] === 0,
      [], ['Das Wasser drückt rechtwinklig auf sie, also schräg nach oben: Eav,ges ist negativ.'], ['als der Erddruck durch die Wandreibung nach unten zieht'], ['that is obliquely upwards: Eav,tot is negative.']],
  ];
  setLanguage('de', { store: false });
  for (const [name, run, state, tex, words, never, english = []] of cases) {
    const html = run.render('explain', 1).html;
    const [lines, shown] = [texLines(html), plain(html)];
    const wrong = [...(run.wall.ok && run.wall.vertical && state(run.wall) ? [] : ['Fall trifft nicht zu']), ...tex.filter((x) => !lines.some((l) => l.includes(x))).map((x) => `fehlt ${x}`),
      ...words.filter((x) => !shown.includes(x)).map((x) => `fehlt „${x}“`), ...never.filter((x) => shown.includes(x)).map((x) => `falsch „${x}“`),
      ...relationErrors(html).errors, ...gapErrors(html), ...doubleSigns(html), ...(html.replace(/<[^>]*>/g, ' ').match(BAD_TEXT) || [])];
    if (english.length) {
      setLanguage('en', { store: false });
      const other = run.render('explain', 1).html;
      setLanguage('de', { store: false });
      wrong.push(...english.filter((x) => !plain(other).includes(x)).map((x) => `englisch fehlt „${x}“`), ...(other.replace(/<[^>]*>/g, ' ').match(BAD_TEXT) || []));
    }
    checks.push(check(!wrong.length, `${name}${wrong.length ? ` – ${wrong.join(' | ')}` : ''}`));
  }
  const far = cases[4][1].render('exam', 1).html;
  checks.push(check(!texLines(far).some((x) => x.startsWith('x_{\\text{av}} =')) && !/upliftEav/.test(far), 'Teile heben sich fast auf: keine Zeile x_av, keine Skizze zu E_av'));
  // Eigenlast kleiner als E_av,d: In der Fuge bleibt N′ = 0, so angeschrieben in Karte und Skizze
  const card = plain(wallHtml(cases[0][1].wall, { decimals: 2 }));
  const joint = [...cases[0][1].render('exam', 1).html.matchAll(/<figure[\s\S]*?<\/figure>/g)].map((m) => plain(m[0].replace('<figure', '<i'))).filter((x) => x.includes('N′ = 0.00'));
  checks.push(check(/Waagrechte Fuge: Normalkraft N′ ?0\.00/.test(card) && joint.length > 0, `Waagrechte Fuge ohne Restlast: N′ = 0.00 in Karte und Skizze (${joint.length})`));
  // Bildbeschreibungen ohne TeX-Klammern
  const labels = cases.flatMap(([, run]) => [...run.render('exam', 1).html.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]));
  checks.push(check(labels.length > 20 && !labels.some((x) => /[{}\\]/.test(x)), `Bildbeschreibungen ohne Klammern { } (${labels.length})${labels.filter((x) => /[{}\\]/.test(x)).slice(0, 2).join(' | ')}`));
  return { title: 'Lösungsweg Stützmauer: Sätze zum anhebenden Erddruck an den Grenzen (28.12.2026)', checks };
}

// Zufallsmauern mit anhebendem Erddruck: jede Zeile „Zahlen = Ergebnis“ nachgerechnet, kein NaN, Bilder und HTML gültig
function upliftSweep() {
  let seed = 23;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const between = (a, b, st = 1) => Math.round((a + rnd() * (b - a)) / st) * st;
  const count = { walls: 0, english: 0, lines: 0, negative: 0, key: 0, inclined: 0, width: 0, tipZero: 0 };
  const wrong = [];
  setLanguage('de', { store: false });
  for (let i = 0; i < 110; i += 1) {
    const slim = i >= 90; // schlank und leicht: Die Eigenlast wird kleiner als E_av,d
    const H = slim ? between(4, 5, 0.5) : between(2, 5, 0.5);
    const key = rnd() < 0.3;
    const english = i % 3 === 0;
    setLanguage(english ? 'en' : 'de', { store: false });
    const soil = () => [between(17, 21), slim ? between(18, 26) : between(22, 36), slim ? 0 : pick([0, 0, 5, 10])];
    const decimals = pick([1, 2, 2, 3]);
    const run = eavWall({ hW: H * 100, hFL: 50, hFM: 50, hFR: 50, bL: slim ? 20 : between(30, 120, 10), bW: slim ? between(40, 60, 10) : between(60, 200, 10), bWtop: slim ? 20 : between(20, 60, 10), bR: slim ? 0 : pick([0, 0, 30]), axis: pick(['toeL', 'toeL', 'wallL', 'heelR']),
      soleAngle: rnd() < 0.3 ? between(2, 8) : 0, slidingCohesion: rnd() < 0.5, ...(key ? { keyX: 30, keyB: 40, keyT: 40 } : {}) },
    { H, q: slim ? 25 : pick([0, 10, 25]), qCategory: pick(['Q1', 'G']), gws: rnd() < 0.3 ? between(1, H, 0.25) : null, alpha: slim ? between(20, 25) : between(10, 22), delta: slim ? '0' : pick(['0', '0', '1/3']) },
    rnd() < 0.5 ? [[14, ...soil()]] : [[between(1, H, 0.25), ...soil()], [12, ...soil()]], { decimals });
    const w = run.wall;
    if (!w.ok || !w.vertical || !w.vertical.lift) continue;
    const { html } = run.render('exam', 1);
    const rel = relationErrors(html);
    const bad = [...rel.errors, ...gapErrors(html), ...doubleSigns(html), ...htmlProblems(html), ...(html.replace(/<[^>]*>/g, ' ').match(BAD_TEXT) || [])];
    if (bad.length) wrong.push(`Mauer ${i}: ${bad.slice(0, 2).join('; ')}`);
    count.walls += 1;
    count.lines += rel.checked;
    if (english) count.english += 1;
    if (w.sliding && (w.sliding.Nred < 0 || (w.sliding.level && w.sliding.level.Nred < 0))) count.negative += 1;
    if (w.sliding && w.sliding.deep) count.key += 1;
    if (w.geometry.drop > 0) count.inclined += 1;
    if (w.sliding && w.sliding.lift && w.sliding.cohesionWidth) count.width += 1;
    if (w.tipping && w.tipping.liftNone) count.tipZero += 1;
  }
  setLanguage('de', { store: false });
  return { title: 'Lösungsweg Stützmauer: Zufallsmauern mit anhebendem Erddruck nachgerechnet', checks: [
    check(!wrong.length, `${count.walls} Mauern, ${count.lines} Zeilen gehen mit den gezeigten Zahlen auf${wrong.length ? ` – ${wrong.length} falsch: ${wrong.slice(0, 3).join(' | ')}` : ''}`),
    check(count.walls > 45 && count.lines > 1500 && count.key > 8 && count.inclined > 8 && count.width > 8 && count.negative > 3 && count.tipZero > 0 && count.english > 20, `Abgedeckt: ${JSON.stringify(count)}`),
  ] };
}

function wallGroups() {
  const groups = [];
  const cases = [];
  const add = (name, run, extra = {}) => cases.push([name, run, extra]);

  const example = wallRun(wallModel());
  add('Beispiel', example);
  add('Rechteckfall', wallRun(wallModel({ hFL: 100, hFR: 100, bWtop: 80 })));
  add('Wandneigung α = 10°', wallRun(wallModel({}, { alpha: 10 })));
  add('Wandneigung α = −10°', wallRun(wallModel({}, { alpha: -10 })));
  add('stark geneigte Wand (zwei Dreiecke)', wallRun(wallModel({ bWtop: 20 }, { alpha: 30 })));
  add('Kronenüberstand', wallRun(wallModel({ crown: 50, hFL: 100, hFR: 100, bWtop: 80 })));
  add('klaffende Fuge', wallRun(wallModel({ bR: 100, bL: 40 })));
  add('klaffende Fuge über b/2', wallRun(wallModel({ bR: 60, bL: 40 })));
  add('Resultierende ausserhalb', wallRun(wallModel({ bR: 20, bL: 20, bW: 60, bWtop: 40 })));
  add('Mindesterddruck massgebend', wallRun(wallModel({}, {}, (layers) => { layers[0].c = 25; })));
  // Sohlkohäsion nur mit dem Haken „Kohäsion in der Sohle beim Gleiten ansetzen“ (Standard aus)
  add('Kohäsion ohne Mindesterddruck', wallRun(wallModel({ slidingCohesion: true }, { minPressure: false }, (layers) => { layers[0].c = 5; layers[1].c = 10; }), { options: { minPressure: false } }));
  add('Kohäsion, Sohle nur Reibung', wallRun(wallModel({}, {}, (layers) => { layers[0].c = 5; layers[1].c = 10; }), { options: { minPressure: false } }));
  add('Grundwasser', wallRun(wallModel({}, { gws: 2 })));
  // Entscheide vom 08.12.2026: Sohlwasserdruck U (auch Wasser vorn über der Sohle, Achse an der Ferse, 4 Dezimalen),
  // Sohldruck ohne q massgebend, Sohlkohäsion auf b_c bei klaffender Fuge, tiefere Fuge unter der Nocke massgebend
  // (weiche Schicht φ = 10° knapp unter der Sohle)
  const WEAK = (layers) => {
    const passive = layers.filter((l) => l.side === 'passive');
    layers.splice(0, layers.length, { id: 0, side: 'active', h: 5, gamma: 20, phi: 30, c: 0, ME: 30 }, { id: 1, side: 'active', h: 0.05, gamma: 20, phi: 32.5, c: 0, ME: 40 },
      { id: 3, side: 'active', h: 10, gamma: 20, phi: 10, c: 0, ME: 40 }, ...passive);
  };
  // weiche Lage nur zwischen Sohle und Nockenunterkante: Die tiefere Fuge liegt in ihr, die waagrechte im festen Sand darunter
  const WEAK_BAND = (layers) => {
    WEAK(layers);
    const at = layers.findIndex((l) => l.id === 3);
    layers.splice(at, 1, { ...layers[at], h: 0.2 }, { id: 4, side: 'active', h: 10, gamma: 20, phi: 35, c: 0, ME: 40 });
  };
  const WEAK_CLAY = (layers) => { WEAK(layers); Object.assign(layers.find((l) => l.id === 3), { phi: 22, c: 4 }); };
  // fester Boden ab der Nockenunterkante: Die Sohle bleibt massgebend
  const FIRM = (layers) => { WEAK(layers); Object.assign(layers.find((l) => l.id === 1), { h: 0.2, phi: 30 }); Object.assign(layers.find((l) => l.id === 3), { phi: 40 }); };
  add('Grundwasser vorn über der Sohle', wallRun(wallModel({}, { gws: 4.5 })));
  add('Grundwasser, Kippachse Ferse', wallRun(wallModel({ axis: 'heelR' }, { gws: 2 })));
  add('Grundwasser, 4 Dezimalstellen', wallRun(wallModel({ influenceDepth: 3, Js: 0.8 }, { gws: 2 }), { decimals: 4 }), { d: 4 });
  add('Sohldruck ohne q massgebend', wallRun(wallModel({ hW: 150, bL: 10, bR: 320 }, { H: 2 })));
  add('Sohlkohäsion, Fuge klafft', wallRun(wallModel({ slidingCohesion: true, bR: 100, bL: 40 }, {}, (layers) => { layers[1].c = 10; }), { options: { minPressure: false } }));
  add('tiefere Fuge massgebend', wallRun(wallModel({ keyX: 300, keyB: 40, keyT: 30 }, {}, WEAK_BAND)));
  add('waagrechte Fuge massgebend', wallRun(wallModel({ keyX: 300, keyB: 40, keyT: 30 }, {}, WEAK)));
  add('waagrechte Fuge mit Kohäsion', wallRun(wallModel({ keyX: 100, keyB: 40, keyT: 50, soleAngle: 4, slidingCohesion: true }, { q: 10 }, WEAK_CLAY)));
  add('Sohle massgebend mit Nocke', wallRun(wallModel({ keyX: 40, keyB: 80, keyT: 50 }, {}, FIRM)));
  add('tiefere Fuge mit Wasser, 0 Dezimalstellen', wallRun(wallModel({ keyX: 300, keyB: 40, keyT: 30 }, { gws: 3 }, WEAK), { decimals: 0 }), { d: 0 });
  // Wahl „Erddruck auf: Wandrücken“ (wall.pressureOn = 'back'), auch mit geneigter Wand
  add('Wandrücken', wallRun(wallModel({ pressureOn: 'back' }, { beta: 12 })));
  add('Wandrücken, Wandneigung α = 10°', wallRun(wallModel({ pressureOn: 'back' }, { beta: 12, alpha: 10 })));
  add('Ebene, Gelände 12°', wallRun(wallModel({}, { beta: 12 })));
  add('ständige Auflast (Kategorie G)', wallRun(wallModel({}, { qCategory: 'G' })));
  add('ohne Auflast', wallRun(wallModel({}, { q: 0 })));
  add('Kippachse Ferse aussen', wallRun(wallModel({ axis: 'heelR' })));
  add('Kippachse Wand links', wallRun(wallModel({ axis: 'wallL' })));
  add('Setzung', wallRun(wallModel({ influenceDepth: 3, Js: 0.8 })));
  add('Setzung mit klaffender Fuge', wallRun(wallModel({ bR: 100, bL: 40, influenceDepth: 2.5, Js: 0.7 })));
  add('Setzung: J_s fehlt', wallRun(wallModel({ influenceDepth: 3 })));
  add('Fundament über der Sohle', wallRun(wallModel({}, { H: 6 })));
  add('0 Dezimalstellen', wallRun(wallModel({ influenceDepth: 3, Js: 0.8 }), { decimals: 0 }), { d: 0 });
  add('3 Dezimalstellen', wallRun(wallModel({ bR: 100, bL: 40 }), { decimals: 3 }), { d: 3 });
  // neue Mauerformen: schräge Krone, geneigte Sohle, Schubnocke – einzeln, zusammen, mit α, Grundwasser, Kippachse hinten
  const ALL = { crownDrop: 20, soleAngle: 8, keyX: 40, keyB: 80, keyT: 50 };
  add('schräge Krone', wallRun(wallModel({ crownDrop: 15 })));
  add('schräge Krone, luftseitig höher', wallRun(wallModel({ crownDrop: -25, hFL: 100, hFR: 100, bWtop: 80 })));
  add('geneigte Sohle', wallRun(wallModel({ soleAngle: 8 })));
  add('geneigte Sohle, Gleiten nicht erfüllt', wallRun(wallModel({ soleAngle: 5, bR: 100, bL: 40 }, { H: 5 })));
  add('geneigte Sohle, Kippachse Wand rechts', wallRun(wallModel({ soleAngle: 10, axis: 'wallR' })));
  add('geneigte Sohle, Setzung', wallRun(wallModel({ soleAngle: 8, influenceDepth: 3, Js: 0.8 })));
  add('geneigte Sohle, Sohlkohäsion', wallRun(wallModel({ soleAngle: 6, slidingCohesion: true }, {}, (layers) => { layers[0].c = 5; layers[1].c = 10; }), { options: { minPressure: false } }));
  add('Schubnocke', wallRun(wallModel({ keyX: 40, keyB: 80, keyT: 50 })));
  add('Schubnocke vorn, H = 5', wallRun(wallModel({ keyX: 0, keyB: 60, keyT: 40 }, { H: 5 })));
  add('alle neuen Formen', wallRun(wallModel(ALL)));
  add('alle neuen Formen, Sohle 10°', wallRun(wallModel({ ...ALL, soleAngle: 10 })));
  add('alle neuen Formen, Wandneigung α = 10°', wallRun(wallModel(ALL, { alpha: 10 })));
  add('alle neuen Formen, Grundwasser', wallRun(wallModel(ALL, { gws: 2 })));
  add('alle neuen Formen, Kippachse Ferse', wallRun(wallModel({ ...ALL, axis: 'heelR' })));
  add('alle neuen Formen, 3 Dezimalstellen', wallRun(wallModel({ ...ALL, influenceDepth: 3, Js: 0.8 }), { decimals: 3 }), { d: 3 });
  // Entscheide 28.12.2026: Wand zur Erdseite geneigt, δ = 0 – E_av hebt die Mauer an und zählt in den Nachweisen, die damit
  // schlechter werden (mit Auflast, Wasser, geneigter Sohle, Nocke, anderer Kippachse, anderen Dezimalstellen)
  const LEAN = { pressureOn: 'back', bL: 90, bW: 150, bWtop: 60, bR: 40 };
  const lean = (wallPatch = {}, patch = {}, layerPatch = null) => wallModel({ ...LEAN, ...wallPatch }, { alpha: 14, delta: '0', ...patch }, layerPatch);
  add('anhebender Erddruck', wallRun(lean()));
  add('anhebender Erddruck, ohne Auflast', wallRun(lean({}, { q: 0 })));
  add('anhebender Erddruck, ständige Auflast', wallRun(lean({}, { qCategory: 'G' })));
  add('anhebender Erddruck, Grundwasser', wallRun(lean({}, { gws: 2, delta: '1/3' })));
  add('anhebender Erddruck, geneigte Sohle', wallRun(lean({ soleAngle: 6, slidingCohesion: true }, {}, (layers) => { layers[1].c = 6; })));
  add('anhebender Erddruck, Nocke', wallRun(lean({ keyX: 40, keyB: 60, keyT: 50 }, {}, WEAK_CLAY)));
  add('anhebender Erddruck, Kippachse Wand links', wallRun(lean({ axis: 'wallL' })));
  add('anhebender Erddruck, Kippachse Ferse', wallRun(lean({ axis: 'heelR' })));
  add('anhebender Erddruck, 0 Dezimalstellen', wallRun(lean(), { decimals: 0 }), { d: 0 });
  add('anhebender Erddruck, 4 Dezimalstellen', wallRun(lean({ influenceDepth: 3, Js: 0.8 }), { decimals: 4 }), { d: 4 });
  add('ohne Erddruck', wallRun(wallModel(), { ep: null }), { values: false });
  add('Eingabefehler', wallRun(wallModel({ bW: 0 })), { values: false, why: false });

  const checks = [];
  for (const [name, run, extra] of cases) {
    const values = extra.values === false ? null : wallValues(run.wall, extra.d ?? 2);
    checks.push(...caseChecks(`Stützmauer ${name}`, run.render, { values, expectWhy: extra.why !== false }));
    if (extra.d !== 0) {
      setLanguage('de', { store: false });
      const gaps = gapErrors(run.render('exam', 1).html);
      checks.push(check(!gaps.length, `Stützmauer ${name}: „≈“ verdeckt nur das Runden${gaps.length ? ` – ${gaps.length}: ${gaps.slice(0, 2).join(' | ')}` : ''}`));
    }
  }
  groups.push({ title: 'Lösungsweg Stützmauer: Stufen, Sprachen, Zahlen', checks });
  groups.push(upliftGroup());
  groups.push(upliftSentences());
  groups.push(upliftSweep());

  // Inhalt einzelner Fälle
  const content = [];
  setLanguage('de', { store: false });
  const html = (name, mode = 'overview') => cases.find((c) => c[0] === name)[1].render(mode, 1).html;
  const wallOf = (name) => cases.find((c) => c[0] === name)[1].wall;
  content.push(check(wallOf('Beispiel').ok && !wallOf('Beispiel').geometry.rectangles && html('Beispiel').split('Teilfläche (Masse in m)').length === 3, 'Stützmauer Beispiel: Teilflächen-Tabelle für Fundament und Wand'));
  content.push(check(wallOf('Rechteckfall').geometry.rectangles && texLines(html('Rechteckfall'), 'sol-res').some((t) => t.startsWith('A_F = b \\cdot h_{FM}')) && !html('Rechteckfall').includes('Teilfläche (Masse in m)'), 'Stützmauer Rechteckfall: direkte Formeln ohne Tabelle'));
  content.push(check(html('stark geneigte Wand (zwei Dreiecke)').includes('Dreieck unten') && !html('stark geneigte Wand (zwei Dreiecke)').includes('aus den Eckpunkten'), 'Stützmauer stark geneigt: Trapez als zwei Dreiecke'));
  content.push(check(html('Kronenüberstand').includes('(h_W + \\text{ü})'), 'Stützmauer: Kronenüberstand in der Wandhöhe'));
  {
    // Englisch: kein deutsches „ü“, kein doppeltes „triangle“ (A4)
    setLanguage('en', { store: false });
    const crown = html('Kronenüberstand', 'explain');
    const steep = html('stark geneigte Wand (zwei Dreiecke)');
    content.push(check(crown.includes('h_c') && !/\\text\{ü\}|[äöüÄÖÜ]/.test(crown.replace(/<figure[\s\S]*?<\/figure>/g, '')), 'Stützmauer EN: Kronenüberstand h_c, keine Umlaute'));
    content.push(check(!/triangle,? triangle|rectangle,? rectangle/i.test(steep.replace(/<[^>]+>/g, ' ')), 'Stützmauer EN: Form nicht doppelt („triangle, triangle“)'));
    setLanguage('de', { store: false });
  }
  {
    // „H ohne q“: Eine Kraft hat im Schritt nur einen Wert, ausser der Satz zur Kohäsion nennt den neu gerechneten. Der Entscheid
    // hing an den Nachkommastellen: Mit 0 Stellen stand H_stb = 52 und 51 ohne Erklärung (Änderungsprüfung 24.12.2026)
    const wrong = [];
    let recalculated = 0;
    for (const c of [0, 0.2, 0.5, 1, 5]) {
      for (const soleAngle of [3, 5, 10]) {
        for (const decimals of [0, 1, 2, 3]) {
          const run = wallRun(wallModel({ soleAngle }, { q: 10 }, (layers) => { layers[0].c = c; }), { decimals });
          const s0 = run.wall.soilPressure.cases.withoutQ;
          // Erdwiderstand × 0.7 wie beim Gleiten (Entscheid 26.12.2026)
          const total = (resisting) => run.wall.pressures.filter((p) => p.resisting === resisting && (resisting || p.type !== 'surcharge')).reduce((s, p) => s + Math.abs(p.F) * (p.side === 'passive' ? 0.7 : 1), 0);
          const differs = Math.abs(total(true) - s0.Hresisting) > 1e-6 || Math.abs(total(false) - s0.Hdriving) > 1e-6;
          const page = run.render('exam', 1).html;
          const part = page.slice(page.indexOf('Ohne die veränderliche Auflast q'));
          const told = part.includes('Mit Kohäsion fällt ohne q nicht genau');
          const line = texLines(part, 'sol-eq').find((x) => x.startsWith('H_k = H_{\\text{dst}}')) || '';
          const hold = (differs ? s0.Hresisting : total(true)).toFixed(decimals);
          if (told !== differs || !line.includes(` - ${hold}`) || line.includes('E_{\\text{aq}}') === differs) wrong.push(`c ${c}, Sohle ${soleAngle}°, ${decimals} Stellen: ${line}`);
          if (differs) recalculated += 1;
        }
      }
    }
    content.push(check(recalculated > 20 && !wrong.length, `Stützmauer H ohne q: Satz zur Kohäsion bei jeder Zahl der Nachkommastellen, H_stb überall gleich (${recalculated} von 60 neu gerechnet)${wrong.length ? ` – ${wrong.length}: ${wrong.slice(0, 2).join(' | ')}` : ''}`));
  }
  const moments = html('Beispiel');
  const ex = wallOf('Beispiel');
  // Drehpfeile: ↻ = im Uhrzeigersinn = haltend (M ≥ 0 im Rechenkern), ↺ = kippend; je Zeile einer, die Zeile trägt data-sk
  const turnRows = [...moments.matchAll(/<tr[^>]* data-sk="([^"]+)">[\s\S]*?<\/tr>/g)].filter((r) => /[↻↺]/.test(r[0]));
  const used = ex.moments.rows.filter((r) => r.use !== 'none');
  const turnOk = turnRows.length === used.length && used.length < ex.moments.rows.length && turnRows.every((r, i) => r[0].includes(used[i].M >= 0 ? '↻' : '↺') && !r[0].includes(used[i].M >= 0 ? '↺' : '↻'));
  content.push(check(turnOk && !/[↓↑]/.test(moments), `Stützmauer: Momententabelle mit ↻/↺ je Zeile nach dem Vorzeichen von M (${turnRows.length} Zeilen)`));
  {
    // Kippachse hinten: die Gewichte drehen ↺ (kippend), der Erddruck ↻
    const heelHtml = html('Kippachse Ferse aussen');
    const heelRows = wallOf('Kippachse Ferse aussen').moments.rows;
    const rowOf = (id) => (heelHtml.match(new RegExp(`<tr[^>]* data-sk="${id}">[\\s\\S]*?</tr>`)) || [''])[0];
    content.push(check(heelRows[0].M < 0 && rowOf('G_Mauer').includes('↺') && rowOf('G_Mauer').includes('kippend') && rowOf('E_ah1_D').includes('↺') && rowOf('E_ph1_D').includes('↻'),
      'Stützmauer Kippachse Ferse: Gewichte ↺ kippend, Erddruck ↺, Erdwiderstand ↻'));
  }
  {
    // A5: F · Hebel = M geht mit den gezeigten Zahlen auf oder trägt „≈“; Hebel und Lage dreistellig
    const cells = turnRows.map((r) => [...r[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')));
    const three = cells.every((c) => /\d\.\d{3}\b/.test(c[2]) && /^\s*\d+\.\d{3}/.test(c[3]));
    content.push(check(cells.length > 0 && three, 'Stützmauer: Lage und Hebel in der Momententabelle mit drei Stellen'));
    const titles2 = titles(moments).map((t) => t.title.replace(/Skizze$/, ''));
    const at = (word) => titles2.findIndex((t) => t.startsWith(word));
    content.push(check(at('Abmessungen') === 0 && at('Fundament') > 0 && at('Erddruck-Anteile und Momente') > at('Erdlast') && at('Kippen') === at('Erddruck-Anteile und Momente') + 1
      && titles2.filter((t) => /Momente|Erddruck-Anteile/.test(t)).length === 1, `Stützmauer: Reihenfolge Abmessungen → Gewichte → ein Schritt Erddruck-Anteile und Momente → Nachweise (${titles2.join(' | ')})`));
    content.push(check(['wall', 'loads', 'moments', 'proofs'].every((k) => moments.includes(`data-part="${k}"`)), 'Stützmauer: Abschnittstitel Mauer, Gewichte, Momente, Nachweise'));
    // Kontrollsumme und Brückenzeilen: jede Kraft der Tabelle ist aus den Erddruck-Schritten hergeleitet
    content.push(check(/E<sub>aq1<\/sub>/.test(moments) && texLines(moments).some((t) => /^E_\{\\text\{aq1\}\} = /.test(t)) && texLines(moments).some((t) => t.includes('\\checkmark') && /E_\{\\text\{ah\}\}/.test(t)),
      'Stützmauer: Brückenzeilen je Anteil und Kontrollsumme ΣE = E_ah ✓'));
    // nur Endwerte unterstrichen: Zwischenwerte der Nachweise stehen als Formelzeilen
    const resLhs = texLines(moments, 'sol-res').map((t) => t.split(' =')[0]);
    content.push(check(!['N', 'R_d', 'H_d', 'M_V', 'M_H', 'x_R', '\\sigma_m', 'M_{\\text{stb},d}', 'M_{\\text{dst},d}'].some((l) => resLhs.includes(l)) && resLhs.includes('F_K') && resLhs.includes('F_G') && resLhs.includes('\\sigma_{\\max}'),
      'Stützmauer: unterstrichen sind nur Endwerte (F_K, F_G, σ_max …), Zwischenwerte als Formelzeilen'));
    content.push(check(moments.includes('data-verdict="ok"') && html('Kippachse Ferse aussen').includes('data-verdict="bad"'), 'Stützmauer: Urteilszeilen mit data-verdict (ok/bad)'));
  }
  {
    // Grundwasser: sagen, was vernachlässigt ist; Erdlast-Tabelle nummeriert Teilschichten wie die Erddruck-Schritte (A1)
    const gw = html('Grundwasser', 'explain');
    const faces = wallOf('Grundwasser').earthLoads.faces;
    // Entscheid 08.12.2026: Sohlwasserdruck U als eigene Kraft; Beton und Boden mit vollem Gewicht, der Auftrieb steckt in U
    content.push(check(wallOf('Grundwasser').uplift && /Den Auftrieb übernimmt der Wasserdruck U auf die Sohle/.test(gw) && /zählt der Boden hier mit seiner vollen Wichte γ/.test(gw)
      && titles(gw).some((t) => t.title.startsWith('Wasserdruck auf die Sohle')) && !/kein Auftrieb der Mauer angesetzt/.test(gw),
    'Stützmauer Grundwasser: Beton und Boden mit vollem Gewicht, Auftrieb im eigenen Schritt „Wasserdruck auf die Sohle“'));
    const pieces = faces.filter((f) => f.piece > 0).map((f) => `Schicht ${f.nr}.${f.piece}`);
    content.push(check(pieces.length >= 2 && pieces.every((p) => gw.includes(p)) && !gw.includes(`Schicht ${faces.find((f) => f.piece > 0).nr}.${Math.max(...faces.map((f) => f.piece)) + 1}`),
      `Stützmauer Grundwasser: Erdlast-Tabelle mit den Nummern der Teilschichten (${pieces.join(', ')})`));
  }
  {
    // Entscheide vom 08.12.2026 im Lösungsweg
    const stepNames = (name, mode = 'exam') => titles(html(name, mode)).map((t) => t.title);
    const tex = (name, mode = 'exam') => texLines(html(name, mode));
    const fx = (v, d = 2) => fixed(v, d);
    // 1 Sohlwasserdruck: eigener Schritt vor den Momenten; U im Kippen (ΣM_w), im Gleiten (N′ = N − γ_U·U) und im Sohldruck
    for (const name of ['Grundwasser', 'Grundwasser vorn über der Sohle', 'alle neuen Formen, Grundwasser']) {
      const st = stepNames(name);
      const iU = st.findIndex((t) => t.startsWith('Wasserdruck auf die Sohle'));
      const iM = st.findIndex((t) => t.startsWith('Erddruck-Anteile und Momente'));
      content.push(check(wallOf(name).uplift && iU > 0 && iU < iM, `${name}: Schritt „Wasserdruck auf die Sohle“ vor den Momenten`));
    }
    {
      const w = wallOf('Grundwasser');
      const eqs = tex('Grundwasser');
      const MU = fx(w.uplift.U * w.uplift.s);
      content.push(check(eqs.some((t) => t.startsWith('\\Sigma M_{\\text{w}} = ') && t.includes(fx(-w.uplift.M)))
        && eqs.some((t) => t.startsWith('M_{\\text{dst},d} = ') && t.includes(`1.05 \\cdot ${fx(w.tipping.waterRaw)}`)),
      'Grundwasser, Kippen: M_U steht in ΣM_w und zählt × 1.05'));
      // Prüfrunde 26-12: γ_G nur auf der Eigenlast – N′ = N_d − γ_U·U mit N_d = 0.8·N
      content.push(check(eqs.some((t) => t.startsWith(`N_d = \\gamma_{G,\\text{stb}} \\cdot N = 0.8 \\cdot ${fx(w.sliding.N)}`)) && eqs.some((t) => t.startsWith("N' = N_d - \\gamma_U \\cdot U = ") && t.includes(`1.2 \\cdot ${fx(w.uplift.U)}`))
        && eqs.some((t) => t.startsWith("R_d = N' \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}")),
        'Grundwasser, Gleiten: N_d = 0.8·N, N′ = N_d − γ_U·U, R_d mit N′'));
      content.push(check(eqs.filter((t) => t.startsWith('N_S = V_S - U = ')).length === 2 && eqs.some((t) => t.startsWith('M_U = U \\cdot x_U') && t.includes(MU))
        && eqs.some((t) => t.startsWith('x_R = \\dfrac{M_V + M_H - M_U}{N_S}')),
      'Grundwasser, Sohldruck: N_S = V_S − U und M_U (mit und ohne q)'));
      const front = wallOf('Grundwasser vorn über der Sohle').uplift;
      content.push(check(front && Math.abs(front.uToe - 5) < 1e-9 && Math.abs(front.uHeel - 5) < 1e-9 && tex('Grundwasser vorn über der Sohle').some((t) => t.startsWith('z_v = \\max(z_{\\text{GWS}},\\ H) = \\max(4.50,\\ 4.00) = 4.50')),
        'Grundwasser zwischen Gelände vorn und Sohle: z_v = GWS, u_Sp = u_F = 10·(5.0 − 4.5) = 5 kN/m²'));
    }
    // 2 Sohldruck mit und ohne q: beide gerechnet, der massgebende genannt
    for (const [name, gov] of [['Beispiel', 'withQ'], ['Sohldruck ohne q massgebend', 'withoutQ']]) {
      const w = wallOf(name);
      const text = html(name);
      const res = texLines(text, 'sol-res').filter((t) => t.startsWith('\\sigma_{\\max} ='));
      content.push(check(w.soilPressure.governing === gov && res.length === (w.soilPressureEav && w.soilPressureEav.larger ? 3 : 2) // mit E_av ein Wert mehr (Zusatz)
        && text.includes(gov === 'withQ' ? 'Massgebend ist der Fall mit q' : 'Für die Ausmitte e ist der Fall ohne q massgebend, für σ<sub>max</sub> der Fall mit q') && html(name, 'explain').includes('Warum auch ohne q?'),
      `${name}: Sohldruck mit und ohne q, massgebend ${gov === 'withQ' ? 'mit' : 'ohne'} q`));
    }
    content.push(check(!html('ständige Auflast (Kategorie G)').includes('Massgebend ist der Fall') && !html('ohne Auflast').includes('Massgebend ist der Fall'), 'Kategorie G oder q = 0: nur ein Sohldruck-Fall im Text'));
    // 3 geneigte Sohle: der Satz zum Teilsicherheitsbeiwert (siehe newShapeGroup); hier englisch
    setLanguage('en', { store: false });
    content.push(check(html('geneigte Sohle').includes('N′ uses the characteristic H<sub>k</sub>: the partial factor only increases the driving force'), 'geneigte Sohle EN: Satz zum Teilsicherheitsbeiwert'));
    setLanguage('de', { store: false });
    // 4 Sohlkohäsion auf b_c: Fuge klafft → x_R, e und b_c = 3·(b/2 − e) im Text, R_d mit b_c
    {
      const w = wallOf('Sohlkohäsion, Fuge klafft');
      const eqs = tex('Sohlkohäsion, Fuge klafft');
      const cw = w.sliding.cohesionWidth;
      content.push(check(cw && !cw.full && eqs.some((t) => t.startsWith('b_c = 3 \\cdot \\left(\\dfrac{b}{2} - e_{\\text{G}}\\right)') && t.includes(fx(cw.L, 3)))
        && eqs.some((t) => t.startsWith('R_d = ') && t.includes('\\dfrac{c}{\\gamma_c} \\cdot b_c')) && html('Sohlkohäsion, Fuge klafft').includes('c zählt nur auf der gedrückten Breite'),
      `Sohlkohäsion, Fuge klafft: b_c = 3·(b/2 − e_G) = ${fx(cw ? cw.L : NaN, 3)} m im Gleiten`));
      const full = wallOf('Kohäsion ohne Mindesterddruck').sliding.cohesionWidth;
      content.push(check(full && full.full && !tex('Kohäsion ohne Mindesterddruck').some((t) => t.startsWith('b_c =')), 'Sohlkohäsion, e ≤ b/6: ganze Sohle, keine Zeile b_c'));
    }
    // 5 Kippachse Ferse: Hinweis im Kippen, DE und EN, auch in der Prüfungsansicht
    for (const lang of LANGS) {
      setLanguage(lang, { store: false });
      const hint = lang === 'de' ? 'Hinweis: Die Kippachse liegt an der hinteren Fundamentkante' : 'Note: the overturning axis lies at the rear edge of the footing';
      content.push(check(MODES.every((mode) => html('Kippachse Ferse aussen', mode).includes(hint)) && !html('Beispiel').includes(hint) && html('Grundwasser, Kippachse Ferse').includes(hint),
        `Kippachse Ferse aussen: Hinweis im Kippen (${lang})`));
    }
    setLanguage('de', { store: false });
    // 6 tiefere Fuge: eigener Schritt nach dem Gleiten; massgebend genannt; a_N = 0 ein Satz
    {
      const st = stepNames('tiefere Fuge massgebend');
      const iG = st.findIndex((t) => t === 'Gleiten');
      const iK = st.findIndex((t) => t.startsWith('Gleiten in der tieferen Fuge'));
      const w = wallOf('tiefere Fuge massgebend');
      const eqs = tex('tiefere Fuge massgebend');
      content.push(check(w.sliding.governing === 'deep' && iK === iG + 1 && eqs.some((t) => t.startsWith('\\psi = \\arctan')) && eqs.some((t) => t.startsWith('F_G = \\min(F_{G,\\text{Sohle}},\\ F_{G,N},\\ F_{G,\\text{UK}})'))
        && html('tiefere Fuge massgebend').includes('Massgebend ist die tiefere Fuge unter der Schubnocke') && eqs.some((t) => t.startsWith("R_d = N' \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}"))
        && eqs.some((t) => t.startsWith(`V_d = \\gamma_{G,\\text{stb}} \\cdot V = 0.8 \\cdot ${fx(w.sliding.deep.V)}`)) && eqs.some((t) => t.startsWith("N' = V_d \\cdot \\cos \\psi + H_k \\cdot \\sin \\psi")),
      'tiefere Fuge: eigener Schritt nach dem Gleiten, ψ, V_d = γ_G·V, R_d ohne Faktor auf der Reibung, F_G = min(…), massgebend genannt'));
      content.push(check(wallOf('Sohle massgebend mit Nocke').sliding.governing === 'sole' && html('Sohle massgebend mit Nocke').includes('Massgebend bleibt das Gleiten in der Sohle'), 'Schubnocke: Sohle bleibt massgebend (genannt)'));
      // waagrechte Fuge auf der Höhe der Nockenunterkante (Entscheid 26.12.2026): Schritt nach der tieferen Fuge, in jeder Stufe
      // und Sprache mit denselben Zahlen; der Vergleich der drei Werte steht nur hier
      const names = stepNames('waagrechte Fuge massgebend');
      content.push(check(names.findIndex((t) => t.startsWith('Gleiten in der waagrechten Fuge')) === names.findIndex((t) => t.startsWith('Gleiten in der tieferen Fuge')) + 1
        && wallOf('waagrechte Fuge massgebend').sliding.governing === 'level' && html('waagrechte Fuge massgebend').includes('Massgebend ist die waagrechte Fuge auf der Höhe der Nockenunterkante'),
      'waagrechte Fuge: eigener Schritt nach der tieferen Fuge, massgebend genannt'));
      for (const name of ['waagrechte Fuge massgebend', 'waagrechte Fuge mit Kohäsion', 'tiefere Fuge mit Wasser, 0 Dezimalstellen', 'Schubnocke vorn, H = 5', 'Sohle massgebend mit Nocke']) {
        const s = wallOf(name).sliding;
        const wrong = [];
        for (const mode of MODES) {
          for (const lang of LANGS) {
            setLanguage(lang, { store: false });
            const part = html(name, mode).split('<section class="sol-step">').find((x) => /waagrechten Fuge \(Unterkante Nocke\)|horizontal surface \(key underside\)/i.test(x)) || '';
            const lines = texLines(part);
            const f = lines.find((t) => t.startsWith('F_{G,\\text{UK}} = ')) || '';
            const shown = !s.level ? 'fehlt' : s.level.F === Infinity ? '\\infty' : s.level.F.toFixed(2);
            if (!part || /NaN|undefined/.test(part) || !f.includes(shown) || !lines.some((t) => /^F_G = \\min\(/.test(t))) wrong.push(`${mode} ${lang}: ${f}`);
            if (!lines.some((t) => t.startsWith('G_B = ')) || !lines.some((t) => t.startsWith('H_d = ')) || !lines.some((t) => t.startsWith('R_d = '))) wrong.push(`${mode} ${lang}: Zeilen fehlen`);
          }
        }
        setLanguage('de', { store: false });
        content.push(check(!wrong.length, `${name}: F_G,UK, G_B, H_d, R_d und der Vergleich in allen Stufen, DE und EN${wrong.length ? ` – ${wrong.slice(0, 2).join(' | ')}` : ''}`));
      }
      content.push(check(tex('waagrechte Fuge mit Kohäsion').some((t) => t.includes('\\dfrac{c \\cdot b}{\\gamma_c}')) && !stepNames('Beispiel').some((t) => t.startsWith('Gleiten in der waagrechten')),
        'waagrechte Fuge: Kohäsion auf der ganzen Breite; ebene Sohle ohne Nocke: kein Schritt'));
      // Geneigte Sohle ohne Nocke und klaffende Sohle (Entscheide 26.12.2026): dieselben Zeilen in jeder Stufe, DE und EN; ohne Nocke
      // steht nirgends „Nocke“, die gedrückte Breite b_c kommt aus dem Schritt der Sohle
      {
        const way = (wall, layer, mode, lang) => {
          const m = { ...emptyModel(), mode: 'wall', H: 3, T: 0, q: 10, qCategory: 'Q1', gws: null, alpha: 0, beta: 0, delta: '2/3', minPressure: false,
            wall: { ...defaultWall(3), crown: 0, ...wall }, layers: [].concat(layer).map((l, i) => ({ id: i, side: 'active', name: '', h: 14, gamma: 20, phi: 28, c: 0, ME: null, ...l })) };
          const ep = computeEarthPressure(m, wallEarthPressureOptions(m));
          const w = computeWall(m, ep, {});
          setLanguage(lang, { store: false });
          const text = wallSolution(m, ep, w, { mode, decimals: 2 }).html;
          setLanguage('de', { store: false });
          const parts = text.split('<section class="sol-step">');
          return { w, sole: parts.find((x) => /R_d/.test(x) && !/waagrechten Fuge \(|horizontal surface \(/i.test(x) && /Weil die Sohle geneigt ist, folgt|Because the base is inclined, a second/.test(x)) || '', part: parts.find((x) => /waagrechten Fuge \(Unterkante|horizontal surface \((?:key|heel) underside/i.test(x)) || '', all: text };
        };
        const wrong = [];
        for (const mode of MODES) {
          for (const lang of LANGS) {
            const x = way({ soleAngle: 4 }, {}, mode, lang);
            const s = x.w.sliding;
            const lines = texLines(x.part);
            if (!s.level.atHeel || !/Unterkante Ferse|heel underside/.test(x.part) || /Nocke|shear key|key underside|NaN|undefined/.test(x.part) || !x.sole) wrong.push(`${mode} ${lang}: Wörter`);
            if (!lines.some((t) => t.startsWith('F_{G,\\text{UK}} = ') && t.includes(s.level.F.toFixed(2))) || !lines.some((t) => /^F_G = \\min\(F_\{G,\\text\{(?:Sohle|base)\}\},\\ F_\{G,\\text\{UK\}\}\)/.test(t))) wrong.push(`${mode} ${lang}: Zeilen`);
          }
        }
        content.push(check(!wrong.length, `geneigte Sohle ohne Nocke: Schritt „Unterkante Ferse“ mit F_G,UK und dem Vergleich in allen Stufen, DE und EN${wrong.length ? ` – ${wrong.slice(0, 2).join(' | ')}` : ''}`));
        const narrow = { bL: 30, bR: 60, slidingCohesion: true };
        const [flat, tilted] = [{ keyX: 40, keyB: 30, keyT: 40 }, { soleAngle: 4 }].map((form) => way({ ...narrow, ...form }, { c: 5 }, 'exam', 'de'));
        const rd = (x) => texLines(x.part).find((t) => t.startsWith('R_d = ')) || '';
        content.push(check(!flat.w.sliding.cohesionWidth.full && rd(flat).includes('\\dfrac{c \\cdot b_c}{\\gamma_c}') && rd(flat).includes(flat.w.sliding.cohesionWidth.L.toFixed(3)) && flat.part.includes('Die Sohle klafft')
          && !tilted.w.sliding.cohesionWidth.full && rd(tilted).includes('\\dfrac{c \\cdot b_c \\cdot \\cos \\alpha_s}{\\gamma_c}'), 'waagrechte Fuge, klaffende Sohle: c nur auf b_c (geneigte Sohle: b_c·cos α_s)'));
        // Tiefere Fuge bei klaffender Sohle (Entscheid 26.12.2026): l_c gerechnet, vorn oder hinten gedrückt, sonst ein Satz
        {
          const gone = [];
          const plainOf = (x) => x.replace(/<sub>/g, '_').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
          for (const mode of MODES) {
            for (const lang of LANGS) {
              const de = lang === 'de';
              const see = (name, ok) => { if (!ok) gone.push(`${name} ${mode} ${lang}`); };
              const deepOf = (wall, layer) => { const x = way(wall, layer, mode, lang); const p = x.all.split('<section class="sol-step">').find((t) => /tieferen Fuge \(|deeper sliding surface \(/.test(t.slice(0, 400))) || ''; return { s: x.w.sliding, all: x.all, lines: texLines(p), text: plainOf(p), html: p }; };
              const lcLine = (x) => x.lines.find((t) => t.startsWith('l_c = ')) || '';
              const rdLine = (x) => x.lines.find((t) => t.startsWith('R_d = ')) || '';
              const front = deepOf({ ...narrow, bR: 30, keyX: 70, keyB: 30, keyT: 40, soleAngle: 4 }, { c: 4 });
              see('vorn', !front.s.deep.heelSide && front.s.deep.lc < front.s.deep.l && lcLine(front).startsWith('l_c = \\dfrac{b_c \\cdot \\cos \\alpha_s}{\\cos \\psi}') && lcLine(front).includes(front.s.deep.lc.toFixed(3))
                && rdLine(front).includes('\\dfrac{c \\cdot l_c}{\\gamma_c}') && !front.lines.some((t) => t.startsWith('l = ')) && front.text.includes(de ? 'Die Sohle klafft: Auch hier zählt' : 'The base opens: here too'));
              const rear = deepOf({ bL: 220, bW: 40, bWtop: 40, bR: 0, hFL: 30, hFM: 30, hFR: 30, keyX: 200, keyB: 20, keyT: 30, slidingCohesion: true }, { c: 40, phi: 20 });
              see('hinten', rear.s.deep.heelSide && rear.s.deep.lc > 0 && rear.s.deep.lc < rear.s.deep.l && lcLine(rear).startsWith('l_c = \\dfrac{a_N - (b - b_c)}{\\cos \\psi}') && lcLine(rear).includes(rear.s.deep.lc.toFixed(3)) && rear.text.includes(de ? 'nur hinten gedrückt' : 'only at the rear'));
              const none = deepOf({ bL: 220, bW: 40, bWtop: 40, bR: 0, hFL: 30, hFM: 30, hFR: 30, keyX: 20, keyB: 20, keyT: 30, slidingCohesion: true }, { c: 40, phi: 20 });
              see('ohne', none.s.deep.lc === 0 && !lcLine(none) && !rdLine(none).includes('\\gamma_c') && none.text.includes(de ? 'die Kohäsion fällt hier weg' : 'there is no cohesion here'));
              const above = deepOf({ ...narrow, keyX: 10, keyB: 30, keyT: 40 }, { c: 5 });
              see('darüber gedrückt', !above.s.cohesionWidth.full && above.s.deep.lc === above.s.deep.l && above.lines.some((t) => t.startsWith('l = ')) && above.text.includes(de ? 'aber nicht über dieser Fuge' : 'but not above this joint'));
              const only = deepOf({ ...narrow, keyX: 90, keyB: 30, keyT: 40 }, [{ h: 3.85 }, { h: 0.3, c: 8 }, {}]);
              see('nur tiefere Fuge', only.s.sole.c === 0 && only.s.level.layer.c === 0 && only.s.deep.layer.c === 8 && texLines(only.all).some((t) => t.startsWith('b_c = ')) && plainOf(only.all).includes(de ? 'braucht erst die tiefere Fuge darunter' : 'only needed for the deeper sliding surface below'));
              // auch in der Stufe „Prüfung“ sichtbar: was l_c ist und warum die Kohäsion fehlt (sol-given)
              see('sichtbar', [[front, /l_c: (?:Teil der Fuge|part of the joint)/], [rear, /l_c: (?:Teil der Fuge|part of the joint)/], [none, /l_c = 0/]].every(([x, re]) => (x.html.match(/<p class="[^"]*sol-given[^"]*">[\s\S]*?<\/p>/g) || []).some((t) => re.test(plainOf(t)))));
              see('leere Werte', ![front, rear, none, above, only].some((x) => /NaN|undefined/.test(x.text)));
            }
          }
          setLanguage('de', { store: false });
          content.push(check(!gone.length, `tiefere Fuge, klaffende Sohle: l_c vorn und hinten gedrückt, l_c = 0, ganze Länge, b_c nur für sie (alle Stufen, DE und EN)${gone.length ? ` – ${gone.slice(0, 3).join(' | ')}` : ''}`));
        }
        // Gegenprüfung 26.12.2026: Schichtgrenze in der Fuge, Schlusssatz der Sohle, Ferse tiefer als die Nocke, Teilbreiten, a_N = 0
        const off = [];
        const words = (x) => x.replace(/<sub>/g, '_').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
        for (const lang of LANGS) {
          const de = lang === 'de';
          const see = (name, ok) => { if (!ok) off.push(`${name} ${lang}`); };
          const edge = way({ keyX: 40, keyB: 30, keyT: 40 }, [{ h: 4.15, phi: 22 }, { phi: 35 }], 'exam', lang);
          see('Grenze', edge.w.sliding.level.layer.nr === 1 && words(edge.part).includes(de ? 'genau auf der Grenze der Schichten 1 und 2' : 'exactly on the boundary of layers 1 and 2') && words(edge.part).includes(`${de ? 'wäre R_d =' : 'R_d would be'} ${edge.w.sliding.level.border.Rd.toFixed(2)} kN/m`) && rd(edge).includes('22^'));
          const heel = way({ soleAngle: 15, keyX: 40, keyB: 20, keyT: 10 }, {}, 'explain', lang);
          see('Ferse tiefer als Nocke', heel.w.sliding.level.atHeel && !/auf der Höhe der Nockenunterkante|at the level of the key underside|diese(?:r|n) grösseren Tiefe|greater depth/.test(words(heel.part)) && words(heel.part).includes(de ? 'Die Nocke hilft in dieser Fuge kaum' : 'The key hardly helps'));
          const cut = way({ soleAngle: 10 }, [{ h: 3.85, phi: 30 }, { phi: 31 }], 'exam', lang);
          const [c0] = cut.w.sliding.level.block.cuts;
          see('Teilbreite', cut.w.sliding.level.block.cuts.length === 1 && Math.abs(c0.x - 0.1 / Math.tan((10 * Math.PI) / 180)) < 1e-6 && texLines(cut.part).some((t) => t.startsWith('x = \\dfrac{z - D}{\\tan \\alpha_s}') && t.includes(c0.x.toFixed(3))) && words(cut.part).includes(c0.x.toFixed(3)));
          const front = way({ keyX: 0, keyB: 40, keyT: 30 }, {}, 'exam', lang);
          see('a_N = 0', words(front.all).includes(de ? 'folgt noch eine zweite Fuge: waagrecht' : 'a second surface follows: horizontal') && !/zwei weitere Fugen|two more surfaces/.test(front.all));
          const ends = [way({}, { phi: 38 }, 'exam', lang), way({ keyX: 40, keyB: 30, keyT: 40 }, { phi: 38 }, 'exam', lang), way({ soleAngle: 4 }, { phi: 38 }, 'exam', lang)];
          see('Schlusssatz', ends.every((x) => (x.w.sliding.level ? x.w.sliding.soleOk : x.w.sliding.ok) && /Gleiten ist erfüllt|sliding is satisfied\./i.test(words(x.all).replace(/decides whether sliding is satisfied\./g, '')) === !x.w.sliding.level && /entscheidet der Vergleich aller Fugen|comparison of all surfaces decides/.test(words(x.all)) === Boolean(x.w.sliding.level)));
          const deepMix = way({ keyX: 100, keyB: 30, keyT: 60 }, [{ h: 3.95 }, { phi: 33 }], 'exam', lang);
          see('tiefere Fuge durch zwei Schichten', String(deepMix.w.sliding.deep.mixed) === '1,2' && words(deepMix.all).includes(de ? 'Die Fuge läuft durch die Schichten 1 und 2.' : 'The joint runs through layers 1 and 2.'));
        }
        content.push(check(!off.length, `Gleitfugen: Schichtgrenze, Schlusssatz der Sohle, Ferse tiefer als Nocke, Teilbreiten, a_N = 0, tiefere Fuge durch zwei Schichten (DE, EN)${off.length ? ` – ${off.join(', ')}` : ''}`));
        // Sand in der Sohle, Lehm mit c an der Fuge: b_c steht trotzdem gerechnet beim Gleiten in der Sohle
        const below = way({ ...narrow, keyX: 40, keyB: 30, keyT: 40 }, [{ h: 3.9 }, { c: 5 }], 'exam', 'de');
        content.push(check(below.w.sliding.sole.c === 0 && below.w.sliding.level.layer.c === 5 && texLines(below.all).some((t) => t.startsWith('b_c = ')) && below.all.includes('Die Schicht in der Sohle hat keine Kohäsion'), 'waagrechte Fuge: b_c auch gerechnet, wenn nur der Boden an der Fuge Kohäsion hat'));
      }
      // Kohäsion und Mindesterddruck im Streifen zwischen Sohle und Fuge (gemeinsamer Stand 26.12.2026): Wechselt der massgebende
      // Druck erst dort oder endet dort die Zugzone, steht die Rechnung dazu da; die Summen gehen aus den gezeigten Zeilen auf
      {
        const joint = (layers, minPressure, lang) => {
          const m = { ...emptyModel(), mode: 'wall', H: 3, T: 0, q: 10, qCategory: 'Q1', gws: null, alpha: 0, beta: 0, delta: '2/3', minPressure,
            wall: { ...defaultWall(3), crown: 0, keyX: 60, keyB: 40, keyT: 90 }, layers: layers.map((l, i) => ({ id: i, side: 'active', name: '', h: 14, gamma: 20, phi: 22, c: 0, ME: null, ...l })) };
          const ep = computeEarthPressure(m, wallEarthPressureOptions(m));
          const w = computeWall(m, ep, {});
          setLanguage(lang, { store: false });
          const text = wallSolution(m, ep, w, { mode: 'exam', decimals: 2 }).html;
          setLanguage('de', { store: false });
          const part = text.split('<section class="sol-step">').find((x) => /waagrechten Fuge \(Unterkante Nocke\)|horizontal surface \(key underside\)/i.test(x)) || '';
          return { w, k: w.sliding.level, part, lines: texLines(part) };
        };
        const last = (t) => Number((/(-?\d+\.\d+)[^\d.]*$/.exec(t.replace(/\\,\\text\{[^{}]*\}(\^\{2\})?/g, '')) || [])[1]);
        // je Summe: Wert bis zur Sohle + gezeigte ΔE = Wert bis zur Fuge
        const adds = ({ w, k, lines }) => [['ah', w.sliding.EEarth, k.EEarth], ['aq', w.sliding.ESurcharge, k.ESurcharge], ['c', w.sliding.ECoh, k.ECoh]].every(([tag, from, to]) => {
          const parts = lines.filter((t) => t.startsWith(`\\Delta E_{\\text{${tag}`)).map(last);
          return Math.abs(from + parts.reduce((x, y) => x + y, 0) - to) < 0.006 * (parts.length + 1);
        });
        const [turnDe, turnEn] = LANGS.map((lang) => joint([{ phi: 25, c: 13 }], true, lang));
        const cut = turnDe.k.ep.active.parts[0];
        content.push(check(turnDe.w.pressures.every((p) => p.side !== 'active' || p.source === 'min') && cut.cutBelow === 'min' && cut.bottom > 3.8 && cut.bottom < turnDe.k.depth
          && [turnDe, turnEn].every((x) => x.lines.some((t) => t.includes('\\dfrac{e_{\\text{c}}}{K_{\\text{ah1}} - K_{\\text{ah1,min}}} = \\dfrac{15.294}{0.346 - 0.179}') && t.includes('91.579')) && x.lines.some((t) => t.startsWith('h = \\dfrac{\\sigma_') && t.includes('0.329')) && adds(x))
          && turnDe.part.includes('Mindesterddruck und Erddruck mit Kohäsion gleich gross') && turnEn.part.includes('the minimum earth pressure and the earth pressure with cohesion are equal'),
        'waagrechte Fuge: Der massgebende Druck wechselt erst zwischen Sohle und Fuge – σ_v und Höhe gerechnet, Summen gehen auf (DE, EN)'));
        const [zoneDe, zoneEn] = LANGS.map((lang) => joint([{ h: 3.6, phi: 30, gamma: 18 }, { c: 27 }], false, lang));
        content.push(check(!zoneDe.w.pressures.some((p) => p.side === 'active' && p.nr === 2) && zoneDe.k.pressures.some((p) => p.nr === 2 && p.tStart > 0)
          && [zoneDe, zoneEn].every((x) => x.lines.some((t) => t.startsWith('t_0 = \\dfrac{e_{\\text{c}} - ') && t.includes('\\dfrac{33.809 - 29.322}{20 \\cdot 0.392} = 0.572')) && x.lines.some((t) => t.startsWith('h_p = h - t_0 = 1.050 - 0.572')) && adds(x))
          && zoneDe.part.includes('er beginnt erst unter der Sohle') && zoneEn.part.includes('it only begins below the base') && !/wechselt der massgebende Ansatz|changes the governing assumption/.test(zoneDe.part + zoneEn.part),
        'waagrechte Fuge: Zugzone endet unter der Sohle – t_0 und h_p gerechnet, richtiger Grund, Summen gehen auf (DE, EN)'));
        // Zeichen und Sätze (Lesertest 26.12.2026): jede Summe mit eigenem ΣΔE, der Mindesterddruck heisst wie in den Schritten vorher
        const sums = (x) => x.lines.map((t) => /\\Sigma \\Delta E_\{\\text\{(\w+)\}\}/.exec(t)).filter(Boolean).map((t) => t[1]);
        content.push(check([turnDe, turnEn].every((x) => sums(x).length > 1 && new Set(sums(x)).size === sums(x).length && !x.lines.some((t) => /\\Sigma \\Delta E(?!_)/.test(t) || /e_\{\\text\{min/.test(t)) && x.lines.some((t) => /e_\{\\text\{ah[\d.]+,min,/.test(t))),
          `waagrechte Fuge: eigene Zeichen der Streifen (${sums(turnDe).join(', ')}), e_ah,min wie im Erddruck`));
        const none = joint([{ h: 3.6, phi: 30, gamma: 18 }, { c: 40 }], false, 'de');
        content.push(check(none.part.includes('Hier gibt es keinen Erddruck') && !none.lines.some((t) => t.startsWith('\\Delta E_{\\text{ah2}}')) && !none.part.includes('reichen Erddruck und Erdwiderstand schon beim Gleiten'), 'waagrechte Fuge: Schicht 2 bleibt ganz in der Zugzone, ein Satz'));
        // neue Schicht unter der Sohle: beide Beiwerte hergeleitet, Vergleich der zwei Drücke
        for (const [c, words] of [[15, 'gleich gross; darunter'], [3, 'Er ist in dieser Schicht massgebend'], [30, 'Der Mindesterddruck bleibt massgebend']]) {
          const x = joint([{ h: 3.8, phi: 30, gamma: 18 }, { c }], true, 'de');
          const count = (name) => x.lines.filter((t) => t.startsWith(`K_{\\text{${name}}} = \\dfrac`)).length;
          content.push(check(x.part.includes(words) && count('ah2') === count('ah2,min') && count('ah2') > 0 && x.lines.filter((t) => t.startsWith('e_{\\text{c}} = 2')).length === 1 && adds(x),
            `waagrechte Fuge: neue Schicht unter der Sohle mit c = ${c} – K_ah und K_ah,min hergeleitet, Vergleich genannt, Summen gehen auf`));
        }
      }
      const toe = html('Schubnocke vorn, H = 5');
      content.push(check(wallOf('Schubnocke vorn, H = 5').sliding.deep.skipped && toe.includes('diese Fuge entfällt') && !texLines(toe).some((t) => t.startsWith('\\psi =')),
        'Nocke an der Spornspitze: ein Satz, kein Nachweis'));
      const wet = tex('tiefere Fuge mit Wasser, 0 Dezimalstellen');
      content.push(check(wet.some((t) => t.startsWith("N' = V_d \\cdot \\cos \\psi + H_k \\cdot \\sin \\psi - \\gamma_U \\cdot U")) && wet.some((t) => t.startsWith('G_K = \\gamma \\cdot A_K')) && wet.some((t) => t.startsWith('U_K = \\gamma_w \\cdot A_'))
        && wet.some((t) => t.startsWith('V_d = \\gamma_{G,\\text{stb}} \\cdot V - \\gamma_U \\cdot U_K')) && wet.some((t) => t.startsWith('U_B = \\gamma_w \\cdot A_w')) && wet.some((t) => t.startsWith('V_d = \\gamma_{G,\\text{stb}} \\cdot V - \\gamma_U \\cdot U_B')),
        'Fugen mit Wasser: U auf der Fuge, Boden mit γ, sein Auftrieb U_K bzw. U_B mit γ_U'));
      // keine Nocke: kein Schritt
      content.push(check(!stepNames('Beispiel').some((t) => t.startsWith('Gleiten in der tieferen Fuge')), 'ohne Nocke: kein Schritt „tiefere Fuge“'));
    }
  }
  const gap = wallOf('klaffende Fuge');
  content.push(check(gap.soilPressure.gaping && gap.soilPressure.valid && html('klaffende Fuge').includes('b_{\\text{Druck}} = 3 \\cdot a_R = '), 'Stützmauer klaffende Fuge: b_Druck = 3·a_R'));
  content.push(check(html('klaffende Fuge über b/2').includes('Die Fuge klafft über mehr als die halbe Sohle'), 'Stützmauer: Fuge klafft über mehr als b/2'));
  content.push(check(!wallOf('Resultierende ausserhalb').soilPressure.valid && html('Resultierende ausserhalb').includes('Die Resultierende liegt ausserhalb der Fundamentsohle'), 'Stützmauer: Resultierende ausserhalb der Sohle gemeldet'));
  for (const mode of MODES) {
    content.push(check(wallOf('Mindesterddruck massgebend').pressures.some((p) => p.source === 'min')
      && /sol-given">In Schicht 1 ist der Mindesterddruck massgebend/.test(html('Mindesterddruck massgebend', mode)), `Stützmauer Mindesterddruck: im Text genannt (${mode}, auch in der Prüfung sichtbar)`));
  }
  content.push(check(wallOf('Kohäsion ohne Mindesterddruck').moments.sums.cohesionRaw > 0 && html('Kohäsion ohne Mindesterddruck').includes('E<sub>c1</sub>'), 'Stützmauer Kohäsion: Anteil E_c und ΣM_c'));
  content.push(check(wallOf('Kohäsion ohne Mindesterddruck').sliding.Rcohesion > 0 && texLines(html('Kohäsion ohne Mindesterddruck')).some((t) => t.startsWith('R_d =') && t.includes('\\dfrac{c}{\\gamma_c} \\cdot b')), 'Stützmauer: Sohlkohäsion c/γ_c·b im Gleitwiderstand'));
  {
    const plain = wallOf('Kohäsion, Sohle nur Reibung');
    const text = html('Kohäsion, Sohle nur Reibung');
    content.push(check(!plain.sliding.cohesionUsed && plain.sliding.Rcohesion === 0 && plain.sliding.sole.c > 0
      && !texLines(text).some((t) => t.startsWith('R_d =') && t.includes('\\gamma_c'))
      && text.includes('Die Kohäsion in der Sohle ist nicht angesetzt'), 'Stützmauer: ohne Haken R_d nur aus Reibung, mit Hinweis'));
  }
  {
    // Ebene durch das Fersenende: Lage, Höhe und Beginn von z im Text; Anteil der Auflast als E_aq mit eigenem Faktor
    const ex = wallOf('Beispiel');
    const text = html('Beispiel');
    const eqs = texLines(text, 'sol-res').concat(texLines(text, 'sol-eq'));
    content.push(check(ex.pressurePlane && ex.pressurePlane.heel && text.includes('lotrechte Ebene durch das Fersenende')
      && text.includes(`x = ${fixed(ex.pressurePlane.x, 2)} m`), 'Stützmauer: Erddruck auf der Ebene durch das Fersenende im Text'));
    const q = ex.pressures.filter((p) => p.type === 'surcharge');
    content.push(check(q.length > 0 && text.includes('E<sub>aq1</sub>') && ex.moments.sums.surchargeRaw > 0
      && eqs.some((t) => t.startsWith('\\Sigma M_{\\text{q}} = '))
      && eqs.some((t) => t.startsWith('M_{\\text{dst},d} = ') && t.includes('1.5 \\cdot'))
      && eqs.some((t) => t.startsWith('H_d = \\gamma_E \\cdot H_{\\text{E}} + \\gamma_Q \\cdot E_{\\text{aq}}')), 'Stützmauer: Auflast-Anteil E_aq mit γ_Q beim Kippen und Gleiten'));
  }
  {
    // Wahl „Wandrücken“: Lösungsweg nennt den Weg und verweist auf die Ebene durch das Fersenende (Kap. 10)
    const back = wallOf('Wandrücken');
    const heel = wallOf('Ebene, Gelände 12°');
    const text = html('Wandrücken');
    content.push(check(back.ok && back.pressurePlane.route === 'back' && !back.pressurePlane.heel && text.includes('Gewählt: Erddruck auf den Wandrücken')
      && text.includes(`D = ${fixed(back.geometry.D, 2)} m`) && /sol-given">Gewählt: Erddruck auf den Wandrücken[^<]*Das Skript \(Kap\. 10\) setzt ihn auf die lotrechte Ebene durch das Fersenende an/.test(html('Wandrücken', 'exam'))
      && text.includes('der Erdkeil über OK Gelände an der Wand zählt darum nicht als Gewicht') && !text.includes('lotrechte Ebene durch das Fersenende (x ='),
    'Stützmauer, Wahl „Wandrücken“: gewählter Weg und Hinweis auf die Ebene durch das Fersenende im Text'));
    content.push(check(heel.ok && back.earthLoads.active.G < heel.earthLoads.active.G && back.sliding.EAct < heel.sliding.EAct && back.tipping.S > heel.tipping.S,
      'Stützmauer, Gelände 12°: Wandrücken mit weniger Erde und weniger Erddruck als die Ebene durch das Fersenende'));
    content.push(check(html('Wandrücken, Wandneigung α = 10°').includes('(Wandneigung α = 10°)'), 'Stützmauer, Wahl „Wandrücken“ mit geneigter Wand: α im Text'));
    setLanguage('en', { store: false });
    content.push(check(html('Wandrücken').includes('Chosen: earth pressure on the back of the wall') && html('Wandrücken').includes('vertical plane through the heel end'),
      'Stützmauer, Wahl „Wandrücken“: englischer Text'));
    setLanguage('de', { store: false });
  }
  content.push(check(html('Grundwasser').includes('E<sub>w1</sub>') && html('Grundwasser').includes('γ′'), 'Stützmauer Grundwasser: Wasserdruck und γ′'));
  // Prüfrunde 3, M1: die treibenden Horizontalkräfte heissen H_dst (mit Wasser, vor Kohäsion), nicht noch einmal E_ah.
  // Seit dem eigenen Faktor für Wasser (× 1.20 beim Gleiten) und Auflast steht in H_d der Bodenanteil H_E = H_dst − E_aq − E_w.
  {
    const water = cases.find((c) => c[0] === 'Grundwasser')[1].render('exam', 1).html;
    const eqs = texLines(water, 'sol-eq').concat(texLines(water, 'sol-res'));
    content.push(check(eqs.some((t) => t.startsWith('H_{\\text{dst}} = ')) && !eqs.some((t) => t.startsWith('E_{\\text{ah}} = '))
      && eqs.some((t) => t.startsWith('H_d = \\gamma_E \\cdot H_{\\text{E}}') && t.includes('\\gamma_W \\cdot E_{\\text{w}}') && t.includes('1.2'))
      && water.includes('H<sub>dst</sub>: alle treibenden Anteile aus der Momententabelle, mit dem Wasserdruck'), 'Stützmauer Gleiten: H_dst statt E_ah, mit Hinweis auf den Wasserdruck'));
    // Prüfrunde 3, K9: lange Summen ohne eigenes \allowbreak (KaTeX bricht nach den Rechenzeichen selbst um)
    content.push(check(!water.includes('\\allowbreak {}') && eqs.some((t) => (t.match(/ \+ /g) || []).length >= 4), 'Stützmauer: lange Summen ohne \\allowbreak, gleiche Abstände'));
  }
  content.push(check(wallOf('ständige Auflast (Kategorie G)').surcharge.resisting && texLines(html('ständige Auflast (Kategorie G)')).some((t) => t.startsWith('N = G_{\\text{Mauer}} + G_{\\text{Erde}} + G_q')), 'Stützmauer Kategorie G: Auflast hält und gibt Reibung'));
  content.push(check(!html('ohne Auflast').includes('Auflast auf der Ferse'), 'Stützmauer ohne Auflast: kein Auflast-Schritt'));
  content.push(check(!wallOf('Kippachse Ferse aussen').tipping.ok && html('Kippachse Ferse aussen').includes('Kippen ist nicht erfüllt') && shownValues(html('Kippachse Ferse aussen'), 'a_{\\text{Mauer}}').length === 1 && shownValues(html('Kippachse Ferse aussen'), 'a_{\\text{Mauer}}')[0].startsWith('-'), 'Stützmauer Kippachse Ferse: Hebel a = x − x_K, Kippen nicht erfüllt'));
  content.push(check(html('Setzung').includes('Setzung') && results(html('Setzung'), 's').length === 1, 'Stützmauer: Setzung gerechnet'));
  content.push(check(texLines(html('Setzung mit klaffender Fuge'), 'sol-eq').some((t) => t.includes('B = b_{\\text{Druck}}')), 'Stützmauer: Setzung mit Druckbreite bei klaffender Fuge'));
  content.push(check(html('Setzung: J_s fehlt').includes('Für die Setzung braucht es Einflusstiefe und Setzungsbeiwert J<sub>s</sub>.'), 'Stützmauer: fehlendes J_s mit Index gemeldet'));
  content.push(check(html('Fundament über der Sohle').includes('liegt höher als das Gelände vor der Mauer') && texLines(html('Fundament über der Sohle'), 'sol-res').some((t) => t.startsWith('T = \\max(0,\\ D - H)')), 'Stützmauer: Fundament über der Sohle gemeldet, T = max(0, D − H)'));
  {
    const out = cases.find((c) => c[0] === 'ohne Erddruck')[1].render('overview', 1);
    content.push(check(out.steps === 5 && out.html.includes('Eigengewicht der Stützmauer') && out.html.includes('Für die Stützmauer fehlt der aktive Erddruck.'), 'Stützmauer ohne Erddruck: Geometrie und Eigengewicht, dann Hinweis'));
    const bad = cases.find((c) => c[0] === 'Eingabefehler')[1].render('overview', 1);
    content.push(check(bad.steps === 1 && bad.html.includes('Wandbreite unten muss eine Zahl grösser als 0 cm sein.'), 'Stützmauer Eingabefehler: nur Hinweis-Schritt mit Meldung'));
  }
  {
    setLanguage('en', { store: false });
    const en = cases.find((c) => c[0] === 'Beispiel')[1].render('exam', 1).html;
    content.push(check(en.includes('G_{\\text{wall}}') && en.includes('\\gamma_{\\text{stab}}') && !en.replace(/ data-sk="[^"]*"/g, '').includes('Mauer'), 'Stützmauer EN: englische Symbole (G_wall, γ_stab; die Ids der Verknüpfung sind sprachneutral)'));
    setLanguage('de', { store: false });
  }
  const empties = [
    ['null', () => wallSolution(null, null, null, { mode: 'explain', start: 4 })],
    ['{}', () => wallSolution({}, {}, {}, { mode: 'exam', start: 4 })],
    ['undefined', () => wallSolution(undefined, undefined, undefined)],
    ['ohne Modell', () => wallSolution(null, null, computeWall(null, null), { start: 4 })],
  ];
  for (const [name, fn] of empties) {
    let out = null;
    let error = '';
    try {
      out = fn();
    } catch (e) {
      error = String(e && e.stack ? e.stack : e);
    }
    const start = name === 'undefined' ? 1 : 4;
    const ok = !error && out && out.steps >= 1 && titles(out.html)[0]?.n === start && !htmlProblems(out.html).length && !BAD_TEXT.test(out.html.replace(/<[^>]*>/g, ' '));
    content.push(check(ok, `Stützmauer ${name}: kein Absturz, Hinweis-Schritt ab start${error ? ` – ${error}` : ''}`));
  }
  groups.push({ title: 'Lösungsweg Stützmauer: Inhalt', checks: content });
  groups.push(newShapeGroup(cases));
  groups.push(checkedTextGroup());
  return groups;
}

export function testGroups() {
  const before = lang();
  try {
    return [...sheetGroups(), ...wallGroups()];
  } finally {
    setLanguage(before, { store: false });
  }
}
