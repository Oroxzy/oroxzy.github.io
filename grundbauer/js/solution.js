// Lösungsweg von Grundbauer Web: Erddruck, Erdwiderstand, Ruhedruck, Wasserdruck, Kräfteparallelogramm und das
// Verhältnis E_ph / E_ah – Schritt für Schritt mit den Bausteinen aus shared/steps.js. Läuft ohne DOM (Node-Tests:
// tests-solution.js).
//
// renderSolution(model, ep, extra, { mode, decimals, lang }) → HTML-String
//   ep     Ergebnis von computeEarthPressure (earth-pressure.js, Schema EP in docs/web/ARCHITEKTUR.md); gezeigt werden
//          genau dessen Zahlen, der Lösungsweg rechnet nichts Eigenes (nur die Zwischenwerte der Coulomb-Formel)
//   extra  { sheetPile, wall }: Ergebnisse von computeSheetPile bzw. computeWall (für solution-sheet.js / -wall.js)
//   mode   'overview' (Übersicht: knapp, Ergebnisse) | 'exam' (Prüfung: ganzer Rechenweg; note() blendet die
//          Oberfläche aus, given() bleibt) | 'explain' (Erklärt: wie Prüfung, dazu die „Warum?“-Boxen)
//   lang   nur Information: die Sprache gilt über L() (js/i18n.js)
//   sketch Skizzen zum Aufklappen an den Schritten (js/solution-sketch.js): { style } wie view.style der grossen
//          Skizze; ohne Angabe Stil „einfach“, false = keine
//
// Ablauf je model.mode:
//   earth     je Bodenschicht Beiwert K_ah (Coulomb, Formel mit eingesetzten Zahlen), je Teilschicht σ_v, Ordinaten
//             e = K·σ_v, Kohäsion (Netto-Ordinaten, Druckbeginn t0 nur bei 0 < t0 < h), Mindesterddruck (φ = 40°; wo er
//             und der Erddruck mit Kohäsion gleich gross sind, ist die Schicht geteilt), Kraft als Rechteck + Dreieck und ihre Tiefe; Summe und Lage; dann Erdwiderstand (K_ph mit δ_p = −φ/3),
//             Wasserdruck (netto), Kräfteparallelogramme und E_ph / E_ah
//   atRest    wie earth mit K0 = 1 − sin φ, ohne Kohäsion und ohne passive Seite
//   sheetPile nur sheetSolution(…) aus solution-sheet.js
//   wall      wallSolution(…) aus solution-wall.js: Schritt 1 „Abmessungen und Kippachse“, dann die Erddruck-Schritte
//             von hier (mit dem Krafteck E_a, E_ah, E_av, ohne E_ph / E_ah, mit Abschnittstiteln), dann Gewichte,
//             Momente und Nachweise; die Nummern laufen durch
// Meldungen aus ep.errors / ep.warnings zeigt die Oberfläche; hier steht nur, was zum Rechenweg gehört.
//
// Zahlen: Ergebnisse (kN/m², kN/m, Tiefen) mit `decimals` Stellen, Höhen und Eingaben ohne Informationsverlust,
// Beiwerte K mit 3 Stellen (so rechnet earth-pressure.js), Winkel mit max(2, decimals) Stellen, Zwischenwerte der
// Coulomb-Formel mit 4 Stellen. Jede Zeile „… = Rechnung (=|≈) Wert“ rechnet relation() mit den gezeigten Zahlen
// nach: geht der gezeigte Wert damit nicht genau auf, steht „≈“.
import { L } from './i18n.js';
import { fixed, length } from '../shared/format.js';
import { cohesionCoefPassive, passiveTiltCohesion } from './earth-pressure.js';
import { step, note, given, why, underlined, unit, relation, checkMark, tex } from '../shared/steps.js';
import { eq, res, sk, hold, sigDecimals, stepText, midText, samePlaces, sameSteps, AREA_SOLUTIONS } from './solution-base.js';
export { sigDecimals, stepText, midText }; // Zahlenformen der Zwischenwerte: solution-base.js (auch für die Spundwand)
import { partHead } from './solution-parts.js';
import { verdictTexts } from './verdict.js';
import { sketchOptions, withSketch } from './solution-sketch.js';
import { withTerms, termsFor, termArea } from './terms.js';

export const SOLUTION_MODES = ['overview', 'exam', 'explain'];

const DEG = Math.PI / 180;
const EPS = 1e-9;
const MIN_PHI = 40; // Mindesterddruck: Ersatzreibungswinkel wie earth-pressure.js
const sind = (deg) => Math.sin(deg * DEG);
const cosd = (deg) => Math.cos(deg * DEG);
const tand = (deg) => Math.tan(deg * DEG);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------- Zahlen und TeX

// Zahl mit höchstens `digits` Stellen, ohne angehängte Nullen (Eingaben: 21, 32.5, 0.25)
function trimmed(value, digits) {
  const text = fixed(value, digits);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}
const vt = (ctx, v) => fixed(v, ctx.d); // Endwert: kN/m², kN/m, Tiefe – wie Kopf und Karte
const st = (ctx, v) => midText(v, ctx.d);
const sketchFmt = (ctx) => (v) => stepText(v, ctx.d); // Zahlen in den Skizzen: Stellen der Anzeige
const lt = (ctx, v) => length(v, ctx.d); // Höhe aus der Eingabe (3.425 bleibt 3.425)
const kt = (v) => fixed(v, 3); // Beiwert K
const at = (ctx, v) => trimmed(v, ctx.mid); // Winkel
const pt = (ctx, v) => trimmed(v, Math.max(3, ctx.mid)); // Winkel der Zerlegung: E · tan 16.67° verfehlte die letzte Stelle
const it = (v) => trimmed(v, 3); // Eingabe (γ, φ, c, q)
// Zwischenwert der Coulomb-Formel: mindestens 4 Stellen und 4 gültige Ziffern (φ = 0.1°: w = 0.000005076 statt
// 0.0000, sonst gingen die gezeigten Zahlen nicht auf; Prüfrunde 3, K5)
const ct = (v) => fixed(v, Math.max(4, sigDecimals(v, 4)));
const nn = (text) => Number(text);

// Vergleich zweier Werte mit so vielen Stellen, dass die gezeigten Zahlen zum Zeichen passen (nicht „0 > 0“).
// greater: das Zeichen ist „>“ (sonst „≤“). Beginnt mit der Form der Zwischenwerte.
export function compareTexts(a, b, greater, decimals) {
  const fits = (ta, tb) => (greater ? nn(ta) > nn(tb) : nn(ta) <= nn(tb));
  const ta = stepText(a, decimals);
  const tb = stepText(b, decimals);
  if (fits(ta, tb)) return [ta, tb];
  for (let dd = Math.max(decimals, 1); dd <= 4; dd++) {
    if (fits(fixed(a, dd), fixed(b, dd))) return [fixed(a, dd), fixed(b, dd)];
  }
  return [fixed(a, 4), fixed(b, 4)];
}

const isNeg = (t) => String(t).startsWith('-');
// Operand in einer Summe oder einem Produkt: negative Zahlen in Klammern
const op = (t) => (isNeg(t) ? `\\left(${t}\\right)` : t);
const dg = (t) => `${t}^{\\circ}`;
const dop = (t) => (isNeg(t) ? `\\left(${t}^{\\circ}\\right)` : `${t}^{\\circ}`);

const U = {
  p: () => unit('kN/m^2'),
  f: () => unit('kN/m'),
  m: () => unit('m'),
  g: () => unit('kN/m^3'),
};

// „lhs = Schritt = Schritt … (=|≈) Wert“. calc: letzte Rechnung mit den gezeigten Zahlen; final: Wert doppelt
// unterstrichen. Ohne Schritte: „lhs = Wert“.
// Jede kurze Stufe ist ein untrennbares Stück (hold(), solution-base.js): am Handy bricht die Zeile vor „=“ um,
// nicht mitten im Produkt („10.00 + 19 ·“ | „3.00 = 67.00“).
function chain(lhs, steps, calc, value, u = '', final = false) {
  const shown = final ? underlined(`${value}${u}`) : `${value}${u}`;
  if (!steps.length) return `${lhs} = ${shown}`;
  return `${lhs} = ${steps.map(hold).join(' = ')} ${relation(calc, value)} ${shown}`;
}

// Wörter in Formeln (Indizes)
function words() {
  return {
    top: L('oben', 'top'),
    bottom: L('unten', 'bottom'),
    net: L('netto', 'net'),
    rect: L('Rechteck', 'rect'),
    tri: L('Dreieck', 'tri'),
    p: L('Druck', 'press'),
    tot: L('ges', 'tot'),
    soil: L('Boden', 'soil'),
    sole: L('Sohle', 'exc'),
    gws: L('GWS', 'GWL'),
    equal: L('gleich', 'equal'),
  };
}

// δ/φ als Bruch
function ratioTex(r) {
  const a = Math.abs(r);
  const sign = r < 0 ? '-' : '';
  if (Math.abs(a - 1 / 3) < 1e-9) return `${sign}\\dfrac{1}{3}`;
  if (Math.abs(a - 2 / 3) < 1e-9) return `${sign}\\dfrac{2}{3}`;
  return trimmed(r, 3);
}
function ratioHtml(r) {
  const a = Math.abs(r);
  const sign = r < 0 ? '−' : '';
  if (Math.abs(a - 1 / 3) < 1e-9) return `${sign}1/3`;
  if (Math.abs(a - 2 / 3) < 1e-9) return `${sign}2/3`;
  return trimmed(r, 3).replace('-', '−');
}
const htmlNum = (t) => String(t).replace('-', '−');

const sub = (html) => `<p class="sol-sub">${html}</p>`;

// ---------------------------------------------------------------- Namen

const SIDE_SUB = { active: 'ah', passive: 'ph', atRest: '0' };
const partLabel = (part) => (part.piece ? `${part.nr}.${part.piece}` : `${part.nr}`);
const tagOf = (kind, part) => (kind === 'atRest' ? `0,${partLabel(part)}` : `${SIDE_SUB[kind]}${partLabel(part)}`);
// Schichtnummer ohne Komma (K_ah1 wie E_ah1 und e_ah1,oben); beim Ruhedruck immer mit Komma (K_0,1, E_0,1 – „01“
// wäre nicht lesbar)
const kSym = (kind, nr) => (kind === 'atRest' ? `K_{0,${nr}}` : `K_{\\text{${SIDE_SUB[kind]}${nr}}}`);
const kMinSym = (nr) => `K_{\\text{ah${nr},min}}`;
const eSym = (tag, pos) => `e_{\\text{${tag},${pos}}}`;
const eNetSym = (W, tag, pos) => `e^{\\text{${W.net}}}_{\\text{${tag},${pos}}}`;
const ESym = (tag, extra = '') => `E_{\\text{${tag}${extra ? `,${extra}` : ''}}}`;
const zSym = (tag) => `z_{\\text{${tag}}}`;
const TOTAL = { active: 'E_{\\text{ah}}', passive: 'E_{\\text{ph}}', atRest: 'E_{\\text{0h}}' };
const TOTAL_Z = { active: 'z_{\\text{ah}}', passive: 'z_{\\text{ph}}', atRest: 'z_{\\text{0h}}' };

// ---------------------------------------------------------------- Kontext

function makeContext(model, ep, opts) {
  const raw = Number(opts.decimals);
  const d = opts.decimals !== null && opts.decimals !== undefined && Number.isFinite(raw) ? Math.min(4, Math.max(0, Math.round(raw))) : 2;
  const mode = SOLUTION_MODES.includes(opts.mode) ? opts.mode : 'overview';
  return {
    model, ep, d, mid: Math.max(2, d), mode,
    full: mode !== 'overview', // ganzer Rechenweg (Prüfung, Erklärt)
    explain: mode === 'explain',
    n: 0, // letzte vergebene Schrittnummer
    area: MODES_OF_EP.includes(ep.mode) ? ep.mode : model.mode,
    sketch: sketchOptions(opts.sketch), // Skizzen im Lösungsweg (js/solution-sketch.js), null = keine
    told: new Map(), // Erklärungen: Schlüssel → Nummer des Schritts, in dem sie zum ersten Mal ganz stehen
  };
}
// Erklärungen stehen nur beim ersten Vorkommen ganz (Entscheid 06.12.2026). first(ctx, key) → 0 beim ersten Mal
// (und merkt sich den kommenden Schritt), sonst die Nummer des Schritts mit der vollen Erklärung.
function first(ctx, key) {
  if (ctx.told.has(key)) return ctx.told.get(key);
  ctx.told.set(key, ctx.n + 1);
  return 0;
}
const asStep = (nr) => L(`wie in Schritt ${nr}`, `as in step ${nr}`);
const MODES_OF_EP = ['earth', 'atRest', 'sheetPile', 'wall'];

const blocked = (text) => `<p class="sol-blocked">${text}</p>`;

// ---------------------------------------------------------------- Beiwerte (Coulomb, Jaky)

// Zwischenwerte der Coulomb-Formel wie earth-pressure.js (coulombKah / coulombKph): α der Eingabe, in der Formel
// mit umgekehrtem Vorzeichen (aF = −α). Aktiv δ = ratio·φ, passiv δ_p* = |δ_p| = φ/3.
// → { Z (Zähler cos²), c2 (cos² α), w (Wurzelterm), K, aF, delta } oder null
export function coulombParts({ passive = false, phi, alpha = 0, beta = 0, ratio = 0 }) {
  if (![phi, alpha, beta, ratio].every(finite)) return null;
  const aF = -alpha;
  const delta = passive ? Math.abs(ratio) * phi : ratio * phi;
  const Z = passive ? cosd(phi + aF) ** 2 : cosd(phi - aF) ** 2;
  const c2 = cosd(aF) ** 2;
  const w = passive
    ? (sind(phi + delta) * sind(phi + beta)) / (cosd(delta - aF) * cosd(beta - aF))
    : (sind(phi + delta) * sind(phi - beta)) / (cosd(delta + aF) * cosd(aF - beta));
  if (!(w >= 0)) return null;
  const K = Z / (c2 * (passive ? 1 - Math.sqrt(w) : 1 + Math.sqrt(w)) ** 2);
  return Number.isFinite(K) ? { Z, c2, w, K, aF, delta } : null;
}

// Die Formel zählt die Wandneigung andersherum als die Eingabe. Damit α überall dasselbe bedeutet (Entscheid
// 06.12.2026), steht in der Formel ein eigenes Zeichen α′ = −α, auch bei α = 0: Mit α stand dort eine Formel, die mit dem
// Vorzeichen der Eingabe falsch ist (Rechenprüfung 26-12: α = −8° gab damit K_ah = 0.264 statt 0.368).
const kahFormula = (a) => `\\dfrac{\\cos^{2}(\\varphi - ${a})}{\\cos^{2}${a} \\cdot \\left(1 + \\sqrt{\\dfrac{\\sin(\\varphi + \\delta) \\cdot \\sin(\\varphi - \\beta)}{\\cos(\\delta + ${a}) \\cdot \\cos(${a} - \\beta)}}\\right)^{2}}`;
const kphFormula = (a, b) => `\\dfrac{\\cos^{2}(\\varphi + ${a})}{\\cos^{2}${a} \\cdot \\left(1 - \\sqrt{\\dfrac{\\sin(\\varphi + \\delta_{p}^{*}) \\cdot \\sin(\\varphi + ${b})}{\\cos(\\delta_{p}^{*} - ${a}) \\cdot \\cos(${b} - ${a})}}\\right)^{2}}`;

// Formel mit eingesetzten Winkeln (aF = α′ = −α)
function coulombSubstituted(ctx, passive, phi, aF, beta, delta) {
  const P = dop(it(phi));
  const A = Math.abs(aF) > EPS ? dop(at(ctx, aF)) : dop('0');
  const B = dop(it(beta));
  const D = dop(at(ctx, delta));
  const inA = A.startsWith('\\left(') ? A : `(${A})`; // negative Winkel tragen ihre Klammer schon
  if (passive) {
    return `\\dfrac{\\cos^{2}(${P} + ${A})}{\\cos^{2}${inA} \\cdot \\left(1 - \\sqrt{\\dfrac{\\sin(${P} + ${D}) \\cdot \\sin(${P} + ${B})}{\\cos(${D} - ${A}) \\cdot \\cos(${B} - ${A})}}\\right)^{2}}`;
  }
  return `\\dfrac{\\cos^{2}(${P} - ${A})}{\\cos^{2}${inA} \\cdot \\left(1 + \\sqrt{\\dfrac{\\sin(${P} + ${D}) \\cdot \\sin(${P} - ${B})}{\\cos(${D} + ${A}) \\cdot \\cos(${A} - ${B})}}\\right)^{2}}`;
}

// Ergebniszeile K = Z / (cos²α · (1 ± √w)²) mit den Zwischenwerten (4 Stellen)
function coulombResult(sym, parts, passive, K) {
  const Z = ct(parts.Z);
  const c2 = ct(parts.c2);
  const w = ct(parts.w);
  const sign = passive ? '-' : '+';
  const calc = nn(Z) / (nn(c2) * (passive ? 1 - Math.sqrt(nn(w)) : 1 + Math.sqrt(nn(w))) ** 2);
  return chain(sym, [`\\dfrac{${Z}}{${c2} \\cdot \\left(1 ${sign} \\sqrt{${w}}\\right)^{2}}`], calc, kt(K), '', true);
}

// α′ = −α als eigene Zeile; bei senkrechter Wand ein Satz beim ersten Beiwert der Seite (told: schon gesagt).
// symbol: HTML des Zeichens der Eingabe, texSym: TeX dazu
function flipGiven(ctx, alpha, symbol, texSym, told) {
  if (Math.abs(alpha) <= EPS) {
    return told ? '' : given(L(`Die Formel zählt die Wandneigung andersherum als die Eingabe: ${symbol}′ = −${symbol} = 0°.`,
      `The formula counts the wall inclination the other way round than the input: ${symbol}′ = −${symbol} = 0°.`));
  }
  const a = trimmed(alpha, 3);
  return given(L(
    `Die Formel zählt die Wandneigung andersherum als die Eingabe. Darum steht in ihr ${symbol}′ = −${symbol}; ${symbol} selbst bleibt der Winkel der Eingabe.`,
    `The formula counts the wall inclination the other way round than the input. It therefore uses ${symbol}′ = −${symbol}; ${symbol} itself remains the angle of the input.`,
  )) + eq(alpha < 0
    ? `${texSym}' = -${texSym} = -${dop(a)} = ${dg(at(ctx, -alpha))}`
    // positiv: „−α = −10°“ genügt, „= −10° = −10°“ wiederholte nur denselben Wert
    : `${texSym}' = -${texSym} = ${dg(at(ctx, -alpha))}`);
}

// δ = δ/φ · φ (aktiv) als Zeile
function deltaLine(ctx, ratio, phi, sym = '\\delta', phiSym = '\\varphi') {
  if (Math.abs(ratio) <= EPS) return eq(`${sym} = ${dg('0')}`);
  const P = it(phi);
  return eq(chain(sym, [`${ratioTex(ratio)} \\cdot ${phiSym}`, `${ratioTex(ratio)} \\cdot ${dg(P)}`], ratio * nn(P), at(ctx, ratio * phi), '^{\\circ}'));
}

function activeCoefBody(ctx, part, side) {
  const { model } = ctx;
  const nr = part.nr;
  const phi = part.phi;
  const alpha = finite(part.alpha) ? part.alpha : 0;
  const beta = finite(part.beta) ? part.beta : 0;
  const ratio = finite(part.deltaRatio) ? part.deltaRatio : 0;
  const Ks = kSym('active', nr);
  const simple = Math.abs(alpha) <= EPS && Math.abs(beta) <= EPS && Math.abs(ratio) <= EPS;
  const told = first(ctx, `coef:active:${simple ? 'tan' : 'coulomb'}`);
  let body = told
    ? note(L(`Gleiche Formel ${asStep(told)}, mit den Winkeln dieser Schicht.`, `Same formula ${asStep(told)}, with the angles of this layer.`))
    : note(L('Der Beiwert K<sub>ah</sub> rechnet die senkrechte Spannung σ<sub>v</sub> in den waagrechten Erddruck um.', 'The coefficient K<sub>ah</sub> converts the vertical stress σ<sub>v</sub> into the horizontal earth pressure.'));
  // Stützmauer mit Ferse: Erddruck auf der lotrechten Ebene durch das Fersenende (retaining-wall.js wallPressurePlane)
  const plane = ctx.area === 'wall' && ctx.ep && ctx.ep.plane && ctx.ep.plane.heel ? ctx.ep.plane : null;
  if (plane && side.parts[0] && part.layerId === side.parts[0].layerId) {
    const raise = Math.abs(plane.raise) > EPS;
    const dh = htmlNum(lt(ctx, plane.raise));
    const z0 = htmlNum(lt(ctx, -plane.raise));
    const zStart = htmlNum(lt(ctx, side.parts[0].top));
    const run = 'b<sub>β</sub>'; // die Strecke auf dem Gelände; b′ ist die Länge der Sohle
    body += given(raise && plane.raise < 0
      ? L(`Stützmauer: Der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (α = 0°). Sie reicht bis zum Gelände, ${run}·tan |β| = ${z0} m unter OK Gelände an der Wand; Schicht ${nr} beginnt auf dieser Ebene deshalb bei z = ${zStart} m.`,
        `Retaining wall: the earth pressure acts on the vertical plane through the heel end (α = 0°). It reaches up to the ground surface, ${run}·tan |β| = ${z0} m below ground level at the wall; on this plane layer ${nr} therefore starts at z = ${zStart} m.`)
      : raise
      ? L(`Stützmauer: Der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (α = 0°). Sie reicht bis zum Gelände, Δh = ${run}·tan β = ${dh} m über OK Gelände an der Wand; Schicht ${nr} beginnt deshalb bei z = ${z0} m.`,
        `Retaining wall: the earth pressure acts on the vertical plane through the heel end (α = 0°). It reaches up to the ground surface, Δh = ${run}·tan β = ${dh} m above ground level at the wall; layer ${nr} therefore starts at z = ${z0} m.`)
      : L('Stützmauer: Der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (α = 0°).', 'Retaining wall: the earth pressure acts on the vertical plane through the heel end (α = 0°).'));
  }
  // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erddruck auf den Wandrücken mit seiner Neigung α
  const back = ctx.area === 'wall' && ctx.ep && ctx.ep.plane && ctx.ep.plane.route === 'back' && ctx.ep.plane.heelPossible;
  if (back && side.parts[0] && part.layerId === side.parts[0].layerId) {
    body += given(L('Stützmauer: Der Erddruck wirkt auf den Wandrücken (Wahl „Erddruck auf: Wandrücken“), ab OK Gelände an der Wand.',
      'Retaining wall: the earth pressure acts on the back of the wall (option “Earth pressure on: back of the wall”), from ground level at the wall.'));
  }
  body += given(`φ = ${htmlNum(it(phi))}°, α = ${htmlNum(it(alpha))}°, β = ${htmlNum(it(beta))}°, δ/φ = ${ratioHtml(ratio)}`);
  if (nr > 1 && Math.abs(Number(model.beta) || 0) > EPS) {
    body += note(model.betaAllLayers === false
      ? L('Die Geländeneigung β gilt nur für die oberste Schicht (Haken „Geländeneigung β auch in tieferen Schichten“ aus); darunter wird mit β = 0° gerechnet.', 'The ground slope β applies to the top layer only (option “Ground slope β in deeper layers too” off); below it β = 0° is used.')
      : L('Die Geländeneigung β gilt auch für diese tiefere Schicht.', 'The ground slope β also applies to this deeper layer.'));
  }
  if (simple) {
    // senkrechte Wand, waagrechtes Gelände, ohne Wandreibung: tan²(45° − φ/2)
    const P = it(phi);
    const inner = it(45 - nn(P) / 2);
    body += eq('K_{\\text{ah}} = \\tan^{2}\\left(45^{\\circ} - \\dfrac{\\varphi}{2}\\right)');
    body += res(chain(Ks, [`\\tan^{2}\\left(45^{\\circ} - \\dfrac{${dg(P)}}{2}\\right)`, `\\tan^{2}(${dg(inner)})`], tand(nn(inner)) ** 2, kt(part.K), '', true));
    if (ctx.full && !told) body += note(L('Senkrechte Wand, waagrechtes Gelände und keine Wandreibung: Die allgemeine Formel nach Coulomb wird zu tan²(45° − φ/2).', 'Vertical wall, level ground and no wall friction: the general Coulomb formula becomes tan²(45° − φ/2).'));
  } else {
    const parts = coulombParts({ phi, alpha, beta, ratio });
    if (ctx.full) body += deltaLine(ctx, ratio, phi);
    body += flipGiven(ctx, alpha, 'α', '\\alpha', told);
    body += eq(`K_{\\text{ah}} = ${kahFormula("\\alpha'")}`);
    if (ctx.full && parts) {
      body += eq(`${Ks} = ${coulombSubstituted(ctx, false, phi, parts.aF, beta, parts.delta)}`);
      body += res(coulombResult(Ks, parts, false, part.K));
    } else {
      body += res(`${Ks} = ${underlined(kt(part.K))}`);
    }
  }
  // Mindesterddruck: gleiche Formel mit dem Ersatzreibungswinkel φ_min = 40° (nur bindige Schichten, wenn
  // eingeschaltet). Eigene Zeichen φ_min und δ_min: φ und δ behalten im Schritt ihren Wert.
  const withMin = side.parts.find((p) => p.layerId === part.layerId && finite(p.Kmin));
  if (withMin) {
    const Km = kMinSym(nr);
    if (ctx.full) {
      body += sub(L('Beiwert für den Mindesterddruck', 'Coefficient for the minimum earth pressure'));
      body += given(L(`Gleiche Formel mit dem Ersatzreibungswinkel φ<sub>min</sub> = ${MIN_PHI}° statt φ = ${htmlNum(it(phi))}°${Math.abs(ratio) > EPS ? '; damit auch δ<sub>min</sub> statt δ' : ''}.`,
        `Same formula with the equivalent friction angle φ<sub>min</sub> = ${MIN_PHI}° instead of φ = ${htmlNum(it(phi))}°${Math.abs(ratio) > EPS ? '; hence δ<sub>min</sub> instead of δ' : ''}.`));
      const parts = coulombParts({ phi: MIN_PHI, alpha, beta, ratio });
      if (!simple) body += deltaLine(ctx, ratio, MIN_PHI, '\\delta_{\\min}', '\\varphi_{\\min}');
      if (simple) {
        const inner = it(45 - MIN_PHI / 2);
        body += res(chain(Km, [`\\tan^{2}\\left(45^{\\circ} - \\dfrac{\\varphi_{\\min}}{2}\\right)`, `\\tan^{2}(${dg(inner)})`], tand(nn(inner)) ** 2, kt(withMin.Kmin), '', true));
      } else if (parts) {
        body += eq(`${Km} = ${coulombSubstituted(ctx, false, MIN_PHI, parts.aF, beta, parts.delta)}`);
        body += res(coulombResult(Km, parts, false, withMin.Kmin));
      } else {
        body += res(`${Km} = ${underlined(kt(withMin.Kmin))}`);
      }
    } else {
      // δ_min gehört dazu: Mit δ der Schicht käme ein anderer Beiwert heraus (Gegenprüfung 26.12.2026)
      const dMin = Math.abs(ratio) > EPS ? `δ<sub>min</sub> = δ/φ · ${MIN_PHI}° = ${htmlNum(at(ctx, ratio * MIN_PHI))}°` : '';
      body += given(L(`Mindesterddruck: gleiche Formel mit φ<sub>min</sub> = ${MIN_PHI}°${dMin ? ` und ${dMin}` : ''}`, `Minimum earth pressure: same formula with φ<sub>min</sub> = ${MIN_PHI}°${dMin ? ` and ${dMin}` : ''}`));
      body += res(`${Km} = ${underlined(kt(withMin.Kmin))}`);
    }
  }
  if (ctx.explain) {
    const minNew = withMin && !first(ctx, 'coef:min');
    const minText = L(`Für bindige Schichten braucht es zusätzlich den Beiwert mit φ<sub>min</sub> = ${MIN_PHI}°: Er liefert den Mindesterddruck, der trotz Kohäsion mindestens angesetzt wird.`,
      `Cohesive layers also need the coefficient for φ<sub>min</sub> = ${MIN_PHI}°: it gives the minimum earth pressure that is applied in spite of cohesion.`);
    if (!told) {
      body += why(L('Warum diese Formel?', 'Why this formula?'), [
        L('Der Beiwert K<sub>ah</sub> sagt, welcher Teil der senkrechten Spannung σ<sub>v</sub> waagrecht auf die Wand wirkt. Er hängt nur von Winkeln ab: Reibungswinkel φ, Wandreibung δ, Wandneigung α und Geländeneigung β.',
          'The coefficient K<sub>ah</sub> tells which part of the vertical stress σ<sub>v</sub> acts horizontally on the wall. It depends only on angles: friction angle φ, wall friction δ, wall inclination α and ground slope β.'),
        L('Die Formel nach Coulomb beschreibt einen Erdkeil, der hinter der Wand abrutscht. Je fester der Boden (grösseres φ), desto kleiner K<sub>ah</sub>; steigt das Gelände an (β > 0), wird K<sub>ah</sub> grösser.',
          'The Coulomb formula describes a soil wedge sliding down behind the wall. The stronger the soil (larger φ), the smaller K<sub>ah</sub>; rising ground (β > 0) makes K<sub>ah</sub> larger.'),
        minNew ? minText : '',
        L('Gerechnet wird mit K auf drei Nachkommastellen.', 'The calculation uses K with three decimals.'),
      ]);
    } else if (minNew) {
      body += why(L(`Warum zusätzlich φ<sub>min</sub> = ${MIN_PHI}°?`, `Why φ<sub>min</sub> = ${MIN_PHI}° as well?`), [minText]);
    }
  }
  return body;
}

function passiveCoefBody(ctx, part, side, isFirst) {
  const phi = part.phi;
  const alpha = finite(part.alpha) ? part.alpha : 0;
  const beta = finite(part.beta) ? part.beta : 0;
  const Ks = kSym('passive', part.nr);
  const told = first(ctx, 'coef:passive');
  let body = told
    ? note(L(`Gleiche Formel ${asStep(told)}, mit den Winkeln dieser Schicht.`, `Same formula ${asStep(told)}, with the angles of this layer.`))
    : note(L('Vor der Wand wird der Boden zusammengeschoben und leistet Widerstand. Der Beiwert K<sub>ph</sub> rechnet die senkrechte Spannung σ<sub>v</sub> in diesen waagrechten Erdwiderstand um.', 'In front of the wall the soil is pushed together and resists. The coefficient K<sub>ph</sub> converts the vertical stress σ<sub>v</sub> into this horizontal passive resistance.'));
  if (isFirst &&side.source === 'active') {
    body += given(ctx.area === 'wall'
      ? L('Keine eigenen passiven Schichten: Unter dem Gelände vor der Mauer gilt das Profil der aktiven Seite.', 'No separate passive layers: below the ground in front of the wall the profile of the active side applies.')
      : L('Keine eigenen passiven Schichten: Unter der Sohle gilt das Profil der aktiven Seite.', 'No separate passive layers: below excavation level the profile of the active side applies.'));
  }
  if (isFirst &&ctx.area === 'wall' && finite(ctx.ep.T)) {
    body += given(L(`Einbindetiefe aus der Geometrie der Stützmauer: T = ${lt(ctx, ctx.ep.T)} m.`, `Embedment depth from the geometry of the retaining wall: T = ${lt(ctx, ctx.ep.T)} m.`));
  }
  body += given(`φ = ${htmlNum(it(phi))}°, α<sub>p</sub> = ${htmlNum(it(alpha))}°, β<sub>p</sub> = ${htmlNum(it(beta))}°, δ<sub>p</sub>/φ = −1/3${told ? '' : L(' (fester Wert der App, unabhängig von δ hinter der Wand)', ' (fixed value of the app, independent of δ behind the wall)')}`);
  const parts = coulombParts({ passive: true, phi, alpha, beta, ratio: 1 / 3 });
  if (ctx.full) {
    const P = it(phi);
    body += eq(chain('\\delta_{p}', ['-\\dfrac{\\varphi}{3}', `-\\dfrac{${dg(P)}}{3}`], -nn(P) / 3, at(ctx, -phi / 3), '^{\\circ}'));
    body += eq(`\\delta_{p}^{*} = \\left|\\delta_{p}\\right| = ${dg(at(ctx, phi / 3))}`);
  }
  body += flipGiven(ctx, alpha, 'α<sub>p</sub>', '\\alpha_{p}', told);
  body += eq(`K_{\\text{ph}} = ${kphFormula("\\alpha_{p}'", '\\beta_{p}')}`);
  if (ctx.full && parts) {
    body += eq(`${Ks} = ${coulombSubstituted(ctx, true, phi, parts.aF, beta, parts.delta)}`);
    body += res(coulombResult(Ks, parts, true, part.K));
  } else {
    body += res(`${Ks} = ${underlined(kt(part.K))}`);
  }
  if (ctx.explain && !told) {
    body += why(L('Warum ist K<sub>ph</sub> so gross?', 'Why is K<sub>ph</sub> so large?'), [
      L('Beim Erdwiderstand drückt die Wand gegen den Boden. Die Wand muss dafür einen grossen Erdkeil nach oben schieben – deshalb ist K<sub>ph</sub> viel grösser als 1.',
        'For passive resistance the wall pushes against the soil. The wall has to push a large soil wedge upwards – this is why K<sub>ph</sub> is much larger than 1.'),
      L('Die Wandreibung wirkt hier in die andere Richtung: δ<sub>p</sub> = −φ/3. In die Formel kommt ihr Betrag δ<sub>p</sub>*; α<sub>p</sub> und β<sub>p</sub> sind die Neigungen der passiven Seite.',
        'Wall friction acts in the other direction here: δ<sub>p</sub> = −φ/3. The formula uses its magnitude δ<sub>p</sub>*; α<sub>p</sub> and β<sub>p</sub> are the inclinations of the passive side.'),
    ]);
  }
  return body;
}

function atRestCoefBody(ctx, part) {
  const P = it(part.phi);
  const told = first(ctx, 'coef:atRest');
  let body = told
    ? note(L(`Gleiche Formel ${asStep(told)}, mit dem Reibungswinkel dieser Schicht.`, `Same formula ${asStep(told)}, with the friction angle of this layer.`))
    : note(L('Beim Ruhedruck bewegt sich die Wand nicht. Der Beiwert K<sub>0</sub> hängt nur vom Reibungswinkel φ ab.', 'For earth pressure at rest the wall does not move. The coefficient K<sub>0</sub> depends only on the friction angle φ.'));
  body += given(`φ = ${htmlNum(P)}°`);
  body += eq('K_{0} = 1 - \\sin\\varphi');
  body += res(chain(kSym('atRest', part.nr), [`1 - \\sin(${dg(P)})`], 1 - sind(nn(P)), kt(part.K), '', true));
  if (ctx.explain && !told) {
    body += why(L('Wann gilt der Ruhedruck?', 'When does earth pressure at rest apply?'), [
      L('Bei einer steifen Wand, die sich nicht verschiebt (z. B. eine Kellerwand), bleibt der Boden in Ruhe. Der Druck ist dann grösser als der aktive Erddruck.',
        'With a stiff wall that does not move (e.g. a basement wall) the soil stays at rest. The pressure is then larger than the active earth pressure.'),
      L('K<sub>0</sub> = 1 − sin φ gilt für eine senkrechte Wand und waagrechtes Gelände. Kohäsion wird beim Ruhedruck nicht angesetzt.',
        'K<sub>0</sub> = 1 − sin φ applies to a vertical wall and level ground. Cohesion is not applied for earth pressure at rest.'),
    ]);
  }
  return body;
}

function coefStep(ctx, kind, part, side, isFirst) {
  const nr = part.nr;
  let html;
  // Rumpf vor der Nummer bauen: first() merkt sich „kommender Schritt“ (ctx.n + 1)
  if (kind === 'active') {
    const body = activeCoefBody(ctx, part, side);
    html = step(++ctx.n, L(`Erddruckbeiwert K<sub>ah</sub>, Schicht ${nr}`, `Earth pressure coefficient K<sub>ah</sub>, layer ${nr}`), L('nach Coulomb', 'Coulomb'), body);
  } else if (kind === 'passive') {
    const body = passiveCoefBody(ctx, part, side, isFirst);
    const own = side.source !== 'active';
    html = step(++ctx.n, L(`Erdwiderstandsbeiwert K<sub>ph</sub>, ${own ? 'passive ' : ''}Schicht ${nr}`, `Passive earth pressure coefficient K<sub>ph</sub>, ${own ? 'passive ' : ''}layer ${nr}`), L('nach Coulomb', 'Coulomb'), body);
  } else {
    const body = atRestCoefBody(ctx, part);
    html = step(++ctx.n, L(`Ruhedruckbeiwert K<sub>0</sub>, Schicht ${nr}`, `Coefficient of earth pressure at rest K<sub>0</sub>, layer ${nr}`), L('nach Jaky', 'Jaky'), body);
  }
  return withSketch(html, ctx.sketch, 'coef', { kind, part, model: ctx.model });
}

// ---------------------------------------------------------------- Teilschicht: Druck, Kraft, Lage

// Kraft einer Trapezfläche (Ordinaten oben/unten als gezeigte Texte): Rechteck + Dreieck (ganzer Weg) bzw. eine
// Zeile (Übersicht). rect, tri, E: genaue Werte. sym: Name der Kraft; final: Ergebnis der Teilschicht.
function trapezForce(ctx, { tag, sym, top, bottom, topSym, bottomSym, h, rect, tri, E, final }) {
  const W = words();
  const UF = U.f();
  let html = '';
  if (nn(top) === 0 && nn(bottom) > 0) {
    // reines Dreieck (Ordinate oben = 0): direkt ½ · e_unten · h, ohne Rechteck mit 0
    const line = chain(sym, [`\\dfrac{1}{2} \\cdot ${bottomSym} \\cdot h`, `\\dfrac{1}{2} \\cdot ${bottom} \\cdot ${h}`], 0.5 * nn(bottom) * nn(h), (final ? vt : st)(ctx, E), UF, final);
    return sk('E D', final ? res(line) : eq(line));
  }
  if (ctx.full) {
    const [R, D] = sameSteps(ctx.d, st(ctx, rect), st(ctx, tri));
    html += sk('R', eq(chain(ESym(tag, W.rect), [`${topSym} \\cdot h`, `${op(top)} \\cdot ${h}`], nn(top) * nn(h), R, UF)));
    html += sk('D', eq(chain(ESym(tag, W.tri), [`\\dfrac{${bottomSym} - ${topSym}}{2} \\cdot h`, `\\dfrac{${bottom} - ${op(top)}}{2} \\cdot ${h}`], ((nn(bottom) - nn(top)) / 2) * nn(h), D, UF)));
    const line = chain(sym, [`${ESym(tag, W.rect)} + ${ESym(tag, W.tri)}`, `${R} + ${op(D)}`], nn(R) + nn(D), (final ? vt : st)(ctx, E), UF, final);
    html += sk('E', final ? res(line) : eq(line));
  } else {
    const line = chain(sym, [`\\dfrac{${topSym} + ${bottomSym}}{2} \\cdot h`, `\\dfrac{${top} + ${op(bottom)}}{2} \\cdot ${h}`], ((nn(top) + nn(bottom)) / 2) * nn(h), (final ? vt : st)(ctx, E), UF, final);
    html += sk('E', final ? res(line) : eq(line));
  }
  return html;
}

// Tiefe der Kraft einer Trapezfläche: z = z_oben + h/3 · (e_o + 2·e_u) / (e_o + e_u)
function trapezDepth(ctx, { tag, depthTop, top, bottom, topSym, bottomSym, h, z }) {
  const W = words();
  const denom = nn(top) + nn(bottom);
  if (!(Math.abs(denom) > 0)) return sk('z', res(`${zSym(tag)} = ${underlined(`${vt(ctx, z)}${U.m()}`)}`));
  if (nn(top) === 0) {
    // Dreieck: Schwerpunkt im unteren Drittelspunkt
    return sk('z', res(chain(zSym(tag), [`z_{\\text{${W.top}}} + \\dfrac{2}{3} \\cdot h`, `${depthTop} + \\dfrac{2}{3} \\cdot ${h}`], nn(depthTop) + (2 / 3) * nn(h), vt(ctx, z), U.m(), true)));
  }
  const calc = nn(depthTop) + (nn(h) / 3) * ((nn(top) + 2 * nn(bottom)) / denom);
  return sk('z', res(chain(zSym(tag), [
    `z_{\\text{${W.top}}} + \\dfrac{h}{3} \\cdot \\dfrac{${topSym} + 2 \\cdot ${bottomSym}}{${topSym} + ${bottomSym}}`,
    `${depthTop} + \\dfrac{${h}}{3} \\cdot \\dfrac{${top} + 2 \\cdot ${op(bottom)}}{${top} + ${op(bottom)}}`,
  ], calc, vt(ctx, z), U.m(), true)));
}

function partTitle(kind, part, side = null) {
  const lab = partLabel(part);
  const own = side && side.source !== 'active' ? 'passive ' : '';
  if (kind === 'passive') return L(`Erdwiderstand, ${own}Schicht ${lab}`, `Passive resistance, ${own}layer ${lab}`);
  if (kind === 'atRest') return L(`Ruhedruck, Schicht ${lab}`, `Earth pressure at rest, layer ${lab}`);
  return L(`Erddruck, Schicht ${lab}`, `Active earth pressure, layer ${lab}`);
}

function partHint(ctx, part) {
  const [zTop, zBottom] = samePlaces(lt(ctx, part.top), lt(ctx, part.bottom));
  const bits = [`z = ${htmlNum(zTop)} – ${htmlNum(zBottom)} m`];
  if (part.aboveGws) bits.push(L('über GWS', 'above GWL'));
  else if (part.wet) bits.push(L('unter GWS', 'below GWL'));
  if (part.governs === 'min') bits.push(L('Mindesterddruck', 'minimum earth pressure'));
  if (part.continued) bits.push(L('unterste Schicht fortgesetzt', 'lowest layer continued'));
  return bits.join(' · ');
}

// Hinweissätze zu Vereinfachungen, die wie im Skript gerechnet werden (Prüfrunde 26-12, Entscheide zu Frage 6 und 7:
// Rechnung lassen, im Lösungsweg einen Satz zeigen). given(): auch in der Prüfungsansicht sichtbar.
// Kohäsion: aktiv, c > 0, nur beim ersten Abzug von 2·c·√K_ah (die Schritte danach rechnen gleich) und nur, wo der Beiwert
// nach DIN 4085 kleiner ist als 2·√K_ah. Bei α > 0 ist er meist grösser, der Erddruck der App liegt dann auf der sicheren
// Seite (Rechenprüfung 26-12, mit Gleitkeil bestätigt): kein Satz. 'angle' bei α < 0 oder β < 0 (Erddruck bis über 20 %
// grösser, auch ohne Wandreibung), sonst 'friction' (einige Prozent); bei δ = 0 und steilem Gelände kein Satz (nach dem
// Gleitkeil sichere Seite). Vor der Wand 'passive', wo der Beiwert merklich kleiner ist als 2·√K_ph (unsichere Seite, vor allem
// α_p < 0 und β_p < 0; Gleitkeil φ = 30°, α_p = −20°: Erdwiderstand 9 bis 16 % zu gross)
// Kohäsionsbeiwert nach DIN 4085 (waagrecht, α′ = −α), nur für die Frage, ob der Hinweissatz nötig ist
function cohesionCoefDin({ alpha, beta, phi, delta }) {
  const [a, b, p, d] = [-(Number(alpha) || 0), Number(beta) || 0, phi, Number(delta) || 0].map((v) => (v * Math.PI) / 180);
  return (2 * Math.cos(a - b) * Math.cos(p) * Math.cos(a + d)) / ((1 + Math.sin(p + a + d - b)) * Math.cos(a));
}
function cohesionCaveat(ctx, kind, part) {
  if (kind === 'passive' && Number(part.c) > 0) return (cohesionCoefPassive(part) < 0.97 * 2 * Math.sqrt(part.K) || passiveTiltCohesion(part)) && !first(ctx, 'caveat:cohesion-passive') ? 'passive' : '';
  if (kind !== 'active' || !(Number(part.c) > 0)) return '';
  if (!(cohesionCoefDin(part) < 0.99 * 2 * Math.sqrt(part.K))) return '';
  const which = Number(part.alpha) < -EPS || Number(part.beta) < -EPS ? 'angle' : Math.abs(Number(part.delta) || 0) > EPS ? 'friction' : '';
  return which && !first(ctx, `caveat:cohesion-${which}`) ? which : '';
}
// Auflast bei geneigter Wand und geneigtem Gelände: aktiv, q > 0, α und β im Beiwert der obersten Teilschicht (dort
// beginnt σ_v mit der Auflast) mit gleichem Vorzeichen; bei verschiedenen Vorzeichen liegt q·K_ah auf der sicheren Seite
function surchargeCaveat(ctx, kind, part, prev) {
  return kind === 'active' && !prev && finite(ctx.ep.q) && ctx.ep.q > EPS
    && (Number(part.alpha) > EPS ? Number(part.beta) > EPS : Number(part.alpha) < -EPS && Number(part.beta) < -EPS);
}

function partStep(ctx, kind, part, prev, side) {
  const W = words();
  const ep = ctx.ep;
  const tag = tagOf(kind, part);
  const nr = part.nr;
  const K = kt(part.K);
  const Ks = kSym(kind, nr);
  const h = lt(ctx, part.h);
  const depthTop = lt(ctx, part.top);
  const gammaSym = part.wet ? "\\gamma'" : '\\gamma';
  const gEff = it(part.gammaEff);
  const c = kind === 'atRest' ? 0 : Number(part.c) || 0;
  const UP = U.p();
  const UF = U.f();

  let body = '';
  const told = first(ctx, `part:${kind}`);
  if (told) {
    body += note(L(`Gleicher Weg ${asStep(told)}: σ<sub>v</sub> oben und unten, Druck e, Kraft und ihre Tiefe.`, `Same procedure ${asStep(told)}: σ<sub>v</sub> at the top and bottom, pressure e, force and its depth.`));
  } else if (kind === 'passive') {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in der Schicht, daraus mit K<sub>ph</sub> der Erdwiderstand e, seine Kraft und ihre Tiefe z ab OK Gelände.', 'Vertical stress σ<sub>v</sub> at the top and bottom of the layer, then the passive pressure e with K<sub>ph</sub>, its force and the depth z of the force below ground level.'));
    if (!prev) {
      // Stützmauer: „Sohle“ heisst dort die Fundamentsohle (z = D); die passive Seite beginnt am Gelände vor der Mauer
      body += note(ctx.area === 'wall'
        ? L('Die passive Seite beginnt am Gelände vor der Mauer (z = H); oben wirkt nur eine Auflast auf diesem Gelände.', 'The passive side starts at the ground surface in front of the wall (z = H); at the top only a surcharge on that ground acts.')
        : L('Die passive Seite beginnt an der Sohle (z = H); oben wirkt nur die Auflast an der Sohle.', 'The passive side starts at excavation level (z = H); at the top only the surcharge at that level acts.'));
    }
  } else if (kind === 'atRest') {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in der Schicht, daraus mit K<sub>0</sub> der Ruhedruck e, seine Kraft und ihre Tiefe z ab OK Gelände.', 'Vertical stress σ<sub>v</sub> at the top and bottom of the layer, then the pressure at rest e with K<sub>0</sub>, its force and the depth z of the force below ground level.'));
  } else if (part.governs === 'min' && side.parts.some((p) => p.nr === part.nr && p.cutBelow === 'min')) {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in diesem Teil, daraus mit K<sub>ah,min</sub> der Mindesterddruck e, seine Kraft und ihre Tiefe z ab OK Gelände.', 'Vertical stress σ<sub>v</sub> at the top and bottom of this part, then the minimum earth pressure e with K<sub>ah,min</sub>, its force and the depth z of the force below ground level.'));
  } else {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in der Schicht, daraus mit K<sub>ah</sub> der Erddruck e, seine Kraft und ihre Tiefe z ab OK Gelände.', 'Vertical stress σ<sub>v</sub> at the top and bottom of the layer, then the earth pressure e with K<sub>ah</sub>, its force and the depth z of the force below ground level.'));
  }
  // Teilschicht: Der Grundwasserspiegel teilt die Schicht; ihre Dicke steht sonst in keiner Eingabe
  const own = side.parts.filter((p) => p.nr === part.nr);
  const names = (list) => list.map((p) => partLabel(p)).join(L(' und ', ' and '));
  const gwsAt = own.findIndex((p) => p.cutBelow === 'gws');
  if (gwsAt >= 0 && own[0] === part) {
    const zW = htmlNum(lt(ctx, own[gwsAt].bottom));
    const above = own.slice(0, gwsAt + 1);
    const below = own.length > gwsAt + 1 ? own.slice(gwsAt + 1) : [{ nr: part.nr, piece: own[gwsAt].piece + 1 }];
    const and = below.length > 1 ? L('sowie', 'as well as') : L('und', 'and');
    // drei Teile: Einer der Schnitte kommt nicht vom Wasser, sondern vom Wechsel des massgebenden Drucks
    const turn = own.findIndex((p) => p.cutBelow === 'min');
    const both = turn >= 0 && own[turn + 1] ? names([own[turn], own[turn + 1]]) : '';
    body += given(L(`Der Grundwasserspiegel (z<sub>GWS</sub> = ${zW} m) teilt Schicht ${part.nr} in ${names(above)} darüber ${and} ${names(below)} darunter.${both ? ` Zwischen ${both} wechselt der massgebende Druck vom Mindesterddruck zum Erddruck mit Kohäsion (Teilung gerechnet bei Schicht ${partLabel(own[turn])}).` : ''}`,
      `The groundwater level (z<sub>GWL</sub> = ${zW} m) splits layer ${part.nr} into ${names(above)} above ${and} ${names(below)} below.${both ? ` Between ${both} the governing pressure changes from the minimum earth pressure to the earth pressure with cohesion (division calculated at layer ${partLabel(own[turn])}).` : ''}`));
  }
  // Mindesterddruck: In jeder Tiefe zählt der grössere Druck. minCut: Dieser Teil endet, wo beide gleich gross sind;
  // compare: Die Schicht ist nicht so geteilt, der Vergleich oben und unten zeigt, welcher Druck gilt; showNet: Erddruck
  // mit Kohäsion rechnen (nicht, wo die Teilung schon zeigt, dass der Mindesterddruck zählt)
  const hasMin = kind === 'active' && c > 0 && Boolean(part.min);
  const isMin = hasMin && part.governs === 'min';
  const minCut = isMin && part.cutBelow === 'min';
  const compare = hasMin && ctx.full && !own.some((p) => p.cutBelow === 'min');
  const showNet = !isMin || compare;
  // h als Differenz, wo es nicht die eingegebene Schichtdicke ist (GWS teilt, Schicht reicht tiefer als die Wand oder wird fortgesetzt)
  const entered = (ctx.model.layers || []).find((l) => l && l.id === part.layerId);
  const changed = !entered || Math.abs(Number(entered.h) - part.h) > EPS;
  const zTopText = htmlNum(lt(ctx, part.top));
  const rel = (calc, shown) => (relation(calc, shown) === '=' ? '=' : '≈');
  const hText = part.piece || changed ? `${htmlNum(lt(ctx, part.bottom))} − ${part.top < -EPS ? `(${zTopText})` : zTopText} ${rel(nn(lt(ctx, part.bottom)) - nn(lt(ctx, part.top)), lt(ctx, part.h))} ${h}` : h;
  // Woher die Unterkante kommt: Ende der Rechnung an der Sohle oder am Wandfuss (Stützmauer: steht in „Abmessungen“)
  if (changed && ctx.area !== 'wall' && finite(side.bottom) && Math.abs(part.bottom - side.bottom) <= EPS) {
    const zEnd = htmlNum(lt(ctx, side.bottom));
    const sum = `z = H + T = ${htmlNum(lt(ctx, ep.H))} + ${htmlNum(lt(ctx, ep.T))} ${rel(nn(lt(ctx, ep.H)) + nn(lt(ctx, ep.T)), lt(ctx, side.bottom))} ${zEnd} m.`;
    body += given(finite(ep.T) && ep.T > EPS && kind !== 'atRest'
      ? L(`Gerechnet wird bis zum Wandfuss: ${sum}`, `The calculation ends at the wall toe: ${sum}`)
      : L(`Gerechnet wird bis zur Sohle: z = H = ${zEnd} m.`, `The calculation ends at excavation level: z = H = ${zEnd} m.`));
  }
  if (part.wet && !first(ctx, 'buoyancy')) {
    // liegt der GWS auf einer Schichtgrenze (oder über der Wand), teilt er keine Schicht: seine Tiefe hier nennen
    const zG = gwsAt < 0 && ep.water && finite(ep.water.gws) ? htmlNum(lt(ctx, ep.water.gws)) : '';
    body += note(L(`Unter dem Grundwasserspiegel${zG ? ` (z<sub>GWS</sub> = ${zG} m)` : ''} zählt die Wichte des Bodens unter Auftrieb, γ′ (γ weniger die Wichte des Wassers γ<sub>w</sub>); σ<sub>v</sub> ist dort die wirksame Spannung.`, `Below the groundwater level${zG ? ` (z<sub>GWL</sub> = ${zG} m)` : ''} the buoyant unit weight γ′ of the soil counts (γ minus the unit weight of water γ<sub>w</sub>); there σ<sub>v</sub> is the effective stress.`));
  }
  const gText = `γ = ${htmlNum(it(part.gamma))} kN/m³${part.wet ? ', γ<sub>w</sub> = 10 kN/m³' : ''}${c > 0 ? `, c = ${htmlNum(it(c))} kN/m²` : ''}`;
  body += given(minCut ? gText : `h = ${hText} m, ${gText}`);
  if (part.wet) {
    body += eq(chain("\\gamma'", ['\\gamma - \\gamma_{w}', `${it(part.gamma)} - 10`], nn(it(part.gamma)) - 10, gEff, U.g()));
  }

  // Spannungen und Ordinaten
  const svTopSym = `\\sigma_{\\text{v,${W.top}}}`;
  const svBottomSym = `\\sigma_{\\text{v,${W.bottom}}}`;
  const [svTop, svBottom] = sameSteps(ctx.d, st(ctx, part.sv), st(ctx, part.sv + part.gammaEff * part.h));
  // σ_v steht auch in der Übersicht (Entscheid 06.12.2026): sonst begänne sie mit e = K · σ_v ohne Herkunft von σ_v
  const start = kind === 'passive' ? ep.pSole : ep.q;
  let topLine;
  if (!prev && finite(start) && Math.abs(part.sv - start) < 1e-6) {
    topLine = eq(`${svTopSym} = ${kind === 'passive' ? `p_{\\text{${W.sole}}}` : 'q'} = ${svTop}${UP}`);
  } else if (prev) {
    // \allowbreak: bei wenig Platz bricht der Zusatz um, nicht schon das „=“ (Fable-Prüfung O5)
    topLine = eq(`${svTopSym} = ${svTop}${UP}\\allowbreak \\text{(${L(`wie unten in Schicht ${partLabel(prev)}${kind === 'passive' ? ' vor der Wand' : ''}`, `as at the bottom of layer ${partLabel(prev)}${kind === 'passive' ? ' in front of the wall' : ''}`)})}`);
  } else {
    topLine = eq(`${svTopSym} = ${svTop}${UP}`);
  }
  // Kohäsion: e_c = 2·c·√K
  const ec = st(ctx, part.sigmaC);
  const cT = it(c);
  const ecLine = () => sk('ec', eq(chain('e_{\\text{c}}', [`2 \\cdot c \\cdot \\sqrt{${Ks}}`, `2 \\cdot ${cT} \\cdot \\sqrt{${K}}`], 2 * nn(cT) * Math.sqrt(nn(K)), ec, UP)));
  const Kms = kMinSym(nr);
  const Km = hasMin ? kt(part.Kmin) : '';
  if (minCut) {
    // Kreuzung der beiden Drucklinien: K_ah·σ_v − e_c = K_ah,min·σ_v
    const svE = `\\sigma_{\\text{v,${W.equal}}}`;
    const zE = `z_{\\text{${W.equal}}}`;
    const lower = own.slice(own.indexOf(part) + 1);
    body += sub(L('Teilung der Schicht', 'Division of the layer'));
    body += given(L('In jeder Tiefe zählt der grössere Druck: der Erddruck mit Kohäsion K<sub>ah</sub>·σ<sub>v</sub> − e<sub>c</sub> oder der Mindesterddruck K<sub>ah,min</sub>·σ<sub>v</sub>. Bei σ<sub>v,gleich</sub> sind beide gleich gross:',
      'At every depth the larger pressure counts: the earth pressure with cohesion K<sub>ah</sub>·σ<sub>v</sub> − e<sub>c</sub> or the minimum earth pressure K<sub>ah,min</sub>·σ<sub>v</sub>. At σ<sub>v,equal</sub> both are the same:'));
    body += ecLine();
    body += eq(chain(svE, [`\\dfrac{e_{\\text{c}}}{${Ks} - ${Kms}}`, `\\dfrac{${ec}}{${K} - ${Km}}`], nn(ec) / (nn(K) - nn(Km)), svBottom, UP));
    body += sk('sv', topLine);
    body += eq(chain(zE, [`z_{\\text{${W.top}}} + \\dfrac{${svE} - ${svTopSym}}{${gammaSym}}`, `${op(depthTop)} + \\dfrac{${svBottom} - ${op(svTop)}}{${gEff}}`], nn(depthTop) + (nn(svBottom) - nn(svTop)) / nn(gEff), lt(ctx, part.bottom), U.m()));
    body += given(L(`Diese Tiefe liegt in der Schicht, darum ist sie hier geteilt. Darüber zählt der Mindesterddruck (Schicht ${names(own.slice(0, own.indexOf(part) + 1))}), darunter der Erddruck mit Kohäsion (Schicht ${names(lower)}).`,
      `This depth lies within the layer, so it is divided here. Above it the minimum earth pressure counts (${own.indexOf(part) > 0 ? 'layers' : 'layer'} ${names(own.slice(0, own.indexOf(part) + 1))}), below it the earth pressure with cohesion (${lower.length > 1 ? 'layers' : 'layer'} ${names(lower)}).`));
    body += given(`h = ${hText} m`);
  }
  if (ctx.full) body += sub(L('Spannung und Druck', 'Stress and pressure'));
  body += sk('sv', (minCut ? '' : topLine) + eq(chain(svBottomSym, [`${svTopSym} + ${gammaSym} \\cdot h`, `${op(svTop)} + ${gEff} \\cdot ${h}`], nn(svTop) + nn(gEff) * nn(h), svBottom, UP)));
  const [eT, eB] = sameSteps(ctx.d, st(ctx, part.eTop), st(ctx, part.eBottom));
  const eTopSym = eSym(tag, W.top);
  const eBottomSym = eSym(tag, W.bottom);
  if (showNet) body += sk('e', eq(chain(eTopSym, [`${Ks} \\cdot ${svTopSym}`, `${K} \\cdot ${op(svTop)}`], nn(K) * nn(svTop), eT, UP))
    + eq(chain(eBottomSym, [`${Ks} \\cdot ${svBottomSym}`, `${K} \\cdot ${op(svBottom)}`], nn(K) * nn(svBottom), eB, UP)));
  if (surchargeCaveat(ctx, kind, part, prev)) {
    body += given(L('Bei geneigter Wand und geneigtem Gelände ist der Beiwert für die Auflast genau genommen grösser als K<sub>ah</sub>; die App rechnet wie im Skript mit K<sub>ah</sub>. Der Anteil der Auflast ist dadurch etwas zu klein, bei starken Neigungen auch deutlich.',
      'With an inclined wall and inclined ground, the coefficient for the surcharge is strictly speaking larger than K<sub>ah</sub>; the app uses K<sub>ah</sub> as in the course notes. The share of the surcharge is therefore slightly too small, with strong inclinations clearly so.'));
  }

  // „Warum“: jeder Absatz mit Schlüssel; ganz steht er nur beim ersten Vorkommen (siehe unten)
  const whyParts = [];
  const hPress = `h_{\\text{${W.p}}}`;
  // Druck der Kohäsion und des Mindesterddrucks: Trapez aus den massgebenden Ordinaten
  const minWhy = () => {
    whyParts.push(['part:min', L(`Kohäsion kann sich mit der Zeit ändern (Austrocknen, Aufweichen). Darum wird mindestens der Erddruck eines Bodens mit φ<sub>min</sub> = ${MIN_PHI}° ohne Kohäsion angesetzt. Massgebend ist in jeder Tiefe der grössere Druck.`,
      `Cohesion can change over time (drying out, softening). Therefore at least the earth pressure of a soil with φ<sub>min</sub> = ${MIN_PHI}° without cohesion is applied. At every depth the larger pressure governs.`)]);
    if (minCut) whyParts.push(['part:minCut', L('Beide Drücke wachsen geradlinig mit der Tiefe. Der Erddruck mit Kohäsion ist um e<sub>c</sub> kleiner als K<sub>ah</sub>·σ<sub>v</sub>, wächst aber schneller als der Mindesterddruck (K<sub>ah</sub> &gt; K<sub>ah,min</sub>): Darum gibt es höchstens eine Tiefe, in der sie gleich gross sind. Dort wird die Schicht geteilt.',
      'Both pressures grow in a straight line with depth. The earth pressure with cohesion is smaller than K<sub>ah</sub>·σ<sub>v</sub> by e<sub>c</sub> but grows faster than the minimum earth pressure (K<sub>ah</sub> &gt; K<sub>ah,min</sub>): so there is at most one depth where they are equal. There the layer is divided.')]);
  };
  const minForce = () => {
    const mtag = `${tag},min`;
    const [mT, mB] = sameSteps(ctx.d, st(ctx, part.min.top), st(ctx, part.min.bottom));
    const mTopSym = eSym(mtag, W.top);
    const mBottomSym = eSym(mtag, W.bottom);
    const lines = sk('min', eq(chain(mTopSym, [`${Kms} \\cdot ${svTopSym}`, `${Km} \\cdot ${op(svTop)}`], nn(Km) * nn(svTop), mT, UP))
      + eq(chain(mBottomSym, [`${Kms} \\cdot ${svBottomSym}`, `${Km} \\cdot ${op(svBottom)}`], nn(Km) * nn(svBottom), mB, UP)));
    const force = () => (ctx.full ? sub(L('Kraft', 'Force')) : '')
      + trapezForce(ctx, { tag, sym: ESym(tag), top: mT, bottom: mB, topSym: mTopSym, bottomSym: mBottomSym, h, rect: part.min.top * part.h, tri: 0.5 * (part.min.bottom - part.min.top) * part.h, E: part.E, final: true })
      + trapezDepth(ctx, { tag, depthTop, top: mT, bottom: mB, topSym: mTopSym, bottomSym: mBottomSym, h, z: part.z });
    return { lines, force, mTopSym, mBottomSym, mB };
  };
  if (isMin && !showNet) {
    // Mindesterddruck in der ganzen Teilschicht: bei geteilter Schicht zeigt es die Teilung, sonst sagt es ein Satz (Übersicht)
    const cutPart = own.find((p) => p.cutBelow === 'min');
    if (cutPart && !minCut) {
      body += given(L(`Hier zählt der Mindesterddruck: Der Erddruck mit Kohäsion wird erst weiter unten grösser (Teilung bei Schicht ${partLabel(cutPart)}).`,
        `Here the minimum earth pressure counts: the earth pressure with cohesion only becomes larger further down (division at layer ${partLabel(cutPart)}).`));
    } else if (!cutPart) {
      body += given(L('Der Mindesterddruck ist in dieser Schicht überall mindestens so gross wie der Erddruck mit Kohäsion und damit massgebend.', 'In this layer the minimum earth pressure is everywhere at least as large as the earth pressure with cohesion and therefore governs.'));
    }
    const min = minForce();
    body += min.lines;
    if (cutPart && !minCut && ctx.full) {
      // der Beleg mit Zahlen: unten in diesem Teil ist der Erddruck mit Kohäsion noch kleiner (er holt nach unten auf)
      const net = nn(K) * nn(svBottom) - nn(ec);
      const value = part.K * (part.sv + part.gammaEff * part.h) - part.sigmaC;
      // mit den Stellen der Zeile darüber; mehr nur, wenn beide sonst gleich aussähen
      let digits = (min.mB.split('.')[1] || '').length;
      while (digits < 4 && !(nn(fixed(value, digits)) < nn(fixed(part.min.bottom, digits)))) digits++;
      const [a, b] = [fixed(value, digits), fixed(part.min.bottom, digits)];
      body += ecLine() + eq(`${Ks} \\cdot ${svBottomSym} - e_{\\text{c}} = ${K} \\cdot ${op(svBottom)} - ${ec} ${relation(net, a)} ${a} ${nn(a) < nn(b) ? '<' : '\\le'} ${min.mBottomSym} = ${b}${UP}`);
      body += given(L('Auch unten in diesem Teil ist der Erddruck mit Kohäsion also noch kleiner, weiter oben erst recht.', 'So even at the bottom of this part the earth pressure with cohesion is still smaller, and further up all the more.'));
    }
    body += min.force();
    minWhy();
  } else if (kind !== 'atRest' && c > 0 && part.net) {
    // Kohäsion: e_c = 2·c·√K, aktiv abgezogen, passiv addiert
    if (ctx.full) body += sub(L('Kohäsion', 'Cohesion'));
    body += ecLine();
    const sign = kind === 'passive' ? '+' : '-';
    const apply = (a, b) => (kind === 'passive' ? a + b : a - b);
    const [nT, nB] = sameSteps(ctx.d, st(ctx, part.net.top), st(ctx, part.net.bottom));
    const nTopSym = eNetSym(W, tag, W.top);
    const nBottomSym = eNetSym(W, tag, W.bottom);
    body += sk('net', eq(chain(nTopSym, [`${eTopSym} ${sign} e_{\\text{c}}`, `${eT} ${sign} ${ec}`], apply(nn(eT), nn(ec)), nT, UP))
      + eq(chain(nBottomSym, [`${eBottomSym} ${sign} e_{\\text{c}}`, `${eB} ${sign} ${ec}`], apply(nn(eB), nn(ec)), nB, UP)));
    const caveat = cohesionCaveat(ctx, kind, part);
    if (caveat === 'passive') {
      body += given(L('Bei diesen Winkeln ist der Kohäsionsanteil vor der Wand genau genommen kleiner; die App rechnet mit 2·c·√K<sub>ph</sub>. Der Erdwiderstand bindiger Schichten kann dadurch einige Prozent zu gross sein, bei starker Neigung 10 % und mehr.',
        'With these angles, the cohesion term in front of the wall is strictly speaking smaller; the app uses 2·c·√K<sub>ph</sub>. The passive resistance of cohesive layers may therefore be a few percent too large, with strong inclination 10% or more.'));
    } else if (caveat === 'angle') {
      body += given(L('Bei α &lt; 0 oder β &lt; 0 ist der Kohäsionsanteil nach DIN 4085 kleiner; die App rechnet wie im Skript mit 2·c·√K<sub>ah</sub>. Der Erddruck bindiger Schichten kann dadurch einige Prozent zu klein sein, bei starker Neigung oder grosser Kohäsion 20 % und mehr.',
        'With α &lt; 0 or β &lt; 0, the cohesion term according to DIN 4085 is smaller; the app uses 2·c·√K<sub>ah</sub> as in the course notes. The earth pressure of cohesive layers may therefore be a few percent too small, with strong inclination or high cohesion 20% or more.'));
    } else if (caveat) {
      body += given(L('Mit Wandreibung ist der Kohäsionsanteil nach DIN 4085 etwas kleiner; die App rechnet wie im Skript mit 2·c·√K<sub>ah</sub>. Der Erddruck bindiger Schichten kann dadurch einige Prozent zu klein sein, bei grosser Kohäsion auch mehr.',
        'With wall friction, the cohesion term according to DIN 4085 is somewhat smaller; the app uses 2·c·√K<sub>ah</sub> as in the course notes. The earth pressure of cohesive layers may therefore be a few percent too small, with high cohesion even more.'));
    }
    // Mindesterddruck: Vergleich der Drücke oben und unten (Schicht ohne Kreuzung)
    if (compare) {
      const min = minForce();
      body += sub(L(`Mindesterddruck (φ<sub>min</sub> = ${MIN_PHI}°)`, `Minimum earth pressure (φ<sub>min</sub> = ${MIN_PHI}°)`)) + min.lines;
      body += sub(L('Vergleich', 'Comparison'));
      const line = (mSym, m, nSym, n) => {
        const same = Math.abs(m - n) < 1e-6;
        const [a, b] = same ? [st(ctx, m), st(ctx, m)] : compareTexts(m, n, m > n, ctx.d);
        return eq(`${mSym} = ${a} ${same ? '=' : m > n ? '>' : '\\le'} ${nSym} = ${b}${UP}`);
      };
      body += line(min.mTopSym, part.min.top, nTopSym, part.net.top) + line(min.mBottomSym, part.min.bottom, nBottomSym, part.net.bottom);
      body += given(isMin
        ? L('Der Mindesterddruck ist oben und unten nicht kleiner als der Erddruck mit Kohäsion. Beide verlaufen geradlinig: Er ist in der ganzen Schicht massgebend.', 'The minimum earth pressure is not smaller than the earth pressure with cohesion at the top and at the bottom. Both run in a straight line: it governs over the whole layer.')
        : L('Der Erddruck mit Kohäsion ist oben und unten nicht kleiner als der Mindesterddruck. Beide verlaufen geradlinig: Er ist in der ganzen Schicht massgebend.', 'The earth pressure with cohesion is not smaller than the minimum earth pressure at the top and at the bottom. Both run in a straight line: it governs over the whole layer.'));
      // Kreuzung keinen halben Millimeter neben der Schichtgrenze: dort teilt die App nicht, eine Zeile oben ginge sonst nicht auf
      const against = (m, n) => (isMin ? n - m : m - n) > 1e-6;
      if (against(part.min.top, part.net.top) || against(part.min.bottom, part.net.bottom)) {
        body += given(L('Gleich gross sind beide weniger als 1 mm neben der Schichtgrenze; dafür teilt die App die Schicht nicht.', 'Both are equal less than 1 mm beside the layer boundary; the app does not divide the layer for that.'));
      }
      minWhy();
      if (isMin) body += min.force();
    }
    const netSym = ESym(tag);
    const net = part.net;
    let netZ = '';
    if (isMin) {
      // Kraft und Tiefe stehen schon da
    } else if (kind === 'active' && net.top < 0 && finite(net.t0)) {
      // Druckbeginn t0 (nur 0 < t0 < h): darüber hält die Kohäsion den Boden, darunter ein Dreieck über h_Druck
      if (ctx.full) body += sub(L('Druckbeginn', 'Start of pressure'));
      const t0 = st(ctx, net.t0);
      const hp = st(ctx, part.h - net.t0);
      body += sk('t0', eq(chain('t_{0}', [`\\dfrac{e_{\\text{c}} - ${eTopSym}}{${gammaSym} \\cdot ${Ks}}`, `\\dfrac{${ec} - ${op(eT)}}{${gEff} \\cdot ${K}}`], (nn(ec) - nn(eT)) / (nn(gEff) * nn(K)), t0, U.m()))
        + eq(chain(hPress, ['h - t_{0}', `${h} - ${t0}`], nn(h) - nn(t0), hp, U.m())));
      const line = chain(netSym, [`\\dfrac{1}{2} \\cdot ${nBottomSym} \\cdot ${hPress}`, `\\dfrac{1}{2} \\cdot ${op(nB)} \\cdot ${hp}`], 0.5 * nn(nB) * nn(hp), vt(ctx, net.E), UF, true);
      body += sk('E', res(line));
      // Vergleich mit der geschlossenen Formel ½·K·γ·h² − 2·c·h·√K (zieht die Zugzone mit ab): nur in „Erklärt“,
      // im „Warum“-Kasten (Entscheid 06.12.2026 – in der Prüfung schreibt man sie nicht hin)
      let starWhy = null;
      if (ctx.explain) {
        const star = `${ESym(tag)}^{*}`;
        const starValue = ((net.top + net.bottom) / 2) * part.h;
        const starSteps = [`\\dfrac{${nTopSym} + ${nBottomSym}}{2} \\cdot h`, `\\dfrac{${nT} + ${op(nB)}}{2} \\cdot ${h}`];
        if (Math.abs(part.eTop) <= EPS) starSteps.unshift(`\\dfrac{1}{2} \\cdot ${Ks} \\cdot ${gammaSym} \\cdot h^{2} - 2 \\cdot c \\cdot h \\cdot \\sqrt{${Ks}}`);
        const formula = tex(chain(star, starSteps, ((nn(nT) + nn(nB)) / 2) * nn(h), st(ctx, starValue), UF));
        starWhy = [`part:star:${tag}`, L(`Zum Vergleich: Die geschlossene Formel ½·K·γ·h² − 2·c·h·√K (mit Auflast: die ganze Netto-Fläche) zieht auch die Zugzone über t<sub>0</sub> ab: <span class="gb-why-eq">${formula}</span> Boden kann aber nicht an der Wand ziehen: Die App setzt nur die Druckfläche unter t<sub>0</sub> an (grösser, auf der sicheren Seite).`,
          `For comparison: the closed formula ½·K·γ·h² − 2·c·h·√K (with surcharge: the whole net area) also subtracts the tension zone above t<sub>0</sub>: <span class="gb-why-eq">${formula}</span> But soil cannot pull on the wall: the app only applies the pressure area below t<sub>0</sub> (larger, on the safe side).`)];
      }
      netZ =sk('z', res(chain(zSym(tag), [`z_{\\text{${W.top}}} + t_{0} + \\dfrac{2}{3} \\cdot ${hPress}`, `${depthTop} + ${t0} + \\dfrac{2}{3} \\cdot ${hp}`], nn(depthTop) + nn(t0) + (2 / 3) * nn(hp), vt(ctx, part.z), U.m(), true)));
      whyParts.push(['part:t0', L('Bis zur Tiefe t<sub>0</sub> hält die Kohäsion den Boden allein. Erst darunter drückt er auf die Wand: Die Druckfläche ist ein Dreieck über h<sub>Druck</sub> = h − t<sub>0</sub>.',
        'Down to the depth t<sub>0</sub> cohesion holds the soil on its own. Only below it does the soil press on the wall: the pressure area is a triangle over h<sub>press</sub> = h − t<sub>0</sub>.')]);
      if (starWhy) whyParts.push(starWhy);
    } else if (net.E > EPS) {
      if (ctx.full) body += sub(L('Kraft', 'Force'));
      body += trapezForce(ctx, { tag, sym: netSym, top: nT, bottom: nB, topSym: nTopSym, bottomSym: nBottomSym, h, rect: part.net.top * part.h, tri: 0.5 * (part.net.bottom - part.net.top) * part.h, E: net.E, final: true });
      netZ = trapezDepth(ctx, { tag, depthTop, top: nT, bottom: nB, topSym: nTopSym, bottomSym: nBottomSym, h, z: part.z });
    } else {
      body += given(L('Die Kohäsion hebt den Erddruck in der ganzen Schicht auf: kein Druck auf die Wand.', 'Cohesion cancels the earth pressure over the whole layer: no pressure on the wall.'));
      body += res(`${netSym} = ${underlined(`${vt(ctx, 0)}${UF}`)}`);
    }
    whyParts.unshift([`part:coh:${kind}`, kind === 'passive'
      ? L('Kohäsion hält die Bodenkörner zusammen. Auf der passiven Seite macht sie den Boden widerstandsfähiger: Der Erdwiderstand wächst überall um 2·c·√K<sub>ph</sub>.',
        'Cohesion holds the soil grains together. On the passive side it makes the soil more resistant: the passive pressure grows everywhere by 2·c·√K<sub>ph</sub>.')
      : L('Kohäsion hält die Bodenkörner zusammen; der Boden stützt sich zum Teil selbst. Das vermindert den Erddruck überall in der Schicht um 2·c·√K<sub>ah</sub>. Wird der Druck dadurch negativ, entstünde Zug – Boden zieht aber nicht an der Wand: Gezählt wird nur die positive Druckfläche.',
        'Cohesion holds the soil grains together; the soil partly supports itself. This reduces the earth pressure everywhere in the layer by 2·c·√K<sub>ah</sub>. Where the pressure would become negative there would be tension – but soil does not pull on the wall: only the positive pressure area counts.')]);

    if (part.E > EPS) body += netZ;
  } else {
    // ohne Kohäsion: Trapez aus den Ordinaten
    if (ctx.full) body += sub(L('Kraft', 'Force'));
    body += trapezForce(ctx, { tag, sym: ESym(tag), top: eT, bottom: eB, topSym: eTopSym, bottomSym: eBottomSym, h, rect: part.rect, tri: part.tri, E: part.E, final: true });
    if (part.E > EPS) body += trapezDepth(ctx, { tag, depthTop, top: eT, bottom: eB, topSym: eTopSym, bottomSym: eBottomSym, h, z: part.z });
  }

  if (ctx.explain) {
    // Grundlagen nur beim ersten Vorkommen; danach nur, was in diesem Schritt neu ist (Grundwasser, Kohäsion,
    // Druckbeginn, Mindesterddruck)
    const extra = [];
    if (part.wet) {
      extra.push(['part:wet', L('Unter dem Grundwasserspiegel trägt das Wasser einen Teil des Bodengewichts (Auftrieb). Für den Erddruck zählt nur γ′ = γ − 10 kN/m³; den Wasserdruck rechnet ein eigener Schritt.',
        'Below the groundwater level the water carries part of the soil weight (buoyancy). For the earth pressure only γ′ = γ − 10 kN/m³ counts; the water pressure follows in a separate step.')]);
    }
    const fresh = [...extra, ...whyParts].filter(([key]) => !first(ctx, key)).map(([, text]) => text);
    if (!told) {
      body += why(L('Wie entsteht die Druckfläche?', 'How does the pressure area arise?'), [
        L('σ<sub>v</sub> ist das Gewicht von Auflast und Boden über der betrachteten Tiefe. Mit dem Beiwert wird daraus der waagrechte Druck e = K·σ<sub>v</sub>.',
          'σ<sub>v</sub> is the weight of surcharge and soil above the depth considered. The coefficient turns it into the horizontal pressure e = K·σ<sub>v</sub>.'),
        L('In der Schicht wächst σ<sub>v</sub> gleichmässig mit der Tiefe: Die Druckfläche ist ein Trapez, also ein Rechteck (Druck oben) und ein Dreieck (Zuwachs); ohne Druck oben bleibt das Dreieck. Ihre Fläche ist die Kraft pro Meter Wand; sie greift im Schwerpunkt der Fläche an.',
          'Within the layer σ<sub>v</sub> grows evenly with depth: the pressure diagram is a trapezoid, i.e. a rectangle (pressure at the top) and a triangle (increase); without pressure at the top only the triangle remains. Its area is the force per metre of wall; it acts at the centroid of the area.'),
        ...fresh,
      ]);
    } else if (fresh.length) {
      body += why(L('Was ist in dieser Schicht neu?', 'What is new in this layer?'), fresh);
    }
  }
  const html = step(++ctx.n, partTitle(kind, part, side), partHint(ctx, part), body);
  return withSketch(html, ctx.sketch, 'layer', { kind, side, part, model: ctx.model, ep, fmt: sketchFmt(ctx), decimals: ctx.d });
}

// ---------------------------------------------------------------- Summe und Lage einer Seite

function totalStep(ctx, kind, side) {
  const UF = U.f();
  const S = TOTAL[kind];
  const Z = TOTAL_Z[kind];
  const parts = side.parts;
  const Etext = vt(ctx, side.E);
  const told = first(ctx, 'total');
  let body = note(parts.length === 1
    ? L('Es gibt nur eine Schicht: Ihre Kraft und ihre Tiefe gelten auch für die Gesamtkraft.', 'There is only one layer: its force and its depth also apply to the total force.')
    : L('Die Kräfte der Schichten zusammenzählen und die Tiefe der Gesamtkraft bestimmen.', 'Add up the forces of the layers and find the depth of the total force.'));
  const allIds = parts.filter((p) => p.E > EPS).map((p) => `E${partLabel(p).replace('.', '_')}`).join(' ');
  if (parts.length === 1) {
    body += sk(`${allIds} E`.trim(), res(`${S} = ${ESym(tagOf(kind, parts[0]))} = ${underlined(`${Etext}${UF}`)}`));
  } else {
    const shown = parts.map((p) => vt(ctx, p.E));
    const steps = [];
    if (ctx.full) steps.push(parts.map((p) => ESym(tagOf(kind, p))).join(' + '));
    steps.push(shown.map((t, i) => (i ? op(t) : t)).join(' + '));
    body += sk(`${allIds} E`.trim(), res(chain(S, steps, shown.reduce((sum, t) => sum + nn(t), 0), Etext, UF, true)));
  }
  const used = parts.filter((p) => p.E > EPS && finite(p.z));
  if (side.E > EPS && finite(side.z) && used.length) {
    if (used.length === 1) {
      body += sk('E z', res(`${Z} = ${zSym(tagOf(kind, used[0]))} = ${underlined(`${vt(ctx, side.z)}${U.m()}`)}`));
    } else {
      if (ctx.full) body += eq(`${S} \\cdot ${Z} = \\sum E_{i} \\cdot z_{i}`);
      const terms = used.map((p) => ({ E: vt(ctx, p.E), z: vt(ctx, p.z) }));
      const calc = terms.reduce((sum, t) => sum + nn(t.E) * nn(t.z), 0) / nn(Etext);
      body += sk(`${allIds} E z`.trim(), res(chain(Z, [`\\dfrac{${terms.map((t) => `${t.E} \\cdot ${t.z}`).join(' + ')}}{${Etext}}`], calc, vt(ctx, side.z), U.m(), true)));
    }
  }
  if (ctx.explain && !told) {
    body += why(L('Warum die Summe der Momente?', 'Why the sum of moments?'), [
      L('Die Kräfte der Schichten wirken alle waagrecht und lassen sich einfach addieren.', 'The forces of the layers all act horizontally and can simply be added.'),
      L('Die Tiefe der Gesamtkraft folgt aus dem Momentensatz: Gesamtkraft mal ihre Tiefe ist gleich der Summe der Teilkräfte mal ihrer Tiefe (alle Tiefen ab OK Gelände).',
        'The depth of the total force follows from the principle of moments: total force times its depth equals the sum of the partial forces times their depths (all depths from ground level).'),
    ]);
  }
  if (kind !== 'passive') body += balancedWater(ctx);
  const title = kind === 'passive' ? L('Erdwiderstand gesamt', 'Total passive resistance')
    : kind === 'atRest' ? L('Ruhedruck gesamt', 'Total earth pressure at rest')
      : L('Erddruck gesamt', 'Total active earth pressure');
  const html = step(++ctx.n, title, L('Summe und Lage der Resultierenden', 'sum and position of the resultant'), body);
  return withSketch(html, ctx.sketch, 'total', { kind, side, model: ctx.model, fmt: sketchFmt(ctx), decimals: ctx.d });
}

function sideSteps(ctx, kind, side) {
  const steps = [];
  const seen = new Set();
  let prev = null;
  for (const part of side.parts) {
    if (!seen.has(part.layerId)) {
      steps.push(coefStep(ctx, kind, part, side, seen.size === 0));
      seen.add(part.layerId);
    }
    steps.push(partStep(ctx, kind, part, prev, side));
    prev = part;
  }
  steps.push(totalStep(ctx, kind, side));
  return steps;
}

// ---------------------------------------------------------------- Wasserdruck (netto)

function waterStep(ctx, water) {
  const W = words();
  const ep = ctx.ep;
  const UF = U.f();
  const gws = lt(ctx, water.gws);
  const H = lt(ctx, ep.H);
  const hw = lt(ctx, water.hw);
  const w = st(ctx, 10 * water.hw);
  const gw = `z_{\\text{${W.gws}}}`;
  const parts = water.parts || [];
  // Teile: Dreieck GWS bis H, Rechteck in der Einbindung (netto), Stützmauer mit geneigter Sohle: unter der
  // Spornspitze bis zur Fersenunterkante der volle Wasserdruck von hinten (below)
  const netRect = parts.find((p) => !p.below && p.top >= ep.H - EPS);
  const below = parts.find((p) => p.below) || null;
  const withTri = water.hw > EPS;
  const embedded = Boolean(netRect); // Rechteck in der Einbindung: netto
  // Stützmauer: Vor ihr liegt Gelände, keine Baugrube; „Sohle“ ist dort die Fundamentsohle (Entscheid 25.12.2026)
  const atWall = Boolean(ctx.model && ctx.model.mode === 'wall');
  const Ttext = embedded ? lt(ctx, netRect.bottom - netRect.top) : '';
  let body = note(embedded && atWall
    ? L('Hinter der Mauer steht Grundwasser. Sein Druck kommt zum Erddruck dazu; unter dem Gelände vor der Mauer drückt das Wasser von beiden Seiten, dort zählt nur der Unterschied (netto).', 'There is groundwater behind the wall. Its pressure adds to the earth pressure; below the ground in front of the wall the water presses from both sides and only the difference counts (net).')
    : embedded ? L('Hinter der Wand steht Grundwasser. Sein Druck kommt zum Erddruck dazu; unter der Sohle drückt das Wasser von beiden Seiten, dort zählt nur der Unterschied (netto).', 'There is groundwater behind the wall. Its pressure adds to the earth pressure; below excavation level the water presses from both sides and only the difference counts (net).')
    : ctx.area === 'wall' ? L('Hinter der Wand steht Grundwasser. Sein Druck kommt zum Erddruck dazu.', 'There is groundwater behind the wall. Its pressure adds to the earth pressure.')
    : L('Hinter der Wand steht Grundwasser. Sein Druck kommt zum Erddruck dazu. Vor der Wand steht das Wasser höchstens bis zur Sohle; über der Sohle drückt es also nicht dagegen.', 'There is groundwater behind the wall. Its pressure adds to the earth pressure. In front of the wall the water stands at most up to excavation level, so it does not press back above it.'));
  if (below) {
    body += note(L(
      'Stützmauer mit geneigter Sohle: Unter der Spornspitze fehlt der Gegendruck von vorn. Bis zur Fersenunterkante wirkt darum der volle Wasserdruck von hinten; den waagrechten Anteil des Wasserdrucks auf die schiefe Sohle enthält der Wasserdruck U auf die Sohle (Schritte der Stützmauer).',
      'Retaining wall with an inclined base: below the toe tip there is no counter-pressure from the front. Down to the heel underside the full water pressure from behind therefore acts; the horizontal component of the water pressure on the inclined base is contained in the water pressure U on the base (steps of the retaining wall).',
    ));
  }
  body += given(`z<sub>${W.gws}</sub> = ${gws} m, H = ${H} m${embedded ? `, T = ${Ttext} m` : ''}, γ<sub>w</sub> = 10 kN/m³`);
  if (withTri) {
    body += sk('hw', eq(chain('h_{w}', [`H - ${gw}`, `${H} - ${op(gws)}`], nn(H) - nn(gws), hw, U.m())));
    body += sk('w', eq(chain('w', ['\\gamma_{w} \\cdot h_{w}', `10 \\cdot ${op(hw)}`], 10 * nn(hw), w, U.p())));
  }
  const items = [];
  const final = parts.length === 1;
  parts.forEach((part, i) => {
    const k = i + 1;
    const Wt = (final ? vt : st)(ctx, part.E);
    const zt = (final ? vt : st)(ctx, part.z);
    const id = final ? 'W' : `W${k}`;
    const Wsym = final ? 'W' : `W_{${k}}`;
    const zSym = final ? 'z_{w}' : `z_{w${k}}`;
    if (part.below) {
      // Trapez (bzw. Dreieck ab dem GWS) von der Spornspitze bis zur Fersenunterkante, voller Druck γ_w·(z − z_GWS)
      const [zo, zu] = samePlaces(lt(ctx, part.top), lt(ctx, part.bottom));
      const [eo, eu] = sameSteps(ctx.d, st(ctx, part.eTop), st(ctx, part.eBottom));
      const h = nn(zu) - nn(zo);
      const [o, u] = L('o u', 't b').split(' '); // oben/unten, top/bottom
      let html = eq(chain(`e_{${o}}`, [`\\gamma_{w} \\cdot (z_{${o}} - ${gw})`, `10 \\cdot (${zo} - ${op(gws)})`], 10 * (nn(zo) - nn(gws)), eo, U.p()));
      html += eq(chain(`e_{${u}}`, [`\\gamma_{w} \\cdot (z_{${u}} - ${gw})`, `10 \\cdot (${zu} - ${op(gws)})`], 10 * (nn(zu) - nn(gws)), eu, U.p()));
      const line = chain(Wsym, [`\\dfrac{e_{${o}} + e_{${u}}}{2} \\cdot (z_{${u}} - z_{${o}})`, `\\dfrac{${eo} + ${eu}}{2} \\cdot (${zu} - ${zo})`], ((nn(eo) + nn(eu)) / 2) * h, Wt, UF, final);
      const sumE = nn(eo) + nn(eu);
      const zCalc = sumE > 0 ? nn(zo) + (h * (nn(eo) + 2 * nn(eu))) / (3 * sumE) : nn(zo) + h / 2;
      const zl = chain(zSym, [`z_{${o}} + \\dfrac{(z_{${u}} - z_{${o}}) \\cdot (e_{${o}} + 2 e_{${u}})}{3 \\cdot (e_{${o}} + e_{${u}})}`, `${zo} + \\dfrac{(${zu} - ${zo}) \\cdot (${eo} + 2 \\cdot ${eu})}{3 \\cdot (${eo} + ${eu})}`], zCalc, zt, U.m(), final);
      html += final ? res(line) + res(zl) : eq(line) + eq(zl);
      body += sk(id, html);
      body += note(L(
        `z<sub>${o}</sub> = ${zo} m: ${part.top > ep.H + (ep.T || 0) + EPS ? 'Grundwasserspiegel' : 'Tiefe der Spornspitze'}, z<sub>${u}</sub> = ${zu} m: Tiefe der Fersenunterkante.`,
        `z<sub>${o}</sub> = ${zo} m: ${part.top > ep.H + (ep.T || 0) + EPS ? 'groundwater level' : 'depth of the toe tip'}, z<sub>${u}</sub> = ${zu} m: depth of the heel underside.`,
      ));
    } else if (part !== netRect) {
      // Dreieck vom GWS bis zur Sohle
      const line = chain(Wsym, ['\\dfrac{w \\cdot h_{w}}{2}', `\\dfrac{${w} \\cdot ${hw}}{2}`], (nn(w) * nn(hw)) / 2, Wt, UF, final);
      const zl = chain(zSym, [`${gw} + \\dfrac{2}{3} \\cdot h_{w}`, `${gws} + \\dfrac{2}{3} \\cdot ${hw}`], nn(gws) + (2 / 3) * nn(hw), zt, U.m(), final);
      body += sk(id, (final ? res(line) : eq(line)) + (final ? res(zl) : eq(zl)));
    } else {
      // Rechteck in der Einbindung: Netto-Druck bleibt w
      const line = chain(Wsym, ['w \\cdot T', `${w} \\cdot ${Ttext}`], nn(w) * nn(Ttext), Wt, UF);
      body += sk(id, eq(line) + eq(chain(zSym, ['H + \\dfrac{T}{2}', `${H} + \\dfrac{${Ttext}}{2}`], nn(H) + nn(Ttext) / 2, zt, U.m())));
    }
    items.push({ W: Wt, z: zt, k });
  });
  if (parts.length > 1) {
    const Wtot = vt(ctx, water.E);
    const ids = items.map((t) => `W${t.k}`).join(' ');
    body += sk(`${ids} W`, res(chain('W', [items.map((t) => `W_{${t.k}}`).join(' + '), items.map((t) => t.W).join(' + ')], items.reduce((s, t) => s + nn(t.W), 0), Wtot, UF, true)));
    if (finite(water.z) && water.E > EPS) {
      const calc = items.reduce((s, t) => s + nn(t.W) * nn(t.z), 0) / nn(Wtot);
      body += sk(`${ids} W`, res(chain('z_{w}', [`\\dfrac{${items.map((t) => `${t.W} \\cdot ${t.z}`).join(' + ')}}{${Wtot}}`], calc, vt(ctx, water.z), U.m(), true)));
    }
  }
  if (ctx.explain) {
    body += why(embedded ? L('Warum netto?', 'Why net?') : L('Wie wirkt der Wasserdruck?', 'How does the water pressure act?'), [
      withTri && atWall ? L('Vor der Mauer steht das Wasser höchstens bis zum Gelände, hinter der Mauer bis zum GWS. Bis zur Tiefe H wächst der Wasserdruck deshalb dreieckförmig auf w = γ<sub>w</sub>·h<sub>w</sub>.',
        'In front of the wall the water stands at most up to ground level, behind the wall up to the GWL. Down to the depth H the water pressure therefore grows like a triangle up to w = γ<sub>w</sub>·h<sub>w</sub>.')
        : withTri ? L('In der Baugrube steht das Wasser höchstens bis zur Sohle, hinter der Wand bis zum GWS. Bis zur Sohle wächst der Wasserdruck deshalb dreieckförmig auf w = γ<sub>w</sub>·h<sub>w</sub>.',
        'In the excavation the water stands at most up to excavation level, behind the wall up to the GWL. Down to excavation level the water pressure therefore grows like a triangle up to w = γ<sub>w</sub>·h<sub>w</sub>.') : '',
      embedded && atWall ? L('Unter dem Gelände vor der Mauer drückt das Wasser von beiden Seiten. Es bleibt nur der Unterschied der Wasserspiegel: Der Netto-Druck ist dort konstant w.',
        'Below the ground in front of the wall the water presses from both sides. Only the difference of the water levels remains: the net pressure is constant w there.')
        : embedded ? L('Unter der Sohle drückt das Wasser von beiden Seiten. Es bleibt nur der Unterschied der Wasserspiegel: Der Netto-Druck ist dort konstant w.',
        'Below excavation level the water presses from both sides. Only the difference of the water levels remains: the net pressure is constant w there.') : '',
      below ? L('Unter der Spornspitze liegt vorn keine Wand mehr, gegen die das Wasser drücken könnte: Dort zählt der volle Wasserdruck von hinten.',
        'Below the toe tip there is no wall at the front for the water to press against: the full water pressure from behind counts there.') : '',
      ep.active && finite(ep.alpha) && Math.abs(ep.alpha) > EPS
        ? L('Wasser hat keine Reibung an der Wand: Der Wasserdruck steht rechtwinklig auf der geneigten Wand, W ist sein waagrechter Anteil.', 'Water has no friction on the wall: the water pressure is perpendicular to the inclined wall, W is its horizontal component.')
        : L('Wasser hat keine Reibung an der Wand: Der Wasserdruck wirkt waagrecht.', 'Water has no friction on the wall: the water pressure acts horizontally.'),
    ]);
  }
  const html = step(++ctx.n, L('Wasserdruck', 'Water pressure'), embedded ? L('netto, γ<sub>w</sub> = 10 kN/m³', 'net, γ<sub>w</sub> = 10 kN/m³') : 'γ<sub>w</sub> = 10 kN/m³', body);
  return withSketch(html, ctx.sketch, 'water', { ep, model: ctx.model, decimals: ctx.d, fmt: sketchFmt(ctx) });
}

// ---------------------------------------------------------------- Kräfteparallelogramm

const polygonTitle = (kind) => (kind === 'passive' ? L('Kräfteparallelogramm Erdwiderstand', 'Force parallelogram, passive')
  : kind === 'atRest' ? L('Kräfteparallelogramm Ruhedruck', 'Force parallelogram, at rest')
    : L('Kräfteparallelogramm Erddruck', 'Force parallelogram, active'));

// Zeichen je Seite. Mit Wasserdruck gibt es zwei Winkel (Prüfung 06.12.2026, A1): θ_Boden ist die Neigung des
// Bodenanteils (δ − α), θ_ges die Neigung der Resultierenden samt Wasserdruck. waterV: Bei geneigter Wand hat auch der
// Wasserdruck einen senkrechten Anteil W_v; E_av ist dann der des Bodens, E_av,ges = E_av + W_v der ganze.
function polygonNames(kind, withWater, waterV = false) {
  const W = words();
  const n = {
    active: { h: 'E_{\\text{ah}}', R: 'E_{\\text{a}}', V: 'E_{\\text{av}}', tot: `E_{\\text{ah,${W.tot}}}`, soil: `E_{\\text{a,${W.soil}}}`, delta: '\\delta', theta: '\\theta', alpha: '\\alpha', html: { R: 'E<sub>a</sub>', V: 'E<sub>av</sub>', h: 'E<sub>ah</sub>' } },
    passive: { h: 'E_{\\text{ph}}', R: 'E_{\\text{p}}', V: 'E_{\\text{pv}}', tot: '', soil: '', delta: '\\delta_{p}', theta: '\\theta_{p}', alpha: '\\alpha_{p}', html: { R: 'E<sub>p</sub>', V: 'E<sub>pv</sub>', h: 'E<sub>ph</sub>' } },
    atRest: { h: 'E_{\\text{0h}}', R: 'E_{0}', V: 'E_{\\text{0v}}', tot: `E_{\\text{0h,${W.tot}}}`, soil: `E_{\\text{0,${W.soil}}}`, delta: '\\delta', theta: '\\theta', alpha: '\\alpha', html: { R: 'E<sub>0</sub>', V: 'E<sub>0v</sub>', h: 'E<sub>0h</sub>' } },
  }[kind];
  if (withWater) {
    n.theta = `\\theta_{\\text{${W.soil}}}`;
    n.thetaAll = `\\theta_{\\text{${W.tot}}}`;
    n.thetaHtml = `θ<sub>${W.soil}</sub>`;
    n.thetaAllHtml = `θ<sub>${W.tot}</sub>`;
    // die Resultierende samt Wasser ist eine andere Kraft als E_a der Schichten: eigenes Zeichen E_a,ges
    if (kind !== 'passive') {
      n.R = kind === 'atRest' ? `E_{\\text{0,${W.tot}}}` : `E_{\\text{a,${W.tot}}}`;
      n.html = { ...n.html, R: `E<sub>${kind === 'atRest' ? '0' : 'a'},${W.tot}</sub>` };
    }
  }
  n.Vsoil = n.V;
  if (waterV) {
    const v = kind === 'atRest' ? '0v' : 'av';
    n.V = `E_{\\text{${v},${W.tot}}}`;
    n.html = { ...n.html, V: `E<sub>${v},${W.tot}</sub>`, Vsoil: `E<sub>${v}</sub>` };
  }
  return n;
}

// Mit Wasserdruck: Neigung der Resultierenden θ_ges = arctan(E_v / E_h,ges) und der Satz dazu (bleibt in „Prüfung“)
function totalAngle(ctx, names, poly, Ev, Eh) {
  if (!(nn(Eh) > 0)) return '';
  const calc = (Math.atan2(nn(Ev), nn(Eh)) * 180) / Math.PI; // mit den gezeigten Zahlen
  const value = (Math.atan2(poly.Ev, poly.Eh) * 180) / Math.PI;
  return sk('E thetaAll', eq(chain(names.thetaAll, [`\\arctan\\dfrac{${names.V}}{${names.tot}}`, `\\arctan\\dfrac{${Ev}}{${Eh}}`], calc, at(ctx, value), '^{\\circ}')))
    + given(waterTilted(poly)
      ? L(`${names.thetaHtml} ist die Neigung des Bodenanteils gegen die Waagrechte, ${names.thetaAllHtml} die der Resultierenden ${names.html.R} aus Boden und Wasser.`,
        `${names.thetaHtml} is the inclination of the soil part to the horizontal, ${names.thetaAllHtml} that of the resultant ${names.html.R} of soil and water.`)
      : L(`${names.thetaHtml} ist die Neigung des Bodenanteils gegen die Waagrechte. Der Wasserdruck wirkt waagrecht und wird nicht zerlegt; darum ist die Resultierende ${names.html.R} flacher geneigt (${names.thetaAllHtml}).`,
        `${names.thetaHtml} is the inclination of the soil part to the horizontal. The water pressure acts horizontally and is not resolved; the resultant ${names.html.R} is therefore inclined less (${names.thetaAllHtml}).`));
}

// Geneigte Wand: Wasser hat keine Reibung und drückt rechtwinklig auf die Wandfläche. W ist der waagrechte Anteil, der
// senkrechte W_v = W · tan(−α) zählt in E_v und in der Resultierenden (Entscheid des Nutzers 26.12.2026)
const waterTilted = (poly) => Boolean(poly.withWater) && Math.abs(Number(poly.EvWater) || 0) > EPS;
// Zeilen W_v und E_av,ges = E_av + W_v; Evs, poly.Evw: senkrechter Anteil des Bodens als Text und genau
function waterVertical(ctx, names, poly, Evs, aText) {
  const UF = U.f();
  const Wt = vt(ctx, poly.Ewater);
  const Wv = st(ctx, poly.EvWater);
  const waterParts = ctx.ep.water && ctx.ep.water.parts ? ctx.ep.water.parts : [];
  const embedded = waterParts.some((p) => !p.below && p.top >= ctx.ep.H - EPS);
  // Stützmauer: „Sohle“ ist dort die Fundamentsohle; unter der Spornspitze zählt der volle Druck (waterStep)
  const deeper = !embedded ? ''
    : ctx.area !== 'wall' ? L(' Auch unter der Sohle zählt nur der Überdruck von hinten, mit der Neigung α der Rückseite.', ' Below excavation level, too, only the excess pressure from behind counts, with the inclination α of the back face.')
      : waterParts.some((p) => p.below) ? L(' Unter dem Gelände vor der Mauer zählt nur der Überdruck von hinten, unter der Spornspitze der volle Wasserdruck; beide mit der Neigung α der Rückseite.', ' Below the ground in front of the wall only the excess pressure from behind counts, below the toe tip the full water pressure; both with the inclination α of the back face.')
        : L(' Auch unter dem Gelände vor der Mauer zählt nur der Überdruck von hinten, mit der Neigung α der Rückseite.', ' Below the ground in front of the wall, too, only the excess pressure from behind counts, with the inclination α of the back face.');
  let html = given(L('Wasser hat keine Reibung an der Wand: Es drückt rechtwinklig auf die geneigte Wandfläche. W ist der waagrechte Anteil dieser Kraft, W<sub>v</sub> der senkrechte.',
    'Water has no friction on the wall: it presses perpendicular to the inclined wall face. W is the horizontal component of this force, W<sub>v</sub> the vertical one.')
    + deeper);
  html += sk('Wv', eq(chain('W_{v}', [`W \\cdot \\tan(-${names.alpha})`, `${op(Wt)} \\cdot \\tan(${dg(isNeg(aText) ? aText.slice(1) : `-${aText}`)})`], nn(Wt) * tand(-nn(aText)), Wv, UF)));
  html += sk('Ev Wv', res(chain(names.V, [`${names.Vsoil} + W_{v}`, `${Evs} + ${op(Wv)}`], nn(Evs) + nn(Wv), vt(ctx, poly.Ev), UF, true)));
  return html;
}
// Mindesterddruck massgebend: Die Kraft ist um δ_min geneigt, mit dem auch K_ah,min gerechnet ist (Entscheid 26.12.2026)
const minTiltGiven = (kind, ratio, poly) => (kind === 'active' && Math.abs(ratio) > EPS && (poly.items || []).some((item) => item.min)
  ? given(L(`Wo der Mindesterddruck massgebend ist, gilt seine Wandreibung δ<sub>min</sub> = δ/φ · ${MIN_PHI}°, wie im Beiwert K<sub>ah,min</sub>.`,
    `Where the minimum earth pressure governs, its wall friction δ<sub>min</sub> = δ/φ · ${MIN_PHI}° applies, as in the coefficient K<sub>ah,min</sub>.`)) : '');

const upwardGiven = (names) => given(L(`${names.html.V} ist negativ: Der senkrechte Anteil wirkt auf die Wand nach oben (${names.html.R} ist nach oben geneigt).`,
  `${names.html.V} is negative: the vertical component acts upwards on the wall (${names.html.R} is inclined upwards).`));

// Stützmauer: Vom Erddruck gehen nur die waagrechten Kräfte in die Nachweise ein (Entscheid des Nutzers). Der Satz sagt,
// was das Weglassen von E_av bedeutet. Beim Gleiten entscheidet das Vorzeichen, beim Kippen das Moment um die gewählte
// Kippachse (wallVerticalMoment); der Sohldruck kann mit E_av grösser werden (Gegenprüfung 28.12.2026)
// Moment der senkrechten Anteile E_h,i · tan θ_i um die Kippachse, > 0 haltend; null: nicht bestimmbar.
// Wirkt der Erddruck auf den Wandrücken, liegt die Rückseite unter OK Fundament am Fersenende (xAt in
// retaining-wall.js): Jede Teilkraft wird dort geteilt, sonst entschiede die Einteilung in Schichten über den Satz.
export function wallVerticalMoment(wall, poly) {
  if (!wall || !wall.axis || !finite(wall.axis.x) || !Array.isArray(wall.pressures) || !wall.geometry || !wall.geometry.x) return null;
  const tan = (deg) => Math.tan((deg * Math.PI) / 180);
  const g = wall.geometry;
  const back = !(wall.pressurePlane && wall.pressurePlane.heel);
  const joint = g.D - g.hFM; // Tiefe von OK Fundament
  let M = 0;
  for (const p of wall.pressures) {
    if (p.side === 'passive' || (p.side !== 'active' && p.type !== 'water')) continue;
    if (!finite(p.x) || !finite(p.F)) return null;
    let theta = -poly.alpha;
    if (p.type !== 'water') {
      const item = (poly.items || []).find((o) => o.nr === p.nr && (o.piece || 0) === (p.piece || 0));
      theta = item ? item.theta : poly.theta;
    }
    let x = p.x;
    const h = p.hPressure > 0 ? p.hPressure : p.h;
    const z0 = p.top + (p.tStart || 0);
    if (back && z0 < joint - EPS && z0 + h > joint + EPS) {
      // Druck a + b·t über die Höhe h (t = 0 bis 1), geteilt bei t = k: oben der Schwerpunkt am Wandrücken, unten das Fersenende
      const [a, b] = p.type === 'tri' ? [0, 1] : p.type === 'water' ? [p.eStart, p.eEnd - p.eStart] : [1, 0];
      const k = (joint - z0) / h;
      const all = a + b / 2;
      const upper = a * k + (b * k * k) / 2;
      const first = (a * k * k) / 2 + (b * k * k * k) / 3;
      if (all > 0) x = (upper * (g.x.wallR + joint * tan(poly.alpha) - z0 * tan(poly.alpha)) - first * h * tan(poly.alpha) + (all - upper) * g.x.heelR) / all;
    }
    M += (p.type === 'cohesion' ? -Math.abs(p.F) : Math.abs(p.F)) * tan(theta) * (x - wall.axis.x);
  }
  return M;
}
function wallForceNote(ctx, names, poly) {
  if (ctx.area !== 'wall') return '';
  const V = names.html.V;
  const only = poly.withWater
    ? L(`Vom Erddruck und Wasserdruck hinter der Mauer gehen nur die waagrechten Kräfte (${names.html.h} und W) in die Nachweise ein.`, `Of the earth and water pressure behind the wall, only the horizontal forces (${names.html.h} and W) enter the checks.`)
    : L(`Vom Erddruck auf die Mauer geht nur ${names.html.h} in die Nachweise ein.`, `Of the earth pressure on the wall, only ${names.html.h} enters the checks.`);
  // Boden nach unten, Wasser an der überhängenden Wand nach oben, Summe nach unten: keine Aussage zur Seite
  if (poly.Ev > 0 && waterTilted(poly) && poly.Evw * poly.EvWater < 0) {
    return given(L(`${only} ${V} ist weggelassen: Die Anteile von Boden und Wasser wirken hier gegeneinander. Ob das Weglassen auf der sicheren Seite liegt, sagt die App nicht.`,
      `${only} ${V} is left out: the shares of soil and water act against each other here. The app does not say whether leaving it out is on the safe side.`));
  }
  const M = wallVerticalMoment(ctx.wall, poly);
  const tol = 1e-6 * Math.max(1, Math.abs(poly.Ev));
  const base = L('Der Sohldruck kann mit diesem Anteil grösser werden.', 'With this component the base pressure can become larger.');
  if (poly.Ev > 0) {
    if (M !== null && M > tol) {
      return given(L(`${only} ${V} drückt nach unten und würde beim Kippen und Gleiten helfen; das Weglassen liegt dort in der Regel auf der sicheren Seite. ${base}`,
        `${only} ${V} acts downwards and would help against overturning and sliding; leaving it out is generally on the safe side there. ${base}`));
    }
    const tip = M === null ? '' : M < -tol
      ? L(' Um die gewählte Kippachse dreht dieser Anteil die Mauer aber in Kipprichtung; beim Kippen liegt das Weglassen nicht auf der sicheren Seite.', ' About the chosen overturning axis, however, this component acts in the overturning direction; for overturning, leaving it out is not on the safe side.')
      : L(' Beim Kippen ändert dieser Anteil nichts, er geht durch die gewählte Kippachse.', ' This component does not change overturning, as it passes through the chosen overturning axis.');
    return given(L(`${only} ${V} drückt nach unten und würde beim Gleiten helfen; das Weglassen liegt dort in der Regel auf der sicheren Seite.${tip} ${base}`,
      `${only} ${V} acts downwards and would help against sliding; leaving it out is generally on the safe side there.${tip} ${base}`));
  }
  return given(M !== null && M < -tol
    ? L(`${only} ${V} hebt die Mauer an und wäre beim Kippen und Gleiten ungünstig: Das Weglassen liegt hier nicht auf der sicheren Seite. ${base}`,
      `${only} ${V} lifts the wall and would be unfavourable for overturning and sliding: leaving it out is not on the safe side here. ${base}`)
    : L(`${only} ${V} hebt die Mauer an und wäre beim Gleiten ungünstig: Das Weglassen liegt dort nicht auf der sicheren Seite. ${base}`,
      `${only} ${V} lifts the wall and would be unfavourable for sliding: leaving it out is not on the safe side there. ${base}`));
}
// Untertitel bei der Stützmauer: E_av (E_av,ges) zählt nicht, E_ah und W sehr wohl
const polygonSub = (ctx, names, text) => (ctx.area === 'wall' ? L(`${names.html.V} zur Information, nicht in den Nachweisen`, `${names.html.V} for information, not used in the checks`) : text);
// Stützmauer mit Ferse: Die Ebene ist nur gedacht, dort reibt Boden an Boden
const heelPlane = (ctx) => (ctx.area === 'wall' && ctx.ep.plane && ctx.ep.plane.heel ? ctx.ep.plane : null);
const heelWhy = () => L('Die Ebene durch das Fersenende ist nur gedacht: Der Erdkeil dahinter rutscht nach unten und reibt am Boden über der Ferse. Die App nimmt dafür denselben Wandreibungswinkel δ an wie an der Wand; darum ist die Kraft geneigt.',
  'The plane through the heel end is only imagined: the soil wedge behind it slides down and rubs against the soil above the heel. For this the app assumes the same wall friction angle δ as at the wall; this is why the force is inclined.');

function polygonStep(ctx, kind, poly, side) {
  const UF = U.f();
  const withWater = !!poly.withWater;
  const tiltedWater = waterTilted(poly);
  const names = polygonNames(kind, withWater, tiltedWater);
  const ratio = finite(poly.deltaRatio) ? poly.deltaRatio : 0;
  const alpha = finite(poly.alpha) ? poly.alpha : 0;
  const sketchData = { kind, poly, side, water: withWater ? ctx.ep.water : null, model: ctx.model, decimals: ctx.d, fmt: sketchFmt(ctx) };
  const totLine = (link = true) => (link ? (html) => sk('Eh W', html) : (html) => html)(eq(chain(names.tot, [`${names.h} + W`, `${vt(ctx, poly.Ehw)} + ${op(vt(ctx, poly.Ewater))}`], nn(vt(ctx, poly.Ehw)) + nn(vt(ctx, poly.Ewater)), vt(ctx, poly.Eh), UF)));

  // Ohne Wandreibung und bei senkrechter Wand gibt es nichts zu zerlegen: eine Zeile, kein „Warum“ (Entscheid 06.12.2026)
  if (Math.abs(ratio) <= EPS && Math.abs(alpha) <= EPS && Math.abs(poly.Ev) <= EPS) {
    let body = given(kind === 'atRest'
      ? L('Beim Ruhedruck gibt es keine Wandreibung (δ = 0°); bei senkrechter Wand (α = 0°) wirkt die Kraft waagrecht.', 'At rest there is no wall friction (δ = 0°); with a vertical wall (α = 0°) the force acts horizontally.')
      : L('Ohne Wandreibung (δ = 0°) und bei senkrechter Wand (α = 0°) wirkt die Kraft waagrecht.', 'Without wall friction (δ = 0°) and with a vertical wall (α = 0°) the force acts horizontally.'));
    // dieser Schritt hat keine Skizze: Zeilen ohne Verknüpfung (data-sk ohne Ziel sähe verknüpft aus)
    if (withWater) body += totLine(false);
    body += (res(`${names.R} = ${withWater ? names.tot : names.h} = ${underlined(`${vt(ctx, poly.E)}${UF}`)},\\qquad ${names.V} = ${underlined(`${vt(ctx, 0)}${UF}`)}`));
    return step(++ctx.n, polygonTitle(kind), L('waagrecht, nichts zu zerlegen', 'horizontal, nothing to resolve'), body);
  }

  const tilted = Math.abs(alpha) > EPS;
  let body = note(kind === 'passive'
    ? (tilted
      ? L('Wandreibung und Wandneigung neigen auch die Kraft des Erdwiderstands, zusammen um δ<sub>p</sub> − α<sub>p</sub>. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'Wall friction and wall inclination also incline the passive force, together by δ<sub>p</sub> − α<sub>p</sub>. The horizontal force gives the inclined resultant and its vertical component.')
      : Math.abs(Number(ctx.ep.deltaRatio) || 0) <= EPS
        ? L('Vor der Wand rechnet die App auch bei δ = 0 mit der Wandreibung δ<sub>p</sub> = −φ/3; sie neigt die Kraft des Erdwiderstands. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'In front of the wall the app uses the wall friction δ<sub>p</sub> = −φ/3 even with δ = 0; it inclines the passive force. The horizontal force gives the inclined resultant and its vertical component.')
        : L('Die Wandreibung neigt auch die Kraft des Erdwiderstands. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'Wall friction also inclines the passive force. The horizontal force gives the inclined resultant and its vertical component.'))
    : Math.abs(ratio) <= EPS
      ? L('Ohne Wandreibung (δ = 0°) neigt nur die geneigte Wand die Kraft. Aus der waagrechten Kraft werden die Resultierende und ihr senkrechter Anteil.', 'Without wall friction (δ = 0°) only the inclined wall inclines the force. The horizontal force gives the resultant and its vertical component.')
      : tilted
        ? L('Wandreibung und Wandneigung neigen die Erddruckkraft, zusammen um δ − α. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'Wall friction and wall inclination incline the earth pressure force, together by δ − α. The horizontal force gives the inclined resultant and its vertical component.')
        : L('Die Wandreibung neigt die Erddruckkraft. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'Wall friction inclines the earth pressure force. The horizontal force gives the inclined resultant and its vertical component.'));
  // θ und die Richtung von E_v in Worten; mit Wasser erklärt der Satz bei θ_ges die Winkel, nach oben sagt es upwardGiven
  const words2 = [
    withWater ? '' : L(`θ${kind === 'passive' ? '<sub>p</sub>' : ''} ist die Neigung der Resultierenden gegen die Waagrechte.`, `θ${kind === 'passive' ? '<sub>p</sub>' : ''} is the inclination of the resultant to the horizontal.`),
    poly.Ev > EPS && ctx.area !== 'wall' ? L(`${names.html.V} drückt die Wand nach unten.`, `${names.html.V} pushes the wall downwards.`) : '',
  ].filter(Boolean).join(' ');
  if (words2) body += given(words2);
  if (kind === 'active' && heelPlane(ctx) && Math.abs(Number(ctx.model && ctx.model.alpha) || 0) > EPS) {
    body += given(L('Die Ebene durch das Fersenende ist lotrecht, darum gilt hier α = 0° und nicht die Neigung des Wandrückens.', 'The plane through the heel end is vertical, so α = 0° applies here and not the inclination of the back of the wall.'));
  }
  const parts = (side && side.parts ? side.parts : []).filter((p) => p.h > 0);
  body += minTiltGiven(kind, ratio, poly);
  if (poly.layered && Array.isArray(poly.items) && poly.items.length) return layeredPolygonStep(ctx, kind, poly, names, body, sketchData);

  // Wandreibung: alle Schichten mit Erddruck haben hier dasselbe φ (sonst: layeredPolygonStep), kein φ_m nötig
  let deltaText;
  if (Math.abs(ratio) > EPS) {
    const item = Array.isArray(poly.items) && poly.items.length ? poly.items[0] : null;
    const min = Boolean(item && item.min); // überall der Mindesterddruck (sonst: layeredPolygonStep)
    if (min) names.delta = '\\delta_{\\min}';
    const phi = item ? item.phi : poly.phiMean;
    const P = at(ctx, phi);
    const layers = new Set(parts.map((p) => p.nr)).size;
    if (min) {
      if (parts.length > 1) body += given(L('In allen Schichten mit Erddruck ist der Mindesterddruck massgebend: eine gemeinsame Richtung.', 'In all layers with earth pressure the minimum earth pressure governs: one common direction.'));
    } else if (item && parts.some((p) => Math.abs(p.phi - phi) > EPS)) {
      body += given(L(`Nur Schichten mit Erddruck zählen für die Neigung; sie haben alle φ = ${htmlNum(P)}°.`, `Only layers with earth pressure count for the inclination; they all have φ = ${htmlNum(P)}°.`));
    } else if (layers > 1) {
      body += given(L(`φ = ${htmlNum(P)}° in allen Schichten: eine gemeinsame Richtung.`, `φ = ${htmlNum(P)}° in all layers: one common direction.`));
    }
    deltaText = pt(ctx, poly.delta);
    if (kind === 'passive') body += eq(chain(names.delta, ['-\\dfrac{\\varphi}{3}', `-\\dfrac{${dg(P)}}{3}`], -nn(P) / 3, deltaText, '^{\\circ}'));
    else body += eq(chain(names.delta, [`${ratioTex(ratio)} \\cdot \\varphi${min ? '_{\\min}' : ''}`, `${ratioTex(ratio)} \\cdot ${dg(P)}`], ratio * nn(P), deltaText, '^{\\circ}'));
  } else {
    deltaText = '0';
    body += eq(`${names.delta} = ${dg('0')}`);
  }
  const aText = trimmed(alpha, 3);
  const thetaText = pt(ctx, poly.theta);
  body += sk('theta', eq(chain(names.theta, [`${names.delta} - ${names.alpha}`, `${dg(deltaText)} - ${dop(aText)}`], nn(deltaText) - nn(aText), thetaText, '^{\\circ}')));

  if (withWater) body += totLine();
  const thetaZero = Math.abs(poly.theta) <= EPS;
  if (thetaZero && !tiltedWater) {
    body += sk('E Eh', res(`${names.R} = ${withWater ? names.tot : names.h} = ${underlined(`${vt(ctx, poly.E)}${UF}`)}`));
    body += sk('Ev', res(`${names.V} = ${underlined(`${vt(ctx, 0)}${UF}`)}`));
  } else if (!withWater) {
    const Eh = vt(ctx, poly.Eh);
    const E = vt(ctx, poly.E);
    body += sk('E', res(chain(names.R, [`\\dfrac{${names.h}}{\\cos ${names.theta}}`, `\\dfrac{${Eh}}{\\cos(${dg(thetaText)})}`], nn(Eh) / cosd(nn(thetaText)), E, UF, true)));
    body += sk('Ev', res(chain(names.V, [`${names.R} \\cdot \\sin ${names.theta}`, `${E} \\cdot \\sin(${dg(thetaText)})`], nn(E) * sind(nn(thetaText)), vt(ctx, poly.Ev), UF, true)));
    if (poly.Ev < -EPS) body += upwardGiven(names);
  } else {
    // mit Wasser: Der Bodenanteil wird mit θ_Boden zerlegt; das Wasser wirkt waagrecht, an der geneigten Wand dazu W_v
    const Ehw = vt(ctx, poly.Ehw);
    const Er = st(ctx, finite(poly.Ereib) ? poly.Ereib : poly.Ehw / cosd(poly.theta));
    const Ev = vt(ctx, poly.Ev);
    const Eh = vt(ctx, poly.Eh);
    body += sk('Es', eq(chain(names.soil, [`\\dfrac{${names.h}}{\\cos ${names.theta}}`, `\\dfrac{${Ehw}}{\\cos(${dg(thetaText)})}`], nn(Ehw) / cosd(nn(thetaText)), Er, UF)));
    if (tiltedWater) {
      const Evs = st(ctx, poly.Evw);
      body += sk('Evs', eq(chain(names.Vsoil, [`${names.soil} \\cdot \\sin ${names.theta}`, `${Er} \\cdot \\sin(${dg(thetaText)})`], nn(Er) * sind(nn(thetaText)), Evs, UF)));
      body += waterVertical(ctx, names, poly, Evs, aText);
    } else {
      body += sk('Ev', res(chain(names.V, [`${names.soil} \\cdot \\sin ${names.theta}`, `${Er} \\cdot \\sin(${dg(thetaText)})`], nn(Er) * sind(nn(thetaText)), Ev, UF, true)));
    }
    body += sk('E', res(chain(names.R, [`\\sqrt{${names.tot}^{2} + ${names.V}^{2}}`, `\\sqrt{${op(Eh)}^{2} + ${op(Ev)}^{2}}`], Math.sqrt(nn(Eh) ** 2 + nn(Ev) ** 2), vt(ctx, poly.E), UF, true)));
    if (tiltedWater && poly.Ev < -EPS) body += upwardGiven(names);
    body += totalAngle(ctx, names, poly, Ev, Eh);
  }
  body += wallForceNote(ctx, names, poly);
  if (ctx.explain) {
    body += why(L('Warum ist die Kraft geneigt?', 'Why is the force inclined?'), [
      kind === 'passive'
        ? L('Beim Erdwiderstand wird der Boden vor der Wand nach oben geschoben; die Wandreibung wirkt deshalb in die andere Richtung, δ<sub>p</sub> ist negativ.', 'For passive resistance the soil in front of the wall is pushed upwards; wall friction therefore acts in the other direction, δ<sub>p</sub> is negative.')
        : kind === 'atRest'
          ? L('Beim Ruhedruck bewegt sich nichts: Es gibt keine Wandreibung, δ = 0. Nur eine geneigte Wand (α) neigt die Kraft.', 'At rest nothing moves: there is no wall friction, δ = 0. Only an inclined wall (α) inclines the force.')
          : Math.abs(ratio) <= EPS
            ? L('Ohne Wandreibung steht die Kraft senkrecht auf der Wand. Ist die Wand geneigt (α), ist es auch die Kraft.', 'Without wall friction the force is perpendicular to the wall. If the wall is inclined (α), so is the force.')
            : heelPlane(ctx)
              ? heelWhy()
              : L('Der Erdkeil rutscht hinter der Wand nach unten und reibt dabei an der Wand. Darum ist die Erddruckkraft um den Wandreibungswinkel δ geneigt.', 'The soil wedge slides down behind the wall and rubs against it. This is why the earth pressure force is inclined by the wall friction angle δ.'),
      L('Mit der Wandneigung α ist der Winkel gegen die Waagrechte θ = δ − α. Die Resultierende ist E = E<sub>h</sub> / cos θ, ihr senkrechter Anteil E<sub>v</sub> = E · sin θ.', 'With the wall inclination α the angle to the horizontal is θ = δ − α. The resultant is E = E<sub>h</sub> / cos θ, its vertical component E<sub>v</sub> = E · sin θ.'),
    ]);
  }
  const html = step(++ctx.n, polygonTitle(kind), polygonSub(ctx, names, L('Neigung und Zerlegung der Resultierenden', 'inclination and resolution of the resultant')), body);
  return withSketch(html, ctx.sketch, 'polygon', sketchData);
}

// Schichten mit verschiedenen Wandreibungswinkeln: jede Teilkraft mit ihrem eigenen δ_i zerlegen,
// E_v = Σ E_h,i · tan(δ_i − α) (earth-pressure.js, Poly.items), dann E = √(E_h² + E_v²)
function layeredPolygonStep(ctx, kind, poly, names, intro, sketchData) {
  const UF = U.f();
  const ratio = poly.deltaRatio;
  const aText = trimmed(finite(poly.alpha) ? poly.alpha : 0, 3);
  const vTag = { active: 'av', passive: 'pv', atRest: '0v' }[kind];
  // δ gehört zur Bodenschicht (Nummer), nicht zur Teilschicht: einmal je Schicht, auch wenn das GWS sie teilt. Wo der
  // Mindesterddruck gilt, ist es δ_min, für alle Schichten gleich
  const dKey = (item) => (item.min ? 'min' : item.nr);
  const someMin = poly.items.some((item) => item.min);
  const dSym = (item) => (item.min ? '\\delta_{\\min}' : kind === 'passive' ? `\\delta_{p,${item.nr}}` : `\\delta_{${item.nr}}`);
  let body = intro;
  body += note(someMin
    ? L('Die Teilkräfte haben verschiedene Wandreibungswinkel δ<sub>i</sub>. Jede wird mit ihrem eigenen Winkel zerlegt.', 'The partial forces have different wall friction angles δ<sub>i</sub>. Each is resolved with its own angle.')
    : L('Die Schichten haben verschiedene Reibungswinkel und damit verschiedene Wandreibungswinkel δ<sub>i</sub>. Jede Teilkraft wird mit ihrem eigenen Winkel zerlegt.',
      'The layers have different friction angles and therefore different wall friction angles δ<sub>i</sub>. Each partial force is resolved with its own angle.'));
  const shownDelta = new Set();
  for (const item of poly.items) {
    if (shownDelta.has(dKey(item))) continue;
    shownDelta.add(dKey(item));
    const P = it(item.phi);
    const pieces = poly.items.filter((o) => dKey(o) === dKey(item));
    const forParts = pieces.length > 1 || item.min || item.piece ? `\\allowbreak \\text{(${L('für', 'for')} ${pieces.map((o) => partLabel(o)).join(L(' und ', ' and '))})}` : '';
    body += eq(`${chain(dSym(item), [`${kind === 'passive' ? '-\\dfrac{1}{3}' : ratioTex(ratio)} \\cdot ${dg(P)}`], (kind === 'passive' ? -1 / 3 : ratio) * nn(P), pt(ctx, item.delta), '^{\\circ}')}${forParts}`);
  }
  const terms = [];
  for (const item of poly.items) {
    const label = partLabel(item);
    const dText = pt(ctx, item.delta);
    const Eh = vt(ctx, item.Eh);
    const Ev = st(ctx, item.Ev); // Zwischenwert
    const hSym = ESym(tagOf(kind, item));
    const vSym = `E_{\\text{${vTag}${label}}}`;
    body += sk('Ev', eq(chain(vSym, [`${hSym} \\cdot \\tan(${dSym(item)} - ${names.alpha})`, `${Eh} \\cdot \\tan(${dg(dText)} - ${dop(aText)})`], nn(Eh) * tand(nn(dText) - nn(aText)), Ev, UF)));
    terms.push({ vSym, Ev });
  }
  const tiltedWater = waterTilted(poly);
  const Evt = vt(ctx, poly.Ev);
  const Evs = tiltedWater ? st(ctx, poly.Evw) : Evt; // Bodenanteil: Zwischenwert, wenn W_v noch dazukommt
  const sumLine = (html) => (tiltedWater ? sk('Evs', eq(html)) : sk('Ev', res(html)));
  body += sumLine(chain(names.Vsoil, [terms.map((t) => t.vSym).join(' + '), terms.map((t, i) => (i ? op(t.Ev) : t.Ev)).join(' + ')], terms.reduce((s, t) => s + nn(t.Ev), 0), Evs, UF, !tiltedWater));
  if (tiltedWater) body += waterVertical(ctx, names, poly, Evs, aText);
  if (poly.Ev < -EPS) body += upwardGiven(names);
  const withWater = !!poly.withWater;
  const Eh = vt(ctx, poly.Eh);
  if (withWater) {
    body += sk('Eh W', eq(chain(names.tot, [`${names.h} + W`, `${vt(ctx, poly.Ehw)} + ${op(vt(ctx, poly.Ewater))}`], nn(vt(ctx, poly.Ehw)) + nn(vt(ctx, poly.Ewater)), Eh, UF)));
  }
  const hName = withWater ? names.tot : names.h;
  body += sk('E', res(chain(names.R, [`\\sqrt{${hName}^{2} + ${names.V}^{2}}`, `\\sqrt{${op(Eh)}^{2} + ${op(Evt)}^{2}}`], Math.sqrt(nn(Eh) ** 2 + nn(Evt) ** 2), vt(ctx, poly.E), UF, true)));
  const Ehw = vt(ctx, poly.Ehw);
  if (nn(Ehw) > 0) {
    body += sk('theta', eq(chain(names.theta, [`\\arctan\\dfrac{${names.Vsoil}}{${names.h}}`, `\\arctan\\dfrac{${Evs}}{${Ehw}}`], (Math.atan(nn(Evs) / nn(Ehw)) * 180) / Math.PI, at(ctx, poly.theta), '^{\\circ}')));
  }
  if (withWater) body += totalAngle(ctx, names, poly, Evt, Eh);
  body += wallForceNote(ctx, names, poly);
  if (ctx.explain) {
    body += why(L('Warum je Schicht?', 'Why layer by layer?'), [
      ...(kind === 'active' && heelPlane(ctx) && Math.abs(ratio) > EPS ? [heelWhy()] : []),
      L('Die Wandreibung hängt vom Reibungswinkel der Schicht ab: δ<sub>i</sub> = δ/φ · φ<sub>i</sub>' + (someMin ? `; beim Mindesterddruck ist es der Ersatzreibungswinkel φ<sub>min</sub> = ${MIN_PHI}°` : '') + '. Jede Teilkraft E<sub>h,i</sub> ist deshalb um ihren eigenen Winkel θ<sub>i</sub> = δ<sub>i</sub> − α geneigt.',
        'The wall friction depends on the friction angle of the layer: δ<sub>i</sub> = δ/φ · φ<sub>i</sub>' + (someMin ? `; for the minimum earth pressure it is the equivalent friction angle φ<sub>min</sub> = ${MIN_PHI}°` : '') + '. Each partial force E<sub>h,i</sub> is therefore inclined by its own angle θ<sub>i</sub> = δ<sub>i</sub> − α.'),
      tiltedWater
        ? L(`Die senkrechten Anteile E<sub>h,i</sub> · tan θ<sub>i</sub> werden addiert, dazu der senkrechte Anteil W<sub>v</sub> des Wasserdrucks. ${names.thetaHtml} ist die Neigung des Bodenanteils allein, ${names.thetaAllHtml} die der Resultierenden aus Boden und Wasser.`,
          `The vertical components E<sub>h,i</sub> · tan θ<sub>i</sub> are added, plus the vertical component W<sub>v</sub> of the water pressure. ${names.thetaHtml} is the inclination of the soil part alone, ${names.thetaAllHtml} that of the resultant of soil and water.`)
        : withWater
        ? L(`Die senkrechten Anteile E<sub>h,i</sub> · tan θ<sub>i</sub> werden addiert. ${names.thetaHtml} ist die Neigung des Bodenanteils allein; mit dem waagrechten Wasserdruck ist die Resultierende flacher (${names.thetaAllHtml}).`,
          `The vertical components E<sub>h,i</sub> · tan θ<sub>i</sub> are added. ${names.thetaHtml} is the inclination of the soil part alone; with the horizontal water pressure the resultant is flatter (${names.thetaAllHtml}).`)
        : L('Die senkrechten Anteile E<sub>h,i</sub> · tan θ<sub>i</sub> werden addiert; die Resultierende folgt aus der waagrechten und der senkrechten Summe. θ ist ihre Neigung gegen die Waagrechte.',
          'The vertical components E<sub>h,i</sub> · tan θ<sub>i</sub> are added; the resultant follows from the horizontal and the vertical sum. θ is its inclination to the horizontal.'),
    ]);
  }
  const html = step(++ctx.n, polygonTitle(kind), polygonSub(ctx, names, L('Neigung und Zerlegung je Schicht', 'inclination and resolution layer by layer')), body);
  return withSketch(html, ctx.sketch, 'polygon', sketchData);
}

// ---------------------------------------------------------------- E_ph / E_ah

function ratioStep(ctx, ratio) {
  const W = words();
  const poly = ctx.ep.polygon && ctx.ep.polygon.active;
  const water = !!(poly && poly.withWater);
  const den = water ? `E_{\\text{ah,${W.tot}}}` : 'E_{\\text{ah}}';
  const denHtml = water ? `E<sub>ah,${W.tot}</sub>` : 'E<sub>ah</sub>';
  const Eph = vt(ctx, ratio.Eph);
  const Eah = vt(ctx, ratio.Eah);
  // so viele Stellen, dass Zahl und Urteil zusammenpassen (keine „1.35 < 1.35“)
  const shown = verdictTexts(ratio.value, ratio.required, !!ratio.ok, Math.max(2, ctx.d), 'ge', 'exact');
  const value = shown.value;
  const req = shown.limit;
  const ok = !!ratio.ok;
  let body = note(L('Der Erdwiderstand vor der Wand muss den aktiven Erddruck mit Reserve übertreffen.', 'The passive resistance in front of the wall must exceed the active earth pressure with a reserve.'));
  if (water) {
    body += given(L(`Auf der aktiven Seite zählt der Wasserdruck mit: ${denHtml} = E<sub>ah</sub> + W = ${htmlNum(Eah)} kN/m.`, `On the active side the water pressure is included: ${denHtml} = E<sub>ah</sub> + W = ${htmlNum(Eah)} kN/m.`));
  }
  body += sk('Eph Eah', res(`\\dfrac{E_{\\text{ph}}}{${den}} = \\dfrac{${Eph}}{${Eah}} ${relation(nn(Eph) / nn(Eah), value)} {${underlined(value)} ${ok ? '\\ge' : '<'} ${req}${checkMark(ok)}}`), Boolean(ok));
  body += note(ok
    ? L('Der Erdwiderstand reicht: Das erforderliche Verhältnis ist eingehalten.', 'The passive resistance is sufficient: the required ratio is met.')
    : L('Der Erdwiderstand reicht nicht: Das erforderliche Verhältnis ist nicht eingehalten.', 'The passive resistance is not sufficient: the required ratio is not met.'));
  if (ctx.explain) {
    body += why(L('Warum eine Reserve?', 'Why a reserve?'), [
      L(`Der Erdwiderstand ist erst bei einer grossen Verschiebung der Wand voll geweckt. Damit die Wand ruhig steht, muss er den aktiven Erddruck deutlich übertreffen: verlangt ist E<sub>ph</sub> / ${denHtml} ≥ ${req}.`,
        `The passive resistance is fully mobilised only after a large displacement of the wall. For the wall to stay put it must clearly exceed the active earth pressure: required is E<sub>ph</sub> / ${denHtml} ≥ ${req}.`),
    ]);
  }
  const html = step(++ctx.n, L('Nachweis Erdwiderstand', 'Check of passive resistance'), `E<sub>ph</sub> / ${denHtml} ≥ ${req}`, body);
  return withSketch(html, ctx.sketch, 'ratio', { ep: ctx.ep, model: ctx.model, decimals: ctx.d, shown: { value, req } });
}

// ---------------------------------------------------------------- Lösungswege der anderen Bereiche

// Ruft sheetSolution / wallSolution auf. Wirft sie oder bleibt sie leer, steht ein kurzer Hinweis da.
// → { html, steps }
export function foreignSolution(fn, area) {
  const texts = area === 'wall'
    ? {
      failed: L('Der Lösungsweg der Stützmauer liess sich nicht erstellen.', 'The worked solution for the retaining wall could not be created.'),
      empty: L('Für die Stützmauer ist kein Lösungsweg verfügbar; die Ergebnisse stehen oben in der Tabelle.', 'No worked solution is available for the retaining wall; the results are shown in the table above.'),
    }
    : {
      failed: L('Der Lösungsweg der Spundwand liess sich nicht erstellen.', 'The worked solution for the sheet pile wall could not be created.'),
      empty: L('Für die Spundwand ist kein Lösungsweg verfügbar; die Ergebnisse stehen oben in der Tabelle.', 'No worked solution is available for the sheet pile wall; the results are shown in the table above.'),
    };
  let out;
  try {
    out = fn();
  } catch {
    return { html: `<div class="sol-error">${texts.failed}</div>`, steps: 0 };
  }
  const html = typeof out === 'string' ? out : out && typeof out.html === 'string' ? out.html : '';
  if (!html.trim()) return { html: blocked(texts.empty), steps: 0 };
  const steps = out && Number.isInteger(out.steps) && out.steps >= 0 ? out.steps : 0;
  return { html, steps };
}

// ---------------------------------------------------------------- Einstieg

// GWS an oder unter der Sohle, aber über dem Wandfuss: kein Schritt „Wasserdruck“, ein Satz sagt warum
function balancedWater(ctx) {
  const { ep } = ctx;
  if (ctx.area === 'wall' || !ep.water || !(Number(ep.T) > EPS) || (ep.water.parts || []).length) return '';
  return given(L(`Wasserdruck: Der Grundwasserspiegel (z<sub>GWS</sub> = ${htmlNum(lt(ctx, ep.water.gws))} m) liegt nicht über der Sohle (H = ${htmlNum(lt(ctx, ep.H))} m). Das Wasser drückt von beiden Seiten gleich stark auf die Wand und hebt sich auf, W = 0.`,
    `Water pressure: the groundwater level (z<sub>GWL</sub> = ${htmlNum(lt(ctx, ep.water.gws))} m) is not above the excavation level (H = ${htmlNum(lt(ctx, ep.H))} m). The water presses equally on both sides of the wall and cancels out, W = 0.`));
}

function earthSteps(ctx) {
  const ep = ctx.ep;
  const blocks = [];
  const mainKind = ep.atRest ? 'atRest' : 'active';
  const main = ep[mainKind];
  const list = (side) => (side && Array.isArray(side.parts) ? side.parts : []);
  // Abschnitte: [Schlüssel, Titel oder '', Schritte]. Zwischentitel (solution-parts.js) bei Erddruck/Ruhedruck nur,
  // wenn sie wirklich gliedern (mindestens zwei Abschnitte); im Modus Stützmauer (ctx.wallParts) vor jeder Gruppe –
  // solution-wall.js ordnet die Erddruck-Schritte nach „Abmessungen“ ein.
  const sections = [];
  const polygon = ep.polygon || {};
  // Stützmauer: nur das Krafteck des Erddrucks und nur, wenn es etwas zu zerlegen gibt – die Nachweise brauchen nur die
  // waagrechten Anteile, der Schritt sagt das (wallForceNote). Er steht ohne eigenen Abschnitt am Schluss von „Erddruck“,
  // mit Wasserdruck nach dessen Schritt (die Resultierende enthält W)
  const atWall = ctx.area === 'wall';
  const hasWater = Boolean(ep.water && list(ep.water).length);
  const wallForce = () => (atWall && polygon[mainKind] && main && Math.abs(polygon[mainKind].Ev) > 1e-6 ? [polygonStep(ctx, mainKind, polygon[mainKind], main)] : []);
  if (list(main).length) sections.push(['earth', mainKind === 'atRest' ? L('Ruhedruck', 'Earth pressure at rest') : '', [...sideSteps(ctx, mainKind, main), ...(hasWater ? [] : wallForce())]]);
  if (list(ep.passive).length) sections.push(['passive', '', sideSteps(ctx, 'passive', ep.passive)]);
  if (hasWater) sections.push(['water', '', [waterStep(ctx, ep.water), ...wallForce()]]);
  const forces = [];
  if (!atWall && polygon[mainKind] && main) forces.push(polygonStep(ctx, mainKind, polygon[mainKind], main));
  if (!atWall && polygon.passive && ep.passive) forces.push(polygonStep(ctx, 'passive', polygon.passive, ep.passive));
  if (forces.length) sections.push(['polygon', L('Resultierende und Zerlegung', 'Resultants and components'), forces]);
  if (ep.ratio && finite(ep.ratio.value) && ctx.area !== 'wall') sections.push(['check', '', [ratioStep(ctx, ep.ratio)]]);
  const titled = ctx.wallParts ? true : ctx.area !== 'wall' && sections.length > 1;
  for (const [key, title, steps] of sections) {
    if (titled) blocks.push(partHead(key, title || undefined));
    blocks.push(...steps);
  }
  return blocks;
}

// renderSolution(model, ep, extra, { mode, decimals, lang }) → HTML-String (siehe Kopf)
export function roundingNote(d) {
  const text = d === 1
    ? L('Ergebnisse mit 1 Nachkommastelle wie in den Tabellen; Zwischenwerte des Erddrucks (Spannungen, Ordinaten, Teilkräfte) mit drei gültigen Ziffern, damit sich die Rechnung nachvollziehen lässt.', 'Results with 1 decimal place as in the tables; intermediate earth pressure values (stresses, ordinates, partial forces) with three significant digits so that the calculation can be followed.')
    : L('Ergebnisse ohne Nachkommastellen wie in den Tabellen; Zwischenwerte des Erddrucks (Spannungen, Ordinaten, Teilkräfte) mit drei gültigen Ziffern, damit sich die Rechnung nachvollziehen lässt.', 'Results without decimal places as in the tables; intermediate earth pressure values (stresses, ordinates, partial forces) with three significant digits so that the calculation can be followed.');
  return `<p class="gb-muted sol-rounding">${text}</p>`;
}

// Knöpfe „Skizze“ (app.js nach dem Aufbau)
export { bindSketches, drawSketch } from './solution-sketch.js';

// Stufe „Erklärt“: dazu je Schritt die Box „Begriffe“ (js/terms.js) – „Übersicht“ und „Prüfung“ bleiben, wie sie sind
export function renderSolution(model, ep, extra = {}, opts = {}) {
  const html = solutionHtml(model, ep, extra, opts);
  if (!opts || opts.mode !== 'explain' || !html) return html;
  const area = ep && MODES_OF_EP.includes(ep.mode) ? ep.mode : model && model.mode;
  return withTerms(html, termsFor(area === (model && model.mode) ? termArea(model) : area));
}

function solutionHtml(model, ep, extra, opts) {
  if (!model || !ep || typeof ep !== 'object') return '';
  const options = opts && typeof opts === 'object' ? opts : {};
  const more = extra && typeof extra === 'object' ? extra : {};
  if (!ep.ok) return blocked(L('Der Lösungsweg erscheint, sobald die Eingaben vollständig sind.', 'The worked solution appears as soon as the input is complete.'));
  const ctx = makeContext(model, ep, options);
  if (ctx.area === 'sheetPile') {
    return foreignSolution(() => AREA_SOLUTIONS.sheet(model, ep, more.sheetPile, { mode: ctx.mode, decimals: ctx.d, start: 1, sketch: ctx.sketch }), 'sheet').html;
  }
  if (ctx.area === 'wall') {
    // Stützmauer: Schritt 1 „Abmessungen und Kippachse“, dann die Erddruck-Schritte (mit
    // Abschnittstiteln), dann Gewichte, Momente und Nachweise – wallSolution fügt die Erddruck-Schritte nach Schritt 1 ein
    ctx.wallParts = true;
    ctx.wall = more.wall; // Kippachse und Angriffspunkte für den Satz zu E_av (wallForceNote)
    let earthCount = 0;
    const earth = (start) => {
      ctx.n = start - 1;
      const list = earthSteps(ctx);
      earthCount = ctx.n - (start - 1);
      return { html: list.join(''), steps: earthCount };
    };
    const wall = foreignSolution(() => AREA_SOLUTIONS.wall(model, ep, more.wall, { mode: ctx.mode, decimals: ctx.d, start: 1, sketch: ctx.sketch, earth }), 'wall');
    ctx.n = wall.steps;
    // Wenige Stellen: Endwerte wie in Kopf und Tabellen, Zwischenwerte mit drei gültigen Ziffern (Prüfrunde 3, M7)
    return (ctx.d < 2 && earthCount ? roundingNote(ctx.d) : '') + wall.html;
  }
  const blocks = earthSteps(ctx);
  // Wenige Stellen: Endwerte wie in Kopf und Tabellen, Zwischenwerte mit drei gültigen Ziffern (Prüfrunde 3, M7)
  if (ctx.d < 2 && blocks.length) blocks.unshift(roundingNote(ctx.d));
  if (!blocks.length) return blocked(L('Kein Erddruck: Die Schichten ergeben keine Kraft.', 'No earth pressure: the layers give no force.'));
  return blocks.join('');
}
