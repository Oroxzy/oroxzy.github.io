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
//             e = K·σ_v, Kohäsion (Netto-Ordinaten, Druckbeginn t0 nur bei 0 < t0 < h), Mindesterddruck (φ = 40°),
//             Kraft als Rechteck + Dreieck und ihre Tiefe; Summe und Lage; dann Erdwiderstand (K_ph mit δ_p = −φ/3),
//             Wasserdruck (netto), Kräfteparallelogramme und E_ph / E_ah
//   atRest    wie earth mit K0 = 1 − sin φ, ohne Kohäsion und ohne passive Seite
//   sheetPile nur sheetSolution(…) aus solution-sheet.js
//   wall      die Erddruck-Schritte (ohne E_ph / E_ah, wie die Ergebniskarte), danach wallSolution(…) aus
//             solution-wall.js; die Nummern laufen durch
// Meldungen aus ep.errors / ep.warnings zeigt die Oberfläche; hier steht nur, was zum Rechenweg gehört.
//
// Zahlen: Ergebnisse (kN/m², kN/m, Tiefen) mit `decimals` Stellen, Höhen und Eingaben ohne Informationsverlust,
// Beiwerte K mit 3 Stellen (so rechnet earth-pressure.js), Winkel mit max(2, decimals) Stellen, Zwischenwerte der
// Coulomb-Formel mit 4 Stellen. Jede Zeile „… = Rechnung (=|≈) Wert“ rechnet relation() mit den gezeigten Zahlen
// nach: geht der gezeigte Wert damit nicht genau auf, steht „≈“.
import { L } from './i18n.js';
import { fixed, length } from '../shared/format.js';
import { step, eq, res, note, given, why, underlined, unit, relation, checkMark } from '../shared/steps.js';
import { sheetSolution } from './solution-sheet.js';
import { wallSolution } from './solution-wall.js';
import { verdictTexts } from './verdict.js';
import { sketchOptions, withSketch } from './solution-sketch.js';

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
// Nachkommastellen für `sig` gültige Ziffern (0.000005076 braucht 9 für 4 Ziffern)
export function sigDecimals(value, sig) {
  if (!finite(value) || Math.abs(value) < 1e-12) return 0;
  return Math.min(12, Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(value)))));
}
const vt = (ctx, v) => fixed(v, ctx.d); // Endwert: kN/m², kN/m, Tiefe – wie Kopf und Karte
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
const st = (ctx, v) => stepText(v, ctx.d);
const lt = (ctx, v) => length(v, ctx.d); // Höhe aus der Eingabe (3.425 bleibt 3.425)
const kt = (v) => fixed(v, 3); // Beiwert K
const at = (ctx, v) => trimmed(v, ctx.mid); // Winkel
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
function chain(lhs, steps, calc, value, u = '', final = false) {
  const shown = final ? underlined(`${value}${u}`) : `${value}${u}`;
  if (!steps.length) return `${lhs} = ${shown}`;
  return `${lhs} = ${steps.join(' = ')} ${relation(calc, value)} ${shown}`;
}

// Wörter in Formeln (Indizes)
function words() {
  return {
    top: L('oben', 'top'),
    bottom: L('unten', 'bottom'),
    net: L('netto', 'net'),
    rect: L('Rechteck', 'rect'),
    tri: L('Dreieck', 'tri'),
    p: L('Druck', 'p'),
    tot: L('ges', 'tot'),
    soil: L('Boden', 'soil'),
    sole: L('Sohle', 'base'),
    gws: L('GWS', 'GWL'),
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
const kSym = (kind, nr) => (kind === 'atRest' ? `K_{0,${nr}}` : `K_{\\text{${SIDE_SUB[kind]}},${nr}}`);
const kMinSym = (nr) => `K_{\\text{ah,min},${nr}}`;
const eSym = (tag, pos) => `e_{\\text{${tag},${pos}}}`;
const eNetSym = (W, tag, pos) => `e^{\\text{${W.net}}}_{\\text{${tag},${pos}}}`;
const ESym = (tag, extra = '') => `E_{\\text{${tag}${extra ? `,${extra}` : ''}}}`;
const ENetSym = (W, tag) => `E^{\\text{${W.net}}}_{\\text{${tag}}}`;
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
  };
}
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

const KAH_FORMULA = '\\dfrac{\\cos^{2}(\\varphi - \\alpha)}{\\cos^{2}\\alpha \\cdot \\left(1 + \\sqrt{\\dfrac{\\sin(\\varphi + \\delta) \\cdot \\sin(\\varphi - \\beta)}{\\cos(\\delta + \\alpha) \\cdot \\cos(\\alpha - \\beta)}}\\right)^{2}}';
const KPH_FORMULA = '\\dfrac{\\cos^{2}(\\varphi + \\alpha)}{\\cos^{2}\\alpha \\cdot \\left(1 - \\sqrt{\\dfrac{\\sin(\\varphi + \\delta_{p}^{*}) \\cdot \\sin(\\varphi + \\beta)}{\\cos(\\delta_{p}^{*} - \\alpha) \\cdot \\cos(\\beta - \\alpha)}}\\right)^{2}}';

// Formel mit eingesetzten Winkeln; α mit umgekehrtem Vorzeichen ist markiert (css/solution.css [data-flip])
function coulombSubstituted(ctx, passive, phi, aF, beta, delta) {
  const P = dop(it(phi));
  const A = Math.abs(aF) > EPS ? `\\htmlData{flip=1}{${dop(at(ctx, aF))}}` : dop('0');
  const B = dop(it(beta));
  const D = dop(at(ctx, delta));
  if (passive) {
    return `\\dfrac{\\cos^{2}(${P} + ${A})}{\\cos^{2}(${A}) \\cdot \\left(1 - \\sqrt{\\dfrac{\\sin(${P} + ${D}) \\cdot \\sin(${P} + ${B})}{\\cos(${D} - ${A}) \\cdot \\cos(${B} - ${A})}}\\right)^{2}}`;
  }
  return `\\dfrac{\\cos^{2}(${P} - ${A})}{\\cos^{2}(${A}) \\cdot \\left(1 + \\sqrt{\\dfrac{\\sin(${P} + ${D}) \\cdot \\sin(${P} - ${B})}{\\cos(${D} + ${A}) \\cdot \\cos(${A} - ${B})}}\\right)^{2}}`;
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

// Hinweis zum Vorzeichen von α in der Formel
function flipGiven(alpha, symbol) {
  if (Math.abs(alpha) <= EPS) return '';
  const a = htmlNum(trimmed(alpha, 3));
  const f = htmlNum(trimmed(-alpha, 3));
  return given(L(
    `Die Formel zählt die Wandneigung andersherum: eingesetzt wird ${symbol} = −(${a}°) = ${f}° (gelb markiert).`,
    `The formula counts the wall inclination the other way round: ${symbol} = −(${a}°) = ${f}° is used (marked in yellow).`,
  ));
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
  let body = note(L('Der Beiwert K<sub>ah</sub> rechnet den senkrechten Bodendruck in den waagrechten Erddruck um.', 'The coefficient K<sub>ah</sub> converts the vertical soil pressure into the horizontal earth pressure.'));
  // Stützmauer mit Ferse: Erddruck auf der lotrechten Ebene durch das Fersenende (retaining-wall.js wallPressurePlane)
  const plane = ctx.area === 'wall' && ctx.ep && ctx.ep.plane && ctx.ep.plane.heel ? ctx.ep.plane : null;
  if (plane && side.parts[0] && part.layerId === side.parts[0].layerId) {
    const raise = Math.abs(plane.raise) > EPS;
    const dh = htmlNum(lt(ctx, plane.raise));
    const z0 = htmlNum(lt(ctx, -plane.raise));
    body += given(raise
      ? L(`Stützmauer: Der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (α = 0°). Sie reicht bis zum Gelände, Δh = b′·tan β = ${dh} m über OK Gelände an der Wand; Schicht ${nr} beginnt deshalb bei z = ${z0} m.`,
        `Retaining wall: the earth pressure acts on the vertical plane through the heel end (α = 0°). It reaches up to the ground surface, Δh = b′·tan β = ${dh} m above ground level at the wall; layer ${nr} therefore starts at z = ${z0} m.`)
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
      ? L('Die Geländeneigung β gilt nur für die oberste Schicht (Haken „Geländeneigung auch in tieferen Schichten“ aus); darunter wird mit β = 0° gerechnet.', 'The ground slope β applies to the top layer only (option “ground slope in deeper layers too” off); below it β = 0° is used.')
      : L('Die Geländeneigung β gilt auch für diese tiefere Schicht.', 'The ground slope β also applies to this deeper layer.'));
  }
  const simple = Math.abs(alpha) <= EPS && Math.abs(beta) <= EPS && Math.abs(ratio) <= EPS;
  if (simple) {
    // senkrechte Wand, waagrechtes Gelände, ohne Wandreibung: tan²(45° − φ/2)
    const P = it(phi);
    const inner = it(45 - nn(P) / 2);
    body += eq('K_{\\text{ah}} = \\tan^{2}\\left(45^{\\circ} - \\dfrac{\\varphi}{2}\\right)');
    body += res(chain(Ks, [`\\tan^{2}\\left(45^{\\circ} - \\dfrac{${dg(P)}}{2}\\right)`, `\\tan^{2}(${dg(inner)})`], tand(nn(inner)) ** 2, kt(part.K), '', true));
    if (ctx.full) body += note(L('Senkrechte Wand, waagrechtes Gelände und keine Wandreibung: Die allgemeine Formel nach Coulomb wird zu tan²(45° − φ/2).', 'Vertical wall, level ground and no wall friction: the general Coulomb formula becomes tan²(45° − φ/2).'));
  } else {
    const parts = coulombParts({ phi, alpha, beta, ratio });
    if (ctx.full) body += deltaLine(ctx, ratio, phi);
    body += eq(`K_{\\text{ah}} = ${KAH_FORMULA}`);
    if (ctx.full && parts) {
      body += flipGiven(alpha, 'α');
      body += eq(`${Ks} = ${coulombSubstituted(ctx, false, phi, parts.aF, beta, parts.delta)}`);
      body += res(coulombResult(Ks, parts, false, part.K));
    } else {
      body += res(`${Ks} = ${underlined(kt(part.K))}`);
    }
  }
  // Mindesterddruck: gleiche Formel mit φ = 40° (nur bindige Schichten, wenn eingeschaltet)
  const withMin = side.parts.find((p) => p.layerId === part.layerId && finite(p.Kmin));
  if (withMin) {
    const Km = kMinSym(nr);
    if (ctx.full) {
      body += sub(L('Beiwert für den Mindesterddruck', 'Coefficient for the minimum earth pressure'));
      body += note(L(`Gleiche Formel mit dem Ersatzreibungswinkel φ = ${MIN_PHI}°.`, `Same formula with the substitute friction angle φ = ${MIN_PHI}°.`));
      const parts = coulombParts({ phi: MIN_PHI, alpha, beta, ratio });
      body += deltaLine(ctx, ratio, MIN_PHI);
      if (parts) {
        body += eq(`${Km} = ${coulombSubstituted(ctx, false, MIN_PHI, parts.aF, beta, parts.delta)}`);
        body += res(coulombResult(Km, parts, false, withMin.Kmin));
      } else {
        body += res(`${Km} = ${underlined(kt(withMin.Kmin))}`);
      }
    } else {
      body += given(L(`Mindesterddruck: gleiche Formel mit φ = ${MIN_PHI}°`, `Minimum earth pressure: same formula with φ = ${MIN_PHI}°`));
      body += res(`${Km} = ${underlined(kt(withMin.Kmin))}`);
    }
  }
  if (ctx.explain) {
    body += why(L('Warum diese Formel?', 'Why this formula?'), [
      L('Der Beiwert K<sub>ah</sub> sagt, welcher Teil des senkrechten Bodendrucks waagrecht auf die Wand wirkt. Er hängt nur von Winkeln ab: Reibungswinkel φ, Wandreibung δ, Wandneigung α und Geländeneigung β.',
        'The coefficient K<sub>ah</sub> tells which part of the vertical soil pressure acts horizontally on the wall. It depends only on angles: friction angle φ, wall friction δ, wall inclination α and ground slope β.'),
      L('Die Formel nach Coulomb beschreibt einen Erdkeil, der hinter der Wand abrutscht. Je fester der Boden (grösseres φ), desto kleiner K<sub>ah</sub>; steigt das Gelände an (β > 0), wird K<sub>ah</sub> grösser.',
        'The Coulomb formula describes a soil wedge sliding down behind the wall. The stronger the soil (larger φ), the smaller K<sub>ah</sub>; rising ground (β > 0) makes K<sub>ah</sub> larger.'),
      withMin ? L('Für bindige Schichten braucht es zusätzlich den Beiwert mit φ = 40°: Er liefert den Mindesterddruck, der trotz Kohäsion mindestens angesetzt wird.',
        'Cohesive layers also need the coefficient for φ = 40°: it gives the minimum earth pressure that is applied in spite of cohesion.') : '',
      L('Gerechnet wird mit K auf drei Nachkommastellen.', 'The calculation uses K with three decimals.'),
    ]);
  }
  return body;
}

function passiveCoefBody(ctx, part, side, first) {
  const phi = part.phi;
  const alpha = finite(part.alpha) ? part.alpha : 0;
  const beta = finite(part.beta) ? part.beta : 0;
  const Ks = kSym('passive', part.nr);
  let body = note(L('Vor der Wand wird der Boden zusammengeschoben und leistet Widerstand. Der Beiwert K<sub>ph</sub> rechnet den senkrechten Bodendruck in diesen waagrechten Erdwiderstand um.', 'In front of the wall the soil is pushed together and resists. The coefficient K<sub>ph</sub> converts the vertical soil pressure into this horizontal passive resistance.'));
  if (first && side.source === 'active') {
    body += given(L('Keine eigenen passiven Schichten: Unter der Sohle gilt das Profil der aktiven Seite.', 'No separate passive layers: below excavation level the profile of the active side applies.'));
  }
  if (first && ctx.area === 'wall' && finite(ctx.ep.T)) {
    body += given(L(`Einbindetiefe aus der Geometrie der Stützmauer: T = ${lt(ctx, ctx.ep.T)} m.`, `Embedment depth from the geometry of the retaining wall: T = ${lt(ctx, ctx.ep.T)} m.`));
  }
  body += given(`φ = ${htmlNum(it(phi))}°, α<sub>p</sub> = ${htmlNum(it(alpha))}°, β<sub>p</sub> = ${htmlNum(it(beta))}°, δ<sub>p</sub>/φ = −1/3`);
  const parts = coulombParts({ passive: true, phi, alpha, beta, ratio: 1 / 3 });
  if (ctx.full) {
    const P = it(phi);
    body += eq(chain('\\delta_{p}', ['-\\dfrac{\\varphi}{3}', `-\\dfrac{${dg(P)}}{3}`], -nn(P) / 3, at(ctx, -phi / 3), '^{\\circ}'));
    body += eq(`\\delta_{p}^{*} = \\left|\\delta_{p}\\right| = ${dg(at(ctx, phi / 3))}`);
  }
  body += eq(`K_{\\text{ph}} = ${KPH_FORMULA}`);
  if (ctx.full && parts) {
    body += flipGiven(alpha, 'α<sub>p</sub>');
    body += eq(`${Ks} = ${coulombSubstituted(ctx, true, phi, parts.aF, beta, parts.delta)}`);
    body += res(coulombResult(Ks, parts, true, part.K));
  } else {
    body += res(`${Ks} = ${underlined(kt(part.K))}`);
  }
  if (ctx.explain) {
    body += why(L('Warum ist K<sub>ph</sub> so gross?', 'Why is K<sub>ph</sub> so large?'), [
      L('Beim Erdwiderstand drückt die Wand gegen den Boden. Der Boden muss dafür einen grossen Erdkeil nach oben schieben – deshalb ist K<sub>ph</sub> viel grösser als 1.',
        'For passive resistance the wall pushes against the soil. The soil has to push a large wedge upwards – this is why K<sub>ph</sub> is much larger than 1.'),
      L('Die Wandreibung wirkt hier in die andere Richtung: δ<sub>p</sub> = −φ/3. In die Formel kommt ihr Betrag δ<sub>p</sub>*; α und β sind die Neigungen der passiven Seite.',
        'Wall friction acts in the other direction here: δ<sub>p</sub> = −φ/3. The formula uses its magnitude δ<sub>p</sub>*; α and β are the inclinations of the passive side.'),
    ]);
  }
  return body;
}

function atRestCoefBody(ctx, part) {
  const P = it(part.phi);
  let body = note(L('Beim Ruhedruck bewegt sich die Wand nicht. Der Beiwert K<sub>0</sub> hängt nur vom Reibungswinkel φ ab.', 'For earth pressure at rest the wall does not move. The coefficient K<sub>0</sub> depends only on the friction angle φ.'));
  body += given(`φ = ${htmlNum(P)}°`);
  body += eq('K_{0} = 1 - \\sin\\varphi');
  body += res(chain(kSym('atRest', part.nr), [`1 - \\sin(${dg(P)})`], 1 - sind(nn(P)), kt(part.K), '', true));
  if (ctx.explain) {
    body += why(L('Wann gilt der Ruhedruck?', 'When does earth pressure at rest apply?'), [
      L('Bei einer steifen Wand, die sich nicht verschiebt (z. B. eine Kellerwand), bleibt der Boden in Ruhe. Der Druck ist dann grösser als der aktive Erddruck.',
        'With a stiff wall that does not move (e.g. a basement wall) the soil stays at rest. The pressure is then larger than the active earth pressure.'),
      L('K<sub>0</sub> = 1 − sin φ gilt für eine senkrechte Wand und waagrechtes Gelände. Kohäsion wird beim Ruhedruck nicht angesetzt.',
        'K<sub>0</sub> = 1 − sin φ applies to a vertical wall and level ground. Cohesion is not applied for earth pressure at rest.'),
    ]);
  }
  return body;
}

function coefStep(ctx, kind, part, side, first) {
  const nr = part.nr;
  let html;
  if (kind === 'active') {
    html = step(++ctx.n, L(`Erddruckbeiwert K<sub>ah</sub>, Schicht ${nr}`, `Earth pressure coefficient K<sub>ah</sub>, layer ${nr}`), L('nach Coulomb', 'Coulomb'), activeCoefBody(ctx, part, side));
  } else if (kind === 'passive') {
    html = step(++ctx.n, L(`Erdwiderstandsbeiwert K<sub>ph</sub>, Schicht ${nr}`, `Passive earth pressure coefficient K<sub>ph</sub>, layer ${nr}`), L('nach Coulomb', 'Coulomb'), passiveCoefBody(ctx, part, side, first));
  } else {
    html = step(++ctx.n, L(`Ruhedruckbeiwert K<sub>0</sub>, Schicht ${nr}`, `Coefficient of earth pressure at rest K<sub>0</sub>, layer ${nr}`), L('nach Jaky', 'Jaky'), atRestCoefBody(ctx, part));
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
  if (ctx.full) {
    const R = st(ctx, rect);
    const D = st(ctx, tri);
    html += eq(chain(ESym(tag, W.rect), [`${topSym} \\cdot h`, `${op(top)} \\cdot ${h}`], nn(top) * nn(h), R, UF));
    html += eq(chain(ESym(tag, W.tri), [`\\dfrac{${bottomSym} - ${topSym}}{2} \\cdot h`, `\\dfrac{${bottom} - ${op(top)}}{2} \\cdot ${h}`], ((nn(bottom) - nn(top)) / 2) * nn(h), D, UF));
    const line = chain(sym, [`${ESym(tag, W.rect)} + ${ESym(tag, W.tri)}`, `${R} + ${op(D)}`], nn(R) + nn(D), (final ? vt : st)(ctx, E), UF, final);
    html += final ? res(line) : eq(line);
  } else {
    const line = chain(sym, [`\\dfrac{${topSym} + ${bottomSym}}{2} \\cdot h`, `\\dfrac{${top} + ${op(bottom)}}{2} \\cdot ${h}`], ((nn(top) + nn(bottom)) / 2) * nn(h), (final ? vt : st)(ctx, E), UF, final);
    html += final ? res(line) : eq(line);
  }
  return html;
}

// Tiefe der Kraft einer Trapezfläche: z = z_oben + h/3 · (e_o + 2·e_u) / (e_o + e_u)
function trapezDepth(ctx, { tag, depthTop, top, bottom, topSym, bottomSym, h, z }) {
  const W = words();
  const denom = nn(top) + nn(bottom);
  if (!(Math.abs(denom) > 0)) return res(`${zSym(tag)} = ${underlined(`${vt(ctx, z)}${U.m()}`)}`);
  const calc = nn(depthTop) + (nn(h) / 3) * ((nn(top) + 2 * nn(bottom)) / denom);
  return res(chain(zSym(tag), [
    `z_{\\text{${W.top}}} + \\dfrac{h}{3} \\cdot \\dfrac{${topSym} + 2 \\cdot ${bottomSym}}{${topSym} + ${bottomSym}}`,
    `${depthTop} + \\dfrac{${h}}{3} \\cdot \\dfrac{${top} + 2 \\cdot ${op(bottom)}}{${top} + ${op(bottom)}}`,
  ], calc, vt(ctx, z), U.m(), true));
}

function partTitle(kind, part) {
  const lab = partLabel(part);
  if (kind === 'passive') return L(`Erdwiderstand, Schicht ${lab}`, `Passive earth resistance, layer ${lab}`);
  if (kind === 'atRest') return L(`Ruhedruck, Schicht ${lab}`, `Earth pressure at rest, layer ${lab}`);
  return L(`Erddruck, Schicht ${lab}`, `Active earth pressure, layer ${lab}`);
}

function partHint(ctx, part) {
  const bits = [`z = ${htmlNum(lt(ctx, part.top))} – ${htmlNum(lt(ctx, part.bottom))} m`];
  if (part.piece === 1) bits.push(L('über GWS', 'above GWL'));
  else if (part.wet) bits.push(L('unter GWS', 'below GWL'));
  if (part.continued) bits.push(L('unterste Schicht fortgesetzt', 'lowest layer continued'));
  return bits.join(' · ');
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
  if (kind === 'passive') {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in der Schicht, daraus mit K<sub>ph</sub> der Erdwiderstand e und seine Kraft.', 'Vertical stress σ<sub>v</sub> at the top and bottom of the layer, then the passive pressure e with K<sub>ph</sub> and its force.'));
    if (!prev) body += note(L('Die passive Seite beginnt an der Sohle (z = H); oben wirkt nur die Auflast an der Sohle.', 'The passive side starts at excavation level (z = H); at the top only the surcharge at that level acts.'));
  } else if (kind === 'atRest') {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in der Schicht, daraus mit K<sub>0</sub> der Ruhedruck e und seine Kraft.', 'Vertical stress σ<sub>v</sub> at the top and bottom of the layer, then the pressure at rest e with K<sub>0</sub> and its force.'));
  } else {
    body += note(L('Senkrechte Spannung σ<sub>v</sub> oben und unten in der Schicht, daraus mit K<sub>ah</sub> der Erddruck e und seine Kraft.', 'Vertical stress σ<sub>v</sub> at the top and bottom of the layer, then the earth pressure e with K<sub>ah</sub> and its force.'));
  }
  body += given(`h = ${h} m, γ = ${htmlNum(it(part.gamma))} kN/m³${c > 0 ? `, c = ${htmlNum(it(c))} kN/m²` : ''}`);
  if (part.wet) {
    body += eq(chain("\\gamma'", ['\\gamma - \\gamma_{w}', `${it(part.gamma)} - 10`], nn(it(part.gamma)) - 10, gEff, U.g()));
  }

  // Spannungen und Ordinaten
  if (ctx.full) body += sub(L('Spannung und Druck', 'Stress and pressure'));
  const svTopSym = `\\sigma_{\\text{v,${W.top}}}`;
  const svBottomSym = `\\sigma_{\\text{v,${W.bottom}}}`;
  const svTop = st(ctx, part.sv);
  const svBottom = st(ctx, part.sv + part.gammaEff * part.h);
  if (ctx.full) {
    const start = kind === 'passive' ? ep.pSole : ep.q;
    if (!prev && finite(start) && Math.abs(part.sv - start) < 1e-6) {
      body += eq(`${svTopSym} = ${kind === 'passive' ? `p_{\\text{${W.sole}}}` : 'q'} = ${svTop}${UP}`);
    } else if (prev) {
      body += eq(`${svTopSym} = ${svTop}${UP}\\quad \\text{(${L(`wie unten in Schicht ${partLabel(prev)}`, `as at the bottom of layer ${partLabel(prev)}`)})}`);
    } else {
      body += eq(`${svTopSym} = ${svTop}${UP}`);
    }
    body += eq(chain(svBottomSym, [`${svTopSym} + ${gammaSym} \\cdot h`, `${op(svTop)} + ${gEff} \\cdot ${h}`], nn(svTop) + nn(gEff) * nn(h), svBottom, UP));
  }
  const eT = st(ctx, part.eTop);
  const eB = st(ctx, part.eBottom);
  const eTopSym = eSym(tag, W.top);
  const eBottomSym = eSym(tag, W.bottom);
  body += eq(chain(eTopSym, [`${Ks} \\cdot ${svTopSym}`, `${K} \\cdot ${op(svTop)}`], nn(K) * nn(svTop), eT, UP));
  body += eq(chain(eBottomSym, [`${Ks} \\cdot ${svBottomSym}`, `${K} \\cdot ${op(svBottom)}`], nn(K) * nn(svBottom), eB, UP));

  const whyParts = [];
  if (kind !== 'atRest' && c > 0 && part.net) {
    // Kohäsion: e_c = 2·c·√K, aktiv abgezogen, passiv addiert
    if (ctx.full) body += sub(L('Kohäsion', 'Cohesion'));
    const ec = st(ctx, part.sigmaC);
    const cT = it(c);
    body += eq(chain('e_{\\text{c}}', ['2 \\cdot c \\cdot \\sqrt{K}', `2 \\cdot ${cT} \\cdot \\sqrt{${K}}`], 2 * nn(cT) * Math.sqrt(nn(K)), ec, UP));
    const sign = kind === 'passive' ? '+' : '-';
    const apply = (a, b) => (kind === 'passive' ? a + b : a - b);
    const nT = st(ctx, part.net.top);
    const nB = st(ctx, part.net.bottom);
    const nTopSym = eNetSym(W, tag, W.top);
    const nBottomSym = eNetSym(W, tag, W.bottom);
    body += eq(chain(nTopSym, [`${eTopSym} ${sign} e_{\\text{c}}`, `${eT} ${sign} ${ec}`], apply(nn(eT), nn(ec)), nT, UP));
    body += eq(chain(nBottomSym, [`${eBottomSym} ${sign} e_{\\text{c}}`, `${eB} ${sign} ${ec}`], apply(nn(eB), nn(ec)), nB, UP));
    const hasMin = kind === 'active' && part.min;
    const netFinal = !hasMin; // ohne Mindesterddruck ist die Netto-Kraft das Ergebnis der Schicht
    const netSym = netFinal ? ESym(tag) : ENetSym(W, tag);
    const net = part.net;
    let netZ = '';
    if (kind === 'active' && net.top < 0 && finite(net.t0)) {
      // Druckbeginn t0 (nur 0 < t0 < h): darüber hält die Kohäsion den Boden, darunter ein Dreieck über h_Druck
      if (ctx.full) body += sub(L('Druckbeginn', 'Start of pressure'));
      const t0 = st(ctx, net.t0);
      const hp = st(ctx, part.h - net.t0);
      body += eq(chain('t_{0}', [`\\dfrac{e_{\\text{c}} - ${eTopSym}}{${gammaSym} \\cdot ${Ks}}`, `\\dfrac{${ec} - ${op(eT)}}{${gEff} \\cdot ${K}}`], (nn(ec) - nn(eT)) / (nn(gEff) * nn(K)), t0, U.m()));
      body += eq(chain(`h_{\\text{${W.p}}}`, ['h - t_{0}', `${h} - ${t0}`], nn(h) - nn(t0), hp, U.m()));
      const line = chain(netSym, [`\\dfrac{1}{2} \\cdot ${nBottomSym} \\cdot h_{\\text{${W.p}}}`, `\\dfrac{1}{2} \\cdot ${op(nB)} \\cdot ${hp}`], 0.5 * nn(nB) * nn(hp), (netFinal ? vt : st)(ctx, net.E), UF, netFinal);
      body += netFinal ? res(line) : eq(line);
      // Vergleich: die geschlossene Formel ½·K·γ·h² − 2·c·h·√K zieht die Zugzone mit ab (ganze Netto-Fläche)
      const star = `${ESym(tag)}^{*}`;
      const starValue = ((net.top + net.bottom) / 2) * part.h;
      const starSteps = [`\\dfrac{${nTopSym} + ${nBottomSym}}{2} \\cdot h`, `\\dfrac{${nT} + ${op(nB)}}{2} \\cdot ${h}`];
      if (Math.abs(part.eTop) <= EPS) starSteps.unshift(`\\dfrac{1}{2} \\cdot ${Ks} \\cdot ${gammaSym} \\cdot h^{2} - 2 \\cdot c \\cdot h \\cdot \\sqrt{${Ks}}`);
      body += eq(chain(star, starSteps, ((nn(nT) + nn(nB)) / 2) * nn(h), st(ctx, starValue), UF));
      body += given(L(`Die Formel ½·K·γ·h² − 2·c·h·√K (mit Auflast: die ganze Netto-Fläche) zieht auch die Zugzone über t<sub>0</sub> ab und ergäbe E* = ${htmlNum(st(ctx, starValue))} kN/m. Boden kann aber nicht an der Wand ziehen: Die App setzt nur die Druckfläche unter t<sub>0</sub> an (grösser, auf der sicheren Seite).`,
        `The formula ½·K·γ·h² − 2·c·h·√K (with surcharge: the whole net area) also subtracts the tension zone above t<sub>0</sub> and would give E* = ${htmlNum(st(ctx, starValue))} kN/m. But soil cannot pull on the wall: the app only applies the pressure area below t<sub>0</sub> (larger, on the safe side).`));
      netZ = res(chain(zSym(tag), [`z_{\\text{${W.top}}} + t_{0} + \\dfrac{2}{3} \\cdot h_{\\text{${W.p}}}`, `${depthTop} + ${t0} + \\dfrac{2}{3} \\cdot ${hp}`], nn(depthTop) + nn(t0) + (2 / 3) * nn(hp), vt(ctx, part.z), U.m(), true));
      whyParts.push(L('Bis zur Tiefe t<sub>0</sub> hält die Kohäsion den Boden allein. Erst darunter drückt er auf die Wand: Die Druckfläche ist ein Dreieck über h<sub>Druck</sub> = h − t<sub>0</sub>.',
        'Down to the depth t<sub>0</sub> cohesion holds the soil on its own. Only below it does the soil press on the wall: the pressure area is a triangle over h<sub>p</sub> = h − t<sub>0</sub>.'));
    } else if (net.E > EPS) {
      if (ctx.full) body += sub(L('Kraft', 'Force'));
      body += trapezForce(ctx, { tag, sym: netSym, top: nT, bottom: nB, topSym: nTopSym, bottomSym: nBottomSym, h, rect: part.net.top * part.h, tri: 0.5 * (part.net.bottom - part.net.top) * part.h, E: net.E, final: netFinal });
      netZ = trapezDepth(ctx, { tag, depthTop, top: nT, bottom: nB, topSym: nTopSym, bottomSym: nBottomSym, h, z: part.z });
    } else {
      body += given(L('Die Kohäsion hebt den Erddruck in der ganzen Schicht auf: kein Druck auf die Wand.', 'Cohesion cancels the earth pressure over the whole layer: no pressure on the wall.'));
      const line = `${netSym} = ${netFinal ? underlined(`${vt(ctx, 0)}${UF}`) : `${vt(ctx, 0)}${UF}`}`;
      body += netFinal ? res(line) : eq(line);
    }
    whyParts.unshift(kind === 'passive'
      ? L('Kohäsion hält die Bodenkörner zusammen. Auf der passiven Seite macht sie den Boden widerstandsfähiger: Der Erdwiderstand wächst überall um 2·c·√K<sub>ph</sub>.',
        'Cohesion holds the soil grains together. On the passive side it makes the soil more resistant: the passive pressure grows everywhere by 2·c·√K<sub>ph</sub>.')
      : L('Kohäsion hält die Bodenkörner zusammen; der Boden stützt sich zum Teil selbst. Das vermindert den Erddruck überall in der Schicht um 2·c·√K<sub>ah</sub>. Wird der Druck dadurch negativ, entstünde Zug – Boden zieht aber nicht an der Wand: Gezählt wird nur die positive Druckfläche.',
        'Cohesion holds the soil grains together; the soil partly supports itself. This reduces the earth pressure everywhere in the layer by 2·c·√K<sub>ah</sub>. Where the pressure would become negative there would be tension – but soil does not pull on the wall: only the positive pressure area counts.'));

    if (hasMin && (ctx.full || part.governs === 'min')) {
      // Mindesterddruck: Ordinaten mit K(φ = 40°) ohne Kohäsion; massgebend die grössere Kraft
      const min = part.min;
      const gov = part.governs === 'min';
      const Km = kt(part.Kmin);
      const Kms = kMinSym(nr);
      const mtag = `${tag},min`;
      const mT = st(ctx, min.top);
      const mB = st(ctx, min.bottom);
      // Vergleich: so viele Stellen, dass die gezeigten Zahlen zum Zeichen passen (nicht „0 > 0“)
      const [minText, netText] = compareTexts(min.E, net.E, gov, ctx.d);
      const mTopSym = eSym(mtag, W.top);
      const mBottomSym = eSym(mtag, W.bottom);
      body += sub(L(`Mindesterddruck (φ = ${MIN_PHI}°)`, `Minimum earth pressure (φ = ${MIN_PHI}°)`));
      body += eq(chain(mTopSym, [`${Kms} \\cdot ${svTopSym}`, `${Km} \\cdot ${op(svTop)}`], nn(Km) * nn(svTop), mT, UP));
      body += eq(chain(mBottomSym, [`${Kms} \\cdot ${svBottomSym}`, `${Km} \\cdot ${op(svBottom)}`], nn(Km) * nn(svBottom), mB, UP));
      body += eq(chain(ESym(tag, 'min'), [`\\dfrac{${mTopSym} + ${mBottomSym}}{2} \\cdot h`, `\\dfrac{${mT} + ${op(mB)}}{2} \\cdot ${h}`], ((nn(mT) + nn(mB)) / 2) * nn(h), minText, UF));
      body += eq(`${ESym(tag, 'min')} = ${minText}${UF} ${gov ? '>' : '\\le'} ${ENetSym(W, tag)} = ${netText}${UF}`);
      body += given(gov
        ? L('Der Mindesterddruck ist grösser und damit massgebend.', 'The minimum earth pressure is larger and therefore governs.')
        : L('Der Erddruck mit Kohäsion ist grösser und damit massgebend.', 'The earth pressure with cohesion is larger and therefore governs.'));
      // Endwert mit den Stellen der Anzeige; weicht er vom Zwischenwert oben ab (wenige Stellen), steht die Rundung da
      const govText = gov ? minText : netText;
      const finalText = vt(ctx, part.E);
      const via = govText !== finalText ? ` = ${govText}${UF} \\approx` : ' =';
      body += res(`${ESym(tag)} = ${gov ? ESym(tag, 'min') : ENetSym(W, tag)}${via} ${underlined(`${finalText}${UF}`)}`);
      if (gov && part.E > EPS) body += trapezDepth(ctx, { tag, depthTop, top: mT, bottom: mB, topSym: mTopSym, bottomSym: mBottomSym, h, z: part.z });
      else if (part.E > EPS) body += netZ;
      whyParts.push(L(`Kohäsion kann sich mit der Zeit ändern (Austrocknen, Aufweichen). Darum wird mindestens der Erddruck eines Bodens mit φ = ${MIN_PHI}° ohne Kohäsion angesetzt. Massgebend ist die grössere Kraft.`,
        `Cohesion can change over time (drying out, softening). Therefore at least the earth pressure of a soil with φ = ${MIN_PHI}° without cohesion is applied. The larger force governs.`));
    } else if (hasMin) {
      // Übersicht, Mindesterddruck nicht massgebend: nur das Ergebnis
      body += res(`${ESym(tag)} = ${ENetSym(W, tag)} = ${underlined(`${vt(ctx, part.E)}${UF}`)}`);
      if (part.E > EPS) body += netZ;
    } else if (part.E > EPS) {
      body += netZ;
    }
  } else {
    // ohne Kohäsion: Trapez aus den Ordinaten
    if (ctx.full) body += sub(L('Kraft', 'Force'));
    body += trapezForce(ctx, { tag, sym: ESym(tag), top: eT, bottom: eB, topSym: eTopSym, bottomSym: eBottomSym, h, rect: part.rect, tri: part.tri, E: part.E, final: true });
    if (part.E > EPS) body += trapezDepth(ctx, { tag, depthTop, top: eT, bottom: eB, topSym: eTopSym, bottomSym: eBottomSym, h, z: part.z });
  }

  if (ctx.explain) {
    const paragraphs = [
      L('σ<sub>v</sub> ist das Gewicht von Auflast und Boden über der betrachteten Tiefe. Mit dem Beiwert wird daraus der waagrechte Druck e = K·σ<sub>v</sub>.',
        'σ<sub>v</sub> is the weight of surcharge and soil above the depth considered. The coefficient turns it into the horizontal pressure e = K·σ<sub>v</sub>.'),
      L('In der Schicht wächst σ<sub>v</sub> gleichmässig mit der Tiefe: Die Druckfläche ist ein Trapez, also ein Rechteck (Druck oben) und ein Dreieck (Zuwachs). Ihre Fläche ist die Kraft pro Meter Wand; sie greift im Schwerpunkt der Fläche an.',
        'Within the layer σ<sub>v</sub> grows evenly with depth: the pressure area is a trapezoid, i.e. a rectangle (pressure at the top) and a triangle (increase). Its area is the force per metre of wall; it acts at the centroid of the area.'),
    ];
    if (part.wet) {
      paragraphs.push(L('Unter dem Grundwasserspiegel trägt das Wasser einen Teil des Bodengewichts (Auftrieb). Für den Erddruck zählt nur γ′ = γ − 10 kN/m³; den Wasserdruck rechnet ein eigener Schritt.',
        'Below the groundwater level the water carries part of the soil weight (buoyancy). For the earth pressure only γ′ = γ − 10 kN/m³ counts; the water pressure follows in a separate step.'));
    }
    body += why(L('Wie entsteht die Druckfläche?', 'How does the pressure area arise?'), [...paragraphs, ...whyParts]);
  }
  const html = step(++ctx.n, partTitle(kind, part), partHint(ctx, part), body);
  return withSketch(html, ctx.sketch, 'layer', { kind, side, part, model: ctx.model, ep, fmt: (v) => st(ctx, v) });
}

// ---------------------------------------------------------------- Summe und Lage einer Seite

function totalStep(ctx, kind, side) {
  const UF = U.f();
  const S = TOTAL[kind];
  const Z = TOTAL_Z[kind];
  const parts = side.parts;
  const Etext = vt(ctx, side.E);
  let body = note(L('Die Kräfte der Schichten zusammenzählen und die Tiefe der Gesamtkraft bestimmen.', 'Add up the forces of the layers and find the depth of the total force.'));
  if (parts.length === 1) {
    body += res(`${S} = ${ESym(tagOf(kind, parts[0]))} = ${underlined(`${Etext}${UF}`)}`);
  } else {
    const shown = parts.map((p) => vt(ctx, p.E));
    const steps = [];
    if (ctx.full) steps.push(parts.map((p) => ESym(tagOf(kind, p))).join(' + '));
    steps.push(shown.map((t, i) => (i ? op(t) : t)).join(' + '));
    body += res(chain(S, steps, shown.reduce((sum, t) => sum + nn(t), 0), Etext, UF, true));
  }
  const used = parts.filter((p) => p.E > EPS && finite(p.z));
  if (side.E > EPS && finite(side.z) && used.length) {
    if (used.length === 1) {
      body += res(`${Z} = ${zSym(tagOf(kind, used[0]))} = ${underlined(`${vt(ctx, side.z)}${U.m()}`)}`);
    } else {
      if (ctx.full) body += eq(`${S} \\cdot ${Z} = \\sum E_{i} \\cdot z_{i}`);
      const terms = used.map((p) => ({ E: vt(ctx, p.E), z: vt(ctx, p.z) }));
      const calc = terms.reduce((sum, t) => sum + nn(t.E) * nn(t.z), 0) / nn(Etext);
      body += res(chain(Z, [`\\dfrac{${terms.map((t) => `${t.E} \\cdot ${t.z}`).join(' + ')}}{${Etext}}`], calc, vt(ctx, side.z), U.m(), true));
    }
  }
  if (ctx.explain) {
    body += why(L('Warum die Summe der Momente?', 'Why the sum of moments?'), [
      L('Die Kräfte der Schichten wirken alle waagrecht und lassen sich einfach addieren.', 'The forces of the layers all act horizontally and can simply be added.'),
      L('Die Tiefe der Gesamtkraft folgt aus dem Momentensatz: Gesamtkraft mal ihre Tiefe ist gleich der Summe der Teilkräfte mal ihrer Tiefe (alle Tiefen ab OK Gelände).',
        'The depth of the total force follows from the moment theorem: total force times its depth equals the sum of the partial forces times their depths (all depths from ground level).'),
    ]);
  }
  const title = kind === 'passive' ? L('Erdwiderstand gesamt', 'Total passive earth resistance')
    : kind === 'atRest' ? L('Ruhedruck gesamt', 'Total earth pressure at rest')
      : L('Erddruck gesamt', 'Total active earth pressure');
  const html = step(++ctx.n, title, L('Summe und Lage der Resultierenden', 'sum and position of the resultant'), body);
  return withSketch(html, ctx.sketch, 'total', { kind, side, model: ctx.model, fmt: (v) => st(ctx, v), decimals: ctx.d });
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
  let body = note(L('Hinter der Wand steht Grundwasser. Sein Druck kommt zum Erddruck dazu; gerechnet wird der Netto-Wasserdruck.', 'There is groundwater behind the wall. Its pressure adds to the earth pressure; the net water pressure is used.'));
  body += given(`${L('GWS', 'GWL')} = ${gws} m, H = ${H} m, γ<sub>w</sub> = 10 kN/m³`);
  body += eq(chain('h_{w}', [`H - ${gw}`, `${H} - ${op(gws)}`], nn(H) - nn(gws), hw, U.m()));
  body += eq(chain('w', ['\\gamma_{w} \\cdot h_{w}', `10 \\cdot ${op(hw)}`], 10 * nn(hw), w, U.p()));
  const parts = water.parts || [];
  const items = [];
  parts.forEach((part, i) => {
    const k = i + 1;
    const final = parts.length === 1;
    const Wt = (final ? vt : st)(ctx, part.E);
    const zt = (final ? vt : st)(ctx, part.z);
    if (i === 0) {
      // Dreieck vom GWS bis zur Sohle
      const line = chain(final ? 'W' : `W_{${k}}`, ['\\dfrac{w \\cdot h_{w}}{2}', `\\dfrac{${w} \\cdot ${hw}}{2}`], (nn(w) * nn(hw)) / 2, Wt, UF, final);
      body += final ? res(line) : eq(line);
      const zl = chain(final ? 'z_{w}' : `z_{w${k}}`, [`${gw} + \\dfrac{2}{3} \\cdot h_{w}`, `${gws} + \\dfrac{2}{3} \\cdot ${hw}`], nn(gws) + (2 / 3) * nn(hw), zt, U.m(), final);
      body += final ? res(zl) : eq(zl);
    } else {
      // Rechteck in der Einbindung: Netto-Druck bleibt w
      const T = lt(ctx, part.bottom - part.top);
      const line = chain(`W_{${k}}`, ['w \\cdot T', `${w} \\cdot ${T}`], nn(w) * nn(T), Wt, UF);
      body += eq(line);
      body += eq(chain(`z_{w${k}}`, ['H + \\dfrac{T}{2}', `${H} + \\dfrac{${T}}{2}`], nn(H) + nn(T) / 2, zt, U.m()));
    }
    items.push({ W: Wt, z: zt, k });
  });
  if (parts.length > 1) {
    const Wtot = vt(ctx, water.E);
    body += res(chain('W', [items.map((t) => `W_{${t.k}}`).join(' + '), items.map((t) => t.W).join(' + ')], items.reduce((s, t) => s + nn(t.W), 0), Wtot, UF, true));
    if (finite(water.z) && water.E > EPS) {
      const calc = items.reduce((s, t) => s + nn(t.W) * nn(t.z), 0) / nn(Wtot);
      body += res(chain('z_{w}', [`\\dfrac{${items.map((t) => `${t.W} \\cdot ${t.z}`).join(' + ')}}{${Wtot}}`], calc, vt(ctx, water.z), U.m(), true));
    }
  }
  if (ctx.explain) {
    body += why(L('Warum netto?', 'Why net?'), [
      L('In der Baugrube steht das Wasser höchstens bis zur Sohle, hinter der Wand bis zum GWS. Bis zur Sohle wächst der Wasserdruck deshalb dreieckförmig auf w = γ<sub>w</sub>·h<sub>w</sub>.',
        'In the excavation the water stands at most up to excavation level, behind the wall up to the GWL. Down to excavation level the water pressure therefore grows like a triangle up to w = γ<sub>w</sub>·h<sub>w</sub>.'),
      parts.length > 1 ? L('Unter der Sohle drückt das Wasser von beiden Seiten. Es bleibt nur der Unterschied der Wasserspiegel: Der Netto-Druck ist dort konstant w.',
        'Below excavation level the water presses from both sides. Only the difference of the water levels remains: the net pressure is constant w there.') : '',
      L('Wasser hat keine Reibung an der Wand: Der Wasserdruck wirkt waagrecht.', 'Water has no friction on the wall: the water pressure acts horizontally.'),
    ]);
  }
  return step(++ctx.n, L('Wasserdruck', 'Water pressure'), L('netto, γ<sub>w</sub> = 10 kN/m³', 'net, γ<sub>w</sub> = 10 kN/m³'), body);
}

// ---------------------------------------------------------------- Kräfteparallelogramm

function polygonStep(ctx, kind, poly, side) {
  const W = words();
  const UF = U.f();
  const names = {
    active: { h: 'E_{\\text{ah}}', R: 'E_{\\text{a}}', V: 'E_{\\text{av}}', tot: `E_{\\text{ah,${W.tot}}}`, soil: `E_{\\text{a,${W.soil}}}`, delta: '\\delta', theta: '\\theta', alpha: '\\alpha' },
    passive: { h: 'E_{\\text{ph}}', R: 'E_{\\text{p}}', V: 'E_{\\text{pv}}', tot: '', soil: '', delta: '\\delta_{p}', theta: '\\theta_{p}', alpha: '\\alpha_{p}' },
    atRest: { h: 'E_{\\text{0h}}', R: 'E_{0}', V: 'E_{\\text{0v}}', tot: `E_{\\text{0h,${W.tot}}}`, soil: `E_{\\text{0,${W.soil}}}`, delta: '\\delta', theta: '\\theta', alpha: '\\alpha' },
  }[kind];
  let body = note(kind === 'passive'
    ? L('Die Wandreibung neigt auch die Kraft des Erdwiderstands. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'Wall friction also inclines the passive force. The horizontal force gives the inclined resultant and its vertical component.')
    : kind === 'atRest'
      ? L('Ohne Wandreibung (δ = 0) neigt nur eine geneigte Wand die Kraft. Aus der waagrechten Kraft werden die Resultierende und ihr senkrechter Anteil.', 'Without wall friction (δ = 0) only an inclined wall inclines the force. The horizontal force gives the resultant and its vertical component.')
      : L('Die Wandreibung neigt die Erddruckkraft. Aus der waagrechten Kraft werden die schräge Resultierende und ihr senkrechter Anteil.', 'Wall friction inclines the earth pressure force. The horizontal force gives the inclined resultant and its vertical component.'));
  const ratio = finite(poly.deltaRatio) ? poly.deltaRatio : 0;
  const alpha = finite(poly.alpha) ? poly.alpha : 0;
  const parts = (side && side.parts ? side.parts : []).filter((p) => p.h > 0);
  if (poly.layered && Array.isArray(poly.items) && poly.items.length) return layeredPolygonStep(ctx, kind, poly, names, body);
  // nur Schichten mit Erddruck zählen: haben die übrigen ein anderes φ, gilt das φ der tragenden Schichten
  const phiOwn = Array.isArray(poly.items) && poly.items.length && parts.some((p) => Math.abs(p.phi - poly.items[0].phi) > EPS) ? poly.items[0].phi : null;

  // mittlerer Reibungswinkel (nur nötig, wenn δ ≠ 0)
  let deltaText;
  if (Math.abs(ratio) > EPS && phiOwn !== null) {
    const P = at(ctx, phiOwn);
    body += note(L('Nur Schichten mit Erddruck zählen für die Neigung; sie haben alle denselben Reibungswinkel.', 'Only layers with earth pressure count for the inclination; they all have the same friction angle.'));
    deltaText = at(ctx, poly.delta);
    if (kind === 'passive') body += eq(chain(names.delta, ['-\\dfrac{\\varphi}{3}', `-\\dfrac{${dg(P)}}{3}`], -nn(P) / 3, deltaText, '^{\\circ}'));
    else body += eq(chain(names.delta, [`${ratioTex(ratio)} \\cdot \\varphi`, `${ratioTex(ratio)} \\cdot ${dg(P)}`], ratio * nn(P), deltaText, '^{\\circ}'));
  } else if (Math.abs(ratio) > EPS) {
    const phiM = at(ctx, poly.phiMean);
    if (ctx.full && parts.length > 1) {
      const num = parts.map((p) => `${it(p.phi)} \\cdot ${lt(ctx, p.h)}`).join(' + ');
      const den = parts.map((p) => lt(ctx, p.h)).join(' + ');
      const calc = parts.reduce((s, p) => s + nn(it(p.phi)) * nn(lt(ctx, p.h)), 0) / parts.reduce((s, p) => s + nn(lt(ctx, p.h)), 0);
      body += eq(chain('\\varphi_{m}', ['\\dfrac{\\sum \\varphi_{i} \\cdot h_{i}}{\\sum h_{i}}', `\\dfrac{${num}}{${den}}`], calc, phiM, '^{\\circ}'));
    } else {
      body += eq(`\\varphi_{m} = ${dg(phiM)}`);
    }
    deltaText = at(ctx, poly.delta);
    if (kind === 'passive') {
      body += eq(chain(names.delta, ['-\\dfrac{\\varphi_{m}}{3}', `-\\dfrac{${dg(phiM)}}{3}`], -nn(phiM) / 3, deltaText, '^{\\circ}'));
    } else {
      body += eq(chain(names.delta, [`${ratioTex(ratio)} \\cdot \\varphi_{m}`, `${ratioTex(ratio)} \\cdot ${dg(phiM)}`], ratio * nn(phiM), deltaText, '^{\\circ}'));
    }
  } else {
    deltaText = '0';
    body += eq(`${names.delta} = ${dg('0')}`);
  }
  const aText = trimmed(alpha, 3);
  const thetaText = at(ctx, poly.theta);
  body += eq(chain(names.theta, [`${names.delta} - ${names.alpha}`, `${dg(deltaText)} - ${dop(aText)}`], nn(deltaText) - nn(aText), thetaText, '^{\\circ}'));

  const withWater = !!poly.withWater;
  if (withWater) {
    body += eq(chain(names.tot, [`${names.h} + W`, `${vt(ctx, poly.Ehw)} + ${op(vt(ctx, poly.Ewater))}`], nn(vt(ctx, poly.Ehw)) + nn(vt(ctx, poly.Ewater)), vt(ctx, poly.Eh), UF));
  }
  const thetaZero = Math.abs(poly.theta) <= EPS;
  if (thetaZero) {
    body += res(`${names.R} = ${withWater ? names.tot : names.h} = ${underlined(`${vt(ctx, poly.E)}${UF}`)}`);
    body += res(`${names.V} = ${underlined(`${vt(ctx, 0)}${UF}`)}`);
  } else if (!withWater) {
    const Eh = vt(ctx, poly.Eh);
    const E = vt(ctx, poly.E);
    body += res(chain(names.R, [`\\dfrac{${names.h}}{\\cos ${names.theta}}`, `\\dfrac{${Eh}}{\\cos(${dg(thetaText)})}`], nn(Eh) / cosd(nn(thetaText)), E, UF, true));
    body += res(chain(names.V, [`${names.R} \\cdot \\sin ${names.theta}`, `${E} \\cdot \\sin(${dg(thetaText)})`], nn(E) * sind(nn(thetaText)), vt(ctx, poly.Ev), UF, true));
  } else {
    // mit Wasser: nur der Bodenanteil wird mit θ zerlegt, das Wasser wirkt waagrecht
    const Ehw = vt(ctx, poly.Ehw);
    const Er = vt(ctx, finite(poly.Ereib) ? poly.Ereib : poly.Ehw / cosd(poly.theta));
    const Ev = vt(ctx, poly.Ev);
    const Eh = vt(ctx, poly.Eh);
    body += eq(chain(names.soil, [`\\dfrac{${names.h}}{\\cos ${names.theta}}`, `\\dfrac{${Ehw}}{\\cos(${dg(thetaText)})}`], nn(Ehw) / cosd(nn(thetaText)), Er, UF));
    body += res(chain(names.V, [`${names.soil} \\cdot \\sin ${names.theta}`, `${Er} \\cdot \\sin(${dg(thetaText)})`], nn(Er) * sind(nn(thetaText)), Ev, UF, true));
    body += res(chain(names.R, [`\\sqrt{${names.tot}^{2} + ${names.V}^{2}}`, `\\sqrt{${op(Eh)}^{2} + ${op(Ev)}^{2}}`], Math.sqrt(nn(Eh) ** 2 + nn(Ev) ** 2), vt(ctx, poly.E), UF, true));
    body += note(L('Der Wasserdruck wirkt waagrecht und wird nicht zerlegt; der senkrechte Anteil kommt nur aus dem Boden.', 'The water pressure acts horizontally and is not resolved; the vertical component comes from the soil only.'));
  }
  if (ctx.explain) {
    body += why(L('Warum ist die Kraft geneigt?', 'Why is the force inclined?'), [
      kind === 'passive'
        ? L('Beim Erdwiderstand wird der Boden vor der Wand nach oben geschoben; die Wandreibung wirkt deshalb nach unten, δ<sub>p</sub> ist negativ.', 'For passive resistance the soil in front of the wall is pushed upwards; wall friction therefore acts downwards, δ<sub>p</sub> is negative.')
        : kind === 'atRest'
          ? L('Beim Ruhedruck bewegt sich nichts: Es gibt keine Wandreibung, δ = 0. Nur eine geneigte Wand (α) neigt die Kraft.', 'At rest nothing moves: there is no wall friction, δ = 0. Only an inclined wall (α) inclines the force.')
          : L('Der Erdkeil rutscht hinter der Wand nach unten und reibt dabei an der Wand. Darum ist die Erddruckkraft um den Wandreibungswinkel δ geneigt.', 'The soil wedge slides down behind the wall and rubs against it. This is why the earth pressure force is inclined by the wall friction angle δ.'),
      Math.abs(ratio) > EPS ? L('Damit es eine gemeinsame Richtung gibt, wird φ<sub>m</sub> gebildet: die Reibungswinkel der Schichten, gewichtet mit ihrer Höhe.', 'To get one common direction, φ<sub>m</sub> is formed: the friction angles of the layers, weighted by their heights.') : '',
      L('Mit der Wandneigung α ist der Winkel gegen die Waagrechte θ = δ − α. Die Resultierende ist E = E<sub>h</sub> / cos θ, ihr senkrechter Anteil E<sub>v</sub> = E · sin θ.', 'With the wall inclination α the angle to the horizontal is θ = δ − α. The resultant is E = E<sub>h</sub> / cos θ, its vertical component E<sub>v</sub> = E · sin θ.'),
    ]);
  }
  return step(++ctx.n, polygonTitle(kind), L('Neigung und Zerlegung der Resultierenden', 'inclination and resolution of the resultant'), body);
}

const polygonTitle = (kind) => (kind === 'passive' ? L('Kräfteparallelogramm Erdwiderstand', 'Force parallelogram, passive')
  : kind === 'atRest' ? L('Kräfteparallelogramm Ruhedruck', 'Force parallelogram, at rest')
    : L('Kräfteparallelogramm Erddruck', 'Force parallelogram, active'));

// Schichten mit verschiedenen Wandreibungswinkeln: jede Teilkraft mit ihrem eigenen δ_i zerlegen,
// E_v = Σ E_h,i · tan(δ_i − α) (earth-pressure.js, Poly.items), dann E = √(E_h² + E_v²)
function layeredPolygonStep(ctx, kind, poly, names, intro) {
  const UF = U.f();
  const ratio = poly.deltaRatio;
  const aText = trimmed(finite(poly.alpha) ? poly.alpha : 0, 3);
  const vTag = { active: 'av', passive: 'pv', atRest: '0v' }[kind];
  const dSym = (item) => (kind === 'passive' ? `\\delta_{p,${partLabel(item)}}` : `\\delta_{${partLabel(item)}}`);
  let body = intro;
  body += note(L('Die Schichten haben verschiedene Reibungswinkel und damit verschiedene Wandreibungswinkel δ<sub>i</sub>. Jede Teilkraft wird mit ihrem eigenen Winkel zerlegt.',
    'The layers have different friction angles and therefore different wall friction angles δ<sub>i</sub>. Each partial force is resolved with its own angle.'));
  const terms = [];
  for (const item of poly.items) {
    const label = partLabel(item);
    const dText = at(ctx, item.delta);
    const P = it(item.phi);
    body += eq(chain(dSym(item), [`${kind === 'passive' ? '-\\dfrac{1}{3}' : ratioTex(ratio)} \\cdot ${dg(P)}`], (kind === 'passive' ? -1 / 3 : ratio) * nn(P), dText, '^{\\circ}'));
    const Eh = vt(ctx, item.Eh);
    const Ev = vt(ctx, item.Ev);
    const hSym = ESym(tagOf(kind, item));
    const vSym = `E_{\\text{${vTag}${label}}}`;
    body += eq(chain(vSym, [`${hSym} \\cdot \\tan(${dSym(item)} - ${names.alpha})`, `${Eh} \\cdot \\tan(${dg(dText)} - ${dop(aText)})`], nn(Eh) * tand(nn(dText) - nn(aText)), Ev, UF));
    terms.push({ vSym, Ev });
  }
  const Evt = vt(ctx, poly.Ev);
  body += res(chain(names.V, [terms.map((t) => t.vSym).join(' + '), terms.map((t, i) => (i ? op(t.Ev) : t.Ev)).join(' + ')], terms.reduce((s, t) => s + nn(t.Ev), 0), Evt, UF, true));
  const withWater = !!poly.withWater;
  const Eh = vt(ctx, poly.Eh);
  if (withWater) {
    body += eq(chain(names.tot, [`${names.h} + W`, `${vt(ctx, poly.Ehw)} + ${op(vt(ctx, poly.Ewater))}`], nn(vt(ctx, poly.Ehw)) + nn(vt(ctx, poly.Ewater)), Eh, UF));
  }
  const hName = withWater ? names.tot : names.h;
  body += res(chain(names.R, [`\\sqrt{${hName}^{2} + ${names.V}^{2}}`, `\\sqrt{${op(Eh)}^{2} + ${op(Evt)}^{2}}`], Math.sqrt(nn(Eh) ** 2 + nn(Evt) ** 2), vt(ctx, poly.E), UF, true));
  const Ehw = vt(ctx, poly.Ehw);
  if (nn(Ehw) > 0) {
    body += eq(chain(names.theta, [`\\arctan\\dfrac{${names.V}}{${names.h}}`, `\\arctan\\dfrac{${Evt}}{${Ehw}}`], (Math.atan(nn(Evt) / nn(Ehw)) * 180) / Math.PI, at(ctx, poly.theta), '^{\\circ}'));
  }
  if (withWater) body += note(L('Der Wasserdruck wirkt waagrecht und wird nicht zerlegt; der senkrechte Anteil kommt nur aus dem Boden.', 'The water pressure acts horizontally and is not resolved; the vertical component comes from the soil only.'));
  if (ctx.explain) {
    body += why(L('Warum je Schicht?', 'Why layer by layer?'), [
      L('Die Wandreibung hängt vom Reibungswinkel der Schicht ab: δ<sub>i</sub> = δ/φ · φ<sub>i</sub>. Jede Teilkraft E<sub>h,i</sub> ist deshalb um ihren eigenen Winkel θ<sub>i</sub> = δ<sub>i</sub> − α geneigt.',
        'The wall friction depends on the friction angle of the layer: δ<sub>i</sub> = δ/φ · φ<sub>i</sub>. Each partial force E<sub>h,i</sub> is therefore inclined by its own angle θ<sub>i</sub> = δ<sub>i</sub> − α.'),
      L('Die senkrechten Anteile E<sub>h,i</sub> · tan θ<sub>i</sub> werden addiert; die Resultierende folgt aus der waagrechten und der senkrechten Summe. θ ist ihre Neigung gegen die Waagrechte.',
        'The vertical components E<sub>h,i</sub> · tan θ<sub>i</sub> are added; the resultant follows from the horizontal and the vertical sum. θ is its inclination to the horizontal.'),
    ]);
  }
  return step(++ctx.n, polygonTitle(kind), L('Neigung und Zerlegung je Schicht', 'inclination and resolution layer by layer'), body);
}

// ---------------------------------------------------------------- E_ph / E_ah

function ratioStep(ctx, ratio) {
  const W = words();
  const poly = ctx.ep.polygon && ctx.ep.polygon.active;
  const den = poly && poly.withWater ? `E_{\\text{ah,${W.tot}}}` : 'E_{\\text{ah}}';
  const Eph = vt(ctx, ratio.Eph);
  const Eah = vt(ctx, ratio.Eah);
  // so viele Stellen, dass Zahl und Urteil zusammenpassen (keine „1.35 < 1.35“)
  const shown = verdictTexts(ratio.value, ratio.required, !!ratio.ok, Math.max(2, ctx.d), 'ge', 'exact');
  const value = shown.value;
  const req = shown.limit;
  const ok = !!ratio.ok;
  let body = note(L('Der Erdwiderstand vor der Wand muss den aktiven Erddruck mit Reserve übertreffen.', 'The passive resistance in front of the wall must exceed the active earth pressure with a reserve.'));
  body += res(`\\dfrac{E_{\\text{ph}}}{${den}} = \\dfrac{${Eph}}{${Eah}} ${relation(nn(Eph) / nn(Eah), value)} {${underlined(value)} ${ok ? '\\ge' : '<'} ${req}${checkMark(ok)}}`);
  body += note(ok
    ? L('Der Erdwiderstand reicht: Das verlangte Verhältnis ist eingehalten.', 'The passive resistance is sufficient: the required ratio is met.')
    : L('Der Erdwiderstand reicht nicht: Das verlangte Verhältnis ist nicht eingehalten.', 'The passive resistance is not sufficient: the required ratio is not met.'));
  if (ctx.explain) {
    body += why(L('Warum eine Reserve?', 'Why a reserve?'), [
      L(`Der Erdwiderstand ist erst bei einer grossen Verschiebung der Wand voll geweckt. Damit die Wand ruhig steht, muss er den aktiven Erddruck deutlich übertreffen: verlangt ist E<sub>ph</sub> / E<sub>ah</sub> ≥ ${req}.`,
        `The passive resistance is fully mobilised only after a large displacement of the wall. For the wall to stay put it must clearly exceed the active earth pressure: required is E<sub>ph</sub> / E<sub>ah</sub> ≥ ${req}.`),
      poly && poly.withWater ? L('Auf der aktiven Seite zählt der Wasserdruck mit.', 'On the active side the water pressure is included.') : '',
    ]);
  }
  return step(++ctx.n, L('Nachweis Erdwiderstand', 'Check of passive earth resistance'), `E<sub>ph</sub> / E<sub>ah</sub> ≥ ${req}`, body);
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

function earthSteps(ctx) {
  const ep = ctx.ep;
  const blocks = [];
  const mainKind = ep.atRest ? 'atRest' : 'active';
  const main = ep[mainKind];
  const list = (side) => (side && Array.isArray(side.parts) ? side.parts : []);
  if (list(main).length) blocks.push(...sideSteps(ctx, mainKind, main));
  if (list(ep.passive).length) blocks.push(...sideSteps(ctx, 'passive', ep.passive));
  if (ep.water && list(ep.water).length) blocks.push(waterStep(ctx, ep.water));
  const polygon = ep.polygon || {};
  if (polygon[mainKind] && main) blocks.push(polygonStep(ctx, mainKind, polygon[mainKind], main));
  if (polygon.passive && ep.passive) blocks.push(polygonStep(ctx, 'passive', polygon.passive, ep.passive));
  if (ep.ratio && finite(ep.ratio.value) && ctx.area !== 'wall') blocks.push(ratioStep(ctx, ep.ratio));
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
export { bindSketches } from './solution-sketch.js';

export function renderSolution(model, ep, extra = {}, opts = {}) {
  if (!model || !ep || typeof ep !== 'object') return '';
  const options = opts && typeof opts === 'object' ? opts : {};
  const more = extra && typeof extra === 'object' ? extra : {};
  if (!ep.ok) return blocked(L('Der Lösungsweg erscheint, sobald die Eingaben vollständig sind.', 'The worked solution appears as soon as the input is complete.'));
  const ctx = makeContext(model, ep, options);
  if (ctx.area === 'sheetPile') {
    return foreignSolution(() => sheetSolution(model, ep, more.sheetPile, { mode: ctx.mode, decimals: ctx.d, start: 1, sketch: ctx.sketch }), 'sheet').html;
  }
  const blocks = earthSteps(ctx);
  // Wenige Stellen: Endwerte wie in Kopf und Tabellen, Zwischenwerte mit drei gültigen Ziffern (Prüfrunde 3, M7)
  if (ctx.d < 2 && blocks.length) blocks.unshift(roundingNote(ctx.d));
  if (ctx.area === 'wall') {
    const wall = foreignSolution(() => wallSolution(model, ep, more.wall, { mode: ctx.mode, decimals: ctx.d, start: ctx.n + 1, sketch: ctx.sketch }), 'wall');
    ctx.n += wall.steps;
    blocks.push(wall.html);
  }
  if (!blocks.length) return blocked(L('Kein Erddruck: Die Schichten ergeben keine Kraft.', 'No earth pressure: the layers give no force.'));
  return blocks.join('');
}
