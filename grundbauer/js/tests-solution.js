// Tests für den Lösungsweg Erddruck, Erdwiderstand, Ruhedruck (solution.js). Läuft ohne DOM: tex() liefert dann
// <code>TeX</code>, die Tests lesen die Formeln daraus.
// Geprüft: jedes Beispiel × jede Stufe × Deutsch/Englisch ergibt gültiges HTML ohne NaN/undefined; die gezeigten
// Ergebnisse sind die Zahlen aus computeEarthPressure (E_ah, z, E_ph, E_ph / E_ah, K je Schicht); jede Zeile
// „… = Rechnung (=|≈) Wert“ rechnet mit den gezeigten Zahlen richtig; Gliederung (stepOutline); englische Texte ohne
// deutsche Wörter; Sonderfälle (Druckbeginn t0, GWS, passive Seite aus dem aktiven Profil, Mindesterddruck
// massgebend, leeres Modell). Alle Zahlen sind frei gewählte Bodenkennwerte, keine Werte aus Kursunterlagen.
import { renderSolution, foreignSolution, coulombParts, SOLUTION_MODES, sigDecimals, stepText, midText, compareTexts, roundingNote } from './solution.js';
import { computeEarthPressure, coulombKah, coulombKph, roundK } from './earth-pressure.js';
import { computeSheetPile } from './sheet-pile.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { wallSolution } from './solution-wall.js';
import { sheetSolution } from './solution-sheet.js';
import { unhold, hold } from './solution-base.js';
import { EXAMPLES } from './examples.js';
import { earthHtml, ratioHtml } from './app.js';
import { emptyModel, defaultModel, sanitizeModel } from './model.js';
import { setLanguage, lang } from './i18n.js';
import { fixed } from '../shared/format.js';
import { stepOutline, outlineErrors } from '../shared/steps.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const DEG = Math.PI / 180;
const decodeHtml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// Formeln ohne die \mathord-Klammern von hold() (untrennbare Stücke): die Tests lesen die Formel selbst
const decode = (s) => unhold(decodeHtml(s));
const clone = (m) => JSON.parse(JSON.stringify(m));
const layer = (id, side, h, gamma, phi, c = 0) => ({ id, side, h, gamma, phi, c, ME: null });
// Stufe „Erklärt“: dazu die „Warum?“-Boxen und die Boxen „Begriffe“ (js/terms.js)
const stripWhy = (html) => String(html).replace(/<details class="why">[\s\S]*?<\/details>/g, '').replace(/<div class="d-terms">[\s\S]*?<\/dl><\/div>/g, '');
const plainText = (html) => decode(String(html).replace(/<\/?(sub|sup|b|i)>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

const BAD = /NaN|undefined|\$\{|\[object|[-−]0\.0+(?![0-9])|Infinity/;
// Deutsche Wörter (und Umlaute), die in einem englischen Lösungsweg nichts zu suchen haben – auch in den Indizes
// der Formeln (\text{oben}, \text{GWS}, \text{ges})
const GERMAN = /\b(der|die|das|und|nicht|mit|ohne|ist|wird|sind|kein|keine|nach|wie|aus|bei|über|unter|Schicht|Teilschicht|Erddruck|Erdwiderstand|Ruhedruck|Beiwert|Kohäsion|Druckbeginn|Mindesterddruck|Kräfteparallelogramm|Wandreibung|Wandneigung|Geländeneigung|Wasserdruck|Kraft|Druck|Spannung|oben|unten|netto|Rechteck|Dreieck|Boden|Sohle|GWS|ges|gesamt|Nachweis|Warum|Summe|Lage)\b|[äöüÄÖÜß]/;

// Schritte mit ihren Formelzeilen: [{ title, html, eqs, ress, codes }]
function sections(html) {
  const out = [];
  const re = /<section class="sol-step[^"]*"[^>]*>\s*<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)<\/section>/g;
  let m;
  while ((m = re.exec(String(html)))) {
    const body = m[2];
    const head = m[1].replace(/<span class="sol-num">[^<]*<\/span>/, '');
    const hintAt = head.indexOf('<span class="sol-hint">');
    out.push({
      title: plainText(hintAt >= 0 ? head.slice(0, hintAt) : head).trim(),
      hint: hintAt >= 0 ? plainText(head.slice(hintAt)).trim() : '',
      html: body,
      eqs: [...body.matchAll(/<div class="sol-eq"><code>([\s\S]*?)<\/code><\/div>/g)].map((x) => decode(x[1])),
      ress: [...body.matchAll(/<div class="sol-res"><code>([\s\S]*?)<\/code><\/div>/g)].map((x) => decode(x[1])),
      codes: [...body.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((x) => decode(x[1])),
    });
  }
  return out;
}
// Abschnitte in ihrer Reihenfolge: 'earth,water,…'
const partKeys = (html) => [...String(html).matchAll(/<h3 class="sol-part[^>]* data-part="([^"]+)"/g)].map((x) => x[1]).join(',');
const allRes = (html) => sections(html).flatMap((s) => s.ress);
const allCodes = (html) => sections(html).flatMap((s) => s.codes);

// Ergebnis „lhs = … = \underline{\underline{Wert Einheit}}“ vorhanden?
const UNITS = { f: '\\,\\text{kN/m}', m: '\\,\\text{m}', p: '\\,\\text{kN/m}^{2}\\text{}', '': '' };
const hasResult = (html, lhs, text, u = '') => allRes(html).some((t) => t.startsWith(`${lhs} = `) && t.includes(`\\underline{\\underline{${text}${UNITS[u]}}}`));

// ---------- TeX mit den gezeigten Zahlen nachrechnen

// Ausdruck aus Zahlen, + − · /, \dfrac, \sqrt, ^{2}, sin/cos/tan (Grad, auch ^{2}) → Zahl; sonst NaN
function evalTex(expr) {
  let s = String(expr)
    .replace(/\\left\(/g, '(').replace(/\\right\)/g, ')')
    .replace(/\^\{\\circ\}/g, '')
    .replace(/\\cdot/g, '*')
    .replace(/\\(sin|cos|tan)\^\{2\}/g, (m, fn) => ` ${fn.toUpperCase()}2`)
    .replace(/\\(sin|cos|tan)/g, (m, fn) => ` ${fn.toUpperCase()}`)
    .replace(/\\sqrt/g, ' SQRT')
    .replace(/\\dfrac/g, '')
    .replace(/\^\{/g, '**{')
    .replace(/\{/g, '(').replace(/\}/g, ')')
    .replace(/\)\s*\(/g, ')/(');
  if (!/^[\d.+\-*/() ]*$/.test(s.replace(/(SIN|COS|TAN)2?|SQRT/g, ''))) return NaN;
  try {
    const f = Function('SIN', 'COS', 'TAN', 'SIN2', 'COS2', 'TAN2', 'SQRT', `"use strict"; return (${s});`);
    const sin = (x) => Math.sin(x * DEG);
    const cos = (x) => Math.cos(x * DEG);
    const tan = (x) => Math.tan(x * DEG);
    return f(sin, cos, tan, (x) => sin(x) ** 2, (x) => cos(x) ** 2, (x) => tan(x) ** 2, Math.sqrt);
  } catch {
    return NaN;
  }
}

// Wert am Ende einer Zeile: Zahl (auch unterstrichen, mit Einheit oder °)
const VALUE = /^\{?(?:\\underline\{\\underline\{)?(-?\d+(?:\.\d+)?)/;
const NUMERIC = /^[\d.\s+\-*/(){}^\\]*$/;
const isCalc = (t) => {
  const s = t.replace(/\\(left|right|cdot|dfrac|sqrt|sin|cos|tan|circ)/g, '');
  return NUMERIC.test(s) && /\d/.test(s);
};

// Jede Zeile „… = Rechnung (=|≈) Wert“: „=“ genau dann, wenn die Rechnung gerundet den gezeigten Wert ergibt
function relationErrors(html) {
  const errors = [];
  let checked = 0;
  for (const code of allCodes(html)) {
    const parts = code.split(/ (=|\\approx) /);
    if (parts.length < 5) continue; // lhs = Rechnung (=|≈) Wert
    const value = parts[parts.length - 1].match(VALUE);
    const rel = parts[parts.length - 2];
    const calcText = parts[parts.length - 3];
    if (!value || !isCalc(calcText)) continue;
    const calc = evalTex(calcText);
    if (!Number.isFinite(calc)) {
      errors.push(`nicht auswertbar: ${code}`);
      continue;
    }
    const digits = (value[1].split('.')[1] || '').length;
    const good = fixed(calc, digits) === fixed(Number(value[1]), digits);
    if (good !== (rel === '=')) errors.push(`${rel === '=' ? '„=“ statt „≈“' : '„≈“ ohne Not'}: ${code} (gerechnet ${calc})`);
    checked++;
  }
  return { errors, checked };
}

// Form: Tags paarweise, TeX-Klammern ausgeglichen, kein Gedankenstrich in Formeln
function shapeErrors(html) {
  const errors = [];
  for (const tag of ['section', 'div', 'p', 'details', 'summary', 'h3', 'code']) {
    const open = (html.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
    const close = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    if (open !== close) errors.push(`<${tag}> ${open}× offen, ${close}× zu`);
  }
  for (const code of [...String(html).matchAll(/<code>([\s\S]*?)<\/code>/g)].map((x) => decode(x[1]))) {
    let depth = 0;
    for (const ch of code.replace(/\\[{}]/g, '')) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
      if (depth < 0) break;
    }
    if (depth !== 0) errors.push(`Klammern {} unausgeglichen: ${code}`);
    const lr = (code.match(/\\left[(|]/g) || []).length - (code.match(/\\right[)|]/g) || []).length;
    if (lr) errors.push(`\\left/\\right unausgeglichen: ${code}`);
    if (/[–—]/.test(code)) errors.push(`Gedankenstrich in einer Formel: ${code}`);
  }
  return errors;
}

// Gliederung ohne die Nachweis-Regel der Bemessung (der Lösungsweg endet nicht immer mit „Nachweis“)
const outlineProblems = (html) => outlineErrors(stepOutline(html)).filter((e) => !/Nachweis/.test(e));

// ---------- Beispiele rechnen

function compute(model) {
  const ep = model.mode === 'wall' ? computeEarthPressure(model, wallEarthPressureOptions(model)) : computeEarthPressure(model);
  let sheetPile = null;
  let wall = null;
  try { if (model.mode === 'sheetPile') sheetPile = computeSheetPile(model, ep); } catch { sheetPile = null; }
  try { if (model.mode === 'wall') wall = computeWall(model, ep); } catch { wall = null; }
  return { ep, extra: { sheetPile, wall } };
}

function render(model, run, mode, language, decimals = 2) {
  setLanguage(language, { store: false });
  try {
    return renderSolution(model, run.ep, run.extra, { mode, decimals, lang: language });
  } finally {
    setLanguage('de', { store: false });
  }
}

// Schritte, die solution.js selbst schreibt (ohne die angehängten Schritte von Spundwand / Stützmauer)
function ownHtml(model, run, html, mode, language, decimals = 2) {
  if (model.mode === 'sheetPile') return '';
  if (model.mode !== 'wall') return html;
  setLanguage(language, { store: false });
  let foreign = 0;
  try {
    const out = wallSolution(model, run.ep, run.extra.wall, { mode, decimals, start: 1 });
    foreign = out && Number.isInteger(out.steps) ? out.steps : 0;
  } catch {
    foreign = 0;
  } finally {
    setLanguage('de', { store: false });
  }
  // Stützmauer: Schritt 1 „Abmessungen“ kommt zuerst, dann die Erddruck-Schritte, dann der Rest der Mauer
  const secs = [...String(html).matchAll(/<section class="sol-step[\s\S]*?<\/section>/g)].map((x) => x[0]);
  const first = foreign > 0 ? 1 : 0;
  return secs.slice(first, first + secs.length - foreign).join('');
}

// Ergebnisse aus ep im Lösungsweg?
function resultErrors(model, ep, html, d) {
  const errors = [];
  const mainKind = ep.atRest ? 'atRest' : 'active';
  const main = ep[mainKind];
  const sub = { active: 'ah', passive: 'ph', atRest: '0h' };
  const ksub = { active: (nr) => `K_{\\text{ah${nr}}}`, passive: (nr) => `K_{\\text{ph${nr}}}`, atRest: (nr) => `K_{0,${nr}}` };
  const sides = [[mainKind, main], ['passive', ep.passive]].filter(([, s]) => s && s.parts && s.parts.length);
  for (const [kind, side] of sides) {
    const S = `E_{\\text{${sub[kind]}}}`;
    if (!hasResult(html, S, fixed(side.E, d), 'f')) errors.push(`${S} = ${fixed(side.E, d)} fehlt`);
    if (side.E > 1e-9 && Number.isFinite(side.z) && !hasResult(html, `z_{\\text{${sub[kind]}}}`, fixed(side.z, d), 'm')) errors.push(`z_${sub[kind]} = ${fixed(side.z, d)} fehlt`);
    const seen = new Set();
    for (const part of side.parts) {
      if (seen.has(part.layerId)) continue;
      seen.add(part.layerId);
      if (!hasResult(html, ksub[kind](part.nr), fixed(part.K, 3))) errors.push(`${kind} K Schicht ${part.nr} = ${fixed(part.K, 3)} fehlt`);
      if (kind === 'active' && Number.isFinite(part.Kmin) && !hasResult(html, `K_{\\text{ah${part.nr},min}}`, fixed(part.Kmin, 3))) errors.push(`K_min Schicht ${part.nr} fehlt`);
    }
  }
  if (ep.water && ep.water.parts && ep.water.parts.length && !hasResult(html, 'W', fixed(ep.water.E, d), 'f')) errors.push(`W = ${fixed(ep.water.E, d)} fehlt`);
  const poly = ep.polygon || {};
  const R = { active: 'E_{\\text{a}}', atRest: 'E_{0}', passive: 'E_{\\text{p}}' };
  // mit Wasserdruck heisst die Resultierende E_a,ges: E_a ist der Erddruck der Schichten
  const total = html.includes('E_{\\text{0h,tot}}') || html.includes('E_{\\text{ah,tot}}') ? 'tot' : 'ges';
  for (const kind of ['active', 'atRest']) if (poly[kind] && poly[kind].withWater) R[kind] = `E_{\\text{${kind === 'atRest' ? '0' : 'a'},${total}}}`;
  for (const kind of [mainKind, 'passive']) {
    // Stützmauer: nur das Krafteck des Erddrucks und nur mit senkrechtem Anteil (28.12.2026)
    if (model.mode === 'wall' && (kind === 'passive' || !poly[kind] || Math.abs(poly[kind].Ev) <= 1e-6)) continue;
    if (poly[kind] && ep[kind] && !hasResult(html, R[kind], fixed(poly[kind].E, d), 'f')) errors.push(`${R[kind]} = ${fixed(poly[kind].E, d)} fehlt`);
  }
  if (ep.ratio && Number.isFinite(ep.ratio.value) && model.mode !== 'wall') {
    const want = `\\underline{\\underline{${fixed(ep.ratio.value, Math.max(2, d))}}}`;
    if (!allRes(html).some((t) => t.startsWith('\\dfrac{E_{\\text{ph}}}') && t.includes(want))) errors.push(`E_ph / E_ah = ${fixed(ep.ratio.value, 2)} fehlt`);
  }
  return errors;
}

const first = (list, n = 3) => list.slice(0, n).join(' | ');

// ---------- Gruppen

function exampleGroup() {
  const checks = [];
  for (const ex of EXAMPLES) {
    const model = clone(ex.model);
    const run = compute(model);
    const htmlBy = {};
    for (const language of ['de', 'en']) {
      for (const mode of SOLUTION_MODES) {
        const tag = `${ex.id} · ${mode} · ${language}`;
        let html = '';
        let crash = null;
        try {
          html = render(model, run, mode, language);
        } catch (error) {
          crash = error;
        }
        checks.push(check(!crash && typeof html === 'string' && html.length > 0, `${tag}: Lösungsweg entsteht${crash ? ` (Absturz: ${crash.message})` : ''}`));
        if (crash) continue;
        htmlBy[`${mode}-${language}`] = html;
        const bad = plainText(html).match(BAD) || html.match(/NaN|undefined|\[object/);
        checks.push(check(!bad, `${tag}: kein NaN/undefined/-0.00${bad ? ` (${bad[0]})` : ''}`));
        const shape = shapeErrors(html);
        checks.push(check(!shape.length, `${tag}: HTML und TeX wohlgeformt${shape.length ? ` (${first(shape)})` : ''}`));
        const outline = outlineProblems(html);
        checks.push(check(!outline.length, `${tag}: Schritte 1 … n lückenlos, keiner leer${outline.length ? ` (${first(outline)})` : ''}`));
        const own = ownHtml(model, run, html, mode, language);
        if (model.mode === 'sheetPile') {
          const steps = stepOutline(html).steps;
          checks.push(check(!steps.length || steps[0].number === 1, `${tag}: Spundwand beginnt bei Schritt 1`));
          continue;
        }
        const results = resultErrors(model, run.ep, own, 2);
        checks.push(check(!results.length, `${tag}: Ergebnisse wie computeEarthPressure${results.length ? ` (${first(results)})` : ''}`));
        const rel = relationErrors(own);
        checks.push(check(!rel.errors.length && rel.checked >= 5, `${tag}: „=“/„≈“ passt in ${rel.checked} Rechenzeilen${rel.errors.length ? ` (${first(rel.errors, 2)})` : ''}`));
        if (language === 'en') {
          const titles = sections(own).map((s) => `${s.title} ${s.hint}`).filter((t) => GERMAN.test(t));
          checks.push(check(!titles.length, `${tag}: Titel ohne deutsche Wörter${titles.length ? ` (${first(titles)})` : ''}`));
          const text = plainText(own);
          const hit = text.match(GERMAN);
          checks.push(check(!hit, `${tag}: Text und Indizes ohne deutsche Wörter${hit ? ` („${hit[0]}“ in …${text.slice(Math.max(0, hit.index - 50), hit.index + 30)}…)` : ''}`));
        }
      }
    }
    if (model.mode === 'sheetPile') continue;
    for (const language of ['de', 'en']) {
      const ov = htmlBy[`overview-${language}`];
      const ex2 = htmlBy[`exam-${language}`];
      const expl = htmlBy[`explain-${language}`];
      if (!ov || !ex2 || !expl) continue;
      const ownOv = ownHtml(model, run, ov, 'overview', language);
      const ownEx = ownHtml(model, run, ex2, 'exam', language);
      const ownExpl = ownHtml(model, run, expl, 'explain', language);
      checks.push(check(stripWhy(ownExpl) === ownEx, `${ex.id} · ${language}: Erklärt = Prüfung + „Warum?“-Boxen und Begriffe`));
      checks.push(check(!/class="why"/.test(ownEx) && /class="why"/.test(ownExpl), `${ex.id} · ${language}: „Warum?“-Boxen nur bei Erklärt`));
      const eqCount = (h) => (h.match(/class="sol-eq"/g) || []).length;
      checks.push(check(eqCount(ownOv) < eqCount(ownEx), `${ex.id} · ${language}: Übersicht kürzer als Prüfung (${eqCount(ownOv)} < ${eqCount(ownEx)} Formelzeilen)`));
      checks.push(check(stepOutline(ownOv).steps.length === stepOutline(ownEx).steps.length, `${ex.id} · ${language}: Übersicht und Prüfung haben dieselben Schritte`));
    }
  }
  return { title: 'Lösungsweg Erddruck: Beispiele × Stufen × Sprachen', checks };
}

function decimalsGroup() {
  const checks = [];
  for (const id of ['start', 'kohaesion-gws', 'passiv', 'ruhedruck']) {
    const ex = EXAMPLES.find((e) => e.id === id);
    const model = clone(ex.model);
    const run = compute(model);
    for (const d of [0, 1, 3, 4]) {
      for (const mode of ['overview', 'exam']) {
        const tag = `${id} · ${mode} · ${d} Stellen`;
        let html = '';
        try {
          setLanguage('de', { store: false });
          html = renderSolution(model, run.ep, run.extra, { mode, decimals: d, lang: 'de' });
        } catch (error) {
          checks.push(check(false, `${tag}: Absturz ${error.message}`));
          continue;
        }
        const bad = plainText(html).match(BAD);
        const results = resultErrors(model, run.ep, html, d);
        const rel = relationErrors(html);
        checks.push(check(!bad && !results.length && !rel.errors.length, `${tag}: Ergebnisse und „=“/„≈“ stimmen${bad ? ` (${bad[0]})` : ''}${results.length ? ` (${first(results)})` : ''}${rel.errors.length ? ` (${first(rel.errors, 2)})` : ''}`));
      }
    }
  }
  // Ungültige Angaben: Stufe und Stellen fallen auf Übersicht und 2 zurück
  const model = defaultModel();
  const run = compute(model);
  const a = renderSolution(model, run.ep, run.extra, { mode: 'irgendwas', decimals: 'x' });
  const b = renderSolution(model, run.ep, run.extra, { mode: 'overview', decimals: 2 });
  checks.push(check(a === b, 'unbekannte Stufe / Stellen: wie Übersicht mit 2 Stellen'));
  const c = renderSolution(model, run.ep, run.extra, { mode: 'exam', decimals: 9 });
  const e = renderSolution(model, run.ep, run.extra, { mode: 'exam', decimals: 4 });
  checks.push(check(c === e, 'mehr als 4 Stellen: auf 4 begrenzt'));
  return { title: 'Lösungsweg Erddruck: Dezimalstellen', checks };
}

function coefficientGroup() {
  const checks = [];
  // Zwischenwerte der Coulomb-Formel ergeben den Beiwert von earth-pressure.js
  const combos = [];
  for (const phi of [20, 27.5, 35]) {
    for (const alpha of [-10, 0, 10]) {
      for (const beta of [-10, 0, 10]) {
        for (const ratio of [0, 1 / 3, 2 / 3]) combos.push({ phi, alpha, beta, ratio });
      }
    }
  }
  let activeBad = 0;
  let passiveBad = 0;
  for (const c of combos) {
    const a = coulombParts({ phi: c.phi, alpha: c.alpha, beta: c.beta, ratio: c.ratio });
    const ka = coulombKah({ phi: c.phi, alpha: c.alpha, beta: c.beta, deltaRatio: c.ratio });
    if (Number.isFinite(ka) ? !(a && Math.abs(a.K - ka) < 1e-12) : a !== null) activeBad++;
    const p = coulombParts({ passive: true, phi: c.phi, alpha: c.alpha, beta: c.beta, ratio: 1 / 3 });
    const kp = coulombKph({ phi: c.phi, alpha: c.alpha, beta: c.beta, deltaRatio: 1 / 3 });
    if (Number.isFinite(kp) ? !(p && Math.abs(p.K - kp) < 1e-9) : false) passiveBad++;
  }
  checks.push(check(!activeBad, `K_ah aus den gezeigten Zwischenwerten = coulombKah (${combos.length} Fälle, ${activeBad} falsch)`));
  checks.push(check(!passiveBad, `K_ph aus den gezeigten Zwischenwerten = coulombKph (${combos.length} Fälle, ${passiveBad} falsch)`));
  checks.push(check(coulombParts({ phi: NaN }) === null, 'coulombParts ohne φ: null'));

  // Formel immer mit eingesetzten Zahlen, nie „aus Tabelle“
  const model = defaultModel();
  const run = compute(model);
  const exam = render(model, run, 'exam', 'de');
  checks.push(check(!/Tabelle|table/i.test(plainText(exam)), 'Beiwerte ohne Tabelle: Formel mit eingesetzten Zahlen'));
  checks.push(check(allCodes(exam).some((t) => t.startsWith('K_{\\text{ah1}} = \\dfrac{\\cos^{2}(25^{\\circ} - 0^{\\circ})}')), 'K_ah,1: Coulomb-Formel mit eingesetzten Winkeln'));
  checks.push(check(allCodes(exam).some((t) => t.includes('\\sin(25^{\\circ} - 10^{\\circ})')), 'K_ah,1: Geländeneigung β = 10° eingesetzt'));
  checks.push(check(/β gilt auch für diese tiefere Schicht/.test(exam) && model.betaAllLayers !== false, 'Schicht 2 (Standard): Hinweis, dass β auch dort gilt'));
  const topOnly = defaultModel();
  topOnly.betaAllLayers = false;
  checks.push(check(/β gilt nur für die oberste Schicht/.test(render(topOnly, compute(topOnly), 'exam', 'de')), 'Schicht 2 (Haken aus): Hinweis, dass β nur oben gilt'));

  // senkrechte Wand, waagrechtes Gelände, δ = 0: tan²(45° − φ/2)
  const flat = emptyModel();
  Object.assign(flat, { H: 4, q: 0, delta: '0' });
  flat.layers = [layer(0, 'active', 4, 18, 30)];
  const flatRun = compute(flat);
  const flatHtml = render(flat, flatRun, 'exam', 'de');
  checks.push(check(allRes(flatHtml).some((t) => t.startsWith('K_{\\text{ah1}} = \\tan^{2}\\left(45^{\\circ} - \\dfrac{30^{\\circ}}{2}\\right) = \\tan^{2}(30^{\\circ}) = \\underline{\\underline{0.333}}')), 'δ = α = β = 0: K_ah = tan²(45° − φ/2) = 0.333'));
  checks.push(check(!relationErrors(flatHtml).errors.length, 'tan²-Zeile: „=“/„≈“ stimmt'));

  // geneigte Wand: α mit umgekehrtem Vorzeichen, markiert
  const inclined = emptyModel();
  Object.assign(inclined, { H: 4, q: 10, delta: '1/3', alpha: 10, beta: 5, T: 2, passiveFromActive: true, alphaP: -10, betaP: -10 });
  inclined.layers = [layer(0, 'active', 6, 19, 30)];
  const incRun = compute(inclined);
  const incHtml = render(inclined, incRun, 'exam', 'de');
  // Entscheid 06.12.2026: eigenes Zeichen α′ = −α; α bleibt der Winkel der Eingabe (keine Zeile „α = −α“ mehr)
  const incCodes = allCodes(incHtml);
  // positives α: „α′ = −α = −10°“ ohne die Wiederholung „= −10° = −10°“ (Fable-Prüfung 06.12.2026)
  checks.push(check(incCodes.includes("\\alpha' = -\\alpha = -10^{\\circ}") && !incCodes.some((t) => t.includes('= -10^{\\circ} = -10^{\\circ}')) && incCodes.some((t) => t.startsWith("K_{\\text{ah}} = \\dfrac{\\cos^{2}(\\varphi - \\alpha')}")), 'α = 10°: Zeile α′ = −α = −10° (ohne Wiederholung), Formel mit α′'));
  checks.push(check(incCodes.some((t) => t.startsWith('K_{\\text{ah1}} = \\dfrac{\\cos^{2}(30^{\\circ} - \\left(-10^{\\circ}\\right))}')) && /α′ = −α; α selbst bleibt der Winkel der Eingabe/.test(incHtml) && !/eingesetzt wird α = /.test(incHtml), 'α = 10°: eingesetzt −10°, Hinweis ohne „α = −α“'));
  checks.push(check(incCodes.includes("\\alpha_{p}' = -\\alpha_{p} = -\\left(-10^{\\circ}\\right) = 10^{\\circ}") && incCodes.some((t) => t.startsWith("K_{\\text{ph}} = \\dfrac{\\cos^{2}(\\varphi + \\alpha_{p}')}") && t.includes('\\sin(\\varphi + \\beta_{p})')), 'α_p = −10°: Zeile α_p′ = −α_p = 10°, Formel mit α_p′ und β_p'));
  const incPoly = sections(incHtml).find((x) => x.title === 'Kräfteparallelogramm Erddruck');
  checks.push(check(incPoly && incPoly.codes.some((t) => t.startsWith('\\theta = \\delta - \\alpha = 10^{\\circ} - 10^{\\circ}')), 'Kräfteparallelogramm: α wie in der Eingabe (θ = δ − α mit α = 10°)'));
  const incRel = relationErrors(incHtml);
  checks.push(check(!incRel.errors.length && !resultErrors(inclined, incRun.ep, incHtml, 2).length, `geneigte Wand: Ergebnisse und „=“/„≈“ stimmen${incRel.errors.length ? ` (${first(incRel.errors, 2)})` : ''}`));
  const noFlip = render(model, run, 'exam', 'de');
  // auch bei α = 0 steht α′ in der Formel: Mit α wäre sie mit dem Vorzeichen der Eingabe falsch (Rechenprüfung 26-12)
  checks.push(check(!/htmlData/.test(noFlip) && allCodes(noFlip).some((t) => t.startsWith("K_{\\text{ah}} = \\dfrac{\\cos^{2}(\\varphi - \\alpha')}")) && !allCodes(noFlip).some((t) => /\\varphi - \\alpha\)/.test(t)) && plainText(noFlip).split('α′ = −α = 0°').length === 2, 'α = 0: Formel mit α′, ein Satz sagt α′ = −α = 0°'));

  // Ruhedruck: K0 = 1 − sin φ
  const rest = EXAMPLES.find((e) => e.id === 'ruhedruck');
  const restRun = compute(clone(rest.model));
  const restHtml = render(clone(rest.model), restRun, 'exam', 'de');
  checks.push(check(hasResult(restHtml, 'K_{0,1}', '0.500') && allRes(restHtml).some((t) => t.startsWith('K_{0,1} = 1 - \\sin(30^{\\circ}) = ')), 'Ruhedruck: K_0,1 = 1 − sin(30°) = 0.500'));
  checks.push(check(!/Coulomb|K_\{\\text\{ph\}/.test(decode(restHtml)), 'Ruhedruck: keine Coulomb-Formel, keine passive Seite'));
  // Entscheid 06.12.2026: ohne Neigung eine Zeile, kein „Warum“
  const restPoly = sections(render(clone(rest.model), restRun, 'explain', 'de')).find((x) => x.title === 'Kräfteparallelogramm Ruhedruck');
  checks.push(check(restPoly && restPoly.ress.length === 1 && /^E_\{0\} = E_\{\\text\{0h\}\} = \\underline.*,\\qquad E_\{\\text\{0v\}\} = \\underline\{\\underline\{0\.00/.test(restPoly.ress[0])
    && !restPoly.eqs.length && !/class="why"/.test(restPoly.html) && /wirkt die Kraft waagrecht/.test(restPoly.html), 'Ruhedruck ohne Neigung: eine Zeile E_0 = E_0h, E_0v = 0, kein „Warum“'));
  return { title: 'Lösungsweg Erddruck: Beiwerte (Coulomb, tan², Ruhedruck)', checks };
}

function specialGroup() {
  const checks = [];

  // Druckbeginn t0: Kohäsion ohne Auflast
  const t0Model = emptyModel();
  Object.assign(t0Model, { H: 6, q: 0, delta: '2/3', minPressure: false });
  t0Model.layers = [layer(0, 'active', 6, 19, 25, 12)];
  const t0Run = compute(t0Model);
  const t0Part = t0Run.ep.active.parts[0];
  for (const mode of SOLUTION_MODES) {
    const html = render(t0Model, t0Run, mode, 'de');
    const codes = allCodes(html);
    const t0Text = midText(t0Part.net.t0, 2);
    const ok = codes.some((t) => t.startsWith('t_{0} = ') && t.endsWith(`${t0Text}\\,\\text{m}`))
      && codes.some((t) => t.startsWith('h_{\\text{Druck}} = h - t_{0}'))
      && hasResult(html, 'E_{\\text{ah1}}', fixed(t0Part.E, 2), 'f')
      && allRes(html).some((t) => t.startsWith('z_{\\text{ah1}} = z_{\\text{oben}} + t_{0} + \\dfrac{2}{3}'));
    checks.push(check(Number.isFinite(t0Part.net.t0) && ok, `Druckbeginn (${mode}): t0 = ${t0Text} m, h_Druck, Dreieck und Lage`));
    // Vergleich mit der Formel ½·K·γ·h² − 2·c·h·√K, die die Zugzone mit abzieht
    const starValue = 0.5 * t0Part.K * 19 * 36 - 2 * 12 * 6 * Math.sqrt(t0Part.K);
    // Entscheid 06.12.2026: der Vergleich E* steht nur in „Erklärt“ (im „Warum“-Kasten), nicht in Prüfung/Übersicht
    const starLine = [...html.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((x) => decode(x[1])).some((t) => t.startsWith('E_{\\text{ah1}}^{*} = \\dfrac{1}{2} \\cdot K_{\\text{ah1}} \\cdot \\gamma \\cdot h^{2} - 2 \\cdot c \\cdot h \\cdot \\sqrt{K_{\\text{ah1}}}') && t.includes(midText(starValue, 2)));
    const starOk = mode === 'explain'
      ? starLine && /<details class="why">[\s\S]*E_\{\\text\{ah1\}\}\^\{\*\}[\s\S]*nur die Druckfläche unter t<sub>0<\/sub>[\s\S]*<\/details>/.test(html) && starValue < t0Part.E
      : !starLine && !/E\*|\^\{\*\}/.test(html);
    checks.push(check(starOk, `Zugzone (${mode}): Vergleich E* = ${fixed(starValue, 2)} kN/m nur in „Erklärt“ (im „Warum“-Kasten)`));
    checks.push(check(!relationErrors(html).errors.length, `Druckbeginn (${mode}): „=“/„≈“ stimmt`));
  }
  const t0Explain = render(t0Model, t0Run, 'explain', 'de');
  checks.push(check(/Bis zur Tiefe t<sub>0<\/sub> hält die Kohäsion/.test(t0Explain), 'Druckbeginn: Erklärung in der „Warum?“-Box'));
  const t0En = render(t0Model, t0Run, 'exam', 'en');
  checks.push(check(allCodes(t0En).some((t) => t.startsWith('h_{\\text{press}} = h - t_{0}')) && !GERMAN.test(plainText(t0En)), 'Druckbeginn englisch: h_press (nicht h_p wie „passiv“), keine deutschen Wörter'));

  // Kohäsion hebt den Druck ganz auf
  const zero = emptyModel();
  Object.assign(zero, { H: 3, q: 0, delta: '0', minPressure: false });
  zero.layers = [layer(0, 'active', 3, 18, 20, 40)];
  const zeroRun = compute(zero);
  let zeroHtml = '';
  try { zeroHtml = render(zero, zeroRun, 'exam', 'de'); } catch { zeroHtml = ''; }
  checks.push(check(zeroHtml && hasResult(zeroHtml, 'E_{\\text{ah1}}', '0.00', 'f') && /hebt den Erddruck in der ganzen Schicht auf/.test(zeroHtml) && !BAD.test(plainText(zeroHtml)), 'Kohäsion grösser als der Druck: E = 0, Hinweis, kein NaN'));

  // Kohäsion und GWS: Teilschichten 2.1 / 2.2, γ′, Mindesterddruck nicht massgebend, Wasser
  const gws = EXAMPLES.find((e) => e.id === 'kohaesion-gws');
  const gwsRun = compute(clone(gws.model));
  const gwsHtml = render(clone(gws.model), gwsRun, 'exam', 'de');
  const gwsSecs = sections(gwsHtml);
  checks.push(check(gwsSecs.some((s) => s.title === 'Erddruck, Schicht 2.1' && /über GWS/.test(s.hint)) && gwsSecs.some((s) => s.title === 'Erddruck, Schicht 2.2' && /unter GWS/.test(s.hint)), 'GWS: Teilschichten 2.1 (über GWS) und 2.2 (unter GWS)'));
  checks.push(check(allCodes(gwsHtml).some((t) => t === "\\gamma' = \\gamma - \\gamma_{w} = 20 - 10 = 10\\,\\text{kN/m}^{3}\\text{}"), 'GWS: γ′ = γ − γ_w = 10 kN/m³'));
  checks.push(check(allCodes(gwsHtml).some((t) => t.startsWith("\\sigma_{\\text{v,unten}} = \\sigma_{\\text{v,oben}} + \\gamma' \\cdot h")), 'GWS: σ_v unter dem GWS mit γ′'));
  checks.push(check(allCodes(gwsHtml).some((t) => t.startsWith('e_{\\text{c}} = 2 \\cdot c \\cdot \\sqrt{K_{\\text{ah2}}} = 2 \\cdot 8 \\cdot \\sqrt{0.346}')), 'Kohäsion: e_c = 2·c·√K_ah2 mit c = 8'));
  checks.push(check(allCodes(gwsHtml).some((t) => /^e_\{\\text\{ah2\.1,min,oben\}\} = [\d.]+ \\le e\^/.test(t)) && allCodes(gwsHtml).some((t) => /^e_\{\\text\{ah2\.1,min,unten\}\} = [\d.]+ \\le e\^/.test(t))
    && /Der Erddruck mit Kohäsion ist oben und unten nicht kleiner als der Mindesterddruck/.test(gwsHtml), 'Mindesterddruck nicht massgebend: „≤“ oben und unten, Hinweis'));
  const water = gwsRun.ep.water;
  checks.push(check(hasResult(gwsHtml, 'W', fixed(water.E, 2), 'f') && hasResult(gwsHtml, 'z_{w}', fixed(water.z, 2), 'm'), `Wasserdruck: W = ${fixed(water.E, 2)} kN/m, z_w = ${fixed(water.z, 2)} m`));
  const poly = gwsRun.ep.polygon.active;
  checks.push(check(allCodes(gwsHtml).some((t) => t.startsWith('E_{\\text{ah,ges}} = E_{\\text{ah}} + W')) && hasResult(gwsHtml, 'E_{\\text{av}}', fixed(poly.Ev, 2), 'f') && hasResult(gwsHtml, 'E_{\\text{a,ges}}', fixed(poly.E, 2), 'f') && !allRes(gwsHtml).some((t) => t.startsWith('E_{\\text{a}} = ')), 'Kräfteparallelogramm mit Wasser: nur der Bodenanteil wird zerlegt, die Resultierende samt Wasser heisst E_a,ges'));
  const gwsEn = render(clone(gws.model), gwsRun, 'exam', 'en');
  checks.push(check(allCodes(gwsEn).some((t) => t.startsWith('E_{\\text{ah,tot}} = ')) && allCodes(gwsEn).some((t) => t.includes('z_{\\text{GWL}}')), 'englisch: E_ah,tot und z_GWL'));

  // Wasser bis in die Einbindung: Dreieck + Rechteck
  const wet = emptyModel();
  Object.assign(wet, { H: 5, q: 10, T: 2.5, gws: 3, delta: '2/3' });
  wet.layers = [layer(0, 'active', 7.5, 20, 30), layer(1, 'passive', 2.5, 20, 32.5, 5)];
  const wetRun = compute(wet);
  const wetHtml = render(wet, wetRun, 'exam', 'de');
  checks.push(check(wetRun.ep.water.parts.length === 2 && allCodes(wetHtml).some((t) => t.startsWith('W_{2} = w \\cdot T = ')) && hasResult(wetHtml, 'W', fixed(wetRun.ep.water.E, 2), 'f'), 'Wasser in der Einbindung: W = W_1 + W_2 (Rechteck w·T)'));
  checks.push(check(allCodes(wetHtml).some((t) => t.startsWith('e^{\\text{netto}}_{\\text{ph1,oben}} = e_{\\text{ph1,oben}} + e_{\\text{c}}')), 'passive Seite mit Kohäsion: e + e_c'));
  checks.push(check(allRes(wetHtml).some((t) => t.startsWith('\\dfrac{E_{\\text{ph}}}{E_{\\text{ah,ges}}}')), 'Verhältnis mit Wasser: E_ph / E_ah,ges'));
  checks.push(check(!resultErrors(wet, wetRun.ep, wetHtml, 2).length && !relationErrors(wetHtml).errors.length, 'Wasser in der Einbindung: Ergebnisse und „=“/„≈“ stimmen'));
  const wetBad = wetRun.ep.ratio.ok === false && /\\color\{#b91c1c\}\\times/.test(decode(wetHtml)) && /Der Erdwiderstand reicht nicht/.test(wetHtml);
  checks.push(check(wetBad, 'Verhältnis zu klein: „<“, rotes Kreuz und Hinweis'));

  // passive Seite aus dem aktiven Profil
  const fa = emptyModel();
  Object.assign(fa, { H: 4, q: 10, T: 2, delta: '1/3', passiveFromActive: true });
  fa.layers = [layer(0, 'active', 6, 19, 30)];
  const faRun = compute(fa);
  const faHtml = render(fa, faRun, 'exam', 'de');
  checks.push(check(faRun.ep.passive && faRun.ep.passive.source === 'active', 'passiveFromActive: ep.passive.source = active'));
  checks.push(check(/Keine eigenen passiven Schichten/.test(faHtml) && hasResult(faHtml, 'K_{\\text{ph1}}', fixed(faRun.ep.passive.parts[0].K, 3)) && hasResult(faHtml, 'E_{\\text{ph}}', fixed(faRun.ep.passive.E, 2), 'f'), 'passive Seite aus dem aktiven Profil: Hinweis, K_ph und E_ph'));
  checks.push(check(allCodes(faHtml).some((t) => t.startsWith('\\sigma_{\\text{v,oben}} = p_{\\text{Sohle}} = ')), 'passive Seite beginnt mit p_Sohle'));

  // Mindesterddruck im oberen Teil der Schicht 2 (Startbeispiel mit β nur in der obersten Schicht wie die Desktop-App): Teilung an
  // der Tiefe, wo beide Drücke gleich gross sind (Entscheid 26.12.2026)
  const start = defaultModel();
  start.betaAllLayers = false;
  const startRun = compute(start);
  const [part2, rest2] = startRun.ep.active.parts.filter((p) => p.nr === 2);
  for (const mode of SOLUTION_MODES) {
    const html = render(start, startRun, mode, 'de');
    const cut = fixed(part2.bottom, 3);
    const ok = part2.governs === 'min' && rest2 && rest2.governs === 'net'
      && hasResult(html, 'E_{\\text{ah2.1}}', fixed(part2.E, 2), 'f') && hasResult(html, 'E_{\\text{ah2.2}}', fixed(rest2.E, 2), 'f')
      && allCodes(html).some((t) => t.startsWith('\\sigma_{\\text{v,gleich}} = \\dfrac{e_{\\text{c}}}{K_{\\text{ah2}} - K_{\\text{ah2,min}}} = '))
      && allCodes(html).some((t) => t.startsWith('z_{\\text{gleich}} = z_{\\text{oben}} + ') && t.endsWith(` ${cut}\\,\\text{m}`));
    checks.push(check(ok, `Mindesterddruck oben in Schicht 2 (${mode}): Teilung bei z = ${cut} m hergeleitet, E = ${fixed(part2.E, 2)} und ${fixed(rest2 ? rest2.E : NaN, 2)} kN/m`));
  }
  const startOv = render(start, startRun, 'overview', 'de');
  checks.push(check(!/E_\{\\text\{ah2\.1,Rechteck\}\}/.test(decode(startOv)) && /E_\{\\text\{ah2\.1,Rechteck\}\}/.test(decode(render(start, startRun, 'exam', 'de'))), 'Übersicht ohne, Prüfung mit Rechteck + Dreieck'));

  // Referenzwerte ohne Mindesterddruck (frei gewähltes Startbeispiel, nachgerechnet)
  // (β nur oben wie die Desktop-App; die Zerlegung je Schicht ersetzt φ_m – Entscheid E_av = Σ E_ah,i·tan(δ_i − α))
  const noMin = defaultModel();
  noMin.minPressure = false;
  noMin.betaAllLayers = false;
  const noMinRun = compute(noMin);
  const noMinHtml = render(noMin, noMinRun, 'exam', 'de');
  const noMinPoly = noMinRun.ep.polygon.active;
  checks.push(check(hasResult(noMinHtml, 'E_{\\text{ah}}', '173.67', 'f'), 'ohne Mindesterddruck: E_ah = 173.67 kN/m'));
  checks.push(check(noMinPoly.layered && !allCodes(noMinHtml).some((t) => t.startsWith('\\varphi_{m} = '))
    && allCodes(noMinHtml).some((t) => t.startsWith('E_{\\text{av1}} = E_{\\text{ah1}} \\cdot \\tan(\\delta_{1} - \\alpha) = '))
    && allCodes(noMinHtml).some((t) => t.startsWith('\\delta_{2} = \\dfrac{2}{3} \\cdot 32.5^{\\circ}')),
  'ohne Mindesterddruck: Zerlegung je Schicht mit δ_1, δ_2 statt φ_m'));
  checks.push(check(hasResult(noMinHtml, 'E_{\\text{a}}', fixed(noMinPoly.E, 2), 'f') && hasResult(noMinHtml, 'E_{\\text{av}}', fixed(noMinPoly.Ev, 2), 'f')
    && allRes(noMinHtml).some((t) => t.startsWith('E_{\\text{av}} = E_{\\text{av1}} + E_{\\text{av2}} = ')) && allRes(noMinHtml).some((t) => t.startsWith('E_{\\text{a}} = \\sqrt{E_{\\text{ah}}^{2} + E_{\\text{av}}^{2}}')),
  `ohne Mindesterddruck: E_av = Σ, E_a = √(E_ah² + E_av²) = ${fixed(noMinPoly.E, 2)} kN/m`));
  checks.push(check(!/Mindesterddruck/.test(noMinHtml), 'ohne Mindesterddruck: kein Mindesterddruck-Block'));

  // Prüfrunde 3, K5: φ = 0.1° – die Zwischenwerte der Coulomb-Formel zeigen genug gültige Ziffern, „=“ stimmt
  const flat = emptyModel();
  Object.assign(flat, { H: 5, q: 10, delta: '2/3', beta: 0, alpha: 0 });
  flat.layers = [layer(0, 'active', 5, 18, 0.1)];
  const flatHtml = render(flat, compute(flat), 'exam', 'de');
  const kLine = allCodes(flatHtml).find((t) => t.startsWith('K_{\\text{ah1}} = \\dfrac{1.0000}')) || '';
  checks.push(check(/\\sqrt\{0\.00000508?\d*\}/.test(kLine) && !kLine.includes('\\approx') && !relationErrors(flatHtml).errors.length, `φ = 0.1°: w mit gültigen Ziffern, „=“ statt „≈“ (${kLine.slice(0, 90)})`));
  checks.push(check(sigDecimals(0.000005077, 4) === 9 && sigDecimals(0.75, 4) === 4 && sigDecimals(0, 4) === 0 && sigDecimals(123.4, 3) === 0, 'Gültige Ziffern: Nachkommastellen'));

  // Prüfrunde 3, M7: 0 Stellen – Zwischenwerte mit drei gültigen Ziffern, Vergleich passt zum Zeichen, Hinweis
  checks.push(check(stepText(0.346 * 2, 0) === '0.692' && stepText(13.6, 0) === '13.6' && stepText(2, 0) === '2' && stepText(0.5, 0) === '0.5' && stepText(1234.5, 0) === '1235'
    && stepText(0.0129, 1) === '0.013' && stepText(4.35, 2) === '4.35' && stepText(-2.26, 0) === '-2.26' && stepText(0.1004, 0) === '0.100','Zwischenwerte bei wenigen Stellen: drei gültige Ziffern, ohne angehängte Nullen'));
  checks.push(check(compareTexts(0.4, 0.3, true, 0).join() === '0.4,0.3' && compareTexts(0.4004, 0.4001, true, 0).join() === '0.4004,0.4001' && compareTexts(3, 3, false, 0).join() === '3,3',
    'Vergleich mit so vielen Stellen, dass die Zahlen zum Zeichen passen (nicht „0 > 0“)'));
  const small = emptyModel();
  Object.assign(small, { H: 0.5, q: 10, gws: 0.2, delta: '2/3', minPressure: true });
  small.layers = [layer(0, 'active', 0.3, 18, 30, 2), layer(1, 'active', 2, 19, 32, 1)];
  const smallRun = compute(small);
  const d0 = render(small, smallRun, 'exam', 'de', 0);
  const d0Codes = allCodes(d0);
  const compare = d0Codes.filter((t) => /^e_\{\\text\{ah[\d.]+,min,(oben|unten)\}\} = [\d.]+ (>|\\le) /.test(t));
  const fits = compare.every((t) => {
    const m = /= ([\d.]+) (>|\\le) .* = ([\d.]+)\\,\\text\{kN\/m\}\^\{2\}(?:\\text\{\})?$/.exec(t);
    return m && (m[2] === '>' ? Number(m[1]) > Number(m[3]) : Number(m[1]) <= Number(m[3]));
  });
  checks.push(check(compare.length >= 1 && fits, `0 Stellen: Mindesterddruck-Vergleich mit passenden Zahlen (${compare.length} Zeilen)`));
  checks.push(check(!d0Codes.some((t) => /= 0\.346 \\cdot 2 = 1\\,/.test(t)) && d0Codes.some((t) => /e_\{\\text\{ah1\.1,unten\}\} = .* = 3\.79\\,/.test(t)), '0 Stellen: Ordinaten mit drei gültigen Ziffern (3.79 statt 4)'));
  checks.push(check(allRes(d0).some((t) => /^E_\{\\text\{ah1\.1\}\} = .* = 0\.358 \+ 0\.064 = \\underline\{\\underline\{0\\,/.test(t)), '0 Stellen: Rechteck und Dreieck mit gültigen Ziffern vor dem gerundeten Endwert (0.358 + 0.064)'));
  checks.push(check(d0.includes('sol-rounding') && !render(small, smallRun, 'exam', 'de', 2).includes('sol-rounding') && !relationErrors(d0).errors.length, '0 Stellen: Hinweis zur Rundung; „=“/„≈“ stimmt'));
  setLanguage('en', { store: false });
  const noteEn = roundingNote(0) + roundingNote(1);
  setLanguage('de', { store: false });
  checks.push(check(noteEn.includes('three significant digits') && !GERMAN.test(plainText(noteEn)), 'Hinweis zur Rundung englisch'));
  return { title: 'Lösungsweg Erddruck: Sonderfälle', checks };
}

function robustGroup() {
  const checks = [];
  const tryRender = (model, ep, extra, opts) => {
    try {
      return { html: renderSolution(model, ep, extra, opts) };
    } catch (error) {
      return { error };
    }
  };
  // leeres Modell
  const empty = emptyModel();
  let emptyEp = null;
  try { emptyEp = computeEarthPressure(empty); } catch { emptyEp = null; }
  for (const mode of SOLUTION_MODES) {
    const out = tryRender(empty, emptyEp, {}, { mode, decimals: 2 });
    checks.push(check(!out.error && typeof out.html === 'string' && !BAD.test(plainText(out.html)), `leeres Modell (${mode}): kein Absturz${out.error ? ` (${out.error.message})` : ''}`));
  }
  const none = tryRender(null, null, null, null);
  checks.push(check(!none.error && none.html === '', 'ohne Modell und ohne ep: leerer Text'));
  const model = defaultModel();
  const run = compute(model);
  const notOk = tryRender(model, { ...run.ep, ok: false }, run.extra, { mode: 'exam' });
  checks.push(check(!notOk.error && /class="sol-blocked"/.test(notOk.html) && !/sol-step/.test(notOk.html), 'ep mit Fehlern: Hinweis statt Lösungsweg'));
  const noExtra = tryRender(model, run.ep, undefined, undefined);
  checks.push(check(!noExtra.error && /sol-step/.test(noExtra.html), 'ohne extra und Optionen: Lösungsweg (Übersicht)'));
  // Spundwand ohne Ergebnis der Spundwand
  const sheet = EXAMPLES.find((e) => e.id === 'spundwand-frei');
  const sheetRun = compute(clone(sheet.model));
  const sheetOut = tryRender(clone(sheet.model), sheetRun.ep, {}, { mode: 'exam' });
  checks.push(check(!sheetOut.error && typeof sheetOut.html === 'string' && sheetOut.html.length > 0, 'Spundwand ohne extra.sheetPile: kein Absturz, Hinweis oder Lösungsweg'));
  // Spundwand-Modus: nur der Lösungsweg der Spundwand, ab Schritt 1
  const sheetFull = renderSolution(clone(sheet.model), sheetRun.ep, sheetRun.extra, { mode: 'exam', decimals: 2 });
  let direct = '';
  try { direct = sheetSolution(clone(sheet.model), sheetRun.ep, sheetRun.extra.sheetPile, { mode: 'exam', decimals: 2, start: 1 }).html; } catch { direct = ''; }
  checks.push(check(direct ? sheetFull === direct : /sol-error|sol-blocked/.test(sheetFull), 'Spundwand: genau der Lösungsweg aus solution-sheet.js (start = 1)'));
  checks.push(check(!/Erddruckbeiwert K<sub>ah<\/sub>/.test(sheetFull), 'Spundwand: keine Erddruck-Schritte davor'));
  // Stützmauer: Erddruck-Schritte, kein Verhältnis E_ph / E_ah, Nummern laufen weiter
  const wall = EXAMPLES.find((e) => e.id === 'stuetzmauer');
  const wallRun = compute(clone(wall.model));
  const wallHtml = renderSolution(clone(wall.model), wallRun.ep, wallRun.extra, { mode: 'exam', decimals: 2 });
  const wallSecs = sections(wallHtml);
  checks.push(check(wallSecs.length > 1 && wallSecs[0].title.startsWith('Abmessungen') && wallSecs[1].title.startsWith('Erddruckbeiwert'), 'Stützmauer: beginnt mit den Abmessungen, dann die Erddruck-Schritte'));
  checks.push(check(partKeys(wallHtml) === 'wall,earth,passive,loads,moments,proofs', `Stützmauer: Abschnittstitel im ganzen Lösungsweg, das Krafteck ohne eigenen Abschnitt (${partKeys(wallHtml)})`));
  checks.push(check(!/Nachweis Erdwiderstand/.test(wallHtml), 'Stützmauer: kein Schritt E_ph / E_ah (gilt nur für Wände mit Einbindung)'));
  checks.push(check(/Einbindetiefe aus der Geometrie der Stützmauer/.test(wallHtml), 'Stützmauer: Einbindetiefe T aus der Geometrie'));
  checks.push(check(!outlineProblems(wallHtml).length, 'Stützmauer: Nummern laufen ohne Lücke weiter'));

  // foreignSolution: Absturz, leer, normal
  setLanguage('de', { store: false });
  const crash = foreignSolution(() => { throw new Error('kaputt'); }, 'wall');
  checks.push(check(/class="sol-error"/.test(crash.html) && /Stützmauer/.test(crash.html) && crash.steps === 0 && !/kaputt/.test(crash.html), 'fremder Lösungsweg wirft: kurzer Fehlerhinweis, 0 Schritte'));
  const empty2 = foreignSolution(() => ({ html: '', steps: 0 }), 'sheet');
  checks.push(check(/class="sol-blocked"/.test(empty2.html) && /Spundwand/.test(empty2.html) && empty2.steps === 0, 'fremder Lösungsweg leer: Hinweis, 0 Schritte'));
  const nothing = foreignSolution(() => undefined, 'sheet');
  checks.push(check(/class="sol-blocked"/.test(nothing.html), 'fremder Lösungsweg ohne Rückgabe: Hinweis'));
  const good = foreignSolution(() => ({ html: '<section class="sol-step">x</section>', steps: 1 }), 'wall');
  checks.push(check(good.html === '<section class="sol-step">x</section>' && good.steps === 1, 'fremder Lösungsweg: unverändert übernommen'));
  setLanguage('en', { store: false });
  const crashEn = foreignSolution(() => { throw new Error('x'); }, 'sheet');
  setLanguage('de', { store: false });
  checks.push(check(/sheet pile wall/.test(crashEn.html) && !GERMAN.test(plainText(crashEn.html)), 'fremder Lösungsweg wirft (englisch): englischer Hinweis'));
  checks.push(check(lang() === 'de', 'Sprache nach den Tests wieder Deutsch'));
  return { title: 'Lösungsweg Erddruck: Grenzfälle und andere Bereiche', checks };
}

function sourceGroup() {
  const checks = [];
  // keine Seitenangaben / Quellen im Lösungsweg
  const html = EXAMPLES.filter((e) => !['sheetPile', 'wall'].includes(e.model.mode)).map((e) => {
    const m = clone(e.model);
    return render(m, compute(m), 'explain', 'de');
  }).join('');
  checks.push(check(!/sol-src|sol-with-src|Seite \d|S\. \d|Kap\.|Kapitel/.test(html), 'keine Quellen- oder Seitenangaben'));
  checks.push(check(!/Blum/.test(html), 'keine Blum-Tabellen'));
  checks.push(check(roundK(0.4026) === 0.403, 'roundK: K mit 3 Stellen'));
  return { title: 'Lösungsweg Erddruck: ohne Quellen', checks };
}

// Befunde der Lösungsweg-Prüfung vom 06.12.2026 (Erddruck A1, A3, B1–B14, Entscheide C1–C8)
function auditGroup() {
  const checks = [];
  const by = (id) => clone(EXAMPLES.find((e) => e.id === id).model);
  const stepOf = (html, title) => sections(html).find((x) => x.title === title);
  const givens = (html) => [...String(html).matchAll(/<p class="sol-note sol-given">([\s\S]*?)<\/p>/g)].map((x) => x[1]).join(' | ');

  // Zwischenwerte eine Stelle mehr, glatte Werte ohne Zusatznull
  // Änderungsprüfung vom 24.12.2026: Bei 0 und 1 Stelle haben Zwischenwerte drei gültige Ziffern, nie eine angehängte falsche Null
  // (46.345 stand als „46.30“ da)
  for (const id of ['start', 'kohaesion-gws', 'passiv', 'kohaesion-mindesterddruck']) {
    for (const decimals of [0, 1]) {
      const m0 = sanitizeModel(clone(EXAMPLES.find((ex) => ex.id === id).model));
      const html = renderSolution(m0, computeEarthPressure(m0), {}, { mode: 'exam', decimals, sketch: false });
      const wrong = [];
      let lines = 0;
      for (const code of allCodes(html)) {
        const g = code.match(/= (0\.\d{3}) \\cdot ([\d.]+) (?:=|\\approx) (\d+\.(\d*0))\\,/);
        if (/ \\cdot [\d.]+ (?:=|\\approx) [\d.]+\\,/.test(code)) lines++;
        if (g && Math.abs(Number(g[1]) * Number(g[2]) - Number(g[3])) > 0.5 * 10 ** -g[4].length + 0.02) wrong.push(g[0]);
      }
      checks.push(check(lines > 0 && !wrong.length, `${id}, ${decimals} Stellen: keine angehängten Nullen, die nicht stimmen (${lines} Zeilen)${wrong.length ? `: ${wrong[0]}` : ''}`));
    }
  }
  checks.push(check(midText(16.0425, 2) === '16.043' && midText(67, 2) === '67.00' && midText(2.79, 2) === '2.79' && midText(0.692, 0) === '0.692' && midText(1.23456, 3) === '1.2346',
    'Zwischenwerte: eine Stelle mehr als die Ergebnisse (16.043), glatte Werte ohne Zusatznull (67.00)'));
  const gws = by('kohaesion-gws');
  const gwsRun = compute(gws);
  const exam = render(gws, gwsRun, 'exam', 'de');
  const explain = render(gws, gwsRun, 'explain', 'de');
  const overview = render(gws, gwsRun, 'overview', 'de');
  const approx = (html) => (decode(html).match(/\\approx/g) || []).length;
  checks.push(check(allCodes(exam).some((t) => /^e_\{\\text\{ah1,unten\}\} = .* = 0\.279 \\cdot 57\.50 = 16\.043\\,/.test(t)) && approx(exam) <= 6, `Zwischenwerte mit einer Stelle mehr: e = 16.043, nur noch ${approx(exam)} „≈“ im ganzen Weg`));

  // A1: mit Wasserdruck zwei Winkel – θ_Boden (Bodenanteil) und θ_ges (Resultierende samt Wasser)
  const poly = gwsRun.ep.polygon.active;
  const polyStep = stepOf(exam, 'Kräfteparallelogramm Erddruck');
  const thetaAll = fixed((Math.atan2(poly.Ev, poly.Eh) * 180) / Math.PI, 2);
  checks.push(check(poly.withWater && polyStep && polyStep.codes.some((t) => t.startsWith('\\theta_{\\text{Boden}} = ') && t.endsWith(`${fixed(poly.theta, 2)}^{\\circ}`))
    && polyStep.codes.some((t) => t.startsWith('\\theta_{\\text{ges}} = \\arctan\\dfrac{E_{\\text{av}}}{E_{\\text{ah,ges}}} = ') && t.endsWith(`${thetaAll}^{\\circ}`))
    && !polyStep.codes.some((t) => t.startsWith('\\theta = ')) && Number(thetaAll) < poly.theta,
  `mit Wasser: θ_Boden = ${fixed(poly.theta, 2)}° und θ_ges = ${thetaAll}° (Neigung von E_a), kein nacktes θ`));
  checks.push(check(/θ<sub>Boden<\/sub> ist die Neigung des Bodenanteils/.test(givens(polyStep ? polyStep.html : '')), 'mit Wasser: Satz zu den zwei Winkeln steht auch in „Prüfung“ (given)'));
  const start = defaultModel();
  const startExam = render(start, compute(start), 'exam', 'de');
  checks.push(check(allCodes(startExam).some((t) => t.startsWith('\\theta = ')) && !/theta_\{\\text\{(ges|Boden)\}\}/.test(decode(startExam)), 'ohne Wasser: ein Winkel θ'));
  const gwsEn = render(gws, gwsRun, 'exam', 'en');
  checks.push(check(allCodes(gwsEn).some((t) => t.startsWith('\\theta_{\\text{soil}} = ')) && allCodes(gwsEn).some((t) => t.startsWith('\\theta_{\\text{tot}} = ')), 'englisch: θ_soil und θ_tot'));

  // A3: Mindesterddruck mit eigenen Zeichen φ_min, δ_min; der Hinweis bleibt in „Prüfung“
  const coef2 = stepOf(exam, 'Erddruckbeiwert Kah, Schicht 2');
  checks.push(check(coef2 && coef2.codes.filter((t) => t.startsWith('\\delta = ')).length === 1 && coef2.codes.some((t) => t.startsWith('\\delta_{\\min} = \\dfrac{2}{3} \\cdot \\varphi_{\\min} = \\dfrac{2}{3} \\cdot 40^{\\circ}'))
    && /φ<sub>min<\/sub> = 40° statt φ = 25°/.test(givens(coef2.html)), 'Mindesterddruck: δ_min = ⅔·φ_min, δ behält seinen Wert, Hinweis als given'));

  // Erklärungen nur beim ersten Vorkommen ganz
  const count = (html, text) => String(html).split(text).length - 1;
  checks.push(check(count(explain, 'Wie entsteht die Druckfläche?') === 1 && count(explain, 'Warum diese Formel?') === 1 && count(explain, 'Was ist in dieser Schicht neu?') === 2
    && /Gleiche Formel wie in Schritt 1/.test(explain) && count(explain, 'Gleicher Weg wie in Schritt 2') === 2, 'Erklärt: volle Erklärung einmal, danach „wie in Schritt n“ und nur das Neue'));
  checks.push(check(count(explain, 'Unter dem Grundwasserspiegel trägt das Wasser') === 1 && count(explain, 'Kohäsion hält die Bodenkörner zusammen') === 1, 'Erklärt: Kohäsion und Grundwasser je einmal erklärt'));
  const three = emptyModel();
  Object.assign(three, { H: 6, q: 0, delta: '0' });
  three.layers = [layer(0, 'active', 2, 18, 30), layer(1, 'active', 2, 19, 30), layer(2, 'active', 2, 20, 30)];
  const threeExplain = render(three, compute(three), 'explain', 'de');
  checks.push(check(count(threeExplain, '<details class="why">') === 3 && count(threeExplain, 'Gleiche Formel wie in Schritt 1') === 2, 'drei gleiche Schichten: „Warum“ nur bei Beiwert, erster Schicht und Summe'));

  // Übersicht mit σ_v
  checks.push(check(allCodes(overview).some((t) => t.startsWith('\\sigma_{\\text{v,unten}} = \\sigma_{\\text{v,oben}} + \\gamma \\cdot h')) && !/E_\{\\text\{ah1,Rechteck\}\}/.test(decode(overview)), 'Übersicht: σ_v hergeleitet (aber weiter ohne Rechteck/Dreieck)'));

  // B2/B3: kein φ_m; δ einmal je Bodenschicht
  checks.push(check(polyStep.codes.filter((t) => t.startsWith('\\delta_{2} = ')).length === 1 && polyStep.codes.some((t) => t.includes('\\text{(für 2.1 und 2.2)}')) && !polyStep.codes.some((t) => /\\delta_\{2\.[12]\}/.test(t)),
    'Zerlegung je Schicht: δ_2 einmal (für 2.1 und 2.2)'));
  const same = emptyModel();
  Object.assign(same, { H: 5, q: 10, delta: '2/3' });
  same.layers = [layer(0, 'active', 2, 18, 30), layer(1, 'active', 3, 20, 30)];
  const sameHtml = render(same, compute(same), 'exam', 'de');
  checks.push(check(!/varphi_\{m\}/.test(decode(sameHtml)) && /φ = 30° in allen Schichten/.test(sameHtml) && allCodes(sameHtml).some((t) => t.startsWith('\\delta = \\dfrac{2}{3} \\cdot \\varphi = \\dfrac{2}{3} \\cdot 30^{\\circ}')), 'gleiche φ: kein φ_m, „φ = 30° in allen Schichten“'));
  checks.push(check(EXAMPLES.filter((e) => !['sheetPile', 'wall'].includes(e.model.mode)).every((e) => !/varphi_\{m\}/.test(decode(render(clone(e.model), compute(clone(e.model)), 'explain', 'de')))), 'kein φ_m in den Beispielen'));
  // 0/1 Stellen: Zwischenwerte der Zerlegung mit drei gültigen Ziffern (nicht „24·tan(20°) = 9“)
  const d0 = stepOf(render(gws, gwsRun, 'exam', 'de', 0), 'Kräfteparallelogramm Erddruck');
  checks.push(check(d0 && d0.codes.some((t) => /^E_\{\\text\{av1\}\} = .* (=|\\approx) \d+\.\d+\\,/.test(t)), '0 Stellen: Teilkräfte E_av,i als Zwischenwerte mit Nachkommastellen'));

  // B1/C7: ohne Wandreibung und Wandneigung eine Zeile
  const flat = emptyModel();
  Object.assign(flat, { H: 4, q: 0, delta: '0' });
  flat.layers = [layer(0, 'active', 4, 18, 30)];
  const flatExplain = render(flat, compute(flat), 'explain', 'de');
  const flatPoly = stepOf(flatExplain, 'Kräfteparallelogramm Erddruck');
  checks.push(check(flatPoly && flatPoly.ress.length === 1 && !flatPoly.eqs.length && !/class="why"/.test(flatPoly.html) && !/neigt die Erddruckkraft/.test(flatPoly.html) && /wirkt die Kraft waagrecht/.test(flatPoly.html),
    'δ = 0 und α = 0: Kräfteparallelogramm als eine Zeile, ohne „Die Wandreibung neigt …“ und ohne „Warum“'));
  // B4: reines Dreieck ohne Rechteck mit 0
  const flatLayer = stepOf(flatExplain, 'Erddruck, Schicht 1');
  checks.push(check(flatLayer && flatLayer.ress.some((t) => t.startsWith('E_{\\text{ah1}} = \\dfrac{1}{2} \\cdot e_{\\text{ah1,unten}} \\cdot h = '))
    && flatLayer.ress.some((t) => t.startsWith('z_{\\text{ah1}} = z_{\\text{oben}} + \\dfrac{2}{3} \\cdot h = ')) && !flatLayer.codes.some((t) => /Rechteck/.test(t)) && !relationErrors(flatExplain).errors.length,
  'ohne Auflast: Dreieck direkt (½·e_unten·h, z = z_oben + ⅔·h), kein Rechteck mit 0'));

  // B5: Wasserdruck – z_GWS im Gegebenen, „netto“ nur mit Einbindung
  const water = stepOf(exam, 'Wasserdruck');
  checks.push(check(water && /z<sub>GWS<\/sub> = 3\.50 m/.test(water.html) && !/netto/.test(water.hint) && !/netto/i.test(plainText(water.html)), 'Wasserdruck ohne Einbindung: z_GWS gegeben, kein „netto“'));
  const wet = emptyModel();
  Object.assign(wet, { H: 5, q: 10, T: 2.5, gws: 3, delta: '2/3' });
  wet.layers = [layer(0, 'active', 7.5, 20, 30), layer(1, 'passive', 2.5, 20, 32.5, 5)];
  const wetRun = compute(wet);
  const wetExam = render(wet, wetRun, 'exam', 'de');
  const wetWater = stepOf(wetExam, 'Wasserdruck');
  checks.push(check(wetWater && /netto/.test(wetWater.hint) && /T = 2\.50 m/.test(givens(wetWater.html)), 'Wasserdruck mit Einbindung: „netto“, T im Gegebenen'));
  // B6: Nachweis mit Wasser – Nenner E_ah,ges im Titel, Satz auch in „Prüfung“
  const ratio = stepOf(wetExam, 'Nachweis Erdwiderstand');
  checks.push(check(ratio && /Eph \/ Eah,ges ≥/.test(ratio.hint) && /Auf der aktiven Seite zählt der Wasserdruck mit/.test(givens(ratio.html)), 'Nachweis mit Wasser: E_ph / E_ah,ges im Titel, Hinweis als given'));
  // B7: Vorzeichen von E_pv erklärt
  const passiv = by('passiv');
  const passivExam = render(passiv, compute(passiv), 'exam', 'de');
  checks.push(check(/E<sub>pv<\/sub> ist negativ: Der senkrechte Anteil wirkt auf die Wand nach oben/.test(givens(passivExam)), 'E_pv negativ: Richtung in Worten (given)'));

  // Abschnittstitel: nur wo sie gliedern; im Modus Stützmauer setzt solution.js keine eigenen,
  // auch nicht für das Krafteck
  checks.push(check(partKeys(passivExam) === 'earth,passive,polygon,check' && partKeys(exam) === 'earth,water,polygon', `Abschnittstitel: ${partKeys(passivExam)} bzw. ${partKeys(exam)}`));
  const rest = by('ruhedruck');
  const restHtml = render(rest, compute(rest), 'exam', 'de');
  checks.push(check(/data-part="earth">Ruhedruck</.test(restHtml), 'Ruhedruck: erster Abschnitt heisst „Ruhedruck“'));
  const wall = by('stuetzmauer');
  const wallRun = compute(wall);
  const wallHtml = render(wall, wallRun, 'exam', 'de');
  checks.push(check(!/data-part="(polygon|check)"/.test(wallHtml) && !/data-part="earth">Erddruck<\/h3>\s*<section class="sol-step"><h3><span class="sol-num">1<\/span>Erddruckbeiwert/.test(wallHtml), 'Stützmauer: die Erddruck-Schritte setzen keine eigenen Abschnittstitel'));
  setLanguage('en', { store: false });
  const enParts = renderSolution(passiv, compute(passiv).ep, {}, { mode: 'exam' });
  setLanguage('de', { store: false });
  checks.push(check(/>Earth pressure<\/h3>/.test(enParts) && />Resultants and components<\/h3>/.test(enParts), 'Abschnittstitel englisch'));

  // Verknüpfung Rechnung ↔ Skizze: Zeilen tragen data-sk
  const rows = (html) => [...String(html).matchAll(/<div class="gb-sk-row" data-sk="([^"]+)">/g)].flatMap((x) => x[1].split(' '));
  const l1 = stepOf(exam, 'Erddruck, Schicht 1');
  checks.push(check(l1 && ['sv', 'e', 'R', 'D', 'E', 'z'].every((id) => rows(l1.html).includes(id)) && ['Eh', 'W', 'Ev', 'E', 'theta', 'thetaAll'].every((id) => rows(polyStep.html).includes(id)), 'Zeilen mit data-sk: Schicht (sv, e, R, D, E, z), Kräfteparallelogramm (Eh, W, Ev, E, theta, thetaAll)'));

  // B15: kurze Stufen einer Kette sind untrennbar (\mathord), lange Summen bleiben umbrechbar
  const long = Array.from({ length: 9 }, (x, i) => `${i + 1}0.00`).join(' + ');
  checks.push(check(hold('10.00 + 19 \\cdot 2.50') === '\\mathord{10.00 + 19 \\cdot 2.50}' && hold(long) === long && hold('57.50') === '57.50' && unhold(`a = ${hold('\\dfrac{1}{2} \\cdot 3')} = 1.5`) === 'a = \\dfrac{1}{2} \\cdot 3 = 1.5'
    && decodeHtml(exam).includes('\\mathord{10.00 + 19 \\cdot 2.50}'), 'Kette: kurze Stufe als untrennbares Stück, lange Summe umbrechbar'));

  // Ergebniskarte: θ mit Wasser benannt, Nenner E_ah,ges, Fussnote zu den Netto-Ordinaten
  const card = earthHtml(gwsRun.ep, { decimals: 2 });
  checks.push(check(card.includes(`θ<sub>ges</sub> = ${thetaAll}°`) && /θ ist die Neigung des Bodenanteils/.test(card) && /massgebende Ordinaten/.test(card), 'Ergebniskarte: θ_ges neben θ, Fussnote zu e oben / e unten'));
  checks.push(check(ratioHtml(wetRun.ep.ratio, true).includes('E<sub>ah,ges</sub>') && !ratioHtml(wetRun.ep.ratio).includes(',ges'), 'Ergebniskarte: E_ph / E_ah,ges mit Wasser'));
  return { title: 'Lösungsweg Erddruck: Befunde der Prüfung vom 06.12.2026', checks };
}

// Abnahme 20.12.2026: Ruhedruck ohne die ausgeblendeten Winkel, Klammern um negative Winkel, Zeichen der passiven Seite
function acceptanceGroup() {
  const checks = [];
  const byId = (id) => clone(EXAMPLES.find((e) => e.id === id).model);
  // Wechsel aus der Aufgabe mit geneigter Wand: Beim Ruhedruck sind α und β ausgeblendet und wirken nicht
  const rest = { ...byId('ruhedruck'), alpha: 12, beta: 9 };
  const plain = { ...byId('ruhedruck'), alpha: 0, beta: 0 };
  const a = render(clone(rest), compute(clone(rest)), 'explain', 'de');
  const b = render(clone(plain), compute(clone(plain)), 'explain', 'de');
  checks.push(check(a === b && !/\\theta = /.test(decode(a)), 'Ruhedruck: Lösungsweg mit ausgeblendetem α = 12°, β = 9° gleich wie ohne'));
  // cos²(−10°) trägt eine Klammer, nicht zwei; positive Winkel behalten ihre
  const codesOf = (model) => allCodes(render(clone(model), compute(clone(model)), 'exam', 'de')).join('\n');
  const neg = codesOf({ ...byId('start'), alpha: 10 });
  const pos = codesOf({ ...byId('start'), alpha: -10 });
  checks.push(check(neg.includes('\\cos^{2}\\left(-10^{\\circ}\\right)') && pos.includes('\\cos^{2}(10^{\\circ})')
    && !/\(\\left\([^()]*\\right\)\)/.test(neg + pos), 'Coulomb: cos²(−10°) mit einer Klammer'));
  for (const language of ['de', 'en']) {
    const html = decode(render(byId('passiv'), compute(byId('passiv')), 'explain', language));
    checks.push(check(/α<sub>p<\/sub> (?:und|and) β<sub>p<\/sub> (?:sind|are)/.test(html), `Erdwiderstand: α_p und β_p mit Index (${language})`));
  }
  // Vorlesetext der Schrittskizze: beim Erdwiderstand wird die Kohäsion dazugezählt
  const coh = byId('passiv');
  coh.layers = coh.layers.map((l) => ({ ...l, c: 6 }));
  if (!coh.layers.some((l) => l.side === 'passive')) coh.passiveFromActive = true;
  for (const [language, added, off] of [['de', 'mit Kohäsion (dazugezählt)', 'Kohäsion abgezogen'], ['en', 'with cohesion (added)', 'cohesion deducted']]) {
    const labels = [...render(clone(coh), compute(clone(coh)), 'explain', language).matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]);
    const passive = labels.filter((t) => /Erdwiderstand|[Pp]assive/.test(t));
    checks.push(check(passive.some((t) => t.includes(added)) && !passive.some((t) => t.includes(off)), `Vorlesetext Erdwiderstand mit Kohäsion (${language}): „${added}“`));
  }
  setLanguage('de', { store: false });
  return { title: 'Lösungsweg Erddruck: Abnahme 20.12.2026', checks };
}

// Prüfrunde 26-12, Fragen 6 und 7: Die Rechnung bleibt wie im Skript, der Lösungsweg zeigt je einen Hinweissatz
// (given: auch in der Prüfungsansicht). Kohäsion mit Wandreibung: aktiv, c > 0 und δ ≠ 0, einmal beim ersten Abzug von
// 2·c·√K_ah; bei α < 0 oder β < 0 (Rechenprüfung 26-12, auch bei δ = 0) der Satz mit der grösseren Abweichung. Auflast:
// q > 0, α und β mit gleichem Vorzeichen, im Schritt der obersten Schicht. Eigene Zahlen.
function caveatGroup() {
  const checks = [];
  const MARK = {
    cohesion: {
      de: '<p class="sol-note sol-given">Mit Wandreibung ist der Kohäsionsanteil nach DIN 4085 etwas kleiner; die App rechnet wie im Skript mit 2·c·√K<sub>ah</sub>. Der Erddruck bindiger Schichten kann dadurch einige Prozent zu klein sein, bei grosser Kohäsion auch mehr.</p>',
      en: '<p class="sol-note sol-given">With wall friction, the cohesion term according to DIN 4085 is somewhat smaller; the app uses 2·c·√K<sub>ah</sub> as in the course notes. The earth pressure of cohesive layers may therefore be a few percent too small, with high cohesion even more.</p>',
    },
    angle: {
      de: '<p class="sol-note sol-given">Bei α &lt; 0 oder β &lt; 0 ist der Kohäsionsanteil nach DIN 4085 kleiner; die App rechnet wie im Skript mit 2·c·√K<sub>ah</sub>. Der Erddruck bindiger Schichten kann dadurch einige Prozent zu klein sein, bei starker Neigung oder grosser Kohäsion 20 % und mehr.</p>',
      en: '<p class="sol-note sol-given">With α &lt; 0 or β &lt; 0, the cohesion term according to DIN 4085 is smaller; the app uses 2·c·√K<sub>ah</sub> as in the course notes. The earth pressure of cohesive layers may therefore be a few percent too small, with strong inclination or high cohesion 20% or more.</p>',
    },
    surcharge: {
      de: '<p class="sol-note sol-given">Bei geneigter Wand und geneigtem Gelände ist der Beiwert für die Auflast genau genommen grösser als K<sub>ah</sub>; die App rechnet wie im Skript mit K<sub>ah</sub>. Der Anteil der Auflast ist dadurch etwas zu klein, bei starken Neigungen auch deutlich.</p>',
      en: '<p class="sol-note sol-given">With an inclined wall and inclined ground, the coefficient for the surcharge is strictly speaking larger than K<sub>ah</sub>; the app uses K<sub>ah</sub> as in the course notes. The share of the surcharge is therefore slightly too small, with strong inclinations clearly so.</p>',
    },
  };
  const NAME = { cohesion: 'Kohäsion mit Wandreibung', angle: 'Kohäsion bei α < 0 oder β < 0', surcharge: 'Auflast bei α, β mit gleichem Vorzeichen' };
  const other = { de: 'en', en: 'de' };
  // Schritttitel, in denen der Satz steht (je Vorkommen einmal); der Satz der anderen Sprache darf nirgends stehen
  const hits = (html, which, language) => sections(html).flatMap((s) => Array(s.html.split(MARK[which][language]).length - 1).fill(s.title));
  const foreign = (html, which, language) => html.includes(MARK[which][other[language]]);
  const make = (changes, layers) => {
    const model = emptyModel();
    Object.assign(model, { minPressure: false }, changes);
    model.layers = layers;
    return model;
  };
  const title = { de: (lab) => `Erddruck, Schicht ${lab}`, en: (lab) => `Active earth pressure, layer ${lab}` };
  // Satz `which` steht in jeder Stufe und Sprache genau in den Schritten `labels` (leer: nirgends)
  const expect = (name, model, which, labels) => {
    const run = compute(model);
    const bad = [];
    for (const language of ['de', 'en']) {
      for (const mode of SOLUTION_MODES) {
        const html = render(model, run, mode, language);
        const got = hits(html, which, language);
        const want = labels.map(title[language]);
        if (JSON.stringify(got) !== JSON.stringify(want) || foreign(html, which, language)) bad.push(`${mode}/${language}: ${got.join(', ') || 'keiner'}`);
      }
    }
    checks.push(check(run.ep.ok && !bad.length, `${name}: Satz ${NAME[which]} ${labels.length ? `nur in Schicht ${labels.join(', ')}` : 'nicht da'}${bad.length ? ` (${first(bad, 2)})` : ''}`));
  };

  // Englisch ohne deutsche Wörter
  for (const which of ['cohesion', 'angle', 'surcharge']) {
    const text = plainText(MARK[which].en);
    const hit = text.match(GERMAN);
    checks.push(check(!hit && text.length > 80, `Satz ${NAME[which]} englisch ohne deutsche Wörter${hit ? ` („${hit[0]}“)` : ''}`));
  }

  // ---------- Frage 6: Kohäsion mit Wandreibung
  const cohLayer = () => [layer(0, 'active', 5.5, 19.5, 27.5, 8)];
  expect('c = 8, δ = 2/3·φ', make({ H: 5.5, q: 0, delta: '2/3' }, cohLayer()), 'cohesion', ['1']);
  expect('c = 8, δ = 1/3·φ, Mindesterddruck an: im Teil unter der Kreuzung', make({ H: 5.5, q: 12, delta: '1/3', minPressure: true }, cohLayer()), 'cohesion', ['1.2']);
  expect('c = 8, δ = 0', make({ H: 5.5, q: 0, delta: '0' }, cohLayer()), 'cohesion', []);
  expect('c = 0, δ = 2/3·φ', make({ H: 5.5, q: 0, delta: '2/3' }, [layer(0, 'active', 5.5, 19.5, 27.5, 0)]), 'cohesion', []);
  // zwei bindige Schichten, die untere am GWS geteilt: einmal, beim ersten Abzug
  expect('zwei bindige Schichten mit GWS', make({ H: 6.5, q: 5, gws: 4, delta: '2/3' }, [layer(0, 'active', 2.5, 18, 30, 4), layer(1, 'active', 4, 20, 25, 9)]), 'cohesion', ['1']);
  expect('nur die untere Schicht bindig', make({ H: 6.5, q: 5, gws: 4, delta: '2/3' }, [layer(0, 'active', 2.5, 18, 30), layer(1, 'active', 4, 20, 25, 9)]), 'cohesion', ['2.1']);
  // α < 0 oder β < 0: der Satz mit der grösseren Abweichung, mit und ohne Wandreibung, nie beide
  for (const [name, changes] of [['α = −12°, δ = 0', { alpha: -12, delta: '0' }], ['α = −12°, δ = 2/3·φ', { alpha: -12, delta: '2/3' }], ['β = −9°, δ = 0', { beta: -9, delta: '0' }], ['α = −6°, β = 9°, δ = 1/3·φ', { alpha: -6, beta: 9, delta: '1/3' }]]) {
    expect(`c = 8, ${name}`, make({ H: 5.5, q: 12, ...changes }, cohLayer()), 'angle', ['1']);
    expect(`c = 8, ${name}`, make({ H: 5.5, q: 12, ...changes }, cohLayer()), 'cohesion', []);
  }
  expect('c = 8, α = 12°, β = 9°, δ = 0', make({ H: 5.5, q: 12, alpha: 12, beta: 9, delta: '0' }, cohLayer()), 'angle', []);
  for (const [name, changes] of [['α = 12°, β = 9°, δ = 2/3·φ', { alpha: 12, beta: 9, delta: '2/3' }], ['α = 9°, β = −4°, δ = 0', { alpha: 9, beta: -4, delta: '0' }], ['α = 18°, β = −6°, δ = 2/3·φ', { alpha: 18, beta: -6, delta: '2/3' }]]) {
    for (const which of ['cohesion', 'angle']) expect(`c = 8, ${name} (sichere Seite)`, make({ H: 5.5, q: 12, ...changes }, cohLayer()), which, []);
    const safe = make({ H: 5.5, q: 12, ...changes }, cohLayer());
    checks.push(check(SOLUTION_MODES.every((level) => !plainText(render(safe, compute(safe), level, 'de')).includes('nach DIN 4085')), `c = 8, ${name}: Erddruck auf der sicheren Seite, kein Hinweis zur Kohäsion`));
  }
  expect('c = 0, α = −12°', make({ H: 5.5, q: 12, alpha: -12, delta: '2/3' }, [layer(0, 'active', 5.5, 19.5, 27.5, 0)]), 'angle', []);
  expect('Ruhedruck mit c = 8, β = −9°', make({ mode: 'atRest', H: 5.5, q: 0, beta: -9 }, cohLayer()), 'angle', []);
  // δ = 0 und Gelände fast so steil wie φ: kein Satz zur Wandreibung (es gibt keine)
  expect('c = 8, β = 26°, δ = 0', make({ H: 5.5, q: 12, beta: 26, delta: '0' }, cohLayer()), 'cohesion', []);
  // Vor der Wand: nur, wo 2·c·√K_ph merklich zu gross ist (α_p < 0 allein genügt nicht)
  for (const [alphaP, betaP, c, want] of [[-14, -4, 9, 1], [-8, -12, 9, 1], [-5, 0, 9, 0], [-5, 10, 9, 0], [0, 0, 9, 0], [8, -4, 9, 0], [-14, -4, 0, 0]]) {
    const model = make({ H: 4, T: 2.2, q: 8, alphaP, betaP }, [layer(0, 'active', 7, 19.5, 28), layer(1, 'passive', 1, 19, 27, c), layer(2, 'passive', 2, 20, 29, c)]);
    const got = SOLUTION_MODES.flatMap((level) => [['de', 'Der Erdwiderstand bindiger Schichten kann dadurch einige Prozent zu gross sein'], ['en', 'may therefore be a few percent too large']].map(([language, text]) => plainText(render(model, compute(model), level, language)).split(text).length - 1));
    checks.push(check(got.every((n) => n === want), `α_p = ${alphaP}°, β_p = ${betaP}°, c = ${c}: Satz Kohäsion vor der Wand ${want}× (${got.join(' ')})`));
  }
  // Erdwiderstand (Kohäsion dazugezählt) und Ruhedruck (ohne Kohäsion): kein Satz
  expect('nur die passive Schicht bindig', make({ H: 4, T: 2.5, q: 10, delta: '2/3' }, [layer(0, 'active', 6.5, 19, 31), layer(1, 'passive', 2.5, 19, 31, 7)]), 'cohesion', []);
  expect('Ruhedruck mit c = 8', make({ mode: 'atRest', H: 5.5, q: 0, delta: '2/3' }, cohLayer()), 'cohesion', []);
  // Stützmauer: die Erddruck-Schritte kommen aus solution.js, der Satz steht dort einmal
  {
    const wallModel = clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model);
    wallModel.layers = wallModel.layers.map((l) => (l.side === 'active' ? { ...l, c: 6 } : l));
    const wallRun = compute(wallModel);
    const counts = ['de', 'en'].flatMap((language) => SOLUTION_MODES.map((mode) => {
      const html = render(wallModel, wallRun, mode, language);
      return `${hits(html, 'cohesion', language).length}${foreign(html, 'cohesion', language) ? '+fremd' : ''}`;
    }));
    checks.push(check(wallRun.extra.wall && counts.every((n) => n === '1'), `Stützmauer mit c = 6: Satz Kohäsion mit Wandreibung einmal je Stufe und Sprache (${counts.join(' ')})`));
  }
  // Rechnung unverändert: e_c = 2·c·√K_ah mit dem K_ah der Wandreibung
  {
    const model = make({ H: 5.5, q: 0, delta: '2/3' }, cohLayer());
    const run = compute(model);
    const part = run.ep.active.parts[0];
    const codes = allCodes(render(model, run, 'exam', 'de'));
    const ec = midText(2 * 8 * Math.sqrt(part.K), 2);
    checks.push(check(Math.abs(part.sigmaC - 2 * 8 * Math.sqrt(part.K)) < 1e-12 && codes.some((t) => t.startsWith('e_{\\text{c}} = 2 \\cdot c \\cdot \\sqrt{K_{\\text{ah1}}}') && t.includes(`${ec}\\,\\text{kN/m}`)),
      `Kohäsion mit Wandreibung: weiterhin e_c = 2·c·√K_ah1 = ${ec} kN/m²`));
  }

  // ---------- Frage 7: Auflast bei geneigter Wand und geneigtem Gelände
  const surLayer = () => [layer(0, 'active', 4.5, 18.5, 32.5)];
  const sur = (changes) => make({ H: 4.5, q: 15, alpha: 8, beta: 12, delta: '1/3', ...changes }, surLayer());
  expect('q = 15, α = 8°, β = 12°', sur({}), 'surcharge', ['1']);
  expect('q = 0', sur({ q: 0 }), 'surcharge', []);
  expect('α = 0', sur({ alpha: 0 }), 'surcharge', []);
  expect('β = 0', sur({ beta: 0 }), 'surcharge', []);
  expect('α = −8°', sur({ alpha: -8 }), 'surcharge', []);
  expect('β = −12°', sur({ beta: -12 }), 'surcharge', []);
  expect('α = −8°, β = −12°', sur({ alpha: -8, beta: -12 }), 'surcharge', ['1']);
  expect('zwei Schichten, β in beiden', make({ H: 6, q: 15, alpha: 8, beta: 12, delta: '1/3' }, [layer(0, 'active', 2.5, 18.5, 32.5), layer(1, 'active', 3.5, 20, 35)]), 'surcharge', ['1']);
  expect('Ruhedruck mit q, α, β > 0', sur({ mode: 'atRest' }), 'surcharge', []);
  // beide Sätze im selben Schritt: zuerst die Auflast (bei e = K·σ_v), dann die Kohäsion (nach dem Abzug)
  {
    const model = make({ H: 4.5, q: 15, alpha: -8, beta: -12, delta: '1/3' }, [layer(0, 'active', 4.5, 18.5, 32.5, 5)]);
    const run = compute(model);
    const order = ['de', 'en'].map((language) => {
      const step = sections(render(model, run, 'exam', language)).find((s) => s.title === title[language]('1'));
      const a = step ? step.html.indexOf(MARK.surcharge[language]) : -1;
      const b = step ? step.html.indexOf(MARK.angle[language]) : -1;
      return a >= 0 && b > a;
    });
    checks.push(check(order.every(Boolean), 'q, α, β < 0 und bindige Schicht: beide Sätze im Schritt der Schicht 1, Auflast vor Kohäsion'));
  }
  // Rechnung unverändert: e_oben = K_ah · q
  {
    const run = compute(sur({}));
    const part = run.ep.active.parts[0];
    checks.push(check(part.alpha === 8 && part.beta === 12 && Math.abs(part.eTop - part.K * 15) < 1e-12, `Auflast bei α, β > 0: weiterhin e_oben = K_ah1 · q = ${fixed(part.eTop, 3)} kN/m²`));
  }

  // ---------- GWS unter der Wand, aber noch in einer Schicht, die tiefer reicht: kein Teilungssatz (er nannte die Sohle
  // als Tiefe des GWS), Schicht 2 heisst 2; liegt er in der Wand, nennt der Satz seine Tiefe
  for (const [gws, mode, want] of [[6.4, 'earth', null], [6.4, 'atRest', null], [4.2, 'earth', '4.20'], [4.2, 'atRest', '4.20']]) {
    const model = make({ mode, H: 5.5, q: 10, gws, delta: '2/3' }, [layer(0, 'active', 3, 20, 30), layer(1, 'active', 4, 21, 34), layer(2, 'active', 2, 19, 26)]);
    const run = compute(model);
    const html = SOLUTION_MODES.map((level) => plainText(render(model, run, level, 'de')));
    const found = html.map((text) => (text.match(/zGWS = ([-−\d.]+) m\) teilt Schicht/) || [])[1] || null);
    checks.push(check(run.ep.ok && found.every((v) => v === want) && html.every((text) => text.includes('Schicht 2.1') === (want !== null)),
      `GWS ${gws} m, Sohle 5.5 m (${mode}): ${want ? `Teilungssatz mit ${want} m` : 'kein Teilungssatz, keine Schicht 2.1'} (${found.join(', ')})`));
  }

  // ---------- Nachvollziehbar mit Blatt und Taschenrechner (Rechenprüfung 26-12, Nachrechner): Herkunft jeder Zahl
  {
    const texts = (model, level = 'exam') => ['de', 'en'].map((language) => plainText(render(model, compute(model), level, language)));
    const has = (model, de, en, what, level) => {
      const [a, b] = texts(model, level);
      checks.push(check(a.includes(de) && b.includes(en), `${what}: ${a.includes(de) ? '' : 'de fehlt '}${b.includes(en) ? '' : 'en fehlt'}`));
    };
    const not = (model, de, what) => checks.push(check(!texts(model)[0].includes(de), what));
    const soil = () => [layer(0, 'active', 3, 19, 31), layer(1, 'active', 9, 21, 28)];
    const pit = make({ H: 5, T: 2.4, q: 10, gws: 3.7, delta: '2/3', passiveFromActive: true }, soil());
    // h als Differenz, wo die Schicht tiefer reicht als die Rechnung; woher z = 7.40 m kommt
    has(pit, 'h = 7.40 − 3.70 = 3.70 m, γ = 21 kN/m³, γw = 10 kN/m³', 'h = 7.40 − 3.70 = 3.70 m, γ = 21 kN/m³, γw = 10 kN/m³', 'h als Differenz, γ_w bei γ′');
    has(pit, 'Gerechnet wird bis zum Wandfuss: z = H + T = 5.00 + 2.40 = 7.40 m.', 'The calculation ends at the wall toe: z = H + T = 5.00 + 2.40 = 7.40 m.', 'Unterkante der Rechnung mit Einbindung');
    has(make({ H: 5, q: 10 }, soil()), 'Gerechnet wird bis zur Sohle: z = H = 5.00 m. h = 5.00 − 3.00 = 2.00 m', 'The calculation ends at excavation level: z = H = 5.00 m. h = 5.00 − 3.00 = 2.00 m', 'Unterkante der Rechnung ohne Einbindung');
    has(make({ mode: 'atRest', H: 5, T: 2, q: 10 }, soil()), 'Gerechnet wird bis zur Sohle: z = H = 5.00 m.', 'z = H = 5.00 m.', 'Ruhedruck: bis zur Sohle, auch mit T in der Eingabe');
    not(make({ H: 5, q: 10 }, [layer(0, 'active', 5, 19, 31)]), 'Gerechnet wird bis', 'Schicht genau bis zur Sohle: kein Satz zur Unterkante');
    has(pit, 'Wichte des Bodens unter Auftrieb, γ′', 'buoyant unit weight γ′', 'γ′ in Worten');
    checks.push(check(texts(pit)[0].split('unter Auftrieb, γ′').length === 2, 'γ′ in Worten: einmal'));
    has(pit, 'δp/φ = −1/3 (fester Wert der App, unabhängig von δ hinter der Wand)', 'δp/φ = −1/3 (fixed value of the app, independent of δ behind the wall)', 'Herkunft von δ_p');
    has(make({ H: 5, T: 2.4, q: 10, gws: 6, passiveFromActive: true }, soil()), '(wie unten in Schicht 2.1 vor der Wand)', '(as at the bottom of layer 2.1 in front of the wall)', 'Verweis vor der Wand');
    // Wasser beidseits gleich hoch: ein Satz statt eines fehlenden Schritts; nie zusammen mit dem Wasserdruck
    has(make({ H: 5, T: 2.4, q: 10, gws: 6, passiveFromActive: true }, soil()), 'Das Wasser drückt von beiden Seiten gleich stark auf die Wand und hebt sich auf, W = 0.', 'The water presses equally on both sides of the wall and cancels out, W = 0.', 'Wasserspiegel unter der Sohle');
    not(pit, 'hebt sich auf', 'Wasserspiegel über der Sohle: kein Satz „hebt sich auf“');
    not(make({ H: 5, T: 2.4, q: 10, gws: null, passiveFromActive: true }, soil()), 'hebt sich auf', 'ohne Wasser: kein Satz „hebt sich auf“');
    // Zerlegung der Kraft: Winkel mit drei Stellen, θ in Worten, Wandneigung genannt
    const tilt = make({ H: 5, q: 10, delta: '2/3', alpha: -6 }, soil());
    const codes = allCodes(render(tilt, compute(tilt), 'exam', 'de'));
    checks.push(check(codes.some((t) => t.includes('31^{\\circ} = 20.667^{\\circ}')) && codes.some((t) => t.includes('\\tan(20.667^{\\circ} - \\left(-6^{\\circ}\\right))')), 'Zerlegung: δ mit drei Stellen'));
    has(tilt, 'Wandreibung und Wandneigung neigen die Erddruckkraft, zusammen um δ − α.', 'Wall friction and wall inclination incline the earth pressure force, together by δ − α.', 'geneigte Wand: beide Ursachen genannt');
    has(tilt, 'θ ist die Neigung der Resultierenden gegen die Waagrechte.', 'θ is the inclination of the resultant to the horizontal.', 'θ in Worten');
    // Mindesterddruck massgebend: Neigung mit δ_min = δ/φ · 40° (Entscheid 26.12.2026)
    const minimum = make({ H: 5, q: 0, delta: '2/3', minPressure: true }, [layer(0, 'active', 5, 20, 26, 22)]);
    for (const level of SOLUTION_MODES) {
      const run = compute(minimum);
      const lines = allCodes(render(minimum, run, level, 'de'));
      checks.push(check(lines.some((t) => t.includes('\\delta_{\\min} = \\dfrac{2}{3} \\cdot 40^{\\circ}') || /\\delta_\{\\min\} = \\dfrac\{2\}\{3\} \\cdot (\\varphi_\{\\min\} = \\dfrac\{2\}\{3\} \\cdot )?40/.test(t)) && hasResult(render(minimum, run, level, 'de'), 'E_{\\text{av}}', fixed(run.ep.active.E * Math.tan((80 / 3) * (Math.PI / 180)), 2), 'f'),
        `Nur Mindesterddruck (${level}): E_av mit δ_min = 26.67°, vorgerechnet`));
    }
    not(tilt, 'δmin', 'ohne Mindesterddruck: kein δ_min');
    // δ = α: θ_Boden = 0, die Zeile θ_ges fehlt; der Satz zum Wasser nennt ihn dann nicht
    not(make({ H: 5, q: 10, gws: 3, delta: '1/3', alpha: 10 }, [layer(0, 'active', 5, 20, 30)]), 'und θges', 'δ = α mit Wasser: θ_ges nicht genannt');
    // keine Bodenkraft (grosses c): Die Zeile θ_ges steht da, der Satz nennt θ_ges
    has(make({ H: 5, q: 0, gws: 2, delta: '2/3', alpha: -10 }, [layer(0, 'active', 5, 20, 30, 40)]), 'θges die der Resultierenden Ea,ges', 'θtot that of the resultant Ea,tot', 'nur Wasserdruck, geneigte Wand: θ_ges genannt');
    // Wasser an der geneigten Wand: senkrechter Anteil W_v = W · tan(−α), W = 10 · 2² / 2 = 20 kN/m (Entscheid 26.12.2026)
    const wet = (alpha) => make({ H: 5, q: 10, gws: 3, delta: '2/3', alpha }, soil());
    for (const alpha of [-6, 9]) {
      for (const level of SOLUTION_MODES) {
        const run = compute(wet(alpha));
        const p = run.ep.polygon.active;
        const html = render(wet(alpha), run, level, 'de');
        const lines = allCodes(html);
        const Wv = 20 * Math.tan((-alpha * Math.PI) / 180);
        checks.push(check(lines.some((t) => t.startsWith(`W_{v} = W \\cdot \\tan(-\\alpha) = 20.00 \\cdot \\tan(`) && t.includes(`${fixed(Wv, 3)}\\,\\text{kN/m}`))
          && allRes(html).some((t) => t.startsWith('E_{\\text{av,ges}} = E_{\\text{av}} + W_{v} = ')) && hasResult(html, 'E_{\\text{av,ges}}', fixed(p.Ev, 2), 'f') && hasResult(html, 'E_{\\text{a,ges}}', fixed(p.E, 2), 'f'),
        `Wasser an der geneigten Wand, α = ${alpha}° (${level}): W_v = ${fixed(Wv, 3)}, E_av,ges = ${fixed(p.Ev, 2)}, E_a,ges = ${fixed(p.E, 2)} kN/m vorgerechnet`));
      }
    }
    has(wet(-6), 'Es drückt rechtwinklig auf die geneigte Wandfläche', 'it presses perpendicular to the inclined wall face', 'Wasser an der geneigten Wand: warum es einen senkrechten Anteil gibt');
    not(wet(0), 'geneigte Wandfläche', 'Wasser an der senkrechten Wand: kein senkrechter Anteil');
    has(wet(0), 'Der Wasserdruck wirkt waagrecht und wird nicht zerlegt', 'The water pressure acts horizontally and is not resolved', 'Wasser an der senkrechten Wand: bisheriger Satz');
    has(tilt, 'der Erddruck e, seine Kraft und ihre Tiefe z ab OK Gelände', 'its force and the depth z of the force below ground level', 'Tiefe der Kraft in Worten');
    has(wet(0), 'Vor der Wand steht das Wasser höchstens bis zur Sohle; über der Sohle drückt es also nicht dagegen.', 'so it does not press back above it.', 'Wasser ohne Einbindung: warum vorn nichts abgezogen wird');
    has(wet(0), 'ist die Neigung des Bodenanteils gegen die Waagrechte', 'is the inclination of the soil part to the horizontal', 'θ mit Wasser in Worten');
    const smooth = (delta) => make({ H: 4, T: 2, q: 5, delta, passiveFromActive: true }, soil());
    has(smooth('0'), 'Vor der Wand rechnet die App auch bei δ = 0 mit der Wandreibung δp = −φ/3', 'uses the wall friction δp = −φ/3 even with δ = 0', 'glatte Wand: Wandreibung vor der Wand benannt');
    not(smooth('2/3'), 'auch bei δ = 0', 'Wandreibung hinten: bisheriger Satz');
    // „≈“ erklärt die App über dem Lösungsweg (app.js approxLine): hier kein zweiter Satz
    checks.push(check(!/sol-round-note/.test(render(pit, compute(pit), 'exam', 'de')), 'kein zweiter Satz zu „≈“'));
    // Eingaben mit mehr Stellen als gezeigt: h und H + T mit „≈“, wenn die gezeigten Zahlen nicht aufgehen
    has(make({ H: 4.4396, T: 1.7298, q: 5, gws: 4.8961, passiveFromActive: true }, soil()), 'z = H + T = 4.440 + 1.730 ≈ 6.169 m', 'z = H + T = 4.440 + 1.730 ≈ 6.169 m', 'H + T mit vier Dezimalen');
    // φ = 40°: δ_min = δ, kein Satz
    not(make({ H: 5, q: 0, delta: '2/3', minPressure: true }, [layer(0, 'active', 5, 20, 40, 30)]), 'verschiedene Wandreibungswinkel', 'Mindesterddruck bei φ = 40°: δ_min = δ, keine Zerlegung je Teil');
    // Kontrollfall der Hüllkurve: H 6, γ 20, φ 25, c 10 – jede Zahl der Teilung steht da, in allen drei Stufen
    const envelope = make({ H: 6, q: 0, delta: '2/3', minPressure: true }, [layer(0, 'active', 6, 20, 25, 10)]);
    const env = compute(envelope);
    for (const level of SOLUTION_MODES) {
      const html = render(envelope, env, level, 'de');
      const lines = allCodes(html);
      const wanted = ['= \\dfrac{11.764}{0.346 - 0.179} \\approx 70.445', '= 0.00 + \\dfrac{70.445 - 0.00}{20} = 3.522'];
      checks.push(check(wanted.every((x) => lines.some((t) => t.includes(x))) && hasResult(html, 'E_{\\text{ah1.1}}', '22.21', 'f') && hasResult(html, 'E_{\\text{ah1.2}}', '52.49', 'f') && hasResult(html, 'E_{\\text{ah}}', '74.69', 'f') && !relationErrors(html).errors.length,
        `Teilung der Schicht (${level}): σ_v,gleich = 70.445 kN/m², z_gleich = 3.522 m, E_ah = 22.21 + 52.49 = 74.69 kN/m`));
      const split = make({ H: 6, q: 0, delta: '2/3', minPressure: true }, [layer(0, 'active', 3, 20, 25, 10), layer(1, 'active', 3, 20, 25, 10)]);
      checks.push(check(hasResult(render(split, compute(split), level, 'de'), 'E_{\\text{ah}}', '74.69', 'f'), `Derselbe Boden in zwei Schichten (${level}): ebenfalls 74.69 kN/m`));
    }
    has(envelope, 'Diese Tiefe liegt in der Schicht, darum ist sie hier geteilt. Darüber zählt der Mindesterddruck (Schicht 1.1), darunter der Erddruck mit Kohäsion (Schicht 1.2).', 'This depth lies within the layer, so it is divided here. Above it the minimum earth pressure counts (layer 1.1), below it the earth pressure with cohesion (layer 1.2).', 'Teilung der Schicht in Worten');
    // Gegenprüfung 26.12.2026: δ_min auch in der Übersicht, sonst käme mit δ der Schicht ein anderer Beiwert heraus
    checks.push(check(/δ<sub>min<\/sub> = δ\/φ · 40° = 26\.67°/.test(render(envelope, env, 'overview', 'de')) && !/δ<sub>min/.test(render({ ...envelope, delta: '0' }, compute({ ...envelope, delta: '0' }), 'overview', 'de')), 'Übersicht: Mindesterddruck mit φ_min und δ_min = 26.67°, ohne Wandreibung ohne δ_min'));
    // drei Teile: Wasser und Wechsel des massgebenden Drucks teilen dieselbe Schicht
    has(make({ H: 6, q: 10, gws: 2, delta: '2/3', minPressure: true }, [layer(0, 'active', 6, 20, 25, 10)]), 'Zwischen 1.2 und 1.3 wechselt der massgebende Druck vom Mindesterddruck zum Erddruck mit Kohäsion (Teilung gerechnet bei Schicht 1.2).',
      'Between 1.2 and 1.3 the governing pressure changes from the minimum earth pressure to the earth pressure with cohesion (division calculated at layer 1.2).', 'GWS und Wechsel in einer Schicht: beide Teilungen begründet');
    // Der Teil über dem Wasser zeigt mit Zahlen, dass auch unten noch der Mindesterddruck zählt (Lesertest 26.12.2026)
    {
      const m = make({ H: 6, q: 10, gws: 2, delta: '2/3', minPressure: true }, [layer(0, 'active', 6, 20, 25, 10)]);
      const p = compute(m).ep.active.parts[0];
      const net = p.K * (p.sv + p.gammaEff * p.h) - p.sigmaC;
      for (const [lang, words] of [['de', ['Auch unten in diesem Teil ist der Erddruck mit Kohäsion also noch kleiner', 'der Mindesterddruck e, seine Kraft']], ['en', ['So even at the bottom of this part the earth pressure with cohesion is still smaller', 'the minimum earth pressure e with']]]) {
        const html = render(m, compute(m), 'exam', lang);
        const hit = allCodes(html).map((t) => /^K_\{\\text\{ah1\}\} \\cdot \\sigma_\{\\text\{v,\w+\}\} - e_\{\\text\{c\}\} = ([\d.]+) \\cdot ([\d.]+) - ([\d.]+) \S+ ([\d.]+) < .* = ([\d.]+)/.exec(t)).find(Boolean);
        checks.push(check(net < p.min.bottom && hit && Math.abs(hit[1] * hit[2] - hit[3] - net) < 0.01 && Math.abs(hit[4] - net) < 0.006 && Math.abs(hit[5] - p.min.bottom) < 0.006 && words.every((w) => html.includes(w)) && allCodes(html).filter((t) => t.startsWith('e_{\\text{ah1.1,min,') && t.includes(`= ${hit[5]}`)).length > 0,
          `Teil über dem Wasser (${lang}): ${hit ? `${hit[4]} < ${hit[5]}` : 'kein Vergleich'} kN/m², der Mindesterddruck zählt`));
      }
    }
    // GWS auf der Schichtgrenze: Er teilt keine Schicht, seine Tiefe steht trotzdem beim ersten Teil unter Wasser
    has(make({ H: 6, q: 0, gws: 3, delta: '2/3', minPressure: true }, [layer(0, 'active', 3, 19, 30, 0), layer(1, 'active', 3, 20, 28, 0)]), 'Unter dem Grundwasserspiegel (zGWS = 3.00 m) zählt', 'Below the groundwater level (zGWL = 3.00 m) the buoyant', 'GWS auf der Schichtgrenze: Tiefe beim ersten Teil unter Wasser');
    // Stützmauer, Gelände fällt hinter der Wand: Die Ebene endet unter OK Gelände an der Wand, nicht „−0.450 m über OK Gelände“
    for (const [beta, de, en] of [[-8, 'm unter OK Gelände an der Wand; Schicht 1 beginnt auf dieser Ebene deshalb bei z = 0.450 m', 'layer 1 therefore starts at z = 0.450 m'], [8, 'm über OK Gelände an der Wand; Schicht 1 beginnt deshalb bei z = −0.450 m', 'layer 1 therefore starts at z = −0.450 m']]) {
      const sloped = clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model);
      sloped.beta = beta;
      const [a, b] = texts(sloped);
      checks.push(check(a.includes(de) && b.includes(en) && !/−0\.\d+ m über OK Gelände/.test(a), `Stützmauer β = ${beta}°: Lage der Ebene in Worten (${(/Sie reicht bis zum Gelände[^.]*\.[^;]*;[^.]*\.\d+ m/.exec(a) || ['fehlt'])[0]})`));
    }
  }

  // ---------- Mitgelieferte Beispiele (Erddruck, Ruhedruck, Stützmauer)
  const shown = { cohesion: [], surcharge: [] };
  for (const ex of EXAMPLES.filter((e) => ['earth', 'atRest', 'wall'].includes(e.model.mode))) {
    const model = clone(ex.model);
    const run = compute(model);
    for (const language of ['de', 'en']) {
      const html = render(model, run, 'exam', language);
      for (const which of ['cohesion', 'surcharge']) {
        if (hits(html, which, language).length && !shown[which].includes(ex.id)) shown[which].push(ex.id);
      }
    }
  }
  checks.push(check(JSON.stringify(shown.cohesion) === JSON.stringify(['start', 'kohaesion-gws', 'kohaesion-mindesterddruck']), `Beispiele mit Satz Kohäsion mit Wandreibung: ${shown.cohesion.join(', ') || 'keines'}`));
  checks.push(check(JSON.stringify(shown.surcharge) === JSON.stringify(['wandneigung-gelaende']), `Beispiele mit Satz Auflast bei α, β > 0: ${shown.surcharge.join(', ') || 'keines'}`));
  setLanguage('de', { store: false });
  return { title: 'Lösungsweg Erddruck: Hinweissätze Prüfrunde 26-12 (Kohäsion, Auflast bei geneigter Wand, GWS unter der Wand)', checks };
}

// ---------- Stützmauer: Krafteck E_a, E_ah, E_av (Wunsch des Nutzers 28.12.2026). Eigene Zahlen, von Hand nachgerechnet

function wallForceGroup() {
  const checks = [];
  // H 4 m, D 4 m, eine Schicht γ 20, φ 30°, ohne Kohäsion und Auflast; Fundament 60 + 40 + 180 cm, 50 cm hoch
  const make = (patch = {}, wallPatch = {}, layers = null) => {
    const base = emptyModel();
    return sanitizeModel({ ...base, mode: 'wall', H: 4, q: 0, gws: null, alpha: 0, beta: 0, delta: '2/3', ...patch, layers: layers || [layer(0, 'active', 8, 20, 30)],
      wall: { ...base.wall, hW: 350, hFL: 50, hFM: 50, hFR: 50, bL: 60, bW: 40, bWtop: 40, bR: 180, axis: 'toeL', pressureOn: 'heel', crown: 0, crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0, ...wallPatch } });
  };
  const stepsOf = (model, mode = 'exam', language = 'de', decimals = 2) => sections(render(model, compute(model), mode, language, decimals));
  const isForce = (s) => /^(Kräfteparallelogramm Erddruck|Force parallelogram, active)/.test(s.title);
  const forceText = (model, mode, language) => { const s = stepsOf(model, mode, language).find(isForce); return s ? plainText(stripWhy(s.html)) : ''; };

  // Zahlen: K_ah für φ 30°, δ 20° von Hand (auf drei Stellen gerundet wie in der App), E_ah = ½·γ·K·D², E_av = E_ah·tan 20°, E_a = E_ah / cos 20°
  const d20 = 20 * DEG;
  const K = Math.round((1000 * Math.cos(30 * DEG) ** 2) / (Math.cos(d20) * (1 + Math.sqrt((Math.sin(50 * DEG) * Math.sin(30 * DEG)) / Math.cos(d20))) ** 2) * Math.cos(d20)) / 1000;
  const Eh = 0.5 * 20 * K * 16;
  const plain = make();
  const p = compute(plain).ep.polygon.active;
  checks.push(check(Math.abs(p.Eh - Eh) < 1e-6 && Math.abs(p.Ev - Eh * Math.tan(d20)) < 1e-6 && Math.abs(p.E - Eh / Math.cos(d20)) < 1e-6,
    `von Hand: E_ah = ${Eh.toFixed(2)}, E_av = ${(Eh * Math.tan(d20)).toFixed(2)}, E_a = ${(Eh / Math.cos(d20)).toFixed(2)} kN/m (App ${p.Eh.toFixed(2)}, ${p.Ev.toFixed(2)}, ${p.E.toFixed(2)})`));
  for (const mode of SOLUTION_MODES) {
    for (const language of ['de', 'en']) {
      const html = render(plain, compute(plain), mode, language);
      const list = sections(html).filter(isForce);
      checks.push(check(list.length === 1 && hasResult(html, 'E_{\\text{av}}', fixed(p.Ev, 2), 'f') && hasResult(html, 'E_{\\text{a}}', fixed(p.E, 2), 'f') && !outlineProblems(html).length,
        `Krafteck einmal, mit E_av und E_a, Nummern ohne Lücke (${mode}, ${language})`));
    }
  }

  // Platz: nach „Erddruck gesamt“, mit Grundwasser nach „Wasserdruck“, vor dem Erdwiderstand bzw. den Gewichten
  const before = (model) => { const list = stepsOf(model).map((s) => s.title); const i = list.findIndex((t) => t.startsWith('Kräfteparallelogramm')); return i < 0 ? ['–', '–'] : [list[i - 1], list[i + 1]]; };
  const [a1, a2] = before(make({}, {}, [layer(0, 'active', 2, 19, 28), layer(1, 'active', 6, 20, 33)]));
  checks.push(check(a1.startsWith('Erddruck gesamt') && a2.startsWith('Fundament'), `Platz: „${a1}“ → Krafteck → „${a2}“`));
  const [w1, w2] = before(make({ gws: 2.5 }));
  checks.push(check(w1.startsWith('Wasserdruck') && w2.startsWith('Fundament'), `Platz mit Grundwasser: „${w1}“ → Krafteck → „${w2}“`));
  const wetHtml = render(make({ gws: 2.5 }), compute(make({ gws: 2.5 })), 'exam', 'de');
  checks.push(check(partKeys(wetHtml) === 'wall,earth,water,loads,moments,proofs', `mit Grundwasser: Abschnitte ${partKeys(wetHtml)}`));
  checks.push(check(!stepsOf(make({ delta: '0' })).some(isForce), 'δ = 0 an der lotrechten Ebene: nichts zu zerlegen, kein Schritt'));

  // Moment der senkrechten Anteile um die Kippachse, von Hand: Erddruck auf den Wandrücken (α = −10°), Achse Wandrückseite.
  // Über OK Fundament (z ≤ 3.5 m) am geneigten Rücken, darunter am Fersenende x = 2.80 m
  const heavy = [layer(0, 'active', 8, 20, 35)];
  const onBack = make({ alpha: -10 }, { pressureOn: 'back', axis: 'wallR' });
  const run = compute(onBack);
  const pb = run.ep.polygon.active;
  const VOf = (from, to) => (pb.Ev * (to ** 2 - from ** 2)) / 16; // Dreieck über D = 4 m
  const hand = VOf(0, 3.5) * ((3.5 / 3) * Math.tan(-10 * DEG)) + VOf(3.5, 4) * 1.8;
  const aboutAxis = (wall) => wall.vertical.M - wall.vertical.V * wall.axis.x; // wall.vertical.M zählt um x = 0
  const M = aboutAxis(run.extra.wall);
  checks.push(check(hand > 0 && Math.abs(M - hand) < 1e-6 * hand, `Moment von E_av um die Wandrückseite: ${hand.toFixed(3)} kNm/m haltend (App ${M.toFixed(3)})`));
  // dasselbe in 4000 Streifen für Kohäsion, Schichten, Mindesterddruck, Wasser und Erdwiderstand
  const strips = (model) => {
    const { ep, extra } = compute(model);
    const w = extra.wall;
    const g = w.geometry;
    const heel = Boolean(w.pressurePlane && w.pressurePlane.heel);
    const xOf = (z) => (heel || z > g.D - g.hFM ? g.x.heelR : g.x.wallR + (g.D - g.hFM - z) * Math.tan(model.alpha * DEG));
    let sum = 0;
    const add = (top, h, press, tilt) => { for (let k = 0; k < 4000; k += 1) { const s = (k + 0.5) / 4000; sum += (press(s) * h * Math.tan(tilt)) / 4000 * (xOf(top + s * h) - w.axis.x); } };
    const phiOf = (part) => (part.governs === 'min' ? 40 : part.phi);
    for (const part of ep.active.parts) {
      if (!(part.h > 0)) continue;
      const [eo, eu, sc] = part.governs === 'min' ? [part.min.top, part.min.bottom, 0] : [part.eTop, part.eBottom, (part.Ec || 0) / part.h];
      add(part.top, part.h, (s) => Math.max(0, eo + (eu - eo) * s - sc), ((2 / 3) * phiOf(part) - (heel ? 0 : model.alpha)) * DEG);
    }
    for (const part of (ep.water && ep.water.parts) || []) add(part.top, part.bottom - part.top, (s) => part.eTop + (part.eBottom - part.eTop) * s, -(heel ? 0 : model.alpha) * DEG);
    return [aboutAxis(w), sum];
  };
  const mixed = [layer(0, 'active', 1.8, 18, 24, 6), layer(1, 'active', 6.2, 20, 36)];
  for (const [name, model] of [
    ['Kohäsion und zwei Schichten, Wandrücken', make({ alpha: -8, q: 12, minPressure: false }, { pressureOn: 'back', axis: 'wallR' }, mixed)],
    ['Mindesterddruck im oberen Teil der Schicht', make({ alpha: -8, q: 0 }, { pressureOn: 'back', axis: 'toeL' }, [layer(0, 'active', 8, 19, 26, 9)])],
    ['Mindesterddruck, Ebene durch das Fersenende', make({ q: 0 }, { axis: 'wallL' }, [layer(0, 'active', 8, 19, 26, 9)])],
    ['Wasser, Wandrücken überhängend', make({ alpha: 9, gws: 0.5 }, { pressureOn: 'back', axis: 'wallR' }, mixed)],
    ['Erdwiderstand vor dem Sporn', make({ alpha: -8, H: 3.2, passiveFromActive: true }, { pressureOn: 'back', axis: 'wallL' }, mixed)],
  ]) {
    const [app, sum] = strips(model);
    checks.push(check(Math.abs(app) > 0.2 && Math.abs(app - sum) < 2e-3 * Math.max(1, Math.abs(sum)), `Moment von E_av in Streifen, ${name}: ${sum.toFixed(3)} (App ${app.toFixed(3)}) kNm/m`));
  }

  // Der Satz am Schluss: Beim Kippen zählt das Moment um die gewählte Kippachse, nicht das Vorzeichen von E_av.
  // Geprüft wird die ganze Aussage ab „E_av“, samt „auf der sicheren Seite“ oder „nicht“, dahinter der Satz zum Sohldruck.
  // Entscheide 28.12.2026: Hebt E_av die Mauer an, zählt er in den Nachweisen; sonst zeigt der Sohldruck ihn als Zusatz
  const de = {
    both: 'Eav drückt nach unten und würde beim Kippen und Gleiten helfen; das Weglassen liegt dort in der Regel auf der sicheren Seite.',
    through: 'Eav drückt nach unten und würde beim Gleiten helfen; das Weglassen liegt dort in der Regel auf der sicheren Seite. Beim Kippen ändert dieser Anteil nichts, er geht durch die gewählte Kippachse.',
    tips: 'Eav drückt nach unten und würde beim Gleiten helfen; das Weglassen liegt dort in der Regel auf der sicheren Seite. Um die gewählte Kippachse dreht dieser Anteil die Mauer aber in Kipprichtung; beim Kippen liegt das Weglassen nicht auf der sicheren Seite.',
    idle: 'Eav hebt die Mauer an. Er zählt in jedem Nachweis, der mit ihm schlechter wird; hier ist das keiner (Schritt „Anhebender Erddruck“).',
    lifts: 'Eav hebt die Mauer an und ist damit ungünstig. Er zählt darum in jedem Nachweis, der mit ihm schlechter wird (Schritt „Anhebender Erddruck“).',
    mixed: 'ist weggelassen: Die Anteile von Boden und Wasser wirken hier gegeneinander. Ob das Weglassen beim Kippen und Gleiten auf der sicheren Seite liegt, sagt die App nicht.',
  };
  const en = {
    both: 'Eav acts downwards and would help against overturning and sliding; leaving it out is generally on the safe side there.',
    through: 'Eav acts downwards and would help against sliding; leaving it out is generally on the safe side there. This component does not change overturning, as it passes through the chosen overturning axis.',
    tips: 'Eav acts downwards and would help against sliding; leaving it out is generally on the safe side there. About the chosen overturning axis, however, this component acts in the overturning direction; for overturning, leaving it out is not on the safe side.',
    idle: 'Eav lifts the wall. It counts in every check that becomes worse with it; here there is none (step “Uplifting earth pressure”).',
    lifts: 'Eav lifts the wall and is therefore unfavourable. That is why it counts in every check that becomes worse with it (step “Uplifting earth pressure”).',
    mixed: 'is left out: the shares of soil and water act against each other here. The app does not say whether leaving it out is on the safe side for overturning and sliding.',
  };
  const phis = [layer(0, 'active', 2, 19, 28), layer(1, 'active', 6, 20, 33)];
  const cases = [
    ['Achse Spornspitze', make(), 'both'],
    ['zwei Schichten, Achse Spornspitze', make({}, {}, phis), 'both'],
    ['Achse Ferse: E_av geht durch die Achse', make({}, { axis: 'heelR' }), 'through'],
    // eine oder zwei Schichten aus demselben Boden: derselbe Satz; das Fersenende hält mehr, als der Rücken kippt
    ['Wandrücken α = −10°, Achse Wandrückseite', onBack, 'both'],
    ['Wandrücken α = −10°, Achse Wandrückseite, Boden in zwei Schichten', make({ alpha: -10 }, { pressureOn: 'back', axis: 'wallR' }, [layer(0, 'active', 3.5, 20, 30), layer(1, 'active', 4.5, 20, 30)]), 'both'],
    ['ohne Ferse, α = −10°, Achse Wandrückseite', make({ alpha: -10 }, { pressureOn: 'back', axis: 'wallR', bR: 0 }), 'tips'],
    ['ohne Ferse, α = −10°, zwei Schichten', make({ alpha: -10 }, { pressureOn: 'back', axis: 'wallR', bR: 0 }, phis), 'tips'],
    ['überhängend, δ = 0', make({ alpha: 12, delta: '0' }, { pressureOn: 'back' }), 'lifts'],
    ['überhängend, δ = 0, zwei Schichten', make({ alpha: 12, delta: '0' }, { pressureOn: 'back' }, phis), 'lifts'],
    ['überhängend, Achse Ferse', make({ alpha: 12, delta: '0' }, { pressureOn: 'back', axis: 'heelR' }), 'lifts'],
    ['Boden nach unten, Wasser nach oben', make({ alpha: 10, gws: 2 }, { pressureOn: 'back', soleAngle: 5 }, heavy), 'mixed'],
    ['Boden nach unten, Wasser stärker nach oben', make({ alpha: 20, gws: 1 }, { pressureOn: 'back' }, heavy), 'lifts'],
    ['Wasser hebt wenig, kein Nachweis wird schlechter', make({ H: 2.5, q: 25, alpha: 4, delta: '1/3', gws: 0.5 }, { pressureOn: 'back', axis: 'wallL', hW: 250, hFL: 50, hFM: 50, hFR: 50, bL: 140, bW: 200, bWtop: 40, bR: 0, slidingCohesion: true }, [layer(0, 'active', 12, 18, 23, 5)]), 'idle'],
    ['Boden und Wasser nach unten', make({ alpha: -8, gws: 2 }, { pressureOn: 'back' }, heavy), 'both'],
  ];
  for (const [name, model, key] of cases) {
    const [textDe, textEn] = [forceText(model, 'exam', 'de').replace(/Eav,ges/g, 'Eav'), forceText(model, 'exam', 'en').replace(/Eav,tot/g, 'Eav')];
    checks.push(check(textDe.includes(de[key]) && textEn.includes(en[key]), `Satz zu E_av, ${name}: „${de[key].slice(0, 90)} …“`));
    // Sohldruck: grösser mit E_av oder nicht, passend zur Rechnung; anhebend steht dazu der eigene Schritt
    const eav = compute(model).extra.wall.soilPressureEav;
    const up = key === 'lifts' || key === 'idle';
    const [baseDe, baseEn] = up ? ['', ''] : eav.larger
      ? [' Der Druck auf den Boden wird mit Eav grösser: Der Schritt „Sohldruck“ zeigt diesen Wert als Zusatz.', ' The pressure on the soil becomes larger with Eav: the step “Base pressure” gives this value in addition.']
      : [' Der grösste Sohldruck wird mit Eav nicht grösser.', ' The largest base pressure does not become larger with Eav.'];
    checks.push(check(textDe.includes(de[key] + baseDe) && textEn.includes(en[key] + baseEn), `Satz zu E_av, ${name}: Sohldruck ${up ? 'im eigenen Schritt' : eav.larger ? 'grösser' : 'nicht grösser'}`));
    const own = [stepsOf(model, 'exam', 'de').some((s) => s.title.startsWith('Anhebender Erddruck')), stepsOf(model, 'exam', 'en').some((s) => s.title.startsWith('Uplifting earth pressure'))];
    checks.push(check(own.every((x) => x === up), `Satz zu E_av, ${name}: Schritt „Anhebender Erddruck“ ${up ? 'steht da' : 'fehlt'}`));
  }
  const wetText = [forceText(make({ gws: 2.5 }), 'exam', 'de'), forceText(make({ gws: 2.5 }), 'exam', 'en')];
  checks.push(check(wetText[0].includes('Vom Erddruck und Wasserdruck hinter der Mauer gehen nur die waagrechten Kräfte (Eah und W) in die Nachweise ein.') && wetText[1].includes('Of the earth and water pressure behind the wall, only the horizontal forces (Eah and W) enter the checks.'),
    'mit Grundwasser: hinter der Mauer zählen E_ah und W (der Druck auf die Sohle zählt eigens)'));
  const subs = [stepsOf(plain).find(isForce).hint, stepsOf(make({}, {}, phis)).find(isForce).hint, stepsOf(plain, 'exam', 'en').find(isForce).hint];
  checks.push(check(subs[0].includes('Eav zur Information, nicht in den Nachweisen') && subs[1] === subs[0] && subs[2].includes('Eav for information, not used in the checks'), `Untertitel: „${subs[0]}“`));
  checks.push(check(!forceText(plain, 'exam', 'de').includes('drückt die Wand nach unten'), 'Mauer: Richtung von E_av steht nur im Satz am Schluss'));
  checks.push(check(!/Nachweise ein/.test(plainText(render(sanitizeModel({ ...make(), mode: 'earth' }), compute(sanitizeModel({ ...make(), mode: 'earth' })), 'explain', 'de'))), 'Abteilung Erddruck: kein Satz zu den Nachweisen der Mauer'));

  // Wasser an der geneigten Rückseite: „Sohle“ ist bei der Mauer die Fundamentsohle, darum „Gelände vor der Mauer“
  const back = (patch, wallPatch) => forceText(make({ alpha: 10, ...patch }, { pressureOn: 'back', ...wallPatch }, heavy), 'exam', 'de');
  const deep = back({ H: 3.5, gws: 2 });
  checks.push(check(deep.includes('Auch unter dem Gelände vor der Mauer zählt nur der Überdruck von hinten') && !deep.includes('unter der Sohle'), 'Wasser unter dem Gelände vor der Mauer: nur der Überdruck'));
  const deepEn = forceText(make({ alpha: 10, H: 3.5, gws: 2 }, { pressureOn: 'back' }, heavy), 'exam', 'en');
  checks.push(check(deepEn.includes('Below the ground in front of the wall, too, only the excess pressure from behind counts') && !deepEn.includes('excavation level'), 'dasselbe auf Englisch: Gelände vor der Mauer'));
  const pit = sanitizeModel({ ...emptyModel(), mode: 'earth', H: 3.5, T: 1, q: 0, gws: 2, alpha: 10, beta: 0, delta: '2/3', passiveFromActive: true, layers: heavy });
  checks.push(check(plainText(render(pit, compute(pit), 'exam', 'de')).includes('Auch unter der Sohle zählt nur der Überdruck von hinten, mit der Neigung α der Rückseite.'), 'Abteilung Erddruck: dort bleibt es die Baugrubensohle'));
  const passiveText = plainText(render(make({ H: 3.2, passiveFromActive: true }), compute(make({ H: 3.2, passiveFromActive: true })), 'exam', 'de'));
  checks.push(check(passiveText.includes('Keine eigenen passiven Schichten: Unter dem Gelände vor der Mauer gilt das Profil der aktiven Seite.'), 'Erdwiderstand aus dem aktiven Profil: Gelände vor der Mauer'));
  const deepSloped = back({ H: 3.5, gws: 2 }, { soleAngle: 5 });
  checks.push(check(deepSloped.includes('unter der Spornspitze der volle Wasserdruck') && !deepSloped.includes('unter der Sohle'), 'geneigte Sohle: unter der Spornspitze der volle Wasserdruck'));
  const flush = back({ gws: 2 }, { soleAngle: 5 });
  checks.push(check(flush.includes('Es drückt rechtwinklig auf die geneigte Wandfläche') && !/Überdruck von hinten|unter der Sohle/.test(flush), 'Gelände auf der Höhe der Fundamentsohle: kein Satz zum Überdruck'));

  // Ebene durch das Fersenende: Boden an Boden, lotrecht auch bei geneigter Wand
  const twoLayers = make({}, {}, [layer(0, 'active', 2, 19, 28), layer(1, 'active', 6, 20, 33)]);
  for (const [name, model] of [['eine Schicht', plain], ['zwei Schichten', twoLayers]]) {
    const s = stepsOf(model, 'explain').find(isForce);
    checks.push(check(s && plainText(s.html).includes('Die Ebene durch das Fersenende ist nur gedacht'), `Warum, ${name}: Ebene durch das Fersenende ist gedacht`));
  }
  checks.push(check(forceText(make({ alpha: 6 }), 'exam', 'de').includes('ist lotrecht, darum gilt hier α = 0°') && !forceText(plain, 'exam', 'de').includes('ist lotrecht'), 'geneigte Wand mit Ferse: α = 0° begründet'));
  checks.push(check(!forceText(onBack, 'exam', 'de').includes('ist lotrecht'), 'Erddruck auf den Wandrücken: dort gilt α der Wand'));

  // Zeichen: Die Kontrollsumme der waagrechten Teile heisst ΣE_h, E_a ist die schräge Resultierende
  const codes = allCodes(render(twoLayers, compute(twoLayers), 'exam', 'de'));
  checks.push(check(codes.some((t) => t.startsWith('\\Sigma E_{\\text{h}} = ')) && !codes.some((t) => t.startsWith('\\Sigma E_{\\text{a}}')), 'Kontrolle im Momente-Schritt: ΣE_h statt ΣE_a'));
  return { title: 'Lösungsweg Stützmauer: Krafteck E_a, E_ah, E_av und der Satz zu den Nachweisen', checks };
}

export function testGroups() {
  return [exampleGroup(), decimalsGroup(), coefficientGroup(), specialGroup(), robustGroup(), sourceGroup(), auditGroup(), acceptanceGroup(), caveatGroup(), wallForceGroup()];
}
