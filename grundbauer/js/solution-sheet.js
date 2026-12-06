// Lösungsweg Spundwand nach Kap. 8 (unverankert oder einfach verankert), Profilvorschlag und hydraulischer
// Grundbruch – wie die Desktop-Ausgabe SpundwandAusgabe, aber Schritt für Schritt mit den Bausteinen aus
// shared/steps.js. Läuft ohne DOM (Node-Tests: tests-solution-sw.js).
//
// sheetSolution(model, ep, sheet, { mode, decimals, start }) → { html, steps }
//   sheet  Ergebnis von computeSheetPile (sheet-pile.js, Schema docs/web/schema-spundwand.md); ep wird nicht gebraucht
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() per CSS aus, Erklärt hängt why()-Boxen an
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern (der Aufrufer zählt danach weiter)
//
// Ablauf: Boden (Kap. 8) · Grundwasserfall · fiktive Höhe H′ · Beiwerte α, β (δ) aus der eigenen Unterlage · Länge
// und Einbindetiefe · Biegemoment · Ankerkraft · W_erf · Profilvorschlag · hydraulischer Grundbruch · erforderliche
// Tiefe (Hydraulik) · massgebende Einbindetiefe und Profillänge. Fehlt etwas (Beiwerte, gültiger Boden), entfallen
// die Schritte, die es brauchen; der Grundbruch läuft immer. Zahlen: Eingaben ohne Informationsverlust, Ergebnisse
// mit `decimals` Stellen; wird mit gerundeten Zahlen weitergerechnet, setzt relation() „=“ oder „≈“.
import { L } from './i18n.js';
import { STEELS } from './model.js';
import { message } from './messages.js';
import { situationText } from './messages-sheet.js';
import { verdictDigits } from './verdict.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { step, eq, res, note, given, why, underlined, unit, relation, checkMark, subReq, subLim } from '../shared/steps.js';
import { sketchOptions, sketchLast } from './solution-sketch.js';

const MODES = ['overview', 'exam', 'explain'];
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
// Text in der aktuellen Sprache, für HTML maskiert (note/given bekommen HTML). Formelzeichen im Fliesstext
// („h_FM“, „γ_w“, „M_E,m“) bekommen ihren Index tiefgestellt, wie in den Erddruck-Schritten (solution.js).
const subscripts = (html) => html.replace(/([A-Za-zΑ-Ωα-ω′]+)_([A-Za-z0-9α-ω]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>');
export const tx = (de, en) => subscripts(escapeHtml(L(de, en)));

// Eingabewert ohne überflüssige Nullen (γ = 19, φ = 32.5, α = 1.37)
export const plainNum = (value) => {
  const r = Math.round(value * 1e6) / 1e6;
  return String(Object.is(r, -0) ? 0 : r);
};
// Teilsicherheitsbeiwert: 1.0 statt 1, sonst wie eingegeben (1.35)
export const factorText = (value) => (Number.isInteger(value) ? value.toFixed(1) : plainNum(value));

// Kontext: Stufe, Dezimalstellen, Schrittzähler
export function solutionContext(opts = {}) {
  const decimals = Number.isInteger(opts.decimals) ? Math.min(4, Math.max(0, opts.decimals)) : 2;
  const mode = MODES.includes(opts.mode) ? opts.mode : 'overview';
  const start = Number.isInteger(opts.start) && opts.start > 0 ? opts.start : 1;
  // sketch: Skizzen im Lösungsweg (js/solution-sketch.js), null = keine
  return { d: decimals, mid: Math.max(2, decimals), mode, explain: mode === 'explain', start, n: start - 1, blocks: [], sketch: sketchOptions(opts.sketch) };
}

export function addStep(ctx, title, body, hint = '') {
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
const htmlList = (items, decimals = 2) => items.map((item) => escapeHtml(message(item, { decimals }))).join('<br>');

// Hinweis-Schritt statt einer Ausnahme (fehlendes oder unvollständiges Ergebnis)
function hintStep(ctx, title, html) {
  addStep(ctx, title, given(html));
}

// ---------- einzelne Schritte ----------

function soilStep(ctx, sheet) {
  const d = ctx.d;
  const toe = sheet.H + sheet.T;
  let body = note(tx(
    'Kap. 8 gilt für eine senkrechte Wand, waagrechtes Gelände und bis zum Wandfuss einen einheitlichen Boden ohne Kohäsion.',
    'Chapter 8 applies to a vertical wall, level ground and one uniform cohesionless soil down to the wall toe.',
  ));
  body += given(tx(
    `Wandhöhe H = ${length(sheet.H, d)} m, Einbindetiefe T = ${length(sheet.T, d)} m, Wandfuss H + T = ${length(toe, d)} m unter OK Gelände; ${sheet.anchored ? 'einfach verankert (Anker auf 0.2·H)' : 'unverankert'}.`,
    `Wall height H = ${length(sheet.H, d)} m, embedment depth T = ${length(sheet.T, d)} m, wall toe H + T = ${length(toe, d)} m below ground level; ${sheet.anchored ? 'single anchored (anchor at 0.2·H)' : 'cantilever (no anchor)'}.`,
  ));
  if (sheet.soil) {
    body += eq(`\\varphi = ${plainNum(sheet.phi)}^\\circ,\\qquad \\gamma = ${plainNum(sheet.gamma)}${unit('kN/m^3')},\\qquad c = 0`);
    body += note(tx(
      `Bis H + T = ${length(toe, d)} m haben alle Schichten dasselbe φ und dasselbe γ und keine Kohäsion: Kap. 8 ist anwendbar.`,
      `Down to H + T = ${length(toe, d)} m all layers have the same φ and γ and no cohesion: chapter 8 applies.`,
    ));
  } else {
    const soilErrors = sheet.errors.filter((e) => ['spCohesion', 'spLayered', 'spProfileGap', 'spAnglesNotZero', 'spValueInvalid'].includes(e.code));
    body += given(`${escapeHtml(L('Kap. 8 ist hier nicht anwendbar:', 'Chapter 8 does not apply here:'))}<br>${htmlList(soilErrors.length ? soilErrors : sheet.errors, ctx.d)}`);
  }
  if (ctx.explain) {
    body += why(tx('Warum ein einheitlicher Boden?', 'Why one uniform soil?'), [
      tx('Die Tabellen in Kap. 8 sind für einen Boden mit einem φ und einem γ aufgestellt. Für geschichteten oder bindigen Boden passt keine Tabellenzeile; dann wird der Erddruck schichtweise gerechnet.',
        'The tables in chapter 8 are set up for one soil with one φ and one γ. For layered or cohesive soil no table row fits; then the earth pressure is calculated layer by layer.'),
    ]);
  }
  addStep(ctx, L('Boden und Voraussetzungen (Kap. 8)', 'Soil and conditions (chapter 8)'), body);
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
  let body = note(tx(
    'Der Fall hängt davon ab, wo der Grundwasserspiegel (GWS) gegenüber Sohle und Wandfuss liegt. Er bestimmt, welche Spalte deiner Tabelle gilt.',
    'The case depends on where the groundwater level (GWL) lies relative to the excavation base and the wall toe. It decides which column of your table applies.',
  ));
  if (kase === 1 && gws === null) body += given(tx('Kein Grundwasser eingegeben.', 'No groundwater entered.'));
  else if (kase === 1) body += eq(`${L('GWS', 'GWL')} = ${gws} > H + T = ${toe}${unit('m')}`);
  else if (kase === 2) body += eq(`H = ${H} \\le ${L('GWS', 'GWL')} = ${gws} \\le H + T = ${toe}${unit('m')}`);
  else if (kase === 3) body += eq(`\\dfrac{H}{2} = ${half} \\le ${L('GWS', 'GWL')} = ${gws} < H = ${H}${unit('m')}`);
  else if (kase === 4) body += eq(`${L('GWS', 'GWL')} = ${gws} < \\dfrac{H}{2} = ${half}${unit('m')}`);
  body += res(`\\text{${L('Fall', 'case')}}\\ ${kase}`);
  if (CASE_TEXT[kase]) body += note(`${escapeHtml(L('Fall', 'Case'))} ${kase}: ${escapeHtml(CASE_TEXT[kase]())}.`);
  if (ctx.explain) {
    body += why(tx('Warum ein Grundwasserfall?', 'Why a groundwater case?'), [
      tx('Unter dem Grundwasser ist der Boden leichter (Auftrieb), dafür drückt das Wasser auf die Wand. Darum gibt es für jede Lage des Wasserspiegels eigene Beiwerte.',
        'Below the groundwater the soil is lighter (buoyancy), but the water pushes on the wall. That is why each position of the water level has its own coefficients.'),
      tx('Fall 1: kein Wasser bis zum Wandfuss · Fall 2: H ≤ GWS ≤ H + T · Fall 3: H/2 ≤ GWS < H · Fall 4: GWS < H/2.',
        'Case 1: no water down to the toe · case 2: H ≤ GWL ≤ H + T · case 3: H/2 ≤ GWL < H · case 4: GWL < H/2.'),
    ]);
  }
  addStep(ctx, L('Grundwasserfall', 'Groundwater case'), body);
}

function heightStep(ctx, sheet) {
  const d = ctx.d;
  const q = finite(sheet.q) ? sheet.q : 0;
  const Htext = length(sheet.H, d);
  const qText = plainNum(q);
  const gText = plainNum(sheet.gamma);
  const raw = Number(Htext) - 0.5 + Number(qText) / Number(gText);
  if (sheet.qStandard) {
    // Die Beiwerte aus Kap. 8 gelten für p = 10 kN/m²: keine Umrechnung
    const body = note(tx(
      `Die Beiwerte aus Kap. 8 gelten für eine Auflast p = 10 kN/m². Mit p = ${qText} kN/m² ist die fiktive Höhe gleich der Wandhöhe.`,
      `The coefficients from chapter 8 apply to a surcharge p = 10 kN/m². With p = ${qText} kN/m² the fictitious height equals the wall height.`,
    )) + res(resultTex(`H' = H`, '', sheet.Hfict, d, 'm'));
    addStep(ctx, L('Fiktive Höhe', 'Fictitious height'), body);
    sketchLast(ctx, 'sheetHeight', { sheet, model: ctx.model, decimals: d });
    return;
  }
  let body = note(tx(
    'Die Beiwerte aus Kap. 8 gelten für eine Auflast von 10 kN/m². Für eine andere Auflast rechnet die App mit der fiktiven Höhe H′: Die Auflast p zählt wie eine zusätzliche Bodenschicht der Höhe p/γ.',
    'The coefficients from chapter 8 apply to a surcharge of 10 kN/m². For a different surcharge the app works with the fictitious height H′: the surcharge p counts like an additional soil layer of height p/γ.',
  ));
  const formula = `H' = H - 0.5 + \\dfrac{p}{\\gamma}`;
  const numbers = `${Htext} - 0.5 + \\dfrac{${qText}}{${gText}}`;
  if (raw < 0) body += res(resultTex(`H' = \\max\\left(0,\\ H - 0.5 + \\dfrac{p}{\\gamma}\\right)`, `\\max\\left(0,\\ ${numbers}\\right)`, sheet.Hfict, d, 'm', Math.max(0, raw)));
  else body += res(resultTex(formula, numbers, sheet.Hfict, d, 'm', raw));
  if (ctx.explain) {
    body += why(tx('Warum p/γ?', 'Why p/γ?'), [
      tx(`Eine Auflast p = ${qText} kN/m² wiegt so viel wie eine Bodenschicht von p/γ Metern; darum zählt sie als zusätzliche Höhe. Der Abzug von 0.5 m gehört zur Formel aus Kap. 8.`,
        `A surcharge p = ${qText} kN/m² weighs as much as a soil layer p/γ metres thick; that is why it counts as additional height. Subtracting 0.5 m is part of the formula from chapter 8.`),
    ]);
  }
  addStep(ctx, L('Fiktive Höhe', 'Fictitious height'), body);
  sketchLast(ctx, 'sheetHeight', { sheet, model: ctx.model, decimals: d });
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
  let body = note(tx(
    'Die Beiwerte stehen in den Tabellen deiner Unterlage (Kap. 8). α gehört zur Länge, β zum Biegemoment, δ zur Ankerkraft.',
    'The coefficients are in the tables of your course notes (chapter 8). α belongs to the length, β to the bending moment, δ to the anchor force.',
  ));
  body += given(escapeHtml(L(`Aus deiner Unterlage (Kap. 8) für ${situation}, eingegeben:`, `From your course table (chapter 8) for ${situation}, entered:`)));
  const parts = [];
  for (const name of need) {
    const value = coef[name];
    if (!finite(value)) continue;
    if (name === 'delta' && coef.deltaPerMille && finite(coef.deltaInput)) {
      parts.push(`\\delta = \\dfrac{${plainNum(coef.deltaInput)}}{1000} = ${plainNum(value)}`);
    } else {
      parts.push(`${GREEK[name]} = ${plainNum(value)}`);
    }
  }
  if (parts.length) body += eq(parts.join(',\\qquad '));
  const missing = Array.isArray(coef.missing) ? coef.missing : [];
  if (missing.length) {
    body += given(escapeHtml(L(
      `Noch nicht eingegeben: ${nameList(missing)}. Lies ${missing.length > 1 ? 'sie' : 'den Wert'} in deiner Unterlage ab und trage ${missing.length > 1 ? 'sie' : 'ihn'} bei der Spundwand ein; bis dahin entfallen die Schritte, die ${missing.length > 1 ? 'sie brauchen' : 'ihn brauchen'}.`,
      `Not entered yet: ${nameList(missing)}. Read ${missing.length > 1 ? 'them' : 'the value'} from your course table and enter ${missing.length > 1 ? 'them' : 'it'} for the sheet pile wall; until then the steps that need ${missing.length > 1 ? 'them' : 'it'} are left out.`,
    )));
  }
  const invalid = sheet.errors.filter((e) => e.code === 'spCoefInvalid');
  if (invalid.length) body += given(htmlList(invalid, ctx.d));
  if (coef.stale && coef.forKey && sheet.situation && coef.forKey !== sheet.situation.key) {
    body += given(escapeHtml(L(
      `Achtung: Die Beiwerte wurden für ${situationText(coef.forKey)} eingegeben, gerechnet wird jetzt für ${situation}. Bitte in der Tabelle nachsehen.`,
      `Note: the coefficients were entered for ${situationText(coef.forKey)}, the calculation now is for ${situation}. Please check the table.`,
    )));
  }
  if (ctx.explain) {
    body += why(tx('Warum stehen die Beiwerte nicht in der App?', 'Why are the coefficients not in the app?'), [
      tx('Die Tabellen gehören zu deiner Unterlage. Du liest die Werte für die Verankerung, den Grundwasserfall und φ dort ab; die App rechnet mit dem, was du eingibst.',
        'The tables belong to your course notes. You read the values for the anchorage, the groundwater case and φ there; the app calculates with what you enter.'),
    ]);
  }
  addStep(ctx, L('Beiwerte aus deiner Unterlage', 'Coefficients from your course table'), body);
}

function lengthStep(ctx, sheet) {
  const d = ctx.d;
  const gG = factorText(sheet.gammaG);
  const a = plainNum(sheet.coef.alpha);
  const Hf = fixed(sheet.Hfict, d);
  const Ltext = fixed(sheet.L, d);
  const Htext = length(sheet.H, d);
  const erf = subReq();
  let body = note(tx(
    'Mit α folgt die nötige Länge der Wand ab OK Gelände bis zum Wandfuss. Ohne die freie Höhe H bleibt die Einbindetiefe unter der Sohle.',
    'With α follows the required wall length from ground level down to the toe. Without the free height H the embedment depth below the excavation base remains.',
  ));
  body += res(resultTex(`L = \\gamma_G \\cdot \\alpha \\cdot H'`, `${gG} \\cdot ${a} \\cdot ${Hf}`, sheet.L, d, 'm', Number(gG) * Number(a) * Number(Hf)));
  const tCalc = Number(Ltext) - Number(Htext);
  if (tCalc >= 0) body += res(resultTex(`T_{\\text{${erf}}} = L - H`, `${Ltext} - ${Htext}`, sheet.Treq, d, 'm', tCalc));
  else body += res(resultTex(`T_{\\text{${erf}}} = \\max(0,\\ L - H)`, `\\max(0,\\ ${Ltext} - ${Htext})`, sheet.Treq, d, 'm', Math.max(0, tCalc)));
  const T = length(sheet.T, d);
  if (finite(sheet.reserve)) {
    body += note(sheet.reserve >= -1e-9
      ? tx(`Eingegeben ist T = ${T} m; das reicht für die Spundwandbemessung (Reserve ${fixed(sheet.reserve, d)} m). Der hydraulische Grundbruch folgt weiter unten.`,
        `The entered depth is T = ${T} m; this is enough for the sheet pile design (reserve ${fixed(sheet.reserve, d)} m). Hydraulic heave follows further below.`)
      : tx(`Eingegeben ist T = ${T} m; für die Spundwandbemessung fehlen ${fixed(-sheet.reserve, d)} m.`,
        `The entered depth is T = ${T} m; the sheet pile design needs ${fixed(-sheet.reserve, d)} m more.`));
  }
  if (ctx.explain) {
    body += why(tx('Warum zuerst L und dann T?', 'Why first L and then T?'), [
      tx('Die Tabelle liefert die ganze nötige Länge ab Gelände. Die Einbindetiefe ist nur der Teil unter der Sohle: T = L − H.',
        'The table gives the whole required length from ground level. The embedment depth is only the part below the excavation base: T = L − H.'),
    ]);
  }
  addStep(ctx, L('Länge und Einbindetiefe', 'Length and embedment depth'), body);
  sketchLast(ctx, 'embedment', { sheet, model: ctx.model, decimals: d, which: 'length' });
}

function momentStep(ctx, sheet) {
  const d = ctx.d;
  const gG = factorText(sheet.gammaG);
  const b = plainNum(sheet.coef.beta);
  const g = plainNum(sheet.gamma);
  const Hf = fixed(sheet.Hfict, d);
  let body = note(tx(
    'Mit β folgt das grösste Biegemoment je Meter Wand. Es bestimmt das Profil, nicht die Einbindetiefe.',
    'With β follows the maximum bending moment per metre of wall. It decides the section, not the embedment depth.',
  ));
  const calc = (Number(gG) * Number(b) * Number(g) * Number(Hf) ** 3) / 6;
  body += res(resultTex('M_{\\max} = \\dfrac{\\gamma_G \\cdot \\beta \\cdot \\gamma \\cdot H\'^3}{6}', `\\dfrac{${gG} \\cdot ${b} \\cdot ${g} \\cdot ${Hf}^3}{6}`, sheet.M, d, 'kNm/m', calc));
  if (ctx.explain) {
    body += why(tx('Wozu das Moment?', 'What is the moment for?'), [
      tx('Die Wand biegt sich unter dem Erddruck. Das grösste Moment sagt, wie viel Widerstandsmoment das Profil mindestens haben muss.',
        'The wall bends under the earth pressure. The largest moment tells how much section modulus the profile needs at least.'),
    ]);
  }
  addStep(ctx, L('Grösstes Biegemoment', 'Maximum bending moment'), body);
}

function anchorStep(ctx, sheet) {
  const d = ctx.d;
  const gG = factorText(sheet.gammaG);
  const dl = plainNum(sheet.coef.delta);
  const g = plainNum(sheet.gamma);
  const Hf = fixed(sheet.Hfict, d);
  let body = note(tx(
    'Bei der einfach verankerten Wand nimmt der Anker einen Teil des Erddrucks auf. Mit δ folgt die Ankerkraft je Meter Wand.',
    'For the single-anchored wall the anchor takes part of the earth pressure. With δ follows the anchor force per metre of wall.',
  ));
  if (finite(sheet.anchorDepth)) {
    body += given(tx(`Ankerlage 0.2 · H = 0.2 · ${length(sheet.H, d)} = ${fixed(sheet.anchorDepth, ctx.mid)} m unter OK Gelände.`,
      `Anchor level 0.2 · H = 0.2 · ${length(sheet.H, d)} = ${fixed(sheet.anchorDepth, ctx.mid)} m below ground level.`));
  }
  const calc = Number(gG) * Number(dl) * Number(g) * Number(Hf) ** 2;
  body += res(resultTex('A = \\gamma_G \\cdot \\delta \\cdot \\gamma \\cdot H\'^2', `${gG} \\cdot ${dl} \\cdot ${g} \\cdot ${Hf}^2`, sheet.A, d, 'kN/m', calc));
  if (ctx.explain) {
    body += why(tx('Wozu die Ankerkraft?', 'What is the anchor force for?'), [
      tx('Mit A werden Anker und Gurtung bemessen. Die Anker sitzen in dieser Rechnung auf 0.2 · H unter OK Gelände.',
        'A is used to design the anchors and the waling. In this calculation the anchors sit at 0.2 · H below ground level.'),
    ]);
  }
  addStep(ctx, L('Ankerkraft', 'Anchor force'), body);
  sketchLast(ctx, 'anchor', { sheet, model: ctx.model, decimals: d });
}

function modulusStep(ctx, sheet) {
  const d = ctx.d;
  const M = fixed(sheet.M, d);
  const erf = subReq();
  const zul = subLim();
  let body = note(tx(
    'Aus dem Moment und der zulässigen Spannung des Stahls folgt das nötige Widerstandsmoment je Meter Wand (M in kNm/m, σ in N/mm², W in cm³/m).',
    'From the moment and the allowable stress of the steel follows the required section modulus per metre of wall (M in kNm/m, σ in N/mm², W in cm³/m).',
  ));
  body += eq(`W_{\\text{${erf}}} = \\dfrac{M_{\\max} \\cdot 1000}{\\sigma_{\\text{${zul}}}}`);
  for (const steel of STEELS) {
    const W = sheet.W[steel];
    const sigma = sheet.sigma && sheet.sigma[steel];
    if (!finite(W) || !finite(sigma)) continue;
    const s = plainNum(sigma);
    body += res(resultTex(`W_{\\text{${erf}},\\,${steel}}`, `\\dfrac{${M} \\cdot 1000}{${s}}`, W, d, 'cm^3/m', (Number(M) * 1000) / Number(s)));
  }
  const bad = sheet.errors.filter((e) => e.code === 'spSigmaInvalid');
  if (bad.length) body += given(htmlList(bad, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum je Stahlsorte?', 'Why per steel grade?'), [
      tx('Ein festerer Stahl darf höher beansprucht werden (grösseres σ_zul); darum genügt ihm ein kleineres Widerstandsmoment.',
        'A stronger steel may be stressed more (larger σ_lim); that is why a smaller section modulus is enough for it.'),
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

const texText = (text) => String(text).replace(/[\\{}$&#^_%~]/g, '');

function profileStep(ctx, sheet) {
  const d = ctx.d;
  const erf = subReq();
  const best = bestProfiles(sheet.profiles);
  let body = note(tx(
    'Gesucht ist je Stahlsorte das Profil mit dem kleinsten Widerstandsmoment, das noch reicht: W ≥ W_erf (W je Meter Wand aus den Herstellerkatalogen).',
    'For each steel grade the section with the smallest section modulus that is still enough is chosen: W ≥ W_req (W per metre of wall from the manufacturers’ catalogues).',
  ));
  for (const steel of STEELS) {
    const Wreq = sheet.W[steel];
    if (!finite(Wreq)) continue;
    const p = best[steel];
    if (p) {
      body += res(`\\text{${steel}: ${texText(p.name)}}\\quad W = ${plainNum(p.W)}${unit('cm^3/m')} \\ge W_{\\text{${erf}}} = ${fixed(Wreq, d)}${unit('cm^3/m')}${checkMark(true)}`);
    } else {
      body += res(`\\text{${steel}:}\\ W_{\\text{${erf}}} = ${fixed(Wreq, d)}${unit('cm^3/m')}\\quad \\text{${L('kein Profil reicht', 'no section is enough')}}${checkMark(false)}`);
    }
  }
  const named = STEELS.map((steel) => best[steel]).filter(Boolean);
  if (named.length) {
    body += note(escapeHtml(L(
      `Profilreihe: ${[...new Set(named.map((p) => `${p.name} – ${p.series}`))].join(', ')}.`,
      `Series: ${[...new Set(named.map((p) => `${p.name} – ${p.series}`))].join(', ')}.`,
    )));
  }
  // Übersicht aller Reihen (Auswahlhilfe, kein weiterer Nachweis)
  const series = [...new Set(sheet.profiles.map((p) => p.series))];
  if (series.length) {
    const cell = (name, steel) => {
      const p = sheet.profiles.find((item) => item.series === name && item.steel === steel);
      if (!p || !p.name) return '–';
      const text = `${escapeHtml(p.name)} (${escapeHtml(plainNum(p.W))})`;
      return best[steel] === p ? `<strong>${text}</strong>` : text;
    };
    const head = `<tr><th>${escapeHtml(L('Profilreihe', 'Series'))}</th>${STEELS.map((steel) => `<th class="num">${steel}</th>`).join('')}</tr>`;
    const rows = series.map((name) => `<tr><td>${escapeHtml(name)}</td>${STEELS.map((steel) => `<td class="num">${cell(name, steel)}</td>`).join('')}</tr>`).join('');
    body += `<details class="sol-details"><summary>${escapeHtml(L('Kleinstes passendes Profil je Reihe (W in cm³/m)', 'Smallest suitable section per series (W in cm³/m)'))}</summary><table class="sol-table"><thead>${head}</thead><tbody>${rows}</tbody></table></details>`;
  }
  if (ctx.explain) {
    body += why(tx('Wie wird gewählt?', 'How is the section chosen?'), [
      tx('Jede Profilreihe wird nach dem kleinsten Profil durchsucht, dessen W reicht. In der Praxis entscheiden auch Gewicht, Rammbarkeit und Verfügbarkeit mit.',
        'Each series is searched for the smallest section whose W is enough. In practice weight, drivability and availability also matter.'),
    ]);
  }
  addStep(ctx, L('Profilvorschlag', 'Suggested section'), body);
}

const FMIN_TEXT = {
  fine: () => L('feinkörniger (siltiger) Boden', 'fine-grained (silty) soil'),
  coarse: () => L('grobkörniger (kiesiger) Boden', 'coarse-grained (gravelly) soil'),
  custom: () => L('eigener Wert', 'custom value'),
};

function hydraulicSteps(ctx, sheet) {
  const d = ctx.d;
  const hyd = sheet.hydraulic;
  const title = L('Hydraulischer Grundbruch', 'Hydraulic heave');
  if (!hyd) return;
  if (!hyd.needed && hyd.valid !== false) {
    let body = note(tx(
      'Der hydraulische Grundbruch droht nur, wenn das Grundwasser über der Sohle steht und unter der Wand nach oben strömt.',
      'Hydraulic heave can only occur when the groundwater stands above the excavation base and flows upward below the wall.',
    ));
    if (hyd.reason === 'belowSole') {
      body += eq(`${L('GWS', 'GWL')} = ${length(hyd.gws, d)} \\ge H = ${length(hyd.H, d)}${unit('m')}`);
      body += res(`h_w = 0${unit('m')}`);
      body += given(tx('Der Grundwasserspiegel liegt auf oder unter der Sohle: Der Nachweis entfällt.', 'The groundwater level is at or below the excavation base: the check is not needed.'));
    } else {
      body += given(tx('Kein Grundwasser: Der Nachweis entfällt.', 'No groundwater: the check is not needed.'));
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
  let body = note(tx(
    'Steht das Grundwasser über der Sohle, strömt es unter der Wand durch und drückt den Boden vor der Wand nach oben. Das Gewicht des Bodens unter Auftrieb in der Einbindung muss dagegenhalten.',
    'If the groundwater stands above the excavation base, it flows below the wall and pushes the soil in front of the wall upward. The buoyant weight of the soil in the embedded part has to resist.',
  ));
  body += given(tx(
    `${(FMIN_TEXT[hyd.soil] || FMIN_TEXT.fine)()}: F_min = ${Fmin}; γ_w = ${gw} kN/m³, γ′ = γ − γ_w.`,
    `${(FMIN_TEXT[hyd.soil] || FMIN_TEXT.fine)()}: F_min = ${Fmin}; γ_w = ${gw} kN/m³, γ′ = γ − γ_w.`,
  ));
  body += res(resultTex(`h_w = H - ${L('GWS', 'GWL')}`, `${length(hyd.H, d)} - ${length(hyd.gws, d)}`, hyd.hw, ctx.mid, 'm', Number(length(hyd.H, d)) - Number(length(hyd.gws, d))));
  const layers = hyd.layers || [];
  if (!layers.length) {
    body += res(`G' = 0${unit('kN/m^2')}`);
    body += note(tx('Die Wand bindet nicht ein (T = 0): Es gibt kein Bodengewicht, das dagegenhält.', 'The wall is not embedded (T = 0): there is no soil weight that resists.'));
  } else if (layers.length === 1) {
    const l = layers[0];
    const h = fixed(l.h, ctx.mid);
    const calc = (Number(plainNum(l.gamma)) - Number(gw)) * Number(h);
    body += res(resultTex(`G' = (\\gamma - \\gamma_w) \\cdot T`, `(${plainNum(l.gamma)} - ${gw}) \\cdot ${h}`, hyd.Gp, d, 'kN/m^2', calc));
  } else {
    let calc = 0;
    const terms = layers.map((l) => {
      const h = fixed(l.h, ctx.mid);
      calc += (Number(plainNum(l.gamma)) - Number(gw)) * Number(h);
      return `(${plainNum(l.gamma)} - ${gw}) \\cdot ${h}`;
    });
    body += res(resultTex(`G' = \\sum (\\gamma_i - \\gamma_w) \\cdot \\Delta z_i`, terms.join(' + '), hyd.Gp, d, 'kN/m^2', calc));
  }
  const Gp = fixed(hyd.Gp, d);
  const Fshown = fixed(hyd.F, verdictDigits(hyd.F, hyd.Fmin, hyd.ok, ctx.mid, 'ge', 'exact'));
  const Fcalc = Number(Gp) / (Number(gw) * Number(hw));
  body += res(`F = \\dfrac{G'}{\\gamma_w \\cdot h_w} = \\dfrac{${Gp}}{${gw} \\cdot ${hw}} ${relation(Fcalc, Fshown)} ${underlined(Fshown)} ${hyd.ok ? '\\ge' : '<'} F_{\\min} = ${Fmin}${checkMark(hyd.ok)}`);
  body += note(hyd.ok
    ? tx('Das Bodengewicht in der vorhandenen Einbindung reicht.', 'The soil weight in the existing embedment is enough.')
    : tx('Das Bodengewicht in der vorhandenen Einbindung reicht nicht; die Wand muss tiefer einbinden.', 'The soil weight in the existing embedment is not enough; the wall has to be embedded deeper.'));
  if (ctx.explain) {
    body += why(tx('Was ist hydraulischer Grundbruch?', 'What is hydraulic heave?'), [
      tx('Das Wasser fliesst vom höheren Spiegel hinter der Wand unter dem Wandfuss durch zur Baugrube. Dabei drückt es den Boden vor der Wand nach oben. Hält das Gewicht unter Auftrieb G′ nicht genug dagegen, bricht die Sohle auf.',
        'The water flows from the higher level behind the wall below the toe into the excavation. On its way it pushes the soil in front of the wall upward. If the buoyant weight G′ does not resist enough, the base breaks up.'),
    ]);
  }
  addStep(ctx, title, body);
  sketchLast(ctx, 'heave', { sheet, model: ctx.model, decimals: d });

  // erforderliche Tiefe
  const erf = subReq();
  const min = '\\min';
  let body2 = note(tx(
    'Gesucht ist die Tiefe unter der Sohle, bei der das Gewicht unter Auftrieb gerade F_min-mal so gross ist wie der Wasserdruck γ_w · h_w.',
    'We look for the depth below the base at which the buoyant weight is just F_min times the water pressure γ_w · h_w.',
  ));
  body2 += res(resultTex(`G'_{\\text{${erf}}} = F_{${min}} \\cdot \\gamma_w \\cdot h_w`, `${Fmin} \\cdot ${gw} \\cdot ${hw}`, hyd.Greq, d, 'kN/m^2', Number(Fmin) * Number(gw) * Number(hw)));
  const Greq = fixed(hyd.Greq, d);
  if (hyd.treqInfinite) {
    body2 += res(`t_{\\text{${erf}}} \\to \\infty`);
    body2 += given(tx('Unter der Sohle ist der Boden unter Auftrieb nicht schwerer als Wasser (γ′ ≤ 0): Keine Tiefe reicht.', 'Below the base the buoyant soil is not heavier than water (γ′ ≤ 0): no depth is enough.'));
  } else {
    const steps = hyd.steps || [];
    const last = steps[steps.length - 1];
    if (steps.length === 1 && last && last.gammaEff > 0 && Math.abs(last.top - hyd.H) < 1e-9) {
      const ge = plainNum(last.gammaEff);
      body2 += res(resultTex(`t_{\\text{${erf}}} = \\dfrac{G'_{\\text{${erf}}}}{\\gamma'}`, `\\dfrac{${Greq}}{${ge}}`, hyd.treq, d, 'm', Number(Greq) / Number(ge)));
    } else if (last) {
      const full = fixed(last.top - hyd.H, ctx.mid);
      const before = fixed(last.Gsum - last.G, d);
      const ge = plainNum(last.gammaEff);
      const calc = Number(full) + (Number(Greq) - Number(before)) / Number(ge);
      body2 += eq(`t_{\\text{${erf}}} = \\sum \\Delta z_{\\text{${L('voll', 'full')}}} + \\dfrac{G'_{\\text{${erf}}} - \\sum G'_{\\text{${L('voll', 'full')}}}}{\\gamma'_n}`);
      body2 += res(resultTex(`t_{\\text{${erf}}}`, `${full} + \\dfrac{${Greq} - ${before}}{${ge}}`, hyd.treq, d, 'm', calc));
      body2 += note(tx(
        `Die Schichten bis ${fixed(last.top - hyd.H, ctx.mid)} m unter der Sohle reichen noch nicht (Σ G′ = ${before} kN/m²); der Rest kommt aus der Schicht darunter${last.continued ? ', die nach unten weiter gilt' : ''}.`,
        `The layers down to ${fixed(last.top - hyd.H, ctx.mid)} m below the base are not enough yet (Σ G′ = ${before} kN/m²); the rest comes from the layer below${last.continued ? ', which continues downward' : ''}.`,
      ));
    }
  }
  if (ctx.explain) {
    body2 += why(tx('Warum schichtweise?', 'Why layer by layer?'), [
      tx('Jede Schicht trägt mit ihrem Gewicht unter Auftrieb γ′ · Δz bei. Man zählt von der Sohle nach unten zusammen, bis G′_erf erreicht ist.',
        'Each layer contributes its buoyant weight γ′ · Δz. One adds up from the base downward until G′_req is reached.'),
    ]);
  }
  addStep(ctx, L('Erforderliche Einbindetiefe (Grundbruch)', 'Required embedment depth (heave)'), body2);
}

function governingStep(ctx, sheet) {
  const d = ctx.d;
  const erf = subReq();
  const gov = L('massg', 'gov');
  const hyd = sheet.hydraulic;
  const hydUsed = hyd && hyd.needed && hyd.valid && (finite(hyd.treq) || hyd.treqInfinite);
  const Ttext = fixed(sheet.Treq, d);
  let body = note(tx(
    'Beide Einbindetiefen müssen eingehalten sein: massgebend ist die grössere. Die Profillänge ist der Kopfüberstand u plus die freie Höhe H plus diese Tiefe.',
    'Both embedment depths must be met: the larger one governs. The section length is the head projection u plus the free height H plus this depth.',
  ));
  if (sheet.Tgov === Infinity) {
    body += res(`T_{\\text{${gov}}} = \\max(T_{\\text{${erf}}},\\ t_{\\text{${erf}}}) = \\max(${Ttext},\\ \\infty) = ${underlined('\\infty')}`);
    body += res(`L_{\\text{${L('Profil', 'section')}}} = ${underlined('\\infty')}`);
    addStep(ctx, L('Massgebende Einbindetiefe und Profillänge', 'Governing embedment depth and section length'), body);
    return;
  }
  if (hydUsed) {
    const t = fixed(hyd.treq, d);
    body += res(resultTex(`T_{\\text{${gov}}} = \\max(T_{\\text{${erf}}},\\ t_{\\text{${erf}}})`, `\\max(${Ttext},\\ ${t})`, sheet.Tgov, d, 'm', Math.max(Number(Ttext), Number(t))));
  } else {
    body += res(resultTex(`T_{\\text{${gov}}} = T_{\\text{${erf}}}`, '', sheet.Tgov, d, 'm', NaN));
  }
  const Tg = fixed(sheet.Tgov, d);
  const H = length(sheet.H, d);
  const u = finite(sheet.u) ? sheet.u : 0;
  const sec = L('Profil', 'section');
  if (u > 0) {
    const ut = length(u, d);
    body += res(resultTex(`L_{\\text{${sec}}} = u + H + T_{\\text{${gov}}}`, `${ut} + ${H} + ${Tg}`, sheet.length, d, 'm', Number(ut) + Number(H) + Number(Tg)));
  } else {
    body += res(resultTex(`L_{\\text{${sec}}} = H + T_{\\text{${gov}}}`, `${H} + ${Tg}`, sheet.length, d, 'm', Number(H) + Number(Tg)));
  }
  body += note(sheet.TgovBy === 'hydraulic'
    ? tx('Massgebend ist der hydraulische Grundbruch.', 'Hydraulic heave governs.')
    : tx('Massgebend ist die Spundwandbemessung nach Kap. 8.', 'The sheet pile design to chapter 8 governs.'));
  const T = length(sheet.T, d);
  if (finite(sheet.Tdelta)) {
    body += given(sheet.Tdelta >= -1e-6
      ? tx(`Eingegeben ist T = ${T} m ≥ ${Tg} m: Die Einbindetiefe reicht.`, `Entered T = ${T} m ≥ ${Tg} m: the embedment depth is enough.`)
      : tx(`Eingegeben ist T = ${T} m < ${Tg} m: Die Wand muss tiefer einbinden.`, `Entered T = ${T} m < ${Tg} m: the wall has to be embedded deeper.`));
  }
  const change = sheet.warnings.filter((w) => w.code === 'spCaseChangesAtTgov');
  if (change.length) body += given(htmlList(change, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum die grössere Tiefe?', 'Why the larger depth?'), [
      tx('Die Wand muss beides können: im Boden stehen bleiben (Kap. 8) und den Grundbruch verhindern. Die tiefere Einbindung erfüllt den anderen Nachweis mit.',
        'The wall must do both: stay in place in the soil (chapter 8) and prevent heave. The deeper embedment also satisfies the other check.'),
    ]);
  }
  addStep(ctx, L('Massgebende Einbindetiefe und Profillänge', 'Governing embedment depth and section length'), body);
  sketchLast(ctx, 'embedment', { sheet, model: ctx.model, decimals: d, which: 'governing' });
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

    soilStep(ctx, sheet);
    if (sheet.case >= 1 && sheet.case <= 4) caseStep(ctx, sheet);
    const kap8 = sheet.soil && finite(sheet.Hfict);
    if (kap8) {
      heightStep(ctx, sheet);
      coefficientStep(ctx, sheet);
      if (finite(sheet.L) && finite(sheet.Treq)) lengthStep(ctx, sheet);
      if (finite(sheet.M)) momentStep(ctx, sheet);
      if (sheet.anchored && finite(sheet.A)) anchorStep(ctx, sheet);
      if (sheet.W && STEELS.some((steel) => finite(sheet.W[steel]))) {
        modulusStep(ctx, sheet);
        profileStep(ctx, sheet);
      }
    }
    hydraulicSteps(ctx, sheet);
    if (finite(sheet.Tgov) || sheet.Tgov === Infinity) {
      governingStep(ctx, sheet);
    } else {
      const open = sheet.errors.filter((e) => ['spGovUndetermined', 'spTargetInvalid'].includes(e.code));
      if (open.length) hintStep(ctx, L('Massgebende Einbindetiefe', 'Governing embedment depth'), htmlList(open, ctx.d));
    }
    return finish(ctx);
  } catch (error) {
    // Nie den ganzen Lösungsweg verlieren: was schon steht, bleibt; dazu ein Hinweis
    hintStep(ctx, title, escapeHtml(L('Dieser Teil des Lösungswegs liess sich nicht erstellen.', 'This part of the worked solution could not be created.')));
    return finish(ctx);
  }
}
