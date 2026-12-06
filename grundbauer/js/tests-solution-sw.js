// Tests: Lösungsweg Spundwand (solution-sheet.js) und Stützmauer (solution-wall.js). Läuft ohne DOM.
// Geprüft wird je Fall in allen drei Stufen (Übersicht, Prüfung, Erklärt) und in beiden Sprachen: gültiges HTML ohne
// NaN/undefined, steps = Anzahl der Schritte, Nummern ab start, why() nur im Erklärmodus, dieselben Schritte in allen
// Stufen, englische Titel ohne deutsche Wörter, „=“/„≈“ passend zu den gezeigten Zahlen, und die gezeigten Ergebnisse
// = Werte der Rechenmodule.
// Beiwerte α, β, δ sind frei erfundene Zahlen (keine Tabellenwerte aus einer Unterlage).
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone } from './model.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeSheetPile, coefSituationKey } from './sheet-pile.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { sheetSolution } from './solution-sheet.js';
import { wallSolution } from './solution-wall.js';
import { fixed } from '../shared/format.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const MODES = ['overview', 'exam', 'explain'];
const LANGS = ['de', 'en'];

// Erfundene Beiwerte für die Tests
const COEF = { coefAlpha: 1.37, coefBeta: 0.183, coefDelta: 137 };

// ---------- HTML lesen ----------

const unescape = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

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

const BAD_TEXT = /NaN|undefined|\[object|Infinity|null\b/;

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

// Rechenausdruck aus gezeigten Zahlen → Zahl, sonst null
function evaluate(seg) {
  let s = seg;
  s = s.replace(/\\allowbreak/g, ' ');
  s = s.replace(/\\left\|/g, 'ABS(').replace(/\\right\|/g, ')');
  s = s.replace(/\\left|\\right/g, '');
  s = s.replace(/\\,\\text\{[^{}]*\}(\^\{\d+\}\\text\{[^{}]*\})*/g, '');
  s = s.replace(/\\tan\s*([\d.]+)\^\{\\circ\}/g, 'TAN($1)');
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
  if (!/^[\d.\s+\-*/(),ABSMXTN]*$/.test(s)) return null;
  if (/[A-Z]/.test(s.replace(/ABS|MAX|TAN/g, ''))) return null;
  if (!/[+\-*/]|ABS|MAX|TAN/.test(s.replace(/^\s*-/, ''))) return null;
  try {
    // eslint-disable-next-line no-new-func
    const value = new Function('ABS', 'MAX', 'TAN', `return (${s});`)(Math.abs, Math.max, (x) => Math.tan((x * Math.PI) / 180));
    return Number.isFinite(value) ? value : null;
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

function sheetModel(id, patch = {}, sheetPatch = {}) {
  const ex = EXAMPLES.find((e) => e.id === id);
  const model = sanitizeModel(clone(ex.model));
  Object.assign(model.sheetPile, COEF, sheetPatch);
  Object.assign(model, patch);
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
    const add = (label, lhs, value, digits = d) => {
      if (typeof value === 'number' && Number.isFinite(value)) list.push([label, result(html, lhs), fixed(value, digits)]);
    };
    add("H'", "H'", sheet.Hfict);
    add('L', 'L', sheet.L);
    add('T_erf', 'T_{\\text{erf}}', sheet.Treq);
    add('M_max', 'M_{\\max}', sheet.M);
    if (sheet.anchored) add('A', 'A', sheet.A);
    if (sheet.W) for (const steel of ['S240', 'S270', 'S355']) add(`W_erf ${steel}`, `W_{\\text{erf},\\,${steel}}`, sheet.W[steel]);
    const hyd = sheet.hydraulic;
    if (hyd && hyd.needed && hyd.valid) {
      add('h_w', 'h_w', hyd.hw, Math.max(2, d));
      add('F', 'F', hyd.F, Math.max(2, d));
      if (!hyd.treqInfinite) add('t_erf', 't_{\\text{erf}}', hyd.treq);
    }
    if (Number.isFinite(sheet.Tgov)) {
      add('T_massg', 'T_{\\text{massg}}', sheet.Tgov);
      add('L_Profil', 'L_{\\text{Profil}}', sheet.length);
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
  cases.push(['γ′ = 0 (t_erf unendlich)', inf, { values: sheetValues(inf.sheet), sheet: inf.sheet }]);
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
    content.push(check(html.includes(`\\text{Fall}\\ ${opts.case}`) && opts.sheet.case === opts.case, `Spundwand ${name}: Grundwasserfall ${opts.case} gezeigt`));
  }
  {
    const html = anchor.render('exam', 1).html;
    content.push(check(anchor.sheet.TgovBy === 'hydraulic' && html.includes('Massgebend ist der hydraulische Grundbruch'), 'Spundwand verankert: Grundbruch als massgebend genannt'));
    content.push(check(html.includes('aus deiner Unterlage (Kap. 8)') || html.includes('Aus deiner Unterlage (Kap. 8)'), 'Spundwand: Beiwerte heissen „aus deiner Unterlage (Kap. 8)“'));
    content.push(check(html.includes('einfach verankert, Fall 3, φ = 32.5°'), 'Spundwand: Situation der Beiwerte (verankert, Fall, φ) genannt'));
    content.push(check(html.includes('\\delta = \\dfrac{137}{1000} = 0.137'), 'Spundwand: δ als Tausenderwert umgerechnet'));
    setLanguage('en', { store: false });
    const en = anchor.render('exam', 1).html;
    content.push(check(en.includes('from your course table (chapter 8)') || en.includes('From your course table (chapter 8)'), 'Spundwand EN: „from your course table (chapter 8)“'));
    setLanguage('de', { store: false });
  }
  {
    const html = missing.render('overview', 1).html;
    content.push(check(!results(html, 'L').length && !results(html, 'M_{\\max}').length && html.includes('Hydraulischer Grundbruch'), 'Spundwand ohne Beiwerte: keine Länge, kein Moment, Grundbruch trotzdem'));
    const dec = deltaDec.render('overview', 1).html;
    content.push(check(result(dec, 'A') === result(anchor.render('overview', 1).html, 'A'), 'Spundwand: δ = 0.137 und δ = 137 ergeben dieselbe Ankerkraft'));
    const st = stale.render('overview', 1).html;
    content.push(check(stale.sheet.coef.stale && st.includes('Achtung: Die Beiwerte wurden für einfach verankert, Fall 4, φ = 25° eingegeben, gerechnet wird jetzt für unverankert, Fall 1, φ = 30°.'), 'Spundwand: Hinweis bei Beiwerten für eine andere Situation'));
    const ly = lay.render('overview', 1).html;
    content.push(check(!lay.sheet.soil && ly.includes('Kap. 8 ist hier nicht anwendbar') && results(ly, 'F').length === 1, 'Spundwand geschichtet: Kap. 8 nicht anwendbar, Grundbruch gerechnet'));
    const inff = inf.render('overview', 1).html;
    content.push(check(inf.sheet.hydraulic.treqInfinite && inff.includes('\\infty'), 'Spundwand γ′ = 0: erforderliche Tiefe ∞'));
    const fr = free.render('overview', 1).html;
    content.push(check(free.sheet.qStandard && texLines(fr, 'sol-res').some((t) => t.startsWith("H' = H = ")) && !fr.includes('\\dfrac{10}{19}'),
      'Spundwand q = 10 kN/m², γ = 19: H′ = H ohne Umrechnung'));
    const q15h = q15.render('overview', 1).html;
    content.push(check(!q15.sheet.qStandard && texLines(q15h, 'sol-res').some((t) => t.startsWith("H' = H - 0.5 + \\dfrac{p}{\\gamma} = 3.50 - 0.5 + \\dfrac{15}{19}")),
      'Spundwand q = 15 kN/m²: H′ = H − 0.5 + p/γ mit γ = 19'));
    const uu = withU.render('overview', 1).html;
    content.push(check(texLines(uu, 'sol-res').some((t) => t.startsWith('L_{\\text{Profil}} = u + H + T_{\\text{massg}}')), 'Spundwand: Profillänge mit Kopfüberstand u'));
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
      if (typeof value === 'number' && Number.isFinite(value)) list.push([label, results(html, lhs)[index], fixed(value, digits)]);
    };
    const g = wall.geometry;
    add('b', 'b', g.b, m);
    add('D', 'D', g.D, m);
    add('T', 'T', g.T, m);
    add('A_F', 'A_F', wall.bodies.footing.A, m);
    add('x_F', 'x_F', wall.bodies.footing.xs, m);
    add('A_W', 'A_W', wall.bodies.wall.A, m);
    add('x_W', 'x_W', wall.bodies.wall.xs, m);
    add('A', 'A', wall.bodies.total.A, m);
    add('x_Mauer', 'x_{\\text{Mauer}}', wall.bodies.total.xs, m);
    add('G_Mauer', 'G_{\\text{Mauer}}', wall.bodies.total.G, d);
    if (wall.earthLoads && wall.earthLoads.total) {
      add('G_Erde', 'G_{\\text{Erde}}', wall.earthLoads.total.G, d);
      add('x_Erde', 'x_{\\text{Erde}}', wall.earthLoads.total.xs, m);
    }
    if (wall.surcharge && wall.surcharge.G > 0) {
      add('G_q', 'G_q', wall.surcharge.G, d);
      add('x_q', 'x_q', wall.surcharge.x, m);
    }
    if (wall.moments) {
      add('ΣM_stb', '\\Sigma M_{\\text{stb}}', wall.moments.sums.stabRaw, d);
      add('ΣM_dst', '\\Sigma M_{\\text{dst}}', wall.moments.sums.driveRaw, d);
      if (wall.moments.sums.passiveRaw > 0) add('ΣM_p', '\\Sigma M_{\\text{p}}', wall.moments.sums.passiveRaw, d);
      if (wall.moments.sums.cohesionRaw > 0) add('ΣM_c', '\\Sigma M_{\\text{c}}', wall.moments.sums.cohesionRaw, d);
    }
    const t = wall.tipping;
    if (t) {
      add('M_stb,d', 'M_{\\text{stb},d}', t.MstabDesign, d);
      add('M_dst,d', 'M_{\\text{dst},d}', t.MdriveDesign, d);
      if (t.noDrive) list.push(['F_K', result(html, 'F_K'), '\\infty']);
      else list.push(['F_K', result(html, 'F_K'), fixed(t.S, Math.max(m, (result(html, 'F_K') || '').split('.')[1]?.length || 0))]);
    }
    const s = wall.sliding;
    if (s) {
      add('N (Gleiten)', 'N', s.N, d, 0);
      add('R_d', 'R_d', s.numerator, d);
      add('H_d', 'H_d', s.denominator, d);
      if (s.trivial) list.push(['F_G', result(html, 'F_G'), '\\infty']);
      else list.push(['F_G', result(html, 'F_G'), fixed(s.F, Math.max(m, (result(html, 'F_G') || '').split('.')[1]?.length || 0))]);
    }
    const sp = wall.soilPressure;
    if (sp && t) {
      add('N (Sohldruck)', 'N', sp.N, d, 1);
      if (Number.isFinite(sp.M)) {
        add('M_V', 'M_V', sp.Mv.total, d);
        add('M_H', 'M_H', sp.Mh, d);
        add('x_R', 'x_R', sp.xR, m3);
        add('e', 'e', sp.e, m3);
      }
      if (sp.valid) {
        add('σ_max', '\\sigma_{\\max}', sp.sigmaMax, d);
        if (sp.inCore) {
          add('σ_m', '\\sigma_m', sp.sigmaMean, d);
          add('σ_min', '\\sigma_{\\min}', sp.sigmaMin, d);
        } else {
          add('a', 'a', sp.a, m3);
          add('b_Druck', 'b_{\\text{Druck}}', sp.bContact, m3);
        }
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
  add('Kohäsion ohne Mindesterddruck', wallRun(wallModel({ slidingCohesion: true }, {}, (layers) => { layers[0].c = 5; layers[1].c = 10; }), { options: { minPressure: false } }));
  add('Kohäsion, Sohle nur Reibung', wallRun(wallModel({}, {}, (layers) => { layers[0].c = 5; layers[1].c = 10; }), { options: { minPressure: false } }));
  add('Grundwasser', wallRun(wallModel({}, { gws: 2 })));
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
  add('ohne Erddruck', wallRun(wallModel(), { ep: null }), { values: false });
  add('Eingabefehler', wallRun(wallModel({ bW: 0 })), { values: false, why: false });

  const checks = [];
  for (const [name, run, extra] of cases) {
    const values = extra.values === false ? null : wallValues(run.wall, extra.d ?? 2);
    checks.push(...caseChecks(`Stützmauer ${name}`, run.render, { values, expectWhy: extra.why !== false }));
  }
  groups.push({ title: 'Lösungsweg Stützmauer: Stufen, Sprachen, Zahlen', checks });

  // Inhalt einzelner Fälle
  const content = [];
  setLanguage('de', { store: false });
  const html = (name, mode = 'overview') => cases.find((c) => c[0] === name)[1].render(mode, 1).html;
  const wallOf = (name) => cases.find((c) => c[0] === name)[1].wall;
  content.push(check(wallOf('Beispiel').ok && !wallOf('Beispiel').geometry.rectangles && html('Beispiel').split('Teilfläche (Masse in m)').length === 3, 'Stützmauer Beispiel: Teilflächen-Tabelle für Fundament und Wand'));
  content.push(check(wallOf('Rechteckfall').geometry.rectangles && texLines(html('Rechteckfall'), 'sol-res').some((t) => t.startsWith('A_F = b \\cdot h_{FM}')) && !html('Rechteckfall').includes('Teilfläche (Masse in m)'), 'Stützmauer Rechteckfall: direkte Formeln ohne Tabelle'));
  content.push(check(html('stark geneigte Wand (zwei Dreiecke)').includes('Dreieck unten') && !html('stark geneigte Wand (zwei Dreiecke)').includes('aus den Eckpunkten'), 'Stützmauer stark geneigt: Trapez als zwei Dreiecke'));
  content.push(check(html('Kronenüberstand').includes('(h_W + \\text{ü})'), 'Stützmauer: Kronenüberstand in der Wandhöhe'));
  const moments = html('Beispiel');
  const ex = wallOf('Beispiel');
  const arrows = (moments.match(/<td class="c">[↓↑]<\/td>/g) || []).length;
  content.push(check(arrows === ex.moments.rows.length && moments.includes('↑') && moments.includes('↓'), 'Stützmauer: Momententabelle mit ↓/↑ je Zeile'));
  const gap = wallOf('klaffende Fuge');
  content.push(check(gap.soilPressure.gaping && gap.soilPressure.valid && html('klaffende Fuge').includes('b_{\\text{Druck}} = 3a'), 'Stützmauer klaffende Fuge: b_Druck = 3a'));
  content.push(check(html('klaffende Fuge über b/2').includes('Die Fuge klafft über mehr als die halbe Sohle'), 'Stützmauer: Fuge klafft über mehr als b/2'));
  content.push(check(!wallOf('Resultierende ausserhalb').soilPressure.valid && html('Resultierende ausserhalb').includes('Die Resultierende liegt ausserhalb der Fundamentsohle'), 'Stützmauer: Resultierende ausserhalb der Sohle gemeldet'));
  for (const mode of MODES) {
    content.push(check(wallOf('Mindesterddruck massgebend').pressures.some((p) => p.source === 'min')
      && /sol-given">In Schicht 1 ist der Mindesterddruck massgebend/.test(html('Mindesterddruck massgebend', mode)), `Stützmauer Mindesterddruck: im Text genannt (${mode}, auch in der Prüfung sichtbar)`));
  }
  content.push(check(wallOf('Kohäsion ohne Mindesterddruck').moments.sums.cohesionRaw > 0 && html('Kohäsion ohne Mindesterddruck').includes('E<sub>c1</sub>'), 'Stützmauer Kohäsion: Anteil E_c und ΣM_c'));
  content.push(check(wallOf('Kohäsion ohne Mindesterddruck').sliding.Rcohesion > 0 && texLines(html('Kohäsion ohne Mindesterddruck'), 'sol-res').some((t) => t.startsWith('R_d =') && t.includes('\\dfrac{c}{\\gamma_c} \\cdot b')), 'Stützmauer: Sohlkohäsion c/γ_c·b im Gleitwiderstand'));
  {
    const plain = wallOf('Kohäsion, Sohle nur Reibung');
    const text = html('Kohäsion, Sohle nur Reibung');
    content.push(check(!plain.sliding.cohesionUsed && plain.sliding.Rcohesion === 0 && plain.sliding.sole.c > 0
      && !texLines(text, 'sol-res').some((t) => t.startsWith('R_d =') && t.includes('\\gamma_c'))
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
      && water.includes('H<sub>dst</sub>: alle treibenden Anteile, mit dem Wasserdruck'), 'Stützmauer Gleiten: H_dst statt E_ah, mit Hinweis auf den Wasserdruck'));
    // Prüfrunde 3, K9: lange Summen ohne eigenes \allowbreak (KaTeX bricht nach den Rechenzeichen selbst um)
    content.push(check(!water.includes('\\allowbreak {}') && eqs.some((t) => (t.match(/ \+ /g) || []).length >= 4), 'Stützmauer: lange Summen ohne \\allowbreak, gleiche Abstände'));
  }
  content.push(check(wallOf('ständige Auflast (Kategorie G)').surcharge.resisting && texLines(html('ständige Auflast (Kategorie G)'), 'sol-res').some((t) => t.startsWith('N = G_{\\text{Mauer}} + G_{\\text{Erde}} + G_q')), 'Stützmauer Kategorie G: Auflast hält und gibt Reibung'));
  content.push(check(!html('ohne Auflast').includes('Auflast auf der Ferse'), 'Stützmauer ohne Auflast: kein Auflast-Schritt'));
  content.push(check(!wallOf('Kippachse Ferse aussen').tipping.ok && html('Kippachse Ferse aussen').includes('Kippen ist nicht erfüllt') && results(html('Kippachse Ferse aussen'), 'a_{\\text{Mauer}}').length === 1, 'Stützmauer Kippachse Ferse: Hebel a = x − x_K, Kippen nicht erfüllt'));
  content.push(check(html('Setzung').includes('Setzung') && results(html('Setzung'), 's').length === 1, 'Stützmauer: Setzung gerechnet'));
  content.push(check(texLines(html('Setzung mit klaffender Fuge'), 'sol-eq').some((t) => t.includes('B = b_{\\text{Druck}}')), 'Stützmauer: Setzung mit Druckbreite bei klaffender Fuge'));
  content.push(check(html('Setzung: J_s fehlt').includes('Für die Setzung braucht es Einflusstiefe und Setzungsbeiwert J_s.'), 'Stützmauer: fehlendes J_s gemeldet'));
  content.push(check(html('Fundament über der Sohle').includes('liegt höher als die Sohle') && texLines(html('Fundament über der Sohle'), 'sol-res').some((t) => t.startsWith('T = \\max(0,\\ D - H)')), 'Stützmauer: Fundament über der Sohle gemeldet, T = max(0, D − H)'));
  {
    const out = cases.find((c) => c[0] === 'ohne Erddruck')[1].render('overview', 1);
    content.push(check(out.steps === 5 && out.html.includes('Eigengewicht der Stützmauer') && out.html.includes('Für die Stützmauer fehlt der aktive Erddruck.'), 'Stützmauer ohne Erddruck: Geometrie und Eigengewicht, dann Hinweis'));
    const bad = cases.find((c) => c[0] === 'Eingabefehler')[1].render('overview', 1);
    content.push(check(bad.steps === 1 && bad.html.includes('Wandbreite unten muss eine Zahl grösser als 0 cm sein.'), 'Stützmauer Eingabefehler: nur Hinweis-Schritt mit Meldung'));
  }
  {
    setLanguage('en', { store: false });
    const en = cases.find((c) => c[0] === 'Beispiel')[1].render('exam', 1).html;
    content.push(check(en.includes('G_{\\text{wall}}') && en.includes('\\gamma_{\\text{stab}}') && !en.includes('Mauer'), 'Stützmauer EN: englische Symbole (G_wall, γ_stab)'));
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
