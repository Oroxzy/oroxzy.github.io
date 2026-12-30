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
import { verdictDigits, fixedUp, betweenText } from './verdict.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { tex, note, given, why, underlined, unit, relation, checkMark, subReq } from '../shared/steps.js';
import {
  eq, res, finite, subscripts, tx, sk, hold, plainNum, factorText, stepText, midText, solutionContext, addStep, finish, resultTex,
  registerSolution, finalTex, upText,
} from './solution-base.js';
import { sketchLast } from './solution-sketch.js';
import './solution-sketch-sheet.js';
import { anchoredSteps, footStep } from './solution-anchored.js';

// Beiwerte wie in der Tabelle Kap. 8 mit Endnullen: α mit 2, β und δ mit 3 Stellen („2.10“, „0.170“); eingegebene Werte
// mit mehr Stellen bleiben ungerundet
export const COEF_DIGITS = { alpha: 2, beta: 3, delta: 3 };
export const coefNum = (name, value) => {
  const text = plainNum(value);
  const n = COEF_DIGITS[name] || 0;
  return (text.split('.')[1] || '').length >= n ? text : (Math.round(value * 1e6) / 1e6).toFixed(n);
};

// Abschnittstitel (solution-parts.js) vormerken: er erscheint vor dem nächsten Schritt – ein Abschnitt ohne Schritt
// bekommt so keinen Titel
const part = (ctx, key, title = '') => { ctx.part = key; ctx.partTitle = title; }; // title: statt des üblichen Titels

// Zwischenwert zum Weiterrechnen (H′, L_erf, M_max, G′): wie die Ergebnisse, bei 0/1 Stellen aber mit drei gültigen
// Ziffern – sonst stünde „H′ = 4 m“ (H = 3.5 m) und „0.183 · 19 · 4³/6 ≈ 25“ (Prüfung 06.12.2026, A4)
const mv = (ctx, value) => stepText(value, ctx.d);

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
  3: () => L('Wasser in der unteren Hälfte der Wandhöhe H', 'water in the lower half of the wall height H'),
  4: () => L('Wasser in der oberen Hälfte der Wandhöhe H', 'water in the upper half of the wall height H'),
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
    // die Tiefe, die nicht reicht, kommt erst später: mit Zahl und Schritt nennen (Rechenprüfung 26.12.2026)
    const [tIn, tReq] = compareShown(sheet.T, sheet.Tgov, false, d);
    const deeper = gws === null || sheet.caseAtTgov !== 2 ? ['', ''] : [`, weil die Wand dann bis ins Grundwasser reicht (H + T_${subReq()} ≥ ${zGwsText()} = ${gws} m)`, `, because the wall then reaches the groundwater (H + T_${subReq()} ≥ ${zGwsText()} = ${gws} m)`];
    body += given(`${tx(`Das gilt für die eingegebene Einbindetiefe T = ${tIn} m. Sie reicht nicht (T_${subReq()} = ${tReq} m, Schritt „Länge und Einbindetiefe“), und tiefer gilt Fall ${sheet.caseAtTgov}${deeper[0]}: Die Werte mit Fall ${kase} in den nächsten Schritten sind keine Bemessung.`,
      `This applies to the entered embedment T = ${tIn} m. It is not enough (T_${subReq()} = ${tReq} m, step “Length and embedment depth”), and deeper down case ${sheet.caseAtTgov} applies${deeper[1]}: the values with case ${kase} in the next steps are not a design.`)} ${MARK(false)}`);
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
  let body = sk('p', given(tx(`Auflast p = q = ${qText} kN/m² (Terrainauflast); in Kap. 8 heisst sie p.`, `Surcharge p = q = ${qText} kN/m² (surcharge on the ground); chapter 8 calls it p.`)));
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
    'Für eine andere Auflast als 10 kN/m² rechnet die App mit der fiktiven Höhe H′.',
    'For a surcharge other than 10 kN/m² the app works with the fictitious height H′.',
  ));
  // Herkunft der 0.5 m in jeder Stufe (stand nur in „Erklärt“; Rechenprüfung 26.12.2026)
  body += given(tx(
    'Die Beiwerte aus Kap. 8 enthalten schon eine Auflast von 10 kN/m², das sind rund 0.5 m Boden: Darum − 0.5 m. Die wirkliche Auflast p zählt wie eine zusätzliche Bodenschicht der Höhe p/γ.',
    'The coefficients from chapter 8 already include a surcharge of 10 kN/m², which is about 0.5 m of soil: hence − 0.5 m. The actual surcharge p counts like an additional soil layer of height p/γ.',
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
      tx('Die Werte gelten für einen einheitlichen Boden ohne Kohäsion und die Auflast 10 kN/m². Zwischen den Zeilen sieht das Skript keine Interpolation vor – darum nimmt die App nur genaue Zeilen; für ein anderes φ gibst du die Beiwerte selbst ein.',
        'The values apply to uniform soil without cohesion and a surcharge of 10 kN/m². The course notes give no interpolation between rows – so the app only takes exact rows; for another φ you enter the coefficients yourself.'),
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
    ? tx('α liefert die nötige Länge der Wand ab OK Gelände bis zum Wandfuss. Zieht man die Wandhöhe H ab, bleibt die Einbindetiefe unter der Sohle.',
      'α gives the required wall length from ground level down to the toe. Subtracting the wall height H leaves the embedment depth below the excavation base.')
    : lower
      ? tx('α liefert die nötige Länge L_erf der Wand mit der fiktiven Höhe H′. Hier ist H′ kleiner als H: Zieht man H′ ab, bleibt die Einbindetiefe unter der Sohle – abgezogen wird die kleinere der Höhen H und H′.',
        'α gives the required length L_req of the wall with the fictitious height H′. Here H′ is smaller than H: subtracting H′ leaves the embedment depth below the excavation base – the smaller of the heights H and H′ is subtracted.')
      : tx('α liefert die nötige Länge L_erf der Wand mit der fiktiven Höhe H′. Hier ist H′ grösser als H: Abgezogen wird die kleinere der Höhen, also die Wandhöhe H – so bleibt die Einbindetiefe unter der Sohle auf der sicheren Seite.',
        'α gives the required length L_req of the wall with the fictitious height H′. Here H′ is larger than H: the smaller of the heights is subtracted, i.e. the wall height H – this keeps the embedment depth below the excavation base on the safe side.'));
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
    // H′ in beiden Zeilen mit derselben Zahl, sichtbar zwischen 0 und 0.5 m (Prüfrunde 26-12, A36R)
    const lim = finite(small.params.min) ? small.params.min : 0.5;
    const hfText = Number(Hf) > 0 && Number(Hf) < lim ? Hf : betweenText(sheet.Hfict, lim, Math.max(1, d));
    // L_erf wie sonst herleiten (Karte und „Eigene Lösung prüfen“ nennen es), dann der Grund: H′ < 0.5 m (A34R)
    if (formula) body += res(finalTex(ctx, `L_{\\text{${subReq()}}} = \\gamma_G \\cdot \\alpha \\cdot H'`, `${gG} \\cdot ${a} \\cdot ${hfText}`, sheet.L, 'm', Number(gG) * Number(a) * Number(hfText)));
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
  // mit γ_G = 1 ist M_max der Wert auf Gebrauchsniveau (so nennt ihn das Skript), sonst ein Bemessungswert
  const serviceLevel = Math.abs(sheet.gammaG - 1) < 1e-9;
  let body = note(serviceLevel
    ? tx('β liefert das grösste Biegemoment je Meter Wand, hier auf Gebrauchsniveau (γ_G = 1). Es bestimmt das Profil, nicht die Einbindetiefe.',
      'β gives the maximum bending moment per metre of wall, here at service level (γ_G = 1). It decides the section, not the embedment depth.')
    : tx('β liefert das grösste Biegemoment je Meter Wand (Bemessungswert mit γ_G). Es bestimmt das Profil, nicht die Einbindetiefe.',
      'β gives the maximum bending moment per metre of wall (design value with γ_G). It decides the section, not the embedment depth.'));
  body += given(tx('Der Teiler 6 gehört zur Tabelle: β ist für γ · H′³ / 6 angegeben.', 'The divisor 6 belongs to the table: β is given for γ · H′³ / 6.'));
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
    'Aus dem Moment und der zulässigen Spannung des Stahls folgt das nötige Widerstandsmoment je Meter Wand.',
    'From the moment and the allowable stress of the steel follows the required section modulus per metre of wall.',
  ));
  const steels = STEELS.filter((steel) => finite(sheet.W[steel]) && finite(sheet.sigma && sheet.sigma[steel]));
  if (steels.length) {
    body += given(tx(
      `Zulässige Spannung σ_${zul} (Eingabe): ${steels.map((steel) => `${steel} = ${plainNum(sheet.sigma[steel])}`).join(', ')} N/mm². Der Faktor 1000 gleicht die Einheiten an: M in kNm/m, W in cm³/m.`,
      `Allowable stress σ_${zul} (input): ${steels.map((steel) => `${steel} = ${plainNum(sheet.sigma[steel])}`).join(', ')} N/mm². The factor 1000 matches the units: M in kNm/m, W in cm³/m.`,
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
  // Regel und Quelle in jeder Stufe: Ohne sie ist W in der Tabelle eine Zahl ohne Herkunft (Rechenprüfung 26.12.2026)
  let body = given(tx(
    'Gesucht ist je Stahlsorte das Profil mit dem kleinsten Widerstandsmoment, das noch reicht: W ≥ W_erf (W je Meter Wand aus den Herstellerkatalogen).',
    'For each steel grade the section with the smallest section modulus that is still enough is chosen: W ≥ W_req (W per metre of wall from the manufacturers’ catalogues).',
  ));
  body += note(tx('Der Nachweis dazu ist die vorhandene Spannung σ gegen die zulässige.', 'The check is the actual stress σ against the allowable stress.'));
  body += eq(`\\sigma = \\dfrac{M_{\\max} \\cdot 1000}{W} \\le \\sigma_{\\text{${zul}}}`);
  // Tabelle: Stahl · Profil · Reihe · W_erf · W · σ · σ_zul · Urteil (die Zeile gehört zum Balken der Skizze)
  const head = `<tr><th>${escapeHtml(L('Stahl', 'Steel'))}</th><th>${escapeHtml(L('Profil', 'Section'))}</th><th>${escapeHtml(L('Reihe', 'Series'))}</th>`
    + `<th class="num">W<sub>${erf}</sub></th><th class="num">W</th><th class="num">σ</th><th class="num">σ<sub>${zul}</sub></th><th class="c"></th></tr>`;
  // so viele Stellen, dass die gezeigten Zahlen zum ✓ passen („W_erf 255, W 254.7 ✓“ bei 0 Stellen; Rechenprüfung 26.12.2026)
  const notOver = (value, limit) => { for (let dd = d; dd < 4; dd++) if (Number(fixed(value, dd)) <= limit) return fixed(value, dd); return fixed(value, 4); };
  let exactM = true;
  const rows = steels.map((steel) => {
    const p = best[steel];
    const Wreq = p ? notOver(sheet.W[steel], p.W) : fixed(sheet.W[steel], d);
    const sigmaLim = finite(sheet.sigma && sheet.sigma[steel]) ? plainNum(sheet.sigma[steel]) : '–';
    if (!p) {
      return `<tr data-sk="${steel}"><td>${steel}</td><td colspan="2">${escapeHtml(L('kein Profil reicht', 'no section is enough'))}</td><td class="num">${Wreq}</td><td class="num">–</td><td class="num">–</td><td class="num">${sigmaLim}</td><td class="c">${MARK(false)}</td></tr>`;
    }
    const sigma = finite(sheet.M) && p.W > 0 ? (sheet.M * 1000) / p.W : NaN;
    const sigmaText = finite(sigma) ? notOver(sigma, Number(sigmaLim)) : '–';
    if (finite(sigma) && relation((Number(mv(ctx, sheet.M)) * 1000) / p.W, sigmaText) !== '=') exactM = false;
    return `<tr data-sk="${steel}"><td>${steel}</td><td><strong>${escapeHtml(p.name)}</strong></td><td>${escapeHtml(p.series)}</td><td class="num">${Wreq}</td><td class="num">${escapeHtml(plainNum(p.W))}</td>`
      + `<td class="num">${sigmaText}</td><td class="num">${sigmaLim}</td><td class="c">${MARK(true)}</td></tr>`;
  }).join('');
  body += `<div class="gb-table-wrap"><table class="sol-table gb-sol-profile"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`; // schmal: die Tabelle rollt in der Karte
  body += `<p class="gb-muted gb-table-units">${escapeHtml(L('W in cm³/m, σ in N/mm²', 'W in cm³/m, σ in N/mm²') + (exactM ? '' : L('; σ mit dem ungerundeten Moment', '; σ with the unrounded moment')))}</p>`;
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
    // eine schon verankerte Wand: „zusätzlich“ (30.12.2026)
    body += given(tx(
      `Wo kein Profil reicht: höhere Stahlsorte wählen, die Wand ${sheet.anchored ? 'zusätzlich ' : ''}verankern oder abstützen (kleineres Moment) oder ein stärkeres Profil aus einem eigenen Katalog nehmen.`,
      `Where no section is enough: choose a higher steel grade, ${sheet.anchored ? 'add another anchor or prop' : 'anchor or prop the wall'} (smaller moment) or take a stronger section from your own catalogue.`,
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
    body += `<details class="sol-details"><summary>${escapeHtml(L('Kleinstes passendes Profil je Reihe (W in cm³/m)', 'Smallest suitable section per series (W in cm³/m)'))}</summary><div class="gb-table-wrap"><table class="sol-table gb-sol-series"><thead>${head2}</thead><tbody>${rows2}</tbody></table></div></details>`;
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
  // Quelle von F_min nennen (Skript Kap. 7); ein eigener Wert ist eine Eingabe
  const from = hyd.soil === 'custom' ? ['', ''] : [' (Skript Kap. 7)', ' (course notes, chapter 7)'];
  body += given(tx(
    `${(FMIN_TEXT[hyd.soil] || FMIN_TEXT.fine)()}: F_min = ${Fmin}${from[0]}; γ_w = ${gw} kN/m³, γ′ = γ − γ_w; ${zGwsText()} = ${length(hyd.gws, d)} m. In der Baugrube steht das Wasser auf Höhe der Sohle.`,
    `${(FMIN_TEXT[hyd.soil] || FMIN_TEXT.fine)()}: F_min = ${Fmin}${from[1]}; γ_w = ${gw} kN/m³, γ′ = γ − γ_w; ${zGwsText()} = ${length(hyd.gws, d)} m. In the excavation the water stands at the excavation base.`,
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
    body += `<div class="gb-table-wrap"><table class="sol-table gb-sol-heave"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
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
    body2 += sk('t', res(`t_{\\text{hyd}} \\to \\infty`));
    body2 += given(tx('Unter der Sohle ist der Boden unter Auftrieb nicht schwerer als Wasser (γ′ ≤ 0): Keine Tiefe reicht.', 'Below the base the buoyant soil is not heavier than water (γ′ ≤ 0): no depth is enough.'));
  } else {
    const last = pieces[pieces.length - 1];
    if (pieces.length === 1 && last && last.gammaEff > 0 && Math.abs(last.top - hyd.H) < 1e-9) {
      // ein Boden unter der Sohle (auch in mehreren Schichten eingegeben oder nach unten fortgesetzt): einfache Formel
      const ge = plainNum(last.gammaEff);
      body2 += sk('t', res(finalTex(ctx, `t_{\\text{hyd}} = \\dfrac{G'_{\\text{${erf}}}}{\\gamma'}`, `\\dfrac{${Greq}}{${ge}}`, hyd.treq, 'm', Number(Greq) / Number(ge), { up: true })));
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
      body2 += `<div class="gb-table-wrap"><table class="sol-table gb-sol-heave"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
      body2 += eq(`t_{\\text{hyd}} = \\sum \\Delta z_{\\text{${voll}}} + \\dfrac{G'_{\\text{${erf}}} - \\sum G'_{\\text{${voll}}}}{\\gamma'_n}`);
      body2 += sk('t', res(finalTex(ctx, `t_{\\text{hyd}}`, `${full} + \\dfrac{${Greq} - ${before}}{${ge}}`, hyd.treq, 'm', calc, { up: true })));
      body2 += note(tx(
        `Die Stücke bis ${full} m unter der Sohle reichen noch nicht (Σ G′ = ${before} kN/m²); der Rest kommt aus dem Boden darunter${last.continued ? ', der nach unten weiter gilt' : ''}.`,
        `The parts down to ${full} m below the base are not enough yet (Σ G′ = ${before} kN/m²); the rest comes from the soil below${last.continued ? ', which continues downward' : ''}.`,
      ));
    }
  }
  if (finite(hyd.treq) && finite(hyd.T)) {
    const ok = hyd.T >= hyd.treq - 1e-9;
    let [tIn, tReq] = compareShown(hyd.T, hyd.treq, ok, d);
    const up = upText(hyd.treq, d); // aufgerundet wie in der Zeile darüber, solange der Vergleich stimmt
    if (Number(tIn) >= Number(up) === ok) tReq = up;
    body2 += sk('Tin', res(`T = ${tIn}${unit('m')} ${ok ? '\\ge' : '<'} ${hold(`t_{\\text{hyd}} = ${tReq}${unit('m')}${checkMark(ok)}`)}`), ok);
  }
  // Länge allein aus dem Grundbruch (Kap. 7 fragt danach). Fehlt Kap. 8, steht sie im Schritt „Massgebende
  // Einbindetiefe“ – dort nicht doppelt
  if (finite(hyd.treq) && finite(hyd.length) && finite(sheet.Treq)) {
    body2 += hydLength(ctx, sheet);
    if (ctx.explain) {
      body2 += given(noFoot(sheet)
        ? tx('L_hyd ist die Wandlänge, die der hydraulische Grundbruch verlangt. Ohne Auflager im Boden zählt nur diese Tiefe.',
          'L_hyd is the wall length that hydraulic heave requires. Without a support in the ground only this depth counts.')
        : sheet.method === 'beam'
        ? tx('L_hyd ist die Wandlänge, die der hydraulische Grundbruch allein verlangt. Weiter zählt die grössere Einbindetiefe aus hydraulischem Grundbruch und Fussauflager.',
          'L_hyd is the wall length that hydraulic heave alone requires. The larger embedment depth from heave and toe support is used from here on.')
        : tx('L_hyd ist die Wandlänge, die der hydraulische Grundbruch allein verlangt. Weiter zählt die grössere Einbindetiefe aus hydraulischem Grundbruch und Kap. 8 (nächster Schritt).',
          'L_hyd is the wall length that hydraulic heave alone requires. The larger embedment depth from heave and chapter 8 is used from here on (next step).'));
    }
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
  addStep(ctx, L('Erforderliche Einbindetiefe (hydraulischer Grundbruch)', 'Required embedment depth (heave)'), body2);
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

// Wandlänge allein aus dem Grundbruch, L_hyd = (u +) H + t_hyd: Summe der gezeigten Zahlen, t_hyd auf mindestens cm aufgerundet
// wie bei der Profillänge (bei 0 Stellen stand „6.5 + 10.5 ≈ 18 m“; Rechenprüfung 26.12.2026)
function hydLength(ctx, sheet) {
  const d = ctx.d;
  const u = finite(sheet.u) ? sheet.u : 0;
  const parts = [...(u > 0 ? [length(u, d)] : []), length(sheet.H, d), upText(sheet.hydraulic.treq, Math.max(2, d))];
  const calc = parts.reduce((sum, text) => sum + Number(text), 0);
  const sum = fixed(calc, Math.max(2, d));
  const up = Number(fixedUp(calc, d)) > Number(sum) + 1e-9 ? ` \\;\\Rightarrow\\; ${fixedUp(calc, d)}${unit('m')}\\ \\text{(${L('aufgerundet', 'rounded up')})}` : '';
  return eq(`L_{\\text{hyd}} = ${u > 0 ? 'u + ' : ''}H + t_{\\text{hyd}} = ${hold(parts.join(' + '))} ${relation(calc, sum)} ${up || Number(fixed(calc, d)) !== Number(sum) ? sum : fixed(calc, d)}${unit('m')}${up}`);
}

// Welcher Nachweis die Tiefe bestimmt, und (Erklärt) warum die grössere zählt – nur wenn es zwei gibt
const governedBy = (by, beam = null) => note(by === 'free'
  ? tx('Kein Nachweis verlangt eine Einbindetiefe.', 'No check requires an embedment depth.')
  : by === 'hydraulic'
  ? tx('Massgebend ist der hydraulische Grundbruch.', 'Hydraulic heave governs.')
  : by === 'support' && beam && beam.TreqStage && beam.TreqStage.kind === 'cantilever' ? tx('Massgebend ist der Voraushub: Dort steht die Wand noch ohne Anker im Boden.', 'The initial excavation governs: there the wall still stands in the soil without an anchor.')
  : by === 'support' ? tx('Massgebend ist das Fussauflager der verankerten Wand.', 'The toe support of the anchored wall governs.')
  : tx('Massgebend ist die Spundwandbemessung nach Kap. 8.', 'The sheet pile design to chapter 8 governs.'));
const whyLarger = (ctx, beam = false) => (ctx.explain ? why(tx('Warum die grössere Tiefe?', 'Why the larger depth?'), [
  beam ? tx('Der Boden muss beides können: das Fussauflager halten und den hydraulischen Grundbruch verhindern. Die tiefere Einbindung erfüllt den anderen Nachweis mit.',
    'The soil must do both: hold the toe support and prevent heave. The deeper embedment also satisfies the other check.')
  : tx('Die Wand muss beides können: im Boden stehen bleiben (Kap. 8) und den hydraulischen Grundbruch verhindern. Die tiefere Einbindung erfüllt den anderen Nachweis mit.',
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
    // mit den Beiwerten des neuen Falls und eingesetzten Zahlen: Die Werte standen ohne Herkunft da (Rechenprüfung 26.12.2026)
    body += given(tx(`Nach dem Übernehmen (T = ${fixed(a.T, 2)} m, Fall ${a.case}) mit den Beiwerten der Tabelle Kap. 8 für Fall ${a.case}, sonst wie oben:`, `After adopting it (T = ${fixed(a.T, 2)} m, case ${a.case}) with the coefficients of the chapter-8 table for case ${a.case}, otherwise as above:`));
    const names = ['alpha', 'beta', ...(sheet.anchored ? ['delta'] : [])];
    body += eq(names.map((name) => `${GREEK[name]} = ${coefNum(name, a.table[name])}`).join(',\\qquad '));
    const [gG, Hf, g] = [factorText(sheet.gammaG), mv(ctx, sheet.Hfict), plainNum(sheet.gamma)];
    const [ca, cb, cd] = ['alpha', 'beta', 'delta'].map((name) => (names.includes(name) ? coefNum(name, a.table[name]) : ''));
    const [La, Ma, H] = [mv(ctx, a.L), mv(ctx, a.M), length(sheet.H, d)];
    const less = sheet.Hfict < sheet.H - 1e-9; // T_erf = L_erf − min(H, H′)
    const low = less ? Hf : H;
    body += eq(`L_{\\text{${erf}}} = \\gamma_G \\cdot \\alpha \\cdot H' = ${hold(`${gG} \\cdot ${ca} \\cdot ${Hf}`)} ${relation(Number(gG) * Number(ca) * Number(Hf), La)} ${La}${unit('m')}`);
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}} = T_{\\text{${erf}}} = L_{\\text{${erf}}} - ${less ? "H'" : 'H'}`, `${La} - ${low}`, a.Tgov, 'm', Number(La) - Number(low), { up: true })));
    body += sectionLength(ctx, sheet, a.Tgov, a.length) + governedBy('sheetPile'); // nur von Fall 1 nach 2: kein Grundbruchnachweis
    body += res(finalTex(ctx, "M_{\\max} = \\dfrac{\\gamma_G \\cdot \\beta \\cdot \\gamma \\cdot H'^3}{6}", `\\dfrac{${gG} \\cdot ${cb} \\cdot ${g} \\cdot ${Hf}^3}{6}`, a.M, 'kNm/m', (Number(gG) * Number(cb) * Number(g) * Number(Hf) ** 3) / 6));
    if (sheet.anchored && finite(a.A)) body += res(finalTex(ctx, "A = \\gamma_G \\cdot \\delta \\cdot \\gamma \\cdot H'^2", `${gG} \\cdot ${cd} \\cdot ${g} \\cdot ${Hf}^2`, a.A, 'kN/m', Number(gG) * Number(cd) * Number(g) * Number(Hf) ** 2));
    for (const steel of STEELS) {
      if (!a.W || !finite(a.W[steel])) continue;
      const s = plainNum(sheet.sigma[steel]);
      body += res(finalTex(ctx, `W_{\\text{${erf}},\\,\\text{${steel}}}`, `\\dfrac{${Ma} \\cdot 1000}{${s}}`, a.W[steel], 'cm^3/m', (Number(Ma) * 1000) / Number(s)));
    }
    body += given(tx('Ein Profil schlägt die App nach dem Übernehmen vor.', 'The app suggests a section after this depth is adopted.'));
  } else if (finite(sheet.caseAtTgov) && sheet.coef && sheet.coef.source !== 'table') {
    body += given(tx(`T_${gov} und L_${L('Profil', 'section')} stehen erst fest, wenn die Beiwerte für Fall ${sheet.caseAtTgov} eingegeben sind.`, `T_${gov} and L_${L('Profil', 'section')} follow once the coefficients for case ${sheet.caseAtTgov} have been entered.`));
  }
  addStep(ctx, title, body);
  if (a) sketchLast(ctx, 'embedment', skData(ctx, { ...sheet, Treq: a.Treq, Tgov: a.Tgov, length: a.length }, { which: 'governing' }));
}

// mehrfach verankert ohne Fussauflager: T_erf entfällt, nur der hydraulische Grundbruch kann eine Tiefe verlangen
const noFoot = (sheet) => Boolean(sheet.beam && sheet.beam.foot === 'none');

function governingStep(ctx, sheet) {
  const d = ctx.d;
  const erf = subReq();
  const gov = L('massg', 'gov');
  const hyd = sheet.hydraulic;
  const hydUsed = hyd && hyd.needed && hyd.valid && (finite(hyd.treq) || hyd.treqInfinite);
  const Ttext = sheet.method === 'beam' ? upText(sheet.Treq, ctx.d) : mv(ctx, sheet.Treq);
  const title = L('Massgebende Einbindetiefe und Profillänge', 'Governing embedment depth and section length');
  const stickUp = finite(sheet.u) && sheet.u > 0;
  const free = noFoot(sheet);
  // ohne Nachweis des hydraulischen Grundbruchs gibt es nur T_erf
  let body = note(free
    ? `${hydUsed ? tx('Ohne Auflager im Boden verlangt nur der hydraulische Grundbruch eine Einbindetiefe.', 'Without a support in the ground only hydraulic heave requires an embedment depth.')
      : tx('Ohne Auflager im Boden braucht die Wand keine Einbindetiefe, sie endet an der Sohle.', 'Without a support in the ground the wall needs no embedment, it ends at the base.')} ${stickUp
      ? tx('Die Profillänge ist der Kopfüberstand u plus die Wandhöhe H plus die Einbindetiefe.', 'The section length is the head projection u above ground plus the wall height H plus the embedment depth.')
      : tx('Die Profillänge ist die Wandhöhe H plus die Einbindetiefe.', 'The section length is the wall height H plus the embedment depth.')}`
    : !hydUsed
    ? stickUp
      ? tx('Die Profillänge ist der Kopfüberstand u plus die Wandhöhe H plus die Einbindetiefe.', 'The section length is the head projection u above ground plus the wall height H plus the embedment depth.')
      : tx('Die Profillänge ist die Wandhöhe H plus die Einbindetiefe.', 'The section length is the wall height H plus the embedment depth.')
    : stickUp
    ? tx('Beide Einbindetiefen müssen eingehalten sein: massgebend ist die grössere. Die Profillänge ist der Kopfüberstand u plus die Wandhöhe H plus diese Tiefe.',
      'Both embedment depths must be met: the larger one governs. The section length is the head projection u above ground plus the wall height H plus this depth.')
    : tx('Beide Einbindetiefen müssen eingehalten sein: massgebend ist die grössere. Die Profillänge ist die Wandhöhe H plus diese Tiefe.',
      'Both embedment depths must be met: the larger one governs. The section length is the wall height H plus this depth.'));
  if (sheet.Tgov === Infinity) {
    body += res(free ? `T_{\\text{${gov}}} = t_{\\text{hyd}} = ${underlined('\\infty')}` : `T_{\\text{${gov}}} = \\max(T_{\\text{${erf}}},\\ t_{\\text{hyd}}) = \\max(${Ttext},\\ \\infty) = ${underlined('\\infty')}`);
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
  // schon aufgerundet eingesetzt: nicht nochmals „… ⇒ … (aufgerundet)“
  const shownGov = (value) => (value === Number(fixedUp(sheet.Tgov, ctx.d)) ? value : sheet.Tgov);
  if (free) {
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}}${hydUsed ? ' = t_{\\text{hyd}}' : ''}`, '', sheet.Tgov, 'm', NaN, { up: true })));
  } else if (hydUsed) {
    const t = upText(hyd.treq, ctx.d);
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}} = \\max(T_{\\text{${erf}}},\\ t_{\\text{hyd}})`, `\\max(${Ttext},\\ ${t})`, shownGov(Math.max(Number(Ttext), Number(t))), 'm', Math.max(Number(Ttext), Number(t)), { up: true })));
  } else {
    body += sk('Tg', res(finalTex(ctx, `T_{\\text{${gov}}} = T_{\\text{${erf}}}`, '', shownGov(Number(Ttext)), 'm', NaN, { up: true })));
  }
  body += sectionLength(ctx, sheet, sheet.Tgov, sheet.length);
  body += governedBy(sheet.TgovBy, sheet.beam);
  if (finite(sheet.Tdelta)) {
    const ok = sheet.Tdelta >= -1e-6;
    let [tIn, tGov] = compareShown(sheet.T, sheet.Tgov, ok, d);
    // aufgerundet wie T_massg darüber (es stand „T_massg = 2.22 m“ und hier „≥ 2.21 m“), solange der Vergleich stimmt
    const up = fixedUp(sheet.Tgov, d);
    if (ok ? Number(up) <= Number(tIn) : Number(up) > Number(tIn)) tGov = up;
    body += sk('Tin', res(`T = ${tIn}${unit('m')} ${ok ? '\\ge' : '<'} ${hold(`T_{\\text{${gov}}} = ${tGov}${unit('m')}${checkMark(ok)}`)}`)
      + given(ok ? tx('Die eingegebene Einbindetiefe T reicht.', 'The entered embedment depth T is enough.') : tx('Die Wand muss tiefer einbinden als eingegeben.', 'The wall has to be embedded deeper than entered.')), ok);
  }
  const change = sheet.warnings.filter((w) => w.code === 'spCaseChangesAtTgov');
  if (change.length) body += given(htmlList(change, ctx.d));
  if (hydUsed && !free) body += whyLarger(ctx, sheet.method === 'beam');
  addStep(ctx, title, body);
  sketchLast(ctx, 'embedment', skData(ctx, free ? { ...sheet, Treq: null } : sheet, { which: 'governing' }));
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
    body += hydLength(ctx, sheet);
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
// beam: mehrfach verankert, dort gibt es weder H′ noch L_erf
export function sheetRoundingNote(d, beam = false) {
  const raw = d === 1
    ? L('Ergebnisse mit 1 Nachkommastelle wie in Kopf und Karte; weitergerechnet wird mit drei gültigen Ziffern (H′, L_erf, M_max, G′), damit sich die Rechnung nachvollziehen lässt.', 'Results with 1 decimal place as in the header and the card; the calculation continues with three significant digits (H′, L_req, M_max, G′) so that it can be followed.')
    : L('Ergebnisse ohne Nachkommastellen wie in Kopf und Karte; weitergerechnet wird mit drei gültigen Ziffern (H′, L_erf, M_max, G′), damit sich die Rechnung nachvollziehen lässt.', 'Results without decimal places as in the header and the card; the calculation continues with three significant digits (H′, L_req, M_max, G′) so that it can be followed.');
  const text = beam ? raw.replace(/\(H′, L_\w+, M_max, G′\)/, L('(Kräfte, Momente, Tiefen)', '(forces, moments, depths)')) : raw;
  return `<p class="gb-muted sol-rounding">${subscripts(escapeHtml(text))}</p>`;
}

// Mehrfach verankert: Durchlaufträger mit allen Bauzuständen (solution-anchored.js), danach dieselben Schritte wie nach Kap. 8
function beamSolution(ctx, sheet) {
  part(ctx, 'sheetBeam', noFoot(sheet) ? L('System und Last', 'System and load') : '');
  const wall = sheet.beam;
  if (!wall || !finite(wall.M)) {
    const list = sheet.errors.filter((e) => !e.code.startsWith('spHyd') && e.code !== 'spGovUndetermined');
    hintStep(ctx, L('Mehrfach verankerte Wand', 'Multi-anchored wall'), `${escapeHtml(L('Noch nicht berechenbar:', 'Not yet calculable:'))}<br>${htmlList(list.length ? list : sheet.errors, ctx.d)}`);
  } else {
    anchoredSteps(ctx, sheet);
    part(ctx, 'design');
    if (sheet.W && STEELS.some((steel) => finite(sheet.W[steel]))) {
      modulusStep(ctx, sheet);
      profileStep(ctx, sheet);
    }
  }
  part(ctx, 'heave');
  hydraulicSteps(ctx, sheet);
  if (!wall || !finite(wall.M)) return;
  part(ctx, 'length');
  footStep(ctx, sheet);
  if (finite(sheet.Tgov) || sheet.Tgov === Infinity) governingStep(ctx, sheet);
  else {
    const list = sheet.errors.filter((e) => ['spGovUndetermined', 'spAnchorNoSupport', 'spAnchorSoilShort'].includes(e.code));
    if (list.length) hintStep(ctx, L('Massgebende Einbindetiefe', 'Governing embedment depth'), htmlList(list, ctx.d));
  }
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
    if (ctx.d < 2) ctx.blocks.push(sheetRoundingNote(ctx.d, sheet.method === 'beam'));

    if (sheet.method === 'beam') {
      beamSolution(ctx, sheet);
      return finish(ctx);
    }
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

registerSolution('sheet', sheetSolution);
