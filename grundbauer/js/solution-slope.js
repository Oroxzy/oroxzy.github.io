// Lösungsweg Böschung (Standsicherheit), Schema docs/web/schema-boeschung.md, Abschnitt „Lösungsweg“. Drei Verfahren
// in einer Rechnung, massgebend ist der Gleitkreis nach Bishop – oder F∞ einer Schicht ohne Kohäsion, wenn er kleiner
// ist (sl.governs = 'infinite', Entscheid vom 21.12.2026):
//   slopeGeo     Böschung und Auflast (H, β, n, L, q mit a und b, F_erf) · Boden und Wasser (Schichten, GWS/Hangwasser)
//   slopeInf     unendlich lange Böschung (Überschlag): F trocken, mit Strömung parallel zum Hang, Fall m
//   slopeWedge   Starrkörper mit ebener Gleitfuge durch den Fuss: Lasten und Kräfte · Widerstand und Sicherheit
//   slopeCircle  Gleitkreis nach Bishop: massgebender Kreis · Lamellen (Formel, Tabelle, Beispiel) · Iteration und F
//                · eigener Gleitkreis (nur mit sl.ownCircle: Eingabe, Ein- und Austritt, b_min gilt nicht, Tabelle,
//                Iteration, F_eigen und Vergleich mit F_min; ohne eigenen Kreis fehlt der Schritt ganz)
//   slopeFree    freie Gleitfläche nach Spencer (nur mit dem Umschalter, sl.free vorhanden): ungünstigste Fläche
//                (Suche grob mit Janbu, fein mit Spencer; Regeln mit b_min, t_min, Grenzwinkeln nach Rankine und 85°;
//                Ein- und Austritt, Breite, Dicke t, Knoten) · Lamellen nach Spencer (Q_i mit m_θ, Tabelle bei der
//                Lösung F, θ, Beispiel) · Kräfte- und Momentengleichgewicht (Iteration θ | F_f | F_m nur Prüfung/
//                Erklärt, θ und F_Spencer, Kontrolle ΣQ und ΣM, Zwischenkräfte Z, E, X, Vergleich mit dem Kreis,
//                Hinweis slFreeCohesive); sl.free = null: ein Hinweisschritt (slFreeNone)
//   slopeProof   Nachweis F_min ≥ F_erf (Urteil beim kleinsten F aus gesuchtem Kreis, mit Spencer der Fläche und F∞ der
//                Schichten ohne Kohäsion; „knapp erfüllt“ bei massgebender freier Fläche unter 1.02 · F_erf; Hinweis zu
//                Taylor-Aufgaben, wenn eine Schicht Reibung und Kohäsion hat)
// Bausteine aus shared/steps.js, Hilfen aus solution-base.js, Abschnittstitel aus solution-parts.js. Läuft ohne DOM
// (Node-Tests: tests-solution-slope.js).
//
// slopeSolution(model, sl, { mode, decimals, start, lang, sketch }) → { html, steps }
//   sl     Ergebnis von computeSlope (slope.js); alle Zahlen kommen von dort, hier wird nur gezeigt und mit den
//          gezeigten Zahlen nachgerechnet (relation() setzt „=“ oder „≈“)
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() und .sol-details per CSS aus, Erklärt hängt
//          why()-Boxen an; die Lamellentabelle steht in der Übersicht zugeklappt (<details>), sonst offen
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern
//   lang   Sprache des Aufrufs: Die Texte entstehen mit L() in der geltenden Sprache (wie solution-sheet.js und
//          solution-wall.js); app.js übergibt lang() und setzt die Sprache selbst
//   sketch Stil der Skizzen (wird angenommen; Skizzen im Lösungsweg hat die Böschung noch keine)
//
// Zahlen: Eingaben ohne Informationsverlust (γ, φ, c, β, q wie eingegeben; H, a, b mit length), Längen und
// Koordinaten mit max(2, decimals) Stellen, Kräfte und Summen mit decimals (bei 0/1 Stellen drei gültige Ziffern),
// Sicherheiten mit max(2, decimals), im Nachweis so viele, dass Zahl und Urteil zusammenpassen (verdict.js).
// Winkel aus der Suche (θ) mit 2, Lamellenwinkel α mit 1 Stelle, m_α mit max(3, decimals).
// Koordinaten wie im Rechenkern: x ab der Böschungskante nach rechts, y ab dem Fuss nach oben; Fuss (−L | 0).
//
// Bermen (geo.parts, geo.berms): Teile von unten nach oben nummeriert (Teil i mit h_i, n_i, L_i), Bermen wie in der
// Eingabe (Berme k mit z_k, b_k; Neigung darüber β_k, leer = wie β). Ohne Bermen bleibt jeder Schritt wie bisher.
// Unendliche Böschung je Schicht und Teil mit dessen Neigung und Wasser (row.parts), Starrkörper mit Austritt auf Krone oder Berme
// (l = y_e / sin θ), Keilgewicht in Streifen zwischen Schichtgrenzen und Bermen, b_min aus dem niedrigsten Teil.
//
// Bemessungswerte nach SIA 267 (sl.design, model.slope.method = 'sia267'): Der Rechenkern rechnet schon mit φ_d, c_d
// und q_d (geo.layers, Lamellen, Abschnitte der Fuge); die eingegebenen Werte stehen als phiK, cK, qK daneben. Nach
// „Boden und Wasser“ (mit den eingegebenen Werten) folgt der Schritt „Bemessungswerte nach SIA 267“; danach heissen die
// Zeichen φ_d, c_d, q_d, die Sicherheiten tragen den Index d (F_∞,d, F_Keil,d, F_Kreis,d), der Nachweis lautet
// F_d ≥ 1.00. Bemessungswerte mit max(2, decimals) Stellen (genau darstellbare wie 13 oder 19.5 ohne Endnullen). Ohne
// sl.design bleibt jedes Zeichen wie bisher.
import { L } from './i18n.js';
import { message } from './messages.js';
import { verdictTexts, slopePartNames, NOT_CHECKED } from './verdict.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { tex, note, given, why, underlined, unit, relation, checkMark } from '../shared/steps.js';
import { eq, res, tx, hold, plainNum, factorText, solutionContext, addStep, closeLast, finish, stepText, midText, sigDecimals, subscripts } from './solution-base.js';
import { withTerms, termsFor } from './terms.js';
import { SPENCER, SLICES } from './slope.js';

// Abschnitte des Lösungswegs (Schlüssel in solution-parts.js)
export const SLOPE_PARTS = ['slopeGeo', 'slopeInf', 'slopeWedge', 'slopeCircle', 'slopeProof'];

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const EPS = 1e-9;
const RAD = Math.PI / 180;
const tanD = (value) => Math.tan(Number(value) * RAD);
const sinD = (value) => Math.sin(Number(value) * RAD);
const cosD = (value) => Math.cos(Number(value) * RAD);
// Zahl in HTML (Tabellen, Fliesstext): Minus als „−“
const htmlNum = (text) => String(text).replace(/^-/, '−');
// negativer Subtrahend in Klammern: 6.50 − (−12.50) statt 6.50 − −12.50 (Prüfrunde 10.12.2026)
const par = (text) => (String(text).startsWith('-') ? `(${text})` : String(text));
const sub = (html) => `<p class="sol-sub">${html}</p>`;
// Zeile mit Urteil (Leiste und Ergebnisspalte, js/solution-ui.js)
const verdictRow = (html, v) => `<div${v.open ? '' : ` data-verdict="${v.ok ? 'ok' : 'bad'}"`}>${html}</div>`; // v = sl.verdict; open: kein Urteil in der Leiste
// Ergebnis als Marke in der Textschrift (wie solution-sheet.js „Fall 3“), Bedeutung grau daneben
const tagLine = (tag, what = '') => `<div class="sol-res gb-res-text"><b class="gb-case-tag">${escapeHtml(tag)}</b>${what ? ` <span class="gb-case-what">${escapeHtml(what)}</span>` : ''}</div>`;
// Werte, die man abliest (Kreis, Mittelpunkt), als Ergebnis in Textfarbe
const givenRes = (source) => `<div class="sol-res gb-res-given">${tex(source)}</div>`;
// Was gegen eine zu kleine Sicherheit hilft: Auflast, Wasser und Stützkörper am Fuss nur, wenn sie auf den massgebenden
// Gleitkörper wirken (ctx.helps aus helpsOf; Prüfrunde 3: „Wasser absenken“ stand auch da, wo F ohne Wasser gleich bleibt).
// inf: F∞ einer Schicht ohne Kohäsion ist massgebend – dann helfen Berme, Auflast und Stützkörper am Fuss nicht (F∞ hängt nur von φ, β und
// dem Wasser ab; Prüfrunde 26-12, A32R2). Liegt der massgebende Kreis ganz in einer dünnen Schicht (ctx.thin), hilft nur, was
// diese Schicht betrifft: Berme und Stützkörper am Fuss erreichen sie nicht
function remedies(ctx, inf = false) {
  const { load, water, drain, toe } = ctx.helps || {};
  const dry = water ? ['Wasser absenken', 'lower the water'] : drain ? ['Hang ganz entwässern', 'drain the slope completely'] : null;
  if (inf) {
    return {
      de: `Abhilfe: Böschung flacher${dry ? `, ${dry[0]}` : ''} oder die Schicht ohne Kohäsion abdecken, verbessern oder sichern. Eine Berme bei gleicher Neigung und die Auflast ändern F∞ nicht.`,
      en: `Remedies: flatter slope${dry ? `, ${dry[1]}` : ''} or cover, improve or secure the layer without cohesion. A berm at the same inclination or the surcharge does not change F∞.`,
    };
  }
  if (ctx.thin) {
    const n = thinNames(ctx.thin);
    return {
      de: `Abhilfe: Böschung flacher, ${load ? 'Auflast weiter weg oder kleiner, ' : ''}${dry ? `${dry[0]}, ` : ''}${n.de} abdecken, verbessern oder sichern.`,
      en: `Remedies: flatter slope, ${load ? 'surcharge further away or smaller, ' : ''}${dry ? `${dry[1]}, ` : ''}cover, improve or secure ${n.en}.`,
    };
  }
  return {
    de: `Abhilfe: ${['Böschung flacher', 'Berme', load && 'Auflast weiter weg oder kleiner', dry && dry[0], toe && 'Stützkörper am Fuss'].filter(Boolean).join(', ')}.`,
    en: `Remedies: ${['flatter slope', 'a berm', load && 'surcharge further away or smaller', dry && dry[1], toe && 'a supporting fill at the toe'].filter(Boolean).join(', ')}.`,
  };
}
// Wirken Auflast, Wasser und ein Stützkörper am Fuss auf das massgebende F? Auf F∞ wirkt nur Wasser, das seine Schicht erreicht (F_w bei
// Hangwasser hängt nicht vom Flurabstand ab: absenken ändert F∞ nicht, nur ganz entwässern); auf Kreis und freie Fläche Wasser, das auf
// ihre Lamellen drückt, die Auflast, wenn F ohne sie steigt (bei viel Wasser und wenig Kohäsion hält sie den Boden eher fest), und der
// Stützkörper, wenn der Gleitkörper am oder vor dem Fuss austritt
// F ohne Auflast auf derselben Fläche höher? Σ Z/m_α / ΣA mit und ohne P beim gefundenen F (reicht für die Richtung)
function loadDrives(body, slices) {
  if (!slices.some((s) => s && finite(s.P) && s.P > EPS)) return false;
  const F = body && finite(body.F) && body.F > 0 ? body.F : 1;
  const ratio = (on) => {
    let hold = 0;
    let drive = 0;
    for (const s of slices) {
      if (!s) continue;
      const V = s.W + (on && finite(s.P) ? s.P : 0);
      const [sa, ca, t] = [sinD(s.alpha), cosD(s.alpha), tanD(s.phi)];
      hold += Math.max(0, s.c * s.b + (V - (finite(s.u) ? s.u * s.b : 0)) * t) / Math.max(0.05, ca + (sa * t) / F);
      drive += V * sa;
    }
    return drive > 0 ? hold / drive : Infinity;
  };
  return ratio(false) > ratio(true) * 1.002;
}
function helpsOf(sl) {
  const rows = (sl.infinite && sl.infinite.rows) || [];
  // Hangwasser: F_w einer Schicht ohne Kohäsion unter F_erf bleibt auch bei tieferem Wasser – dann hilft nur ganz entwässern, auch wenn
  // der Kreis oder eine andere Schicht massgebend ist
  const stuck = Boolean(sl.geometry && sl.geometry.water && sl.geometry.water.kind === 'parallel')
    && rows.some((r) => r.counts && r.case === 'wet' && r.F < (finite(sl.Freq) ? sl.Freq : 1) - 1e-9);
  const wet = (on) => ({ water: on && !stuck, drain: stuck });
  if (sl.governs === 'infinite') {
    const nr = sl.infinite && sl.infinite.governing ? sl.infinite.governing.nr : null;
    const row = rows.find((r) => r.nr === nr);
    return { load: false, ...wet(Boolean(row && (row.case === 'wet' || (row.case === 'm' && row.m > EPS)))), toe: false };
  }
  const body = sl.governs === 'free' && freeValid(sl.free) ? sl.free : sl.circle;
  const slices = body && Array.isArray(body.slices) ? body.slices : [];
  return {
    load: loadDrives(body, slices),
    ...wet(slices.some((s) => s && finite(s.u) && s.u > EPS) || Boolean(body && body.crack && body.crack.Pw > 0)),
    toe: !body || !body.exit || !(body.exit.y > 1e-3),
  };
}
// a kleiner als b, auch mit den gezeigten Stellen („kleineres F“ stand unter 1.22 und 1.22)
const lowerShown = (ctx, a, b) => Number(ctx.f.safe(a)) < Number(ctx.f.safe(b));
// Schichten eines schmalen Kreises (circle.search.thin): „Schicht 1“ bzw. „die Schichten 1 bis 2“
const thinNames = (t) => (t.from === t.to ? { de: `Schicht ${t.from}`, en: `layer ${t.from}` } : { de: `die Schichten ${t.from} bis ${t.to}`, en: `layers ${t.from} to ${t.to}` });
const msgList = (items, decimals) => items.map((item) => subscripts(escapeHtml(message(item, { decimals })))).join('<br>');

// ---------- Tabellen ----------
const th = (html, num = true) => `<th${num ? ' class="num"' : ''}>${html}</th>`;
const td = (html, num = true) => `<td${num ? ' class="num"' : ''}>${html}</td>`;
const tableHtml = (cls, head, rows, foot = '') => `<div class="gb-table-wrap"><table class="sol-table ${cls}"><thead><tr>${head.join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
// Einheitenzeile unter einer Tabelle (HTML aus tx(): maskiert, Indizes tiefgestellt)
const unitsLine = (html) => `<p class="gb-muted gb-table-units">${html}</p>`;

// ---------- Zahlen und Zeichen in der aktuellen Sprache ----------

// Bemessungswert (SIA 267) für Formeln und Tabellen: genau mit m Stellen darstellbar wie eingegeben (13, 19.5, 4),
// sonst mit m Stellen gerundet (25.69, 2.67)
function designNum(v, m) {
  const r = Math.round(v * 10 ** m) / 10 ** m;
  return Math.abs(v - r) < 1e-9 ? plainNum(r) : fixed(v, m);
}

function formats(ctx) {
  const d = ctx.d;
  const m = ctx.mid;
  return {
    // φ, c, q in Formeln und Tabellen nach dem Schritt „Boden und Wasser“: wie eingegeben; mit Bemessungswerten
    // (SIA 267) sind es φ_d, c_d, q_d – gerundet wie Längen
    soil: (v) => (ctx.design ? designNum(v, m) : plainNum(v)),
    len: (v) => fixed(v, m), // Längen, Breiten, Koordinaten [m]
    force: (v) => (d >= 2 ? fixed(v, d) : stepText(v, d)), // Kräfte, Summen [kN/m], Drücke [kN/m²]
    safe: (v) => fixed(v, m), // Sicherheiten
    ratio: (v) => fixed(v, m), // m
    // n einer steilen Böschung ist klein: Mit 0.18 (80°) gab L = H · n bis 3 % daneben, darum mindestens drei gültige Ziffern
    slopeN: (v) => fixed(v, Math.max(m, Math.min(5, sigDecimals(v, 3)))),
    fineDigits: Math.max(3, d),
    fine: (v) => fixed(v, Math.max(3, d)), // Breite und Lage einer Lamelle, Zwischenwerte der Beispiele
    height: (v) => fixed(v, m), // Höhe h in der Lamellentabelle
    theta: (v) => fixed(v, 2),
    alpha: (v) => fixed(v, 1),
    mAlpha: (v) => fixed(v, Math.max(3, d)),
    iter: (v) => fixed(v, v > 0 && v < 0.001 ? Math.min(12, sigDecimals(v, 3)) : Math.max(4, d)),
    // F im Nenner von m_α: Ein F unter 0.1 mit drei gültigen Ziffern (mit „0.00“ stand dort eine Teilung durch 0)
    small: (v) => (v > 0 && v < 0.1 ? fixed(v, Math.min(12, Math.max(m, sigDecimals(v, 3)))) : fixed(v, m)),
    input: (v) => length(v, d), // H, a, b, Tiefen
  };
}

function symbols(design = null) {
  return {
    // Bemessungswerte nach SIA 267: φ_d, c_d, q_d und Index d an den Sicherheiten; ohne sl.design wie bisher
    fd: design ? ',d' : '', // an den Index einer Sicherheit: F_{\text{Keil},d}
    phi: design ? '\\varphi_d' : '\\varphi',
    phiI: design ? '\\varphi_{d,i}' : '\\varphi_i',
    c: design ? 'c_d' : 'c',
    cI: design ? 'c_{d,i}' : 'c_i',
    q: design ? 'q_d' : 'q',
    phiT: design ? 'φ_d' : 'φ', // im Text (tx setzt den Index)
    cT: design ? 'c_d' : 'c',
    erf: L('erf', 'req'),
    tr: L('tr', 'dry'),
    trT: L('F_tr', 'F_dry') + (design ? ',d' : ''),
    FwT: design ? 'F_w,d' : 'F_w',
    FhT: design ? 'F_h,d' : 'F_h',
    wedge: L('Keil', 'wedge'),
    circle: L('Kreis', 'circle'),
    Z: L('Z', 'S'), // Zähler der Lamelle (Widerstand ohne m_α)
    A: L('A', 'D'), // Antrieb der Lamelle
    bK: L('b_{\\text{K}}', 'b_{\\text{top}}'), // Breite des Keils auf der Krone
    bKt: L('b_K', 'b_top'),
    bP: 'b_{\\text{P}}', // Breite der Auflast über dem Keil
    zw: L('z_{\\text{GWS}}', 'z_{\\text{GWL}}'),
    zwt: L('z_GWS', 'z_GWL'),
  };
}

// Ergebniszeile „lhs = Formel = Zahlen (=|≈) Wert“; ohne final als Zwischenwert (nicht unterstrichen)
function line(lhs, formula, numbers, shown, u, calc, final = true) {
  const value = `${shown}${u ? unit(u) : ''}`;
  const parts = [lhs];
  if (formula) parts.push(formula);
  if (numbers) parts.push(hold(numbers));
  const rel = numbers || formula ? relation(calc, shown) : '=';
  return `${parts.join(' = ')} ${rel} ${final ? underlined(value) : value}`;
}

// Summe gezeigter Zahlen „a + b - c“ → { tex, calc }
function sumOf(texts) {
  let out = '';
  let calc = 0;
  texts.forEach((text, i) => {
    const negative = String(text).startsWith('-') && Number(text) !== 0;
    const abs = negative ? String(text).slice(1) : String(text);
    calc += negative ? -Number(abs) : Number(abs);
    if (i === 0) out = negative ? `-${abs}` : abs;
    else out += negative ? ` - ${abs}` : ` + ${abs}`;
  });
  return { tex: out || '0', calc };
}

// F_erf wie im Nachweis mit zwei Stellen (1.30), eine genauere Eingabe ganz
const reqText = (v) => (finite(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? fixed(v, 2) : plainNum(v));
// Breite einer Lamelle: Schmale Streifen an den Grenzen standen als „0.00“ mit einem Gewicht daneben

const hintStep = (ctx, title, html) => addStep(ctx, title, given(html));

// ---------- Bermen ----------

// Bermen der Geometrie (von unten nach oben); [] ohne Bermen oder wenn Teile und Bermen nicht zusammenpassen
const bermsOf = (g) => (g && Array.isArray(g.berms) && g.berms.length && Array.isArray(g.parts) && g.parts.length === g.berms.length + 1 ? g.berms : []);

// Wo liegt ein Punkt des Geländes? { kind: 'crest' | 'berm' | 'face', berm, part } – Berme: auf ihrer Höhe zwischen
// Aussen- und Innenrand; Böschungsfläche: im Höhenbereich eines Teils
function groundPlace(g, p) {
  if (!p || !finite(p.y)) return null;
  if (near(p.y, g.H)) return { kind: 'crest', berm: null, part: null };
  const berm = bermsOf(g).find((b) => near(p.y, b.y) && p.x >= b.xL - 1e-6 && p.x <= b.xR + 1e-6) || null;
  if (berm) return { kind: 'berm', berm, part: null };
  const parts = Array.isArray(g.parts) ? g.parts : [];
  const part = parts.find((q) => p.y >= q.y0 - 1e-6 && p.y <= q.y1 + 1e-6) || null;
  return { kind: 'face', berm: null, part };
}

// Name der Neigung von Teil j (0-basiert) wie in der Eingabe: unterster Teil β, Teil über Berme k: β_k
const partAngleName = (j) => (j === 0 ? 'β' : `β_${j}`);
const partAngleTex = (j) => (j === 0 ? '\\beta' : `\\beta_{${j}}`);

// ---------- Böschung und Boden ----------

// Eingabe als Koten (model.slope.heights 'levels'): Kote der BUK in m ü. M., sonst null. Gerechnet wird mit den Höhen
// über dem Fuss; der Lösungsweg zeigt, wie sie aus den Koten folgen.
function toeLevelOf(model) {
  const s = model && model.slope;
  return s && s.heights === 'levels' && finite(s.toeLevel) ? s.toeLevel : null;
}
// Kote wie im Plan mit zwei Stellen (432.00), feinere Eingaben ungekürzt
function koteNum(v) {
  const t = Math.round(v * 1e6) / 1e6;
  return Math.abs(t * 100 - Math.round(t * 100)) < 1e-6 ? t.toFixed(2) : String(t);
}
const BOK = () => L('\\text{BOK}', '\\text{top}');
const BUK = () => L('\\text{BUK}', '\\text{toe}');

function levelsHtml(ctx, g, toe) {
  const f = ctx.f;
  const berms = bermsOf(g);
  const crest = koteNum(toe + g.H);
  const foot = koteNum(toe);
  const list = berms.map((b) => L(`, Berme ${b.nr} auf ${htmlNum(koteNum(toe + b.y))}`, `, berm ${b.nr} at ${htmlNum(koteNum(toe + b.y))}`)).join('');
  let out = given(tx(
    `Koten: Böschungsoberkante BOK = ${htmlNum(crest)}, Böschungsunterkante BUK = ${htmlNum(foot)}${list} (m ü. M.).`,
    `Levels: top of the slope = ${htmlNum(crest)}, toe of the slope = ${htmlNum(foot)}${list} (m a.s.l.).`,
  ));
  out += note(tx('Gerechnet wird mit Höhen über dem Fuss: Kote minus BUK.', 'The calculation uses heights above the toe: level minus toe level.'));
  out += res(line('H', `${BOK()} - ${BUK()}`, `${crest} - ${par(foot)}`, f.input(g.H), 'm', Number(crest) - Number(foot), false));
  berms.forEach((b) => {
    const at = koteNum(toe + b.y);
    out += res(line(`z_{${b.nr}}`, `${L('\\text{Kote}', '\\text{level}')}_{${b.nr}} - ${BUK()}`, `${at} - ${par(foot)}`, f.input(b.y), 'm', Number(at) - Number(foot), false));
  });
  return out;
}

function slopeStep(ctx, sl, model) {
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  const H = f.input(g.H);
  const beta = plainNum(g.beta);
  const berms = bermsOf(g);
  let body = note(tx(
    'Die Böschung steigt vom Fuss links zur Krone rechts an. Ihre Neigung β zählt gegen die Waagrechte; oft schreibt man sie als Verhältnis Höhe : Länge = 1 : n.',
    'The slope rises from the toe on the left to the crest on the right. Its inclination β is measured from the horizontal; it is often written as the ratio height : length = 1 : n.',
  ));
  const toeLevel = toeLevelOf(model);
  if (toeLevel !== null) body += levelsHtml(ctx, g, toeLevel);
  let n = '';
  if (berms.length) {
    body += bermPartsHtml(ctx, g, model);
  } else {
    body += given(tx(`Böschungshöhe H = ${H} m (Krone über Fuss), Neigung β = ${beta}°.`, `Slope height H = ${H} m (crest above toe), inclination β = ${beta}°.`));
    body += eq(`\\tan\\beta = \\dfrac{1}{n}`);
    n = f.slopeN(g.n);
    body += res(line('n', '\\dfrac{1}{\\tan\\beta}', `\\dfrac{1}{\\tan ${beta}^\\circ}`, n, '', 1 / tanD(beta)));
    body += res(line('L', 'H \\cdot n', `${H} \\cdot ${n}`, f.len(g.L), 'm', Number(H) * Number(n)));
  }
  // Lage der Bermen in den Koordinaten (für Austritte auf einer Berme in den folgenden Schritten)
  const bermsAt = berms.map((b) => L(
    ` Berme ${b.nr} liegt auf y = z_${b.nr} = ${f.input(b.y)} m zwischen x = ${htmlNum(f.len(b.xL))} und ${htmlNum(f.len(b.xR))} m.`,
    ` Berm ${b.nr} lies at y = z_${b.nr} = ${f.input(b.y)} m between x = ${htmlNum(f.len(b.xL))} and ${htmlNum(f.len(b.xR))} m.`,
  )).join('');
  body += given(tx(
    `Koordinaten der folgenden Schritte: x waagrecht ab der Böschungskante (nach rechts positiv), y lotrecht ab dem Fuss. Der Fuss liegt bei (−L | 0) = (${htmlNum(f.len(-g.L))} | 0), die Kante bei (0 | H) = (0 | ${H}).${bermsAt}`,
    `Coordinates in the following steps: x horizontal from the top edge of the slope (positive to the right), y vertical from the toe. The toe lies at (−L | 0) = (${htmlNum(f.len(-g.L))} | 0), the top edge at (0 | H) = (0 | ${H}).${bermsAt}`,
  ));
  const load = g.load;
  if (load && finite(load.q) && load.q > 0) {
    // wie eingegeben (mit Bemessungswerten steht q_d in load.q, die Eingabe in load.qK)
    const q = plainNum(finite(load.qK) ? load.qK : load.q);
    const s = model && model.slope && typeof model.slope === 'object' ? model.slope : {};
    const a = f.input(finite(s.qDist) ? s.qDist : load.x1);
    // Breite: Eingabe; ohne Modell aus der Geometrie (x2 vor dem Bildrand = begrenzt)
    const width = finite(s.qWidth) ? s.qWidth : (!model && finite(load.x2) && finite(g.xMax) && load.x2 < g.xMax - 1e-9 ? load.x2 - load.x1 : null);
    const wide = width === null;
    body += given(wide
      ? tx(`Auflast q = ${q} kN/m² auf der Krone ab a = ${a} m hinter der Böschungskante, nach rechts unbegrenzt (x ≥ ${a} m).`,
        `Surcharge q = ${q} kN/m² on the crest from a = ${a} m behind the top edge, unlimited to the right (x ≥ ${a} m).`)
      : tx(`Auflast q = ${q} kN/m² auf der Krone im Abstand a = ${a} m von der Böschungskante, Breite b = ${f.input(width)} m (x = ${f.input(load.x1)} … ${f.input(load.x2)} m).`,
        `Surcharge q = ${q} kN/m² on the crest at a distance a = ${a} m from the top edge, width b = ${f.input(width)} m (x = ${f.input(load.x1)} … ${f.input(load.x2)} m).`));
  } else {
    body += given(tx('Keine Auflast auf der Krone.', 'No surcharge on the crest.'));
  }
  if (ctx.design) {
    body += given(tx(
      `Nachweis mit Bemessungswerten nach SIA 267: F_d ≥ ${fixed(sl.Freq, 2)}. Die Eingabe F_${S.erf} zählt dabei nicht.`,
      `Check with design values to SIA 267: F_d ≥ ${fixed(sl.Freq, 2)}. The input F_${S.erf} does not count here.`,
    ));
  } else if (finite(sl.Freq)) {
    body += given(tx(`Erforderliche Sicherheit F_${S.erf} = ${reqText(sl.Freq)} (Eingabe).`, `Required factor of safety F_${S.erf} = ${reqText(sl.Freq)} (input).`));
  }
  if (ctx.explain && berms.length) {
    const mean = f.ratio(g.L / g.H);
    body += why(tx('Was heisst 1 : n?', 'What does 1 : n mean?'), [
      tx(`Auf 1 m Höhe gehört n m waagrechte Länge. Je grösser n, desto flacher. Mit Bermen hat jeder Teil sein eigenes n; die Bermen verlängern L, ohne an Höhe zu gewinnen. Vom Fuss bis zur Kante gemittelt: H : L = 1 : ${mean}.`,
        `Each metre of height goes with n metres of horizontal length. The larger n, the flatter. With berms each part has its own n; the berms lengthen L without gaining height. Averaged from toe to top edge: H : L = 1 : ${mean}.`),
    ]);
    body += why(tx('Wozu Bermen?', 'What are berms for?'), [
      tx('Eine Berme unterbricht eine hohe Böschung mit einem waagrechten Absatz. Die einzelnen Teile werden niedriger, die ganze Böschung flacher. Auf der Berme lässt sich gehen und arbeiten, und sie fängt abfliessendes Wasser und herabfallendes Material auf.',
        'A berm interrupts a high slope with a horizontal step. The individual parts become lower and the slope as a whole flatter. One can walk and work on the berm, and it catches running water and falling material.'),
      tx('Für die Standsicherheit zählen zwei Fälle: ein Bruch durch die ganze Böschung und einer, bei dem nur ein Teil zwischen zwei Bermen (oder zwischen Berme und Krone) rutscht. Die Suche nach dem Gleitkreis prüft beide.',
        'Two cases matter for stability: a failure through the whole slope and one in which only a part between two berms (or between berm and crest) slides. The slip circle search checks both.'),
    ]);
  } else if (ctx.explain) {
    body += why(tx('Was heisst 1 : n?', 'What does 1 : n mean?'), [
      tx(`Auf 1 m Höhe gehört n m waagrechte Länge. Hier: 1 : ${n}, also L = ${f.len(g.L)} m für H = ${H} m. Je grösser n, desto flacher die Böschung.`,
        `Each metre of height goes with n metres of horizontal length. Here: 1 : ${n}, so L = ${f.len(g.L)} m for H = ${H} m. The larger n, the flatter the slope.`),
    ]);
  }
  addStep(ctx, L('Böschung und Auflast', 'Slope and surcharge'), body);
}

// Böschung mit Bermen: Eingaben, je Teil Höhe h_i, n_i und waagrechte Länge L_i, dann L als Summe aus Teilen und
// Bermenbreiten. Teile von unten nach oben (Teil 1 vom Fuss bis Berme 1), Bermen und Neigungen wie in der Eingabe.
function bermPartsHtml(ctx, g, model) {
  const f = ctx.f;
  const H = f.input(g.H);
  const berms = bermsOf(g);
  const inputs = model && model.slope && Array.isArray(model.slope.berms) ? model.slope.berms : [];
  let out = note(tx(
    `Bermen (waagrechte Absätze) teilen die Böschung in ${g.parts.length} Teile; jeder Teil hat seine eigene Neigung. Teil 1 reicht vom Fuss bis zur Berme 1, der oberste Teil bis zur Krone.`,
    `Berms (horizontal steps) divide the slope into ${g.parts.length} parts; each part has its own inclination. Part 1 reaches from the toe to berm 1, the top part up to the crest.`,
  ));
  out += given(tx(
    `Böschungshöhe H = ${H} m (Krone über Fuss), Neigung des untersten Teils β = ${plainNum(g.beta)}°.`,
    `Slope height H = ${H} m (crest above toe), inclination of the lowest part β = ${plainNum(g.beta)}°.`,
  ));
  berms.forEach((b, j) => {
    const k = b.nr;
    const above = g.parts[j + 1];
    const raw = inputs[j];
    const same = raw && typeof raw === 'object' && (raw.angle === null || raw.angle === undefined || raw.angle === '');
    const angle = plainNum(above.beta);
    out += given(tx(
      `Berme ${k}: z_${k} = ${f.input(b.y)} m über dem Fuss, Breite b_${k} = ${f.input(b.b)} m; Neigung darüber β_${k} = ${angle}°${same ? ' (leer, also wie β)' : ''}.`,
      `Berm ${k}: z_${k} = ${f.input(b.y)} m above the toe, width b_${k} = ${f.input(b.b)} m; inclination above it β_${k} = ${angle}°${same ? ' (empty, so as β)' : ''}.`,
    ));
  });
  out += note(tx(
    'Teil i hat die Höhe h_i und die Neigung 1 : n_i mit n_i = 1 / tan (Neigung des Teils); waagrecht misst er L_i = h_i · n_i.',
    'Part i has the height h_i and the inclination 1 : n_i with n_i = 1 / tan (inclination of the part); horizontally it measures L_i = h_i · n_i.',
  ));
  const sumSym = [];
  const sumNum = [];
  g.parts.forEach((p, j) => {
    const i = p.nr;
    const lower = j > 0 ? berms[j - 1] : null;
    const upper = j < berms.length ? berms[j] : null;
    const from = lower ? L(`Berme ${lower.nr}`, `berm ${lower.nr}`) : L('Fuss', 'toe');
    const to = upper ? L(`Berme ${upper.nr}`, `berm ${upper.nr}`) : L('Krone', 'crest');
    const pb = plainNum(p.beta);
    out += sub(tx(`Teil ${i} (${from} bis ${to}): ${partAngleName(j)} = ${pb}°`, `Part ${i} (${from} to ${to}): ${partAngleName(j)} = ${pb}°`));
    // Höhe aus den Eingaben: z der Berme darüber (bzw. H) minus z der Berme darunter (bzw. 0)
    const topSym = upper ? `z_{${upper.nr}}` : 'H';
    const topNum = upper ? f.input(upper.y) : H;
    const h = f.input(p.h);
    const hLine = lower
      ? line(`h_{${i}}`, `${topSym} - z_{${lower.nr}}`, `${topNum} - ${f.input(lower.y)}`, h, 'm', Number(topNum) - Number(f.input(lower.y)), false)
      : line(`h_{${i}}`, topSym, '', h, 'm', Number(topNum), false);
    const n = f.slopeN(p.n);
    const nLine = line(`n_{${i}}`, `\\dfrac{1}{\\tan ${partAngleTex(j)}}`, `\\dfrac{1}{\\tan ${pb}^\\circ}`, n, '', 1 / tanD(pb), false);
    out += eq(`${hLine},\\qquad ${nLine}`);
    const Li = f.len(p.h * p.n);
    out += eq(line(`L_{${i}}`, `h_{${i}} \\cdot n_{${i}}`, `${h} \\cdot ${n}`, Li, 'm', Number(h) * Number(n), false));
    sumSym.push(`L_{${i}}`);
    sumNum.push(Li);
    if (upper) {
      sumSym.push(`b_{${upper.nr}}`);
      sumNum.push(f.input(upper.b));
    }
  });
  const sum = sumOf(sumNum);
  out += res(line('L', sumSym.join(' + '), sum.tex, f.len(g.L), 'm', sum.calc));
  out += note(tx('L ist die ganze waagrechte Länge vom Fuss bis zur Böschungskante: alle Teile und alle Bermen.', 'L is the whole horizontal length from the toe to the top edge: all parts and all berms.'));
  return out;
}

function soilStep(ctx, sl, model) {
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  const layers = Array.isArray(g.layers) ? g.layers : [];
  let body = note(tx(
    'Die Schichten liegen waagrecht und zählen ab der Krone nach unten. Die unterste reicht unbegrenzt weiter, auch vor und unter dem Fuss.',
    'The layers are horizontal and count downward from the crest. The lowest one continues without limit, also in front of and below the toe.',
  ));
  const rows = layers.map((layer) => {
    const zTop = g.H - layer.yTop;
    const zBottom = finite(layer.yBottom) ? g.H - layer.yBottom : null;
    const depth = `${htmlNum(f.input(Math.abs(zTop) < 1e-9 ? 0 : zTop))} – ${zBottom === null ? '∞' : htmlNum(f.input(zBottom))}`;
    // wie eingegeben (mit Bemessungswerten: phiK, cK; die Abminderung folgt im nächsten Schritt)
    const phi = finite(layer.phiK) ? layer.phiK : layer.phi;
    const c = finite(layer.cK) ? layer.cK : layer.c;
    return `<tr>${td(layer.nr, false)}${td(depth)}${td(plainNum(layer.gamma))}${td(plainNum(phi))}${td(plainNum(c))}</tr>`;
  });
  body += tableHtml('gb-sol-slope-layers', [th(escapeHtml(L('Schicht', 'Layer')), false), th(escapeHtml(L('Tiefe unter der Krone', 'Depth below crest'))), th('γ'), th('φ'), th('c')], rows);
  body += unitsLine(tx('Tiefe in m, γ in kN/m³ (Gesamtwichte), φ in °, c in kN/m²', 'Depth in m, γ in kN/m³ (total unit weight), φ in °, c in kN/m²'));
  const w = g.water;
  let what = L('kein Grundwasser', 'no groundwater');
  if (w && w.kind === 'level' && finite(w.depth)) {
    const z = f.input(w.depth);
    const yw = g.H - w.depth;
    // Eingabe als Koten: Tiefe unter der Krone aus BOK und der Kote des GWS
    const toeLevel = toeLevelOf(model);
    if (toeLevel !== null) {
      const crest = koteNum(toeLevel + g.H);
      const level = koteNum(toeLevel + yw);
      body += given(tx(`Grundwasserspiegel auf Kote ${htmlNum(level)} (m ü. M.).`, `Groundwater table at level ${htmlNum(level)} (m a.s.l.).`));
      body += res(line(S.zw, `${BOK()} - ${L('\\text{Kote}_{\\text{GWS}}', '\\text{level}_{\\text{GWL}}')}`, `${crest} - ${par(level)}`, z, 'm', Number(crest) - Number(level), false));
    }
    body += given(tx(`Waagrechter Grundwasserspiegel ${S.zwt} = ${z} m unter der Krone.`, `Horizontal groundwater level ${S.zwt} = ${z} m below the crest.`));
    body += eq(line('y_w', `H - ${S.zw}`, `${f.input(g.H)} - ${z}`, f.len(yw), 'm', Number(f.input(g.H)) - Number(z), false));
    if (yw > EPS) {
      body += given(tx(
        'Der Spiegel liegt über dem Fuss: Das Wasser tritt an der Böschung aus. Freies Wasser vor dem Fuss und Strömungskräfte sind nicht berücksichtigt.',
        'The water level lies above the toe: the water emerges on the slope face. Free water in front of the toe and seepage forces are not taken into account.',
      ));
    } else {
      body += note(tx('Der Spiegel liegt auf oder unter dem Fuss.', 'The water level lies at or below the toe.'));
    }
    what = L(`GWS ${z} m unter der Krone`, `GWL ${z} m below the crest`);
  } else if (w && w.kind === 'parallel' && finite(w.depth)) {
    const dd = f.input(w.depth);
    body += given(tx(
      `Hangwasser parallel zum Gelände mit Flurabstand d = ${dd} m (überall gleich, auch an der Böschung und vor dem Fuss).`,
      `Seepage parallel to the ground surface at a depth d = ${dd} m below it (the same everywhere, also on the slope face and in front of the toe).`,
    ));
    what = L(`Hangwasser, Flurabstand ${dd} m`, `seepage parallel to the slope, ${dd} m below the surface`);
  } else {
    body += given(tx('Kein Grundwasser.', 'No groundwater.'));
  }
  if (w) {
    body += eq(`u = \\gamma_w \\cdot h_w,\\qquad \\gamma_w = ${plainNum(finite(g.gammaW) ? g.gammaW : 10)}${unit('kN/m^3')}`);
    body += note(tx(
      'u ist der Porenwasserdruck an der Gleitfläche, h_w die lotrechte Wasserhöhe darüber. γ ist immer die Gesamtwichte; das Wasser zieht die Rechnung über u ab.',
      'u is the pore water pressure on the slip surface, h_w the vertical height of water above it. γ is always the total unit weight; the calculation subtracts the water through u.',
    ));
  }
  const count = layers.length;
  body += tagLine(L(`${count} ${count === 1 ? 'Schicht' : 'Schichten'}`, `${count} ${count === 1 ? 'layer' : 'layers'}`), what);
  if (ctx.explain && !w) {
    body += why(tx('Was zählt vom Boden?', 'Which soil properties matter?'), [
      tx('Je Schicht zählen drei Werte: Die Wichte γ macht den Gleitkörper schwer und treibt ihn an, Reibung (φ) und Kohäsion (c) halten ihn fest.',
        'Three values count per layer: the unit weight γ makes the sliding body heavy and drives it, friction (φ) and cohesion (c) hold it.'),
      tx('Ohne Grundwasser gibt es an der Gleitfläche keinen Porenwasserdruck: Die ganze Normalkraft erzeugt Reibung.',
        'Without groundwater there is no pore water pressure on the slip surface: the whole normal force produces friction.'),
    ]);
  }
  if (ctx.explain && w) {
    body += why(tx('Warum zieht man den Wasserdruck ab?', 'Why is the water pressure subtracted?'), [
      tx('Der Porenwasserdruck drückt die Körner an der Gleitfläche auseinander. Reibung entsteht nur aus dem Teil der Normalkraft, den die Körner tragen: (W − U) · tan φ statt W · tan φ.',
        'The pore water pressure pushes the grains on the slip surface apart. Friction only comes from the part of the normal force carried by the grains: (W − U) · tan φ instead of W · tan φ.'),
    ]);
  }
  addStep(ctx, L('Boden und Wasser', 'Soil and water'), body);
}

// ---------- Bemessungswerte nach SIA 267 ----------

// Nur mit sl.design: Teilsicherheiten, je Schicht φ_d = arctan(tan φ / γ_φ) und c_d = c / γ_c, die Auflast q_d = γ_Q · q
// (γ_Q als eigene Zeile), Grenze des Nachweises. Zahlen aus sl.design, nachgerechnet mit den gezeigten Werten.
function designStep(ctx, sl) {
  const D = ctx.design;
  const f = ctx.f;
  const gp = factorText(D.gammaPhi);
  const gc = factorText(D.gammaC);
  const gq = factorText(D.gammaQ);
  let body = note(tx(
    'Nachweis mit Bemessungswerten: Statt am Schluss eine globale Sicherheit zu verlangen, werden die Bodenkennwerte vorab abgemindert und die veränderliche Auflast erhöht. Alle folgenden Verfahren rechnen mit diesen Werten.',
    'Check with design values: instead of demanding a global factor of safety at the end, the soil parameters are reduced beforehand and the variable surcharge is increased. All following methods use these values.',
  ));
  body += eq(`\\gamma_\\varphi = ${gp},\\qquad \\gamma_c = ${gc}`);
  body += eq(`\\tan\\varphi_d = \\dfrac{\\tan\\varphi}{\\gamma_\\varphi},\\qquad c_d = \\dfrac{c}{\\gamma_c}`);
  body += note(tx('γ_φ wirkt auf tan φ, nicht auf den Winkel selbst; γ_c auf die Kohäsion. Die Wichte γ bleibt, wie sie ist.', 'γ_φ acts on tan φ, not on the angle itself; γ_c on the cohesion. The unit weight γ stays as it is.'));
  const layers = Array.isArray(D.layers) ? D.layers : [];
  const multi = layers.length > 1;
  for (const l of layers) {
    const idx = multi ? `,${l.nr}` : '';
    const pk = plainNum(l.phiK);
    const ck = plainNum(l.cK);
    if (multi) body += sub(tx(`Schicht ${l.nr}: φ = ${pk}°, c = ${ck} kN/m²`, `Layer ${l.nr}: φ = ${pk}°, c = ${ck} kN/m²`));
    else body += given(tx(`Schicht ${l.nr}: φ = ${pk}°, c = ${ck} kN/m² (Eingabe).`, `Layer ${l.nr}: φ = ${pk}°, c = ${ck} kN/m² (input).`));
    const pd = f.soil(l.phiD);
    const calc = Math.atan(tanD(pk) / Number(gp)) / RAD;
    body += res(`\\varphi_{d${idx}} = \\arctan\\dfrac{\\tan ${pk}^\\circ}{${gp}} ${relation(calc, pd)} ${underlined(`${pd}^\\circ`)}`);
    body += res(line(`c_{d${idx}}`, '', `\\dfrac{${ck}}{${gc}}`, f.soil(l.cD), 'kN/m^2', Number(ck) / Number(gc)));
  }
  body += eq(`\\gamma_Q = ${gq}`);
  body += given(tx(
    `Die Auflast ist eine veränderliche Einwirkung: γ_Q = ${gq} (SIA 260, Grenzzustand Typ 3). Bodengewicht und Wasser zählen mit 1.0.`,
    `The surcharge is a variable action: γ_Q = ${gq} (SIA 260, limit state type 3). Soil weight and water count with 1.0.`,
  ));
  if (finite(D.qK) && D.qK > 0) {
    const qk = plainNum(D.qK);
    body += res(line('q_d', '\\gamma_Q \\cdot q', `${gq} \\cdot ${qk}`, f.soil(D.qD), 'kN/m^2', Number(gq) * Number(qk)));
  } else {
    body += note(tx('Keine Auflast: q_d = 0.', 'No surcharge: q_d = 0.'));
  }
  body += given(tx(
    `Nachweis: F_d ≥ ${fixed(D.Freq, 2)}. Ebene Gleitfuge und Gleitkreis werden mit φ_d, c_d und q_d neu gesucht; der massgebende Kreis kann dabei an einer anderen Stelle liegen als mit den Eingabewerten.`,
    `Check: F_d ≥ ${fixed(D.Freq, 2)}. The planar slip surface and the slip circle are searched again with φ_d, c_d and q_d; the governing circle may lie elsewhere than with the input values.`,
  ));
  body += tagLine('SIA 267', L('Bemessungswerte', 'design values'));
  if (ctx.explain) {
    body += why(tx('Warum genügt F_d ≥ 1.0?', 'Why is F_d ≥ 1.0 enough?'), [
      tx('Im Weg nach Kap. 9 rechnet man mit den Bodenkennwerten, wie sie eingegeben sind, und verlangt am Schluss eine Reserve für alles zusammen: F ≥ F_erf.',
        'The approach of chapter 9 calculates with the soil parameters as entered and demands one reserve for everything at the end: F ≥ F_req.'),
      tx('Hier sitzt die Reserve dort, wo die Unsicherheit liegt: Reibung und Kohäsion werden vorab kleiner gemacht, die veränderliche Auflast grösser. Mit diesen Werten genügt es, dass die Böschung gerade noch im Gleichgewicht ist – darum die Grenze 1.0.',
        'Here the reserve sits where the uncertainty lies: friction and cohesion are made smaller beforehand, the variable surcharge larger. With these values it is enough for the slope to be just in equilibrium – hence the limit 1.0.'),
      tx('Die Kohäsion wird stärker abgemindert als die Reibung, weil sie stärker streut und verloren gehen kann (Austrocknen, Aufweichen). Die beiden Wege geben darum nicht einfach dasselbe Ergebnis in einem anderen Massstab.',
        'Cohesion is reduced more than friction because it scatters more and can be lost (drying out, softening). The two approaches therefore do not simply give the same result on a different scale.'),
    ]);
  }
  addStep(ctx, L('Bemessungswerte nach SIA 267', 'Design values to SIA 267'), body);
}

// ---------- Unendlich lange Böschung ----------

const CASE_TEXT = {
  dry: () => L('trocken', 'dry'),
  wet: () => L('Strömung parallel zum Hang', 'seepage parallel to the slope'),
  m: () => L('Hangwasser mit Flurabstand', 'seepage parallel to the slope, below the surface'),
};

// h₁ (Dicke der obersten Schicht, bei gleichem Boden darunter mit diesem: z der Zeile) und d für den Fall m – nur, wenn
// sie zum m der Rechnung passen
function mInputs(g, m, z) {
  const top = (g.layers || [])[0];
  if (!top || !finite(top.yBottom) || !g.water || !finite(g.water.depth)) return null;
  const h1 = finite(z) ? z : top.yTop - top.yBottom;
  if (!(h1 > EPS)) return null;
  const raw = (h1 - g.water.depth) / h1;
  return Math.abs(Math.min(1, Math.max(0, raw)) - m) < 1e-6 ? { h1, d: g.water.depth, raw } : null;
}

// Mit Bermen zählt jeder Böschungsteil für sich (Entscheid vom 26.12.2026): Teile einer Schicht (row.parts) mit gleicher Neigung,
// gleichem Wasser und (mit Kohäsion) gleichem z geben dasselbe F und stehen in einem Eintrag → [{ ...Werte, nrs, list }]
function partGroups(row, withZ) {
  const out = [];
  for (const p of row.parts || []) {
    const same = out.find((o) => o.beta === p.beta && o.case === p.case && (!withZ || Math.abs(o.z - p.z) < 1e-9));
    if (same) {
      same.nrs.push(p.part);
      same.list.push(p);
    } else out.push({ ...p, nrs: [p.part], list: [p] });
  }
  return out;
}

function infiniteStep(ctx, sl) {
  // der Abschnitt heisst schon „Unendlich lange Böschung“
  const title = L('Sicherheit im Überschlag', 'Factor of safety: quick estimate');
  const inf = sl.infinite;
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  if (!inf || !Array.isArray(inf.rows) || !inf.rows.length || !inf.governing) {
    hintStep(ctx, title, tx('Keine Schicht schneidet die Böschungsfläche – kein Überschlag.', 'No layer intersects the slope face – no estimate.'));
    return;
  }
  const rows = inf.rows;
  const multi = rows.length > 1;
  const beta = plainNum(finite(inf.beta) ? inf.beta : g.beta);
  const gw = plainNum(finite(g.gammaW) ? g.gammaW : 10);
  const water = Boolean(g.water);
  const anyM = rows.some((r) => r.m !== null && r.m !== undefined && finite(r.Fm));
  let body = note(tx(
    'Überschlag: Ein langer, gleichmässiger Hang gleitet auf einer Fläche parallel zur Oberfläche. Dann heben sich die Kräfte auf den Seiten einer Scheibe auf, und die Reibung gibt ein F, das nur von φ und β abhängt (bei Wasser auch von γ).',
    'Quick estimate: a long, uniform slope slides on a plane parallel to its surface. The forces on the sides of a slice then cancel, and friction gives an F that only depends on φ and β (with water also on γ).',
  ));
  // Schichten mit Kohäsion: Anteil aus c mit der Gleitfläche an der Unterkante der Schicht (row.z, row.Fc; Entscheid vom 21.12.2026, N1)
  const withC = (r) => finite(r.c) && r.c > 0 && finite(r.z) && r.z > 0 && finite(r.Fc);
  const shownC = rows.some(withC);
  // mit Bemessungswerten: tan φ_d und Index d (F_{w,d}); sonst F_w, F_h
  const Fw = S.fd ? `F_{w${S.fd}}` : 'F_w';
  const Fh = S.fd ? `F_{h${S.fd}}` : 'F_h'; // h: Hangwasser unter dem Gelände (F_m ist bei Spencer das F der Momente)
  const Fcc = (idx) => (idx || S.fd ? `F_{c${idx}${S.fd}}` : 'F_c');
  body += eq(`F_{\\text{${S.tr}}${S.fd}} = \\dfrac{\\tan${S.phi}}{\\tan\\beta}`);
  if (water) body += eq(`${Fw} = \\dfrac{\\gamma - \\gamma_w}{\\gamma} \\cdot \\dfrac{\\tan${S.phi}}{\\tan\\beta}`);
  if (anyM) body += eq(`${Fh} = \\left(1 - m \\cdot \\dfrac{\\gamma_w}{\\gamma}\\right) \\cdot \\dfrac{\\tan${S.phi}}{\\tan\\beta},\\qquad m = \\dfrac{h_S - d}{h_S}`);
  if (shownC) body += eq(`${Fcc('')} = ${water ? `F_{\\varphi${S.fd}}` : `F_{\\text{${S.tr}}${S.fd}}`} + \\dfrac{${S.c}}{\\gamma \\cdot z \\cdot \\sin\\beta \\cdot \\cos\\beta}`);
  // F_w, F_h, F_φ und z stehen in den Formeln darüber: Angaben, damit sie auch in „Prüfung“ erklärt sind (Prüfrunde 3, drei Leser)
  if (water) {
    body += given(tx(
      `${S.FwT} gilt für Wasser bis OK Gelände, das parallel zum Hang strömt (γ_w = ${gw} kN/m³).${anyM ? ` ${S.FhT} gilt für Hangwasser im Abstand d unter dem Gelände: Die Gleitfläche liegt an der Unterkante des Bodens der obersten Schicht (Tiefe h_S), m ist der Anteil darüber, der im Wasser liegt.` : ''}`,
      `${S.FwT} applies to water up to ground level flowing parallel to the slope (γ_w = ${gw} kN/m³).${anyM ? ` ${S.FhT} applies to seepage at the depth d below the ground surface: the slip surface lies at the bottom of the soil of the top layer (depth h_S), m is the part above it that lies in water.` : ''}`,
    ));
  }
  const berms = bermsOf(g).length > 0;
  // gleicher Boden in mehreren Schichten zählt als eine: Neigung, Wasser, m und z gelten für alle (wie in infiniteSlope)
  const sameSoil = rows.some((r, i) => i > 0 && r.phi === rows[i - 1].phi && r.gamma === rows[i - 1].gamma && r.c === rows[i - 1].c);
  if (sameSoil && !shownC) body += (berms ? given : note)(tx('Gleicher Boden in mehreren Schichten zählt als eine.', 'The same soil in several layers counts as one.'));
  if (shownC) {
    const same = sameSoil;
    body += given(tx(
      `F_c gilt für eine Schicht mit Kohäsion${water ? `; F_φ ist der Anteil der Reibung, je nach Wasser ${S.trT}${anyM ? `, ${S.FwT} oder ${S.FhT}` : ` oder ${S.FwT}`}` : ''}. Die Gleitfläche liegt an ihrer Unterkante, z ist die Höhe, mit der die Schicht in der Böschungsfläche ansteht (höchstens bis zum Fuss${berms ? ', mit Bermen in einem Böschungsteil' : ''}).${same ? ' Gleicher Boden in mehreren Schichten zählt als eine.' : ''}${rows.some((r) => withC(r) && r.case === 'm') ? ' Bei Hangwasser mit Flurabstand ist z = h_S.' : ''}`,
      `F_c applies to a layer with cohesion${water ? `; F_φ is the friction part, depending on the water ${S.trT}${anyM ? `, ${S.FwT} or ${S.FhT}` : ` or ${S.FwT}`}` : ''}. The slip surface lies at its bottom, z is the height over which the layer is exposed in the slope face (at most down to the toe${berms ? ', with berms within one part of the slope' : ''}).${same ? ' The same soil in several layers counts as one.' : ''}${rows.some((r) => withC(r) && r.case === 'm') ? ' With the seepage line below the surface z = h_S.' : ''}`,
    ));
  }
  // Mit Bermen: jeder Böschungsteil für sich, mit seiner Neigung und seinem Wasser (row.parts)
  const level = Boolean(water && g.water.kind === 'level' && finite(g.water.depth));
  const yw = level ? f.input(Math.round((g.H - g.water.depth) * 1e9) / 1e9) : null;
  const split = berms && rows.some((r) => partGroups(r, withC(r)).length > 1);
  if (berms) {
    const angles = g.parts.map((p) => plainNum(p.beta));
    const same = angles.every((a) => a === angles[0]);
    const rule = same
      ? tx(`Alle Teile der Böschung haben dieselbe Neigung β = ${angles[0]}°.`,
        `All parts of the slope have the same inclination β = ${angles[0]}°.`)
      : tx(`Mit Bermen ist jeder Teil der Böschung ein eigener Hang: Er zählt mit seiner eigenen Neigung${level ? ' und seinem eigenen Wasser' : ''}.`,
        `With berms each part of the slope is a slope of its own: it counts with its own inclination${level ? ' and its own water' : ''}.`);
    const wetRule = level ? ` ${tx(`Wasser zählt in einem Teil, wenn der Spiegel (y_w = ${yw} m über dem Fuss) höher liegt als das untere Ende des Bodens in diesem Teil.`,
      `Water counts in a part if the water level (y_w = ${yw} m above the toe) lies higher than the lower end of the soil in this part.`)}` : '';
    const index = split ? ` ${tx('T1 im Index heisst Teil 1.', 'P1 in the index means part 1.')}` : '';
    body += given(`${rule}${wetRule}${index}`);
  }
  const shownF = new Map();
  // Schicht r mit Bermen: Bodenwerte, dann je Teil (gleiche zusammen) Höhenbereich, Neigung, Wasser und das F, das dort zählt
  const bermRow = (r) => {
    const phi = f.soil(r.phi);
    const gam = plainNum(r.gamma);
    const P = S.phiT;
    const coh = withC(r);
    const soil = `${P} = ${phi}°, γ = ${gam} kN/m³${coh ? `, ${S.cT} = ${f.soil(r.c)} kN/m²` : ''}`;
    // Unterkante des Bodens (gleicher Boden darunter zählt mit), wenn sie in der Böschungsfläche liegt: Daher stammen die Höhen in den Teilen
    let k = g.layers.findIndex((l) => l.nr === r.nr);
    while (k >= 0 && k + 1 < g.layers.length && ['phi', 'gamma', 'c'].every((key) => g.layers[k + 1][key] === g.layers[k][key])) k++;
    const low = k >= 0 && finite(g.layers[k].yBottom) && g.layers[k].yBottom > 1e-9 ? g.layers[k].yBottom : null;
    const lowText = low === null ? '' : `${f.input(g.H)} − ${f.input(g.H - low)} = ${f.input(low)} m`;
    let out = multi ? sub(tx(`Schicht ${r.nr}: ${soil}${low === null ? '' : `, Unterkante ${lowText} über dem Fuss`}`, `Layer ${r.nr}: ${soil}${low === null ? '' : `, bottom ${lowText} above the toe`}`))
      : given(tx(`Schicht ${r.nr} an der Böschungsfläche: ${soil}.`, `Layer ${r.nr} at the slope face: ${soil}.`));
    let mText = null;
    if (r.case === 'm' && finite(r.m)) {
      const mi = mInputs(g, r.m, r.z);
      mText = f.ratio(r.m);
      if (mi) {
        const [h1, dd] = [f.input(mi.h1), f.input(mi.d)];
        const calc = (Number(h1) - Number(dd)) / Number(h1);
        out += eq(mi.raw < 0
          ? line('m', '', `\\max\\left(0,\\ \\dfrac{${h1} - ${dd}}{${h1}}\\right)`, mText, '', Math.max(0, calc), false)
          : line('m', '', `\\dfrac{${h1} - ${dd}}{${h1}}`, mText, '', calc, false));
      } else out += eq(`m = ${mText}`);
    }
    const groups = partGroups(r, coh);
    for (const p of groups) {
      const [de, en] = slopePartNames(p.nrs);
      const range = (to, and) => p.list.map((q) => `${f.input(q.y0)} ${to} ${f.input(q.y1)}`).join(` ${and} `);
      const rb = plainNum(p.beta);
      const angle = p.nrs.map((n) => partAngleName(n - 1)).join(' = ');
      const zDe = coh ? `, z = ${f.input(p.z)} m` : '';
      const low = p.list.map((q) => f.input(q.y0));
      // waagrechter Spiegel gegen das untere Ende des Bodens im Teil
      const what = !level ? (water ? tx(` Es zählt ${p.case === 'm' ? S.FhT : S.FwT}.`, ` ${p.case === 'm' ? S.FhT : S.FwT} counts.`) : '') : p.case === 'wet'
        ? tx(` Der Spiegel liegt höher als ${low.join(' m und ')} m: Es zählt ${S.FwT}.`, ` The water level lies higher than ${low.join(' m and ')} m: ${S.FwT} counts.`)
        : tx(` Der Spiegel liegt nicht höher als ${low.join(' m und ')} m: trocken, es zählt ${S.trT}.`, ` The water level does not lie higher than ${low.join(' m and ')} m: dry, ${S.trT} counts.`);
      const cap = en.charAt(0).toUpperCase() + en.slice(1);
      out += given(tx(`${de}, Boden von ${range('bis', 'und')} m über dem Fuss: ${angle} = ${rb}°${zDe}.`, `${cap}, soil from ${range('to', 'and')} m above the toe: ${angle} = ${rb}°${zDe}.`) + what);
      const idx = `${multi ? `,${r.nr}` : ''}${groups.length > 1 ? `,\\text{${p.nrs.map((n) => `${L('T', 'P')}${n}`).join('+')}}` : ''}`;
      const frac = `\\dfrac{\\tan ${phi}^\\circ}{\\tan ${rb}^\\circ}`;
      const base = tanD(phi) / tanD(rb);
      let name;
      let value;
      if (p.case === 'wet') {
        [name, value] = [`F_{w${idx}${S.fd}}`, f.safe(p.Fwet)];
        out += eq(line(name, '', `\\dfrac{${gam} - ${gw}}{${gam}} \\cdot ${frac}`, value, '', ((Number(gam) - Number(gw)) / Number(gam)) * base, false));
      } else if (p.case === 'm') {
        [name, value] = [`F_{h${idx}${S.fd}}`, f.safe(p.Fm)];
        out += eq(line(name, '', `\\left(1 - ${mText} \\cdot \\dfrac{${gw}}{${gam}}\\right) \\cdot ${frac}`, value, '', (1 - (Number(mText) * Number(gw)) / Number(gam)) * base, false));
      } else {
        [name, value] = [`F_{\\text{${S.tr}}${idx}${S.fd}}`, f.safe(p.Fdry)];
        out += eq(line(name, '', frac, value, '', base, false));
      }
      if (coh) {
        const [c, z] = [f.soil(r.c), f.input(p.z)];
        const fc = f.safe(p.Fc);
        out += eq(line(Fcc(idx), '', `${value} + \\dfrac{${c}}{${gam} \\cdot ${z} \\cdot \\sin ${rb}^\\circ \\cdot \\cos ${rb}^\\circ}`, fc, '', Number(value) + Number(c) / (Number(gam) * Number(z) * sinD(rb) * cosD(rb)), false));
        [name, value] = [Fcc(idx), fc];
      }
      if (p.nrs.includes(r.part)) shownF.set(`c${r.nr}`, [name, value]);
    }
    return out;
  };
  for (const r of rows) {
    if (berms) {
      body += bermRow(r);
      continue;
    }
    const idx = multi ? `,${r.nr}` : '';
    const phi = f.soil(r.phi);
    const gam = plainNum(r.gamma);
    const rb = finite(r.beta) ? plainNum(r.beta) : beta;
    const P = S.phiT;
    const counts = r.case && CASE_TEXT[r.case] && (water || r.case !== 'dry') ? ` – ${L('zählt', 'counts')}: ${CASE_TEXT[r.case]()}` : '';
    const coh = withC(r) ? `, ${S.cT} = ${f.soil(r.c)} kN/m², z = ${f.input(r.z)} m` : '';
    if (multi) body += sub(tx(`Schicht ${r.nr}: ${P} = ${phi}°, γ = ${gam} kN/m³${coh}${counts}`, `Layer ${r.nr}: ${P} = ${phi}°, γ = ${gam} kN/m³${coh}${counts}`));
    else body += given(tx(`Schicht ${r.nr} an der Böschungsfläche: ${P} = ${phi}°, γ = ${gam} kN/m³${coh}, β = ${rb}°.`, `Layer ${r.nr} at the slope face: ${P} = ${phi}°, γ = ${gam} kN/m³${coh}, β = ${rb}°.`));
    const frac = `\\dfrac{\\tan ${phi}^\\circ}{\\tan ${rb}^\\circ}`;
    const base = tanD(phi) / tanD(rb);
    const fd = f.safe(r.Fdry);
    shownF.set(`dry${r.nr}`, [`F_{\\text{${S.tr}}${idx}${S.fd}}`, fd]);
    body += eq(line(`F_{\\text{${S.tr}}${idx}${S.fd}}`, '', frac, fd, '', base, false));
    if (water && finite(r.Fwet)) {
      const fw = f.safe(r.Fwet);
      shownF.set(`wet${r.nr}`, [`F_{w${idx}${S.fd}}`, fw]);
      body += eq(line(`F_{w${idx}${S.fd}}`, '', `\\dfrac{${gam} - ${gw}}{${gam}} \\cdot ${frac}`, fw, '', ((Number(gam) - Number(gw)) / Number(gam)) * base, false));
    }
    if (r.m !== null && r.m !== undefined && finite(r.m) && finite(r.Fm)) {
      const mi = mInputs(g, r.m, r.z);
      const m = f.ratio(r.m);
      if (mi) {
        const h1 = f.input(mi.h1);
        const dd = f.input(mi.d);
        const calc = (Number(h1) - Number(dd)) / Number(h1);
        body += eq(mi.raw < 0
          ? line('m', '', `\\max\\left(0,\\ \\dfrac{${h1} - ${dd}}{${h1}}\\right)`, m, '', Math.max(0, calc), false)
          : line('m', '', `\\dfrac{${h1} - ${dd}}{${h1}}`, m, '', calc, false));
      } else {
        body += eq(`m = ${m}`);
      }
      const fm = f.safe(r.Fm);
      shownF.set(`m${r.nr}`, [`F_{h${idx}${S.fd}}`, fm]);
      body += eq(line(`F_{h${idx}${S.fd}}`, '', `\\left(1 - ${m} \\cdot \\dfrac{${gw}}{${gam}}\\right) \\cdot ${frac}`, fm, '', (1 - (Number(m) * Number(gw)) / Number(gam)) * base, false));
    }
    if (withC(r)) {
      // F des zählenden Falls mit den gezeigten Stellen, dazu der Anteil der Kohäsion
      const F0 = (shownF.get(`${r.case}${r.nr}`) || [])[1] || f.safe(r.F);
      const c = f.soil(r.c);
      const z = f.input(r.z);
      const fc = f.safe(r.Fc);
      shownF.set(`c${r.nr}`, [Fcc(idx), fc]);
      body += eq(line(Fcc(idx), '', `${F0} + \\dfrac{${c}}{${gam} \\cdot ${z} \\cdot \\sin ${rb}^\\circ \\cdot \\cos ${rb}^\\circ}`, fc, '', Number(F0) + Number(c) / (Number(gam) * Number(z) * sinD(rb) * cosD(rb)), false));
    }
  }
  const gov = inf.governing;
  const ref = shownF.get(`c${gov.nr}`) || shownF.get(`${gov.case}${gov.nr}`);
  const Finf = f.safe(gov.F);
  const Fi = `F_{\\infty${S.fd}}`;
  // doppelt unterstrichen nur, wenn F∞ zum Urteil zählt (Schicht ohne Kohäsion)
  const govRow = rows.find((r) => r.nr === gov.nr) || gov;
  const FinfTex = finite(govRow.c) && govRow.c > 0 ? Finf : underlined(Finf);
  body += (FinfTex === Finf ? givenRes : res)(ref ? `${Fi} = ${ref[0]} = ${FinfTex}` : `${Fi} = ${FinfTex}`);
  const caseText = (CASE_TEXT[gov.case] || CASE_TEXT.dry)();
  // Schichten ohne Kohäsion (c = 0) zählen zum Urteil (Entscheid vom 21.12.2026); mixed: dazu Schichten mit Kohäsion,
  // deren F∞ nur Überschlag bleibt
  const counted = rows.filter((r) => !(finite(r.c) && r.c > 0));
  const mixed = counted.length > 0 && counted.length < rows.length;
  // mit Bermen der Teil mit dem kleinsten F, wenn sich die Teile unterscheiden (gov.parts; wie Kopfzeile und Karte)
  const [atDe, atEn] = slopePartNames(gov.parts);
  let reason;
  if (multi) {
    // je Schicht steht oben, welcher Fall zählt; hier nur, wie er gewählt wird und welche Schicht massgebend ist
    let rule = '';
    if (level && !berms) rule = tx('Wasser zählt für eine Schicht, wenn der Spiegel ihren Teil der Böschungsfläche erreicht. ', 'Water counts for a layer if the water level reaches its part of the slope face. ');
    // Den Anteil m bekommt der Boden der obersten Schicht nur, wenn seine Unterkante in der Böschungsfläche liegt (anyM)
    else if (water && g.water.kind === 'parallel') rule = !anyM && !(finite(g.water.depth) && g.water.depth > EPS)
      ? tx('Bei Hangwasser bis OK Gelände (d = 0) zählt F_w. ', 'With seepage up to the ground surface (d = 0) F_w counts. ')
      : !anyM
      ? tx('Bei Hangwasser zählt F_w (Wasser bis OK Gelände, sichere Seite). ', 'With seepage parallel to the slope F_w counts (water up to the ground surface, safe side). ')
      : finite(g.water.depth) && g.water.depth > EPS
        ? tx('Für den Boden der obersten Schicht zählt F_h: Seine Gleitfläche liegt in der Tiefe h_S, und die obersten d Meter darüber sind trocken. Für die Schichten darunter zählt F_w (Wasser bis OK Gelände, sichere Seite). ', 'For the soil of the top layer F_h counts: its slip surface lies at the depth h_S, and the top d metres above it are dry. For the layers below F_w counts (water up to the ground surface, safe side). ') + (berms ? tx('F_h rechnet in jedem Teil mit der ganzen Tiefe h_S, auch wo dieser Boden weniger hoch ansteht (sichere Seite). ', 'F_h uses the whole depth h_S in every part, also where this soil is exposed over less height (safe side). ') : '')
        : tx('Bei Hangwasser bis OK Gelände (d = 0) ist m = 1: Für den Boden der obersten Schicht gibt auch der Fall mit Flurabstand F mit Wasser bis OK Gelände, für die übrigen zählt F_w. ', 'With seepage up to the ground surface (d = 0) m = 1: for the soil of the top layer the case with the seepage line below the surface also gives F with water up to the surface, for the others F_w counts. ');
    if (mixed) {
      const nrs = counted.map((r) => r.nr);
      const de = nrs.length > 1 ? `die Schichten ${nrs.slice(0, -1).join(', ')} und ${nrs[nrs.length - 1]}` : `Schicht ${nrs[0]}`;
      const en = nrs.length > 1 ? `layers ${nrs.slice(0, -1).join(', ')} and ${nrs[nrs.length - 1]}` : `layer ${nrs[0]}`;
      reason = `${rule}${tx(`Ohne Kohäsion ${nrs.length > 1 ? 'sind' : 'ist'} hier ${de}. Massgebend ist die Schicht ohne Kohäsion mit dem kleinsten F: Schicht ${gov.nr}${atDe ? `, ${atDe}` : ''} (${caseText}).`,
        `Without cohesion here: ${en}. The layer without cohesion with the smallest F governs: layer ${gov.nr}${atEn ? `, ${atEn}` : ''} (${caseText}).`)}`;
    } else {
      reason = `${rule}${tx(`Massgebend ist die Schicht mit dem kleinsten F: Schicht ${gov.nr}${atDe ? `, ${atDe}` : ''} (${caseText}).`, `The layer with the smallest F governs: layer ${gov.nr}${atEn ? `, ${atEn}` : ''} (${caseText}).`)}`;
    }
  // F_h gibt es nur, wenn die Unterkante der obersten Schicht in der Böschungsfläche liegt – dann liegt auch die nächste Schicht
  // dort (multi); hier steht nur eine Schicht in der Fläche (Entscheid vom 21.12.2026)
  } else if (level && atDe) reason = tx(`Massgebend ist ${gov.parts.length > 1 ? 'das kleinste F' : 'der Teil mit dem kleinsten F'}: ${atDe} (${caseText}).`, `The ${gov.parts.length > 1 ? 'smallest F' : 'part with the smallest F'} governs: ${atEn} (${caseText}).`);
  else if (gov.case === 'wet' && g.water && g.water.kind === 'parallel' && finite(g.water.depth) && g.water.depth > EPS) reason = tx('Hangwasser mit Flurabstand d, aber nur eine Schicht in der Böschungsfläche: Es zählt F_w (Wasser bis OK Gelände), auf der sicheren Seite. Mit dem trockenen Boden über dem Wasser rechnet der Überschlag nur, wenn eine Schichtgrenze in der Böschungsfläche die Tiefe der Gleitfläche vorgibt.', 'Seepage line at a depth d, but only one layer in the slope face: F_w (water up to the ground surface) counts, on the safe side. The estimate takes the dry soil above the water into account only if a layer boundary in the slope face sets the depth of the slip surface.');
  else if (gov.case === 'wet') reason = tx(`Das Wasser erreicht die Böschung: massgebend ist F mit Strömung parallel zum Hang (${S.FwT}).`, `The water reaches the slope face: F with seepage parallel to the slope governs (${S.FwT}).`);
  else if (water) reason = tx(`Das Wasser erreicht die Böschung nicht: massgebend ist ${S.trT}.`, `The water does not reach the slope face: ${S.trT} governs.`);
  else reason = finite(govRow.c) && govRow.c > 0
    ? tx(`Es gibt kein Wasser am Hang: Der Reibungsanteil ist darum ${S.trT}.`, `There is no water at the slope: the friction part is therefore ${S.trT}.`)
    : tx(`Es gibt kein Wasser am Hang: Darum zählt ${S.trT}.`, `There is no water at the slope: therefore ${S.trT} applies.`);
  if (!multi && !level && atDe) reason += ` ${tx(`Das kleinste F gibt ${atDe}.`, `The smallest F comes from ${atEn}.`)}`;
  body += given(reason);
  const anyC = rows.some((r) => finite(r.c) && r.c > 0);
  if (gov.counts) {
    // F∞ einer Schicht ohne Kohäsion zählt zum Urteil (Entscheid vom 21.12.2026, Frage 9 der Prüfrunde 26-12)
    body += given(tx(
      `Für Schichten ohne Kohäsion (c = 0) zählt F∞ zum Urteil: Eine solche Schicht kann dicht unter der Oberfläche abrutschen, auch mit einem Gleitkörper, der schmaler ist als jeder Kreis der Suche.${mixed ? ' F∞ einer Schicht mit Kohäsion ist nur ein Überschlag und zählt nicht.' : ''}`,
      `For layers without cohesion (c = 0) F∞ counts in the verdict: such a layer can slide just below the surface, even with a sliding body narrower than any circle searched.${mixed ? ' F∞ of a layer with cohesion is only an estimate and does not count.' : ''}`,
    ));
  } else if (anyC) {
    const low = finite(gov.F) && gov.F < 1;
    body += given(tx(
      `Mit Kohäsion ist F∞ nur ein Überschlag und zählt nicht zum Urteil: Eine waagrechte Schicht ist in der Böschung kurz, die Formel lässt aber den Halt an ihren Enden weg. F∞ ist darum meist deutlich zu klein (sichere Seite). Der Gleitkreis rechnet mit den Enden.${low ? ' So kann der Überschlag unter 1 liegen, obwohl die Böschung hält.' : ''}`,
      `With cohesion F∞ is only an estimate and does not count in the verdict: a horizontal layer is short within the slope, but the formula leaves out the support at its ends. F∞ is therefore usually clearly too low (safe side). The slip circle includes the ends.${low ? ' So the estimate can lie below 1 although the slope holds.' : ''}`,
    ));
  }
  if (ctx.explain) {
    body += why(tx('Woher kommt F = tan φ / tan β?', 'Where does F = tan φ / tan β come from?'), [
      tx('Eine Scheibe mit dem Gewicht G liegt auf der Gleitfläche mit der Neigung β: Normalkraft N = G · cos β, treibende Kraft T = G · sin β, Reibung N · tan φ. Reibung geteilt durch T ergibt tan φ / tan β – unabhängig von der Tiefe.',
        'A slice of weight G rests on the slip surface inclined at β: normal force N = G · cos β, driving force T = G · sin β, friction N · tan φ. Friction divided by T gives tan φ / tan β – independent of the depth.'),
      water ? tx('Strömt Wasser parallel zum Hang, mindert der Porenwasserdruck die Normalkraft: Statt γ zählt nur γ − γ_w (Gewicht unter Auftrieb), die treibende Kraft bleibt mit γ. Darum der Faktor (γ − γ_w)/γ.',
        'If water flows parallel to the slope, the pore pressure reduces the normal force: only γ − γ_w (buoyant weight) counts instead of γ, while the driving force stays with γ. Hence the factor (γ − γ_w)/γ.') : '',
    ]);
    if (berms) {
      body += why(tx('Warum jeder Teil für sich?', 'Why each part on its own?'), [
        tx('Der Überschlag denkt sich einen langen Hang mit einer einzigen Neigung. Mit Bermen ist jeder Teil ein eigener kurzer Hang, der für sich abrutschen kann: Es zählt der Teil mit dem kleinsten F. Je steiler er ist, desto kleiner tan φ / tan β; mit Wasser kann aber auch ein flacherer Teil das kleinere F haben. Die Bermen selbst kennt der Überschlag nicht – ihr Nutzen zeigt sich erst im Gleitkreis.',
          'The estimate imagines a long slope with a single inclination. With berms each part is a short slope of its own that can slide by itself: the part with the smallest F counts. The steeper it is, the smaller tan φ / tan β; with water, however, a flatter part can also have the smaller F. The estimate does not know the berms themselves – their benefit only shows in the slip circle.'),
      ]);
    }
    if (anyC) {
      body += why(tx('Was bringt die Kohäsion?', 'What does cohesion add?'), [
        tx(`Auf 1 m Länge der Gleitfläche hält die Kohäsion mit ${S.cT}, das Gewicht treibt mit γ · z · sin β · cos β. Das Gewicht wächst mit der Tiefe z, die Kohäsion nicht: Je tiefer die Gleitfläche liegt, desto weniger bringt ${S.cT}. Darum liegt sie im Überschlag so tief wie möglich, an der Unterkante der Schicht.`,
          `Over 1 m length of the slip surface cohesion resists with ${S.cT}, the weight drives with γ · z · sin β · cos β. The weight grows with the depth z, cohesion does not: the deeper the slip surface, the less ${S.cT} adds. In the estimate it therefore lies as deep as possible, at the bottom of the layer.`),
      ]);
    }
  }
  addStep(ctx, title, body);
}

// ---------- Starrkörper mit ebener Gleitfuge ----------

// Teilflächen des Keils je Schicht (waagrechte Streifen): Der Keil ist das Dreieck Fuss – Kante – Austritt auf der
// Krone; seine Breite wächst linear mit der Höhe. Nur zur Anzeige; passt die Summe nicht zu w.G, entfällt sie.
function wedgeBands(g, w) {
  const toe = g.toe || { x: -g.L, y: 0 };
  const crest = g.crest || { x: 0, y: g.H };
  if (!w.exit || Math.abs(w.exit.y - g.H) > 1e-6 || Math.abs(crest.y - g.H) > 1e-6 || Math.abs(toe.y) > 1e-6) return null;
  const bK = w.exit.x - crest.x;
  if (!(bK > EPS) || !(g.H > EPS)) return null;
  const width = (y) => (bK * y) / g.H;
  const bands = [];
  for (const layer of g.layers || []) {
    const hi = Math.min(g.H, layer.yTop);
    const lo = Math.max(0, finite(layer.yBottom) ? layer.yBottom : -Infinity);
    if (hi - lo <= 1e-9) continue;
    const bo = width(hi);
    const bu = width(lo);
    const A = ((bo + bu) / 2) * (hi - lo);
    bands.push({ nr: layer.nr, gamma: layer.gamma, h: hi - lo, bo, bu, A, G: layer.gamma * A });
  }
  const sum = bands.reduce((s, b) => s + b.G, 0);
  if (!bands.length || Math.abs(sum - w.G) > 0.005 * Math.max(1, Math.abs(w.G))) return null;
  return { bK, bands };
}

// Mit Bermen ist der Keil kein Dreieck: Streifen zwischen Schichtgrenzen und Bermenhöhen vom Fuss bis zum Austritt
// y_e. Breite auf der Höhe y waagrecht von der Böschungsfläche des Teils bis zur Fuge x_F(y) = −L + y / tan θ; in
// einem Streifen linear (Trapez), an einer Berme springt sie um deren Breite. Nur zur Anzeige; passt die Summe nicht
// zu w.G, entfällt sie. Streifen von oben nach unten wie die Schichten.
function wedgeBandsBerms(g, w) {
  if (!bermsOf(g).length || !w.exit || !finite(w.exit.y) || !finite(w.theta) || !(w.theta > 0) || !finite(g.L)) return null;
  const ye = Math.min(g.H, w.exit.y);
  const tt = tanD(w.theta);
  const plane = (y) => -g.L + y / tt;
  const bands = [];
  for (const p of g.parts) {
    const top = Math.min(p.y1, ye);
    if (top - p.y0 <= 1e-9) continue;
    const face = (y) => p.x0 + (y - p.y0) * p.n;
    for (const layer of g.layers || []) {
      const hi = Math.min(top, layer.yTop);
      const lo = Math.max(p.y0, finite(layer.yBottom) ? layer.yBottom : -Infinity);
      if (hi - lo <= 1e-9) continue;
      const bo = Math.max(0, plane(hi) - face(hi));
      const bu = Math.max(0, plane(lo) - face(lo));
      const A = ((bo + bu) / 2) * (hi - lo);
      bands.push({ nr: layer.nr, part: p.nr, lo, hi, gamma: layer.gamma, h: hi - lo, bo, bu, A, G: layer.gamma * A });
    }
  }
  bands.sort((a, b) => b.hi - a.hi);
  const sum = bands.reduce((s, b) => s + b.G, 0);
  if (!bands.length || Math.abs(sum - w.G) > 0.005 * Math.max(1, Math.abs(w.G))) return null;
  return { bands };
}

// Breite der Auflast über dem Keil (zwischen Kante und Austritt), wenn sie P erklärt
function wedgeLoad(g, w) {
  const load = g.load;
  if (!load || !finite(load.q) || !(load.q > 0) || !w.exit) return null;
  const crestX = g.crest ? g.crest.x : 0;
  const x2 = finite(load.x2) ? load.x2 : Infinity;
  const from = Math.max(load.x1, crestX);
  const to = Math.min(x2, w.exit.x);
  const bP = Math.max(0, to - from);
  return Math.abs(load.q * bP - w.P) <= 1e-6 * Math.max(1, Math.abs(w.P)) ? { q: load.q, bP, from, to } : null;
}

function wedgeSteps(ctx, sl) {
  const w = sl.wedge;
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  if (!w || !finite(w.F) || !finite(w.theta)) {
    hintStep(ctx, L('Ebene Gleitfuge durch den Fuss', 'Planar slip surface through the toe'), tx(
      'Für diese Eingaben gibt es keine gültige ebene Gleitfuge durch den Fuss.',
      'For this input there is no valid planar slip surface through the toe.',
    ));
    return;
  }
  const theta = f.theta(w.theta);
  const H = f.input(g.H);
  const hasP = finite(w.P) && Math.abs(w.P) > EPS;
  const hasU = finite(w.U) && Math.abs(w.U) > EPS;
  const berms = bermsOf(g).length > 0;
  // 1 Lasten und Kräfte
  let body = berms
    ? note(tx(
      'Ein Erdkeil gleitet als starrer Körper auf einer ebenen Fuge durch den Böschungsfuss. Die Fuge endet oben dort, wo sie das Gelände zuerst trifft: auf der Krone oder auf einer Berme. Steiler als der unterste Teil (β) kann sie nicht sein, sonst läge sie über dem Gelände. Probiert werden viele Neigungen θ; massgebend ist die mit der kleinsten Sicherheit.',
      'A soil wedge slides as a rigid body on a planar surface through the toe of the slope. The surface ends at the top where it first meets the ground: on the crest or on a berm. It cannot be steeper than the lowest part (β), otherwise it would lie above the ground. Many inclinations θ are tried; the one with the smallest factor of safety governs.',
    ))
    : note(tx(
      'Ein Erdkeil gleitet als starrer Körper auf einer ebenen Fuge durch den Böschungsfuss. Die Fuge endet oben auf der Krone. Probiert werden viele Neigungen θ; massgebend ist die mit der kleinsten Sicherheit.',
      'A soil wedge slides as a rigid body on a planar surface through the toe of the slope. The surface ends at the top on the crest. Many inclinations θ are tried; the one with the smallest factor of safety governs.',
    ));
  // Austritt: auf der Krone (wie ohne Bermen), auf einer Berme oder an einem flacheren Teil der Böschung darüber
  const place = berms && !w.atLimit ? groundPlace(g, w.exit) : null;
  const ex = w.exit ? htmlNum(f.len(w.exit.x)) : '';
  let exitText;
  if (place && place.kind === 'berm') {
    const k = place.berm.nr;
    exitText = tx(`die Fuge endet oben auf der Berme ${k}, bei x = ${ex} m und y_e = z_${k} = ${f.input(place.berm.y)} m.`, `the surface ends at the top on berm ${k} at x = ${ex} m and y_e = z_${k} = ${f.input(place.berm.y)} m.`);
  } else if (place && place.kind === 'face') {
    const nr = place.part ? ` ${place.part.nr}` : '';
    exitText = tx(`die Fuge endet oben an der Böschungsfläche von Teil${nr}, bei x = ${ex} m und y_e = ${f.len(w.exit.y)} m.`, `the surface ends at the top on the face of part${nr} at x = ${ex} m and y_e = ${f.len(w.exit.y)} m.`);
  } else {
    exitText = tx(`die Fuge endet oben auf der Krone bei x = ${f.len(w.exit.x)} m.`, `the surface ends at the top on the crest at x = ${f.len(w.exit.x)} m.`);
  }
  body += given(w.atLimit
    ? tx(`Kleinste Sicherheit am Rand θ → β = ${theta}° (Neigungen von der flachsten Fuge bis β abgetastet, dann verfeinert).`,
      `Smallest factor of safety at the limit θ → β = ${theta}° (inclinations from the flattest surface up to β scanned, then refined).`)
    : `${tx(`Kleinste Sicherheit bei θ = ${theta}° (Neigungen von der flachsten Fuge bis β abgetastet, dann verfeinert); `,
      `Smallest factor of safety at θ = ${theta}° (inclinations from the flattest surface up to β scanned, then refined); `)}${exitText}`);
  if (w.atLimit) {
    limitWedgeSteps(ctx, sl, body);
    return;
  }
  const onCrest = w.exit && Math.abs(w.exit.y - g.H) < 1e-6 && (!g.toe || Math.abs(g.toe.y) < 1e-6);
  const l = f.len(w.l);
  if (onCrest) {
    body += eq(line('l', '\\dfrac{H}{\\sin\\theta}', `\\dfrac{${H}}{\\sin ${theta}^\\circ}`, l, 'm', Number(H) / sinD(theta), false));
    const len = f.len(g.L);
    if (w.exit.x > EPS) body += eq(line(`x_{\\text{${L('Krone', 'crest')}}}`, '\\dfrac{H}{\\tan\\theta} - L', `\\dfrac{${H}}{\\tan ${theta}^\\circ} - ${len}`, midText(w.exit.x, 2), 'm', Number(H) / tanD(theta) - Number(len), false));
  } else if (place && finite(w.exit.y)) {
    // Austritt unter der Krone: Länge bis zur Höhe y_e des Austritts
    const ye = place.kind === 'berm' ? f.input(place.berm.y) : f.len(w.exit.y);
    body += eq(line('l', '\\dfrac{y_e}{\\sin\\theta}', `\\dfrac{${ye}}{\\sin ${theta}^\\circ}`, l, 'm', Number(ye) / sinD(theta), false));
  } else {
    body += eq(`l = ${l}${unit('m')}`);
  }
  const bands = berms ? null : wedgeBands(g, w);
  const bermBands = berms ? wedgeBandsBerms(g, w) : null;
  const G = f.force(w.G);
  if (bermBands) {
    body += given(tx(
      'Der Keil reicht vom Fuss bis zum oberen Ende der Fuge. Seine Breite – waagrecht von der Böschungsfläche bis zur Fuge – ändert sich linear mit der Höhe und springt an jeder Berme um deren Breite. In Streifen zwischen Schichtgrenzen und Bermen ergibt das Trapeze.',
      'The wedge reaches from the toe to the upper end of the surface. Its width – horizontally from the slope face to the surface – changes linearly with height and jumps by the berm width at each berm. In strips between layer boundaries and berms this gives trapezoids.',
    ));
    body += eq(`b(y) = \\text{${L('x der Fuge', 'x of the surface')}} - \\text{${L('x der Böschung', 'x of the slope')}},\\qquad \\text{${L('x der Fuge', 'x of the surface')}} = \\dfrac{y}{\\tan\\theta} - L`);
    const terms = [];
    const rows = bermBands.bands.map((b) => {
      const Gi = f.force(b.G);
      terms.push(Gi);
      return `<tr>${td(b.nr, false)}${td(`${htmlNum(f.len(b.lo))} – ${htmlNum(f.len(b.hi))}`)}${td(f.len(b.h))}${td(f.len(b.bo))}${td(f.len(b.bu))}${td(f.len(b.A))}${td(plainNum(b.gamma))}${td(Gi)}</tr>`;
    });
    body += tableHtml('gb-sol-wedge-bands', [th(escapeHtml(L('Schicht', 'Layer')), false), th('y'), th('h'), th(escapeHtml(L('b oben', 'b top'))), th(escapeHtml(L('b unten', 'b bottom'))), th(escapeHtml(L('Fläche', 'Area'))), th('γ'), th(`G<sub>i</sub> = γ · ${escapeHtml(L('Fläche', 'area'))}`)], rows);
    body += unitsLine(tx('y Höhe über dem Fuss; y, h, b in m; Fläche in m²; γ in kN/m³; G in kN/m', 'y height above the toe; y, h, b in m; area in m²; γ in kN/m³; G in kN/m'));
    const sum = sumOf(terms);
    body += eq(line('G', '\\sum G_i', sum.tex, G, 'kN/m', sum.calc, false));
  } else if (bands && bands.bands.length === 1) {
    const b = bands.bands[0];
    const bK = midText(bands.bK, 2); // eine Stelle mehr: G ging mit 4.88 nicht auf (292.80 statt 293.06)
    const gam = plainNum(b.gamma);
    body += eq(`${S.bK} = x_{\\text{${L('Krone', 'crest')}}} = ${bK}${unit('m')}`);
    body += eq(line('G', `\\gamma \\cdot \\dfrac{${S.bK} \\cdot H}{2}`, `${gam} \\cdot \\dfrac{${bK} \\cdot ${H}}{2}`, G, 'kN/m', (Number(gam) * Number(bK) * Number(H)) / 2, false));
  } else if (bands) {
    body += given(tx(
      `Der Keil ist ein Dreieck mit der Breite ${S.bKt} = ${f.len(bands.bK)} m auf der Krone; seine Breite wächst linear mit der Höhe. Je Schicht ergibt das ein Trapez.`,
      `The wedge is a triangle of width ${S.bKt} = ${f.len(bands.bK)} m on the crest; its width grows linearly with height. Each layer gives a trapezoid.`,
    ));
    body += eq(`b(y) = ${S.bK} \\cdot \\dfrac{y}{H}`);
    const terms = [];
    const rows = bands.bands.map((b) => {
      const Gi = f.force(b.G);
      terms.push(Gi);
      return `<tr>${td(b.nr, false)}${td(f.len(b.h))}${td(f.len(b.bo))}${td(f.len(b.bu))}${td(f.len(b.A))}${td(plainNum(b.gamma))}${td(Gi)}</tr>`;
    });
    body += tableHtml('gb-sol-wedge-bands', [th(escapeHtml(L('Schicht', 'Layer')), false), th('h'), th(escapeHtml(L('b oben', 'b top'))), th(escapeHtml(L('b unten', 'b bottom'))), th(escapeHtml(L('Fläche', 'Area'))), th('γ'), th(`G<sub>i</sub> = γ · ${escapeHtml(L('Fläche', 'area'))}`)], rows);
    body += unitsLine(tx('h, b in m; Fläche in m²; γ in kN/m³; G in kN/m', 'h, b in m; area in m²; γ in kN/m³; G in kN/m'));
    const sum = sumOf(terms);
    body += eq(line('G', '\\sum G_i', sum.tex, G, 'kN/m', sum.calc, false));
  } else {
    body += eq(`G = ${G}${unit('kN/m')}`);
    body += given(tx('G ist das Gewicht des Keils, Summe über die Lamellen der Fuge.', 'G is the weight of the wedge, summed over the slices of the surface.'));
  }
  if (hasP) {
    const lp = wedgeLoad(g, w);
    const P = f.force(w.P);
    if (lp) {
      const bP = f.len(lp.bP);
      const qs = f.soil(lp.q); // mit Bemessungswerten q_d
      body += given(tx(`Auf dem Keil liegt die Auflast zwischen x = ${f.len(lp.from)} und ${f.len(lp.to)} m, also auf b_P = ${bP} m.`, `The surcharge between x = ${f.len(lp.from)} and ${f.len(lp.to)} m lies on the wedge, i.e. over b_P = ${bP} m.`));
      body += eq(line('P', `${S.q} \\cdot ${S.bP}`, `${qs} \\cdot ${bP}`, P, 'kN/m', Number(qs) * Number(bP), false));
    } else {
      body += eq(`P = ${P}${unit('kN/m')}`);
    }
  } else if (g.load && g.load.q > 0) {
    body += note(tx('Die Auflast liegt ganz hinter dem Keil: P = 0.', 'The surcharge lies entirely behind the wedge: P = 0.'));
  }
  if (hasU) {
    body += wedgeWaterHtml(ctx, g, w, theta);
  } else if (g.water) {
    body += note(tx('Die Fuge liegt über dem Wasser: U = 0.', 'The surface lies above the water: U = 0.'));
  }
  const Gs = G;
  const Ps = hasP ? f.force(w.P) : '0';
  const Us = hasU ? f.force(w.U) : '0';
  const load = hasP ? `(${Gs} + ${Ps})` : Gs;
  const loadSym = hasP ? '(G + P)' : 'G';
  const GP = Number(Gs) + Number(Ps);
  const N = f.force(w.N);
  const T = f.force(w.T);
  body += res(line('N', `${loadSym} \\cdot \\cos\\theta${hasU ? ' - U' : ''}`, `${load} \\cdot \\cos ${theta}^\\circ${hasU ? ` - ${Us}` : ''}`, N, 'kN/m', GP * cosD(theta) - Number(Us)));
  body += res(line('T', `${loadSym} \\cdot \\sin\\theta`, `${load} \\cdot \\sin ${theta}^\\circ`, T, 'kN/m', GP * sinD(theta)));
  if (ctx.explain) {
    body += why(hasP ? tx('Warum zerlegt man G + P?', 'Why are G + P resolved?') : tx('Warum zerlegt man G?', 'Why is G resolved?'), [
      tx('Die Last des Keils wirkt lotrecht. Der Teil senkrecht zur Fuge (N) drückt sie zusammen und weckt Reibung; der Teil entlang der Fuge (T) treibt den Keil nach unten.',
        'The load of the wedge acts vertically. The part perpendicular to the surface (N) presses it together and mobilises friction; the part along the surface (T) drives the wedge down.'),
    ]);
  }
  addStep(ctx, L('Ebene Gleitfuge: Lasten und Kräfte', 'Planar slip surface: loads and forces'), body);

  // 2 Widerstand und Sicherheit
  let body2 = wedgeResistIntro(ctx);
  const parts = Array.isArray(w.parts) ? w.parts.filter((p) => finite(p.R)) : [];
  const R = f.force(w.R);
  const RK = wedgeR(ctx);
  if (parts.length === 1) {
    const p = parts[0];
    const c = f.soil(p.c);
    const phi = f.soil(p.phi);
    const li = f.len(p.l);
    const Ni = f.force(p.N);
    // eine Zugkraft (N < 0) gibt keine Reibung
    const neg = p.N < 0;
    const calc = Number(c) * Number(li) + Math.max(0, Number(Ni)) * tanD(phi);
    body2 += res(neg
      ? line(RK, `${S.c} \\cdot l + \\max(0,\\ N) \\cdot \\tan${S.phi}`, `${c} \\cdot ${li} + 0 \\cdot \\tan ${phi}^\\circ`, R, 'kN/m', calc)
      : line(RK, `${S.c} \\cdot l + N \\cdot \\tan${S.phi}`, `${c} \\cdot ${li} + ${Ni} \\cdot \\tan ${phi}^\\circ`, R, 'kN/m', calc));
    if (neg) {
      const load = hasP ? '(G + P)' : 'G';
      body2 += given(tx(
        `Der Wasserdruck trägt den Anteil der Last senkrecht zur Fuge ganz (U ≥ ${load} · cos θ): Es bleibt keine Reibung.`,
        `The water pressure carries the whole part of the load perpendicular to the surface (U ≥ ${load} · cos θ): no friction remains.`));
    }
  } else if (parts.length > 1) {
    const terms = [];
    const rows = parts.map((p) => {
      const Ri = f.force(p.R);
      terms.push(Ri);
      return `<tr>${td(p.nr, false)}${td(f.len(p.l))}${td(f.soil(p.c))}${td(f.soil(p.phi))}${finite(p.W) ? td(f.force(p.W)) : ''}${finite(p.W) && hasU ? td(f.force(p.U)) : ''}${td(htmlNum(f.force(p.N)))}${td(htmlNum(Ri))}</tr>`;
    });
    const di = ctx.design ? 'd,' : '';
    const shares = parts.every((p) => finite(p.W));
    body2 += tableHtml('gb-sol-wedge-parts', [th(escapeHtml(L('Schicht', 'Layer')), false), th('l<sub>i</sub>'), th(`c<sub>${di}i</sub>`), th(`φ<sub>${di}i</sub>`), ...(shares ? [th('V<sub>i</sub>'), ...(hasU ? [th('U<sub>i</sub>')] : [])] : []), th('N<sub>i</sub>'), th('R<sub>i</sub>')], rows);
    const names = `V_i${hasU ? ', U_i' : ''}, N_i`;
    body2 += unitsLine(tx(
      `l in m, ${ctx.design ? 'c_d' : 'c'} in kN/m², ${ctx.design ? 'φ_d' : 'φ'} in °, ${names} und R_i in kN/m; N_i = V_i · cos θ${hasU ? ' − U_i' : ''}`,
      `l in m, ${ctx.design ? 'c_d' : 'c'} in kN/m², ${ctx.design ? 'φ_d' : 'φ'} in °, ${names} and R_i in kN/m; N_i = V_i · cos θ${hasU ? ' − U_i' : ''}`,
    ));
    body2 += given(tx(
      `V_i ist die Last des Keils senkrecht über dem Abschnitt i der Fuge${hasP ? ', Boden und Auflast' : ''} – nicht das Gewicht der Schicht i aus dem Schritt davor. Zusammen: ΣV_i = ${hasP ? 'G + P' : 'G'}${hasU ? ', ΣU_i = U' : ''}.`,
      `V_i is the load of the wedge vertically above section i of the surface${hasP ? ', soil and surcharge' : ''} – not the weight of layer i from the step before. Together: ΣV_i = ${hasP ? 'G + P' : 'G'}${hasU ? ', ΣU_i = U' : ''}.`,
    ));
    body2 += wedgeLoadsHtml(ctx, sl.geometry, w, parts, theta);
    if (hasU && wedgeWater(sl.geometry, w)) body2 += given(tx('U_i ist die Summe der ΔU in Schicht i, aus der Tabelle im Schritt davor.', 'U_i is the sum of the ΔU in layer i, from the table in the step before.'));
    if (parts.some((p) => p.N < 0)) body2 += given(tx('Ein Abschnitt mit N_i < 0 gibt keine Reibung (zählt mit N_i = 0).', 'A section with N_i < 0 gives no friction (counts with N_i = 0).'));
    const sum = sumOf(terms);
    body2 += res(line(RK, '\\sum R_i', sum.tex, R, 'kN/m', sum.calc));
  } else {
    body2 += res(`${RK} = ${underlined(`${R}${unit('kN/m')}`)}`);
  }
  const Fw = f.safe(w.F);
  body2 += res(Number(T) > 0
    ? line(`F_{\\text{${S.wedge}}${S.fd}}`, `\\dfrac{${RK}}{T}`, `\\dfrac{${R}}{${T}}`, Fw, '', Number(R) / Number(T))
    : `F_{\\text{${S.wedge}}${S.fd}} = \\dfrac{${RK}}{T} = ${underlined(Fw)}`);
  body2 += scanTable(ctx, w);
  if (ctx.explain) {
    body2 += why(tx('Warum noch ein Gleitkreis?', 'Why a slip circle as well?'), [
      tx('Eine Ebene ist eine grobe Annahme für die Bruchfläche. Ein gekrümmter Gleitkreis findet meist einen ungünstigeren Weg durch den Boden; darum folgt das Verfahren nach Bishop.',
        'A plane is a rough assumption for the failure surface. A curved slip circle usually finds a less favourable path through the soil; that is why Bishop’s method follows.'),
    ]);
  }
  addStep(ctx, L('Ebene Gleitfuge: Widerstand und Sicherheit', 'Planar slip surface: resistance and factor of safety'), body2);
}

// Last V_i über jedem Abschnitt der ebenen Fuge: Flächen A_j der Schichten j zwischen Gelände und Fuge, dazu die Auflast.
// → [{ nr, a, b, areas: [{ nr, gamma, A }], q, bq }]; null, wenn die Summe nicht zu V_i des Rechenkerns passt
function wedgeShares(g, w, parts) {
  if (!w.exit || !finite(w.exit.x) || !finite(g.L) || !Array.isArray(g.ground)) return null;
  const tt = tanD(w.theta);
  const plane = (x) => (x + g.L) * tt;
  const xAt = (y) => y / tt - g.L;
  const pts = g.ground;
  const ground = (x) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [p, q] = [pts[i], pts[i + 1]];
      if (q.x > p.x && x >= p.x - 1e-9 && x <= q.x + 1e-9) return p.y + ((x - p.x) * (q.y - p.y)) / (q.x - p.x);
    }
    return NaN;
  };
  const load = g.load && finite(g.load.q) && g.load.q > 0 ? g.load : null;
  const out = parts.map((p) => {
    const own = g.layers.find((l) => l.nr === p.nr);
    if (!own) return null;
    const a = Math.max(-g.L, finite(own.yBottom) ? xAt(own.yBottom) : -Infinity);
    const b = Math.min(w.exit.x, finite(own.yTop) ? xAt(own.yTop) : Infinity);
    // Knicke von Gelände, Fuge und Schichtgrenzen: dazwischen ist jede Höhe linear, das Trapez genau
    const cuts = [a, b];
    const add = (x) => { if (finite(x) && x > a + 1e-9 && x < b - 1e-9) cuts.push(x); };
    pts.forEach((q) => add(q.x));
    g.layers.forEach((l) => {
      if (!finite(l.yBottom)) return;
      add(xAt(l.yBottom));
      for (let i = 0; i < pts.length - 1; i++) {
        const [q, r] = [pts[i], pts[i + 1]];
        if ((q.y - l.yBottom) * (r.y - l.yBottom) < 0) add(q.x + ((l.yBottom - q.y) * (r.x - q.x)) / (r.y - q.y));
      }
    });
    cuts.sort((x, y) => x - y);
    const areas = g.layers.map((l) => {
      const height = (x) => Math.max(0, Math.min(ground(x), l.yTop ?? Infinity) - Math.max(plane(x), l.yBottom ?? -Infinity));
      const A = cuts.slice(1).reduce((t, x, i) => t + ((height(cuts[i]) + height(x)) / 2) * (x - cuts[i]), 0);
      return { nr: l.nr, gamma: l.gamma, A };
    }).filter((s) => s.A > 1e-6);
    const bq = load ? Math.max(0, Math.min(b, load.x2 ?? Infinity) - Math.max(a, load.x1)) : 0;
    const V = areas.reduce((t, s) => t + s.gamma * s.A, 0) + (bq > 1e-9 ? load.q * bq : 0);
    return Math.abs(V - p.W) <= 1e-4 * Math.max(1, Math.abs(p.W)) ? { nr: p.nr, a, b, areas, q: bq > 1e-9 ? load.q : 0, bq, V: p.W, l: p.l } : null;
  });
  return out.every(Boolean) ? out : null;
}

// V_i und l_i mit Zahlen (Prüfrunde 3: Alle drei Leser suchten, woher V_i kommt)
function wedgeLoadsHtml(ctx, g, w, parts, theta) {
  if (!parts.every((p) => finite(p.W))) return '';
  const shares = wedgeShares(g, w, parts);
  if (!shares) return '';
  const f = ctx.f;
  const q = ctx.design ? 'q_d' : 'q';
  const loaded = shares.some((s) => s.q > 0);
  let html = eq(`V_i = \\sum \\gamma \\cdot \\text{${L('Fläche', 'area')}}${loaded ? ` + ${q} \\cdot \\text{${L('Breite', 'width')}}` : ''},\\qquad l_i = \\dfrac{x_{\\text{${L('rechts', 'right')}}} - x_{\\text{${L('links', 'left')}}}}{\\cos\\theta}`);
  html += given(tx(
    `Fläche: je Schicht der Teil zwischen Gelände und Fuge, von x_links bis x_rechts des Abschnitts${loaded ? '; Breite: Auflast über dem Abschnitt' : ''}. Eine Schichtgrenze schneidet die Fuge bei x = y / tan θ − L.`,
    `Area: for each layer the part between the ground surface and the slip surface, from x_left to x_right of the section${loaded ? '; width: surcharge above the section' : ''}. A layer boundary cuts the slip surface at x = y / tan θ − L.`,
  ));
  for (const s of shares) {
    const [a, b, l, V] = [f.fine(s.a), f.fine(s.b), f.len(s.l), f.force(s.V)];
    html += given(tx(`Schicht ${s.nr}, Abschnitt von x = ${htmlNum(a)} bis ${htmlNum(b)} m:`, `Layer ${s.nr}, section from x = ${htmlNum(a)} to ${htmlNum(b)} m:`));
    html += eq(line(`l_{${s.nr}}`, '', `\\dfrac{${b} - ${par(a)}}{\\cos ${theta}^\\circ}`, l, 'm', (Number(b) - Number(a)) / cosD(theta), false));
    const list = s.areas.map((t) => [plainNum(t.gamma), f.fine(t.A)]);
    if (s.q > 0) list.push([f.soil(s.q), f.fine(s.bq)]);
    html += eq(line(`V_{${s.nr}}`, '', list.map(([x, y]) => `${x} \\cdot ${y}`).join(' + '), V, 'kN/m', list.reduce((t, [x, y]) => t + Number(x) * Number(y), 0), false));
  }
  return html;
}

// Wasser über der ebenen Fuge: gerade Strecken zwischen den Knicken der Wasserlinie und des Geländes, den Schichtgrenzen
// und dem Rand des Wassers. h = lotrechte Wasserhöhe über der Fuge (Wasserlinie, höchstens Gelände, minus Fuge) wie im
// Rechenkern (wedgeAt, slope.js); null, wenn die Summe nicht zu U und zu den U_i der Schichten passt
function wedgeWater(g, w) {
  const line = g && g.water && Array.isArray(g.water.line) ? g.water.line : null;
  if (!line || line.length < 2 || !Array.isArray(g.ground) || !w.exit || !finite(w.exit.x) || !finite(g.L)) return null;
  const gw = finite(g.gammaW) && g.gammaW > 0 ? g.gammaW : 10;
  const tt = tanD(w.theta);
  const at = (pts, x) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if (b.x > a.x && x >= a.x - 1e-9 && x <= b.x + 1e-9) return a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
    }
    return NaN;
  };
  const head = (x) => Math.min(at(line, x), at(g.ground, x)) - (x + g.L) * tt;
  const [x0, x1] = [-g.L, w.exit.x];
  const cuts = [x0, x1];
  const add = (x) => { if (finite(x) && x > x0 + 1e-9 && x < x1 - 1e-9) cuts.push(x); };
  line.forEach((p) => add(p.x));
  g.ground.forEach((p) => add(p.x));
  g.layers.forEach((l) => { if (finite(l.yBottom)) add(l.yBottom / tt - g.L); });
  const sorted = () => cuts.sort((a, b) => a - b).filter((x, i, list) => !i || x - list[i - 1] > 1e-9);
  // Schnitt der Wasserlinie mit dem Gelände, danach die Stellen mit h = 0
  for (const f of [(x) => at(line, x) - at(g.ground, x), head]) {
    const xs = sorted();
    xs.slice(1).forEach((b, i) => { const [fa, fb] = [f(xs[i]), f(b)]; if (fa * fb < 0) add(xs[i] + ((b - xs[i]) * fa) / (fa - fb)); });
  }
  const xs = sorted();
  const rows = [];
  xs.slice(1).forEach((b, i) => {
    const a = xs[i];
    const [ha, hb] = [Math.max(0, head(a)), Math.max(0, head(b))];
    if (!(ha + hb > 1e-9)) return;
    const y = ((a + b) / 2 + g.L) * tt;
    const layer = g.layers.find((l) => (!finite(l.yBottom) || y > l.yBottom) && (!finite(l.yTop) || y <= l.yTop)) || g.layers[0];
    const U = (gw * ((ha + hb) / 2) * (b - a)) / cosD(w.theta);
    const last = rows[rows.length - 1];
    // gleiche Neigung in derselben Schicht: eine Zeile
    if (last && last.nr === layer.nr && Math.abs(last.b - a) < 1e-9 && Math.abs(last.hb - ha) < 1e-9 && Math.abs((last.hb - last.ha) / (last.b - last.a) - (hb - ha) / (b - a)) < 1e-9) Object.assign(last, { b, hb, U: last.U + U });
    else rows.push({ nr: layer.nr, a, b, ha, hb, U });
  });
  const sum = rows.reduce((t, r) => t + r.U, 0);
  const same = (x, y) => Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(y));
  if (!rows.length || !same(sum, w.U)) return null;
  const parts = Array.isArray(w.parts) ? w.parts.filter((p) => finite(p.U)) : [];
  if (!parts.every((p) => same(rows.filter((r) => r.nr === p.nr).reduce((t, r) => t + r.U, 0), p.U))) return null;
  return { gw, rows };
}

// U der ebenen Fuge mit Herkunft: je gerader Strecke Wasserhöhen und Anteil ΔU (Entscheid des Nutzers 25.12.2026, Lesertest)
function wedgeWaterHtml(ctx, g, w, theta) {
  const f = ctx.f;
  const U = f.force(w.U);
  const text = given(tx('U ist die Kraft des Porenwassers auf die Fuge (u entlang der Fuge aufsummiert).', 'U is the force of the pore water on the surface (u summed along the surface).'));
  const water = wedgeWater(g, w);
  if (!water) return eq(`U = ${U}${unit('kN/m')}`) + text;
  const n = Math.max(3, ctx.mid);
  const [le, ri] = [L('links', 'left'), L('rechts', 'right')];
  let html = text + eq(`\\Delta U = \\gamma_w \\cdot \\dfrac{h_{w,\\text{${le}}} + h_{w,\\text{${ri}}}}{2} \\cdot \\Delta l,\\qquad \\Delta l = \\dfrac{x_{\\text{${ri}}} - x_{\\text{${le}}}}{\\cos\\theta}`);
  html += given(tx(
    'Δl ist die Länge der Strecke in der Fuge, h_w die lotrechte Wasserhöhe über der Fuge: Höhe der Wasserlinie y_w (höchstens das Gelände) minus Höhe der Fuge (x + L) · tan θ.',
    'Δl is the length of the section in the surface, h_w the vertical height of water above the surface: height of the water line y_w (at most the ground surface) minus height of the surface (x + L) · tan θ.',
  ));
  const terms = [];
  const rows = water.rows.map((r) => {
    terms.push(f.force(r.U));
    return `<tr>${td(r.nr, false)}${td(htmlNum(fixed(r.a, n)))}${td(htmlNum(fixed(r.b, n)))}${td(fixed(r.ha, n))}${td(fixed(r.hb, n))}${td(f.force(r.U))}</tr>`;
  });
  html += tableHtml('gb-sol-wedge-water', [th(escapeHtml(L('Schicht', 'Layer')), false), ...[['x', le], ['x', ri], ['h', le], ['h', ri]].map(([s, side]) => th(`${s}<sub>${s === 'h' ? 'w,' : ''}${escapeHtml(side)}</sub>`)), th('ΔU')], rows);
  html += unitsLine(tx('x, h_w in m; ΔU in kN/m', 'x, h_w in m; ΔU in kN/m'));
  // eine Zeile mit Zahlen: die grösste
  const big = water.rows.reduce((a, b) => (b.U > a.U ? b : a));
  const [xa, xb, ha, hb] = [big.a, big.b, big.ha, big.hb].map((v) => fixed(v, n));
  const calc = (water.gw * ((Number(ha) + Number(hb)) / 2) * (Number(xb) - Number(xa))) / cosD(theta);
  if (water.rows.length > 1) html += given(tx(`Beispiel, Strecke von x = ${xa} bis ${xb} m:`, `Example, section from x = ${xa} to ${xb} m:`));
  html += eq(`\\Delta U = ${hold(`${plainNum(water.gw)} \\cdot \\dfrac{${ha} + ${hb}}{2} \\cdot \\dfrac{${xb} - ${par(xa)}}{\\cos ${theta}^\\circ}`)} ${relation(calc, f.force(big.U))} ${f.force(big.U)}${unit('kN/m')}`);
  const sum = sumOf(terms);
  return html + eq(terms.length > 1 ? line('U', '\\sum \\Delta U', sum.tex, U, 'kN/m', sum.calc, false) : `U = \\Delta U = ${U}${unit('kN/m')}`);
}

// Zeichen für den Widerstand der ebenen Fuge: R_Keil wie F_Keil, denn R allein ist der Radius des Gleitkreises
const wedgeR = (ctx) => `R_{\\text{${ctx.S.wedge}}}`;

// Anfang des Schritts „Widerstand und Sicherheit“: Kohäsion und Reibung entlang der Fuge, R_Keil = Σ(c_i·l_i + N_i·tan φ_i);
// mit Bemessungswerten c_d und φ_d
function wedgeResistIntro(ctx) {
  const S = ctx.S;
  const text = ctx.design
    ? tx('Entlang der Fuge wirken Kohäsion und Reibung, hier mit den Bemessungswerten. Liegt die Fuge in mehreren Schichten, zählt jeder Abschnitt mit seinem c_d und φ_d.',
      'Cohesion and friction act along the surface, here with the design values. If it passes through several layers, each section counts with its own c_d and φ_d.')
    : tx('Entlang der Fuge wirken Kohäsion und Reibung. Liegt die Fuge in mehreren Schichten, zählt jeder Abschnitt mit seinem c und φ.',
      'Cohesion and friction act along the surface. If it passes through several layers, each section counts with its own c and φ.');
  return note(text) + eq(`${wedgeR(ctx)} = \\sum \\left(${S.cI} \\cdot l_i + N_i \\cdot \\tan${S.phiI}\\right)`);
}

// Grenzwert des Keils am Rand θ → β mit Zahlen. Der Keil wird zur dünnen Scheibe unter dem untersten Böschungsteil: Ihre lotrechte
// Höhe wächst vom Fuss (0) gleichmässig bis zum oberen Ende (y_o). Ein Abschnitt von y_1 bis y_2 trägt darum im Verhältnis
// g = γ·(y_2² − y_1²) zur Last bei, die Auflast (am oberen Ende) mit 2·q·y_o. Je Abschnitt gilt R/T = tan φ/tan β, unter Wasser
// (1 − γ_w/(γ·cos²β))·tan φ/tan β, denn u rechnet mit der lotrechten Wasserhöhe; im Überschlag steht γ_w/γ (Prüfrunde 3: Der Satz
// „Wert der unendlich langen Böschung, mit Wasser entsprechend kleiner“ gab 0.86 statt 0.75).
// → { parts: [{ nr, y1, y2, gamma, phi, wet, g, F }], load, F }; null, wenn es nicht zu F des Rechenkerns passt
function limitShares(g, w) {
  const beta = finite(w.beta) ? w.beta : w.theta;
  const top = g.layers[0];
  const ye = bermsOf(g).length ? bermsOf(g)[0].y : g.H;
  const gw = finite(g.gammaW) && g.gammaW > 0 ? g.gammaW : 10;
  const yw = g.water && g.water.kind === 'level' && finite(g.water.depth) ? g.H - g.water.depth
    : g.water && g.water.kind === 'parallel' && !(g.water.depth > EPS) ? Infinity : -Infinity;
  const base = (phi) => tanD(phi) / tanD(beta);
  const parts = [];
  g.layers.forEach((l, i) => {
    const y2 = Math.min(ye, i === 0 ? Infinity : l.yTop);
    const y1 = Math.max(0, finite(l.yBottom) ? l.yBottom : 0);
    if (!(y2 - y1 > EPS)) return;
    const cut = yw > y1 + EPS && yw < y2 - EPS ? [y2, yw, y1] : [y2, y1];
    for (let k = 0; k < cut.length - 1; k++) {
      const wet = yw > cut[k + 1] + EPS;
      parts.push({ nr: l.nr, y1: cut[k + 1], y2: cut[k], gamma: l.gamma, phi: l.phi, wet, g: l.gamma * (cut[k] ** 2 - cut[k + 1] ** 2), F: (wet ? 1 - gw / (l.gamma * cosD(beta) ** 2) : 1) * base(l.phi) });
    }
  });
  if (!parts.length) return null;
  const load = finite(w.P) && w.P > 1e-9 && g.load && g.load.q > 0 ? { q: g.load.q, y: ye, nr: parts[0].nr, phi: parts[0].phi, g: 2 * g.load.q * ye, F: base(parts[0].phi) } : null;
  const all = load ? [load, ...parts] : parts;
  // Unter Wasser kann F eines Abschnitts negativ sein (der Druck trägt mehr als das Gewicht); zählt, solange die Schicht als Ganzes hält.
  // Trägt er die ganze Schicht, zählt ihre Reibung nicht: F = 0
  const lost = g.layers.filter((l) => all.reduce((t, p) => t + (p.nr === l.nr ? p.g * p.F : 0), 0) < 0).map((l) => l.nr);
  for (const p of all) if (lost.includes(p.nr)) p.F = 0;
  const F = all.reduce((t, p) => t + p.g * p.F, 0) / all.reduce((t, p) => t + p.g, 0);
  return top && F > 0 && Math.abs(F - w.F) <= 2e-3 * w.F ? { parts, load, F, beta, gw, lost } : null;
}

// Braucht F = 0 einer Schicht den Satz „jede Schicht als Ganzes“? Wenn sonst ein Abschnitt negativ zählt oder ein trockener (bzw. die Auflast) F = 0 hat
const wholeLayer = (s) => [...(s.load ? [s.load] : []), ...s.parts].some((p) => p.F < 0 || (p.F === 0 && !p.wet));

function limitValueHtml(ctx, sl, berm1) {
  const w = sl.wedge;
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  const lhs = `F_{\\text{${S.wedge}}${S.fd}}`;
  const lim = `\\lim_{\\theta \\to \\beta} \\dfrac{${wedgeR(ctx)}}{T}`;
  const at = given(tx('Das Minimum liegt am Rand θ → β.', 'The minimum lies at the limit θ → β.'));
  const s = limitShares(g, w);
  if (!s) {
    return at + res(`${lhs} = ${lim} = ${underlined(f.safe(w.F))}`) + given(w.F < 1e-6 ? tx(
      'Der Wasserdruck trägt den Keil ganz (γ_w / (γ · cos²β) ≥ 1): Es bleibt keine Reibung.',
      'The water pressure carries the whole wedge (γ_w / (γ · cos²β) ≥ 1): no friction remains.') : tx(
      'Der Keil mittelt Schichten, Wasser und Auflast über die ganze Fuge; der Überschlag oben rechnet jede Schicht für sich.',
      'The wedge averages layers, water and surcharge over the whole surface; the infinite slope above treats each layer separately.'));
  }
  const rb = plainNum(s.beta);
  const gw = plainNum(s.gw);
  const dry = `\\dfrac{\\tan${S.phi}}{\\tan\\beta}`;
  const wet = `\\left(1 - \\dfrac{\\gamma_w}{\\gamma \\cdot \\cos^2\\beta}\\right) \\cdot ${dry}`;
  const anyWet = s.parts.some((p) => p.wet);
  const anyDry = Boolean(s.load) || s.parts.some((p) => !p.wet);
  // ein Boden, ein Fall: eine Zeile
  const first = s.parts[0];
  const single = !s.lost.length && (!s.load || !first.wet) && s.parts.every((p) => p.phi === first.phi && p.wet === first.wet && (!p.wet || p.gamma === first.gamma));
  const lowest = !berm1 ? '' : given(tx(
    `β = ${rb}° ist die Neigung des untersten Teils. Der Überschlag oben rechnet auch die Teile darüber und kann darum kleiner sein.`,
    `β = ${rb}° is the inclination of the lowest part. The infinite slope above also covers the parts higher up and can therefore be smaller.`));
  const ratio = (p) => {
    const phi = f.soil(p.phi);
    const frac = `\\dfrac{\\tan ${phi}^\\circ}{\\tan ${rb}^\\circ}`;
    const b = tanD(phi) / tanD(rb);
    if (!p.wet) return { tex: frac, calc: b };
    const gam = plainNum(p.gamma);
    return { tex: `\\left(1 - \\dfrac{${gw}}{${gam} \\cdot \\cos^2 ${rb}^\\circ}\\right) \\cdot ${frac}`, calc: (1 - Number(gw) / (Number(gam) * cosD(rb) ** 2)) * b };
  };
  const height = given(tx(
    `Im Wasser ist die Kraft N = V · cos β − U mit U = γ_w · h · b / cos β; h ist die lotrechte Höhe des Keils über der Fuge, b eine Breite, V = γ · h · b. h und b kürzen sich weg, es bleibt γ_w / (γ · cos²β). Der Überschlag oben rechnet mit γ_w / γ: Bei gleichem β ist F im Wasser hier darum kleiner als ${S.FwT}.`,
    `In water the force is N = V · cos β − U with U = γ_w · h · b / cos β; h is the vertical height of the wedge above the surface, b a width, V = γ · h · b. h and b cancel, γ_w / (γ · cos²β) remains. The infinite slope above uses γ_w / γ: for the same β, F in water is therefore smaller here than ${S.FwT}.`));
  if (single) {
    const r = ratio(first);
    const same = lowest ? lowest
      : first.wet ? '' : given(tx('Das ist derselbe Wert wie bei der unendlich langen Böschung ohne Wasser.', 'This is the same value as for the infinite slope without water.'));
    return at + res(line(`${lhs} = ${lim}`, first.wet ? wet : dry, r.tex, f.safe(w.F), '', r.calc)) + (first.wet ? height : '') + same;
  }
  // mehrere Abschnitte: Mittel von F je Abschnitt, gewichtet mit dem Anteil an der Last (Wörter statt neuer Zeichen)
  const share = L('Anteil', 'share');
  let out = at + eq(`${lhs} = ${lim} = \\dfrac{\\sum \\text{${share}} \\cdot F}{\\sum \\text{${share}}},\\qquad \\text{${share}} = \\gamma \\cdot \\left(\\text{${L('oben', 'top')}}^2 - \\text{${L('unten', 'bottom')}}^2\\right)`);
  out += eq([anyDry ? `F = ${dry}` : '', anyWet ? `${anyDry ? '\\text{' + L('im Wasser', 'in water') + ': } ' : ''}F = ${wet}` : ''].filter(Boolean).join(',\\qquad '));
  const yo = f.input(berm1 ? berm1.y : g.H);
  out += given(tx(
    `Die Fuge ist an Schichtgrenzen${anyWet && anyDry ? ' und am Wasserspiegel' : ''} geteilt; oben und unten sind die Höhen eines Abschnitts über dem Fuss. Anteil: sein Anteil an der Last. Der dünne Keil ist am Fuss 0 hoch und wird nach oben gleichmässig höher; gemeinsame Faktoren sind gekürzt.${s.load ? ` Die Auflast steht am oberen Ende (${yo} m) und zählt mit φ der Schicht dort; ihr Anteil ist 2 · ${ctx.design ? 'q_d' : 'q'} · oben.` : ''}`,
    `The surface is divided at layer boundaries${anyWet && anyDry ? ' and at the water level' : ''}; top and bottom are the heights of a section above the toe. Share: its share of the load. The thin wedge has height 0 at the toe and grows evenly upwards; common factors are cancelled.${s.load ? ` The surcharge acts at the upper end (${yo} m) and counts with φ of the layer there; its share is 2 · ${ctx.design ? 'q_d' : 'q'} · top.` : ''}`));
  if (anyWet) out += height;
  if (s.lost.length) {
    const many = s.lost.length > 1;
    const names = (word) => s.lost.join(', ').replace(/, ([^,]*)$/, ` ${word} $1`);
    const [de, en] = [names('und'), names('and')];
    const part = wholeLayer(s);
    out += given(tx(
      `Schicht${many ? 'en' : ''} ${de}: Der Wasserdruck trägt mehr als die Last (F wäre negativ). Es bleibt keine Reibung, darum F = 0.${part ? ` Es zählt jede Schicht als Ganzes${s.load ? ', die oberste mit der Auflast' : ''}: Ein negativer Abschnitt zählt mit, solange die Summe seiner Schicht positiv ist; sonst haben alle ihre Abschnitte F = 0.` : ''}`,
      `Layer${many ? 's' : ''} ${en}: the water pressure carries more than the load (F would be negative). No friction remains, so F = 0.${part ? ` Each layer counts as a whole${s.load ? ', the top one with the surcharge' : ''}: a negative section counts as long as the sum of its layer is positive; otherwise all its sections have F = 0.` : ''}`));
  }
  const fi = (v) => fixed(v, Math.max(3, ctx.Fdigits + 1));
  let num = 0;
  let den = 0;
  const texN = [];
  const texD = [];
  const push = (gi, Fi) => {
    const a = f.force(gi);
    const b = fi(Fi);
    texN.push(`${a} \\cdot ${par(b)}`);
    texD.push(a);
    num += Number(a) * Number(b);
    den += Number(a);
    return [a, b];
  };
  const rows = [];
  if (s.load) {
    const [a, b] = push(s.load.g, s.load.F);
    rows.push(`<tr>${td(escapeHtml(L('Auflast', 'Surcharge')), false)}${td(yo)}${td('')}${td(`q = ${f.input(s.load.q)}`)}${td(f.soil(s.load.phi))}${td(a)}${td(b)}</tr>`);
  }
  for (const p of s.parts) {
    const [a, b] = push(p.g, p.F);
    rows.push(`<tr>${td(`${p.nr}${p.wet && anyDry ? ` (${escapeHtml(L('im Wasser', 'in water'))})` : ''}`, false)}${td(f.len(p.y2))}${td(f.len(p.y1))}${td(plainNum(p.gamma))}${td(f.soil(p.phi))}${td(a)}${td(b)}</tr>`);
  }
  out += tableHtml('gb-sol-wedge-limit', [th(escapeHtml(L('Schicht', 'Layer')), false), th(escapeHtml(L('oben', 'top'))), th(escapeHtml(L('unten', 'bottom'))), th('γ'), th(S.phiT.replace(/_d$/, '<sub>d</sub>')), th(escapeHtml(L('Anteil', 'Share'))), th('F')], rows);
  out += unitsLine(tx(`oben, unten in m; γ in kN/m³${s.load ? ' (q in kN/m²)' : ''}; ${S.phiT} in °; Anteil in kN/m; β = ${rb}°`, `top, bottom in m; γ in kN/m³${s.load ? ' (q in kN/m²)' : ''}; ${S.phiT} in °; share in kN/m; β = ${rb}°`));
  out += res(line(lhs, '', `\\dfrac{${texN.join(' + ')}}{${texD.join(' + ')}}`, f.safe(w.F), '', num / den));
  return out + lowest + given(tx(
    'Der Keil mittelt über die ganze Fuge. Der Überschlag oben rechnet jede Schicht für sich und gibt darum andere Werte.',
    'The wedge averages over the whole surface. The infinite slope above treats each layer separately and therefore gives other values.'));
}

// Minimum am Rand θ → β (ohne Kohäsion): Der Keil wird beliebig dünn, G, N, T und R gehen gegen 0 – Zahlen dazu
// wären nur Nullen. Gezeigt werden die Formeln und der Grenzwert F = R_Keil/T.
function limitWedgeSteps(ctx, sl, body) {
  const w = sl.wedge;
  const f = ctx.f;
  const S = ctx.S;
  const hasP = finite(w.P) && Math.abs(w.P) > 1e-6;
  const loadSym = hasP ? '(G + P)' : 'G';
  const berm1 = bermsOf(sl.geometry)[0] || null;
  body += eq(`N = ${loadSym} \\cdot \\cos\\theta - U,\\qquad T = ${loadSym} \\cdot \\sin\\theta`);
  body += given(berm1
    ? tx(
      `Am Rand θ → β fällt die Fuge mit dem untersten Böschungsteil zusammen (Fuss bis Berme 1, oberes Ende auf y = z_1 = ${f.input(berm1.y)} m): Der Keil wird beliebig dünn, G, N und T gehen gegen 0. Es zählt nur noch das Verhältnis R_Keil/T.`,
      `At the limit θ → β the surface coincides with the lowest part of the slope (toe to berm 1, exit at y = z_1 = ${f.input(berm1.y)} m): the wedge becomes arbitrarily thin, G, N and T tend to 0. Only the ratio R_wedge/T still counts.`)
    : tx(
      'Am Rand θ → β fällt die Fuge mit der Böschungsfläche zusammen: Der Keil wird beliebig dünn, G, N und T gehen gegen 0. Es zählt nur noch das Verhältnis R_Keil/T.',
      'At the limit θ → β the surface coincides with the slope face: the wedge becomes arbitrarily thin, G, N and T tend to 0. Only the ratio R_wedge/T still counts.',
    ));
  if (ctx.explain) {
    body += why(tx('Warum liegt das Minimum am Rand?', 'Why is the minimum at the limit?'), [
      tx('Ohne Kohäsion wächst der Widerstand nur mit N. Je steiler die Fuge, desto kleiner R_Keil/T – am kleinsten, wenn sie in der Böschungsfläche liegt.',
        'Without cohesion the resistance only grows with N. The steeper the surface, the smaller R_wedge/T – smallest when it lies in the slope face.'),
    ]);
  }
  addStep(ctx, L('Ebene Gleitfuge: Lasten und Kräfte', 'Planar slip surface: loads and forces'), body);

  let body2 = wedgeResistIntro(ctx);
  body2 += limitValueHtml(ctx, sl, berm1);
  body2 += scanTable(ctx, w);
  addStep(ctx, L('Ebene Gleitfuge: Widerstand und Sicherheit', 'Planar slip surface: resistance and factor of safety'), body2);
}

// Abtastung F(θ) als kleine Tabelle (zugeklappt; in „Prüfung“ ausgeblendet). Höchstens 12 Werte, das Minimum fett.
function scanTable(ctx, w) {
  const scan = Array.isArray(w.scan) ? w.scan.filter((s) => finite(s.theta) && finite(s.F)) : [];
  if (scan.length < 3) return '';
  let best = 0;
  scan.forEach((s, i) => { if (s.F < scan[best].F) best = i; });
  const pick = new Set();
  const n = Math.min(12, scan.length);
  for (let k = 0; k < n; k++) pick.add(Math.round((k * (scan.length - 1)) / (n - 1)));
  pick.add(best);
  const list = [...pick].sort((a, b) => a - b).map((i) => ({ ...scan[i], best: i === best }));
  // dazu das verfeinerte θ, mit dem gerechnet wird: Fett stand sonst eine Neigung, die im Schritt nirgends vorkommt
  if (!w.atLimit && finite(w.theta) && finite(w.F) && Math.abs(w.theta - scan[best].theta) >= 0.005) {
    list.forEach((s) => { s.best = false; });
    list.push({ theta: w.theta, F: w.F, best: true, fine: true });
    list.sort((a, b) => a.theta - b.theta);
  }
  const cell = (text, strong) => td(strong ? `<strong>${text}</strong>` : text);
  const r1 = `<tr>${th('θ [°]', false)}${list.map((s) => cell(s.fine ? ctx.f.theta(s.theta) : fixed(s.theta, 1), s.best)).join('')}</tr>`;
  const r2 = `<tr>${th('F', false)}${list.map((s) => cell(fixed(s.F, ctx.mid), s.best)).join('')}</tr>`;
  const summary = escapeHtml(L('Abtastung: F über der Neigung θ der Fuge', 'Scan: F against the inclination θ of the surface'));
  return `<details class="sol-details"><summary>${summary}</summary><div class="gb-table-wrap"><table class="sol-table gb-sol-scan"><tbody>${r1}${r2}</tbody></table></div></details>`;
}

// ---------- Gleitkreis nach Bishop ----------

const near = (a, b) => Math.abs(a - b) < 1e-6;
// F, mit dem m_α gerechnet ist: der Endwert; ohne Scherwiderstand (F = 0) wie der Rechenkern mit F = 1
const mF = (c) => (finite(c.F) && c.F > 0 ? c.F : 1);

function pointWhere(g, p, isEntry) {
  const place = bermsOf(g).length ? groundPlace(g, p) : null;
  if (place && place.kind === 'berm') return L(`auf der Berme ${place.berm.nr}`, `on berm ${place.berm.nr}`);
  if (isEntry) return near(p.y, g.H) ? L('auf der Krone', 'on the crest') : L('auf der Böschung', 'on the slope face');
  if (g.toe && near(p.x, g.toe.x) && near(p.y, g.toe.y)) return L('im Fuss', 'at the toe');
  if (g.toe && near(p.y, g.toe.y) && p.x < g.toe.x) return L('vor dem Fuss', 'in front of the toe');
  return L('auf der Böschung', 'on the slope face');
}

// Satz zu flachen Kreisen ohne Kohäsion: Unter Wasser liegen sie unter F∞; liegt das Hangwasser erst d unter dem Gelände, gehen ganz flache
// gegen den trockenen Wert, tiefere reichen ins Wasser und können unter F∞ liegen
function shallowText(ctx, sl) {
  const water = sl.geometry && sl.geometry.water;
  if (water && water.kind === 'parallel' && water.depth > EPS) {
    const d = ctx.f.input(water.depth);
    return [
      `Ohne Kohäsion nähern sich ganz flache Kreise dem Wert ohne Wasser (${ctx.S.trT}), denn das Wasser liegt erst d = ${d} m unter dem Gelände. Reicht ein Kreis ins Wasser, kann sein F auch unter F∞ liegen: Die Lamellen rechnen den Wasserdruck mit der lotrechten Wasserhöhe (sichere Seite).`,
      `Without cohesion, very shallow circles approach the value without water (${ctx.S.trT}), because the water lies d = ${d} m below the ground surface. If a circle reaches into the water, its F can also lie below F∞: the slices take the water pressure from the vertical height of water (safe side).`,
      '', '',
    ];
  }
  const wet = wetC0(sl);
  return [
    `Ohne Kohäsion nähern sich flache Kreise nahe der Oberfläche dem Wert der unendlich langen Böschung.${wet ? ' Mit Wasser liegen sie darunter: Die Lamellen rechnen den Wasserdruck mit der lotrechten Wasserhöhe (sichere Seite).' : ''}`,
    `Without cohesion, shallow circles close to the surface approach the value of the infinite slope.${wet ? ' With water they lie below it: the slices take the water pressure from the vertical height of water (safe side).' : ''}`,
    'darum ', 'therefore ',
  ];
}
// Rechnet F∞ einer Schicht ohne Kohäsion mit Wasser?
const wetC0 = (sl) => ((sl.infinite && sl.infinite.rows) || []).some((r) => !(r.c > 0) && (r.parts || [r]).some((s) => s.case === 'wet' || (s.case === 'm' && s.m > EPS)));

function circleStep(ctx, sl) {
  const c = sl.circle;
  const g = sl.geometry;
  const f = ctx.f;
  const pt = (p) => `(${htmlNum(f.len(p.x))} | ${htmlNum(f.len(p.y))})`;
  let body = note(tx(
    'Gesucht ist der Kreis mit der kleinsten Sicherheit. Die Suche legt ein Raster über Mittelpunkt und Radius, rechnet jeden gültigen Kreis nach Bishop und verfeinert um die besten Kandidaten.',
    'We look for the circle with the smallest factor of safety. The search lays a grid over centre and radius, calculates each valid circle with Bishop’s method and refines around the best candidates.',
  ));
  const search = c.search || {};
  if (finite(search.tested)) {
    const valid = finite(search.valid) ? search.valid : null;
    body += given(tx(
      `Untersucht: ${search.tested} Kreise${valid !== null ? `, davon ${valid} gültig` : ''}.`,
      `Examined: ${search.tested} circles${valid !== null ? `, ${valid} of them valid` : ''}.`,
    ));
  }
  if (search.own) {
    body += note(tx(
      'Dein eigener Gleitkreis war ungünstiger als der zuerst gefundene; die Suche hat darum auch von ihm aus verfeinert.',
      'Your own slip circle was more critical than the one found first; the search was therefore also refined from it.',
    ));
  }
  if (finite(search.rounds) && search.rounds > 1) {
    body += note(tx(
      'Am Rand des Suchbereichs lag zuerst ein ungünstiger Kreis; die Suche wurde darum tiefer bzw. weiter wiederholt.',
      'A critical circle first lay at the edge of the search area; the search was therefore repeated deeper or wider.',
    ));
  }
  if (search.setback) {
    body += note(tx(
      'Die Auflast liegt hinter der Kante. Die Suche ging darum auch von flachen Kreisen aus, die bis unter die Last reichen; von dort kommt dieser Kreis.',
      'The surcharge lies behind the edge. The search therefore also started from flat circles reaching under the load; this circle comes from there.',
    ));
  }
  const berms = bermsOf(g);
  // mit Bermen aus dem niedrigsten Teil (Schema: b_min = max(1, 0.5·h_min)); nur, wenn das zur Rechnung passt
  const hMin = berms.length ? Math.min(...g.parts.map((p) => p.h)) : null;
  const bermMin = hMin !== null && finite(hMin) && finite(g.minWidth) && Math.abs(Math.max(1, 0.5 * hMin) - g.minWidth) < 1e-6;
  if (finite(g.minWidth) && berms.length) {
    const mw = f.len(g.minWidth);
    const hm = f.input(hMin);
    body += eq(bermMin
      ? line('b_{\\min}', '\\max(1,\\ 0.5 \\cdot h_{\\min})', `\\max(1,\\ 0.5 \\cdot ${hm})`, mw, 'm', Math.max(1, 0.5 * Number(hm)), false)
      : `b_{\\min} = ${mw}${unit('m')}`);
    if (bermMin) {
      body += given(tx(
        `h_min = ${hm} m ist die Höhe des niedrigsten Böschungsteils: Zwischen Bermen kann auch ein Teil allein rutschen.`,
        `h_min = ${hm} m is the height of the lowest part of the slope: between berms a single part can also slide on its own.`,
      ));
    }
    body += given(tx(
      'Gültig ist ein Kreis, wenn der Gleitkörper zwischen Ein- und Austritt mindestens b_min breit ist und der Bogen dazwischen unter dem Gelände liegt. So zählt kein Abbröckeln einer dünnen Schale an der Oberfläche.',
      'A circle is valid if the sliding body is at least b_min wide between entry and exit and the arc in between lies below the ground surface. So the crumbling of a thin shell at the surface does not count.',
    ));
  } else if (finite(g.minWidth)) {
    const H = f.input(g.H);
    const mw = f.len(g.minWidth);
    body += eq(line('b_{\\min}', '\\max(1,\\ 0.5 \\cdot H)', `\\max(1,\\ 0.5 \\cdot ${H})`, mw, 'm', Math.max(1, 0.5 * Number(H)), false));
    body += given(tx(
      'Gültig ist ein Kreis, wenn der Gleitkörper zwischen Ein- und Austritt mindestens b_min breit ist und der Bogen dazwischen unter dem Gelände liegt. So zählt kein Abbröckeln einer dünnen Schale an der Oberfläche.',
      'A circle is valid if the sliding body is at least b_min wide between entry and exit and the arc in between lies below the ground surface. So the crumbling of a thin shell at the surface does not count.',
    ));
  }
  if (g.load && finite(g.load.q) && g.load.q > 0 && g.load.x1 > 0) {
    body += note(tx(
      'Kreise, die ganz auf der ebenen Krone liegen, zählen nicht: Das wäre ein Grundbruch unter der Last und kein Böschungsbruch.',
      'Circles that lie entirely on the level crest do not count: this would be a bearing capacity failure under the load and not a slope failure.',
    ));
  }
  if (Number.isFinite(search.thinTested)) {
    const t = search.thin;
    const n = t ? thinNames(t) : null;
    body += t
      ? given(tx(
        `Der ungünstigste Kreis bleibt ganz in ${t.from === t.to ? n.de : `den Schichten ${t.from} bis ${t.to}`}. Für einen solchen Kreis gilt statt b_min die halbe Höhe, mit der die Schicht${t.from === t.to ? '' : 'en'} in der Böschungsfläche ansteh${t.from === t.to ? 't' : 'en'}: ${f.len(t.minWidth)} m. So findet die Suche auch das Abrutschen einer dünnen Schicht.`,
        `The least favourable circle stays entirely in ${n.en}. For such a circle half the height over which the layer${t.from === t.to ? ' is' : 's are'} exposed in the slope face applies instead of b_min: ${f.len(t.minWidth)} m. In this way the search also finds the sliding of a thin layer.`,
      ))
      : note(tx(
        'Kreise, die ganz in einer dünnen Schicht bleiben, werden auch schmaler gesucht: ab der halben Höhe, mit der die Schicht in der Böschungsfläche ansteht. Keiner davon ist massgebend.',
        'Circles that stay entirely in a thin layer are also searched narrower: from half the height over which the layer is exposed in the slope face. None of them governs.',
      ));
  }
  body += given(tx('Kreis mit der kleinsten Sicherheit, durch Probieren gefunden (M: Mittelpunkt, R: Radius):', 'Circle with the smallest factor of safety, found by trial (M: centre, R: radius):'));
  body += res(`M\\,(x\\;{\\mid}\\;y) = ${underlined(`(${f.len(c.center.x)}\\;{\\mid}\\;${f.len(c.center.y)})${unit('m')}`)},\\qquad R = ${underlined(`${f.len(c.R)}${unit('m')}`)}`);
  if (c.entry && c.exit) {
    const width = f.len(c.entry.x - c.exit.x);
    body += given(tx(
      `Eintritt (rechts, ${pointWhere(g, c.entry, true)}) bei ${pt(c.entry)} m, Austritt (links, ${pointWhere(g, c.exit, false)}) bei ${pt(c.exit)} m; Breite des Gleitkörpers ${width} m.`,
      `Entry (right, ${pointWhere(g, c.entry, true)}) at ${pt(c.entry)} m, exit (left, ${pointWhere(g, c.exit, false)}) at ${pt(c.exit)} m; width of the sliding body ${width} m.`,
    ));
    // Mit Bermen: erfasst der Kreis nur einen Teil der Böschung?
    if (berms.length) {
      const over = [...berms].reverse().find((b) => c.exit.y >= b.y - 1e-6) || null;
      const under = berms.find((b) => c.entry.y <= b.y + 1e-6) || null;
      let text = '';
      if (over && under && over === under) {
        text = tx(`Ein- und Austritt liegen auf der Berme ${over.nr}.`, `Entry and exit both lie on berm ${over.nr}.`);
      } else if (over && under) {
        text = tx(`Der Gleitkörper liegt zwischen Berme ${over.nr} und Berme ${under.nr}: Es rutscht nur der Teil der Böschung dazwischen.`, `The sliding body lies between berm ${over.nr} and berm ${under.nr}: only the part of the slope in between slides.`);
      } else if (over) {
        text = tx(`Der Kreis tritt auf oder über der Berme ${over.nr} aus: Es rutscht nur der Teil der Böschung darüber, die Teile darunter bleiben stehen.`, `The circle exits on or above berm ${over.nr}: only the part of the slope above it slides, the parts below stay in place.`);
      } else if (under) {
        text = tx(`Der Kreis tritt auf oder unter der Berme ${under.nr} ein: Er erfasst nur den Teil der Böschung darunter.`, `The circle enters on or below berm ${under.nr}: it only takes in the part of the slope below it.`);
      } else {
        const top = berms[berms.length - 1].nr;
        text = tx(`Der Kreis tritt unter der Berme 1 aus und über der Berme ${top} ein: Der Gleitkörper umfasst alle Teile der Böschung.`, `The circle exits below berm 1 and enters above berm ${top}: the sliding body takes in all parts of the slope.`);
      }
      body += note(text);
    }
  }
  if ((sl.warnings || []).some((w) => w && w.code === 'slShallowC0')) {
    const shallow = shallowText(ctx, sl);
    body += given(tx(
      `${shallow[0]} Gesucht wird ${shallow[2]}erst ab einer Mindestbreite des Gleitkörpers${search.thin ? '' : ` (b_min${finite(g.minWidth) ? ` = ${f.len(g.minWidth)} m` : ''})`}.`,
      `${shallow[1]} The search ${shallow[3]}starts at a minimum width of the sliding body${search.thin ? '' : ` (b_min${finite(g.minWidth) ? ` = ${f.len(g.minWidth)} m` : ''})`}.`,
    ));
  }
  if (ctx.explain) {
    body += why(tx('Warum ein Kreis?', 'Why a circle?'), [
      tx('Bruchflächen in Böschungen sind oft etwa kreisförmig gekrümmt. Ein Kreis ist mit Mittelpunkt und Radius einfach beschrieben, und um seinen Mittelpunkt lassen sich die Kräfte bequem summieren. So kann man sehr viele Kreise durchrechnen und den ungünstigsten nehmen.',
        'Failure surfaces in slopes are often roughly circular. A circle is simply described by its centre and radius, and the forces can conveniently be summed about its centre. So very many circles can be calculated and the least favourable one taken.'),
    ]);
  }
  addStep(ctx, L('Massgebender Gleitkreis', 'Governing slip circle'), body);
}

function slicesStep(ctx, sl) {
  const c = sl.circle;
  const f = ctx.f;
  const S = ctx.S;
  const slices = c.slices;
  const { hasP, hasU } = sliceLoads(sl, slices);
  const load = hasP ? '(W_i + P_i)' : 'W_i';
  const net = hasP || hasU ? `(W_i${hasP ? ' + P_i' : ''}${hasU ? ' - U_i' : ''})` : 'W_i';
  const Zi = `${S.Z}_i`;
  const Ai = `${S.A}_i`;
  const ma = 'm_{\\alpha,i}';
  const edges = bermsOf(sl.geometry).length ? { de: ', Bermenkanten', en: ', berm edges' } : { de: '', en: '' };
  let body = note(tx(
    `Der Gleitkörper wird in ${slices.length} lotrechte Lamellen geteilt: ${SLICES} gleich breite, dazu Grenzen an den Knicken des Geländes (Fuss${edges.de}, Böschungskante)${hasP ? ', an den Schichtgrenzen und an den Rändern der Auflast' : ' und an den Schichtgrenzen'} und schmalere an den steilen Enden des Kreises (höchstens 5° Bogen je Lamelle). Jede Lamelle liegt mit ihrer Basis in einer Schicht.`,
    `The sliding body is divided into ${slices.length} vertical slices: ${SLICES} of equal width, plus boundaries at the kinks of the ground surface (toe${edges.en}, top edge)${hasP ? ', at the layer boundaries and at the edges of the surcharge' : ' and at the layer boundaries'}, and narrower ones at the steep ends of the circle (at most 5° of arc per slice). The base of each slice lies in one layer.`,
  ));
  body += eq(`F = \\dfrac{\\sum ${Zi} / ${ma}}{\\sum ${Ai}}`);
  body += eq(`${Zi} = ${S.cI} \\cdot b_i + ${net} \\cdot \\tan${S.phiI},\\qquad ${Ai} = ${load} \\cdot \\sin\\alpha_i`);
  body += eq(`${ma} = \\cos\\alpha_i + \\dfrac{\\sin\\alpha_i \\cdot \\tan${S.phiI}}{F},\\qquad \\sin\\alpha_i = \\dfrac{x_i - x_M}{R}`);
  if (hasU) {
    body += eq(`U_i = u_i \\cdot b_i,\\qquad u_i = \\gamma_w \\cdot h_{w,i},\\qquad h_{w,i} = y_w - ${arcSym()}`);
    body += given(tx(
      'h_w,i ist die lotrechte Wasserhöhe über der Basis in der Mitte der Lamelle. y_w ist dort die Höhe der Wasserlinie, höchstens die des Geländes; liegt sie unter dem Kreis, ist h_w,i = 0.',
      'h_w,i is the vertical height of water above the base at the middle of the slice. y_w is the height of the water line there, at most that of the ground surface; if it lies below the circle, h_w,i = 0.',
    ));
  }
  if (ctx.design) {
    body += given(tx(
      `Mit Bemessungswerten: c_d und φ_d je Schicht, P_i aus q_d; F ist hier F_d.`,
      `With design values: c_d and φ_d per layer, P_i from q_d; F here is F_d.`,
    ));
  }
  body += given(tx(
    `${S.Z}_i: Widerstand der Lamelle aus Kohäsion und Reibung (ohne m_α), ${S.A}_i: ihr Antrieb. α ist die Neigung der Basis, positiv rechts vom Mittelpunkt (dort treibt die Lamelle), negativ links davon (dort hält sie). F steht auf beiden Seiten (in m_α).`,
    `${S.Z}_i: resistance of the slice from cohesion and friction (without m_α), ${S.A}_i: its driving force. α is the inclination of the base, positive right of the centre (there the slice drives), negative left of it (there it resists). F appears on both sides (in m_α).`,
  ));
  // Höhe und Gewicht mit Formel (Entscheid des Nutzers 25.12.2026, Lesertest: Beide Leser mussten die Kreisgleichung ergänzen)
  body += eq(`${arcSym()} = y_M - \\sqrt{R^2 - (x_i - x_M)^2},\\qquad h = ${groundSym()} - ${arcSym()}`);
  body += given(tx(
    'h ist die Höhe der Lamelle in ihrer Mitte x_i, vom Gelände bis zum Kreis. y_Gelände und y_Kreis sind die Höhen des Geländes und des Kreises dort. x_i zählt ab der Böschungskante (links davon negativ), y ab dem Fuss.',
    'h is the height of the slice at its middle x_i, from the ground surface to the circle. y_ground and y_circle are the heights of the ground surface and of the circle there. x_i is measured from the top edge of the slope (negative to its left), y from the toe.',
  ));
  const [left, mid, right] = [L('links', 'left'), L('Mitte', 'middle'), L('rechts', 'right')].map((t) => `\\text{${t}}`);
  const single = sl.geometry.layers.length === 1;
  body += eq(single ? 'W_i \\approx b_i \\cdot \\gamma \\cdot h' : 'W_i \\approx b_i \\cdot \\sum \\gamma_j \\cdot h_j');
  body += eq(single
    ? `W_i = b_i \\cdot \\gamma \\cdot \\dfrac{h_{${left}} + 4 \\cdot h_{${mid}} + h_{${right}}}{6}`
    : `W_i = b_i \\cdot \\dfrac{g_{${left}} + 4 \\cdot g_{${mid}} + g_{${right}}}{6},\\qquad g = \\sum \\gamma_j \\cdot h_j`);
  body += given(tx(
    `W_i ist das Gewicht der Lamelle. Von Hand genügt die erste Zeile mit der Höhe in der Mitte. Die App rechnet mit der zweiten: Höhen am linken Rand, in der Mitte und am rechten Rand.${single ? '' : ' h_j ist die Teilhöhe in der Schicht j; alle zusammen geben h.'}`,
    `W_i is the weight of the slice. By hand the first line with the height at the middle is enough. The app uses the second: heights at the left edge, in the middle and at the right edge.${single ? '' : ' h_j is the part of the height in layer j; all together give h.'}`,
  ));
  if (!ctx.explain) {
    body += given(tx(
      `Teilung: ${SLICES} gleich breite Lamellen, zusätzlich geteilt an Fuss${edges.de}, Böschungskante${hasP ? ', Schichtgrenzen und Rändern der Auflast' : ' und Schichtgrenzen'} sowie an den steilen Enden des Kreises (höchstens 5° Bogen je Lamelle). Das gibt ${slices.length} Lamellen.`,
      `Division: ${SLICES} slices of equal width, additionally divided at the toe${edges.en}, the top edge${hasP ? ', layer boundaries and the edges of the surcharge' : ' and layer boundaries'} and at the steep ends of the circle (at most 5° of arc per slice). This gives ${slices.length} slices.`,
    ));
  }
  // Auflast eingegeben, aber hinter dem Kreis: Die Spalte P zeigt sonst ohne ein Wort lauter Nullen
  if (hasP && !slices.some((s) => finite(s.P) && s.P > EPS)) {
    body += given(tx('Die Auflast liegt neben dem Gleitkörper: P_i = 0 an jeder Lamelle.', 'The surcharge lies beside the sliding body: P_i = 0 at every slice.'));
  }
  body += sliceTableHtml(ctx, c, hasP, hasU);
  // eine Lamelle mit Zahlen: die mit dem grössten Antrieb
  const ex = slices.reduce((best, s) => (finite(s.drive) && (!best || s.drive > best.drive) ? s : best), null);
  if (ex) body += exampleSlice(ctx, c, ex, hasP, hasU, sl.geometry);
  const sums = c.sums || {};
  body += res(`\\sum ${Zi} / ${ma} = ${underlined(`${f.force(sums.resist)}${unit('kN/m')}`)}`);
  body += res(`\\sum ${Ai} = ${underlined(`${f.force(sums.drive)}${unit('kN/m')}`)}`);
  if (ctx.explain) {
    body += why(tx('Warum Lamellen?', 'Why slices?'), [
      tx('Über dem Kreis ändern sich Höhe, Boden, Wasser und Neigung der Gleitfläche. In einer schmalen Lamelle ist das jeweils fast gleich: Man rechnet jede Lamelle für sich und zählt zusammen.',
        'Height, soil, water and the inclination of the slip surface change along the circle. Within a narrow slice they are almost constant: each slice is calculated on its own and the results are added.'),
      tx('Lamellen links vom Mittelpunkt haben ein negatives α: Ihr Gewicht wirkt gegen das Gleiten, ihr Antrieb ist negativ.',
        'Slices left of the centre have a negative α: their weight acts against sliding, their driving force is negative.'),
    ]);
  }
  addStep(ctx, L('Lamellen nach Bishop', 'Slices (Bishop)'), body);
}

// Sehr dünner Gleitkörper (grösster Antrieb unter 1 kN/m): Kräfte mit so vielen Stellen, dass er drei gültige Ziffern hat;
// sonst standen in der Beispiel-Lamelle lauter 0.00. Ist er unter 10 cm dick, bekommen auch Breiten, Lagen und Höhen so viele Stellen,
// dass h drei gültige Ziffern hat („0.007 · 19 · 0.000 ≈ 0.000041“ war nicht nachrechenbar)
function thinForces(ctx, slices) {
  const most = (Array.isArray(slices) ? slices : []).reduce((t, s) => (s && finite(s.drive) ? Math.max(t, s.drive) : t), 0);
  if (!(most > 0) || most >= 1) return ctx.f;
  const places = Math.max(ctx.d, Math.min(6, sigDecimals(most, 3)));
  const thick = slices.reduce((t, s) => (s && finite(s.h) ? Math.max(t, s.h) : t), 0);
  if (!(thick > 0) || thick >= 0.1) return { ...ctx.f, force: (v) => fixed(v, places) };
  const n = Math.max(ctx.f.fineDigits, Math.min(7, sigDecimals(thick, 3)));
  return { ...ctx.f, force: (v) => fixed(v, places), fineDigits: n, fine: (v) => fixed(v, n), height: (v) => fixed(v, n) };
}

// Auflast P und Wasserdruck U in den Lamellen eines Kreises (Spalten der Tabelle, Glieder der Formeln)
const sliceLoads = (sl, slices) => ({
  hasP: slices.some((s) => finite(s.P) && Math.abs(s.P) > EPS) || Boolean(sl.geometry.load && sl.geometry.load.q > 0),
  hasU: slices.some((s) => finite(s.U) && Math.abs(s.U) > EPS) || Boolean(sl.geometry.water),
});

const groundSym = () => `y_{\\text{${L('Gelände', 'ground')}}}`;
const arcSym = () => `y_{\\text{${L('Kreis', 'circle')}}}`;

// Lamellentabelle eines Kreises (massgebender oder eigener) mit Summenzeile und Einheiten; in der Übersicht zugeklappt.
// rowAttr: Attribut der Zeilen mit der Nummer der Lamelle (data-slice beim massgebenden, data-own-slice beim eigenen)
function sliceTableHtml(ctx, c, hasP, hasU, rowAttr = 'data-slice') {
  const f = ctx.f;
  const S = ctx.S;
  const slices = c.slices;
  let body = '';
  const head = [th('i', false), th('x'), th('b'), th('h'), th('α'), th('W')];
  if (hasP) head.push(th('P'));
  if (hasU) head.push(th('U = u·b'));
  head.push(th(ctx.design ? 'φ<sub>d</sub>' : 'φ'), th(ctx.design ? 'c<sub>d</sub>' : 'c'), th('m<sub>α</sub>'), th(`${S.Z}`), th(`${S.Z}/m<sub>α</sub>`), th(`${S.A}`));
  const rows = slices.map((s) => {
    const cells = [td(s.i, false), td(htmlNum(f.fine(s.xM))), td(f.fine(s.b)), td(f.height(s.h)), td(htmlNum(f.alpha(s.alpha))), td(f.force(s.W))];
    if (hasP) cells.push(td(f.force(s.P)));
    if (hasU) cells.push(td(f.force(s.U)));
    cells.push(td(f.soil(s.phi)), td(f.soil(s.c)), td(f.mAlpha(s.mAlpha)), td(htmlNum(f.force(s.num))), td(htmlNum(f.force(s.resist))), td(htmlNum(f.force(s.drive))));
    return `<tr ${rowAttr}="${s.i}">${cells.join('')}</tr>`;
  });
  const sums = c.sums || {};
  const numSum = slices.reduce((t, s) => t + (finite(s.num) ? s.num : 0), 0);
  const bSum = slices.reduce((t, s) => t + (finite(s.b) ? s.b : 0), 0);
  const footCells = [td('Σ', false), td(''), td(f.len(bSum)), td(''), td(''), td(f.force(sums.W))];
  if (hasP) footCells.push(td(f.force(sums.P)));
  if (hasU) footCells.push(td(f.force(sums.U)));
  footCells.push(td(''), td(''), td(''), td(htmlNum(f.force(numSum))), td(htmlNum(f.force(sums.resist))), td(htmlNum(f.force(sums.drive))));
  const foot = `<tr class="sum">${footCells.join('')}</tr>`;
  const table = tableHtml('gb-sol-slices', head, rows, foot);
  const units = unitsLine(tx(
    `x (Mitte der Lamelle), b, h in m; α, ${S.phiT} in °; ${S.cT} in kN/m²; W${hasP ? ', P' : ''}${hasU ? ', U' : ''}, ${S.Z}, ${S.A} in kN/m; m_α mit F = ${f.small(mF(c))}${rowAttr === 'data-slice' && finite(c.F) && c.F > 0 ? ' aus dem nächsten Schritt' : ''}`,
    `x (middle of the slice), b, h in m; α, ${S.phiT} in °; ${S.cT} in kN/m²; W${hasP ? ', P' : ''}${hasU ? ', U' : ''}, ${S.Z}, ${S.A} in kN/m; m_α with F = ${f.small(mF(c))}${rowAttr === 'data-slice' && finite(c.F) && c.F > 0 ? ' from the next step' : ''}`,
  ));
  if (ctx.mode === 'overview') {
    const summary = escapeHtml(L(`Lamellentabelle (${slices.length} Lamellen)`, `Table of slices (${slices.length} slices)`));
    body += `<details class="sol-details gb-sol-slices-box"><summary>${summary}</summary>${table}${units}</details>`;
  } else {
    body += table + units;
  }
  return body;
}

// Gewicht der Lamelle: Teilhöhen je Schicht zwischen Kreis und Gelände (gleiche Wichte zusammengezählt), oben zuerst
function sliceWeight(g, s) {
  const parts = [];
  for (const l of g.layers) {
    const h = Math.min(s.yG, l.yTop ?? Infinity) - Math.max(s.yB, l.yBottom ?? -Infinity);
    if (!(h > 1e-9)) continue;
    const last = parts[parts.length - 1];
    if (last && last.gamma === l.gamma) last.h += h;
    else parts.push({ gamma: l.gamma, h });
  }
  const sum = parts.reduce((t, p) => t + p.gamma * p.h, 0) * s.b;
  return Math.abs(sum - s.W) <= 0.01 * s.W ? parts : null; // W aus den Höhen links, Mitte, rechts (Simpson); mit der Mitte allein bis rund 0.1 % daneben
}

function exampleSlice(ctx, c, s, anyP, anyU, g = null) {
  const f = ctx.f;
  const S = ctx.S;
  const i = s.i;
  // nur, was an dieser Lamelle wirkt (keine Zeile „U = 0.00 · 0.13 = 0.00“)
  const hasP = anyP && finite(s.P) && s.P > EPS;
  const hasU = anyU && finite(s.U) && s.U > EPS;
  const b = f.fine(s.b);
  const cc = f.soil(s.c);
  const phi = f.soil(s.phi);
  const a = f.alpha(s.alpha);
  const W = f.force(s.W);
  const P = hasP ? f.force(s.P) : '0';
  const U = hasU ? f.force(s.U) : '0';
  const F = f.small(mF(c));
  let out = sub(tx(`Beispiel: Lamelle ${i} (grösster Antrieb)`, `Example: slice ${i} (largest driving force)`));
  if (finite(s.yG) && finite(s.yB) && finite(s.xM) && c.center && finite(c.center.x) && finite(c.center.y)) {
    const dg = f.fineDigits;
    const [yG, yM, xi, xM, R] = [s.yG, c.center.y, s.xM, c.center.x, c.R].map((v) => fixed(v, dg));
    const h = fixed(s.h, dg);
    // in kurzen Zeilen: In einer einzigen lief die Rechnung am Handy über den Rand
    const [dx, yK] = [fixed(s.xM - c.center.x, dg), fixed(s.yB, dg)];
    out += eq(`x_{${i}} - x_M = ${xi} - ${par(xM)} ${relation(Number(xi) - Number(xM), dx)} ${dx}${unit('m')}`);
    out += eq(`${arcSym()} = ${yM} - \\sqrt{${R}^2 - ${par(dx)}^2} ${relation(Number(yM) - Math.sqrt(Math.max(0, Number(R) ** 2 - Number(dx) ** 2)), yK)} ${yK}${unit('m')}`);
    out += eq(`h = ${yG} - ${par(yK)} ${relation(Number(yG) - Number(yK), h)} ${h}${unit('m')}`);
  }
  const parts = g && finite(s.yG) && finite(s.yB) ? sliceWeight(g, s) : null;
  if (parts) {
    const list = parts.map((p) => ({ g: plainNum(p.gamma), h: fixed(p.h, f.fineDigits) }));
    const inner = list.map((p) => `${p.g} \\cdot ${p.h}`).join(' + ');
    out += eq(line(`W_{${i}}`, '', `${b} \\cdot ${list.length > 1 ? `(${inner})` : inner}`, W, 'kN/m', Number(b) * list.reduce((t, p) => t + Number(p.g) * Number(p.h), 0), false));
  }
  if (finite(s.xM) && c.center && finite(c.center.x)) {
    // so viele Stellen, dass α aus den gezeigten Zahlen herauskommt (kleine Kreise brauchen mehr als 2)
    const parts3 = (n) => [s.xM, c.center.x, c.R].map((v) => fixed(v, n));
    const angle = ([p, q, r]) => (Math.asin(Math.max(-1, Math.min(1, (Number(p) - Number(q)) / Number(r)))) * 180) / Math.PI;
    let places = f.fineDigits;
    while (places < 4 && f.alpha(angle(parts3(places))) !== a) places++;
    const [x, xM, R] = parts3(places);
    out += eq(`\\alpha_{${i}} = \\arcsin\\dfrac{x_{${i}} - x_M}{R} = \\arcsin\\dfrac{${x} - ${par(xM)}}{${R}} ${relation(angle([x, xM, R]), a)} ${a}^\\circ`);
  }
  // Auflast und Wasser mit Zahlen: an dieser Lamelle oder, wenn sie hier fehlen, an der mit dem grössten Wert
  if (hasP) out += loadRow(ctx, s);
  if (hasU) out += waterRow(ctx, s, g);
  const netNum = hasP || hasU ? `(${W}${hasP ? ` + ${P}` : ''}${hasU ? ` - ${U}` : ''})` : W;
  const netCalc = Number(W) + Number(P) - Number(U);
  const Z = f.force(s.num);
  out += eq(line(`${S.Z}_{${i}}`, '', `${cc} \\cdot ${b} + ${netNum} \\cdot \\tan ${phi}^\\circ`, Z, 'kN/m', Number(cc) * Number(b) + netCalc * tanD(phi), false));
  const A = f.force(s.drive);
  const loadNum = hasP ? `(${W} + ${P})` : W;
  out += eq(line(`${S.A}_{${i}}`, '', `${loadNum} \\cdot \\sin ${a}^\\circ`, A, 'kN/m', (Number(W) + Number(P)) * sinD(a), false));
  const m = f.mAlpha(s.mAlpha);
  out += eq(line(`m_{\\alpha,${i}}`, '', `\\cos ${a}^\\circ + \\dfrac{\\sin ${a}^\\circ \\cdot \\tan ${phi}^\\circ}{${F}}`, m, '', cosD(a) + (sinD(a) * tanD(phi)) / Number(F), false));
  const r = f.force(s.resist);
  out += eq(line(`\\dfrac{${S.Z}_{${i}}}{m_{\\alpha,${i}}}`, '', `\\dfrac{${Z}}{${m}}`, r, 'kN/m', Number(Z) / Number(m), false));
  const most = (key) => (Array.isArray(c.slices) ? c.slices : []).reduce((best, q) => (finite(q[key]) && q[key] > EPS && (!best || q[key] > best[key]) ? q : best), null);
  const [load, wet] = [anyP && !hasP ? most('P') : null, anyU && !hasU ? most('U') : null];
  if (load || wet) {
    out += given(load && wet
      ? tx('An dieser Lamelle gibt es weder Auflast noch Wasser. So rechnet man P und U an anderen:', 'This slice has neither surcharge nor water. P and U at other slices:')
      : load ? tx('An dieser Lamelle gibt es keine Auflast. So rechnet man P an einer anderen:', 'This slice has no surcharge. P at another slice:')
        : tx('An dieser Lamelle gibt es kein Wasser. So rechnet man U an einer anderen:', 'This slice has no water. U at another slice:'));
    if (load) out += loadRow(ctx, load);
    if (wet) out += waterRow(ctx, wet, g);
  }
  return out;
}

// P_i = q · b_i; b wie beim Gewicht mit 3 Stellen, sonst geht die Zeile bei schmalen Lamellen nicht auf
function loadRow(ctx, s) {
  const f = ctx.f;
  const b = fixed(s.b, f.fineDigits);
  const q = plainNum(Math.round((s.P / s.b) * 1000) / 1000);
  return eq(line(`P_{${s.i}}`, `${ctx.design ? 'q_d' : 'q'} \\cdot b_{${s.i}}`, `${q} \\cdot ${b}`, f.force(s.P), 'kN/m', Number(q) * Number(b), false));
}

// h_w,i = y_w − y der Basis, mit der Wasserlinie über der Mitte der Lamelle (höchstens das Gelände)
function headRow(s, gw, n, base) {
  if (!finite(s.yB) || !finite(s.u)) return '';
  const [yw, yB, h] = [fixed(s.yB + s.u / gw, n), fixed(s.yB, n), fixed(s.u / gw, n)];
  return eq(line(`h_{w,${s.i}}`, `y_w - ${base}`, `${yw} - ${par(yB)}`, h, 'm', Number(yw) - Number(yB), false));
}

// u_i = γ_w · h_w,i und U_i = u_i · b_i
function waterRow(ctx, s, g) {
  const f = ctx.f;
  const gw = g && finite(g.gammaW) && g.gammaW > 0 ? g.gammaW : 10;
  const u = f.force(s.u);
  const h = fixed(s.u / gw, f.fineDigits);
  const b = fixed(s.b, f.fineDigits);
  return headRow(s, gw, f.fineDigits, arcSym())
    + eq(line(`u_{${s.i}}`, `\\gamma_w \\cdot h_{w,${s.i}}`, `${plainNum(gw)} \\cdot ${h}`, u, 'kN/m^2', gw * Number(h), false))
    + eq(line(`U_{${s.i}}`, `u_{${s.i}} \\cdot b_{${s.i}}`, `${u} \\cdot ${b}`, f.force(s.U), 'kN/m', Number(u) * Number(b), false));
}

// Folge der Iteration eines Kreises; brief (eigener Kreis): ohne den Satz zu Start und Schluss
function iterationHtml(ctx, c, brief = false) {
  const f = ctx.f;
  const its = Array.isArray(c.iterations) ? c.iterations.filter(finite) : [];
  let body = '';
  if (its.length) {
    if (!brief) {
      body += given(tx(
        `Start mit F_0 = ${plainNum(its[0])}. Schluss, sobald F_neu und F_k um weniger als 10⁻⁶ (relativ) voneinander abweichen; dann gilt F = F_neu.`,
        `Start with F_0 = ${plainNum(its[0])}. Stop as soon as F_new and F_k differ by less than 10⁻⁶ (relative); then F = F_new.`,
      ));
    }
    const term = (k) => `F_{${k}} = ${f.iter(its[k])}`;
    let list;
    if (its.length <= 8) list = its.map((_, k) => term(k));
    else list = [0, 1, 2, 3].map(term).concat(['\\dots'], [its.length - 3, its.length - 2, its.length - 1].map(term));
    body += eq(list.join(',\\qquad '));
    const steps = its.length - 1;
    body += note(tx(`${steps} ${steps === 1 ? 'Schritt' : 'Schritte'} bis zur Toleranz.`, `${steps} ${steps === 1 ? 'step' : 'steps'} to the tolerance.`));
  } else {
    // ohne Widerstand (φ = 0 und c = 0, oder der Wasserdruck trägt das ganze Gewicht) gibt es nichts zu iterieren
    const soil = c.slices.some((s) => s.phi > 0 || s.c > 0);
    body += soil ? given(tx(
      'Der Wasserdruck trägt hier das ganze Gewicht der Lamellen (U_i ≥ W_i): Es bleibt keine Reibung, F ist 0; es gibt nichts zu iterieren (m_α mit F = 1).',
      'The water pressure carries the whole weight of the slices here (U_i ≥ W_i): no friction remains, F is 0; there is nothing to iterate (m_α with F = 1).',
    )) : given(tx('Ohne Scherwiderstand (φ = 0 und c = 0) ist F = 0; es gibt nichts zu iterieren (m_α mit F = 1).', 'Without shear resistance (φ = 0 and c = 0) F = 0; there is nothing to iterate (m_α with F = 1).'));
  }
  return body;
}

// F strebt gegen 0: Die Gleichung hat kein F > 0 (Reibung ohne Kohäsion, Wasserdruck fast so gross wie das Gewicht)
const nearZero = (c) => finite(c.F) && c.F > 0 && c.F < 1e-4;
const nearZeroText = () => given(tx(
  'F ist hier praktisch 0: Nach Abzug des Wasserdrucks bleibt so wenig Reibung, dass die Gleichung keine Lösung F > 0 hat. F wird mit jedem Schritt kleiner; m_α wird dabei sehr gross und Z_i / m_α fast 0.',
  'F is practically 0 here: after subtracting the water pressure so little friction remains that the equation has no solution F > 0. F becomes smaller with every step; m_α becomes very large and S_i / m_α almost 0.',
));

function iterationStep(ctx, sl) {
  const c = sl.circle;
  const f = ctx.f;
  const S = ctx.S;
  const ma = 'm_{\\alpha,i}';
  let body = note(tx(
    'F steht auf beiden Seiten der Gleichung. Man schätzt F, rechnet damit m_α und ein neues F, nimmt den Mittelwert aus altem und neuem Wert und wiederholt, bis sich F nicht mehr ändert.',
    'F appears on both sides of the equation. One estimates F, uses it to calculate m_α and a new F, takes the mean of the old and the new value and repeats until F no longer changes.',
  ));
  body += eq(`F_{\\text{${L('neu', 'new')}}} = \\dfrac{\\sum ${S.Z}_i / ${ma}(F_k)}{\\sum ${S.A}_i},\\qquad F_{k+1} = \\dfrac{F_k + F_{\\text{${L('neu', 'new')}}}}{2}`);
  body += iterationHtml(ctx, c);
  const sums = c.sums || {};
  const a = f.force(sums.resist);
  const b = f.force(sums.drive);
  const Fshown = fixed(c.F, ctx.FdigitsCircle);
  body += res(line(`F_{\\text{${S.circle}}${S.fd}}`, `\\dfrac{\\sum ${S.Z}_i / ${ma}}{\\sum ${S.A}_i}`, `\\dfrac{${a}}{${b}}`, Fshown, '', Number(a) / Number(b)));
  if (nearZero(c)) body += nearZeroText();
  else body += note(tx('Mit diesem F ergeben beide Seiten der Gleichung denselben Wert: Die Tabelle oben ist damit gerechnet.', 'With this F both sides of the equation give the same value: the table above is calculated with it.'));
  if (ctx.explain) {
    body += why(tx('Warum die Mittelung?', 'Why the averaging?'), [
      tx('Ohne Mittelung kann die Folge hin und her springen. Der Mittelwert aus altem und neuem F dämpft das, die Folge läuft ruhig auf den Endwert zu.',
        'Without averaging the sequence can jump back and forth. The mean of the old and the new F damps this, and the sequence approaches the final value smoothly.'),
    ]);
  }
  addStep(ctx, L('Iteration und Sicherheit', 'Iteration and factor of safety'), body);
}

// ---------- Eigener Gleitkreis (sl.ownCircle) ----------

// Stellen, mit denen sich zwei Sicherheiten in der Anzeige unterscheiden (mindestens m, höchstens 6)
function apartDigits(a, b, m) {
  let n = m;
  while (n < 6 && fixed(a, n) === fixed(b, n)) n++;
  return n;
}

// Eigener Kreis nach dem massgebenden, vor dem Nachweis: Eingabe M_e und R_e, Ein- und Austritt, Breite (b_min gilt hier
// nicht), Lamellentabelle (Übersicht zugeklappt), Iteration (nur Prüfung und Erklärt), F_eigen und der Vergleich mit dem
// gesuchten Kreis. Ein ungültiger Kreis zeigt nur die Eingabe und den Grund. Das Urteil bleibt beim gesuchten Kreis.
function ownCircleStep(ctx, sl) {
  const oc = sl.ownCircle;
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  const title = L('Eigener Gleitkreis (Kontrolle)', 'User-defined slip circle (check)');
  const e = L('e', 'own');
  const Fown = `F_{\\text{${L('eigen', 'own')}}${S.fd}}`;
  const input = oc.input && typeof oc.input === 'object' ? oc.input : {};
  const num = (v) => (finite(v) ? f.len(v) : '\\text{–}');
  let body = note(tx(
    'Zur Kontrolle wird ein vorgegebener Kreis nach Bishop nachgerechnet, z. B. ein Kreis aus einem anderen Programm. Es gelten dieselben Regeln wie bei der Suche (Lamellen, Schichten, Wasser, Auflast), nur die Mindestbreite b_min nicht.',
    'As a check, a given circle is recalculated with Bishop’s method, e.g. a circle from another program. The same rules apply as in the search (slices, layers, water, surcharge), only the minimum width b_min does not.',
  ));
  body += givenRes(`M_{\\text{${e}}}\\,(x \\mid y) = (${num(input.x)} \\mid ${num(input.y)})${unit('m')},\\qquad R_{\\text{${e}}} = ${num(input.R)}${unit('m')}`);
  if (!oc.valid || !Array.isArray(oc.slices) || !oc.slices.length || !oc.entry || !oc.exit || !finite(oc.F)) {
    const text = message({ code: 'slOwnCircleInvalid', params: { reason: oc.reason, x: input.x, y: input.y, R: input.R } }, { decimals: ctx.d });
    body += given(tx(text, text));
    addStep(ctx, title, body);
    return;
  }
  const pt = (p) => `(${htmlNum(f.len(p.x))} | ${htmlNum(f.len(p.y))})`;
  // Ein eigener Kreis kann auch ganz auf der Krone oder ganz vor dem Fuss liegen
  const where = (p, isEntry) => {
    if (near(p.y, g.H) && p.x > -1e-6) return L('auf der Krone', 'on the crest');
    if (g.toe && near(p.y, g.toe.y) && p.x < g.toe.x - 1e-6) return L('vor dem Fuss', 'in front of the toe');
    return pointWhere(g, p, isEntry);
  };
  const width = finite(oc.width) ? oc.width : oc.entry.x - oc.exit.x;
  body += given(tx(
    `Eintritt (rechts, ${where(oc.entry, true)}) bei ${pt(oc.entry)} m, Austritt (links, ${where(oc.exit, false)}) bei ${pt(oc.exit)} m; Breite des Gleitkörpers ${f.len(width)} m.`,
    `Entry (right, ${where(oc.entry, true)}) at ${pt(oc.entry)} m, exit (left, ${where(oc.exit, false)}) at ${pt(oc.exit)} m; width of the sliding body ${f.len(width)} m.`,
  ));
  const minWidth = finite(oc.minWidth) ? oc.minWidth : g.minWidth;
  const bmin = finite(minWidth) ? ` = ${f.len(minWidth)} m` : '';
  body += given(finite(minWidth) && width < minWidth - 1e-9
    ? tx(`Der Gleitkörper ist schmaler als b_min${bmin}. Für den eigenen Kreis gilt b_min nicht: Die Mindestbreite begrenzt nur die Suche.`,
      `The sliding body is narrower than b_min${bmin}. For your own circle b_min does not apply: the minimum width only limits the search.`)
    : tx(`Für den eigenen Kreis gilt b_min${bmin} nicht: Die Mindestbreite begrenzt nur die Suche.`,
      `For your own circle b_min${bmin} does not apply: the minimum width only limits the search.`));
  const ma = 'm_{\\alpha,i}';
  const { hasP, hasU } = sliceLoads(sl, oc.slices);
  body += note(tx(
    `${oc.slices.length} Lamellen, Formeln und Iteration wie beim massgebenden Kreis.`,
    `${oc.slices.length} slices, formulas and iteration as for the governing circle.`,
  ));
  body += sliceTableHtml(ctx, oc, hasP, hasU, 'data-own-slice');
  if (ctx.mode !== 'overview') body += iterationHtml(ctx, oc, true);
  // mit dem Umschalter (compare.governs): verglichen wird mit dem massgebenden F, das auch die freie Fläche sein kann
  const gov = oc.compare && oc.compare.governs ? oc.compare.governs : null;
  const Fmin = gov && finite(oc.compare.F) ? oc.compare.F : sl.circle && finite(sl.circle.F) ? sl.circle.F : null;
  const lower = Boolean(oc.compare && oc.compare.lower);
  const same = Fmin !== null && !lower && Math.abs(oc.F - Fmin) <= 1e-4;
  const n = Fmin === null || same ? ctx.mid : apartDigits(oc.F, Fmin, ctx.mid);
  const sums = oc.sums || {};
  const a = f.force(sums.resist);
  const b = f.force(sums.drive);
  body += res(line(Fown, `\\dfrac{\\sum ${S.Z}_i / ${ma}}{\\sum ${S.A}_i}`, `\\dfrac{${a}}{${b}}`, fixed(oc.F, n), '', Number(a) / Number(b)));
  if (Fmin !== null) {
    const Fm = ctx.design ? 'F_{d}' : 'F_{\\min}';
    const rel = lower ? '<' : same ? '\\approx' : '>';
    body += eq(`${Fown} = ${fixed(oc.F, n)} ${rel} ${fixed(Fmin, n)} = ${Fm}`);
    if (lower) {
      const cmp = oc.compare;
      const params = { F: oc.F, Fmin, narrow: cmp.narrow, crown: cmp.crown, deep: cmp.deep, outside: cmp.outside, minWidth, design: Boolean(ctx.design) };
      if (gov) params.governs = gov;
      if (gov === 'infinite' && sl.infinite && sl.infinite.governing) params.layer = sl.infinite.governing.nr;
      const text = message({ code: 'slOwnCircleLower', params }, { decimals: ctx.d });
      body += given(tx(text, text));
    } else if (gov === 'infinite') {
      // F∞ einer Schicht ohne Kohäsion ist massgebend (Entscheid vom 21.12.2026)
      const nr = sl.infinite && sl.infinite.governing ? sl.infinite.governing.nr : '';
      body += given(tx(`Die unendlich lange Böschung (Schicht ${nr}) bleibt massgebend; das Urteil gilt für sie.`, `The infinite slope (layer ${nr}) remains governing; the verdict applies to it.`));
    } else if (gov === 'free') {
      body += given(tx('Die freie Gleitfläche nach Spencer (nächster Abschnitt) bleibt massgebend; das Urteil gilt für sie.', 'The free slip surface (Spencer, next section) remains governing; the verdict applies to it.'));
    } else {
      body += given(tx('Der Kreis aus der Suche bleibt massgebend; das Urteil gilt für ihn.', 'The circle found by the search still governs; the verdict applies to it.'));
    }
  }
  if (ctx.explain) {
    body += why(tx('Wozu einen eigenen Kreis prüfen?', 'Why check your own circle?'), [
      tx('So lässt sich ein Kreis aus einem anderen Programm oder aus einer Handrechnung mit denselben Annahmen nachrechnen. Weichen die Sicherheiten ab, liegt es oft an der Einteilung der Lamellen, an Wasser und Auflast oder am Verfahren.',
        'This way a circle from another program or from a hand calculation can be recalculated with the same assumptions. If the factors of safety differ, the reason is often the division into slices, water and surcharge or the method.'),
      tx('b_min hält die Suche von sehr kleinen Kreisen dicht unter der Oberfläche fern. Massgebend bleibt der Kreis aus der Suche; ist ein eigener Kreis ungünstiger, lohnt sich ein genauerer Blick auf ihn.',
        'b_min keeps the search away from very small circles just below the surface. The circle found by the search still governs; if your own circle is less favourable, it deserves a closer look.'),
    ]);
  }
  addStep(ctx, title, body);
}

// ---------- Freie Gleitfläche nach Spencer (sl.free) ----------

// Umschalter an? Ohne Umschalter fehlt sl.free ganz (dann bleibt jeder Schritt wie bisher); null = keine Fläche
const freeShown = (sl) => Boolean(sl) && sl.free !== undefined;
const freeValid = (j) => Boolean(j && typeof j === 'object' && Array.isArray(j.slices) && j.slices.length && Array.isArray(j.nodes)
  && j.nodes.length >= 2 && j.entry && j.exit && finite(j.F) && j.F > 0 && finite(j.theta));
// negative Zahl in TeX in Klammern: (-9.00)
// Restwert, der gerundet 0 ist, ohne Vorzeichen („0.00“ statt „-0.00“)
const zeroFixed = (v, n) => {
  const s = fixed(v, n);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
};

// Lage eines Endes der Fläche (die Suche schiebt Ein- und Austritt entlang des Geländes: Toleranz 1 mm)
function freeWhere(g, p) {
  const tol = 1e-3;
  const berm = bermsOf(g).find((b) => Math.abs(p.y - b.y) < tol && p.x >= b.xL - tol && p.x <= b.xR + tol) || null;
  if (berm) return L(`auf der Berme ${berm.nr}`, `on berm ${berm.nr}`);
  if (Math.abs(p.y - g.H) < tol && Math.abs(p.x) < tol) return L('an der Böschungskante', 'at the top edge of the slope');
  if (Math.abs(p.y - g.H) < tol && p.x > -tol) return L('auf der Krone', 'on the crest');
  if (g.toe && Math.abs(p.x - g.toe.x) < tol && Math.abs(p.y - g.toe.y) < tol) return L('im Fuss', 'at the toe');
  if (g.toe && Math.abs(p.y - g.toe.y) < tol && p.x < g.toe.x) return L('vor dem Fuss', 'in front of the toe');
  return L('auf der Böschung', 'on the slope face');
}

// Tabelle in der Übersicht zugeklappt, sonst offen
function boxed(ctx, cls, summary, html) {
  if (ctx.mode !== 'overview') return html;
  return `<details class="sol-details ${cls}"><summary>${escapeHtml(summary)}</summary>${html}</details>`;
}

// Knoten der Fläche mit der Neigung des Abschnitts zum nächsten Knoten; in der Übersicht zugeklappt
function freeNodesHtml(ctx, j) {
  const f = ctx.f;
  const head = [th('i', false), th('x'), th('y'), th('α')];
  const rows = j.nodes.map((p, k) => {
    const q = j.nodes[k + 1];
    const a = q ? (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI : null;
    return `<tr data-free-node="${k + 1}">${[td(k + 1, false), td(htmlNum(f.len(p.x))), td(htmlNum(f.len(p.y))), td(a === null ? '' : htmlNum(f.alpha(a)))].join('')}</tr>`;
  });
  const table = tableHtml('gb-sol-free-nodes', head, rows);
  const units = unitsLine(tx(
    'x, y in m; α in °: Neigung des Abschnitts bis zum nächsten Knoten (nimmt zum Eintritt hin nie ab)',
    'x, y in m; α in °: inclination of the segment up to the next node (never decreases towards the entry)',
  ));
  return boxed(ctx, 'gb-sol-nodes-box', L(`Knoten der Gleitfläche (${j.nodes.length} Knoten)`, `Nodes of the slip surface (${j.nodes.length} nodes)`), table + units);
}

const S_PHI = (ctx) => (ctx.design ? 'φ_d' : 'φ');

// Grenzwinkel nach Rankine je Schicht, die die Fläche schneidet: α ≤ 45° + φ/2 zum Eintritt, α ≥ −(45° − φ/2) zum
// Austritt (φ wie in der Rechnung, mit SIA 267 φ_d)
function rankineText(ctx, sl, j) {
  const f = ctx.f;
  const layers = Array.isArray(sl.geometry.layers) ? sl.geometry.layers : [];
  const used = new Set(j.slices.map((s) => s.nr));
  const rows = layers.filter((l) => used.has(l.nr) && finite(l.phi));
  const num = (v) => designNum(v, 2);
  const one = (l) => `${f.soil(l.phi)}° → ${num(45 + l.phi / 2)}° / −${num(45 - l.phi / 2)}°`;
  const multi = layers.length > 1;
  const list = rows.map((l) => (multi ? [`Schicht ${l.nr}: ${S_PHI(ctx)} = ${one(l)}`, `layer ${l.nr}: ${S_PHI(ctx)} = ${one(l)}`] : [`${S_PHI(ctx)} = ${one(l)}`, `${S_PHI(ctx)} = ${one(l)}`]));
  return [list.map((x) => x[0]).join('; '), list.map((x) => x[1]).join('; ')];
}

// Zugriss am oberen Ende (j.crack): Ort und Tiefe, Grenze nach Rankine, Wasser im Riss
const crackOf = (j) => (j && j.crack && finite(j.crack.depth) && finite(j.crack.x) ? j.crack : null);
const crackWater = (j) => {
  const ck = crackOf(j);
  return ck && finite(ck.Pw) && ck.Pw > 0 && finite(ck.water) ? ck : null;
};
// z_0 mit den Zahlen der Schicht am Riss; q: Auflast über dem Riss (sie drückt den Boden zusammen, die Zugzone reicht um
// q/γ weniger tief)
function crackLimit(ctx, l, q = 0) {
  if (!l || !finite(l.c) || !finite(l.phi) || !(l.gamma > 0)) return '';
  const [cc, phi, g] = [ctx.f.soil(l.c), ctx.f.soil(l.phi), plainNum(l.gamma)];
  const z = (2 * l.c) / (l.gamma * tanD(45 - l.phi / 2)) - q / l.gamma;
  const calc = (2 * Number(cc)) / (Number(g) * tanD(45 - Number(phi) / 2));
  const qs = q > 0 ? ctx.f.soil(q) : '';
  return eq(line('z_0', '', `\\dfrac{2 \\cdot ${cc}}{${g} \\cdot \\tan(45^\\circ - ${phi}^\\circ/2)}${q > 0 ? ` - \\dfrac{${qs}}{${g}}` : ''}`, ctx.f.len(z), 'm', calc - (q > 0 ? Number(qs) / Number(g) : 0), false));
}
// Zugzone am Rissgrund mit Zahlen, wenn Wasser im Riss steht oder der Riss mehrere Schichten schneidet (dann gibt es kein z_0
// aus einer Formel): σ'_v aus Boden, Auflast und Wasser, σ'_v · tan(45° − φ/2) ≤ 2 · c
function crackStress(ctx, g, ck, q) {
  const f = ctx.f;
  const parts = g.layers.map((l) => ({ l, h: Math.min(ck.yTop, l.yTop ?? Infinity) - Math.max(ck.yBottom, l.yBottom ?? -Infinity) })).filter((p) => p.h > 1e-9);
  if (!parts.length) return '';
  const low = parts[parts.length - 1].l;
  const gw = finite(g.gammaW) ? g.gammaW : 10;
  const hw = finite(ck.water) && ck.water > 0 ? ck.water : 0;
  const sv = parts.reduce((t, p) => t + p.l.gamma * p.h, 0) + q - gw * hw;
  const list = parts.map((p) => [plainNum(p.l.gamma), f.len(p.h)]);
  const [qs, hs, s] = [q > 0 ? f.soil(q) : '', hw > 0 ? f.len(hw) : '', f.force(sv)];
  const calc = list.reduce((t, [a, b]) => t + Number(a) * Number(b), 0) + Number(qs || 0) - (hs ? gw * Number(hs) : 0);
  const [cc, phi] = [f.soil(low.c), f.soil(low.phi)];
  const left = sv * tanD(45 - low.phi / 2);
  const shown = f.force(left);
  const limit = f.force(2 * low.c);
  let out = eq(line("\\sigma'_v", '', `${list.map(([a, b]) => `${a} \\cdot ${b}`).join(' + ')}${qs ? ` + ${qs}` : ''}${hs ? ` - ${plainNum(gw)} \\cdot ${hs}` : ''}`, s, 'kN/m^2', calc, false));
  out += eq(`${s} \\cdot \\tan(45^\\circ - ${phi}^\\circ/2) ${relation(Number(s) * tanD(45 - Number(phi) / 2), shown)} ${shown} ${Number(shown) > Number(limit) ? '\\approx' : '\\le'} 2 \\cdot ${cc} ${relation(2 * Number(cc), limit)} ${limit}${unit('kN/m^2')}`);
  return out;
}
function freeCrackHtml(ctx, sl, j) {
  const ck = crackOf(j);
  if (!ck) return '';
  const f = ctx.f;
  const S = S_PHI(ctx);
  const c = ctx.design ? 'c_d' : 'c';
  const at = [`x = ${htmlNum(f.len(ck.x))} m, z_c = ${htmlNum(f.len(ck.depth))} m`, `y = ${htmlNum(f.len(ck.yTop))}`, `${htmlNum(f.len(ck.yBottom))} m`];
  let out = given(tx(
    `Zugriss: Bindiger Boden nimmt kaum Zug auf und kann oben lotrecht aufreissen. Der Gleitkörper endet deshalb an einem Riss bei ${at[0]} tief (von ${at[1]} bis ${at[2]}); am Riss wirkt keine Kohäsion. Der Riss steht dort, wo F am kleinsten wird, höchstens so tief wie die Zugzone nach Rankine.`,
    `Tension crack: cohesive soil can hardly take tension and may crack vertically near the top. The sliding body therefore ends at a crack at ${at[0]} deep (from ${at[1]} to ${at[2]}); no cohesion acts at the crack. The crack is placed where F becomes smallest, at most as deep as the tension zone by Rankine.`,
  ));
  // z_0 nur, wo es gilt: Riss in einer Schicht und ohne Wasser; eine Auflast über dem Riss zieht q/γ ab (Prüfrunde 3: z_0
  // stand ohne sie da, 1.20 statt 0.15 m). Sonst steht die Bedingung am Rissgrund mit Zahlen
  const w = crackWater(j);
  const layers = sl.geometry && Array.isArray(sl.geometry.layers) ? sl.geometry.layers : [];
  const load = sl.geometry && sl.geometry.load;
  const q = load && finite(load.q) && load.q > 0 && ck.x >= load.x1 - 1e-9 && ck.x <= (load.x2 ?? Infinity) + 1e-9 ? load.q : 0;
  const oneLayer = layers.some((l) => ck.yTop <= l.yTop + 1e-6 && (!finite(l.yBottom) || ck.yBottom >= l.yBottom - 1e-6));
  const z0 = !w && oneLayer ? `,\\qquad z_c \\le z_0 = \\dfrac{2 \\cdot ${c}}{\\gamma \\cdot \\tan(45^\\circ - ${S}/2)}${q > 0 ? ` - \\dfrac{${ctx.S.q}}{\\gamma}` : ''}` : '';
  out += eq(`\\sigma'_v \\cdot K_a - 2 \\cdot ${c} \\cdot \\sqrt{K_a} \\le 0,\\qquad K_a = \\tan^2(45^\\circ - ${S}/2)${z0}`);
  const terms = [['Bodengewicht', 'weight of the soil'], q > 0 ? ['Auflast', 'surcharge'] : null].filter(Boolean);
  out += given(tx(
    `σ'_v ist die lotrechte Spannung am Rissgrund: ${terms.map((t) => t[0]).join(' plus ')}${w ? ' minus Wasserdruck' : ''}.${q > 0 ? ' Der Riss steht unter der Auflast; sie drückt den Boden zusammen, die Zugzone reicht darum weniger tief.' : ''}`,
    `σ'_v is the vertical stress at the bottom of the crack: ${terms.map((t) => t[1]).join(' plus ')}${w ? ' minus water pressure' : ''}.${q > 0 ? ' The crack lies below the surcharge, which compresses the soil; the tension zone is therefore less deep.' : ''}`,
  ));
  if (z0) out += crackLimit(ctx, layers.find((l) => ck.yTop <= l.yTop + 1e-6 && (!finite(l.yBottom) || ck.yBottom >= l.yBottom - 1e-6)), q);
  else out += crackStress(ctx, sl.geometry, ck, q);
  if (w) {
    const gw = sl.geometry && finite(sl.geometry.gammaW) ? sl.geometry.gammaW : 10;
    const hw = f.len(w.water);
    out += given(tx(
      'Im Riss steht Wasser bis zum Wasserspiegel. Es drückt waagrecht zum Austritt hin auf die letzte Lamelle und greift h_w / 3 über dem Rissgrund an.',
      'Water stands in the crack up to the water table. It pushes horizontally towards the exit on the last slice and acts h_w / 3 above the bottom of the crack.',
    ));
    out += eq(line('P_w', '\\tfrac{1}{2} \\cdot \\gamma_w \\cdot h_w^2', `\\tfrac{1}{2} \\cdot ${gw} \\cdot ${hw}^2`, f.force(w.Pw), 'kN/m', 0.5 * gw * Number(hw) * Number(hw), false));
  }
  return out;
}

// Schritt 1: die ungünstigste freie Fläche (Suche, Regeln, Ein- und Austritt, Knoten)
function freeSurfaceStep(ctx, sl) {
  const j = sl.free;
  const g = sl.geometry;
  const f = ctx.f;
  const pt = (p) => `(${htmlNum(f.len(p.x))} | ${htmlNum(f.len(p.y))})`;
  let body = note(tx(
    'Gesucht ist die frei geformte Gleitfläche (ein Polygonzug mit Knickpunkten) mit der kleinsten Sicherheit nach Spencer. Die Suche beginnt bei den besten Kreisen der Kreissuche, bei Flächen entlang der Schichtgrenzen, bei Flächen unter den Grenzwinkeln nach Rankine, bei der ebenen Gleitfuge und bei anderen ebenen Flächen. Eine schnelle Grobsuche (Janbu vereinfacht, nur zum Vorsortieren) verschiebt Ein- und Austritt und die Knickpunkte; die besten Flächen rechnet die Feinsuche mit Spencer weiter, solange F kleiner wird.',
    'We look for the freely shaped slip surface (a polyline with kinks) with the smallest factor of safety by Spencer’s method. The search starts from the best circles of the circle search, from surfaces along the layer boundaries, from surfaces at Rankine’s limiting angles, from the planar slip surface and from other planar surfaces. A fast coarse search (simplified Janbu, only for pre-selection) moves the entry, the exit and the kinks; the fine search continues the best surfaces with Spencer as long as F decreases.',
  ));
  // Mit Auflast sucht Schritt 7 von searchFreeSurface getrennt weiter (Entscheid „Suche erweitern“ vom 25.12.2026)
  // (wie dort nur, wenn der Rand der Last im untersuchten Bereich liegt)
  if (g.load && finite(g.load.q) && g.load.q > 0 && g.load.x1 > g.xMin && g.load.x1 < g.xMax) {
    body += note(tx(
      'Wegen der Auflast prüft die Feinsuche zusätzlich Flächen mit einem Knick genau unter dem vorderen Rand der Last. Alle Flächen treten spätestens an der Böschungskante aus. Weiter hinten, auf der ebenen Krone, wäre es ein Grundbruch unter der Last und kein Böschungsbruch.',
      'Because of the surcharge, the fine search also checks surfaces with a kink exactly below the front edge of the load. All surfaces exit no further back than the top edge of the slope. Further back, on the level crest, it would be a bearing capacity failure under the load and not a slope failure.',
    ));
  }
  const search = j.search || {};
  if (finite(search.tested)) {
    const valid = finite(search.valid) ? search.valid : null;
    const sp = finite(search.spencerTested) ? search.spencerTested : null;
    const spOk = finite(search.spencerValid) ? search.spencerValid : null;
    body += given(tx(
      `Untersucht: ${search.tested} Flächen in der Grobsuche${valid !== null ? ` (${valid} zulässig)` : ''}${sp !== null ? `, ${sp} mit Spencer${spOk !== null ? ` (${spOk} mit Lösung)` : ''}` : ''}.`,
      `Examined: ${search.tested} surfaces in the coarse search${valid !== null ? ` (${valid} admissible)` : ''}${sp !== null ? `, ${sp} with Spencer${spOk !== null ? ` (${spOk} with a solution)` : ''}` : ''}.`,
    ));
  }
  const bmin = finite(g.minWidth) ? ` = ${f.len(g.minWidth)} m` : '';
  const tmin = finite(j.minThickness) && j.minThickness > 0 ? ` = b_min / 5 = ${f.len(j.minThickness)} m` : ' = b_min / 5';
  body += note(tx(
    `Zulässig ist eine Fläche unter vier Bedingungen. Ihre Neigung nimmt vom Austritt zum Eintritt nie ab, und kein Abschnitt ist steiler als 85°. Sie liegt ganz unter dem Gelände. Der Gleitkörper ist wie bei den Kreisen mindestens b_min${bmin} breit. Er ist mindestens t_min${tmin} dick (Dicke t: grösster lotrechter Abstand zwischen Gelände und Gleitfläche). An jeder Ecke der Fläche und an jedem Knick des Geländes muss die Tiefe unter dem Gelände zudem mindestens 2\u00a0% des waagrechten Abstands zum näheren Ende betragen. Ein dünnerer Streifen an der Oberfläche ist kein Gleitkörper; das oberflächliche Abrutschen deckt die unendlich lange Böschung ab.`,
    `A surface is admissible under four conditions. Its inclination never decreases from the exit to the entry, and no segment is steeper than 85°. It lies entirely below the ground surface. The sliding body is at least b_min${bmin} wide, as for the circles. It is at least t_min${tmin} thick (thickness t: largest vertical distance between the ground surface and the slip surface). At every corner of the surface and every kink of the ground, the depth below the ground surface must also be at least 2\u00a0% of the horizontal distance to the nearer end. A thinner strip at the surface is no sliding body; shallow sliding is covered by the infinite slope.`,
  ));
  const rk = rankineText(ctx, sl, j);
  body += note(tx(
    `Grenzwinkel nach Rankine: Kein Abschnitt ist steiler als der aktive Bruchkeil, α ≤ 45° + ${S_PHI(ctx)}/2 (zum Eintritt hin), oder steiler als der passive, α ≥ −(45° − ${S_PHI(ctx)}/2) (zum Austritt hin), mit ${S_PHI(ctx)} der Schicht in der Mitte des Abschnitts${rk[0] ? ` (${rk[0]})` : ''}.`,
    `Limit angles by Rankine: no segment is steeper than the active wedge, α ≤ 45° + ${S_PHI(ctx)}/2 (towards the entry), or steeper than the passive one, α ≥ −(45° − ${S_PHI(ctx)}/2) (towards the exit), with ${S_PHI(ctx)} of the layer in the middle of the segment${rk[1] ? ` (${rk[1]})` : ''}.`,
  ));
  const width = finite(j.width) ? j.width : j.entry.x - j.exit.x;
  const thick = finite(j.thickness) ? [`, Dicke t = ${f.len(j.thickness)} m (grösster lotrechter Abstand zum Gelände)`, `, thickness t = ${f.len(j.thickness)} m (largest vertical distance to the ground surface)`] : ['', ''];
  body += given(tx(
    `Eintritt (rechts, ${freeWhere(g, j.entry)}) bei ${pt(j.entry)} m, Austritt (links, ${freeWhere(g, j.exit)}) bei ${pt(j.exit)} m; Breite des Gleitkörpers ${f.len(width)} m${thick[0]}.`,
    `Entry (right, ${freeWhere(g, j.entry)}) at ${pt(j.entry)} m, exit (left, ${freeWhere(g, j.exit)}) at ${pt(j.exit)} m; width of the sliding body ${f.len(width)} m${thick[1]}.`,
  ));
  body += freeCrackHtml(ctx, sl, j);
  body += freeNodesHtml(ctx, j);
  if (ctx.explain) {
    const START = {
      circle: ['dem Gleitkreis aus der Suche', 'the slip circle found by the search'],
      grid: ['einem anderen guten Kreis der Kreissuche', 'another good circle of the circle search'],
      layer: ['einer Fläche entlang einer Schichtgrenze', 'a surface along a layer boundary'],
      rankine: ['einer Fläche unter den Grenzwinkeln nach Rankine', 'a surface at Rankine’s limiting angles'],
      wedge: ['der ebenen Gleitfuge', 'the planar slip surface'],
      // auch die flachen Ebenen, die ab dem Zugriss unter 45° + φ/2 zum Gelände abknicken (Änderungsprüfung 20.12.2026). Das Wort
      // „Zugriss“ steht hier nicht: Ohne Riss in der Lösung kommt es im Text nicht vor
      plane: [`einer anderen ebenen Fläche (eine flache auch mit einem Knick, ab dem sie unter 45° + ${ctx.S.phiT}/2 zum Gelände ansteigt)`, `another planar surface (a flat one possibly with a kink from which it rises to the ground at 45° + ${ctx.S.phiT}/2)`],
      edge: ['einer Fläche mit einem Knick unter dem vorderen Rand der Auflast', 'a surface with a kink below the front edge of the surcharge'],
    };
    const from = START[j.start];
    if (from) {
      body += given(tx(
        `Die ungünstigste Fläche ging aus ${from[0]} hervor (Startfläche der Suche).`,
        `The least favourable surface developed from ${from[1]} (starting surface of the search).`,
      ));
    }
    body += why(tx('Warum eine freie Gleitfläche?', 'Why a free slip surface?'), [
      tx('Ein Kreis ist eine bequeme, aber feste Form. Liegt im Boden eine dünne weiche Schicht oder darunter Fels, läuft die Bruchfläche ein Stück gerade in der weichen Schicht bzw. auf dem Fels. Ein Kreis schneidet eine solche Schicht nur kurz und verpasst diese Fläche; eine freie Fläche kann ihr folgen.',
        'A circle is a convenient but fixed shape. If there is a thin soft layer in the ground or rock below, the failure surface runs straight for a while in the soft layer or on the rock. A circle cuts such a layer only briefly and misses this surface; a free surface can follow it.'),
      tx('Spencer stellt das Gleichgewicht der Kräfte und der Momente um einen beliebigen Punkt auf. Darum braucht die Fläche keinen Mittelpunkt und darf jede zulässige Form haben.',
        'Spencer sets up the equilibrium of forces and of moments about an arbitrary point. The surface therefore needs no centre and may have any admissible shape.'),
      tx('Die Grenzwinkel nach Rankine sind die Neigungen der Bruchflächen im aktiven und im passiven Erddruck. Steilere Enden würden den Gleitkörper zu einer Form zwingen, für die das Verfahren unsinnige Lösungen geben kann.',
        'The limit angles by Rankine are the inclinations of the failure surfaces in active and passive earth pressure. Steeper ends would force the sliding body into a shape for which the method can give meaningless solutions.'),
      ...(j.start === 'edge' ? [tx('Hinter dem vorderen Rand drückt die Last auf den Gleitkörper, davor nicht. Darum steigt die Fläche unter der Last steiler an als davor. Ein Kreis kann diesen Knick nicht bilden.',
        'Behind its front edge the load presses on the sliding body; in front of the edge there is no load. The surface therefore rises more steeply below the load than in front of it. A circle cannot form this kink.')] : []),
    ]);
  }
  addStep(ctx, L('Ungünstigste freie Gleitfläche', 'Least favourable free slip surface'), body);
}

// Lamellentabelle der Fläche bei der Lösung F, θ: W (P), u, φ, c, m_θ, R, T, Q; Summe von Q = 0; Übersicht zugeklappt
function freeTableHtml(ctx, j, hasP, hasU) {
  const f = ctx.f;
  const slices = j.slices;
  const head = [th('i', false), th('x'), th('y'), th('b'), th('h'), th('α'), th('W')];
  if (hasP) head.push(th('P'));
  if (hasU) head.push(th('u'));
  head.push(th(ctx.design ? 'φ<sub>d</sub>' : 'φ'), th(ctx.design ? 'c<sub>d</sub>' : 'c'), th('m<sub>θ</sub>'), th('R<sub>i</sub>'), th('T'), th('Q'));
  const rows = slices.map((s) => {
    const cells = [td(s.i, false), td(htmlNum(f.fine(s.xM))), td(htmlNum(f.fine(s.yB))), td(f.fine(s.b)), td(f.len(s.h)), td(htmlNum(f.alpha(s.alpha))), td(f.force(s.W))];
    if (hasP) cells.push(td(f.force(s.P)));
    if (hasU) cells.push(td(f.force(s.u)));
    cells.push(td(f.soil(s.phi)), td(f.soil(s.c)), td(f.mAlpha(s.den)), td(htmlNum(f.force(s.resist))), td(htmlNum(f.force(s.drive))), td(htmlNum(f.force(s.Q))));
    return `<tr data-free-slice="${s.i}">${cells.join('')}</tr>`;
  });
  const sums = j.sums || {};
  const bSum = slices.reduce((t, s) => t + (finite(s.b) ? s.b : 0), 0);
  const qSum = j.residuals && finite(j.residuals.force) ? j.residuals.force : slices.reduce((t, s) => t + (finite(s.Q) ? s.Q : 0), 0);
  const footCells = [td('Σ', false), td(''), td(''), td(f.len(bSum)), td(''), td(''), td(f.force(sums.W))];
  if (hasP) footCells.push(td(f.force(sums.P)));
  if (hasU) footCells.push(td(''));
  footCells.push(td(''), td(''), td(''), td(''), td(''), td(htmlNum(zeroFixed(qSum, ctx.d >= 2 ? ctx.d : 2))));
  const table = tableHtml('gb-sol-slices gb-sol-free-slices', head, rows, `<tr class="sum">${footCells.join('')}</tr>`);
  const Ft = ctx.design ? 'F_d' : 'F';
  const units = unitsLine(tx(
    `x, y: Mitte der Basis; x, y, b, h in m; α, ${ctx.S.phiT} in °; ${ctx.S.cT}${hasU ? ', u' : ''} in kN/m²; W${hasP ? ', P' : ''}, R_i, T, Q in kN/m; m_θ und Q mit ${Ft} = ${f.iter(j.F)} und θ_Q = ${htmlNum(f.theta(j.theta))}°`,
    `x, y: middle of the base; x, y, b, h in m; α, ${ctx.S.phiT} in °; ${ctx.S.cT}${hasU ? ', u' : ''} in kN/m²; W${hasP ? ', P' : ''}, R_i, T, Q in kN/m; m_θ and Q with ${Ft} = ${f.iter(j.F)} and θ_Q = ${htmlNum(f.theta(j.theta))}°`,
  ));
  return boxed(ctx, 'gb-sol-slices-box', L(`Lamellentabelle (${slices.length} Lamellen)`, `Table of slices (${slices.length} slices)`), table + units);
}

// Beispiel-Lamelle der Fläche (grösster Antrieb T): l, V, R, T, m_θ, Q mit F und θ der Lösung
function freeExampleSlice(ctx, j, s, anyP, anyU, Hw = 0, gw = 10) {
  const f = ctx.f;
  const i = s.i;
  const hasP = anyP && finite(s.P) && s.P > EPS;
  const hasU = anyU && finite(s.u) && s.u > EPS;
  const b = f.fine(s.b);
  const cc = f.soil(s.c);
  const phi = f.soil(s.phi);
  const a = f.alpha(s.alpha);
  const tht = f.theta(j.theta);
  const Fs = f.iter(j.F); // mit zwei Stellen gab ΣQ nicht 0 (0.93 statt 0.00)
  let out = sub(tx(`Beispiel: Lamelle ${i} (grösster Antrieb T)`, `Example: slice ${i} (largest driving force T)`));
  const l = f.fine(s.l);
  out += eq(line(`l_{${i}}`, `\\dfrac{b_{${i}}}{\\cos\\alpha_{${i}}}`, `\\dfrac{${b}}{\\cos ${a}^\\circ}`, l, 'm', Number(b) / cosD(a), false));
  const W = f.force(s.W);
  let V = W;
  if (hasP) {
    const P = f.force(s.P);
    V = f.force(s.W + s.P);
    out += eq(line(`V_{${i}}`, `W_{${i}} + P_{${i}}`, `${W} + ${P}`, V, 'kN/m', Number(W) + Number(P), false));
  }
  const Vn = Number(V);
  // letzte Lamelle mit Wasser im Zugriss: − P_w·sin α im Widerstand, + P_w·cos α im Antrieb
  const Pw = Hw > 0 ? f.force(Hw) : null;
  const pwR = Pw ? ` - ${Pw} \\cdot \\sin ${a}^\\circ` : '';
  const pwRn = Pw ? Number(Pw) * sinD(a) : 0;
  let Rnum;
  let Rcalc;
  if (hasU) {
    const u = f.force(s.u);
    const hw = f.fine(s.u / gw);
    out += headRow(s, gw, Math.max(3, ctx.d), 'y_i');
    out += eq(line(`u_{${i}}`, `\\gamma_w \\cdot h_{w,${i}}`, `${plainNum(gw)} \\cdot ${hw}`, u, 'kN/m^2', gw * Number(hw), false));
    Rnum = `${cc} \\cdot ${l} + (${V} \\cdot \\cos ${a}^\\circ${pwR} - ${u} \\cdot ${l}) \\cdot \\tan ${phi}^\\circ`;
    Rcalc = Number(cc) * Number(l) + (Vn * cosD(a) - pwRn - Number(u) * Number(l)) * tanD(phi);
  } else if (Pw) {
    Rnum = `${cc} \\cdot ${l} + (${V} \\cdot \\cos ${a}^\\circ${pwR}) \\cdot \\tan ${phi}^\\circ`;
    Rcalc = Number(cc) * Number(l) + (Vn * cosD(a) - pwRn) * tanD(phi);
  } else {
    Rnum = `${cc} \\cdot ${l} + ${V} \\cdot \\cos ${a}^\\circ \\cdot \\tan ${phi}^\\circ`;
    Rcalc = Number(cc) * Number(l) + Vn * cosD(a) * tanD(phi);
  }
  const R = f.force(s.resist);
  out += eq(line(`R_{${i}}`, '', Rnum, R, 'kN/m', Rcalc, false));
  const T = f.force(s.drive);
  out += eq(line(`T_{${i}}`, '', `${V} \\cdot \\sin ${a}^\\circ${Pw ? ` + ${Pw} \\cdot \\cos ${a}^\\circ` : ''}`, T, 'kN/m', Vn * sinD(a) + (Pw ? Number(Pw) * cosD(a) : 0), false));
  const m = f.mAlpha(s.den);
  const d = Number(a) - Number(tht);
  const thTex = String(tht).startsWith('-') ? `(${tht}^\\circ)` : `${tht}^\\circ`;
  out += eq(line(`m_{\\theta,${i}}`, '', `\\cos(${a}^\\circ - ${thTex}) \\cdot \\left(1 + \\dfrac{\\tan(${a}^\\circ - ${thTex}) \\cdot \\tan ${phi}^\\circ}{${Fs}}\\right)`,
    m, '', cosD(d) * (1 + (tanD(d) * tanD(phi)) / Number(Fs)), false));
  const Q = f.force(s.Q);
  out += eq(line(`Q_{${i}}`, '', `\\dfrac{${R} / ${Fs} - ${par(T)}}{${m}}`, Q, 'kN/m', (Number(R) / Number(Fs) - Number(T)) / Number(m), false));
  return out;
}

// Schritt 2: Lamellen nach Spencer (Formeln, Tabelle bei der Lösung, Beispiel)
function freeSlicesStep(ctx, sl) {
  const j = sl.free;
  const f = ctx.f;
  const S = ctx.S;
  const slices = j.slices;
  const anyP = slices.some((s) => finite(s.P) && s.P > EPS);
  const anyU = slices.some((s) => finite(s.u) && s.u > EPS);
  const V = anyP ? 'V_i' : 'W_i';
  let body = given(tx(
    `Der Gleitkörper wird in ${slices.length} lotrechte Lamellen geteilt: gleich breite, dazu Grenzen an den Knickpunkten der Fläche, an den Knicken des Geländes${anyP ? ', an den Schichtgrenzen und an den Rändern der Auflast' : ' und an den Schichtgrenzen'}. In jeder Lamelle ist die Basis gerade und liegt in einer Schicht.`,
    `The sliding body is divided into ${slices.length} vertical slices: equal widths, plus boundaries at the kinks of the surface, at the kinks of the ground surface${anyP ? ', at the layer boundaries and at the edges of the surcharge' : ' and at the layer boundaries'}. In each slice the base is straight and lies in one layer.`,
  ));
  body += eq(`Q_i = \\dfrac{R_i / F - T_i}{m_{\\theta,i}},\\qquad m_{\\theta,i} = \\cos(\\alpha_i - \\theta_Q) \\cdot \\left(1 + \\dfrac{\\tan(\\alpha_i - \\theta_Q) \\cdot \\tan${S.phiI}}{F}\\right)`);
  body += eq(`R_i = ${S.cI} \\cdot l_i + (${V} \\cdot \\cos\\alpha_i${anyU ? ' - u_i \\cdot l_i' : ''}) \\cdot \\tan${S.phiI},\\qquad T_i = ${V} \\cdot \\sin\\alpha_i,\\qquad l_i = \\dfrac{b_i}{\\cos\\alpha_i}${anyP ? ',\\qquad V_i = W_i + P_i' : ''}`);
  if (anyU) body += eq(`u_i = \\gamma_w \\cdot h_{w,i},\\qquad h_{w,i} = y_w - y_i`);
  body += given(tx(
    `Q_i ist die Resultierende der beiden Zwischenkräfte an Lamelle i, um θ_Q gegen die Waagrechte geneigt und positiv in Gleitrichtung. R_i ist der Widerstand auf der Basis (Länge l_i)${anyU ? ' mit dem Porenwasserdruck u_i (h_w,i: lotrechte Wasserhöhe über der Mitte der Basis y_i; y_w: Höhe der Wasserlinie dort, höchstens die des Geländes)' : ''}, T_i der Antrieb aus dem Gewicht. α ist die Neigung der Basis, positiv, wo die Fläche zum Eintritt hin ansteigt (dort treibt die Lamelle), negativ nahe dem Austritt (dort hält sie). F und θ_Q sind für alle Lamellen dieselben; sie folgen aus dem nächsten Schritt, die Tabelle ist mit der Lösung gerechnet.`,
    `Q_i is the resultant of the two interslice forces on slice i, inclined at θ_Q to the horizontal and positive in the sliding direction. R_i is the resistance on the base (length l_i)${anyU ? ' with the pore water pressure u_i (h_w,i: vertical height of water above the middle of the base y_i; y_w: height of the water line there, at most that of the ground surface)' : ''}, T_i the driving force from the weight. α is the inclination of the base, positive where the surface rises towards the entry (there the slice drives), negative near the exit (there it resists). F and θ_Q are the same for all slices; they follow from the next step, and the table is calculated with the solution.`,
  ));
  if (ctx.design) {
    body += given(tx(
      'Mit Bemessungswerten: c_d und φ_d je Schicht, P_i aus q_d; F ist hier F_d.',
      'With design values: c_d and φ_d per layer, P_i from q_d; F here is F_d.',
    ));
  }
  const wet = crackWater(j);
  if (wet) {
    body += given(tx(
      `An der letzten Lamelle (${slices.length}) am Riss wirkt zusätzlich das Wasser im Riss P_w waagrecht zum Austritt hin; dort gilt:`,
      `On the last slice (${slices.length}) at the crack the water in the crack P_w acts in addition, horizontally towards the exit; there:`,
    ));
    const toN = (sym) => sym.replace(/,i}$/, ',n}').replace(/_i$/, '_n');
    body += eq(`R_n = ${toN(S.cI)} \\cdot l_n + (${anyP ? 'V_n' : 'W_n'} \\cdot \\cos\\alpha_n - P_w \\cdot \\sin\\alpha_n${anyU ? ' - u_n \\cdot l_n' : ''}) \\cdot \\tan${toN(S.phiI)},\\qquad T_n = ${anyP ? 'V_n' : 'W_n'} \\cdot \\sin\\alpha_n + P_w \\cdot \\cos\\alpha_n`);
  }
  body += given(tx(
    'F ist hier nicht ΣR_i / ΣT_i: Die Zwischenkräfte ändern den Druck auf die Basis und damit die Reibung. Dieser Teil steckt in m_θ,i, nicht in R_i.',
    'F is not ΣR_i / ΣT_i here: the interslice forces change the pressure on the base and thus the friction. This part is contained in m_θ,i, not in R_i.',
  ));
  if (slices.some((s) => finite(s.resist) && s.resist < -EPS)) {
    body += given(tx(
      `R_i < 0 ist hier kein Fehler: An dieser Lamelle ist der Wasserdruck${wet ? ' (auf der Basis und im Riss)' : ''} grösser als der Teil des Gewichts, der auf die Basis drückt. R_i geht mit dem Minus in die Rechnung ein.`,
      `R_i < 0 is not a mistake here: at this slice the water pressure${wet ? ' (on the base and in the crack)' : ''} is larger than the part of the weight that presses on the base. R_i enters the calculation with its minus sign.`,
    ));
  }
  body += freeTableHtml(ctx, j, anyP, anyU);
  const ex = slices.reduce((best, s) => (finite(s.drive) && (!best || s.drive > best.drive) ? s : best), null);
  if (ex) body += freeExampleSlice(ctx, j, ex, anyP, anyU, wet && ex === slices[slices.length - 1] ? wet.Pw : 0, sl.geometry && finite(sl.geometry.gammaW) && sl.geometry.gammaW > 0 ? sl.geometry.gammaW : 10);
  if (ctx.explain) {
    body += why(tx('Warum parallele Zwischenkräfte?', 'Why parallel interslice forces?'), [
      tx('Zwischen zwei Lamellen wirken eine Normalkraft E und eine Schubkraft X. Bei vielen Lamellen sind das viel mehr Unbekannte, als es Gleichungen gibt. Spencer nimmt an, dass alle Zwischenkräfte dieselbe Neigung θ_Q haben (X = E · tan θ_Q).',
        'Between two slices act a normal force E and a shear force X. With many slices these are far more unknowns than there are equations. Spencer assumes that all interslice forces have the same inclination θ_Q (X = E · tan θ_Q).'),
      tx('Dann bleiben für den ganzen Gleitkörper zwei Unbekannte, F und θ_Q – genau so viele wie die beiden Bedingungen: Die Kräfte heben sich auf, und die Momente heben sich auf. Bishop und Janbu setzen dagegen θ_Q = 0 (waagrechte Zwischenkräfte) und erfüllen nur eine der beiden.',
        'Then two unknowns remain for the whole sliding body, F and θ_Q – exactly as many as the two conditions: the forces cancel out and the moments cancel out. Bishop and Janbu instead set θ_Q = 0 (horizontal interslice forces) and satisfy only one of the two.'),
    ]);
  }
  addStep(ctx, L('Lamellen nach Spencer', 'Slices (Spencer)'), body);
}

// Folge der Iteration (θ, F_f, F_m); lange Folgen gekürzt
function freeIterationHtml(ctx, j) {
  const f = ctx.f;
  const its = Array.isArray(j.iterations) ? j.iterations.filter((r) => r && finite(r.theta) && finite(r.Ff) && finite(r.Fm)) : [];
  if (!its.length) return '';
  // rund jede zehnte Fläche: ab θ = 0 keine oder eine andere Lösung, dann beginnt die Iteration bei θ der Suche
  let body = given(its[0].theta !== 0 ? tx(
    `Start mit θ_Q = ${htmlNum(f.theta(its[0].theta))}° aus der Suche: Ab θ_Q = 0 findet die Iteration für diese Fläche keine oder eine andere Lösung. Danach wird θ_Q verändert (Sekantenverfahren, notfalls Abtasten in Schritten und Einschachteln), bis F_f = F_m.`,
    `Start with θ_Q = ${htmlNum(f.theta(its[0].theta))}° from the search: starting at θ_Q = 0, the iteration finds no solution or a different one for this surface. Then θ_Q is changed (secant method, if necessary scanning in steps and bracketing) until F_f = F_m.`,
  ) : tx(
    `Start mit θ_Q = ${htmlNum(f.theta(its[0].theta))}°: Bei waagrechten Zwischenkräften ist F_f das F von Janbu vereinfacht (ohne Korrekturfaktor), F_m beim Kreis das F nach Bishop. Danach wird θ_Q verändert (Sekantenverfahren, notfalls Abtasten in Schritten und Einschachteln), bis F_f = F_m.`,
    `Start with θ_Q = ${htmlNum(f.theta(its[0].theta))}°: with horizontal interslice forces F_f is the F of simplified Janbu (without correction factor), F_m for a circle the F of Bishop’s method. Then θ_Q is changed (secant method, if necessary scanning in steps and bracketing) until F_f = F_m.`,
  ));
  const head = [th('k', false), th('θ<sub>Q</sub>'), th('F<sub>f</sub>'), th('F<sub>m</sub>')];
  const row = (r, k) => `<tr data-free-iter="${k}">${[td(k, false), td(htmlNum(fixed(r.theta, 3))), td(f.iter(r.Ff)), td(f.iter(r.Fm))].join('')}</tr>`;
  let rows;
  if (its.length <= 12) rows = its.map((r, k) => row(r, k));
  else {
    const gap = `<tr class="gap">${[td('…', false), td(''), td(''), td('')].join('')}</tr>`;
    rows = its.slice(0, 4).map((r, k) => row(r, k)).concat([gap], its.slice(-6).map((r, k) => row(r, its.length - 6 + k)));
  }
  body += tableHtml('gb-sol-free-iter', head, rows);
  body += unitsLine(tx('θ_Q in °; die letzte Zeile ist die Lösung', 'θ_Q in °; the last row is the solution'));
  const steps = its.length - 1;
  body += note(tx(`${steps} ${steps === 1 ? 'Schritt' : 'Schritte'} bis F_f = F_m.`, `${steps} ${steps === 1 ? 'step' : 'steps'} to F_f = F_m.`));
  // welche Lösung gilt (SPENCER in slope.js: oberer Ast, minTheta, minM, tensionN, tensionE)
  const pct = (v) => Math.round(100 * v);
  const wet = !!(j.crack && j.crack.Pw > 0);
  body += note(tx(
    `F_f und F_m schneiden sich meist zweimal. Es gilt der Schnittpunkt, in dem F_f mit wachsendem θ_Q von unten durch F_m geht, mit θ_Q ≥ ${htmlNum(SPENCER.minTheta)}° und m_θ ≥ ${htmlNum(SPENCER.minM)} an jeder Lamelle. Im anderen treiben die Zwischenkräfte das Rutschen meist an, und F ist viel zu klein. Lösungen mit viel Zug zählen nicht (an der Basis mehr als ${pct(SPENCER.tensionN)}\u00a0% des Drucks, zwischen den Lamellen mehr als ${pct(SPENCER.tensionE)}\u00a0% der grössten Druckkraft).${wet ? ' Der Anteil des Wassers im Riss an der letzten Lamelle zählt dabei nicht als Zug.' : ''}`,
    `F_f and F_m usually intersect twice. The intersection that counts is the one where F_f passes through F_m from below as θ_Q increases, with θ_Q ≥ ${htmlNum(SPENCER.minTheta)}° and m_θ ≥ ${htmlNum(SPENCER.minM)} at every slice. At the other one the interslice forces usually drive the sliding, and F is far too small. Solutions with much tension do not count (at the base more than ${pct(SPENCER.tensionN)}\u00a0% of the compression, between the slices more than ${pct(SPENCER.tensionE)}\u00a0% of the largest compressive force).${wet ? ' The share of the water in the crack at the last slice does not count as tension here.' : ''}`,
  ));
  return body;
}

// Zwischenkräfte an den Lamellengrenzen: Z (Resultierende), E = Z·cos θ, X = Z·sin θ; Übersicht zugeklappt
function freeForcesHtml(ctx, j) {
  const f = ctx.f;
  const list = Array.isArray(j.interslice) ? j.interslice : [];
  const n = ctx.d >= 2 ? ctx.d : 2;
  const head = [th('k', false), th('x'), th(L('S', 'Z')), th('E'), th('X')];
  const rows = list.map((z, k) => `<tr data-free-z="${k}">${[td(k, false), td(htmlNum(f.len(z.x))), td(htmlNum(zeroFixed(z.Z, n))), td(htmlNum(zeroFixed(z.E, n))), td(htmlNum(zeroFixed(z.X, n)))].join('')}</tr>`);
  const table = tableHtml('gb-sol-free-forces', head, rows);
  const units = unitsLine(tx(
    'x in m (Grenze rechts von Lamelle k; k = 0 ist der Austritt); S, E, X in kN/m; S > 0: Druck',
    'x in m (boundary to the right of slice k; k = 0 is the exit); Z, E, X in kN/m; Z > 0: compression',
  ));
  return boxed(ctx, 'gb-sol-forces-box', L(`Zwischenkräfte (${list.length} Grenzen)`, `Interslice forces (${list.length} boundaries)`), table + units);
}

// Moment einer Lamelle mit Zahlen: dieselbe wie im Beispiel der Lamellen (grösster Antrieb T)
function freeMomentExample(ctx, j, P0) {
  const f = ctx.f;
  const s = j.slices.reduce((best, q) => (finite(q.drive) && (!best || q.drive > best.drive) ? q : best), null);
  if (!P0 || !s || !finite(s.xM) || !finite(s.yB) || !finite(s.Q)) return '';
  const th = f.theta(j.theta);
  const [x, y, x0, y0] = [f.fine(s.xM), f.fine(s.yB), f.len(P0.x), f.len(P0.y)];
  const arm = f.fine((s.xM - P0.x) * sinD(j.theta) - (s.yB - P0.y) * cosD(j.theta));
  const Q = f.force(s.Q);
  const thTex = String(th).startsWith('-') ? `(${th}^\\circ)` : `${th}^\\circ`;
  return given(tx(`Hebelarm und Moment der Lamelle ${s.i}:`, `Lever arm and moment of slice ${s.i}:`))
    + eq(line('a_i', '', `(${x} - ${par(x0)}) \\cdot \\sin ${thTex} - (${y} - ${par(y0)}) \\cdot \\cos ${thTex}`, arm, 'm', (Number(x) - Number(x0)) * sinD(th) - (Number(y) - Number(y0)) * cosD(th), false))
    + eq(line('Q_i \\cdot a_i', '', `${Q} \\cdot ${par(arm)}`, f.force(s.Q * Number(arm)), 'kNm/m', Number(Q) * Number(arm), false));
}

// Schritt 3: Gleichgewicht der Kräfte und der Momente, Iteration, Lösung θ und F, Kontrolle, Zwischenkräfte, Vergleich
function freeEquilibriumStep(ctx, sl) {
  const j = sl.free;
  const f = ctx.f;
  const S = ctx.S;
  const FS = `F_{\\text{Spencer}${S.fd}}`;
  const ZK = L('S', 'Z'); // Zwischenkraft; deutsch nicht Z, das ist der Widerstand der Lamelle
  let body = given(tx(
    'Für ein festes θ_Q hat jede Bedingung ihr eigenes F: F_f aus dem Gleichgewicht der Kräfte (die Q_i heben sich auf) und F_m aus dem Gleichgewicht der Momente um einen festen Punkt P_0. Beide findet man durch Probieren: F ändern, bis die Summe 0 ist. Gesucht ist das θ_Q, bei dem beide gleich sind; dann ist der Gleitkörper im Gleichgewicht der Kräfte und der Momente.',
    'For a fixed θ_Q each condition has its own F: F_f from the equilibrium of forces (the Q_i cancel out) and F_m from the equilibrium of moments about a fixed point P_0. Both are found by trial: change F until the sum is 0. We look for the θ_Q at which both are equal; then the sliding body is in equilibrium of forces and of moments.',
  ));
  // Wasser im Zugriss: greift am Riss an (Höhe y_Pw), nicht in der Mitte der letzten Basis (y_n) – Zusatzglied im Moment
  const wet = crackWater(j);
  const pwM = wet ? ' + P_w \\cdot (y_{Pw} - y_n)' : '';
  body += eq(`\\sum Q_i(F_f, \\theta_Q) = 0,\\qquad \\sum Q_i(F_m, \\theta_Q) \\cdot a_i${pwM} = 0,\\qquad a_i = (x_i - x_0) \\cdot \\sin\\theta_Q - (y_i - y_0) \\cdot \\cos\\theta_Q`);
  if (wet) {
    const last = j.slices[j.slices.length - 1];
    body += given(tx(
      `Das Wasser im Riss ist in R_n und T_n der letzten Lamelle enthalten; es greift aber am Riss an, auf y_Pw = ${htmlNum(ctx.f.len(wet.yH))} m (h_w / 3 über dem Rissgrund), nicht in der Mitte der Basis (y_n = ${htmlNum(ctx.f.len(last.yB))} m). Das Glied P_w · (y_Pw − y_n) gleicht das im Moment aus.`,
      `The water in the crack is contained in R_n and T_n of the last slice; but it acts at the crack, at y_Pw = ${htmlNum(ctx.f.len(wet.yH))} m (h_w / 3 above the bottom of the crack), not at the middle of the base (y_n = ${htmlNum(ctx.f.len(last.yB))} m). The term P_w · (y_Pw − y_n) corrects this in the moment.`,
    ));
  }
  const P0 = j.point && finite(j.point.x) && finite(j.point.y) ? j.point : null;
  body += given(tx(
    `a_i ist der Hebelarm von Q_i um P_0. (x_i | y_i): Mitte der Basis von Lamelle i${P0 ? `; Bezugspunkt P_0 = (x_0 | y_0) = (${htmlNum(f.len(P0.x))} | ${htmlNum(f.len(P0.y))}) m` : ''}. Sind die Kräfte im Gleichgewicht, ist das Moment um jeden Punkt gleich: Die Wahl von P_0 ändert die Lösung nicht.`,
    `a_i is the lever arm of Q_i about P_0. (x_i | y_i): middle of the base of slice i${P0 ? `; reference point P_0 = (x_0 | y_0) = (${htmlNum(f.len(P0.x))} | ${htmlNum(f.len(P0.y))}) m` : ''}. When the forces are in equilibrium, the moment is the same about every point: the choice of P_0 does not change the solution.`,
  ));
  if (ctx.mode !== 'overview') body += freeIterationHtml(ctx, j);

  // Lösung: θ und F; Stellen von F wie im Nachweis, wenn die Fläche massgebend ist, sonst so viele, dass sie sich vom Kreis unterscheidet
  const Fc = sl.circle && finite(sl.circle.F) ? sl.circle.F : null;
  const governs = sl.governs === 'free';
  const nF = governs ? ctx.Fdigits : Fc === null ? ctx.mid : apartDigits(j.F, Fc, ctx.mid);
  body += eq(`\\theta_Q = ${f.theta(j.theta)}^\\circ`);
  body += res(`${FS} = F_f = F_m = ${underlined(fixed(j.F, nF))}`);

  // Kontrolle: Restsummen der Kräfte und der Momente
  const n = ctx.d >= 2 ? ctx.d : 2;
  const r = j.residuals || {};
  if (finite(r.force) && finite(r.moment)) {
    body += given(tx('Kontrolle mit F und θ_Q der Lösung:', 'Check with F and θ_Q of the solution:'));
    body += eq(`\\sum Q_i = ${zeroFixed(r.force, n)}${unit('kN/m')},\\qquad \\sum Q_i \\cdot a_i${pwM} = ${zeroFixed(r.moment, n)}${unit('kNm/m')}`);
    body += freeMomentExample(ctx, j, P0);
  }
  body += given(crackOf(j) ? tx(
    'Die Zwischenkräfte S entstehen Lamelle für Lamelle vom Austritt her; E ist der waagrechte, X der lotrechte Anteil. Am Riss ist S wieder 0 – das ist das Gleichgewicht der Kräfte (der Riss ist offen und überträgt nichts).',
    'The interslice forces build up slice by slice from the exit; E is the horizontal, X the vertical component. At the crack Z is 0 again – this is the equilibrium of forces (the crack is open and transfers nothing).',
  ) : tx(
    'Die Zwischenkräfte S entstehen Lamelle für Lamelle vom Austritt her; E ist der waagrechte, X der lotrechte Anteil. Am Eintritt ist S wieder 0 – das ist das Gleichgewicht der Kräfte.',
    'The interslice forces build up slice by slice from the exit; E is the horizontal, X the vertical component. At the entry Z is 0 again – this is the equilibrium of forces.',
  ));
  body += eq(`${ZK}_k = ${ZK}_{k-1} + Q_k,\\qquad ${ZK}_0 = 0,\\qquad E_k = ${ZK}_k \\cdot \\cos\\theta_Q,\\qquad X_k = ${ZK}_k \\cdot \\sin\\theta_Q`);
  body += freeForcesHtml(ctx, j);
  if (ctx.explain) body += note(tx('T_i ist derselbe Antrieb wie A_i beim Gleitkreis.', 'T_i is the same driving force as D_i for the slip circle.'));

  if (Fc !== null) {
    const nc = Math.max(nF, apartDigits(j.F, Fc, ctx.mid));
    const same = fixed(j.F, nc) === fixed(Fc, nc);
    // kleiner wie in computeSlope (free.F < circle.F); massgebend kann trotzdem F∞ einer Schicht ohne Kohäsion sein
    const lower = j.F < Fc;
    const rel = governs || lower ? '<' : same ? '=' : '>';
    body += eq(`${FS} = ${fixed(j.F, nc)} ${rel} ${fixed(Fc, nc)} = F_{\\text{${S.circle}}${S.fd}}`);
    if (sl.governs === 'infinite') {
      body += given(lower
        ? tx('Die freie Gleitfläche ist ungünstiger als der Gleitkreis. Massgebend ist aber die unendlich lange Böschung (Nachweis).', 'The free slip surface is less favourable than the slip circle. The infinite slope governs, however (check).')
        : tx('Die freie Gleitfläche gibt kein kleineres F als der Gleitkreis. Massgebend ist aber die unendlich lange Böschung (Nachweis).', 'The free slip surface gives no smaller F than the slip circle. The infinite slope governs, however (check).'));
    } else {
      body += given(governs
        ? tx('Die freie Gleitfläche ist ungünstiger als der Gleitkreis: Sie ist massgebend.', 'The free slip surface is less favourable than the slip circle: it governs.')
        : tx('Die freie Gleitfläche gibt kein kleineres F als der Gleitkreis: Der Kreis bleibt massgebend.', 'The free slip surface gives no smaller F than the slip circle: the circle still governs.'));
    }
  }
  // Hinweis bei reinem Kohäsionsboden (vom Rechenkern, nur wenn die freie Fläche massgebend ist)
  const cohesive = (Array.isArray(sl.warnings) ? sl.warnings : []).find((w) => w && w.code === 'slFreeCohesive');
  if (cohesive) {
    const text = message(cohesive, { decimals: ctx.d });
    body += given(tx(text, text));
  }
  if (ctx.explain) {
    body += why(tx('Bishop, Janbu, Spencer – was ist der Unterschied?', 'Bishop, Janbu, Spencer – what is the difference?'), [
      tx('Alle drei teilen den Gleitkörper in Lamellen. Unbekannt sind die Kräfte zwischen den Lamellen; jedes Verfahren vereinfacht sie anders.',
        'All three divide the sliding body into slices. The forces between the slices are unknown; each method simplifies them differently.'),
      tx('Bishop (1955): nur Kreise; Gleichgewicht der Momente um den Mittelpunkt, Zwischenkräfte waagrecht.',
        'Bishop (1955): circles only; equilibrium of moments about the centre, horizontal interslice forces.'),
      tx('Janbu: beliebige Form; nur Gleichgewicht der Kräfte, Zwischenkräfte waagrecht. F kommt dadurch meist zu klein heraus; ein Korrekturfaktor f_0 (Faustregel aus Vergleichsrechnungen) gleicht das aus.',
        'Janbu: any shape; equilibrium of forces only, horizontal interslice forces. F therefore usually comes out too small; a correction factor f_0 (rule of thumb from comparative calculations) makes up for this.'),
      tx('Spencer (1967): beliebige Form; Gleichgewicht der Kräfte und der Momente, Zwischenkräfte parallel unter dem Winkel θ_Q, der mitgerechnet wird. Ein Korrekturfaktor ist nicht nötig; von Hand ist die Rechnung mit zwei Unbekannten aber mühsam.',
        'Spencer (1967): any shape; equilibrium of forces and of moments, interslice forces parallel at the angle θ_Q, which is calculated as well. No correction factor is needed; by hand, however, the calculation with two unknowns is laborious.'),
      tx('Nicht in Kap. 9: Das Skript rechnet mit dem Gleitkreis nach Bishop; ohne das Häkchen „Auch frei geformte Gleitflächen prüfen (Spencer)“ zählt nur er.',
        'Not in chapter 9: the course notes use the slip circle (Bishop); without the tick “Also check free slip surfaces (Spencer)” only it counts.'),
    ]);
  }
  addStep(ctx, L('Kräfte- und Momentengleichgewicht', 'Equilibrium of forces and moments'), body);
}

// Abschnitt „Freie Gleitfläche nach Spencer“: drei Schritte; ohne zulässige Fläche nur ein Hinweis (slFreeNone)
function freeSteps(ctx, sl) {
  if (!freeValid(sl.free)) {
    // ist F∞ einer Schicht ohne Kohäsion massgebend, nennt der Hinweis sie statt des Kreises
    const inf = sl.governs === 'infinite' && sl.infinite && sl.infinite.governing ? { layer: sl.infinite.governing.nr } : {};
    const text = message({ code: 'slFreeNone', params: inf }, { decimals: ctx.d });
    addStep(ctx, L('Freie Gleitfläche nach Spencer', 'Free slip surface (Spencer)'), given(tx(text, text)));
    return;
  }
  freeSurfaceStep(ctx, sl);
  freeSlicesStep(ctx, sl);
  freeEquilibriumStep(ctx, sl);
}

// ---------- Nachweis ----------

// Was die unendlich lange Böschung zum Urteil beiträgt (Entscheid vom 21.12.2026, Frage 9 der Prüfrunde 26-12): F∞ der
// massgebenden Schicht, counts = sie hat keine Kohäsion (zählt zum Urteil), governs = F∞ trägt das Urteil
function infVerdict(sl) {
  const g = sl.infinite && sl.infinite.governing;
  const F = g && finite(g.F) ? g.F : null;
  const counts = Boolean(g && g.counts && F !== null);
  return { g, F, counts, governs: counts && sl.governs === 'infinite' };
}

// F∞ kleiner als F_min, zählt aber nicht: Das steht auch beim Nachweis, wo die Zahlen nebeneinander stehen
const infinityAside = (iv, F) => (iv.F !== null && !iv.counts && iv.F < F
  ? given(tx('F∞ zählt hier nicht: Bei Kohäsion ist es nur ein Überschlag, meist deutlich zu klein.', 'F∞ does not count here: with cohesion it is only a rough estimate, usually much too small.')) : '');

// Vorschlag 3 (Entscheid vom 21.12.2026): Hinweis zu Taylor-Aufgaben – nur, wenn eine Schicht Reibung und Kohäsion hat
// (ohne Kohäsion gibt es kein Taylor-Diagramm, mit φ = 0 ist F auf c dasselbe)
function taylorNote(sl) {
  const layers = sl.geometry && Array.isArray(sl.geometry.layers) ? sl.geometry.layers : [];
  if (!layers.some((l) => finite(l.c) && l.c > 0 && finite(l.phi) && l.phi > 0)) return '';
  return given(tx(
    'Zu Taylor-Aufgaben: Das F der App gilt für tan φ und c gemeinsam (beide durch F geteilt); Taylor-Diagramme rechnen F meist nur auf c, ihr F ist darum nicht direkt vergleichbar.',
    'On Taylor problems: the app’s F applies to tan φ and c together (both divided by F); Taylor charts usually apply F to c only, so their F is not directly comparable.',
  ));
}

// Satz, wer massgebend ist, wenn F∞ einer Schicht ohne Kohäsion mitzählt (iv aus infVerdict); other: Name des
// massgebenden Lamellenverfahrens ('circle' | 'free'), wenn nicht F∞
function infGovernsText(ctx, iv, other) {
  const fd = ctx.design ? ',d' : '';
  if (iv.governs) {
    const [de, en] = slopePartNames(iv.g.parts);
    return given(tx(
      `Massgebend ist die unendlich lange Böschung in Schicht ${iv.g.nr}${de ? `, ${de}` : ''} (ohne Kohäsion): F∞${fd} ist kleiner als ${other === 'free' ? 'Gleitkreis und freie Gleitfläche' : `F_Kreis${fd}`}.`,
      `The infinite slope in layer ${iv.g.nr}${en ? `, ${en}` : ''} (without cohesion) governs: F∞${fd} is smaller than ${other === 'free' ? 'the slip circle and the free slip surface' : `F_circle${fd}`}.`,
    ));
  }
  return '';
}

// Ebene Gleitfuge kleiner als die Lamellenverfahren (F: ihr kleinstes): unter der Grenze die Warnung mit Zahlen (slWedgeLower, Entscheid vom
// 26.12.2026), sonst nur der Satz text
function wedgeAside(ctx, sl, F, text) {
  const item = (sl.warnings || []).find((w) => w && w.code === 'slWedgeLower');
  if (item) {
    const own = message(item, { decimals: ctx.d });
    return given(tx(own, own));
  }
  return sl.wedge && finite(sl.wedge.F) && lowerShown(ctx, sl.wedge.F, F) ? given(text) : '';
}

function proofStep(ctx, sl) {
  const f = ctx.f;
  const S = ctx.S;
  const title = L('Nachweis der Standsicherheit', 'Stability check');
  const v = sl.verdict;
  if (!v || !finite(v.F) || !finite(v.Freq)) {
    hintStep(ctx, title, tx('Ohne gültigen Gleitkreis gibt es keinen Nachweis.', 'Without a valid slip circle there is no check.'));
    return;
  }
  const ok = Boolean(v.ok);
  const design = Boolean(ctx.design);
  // mit dem Umschalter (freie Gleitfläche nach Spencer): massgebend ist die kleinere Sicherheit von Kreis und Fläche (sl.governs)
  if (freeShown(sl)) {
    freeProofStep(ctx, sl, title);
    return;
  }
  // F∞ einer Schicht ohne Kohäsion zählt mit (Entscheid vom 21.12.2026): dann nennt der Text beide Verfahren
  const iv = infVerdict(sl);
  let body;
  if (iv.counts) {
    body = design
      ? note(tx(
        'Massgebend ist die kleinste Sicherheit: aus dem Gleitkreis nach Bishop oder aus der unendlich langen Böschung. Diese zählt nur für Schichten ohne Kohäsion, die in der Böschungsfläche liegen. Alle rechnen mit den Bemessungswerten φ_d, c_d und q_d. Die Sicherheit muss mindestens 1.00 erreichen (SIA 267).',
        'The smallest factor of safety governs: from the slip circle (Bishop) or from the infinite slope. The latter only counts for layers without cohesion in the slope face. All use the design values φ_d, c_d and q_d. The factor of safety must reach at least 1.00 (SIA 267).',
      ))
      : note(tx(
        'Massgebend ist die kleinste Sicherheit: aus dem Gleitkreis nach Bishop oder aus der unendlich langen Böschung. Diese zählt nur für Schichten ohne Kohäsion, die in der Böschungsfläche liegen. Der Kreis berücksichtigt Kohäsion, Schichten, Wasser und Auflast; F∞ erfasst das flache Abrutschen einer Schicht ohne Kohäsion, schmaler als die Kreise der Suche. F_min muss mindestens F_erf erreichen.',
        'The smallest factor of safety governs: from the slip circle (Bishop) or from the infinite slope. The latter only counts for layers without cohesion in the slope face. The circle accounts for cohesion, layers, water and surcharge; F∞ covers the shallow sliding of a layer without cohesion, narrower than the circles searched. F_min must reach at least F_req.',
      ));
  } else {
    body = design
      ? note(tx(
        'Massgebend ist der Gleitkreis nach Bishop mit den Bemessungswerten φ_d, c_d und q_d. F_d ist die kleinste Sicherheit aller untersuchten Kreise; sie muss mindestens 1.00 erreichen (SIA 267).',
        'The slip circle (Bishop) with the design values φ_d, c_d and q_d governs. F_d is the smallest factor of safety of all circles examined; it must reach at least 1.00 (SIA 267).',
      ))
      : note(tx(
        'Massgebend ist der Gleitkreis nach Bishop: Er berücksichtigt Kohäsion, Schichten, Wasser und Auflast. F_min ist die kleinste Sicherheit aller untersuchten Kreise; sie muss mindestens F_erf erreichen.',
        'The slip circle (Bishop) governs: it accounts for cohesion, layers, water and surcharge. F_min is the smallest factor of safety of all circles examined; it must reach at least F_req.',
      ));
  }
  const inf = iv.F;
  const wedge = sl.wedge && finite(sl.wedge.F) ? sl.wedge.F : null;
  // F des Kreises: ist F∞ massgebend, mit so vielen Stellen, dass er sich von F∞ unterscheidet (ctx.FdigitsCircle)
  const Fc = sl.circle && finite(sl.circle.F) ? sl.circle.F : v.F;
  const compare = [];
  if (inf !== null) compare.push(`F_{\\infty${S.fd}} = ${iv.governs ? fixed(inf, Math.max(ctx.Fdigits, ctx.FdigitsCircle)) : f.safe(inf)}`);
  if (wedge !== null) compare.push(`F_{\\text{${S.wedge}}${S.fd}} = ${f.safe(wedge)}`);
  compare.push(`F_{\\text{${S.circle}}${S.fd}} = ${fixed(Fc, iv.governs ? ctx.FdigitsCircle : ctx.Fdigits)}`);
  body += eq(compare.join(',\\qquad ')) + infinityAside(iv, v.F);
  const t = verdictTexts(v.F, v.Freq, ok, ctx.mid, 'ge', 'exact');
  const mark = v.open ? '' : checkMark(ok); // open: ebene Fuge unter der Grenze (slWedgeLower), kein ✓ (Entscheid vom 26.12.2026)
  const govSym = iv.governs ? `F_{\\infty${S.fd}}` : `F_{\\text{${S.circle}}${S.fd}}`;
  body += design
    ? verdictRow(res(`F_{d} = ${govSym} = ${underlined(t.value)} ${ok ? '\\ge' : '<'} \\mathord{${t.limit}${mark}}`), v)
    : verdictRow(res(`F_{\\min} = ${govSym} = ${underlined(t.value)} ${ok ? '\\ge' : '<'} \\mathord{F_{\\text{${S.erf}}} = ${t.limit}${mark}}`), v);
  if (iv.counts) {
    const fd = design ? ',d' : '';
    body += iv.governs
      ? infGovernsText(ctx, iv, 'circle')
      : given(tx(`Massgebend ist der Gleitkreis nach Bishop: F_Kreis${fd} ist nicht grösser als F∞${fd}.`, `The slip circle (Bishop) governs: F_circle${fd} is not greater than F∞${fd}.`));
  }
  if (design && !ok) {
    body += given(tx(
      'F_d < 1.00: Der Nachweis mit Bemessungswerten nach SIA 267 ist nicht erfüllt. ' + remedies(ctx, iv && iv.governs).de,
      'F_d < 1.00: the check with design values to SIA 267 is not satisfied. ' + remedies(ctx, iv && iv.governs).en,
    ));
  } else if (v.open) {
    // kein „erfüllt“: Der Grund steht in der Meldung zur ebenen Fuge (wedgeAside)
  } else if (design) {
    body += note(tx('Der Nachweis mit Bemessungswerten nach SIA 267 ist erfüllt.', 'The check with design values to SIA 267 is satisfied.'));
  } else if (v.F < 1) {
    body += given(tx(
      'F < 1: Die Böschung ist rechnerisch nicht standsicher – die treibenden Kräfte überwiegen. ' + remedies(ctx, iv && iv.governs).de,
      'F < 1: the slope is not stable by calculation – the driving forces prevail. ' + remedies(ctx, iv && iv.governs).en,
    ));
  } else if (!ok) {
    body += given(tx(
      `Die erforderliche Sicherheit F_${S.erf} = ${plainNum(v.Freq)} ist nicht erreicht. ${remedies(ctx, iv && iv.governs).de}`,
      `The required factor of safety F_${S.erf} = ${plainNum(v.Freq)} is not reached. ${remedies(ctx, iv && iv.governs).en}`,
    ));
  } else {
    body += note(tx('Die Böschung ist mit der erforderlichen Sicherheit standsicher.', 'The slope is stable with the required factor of safety.'));
  }
  // nur Überschlag (Schicht mit Kohäsion): F∞ kleiner als das Urteil wird erklärt; zählt F∞ mit, ist er nie kleiner
  const infG = sl.infinite && sl.infinite.governing && finite(sl.infinite.governing.F) ? sl.infinite.governing.F : null;
  if (!iv.counts && infG !== null && infG < v.F - 1e-9) {
    const gov = sl.infinite.governing;
    const row = (sl.infinite.rows || []).find((r) => r.nr === gov.nr) || {};
    const cohesion = finite(row.c) && row.c > 0;
    const wetLevel = gov.case === 'wet' && sl.geometry.water && sl.geometry.water.kind === 'level';
    const why1 = [];
    if (cohesion) why1.push(L('lässt den Halt an den Enden der Schicht weg', 'leaves out the support at the ends of the layer'));
    if (wetLevel) why1.push(L('rechnet mit Wasser bis OK Gelände', 'assumes water up to ground level'));
    body += note(tx(
      `Die unendlich lange Böschung gibt hier ein kleineres F. Sie ist nur ein Überschlag für einen sehr langen, gleichmässigen Hang${why1.length ? ` und ${why1.join(' und ')}` : ''}.${!cohesion ? ' Ohne Kohäsion nähern sich flache Kreise nahe der Oberfläche diesem Wert.' : ''}`,
      `The infinite slope gives a smaller F here. It is only an estimate for a very long, uniform slope${why1.length ? ` and ${why1.join(' and ')}` : ''}.${!cohesion ? ' Without cohesion shallow circles close to the surface approach this value.' : ''}`,
    ));
  }
  // ebene Gleitfuge kleiner als der Kreis (mit F∞ massgebend weiterhin gegen den Kreis verglichen)
  body += wedgeAside(ctx, sl, Fc, tx(
    'Die ebene Gleitfuge gibt hier ein kleineres F als der Kreis: Auch dieser Bruchmechanismus verdient Beachtung.',
    'The planar slip surface gives a smaller F than the circle here: this failure mechanism also deserves attention.',
  ));
  body += taylorNote(sl);
  if (ctx.explain) {
    const fExplain = design
      ? tx('F ist das Verhältnis von haltenden zu treibenden Kräften entlang der Bruchfläche. F_d = 1 heisst: mit den Bemessungswerten gerade noch im Gleichgewicht. Die Reserve steckt schon in φ_d, c_d und q_d.',
        'F is the ratio of resisting to driving forces along the failure surface. F_d = 1 means: just in equilibrium with the design values. The reserve is already contained in φ_d, c_d and q_d.')
      : tx('F ist das Verhältnis von haltenden zu treibenden Kräften entlang der Bruchfläche. F = 1 heisst: gerade noch im Gleichgewicht. F_erf verlangt eine Reserve dazu.',
        'F is the ratio of resisting to driving forces along the failure surface. F = 1 means: just in equilibrium. F_req demands a reserve on top.');
    // F∞ mit Wasser ist nicht tan φ / tan β: die Formel nennen, die zählt (Rechenprüfung 26.12.2026)
    const wetCase = ((sl.infinite || {}).governing || {}).case;
    const [thinDe, thinEn] = wetCase === 'wet'
      ? ['Hier ist F∞ = (γ − γ_w)/γ · tan φ / tan β: gerechnet mit Wasser bis OK Gelände, das parallel zum Hang strömt. Liegt das Wasser tiefer, ist das die sichere Seite.', 'Here F∞ = (γ − γ_w)/γ · tan φ / tan β: calculated with water up to ground level, flowing parallel to the slope. If the water lies deeper, this is on the safe side.']
      : wetCase && wetCase !== 'dry' ? ['F∞ hängt nur von φ, β und dem Anteil des Wassers ab (Schritt „Sicherheit im Überschlag“).', 'F∞ only depends on φ, β and the share of the water (step “Rough estimate of safety”).']
        : ['Sie ist F∞ = tan φ / tan β.', 'It is F∞ = tan φ / tan β.'];
    body += iv.governs
      ? why(tx('Warum zählt hier die unendlich lange Böschung?', 'Why does the infinite slope count here?'), [
        tx(`In einer Schicht ohne Kohäsion hält nur die Reibung. Ein flacher Gleitkörper dicht unter der Oberfläche hat dann immer dieselbe Sicherheit, egal, wie dünn er ist. ${thinDe} Die Gleitkreise der Suche haben eine Mindestbreite; F∞ erfasst die schmaleren.`,
          `In a layer without cohesion only friction holds. A shallow sliding body just below the surface then always has the same factor of safety, however thin it is. ${thinEn} The slip circles searched have a minimum width; F∞ covers the narrower ones.`),
        fExplain,
      ])
      : why(tx('Warum ist der Kreis massgebend?', 'Why does the circle govern?'), [
        tx('Die unendlich lange Böschung denkt sich einen endlosen Hang, die ebene Gleitfuge kennt nur eine Form der Bruchfläche. Der Gleitkreis rechnet Lamelle für Lamelle mit Boden, Wasser und Auflast und probiert sehr viele Kreise durch – er findet die ungünstigste Bruchfläche dieser Form.',
          'The infinite slope imagines an endless slope, the planar surface knows only one shape of failure surface. The slip circle calculates slice by slice with soil, water and surcharge and tries very many circles – it finds the least favourable failure surface of this shape.'),
        fExplain,
      ]);
  }
  addStep(ctx, title, body);
}

// Nachweis mit dem Umschalter: Kreis nach Bishop und freie Fläche nach Spencer nebeneinander, das kleinere F ist
// massgebend und wird benannt; zählt F∞ einer Schicht ohne Kohäsion mit, das kleinste der drei
function freeProofStep(ctx, sl, title) {
  const f = ctx.f;
  const S = ctx.S;
  const v = sl.verdict;
  const ok = Boolean(v.ok);
  const design = Boolean(ctx.design);
  const j = freeValid(sl.free) ? sl.free : null;
  const governs = j && sl.governs === 'free';
  const iv = infVerdict(sl);
  const Fc = sl.circle && finite(sl.circle.F) ? sl.circle.F : v.F;
  let body;
  if (iv.counts) {
    body = design
      ? note(tx(
        'Massgebend ist die kleinste Sicherheit aus drei Rechnungen: Gleitkreis nach Bishop, freie Gleitfläche nach Spencer, unendlich lange Böschung. Diese zählt nur für Schichten ohne Kohäsion, die in der Böschungsfläche liegen. Alle rechnen mit den Bemessungswerten φ_d, c_d und q_d. Die Sicherheit muss mindestens 1.00 erreichen (SIA 267).',
        'The smallest factor of safety of three calculations governs: slip circle (Bishop), free slip surface (Spencer), infinite slope. The latter only counts for layers without cohesion in the slope face. All use the design values φ_d, c_d and q_d. The factor of safety must reach at least 1.00 (SIA 267).',
      ))
      : note(tx(
        'Massgebend ist die kleinste Sicherheit aus drei Rechnungen: Gleitkreis nach Bishop, freie Gleitfläche nach Spencer, unendlich lange Böschung. Diese zählt nur für Schichten ohne Kohäsion, die in der Böschungsfläche liegen. Kreis und Fläche berücksichtigen Kohäsion, Schichten, Wasser und Auflast; F∞ erfasst das flache Abrutschen einer Schicht ohne Kohäsion, schmaler als die Kreise der Suche. F_min muss mindestens F_erf erreichen.',
        'The smallest factor of safety of three calculations governs: slip circle (Bishop), free slip surface (Spencer), infinite slope. The latter only counts for layers without cohesion in the slope face. Circle and surface account for cohesion, layers, water and surcharge; F∞ covers the shallow sliding of a layer without cohesion, narrower than the circles searched. F_min must reach at least F_req.',
      ));
  } else {
    body = design
      ? note(tx(
        'Massgebend ist die kleinere Sicherheit von Gleitkreis nach Bishop und freier Gleitfläche nach Spencer, beide mit den Bemessungswerten φ_d, c_d und q_d. Sie muss mindestens 1.00 erreichen (SIA 267).',
        'The smaller factor of safety of the slip circle (Bishop) and the free slip surface (Spencer) governs, both with the design values φ_d, c_d and q_d. It must reach at least 1.00 (SIA 267).',
      ))
      : note(tx(
        'Massgebend ist die kleinere Sicherheit von Gleitkreis nach Bishop und freier Gleitfläche nach Spencer: Beide berücksichtigen Kohäsion, Schichten, Wasser und Auflast. F_min ist die kleinste Sicherheit aller untersuchten Kreise und Flächen; sie muss mindestens F_erf erreichen.',
        'The smaller factor of safety of the slip circle (Bishop) and the free slip surface (Spencer) governs: both account for cohesion, layers, water and surcharge. F_min is the smallest factor of safety of all circles and surfaces examined; it must reach at least F_req.',
      ));
  }
  if (!j) {
    const text = message({ code: 'slFreeNone', params: iv.governs ? { layer: iv.g.nr } : {} }, { decimals: ctx.d });
    body += given(tx(text, text));
  }
  const inf = iv.F;
  const wedge = sl.wedge && finite(sl.wedge.F) ? sl.wedge.F : null;
  // Kreis und Fläche mit so vielen Stellen, dass sie sich unterscheiden (mindestens wie das Urteil)
  const n = j ? Math.max(ctx.Fdigits, apartDigits(Fc, j.F, ctx.mid)) : ctx.Fdigits;
  // ist F∞ massgebend: Kreis und Fläche zusätzlich so genau, dass sie sich von F∞ unterscheiden
  const nLam = iv.governs ? Math.max(n, apartDigits(Fc, inf, ctx.mid), j ? apartDigits(j.F, inf, ctx.mid) : 0) : n;
  const compare = [];
  if (inf !== null) compare.push(`F_{\\infty${S.fd}} = ${iv.governs ? fixed(inf, Math.max(ctx.Fdigits, ctx.FdigitsCircle)) : f.safe(inf)}`);
  if (wedge !== null) compare.push(`F_{\\text{${S.wedge}}${S.fd}} = ${f.safe(wedge)}`);
  compare.push(`F_{\\text{${S.circle}}${S.fd}} = ${fixed(Fc, nLam)}`);
  if (j) compare.push(`F_{\\text{Spencer}${S.fd}} = ${fixed(j.F, nLam)}`);
  body += eq(compare.join(',\\qquad ')) + infinityAside(iv, v.F);
  const t = verdictTexts(v.F, v.Freq, ok, ctx.mid, 'ge', 'exact');
  const mark = v.open ? '' : checkMark(ok); // open: ebene Fuge unter der Grenze (slWedgeLower), kein ✓ (Entscheid vom 26.12.2026)
  const govSym = iv.governs ? `F_{\\infty${S.fd}}` : `F_{\\text{${governs ? 'Spencer' : S.circle}}${S.fd}}`;
  body += design
    ? verdictRow(res(`F_{d} = ${govSym} = ${underlined(t.value)} ${ok ? '\\ge' : '<'} \\mathord{${t.limit}${mark}}`), v)
    : verdictRow(res(`F_{\\min} = ${govSym} = ${underlined(t.value)} ${ok ? '\\ge' : '<'} \\mathord{F_{\\text{${S.erf}}} = ${t.limit}${mark}}`), v);
  // Vorschlag 5 (Entscheid vom 21.12.2026): freie Fläche massgebend und weniger als 2 % über F_erf (sl.verdict.close)
  if (governs && v.close) {
    const text = message({ code: 'slFreeClose', params: {} }, { decimals: ctx.d });
    body += given(tx(text, text));
  }
  if (iv.governs) body += infGovernsText(ctx, iv, j ? 'free' : 'circle');
  else {
    body += given(governs
      ? tx('Massgebend ist die freie Gleitfläche nach Spencer.', 'The free slip surface (Spencer) governs.')
      : tx('Massgebend ist der Gleitkreis nach Bishop.', 'The slip circle (Bishop) governs.'));
  }
  if (design && !ok) {
    body += given(tx(
      'F_d < 1.00: Der Nachweis mit Bemessungswerten nach SIA 267 ist nicht erfüllt. ' + remedies(ctx, iv && iv.governs).de,
      'F_d < 1.00: the check with design values to SIA 267 is not satisfied. ' + remedies(ctx, iv && iv.governs).en,
    ));
  } else if (v.open) {
    // kein „erfüllt“: Der Grund steht in der Meldung zur ebenen Fuge (wedgeAside)
  } else if (design) {
    body += note(tx('Der Nachweis mit Bemessungswerten nach SIA 267 ist erfüllt.', 'The check with design values to SIA 267 is satisfied.'));
  } else if (v.F < 1) {
    body += given(tx(
      'F < 1: Die Böschung ist rechnerisch nicht standsicher – die treibenden Kräfte überwiegen. ' + remedies(ctx, iv && iv.governs).de,
      'F < 1: the slope is not stable by calculation – the driving forces prevail. ' + remedies(ctx, iv && iv.governs).en,
    ));
  } else if (!ok) {
    body += given(tx(
      `Die erforderliche Sicherheit F_${S.erf} = ${plainNum(v.Freq)} ist nicht erreicht. ${remedies(ctx, iv && iv.governs).de}`,
      `The required factor of safety F_${S.erf} = ${plainNum(v.Freq)} is not reached. ${remedies(ctx, iv && iv.governs).en}`,
    ));
  } else {
    body += note(tx('Die Böschung ist mit der erforderlichen Sicherheit standsicher.', 'The slope is stable with the required factor of safety.'));
  }
  // nur Überschlag (Schicht mit Kohäsion): F∞ kleiner als das Urteil wird erklärt; zählt F∞ mit, ist er nie kleiner
  const infG = sl.infinite && sl.infinite.governing && finite(sl.infinite.governing.F) ? sl.infinite.governing.F : null;
  if (!iv.counts && infG !== null && infG < v.F - 1e-9) {
    const gov = sl.infinite.governing;
    const row = (sl.infinite.rows || []).find((r) => r.nr === gov.nr) || {};
    const cohesion = finite(row.c) && row.c > 0;
    const wetLevel = gov.case === 'wet' && sl.geometry.water && sl.geometry.water.kind === 'level';
    const why1 = [];
    if (cohesion) why1.push(L('lässt den Halt an den Enden der Schicht weg', 'leaves out the support at the ends of the layer'));
    if (wetLevel) why1.push(L('rechnet mit Wasser bis OK Gelände', 'assumes water up to ground level'));
    body += note(tx(
      `Die unendlich lange Böschung gibt hier ein kleineres F. Sie ist nur ein Überschlag für einen sehr langen, gleichmässigen Hang${why1.length ? ` und ${why1.join(' und ')}` : ''}.${!cohesion ? ' Ohne Kohäsion nähern sich flache Gleitflächen nahe der Oberfläche diesem Wert.' : ''}`,
      `The infinite slope gives a smaller F here. It is only an estimate for a very long, uniform slope${why1.length ? ` and ${why1.join(' and ')}` : ''}.${!cohesion ? ' Without cohesion shallow slip surfaces close to the surface approach this value.' : ''}`,
    ));
  }
  // ebene Gleitfuge kleiner als Kreis und freie Fläche (mit F∞ massgebend weiterhin gegen diese beiden verglichen)
  const Flam = j ? Math.min(Fc, j.F) : Fc;
  body += wedgeAside(ctx, sl, Flam, tx(
    'Die ebene Gleitfuge gibt hier ein kleineres F als Kreis und freie Fläche: Auch dieser Bruchmechanismus verdient Beachtung.',
    'The planar slip surface gives a smaller F than the circle and the free surface here: this failure mechanism also deserves attention.',
  ));
  body += taylorNote(sl);
  if (ctx.explain) {
    body += why(tx('Warum zählt die kleinere Sicherheit?', 'Why does the smaller factor of safety count?'), [
      iv.counts
        ? tx('Kreis und freie Fläche sind zwei Formen der Bruchfläche, beide Lamelle für Lamelle mit Boden, Wasser und Auflast gerechnet; F∞ ist das flache Abrutschen einer Schicht ohne Kohäsion dicht unter der Oberfläche. Der Boden bricht dort, wo er am schwächsten ist: massgebend ist darum die kleinste Sicherheit. Die ebene Gleitfuge bleibt ein Überschlag.',
          'The circle and the free surface are two shapes of failure surface, both calculated slice by slice with soil, water and surcharge; F∞ is the shallow sliding of a layer without cohesion just below the surface. The soil fails where it is weakest: the smallest factor of safety therefore governs. The planar slip surface remains an estimate.')
        : tx('Kreis und freie Fläche sind zwei Formen der Bruchfläche, beide Lamelle für Lamelle mit Boden, Wasser und Auflast gerechnet. Der Boden bricht dort, wo er am schwächsten ist: massgebend ist darum die kleinere Sicherheit. Die unendlich lange Böschung und die ebene Gleitfuge bleiben Überschläge.',
          'The circle and the free surface are two shapes of failure surface, both calculated slice by slice with soil, water and surcharge. The soil fails where it is weakest: the smaller factor of safety therefore governs. The infinite slope and the planar slip surface remain estimates.'),
      design
        ? tx('F ist das Verhältnis von haltenden zu treibenden Kräften entlang der Bruchfläche. F_d = 1 heisst: mit den Bemessungswerten gerade noch im Gleichgewicht. Die Reserve steckt schon in φ_d, c_d und q_d.',
          'F is the ratio of resisting to driving forces along the failure surface. F_d = 1 means: just in equilibrium with the design values. The reserve is already contained in φ_d, c_d and q_d.')
        : tx('F ist das Verhältnis von haltenden zu treibenden Kräften entlang der Bruchfläche. F = 1 heisst: gerade noch im Gleichgewicht. F_erf verlangt eine Reserve dazu.',
          'F is the ratio of resisting to driving forces along the failure surface. F = 1 means: just in equilibrium. F_req demands a reserve on top.'),
    ]);
  }
  addStep(ctx, title, body);
}

// Hinweis oben bei 0/1 Stellen (wie Spundwand und Erddruck)
function roundingLine(d) {
  const text = d === 1
    ? L('Ergebnisse mit 1 Nachkommastelle wie in der Karte; Kräfte mit drei gültigen Ziffern, Längen und Sicherheiten mit zwei Nachkommastellen, damit sich die Rechnung nachvollziehen lässt.', 'Results with 1 decimal place as in the card; forces with three significant digits, lengths and factors of safety with two decimal places so that the calculation can be followed.')
    : L('Ergebnisse ohne Nachkommastellen wie in der Karte; Kräfte mit drei gültigen Ziffern, Längen und Sicherheiten mit zwei Nachkommastellen, damit sich die Rechnung nachvollziehen lässt.', 'Results without decimal places as in the card; forces with three significant digits, lengths and factors of safety with two decimal places so that the calculation can be followed.');
  return `<p class="gb-muted sol-rounding">${escapeHtml(text)}</p>`;
}

// ---------- Einstieg ----------

// Stufe „Erklärt“: dazu je Schritt die Box „Begriffe“ (js/terms.js) – „Übersicht“ und „Prüfung“ bleiben, wie sie sind
export function slopeSolution(model, sl, opts = {}) {
  const out = slopeSolutionSteps(model, sl, opts);
  if (!opts || opts.mode !== 'explain' || !out || typeof out.html !== 'string') return out;
  return { ...out, html: withTerms(out.html, termsFor('slope')) };
}

function slopeSolutionSteps(model, sl, opts = {}) {
  const ctx = solutionContext(opts && typeof opts === 'object' ? opts : {});
  ctx.model = model;
  // Bemessungswerte nach SIA 267 nur, wenn das Ergebnis sie trägt (sl.design); sonst alles wie bisher
  ctx.design = sl && typeof sl === 'object' && sl.design && sl.design.method === 'sia267' ? sl.design : null;
  ctx.f = formats(ctx);
  ctx.S = symbols(ctx.design);
  const title = L('Böschung', 'Slope');
  try {
    if (!sl || typeof sl !== 'object' || !sl.geometry) {
      hintStep(ctx, title, escapeHtml(L('Noch kein Ergebnis der Böschung – zuerst die Eingaben vervollständigen.', 'No slope result yet – complete the input first.')));
      return finish(ctx);
    }
    if (!sl.ok || !sl.circle || !Array.isArray(sl.circle.slices)) {
      const errors = Array.isArray(sl.errors) ? sl.errors : [];
      const list = errors.length ? msgList(errors, ctx.d) : escapeHtml(L('Es wurde kein gültiger Gleitkreis gefunden.', 'No valid slip circle was found.'));
      hintStep(ctx, title, `${escapeHtml(L('Noch nicht berechenbar:', 'Not yet calculable:'))}<br>${list}`);
      return finish(ctx);
    }
    if (!Array.isArray(sl.warnings)) sl = { ...sl, warnings: [] };
    const v = sl.verdict;
    // Stellen der Sicherheit des Kreises: wie im Nachweis (Zahl passt zum Urteil)
    ctx.Fdigits = v && finite(v.F) && finite(v.Freq) ? verdictTexts(v.F, v.Freq, Boolean(v.ok), ctx.mid, 'ge', 'exact').digits : ctx.mid;
    // Stellen von F_Kreis: wie im Nachweis; ist die freie Fläche massgebend, so viele, dass sich beide unterscheiden
    // ist F∞ einer Schicht ohne Kohäsion massgebend, so viele, dass sich F_Kreis von F∞ unterscheidet
    const infF = sl.infinite && sl.infinite.governing ? sl.infinite.governing.F : null;
    ctx.FdigitsCircle = freeShown(sl) && sl.governs === 'free' && freeValid(sl.free) && finite(sl.circle.F)
      ? apartDigits(sl.circle.F, sl.free.F, ctx.mid)
      : sl.governs === 'infinite' && finite(infF) && finite(sl.circle.F) ? apartDigits(sl.circle.F, infF, ctx.mid) : ctx.Fdigits;
    // massgebender Kreis ganz in einer dünnen Schicht: eigene Abhilfe (remedies)
    ctx.helps = helpsOf(sl);
    ctx.thin = sl.governs === 'circle' && sl.circle.search && sl.circle.search.thin ? sl.circle.search.thin : null;
    if (ctx.d < 2) ctx.blocks.push(roundingLine(ctx.d));

    ctx.part = 'slopeGeo';
    slopeStep(ctx, sl, model);
    soilStep(ctx, sl, model);
    if (ctx.design) designStep(ctx, sl);
    ctx.part = 'slopeInf';
    infiniteStep(ctx, sl);
    ctx.part = 'slopeWedge';
    wedgeSteps(ctx, sl);
    ctx.part = 'slopeCircle';
    const plain = ctx.f;
    ctx.f = thinForces(ctx, sl.circle.slices);
    circleStep(ctx, sl);
    slicesStep(ctx, sl);
    iterationStep(ctx, sl);
    ctx.f = plain;
    // eigener Gleitkreis (nur eingeschaltet): im selben Abschnitt, vor dem Nachweis
    if (sl.ownCircle && typeof sl.ownCircle === 'object') ownCircleStep(ctx, sl);
    // freie Gleitfläche nach Spencer (nur mit dem Umschalter): eigener Abschnitt vor dem Nachweis
    if (freeShown(sl)) {
      ctx.part = 'slopeFree';
      freeSteps(ctx, sl);
    }
    ctx.part = 'slopeProof';
    proofStep(ctx, sl);
    if (!('free' in sl)) closeLast(ctx, given(tx(...NOT_CHECKED.slope)));
    return finish(ctx);
  } catch (error) {
    // Nie den ganzen Lösungsweg verlieren: was schon steht, bleibt; dazu ein Hinweis
    if (typeof console !== 'undefined' && opts && opts.debug) console.error(error);
    ctx.part = null;
    hintStep(ctx, title, escapeHtml(L('Dieser Teil des Lösungswegs liess sich nicht erstellen.', 'This part of the worked solution could not be created.')));
    return finish(ctx);
  }
}
