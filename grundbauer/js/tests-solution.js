// Tests für den Lösungsweg Erddruck, Erdwiderstand, Ruhedruck (solution.js). Läuft ohne DOM: tex() liefert dann
// <code>TeX</code>, die Tests lesen die Formeln daraus.
// Geprüft: jedes Beispiel × jede Stufe × Deutsch/Englisch ergibt gültiges HTML ohne NaN/undefined; die gezeigten
// Ergebnisse sind die Zahlen aus computeEarthPressure (E_ah, z, E_ph, E_ph / E_ah, K je Schicht); jede Zeile
// „… = Rechnung (=|≈) Wert“ rechnet mit den gezeigten Zahlen richtig; Gliederung (stepOutline); englische Texte ohne
// deutsche Wörter; Sonderfälle (Druckbeginn t0, GWS, passive Seite aus dem aktiven Profil, Mindesterddruck
// massgebend, leeres Modell). Alle Zahlen sind frei gewählte Bodenkennwerte, keine Werte aus Kursunterlagen.
import { renderSolution, foreignSolution, coulombParts, SOLUTION_MODES, sigDecimals, stepText, compareTexts, roundingNote } from './solution.js';
import { computeEarthPressure, coulombKah, coulombKph, roundK } from './earth-pressure.js';
import { computeSheetPile } from './sheet-pile.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { wallSolution } from './solution-wall.js';
import { sheetSolution } from './solution-sheet.js';
import { EXAMPLES } from './examples.js';
import { emptyModel, defaultModel } from './model.js';
import { setLanguage, lang } from './i18n.js';
import { fixed } from '../shared/format.js';
import { stepOutline, outlineErrors } from '../shared/steps.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const DEG = Math.PI / 180;
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const clone = (m) => JSON.parse(JSON.stringify(m));
const layer = (id, side, h, gamma, phi, c = 0) => ({ id, side, h, gamma, phi, c, ME: null });
const stripWhy = (html) => String(html).replace(/<details class="why">[\s\S]*?<\/details>/g, '');
const plainText = (html) => decode(String(html).replace(/<\/?(sub|sup|b|i)>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

const BAD = /NaN|undefined|\[object|[-−]0\.0+(?![0-9])|Infinity/;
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
  const secs = [...String(html).matchAll(/<section class="sol-step[\s\S]*?<\/section>/g)].map((x) => x[0]);
  return secs.slice(0, secs.length - foreign).join('');
}

// Ergebnisse aus ep im Lösungsweg?
function resultErrors(model, ep, html, d) {
  const errors = [];
  const mainKind = ep.atRest ? 'atRest' : 'active';
  const main = ep[mainKind];
  const sub = { active: 'ah', passive: 'ph', atRest: '0h' };
  const ksub = { active: (nr) => `K_{\\text{ah},${nr}}`, passive: (nr) => `K_{\\text{ph},${nr}}`, atRest: (nr) => `K_{0,${nr}}` };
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
      if (kind === 'active' && Number.isFinite(part.Kmin) && !hasResult(html, `K_{\\text{ah,min},${part.nr}}`, fixed(part.Kmin, 3))) errors.push(`K_min Schicht ${part.nr} fehlt`);
    }
  }
  if (ep.water && ep.water.parts && ep.water.parts.length && !hasResult(html, 'W', fixed(ep.water.E, d), 'f')) errors.push(`W = ${fixed(ep.water.E, d)} fehlt`);
  const poly = ep.polygon || {};
  const R = { active: 'E_{\\text{a}}', atRest: 'E_{0}', passive: 'E_{\\text{p}}' };
  for (const kind of [mainKind, 'passive']) {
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
      checks.push(check(stripWhy(ownExpl) === ownEx, `${ex.id} · ${language}: Erklärt = Prüfung + „Warum?“-Boxen`));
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
  checks.push(check(allCodes(exam).some((t) => t.startsWith('K_{\\text{ah},1} = \\dfrac{\\cos^{2}(25^{\\circ} - 0^{\\circ})}')), 'K_ah,1: Coulomb-Formel mit eingesetzten Winkeln'));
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
  checks.push(check(allRes(flatHtml).some((t) => t.startsWith('K_{\\text{ah},1} = \\tan^{2}\\left(45^{\\circ} - \\dfrac{30^{\\circ}}{2}\\right) = \\tan^{2}(30^{\\circ}) = \\underline{\\underline{0.333}}')), 'δ = α = β = 0: K_ah = tan²(45° − φ/2) = 0.333'));
  checks.push(check(!relationErrors(flatHtml).errors.length, 'tan²-Zeile: „=“/„≈“ stimmt'));

  // geneigte Wand: α mit umgekehrtem Vorzeichen, markiert
  const inclined = emptyModel();
  Object.assign(inclined, { H: 4, q: 10, delta: '1/3', alpha: 10, beta: 5, T: 2, passiveFromActive: true, alphaP: -10, betaP: -10 });
  inclined.layers = [layer(0, 'active', 6, 19, 30)];
  const incRun = compute(inclined);
  const incHtml = render(inclined, incRun, 'exam', 'de');
  checks.push(check(/\\htmlData\{flip=1\}\{\\left\(-10\^\{\\circ\}\\right\)\}/.test(decode(incHtml)), 'α = 10°: in der Formel −10°, gelb markiert (\\htmlData{flip=1})'));
  checks.push(check(/eingesetzt wird α = −\(10°\) = −10°/.test(incHtml), 'α = 10°: Hinweis auf das umgekehrte Vorzeichen'));
  checks.push(check(/eingesetzt wird α<sub>p<\/sub> = −\(−10°\) = 10°/.test(incHtml), 'α_p = −10°: Hinweis auf das umgekehrte Vorzeichen'));
  const incRel = relationErrors(incHtml);
  checks.push(check(!incRel.errors.length && !resultErrors(inclined, incRun.ep, incHtml, 2).length, `geneigte Wand: Ergebnisse und „=“/„≈“ stimmen${incRel.errors.length ? ` (${first(incRel.errors, 2)})` : ''}`));
  const noFlip = render(model, run, 'exam', 'de');
  checks.push(check(!/htmlData/.test(noFlip), 'α = 0: keine Markierung'));

  // Ruhedruck: K0 = 1 − sin φ
  const rest = EXAMPLES.find((e) => e.id === 'ruhedruck');
  const restRun = compute(clone(rest.model));
  const restHtml = render(clone(rest.model), restRun, 'exam', 'de');
  checks.push(check(hasResult(restHtml, 'K_{0,1}', '0.500') && allRes(restHtml).some((t) => t.startsWith('K_{0,1} = 1 - \\sin(30^{\\circ}) = ')), 'Ruhedruck: K_0,1 = 1 − sin(30°) = 0.500'));
  checks.push(check(!/Coulomb|K_\{\\text\{ph\}/.test(decode(restHtml)), 'Ruhedruck: keine Coulomb-Formel, keine passive Seite'));
  checks.push(check(hasResult(restHtml, 'E_{\\text{0v}}', '0.00', 'f'), 'Ruhedruck: δ = 0, E_0v = 0'));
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
    const t0Text = fixed(t0Part.net.t0, 2);
    const ok = codes.some((t) => t.startsWith('t_{0} = ') && t.endsWith(`${t0Text}\\,\\text{m}`))
      && codes.some((t) => t.startsWith('h_{\\text{Druck}} = h - t_{0}'))
      && hasResult(html, 'E_{\\text{ah1}}', fixed(t0Part.E, 2), 'f')
      && allRes(html).some((t) => t.startsWith('z_{\\text{ah1}} = z_{\\text{oben}} + t_{0} + \\dfrac{2}{3}'));
    checks.push(check(Number.isFinite(t0Part.net.t0) && ok, `Druckbeginn (${mode}): t0 = ${t0Text} m, h_Druck, Dreieck und Lage`));
    // Vergleich mit der Formel ½·K·γ·h² − 2·c·h·√K, die die Zugzone mit abzieht
    const starValue = 0.5 * t0Part.K * 19 * 36 - 2 * 12 * 6 * Math.sqrt(t0Part.K);
    const starOk = codes.some((t) => t.startsWith('E_{\\text{ah1}}^{*} = \\dfrac{1}{2} \\cdot K_{\\text{ah},1} \\cdot \\gamma \\cdot h^{2} - 2 \\cdot c \\cdot h \\cdot \\sqrt{K_{\\text{ah},1}}'))
      && /ergäbe E\* = −?[\d.]+ kN\/m/.test(html) && /nur die Druckfläche unter t<sub>0<\/sub>/.test(html) && starValue < t0Part.E;
    checks.push(check(starOk, `Zugzone (${mode}): Zeile mit E* = ½·K·γ·h² − 2·c·h·√K = ${fixed(starValue, 2)} kN/m und Begründung`));
    checks.push(check(!relationErrors(html).errors.length, `Druckbeginn (${mode}): „=“/„≈“ stimmt`));
  }
  const t0Explain = render(t0Model, t0Run, 'explain', 'de');
  checks.push(check(/Bis zur Tiefe t<sub>0<\/sub> hält die Kohäsion/.test(t0Explain), 'Druckbeginn: Erklärung in der „Warum?“-Box'));
  const t0En = render(t0Model, t0Run, 'exam', 'en');
  checks.push(check(allCodes(t0En).some((t) => t.startsWith('h_{\\text{p}} = h - t_{0}')) && !GERMAN.test(plainText(t0En)), 'Druckbeginn englisch: h_p, keine deutschen Wörter'));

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
  checks.push(check(allCodes(gwsHtml).some((t) => t.startsWith('e_{\\text{c}} = 2 \\cdot c \\cdot \\sqrt{K} = 2 \\cdot 8 \\cdot \\sqrt{0.346}')), 'Kohäsion: e_c = 2·c·√K mit c = 8'));
  checks.push(check(allCodes(gwsHtml).some((t) => /^E_\{\\text\{ah2\.1,min\}\} = [\d.]+\\,\\text\{kN\/m\} \\le /.test(t)) && /Der Erddruck mit Kohäsion ist grösser/.test(gwsHtml), 'Mindesterddruck nicht massgebend: „≤“ und Hinweis'));
  const water = gwsRun.ep.water;
  checks.push(check(hasResult(gwsHtml, 'W', fixed(water.E, 2), 'f') && hasResult(gwsHtml, 'z_{w}', fixed(water.z, 2), 'm'), `Wasserdruck: W = ${fixed(water.E, 2)} kN/m, z_w = ${fixed(water.z, 2)} m`));
  const poly = gwsRun.ep.polygon.active;
  checks.push(check(allCodes(gwsHtml).some((t) => t.startsWith('E_{\\text{ah,ges}} = E_{\\text{ah}} + W')) && hasResult(gwsHtml, 'E_{\\text{av}}', fixed(poly.Ev, 2), 'f') && hasResult(gwsHtml, 'E_{\\text{a}}', fixed(poly.E, 2), 'f'), 'Kräfteparallelogramm mit Wasser: nur der Bodenanteil wird zerlegt'));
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
  checks.push(check(/Keine eigenen passiven Schichten/.test(faHtml) && hasResult(faHtml, 'K_{\\text{ph},1}', fixed(faRun.ep.passive.parts[0].K, 3)) && hasResult(faHtml, 'E_{\\text{ph}}', fixed(faRun.ep.passive.E, 2), 'f'), 'passive Seite aus dem aktiven Profil: Hinweis, K_ph und E_ph'));
  checks.push(check(allCodes(faHtml).some((t) => t.startsWith('\\sigma_{\\text{v,oben}} = p_{\\text{Sohle}} = ')), 'passive Seite beginnt mit p_Sohle'));

  // Mindesterddruck massgebend (Startbeispiel mit β nur in der obersten Schicht wie die Desktop-App)
  const start = defaultModel();
  start.betaAllLayers = false;
  const startRun = compute(start);
  const part2 = startRun.ep.active.parts.find((p) => p.nr === 2);
  for (const mode of SOLUTION_MODES) {
    const html = render(start, startRun, mode, 'de');
    const ok = part2.governs === 'min'
      && allRes(html).some((t) => t.startsWith('E_{\\text{ah2}} = E_{\\text{ah2,min}} = ') && t.includes(`\\underline{\\underline{${fixed(part2.E, 2)}\\,\\text{kN/m}}}`))
      && allCodes(html).some((t) => /^E_\{\\text\{ah2,min\}\} = [\d.]+\\,\\text\{kN\/m\} > /.test(t));
    checks.push(check(ok, `Mindesterddruck massgebend (${mode}): E_ah2 = E_ah2,min = ${fixed(part2.E, 2)} kN/m, „>“`));
  }
  const startOv = render(start, startRun, 'overview', 'de');
  checks.push(check(!/E_\{\\text\{ah2,Rechteck\}\}/.test(decode(startOv)) && /E_\{\\text\{ah2,Rechteck\}\}/.test(decode(render(start, startRun, 'exam', 'de'))), 'Übersicht ohne, Prüfung mit Rechteck + Dreieck'));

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
  const kLine = allCodes(flatHtml).find((t) => t.startsWith('K_{\\text{ah},1} = \\dfrac{1.0000}')) || '';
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
  const compare = d0Codes.filter((t) => /E_\{\\text\{ah[\d.]+,min\}\} = [\d.]+\\,\\text\{kN\/m\} (>|\\le)/.test(t));
  const fits = compare.every((t) => {
    const m = /= ([\d.]+)\\,\\text\{kN\/m\} (>|\\le) .* = ([\d.]+)\\,\\text\{kN\/m\}$/.exec(t);
    return m && (m[2] === '>' ? Number(m[1]) > Number(m[3]) : Number(m[1]) <= Number(m[3]));
  });
  checks.push(check(compare.length >= 1 && fits, `0 Stellen: Mindesterddruck-Vergleich mit passenden Zahlen (${compare.length} Zeilen)`));
  checks.push(check(!d0Codes.some((t) => /= 0\.346 \\cdot 2 = 1\\,/.test(t)) && d0Codes.some((t) => /e_\{\\text\{ah1\.1,unten\}\} = .* = 3\.79\\,/.test(t)), '0 Stellen: Ordinaten mit drei gültigen Ziffern (3.79 statt 4)'));
  checks.push(check(d0Codes.some((t) => /E_\{\\text\{ah1\.1\}\} = E_\{\\text\{ah1\.1,min\}\} = 0\.422\\,\\text\{kN\/m\} \\approx \\underline/.test(t)),'0 Stellen: gerundeter Endwert mit „≈“ hinter dem Zwischenwert'));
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
  checks.push(check(wallSecs.length > 0 && wallSecs[0].title.startsWith('Erddruckbeiwert'), 'Stützmauer: beginnt mit den Erddruck-Schritten'));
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

export function testGroups() {
  return [exampleGroup(), decimalsGroup(), coefficientGroup(), specialGroup(), robustGroup(), sourceGroup()];
}
