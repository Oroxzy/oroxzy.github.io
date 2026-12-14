// Lösungsweg von Fachwerker Web im Schulstil (Skript Kapitel 5, docs/web/kurs-fachwerke.md §3 und §4.2):
//   1. Statische Bestimmtheit „s = 2·k − 3“ (bzw. s + r = 2·k) mit Zahlen und ✓, sonst Erklärung (labil, unbestimmt,
//      beweglich aber im Gleichgewicht);
//   2. Lagerkräfte mit ΣM = 0 (DP: A), ΣH = 0, ΣV = 0 und Kontrolle mit dem Gleichgewichts-Baustein aller Apps
//      (shared/steps.js: Titel, Hinweise, Drehsinn ↻/↺ vor den Gliedern „Kraft · Hebelarm“ mit Einheiten, Drehpunkt-Knöpfe,
//      Ergebnis doppelt unterstrichen mit Einheit und Richtungspfeil);
//   3. Nullstäbe nach den Regeln 1–3;
//   4. Knotenverfahren je Knoten „Knoten n: (ΣH = 0; ΣV = 0)“ mit Freischnittskizze, „Bekannt/Gesucht“, Winkel
//      α = arctan(Δz/Δx), Gleichungen mit cos α und sin α, Unbekannte als Zug, „↳“-Zeilen bis „D1 = −25.61 kN (Druck)“;
//      keine Matrix und kein Cramer (nur als Zusatz in der „Warum?“-Box der Stufe „Erklärt“);
//   5. Zusammenfassung „Stab | Druck [kN] | Zug [kN]“ und Lagerkräfte.
// Dazu renderRitter() für den Ritterschnitt (ritter.js). Die Daten kommen vom Planer (truss-plan.js, Schema in
// docs/web/plan-schema.md); massgebend für die Ergebnisse ist der Kern (truss-core.js).
//
// Zahlen: Gerechnet wird in jeder Zeile mit den gezeigten (gerundeten) Zahlen; geht das gezeigte Ergebnis damit nicht
// genau auf, steht „≈“ (relation()). Winkel, Zwischenwerte und wieder eingesetzte Werte mit max(2, decimals) Stellen,
// Ergebnisse mit decimals, Beiwerte beim Einsetzungsverfahren mit 4 Stellen. Kleine Teiler, Hebelarme, Beiwerte und
// Determinanten zeigen mindestens 3 gültige Ziffern (sigText: Hebelarm 0.0991 statt 0.099), Winkel nahe 0° oder 90° 4.
// Liegt ein „≈“ mit den gezeigten Zahlen nachgerechnet trotzdem mehr als 0.2 % daneben (grosse Glieder, die sich fast
// aufheben), baut precise() den Schritt mit mehr Stellen neu. Läuft ohne DOM (Node-Tests).
import { L } from './i18n.js';
import './shared-lang.js';
import { t } from '../shared/i18n.js';
import { fixed, grouped, escapeHtml, length } from '../shared/format.js';
import {
  tex as sharedTex, step, eq as sharedEq, res as sharedRes, note, given, relation, approxMark, approxRewind, roundingNote, underlined, unit,
  checkMark, why, ROUNDING_NOTE, sumTitle, checkTitle, AXIS_HINT, SENSE_HINT, NO_HORIZONTAL, senseHtml, turn, momentTerm as momentTex,
  signedSum, equationTex, reactionTex, pivotSwitch as pivotButtons,
} from '../shared/steps.js';
import {
  nodeLabel, barLabel, loadLabel, supportLetters, texLabel, reactsX, reactsZ, loadComponents, nodeMap, indexMap, groupText, groupTex,
} from './model.js';
import { COLORS, forceKind, barColor, barColorIndex, BAR_MODE_LOAD } from './colors.js';
import { messageText } from './messages.js';
import { planSolution, nodeStep, determinacy as countDeterminacy } from './truss-plan.js';
import { suggestCuts, ritterCut } from './ritter.js';
import {
  whyDeterminacy, whyMoment, whyAxis, whyCheck, whyFixedDirect, whyGlobal, whyZeroBars, whyNode, programNote, whyStuck,
  whySummary, whyRitterCut, whyRitterPoint, whyRitterParallel,
  noteMoment, noteAxis, noteFixedDirect, noteNoZeroBars, noteNode, noteStuck, noteSummary, noteRemaining, noteRitterPoint, noteRitterAxis,
} from './explain.js';
import { termsBox } from '../shared/design-terms.js';
import { FACHWERK_TERMS } from './terms.js';

const ANGLE_COLOR = '#7c3aed'; // Winkel wie im Kurs violett
const COEF = 4; // Stellen der Beiwerte beim Einsetzungsverfahren
const DEG = Math.PI / 180;
const GREEK = [['\\alpha', 'α'], ['\\beta', 'β'], ['\\gamma', 'γ'], ['\\delta', 'δ'], ['\\varepsilon', 'ε'], ['\\varphi', 'φ'], ['\\psi', 'ψ'], ['\\omega', 'ω']];
const ARROW = { up: '\\uparrow', down: '\\downarrow', right: '\\rightarrow', left: '\\leftarrow' };
const ARROW_TEXT = { up: '↑', down: '↓', right: '→', left: '←' };
// „= 0“ ohne Umbruch vor der Null: KaTeX bricht nur nach Relationen und Operatoren um, {=} ist keine
const EQ0 = '\\;{=}\\;0';

// Zahlen ab 1 000 mit Tausendertrennung wie in den Tabellen (Restpunkt Prüfrunde 2): Jede Formelzeile geht durch
// groupTex (model.js, „\,“ zwischen den Dreiergruppen wie BeamSmith Web), erst wenn sie fertig ist – relation()
// vergleicht davor die reine Zahl („1234.56“), es entsteht also kein zusätzliches „≈“. Text und Skizzen: grouped/groupText.
const tex = (source, display) => sharedTex(groupTex(source), display);
const eq = (source) => sharedEq(groupTex(source));
const res = (source) => sharedRes(groupTex(source));

// „≈“ (Prüfrunde 2, X-4): Kommt im Lösungsweg bzw. Ritterschnitt eins vor, steht oben der gemeinsame Hinweis
// (shared/steps.js: relation() zählt jedes „≈“, roundingNote(mark) zeigt den Hinweis, wenn seit approxMark() eines
// dazukam – gezählt statt im HTML gesucht, weil die „Warum?“-Boxen der Stufe „Erklärt“ das Zeichen „≈“ im Text
// erklären). precise() verwirft die „≈“ eines verworfenen Versuchs mit approxRewind.
export const APPROX_NOTE = ROUNDING_NOTE;
// Ergebnis 0 immer mit Einheit („A_x = 0.00 kN“, X-4)
const zeroTex = (d) => `${fixed(0, d)}${unit('kN')}`;

// ---------------------------------------------------------------- Kontext, Namen, Zahlen

function makeContext(model, result, { decimals = 2, roman = false, explain = false, method = 'joints', colorBy = 'sign' } = {}) {
  const d = Number.isInteger(decimals) ? Math.min(4, Math.max(0, decimals)) : 2;
  const supportAt = new Map();
  model.supports.forEach((s, i) => {
    if (!supportAt.has(s.node)) supportAt.set(s.node, i);
  });
  return {
    model, result, d, mid: Math.max(2, d), roman: !!roman, explain: !!explain,
    sig: 3, // gültige Ziffern für kleine Teiler, Zähler und Beiwerte (sigText); precise() erhöht sie bei Bedarf
    dev: 0, // grösste Abweichung „≈“ in diesem Schritt (barRes, reactionRes), 1 = Grenze
    method: method === 'cramer' || method === 'ritter' ? method : 'joints', // Verfahren der Stabkräfte
    byBar: colorBy === 'bar', // Farben „je Stab“: Stabnamen und ihre Werte in der Farbe des Stabs (wie Skizze und Kräfteplan)
    letters: supportLetters(model), nodes: nodeMap(model), barIndex: indexMap(model.bars), loadIndex: indexMap(model.loads), supportAt,
  };
}

// Text für \text{…} in TeX
const texEsc = (s) => String(s ?? '').replace(/[\\^~]/g, '').replace(/[{}$&#_%]/g, (c) => `\\${c}`);

// Name mit Index als HTML wie texLabel: „O1“ → O<sub>1</sub>, „D1'“ → D<sub>1</sub>′, „35“ → S<sub>35</sub>
export function htmlLabel(text) {
  const t = String(text ?? '').trim();
  if (/^\d+$/.test(t)) return `S<sub>${t}</sub>`;
  const m = t.match(/^([A-Za-z]+)_?(\d+)('*)$/);
  if (m) return `${escapeHtml(m[1])}${'′'.repeat(m[3].length)}<sub>${m[2]}</sub>`;
  return escapeHtml(t);
}

const nodeName = (ctx, id) => nodeLabel(ctx.model, id, { roman: ctx.roman });
function nodeTex(ctx, id) {
  const name = nodeName(ctx, id);
  if (/^\d+'*$/.test(name)) return name;
  if (/^[IVXLCDM]+$/.test(name)) return `\\mathrm{${name}}`;
  return texLabel(name);
}
const nodeHtml = (ctx, id) => escapeHtml(nodeName(ctx, id));
const barName = (ctx, id) => barLabel(ctx.model, id);
// Stabname in TeX mit dem Strich direkt am Buchstaben: texLabel „D_{1}'“ → „D'_{1}“ (Strich über dem Index)
export const primeFirst = (t) => String(t).replace(/_\{([^{}]*)\}('+)$/, '$2_{$1}');
// Farbnummer eines Stabs im Modus „je Stab“ ('' sonst und für Nullstäbe, die bleiben wie in der Skizze grau)
function barTint(ctx, id) {
  if (!ctx.byBar) return '';
  const index = ctx.barIndex.get(id);
  if (index === undefined) return '';
  const N = ctx.result && ctx.result.N ? ctx.result.N[index] : NaN;
  if (Number.isFinite(N) && forceKind(N, ctx.d) === 'zero') return '';
  return String(barColorIndex(index));
}
// TeX bzw. HTML in der Farbe eines Stabs (data-barc, Farben aus colors.js barColorRules)
const paintTex = (tint, source) => (tint ? `\\htmlData{barc=${tint}}{${source}}` : source);
const paintHtml = (tint, html) => (tint ? `<span data-barc="${tint}">${html}</span>` : html);
const barTex = (ctx, id) => paintTex(barTint(ctx, id), primeFirst(texLabel(barName(ctx, id))));
const barHtml = (ctx, id) => paintHtml(barTint(ctx, id), htmlLabel(barName(ctx, id)));
const letterOf = (ctx, si) => ctx.letters[si] || '?';
// Lagerindizes nach Buchstaben geordnet (A, B … von links), nicht in der Reihenfolge der Eingabe (TX-18)
const byLetter = (ctx, list, index = (x) => x) => list.slice().sort((p, q) => letterOf(ctx, index(p)).localeCompare(letterOf(ctx, index(q)), undefined, { numeric: true }));
const supTex = (ctx, si, comp) => {
  const l = letterOf(ctx, si);
  return `${/^[A-Z]$/.test(l) ? l : `\\mathrm{${texEsc(l)}}`}_{${comp}}`;
};
const supHtml = (ctx, si, comp) => `${escapeHtml(letterOf(ctx, si))}${comp ? `<sub>${comp}</sub>` : ''}`;

function loadInfo(ctx, loadId) {
  const load = ctx.model.loads[ctx.loadIndex.get(loadId)];
  const c = loadComponents(load);
  return { load, name: loadLabel(ctx.model, loadId), F: load.F, fx: c.fx, fz: c.fz, inclined: c.fx !== 0 && c.fz !== 0 };
}
// Last bzw. ihre Komponente: F_{1}, bei schräger Last F_{1,x} / F_{1,z}
function loadTex(ctx, loadId, comp) {
  const info = loadInfo(ctx, loadId);
  if (!comp || !info.inclined) return texLabel(info.name);
  const m = info.name.match(/^([A-Za-z]+)(\d+)$/);
  return m ? `${m[1].length > 1 ? `\\mathrm{${m[1]}}` : m[1]}_{${m[2]},${comp}}` : `{${texLabel(info.name)}}_{${comp}}`;
}
function loadHtml(ctx, loadId, comp) {
  const info = loadInfo(ctx, loadId);
  if (!comp || !info.inclined) return htmlLabel(info.name);
  const m = info.name.match(/^([A-Za-z]+)(\d+)$/);
  return m ? `${escapeHtml(m[1])}<sub>${m[2]},${comp}</sub>` : `${htmlLabel(info.name)}<sub>${comp}</sub>`;
}
// Betrag einer Last(komponente) als Text: Eingabewerte ohne Informationsverlust, Komponenten schräger Lasten gerundet
const loadValueText = (ctx, loadId, value) => (loadInfo(ctx, loadId).inclined ? fixed(Math.abs(value), ctx.mid) : length(Math.abs(value), ctx.mid));

// Zahl als Text (Tabellen, Freischnittskizze, Hinweise): echtes Minus, ab 1 000 mit Tausendertrennung
const hnum = (v, digits) => grouped(v, digits);

// Dezimalen für sig gültige Ziffern, mindestens min, höchstens 8
export function sigDigits(v, min, sig = 3) {
  const a = Math.abs(v);
  if (!Number.isFinite(a) || !(a > 0)) return min;
  return Math.min(8, Math.max(min, sig - 1 - Math.floor(Math.log10(a))));
}
// Zahl mit mindestens min Dezimalen und sig gültigen Ziffern; glatte Werte ohne angehängte Nullen (wie length():
// 0.25 bleibt 0.25, 0.0991234 wird 0.0991)
export function sigText(v, min, sig = 3, max = sigDigits(v, min, sig)) {
  for (let d = min; d < max; d++) {
    if (Math.abs(v - Math.round(v * Math.pow(10, d)) / Math.pow(10, d)) < 1e-9) return fixed(v, d);
  }
  return fixed(v, max);
}
// Länge (Hebelarm): wie length() bis 3 Dezimalen, kleine Werte mit sig gültigen Ziffern
export const lenText = (v, mid, sig = 3) => sigText(v, mid, sig, Math.max(3, mid, sigDigits(v, mid, sig)));
// Länge im Fliesstext ab 1000 m mit schmalem Leerzeichen getrennt („Hebelarm 2 000.00 m“) wie in den Formeln
const groupedText = (text) => String(text).replace(/(^|[^\d.])(\d{4,})/g, (m, pre, int) => `${pre}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')}`);
// Winkel in Grad: mid Dezimalen; nahe 0° oder 90° (Abstand unter 1°) 4 gültige Ziffern des Abstands, sonst wären
// sin bzw. cos daraus um Prozente falsch (α = 0.03° statt 0.02865°)
export function angleText(deg, mid) {
  const gap = Math.min(Math.abs(deg), Math.abs(90 - deg));
  return gap > 0 && gap < 1 ? sigText(deg, mid, 4, sigDigits(gap, mid, 4)) : fixed(deg, mid);
}
const isZero = (v, d) => !Number.isFinite(v) || Math.abs(v) < 0.5 * Math.pow(10, -d);
const valueText = (v, d) => (isZero(v, d) ? fixed(0, d) : fixed(v, d));
const barRef = (ctx, id) => ctx.result.N[ctx.barIndex.get(id)];
const reactionRef = (ctx, si, comp) => ctx.result.reactions[si][comp === 'x' ? 'rx' : 'rz'];
const kindText = (v, d) => {
  const k = forceKind(v, d);
  return k === 'zero' ? L('Nullstab', 'zero-force bar') : k === 'tension' ? L('Zug', 'tension') : L('Druck', 'compression');
};

// ---------------------------------------------------------------- Glieder und Gleichungen

// Summe aus Gliedern { neg, body }: „a - b + c“, leer „0“. Ein Produkt bleibt als Gruppe zusammen: KaTeX bricht die
// Zeile dann nur zwischen den Gliedern um, nicht mitten in „U_1 · cos β“.
function joinTerms(items) {
  let out = '';
  items.forEach((it, i) => {
    const body = it.body.includes('\\cdot') ? `{${it.body}}` : it.body;
    if (i === 0) out += it.neg ? `-${body}` : body;
    else out += it.neg ? ` - ${body}` : ` + ${body}`;
  });
  return out || '0';
}

// Glied einer Gleichgewichtsgleichung: { sign (±1), sym (TeX), text (gezeigte Zahl mit Vorzeichen), num (Zahl dazu),
// trig: null | { tex: '\\cos\\alpha', f }, unknown, subst (TeX, ersetzt die Unbekannte beim Einsetzen), bar }.
// Beitrag zur Summe: sign · num · f.
const withTrig = (core, trig) => (trig ? `${core}\\cdot ${trig.tex}` : core);
const bracket = (text) => (text.startsWith('-') ? `(${text})` : text);
const symLine = (items) => joinTerms(items.map((it) => ({ neg: it.sign < 0, body: withTrig(it.sym, it.trig) })));
// eine gezeigte 0 ohne Minus („0.00“, nicht „−0.00“)
const subLine = (items) => joinTerms(items.map((it) => ({
  neg: it.sign < 0 && (it.unknown || Number(it.text) !== 0),
  body: withTrig(it.unknown ? it.subst || it.sym : paintTex(it.tint, bracket(it.text)), it.trig),
})));
const contribution = (it) => it.sign * it.num * (it.trig ? it.trig.f : 1);
const known = (text) => ({ text, num: Number(text) });

// Nach der Unbekannten (Vorzeichen sign, Faktor trig) auflösen: S = (Σ −sign_i·sign·Wert_i·f_i) / f.
// Glieder mit demselben Faktor wie die Unbekannte kürzen sich (25.61·sin α / sin α = 25.61) und stehen hinter dem
// Bruch. Liefert { tex, calc } (tex leer, wenn der Ausdruck nur eine Zahl wäre); calc rechnet mit den gezeigten Zahlen.
function solveFor(items, sign, trig) {
  const parts = items.map((it) => {
    const v = -it.sign * sign * it.num;
    const cancel = !!(trig && it.trig && it.trig.tex === trig.tex);
    const factor = it.trig && !cancel ? it.trig.f : 1;
    const shown = paintTex(it.tint, it.text.replace('-', ''));
    return { neg: v < 0, body: cancel ? shown : withTrig(shown, it.trig), value: (v * factor) / (trig && !cancel ? trig.f : 1), cancel };
  });
  const calc = parts.reduce((s, p) => s + p.value, 0);
  const inFraction = parts.filter((p) => !p.cancel);
  const after = parts.filter((p) => p.cancel);
  const trivial = !trig && (parts.length === 0 || (parts.length === 1 && !items[0].trig));
  if (trivial) return { tex: '', calc };
  if (!trig) return { tex: joinTerms(parts), calc };
  let out = inFraction.length ? `\\dfrac{${joinTerms(inFraction)}}{${trig.tex}}` : '';
  after.forEach((p, i) => {
    out += !out && i === 0 ? (p.neg ? `-${p.body}` : p.body) : p.neg ? ` - ${p.body}` : ` + ${p.body}`;
  });
  // nur eine gekürzte Zahl: kein Rechenweg nötig
  if (!inFraction.length && after.length === 1) return { tex: '', calc };
  return { tex: out || '0', calc };
}

// Wörter in Formelzeilen als HTML in der Schrift der Oberfläche (nicht KaTeX-Serifen), bricht am Handy normal um:
// Ergebniszeile mit Wort dahinter („(Druck)“) bzw. Formelzeile mit Wort davor („Kontrolle“, „Am Teil:“)
const resWord = (source, word) => `<div class="sol-res">${tex(source)} <span class="fw-sol-word">${escapeHtml(word)}</span></div>`;
const eqLead = (lead, source) => `<div class="sol-eq"><span class="fw-sol-lead">${escapeHtml(lead)}</span> ${tex(source)}</div>`;

// Wie weit liegt das mit den gezeigten Zahlen gerechnete calc neben dem Ergebnis? 1 = Grenze (0.2 %, mindestens eine
// halbe Einheit der letzten gezeigten Stelle); merkt sich das Grösste in ctx.dev
function noteDeviation(ctx, sol, value) {
  if (!sol || !sol.tex || !Number.isFinite(sol.calc) || !Number.isFinite(value)) return;
  const dev = Math.abs(sol.calc - value) / Math.max(2e-3 * Math.abs(value), 0.5 * Math.pow(10, -ctx.d));
  ctx.dev = Math.max(ctx.dev || 0, dev);
}

// Schritt mit den Stellen von ctx bauen; liegt ein „≈“ mit den gezeigten Zahlen nachgerechnet mehr als 0.2 % daneben
// (fast parallele Stäbe: kleine Differenz grosser Glieder), mit mehr Stellen für Winkel, Zwischenwerte und Beiwerte
function precise(ctx, render) {
  const mark = approxMark();
  let html = '';
  for (let extra = 0; extra <= 4; extra++) {
    approxRewind(mark);
    const c = { ...ctx, mid: ctx.mid + extra, sig: ctx.sig + extra, dev: 0 };
    html = render(c);
    if (!(c.dev > 1)) break;
  }
  return html;
}

// Ergebniszeile einer Stabkraft: „D_1 = … = ‗−25.61 kN‗“ und dahinter „(Druck)“ (extra: weiterer Text)
function barRes(ctx, barId, value, sol, extra = '') {
  noteDeviation(ctx, sol, value);
  const d = ctx.d;
  const vt = valueText(value, d);
  const middle = sol && sol.tex ? `${sol.tex} ${relation(sol.calc, vt)} ` : '';
  const shown = value === 0 ? zeroTex(d) : `${vt}${unit('kN')}`;
  return resWord(`${barTex(ctx, barId)} = ${middle}${paintTex(barTint(ctx, barId), underlined(shown))}`, `(${kindText(value, d)})${extra}`);
}

// Ergebnis einer Lagerkraft wie in allen Apps (shared/steps.js reactionTex), als HTML-Zeilen: positiv
// „‗A_z = 20.00 kN ↑‗“, negativ „B_z = −18.00 kN ⇒ ‗18.00 kN ↓‗“, null „‗A_x = 0.00 kN‗“. Mit Rechnung (sol) steht
// diese davor in einer eigenen Zeile wie in StatiCulator: „B_z = 100.00 / 4.00 = 25.00 kN“ (Bruch; „=“ oder „≈“)
function reactionRes(ctx, si, comp, value, sol) {
  noteDeviation(ctx, sol, value);
  const d = ctx.d;
  const dirs = comp === 'x' ? ['right', 'left'] : ['up', 'down'];
  const name = `${letterOf(ctx, si)}_${comp}`;
  const vt = valueText(value, d);
  const shownValue = isZero(value, d) ? 0 : value;
  if (sol && sol.tex) return eq(`${supTex(ctx, si, comp)} = ${sol.tex} ${relation(sol.calc, vt)} ${vt}${unit('kN')}`) + res(reactionTex(name, shownValue, d, dirs));
  return res(reactionTex(name, shownValue, d, dirs, 'kN', sol && Number.isFinite(sol.calc) ? relation(sol.calc, vt) : '='));
}

// Kraft mit Betrag und Pfeil (Bekannt-Zeile, Zusammenfassung): „A_z = 20.00 kN ↑“, „A_x = 0.00 kN“
function forceTex(name, value, comp, digits) {
  if (isZero(value, digits)) return `${name} = ${zeroTex(digits)}`;
  const dir = comp === 'x' ? (value > 0 ? 'right' : 'left') : value > 0 ? 'up' : 'down';
  return `${name} = ${fixed(Math.abs(value), digits)}${unit('kN')}\\ ${ARROW[dir]}`;
}

// ---------------------------------------------------------------- Momentengleichung (Lager und Ritterschnitt)

// Glied „Kraft · Hebelarm“ aus einem Planer- bzw. Ritter-Glied { kind, load|support, node, comp, value, force, dir, lever, moment, sense }
function termOf(ctx, t) {
  return {
    name: t.kind === 'load' ? loadHtml(ctx, t.load, t.comp) : supHtml(ctx, t.support, t.comp),
    forceText: t.kind === 'load' ? loadValueText(ctx, t.load, t.force) : fixed(t.force, ctx.mid),
    leverText: lenText(t.lever, ctx.mid),
    lever: t.lever, moment: t.moment, sense: t.sense, dir: t.dir,
    // für die Hebelarm-Vorschau in der Skizze: Angriffspunkt, Richtung und Verweis auf Last bzw. Lager
    node: t.node, comp: t.comp, ref: t.kind === 'load' ? `L:${t.load}` : `S:${t.support}`,
  };
}

// ---------------------------------------------------------------- Hebelarm-Vorschau (app.js)
// Glieder einer Momentensumme tragen data-term (KaTeX \htmlData bzw. Tabellenzeile). Die Angaben zum Zeichnen stehen
// als JSON in einem versteckten <div class="fw-terms" data-terms="…">: je Glied { key, ref, pivotRef, px, pz (Drehpunkt
// in m), x, z (Angriffspunkt in m), comp ('x' waagrecht | 'z' senkrecht), lever, leverText, sense, tip (HTML) }.
const markTerm = (key, body) => `\\htmlData{term=${key}}{${body}}`;
const DIR_WORDS = { up: ['nach oben', 'upwards'], down: ['nach unten', 'downwards'], right: ['nach rechts', 'to the right'], left: ['nach links', 'to the left'] };
const dirWord = (dir) => (DIR_WORDS[dir] ? L(...DIR_WORDS[dir]) : '');
const senseWords = (sense) => (sense > 0
  ? L('dreht im Uhrzeigersinn ↻ → positiv', 'turns clockwise ↻ → positive')
  : sense < 0 ? L('dreht gegen den Uhrzeigersinn ↺ → negativ', 'turns anticlockwise ↺ → negative')
    : L('Wirkungslinie durch den Drehpunkt → kein Moment', 'line of action through the pivot → no moment'));

// Angaben eines bekannten Glieds t (momentTerm) bzw. der Unbekannten (unknown: { name, node, comp, ref, lever, sense });
// pivot = { node, support, name }
function termInfo(ctx, key, pivot, t) {
  const P = ctx.nodes.get(pivot.node);
  const N = ctx.nodes.get(t.node);
  if (!P || !N) return null;
  const leverText = t.leverText || lenText(t.lever, ctx.mid);
  const arm = t.sense === 0
    ? `${L('Hebelarm 0', 'lever arm 0')}: ${senseWords(0)}`
    : `${L('Hebelarm', 'lever arm')} ${groupedText(leverText)} m ${L('bis', 'to')} ${pivot.name} · ${senseWords(t.sense)}`;
  const what = t.wanted
    ? `<b>${t.name}</b> ${t.comp === 'x' ? L('gesucht, nach rechts angenommen', 'unknown, assumed to the right') : L('gesucht, nach oben angenommen', 'unknown, assumed upwards')}`
    : `<b>${t.name}</b> = ${groupText(t.forceText)} kN ${dirWord(t.dir)}`;
  return {
    key, ref: t.ref, pivotRef: `S:${pivot.support}`, px: P.x, pz: P.z, x: N.x, z: N.z, comp: t.comp,
    lever: t.lever, leverText, sense: t.sense, tip: `${what} · ${arm}`,
  };
}

const termData = (infos) => (infos.length ? `<div class="fw-terms" hidden data-terms="${escapeHtml(JSON.stringify(infos.filter(Boolean)))}"></div>` : '');

// ΣM = 0 um pointTex mit den bekannten Gliedern und der Unbekannten (Hebelarm, Drehsinn bei positivem Ansatz).
// Liefert { html (Zeilen), sol ({ tex, calc } für die Ergebniszeile), zero (Glieder ohne Hebelarm), table }.
// hover = { prefix, pivot: { node, name }, unknown: { node, comp, ref } }: Glieder für die Hebelarm-Vorschau markieren
function momentLines(ctx, { pointTex, terms, unknownSym, unknownName, unknownLever, unknownSense, hover = null }) {
  const active = terms.filter((t) => t.sense !== 0);
  const zero = terms.filter((t) => t.sense === 0);
  // Hebelarme und rechte Seite mit mindestens 3 gültigen Ziffern; heben sich grosse Glieder fast auf, mit mehr, damit
  // der Bruch mit den gezeigten Zahlen höchstens 0.1 % neben dem Ergebnis liegt
  const exact = -active.reduce((sum, t) => sum + t.sense * Number(t.forceText) * t.lever, 0) * unknownSense / unknownLever;
  let leverText = '';
  let rhsText = '';
  for (let extra = 0; extra <= 3; extra++) {
    for (const t of terms) t.leverText = lenText(t.lever, ctx.mid, ctx.sig + extra);
    leverText = lenText(unknownLever, ctx.mid, ctx.sig + extra);
    const shown = active.reduce((sum, t) => sum + t.sense * Number(t.forceText) * Number(t.leverText), 0);
    rhsText = fixed(-shown * unknownSense, ctx.mid + extra);
    const calc = Number(rhsText) / Number(leverText);
    if (!Number.isFinite(exact) || Math.abs(calc - exact) <= Math.max(1e-3 * Math.abs(exact), 0.5 * Math.pow(10, -ctx.d))) break;
  }
  const keyOf = (t) => (hover ? `${hover.prefix}:${terms.indexOf(t)}` : '');
  const unknownKey = hover ? `${hover.prefix}:u` : '';
  const marked = (key, body) => (key ? markTerm(key, body) : body);
  // Gleichung wie in allen Apps (shared/steps.js equationTex): die Unbekannte zuerst, jedes Glied mit Drehsinn davor
  const items = [{ sign: unknownSense, body: marked(unknownKey, turn(unknownSense, momentTex(unknownSym, leverText, ''))) },
    ...active.map((t) => ({ sign: t.sense, body: marked(keyOf(t), turn(t.sense, momentTex(t.forceText, t.leverText))) }))];
  let html = eq(equationTex('M', items, pointTex));
  // „B_z · 12.00 m = 240.00 kNm“ wie StatiCulator: „≈“, wenn die gezeigten Glieder nicht genau die rechte Seite ergeben
  const shownRhs = -active.reduce((sum, t) => sum + t.sense * Number(t.forceText) * Number(t.leverText), 0) * unknownSense;
  html += eq(`${unknownSym} \\cdot ${leverText}${unit('m')} ${relation(shownRhs, rhsText)} ${rhsText}${unit('kNm')}`);
  const sol = { tex: `\\dfrac{${rhsText}}{${leverText}}`, calc: Number(rhsText) / Number(leverText) };
  // Gliedertabelle wie StatiCulator (nur in Übersicht und Erklärt)
  const sense = senseHtml;
  const termAttr = (key) => (key ? ` data-term="${key}"` : '');
  const rows = terms.map((t) => `<tr${termAttr(keyOf(t))}><td>${t.name}</td><td class="num">${hnum(Number(t.forceText), ctx.mid)} kN ${ARROW_TEXT[t.dir] || ''}</td><td class="num">${t.leverText} m</td><td class="c">${sense(t.sense)}</td><td class="num">${hnum(t.moment, ctx.mid)}</td></tr>`);
  const unknownRow = `<tr class="unknown"${termAttr(unknownKey)}><td>${unknownName} (${escapeHtml(L('gesucht', 'unknown'))})</td><td class="num">?</td><td class="num">${leverText} m</td><td class="c">${sense(unknownSense)}</td><td class="num">${unknownSense > 0 ? '+' : '−'}${leverText} · ${unknownName}</td></tr>`;
  const sum = terms.reduce((s, t) => s + t.moment, 0);
  const table = `<details class="sol-details"><summary>${escapeHtml(L('Glieder der Momentensumme (Kraft · Hebelarm)', 'Terms of the moment sum (force · lever arm)'))}</summary><table class="sol-table"><thead><tr><th>${escapeHtml(L('Kraft', 'Force'))}</th><th class="num">${escapeHtml(L('Betrag', 'Magnitude'))}</th><th class="num">${escapeHtml(L('Hebelarm', 'Lever arm'))}</th><th class="c">${escapeHtml(L('Drehsinn', 'Sense'))}</th><th class="num">${escapeHtml(L('Moment', 'Moment'))} [kNm]</th></tr></thead><tbody>${unknownRow}${rows.join('')}<tr class="sum"><td colspan="4">${escapeHtml(L('Summe der bekannten Glieder', 'Sum of the known terms'))}</td><td class="num">${hnum(sum, ctx.mid)}</td></tr></tbody></table></details>`;
  // Angaben zum Zeichnen: bekannte Glieder (auch die ohne Hebelarm, sie stehen in der Tabelle) und die Unbekannte
  if (hover) {
    const infos = terms.map((t) => termInfo(ctx, keyOf(t), hover.pivot, t));
    infos.push(termInfo(ctx, unknownKey, hover.pivot, { ...hover.unknown, name: unknownName, wanted: true, lever: unknownLever, leverText, sense: unknownSense }));
    html += termData(infos);
  }
  return { html, sol, zero, table, leverText };
}

const zeroLeverNote = (ctx, zero, pointText) => (zero.length
  ? note(L(`Hebelarm 0 (Wirkungslinie durch ${pointText}): ${zero.map((t) => t.name).join(', ')}.`, `Lever arm 0 (line of action through ${pointText}): ${zero.map((t) => t.name).join(', ')}.`))
  : '');

// ---------------------------------------------------------------- 1. Statische Bestimmtheit

function freeNodeText(ctx, nodeId) {
  const bars = ctx.model.bars.filter((b) => b.a === nodeId || b.b === nodeId);
  const node = ctx.nodes.get(nodeId);
  const first = bars[0] ? ctx.nodes.get(bars[0].a === nodeId ? bars[0].b : bars[0].a) : null;
  const vertical = first && Math.abs(first.x - node.x) < 1e-9;
  const horizontal = first && Math.abs(first.z - node.z) < 1e-9;
  const si = ctx.supportAt.get(nodeId);
  const names = bars.map((b) => barHtml(ctx, b.id)).join(', ');
  const one = bars.length === 1;
  const wordDe = vertical ? 'senkrecht' : horizontal ? 'waagrecht' : 'schräg';
  const wordEn = vertical ? 'vertical' : horizontal ? 'horizontal' : 'inclined';
  const eqName = vertical ? 'ΣH' : horizontal ? 'ΣV' : 'Σ';
  const comp = vertical ? 'x' : horizontal ? 'z' : '';
  const sup = si !== undefined ? letterOf(ctx, si) : '';
  const zeroDe = sup && comp ? ` (${escapeHtml(sup)}<sub>${comp}</sub> = 0)` : '';
  return L(`Knoten ${nodeHtml(ctx, nodeId)}: ${one ? `nur ein ${wordDe}er Stab` : `nur ${wordDe}e Stäbe`} (${names})${sup ? ` und Lager ${escapeHtml(sup)}` : ''}. Quer dazu wirkt keine Last – ${comp ? `${eqName} = 0` : 'die Gleichung quer zum Stab'} lautet dort 0 = 0${zeroDe}.`,
    `Node ${nodeHtml(ctx, nodeId)}: ${one ? `only one ${wordEn} bar` : `only ${wordEn} bars`} (${names})${sup ? ` and support ${escapeHtml(sup)}` : ''}. No load acts across it – ${comp ? `${eqName} = 0` : 'the equation across the bar'} reads 0 = 0 there${zeroDe}.`);
}

function determinacyStep(ctx, det, number) {
  const { k, s, r } = det;
  const course = det.form === 'course';
  const lhsVal = course ? s : s + r;
  const rhsVal = course ? 2 * k - 3 : 2 * k;
  const rel = lhsVal === rhsVal ? '=' : lhsVal < rhsVal ? '<' : '>';
  const lhs = course ? `${s}` : rel === '=' ? `${s} + ${r}` : `${s} + ${r} = ${s + r}`;
  const rhs = course ? `2\\cdot ${k} - 3` : `2\\cdot ${k}`;
  const right = rel === '=' ? rhs : `${rhs} = ${rhsVal}`;
  const verdicts = {
    determinate: [L('statisch bestimmt', 'statically determinate'), checkMark(true)],
    mechanismUnloaded: [L('beweglich, aber im Gleichgewicht', 'movable, but in equilibrium'), '\\ {\\color{#d97706}!}'],
    mechanism: [L('trotzdem labil', 'unstable nevertheless'), checkMark(false)],
    under: [L('labil', 'unstable'), checkMark(false)],
    supports: [L('labil', 'unstable'), checkMark(false)],
    over: [L('statisch unbestimmt', 'statically indeterminate'), checkMark(false)],
  };
  const [word, mark] = verdicts[det.verdict] || [L('nicht lösbar', 'not solvable'), checkMark(false)];
  let body = eq(course ? 's = 2\\cdot k - 3' : 's + r = 2\\cdot k');
  const parts = byLetter(ctx, det.supports, (sp) => sp.index).map((sp) => `${escapeHtml(letterOf(ctx, sp.index))}: ${sp.count}`).join(', ');
  // TX-13: r = 1 in der Einzahl
  body += given(L(`k = ${k} Knoten, s = ${s} Stäbe, r = ${r} ${r === 1 ? 'Lagerkomponente' : 'Lagerkomponenten'}${parts ? ` (${parts})` : ''}`, `k = ${k} nodes, s = ${s} bars, r = ${r} ${r === 1 ? 'support component' : 'support components'}${parts ? ` (${parts})` : ''}`));
  // Gleichung als Gruppe (kein Umbruch mittendrin), das Urteil als Text dahinter (bricht am Handy sauber um)
  // UI-17: grün nur, wenn das Fachwerk statisch bestimmt ist – sonst in Textfarbe (das ✕ bzw. ! bleibt farbig)
  body += `<div class="sol-res${det.verdict === 'determinate' ? '' : ' fw-res-open'}">${tex(`{${lhs} ${rel} ${right}}${mark}`)} <span class="fw-sol-word">(${escapeHtml(word)})</span></div>`;
  const free = (det.freeNodes || []).map((id) => nodeHtml(ctx, id)).join(', ');
  const redundant = det.redundant && det.redundant.bars ? det.redundant.bars.map((id) => barHtml(ctx, id)).join(', ') : '';
  const redundantOne = Boolean(det.redundant && det.redundant.bars && det.redundant.bars.length === 1);
  const supportsMoving = !!(ctx.result && Array.isArray(ctx.result.errors) && ctx.result.errors.some((m) => m && m.code === 'supportsMechanism'));
  if (det.verdict === 'determinate') {
    body += note(L('Die Zählregel stimmt, und kein Knoten ist beweglich: Die Gleichgewichtsbedingungen reichen für alle Stab- und Lagerkräfte.', 'The count is right and no node can move: the equilibrium conditions are enough for all bar forces and support reactions.'));
  } else if (det.verdict === 'mechanismUnloaded') {
    for (const id of det.freeNodes || []) body += given(freeNodeText(ctx, id));
    body += note(L('Das Fachwerk ist hier beweglich, wird aber nur so belastet, dass es im Gleichgewicht bleibt. Die freie Gleichung ergibt im Knotenschritt nur die Kontrolle 0 = 0.', 'The truss can move here, but it is loaded only in a way that keeps it in equilibrium. In the node step the free equation is just the check 0 = 0.'));
    // RE-4: gedrückter haltender Stab – labiles Gleichgewicht
    const unloaded = ctx.result && Array.isArray(ctx.result.warnings) ? ctx.result.warnings.find((w) => w && w.code === 'mechanismUnloaded') : null;
    if (unloaded && unloaded.params && unloaded.params.compressed) body += note(L('Der haltende Stab ist gedrückt: Dieses Gleichgewicht ist labil – weicht der Knoten nur wenig seitlich aus, drückt ihn die Stabkraft weiter weg. Mit einem gezogenen Stab wäre es stabil.', 'The holding bar is in compression: this equilibrium is unstable – if the node moves slightly sideways, the bar force pushes it further away. With a bar in tension it would be stable.'));
  } else if (det.verdict === 'mechanism' && supportsMoving) {
    // in sich starr, nur die Lagerung hält nicht (Kern: supportsMechanism) – eine Diagonale hilft hier nicht
    body += note(L('Die Zählregel stimmt, und das Fachwerk ist in sich starr, aber die Lagerung hält es nicht: Die Wirkungslinien der Lagerkräfte schneiden sich in einem Punkt oder sind parallel – das Fachwerk kann sich als Ganzes drehen oder verschieben. Ohne stabile Lagerung gibt es keine Stabkräfte; ein Lager versetzen oder anders ausrichten.',
      'The count is right and the truss itself is rigid, but the supports do not hold it: the lines of action of the support reactions meet in one point or are parallel – the truss can rotate or shift as a whole. Without stable supports there are no bar forces; move a support or turn it.'));
  } else if (det.verdict === 'mechanism') {
    body += given(L(`Bewegliche Knoten: ${free}.`, `Movable nodes: ${free}.`));
    body += note(L('Die Zählregel stimmt, aber ein Teil des Fachwerks kann sich bewegen – typisch ist ein Viereck ohne Diagonale. Ohne stabiles Fachwerk gibt es keine Stabkräfte; zuerst eine Diagonale einsetzen.', 'The count is right, but part of the truss can move – typically a quadrilateral without a diagonal. An unstable truss has no bar forces; add a diagonal first.'));
  } else if (det.verdict === 'under' || det.verdict === 'supports') {
    const missing = rhsVal - lhsVal;
    body += given(L(`${missing === 1 ? 'Es fehlt 1 Stab oder Lagerkomponente' : `Es fehlen ${missing} Stäbe oder Lagerkomponenten`}${free ? `; bewegliche Knoten: ${free}` : ''}.`, `${missing === 1 ? '1 bar or support component missing' : `${missing} bars or support components missing`}${free ? `; movable nodes: ${free}` : ''}.`));
    body += note(L('Mit weniger Unbekannten als Gleichungen ist das Fachwerk labil: Es bewegt sich unter Last. Stäbe oder Lager ergänzen, dann folgt der Lösungsweg.', 'With fewer unknowns than equations the truss is unstable: it moves under load. Add bars or supports, then the worked solution follows.'));
  } else if (det.verdict === 'over') {
    const extra = det.redundant ? det.redundant.count : lhsVal - rhsVal;
    body += given(L(`${extra === 1 ? '1 Stab oder Lagerkomponente' : `${extra} Stäbe oder Lagerkomponenten`} zu viel${redundant ? `; überzählig ist ${redundantOne ? `der Stab ${redundant}` : `ein Stab aus: ${redundant}`}` : ''}.`, `${extra === 1 ? '1 bar or support component' : `${extra} bars or support components`} too many${redundant ? `; ${redundantOne ? `bar ${redundant} is redundant` : `one of these is redundant: ${redundant}`}` : ''}.`));
    body += note(L('Mit mehr Unbekannten als Gleichungen reicht das Gleichgewicht allein nicht – das Fachwerk ist statisch unbestimmt. Einen überzähligen Stab entfernen (oder ein Lager lösen), dann folgt der Lösungsweg.', 'With more unknowns than equations, equilibrium alone is not enough – the truss is statically indeterminate. Remove a redundant bar (or release a support), then the worked solution follows.'));
  }
  if (ctx.explain) body += whyDeterminacy({ k, s, r, form: det.form, verdict: det.verdict === 'mechanism' && supportsMoving ? 'supportsMechanism' : det.verdict, free, redundant, redundantOne });
  return step(number, L('Statische Bestimmtheit', 'Static determinacy'), course ? L('Festlager + Loslager: r = 3', 'pinned + roller support: r = 3') : L('allgemein: s + r = 2·k', 'general: s + r = 2·k'), body);
}

// ---------------------------------------------------------------- 2. Lagerkräfte

// Lagerkräfte als grüne Karten am Anfang des Lösungswegs wie in BeamSmith und StatiCulator (X-22): je Lager Name,
// Art (beim ersten Vorkommen mit beiden Namen) und Knoten, dazu die Kräfte als Betrag mit Pfeil
export function supportChips(model, result, { decimals = 2, roman = false } = {}) {
  if (!model || !result || !result.ok || !model.supports.length) return '';
  const ctx = makeContext(model, result, { decimals, roman });
  const d = ctx.d;
  const chips = model.supports.map((s, i) => {
    const pieces = [];
    const piece = (comp, pos, neg) => {
      const v = reactionRef(ctx, i, comp);
      if (!Number.isFinite(v)) return;
      const zero = isZero(v, d);
      pieces.push(`<span class="fw-chip-val">${supHtml(ctx, i, comp)} = ${grouped(zero ? 0 : Math.abs(v), d)}&nbsp;kN${zero ? '' : `&nbsp;${v > 0 ? pos : neg}`}</span>`);
    };
    if (reactsX(s)) piece('x', '→', '←');
    if (reactsZ(s)) piece('z', '↑', '↓');
    const type = s.kind === 'fest' ? L('Festlager (Gelenklager)', 'Pinned support') : L('Loslager (Rollenlager)', 'Roller support');
    return `<div class="chip" data-ref="S:${i}"><span class="chip-name">${escapeHtml(letterOf(ctx, i))}</span><span>${escapeHtml(`${type} · ${L('Knoten', 'node')} ${nodeName(ctx, s.node)}`)}</span><strong>${pieces.join(' · ')}</strong></div>`;
  });
  return `<div class="sol-summary fw-sol-chips">${chips.join('')}</div>`;
}

// Drehpunkt direkt im Schritt wählen wie in allen Apps (shared/steps.js pivotSwitch, X-4); app.js hört auf
// button[data-pivot]
function pivotSwitch(ctx, current) {
  const letters = [...new Set(ctx.letters)].filter(Boolean).sort();
  if (letters.length < 2) return '';
  return pivotButtons(letters, letterOf(ctx, current));
}

function momentReactionStep(ctx, reactions, number) {
  const mo = reactions.moment;
  const P = letterOf(ctx, mo.point.support);
  const u = mo.unknown;
  const U = supTex(ctx, u.support, u.comp);
  const terms = mo.terms.map((t) => termOf(ctx, t));
  const hover = { prefix: 'm', pivot: { node: mo.point.node, support: mo.point.support, name: escapeHtml(P) }, unknown: { node: u.node, comp: u.comp, ref: `S:${u.support}` } };
  const m = momentLines(ctx, { pointTex: P, terms, unknownSym: U, unknownName: supHtml(ctx, u.support, u.comp), unknownLever: u.lever, unknownSense: u.sense, hover });
  let body = m.html + reactionRes(ctx, u.support, u.comp, reactionRef(ctx, u.support, u.comp), m.sol);
  body += zeroLeverNote(ctx, m.zero, escapeHtml(P)) + m.table;
  if (ctx.explain) {
    body += noteMoment({ pivot: escapeHtml(P), unknown: supHtml(ctx, u.support, u.comp) });
    body += whyMoment({
      pivot: escapeHtml(P), unknown: supHtml(ctx, u.support, u.comp), lever: groupedText(m.leverText),
      zero: m.zero.map((t) => t.name).join(', '), loose: ctx.model.supports[mo.point.support].kind === 'los',
    });
  }
  return step(number, sumTitle('M', escapeHtml(P)), SENSE_HINT, pivotSwitch(ctx, mo.point.support) + body);
}

// Glieder für ΣH bzw. ΣV am ganzen Fachwerk: Lasten (Betrag mit Vorzeichen der Richtung) und bekannte Lagerkräfte
function axisItems(ctx, terms, comp) {
  return terms.map((t) => {
    if (t.kind === 'load') return { sign: Math.sign(t.value), sym: loadTex(ctx, t.load, comp), ...known(loadValueText(ctx, t.load, t.value)), trig: null };
    return { sign: 1, sym: supTex(ctx, t.support, comp), ...known(fixed(t.value, ctx.mid)), trig: null };
  });
}

function axisReactionStep(ctx, reactions, axis, number) {
  const a = axis === 'H' ? reactions.horizontal : reactions.vertical;
  const comp = axis === 'H' ? 'x' : 'z';
  const U = supTex(ctx, a.unknown.support, comp);
  const items = axisItems(ctx, a.terms, comp);
  const unknownItem = { sign: 1, sym: U, trig: null, unknown: true };
  let body = eq(equationTex(axis, [unknownItem, ...items].map((it) => ({ sign: it.sign, body: withTrig(it.sym, it.trig) }))));
  if (items.length) body += eq(`\\hookrightarrow\\ ${subLine([unknownItem, ...items])}${EQ0}`);
  body += reactionRes(ctx, a.unknown.support, comp, reactionRef(ctx, a.unknown.support, comp), solveFor(items, 1, null));
  if (!items.length) body += note(axis === 'H' ? t(NO_HORIZONTAL) : L('Keine senkrechten Kräfte.', 'No vertical forces.'));
  if (ctx.explain) {
    if (items.length) body += noteAxis({ axis, unknown: supHtml(ctx, a.unknown.support, comp) });
    const loose = ctx.model.supports.findIndex((s) => s.kind === 'los');
    body += whyAxis({ axis, unknown: supHtml(ctx, a.unknown.support, comp), support: escapeHtml(letterOf(ctx, a.unknown.support)), loose: axis === 'H' && loose >= 0 && loose !== a.unknown.support && reactsZ(ctx.model.supports[loose]) ? escapeHtml(letterOf(ctx, loose)) : '', hasLoads: a.terms.some((t) => t.kind === 'load') });
  }
  return step(number, sumTitle(axis), AXIS_HINT[axis], body);
}

// Kontrolle: ΣM um das andere Lager mit allen Lasten und den gefundenen Lagerkräften (gezeigte Werte)
function checkStep(ctx, reactions, number) {
  const Q = reactions.check.point;
  const Qn = ctx.nodes.get(Q.node);
  const terms = [];
  const push = (base, node, comp, value, valueTxt) => {
    if (!value) return;
    const n = ctx.nodes.get(node);
    const lever = comp === 'x' ? Math.abs(n.z - Qn.z) : Math.abs(n.x - Qn.x);
    const moment = comp === 'x' ? (n.z - Qn.z) * value : -(n.x - Qn.x) * value;
    const sense = Math.abs(moment) <= 1e-12 * Math.max(1, Math.abs(value)) ? 0 : Math.sign(moment);
    const dir = comp === 'x' ? (value > 0 ? 'right' : 'left') : value > 0 ? 'up' : 'down';
    terms.push({ ...base, forceText: valueTxt, leverText: length(lever, ctx.mid), lever, sense, node, comp, dir });
  };
  for (const l of reactions.loads) {
    push({ name: loadHtml(ctx, l.load, 'x'), ref: `L:${l.load}` }, l.node, 'x', l.fx, loadValueText(ctx, l.load, l.fx));
    push({ name: loadHtml(ctx, l.load, 'z'), ref: `L:${l.load}` }, l.node, 'z', l.fz, loadValueText(ctx, l.load, l.fz));
  }
  reactions.values.forEach((v, i) => {
    if (i === Q.support) return;
    const rx = reactionRef(ctx, i, 'x');
    const rz = reactionRef(ctx, i, 'z');
    if (rx !== null && rx !== undefined) push({ name: supHtml(ctx, i, 'x'), ref: `S:${i}` }, v.node, 'x', rx, fixed(Math.abs(rx), ctx.mid));
    if (rz !== null && rz !== undefined) push({ name: supHtml(ctx, i, 'z'), ref: `S:${i}` }, v.node, 'z', rz, fixed(Math.abs(rz), ctx.mid));
  });
  const active = terms.filter((t) => t.sense !== 0);
  // Glieder für die Hebelarm-Vorschau markieren (c:0, c:1 …)
  const items = active.map((t) => ({ sign: t.sense, body: markTerm(`c:${terms.indexOf(t)}`, turn(t.sense, momentTex(t.forceText, t.leverText))) }));
  const sum = active.reduce((s, t) => s + t.sense * Number(t.forceText) * Number(t.leverText), 0);
  const ok = Math.abs(reactions.check.residual) <= 1e-6 * Math.max(1, Math.abs(ctx.result.scale || 1));
  const Ql = letterOf(ctx, Q.support);
  const zero = fixed(0, ctx.mid);
  // „=“ ohne Klammern: davor darf die Zeile umbrechen (shared/steps.js), sonst hing „= 0.00 kNm ✓“ am letzten Glied
  // und lief am 320-px-Handy aus dem Bild
  let body = eq(`\\Sigma M_{(${Ql})} = ${signedSum(items)} ${relation(sum, zero)} ${zero}${unit('kNm')}\\ ${checkMark(ok)}`);
  body += termData(active.map((t) => termInfo(ctx, `c:${terms.indexOf(t)}`, { node: Q.node, support: Q.support, name: escapeHtml(Ql) }, t)));
  body += note(L(`Momentensumme aller Lasten und Lagerkräfte um das andere Lager ${escapeHtml(Ql)} (gerechnet mit den gerundeten Werten).`, `Moment sum of all loads and support reactions about the other support ${escapeHtml(Ql)} (with the rounded values).`));
  if (ctx.explain) body += whyCheck({ point: escapeHtml(Ql) });
  return step(number, checkTitle(escapeHtml(Ql)), SENSE_HINT, body);
}

function fixedDirectStep(ctx, plan, number, fixedNumbers) {
  const ordered = byLetter(ctx, plan.determinacy.supports, (sp) => sp.index);
  const names = ordered.map((sp) => escapeHtml(letterOf(ctx, sp.index)));
  const counts = ordered.map((sp) => sp.count).join(' + ');
  let body = eq(`r = ${counts} = ${plan.determinacy.r} > 3`);
  const where = fixedNumbers.length ? L(`${fixedNumbers.length > 1 ? 'Schritte' : 'Schritt'} ${fixedNumbers.join(' und ')}`, `${fixedNumbers.length > 1 ? 'steps' : 'step'} ${fixedNumbers.join(' and ')}`) : '';
  body += given(L(`Zwei Festlager (${names.join(', ')}): Mit ΣH, ΣV und ΣM am ganzen Fachwerk lassen sich die ${plan.determinacy.r} Lagerkomponenten nicht bestimmen. Sie folgen am Schluss aus dem Knotengleichgewicht an den Lagerknoten${where ? ` (${where})` : ''}.`,
    `Two pinned supports (${names.join(', ')}): ΣH, ΣV and ΣM for the whole truss cannot determine the ${plan.determinacy.r} support components. They follow at the end from the equilibrium of the support nodes${where ? ` (${where})` : ''}.`));
  if (ctx.explain) body += noteFixedDirect({ r: plan.determinacy.r }) + whyFixedDirect({ first: where });
  return step(number, L('Lagerkräfte', 'Support reactions'), L('zwei Festlager: erst nach den Stabkräften', 'two pinned supports: after the bar forces'), body);
}

function globalReactionStep(ctx, number) {
  const parts = [];
  ctx.model.supports.forEach((s, i) => {
    if (reactsX(s)) parts.push(reactionRes(ctx, i, 'x', reactionRef(ctx, i, 'x'), null));
    if (reactsZ(s)) parts.push(reactionRes(ctx, i, 'z', reactionRef(ctx, i, 'z'), null));
  });
  let body = parts.join('');
  body += note(L('Bei dieser Lagerung reichen ΣH, ΣV und ΣM am ganzen Fachwerk nicht. Die Lagerkräfte stammen aus dem Gesamtsystem (alle Knotengleichungen zusammen).', 'With these supports ΣH, ΣV and ΣM for the whole truss are not enough. The support reactions come from the whole system (all node equations together).'));
  if (ctx.explain) body += whyGlobal();
  return step(number, L('Lagerkräfte (Gesamtsystem)', 'Support reactions (whole system)'), '', body);
}

// ---------------------------------------------------------------- 3. Nullstäbe

function zeroStep(ctx, plan, number) {
  const hits = plan.zeroBars.hits;
  let body = '';
  if (!hits.length) {
    body += `<div class="sol-res fw-sol-text">${escapeHtml(L('keine Nullstäbe nach den Regeln 1, 2, 3', 'no zero-force bars by rules 1, 2, 3'))}</div>`;
  } else {
    const all = [];
    for (const hit of hits) {
      const name = nodeName(ctx, hit.node);
      body += eqLead(L(`Knoten ${name}, Regel ${hit.rule}:`, `Node ${name}, rule ${hit.rule}:`), hit.bars.map((id) => `${barTex(ctx, id)}${EQ0}`).join(',\\ '));
      const names = (ids) => ids.map((id) => barHtml(ctx, id)).join(L(' und ', ' and '));
      let why;
      if (hit.rule === 1) {
        why = L(`unbelastet, zwei Stäbe (${names(hit.bars)}) nicht auf einer Geraden → beide sind Nullstäbe.`, `unloaded, two bars (${names(hit.bars)}) not on one line → both are zero-force bars.`);
      } else if (hit.rule === 2) {
        const load = loadHtml(ctx, hit.reason.load);
        why = L(`zwei Stäbe, die Last ${load} wirkt in Richtung von ${barHtml(ctx, hit.reason.along)} → ${names(hit.bars)} ist Nullstab.`, `two bars, the load ${load} acts along ${barHtml(ctx, hit.reason.along)} → ${names(hit.bars)} is a zero-force bar.`);
      } else {
        why = L(`unbelastet, drei Stäbe, ${names(hit.reason.pair)} liegen auf einer Geraden → der dritte Stab ${names(hit.bars)} ist Nullstab.`, `unloaded, three bars, ${names(hit.reason.pair)} lie on one line → the third bar ${names(hit.bars)} is a zero-force bar.`);
      }
      const already = hit.already && hit.already.length ? L(` (${names(hit.already)} schon vorher erkannt)`, ` (${names(hit.already)} found before)`) : '';
      body += note(`${L(`Knoten ${escapeHtml(name)}`, `Node ${escapeHtml(name)}`)}: ${why}${already}`);
      for (const id of hit.bars) if (!all.includes(id)) all.push(id);
    }
    body += res(`${all.map((id) => barTex(ctx, id)).join(' = ')} = ${underlined(zeroTex(ctx.d))}`);
    body += note(L('In der Skizze mit „//“ markieren. Sie fallen in den folgenden Knotengleichungen weg.', 'Mark them with “//” in the sketch. They drop out of the following node equations.'));
  }
  if (ctx.explain) body += (hits.length ? '' : noteNoZeroBars()) + whyZeroBars();
  return step(number, L('Nullstäbe', 'Zero-force bars'), L('Regeln 1–3, vorab', 'rules 1–3, first'), body);
}

// ---------------------------------------------------------------- 4. Knotenverfahren

// Freischnittskizze des Knotens: Stäbe als Stummel, bekannte Stabkräfte in Zug/Druck-Richtung, Unbekannte als
// Zugpfeile (gestrichelt), Lasten und Lagerkräfte als Pfeile, Winkel wie im Kurs violett.
// Farben: Jede Rolle ist eine Gruppe <g class="fws-…" color="…"> (helle Farbe aus colors.js als Attribut, gilt auch im
// Druck und ohne CSS); Linien, Spitzen und Schrift zeichnen mit currentColor. css/solution.css stellt die Rollen im
// dunklen Thema um. Der Ausschnitt (viewBox) folgt dem Inhalt, damit kein Leerraum um die Skizze bleibt.
// Unbekannte neutral schiefergrau (noch ohne Zug/Druck-Farbe), nicht Petrol: sonst kaum vom Zug-Türkis zu trennen
const SKETCH_COLORS = {
  tension: COLORS.tension, compression: COLORS.compression, zero: '#6b7280', unknown: COLORS.unsolved,
  reaction: COLORS.reaction, angle: ANGLE_COLOR,
};

// Name mit Index, der Strich direkt am Buchstaben wie in TeX (D′ mit Index 1)
function svgName(name, rest = '') {
  const t = String(name);
  const tail = escapeHtml(rest);
  const sub = (s) => `<tspan dy="3.5" font-size="9">${s}</tspan><tspan dy="-3.5">${tail}</tspan>`;
  const m = t.match(/^([A-Za-z]+)_?(\d+)('*)$/);
  if (m) return `${escapeHtml(m[1])}${'′'.repeat(m[3].length)}${sub(m[2])}`;
  if (/^\d+$/.test(t)) return `S${sub(t)}`;
  return `${escapeHtml(t)}${tail}`;
}
// Breite einer Beschriftung in px (12 px Schrift, Index kleiner) für den Ausschnitt; das schmale Leerzeichen der
// Tausendertrennung (U+202F) zählt wie ein Punkt
const svgTextWidth = (content) => {
  const plain = content.replace(/<tspan[^>]*font-size="9"[^>]*>([^<]*)<\/tspan>/g, (m, s) => '\u0001'.repeat(s.length)).replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '_');
  let w = 0;
  for (const c of plain) w += c === '\u0001' ? 5 : /[ .,:\u202f]/.test(c) ? 3.4 : 6.9;
  return w;
};

function nodeSketch(ctx, s, groups) {
  const R = 52;
  const f = (v) => Math.round(v * 10) / 10;
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (x, y) => {
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y);
    box.y1 = Math.max(box.y1, y);
  };
  const roles = new Map(); // Rolle → Inhalte
  const add = (role, html) => {
    if (!roles.has(role)) roles.set(role, []);
    roles.get(role).push(html);
  };
  const segs = []; // gezeichnete Linien (Abnahme: Winkelzeichen nicht auf Linien setzen)
  const line = (x1, y1, x2, y2, extra = '') => {
    grow(x1, y1);
    grow(x2, y2);
    segs.push([x1, y1, x2, y2]);
    return `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="currentColor" ${extra}/>`;
  };
  const arrow = (x1, y1, x2, y2, dash) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const bx = x2 - ux * 8;
    const by = y2 - uy * 8;
    const nx = -uy * 3.6;
    const ny = ux * 3.6;
    grow(x2, y2);
    segs.push([x2, y2, bx + nx, by + ny], [x2, y2, bx - nx, by - ny], [bx + nx, by + ny, bx - nx, by - ny]);
    return line(x1, y1, bx, by, `stroke-width="1.8"${dash ? ' stroke-dasharray="4 3"' : ''}`)
      + `<path d="M${f(x2)} ${f(y2)}L${f(bx + nx)} ${f(by + ny)}L${f(bx - nx)} ${f(by - ny)}Z" fill="currentColor"/>`;
  };
  // Beschriftungen weichen einander aus (ZE-1: α/β und Stab-/Lastnamen lagen übereinander): liegt der Kasten auf einem
  // schon gesetzten, rückt sie entlang ihrer Richtung (dir) in Schritten von 6 px nach aussen
  const boxes = [];
  const boxOf = (x, y, ux, uy, content) => {
    const anchor = ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle';
    const dy = uy > 0.35 ? 11 : uy < -0.35 ? -1 : 4;
    const w = svgTextWidth(content);
    const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    return { anchor, dy, x1: left - 2, x2: left + w + 2, y1: y + dy - 12, y2: y + dy + 4 };
  };
  const hits = (b) => boxes.some((o) => Math.min(b.x2, o.x2) - Math.max(b.x1, o.x1) > 1 && Math.min(b.y2, o.y2) - Math.max(b.y1, o.y1) > 1);
  const label = (x, y, ux, uy, content, extra = '', dir = [ux, uy]) => {
    let px = x;
    let py = y;
    let b = boxOf(px, py, ux, uy, content);
    for (let k = 1; k <= 6 && hits(b); k++) {
      px = x + dir[0] * 6 * k;
      py = y + dir[1] * 6 * k;
      b = boxOf(px, py, ux, uy, content);
    }
    boxes.push(b);
    grow(b.x1, b.y1 - 1);
    grow(b.x2, b.y2 + 2);
    return `<text x="${f(px)}" y="${f(py + b.dy)}" text-anchor="${b.anchor}" fill="currentColor"${extra}>${content}</text>`;
  };
  const gap = (a, b) => {
    let d = Math.abs(a - b) % (2 * Math.PI);
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d;
  };
  const used = [];
  const bars = [...s.knownBars.map((b) => ({ ...b, known: true })), ...s.unknown.map((u) => ({ ...u, known: false }))];
  for (const b of bars) {
    const ux = b.dx / b.L;
    const uy = -b.dz / b.L;
    used.push(Math.atan2(uy, ux));
    const role = b.known ? forceKind(b.value, ctx.d) : 'unknown';
    const tint = role === 'zero' ? '' : barTint(ctx, b.bar);
    const key = tint ? `bar:${tint}` : role; // Gruppe: eigene Farbe des Stabs oder Rolle
    add('stub', line(0, 0, ux * R, uy * R, `stroke-width="3" stroke-linecap="round"${role === 'zero' ? ' stroke-dasharray="5 3"' : ''}`));
    if (role === 'zero') {
      // Nullstab „//“ wie im Kurs
      for (const off of [-3.5, 3.5]) {
        const px = ux * (R * 0.6 + off);
        const py = uy * (R * 0.6 + off);
        add(role, line(px - uy * 6 + ux * 2.5, py + ux * 6 + uy * 2.5, px + uy * 6 - ux * 2.5, py - ux * 6 - uy * 2.5, 'stroke-width="1.5"'));
      }
    } else if (role === 'compression') {
      add(key, arrow(ux * (R - 2), uy * (R - 2), ux * 11, uy * 11));
    } else {
      add(key, arrow(ux * 11, uy * 11, ux * (R - 2), uy * (R - 2), role === 'unknown'));
    }
    const text = b.known ? (role === 'zero' ? ' = 0' : ` = ${hnum(b.value, ctx.mid)}`) : '';
    add(key, label(ux * (R + 7), uy * (R + 7), ux, uy, svgName(barName(ctx, b.bar), text)));
  }
  // Last oder Lagerkraft: drückend (Spitze am Knoten), bei Überdeckung mit einem Stab ziehend (Pfeil beginnt am Knoten)
  const force = (fx, fz, role, content, dash) => {
    const F = Math.hypot(fx, fz);
    if (!(F > 0)) return;
    const ux = fx / F;
    const uy = -fz / F;
    const back = Math.atan2(-uy, -ux);
    if (used.some((a) => gap(a, back) < 0.45)) {
      add(role, arrow(ux * 9, uy * 9, ux * (R + 2), uy * (R + 2), dash));
      add(role, label(ux * (R + 9), uy * (R + 9), ux, uy, content));
      used.push(Math.atan2(uy, ux));
    } else {
      add(role, arrow(-ux * (R + 2), -uy * (R + 2), -ux * 8, -uy * 8, dash));
      add(role, label(-ux * (R + 9), -uy * (R + 9), -ux, -uy, content));
      used.push(back);
    }
  };
  for (const l of s.loads) force(l.fx, l.fz, 'load', svgName(loadLabel(ctx.model, l.load)), false);
  const supSvg = (si, comp, rest = '') => `${escapeHtml(letterOf(ctx, si))}<tspan dy="3.5" font-size="9">${comp}</tspan><tspan dy="-3.5">${escapeHtml(rest)}</tspan>`;
  if (s.reaction) {
    const { support, rx, rz } = s.reaction;
    if (rx) force(rx, 0, 'reaction', supSvg(support, 'x', ` = ${hnum(Math.abs(rx), ctx.mid)}`), false);
    if (rz) force(0, rz, 'reaction', supSvg(support, 'z', ` = ${hnum(Math.abs(rz), ctx.mid)}`), false);
  }
  if (s.kind === 'fixed' && s.support !== null) {
    force(1, 0, 'unknown', supSvg(s.support, 'x'), true);
    force(0, 1, 'unknown', supSvg(s.support, 'z'), true);
  }
  // Winkel α … zur Waagrechten: erst alle Bögen und Bezugslinien, dann die Zeichen
  const angles = [];
  const reserved = [];
  for (const g of groups) {
    const b = bars.find((x) => g.bars.includes(x.bar));
    if (!b) continue;
    const ux = b.dx / b.L;
    const uy = -b.dz / b.L;
    const hx = ux >= 0 ? 1 : -1;
    const ml = Math.hypot(hx + ux, uy) || 1;
    const mx = (hx + ux) / ml;
    const my = uy / ml;
    // zweiter Winkel an fast derselben Stelle (ZE-1): grösserer Bogen, Zeichen auf dessen Winkelhalbierender
    let r = 22;
    for (let k = 0; k < 3 && hits(boxOf(mx * (r + 9), my * (r + 9), 0, 0, g.html)); k++) r += 11;
    const keep = boxOf(mx * (r + 9), my * (r + 9), 0, 0, g.html);
    boxes.push(keep);
    reserved.push(keep);
    angles.push({ g, ux, uy, hx, mx, my, r });
  }
  for (const keep of reserved) boxes.splice(boxes.indexOf(keep), 1);
  for (const { ux, uy, hx, r } of angles) {
    add('angle', line(0, 0, hx * Math.max(34, r + 12), 0, 'stroke-width="1" stroke-dasharray="3 2"'));
    add('angle', `<path d="M${f(hx * r)} 0A${r} ${r} 0 0 ${hx * uy > 0 ? 1 : 0} ${f(ux * r)} ${f(uy * r)}" fill="none" stroke="currentColor" stroke-width="1.2"/>`);
    const a0 = 0;
    const a1 = Math.atan2(uy, ux * hx); // Bogen von der Bezugslinie zum Stab (in Richtung hx gespiegelt)
    for (let i = 0; i < 12; i++) {
      const t0 = a0 + ((a1 - a0) * i) / 12;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / 12;
      segs.push([hx * r * Math.cos(t0), r * Math.sin(t0), hx * r * Math.cos(t1), r * Math.sin(t1)]);
    }
  }
  // Länge einer Linie im Schriftbild (Kasten ohne Rand, Liang-Barsky)
  const crossing = (b) => {
    const x1 = b.x1 + 2.5;
    const x2 = b.x2 - 2.5;
    const y1 = b.y1 + 3;
    const y2 = b.y2 - 1;
    let sum = 0;
    for (const [ax, ay, bx, by] of segs) {
      const dx = bx - ax;
      const dy = by - ay;
      let t0 = 0;
      let t1 = 1;
      const ok = [[-dx, ax - x1], [dx, x2 - ax], [-dy, ay - y1], [dy, y2 - ay]].every(([p, q]) => {
        if (p === 0) return q >= 0;
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
        return t0 <= t1;
      });
      if (ok) sum += (t1 - t0) * Math.hypot(dx, dy);
    }
    return sum;
  };
  // Stelle des Zeichens: auf der Winkelhalbierenden (bei Bedarf weiter aussen), sonst neben dem Bogenfuss jenseits der
  // Bezugslinie oder jenseits des Stabs; die erste Stelle ohne Linie im Zeichen und ohne andere Beschriftung gilt
  for (const { g, ux, uy, hx, mx, my, r } of angles) {
    const s = uy > 0 ? 1 : -1;
    let nx = -uy;
    let ny = ux;
    if (nx * mx + ny * my > 0) {
      nx = -nx;
      ny = -ny;
    }
    const spots = [r + 9, r + 15, r + 21].map((d) => [mx * d, my * d])
      .concat([[hx * r, -s * 10], [ux * r + nx * 11, uy * r + ny * 11], [hx * (r + 8), -s * 10]]);
    let best = null;
    for (const [x, y] of spots) {
      const b = boxOf(x, y, 0, 0, g.html);
      const cost = crossing(b) + (hits(b) ? 100 : 0);
      if (!best || cost < best.cost - 0.01) best = { x, y, cost };
      if (cost < 0.5) break;
    }
    add('angle', label(best.x, best.y, 0, 0, g.html, ' font-style="italic"', [mx, my]));
  }
  const own = [...roles.keys()].filter((key) => key.startsWith('bar:'));
  const order = ['stub', 'zero', 'tension', 'compression', ...own, 'unknown', 'reaction', 'load', 'angle'];
  const parts = order.filter((role) => roles.has(role)).map((role) => {
    if (role === 'stub') return `<g class="fws-stub" stroke-opacity="0.28">${roles.get(role).join('')}</g>`;
    // Stab in eigener Farbe: helle Farbe als Attribut (Druck, ohne CSS), dunkle über data-barc
    if (role.startsWith('bar:')) {
      const tint = role.slice(4);
      return `<g class="fws-own" data-barc="${tint}" color="${barColor(Number(tint))}">${roles.get(role).join('')}</g>`;
    }
    if (ctx.byBar && (role === 'load' || role === 'reaction')) return `<g class="fws-${role} fws-plan" color="${BAR_MODE_LOAD}">${roles.get(role).join('')}</g>`;
    const color = SKETCH_COLORS[role];
    return `<g class="fws-${role}"${color ? ` color="${color}"` : ''}>${roles.get(role).join('')}</g>`;
  });
  parts.push('<circle cx="0" cy="0" r="3.6" fill="currentColor"/>');
  grow(-4, -4);
  grow(4, 4);
  const pad = 4;
  const x0 = Math.floor(box.x0 - pad);
  const y0 = Math.floor(box.y0 - pad);
  const w = Math.ceil(box.x1 + pad) - x0;
  const h = Math.ceil(box.y1 + pad) - y0;
  const aria = escapeHtml(L(`Freischnitt Knoten ${nodeName(ctx, s.node)}`, `Free body diagram of node ${nodeName(ctx, s.node)}`));
  return `<svg class="fw-node-fbd" viewBox="${x0} ${y0} ${w} ${h}" width="${w}" height="${h}" font-size="12" role="img" aria-label="${aria}">${parts.join('')}</svg>`;
}

// Winkelgruppen eines Knotenschritts: je verschiedenem spitzem Winkel ein Buchstabe α, β, …
function angleGroups(ctx, members) {
  const groups = [];
  for (const m of members) {
    if (m.known && m.value === 0) continue; // Nullstab: fällt weg
    if (!(m.alpha > 1e-9 && m.alpha < 90 - 1e-9)) continue; // waagrecht oder senkrecht: ohne Winkel
    let g = groups.find((x) => Math.abs(x.alpha - m.alpha) < 1e-7);
    if (!g) {
      const [t, h] = GREEK[groups.length % GREEK.length];
      const text = angleText(m.alpha, ctx.mid);
      g = { alpha: m.alpha, tex: t, html: h, text, deg: Number(text), bars: [], dx: m.dxAbs, dz: m.dzAbs };
      groups.push(g);
    }
    g.bars.push(m.bar);
  }
  return groups;
}

function angleLine(ctx, g, barsTex) {
  const dzT = length(g.dz, ctx.mid);
  const dxT = length(g.dx, ctx.mid);
  const calc = Math.atan(Number(dzT) / Number(dxT)) / DEG;
  return eq(`${g.tex} = \\arctan\\left(\\dfrac{${dzT}}{${dxT}}\\right) ${relation(calc, g.text)} ${g.text}^{\\circ}\\quad (${barsTex})`);
}

// Schräge Last in Komponenten zerlegen (Bekannt-Zeile): F_{1,x} = F·cos φ, F_{1,z} = F·sin φ
function loadComponentLine(ctx, l) {
  const info = loadInfo(ctx, l.load);
  const phi = Math.atan(Math.abs(l.fz) / Math.abs(l.fx)) / DEG;
  const phiText = angleText(phi, ctx.mid);
  const FText = length(info.F, ctx.mid);
  const part = (comp, value, fn) => {
    const text = fixed(Math.abs(value), ctx.mid);
    const calc = Number(FText) * Math[fn](Number(phiText) * DEG);
    const dir = comp === 'x' ? (value > 0 ? 'right' : 'left') : value > 0 ? 'up' : 'down';
    return `${loadTex(ctx, l.load, comp)} = ${FText}\\cdot\\${fn} ${phiText}^{\\circ} ${relation(calc, text)} ${text}${unit('kN')}\\ ${ARROW[dir]}`;
  };
  return eq(`${part('x', l.fx, 'cos')},\\qquad ${part('z', l.fz, 'sin')}`);
}

function nodeStepHtml(ctx, plan, s, number) {
  return precise(ctx, (c) => nodeStepOnce(c, plan, s, number));
}

function nodeStepOnce(ctx, plan, s, number) {
  const c = s.course;
  const mid = ctx.mid;
  const members = new Map(c.members.map((m) => [m.bar, m]));
  const groups = angleGroups(ctx, c.members);
  const trigOf = (bar, factor) => {
    if (factor === 'one') return null;
    let g = groups.find((x) => x.bars.includes(bar));
    if (!g) {
      const m = members.get(bar);
      const text = angleText(m.alpha, mid);
      g = { tex: '\\alpha', deg: Number(text) };
    }
    return { tex: `\\${factor} ${g.tex}`, f: Math[factor](g.deg * DEG) };
  };
  const found = new Map(); // in diesem Schritt gelöste Stäbe → gezeigter Wert zum Einsetzen
  const setFound = (bar, value) => found.set(bar, known(fixed(value, mid)));
  const items = (eqn) => eqn.terms.map((t) => {
    const comp = eqn.axis === 'H' ? 'x' : 'z';
    if (t.kind === 'load') return { sign: Math.sign(t.value), sym: loadTex(ctx, t.load, comp), ...known(loadValueText(ctx, t.load, t.value)), trig: null };
    if (t.kind === 'reaction') return { sign: 1, sym: supTex(ctx, t.support, t.comp), ...known(fixed(t.value, mid)), trig: null };
    const m = members.get(t.bar);
    const base = { sign: t.sign, sym: barTex(ctx, t.bar), trig: trigOf(t.bar, t.factor), bar: t.bar, tint: barTint(ctx, t.bar) };
    if (t.known) return { ...base, ...known(fixed(m.value, mid)) };
    return found.has(t.bar) ? { ...base, ...found.get(t.bar) } : { ...base, unknown: true };
  });
  const [H, V] = c.equations;
  const eqOf = (axis) => (axis === 'H' ? H : V);
  const head = (eqn, prefix = '') => `${prefix}\\Sigma ${eqn.axis}${EQ0}:\\quad`;
  const lines = [];
  let expressed = null;
  const free = plan.determinacy && plan.determinacy.verdict === 'mechanismUnloaded' && (plan.determinacy.freeNodes || []).includes(s.node);

  // Verfahren „Cramer“ (wie die Desktop-App): ΣH und ΣV mit beiden Unbekannten als 2×2-System, Matrix, Determinante Δ
  // und die Brüche Δ₁/Δ, Δ₂/Δ. Beiwerte aus den gezeigten Winkeln (4 Stellen), rechte Seite mit den gezeigten Werten.
  // Liefert die Zeilen oder null (Δ gerundet 0: dann der Kursweg).
  const cramerLines = () => {
    const [b1, b2] = s.unknown.map((u) => u.bar);
    const out = [];
    const rows = [H, V].map((eqn) => {
      const it = items(eqn);
      out.push(eq(`${head(eqn)} ${symLine(it)}${EQ0}`));
      const knownItems = it.filter((x) => !x.unknown);
      if (knownItems.length) out.push(eq(`\\hookrightarrow\\ ${subLine(it)}${EQ0}`));
      const coef = (bar) => {
        const x = it.find((y) => y.unknown && y.bar === bar);
        return x ? x.sign * (x.trig ? x.trig.f : 1) : 0;
      };
      return { c: [coef(b1), coef(b2)], r: -knownItems.reduce((acc, x) => acc + contribution(x), 0) };
    });
    const cText = (v) => (Math.abs(v) < 1e-12 ? '0' : Math.abs(Math.abs(v) - 1) < 1e-12 ? (v < 0 ? '-1' : '1') : sigText(v, COEF, ctx.sig));
    const A = rows.map((row) => row.c.map(cText));
    const R = rows.map((row) => fixed(row.r, mid));
    const det2 = (a, b, c2, d) => Number(a) * Number(d) - Number(b) * Number(c2);
    const prod = (a, d, b, c2) => `${bracket(a)}\\cdot ${bracket(d)} - ${bracket(b)}\\cdot ${bracket(c2)}`;
    const matrix = (kind, m) => `\\begin{${kind}} ${m[0][0]} & ${m[0][1]} \\\\ ${m[1][0]} & ${m[1][1]} \\end{${kind}}`;
    const D = sigText(det2(A[0][0], A[0][1], A[1][0], A[1][1]), COEF, ctx.sig);
    if (Number(D) === 0) return null;
    const D1 = sigText(det2(R[0], A[0][1], R[1], A[1][1]), COEF, ctx.sig);
    const D2 = sigText(det2(A[0][0], R[0], A[1][0], R[1]), COEF, ctx.sig);
    const S1 = barTex(ctx, b1);
    const S2 = barTex(ctx, b2);
    out.push(eq(`${matrix('pmatrix', A)}\\cdot\\begin{pmatrix} ${S1} \\\\ ${S2} \\end{pmatrix} = \\begin{pmatrix} ${R[0]} \\\\ ${R[1]} \\end{pmatrix}`));
    out.push(eq(`\\Delta = ${matrix('vmatrix', A)} = ${prod(A[0][0], A[1][1], A[0][1], A[1][0])} = ${D}`));
    out.push(eq(`\\Delta_{1} = ${matrix('vmatrix', [[R[0], A[0][1]], [R[1], A[1][1]]])} = ${prod(R[0], A[1][1], A[0][1], R[1])} = ${D1}`));
    out.push(eq(`\\Delta_{2} = ${matrix('vmatrix', [[A[0][0], R[0]], [A[1][0], R[1]]])} = ${prod(A[0][0], R[1], R[0], A[1][0])} = ${D2}`));
    out.push(barRes(ctx, b1, barRef(ctx, b1), { tex: `\\dfrac{${D1}}{${D}}`, calc: Number(D1) / Number(D) }));
    out.push(barRes(ctx, b2, barRef(ctx, b2), { tex: `\\dfrac{${D2}}{${D}}`, calc: Number(D2) / Number(D) }));
    return out;
  };
  const cramer = ctx.method === 'cramer' && s.kind === 'two' && s.unknown.length === 2 ? cramerLines() : null;
  if (cramer) lines.push(...cramer);

  for (const o of cramer ? [] : c.order) {
    if (o.method === 'direct' || o.method === 'substitute') {
      const eqn = eqOf(o.equation);
      const it = items(eqn);
      if (o.reaction) {
        // Festlager direkt: Lagerkraft als Unbekannte (nach rechts bzw. oben angesetzt)
        const U = supTex(ctx, o.support, o.reaction);
        const unknownItem = { sign: 1, sym: U, trig: null, unknown: true };
        lines.push(eq(`${head(eqn)} ${symLine([unknownItem, ...it])}${EQ0}`));
        if (it.length) lines.push(eq(`\\hookrightarrow\\ ${subLine([unknownItem, ...it])}${EQ0}`));
        lines.push(reactionRes(ctx, o.support, o.reaction, reactionRef(ctx, o.support, o.reaction), solveFor(it, 1, null)));
        continue;
      }
      lines.push(eq(`${head(eqn)} ${symLine(it)}${EQ0}`));
      const knownItems = it.filter((x) => !x.unknown);
      const u = it.find((x) => x.unknown && x.bar === o.bar);
      if (knownItems.length && u) lines.push(eq(`\\hookrightarrow\\ ${subLine(it)}${EQ0}`));
      const ref = barRef(ctx, o.bar);
      lines.push(barRes(ctx, o.bar, ref, u ? solveFor(knownItems, u.sign, u.trig) : null));
      setFound(o.bar, ref);
    } else if (o.method === 'check') {
      const eqn = eqOf(o.equation);
      const it = items(eqn);
      const ok = !(Math.abs(o.residual) > (plan.tol || 1e-9));
      const lead = L('Kontrolle', 'Check');
      if (!it.length) {
        lines.push(eqLead(lead, `${head(eqn)} 0${EQ0}\\ ${checkMark(ok)}`));
        if (free) lines.push(note(freeNodeText(ctx, s.node)));
      } else {
        const sum = it.reduce((acc, x) => acc + contribution(x), 0);
        lines.push(eqLead(lead, `${head(eqn)} ${symLine(it)}${EQ0}`));
        lines.push(eq(`\\hookrightarrow\\ ${subLine(it)} ${relation(sum, fixed(0, mid))} 0\\ ${checkMark(ok)}`));
      }
    } else if (o.method === 'express') {
      // ΣH nach S1 auflösen: S1 = p + q·S2 (Beiwerte aus den gezeigten Winkeln)
      const eqn = eqOf('H');
      const it = items(eqn);
      lines.push(eq(`${head(eqn)} ${symLine(it)}${EQ0}`));
      const knownItems = it.filter((x) => !x.unknown);
      if (knownItems.length) lines.push(eq(`\\hookrightarrow\\ ${subLine(it)}${EQ0}`));
      const u1 = it.find((x) => x.bar === o.bar);
      const u2 = it.find((x) => x.bar === o.in);
      const a = u1.sign * (u1.trig ? u1.trig.f : 1);
      const b = u2.sign * (u2.trig ? u2.trig.f : 1);
      const K = knownItems.reduce((acc, x) => acc + contribution(x), 0);
      const pText = fixed(-K / a, mid);
      const qText = sigText(-b / a, COEF, ctx.sig);
      const p = Number(pText);
      const q = Number(qText);
      const flipped = knownItems.map((x) => {
        const v = -x.sign * u1.sign * x.num;
        return { neg: v < 0, body: withTrig(x.text.replace('-', ''), x.trig) };
      });
      flipped.push({ neg: -u2.sign * u1.sign < 0, body: withTrig(u2.sym, u2.trig) });
      const numer = joinTerms(flipped);
      const frac = u1.trig ? `\\dfrac{${numer}}{${u1.trig.tex}}` : numer;
      const qAbs = qText.replace('-', '');
      const pq = p !== 0 ? `${pText} ${q < 0 ? '-' : '+'} {${qAbs}\\cdot ${u2.sym}}` : `${q < 0 ? '-' : ''}{${qAbs}\\cdot ${u2.sym}}`;
      lines.push(eq(`\\hookrightarrow\\ ${u1.sym} = ${frac} = ${pq}`));
      expressed = { bar: o.bar, other: o.in, p, q, pText, qAbs, pq };
    } else if (o.method === 'insert' && expressed) {
      // in ΣV einsetzen: S2 · (Beiwert) = Rest
      const eqn = eqOf('V');
      const it = items(eqn);
      lines.push(eq(`${head(eqn)} ${symLine(it)}${EQ0}`));
      const v1 = it.find((x) => x.bar === expressed.bar);
      const v2 = it.find((x) => x.bar === o.bar);
      v1.subst = `\\left(${expressed.pq}\\right)`;
      lines.push(eq(`\\hookrightarrow\\ ${subLine(it)}${EQ0}`));
      const knownItems = it.filter((x) => !x.unknown);
      const KV = knownItems.reduce((acc, x) => acc + contribution(x), 0);
      const d1 = v1.sign * (v1.trig ? v1.trig.f : 1);
      const e2 = v2.sign * (v2.trig ? v2.trig.f : 1);
      const rhsText = fixed(-KV - d1 * expressed.p, mid);
      const denText = sigText(d1 * expressed.q + e2, COEF, ctx.sig);
      const c1 = v1.sign * expressed.q;
      const denExpr = joinTerms([
        { neg: c1 < 0, body: withTrig(expressed.qAbs, v1.trig) },
        { neg: v2.sign < 0, body: v2.trig ? v2.trig.tex : '1' },
      ]);
      lines.push(eq(`\\hookrightarrow\\ ${v2.sym}\\cdot\\left(${denExpr}\\right) = ${rhsText}`));
      const ref = barRef(ctx, o.bar);
      lines.push(barRes(ctx, o.bar, ref, { tex: `\\dfrac{${rhsText}}{${denText}}`, calc: Number(rhsText) / Number(denText) }));
      setFound(o.bar, ref);
    } else if (o.method === 'back' && expressed) {
      const s2 = found.get(expressed.other);
      const qAbs = expressed.qAbs;
      const lead = expressed.p !== 0 ? `${expressed.pText} ${expressed.q < 0 ? '-' : '+'} ` : expressed.q < 0 ? '-' : '';
      const ref = barRef(ctx, o.bar);
      lines.push(barRes(ctx, o.bar, ref, { tex: `${lead}{${qAbs}\\cdot ${bracket(s2.text)}}`, calc: expressed.p + expressed.q * s2.num }));
      setFound(o.bar, ref);
    }
  }

  // Bekannt / Gesucht wie im Kurs (S. 5.12)
  const knownTex = [];
  for (const l of s.loads) {
    const info = loadInfo(ctx, l.load);
    if (info.inclined) knownTex.push(`${loadTex(ctx, l.load)} = ${length(info.F, mid)}${unit('kN')}`);
    else if (l.fx) knownTex.push(forceTex(loadTex(ctx, l.load), l.fx, 'x', mid));
    else if (l.fz) knownTex.push(forceTex(loadTex(ctx, l.load), l.fz, 'z', mid));
  }
  if (s.reaction) {
    if (s.reaction.rx !== null && s.reaction.rx !== undefined) knownTex.push(forceTex(supTex(ctx, s.reaction.support, 'x'), s.reaction.rx, 'x', mid));
    if (s.reaction.rz !== null && s.reaction.rz !== undefined) knownTex.push(forceTex(supTex(ctx, s.reaction.support, 'z'), s.reaction.rz, 'z', mid));
  }
  for (const b of s.knownBars) {
    knownTex.push(b.zero || b.value === 0 ? { tex: `${barTex(ctx, b.bar)} = 0`, word: L('(Nullstab)', '(zero-force bar)') } : `${barTex(ctx, b.bar)} = ${paintTex(barTint(ctx, b.bar), `${fixed(b.value, mid)}${unit('kN')}`)}`);
  }
  const wanted = s.kind === 'balance' ? '–' : s.kind === 'fixed'
    ? `${tex(`${supTex(ctx, s.support, 'x')},\\ ${supTex(ctx, s.support, 'z')}`)}`
    : `${tex(s.unknown.map((u) => barTex(ctx, u.bar)).join(',\\ '))} ${escapeHtml(L('(als Zug angesetzt)', '(assumed as tension)'))}`;
  // je Grösse eine Formel, Wörter („(Nullstab)“) als HTML dazwischen
  const knownHtml = knownTex.map((k) => (typeof k === 'string' ? tex(k) : `${tex(k.tex)} ${escapeHtml(k.word)}`)).join(', &nbsp;');
  let calc = given(`${escapeHtml(L('Bekannt', 'Known'))}: ${knownTex.length ? knownHtml : '–'}<br>${escapeHtml(L('Gesucht', 'Unknown'))}: ${wanted}`);
  for (const l of s.loads) if (loadInfo(ctx, l.load).inclined) calc += loadComponentLine(ctx, l);
  for (const g of groups) calc += angleLine(ctx, g, g.bars.map((id) => barTex(ctx, id)).join(',\\ '));
  calc += lines.join('');
  // Freischnittskizze neben der Rechnung (Kurs: „daneben eine kleine Freischnittskizze“), auf schmalen Bildschirmen darüber
  // Breit: Skizze rechts neben der Rechnung; schmal (Containerabfrage in css/solution.css): Skizze über der Rechnung
  let body = `<div class="fw-node-step"><div class="fw-node-flex"><div class="fw-node-sketch">${nodeSketch(ctx, s, groups)}</div><div class="fw-node-calc">${calc}</div></div></div>`;
  if (ctx.explain) body += noteNode({ node: nodeHtml(ctx, s.node), kind: s.kind, unknowns: s.unknown.map((u) => barHtml(ctx, u.bar)).join(L(' und ', ' and ')) });
  if (ctx.explain && s.kind !== 'balance') {
    const firstDirect = c.order.find((o) => o.method === 'direct' && o.bar !== undefined);
    const program = s.kind === 'two' && s.system && s.system.numerators && !cramer
      ? programNote({ names: s.unknown.map((u) => barHtml(ctx, u.bar)), det: hnum(s.system.det, COEF), values: s.results.map((r) => `${hnum(r.value, ctx.d)} kN`) })
      : '';
    body += whyNode({
      node: nodeHtml(ctx, s.node), kind: s.kind,
      unknowns: s.unknown.map((u) => barHtml(ctx, u.bar)).join(', '),
      method: cramer ? 'cramer' : c.order.some((o) => o.method === 'express') ? 'express' : 'direct',
      first: firstDirect ? firstDirect.equation : 'H',
      firstBar: barHtml(ctx, (firstDirect || c.order[0] || {}).bar ?? (s.unknown[0] || {}).bar),
      angles: groups.length > 0, program,
    });
  }
  const name = nodeHtml(ctx, s.node);
  const letter = s.support !== null && s.support !== undefined ? escapeHtml(letterOf(ctx, s.support)) : '';
  const title = s.kind === 'balance'
    ? L(`Knoten ${name}: Kontrolle (ΣH = 0; ΣV = 0)`, `Node ${name}: check (ΣH = 0; ΣV = 0)`)
    : s.kind === 'fixed'
    ? L(`Knoten ${name} – Lager ${letter}: (ΣH = 0; ΣV = 0)`, `Node ${name} – support ${letter}: (ΣH = 0; ΣV = 0)`)
    : L(`Knoten ${name}: (ΣH = 0; ΣV = 0)`, `Node ${name}: (ΣH = 0; ΣV = 0)`);
  const hints = [];
  if (letter && s.kind !== 'fixed') hints.push(L(`Lager ${letter}`, `support ${letter}`));
  if (s.kind === 'two') hints.push(L('2 Unbekannte, als Zug angesetzt', '2 unknowns, assumed as tension'));
  else if (s.kind === 'one') hints.push(L('1 Unbekannte, die zweite Gleichung ist Kontrolle', '1 unknown, the second equation is a check'));
  else if (s.kind === 'balance') hints.push(L('alle Kräfte bekannt: Kontrolle', 'all forces known: check'));
  else hints.push(L('alle Stabkräfte bekannt: Lagerkräfte', 'all bar forces known: support reactions'));
  hints.push(L('nach rechts und oben positiv', 'right and up positive'));
  return step(number, title, hints.join(' · '), body);
}

// ---------------------------------------------------------------- Stecken geblieben, Zusammenfassung

function stuckStep(ctx, plan, number, cutOption) {
  const st = plan.stuck;
  const open = st.openBars;
  let body = '';
  const msg = plan.notes.find((n) => /^planStuck/.test(n.code)) || { code: 'planStuck', params: { bars: open.map((id) => barName(ctx, id)), count: open.length } };
  // erster gültiger Schnitt, der einen offenen Stab trifft; ohne ihn hilft der Ritterschnitt nicht weiter
  let sug = null;
  try {
    sug = open.length ? suggestCuts(ctx.model, ctx.result, { limit: 24 }).find((c) => c.bars.some((id) => open.includes(id))) || null : null;
  } catch {
    sug = null;
  }
  if (open.length) body += given(escapeHtml(messageText({ code: msg.code, params: { ...(msg.params || {}), cut: !!sug } })));
  const reasons = {
    tooMany: (n) => L(`${n.unknown.length} unbekannte Stäbe (${n.unknown.map((id) => barHtml(ctx, id)).join(', ')})`, `${n.unknown.length} unknown bars (${n.unknown.map((id) => barHtml(ctx, id)).join(', ')})`),
    blocked: () => L('Festlager, Lagerkraft noch unbekannt', 'pinned support, support reaction still unknown'),
    singular: () => L('die beiden Unbekannten liegen auf einer Geraden', 'the two unknowns lie on one line'),
    notParallel: () => L('Restkraft nicht in Stabrichtung', 'remaining force not along the bar'),
    inactive: () => L('keine Last und keine bekannte Kraft', 'no load and no known force'),
  };
  const items = st.nodes.map((n) => `<li>${L(`Knoten ${nodeHtml(ctx, n.node)}`, `Node ${nodeHtml(ctx, n.node)}`)}: ${(reasons[n.reason] || reasons.inactive)(n)}</li>`);
  if (items.length) body += `<ul class="sol-list sol-note">${items.join('')}</ul>`;
  const cutText = sug ? sug.bars.map((id) => barHtml(ctx, id)).join(', ') : '';
  if (cutText) body += given(L(`Weiter mit dem Ritterschnitt, z. B. durch ${cutText} (Karte „Ritterschnitt“).`, `Continue with the method of sections, e.g. through ${cutText} (card “Method of sections”).`));
  if (Array.isArray(cutOption) && cutOption.some((id) => open.includes(id))) {
    body += note(L(`Der gewählte Schnitt (${cutOption.map((id) => barHtml(ctx, id)).join(', ')}) enthält offene Stäbe – die Rechnung steht in der Karte „Ritterschnitt“.`, `The chosen section (${cutOption.map((id) => barHtml(ctx, id)).join(', ')}) contains open bars – the calculation is in the card “Method of sections”.`));
  }
  for (const id of open) body += barRes(ctx, id, barRef(ctx, id), null, L(' – aus dem Gesamtsystem', ' – from the whole system'));
  for (const si of st.missingReactions || []) {
    const s = ctx.model.supports[si];
    if (reactsX(s)) body += reactionRes(ctx, si, 'x', reactionRef(ctx, si, 'x'), null);
    if (reactsZ(s)) body += reactionRes(ctx, si, 'z', reactionRef(ctx, si, 'z'), null);
  }
  if (ctx.explain) body += noteStuck({ list: items.length > 0 }) + whyStuck({ open: open.map((id) => barHtml(ctx, id)).join(', '), cut: cutText });
  return step(number, L('Knotenverfahren bleibt stecken', 'Method of joints gets stuck'), L('offene Stäbe aus dem Gesamtsystem', 'open bars from the whole system'), body);
}

// Reihenfolge wie in den Kurstabellen: O, U, D, V, dann der Rest; innerhalb der Gruppe nach Nummer, gestrichen danach
export function sortedBarIds(model) {
  const groups = ['O', 'U', 'D', 'V'];
  const list = model.bars.map((bar, i) => {
    const m = /^([OUDV])_?\{?(\d+)\}?(['′’]*)$/i.exec(String(bar.name || '').trim());
    return { id: bar.id, i, g: m ? { group: m[1].toUpperCase(), index: Number(m[2]), prime: m[3].length } : null };
  });
  const rank = (e) => (e.g ? groups.indexOf(e.g.group) : groups.length);
  return list.sort((p, q) => rank(p) - rank(q) || (p.g && q.g ? p.g.index - q.g.index || p.g.prime - q.g.prime : 0) || p.i - q.i).map((e) => e.id);
}

function summaryStep(ctx, number, extra = '') {
  const d = ctx.d;
  const rows = sortedBarIds(ctx.model).map((id) => {
    const N = barRef(ctx, id);
    let cells;
    if (!Number.isFinite(N)) cells = '<td class="num">–</td><td class="num">–</td>';
    else if (N === 0) cells = `<td class="num c" colspan="2">0 (${escapeHtml(L('Nullstab', 'zero-force bar'))})</td>`;
    else if (N < 0) cells = `<td class="num fw-sol-c" style="--fw-col:${COLORS.compressionInk}">${grouped(-N, d)}</td><td class="num"></td>`;
    else cells = `<td class="num"></td><td class="num fw-sol-t" style="--fw-col:${COLORS.tensionInk}">${grouped(N, d)}</td>`;
    return `<tr data-ref="A:${id}"><td>${barHtml(ctx, id)}</td>${cells}</tr>`;
  });
  const table = `<table class="sol-table fw-sol-summary" style="margin-top:0"><thead><tr><th scope="col">${escapeHtml(L('Stab', 'Bar'))}</th><th scope="col" class="num">${escapeHtml(L('Druck', 'Compression'))} [kN]</th><th scope="col" class="num">${escapeHtml(L('Zug', 'Tension'))} [kN]</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  let body = `<div class="sol-res fw-sol-table">${table}</div>`;
  const parts = [];
  ctx.model.supports.forEach((s, i) => {
    if (reactsX(s)) parts.push(forceTex(supTex(ctx, i, 'x'), reactionRef(ctx, i, 'x'), 'x', d));
    if (reactsZ(s)) parts.push(forceTex(supTex(ctx, i, 'z'), reactionRef(ctx, i, 'z'), 'z', d));
  });
  if (parts.length) body += res(parts.join(',\\qquad '));
  body += extra;
  if (ctx.explain) body += noteSummary() + whySummary();
  // Kopf oben bündig neben der hohen Tabelle (css/solution.css .fw-sol-top)
  return step(number, L('Zusammenfassung', 'Summary'), L('Stabkräfte: Druck als Betrag, Zug positiv · Lagerkräfte als Betrag mit Pfeil', 'bar forces: compression as magnitude, tension positive · support reactions as magnitude with arrow'), body)
    .replace('<section class="sol-step">', '<section class="sol-step fw-sol-top">');
}

// ---------------------------------------------------------------- Lösungsweg

// Kurs „ΣM = 0 (DP: A)“: Liegt der Drehpunkt des Plans nicht bei A (z. B. LA-1 A5 mit A als Loslager), den Plan mit
// pivot 'A' neu rechnen (nur die Lagerreaktionen ändern sich). options.pivot === 'fixed' behält den Desktop-Weg.
// Ohne eigene Wahl (opts.pivot fehlt) rechnet der Lösungsweg ΣM um A; mit opts.pivot = 'fixed' oder einem
// Lagerbuchstaben gilt der übergebene Plan (die Seite plant schon mit dem gewählten Drehpunkt).
function coursePlan(model, result, plan, opts) {
  if (!plan || !plan.ok || !plan.reactions || plan.reactions.method !== 'moment' || opts.pivot) return plan;
  const letters = supportLetters(model);
  if (letters[plan.reactions.pivot.support] === 'A' || !letters.includes('A')) return plan;
  try {
    const p = planSolution(model, result, { nullCheck: plan.zeroBars.enabled, roman: !!opts.roman, pivot: 'A' });
    if (p && p.ok && p.reactions && p.reactions.method === 'moment' && !p.mismatches.length) return p;
  } catch {
    // Rückfall: Plan wie geliefert
  }
  return plan;
}

// ---------------------------------------------------------------- Verfahren der Stabkräfte

// Kopfzeile: welches Verfahren gerechnet wird (bleibt auch in der Stufe „Prüfung“ stehen)
function methodNote(ctx, cutNumbers = []) {
  const line = (de, en) => `<p class="sol-note sol-given fw-sol-method"><b>${escapeHtml(L('Verfahren', 'Method'))}:</b> ${L(de, en)}</p>`;
  if (ctx.method === 'cramer') {
    return line('Knotenverfahren mit der Cramer’schen Regel – je Knoten ΣH = 0 und ΣV = 0 als lineares 2×2-Gleichungssystem, gelöst mit Determinanten.',
      'method of joints with Cramer’s rule – at each node ΣH = 0 and ΣV = 0 as a linear 2×2 system of equations, solved with determinants.');
  }
  if (ctx.method === 'ritter') {
    const list = cutNumbers.map((k) => `${k}–${k}`).join(', ');
    return line(`Ritterschnitt zuerst${list ? ` (Schnitt ${list})` : ''}, die übrigen Stäbe am Knoten mit ΣH = 0 und ΣV = 0.`,
      `method of sections first${list ? ` (section ${list})` : ''}, the remaining bars at the nodes with ΣH = 0 and ΣV = 0.`);
  }
  return line('Knotenverfahren – je Knoten ΣH = 0 und ΣV = 0, gelöst durch Einsetzen.',
    'method of joints – at each node ΣH = 0 and ΣV = 0, solved by substitution.');
}

// Verfahren „Ritterschnitt“ (Desktop-Modus „automatisch“, im Kursstil): zuerst der gewählte Schnitt (opts.cut,
// opts.cutNumber), dann die nummerierten Schnitte aus suggestCuts in der Reihenfolge der Ritter-Karte, bis etwa die
// Hälfte der Stäbe bestimmt ist (höchstens RITTER_MAX_CUTS Schnitte; jeder Stab nur einmal, Bekanntes wird nicht
// wiederholt). Die übrigen Stäbe am Knoten (nodeStep mit den schon bekannten Stäben), bei zwei Festlagern am Schluss die
// Lagerknoten; was weder Schnitt noch Knoten erreicht, aus dem Gesamtsystem. Liefert { blocks, n, cuts, chosenError }.
const RITTER_MAX_CUTS = 6;
function ritterProcedure(ctx, p, opts, start) {
  const { model, result } = ctx;
  const blocks = [];
  let n = start;
  const known = new Set();
  if (p.zeroBars && p.zeroBars.enabled) for (const hit of p.zeroBars.hits) for (const id of hit.bars) known.add(id);
  const target = Math.ceil(model.bars.length / 2);
  const cuts = [];
  const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
  const take = (bars, number) => {
    const ids = bars.map(Number);
    const fresh = ids.filter((id) => !known.has(id));
    if (!fresh.length) return null;
    let c;
    try {
      c = ritterCut(model, result, ids, { only: fresh, roman: ctx.roman });
    } catch {
      return null;
    }
    if (!c || !c.ok) return c || null;
    cuts.push({ cut: c, number, bars: ids });
    fresh.forEach((id) => known.add(id));
    return c;
  };
  let chosenError = null;
  if (Array.isArray(opts.cut) && opts.cut.length >= 2) {
    const number = Number.isInteger(opts.cutNumber) && opts.cutNumber > 0 ? opts.cutNumber : 1;
    const c = take(opts.cut, number);
    if (c && c.ok === false) chosenError = c.error;
  }
  let suggestions = [];
  try {
    suggestions = suggestCuts(model, result, { limit: 40 });
  } catch {
    suggestions = [];
  }
  for (const sg of suggestions) {
    if (cuts.length >= RITTER_MAX_CUTS || known.size >= target) break;
    if (cuts.some((c) => sameSet(c.bars, sg.bars))) continue;
    take(sg.bars, sg.number);
  }
  for (const c of cuts) {
    const steps = ritterSteps(ctx, c.cut, c.number, n + 1);
    blocks.push(...steps);
    n += steps.length;
  }
  // übrige Stäbe am Knoten: immer ein Knoten mit höchstens 2 unbekannten Stäben, alle anderen schon bekannt
  const fixedDirect = p.reactions && p.reactions.method === 'fixedDirect';
  const barsAt = (id) => model.bars.filter((b) => b.a === id || b.b === id);
  let progress = true;
  while (progress) {
    progress = false;
    for (const node of model.nodes) {
      if (fixedDirect && ctx.supportAt.has(node.id)) continue; // Lagerkräfte erst am Schluss
      const open = barsAt(node.id).filter((b) => !known.has(b.id)).map((b) => b.id);
      if (!open.length || open.length > 2) continue;
      let st = null;
      try {
        st = nodeStep(model, result, node.id, { unknown: open, roman: ctx.roman });
      } catch {
        st = null;
      }
      if (!st || !st.ok) continue;
      blocks.push(nodeStepHtml(ctx, p, st, ++n));
      open.forEach((id) => known.add(id));
      progress = true;
    }
  }
  const rest = model.bars.filter((b) => !known.has(b.id)).map((b) => b.id);
  if (rest.length) {
    const names = rest.map((id) => barHtml(ctx, id)).join(', ');
    let body = given(L(`Weder ein Schnitt noch ein Knoten mit höchstens 2 Unbekannten erreicht ${names}; die Werte stammen aus dem Gesamtsystem.`,
      `Neither a section nor a node with at most 2 unknowns reaches ${names}; the values come from the whole system.`));
    for (const id of rest) body += barRes(ctx, id, barRef(ctx, id), null, L(' – aus dem Gesamtsystem', ' – from the whole system'));
    if (ctx.explain) body += noteRemaining();
    blocks.push(step(++n, L('Übrige Stäbe', 'Remaining bars'), L('aus dem Gesamtsystem', 'from the whole system'), body));
  }
  if (fixedDirect) for (const s of p.steps.filter((x) => x.kind === 'fixed')) blocks.push(nodeStepHtml(ctx, p, s, ++n));
  return { blocks, n, cuts: cuts.map((c) => c.number), chosenError };
}

// Stufe „Erklärt“: je Schritt die Box „Begriffe“ mit den neuen Formelzeichen (shared/design-terms.js, Liste terms.js),
// vor der „Warum?“-Box; jeder Begriff nur beim ersten Schritt, in dem er vorkommt (seen je Lösungsweg bzw. Ritterschnitt).
// Ohne KaTeX (Node-Tests) gibt es keine Formel-Annotationen und damit keine Box.
function withTerms(ctx, blocks) {
  if (!ctx.explain) return blocks;
  const seen = new Set();
  return blocks.map((html) => {
    const box = termsBox(html, seen, FACHWERK_TERMS);
    if (!box) return html;
    const at = html.indexOf('<details class="why"');
    if (at >= 0) return html.slice(0, at) + box + html.slice(at);
    const end = html.lastIndexOf('</section>');
    return end >= 0 ? html.slice(0, end) + box + html.slice(end) : html + box;
  });
}

// renderSolution(model, result, plan, { decimals, roman, explain, nullCheck, lang, cut, cutNumber, pivot, method })
// → HTML-String. plan = planSolution(…) oder null (dann nur Bestimmtheit und Ergebnisse). lang ist nur Information
// (Sprache über L()). method: 'joints' (Standard, Knotenverfahren mit Einsetzen wie im Kurs) | 'cramer'
// (Knotenverfahren mit 2×2-System und Cramer wie die Desktop-App) | 'ritter' (Ritterschnitt zuerst, Rest am Knoten).
export function renderSolution(model, result, plan, opts = {}) {
  if (!model || !result) return '';
  if (result.status === 'empty') {
    return `<p class="sol-blocked">${escapeHtml(L('Noch kein Fachwerk – Knoten und Stäbe eingeben oder ein Beispiel wählen.', 'No truss yet – enter nodes and bars or choose an example.'))}</p>`;
  }
  if (result.status === 'invalid' || result.status === 'noSupport') {
    return `<p class="sol-blocked">${escapeHtml(L('Noch kein Lösungsweg: zuerst die rote Meldung oben beheben.', 'No worked solution yet: first fix the red message above.'))}</p>`;
  }
  const ctx = makeContext(model, result, opts);
  const approxStart = approxMark();
  const p = result.ok ? coursePlan(model, result, plan, opts) : null;
  const det = p && p.determinacy ? p.determinacy : countDeterminacy(model, result);
  const blocks = [];
  let n = 0;
  blocks.push(determinacyStep(ctx, det, ++n));
  if (!result.ok) return roundingNote(approxStart) + withTerms(ctx, blocks).join('');
  // Kopf: Hinweis zu „≈“ (nur wenn eins vorkommt), grüne Lagerkarten, Verfahren
  const chips = supportChips(model, result, opts);
  if (!p || !p.ok) {
    blocks.push(summaryStep(ctx, ++n, note(L('Der Rechenweg Knoten für Knoten ist nicht verfügbar; die Werte stammen aus dem Gesamtsystem.', 'The node-by-node calculation is not available; the values come from the whole system.'))));
    return roundingNote(approxStart) + chips + withTerms(ctx, blocks).join('');
  }

  // 2. Lagerkräfte
  const r = p.reactions;
  const zeroCount = p.zeroBars && p.zeroBars.enabled ? 1 : 0;
  if (r.method === 'moment') {
    for (const key of r.order) {
      if (key === 'M') blocks.push(momentReactionStep(ctx, r, ++n));
      else blocks.push(axisReactionStep(ctx, r, key, ++n));
    }
    if (r.check) blocks.push(checkStep(ctx, r, ++n));
  } else if (r.method === 'fixedDirect') {
    const base = n + 1 + zeroCount;
    // Schrittnummern der Lagerknoten (beim Ritterschnitt stehen sie erst nach den Schnitten: ohne Nummer)
    const fixedNumbers = ctx.method === 'ritter' ? [] : p.steps.map((s, i) => (s.kind === 'fixed' ? base + i + 1 : null)).filter((v) => v !== null);
    blocks.push(fixedDirectStep(ctx, p, ++n, fixedNumbers));
  } else {
    blocks.push(globalReactionStep(ctx, ++n));
  }

  // 3. Nullstäbe
  if (zeroCount) blocks.push(zeroStep(ctx, p, ++n));

  // 4. Stabkräfte nach dem gewählten Verfahren
  let cutNumbers = [];
  let chosenError = null;
  if (ctx.method === 'ritter') {
    const rp = ritterProcedure(ctx, p, opts, n);
    blocks.push(...rp.blocks);
    n = rp.n;
    cutNumbers = rp.cuts;
    chosenError = rp.chosenError;
  } else {
    for (const s of p.steps) blocks.push(nodeStepHtml(ctx, p, s, ++n));
    if (p.stuck) blocks.push(stuckStep(ctx, p, ++n, opts.cut));
  }

  // 5. Zusammenfassung
  const warn = p.mismatches && p.mismatches.length ? `<div class="sol-error">${escapeHtml(messageText({ code: 'planMismatch', params: { count: p.mismatches.length } }))}</div>` : '';
  blocks.push(summaryStep(ctx, ++n, warn));
  const chosen = chosenError ? `<p class="sol-note">${escapeHtml(L('Der gewählte Schnitt lässt sich nicht rechnen:', 'The chosen section cannot be calculated:'))} ${escapeHtml(messageText(chosenError))}</p>` : '';
  return roundingNote(approxStart) + chips + methodNote(ctx, cutNumbers) + chosen + withTerms(ctx, blocks).join('');
}

// ---------------------------------------------------------------- Ritterschnitt

function partWords(ctx, cut) {
  const mean = (ids, key) => ids.reduce((s, id) => s + ctx.nodes.get(id)[key], 0) / ids.length;
  const [a, b] = cut.sides;
  const horizontal = Math.abs(mean(a.nodes, 'x') - mean(b.nodes, 'x')) > 1e-6;
  const first = cut.side === 0;
  if (horizontal) return first ? [L('linken', 'left'), L('linker', 'left')] : [L('rechten', 'right'), L('rechter', 'right')];
  return first ? [L('unteren', 'lower'), L('unterer', 'lower')] : [L('oberen', 'upper'), L('oberer', 'upper')];
}

function ritterEquationStep(ctx, cut, e, number) {
  return precise(ctx, (c) => ritterEquationOnce(c, cut, e, number));
}

function ritterEquationOnce(ctx, cut, e, number) {
  const T = barTex(ctx, e.bar);
  const Hb = barHtml(ctx, e.bar);
  const ref = barRef(ctx, e.bar);
  const mid = ctx.mid;
  let body = '';
  let title;
  let hint;
  if (e.type === 'M') {
    const atNode = e.point.node !== null && e.point.node !== undefined;
    const pointTex = atNode ? nodeTex(ctx, e.point.node) : 'R';
    const pointName = atNode ? nodeHtml(ctx, e.point.node) : 'R';
    const others = e.point.bars.map((id) => barHtml(ctx, id)).join(L(' und ', ' and '));
    title = L(`${Hb} aus ΣM = 0 (DP: ${pointName})`, `${Hb} from ΣM = 0 (about ${pointName})`);
    hint = `${e.point.bars.length === 1
      ? L(`Drehpunkt auf ${others} – dessen Hebelarm ist 0`, `pivot on ${others} – its lever arm is 0`)
      : L(`Drehpunkt: Schnittpunkt von ${others}`, `pivot: intersection of ${others}`)} · ${t(SENSE_HINT)}`;
    if (!atNode) body += given(L(`R = Schnittpunkt der Wirkungslinien von ${others}: x = ${length(e.point.x, mid)} m, z = ${length(e.point.z, mid)} m`, `R = intersection of the lines of action of ${others}: x = ${length(e.point.x, mid)} m, z = ${length(e.point.z, mid)} m`));
    const terms = e.terms.map((t) => termOf(ctx, t));
    const m = momentLines(ctx, { pointTex, terms, unknownSym: T, unknownName: Hb, unknownLever: e.unknown.lever, unknownSense: e.unknown.sense });
    body += m.html + barRes(ctx, e.bar, ref, m.sol) + zeroLeverNote(ctx, m.zero, atNode ? L(`Knoten ${pointName}`, `node ${pointName}`) : pointName) + m.table;
    if (ctx.explain) body += noteRitterPoint({ bar: Hb, point: atNode ? L(`Knoten ${pointName}`, `node ${pointName}`) : 'R', others, single: e.point.bars.length === 1 });
    if (ctx.explain && e.point.bars.length === 1) {
      body += why(L(`Warum um Knoten ${pointName}?`, `Why about node ${pointName}?`), [
        L(`Der Knoten ${pointName} liegt auf dem anderen geschnittenen Stab ${others}: Dessen Hebelarm ist 0, in ΣM = 0 bleibt nur <b>${Hb}</b> (Hebelarm ${groupedText(m.leverText)} m).`,
          `Node ${pointName} lies on the other cut bar ${others}: its lever arm is 0, so only <b>${Hb}</b> is unknown in ΣM = 0 (lever arm ${groupedText(m.leverText)} m).`),
      ]);
    } else if (ctx.explain) body += whyRitterPoint({ bar: Hb, point: atNode ? L(`Knoten ${pointName}`, `node ${pointName}`) : 'R', others, lever: groupedText(m.leverText), node: atNode, zero: m.zero.map((t) => t.name).join(', ') });
  } else {
    const axis = e.type === 'P' ? 'F_{\\perp}' : e.type;
    const comp = e.type === 'V' ? 'z' : 'x';
    const others = e.parallel.map((id) => barHtml(ctx, id)).join(L(' und ', ' and '));
    title = L(`${Hb} aus Σ${e.type === 'P' ? 'F⊥' : e.type} = 0`, `${Hb} from Σ${e.type === 'P' ? 'F⊥' : e.type} = 0`);
    hint = e.parallel.length === 1
      ? L(`${others} hat keinen ${e.type === 'V' ? 'senkrechten' : e.type === 'H' ? 'waagrechten' : 'dazu senkrechten'} Anteil – fällt weg`, `${others} has no ${e.type === 'V' ? 'vertical' : e.type === 'H' ? 'horizontal' : 'perpendicular'} component – drops out`)
      : L(`${others} parallel – kein Schnittpunkt`, `${others} parallel – no intersection`);
    const mem = cut.members.find((mm) => mm.bar === e.bar);
    const dxA = Math.abs(mem.dx);
    const dzA = Math.abs(mem.dz);
    const coef = e.unknown.coef;
    let trig = null;
    if (e.type === 'P') {
      const text = sigText(Math.abs(coef), COEF, ctx.sig);
      trig = { tex: text, f: Number(text) };
    } else if (dxA > 1e-9 && dzA > 1e-9) {
      const text = angleText(Math.atan(dzA / dxA) / DEG, mid);
      const g = { tex: '\\alpha', text, deg: Number(text), dz: dzA, dx: dxA };
      body += angleLine(ctx, g, T);
      const fn = e.type === 'V' ? 'sin' : 'cos';
      trig = { tex: `\\${fn}\\alpha`, f: Math[fn](g.deg * DEG) };
    }
    const items = e.terms.map((t) => {
      if (e.type === 'P') {
        const sym = t.kind === 'load' ? `{${loadTex(ctx, t.load)}}_{\\perp}` : `{${letterOf(ctx, t.support)}}_{\\perp}`;
        return { sign: Math.sign(t.value), sym, ...known(fixed(Math.abs(t.value), mid)), trig: null };
      }
      if (t.kind === 'load') return { sign: Math.sign(t.value), sym: loadTex(ctx, t.load, comp), ...known(loadValueText(ctx, t.load, t.value)), trig: null };
      return { sign: 1, sym: supTex(ctx, t.support, comp), ...known(fixed(t.value, mid)), trig: null };
    });
    const unknownItem = { sign: Math.sign(coef) || 1, sym: T, trig, unknown: true };
    body += eq(`\\Sigma ${axis}${EQ0}:\\quad ${symLine([...items, unknownItem])}${EQ0}`);
    if (items.length) body += eq(`\\hookrightarrow\\ ${subLine([...items, unknownItem])}${EQ0}`);
    body += barRes(ctx, e.bar, ref, solveFor(items, unknownItem.sign, trig));
    if (ctx.explain) body += noteRitterAxis({ bar: Hb, others, count: e.parallel.length, axis: e.type });
    if (ctx.explain && e.parallel.length === 1) {
      body += why(L(`Warum Σ${e.type === 'P' ? 'F⊥' : e.type}?`, `Why Σ${e.type === 'P' ? 'F⊥' : e.type}?`), [
        L(`Der andere geschnittene Stab ${others} hat in dieser Richtung keinen Anteil: In der Gleichung bleibt nur <b>${Hb}</b>.`, `The other cut bar ${others} has no component in this direction: only <b>${Hb}</b> remains in the equation.`),
      ]);
    } else if (ctx.explain) body += whyRitterParallel({ bar: Hb, others, axis: e.type });
  }
  const ok = Number.isFinite(e.diff) ? e.diff <= (cut.tol || 1e-9) : true;
  body += note(L(`Kontrolle mit dem Gesamtsystem: ${Hb} = ${hnum(ref, ctx.d)} kN ${ok ? '✓' : '✗'}`, `Check with the whole system: ${Hb} = ${hnum(ref, ctx.d)} kN ${ok ? '✓' : '✗'}`));
  return step(number, title, hint, body);
}

// renderRitter(model, result, cut, { decimals, roman, explain, number }) → HTML-String; cut aus ritterCut bzw. ritterForBar
export function renderRitter(model, result, cut, opts = {}) {
  if (!cut) return '';
  if (cut.ok === false) return `<div class="sol-error">${escapeHtml(messageText(cut.error || { code: 'ritterNoResult' }))}</div>`;
  if (!model || !result || !result.ok) return `<div class="sol-error">${escapeHtml(messageText({ code: 'ritterNoResult' }))}</div>`;
  const ctx = makeContext(model, result, opts);
  // Schnittnummer „n–n“: opts.number (z. B. Nummer des Vorschlags), sonst aus ritterForBar, sonst 1
  const number = Number.isInteger(opts.number) && opts.number > 0 ? opts.number : cut.cut && cut.cut.number ? cut.cut.number : 1;
  const approxStart = approxMark();
  const steps = withTerms(ctx, ritterSteps(ctx, cut, number, 1)).join('');
  return roundingNote(approxStart) + steps;
}

// Schritte eines Ritterschnitts: Kopf „Schnitt n–n“ mit der Schrittnummer first, danach je Stab eine Gleichung
// (auch im Lösungsweg mit dem Verfahren „Ritterschnitt“)
function ritterSteps(ctx, cut, number, first) {
  const part = cut.sides[cut.side];
  const [partAcc, partNom] = partWords(ctx, cut);
  const cap = (w) => `${w.charAt(0).toUpperCase()}${w.slice(1)}`;
  const supports = byLetter(ctx, part.supports).map((si) => escapeHtml(letterOf(ctx, si)));
  const nodes = part.nodes.map((id) => nodeName(ctx, id)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(escapeHtml).join(', ');
  const bars = cut.bars.map((id) => barHtml(ctx, id)).join(', ');
  let body = given(L(`Geschnitten: ${bars}. Gerechnet am ${partAcc} Teil${supports.length ? ` mit Lager ${supports.join(', ')}` : ''} (Knoten ${nodes}).`,
    `Cut: ${bars}. Calculated on the ${partAcc} part${supports.length ? ` with ${supports.length > 1 ? 'supports' : 'support'} ${supports.join(', ')}` : ''} (${part.nodes.length === 1 ? 'node' : 'nodes'} ${nodes}).`));
  const forces = [];
  for (const f of cut.known) {
    if (f.kind === 'load') {
      const info = loadInfo(ctx, f.load);
      if (info.inclined) {
        forces.push(forceTex(loadTex(ctx, f.load, 'x'), f.fx, 'x', ctx.mid), forceTex(loadTex(ctx, f.load, 'z'), f.fz, 'z', ctx.mid));
      } else if (f.fx) forces.push(forceTex(loadTex(ctx, f.load), f.fx, 'x', ctx.mid));
      else if (f.fz) forces.push(forceTex(loadTex(ctx, f.load), f.fz, 'z', ctx.mid));
    } else {
      if (f.fx) forces.push(forceTex(supTex(ctx, f.support, 'x'), f.fx, 'x', ctx.mid));
      if (f.fz) forces.push(forceTex(supTex(ctx, f.support, 'z'), f.fz, 'z', ctx.mid));
    }
  }
  body += forces.length
    ? eqLead(L('Am Teil:', 'On the part:'), forces.join(',\\qquad '))
    : `<div class="sol-eq fw-sol-text">${escapeHtml(L('Am Teil wirkt keine äussere Kraft.', 'No external force acts on the part.'))}</div>`;
  if (cut.trivial) body += res(`${cut.bars.map((id) => barTex(ctx, id)).join(' = ')} = ${underlined(zeroTex(ctx.d))}`);
  // Seitenwahl begründen (ritter.js: sideReason)
  if (cut.sideReason === 'shorter') body += note(L(`Gerechnet am kürzeren Teil: Am Teil mit Lager A wirken ${cut.sides[cut.sideA].terms} Kraftkomponenten, hier nur ${part.terms}. Beide Teile geben dasselbe Ergebnis.`, `Calculated on the shorter part: ${cut.sides[cut.sideA].terms} force components act on the part with support A, only ${part.terms} here. Both parts give the same result.`));
  else if (cut.sideReason === 'reactions') body += note(L('Gerechnet am Teil ohne Lager: Bei dieser Lagerung kommen die Lagerkräfte nur aus dem Gesamtsystem.', 'Calculated on the part without supports: with these supports the support reactions come only from the whole system.'));
  if (cut.reactionSource === 'equilibrium') body += note(L('Lagerkräfte aus ΣM, ΣH und ΣV am ganzen Fachwerk (Lösungsweg, Schritte ΣM, ΣH und ΣV).', 'Support reactions from ΣM, ΣH and ΣV for the whole truss (worked solution, steps ΣM, ΣH and ΣV).'));
  else if (cut.reactionSource === 'global') body += note(L('Lagerkräfte aus dem Gesamtsystem (zwei Festlager bzw. mehr als zwei Lager).', 'Support reactions from the whole system (two pinned supports or more than two supports).'));
  body += note(L('Die geschnittenen Stäbe werden als Zug angesetzt (Pfeil vom Teil weg); ein negatives Ergebnis heisst Druck.', 'The cut bars are assumed in tension (arrow away from the part); a negative result means compression.'));
  if (ctx.explain && cut.bars.length === 2) {
    body += why(L('Warum nur zwei Stäbe?', 'Why only two bars?'), [
      L(`Hier trennen schon zwei Stäbe (${bars}) den Teil ab: zwei Unbekannte. ΣM um einen Knoten auf dem einen Stab liefert den anderen, ΣV oder ΣH bzw. eine zweite Momentengleichung den ersten.`,
        `Here two bars (${bars}) already cut the part off: two unknowns. ΣM about a node on one bar gives the other, ΣV or ΣH or a second moment equation gives the first.`),
      L('Die geschnittenen Stäbe werden als Zug angesetzt: Der Pfeil zeigt vom Teil weg. Ein negatives Ergebnis heisst Druck.', 'The cut bars are assumed in tension: the arrow points away from the part. A negative result means compression.'),
    ]);
  } else if (ctx.explain) body += whyRitterCut({ bars, support: cut.sideReason === 'supportA' ? supports.join(', ') : '' });
  const blocks = [step(first, L(`Schnitt ${number}–${number}`, `Section ${number}–${number}`), L(`${cap(partNom)} Teil · Unbekannte als Zug`, `${cap(partNom)} part · unknowns as tension`), body)];
  cut.equations.forEach((e, i) => blocks.push(ritterEquationStep(ctx, cut, e, first + 1 + i)));
  return blocks;
}
