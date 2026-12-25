// Lösungsweg Winkelstützmauer (Reihenfolge nach dem Entscheid des Nutzers vom 06.12.2026):
//   Mauer und Abmessungen   1 Abmessungen, Ebene des Erddrucks und Kippachse
//   Erddruck                die Schritte aus solution.js (opts.earth, ohne Kräfteparallelogramme)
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
import { note, given, why, underlined, unit, relation, checkMark } from '../shared/steps.js';
import { WALL_REQUIRED } from './retaining-wall.js';
import { verdictTexts, sigmaDiffers, NOT_CHECKED } from './verdict.js';
import { eq, res, tx, plainNum, factorText, midText, sameSteps, solutionContext, addStep, closeLast, finish, resultTex, subscripts, sumTex, registerSolution } from './solution-base.js';
import { sketchLast, pieceNr } from './solution-sketch.js';
import { pressureId } from './solution-sketch-wall.js';
import { partHead } from './solution-parts.js';

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const EPS = 1e-9;
const shown = (value, digits) => Number(fixed(value, digits));
const htmlNum = (value, digits) => fixed(value, digits).replace('-', '−');
const digitsOf = (text) => (String(text).split('.')[1] || '').length;
// Meldungen runden wie Kopf und Karte (decimals = Stellen der Anzeige)
const msgList = (items, decimals = 2) => items.map((item) => subscripts(escapeHtml(message(item, { decimals })))).join('<br>');

// Summe gezeigter Zahlen. Lange Summen bricht KaTeX selbst nach den Rechenzeichen um; ein eigenes \allowbreak teilte
// die Formel in Stücke (shared/steps.js texPieces), deren Abstände ungleich ausfielen („0.36  +0.02“, Prüfrunde 3, K9).
const sumLine = (values, digits) => sumTex(values, digits);

// Satz unter einer Tabelle, deren gezeigte Zeilen zusammengezählt nicht genau die gezeigte Summe geben (0.072 + 0.005 +
// 0.640 + 7.168 + 0.725 = 8.610, da stand 8.611; Prüfrunde 24.12.2026). list: [[Werte, Summe, Stellen], …]
const roundedSum = (list) => (list.some(([values, total, digits]) => Math.abs(values.reduce((s, v) => s + shown(v, digits), 0) - shown(total, digits)) > 0.5 * 10 ** -digits)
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

function polygonForm(points, digits) {
  const corners = cornersOf(points);
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const n = (v) => htmlNum(v, digits);
  if (corners.length === 3) return `${L('Dreieck', 'triangle')} ½ · ${n(w)} · ${n(h)}`;
  if (corners.length === 4) {
    const onBox = corners.every((p) => (Math.abs(p.x - Math.min(...xs)) < 1e-9 || Math.abs(p.x - Math.max(...xs)) < 1e-9) && (Math.abs(p.y - Math.min(...ys)) < 1e-9 || Math.abs(p.y - Math.max(...ys)) < 1e-9));
    if (onBox) return `${L('Rechteck', 'rectangle')} ${n(w)} × ${n(h)}`;
    return L('Trapez', 'trapezoid');
  }
  return corners.length > 4 ? L('Vieleck', 'polygon') : '';
}

// ---------- Schritte ----------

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
      'D ist die Tiefe der Fundamentunterkante unter OK Gelände hinter der Mauer; bis dorthin wirkt der aktive Erddruck. T ist die Einbindung unter das Gelände vor der Mauer; so tief reicht der Erdwiderstand.',
      'D is the depth of the footing underside below ground level behind the wall; the active earth pressure acts down to there. T is the embedment below the ground in front of the wall; the passive resistance reaches that deep.',
    ));
  if (crownDrop) {
    body += sk('crown', given(tx(
      `Schräge Krone: Die luftseitige obere Ecke der Wand liegt Δh_K = ${len(Math.abs(crownDrop))} m ${crownDrop > 0 ? 'tiefer' : 'höher'} als die erdseitige. Das ändert nur Fläche und Schwerpunkt der Wand (Schritt „Wand“).`,
      `Sloping crest: the air-side top corner of the stem lies Δh_K = ${len(Math.abs(crownDrop))} m ${crownDrop > 0 ? 'lower' : 'higher'} than the soil-side corner. This only changes area and centroid of the stem (step “Wall stem”).`,
    )));
  }
  if (inclined) {
    const bT = fixed(g.b, bDigits);
    const aS = plainNum(g.soleAngle);
    const rad = (g.soleAngle * Math.PI) / 180;
    body += sk('drop', given(tx(
      `Geneigte Sohle: Sie ist um die Spornspitze gedreht, die Ferse liegt tiefer (y = −x · tan α_s).`,
      `Inclined base: it is rotated about the toe tip, the heel lies lower (y = −x · tan α_s).`,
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
      const run = fixed(plane.run, ctx.mid);
      const beta = plainNum(plane.beta);
      const dh = fixed(Math.abs(plane.raise), m3);
      const up = plane.raise > 0;
      // b′ ist die Länge der Sohle; die Strecke auf dem Gelände heisst immer b_β, wie in der Skizze
      const runTex = 'b_{\\beta}';
      const runTxt = 'b_β';
      body += sk('raise', eq(`\\Delta h = ${runTex} \\cdot \\tan \\beta = ${run} \\cdot \\tan ${beta.replace('-', '')}^{\\circ} ${relation(Number(run) * Math.tan((Math.abs(plane.beta) * Math.PI) / 180), dh)} ${dh}${unit('m')}`));
      body += sk('raise', given(tx(
        `Das Gelände ist geneigt (β = ${beta}°): Über die Strecke ${runTxt} = ${run} m von der Wand bis zum Fersenende ${up ? 'steigt' : 'fällt'} es um Δh. Die Ebene ist darum D ${up ? '+' : '−'} Δh = ${fixed(plane.topY, m3)} m hoch. z zählt ab OK Gelände an der Wand; die oberste Schicht beginnt an der Ebene deshalb bei z = ${fixed(-plane.raise, m3)} m.`,
        `The ground is inclined (β = ${beta}°): over the distance ${runTxt} = ${run} m from the wall to the heel end it ${up ? 'rises' : 'falls'} by Δh. The plane is therefore D ${up ? '+' : '−'} Δh = ${fixed(plane.topY, m3)} m high. z is measured from ground level at the wall; at the plane the top layer therefore starts at z = ${fixed(-plane.raise, m3)} m.`,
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
    body += sk('plane', given(tx(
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
      'Die Wand steht auf dem Fundament (ab y = h_FM). Ist sie oben schmaler oder geneigt, entsteht ein Trapez: Rechteck und Dreiecke.',
      'The wall stem stands on the footing (from y = h_FM). If it is narrower at the top or inclined, it is a trapezoid: rectangle and triangles.',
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
    html += sk('part1', res(resultTex('A_N', `b_N \\cdot t_N = ${bT} \\cdot ${tT}`, body.A, m, 'm^2', Number(bT) * Number(tT))));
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
      html += sk('part1', res(resultTex('A_F', `b \\cdot h_{FM} = ${bT} \\cdot ${hT}`, body.A, m, 'm^2', Number(bT) * Number(hT))));
      html += sk('S', res(resultTex('x_F', `\\dfrac{b}{2} = \\dfrac{${bT}}{2}`, body.xs, m3, 'm', Number(bT) / 2)));
      html += sk('S', eq(unline(resultTex('y_F', `\\dfrac{h_{FM}}{2} = \\dfrac{${hT}}{2}`, body.ys, m3, 'm', Number(hT) / 2))));
    } else {
      const hTex = g.crown > 0 ? `(h_W + ${sym.crown})` : 'h_W';
      const bL = fixed(g.bL, inputDigits([g.bL], m));
      const hF = fixed(g.hFM, inputDigits([g.hFM], m));
      html += sk('part1', res(resultTex('A_W', `b_W \\cdot ${hTex} = ${bT} \\cdot ${hT}`, body.A, m, 'm^2', Number(bT) * Number(hT))));
      html += sk('S', res(resultTex('x_W', `b_L + \\dfrac{b_W}{2} = ${bL} + \\dfrac{${bT}}{2}`, body.xs, m3, 'm', Number(bL) + Number(bT) / 2)));
      html += sk('S', eq(unline(resultTex('y_W', `h_{FM} + \\dfrac{${hTex.replace(/[()]/g, '')}}{2} = ${hF} + \\dfrac{${hT}}{2}`, body.ys, m3, 'm', Number(hF) + Number(hT) / 2))));
    }
  } else if (partsMatch(parts, body)) {
    const rows = parts.map((p, i) => {
      const dims = p.shape === 'rect'
        ? `${htmlNum(p.b, m)} × ${htmlNum(p.h, m)}`
        : `½ · ${htmlNum(p.b, m)} · ${htmlNum(p.h, m)}`;
      const shape = p.shape === 'rect' ? L('Rechteck', 'rectangle') : L('Dreieck', 'triangle');
      const name = L(...p.name);
      // „Dreieck vorne“ bzw. „front triangle“ nennt die Form schon
      const label = name.toLowerCase().includes(shape.toLowerCase()) ? name : `${name}, ${shape}`;
      return row([td(`${partNo(i + 1)}${escapeHtml(upper(label))}${cellLine(dims)}`), td(htmlNum(p.A, m), 'num'), td(htmlNum(p.x, m3), 'num'), td(htmlNum(p.y, m3), 'num'), td(htmlNum(p.A * p.x, m3), 'num'), td(htmlNum(p.A * p.y, m3), 'num')], '', `part${i + 1}`);
    });
    const Ax = parts.reduce((s, p) => s + p.A * p.x, 0);
    const Ay = parts.reduce((s, p) => s + p.A * p.y, 0);
    rows.push(row([td('Σ'), td(htmlNum(body.A, m), 'num'), td(''), td(''), td(htmlNum(Ax, m3), 'num'), td(htmlNum(Ay, m3), 'num')], 'sum', 'S'));
    // Herkunft von x_i und y_i, einmal je Lösungsweg (Prüfrunde 26-12, Lesertest)
    if (!ctx.centroidRule) {
      ctx.centroidRule = true;
      html += given(tx('Schwerpunkt: Rechteck in der Mitte. Dreieck: Mittelwert der drei Ecken – mit rechtem Winkel ein Drittel der Seite von ihm entfernt. x_i ab der Vorderkante, y_i ab der Unterkante der Spornspitze.',
        'Centroid: rectangle in the middle. Triangle: mean of its three corners – with a right angle one third of the side away from it. x_i from the front edge, y_i from the bottom of the toe tip.'));
    }
    html += tableHtml([
      th(escapeHtml(L('Teilfläche (Masse in m)', 'Part (dimensions in m)'))), th('A<sub>i</sub> [m²]', true), th('x<sub>i</sub> [m]', true), th('y<sub>i</sub> [m]', true),
      th('A<sub>i</sub>·x<sub>i</sub> [m³]', true), th('A<sub>i</sub>·y<sub>i</sub> [m³]', true),
    ], rows);
    html += centroidExample(ctx, parts.map((p, i) => ({ nr: i + 1, pts: p.shape === 'tri' ? p.pts : null, A: p.A })));
    html += roundedSum([[parts.map((p) => p.A), body.A, m], [parts.map((p) => p.A * p.x), Ax, m3], [parts.map((p) => p.A * p.y), Ay, m3]]);
    const sum = sumLine(parts.map((p) => p.A), m);
    html += sk('S', res(resultTex(`A_${S}`, `\\Sigma A_i = ${sum.tex}`, body.A, m, 'm^2', sum.calc)));
    html += sk('S', res(resultTex(`x_${S}`, `\\dfrac{\\Sigma A_i \\cdot x_i}{A_${S}} = \\dfrac{${fixed(Ax, m3)}}{${fixed(body.A, m)}}`, body.xs, m3, 'm', shown(Ax, m3) / shown(body.A, m))));
    html += sk('S', eq(unline(resultTex(`y_${S}`, `\\dfrac{\\Sigma A_i \\cdot y_i}{A_${S}} = \\dfrac{${fixed(Ay, m3)}}{${fixed(body.A, m)}}`, body.ys, m3, 'm', shown(Ay, m3) / shown(body.A, m)))));
  } else {
    // Form, die sich nicht in Rechtecke und Dreiecke dieser Art zerlegen lässt: Werte aus dem Rechenmodul
    // (Schwerpunkt aus den Eckpunkten des Vielecks)
    html += given(tx('Fläche und Schwerpunkt aus den Eckpunkten:', 'Area and centroid from the corner points:'));
    html += sk('S', res(`A_${S} = ${underlined(`${fixed(body.A, m)}${unit('m^2')}`)}`));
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
  let body = note(tx(
    `Gerechnet wird je Meter Mauer; das Gewicht wirkt im gemeinsamen Schwerpunkt von Fundament${withKey ? ', Wand und Schubnocke' : ' und Wand'}.`,
    `The calculation is per metre of wall; the weight acts at the common centroid of footing${withKey ? ', stem and shear key' : ' and stem'}.`,
  ));
  // auch in der Stufe „Prüfung“: Herkunft der 25
  body += given(`${escapeHtml(L('Wichte des Betons (fest):', 'Unit weight of concrete (fixed):'))} γ<sub>${escapeHtml(L('Beton', 'concrete'))}</sub> = ${plainNum(wall.bodies.gamma)} kN/m³.`);
  const areas = list.map(([, b]) => fixed(b.A, m));
  const ids = `G_Mauer ${list.map(([s]) => `S_${s}`).join(' ')}`;
  body += eq(plain(resultTex('A', `${list.map(([s]) => `A_${s}`).join(' + ')} = ${areas.join(' + ')}`, total.A, m, 'm^2', areas.reduce((s, a) => s + Number(a), 0))));
  const At = fixed(total.A, m);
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
    `y_${L('Mauer', 'wall')} zeigt nur die Lage von S in der Skizze; alle Kippachsen liegen in der Sohle, darum zählt für die Momente nur der waagrechte Abstand.`,
    `y_${L('Mauer', 'wall')} only shows the position of S in the sketch; all overturning axes lie in the base, so only the horizontal distance counts for the moments.`,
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
function faceLabel(face, total = false) {
  const nr = pieceNr(face);
  const wet = !face.wet ? '' : total ? L(', unter GWS (γ)', ', below groundwater (γ)') : L(', unter GWS (γ′)', ', below groundwater (γ′)');
  if (face.side === 'passive') return `${L('Sporn, passive Schicht', 'Toe, passive layer')} ${nr}${wet}`;
  return `${L('Ferse, Schicht', 'Heel, layer')} ${nr}${wet}`;
}

function soilStep(ctx, wall, sym) {
  const loads = wall.earthLoads;
  const m = ctx.mid;
  const m3 = ctx.m3;
  const d = ctx.d;
  const faces = Array.isArray(loads.faces) ? loads.faces : [];
  const onHeel = faces.some((f) => f.side !== 'passive');
  const onToe = faces.some((f) => f.side === 'passive');
  const slope = Math.abs(loads.betaActive || 0) > EPS;
  // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erde über der Ferse nur bis OK Gelände an der Wand
  const pp = wall.pressurePlane;
  const back = Boolean(pp && pp.route === 'back' && pp.heelPossible);
  const title = onHeel && onToe ? L('Erdlast über Ferse und Sporn', 'Soil load on heel and toe')
    : onToe ? L('Erdlast über dem Sporn', 'Soil load on the toe')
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
      de.push('Der Boden über der Ferse (zwischen Wandrückseite, Fersenkante und OK Gelände an der Wand) drückt mit seinem Gewicht auf das Fundament. Der Erddruck wirkt auf den Wandrücken; der Erdkeil über OK Gelände an der Wand zählt darum nicht als Gewicht.');
      en.push('The soil above the heel (between the back of the wall, the heel edge and ground level at the wall) presses on the footing with its weight. The earth pressure acts on the back of the wall, so the soil wedge above ground level at the wall does not count as weight.');
    } else if (loads.heelPlane) {
      de.push(`Der Boden über der Ferse – zwischen Wandrückseite, der lotrechten Ebene durch das Fersenende und dem Gelände${slope ? ' (mit dem Geländekeil)' : ''} – drückt mit seinem Gewicht auf das Fundament. Der Erddruck wirkt erst auf diese Ebene.`);
      en.push(`The soil above the heel – between the back of the wall, the vertical plane through the heel end and the ground surface${slope ? ' (including the ground wedge)' : ''} – presses on the footing with its weight. The earth pressure acts on that plane.`);
    } else {
      de.push('Der Boden über der Ferse (zwischen Wandrückseite, Fersenkante und Gelände) drückt mit seinem Gewicht auf das Fundament.');
      en.push('The soil above the heel (between the back of the wall, the heel edge and the ground surface) presses on the footing with its weight.');
    }
  }
  if (onToe) {
    de.push(onHeel ? 'Dazu kommt der Boden über dem Sporn vor der Mauer.' : 'Der Boden über dem Sporn vor der Mauer drückt mit seinem Gewicht auf das Fundament; eine Ferse gibt es nicht.');
    en.push(onHeel ? 'The soil above the toe in front of the wall is added.' : 'The soil above the toe in front of the wall presses on the footing with its weight; there is no heel.');
  }
  let body = note(tx(de.join(' '), en.join(' ')));
  const rows = faces.map((f, i) => {
    const form = polygonForm(f.points, m);
    return row([
      td(`${partNo(i + 1)}${escapeHtml(faceLabel(f, Boolean(wall.uplift)))}${form ? cellLine(form) : ''}`), td(plainNum(f.gamma), 'num'), td(htmlNum(f.A, m), 'num'), td(htmlNum(f.G, d), 'num'),
      td(htmlNum(f.xs, m3), 'num'), td(htmlNum(f.G * f.xs, d), 'num'),
    ], '', `part${i + 1}`);
  });
  const Gx = faces.reduce((s, f) => s + f.G * f.xs, 0);
  rows.push(row([td('Σ'), td(''), td(''), td(htmlNum(loads.total.G, d), 'num'), td(''), td(htmlNum(Gx, d), 'num')], 'sum', 'G_Erde'));
  body += tableHtml([
    th(escapeHtml(L('Erdkörper (Masse in m)', 'Soil body (dimensions in m)'))), th('γ [kN/m³]', true), th('A<sub>i</sub> [m²]', true), th('G<sub>i</sub> = γ·A<sub>i</sub> [kN/m]', true), th('x<sub>i</sub> [m]', true), th('G<sub>i</sub>·x<sub>i</sub> [kNm/m]', true),
  ], rows);
  body += centroidExample(ctx, faces.map((f, i) => ({ nr: i + 1, pts: cornersOf(f.points).map((p) => [p.x, p.y]), A: f.A })), false);
  body += roundedSum([[faces.map((f) => f.G), loads.total.G, d], [faces.map((f) => f.G * f.xs), Gx, d]]);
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
    body += sk('G_q', res(resultTex('b_q', `b - x_{tR} = ${bT} - ${xt}`, s.width, m3, 'm', Number(bT) - Number(xt))));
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
      'Schubnocke: Unter ihr liegt die Unterkante um t_N tiefer, dort drückt das Wasser um γ_w·t_N stärker (Auftrieb der Nocke). Die Drücke auf ihre beiden Seitenflächen heben sich auf.',
      'Shear key: below it the underside lies deeper by t_N, so the water presses more by γ_w·t_N there (buoyancy of the key). The pressures on its two side faces cancel out.',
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
    body += why(tx('Warum U statt γ′?', 'Why U instead of γ′?'), [
      tx('Mauer und Boden über dem Fundament bilden einen Körper. Das Wasser drückt von allen Seiten auf ihn: waagrecht auf die Ebene des Erddrucks und von unten auf die Sohle. Mit U zählen Beton und Boden mit ihrem vollen Gewicht; der Auftrieb steckt ganz in U. Würde der Boden zusätzlich mit γ′ gerechnet, wäre sein Auftrieb zweimal abgezogen.',
        'Wall and soil above the footing form one body. The water presses on it from all sides: horizontally on the plane of the earth pressure and from below on the base. With U, concrete and soil count with their full weight; the buoyancy is entirely in U. If the soil were also taken with γ′, its buoyancy would be deducted twice.'),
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
  for (const p of wall.pressures) if (p.source === 'min') set.add(p.nr);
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
    const tag = `${p.source === 'min' ? 'min' : s.base === 'ph' ? 'ph' : 'ah'}${s.idx}`;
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
        mid = `e_q \\cdot ${hSym} = ${eq0} \\cdot ${h}`;
        calc = Number(eq0) * Number(h);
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
          mid = `(${eTop} - ${Kq ? `K_{\\text{ah${p.nr}}} \\cdot q` : 'e_q'}) \\cdot ${hSym} = (${e1} - ${eq0}) \\cdot ${h}`;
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
      html += eq(`\\Sigma E_{\\text{a}} = ${s.tex} ${relation(s.calc, value)} ${value}${unit('kN/m')} = E_{\\text{ah}}\\ {\\color{#15803d}\\checkmark}`);
      html += note(tx(
        'Kontrolle: Die Anteile zusammen geben wieder E_ah aus dem Schritt „Erddruck gesamt“ – es ist derselbe Erddruck, nur feiner zerlegt.',
        'Check: together the components give E_ah from the step “Total active earth pressure” again – it is the same earth pressure, only split more finely.',
      ));
    }
  }
  return html;
}

// Wirkung einer Zeile der Momententabelle: Drehsinn (↻ M ≥ 0 hält, ↺ M < 0 kippt – der wirkliche Drehsinn um die
// Kippachse, auch wenn sie hinten liegt), Wort und Faktor beim Kippen
function effectCell(r, wall, sym) {
  const t = wall.tipping || {};
  const turn = r.M >= 0 ? '↻' : '↺';
  const f = (value) => (finite(value) ? ` · ${factorText(value)}` : '');
  // geneigte Sohle, Schubnocke: Druckanteil unter der Kippachse – er bleibt in seiner Summe, mit umgekehrtem Vorzeichen
  if (r.kind === 'pressure' && wall.moments && wall.moments.signed && ((r.use === 'drive' && r.M > 0) || ((r.use === 'passive' || r.use === 'cohesion') && r.M < 0))) {
    const g = r.use === 'passive' ? t.gammaPassive : r.use === 'cohesion' ? null : r.group === 'surcharge' ? t.gammaQ : r.group === 'water' ? t.gammaW : t.gammaE;
    const sum = r.use === 'passive' ? 'ΣM_p' : r.use === 'cohesion' ? 'ΣM_c' : 'ΣM_dst';
    return { text: `${turn} ${L('unter der Kippachse: mindert', 'below the axis: reduces')} ${sum}${f(g)}`, tone: r.M >= 0 ? 'gb-m-hold' : 'gb-m-tip' };
  }
  if (r.use === 'stab') return { text: `${turn} ${L('haltend', 'stabilising')}${f(t.gammaStab)}`, tone: 'gb-m-hold' };
  if (r.use === 'passive') return { text: `${turn} ${L('haltend', 'stabilising')}${f(t.gammaPassive)}`, tone: 'gb-m-hold' };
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
    body += note(tx(
      `Aus den Erddruck-Schritten: je Schicht ein Rechteck (□, Druck oben mal Höhe) und ein Dreieck (△, Zuwachs).${hasQ ? ' Vom Rechteck wird der Anteil der Auflast K·q·h abgetrennt (E_aq): Er bekommt im Nachweis den Faktor der Auflast.' : ''} Für die Nachweise zählen nur die waagrechten Anteile.`,
      `From the earth pressure steps: per layer a rectangle (□, pressure at the top times height) and a triangle (△, increase).${hasQ ? ' The share of the surcharge K·q·h is split off the rectangle (E_aq): it gets the factor of the surcharge in the checks.' : ''} Only the horizontal components count for the checks.`,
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
        `Der Erddruck reicht hier tiefer als die Kippachse (${wall.geometry.drop > EPS ? 'geneigte Sohle' : 'Schubnocke'}). Ein Anteil unter der Achse hat einen negativen Hebel: Er dreht andersherum als die Anteile darüber.`,
        `Here the earth pressure reaches deeper than the overturning axis (${wall.geometry.drop > EPS ? 'inclined base' : 'shear key'}). A component below the axis has a negative lever arm: it turns the other way than the components above it.`,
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
      td(escapeHtml(effect.text).replace(/ΣM_(dst|p|c)\b/g, 'ΣM<sub>$1</sub>'))], effect.tone, idOf(r));
  });
  body += tableHtml([th(escapeHtml(L('Teil', 'Part'))), th('F [kN/m]', true), th(escapeHtml(L('Lage x bzw. z [m]', 'Position x or z [m]')), true),
    th(`${escapeHtml(L('Hebel a bzw. y', 'Lever arm a or y'))}${lowAxis ? ' − y<sub>K</sub>' : ''} [m]`, true), th('M = F · ' + escapeHtml(L('Hebel', 'lever')) + ' [kNm/m]', true), th(escapeHtml(L('Wirkung · Faktor', 'Effect · factor')))], rows);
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
  body += line('\\Sigma M_{\\text{dst}}', pickRows((r) => r.use === 'drive'), sums.driveRaw, true);
  if (sums.surchargeRaw > 0) body += line('\\Sigma M_{\\text{q}}', pickRows((r) => r.use === 'drive' && r.group === 'surcharge'), sums.surchargeRaw, false);
  if (sums.waterRaw > 0) body += line('\\Sigma M_{\\text{w}}', pickRows((r) => r.use === 'drive' && r.group === 'water'), sums.waterRaw, false);
  if (sums.cohesionRaw > 0) body += line('\\Sigma M_{\\text{c}}', pickRows((r) => r.use === 'cohesion'), sums.cohesionRaw, false);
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
  if (sums.cohesionRaw > 0) { de.push('c: Kohäsion'); en.push('c: cohesion'); }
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
function fixedDriveFactors(v) {
  const parts = [];
  if (v.surcharge > 0) {
    parts.push(v.favourable
      ? tx(`Erddruck aus der ständigen Auflast × γ_G,dst = ${factorText(v.gQ)}`, `earth pressure from the permanent surcharge × γ_G,dst = ${factorText(v.gQ)}`)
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

// Englisch: F_K und F_G tragen die deutschen Indizes (wie Ergebniskarte und Skript) – einmal erklären
const indexNote = (de, en) => (lang() === 'en' ? note(escapeHtml(en).replace(/([A-Z])_([A-Za-z]+)/g, '$1<sub>$2</sub>')) : '');

// Kippachse „Ferse aussen“ (Entscheid 08.12.2026: bleibt wählbar, mit Hinweis); auch in der Prüfungsansicht sichtbar
const heelAxisHint = () => given(tx(
  'Hinweis: Die Kippachse liegt an der hinteren Fundamentkante (Ferse aussen). Das ist kein üblicher Nachweis – unter dem Erddruck kippt eine Stützmauer nach vorne, um die Spornspitze. Um die Ferse liegen alle Gewichte vor der Achse und wirken kippend; darum fällt F_K hier sehr klein aus.',
  'Note: the overturning axis lies at the rear edge of the footing (heel edge). This is not a usual check – under the earth pressure a retaining wall overturns forwards, about the toe tip. About the heel all weights lie in front of the axis and act as overturning; that is why F_K turns out very small here.',
));

function tippingStep(ctx, wall, sym) {
  const t = wall.tipping;
  const d = ctx.d;
  let body = note(tx(
    'Die Momentenwaage um die Kippachse: Die haltenden Momente (↻) müssen die kippenden (↺) auch mit den Teilsicherheitsbeiwerten übertreffen.',
    'The balance of moments about the overturning axis: the stabilising moments (↻) must exceed the overturning ones (↺), also with the partial factors.',
  ));
  body += given(`${escapeHtml(L('Teilsicherheitsbeiwerte (Eingabe):', 'Partial factors (input):'))} γ<sub>${escapeHtml(L('stabil', 'stab'))}</sub> = ${factorText(t.gammaStab)}, γ<sub>E</sub> = ${factorText(t.gammaE)}. `
    + escapeHtml(L(`Fest: ${factorText(t.gammaPassive)} auf dem Erdwiderstand.`, `Fixed: ${factorText(t.gammaPassive)} on the passive resistance.`)));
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
  const withPassive = t.passiveRaw > 0 || (t.passiveSigned && Math.abs(t.passiveRaw) > EPS);
  const parts = [`${sym.gStab} \\cdot \\Sigma M_{\\text{stb}}`];
  if (withPassive) parts.push(`${factorText(t.gammaPassive)} \\cdot \\Sigma M_{\\text{p}}`);
  body += sk('F_K', eq(`F_K = \\dfrac{M_{\\text{stb},d}}{M_{\\text{dst},d}} = \\dfrac{${parts.join(' + ')}}{${dd.sym}} \\ge ${factorText(WALL_REQUIRED)}`));
  const stab = fixed(t.stabRaw, d);
  const pas = fixed(t.passiveRaw, d);
  let mid = `${factorText(t.gammaStab)} \\cdot ${stab}`;
  let calc = t.gammaStab * Number(stab);
  if (withPassive) {
    mid += ` + ${factorText(t.gammaPassive)} \\cdot ${Number(pas) < 0 ? `(${pas})` : pas}`;
    calc += t.gammaPassive * Number(pas);
  }
  body += sk('M_stb', eq(plain(resultTex('M_{\\text{stb},d}', mid, t.MstabDesign, d, 'kNm/m', calc))));
  if (t.passiveSigned && t.passiveRaw < -EPS) {
    body += note(tx(
      `ΣM_p ist negativ: Mit der Schubnocke greift der Erdwiderstand ${t.passiveAboveRaw > EPS ? 'zum grösseren Teil' : 'ganz'} unter der Kippachse an und dreht die Mauer nach vorn. F_K enthält das – ${factorText(t.gammaPassive)} · ΣM_p mindert die haltenden Momente.`,
      `ΣM_p is negative: with the shear key ${t.passiveAboveRaw > EPS ? 'most of the' : 'all of the'} passive resistance acts below the overturning axis and turns the wall forwards. F_K includes this – ${factorText(t.gammaPassive)} · ΣM_p reduces the stabilising moments.`,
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
    body += sk('M_dst', eq(plain(resultTex('\\Sigma M_{\\text{E}}', `${minusSym.join(' - ')} = ${minus.join(' - ')}`, t.earthRaw, d, 'kNm/m', eCalc))));
    const weightsDrive = wall.moments && wall.moments.rows.some((r) => r.use === 'drive' && r.kind !== 'pressure' && r.kind !== 'uplift');
    body += note(weightsDrive
      ? tx('ΣM_E: kippende Gewichte (sie liegen vor der Kippachse) und Erddruck aus dem Boden; beide bekommen γ_E.', 'ΣM_E: overturning weights (they lie in front of the overturning axis) and earth pressure from the soil; both get γ_E.')
      : tx('ΣM_E: Erddruck aus dem Boden (ohne Auflast und Wasser).', 'ΣM_E: earth pressure from the soil (without surcharge and water).'));
  }
  body += sk('M_dst', eq(plain(resultTex('M_{\\text{dst},d}', dd.mid, t.MdriveDesign, d, 'kNm/m', dd.calc))));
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
  body += indexNote('', 'F_K: safety against overturning (K from German “Kippen”).');
  if (minPressureLayers(wall).length) {
    body += note(tx('Der Antrieb enthält den Mindesterddruck (siehe Erddruck-Anteile).', 'The driving moment contains the minimum earth pressure (see earth pressure components).'));
  }
  if (ctx.explain) {
    body += why(tx('Warum die Faktoren?', 'Why the factors?'), [
      tx(`Haltende Momente werden abgemindert (× ${factorText(t.gammaStab)}), kippende erhöht (Erddruck aus dem Boden × ${factorText(t.gammaE)}). Der Erdwiderstand zählt nur zu ${factorText(t.gammaPassive)}, weil er sich erst bei einer Bewegung der Mauer voll aufbaut. Ist F_K ≥ 1.0, hält die Mauer auch mit diesen Faktoren.`,
        `Stabilising moments are reduced (× ${factorText(t.gammaStab)}), overturning ones increased (earth pressure from the soil × ${factorText(t.gammaE)}). The passive resistance counts only ${factorText(t.gammaPassive)}, because it only fully develops when the wall moves. If F_K ≥ 1.0, the wall holds even with these factors.`),
    ]);
  }
  addStep(ctx, L('Kippen', 'Overturning'), body);
  sketchLast(ctx, 'tipping', { wall, model: ctx.model, decimals: d });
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
      'Die Sohle ist geneigt (Ferse tiefer). Gleiten wird in dieser schiefen Fuge nachgewiesen: Die lotrechte Last V und die waagrechte Kraft H_k werden zerlegt in N′ senkrecht zur Fuge und T_d in der Fuge. Der Widerstand R_d (Reibung aus N′) muss T_d übertreffen.',
      'The base is inclined (heel lower). Sliding is checked in this inclined joint: the vertical load V and the horizontal force H_k are resolved into N′ normal to the joint and T_d along the joint. The resistance R_d (friction from N′) must exceed T_d.',
    )
    : tx(
      'In der Sohlfuge: Der Widerstand R_d (Reibung aus der Normalkraft) muss den Schub H_d übertreffen.',
      'In the base: the resistance R_d (friction from the normal force) must exceed the thrust H_d.',
    ));
  body += given(`${escapeHtml(L('Sohle in Schicht', 'Base in layer'))} ${s.sole.nr}: φ = ${plainNum(s.sole.phi)}°, c = ${plainNum(s.sole.c)} kN/m²; `
    + `γ<sub>φ</sub> = ${factorText(s.gammaPhi)}${s.cohesionUsed ? `, γ<sub>c</sub> = ${factorText(s.gammaC)}` : ''}, γ<sub>E</sub> = ${factorText(s.gammaE)}.`);
  const dv = slidingDrive(s, wall);
  // 0.8 ist der Lastfaktor γ_G,stb auf der Eigenlast (Entscheid Prüfrunde 26-12), kein Faktor auf der Reibung
  const gG = finite(s.gammaG) ? s.gammaG : 0.8;
  body += given(tx(`Fester Faktor: γ_G,stb = ${factorText(gG)} auf der Eigenlast (Gleiten).`, `Fixed factor: γ_G,stb = ${factorText(gG)} on the self-weight (sliding).`));
  body += fixedDriveFactors(dv);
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
    body += note(`H<sub>dst</sub>${escapeHtml(L(': alle treibenden Anteile aus der Momententabelle, mit dem Wasserdruck und vor dem Abzug der Kohäsion.', ': all destabilising components from the table of moments, including the water pressure and before deducting cohesion.'))}`);
  } else if (s.ECoh > 0) {
    body += note(`H<sub>dst</sub>${escapeHtml(L(': alle treibenden Anteile aus der Momententabelle, vor dem Abzug der Kohäsion.', ': all destabilising components from the table of moments, before deducting cohesion.'))}`);
  } else {
    body += note(tx('H_dst: alle treibenden Erddruck-Anteile aus der Momententabelle.', 'H_dst: all destabilising earth pressure components from the table of moments.'));
  }
  // Kohäsion nur auf der überdrückten Breite (Entscheid 08.12.2026): Lage der Resultierenden aus den Lasten des Gleitens
  const bSym = inclined ? "b'" : 'b';
  const cohesionBlock = () => {
    if (!cw || !s.cohesionUsed || !(s.sole.c > 0)) return '';
    const m3 = ctx.m3;
    let out = '';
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
        lines += sk('R_d', eq(plain(resultTex('M_{\\text{G}}', `M_V + M_H${water ? ' - M_U' : ''} = ${mv} ${cw.Mh < 0 ? '-' : '+'} ${mh}${water ? ` - ${mu}` : ''}`, cw.M, d, 'kNm/m', Number(mv) + (cw.Mh < 0 ? -1 : 1) * Number(mh) - (water ? Number(mu) : 0)))));
      }
      if (inclined) {
        const [v, h] = [fixed(s.N, d), fixed(finite(s.Hk) ? s.Hk : 0, d)];
        const aS = plainNum(g.soleAngle);
        lines += sk('R_d', eq(plain(resultTex('N_k', `V \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s${withU ? ' - U' : ''} = ${v} \\cdot \\cos ${aS}^{\\circ} + ${Number(h) < 0 ? `(${h})` : h} \\cdot \\sin ${aS}^{\\circ}${withU ? ` - ${fixed(U, d)}` : ''}`, cw.N, d, 'kN/m', Number(v) * Math.cos((g.soleAngle * Math.PI) / 180) + Number(h) * Math.sin((g.soleAngle * Math.PI) / 180) - (withU ? Number(fixed(U, d)) : 0)))));
      } else if (withU) lines += sk('R_d', eq(plain(resultTex('N_k', `N - U = ${fixed(s.N, d)} - ${fixed(U, d)}`, cw.N, d, 'kN/m', Number(fixed(s.N, d)) - Number(fixed(U, d))))));
      lines += sk('R_d', eq(plain(resultTex(xSym, `\\dfrac{M_{\\text{G}}}{${inclined || withU ? 'N_k' : 'N'}} = \\dfrac{${Mt}}{${Nt}}`, cw.xR, m3, 'm', Number(Mt) / Number(Nt)))));
      lines += given(tx(
        `Index G: Lasten wie beim Gleiten, ohne Faktoren. M_V: Gewichte${noQ ? ' ohne die veränderliche Auflast' : ''} mal x, M_H: Erddruck-Anteile${noQ ? ' (auch aus q)' : ''} mal y – beide um die Spornspitze, gerechnet im Schritt „Sohldruck“.`,
        `Index G: loads as for sliding, without factors. M_V: weights${noQ ? ' without the variable surcharge' : ''} times x, M_H: earth pressure components${noQ ? ' (including those from q)' : ''} times y – both about the toe tip, calculated in the step “Base pressure”.`,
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
  const nSymR = inclined || withU ? "N'" : 'N_d';
  const resistance = () => {
    const N = fixed(inclined || withU ? s.Nnormal : vdValue, d);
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
  // ebene Sohle mit U: N′ = N_d − γ_U·U
  if (!inclined && withU) {
    const N = fixed(vdValue, d);
    const Ut = fixed(U, d);
    const raw = Number(N) - s.gammaU * Number(Ut);
    const mid = `N_d - \\gamma_U \\cdot U = ${N} - ${factorText(s.gammaU)} \\cdot ${Ut}`;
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
    const hold = wall.pressures.filter((p) => p.resisting).reduce((sum, p) => sum + Math.abs(p.F), 0);
    const a1 = fixed(s.EAct, d);
    const a2 = fixed(hold, d);
    const Hk = finite(s.Hk) ? s.Hk : s.EAct - hold;
    body += sk('N', eq(plain(resultTex('H_k', hold > EPS ? `H_{\\text{dst}} - H_{\\text{stb}} = ${a1} - ${a2}` : 'H_{\\text{dst}}', Hk, d, 'kN/m', hold > EPS ? Number(a1) - Number(a2) : Hk))));
    body += note(tx(
      `H_k: waagrechte Kraft zur Luftseite, ohne Faktoren – treibende Anteile${hold > EPS ? ' minus haltende (Erdwiderstand, Kohäsion)' : ''}, wie beim Sohldruck.`,
      `H_k: horizontal force towards the front side, without factors – driving components${hold > EPS ? ' minus stabilising ones (passive resistance, cohesion)' : ''}, as for the base pressure.`,
    ));
    // V_d = γ_G,stb·V aus der Zeile oben (gezeigter Wert): in N′ und in T_d dieselbe Eigenlast
    const V = fixed(vdValue, d);
    const Ht = fixed(Hk, d);
    const hK = Number(Ht) < 0 ? `(${Ht})` : Ht;
    const Hd = fixed(s.Hd, d);
    const hT = Number(Hd) < 0 ? `(${Hd})` : Hd;
    const Ut = fixed(U, d);
    let nRaw = Number(V) * Math.cos(rad) + Number(Ht) * Math.sin(rad);
    let nSymLine = 'V_d \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s';
    let nNum = `${V} \\cdot \\cos ${aS}^{\\circ} + ${hK} \\cdot \\sin ${aS}^{\\circ}`;
    if (withU) {
      nRaw -= s.gammaU * Number(Ut);
      nSymLine += ' - \\gamma_U \\cdot U';
      nNum += ` - ${factorText(s.gammaU)} \\cdot ${Ut}`;
    }
    const nMid = `${nSymLine} = ${nNum}`;
    body += sk('N', eq(plain(resultTex("N'", nRaw < 0 ? `\\max(0,\\ ${nMid})` : nMid, s.Nnormal, d, 'kN/m', Math.max(0, nRaw)))));
    body += sk('T_d', eq(plain(resultTex('T_d', `H_d \\cdot \\cos \\alpha_s - V_d \\cdot \\sin \\alpha_s = ${hT} \\cdot \\cos ${aS}^{\\circ} - ${V} \\cdot \\sin ${aS}^{\\circ}`, s.Td, d, 'kN/m', Number(Hd) * Math.cos(rad) - Number(V) * Math.sin(rad)))));
    // H_k < 0 (Erdwiderstand grösser als der Schub, tiefe Einbindung): entlastet die Fuge
    const lifts = Number(Ht) < 0;
    body += note(tx(
      `Die Mauer müsste die schräge Sohle hinauf gleiten: Das Gewicht wirkt mit V_d·sin α_s in der Fuge gegen den Schub. ${lifts ? 'H_k ist negativ, weil die haltenden Kräfte (Erdwiderstand, Kohäsion) grösser sind als der Schub: Das entlastet die Fuge um |H_k|·sin α_s.' : 'H_k drückt mit H_k·sin α_s zusätzlich auf die Fuge.'} N′ rechnet mit dem charakteristischen H_k: Der Teilsicherheitsbeiwert erhöht nur die treibende Kraft T_d – ein grösserer Schub darf nicht zugleich mehr Reibung wecken. Das Gewicht zählt in N′ und T_d gleich, mit γ_G,stb.`,
      `The wall would have to slide up the inclined base: the weight acts with V_d·sin α_s in the joint against the thrust. ${lifts ? 'H_k is negative because the stabilising forces (passive resistance, cohesion) are larger than the thrust: this relieves the joint by |H_k|·sin α_s.' : 'H_k presses on the joint with an additional H_k·sin α_s.'} N′ uses the characteristic H_k: the partial factor only increases the driving force T_d – a larger thrust must not at the same time create more friction. The weight counts the same in N′ and T_d, with γ_G,stb.`,
    ));
    body += resistance();
  }
  if (s.trivial) {
    body += sk('F_G', res(`F_G = ${underlined('\\infty')} \\ge ${factorText(WALL_REQUIRED)}${checkMark(true)}`), true);
    body += note(inclined && !(s.Hd <= 0)
      ? tx('T_d ≤ 0: In der geneigten Fuge bleibt kein Schub übrig – der Anteil des Gewichts in der Fuge ist grösser als der des Schubs. Gleiten ist erfüllt.', 'T_d ≤ 0: no thrust remains in the inclined joint – the component of the weight along the joint exceeds that of the thrust. Sliding is satisfied.')
      : tx('Der Erdwiderstand hält den Schub allein: Gleiten ist erfüllt.', 'The passive resistance alone holds the thrust: sliding is satisfied.'));
  } else if (inclined) {
    const digits = safetyDigits(s.F, okSole, ctx.mid);
    const a = fixed(s.numerator, d);
    const b = fixed(s.Td, d);
    body += sk('F_G R_d T_d', res(`${resultTex('F_G', `\\dfrac{R_d}{T_d} = \\dfrac{${a}}{${b}}`, s.F, digits, '', Number(a) / Number(b))} ${okSole ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(okSole)}`), okSole);
    body += note(okSole
      ? tx('Der Widerstand in der geneigten Sohle reicht: Gleiten ist erfüllt.', 'The resistance in the inclined base is sufficient: sliding is satisfied.')
      : tx('Der Widerstand in der geneigten Sohle reicht nicht: Gleiten ist nicht erfüllt.', 'The resistance in the inclined base is not sufficient: sliding is not satisfied.'));
  } else {
    const digits = safetyDigits(s.F, okSole, ctx.mid);
    const a = fixed(s.numerator, d);
    const b = fixed(s.denominator, d);
    body += sk('F_G R_d H_d', res(`${resultTex('F_G', `\\dfrac{R_d}{H_d} = \\dfrac{${a}}{${b}}`, s.F, digits, '', Number(a) / Number(b))} ${okSole ? '\\ge' : '<'} ${factorText(WALL_REQUIRED)}${checkMark(okSole)}`), okSole);
    body += note(okSole
      ? tx('Der Widerstand in der Sohle reicht: Gleiten ist erfüllt.', 'The resistance in the base is sufficient: sliding is satisfied.')
      : tx('Der Widerstand in der Sohle reicht nicht: Gleiten ist nicht erfüllt.', 'The resistance in the base is not sufficient: sliding is not satisfied.'));
  }
  if (s.deep) body += note(tx('Mit der Schubnocke folgt im nächsten Schritt die tiefere Fuge; der kleinere F_G zählt.', 'With the shear key the deeper sliding surface follows in the next step; the smaller F_G counts.'));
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
// Spornspitze Sp zur Unterkante der Nocke an ihrer Vorderseite K, Boden auf Boden; der kleinere F_G zählt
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
      'Die Schubnocke beginnt an der Spornspitze (a_N = 0). Eine Fuge von der Spornspitze zur Nockenunterkante fiele mit der Vorderseite der Nocke zusammen (lotrecht, ψ = 90°) – es gibt keine tiefere Fuge, der Nachweis entfällt. Es zählt das Gleiten in der Sohle.',
      'The shear key starts at the toe tip (a_N = 0). A joint from the toe tip to the underside of the key would coincide with the front face of the key (vertical, ψ = 90°) – there is no deeper sliding surface, the check is not needed. Sliding in the base governs.',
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
  body += sk('deep', eq(plain(resultTex('l', `\\sqrt{a_N^2 + ${dzSym}^2} = \\sqrt{${aN}^2 + ${dzNum}^2}`, k.l, m3, 'm', Math.hypot(Number(aN), Number(dzNum))))));
  // Bodenkeil zwischen Spornspitze, Sohle und K
  const A = fixed(k.wedge.A, am);
  body += sk('deep', eq(plain(resultTex('A_K', `\\dfrac{a_N \\cdot t_N}{2} = \\dfrac{${aN} \\cdot ${tN}}{2}`, k.wedge.A, am, 'm^2', (Number(aN) * Number(tN)) / 2))));
  const gam = plainNum(k.layer.gamma);
  const gamWet = Math.max(0, k.layer.gamma - 10);
  if (k.wedge.Awet > EPS && k.wedge.Awet < k.wedge.A - EPS) {
    const Aw = fixed(k.wedge.Awet, am);
    body += sk('deep', eq(plain(resultTex('G_K', `\\gamma \\cdot (A_K - A_w) + \\gamma' \\cdot A_w = ${gam} \\cdot (${A} - ${Aw}) + ${plainNum(gamWet)} \\cdot ${Aw}`, k.Gwedge, d, 'kN/m',
      k.layer.gamma * (Number(A) - Number(Aw)) + gamWet * Number(Aw)))));
    body += note(tx('A_w: Teil des Keils unter dem Wasserspiegel, dort mit γ′ = γ − γ_w (der Wasserdruck auf die Fuge ist U plus der Auftrieb des Keils).', 'A_w: part of the wedge below the water level, there with γ′ = γ − γ_w (the water pressure on the joint is U plus the buoyancy of the wedge).'));
  } else if (k.wedge.Awet >= k.wedge.A - EPS && k.wedge.A > EPS) {
    body += sk('deep', eq(plain(resultTex('G_K', `\\gamma' \\cdot A_K = ${plainNum(gamWet)} \\cdot ${A}`, k.Gwedge, d, 'kN/m', gamWet * Number(A)))));
    body += note(tx('Der Keil liegt unter dem Wasserspiegel: γ′ = γ − γ_w (der Wasserdruck auf die Fuge ist U plus der Auftrieb des Keils).', 'The wedge lies below the water level: γ′ = γ − γ_w (the water pressure on the joint is U plus the buoyancy of the wedge).'));
  } else {
    body += sk('deep', eq(plain(resultTex('G_K', `\\gamma \\cdot A_K = ${gam} \\cdot ${A}`, k.Gwedge, d, 'kN/m', k.layer.gamma * Number(A)))));
  }
  const Vs = fixed(s.N, d);
  const Gk = fixed(k.Gwedge, d);
  body += sk('deep', eq(plain(resultTex('V', `${inclined ? 'V' : 'N'}_{\\text{${L('Sohle', 'base')}}} + G_K = ${Vs} + ${Gk}`, k.V, d, 'kN/m', Number(Vs) + Number(Gk)))));
  // Eigenlast mit γ_G,stb wie in der Sohle (Entscheid Prüfrunde 26-12): V_d = γ_G,stb·V, in N′ und in T_d
  const gG = finite(k.gammaG) ? k.gammaG : 0.8;
  const vShown = fixed(k.V, d);
  const vdValue = finite(k.Vd) ? k.Vd : gG * k.V;
  body += sk('deep', eq(plain(resultTex('V_d', `\\gamma_{G,\\text{stb}} \\cdot V = ${factorText(gG)} \\cdot ${vShown}`, vdValue, d, 'kN/m', gG * Number(vShown)))));
  body += note(tx(
    `V: Mauer, Boden darüber und Bodenkeil – alles Eigenlast, darum wie in der Sohle mit γ_G,stb = ${factorText(gG)}.`,
    `V: wall, soil above it and soil wedge – all self-weight, hence with γ_G,stb = ${factorText(gG)} as in the base.`,
  ));
  // Erdwiderstand nur bis zur Spornspitze
  const Ept = fixed(k.EPassToe, d);
  body += toePassive(ctx, wall, ep, k.EPassToe);
  body += note(tx(
    'E_ph,Sp: Erdwiderstand nur bis zur Tiefe der Spornspitze – der Boden darunter liegt unter der Fuge und hält den gleitenden Körper nicht.',
    'E_ph,Sp: passive resistance only down to the depth of the toe tip – the soil below lies under the joint and does not hold the sliding body.',
  ));
  const a1 = fixed(s.EAct, d);
  const coh = fixed(s.ECoh, d);
  const hCalc = Number(a1) - (s.ECoh > EPS ? Number(coh) : 0) - Number(Ept);
  body += sk('deep', eq(plain(resultTex('H_k', s.ECoh > EPS ? `H_{\\text{dst}} - E_{\\text{c}} - E_{\\text{ph,Sp}} = ${a1} - ${coh} - ${Ept}` : `H_{\\text{dst}} - E_{\\text{ph,Sp}} = ${a1} - ${Ept}`,
    k.H, d, 'kN/m', hCalc))));
  const dr = fixed(s.Hd + s.gammaEInf * s.EPass, d); // treibender Teil von H_d (mit den Faktoren), Anteile aus dem Gleiten in der Sohle
  const dd = driveDesign(slidingDrive(s, wall), d, DRIVE_SYM);
  body += sk('deep', eq(plain(resultTex('H_{d,\\text{dst}}', `${dd.sym} = ${dd.mid}`, s.Hd + s.gammaEInf * s.EPass, d, 'kN/m', dd.calc))));
  body += sk('deep', eq(plain(resultTex('H_d', `H_{d,\\text{dst}} - ${factorText(k.EPassFactor)} \\cdot E_{\\text{ph,Sp}} = ${dr} - ${factorText(k.EPassFactor)} \\cdot ${Ept}`, k.Hd, d, 'kN/m', Number(dr) - k.EPassFactor * Number(Ept)))));
  body += note(tx('H_k: ohne Faktoren (für N′), H_d: mit den Faktoren (für T_d); H_d,dst ist der treibende Teil von H_d aus dem Gleiten in der Sohle.', 'H_k: without factors (for N′), H_d: with the factors (for T_d); H_d,dst is the driving part of H_d from sliding in the base.'));
  // Zerlegung auf die Fuge
  const ps = fixed(k.psi, psiDigits);
  body += sub(tx(`Zerlegung in der Fuge (ψ = ${ps}°)`, `Resolution in the joint (ψ = ${ps}°)`));
  const V = fixed(vdValue, d);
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
  let nSym = 'V_d \\cdot \\cos \\psi + H_k \\cdot \\sin \\psi';
  let nNum = `${V} \\cdot \\cos ${ps}^{\\circ} + ${br(H)} \\cdot \\sin ${ps}^{\\circ}`;
  let tRaw = Number(Hd) * Math.cos(p) - Number(V) * Math.sin(p);
  let tSym = 'H_d \\cdot \\cos \\psi - V_d \\cdot \\sin \\psi';
  let tNum = `${br(Hd)} \\cdot \\cos ${ps}^{\\circ} - ${V} \\cdot \\sin ${ps}^{\\circ}`;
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
  if (k.Rcohesion > 0) {
    const l = fixed(k.l, m3);
    rSym += ' + \\dfrac{c \\cdot l}{\\gamma_c}';
    rNum += ` + \\dfrac{${plainNum(k.layer.c)} \\cdot ${l}}{${factorText(s.gammaC)}}`;
    rCalc += (k.layer.c * Number(l)) / s.gammaC;
  }
  body += sk('deep', eq(plain(resultTex('R_d', `${rSym} = ${rNum}`, k.Rd, d, 'kN/m', rCalc))));
  body += note(tx(
    `In dieser Fuge reibt Boden auf Boden: volle Reibung tan φ / γ_φ; die Eigenlast zählt wie in der Sohle mit γ_G,stb = ${factorText(gG)} (in N′ und T_d).${k.Rcohesion > 0 ? ' Die Kohäsion wirkt auf der ganzen Fugenlänge l.' : ''}`,
    `On this surface soil slides on soil: full friction tan φ / γ_φ; the self-weight counts with γ_G,stb = ${factorText(gG)} as in the base (in N′ and T_d).${k.Rcohesion > 0 ? ' The cohesion acts along the whole joint length l.' : ''}`,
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
  // Vergleich mit der Sohle: der kleinere F_G zählt
  const fText = (value) => (value === Infinity ? '\\infty' : fixed(value, Math.max(2, ctx.mid)));
  const gov = s.governing === 'deep';
  body += sk('deep F_G', res(`F_G = \\min(F_{G,\\text{${L('Sohle', 'base')}}},\\ F_{G,N}) = \\min(${fText(s.F)},\\ ${fText(k.F)}) = ${underlined(fText(gov ? k.F : s.F))}${checkMark(s.ok)}`), s.ok);
  body += note(gov
    ? tx('Massgebend ist die tiefere Fuge unter der Schubnocke.', 'The deeper sliding surface below the shear key governs.')
    : tx('Massgebend bleibt das Gleiten in der Sohle.', 'Sliding in the base still governs.'));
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

// Sohldruck ohne q mit Kohäsion: Der Druck beginnt ohne q tiefer, die Anteile sind andere als mit q. Je Teilschicht, die
// sich über den Wegfall von E_aq hinaus ändert: Ordinaten ohne q, Druckbeginn, Kräfte und Momente um die Spornspitze.
// Leer, wenn nur E_aq wegfällt.
function changedEarth(ctx, wall, ep, parts0, sym) {
  const d = ctx.d;
  const m3 = ctx.m3;
  const q = wall.surcharge && finite(wall.surcharge.q) ? wall.surcharge.q : ctx.model && finite(ctx.model.q) ? ctx.model.q : 0;
  const of = (list, a) => list.filter((p) => p.side === 'active' && p.type !== 'surcharge' && p.nr === a.nr && (p.piece || 0) === (a.piece || 0));
  const sums = (list) => list.reduce((s, p) => [s[0] + (p.resisting ? -1 : 1) * p.F, s[1] + (p.resisting ? -1 : 1) * p.F * p.y], [0, 0]);
  const changed = ((ep && ep.active && ep.active.parts) || []).filter((a) => {
    const [x, y] = [sums(of(wall.pressures, a)), sums(of(parts0, a))];
    return Math.abs(x[0] - y[0]) > 1e-6 || Math.abs(x[1] - y[1]) > 1e-6;
  });
  if (!changed.length || !(q > 0)) return '';
  const syms = pressureSymbols(parts0);
  let html = '';
  const rows = [];
  for (const a of changed) {
    const mine = of(parts0, a);
    const idx = pieceNr(a);
    const K = a.K;
    const isMin = mine.some((p) => p.source === 'min');
    const Kx = isMin ? a.Kmin : K;
    const Ks = isMin ? `K_{\\text{ah${a.nr},min}}` : `K_{\\text{ah${a.nr}}}`;
    const tag = isMin ? `min${idx}` : `ah${idx}`;
    const [svT, svB] = [a.eTop / K, a.eBottom / K];
    const [sT, sB] = sameSteps(d, midText(svT, d), midText(svB, d));
    const [eT, eB] = [Kx * (svT - q), Kx * (svB - q)];
    const [e1, e2] = sameSteps(d, midText(eT, d), midText(eB, d));
    const ord = (word, sv, e, text) => eq(`e_{\\text{${tag},${word}}} = ${Ks} \\cdot (\\sigma_{\\text{v,${word}}} - q) = ${plainNum(Kx)} \\cdot (${sv} - ${plainNum(q)}) ${relation(Kx * (Number(sv) - q), text)} ${text}${unit('kN/m^2')}`);
    html += sub(tx(`Erddruck Schicht ${idx} ohne q`, `Earth pressure layer ${idx} without q`));
    html += ord(sym.top, sT, eT, e1) + ord(sym.bottom, sB, eB, e2);
    const sigmaC = finite(a.Ec) && a.h > 0 ? a.Ec / a.h : 0;
    const ec = midText(sigmaC, d);
    if (isMin) {
      html += given(tx('Ohne q ist in dieser Schicht der Mindesterddruck massgebend: Er ist grösser als der Erddruck mit Kohäsion.', 'Without q the minimum earth pressure governs in this layer: it is larger than the earth pressure with cohesion.'));
    } else if (!mine.length) {
      html += given(tx(`Der Druck ist auch unten kleiner als e_c = ${ec} kN/m²: Ohne q gibt diese Schicht keinen Erddruck.`, `Even at the bottom the pressure is smaller than e_c = ${ec} kN/m²: without q this layer gives no earth pressure.`));
    } else {
      const t0 = mine[0].tStart || 0;
      const hp = mine[0].hPressure;
      if (t0 > EPS) {
        const g = finite(a.gammaEff) ? a.gammaEff : a.gamma;
        const [t0t, ht, hpt] = [fixed(t0, m3), fixed(a.h, m3), fixed(hp, m3)];
        html += eq(`t_0 = \\dfrac{e_{\\text{c}} - e_{\\text{${tag},${sym.top}}}}{${a.wet ? "\\gamma'" : '\\gamma'} \\cdot ${Ks}} = \\dfrac{${ec} - ${e1}}{${plainNum(g)} \\cdot ${plainNum(K)}} ${relation((Number(ec) - Number(e1)) / (g * K), t0t)} ${t0t}${unit('m')}`);
        html += eq(`h_p = h - t_0 = ${ht} - ${t0t} ${relation(Number(ht) - Number(t0t), hpt)} ${hpt}${unit('m')}`);
      }
      if (a.min) html += given(tx('Der Erddruck mit Kohäsion bleibt auch ohne q grösser als der Mindesterddruck und ist massgebend.', 'Without q, too, the earth pressure with cohesion stays larger than the minimum earth pressure and governs.'));
    }
    if (mine.length) {
      html += bridgeLines(ctx, { ...wall, pressures: mine, surcharge: { q: 0 } }, null, mine.map((p) => syms[parts0.indexOf(p)]), sym, 'x_R');
      for (const p of mine) {
        const s = syms[parts0.indexOf(p)];
        const M = (p.resisting ? 1 : -1) * p.F * p.y;
        rows.push(row([td(s.html), td(htmlNum(p.F, d), 'num'), td(htmlNum(p.z, m3), 'num'), td(htmlNum(p.y, m3), 'num'), td(htmlNum(M, d), 'num')], '', 'x_R'));
      }
    }
  }
  if (rows.length) {
    html += tableHtml([th(escapeHtml(L('Teil ohne q', 'Part without q'))), th('F [kN/m]', true), th('z [m]', true), th('y = D − z [m]', true), th('± F · y [kNm/m]', true)], rows);
    html += given(tx('z liegt im Schwerpunkt der Druckfläche: Rechteck und Kohäsion in halber Höhe h_p, Dreieck bei zwei Dritteln von h_p. Zurückdrehende Momente (↻) positiv, kippende (↺) negativ.', 'z lies at the centroid of the pressure area: rectangle and cohesion at half the height h_p, triangle at two thirds of h_p. Moments turning back (↻) positive, overturning (↺) negative.'));
  }
  return html;
}

function soilPressureStep(ctx, wall, sym, ep) {
  // Mit veränderlicher Auflast (Entscheid 08.12.2026) zwei Fälle: ausführlich mit q (cases.withQ), kurz ohne q; oben im
  // Ergebnis steht der massgebende Fall (wall.soilPressure.governing: grössere Ausmitte), σ_max aus dem Fall mit dem
  // grösseren Druck (sigmaCase). Die Skizze zeigt den Fall mit dem grössten Druck
  const top = wall.soilPressure;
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
  const title = L('Sohldruck', 'Base pressure');
  const drawn = !cases ? null : top.sigmaCase || (finite(cases[top.governing].xR) ? top.governing : 'withQ');
  const sketchWall = cases ? { ...wall, soilPressure: cases[drawn] } : wall;
  const Ut = withU ? fixed(sp.U, d) : '';
  const MUt = withU ? fixed(sp.MU, d) : '';
  const uLines = () => {
    if (!withU) return '';
    const sU = fixed(sp.sU, m3);
    return sk('x_R', eq(plain(resultTex('M_U', `U \\cdot ${XU} = ${Ut} \\cdot ${sU}`, sp.MU, d, 'kNm/m', Number(Ut) * Number(sU)))));
  };
  if (!sp.valid && !finite(sp.M)) {
    body += given(msgList(wall.warnings.filter((w) => w.code === 'wallResultantOutsideBase'), ctx.d) || tx('Der Sohldruck lässt sich nicht berechnen.', 'The base pressure cannot be calculated.'));
    if (cases) body += verdictNote(); // die Hilfszeilen unten sind hier noch nicht angelegt
    addStep(ctx, title, body);
    return;
  }
  const mvCalc = mCalc.reduce((s, v) => s + v, 0);
  body += sk('N x_R', eq(plain(resultTex('M_V', `${mTerms.map((t) => t.sym).join(' + ')} = ${mTerms.map((t) => t.num).join(' + ')}`, sp.Mv.total, d, 'kNm/m', mvCalc))));
  // Höhe y über der Spornspitze: nicht der Hebel der Tabelle, wenn die Kippachse nicht dort liegt oder Anteile darunter liegen
  const byHeight = inclined || Boolean(wall.moments && wall.moments.signed);
  const mhLine = (s, list) => {
    const hr = fixed(s.MhResisting, d);
    const hd = fixed(s.MhDriving, d);
    // Summanden F·y: Die blossen Summen standen nirgends (mit Wasser zählt U in ΣM_dst mit, unter der Achse dreht das Vorzeichen)
    const values = list.map((p) => (p.resisting ? 1 : -1) * p.F * p.y);
    const [back, over] = [sumTex(values.filter((v) => Number(fixed(v, d)) > 0), d), sumTex(values.filter((v) => Number(fixed(v, d)) < 0).map((v) => -v), d)];
    const many = (t) => (/[+-]/.test(t) ? `(${t})` : t);
    const total = s.MhResisting <= 0 ? `-${hd}` : `${hr} - ${hd}`;
    const spelled = `${s.MhResisting > 0 && back.tex ? many(back.tex) : ''}${over.tex ? `${s.MhResisting > 0 && back.tex ? ' - ' : '-'}${many(over.tex)}` : ''}`;
    const same = (s.MhResisting <= 0 || fixed(back.calc, d) === hr) && fixed(over.calc, d) === hd;
    const mid = `\\Sigma E \\cdot y = ${spelled && spelled !== total ? `${spelled} ${same ? '=' : '\\approx'} ` : ''}${total}`;
    return sk('x_R', eq(plain(resultTex('M_H', mid, s.Mh, d, 'kNm/m', Number(s.MhResisting > 0 ? hr : 0) - Number(hd)))));
  };
  body += mhLine(sp, wall.pressures);
  body += note(byHeight
    ? tx('M_H: Erddruck-Anteile mal ihre Höhe y = D − z über der Spornspitze (darunter negativ); was zurückdreht (↻) positiv, was kippt (↺) negativ – ohne Faktoren.', 'M_H: earth pressure components times their height y = D − z above the toe tip (negative below it); what turns back (↻) positive, what overturns (↺) negative – without factors.')
    : tx('M_H: Erddruck-Anteile mal Hebel y aus der Momententabelle; haltende (Erdwiderstand, Kohäsion) positiv, kippende negativ – ohne Faktoren.', 'M_H: earth pressure components times lever arm y from the table of moments; stabilising ones (passive resistance, cohesion) positive, overturning ones negative – without factors.'));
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
    const hold = wall.pressures.filter((p) => p.resisting).reduce((sum, p) => sum + Math.abs(p.F), 0);
    const a1 = fixed(drive, d);
    const a2 = fixed(hold, d);
    body += sk('N', eq(plain(resultTex('H_k', hold > EPS ? `H_{\\text{dst}} - H_{\\text{stb}} = ${a1} - ${a2}` : `H_{\\text{dst}}`, sp.H, d, 'kN/m', hold > EPS ? Number(a1) - Number(a2) : sp.H))));
    body += note(tx(
      `H_k: waagrechte Kraft auf die Mauer zur Luftseite, ohne Faktoren – treibende Erddruck-Anteile${hold > EPS ? ' minus haltende (Erdwiderstand, Kohäsion)' : ''}.`,
      `H_k: horizontal force on the wall towards the front side, without factors – driving earth pressure components${hold > EPS ? ' minus stabilising ones (passive resistance, cohesion)' : ''}.`,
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
    return sk('x_R N', eq(plain(resultTex(XS, `\\dfrac{${symTop}}{${NS}} = \\dfrac{${numTop}}{${N}}`, s.xR, m3, 'm', calcTop / Number(N)))));
  };
  const b = fixed(sp.b, inclined ? m3 : inputDigits([sp.b], m));
  const eLine = (s) => {
    const xR = fixed(s.xR, m3);
    return sk('e', eq(plain(resultTex('e', `\\left|\\dfrac{${BS}}{2} - ${XS}\\right| = \\left|\\dfrac{${b}}{2} - ${Number(xR) < 0 ? `(${xR})` : xR}\\right|`, s.e, m3, 'm', Math.abs(Number(b) / 2 - Number(xR))))));
  };
  // In der Übersicht stehen die Ergebnisse beider Fälle hintereinander: je mit „mit q“ bzw. „ohne q“ davor (in der
  // Rechnung sagt es der Zwischentitel, css/solution.css .gb-key-case)
  const caseTag = (withQ) => {
    const key = withQ ? 'withQ' : 'withoutQ';
    const gov = sigmaDiffers(top)
      ? (top.sigmaCase === key ? L('(massgebend für σ_max)', '(governs for σ_max)') : L('(massgebend für e)', '(governs for e)'))
      : top.governing === key ? L('(massgebend)', '(governs)') : '';
    return `<div class="sol-res gb-res-text gb-key-case">${escapeHtml(withQ ? L('mit q', 'with q') : L('ohne q', 'without q'))}${gov ? ` ${subscripts(escapeHtml(gov))}` : ''}:</div>`;
  };
  if (cases) body += caseTag(true);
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
  const pressures = (s, detail) => {
    let out = '';
    const N = fixed(s.N, d);
    const e = fixed(s.e, m3);
    const core = verdictTexts(s.e, s.kern, s.inCore, m3, 'le');
    if (s.inCore) {
      out += sk('e core', res(`e = ${underlined(core.value)} \\le \\dfrac{${BS}}{6} = ${core.limit}${unit('m')}${checkMark(true)}`), true);
      if (detail) out += note(tx('Die Resultierende liegt im Kern: Die ganze Sohle ist gedrückt.', 'The resultant lies within the kern: the whole base is in compression.'));
      out += sk('sigma_m', eq(plain(resultTex('\\sigma_m', `\\dfrac{${NS}}{${BS}} = \\dfrac{${N}}{${b}}`, s.sigmaMean, d, 'kN/m^2', Number(N) / Number(b)))));
      const sm = fixed(s.sigmaMean, d);
      const ratio = `\\dfrac{6 \\cdot ${e}}{${b}}`;
      const r = (6 * Number(e)) / Number(b);
      out += sk('sigma_max', res(resultTex('\\sigma_{\\max}', `\\sigma_m \\cdot \\left(1 + \\dfrac{6e}{${BS}}\\right) = ${sm} \\cdot \\left(1 + ${ratio}\\right)`, s.sigmaMax, d, 'kN/m^2', Number(sm) * (1 + r))));
      const minRaw = Number(sm) * (1 - r);
      out += sk('sigma_min', res(resultTex('\\sigma_{\\min}', `\\sigma_m \\cdot \\left(1 - \\dfrac{6e}{${BS}}\\right) = ${sm} \\cdot \\left(1 - ${ratio}\\right)`, s.sigmaMin, d, 'kN/m^2', Math.max(0, minRaw))));
    } else if (s.valid) {
      out += sk('e core', res(`e = ${underlined(core.value)} > \\dfrac{${BS}}{6} = ${core.limit}${unit('m')}`));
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
      out += sk('sigma_min', res(`\\sigma_{\\min} = ${underlined('0')}`));
      const okHalf = s.bContact >= s.b / 2 - EPS;
      const halfShown = verdictTexts(s.bContact, s.b / 2, okHalf, m3, 'ge');
      // Ergebniszeile: Als blosse Formel zählte ihr ✗ nicht, und der Schritt erbte das ✓ vom Fall ohne q (Abnahme 24.12.2026)
      out += sk('b_Druck', res(`${sym.bP} = ${halfShown.value} ${okHalf ? '\\ge' : '<'} \\dfrac{${BS}}{2} = ${halfShown.limit}${unit('m')}${checkMark(okHalf)}`), okHalf);
      if (detail) {
        out += note(okHalf
          ? tx('Regel: Die Fuge darf höchstens bis zur Fundamentmitte klaffen (b_Druck ≥ b/2, gleichbedeutend mit e ≤ b/3). Die gedrückte Breite ist mindestens halb so breit wie die Sohle.', 'Rule: the joint may open at most up to the middle of the footing (b_contact ≥ b/2, equivalent to e ≤ b/3). The compressed width is at least half the base width.')
          : tx('Regel: Die Fuge darf höchstens bis zur Fundamentmitte klaffen (b_Druck ≥ b/2, gleichbedeutend mit e ≤ b/3). Die Fuge klafft über mehr als die halbe Sohle.', 'Rule: the joint may open at most up to the middle of the footing (b_contact ≥ b/2, equivalent to e ≤ b/3). The joint opens over more than half the base.'));
      }
    } else {
      out += given(msgList(wall.warnings.filter((w) => w.code === 'wallResultantOutsideBase'), ctx.d) || tx('Der Sohldruck lässt sich nicht berechnen.', 'The base pressure cannot be calculated.'));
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
    }
    return out;
  };
  // Fall ohne q: ohne G_q auf der Ferse und ohne den Erddruck aus q, sonst gleich; Vergleich und massgebender Fall
  function caseWithoutQ() {
    const s0 = cases.withoutQ;
    let out = sub(tx('Ohne die veränderliche Auflast q', 'Without the variable surcharge q')) + caseTag(false);
    const parts0 = Array.isArray(s0.parts) ? s0.parts : wall.pressures.filter((p) => p.type !== 'surcharge');
    const earth0 = changedEarth(ctx, wall, ep, parts0, sym);
    out += earth0 ? given(tx(
      'Ohne q fehlt ihr Gewicht G_q auf der Ferse. Auch der Erddruck ist kleiner: Mit Kohäsion fällt aber nicht nur E_aq weg, die Zugzone reicht ohne q auch tiefer. Darum ist der Erddruck hier ohne q neu gerechnet; was unten nicht steht, bleibt gleich.',
      'Without q its weight G_q on the heel is missing. The earth pressure is smaller, too: with cohesion, not only E_aq drops out, the tension zone also reaches deeper without q. The earth pressure is therefore recalculated here without q; what is not listed below stays the same.',
    )) + earth0 : note(tx(
      'Ohne q fehlen ihr Gewicht G_q auf der Ferse und der Erddruck aus q; alles andere bleibt gleich.',
      'Without q its weight G_q on the heel and the earth pressure from q are missing; everything else stays the same.',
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
    out += mhLine(s0, parts0);
    if (inclined) {
      // wie mit q, ohne den Erddruck aus der Auflast E_aq. Mit Kohäsion fällt nicht genau E_aq weg (der Druck beginnt ohne q
      // tiefer): dann die neu gerechneten Summen
      const drive = wall.pressures.filter((p) => !p.resisting).reduce((sum, p) => sum + Math.abs(p.F), 0);
      const fromQ = wall.pressures.filter((p) => !p.resisting && p.type === 'surcharge').reduce((sum, p) => sum + Math.abs(p.F), 0);
      const before = wall.pressures.filter((p) => p.resisting).reduce((sum, p) => sum + Math.abs(p.F), 0);
      // unabhängig von den Nachkommastellen: Mit 0 Stellen stand sonst im selben Schritt H_stb = 52 und 51
      if (Math.max(Math.abs(drive - fromQ - s0.Hdriving), Math.abs(before - s0.Hresisting)) > 1e-6) {
        const hold = s0.Hresisting;
        const [a0, a2] = [fixed(s0.Hdriving, d), fixed(hold, d)];
        out += given(tx(`Mit Kohäsion fällt ohne q nicht genau E_aq weg. Die Erddrücke sind darum ohne q neu gerechnet: H_dst = ${a0} kN/m${hold > EPS ? `, H_stb = ${a2} kN/m` : ''}.`,
          `With cohesion, leaving out q does not remove exactly E_aq. The earth pressures are therefore recalculated without q: H_dst = ${a0} kN/m${hold > EPS ? `, H_stb = ${a2} kN/m` : ''}.`));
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
    if (sigmaDiffers(top)) {
      const peak = cases[top.sigmaCase];
      const [de, en] = top.sigmaCase === 'withQ' ? [['ohne', 'mit'], ['without', 'with']] : [['mit', 'ohne'], ['with', 'without']];
      return given(tx(`Für die Ausmitte e ist der Fall ${de[0]} q massgebend, für σ_max der Fall ${de[1]} q. Mit dem zulässigen Wert vergleichst du σ_max = ${fixed(peak.sigmaMax, d)} kN/m².`,
        `The case ${en[0]} q governs for the eccentricity e, the case ${en[1]} q for σ_max. Compare σ_max = ${fixed(peak.sigmaMax, d)} kN/m² with the allowable value.`));
    }
    let why0;
    if (sp.valid !== s0.valid) {
      why0 = tx(`${gov ? 'ohne' : 'mit'} q liegt die Resultierende ausserhalb der Sohle`, `${gov ? 'without' : 'with'} q the resultant lies outside the base`);
    } else if (!sp.valid) {
      why0 = tx('in beiden Fällen liegt die Resultierende ausserhalb der Sohle', 'in both cases the resultant lies outside the base');
    } else if (Math.abs(sp.e - s0.e) > 1e-9) {
      why0 = tx('grössere Ausmitte e', 'larger eccentricity e');
    } else {
      why0 = tx('gleiche Ausmitte, grösserer Sohldruck σ_max', 'same eccentricity, larger base pressure σ_max');
    }
    return given(gov
      ? tx(`Massgebend ist der Fall ohne q (${why0}).`, `The case without q governs (${why0}).`)
      : tx(`Massgebend ist der Fall mit q (${why0}).`, `The case with q governs (${why0}).`));
  }
  body += pressures(sp, true);
  if (cases) body += caseWithoutQ();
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
  sketchLast(ctx, 'base', { wall: sketchWall, model: ctx.model, decimals: d, caseQ: drawn });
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
  const top = wall.soilPressure;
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
      if (wall.tipping) tippingStep(ctx, wall, sym);
      if (wall.sliding) slidingStep(ctx, wall, sym);
      if (wall.sliding && wall.sliding.deep) deepSlidingStep(ctx, wall, ep);
      if (wall.soilPressure && wall.tipping) soilPressureStep(ctx, wall, sym, ep);
      if (wall.tipping) settlementStep(ctx, wall, sym);
      if (wall.tipping) closeLast(ctx, given(tx(...NOT_CHECKED.wall)));
      if (errors.length) {
        hint(L('Nicht berechnet', 'Not calculated'), `${tx('Die Nachweise fehlen:', 'The checks are missing:')}<br>${msgList(errors, ctx.d)}`);
      }
    });
  }
  return finish(ctx);
}

registerSolution('wall', wallSolution);
