// Lösungsweg Winkelstützmauer (Reihenfolge nach dem Entscheid des Nutzers vom 06.12.2026):
//   Mauer und Abmessungen   1 Abmessungen, Ebene des Erddrucks und Kippachse
//   Erddruck                die Schritte aus solution.js (opts.earth, samt Krafteck E_a, E_ah, E_av)
//   Gewichte und Lasten     Fundament, Wand, (Schubnocke,) Eigengewicht, Erdlast, Auflast
//   Momente                 ein Schritt: Erddruck-Anteile (Brücke vom Erddruck-Schritt) und Momente um die Kippachse
//   Nachweise               Kippen, Gleiten, Sohldruck (Kern bzw. klaffende Fuge), Setzung
// Bausteine aus shared/steps.js, Abschnittstitel aus solution-parts.js. Läuft ohne DOM (Node-Tests: tests-solution-sw.js).
//
// wallSolution(model, ep, wall, { mode, decimals, start, sketch, earth }) → { html, steps }
//   wall   Ergebnis von computeWall (retaining-wall.js, Schema docs/web/schema-stuetzmauer.md); alle Zahlen kommen
//          von dort, hier wird nur gezeigt. Teilflächen von Fundament und Wand werden zur Anzeige zerlegt und gegen
//          wall.bodies geprüft; Erdkörper und Druckanteile werden aus ihren Vielecken bzw. Feldern gelesen (keine
//          feste Annahme über die Form der Mauer).
//   ep     Erddruck (nur für die Brückenzeilen: Beiwert K je Teilschicht und Summe E_ah); darf fehlen
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() per CSS aus, Erklärt hängt why()-Boxen an
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern (samt den Erddruck-Schritten aus earth)
//   earth  (start) → { html, steps }: Erddruck-Schritte, die nach Schritt 1 eingefügt werden (solution.js)
//
// Zahlen: Masse ohne Informationsverlust (length), Längen und Flächen mit max(2, decimals) Stellen, Schwerpunkte und
// Hebel mit max(3, decimals) Stellen (damit „F · Hebel = M“ in der Tabelle aufgeht), Kräfte und Momente mit decimals,
// Sicherheiten mit max(2, decimals). Wird mit gerundeten Zahlen weitergerechnet, setzt relation() „=“ oder „≈“.
// Koordinaten wie im Rechenmodul: x ab der linken Fundamentkante (Spornspitze) nach rechts, y ab der Sohle nach oben.
//
// Neue Mauerformen (schräge Krone Δh_K, geneigte Sohle α_s, Schubnocke a_N/b_N/t_N): jeder Schritt zeigt sie mit.
// Zeichen: Δh_s = b·tan α_s (Absenkung der Ferse), D_R = D + Δh_s (Tiefe der Fersenunterkante), b′ = b/cos α_s
// (schiefe Länge der Sohle), T_N (Einbindung bis zur Unterkante der Nocke), y_K = −x_K·tan α_s (Höhe der Kippachse);
// Gleiten in der schiefen Fuge mit V, H_d → N′_d, T_d; Sohldruck mit V, H → N′ auf b′, x′_R entlang der Sohle.
//
// Verknüpfung Rechnung ↔ Skizze: Zeilen, die zu einem Teil der Skizze gehören, tragen data-sk="<id>" (Tabellenzeile
// oder <div data-sk> um eq()/res()); dieselben Ids stehen in der Skizze des Schritts (solution-sketch.js).
// Ergebniszeilen (res) nur für die Endwerte eines Schritts, Zwischenwerte als eq.
import { L, lang } from './i18n.js';
import { message } from './messages.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { note, given, why, underlined, unit, relation, checkMark, approxMark, roundingNote } from '../shared/steps.js';
import { WALL_REQUIRED, WALL_GAMMA_E_INF } from './retaining-wall.js';
import { coulombParts } from './solution.js';
import { verdictTexts, sigmaDiffers, eavName, eavPlaced, notChecked } from './verdict.js';
import { eq, res, tx, plainNum, factorText, midText, sameSteps, solutionContext, addStep, closeLast, finish, resultTex, subscripts, sumTex, registerSolution } from './solution-base.js';
import { sketchLast, pieceNr } from './solution-sketch.js';
import { pressureId } from './solution-sketch-wall.js';
import { partHead } from './solution-parts.js';

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const EPS = 1e-9;
const shown = (value, digits) => Number(fixed(value, digits));
const htmlNum = (value, digits) => fixed(value, digits).replace('-', '−');
// Mass in einer Tabelle: cm glatt mit den gewählten Stellen, abgeleitete Masse (h·tan α) mit einer mehr, damit A nachrechenbar ist
const dimText = (value, digits) => length(value, digits).replace('-', '−');
const digitsOf = (text) => (String(text).split('.')[1] || '').length;
// Meldungen runden wie Kopf und Karte (decimals = Stellen der Anzeige)
const msgList = (items, decimals = 2) => items.map((item) => subscripts(escapeHtml(message(item, { decimals })))).join('<br>');

// Summe gezeigter Zahlen. Lange Summen bricht KaTeX selbst nach den Rechenzeichen um; ein eigenes \allowbreak teilte
// die Formel in Stücke (shared/steps.js texPieces), deren Abstände ungleich ausfielen („0.36  +0.02“, Prüfrunde 3, K9).
const sumLine = (values, digits) => sumTex(values, digits);

// Satz unter einer Tabelle, deren gezeigte Zeilen zusammengezählt nicht genau die gezeigte Summe geben (0.072 + 0.005 +
// 0.640 + 7.168 + 0.725 = 8.610, da stand 8.611; Prüfrunde 24.12.2026). list: [[Werte, Summe, Stellen], …]
// products: [[a, b, Produkt, Stellen a, Stellen b, Stellen Produkt], …] – weichen sie stärker ab, nennt der Satz auch sie
const roundedSum = (list, products = []) => (products.some(([a, b, p, da, db, dp]) => Math.abs(shown(a, da) * shown(b, db) - shown(p, dp)) > 1.5 * 10 ** -dp)
  ? given(tx('Gerechnet ist mit ungerundeten Werten; mit den gezeigten Zahlen weichen die letzten Stellen der Produkte und Summen etwas ab.', 'The calculation uses unrounded values; with the numbers shown the last digits of the products and totals differ slightly.'))
  : list.some(([values, total, digits]) => Math.abs(values.reduce((s, v) => s + shown(v, digits), 0) - shown(total, digits)) > 0.5 * 10 ** -digits)
  ? given(tx('Die Summen sind mit den ungerundeten Werten gebildet; die letzte Stelle kann um 1 bis 2 abweichen.', 'The totals are formed with the unrounded values; the last digit may differ by 1 or 2.'))
  : '');

// Masse: so viele Stellen, wie die Eingaben brauchen (mindestens min)
const inputDigits = (values, min) => Math.max(min, ...values.map((value) => digitsOf(length(value, min))));

// Sicherheit mit so vielen Stellen, dass Zahl und Urteil zusammenpassen (keine „1.00 < 1.0“)
function safetyDigits(value, ok, base) {
  let digits = base;
  while (digits < 6 && (Number(fixed(value, digits)) >= WALL_REQUIRED) !== ok) digits++;
  return digits;
}

// Zeile der Rechnung mit Bezug zur Skizze (ids: eine Id oder mehrere mit Leerzeichen)
// verdict (true/false): Urteilszeile eines Nachweises, für die Abschnittsleiste (data-verdict="ok|bad", js/solution-ui.js)
const sk = (ids, html, verdict = null) => (ids ? `<div data-sk="${escapeHtml(String(ids))}"${verdict === null ? '' : ` data-verdict="${verdict ? 'ok' : 'bad'}"`}>${html}</div>` : html);
// Ergebniszeile ohne doppelte Unterstreichung (Zwischenwert als eq)
const plain = (texLine) => texLine.replace(/\\underline\{\\underline\{((?:[^{}]|\{[^{}]*\})*)\}\}/, '$1');
const sub = (html) => `<p class="sol-sub">${html}</p>`;
const upper = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

// ---------- Tabellen ----------
const th = (html, num = false) => `<th${num ? ' class="num"' : ''}>${html}</th>`;
const td = (html, cls = '') => `<td${cls ? ` class="${cls}"` : ''}>${html}</td>`;
const row = (cells, cls = '', ids = '') => `<tr${cls ? ` class="${cls}"` : ''}${ids ? ` data-sk="${escapeHtml(String(ids))}"` : ''}>${cells.join('')}</tr>`;
// Nummer einer Teilfläche bzw. eines Erdkörpers – dieselbe Nummer steht in der Skizze des Schritts
const partNo = (n) => `<span class="sol-part-no">${n}</span>`;
const tableHtml = (head, rows) => `<div class="gb-table-wrap"><table class="sol-table"><thead>${row(head)}</thead><tbody>${rows.join('')}</tbody></table></div>`;
// zweite, graue Zeile in einer Tabellenzelle (Masse einer Teilfläche): bricht nicht mitten im Mass um
const cellLines = (texts) => texts.map((text) => cellLine(text)).join('');
const cellLine = (text) => `<br><span class="gb-muted gb-nowrap" style="white-space:nowrap">${text}</span>`;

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
    bP: L('b_{\\text{Druck}}', 'b_{\\text{contact}}'),
    hGc: L('G<sub>Mauer</sub>', 'G<sub>wall</sub>'),
    hGs: L('G<sub>Erde</sub>', 'G<sub>soil</sub>'),
    // Kronenüberstand: deutsch „ü“ wie im Editor, englisch h_c (crest) – kein deutsches Zeichen in der englischen Ansicht
    crown: L('\\text{ü}', 'h_c'),
    hCrown: L('ü', 'h<sub>c</sub>'),
    top: L('oben', 'top'),
    bottom: L('unten', 'bottom'),
    rect: L('Rechteck', 'rect'),
    tri: L('Dreieck', 'tri'),
  };
}

const AXIS_NAMES = {
  toeL: ['Sporn aussen (vordere Fundamentkante)', 'toe edge (front edge of the footing)'],
  wallL: ['Wand links (Wandvorderkante)', 'front face of the wall'],
  wallR: ['Wand rechts (Wandrückseite)', 'back face of the wall'],
  heelR: ['Ferse aussen (hintere Fundamentkante)', 'heel edge (rear edge of the footing)'],
};
const AXIS_TEX = { toeL: '0', wallL: 'b_L', wallR: 'b_L + b_W', heelR: 'b' };
const axisName = (key) => (AXIS_NAMES[key] ? L(...AXIS_NAMES[key]) : String(key));

// Grundwasser im Bereich der Mauer (über der Sohle)?
function waterAtWall(ctx, wall) {
  const gws = ctx.model && finite(ctx.model.gws) ? ctx.model.gws : null;
  if (gws !== null && wall.geometry && finite(wall.geometry.D) && gws < wall.geometry.D - EPS) return true;
  if ((wall.pressures || []).some((p) => p.side === 'water')) return true;
  return Boolean(wall.earthLoads && Array.isArray(wall.earthLoads.faces) && wall.earthLoads.faces.some((f) => f.wet));
}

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
  // geneigte Sohle: Keil unter y = 0 (die Ferse liegt um Δh_s tiefer als die Spornspitze)
  if (g.drop > EPS) {
    add({ shape: 'tri', name: ['Sohlkeil', 'base wedge'], b: g.b, h: g.drop, A: tri(g.b, g.drop), x: (2 * g.b) / 3, y: -g.drop / 3, pts: [[0, 0], [g.b, 0], [g.b, -g.drop]] });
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
  return parts.map((p) => (p.shape === 'rect' && !p.pts ? { ...p, pts: [[p.xL, p.y0], [p.xL + p.b, p.y0], [p.xL + p.b, p.y0 + p.h], [p.xL, p.y0 + p.h]] } : p));
}

function wallParts(g) {
  const y0 = g.hFM;
  const xb1 = g.bL;
  const xb2 = g.bL + g.bW;
  // schräge Krone: waagrechter Schnitt durch die tiefere obere Ecke; darüber bleibt ein Dreieck (Krone)
  const tl = g.wallTop.left;
  const tr = g.wallTop.right;
  const yTL = finite(tl.y) ? tl.y : y0 + g.hW + g.crown;
  const yTR = finite(tr.y) ? tr.y : y0 + g.hW + g.crown;
  const yCut = Math.min(yTL, yTR);
  const sloped = Math.abs(yTL - yTR) > EPS && yCut - y0 > EPS;
  const h = sloped ? yCut - y0 : g.hW + g.crown;
  // Wandkanten auf der Höhe des Schnitts
  const xt1 = sloped && yTL > yCut ? xb1 + (tl.x - xb1) * ((yCut - y0) / (yTL - y0)) : tl.x;
  const xt2 = sloped && yTR > yCut ? xb2 + (tr.x - xb2) * ((yCut - y0) / (yTR - y0)) : tr.x;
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
    add({ shape: 'tri', name: ['Dreieck oben', 'upper triangle'], b: xt2 - xt1, h, A: ((xt2 - xt1) * h) / 2, x: (xb2 + xt2 + xt1) / 3, y: y0 + (2 * h) / 3, pts: [[xb2, y0], [xt2, y0 + h], [xt1, y0 + h]] });
  }
  if (sloped) {
    const high = yTL > yTR ? tl : tr;
    const dh = Math.abs(yTL - yTR);
    add({ shape: 'tri', name: ['Krone', 'crest'], b: xt2 - xt1, h: dh, A: ((xt2 - xt1) * dh) / 2, x: (xt1 + xt2 + high.x) / 3, y: yCut + dh / 3, pts: [[xt1, yCut], [xt2, yCut], [high.x, high.y]] });
  }
  return withCorners(parts);
}

// Schubnocke: lotrechte Seiten der Tiefe t_N, oben entlang der Sohle (ebene Sohle: Rechteck, geneigte: Parallelogramm)
function keyParts(g) {
  const k = g.key;
  if (!k || !(k.b > EPS) || !(k.t > EPS)) return [];
  const tanS = g.drop > EPS ? g.drop / g.b : 0;
  const x = k.x + k.b / 2;
  const y1 = -k.x * tanS;
  const y2 = -(k.x + k.b) * tanS;
  return [{ shape: tanS > 0 ? 'para' : 'rect', name: ['Schubnocke', 'shear key'], xL: k.x, y0: -k.t, b: k.b, h: k.t, A: k.b * k.t, x, y: -x * tanS - k.t / 2,
    pts: [[k.x, y1 - k.t], [k.x + k.b, y2 - k.t], [k.x + k.b, y2], [k.x, y1]] }];
}

// Schwerpunkt eines Dreiecks mit Zahlen (Entscheid des Nutzers 25.12.2026, Lesertest: Die Leser suchten den rechten Winkel in der
// Skizze): das grösste Dreieck der Tabelle. Mit rechtem Winkel ein Drittel der Seite von ihm entfernt, sonst Mittel der Ecken.
// list: [{ nr, pts: [[x, y], …], A }], alleY: auch y_i (Spalte y_i der Tabelle)
function centroidExample(ctx, list, allY = true) {
  const big = list.filter((p) => p.pts && p.pts.length === 3 && p.A > 1e-9).reduce((a, b) => (!a || b.A > a.A + 1e-12 ? b : a), null);
  if (!big) return '';
  const { pts, nr } = big;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const n = inputDigits(pts.flat(), ctx.mid);
  const t = (v) => fixed(v, n);
  const mean = (k) => (pts[0][k] + pts[1][k] + pts[2][k]) / 3;
  // rechter Winkel: die Ecke, die mit einer Ecke x und mit der anderen y gemeinsam hat
  const corner = pts.find((p) => pts.some((q) => q !== p && near(q[0], p[0])) && pts.some((q) => q !== p && near(q[1], p[1]))) || null;
  const part = (k, name) => {
    const value = fixed(mean(k), ctx.m3);
    const sign = (v) => (v < 0 ? `(${t(v)})` : t(v));
    let text;
    let calc;
    if (corner) {
      const side = pts.map((p) => p[k]).find((v) => !near(v, corner[k])) - corner[k];
      text = `${t(corner[k])} ${side < 0 ? '-' : '+'} \\dfrac{${t(Math.abs(side))}}{3}`;
      calc = Number(t(corner[k])) + (Math.sign(side) * Number(t(Math.abs(side)))) / 3;
    } else {
      text = `\\dfrac{${t(pts[0][k])} + ${sign(pts[1][k])} + ${sign(pts[2][k])}}{3}`;
      calc = pts.reduce((s, p) => s + Number(t(p[k])), 0) / 3;
    }
    return sk(`part${nr}`, eq(`${name}_{${nr}} = ${text} ${relation(calc, value)} ${value}${unit('m')}`));
  };
  const at = corner ? `x = ${htmlNum(corner[0], n)}\u00a0m${allY ? `, y = ${htmlNum(corner[1], n)}\u00a0m` : ''}` : '';
  return given(corner
    ? tx(`Beispiel Dreieck ${nr}, rechter Winkel bei ${at}:`, `Example triangle ${nr}, right angle at ${at}:`)
    : tx(`Beispiel Dreieck ${nr}, Mittelwert der drei Ecken:`, `Example triangle ${nr}, mean of the three corners:`)) + part(0, 'x') + (allY ? part(1, 'y') : '');
}

// Teilflächen passen zum Körper aus dem Rechenmodul?
function partsMatch(parts, body) {
  const A = parts.reduce((s, p) => s + p.A, 0);
  if (!(A > 0) || !body) return false;
  const x = parts.reduce((s, p) => s + p.A * p.x, 0) / A;
  const y = parts.reduce((s, p) => s + p.A * p.y, 0) / A;
  return Math.abs(A - body.A) <= 1e-6 && Math.abs(x - body.xs) <= 1e-6 && Math.abs(y - body.ys) <= 1e-6;
}

// Form eines Vielecks aus seinen Eckpunkten ([{x, y}]): Rechteck, Dreieck, Trapez oder Vieleck – für die Erdkörper
// Ecken eines Vielecks: Punkte auf einer Geraden zwischen ihren Nachbarn zählen nicht
function cornersOf(points) {
  const pts = (Array.isArray(points) ? points : []).filter((p) => p && finite(p.x) && finite(p.y));
  return pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-9;
  });
}

// Lotrechte Streifen eines Vielecks zwischen seinen Ecken: Breite b, Höhen links und rechts – je Streifen ein Trapez (mit
// einer Höhe 0 ein Dreieck, mit gleichen Höhen ein Rechteck). So sind A und x_i jedes Erdkörpers nachrechenbar
function verticalStrips(points) {
  const corners = cornersOf(points);
  const xs = [...new Set(corners.map((p) => Math.round(p.x * 1e9) / 1e9))].sort((a, b) => a - b);
  const heightAt = (x) => {
    const ys = [];
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % corners.length];
      if (Math.min(p.x, q.x) < x && Math.max(p.x, q.x) > x) ys.push(p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x));
    });
    return ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
  };
  const strips = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const b = xs[i + 1] - xs[i];
    if (b < 1e-6) continue;
    const [u, v] = [heightAt(xs[i] + b / 4), heightAt(xs[i] + (3 * b) / 4)];
    const [hl, hr] = [u - (v - u) / 2, v + (v - u) / 2].map((h) => (Math.abs(h) < 1e-7 ? 0 : h));
    const A = (b * (hl + hr)) / 2;
    if (A > 1e-9) strips.push({ x: xs[i], b, hl, hr, A, xs: xs[i] + (b / 3) * ((hl + 2 * hr) / (hl + hr)) });
  }
  return strips;
}

// → Zeilen unter dem Namen des Erdkörpers: Form mit Massen
function polygonForm(points, digits) {
  const corners = cornersOf(points);
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const n = (v) => dimText(v, digits);
  // Dreieck ohne lotrechte und ohne waagrechte Seite: ½ · b · h mit den Massen des Rahmens wäre falsch
  if (corners.length === 3) {
    const sides = corners.map((p, i) => [p, corners[(i + 1) % 3]]);
    const level = sides.find(([p, q]) => Math.abs(p.y - q.y) < 1e-9);
    const upright = sides.find(([p, q]) => Math.abs(p.x - q.x) < 1e-9);
    // waagrechte Seite × Höhe oder Breite × lotrechte Seite; beim rechten Winkel ist beides dasselbe
    const size = level ? [Math.abs(level[0].x - level[1].x), h] : upright ? [w, Math.abs(upright[0].y - upright[1].y)] : null;
    if (size) return [`${L('Dreieck', 'triangle')} ½ · ${n(size[0])} · ${n(size[1])}`];
  }
  if (corners.length === 4) {
    const onBox = corners.every((p) => (Math.abs(p.x - Math.min(...xs)) < 1e-9 || Math.abs(p.x - Math.max(...xs)) < 1e-9) && (Math.abs(p.y - Math.min(...ys)) < 1e-9 || Math.abs(p.y - Math.max(...ys)) < 1e-9));
    if (onBox) return [`${L('Rechteck', 'rectangle')} ${n(w)} × ${n(h)}`];
    // zwei waagrechte Seiten: Mittel der Breiten mal Höhe
    const widths = corners.map((p, i) => [p, corners[(i + 1) % 4]]).filter(([p, q]) => Math.abs(p.y - q.y) < 1e-9).map(([p, q]) => Math.abs(p.x - q.x));
    if (widths.length === 2) return [`${L('Trapez', 'trapezoid')} ½ · (${n(widths[0])} + ${n(widths[1])}) · ${n(h)}`];
  }
  const strips = verticalStrips(points);
  if (corners.length < 3 || !strips.length) return [];
  const area = (t) => (t.hl <= 0 || t.hr <= 0 ? `½ · ${n(t.b)} · ${n(t.hl + t.hr)}` : Math.abs(t.hl - t.hr) < 1e-9 ? `${n(t.b)} · ${n(t.hl)}` : `½ · ${n(t.b)} · (${n(t.hl)} + ${n(t.hr)})`);
  if (strips.length === 1) return [`${L('Trapez', 'trapezoid')} ${area(strips[0])}`];
  const name = corners.length === 3 ? L('Dreieck', 'triangle') : corners.length === 4 ? L('Viereck', 'quadrilateral') : L('Vieleck', 'polygon');
  return [`${name}, ${L('lotrecht geteilt', 'split vertically')}:`, ...strips.map((t, i) => `${i ? '+ ' : ''}${area(t)}`)];
}

// Fläche und Schwerpunkt des grössten Erdkörpers, der weder Rechteck noch Dreieck ist, aus lotrechten Streifen (Rechenprüfung
// 26.12.2026: Bei „Trapez“ und „Vieleck“ standen A und x_i ohne Rechnung da)
function stripExample(ctx, faces, totals = [], products = []) {
  const m3 = ctx.m3;
  const list = faces.map((f, i) => ({ nr: i + 1, f, form: polygonForm(f.points, ctx.mid), corners: cornersOf(f.points).length }))
    .filter((x) => x.corners > 3 && !x.form[0].startsWith(L('Rechteck', 'rectangle')));
  const big = list.reduce((a, b) => (!a || b.f.A > a.f.A + 1e-12 ? b : a), null);
  if (!big) return '';
  const strips = verticalStrips(big.f.points);
  const A = strips.reduce((s, t) => s + t.A, 0);
  const Ax = strips.reduce((s, t) => s + t.A * t.xs, 0);
  if (!strips.length || Math.abs(A - big.f.A) > 1e-6 || Math.abs(Ax / A - big.f.xs) > 1e-6) return '';
  const id = `part${big.nr}`;
  const num = (v, digits = m3) => td(htmlNum(v, digits), 'num');
  const da = Math.min(6, Math.max(m3, 2 - Math.floor(Math.log10(Math.max(1e-6, Math.min(A, Math.abs(Ax))))))); // mindestens drei gültige Ziffern
  const rows = strips.map((t) => row([num(t.x), num(t.b), num(t.hl), num(t.hr), num(t.A, da), num(t.xs), num(t.A * t.xs, da)], '', id));
  if (strips.length > 1) {
    rows.push(row([td('Σ'), td(''), td(''), td(''), num(A, da), td(''), num(Ax, da)], 'sum', id));
    totals.push([strips.map((t) => t.A), A, da], [strips.map((t) => t.A * t.xs), Ax, da]);
  }
  products.push(...strips.map((t) => [t.A, t.xs, t.A * t.xs, da, m3, da]));
  let html = given(strips.length > 1
    ? tx(`Beispiel Erdkörper ${big.nr}, durch lotrechte Schnitte an den Ecken geteilt. Streifen ab x_l mit der Breite b und den Höhen h_l (links) und h_r (rechts): A = b · (h_l + h_r)/2, Schwerpunkt x = x_l + b/3 · (h_l + 2·h_r)/(h_l + h_r).`,
      `Example soil body ${big.nr}, split by vertical cuts at its corners. Strip from x_l with width b and heights h_l (left) and h_r (right): A = b · (h_l + h_r)/2, centroid x = x_l + b/3 · (h_l + 2·h_r)/(h_l + h_r).`)
    : tx(`Beispiel Erdkörper ${big.nr}: A = b · (h_l + h_r)/2, Schwerpunkt x = x_l + b/3 · (h_l + 2·h_r)/(h_l + h_r). Er beginnt bei x_l, ist b breit, links h_l und rechts h_r hoch.`,
      `Example soil body ${big.nr}: A = b · (h_l + h_r)/2, centroid x = x_l + b/3 · (h_l + 2·h_r)/(h_l + h_r). It starts at x_l, is b wide, h_l high on the left and h_r high on the right.`));
  html += tableHtml([th('x<sub>l</sub> [m]', true), th('b [m]', true), th('h<sub>l</sub> [m]', true), th('h<sub>r</sub> [m]', true), th('A [m²]', true), th('x [m]', true), th('A·x [m³]', true)], rows);
  if (strips.length > 1) {
    html += sk(id, eq(plain(resultTex(`x_{${big.nr}}`, `\\dfrac{\\Sigma A \\cdot x}{\\Sigma A} = \\dfrac{${fixed(Ax, da)}}{${fixed(A, da)}}`, big.f.xs, m3, 'm', shown(Ax, da) / shown(A, da)))));
  }
  return html;
}

// ---------- Schritte ----------

// Nummer der Schicht, in der die Ebene durch das Fersenende oben beginnt (fallendes Gelände: Dünne Schichten enden vorher)
function up0(ctx, plane) {
  const list = (ctx.model && Array.isArray(ctx.model.layers) ? ctx.model.layers : []).filter((l) => l && l.side !== 'passive' && finite(l.h));
  let bottom = 0;
  const i = list.findIndex((l) => { bottom += l.h; return bottom > plane.top + EPS; });
  return i < 0 ? Math.max(1, list.length) : i + 1;
}

function dimensionStep(ctx, wall, sym) {
  const g = wall.geometry;
  const d = ctx.d;
  const m3 = ctx.m3;
  const len = (value) => length(value, d);
  let body = note(tx(
    'Zuerst die Mauer: Die Masse sind in cm eingegeben, gerechnet wird in m. x zählt ab der linken Fundamentkante (Spornspitze) nach rechts zur Erdseite, y ab der Sohle nach oben.',
    'First the wall: the dimensions are entered in cm, the calculation uses m. x is measured from the left footing edge (toe tip) to the right towards the soil, y upwards from the base.',
  ));
  const toe = g.bL > EPS;
  const heel = g.bR > EPS;
  const dims = [];
  const dim = (symbol, value) => dims.push(`${symbol} = ${len(value)} m`);
  if (toe) dim('b<sub>L</sub>', g.bL);
  else dims.push(escapeHtml(L('kein Sporn (b_L = 0)', 'no toe (b_L = 0)')).replace('b_L', 'b<sub>L</sub>'));
  dim('b<sub>W</sub>', g.bW);
  dim(L('b<sub>Wo</sub>', 'b<sub>Wt</sub>'), g.bWtop);
  if (heel) dim('b<sub>R</sub>', g.bR);
  else dims.push(escapeHtml(L('keine Ferse (b_R = 0)', 'no heel (b_R = 0)')).replace('b_R', 'b<sub>R</sub>'));
  if (toe) dim('h<sub>FL</sub>', g.hFL);
  dim('h<sub>FM</sub>', g.hFM);
  if (heel) dim('h<sub>FR</sub>', g.hFR);
  dim('h<sub>W</sub>', g.hW);
  if (g.crown > 0) dims.push(`${escapeHtml(L('Kronenüberstand', 'crest projection'))} ${sym.hCrown} = ${len(g.crown)} m`);
  // neue Formen: schräge Krone, geneigte Sohle, Schubnocke (Zeichen wie im Editor)
  const crownDrop = finite(g.crownDrop) && Math.abs(g.crownDrop) > EPS ? g.crownDrop : 0;
  const inclined = finite(g.drop) && g.drop > EPS && g.soleAngle > 0;
  const key = g.key && g.key.b > EPS && g.key.t > EPS ? g.key : null;
  if (crownDrop) dims.push(`${escapeHtml(L('schräge Krone', 'sloping crest'))} Δh<sub>K</sub> = ${len(Math.abs(crownDrop))} m`);
  if (inclined) dims.push(`${escapeHtml(L('Sohlneigung', 'base inclination'))} α<sub>s</sub> = ${plainNum(g.soleAngle)}°`);
  if (key) dims.push(`${escapeHtml(L('Schubnocke', 'shear key'))} a<sub>N</sub> = ${len(key.x)} m, b<sub>N</sub> = ${len(key.b)} m, t<sub>N</sub> = ${len(key.t)} m`);
  const alpha = finite(g.alpha) && g.alpha !== 0 ? `, ${escapeHtml(L('Wandneigung', 'wall inclination'))} α = ${plainNum(g.alpha).replace('-', '−')}°` : '';
  body += given(`${escapeHtml(L('Masse:', 'Dimensions:'))} ${dims.join(', ')}${alpha}; `
    + `${escapeHtml(L('Geländesprung', 'retained height'))} H = ${len(g.H)} m.`);

  const bDigits = inputDigits([g.bL, g.bW, g.bR], ctx.mid);
  const bSum = sumTex([g.bL, g.bW, g.bR], bDigits);
  body += sk('b', res(resultTex('b', `b_L + b_W + b_R = ${bSum.tex}`, g.b, bDigits, 'm', bSum.calc)));
  const dDigits = inputDigits([g.hW, g.hFM], ctx.mid);
  const dSum = sumTex([g.hW, g.hFM], dDigits);
  body += sk('D', res(resultTex('D', `h_W + h_{FM} = ${dSum.tex}`, g.D, dDigits, 'm', dSum.calc)));
  if (finite(g.H)) {
    const tDigits = Math.max(dDigits, inputDigits([g.H], ctx.mid));
    const Dt = fixed(g.D, tDigits);
    const Ht = fixed(g.H, tDigits);
    const raw = Number(Dt) - Number(Ht);
    if (g.D - g.H >= -EPS) body += sk('T', res(resultTex('T', `D - H = ${Dt} - ${Ht}`, g.T, tDigits, 'm', raw)));
    else body += sk('T', res(resultTex('T', `\\max(0,\\ D - H) = \\max(0,\\ ${Dt} - ${Ht})`, g.T, tDigits, 'm', Math.max(0, raw))));
  }
  body += note(inclined
    ? tx(
      'D ist die Tiefe der Spornspitze (y = 0) unter OK Gelände hinter der Mauer, T die Einbindung der Spornspitze unter das Gelände vor der Mauer.',
      'D is the depth of the toe tip (y = 0) below ground level behind the wall, T the embedment of the toe tip below the ground in front of the wall.',
    )
    : tx(
      'D ist die Tiefe der Fundamentunterkante unter OK Gelände hinter der Mauer; bis dorthin wirkt der aktive Erddruck. T ist die Einbindung unter das Gelände vor der Mauer' + (g.key ? '.' : '; so tief reicht der Erdwiderstand.'),
      'D is the depth of the footing underside below ground level behind the wall; the active earth pressure acts down to there. T is the embedment below the ground in front of the wall' + (g.key ? '.' : '; the passive resistance reaches that deep.'),
    ));
  if (crownDrop) {
    body += sk('crown', given(tx(
      `Schräge Krone: Die luftseitige obere Ecke der Wand liegt Δh_K = ${len(Math.abs(crownDrop))} m ${crownDrop > 0 ? 'tiefer' : 'höher'} als die erdseitige. Das ändert nur Fläche und Schwerpunkt der Wand (Schritt „Wand“).`,
      `Sloping crest: the air-side top corner of the stem lies Δh_K = ${len(Math.abs(crownDrop))} m ${crownDrop > 0 ? 'lower' : 'higher'} than the soil-side corner. This only changes area and centroid of the stem (step “Wall stem”).`,
    )));
  }
  if (inclined) {
    const bT = fixed(g.b, bDigits);
    const hs = [...(toe ? ['h_FL'] : []), 'h_FM', ...(heel ? ['h_FR'] : [])];
    const heights = `${hs.slice(0, -1).join(', ')}${hs.length > 1 ? L(' und ', ' and ') : ''}${hs[hs.length - 1]}`;
    const aS = plainNum(g.soleAngle);
    const rad = (g.soleAngle * Math.PI) / 180;
    body += sk('drop', given(tx(
      `Geneigte Sohle: Sie ist um die Spornspitze gedreht, die Ferse liegt tiefer (y = −x · tan α_s). ${heights} ${hs.length > 1 ? 'zählen' : 'zählt'} ab der Waagrechten durch die Spornspitze.`,
      `Inclined base: it is rotated about the toe tip, the heel lies lower (y = −x · tan α_s). ${heights} ${hs.length > 1 ? 'are' : 'is'} measured from the horizontal through the toe tip.`,
    )));
    const dh = fixed(g.drop, m3);
    body += sk('drop', eq(`\\Delta h_s = b \\cdot \\tan \\alpha_s = ${bT} \\cdot \\tan ${aS}^{\\circ} ${relation(Number(bT) * Math.tan(rad), dh)} ${dh}${unit('m')}`));
    const Dt = fixed(g.D, m3);
    body += sk('D_R', res(resultTex('D_R', `D + \\Delta h_s = ${Dt} + ${dh}`, g.D + g.drop, m3, 'm', Number(Dt) + Number(dh))));
    const bs = fixed(g.bSlope, m3);
    body += sk('drop b', res(resultTex("b'", `\\dfrac{b}{\\cos \\alpha_s} = \\dfrac{${bT}}{\\cos ${aS}^{\\circ}}`, g.bSlope, m3, 'm', Number(bT) / Math.cos(rad))));
    body += note(tx(
      `Δh_s: so viel liegt die Fersenunterkante tiefer als die Spornspitze. D_R ist ihre Tiefe unter OK Gelände; bis dorthin wirkt der aktive Erddruck. b′ = ${bs} m ist die schiefe Länge der Sohle; auf ihr wirken Sohldruck und Reibung.`,
      `Δh_s: this is how much lower the heel underside lies than the toe tip. D_R is its depth below ground level; the active earth pressure acts down to there. b′ = ${bs} m is the inclined length of the base; base pressure and friction act on it.`,
    ));
  }
  if (key && finite(g.H)) {
    const tN = g.T + key.low;
    const Tt = fixed(g.T, m3);
    const tt = fixed(key.t, inputDigits([key.t], ctx.mid));
    if (inclined && key.x > EPS) {
      const aN = fixed(key.x, inputDigits([key.x], ctx.mid));
      const aS = plainNum(g.soleAngle);
      body += sk('T_N key', res(resultTex('T_N', `T + a_N \\cdot \\tan \\alpha_s + t_N = ${Tt} + ${aN} \\cdot \\tan ${aS}^{\\circ} + ${tt}`, tN, m3, 'm', Number(Tt) + Number(aN) * Math.tan((g.soleAngle * Math.PI) / 180) + Number(tt))));
    } else {
      body += sk('T_N key', res(resultTex('T_N', `T + t_N = ${Tt} + ${tt}`, tN, m3, 'm', Number(Tt) + Number(tt))));
    }
    body += note(tx(
      'Schubnocke: Sie ragt unter die Sohle. T_N ist die Einbindung bis zur vorderen Unterkante der Nocke; so tief reicht der Erdwiderstand vor der Mauer.',
      'Shear key: it projects below the base. T_N is the embedment down to the front underside of the key; the passive resistance in front of the wall reaches that deep.',
    ));
  } else if (key) {
    body += sk('key', note(tx('Schubnocke: Sie ragt unter die Sohle; ihr Gewicht zählt zur Mauer.', 'Shear key: it projects below the base; its weight counts with the wall.')));
  }

  // Fallendes Gelände vor der Mauer: Der Erdwiderstand beginnt erst am Gelände an der Spornspitze (Prüfrunde 10.12.2026)
  const pDrop = g.passiveDrop;
  if (pDrop && finite(pDrop.dh) && finite(g.H)) {
    const xT = fixed(pDrop.x, m3);
    const bP = plainNum(Math.abs(pDrop.betaP));
    const dhT = fixed(pDrop.dh, m3);
    body += sk('passive drop', eq(`\\Delta h_p = x_W \\cdot \\tan |\\beta_p| = ${xT} \\cdot \\tan ${bP}^{\\circ} ${relation(Number(xT) * Math.tan((Math.abs(pDrop.betaP) * Math.PI) / 180), dhT)} ${dhT}${unit('m')}`));
    const Ht = fixed(g.H, m3);
    body += sk('passive drop', res(resultTex('z_p', `H + \\Delta h_p = ${Ht} + ${dhT}`, pDrop.top, m3, 'm', Number(Ht) + Number(dhT))));
    body += note(tx(
      `Das Gelände vor der Mauer fällt mit β_p = ${plainNum(pDrop.betaP).replace('-', '−')}° von der Wand weg. An der Spornspitze liegt es um Δh_p tiefer als an der Wand (x_W = ${xT} m: Spornspitze bis Wandvorderseite auf Geländehöhe). Der Erdwiderstand beginnt erst dort, in der Tiefe z_p; darüber ist kein Boden.`,
      `The ground in front of the wall falls away from the wall with β_p = ${plainNum(pDrop.betaP).replace('-', '−')}°. At the toe tip it lies Δh_p lower than at the wall (x_W = ${xT} m: toe tip to the wall front at ground level). The passive resistance only starts there, at depth z_p; above it there is no soil.`,
    ));
  }

  // Wo der Erddruck angreift (die Erddruck-Schritte danach rechnen auf dieser Ebene)
  const plane = wall.pressurePlane;
  if (plane && plane.heel) {
    const x = fixed(plane.x, ctx.mid);
    body += sk('plane', given(tx(
      `Erddruck: Er wirkt waagrecht auf die lotrechte Ebene durch das Fersenende (x = ${x} m), von der Sohle bis zum Gelände. Der Boden zwischen Wand und Ebene zählt als Gewicht (Schritt „Erdlast“).`,
      `Earth pressure: it acts horizontally on the vertical plane through the heel end (x = ${x} m), from the base up to the ground surface. The soil between the wall and the plane counts as weight (step “Soil load”).`,
    )));
    if (Math.abs(plane.raise) > EPS) {
      const run = fixed(plane.run, Math.abs(plane.run - g.bR) > EPS ? m3 : inputDigits([plane.run], ctx.mid));
      const first = up0(ctx, plane);
      const beta = plainNum(plane.beta);
      const dh = fixed(Math.abs(plane.raise), m3);
      const up = plane.raise > 0;
      // b′ ist die Länge der Sohle; die Strecke auf dem Gelände heisst immer b_β, wie in der Skizze
      const runTex = 'b_{\\beta}';
      const runTxt = 'b_β';
      if (Math.abs(plane.run - g.bR) > EPS) {
        // geneigte Wand: Wandrücken auf Geländehöhe nicht über der Fundamentecke
        const [bR, hW] = [fixed(g.bR, inputDigits([g.bR], ctx.mid)), fixed(g.hW, inputDigits([g.hW], ctx.mid))];
        const a = plainNum(g.alpha);
        body += sk('raise', eq(plain(resultTex(runTex, `b_R - h_W \\cdot \\tan \\alpha = ${bR} - ${hW} \\cdot \\tan ${g.alpha < 0 ? `(${a})^{\\circ}` : `${a}^{\\circ}`}`, plane.run, m3, 'm', Number(bR) - Number(hW) * Math.tan((g.alpha * Math.PI) / 180)))));
      }
      // fallendes Gelände: Δh ist hier (und in der Skizze) der Betrag
      const betaTex = up ? '\\beta' : '|\\beta|';
      body += sk('raise', eq(`\\Delta h = ${runTex} \\cdot \\tan ${betaTex} = ${run} \\cdot \\tan ${beta.replace('-', '')}^{\\circ} ${relation(Number(run) * Math.tan((Math.abs(plane.beta) * Math.PI) / 180), dh)} ${dh}${unit('m')}`));
      body += sk('raise', given(tx(
        `Das Gelände ist geneigt (β = ${beta}°): Über die Strecke ${runTxt} = ${run} m von der Wand bis zum Fersenende ${up ? 'steigt' : 'fällt'} es um Δh. Die Ebene ist darum D ${up ? '+' : '−'} Δh = ${fixed(plane.topY, m3)} m hoch. z zählt ab OK Gelände an der Wand; ${first > 1 ? `${first > 2 ? `die Schichten 1 ${first === 3 ? 'und' : 'bis'} ${first - 1} enden` : 'Schicht 1 endet'} schon vor der Ebene, dort beginnt der Boden mit Schicht ${first}` : 'die oberste Schicht beginnt an der Ebene deshalb'} bei z = ${fixed(-plane.raise, m3)} m.`,
        `The ground is inclined (β = ${beta}°): over the distance ${runTxt} = ${run} m from the wall to the heel end it ${up ? 'rises' : 'falls'} by Δh. The plane is therefore D ${up ? '+' : '−'} Δh = ${fixed(plane.topY, m3)} m high. z is measured from ground level at the wall; ${first > 1 ? `${first > 2 ? `layers 1 ${first === 3 ? 'and' : 'to'} ${first - 1} end` : 'layer 1 ends'} before the plane, where the soil starts with layer ${first}` : 'at the plane the top layer therefore starts'} at z = ${fixed(-plane.raise, m3)} m.`,
      ).replace(/-(\d)/g, '−$1')));
    }
  } else if (plane && plane.route === 'back' && plane.heelPossible) {
    const incl = Math.abs(plane.alpha) > EPS;
    const D = fixed(g.D, ctx.mid);
    // auch in der Prüfungsansicht sichtbar (given): gewählter Weg und der Weg des Skripts
    body += sk('plane', given(tx(
      `Gewählt: Erddruck auf den Wandrücken${incl ? ` (Wandneigung α = ${plane.alpha}°)` : ''}, von OK Gelände an der Wand bis zur Sohle: D = ${D} m. Das Skript (Kap. 10) setzt ihn auf die lotrechte Ebene durch das Fersenende an und zählt die Erde bis dorthin als Gewicht (Wahl „Ebene durch das Fersenende“).`,
      `Chosen: earth pressure on the back of the wall${incl ? ` (wall inclination α = ${plane.alpha}°)` : ''}, from ground level at the wall down to the base: D = ${D} m. The course notes (chapter 10) apply it to the vertical plane through the heel end and count the soil up to it as weight (option “plane through the heel end”).`,
    ).replace(/-(\d)/g, '−$1')));
  } else if (plane) {
    const heel = finite(g.x.heelR) && finite(g.x.wallR) && g.x.heelR - g.x.wallR > EPS; // Ferse da, aber die Wand ragt oben über sie hinaus
    body += sk('plane', given(heel ? tx(
      'Erddruck: Die Wand ragt oben über das Fersenende hinaus. Er wirkt darum direkt auf den Wandrücken, von OK Gelände bis zur Sohle.',
      'Earth pressure: at the top the wall extends beyond the heel end. It therefore acts directly on the back of the wall, from ground level down to the base.',
    ) : tx(
      'Erddruck: Ohne Ferse wirkt er direkt auf den Wandrücken, von OK Gelände bis zur Sohle.',
      'Earth pressure: without a heel it acts directly on the back of the wall, from ground level down to the base.',
    )));
  }
  if (plane && plane.matches === false) body += given(msgList(wall.warnings.filter((w) => w.code === 'wallPlaneMismatch'), ctx.d));

  const axis = wall.axis;
  const xK = fixed(axis.x, inputDigits([axis.x], ctx.mid));
  body += sk('axis', given(`${escapeHtml(L('Kippachse:', 'Overturning axis:'))} ${escapeHtml(axisName(axis.key))}.`));
  body += sk('axis', eq(axis.key === 'toeL' ? `x_K = ${xK}${unit('m')}` : `x_K = ${AXIS_TEX[axis.key]} = ${xK}${unit('m')}`));
  if (inclined && axis.x > EPS && finite(axis.y)) {
    const yK = fixed(axis.y, m3);
    const aS = plainNum(g.soleAngle);
    body += sk('axis', eq(`y_K = -x_K \\cdot \\tan \\alpha_s = -${xK} \\cdot \\tan ${aS}^{\\circ} ${relation(-Number(xK) * Math.tan((g.soleAngle * Math.PI) / 180), yK)} ${yK}${unit('m')}`));
    body += note(tx('Die Kippachse liegt auf der geneigten Sohle, also tiefer als die Spornspitze (y_K < 0).', 'The overturning axis lies on the inclined base, i.e. lower than the toe tip (y_K < 0).'));
  }
  const warn = wall.warnings.filter((w) => ['wallAxisFallback', 'wallEmbedmentMismatch', 'wallBaseAboveSole'].includes(w.code));
  if (warn.length) body += given(msgList(warn, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum eine Kippachse?', 'Why an overturning axis?'), [
      tx('Kippt die Mauer, dreht sie sich um eine Kante in der Sohle. Jede Kraft wirkt dann mit ihrem Abstand zu dieser Kante (Hebel). Üblich ist die vordere Kante des Sporns; die anderen Kanten zeigen, wie stark das Ergebnis von der Wahl abhängt.',
        'If the wall overturns, it rotates about an edge in the base. Every force then acts with its distance to that edge (lever arm). The usual choice is the front edge of the toe; the other edges show how much the result depends on that choice.'),
    ]);
    if (plane && plane.heel) {
      body += why(tx('Warum die Ebene durch das Fersenende?', 'Why the plane through the heel end?'), [
        tx('Der Boden über der Ferse bewegt sich mit der Mauer mit. Mauer und dieser Boden werden darum als ein Block betrachtet: Sein Gewicht hält, und der Erddruck des Bodens dahinter greift an der gedachten lotrechten Rückseite des Blocks an.',
          'The soil above the heel moves together with the wall. Wall and this soil are therefore treated as one block: its weight holds, and the earth pressure of the soil behind acts on the imaginary vertical back of the block.'),
      ]);
    }
  }
  addStep(ctx, L('Abmessungen und Kippachse', 'Dimensions and overturning axis'), body);
  sketchLast(ctx, 'dimensions', { wall, model: ctx.model, decimals: d });
}

// Fundament oder Wand: Fläche und Schwerpunkt
function bodyStep(ctx, wall, which, sym) {
  const g = wall.geometry;
  const body = wall.bodies[which];
  const m = ctx.mid;
  const m3 = ctx.m3;
  const isFooting = which === 'footing';
  const isKey = which === 'key';
  const S = isFooting ? 'F' : isKey ? 'N' : 'W';
  const parts = isFooting ? footingParts(g) : isKey ? keyParts(g) : wallParts(g);
  const single = parts.length === 1 && parts[0].shape === 'rect';
  const na = inputDigits([...parts.map((p) => p.A), body.A], m); // Stellen der Flächen
  let html = '';
  if (isKey) {
    html += note(g.drop > EPS
      ? tx('Die Schubnocke hängt unter der geneigten Sohle: oben folgt sie der Sohle, die Seiten sind lotrecht (Parallelogramm). Ihre Fläche ist Breite mal lotrechte Tiefe; der Schwerpunkt liegt in der Mitte.',
        'The shear key hangs below the inclined base: its top follows the base, its sides are vertical (parallelogram). Its area is width times vertical depth; the centroid lies in the middle.')
      : tx('Die Schubnocke ist ein Rechteck unter der Sohle (y < 0); ihr Schwerpunkt liegt in der Mitte.', 'The shear key is a rectangle below the base (y < 0); its centroid lies in the middle.'));
  } else if (single) {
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
      'Die Wand steht auf dem Fundament (ab y = h_FM). Ist sie oben schmaler oder geneigt, wird sie in Rechteck und Dreiecke oder nur in Dreiecke geteilt.',
      'The wall stem stands on the footing (from y = h_FM). If it is narrower at the top or inclined, it is split into a rectangle and triangles or into triangles only.',
    ));
    if (parts.some((p) => p.name[0] === 'Krone')) {
      html += note(tx(
        'Schräge Krone: Ein waagrechter Schnitt durch die tiefere obere Ecke trennt die Krone als Dreieck ab (Höhe Δh_K); darunter bleibt die Wand wie sonst.',
        'Sloping crest: a horizontal cut through the lower top corner separates the crest as a triangle (height Δh_K); below it the stem is as usual.',
      ));
    }
  }
  const unline = (line) => plain(line);
  if (isKey && partsMatch(parts, body)) {
    const p = parts[0];
    const k = g.key;
    const bT = fixed(k.b, inputDigits([k.b], m));
    const tT = fixed(k.t, inputDigits([k.t], m));
    const aT = fixed(k.x, inputDigits([k.x], m));
    html += sk('part1', res(resultTex('A_N', `b_N \\cdot t_N = ${bT} \\cdot ${tT}`, body.A, na, 'm^2', Number(bT) * Number(tT))));
    html += sk('S', res(resultTex('x_N', `a_N + \\dfrac{b_N}{2} = ${aT} + \\dfrac{${bT}}{2}`, body.xs, m3, 'm', Number(aT) + Number(bT) / 2)));
    if (p.shape === 'para') {
      const xN = fixed(body.xs, m3);
      const aS = plainNum(g.soleAngle);
      html += sk('S', eq(unline(resultTex('y_N', `-x_N \\cdot \\tan \\alpha_s - \\dfrac{t_N}{2} = -${xN} \\cdot \\tan ${aS}^{\\circ} - \\dfrac{${tT}}{2}`, body.ys, m3, 'm', -Number(xN) * Math.tan((g.soleAngle * Math.PI) / 180) - Number(tT) / 2))));
    } else {
      html += sk('S', eq(unline(resultTex('y_N', `-\\dfrac{t_N}{2} = -\\dfrac{${tT}}{2}`, body.ys, m3, 'm', -Number(tT) / 2))));
    }
  } else if (single && partsMatch(parts, body)) {
    const p = parts[0];
    const bT = fixed(p.b, inputDigits([p.b], m));
    const hT = fixed(p.h, inputDigits([p.h], m));
    if (isFooting) {
      html += sk('part1', res(resultTex('A_F', `b \\cdot h_{FM} = ${bT} \\cdot ${hT}`, body.A, na, 'm^2', Number(bT) * Number(hT))));
      html += sk('S', res(resultTex('x_F', `\\dfrac{b}{2} = \\dfrac{${bT}}{2}`, body.xs, m3, 'm', Number(bT) / 2)));
      html += sk('S', eq(unline(resultTex('y_F', `\\dfrac{h_{FM}}{2} = \\dfrac{${hT}}{2}`, body.ys, m3, 'm', Number(hT) / 2))));
    } else {
      const hTex = g.crown > 0 ? `(h_W + ${sym.crown})` : 'h_W';
      const bL = fixed(g.bL, inputDigits([g.bL], m));
      const hF = fixed(g.hFM, inputDigits([g.hFM], m));
      html += sk('part1', res(resultTex('A_W', `b_W \\cdot ${hTex} = ${bT} \\cdot ${hT}`, body.A, na, 'm^2', Number(bT) * Number(hT))));
      html += sk('S', res(resultTex('x_W', `b_L + \\dfrac{b_W}{2} = ${bL} + \\dfrac{${bT}}{2}`, body.xs, m3, 'm', Number(bL) + Number(bT) / 2)));
      html += sk('S', eq(unline(resultTex('y_W', `h_{FM} + \\dfrac{${hTex.replace(/[()]/g, '')}}{2} = ${hF} + \\dfrac{${hT}}{2}`, body.ys, m3, 'm', Number(hF) + Number(hT) / 2))));
    }
  } else if (partsMatch(parts, body)) {
    const rows = parts.map((p, i) => {
      const dims = p.shape === 'rect'
        ? `${dimText(p.b, m)} × ${dimText(p.h, m)}`
        : `½ · ${dimText(p.b, m)} · ${dimText(p.h, m)}`;
      const shape = p.shape === 'rect' ? L('Rechteck', 'rectangle') : L('Dreieck', 'triangle');
      const name = L(...p.name);
      // „Dreieck vorne“ bzw. „front triangle“ nennt die Form schon
      const label = name.toLowerCase().includes(shape.toLowerCase()) ? name : `${name}, ${shape}`;
      return row([td(`${partNo(i + 1)}${escapeHtml(upper(label))}${cellLine(dims)}`), td(htmlNum(p.A, na), 'num'), td(htmlNum(p.x, m3), 'num'), td(htmlNum(p.y, m3), 'num'), td(htmlNum(p.A * p.x, m3), 'num'), td(htmlNum(p.A * p.y, m3), 'num')], '', `part${i + 1}`);
    });
    const Ax = parts.reduce((s, p) => s + p.A * p.x, 0);
    const Ay = parts.reduce((s, p) => s + p.A * p.y, 0);
    rows.push(row([td('Σ'), td(htmlNum(body.A, na), 'num'), td(''), td(''), td(htmlNum(Ax, m3), 'num'), td(htmlNum(Ay, m3), 'num')], 'sum', 'S'));
    // Herkunft von x_i und y_i, einmal je Lösungsweg (Prüfrunde 26-12, Lesertest)
    if (!ctx.centroidRule) {
      ctx.centroidRule = true;
      html += given(tx('Schwerpunkt: Rechteck in der Mitte. Dreieck: Mittelwert der drei Ecken – mit rechtem Winkel ein Drittel der Seite von ihm entfernt. x_i ab der Vorderkante, y_i ab der Unterkante der Spornspitze.',
        'Centroid: rectangle in the middle. Triangle: mean of its three corners – with a right angle one third of the side away from it. x_i from the front edge, y_i from the bottom of the toe tip.'));
    }
    const tl = g.wallTop && g.wallTop.left;
    if (!isFooting && Math.abs(g.alpha || 0) > EPS && tl && finite(tl.x) && finite(tl.y)) {
      // Ecke, aus der die Dreiecke vorne und hinten entstehen: Sie stand nur als Zahl im Schwerpunkt-Beispiel
      const h = fixed(tl.y - g.hFM, inputDigits([tl.y - g.hFM], m));
      const [bL, bW, bT] = [g.bL, g.bW, g.bWtop].map((v) => fixed(v, inputDigits([v], m)));
      const hTex = Math.abs(tl.y - g.hFM - g.hW) < EPS ? 'h_W' : 'h';
      const a = plainNum(g.alpha);
      const tr = g.wallTop.right;
      const level = tr && finite(tr.y) && Math.abs(tr.y - tl.y) < EPS; // schräge Krone: Das zweite Dreieck endet am Wandrücken auf der Höhe der vorderen Ecke
      const hNote = hTex === 'h' ? tx(' (h: Höhe über dem Fundament)', ' (h: height above the footing)') : '';
      html += given((level ? tx('Obere hintere Ecke der Wand', 'Top back corner of the stem') : tx('Punkt auf dem Wandrücken in der Höhe der vorderen Ecke', 'Point on the back of the wall at the height of the front corner')) + hNote + ':');
      const back = Math.tan((g.alpha * Math.PI) / 180);
      html += sk('S', eq(plain(resultTex('x', `b_L + b_W + ${hTex} \\cdot \\tan \\alpha = ${bL} + ${bW} + ${h} \\cdot \\tan ${g.alpha < 0 ? `(${a})^{\\circ}` : `${a}^{\\circ}`}`, g.bL + g.bW + (tl.y - g.hFM) * back, m3, 'm', Number(bL) + Number(bW) + Number(h) * back))));
      html += given(tx('Obere vordere Ecke der Wand', 'Top front corner of the stem') + ':');
      html += sk('S', eq(plain(resultTex('x', `b_L + b_W + ${hTex} \\cdot \\tan \\alpha - ${L('b_{\\text{Wo}}', 'b_{\\text{Wt}}')} = ${bL} + ${bW} + ${h} \\cdot \\tan ${g.alpha < 0 ? `(${a})^{\\circ}` : `${a}^{\\circ}`} - ${bT}`, tl.x, m3, 'm', Number(bL) + Number(bW) + Number(h) * Math.tan((g.alpha * Math.PI) / 180) - Number(bT)))));
    }
    html += tableHtml([
      th(escapeHtml(L('Teilfläche (Masse in m)', 'Part (dimensions in m)'))), th('A<sub>i</sub> [m²]', true), th('x<sub>i</sub> [m]', true), th('y<sub>i</sub> [m]', true),
      th('A<sub>i</sub>·x<sub>i</sub> [m³]', true), th('A<sub>i</sub>·y<sub>i</sub> [m³]', true),
    ], rows);
    html += centroidExample(ctx, parts.map((p, i) => ({ nr: i + 1, pts: p.shape === 'tri' ? p.pts : null, A: p.A })));
    html += roundedSum([[parts.map((p) => p.A), body.A, na], [parts.map((p) => p.A * p.x), Ax, m3], [parts.map((p) => p.A * p.y), Ay, m3]]);
    const sum = sumLine(parts.map((p) => p.A), na);
    html += sk('S', res(resultTex(`A_${S}`, `\\Sigma A_i = ${sum.tex}`, body.A, na, 'm^2', sum.calc)));
    html += sk('S', res(resultTex(`x_${S}`, `\\dfrac{\\Sigma A_i \\cdot x_i}{A_${S}} = \\dfrac{${fixed(Ax, m3)}}{${fixed(body.A, na)}}`, body.xs, m3, 'm', shown(Ax, m3) / shown(body.A, na))));
    html += sk('S', eq(unline(resultTex(`y_${S}`, `\\dfrac{\\Sigma A_i \\cdot y_i}{A_${S}} = \\dfrac{${fixed(Ay, m3)}}{${fixed(body.A, na)}}`, body.ys, m3, 'm', shown(Ay, m3) / shown(body.A, na)))));
  } else {
    // Form, die sich nicht in Rechtecke und Dreiecke dieser Art zerlegen lässt: Werte aus dem Rechenmodul
    // (Schwerpunkt aus den Eckpunkten des Vielecks)
    html += given(tx('Fläche und Schwerpunkt aus den Eckpunkten:', 'Area and centroid from the corner points:'));
    html += sk('S', res(`A_${S} = ${underlined(`${fixed(body.A, na)}${unit('m^2')}`)}`));
    html += sk('S', res(`x_${S} = ${underlined(`${fixed(body.xs, m3)}${unit('m')}`)}`));
    html += sk('S', eq(`y_${S} = ${fixed(body.ys, m3)}${unit('m')}`));
  }
  if (!isKey && parts.some((p) => p.y < 0)) {
    html += note(tx('Der Sohlkeil liegt unter y = 0 (unter der Spornspitze): Sein y_i ist negativ.', 'The base wedge lies below y = 0 (below the toe tip): its y_i is negative.'));
  }
  html += note(tx(
    `y_${S} braucht es nur für die Lage des Schwerpunkts in der Skizze; in die Nachweise geht x_${S} ein.`,
    `y_${S} is only needed for the position of the centroid in the sketch; the checks use x_${S}.`,
  ));
  if (ctx.explain && isKey) {
    html += why(tx('Wozu die Schubnocke?', 'What is the shear key for?'), [
      tx('Die Nocke ragt unter der Sohle in den Boden. Will die Mauer gleiten, muss sie den Boden vor der Nocke mitschieben: Die Gleitfuge liegt tiefer, und davor hält mehr Erdwiderstand.',
        'The key reaches below the base into the soil. If the wall wants to slide, it has to push the soil in front of the key along: the sliding surface lies deeper, and more passive resistance holds in front of it.'),
      tx('Für ein Rechteck ist A = b_N · t_N, der Schwerpunkt liegt in der Mitte. Das Gewicht der Nocke zählt zum Eigengewicht der Mauer.',
        'For a rectangle A = b_N · t_N, the centroid lies in the middle. The weight of the key counts towards the self-weight of the wall.'),
    ]);
  }
  if (ctx.explain && !isKey) {
    html += why(tx('Warum Teilflächen?', 'Why split into parts?'), [
      tx('Für Rechteck und Dreieck kennt man den Schwerpunkt. Der Schwerpunkt der ganzen Fläche ist Σ(A·x)/ΣA: Jede Teilfläche zählt mit ihrer Grösse.',
        'The centroids of a rectangle and a triangle are known. The centroid of the whole area is Σ(A·x)/ΣA: each part counts with its size.'),
    ]);
  }
  const title = isFooting ? L('Fundament: Fläche und Schwerpunkt', 'Footing: area and centroid')
    : isKey ? L('Schubnocke: Fläche und Schwerpunkt', 'Shear key: area and centroid') : L('Wand: Fläche und Schwerpunkt', 'Wall stem: area and centroid');
  addStep(ctx, title, html);
  sketchLast(ctx, 'bodies', { wall, model: ctx.model, decimals: ctx.d, which, parts: partsMatch(parts, body) ? parts : null });
}

// Hebel zur Kippachse a = x − x_K (immer gezeigt; negativ: die Kraft liegt vor der Achse)
function leverLine(ctx, wall, aSym, xSym, x, lever, id) {
  const m3 = ctx.m3;
  const xs = fixed(x, m3);
  const xK = fixed(wall.axis.x, m3);
  let html = sk(id, eq(`${aSym} = ${xSym} - x_K = ${xs} - ${xK} ${relation(Number(xs) - Number(xK), fixed(lever, m3))} ${fixed(lever, m3)}${unit('m')}`));
  if (lever < -EPS) {
    html += note(tx(
      'Negativ: Die Kraft liegt vor der Kippachse und kippt die Mauer. In der Momententabelle steht der Betrag, die Richtung zeigt der Drehpfeil.',
      'Negative: the force lies in front of the overturning axis and overturns the wall. The table of moments shows the absolute value, the rotation arrow shows the direction.',
    ));
  }
  return html;
}

function weightStep(ctx, wall, sym) {
  const { total } = wall.bodies;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const d = ctx.d;
  // Körper der Mauer: Fundament, Wand und – wenn es sie gibt – die Schubnocke
  const list = [['F', wall.bodies.footing], ['W', wall.bodies.wall]];
  if (wall.bodies.key && wall.bodies.key.A > EPS) list.push(['N', wall.bodies.key]);
  const withKey = list.length > 2;
  const na = inputDigits([...list.map(([, b]) => b.A), total.A], m); // Flächen: Mit 2 Stellen gab 25 · 2.84 nicht das gezeigte Gewicht
  let body = note(tx(
    `Gerechnet wird je Meter Mauer; das Gewicht wirkt im gemeinsamen Schwerpunkt von Fundament${withKey ? ', Wand und Schubnocke' : ' und Wand'}.`,
    `The calculation is per metre of wall; the weight acts at the common centroid of footing${withKey ? ', stem and shear key' : ' and stem'}.`,
  ));
  // auch in der Stufe „Prüfung“: Herkunft der 25
  body += given(`${escapeHtml(L('Wichte des Betons (fest):', 'Unit weight of concrete (fixed):'))} γ<sub>${escapeHtml(L('Beton', 'concrete'))}</sub> = ${plainNum(wall.bodies.gamma)} kN/m³.`);
  const areas = list.map(([, b]) => fixed(b.A, na));
  const ids = `G_Mauer ${list.map(([s]) => `S_${s}`).join(' ')}`;
  body += eq(plain(resultTex('A', `${list.map(([s]) => `A_${s}`).join(' + ')} = ${areas.join(' + ')}`, total.A, na, 'm^2', areas.reduce((s, a) => s + Number(a), 0))));
  const At = fixed(total.A, na);
  const mean = (axis, lhs, value, final) => {
    const vals = list.map(([, b]) => fixed(axis === 'x' ? b.xs : b.ys, m3));
    const symTop = list.map(([s]) => `A_${s} \\cdot ${axis}_${s}`).join(' + ');
    // negative Koordinaten (Sohlkeil, Nocke unter y = 0) in Klammern
    const numTop = list.map((_, i) => `${areas[i]} \\cdot ${Number(vals[i]) < 0 ? `(${vals[i]})` : vals[i]}`).join(' + ');
    const calc = list.reduce((s, _, i) => s + Number(areas[i]) * Number(vals[i]), 0) / Number(At);
    const line = resultTex(lhs, `\\dfrac{${symTop}}{A} = \\dfrac{${numTop}}{${At}}`, value, m3, 'm', calc);
    return sk(ids, final ? res(line) : eq(plain(line)));
  };
  body += mean('x', sym.xc, total.xs, true);
  body += mean('y', sym.yc, total.ys, false);
  body += sk('G_Mauer', res(resultTex(sym.Gc, `${L('\\gamma_{\\text{Beton}}', '\\gamma_{\\text{concrete}}')} \\cdot A = ${plainNum(wall.bodies.gamma)} \\cdot ${At}`, total.G, d, 'kN/m', wall.bodies.gamma * Number(At))));
  body += leverLine(ctx, wall, sym.ac, sym.xc, total.xs, total.lever, 'G_Mauer');
  body += note(tx(
    `y_${L('Mauer', 'wall')} zeigt nur die Lage von S in der Skizze: Das Gewicht wirkt lotrecht, darum zählt für sein Moment nur der waagrechte Abstand zur Kippachse.`,
    `y_${L('Mauer', 'wall')} only shows the position of S in the sketch: the weight acts vertically, so only the horizontal distance to the overturning axis counts for its moment.`,
  ));
  if (wall.uplift) {
    body += given(tx(
      'Grundwasser: Der Beton zählt auch unter dem Grundwasserspiegel mit seinem vollen Gewicht. Den Auftrieb übernimmt der Wasserdruck U auf die Sohle (eigener Schritt).',
      'Groundwater: the concrete counts with its full weight, also below the groundwater level. The buoyancy is taken up by the water pressure U on the base (separate step).',
    ));
  } else if (waterAtWall(ctx, wall)) {
    body += given(tx(
      'Grundwasser: Der Beton zählt hier auch unter dem Grundwasserspiegel mit seinem vollen Gewicht (kein Auftrieb der Mauer angesetzt).',
      'Groundwater: the concrete counts with its full weight here, also below the groundwater level (no buoyancy of the wall is applied).',
    ));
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

// Name eines Erdkörpers: „Ferse, Schicht 1.2, unter GWS (γ′)“, „Sporn, passive Schicht 1“ (Nummern wie in den
// Erddruck-Schritten, pieceNr aus solution-sketch.js). Mit Sohlwasserdruck U (total) zählt der Boden unter dem GWS mit γ.
function faceLabel(face, total = false, noToe = false) {
  const nr = pieceNr(face);
  const wet = !face.wet ? '' : total ? L(', unter GWS (γ)', ', below groundwater (γ)') : L(', unter GWS (γ′)', ', below groundwater (γ′)');
  if (face.side === 'passive') return `${noToe ? L('Vorderseite, passive Schicht', 'Front face, passive layer') : L('Sporn, passive Schicht', 'Toe, passive layer')} ${nr}${wet}`;
  return `${L('Ferse, Schicht', 'Heel, layer')} ${nr}${wet}`;
}

function soilStep(ctx, wall, sym) {
  const loads = wall.earthLoads;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const d = ctx.d;
  const faces = Array.isArray(loads.faces) ? loads.faces : [];
  const na = inputDigits(faces.map((f) => f.A), m); // Stellen der Flächen
  const onHeel = faces.some((f) => f.side !== 'passive');
  const onToe = faces.some((f) => f.side === 'passive');
  const slope = Math.abs(loads.betaActive || 0) > EPS;
  // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erde über der Ferse nur bis OK Gelände an der Wand
  const pp = wall.pressurePlane;
  const back = Boolean(pp && pp.route === 'back' && pp.heelPossible);
  const noToe = !(wall.geometry.bL > EPS); // ohne Sporn: Boden auf der geneigten Vorderseite
  const title = onHeel && onToe ? (noToe ? L('Erdlast über der Ferse und auf der Vorderseite', 'Soil load on the heel and on the front face') : L('Erdlast über Ferse und Sporn', 'Soil load on heel and toe'))
    : onToe ? (noToe ? L('Erdlast auf der Vorderseite', 'Soil load on the front face') : L('Erdlast über dem Sporn', 'Soil load on the toe'))
      : onHeel ? L('Erdlast über der Ferse', 'Soil load on the heel') : L('Erdlast auf dem Fundament', 'Soil load on the footing');
  if (!faces.length || !loads.total) {
    addStep(ctx, title, given(tx('Auf dem Fundament liegt kein Boden.', 'There is no soil on the footing.')));
    return;
  }
  // Text passend zum Fall: nur die Seiten nennen, die es gibt
  const de = [];
  const en = [];
  if (onHeel) {
    if (back) {
      // fallendes Gelände: Der Boden reicht nur bis zum Gelände, einen Erdkeil darüber gibt es nicht
      const falls = (loads.betaActive || 0) < -EPS;
      de.push(`Der Boden über der Ferse (zwischen Wandrückseite, Fersenkante und ${falls ? 'dem fallenden Gelände' : 'OK Gelände an der Wand'}) drückt mit seinem Gewicht auf das Fundament. Der Erddruck wirkt auf den Wandrücken${falls ? '.' : '; der Erdkeil über OK Gelände an der Wand zählt darum nicht als Gewicht.'}`);
      en.push(`The soil above the heel (between the back of the wall, the heel edge and ${falls ? 'the falling ground surface' : 'ground level at the wall'}) presses on the footing with its weight. The earth pressure acts on the back of the wall${falls ? '.' : ', so the soil wedge above ground level at the wall does not count as weight.'}`);
    } else if (loads.heelPlane) {
      de.push(`Der Boden über der Ferse – zwischen Wandrückseite, der lotrechten Ebene durch das Fersenende und dem Gelände${slope ? ' (mit dem Geländekeil)' : ''} – drückt mit seinem Gewicht auf das Fundament. Der Erddruck wirkt erst auf diese Ebene.`);
      en.push(`The soil above the heel – between the back of the wall, the vertical plane through the heel end and the ground surface${slope ? ' (including the ground wedge)' : ''} – presses on the footing with its weight. The earth pressure acts on that plane.`);
    } else {
      de.push('Der Boden über der Ferse (zwischen Wandrückseite, Fersenkante und Gelände) drückt mit seinem Gewicht auf das Fundament.');
      en.push('The soil above the heel (between the back of the wall, the heel edge and the ground surface) presses on the footing with its weight.');
    }
  }
  if (onToe) {
    const [onDe, onEn] = noToe ? ['auf der geneigten Vorderseite der Wand', 'on the inclined front face of the wall'] : ['über dem Sporn vor der Mauer', 'above the toe in front of the wall'];
    de.push(onHeel ? `Dazu kommt der Boden ${onDe}.` : `Der Boden ${onDe} drückt mit seinem Gewicht auf ${noToe ? 'die Mauer' : 'das Fundament'}; eine Ferse gibt es nicht.`);
    en.push(onHeel ? `The soil ${onEn} is added.` : `The soil ${onEn} presses on the ${noToe ? 'wall' : 'footing'} with its weight; there is no heel.`);
  }
  // Teilschichten des Erddrucks, die nicht der GWS trennt (gleiche Schicht, beide trocken oder beide nass)
  if (faces.some((f, i) => i > 0 && f.side !== 'passive' && faces[i - 1].side === f.side && faces[i - 1].nr === f.nr && Boolean(faces[i - 1].wet) === Boolean(f.wet))) {
    de.push('Die Teilschichten sind die des Erddrucks (geteilt, wo dort der massgebende Druck wechselt); für das Gewicht ändert die Teilung nichts.');
    en.push('The sublayers are those of the earth pressure (divided where the governing pressure changes there); for the weight the division makes no difference.');
  }
  let body = note(tx(de.join(' '), en.join(' ')));
  if (onHeel && Math.abs(wall.geometry.alpha || 0) > EPS) {
    const g = wall.geometry;
    const xb = fixed(g.bL + g.bW, inputDigits([g.bL + g.bW], m));
    const hF = fixed(g.hFM, inputDigits([g.hFM], m));
    const a = plainNum(g.alpha);
    body += given(tx('Der Wandrücken ist geneigt. In der Höhe y (Schichtgrenze: y = D − z) liegt er bei:', 'The back of the wall is inclined. At the height y (layer boundary: y = D − z) it lies at:'));
    body += eq(`x = b_L + b_W + (y - h_{FM}) \\cdot \\tan \\alpha = ${xb} + (y - ${hF}) \\cdot \\tan ${g.alpha < 0 ? `(${a})^{\\circ}` : `${a}^{\\circ}`}`);
  }
  const rows = faces.map((f, i) => {
    const form = polygonForm(f.points, m);
    return row([
      td(`${partNo(i + 1)}${escapeHtml(faceLabel(f, Boolean(wall.uplift), noToe))}${cellLines(form)}`), td(plainNum(f.gamma), 'num'), td(htmlNum(f.A, na), 'num'), td(htmlNum(f.G, d), 'num'),
      td(htmlNum(f.xs, m3), 'num'), td(htmlNum(f.G * f.xs, d), 'num'),
    ], '', `part${i + 1}`);
  });
  const Gx = faces.reduce((s, f) => s + f.G * f.xs, 0);
  rows.push(row([td('Σ'), td(''), td(''), td(htmlNum(loads.total.G, d), 'num'), td(''), td(htmlNum(Gx, d), 'num')], 'sum', 'G_Erde'));
  body += tableHtml([
    th(escapeHtml(L('Erdkörper (Masse in m)', 'Soil body (dimensions in m)'))), th('γ [kN/m³]', true), th('A<sub>i</sub> [m²]', true), th('G<sub>i</sub> = γ·A<sub>i</sub> [kN/m]', true), th('x<sub>i</sub> [m]', true), th('G<sub>i</sub>·x<sub>i</sub> [kNm/m]', true),
  ], rows);
  body += centroidExample(ctx, faces.map((f, i) => ({ nr: i + 1, pts: cornersOf(f.points).map((p) => [p.x, p.y]), A: f.A })), false);
  const totals = [];
  const products = faces.flatMap((f) => [[f.gamma, f.A, f.G, 6, na, d], [f.G, f.xs, f.G * f.xs, d, m3, d]]);
  body += stripExample(ctx, faces, totals, products);
  body += roundedSum([[faces.map((f) => f.G), loads.total.G, d], [faces.map((f) => f.G * f.xs), Gx, d], ...totals], products);
  if (faces.length === 1) {
    // ein Erdkörper: keine Summe aus einem Summanden
    body += sk('G_Erde', res(`${sym.Gs} = G_1 = ${underlined(`${fixed(loads.total.G, d)}${unit('kN/m')}`)}`));
    body += sk('G_Erde', res(`${sym.xs} = x_1 = ${underlined(`${fixed(loads.total.xs, m3)}${unit('m')}`)}`));
  } else {
    const sum = sumLine(faces.map((f) => f.G), d);
    body += sk('G_Erde', res(resultTex(sym.Gs, `\\Sigma G_i = ${sum.tex}`, loads.total.G, d, 'kN/m', sum.calc)));
    body += sk('G_Erde', res(resultTex(sym.xs, `\\dfrac{\\Sigma G_i \\cdot x_i}{${sym.Gs}} = \\dfrac{${fixed(Gx, d)}}{${fixed(loads.total.G, d)}}`, loads.total.xs, m3, 'm', shown(Gx, d) / shown(loads.total.G, d))));
  }
  body += leverLine(ctx, wall, sym.as, sym.xs, loads.total.xs, loads.total.lever, 'G_Erde');
  if (faces.some((f) => f.wet)) {
    body += note(wall.uplift
      ? tx('Unter dem Grundwasserspiegel zählt der Boden hier mit seiner vollen Wichte γ: Den Auftrieb von Mauer und Boden übernimmt der Wasserdruck U auf die Sohle (eigener Schritt). Mit γ′ würde der Auftrieb des Bodens doppelt abgezogen.',
        'Below the groundwater level the soil counts with its full unit weight γ here: the buoyancy of wall and soil is taken up by the water pressure U on the base (separate step). With γ′ the buoyancy of the soil would be deducted twice.')
      : tx('Unter dem Grundwasserspiegel zählt der Boden mit γ′ = γ − γ_w (Auftrieb).', 'Below the groundwater level the soil counts with γ′ = γ − γ_w (buoyancy).'));
  }
  if (ctx.explain && onHeel) {
    body += why(tx('Warum hilft der Boden auf der Ferse?', 'Why does the soil on the heel help?'), [
      tx('Der Boden über der Ferse steht auf dem Fundament und drückt es nach unten. Er liegt hinter der Kippachse und hält die Mauer deshalb gegen das Kippen und gibt Reibung in der Sohle. Darum hat eine Winkelstützmauer eine lange Ferse.',
        'The soil above the heel stands on the footing and presses it down. It lies behind the overturning axis and therefore holds the wall against overturning and provides friction in the base. That is why a cantilever retaining wall has a long heel.'),
    ]);
  }
  addStep(ctx, title, body);
  sketchLast(ctx, 'soilLoad', { wall, model: ctx.model, decimals: d });
}

function surchargeStep(ctx, wall) {
  const s = wall.surcharge;
  const g = wall.geometry;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const d = ctx.d;
  let body = '';
  const bL = fixed(g.bL, inputDigits([g.bL], m));
  const bW = fixed(g.bW, inputDigits([g.bW], m));
  if (s.tilted && Number.isFinite(s.from) && Number.isFinite(s.to)) {
    // geneigte Wand (Prüfrunde 5, O1): Streifen vom Wandrücken auf Geländehöhe bis zum Fersenende, wie der Erdkörper
    body += note(tx('Die Auflast q wirkt auf dem Gelände über der Ferse: vom Wandrücken auf Geländehöhe (x_tR) bis zum Fersenende. Die Wand ist geneigt, darum ist dieser Streifen nicht b_R breit.',
      'The surcharge q acts on the ground above the heel: from the wall back at ground level (x_tR) to the end of the heel. The wall is inclined, so this strip is not b_R wide.'));
    const hW = fixed(g.hW, inputDigits([g.hW], m));
    const a = plainNum(g.alpha);
    const aT = g.alpha < 0 ? `(${a})^{\\circ}` : `${a}^{\\circ}`;
    const xt = fixed(s.from, m3);
    body += sk('G_q', res(resultTex('x_{tR}', `b_L + b_W + h_W \\cdot \\tan \\alpha = ${bL} + ${bW} + ${hW} \\cdot \\tan ${aT}`, s.from, m3, 'm', Number(bL) + Number(bW) + Number(hW) * Math.tan((g.alpha * Math.PI) / 180))));
    const bT = fixed(s.to, inputDigits([s.to], m));
    const bq = fixed(s.width, m3);
    body += sk('G_q', res(resultTex('b_q', `b - x_{tR} = ${bT} - ${Number(xt) < 0 ? `(${xt})` : xt}`, s.width, m3, 'm', Number(bT) - Number(xt))));
    body += sk('G_q', res(resultTex('G_q', `q \\cdot b_q = ${plainNum(s.q)} \\cdot ${bq}`, s.G, d, 'kN/m', s.q * Number(bq))));
    body += sk('G_q', res(resultTex('x_q', `\\dfrac{x_{tR} + b}{2} = \\dfrac{${xt} + ${bT}}{2}`, s.x, m3, 'm', (Number(xt) + Number(bT)) / 2)));
  } else {
    body += note(tx('Die Auflast q wirkt auf dem Gelände über der Ferse, also auf der Breite b_R.', 'The surcharge q acts on the ground above the heel, i.e. on the width b_R.'));
    const bR = fixed(g.bR, inputDigits([g.bR], m));
    body += sk('G_q', res(resultTex('G_q', `q \\cdot b_R = ${plainNum(s.q)} \\cdot ${bR}`, s.G, d, 'kN/m', s.q * Number(bR))));
    body += sk('G_q', res(resultTex('x_q', `b_L + b_W + \\dfrac{b_R}{2} = ${bL} + ${bW} + \\dfrac{${bR}}{2}`, s.x, m3, 'm', Number(bL) + Number(bW) + Number(bR) / 2)));
  }
  body += leverLine(ctx, wall, 'a_q', 'x_q', s.x, s.lever, 'G_q');
  const cat = escapeHtml(({ GE: 'G,E', Q1: 'Q,1', Q2: 'Q,2' })[s.category] || s.category || '–'); // wie in der Auswahl
  if (s.resisting) {
    body += given(`${escapeHtml(L('Kategorie', 'Category'))} ${cat}: ${tx('ständige Auflast – sie zählt beim Kippen und Gleiten als haltendes Gewicht.', 'permanent surcharge – it counts as a stabilising weight for overturning and sliding.')}`);
  } else if (s.M < 0) {
    body += given(`${escapeHtml(L('Kategorie', 'Category'))} ${cat}: ${tx('Die Auflast liegt vor der Kippachse und wirkt beim Kippen treibend.', 'The surcharge lies in front of the overturning axis and acts as a driving load for overturning.')}`);
  } else {
    body += given(`${escapeHtml(L('Kategorie', 'Category'))} ${cat}: ${tx('veränderliche Auflast – sie zählt beim Kippen und Gleiten nicht als haltendes Gewicht.', 'variable surcharge – it does not count as a stabilising weight for overturning and sliding.')}`);
  }
  // veränderlich: Der Sohldruck wird mit und ohne q gerechnet (wall.soilPressure.cases)
  const both = Boolean(wall.soilPressure && wall.soilPressure.cases);
  body += note(both
    ? tx('Im Erddruck wirkt die Auflast immer. Der Sohldruck wird mit und ohne q gerechnet.', 'In the earth pressure the surcharge always acts. The base pressure is calculated with and without q.')
    : tx('Im Erddruck wirkt die Auflast immer; beim Sohldruck zählt sie voll als senkrechte Last.', 'In the earth pressure the surcharge always acts; for the base pressure it counts fully as a vertical load.'));
  if (ctx.explain) {
    body += why(tx('Warum zählt eine veränderliche Auflast nicht als Gewicht?', 'Why does a variable surcharge not count as weight?'), [
      tx('Eine veränderliche Last kann fehlen. Sie darf die Mauer nicht halten, weil sie im ungünstigen Moment nicht da ist; den Erddruck erhöht sie aber, solange sie da ist.',
        'A variable load may be absent. It must not hold the wall, because it may be missing at the unfavourable moment; but it increases the earth pressure while it is there.'),
    ]);
  }
  addStep(ctx, L('Auflast auf der Ferse', 'Surcharge on the heel'), body);
  sketchLast(ctx, 'surcharge', { wall, model: ctx.model, decimals: d });
}

// Wasserdruck auf die Sohle (Entscheid 08.12.2026, retaining-wall.js upliftOf): Trapez bzw. Dreieck unter der Sohle,
// mit Schubnocke der Zuschlag γ_w·t_N unter ihrer Unterkante; Resultierende U senkrecht zur Sohle, Lage x_U entlang der
// Sohle (geneigt: x′_U), Hebel zur Kippachse a_U = x_U − x_K
function upliftStep(ctx, wall) {
  const u = wall.uplift;
  const g = wall.geometry;
  const d = ctx.d;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const inclined = g.soleAngle > 0 && g.drop > EPS;
  const aS = inclined ? plainNum(g.soleAngle) : '';
  const rad = inclined ? (g.soleAngle * Math.PI) / 180 : 0;
  const gwsName = L('GWS', 'GWL');
  const zg = `z_{\\text{${gwsName}}}`;
  const len = (value) => fixed(value, inputDigits([value], m));
  const gws = len(u.gws);
  const H = len(g.H);
  const D = len(g.D);
  const DR = fixed(g.D + g.drop, inputDigits([g.D + g.drop], m));
  let body = note(tx(
    'Steht das Grundwasser über der Sohle, drückt es von unten senkrecht auf die Sohle (Sohlwasserdruck U). An der Spornspitze gilt der Wasserspiegel vor der Mauer – dort steht das Wasser höchstens bis zum Gelände –, an der Ferse der Grundwasserspiegel hinter der Mauer; dazwischen verläuft der Druck linear.',
    'If the groundwater stands above the base, it presses on the base from below, normal to it (uplift U). At the toe tip the water level in front of the wall applies – there the water stands at most up to the ground –, at the heel the groundwater level behind the wall; in between the pressure varies linearly.',
  ));
  body += given(`z<sub>${gwsName}</sub> = ${gws} m, H = ${H} m, D = ${D} m${inclined ? `, D<sub>R</sub> = D + Δh<sub>s</sub> = ${DR} m` : ''}, γ<sub>w</sub> = 10 kN/m³`);
  const zv = len(u.zFront);
  body += sk('U', eq(`z_v = \\max(${zg},\\ H) = \\max(${gws},\\ ${H}) = ${zv}${unit('m')}`));
  const uS = fixed(u.uToe, d);
  const uF = fixed(u.uHeel, d);
  const dTip = inclined ? 'D_R' : 'D';
  body += sk('U', eq(`u_{\\text{Sp}} = \\gamma_w \\cdot (D - z_v) = 10 \\cdot (${D} - ${zv}) ${relation(10 * (Number(D) - Number(zv)), uS)} ${uS}${unit('kN/m^2')}`));
  body += sk('U', eq(`u_{\\text{F}} = \\gamma_w \\cdot (${dTip} - ${zg}) = 10 \\cdot (${inclined ? DR : D} - ${gws}) ${relation(10 * (Number(inclined ? DR : D) - Number(gws)), uF)} ${uF}${unit('kN/m^2')}`));
  const bText = fixed(g.b, inputDigits([g.b], m));
  // Lage ab der Spornspitze, bei geneigter Sohle entlang der Sohle gemessen (x′); s heisst nur die Setzung
  const X = inclined ? "x'" : 'x';
  const parts = [];
  const s = u.sole;
  if (s) {
    const lenSym = inclined ? "b'" : 'b';
    const bLen = inclined ? fixed(g.bSlope, m3) : bText;
    if (u.uToe >= -EPS) {
      // ganze Sohle im Wasser: Trapez
      body += sk('U', eq(plain(resultTex('U_S', `\\dfrac{u_{\\text{Sp}} + u_{\\text{F}}}{2} \\cdot ${lenSym} = \\dfrac{${uS} + ${uF}}{2} \\cdot ${bLen}`, s.U, d, 'kN/m', ((Number(uS) + Number(uF)) / 2) * Number(bLen)))));
      const sum = Number(uS) + Number(uF);
      body += sk('U', eq(plain(resultTex(`${X}_S`, `\\dfrac{${lenSym}}{3} \\cdot \\dfrac{u_{\\text{Sp}} + 2 \\cdot u_{\\text{F}}}{u_{\\text{Sp}} + u_{\\text{F}}} = \\dfrac{${bLen}}{3} \\cdot \\dfrac{${uS} + 2 \\cdot ${uF}}{${uS} + ${uF}}`, s.s, m3, 'm',
        sum > 0 ? (Number(bLen) / 3) * ((Number(uS) + 2 * Number(uF)) / sum) : s.s))));
    } else {
      // nur der hintere Teil der Sohle liegt unter dem Wasserspiegel: Dreieck ab x_0
      const x0 = fixed(s.from, m3);
      body += note(tx(
        'Der Wasserspiegel liegt an der Spornspitze unter der Sohle (u_Sp negativ): Nur der hintere Teil der Sohle ab x_0 steht im Wasser, der Druck ist dort ein Dreieck.',
        'At the toe tip the water level lies below the base (u_Sp negative): only the rear part of the base from x_0 is in the water; the pressure there is a triangle.',
      ));
      body += sk('U', eq(plain(resultTex('x_0', `b \\cdot \\dfrac{-u_{\\text{Sp}}}{u_{\\text{F}} - u_{\\text{Sp}}} = ${bText} \\cdot \\dfrac{${fixed(-u.uToe, d)}}{${uF} - (${uS})}`, s.from, m3, 'm',
        Number(bText) * (-Number(uS) / (Number(uF) - Number(uS)))))));
      const wet = inclined ? `\\dfrac{b - x_0}{\\cos \\alpha_s}` : 'b - x_0';
      const lw = (g.b - s.from) / (inclined ? Math.cos(rad) : 1);
      const lwText = fixed(lw, m3);
      body += sk('U', eq(plain(resultTex('l_w', `${wet} = ${inclined ? `\\dfrac{${bText} - ${x0}}{\\cos ${aS}^{\\circ}}` : `${bText} - ${x0}`}`, lw, m3, 'm',
        (Number(bText) - Number(x0)) / (inclined ? Math.cos(rad) : 1)))));
      body += sk('U', eq(plain(resultTex('U_S', `\\dfrac{u_{\\text{F}}}{2} \\cdot l_w = \\dfrac{${uF}}{2} \\cdot ${lwText}`, s.U, d, 'kN/m', (Number(uF) / 2) * Number(lwText)))));
      const sMid = inclined ? `\\dfrac{x_0 + \\frac{2}{3}(b - x_0)}{\\cos \\alpha_s}` : 'x_0 + \\dfrac{2}{3} \\cdot (b - x_0)';
      body += sk('U', eq(plain(resultTex(`${X}_S`, sMid, s.s, m3, 'm', s.s))));
    }
    parts.push({ U: s.U, s: s.s, sym: 'U_S', sSym: `${X}_S` });
  }
  if (u.key) {
    const k = u.key;
    const kb = fixed(k.x2 - k.x1, inputDigits([k.x2 - k.x1], m));
    const kt = fixed(k.t, inputDigits([k.t], m));
    body += note(tx(
      'Schubnocke: Unter ihr liegt die Unterkante um t_N tiefer, dort drückt das Wasser um γ_w·t_N stärker (Auftrieb der Nocke). Die Drücke auf ihre beiden Seitenflächen heben sich fast auf; der Rest ist nicht angesetzt.',
      'Shear key: below it the underside lies deeper by t_N, so the water presses more by γ_w·t_N there (buoyancy of the key). The pressures on its two side faces almost cancel out; the remainder is not used.',
    ));
    if (k.full) {
      const lhs = inclined ? `\\gamma_w \\cdot t_N \\cdot \\dfrac{b_N}{\\cos \\alpha_s} = 10 \\cdot ${kt} \\cdot \\dfrac{${kb}}{\\cos ${aS}^{\\circ}}` : `\\gamma_w \\cdot t_N \\cdot b_N = 10 \\cdot ${kt} \\cdot ${kb}`;
      body += sk('U', eq(plain(resultTex('U_N', lhs, k.U, d, 'kN/m', (10 * Number(kt) * Number(kb)) / (inclined ? Math.cos(rad) : 1)))));
    } else {
      body += sk('U', eq(plain(resultTex('U_N', L('\\text{Zuschlag unter der Nocke, nur im Wasser}', '\\text{extra below the key, only in the water}'), k.U, d, 'kN/m', k.U))));
    }
    body += sk('U', eq(plain(resultTex(`${X}_N`, inclined ? `\\dfrac{a_N + b_N/2}{\\cos \\alpha_s}` : 'a_N + \\dfrac{b_N}{2}', k.s, m3, 'm', k.s))));
    parts.push({ U: k.U, s: k.s, sym: 'U_N', sSym: `${X}_N` });
  }
  if (parts.length > 1) {
    const sum = sumTex(parts.map((p) => p.U), d);
    body += sk('U', res(resultTex('U', `${parts.map((p) => p.sym).join(' + ')} = ${sum.tex}`, u.U, d, 'kN/m', sum.calc)));
    const Ut = fixed(u.U, d);
    const num = parts.map((p) => `${fixed(p.U, d)} \\cdot ${fixed(p.s, m3)}`).join(' + ');
    const calc = parts.reduce((acc, p) => acc + Number(fixed(p.U, d)) * Number(fixed(p.s, m3)), 0) / Number(Ut);
    body += sk('U', res(resultTex(`${X}_U`, `\\dfrac{${parts.map((p) => `${p.sym} \\cdot ${p.sSym}`).join(' + ')}}{U} = \\dfrac{${num}}{${Ut}}`, u.s, m3, 'm', calc)));
  } else if (parts.length === 1) {
    body += sk('U', res(`U = ${parts[0].sym} = ${underlined(`${fixed(u.U, d)}${unit('kN/m')}`)}`));
    body += sk('U', res(`${X}_U = ${parts[0].sSym} = ${underlined(`${fixed(u.s, m3)}${unit('m')}`)}`));
  }
  if (inclined) {
    const Ut = fixed(u.U, d);
    body += sk('U', eq(`U_v = U \\cdot \\cos \\alpha_s = ${Ut} \\cdot \\cos ${aS}^{\\circ} ${relation(Number(Ut) * Math.cos(rad), fixed(u.Uv, d))} ${fixed(u.Uv, d)}${unit('kN/m')},\\quad U_h = U \\cdot \\sin \\alpha_s ${relation(Number(Ut) * Math.sin(rad), fixed(u.Uh, d))} ${fixed(u.Uh, d)}${unit('kN/m')}`));
    body += note(tx(
      'U steht senkrecht auf der geneigten Sohle: lotrecht nach oben und waagrecht zur Erdseite. Darum zählt der Wasserdruck hinter der Mauer unter der Spornspitze voll (Schritt Wasserdruck); U nimmt den waagrechten Anteil wieder weg.',
      'U is normal to the inclined base: vertically upwards and horizontally towards the earth side. That is why the water pressure behind the wall counts fully below the toe tip (water pressure step); U takes the horizontal share away again.',
    ));
  }
  // Hebel zur Kippachse entlang der Sohle
  if (finite(u.lever)) {
    const sU = fixed(u.s, m3);
    const sK = fixed(u.axisS, m3);
    const lhs = inclined ? "x'_K = \\dfrac{x_K}{\\cos \\alpha_s}, \\quad a_U = x'_U - x'_K" : 'a_U = x_U - x_K';
    body += sk('U', eq(`${lhs} = ${sU} - ${sK} ${relation(Number(sU) - Number(sK), fixed(u.lever, m3))} ${fixed(u.lever, m3)}${unit('m')}`));
    body += note(u.lever > EPS
      ? tx('U liegt hinter der Kippachse: Es hebt die Mauer an und kippt sie (Moment beim Kippen mit dem Faktor des Wassers).', 'U lies behind the overturning axis: it lifts the wall and overturns it (moment with the factor of the water for overturning).')
      : tx('U liegt vor der Kippachse: Es würde die Mauer zurückdrehen; diese günstige Wirkung wird nicht angesetzt.', 'U lies in front of the overturning axis: it would turn the wall back; this favourable effect is not counted.'));
  }
  // geneigte Sohle: N′_S = V_S·cos α_s + H_k·sin α_s − U, nicht V_S − U (Schritt „Sohldruck“)
  body += note(tx(
    `U zählt beim Kippen (Moment, × γ_W), beim Gleiten (mindert die Normalkraft, × 1.20) und beim Sohldruck (${inclined ? 'mindert N′_S' : 'V_S − U'}, wirksamer Sohldruck).`,
    `U counts for overturning (moment, × γ_W), for sliding (reduces the normal force, × 1.20) and for the base pressure (${inclined ? 'reduces N′_S' : 'V_S − U'}, effective base pressure).`,
  ));
  if (ctx.explain) {
    const onBack = Boolean(wall.geometry.alpha && !(wall.pressurePlane && wall.pressurePlane.heel));
    body += why(tx('Warum U statt γ′?', 'Why U instead of γ′?'), [
      tx(`Mauer und Boden über dem Fundament bilden einen Körper. Das Wasser drückt von allen Seiten auf ihn: ${onBack ? 'rechtwinklig auf die geneigte Rückseite der Wand' : 'waagrecht auf die Ebene des Erddrucks'} und von unten auf die Sohle. Mit U zählen Beton und Boden mit ihrem vollen Gewicht; der Auftrieb steckt ganz in U. Würde der Boden zusätzlich mit γ′ gerechnet, wäre sein Auftrieb zweimal abgezogen.`,
        `Wall and soil above the footing form one body. The water presses on it from all sides: ${onBack ? 'perpendicular to the inclined back of the wall' : 'horizontally on the plane of the earth pressure'} and from below on the base. With U, concrete and soil count with their full weight; the buoyancy is entirely in U. If the soil were also taken with γ′, its buoyancy would be deducted twice.`),
    ]);
  }
  addStep(ctx, L('Wasserdruck auf die Sohle', 'Water pressure on the base'), body);
  sketchLast(ctx, 'uplift', { wall, model: ctx.model, decimals: d });
}

// ---------- Erddruck-Anteile ----------

// Zeichen der Druckanteile: E_aq1 (Anteil der Auflast), E_ah1,□ (Rechteck aus dem Boden), E_ah1,△ (Dreieck), E_c1
// (aktive Kohäsion), E_w1 (Wasser), E_ph1,△ (passiv); Teilschichten wie in den Erddruck-Schritten (E_ah1.2).
// Rechteck und Dreieck derselben Schicht heissen verschieden; □/△ sind dieselben Zeichen wie in der Skizze.
// id: Bezug zur Skizze (pressureId aus solution-sketch-wall.js), eindeutig je Anteil.
function pressureSymbols(pressures) {
  const seen = new Map();
  return pressures.map((p) => {
    const idx = pieceNr(p);
    let base = 'ah';
    if (p.side === 'water') base = 'w';
    else if (p.side === 'passive') base = 'ph';
    else if (p.type === 'cohesion') base = 'c';
    else if (p.type === 'surcharge') base = 'aq';
    const cohP = p.side === 'passive' && p.type === 'cohesion';
    const form = base === 'ah' || base === 'ph' ? (p.type === 'rect' ? 'rect' : p.type === 'tri' ? 'tri' : '') : '';
    const mark = form === 'rect' ? ['\\square', '□'] : form === 'tri' ? ['\\triangle', '△'] : cohP ? ['c', 'c'] : null;
    let id = pressureId(p);
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    if (n > 1) id = `${id}_${n}`;
    return {
      id, base, idx, form,
      tex: mark ? `E_{\\text{${base}${idx}},${mark[0]}}` : `E_{\\text{${base}${idx}}}`,
      html: mark ? `E<sub>${base}${idx},${mark[1]}</sub>` : `E<sub>${base}${idx}</sub>`,
    };
  });
}

function minPressureLayers(wall) {
  const set = new Set();
  for (const p of wall.pressures) if (p.source === 'min') set.add(pieceNr(p));
  return [...set];
}

// Brücke vom Erddruck-Schritt zu den Anteilen: je Anteil eine Formelzeile mit den Zahlen des Erddruck-Schritts.
// Jede Zeile wird gegen die Kraft des Anteils geprüft; passt die einfache Formel nicht (andere Verteilung), steht nur
// der Wert da. ep liefert den Beiwert K der Teilschicht (für E_aq = K·q·h) und die Summe E_ah zur Kontrolle.
// id: Zeilen des Falls ohne q (Sohldruck) – alle gehören dort zum selben Teil der Skizze, h_p steht schon da
function bridgeLines(ctx, wall, ep, syms, sym, id = null) {
  const d = ctx.d;
  const m = ctx.mid;
  const q = wall.surcharge && finite(wall.surcharge.q) ? wall.surcharge.q : ctx.model && finite(ctx.model.q) ? ctx.model.q : null;
  const epPart = (p) => {
    const list = ep && ep.active && Array.isArray(ep.active.parts) ? ep.active.parts : [];
    return list.find((x) => x.nr === p.nr && (x.piece || 0) === (p.piece || 0)) || null;
  };
  const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  let html = '';
  let shortened = false;
  wall.pressures.forEach((p, i) => {
    const F = Math.abs(p.F);
    if (!(F > EPS)) return;
    const s = syms[i];
    const hp = finite(p.hPressure) ? p.hPressure : p.h;
    const h = fixed(hp, inputDigits([hp], m));
    const hSym = finite(p.h) && Math.abs(hp - p.h) > 1e-9 ? 'h_p' : 'h';
    if (hSym === 'h_p') shortened = true;
    const tag = `${s.base === 'ph' ? 'ph' : 'ah'}${s.idx}${p.source === 'min' ? ',min' : ''}`; // wie in den Erddruck-Schritten: e_ah1.1,min,oben
    // mit Zugzone beginnt der Anteil in der Tiefe t_0: Der Druck dort ist nicht e_oben der Schicht (Abnahme 24.12.2026)
    const eTop = hSym === 'h_p' ? `e_{\\text{${tag}},t_0}` : `e_{\\text{${tag},${sym.top}}}`;
    const eBot = `e_{\\text{${tag},${sym.bottom}}}`;
    // mit den Stellen des Erddruck-Schritts (29.108, nicht 29.11)
    const [e1, e2] = sameSteps(d, midText(p.eStart, d), midText(p.eEnd, d));
    const sibling = wall.pressures.find((x) => x !== p && x.side === p.side && x.nr === p.nr && (x.piece || 0) === (p.piece || 0) && x.type === 'surcharge');
    const eQ = sibling && finite(sibling.eQ) ? sibling.eQ : 0;
    const gross = p.source === 'gross' && hSym === 'h';
    let mid = '';
    let calc = null;
    if (p.side === 'water') {
      if (finite(p.eStart) && finite(p.eEnd) && close(((p.eStart + p.eEnd) / 2) * hp, F)) {
        mid = `\\dfrac{w_{\\text{${sym.top}}} + w_{\\text{${sym.bottom}}}}{2} \\cdot h = \\dfrac{${e1} + ${e2}}{2} \\cdot ${h}`;
        calc = ((Number(e1) + Number(e2)) / 2) * Number(h);
      }
    } else if (p.type === 'surcharge') {
      const part = epPart(p);
      const K = part && finite(part.K) ? part.K : null;
      if (K !== null && q !== null && finite(p.eQ) && close(K * q, p.eQ) && close(p.eQ * hp, F)) {
        mid = `K_{\\text{ah${p.nr}}} \\cdot q \\cdot ${hSym} = ${plainNum(K)} \\cdot ${plainNum(q)} \\cdot ${h}`;
        calc = K * q * Number(h);
      } else if (finite(p.eQ) && close(p.eQ * hp, F)) {
        const eq0 = midText(p.eQ, d);
        const part = epPart(p);
        if (p.source === 'min' && part && finite(part.Kmin) && q !== null && close(part.Kmin * q, p.eQ)) {
          mid = `K_{\\text{ah${p.nr},min}} \\cdot q \\cdot ${hSym} = ${plainNum(part.Kmin)} \\cdot ${plainNum(q)} \\cdot ${h}`;
          calc = part.Kmin * q * Number(h);
        } else {
          mid = `e_q \\cdot ${hSym} = ${eq0} \\cdot ${h}`;
          calc = Number(eq0) * Number(h);
        }
      }
    } else if (p.type === 'rect' && finite(p.eStart)) {
      if (close((p.eStart - eQ) * hp, F)) {
        const whole = fixed(p.eStart * hp, d);
        if (gross && p.side === 'active' && eQ > 0) {
          // wie im Erddruck-Schritt: E_Rechteck = e_oben · h, davon der Anteil der Auflast ab
          const aq = fixed(eQ * hp, d);
          const aqSym = syms[wall.pressures.indexOf(sibling)].tex;
          mid = `E_{\\text{ah${s.idx},${sym.rect}}} - ${aqSym} = ${whole} - ${aq}`;
          calc = Number(whole) - Number(aq);
        } else if (eQ > 0) {
          const eq0 = midText(eQ, d);
          const part = epPart(p);
          const Kq = p.source !== 'min' && part && finite(part.K) && q !== null && close(part.K * q, eQ);
          const Kmin = p.source === 'min' && part && finite(part.Kmin) && q !== null && close(part.Kmin * q, eQ);
          mid = `(${eTop} - ${Kq ? `K_{\\text{ah${p.nr}}} \\cdot q` : Kmin ? `K_{\\text{ah${p.nr},min}} \\cdot q` : 'e_q'}) \\cdot ${hSym} = (${e1} - ${eq0}) \\cdot ${h}`;
          calc = (Number(e1) - Number(eq0)) * Number(h);
        } else {
          mid = `${eTop} \\cdot ${hSym} = ${e1} \\cdot ${h}`;
          calc = Number(e1) * Number(h);
        }
      }
    } else if (p.type === 'tri' && finite(p.eStart) && finite(p.eEnd)) {
      if (close(((p.eEnd - p.eStart) / 2) * hp, F)) {
        mid = `\\dfrac{${eBot} - ${eTop}}{2} \\cdot ${hSym} = \\dfrac{${e2} - ${e1}}{2} \\cdot ${h}`;
        calc = ((Number(e2) - Number(e1)) / 2) * Number(h);
      }
    } else if (p.type === 'cohesion' && p.side === 'active' && finite(p.sigmaC)) {
      if (close(p.sigmaC * hp, F)) {
        const sc = midText(p.sigmaC, d);
        mid = `2 \\cdot c \\cdot \\sqrt{K_{\\text{ah${p.nr}}}} \\cdot ${hSym} = ${sc} \\cdot ${h}`;
        calc = Number(sc) * Number(h);
      }
    } else if (p.type === 'cohesion' && finite(p.sigmaC)) {
      // Kohäsion im Erdwiderstand vor der Mauer: gleichmässig über die Schicht (Entscheid des Nutzers 25.12.2026, Lesertest)
      const list = ep && ep.passive && Array.isArray(ep.passive.parts) ? ep.passive.parts : [];
      const part = list.find((x) => x.nr === p.nr && (x.piece || 0) === (p.piece || 0));
      if (part && finite(part.K) && part.c > 0 && close(2 * part.c * Math.sqrt(part.K) * hp, F)) {
        mid = `2 \\cdot c \\cdot \\sqrt{K_{\\text{ph${p.nr}}}} \\cdot ${hSym} = 2 \\cdot ${plainNum(part.c)} \\cdot \\sqrt{${plainNum(part.K)}} \\cdot ${h}`;
        calc = 2 * part.c * Math.sqrt(part.K) * Number(h);
      } else if (close(p.sigmaC * hp, F)) {
        const sc = midText(p.sigmaC, d);
        mid = `e_{\\text{ph${s.idx},c}} \\cdot ${hSym} = ${sc} \\cdot ${h}`;
        calc = Number(sc) * Number(h);
      }
    }
    const value = fixed(F, d);
    html += sk(id || s.id, eq(mid ? `${s.tex} = ${mid} ${relation(calc, value)} ${value}${unit('kN/m')}` : `${s.tex} = ${value}${unit('kN/m')}`));
  });
  if (shortened && !id) {
    html += given(tx(
      'h_p: Höhe der Druckfläche. Mit Kohäsion beginnt sie erst unter der Zugzone, in der Tiefe t_0 aus dem Erddruck-Schritt. Die Ordinate mit dem Index t_0 ist der Druck dort ohne Abzug der Kohäsion: gleich gross wie e_c.',
      'h_p: height of the pressure area. With cohesion it only starts below the tension zone, at depth t_0 from the earth pressure step. The ordinate with the index t_0 is the pressure there before deducting cohesion: equal to e_c.',
    ));
  }
  // Kontrolle: Summe der aktiven Anteile (ohne Wasser, Kohäsion abgezogen) = E_ah aus „Erddruck gesamt“
  const act = wall.pressures.map((p, i) => ({ p, s: syms[i] })).filter((x) => x.p.side === 'active' && Math.abs(x.p.F) > EPS);
  const total = ep && ep.active && finite(ep.active.E) ? ep.active.E : null;
  if (act.length > 1 && total !== null) {
    const signed = act.map((x) => (x.p.type === 'cohesion' ? -Math.abs(x.p.F) : Math.abs(x.p.F)));
    const exact = signed.reduce((a, b) => a + b, 0);
    if (close(exact, total)) {
      const s = sumTex(signed, d);
      const value = fixed(total, d);
      html += eq(`\\Sigma E_{\\text{h}} = ${s.tex} ${relation(s.calc, value)} ${value}${unit('kN/m')} = E_{\\text{ah}}\\ {\\color{#15803d}\\checkmark}`);
      html += note(tx(
        'Kontrolle: Die Anteile zusammen geben wieder E_ah aus dem Schritt „Erddruck gesamt“ – es ist derselbe Erddruck, nur feiner zerlegt.',
        'Check: together the components give E_ah from the step “Total active earth pressure” again – it is the same earth pressure, only split more finely.',
      ));
    }
  }
  return html;
}

// Zählt der Erdwiderstand beim Kippen (ohne Nocke nur, wenn er im Ganzen hält), und ist er auf den Schub von hinten begrenzt?
const passiveCounts = (t) => t.passiveRaw > 0 || (Boolean(t.passiveSigned) && Math.abs(t.passiveRaw) > EPS);
const passiveCut = (t) => Boolean(t.passive && t.passive.limited) && passiveCounts(t);

// Wirkung einer Zeile der Momententabelle: Drehsinn (↻ M ≥ 0 hält, ↺ M < 0 kippt – der wirkliche Drehsinn um die
// Kippachse, auch wenn sie hinten liegt), Wort und Faktor beim Kippen
function effectCell(r, wall, sym) {
  const t = wall.tipping || {};
  const turn = r.M >= 0 ? '↻' : '↺';
  const f = (value) => (finite(value) ? ` · ${factorText(value)}` : '');
  const fPassive = passiveCut(t) ? ' · f_ph' : f(t.passive && t.passive.design ? 1 : WALL_GAMMA_E_INF); // höchstens der Schub von hinten; kippt er, ohne 0.7 (Schritt „Kippen“)
  // geneigte Sohle, Schubnocke: Druckanteil unter der Kippachse – er bleibt in seiner Summe, mit umgekehrtem Vorzeichen
  if (r.kind === 'pressure' && wall.moments && wall.moments.signed && ((r.use === 'drive' && r.M > 0) || ((r.use === 'passive' || r.use === 'cohesion') && r.M < 0))) {
    const g = r.use === 'cohesion' ? null : r.group === 'surcharge' ? t.gammaQ : r.group === 'water' ? t.gammaW : t.gammaE;
    const sum = r.use === 'passive' ? 'ΣM_p' : r.use === 'cohesion' ? 'ΣM_c' : 'ΣM_dst';
    return { text: `${turn} ${L('unter der Kippachse: mindert', 'below the axis: reduces')} ${sum}${r.use === 'passive' ? fPassive : f(g)}`, tone: r.M >= 0 ? 'gb-m-hold' : 'gb-m-tip' };
  }
  if (r.use === 'stab') return { text: `${turn} ${L('haltend', 'stabilising')}${f(t.gammaStab)}`, tone: 'gb-m-hold' };
  if (r.use === 'passive') return { text: `${turn} ${L('haltend', 'stabilising')}${fPassive}`, tone: 'gb-m-hold' };
  if (r.use === 'cohesion') return { text: `${turn} ${L('Kohäsion: mindert das Kippmoment', 'cohesion: reduces the overturning moment')}`, tone: 'gb-m-hold' };
  if (r.use === 'drive') {
    const g = r.group === 'surcharge' ? t.gammaQ : r.group === 'water' ? t.gammaW : t.gammaE;
    const from = r.group === 'surcharge' ? ` (${L('Auflast', 'surcharge')})` : r.group === 'water' ? ` (${L('Wasser', 'water')})` : '';
    return { text: `${turn} ${L('kippend', 'overturning')}${f(g)}${from}`, tone: 'gb-m-tip' };
  }
  if (r.kind === 'surcharge') return { text: L('nicht angesetzt (veränderlich)', 'not counted (variable)'), tone: '' };
  if (r.kind === 'uplift' && r.M > 0) return { text: `${turn} ${L('vor der Kippachse: günstig, nicht angesetzt', 'in front of the axis: favourable, not counted')}`, tone: '' };
  return { text: L('ohne Hebel', 'no lever arm'), tone: '' };
}

// Ein Schritt, eine Tabelle: Erddruck-Anteile (Brücke vom Erddruck-Schritt), Hebel und Momente um die Kippachse
function momentStep(ctx, wall, sym, ep) {
  const d = ctx.d;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const syms = pressureSymbols(wall.pressures);
  const D = fixed(wall.geometry.D, inputDigits([wall.geometry.D], m));
  // geneigte Sohle, Schubnocke: Hebel ab der Höhe der Kippachse, Anteile darunter mit negativem Hebel
  const signed = Boolean(wall.moments && wall.moments.signed);
  const yK = finite(wall.axis.y) ? wall.axis.y : 0;
  const lowAxis = yK < -EPS;
  const contrary = (r) => r.kind === 'pressure' && signed && ((r.use === 'drive' && r.M > 0) || ((r.use === 'passive' || r.use === 'cohesion') && r.M < 0));
  const title = L('Erddruck-Anteile und Momente um die Kippachse', 'Earth pressure components and moments about the overturning axis');
  let body = note(tx(
    'Jede Kraft mal ihren Hebel zur Kippachse gibt ein Moment. ↻ dreht die Mauer zurück auf den Boden (haltend), ↺ kippt sie.',
    'Each force times its lever arm to the overturning axis gives a moment. ↻ turns the wall back onto the ground (stabilising), ↺ overturns it.',
  ));
  const pressures = wall.pressures.filter((p) => Math.abs(p.F) > EPS);
  if (pressures.length) {
    body += sub(tx('Erddruck in Teile mit einfachem Angriffspunkt zerlegen', 'Split the earth pressure into parts with a simple point of action'));
    const hasQ = pressures.some((p) => p.type === 'surcharge');
    const hasEv = (side) => Boolean(ep && ep.polygon && ep.polygon[side] && Math.abs(ep.polygon[side].Ev) > 1e-6);
    const lifts = Boolean(wall.vertical && wall.vertical.lift);
    const vertical = [...(hasEv('active') && !lifts ? ['E_av'] : []), ...(hasEv('passive') && pressures.some((p) => p.side === 'passive') ? ['E_pv'] : [])].join(', ');
    body += note(tx(
      `Aus den Erddruck-Schritten: je Schicht ein Rechteck (□, Druck oben mal Höhe) und ein Dreieck (△, Zuwachs).${hasQ ? ' Vom Rechteck wird der Anteil der Auflast K·q·h abgetrennt (E_aq): Er bekommt im Nachweis den Faktor der Auflast.' : ''} ${lifts ? 'Hier zählen' : 'Für die Nachweise zählen'} nur die waagrechten Anteile${vertical ? `; ${vertical.includes(',') ? `die lotrechten (${vertical}) sind` : `der lotrechte (${vertical}) ist`} nicht angesetzt` : ''}.${lifts ? ` Der lotrechte Anteil ${L(...eavName(wall.vertical))} hebt die Mauer an; er folgt im Schritt „Anhebender Erddruck“.` : ''}`,
      `From the earth pressure steps: per layer a rectangle (□, pressure at the top times height) and a triangle (△, increase).${hasQ ? ' The share of the surcharge K·q·h is split off the rectangle (E_aq): it gets the factor of the surcharge in the checks.' : ''} Only the horizontal components count ${lifts ? 'here' : 'for the checks'}${vertical ? `; the vertical ${vertical.includes(',') ? `ones (${vertical}) are` : `one (${vertical}) is`} not used` : ''}.${lifts ? ` The vertical component ${L(...eavName(wall.vertical))} lifts the wall; it follows in the step “Uplifting earth pressure”.` : ''}`,
    ));
    body += bridgeLines(ctx, wall, ep, syms, sym);
    const minLayers = minPressureLayers(wall);
    if (minLayers.length) {
      const list = minLayers.join(', ');
      body += given(tx(
        `In Schicht ${list} ist der Mindesterddruck massgebend: Rechteck und Dreieck kommen aus seinen Ordinaten (e_min), ohne Abzug der Kohäsion. Kippen und Gleiten rechnen damit.`,
        `In layer ${list} the minimum earth pressure governs: rectangle and triangle come from its ordinates (e_min), without deducting cohesion. Overturning and sliding use it.`,
      ));
    }
    if (pressures.some((p) => p.type === 'cohesion' && p.side === 'active')) {
      body += note(tx(
        'Die Kohäsion vermindert den aktiven Erddruck. Sie steht als eigener Anteil E_c da; er wird beim Kippen und Gleiten vom treibenden Erddruck abgezogen.',
        'Cohesion reduces the active earth pressure. It is listed as its own component E_c, which is deducted from the driving earth pressure for overturning and sliding.',
      ));
    }
    if (signed) {
      const yKt = fixed(yK, m3).replace('-', '−');
      body += sk('axis', given(tx(
        `Angriffspunkte: Rechteck in halber Höhe (z = z_oben + h/2), Dreieck im unteren Drittelspunkt (z = z_oben + 2h/3). z ist die Tiefe unter OK Gelände an der Wand. Der Hebel ist die Höhe über der Kippachse: ${lowAxis ? 'y − y_K mit ' : ''}y = D − z${lowAxis ? ',' : ' mit'} D = ${D} m${lowAxis ? ` und y_K = ${yKt} m` : ''}.`,
        `Points of action: rectangle at half height (z = z_top + h/2), triangle at the lower third point (z = z_top + 2h/3). z is the depth below ground level at the wall. The lever arm is the height above the overturning axis: ${lowAxis ? 'y − y_K with ' : ''}y = D − z${lowAxis ? ',' : ' with'} D = ${D} m${lowAxis ? ` and y_K = ${yKt} m` : ''}.`,
      )));
      body += note(tx(
        `${wall.geometry.drop > EPS ? 'Der Erddruck reicht hier tiefer als die Kippachse (geneigte Sohle)' : 'Der Erdwiderstand reicht hier tiefer als die Kippachse (Schubnocke)'}. Ein Anteil unter der Achse hat einen negativen Hebel: Er dreht andersherum als die Anteile darüber.`,
        `${wall.geometry.drop > EPS ? 'Here the earth pressure reaches deeper than the overturning axis (inclined base)' : 'Here the passive resistance reaches deeper than the overturning axis (shear key)'}. A component below the axis has a negative lever arm: it turns the other way than the components above it.`,
      ));
    } else {
      body += given(tx(
        `Angriffspunkte: Rechteck in halber Höhe (z = z_oben + h/2), Dreieck im unteren Drittelspunkt (z = z_oben + 2h/3). z ist die Tiefe unter OK Gelände an der Wand; der Hebel zur Sohle – und damit zu jeder Kippachse in der Sohle – ist y = D − z mit D = ${D} m.`,
        `Points of action: rectangle at half height (z = z_top + h/2), triangle at the lower third point (z = z_top + 2h/3). z is the depth below ground level at the wall; the lever arm to the base – and so to every overturning axis in the base – is y = D − z with D = ${D} m.`,
      ));
    }
  } else {
    body += given(tx('Auf die Mauer wirkt kein Erddruck.', 'No earth pressure acts on the wall.'));
  }

  body += sub(tx('Momente um die Kippachse', 'Moments about the overturning axis'));
  const idOf = (r) => (r.kind === 'concrete' ? 'G_Mauer' : r.kind === 'soil' ? 'G_Erde' : r.kind === 'surcharge' ? 'G_q' : r.kind === 'uplift' ? 'U'
    : syms[r.pressure] ? syms[r.pressure].id : '');
  const rows = wall.moments.rows.map((r) => {
    let name;
    let pos;
    if (r.kind === 'uplift') {
      // Sohlwasserdruck: Lage x_U entlang der Sohle (ab der Spornspitze)
      name = 'U';
      pos = wall.uplift && finite(wall.uplift.s) ? `${wall.geometry.soleAngle > 0 && wall.geometry.drop > EPS ? 'x′' : 'x'} = ${htmlNum(wall.uplift.s, m3)}` : '';
    } else if (r.kind === 'concrete') {
      name = sym.hGc;
      pos = `x = ${htmlNum(wall.bodies.total.xs, m3)}`;
    } else if (r.kind === 'soil') {
      name = sym.hGs;
      pos = wall.earthLoads && wall.earthLoads.total ? `x = ${htmlNum(wall.earthLoads.total.xs, m3)}` : '';
    } else if (r.kind === 'surcharge') {
      name = 'G<sub>q</sub>';
      pos = wall.surcharge ? `x = ${htmlNum(wall.surcharge.x, m3)}` : '';
    } else {
      const p = wall.pressures[r.pressure];
      name = syms[r.pressure].html;
      pos = p && finite(p.z) ? `z = ${htmlNum(p.z, m3)}` : '';
    }
    const effect = effectCell(r, wall, sym);
    return row([td(name), td(htmlNum(Math.abs(r.F), d), 'num'), td(pos, 'num'), td(htmlNum(contrary(r) ? r.lever : Math.abs(r.lever), m3), 'num'), td(htmlNum(Math.abs(r.M), d), 'num'),
      td(escapeHtml(effect.text).replace(/ΣM_(dst|p|c)\b/g, 'ΣM<sub>$1</sub>').replace(/\bf_ph\b/, 'f<sub>ph</sub>'))], effect.tone, idOf(r));
  });
  body += tableHtml([th(escapeHtml(L('Teil', 'Part'))), th('F [kN/m]', true), th(escapeHtml(L('Lage x bzw. z [m]', 'Position x or z [m]')), true),
    th(`${escapeHtml(L('Hebel a bzw. y', 'Lever arm a or y'))}${lowAxis ? ' − y<sub>K</sub>' : ''} [m]`, true), th('M = F · ' + escapeHtml(L('Hebel', 'lever')) + ' [kNm/m]', true), th(escapeHtml(L('Wirkung · Faktor', 'Effect · factor')))], rows);
  if (passiveCut(wall.tipping || {})) body += given(tx('f_ph: Anteil des Erdwiderstands, der beim Kippen zählt; berechnet im Schritt „Kippen“.', 'f_ph: share of the passive resistance that counts for overturning; calculated in the step “Overturning”.'));
  body += note(signed
    ? tx(
      `Hebel der Gewichte: a = x − x_K (waagrecht); Hebel der Erddruck-Anteile: ${lowAxis ? 'y − y_K' : 'y'} (senkrecht über der Kippachse, darunter negativ). M steht als Betrag da; den Drehsinn zeigt der Pfeil. Der Faktor gilt beim Kippen.`,
      `Lever arms of the weights: a = x − x_K (horizontal); lever arms of the earth pressure components: ${lowAxis ? 'y − y_K' : 'y'} (vertical above the overturning axis, negative below it). M is shown as an absolute value; the arrow shows the direction. The factor applies to overturning.`,
    )
    : tx(
      'Hebel der Gewichte: a = x − x_K (waagrecht); Hebel der Erddruck-Anteile: y = D − z (senkrecht über der Sohle). Der Faktor gilt beim Kippen.',
      'Lever arms of the weights: a = x − x_K (horizontal); lever arms of the earth pressure components: y = D − z (vertical above the base). The factor applies to overturning.',
    ));
  // in jeder Stufe: 171.50 · 1.601 gibt 274.57, in der Tabelle steht 274.60
  body += given(tx('M ist mit den ungerundeten Kräften und Hebeln gerechnet.', 'M is calculated with the unrounded forces and lever arms.'));
  const upRow = wall.moments.rows.find((r) => r.kind === 'uplift');
  if (upRow) {
    const aU = wall.geometry.soleAngle > 0 && wall.geometry.drop > EPS ? 'a_U = x′_U − x′_K' : 'a_U = x_U − x_K';
    body += note(upRow.use === 'drive'
      ? tx(`U: Wasserdruck auf die Sohle (eigener Schritt). Er wirkt senkrecht zur Sohle; sein Hebel ${aU} läuft entlang der Sohle. Hinter der Kippachse hebt er die Mauer an und kippt sie – er zählt zum Wasser (ΣM_w).`,
        `U: water pressure on the base (separate step). It acts normal to the base; its lever arm ${aU} runs along the base. Behind the overturning axis it lifts the wall and overturns it – it counts with the water (ΣM_w).`)
      : tx('U: Wasserdruck auf die Sohle (eigener Schritt). Er liegt vor der Kippachse und würde die Mauer zurückdrehen; diese günstige Wirkung wird nicht angesetzt.',
        'U: water pressure on the base (separate step). It lies in front of the overturning axis and would turn the wall back; this favourable effect is not counted.'));
  }
  const pickRows = (test) => wall.moments.rows.filter(test);
  const sums = wall.moments.sums;
  const line = (lhs, list, value, final, clamp = true) => {
    const ids = list.map(idOf).filter(Boolean).join(' ');
    // Anteile unter der Kippachse zählen in ihrer Summe mit Minus; wird die Summe negativ, gilt 0 (clamp). Ausnahme:
    // der Erdwiderstand mit Schubnocke (Entscheid Prüfrunde 26-12) – seine Summe bleibt auch negativ stehen.
    const values = list.map((r) => (contrary(r) ? -Math.abs(r.M) : Math.abs(r.M)));
    let texLine;
    if (!values.length) texLine = `${lhs} = ${underlined(`${fixed(0, d)}${unit('kNm/m')}`)}`;
    else if (clamp && values.some((v) => v < 0) && sumLine(values, d).calc < 0) {
      const s = sumLine(values, d);
      texLine = `${lhs} = \\max(0,\\ ${s.tex}) = ${underlined(`${fixed(value, d)}${unit('kNm/m')}`)}`;
    } else if (values.length === 1) texLine = `${lhs} = ${underlined(`${fixed(value, d)}${unit('kNm/m')}`)}`;
    else {
      const s = sumLine(values, d);
      texLine = resultTex(lhs, s.tex, value, d, 'kNm/m', s.calc);
    }
    return sk(ids, final ? res(texLine) : eq(plain(texLine)));
  };
  body += line('\\Sigma M_{\\text{stb}}', pickRows((r) => r.use === 'stab'), sums.stabRaw, true);
  const passiveRows = pickRows((r) => r.use === 'passive');
  const passiveShown = sums.passiveRaw > 0 || (signed && passiveRows.length > 0);
  // Schubnocke (Entscheid Prüfrunde 26-12): derselbe Erdwiderstand wie beim Gleiten, vorzeichenrichtig – über der
  // Kippachse hält er, darunter kippt er; ΣM_p bleibt auch negativ stehen
  const passiveSigned = Boolean(wall.moments.passiveSigned);
  if (passiveShown) body += line('\\Sigma M_{\\text{p}}', passiveRows, sums.passiveRaw, false, !passiveSigned);
  if (passiveShown && passiveSigned) {
    const up = finite(sums.passiveAboveRaw) ? sums.passiveAboveRaw : 0;
    const down = finite(sums.passiveBelowRaw) ? sums.passiveBelowRaw : 0;
    const result = sums.passiveRaw < 0
      ? tx('ΣM_p ist negativ: Der Erdwiderstand kippt die Mauer im Ganzen nach vorn und mindert beim Kippen die haltenden Momente.',
        'ΣM_p is negative: as a whole the passive resistance overturns the wall forwards and reduces the stabilising moments for overturning.')
      : tx('ΣM_p ist positiv: Im Ganzen hält der Erdwiderstand.', 'ΣM_p is positive: as a whole the passive resistance holds.');
    if (up > EPS && down < -EPS) {
      body += note(`${tx(
        `Schubnocke: Der Erdwiderstand reicht bis zur Nockenunterkante, also unter die Kippachse. Der Teil über der Achse hält (↻), der Teil darunter dreht die Mauer nach vorn (↺). Beim Kippen zählt derselbe Erdwiderstand wie beim Gleiten, mit seinem Vorzeichen.`,
        `Shear key: the passive resistance reaches down to the underside of the key, i.e. below the overturning axis. The part above the axis holds (↻), the part below it turns the wall forwards (↺). For overturning the same passive resistance counts as for sliding, with its sign.`,
      )} ${result}`);
    } else if (down < -EPS) {
      body += note(tx(
        'Schubnocke: Der Erdwiderstand greift ganz unter der Kippachse an und dreht die Mauer nach vorn (↺). Beim Kippen zählt derselbe Erdwiderstand wie beim Gleiten, mit seinem Vorzeichen: ΣM_p ist negativ und mindert die haltenden Momente.',
        'Shear key: the passive resistance acts entirely below the overturning axis and turns the wall forwards (↺). For overturning the same passive resistance counts as for sliding, with its sign: ΣM_p is negative and reduces the stabilising moments.',
      ));
    }
  } else if (passiveShown && !(sums.passiveRaw > 0)) {
    body += note(tx(
      'Der Erdwiderstand greift im Ganzen unter der Kippachse an: Beim Kippen hält er nicht (ΣM_p = 0). Beim Gleiten zählt er weiterhin.',
      'As a whole the passive resistance acts below the overturning axis: it does not hold against overturning (ΣM_p = 0). It still counts for sliding.',
    ));
  }
  // Mit negativem ΣM_c behält auch ΣM_dst sein Vorzeichen; max(0, …) kommt erst nach der Kohäsion (Schritt „Kippen“)
  body += line('\\Sigma M_{\\text{dst}}', pickRows((r) => r.use === 'drive'), sums.driveRaw, true, !(sums.cohesionRaw < 0));
  if (sums.surchargeRaw > 0) body += line('\\Sigma M_{\\text{q}}', pickRows((r) => r.use === 'drive' && r.group === 'surcharge'), sums.surchargeRaw, false);
  if (sums.waterRaw > 0) body += line('\\Sigma M_{\\text{w}}', pickRows((r) => r.use === 'drive' && r.group === 'water'), sums.waterRaw, false);
  const cohesionBelow = shown(sums.cohesionRaw, d) < 0; // wie gezeigt: Ein Wert, der als 0 dasteht, heisst nicht negativ
  const withCohesion = sums.cohesionRaw > 0 || cohesionBelow;
  if (withCohesion) body += line('\\Sigma M_{\\text{c}}', pickRows((r) => r.use === 'cohesion'), sums.cohesionRaw, false, false);
  if (cohesionBelow) {
    const earth = sums.driveRaw - Math.max(0, sums.surchargeRaw || 0) - Math.max(0, sums.waterRaw || 0); // ΣM_E, wie im Schritt „Kippen“
    const grows = Math.max(0, earth - sums.cohesionRaw) > Math.max(0, earth) + EPS;
    body += note(grows
      ? tx('ΣM_c ist negativ: Die Kohäsion mindert den Erddruck hier vor allem unter der Kippachse, wo er die Mauer zurückdreht (↻). Das kippende Moment wird dadurch grösser.',
        'ΣM_c is negative: here the cohesion mainly reduces the earth pressure below the overturning axis, where it turns the wall back (↻). This makes the overturning moment larger.')
      : tx('ΣM_c ist negativ: Die Kohäsion mindert den Erddruck hier vor allem unter der Kippachse. Auch so dreht der Erddruck aus dem Boden die Mauer im Ganzen zurück (↻); er kippt sie nicht.',
        'ΣM_c is negative: here the cohesion mainly reduces the earth pressure below the overturning axis. Even so, the earth pressure from the soil turns the wall back as a whole (↻); it does not overturn it.'));
  }
  // Fussnote: nur die Kürzel, die oben vorkommen
  const weightsDrive = wall.moments.rows.some((r) => r.use === 'drive' && r.kind !== 'pressure' && r.kind !== 'uplift');
  const de = [`stb: haltende ${wall.surcharge && wall.surcharge.resisting ? 'Gewichte und ständige Auflast' : 'Gewichte'} (↻)`];
  const en = [`stb: stabilising ${wall.surcharge && wall.surcharge.resisting ? 'weights and permanent surcharge' : 'weights'} (↻)`];
  if (passiveShown && passiveSigned && sums.passiveBelowRaw < -EPS) {
    de.push('p: Erdwiderstand vor der Mauer (über der Kippachse ↻, darunter ↺)');
    en.push('p: passive resistance in front of the wall (above the overturning axis ↻, below it ↺)');
  } else if (passiveShown) { de.push('p: Erdwiderstand vor der Mauer (↻)'); en.push('p: passive resistance in front of the wall (↻)'); }
  de.push(`dst: alle kippenden Anteile (↺)${weightsDrive ? ', hier auch Gewichte vor der Kippachse' : ''}`);
  en.push(`dst: all overturning components (↺)${weightsDrive ? ', here including weights in front of the overturning axis' : ''}`);
  if (sums.surchargeRaw > 0) { de.push('davon q: aus der Auflast'); en.push('of which q: from the surcharge'); }
  if (sums.waterRaw > 0) { de.push(`${sums.surchargeRaw > 0 ? 'und ' : 'davon '}w: Wasser`); en.push(`${sums.surchargeRaw > 0 ? 'and ' : 'of which '}w: water`); }
  if (withCohesion) { de.push('c: Kohäsion'); en.push('c: cohesion'); }
  body += note(tx(`${de.join('; ')}.`, `${en.join('; ')}.`));
  if (wall.moments.rows.some(contrary)) {
    body += note(tx(
      'Anteile unter der Kippachse stehen in ihrer Summe mit Minus: dieselbe Einwirkung, derselbe Faktor – nur der Drehsinn ist umgekehrt.',
      'Components below the overturning axis enter their sum with a minus: same action, same factor – only the direction of rotation is reversed.',
    ));
  }
  if (ctx.explain) {
    if (pressures.length) {
      body += why(tx('Warum Rechteck und Dreieck?', 'Why rectangle and triangle?'), [
        tx('Der Erddruck in einer Schicht nimmt linear mit der Tiefe zu. Man teilt die Fläche in ein Rechteck (Wert oben, Angriff in halber Schichthöhe) und ein Dreieck (Zuwachs, Angriff auf zwei Dritteln der Schichthöhe von oben). So hat jeder Teil einen einfachen Angriffspunkt; die Kraft ist die Fläche des Teils.',
          'Within a layer the earth pressure increases linearly with depth. The area is split into a rectangle (value at the top, acting at half the layer height) and a triangle (increase, acting at two thirds of the layer height from the top). Each part then has a simple point of action; the force is the area of the part.'),
      ]);
    }
    body += why(tx('Warum getrennte Summen?', 'Why separate sums?'), [
      tx('Die Summen bekommen im Nachweis verschiedene Faktoren: Gewichte γ_stabil, der Erdwiderstand nur 0.7 (er stellt sich erst bei einer Verschiebung ein), der kippende Erddruck aus dem Boden γ_E, der aus der Auflast den Faktor der Auflast und das Wasser seinen eigenen Faktor.',
        'The sums get different factors in the check: weights γ_stab, the passive resistance only 0.7 (it only develops with a displacement), the overturning earth pressure from the soil γ_E, the one from the surcharge the factor of the surcharge and the water its own factor.'),
    ]);
  }
  addStep(ctx, title, body);
  sketchLast(ctx, 'moments', { wall, model: ctx.model, decimals: d });
}

// ---------- Senkrechter Anteil E_av (Entscheide 28.12.2026) ----------
// Hebt der Erddruck die Mauer an (wall.vertical.lift), zählt E_av in jedem Nachweis, der damit schlechter wird: eigener Schritt vor dem
// Kippen, dann E_av,d und M_av,d mit den Faktoren des waagrechten Erddrucks. Drückt er nach unten, bleibt er weggelassen; der Sohldruck
// zeigt σ_max mit E_av als Zusatz, wenn der Wert grösser ist. Vorzeichen in der Tabelle: nach unten bzw. haltend positiv. In den
// Nachweisen steht der Betrag, die Richtung sagt der Text.
const STEP_LIFT = () => tx('Schritt „Anhebender Erddruck“', 'step “Uplifting earth pressure”');
const abs = (sym) => `\\left|${sym}\\right|`;
// Zeichen wie im Kräfteparallelogramm (solution.js polygonNames): Mit W_v heisst die ganze Summe E_av,ges. at: Zusatz der Fuge („UK“)
function eavSymbols(v, at = '') {
  const has = (key) => v.items.some((item) => item.group === key && Math.abs(item.V) > EPS);
  const [q, w] = [has('q'), has('w')];
  const soil = has('soil') || has('coh');
  const single = [soil, q, w].filter(Boolean).length < 2;
  const tot = L('ges', 'tot');
  const E = (index) => `E_{\\text{av${index}${at ? `,${at}` : ''}}}`;
  const M = (index) => `M_{\\text{av${index}}}`;
  return {
    single,
    V: w ? E(`,${tot}`) : E(''), hV: `E<sub>av${w ? `,${tot}` : ''}${at ? `,${at}` : ''}</sub>`, tV: L(...eavName(v)), M: M(''),
    force: { soil: q ? E(',E') : E(''), q: E(',q'), w: at ? `W_{\\text{v,${at}}}` : 'W_v' },
    moment: single ? { soil: M(''), q: M(''), w: M('') } : { soil: M(',E'), q: M(',q'), w: M(',w') },
  };
}
// Moment um die Spornspitze (x = 0), für den Sohldruck und die gedrückte Breite; liegt die Kippachse dort, ist es M_av
const eavAtToe = (wall) => (Math.abs(wall.axis.x) > EPS ? 'M_{\\text{av,0}}' : 'M_{\\text{av}}');
const thetaText = (ctx, theta) => plainNum(Number(fixed(theta, Math.max(2, ctx.d))));
// Winkel als Argument: tan(−5°)
const tanOf = (ctx, theta) => `\\tan(${thetaText(ctx, theta)}^{\\circ})`;
const tanShown = (ctx, theta) => Math.tan((Number(thetaText(ctx, theta)) * Math.PI) / 180);
// signierte Summanden einer Gruppe (Boden mit der Kohäsion zusammen)
const eavGroup = (v, key) => v.items.filter((item) => (key === 'soil' ? item.group === 'soil' || item.group === 'coh' : item.group === key) && Math.abs(item.V) > EPS);

// Anteile, die vom Wandrücken bis unter OK Fundament reichen: dort geteilt, oben der Schwerpunkt am Wandrücken, unten das Fersenende
function eavPoints(ctx, wall, v, syms, id, withoutQ = false) {
  const g = wall.geometry;
  const { m3 } = ctx;
  const zF = g.D - g.hFM;
  const [xw, zf, b, a] = [fixed(g.x.wallR, m3), fixed(zF, m3), fixed(g.x.heelR, m3), plainNum(g.alpha)];
  const ta = Math.tan((g.alpha * Math.PI) / 180);
  if (wall.pressurePlane && wall.pressurePlane.heel) {
    return given(tx(`Der Erddruck wirkt in der lotrechten Ebene durch das Fersenende. Alle Anteile greifen darum im Abstand x = b = ${b} m von der Spornspitze an.`,
      `The earth pressure acts in the vertical plane through the heel end. All components therefore act at the distance x = b = ${b} m from the toe tip.`));
  }
  const [zDe, zEn] = withoutQ ? ['in der Tabelle „Teil ohne q“, für die übrigen Teile in der Tabelle der Erddruck-Anteile', 'in the table “Part without q”, for the other parts in the table of the earth pressure components']
    : ['in der Tabelle der Erddruck-Anteile', 'in the table of the earth pressure components'];
  let out = given(tx(
    `x_i ist der Abstand des Angriffspunkts von der Spornspitze. Am Wandrücken gilt x = x_OK + (z_OK − z) · tan α. OK steht für OK Fundament: Dort liegt der Wandrücken bei x_OK = ${xw} m, in der Tiefe z_OK = D − h_FM = ${zf} m; α = ${a.replace('-', '−')}°; z steht ${zDe}. Unter OK Fundament drückt die Erde am Fersenende: x = b = ${b} m.`,
    `x_i is the distance of the point of action from the toe tip. On the back of the wall x = x_OK + (z_OK − z) · tan α. OK (German “Oberkante”) is the top of the footing: there the back of the wall is at x_OK = ${xw} m, at the depth z_OK = D − h_FM = ${zf} m; α = ${a.replace('-', '−')}°; z is listed ${zEn}. Below the top of the footing the soil presses on the heel end: x = b = ${b} m.`,
  ));
  // Anteile gleicher Form über dieselbe Höhe haben denselben Angriffspunkt: eine Rechnung für alle
  const groups = new Map();
  for (const item of v.items) {
    const p = v.list[item.pressure];
    const z0 = p.top + (p.tStart || 0);
    if (!(Math.abs(item.V) > EPS && z0 < zF - EPS && z0 + p.hPressure > zF + EPS)) continue;
    const tri = p.type === 'tri' || (p.type === 'water' && p.eStart < EPS);
    if (p.type === 'water' && !tri && Math.abs(p.eEnd - p.eStart) > EPS) continue; // Trapez des Wassers: nur in der Tabelle
    const key = [fixed(z0, m3), fixed(p.hPressure, m3), tri].join(' ');
    if (!groups.has(key)) groups.set(key, { z0, h: p.hPressure, tri, x: item.x, names: [] });
    groups.get(key).names.push(`x(${syms[item.pressure].tex})`);
  }
  if (!groups.size) return out;
  const shapes = [...groups.values()].map((group) => group.tri);
  const share = [
    ...(shapes.includes(false) ? [tx('Beim Rechteck liegt der Teil k der Kraft über OK Fundament.', 'For a rectangle the part k of the force lies above the top of the footing.')] : []),
    ...(shapes.includes(true) ? [tx('Beim Dreieck ist es k²: Der obere Teil ist ein kleineres Dreieck, Höhe und Breite sind mit k verkleinert.', 'For a triangle it is k²: the upper part is a smaller triangle, its height and width are both reduced by k.')] : []),
  ].join(' ');
  out += given(tx(`Reicht ein Anteil von der Wand bis neben das Fundament, ist er auf der Höhe von OK Fundament geteilt: oben liegt sein Schwerpunkt bei x_o am Wandrücken, unten bei b. k ist das Verhältnis der Höhe darüber zur ganzen Höhe h des Anteils. ${share}`,
    `If a component reaches from the wall down to beside the footing, it is split at the level of the top of the footing: above it its centroid is at x_o on the back of the wall, below it at b. k is the ratio of the height above to the whole height h of the component. ${share}`));
  const zTop = `z_{\\text{${L('oben', 'top')}}}`;
  const signA = g.alpha < 0 ? `(${a})` : a;
  let last = '';
  for (const { z0, h, tri, x, names } of groups.values()) {
    const k = (zF - z0) / h;
    const [zo, ht, kt] = [fixed(z0, m3), fixed(h, m3), fixed(k, 4)];
    if (last !== `${zo} ${ht}`) out += sk(id, eq(plain(resultTex('k', `\\dfrac{z_{\\text{OK}} - ${zTop}}{h} = \\dfrac{${zf} - ${zo}}{${ht}}`, k, 4, '', (Number(zf) - Number(zo)) / Number(ht)))));
    last = `${zo} ${ht}`;
    const n = tri ? 3 : 2; // Schwerpunkt des oberen Teils: Dreieck ein Drittel, Rechteck die Hälfte über OK Fundament
    const xo = g.x.wallR + ((zF - z0) / n) * ta;
    const xoT = fixed(xo, m3);
    const [kk, kn, kc] = tri ? ['k^2', `${kt}^2`, Number(kt) ** 2] : ['k', kt, Number(kt)];
    out += sk(id, eq(plain(resultTex('x_o', `x_{\\text{OK}} + \\dfrac{z_{\\text{OK}} - ${zTop}}{${n}} \\cdot \\tan \\alpha = ${xw} + \\dfrac{${zf} - ${zo}}{${n}} \\cdot \\tan ${signA}^{\\circ}`, xo, m3, 'm', Number(xw) + ((Number(zf) - Number(zo)) / n) * ta))));
    out += sk(id, eq(plain(resultTex(names.join(' = '), `${kk} \\cdot x_o + (1 - ${kk}) \\cdot b = ${kn} \\cdot ${xoT} + (1 - ${kn}) \\cdot ${b}`, x, m3, 'm', kc * Number(xoT) + (1 - kc) * Number(b)))));
  }
  return out;
}

// Tabelle der senkrechten Anteile und ihrer Momente um xK (0: Spornspitze); Σ in der letzten Zeile
function eavTable(ctx, v, syms, xK, id) {
  const { d, m3 } = ctx;
  const lever = Math.abs(xK) > EPS;
  const items = v.items.filter((item) => Math.abs(item.V) > EPS);
  const minus = (value, digits) => htmlNum(value, digits);
  const rows = items.map((item) => row([
    td(syms[item.pressure].html), td(minus(item.F, d), 'num'), td(`${thetaText(ctx, item.theta).replace('-', '−')}°`, 'num'), td(minus(item.V, d), 'num'), td(minus(item.x, m3), 'num'),
    ...(lever ? [td(minus(item.x - xK, m3), 'num')] : []), td(minus(item.V * (item.x - xK), d), 'num'),
  ], '', id));
  rows.push(row([td('Σ'), td(''), td(''), td(minus(v.V, d), 'num'), td(''), ...(lever ? [td('')] : []), td(minus(v.M - v.V * xK, d), 'num')], 'sum', id));
  const rough = items.some((item) => Math.abs(shown(item.F, d) * tanShown(ctx, item.theta) - item.V) > 1.5 * 10 ** -d
    || Math.abs(shown(item.V, d) * shown(item.x - xK, m3) - item.V * (item.x - xK)) > 1.5 * 10 ** -d);
  return tableHtml([th(escapeHtml(L('Teil', 'Part'))), th('E<sub>h,i</sub> [kN/m]', true), th('θ<sub>i</sub>', true), th('E<sub>v,i</sub> = E<sub>h,i</sub>·tan θ<sub>i</sub> [kN/m]', true), th('x<sub>i</sub> [m]', true),
    ...(lever ? [th('x<sub>i</sub> − x<sub>K</sub> [m]', true)] : []), th(`M<sub>i</sub> = E<sub>v,i</sub> · ${lever ? '(x<sub>i</sub> − x<sub>K</sub>)' : 'x<sub>i</sub>'} [kNm/m]`, true)], rows)
    + (rough ? given(tx('Gerechnet ist mit ungerundeten Werten; mit den gezeigten Zahlen weichen die letzten Stellen etwas ab.', 'The calculation uses unrounded values; with the numbers shown the last digits differ slightly.')) : '');
}
const eavAngles = (wall, v) => {
  const min = v.items.some((item) => v.list[item.pressure].source === 'min' && item.group !== 'w');
  const water = v.items.some((item) => item.group === 'w' && Math.abs(item.V) > EPS);
  const coh = v.items.some((item) => item.group === 'coh' && Math.abs(item.V) > EPS);
  return given(tx(
    `θ_i = δ_i − α ist die Neigung der Teilkraft gegen die Waagrechte, wie im Kräfteparallelogramm${min ? '; beim Mindesterddruck gilt δ_min' : ''}${water ? '; Wasser hat keine Reibung, dort ist θ = −α' : ''}. E_v,i ist nach unten positiv${coh ? '; die Kohäsion mindert den Erddruck und steht darum mit Minus' : ''}.`,
    `θ_i = δ_i − α is the inclination of the partial force to the horizontal, as in the force parallelogram${min ? '; for the minimum earth pressure δ_min applies' : ''}${water ? '; water has no friction, there θ = −α' : ''}. E_v,i is positive downwards${coh ? '; the cohesion reduces the earth pressure and therefore has a minus' : ''}.`,
  ));
};

function upliftEavStep(ctx, wall) {
  const { d, m3 } = ctx;
  const v = { ...wall.vertical, list: wall.pressures };
  const S = eavSymbols(v);
  const syms = pressureSymbols(wall.pressures);
  const xK = wall.axis.x;
  const id = 'E_av';
  // hebt nur das Wasser? (Boden mit Kohäsion und Auflast drücken im Ganzen nach unten)
  const down = v.soil[0] + v.coh[0] + v.q[0];
  const byWater = down >= 0;
  const holds = byWater && Number(fixed(down, d)) > 0;
  const eav = wall.soilPressureEav;
  const counts = Boolean((wall.tipping && wall.tipping.lift) || (wall.sliding && wall.sliding.lift) || (eav && (eav.applied || eav.larger)));
  let body = note(`${byWater ? tx(
    `Die Rückseite der Wand hängt zur Erdseite über. Das Wasser drückt rechtwinklig auf sie, also schräg nach oben${holds ? ', und zwar stärker, als der Erddruck durch die Wandreibung nach unten zieht' : ''}: ${S.tV} ist negativ.`,
    `The back of the wall leans over towards the soil. The water presses perpendicular to it, that is obliquely upwards${holds ? ', and more strongly than the wall friction makes the earth pressure pull downwards' : ''}: ${S.tV} is negative.`,
  ) : tx(
    `Die Rückseite der Wand hängt zur Erdseite über, darum zeigt der Erddruck nach oben: ${S.tV} ist negativ.`,
    `The back of the wall leans over towards the soil, so the earth pressure points upwards: ${S.tV} is negative.`,
  )} ${tx(
    `${S.tV} hebt die Mauer an: Auf der Sohle liegt weniger Last, und je nach Kippachse hilft er beim Umkippen mit. ${counts ? `Weglassen wäre hier unsicher: ${S.tV} zählt darum in jedem Nachweis, der damit schlechter wird.` : `Er zählt in jedem Nachweis, der damit schlechter wird; hier ist das keiner.`}`,
    `${S.tV} lifts the wall: less load rests on the base and, depending on the overturning axis, it helps to tip the wall over. ${counts ? `Leaving it out would be unsafe here: ${S.tV} therefore counts in every check that becomes worse with it.` : 'It counts in every check that becomes worse with it; here there is none.'}`,
  )}`);
  body += eavAngles(wall, v) + eavPoints(ctx, wall, v, syms, id) + eavTable(ctx, v, syms, xK, id);
  const M = v.M - v.V * xK;
  const sum = (values, value, lhs, u, final) => {
    const line = sumLine(values, d);
    const texLine = resultTex(lhs, values.length > 1 ? line.tex : '', value, d, u, values.length > 1 ? line.calc : value);
    return sk(id, final ? res(texLine) : eq(plain(texLine)));
  };
  const parts = ['soil', 'q', 'w'].map((key) => ({ key, items: eavGroup(v, key) })).filter((part) => part.items.length);
  if (S.single) {
    body += sum(parts[0].items.map((item) => item.V), v.V, S.V, 'kN/m', true) + sum(parts[0].items.map((item) => item.V * (item.x - xK)), M, S.M, 'kNm/m', true);
  } else {
    body += given(tx('Die Teile bekommen in den Nachweisen verschiedene Faktoren, darum getrennte Summen: E Boden (mit der Kohäsion), q Auflast, w Wasser.', 'The parts get different factors in the checks, hence separate sums: E soil (with the cohesion), q surcharge, w water.'));
    const totals = parts.map((part) => ({ key: part.key, V: part.items.reduce((t, item) => t + item.V, 0), M: part.items.reduce((t, item) => t + item.V * (item.x - xK), 0) }));
    parts.forEach((part, i) => {
      body += sum(part.items.map((item) => item.V), totals[i].V, S.force[part.key], 'kN/m', false) + sum(part.items.map((item) => item.V * (item.x - xK)), totals[i].M, S.moment[part.key], 'kNm/m', false);
    });
    body += sum(totals.map((t) => t.V), v.V, S.V, 'kN/m', true) + sum(totals.map((t) => t.M), M, S.M, 'kNm/m', true);
  }
  const tips = Boolean(wall.tipping && wall.tipping.lift);
  const cw = wall.sliding && wall.sliding.lift ? wall.sliding.cohesionWidth : null;
  const needToe = Boolean((cw && finite(cw.Mav)) || (eav && (eav.applied || eav.larger)));
  if (Math.abs(xK) > EPS && needToe) {
    const [Mt, Vt, xt] = [fixed(M, d), fixed(v.V, d), fixed(xK, m3)];
    body += sk(id, eq(plain(resultTex('M_{\\text{av,0}}', `${S.M} + ${S.V} \\cdot x_K = ${Mt} ${Number(Vt) < 0 ? '-' : '+'} ${fixed(Math.abs(v.V), d)} \\cdot ${xt}`, v.M, d, 'kNm/m', Number(Mt) + Number(Vt) * Number(xt)))));
    body += note(tx('M_av,0: dasselbe um die Spornspitze (x = 0), für die Lage der Resultierenden in der Sohle.', 'M_av,0: the same about the toe tip (x = 0), for the position of the resultant in the base.'));
  }
  if (!eavPlaced(wall)) {
    body += note(tx(`Die Teile heben sich fast auf. Eine Lage der Resultierenden ergibt darum hier keinen Sinn; gerechnet wird mit ${S.tV} und M_av.`, `The parts almost cancel out. A position of the resultant therefore makes no sense here; the calculation uses ${S.tV} and M_av.`));
  } else {
    const [Mt, Vt] = [fixed(M, d), fixed(v.V, d)];
    const xt = fixed(xK, m3);
    body += sk('x_av', eq(plain(resultTex('x_{\\text{av}}', Math.abs(xK) > EPS ? `x_K + \\dfrac{${S.M}}{${S.V}} = ${xt} + \\dfrac{${Mt}}{${Vt}}` : `\\dfrac{${S.M}}{${S.V}} = \\dfrac{${Mt}}{${Vt}}`, v.x, m3, 'm', (Math.abs(xK) > EPS ? Number(xt) : 0) + Number(Mt) / Number(Vt)))));
  }
  // was mit E_av gerechnet ist
  const used = { de: [], en: [] };
  const free = { de: [], en: [] };
  const put = (yes, de, en) => { (yes ? used : free).de.push(de); (yes ? used : free).en.push(en); };
  if (wall.tipping) put(tips, 'beim Kippen', 'for overturning');
  if (wall.sliding) put(Boolean(wall.sliding.lift), 'beim Gleiten', 'for sliding');
  const outside = Boolean(eav && !eav.applied && !eav.larger && !eav.without.valid);
  if (eav && !outside) put(eav.applied || eav.larger, eav.applied ? 'beim Sohldruck für die Ausmitte' : eav.larger ? 'beim Sohldruck für σ_max (Zusatz)' : 'beim Sohldruck', eav.applied ? 'for the eccentricity in the base pressure' : eav.larger ? 'for σ_max in the base pressure (extra)' : 'for the base pressure');
  const inTurn = tips || Boolean(wall.sliding && wall.sliding.lift); // Nachweise mit Lastfaktoren
  const inSole = Boolean(eav && (eav.applied || eav.larger));
  const factorRule = (inTurn ? tx(' Jeder Teil bekommt dort denselben Faktor wie seine waagrechte Kraft', ' There each part gets the same factor as its horizontal force') : '')
    + (inSole ? `${inTurn ? ';' : ''}${tx(` ${inTurn ? 'der' : 'Der'} Sohldruck rechnet ohne Faktoren`, ` ${inTurn ? 'the' : 'The'} base pressure is calculated without factors`)}` : '') + '.';
  body += given(tx(
    `${used.de.length ? `${S.tV} zählt hier ${listWords(used.de, 'und')}.${factorRule}` : ''}${free.de.length ? ` ${upper(listWords(free.de, 'und'))} ist der Fall ohne ${S.tV} ungünstiger oder gleich; dort bleibt er weg.` : ''}${outside ? ` Beim Sohldruck liegt die Resultierende schon ohne ${S.tV} ausserhalb der Sohle; dort ändert er nichts mehr.` : ''}`.trim(),
    `${used.en.length ? `Here ${S.tV} counts ${listWords(used.en, 'and')}.${factorRule}` : ''}${free.en.length ? ` ${upper(listWords(free.en, 'and'))} the case without ${S.tV} is less favourable or equal; there it is left out.` : ''}${outside ? ` For the base pressure the resultant lies outside the base even without ${S.tV}; there it changes nothing.` : ''}`.trim(),
  ));
  if (ctx.explain) {
    if (byWater) body += why(tx('Warum hebt das Wasser die Mauer an?', 'Why does the water lift the wall?'), [
      tx('Wasser hat keine Reibung: Sein Druck steht rechtwinklig auf der Wand. Hängt die Rückseite zur Erdseite über, zeigt er schräg nach oben, um α gegen die Waagrechte. Beim Erddruck dreht die Wandreibung δ die Kraft wieder nach unten. Zusammen überwiegt hier das Wasser.',
        'Water has no friction: its pressure is perpendicular to the wall. If the back leans over towards the soil, it points obliquely upwards, by α from the horizontal. For the earth pressure the wall friction δ turns the force back down. Together the water prevails here.'),
    ]);
    else body += why(tx('Warum zeigt der Erddruck nach oben?', 'Why does the earth pressure point upwards?'), [
      tx('Ohne Wandreibung steht der Erddruck rechtwinklig auf der Wand. Hängt die Rückseite zur Erdseite über, zeigt er damit schräg nach oben, um α gegen die Waagrechte. Die Wandreibung δ dreht ihn zurück nach unten. Ist α grösser als δ, bleibt ein Anteil nach oben.',
        'Without wall friction the earth pressure is perpendicular to the wall. If the back leans over towards the soil, it points obliquely upwards, by α from the horizontal. The wall friction δ turns it back down. If α is larger than δ, an upward component remains.'),
    ]);
    body += why(tx('Warum bleibt E_av sonst weg?', 'Why is E_av left out otherwise?'), [
      tx(`Bei üblichen Mauern drückt E_av nach unten und hilft beim Kippen und Gleiten. Lässt man ihn dort weg, liegt man auf der sicheren Seite. ${counts ? 'Hier schadet er: Dann muss er mitgerechnet werden.' : 'Hebt er an, kann er schaden: Dann muss er mitgerechnet werden.'}`,
        `For usual walls E_av acts downwards and helps against overturning and sliding. Leaving it out there is on the safe side. ${counts ? 'Here it does harm: then it must be included.' : 'If it lifts the wall, it can do harm: then it must be included.'}`),
    ]);
  }
  addStep(ctx, L('Anhebender Erddruck', 'Uplifting earth pressure'), body);
  sketchLast(ctx, 'upliftEav', { wall, model: ctx.model, decimals: d });
}
const listWords = (list, word) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${word} ${list[list.length - 1]}`);

// Bemessungswert E_av,d bzw. M_av,d (liftDesign aus retaining-wall.js, nach oben bzw. kippend positiv): Betrag je Gruppe mit ihrem Faktor
function liftLine(ctx, wall, lhs, l, names, u, id) {
  const { d } = ctx;
  const gQ = wall.surcharge && wall.surcharge.favourable ? '\\gamma_{G,\\text{dst}}' : '\\gamma_Q';
  const rest = l.rest < -EPS; // Kohäsion grösser als der Anteil des Bodens: Der Rest mindert den Anteil der Auflast
  const parts = [['\\gamma_E', l.gammaE, l.earth, names.soil], [gQ, l.gammaQ, l.surcharge, rest ? `${names.q} + ${names.soil}` : names.q], ['\\gamma_W', l.gammaW, l.w, names.w]].filter(([, , value]) => Math.abs(value) > EPS);
  const join = (fn) => parts.map((p, i) => `${p[2] < 0 ? (i ? ' - ' : '-') : i ? ' + ' : ''}${fn(p)}`).join('');
  const mid = `${join(([g, , , sym]) => `${g} \\cdot ${abs(sym)}`)} = ${join(([, f, value]) => `${factorText(f)} \\cdot ${fixed(Math.abs(value), d)}`)}`;
  const calc = parts.reduce((t, [, f, value]) => t + Math.sign(value) * f * Number(fixed(Math.abs(value), d)), 0);
  const against = parts.filter(([, , value]) => value < 0).length;
  return sk(id, eq(plain(resultTex(lhs, l.raw < 0 ? `\\max(0,\\ ${mid.replace(' = ', ') = \\max(0,\\ ')})` : mid, l.design, d, u, Math.max(0, calc)))))
    + (against > 1 ? note(tx('Die Teile mit Minus wirken in die andere Richtung, mit denselben Faktoren.', 'The parts with a minus act in the other direction, with the same factors.'))
      : against ? note(tx('Der Teil mit Minus wirkt in die andere Richtung, mit demselben Faktor.', 'The part with a minus acts in the other direction, with the same factor.')) : '')
    + (rest ? note(tx('Die Kohäsion ist grösser als der Anteil aus dem Boden; der Rest mindert den Anteil aus der Auflast.', 'The cohesion exceeds the share from the soil; the remainder reduces the share from the surcharge.')) : '');
}
// „− |E_av|“ bzw. „+ E_av“ in einer Summe: { tex, num }
const signedPart = (sym, value, digits) => ({ tex: value < 0 ? ` - ${abs(sym)}` : ` + ${sym}`, num: ` ${value < 0 ? '-' : '+'} ${fixed(Math.abs(value), digits)}`, calc: Math.sign(value) * Number(fixed(Math.abs(value), digits)) });
// Σ E_h,i·tan θ_i, Anteile mit gleichem Winkel zusammengefasst: { tex, calc }
function eavSpelled(ctx, items) {
  const byAngle = new Map();
  for (const item of items) {
    const key = thetaText(ctx, item.theta);
    byAngle.set(key, { theta: item.theta, F: (byAngle.get(key) ? byAngle.get(key).F : 0) + item.F });
  }
  const list = [...byAngle.values()].filter((item) => Math.abs(item.F) > EPS);
  return {
    tex: list.map((item, i) => `${item.F < 0 ? (i ? ' - ' : '-') : i ? ' + ' : ''}${fixed(Math.abs(item.F), ctx.d)} \\cdot ${tanOf(ctx, item.theta)}`).join(''),
    calc: list.reduce((t, item) => t + Math.sign(item.F) * Number(fixed(Math.abs(item.F), ctx.d)) * tanShown(ctx, item.theta), 0),
  };
}

// Antrieb beim Gleiten aus den Werten des Nachweises in der Sohle (die tiefere Fuge der Schubnocke nimmt dieselben)
const DRIVE_SYM = { total: 'H_{\\text{dst}}', E: 'H_{\\text{E}}', c: 'E_{\\text{c}}', q: 'E_{\\text{aq}}', w: 'E_{\\text{w}}' };
const slidingDrive = (s, wall) => ({
  total: s.EAct, earth: s.EEarth, coh: s.ECoh, surcharge: s.ESurcharge, surchargeNet: s.ESurchargeNet, water: s.EWater,
  gE: s.gammaE, gQ: s.gammaQ, gW: s.gammaW, favourable: Boolean(wall.surcharge && wall.surcharge.favourable),
});

// Antrieb getrennt nach Faktor (retaining-wall.js drivingParts): Boden γ_E·(E − c), Auflast γ_Q bzw. γ_G,dst, Wasser γ_W.
// γ_G hat zwei Werte und darum zwei Namen (Entscheid 25.12.2026): γ_G,stb = 0.8 auf der haltenden Eigenlast, γ_G,dst = 1.35
// v: { total, earth, coh, surcharge, surchargeNet, water, gE, gQ, gW, favourable }; s: Symbole { total, E, c, q, w }.
// Ohne Auflast- und Wasseranteil bleibt die Form γ_E·(Σ − c) wie bisher.
function driveDesign(v, d, s) {
  const split = v.surcharge > 0 || v.water > 0;
  const E = split ? s.E : s.total;
  const e = fixed(split ? v.earth : v.total, d);
  const below = shown(v.coh, d) < 0; // Kohäsion vor allem unter der Kippachse
  const withC = v.coh > 0 || below;
  const c = below ? `(${fixed(v.coh, d)})` : fixed(v.coh, d);
  const sym = [];
  const mid = [];
  let calc = 0;
  if (!split || v.earth > EPS || withC) {
    sym.push(withC ? `\\gamma_E \\cdot (${E} - ${s.c})` : `\\gamma_E \\cdot ${E}`);
    const cNum = withC ? Number(fixed(v.coh, d)) : 0;
    if (withC && Number(e) - cNum < 0) mid.push(`${factorText(v.gE)} \\cdot \\max(0,\\ ${e} - ${c})`);
    else if (withC) mid.push(`${factorText(v.gE)} \\cdot (${e} - ${c})`);
    else mid.push(`${factorText(v.gE)} \\cdot ${Number(e) < 0 ? `\\max(0,\\ ${e})` : e}`);
    calc += v.gE * Math.max(0, Number(e) - cNum);
  }
  if (v.surcharge > 0) {
    const q = fixed(v.surchargeNet, d);
    sym.push(`${v.favourable ? '\\gamma_{G,\\text{dst}}' : '\\gamma_Q'} \\cdot ${s.q}`);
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
function fixedDriveFactors(v, tipping = null) {
  const parts = [];
  if (v.surcharge > 0) {
    parts.push(v.favourable
      ? tx(`Erddruck aus der ständigen Auflast × γ_G,dst = ${factorText(v.gQ)}`, `earth pressure from the permanent surcharge × γ_G,dst = ${factorText(v.gQ)}`)
      : tx(`Erddruck aus der veränderlichen Auflast × γ_Q = ${factorText(v.gQ)}`, `earth pressure from the variable surcharge × γ_Q = ${factorText(v.gQ)}`));
  }
  if (v.water > 0) {
    const other = tipping && finite(tipping.gammaW) && tipping.gammaW !== v.gW ? factorText(tipping.gammaW) : '';
    parts.push(tx(`Wasserdruck × γ_W = ${factorText(v.gW)}${other ? ` (beim Kippen ${other})` : ''}`, `water pressure × γ_W = ${factorText(v.gW)}${other ? ` (${other} for overturning)` : ''}`));
  }
  if (!parts.length) return '';
  return given(`${escapeHtml(L('Feste Faktoren:', 'Fixed factors:'))} ${parts.join('; ')}.`);
}

// Rest der Kohäsion mindert den Anteil der Auflast (nie das Wasser)
function cohesionRestNote(v) {
  if (!(v.surcharge > 0) || !(v.coh > 0) || !(v.coh > v.earth + EPS)) return '';
  return note(tx(
    'Die Kohäsion ist grösser als der Anteil aus dem Boden; der Rest mindert den Anteil aus der Auflast (das Wasser nie).',
    'The cohesion exceeds the share from the soil; the remainder reduces the share from the surcharge (never the water).',
  ));
}

// Englisch: F_K und F_G tragen die deutschen Indizes (wie Ergebniskarte und Skript) – einmal erklären
const indexNote = (de, en) => (lang() === 'en' ? note(escapeHtml(en).replace(/([A-Z])_([A-Za-z]+)/g, '$1<sub>$2</sub>')) : '');

// Kippachse „Ferse aussen“ (Entscheid 08.12.2026: bleibt wählbar, mit Hinweis); auch in der Prüfungsansicht sichtbar
const heelAxisHint = () => given(tx(
  'Hinweis: Die Kippachse liegt an der hinteren Fundamentkante (Ferse aussen). Das ist kein üblicher Nachweis – unter dem Erddruck kippt eine Stützmauer nach vorne, um die Spornspitze. Um die Ferse liegen alle Gewichte vor der Achse und wirken kippend; darum fällt F_K hier sehr klein aus.',
  'Note: the overturning axis lies at the rear edge of the footing (heel edge). This is not a usual check – under the earth pressure a retaining wall overturns forwards, about the toe tip. About the heel all weights lie in front of the axis and act as overturning; that is why F_K turns out very small here.',
));

// Erdwiderstand beim Kippen: 0.7, höchstens so viel, wie hinten schiebt (Entscheid 26.12.2026). Begrenzt stehen die Summen
// H_dst, E_c und E_ph hier, sonst genügt der Vergleich (die Summen folgen im Schritt „Gleiten“)
function tippingPassive(ctx, wall, passive) {
  const d = ctx.d;
  const isCoh = (p) => p.type === 'cohesion' && p.side === 'active';
  const lists = { drive: wall.pressures.filter((p) => !p.resisting), coh: wall.pressures.filter(isCoh), pass: wall.pressures.filter((p) => p.resisting && !isCoh(p)) };
  const total = (list) => list.reduce((sum, p) => sum + Math.abs(p.F), 0);
  const [drive, coh] = [total(lists.drive), total(lists.coh)];
  // Kippt der Erdwiderstand (passive.design), zählt er ohne 0.7, höchstens bis zum Schub mit Lastfaktoren
  const { design } = passive;
  const limit = design ? designLimit(ctx, wall, passive) : passiveLimit(ctx, passive, { drive, coh, id: 'M_stb' });
  if (!design && !passive.limited) {
    return limit + note(tx(`Der Erdwiderstand zählt mit ${factorText(WALL_GAMMA_E_INF)}, aber nie mit mehr als dem Schub von hinten${coh > EPS ? ' H_dst − E_c' : ' H_dst'}: Hier ist der Schub grösser. Die Summen der Kräfte F sind im Schritt „Gleiten“ vorgerechnet.`,
      `The passive resistance counts with ${factorText(WALL_GAMMA_E_INF)}, but never with more than the thrust from behind${coh > EPS ? ' H_dst − E_c' : ' H_dst'}: here the thrust is larger. The sums of the forces F are worked out in the step “Sliding”.`));
  }
  const sum = (lhs, list) => {
    const values = list.filter((p) => Math.abs(p.F) > EPS).map((p) => Math.abs(p.F));
    const line = sumTex(values, d);
    return values.length ? sk('M_stb', eq(plain(resultTex(lhs, values.length > 1 ? line.tex : '', total(list), d, 'kN/m', values.length > 1 ? line.calc : total(list))))) : '';
  };
  const share = note(tx('f_ph ist der Anteil von E_ph; seine Verteilung über die Höhe bleibt, darum gilt f_ph auch für das Moment ΣM_p.', 'f_ph is the share of E_ph; its distribution over the height stays the same, so f_ph also applies to the moment ΣM_p.'));
  if (design) {
    const split = design.surcharge > 0 || design.water > 0;
    const minus = [['H_{\\text{dst}}', drive], ...(design.surcharge > 0 ? [['E_{\\text{aq}}', design.surcharge]] : []), ...(design.water > 0 ? [['E_{\\text{w}}', design.water]] : [])].map(([name, value]) => [name, fixed(value, d)]);
    const soil = minus.reduce((acc, [, v], i) => (i ? acc - Number(v) : Number(v)), 0);
    return given(tx('Der Erdwiderstand greift im Ganzen unter der Kippachse an und kippt die Mauer (ΣM_p < 0). Er ist hier ungünstig und zählt darum ohne den Faktor 0.7, aber nicht mehr, als hinten schiebt. Dieser Schub bekommt die Lastfaktoren des Kippens: H_d,dst. Kräfte F aus der Momententabelle:',
      'The passive resistance as a whole acts below the overturning axis and overturns the wall (ΣM_p < 0). It is unfavourable here and therefore counts without the factor 0.7, but not with more than the thrust from behind. This thrust gets the load factors for overturning: H_d,dst. Forces F from the table of moments:'))
      + sum('H_{\\text{dst}}', lists.drive)
      + (design.surcharge > 0 ? sum('E_{\\text{aq}}', lists.drive.filter((p) => p.type === 'surcharge')) : '')
      + (design.water > 0 ? sum('E_{\\text{w}}', lists.drive.filter((p) => p.side === 'water')) : '')
      + (split ? sk('M_stb', eq(plain(resultTex('H_{\\text{E}}', `${minus.map(([name]) => name).join(' - ')} = ${minus.map(([, v]) => v).join(' - ')}`, design.earth, d, 'kN/m', soil)))) : '')
      + sum('E_{\\text{c}}', lists.coh) + sum('E_{\\text{ph}}', lists.pass) + limit
      + (passive.limited ? share : note(tx('E_ph ist kleiner als der Schub mit Lastfaktoren: Der Erdwiderstand zählt ganz (Faktor 1.0).', 'E_ph is smaller than the thrust with load factors: the passive resistance counts in full (factor 1.0).')));
  }
  return given(tx('Vorn wirkt nicht mehr Widerstand, als hinten schiebt. Vom Erdwiderstand E_ph zählt darum nur E_ph,k, höchstens der Schub H_dst'
      + `${coh > EPS ? ' − E_c' : ''}. Kräfte F aus der Momententabelle:`,
    `No more resistance acts in front than the thrust from behind. Only E_ph,k of the passive resistance E_ph therefore counts, at most the thrust H_dst${coh > EPS ? ' − E_c' : ''}. Forces F from the table of moments:`))
    + sum('H_{\\text{dst}}', lists.drive) + sum('E_{\\text{c}}', lists.coh) + sum('E_{\\text{ph}}', lists.pass) + limit + share;
}

// Grenze mit Lastfaktoren (ΣM_p < 0): H_d,dst mit den Faktoren von M_dst,d, E_ph,d = min(E_ph, H_d,dst), begrenzt f_ph = E_ph,d / E_ph
function designLimit(ctx, wall, passive) {
  const d = ctx.d;
  const t = wall.tipping;
  const v = { ...passive.design, gE: t.gammaE, gQ: t.gammaQ, gW: t.gammaW, favourable: Boolean(wall.surcharge && wall.surcharge.favourable) };
  const dd = driveDesign(v, d, DRIVE_SYM);
  const name = 'H_{d,\\text{dst}}';
  const [P, T] = [fixed(passive.EPass, d), fixed(passive.thrust, d)];
  const used = fixed(passive.used, d);
  return sk('M_stb', eq(plain(resultTex(name, `${dd.sym} = ${dd.mid}`, passive.thrust, d, 'kN/m', dd.calc)))) + cohesionRestNote(v)
    + sk('M_stb', eq(plain(resultTex(E_PHD, `\\min(E_{\\text{ph}},\\ ${name}) = \\min(${P},\\ ${T})`, passive.used, d, 'kN/m', Math.min(Number(P), Number(T))))))
    + (passive.limited ? sk('M_stb', eq(plain(resultTex('f_{\\text{ph}}', `\\dfrac{${E_PHD}}{E_{\\text{ph}}} = \\dfrac{${used}}{${P}}`, passive.factor, shareDigits(ctx), '', Number(used) / Number(P))))) : '');
}

function tippingStep(ctx, wall, sym) {
  const t = wall.tipping;
  const d = ctx.d;
  let body = note(tx(
    'Die Momentenwaage um die Kippachse: Die haltenden Momente (↻) müssen die kippenden (↺) auch mit den Teilsicherheitsbeiwerten übertreffen.',
    'The balance of moments about the overturning axis: the stabilising moments (↻) must exceed the overturning ones (↺), also with the partial factors.',
  ));
  body += given(`${escapeHtml(L('Teilsicherheitsbeiwerte (Eingabe):', 'Partial factors (input):'))} γ<sub>${escapeHtml(L('stabil', 'stab'))}</sub> = ${factorText(t.gammaStab)}, γ<sub>E</sub> = ${factorText(t.gammaE)}. `
    + escapeHtml(t.passive && t.passive.design ? '' // kippt er, zählt er ohne 0.7: steht bei tippingPassive
      : t.passive && t.passive.limited ? L(`Fest: höchstens ${factorText(WALL_GAMMA_E_INF)} auf dem Erdwiderstand.`, `Fixed: at most ${factorText(WALL_GAMMA_E_INF)} on the passive resistance.`)
      : L(`Fest: ${factorText(WALL_GAMMA_E_INF)} auf dem Erdwiderstand.`, `Fixed: ${factorText(WALL_GAMMA_E_INF)} on the passive resistance.`)));
  const dv = {
    total: t.driveRaw, earth: t.earthRaw, coh: t.cohesionRaw, surcharge: t.surchargeRaw, surchargeNet: t.surchargeNetRaw, water: t.waterRaw,
    gE: t.gammaE, gQ: t.gammaQ, gW: t.gammaW, favourable: Boolean(wall.surcharge && wall.surcharge.favourable),
  };
  body += fixedDriveFactors(dv);
  if (wall.axis && wall.axis.key === 'heelR') body += heelAxisHint();
  if (wall.moments && wall.moments.rows.some((r) => r.kind === 'uplift' && r.use === 'drive')) {
    body += note(tx('ΣM_w enthält das Moment des Wasserdrucks auf die Sohle U; es bekommt denselben Faktor wie der Wasserdruck.', 'ΣM_w contains the moment of the water pressure on the base U; it gets the same factor as the water pressure.'));
  }
  const dd = driveDesign(dv, d, { total: '\\Sigma M_{\\text{dst}}', E: '\\Sigma M_{\\text{E}}', c: '\\Sigma M_{\\text{c}}', q: '\\Sigma M_{\\text{q}}', w: '\\Sigma M_{\\text{w}}' });
  // mit Schubnocke zählt ΣM_p mit seinem Vorzeichen (Entscheid Prüfrunde 26-12), sonst nur, wenn es hält
  const withPassive = passiveCounts(t);
  const cut = passiveCut(t);
  const [fSym, fShown] = cut ? ['f_{\\text{ph}}', fixed(t.gammaPassive, shareDigits(ctx))] : [factorText(t.gammaPassive), factorText(t.gammaPassive)];
  const fWord = cut ? 'f_ph' : fShown;
  if (withPassive) body += tippingPassive(ctx, wall, t.passive);
  const parts = [`${sym.gStab} \\cdot \\Sigma M_{\\text{stb}}`];
  if (withPassive) parts.push(`${fSym} \\cdot \\Sigma M_{\\text{p}}`);
  const lift = t.lift || null; // anhebender Erddruck, der um diese Achse kippt
  const tV = wall.vertical ? eavSymbols(wall.vertical).tV : '';
  body += sk('F_K', eq(`F_K = \\dfrac{M_{\\text{stb},d}}{M_{\\text{dst},d}} = \\dfrac{${parts.join(' + ')}}{${dd.sym}${lift ? ' + M_{\\text{av},d}' : ''}} \\ge ${factorText(WALL_REQUIRED)}`));
  const stab = fixed(t.stabRaw, d);
  const pas = fixed(t.passiveRaw, d);
  let mid = `${factorText(t.gammaStab)} \\cdot ${stab}`;
  let calc = t.gammaStab * Number(stab);
  if (withPassive) {
    mid += ` + ${fShown} \\cdot ${Number(pas) < 0 ? `(${pas})` : pas}`;
    calc += Number(fShown) * Number(pas);
  }
  body += sk('M_stb', eq(plain(resultTex('M_{\\text{stb},d}', mid, t.MstabDesign, d, 'kNm/m', calc))));
  if (t.passiveSigned && t.passiveRaw < -EPS) {
    body += note(tx(
      `ΣM_p ist negativ: Mit der Schubnocke greift der Erdwiderstand ${t.passiveAboveRaw > EPS ? 'zum grösseren Teil' : 'ganz'} unter der Kippachse an und dreht die Mauer nach vorn. F_K enthält das – ${fWord} · ΣM_p mindert die haltenden Momente.`,
      `ΣM_p is negative: with the shear key ${t.passiveAboveRaw > EPS ? 'most of the' : 'all of the'} passive resistance acts below the overturning axis and turns the wall forwards. F_K includes this – ${fWord} · ΣM_p reduces the stabilising moments.`,
    ));
  } else if (t.passiveSigned && t.passiveBelowRaw < -EPS && t.passiveRaw > EPS) {
    body += note(tx(
      'Mit der Schubnocke enthält ΣM_p auch den Teil des Erdwiderstands unter der Kippachse (mit Minus); F_K rechnet mit dieser Summe.',
      'With the shear key ΣM_p also contains the part of the passive resistance below the overturning axis (with a minus); F_K uses this sum.',
    ));
  }
  if (dd.split) {
    const minus = [fixed(t.driveRaw, d)];
    const minusSym = ['\\Sigma M_{\\text{dst}}'];
    if (t.surchargeRaw > 0) { minus.push(fixed(t.surchargeRaw, d)); minusSym.push('\\Sigma M_{\\text{q}}'); }
    if (t.waterRaw > 0) { minus.push(fixed(t.waterRaw, d)); minusSym.push('\\Sigma M_{\\text{w}}'); }
    const eCalc = minus.reduce((s, v, i) => (i ? s - Number(v) : Number(v)), 0);
    const eMid = `${minusSym.join(' - ')} = ${minus.join(' - ')}`;
    const capped = eCalc < 0 && !(t.earthRaw < 0);
    body += sk('M_dst', eq(plain(resultTex('\\Sigma M_{\\text{E}}', capped ? `\\max(0,\\ ${eMid})` : eMid, t.earthRaw, d, 'kNm/m', capped ? 0 : eCalc))));
    const weightsDrive = wall.moments && wall.moments.rows.some((r) => r.use === 'drive' && r.kind !== 'pressure' && r.kind !== 'uplift');
    body += note(weightsDrive
      ? tx('ΣM_E: kippende Gewichte (sie liegen vor der Kippachse) und Erddruck aus dem Boden; beide bekommen γ_E.', 'ΣM_E: overturning weights (they lie in front of the overturning axis) and earth pressure from the soil; both get γ_E.')
      : tx('ΣM_E: Erddruck aus dem Boden (ohne Auflast und Wasser).', 'ΣM_E: earth pressure from the soil (without surcharge and water).'));
  }
  if (lift) {
    const S = eavSymbols(wall.vertical);
    const turns = lift.sum > 0; // kippt schon ohne Faktoren
    body += given(`${turns ? tx(`${tV} hebt die Mauer an und kippt sie dabei. M_av steht im`, `${tV} lifts the wall and overturns it. M_av is given in the`)
      : tx(`${tV} hebt die Mauer an. Ohne Faktoren hält M_av um diese Kippachse noch, mit den Lastfaktoren kippt es. M_av steht im`, `${tV} lifts the wall. Without factors M_av still stabilises about this overturning axis, with the load factors it overturns. M_av is given in the`)} ${STEP_LIFT()}. ${tx('Jeder Teil bekommt denselben Faktor wie seine waagrechte Kraft.', 'Each part gets the same factor as its horizontal force.')}`);
    body += liftLine(ctx, wall, 'M_{\\text{av},d}', lift, S.moment, 'kNm/m', 'E_av');
  }
  if (t.liftNone) {
    body += given(`${tx(`${tV} hebt die Mauer an und kippt sie dabei. M_av steht im`, `${tV} lifts the wall and overturns it. M_av is given in the`)} ${STEP_LIFT()}. ${tx('Jeder Teil bekommt denselben Faktor wie seine waagrechte Kraft.', 'Each part gets the same factor as its horizontal force.')}`);
    body += liftLine(ctx, wall, 'M_{\\text{av},d}', t.liftNone, eavSymbols(wall.vertical).moment, 'kNm/m', 'M_dst');
    body += note(tx(`Mit den Lastfaktoren überwiegt der haltende Teil: Es bleibt kein kippendes Moment. ${tV} ist beim Kippen darum nicht angesetzt.`, `With the load factors the stabilising part prevails: no overturning moment remains. ${tV} is therefore not used for overturning.`));
  }
  const liftShown = lift ? fixed(lift.design, d) : '';
  body += sk('M_dst', eq(plain(resultTex('M_{\\text{dst},d}', `${dd.mid}${lift ? ` + ${liftShown}` : ''}`, t.MdriveDesign, d, 'kNm/m', dd.calc + (lift ? Number(liftShown) : 0)))));
  if (!lift && !t.liftNone && wall.vertical && wall.vertical.lift) {
    body += note(tx(`${tV} hebt die Mauer an, dreht sie aber um diese Kippachse nicht nach vorn. Beim Kippen ist er darum nicht angesetzt.`, `${tV} lifts the wall but does not turn it forwards about this overturning axis. It is therefore not used for overturning.`));
  }
  body += cohesionRestNote(dv);
  if (t.noDrive) {
    body += sk('F_K', res(`F_K = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`), true);
    body += note(tx('Kein Moment kippt die Mauer: Kippen ist erfüllt.', 'No moment overturns the wall: overturning is satisfied.'));
  } else {
    const digits = safetyDigits(t.S, t.ok, ctx.mid);
    const a = fixed(t.MstabDesign, d);
    const b = fixed(t.MdriveDesign, d);
    if (t.noStab) {
      // kein haltendes Moment übrig: keine negative Sicherheit (A32R1)
      body += sk('F_K', res(`M_{\\text{stb},d} = ${a} \\le 0 \\;\\Rightarrow\\; F_K = ${underlined(fixed(0, digits))} < ${factorText(WALL_REQUIRED)}${checkMark(false)}`), false);
      body += note(tx('Der Erdwiderstand unter der Kippachse zehrt alle haltenden Momente auf: Es bleibt kein haltendes Moment, Kippen ist nicht erfüllt.', 'The passive resistance below the overturning axis uses up all stabilising moments: no stabilising moment remains, overturning is not satisfied.'));
    } else body += sk('F_K', res(`${resultTex('F_K', `\\dfrac{M_{\\text{stb},d}}{M_{\\text{dst},d}} = \\dfrac{${a}}{${b}}`, t.S, digits, '', Number(a) / Number(b))} ${t.ok ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(t.ok)}`), t.ok);
    if (!t.noStab) body += note(t.ok
      ? tx('Die haltenden Momente überwiegen: Kippen ist erfüllt.', 'The stabilising moments prevail: overturning is satisfied.')
      : tx('Die kippenden Momente überwiegen: Kippen ist nicht erfüllt.', 'The overturning moments prevail: overturning is not satisfied.'));
  }
  if (lift && t.MdriveDesign - lift.design > EPS && !t.noStab) {
    body += compareEavNote(ctx, tV, 'F_K', t.MstabDesign / (t.MdriveDesign - lift.design), t.S);
  }
  body += indexNote('', 'F_K: safety against overturning (K from German “Kippen”).');
  if (minPressureLayers(wall).length) {
    body += note(tx('Der Antrieb enthält den Mindesterddruck (siehe Erddruck-Anteile).', 'The driving moment contains the minimum earth pressure (see earth pressure components).'));
  }
  if (ctx.explain) {
    body += why(tx('Warum die Faktoren?', 'Why the factors?'), [
      tx(`Haltende Momente werden abgemindert (× ${factorText(t.gammaStab)}), kippende erhöht (Erddruck aus dem Boden × ${factorText(t.gammaE)}). ${t.passive && t.passive.design
        ? `Ein haltender Erdwiderstand zählt nur zu ${factorText(WALL_GAMMA_E_INF)}, weil er sich erst bei einer Bewegung der Mauer voll aufbaut. Hier kippt er die Mauer: Vorsichtig ist dann der grössere Wert, also ohne diesen Faktor und höchstens der Schub von hinten mit Lastfaktoren.`
        : `Der Erdwiderstand zählt nur zu ${factorText(WALL_GAMMA_E_INF)}, weil er sich erst bei einer Bewegung der Mauer voll aufbaut, und nie mit mehr als dem Schub von hinten.`} Ist F_K ≥ 1.0, hält die Mauer auch mit diesen Faktoren.`,
        `Stabilising moments are reduced (× ${factorText(t.gammaStab)}), overturning ones increased (earth pressure from the soil × ${factorText(t.gammaE)}). ${t.passive && t.passive.design
          ? `A stabilising passive resistance counts only ${factorText(WALL_GAMMA_E_INF)}, because it only fully develops when the wall moves. Here it overturns the wall: the larger value is then the cautious one, so without this factor and at most the thrust from behind with load factors.`
          : `The passive resistance counts only ${factorText(WALL_GAMMA_E_INF)}, because it only fully develops when the wall moves, and never with more than the thrust from behind.`} If F_K ≥ 1.0, the wall holds even with these factors.`),
    ]);
  }
  addStep(ctx, L('Kippen', 'Overturning'), body);
  sketchLast(ctx, 'tipping', { wall, model: ctx.model, decimals: d });
}

// Haltende Kraft im charakteristischen H_k (Gleiten in der geneigten Sohle, Sohldruck): Kohäsion hinter der Mauer und der
// Erdwiderstand mit seinem festen Faktor 0.7, höchstens aber bis H_k = 0 (E_ph,k aus passiveLimit; Entscheide 26.12.2026)
function holdingLine(ctx, coh, passive, hold) {
  const f = factorText(WALL_GAMMA_E_INF);
  const pass = passive.EPass;
  const [c, p] = [fixed(coh, ctx.d), fixed(passive.limited ? passive.used : pass, ctx.d)];
  const names = [...(coh > EPS ? ['E_{\\text{c}}'] : []), ...(pass > EPS ? [passive.limited ? E_PHK : `${f} \\cdot E_{\\text{ph}}`] : [])];
  const values = [...(coh > EPS ? [c] : []), ...(pass > EPS ? [passive.limited ? p : `${f} \\cdot ${p}`] : [])];
  const single = passive.limited && values.length === 1; // „H_stb = E_ph,k = 23.25“, die Zahl nicht zweimal
  return sk('N', eq(plain(resultTex('H_{\\text{stb}}', `${names.join(' + ')}${single ? '' : ` = ${values.join(' + ')}`}`, hold, ctx.d, 'kN/m', (coh > EPS ? Number(c) : 0) + (pass > EPS ? (passive.limited ? 1 : WALL_GAMMA_E_INF) * Number(p) : 0)))));
}
const holdingWords = (s) => {
  const f = factorText(WALL_GAMMA_E_INF);
  const cut = s.passiveK.limited;
  return [[s.ECoh > EPS ? 'Kohäsion' : '', s.EPass > EPS ? (cut ? 'Erdwiderstand E_ph,k' : `${f} · Erdwiderstand`) : ''], [s.ECoh > EPS ? 'cohesion' : '', s.EPass > EPS ? (cut ? 'passive resistance E_ph,k' : `${f} · passive resistance`) : '']].map((list) => list.filter(Boolean).join(', '));
};
// Erdwiderstand in H_k und M_H: 0.7·E_ph, aber nicht mehr als der Schub von hinten (H_k ≥ 0, Entscheid 26.12.2026). passive:
// passiveShare aus retaining-wall.js; drive, fromQ, coh: H_dst, der Teil aus q, der ohne q wegfällt (sonst 0), und E_c
const E_PHK = 'E_{\\text{ph,k}}';
const E_PHD = 'E_{\\text{ph,d}}'; // Kippen mit ΣM_p < 0: Grenze mit Lastfaktoren
const shareDigits = (ctx) => Math.max(3, ctx.d + 2);
function passiveLimit(ctx, passive, { drive, fromQ = 0, coh = 0, id = 'N', share = true }) {
  const d = ctx.d;
  const f = factorText(WALL_GAMMA_E_INF);
  const P = fixed(passive.EPass, d);
  const parts = [['H_{\\text{dst}}', drive], ...(fromQ > EPS ? [['E_{\\text{aq}}', fromQ]] : []), ...(coh > EPS ? [['E_{\\text{c}}', coh]] : [])];
  const sym = parts.map(([name]) => name).join(' - ');
  const num = parts.map(([, value]) => fixed(value, d)).join(' - ');
  const thrust = parts.reduce((sum, [, value], i) => sum + (i ? -1 : 1) * Number(fixed(value, d)), 0);
  const full = WALL_GAMMA_E_INF * Number(P);
  if (!passive.limited) {
    const [a, b] = [fixed(WALL_GAMMA_E_INF * passive.EPass, d), fixed(passive.thrust, d)];
    return sk(id, eq(`${f} \\cdot E_{\\text{ph}} = ${f} \\cdot ${P} ${relation(full, a)} ${a} \\le ${sym}${parts.length > 1 ? ` = ${num} ${relation(thrust, b)} ${b}` : ` = ${b}`}${unit('kN/m')}`));
  }
  const used = fixed(passive.used, d);
  return sk(id, eq(plain(resultTex(E_PHK, `\\min(${f} \\cdot E_{\\text{ph}},\\ ${sym}) = \\min(${f} \\cdot ${P},\\ ${num})`, passive.used, d, 'kN/m', Math.min(full, thrust)))))
    + (share ? sk(id, eq(plain(resultTex('f_{\\text{ph}}', `\\dfrac{${E_PHK}}{E_{\\text{ph}}} = \\dfrac{${used}}{${P}}`, passive.factor, shareDigits(ctx), '', Number(used) / Number(P))))) : '');
}

// „Zum Vergleich: Ohne E_av wäre …“; bleibt der gezeigte Wert gleich, steht das statt zweimal derselben Zahl
function compareEavNote(ctx, tV, name, without, used) {
  const show = (x) => fixed(x, safetyDigits(x, x >= WALL_REQUIRED, ctx.mid));
  return note(show(without) === show(used)
    ? tx(`${tV} ändert ${name} hier fast nicht: Mit den gezeigten Stellen bleibt der Wert gleich.`, `${tV} hardly changes ${name} here: with the digits shown the value stays the same.`)
    : tx(`Zum Vergleich: Ohne ${tV} wäre ${name} = ${show(without)}.`, `For comparison: without ${tV}, ${name} would be ${show(without)}.`));
}

// Vergleich beim Gleiten: F_G ohne E_av (bei mehreren Fugen der kleinste Wert, darum erst nach dem Vergleich der Fugen)
function withoutEavNote(ctx, wall) {
  const s = wall.sliding;
  if (!s.lift || !(s.Fwithout < 1e6)) return '';
  return compareEavNote(ctx, eavSymbols(wall.vertical).tV, 'F_G', s.Fwithout, s.level ? s.Fgoverning : s.F);
}

function slidingStep(ctx, wall, sym) {
  const s = wall.sliding;
  const d = ctx.d;
  const m = ctx.mid;
  const inclined = Boolean(s.inclined);
  const g = wall.geometry;
  const aS = inclined ? plainNum(s.soleAngle) : '';
  const rad = inclined ? (s.soleAngle * Math.PI) / 180 : 0;
  // Sohlwasserdruck U (mindert die Normalkraft, × γ_U); Gleiten in der Sohle allein (mit Schubnocke: soleOk)
  const U = finite(s.U) && s.U > 0 ? s.U : 0;
  const withU = U > 0;
  const okSole = typeof s.soleOk === 'boolean' ? s.soleOk : s.ok;
  const cw = s.cohesionWidth || null;
  let body = note(inclined
    ? tx(
      'Die Sohle ist geneigt (Ferse tiefer). Gleiten wird in dieser schiefen Fuge nachgewiesen: Die lotrechte Last und die waagrechte Kraft werden zerlegt in N′ senkrecht zur Fuge (mit H_k ohne Faktoren) und T_d in der Fuge (mit H_d). Der Widerstand R_d (Reibung aus N′) muss T_d übertreffen.',
      'The base is inclined (heel lower). Sliding is checked in this inclined joint: the vertical load and the horizontal force are resolved into N′ normal to the joint (with H_k without factors) and T_d along the joint (with H_d). The resistance R_d (friction from N′) must exceed T_d.',
    )
    : tx(
      'In der Sohlfuge: Der Widerstand R_d (Reibung aus der Normalkraft) muss den Schub H_d übertreffen.',
      'In the base: the resistance R_d (friction from the normal force) must exceed the thrust H_d.',
    ));
  // eigenes Profil vor der Mauer: Gleiche Schichtnummern haben dort andere Werte
  const own = (ctx.model && Array.isArray(ctx.model.layers) ? ctx.model.layers : []).some((l) => l && l.side === 'passive');
  body += given(`${escapeHtml(L('Sohle in Schicht', 'Base in layer'))} ${s.sole.nr}${own ? ` ${escapeHtml(L('(hinter der Mauer)', '(behind the wall)'))}` : ''}: φ = ${plainNum(s.sole.phi)}°, c = ${plainNum(s.sole.c)} kN/m²; `
    + `γ<sub>φ</sub> = ${factorText(s.gammaPhi)}${s.cohesionUsed ? `, γ<sub>c</sub> = ${factorText(s.gammaC)}` : ''}, γ<sub>E</sub> = ${factorText(s.gammaE)}.`);
  const dv = slidingDrive(s, wall);
  // 0.8 ist der Lastfaktor γ_G,stb auf der Eigenlast (Entscheid Prüfrunde 26-12), kein Faktor auf der Reibung
  const gG = finite(s.gammaG) ? s.gammaG : 0.8;
  body += given(tx(`Fester Faktor: γ_G,stb = ${factorText(gG)} auf der Eigenlast (Gleiten).`, `Fixed factor: γ_G,stb = ${factorText(gG)} on the self-weight (sliding).`));
  body += fixedDriveFactors(dv, wall.tipping);
  if (withU) body += given(tx(`Wasserdruck auf die Sohle U × γ_U = ${factorText(s.gammaU)} (ungünstig: er mindert die Normalkraft).`, `Water pressure on the base U × γ_U = ${factorText(s.gammaU)} (unfavourable: it reduces the normal force).`));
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
  const vSym = inclined ? 'V' : 'N';
  body += sk(vSym, eq(plain(nVals.length > 1 ? resultTex(vSym, `${nTerms.join(' + ')} = ${nSum.tex}`, s.N, d, 'kN/m', nSum.calc) : resultTex(vSym, nTerms[0], s.N, d, 'kN/m', s.N))));
  if (wall.surcharge && wall.surcharge.G > 0 && !(s.Nsurcharge > 0)) {
    body += note(tx('Die veränderliche Auflast gibt keine Reibung (sie kann fehlen).', 'The variable surcharge gives no friction (it may be absent).'));
  }
  // Eigenlast mit γ_G,stb: N_d = γ_G,stb·N (geneigte Sohle: V_d = γ_G,stb·V); mit den gezeigten Zahlen nachrechenbar
  const vdSym = `${vSym}_d`;
  const vShown = fixed(s.N, d);
  const vdValue = finite(s.Nd) ? s.Nd : gG * s.N;
  body += sk(vSym, eq(plain(resultTex(vdSym, `\\gamma_{G,\\text{stb}} \\cdot ${vSym} = ${factorText(gG)} \\cdot ${vShown}`, vdValue, d, 'kN/m', gG * Number(vShown)))));
  body += note(inclined || withU
    ? tx(
      `γ_G,stb = ${factorText(gG)} wirkt auf jedes Gewicht (Beton, Boden${s.Nsurcharge > 0 ? ', ständige Auflast' : ''}) – ${inclined ? `auch auf den Anteil ${vdSym}·sin α_s in der Fuge. ` : ''}${withU ? `${inclined ? 'Der' : 'der'} Wasserdruck U hat seinen eigenen Faktor γ_U; ` : ''}${inclined ? 'H_k bleibt charakteristisch.' : 'γ_G,stb wirkt nicht auf U.'}`,
      `γ_G,stb = ${factorText(gG)} acts on every weight (concrete, soil${s.Nsurcharge > 0 ? ', permanent surcharge' : ''}) – ${inclined ? `also on the component ${vdSym}·sin α_s along the joint. ` : ''}${withU ? `${inclined ? 'The' : 'the'} water pressure U has its own factor γ_U; ` : ''}${inclined ? 'H_k stays characteristic.' : 'γ_G,stb does not act on U.'}`,
    )
    : tx(
      `γ_G,stb = ${factorText(gG)} wirkt auf jedes Gewicht (Beton, Boden${s.Nsurcharge > 0 ? ', ständige Auflast' : ''}): Beim Gleiten hält das Gewicht, darum zählt es abgemindert.`,
      `γ_G,stb = ${factorText(gG)} acts on every weight (concrete, soil${s.Nsurcharge > 0 ? ', permanent surcharge' : ''}): for sliding the weight holds, so it counts reduced.`,
    ));
  // Anhebender Erddruck (Entscheid 28.12.2026): E_av,d mindert die Kraft auf die Sohle
  const lift = s.lift && s.lift.design > 0 ? s.lift : null;
  const tV = wall.vertical ? eavSymbols(wall.vertical).tV : '';
  const liftT = lift ? fixed(lift.design, d) : '';
  if (lift) {
    body += given(`${tx(`${tV} hebt die Mauer an: Der Wert aus dem`, `${tV} lifts the wall: the value from the`)} ${STEP_LIFT()} ${tx('mindert die Kraft auf die Sohle. Jeder Teil bekommt denselben Faktor wie seine waagrechte Kraft.', 'reduces the force on the base. Each part gets the same factor as its horizontal force.')}`);
    body += liftLine(ctx, wall, 'E_{\\text{av},d}', lift, eavSymbols(wall.vertical).force, 'kN/m', vSym);
    if (inclined) body += sk('V', eq(plain(resultTex("V'_d", `V_d - E_{\\text{av},d} = ${fixed(vdValue, d)} - ${liftT}`, s.Nred, d, 'kN/m', Number(fixed(vdValue, d)) - Number(liftT)))));
  } else if (s.lift || s.liftNone) {
    body += given(tx(`${tV} hebt die Mauer an. Jeder Teil bekommt denselben Faktor wie seine waagrechte Kraft.`, `${tV} lifts the wall. Each part gets the same factor as its horizontal force.`));
    body += liftLine(ctx, wall, 'E_{\\text{av},d}', s.lift || s.liftNone, eavSymbols(wall.vertical).force, 'kN/m', vSym);
    const byWidth = Boolean(s.lift && s.cohesionWidth && !s.cohesionWidth.full);
    const byLevel = Boolean(s.level && s.level.lift && s.level.lift.design > 0);
    const joint = s.level && s.level.atHeel ? L('Unterkante Ferse', 'heel underside') : L('Unterkante Nocke', 'key underside');
    const where = [byWidth ? L('ohne Faktoren für die gedrückte Breite b_c', 'without factors for the compressed width b_c') : '', byLevel ? L(`in der waagrechten Fuge (${joint})`, `in the horizontal joint (${joint})`) : ''].filter(Boolean);
    body += note(s.lift && where.length
      ? tx(`Mit den Lastfaktoren bleibt in der Sohle keine anhebende Kraft übrig. ${tV} zählt hier nur ${where.join(' und ')}.`, `With the load factors no uplifting force remains in the base. ${tV} only counts ${where.join(' and ')} here.`)
      : tx(`Mit den Lastfaktoren bleibt keine anhebende Kraft übrig. ${tV} ist beim Gleiten darum nicht angesetzt.`, `With the load factors no uplifting force remains. ${tV} is therefore not used for sliding.`));
  } else if (wall.vertical && wall.vertical.lift) {
    body += note(tx(`${tV} hebt die Mauer an, macht F_G hier aber nicht kleiner. Beim Gleiten ist er darum nicht angesetzt.`, `${tV} lifts the wall but does not make F_G smaller here. It is therefore not used for sliding.`));
  }
  // Horizontale Kräfte
  const driving = wall.pressures.filter((p) => !p.resisting);
  const cohesion = wall.pressures.filter((p) => p.type === 'cohesion' && p.side === 'active');
  const passive = wall.pressures.filter((p) => p.resisting && !(p.type === 'cohesion' && p.side === 'active'));
  const sumOf = (lhs, list, value, id) => {
    let line;
    if (!list.length) line = `${lhs} = 0`;
    else if (list.length === 1) line = `${lhs} = ${fixed(value, d)}${unit('kN/m')}`;
    else {
      const sl = sumLine(list.map((p) => Math.abs(p.F)), d);
      line = `${lhs} = ${sl.tex} ${relation(sl.calc, fixed(value, d))} ${fixed(value, d)}${unit('kN/m')}`;
    }
    return sk(id, eq(line));
  };
  // eigenes Zeichen: die Summe enthält den Wasserdruck und ist nicht Σ E_ah der Erddruck-Tabelle (Prüfrunde 3, M1)
  body += sumOf('H_{\\text{dst}}', driving, s.EAct, 'H_d');
  if (s.ESurcharge > 0) body += sumOf('E_{\\text{aq}}', driving.filter((p) => p.type === 'surcharge'), s.ESurcharge, 'H_d');
  if (s.EWater > 0) body += sumOf('E_{\\text{w}}', driving.filter((p) => p.side === 'water'), s.EWater, 'H_d');
  if (s.ESurcharge > 0 || s.EWater > 0) {
    const minus = [fixed(s.EAct, d)];
    const minusSym = ['H_{\\text{dst}}'];
    if (s.ESurcharge > 0) { minus.push(fixed(s.ESurcharge, d)); minusSym.push('E_{\\text{aq}}'); }
    if (s.EWater > 0) { minus.push(fixed(s.EWater, d)); minusSym.push('E_{\\text{w}}'); }
    const eCalc = minus.reduce((acc, v, i) => (i ? acc - Number(v) : Number(v)), 0);
    body += sk('H_d', eq(`H_{\\text{E}} = ${minusSym.join(' - ')} = ${minus.join(' - ')} ${relation(eCalc, fixed(s.EEarth, d))} ${fixed(s.EEarth, d)}${unit('kN/m')}`));
  }
  if (s.ECoh > 0) body += sumOf('E_{\\text{c}}', cohesion, s.ECoh, 'H_d');
  if (s.EPass > 0) body += sumOf('E_{\\text{ph}}', passive, s.EPass, 'E_ph');
  if (s.EPass > 0 && g.key) {
    body += note(tx(
      'Schubnocke: Der Erdwiderstand E_ph reicht bis zur Unterkante der Nocke (Tiefe T_N aus Schritt 1).',
      'Shear key: the passive resistance E_ph reaches down to the underside of the key (depth T_N from step 1).',
    ));
  }
  if (wall.pressures.some((p) => p.side === 'water' && !p.resisting)) {
    body += note(`H<sub>dst</sub>${escapeHtml(s.ECoh > 0
      ? L(': alle treibenden Anteile aus der Momententabelle, mit dem Wasserdruck und vor dem Abzug der Kohäsion.', ': all destabilising components from the table of moments, including the water pressure and before deducting cohesion.')
      : L(': alle treibenden Anteile aus der Momententabelle, mit dem Wasserdruck.', ': all destabilising components from the table of moments, including the water pressure.'))}`);
  } else if (s.ECoh > 0) {
    body += note(`H<sub>dst</sub>${escapeHtml(L(': alle treibenden Anteile aus der Momententabelle, vor dem Abzug der Kohäsion.', ': all destabilising components from the table of moments, before deducting cohesion.'))}`);
  } else {
    body += note(tx('H_dst: alle treibenden Erddruck-Anteile aus der Momententabelle.', 'H_dst: all destabilising earth pressure components from the table of moments.'));
  }
  // Kohäsion nur auf der überdrückten Breite (Entscheid 08.12.2026): Lage der Resultierenden aus den Lasten des Gleitens
  const bSym = inclined ? "b'" : 'b';
  const cohesionBlock = () => {
    // ohne Kohäsion in der Sohle nur, wenn eine Fuge darunter b_c braucht (Boden dort mit c, Sohle klafft)
    const forJoint = !(s.sole.c > 0);
    const inLevel = Boolean(s.level && s.level.layer.c > 0);
    const inDeep = Boolean(s.deep && !s.deep.skipped && s.deep.layer.c > 0);
    if (!cw || !s.cohesionUsed || (forJoint && (cw.full || !(inLevel || inDeep)))) return '';
    const m3 = ctx.m3;
    const [needDe, needEn] = inLevel && inDeep ? ['brauchen erst die beiden Fugen darunter', 'the two sliding surfaces below']
      : inDeep ? ['braucht erst die tiefere Fuge darunter', 'the deeper sliding surface below'] : ['braucht erst die waagrechte Fuge darunter', 'the horizontal surface below'];
    let out = forJoint ? note(tx(`Die Schicht in der Sohle hat keine Kohäsion. Die gedrückte Breite b_c ${needDe}.`, `The layer at the base has no cohesion. The compressed width b_c is only needed for ${needEn}.`)) : '';
    const half = fixed(cw.b / 2, m3);
    const xSym = inclined ? "x'_{R,\\text{G}}" : 'x_{R,\\text{G}}';
    const eSym = 'e_{\\text{G}}';
    const noQ = Boolean(wall.surcharge && wall.surcharge.G > 0 && !(s.Nsurcharge > 0));
    // M_G und N_k aus den Lasten des Gleitens, dann Lage und Ausmitte der Resultierenden
    const position = () => {
      const [Mt, Nt] = [fixed(cw.M, d), fixed(cw.N, d)];
      let lines = '';
      if (finite(cw.Mv) && finite(cw.Mh)) {
        const [mv, mh, mu] = [fixed(cw.Mv, d), fixed(Math.abs(cw.Mh), d), fixed(cw.MU || 0, d)];
        const water = cw.MU > 0;
        const av = finite(cw.Mav) ? signedPart(eavAtToe(wall), cw.Mav, d) : { tex: '', num: '', calc: 0 };
        lines += sk('R_d', eq(plain(resultTex('M_{\\text{G}}', `${noQ ? 'M_{\\text{V,G}}' : 'M_V'} + M_H${water ? ' - M_U' : ''}${av.tex} = ${mv} ${cw.Mh < 0 ? '-' : '+'} ${mh}${water ? ` - ${mu}` : ''}${av.num}`, cw.M, d, 'kNm/m', Number(mv) + (cw.Mh < 0 ? -1 : 1) * Number(mh) - (water ? Number(mu) : 0) + av.calc))));
      }
      // mit anhebendem Erddruck: V − |E_av|, ohne Faktoren
      const up = finite(cw.Vav) ? signedPart(eavSymbols(wall.vertical).V, cw.Vav, d) : null;
      const Vk = up ? { tex: `(V${up.tex})`, num: (v) => `(${v}${up.num})`, calc: up.calc } : { tex: 'V', num: (v) => v, calc: 0 };
      if (inclined) {
        const [v, h] = [fixed(s.N, d), fixed(finite(s.Hk) ? s.Hk : 0, d)];
        const aS = plainNum(g.soleAngle);
        lines += sk('R_d', eq(plain(resultTex('N_k', `${Vk.tex} \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s${withU ? ' - U' : ''} = ${Vk.num(v)} \\cdot \\cos ${aS}^{\\circ} + ${Number(h) < 0 ? `(${h})` : h} \\cdot \\sin ${aS}^{\\circ}${withU ? ` - ${fixed(U, d)}` : ''}`, cw.N, d, 'kN/m', (Number(v) + Vk.calc) * Math.cos((g.soleAngle * Math.PI) / 180) + Number(h) * Math.sin((g.soleAngle * Math.PI) / 180) - (withU ? Number(fixed(U, d)) : 0)))));
      } else if (withU || up) lines += sk('R_d', eq(plain(resultTex('N_k', `N${up ? up.tex : ''}${withU ? ' - U' : ''} = ${fixed(s.N, d)}${up ? up.num : ''}${withU ? ` - ${fixed(U, d)}` : ''}`, cw.N, d, 'kN/m', Number(fixed(s.N, d)) + (up ? up.calc : 0) - (withU ? Number(fixed(U, d)) : 0)))));
      lines += sk('R_d', eq(plain(resultTex(xSym, `\\dfrac{M_{\\text{G}}}{${inclined || withU || up ? 'N_k' : 'N'}} = \\dfrac{${Mt}}{${Nt}}`, cw.xR, m3, 'm', Number(Mt) / Number(Nt)))));
      lines += given(tx(
        `Index G: Lasten wie beim Gleiten, ohne Faktoren. ${noQ ? 'M_V,G' : 'M_V'}: Gewichte${noQ ? ' ohne die veränderliche Auflast' : ''} mal x, M_H: Erddruck-Anteile${noQ ? ' (auch aus q)' : ''} mal y – beide um die Spornspitze${noQ ? '. Gerechnet sind sie im Schritt „Sohldruck“: M_V,G ist dort M_V im Fall ohne q, M_H steht beim Fall mit q.' : ', gerechnet im Schritt „Sohldruck“.'}`,
        `Index G: loads as for sliding, without factors. ${noQ ? 'M_V,G' : 'M_V'}: weights${noQ ? ' without the variable surcharge' : ''} times x, M_H: earth pressure components${noQ ? ' (including those from q)' : ''} times y – both about the toe tip${noQ ? '. They are calculated in the step “Base pressure”: M_V,G is M_V there in the case without q, M_H is in the case with q.' : ', calculated in the step “Base pressure”.'}`,
      ));
      const xR = fixed(cw.xR, m3);
      return lines + sk('R_d', eq(plain(resultTex(eSym, `\\left|\\dfrac{${bSym}}{2} - ${xSym}\\right| = \\left|${half} - ${Number(xR) < 0 ? `(${xR})` : xR}\\right|`, cw.e, m3, 'm', Math.abs(Number(half) - Number(xR))))));
    };
    if (cw.full && finite(cw.e)) {
      const shownE = verdictTexts(cw.e, cw.kern, true, m3, 'le');
      out += position();
      out += sk('R_d', eq(`${eSym} = ${shownE.value} \\le \\dfrac{${bSym}}{6} = ${shownE.limit}${unit('m')}`));
      out += note(tx(
        'Kohäsion wirkt nur, wo die Sohle gedrückt ist. Die Resultierende der Lasten beim Gleiten (charakteristisch, wie beim Sohldruck berechnet) liegt im Kern: Die ganze Sohle ist gedrückt.',
        'Cohesion only acts where the base is in compression. The resultant of the loads for sliding (characteristic, calculated as for the base pressure) lies within the kern: the whole base is in compression.',
      ));
    } else if (finite(cw.e)) {
      const e = fixed(cw.e, m3);
      out += note(tx(
        'Kohäsion wirkt nur, wo die Sohle gedrückt ist. Die Resultierende der Lasten beim Gleiten (charakteristisch, wie beim Sohldruck berechnet) liegt ausserhalb des Kerns: Die Fuge klafft, c zählt nur auf der gedrückten Breite b_c.',
        'Cohesion only acts where the base is in compression. The resultant of the loads for sliding (characteristic, calculated as for the base pressure) lies outside the kern: the joint opens, c counts only on the compressed width b_c.',
      ));
      out += position();
      const shownE = verdictTexts(cw.e, cw.kern, false, m3, 'le');
      out += sk('R_d', eq(`${eSym} = ${shownE.value} > \\dfrac{${bSym}}{6} = ${shownE.limit}${unit('m')}`));
      out += sk('R_d', eq(plain(resultTex('b_c', Number(half) < Number(e)
        ? `\\max\\left(0,\\ 3 \\cdot \\left(\\dfrac{${bSym}}{2} - ${eSym}\\right)\\right) = \\max(0,\\ 3 \\cdot (${half} - ${e}))`
        : `3 \\cdot \\left(\\dfrac{${bSym}}{2} - ${eSym}\\right) = 3 \\cdot (${half} - ${e})`, cw.L, m3, 'm', Math.max(0, 3 * (Number(half) - Number(e)))))));
    } else {
      out += note(tx('Kohäsion wirkt nur, wo die Sohle gedrückt ist; hier bleibt keine gedrückte Breite (b_c = 0).', 'Cohesion only acts where the base is in compression; here no compressed width remains (b_c = 0).'));
    }
    return out;
  };
  // Widerstand (geneigte Sohle bzw. mit U: aus N′; steht dort nach der Zerlegung bzw. nach dem Abzug von U; sonst aus
  // N_d = γ_G,stb·N). Kein Faktor auf der Reibung: 0.8 steckt als γ_G,stb schon in N_d bzw. N′.
  const nSymR = inclined || withU || lift ? "N'" : 'N_d';
  const resistance = () => {
    const N = fixed(inclined || withU || lift ? s.Nnormal : vdValue, d);
    const phi = plainNum(s.sole.phi);
    let mid = `${N} \\cdot \\dfrac{\\tan ${phi}^{\\circ}}{${factorText(s.gammaPhi)}}`;
    let calc = Number(N) * (Math.tan((s.sole.phi * Math.PI) / 180) / s.gammaPhi);
    let symR = `${nSymR} \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}`;
    let out = cohesionBlock();
    if (s.Rcohesion > 0) {
      const gaping = Boolean(cw && !cw.full);
      const width = gaping ? cw.L : s.L;
      const b = fixed(width, inclined || gaping ? ctx.m3 : inputDigits([width], m));
      mid += ` + \\dfrac{${plainNum(s.sole.c)}}{${factorText(s.gammaC)}} \\cdot ${b}`;
      calc += (s.sole.c / s.gammaC) * Number(b);
      symR += ` + \\dfrac{c}{\\gamma_c} \\cdot ${gaping ? 'b_c' : bSym}`;
    }
    out += sk('R_d', eq(plain(resultTex('R_d', `${symR} = ${mid}`, s.numerator, d, 'kN/m', calc))));
    if (!s.cohesionUsed && s.sole.c > 0) {
      out += note(tx(
        'Die Kohäsion in der Sohle ist nicht angesetzt (Haken „Kohäsion in der Sohle beim Gleiten ansetzen“ aus): Der Widerstand kommt nur aus der Reibung.',
        'The cohesion in the base is not used (option “Use cohesion in the base for sliding” off): the resistance comes from friction only.',
      ));
    }
    return out;
  };
  // ebene Sohle mit U bzw. anhebendem Erddruck: N′ = N_d − E_av,d − γ_U·U
  if (!inclined && (withU || lift)) {
    const N = fixed(vdValue, d);
    const Ut = fixed(U, d);
    const raw = Number(N) - (lift ? Number(liftT) : 0) - (withU ? s.gammaU * Number(Ut) : 0);
    const mid = `N_d${lift ? ' - E_{\\text{av},d}' : ''}${withU ? ' - \\gamma_U \\cdot U' : ''} = ${N}${lift ? ` - ${liftT}` : ''}${withU ? ` - ${factorText(s.gammaU)} \\cdot ${Ut}` : ''}`;
    body += sk('N', eq(plain(resultTex("N'", raw < 0 ? `\\max(0,\\ ${mid})` : mid, s.Nnormal, d, 'kN/m', Math.max(0, raw)))));
  }
  if (!inclined) body += resistance();
  // Einwirkung
  const ep = fixed(s.EPass, d);
  const dd = driveDesign(dv, d, DRIVE_SYM);
  let symH = dd.sym;
  let hMid = dd.mid;
  let hCalc = dd.calc;
  if (s.EPass > 0) {
    symH += ` - ${factorText(s.gammaEInf)} \\cdot E_{\\text{ph}}`;
    hMid += ` - ${factorText(s.gammaEInf)} \\cdot ${ep}`;
    hCalc -= s.gammaEInf * Number(ep);
  }
  body += sk(s.EPass > 0 ? 'H_d E_ph' : 'H_d', eq(plain(resultTex('H_d', `${symH} = ${hMid}`, inclined ? s.Hd : s.denominator, d, 'kN/m', hCalc))));
  body += cohesionRestNote(dv);
  if (inclined) {
    // Zerlegung in der schiefen Fuge: N′ senkrecht zur Sohle mit dem charakteristischen H_k, T_d in der Sohle mit H_d
    // (positiv: Schub zur Luftseite, hangaufwärts)
    body += sub(tx(`Zerlegung in der geneigten Fuge (α_s = ${aS}°)`, `Resolution in the inclined joint (α_s = ${aS}°)`));
    const cut = s.passiveK.limited;
    const hold = s.ECoh + s.passiveK.used;
    const a1 = fixed(s.EAct, d);
    const a2 = fixed(hold, d);
    const Hk = s.Hk;
    if (cut) {
      body += given(tx('Vorn wirkt nicht mehr Widerstand, als hinten schiebt: In H_k zählt vom Erdwiderstand darum nur E_ph,k, und H_k wird nie kleiner als 0.', 'No more resistance acts in front than the thrust from behind: only E_ph,k of the passive resistance therefore counts in H_k, and H_k never becomes smaller than 0.'));
      body += passiveLimit(ctx, s.passiveK, { drive: s.EAct, coh: s.ECoh, share: false });
    }
    if (hold > EPS) {
      body += holdingLine(ctx, s.ECoh, s.passiveK, hold);
    }
    body += sk('N', eq(plain(resultTex('H_k', hold > EPS ? `H_{\\text{dst}} - H_{\\text{stb}} = ${a1} - ${a2}` : 'H_{\\text{dst}}', Hk, d, 'kN/m', hold > EPS ? Number(a1) - Number(a2) : Hk))));
    body += note(tx(
      `H_k: waagrechte Kraft zur Luftseite, treibende Anteile ohne Faktoren${hold > EPS ? ` minus haltende (${holdingWords(s)[0]})` : ''}, wie beim Sohldruck.`,
      `H_k: horizontal force towards the front side, driving components without factors${hold > EPS ? ` minus stabilising ones (${holdingWords(s)[1]})` : ''}, as for the base pressure.`,
    ));
    // V_d = γ_G,stb·V aus der Zeile oben (gezeigter Wert): in N′ und in T_d dieselbe Eigenlast
    const V = fixed(lift ? s.Nred : vdValue, d); // mit anhebendem Erddruck V′_d = V_d − E_av,d
    const vdT = lift ? "V'_d" : 'V_d';
    const Ht = fixed(Hk, d);
    const hK = Number(Ht) < 0 ? `(${Ht})` : Ht;
    const Hd = fixed(s.Hd, d);
    const hT = Number(Hd) < 0 ? `(${Hd})` : Hd;
    const Ut = fixed(U, d);
    let nRaw = Number(V) * Math.cos(rad) + Number(Ht) * Math.sin(rad);
    let nSymLine = `${vdT} \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s`;
    let nNum = `${V} \\cdot \\cos ${aS}^{\\circ} + ${hK} \\cdot \\sin ${aS}^{\\circ}`;
    if (withU) {
      nRaw -= s.gammaU * Number(Ut);
      nSymLine += ' - \\gamma_U \\cdot U';
      nNum += ` - ${factorText(s.gammaU)} \\cdot ${Ut}`;
    }
    const nMid = `${nSymLine} = ${nNum}`;
    body += sk('N', eq(plain(resultTex("N'", nRaw < 0 ? `\\max(0,\\ ${nMid})` : nMid, s.Nnormal, d, 'kN/m', Math.max(0, nRaw)))));
    body += sk('T_d', eq(plain(resultTex('T_d', `H_d \\cdot \\cos \\alpha_s - ${vdT} \\cdot \\sin \\alpha_s = ${hT} \\cdot \\cos ${aS}^{\\circ} - ${Number(V) < 0 ? `(${V})` : V} \\cdot \\sin ${aS}^{\\circ}`, s.Td, d, 'kN/m', Number(Hd) * Math.cos(rad) - Number(V) * Math.sin(rad)))));
    body += note(tx(
      `Die Mauer müsste die schräge Sohle hinauf gleiten: Das Gewicht wirkt mit V_d·sin α_s in der Fuge gegen den Schub. ${cut ? 'H_k = 0: Der Erdwiderstand nimmt den ganzen Schub auf, auf die Fuge drückt nur das Gewicht.' : 'H_k drückt mit H_k·sin α_s zusätzlich auf die Fuge.'} N′ rechnet mit dem charakteristischen H_k: Der Teilsicherheitsbeiwert erhöht nur die treibende Kraft T_d – ein grösserer Schub darf nicht zugleich mehr Reibung wecken. Das Gewicht zählt in N′ und T_d gleich, mit γ_G,stb.`,
      `The wall would have to slide up the inclined base: the weight acts with V_d·sin α_s in the joint against the thrust. ${cut ? 'H_k = 0: the passive resistance takes the whole thrust, only the weight presses on the joint.' : 'H_k presses on the joint with an additional H_k·sin α_s.'} N′ uses the characteristic H_k: the partial factor only increases the driving force T_d – a larger thrust must not at the same time create more friction. The weight counts the same in N′ and T_d, with γ_G,stb.`,
    ));
    body += resistance();
  }
  // Folgen weitere Fugen, entscheidet erst der Vergleich am Schluss (s.level)
  const doneDe = s.level ? '. Ob Gleiten erfüllt ist, entscheidet der Vergleich aller Fugen.' : ': Gleiten ist erfüllt.';
  const doneEn = s.level ? '. The comparison of all surfaces decides whether sliding is satisfied.' : ': sliding is satisfied.';
  if (s.trivial) {
    body += sk('F_G', res(`F_G = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`), true);
    body += note(inclined && !(s.Hd <= 0)
      ? tx(`T_d ≤ 0: In der geneigten Fuge bleibt kein Schub übrig – der Anteil des Gewichts in der Fuge ist grösser als der des Schubs${doneDe}`, `T_d ≤ 0: no thrust remains in the inclined joint – the component of the weight along the joint exceeds that of the thrust${doneEn}`)
      : tx(`Der Erdwiderstand hält den Schub in der Sohle allein${doneDe}`, `The passive resistance alone holds the thrust in the base${doneEn}`));
  } else if (inclined) {
    const digits = safetyDigits(s.F, okSole, ctx.mid);
    const a = fixed(s.numerator, d);
    const b = fixed(s.Td, d);
    body += sk('F_G R_d T_d', res(`${resultTex('F_G', `\\dfrac{R_d}{T_d} = \\dfrac{${a}}{${b}}`, s.F, digits, '', Number(a) / Number(b))} ${okSole ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(okSole)}`), okSole);
    body += note(okSole
      ? tx(`Der Widerstand in der geneigten Sohle reicht${doneDe}`, `The resistance in the inclined base is sufficient${doneEn}`)
      : tx('Der Widerstand in der geneigten Sohle reicht nicht: Gleiten ist nicht erfüllt.', 'The resistance in the inclined base is not sufficient: sliding is not satisfied.'));
  } else {
    const digits = safetyDigits(s.F, okSole, ctx.mid);
    const a = fixed(s.numerator, d);
    const b = fixed(s.denominator, d);
    body += sk('F_G R_d H_d', res(`${resultTex('F_G', `\\dfrac{R_d}{H_d} = \\dfrac{${a}}{${b}}`, s.F, digits, '', Number(a) / Number(b))} ${okSole ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(okSole)}`), okSole);
    body += note(okSole
      ? tx(`Der Widerstand in der Sohle reicht${doneDe}`, `The resistance in the base is sufficient${doneEn}`)
      : tx('Der Widerstand in der Sohle reicht nicht: Gleiten ist nicht erfüllt.', 'The resistance in the base is not sufficient: sliding is not satisfied.'));
  }
  const [lowDe, lowEn] = s.level ? lowEdge(s.level) : [];
  if (s.deep && s.deep.skipped) body += note(tx(`Mit der Schubnocke folgt noch eine zweite Fuge: waagrecht auf der Höhe der ${lowDe}. Der kleinere F_G zählt.`, `With the shear key a second surface follows: horizontal at the level of the ${lowEn}. The smaller F_G counts.`));
  else if (s.deep) body += note(tx(`Mit der Schubnocke folgen zwei weitere Fugen: die tiefere von der Spornspitze zur Nocke und die waagrechte auf der Höhe der ${lowDe}; der kleinste F_G zählt.`, `With the shear key two more surfaces follow: the deeper one from the toe tip to the key and the horizontal one at the level of the ${lowEn}; the smallest F_G counts.`));
  else if (s.level) body += note(tx(`Weil die Sohle geneigt ist, folgt noch eine zweite Fuge: waagrecht auf der Höhe der ${lowDe}. Der kleinere F_G zählt.`, `Because the base is inclined, a second surface follows: horizontal at the level of the ${lowEn}. The smaller F_G counts.`));
  if (!s.level) body += withoutEavNote(ctx, wall);
  body += indexNote('', 'F_G: safety against sliding (G from German “Gleiten”).');
  body += note(tx(
    `γ_G,stb = ${factorText(gG)} auf der Eigenlast und ${factorText(s.gammaEInf)} auf den Erdwiderstand sind feste Faktoren; γ_φ, γ_c und γ_E sind Eingaben.`,
    `γ_G,stb = ${factorText(gG)} on the self-weight and ${factorText(s.gammaEInf)} on the passive resistance are fixed factors; γ_φ, γ_c and γ_E are inputs.`,
  ));
  if (ctx.explain) {
    if (inclined) {
      body += why(tx('Warum hilft die geneigte Sohle?', 'Why does the inclined base help?'), [
        tx('Die Sohle fällt zur Ferse hin ab. Um zur Luftseite zu gleiten, müsste die Mauer diese Schräge hinauf: Ein Teil ihres Gewichts wirkt in der Fuge dem Schub entgegen. Darum ist T_d kleiner als H_d. Ein Schub zur Luftseite drückt zudem auf die Fuge und vergrössert N′ etwas.',
          'The base falls towards the heel. To slide towards the front side the wall would have to move up this slope: part of its weight acts along the joint against the thrust. That is why T_d is smaller than H_d. A thrust towards the front side also presses on the joint and increases N′ slightly.'),
      ]);
    }
    body += why(tx('Was hält gegen das Gleiten?', 'What resists sliding?'), [
      tx('Die Mauer drückt mit N auf die Sohle; die Reibung N·tan φ (und, wenn angesetzt, die Kohäsion c·b) hält sie fest. Geschoben wird sie vom aktiven Erddruck, abzüglich des Erdwiderstands vor dem Sporn.',
        'The wall presses on the base with N; the friction N·tan φ (and, if used, the cohesion c·b) holds it in place. It is pushed by the active earth pressure, minus the passive resistance in front of the toe.'),
    ]);
    body += why(tx(`Warum γ_G,stb = ${factorText(gG)} auf dem Gewicht?`, `Why γ_G,stb = ${factorText(gG)} on the weight?`), [
      tx('Beim Gleiten hält das Gewicht die Mauer fest: Es weckt die Reibung. Eine günstig wirkende ständige Last wird darum mit einem Faktor unter 1 angesetzt – wäre die Mauer leichter als gerechnet, läge man so trotzdem auf der sicheren Seite. Der Faktor gehört zur Last, nicht zur Reibung: Er wirkt auf jedes Gewicht (auch auf seinen Anteil in einer geneigten Fuge), nicht aber auf den Wasserdruck U, der seinen eigenen Faktor hat.',
        'For sliding the weight holds the wall in place: it creates the friction. A permanent load acting favourably is therefore applied with a factor below 1 – if the wall were lighter than calculated, the check would still be on the safe side. The factor belongs to the load, not to the friction: it acts on every weight (also on its component along an inclined joint), but not on the water pressure U, which has its own factor.'),
    ]);
    if (withU) {
      body += why(tx('Warum mindert das Wasser die Reibung?', 'Why does the water reduce the friction?'), [
        tx('Reibung entsteht nur aus dem Druck zwischen Beton und Boden. Der Wasserdruck U unter der Sohle trägt einen Teil der Last, ohne zu reiben; er wird darum von der Normalkraft abgezogen – als ungünstige Einwirkung mit dem Faktor 1.20.',
          'Friction only arises from the pressure between concrete and soil. The water pressure U below the base carries part of the load without friction; it is therefore deducted from the normal force – as an unfavourable action with the factor 1.20.'),
      ]);
    }
  }
  addStep(ctx, L('Gleiten', 'Sliding'), body);
  sketchLast(ctx, 'sliding', { wall, model: ctx.model, decimals: d });
}

// Erdwiderstand bis zur Tiefe der Spornspitze: ganze Schichten mit ihrer Kraft, die angeschnittene als Trapez mit dem
// Druck in dieser Tiefe (linear zwischen oben und unten). Passt die Rechnung nicht zum Rechenkern, steht nur der Wert.
function toePassive(ctx, wall, ep, value) {
  const d = ctx.d;
  const m3 = ctx.m3;
  const D = wall.geometry.D;
  const Sp = 'E_{\\text{ph,Sp}}';
  const parts = ((ep && ep.passive && ep.passive.parts) || []).filter((p) => p.h > 0 && D - p.top > EPS);
  const syms = [];
  const nums = [];
  let calc = 0;
  let exact = 0;
  let html = '';
  for (const p of parts) {
    const idx = pieceNr(p);
    const sigmaC = (p.c || 0) > 0 && finite(p.Ec) && p.Ec > 0 ? p.Ec / p.h : 0;
    const top = p.eTop + sigmaC;
    const bottom = p.eBottom + sigmaC;
    const cut = D - p.top;
    if (cut >= p.h - EPS) {
      const E = ((top + bottom) / 2) * p.h;
      syms.push(`E_{\\text{ph${idx}}}`);
      nums.push(fixed(E, d));
      calc += Number(fixed(E, d));
      exact += E;
      continue;
    }
    const net = sigmaC > 0 ? `^{\\text{${L('netto', 'net')}}}` : '';
    const at = bottom === top ? top : top + ((bottom - top) * cut) / p.h;
    const [e1, e2] = sameSteps(d, midText(top, d), midText(bottom, d));
    const eAt = midText(at, d);
    const [hSp, h] = [fixed(cut, m3), fixed(p.h, m3)];
    const names = [L('oben', 'top'), L('unten', 'bottom')].map((w) => `e${net}_{\\text{ph${idx},${w}}}`);
    const eSym = `e${net}_{\\text{ph${idx},Sp}}`;
    html += sk('deep', eq(plain(resultTex('h_{\\text{Sp}}', `D - z_{\\text{${L('oben', 'top')}}} = ${fixed(D, m3)} - ${fixed(p.top, m3)}`, cut, m3, 'm', Number(fixed(D, m3)) - Number(fixed(p.top, m3))))));
    const eCalc = Number(e1) + ((Number(e2) - Number(e1)) * Number(hSp)) / Number(h);
    html += sk('deep', eq(`${eSym} = ${names[0]} + (${names[1]} - ${names[0]}) \\cdot \\dfrac{h_{\\text{Sp}}}{h} = ${e1} + (${e2} - ${e1}) \\cdot \\dfrac{${hSp}}{${h}} ${relation(eCalc, eAt)} ${eAt}${unit('kN/m^2')}`));
    syms.push(`\\dfrac{${names[0]} + ${eSym}}{2} \\cdot h_{\\text{Sp}}`);
    nums.push(`\\dfrac{${e1} + ${eAt}}{2} \\cdot ${hSp}`);
    calc += ((Number(e1) + Number(eAt)) / 2) * Number(hSp);
    exact += ((top + at) / 2) * cut;
  }
  const shown = fixed(value, d);
  if (!syms.length || Math.abs(exact - value) > 1e-6 * Math.max(1, Math.abs(value))) return sk('deep', eq(`${Sp} = ${shown}${unit('kN/m')}`));
  return html + sk('deep', eq(plain(resultTex(Sp, `${syms.join(' + ')} = ${nums.join(' + ')}`, value, d, 'kN/m', calc))));
}

// Tiefere Gleitfuge unter der Schubnocke (Entscheid 08.12.2026, retaining-wall.js wallDeepSlidingValues): Fuge von der
// Spornspitze Sp zur Unterkante der Nocke an ihrer Vorderseite K, Boden auf Boden; verglichen wird in levelSlidingStep
// Klaffende Sohle: Teil l_c der tieferen Fuge lotrecht unter der gedrückten Breite b_c. Vorn gedrückt reicht er von der Spornspitze
// b_c weit, hinten gedrückt (Resultierende nahe der Ferse) bleibt nur, was a_N über die klaffende Breite b − b_c hinausgeht.
function pressedJoint(ctx, wall, { inclined, aS, rad, aN, ps, p }) {
  const s = wall.sliding;
  const k = s.deep;
  const m3 = ctx.m3;
  const L0 = s.cohesionWidth.L;
  const out = note(tx(
    'Die Sohle klafft: Auch hier zählt die Kohäsion nur dort, wo die Sohle über der Fuge gedrückt ist (gedrückte Breite b_c aus dem Gleiten in der Sohle). Wo die Sohle klafft, drückt die Mauer nicht auf die Fuge.',
    'The base opens: here too the cohesion counts only where the base above the joint is in compression (compressed width b_c from the sliding check in the base). Where the base opens, the wall does not press on the joint.',
  ));
  if (!(k.lc > EPS)) {
    return out + given(L0 > EPS
      ? tx('Die gedrückte Breite liegt an der Ferse und reicht nicht bis über diese Fuge: l_c = 0, die Kohäsion fällt hier weg.', 'The compressed width lies at the heel and does not reach above this joint: l_c = 0, there is no cohesion here.')
      : tx('Es bleibt keine gedrückte Breite (b_c = 0): l_c = 0, die Kohäsion fällt hier weg.', 'No compressed width remains (b_c = 0): l_c = 0, there is no cohesion here.'));
  }
  const bc = fixed(L0, m3);
  const b = fixed(wall.geometry.b, inputDigits([wall.geometry.b], ctx.mid));
  const flat = Number(bc) * (inclined ? Math.cos(rad) : 1);
  const sym = `b_c${inclined ? ' \\cdot \\cos \\alpha_s' : ''}`;
  const num = `${bc}${inclined ? ` \\cdot \\cos ${aS}^{\\circ}` : ''}`;
  const [top, topNum, topCalc] = k.heelSide ? [`a_N - (b - ${sym})`, `${aN} - (${b} - ${num})`, Number(aN) - (Number(b) - flat)] : [sym, num, flat];
  return out + sk('deep', eq(plain(resultTex('l_c', `\\dfrac{${top}}{\\cos \\psi} = \\dfrac{${topNum}}{\\cos ${ps}^{\\circ}}`, k.lc, m3, 'm', topCalc / Math.cos(p)))))
    + given(k.heelSide
      ? tx(`l_c: Teil der Fuge lotrecht unter der gedrückten Sohle. Sie ist nur hinten gedrückt, vorn klafft sie auf der Breite b − b_c${inclined ? '·cos α_s' : ''}.`, `l_c: part of the joint vertically below the compressed base. The base is in compression only at the rear and opens at the front over the width b − b_c${inclined ? '·cos α_s' : ''}.`)
      : tx('l_c: Teil der Fuge lotrecht unter der gedrückten Sohle, ab der Spornspitze.', 'l_c: part of the joint vertically below the compressed base, starting at the toe tip.'));
}
function deepSlidingStep(ctx, wall, ep) {
  const s = wall.sliding;
  const k = s.deep;
  const d = ctx.d;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const g = wall.geometry;
  const title = L('Gleiten in der tieferen Fuge (Schubnocke)', 'Sliding along the deeper sliding surface (shear key)');
  if (k.skipped) {
    addStep(ctx, title, given(tx(
      'Die Schubnocke beginnt an der Spornspitze (a_N = 0). Eine Fuge von der Spornspitze zur Nockenunterkante fiele mit der Vorderseite der Nocke zusammen (lotrecht, ψ = 90°) – diese Fuge entfällt. Es zählen die Sohle und die waagrechte Fuge im nächsten Schritt.',
      'The shear key starts at the toe tip (a_N = 0). A joint from the toe tip to the underside of the key would coincide with the front face of the key (vertical, ψ = 90°) – this surface is not needed. The base and the horizontal surface in the next step count.',
    )));
    return;
  }
  const inclined = g.soleAngle > 0 && g.drop > EPS;
  const aS = inclined ? plainNum(g.soleAngle) : '';
  const rad = inclined ? (g.soleAngle * Math.PI) / 180 : 0;
  const lenText = (value) => fixed(value, inputDigits([value], m));
  const aN = lenText(k.x);
  const tN = lenText(k.t);
  const am = Math.max(3, m);
  let body = note(tx(
    'Mit einer Schubnocke kann die Mauer auch tiefer gleiten: Der Boden zwischen Spornspitze und Nocke geht mit. Die Fuge läuft von der Spornspitze Sp zur Unterkante der Nocke an ihrer Vorderseite K – hier reibt Boden auf Boden.',
    'With a shear key the wall can also slide deeper: the soil between the toe tip and the key moves with it. The joint runs from the toe tip Sp to the underside of the key at its front face K – here soil slides on soil.',
  ));
  body += given(`a<sub>N</sub> = ${aN} m, t<sub>N</sub> = ${tN} m${inclined ? `, α<sub>s</sub> = ${aS}°` : ''}; ${escapeHtml(L('Boden in Schicht', 'soil in layer'))} ${k.layer.nr}: γ = ${plainNum(k.layer.gamma)} kN/m³, φ = ${plainNum(k.layer.phi)}°, c = ${plainNum(k.layer.c)} kN/m²`);
  if (k.mixed) body += note(tx(`Die Fuge läuft durch die Schichten ${listText(k.mixed, 'und')}. Gerechnet wird vereinfacht nur mit jener in ihrer mittleren Tiefe: Schicht ${k.layer.nr}.`, `The joint runs through layers ${listText(k.mixed, 'and')}. As a simplification only the layer at its mean depth is used: layer ${k.layer.nr}.`));
  // Lage von K und Neigung der Fuge
  const dz = fixed(k.depth, m3);
  if (inclined) {
    body += sk('deep', eq(plain(resultTex('\\Delta z_K', `a_N \\cdot \\tan \\alpha_s + t_N = ${aN} \\cdot \\tan ${aS}^{\\circ} + ${tN}`, k.depth, m3, 'm', Number(aN) * Math.tan(rad) + Number(tN)))));
  }
  const dzSym = inclined ? '\\Delta z_K' : 't_N';
  const dzNum = inclined ? dz : tN;
  const psiDigits = Math.max(1, Math.min(3, d));
  const psiTex = plain(resultTex('\\psi', `\\arctan \\dfrac{${dzSym}}{a_N} = \\arctan \\dfrac{${dzNum}}{${aN}}`, k.psi, psiDigits, '', (Math.atan(Number(dzNum) / Number(aN)) * 180) / Math.PI));
  body += sk('deep', eq(`${psiTex}^{\\circ}`));
  // klaffende Sohle: Kohäsion nur auf dem Teil l_c der Fuge unter der gedrückten Sohle (Entscheid 26.12.2026)
  const cw = s.cohesionWidth;
  const gaping = Boolean(k.cohesionUsed && k.layer.c > 0 && cw && !cw.full);
  const part = gaping && k.lc < k.l - 1e-9;
  if (k.Rcohesion > 0 && !part) body += sk('deep', eq(plain(resultTex('l', `\\sqrt{a_N^2 + ${dzSym}^2} = \\sqrt{${aN}^2 + ${dzNum}^2}`, k.l, m3, 'm', Math.hypot(Number(aN), Number(dzNum))))));
  // Bodenkeil zwischen Spornspitze, Sohle und K
  const A = fixed(k.wedge.A, am);
  body += sk('deep', eq(plain(resultTex('A_K', `\\dfrac{a_N \\cdot t_N}{2} = \\dfrac{${aN} \\cdot ${tN}}{2}`, k.wedge.A, am, 'm^2', (Number(aN) * Number(tN)) / 2))));
  const gam = plainNum(k.layer.gamma);
  body += sk('deep', eq(plain(resultTex('G_K', `\\gamma \\cdot A_K = ${gam} \\cdot ${A}`, k.Gwedge, d, 'kN/m', k.layer.gamma * Number(A)))));
  const buoyant = k.buoyancy > EPS;
  const Bk = fixed(k.buoyancy || 0, d);
  if (buoyant) {
    const allWet = k.wedge.Awet >= k.wedge.A - EPS;
    const Aw = fixed(k.wedge.Awet, am);
    body += sk('deep', eq(plain(resultTex('U_K', `\\gamma_w \\cdot ${allWet ? 'A_K' : 'A_w'} = 10 \\cdot ${allWet ? A : Aw}`, k.buoyancy, d, 'kN/m', 10 * Number(allWet ? A : Aw)))));
    body += note(allWet
      ? tx('Der Keil liegt unter dem Wasserspiegel: U_K ist sein Auftrieb. U aus der Sohle und U_K zusammen sind der Wasserdruck auf die Fuge.', 'The wedge lies below the water level: U_K is its buoyancy. U from the base and U_K together are the water pressure on the joint.')
      : tx('A_w: Teil des Keils unter dem Wasserspiegel, U_K sein Auftrieb. U aus der Sohle und U_K zusammen sind der Wasserdruck auf die Fuge.', 'A_w: part of the wedge below the water level, U_K its buoyancy. U from the base and U_K together are the water pressure on the joint.'));
  }
  const Vs = fixed(s.N, d);
  const Gk = fixed(k.Gwedge, d);
  body += sk('deep', eq(plain(resultTex('V', `${inclined ? 'V' : 'N'}_{\\text{${L('Sohle', 'base')}}} + G_K = ${Vs} + ${Gk}`, k.V, d, 'kN/m', Number(Vs) + Number(Gk)))));
  // Eigenlast mit γ_G,stb wie in der Sohle (Entscheid Prüfrunde 26-12): V_d = γ_G,stb·V, in N′ und in T_d
  const gG = finite(k.gammaG) ? k.gammaG : 0.8;
  const vShown = fixed(k.V, d);
  const vdValue = finite(k.Vd) ? k.Vd : gG * k.V;
  body += sk('deep', eq(plain(resultTex('V_d', `\\gamma_{G,\\text{stb}} \\cdot V${buoyant ? ' - \\gamma_U \\cdot U_K' : ''} = ${factorText(gG)} \\cdot ${vShown}${buoyant ? ` - ${factorText(k.gammaU)} \\cdot ${Bk}` : ''}`, vdValue, d, 'kN/m', gG * Number(vShown) - (buoyant ? k.gammaU * Number(Bk) : 0)))));
  body += note(tx(
    `V: Mauer, Boden darüber und Bodenkeil – alles Eigenlast, darum wie in der Sohle mit γ_G,stb = ${factorText(gG)}.${buoyant ? ` Der Auftrieb des Keils ist Wasserdruck und zählt wie U mit γ_U = ${factorText(k.gammaU)}.` : ''}`,
    `V: wall, soil above it and soil wedge – all self-weight, hence with γ_G,stb = ${factorText(gG)} as in the base.${buoyant ? ` The buoyancy of the wedge is water pressure and counts with γ_U = ${factorText(k.gammaU)} like U.` : ''}`,
  ));
  // anhebender Erddruck wie in der Sohle: V′_d = V_d − E_av,d
  const lift = finite(k.Vred) ? s.lift : null;
  if (lift) {
    body += sk('deep', eq(plain(resultTex("V'_d", `V_d - E_{\\text{av},d} = ${fixed(vdValue, d)} - ${fixed(lift.design, d)}`, k.Vred, d, 'kN/m', Number(fixed(vdValue, d)) - Number(fixed(lift.design, d))))));
    body += note(tx('E_av,d: anhebender Erddruck mit Lastfaktoren, aus dem Gleiten in der Sohle.', 'E_av,d: uplifting earth pressure with load factors, from the sliding check in the base.'));
  }
  // Erdwiderstand nur bis zur Spornspitze
  const Ept = fixed(k.EPassToe, d);
  body += toePassive(ctx, wall, ep, k.EPassToe);
  body += note(tx(
    'E_ph,Sp: Erdwiderstand nur bis zur Tiefe der Spornspitze – der Boden darunter liegt unter der Fuge und hält den gleitenden Körper nicht.',
    'E_ph,Sp: passive resistance only down to the depth of the toe tip – the soil below lies under the joint and does not hold the sliding body.',
  ));
  const a1 = fixed(s.EAct, d);
  const coh = fixed(s.ECoh, d);
  const fE = factorText(k.EPassFactor);
  const hCalc = Number(a1) - (s.ECoh > EPS ? Number(coh) : 0) - k.EPassFactor * Number(Ept);
  const hSym = `H_{\\text{dst}}${s.ECoh > EPS ? ' - E_{\\text{c}}' : ''} - ${fE} \\cdot E_{\\text{ph,Sp}}`;
  const hNum = `${a1}${s.ECoh > EPS ? ` - ${coh}` : ''} - ${fE} \\cdot ${Ept}`;
  // Erdwiderstand grösser als der Schub: H_k zählt als 0 (Entscheid 26.12.2026)
  const noThrust = s.passiveK.thrust < k.EPassFactor * k.EPassToe;
  body += sk('deep', eq(plain(resultTex('H_k', noThrust ? `\\max(0,\\ ${hSym}) = \\max(0,\\ ${hNum})` : `${hSym} = ${hNum}`, k.H, d, 'kN/m', noThrust ? Math.max(0, hCalc) : hCalc))));
  if (noThrust) body += note(tx('Vorn wirkt nicht mehr Widerstand, als hinten schiebt: H_k wird nie kleiner als 0.', 'No more resistance acts in front than the thrust from behind: H_k never becomes smaller than 0.'));
  const dr = fixed(s.Hd + s.gammaEInf * s.EPass, d); // treibender Teil von H_d (mit den Faktoren), Anteile aus dem Gleiten in der Sohle
  const dd = driveDesign(slidingDrive(s, wall), d, DRIVE_SYM);
  body += sk('deep', eq(plain(resultTex('H_{d,\\text{dst}}', `${dd.sym} = ${dd.mid}`, s.Hd + s.gammaEInf * s.EPass, d, 'kN/m', dd.calc))));
  body += sk('deep', eq(plain(resultTex('H_d', `H_{d,\\text{dst}} - ${factorText(k.EPassFactor)} \\cdot E_{\\text{ph,Sp}} = ${dr} - ${factorText(k.EPassFactor)} \\cdot ${Ept}`, k.Hd, d, 'kN/m', Number(dr) - k.EPassFactor * Number(Ept)))));
  body += note(tx(`H_k: treibende Kräfte ohne Faktoren (für N′), H_d: mit den Faktoren (für T_d); der Erdwiderstand zählt in beiden mit ${factorText(k.EPassFactor)}. H_d,dst ist der treibende Teil von H_d aus dem Gleiten in der Sohle.`, `H_k: driving forces without factors (for N′), H_d: with the factors (for T_d); the passive resistance counts with ${factorText(k.EPassFactor)} in both. H_d,dst is the driving part of H_d from sliding in the base.`));
  // Zerlegung auf die Fuge
  const ps = fixed(k.psi, psiDigits);
  body += sub(tx(`Zerlegung in der Fuge (ψ = ${ps}°)`, `Resolution in the joint (ψ = ${ps}°)`));
  const V = fixed(lift ? k.Vred : vdValue, d);
  const vdT = lift ? "V'_d" : 'V_d';
  const H = fixed(k.H, d);
  const Hd = fixed(k.Hd, d);
  const br = (t) => (Number(t) < 0 ? `(${t})` : t);
  const p = (Number(ps) * Math.PI) / 180; // mit dem gezeigten ψ: sonst stünde „=“, wo die gezeigten Zahlen abweichen
  const U = finite(k.U) && k.U > 0 ? k.U : 0;
  const Ut = fixed(U, d);
  const relDeg = k.psi - (inclined ? g.soleAngle : 0);
  const rel = (Number(fixed(relDeg, psiDigits)) * Math.PI) / 180;
  const relText = inclined ? '\\psi - \\alpha_s' : '\\psi';
  let nRaw = Number(V) * Math.cos(p) + Number(H) * Math.sin(p);
  let nSym = `${vdT} \\cdot \\cos \\psi + H_k \\cdot \\sin \\psi`;
  let nNum = `${V} \\cdot \\cos ${ps}^{\\circ} + ${br(H)} \\cdot \\sin ${ps}^{\\circ}`;
  let tRaw = Number(Hd) * Math.cos(p) - Number(V) * Math.sin(p);
  let tSym = `H_d \\cdot \\cos \\psi - ${vdT} \\cdot \\sin \\psi`;
  let tNum = `${br(Hd)} \\cdot \\cos ${ps}^{\\circ} - ${br(V)} \\cdot \\sin ${ps}^{\\circ}`;
  if (U > 0) {
    const gU = factorText(s.gammaU);
    nRaw -= s.gammaU * Number(Ut) * Math.cos(rel);
    nSym += ` - \\gamma_U \\cdot U \\cdot \\cos(${relText})`;
    nNum += ` - ${gU} \\cdot ${Ut} \\cdot \\cos ${fixed(relDeg, psiDigits)}^{\\circ}`;
    tRaw += s.gammaU * Number(Ut) * Math.sin(rel);
    tSym += ` + \\gamma_U \\cdot U \\cdot \\sin(${relText})`;
    tNum += ` + ${gU} \\cdot ${Ut} \\cdot \\sin ${fixed(relDeg, psiDigits)}^{\\circ}`;
  }
  const nMid = `${nSym} = ${nNum}`;
  body += sk('deep', eq(plain(resultTex("N'", nRaw < 0 ? `\\max(0,\\ ${nMid})` : nMid, k.N, d, 'kN/m', Math.max(0, nRaw)))));
  body += sk('deep', eq(plain(resultTex('T_d', `${tSym} = ${tNum}`, k.Td, d, 'kN/m', tRaw))));
  if (U > 0) {
    body += note(tx(
      'U steht senkrecht auf der Sohle und ist gegen die Fuge gedreht: Ein Teil drückt auf die Fuge (mindert N′), ein Teil schiebt in Gleitrichtung (erhöht T_d) – beides × γ_U.',
      'U is normal to the base and turned against the joint: one part presses on the joint (reduces N′), one part pushes in the sliding direction (increases T_d) – both × γ_U.',
    ));
  }
  // Widerstand: kein Faktor auf der Reibung (γ_G,stb steckt schon in N′), Boden auf Boden
  const N = fixed(k.N, d);
  const phi = plainNum(k.layer.phi);
  let rSym = "N' \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}";
  let rNum = `${N} \\cdot \\dfrac{\\tan ${phi}^{\\circ}}{${factorText(s.gammaPhi)}}`;
  let rCalc = Number(N) * (Math.tan((k.layer.phi * Math.PI) / 180) / s.gammaPhi);
  if (part) body += pressedJoint(ctx, wall, { inclined, aS, rad, aN, ps, p });
  if (k.Rcohesion > 0) {
    const l = fixed(k.lc, m3);
    rSym += ` + \\dfrac{c \\cdot ${part ? 'l_c' : 'l'}}{\\gamma_c}`;
    rNum += ` + \\dfrac{${plainNum(k.layer.c)} \\cdot ${l}}{${factorText(s.gammaC)}}`;
    rCalc += (k.layer.c * Number(l)) / s.gammaC;
  }
  body += sk('deep', eq(plain(resultTex('R_d', `${rSym} = ${rNum}`, k.Rd, d, 'kN/m', rCalc))));
  const whole = !(k.Rcohesion > 0) || part ? ['', '']
    : gaping ? [' Die Sohle klafft, aber nicht über dieser Fuge: Die Kohäsion wirkt auf der ganzen Fugenlänge l.', ' The base opens, but not above this joint: the cohesion acts along the whole joint length l.']
      : [' Die ganze Sohle ist gedrückt: Die Kohäsion wirkt auf der ganzen Fugenlänge l.', ' The whole base is in compression: the cohesion acts along the whole joint length l.'];
  body += note(tx(
    `In dieser Fuge reibt Boden auf Boden: volle Reibung tan φ / γ_φ; die Eigenlast zählt wie in der Sohle mit γ_G,stb = ${factorText(gG)} (in N′ und T_d).${whole[0]}`,
    `On this surface soil slides on soil: full friction tan φ / γ_φ; the self-weight counts with γ_G,stb = ${factorText(gG)} as in the base (in N′ and T_d).${whole[1]}`,
  ));
  if (k.trivial) {
    body += sk('deep', res(`F_{G,N} = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`), true);
    body += note(tx('T_d ≤ 0: In der tieferen Fuge bleibt kein Schub übrig.', 'T_d ≤ 0: no thrust remains in the deeper sliding surface.'));
  } else {
    const digits = safetyDigits(k.F, k.ok, ctx.mid);
    const a = fixed(k.Rd, d);
    const b = fixed(k.Td, d);
    body += sk('deep', res(`${resultTex('F_{G,N}', `\\dfrac{R_d}{T_d} = \\dfrac{${a}}{${b}}`, k.F, digits, '', Number(a) / Number(b))} ${k.ok ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(k.ok)}`), k.ok);
  }
  const [lowDe, lowEn] = lowEdge(s.level);
  body += note(tx(`Im nächsten Schritt folgt die waagrechte Fuge auf der Höhe der ${lowDe} und der Vergleich: Der kleinste F_G zählt.`, `The next step covers the horizontal surface at the level of the ${lowEn} and the comparison: the smallest F_G counts.`));
  body += indexNote('', 'F_G,N: safety against sliding along the deeper sliding surface at the shear key (N from German “Nocke”).');
  if (ctx.explain) {
    body += why(tx('Warum eine tiefere Fuge?', 'Why a deeper sliding surface?'), [
      tx('Die Nocke verzahnt die Mauer mit dem Boden: In der Sohle kann sie nicht mehr einfach gleiten. Dann schert der Boden vor der Nocke ab – die Mauer nimmt den Bodenkeil zwischen Spornspitze und Nocke mit. Diese Fuge steigt zur Luftseite an; die Mauer müsste hinaufgleiten, das hilft wie bei einer geneigten Sohle.',
        'The key interlocks the wall with the soil: it can no longer simply slide in the base. The soil in front of the key then shears off – the wall takes the soil wedge between the toe tip and the key with it. This surface rises towards the front side; the wall would have to slide up it, which helps as with an inclined base.'),
    ]);
  }
  addStep(ctx, title, body);
  sketchLast(ctx, 'deepSliding', { wall, model: ctx.model, decimals: d });
}

// Beiwert einer Schicht, die der Erddruck bis zur Sohle nicht erreicht: Formel nach Coulomb mit eingesetzten Winkeln (α′ = −α,
// wie im Erddruck-Schritt). Mindesterddruck: derselbe Weg mit φ_min = 40°. Passt die Formel nicht zum Rechenkern, steht der Wert.
function jointCoefficient(p, name, value, phi, passive) {
  const [alpha, beta, ratio] = [p.alpha, p.beta, p.deltaRatio].map((v) => (finite(v) ? v : 0));
  const parts = coulombParts({ passive, phi, alpha, beta, ratio });
  if (!parts || Math.abs(parts.K - value) > 6e-4) return eq(`${name} = ${plainNum(value)}`);
  const deg = (v, digits) => { const t = fixed(v, digits); return Number(t) < 0 ? `(${t}^{\\circ})` : `${plainNum(Number(t))}^{\\circ}`; };
  const [P, A, B, D] = [deg(phi, 3), deg(parts.aF, 3), deg(beta, 3), deg(parts.delta, 3)];
  const top = `\\cos^{2}(${P} ${passive ? '+' : '-'} ${A})`;
  const root = passive
    ? `\\dfrac{\\sin(${P} + ${D}) \\cdot \\sin(${P} + ${B})}{\\cos(${D} - ${A}) \\cdot \\cos(${B} - ${A})}`
    : `\\dfrac{\\sin(${P} + ${D}) \\cdot \\sin(${P} - ${B})}{\\cos(${D} + ${A}) \\cdot \\cos(${A} - ${B})}`;
  const [Z, c2, w] = [parts.Z, parts.c2, parts.w].map((v) => fixed(v, 4));
  const calc = Number(Z) / (Number(c2) * (passive ? 1 - Math.sqrt(Number(w)) : 1 + Math.sqrt(Number(w))) ** 2);
  const shownK = fixed(value, 3);
  return eq(`${name} = \\dfrac{${top}}{\\cos^{2}(${A}) \\cdot \\left(1 ${passive ? '-' : '+'} \\sqrt{${root}}\\right)^{2}}`)
    + eq(`${name} = \\dfrac{${Z}}{${c2} \\cdot \\left(1 ${passive ? '-' : '+'} \\sqrt{${w}}\\right)^{2}} ${relation(calc, shownK)} ${shownK}`);
}

// Zeichen der waagrechten Fuge: dieselben wie beim Gleiten in der Sohle, mit dem Index UK (Unterkante der Nocke bzw. der Ferse)
const JOINT_SYM = { total: 'H_{\\text{dst,UK}}', E: 'H_{\\text{E,UK}}', c: 'E_{\\text{c,UK}}', q: 'E_{\\text{aq,UK}}', w: 'E_{\\text{w,UK}}' };

// Erddruck, Wasser und Erdwiderstand bis zur waagrechten Fuge: zu den Summen aus dem Gleiten in der Sohle kommt je Schicht
// der Streifen zwischen dem bisherigen Ende (Ferse bzw. vordere Nockenunterkante) und der Fuge dazu. Jede Summe wird gegen den
// Rechenkern geprüft. Reicht die Zugzone einer Schicht bis unter die Sohle, ist die ganze Schicht gerechnet (mit t_0). Wechselt
// der massgebende Druck erst im Streifen (Mindesterddruck → Kohäsion), steht dort die Rechnung der Teilung.
function jointForces(ctx, wall, ep, sym) {
  const s = wall.sliding;
  const k = s.level;
  const { d, m3 } = ctx;
  const q = wall.surcharge && finite(wall.surcharge.q) ? wall.surcharge.q : ctx.model && finite(ctx.model.q) ? ctx.model.q : 0;
  const id = 'level';
  const oldParts = (side) => ((ep && ep[side] && ep[side].parts) || []).filter((p) => p.h > 0);
  const newParts = (side) => ((k.ep[side] && k.ep[side].parts) || []).filter((p) => p.h > 0);
  const none = () => ({ E: 0, Q: 0, C: 0 });
  const sums = (list) => list.reduce((t, p) => {
    if (p.side === 'active' && p.type === 'surcharge') t.Q += p.F;
    else if (p.side === 'active' && p.type === 'cohesion') t.C += p.F;
    else t.E += p.F;
    return t;
  }, none());
  const ofLayer = (list, side, nr) => list.filter((p) => p.side === side && p.nr === nr);
  const same = (a, b) => ['E', 'Q', 'C'].every((key) => Math.abs(a[key] - b[key]) <= 1e-6 * Math.max(1, Math.abs(b[key])));
  const digitsFor = (h) => Math.min(6, Math.max(m3, 2 - Math.floor(Math.log10(h)))); // mindestens drei gültige Ziffern
  const added = { active: none(), passive: none() };
  const listed = { E: [], Q: [], C: [], P: [] };
  let shown = false;
  const topSource = (passive, last, before) => (last !== null ? tx('σ_v oben wie unten im Streifen darüber', 'σ_v at the top as at the bottom of the strip above')
    : before.length ? (passive ? tx('σ_v oben wie unten im letzten Erdwiderstand-Schritt', 'σ_v at the top as at the bottom in the last passive step') : tx('σ_v oben wie unten im letzten Erddruck-Schritt', 'σ_v at the top as at the bottom in the last earth pressure step'))
      : tx('σ_v oben am Gelände', 'σ_v at the ground surface'));
  let ecOf = null; // e_c steht je Schicht einmal
  const ecLine = (x, passive = false) => {
    const { p } = x;
    const key = `${passive} ${p.nr}`;
    if (!(x.ec > 0) || ecOf === key) return '';
    ecOf = key;
    const Ks = `K_{\\text{${passive ? 'ph' : 'ah'}${p.nr}}}`;
    const ecText = midText(x.ec, d);
    const close = Math.abs(2 * p.c * Math.sqrt(p.K) - x.ec) < 1e-6 * x.ec;
    return sk(id, eq(close ? `e_{\\text{c}} = 2 \\cdot c \\cdot \\sqrt{${Ks}} = 2 \\cdot ${plainNum(p.c)} \\cdot \\sqrt{${plainNum(p.K)}} ${relation(2 * p.c * Math.sqrt(p.K), ecText)} ${ecText}${unit('kN/m^2')}` : `e_{\\text{c}} = ${ecText}${unit('kN/m^2')}`));
  };
  // Kopfzeile, Beiwerte (nur Schichten, die der Erddruck bis zur Sohle nicht erreicht), σ_v unten und die Ordinaten. Endet die
  // Teilschicht dort, wo Mindesterddruck und Erddruck mit Kohäsion gleich gross sind, folgt ihre Höhe aus dieser Spannung.
  const ordinates = (x, tag, known, source, first) => {
    const { p } = x;
    const { nr } = p;
    const passive = tag === 'ph';
    const idx = pieceNr(p);
    const Kn = `K_{\\text{${tag}${nr}}}`;
    const Kms = `K_{\\text{ah${nr},min}}`;
    const Ks = x.min ? Kms : Kn;
    const gamma = p.wet ? "\\gamma'" : '\\gamma';
    const turn = x.min && p.cutBelow === 'min';
    const hText = fixed(x.h, digitsFor(x.h));
    const [s1, s2] = sameSteps(d, midText(x.sv[0], d), midText(x.sv[1], d));
    const [e1, e2] = sameSteps(d, midText(x.K * x.sv[0], d), midText(x.K * x.sv[1], d));
    const range = `z = ${fixed(x.from, m3)} – ${fixed(p.bottom, m3)} m`;
    let html = given(`${escapeHtml(passive ? L('Passive Schicht', 'Passive layer') : L('Schicht', 'Layer'))} ${idx}, ${range}: h = ${hText} m, ${p.wet ? 'γ′' : 'γ'} = ${plainNum(p.gammaEff)} kN/m³${known ? `, ${x.min ? `K<sub>ah${nr},min</sub>` : `K<sub>${tag}${nr}</sub>`} = ${plainNum(x.K)}` : `, φ = ${plainNum(p.phi)}°`}${x.ec > 0 || x.min ? `, c = ${plainNum(p.c)} kN/m²` : ''}; ${source}.`);
    if (!known && first) {
      html += sk(id, jointCoefficient(p, Kn, p.K, p.phi, passive));
      if (!passive && p.min && finite(p.Kmin)) html += sk(id, jointCoefficient(p, Kms, p.Kmin, 40, passive));
    }
    if (turn) {
      const ecText = midText(p.sigmaC, d);
      html += note(tx(`Unten an dieser Teilschicht sind Mindesterddruck und Erddruck mit Kohäsion gleich gross; darunter ist der Erddruck mit Kohäsion massgebend. Dort ist K_ah${nr} · σ_v − e_c = K_ah${nr},min · σ_v:`, `At the bottom of this sublayer the minimum earth pressure and the earth pressure with cohesion are equal; below it the earth pressure with cohesion governs. There K_ah${nr} · σ_v − e_c = K_ah${nr},min · σ_v:`));
      html += ecLine({ p, ec: p.sigmaC });
      html += sk(id, eq(`\\sigma_{\\text{v,${sym.bottom}}} = \\dfrac{e_{\\text{c}}}{${Kn} - ${Kms}} = \\dfrac{${ecText}}{${plainNum(p.K)} - ${plainNum(p.Kmin)}} ${relation(Number(ecText) / (p.K - p.Kmin), s2)} ${s2}${unit('kN/m^2')}`)
        + eq(`h = \\dfrac{\\sigma_{\\text{v,${sym.bottom}}} - \\sigma_{\\text{v,${sym.top}}}}{${gamma}} = \\dfrac{${s2} - ${s1}}{${plainNum(p.gammaEff)}} ${relation((Number(s2) - Number(s1)) / p.gammaEff, hText)} ${hText}${unit('m')}`));
    } else {
      html += sk(id, eq(plain(resultTex(`\\sigma_{\\text{v,${sym.bottom}}}`, `\\sigma_{\\text{v,${sym.top}}} + ${gamma} \\cdot h = ${s1} + ${plainNum(p.gammaEff)} \\cdot ${hText}`, x.sv[1], digitsOf(s2), 'kN/m^2', Number(s1) + p.gammaEff * Number(hText)))));
    }
    const et = `${tag}${idx}${x.min ? ',min' : ''}`; // e_ah2,oben wie in den Erddruck-Schritten
    const ord = (word, sv, e) => sk(id, eq(`e_{\\text{${et},${word}}} = ${Ks} \\cdot \\sigma_{\\text{v,${word}}} = ${plainNum(x.K)} \\cdot ${sv} ${relation(x.K * Number(sv), e)} ${e}${unit('kN/m^2')}`));
    html += ord(sym.top, s1, e1) + ord(sym.bottom, s2, e2);
    return { html, idx, Ks, et, gamma, hText, s1, s2, e1, e2 };
  };
  // Welcher Druck zählt? Bleibt der Mindesterddruck bis zum Ende massgebend: Vergleich unten; beginnt eine neue Schicht gleich mit
  // dem Erddruck mit Kohäsion: Vergleich oben. Beides genügt, weil der Erddruck mit Kohäsion nach unten aufholt.
  const minCheck = (x, { idx, s1, s2, first }) => {
    const { p } = x;
    if (!p.min || !(p.c > 0) || !finite(p.Kmin) || !finite(p.sigmaC)) return '';
    const low = x.min && p.cutBelow === null;
    if (!low && !(first && !x.min)) return '';
    const [sv, svT, word] = low ? [x.sv[1], s2, sym.bottom] : [x.sv[0], s1, sym.top];
    const [net, least, ecText] = [p.K * sv - p.sigmaC, p.Kmin * sv, midText(p.sigmaC, d)];
    if (low ? least < net - 1e-9 : net < least - 1e-9) return '';
    const cmp = verdictTexts(low ? least : net, low ? net : least, true, d, 'ge');
    const [netText, leastText] = low ? [cmp.limit, cmp.value] : [cmp.value, cmp.limit];
    const U = unit('kN/m^2');
    const netEq = `K_{\\text{ah${p.nr}}} \\cdot \\sigma_{\\text{v,${word}}} - e_{\\text{c}} = ${plainNum(p.K)} \\cdot ${svT} - ${ecText} ${relation(p.K * Number(svT) - Number(ecText), netText)} ${netText}${U}`;
    if (low) {
      return ecLine({ p, ec: p.sigmaC }) + sk(id, eq(`${netEq} \\le e_{\\text{ah${idx},min,${word}}}`))
        + note(tx('Der Erddruck mit Kohäsion ist auch unten nicht grösser: Der Mindesterddruck bleibt massgebend.', 'The earth pressure with cohesion is not larger even at the bottom: the minimum earth pressure still governs.'));
    }
    return sk(id, eq(netEq) + eq(`K_{\\text{ah${p.nr},min}} \\cdot \\sigma_{\\text{v,${word}}} = ${plainNum(p.Kmin)} \\cdot ${svT} ${relation(p.Kmin * Number(svT), leastText)} ${leastText}${U}`))
      + note(tx('Der Erddruck mit Kohäsion ist schon oben nicht kleiner als der Mindesterddruck: Er ist in dieser Schicht massgebend.', 'The earth pressure with cohesion is not smaller than the minimum earth pressure even at the top: it governs in this layer.'));
  };
  let html = '';
  for (const side of ['active', 'passive']) {
    const passive = side === 'passive';
    const before = oldParts(side);
    const z0 = before.length ? before[before.length - 1].bottom : -Infinity;
    const strips = newParts(side).filter((p) => p.bottom > z0 + EPS).map((p) => {
      const from = Math.max(p.top, z0);
      const h = p.bottom - from;
      const min = !passive && p.governs === 'min' && finite(p.Kmin);
      const K = min ? p.Kmin : p.K;
      const sv = [p.sv + p.gammaEff * (from - p.top), p.sv + p.gammaEff * h + p.gammaEff * (from - p.top)];
      const ec = !min && p.c > 0 && finite(p.Ec) ? p.Ec / p.h : 0;
      const gross = ((K * (sv[0] + sv[1])) / 2) * h;
      return { p, from, h, min, K, sv, ec, gross, E: passive ? gross + ec * h : gross - K * q * h, Q: passive ? 0 : K * q * h, C: passive ? 0 : ec * h };
    });
    const nrs = [...new Set(strips.map((x) => x.p.nr))];
    if (nrs.length) shown = true;
    if (nrs.length) html += sub(passive ? tx('Erdwiderstand bis zur Fuge', 'Passive resistance down to the joint') : tx('Erddruck bis zur Fuge', 'Earth pressure down to the joint'));
    let last = null; // Spannung am Ende des Streifens darüber
    for (const nr of nrs) {
      const own = strips.filter((x) => x.p.nr === nr);
      const [was, is] = [sums(ofLayer(wall.pressures, side, nr)), sums(ofLayer(k.pressures, side, nr))];
      const diff = { E: is.E - was.E, Q: is.Q - was.Q, C: is.C - was.C };
      const strip = own.reduce((t, x) => ({ E: t.E + x.E, Q: t.Q + x.Q, C: t.C + x.C }), none());
      const tag = passive ? 'ph' : 'ah';
      const known = before.some((b) => b.nr === nr);
      ['E', 'Q', 'C'].forEach((key) => { added[side][key] += diff[key]; });
      if (!same(strip, diff)) {
        // Zugzone bis unter die Sohle: ganze Schicht mit t_0, Anteile wie in der Momententabelle
        const parts = newParts(side).filter((p) => p.nr === nr);
        const list = ofLayer(k.pressures, side, nr);
        const listSyms = pressureSymbols(list);
        if (list.length) {
          html += given(tx(`Schicht ${nr}: Der Druck ist oben nicht grösser als e_c (Zugzone), er beginnt erst unter der Sohle. Darum ist hier die ganze Schicht gerechnet, nicht nur der Streifen unter der Sohle:`,
            `Layer ${nr}: at the top the pressure is not larger than e_c (tension zone); it only begins below the base. The whole layer is therefore calculated here, not only the strip below the base:`));
        }
        parts.forEach((p, i) => {
          const x = { p, from: p.top, h: p.h, min: false, K: p.K, sv: [p.sv, p.sv + p.gammaEff * p.h], ec: p.sigmaC };
          const source = i > 0 ? tx('σ_v oben wie unten in der Teilschicht darüber', 'σ_v at the top as at the bottom of the sublayer above')
            : known ? tx('σ_v oben wie im Erddruck-Schritt dieser Schicht', 'σ_v at the top as in the earth pressure step of this layer') : topSource(passive, last, before);
          const o = ordinates(x, tag, known, source, i === 0);
          html += o.html + ecLine(x, passive);
          const mine = list.filter((y) => (y.piece || 0) === (p.piece || 0));
          if (!mine.length) {
            html += given(tx('Der Druck ist auch unten nicht grösser als e_c: Hier gibt es keinen Erddruck.', 'Even at the bottom the pressure is not larger than e_c: there is no earth pressure here.'));
          } else {
            const t0 = mine[0].tStart || 0;
            if (t0 > EPS) {
              const ecText = midText(p.sigmaC, d);
              const [t0t, hpt] = [fixed(t0, m3), fixed(mine[0].hPressure, m3)];
              html += sk(id, eq(`t_0 = \\dfrac{e_{\\text{c}} - e_{\\text{${tag}${o.idx},${sym.top}}}}{${o.gamma} \\cdot K_{\\text{${tag}${nr}}}} = \\dfrac{${ecText} - ${o.e1}}{${plainNum(p.gammaEff)} \\cdot ${plainNum(p.K)}} ${relation((Number(ecText) - Number(o.e1)) / (p.gammaEff * p.K), t0t)} ${t0t}${unit('m')}`)
                + eq(`h_p = h - t_0 = ${o.hText} - ${t0t} ${relation(Number(o.hText) - Number(t0t), hpt)} ${hpt}${unit('m')}`));
            }
            html += bridgeLines(ctx, { ...wall, pressures: mine }, { [side]: { parts } }, mine.map((y) => listSyms[list.indexOf(y)]), sym, id);
          }
          [, last] = x.sv;
        });
        const delta = (name, key, target, wanted) => {
          if (Math.abs(diff[key]) <= EPS) return;
          const own2 = list.filter(wanted);
          const sum = sumTex([...own2.map((y) => y.F), ...(Math.abs(was[key]) > EPS ? [-was[key]] : [])], d);
          const names = Math.abs(was[key]) > EPS ? '' : `${own2.map((y) => listSyms[list.indexOf(y)].tex).join(' + ')}${own2.length > 1 ? ' = ' : ''}`;
          html += sk(id, eq(plain(resultTex(name, `${names}${own2.length > 1 || !names ? sum.tex : ''}`, diff[key], d, 'kN/m', sum.calc))));
          target.push(diff[key]);
        };
        delta(`\\Delta E_{\\text{${tag}${nr}}}`, 'E', passive ? listed.P : listed.E, (y) => passive || (y.type !== 'surcharge' && y.type !== 'cohesion'));
        delta(`\\Delta E_{\\text{aq${nr}}}`, 'Q', listed.Q, (y) => !passive && y.type === 'surcharge');
        delta(`\\Delta E_{\\text{c${nr}}}`, 'C', listed.C, (y) => !passive && y.type === 'cohesion');
        continue;
      }
      own.forEach((x, i) => {
        const { p } = x;
        const { idx, Ks, et, hText, e1, e2, s1, s2, html: lines } = ordinates(x, tag, known, topSource(passive, last, before), i === 0);
        html += lines + ecLine(x, passive) + (passive ? '' : minCheck(x, { idx, s1, s2, first: i === 0 && !known }));
        const eSyms = `\\dfrac{e_{\\text{${et},${sym.top}}} + e_{\\text{${et},${sym.bottom}}}}{2}`;
        const mean = `\\dfrac{${e1} + ${e2}}{2}`;
        const eMean = (Number(e1) + Number(e2)) / 2;
        const ecText = midText(x.ec, d);
        if (passive) {
          html += sk(id, eq(plain(resultTex(`\\Delta E_{\\text{ph${idx}}}`, x.ec > 0 ? `\\left(${eSyms} + e_{\\text{c}}\\right) \\cdot h = \\left(${mean} + ${ecText}\\right) \\cdot ${hText}` : `${eSyms} \\cdot h = ${mean} \\cdot ${hText}`, x.E, d, 'kN/m', (eMean + (x.ec > 0 ? Number(ecText) : 0)) * Number(hText)))));
          listed.P.push(x.E);
        } else {
          const eq0 = midText(x.K * q, d);
          if (x.Q > EPS) {
            html += sk(id, eq(plain(resultTex(`\\Delta E_{\\text{aq${idx}}}`, `${Ks} \\cdot q \\cdot h = ${plainNum(x.K)} \\cdot ${plainNum(q)} \\cdot ${hText}`, x.Q, d, 'kN/m', x.K * q * Number(hText)))));
            listed.Q.push(x.Q);
          }
          html += sk(id, eq(plain(resultTex(`\\Delta E_{\\text{ah${idx}}}`, x.Q > EPS ? `\\left(${eSyms} - ${Ks} \\cdot q\\right) \\cdot h = \\left(${mean} - ${eq0}\\right) \\cdot ${hText}` : `${eSyms} \\cdot h = ${mean} \\cdot ${hText}`, x.E, d, 'kN/m', (eMean - (x.Q > EPS ? Number(eq0) : 0)) * Number(hText)))));
          listed.E.push(x.E);
          if (x.C > EPS) {
            html += sk(id, eq(plain(resultTex(`\\Delta E_{\\text{c${idx}}}`, `e_{\\text{c}} \\cdot h = ${ecText} \\cdot ${hText}`, x.C, d, 'kN/m', Number(ecText) * Number(hText)))));
            listed.C.push(x.C);
          }
        }
        last = x.sv[1];
      });
    }
  }
  // Summen bis zur Fuge: Wert aus dem Gleiten in der Sohle plus die Streifen
  const total = (name, from, was, list, is, part) => { // part: Zeichen der Streifen, jede Summe hat ihr eigenes ΣΔE
    const all = [was, ...list];
    const sum = sumTex(all, d);
    return sk(id, eq(plain(resultTex(name, list.length ? `${from} + \\Sigma \\Delta E_{\\text{${part}}} = ${sum.tex}` : from, is, d, 'kN/m', list.length ? sum.calc : was))));
  };
  const split = k.ESurcharge > 0 || k.EWater > 0;
  html += sub(tx('Waagrechte Kräfte bis zur Fuge', 'Horizontal forces down to the joint'));
  html += total(split ? JOINT_SYM.E : JOINT_SYM.total, s.ESurcharge > 0 || s.EWater > 0 ? DRIVE_SYM.E : DRIVE_SYM.total, s.EEarth, listed.E, k.EEarth, 'ah');
  if (k.ESurcharge > 0) html += total(JOINT_SYM.q, DRIVE_SYM.q, s.ESurcharge, listed.Q, k.ESurcharge, 'aq');
  if (k.ECoh > 0) html += total(JOINT_SYM.c, DRIVE_SYM.c, s.ECoh, listed.C, k.ECoh, 'c');
  if (k.atHeel && shown && !listed.E.length && !listed.Q.length && !listed.C.length) html += note(tx('Von hinten kommt nichts dazu: Der Erddruck reicht schon beim Gleiten in der Sohle bis zur Ferse.', 'Nothing is added from behind: the earth pressure already reaches down to the heel for sliding in the base.'));
  if (k.EWater > 0) {
    const water = k.ep.water || {};
    const [w, hw] = [midText(10 * water.hw, d), fixed(water.hw, inputDigits([water.hw], ctx.mid))];
    const H = ctx.model ? ctx.model.H : k.ep.H;
    const [zt, ht] = [fixed(k.depth, m3), fixed(H, inputDigits([H], ctx.mid))];
    const value = (10 * water.hw * water.hw) / 2 + 10 * water.hw * Math.max(0, k.depth - H);
    html += sk(id, eq(Math.abs(value - k.EWater) < 1e-6 * Math.max(1, value)
      ? plain(resultTex(JOINT_SYM.w, `\\dfrac{w \\cdot h_w}{2} + w \\cdot (z_{\\text{UK}} - H) = \\dfrac{${w} \\cdot ${hw}}{2} + ${w} \\cdot (${zt} - ${ht})`, k.EWater, d, 'kN/m', (Number(w) * Number(hw)) / 2 + Number(w) * (Number(zt) - Number(ht))))
      : `${JOINT_SYM.w} = ${fixed(k.EWater, d)}${unit('kN/m')}`));
  }
  if (s.EWater > 0 || k.EWater > 0) {
    html += note(k.EWater > 0
      ? tx('Bis zur Fuge drückt das Wasser von hinten und von vorn; unter dem Gelände vor der Mauer bleibt der Überdruck w = γ_w · h_w (Schritt „Wasserdruck“).', 'Down to the joint the water presses from behind and from the front; below the ground in front of the wall the excess pressure w = γ_w · h_w remains (step “Water pressure”).')
      : tx('Bis zur Fuge drückt das Wasser von hinten und von vorn gleich stark: Es bleibt kein Überdruck.', 'Down to the joint the water presses equally from behind and from the front: no excess pressure remains.'));
  }
  if (k.atHeel && k.EWater < s.EWater - EPS) html += note(tx('Beim Gleiten in der Sohle war E_w grösser: Dort drückt das Wasser von vorn nicht bis zur Tiefe der Ferse.', 'For sliding in the base E_w was larger: there the water from the front does not press down to the depth of the heel.'));
  if (k.EPass > 0) html += total('E_{\\text{ph,UK}}', 'E_{\\text{ph}}', s.EPass, listed.P, k.EPass, 'ph');
  if (!shown) html += note(tx('Bis zu dieser Tiefe reichen Erddruck und Erdwiderstand schon beim Gleiten in der Sohle; es kommt nichts dazu.', 'The earth pressure and the passive resistance already reach this depth for sliding in the base; nothing is added.'));
  return html;
}

// „1 und 2“, „1, 2 und 3“
const listText = (items, and) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}` : String(items[0]));

// Tiefster Punkt von Nocke und Ferse: Dort liegt die waagrechte Fuge (ohne Nocke immer an der Ferse)
const lowEdge = (level) => (level.atHeel ? ['Fersenunterkante', 'heel underside'] : ['Nockenunterkante', 'key underside']);

// Waagrechte Fuge auf der Höhe der Nockenunterkante, bei geneigter Sohle ohne Nocke auf der Höhe der Fersenunterkante
// (Entscheide 26.12.2026, retaining-wall.js sliding.level): zwischen den lotrechten Ebenen durch Spornspitze und Fersenende;
// der Boden zwischen Sohle und Fuge geht mit. Am Schluss der Vergleich aller Fugen: Der kleinste F_G zählt.
function levelSlidingStep(ctx, wall, ep, sym) {
  const s = wall.sliding;
  const k = s.level;
  const { d, mid: m, m3 } = ctx;
  const g = wall.geometry;
  const id = 'level';
  const inclined = g.soleAngle > 0 && g.drop > EPS;
  const aS = inclined ? plainNum(g.soleAngle) : '';
  const lenText = (value) => fixed(value, inputDigits([value], m));
  const key = g.key;
  const [lowDe, lowEn] = lowEdge(k);
  const F = 'F_{G,\\text{UK}}';
  let body = note(tx(
    `Die Mauer kann auch waagrecht auf der Höhe der ${lowDe} gleiten: Der ganze Boden zwischen Sohle und Fuge geht mit. Die Fuge reicht von der lotrechten Ebene durch die Spornspitze bis zu jener durch das Fersenende; hier reibt Boden auf Boden.`,
    `The wall can also slide horizontally at the level of the ${lowEn}: all the soil between the base and the joint moves with it. The joint runs from the vertical plane through the toe tip to that through the heel end; here soil slides on soil.`,
  ));
  body += given(`${escapeHtml(L('Boden an der Fuge: Schicht', 'Soil at the joint: layer'))} ${k.layer.nr}${k.border ? escapeHtml(L(` (an der Grenze zu Schicht ${k.border.nr})`, ` (at the boundary with layer ${k.border.nr})`)) : ''}, φ = ${plainNum(k.layer.phi)}°, c = ${plainNum(k.layer.c)} kN/m²; ${escapeHtml(L('Faktoren wie beim Gleiten in der Sohle', 'factors as for sliding in the base'))}.`);
  // Tiefe der Fuge: tiefster Punkt der Nocke (hinten), bei stark geneigter Sohle und ohne Nocke die Ferse
  const dzT = fixed(k.dz, inclined ? m3 : inputDigits([k.dz], m));
  const dzS = '\\Delta z_{\\text{UK}}';
  if (k.atHeel) {
    body += sk(id, eq(plain(resultTex(dzS, `\\Delta h_s = b \\cdot \\tan \\alpha_s = ${lenText(k.l)} \\cdot \\tan ${aS}^{\\circ}`, k.dz, m3, 'm', Number(lenText(k.l)) * Math.tan((g.soleAngle * Math.PI) / 180)))));
    if (key) body += note(tx('Die Ferse reicht hier tiefer als die Nocke: Die Fuge liegt auf der Höhe der Fersenunterkante, damit sie nicht durch den Beton läuft.', 'The heel reaches deeper than the key here: the joint lies at the level of the heel underside, so that it does not cut through the concrete.'));
  } else if (inclined) {
    const [aN, bN, tN] = [key.x, key.b, key.t].map(lenText);
    body += sk(id, eq(plain(resultTex(dzS, `(a_N + b_N) \\cdot \\tan \\alpha_s + t_N = (${aN} + ${bN}) \\cdot \\tan ${aS}^{\\circ} + ${tN}`, k.dz, m3, 'm', (Number(aN) + Number(bN)) * Math.tan((g.soleAngle * Math.PI) / 180) + Number(tN)))));
    body += note(tx('Δz_UK: Tiefe der hinteren Unterkante der Nocke unter der Spornspitze – das ist ihr tiefster Punkt.', 'Δz_UK: depth of the rear underside edge of the key below the toe tip – its lowest point.'));
  } else {
    body += sk(id, eq(`${dzS} = t_N = ${dzT}${unit('m')}`));
  }
  const Dt = lenText(g.D);
  body += sk(id, eq(plain(resultTex('z_{\\text{UK}}', `D + ${dzS} = ${Dt} + ${dzT}`, k.depth, inclined ? m3 : inputDigits([k.depth], m), 'm', Number(Dt) + Number(dzT)))));
  // Boden zwischen Sohle und Fuge
  const faces = k.block.faces;
  const na = inputDigits(faces.map((f) => f.A), m);
  const place = { front: L('vor der Nocke', 'in front of the key'), under: L('unter der Nocke', 'below the key'), rear: L('hinter der Nocke', 'behind the key'), sole: L('unter der Sohle', 'below the base') };
  const wetText = L(', im Wasser', ', in water');
  body += sub(tx('Boden zwischen Sohle und Fuge', 'Soil between the base and the joint'));
  if (faces.length) {
    // Teilbreiten: wo Schichtgrenze und Wasserspiegel die geneigte Sohle schneiden
    const cuts = k.block.cuts || [];
    cuts.forEach((cut, i) => {
      const xi = cuts.length > 1 ? `x_{${i + 1}}` : 'x';
      const xn = cuts.length > 1 ? `x_${i + 1}` : 'x';
      const [zT, tT] = [lenText(cut.z), cut.under ? lenText(key.t) : ''];
      const whatDe = cut.kind === 'water' ? 'Der Wasserspiegel' : `Die Grenze der Schichten ${cut.nr} und ${cut.next}`;
      const whatEn = cut.kind === 'water' ? 'The water level' : `The boundary of layers ${cut.nr} and ${cut.next}`;
      body += given(tx(`${whatDe} (z = ${zT} m) schneidet die ${cut.under ? 'Unterseite der Nocke' : 'Sohle'} bei ${xn}, gemessen ab der Spornspitze:`, `${whatEn} (z = ${zT} m) meets the ${cut.under ? 'underside of the key' : 'base'} at ${xn}, measured from the toe tip:`));
      body += sk(id, eq(plain(resultTex(xi, `\\dfrac{z - D${cut.under ? ' - t_N' : ''}}{\\tan \\alpha_s} = \\dfrac{${zT} - ${lenText(g.D)}${cut.under ? ` - ${tT}` : ''}}{\\tan ${aS}^{\\circ}}`, cut.x, m3, 'm', (Number(zT) - Number(lenText(g.D)) - (cut.under ? Number(tT) : 0)) / Math.tan((g.soleAngle * Math.PI) / 180)))));
    });
    const rows = faces.map((f, i) => row([
      td(`${partNo(i + 1)}${escapeHtml(`${upper(place[f.place])}, ${L('Schicht', 'layer')} ${f.nr}${f.wet ? wetText : ''}`)}${cellLines(polygonForm(f.points, m))}`),
      td(plainNum(f.gamma), 'num'), td(htmlNum(f.A, na), 'num'), td(htmlNum(f.G, d), 'num'),
    ], '', id));
    rows.push(row([td('Σ'), td(''), td(htmlNum(k.block.A, na), 'num'), td(htmlNum(k.block.G, d), 'num')], 'sum', id));
    body += tableHtml([th(escapeHtml(L('Erdkörper (Masse in m)', 'Soil body (dimensions in m)'))), th('γ [kN/m³]', true), th('A<sub>i</sub> [m²]', true), th('G<sub>i</sub> = γ·A<sub>i</sub> [kN/m]', true)], rows);
    const split = new Set(faces.map((f) => `${f.nr} ${f.wet}`)).size > 1; // Teile, die nur bis zu einer Schichtgrenze oder zum Wasserspiegel reichen
    if (inclined) body += given(tx(`Die Höhe dieses Bodens nimmt zur Ferse hin ab: an der Stelle x ist sie Δz_UK − x·tan α_s${key ? ', unter der Nocke um t_N weniger' : ''}.${split ? ' Reicht ein Teil nur bis zu einer Grenze in der Tiefe z, steht z − D statt Δz_UK.' : ''}`, `The height of this soil decreases towards the heel: at the position x it is Δz_UK − x·tan α_s${key ? ', below the key less by t_N' : ''}.${split ? ' If a part only reaches a boundary at the depth z, z − D takes the place of Δz_UK.' : ''}`));
    body += roundedSum([[faces.map((f) => f.G), k.block.G, d], [faces.map((f) => f.A), k.block.A, na]], faces.map((f) => [f.gamma, f.A, f.G, 6, na, d]));
  }
  const gSum = sumTex(faces.map((f) => f.G), d);
  body += sk(id, eq(plain(resultTex('G_B', faces.length > 1 ? `\\Sigma G_i = ${gSum.tex}` : '', k.block.G, d, 'kN/m', faces.length > 1 ? gSum.calc : k.block.G))));
  // Auftrieb: Fläche unter dem Wasserspiegel mal γ_w (Entscheid 26.12.2026: Wasserdruck mit γ_U, nicht γ′ mit γ_G,stb)
  const wet = faces.filter((f) => f.wet);
  const buoyant = k.buoyancy > EPS;
  const Bb = fixed(k.buoyancy || 0, d);
  if (buoyant) {
    const wSum = sumTex(wet.map((f) => f.A), na);
    const Aw = fixed(k.block.Awet, na);
    body += sk(id, eq(plain(resultTex('A_w', wet.length > 1 ? `\\Sigma A_{i,w} = ${wSum.tex}` : '', k.block.Awet, na, 'm^2', wet.length > 1 ? wSum.calc : k.block.Awet)))
      + eq(plain(resultTex('U_B', `\\gamma_w \\cdot A_w = 10 \\cdot ${Aw}`, k.buoyancy, d, 'kN/m', 10 * Number(Aw)))));
    body += note(tx('A_w: Teil dieses Bodens unter dem Wasserspiegel, U_B sein Auftrieb. U aus der Sohle und U_B zusammen sind der Wasserdruck auf die Fuge.', 'A_w: part of this soil below the water level, U_B its buoyancy. U from the base and U_B together are the water pressure on the joint.'));
  }
  // Lotrecht: Eigenlast mit γ_G,stb, Auftrieb und Sohlwasserdruck mit γ_U
  body += sub(tx('Lotrechte Kräfte', 'Vertical forces'));
  const [Vs, Gb, V, Vd] = [s.N, k.block.G, k.V, k.Nd].map((v) => fixed(v, d));
  const gG = factorText(k.gammaG);
  body += sk(id, eq(plain(resultTex('V', `${inclined ? 'V' : 'N'}_{\\text{${L('Sohle', 'base')}}} + G_B = ${Vs} + ${Gb}`, k.V, d, 'kN/m', Number(Vs) + Number(Gb)))));
  body += sk(id, eq(plain(resultTex('V_d', `\\gamma_{G,\\text{stb}} \\cdot V${buoyant ? ' - \\gamma_U \\cdot U_B' : ''} = ${gG} \\cdot ${V}${buoyant ? ` - ${factorText(k.gammaU)} \\cdot ${Bb}` : ''}`, k.Nd, d, 'kN/m', k.gammaG * Number(V) - (buoyant ? k.gammaU * Number(Bb) : 0)))));
  if (buoyant) body += note(tx(`Der Auftrieb ist Wasserdruck und zählt wie U mit γ_U = ${factorText(k.gammaU)}; das Gewicht zählt voll (γ) mit γ_G,stb = ${gG}.`, `The buoyancy is water pressure and counts with γ_U = ${factorText(k.gammaU)} like U; the weight counts in full (γ) with γ_G,stb = ${gG}.`));
  const withU = k.U > 0;
  // anhebender Erddruck bis zur Fuge (Entscheid 28.12.2026): V′_d = V_d − E_av,UK,d
  const lift = k.lift && k.lift.design > 0 ? k.lift : null;
  const red = () => {
    const S = eavSymbols(k.lift, 'UK');
    const parts = ['soil', 'q', 'w'].map((key) => ({ key, items: eavGroup(k.lift, key) })).filter((part) => part.items.length);
    let out = given(`${tx(`${L(...eavName(wall.vertical))} hebt die Mauer an. Bis zur Fuge zählen die Anteile, die unten stehen, mit den Winkeln θ_i aus dem`, `${L(...eavName(wall.vertical))} lifts the wall. Down to the joint the components listed below count, with the angles θ_i from the`)} ${STEP_LIFT()}:`);
    for (const part of parts) {
      const line = eavSpelled(ctx, part.items);
      out += sk(id, eq(plain(resultTex(S.force[part.key], `\\Sigma E_{h,i} \\cdot \\tan \\theta_i = ${line.tex}`, part.items.reduce((t, item) => t + item.V, 0), d, 'kN/m', line.calc))));
    }
    out += liftLine(ctx, wall, 'E_{\\text{av,UK},d}', lift, S.force, 'kN/m', id);
    return out + sk(id, eq(plain(resultTex("V'_d", `V_d - E_{\\text{av,UK},d} = ${Vd} - ${fixed(lift.design, d)}`, k.Nd - lift.design, d, 'kN/m', Number(Vd) - Number(fixed(lift.design, d))))));
  };
  if (lift) body += red();
  const Vr = lift ? fixed(k.Nd - lift.design, d) : Vd;
  const vdT = lift ? "V'_d" : 'V_d';
  if (withU) {
    const U = fixed(wall.uplift.U, d);
    const cos = inclined ? Math.cos((g.soleAngle * Math.PI) / 180) : 1;
    const raw = Number(Vr) - k.gammaU * Number(U) * cos;
    const mid = `${vdT} - \\gamma_U \\cdot U${inclined ? ' \\cdot \\cos \\alpha_s' : ''} = ${Vr} - ${factorText(k.gammaU)} \\cdot ${U}${inclined ? ` \\cdot \\cos ${aS}^{\\circ}` : ''}`;
    body += sk(id, eq(plain(resultTex("N'", raw < 0 ? `\\max(0,\\ ${mid})` : mid, k.N, d, 'kN/m', Math.max(0, raw)))));
    if (inclined) body += note(tx('U steht senkrecht auf der geneigten Sohle; auf die waagrechte Fuge wirkt sein lotrechter Anteil U·cos α_s.', 'U is normal to the inclined base; its vertical component U·cos α_s acts on the horizontal joint.'));
  }
  const capped = !withU && Number(Vr) < 0; // anheben kann mehr, als an Gewicht da ist: Dann drückt nichts auf die Fuge
  if (capped) body += sk(id, eq(plain(resultTex("N'", `\\max(0,\\ ${vdT}) = \\max(0,\\ ${Vr})`, k.N, d, 'kN/m', 0))));
  // Waagrecht: Erddruck, Wasser und Erdwiderstand bis zur Fuge
  body += jointForces(ctx, wall, ep, sym);
  const dv = slidingDrive(k, wall);
  const dd = driveDesign(dv, d, JOINT_SYM);
  const f = factorText(k.EPassFactor);
  const Ep = fixed(k.EPass, d);
  const withP = k.EPass > 0;
  body += sk(id, eq(plain(resultTex('H_d', `${dd.sym}${withP ? ` - ${f} \\cdot E_{\\text{ph,UK}}` : ''} = ${dd.mid}${withP ? ` - ${f} \\cdot ${Ep}` : ''}`, k.Td, d, 'kN/m', dd.calc - (withP ? k.EPassFactor * Number(Ep) : 0)))));
  body += cohesionRestNote(dv);
  // Widerstand: volle Reibung Boden auf Boden, Kohäsion auf der gedrückten Breite (Entscheid 26.12.2026)
  const Nt = withU || capped ? fixed(k.N, d) : Vr;
  const phi = plainNum(k.layer.phi);
  let rSym = `${withU || capped ? "N'" : vdT} \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}`;
  let rNum = `${Nt} \\cdot \\dfrac{\\tan ${phi}^{\\circ}}{${factorText(s.gammaPhi)}}`;
  let rCalc = Number(Nt) * (Math.tan((k.layer.phi * Math.PI) / 180) / s.gammaPhi);
  const gaping = finite(k.bc) && k.bc < k.l - 1e-9;
  if (k.Rcohesion > 0) {
    const b = gaping ? fixed(s.cohesionWidth.L, m3) : lenText(k.l);
    const tilt = gaping && inclined; // b_c ist längs der geneigten Sohle gemessen
    rSym += ` + \\dfrac{c \\cdot ${gaping ? 'b_c' : 'b'}${tilt ? ' \\cdot \\cos \\alpha_s' : ''}}{\\gamma_c}`;
    rNum += ` + \\dfrac{${plainNum(k.layer.c)} \\cdot ${b}${tilt ? ` \\cdot \\cos ${aS}^{\\circ}` : ''}}{${factorText(s.gammaC)}}`;
    rCalc += (k.layer.c * Number(b) * (tilt ? Math.cos((g.soleAngle * Math.PI) / 180) : 1)) / s.gammaC;
  }
  body += sk(id, eq(plain(resultTex('R_d', `${rSym} = ${rNum}`, k.Rd, d, 'kN/m', rCalc))));
  if (k.border) {
    body += note(tx(`Die Fuge liegt genau auf der Grenze der Schichten ${listText(k.border.nrs, 'und')}. Es zählt die Schicht mit dem kleineren Widerstand: Schicht ${k.layer.nr} (mit Schicht ${k.border.nr} wäre R_d = ${fixed(k.border.Rd, d)} kN/m).`, `The joint lies exactly on the boundary of layers ${listText(k.border.nrs, 'and')}. The layer with the smaller resistance counts: layer ${k.layer.nr} (with layer ${k.border.nr} R_d would be ${fixed(k.border.Rd, d)} kN/m).`));
  }
  if (!k.cohesionUsed && k.layer.c > 0) {
    body += note(tx('Die Kohäsion ist nicht angesetzt (Haken „Kohäsion in der Sohle beim Gleiten ansetzen“ aus): Der Widerstand kommt nur aus der Reibung.', 'The cohesion is not used (option “Use cohesion in the base for sliding” off): the resistance comes from friction only.'));
  } else if (gaping && k.layer.c > 0) {
    body += note(tx('Die Sohle klafft: Auch hier zählt die Kohäsion nur auf der gedrückten Breite b_c aus dem Gleiten in der Sohle. Wo die Sohle klafft, drückt die Mauer nicht auf die Fuge.', 'The base opens: here too the cohesion counts only on the compressed width b_c from the sliding check in the base. Where the base opens, the wall does not press on the joint.'));
  } else if (k.Rcohesion > 0) {
    body += note(tx('Die ganze Sohle ist gedrückt: Die Kohäsion wirkt auf der ganzen Breite b, in dieser Fuge liegt Boden auf Boden.', 'The whole base is in compression: the cohesion acts over the whole width b, in this joint soil lies on soil.'));
  }
  if (k.trivial) {
    body += sk(id, res(`${F} = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`), true);
    body += note(tx('H_d ≤ 0: Der Erdwiderstand hält den Schub allein.', 'H_d ≤ 0: the passive resistance alone holds the thrust.'));
  } else {
    const [a, b] = [fixed(k.Rd, d), fixed(k.Td, d)];
    body += sk(id, res(`${resultTex(F, `\\dfrac{R_d}{H_d} = \\dfrac{${a}}{${b}}`, k.F, safetyDigits(k.F, k.ok, m), '', Number(a) / Number(b))} ${k.ok ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(k.ok)}`), k.ok);
  }
  // Vergleich aller Fugen: der kleinste F_G zählt
  body += sub(tx('Massgebende Fuge', 'Governing surface'));
  const all = [[`F_{G,\\text{${L('Sohle', 'base')}}}`, s.F, s.soleOk], ...(s.deep && !s.deep.skipped ? [['F_{G,N}', s.deep.F, s.deep.ok]] : []), [F, k.F, k.ok]];
  const fText = (value, ok) => (value === Infinity ? '\\infty' : fixed(value, safetyDigits(value, ok, Math.max(2, m))));
  body += sk(`${id} F_G`, res(`F_G = \\min(${all.map(([name]) => name).join(',\\ ')}) = \\min(${all.map(([, value, ok]) => fText(value, ok)).join(',\\ ')}) = ${underlined(fText(s.Fgoverning, s.ok))}${checkMark(s.ok)}`), s.ok);
  body += note(s.governing === 'level' ? tx(`Massgebend ist die waagrechte Fuge auf der Höhe der ${lowDe}.`, `The horizontal surface at the level of the ${lowEn} governs.`)
    : s.governing === 'deep' ? tx('Massgebend ist die tiefere Fuge unter der Schubnocke.', 'The deeper sliding surface below the shear key governs.')
      : tx('Massgebend bleibt das Gleiten in der Sohle.', 'Sliding in the base still governs.'));
  body += withoutEavNote(ctx, wall);
  body += indexNote('', `F_G,UK: safety against sliding along the horizontal surface at the ${lowEn} (UK from German “Unterkante”).`);
  if (ctx.explain) {
    body += why(tx('Warum eine waagrechte Fuge?', 'Why a horizontal surface?'), [
      k.atHeel ? tx(`In der geneigten Sohle müsste die Mauer hinaufgleiten – das hilft ihr. Der Boden unter der Sohle ist aber nicht fester als jener daneben: Die Mauer kann ihn${key ? ' samt der Nocke' : ''} mitnehmen und auf der Höhe der Ferse waagrecht wegrutschen. Dort fehlt die Hilfe der Neigung. Dafür zählen das Gewicht dieses Bodens und der Erdwiderstand bis zur Tiefe der Ferse mit. ${key ? 'Die Nocke hilft in dieser Fuge kaum, weil die Ferse tiefer reicht als sie.' : 'Trotzdem ist meist diese Fuge massgebend.'}`,
        `In the inclined base the wall would have to slide uphill – that helps it. But the soil below the base is no stronger than the soil next to it: the wall can carry it along${key ? ' together with the key' : ''} and slip away horizontally at the level of the heel. There the help of the inclination is missing. In return the weight of this soil and the passive resistance down to the heel depth count. ${key ? 'The key hardly helps in this surface because the heel reaches deeper than the key.' : 'Even so this surface usually governs.'}`)
      : tx('Die Nocke verhindert, dass die Mauer auf der Sohle weggleitet. Der Boden, den die Nocke festhält, kann aber mit der Mauer zusammen wegrutschen: auf der Höhe der Nockenunterkante. Dort hält volle Reibung Boden auf Boden, dazu kommt das Gewicht des mitgenommenen Bodens. Dafür schiebt der Erddruck bis zu dieser grösseren Tiefe. Eine tiefere Nocke bringt darum vor allem mehr Erdwiderstand vor der Mauer.',
        'The key prevents the wall from sliding off along its base. But the soil held by the key can slip away together with the wall: at the level of the key underside. There the full friction of soil on soil acts, and the weight of the soil carried along is added. In return the earth pressure pushes down to this greater depth. A deeper key therefore mainly gives more passive resistance in front of the wall.'),
    ]);
  }
  addStep(ctx, k.atHeel ? L('Gleiten in der waagrechten Fuge (Unterkante Ferse)', 'Sliding along the horizontal surface (heel underside)') : L('Gleiten in der waagrechten Fuge (Unterkante Nocke)', 'Sliding along the horizontal surface (key underside)'), body);
  sketchLast(ctx, 'levelSliding', { wall, model: ctx.model, decimals: d });
}

// Sohldruck ohne q mit Kohäsion: Der Druck beginnt ohne q tiefer, und der Mindesterddruck gilt bis in grössere Tiefe. Je
// Schicht, die sich über den Wegfall von E_aq hinaus ändert: Teilschichten ohne q (s0.active, retaining-wall.js), Ordinaten,
// Kräfte und Momente um die Spornspitze. Leer, wenn nur E_aq wegfällt.
function changedEarth(ctx, wall, ep, s0, parts0, sym) {
  const d = ctx.d;
  const m3 = ctx.m3;
  const q = wall.surcharge && finite(wall.surcharge.q) ? wall.surcharge.q : ctx.model && finite(ctx.model.q) ? ctx.model.q : 0;
  const of = (list, a) => list.filter((p) => p.side === 'active' && p.type !== 'surcharge' && p.nr === a.nr && (p.piece || 0) === (a.piece || 0));
  const sums = (list) => list.reduce((s, p) => [s[0] + (p.resisting ? -1 : 1) * p.F, s[1] + (p.resisting ? -1 : 1) * p.F * p.y], [0, 0]);
  const partsOf = (side) => ((side && side.parts) || []).filter((a) => a.h > 0);
  const before = partsOf(ep && ep.active);
  const after = partsOf(s0.active);
  const near = (u, v) => Math.abs(u - v) <= 1e-6;
  const same = (a) => before.some((o) => {
    if (o.nr !== a.nr || !near(o.top, a.top) || !near(o.bottom, a.bottom)) return false;
    const [x, y] = [sums(of(wall.pressures, o)), sums(of(parts0, a))];
    return near(x[0], y[0]) && near(x[1], y[1]);
  });
  const layers = [...new Set(after.filter((a) => !same(a)).map((a) => a.nr))];
  if (!layers.length || !(q > 0)) return { html: '', rest: false };
  const syms = pressureSymbols(parts0);
  const UP = unit('kN/m^2');
  const svE = `\\sigma_{\\text{v,${L('gleich', 'equal')}}}`;
  let html = '';
  const rows = [];
  let shortened = false;
  for (const nr of layers) {
    const list = after.filter((a) => a.nr === nr);
    const cutAt = list.findIndex((a) => a.cutBelow === 'min');
    html += sub(tx(`Erddruck Schicht ${nr} ohne q`, `Earth pressure layer ${nr} without q`));
    if (cutAt >= 0) {
      const a = list[cutAt];
      const [Kt, Kmt] = [plainNum(a.K), plainNum(a.Kmin)];
      const [ec, sE, sT] = [midText(a.sigmaC, d), midText(a.sv + a.gammaEff * a.h, d), midText(a.sv + q, d)];
      const [zT, zE] = [fixed(a.top, m3), fixed(a.bottom, m3)];
      const [Ks, Kms] = [`K_{\\text{ah${nr}}}`, `K_{\\text{ah${nr},min}}`];
      const word = L('gleich', 'equal');
      const labels = (part) => part.map((x) => pieceNr(x)).join(L(' und ', ' and '));
      html += given(tx('Mindesterddruck und Erddruck mit Kohäsion sind bei σ_v,gleich gleich gross. Ohne q ist diese Spannung erst tiefer erreicht:', 'The minimum earth pressure and the earth pressure with cohesion are equal at σ_v,equal. Without q this stress is only reached deeper down:'));
      html += eq(`${svE} = \\dfrac{e_{\\text{c}}}{${Ks} - ${Kms}} = \\dfrac{${ec}}{${Kt} - ${Kmt}} ${relation(Number(ec) / (a.K - a.Kmin), sE)} ${sE}${UP}`);
      html += eq(`z_{\\text{${word}}} = z_{\\text{${sym.top}}} + \\dfrac{${svE} - (\\sigma_{\\text{v,${sym.top}}} - q)}{${a.wet ? "\\gamma'" : '\\gamma'}} = ${zT.startsWith('-') ? `(${zT})` : zT} + \\dfrac{${sE} - (${sT} - ${plainNum(q)})}{${plainNum(a.gammaEff)}} ${relation(Number(zT) + (Number(sE) - Number(sT) + q) / a.gammaEff, zE)} ${zE}${unit('m')}`);
      html += given(tx(`Darüber zählt der Mindesterddruck (ohne q Schicht ${labels(list.slice(0, cutAt + 1))}), darunter der Erddruck mit Kohäsion (ohne q Schicht ${labels(list.slice(cutAt + 1))}).`,
        `Above it the minimum earth pressure counts (without q ${cutAt > 0 ? 'layers' : 'layer'} ${labels(list.slice(0, cutAt + 1))}), below it the earth pressure with cohesion (without q ${list.length - cutAt > 2 ? 'layers' : 'layer'} ${labels(list.slice(cutAt + 1))}).`));
    }
    list.forEach((a, i) => {
      const mine = of(parts0, a);
      const idx = pieceNr(a);
      const K = a.K;
      const isMin = a.governs === 'min';
      const Kx = isMin ? a.Kmin : K;
      const Ks = isMin ? `K_{\\text{ah${a.nr},min}}` : `K_{\\text{ah${a.nr}}}`;
      const tag = isMin ? `ah${idx},min` : `ah${idx}`;
      // σ_v ohne q oben und unten; an der Kreuzung ist es σ_v,gleich, sonst die Spannung von oben weniger q
      const [vT, vB] = [a.sv, a.sv + a.gammaEff * a.h];
      const crossT = i > 0 && list[i - 1].cutBelow === 'min';
      const crossB = a.cutBelow === 'min';
      const [sT, sB] = sameSteps(d, midText(crossT ? vT : vT + q, d), midText(crossB ? vB : vB + q, d));
      const svOf = (word, cross) => (cross ? svE : `(\\sigma_{\\text{v,${word}}} - q)`);
      const svNum = (sv, cross) => (cross ? sv : `(${sv} - ${plainNum(q)})`);
      const svCalc = (sv, cross) => Number(sv) - (cross ? 0 : q);
      const [e1, e2] = sameSteps(d, midText(Kx * vT, d), midText(Kx * vB, d));
      const ord = (word, sv, cross, text) => eq(`e_{\\text{${tag},${word}}} = ${Ks} \\cdot ${svOf(word, cross)} = ${plainNum(Kx)} \\cdot ${svNum(sv, cross)} ${relation(Kx * svCalc(sv, cross), text)} ${text}${UP}`);
      if (list.length > 1) html += given(tx(`Schicht ${idx} ohne q, z = ${fixed(a.top, m3)} – ${fixed(a.bottom, m3)} m, h = ${fixed(a.h, m3)} m:`, `Layer ${idx} without q, z = ${fixed(a.top, m3)} – ${fixed(a.bottom, m3)} m, h = ${fixed(a.h, m3)} m:`));
      html += ord(sym.top, sT, crossT, e1) + ord(sym.bottom, sB, crossB, e2);
      const ec = midText(finite(a.sigmaC) ? a.sigmaC : 0, d);
      if (a.min && cutAt < 0) {
        // Schicht ohne Kreuzung: ein Vergleich genügt. K_ah > K_ah,min, der Erddruck mit Kohäsion holt nach unten auf
        const low = isMin;
        const [sv, svT, word] = low ? [vB, sB, sym.bottom] : [vT, sT, sym.top];
        const [net, least] = [K * sv - a.sigmaC, a.Kmin * sv];
        const cmp = verdictTexts(low ? least : net, low ? net : least, true, d, 'ge');
        const [netText, leastText] = low ? [cmp.limit, cmp.value] : [cmp.value, cmp.limit];
        const netEq = `K_{\\text{ah${a.nr}}} \\cdot (\\sigma_{\\text{v,${word}}} - q) - e_{\\text{c}} = ${plainNum(K)} \\cdot (${svT} - ${plainNum(q)}) - ${ec} ${relation(K * (Number(svT) - q) - Number(ec), netText)} ${netText}${UP}`;
        const minEq = `K_{\\text{ah${a.nr},min}} \\cdot (\\sigma_{\\text{v,${word}}} - q) = ${plainNum(a.Kmin)} \\cdot (${svT} - ${plainNum(q)}) ${relation(a.Kmin * (Number(svT) - q), leastText)} ${leastText}${UP}`;
        if (low ? least >= net - 1e-9 : net >= least - 1e-9) html += low ? eq(`${netEq} \\le e_{\\text{${tag},${word}}}`) : eq(`${netEq}`) + eq(minEq);
        html += given(low
          ? tx('Der Erddruck mit Kohäsion ist auch unten nicht grösser, weiter oben erst recht nicht: Ohne q ist in der ganzen Schicht der Mindesterddruck massgebend.', 'The earth pressure with cohesion is not larger even at the bottom, let alone higher up: without q the minimum earth pressure governs over the whole layer.')
          : tx('Der Erddruck mit Kohäsion ist schon oben nicht kleiner als der Mindesterddruck, weiter unten erst recht nicht: Er ist auch ohne q in der ganzen Schicht massgebend.', 'The earth pressure with cohesion is not smaller than the minimum earth pressure even at the top, let alone further down: without q, too, it governs over the whole layer.'));
      }
      if (!mine.length) {
        if (!isMin && a.c > 0) html += given(tx(`Der Druck ist auch unten nicht grösser als e_c = ${ec} kN/m²: Ohne q gibt diese Schicht keinen Erddruck.`, `Even at the bottom the pressure is not larger than e_c = ${ec} kN/m²: without q this layer gives no earth pressure.`));
        return;
      }
      const t0 = mine[0].tStart || 0;
      if (t0 > EPS) {
        shortened = true;
        const g = finite(a.gammaEff) ? a.gammaEff : a.gamma;
        const [t0t, ht, hpt] = [fixed(t0, m3), fixed(a.h, m3), fixed(mine[0].hPressure, m3)];
        html += eq(`t_0 = \\dfrac{e_{\\text{c}} - e_{\\text{${tag},${sym.top}}}}{${a.wet ? "\\gamma'" : '\\gamma'} \\cdot ${Ks}} = \\dfrac{${ec} - ${e1}}{${plainNum(g)} \\cdot ${plainNum(K)}} ${relation((Number(ec) - Number(e1)) / (g * K), t0t)} ${t0t}${unit('m')}`);
        html += eq(`h_p = h - t_0 = ${ht} - ${t0t} ${relation(Number(ht) - Number(t0t), hpt)} ${hpt}${unit('m')}`);
      }
      html += bridgeLines(ctx, { ...wall, pressures: mine, surcharge: { q: 0 } }, null, mine.map((p) => syms[parts0.indexOf(p)]), sym, 'x_R');
      for (const p of mine) {
        const s = syms[parts0.indexOf(p)];
        const M = (p.resisting ? 1 : -1) * p.F * p.y;
        rows.push(row([td(s.html), td(htmlNum(p.F, d), 'num'), td(htmlNum(p.z, m3), 'num'), td(htmlNum(p.y, m3), 'num'), td(htmlNum(M, d), 'num')], '', 'x_R'));
      }
    });
  }
  if (rows.length) {
    html += tableHtml([th(escapeHtml(L('Teil ohne q', 'Part without q'))), th('F [kN/m]', true), th('z [m]', true), th('y = D − z [m]', true), th('± F · y [kNm/m]', true)], rows);
    html += given(tx(`z liegt im Schwerpunkt der Druckfläche: Rechteck und Kohäsion in halber Höhe, Dreieck bei zwei Dritteln der Höhe${shortened ? ' h_p' : ''}. Zurückdrehende Momente (↻) positiv, kippende (↺) negativ.`, `z lies at the centroid of the pressure area: rectangle and cohesion at half the height, triangle at two thirds of the height${shortened ? ' h_p' : ''}. Moments turning back (↻) positive, overturning (↺) negative.`));
  }
  // rest: Es gibt Schichten, in denen nur E_aq wegfällt
  return { html, rest: after.some((a) => !layers.includes(a.nr)) };
}

function soilPressureStep(ctx, wall, sym, ep) {
  // Mit veränderlicher Auflast (Entscheid 08.12.2026) zwei Fälle: ausführlich mit q (cases.withQ), kurz ohne q; oben im
  // Ergebnis steht der massgebende Fall (wall.soilPressure.governing: grössere Ausmitte), σ_max aus dem Fall mit dem
  // grösseren Druck (sigmaCase). Die Skizze zeigt den Fall mit dem grössten Druck
  // Mit E_av (Entscheide 28.12.2026): ausführlich steht der Satz ohne E_av (eav.without). Danach folgt der Satz mit E_av, wenn er
  // für die Ausmitte zählt (applied, nur wenn E_av die Mauer anhebt) oder wenn σ_max mit ihm grösser ist (Zusatz)
  const eav = wall.soilPressureEav || null;
  const top = eav ? eav.without : wall.soilPressure;
  const applied = Boolean(eav && eav.applied);
  const tV = wall.vertical ? eavSymbols(wall.vertical).tV : '';
  const withEav = Boolean(eav && (eav.applied || eav.larger) && (finite(eav.with.M) || (eav.with.cases && finite(eav.with.cases.withQ.M))));
  const cases = top.cases && top.cases.withQ && top.cases.withoutQ ? top.cases : null;
  const sp = cases ? cases.withQ : top;
  const d = ctx.d;
  const m = ctx.mid;
  const m3 = ctx.m3; // Lage der Resultierenden und Ausmitte auf mm: e geht mit 6e/b in die Pressung ein
  // geneigte Sohle: Sohldruck senkrecht auf die schiefe Länge b′, mit N′ aus V und H; x′_R zählt entlang der Sohle
  const inclined = Boolean(sp.inclined);
  // Index S (Sohldruck): N_S und V_S zählen alle Lasten voll und mit q; N, V, N′ gehören zum Gleiten (Entscheid 25.12.2026).
  // Sohlwasserdruck: N_S = V_S − U bzw. N′_S = V_S·cos α_s + H_k·sin α_s − U, Moment M_U = U·x_U (wirksame Pressung)
  const withU = finite(sp.U) && sp.U > 0;
  const NS = inclined ? "N'_S" : 'N_S';
  const hN = inclined ? 'N′_S' : 'N_S';
  const hB = inclined ? 'b′' : 'b';
  const XU = inclined ? "x'_U" : 'x_U';
  const hXU = inclined ? 'x′_U' : 'x_U';
  const BS = inclined ? "b'" : 'b';
  const XS = inclined ? "x'_R" : 'x_R';
  let body;
  if (cases) {
    body = note(tx(
      'Die veränderliche Auflast q kann auch fehlen. Der Sohldruck wird darum mit und ohne q berechnet: zuerst ausführlich mit q, danach kurz ohne q. Für die Ausmitte e und für σ_max zählt je der ungünstigere Fall. Die Momente beziehen sich auf die linke Fundamentkante (x = 0).',
      'The variable surcharge q may also be absent. The base pressure is therefore calculated with and without q: first in detail with q, then briefly without q. The less favourable case counts, separately for the eccentricity e and for σ_max. The moments refer to the left footing edge (x = 0).',
    ));
  } else if (wall.surcharge && wall.surcharge.G > 0) {
    body = note(tx(
      'Für den Sohldruck zählen alle senkrechten Lasten voll, auch die Auflast. Die Momente beziehen sich auf die linke Fundamentkante (x = 0).',
      'For the base pressure all vertical loads count fully, including the surcharge. The moments refer to the left footing edge (x = 0).',
    ));
  } else {
    body = note(tx(
      'Für den Sohldruck zählen alle senkrechten Lasten voll. Die Momente beziehen sich auf die linke Fundamentkante (x = 0).',
      'For the base pressure all vertical loads count fully. The moments refer to the left footing edge (x = 0).',
    ));
  }
  if (withEav) {
    body += note(tx(`Zuerst steht die Rechnung ohne den senkrechten Erddruck ${tV}, am Schluss die mit ${tV}.`, `First comes the calculation without the vertical earth pressure ${tV}, at the end the one with ${tV}.`));
  } else if (eav && eav.lift && !eav.without.valid) {
    body += note(tx(`${tV} hebt die Mauer an. Die Resultierende liegt aber schon ohne ihn ausserhalb der Sohle: Mit ihm ändert sich das Urteil nicht.`, `${tV} lifts the wall. But the resultant lies outside the base even without it: the verdict does not change with it.`));
  } else if (eav && eav.lift) {
    body += note(tx(`${tV} hebt die Mauer an. Hier würden Ausmitte und σ_max mit ihm aber nicht grösser: Es zählt der Fall ohne ${tV}.`, `${tV} lifts the wall. Here, however, neither the eccentricity nor σ_max would become larger with it: the case without ${tV} counts.`));
  }
  if (inclined) {
    body += note(tx(
      'Die Sohle ist geneigt: Der Sohldruck wirkt senkrecht auf ihre schiefe Länge b′. Dazu werden die lotrechte Last V_S und die waagrechte Kraft H_k in die Kraft N′_S senkrecht zur Sohle umgerechnet.',
      'The base is inclined: the base pressure acts normal to its inclined length b′. For this the vertical load V_S and the horizontal force H_k are converted into the force N′_S normal to the base.',
    ));
  }
  if (withU) {
    body += given(tx(
      `Grundwasser: Der Wasserdruck U auf die Sohle (Schritt „Wasserdruck auf die Sohle“) trägt einen Teil der Last. Er wird von der Normalkraft abgezogen, sein Moment U·${hXU} ebenso: σ ist der wirksame Sohldruck. Der Boden über der Ferse zählt dafür mit γ – den Auftrieb enthält U.`,
      `Groundwater: the water pressure U on the base (step “Water pressure on the base”) carries part of the load. It is deducted from the normal force, and so is its moment U·${hXU}: σ is the effective base pressure. The soil above the heel counts with γ for this – U contains the buoyancy.`,
    ));
  }
  const terms = [];
  const vals = [];
  const mTerms = [];
  const mCalc = [];
  const push = (symG, G, symX, x) => {
    terms.push(symG);
    vals.push(G);
    const Gt = fixed(G, d);
    const xt = fixed(x, m3);
    mTerms.push({ sym: `${symG} \\cdot ${symX}`, num: `${Gt} \\cdot ${xt}` });
    mCalc.push(Number(Gt) * Number(xt));
  };
  if (wall.bodies.total.G > 0) push(sym.Gc, wall.bodies.total.G, sym.xc, wall.bodies.total.xs);
  if (wall.earthLoads && wall.earthLoads.total && wall.earthLoads.total.G > 0) push(sym.Gs, wall.earthLoads.total.G, sym.xs, wall.earthLoads.total.xs);
  const qCount = vals.length; // Lasten ohne die Auflast (für den Fall ohne q)
  if (wall.surcharge && wall.surcharge.G > 0) push('G_q', wall.surcharge.G, 'x_q', wall.surcharge.x);
  const nSum = sumTex(vals, d);
  const vSym = inclined || withU ? 'V_S' : 'N_S';
  const vValue = inclined || withU ? sp.V : sp.N;
  body += sk('N', eq(plain(vals.length > 1 ? resultTex(vSym, `${terms.join(' + ')} = ${nSum.tex}`, vValue, d, 'kN/m', nSum.calc) : resultTex(vSym, terms[0], vValue, d, 'kN/m', vValue))));
  // Normalkraft ≤ 0: Sohlwasserdruck U grösser als die Last
  const noContact = () => tx('Der Sohldruck lässt sich nicht berechnen: Senkrecht zur Sohle bleibt keine Druckkraft (die Normalkraft ist nicht grösser als 0).',
    'The base pressure cannot be calculated: no compressive force remains normal to the base (the normal force is not larger than 0).');
  const title = L('Sohldruck', 'Base pressure');
  // Skizze: der Satz, der im Ergebnis steht (mit E_av nur, wenn er dort zählt)
  const shownSet = applied && withEav ? eav.with : top;
  const drawn = !cases ? null : shownSet.sigmaCase || (finite(shownSet.cases[shownSet.governing].xR) ? shownSet.governing : 'withQ');
  const sketchWall = { ...wall, soilPressure: cases ? shownSet.cases[drawn] : shownSet };
  // Zeilen eines anderen Falls als des gezeichneten: Was die Skizze nicht hat, verweist auf ihren Druck
  const figCore = Boolean(sketchWall.soilPressure && sketchWall.soilPressure.inCore);
  const Ut = withU ? fixed(sp.U, d) : '';
  const MUt = withU ? fixed(sp.MU, d) : '';
  const uLines = () => {
    if (!withU) return '';
    const sU = fixed(sp.sU, m3);
    return sk('x_R', eq(plain(resultTex('M_U', `U \\cdot ${XU} = ${Ut} \\cdot ${sU}`, sp.MU, d, 'kNm/m', Number(Ut) * Number(sU)))));
  };
  if (!sp.valid && !finite(sp.M)) {
    body += given(noContact());
    if (cases) body += verdictNote(); // die Hilfszeilen unten sind hier noch nicht angelegt
    addStep(ctx, title, body);
    return;
  }
  const mvCalc = mCalc.reduce((s, v) => s + v, 0);
  // Weicht eine Zeile mit den gezeigten Zahlen um mehr als eine Einheit der letzten Stelle ab, sagt es ein Satz (einmal)
  const off = (calc, value) => finite(calc) && Math.abs(calc - value) > 1.5 * 10 ** -d;
  let drift = off(mvCalc, sp.Mv.total);
  let driftTold = false;
  const driftNote = () => {
    if (!drift || driftTold) return '';
    driftTold = true;
    return given(tx('Gerechnet ist mit den ungerundeten Werten von x und e; mit den gezeigten Zahlen weichen die letzten Stellen etwas ab.', 'The unrounded values of x and e are used; with the numbers shown the last digits differ slightly.'));
  };
  body += sk('N x_R', eq(plain(resultTex('M_V', `${mTerms.map((t) => t.sym).join(' + ')} = ${mTerms.map((t) => t.num).join(' + ')}`, sp.Mv.total, d, 'kNm/m', mvCalc))));
  // Höhe y über der Spornspitze: nicht der Hebel der Tabelle, wenn die Kippachse nicht dort liegt oder Anteile darunter liegen
  const byHeight = inclined || Boolean(wall.moments && wall.moments.signed);
  // Summanden F·y in Gruppen: Erdwiderstand mit seinem Faktor 0.7 bzw. f_ph (Entscheide 26.12.2026), Kohäsion hinter der Mauer, treibende
  // Anteile. Unter der Spornspitze dreht das Vorzeichen; danach die Gruppensummen, damit jede Zeile nachrechenbar ist
  const mhLine = (s, list) => {
    const isCoh = (p) => p.type === 'cohesion' && p.side === 'active';
    const share = s.passive.limited ? fixed(s.passiveFactor, shareDigits(ctx)) : factorText(s.passiveFactor);
    const groups = [
      { factor: s.passiveFactor, shown: Number(share), sign: 1, list: list.filter((p) => p.resisting && !isCoh(p)) },
      { factor: 1, shown: 1, sign: 1, list: list.filter((p) => p.resisting && isCoh(p)) },
      { factor: 1, shown: 1, sign: -1, list: list.filter((p) => !p.resisting) },
    ].map((g) => {
      const values = g.list.map((p) => p.F * p.y).filter((v) => Number(fixed(v, d)) !== 0);
      const value = g.sign * g.factor * g.list.reduce((sum, p) => sum + p.F * p.y, 0);
      return { ...g, values, value, sum: sumTex(values, d) };
    }).filter((g) => g.values.length);
    const join = (texts) => texts.map(({ negative, tex }, i) => `${negative ? (i ? ' - ' : '-') : i ? ' + ' : ''}${tex}`).join('');
    const spelled = join(groups.map((g) => ({
      negative: g.sign < 0,
      tex: `${g.factor !== 1 ? `${share} \\cdot ` : ''}${g.values.length > 1 || g.values[0] < 0 ? `(${g.sum.tex})` : g.sum.tex}`,
    })));
    const shownSums = groups.map((g) => Number(fixed(g.value, d)));
    const total = join(shownSums.map((v) => ({ negative: v < 0, tex: fixed(Math.abs(v), d) })));
    const same = groups.every((g, i) => fixed(g.sign * g.shown * g.sum.calc, d) === fixed(shownSums[i], d));
    const simple = groups.every((g) => g.values.length === 1 && g.factor === 1);
    const mid = `\\Sigma E \\cdot y${spelled ? ` = ${spelled}` : ''}${spelled && !simple && groups.length > 1 ? ` ${same ? '=' : '\\approx'} ${total}` : ''}`;
    const calc = groups.length > 1 ? shownSums.reduce((a, b) => a + b, 0) : groups.reduce((sum, g) => sum + g.sign * g.shown * g.sum.calc, 0);
    return sk('x_R', eq(plain(resultTex('M_H', mid, s.Mh, d, 'kNm/m', calc))));
  };
  const withPassive = wall.pressures.some((p) => p.side === 'passive' && p.F > EPS);
  const limitNote = () => note(tx('Vorn wirkt nicht mehr Widerstand, als hinten schiebt: Vom Erdwiderstand zählt nur E_ph,k, damit ist H_k = 0. f_ph ist der Anteil von E_ph; seine Verteilung über die Höhe bleibt.',
    'No more resistance acts in front than the thrust from behind: only E_ph,k of the passive resistance counts, so that H_k = 0. f_ph is its share of E_ph; the distribution over the height stays the same.'));
  const f7 = factorText(WALL_GAMMA_E_INF);
  if (withPassive) {
    body += given(tx(`Der Erdwiderstand E_ph zählt im Sohldruck wie beim Gleiten nur mit ${f7}: Er ist erst bei einer grösseren Verschiebung voll da. Er ist auch nie grösser als der Schub von hinten (Werte aus dem Gleiten):`,
      `The passive resistance E_ph counts with only ${f7} in the base pressure, as for sliding: it is fully mobilised only after a larger displacement. Nor is it ever larger than the thrust from behind (values from the sliding check):`));
    body += passiveLimit(ctx, sp.passive, { drive: sp.Hdriving, coh: wall.sliding.ECoh, id: 'x_R' });
    if (sp.passive.limited) body += limitNote();
  }
  body += mhLine(sp, wall.pressures);
  const fP = sp.passive.limited ? 'f_ph' : f7;
  const [restDe, restEn] = withPassive ? [`der Erdwiderstand × ${fP}, sonst ohne Faktoren`, `the passive resistance × ${fP}, otherwise without factors`] : ['ohne Faktoren', 'without factors'];
  body += note(byHeight
    ? tx(`M_H: Erddruck-Anteile mal ihre Höhe y = D − z über der Spornspitze (darunter negativ); was zurückdreht (↻) positiv, was kippt (↺) negativ – ${restDe}.`, `M_H: earth pressure components times their height y = D − z above the toe tip (negative below it); what turns back (↻) positive, what overturns (↺) negative – ${restEn}.`)
    : tx(`M_H: Erddruck-Anteile mal Hebel y aus der Momententabelle; haltende (Erdwiderstand, Kohäsion) positiv, kippende negativ – ${restDe}.`, `M_H: earth pressure components times lever arm y from the table of moments; stabilising ones (passive resistance, cohesion) positive, overturning ones negative – ${restEn}.`));
  // Normalkraft auf die Sohle (geneigt: N′ aus V und H; mit Sohlwasserdruck minus U)
  const normalLine = (s) => {
    const V = fixed(s.V, d);
    if (inclined) {
      const aS = plainNum(s.soleAngle);
      const rad = (s.soleAngle * Math.PI) / 180;
      const H = fixed(s.H, d);
      const hT = Number(H) < 0 ? `(${H})` : H;
      let symLine = 'V_S \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s';
      let num = `${V} \\cdot \\cos ${aS}^{\\circ} + ${hT} \\cdot \\sin ${aS}^{\\circ}`;
      let calc = Number(V) * Math.cos(rad) + Number(H) * Math.sin(rad);
      if (withU) {
        symLine += ' - U';
        num += ` - ${Ut}`;
        calc -= Number(Ut);
      }
      return sk('N', eq(plain(resultTex(NS, `${symLine} = ${num}`, s.N, d, 'kN/m', calc))));
    }
    if (withU) return sk('N', eq(plain(resultTex(NS, `V_S - U = ${V} - ${Ut}`, s.N, d, 'kN/m', Number(V) - Number(Ut)))));
    return '';
  };
  if (inclined) {
    // waagrechte Kraft (charakteristisch) und Normalkraft auf die schiefe Sohle
    const drive = wall.pressures.filter((p) => !p.resisting).reduce((sum, p) => sum + Math.abs(p.F), 0);
    const hold = sp.Hresisting;
    const a1 = fixed(drive, d);
    const a2 = fixed(hold, d);
    body += sk('N', eq(plain(resultTex('H_k', hold > EPS ? `H_{\\text{dst}} - H_{\\text{stb}} = ${a1} - ${a2}` : `H_{\\text{dst}}`, sp.H, d, 'kN/m', hold > EPS ? Number(a1) - Number(a2) : sp.H))));
    body += note(tx(
      `H_k: waagrechte Kraft auf die Mauer zur Luftseite, treibende Anteile ohne Faktoren${hold > EPS ? ` minus haltende (${holdingWords(wall.sliding)[0]}; H_stb aus dem Gleiten)` : ''}.`,
      `H_k: horizontal force on the wall towards the front side, driving components without factors${hold > EPS ? ` minus stabilising ones (${holdingWords(wall.sliding)[1]}; H_stb from the sliding check)` : ''}.`,
    ));
  }
  body += normalLine(sp);
  if (inclined) {
    const aS = plainNum(sp.soleAngle);
    const rad = (sp.soleAngle * Math.PI) / 180;
    const bH = fixed(sp.bHorizontal, inputDigits([sp.bHorizontal], m));
    body += sk('b', eq(plain(resultTex("b'", `\\dfrac{b}{\\cos \\alpha_s} = \\dfrac{${bH}}{\\cos ${aS}^{\\circ}}`, sp.b, m3, 'm', Number(bH) / Math.cos(rad)))));
  }
  body += uLines();
  const xRLine = (s) => {
    const Mv = fixed(s.Mv.total, d);
    const Mh = fixed(Math.abs(s.Mh), d);
    const N = fixed(s.N, d);
    const sign = s.Mh < 0 ? '-' : '+';
    let symTop = 'M_V + M_H';
    let numTop = `${Mv} ${sign} ${Mh}`;
    let calcTop = Number(Mv) + (s.Mh < 0 ? -1 : 1) * Number(Mh);
    if (withU) {
      symTop += ' - M_U';
      numTop += ` - ${MUt}`;
      calcTop -= Number(MUt);
    }
    if (finite(s.Mav)) {
      const av = signedPart(eavAtToe(wall), s.Mav, d);
      symTop += av.tex;
      numTop += av.num;
      calcTop += av.calc;
    }
    return sk('x_R N', eq(plain(resultTex(XS, `\\dfrac{${symTop}}{${NS}} = \\dfrac{${numTop}}{${N}}`, s.xR, m3, 'm', calcTop / Number(N)))));
  };
  const b = fixed(sp.b, inclined ? m3 : inputDigits([sp.b], m));
  const eLine = (s) => {
    const xR = fixed(s.xR, m3);
    return sk('e', eq(plain(resultTex('e', `\\left|\\dfrac{${BS}}{2} - ${XS}\\right| = \\left|\\dfrac{${b}}{2} - ${Number(xR) < 0 ? `(${xR})` : xR}\\right|`, s.e, m3, 'm', Math.abs(Number(b) / 2 - Number(xR))))));
  };
  // In der Übersicht stehen die Ergebnisse beider Fälle hintereinander: je mit „mit q“ bzw. „ohne q“ davor (in der
  // Rechnung sagt es der Zwischentitel, css/solution.css .gb-key-case)
  const caseTag = (withQ, set = top) => {
    const key = withQ ? 'withQ' : 'withoutQ';
    const isEav = set !== top;
    const gov = (applied && !isEav) || (isEav && !applied) ? '' : sigmaDiffers(set)
      ? (set.sigmaCase === key ? L('(massgebend für σ_max)', '(governs for σ_max)') : L('(massgebend für e)', '(governs for e)'))
      : set.governing === key ? L('(massgebend)', '(governs)') : '';
    const name = [withEav ? (isEav ? L(`mit ${tV}`, `with ${tV}`) : L(`ohne ${tV}`, `without ${tV}`)) : '', !cases ? '' : withQ ? L('mit q', 'with q') : L('ohne q', 'without q')].filter(Boolean).join(', ');
    return `<div class="sol-res gb-res-text gb-key-case">${subscripts(escapeHtml(name))}${gov ? ` ${subscripts(escapeHtml(gov))}` : ''}:</div>`;
  };
  if (cases || withEav) body += caseTag(true);
  body += xRLine(sp);
  body += eLine(sp);
  body += note(inclined
    ? tx(`x′_R ist die Lage der Resultierenden N′_S entlang der geneigten Sohle ab der Spornspitze: Um die Spornspitze hat nur die Kraft senkrecht zur Sohle einen Hebel, darum gilt ${withU ? 'M_V + M_H − M_U' : 'M_V + M_H'} = N′_S · x′_R. e ist ihr Abstand von der Mitte der Sohle (Ausmitte).`,
      `x′_R is the position of the resultant N′_S along the inclined base from the toe tip: about the toe tip only the force normal to the base has a lever arm, hence ${withU ? 'M_V + M_H − M_U' : 'M_V + M_H'} = N′_S · x′_R. e is its distance from the middle of the base (eccentricity).`)
    : tx('x_R ist die Lage der Resultierenden N_S ab der linken Kante, e ihr Abstand von der Fundamentmitte (Ausmitte).', 'x_R is the position of the resultant N_S from the left edge, e its distance from the middle of the footing (eccentricity).'));
  const k = fixed(sp.kern, m3);
  body += sk('core', eq(`\\dfrac{${BS}}{6} = \\dfrac{${b}}{6} ${relation(Number(b) / 6, k)} ${k}${unit('m')}`));
  // Pressungen eines Falls: Kern oder klaffende Fuge (Vergleich e gegen b/6 mit so vielen Stellen, dass die Zahlen zum
  // Urteil passen, verdict.js)
  // judged false: nur der Druck, ohne Urteil über die Ausmitte (Zusatz mit E_av)
  const pressures = (s, detail, judged = true) => {
    let out = '';
    const N = fixed(s.N, d);
    const e = fixed(s.e, m3);
    const core = verdictTexts(s.e, s.kern, s.inCore, m3, 'le');
    if (s.inCore) {
      out += judged ? sk('e core', res(`e = ${underlined(core.value)} \\le \\dfrac{${BS}}{6} = ${core.limit}${unit('m')}${checkMark(true)}`), true)
        : sk('e core', eq(`e = ${core.value} \\le \\dfrac{${BS}}{6} = ${core.limit}${unit('m')}`));
      if (detail) out += note(tx('Die Resultierende liegt im Kern: Die ganze Sohle ist gedrückt.', 'The resultant lies within the kern: the whole base is in compression.'));
      out += sk(figCore ? 'sigma_m' : 'sigma_max', eq(plain(resultTex('\\sigma_m', `\\dfrac{${NS}}{${BS}} = \\dfrac{${N}}{${b}}`, s.sigmaMean, d, 'kN/m^2', Number(N) / Number(b)))));
      const sm = fixed(s.sigmaMean, d);
      const ratio = `\\dfrac{6 \\cdot ${e}}{${b}}`;
      const r = (6 * Number(e)) / Number(b);
      out += sk('sigma_max', res(resultTex('\\sigma_{\\max}', `\\sigma_m \\cdot \\left(1 + \\dfrac{6e}{${BS}}\\right) = ${sm} \\cdot \\left(1 + ${ratio}\\right)`, s.sigmaMax, d, 'kN/m^2', Number(sm) * (1 + r))));
      const minRaw = Number(sm) * (1 - r);
      if (off(Number(sm) * (1 + r), s.sigmaMax) || off(Math.max(0, minRaw), s.sigmaMin)) drift = true;
      if (judged) out += sk('sigma_min', res(resultTex('\\sigma_{\\min}', `\\sigma_m \\cdot \\left(1 - \\dfrac{6e}{${BS}}\\right) = ${sm} \\cdot \\left(1 - ${ratio}\\right)`, s.sigmaMin, d, 'kN/m^2', Math.max(0, minRaw))));
    } else if (s.valid) {
      out += judged ? sk('e core', res(`e = ${underlined(core.value)} > \\dfrac{${BS}}{6} = ${core.limit}${unit('m')}`)) : sk('e core', eq(`e = ${core.value} > \\dfrac{${BS}}{6} = ${core.limit}${unit('m')}`));
      if (detail) {
        out += note(tx(
          `Die Resultierende liegt ausserhalb des Kerns: Die Fuge klafft. Der Boden nimmt keinen Zug auf; gedrückt bleibt nur ein Dreieck. a_R ist der Abstand der Resultierenden von der gedrückten Kante. ${hN} sitzt im Schwerpunkt des Druckdreiecks, also im Drittel seiner Breite – darum ist die gedrückte Breite b_Druck = 3·a_R.`,
          `The resultant lies outside the kern: the joint opens. The soil takes no tension; only a triangle stays in compression. a_R is the distance of the resultant from the compressed edge. ${hN} sits at the centroid of the pressure triangle, i.e. at one third of its width – hence the compressed width b_contact = 3·a_R.`,
        ));
      } else {
        out += note(tx('Die Fuge klafft: gedrückt bleibt ein Dreieck der Breite b_Druck = 3·a_R.', 'The joint opens: a triangle of width b_contact = 3·a_R stays in compression.'));
      }
      const half = fixed(s.b / 2, m3);
      out += sk('a', eq(plain(resultTex('a_R', `\\dfrac{${BS}}{2} - e = ${half} - ${e}`, s.a, m3, 'm', Number(half) - Number(e)))));
      const a = fixed(s.a, m3);
      out += sk('b_Druck a', eq(plain(resultTex(sym.bP, `3 \\cdot a_R = 3 \\cdot ${a}`, s.bContact, m3, 'm', 3 * Number(a)))));
      const bc = fixed(s.bContact, m3);
      out += sk('sigma_max', res(resultTex('\\sigma_{\\max}', `\\dfrac{2${NS}}{${sym.bP}} = \\dfrac{2 \\cdot ${N}}{${bc}}`, s.sigmaMax, d, 'kN/m^2', (2 * Number(N)) / Number(bc))));
      if (off((2 * Number(N)) / Number(bc), s.sigmaMax)) drift = true;
      if (judged) out += sk('sigma_min', res(`\\sigma_{\\min} = ${underlined('0')}`));
      const okHalf = s.bContact >= s.b / 2 - EPS;
      const halfShown = verdictTexts(s.bContact, s.b / 2, okHalf, m3, 'ge');
      // Ergebniszeile: Als blosse Formel zählte ihr ✗ nicht, und der Schritt erbte das ✓ vom Fall ohne q (Abnahme 24.12.2026)
      if (judged) out += sk('b_Druck', res(`${sym.bP} = ${halfShown.value} ${okHalf ? '\\ge' : '<'} \\dfrac{${BS}}{2} = ${halfShown.limit}${unit('m')}${checkMark(okHalf)}`), okHalf);
      if (detail) {
        out += note(okHalf
          ? tx('Regel: Die Fuge darf höchstens bis zur Fundamentmitte klaffen (b_Druck ≥ b/2, gleichbedeutend mit e ≤ b/3). Die gedrückte Breite ist mindestens halb so breit wie die Sohle.', 'Rule: the joint may open at most up to the middle of the footing (b_contact ≥ b/2, equivalent to e ≤ b/3). The compressed width is at least half the base width.')
          : tx('Regel: Die Fuge darf höchstens bis zur Fundamentmitte klaffen (b_Druck ≥ b/2, gleichbedeutend mit e ≤ b/3). Die Fuge klafft über mehr als die halbe Sohle.', 'Rule: the joint may open at most up to the middle of the footing (b_contact ≥ b/2, equivalent to e ≤ b/3). The joint opens over more than half the base.'));
      }
    } else {
      out += given((finite(s.M) && msgList(wall.warnings.filter((w) => w.code === 'wallResultantOutsideBase'), ctx.d)) || noContact()); // die Meldung gilt für beide Fälle, der Grund je Fall
      // Ergebniszeile mit ✗: Sonst erbte der Schritt das ✓ des anderen Falls (Änderungsprüfung 24.12.2026)
      if (finite(s.e)) {
        const edge = verdictTexts(s.e, s.b / 2, false, m3, 'le');
        out += sk('e', res(`e = ${underlined(edge.value)} \\ge \\dfrac{${BS}}{2} = ${edge.limit}${unit('m')}${checkMark(false)}`), false);
      }
    }
    if (s.valid) {
      out += note(s.maxAt === 'left'
        ? tx('σ_max liegt an der linken Kante (Sporn).', 'σ_max is at the left edge (toe).')
        : tx('σ_max liegt an der rechten Kante (Ferse).', 'σ_max is at the right edge (heel).'));
      out += driftNote();
    }
    return out;
  };
  // Fall ohne q: ohne G_q auf der Ferse und ohne den Erddruck aus q, sonst gleich; Vergleich und massgebender Fall
  function caseWithoutQ() {
    const s0 = cases.withoutQ;
    const hasGq = Boolean(wall.surcharge && wall.surcharge.G > 0); // ohne Ferse liegt keine Auflast auf dem Fundament
    let out = sub(tx('Ohne die veränderliche Auflast q', 'Without the variable surcharge q')) + caseTag(false);
    const parts0 = Array.isArray(s0.parts) ? s0.parts : wall.pressures.filter((p) => p.type !== 'surcharge');
    const { html: earth0, rest } = changedEarth(ctx, wall, ep, s0, parts0, sym);
    out += earth0 ? given(tx(
      `${hasGq ? 'Ohne q fehlt ihr Gewicht G_q auf der Ferse. Auch der Erddruck ist kleiner' : 'Ohne q ist der Erddruck kleiner'}: Mit Kohäsion fällt aber nicht genau E_aq weg, weil ohne q die Zugzone tiefer reicht oder der Mindesterddruck bis in eine grössere Tiefe massgebend ist. Darum ist der Erddruck hier ohne q neu gerechnet: ${rest ? 'Er ersetzt die Werte der Schichten, die unten stehen; in den übrigen fällt nur E_aq weg.' : 'Die Werte unten ersetzen die von oben.'}`,
      `${hasGq ? 'Without q its weight G_q on the heel is missing. The earth pressure is smaller, too' : 'Without q the earth pressure is smaller'}: with cohesion, not exactly E_aq drops out, because without q the tension zone reaches deeper or the minimum earth pressure governs down to a greater depth. The earth pressure is therefore recalculated here without q: ${rest ? 'it replaces the values of the layers listed below; in the others only E_aq drops out.' : 'the values below replace those above.'}`,
    )) + earth0 : note(tx(
      hasGq ? 'Ohne q fehlen ihr Gewicht G_q auf der Ferse und der Erddruck aus q; alles andere bleibt gleich.' : 'Ohne q fehlt der Erddruck aus q; alles andere bleibt gleich.',
      hasGq ? 'Without q its weight G_q on the heel and the earth pressure from q are missing; everything else stays the same.' : 'Without q the earth pressure from q is missing; everything else stays the same.',
    ));
    const v0 = vals.slice(0, qCount);
    const t0 = terms.slice(0, qCount);
    const sum0 = sumTex(v0, d);
    const vValue0 = inclined || withU ? s0.V : s0.N;
    if (v0.length) {
      out += sk('N', eq(plain(v0.length > 1 ? resultTex(vSym, `${t0.join(' + ')} = ${sum0.tex}`, vValue0, d, 'kN/m', sum0.calc) : resultTex(vSym, t0[0], vValue0, d, 'kN/m', vValue0))));
    }
    if (!finite(s0.M)) {
      out += pressures(s0, false);
      return out + verdictNote();
    }
    const m0 = mTerms.slice(0, qCount);
    const mv0 = mCalc.slice(0, qCount).reduce((s, v) => s + v, 0);
    if (m0.length) out += sk('N x_R', eq(plain(resultTex('M_V', `${m0.map((t) => t.sym).join(' + ')} = ${m0.map((t) => t.num).join(' + ')}`, s0.Mv.total, d, 'kNm/m', mv0))));
    // wie mit q, ohne den Erddruck aus der Auflast E_aq. Mit Kohäsion fällt nicht genau E_aq weg (der Druck beginnt ohne q
    // tiefer): dann die neu gerechneten Summen
    const drive = wall.pressures.filter((p) => !p.resisting).reduce((sum, p) => sum + Math.abs(p.F), 0);
    const fromQ = wall.pressures.filter((p) => !p.resisting && p.type === 'surcharge').reduce((sum, p) => sum + Math.abs(p.F), 0);
    const cohesion0 = parts0.filter((p) => p.type === 'cohesion' && p.side === 'active' && p.F > EPS).map((p) => p.F);
    const C0 = cohesion0.reduce((a, b) => a + b, 0);
    // unabhängig von den Nachkommastellen: Mit 0 Stellen stand sonst im selben Schritt H_stb = 52 und 51
    const newSums = Math.max(Math.abs(drive - fromQ - s0.Hdriving), Math.abs(wall.sliding.ECoh - C0)) > 1e-6;
    // Summen ohne q; E_c als eigene Zeile, wenn sie aus mehreren Schichten kommt: In H_stb steht nur ihre Summe
    const sums0 = () => {
      const drivers = parts0.filter((p) => !p.resisting && Math.abs(p.F) > EPS).map((p) => Math.abs(p.F));
      const [sum, sumC] = [sumTex(drivers, d), sumTex(cohesion0, d)];
      return given(tx(`Mit Kohäsion fällt ohne q nicht genau E_aq weg. Die Summen sind darum mit den Erddrücken ohne q neu gebildet:`,
        `With cohesion, leaving out q does not remove exactly E_aq. The totals are therefore formed again with the earth pressures without q:`))
        + sk('N', eq(plain(resultTex('H_{\\text{dst}}', drivers.length > 1 ? sum.tex : '', s0.Hdriving, d, 'kN/m', drivers.length > 1 ? sum.calc : s0.Hdriving))))
        + (cohesion0.length > 1 ? sk('N', eq(plain(resultTex('E_{\\text{c}}', sumC.tex, C0, d, 'kN/m', sumC.calc)))) : '');
    };
    // Erdwiderstand ohne q: Der Schub ist kleiner, darum kann erst dieser Fall begrenzt sein
    const cut0 = s0.passive.limited;
    if (cut0) {
      if (newSums) out += sums0();
      if (!sp.passive.limited) out += given(tx(`Ohne q ist der Schub von hinten kleiner als ${f7} · E_ph:`, `Without q the thrust from behind is smaller than ${f7} · E_ph:`));
      out += passiveLimit(ctx, s0.passive, { drive: newSums ? s0.Hdriving : drive, fromQ: newSums ? 0 : fromQ, coh: C0, id: 'x_R' });
      if (!sp.passive.limited) out += limitNote();
    } else if (withPassive) {
      out += note(tx(`Auch ohne q ist der Schub von hinten (${fixed(s0.passive.thrust, d)} kN/m) grösser als ${f7} · E_ph.`, `Without q, too, the thrust from behind (${fixed(s0.passive.thrust, d)} kN/m) is larger than ${f7} · E_ph.`));
    }
    out += mhLine(s0, parts0);
    if (inclined) {
      const before = s0.Hresisting;
      if (cut0) {
        const [t0k, u0] = [fixed(s0.passive.thrust, d), fixed(s0.passive.used, d)];
        out += sk('N', eq(plain(resultTex('H_k', `H_{\\text{dst}}${newSums ? '' : ' - E_{\\text{aq}}'}${C0 > EPS ? ' - E_{\\text{c}}' : ''} - ${E_PHK} = ${t0k} - ${u0}`, s0.H, d, 'kN/m', Number(t0k) - Number(u0)))));
      } else if (newSums) {
        const hold = s0.Hresisting;
        const [a0, a2] = [fixed(s0.Hdriving, d), fixed(hold, d)];
        out += sums0();
        if (hold > EPS) out += holdingLine(ctx, C0, s0.passive, hold);
        out += sk('N', eq(plain(resultTex('H_k', hold > EPS ? `H_{\\text{dst}} - H_{\\text{stb}} = ${a0} - ${a2}` : 'H_{\\text{dst}}', s0.H, d, 'kN/m', hold > EPS ? Number(a0) - Number(a2) : s0.H))));
      } else {
        const [a1, a2, aq] = [fixed(drive, d), fixed(before, d), fixed(fromQ, d)];
        out += sk('N', eq(plain(resultTex('H_k', `H_{\\text{dst}} - E_{\\text{aq}}${before > EPS ? ' - H_{\\text{stb}}' : ''} = ${a1} - ${aq}${before > EPS ? ` - ${a2}` : ''}`, s0.H, d, 'kN/m', Number(a1) - Number(aq) - (before > EPS ? Number(a2) : 0)))));
      }
    }
    out += normalLine(s0);
    if (withU) out += sk('x_R', eq(`M_U = ${MUt}${unit('kNm/m')}`));
    out += xRLine(s0);
    out += eLine(s0);
    out += pressures(s0, false);
    return out + verdictNote();
  }
  function verdictNote() {
    const s0 = cases.withoutQ;
    const gov = top.governing === 'withoutQ';
    const pre = applied ? tx(`Ohne ${tV}: `, `Without ${tV}: `) : '';
    if (sigmaDiffers(top)) {
      const peak = cases[top.sigmaCase];
      const [de, en] = top.sigmaCase === 'withQ' ? [['ohne', 'mit'], ['without', 'with']] : [['mit', 'ohne'], ['with', 'without']];
      return given(pre + tx(`Für die Ausmitte e ist der Fall ${de[0]} q massgebend, für σ_max der Fall ${de[1]} q.${withEav ? '' : ` Mit dem zulässigen Wert vergleichst du σ_max = ${fixed(peak.sigmaMax, d)} kN/m².`}`,
        `The case ${en[0]} q governs for the eccentricity e, the case ${en[1]} q for σ_max.${withEav ? '' : ` Compare σ_max = ${fixed(peak.sigmaMax, d)} kN/m² with the allowable value.`}`));
    }
    let why0;
    const lifted = [sp, s0].map((c) => !c.valid && !finite(c.M)); // Normalkraft nicht grösser als 0
    const reason = (i) => (lifted[i]
      ? tx('bleibt keine Druckkraft auf die Sohle', 'no compressive force remains on the base')
      : tx('liegt die Resultierende ausserhalb der Sohle', 'the resultant lies outside the base'));
    const [withQ, without] = [tx('mit q', 'with q'), tx('ohne q', 'without q')];
    if (!sp.valid && !s0.valid) {
      why0 = lifted[0] === lifted[1] ? `${tx('in beiden Fällen', 'in both cases')} ${reason(0)}` : `${withQ} ${reason(0)}, ${without} ${reason(1)}`;
    } else if (sp.valid !== s0.valid) {
      why0 = `${gov ? without : withQ} ${reason(gov ? 1 : 0)}`;
    } else if (Math.abs(sp.e - s0.e) > 1e-9) {
      why0 = tx('grössere Ausmitte e', 'larger eccentricity e');
    } else {
      why0 = tx('gleiche Ausmitte, grösserer Sohldruck σ_max', 'same eccentricity, larger base pressure σ_max');
    }
    return given(pre + (gov
      ? tx(`Massgebend ist der Fall ohne q (${why0}).`, `The case without q governs (${why0}).`)
      : tx(`Massgebend ist der Fall mit q (${why0}).`, `The case with q governs (${why0}).`)));
  }
  // Satz mit E_av: E_av kommt zu den lotrechten Lasten, sein Moment um die Spornspitze zu M_V + M_H; sonst bleibt alles gleich
  function caseEav() {
    const v = wall.vertical;
    const S = eavSymbols(v);
    const M0 = eavAtToe(wall);
    const hM0 = M0.includes(',0') ? 'M_av,0' : 'M_av';
    const inStep = v.lift && Boolean(wall.tipping || wall.sliding); // Werte stehen im Schritt „Anhebender Erddruck“
    const set = eav.with;
    const sets = !cases ? [{ s: set, q: true }] : (applied ? ['withQ', 'withoutQ'] : [set.sigmaCase]).map((key) => ({ s: set.cases[key], q: key === 'withQ' }));
    let out = sub(tx(`Mit dem senkrechten Erddruck ${S.tV}`, `With the vertical earth pressure ${S.tV}`));
    out += given(applied
      ? tx(`${S.tV} hebt die Mauer an und ist hier ungünstig: Die Lasten werden kleiner, die Ausmitte e wird grösser. Darum zählt dieser Fall für die Ausmitte.`, `${S.tV} lifts the wall and is unfavourable here: the loads become smaller, the eccentricity e larger. That is why this case counts for the eccentricity.`)
      : v.lift
        ? tx(`${S.tV} hebt die Mauer an. Für die Ausmitte e zählt der Fall ohne ${S.tV}, σ_max ist aber mit ${S.tV} grösser.`, `${S.tV} lifts the wall. The case without ${S.tV} counts for the eccentricity e, but σ_max is larger with ${S.tV}.`)
        : tx(`${S.tV} drückt nach unten. Kippen, Gleiten und Ausmitte rechnen ohne ihn. Für den Boden unter der Sohle ist er aber eine zusätzliche Last: σ_max wird mit ihm grösser.`, `${S.tV} acts downwards. Overturning, sliding and eccentricity are calculated without it. For the soil below the base, however, it is an additional load: σ_max becomes larger with it.`));
    let known = inStep;
    if (inStep && sets.some((c) => c.q)) out += given(`${tx(`${S.tV} und ${hM0} stehen im`, `${S.tV} and ${hM0} are given in the`)} ${STEP_LIFT()}.`);
    for (const { s, q } of sets) {
      const parts = q || !Array.isArray(s.parts) ? wall.pressures : s.parts;
      const own = { ...(s.eav || v), list: parts };
      const fromQ = v.items.filter((item) => item.group === 'q');
      const [Vq, Mq] = [fromQ.reduce((t, item) => t + item.V, 0), fromQ.reduce((t, item) => t + item.V * item.x, 0)];
      const onlyQ = Math.abs(v.V - Vq - own.V) < 1e-6 && Math.abs(v.M - Mq - own.M) < 1e-6; // ohne q fällt genau der Anteil aus q weg
      if (cases && applied) out += sub(q ? tx(`Mit ${tV}, mit q`, `With ${tV}, with q`) : tx(`Mit ${tV}, ohne q`, `With ${tV}, without q`));
      if (!q && known && onlyQ) {
        if (fromQ.length) {
          const line = (lhs, a, b, value, u) => sk('N x_R', eq(plain(resultTex(lhs, `${fixed(a, d)} ${b < 0 ? '+' : '-'} ${fixed(Math.abs(b), d)}`, value, d, u, Number(fixed(a, d)) - Math.sign(b) * Number(fixed(Math.abs(b), d))))));
          out += note(tx(`Ohne q fällt der Anteil aus q weg:`, `Without q the share from q drops out:`)) + line(S.V, v.V, Vq, own.V, 'kN/m') + line(M0, v.M, Mq, own.M, 'kNm/m');
        }
      } else if (!q || !known) {
        const syms = pressureSymbols(parts);
        if (cases && !applied) out += note(q ? tx('Am grössten ist σ_max im Fall mit q.', 'σ_max is largest in the case with q.') : tx('Am grössten ist σ_max im Fall ohne q.', 'σ_max is largest in the case without q.'));
        out += eavAngles(wall, own) + eavPoints(ctx, wall, own, syms, 'N x_R', !q && cases !== null && !onlyQ) + eavTable(ctx, own, syms, 0, 'N x_R');
        out += sk('N x_R', eq(plain(resultTex(S.V, '\\Sigma E_{v,i}', own.V, d, 'kN/m', own.V)))) + sk('N x_R', eq(plain(resultTex(M0, '\\Sigma M_i', own.M, d, 'kNm/m', own.M))));
        if (q) known = true;
      }
      const loads = q ? vals : vals.slice(0, qCount);
      const names = q ? terms : terms.slice(0, qCount);
      const add = signedPart(S.V, own.V, d);
      const sum = sumTex(loads, d);
      out += sk('N', eq(plain(resultTex(vSym, `${names.join(' + ')}${add.tex} = ${sum.tex}${add.num}`, inclined || withU ? s.V : s.N, d, 'kN/m', sum.calc + add.calc))));
      const as = q ? (cases ? tx('oben im Fall mit q', 'in the case with q above') : tx('oben', 'above')) : tx('oben im Fall ohne q', 'in the case without q above');
      const same = ['M_V', 'M_H', withU ? 'M_U' : '', inclined ? 'H_k' : ''].filter(Boolean);
      out += note(tx(`${listWords(same, 'und')} bleiben wie ${as}.`, `${listWords(same, 'and')} stay as ${as}.`));
      out += normalLine(s) + caseTag(q, set);
      if (finite(s.M) && finite(s.xR)) out += xRLine(s) + eLine(s);
      out += pressures(s, false, applied);
    }
    const qName = (key) => (!cases ? '' : key === 'withQ' ? tx(', mit q', ', with q') : tx(', ohne q', ', without q'));
    const peakOf = (x) => (x.cases ? (x.sigmaCase ? x.cases[x.sigmaCase].sigmaMax : null) : x.valid ? x.sigmaMax : null);
    if (applied) {
      const from = eav.larger ? top : set;
      const peak = peakOf(from);
      const [de, en] = eav.larger ? ['ohne', 'without'] : ['mit', 'with'];
      return out + given(tx(`Für die Ausmitte e zählt der Fall mit ${S.tV}${qName(set.governing)}.${peak === null ? '' : ` Mit dem zulässigen Wert vergleichst du den grössten Druck: σ_max = ${fixed(peak, d)} kN/m² (${de} ${S.tV}${qName(from.sigmaCase)}).`}`,
        `The case with ${S.tV}${qName(set.governing)} counts for the eccentricity e.${peak === null ? '' : ` Compare the largest pressure with the allowable value: σ_max = ${fixed(peak, d)} kN/m² (${en} ${S.tV}${qName(from.sigmaCase)}).`}`));
    }
    return out + given(tx(`Mit ${S.tV} ist σ_max = ${fixed(eav.sigmaMax, d)} kN/m² statt ${fixed(peakOf(top), d)} kN/m². Im Ergebnis bleibt der Wert ohne ${S.tV} der Hauptwert, der grössere steht als Zusatz dabei. Für den Vergleich mit dem zulässigen Wert ist der grössere der ungünstigere.`,
      `With ${S.tV}, σ_max = ${fixed(eav.sigmaMax, d)} kN/m² instead of ${fixed(peakOf(top), d)} kN/m². In the result the value without ${S.tV} remains the main value, the larger one is given in addition. For the comparison with the allowable value the larger one is less favourable.`));
  }
  body += pressures(sp, true);
  if (cases) body += caseWithoutQ();
  if (withEav) body += caseEav();
  if (ctx.explain) {
    body += why(tx('Kern und klaffende Fuge', 'Kern and open joint'), [
      tx('Liegt die Resultierende im mittleren Drittel der Sohle (e ≤ b/6), ist die ganze Sohle gedrückt und der Sohldruck trapezförmig. Liegt sie weiter aussen, würde an der anderen Kante Zug entstehen; der Boden nimmt keinen Zug auf, die Fuge klafft und der Druck verteilt sich als Dreieck über die Länge 3·a_R. Dabei ist a_R der Abstand der Resultierenden vom gedrückten Rand.',
        'If the resultant lies in the middle third of the base (e ≤ b/6), the whole base is in compression and the base pressure is trapezoidal. If it lies further out, tension would occur at the other edge; the soil takes no tension, the joint opens and the pressure spreads as a triangle over the length 3·a_R. Here a_R is the distance of the resultant from the compressed edge.'),
    ]);
    if (cases) {
      body += why(tx('Warum auch ohne q?', 'Why also without q?'), [
        tx('Eine veränderliche Auflast kann da sein oder fehlen. Ihr Gewicht auf der Ferse rückt die Resultierende nach hinten, ihr Erddruck schiebt sie nach vorn. Welcher Fall die grössere Ausmitte und welcher den grösseren Druck gibt, hängt von der Mauer ab. Darum wird beides gerechnet, und für e und σ_max zählt je der ungünstigere Fall.',
          'A variable surcharge may be present or absent. Its weight on the heel moves the resultant backwards, its earth pressure pushes it forwards. Which case gives the larger eccentricity and which the larger pressure depends on the wall. That is why both are calculated; the less favourable one counts, separately for e and for σ_max.'),
      ]);
    }
  }
  addStep(ctx, title, body);
  sketchLast(ctx, 'base', { wall: sketchWall, model: ctx.model, decimals: d, caseQ: drawn, eav: applied && withEav });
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
  let body = note(tx(
    'Die Sohle drückt mit dem Sohldruck p auf den Boden. Bis zur Einflusstiefe t_s unter der Sohle wird er zusammengedrückt; je weicher eine Schicht (kleiner Steifemodul M_E), desto mehr gibt sie nach.',
    'The base presses on the soil with the base pressure p. Down to the influence depth t_s below the base the soil is compressed; the softer a layer (small constrained modulus M_E), the more it yields.',
  ));
  body += sk('t_s', given(`${escapeHtml(L('Einflusstiefe', 'Influence depth'))} t<sub>s</sub> = ${length(set.influenceDepth, d)} m; ${escapeHtml(L('Setzungsbeiwert', 'settlement coefficient'))} J<sub>s</sub> = ${plainNum(set.Js)} ${tx('(aus deinem Skript, eingegeben)', '(from your course notes, entered)')}.`));
  const rdig = Math.max(4, d + 2);
  const rows = set.layers.map((l) => row([
    td(`${escapeHtml(L('Schicht', 'Layer'))} ${l.nr}`), td(`${htmlNum(l.top, m)} … ${htmlNum(l.bottom, m)}`, 'num'), td(htmlNum(l.h, m), 'num'), td(plainNum(l.ME), 'num'), td(htmlNum(l.ratio, rdig), 'num'),
  ], '', `layer${l.nr}`));
  rows.push(row([td('Σ'), td(''), td(htmlNum(set.hSum, m), 'num'), td(''), td(htmlNum(set.compliance, rdig), 'num')], 'sum', 't_s'));
  body += tableHtml([th(escapeHtml(L('Schicht unter der Sohle', 'Layer below the base'))), th(escapeHtml(L('z ab OK Gelände [m]', 'z from ground level [m]')), true), th('h<sub>i</sub> [m]', true), th('M<sub>E,i</sub> [MN/m²]', true), th('h<sub>i</sub>/M<sub>E,i</sub>', true)], rows);
  const hs = fixed(set.hSum, m);
  const cs = fixed(set.compliance, rdig);
  body += sk('t_s', eq(plain(resultTex('M_{E,m}', `\\dfrac{\\Sigma h_i}{\\Sigma h_i / M_{E,i}} = \\dfrac{${hs}}{${cs}}`, set.MEm, d, 'MN/m^2', Number(hs) / Number(cs)))));
  body += note(tx('M_E,m ist das harmonische Mittel der Steifemoduln über die Einflusstiefe unter der Sohle.', 'M_E,m is the harmonic mean of the constrained moduli over the influence depth below the base.'));
  // Setzung immer mit dem Fall mit der Auflast (grössere Pressung, Entscheid 08.12.2026)
  const top = wall.soilPressureEav ? wall.soilPressureEav.without : wall.soilPressure; // Setzung ohne E_av
  const sp = top && top.cases && top.cases.withQ ? top.cases.withQ : top;
  const gaping = sp && sp.gaping;
  const p = fixed(set.p, d);
  const B = fixed(set.B, gaping || (sp && sp.inclined) ? Math.max(3, d) : m);
  const inclined = Boolean(sp && sp.inclined);
  if (inclined) {
    const g = wall.geometry;
    const zs = fixed(g.D + g.drop / 2, ctx.m3);
    body += note(tx(
      `Geneigte Sohle: Die Schichten zählen ab der mittleren Tiefe der Sohle z_S = D + Δh_s/2 = ${zs} m; die Breite ist die schiefe Länge b′.`,
      `Inclined base: the layers count from the mean depth of the base z_S = D + Δh_s/2 = ${zs} m; the width is the inclined length b′.`,
    ));
  }
  if (gaping && sp && finite(sp.N)) {
    const N = fixed(sp.N, d);
    body += sk('p', eq(`p = \\dfrac{${inclined ? "N'_S" : 'N_S'}}{${sym.bP}} = \\dfrac{${N}}{${B}} ${relation(Number(N) / Number(B), p)} ${p}${unit('kN/m^2')},\\qquad B = ${sym.bP} = ${B}${unit('m')}`));
    body += note(tx('Klaffende Fuge: Die Last verteilt sich nur auf die gedrückte Breite b_Druck (mittlerer Sohldruck).', 'Open joint: the load only spreads over the compressed width b_contact (mean base pressure).'));
  } else {
    body += sk('p', eq(`p = \\sigma_m = ${p}${unit('kN/m^2')},\\qquad B = ${inclined ? "b'" : 'b'} = ${B}${unit('m')}`));
  }
  if (top && top.cases) {
    body += note(tx(
      'Die Setzung rechnet mit der Auflast q: Sie gibt den grösseren Sohldruck. Der Fall ohne q zählt nur beim Sohldruck (Lage der Resultierenden).',
      'The settlement uses the surcharge q: it gives the larger base pressure. The case without q only counts for the base pressure (position of the resultant).',
    ));
  }
  if (wall.soilPressureEav && (wall.soilPressureEav.applied || wall.soilPressureEav.larger)) body += note(tx('Die Setzung rechnet mit dem Sohldruck ohne E_av.', 'The settlement uses the base pressure without E_av.'));
  if (sp && finite(sp.U) && sp.U > 0) {
    body += note(tx(
      'Mit Grundwasser ist p der wirksame Sohldruck (ohne den Wasserdruck U): Nur er drückt das Korngerüst zusammen; der Steifemodul M_E gilt für wirksame Spannungen.',
      'With groundwater p is the effective base pressure (without the water pressure U): only it compresses the soil skeleton; the constrained modulus M_E applies to effective stresses.',
    ));
  }
  const me = fixed(set.MEm, d);
  const sDigits = d + 2;
  const sM = fixed(set.s, sDigits);
  const calc = (Number(p) * Number(B) * set.Js) / (1000 * Number(me));
  body += sk('s', res(`s = \\dfrac{p \\cdot B \\cdot J_s}{1000 \\cdot M_{E,m}} = \\dfrac{${p} \\cdot ${B} \\cdot ${plainNum(set.Js)}}{1000 \\cdot ${me}} ${relation(calc, sM)} ${sM}${unit('m')} = ${underlined(`${fixed(set.sCm, d)}${unit('cm')}`)}`));
  body += note(tx('Die 1000 rechnet M_E von MN/m² in kN/m² um; s kommt in m heraus.', 'The 1000 converts M_E from MN/m² to kN/m²; s results in m.'));
  if (warn.length) body += given(msgList(warn, ctx.d));
  if (ctx.explain) {
    body += why(tx('Warum das harmonische Mittel?', 'Why the harmonic mean?'), [
      tx('Die Schichten liegen übereinander und werden alle zusammengedrückt; ihre Verformungen h/M_E addieren sich. Eine weiche Schicht zählt darum stärker, als ihre Dicke allein vermuten lässt.',
        'The layers lie on top of each other and are all compressed; their deformations h/M_E add up. A soft layer therefore counts more than its thickness alone suggests.'),
    ]);
    body += why(tx('Was ist J_s?', 'What is J_s?'), [
      tx('Der Druck unter dem Fundament breitet sich in die Tiefe aus und nimmt dabei ab. Der Setzungsbeiwert J_s fasst das in einer Zahl zusammen: Er hängt von der Form des Fundaments und vom Verhältnis Einflusstiefe zu Breite ab und wird aus einem Diagramm oder einer Tabelle des Skripts abgelesen.',
        'The pressure below the footing spreads with depth and decreases. The settlement coefficient J_s sums this up in one number: it depends on the shape of the footing and on the ratio of influence depth to width and is read from a chart or table in the course notes.'),
    ]);
  }
  addStep(ctx, L('Setzung', 'Settlement'), body);
  sketchLast(ctx, 'settlement', { wall, model: ctx.model, decimals: d });
}

// ---------- Einstieg ----------

export function wallSolution(model, ep, wall, opts = {}) {
  const mark = approxMark();
  const out = wallSteps(model, ep, wall, opts);
  return { ...out, html: roundingNote(mark) + out.html };
}

function wallSteps(model, ep, wall, opts) {
  const ctx = solutionContext(opts);
  ctx.model = model; // Schichtfarben der Skizzen
  ctx.m3 = Math.max(3, ctx.d);
  const hint = (title, html) => addStep(ctx, title, given(html));
  const head = (key) => ctx.blocks.push(partHead(key));
  // Erddruck-Schritte (solution.js) nach Schritt 1 bzw. vor einem Hinweis; höchstens einmal. Fehler darin gehören
  // nicht zur Mauer und gehen an den Aufrufer weiter.
  let earthDone = false;
  const earth = () => {
    if (earthDone || !opts || typeof opts.earth !== 'function') return;
    earthDone = true;
    const out = opts.earth(ctx.n + 1);
    if (out && typeof out.html === 'string' && out.html) {
      ctx.blocks.push(out.html);
      ctx.n += Number.isInteger(out.steps) && out.steps > 0 ? out.steps : 0;
    }
  };
  const attempt = (fn) => {
    try {
      fn();
      return true;
    } catch (error) {
      hint(L('Stützmauer', 'Retaining wall'), tx('Der Lösungsweg liess sich nicht vollständig aufbauen.', 'The worked solution could not be built completely.'));
      return false;
    }
  };
  if (!wall || typeof wall !== 'object') {
    earth();
    hint(L('Stützmauer', 'Retaining wall'), tx('Für die Stützmauer liegt noch kein Ergebnis vor.', 'There is no result for the retaining wall yet.'));
    return finish(ctx);
  }
  const errors = Array.isArray(wall.errors) ? wall.errors : [];
  if (!Array.isArray(wall.warnings)) wall = { ...wall, warnings: [] };
  if (!Array.isArray(wall.pressures)) wall = { ...wall, pressures: [] };
  if (!wall.geometry || !wall.bodies || !wall.axis) {
    earth();
    hint(L('Stützmauer', 'Retaining wall'), `${tx('Die Stützmauer lässt sich so nicht berechnen:', 'The retaining wall cannot be calculated like this:')}${errors.length ? `<br>${msgList(errors, ctx.d)}` : ''}`);
    return finish(ctx);
  }
  const sym = symbols();
  const first = attempt(() => {
    head('wall');
    dimensionStep(ctx, wall, sym);
  });
  earth();
  if (first) {
    attempt(() => {
      head('loads');
      bodyStep(ctx, wall, 'footing', sym);
      bodyStep(ctx, wall, 'wall', sym);
      if (wall.bodies.key && wall.bodies.key.A > EPS) bodyStep(ctx, wall, 'key', sym);
      weightStep(ctx, wall, sym);
      if (wall.earthLoads) soilStep(ctx, wall, sym);
      if (wall.surcharge && wall.surcharge.G > 0) surchargeStep(ctx, wall);
      if (wall.uplift) upliftStep(ctx, wall);
      if (wall.moments) {
        head('moments');
        momentStep(ctx, wall, sym, ep);
      }
      if (wall.tipping || wall.sliding) head('proofs');
      if (wall.vertical && wall.vertical.lift && (wall.tipping || wall.sliding)) upliftEavStep(ctx, wall);
      if (wall.tipping) tippingStep(ctx, wall, sym);
      if (wall.sliding) slidingStep(ctx, wall, sym);
      if (wall.sliding && wall.sliding.deep) deepSlidingStep(ctx, wall, ep);
      if (wall.sliding && wall.sliding.level) levelSlidingStep(ctx, wall, ep, sym);
      if (wall.soilPressure && wall.tipping) soilPressureStep(ctx, wall, sym, ep);
      if (wall.tipping) settlementStep(ctx, wall, sym);
      if (wall.tipping) closeLast(ctx, given(tx(...notChecked('wall', { settlement: Boolean(wall.settlement) }))));
      if (errors.length) {
        hint(L('Nicht berechnet', 'Not calculated'), `${tx('Die Nachweise fehlen:', 'The checks are missing:')}<br>${msgList(errors, ctx.d)}`);
      }
    });
  }
  return finish(ctx);
}

registerSolution('wall', wallSolution);
