// Lösungsweg Winkelstützmauer: Abmessungen, Schwerpunkte und Eigengewicht, Erdlast, Auflast, Erddruck-Anteile mit
// Hebeln, Momententabelle um die Kippachse, Kippen, Gleiten, Sohldruck (Kern bzw. klaffende Fuge) und Setzung – wie
// die Desktop-Ausgaben StuetzwandSchwerpunktAusgabe und StuetzwandNachweisAusgabe, aber Schritt für Schritt mit den
// Bausteinen aus shared/steps.js. Läuft ohne DOM (Node-Tests: tests-solution-sw.js).
//
// wallSolution(model, ep, wall, { mode, decimals, start }) → { html, steps }
//   wall   Ergebnis von computeWall (retaining-wall.js, Schema docs/web/schema-stuetzmauer.md); alle Zahlen kommen
//          von dort, hier wird nur gezeigt (die Teilflächen von Fundament und Wand werden zur Anzeige zerlegt und
//          gegen wall.bodies geprüft). model und ep werden nicht gebraucht.
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() per CSS aus, Erklärt hängt why()-Boxen an
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern
//
// Zahlen: Masse ohne Informationsverlust (length), Längen, Flächen und Hebel mit max(2, decimals) Stellen, Kräfte und
// Momente mit decimals, Sicherheiten mit max(2, decimals). Wird mit gerundeten Zahlen weitergerechnet, setzt
// relation() „=“ oder „≈“. Koordinaten wie im Rechenmodul: x ab der linken Fundamentkante (Spornspitze) nach rechts,
// y ab der Sohle nach oben.
import { L } from './i18n.js';
import { message } from './messages.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { eq, res, note, given, why, underlined, unit, relation, checkMark } from '../shared/steps.js';
import { WALL_REQUIRED } from './retaining-wall.js';
import { verdictTexts } from './verdict.js';
import { tx, plainNum, factorText, solutionContext, addStep, finish, resultTex, sumTex } from './solution-sheet.js';
import { sketchLast } from './solution-sketch.js';

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const EPS = 1e-9;
const shown = (value, digits) => Number(fixed(value, digits));
const htmlNum = (value, digits) => fixed(value, digits).replace('-', '−');
const digitsOf = (text) => (String(text).split('.')[1] || '').length;
// Meldungen runden wie Kopf und Karte (decimals = Stellen der Anzeige)
const msgList = (items, decimals = 2) => items.map((item) => escapeHtml(message(item, { decimals }))).join('<br>');

// Summe gezeigter Zahlen. Lange Summen bricht KaTeX selbst nach den Rechenzeichen um; ein eigenes \allowbreak teilte
// die Formel in Stücke (shared/steps.js texPieces), deren Abstände ungleich ausfielen („0.36  +0.02“, Prüfrunde 3, K9).
const sumLine = (values, digits) => sumTex(values, digits);

// Masse: so viele Stellen, wie die Eingaben brauchen (mindestens min)
const inputDigits = (values, min) => Math.max(min, ...values.map((value) => digitsOf(length(value, min))));

// Sicherheit mit so vielen Stellen, dass Zahl und Urteil zusammenpassen (keine „1.00 < 1.0“)
function safetyDigits(value, ok, base) {
  let digits = base;
  while (digits < 6 && (Number(fixed(value, digits)) >= WALL_REQUIRED) !== ok) digits++;
  return digits;
}

// ---------- Tabellen ----------
const th = (html, num = false) => `<th${num ? ' class="num"' : ''}>${html}</th>`;
const td = (html, cls = '') => `<td${cls ? ` class="${cls}"` : ''}>${html}</td>`;
const row = (cells, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}>${cells.join('')}</tr>`;
// Nummer einer Teilfläche bzw. eines Erdkörpers – dieselbe Nummer steht in der Skizze des Schritts
const partNo = (n) => `<span class="sol-part-no">${n}</span>`;
const tableHtml = (head, rows) => `<div class="gb-table-wrap"><table class="sol-table"><thead>${row(head)}</thead><tbody>${rows.join('')}</tbody></table></div>`;

// ---------- Symbole in der aktuellen Sprache ----------
function symbols() {
  return {
    Gc: L('G_{\\text{Mauer}}', 'G_{\\text{wall}}'),
    Gs: L('G_{\\text{Erde}}', 'G_{\\text{soil}}'),
    xc: L('x_{\\text{Mauer}}', 'x_{\\text{wall}}'),
    yc: L('y_{\\text{Mauer}}', 'y_{\\text{wall}}'),
    xs: L('x_{\\text{Erde}}', 'x_{\\text{soil}}'),
    ac: L('a_{\\text{Mauer}}', 'a_{\\text{wall}}'),
    as: L('a_{\\text{Erde}}', 'a_{\\text{soil}}'),
    gStab: L('\\gamma_{\\text{stabil}}', '\\gamma_{\\text{stab}}'),
    bP: L('b_{\\text{Druck}}', 'b_{\\text{pressure}}'),
    hGc: L('G<sub>Mauer</sub>', 'G<sub>wall</sub>'),
    hGs: L('G<sub>Erde</sub>', 'G<sub>soil</sub>'),
  };
}

const AXIS_NAMES = {
  toeL: ['Sporn aussen (Kipp L)', 'toe, outer edge (tilt L)'],
  wallL: ['Wand links (Wandvorderkante)', 'wall, left face'],
  wallR: ['Wand rechts (Wandrückseite)', 'wall, right face'],
  heelR: ['Ferse aussen (Kipp R)', 'heel, outer edge (tilt R)'],
};
const AXIS_TEX = { toeL: '0', wallL: 'b_L', wallR: 'b_L + b_W', heelR: 'b' };
const axisName = (key) => (AXIS_NAMES[key] ? L(...AXIS_NAMES[key]) : String(key));

// ---------- Teilflächen von Fundament und Wand (nur zur Anzeige; Summe = wall.bodies) ----------

function footingParts(g) {
  const parts = [];
  const add = (part) => {
    if (part.A > 1e-12) parts.push(part);
  };
  const tri = (b, h) => (b * h) / 2;
  if (g.bL > EPS) {
    add({ shape: 'rect', name: ['Sporn', 'toe'], xL: 0, y0: 0, b: g.bL, h: g.hFL, A: g.bL * g.hFL, x: g.bL / 2, y: g.hFL / 2 });
    add({ shape: 'tri', name: ['Sporn', 'toe'], b: g.bL, h: g.hFM - g.hFL, A: tri(g.bL, g.hFM - g.hFL), x: (2 * g.bL) / 3, y: g.hFL + (g.hFM - g.hFL) / 3,
      pts: [[0, g.hFL], [g.bL, g.hFL], [g.bL, g.hFM]] });
  }
  add({ shape: 'rect', name: ['unter der Wand', 'below the wall'], xL: g.bL, y0: 0, b: g.bW, h: g.hFM, A: g.bW * g.hFM, x: g.bL + g.bW / 2, y: g.hFM / 2 });
  if (g.bR > EPS) {
    const x0 = g.bL + g.bW;
    add({ shape: 'rect', name: ['Ferse', 'heel'], xL: x0, y0: 0, b: g.bR, h: g.hFR, A: g.bR * g.hFR, x: x0 + g.bR / 2, y: g.hFR / 2 });
    add({ shape: 'tri', name: ['Ferse', 'heel'], b: g.bR, h: g.hFM - g.hFR, A: tri(g.bR, g.hFM - g.hFR), x: x0 + g.bR / 3, y: g.hFR + (g.hFM - g.hFR) / 3,
      pts: [[x0, g.hFR], [x0 + g.bR, g.hFR], [x0, g.hFM]] });
  }
  // Nebeneinander liegende Rechtecke gleicher Höhe zusammenfassen (z. B. ebene Fundamentoberseite)
  const merged = [];
  for (const part of parts) {
    const last = merged[merged.length - 1];
    if (last && last.shape === 'rect' && part.shape === 'rect' && Math.abs(last.h - part.h) <= EPS && Math.abs(last.xL + last.b - part.xL) <= EPS) {
      last.b += part.b;
      last.A = last.b * last.h;
      last.x = last.xL + last.b / 2;
      last.name = [`${last.name[0]} + ${part.name[0]}`, `${last.name[1]} + ${part.name[1]}`];
    } else {
      merged.push({ ...part });
    }
  }
  return withCorners(merged);
}

// Eckpunkte der Rechtecke (Dreiecke tragen sie schon): für die Skizze des Schritts (solution-sketch.js 'bodies')
function withCorners(parts) {
  return parts.map((p) => (p.shape === 'rect' ? { ...p, pts: [[p.xL, p.y0], [p.xL + p.b, p.y0], [p.xL + p.b, p.y0 + p.h], [p.xL, p.y0 + p.h]] } : p));
}

function wallParts(g) {
  const y0 = g.hFM;
  const h = g.hW + g.crown;
  const xb1 = g.bL;
  const xb2 = g.bL + g.bW;
  const xt1 = g.wallTop.left.x;
  const xt2 = g.wallTop.right.x;
  const parts = [];
  const add = (part) => {
    if (part.A > 1e-12) parts.push(part);
  };
  const lo = Math.max(xb1, xt1);
  const hi = Math.min(xb2, xt2);
  if (hi - lo > EPS) {
    const y1 = y0 + h;
    add({ shape: 'rect', name: ['Rechteck', 'rectangle'], xL: lo, y0, b: hi - lo, h, A: (hi - lo) * h, x: (lo + hi) / 2, y: y0 + h / 2 });
    if (xt1 > xb1 + EPS) add({ shape: 'tri', name: ['Dreieck vorne', 'front triangle'], b: xt1 - xb1, h, A: ((xt1 - xb1) * h) / 2, x: (xb1 + 2 * xt1) / 3, y: y0 + h / 3, pts: [[xb1, y0], [xt1, y0], [xt1, y1]] });
    else if (xt1 < xb1 - EPS) add({ shape: 'tri', name: ['Dreieck vorne', 'front triangle'], b: xb1 - xt1, h, A: ((xb1 - xt1) * h) / 2, x: (xt1 + 2 * xb1) / 3, y: y0 + (2 * h) / 3, pts: [[xt1, y1], [xb1, y1], [xb1, y0]] });
    if (xt2 < xb2 - EPS) add({ shape: 'tri', name: ['Dreieck hinten', 'back triangle'], b: xb2 - xt2, h, A: ((xb2 - xt2) * h) / 2, x: (2 * xt2 + xb2) / 3, y: y0 + h / 3, pts: [[xt2, y0], [xb2, y0], [xt2, y1]] });
    else if (xt2 > xb2 + EPS) add({ shape: 'tri', name: ['Dreieck hinten', 'back triangle'], b: xt2 - xb2, h, A: ((xt2 - xb2) * h) / 2, x: (2 * xb2 + xt2) / 3, y: y0 + (2 * h) / 3, pts: [[xb2, y1], [xt2, y1], [xb2, y0]] });
  } else {
    // stark geneigte Wand ohne gemeinsamen senkrechten Streifen: Trapez = zwei Dreiecke
    add({ shape: 'tri', name: ['Dreieck unten', 'lower triangle'], b: g.bW, h, A: (g.bW * h) / 2, x: (xb1 + xb2 + xt1) / 3, y: y0 + h / 3, pts: [[xb1, y0], [xb2, y0], [xt1, y0 + h]] });
    add({ shape: 'tri', name: ['Dreieck oben', 'upper triangle'], b: g.bWtop, h, A: (g.bWtop * h) / 2, x: (xb2 + xt2 + xt1) / 3, y: y0 + (2 * h) / 3, pts: [[xb2, y0], [xt2, y0 + h], [xt1, y0 + h]] });
  }
  return withCorners(parts);
}

// Teilflächen passen zum Körper aus dem Rechenmodul?
function partsMatch(parts, body) {
  const A = parts.reduce((s, p) => s + p.A, 0);
  if (!(A > 0) || !body) return false;
  const x = parts.reduce((s, p) => s + p.A * p.x, 0) / A;
  const y = parts.reduce((s, p) => s + p.A * p.y, 0) / A;
  return Math.abs(A - body.A) <= 1e-6 && Math.abs(x - body.xs) <= 1e-6 && Math.abs(y - body.ys) <= 1e-6;
}

// ---------- Schritte ----------

function dimensionStep(ctx, wall) {
  const g = wall.geometry;
  const d = ctx.d;
  const len = (value) => length(value, d);
  let body = note(tx(
    'Die Masse der Mauer sind in cm eingegeben, gerechnet wird in m. x zählt ab der linken Fundamentkante (Spornspitze) nach rechts zur Erdseite, y ab der Sohle nach oben.',
    'The wall dimensions are entered in cm, the calculation uses m. x is measured from the left footing edge (toe tip) to the right towards the soil, y upwards from the base.',
  ));
  const dims = [
    ['b<sub>L</sub>', g.bL], ['b<sub>W</sub>', g.bW], ['b<sub>Wo</sub>', g.bWtop], ['b<sub>R</sub>', g.bR],
    ['h<sub>FL</sub>', g.hFL], ['h<sub>FM</sub>', g.hFM], ['h<sub>FR</sub>', g.hFR], ['h<sub>W</sub>', g.hW],
  ];
  if (g.crown > 0) dims.push(['ü', g.crown]);
  const alpha = finite(g.alpha) && g.alpha !== 0 ? `, ${escapeHtml(L('Wandneigung', 'wall inclination'))} α = ${plainNum(g.alpha)}°` : '';
  body += given(`${escapeHtml(L('Masse:', 'Dimensions:'))} ${dims.map(([s, v]) => `${s} = ${len(v)} m`).join(', ')}${alpha}; `
    + `${escapeHtml(L('Geländesprung', 'height difference'))} H = ${len(g.H)} m.`);

  const bDigits = inputDigits([g.bL, g.bW, g.bR], ctx.mid);
  const bSum = sumTex([g.bL, g.bW, g.bR], bDigits);
  body += res(resultTex('b', `b_L + b_W + b_R = ${bSum.tex}`, g.b, bDigits, 'm', bSum.calc));
  const dDigits = inputDigits([g.hW, g.hFM], ctx.mid);
  const dSum = sumTex([g.hW, g.hFM], dDigits);
  body += res(resultTex('D', `h_W + h_{FM} = ${dSum.tex}`, g.D, dDigits, 'm', dSum.calc));
  if (finite(g.H)) {
    const tDigits = Math.max(dDigits, inputDigits([g.H], ctx.mid));
    const Dt = fixed(g.D, tDigits);
    const Ht = fixed(g.H, tDigits);
    const raw = Number(Dt) - Number(Ht);
    if (g.D - g.H >= -EPS) body += res(resultTex('T', `D - H = ${Dt} - ${Ht}`, g.T, tDigits, 'm', raw));
    else body += res(resultTex('T', `\\max(0,\\ D - H) = \\max(0,\\ ${Dt} - ${Ht})`, g.T, tDigits, 'm', Math.max(0, raw)));
  }
  body += note(tx(
    'D ist die Tiefe der Fundamentunterkante unter OK Gelände hinter der Mauer; bis dorthin wirkt der aktive Erddruck. T ist die Einbindung unter das Gelände vor der Mauer.',
    'D is the depth of the footing underside below ground level behind the wall; the active earth pressure acts down to there. T is the embedment below the ground in front of the wall.',
  ));
  const axis = wall.axis;
  const xK = fixed(axis.x, inputDigits([axis.x], ctx.mid));
  body += given(`${escapeHtml(L('Kippachse:', 'Overturning axis:'))} ${escapeHtml(axisName(axis.key))}.`);
  body += eq(axis.key === 'toeL' ? `x_K = ${xK}${unit('m')}` : `x_K = ${AXIS_TEX[axis.key]} = ${xK}${unit('m')}`);
  const warn = wall.warnings.filter((w) => ['wallAxisFallback', 'wallEmbedmentMismatch', 'wallBaseAboveSole'].includes(w.code));
  if (warn.length) body += given(msgList(warn, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum eine Kippachse?', 'Why an overturning axis?'), [
      tx('Kippt die Mauer, dreht sie sich um eine Kante in der Sohle. Jede Kraft wirkt dann mit ihrem Abstand zu dieser Kante (Hebel). Üblich ist die vordere Kante des Sporns; die anderen Kanten zeigen, wie stark das Ergebnis von der Wahl abhängt.',
        'If the wall overturns, it rotates about an edge in the base. Every force then acts with its distance to that edge (lever arm). The usual choice is the front edge of the toe; the other edges show how much the result depends on that choice.'),
    ]);
  }
  addStep(ctx, L('Abmessungen und Kippachse', 'Dimensions and overturning axis'), body);
  sketchLast(ctx, 'dimensions', { wall, model: ctx.model, decimals: d });
}

// Fundament oder Wand: Fläche und Schwerpunkt
function bodyStep(ctx, wall, which) {
  const g = wall.geometry;
  const body = wall.bodies[which];
  const m = ctx.mid;
  const isFooting = which === 'footing';
  const S = isFooting ? 'F' : 'W';
  const parts = isFooting ? footingParts(g) : wallParts(g);
  const single = parts.length === 1 && parts[0].shape === 'rect';
  let html = '';
  if (single) {
    html += note(isFooting
      ? tx('Das Fundament ist ein Rechteck; sein Schwerpunkt liegt in der Mitte.', 'The footing is a rectangle; its centroid lies in the middle.')
      : tx('Die Wand ist ein Rechteck auf dem Fundament (ab y = h_FM); ihr Schwerpunkt liegt in der Mitte.', 'The wall stem is a rectangle on the footing (from y = h_FM); its centroid lies in the middle.'));
  } else if (isFooting) {
    html += note(tx(
      'Das Fundament wird in Rechtecke und Dreiecke zerlegt. Jede Teilfläche hat ihren Schwerpunkt; der gemeinsame Schwerpunkt ist das flächengewichtete Mittel.',
      'The footing is split into rectangles and triangles. Each part has its own centroid; the common centroid is the area-weighted mean.',
    ));
  } else {
    html += note(tx(
      'Die Wand steht auf dem Fundament (ab y = h_FM). Ist sie oben schmaler oder geneigt, entsteht ein Trapez: Rechteck und Dreiecke.',
      'The wall stem stands on the footing (from y = h_FM). If it is narrower at the top or inclined, it is a trapezoid: rectangle and triangles.',
    ));
  }
  if (single && partsMatch(parts, body)) {
    const p = parts[0];
    const bT = fixed(p.b, inputDigits([p.b], m));
    const hT = fixed(p.h, inputDigits([p.h], m));
    const aDigits = m;
    if (isFooting) {
      html += res(resultTex('A_F', `b \\cdot h_{FM} = ${bT} \\cdot ${hT}`, body.A, aDigits, 'm^2', Number(bT) * Number(hT)));
      html += res(resultTex('x_F', `\\dfrac{b}{2} = \\dfrac{${bT}}{2}`, body.xs, m, 'm', Number(bT) / 2));
      html += eq(resultTex('y_F', `\\dfrac{h_{FM}}{2} = \\dfrac{${hT}}{2}`, body.ys, m, 'm', Number(hT) / 2).replace(/\\underline\{\\underline\{(.*)\}\}$/, '$1'));
    } else {
      const hTex = g.crown > 0 ? '(h_W + \\text{ü})' : 'h_W';
      const bL = fixed(g.bL, inputDigits([g.bL], m));
      const hF = fixed(g.hFM, inputDigits([g.hFM], m));
      html += res(resultTex('A_W', `b_W \\cdot ${hTex} = ${bT} \\cdot ${hT}`, body.A, aDigits, 'm^2', Number(bT) * Number(hT)));
      html += res(resultTex('x_W', `b_L + \\dfrac{b_W}{2} = ${bL} + \\dfrac{${bT}}{2}`, body.xs, m, 'm', Number(bL) + Number(bT) / 2));
      html += eq(resultTex('y_W', `h_{FM} + \\dfrac{${hTex.replace(/[()]/g, '')}}{2} = ${hF} + \\dfrac{${hT}}{2}`, body.ys, m, 'm', Number(hF) + Number(hT) / 2).replace(/\\underline\{\\underline\{(.*)\}\}$/, '$1'));
    }
  } else if (partsMatch(parts, body)) {
    const rows = parts.map((p, i) => {
      const dims = p.shape === 'rect'
        ? `${htmlNum(p.b, m)} × ${htmlNum(p.h, m)}`
        : `½ × ${htmlNum(p.b, m)} × ${htmlNum(p.h, m)}`;
      const shape = p.shape === 'rect' ? L('Rechteck', 'rectangle') : L('Dreieck', 'triangle');
      const name = L(...p.name);
      const label = name === shape || name.startsWith(shape) ? name : `${name}, ${shape}`;
      return row([td(`${partNo(i + 1)}${escapeHtml(label)} ${dims}`), td(htmlNum(p.A, m), 'num'), td(htmlNum(p.x, m), 'num'), td(htmlNum(p.y, m), 'num'), td(htmlNum(p.A * p.x, m), 'num'), td(htmlNum(p.A * p.y, m), 'num')]);
    });
    const Ax = parts.reduce((s, p) => s + p.A * p.x, 0);
    const Ay = parts.reduce((s, p) => s + p.A * p.y, 0);
    rows.push(row([td('Σ'), td(htmlNum(body.A, m), 'num'), td(''), td(''), td(htmlNum(Ax, m), 'num'), td(htmlNum(Ay, m), 'num')], 'sum'));
    html += tableHtml([
      th(escapeHtml(L('Teilfläche (Masse in m)', 'Part (dimensions in m)'))), th('A [m²]', true), th('x [m]', true), th('y [m]', true),
      th('A·x [m³]', true), th('A·y [m³]', true),
    ], rows);
    const sum = sumLine(parts.map((p) => p.A), m);
    html += res(resultTex(`A_${S}`, `\\Sigma A_i = ${sum.tex}`, body.A, m, 'm^2', sum.calc));
    html += res(resultTex(`x_${S}`, `\\dfrac{\\Sigma A_i \\cdot x_i}{A_${S}} = \\dfrac{${fixed(Ax, m)}}{${fixed(body.A, m)}}`, body.xs, m, 'm', shown(Ax, m) / shown(body.A, m)));
    const yLine = resultTex(`y_${S}`, `\\dfrac{\\Sigma A_i \\cdot y_i}{A_${S}} = \\dfrac{${fixed(Ay, m)}}{${fixed(body.A, m)}}`, body.ys, m, 'm', shown(Ay, m) / shown(body.A, m));
    html += eq(yLine.replace(/\\underline\{\\underline\{(.*)\}\}$/, '$1'));
  } else {
    // Sollte nicht vorkommen: Werte direkt aus dem Rechenmodul (Schwerpunkt aus den Eckpunkten)
    html += given(tx('Fläche und Schwerpunkt aus den Eckpunkten:', 'Area and centroid from the corner points:'));
    html += res(`A_${S} = ${underlined(`${fixed(body.A, m)}${unit('m^2')}`)}`);
    html += res(`x_${S} = ${underlined(`${fixed(body.xs, m)}${unit('m')}`)}`);
    html += eq(`y_${S} = ${fixed(body.ys, m)}${unit('m')}`);
  }
  if (ctx.explain) {
    html += why(tx('Warum Teilflächen?', 'Why split into parts?'), [
      tx('Für Rechteck und Dreieck kennt man den Schwerpunkt: Rechteck in der Mitte, Dreieck auf einem Drittel der Höhe bzw. Breite von der langen Seite aus. Der Schwerpunkt der ganzen Fläche ist Σ(A·x)/ΣA.',
        'The centroid of a rectangle and a triangle is known: rectangle in the middle, triangle at one third of the height or width from the long side. The centroid of the whole area is Σ(A·x)/ΣA.'),
    ]);
  }
  const title = isFooting ? L('Fundament: Fläche und Schwerpunkt', 'Footing: area and centroid') : L('Wand: Fläche und Schwerpunkt', 'Wall stem: area and centroid');
  addStep(ctx, title, html);
  sketchLast(ctx, 'bodies', { wall, model: ctx.model, decimals: ctx.d, which, parts: partsMatch(parts, body) ? parts : null });
}

function weightStep(ctx, wall, sym) {
  const { footing: F, wall: W, total } = wall.bodies;
  const m = ctx.mid;
  const d = ctx.d;
  let body = note(tx(
    `Beton wiegt γ = ${wall.bodies.gamma} kN/m³. Gerechnet wird je Meter Mauer; das Gewicht wirkt im gemeinsamen Schwerpunkt von Fundament und Wand.`,
    `Concrete weighs γ = ${wall.bodies.gamma} kN/m³. The calculation is per metre of wall; the weight acts at the common centroid of footing and stem.`,
  ));
  const aF = fixed(F.A, m);
  const aW = fixed(W.A, m);
  body += res(resultTex('A', `A_F + A_W = ${aF} + ${aW}`, total.A, m, 'm^2', Number(aF) + Number(aW)));
  const xF = fixed(F.xs, m);
  const xW = fixed(W.xs, m);
  const At = fixed(total.A, m);
  body += res(resultTex(sym.xc, `\\dfrac{A_F \\cdot x_F + A_W \\cdot x_W}{A} = \\dfrac{${aF} \\cdot ${xF} + ${aW} \\cdot ${xW}}{${At}}`, total.xs, m, 'm',
    (Number(aF) * Number(xF) + Number(aW) * Number(xW)) / Number(At)));
  const yF = fixed(F.ys, m);
  const yW = fixed(W.ys, m);
  body += eq(resultTex(sym.yc, `\\dfrac{${aF} \\cdot ${yF} + ${aW} \\cdot ${yW}}{${At}}`, total.ys, m, 'm',
    (Number(aF) * Number(yF) + Number(aW) * Number(yW)) / Number(At)).replace(/\\underline\{\\underline\{(.*)\}\}$/, '$1'));
  body += res(resultTex(sym.Gc, `${L('\\gamma_{\\text{Beton}}', '\\gamma_{\\text{concrete}}')} \\cdot A =${plainNum(wall.bodies.gamma)} \\cdot ${At}`, total.G, d, 'kN/m', wall.bodies.gamma * Number(At)));
  if (Math.abs(wall.axis.x) > EPS) {
    const xc = fixed(total.xs, m);
    const xK = fixed(wall.axis.x, m);
    body += res(resultTex(sym.ac, `${sym.xc} - x_K = ${xc} - ${xK}`, total.lever, m, 'm', Number(xc) - Number(xK)));
  }
  if (ctx.explain) {
    body += why(tx('Wozu der Schwerpunkt?', 'What is the centroid for?'), [
      tx('Beim Kippen zählt das Eigengewicht mit seinem Hebel zur Kippachse, beim Sohldruck mit seiner Lage zur Fundamentmitte. Beides liest man am Schwerpunkt ab.',
        'For overturning, the self-weight counts with its lever arm to the overturning axis; for the base pressure, with its position relative to the middle of the footing. Both are read off at the centroid.'),
    ]);
  }
  addStep(ctx, L('Eigengewicht der Stützmauer', 'Self-weight of the retaining wall'), body);
  sketchLast(ctx, 'weight', { wall, model: ctx.model, decimals: d });
}

function faceLabel(face) {
  const where = face.side === 'passive' ? L('Sporn', 'toe') : L('Ferse', 'heel');
  const nr = face.piece > 0 ? `${face.nr}.${face.piece + 1}` : `${face.nr}`;
  const wet = face.wet ? L(', unter GWS (γ′)', ', below groundwater (γ′)') : '';
  return `${where}, ${L('Schicht', 'layer')} ${nr}${wet}`;
}

function soilStep(ctx, wall, sym) {
  const loads = wall.earthLoads;
  const m = ctx.mid;
  const d = ctx.d;
  const slope = Math.abs(loads.betaActive || 0) > EPS;
  // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erde über der Ferse nur bis OK Gelände an der Wand
  const pp = wall.pressurePlane;
  const back = Boolean(pp && pp.route === 'back' && pp.heelPossible);
  let body = note(tx(
    back
      ? 'Der Boden über der Ferse (zwischen Wandrückseite, Fersenkante und OK Gelände an der Wand) und über dem Sporn drückt mit seinem Gewicht auf das Fundament. Der Erddruck wirkt auf den Wandrücken; der Erdkeil über OK Gelände an der Wand zählt darum nicht als Gewicht.'
      : loads.heelPlane
        ? `Der Boden über der Ferse – zwischen Wandrückseite, der lotrechten Ebene durch das Fersenende und dem Gelände${slope ? ' (mit dem Geländekeil)' : ''} – und der Boden über dem Sporn drücken mit ihrem Gewicht auf das Fundament. Der Erddruck wirkt erst auf diese Ebene.`
        : 'Der Boden über der Ferse (zwischen Wandrückseite, Fersenkante und Gelände) und über dem Sporn drückt mit seinem Gewicht auf das Fundament.',
    back
      ? 'The soil above the heel (between the back of the wall, the heel edge and ground level at the wall) and above the toe presses on the footing with its weight. The earth pressure acts on the back of the wall, so the soil wedge above ground level at the wall does not count as weight.'
      : loads.heelPlane
        ? `The soil above the heel – between the back of the wall, the vertical plane through the heel end and the ground surface${slope ? ' (including the ground wedge)' : ''} – and the soil above the toe press on the footing with their weight. The earth pressure acts on that plane.`
        : 'The soil above the heel (between the back of the wall, the heel edge and the ground surface) and above the toe presses on the footing with its weight.',
  ));
  if (!loads.faces.length || !loads.total) {
    body += given(tx('Auf dem Fundament liegt kein Boden.', 'There is no soil on the footing.'));
    addStep(ctx, L('Erdlast über Ferse und Sporn', 'Soil load on heel and toe'), body);
    return;
  }
  const rows = loads.faces.map((f, i) => row([
    td(`${partNo(i + 1)}${escapeHtml(faceLabel(f))}`), td(plainNum(f.gamma), 'num'), td(htmlNum(f.A, m), 'num'), td(htmlNum(f.G, d), 'num'),
    td(htmlNum(f.xs, m), 'num'), td(htmlNum(f.G * f.xs, d), 'num'),
  ]));
  const Gx = loads.faces.reduce((s, f) => s + f.G * f.xs, 0);
  rows.push(row([td('Σ'), td(''), td(''), td(htmlNum(loads.total.G, d), 'num'), td(''), td(htmlNum(Gx, d), 'num')], 'sum'));
  body += tableHtml([
    th(escapeHtml(L('Erdkörper', 'Soil body'))), th('γ [kN/m³]', true), th('A [m²]', true), th('G = γ·A [kN/m]', true), th('x [m]', true), th('G·x [kNm/m]', true),
  ], rows);
  const sum = sumLine(loads.faces.map((f) => f.G), d);
  body += res(resultTex(sym.Gs, `\\Sigma G_i = ${sum.tex}`, loads.total.G, d, 'kN/m', sum.calc));
  body += res(resultTex(sym.xs, `\\dfrac{\\Sigma G_i \\cdot x_i}{${sym.Gs}} = \\dfrac{${fixed(Gx, d)}}{${fixed(loads.total.G, d)}}`, loads.total.xs, m, 'm', shown(Gx, d) / shown(loads.total.G, d)));
  if (Math.abs(wall.axis.x) > EPS) {
    const xs = fixed(loads.total.xs, m);
    const xK = fixed(wall.axis.x, m);
    body += res(resultTex(sym.as, `${sym.xs} - x_K = ${xs} - ${xK}`, loads.total.lever, m, 'm', Number(xs) - Number(xK)));
  }
  if (loads.faces.some((f) => f.wet)) {
    body += note(tx('Unter dem Grundwasserspiegel zählt der Boden mit γ′ = γ − γ_w (Auftrieb).', 'Below the groundwater level the soil counts with γ′ = γ − γ_w (buoyancy).'));
  }
  if (ctx.explain) {
    body += why(tx('Warum hilft der Boden auf der Ferse?', 'Why does the soil on the heel help?'), [
      tx('Der Boden über der Ferse steht auf dem Fundament und drückt es nach unten. Er liegt hinter der Kippachse und hält die Mauer deshalb gegen das Kippen und gibt Reibung in der Sohle. Darum hat eine Winkelstützmauer eine lange Ferse.',
        'The soil above the heel stands on the footing and presses it down. It lies behind the overturning axis and therefore holds the wall against overturning and provides friction in the base. That is why a cantilever retaining wall has a long heel.'),
    ]);
  }
  addStep(ctx, L('Erdlast über Ferse und Sporn', 'Soil load on heel and toe'), body);
  sketchLast(ctx, 'soilLoad', { wall, model: ctx.model, decimals: d });
}

function surchargeStep(ctx, wall) {
  const s = wall.surcharge;
  const g = wall.geometry;
  const m = ctx.mid;
  const d = ctx.d;
  let body = note(tx('Die Auflast q wirkt auf dem Gelände über der Ferse, also auf der Breite b_R.', 'The surcharge q acts on the ground above the heel, i.e. on the width b_R.'));
  const bR = fixed(g.bR, inputDigits([g.bR], m));
  body += res(resultTex('G_q', `q \\cdot b_R = ${plainNum(s.q)} \\cdot ${bR}`, s.G, d, 'kN/m', s.q * Number(bR)));
  const bL = fixed(g.bL, inputDigits([g.bL], m));
  const bW = fixed(g.bW, inputDigits([g.bW], m));
  body += res(resultTex('x_q', `b_L + b_W + \\dfrac{b_R}{2} = ${bL} + ${bW} + \\dfrac{${bR}}{2}`, s.x, m, 'm', Number(bL) + Number(bW) + Number(bR) / 2));
  if (Math.abs(wall.axis.x) > EPS) {
    const xq = fixed(s.x, m);
    const xK = fixed(wall.axis.x, m);
    body += res(resultTex('a_q', `x_q - x_K = ${xq} - ${xK}`, s.lever, m, 'm', Number(xq) - Number(xK)));
  }
  const cat = escapeHtml(s.category || '–');
  if (s.resisting) {
    body += given(`${escapeHtml(L('Kategorie', 'Category'))} ${cat}: ${tx('ständige Auflast – sie zählt beim Kippen und Gleiten als haltendes Gewicht.', 'permanent surcharge – it counts as a holding weight for overturning and sliding.')}`);
  } else if (s.M < 0) {
    body += given(`${escapeHtml(L('Kategorie', 'Category'))} ${cat}: ${tx('Die Auflast liegt vor der Kippachse und wirkt beim Kippen treibend.', 'The surcharge lies in front of the overturning axis and acts as a driving load for overturning.')}`);
  } else {
    body += given(`${escapeHtml(L('Kategorie', 'Category'))} ${cat}: ${tx('veränderliche Auflast – sie zählt beim Kippen und Gleiten nicht als haltendes Gewicht.', 'variable surcharge – it does not count as a holding weight for overturning and sliding.')}`);
  }
  body += note(tx('Im Erddruck wirkt die Auflast immer; beim Sohldruck zählt sie voll als senkrechte Last.', 'In the earth pressure the surcharge always acts; for the base pressure it counts fully as a vertical load.'));
  if (ctx.explain) {
    body += why(tx('Warum zählt eine Verkehrslast nicht als Gewicht?', 'Why does a live load not count as weight?'), [
      tx('Eine veränderliche Last kann fehlen. Sie darf die Mauer nicht halten, weil sie im ungünstigen Moment nicht da ist; den Erddruck erhöht sie aber, solange sie da ist.',
        'A variable load may be absent. It must not hold the wall, because it may be missing at the unfavourable moment; but it increases the earth pressure while it is there.'),
    ]);
  }
  addStep(ctx, L('Auflast auf der Ferse', 'Surcharge on the heel'), body);
  sketchLast(ctx, 'surcharge', { wall, model: ctx.model, decimals: d });
}

// Symbole der Druckanteile wie in den Erddruck-Schritten (solution.js): E_ah1 (aktiv, Schicht 1), E_ah1.1 (Teilschicht
// unter dem GWS), E_aq1 (Anteil der Auflast im Rechteck), E_c1 (aktive Kohäsion), E_w1 (Wasser), E_ph1 (passiv)
function pressureSymbols(pressures) {
  return pressures.map((p) => {
    const idx = p.piece > 0 ? `${p.nr}.${p.piece}` : `${p.nr}`;
    let base = 'ah';
    if (p.side === 'water') base = 'w';
    else if (p.side === 'passive') base = 'ph';
    else if (p.type === 'cohesion') base = 'c';
    else if (p.type === 'surcharge') base = 'aq';
    return { tex: `E_{\\text{${base}${idx}}}`, html: `E<sub>${base}${idx}</sub>` };
  });
}

const FORMS = {
  rect: ['Rechteck', 'rectangle'],
  surcharge: ['Rechteck aus der Auflast', 'rectangle from the surcharge'],
  tri: ['Dreieck', 'triangle'],
  cohesion: ['Kohäsion', 'cohesion'],
  water: ['Wasser', 'water'],
};
function formText(p) {
  const form = FORMS[p.type] ? L(...FORMS[p.type]) : String(p.type);
  if (p.source === 'min') return `${form} (${L('Mindesterddruck', 'minimum earth pressure')})`;
  if (p.side === 'passive') return `${form}, ${L('passiv', 'passive')}`;
  if (p.side === 'water') return p.resisting ? L('Wasser, vor der Wand', 'water, in front of the wall') : L('Wasser (netto)', 'water (net)');
  return form;
}

function minPressureLayers(wall) {
  const set = new Set();
  for (const p of wall.pressures) if (p.source === 'min') set.add(p.nr);
  return [...set];
}

function pressureStep(ctx, wall) {
  const m = ctx.mid;
  const d = ctx.d;
  const D = fixed(wall.geometry.D, m);
  let body = note(tx(
    'Die Kräfte der Erddruck-Anteile stammen aus der Erddruckberechnung. z ist die Tiefe des Angriffspunkts unter OK Gelände an der Wand; der Hebel zur Sohle (und damit zu jeder Kippachse) ist h = D − z.',
    'The forces of the earth pressure components come from the earth pressure calculation. z is the depth of the point of action below ground level at the wall; the lever arm to the base (and so to every overturning axis) is h = D − z.',
  ));
  const plane = wall.pressurePlane;
  if (plane && plane.heel) {
    const x = fixed(plane.x, m);
    const top = fixed(plane.topY, m);
    const raise = Math.abs(plane.raise) > EPS;
    body += given(tx(
      `Der Erddruck wirkt waagrecht auf die lotrechte Ebene durch das Fersenende (x = ${x} m). Sie reicht von der Sohle bis zum Gelände: ${raise ? `D + b′·tan β = ${top} m, mit b′ = ${fixed(plane.run, m)} m von der Wand bis zum Fersenende; z beginnt deshalb bei ${fixed(-plane.raise, m)} m` : `${top} m`}.`,
      `The earth pressure acts horizontally on the vertical plane through the heel end (x = ${x} m). It reaches from the base to the ground surface: ${raise ? `D + b′·tan β = ${top} m, with b′ = ${fixed(plane.run, m)} m from the wall to the heel end; z therefore starts at ${fixed(-plane.raise, m)} m` : `${top} m`}.`,
    ).replace(/-(\d)/g, '−$1'));
  }
  if (plane && plane.route === 'back' && plane.heelPossible) {
    const incl = Math.abs(plane.alpha) > EPS;
    // auch in der Prüfungsansicht sichtbar (given): gewählter Weg und der Weg des Skripts
    body += given(tx(
      `Gewählt: Erddruck auf den Wandrücken${incl ? ` (Wandneigung α = ${plane.alpha}°)` : ''}, von OK Gelände an der Wand bis zur Sohle: D = ${D} m. Das Skript (Kap. 10) setzt ihn auf die lotrechte Ebene durch das Fersenende an und zählt die Erde bis dorthin als Gewicht (Wahl „Ebene durch das Fersenende“).`,
      `Chosen: earth pressure on the back of the wall${incl ? ` (wall inclination α = ${plane.alpha}°)` : ''}, from ground level at the wall down to the base: D = ${D} m. The course notes (chapter 10) apply it to the vertical plane through the heel end and count the soil up to it as weight (option “plane through the heel end”).`,
    ).replace(/-(\d)/g, '−$1'));
  }
  if (plane && plane.matches === false) body += given(msgList(wall.warnings.filter((w) => w.code === 'wallPlaneMismatch'), ctx.d));
  if (!wall.pressures.length) {
    body += given(tx('Auf die Mauer wirkt kein Erddruck.', 'No earth pressure acts on the wall.'));
    addStep(ctx, L('Erddruck-Anteile und Hebel', 'Earth pressure components and lever arms'), body);
    return;
  }
  const syms = pressureSymbols(wall.pressures);
  const rows = wall.pressures.map((p, i) => row([
    td(syms[i].html), td(escapeHtml(formText(p))), td(htmlNum(p.F, d), 'num'), td(htmlNum(p.z, m), 'num'), td(htmlNum(p.lever, m), 'num'),
  ]));
  body += tableHtml([th(escapeHtml(L('Anteil', 'Component'))), th(escapeHtml(L('Art', 'Type'))), th('F [kN/m]', true), th('z [m]', true), th(`h = D − z [m]`, true)], rows);
  body += eq(`h = D - z,\\qquad D = ${D}${unit('m')}`);
  const minLayers = minPressureLayers(wall);
  if (minLayers.length) {
    const list = minLayers.join(', ');
    body += given(tx(
      `In Schicht ${list} ist der Mindesterddruck massgebend: Rechteck und Dreieck kommen aus seinen Ordinaten, ohne Abzug der Kohäsion. Kippen und Gleiten rechnen damit.`,
      `In layer ${list} the minimum earth pressure governs: rectangle and triangle come from its ordinates, without deducting cohesion. Overturning and sliding use it.`,
    ));
  }
  if (wall.pressures.some((p) => p.type === 'surcharge')) {
    body += note(tx(
      'Aus dem Rechteck jeder Schicht ist der Anteil der Auflast K·q·h abgetrennt (E_aq): Er bekommt im Nachweis den Faktor der Auflast.',
      'The share of the surcharge K·q·h is split off the rectangle of each layer (E_aq): it gets the factor of the surcharge in the checks.',
    ));
  }
  if (wall.pressures.some((p) => p.type === 'cohesion' && p.side === 'active')) {
    body += note(tx(
      'Die Kohäsion vermindert den aktiven Erddruck. Sie steht als eigener Anteil E_c da; er wird beim Kippen und Gleiten vom treibenden Erddruck abgezogen.',
      'Cohesion reduces the active earth pressure. It is listed as its own component E_c, which is deducted from the driving earth pressure for overturning and sliding.',
    ));
  }
  if (ctx.explain) {
    body += why(tx('Warum Rechteck und Dreieck?', 'Why rectangle and triangle?'), [
      tx('Der Erddruck in einer Schicht nimmt linear mit der Tiefe zu. Man teilt die Fläche in ein Rechteck (Wert oben, Angriff in halber Schichthöhe) und ein Dreieck (Zuwachs, Angriff auf zwei Dritteln der Schichthöhe von oben). So hat jeder Teil einen einfachen Angriffspunkt.',
        'Within a layer the earth pressure increases linearly with depth. The area is split into a rectangle (value at the top, acting at half the layer height) and a triangle (increase, acting at two thirds of the layer height from the top). Each part then has a simple point of action.'),
    ]);
  }
  addStep(ctx, L('Erddruck-Anteile und Hebel', 'Earth pressure components and lever arms'), body);
  sketchLast(ctx, 'pressures', { wall, model: ctx.model, decimals: d });
}

const USE_TEXT = {
  stab: ['haltend', 'holding'],
  drive: ['kippend', 'overturning'],
  passive: ['haltend (passiv, × 0.7)', 'holding (passive, × 0.7)'],
  cohesion: ['Kohäsion (vom Kippmoment abgezogen)', 'cohesion (deducted from the overturning moment)'],
};
const GROUP_TEXT = {
  surcharge: ['kippend (aus der Auflast)', 'overturning (from the surcharge)'],
  water: ['kippend (Wasser)', 'overturning (water)'],
};

// Antrieb getrennt nach Faktor (retaining-wall.js drivingParts): Boden γ_E·(E − c), Auflast γ_Q bzw. γ_G, Wasser γ_W.
// v: { total, earth, coh, surcharge, surchargeNet, water, gE, gQ, gW, favourable }; s: Symbole { total, E, c, q, w }.
// Ohne Auflast- und Wasseranteil bleibt die Form γ_E·(Σ − c) wie bisher.
function driveDesign(v, d, s) {
  const split = v.surcharge > 0 || v.water > 0;
  const E = split ? s.E : s.total;
  const e = fixed(split ? v.earth : v.total, d);
  const c = fixed(v.coh, d);
  const sym = [];
  const mid = [];
  let calc = 0;
  if (!split || v.earth > EPS || v.coh > EPS) {
    sym.push(v.coh > 0 ? `\\gamma_E \\cdot (${E} - ${s.c})` : `\\gamma_E \\cdot ${E}`);
    if (v.coh > 0 && Number(e) - Number(c) < 0) mid.push(`${factorText(v.gE)} \\cdot \\max(0,\\ ${e} - ${c})`);
    else if (v.coh > 0) mid.push(`${factorText(v.gE)} \\cdot (${e} - ${c})`);
    else mid.push(`${factorText(v.gE)} \\cdot ${e}`);
    calc += v.gE * Math.max(0, Number(e) - (v.coh > 0 ? Number(c) : 0));
  }
  if (v.surcharge > 0) {
    const q = fixed(v.surchargeNet, d);
    sym.push(`${v.favourable ? '\\gamma_G' : '\\gamma_Q'} \\cdot ${s.q}`);
    mid.push(`${factorText(v.gQ)} \\cdot ${q}`);
    calc += v.gQ * Number(q);
  }
  if (v.water > 0) {
    const w = fixed(v.water, d);
    sym.push(`\\gamma_W \\cdot ${s.w}`);
    mid.push(`${factorText(v.gW)} \\cdot ${w}`);
    calc += v.gW * Number(w);
  }
  return { split, sym: sym.join(' + '), mid: mid.join(' + '), calc };
}

// Feste Faktoren auf den Antrieb aus der Auflast und dem Wasser (nur wenn es die Anteile gibt)
function fixedDriveFactors(v) {
  const parts = [];
  if (v.surcharge > 0) {
    parts.push(v.favourable
      ? tx(`Erddruck aus der ständigen Auflast × γ_G = ${factorText(v.gQ)}`, `earth pressure from the permanent surcharge × γ_G = ${factorText(v.gQ)}`)
      : tx(`Erddruck aus der veränderlichen Auflast × γ_Q = ${factorText(v.gQ)}`, `earth pressure from the variable surcharge × γ_Q = ${factorText(v.gQ)}`));
  }
  if (v.water > 0) parts.push(tx(`Wasserdruck × γ_W = ${factorText(v.gW)}`, `water pressure × γ_W = ${factorText(v.gW)}`));
  if (!parts.length) return '';
  return given(`${escapeHtml(L('Feste Faktoren:', 'Fixed factors:'))} ${parts.join('; ')}.`);
}

// Rest der Kohäsion mindert den Anteil der Auflast (nie das Wasser)
function cohesionRestNote(v) {
  if (!(v.surcharge > 0) || !(v.coh > v.earth + EPS)) return '';
  return note(tx(
    'Die Kohäsion ist grösser als der Anteil aus dem Boden; der Rest mindert den Anteil aus der Auflast (das Wasser nie).',
    'The cohesion exceeds the share from the soil; the remainder reduces the share from the surcharge (never the water).',
  ));
}

function momentStep(ctx, wall, sym) {
  const d = ctx.d;
  const m = ctx.mid;
  const syms = pressureSymbols(wall.pressures);
  const rows = wall.moments.rows.map((r) => {
    let name;
    if (r.kind === 'concrete') name = sym.hGc;
    else if (r.kind === 'soil') name = sym.hGs;
    else if (r.kind === 'surcharge') name = 'G<sub>q</sub>';
    else {
      const p = wall.pressures[r.pressure];
      name = `${syms[r.pressure].html} ${escapeHtml(formText(p))}`;
    }
    let use;
    if (r.use === 'drive' && GROUP_TEXT[r.group]) use = L(...GROUP_TEXT[r.group]);
    else if (USE_TEXT[r.use]) use = L(...USE_TEXT[r.use]);
    else if (r.kind === 'surcharge') use = L('nicht angesetzt (veränderlich)', 'not counted (variable)');
    else use = L('ohne Hebel', 'no lever arm');
    // Farbe nur als Zusatz zu Pfeil und Text (css/solution.css): ↓ haltend grün, ↑ kippend rot; Zeilen, die im Nachweis
    // nicht zählen (veränderliche Auflast, ohne Hebel), bleiben neutral
    const tone = USE_TEXT[r.use] ? (r.down ? 'gb-m-hold' : 'gb-m-tip') : '';
    return row([td(name), td(htmlNum(Math.abs(r.F), d), 'num'), td(htmlNum(Math.abs(r.lever), m), 'num'), td(htmlNum(Math.abs(r.M), d), 'num'),
      td(r.down ? '↓' : '↑', 'c'), td(escapeHtml(use))], tone);
  });
  let body = note(tx(
    'Jede Kraft mal ihren Hebel zur Kippachse gibt ein Moment. ↓ hält die Mauer (dreht sie zurück auf den Boden), ↑ kippt sie.',
    'Each force times its lever arm to the overturning axis gives a moment. ↓ holds the wall (turns it back onto the ground), ↑ overturns it.',
  ));
  body += tableHtml([th(escapeHtml(L('Teil', 'Part'))), th('F [kN/m]', true), th(escapeHtml(L('Hebel [m]', 'Lever [m]')), true), th('M [kNm/m]', true), th(''), th(escapeHtml(L('Wirkung', 'Effect')))], rows);
  const pick = (use) => wall.moments.rows.filter((r) => r.use === use).map((r) => Math.abs(r.M));
  const sums = wall.moments.sums;
  const line = (lhs, values, value) => {
    if (!values.length) return res(`${lhs} = ${underlined(`${fixed(0, d)}${unit('kNm/m')}`)}`);
    if (values.length === 1) return res(`${lhs} = ${underlined(`${fixed(value, d)}${unit('kNm/m')}`)}`);
    const s = sumLine(values, d);
    return res(resultTex(lhs, s.tex, value, d, 'kNm/m', s.calc));
  };
  body += line('\\Sigma M_{\\text{stb}}', pick('stab'), sums.stabRaw);
  if (sums.passiveRaw > 0) body += line('\\Sigma M_{\\text{p}}', pick('passive'), sums.passiveRaw);
  body += line('\\Sigma M_{\\text{dst}}', pick('drive'), sums.driveRaw);
  const pickGroup = (group) => wall.moments.rows.filter((r) => r.use === 'drive' && r.group === group).map((r) => Math.abs(r.M));
  if (sums.surchargeRaw > 0) body += line('\\Sigma M_{\\text{q}}', pickGroup('surcharge'), sums.surchargeRaw);
  if (sums.waterRaw > 0) body += line('\\Sigma M_{\\text{w}}', pickGroup('water'), sums.waterRaw);
  if (sums.cohesionRaw > 0) body += line('\\Sigma M_{\\text{c}}', pick('cohesion'), sums.cohesionRaw);
  const extra = sums.surchargeRaw > 0 || sums.waterRaw > 0;
  body += note(extra
    ? tx('stb: haltende Gewichte (und ständige Auflast), p: passiver Erddruck, dst: alle kippenden Anteile, davon q: aus der Auflast und w: Wasser; c: Kohäsion.',
      'stb: holding weights (and permanent surcharge), p: passive earth pressure, dst: all overturning components, of which q: from the surcharge and w: water; c: cohesion.')
    : tx('stb: haltende Gewichte (und ständige Auflast), p: passiver Erddruck, dst: kippende Anteile, c: Kohäsion.',
      'stb: holding weights (and permanent surcharge), p: passive earth pressure, dst: overturning components, c: cohesion.'));
  if (ctx.explain) {
    body += why(tx('Warum getrennte Summen?', 'Why separate sums?'), [
      tx('Die Summen bekommen im Nachweis verschiedene Faktoren: Gewichte γ_stabil, der passive Erddruck nur 0.7 (er stellt sich erst bei einer Verschiebung ein), der kippende Erddruck aus dem Boden γ_E, der aus der Auflast den Faktor der Auflast und das Wasser seinen eigenen Faktor.',
        'The sums get different factors in the check: weights γ_stab, the passive earth pressure only 0.7 (it only develops with a displacement), the overturning earth pressure from the soil γ_E, the one from the surcharge the factor of the surcharge and the water its own factor.'),
    ]);
  }
  addStep(ctx, L('Momente um die Kippachse', 'Moments about the overturning axis'), body);
  sketchLast(ctx, 'moments', { wall, model: ctx.model, decimals: d });
}

function tippingStep(ctx, wall, sym) {
  const t = wall.tipping;
  const d = ctx.d;
  let body = given(`${escapeHtml(L('Partialfaktoren (Eingabe):', 'Partial factors (input):'))} γ<sub>${escapeHtml(L('stabil', 'stab'))}</sub> = ${factorText(t.gammaStab)}, γ<sub>E</sub> = ${factorText(t.gammaE)}; `
    + `${escapeHtml(L('passiver Erddruck × ', 'passive earth pressure × '))}${factorText(t.gammaPassive)}.`);
  const dv = {
    total: t.driveRaw, earth: t.earthRaw, coh: t.cohesionRaw, surcharge: t.surchargeRaw, surchargeNet: t.surchargeNetRaw, water: t.waterRaw,
    gE: t.gammaE, gQ: t.gammaQ, gW: t.gammaW, favourable: Boolean(wall.surcharge && wall.surcharge.favourable),
  };
  body += fixedDriveFactors(dv);
  const dd = driveDesign(dv, d, { total: '\\Sigma M_{\\text{dst}}', E: '\\Sigma M_{\\text{E}}', c: '\\Sigma M_{\\text{c}}', q: '\\Sigma M_{\\text{q}}', w: '\\Sigma M_{\\text{w}}' });
  const parts = [`${sym.gStab} \\cdot \\Sigma M_{\\text{stb}}`];
  if (t.passiveRaw > 0) parts.push(`${factorText(t.gammaPassive)} \\cdot \\Sigma M_{\\text{p}}`);
  body += eq(`F_K = \\dfrac{${parts.join(' + ')}}{${dd.sym}} \\ge ${factorText(WALL_REQUIRED)}`);
  const stab = fixed(t.stabRaw, d);
  const pas = fixed(t.passiveRaw, d);
  let mid = `${factorText(t.gammaStab)} \\cdot ${stab}`;
  let calc = t.gammaStab * Number(stab);
  if (t.passiveRaw > 0) {
    mid += ` + ${factorText(t.gammaPassive)} \\cdot ${pas}`;
    calc += t.gammaPassive * Number(pas);
  }
  body += res(resultTex('M_{\\text{stb},d}', mid, t.MstabDesign, d, 'kNm/m', calc));
  if (dd.split) {
    const minus = [fixed(t.driveRaw, d)];
    const minusSym = ['\\Sigma M_{\\text{dst}}'];
    if (t.surchargeRaw > 0) { minus.push(fixed(t.surchargeRaw, d)); minusSym.push('\\Sigma M_{\\text{q}}'); }
    if (t.waterRaw > 0) { minus.push(fixed(t.waterRaw, d)); minusSym.push('\\Sigma M_{\\text{w}}'); }
    const eCalc = minus.reduce((s, v, i) => (i ? s - Number(v) : Number(v)), 0);
    body += res(resultTex('\\Sigma M_{\\text{E}}', `${minusSym.join(' - ')} = ${minus.join(' - ')}`, t.earthRaw, d, 'kNm/m', eCalc));
  }
  body += res(resultTex('M_{\\text{dst},d}', dd.mid, t.MdriveDesign, d, 'kNm/m', dd.calc));
  body += cohesionRestNote(dv);
  if (t.noDrive) {
    body += res(`F_K = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`);
    body += note(tx('Kein Moment kippt die Mauer: Kippen ist erfüllt.', 'No moment overturns the wall: overturning is satisfied.'));
  } else {
    const digits = safetyDigits(t.S, t.ok, ctx.mid);
    const a = fixed(t.MstabDesign, d);
    const b = fixed(t.MdriveDesign, d);
    body += res(`${resultTex('F_K', `\\dfrac{M_{\\text{stb},d}}{M_{\\text{dst},d}} = \\dfrac{${a}}{${b}}`, t.S, digits, '', Number(a) / Number(b))} ${t.ok ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(t.ok)}`);
    body += note(t.ok
      ? tx('Die haltenden Momente überwiegen: Kippen ist erfüllt.', 'The holding moments prevail: overturning is satisfied.')
      : tx('Die kippenden Momente überwiegen: Kippen ist nicht erfüllt.', 'The overturning moments prevail: overturning is not satisfied.'));
  }
  if (minPressureLayers(wall).length) {
    body += note(tx('Der Antrieb enthält den Mindesterddruck (siehe Erddruck-Anteile).', 'The driving moment contains the minimum earth pressure (see earth pressure components).'));
  }
  if (ctx.explain) {
    body += why(tx('Warum die Faktoren?', 'Why the factors?'), [
      tx(`Haltende Momente werden abgemindert (× ${factorText(t.gammaStab)}), treibende erhöht (Erddruck aus dem Boden × ${factorText(t.gammaE)}). Der passive Erddruck zählt nur zu ${factorText(t.gammaPassive)}, weil er sich erst bei einer Bewegung der Mauer voll aufbaut. Ist F_K ≥ 1.0, hält die Mauer auch mit diesen Faktoren.`,
        `Holding moments are reduced (× ${factorText(t.gammaStab)}), driving ones increased (earth pressure from the soil × ${factorText(t.gammaE)}). The passive earth pressure counts only ${factorText(t.gammaPassive)}, because it only fully develops when the wall moves. If F_K ≥ 1.0, the wall holds even with these factors.`),
    ]);
  }
  addStep(ctx, L('Kippen', 'Overturning'), body);
  sketchLast(ctx, 'tipping', { wall, model: ctx.model, decimals: d });
}

function slidingStep(ctx, wall, sym) {
  const s = wall.sliding;
  const d = ctx.d;
  const m = ctx.mid;
  let body = given(`${escapeHtml(L('Sohle in Schicht', 'Base in layer'))} ${s.sole.nr}: φ = ${plainNum(s.sole.phi)}°, c = ${plainNum(s.sole.c)} kN/m²; `
    + `γ<sub>φ</sub> = ${factorText(s.gammaPhi)}${s.cohesionUsed ? `, γ<sub>c</sub> = ${factorText(s.gammaC)}` : ''}, γ<sub>E</sub> = ${factorText(s.gammaE)}.`);
  const dv = {
    total: s.EAct, earth: s.EEarth, coh: s.ECoh, surcharge: s.ESurcharge, surchargeNet: s.ESurchargeNet, water: s.EWater,
    gE: s.gammaE, gQ: s.gammaQ, gW: s.gammaW, favourable: Boolean(wall.surcharge && wall.surcharge.favourable),
  };
  body += fixedDriveFactors(dv);
  // Normalkraft
  const nTerms = [sym.Gc];
  const nVals = [wall.bodies.total.G];
  if (wall.earthLoads && wall.earthLoads.total) {
    nTerms.push(sym.Gs);
    nVals.push(wall.earthLoads.total.G);
  }
  if (s.Nsurcharge > 0) {
    nTerms.push('G_q');
    nVals.push(s.Nsurcharge);
  }
  const nSum = sumTex(nVals, d);
  body += res(nVals.length > 1 ? resultTex('N', `${nTerms.join(' + ')} = ${nSum.tex}`, s.N, d, 'kN/m', nSum.calc) : resultTex('N', nTerms[0], s.N, d, 'kN/m', s.N));
  if (wall.surcharge && wall.surcharge.G > 0 && !(s.Nsurcharge > 0)) {
    body += note(tx('Die veränderliche Auflast gibt keine Reibung (sie kann fehlen).', 'The variable surcharge gives no friction (it may be absent).'));
  }
  // Horizontale Kräfte
  const driving = wall.pressures.filter((p) => !p.resisting);
  const cohesion = wall.pressures.filter((p) => p.type === 'cohesion' && p.side === 'active');
  const passive = wall.pressures.filter((p) => p.resisting && !(p.type === 'cohesion' && p.side === 'active'));
  const sumOf = (lhs, list, value) => {
    if (!list.length) return eq(`${lhs} = 0`);
    if (list.length === 1) return eq(`${lhs} = ${fixed(value, d)}${unit('kN/m')}`);
    const sl = sumLine(list.map((p) => Math.abs(p.F)), d);
    return eq(`${lhs} = ${sl.tex} ${relation(sl.calc, fixed(value, d))} ${fixed(value, d)}${unit('kN/m')}`);
  };
  // eigenes Zeichen: die Summe enthält den Wasserdruck und ist nicht Σ E_ah der Erddruck-Tabelle (Prüfrunde 3, M1)
  body += sumOf('H_{\\text{dst}}', driving, s.EAct);
  if (s.ESurcharge > 0) body += sumOf('E_{\\text{aq}}', driving.filter((p) => p.type === 'surcharge'), s.ESurcharge);
  if (s.EWater > 0) body += sumOf('E_{\\text{w}}', driving.filter((p) => p.side === 'water'), s.EWater);
  if (s.ESurcharge > 0 || s.EWater > 0) {
    const minus = [fixed(s.EAct, d)];
    const minusSym = ['H_{\\text{dst}}'];
    if (s.ESurcharge > 0) { minus.push(fixed(s.ESurcharge, d)); minusSym.push('E_{\\text{aq}}'); }
    if (s.EWater > 0) { minus.push(fixed(s.EWater, d)); minusSym.push('E_{\\text{w}}'); }
    const eCalc = minus.reduce((acc, v, i) => (i ? acc - Number(v) : Number(v)), 0);
    body += eq(`H_{\\text{E}} = ${minusSym.join(' - ')} = ${minus.join(' - ')} ${relation(eCalc, fixed(s.EEarth, d))} ${fixed(s.EEarth, d)}${unit('kN/m')}`);
  }
  if (s.ECoh > 0) body += sumOf('E_{\\text{c}}', cohesion, s.ECoh);
  if (s.EPass > 0) body += sumOf('E_{\\text{ph}}', passive, s.EPass);
  if (wall.pressures.some((p) => p.side === 'water' && !p.resisting)) {
    body += note(tx('H_dst: alle treibenden Anteile, mit dem Wasserdruck und vor dem Abzug der Kohäsion.', 'H_dst: all destabilising components, including the water pressure and before deducting cohesion.'));
  } else if (s.ECoh > 0) {
    body += note(tx('H_dst: alle treibenden Anteile vor dem Abzug der Kohäsion.', 'H_dst: all destabilising components before deducting cohesion.'));
  }
  // Widerstand
  const N = fixed(s.N, d);
  const phi = plainNum(s.sole.phi);
  let mid = `${factorText(s.friction)} \\cdot ${N} \\cdot \\dfrac{\\tan ${phi}^{\\circ}}{${factorText(s.gammaPhi)}}`;
  let calc = s.friction * Number(N) * (Math.tan((s.sole.phi * Math.PI) / 180) / s.gammaPhi);
  let symR = `${factorText(s.friction)} \\cdot N \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}`;
  if (s.Rcohesion > 0) {
    const b = fixed(s.L, inputDigits([s.L], m));
    mid += ` + \\dfrac{${plainNum(s.sole.c)}}{${factorText(s.gammaC)}} \\cdot ${b}`;
    calc += (s.sole.c / s.gammaC) * Number(b);
    symR += ' + \\dfrac{c}{\\gamma_c} \\cdot b';
  }
  body += res(resultTex('R_d', `${symR} = ${mid}`, s.numerator, d, 'kN/m', calc));
  if (!s.cohesionUsed && s.sole.c > 0) {
    body += note(tx(
      'Die Kohäsion in der Sohle ist nicht angesetzt (Haken „Kohäsion in der Sohle beim Gleiten ansetzen“ aus): Der Widerstand kommt nur aus der Reibung.',
      'The cohesion in the base is not used (option “Use cohesion in the base for sliding” off): the resistance comes from friction only.',
    ));
  }
  // Einwirkung
  const ep = fixed(s.EPass, d);
  const dd = driveDesign(dv, d, { total: 'H_{\\text{dst}}', E: 'H_{\\text{E}}', c: 'E_{\\text{c}}', q: 'E_{\\text{aq}}', w: 'E_{\\text{w}}' });
  let symH = dd.sym;
  let hMid = dd.mid;
  let hCalc = dd.calc;
  if (s.EPass > 0) {
    symH += ` - ${factorText(s.gammaEInf)} \\cdot E_{\\text{ph}}`;
    hMid += ` - ${factorText(s.gammaEInf)} \\cdot ${ep}`;
    hCalc -= s.gammaEInf * Number(ep);
  }
  body += res(resultTex('H_d', `${symH} = ${hMid}`, s.denominator, d, 'kN/m', hCalc));
  body += cohesionRestNote(dv);
  if (s.trivial) {
    body += res(`F_G = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`);
    body += note(tx('Der passive Widerstand hält den Schub allein: Gleiten ist erfüllt.', 'The passive resistance alone holds the thrust: sliding is satisfied.'));
  } else {
    const digits = safetyDigits(s.F, s.ok, ctx.mid);
    const a = fixed(s.numerator, d);
    const b = fixed(s.denominator, d);
    body += res(`${resultTex('F_G', `\\dfrac{R_d}{H_d} = \\dfrac{${a}}{${b}}`, s.F, digits, '', Number(a) / Number(b))} ${s.ok ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(s.ok)}`);
    body += note(s.ok
      ? tx('Der Widerstand in der Sohle reicht: Gleiten ist erfüllt.', 'The resistance in the base is sufficient: sliding is satisfied.')
      : tx('Der Widerstand in der Sohle reicht nicht: Gleiten ist nicht erfüllt.', 'The resistance in the base is not sufficient: sliding is not satisfied.'));
  }
  body += note(tx(
    `${factorText(s.friction)} auf die Reibung N·tan φ und ${factorText(s.gammaEInf)} auf den passiven Widerstand sind feste Faktoren; γ_φ, γ_c und γ_E sind Eingaben.`,
    `${factorText(s.friction)} on the friction N·tan φ and ${factorText(s.gammaEInf)} on the passive resistance are fixed factors; γ_φ, γ_c and γ_E are inputs.`,
  ));
  if (ctx.explain) {
    body += why(tx('Was hält gegen das Gleiten?', 'What resists sliding?'), [
      tx('Die Mauer drückt mit N auf die Sohle; die Reibung N·tan φ (und, wenn angesetzt, die Kohäsion c·b) hält sie fest. Geschoben wird sie vom aktiven Erddruck, abzüglich des passiven Erddrucks vor dem Sporn.',
        'The wall presses on the base with N; the friction N·tan φ (and, if used, the cohesion c·b) holds it in place. It is pushed by the active earth pressure, minus the passive earth pressure in front of the toe.'),
    ]);
  }
  addStep(ctx, L('Gleiten', 'Sliding'), body);
  sketchLast(ctx, 'sliding', { wall, model: ctx.model, decimals: d });
}

function soilPressureStep(ctx, wall, sym) {
  const sp = wall.soilPressure;
  const d = ctx.d;
  const m = ctx.mid;
  const m3 = Math.max(3, d); // Lage der Resultierenden und Ausmitte auf mm: e geht mit 6e/b in die Pressung ein
  let body = note(tx(
    'Für den Sohldruck zählen alle senkrechten Lasten voll, auch eine veränderliche Auflast. Die Momente beziehen sich auf die linke Fundamentkante (x = 0).',
    'For the base pressure all vertical loads count fully, including a variable surcharge. The moments refer to the left footing edge (x = 0).',
  ));
  const terms = [];
  const vals = [];
  const mTerms = [];
  const mCalc = [];
  const push = (symG, G, symX, x) => {
    terms.push(symG);
    vals.push(G);
    const Gt = fixed(G, d);
    const xt = fixed(x, m);
    mTerms.push({ sym: `${symG} \\cdot ${symX}`, num: `${Gt} \\cdot ${xt}` });
    mCalc.push(Number(Gt) * Number(xt));
  };
  if (wall.bodies.total.G > 0) push(sym.Gc, wall.bodies.total.G, sym.xc, wall.bodies.total.xs);
  if (wall.earthLoads && wall.earthLoads.total && wall.earthLoads.total.G > 0) push(sym.Gs, wall.earthLoads.total.G, sym.xs, wall.earthLoads.total.xs);
  if (wall.surcharge && wall.surcharge.G > 0) push('G_q', wall.surcharge.G, 'x_q', wall.surcharge.x);
  const nSum = sumTex(vals, d);
  body += res(vals.length > 1 ? resultTex('N', `${terms.join(' + ')} = ${nSum.tex}`, sp.N, d, 'kN/m', nSum.calc) : resultTex('N', terms[0], sp.N, d, 'kN/m', sp.N));
  if (!sp.valid && !finite(sp.M)) {
    body += given(msgList(wall.warnings.filter((w) => w.code === 'wallResultantOutsideBase'), ctx.d) || tx('Der Sohldruck lässt sich nicht berechnen.', 'The base pressure cannot be calculated.'));
    addStep(ctx, L('Sohldruck', 'Base pressure'), body);
    return;
  }
  const mvCalc = mCalc.reduce((s, v) => s + v, 0);
  body += res(resultTex('M_V', `${mTerms.map((t) => t.sym).join(' + ')} = ${mTerms.map((t) => t.num).join(' + ')}`, sp.Mv.total, d, 'kNm/m', mvCalc));
  const hr = fixed(sp.MhResisting, d);
  const hd = fixed(sp.MhDriving, d);
  let mhMid = `\\Sigma E \\cdot h = ${hr} - ${hd}`;
  if (sp.MhResisting <= 0) mhMid = `\\Sigma E \\cdot h = -${hd}`;
  body += res(resultTex('M_H', mhMid, sp.Mh, d, 'kNm/m', Number(sp.MhResisting > 0 ? hr : 0) - Number(hd)));
  body += note(tx('M_H: Erddruck-Anteile mal Hebel h; haltende (passiv, Kohäsion) positiv, kippende negativ.', 'M_H: earth pressure components times lever h; holding ones (passive, cohesion) positive, overturning ones negative.'));
  const Mv = fixed(sp.Mv.total, d);
  const Mh = fixed(Math.abs(sp.Mh), d);
  const N = fixed(sp.N, d);
  const sign = sp.Mh < 0 ? '-' : '+';
  body += res(resultTex('x_R', `\\dfrac{M_V + M_H}{N} = \\dfrac{${Mv} ${sign} ${Mh}}{${N}}`, sp.xR, m3, 'm', (Number(Mv) + (sp.Mh < 0 ? -1 : 1) * Number(Mh)) / Number(N)));
  const b = fixed(sp.b, inputDigits([sp.b], m));
  const xR = fixed(sp.xR, m3);
  body += res(resultTex('e', `\\left|\\dfrac{b}{2} - x_R\\right| = \\left|\\dfrac{${b}}{2} - ${xR}\\right|`, sp.e, m3, 'm', Math.abs(Number(b) / 2 - Number(xR))));
  const k = fixed(sp.kern, m3);
  const e = fixed(sp.e, m3);
  body += eq(`\\dfrac{b}{6} = \\dfrac{${b}}{6} ${relation(Number(b) / 6, k)} ${k}${unit('m')}`);
  // Vergleich e gegen b/6 mit so vielen Stellen, dass die Zahlen zum Urteil passen (verdict.js)
  const core = verdictTexts(sp.e, sp.kern, sp.inCore, m3, 'le');
  if (sp.inCore) {
    body += res(`e = ${core.value} \\le \\dfrac{b}{6} = ${core.limit}${unit('m')}${checkMark(true)}`);
    body += note(tx('Die Resultierende liegt im Kern: Die ganze Sohle ist gedrückt.', 'The resultant lies within the core: the whole base is in compression.'));
    body += res(resultTex('\\sigma_m', `\\dfrac{N}{b} = \\dfrac{${N}}{${b}}`, sp.sigmaMean, d, 'kN/m^2', Number(N) / Number(b)));
    const sm = fixed(sp.sigmaMean, d);
    const ratio = `\\dfrac{6 \\cdot ${e}}{${b}}`;
    const r = (6 * Number(e)) / Number(b);
    body += res(resultTex('\\sigma_{\\max}', `\\sigma_m \\cdot \\left(1 + \\dfrac{6e}{b}\\right) = ${sm} \\cdot \\left(1 + ${ratio}\\right)`, sp.sigmaMax, d, 'kN/m^2', Number(sm) * (1 + r)));
    const minRaw = Number(sm) * (1 - r);
    body += res(resultTex('\\sigma_{\\min}', `\\sigma_m \\cdot \\left(1 - \\dfrac{6e}{b}\\right) = ${sm} \\cdot \\left(1 - ${ratio}\\right)`, sp.sigmaMin, d, 'kN/m^2', Math.max(0, minRaw)));
  } else if (sp.valid) {
    body += res(`e = ${core.value} > \\dfrac{b}{6} = ${core.limit}${unit('m')}`);
    body += note(tx('Die Resultierende liegt ausserhalb des Kerns: Die Fuge klafft. Der Boden nimmt keinen Zug auf; gedrückt ist nur die Breite 3a.', 'The resultant lies outside the core: the joint gapes. The soil takes no tension; only the width 3a is in compression.'));
    const half = fixed(sp.b / 2, m3);
    body += res(resultTex('a', `\\dfrac{b}{2} - e = ${half} - ${e}`, sp.a, m3, 'm', Number(half) - Number(e)));
    const a = fixed(sp.a, m3);
    body += res(resultTex(sym.bP, `3a = 3 \\cdot ${a}`, sp.bContact, m3, 'm', 3 * Number(a)));
    const bc = fixed(sp.bContact, m3);
    body += res(resultTex('\\sigma_{\\max}', `\\dfrac{2N}{${sym.bP}} = \\dfrac{2 \\cdot ${N}}{${bc}}`, sp.sigmaMax, d, 'kN/m^2', (2 * Number(N)) / Number(bc)));
    body += eq(`\\sigma_{\\min} = 0`);
    const okHalf = sp.bContact >= sp.b / 2 - EPS;
    const halfShown = verdictTexts(sp.bContact, sp.b / 2, okHalf, m3, 'ge');
    body += eq(`${sym.bP} = ${halfShown.value} ${okHalf ? '\\ge' : '<'} \\dfrac{b}{2} = ${halfShown.limit}${unit('m')}${checkMark(okHalf)}`);
    body += note(okHalf
      ? tx('Die gedrückte Breite ist mindestens halb so breit wie die Sohle.', 'The compressed width is at least half the base width.')
      : tx('Die Fuge klafft über mehr als die halbe Sohle.', 'The joint gapes over more than half the base.'));
  } else {
    body += given(msgList(wall.warnings.filter((w) => w.code === 'wallResultantOutsideBase'), ctx.d) || tx('Der Sohldruck lässt sich nicht berechnen.', 'The base pressure cannot be calculated.'));
  }
  if (sp.valid) {
    body += note(sp.maxAt === 'left'
      ? tx('σ_max liegt an der linken Kante (Sporn).', 'σ_max is at the left edge (toe).')
      : tx('σ_max liegt an der rechten Kante (Ferse).', 'σ_max is at the right edge (heel).'));
  }
  if (ctx.explain) {
    body += why(tx('Kern und klaffende Fuge', 'Core and gaping joint'), [
      tx('Liegt die Resultierende im mittleren Drittel der Sohle (e ≤ b/6), ist die ganze Sohle gedrückt und der Sohldruck trapezförmig. Liegt sie weiter aussen, würde an der anderen Kante Zug entstehen; der Boden nimmt keinen Zug auf, die Fuge klafft und der Druck verteilt sich als Dreieck über 3a.',
        'If the resultant lies in the middle third of the base (e ≤ b/6), the whole base is in compression and the base pressure is trapezoidal. If it lies further out, tension would occur at the other edge; the soil takes no tension, the joint gapes and the pressure spreads as a triangle over 3a.'),
    ]);
  }
  addStep(ctx, L('Sohldruck', 'Base pressure'), body);
  sketchLast(ctx, 'base', { wall, model: ctx.model, decimals: d });
}

function settlementStep(ctx, wall, sym) {
  const set = wall.settlement;
  const d = ctx.d;
  const m = ctx.mid;
  const warn = wall.warnings.filter((w) => ['wallSettlementInputMissing', 'wallSettlementValueInvalid', 'wallSettlementNoME', 'wallSettlementProfileShort'].includes(w.code));
  if (!set) {
    if (!warn.length) return;
    addStep(ctx, L('Setzung', 'Settlement'), given(msgList(warn, ctx.d)));
    return;
  }
  let body = given(`${escapeHtml(L('Einflusstiefe', 'Influence depth'))} t<sub>s</sub> = ${length(set.influenceDepth, d)} m; J<sub>s</sub> = ${plainNum(set.Js)} ${tx('(aus deiner Unterlage, eingegeben)', '(from your course notes, entered)')}.`);
  const rdig = Math.max(4, d + 2);
  const rows = set.layers.map((l) => row([
    td(`${escapeHtml(L('Schicht', 'Layer'))} ${l.nr}`), td(`${htmlNum(l.top, m)} … ${htmlNum(l.bottom, m)}`, 'num'), td(htmlNum(l.h, m), 'num'), td(plainNum(l.ME), 'num'), td(htmlNum(l.ratio, rdig), 'num'),
  ]));
  rows.push(row([td('Σ'), td(''), td(htmlNum(set.hSum, m), 'num'), td(''), td(htmlNum(set.compliance, rdig), 'num')], 'sum'));
  body += tableHtml([th(escapeHtml(L('Schicht', 'Layer'))), th(escapeHtml(L('Tiefe [m]', 'Depth [m]')), true), th('h<sub>i</sub> [m]', true), th('M<sub>E</sub> [MN/m²]', true), th('h<sub>i</sub>/M<sub>E</sub>', true)], rows);
  const hs = fixed(set.hSum, m);
  const cs = fixed(set.compliance, rdig);
  body += res(resultTex('M_{E,m}', `\\dfrac{\\Sigma h_i}{\\Sigma h_i / M_{E,i}} = \\dfrac{${hs}}{${cs}}`, set.MEm, d, 'MN/m^2', Number(hs) / Number(cs)));
  const gaping = wall.soilPressure && wall.soilPressure.gaping;
  const p = fixed(set.p, d);
  const B = fixed(set.B, gaping ? Math.max(3, d) : m);
  body += eq(gaping
    ? `p = \\dfrac{N}{${sym.bP}} = ${p}${unit('kN/m^2')},\\qquad B = ${sym.bP} = ${B}${unit('m')}`
    : `p = \\sigma_m = ${p}${unit('kN/m^2')},\\qquad B = b = ${B}${unit('m')}`);
  const me = fixed(set.MEm, d);
  const sDigits = d + 2;
  const sM = fixed(set.s, sDigits);
  const calc = (Number(p) * Number(B) * set.Js) / (1000 * Number(me));
  body += res(`s = \\dfrac{p \\cdot B \\cdot J_s}{1000 \\cdot M_{E,m}} = \\dfrac{${p} \\cdot ${B} \\cdot ${plainNum(set.Js)}}{1000 \\cdot ${me}} ${relation(calc, sM)} ${sM}${unit('m')} = ${underlined(`${fixed(set.sCm, d)}${unit('cm')}`)}`);
  body += note(tx('M_E,m ist das harmonische Mittel der Steifemoduln über die Einflusstiefe unter der Sohle.', 'M_E,m is the harmonic mean of the constrained moduli over the influence depth below the base.'));
  if (ctx.explain) {
    body += why(tx('Warum das harmonische Mittel?', 'Why the harmonic mean?'), [
      tx('Die Schichten liegen übereinander und werden alle zusammengedrückt; ihre Verformungen h/M_E addieren sich. Eine weiche Schicht zählt darum stärker, als ihre Dicke allein vermuten lässt.',
        'The layers lie on top of each other and are all compressed; their deformations h/M_E add up. A soft layer therefore counts more than its thickness alone suggests.'),
    ]);
  }
  addStep(ctx, L('Setzung', 'Settlement'), body);
}

// ---------- Einstieg ----------

export function wallSolution(model, ep, wall, opts = {}) {
  const ctx = solutionContext(opts);
  ctx.model = model; // Schichtfarben der Skizzen
  const hint = (title, html) => addStep(ctx, title, given(html));
  try {
    if (!wall || typeof wall !== 'object') {
      hint(L('Stützmauer', 'Retaining wall'), tx('Für die Stützmauer liegt noch kein Ergebnis vor.', 'There is no result for the retaining wall yet.'));
      return finish(ctx);
    }
    const errors = Array.isArray(wall.errors) ? wall.errors : [];
    if (!Array.isArray(wall.warnings)) wall = { ...wall, warnings: [] };
    if (!Array.isArray(wall.pressures)) wall = { ...wall, pressures: [] };
    if (!wall.geometry || !wall.bodies || !wall.axis) {
      hint(L('Stützmauer', 'Retaining wall'), `${tx('Die Stützmauer lässt sich so nicht berechnen:', 'The retaining wall cannot be calculated like this:')}${errors.length ? `<br>${msgList(errors, ctx.d)}` : ''}`);
      return finish(ctx);
    }
    const sym = symbols();
    dimensionStep(ctx, wall);
    bodyStep(ctx, wall, 'footing');
    bodyStep(ctx, wall, 'wall');
    weightStep(ctx, wall, sym);
    if (wall.earthLoads) soilStep(ctx, wall, sym);
    if (wall.surcharge && wall.surcharge.G > 0) surchargeStep(ctx, wall);
    if (wall.moments) {
      pressureStep(ctx, wall);
      momentStep(ctx, wall, sym);
    }
    if (wall.tipping) tippingStep(ctx, wall, sym);
    if (wall.sliding) slidingStep(ctx, wall, sym);
    if (wall.soilPressure && wall.tipping) soilPressureStep(ctx, wall, sym);
    if (wall.tipping) settlementStep(ctx, wall, sym);
    if (errors.length) {
      hint(L('Nicht berechnet', 'Not calculated'), `${tx('Die Nachweise fehlen:', 'The checks are missing:')}<br>${msgList(errors, ctx.d)}`);
    }
  } catch (error) {
    hint(L('Stützmauer', 'Retaining wall'), tx('Der Lösungsweg liess sich nicht vollständig aufbauen.', 'The worked solution could not be built completely.'));
  }
  return finish(ctx);
}
