// Gemeinsame Bausteine der Lösungswege: Texte, Zahlenformen, Formelstücke, Kontext und Schrittzähler. Genutzt von
// solution.js (Erddruck), solution-sheet.js, solution-wall.js, solution-slope.js und solution-footing.js. Läuft ohne DOM.
//
// Lösungswege, die nur eine Berechnung braucht, lädt app.js erst dort (js/mode-modules.js). Spundwand und Stützmauer
// stehen im Rahmen von solution.js: Ihre Module melden sich beim Laden mit registerSolution() an.
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { step, underlined, unit, relation, eq as eqRow, res as resRow } from '../shared/steps.js';
import { sketchOptions } from './solution-sketch.js';
import { partHead } from './solution-parts.js';
import { fixedUp } from './verdict.js';

const MODES = ['overview', 'exam', 'explain'];
export const finite = (value) => typeof value === 'number' && Number.isFinite(value);
// Text in der aktuellen Sprache, für HTML maskiert (note/given bekommen HTML). Formelzeichen im Fliesstext
// („h_FM“, „γ_w“, „M_E,m“) bekommen ihren Index tiefgestellt, wie in den Erddruck-Schritten (solution.js).
export const subscripts = (html) => html.replace(/([A-Za-zΑ-Ωα-ω′]+)_([A-Za-zäöü0-9α-ω]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>');
export const tx = (de, en) => subscripts(escapeHtml(L(de, en)));

// Verknüpfung Rechnung ↔ Skizze (Entscheid 9, 06.12.2026): Zeilen, die zu einem Teil der Skizze gehören, stehen in
// <div data-sk="id …">; die Skizze desselben Schritts trägt dieselben Ids an <g data-sk="…">. Das Verhalten
// (Hervorheben beim Darüberfahren) baut app.js/CSS; ohne das ändert der Rahmen nichts an der Darstellung.
// verdict (true/false): Zeile mit Urteil eines Nachweises – data-verdict="ok|fail" für die Leiste der Skizze
export const sk = (ids, html, verdict = null) => (html ? `<div class="gb-sk-row" data-sk="${ids}"${verdict === null ? '' : ` data-verdict="${verdict ? 'ok' : 'fail'}"`}>${html}</div>` : '');

// Kurzes Stück einer Formel untrennbar machen: KaTeX bricht sonst nach jedem „+“ und „·“ um. \mathord{…} ist für
// KaTeX ein einziges Zeichen; die Zeile bricht dann nur vor „=“ (shared/steps.js breakBeforeRelations). Lange Stücke
// (Summen über viele Schichten) bleiben umbrechbar, sonst liefen sie am Handy aus der Spalte.
const visibleLength = (t) => String(t).replace(/\\(?:dfrac|text|left|right|sqrt|underline|mathord)/g, '').replace(/\\cdot/g, '·').replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}^_\\\s]/g, '').length;
export const hold = (t) => (/[+\-]|\\cdot/.test(t) && !/\\allowbreak|\\qquad/.test(t) && visibleLength(t) <= 34 ? `\\mathord{${t}}` : t);
// Formelzeilen der Lösungswege: Hinter einem Malpunkt bricht die Zeile nie um („0.7 · | 47.42“ las sich wie zwei
// Zahlen), hinter „+“ und „−“ weiterhin. In der Annotation (Bildschirmleser, Kopieren, Tests) steht die Formel ohne \nobreak.
// Lange Produkte und lange Klammern dahinter bleiben umbrechbar, sonst rollten sie am Handy seitlich.
const TERM_END = /=|[+\-]|\\approx/;
export const keepProducts = (s) => s.replace(/\\cdot(?![a-zA-Z])/g, (dot, at) => {
  const rest = s.slice(at);
  const product = s.slice(0, at).split(TERM_END).pop() + rest.split(TERM_END)[0];
  const bracket = (rest.match(/^\\cdot\s*\\left([\s\S]*?)\\right/) || [])[1] || '';
  return visibleLength(product) <= 24 && visibleLength(bracket) <= 18 ? `${dot}\\nobreak` : dot;
});
const wholeProducts = (row) => (source) => row(keepProducts(String(source))).replace(/\\cdot\\nobreak/g, '\\cdot');
export const eq = wholeProducts(eqRow);
export const res = wholeProducts(resRow);
// für Tests: Formel ohne die \mathord-Klammern von hold()
export function unhold(source) {
  let s = String(source);
  for (;;) {
    const at = s.indexOf('\\mathord{');
    if (at < 0) return s;
    let depth = 0;
    let end = -1;
    for (let i = at + 8; i < s.length; i++) {
      if (s[i] === '\\') { i++; continue; }
      if (s[i] === '{') depth++;
      else if (s[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) return s;
    s = s.slice(0, at) + s.slice(at + 9, end) + s.slice(end + 1);
  }
}

// Eingabewert ohne überflüssige Nullen (γ = 19, φ = 32.5, α = 1.37)
export const plainNum = (value) => {
  const r = Math.round(value * 1e6) / 1e6;
  return String(Object.is(r, -0) ? 0 : r);
};
// Teilsicherheitsbeiwert: 1.0 statt 1, sonst wie eingegeben (1.35)
export const factorText = (value) => (Number.isInteger(value) ? value.toFixed(1) : plainNum(value));

// Nachkommastellen für `sig` gültige Ziffern (0.000005076 braucht 9 für 4 Ziffern)
export function sigDecimals(value, sig) {
  if (!finite(value) || Math.abs(value) < 1e-12) return 0;
  return Math.min(12, Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(value)))));
}
// Zwischenwert (σ_v, Ordinaten, Teilkräfte, t₀): bei weniger als 2 Stellen mit mindestens 3 gültigen Ziffern
// (höchstens 3 Nachkommastellen; Nullen über `decimals` hinaus fallen weg). Sonst stünde bei 0 Stellen
// „0.346 · 2 = 1“ und „z = 0.2 + 0.3/3 · (0 + 2·1)/(0 + 1) = 0 m“ (Prüfrunde 3, M7).
export function stepText(value, decimals) {
  if (!finite(value) || decimals >= 2) return fixed(value, decimals);
  const need = Math.min(3, sigDecimals(value, 3));
  if (need <= decimals) return fixed(value, decimals);
  const text = fixed(value, need);
  // Nullen am Ende nur bei glatten Werten weglassen (0.5, 2); bei 0.1004 bleibt „0.100“
  const cut = Math.abs(value - Number(text)) < 1e-9 * Math.max(1, Math.abs(value)) ? text.replace(/0+$/, '') : text;
  const dot = cut.indexOf('.');
  const shownDigits = dot < 0 ? 0 : cut.length - dot - 1;
  return shownDigits <= decimals ? fixed(value, decimals) : cut;
}
// Zwischenwert im Rechenweg: ab 2 Stellen eine Stelle mehr als die Ergebnisse (Entscheid 06.12.2026: so gehen die
// meisten Zeilen mit den gezeigten Zahlen genau auf); glatte Werte ohne die zusätzliche Null (67.00 statt 67.000).
// Bei 0/1 Stellen wie stepText (drei gültige Ziffern).
export function midText(value, decimals) {
  if (!finite(value) || decimals < 2) return stepText(value, decimals);
  const more = fixed(value, Math.min(decimals + 1, 5));
  return more.endsWith('0') ? fixed(value, decimals) : more;
}

// Zwei Werte, die nebeneinander stehen (oben/unten, Rechteck/Dreieck), mit gleich vielen Stellen: 2.790 neben 16.043.
// Eine glatte Null bleibt 0.00. Nur für Texte, deren fehlende Nullen stimmen: Längen und midText ab 2 Stellen
export function samePlaces(...texts) {
  const places = (s) => (String(s).includes('.') ? String(s).split('.')[1].length : 0);
  const most = Math.max(...texts.map((s) => (Number(s) === 0 ? 0 : places(s))));
  return texts.map((s) => (Number(s) === 0 || !finite(Number(s)) || places(s) >= most ? s : `${s}${places(s) ? '' : '.'}${'0'.repeat(most - places(s))}`));
}
// Zwischenwerte (midText): Bei 0 und 1 Stelle haben sie drei gültige Ziffern, eine angehängte Null wäre falsch (46.345 → „46.3“,
// nicht „46.30“); dann bleiben sie, wie sie sind
export const sameSteps = (decimals, ...texts) => (decimals < 2 ? texts : samePlaces(...texts));

// Kontext: Stufe, Dezimalstellen, Schrittzähler
export function solutionContext(opts = {}) {
  const decimals = Number.isInteger(opts.decimals) ? Math.min(4, Math.max(0, opts.decimals)) : 2;
  const mode = MODES.includes(opts.mode) ? opts.mode : 'overview';
  const start = Number.isInteger(opts.start) && opts.start > 0 ? opts.start : 1;
  // sketch: Skizzen im Lösungsweg (js/solution-sketch.js), null = keine
  return { d: decimals, mid: Math.max(2, decimals), mode, explain: mode === 'explain', start, n: start - 1, blocks: [], sketch: sketchOptions(opts.sketch) };
}

export function addStep(ctx, title, body, hint = '') {
  if (ctx.part) {
    ctx.blocks.push(partHead(ctx.part, ctx.partTitle));
    ctx.part = null;
    ctx.partTitle = '';
  }
  ctx.n += 1;
  ctx.blocks.push(step(ctx.n, title, hint, body));
}

// Satz ans Ende des letzten Schritts, vor die erste „Warum?“-Box (z. B. was die Rechnung nicht nachweist)
export function closeLast(ctx, html) {
  const i = ctx.blocks.length - 1;
  if (i < 0 || !ctx.blocks[i].includes('</section>')) return;
  const block = ctx.blocks[i];
  const start = block.lastIndexOf('<section class="sol-step">');
  const why = block.indexOf('<details class="why"', start);
  const end = why >= 0 ? why : block.lastIndexOf('</section>');
  ctx.blocks[i] = block.slice(0, end) + html + block.slice(end);
}

export const finish = (ctx) => ({ html: ctx.blocks.join(''), steps: ctx.n - ctx.start + 1 });

// Ergebniszeile „lhs = middle (=|≈) Wert“: calc rechnet mit den gezeigten Zahlen aus middle
export function resultTex(lhs, middle, value, digits, u, calc) {
  const shown = fixed(value, digits);
  const rel = relation(calc, shown);
  return `${lhs} = ${middle ? `${middle} ${rel} ` : ''}${underlined(`${shown}${u ? unit(u) : ''}`)}`;
}

// Summe gezeigter Zahlen „a + b - c“ → { tex, calc } (Werte mit digits Stellen; leere Liste: „0“)
export function sumTex(values, digits) {
  let tex = '';
  let calc = 0;
  values.forEach((value, i) => {
    const text = fixed(Math.abs(value), digits);
    const negative = value < 0 && Number(text) !== 0;
    calc += negative ? -Number(text) : Number(text);
    if (i === 0) tex = negative ? `-${text}` : text;
    else tex += negative ? ` - ${text}` : ` + ${text}`;
  });
  return { tex: tex || '0', calc };
}

// Lösungswege, die solution.js einbaut: { sheet: sheetSolution, wall: wallSolution }, soweit schon geladen
export const AREA_SOLUTIONS = {};
export function registerSolution(area, solution) {
  AREA_SOLUTIONS[area] = solution;
}

// Ergebniszeile der Spundwand: Rechnung als untrennbares Stück (hold); weicht der Zwischenwert vom Ergebnis mit den
// gewählten Stellen ab (0/1 Stellen), steht beides da: „… = 3.5 m ≈ 4 m“. Weitergerechnet wird mit stepText().
// up: Mindestmass (T_massg, t_hyd, L_Profil) – auf die gewählten Stellen aufgerundet; liegt das über der gewöhnlichen
// Rundung, steht der genaue Wert davor: „… = 2.573 m ⇒ 2.58 m (aufgerundet)“ (Prüfrunde 10.12.2026)
export function finalTex(ctx, lhs, middle, value, u, calc, { up = false } = {}) {
  if (up && Number.isFinite(value) && fixedUp(value, ctx.d) !== fixed(value, ctx.d)) {
    const exact = String(Number(fixed(value, Math.min(4, ctx.d + 2))));
    const un = u ? unit(u) : '';
    // hat der Zwischenwert nicht mehr Stellen als das Ergebnis (4 Stellen), sähe „(aufgerundet)“ grundlos aus (Rechenprüfung 26.12.2026)
    const finer = (exact.split('.')[1] || '').length > ctx.d;
    const word = finer ? `\\ \\text{(${L('aufgerundet', 'rounded up')})}` : '';
    return `${lhs} = ${middle ? `${hold(middle)} ${relation(calc, exact)} ` : ''}${exact}${un} \\;\\Rightarrow\\; ${underlined(`${fixedUp(value, ctx.d)}${un}`)}${word}`;
  }
  const shown = fixed(value, ctx.d);
  const mid = stepText(value, ctx.d);
  const un = u ? unit(u) : '';
  if (mid === shown) return `${lhs} = ${middle ? `${hold(middle)} ${relation(calc, shown)} ` : ''}${underlined(`${shown}${un}`)}`;
  return `${lhs} = ${middle ? `${hold(middle)} ${relation(calc, mid)} ` : ''}${mid}${un} \\approx ${underlined(`${shown}${un}`)}`;
}
// Mindestmass zum Weiterrechnen: aufgerundet, wenn finalTex es so zeigt, sonst wie stepText
export const upText = (value, decimals) => (Number.isFinite(value) && fixedUp(value, decimals) !== fixed(value, decimals) ? fixedUp(value, decimals) : stepText(value, decimals));
