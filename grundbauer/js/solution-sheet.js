// Lösungsweg Spundwand nach Kap. 8 (unverankert oder einfach verankert), Profilvorschlag und hydraulischer
// Grundbruch – wie die Desktop-Ausgabe SpundwandAusgabe, aber Schritt für Schritt mit den Bausteinen aus
// shared/steps.js. Läuft ohne DOM (Node-Tests: tests-solution-sw.js).
//
// sheetSolution(model, ep, sheet, { mode, decimals, start }) → { html, steps }
//   sheet  Ergebnis von computeSheetPile (sheet-pile.js, Schema docs/web/schema-spundwand.md); ep wird nicht gebraucht
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() per CSS aus, Erklärt hängt why()-Boxen an
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern (der Aufrufer zählt danach weiter)
//
// Ablauf: Boden (Kap. 8) · Grundwasserfall · fiktive Höhe H′ · Beiwerte α, β (δ) aus der Tabelle Kap. 8 · Länge
// und Einbindetiefe · Biegemoment · Ankerkraft · W_erf · Profilvorschlag · hydraulischer Grundbruch · erforderliche
// Tiefe (Hydraulik) · massgebende Einbindetiefe und Profillänge. Fehlt etwas (Beiwerte, gültiger Boden), entfallen
// die Schritte, die es brauchen; der Grundbruch läuft immer. Zahlen: Eingaben ohne Informationsverlust, Ergebnisse
// mit `decimals` Stellen; wird mit gerundeten Zahlen weitergerechnet, setzt relation() „=“ oder „≈“.
import { L } from './i18n.js';
import { STEELS } from './model.js';
import { message } from './messages.js';
import { situationText } from './messages-sheet.js';
import { verdictDigits, fixedUp } from './verdict.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { step, eq, res, tex, note, given, why, underlined, unit, relation, checkMark, subReq } from '../shared/steps.js';
import { sketchOptions, sketchLast } from './solution-sketch.js';
import { partHead } from './solution-parts.js';

const MODES = ['overview', 'exam', 'explain'];
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
// Text in der aktuellen Sprache, für HTML maskiert (note/given bekommen HTML). Formelzeichen im Fliesstext
// („h_FM“, „γ_w“, „M_E,m“) bekommen ihren Index tiefgestellt, wie in den Erddruck-Schritten (solution.js).
export const subscripts = (html) => html.replace(/([A-Za-zΑ-Ωα-ω′]+)_([A-Za-z0-9α-ω]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>');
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
// Beiwerte wie in der Tabelle Kap. 8 mit Endnullen: α mit 2, β und δ mit 3 Stellen („2.10“, „0.170“); eingegebene Werte
// mit mehr Stellen bleiben ungerundet
export const COEF_DIGITS = { alpha: 2, beta: 3, delta: 3 };
export const coefNum = (name, value) => {
  const text = plainNum(value);
  const n = COEF_DIGITS[name] || 0;
  return (text.split('.')[1] || '').length >= n ? text : (Math.round(value * 1e6) / 1e6).toFixed(n);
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

// Kontext: Stufe, Dezimalstellen, Schrittzähler
export function solutionContext(opts = {}) {
  const decimals = Number.isInteger(opts.decimals) ? Math.min(4, Math.max(0, opts.decimals)) : 2;
  const mode = MODES.includes(opts.mode) ? opts.mode : 'overview';
  const start = Number.isInteger(opts.start) && opts.start > 0 ? opts.start : 1;
  // sketch: Skizzen im Lösungsweg (js/solution-sketch.js), null = keine
  return { d: decimals, mid: Math.max(2, decimals), mode, explain: mode === 'explain', start, n: start - 1, blocks: [], sketch: sketchOptions(opts.sketch) };
}

// Abschnittstitel (solution-parts.js) vormerken: er erscheint vor dem nächsten Schritt – ein Abschnitt ohne Schritt
// bekommt so keinen Titel
const part = (ctx, key) => { ctx.part = key; };

export function addStep(ctx, title, body, hint = '') {
  if (ctx.part) {
    ctx.blocks.push(partHead(ctx.part));
    ctx.part = null;
  }
  ctx.n += 1;
  ctx.blocks.push(step(ctx.n, title, hint, body));
}

export const finish = (ctx) => ({ html: ctx.blocks.join(''), steps: ctx.n - ctx.start + 1 });

// Ergebniszeile „lhs = middle (=|≈) Wert“: calc rechnet mit den gezeigten Zahlen aus middle
export function resultTex(lhs, middle, value, digits, u, calc) {
  const shown = fixed(value, digits);
  const rel = relation(calc, shown);
  return `${lhs} = ${middle ? `${middle} ${rel} ` : ''}${underlined(`${shown}${u ? unit(u) : ''}`)}`;
}

// Zwischenwert zum Weiterrechnen (H′, L_erf, M_max, G′): wie die Ergebnisse, bei 0/1 Stellen aber mit drei gültigen
// Ziffern – sonst stünde „H′ = 4 m“ (H = 3.5 m) und „0.183 · 19 · 4³/6 ≈ 25“ (Prüfung 06.12.2026, A4)
const mv = (ctx, value) => stepText(value, ctx.d);

// Ergebniszeile der Spundwand: Rechnung als untrennbares Stück (hold); weicht der Zwischenwert vom Ergebnis mit den
// gewählten Stellen ab (0/1 Stellen), steht beides da: „… = 3.5 m ≈ 4 m“. Weitergerechnet wird mit mv().
// up: Mindestmass (T_massg, t_erf, L_Profil) – auf die gewählten Stellen aufgerundet; liegt das über der gewöhnlichen
// Rundung, steht der genaue Wert davor: „… = 2.573 m ⇒ 2.58 m (aufgerundet)“ (Prüfrunde 10.12.2026)
function finalTex(ctx, lhs, middle, value, u, calc, { up = false } = {}) {
  if (up && Number.isFinite(value) && fixedUp(value, ctx.d) !== fixed(value, ctx.d)) {
    const exact = String(Number(fixed(value, Math.min(4, ctx.d + 2))));
    const un = u ? unit(u) : '';
    const word = L('aufgerundet', 'rounded up');
    return `${lhs} = ${middle ? `${hold(middle)} ${relation(calc, exact)} ` : ''}${exact}${un} \\;\\Rightarrow\\; ${underlined(`${fixedUp(value, ctx.d)}${un}`)}\\ \\text{(${word})}`;
  }
  const shown = fixed(value, ctx.d);
  const mid = mv(ctx, value);
  const un = u ? unit(u) : '';
  if (mid === shown) return `${lhs} = ${middle ? `${hold(middle)} ${relation(calc, shown)} ` : ''}${underlined(`${shown}${un}`)}`;
  return `${lhs} = ${middle ? `${hold(middle)} ${relation(calc, mid)} ` : ''}${mid}${un} \\approx ${underlined(`${shown}${un}`)}`;
}

// Zwei Zahlen für einen Vergleich „a ≥ b“ bzw. „a < b“: so viele Stellen, dass die gezeigten Zahlen zum Urteil passen
function compareShown(a, b, ok, d) {
  for (let dd = d; dd <= 4; dd++) {
    const ta = length(a, dd);
    const tb = fixed(b, dd);
    if ((Number(ta) >= Number(tb)) === Boolean(ok)) return [ta, tb];
  }
  return [fixed(a, 4), fixed(b, 4)];
}
// Zwei Zahlen für „a ≤ b“ (L_erf nicht länger als H bzw. H′): so viele Stellen, dass die gezeigten Zahlen dazu passen;
// input: b ist eine Eingabe (H, ohne Informationsverlust), sonst ein Rechenwert (H′)
function notLonger(a, b, d, input) {
  for (let dd = d; dd <= 4; dd++) {
    const ta = fixed(a, dd);
    const tb = input ? length(b, dd) : fixed(b, dd);
    if (Number(ta) <= Number(tb)) return [ta, tb];
  }
  return [fixed(a, 4), fixed(b, 4)];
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

// Meldungen runden wie Kopf und Karte (decimals = Stellen der Anzeige)
const htmlList = (items, decimals = 2) => items.map((item) => subscripts(escapeHtml(message(item, { decimals })))).join('<br>');

// Hinweis-Schritt statt einer Ausnahme (fehlendes oder unvollständiges Ergebnis)
function hintStep(ctx, title, html) {
  addStep(ctx, title, given(html));
}

// Zeichen: Grundwasserspiegel als Tiefe unter OK Gelände (in Formeln ein Zeichen mit Index, kein kursives „GWS“)
const zGws = () => `z_{\\text{${L('GWS', 'GWL')}}}`;
const zGwsText = () => L('z_GWS', 'z_GWL');
// zulässige Spannung: englisch „allow“ (das „lim“ aus shared/steps.js ist dafür unüblich)
const subAllow = () => L('zul', 'allow');
const skData = (ctx, sheet, more = {}) => ({ sheet, model: ctx.model, decimals: ctx.d, fmt: (v) => stepText(v, ctx.d), ...more });

// ---------- einzelne Schritte ----------

function soilStep(ctx, sheet) {
  const d = ctx.d;
  const toe = sheet.H + sheet.T;
  let body = note(tx(
    'Kap. 8 gilt für eine senkrechte Wand, waagrechtes Gelände und bis zum Wandfuss einen einheitlichen Boden ohne Kohäsion.',
    'Chapter 8 applies to a vertical wall, level ground and one uniform cohesionless soil down to the wall toe.',
  ));
  body += sk('H T', given(tx(
    `Wandhöhe H = ${length(sheet.H, d)} m, Einbindetiefe T = ${length(sheet.T, d)} m, Wandfuss H + T = ${length(toe, d)} m unter OK Gelände; ${sheet.anchored ? 'einfach verankert (Anker auf 0.2·H)' : 'unverankert'}.`,
    `Wall height H = ${length(sheet.H, d)} m, embedment depth T = ${length(sheet.T, d)} m, wall toe H + T = ${length(toe, d)} m below ground level; ${sheet.anchored ? 'single-anchored (anchor at 0.2·H)' : 'cantilever (no anchor)'}.`,
  )));
  if (finite(sheet.gammaG) && sheet.gammaG > 0) {
    body += given(tx(`Teilsicherheitsbeiwert γ_G = ${factorText(sheet.gammaG)} (Eingabe).`, `Partial factor γ_G = ${factorText(sheet.gammaG)} (input).`));
  }
  // geneigte Wand oder geneigtes Gelände: Kap. 8 gilt nicht, auch wenn der Boden passt
  const tilt = sheet.errors.filter((e) => e.code === 'spAnglesNotZero');
  if (sheet.soil) {
    body += sk('soil', eq(`\\varphi = ${plainNum(sheet.phi)}^\\circ,\\qquad \\gamma = ${plainNum(sheet.gamma)}${unit('kN/m^3')},\\qquad c = 0`));
    body += note(tilt.length ? tx(
      `Bis H + T = ${length(toe, d)} m haben alle Schichten dasselbe φ und dasselbe γ und keine Kohäsion: Der Boden passt.`,
      `Down to H + T = ${length(toe, d)} m all layers have the same φ and γ and no cohesion: the soil fits.`,
    ) : tx(
      `Bis H + T = ${length(toe, d)} m haben alle Schichten dasselbe φ und dasselbe γ und keine Kohäsion: Kap. 8 ist anwendbar.`,
      `Down to H + T = ${length(toe, d)} m all layers have the same φ and γ and no cohesion: chapter 8 applies.`,
    ));
    if (tilt.length) body += sk('tilt', given(escapeHtml(L('Kap. 8 ist hier trotzdem nicht anwendbar:', 'Chapter 8 still does not apply here:'))) + given(htmlList(tilt, ctx.d)));
  } else {
    const soilErrors = sheet.errors.filter((e) => ['spCohesion', 'spLayered', 'spProfileGap', 'spAnglesNotZero', 'spValueInvalid'].includes(e.code));
    // eigener Absatz für die Gründe (kein „…anwendbar:Die Bemessung…“)
    body += sk('soil', given(escapeHtml(L('Kap. 8 ist hier nicht anwendbar:', 'Chapter 8 does not apply here:'))) + given(htmlList(soilErrors.length ? soilErrors : sheet.errors, ctx.d)));
  }
  // Ergebnis des Schritts (in der Übersicht neben dem Titel, Fable-Prüfung O7): Kap. 8 anwendbar oder nicht, kurz warum
  body += sk('soil', applicableLine(sheet, tilt));
  // Wasserdruck nur nennen, wenn Grundwasser über dem Wandfuss steht (sonst zeigt die Figur keinen)
  const wet = finite(sheet.gws) && sheet.gws < toe;
  body += note(tx(
    `Die Erddruckfigur oben (E_ah, E_ph${wet ? ', Wasserdruck' : ''}) dient der Anschauung. Kap. 8 rechnet nicht mit diesen Kräften, sondern mit den Beiwerten α, β und δ.`,
    `The earth pressure figure above (E_ah, E_ph${wet ? ', water pressure' : ''}) is for illustration. Chapter 8 does not use these forces but the coefficients α, β and δ.`,
  ));
  if (ctx.explain) {
    body += why(tx('Warum ein einheitlicher Boden?', 'Why one uniform soil?'), [
      tx('Die Tabellen in Kap. 8 sind für einen Boden mit einem φ und einem γ aufgestellt. Für geschichteten oder bindigen Boden passt keine Tabellenzeile; dann wird der Erddruck schichtweise gerechnet.',
        'The tables in chapter 8 are set up for one soil with one φ and one γ. For layered or cohesive soil no table row fits; then the earth pressure is calculated layer by layer.'),
    ]);
  }
  addStep(ctx, L('Boden und Voraussetzungen (Kap. 8)', 'Soil and conditions (chapter 8)'), body);
  ctx.soilNr = ctx.n; // auf diesen Schritt verweist der Schluss, wenn Kap. 8 nicht passt
  sketchLast(ctx, 'sheetSystem', skData(ctx, sheet));
}

// Ergebniszeile in Textschrift: Marke (grün, mit bad rot) und grauer Zusatz
const tagLine = (tag, what = '', bad = false, extra = '') => `<div class="sol-res gb-res-text${extra}"><b class="gb-case-tag${bad ? ' is-bad' : ''}">${escapeHtml(tag)}</b>${what ? ` <span class="gb-case-what">${escapeHtml(what)}</span>` : ''}</div>`;

function applicableLine(sheet, tilt) {
  if (sheet.soil && !tilt.length) return tagLine(L('Kap. 8 anwendbar', 'Chapter 8 applies'), L('einheitlicher Boden ohne Kohäsion', 'one uniform soil without cohesion'));
  const codes = new Set(sheet.errors.map((e) => e.code));
  const reasons = [];
  if (codes.has('spCohesion')) reasons.push(L('Boden mit Kohäsion', 'soil with cohesion'));
  if (codes.has('spLayered') || codes.has('spProfileGap')) reasons.push(L('Boden nicht einheitlich', 'soil not uniform'));
  if (tilt.length) reasons.push(L('Wand oder Gelände geneigt', 'wall or ground inclined'));
  return tagLine(L('Kap. 8 nicht anwendbar', 'Chapter 8 does not apply'), reasons.join(', '), true);
}

const CASE_TEXT = {
  1: () => L('kein Wasser im Wandbereich', 'no water along the wall'),
  2: () => L('Wasser in der Einbindung', 'water in the embedded part'),
  3: () => L('Wasser in der unteren Hälfte der freien Höhe', 'water in the lower half of the free height'),
  4: () => L('Wasser in der oberen Hälfte der freien Höhe', 'water in the upper half of the free height'),
};

function caseStep(ctx, sheet) {
  const d = ctx.d;
  const kase = sheet.case;
  const H = length(sheet.H, d);
  const toe = length(sheet.H + sheet.T, d);
  const half = length(sheet.H / 2, d);
  const gws = finite(sheet.gws) ? length(sheet.gws, d) : null;
  const z = zGws();
  let body = note(tx(
    'Der Fall hängt davon ab, wo der Grundwasserspiegel gegenüber Sohle und Wandfuss liegt. Er bestimmt, welche Spalte der Tabelle Kap. 8 gilt.',
    'The case depends on where the groundwater level lies relative to the excavation base and the wall toe. It decides which column of the chapter-8 table applies.',
  ));
  if (gws === null) body += given(tx('Kein Grundwasser eingegeben.', 'No groundwater entered.'));
  else body += given(tx(`Grundwasserspiegel ${zGwsText()} = ${gws} m unter OK Gelände.`, `Groundwater level ${zGwsText()} = ${gws} m below ground level.`));
  let line = '';
  if (kase === 1 && gws !== null) line = `${z} = ${gws} > H + T = ${toe}${unit('m')}`;
  else if (kase === 2) line = `H = ${H} \\le ${z} = ${gws} \\le H + T = ${toe}${unit('m')}`;
  else if (kase === 3) line = `\\dfrac{H}{2} = ${half} \\le ${z} = ${gws} < H = ${H}${unit('m')}`;
  else if (kase === 4) line = `${z} = ${gws} < \\dfrac{H}{2} = ${half}${unit('m')}`;
  if (line) body += sk('gws', eq(line));
  // Ergebnis in der Textschrift (keine Formel): Marke „Fall 3“ und was er bedeutet
  const caseText = CASE_TEXT[kase] ? ` <span class="gb-case-what">${escapeHtml(CASE_TEXT[kase]())}</span>` : '';
  body += sk('case', `<div class="sol-res gb-res-text"><b class="gb-case-tag">${escapeHtml(L('Fall', 'Case'))} ${kase}</b>${caseText}</div>`);
  if (sheet.caseOutdated) {
    body += given(`${tx(`Das gilt für die eingegebene Einbindetiefe T = ${length(sheet.T, d)} m. Sie reicht nicht, und tiefer gilt Fall ${sheet.caseAtTgov}: Die Werte mit Fall ${kase} in den nächsten Schritten sind keine Bemessung.`,
      `This applies to the entered embedment T = ${length(sheet.T, d)} m. It is not enough, and deeper down case ${sheet.caseAtTgov} applies: the values with case ${kase} in the next steps are not a design.`)} ${MARK(false)}`);
  }
  // GWS auf oder nahe einer Fallgrenze: die Warnung der Rechnung gehört auch in den Lösungsweg
  const near = sheet.warnings.filter((w) => w.code === 'spCaseNearBoundary');
  if (near.length) body += given(htmlList(near, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum ein Grundwasserfall?', 'Why a groundwater case?'), [
      tx('Unter dem Grundwasser ist der Boden leichter (Auftrieb), dafür drückt das Wasser auf die Wand. Darum gibt es für jede Lage des Wasserspiegels eigene Beiwerte.',
        'Below the groundwater the soil is lighter (buoyancy), but the water pushes on the wall. That is why each position of the water level has its own coefficients.'),
      tx(`Fall 1: kein Wasser bis zum Wandfuss · Fall 2: H ≤ ${zGwsText()} ≤ H + T · Fall 3: H/2 ≤ ${zGwsText()} < H · Fall 4: ${zGwsText()} < H/2.`,
        `Case 1: no water down to the toe · case 2: H ≤ ${zGwsText()} ≤ H + T · case 3: H/2 ≤ ${zGwsText()} < H · case 4: ${zGwsText()} < H/2.`),
    ]);
  }
  addStep(ctx, L('Grundwasserfall', 'Groundwater case'), body);
  sketchLast(ctx, 'sheetCase', skData(ctx, sheet));
}

function heightStep(ctx, sheet) {
  const d = ctx.d;
  const q = finite(sheet.q) ? sheet.q : 0;
  const Htext = length(sheet.H, d);
  const qText = plainNum(q);
  const gText = plainNum(sheet.gamma);
  // Kap. 8 schreibt die Auflast p; in der Eingabe und der grossen Skizze heisst sie q
  let body = sk('p', given(tx(`Auflast wie in Kap. 8: p = q = ${qText} kN/m² (Terrainauflast).`, `Surcharge as in chapter 8: p = q = ${qText} kN/m² (surcharge on the ground).`)));
  if (sheet.qStandard) {
    // Die Beiwerte aus Kap. 8 gelten für p = 10 kN/m²: keine Umrechnung (der Grund bleibt auch in „Prüfung“ stehen)
    body += given(tx(
      `Die Beiwerte aus Kap. 8 gelten für p = 10 kN/m²: keine Umrechnung, die fiktive Höhe ist die Wandhöhe.`,
      `The coefficients from chapter 8 apply to p = 10 kN/m²: no conversion, the fictitious height equals the wall height.`,
    ));
    body += sk('Hf', res(finalTex(ctx, `H' = H`, '', sheet.Hfict, 'm')));
    // Stufe „Erklärt“: Erklärsatz und „Warum?“ auch ohne Umrechnung (Übersicht und Prüfung bleiben, wie sie sind)
    if (ctx.explain) {
      body += note(tx(
        'Die fiktive Höhe H′ fasst Wandhöhe und Auflast zu einer Höhe zusammen. Mit ihr liest man die Tabelle Kap. 8.',
        'The fictitious height H′ combines the wall height and the surcharge into one height. The table in chapter 8 is read with it.',
      ));
      body += why(tx('Warum ist H′ = H?', 'Why is H′ = H?'), [
        tx(`Die Tabelle Kap. 8 ist schon für die übliche Auflast von 10 kN/m² gerechnet. Hier ist die Auflast genau so gross: Es gibt nichts umzurechnen, H′ ist die Wandhöhe H.`,
          `The table in chapter 8 is already calculated for the usual surcharge of 10 kN/m². Here the surcharge is exactly that large: there is nothing to convert, H′ is the wall height H.`),
        tx('Bei einer anderen Auflast p würde H′ = H − 0.5 m + p/γ.', 'With a different surcharge p, H′ would be H − 0.5 m + p/γ.'),
      ]);
    }
    addStep(ctx, L('Fiktive Höhe', 'Fictitious height'), body);
    sketchLast(ctx, 'sheetHeight', skData(ctx, sheet));
    return;
  }
  body += note(tx(
    'Die Beiwerte aus Kap. 8 gelten für eine Auflast von 10 kN/m². Für eine andere Auflast rechnet die App mit der fiktiven Höhe H′: Die Auflast p zählt wie eine zusätzliche Bodenschicht der Höhe p/γ.',
    'The coefficients from chapter 8 apply to a surcharge of 10 kN/m². For a different surcharge the app works with the fictitious height H′: the surcharge p counts like an additional soil layer of height p/γ.',
  ));
  const pg = midText(q / sheet.gamma, Math.max(2, d));
  body += sk('pg', eq(`\\dfrac{p}{\\gamma} = \\dfrac{${qText}}{${gText}} ${relation(Number(qText) / Number(gText), pg)} ${pg}${unit('m')}`));
  const raw = Number(Htext) - 0.5 + Number(pg);
  const formula = `H' = H - 0.5 + \\dfrac{p}{\\gamma}`;
  const numbers = `${Htext} - 0.5 + ${pg}`;
  if (raw < 0) body += sk('Hf cut', res(finalTex(ctx, `H' = \\max\\left(0,\\ H - 0.5 + \\dfrac{p}{\\gamma}\\right)`, `\\max\\left(0,\\ ${numbers}\\right)`, sheet.Hfict, 'm', Math.max(0, raw))));
  else body += sk('Hf cut', res(finalTex(ctx, formula, numbers, sheet.Hfict, 'm', raw)));
  if (ctx.explain) {
    body += why(tx('Warum − 0.5 m und + p/γ?', 'Why − 0.5 m and + p/γ?'), [
      q > 0
        ? tx(`Eine Auflast p = ${qText} kN/m² wiegt so viel wie eine Bodenschicht von p/γ Metern; darum zählt sie als zusätzliche Höhe.`,
          `A surcharge p = ${qText} kN/m² weighs as much as a soil layer p/γ metres thick; that is why it counts as additional height.`)
        : tx('Hier gibt es keine Auflast (p = 0): p/γ = 0, es bleibt nur der Abzug von 0.5 m.',
          'There is no surcharge here (p = 0): p/γ = 0, only the 0.5 m deduction remains.'),
      tx('Die Tabellen gelten schon für die übliche Terrainauflast von 10 kN/m². Bei γ ≈ 20 kN/m³ entspricht das etwa 0.5 m Boden. Darum werden 0.5 m abgezogen und die wirkliche Auflast als p/γ dazugezählt.',
        'The tables already include the usual surcharge of 10 kN/m². With γ ≈ 20 kN/m³ this corresponds to about 0.5 m of soil. Therefore 0.5 m is subtracted and the actual surcharge is added as p/γ.'),
    ]);
  }
  addStep(ctx, L('Fiktive Höhe', 'Fictitious height'), body);
  sketchLast(ctx, 'sheetHeight', skData(ctx, sheet));
}

const GREEK = { alpha: '\\alpha', beta: '\\beta', delta: '\\delta' };
const GREEK_TEXT = { alpha: 'α', beta: 'β', delta: 'δ' };
const nameList = (names) => {
  const list = names.map((name) => GREEK_TEXT[name] || name);
  if (list.length < 2) return list.join('');
  return `${list.slice(0, -1).join(', ')} ${L('und', 'and')} ${list[list.length - 1]}`;
};

function coefficientStep(ctx, sheet) {
  const coef = sheet.coef || {};
  const need = Array.isArray(sheet.need) ? sheet.need : ['alpha', 'beta'];
  const situation = sheet.situation && sheet.situation.key ? situationText(sheet.situation.key) : '–';
  const fromTable = coef.source === 'table';
  let body = note(tx(
    'Die Beiwerte stehen in den Tabellen Kap. 8: Zeile φ, Spalte Grundwasserfall. α gehört zur Länge, β zum Biegemoment, δ zur Ankerkraft.',
    'The coefficients are in the chapter-8 tables: row φ, column groundwater case. α belongs to the length, β to the bending moment, δ to the anchor force.',
  ));
  body += given(escapeHtml(fromTable
    ? L(`Aus der Tabelle Kap. 8 für ${situation}:`, `From the chapter-8 table for ${situation}:`)
    : L(`φ ist keine Zeile der Tabelle Kap. 8 – für ${situation} selbst eingegeben:`, `φ is not a row of the chapter-8 table – entered by you for ${situation}:`)));
  const parts = [];
  for (const name of need) {
    const value = coef[name];
    if (!finite(value)) continue;
    if (name === 'delta' && coef.deltaPerMille && finite(coef.deltaInput)) {
      parts.push(`\\delta = \\dfrac{${plainNum(coef.deltaInput)}}{1000} = ${coefNum('delta', value)}`);
    } else {
      parts.push(`${GREEK[name]} = ${coefNum(name, value)}`);
    }
  }
  // abgelesene oder eingegebene Werte als Ergebnis des Schritts (Übersicht: neben dem Titel), in Textfarbe
  if (parts.length) body += sk('cell', `<div class="sol-res gb-res-given">${tex(parts.join(',\\qquad '))}</div>`);
  const missing = Array.isArray(coef.missing) ? coef.missing : [];
  if (missing.length) {
    body += tagLine(L(`${nameList(missing)} ${missing.length > 1 ? 'fehlen' : 'fehlt'}`, `${nameList(missing)} missing`), '', true);
    body += given(escapeHtml(L(
      `Noch nicht eingegeben: ${nameList(missing)}. Trage ${missing.length > 1 ? 'sie' : 'ihn'} bei der Spundwand ein oder nimm ein φ aus der Tabelle; bis dahin entfallen die Schritte, die ${missing.length > 1 ? 'sie brauchen' : 'ihn brauchen'}.`,
      `Not entered yet: ${nameList(missing)}. Enter ${missing.length > 1 ? 'them' : 'it'} for the sheet pile wall or use a φ from the table; until then the steps that need ${missing.length > 1 ? 'them' : 'it'} are left out.`,
    )));
  }
  const invalid = sheet.errors.filter((e) => e.code === 'spCoefInvalid');
  if (invalid.length) body += given(htmlList(invalid, ctx.d));
  if (coef.stale && coef.forKey && sheet.situation && coef.forKey !== sheet.situation.key) {
    body += given(escapeHtml(L(
      // wie die Meldung spCoefStale (Prüfrunde 10.12.2026: vorher „Bitte in der Tabelle nachsehen“ auch bei eigenen Beiwerten)
      `Achtung: Die Beiwerte wurden für ${situationText(coef.forKey)} eingegeben, gerechnet wird jetzt für ${situation}. Bitte ${String(sheet.situation.key).startsWith('verankert') ? 'α, β und δ' : 'α und β'} für diese Situation prüfen oder neu eingeben.`,
      `Note: the coefficients were entered for ${situationText(coef.forKey)}, the calculation now is for ${situation}. Please check or re-enter ${String(sheet.situation.key).startsWith('verankert') ? 'α, β and δ' : 'α and β'} for this situation.`,
    )));
  }
  if (ctx.explain) {
    body += why(tx('Wie liest man die Tabelle?', 'How do you read the table?'), [
      tx('Es gibt eine Tabelle für unverankerte und eine für einfach verankerte Wände, dazu die Tabelle der Abstützkraft-Beiwerte δ (in ‰). Die Zeile ist der Reibungswinkel φ, die Spalte der Grundwasserfall aus Schritt 2.',
        'There is one table for cantilever and one for single-anchored walls, plus the table of the support force coefficients δ (in ‰). The row is the friction angle φ, the column the groundwater case from step 2.'),
      tx('Die Werte gelten für einen einheitlichen Boden ohne Kohäsion und die Auflast 10 kN/m². Zwischen den Zeilen sieht die Unterlage keine Interpolation vor – darum nimmt die App nur genaue Zeilen; für ein anderes φ gibst du die Beiwerte selbst ein.',
        'The values apply to uniform soil without cohesion and a surcharge of 10 kN/m². The course material gives no interpolation between rows – so the app only takes exact rows; for another φ you enter the coefficients yourself.'),
    ]);
  }
  addStep(ctx, fromTable ? L('Beiwerte aus der Tabelle Kap. 8', 'Coefficients from the chapter-8 table') : L('Beiwerte selbst eingegeben', 'User-defined coefficients'), body);
  sketchLast(ctx, 'sheetTable', skData(ctx, sheet));
}

function lengthStep(ctx, sheet) {
  const d = ctx.d;
  const gG = factorText(sheet.gammaG);
  const a = coefNum('alpha', sheet.coef.alpha);
  const Hf = mv(ctx, sheet.Hfict);
  const Ltext = mv(ctx, sheet.L);
  const Htext = length(sheet.H, d);
  const erf = subReq();
  const Lsym = `L_{\\text{${erf}}}`;
  const Tsym = `T_{\\text{${erf}}}`;
  // T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10): Mit H′ = H wie bisher L_erf − H; sonst steht min(H, H′) mit
  // beiden Zahlen da, damit sich nachrechnen lässt, welche Höhe abgezogen wird
  const withMin = Boolean(sheet.surcharge) && finite(sheet.Hfict) && Math.abs(sheet.Hfict - sheet.H) > 1e-9;
  const lower = withMin && sheet.Hfict < sheet.H;
  let body = note(!withMin
    ? tx('α liefert die nötige Länge der Wand ab OK Gelände bis zum Wandfuss. Zieht man die freie Höhe H ab, bleibt die Einbindetiefe unter der Sohle.',
      'α gives the required wall length from ground level down to the toe. Subtracting the retained height H leaves the embedment depth below the excavation base.')
    : lower
      ? tx('α liefert die nötige Länge L_erf der Wand mit der fiktiven Höhe H′. Hier ist H′ kleiner als H: Zieht man H′ ab, bleibt die Einbindetiefe unter der Sohle – abgezogen wird die kleinere der Höhen H und H′.',
        'α gives the required length L_req of the wall with the fictitious height H′. Here H′ is smaller than H: subtracting H′ leaves the embedment depth below the excavation base – the smaller of the heights H and H′ is subtracted.')
      : tx('α liefert die nötige Länge L_erf der Wand mit der fiktiven Höhe H′. Hier ist H′ grösser als H: Abgezogen wird die kleinere der Höhen, also die freie Höhe H – so bleibt die Einbindetiefe unter der Sohle auf der sicheren Seite.',
        'α gives the required length L_req of the wall with the fictitious height H′. Here H′ is larger than H: the smaller of the heights is subtracted, i.e. the retained height H – this keeps the embedment depth below the excavation base on the safe side.'));
  body += sk('L', res(finalTex(ctx, `${Lsym} = \\gamma_G \\cdot \\alpha \\cdot H'`, `${gG} \\cdot ${a} \\cdot ${Hf}`, sheet.L, 'm', Number(gG) * Number(a) * Number(Hf))));
  if (withMin) {
    // T_erf = L_erf − min(H, H′) = 6.45 − min(3.60, 3.10) = 6.45 − 3.10 = 3.35 m (mit den gezeigten Zahlen)
    const HminText = Number(Hf) < Number(Htext) ? Hf : Htext;
    const tCalc = Number(Ltext) - Number(HminText);
    const lhs = `${Tsym} = ${Lsym} - \\min(H,\\ H') = ${Ltext} - \\min(${Htext},\\ ${Hf})`;
    body += sk('T', res(finalTex(ctx, lhs, `${Ltext} - ${HminText}`, sheet.Treq, 'm', tCalc)));
  } else {
    const tCalc = Number(Ltext) - Number(Htext);
    if (tCalc >= 0) body += sk('T', res(finalTex(ctx, `${Tsym} = ${Lsym} - H`, `${Ltext} - ${Htext}`, sheet.Treq, 'm', tCalc)));
    else body += sk('T', res(finalTex(ctx, `${Tsym} = \\max(0,\\ ${Lsym} - H)`, `\\max(0,\\ ${Ltext} - ${Htext})`, sheet.Treq, 'm', Math.max(0, tCalc))));
  }
  if (finite(sheet.reserve)) {
    // Vergleich mit der eingegebenen Tiefe als Zeile mit den gezeigten Zahlen (keine „Reserve“ aus ungerundeten Werten)
    const ok = sheet.reserve >= -1e-9;
    const [tIn, tReq] = compareShown(sheet.T, sheet.Treq, ok, d);
    body += sk('Tin', eq(`T = ${tIn}${unit('m')} ${ok ? '\\ge' : '<'} ${hold(`${Tsym} = ${tReq}${unit('m')}${checkMark(ok)}`)}`), ok);
    body += note(ok
      ? tx('Die eingegebene Einbindetiefe reicht für die Bemessung nach Kap. 8. Der hydraulische Grundbruch folgt weiter unten.',
        'The entered embedment depth is enough for the design to chapter 8. Hydraulic heave follows further below.')
      : tx('Die eingegebene Einbindetiefe reicht für die Bemessung nach Kap. 8 nicht.',
        'The entered embedment depth is not enough for the design to chapter 8.'));
  }
  if (ctx.explain) {
    body += why(tx('Warum zuerst L_erf und dann T_erf?', 'Why first L_req and then T_req?'), [
      !withMin
        ? tx('Die Tabelle liefert die ganze nötige Länge ab Gelände. Die Einbindetiefe ist nur der Teil unter der Sohle: T_erf = L_erf − H.',
          'The table gives the whole required length from ground level. The embedment depth is only the part below the excavation base: T_req = L_req − H.')
        : tx('Die Tabelle liefert die ganze nötige Länge einer Wand der Höhe H′. Die Einbindetiefe ist nur der Teil unter der Sohle: T_erf = L_erf − min(H, H′).',
          'The table gives the whole required length of a wall of height H′. The embedment depth is only the part below the excavation base: T_req = L_req − min(H, H′).'),
      ...(withMin ? [tx('Ist p/γ kleiner als 0.5 m (bei γ = 20 kN/m³: weniger Auflast als 10 kN/m²), ist H′ kleiner als H: L_erf gehört zur niedrigeren fiktiven Wand, darum wird H′ abgezogen (mit L_erf − H fehlten 0.5 m − p/γ). Ist p/γ grösser, ist H′ grösser als H: Dann wird H abgezogen, das gibt die grössere Einbindetiefe.',
        'If p/γ is less than 0.5 m (with γ = 20 kN/m³: less surcharge than 10 kN/m²), H′ is smaller than H: L_req belongs to the lower fictitious wall, so H′ is subtracted (L_req − H would lack 0.5 m − p/γ). If p/γ is larger, H′ is larger than H: then H is subtracted, which gives the larger embedment depth.')] : []),
    ]);
  }
  addStep(ctx, L('Länge und Einbindetiefe', 'Length and embedment depth'), body);
  sketchLast(ctx, 'embedment', skData(ctx, sheet, { which: 'length' }));
}

// L_erf ≤ min(H, H′), also T_erf ≤ 0: keine Einbindung, also keine Bemessung nach Kap. 8 (spWallTooShort). Ohne H′ (= 0)
// nur die Meldung.
function tooShortStep(ctx, sheet, formula) {
  const gG = factorText(sheet.gammaG);
  const a = coefNum('alpha', sheet.coef.alpha);
  const Hf = mv(ctx, sheet.Hfict);
  const d = ctx.d;
  let body = '';
  // fiktive Wand niedriger als 0.5 m (H′ < H): Grund ist H′, nicht L_erf ≤ H′ (Prüfrunde 26-12, A33R)
  const small = sheet.errors.find((e) => e.code === 'spWallTooShort' && e.params && e.params.small);
  if (small) {
    // L_erf wie sonst herleiten (Karte und „Eigene Lösung prüfen“ nennen es), dann der Grund: H′ < 0.5 m (A34R)
    if (formula) body += res(finalTex(ctx, `L_{\\text{${subReq()}}} = \\gamma_G \\cdot \\alpha \\cdot H'`, `${gG} \\cdot ${a} \\cdot ${Hf}`, sheet.L, 'm', Number(gG) * Number(a) * Number(Hf)));
    const lim = finite(small.params.min) ? small.params.min : 0.5;
    const shows = (t) => Number(t) < lim && (!(sheet.Hfict > 0) || Number(t) > 0);
    let k = Math.max(1, d);
    while (k < 4 && !shows(fixed(sheet.Hfict, k))) k++;
    const hfText = shows(fixed(sheet.Hfict, k)) ? fixed(sheet.Hfict, k) : (Math.floor(sheet.Hfict * 1e4) / 1e4).toFixed(4);
    body += eq(`H' = ${hfText}${unit('m')} < ${hold(`${fixed(lim, 1)}${unit('m')}${checkMark(false)}`)}`);
    body += given(htmlList(sheet.errors.filter((e) => e.code === 'spWallTooShort'), d));
    addStep(ctx, L('Fiktive Wand zu niedrig', 'Fictitious wall too low'), body);
    return;
  }
  if (formula) {
    const L_ = `L_{\\text{${subReq()}}}`;
    // Grenze wie bei T_erf = L_erf − min(H, H′): H′, wenn es kleiner als H ist (Prüfrunde 26-12, Frage 10)
    const byHf = finite(sheet.Hfict) && sheet.Hfict < sheet.H - 1e-9;
    const [Lt, Ht] = notLonger(sheet.L, byHf ? sheet.Hfict : sheet.H, d, !byHf);
    body += res(finalTex(ctx, `${L_} = \\gamma_G \\cdot \\alpha \\cdot H'`, `${gG} \\cdot ${a} \\cdot ${Hf}`, sheet.L, 'm', Number(gG) * Number(a) * Number(Hf)));
    body += eq(`${L_} = ${Lt}${unit('m')} \\le ${hold(`${byHf ? `\\min(H,\\ H') = H'` : 'H'} = ${Ht}${unit('m')}${checkMark(false)}`)}`);
  }
  body += given(htmlList(sheet.errors.filter((e) => e.code === 'spWallTooShort'), d));
  addStep(ctx, L('Länge reicht nicht unter die Sohle', 'Length does not reach below the base'), body);
}

function momentStep(ctx, sheet) {
  const gG = factorText(sheet.gammaG);
  const b = coefNum('beta', sheet.coef.beta);
  const g = plainNum(sheet.gamma);
  const Hf = mv(ctx, sheet.Hfict);
  // mit γ_G = 1 ist M_max der Wert auf Gebrauchsniveau (so nennt ihn die Unterlage), sonst ein Bemessungswert
  const serviceLevel = Math.abs(sheet.gammaG - 1) < 1e-9;
  let body = note(serviceLevel
    ? tx('β liefert das grösste Biegemoment je Meter Wand, hier auf Gebrauchsniveau (γ_G = 1). Es bestimmt das Profil, nicht die Einbindetiefe.',
      'β gives the maximum bending moment per metre of wall, here at service level (γ_G = 1). It decides the section, not the embedment depth.')
    : tx('β liefert das grösste Biegemoment je Meter Wand (Bemessungswert mit γ_G). Es bestimmt das Profil, nicht die Einbindetiefe.',
      'β gives the maximum bending moment per metre of wall (design value with γ_G). It decides the section, not the embedment depth.'));
  const calc = (Number(gG) * Number(b) * Number(g) * Number(Hf) ** 3) / 6;
  body += sk('M', res(finalTex(ctx, 'M_{\\max} = \\dfrac{\\gamma_G \\cdot \\beta \\cdot \\gamma \\cdot H\'^3}{6}', `\\dfrac{${gG} \\cdot ${b} \\cdot ${g} \\cdot ${Hf}^3}{6}`, sheet.M, 'kNm/m', calc)));
  if (ctx.explain) {
    body += why(tx('Wozu das Moment?', 'What is the moment for?'), [
      tx('Die Wand biegt sich unter dem Erddruck. Das grösste Moment sagt, wie viel Widerstandsmoment das Profil mindestens haben muss.',
        'The wall bends under the earth pressure. The largest moment tells how much section modulus the section needs at least.'),
      tx('Kap. 8 liefert nur die Grösse von M_max, nicht den Ort und nicht den Verlauf: Die Skizze zeigt die Momentenfläche darum nur qualitativ.',
        'Chapter 8 only gives the size of M_max, neither its position nor the distribution: that is why the sketch shows the moment diagram only qualitatively.'),
    ]);
  }
  addStep(ctx, L('Grösstes Biegemoment', 'Maximum bending moment'), body);
  sketchLast(ctx, 'sheetMoment', skData(ctx, sheet));
}

function anchorStep(ctx, sheet) {
  const d = ctx.d;
  const gG = factorText(sheet.gammaG);
  const dl = coefNum('delta', sheet.coef.delta);
  const g = plainNum(sheet.gamma);
  const Hf = mv(ctx, sheet.Hfict);
  let body = note(tx(
    'Bei der einfach verankerten Wand nimmt der Anker einen Teil des Erddrucks auf. δ liefert die Ankerkraft je Meter Wand.',
    'For the single-anchored wall the anchor takes part of the earth pressure. δ gives the anchor force per metre of wall.',
  ));
  if (finite(sheet.anchorDepth)) {
    // z_A wie in der Skizze (stand sonst nur dort – Fable-Prüfung O3)
    body += sk('a', given(tx(`Ankerlage z_A = 0.2 · H = 0.2 · ${length(sheet.H, d)} = ${fixed(sheet.anchorDepth, ctx.mid)} m unter OK Gelände.`,
      `Anchor level z_A = 0.2 · H = 0.2 · ${length(sheet.H, d)} = ${fixed(sheet.anchorDepth, ctx.mid)} m below ground level.`)));
  }
  const calc = Number(gG) * Number(dl) * Number(g) * Number(Hf) ** 2;
  body += sk('A', res(finalTex(ctx, 'A = \\gamma_G \\cdot \\delta \\cdot \\gamma \\cdot H\'^2', `${gG} \\cdot ${dl} \\cdot ${g} \\cdot ${Hf}^2`, sheet.A, 'kN/m', calc)));
  if (ctx.explain) {
    body += why(tx('Wozu die Ankerkraft?', 'What is the anchor force for?'), [
      tx('Mit A werden Anker und Gurtung bemessen. Die Anker sitzen in dieser Rechnung auf 0.2 · H unter OK Gelände.',
        'A is used to design the anchors and the waling. In this calculation the anchors sit at 0.2 · H below ground level.'),
    ]);
  }
  addStep(ctx, L('Ankerkraft', 'Anchor force'), body);
  sketchLast(ctx, 'anchor', skData(ctx, sheet));
}

function modulusStep(ctx, sheet) {
  const M = mv(ctx, sheet.M);
  const erf = subReq();
  const zul = subAllow();
  let body = note(tx(
    'Aus dem Moment und der zulässigen Spannung des Stahls folgt das nötige Widerstandsmoment je Meter Wand (M in kNm/m, σ in N/mm², W in cm³/m).',
    'From the moment and the allowable stress of the steel follows the required section modulus per metre of wall (M in kNm/m, σ in N/mm², W in cm³/m).',
  ));
  const steels = STEELS.filter((steel) => finite(sheet.W[steel]) && finite(sheet.sigma && sheet.sigma[steel]));
  if (steels.length) {
    body += given(tx(
      `Zulässige Spannung σ_${zul} (Eingabe): ${steels.map((steel) => `${steel} = ${plainNum(sheet.sigma[steel])}`).join(', ')} N/mm².`,
      `Allowable stress σ_${zul} (input): ${steels.map((steel) => `${steel} = ${plainNum(sheet.sigma[steel])}`).join(', ')} N/mm².`,
    ));
  }
  body += eq(`W_{\\text{${erf}}} = \\dfrac{M_{\\max} \\cdot 1000}{\\sigma_{\\text{${zul}}}}`);
  for (const steel of steels) {
    const s = plainNum(sheet.sigma[steel]);
    body += res(finalTex(ctx, `W_{\\text{${erf}},\\,\\text{${steel}}}`, `\\dfrac{${M} \\cdot 1000}{${s}}`, sheet.W[steel], 'cm^3/m', (Number(M) * 1000) / Number(s)));
  }
  const bad = sheet.errors.filter((e) => e.code === 'spSigmaInvalid');
  if (bad.length) body += given(htmlList(bad, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum je Stahlsorte?', 'Why per steel grade?'), [
      tx(`Ein festerer Stahl darf höher beansprucht werden (grösseres σ_${zul}); darum genügt ihm ein kleineres Widerstandsmoment.`,
        `A stronger steel may be stressed more (larger σ_${zul}); that is why a smaller section modulus is enough for it.`),
    ]);
  }
  addStep(ctx, L('Erforderliches Widerstandsmoment', 'Required section modulus'), body);
}

// Je Stahlsorte das Profil mit dem kleinsten W ≥ W_erf über alle Serien (bei gleichem W das zuerst aufgeführte)
export function bestProfiles(profiles) {
  const out = {};
  for (const steel of STEELS) {
    let best = null;
    for (const p of profiles) {
      if (p.steel !== steel || !p.name || !finite(p.W)) continue;
      if (!best || p.W < best.W) best = p;
    }
    out[steel] = best;
  }
  return out;
}

const MARK = (ok) => `<span class="gb-mark ${ok ? 'is-ok' : 'is-bad'}">${ok ? '✓' : '✗'}</span>`;

function profileStep(ctx, sheet) {
  const d = ctx.d;
  const erf = subReq();
  const zul = subAllow();
  const best = bestProfiles(sheet.profiles);
  const steels = STEELS.filter((steel) => finite(sheet.W[steel]));
  let body = note(tx(
    'Gesucht ist je Stahlsorte das Profil mit dem kleinsten Widerstandsmoment, das noch reicht: W ≥ W_erf (W je Meter Wand aus den Herstellerkatalogen). Der Nachweis dazu ist die vorhandene Spannung σ gegen die zulässige.',
    'For each steel grade the section with the smallest section modulus that is still enough is chosen: W ≥ W_req (W per metre of wall from the manufacturers’ catalogues). The check is the actual stress σ against the allowable stress.',
  ));
  body += eq(`\\sigma = \\dfrac{M_{\\max} \\cdot 1000}{W} \\le \\sigma_{\\text{${zul}}}`);
  // Tabelle: Stahl · Profil · Reihe · W_erf · W · σ · σ_zul · Urteil (die Zeile gehört zum Balken der Skizze)
  const head = `<tr><th>${escapeHtml(L('Stahl', 'Steel'))}</th><th>${escapeHtml(L('Profil', 'Section'))}</th><th>${escapeHtml(L('Reihe', 'Series'))}</th>`
    + `<th class="num">W<sub>${erf}</sub></th><th class="num">W</th><th class="num">σ</th><th class="num">σ<sub>${zul}</sub></th><th class="c"></th></tr>`;
  const rows = steels.map((steel) => {
    const p = best[steel];
    const Wreq = fixed(sheet.W[steel], d);
    const sigmaLim = finite(sheet.sigma && sheet.sigma[steel]) ? plainNum(sheet.sigma[steel]) : '–';
    if (!p) {
      return `<tr data-sk="${steel}"><td>${steel}</td><td colspan="2">${escapeHtml(L('kein Profil reicht', 'no section is enough'))}</td><td class="num">${Wreq}</td><td class="num">–</td><td class="num">–</td><td class="num">${sigmaLim}</td><td class="c">${MARK(false)}</td></tr>`;
    }
    const sigma = finite(sheet.M) && p.W > 0 ? (sheet.M * 1000) / p.W : NaN;
    return `<tr data-sk="${steel}"><td>${steel}</td><td><strong>${escapeHtml(p.name)}</strong></td><td>${escapeHtml(p.series)}</td><td class="num">${Wreq}</td><td class="num">${escapeHtml(plainNum(p.W))}</td>`
      + `<td class="num">${finite(sigma) ? fixed(sigma, d) : '–'}</td><td class="num">${sigmaLim}</td><td class="c">${MARK(true)}</td></tr>`;
  }).join('');
  body += `<div class="gb-table-wrap"><table class="sol-table gb-sol-profile"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`; // schmal: die Tabelle rollt in der Karte
  body += `<p class="gb-muted gb-table-units">${escapeHtml(L('W in cm³/m, σ in N/mm²', 'W in cm³/m, σ in N/mm²'))}</p>`;
  // Ergebnis des Schritts (Übersicht: neben dem Titel statt der allgemeinen Formel, Fable-Prüfung O7): gewähltes Profil
  // je Stahlsorte; erfüllt, sobald eine Sorte ein Profil hat (die anderen sind dann nur Varianten)
  if (steels.length) {
    const picks = steels.map((steel) => {
      const p = best[steel];
      const name = p ? `<b>${escapeHtml(p.name)}</b>` : escapeHtml(L('kein Profil reicht', 'no section is enough'));
      return `<span class="gb-pick${p ? '' : ' is-none'}" data-sk="${steel}"><span class="gb-case-what">${steel}</span> ${name}</span>`;
    }).join('');
    const ok = steels.some((steel) => best[steel]);
    body += `<div class="sol-res gb-res-text gb-res-picks" data-verdict="${ok ? 'ok' : 'bad'}">${picks}</div>`;
  }
  if (steels.some((steel) => !best[steel])) {
    body += given(tx(
      'Wo kein Profil reicht: höhere Stahlsorte wählen, die Wand verankern oder abstützen (kleineres Moment) oder ein stärkeres Profil aus einem eigenen Katalog nehmen.',
      'Where no section is enough: choose a higher steel grade, anchor or prop the wall (smaller moment) or take a stronger section from your own catalogue.',
    ));
  }
  // Übersicht aller Reihen (Auswahlhilfe, kein weiterer Nachweis); entfällt, wenn keine Reihe ein Profil hat
  const series = [...new Set(sheet.profiles.map((p) => p.series))];
  if (series.length && sheet.profiles.some((p) => p.name)) {
    const cell = (name, steel) => {
      const p = sheet.profiles.find((item) => item.series === name && item.steel === steel);
      if (!p || !p.name) return '–';
      const text = `${escapeHtml(p.name)} (${escapeHtml(plainNum(p.W))})`;
      return best[steel] === p ? `<strong>${text}</strong>` : text;
    };
    const head2 = `<tr><th>${escapeHtml(L('Profilreihe', 'Series'))}</th>${STEELS.map((steel) => `<th class="num">${steel}</th>`).join('')}</tr>`;
    const rows2 = series.map((name) => `<tr><td>${escapeHtml(name)}</td>${STEELS.map((steel) => `<td class="num">${cell(name, steel)}</td>`).join('')}</tr>`).join('');
    body += `<details class="sol-details"><summary>${escapeHtml(L('Kleinstes passendes Profil je Reihe (W in cm³/m)', 'Smallest suitable section per series (W in cm³/m)'))}</summary><table class="sol-table"><thead>${head2}</thead><tbody>${rows2}</tbody></table></details>`;
  }
  if (ctx.explain) {
    body += why(tx('Wie wird gewählt?', 'How is the section chosen?'), [
      tx('Jede Profilreihe wird nach dem kleinsten Profil durchsucht, dessen W reicht. In der Praxis entscheiden auch Gewicht, Rammbarkeit und Verfügbarkeit mit.',
        'Each series is searched for the smallest section whose W is enough. In practice weight, drivability and availability also matter.'),
    ]);
  }
  addStep(ctx, L('Profilvorschlag', 'Suggested section'), body);
  sketchLast(ctx, 'sheetProfile', skData(ctx, sheet, { best }));
}

const FMIN_TEXT = {
  fine: () => L('feinkörniger (siltiger) Boden', 'fine-grained (silty) soil'),
  coarse: () => L('grobkörniger (kiesiger) Boden', 'coarse-grained (gravelly) soil'),
  custom: () => L('eigener Wert', 'custom value'),
};

// Aufeinanderfolgende Stücke mit demselben γ′ zusammenfassen (ein Boden, in zwei Schichten eingegeben oder nach unten
// fortgesetzt, ist für die Rechnung ein Stück): [{ top, bottom, h, gammaEff, G, nr }]
export function mergeByWeight(items) {
  const out = [];
  for (const item of items || []) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.gammaEff - item.gammaEff) < 1e-9 && Math.abs(last.bottom - item.top) < 1e-6) {
      last.bottom = item.bottom;
      last.h += item.h;
      last.G += item.G;
      last.reached = last.reached || item.reached;
      last.continued = last.continued || item.continued;
    } else {
      out.push({ top: item.top, bottom: item.bottom, h: item.h, gammaEff: item.gammaEff, G: item.G, nr: item.nr, reached: !!item.reached, continued: !!item.continued });
    }
  }
  return out;
}

function hydraulicSteps(ctx, sheet) {
  const d = ctx.d;
  const hyd = sheet.hydraulic;
  const title = L('Hydraulischer Grundbruch', 'Hydraulic heave');
  if (!hyd) return;
  const z = zGws();
  if (!hyd.needed && hyd.valid !== false) {
    let body = note(tx(
      'Der hydraulische Grundbruch droht nur, wenn das Grundwasser über der Sohle steht und unter der Wand nach oben strömt.',
      'Hydraulic heave can only occur when the groundwater stands above the excavation base and flows upward below the wall.',
    ));
    if (hyd.reason === 'belowSole') {
      body += eq(`${z} = ${length(hyd.gws, d)} \\ge H = ${length(hyd.H, d)}${unit('m')}`);
      body += eq(`h_w = 0${unit('m')}`);
      body += tagLine(L('Nachweis entfällt', 'Check not needed'), L('Grundwasserspiegel auf oder unter der Sohle', 'groundwater level at or below the excavation base'));
    } else {
      body += tagLine(L('Nachweis entfällt', 'Check not needed'), L('kein Grundwasser', 'no groundwater'));
    }
    if (ctx.explain) {
      body += why(tx('Warum entfällt der Nachweis?', 'Why is the check not needed?'), [
        tx('Wasser strömt nur unter der Wand durch, wenn es hinter der Wand höher steht als in der Baugrube. Liegt der Grundwasserspiegel auf oder unter der Sohle (oder gibt es keines), drückt von unten nichts gegen den Boden vor der Wand.',
          'Water only flows below the wall if it stands higher behind the wall than in the excavation. If the groundwater level is at or below the excavation base (or there is none), nothing pushes from below against the soil in front of the wall.'),
      ]);
    }
    addStep(ctx, title, body);
    return;
  }
  if (!hyd.valid) {
    addStep(ctx, title, given(htmlList(hyd.errors, ctx.d)));
    return;
  }

  // Sicherheit mit der vorhandenen Einbindung
  const gw = plainNum(hyd.gammaW);
  const Fmin = plainNum(hyd.Fmin);
  const hw = fixed(hyd.hw, ctx.mid);
  const UP = 'kN/m^2';
  let body = note(tx(
    'Steht das Grundwasser über der Sohle, strömt es unter der Wand durch und drückt den Boden vor der Wand nach oben. Das Gewicht des Bodens unter Auftrieb in der Einbindung muss dagegenhalten.',
    'If the groundwater stands above the excavation base, it flows below the wall and pushes the soil in front of the wall upward. The buoyant weight of the soil in the embedded part has to resist.',
  ));
  body += given(tx(
    `${(FMIN_TEXT[hyd.soil] || FMIN_TEXT.fine)()}: F_min = ${Fmin}; γ_w = ${gw} kN/m³, γ′ = γ − γ_w; ${zGwsText()} = ${length(hyd.gws, d)} m.`,
    `${(FMIN_TEXT[hyd.soil] || FMIN_TEXT.fine)()}: F_min = ${Fmin}; γ_w = ${gw} kN/m³, γ′ = γ − γ_w; ${zGwsText()} = ${length(hyd.gws, d)} m.`,
  ));
  body += sk('hw', res(resultTex(`h_w = H - ${z}`, hold(`${length(hyd.H, d)} - ${length(hyd.gws, d)}`), hyd.hw, ctx.mid, 'm', Number(length(hyd.H, d)) - Number(length(hyd.gws, d)))));
  const layers = mergeByWeight((hyd.layers || []).map((l) => ({ ...l, gammaEff: l.gamma - hyd.gammaW, G: (l.gamma - hyd.gammaW) * l.h })));
  let layered = false;
  if (!layers.length) {
    body += sk('G', res(`G' = 0${unit(UP)}`));
    body += note(tx('Die Wand bindet nicht ein (T = 0): Es gibt kein Bodengewicht, das dagegenhält.', 'The wall is not embedded (T = 0): there is no soil weight that resists.'));
  } else if (layers.length === 1) {
    const l = layers[0];
    const h = length(l.h, d);
    const gamma = plainNum(l.gammaEff + hyd.gammaW);
    const calc = (Number(gamma) - Number(gw)) * Number(h);
    body += sk('G', res(finalTex(ctx, `G' = (\\gamma - \\gamma_w) \\cdot T`, `(${gamma} - ${gw}) \\cdot ${h}`, hyd.Gp, UP, calc)));
  } else {
    // mehrere Böden in der Einbindung: Tabelle, damit jeder Summand seine Schicht hat
    layered = true;
    let calc = 0;
    const terms = [];
    const rows = layers.map((l, i) => {
      const h = length(l.h, d);
      const ge = plainNum(l.gammaEff);
      const G = mv(ctx, Number(ge) * Number(h));
      calc += Number(G);
      terms.push(G);
      return `<tr data-sk="g${i + 1}"><td>${i + 1}</td><td class="num">${length(l.top - hyd.H, d)} – ${length(l.bottom - hyd.H, d)}</td><td class="num">${ge}</td><td class="num">${h}</td><td class="num">${G}</td></tr>`;
    }).join('');
    const head = `<tr><th>${escapeHtml(L('Stück', 'Part'))}</th><th class="num">${escapeHtml(L('Tiefe unter Sohle [m]', 'Depth below base [m]'))}</th><th class="num">γ′ [kN/m³]</th><th class="num">Δz [m]</th><th class="num">γ′ · Δz [kN/m²]</th></tr>`;
    body += `<table class="sol-table gb-sol-heave"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
    body += sk('G', res(finalTex(ctx, `G' = \\sum \\gamma'_i \\cdot \\Delta z_i`, terms.join(' + '), hyd.Gp, UP, calc)));
  }
  const Gp = mv(ctx, hyd.Gp);
  const Fshown = fixed(hyd.F, verdictDigits(hyd.F, hyd.Fmin, hyd.ok, ctx.mid, 'ge', 'exact'));
  const Fcalc = Number(Gp) / (Number(gw) * Number(hw));
  // „≥ F_min = 1.78 ✓“ bleibt ein Stück (am Handy brach die Zeile sonst zwischen Zeichen und Grenzwert um)
  body += sk('G W', res(`F = \\dfrac{G'}{\\gamma_w \\cdot h_w} = \\dfrac{${Gp}}{${gw} \\cdot ${hw}} ${relation(Fcalc, Fshown)} ${underlined(Fshown)} ${hyd.ok ? '\\ge' : '<'} \\mathord{F_{\\min} = ${Fmin}${checkMark(hyd.ok)}}`), Boolean(hyd.ok));
  body += note(hyd.ok
    ? tx('Das Bodengewicht in der vorhandenen Einbindung reicht.', 'The soil weight in the existing embedment is enough.')
    : tx('Das Bodengewicht in der vorhandenen Einbindung reicht nicht; die Wand muss tiefer einbinden.', 'The soil weight in the existing embedment is not enough; the wall has to be embedded deeper.'));
  if (ctx.explain) {
    body += why(tx('Was ist hydraulischer Grundbruch?', 'What is hydraulic heave?'), [
      tx('Das Wasser fliesst vom höheren Spiegel hinter der Wand unter dem Wandfuss durch zur Baugrube. Dabei drückt es den Boden vor der Wand nach oben. Hält das Gewicht unter Auftrieb G′ nicht genug dagegen, bricht die Sohle auf.',
        'The water flows from the higher level behind the wall below the toe into the excavation. On its way it pushes the soil in front of the wall upward. If the buoyant weight G′ does not resist enough, the base heaves and fails.'),
    ]);
  }
  addStep(ctx, title, body);
  sketchLast(ctx, 'heave', skData(ctx, sheet, { layers, layered }));

  // erforderliche Tiefe
  const erf = subReq();
  const min = '\\min';
  let body2 = note(tx(
    'Gesucht ist die Tiefe unter der Sohle, bei der das Gewicht unter Auftrieb gerade F_min-mal so gross ist wie der Wasserdruck γ_w · h_w.',
    'We look for the depth below the base at which the buoyant weight is just F_min times the water pressure γ_w · h_w.',
  ));
  body2 += sk('Greq', res(finalTex(ctx, `G'_{\\text{${erf}}} = F_{${min}} \\cdot \\gamma_w \\cdot h_w`, `${Fmin} \\cdot ${gw} \\cdot ${hw}`, hyd.Greq, UP, Number(Fmin) * Number(gw) * Number(hw))));
  const Greq = mv(ctx, hyd.Greq);
  const pieces = mergeByWeight(hyd.steps || []);
  let summed = false;
  if (hyd.treqInfinite) {
    body2 += sk('t', res(`t_{\\text{${erf}}} \\to \\infty`));
    body2 += given(tx('Unter der Sohle ist der Boden unter Auftrieb nicht schwerer als Wasser (γ′ ≤ 0): Keine Tiefe reicht.', 'Below the base the buoyant soil is not heavier than water (γ′ ≤ 0): no depth is enough.'));
  } else {
    const last = pieces[pieces.length - 1];
    if (pieces.length === 1 && last && last.gammaEff > 0 && Math.abs(last.top - hyd.H) < 1e-9) {
      // ein Boden unter der Sohle (auch in mehreren Schichten eingegeben oder nach unten fortgesetzt): einfache Formel
      const ge = plainNum(last.gammaEff);
      body2 += sk('t', res(finalTex(ctx, `t_{\\text{${erf}}} = \\dfrac{G'_{\\text{${erf}}}}{\\gamma'}`, `\\dfrac{${Greq}}{${ge}}`, hyd.treq, 'm', Number(Greq) / Number(ge), { up: true })));
    } else if (last) {
      summed = true;
      const full = length(last.top - hyd.H, d);
      const beforeValue = pieces.slice(0, -1).reduce((sum, p) => sum + p.G, 0);
      const before = mv(ctx, beforeValue);
      const ge = plainNum(last.gammaEff);
      const calc = Number(full) + (Number(Greq) - Number(before)) / Number(ge);
      const voll = L('voll', 'full');
      // Tabelle der Stücke von der Sohle nach unten; das letzte wird nur so weit gebraucht, bis G′_erf erreicht ist
      let run = 0;
      const rows = pieces.map((p, i) => {
        run += p.G;
        const isLast = i === pieces.length - 1;
        return `<tr data-sk="g${i + 1}"${isLast ? ' class="sum"' : ''}><td>${i + 1}</td><td class="num">${length(p.top - hyd.H, d)} – ${isLast ? fixed(p.bottom - hyd.H, d) : length(p.bottom - hyd.H, d)}</td><td class="num">${plainNum(p.gammaEff)}</td>`
          + `<td class="num">${isLast ? fixed(p.h, d) : length(p.h, d)}</td><td class="num">${mv(ctx, p.G)}</td><td class="num">${mv(ctx, run)}</td></tr>`;
      }).join('');
      const head = `<tr><th>${escapeHtml(L('Stück', 'Part'))}</th><th class="num">${escapeHtml(L('Tiefe unter Sohle [m]', 'Depth below base [m]'))}</th><th class="num">γ′ [kN/m³]</th><th class="num">Δz [m]</th><th class="num">γ′ · Δz [kN/m²]</th><th class="num">Σ [kN/m²]</th></tr>`;
      body2 += `<table class="sol-table gb-sol-heave"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
      body2 += eq(`t_{\\text{${erf}}} = \\sum \\Delta z_{\\text{${voll}}} + \\dfrac{G'_{\\text{${erf}}} - \\sum G'_{\\text{${voll}}}}{\\gamma'_n}`);
      body2 += sk('t', res(finalTex(ctx, `t_{\\text{${erf}}}`, `${full} + \\dfrac{${Greq} - ${before}}{${ge}}`, hyd.treq, 'm', calc, { up: true })));
      body2 += note(tx(
        `Die Stücke bis ${full} m unter der Sohle reichen noch nicht (Σ G′ = ${before} kN/m²); der Rest kommt aus dem Boden darunter${last.continued ? ', der nach unten weiter gilt' : ''}.`,
        `The parts down to ${full} m below the base are not enough yet (Σ G′ = ${before} kN/m²); the rest comes from the soil below${last.continued ? ', which continues downward' : ''}.`,
      ));
    }
  }
  if (finite(hyd.treq) && finite(hyd.T)) {
    const ok = hyd.T >= hyd.treq - 1e-9;
    const [tIn, tReq] = compareShown(hyd.T, hyd.treq, ok, d);
    body2 += sk('Tin', eq(`T = ${tIn}${unit('m')} ${ok ? '\\ge' : '<'} ${hold(`t_{\\text{${erf}}} = ${tReq}${unit('m')}${checkMark(ok)}`)}`), ok);
  }
  if (ctx.explain && summed) {
    body2 += why(tx('Warum stückweise?', 'Why part by part?'), [
      tx('Jeder Boden trägt mit seinem Gewicht unter Auftrieb γ′ · Δz bei. Man zählt von der Sohle nach unten zusammen, bis G′_erf erreicht ist.',
        'Each soil contributes its buoyant weight γ′ · Δz. One adds up from the base downward until G′_req is reached.'),
    ]);
  } else if (ctx.explain) {
    body2 += why(tx('Warum G′_erf / γ′?', 'Why G′_req / γ′?'), [
      tx('In der Schicht unter der Sohle wächst das Gewicht unter Auftrieb gleichmässig mit der Tiefe: G′ = γ′ · t. Nach t aufgelöst ergibt sich die nötige Tiefe.',
        'In the layer below the base the buoyant weight grows evenly with depth: G′ = γ′ · t. Solving for t gives the required depth.'),
    ]);
  }
  // Länge allein aus dem Grundbruch (Kap. 7 fragt danach). Fehlt Kap. 8, steht sie im Schritt „Massgebende
  // Einbindetiefe“ – dort nicht doppelt
  if (finite(hyd.treq) && finite(hyd.length) && finite(sheet.Treq)) {
    const H = length(sheet.H, d);
    const t = mv(ctx, hyd.treq);
    const u = finite(sheet.u) ? sheet.u : 0;
    const hy = L('hyd', 'hyd');
    body2 += u > 0
      ? eq(`L_{\\text{${hy}}} = u + H + t_{\\text{${erf}}} = ${hold(`${length(u, d)} + ${H} + ${t}`)} ${relation(Number(length(u, d)) + Number(H) + Number(t), fixed(hyd.length, d))} ${fixed(hyd.length, d)}${unit('m')}`)
      : eq(`L_{\\text{${hy}}} = H + t_{\\text{${erf}}} = ${hold(`${H} + ${t}`)} ${relation(Number(H) + Number(t), fixed(hyd.length, d))} ${fixed(hyd.length, d)}${unit('m')}`);
    if (ctx.explain) {
      body2 += given(tx('L_hyd ist die Wandlänge, die der hydraulische Grundbruch allein verlangt. Massgebend ist die grössere Einbindetiefe aus Grundbruch und Kap. 8 (nächster Schritt).',
        'L_hyd is the wall length that hydraulic heave alone requires. The larger embedment depth from heave and chapter 8 governs (next step).'));
    }
  }
  addStep(ctx, L('Erforderliche Einbindetiefe (Grundbruch)', 'Required embedment depth (heave)'), body2);
  sketchLast(ctx, 'heaveDepth', skData(ctx, sheet, { pieces }));
}

// Profillänge L_Profil = (u +) H + T_massg, mit dem aufgerundeten T_massg (sonst mit dem Zwischenwert wie bisher). Aufgerundet
// wird auf mindestens cm: Mit 0 oder 1 Dezimalstelle käme sonst bis 1 m mehr heraus als in der Kopfzeile
function sectionLength(ctx, sheet, Tgov, value) {
  const d = ctx.d;
  const gov = L('massg', 'gov');
  const dUp = Math.max(2, d);
  const TgUp = fixedUp(Tgov, dUp) !== fixed(Tgov, dUp);
  const Tg = TgUp ? fixedUp(Tgov, dUp) : mv(ctx, Tgov);
  const H = length(sheet.H, d);
  const u = finite(sheet.u) ? sheet.u : 0;
  const sec = L('Profil', 'section');
  if (u > 0) {
    const ut = length(u, d);
    return sk('Lp', res(finalTex(ctx, `L_{\\text{${sec}}} = u + H + T_{\\text{${gov}}}`, `${ut} + ${H} + ${Tg}`, TgUp ? Number(ut) + Number(H) + Number(Tg) : value, 'm', Number(ut) + Number(H) + Number(Tg), { up: true })));
  }
  return sk('Lp', res(finalTex(ctx, `L_{\\text{${sec}}} = H + T_{\\text{${gov}}}`, `${H} + ${Tg}`, TgUp ? Number(H) + Number(Tg) : value, 'm', Number(H) + Number(Tg), { up: true })));
}

// Welcher Nachweis die Tiefe bestimmt, und (Erklärt) warum die grössere zählt – nur wenn es zwei gibt
const governedBy = (by) => note(by === 'hydraulic'
  ? tx('Massgebend ist der hydraulische Grundbruch.', 'Hydraulic heave governs.')
  : tx('Massgebend ist die Spundwandbemessung nach Kap. 8.', 'The sheet pile design to chapter 8 governs.'));
const whyLarger = (ctx) => (ctx.explain ? why(tx('Warum die grössere Tiefe?', 'Why the larger depth?'), [
  tx('Die Wand muss beides können: im Boden stehen bleiben (Kap. 8) und den Grundbruch verhindern. Die tiefere Einbindung erfüllt den anderen Nachweis mit.',
    'The wall must do both: stay in place in the soil (chapter 8) and prevent heave. The deeper embedment also satisfies the other check.'),
]) : '');

// Die eingegebene Tiefe reicht nicht, und tiefer gilt ein anderer Grundwasserfall: Die Tiefe aus dem alten Fall ist kein
// Resultat. Gezeigt werden die Werte nach dem Übernehmen, wie in Kopfzeile, Karte und grosser Skizze (Prüfrunde 19.12.2026)
function outdatedDepth(ctx, sheet, title, intro) {
  const d = ctx.d;
  const a = sheet.adopted;
  const erf = subReq();
  const gov = L('massg', 'gov');
  let body = intro;
  const [tIn, tReq] = compareShown(sheet.T, sheet.Tgov, false, d);
  body += sk('Tin', given(tx(`Mit Fall ${sheet.case} wäre T_${erf} = ${tReq} m; eingegeben ist T = ${tIn} m. Die Wand muss tiefer einbinden.`, `With case ${sheet.case}, T_${erf} would be ${tReq} m; T = ${tIn} m is entered. The wall has to be embedded deeper.`)));
  body += given(`${htmlList(sheet.warnings.filter((w) => w.code === 'spCaseChangesAtTgov'), d)} ${MARK(false)}`);
  if (a) {
    body += given(tx(`Nach dem Übernehmen (T = ${fixed(a.T, 2)} m, Fall ${a.case}):`, `After adopting it (T = ${fixed(a.T, 2)} m, case ${a.case}):`));
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}} = T_{\\text{${erf}}}`, '', a.Tgov, 'm', NaN, { up: true })));
    body += sectionLength(ctx, sheet, a.Tgov, a.length) + governedBy('sheetPile'); // nur von Fall 1 nach 2: kein Grundbruchnachweis
    body += res(finalTex(ctx, 'M_{\\max}', '', a.M, 'kNm/m', NaN));
    if (sheet.anchored && finite(a.A)) body += res(finalTex(ctx, 'A', '', a.A, 'kN/m', NaN));
    for (const steel of STEELS) if (a.W && finite(a.W[steel])) body += res(finalTex(ctx, `W_{\\text{${erf}},\\,\\text{${steel}}}`, '', a.W[steel], 'cm^3/m', NaN));
  } else if (finite(sheet.caseAtTgov) && sheet.coef && sheet.coef.source !== 'table') {
    body += given(tx(`T_${gov} und L_${L('Profil', 'section')} stehen erst fest, wenn die Beiwerte für Fall ${sheet.caseAtTgov} eingegeben sind.`, `T_${gov} and L_${L('Profil', 'section')} follow once the coefficients for case ${sheet.caseAtTgov} have been entered.`));
  }
  addStep(ctx, title, body);
  if (a) sketchLast(ctx, 'embedment', skData(ctx, { ...sheet, Treq: a.Treq, Tgov: a.Tgov, length: a.length }, { which: 'governing' }));
}

function governingStep(ctx, sheet) {
  const d = ctx.d;
  const erf = subReq();
  const gov = L('massg', 'gov');
  const hyd = sheet.hydraulic;
  const hydUsed = hyd && hyd.needed && hyd.valid && (finite(hyd.treq) || hyd.treqInfinite);
  const Ttext = mv(ctx, sheet.Treq);
  const title = L('Massgebende Einbindetiefe und Profillänge', 'Governing embedment depth and section length');
  const stickUp = finite(sheet.u) && sheet.u > 0;
  // ohne Nachweis des hydraulischen Grundbruchs gibt es nur T_erf
  let body = note(!hydUsed
    ? stickUp
      ? tx('Die Profillänge ist der Kopfüberstand u plus die freie Höhe H plus die Einbindetiefe.', 'The section length is the head projection u above ground plus the retained height H plus the embedment depth.')
      : tx('Die Profillänge ist die freie Höhe H plus die Einbindetiefe.', 'The section length is the retained height H plus the embedment depth.')
    : stickUp
    ? tx('Beide Einbindetiefen müssen eingehalten sein: massgebend ist die grössere. Die Profillänge ist der Kopfüberstand u plus die freie Höhe H plus diese Tiefe.',
      'Both embedment depths must be met: the larger one governs. The section length is the head projection u above ground plus the retained height H plus this depth.')
    : tx('Beide Einbindetiefen müssen eingehalten sein: massgebend ist die grössere. Die Profillänge ist die freie Höhe H plus diese Tiefe.',
      'Both embedment depths must be met: the larger one governs. The section length is the retained height H plus this depth.'));
  if (sheet.Tgov === Infinity) {
    body += res(`T_{\\text{${gov}}} = \\max(T_{\\text{${erf}}},\\ t_{\\text{${erf}}}) = \\max(${Ttext},\\ \\infty) = ${underlined('\\infty')}`);
    // keine Zeile „L_Profil = ∞“: mit diesem Boden gibt es keine Länge
    body += given(tx(
      'Mit diesem Boden lässt sich der hydraulische Grundbruch nicht nachweisen (γ′ ≤ 0): Es gibt keine ausreichende Einbindetiefe und damit keine Profillänge.',
      'With this soil hydraulic heave cannot be verified (γ′ ≤ 0): there is no sufficient embedment depth and therefore no section length.',
    ));
    addStep(ctx, title, body);
    return;
  }
  if (sheet.caseOutdated) {
    outdatedDepth(ctx, sheet, title, body);
    return;
  }
  if (hydUsed) {
    const t = mv(ctx, hyd.treq);
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}} = \\max(T_{\\text{${erf}}},\\ t_{\\text{${erf}}})`, `\\max(${Ttext},\\ ${t})`, sheet.Tgov, 'm', Math.max(Number(Ttext), Number(t)), { up: true })));
  } else {
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}} = T_{\\text{${erf}}}`, '', sheet.Tgov, 'm', NaN, { up: true })));
  }
  body += sectionLength(ctx, sheet, sheet.Tgov, sheet.length);
  body += governedBy(sheet.TgovBy);
  if (finite(sheet.Tdelta)) {
    const ok = sheet.Tdelta >= -1e-6;
    const [tIn, tGov] = compareShown(sheet.T, sheet.Tgov, ok, d);
    body += sk('Tin', given(ok
      ? tx(`Eingegeben ist T = ${tIn} m ≥ T_${gov} = ${tGov} m: Die Einbindetiefe reicht.`, `Entered T = ${tIn} m ≥ T_${gov} = ${tGov} m: the embedment depth is enough.`)
      : tx(`Eingegeben ist T = ${tIn} m < T_${gov} = ${tGov} m: Die Wand muss tiefer einbinden.`, `Entered T = ${tIn} m < T_${gov} = ${tGov} m: the wall has to be embedded deeper.`)));
  }
  const change = sheet.warnings.filter((w) => w.code === 'spCaseChangesAtTgov');
  if (change.length) body += given(htmlList(change, ctx.d));
  if (hydUsed) body += whyLarger(ctx);
  addStep(ctx, title, body);
  sketchLast(ctx, 'embedment', skData(ctx, sheet, { which: 'governing' }));
}

// Schluss ohne Bemessung nach Kap. 8 (Boden passt nicht oder Beiwerte fehlen): sagen, was offen ist, und – falls der
// Grundbruch gerechnet ist – die Länge, die er allein verlangt
function openStep(ctx, sheet, kap8) {
  const d = ctx.d;
  const hyd = sheet.hydraulic;
  const erf = subReq();
  const open = sheet.errors.filter((e) => ['spGovUndetermined', 'spTargetInvalid'].includes(e.code));
  const missing = sheet.coef && Array.isArray(sheet.coef.missing) ? sheet.coef.missing : [];
  let reason;
  const soilNr = ctx.soilNr || ctx.start;
  if (!sheet.soil) reason = tx(`Die Bemessung nach Kap. 8 fehlt: Der Boden erfüllt die Voraussetzungen nicht (Schritt ${soilNr}).`, `The design to chapter 8 is missing: the soil does not meet the conditions (step ${soilNr}).`);
  else if (sheet.errors.some((e) => e.code === 'spAnglesNotZero')) reason = tx(`Die Bemessung nach Kap. 8 fehlt: Wand oder Gelände sind geneigt, Kap. 8 verlangt eine senkrechte Wand und waagrechtes Gelände (Schritt ${soilNr}).`, `The design to chapter 8 is missing: the wall or the ground is inclined; chapter 8 requires a vertical wall and level ground (step ${soilNr}).`);
  else if (sheet.errors.some((e) => e.code === 'spWallTooShort')) {
    // T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10): mit H′ < H ist die Grenze H′
    reason = sheet.errors.some((e) => e.code === 'spWallTooShort' && e.params && e.params.small)
      ? tx('Die Bemessung nach Kap. 8 fehlt: Die Umrechnung der kleinen Auflast verkürzt die Wand auf eine fiktive Höhe H′ unter 0.5 m, dafür tragen die Tabellen nicht.', 'The design to chapter 8 is missing: converting the small surcharge shortens the wall to a fictitious height H′ below 0.5 m, to which the tables do not apply.')
      : finite(sheet.Hfict) && sheet.Hfict < sheet.H - 1e-9
      ? tx('Die Bemessung nach Kap. 8 fehlt: L_erf ist nicht länger als die fiktive Höhe H′ (kleiner als H), T_erf = L_erf − H′ wäre nicht grösser als 0 – die Wand hätte keine Einbindung.', 'The design to chapter 8 is missing: L_req is not longer than the fictitious height H′ (smaller than H), T_req = L_req − H′ would not be greater than 0 – the wall would have no embedment.')
      : tx('Die Bemessung nach Kap. 8 fehlt: L_erf ist nicht länger als die Wandhöhe H, die Wand hätte keine Einbindung.', 'The design to chapter 8 is missing: L_req is not longer than the wall height H, the wall would have no embedment.');
  }
  else if (kap8 && missing.includes('alpha')) reason = tx('Die Bemessung nach Kap. 8 fehlt: Der Beiwert α ist noch nicht eingegeben.', 'The design to chapter 8 is missing: the coefficient α has not been entered yet.');
  else reason = tx('Die Bemessung nach Kap. 8 ist nicht vollständig.', 'The design to chapter 8 is not complete.');
  let body = open.length ? given(htmlList(open, ctx.d)) : '';
  body += given(reason);
  if (hyd && hyd.needed && hyd.valid && finite(hyd.treq) && finite(hyd.length)) {
    const H = length(sheet.H, d);
    const t = mv(ctx, hyd.treq);
    const u = finite(sheet.u) ? sheet.u : 0;
    const hy = L('hyd', 'hyd');
    if (u > 0) body += eq(`L_{\\text{${hy}}} = u + H + t_{\\text{${erf}}} = ${hold(`${length(u, d)} + ${H} + ${t}`)} ${relation(Number(length(u, d)) + Number(H) + Number(t), fixed(hyd.length, d))} ${fixed(hyd.length, d)}${unit('m')}`);
    else body += eq(`L_{\\text{${hy}}} = H + t_{\\text{${erf}}} = ${hold(`${H} + ${t}`)} ${relation(Number(H) + Number(t), fixed(hyd.length, d))} ${fixed(hyd.length, d)}${unit('m')}`);
    body += given(tx(
      'L_hyd ist die Länge, die der hydraulische Grundbruch allein verlangt. Die massgebende Einbindetiefe T_massg und die Profillänge L_Profil stehen erst fest, wenn auch T_erf aus Kap. 8 bekannt ist.',
      'L_hyd is the length that hydraulic heave alone requires. The governing embedment depth T_gov and the section length L_section are only known once T_req from chapter 8 is known as well.',
    ));
  } else {
    body += given(tx(
      'Die massgebende Einbindetiefe T_massg und die Profillänge L_Profil stehen erst fest, wenn T_erf aus Kap. 8 bekannt ist.',
      'The governing embedment depth T_gov and the section length L_section are only known once T_req from chapter 8 is known.',
    ));
  }
  addStep(ctx, L('Massgebende Einbindetiefe', 'Governing embedment depth'), body);
}

// Hinweis oben bei 0/1 Stellen (wie beim Erddruck): Ergebnisse gerundet, weitergerechnet wird genauer
export function sheetRoundingNote(d) {
  const text = d === 1
    ? L('Ergebnisse mit 1 Nachkommastelle wie in Kopf und Karte; weitergerechnet wird mit drei gültigen Ziffern (H′, L_erf, M_max, G′), damit sich die Rechnung nachvollziehen lässt.', 'Results with 1 decimal place as in the header and the card; the calculation continues with three significant digits (H′, L_req, M_max, G′) so that it can be followed.')
    : L('Ergebnisse ohne Nachkommastellen wie in Kopf und Karte; weitergerechnet wird mit drei gültigen Ziffern (H′, L_erf, M_max, G′), damit sich die Rechnung nachvollziehen lässt.', 'Results without decimal places as in the header and the card; the calculation continues with three significant digits (H′, L_req, M_max, G′) so that it can be followed.');
  return `<p class="gb-muted sol-rounding">${subscripts(escapeHtml(text))}</p>`;
}

// ---------- Einstieg ----------

export function sheetSolution(model, ep, sheet, opts = {}) {
  const ctx = solutionContext(opts);
  ctx.model = model; // Schichtfarben der Skizzen
  const title = L('Spundwand', 'Sheet pile wall');
  try {
    if (!sheet || typeof sheet !== 'object' || !Array.isArray(sheet.errors)) {
      hintStep(ctx, title, escapeHtml(L('Noch kein Ergebnis der Spundwand – zuerst die Eingaben vervollständigen.', 'No sheet pile result yet – complete the input first.')));
      return finish(ctx);
    }
    if (!sheet.hydraulic) {
      // Grundeingaben fehlerhaft: computeSheetPile bricht vor dem Bemessen ab
      const list = sheet.errors.length ? htmlList(sheet.errors, ctx.d) : escapeHtml(L('Die Eingaben reichen noch nicht für die Bemessung.', 'The input is not yet enough for the design.'));
      hintStep(ctx, title, `${escapeHtml(L('Noch nicht berechenbar:', 'Not yet calculable:'))}<br>${list}`);
      return finish(ctx);
    }
    if (!Array.isArray(sheet.warnings)) sheet = { ...sheet, warnings: [] };
    if (!Array.isArray(sheet.profiles)) sheet = { ...sheet, profiles: [] };
    if (!sheet.coef || typeof sheet.coef !== 'object') sheet = { ...sheet, coef: { missing: [] } };
    if (ctx.d < 2) ctx.blocks.push(sheetRoundingNote(ctx.d));

    part(ctx, 'sheet');
    soilStep(ctx, sheet);
    const kap8 = sheet.soil && finite(sheet.Hfict);
    // Der Grundwasserfall wählt die Spalte der Tabelle: ohne Kap. 8 (Boden passt nicht) entfällt der Schritt
    if (sheet.soil && sheet.case >= 1 && sheet.case <= 4) caseStep(ctx, sheet);
    if (kap8) {
      heightStep(ctx, sheet);
      // H′ = 0: keine Kette aus Nullen („0.00³/6“, „W = 40 ≥ 0.00“), nur die Meldung „keine Bemessung“
      if (sheet.Hfict <= 1e-9) tooShortStep(ctx, sheet, false);
      else {
        coefficientStep(ctx, sheet);
        part(ctx, 'design');
        if (finite(sheet.L) && finite(sheet.Treq)) lengthStep(ctx, sheet);
        else if (finite(sheet.L)) tooShortStep(ctx, sheet, true);
        if (finite(sheet.M)) momentStep(ctx, sheet);
        if (sheet.anchored && finite(sheet.A)) anchorStep(ctx, sheet);
        if (sheet.W && STEELS.some((steel) => finite(sheet.W[steel]))) {
          modulusStep(ctx, sheet);
          // gilt mit der massgebenden Tiefe ein anderer Fall, ist M hier zu klein: kein Profil wählen (governingStep sagt, was gilt)
          if (!sheet.caseOutdated) profileStep(ctx, sheet);
        }
      }
    }
    part(ctx, 'heave');
    hydraulicSteps(ctx, sheet);
    part(ctx, 'length');
    if (finite(sheet.Tgov) || sheet.Tgov === Infinity) governingStep(ctx, sheet);
    else openStep(ctx, sheet, kap8);
    return finish(ctx);
  } catch (error) {
    // Nie den ganzen Lösungsweg verlieren: was schon steht, bleibt; dazu ein Hinweis
    ctx.part = null;
    hintStep(ctx, title, escapeHtml(L('Dieser Teil des Lösungswegs liess sich nicht erstellen.', 'This part of the worked solution could not be created.')));
    return finish(ctx);
  }
}
