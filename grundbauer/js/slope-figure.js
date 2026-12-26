// Skizze der Böschung (Modus „Böschung“) als SVG-String – ohne DOM, in Node testbar.
//
// drawSlopeFigure(model, sl, view) → { svg, frame }
//   model  Datenmodell (model.js, mode 'slope'); gelesen werden nur model.slope.qWidth (Auflast ohne Breite) und für die
//          Koten model.slope.heights / toeLevel: Mit heights 'levels' stehen BOK, BUK und die Bermen als Kote im Bild
//          (offenes Dreieck auf dem Gelände, Zahl daneben), der waagrechte GWS mit seiner Kote („GWS 436.25“)
//   sl     Ergebnis von computeSlope (js/slope.js, Schema docs/web/schema-boeschung.md). Gelände, Schichten, Wasser und
//          Auflast kommen immer aus sl.geometry – auch wenn sl.ok false ist (dann ohne Gleitkreis). Ohne geometry gibt
//          die Funktion { svg: '' } zurück; app.js zeigt dann die vorläufige Skizze (fallbackSlopeFigure).
//   view   { width, decimals, print, cover, lang, colorOf(layerId) → 1…8, style, uid } wie bei figure.js, dazu
//          hidden   ausgeblendete Ergebnisse (Liste aus SLOPE_TOGGLES: 'arc', 'free', 'wedge', 'own'), nur Ansicht
//          toggles  Legendenzeilen F_Kreis, F_Spencer, F_Keil und F_eigen als Knöpfe (nur am Bildschirm, nie im Druck)
//   frame  { width, height, scale (px/m), toX(x), toY(y), window { x0, x1, y0, y1 } [m], toe, crest [px],
//            center { x, y, inside, hint } [px] | null, results, legend { x0, y0, x1, y1, below } | null,
//            own { x, y, inside } [px] – nur mit gültigem eigenem Gleitkreis (sl.ownCircle) }
//
// Lage wie in der vorläufigen Skizze: Krone rechts, Fuss links, die Böschung fällt nach links. Aufbau von links nach
// rechts: Masskette H | Vorland, Böschung, Krone | Masskette des Wasserspiegels (nur mit Wasser; z_GWS = Tiefe unter der
// Krone bzw. d = Flurabstand, benannt wie im Formular und im Lösungsweg).
// Inhalt: Schichten mit Farbe bzw. Bodensignatur (Stile wie figure.js), Wasserlinie mit Wasserzeichen ▽, Auflast q mit
// Pfeilen von a bis a + b (ohne Breite bis zum Rand), Masse H, Neigungsdreieck 1 : n, Winkel β am Fuss, a und b der
// Auflast; als Ergebnis der massgebende Gleitkreis (Bogen, Lamellen, Mittelpunkt M, Radius R, getönte Gleitmasse,
// Bewegungspfeil), die ebene Gleitfuge des Starrkörperverfahrens gestrichelt mit θ und eine Legende der Sicherheiten.
// Legendenzeile F∞ (Entscheid vom 21.12.2026): mit „Schicht n“, wenn mehrere Schichten die Böschungsfläche schneiden,
// „Überschlag“, wenn er nicht zum Urteil zählt (keine Schicht ohne Kohäsion, F∞ dann mit c), fett mit „massgebend“,
// wenn er das Urteil trägt (sl.governs = 'infinite'; der Kreis bleibt dann mit Lamellen und Tönung gezeichnet).
//
// Bermen (geo.parts, geo.berms): Das Gelände kommt mit den Absätzen aus geo.ground. Je Böschungsteil ein
// Neigungsdreieck 1 : n und der Winkel am Fuss des Teils (unten β, über Berme k β_k wie im Formular); je Berme die
// Höhe z_k über dem Fuss als Bezugsmass vom Fuss aus in eigenen Spalten zwischen H und dem Schnitt (aussen H, innen
// das niedrigste z: keine Hilfslinie kreuzt eine Masslinie), in derselben Spalte als Kette darüber die Höhe des Teils
// über der Berme (bis zur nächsten Berme bzw. zur Krone, nur die Zahl). Unter dem Schnitt eine waagrechte Masskette
// mit den Längen der Teile (L_1 unten, L_2 … darüber, wie im Formular) und den Breiten b_k der Bermen, darunter das
// Gesamtmass L vom Fuss bis zur Kante; die Hilfslinien kommen von Fuss, Bermenecken und Kante herunter. Am Handy
// (unter 520 px) sind nur H und L vermasst, die Einzelmasse stehen als Textzeilen unter dem Schnitt. Die Gleitfuge endet am Austritt, auf der Krone oder auf einer Berme. Ohne Bermen bleibt das Bild wie bisher.
//
// Schichten: Liegt mindestens eine Schichtgrenze im Ausschnitt, steht die Dicke der Schichten ab der Krone als Kette im
// Boden am rechten Rand des Schnitts (Enden auf dem Gelände und den Schichtgrenzen, ohne Hilfslinien; die Zahl
// waagrecht links daneben, im Boden mit Schild).
//
// Eigener Gleitkreis (sl.ownCircle, nur wenn gültig und nicht bei „Eigene Lösung prüfen“): Bogen gestrichelt in Violett
// (Farbe der Kohäsion, in allen Stilen deutlich anders als der massgebende Bogen), ohne Lamellen und Tönung; Mittelpunkt
// M_e als Schrägkreuz und Radius R_e zum Austritt nur, wenn M_e ohnehin im Ausschnitt liegt (sonst M_e und R_e als Zeile
// in der Legende); Legendenzeile F_eigen. Der Ausschnitt umfasst auch diesen Bogen. Ein ungültiger eigener Kreis steht als
// Hinweis unten links. Ohne eigenen Kreis bleibt das Bild Zeichen für Zeichen wie bisher.
//
// Ein- und Ausblenden (view.hidden, Zustand in app.js nur im Speicher der Seite): Eine ausgeblendete Gruppe wird ganz
// berechnet und platziert, aber nicht gezeichnet – nichts rückt nach, Legende und übrige Beschriftung bleiben stehen.
// Gruppen: 'arc' Gleitkreis mit M, R und (massgebend) Lamellen, Tönung und Pfeil; 'free' freie Gleitfläche samt Körper;
// 'wedge' Gleitfuge mit θ (Bogen und Wert); 'own' eigener Kreis mit M_e und R_e. Ihre Legendenzeilen (auch R bzw. R_e
// in der Legende) bleiben blass (opacity 0.4) mit durchgestrichenem Zeichen. F_∞ hat keine Linie. Mit view.toggles
// sind die vier F-Zeilen Knöpfe (role="button", tabindex, aria-pressed = eingeblendet, <title> „Ein- oder ausblenden“,
// Trefferfläche über die ganze Zeile); im Druck und im gespeicherten Bild ohne diese Steuerung. Ohne hidden und ohne
// toggles bleibt das Bild Zeichen für Zeichen wie bisher.
//
// Freie Gleitfläche nach Spencer (sl.free, nur mit dem Umschalter, nicht bei „Eigene Lösung prüfen“): Polygonzug
// strichpunktiert in der Farbe der Auflast der Palette (Bernstein; in Lehrbuch, Sepia und Tusche Tinte, dort trennt
// das Strichmuster sie von Gelände und Kreis). Die massgebende Fläche (sl.governs) bekommt Lamellen, Tönung und
// Bewegungspfeil; ist es die freie Fläche, steht der Kreis nur als (etwas dünnere) Linie mit M und R da. Legendenzeile
// F_Spencer (mit SIA 267 F_Spencer,d), „massgebend“ bei der massgebenden Fläche. θ und die Zwischenkräfte stehen nur
// im Lösungsweg. Der Ausschnitt umfasst die Fläche. sl.free = null mit Kreis (keine zulässige Fläche): Hinweis unten
// links. Ohne sl.free (Umschalter aus) bleibt das Bild Zeichen für Zeichen wie bisher.
//
// Ausschnitt: Er umfasst Böschung, Gleitbogen, Gleitfuge und Auflast. Der Mittelpunkt M kommt in den Ausschnitt, wenn
// der Radius höchstens rund das Doppelte der Sehne Austritt–Eintritt ist und das Bild dadurch höchstens gut doppelt so
// hoch und der Massstab nicht viel kleiner wird. Sonst (flache Kreise mit weit entferntem Mittelpunkt, typisch bei
// c = 0) endet der Radius am Bildrand mit einem Pfeil „M“: R steht an der Linie, damit ist M eindeutig bestimmt, und
// Böschung und Bogen bleiben gross genug zum Lesen.
//
// Beschriftungen nehmen den freien Platz mit den geringsten Kosten: nie über anderer Schrift oder einer wichtigen Linie
// (Bogen, Gelände, Wasserlinie, Gleitfuge, Auflast, Masslinien), möglichst nicht über weniger wichtigen (Lamellen,
// Hilfslinien). Steht eine Beschriftung im Boden oder auf einer Linie, bekommt sie ein Schild in Papierfarbe; im Druck
// und in Lehrbuch, Sepia und Tusche immer. Findet R, θ, β, 1 : n, q oder der Name des Wassers keinen freien Platz,
// steht der Wert in der Legende; Schichtangaben ohne Platz stehen mit einem Farbkästchen unter dem Schnitt, ebenso die
// Legende selbst, wenn oben und unten in der Skizze kein ruhiger Platz frei ist (das Bild wird dann höher).
//
// Die Helfer für Text, Linien und Platzwahl kommen aus figure.js. Eigene Fassungen gibt es nur für das, was dort vom
// Zustand des laufenden drawFigure abhängt (Palette, Schild, kursive Formelzeichen) oder im Inneren von build steckt
// (Bodensignaturen, Erdkamm): Kacheln und Masse der Signaturen sind gleich wie in figure.js. Muster-IDs „gbsl-…“
// tragen Stil, Druck-Kennung und view.uid.
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { verdictDigits, slopePartNames } from './verdict.js';
import { DIM_STYLE, dimSlash } from '../shared/dimension.js';
import {
  COLORS, FIGURE_STYLE_DEFS, LAYER_HEX, FONT, soilKind, withSoil, plainText, textWidth, textBox, segmentHitsBox, createPlacer,
  lineSvg, polySvg, arrowSvg,
  LINE_WEIGHTS, dimLine, extLine,
} from './figure.js';

const DEG = Math.PI / 180;
// Ein- und ausblendbare Ergebnisse (view.hidden): Gleitkreis, freie Gleitfläche, Gleitfuge, eigener Kreis
export const SLOPE_TOGGLES = ['arc', 'free', 'wedge', 'own'];
const FOOT_PX = 12.5; // Schriftgrösse von .gb-muted am Bildschirm (Fusszeile, css/grundbauer.css)
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, fallback = 0) => (fin(v) ? v : fallback);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r1 = (v) => Math.round(v * 10) / 10;
const esc = escapeHtml;
const isPt = (p) => !!p && typeof p === 'object' && fin(p.x) && fin(p.y);
const ptsText = (pts) => pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
const uniqSorted = (list) => list.filter(fin).sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-9);
const segsOf = (pts) => pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], p[0], p[1]]);

// ---------------------------------------------------------------- Ergebnis lesen (alles prüfen, nichts voraussetzen)

function readGeo(g) {
  if (!g || typeof g !== 'object') return null;
  if (!(fin(g.H) && g.H > 0) || !(fin(g.beta) && g.beta > 0 && g.beta < 90) || !(fin(g.L) && g.L > 0)) return null;
  if (!isPt(g.toe) || !isPt(g.crest)) return null;
  const ground = (Array.isArray(g.ground) ? g.ground : []).filter(isPt).map((p) => ({ x: p.x, y: p.y }));
  if (ground.length < 2 || ground.some((p, i) => i > 0 && p.x < ground[i - 1].x - 1e-9)) return null;
  const layers = (Array.isArray(g.layers) ? g.layers : [])
    .filter((l) => l && typeof l === 'object' && fin(l.yTop) && (l.yBottom === null || l.yBottom === undefined || fin(l.yBottom)))
    // mit Bemessungswerten (SIA 267) rechnet der Kern mit φ_d, c_d: Beschriftung und Signatur zeigen den Boden, wie er
    // eingegeben ist (phiK, cK)
    .map((l, i) => ({ id: l.id, nr: fin(l.nr) ? l.nr : i + 1, yTop: l.yTop, yBottom: fin(l.yBottom) ? l.yBottom : null, gamma: l.gamma, phi: fin(l.phiK) ? l.phiK : l.phi, c: fin(l.cK) ? l.cK : l.c }));
  let water = null;
  if (g.water && typeof g.water === 'object' && Array.isArray(g.water.line)) {
    const line = g.water.line.filter(isPt).map((p) => ({ x: p.x, y: p.y }));
    if (line.length >= 2 && !line.some((p, i) => i > 0 && p.x < line[i - 1].x - 1e-9)) {
      water = { kind: g.water.kind === 'parallel' ? 'parallel' : 'level', depth: fin(g.water.depth) ? g.water.depth : null, line };
    }
  }
  const ld = g.load;
  // Auflast wie eingegeben (mit Bemessungswerten steht q_d = γ_Q · q in q, der eingegebene Wert in qK)
  const load = ld && typeof ld === 'object' && fin(ld.q) && ld.q > 0 && fin(ld.x1) && fin(ld.x2) && ld.x2 > ld.x1 ? { q: fin(ld.qK) ? ld.qK : ld.q, x1: ld.x1, x2: ld.x2 } : null;
  const steps = readBerms(g);
  return {
    H: g.H, beta: g.beta, L: g.L, n: fin(g.n) && g.n > 0 ? g.n : g.L / g.H,
    toe: { x: g.toe.x, y: g.toe.y }, crest: { x: g.crest.x, y: g.crest.y },
    xMax: fin(g.xMax) ? g.xMax : null, ground, layers, water, load,
    parts: steps ? steps.parts : null, berms: steps ? steps.berms : [],
  };
}

// Böschungsteile und Bermen (Schema): nur mit mindestens einer Berme und wenn jeder Teil und jede Berme gültig ist und
// die Teile von unten nach oben aufeinander folgen; sonst null (dann ein Teil vom Fuss bis zur Kante wie bisher)
function readBerms(g) {
  const parts = Array.isArray(g.parts) ? g.parts : [];
  const berms = Array.isArray(g.berms) ? g.berms : [];
  if (parts.length < 2 || berms.length !== parts.length - 1) return null;
  const okPart = (p) => !!p && typeof p === 'object' && [p.x0, p.x1, p.y0, p.y1, p.beta, p.n].every(fin)
    && p.x1 > p.x0 && p.y1 > p.y0 && p.beta > 0 && p.beta < 90 && p.n > 0;
  const okBerm = (b) => !!b && typeof b === 'object' && [b.y, b.b, b.xL, b.xR].every(fin) && b.b > 0 && b.xR > b.xL;
  if (!parts.every(okPart) || !berms.every(okBerm)) return null;
  // Berme k liegt zwischen Teil k (darunter) und Teil k + 1 (darüber), alles von links unten nach rechts oben
  const tol = 1e-6;
  const chained = berms.every((b, i) => Math.abs(b.y - parts[i].y1) <= tol && Math.abs(b.y - parts[i + 1].y0) <= tol
    && b.xL >= parts[i].x1 - tol && b.xR <= parts[i + 1].x0 + tol);
  if (!chained) return null;
  return {
    parts: parts.map((p, i) => ({ nr: i + 1, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, beta: p.beta, n: p.n })),
    berms: berms.map((b, i) => ({ nr: i + 1, y: b.y, b: b.b, xL: b.xL, xR: b.xR })),
  };
}

function readCircle(c) {
  if (!c || typeof c !== 'object' || !isPt(c.center) || !(fin(c.R) && c.R > 0) || !isPt(c.entry) || !isPt(c.exit)) return null;
  const arc = (Array.isArray(c.arc) ? c.arc : []).filter(isPt).map((p) => ({ x: p.x, y: p.y })).sort((a, b) => a.x - b.x);
  if (arc.length < 2 || !(arc[arc.length - 1].x - arc[0].x > 1e-6)) return null;
  const cuts = [];
  for (const slice of Array.isArray(c.slices) ? c.slices : []) {
    if (slice && fin(slice.xL)) cuts.push(slice.xL);
    if (slice && fin(slice.xR)) cuts.push(slice.xR);
  }
  return {
    F: fin(c.F) ? c.F : null, R: c.R, arc, cuts,
    center: { x: c.center.x, y: c.center.y }, entry: { x: c.entry.x, y: c.entry.y }, exit: { x: c.exit.x, y: c.exit.y },
  };
}

// Freie Gleitfläche nach Spencer: Knoten von links (Austritt) nach rechts (Eintritt) mit streng steigendem x
function readFreeSurface(j) {
  if (!j || typeof j !== 'object' || !Array.isArray(j.nodes)) return null;
  const nodes = j.nodes.filter(isPt).map((p) => ({ x: p.x, y: p.y }));
  if (nodes.length < 2 || nodes.length !== j.nodes.length || nodes.some((p, i) => i > 0 && !(p.x > nodes[i - 1].x + 1e-9))) return null;
  const cuts = [];
  for (const slice of Array.isArray(j.slices) ? j.slices : []) {
    if (slice && fin(slice.xL)) cuts.push(slice.xL);
    if (slice && fin(slice.xR)) cuts.push(slice.xR);
  }
  // Zugriss am oberen Ende (j.crack): lotrecht vom letzten Knoten (Rissgrund) bis zum Gelände (Rissoberkante)
  const c = j.crack;
  const end = nodes[nodes.length - 1];
  const crack = c && typeof c === 'object' && fin(c.x) && fin(c.yTop) && fin(c.yBottom) && c.yTop > c.yBottom + 1e-9
    && Math.abs(c.x - end.x) < 1e-6 && Math.abs(c.yBottom - end.y) < 1e-6
    ? { x: c.x, yTop: c.yTop, yBottom: c.yBottom, water: fin(c.water) && c.water > 0 ? Math.min(c.water, c.yTop - c.yBottom) : 0 }
    : null;
  return { F: fin(j.F) ? j.F : null, nodes, cuts, crack };
}

function readWedge(w, geo) {
  if (!w || typeof w !== 'object' || !fin(w.theta) || !isPt(w.exit)) return null;
  if (!(w.theta > 0 && w.theta < 90) || !(w.exit.x > geo.toe.x + 1e-6)) return null;
  return { theta: w.theta, F: fin(w.F) ? w.F : null, exit: { x: w.exit.x, y: w.exit.y } };
}

// F∞ mit Schicht: counts = Schicht ohne Kohäsion (zählt zum Urteil), many = mehr als eine Schicht an der Böschungsfläche,
// parts = mit Bermen die Teile mit dem kleinsten F (null: alle gleich)
function readInf(inf) {
  const g = inf && typeof inf === 'object' ? inf.governing : null;
  const many = Array.isArray(inf && inf.rows) && inf.rows.length > 1;
  return g && fin(g.F) ? { F: g.F, nr: g.nr, case: g.case, counts: g.counts !== false, many, parts: g.parts || null } : null;
}

// ---------------------------------------------------------------- Geometrie in Metern

// Höhe eines Polygonzugs (von links nach rechts) bei x; ausserhalb waagrecht fortgesetzt, an Lotrechten der höhere Wert
function polyY(points, x) {
  const first = points[0];
  const last = points[points.length - 1];
  if (x <= first.x) return first.y;
  if (x >= last.x) return last.y;
  let best = -Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (x < a.x - 1e-12 || x > b.x + 1e-12) continue;
    const y = b.x - a.x < 1e-12 ? Math.max(a.y, b.y) : a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
    if (y > best) best = y;
  }
  return fin(best) ? best : last.y;
}

// Stützstellen um die Schnittpunkte der Funktionen ergänzen: Danach sind Minimum und Maximum je zweier von ihnen
// zwischen zwei Stellen linear (alle sind stückweise linear mit Knicken nur an den Stützstellen)
function refine(xs, fns) {
  const out = [...xs];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    for (let j = 0; j < fns.length; j++) {
      for (let k = j + 1; k < fns.length; k++) {
        const da = fns[j](a) - fns[k](a);
        const db = fns[j](b) - fns[k](b);
        if ((da > 1e-12 && db < -1e-12) || (da < -1e-12 && db > 1e-12)) out.push(a + ((b - a) * da) / (da - db));
      }
    }
  }
  return uniqSorted(out);
}

const area = (poly) => Math.abs(poly.reduce((sum, p, i) => {
  const q = poly[(i + 1) % poly.length];
  return sum + p[0] * q[1] - q[0] * p[1];
}, 0)) / 2;

// Flächen zwischen top(x) (oben) und bottom(x) (unten) über den Stützstellen xs, je zusammenhängendem Stück ein Vieleck
function bandPolys(xs, top, bottom) {
  const fine = [];
  for (let i = 0; i < xs.length; i++) {
    fine.push(xs[i]);
    if (i + 1 < xs.length) {
      const a = xs[i];
      const b = xs[i + 1];
      const da = top(a) - bottom(a);
      const db = top(b) - bottom(b);
      if ((da > 1e-12 && db < -1e-12) || (da < -1e-12 && db > 1e-12)) fine.push(a + ((b - a) * da) / (da - db));
    }
  }
  const polys = [];
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const poly = [...run.map((x) => [x, top(x)]), ...run.slice().reverse().map((x) => [x, bottom(x)])];
      if (area(poly) > 1e-9) polys.push(poly);
    }
    run = [];
  };
  for (const x of fine) {
    if (top(x) - bottom(x) > -1e-9) run.push(x);
    else flush();
  }
  flush();
  return polys;
}

// Anteil t (0…1) der Strecke a → b, bis zu dem sie im Rechteck bleibt (a liegt darin)
function clipT(a, b, rect) {
  let t = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx < 0) t = Math.min(t, (rect.x0 - a[0]) / dx);
  if (dx > 0) t = Math.min(t, (rect.x1 - a[0]) / dx);
  if (dy < 0) t = Math.min(t, (rect.y0 - a[1]) / dy);
  if (dy > 0) t = Math.min(t, (rect.y1 - a[1]) / dy);
  return clamp(t, 0, 1);
}

// Zahl ohne überflüssige Nullen auf höchstens zwei Stellen (Neigung 1 : 1.5, 1 : 1.73, 1 : 2)
const short2 = (v) => String(Math.round(v * 100) / 100).replace('-', '−');

// ---------------------------------------------------------------- Zeichnen

function build(model, sl, geo, view, width) {
  const decimals = clamp(Math.round(num(view.decimals, 2)), 0, 4);
  const cover = !!view.cover;
  const print = !!view.print;
  const colorOf = typeof view.colorOf === 'function' ? view.colorOf : () => 1;
  const narrow = width < 520;
  const fs = narrow ? 11 : 11.5; // Beschriftung
  const fsS = 11; // Nebentexte
  const S = typeof view.style === 'string' && Object.prototype.hasOwnProperty.call(FIGURE_STYLE_DEFS, view.style) ? FIGURE_STYLE_DEFS[view.style] : null;
  const tb = !!S; // Stile mit Signatur (Schraffur, Lehrbuch, Sepia, Tusche)
  const P = S ? { ...COLORS, ...S.colors } : COLORS;
  const font = (S && S.font) || FONT;
  const PLATE = print || !!(S && S.plate); // Schild statt Saum (Druck, Papierstile)
  const PLATE_OP = S && S.plate ? S.plate : 0.92;
  const fx = (value, d = decimals) => fixed(value, d).replace('-', '−');
  const italic = (t) => (tb ? `<tspan font-style="italic">${t}</tspan>` : t);
  // Formelzeichen vor „ =“ kursiv (Text ist schon maskiert): „1: γ = 19 · φ = 30°“, „H = 6.00“
  const ital = (t) => (tb ? String(t).replace(/(^|[\s·(])([A-Za-zαβγδφθσ])(?= =)/g, (m, lead, ch) => lead + italic(ch)) : t);
  // Formelzeichen mit Index (F mit „Bishop“), plain für die Breitenschätzung
  const sym = (base, sub, tail = '') => ({
    svg: sub
      ? `${italic(esc(base))}<tspan dy="2.6" font-size="78%">${esc(sub)}</tspan><tspan dy="-2.6">${esc(tail) || '​'}</tspan>`
      : italic(esc(base)) + esc(tail),
    plain: base + sub + tail,
  });

  // ------------------------------------------------------------ Ergebnisse (ohne bei „Eigene Lösung prüfen“)
  const circle = cover ? null : readCircle(sl && sl.circle);
  const wedgeRaw = cover ? null : readWedge(sl && sl.wedge, geo);
  const wedge = wedgeRaw && wedgeRaw.theta < geo.beta ? wedgeRaw : null;
  const inf = cover ? null : readInf(sl && sl.infinite);
  const governs = circle && sl && sl.governs === 'circle' ? 'circle' : null;
  // freie Gleitfläche nach Spencer (siehe Kopf); freeGov: sie ist massgebend, dann bleibt der Kreis eine Linie
  const freeSurf = cover ? null : readFreeSurface(sl && sl.free);
  const freeGov = !!freeSurf && sl.governs === 'free';
  const circleBody = !!circle && !freeGov;
  const freeNone = !cover && !!circle && !!sl && Object.prototype.hasOwnProperty.call(sl, 'free') && sl.free === null;
  // eigener Gleitkreis (siehe Kopf): gezeichnet nur, wenn gültig; ownBad: eingeschaltet, aber ungültig (Hinweis)
  const ownRaw = !cover && sl && sl.ownCircle && typeof sl.ownCircle === 'object' ? sl.ownCircle : null;
  const own = ownRaw && ownRaw.valid ? readCircle(ownRaw) : null;
  const ownBad = !!ownRaw && !ownRaw.valid;
  // ausgeblendete Gruppen (siehe Kopf): alles wird berechnet und platziert, ihre Teile landen aber im Papierkorb
  const hiddenList = Array.isArray(view.hidden) ? view.hidden : view.hidden instanceof Set ? [...view.hidden] : [];
  // nur Gruppen mit Legendenzeile (sonst liesse sich eine ausgeblendete Linie nicht mehr einblenden)
  const toggleable = {
    arc: !!circle && fin(circle.F), free: !!freeSurf && fin(freeSurf.F), wedge: !!wedge && fin(wedge.F), own: !!own && fin(own.F),
  };
  const hidden = new Set(hiddenList.filter((g) => SLOPE_TOGGLES.includes(g) && toggleable[g]));
  const toggles = !!view.toggles && !print && !cover;
  const trash = [];
  const into = (list, group) => (group && hidden.has(group) ? trash : list);

  const { H, toe, crest } = geo;
  // Eingabe als Koten (model.slope.heights 'levels'): Kote = BUK + Höhe über dem Fuss, wie im Plan mit zwei Stellen
  const toeLevel = model && model.slope && typeof model.slope === 'object' ? model.slope.toeLevel : null;
  const levelsOn = !!model && !!model.slope && model.slope.heights === 'levels' && fin(toeLevel);
  const koteOf = (y) => {
    const t = Math.round((toeLevel + y - toe.y) * 1e6) / 1e6;
    return (Math.abs(t * 100 - Math.round(t * 100)) < 1e-6 ? t.toFixed(2) : String(t)).replace('-', '−');
  };
  // Böschungsteile von unten nach oben (ohne Bermen einer vom Fuss bis zur Kante) und Bermen
  const slopeParts = geo.parts || [{ nr: 1, x0: toe.x, y0: toe.y, x1: crest.x, y1: crest.y, beta: geo.beta, n: geo.n }];
  const berms = geo.parts ? geo.berms : [];
  const gY = (x) => polyY(geo.ground, x);
  const water = geo.water;
  const wY = water ? (x) => polyY(water.line, x) : null;
  const load = geo.load;
  const qWidth = model && model.slope && typeof model.slope === 'object' ? model.slope.qWidth : null;
  // Auflast ohne Breite: x2 = Bildgrenze der Rechnung → Pfeile bis zum Rand, ohne Mass b
  const loadOpen = !!load && (geo.xMax !== null ? load.x2 >= geo.xMax - 1e-6 : !(fin(qWidth) && qWidth > 0));
  const arcY = circle ? (x) => circle.center.y - Math.sqrt(Math.max(0, circle.R * circle.R - (x - circle.center.x) ** 2)) : null;

  // ------------------------------------------------------------ Ausschnitt in Metern
  let cx0 = Math.min(toe.x, crest.x);
  let cx1 = Math.max(toe.x, crest.x);
  let cy0 = Math.min(0, toe.y);
  if (circle) {
    for (const p of circle.arc) {
      cx0 = Math.min(cx0, p.x);
      cx1 = Math.max(cx1, p.x);
      cy0 = Math.min(cy0, p.y);
    }
  }
  if (own) {
    for (const p of own.arc) {
      cx0 = Math.min(cx0, p.x);
      cx1 = Math.max(cx1, p.x);
      cy0 = Math.min(cy0, p.y);
    }
  }
  if (freeSurf) {
    for (const p of freeSurf.nodes) {
      cx0 = Math.min(cx0, p.x);
      cx1 = Math.max(cx1, p.x);
      cy0 = Math.min(cy0, p.y);
    }
  }
  if (wedge) cx1 = Math.max(cx1, wedge.exit.x);
  cx0 = Math.min(cx0, toe.x - 0.25 * H); // etwas Vorland
  cx1 = Math.max(cx1, crest.x + 0.5 * H); // etwas Krone
  if (load) {
    // eine Auflast weit hinten bekommt nicht das ganze Bild
    const reach = cx1 + Math.max(2 * H, cx1 - cx0);
    if (load.x1 < reach) cx1 = Math.max(cx1, Math.min(reach, loadOpen ? load.x1 + 0.4 * H : load.x2));
  }
  if (water) {
    // Wasserspiegel knapp unter dem Fuss: noch zeigen
    const yLow = Math.min(wY(cx0), wY(toe.x), wY(crest.x), wY(cx1));
    if (yLow < cy0 && yLow >= cy0 - 0.6 * H) cy0 = yLow;
  }
  const spanX = cx1 - cx0;
  let wx0 = cx0 - Math.max(0.08 * spanX, 0.15 * H);
  let wx1 = cx1 + Math.max(0.1 * spanX, 0.25 * H);
  let wy0 = cy0 - Math.max(0.06 * H, 0.025 * spanX);

  // Masse der Auflast: a ab der Böschungskante, b nur mit Breite
  let ab = [];
  if (load) {
    if (load.x1 - crest.x > 1e-6) ab.push({ name: 'a', x0: crest.x, x1: load.x1 });
    if (!loadOpen) ab.push({ name: 'b', x0: load.x1, x1: load.x2 });
  }
  const waterDim = !!water && fin(water.depth) && water.depth > 1e-6 && wY(cx1) >= cy0 - 1e-9 && gY(cx1) - wY(cx1) > 1e-6;

  // ------------------------------------------------------------ Massstab und Ränder in px
  const padX = narrow ? 5 : 8;
  const colL = narrow ? 26 : 32; // Masskette H
  // Bermen am Handy: Bis zu sieben Teilmasse neben- und vier Höhenspalten übereinander passen dort nicht – Zahlen standen
  // neben ihrem Abschnitt und wurden von Hilfslinien gekreuzt, die Zeichnung blieb rund 200 px breit. Darum nur die
  // Gesamtmasse H und L als Masslinien, die Einzelmasse als Textzeilen darunter (Prüfrunde 19.12.2026)
  const compact = narrow && berms.length > 0;
  const colZ = compact ? 0 : 18; // je Berme eine Spalte für die Höhe z über dem Fuss (zwischen H und dem Schnitt)
  const colR = waterDim ? (narrow ? 24 : 30) : 6; // Masskette Wasserspiegel
  const left = padX + colL + berms.length * colZ;
  const right = width - padX - colR;
  const topPad = 8;
  const footRoom = fsS + 14;
  // mit Bermen: waagrechte Masskette unter dem Schnitt (Teile und Bermen, darunter das Gesamtmass L)
  const chainRow = 17; // Masslinie der Kette unter dem Schnitt
  // Abstand Kette – Gesamtmass: Platz für eine Reihe Masszahlen unter der Kette (für Teile, deren Zahl nicht zwischen
  // die Striche passt) und darunter die Zahl des Gesamtmasses
  const chainGapPx = 36;
  const chainRoom = compact ? chainRow + 12 : berms.length ? chainRow + chainGapPx + 4 : 0;
  const lenA = 20; // Lastpfeile
  const loadRoom = load ? 3 + lenA + 5 + fs + 4 + (ab.length ? 10 + fsS + 8 : 0) : 0;
  let topRoom = Math.max(loadRoom, 18);
  // view.height (App: freie Fensterhöhe): auf grossen Bildschirmen darf die Skizze höher werden als 520 bzw. 700 px
  const room = !print && num(view.height, 0) > 520 ? num(view.height, 0) : 0;
  const limit = Math.max(300, num(view.heightLimit, Infinity)); // so hoch ist das Feld (app.js drawFigure)
  // compact: höher, damit die Zeichnung die Breite ausnutzt (das Bild zählt als gestapelt, siehe Klasse gb-stacked unten)
  const heightTarget = print ? 430 : compact ? 400 : Math.min(clamp(width * 0.58, 230, Math.max(520, room)), limit);
  const heightMax = print ? 600 : compact ? 440 : Math.min(clamp(width * 0.82, 300, Math.max(700, room)), limit);
  const grow = Math.max(1, heightTarget / 520);
  const fit = () => Math.min((right - left) / (wx1 - wx0), (heightTarget - topPad - topRoom - footRoom - chainRoom) / (H - wy0), 160 * grow);
  let s = fit();

  // Platz für die Schichtbeschriftung im ruhigen Boden rechts von Gleitkörper und Gleitfuge
  const layerParts = (l) => {
    const parts = [`γ = ${plainText(l.gamma)}`, `φ = ${plainText(l.phi)}°`];
    if (fin(l.c) && l.c > 0) parts.push(`c = ${plainText(l.c)}`);
    return parts;
  };
  const stackW = Math.max(0, ...geo.layers.map((l) => {
    const parts = layerParts(l);
    return Math.max(...[`${l.nr}: ${parts[0]}`, ...parts.slice(1)].map((t) => textWidth(t, fsS)));
  }));
  const busyRight = Math.max(crest.x, circle ? circle.arc[circle.arc.length - 1].x : -Infinity, wedge ? wedge.exit.x : -Infinity,
    own ? own.arc[own.arc.length - 1].x : -Infinity, freeSurf ? freeSurf.nodes[freeSurf.nodes.length - 1].x : -Infinity);
  // compact: kein Streifen eigens für die Kennwerte – sie stehen unten im Boden oder in der Liste, die Böschung wird grösser
  if (!compact && geo.layers.length && (circle || wedge || own || freeSurf)) {
    for (let k = 0; k < 3; k++) {
      const need = stackW + 18;
      if ((wx1 - busyRight) * s >= need) break;
      const keep = wx1;
      wx1 = busyRight + need / s;
      const next = fit();
      if (next < 0.8 * s) {
        wx1 = keep;
        break;
      }
      s = next;
    }
  }
  // Boden unter dem tiefsten Bogenpunkt und unter dem Fuss
  wy0 = Math.min(wy0, cy0 - 20 / s, toe.y - 22 / s);
  s = Math.min(s, fit());

  // Mittelpunkt M im Ausschnitt? (siehe Kopf)
  let mIn = false;
  if (circle) {
    const m = circle.center;
    const box = (sc) => ({ x0: Math.min(wx0, m.x - 28 / sc), x1: Math.max(wx1, m.x + 28 / sc), yTop: Math.max(H + topRoom / sc, m.y + 26 / sc) });
    let sM = s;
    for (let k = 0; k < 4; k++) {
      const b = box(sM);
      sM = Math.min(s, (right - left) / (b.x1 - b.x0), (heightMax - topPad - footRoom - chainRoom) / (b.yTop - wy0));
    }
    const b = box(sM);
    const chord = Math.hypot(circle.entry.x - circle.exit.x, circle.entry.y - circle.exit.y);
    const growY = (b.yTop - wy0) / (H + topRoom / s - wy0);
    const growX = (b.x1 - b.x0) / (wx1 - wx0);
    if (circle.R <= 2.2 * Math.max(chord, 1e-9) && growY <= 2.4 && growX <= 1.7 && sM >= (compact ? 0.95 : 0.6) * s) {
      mIn = true;
      s = sM;
      wx0 = b.x0;
      wx1 = b.x1;
      topRoom = Math.max(topRoom, (m.y - H) * s + 26);
    } else {
      topRoom = Math.max(topRoom, 30); // Platz für den Pfeil „M“ am oberen Rand
    }
  }
  // übrige Breite: Ausschnitt nach beiden Seiten erweitern (mehr Krone als Vorland)
  {
    const extra = (right - left - (wx1 - wx0) * s) / s;
    if (extra > 1e-9) {
      wx0 -= extra * 0.35;
      wx1 += extra * 0.65;
    }
  }
  ab = ab.filter((p) => p.x0 >= wx0 - 1e-9 && p.x1 <= wx1 + 1e-9);

  const yTopPx = topPad + topRoom;
  const X = (x) => left + (x - wx0) * s;
  const Y = (y) => yTopPx + (H - y) * s;
  const Wx = (px) => wx0 + (px - left) / s;
  const yBot = Y(wy0);
  const heightCore = Math.round(yBot + chainRoom + footRoom);
  const P2 = (p) => [X(p[0]), Y(p[1])];

  // ------------------------------------------------------------ Belegung für die Beschriftungen
  const placer = createPlacer(width, heightCore);
  const hard = []; // Linien, die keine Schrift kreuzen soll (Bogen, Gelände, Wasser, Gleitfuge, Last, Masslinien)
  const soft = []; // Linien, die Schrift nur mit Schild kreuzen darf (Lamellen, Radius, Hilfslinien, Schichtgrenzen)
  // Linien, die ein Rechteck kreuzen oder knapp (1 px) berühren
  const hitCount = (list, box) => {
    const b = { x0: box.x0 - 1, y0: box.y0 - 1, x1: box.x1 + 1, y1: box.y1 + 1 };
    let n = 0;
    for (const seg of list) if (segmentHitsBox(seg, b)) n++;
    return n;
  };
  // freie Plätze (nichts Belegtes, keine wichtige Linie) immer vor allen anderen
  const costOf = (c, softW) => {
    const taken = placer.cost(c.box);
    const crossed = hitCount(hard, c.box);
    return (taken > 0 || crossed > 0 ? 1e6 : 0) + taken * 1000 + crossed * 4000 + hitCount(soft, c.box) * softW + (c.rank || 0);
  };
  const pick = (cands, softW = 6) => {
    let best = null;
    let bestCost = Infinity;
    for (const c of cands) {
      if (!c || !c.box) continue;
      const k = costOf(c, softW);
      if (k < bestCost - 1e-9) {
        best = c;
        bestCost = k;
      }
    }
    return best ? { ...best, cost: bestCost } : null;
  };
  // Liegt ein Rechteck (px) teilweise im Boden?
  const boxInSoil = (box) => {
    const xa = Wx(box.x0);
    const xb = Wx(box.x1);
    let gMax = Math.max(gY(xa), gY(xb));
    for (const p of geo.ground) if (p.x > xa && p.x < xb) gMax = Math.max(gMax, p.y);
    return box.y1 > Y(gMax) + 0.5;
  };

  // ------------------------------------------------------------ Text
  const textSvg = (x, y, content, { size = fsS, anchor = 'start', color = P.ink, cls = '', weight = 0, halo = false, rot = 0 } = {}) => {
    const saum = halo ? ` stroke="${P.paper}" stroke-width="3" paint-order="stroke" stroke-linejoin="round"` : '';
    const turn = rot ? ` transform="rotate(${rot} ${r1(x)} ${r1(y)})"` : '';
    return `<text class="gb-t${cls ? ` ${cls}` : ''}${halo ? ' gb-halo' : ''}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}${saum}${turn}>${content}</text>`;
  };
  const plateSvg = (box, op) => `<rect class="gb-plate" x="${r1(box.x0)}" y="${r1(box.y0)}" width="${r1(box.x1 - box.x0)}" height="${r1(box.y1 - box.y0)}" rx="2.5" fill="${P.paper}" fill-opacity="${op}"/>`;
  const labels = [];
  // Beschriftung an einen gewählten Platz setzen: im Boden oder auf einer Linie mit Schild, sonst mit Saum
  // Ohne Platz (jeder Kandidat überdeckt Belegtes, kreuzt eine wichtige Linie oder ragt aus dem Bild) entfällt die
  // Beschriftung (false); die Aufrufer setzen sie dann in die Legende.
  // group: Teil einer ein- und ausblendbaren Gruppe (ausgeblendet: Platz belegt, aber nicht gezeichnet)
  const put = (spot, content, { size = fsS, color = P.ink, cls = '', weight = 0, group = '' } = {}) => {
    if (!spot || !spot.box || placer.cost(spot.box) > 0 || hitCount(hard, spot.box) > 0) return false;
    const box = spot.box;
    const crossing = hitCount(soft, box) + hitCount(hard, box) > 0;
    const soilHere = boxInSoil(box);
    placer.add(box.x0, box.y0, box.x1, box.y1);
    const plated = soilHere || crossing || PLATE;
    const out = into(labels, group);
    if (plated) out.push(plateSvg(box, PLATE ? Math.max(PLATE_OP, soilHere || crossing ? 0.96 : 0) : tb ? 1 : 0.9));
    out.push(textSvg(spot.x, spot.y, content, { size, anchor: spot.anchor || 'start', color, cls, weight, halo: !plated }));
    return true;
  };
  const cand = (x, y, plain, size, anchor, rank = 0, weight = 0, extra = {}) => ({ x, y, anchor, rank, box: textBox(x, y, textWidth(plain, size, weight), size, anchor, 1.5), ...extra });

  // Fusszeile: Einheiten (zuerst belegen, damit nichts darauf fällt)
  const footLong = L('γ in kN/m³ · c und q in kN/m² · Masse in m', 'γ in kN/m³ · c and q in kN/m² · lengths in m');
  const footShort = L('γ kN/m³ · c, q kN/m² · Masse m', 'γ kN/m³ · c, q kN/m² · lengths m');
  const footText = textWidth(footLong, Math.max(fsS, FOOT_PX)) * 1.04 < width - 2 * padX ? footLong : footShort;
  // Die Fusszeile trägt wie in figure.js die Klasse gb-muted, die am Bildschirm 12.5 px setzt (css/grundbauer.css):
  // der Platz rechnet mit dieser Breite
  const footW = textWidth(footText, Math.max(fsS, FOOT_PX));
  placer.add(width - padX - footW - 4, heightCore - 6 - fsS - 2, width, heightCore);

  // ------------------------------------------------------------ Muster (Stile mit Signatur)
  const pats = new Map();
  const uid = typeof view.uid === 'string' || typeof view.uid === 'number' ? String(view.uid).replace(/[^A-Za-z0-9_-]/g, '') : '';
  const pattern = (key, w, h, body, transform = '') => {
    const id = `gbsl-${S ? S.key : 's'}${print ? 'p' : ''}${uid}-${key}`;
    if (!pats.has(id)) pats.set(id, `<pattern id="${id}" width="${r1(w)}" height="${r1(h)}" patternUnits="userSpaceOnUse"${transform ? ` patternTransform="${transform}"` : ''}>${body}</pattern>`);
    return `url(#${id})`;
  };
  // Bodensignatur wie figure.js (Kies Kreise, Sand Punkte, Silt Schrägstriche, Ton waagrechte Striche); variant 1:
  // gleiche Bodenart wie die Schicht darüber, weiter gesetzt und gespiegelt
  const soilPattern = (kind, variant) => {
    const f = variant ? 1.4 : 1;
    const op = S.sigOp;
    const dot = (t, x, y) => `<circle class="gb-sig-f" cx="${r1(x * t)}" cy="${r1(y * t)}" r="${S.dot}" fill="${S.sig}" fill-opacity="${op}"/>`;
    const ring = (t, x, y, r) => `<circle class="gb-sig-s" cx="${r1(x * t)}" cy="${r1(y * t)}" r="${r}" fill="none" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}"/>`;
    const dash = (x1, y1, x2, y2) => `<line class="gb-sig-s" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}" stroke-linecap="round"/>`;
    const key = `${kind}${variant}`;
    if (kind === 'gravel') {
      const t = 28 * f;
      return pattern(key, t, t, [[0.2, 0.24, 2.6], [0.68, 0.16, 2], [0.44, 0.56, 2.9], [0.84, 0.62, 2.1], [0.16, 0.8, 2.2], [0.62, 0.88, 1.8]].map((p) => ring(t, ...p)).join('')
        + [[0.42, 0.2], [0.12, 0.5], [0.66, 0.4], [0.38, 0.86], [0.88, 0.9]].map((p) => dot(t, ...p)).join(''));
    }
    if (kind === 'gsand') {
      const t = 30 * f;
      return pattern(key, t, t, [[0.3, 0.3, 2.1], [0.76, 0.74, 1.8]].map((p) => ring(t, ...p)).join('')
        + [[0.1, 0.12], [0.62, 0.1], [0.86, 0.36], [0.5, 0.48], [0.1, 0.62], [0.34, 0.8], [0.6, 0.92], [0.9, 0.9]].map((p) => dot(t, ...p)).join(''));
    }
    if (kind === 'silt' || kind === 'sandsilt') {
      const u = 20 * f;
      const v = 13 * f;
      return pattern(key, u, v, dash(1.5, v * 0.25, u * 0.5 - 2, v * 0.25) + dash(u * 0.5 + 1.5, v * 0.75, u - 2, v * 0.75)
        + (kind === 'sandsilt' ? dot(1, u * 0.75, v * 0.25) + dot(1, u * 0.25, v * 0.75) : ''), `rotate(${variant ? 45 : -45})`);
    }
    if (kind === 'clay') {
      const w = 28 * f;
      const h = 13 * f;
      return pattern(key, w, h, dash(2, h * 0.25, 13 * f, h * 0.25) + dash(16 * f, h * 0.75, w - 2, h * 0.75));
    }
    const t = 24 * f;
    return pattern(key, t, t, [[0.12, 0.18], [0.58, 0.08], [0.85, 0.36], [0.36, 0.44], [0.08, 0.7], [0.62, 0.66], [0.9, 0.88], [0.34, 0.9]].map((p) => dot(t, ...p)).join(''));
  };

  // ------------------------------------------------------------ Boden
  const levelYs = [];
  for (const l of geo.layers) {
    levelYs.push(l.yTop);
    if (l.yBottom !== null) levelYs.push(l.yBottom);
  }
  const base = uniqSorted([wx0, wx1, ...geo.ground.map((p) => p.x), ...(water ? water.line.map((p) => p.x) : [])].filter((x) => x >= wx0 && x <= wx1));
  const xs = refine(base, [gY, ...(wY ? [wY] : []), ...uniqSorted([...levelYs, wy0]).map((v) => () => v)]);

  const under = [];
  const layerStyle = (id) => {
    const n = clamp(Math.round(num(colorOf(id), 1)), 1, 8);
    return { fill: LAYER_HEX[n - 1], style: `fill:var(--gb-layer-${n}, ${LAYER_HEX[n - 1]})` };
  };
  const sigOf = new Map();
  {
    let prev = null;
    for (const l of geo.layers) {
      const kind = soilKind(l);
      const variant = prev && prev.kind === kind ? 1 - prev.variant : 0;
      prev = { kind, variant };
      sigOf.set(l, prev);
    }
  }
  // Füllung einer Fläche mit Farbe bzw. Signatur der Schicht (auch für das Kästchen der Schichtangaben unter dem Schnitt)
  const soilFill = (poly, layer) => {
    if (!layer) return [polySvg(tb ? 'gb-soil-rest' : 'gb-sl-rest', poly, { fill: P.rest })];
    if (tb) {
      const out = [];
      if (S.paper) out.push(polySvg('gb-soil-paper', poly, { fill: P.paper }));
      else {
        const st = layerStyle(layer.id);
        out.push(polySvg('gb-soil-tint', poly, { fill: st.fill, opacity: S.soilOp, style: st.style }));
      }
      const sig = sigOf.get(layer) || { kind: soilKind(layer), variant: 0 };
      out.push(polySvg('gb-soil-sig', poly, { fill: soilPattern(sig.kind, sig.variant) }));
      return out;
    }
    const st = layerStyle(layer.id);
    return [polySvg('gb-sl-layer', poly, { fill: st.fill, style: st.style })];
  };
  const fillSoil = (poly, layer) => under.push(...soilFill(poly, layer));
  const bands = []; // { layer, yT, yB } in m, für die Beschriftung
  for (const layer of geo.layers) {
    const yT = layer.yTop;
    const yB = layer.yBottom === null ? wy0 : Math.max(layer.yBottom, wy0);
    if (!(yT > yB)) continue;
    const polys = bandPolys(xs, (x) => Math.min(gY(x), yT), () => yB);
    for (const poly of polys) fillSoil(poly.map(P2), layer);
    if (polys.length) bands.push({ layer, yT, yB, polys });
  }
  {
    // Boden ohne Angabe: ohne Schichten, über der obersten oder unter einer untersten Schicht mit Unterkante
    const rest = [];
    if (!geo.layers.length) rest.push(...bandPolys(xs, gY, () => wy0));
    else {
      const topY = geo.layers[0].yTop;
      rest.push(...bandPolys(xs, gY, (x) => Math.min(gY(x), Math.max(topY, wy0))));
      const last = geo.layers[geo.layers.length - 1];
      if (last.yBottom !== null && last.yBottom > wy0) rest.push(...bandPolys(xs, (x) => Math.min(gY(x), last.yBottom), () => wy0));
    }
    for (const poly of rest) fillSoil(poly.map(P2), null);
  }
  // Wasserbereich: feine Striche (und leichte Tönung) im Boden unter dem Spiegel
  if (tb && water) {
    const fill = pattern('wasser', 64, 18, `<path class="gb-hatch-water" d="M4,4.5h13M38,13.5h10" fill="none" stroke="${P.water}" stroke-width="0.8" stroke-opacity="0.55" stroke-linecap="round"/>`);
    for (const poly of bandPolys(xs, (x) => Math.min(gY(x), wY(x)), () => wy0)) {
      const px = poly.map(P2);
      if (S.waterTint) under.push(polySvg('gb-wet gb-wet-tint', px, { fill: P.water, opacity: S.waterTint }));
      under.push(polySvg('gb-wet', px, { fill }));
    }
  }
  // Schichtgrenzen
  for (const l of geo.layers) {
    if (l.yBottom === null || l.yBottom <= wy0) continue;
    for (const poly of bandPolys(xs, gY, () => l.yBottom)) {
      const xa = Math.min(...poly.map((p) => p[0]));
      const xb = Math.max(...poly.map((p) => p[0]));
      if ((xb - xa) * s < 1) continue;
      under.push(lineSvg('gb-soil-edge gb-sl-edge', X(xa), Y(l.yBottom), X(xb), Y(l.yBottom), P.layerLine, { width: tb ? 0.8 : 0.7 }).replace('/>', ` stroke-opacity="${tb ? 0.8 : 0.45}"/>`));
      soft.push([X(xa), Y(l.yBottom), X(xb), Y(l.yBottom)]);
    }
  }

  // ------------------------------------------------------------ Gleitmasse, Lamellen (unter den Linien)
  const body = [];
  let arcPx = null;
  if (circle) arcPx = circle.arc.map((p) => [X(p.x), Y(p.y)]);
  if (circleBody) {
    const xa = circle.arc[0].x;
    const xb = circle.arc[circle.arc.length - 1].x;
    const back = geo.ground.filter((p) => p.x > xa + 1e-9 && p.x < xb - 1e-9).sort((p, q) => q.x - p.x).map((p) => [X(p.x), Y(p.y)]);
    into(body, 'arc').push(polySvg('gb-sl-mass', [...arcPx, ...back], { fill: P.active, opacity: tb ? (S.paper ? 0.08 : 0.12) : 0.14 }));
    const cuts = uniqSorted(circle.cuts.length ? circle.cuts : Array.from({ length: 31 }, (_, i) => xa + ((xb - xa) * i) / 30))
      .filter((x) => x > xa + 1e-6 && x < xb - 1e-6);
    let d = '';
    let lastPx = -Infinity;
    for (const x of cuts) {
      const px = X(x);
      if (px - lastPx < 2.2) continue; // dichter als gut 2 px: nur jede zweite Grenze
      const yt = Y(gY(x));
      const yb = Y(arcY(x));
      if (yb - yt < 1.5) continue;
      lastPx = px;
      d += `M${r1(px)},${r1(yt)}V${r1(yb)}`;
      soft.push([px, yt, px, yb]);
    }
    if (d) into(body, 'arc').push(`<path class="gb-sl-slices" d="${d}" fill="none" stroke="${P.active}" stroke-width="0.7" stroke-opacity="0.6"/>`);
  }
  // freie Gleitfläche: Polygonzug in px; massgebend mit Tönung und Lamellen wie der Kreis (in ihrer Farbe)
  const freePx = freeSurf ? freeSurf.nodes.map((p) => [X(p.x), Y(p.y)]) : null;
  // mit Zugriss: Linie und Gleitkörper laufen vom Rissgrund lotrecht bis zum Gelände
  const freeCrack = freeSurf ? freeSurf.crack : null;
  const freeLinePx = freeCrack ? [...freePx, [X(freeCrack.x), Y(freeCrack.yTop)]] : freePx;
  const freeY = freeSurf ? (x) => polyY(freeSurf.nodes, x) : null;
  if (freeGov) {
    const xa = freeSurf.nodes[0].x;
    const xb = freeSurf.nodes[freeSurf.nodes.length - 1].x;
    const back = geo.ground.filter((p) => p.x > xa + 1e-9 && p.x < xb - 1e-9).sort((p, q) => q.x - p.x).map((p) => [X(p.x), Y(p.y)]);
    into(body, 'free').push(polySvg('gb-sl-mass gb-sl-free-mass', [...freeLinePx, ...back], { fill: P.load, opacity: tb ? (S.paper ? 0.08 : 0.12) : 0.14 }));
    const cuts = uniqSorted(freeSurf.cuts.length ? freeSurf.cuts : Array.from({ length: 31 }, (_, i) => xa + ((xb - xa) * i) / 30))
      .filter((x) => x > xa + 1e-6 && x < xb - 1e-6);
    let d = '';
    let lastPx = -Infinity;
    for (const x of cuts) {
      const px = X(x);
      if (px - lastPx < 2.2) continue; // dichter als gut 2 px: nur jede zweite Grenze
      const yt = Y(gY(x));
      const yb = Y(freeY(x));
      if (yb - yt < 1.5) continue;
      lastPx = px;
      d += `M${r1(px)},${r1(yt)}V${r1(yb)}`;
      soft.push([px, yt, px, yb]);
    }
    if (d) into(body, 'free').push(`<path class="gb-sl-slices gb-sl-free-slices" d="${d}" fill="none" stroke="${P.load}" stroke-width="0.7" stroke-opacity="0.6"/>`);
  }

  // ------------------------------------------------------------ Linien: Gelände, Wasser, Gleitfuge, Bogen
  const mid = [];
  const groundPts = [[wx0, gY(wx0)], ...geo.ground.filter((p) => p.x > wx0 && p.x < wx1).map((p) => [p.x, p.y]), [wx1, gY(wx1)]].map(P2);
  const toePx = [X(toe.x), Y(toe.y)];
  const rB = narrow ? 28 : 38; // Winkelbogen β am Fuss
  const rT = rB + (narrow ? 18 : 24); // Winkelbogen θ
  mid.push(`<polyline class="gb-terrain" points="${ptsText(groundPts)}" fill="none" stroke="${P.layerLine}" stroke-width="${r1(LINE_WEIGHTS.ground * (narrow ? 0.86 : 1))}" stroke-linejoin="round" stroke-linecap="round"/>`);
  const groundSegs = segsOf(groundPts);
  hard.push(...groundSegs);
  if (tb) {
    // Erdkamm: kurze Schrägstriche in Dreiergruppen unter der Geländelinie (wie figure.js); an der Böschung erst
    // hinter den Winkelbögen am Fuss (auch am Fuss jedes Teils über einer Berme)
    const step = narrow ? 24 : 28;
    const feet = slopeParts.slice(1).map((p) => [X(p.x0), Y(p.y0)]);
    let d = '';
    for (const [x0, y0, x1, y1] of segsOf(groundPts)) {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (!(len > 16)) continue;
      const ux = (x1 - x0) / len;
      const uy = (y1 - y0) / len;
      const nx = -uy;
      const ny = ux;
      const tx = r1(5.5 * (nx - ux));
      const ty = r1(5.5 * (ny - uy));
      const fromToe = Math.hypot(x0 - toePx[0], y0 - toePx[1]) < 1 && Math.abs(uy) > 1e-6;
      const fromFoot = !fromToe && Math.abs(uy) > 1e-6 && feet.some((f) => Math.hypot(x0 - f[0], y0 - f[1]) < 1);
      for (let g = fromToe ? rT + 14 : fromFoot ? rB + 14 : 9; g + 10 < len; g += step) {
        for (const o of [0, 4.5, 9]) d += `M${r1(x0 + ux * (g + o) + nx * 0.6)},${r1(y0 + uy * (g + o) + ny * 0.6)}l${tx},${ty}`;
      }
    }
    if (d) mid.push(`<path class="gb-terrain gb-comb" d="${d}" fill="none" stroke="${P.layerLine}" stroke-width="${S.sigW}" stroke-linecap="round"/>`);
  }
  // Wasserlinie: nur wo sie unter dem Gelände und über dem unteren Bildrand liegt (am Gelände gekappte Teile entfallen)
  const waterRuns = [];
  if (water) {
    const tol = 0.6 / s;
    let run = null;
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i];
      const b = xs[i + 1];
      const m = (a + b) / 2;
      if (gY(m) - wY(m) > tol && wY(m) - wy0 > tol) {
        if (!run) run = [[a, wY(a)]];
        run.push([b, wY(b)]);
      } else if (run) {
        waterRuns.push(run.map(P2));
        run = null;
      }
    }
    if (run) waterRuns.push(run.map(P2));
    for (const pts of waterRuns) {
      mid.push(`<polyline class="gb-water-case" points="${ptsText(pts)}" fill="none" stroke="${P.paper}" stroke-width="3.6" stroke-opacity="0.6"/>`);
      mid.push(`<polyline class="gb-water-line" points="${ptsText(pts)}" fill="none" stroke="${P.water}" stroke-width="1.5" stroke-dasharray="7 4"/>`);
    }
  }
  const waterSegs = waterRuns.flatMap(segsOf);
  hard.push(...waterSegs);
  // Gleitfuge des Starrkörpers
  let wedgePx = null;
  if (wedge) {
    wedgePx = [toePx[0], toePx[1], X(wedge.exit.x), Y(wedge.exit.y)];
    into(mid, 'wedge').push(lineSvg('gb-sl-wedge', ...wedgePx, P.result, { width: 1.5, dash: '8 4' }));
    hard.push(wedgePx);
  }
  // massgebender Gleitkreis (ist die freie Fläche massgebend: etwas dünner, ohne Lamellen und Tönung)
  if (circle) {
    into(mid, 'arc').push(`<polyline class="gb-sl-arc" points="${ptsText(arcPx)}" fill="none" stroke="${P.active}" stroke-width="${circleBody ? (tb ? S.line + 0.6 : 2.2) : (tb ? S.line + 0.2 : 1.7)}" stroke-linejoin="round" stroke-linecap="round"/>`);
    hard.push(...segsOf(arcPx));
  }
  // freie Gleitfläche nach Spencer: strichpunktiert (in jedem Stil von Gelände, Kreis und Wasserlinie zu unterscheiden)
  if (freeSurf) {
    into(mid, 'free').push(`<polyline class="gb-sl-free" points="${ptsText(freeLinePx)}" fill="none" stroke="${P.load}" stroke-width="${freeGov ? (tb ? S.line + 0.6 : 2.2) : (tb ? S.line + 0.2 : 1.7)}" stroke-dasharray="10 3 2 3" stroke-linejoin="round" stroke-linecap="butt"/>`);
    hard.push(...segsOf(freeLinePx));
    // Wasser im Zugriss: lotrechter Streifen in der Wasserfarbe vom Rissgrund bis zum Wasserspiegel
    if (freeCrack && freeCrack.water > 0) {
      const cx = X(freeCrack.x);
      const yb = Y(freeCrack.yBottom);
      const yw = Y(freeCrack.yBottom + freeCrack.water);
      if (yb - yw > 1) into(mid, 'free').push(`<path class="gb-sl-crack-water" d="M${r1(cx)},${r1(yb)}V${r1(yw)}" fill="none" stroke="${P.water}" stroke-width="3.2" stroke-opacity="0.75" stroke-linecap="butt"/>`);
    }
  }
  // eigener Gleitkreis: über dem massgebenden Bogen, gestrichelt (fällt er mit ihm zusammen, bleiben beide sichtbar)
  if (own) {
    const ownPx = own.arc.map((p) => [X(p.x), Y(p.y)]);
    into(mid, 'own').push(`<polyline class="gb-sl-own-arc" points="${ptsText(ownPx)}" fill="none" stroke="${P.cohesion}" stroke-width="${tb ? S.line + 0.3 : 1.8}" stroke-dasharray="7 4" stroke-linejoin="round" stroke-linecap="round"/>`);
    hard.push(...segsOf(ownPx));
  }

  // ------------------------------------------------------------ Mittelpunkt, Radius, Bewegungspfeil
  const marks = [];
  let centerInfo = null;
  let radiusSeg = null;
  if (circle) {
    const mPx = [X(circle.center.x), Y(circle.center.y)];
    const exPx = [X(circle.exit.x), Y(circle.exit.y)];
    if (mIn) {
      radiusSeg = [...mPx, ...exPx];
      into(mid, 'arc').push(lineSvg('gb-sl-radius', ...radiusSeg, P.active, { width: 0.9 }));
      into(marks, 'arc').push(`<g class="gb-sl-center"><path d="M${r1(mPx[0] - 5)},${r1(mPx[1])}h10M${r1(mPx[0])},${r1(mPx[1] - 5)}v10" fill="none" stroke="${P.active}" stroke-width="1.5"/>`
        + `<circle cx="${r1(mPx[0])}" cy="${r1(mPx[1])}" r="1.7" fill="${P.active}"/></g>`);
      placer.add(mPx[0] - 6, mPx[1] - 6, mPx[0] + 6, mPx[1] + 6);
      centerInfo = { x: mPx[0], y: mPx[1], inside: true, hint: null };
    } else {
      // Mittelpunkt weit weg: Radius bis an den Bildrand, Pfeil in Richtung M
      const rect = { x0: left + 4, x1: right - 4, y0: 6, y1: yBot - 4 };
      const t = clipT(exPx, mPx, rect);
      const cPx = [exPx[0] + (mPx[0] - exPx[0]) * t, exPx[1] + (mPx[1] - exPx[1]) * t];
      radiusSeg = [...exPx, ...cPx];
      into(marks, 'arc').push(`<g class="gb-sl-center-hint">${arrowSvg('gb-sl-radius', ...radiusSeg, P.active, { width: 0.9, head: 8 })}</g>`);
      placer.add(cPx[0] - 5, cPx[1] - 5, cPx[0] + 5, cPx[1] + 5);
      centerInfo = { x: mPx[0], y: mPx[1], inside: false, hint: { x: cPx[0], y: cPx[1] } };
    }
    soft.push(radiusSeg);

    // Bewegungspfeil: ein Stück des Bogens auf der Seite der Krone, Richtung Austritt (nach links unten); im
    // Gleitkörper, wenn er dort dick genug ist, sonst knapp unter dem Bogen
    const { x: xc, y: yc } = circle.center;
    const R = circle.R;
    const angOf = (p) => Math.atan2(p.x - xc, yc - p.y); // 0 = lotrecht unter M, positiv rechts
    const aEx = angOf(circle.exit);
    const aEn = angOf(circle.entry);
    const span = aEn - aEx;
    if (circleBody && span > 1e-3) {
      const da = Math.min(clamp(R * s * span * 0.3, 26, 62) / (R * s), span * 0.5);
      const a1 = aEx + span * Math.min(0.9, 0.62 + (da / span) / 2);
      const a0 = a1 - da;
      const am = (a0 + a1) / 2;
      const xm = xc + R * Math.sin(am);
      const thick = (gY(xm) - (yc - R * Math.cos(am))) * s;
      const off = 9;
      const r = thick > 2 * off + 8 ? R - off / s : R + off / s;
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const a = a1 - (da * i) / 12;
        pts.push([X(xc + r * Math.sin(a)), Y(yc - r * Math.cos(a))]);
      }
      const [x2, y2] = pts[pts.length - 1];
      const [xp, yp] = pts[pts.length - 3];
      const len = Math.hypot(x2 - xp, y2 - yp) || 1;
      const ux = (x2 - xp) / len;
      const uy = (y2 - yp) / len;
      const h = 7;
      const bx = x2 - ux * h;
      const by = y2 - uy * h;
      into(marks, 'arc').push(`<g class="gb-sl-move"><polyline points="${ptsText([...pts.slice(0, -1), [bx, by]])}" fill="none" stroke="${P.active}" stroke-width="1.6" stroke-linecap="round"/>`
        + `<path d="M${r1(x2)},${r1(y2)}L${r1(bx - uy * h * 0.42)},${r1(by + ux * h * 0.42)}L${r1(bx + uy * h * 0.42)},${r1(by - ux * h * 0.42)}Z" fill="${P.active}"/></g>`);
      hard.push(...segsOf(pts));
      placer.add(Math.min(...pts.map((p) => p[0])) - 3, Math.min(...pts.map((p) => p[1])) - 3, Math.max(...pts.map((p) => p[0])) + 3, Math.max(...pts.map((p) => p[1])) + 3);
    }
  }
  // Bewegungspfeil der massgebenden freien Fläche: gerade, parallel zum Abschnitt bei rund 70 % der Länge vom Austritt
  // (Seite der Krone), Richtung Austritt; im Gleitkörper, wenn er dort dick genug ist, sonst knapp unter der Fläche
  if (freeGov) {
    const lens = segsOf(freePx).map(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0));
    const total = lens.reduce((a, b) => a + b, 0);
    if (total > 20) {
      let rest = total * 0.7;
      let k = 0;
      while (k < lens.length - 1 && rest > lens[k]) {
        rest -= lens[k];
        k++;
      }
      const [ax, ay] = freePx[k];
      const [bx0, by0] = freePx[k + 1];
      const segL = lens[k] || 1;
      const ux = (bx0 - ax) / segL; // Richtung Eintritt
      const uy = (by0 - ay) / segL;
      const t = clamp(rest / segL, 0, 1);
      const mx = ax + (bx0 - ax) * t;
      const my = ay + (by0 - ay) * t;
      const nx = uy; // Normale zum Gleitkörper hin (nach oben)
      const ny = -ux;
      const thick = (gY(Wx(mx)) - freeY(Wx(mx))) * s;
      const off = 9;
      const o = thick > 2 * off + 8 ? off : -off;
      const half = Math.min(clamp(total * 0.3, 26, 62), total * 0.5) / 2;
      const x1 = mx + nx * o + ux * half;
      const y1 = my + ny * o + uy * half;
      const x2 = mx + nx * o - ux * half;
      const y2 = my + ny * o - uy * half;
      const h = 7;
      const bx = x2 + ux * h;
      const by = y2 + uy * h;
      const vx = -ux;
      const vy = -uy;
      into(marks, 'free').push(`<g class="gb-sl-move gb-sl-free-move"><polyline points="${ptsText([[x1, y1], [bx, by]])}" fill="none" stroke="${P.load}" stroke-width="1.6" stroke-linecap="round"/>`
        + `<path d="M${r1(x2)},${r1(y2)}L${r1(bx - vy * h * 0.42)},${r1(by + vx * h * 0.42)}L${r1(bx + vy * h * 0.42)},${r1(by - vx * h * 0.42)}Z" fill="${P.load}"/></g>`);
      hard.push([x1, y1, x2, y2]);
      placer.add(Math.min(x1, x2) - 3, Math.min(y1, y2) - 3, Math.max(x1, x2) + 3, Math.max(y1, y2) + 3);
    }
  }

  // Eigener Kreis: Mittelpunkt M_e (Schrägkreuz) und Radius zum Austritt nur, wenn M_e im Ausschnitt liegt
  let ownInfo = null;
  let ownRadius = null;
  if (own) {
    const mPx = [X(own.center.x), Y(own.center.y)];
    const inside = mPx[0] >= left + 8 && mPx[0] <= right - 8 && mPx[1] >= 10 && mPx[1] <= yBot - 8;
    if (inside) {
      ownRadius = [...mPx, X(own.exit.x), Y(own.exit.y)];
      into(mid, 'own').push(lineSvg('gb-sl-own-radius', ...ownRadius, P.cohesion, { width: 0.9, dash: '4 3' }));
      into(marks, 'own').push(`<g class="gb-sl-own-center"><path d="M${r1(mPx[0] - 4)},${r1(mPx[1] - 4)}l8,8M${r1(mPx[0] - 4)},${r1(mPx[1] + 4)}l8,-8" fill="none" stroke="${P.cohesion}" stroke-width="1.6"/></g>`);
      placer.add(mPx[0] - 6, mPx[1] - 6, mPx[0] + 6, mPx[1] + 6);
      soft.push(ownRadius);
    }
    ownInfo = { x: mPx[0], y: mPx[1], inside };
  }

  // ------------------------------------------------------------ Auflast
  let loadInfo = null;
  const notes = [];
  if (ownBad) notes.push(L('Eigener Gleitkreis ungültig – siehe Meldungen', 'Your own slip circle invalid – see messages'));
  if (freeNone) notes.push(L('Keine freie Gleitfläche gefunden – siehe Meldungen', 'No free slip surface found – see messages'));
  // Texte für die Legende, die in der Skizze keinen Platz finden: { R, theta, beta: [], n: [], q, water }; schon hier
  // angelegt, denn q und R kommen vor der Legende an die Reihe
  const inKey = { beta: [], n: [] };
  if (load) {
    const pa = X(Math.max(load.x1, wx0));
    const pb = loadOpen ? right - 3 : X(Math.min(load.x2, wx1));
    if (pb - pa > 3) {
      const count = Math.max(1, Math.round((pb - pa) / (narrow ? 22 : 28)));
      const parts = [];
      const tops = [];
      for (let i = 0; i <= count; i++) {
        const x = pa + ((pb - pa) * i) / count;
        const yg = Y(gY(Wx(x))) - 3;
        parts.push(arrowSvg('gb-load-arrow', x, yg - lenA, x, yg, P.load, { width: 1, head: 6 }));
        hard.push([x, yg - lenA, x, yg]);
        tops.push(yg - lenA);
      }
      parts.push(lineSvg('gb-load-line', pa, tops[0], pb, tops[tops.length - 1], P.load, { width: 1.8 }));
      hard.push([pa, tops[0], pb, tops[tops.length - 1]]);
      mid.push(`<g class="gb-load">${parts.join('')}</g>`);
      placer.add(pa - 2, Math.min(...tops) - 1, pb + 2, Math.max(...tops) + lenA + 3);
      loadInfo = { pa, pb, yTop: Math.min(...tops) };
    } else {
      notes.push(L(`Auflast q = ${plainText(load.q)} kN/m² ausserhalb des Ausschnitts`, `surcharge q = ${plainText(load.q)} kN/m² outside the view`));
    }
  }

  // ------------------------------------------------------------ Masse: H links, Wasserspiegel rechts, a und b oben
  const dims = [];
  const extLevels = []; // waagrechte Hilfslinien der Höhenmasse (H, z_k)
  const vLabel = (x, ya, yb, options, color = DIM_STYLE.text, ceiling = 2, { below = true } = {}) => {
    // gedreht längs der Masslinie (links davon). options: Fassungen von lang (mit Namen) nach kurz, je Text oder
    // { svg, plain }. Jede Fassung der Reihe nach: auf der Masslinie, sonst in ihrer Verlängerung unter dem unteren
    // (below: false = nicht dort, z. B. weil darunter das nächste Mass der Kette steht) bzw. über dem oberen Ende (dort
    // nicht höher als ceiling) – so behält auch ein kurzes Mass seinen Namen, solange daneben Platz ist.
    const opts = options.map((o) => (typeof o === 'string' ? { svg: ital(esc(o)), plain: o } : o));
    const len = Math.abs(yb - ya);
    const lo = Math.max(ya, yb);
    const hi = Math.min(ya, yb);
    let chosen = null;
    let ym = (ya + yb) / 2;
    for (const o of opts) {
      const w = textWidth(o.plain, fsS);
      if (w + 8 <= len) ym = (ya + yb) / 2;
      else if (below && lo + 6 + w + 2 < yBot + (berms.length ? 12 : 6)) ym = lo + 6 + w / 2;
      else if (hi - 6 - w > ceiling) ym = hi - 6 - w / 2;
      else if (below && (berms.length === 1 || berms.length === 2) && lo + 6 + w + 2 < yBot + 26) ym = lo + 6 + w / 2; // ein Stück unter den Boden hinaus (bei drei Bermen steht dort die Kette der Längen)
      else continue;
      chosen = o;
      break;
    }
    if (!chosen) chosen = opts[opts.length - 1];
    const w = textWidth(chosen.plain, fsS);
    const tx = x - DIM_STYLE.textGap;
    placer.add(tx - fsS * 0.82 - 1.5, ym - w / 2 - 1.5, tx + fsS * 0.24 + 1.5, ym + w / 2 + 1.5);
    dims.push(textSvg(tx, ym, chosen.svg, { size: fsS, anchor: 'middle', color, cls: 'dim-text', rot: -90 }));
  };
  {
    const xd = padX + colL - 11;
    const y0 = Y(toe.y);
    const yH = Y(crest.y);
    dims.push(dimLine(xd, yH - DIM_STYLE.lineOver, xd, y0 + DIM_STYLE.lineOver));
    dims.push(extLine(xd - DIM_STYLE.extOver, y0, left - 1, y0));
    dims.push(extLine(xd - DIM_STYLE.extOver, yH, X(crest.x) - DIM_STYLE.gap, yH));
    dims.push(dimSlash(xd, yH, true), dimSlash(xd, y0, true));
    hard.push([xd, yH - DIM_STYLE.lineOver, xd, y0 + DIM_STYLE.lineOver]);
    soft.push([xd - DIM_STYLE.extOver, yH, X(crest.x) - DIM_STYLE.gap, yH]);
    extLevels.push(soft[soft.length - 1]);
    placer.add(xd - 2, yH - DIM_STYLE.lineOver, xd + 2, y0 + DIM_STYLE.lineOver);
    vLabel(xd, yH, y0, [`H = ${fixed(H, 2)}`, fixed(H, 2)]);
  }
  // Bermen: Höhe z_k über dem Fuss als Bezugsmass ab der Hilfslinie des Fusses (die von H mitbenutzt wird), je Berme
  // eine Spalte rechts von H – die höchste Berme aussen, die niedrigste innen, so kreuzt keine Hilfslinie eine
  // Masslinie. In derselben Spalte als Kette darüber die Höhe des Böschungsteils über der Berme (bis zur nächsten
  // Berme bzw. zur Krone): Ihr oberes Ende liegt auf der Hilfslinie der nächsten Berme bzw. der Krone, die von aussen
  // kommt – so sind alle Teilhöhen vermasst, ohne dass eine Hilfslinie eine Masslinie kreuzt.
  if (!compact) berms.forEach((bm, i) => {
    const xd = padX + colL - 11 + (berms.length - i) * colZ;
    const y0 = Y(toe.y);
    const yz = Y(bm.y);
    const yNext = i + 1 < berms.length ? berms[i + 1].y : H;
    const yN = Y(yNext);
    const xe = X(bm.xL) - DIM_STYLE.gap;
    dims.push(dimLine(xd, yN - DIM_STYLE.lineOver, xd, y0 + DIM_STYLE.lineOver));
    if (xe > xd + DIM_STYLE.extOver) {
      dims.push(extLine(xd - DIM_STYLE.extOver, yz, xe, yz));
      soft.push([xd - DIM_STYLE.extOver, yz, xe, yz]);
      extLevels.push(soft[soft.length - 1]);
    }
    dims.push(dimSlash(xd, yN, true), dimSlash(xd, yz, true), dimSlash(xd, y0, true));
    hard.push([xd, yN - DIM_STYLE.lineOver, xd, y0 + DIM_STYLE.lineOver]);
    placer.add(xd - 2, yN - DIM_STYLE.lineOver, xd + 2, y0 + DIM_STYLE.lineOver);
    const value = fixed(bm.y, 2);
    vLabel(xd, yz, y0, [sym('z', String(bm.nr), ` = ${value}`), value], DIM_STYLE.text, yz);
    // Teilhöhe darüber: nur die Zahl; reicht der Platz nicht, über dem oberen Ende (bis knapp unter die übernächste
    // Hilfslinie bzw. den Bildrand)
    const ceiling = i + 2 < berms.length ? Y(berms[i + 2].y) + 3 : i + 1 < berms.length ? Y(H) + 3 : 2;
    vLabel(xd, yN, yz, [fixed(yNext - bm.y, 2)], DIM_STYLE.text, ceiling, { below: false });
  });
  // Bermen: waagrechte Masskette unter dem Schnitt (siehe Kopf) – je Böschungsteil die Länge L_1 (unterster Teil),
  // L_2 … wie in der Eingabe und im Lösungsweg, dazwischen die Breiten b_k der Bermen; darunter das Gesamtmass L vom Fuss bis zur Kante.
  // Die Hilfslinien kommen von Fuss, Bermenecken und Kante senkrecht herunter.
  if (compact) {
    const yC = yBot + chainRow + 4;
    const value = fixed(crest.x - toe.x, 2);
    for (const p of [toe, crest]) {
      const px = X(p.x);
      dims.push(extLine(px, Y(p.y) + DIM_STYLE.gap, px, yC + DIM_STYLE.extOver), dimSlash(px, yC, false));
      soft.push([px, Y(p.y) + DIM_STYLE.gap, px, yC + DIM_STYLE.extOver]);
    }
    const ends = [X(toe.x) - DIM_STYLE.lineOver, yC, X(crest.x) + DIM_STYLE.lineOver, yC];
    dims.push(dimLine(...ends));
    const spot = cand((X(toe.x) + X(crest.x)) / 2, yC - DIM_STYLE.textGap, `L = ${value}`, fsS, 'middle');
    dims.push(textSvg(spot.x, spot.y, ital(esc(`L = ${value}`)), { size: fsS, anchor: 'middle', color: DIM_STYLE.text, cls: 'dim-text' }));
    placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
    placer.add(ends[0], yC - 5, ends[2], yC + 5);
    hard.push(ends);
  } else if (berms.length) {
    const yC1 = yBot + chainRow;
    const yC2 = yC1 + chainGapPx;
    const segs = [];
    slopeParts.forEach((p, j) => {
      segs.push({ x0: p.x0, x1: p.x1, base: 'L', sub: String(j + 1) });
      if (berms[j]) segs.push({ x0: berms[j].xL, x1: berms[j].xR, base: 'b', sub: String(berms[j].nr) });
    });
    const xs = uniqSorted(segs.flatMap((sg) => [sg.x0, sg.x1]));
    const xFirst = X(xs[0]);
    const xLast = X(xs[xs.length - 1]);
    const ends = [toe.x, crest.x];
    for (const x of xs) {
      const px = X(x);
      const isEnd = ends.some((e) => Math.abs(e - x) < 1e-9);
      const yTo = (isEnd ? yC2 : yC1) + DIM_STYLE.extOver;
      dims.push(extLine(px, Y(gY(x)) + DIM_STYLE.gap, px, yTo));
      soft.push([px, Y(gY(x)) + DIM_STYLE.gap, px, yTo]);
      dims.push(dimSlash(px, yC1, false));
    }
    dims.push(dimLine(xFirst - DIM_STYLE.lineOver, yC1, xLast + DIM_STYLE.lineOver, yC1));
    const pT = X(toe.x);
    const pC = X(crest.x);
    dims.push(dimLine(pT - DIM_STYLE.lineOver, yC2, pC + DIM_STYLE.lineOver, yC2));
    dims.push(dimSlash(pT, yC2, false), dimSlash(pC, yC2, false));
    // Masszahlen: zuerst das Gesamtmass L (immer breit genug), dann die Kette – mit Namen zwischen den Massstrichen,
    // sonst die blosse Zahl; was zwischen den Strichen keinen Platz hat, steht unter der Kette (zwischen den Reihen)
    // bzw. beim ersten und letzten Teil neben der Kette. Die eigene Masslinie wird erst nach ihren Zahlen belegt (die
    // Zahl steht knapp darüber), die des Gesamtmasses vor den Zahlen der Kette.
    const free = (c) => placer.cost(c.box) === 0 && hitCount(hard, c.box) === 0;
    const placeDim = (cands) => {
      // zuerst beim eigenen Teil (auch über einer Hilfslinie), erst dann eine Zahlbreite daneben (rank ab 50): dort liest
      // man die Zahl leicht als Mass des Nachbarteils
      const clean = (c) => free(c) && hitCount(soft, c.box) === 0;
      const near = cands.filter((c) => c.rank < 50);
      const spot = near.find(clean) || near.find(free) || cands.find(clean) || cands.find(free) || pick(cands, 60);
      placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
      dims.push(textSvg(spot.x, spot.y, spot.label.svg, { size: fsS, anchor: spot.anchor, color: DIM_STYLE.text, cls: 'dim-text' }));
    };
    {
      const value = fixed(crest.x - toe.x, 2);
      const named = sym('L', '', ` = ${value}`);
      placeDim([
        { label: named, ...cand((pT + pC) / 2, yC2 - DIM_STYLE.textGap, named.plain, fsS, 'middle', 0) },
        { label: { svg: esc(value), plain: value }, ...cand((pT + pC) / 2, yC2 - DIM_STYLE.textGap, value, fsS, 'middle', 20) },
      ]);
    }
    hard.push([pT - DIM_STYLE.lineOver, yC2, pC + DIM_STYLE.lineOver, yC2]);
    placer.add(pT - DIM_STYLE.lineOver, yC2 - 4, pC + DIM_STYLE.lineOver, yC2 + 4);
    segs.forEach((sg, k) => {
      const pa = X(sg.x0);
      const pb = X(sg.x1);
      const value = fixed(sg.x1 - sg.x0, 2);
      const named = sym(sg.base, sg.sub, ` = ${value}`);
      const plainV = { svg: esc(value), plain: value };
      const yy = yC1 - DIM_STYLE.textGap;
      const yUnder = yC1 + fsS + 4.5; // unter den Enden der Hilfslinien
      const fits = (t) => textWidth(t, fsS) + 6 <= pb - pa;
      const cands = [];
      if (fits(named.plain)) cands.push({ label: named, ...cand((pa + pb) / 2, yy, named.plain, fsS, 'middle', 0) });
      if (fits(value)) cands.push({ label: plainV, ...cand((pa + pb) / 2, yy, value, fsS, 'middle', 10) });
      if (k === 0) cands.push({ label: named, ...cand(pa - DIM_STYLE.lineOver - 3, yC1 + fsS * 0.35, named.plain, fsS, 'end', 20) });
      if (k === segs.length - 1) cands.push({ label: named, ...cand(pb + DIM_STYLE.lineOver + 3, yC1 + fsS * 0.35, named.plain, fsS, 'start', 20) });
      // sehr enge Kette (kleiner Massstab): unter bzw. über der Linie auch nach links oder rechts verschoben
      for (const [yv, rank] of [[yUnder, 30], [yy, 40]]) {
        cands.push({ label: plainV, ...cand((pa + pb) / 2, yv, value, fsS, 'middle', rank) });
        cands.push({ label: plainV, ...cand(pa, yv, value, fsS, 'start', rank + 2) });
        cands.push({ label: plainV, ...cand(pb, yv, value, fsS, 'end', rank + 4) });
      }
      // drei schmale Bermen im schmalen Bild: noch eine Zahlbreite weiter weg, ehe zwei Zahlen sich decken
      // (Prüfrunde 10.12.2026: „1.00“ über „1.00“ bei 375 px)
      const wv = textWidth(value, fsS) + 3;
      for (const [yv, rank] of [[yUnder, 50], [yy, 54]]) {
        cands.push({ label: plainV, ...cand(pb + wv * 0.5, yv, value, fsS, 'start', rank) });
        cands.push({ label: plainV, ...cand(pa - wv * 0.5, yv, value, fsS, 'end', rank + 1) });
      }
      placeDim(cands);
    });
    hard.push([xFirst - DIM_STYLE.lineOver, yC1, xLast + DIM_STYLE.lineOver, yC1]);
    placer.add(xFirst - DIM_STYLE.lineOver, yC1 - 4, xLast + DIM_STYLE.lineOver, yC1 + 4);
  }
  // Schichten: Dicke ab der Krone als Kette im Boden am rechten Rand des Schnitts – die Enden liegen auf dem Gelände
  // und auf den Schichtgrenzen (ohne Hilfslinien); nur Grenzen im Ausschnitt. Masszahl waagrecht links daneben.
  {
    const xr = wx1;
    const yG = gY(xr);
    const levels = geo.layers.map((l) => l.yBottom).filter((y) => y !== null && fin(y) && y < yG - 1e-6 && y > wy0 + 1e-6).sort((a, b) => b - a);
    if (levels.length) {
      const xd = right - 12;
      const ysM = [yG, ...levels];
      const ysP = ysM.map(Y);
      const yTop = ysP[0];
      const yLow = ysP[ysP.length - 1];
      dims.push(dimLine(xd, yTop - DIM_STYLE.lineOver, xd, yLow + DIM_STYLE.lineOver));
      for (const yp of ysP) dims.push(dimSlash(xd, yp, true));
      hard.push([xd, yTop - DIM_STYLE.lineOver, xd, yLow + DIM_STYLE.lineOver]);
      placer.add(xd - 2, yTop - DIM_STYLE.lineOver, xd + 2, yLow + DIM_STYLE.lineOver);
      for (let i = 0; i + 1 < ysM.length; i++) {
        const value = fixed(ysM[i] - ysM[i + 1], 2);
        const ya = ysP[i];
        const yb = ysP[i + 1];
        const cands = [0.5, 0.3, 0.7, 0.15, 0.85].map((f, fi) => cand(xd - 5, ya + (yb - ya) * f + fsS * 0.35, value, fsS, 'end', fi * 3));
        // dünne Schicht mit Wasserlinie: weiter links, wo die Linie die Zahl nicht mehr streift
        [14, 28, 42].forEach((dx, k) => [0.5, 0.3, 0.7, 0.1, 0.9].forEach((f, fi) => cands.push(cand(xd - 5 - dx, ya + (yb - ya) * f + fsS * 0.35, value, fsS, 'end', 16 + k * 4 + fi))));
        const spot = pick(cands, 30);
        if (!put(spot, esc(value), { size: fsS, color: DIM_STYLE.text, cls: 'dim-text' }) && spot) {
          // kein freier Platz: trotzdem an die Linie, mit Schild
          placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
          labels.push(plateSvg(spot.box, Math.max(PLATE_OP, 0.96)));
          labels.push(textSvg(spot.x, spot.y, esc(value), { size: fsS, anchor: 'end', color: DIM_STYLE.text, cls: 'dim-text' }));
        }
      }
    }
  }
  if (waterDim) {
    const xd = right + colR - 9;
    const xe = X(wx1);
    const ya = Y(gY(wx1));
    const yb = Y(wY(wx1));
    if (yb < yBot - 2) {
      dims.push(dimLine(xd, ya - DIM_STYLE.lineOver, xd, yb + DIM_STYLE.lineOver));
      dims.push(extLine(xe + 1, ya, xd + DIM_STYLE.extOver, ya), extLine(xe + 1, yb, xd + DIM_STYLE.extOver, yb));
      dims.push(dimSlash(xd, ya, true), dimSlash(xd, yb, true));
      hard.push([xd, ya - DIM_STYLE.lineOver, xd, yb + DIM_STYLE.lineOver]);
      placer.add(xd - 2, ya - DIM_STYLE.lineOver, xd + 2, yb + DIM_STYLE.lineOver);
      // Name wie im Formular und im Lösungsweg: z_GWS (Tiefe des GWS unter der Krone) bzw. d (Flurabstand)
      const value = fixed(water.depth, 2);
      const named = water.kind === 'parallel' ? { svg: ital(esc(`d = ${value}`)), plain: `d = ${value}` } : sym('z', L('GWS', 'GWL'), ` = ${value}`);
      vLabel(xd, ya, yb, [named, value]);
    }
  }
  if (ab.length && loadInfo) {
    const yC = loadInfo.yTop - 5 - fs - 9; // Masslinie über der Beschriftung q
    const xsC = uniqSorted(ab.flatMap((p) => [p.x0, p.x1]));
    const first = X(xsC[0]);
    const last = X(xsC[xsC.length - 1]);
    dims.push(dimLine(first - DIM_STYLE.lineOver, yC, last + DIM_STYLE.lineOver, yC));
    hard.push([first - DIM_STYLE.lineOver, yC, last + DIM_STYLE.lineOver, yC]);
    for (const x of xsC) {
      const px = X(x);
      const from = x >= load.x1 - 1e-9 && x <= load.x2 + 1e-9 ? loadInfo.yTop - 2 : Y(gY(x)) - DIM_STYLE.gap;
      dims.push(extLine(px, from, px, yC - DIM_STYLE.extOver));
      soft.push([px, from, px, yC - DIM_STYLE.extOver]);
      dims.push(dimSlash(px, yC, false));
    }
    placer.add(first - DIM_STYLE.lineOver, yC - 5, last + DIM_STYLE.lineOver, yC + 5);
    // zuerst das Mass, dessen Text zwischen seine Massstriche passt, dann das andere mit dem übrigen Platz
    const roomy = (part) => (textWidth(`${part.name} = ${fixed(part.x1 - part.x0, 2)}`, fsS) + 6 <= X(part.x1) - X(part.x0) ? 0 : 1);
    for (const part of [...ab].sort((p, q) => roomy(p) - roomy(q))) {
      const pa = X(part.x0);
      const pb = X(part.x1);
      const full = `${part.name} = ${fixed(part.x1 - part.x0, 2)}`;
      const shortText = fixed(part.x1 - part.x0, 2);
      const yy = yC - DIM_STYLE.textGap;
      // mit Namen zwischen den Massstrichen; sonst mit Namen neben der Kette (a links, b rechts), wenn dort frei ist
      // und der Text im Bild bleibt; erst dann die blosse Zahl
      const fits = (t) => textWidth(t, fsS) + 6 <= pb - pa;
      const centred = (t, rank = 0) => ({ text: t, ...cand((pa + pb) / 2, yy, t, fsS, 'middle', rank) });
      const beside = { text: full, ...cand(part.name === 'a' ? pa - DIM_STYLE.lineOver - 3 : pb + DIM_STYLE.lineOver + 3, yC + fsS * 0.35, full, fsS, part.name === 'a' ? 'end' : 'start') };
      // Auch die Radiuslinien (R, eigener Kreis R_e) zählen: Sie liefen je nach Lage von M quer durch „a = 1.00“
      const radii = [radiusSeg, ownRadius].filter(Boolean);
      const besideFree = beside.box.x0 >= padX && beside.box.x1 <= width - padX && placer.cost(beside.box) === 0 && hitCount(hard, beside.box) === 0 && hitCount(radii, beside.box) === 0;
      // mit Namen eine oder zwei Reihen höher über dem eigenen Abschnitt (über den Enden der Hilfslinien)
      const above = [0, 1].flatMap((k) => [[(pa + pb) / 2, 'middle'], [pa, 'start'], [pb, 'end'], [pa + 10, 'start'], [pb - 10, 'end']]
        .map(([x, anchor], i) => ({ text: full, ...cand(x, yC - DIM_STYLE.extOver - 3 - k * (fsS + 2), full, fsS, anchor, 20 + 12 * k + i) })));
      let spot;
      if (fits(full)) spot = centred(full);
      else if (besideFree) spot = beside;
      else if (fits(shortText)) spot = centred(shortText);
      else spot = pick([beside, ...above, centred(shortText, 50)].map((c) => (hitCount(radii, c.box) ? { ...c, rank: c.rank + 200 } : c)));
      placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
      dims.push(textSvg(spot.x, spot.y, ital(esc(spot.text)), { size: fsS, anchor: spot.anchor, color: DIM_STYLE.text, cls: 'dim-text' }));
    }
  }

  // ------------------------------------------------------------ Beschriftung der Auflast
  if (loadInfo) {
    const label = `q = ${plainText(load.q)} kN/m²`;
    const w = textWidth(label, fs, 600);
    const yy = loadInfo.yTop - 5;
    const spot = pick([
      cand(loadInfo.pa + 4, yy, label, fs, 'start', 0, 600),
      cand((loadInfo.pa + loadInfo.pb) / 2, yy, label, fs, 'middle', 4, 600),
      cand(loadInfo.pb - 4, yy, label, fs, 'end', 8, 600),
      cand(loadInfo.pa - 6, yy, label, fs, 'end', 20, 600),
      cand(loadInfo.pa - 6, loadInfo.yTop + lenA * 0.6, label, fs, 'end', 30, 600),
      ...(loadInfo.pb + 6 + w < width - padX ? [cand(loadInfo.pb + 6, loadInfo.yTop + lenA * 0.6, label, fs, 'start', 30, 600)] : []),
    ]);
    if (!put(spot, ital(esc(label)), { size: fs, color: P.load, cls: 'gb-load-text', weight: 600 })) inKey.q = label;
  }

  // ------------------------------------------------------------ M und R
  if (circle) {
    const c = centerInfo.inside ? [centerInfo.x, centerInfo.y] : [centerInfo.hint.x, centerInfo.hint.y];
    const g = 8;
    const spot = pick([
      cand(c[0] + g, c[1] - 4, 'M', fs, 'start', 0, 700),
      cand(c[0] - g, c[1] - 4, 'M', fs, 'end', 2, 700),
      cand(c[0] + g, c[1] + fs, 'M', fs, 'start', 4, 700),
      cand(c[0] - g, c[1] + fs, 'M', fs, 'end', 6, 700),
      cand(c[0], c[1] - g, 'M', fs, 'middle', 8, 700),
      cand(c[0], c[1] + fs + g, 'M', fs, 'middle', 10, 700),
    ], 60);
    put(spot, italic('M'), { size: fs, color: P.active, cls: 'gb-sl-m', weight: 700, group: 'arc' });

    const label = `R = ${fx(circle.R)}`;
    const [ax, ay, bx, by] = radiusSeg;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    const cands = [];
    let rank = 0;
    for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      for (const side of [1, -1]) {
        const px = ax + (bx - ax) * t + nx * 6 * side;
        const py = ay + (by - ay) * t + ny * 6 * side;
        const anchor = nx * side > 0.3 ? 'start' : nx * side < -0.3 ? 'end' : 'middle';
        const yy = py + (ny * side > 0.3 ? fsS : ny * side < -0.3 ? -2 : fsS * 0.35);
        cands.push(cand(px, yy, label, fsS, anchor, rank++, 600));
      }
    }
    if (!put(pick(cands, 60), ital(esc(label)), { size: fsS, color: P.active, cls: 'gb-sl-r', weight: 600, group: 'arc' })) inKey.R = label;
  }
  // Eigener Kreis: M_e am Kreuz, R_e an der Radiuslinie; ohne Platz bzw. mit M_e ausserhalb in der Legende
  if (own) {
    const sub = L('e', 'own');
    const rLabel = sym('R', sub, ` = ${fx(own.R)}`);
    const mText = ` (${fx(own.center.x)} | ${fx(own.center.y)}) · `;
    const both = { svg: sym('M', sub).svg + esc(mText) + rLabel.svg, plain: `M${sub}${mText}${rLabel.plain}` };
    if (ownInfo.inside) {
      const c = [ownInfo.x, ownInfo.y];
      const g = 8;
      const mPlain = `M${sub}`;
      const spot = pick([
        cand(c[0] + g, c[1] - 4, mPlain, fs, 'start', 0, 700),
        cand(c[0] - g, c[1] - 4, mPlain, fs, 'end', 2, 700),
        cand(c[0] + g, c[1] + fs, mPlain, fs, 'start', 4, 700),
        cand(c[0] - g, c[1] + fs, mPlain, fs, 'end', 6, 700),
        cand(c[0], c[1] - g, mPlain, fs, 'middle', 8, 700),
        cand(c[0], c[1] + fs + g, mPlain, fs, 'middle', 10, 700),
      ], 60);
      const mShown = put(spot, sym('M', sub).svg, { size: fs, color: P.cohesion, cls: 'gb-sl-own-m', weight: 700, group: 'own' });
      const [ax, ay, bx, by] = ownRadius;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      const cands = [];
      let rank = 0;
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        for (const side of [1, -1]) {
          const px = ax + (bx - ax) * t + nx * 6 * side;
          const py = ay + (by - ay) * t + ny * 6 * side;
          const anchor = nx * side > 0.3 ? 'start' : nx * side < -0.3 ? 'end' : 'middle';
          const yy = py + (ny * side > 0.3 ? fsS : ny * side < -0.3 ? -2 : fsS * 0.35);
          cands.push(cand(px, yy, rLabel.plain, fsS, anchor, rank++, 600));
        }
      }
      if (!put(pick(cands, 60), rLabel.svg, { size: fsS, color: P.cohesion, cls: 'gb-sl-own-r', weight: 600, group: 'own' })) inKey.own = rLabel;
      if (!mShown) inKey.own = both;
    } else {
      inKey.own = both;
    }
  }

  // Platz unter dem Schnitt für das, was in der Skizze keinen ruhigen Platz findet (Legende, Schichtangaben):
  // Blöcke von links nach rechts, bei Bedarf in weiteren Reihen
  const belowFlow = { x: left, y: yBot + chainRoom + 8, rowH: 0, bottom: 0, used: false };
  const reserveBelow = (w, h) => {
    if (belowFlow.x > left && belowFlow.x + w > right) {
      belowFlow.y += belowFlow.rowH + 6;
      belowFlow.x = left;
      belowFlow.rowH = 0;
    }
    const box = { x0: belowFlow.x, y0: belowFlow.y, x1: belowFlow.x + w, y1: belowFlow.y + h };
    belowFlow.x += w + 14;
    belowFlow.rowH = Math.max(belowFlow.rowH, h);
    belowFlow.bottom = Math.max(belowFlow.bottom, box.y1);
    belowFlow.used = true;
    return box;
  };

  // Bermen am Handy: Einzelmasse als Textzeilen unter der Masslinie von L – je Teil Höhe × Länge (Nummern wie bei
  // „Neigung … (Teil k)“), je Berme Höhe z_k über dem Fuss und Breite b_k. Umbruch nur zwischen zwei Angaben
  if (compact) {
    const maxW = right - left;
    const dimsOf = [
      { lead: L('Teile (Höhe × Länge): ', 'Parts (height × length): '), items: slopeParts.map((p) => {
        const t = `${p.nr}: ${fixed(p.y1 - p.y0, 2)} × ${fixed(p.x1 - p.x0, 2)}`;
        return { svg: esc(t), plain: t };
      }) },
      { lead: berms.length > 1 ? L('Bermen: ', 'Berms: ') : L('Berme: ', 'Berm: '), items: berms.map((bm) => {
        const z = sym('z', String(bm.nr), ` = ${fixed(bm.y, 2)}, `);
        const b = sym('b', String(bm.nr), ` = ${fixed(bm.b, 2)}`);
        return { svg: z.svg + b.svg, plain: z.plain + b.plain };
      }) },
    ];
    const rows = [];
    for (const { lead, items } of dimsOf) {
      let row = { svg: esc(lead), plain: lead };
      items.forEach((item, i) => {
        const dot = i && row.plain ? ' · ' : '';
        if (i && textWidth(row.plain + dot + item.plain, fsS) > maxW) {
          rows.push(row);
          row = item;
        } else row = { svg: row.svg + dot + item.svg, plain: row.plain + dot + item.plain };
      });
      rows.push(row);
    }
    const lineH = fsS + 5;
    const box = reserveBelow(maxW, rows.length * lineH);
    labels.push(`<g class="gb-sl-berm-dims">${rows.map((row, i) => textSvg(box.x0, box.y0 + i * lineH + fsS * 0.82, row.svg, { size: fsS, color: DIM_STYLE.text, cls: 'dim-text' })).join('')}</g>`);
  }

  // ------------------------------------------------------------ Legende der Sicherheiten
  // Gezeichnet erst nach allen Beschriftungen im Schnitt (drawLegend unten): Was dort keinen Platz ohne Überdeckung
  // findet (R, θ, β, 1 : n, q, Name des Wassers), steht dann in der Legende.
  let legendInfo = null;
  let legendSvg = '';
  let extraHeight = 0;
  const drawLegend = () => {
    const lines = [];
    const gov = !narrow ? L(' · massgebend', ' · governing') : '';
    // Bemessungswerte nach SIA 267 (sl.design): die Sicherheiten sind F_d (Index d), dazu eine Zeile mit dem Hinweis
    const di = sl && sl.design ? ',d' : '';
    // group: ein- und ausblendbare Gruppe der Zeile; toggle: die Zeile ist ihr Knopf (name: Name für Bildschirmleser)
    // die massgebende Zeile mit den Stellen des Urteils (1.297 statt 1.30 bei F_erf = 1.30; Prüfrunde 10.12.2026)
    const v = sl && sl.verdict;
    const fxGov = (F) => (v && Number.isFinite(v.Freq) && Number.isFinite(F) ? fixed(F, verdictDigits(F, v.Freq, v.ok, decimals, 'ge', 'exact')) : fx(F));
    // F∞ massgebend: F_Kreis und F∞ mit so vielen Stellen, dass sie sich unterscheiden (sonst „0.94“ neben „0.94“;
    // Prüfrunde 26-12, A32T/A32R2); null: die üblichen Stellen reichen
    let apart = null;
    if (sl && sl.governs === 'infinite' && inf && circle && Number.isFinite(inf.F) && Number.isFinite(circle.F)) {
      let n = Math.max(0, Math.round(decimals));
      while (n < 6 && fixed(circle.F, n) === fixed(inf.F, n)) n++;
      if (n > decimals) apart = n;
    }
    const fxInfGov = (F) => (apart === null ? fxGov(F) : fixed(F, Math.max(apart, v && Number.isFinite(v.Freq) ? verdictDigits(F, v.Freq, v.ok, decimals, 'ge', 'exact') : apart)));
    const say = (what, F, gv = false) => `${what}, F${di ? ' d' : ''} = ${gv ? fxGov(F) : fx(F)}`;
    if (toggleable.arc) lines.push({ key: 'arc', label: sym('F', L('Kreis', 'circle') + di, ` = ${governs ? fxGov(circle.F) : apart !== null ? fixed(circle.F, apart) : fx(circle.F)}`), color: P.active, weight: governs ? 700 : 400, gov: governs ? gov : '', group: 'arc', toggle: true, name: say(L('Gleitkreis nach Bishop', 'slip circle (Bishop)'), circle.F, governs) });
    if (inKey.R) lines.push({ key: 'radius', label: { svg: ital(esc(inKey.R)), plain: inKey.R }, color: P.active, weight: 400, gov: '', group: 'arc' });
    // freie Gleitfläche nach Spencer (strichpunktiert); „massgebend“, wenn sie es ist
    if (toggleable.free) lines.push({ key: 'free', label: sym('F', `Spencer${di}`, ` = ${freeGov ? fxGov(freeSurf.F) : fx(freeSurf.F)}`), color: P.load, weight: freeGov ? 700 : 600, gov: freeGov ? gov : '', group: 'free', toggle: true, name: say(L('Freie Gleitfläche nach Spencer', 'free slip surface (Spencer)'), freeSurf.F, freeGov) });
    // eigener Gleitkreis: F_eigen (Bogen gestrichelt violett), dazu M_e und R_e, wenn sie im Bild keinen Platz haben
    if (toggleable.own) lines.push({ key: 'own', label: sym('F', L('eigen', 'own') + di, ` = ${fx(own.F)}`), color: P.cohesion, weight: 600, gov: '', group: 'own', toggle: true, name: say(L('Eigener Gleitkreis', 'your own slip circle'), own.F) });
    if (own && inKey.own) lines.push({ key: 'ownR', label: inKey.own, color: P.cohesion, weight: 400, gov: '', group: 'own' });
    if (toggleable.wedge) lines.push({ key: 'wedge', label: sym('F', L('Keil', 'wedge') + di, ` = ${fx(wedge.F)}`), color: P.result, weight: 400, gov: inKey.theta ? ` · ${inKey.theta}` : '', govColor: P.result, group: 'wedge', toggle: true, name: say(L('Gleitfuge (Starrkörper)', 'slip plane (rigid body)'), wedge.F) });
    // F∞ (Entscheid vom 21.12.2026): mit der Schicht, wenn mehrere die Böschungsfläche schneiden; „Überschlag“, wenn er
    // nicht zum Urteil zählt (keine Schicht ohne Kohäsion, F∞ mit c über die Schichtdicke); „massgebend“ und die Stellen des
    // Urteils, wenn F∞ das Urteil trägt (sl.governs = 'infinite')
    if (inf) {
      const infGov = !!sl && sl.governs === 'infinite';
      const what = [];
      if (inf.many) what.push(`${L('Schicht', 'layer')} ${inf.nr}`);
      if (inf.parts) what.push(L(...slopePartNames(inf.parts)));
      if (!inf.counts) what.push(L('Überschlag', 'estimate'));
      const tail = `${what.length ? ` · ${what.join(', ')}` : ''}${infGov ? gov : ''}`;
      lines.push({ key: 'inf', label: sym('F', `∞${di}`, ` = ${infGov ? fxInfGov(inf.F) : fx(inf.F)}`), color: P.ink, weight: infGov ? 700 : 400, gov: tail });
    }
    if (di && (circle || wedge || inf)) {
      const text = L('Bemessungswerte SIA 267', 'design values SIA 267');
      lines.push({ key: 'design', label: { svg: esc(text), plain: text }, color: P.muted, weight: 400, gov: '' });
    }
    // β und 1 : n je Böschungsteil (Listen), Text oder { svg, plain } (β_k mit Index)
    for (const [k, color] of [['beta', P.ink], ['n', P.ink], ['q', P.load], ['water', P.water]]) {
      for (const item of Array.isArray(inKey[k]) ? inKey[k] : inKey[k] ? [inKey[k]] : []) {
        const label = typeof item === 'string' ? { svg: ital(esc(item)), plain: item } : item;
        lines.push({ key: k, label, color, weight: k === 'water' || k === 'q' ? 600 : 400, gov: '' });
      }
    }
    if (lines.length) {
      const pad = 6;
      const keyW = 16;
      const lineH = fsS + 6;
      const textW = Math.max(...lines.map((l) => textWidth(l.label.plain, fsS, l.weight) + (l.gov ? textWidth(l.gov, fsS) : 0)));
      const w = Math.ceil(pad + keyW + 6 + textW + pad);
      const h = Math.ceil(pad + lines.length * lineH);
      const at = (x0, y0, rank) => ({ x0, y0, rank, box: { x0, y0, x1: x0 + w, y1: y0 + h } });
      const cands = [];
      // oben links und rechts, dann die Luft links über dem Vorland, dann im Boden unten
      for (let k = 0; k <= 4; k++) {
        const y0 = topPad - 2 + k * 18;
        if (y0 + h > Y(toe.y) - 4) break;
        cands.push(at(left + 4, y0, k * 6), at(right - w - 4, y0, 3 + k * 6));
      }
      for (let x = left + 4 + 40; x + w < right - 4; x += 40) cands.push(at(x, topPad - 2, 40 + x / 20));
      cands.push(at(left + 4, Y(toe.y) - h - 8, 30), at(left + 4, Y(crest.y) + 6, 34));
      cands.push(at(right - w - 4, yBot - h - 6, 60), at(left + 4, yBot - h - 6, 64));
      const spot = pick(cands, 400);
      let box;
      let below = false;
      if (spot && spot.cost < 300) box = spot.box;
      else {
        // kein ruhiger Platz in der Skizze: Legende unter den Schnitt
        below = true;
        box = reserveBelow(w, h);
      }
      if (!below) placer.add(box.x0, box.y0, box.x1, box.y1);
      const parts = [`<rect class="gb-sl-legend-box" x="${r1(box.x0)}" y="${r1(box.y0)}" width="${w}" height="${h}" rx="3" fill="${P.paper}" fill-opacity="${tb || PLATE ? 1 : 0.94}" stroke="${P.guide}" stroke-width="1"/>`];
      const tip = esc(L('Ein- oder ausblenden', 'Show or hide'));
      lines.forEach((l, i) => {
        const yy = box.y0 + pad + i * lineH + fsS * 0.82;
        const ky = yy - fsS * 0.32;
        const kx = box.x0 + pad;
        // Teile der Zeile; ausgeblendet blass mit durchgestrichenem Zeichen, als Knopf mit Trefferfläche über die Zeile
        const row = [];
        const off = !!l.group && hidden.has(l.group);
        if (l.key === 'arc') row.push(`<path class="gb-sl-key" d="M${r1(kx)},${r1(ky - 3)}Q${r1(kx + keyW / 2)},${r1(ky + 4)} ${r1(kx + keyW)},${r1(ky - 3)}" fill="none" stroke="${P.active}" stroke-width="2"/>`);
        if (l.key === 'wedge') row.push(lineSvg('gb-sl-key', kx, ky + 2, kx + keyW, ky - 3, P.result, { width: 1.5, dash: '5 3' }));
        if (l.key === 'radius') row.push(lineSvg('gb-sl-key', kx + 2, ky + 3, kx + keyW - 2, ky - 4, P.active, { width: 0.9 }));
        if (l.key === 'free') row.push(`<polyline class="gb-sl-key gb-sl-free-key" points="${ptsText([[kx, ky - 4], [kx + keyW * 0.4, ky + 3], [kx + keyW, ky + 1]])}" fill="none" stroke="${P.load}" stroke-width="2" stroke-dasharray="5 1.6 1.4 1.6" stroke-linejoin="round"/>`);
        if (l.key === 'own') row.push(`<path class="gb-sl-key gb-sl-own-key" d="M${r1(kx)},${r1(ky - 3)}Q${r1(kx + keyW / 2)},${r1(ky + 4)} ${r1(kx + keyW)},${r1(ky - 3)}" fill="none" stroke="${P.cohesion}" stroke-width="1.8" stroke-dasharray="4 2.5"/>`);
        if (l.key === 'ownR') row.push(lineSvg('gb-sl-key', kx + 2, ky + 3, kx + keyW - 2, ky - 4, P.cohesion, { width: 0.9, dash: '4 3' }));
        if (l.key === 'water') {
          const xm = kx + keyW / 2;
          row.push(`<path class="gb-sl-key" d="M${r1(xm - 5)},${r1(ky - 5)}h10l-5,8z" fill="${tb ? P.paper : P.water}"${tb ? ` stroke="${P.water}" stroke-width="1.2" stroke-linejoin="round"` : ''}/>`
            + `<path class="gb-sl-key" d="M${r1(kx)},${r1(ky + 5)}h${keyW}" fill="none" stroke="${P.water}" stroke-width="1.3" stroke-dasharray="5 3"/>`);
        }
        const content = l.label.svg + (l.gov ? `<tspan font-weight="400" fill="${l.govColor || P.muted}">${ital(esc(l.gov))}</tspan>` : '');
        if (off) row.push(lineSvg('gb-sl-key-off', kx - 1, ky + 5, kx + keyW + 1, ky - 6, P.ink, { width: 1.3 }));
        row.push(textSvg(kx + keyW + 6, yy, content, { size: fsS, color: l.color, cls: 'gb-sl-legend-text', weight: l.weight }));
        if (toggles && l.toggle) {
          const hit = `<rect class="gb-sl-toggle-hit" x="${r1(box.x0 + 2)}" y="${r1(box.y0 + pad / 2 + i * lineH)}" width="${r1(w - 4)}" height="${r1(lineH)}" rx="2" fill="transparent"/>`;
          parts.push(`<g class="gb-sl-toggle${off ? ' gb-sl-off' : ''}" data-sl-toggle="${l.group}" role="button" tabindex="0" aria-pressed="${off ? 'false' : 'true'}" aria-label="${esc(l.name)}"${off ? ' opacity="0.4"' : ''}><title>${tip}</title>${hit}${row.join('')}</g>`);
        } else if (off) parts.push(`<g class="gb-sl-off" opacity="0.4">${row.join('')}</g>`);
        else parts.push(...row);
      });
      legendSvg = `<g class="gb-sl-legend">${parts.join('')}</g>`;
      legendInfo = { ...box, below };
    }
  };

  // ------------------------------------------------------------ Neigung 1 : n (Dreieck in der Luft über der Böschung)
  // je Böschungsteil eines (ohne Bermen nur über der ganzen Böschung)
  for (const part of slopeParts) {
    const footPx = [X(part.x0), Y(part.y0)];
    const sx = (part.x1 - part.x0) * s;
    const sy = (part.y1 - part.y0) * s;
    let kk = clamp(0.2 * sy, 12, 26);
    if (part.n * kk > 0.42 * sx) kk = Math.max(6, (0.42 * sx) / part.n);
    const nText = short2(part.n);
    const cands = [];
    let rank = 0;
    for (const f of [0.6, 0.72, 0.48, 0.82, 0.36, 0.26]) {
      if (f * sy + kk > sy - 2) continue;
      const A = [footPx[0] + f * sx, footPx[1] - f * sy];
      const B = [A[0], A[1] - kk];
      const C = [A[0] + part.n * kk, B[1]];
      // Mit Bermen sind die Teile niedriger und die Schenkel kürzer: „1“ steht dann ganz über A und n endet vor dem
      // Böschungsteil (sonst träfe die Schrift die Geländelinie links unter A bzw. rechts über C)
      const oneY = (A[1] + B[1]) / 2 + fsS * 0.35;
      const one = cand(A[0] - 4, berms.length ? Math.min(oneY, A[1] - fsS * 0.24 - 4) : oneY, '1', fsS, 'end');
      const nx = berms.length ? Math.min((B[0] + C[0]) / 2, C[0] - textWidth(nText, fsS) / 2 - 3 - 2 * part.n) : (B[0] + C[0]) / 2;
      const nn = cand(nx, B[1] - 4, nText, fsS, 'middle');
      const legs = [[...A, ...B], [...B, ...C]];
      const frame = { x0: Math.min(one.box.x0, nn.box.x0, A[0]), y0: Math.min(nn.box.y0, B[1]), x1: Math.max(C[0], nn.box.x1), y1: A[1] };
      // Wertung: Schrift und Schenkel frei von Belegtem und von Linien (auch Radius und Hilfslinie von H)
      let cost = placer.cost(one.box) + placer.cost(nn.box) + placer.cost({ x0: B[0] - 1, y0: B[1] - 1, x1: C[0] + 1, y1: A[1] - 2 });
      cost = cost * 1000 + (hitCount(hard, one.box) + hitCount(hard, nn.box)) * 4000 + (hitCount(soft, one.box) + hitCount(soft, nn.box)) * 300;
      for (const leg of legs) {
        for (const seg of [...hard, ...soft]) if (segCross(leg, seg)) cost += 300;
      }
      cands.push({ A, B, C, one, nn, legs, frame, cost: cost + rank++ * 4 });
    }
    // Hilfslinien der Masse: Mit Bermen liefen sie durch die „1“ bzw. n (das Schild deckt sie nicht: gleiche Höhe)
    const free = (c) => placer.cost(c.box) === 0 && hitCount(hard, c.box) === 0 && (!berms.length || hitCount(extLevels, c.box) === 0);
    const apart = (c) => !berms.length || !(c.one.box.x1 > c.nn.box.x0 && c.one.box.x0 < c.nn.box.x1 && c.one.box.y1 > c.nn.box.y0 && c.one.box.y0 < c.nn.box.y1);
    const best = cands.filter((c) => free(c.one) && free(c.nn) && apart(c)).reduce((a, b) => (!a || b.cost < a.cost ? b : a), null);
    if (best) {
      put(best.one, '1', { size: fsS, color: P.ink, cls: 'gb-sl-ratio-text' });
      put(best.nn, esc(nText), { size: fsS, color: P.ink, cls: 'gb-sl-ratio-text' });
      mid.push(`<path class="gb-sl-ratio" d="M${r1(best.A[0])},${r1(best.A[1])}V${r1(best.B[1])}H${r1(best.C[0])}" fill="none" stroke="${P.ink}" stroke-width="1"/>`);
      hard.push(...best.legs);
    } else inKey.n.push(berms.length ? L(`Neigung 1 : ${nText} (Teil ${part.nr})`, `slope 1 : ${nText} (part ${part.nr})`) : `${L('Neigung', 'slope')} 1 : ${nText}`);
  }

  // ------------------------------------------------------------ Winkel β und θ am Fuss
  {
    const beta = geo.beta;
    const hasTheta = !!wedge;
    const reach = (hasTheta ? rT : rB) + 10;
    mid.push(lineSvg('gb-angle', toePx[0] + 2, toePx[1], toePx[0] + reach, toePx[1], P.muted, { width: 0.9, dash: '3 3' }));
    soft.push([toePx[0] + 2, toePx[1], toePx[0] + reach, toePx[1]]);
    const arcPath = (r, deg, color, cls, at = toePx) => {
      const ex = at[0] + r * Math.cos(deg * DEG);
      const ey = at[1] - r * Math.sin(deg * DEG);
      for (let i = 0; i < 6; i++) {
        const a = (deg * i) / 6;
        const b = (deg * (i + 1)) / 6;
        soft.push([at[0] + r * Math.cos(a * DEG), at[1] - r * Math.sin(a * DEG), at[0] + r * Math.cos(b * DEG), at[1] - r * Math.sin(b * DEG)]);
      }
      return `<path class="${cls}" d="M${r1(at[0] + r)},${r1(at[1])}A${r},${r} 0 0 0 ${r1(ex)},${r1(ey)}" fill="none" stroke="${color}" stroke-width="0.9"/>`;
    };
    mid.push(arcPath(rB, beta, P.muted, 'gb-angle'));
    if (hasTheta) into(mid, 'wedge').push(arcPath(rT, wedge.theta, P.result, 'gb-angle gb-sl-theta-arc'));
    // Bermen: Winkel β_k am Fuss des Teils über Berme k (Bezugslinie waagrecht in den Boden wie am Fuss)
    const upper = slopeParts.slice(1).map((part) => ({ part, at: [X(part.x0), Y(part.y0)] }));
    for (const { part, at } of upper) {
      mid.push(lineSvg('gb-angle', at[0] + 2, at[1], at[0] + rB + 10, at[1], P.muted, { width: 0.9, dash: '3 3' }));
      soft.push([at[0] + 2, at[1], at[0] + rB + 10, at[1]]);
      mid.push(arcPath(rB, part.beta, P.muted, 'gb-angle', at));
    }

    const lb = `β = ${plainText(beta)}°`;
    const ex = toePx[0] + rB * Math.cos(beta * DEG);
    const ey = toePx[1] - rB * Math.sin(beta * DEG);
    const bc = [
      cand(ex - 6, ey + 3, lb, fsS, 'end', 0), cand(ex - 6, ey - 5, lb, fsS, 'end', 2), cand(ex - 6, ey + 11, lb, fsS, 'end', 4),
      cand(toePx[0] - 6, toePx[1] - 6, lb, fsS, 'end', 10), cand(toePx[0] - 6, toePx[1] - 9 - fsS, lb, fsS, 'end', 12),
      cand(ex - 6, ey - 13, lb, fsS, 'end', 14),
    ];
    const mida = hasTheta ? (wedge.theta + beta) / 2 : beta / 2;
    for (const r of [rB + 8, rT + 10, rT + 26, rT + 44]) {
      const px = toePx[0] + r * Math.cos(mida * DEG);
      const py = toePx[1] - r * Math.sin(mida * DEG);
      bc.push(cand(px, py + fsS * 0.35, lb, fsS, 'start', 20 + r * 0.1));
    }
    if (!put(pick(bc, 40), ital(esc(lb)), { size: fsS, color: P.ink, cls: 'gb-angle-text' })) inKey.beta.push(lb);

    if (hasTheta) {
      const lt = `θ = ${fx(wedge.theta)}°`;
      const tc = [];
      let rank = 0;
      for (const r of [rT + 5, rT + 16, rT + 30, rT + 48, rT + 70]) {
        for (const f of [0.45, 0.3, 0.6]) {
          const a = wedge.theta * f;
          tc.push(cand(toePx[0] + r * Math.cos(a * DEG), toePx[1] - r * Math.sin(a * DEG) + fsS * 0.35, lt, fsS, 'start', rank++ * 2));
        }
      }
      // entlang der Gleitfuge (steigt nach rechts): links darüber bzw. rechts darunter, dort läuft sie von der Schrift weg
      const [ax, ay, bx2, by2] = wedgePx;
      for (const t of [0.8, 0.9, 0.7, 0.6, 0.5, 0.4]) {
        const px = ax + (bx2 - ax) * t;
        const py = ay + (by2 - ay) * t;
        tc.push(cand(px - 4, py - 5, lt, fsS, 'end', 30 + t), cand(px + 5, py + fsS + 3, lt, fsS, 'start', 32 + t));
      }
      if (!put(pick(tc, 40), ital(esc(lt)), { size: fsS, color: P.result, cls: 'gb-angle-text gb-sl-theta', group: 'wedge' })) inKey.theta = lt;
    }
    // β_k über den Bermen: wie β links vom Ende des Winkelbogens (über der Berme), sonst im Boden im Winkel
    for (const { part, at } of upper) {
      const lk = sym('β', String(part.nr - 1), ` = ${plainText(part.beta)}°`);
      const ex2 = at[0] + rB * Math.cos(part.beta * DEG);
      const ey2 = at[1] - rB * Math.sin(part.beta * DEG);
      const kc = [
        cand(ex2 - 6, ey2 + 3, lk.plain, fsS, 'end', 0), cand(ex2 - 6, ey2 - 5, lk.plain, fsS, 'end', 2), cand(ex2 - 6, ey2 + 11, lk.plain, fsS, 'end', 4),
        cand(ex2 - 6, ey2 - 13, lk.plain, fsS, 'end', 14),
      ];
      for (const r of [rB + 8, rB + 24, rB + 42]) {
        const px = at[0] + r * Math.cos((part.beta / 2) * DEG);
        const py = at[1] - r * Math.sin((part.beta / 2) * DEG);
        kc.push(cand(px, py + fsS * 0.35, lk.plain, fsS, 'start', 20 + r * 0.1));
      }
      if (!put(pick(kc, 40), lk.svg, { size: fsS, color: P.ink, cls: 'gb-angle-text' })) inKey.beta.push(lk);
    }
  }

  // ------------------------------------------------------------ Wasser: Zeichen ▽ und Name
  if (water) {
    // mit Koten (siehe Kopf) steht beim waagrechten GWS seine Kote: „GWS 436.25“
    const gwsKote = levelsOn && water.kind === 'level' && fin(water.depth) ? ` ${koteOf(H - water.depth)}` : '';
    const name = water.kind === 'parallel' ? L('Hangwasser', 'seepage') : L('GWS', 'GWL') + gwsKote;
    if (waterSegs.length) {
      const cands = [];
      let rank = 0;
      // Stellen entlang der sichtbaren Wasserlinie, von rechts (ruhiger Boden unter der Krone) nach links
      for (const pts of waterRuns) {
        const x0 = pts[0][0];
        const x1 = pts[pts.length - 1][0];
        for (let xg = x1 - 12; xg >= x0 + 10; xg -= 12) {
          const yg = Y(wY(Wx(xg)));
          const mark = { x0: xg - 7, y0: yg - 9, x1: xg + 7, y1: yg + 1 };
          for (const right2 of [true, false]) {
            const t = right2 ? cand(xg + 9, yg - 6, name, fsS, 'start', 0, 600) : cand(xg - 9, yg - 6, name, fsS, 'end', 0, 600);
            const both = { x0: Math.min(mark.x0, t.box.x0), y0: Math.min(mark.y0, t.box.y0), x1: Math.max(mark.x1, t.box.x1), y1: mark.y1 };
            cands.push({ ...t, xg, yg, mark, both, rank: rank++ * 0.5 + (right2 ? 0 : 3) });
          }
        }
      }
      // das Zeichen sitzt auf der Wasserlinie: für das Zeichen zählen nur die übrigen harten Linien
      const dry = hard.filter((seg) => !waterSegs.includes(seg));
      const markBox = (c) => ({ x0: c.mark.x0, y0: c.mark.y0, x1: c.mark.x1, y1: c.yg + 8 });
      const markFree = (c) => placer.cost(markBox(c)) === 0 && hitCount(dry, c.mark) === 0;
      const textFree = (c) => placer.cost(c.box) === 0 && hitCount(hard, c.box) === 0;
      const score = (c) => (markFree(c) ? 0 : 2e6) + (textFree(c) ? 0 : 1e6) + (hitCount(soft, c.box) + hitCount(soft, c.mark)) * 20 + c.rank;
      const best = cands.reduce((a, c) => (!a || score(c) < score(a) ? c : a), null);
      if (best && markFree(best)) {
        const { xg, yg } = best;
        marks.push(`<g class="gb-water-mark"><path d="M${r1(xg - 5)},${r1(yg - 8)}h10l-5,8z" fill="${tb ? P.paper : P.water}"${tb ? ` stroke="${P.water}" stroke-width="1.2" stroke-linejoin="round"` : ''}/>`
          + `<path d="M${r1(xg - 5)},${r1(yg + 3.5)}h10M${r1(xg - 3)},${r1(yg + 6.5)}h6" fill="none" stroke="${P.water}" stroke-width="1.1"/></g>`);
        const mb = markBox(best);
        placer.add(mb.x0, mb.y0, mb.x1, mb.y1);
        if (!textFree(best) || !put(best, esc(name), { size: fsS, color: P.water, cls: 'gb-water-text', weight: 600 })) inKey.water = name;
      } else inKey.water = name;
    } else if (water.kind === 'level' && fin(water.depth) && H - water.depth < wy0) {
      notes.push(gwsKote
        ? L(`GWS auf Kote${gwsKote} (unter dem Ausschnitt)`, `GWL at level${gwsKote} (below the view)`)
        : L(`GWS ${fixed(water.depth, 2)} m unter der Krone (unter dem Ausschnitt)`, `GWL ${fixed(water.depth, 2)} m below the crest (below the view)`));
    } else {
      notes.push(L('Wasser bis OK Gelände', 'water up to ground level'));
    }
  }

  // ------------------------------------------------------------ Koten (Eingabe als Koten, siehe Kopf)
  // Wie im Plan: offenes Dreieck mit der Spitze auf dem Gelände, die Kote daneben über der Linie – BOK auf der Krone
  // (nahe der Kante), BUK im Vorland (nahe dem Fuss), je Berme auf ihrer Fläche. Das Dreieck sitzt auf der
  // Geländelinie: für das Dreieck zählen nur die übrigen harten Linien. Ist dort kein Platz (Lastpfeile, Masse,
  // Gleitkörper, schmales Bild), sitzt die Kote von BOK bzw. Berme auf der waagrechten Hilfslinie ihres Höhenmasses
  // links über dem Vorland; sonst steht sie in den Hinweisen.
  if (levelsOn) {
    const run = (xa, xb, from, rank = 0) => ({ pa: Math.max(xa, left) + 9, pb: Math.min(xb, right) - 9, from, rank });
    const spots = [
      { name: L('BOK', 'top'), y: crest.y, runs: [run(X(crest.x), X(wx1), 'a'), run(left, X(crest.x) - 12, 'a', 200)] },
      ...berms.map((bm) => ({ name: L(`Berme ${bm.nr}`, `berm ${bm.nr}`), y: bm.y, runs: [run(X(bm.xL), X(bm.xR), 'mid'), run(left, X(bm.xL) - 12, 'a', 200)] })),
      { name: L('BUK', 'toe'), y: toe.y, runs: [run(X(wx0), X(toe.x), 'b')] },
    ];
    const dry = hard.filter((seg) => !groundSegs.includes(seg));
    const missing = [];
    for (const sp of spots) {
      const text = koteOf(sp.y);
      const yg = Y(sp.y);
      // die Zahl neben dem Dreieck über der Linie (zuerst auf der Seite weg vom Böschungsfuss bzw. von der Kante), wenn
      // dort Lastpfeile, Masse oder der Gleitkörper stehen, unter der Linie (im Boden mit Schild)
      const cands = [];
      for (const { pa, pb, from, rank } of sp.runs) {
        const xs = [];
        for (let xg = pa; xg <= pb + 1e-9; xg += 6) xs.push(xg);
        if (from === 'b') xs.reverse();
        if (from === 'mid') xs.sort((u, v) => Math.abs(u - (pa + pb) / 2) - Math.abs(v - (pa + pb) / 2));
        xs.forEach((xg, i) => {
          for (const right2 of [true, false]) {
            for (const below of [false, true]) {
              const ty = below ? yg + fsS + 2 : yg - 6;
              const t = right2 ? cand(xg + 7, ty, text, fsS, 'start') : cand(xg - 7, ty, text, fsS, 'end');
              cands.push({ ...t, xg, yg, mark: { x0: xg - 5, y0: yg - 8, x1: xg + 5, y1: yg - 0.5 }, rank: rank + i + (right2 === (from !== 'b') ? 0 : 4) + (below ? 12 : 0) });
            }
          }
        });
      }
      cands.sort((u, v) => u.rank - v.rank);
      const markFree = (c) => placer.cost(c.mark) === 0 && hitCount(dry, c.mark) === 0;
      const textFree = (c) => placer.cost(c.box) === 0 && hitCount(hard, c.box) === 0;
      const best = cands.find((c) => markFree(c) && textFree(c) && hitCount(soft, c.box) === 0) || cands.find((c) => markFree(c) && textFree(c));
      if (!best) {
        missing.push(`${sp.name} ${text}`);
        continue;
      }
      const { xg } = best;
      marks.push(`<path class="gb-level-mark" d="M${r1(xg - 4.5)},${r1(yg - 7.5)}h9l-4.5,7.5z" fill="${P.paper}" stroke="${P.ink}" stroke-width="1" stroke-linejoin="round"/>`);
      placer.add(best.mark.x0, best.mark.y0, best.mark.x1, best.mark.y1);
      if (!put(best, esc(text), { size: fsS, color: P.ink, cls: 'gb-level-text' })) missing.push(`${sp.name} ${text}`);
    }
    if (missing.length) notes.push(L(`Koten: ${missing.join(' · ')}`, `Levels: ${missing.join(' · ')}`));
  }

  // ------------------------------------------------------------ Schichtbeschriftung (γ, φ, c)
  // in der Schicht, wo sie weder andere Schrift noch eine harte Linie berührt; sonst unter dem Schnitt mit Farbkästchen
  const layersBelow = [];
  for (const band of bands) {
    const l = band.layer;
    const parts = layerParts(l);
    const forms = [
      { lines: [`${l.nr}: ${parts.join(' · ')}`], size: fs, rank: 0 },
      { lines: [`${l.nr}: ${parts[0]}`, ...parts.slice(1)], size: fsS, rank: 12 },
    ];
    const yLow = Y(band.yB) - 3;
    const cands = [];
    const xMinB = Math.max(left + 3, Math.min(...band.polys.flatMap((p) => p.map((q) => X(q[0]))))) + 3;
    const xMaxB = Math.min(right - 3, Math.max(...band.polys.flatMap((p) => p.map((q) => X(q[0]))))) - 3;
    for (const form of forms) {
      const w = Math.max(...form.lines.map((t) => textWidth(t, form.size)));
      const hBlock = form.lines.length * (form.size + 2.5);
      for (let xr = xMaxB, k = 0; xr - w >= xMinB - 0.5; xr -= 26, k++) {
        const xl = xr - w;
        // obere Grenze an dieser Stelle: Gelände bzw. Oberkante der Schicht
        let gMin = Math.min(gY(Wx(xl)), gY(Wx(xr)));
        for (const p of geo.ground) if (X(p.x) > xl && X(p.x) < xr) gMin = Math.min(gMin, p.y);
        const yA = Y(Math.min(gMin, band.yT)) + 4;
        const room = yLow - yA;
        if (hBlock > room) continue;
        const clean = Wx(xl) > busyRight ? 0 : 50;
        [0.5, 0.3, 0.7, 0.12, 0.88].forEach((frac, fi) => {
          const y0 = yA + (room - hBlock) * frac;
          cands.push({ form, x: xr, y0, box: { x0: xl - 2, y0, x1: xr + 2, y1: y0 + hBlock }, rank: form.rank + clean + k * 1.5 + fi * 2 });
        });
      }
    }
    const spot = pick(cands, 25);
    if (!spot || placer.cost(spot.box) > 0 || hitCount(hard, spot.box) > 0) {
      layersBelow.push({ layer: l, parts });
      continue;
    }
    placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
    const crossing = hitCount(soft, spot.box) + hitCount(hard, spot.box) > 0;
    labels.push(plateSvg({ x0: spot.box.x0 - 2, y0: spot.box.y0 - 1.5, x1: spot.box.x1 + 2, y1: spot.box.y1 + 0.5 }, crossing || PLATE ? Math.max(PLATE_OP, 0.94) : tb ? S.plate || 0.86 : 0.6));
    spot.form.lines.forEach((t, i) => {
      labels.push(textSvg(spot.x, spot.y0 + (i + 1) * (spot.form.size + 2.5) - 3, ital(esc(t)), { size: spot.form.size, color: P.layerInk, cls: 'gb-in', anchor: 'end' }));
    });
  }
  drawLegend();
  if (layersBelow.length) {
    // ein Block: je Schicht ein Kästchen in ihrer Farbe bzw. Signatur und die Kennwerte (zu breit: eine Zeile je Wert)
    const sw = 14;
    const lineH = fsS + 5;
    const rows = [];
    for (const { layer, parts } of layersBelow) {
      const one = `${layer.nr}: ${parts.join(' · ')}`;
      const fit = sw + 6 + textWidth(one, fsS) <= right - left;
      (fit ? [one] : [`${layer.nr}: ${parts[0]}`, ...parts.slice(1)]).forEach((t, i) => rows.push({ layer: i ? null : layer, t }));
    }
    const w = Math.ceil(sw + 6 + Math.max(...rows.map((r) => textWidth(r.t, fsS))));
    const box = reserveBelow(w, rows.length * lineH);
    const parts = [];
    rows.forEach((r, i) => {
      const yy = box.y0 + i * lineH + fsS * 0.82 + 1;
      if (r.layer) {
        const ys = yy - fsS * 0.78;
        const rect = [[box.x0, ys], [box.x0 + sw, ys], [box.x0 + sw, ys + 9], [box.x0, ys + 9]];
        parts.push(...soilFill(rect, r.layer));
        parts.push(`<rect class="gb-sl-swatch" x="${r1(box.x0)}" y="${r1(ys)}" width="${sw}" height="9" fill="none" stroke="${P.layerLine}" stroke-width="0.7"/>`);
      }
      parts.push(textSvg(box.x0 + sw + 6, yy, ital(esc(r.t)), { size: fsS, color: P.ink, cls: 'gb-sl-layer-text' }));
    });
    labels.push(`<g class="gb-sl-layers-below">${parts.join('')}</g>`);
  }

  // ------------------------------------------------------------ Hinweise und Fusszeile
  notes.forEach((text, i) => {
    if (textWidth(text, fsS) > right - left - 4) {
      // breiter als das Bild (alle Koten am Handy): auf mehrere Zeilen unter dem Schnitt, umbrochen an „ · “
      const lines = [''];
      for (const item of text.split(' · ')) {
        const longer = lines[lines.length - 1] ? `${lines[lines.length - 1]} · ${item}` : item;
        if (lines[lines.length - 1] && textWidth(longer, fsS) > right - left - 4) lines.push(item);
        else lines[lines.length - 1] = longer;
      }
      const box = reserveBelow(Math.ceil(Math.max(...lines.map((t) => textWidth(t, fsS)))), lines.length * (fsS + 4));
      lines.forEach((t, k) => labels.push(textSvg(box.x0, box.y0 + k * (fsS + 4) + fsS * 0.82 + 1, esc(t), { size: fsS, color: P.muted, cls: 'gb-sl-note' })));
      return;
    }
    const yy = yBot - 6 - i * (fsS + 5);
    const spot = cand(left + 4, yy, text, fsS, 'start');
    if (placer.cost(spot.box) === 0) put(spot, esc(text), { size: fsS, color: P.muted, cls: 'gb-sl-note' });
    else {
      // unten links belegt: Hinweis unter den Schnitt
      const box = reserveBelow(Math.ceil(textWidth(text, fsS)), fsS + 3);
      labels.push(textSvg(box.x0, box.y0 + fsS * 0.82 + 1, esc(text), { size: fsS, color: P.muted, cls: 'gb-sl-note' }));
    }
  });
  if (belowFlow.used) {
    // Fusszeile neben der letzten Reihe, wenn beide Platz haben, sonst darunter
    const besideFoot = belowFlow.x - 14 + 16 + footW < width - padX;
    extraHeight = Math.max(0, belowFlow.bottom + 6 + (besideFoot ? 0 : footRoom) - heightCore);
  }
  const height = Math.round(heightCore + extraHeight);
  labels.push(textSvg(width - padX, height - 6, esc(footText), { size: fsS, color: P.muted, cls: 'gb-muted gb-foot', anchor: 'end' }));

  // ------------------------------------------------------------ zusammensetzen
  const classes = ['figure', 'gb-sketch', 'gb-slope', 'gb-mode-slope'];
  if (print) classes.push('print');
  if (cover) classes.push('gb-cover');
  if (narrow) classes.push('gb-narrow');
  // Bermen am Handy: Masse als Text und Legende stehen unter dem Schnitt, das Bild darf höher als 62vh werden
  if (compact) classes.push('gb-stacked');
  if (tb) classes.push('gb-textbook', `gb-style-${view.style}`);
  const paperBg = tb && S.bg ? `<rect class="gb-paper-bg" width="${width}" height="${height}" fill="${P.paper}"/>` : '';
  const defs = pats.size ? `<defs>${[...pats.values()].join('')}</defs>` : '';
  const svg = `<svg class="${classes.join(' ')}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${font}">`
    + `${defs}${paperBg}<g class="gb-soil">${under.join('')}</g>${body.length ? `<g class="gb-sl-body">${body.join('')}</g>` : ''}`
    + `<g class="gb-parts">${mid.join('')}${marks.join('')}</g><g class="gb-dims">${dims.join('')}</g>`
    + `<g class="gb-labels">${labels.join('')}${legendSvg}</g></svg>`;
  return {
    svg,
    frame: {
      width, height, scale: s, toX: X, toY: Y,
      window: { x0: wx0, x1: wx1, y0: wy0, y1: H + (yTopPx - 0) / s },
      toe: { x: toePx[0], y: toePx[1] }, crest: { x: X(crest.x), y: Y(crest.y) },
      center: centerInfo, results: !!(circle || wedge || freeSurf), legend: legendInfo,
      // eigener Gleitkreis: Mittelpunkt in px, inside = mit Kreuz und Radius im Bild (nur mit gültigem eigenem Kreis)
      ...(own ? { own: ownInfo } : {}),
      // freie Gleitfläche nach Spencer (nur gezeichnet): governs = sie ist massgebend
      ...(freeSurf ? { free: { governs: freeGov, crack: !!freeCrack } } : {}),
      // ein- und ausblendbar (mit Legendenzeile) und davon ausgeblendet, je in der Reihenfolge von SLOPE_TOGGLES
      toggles: SLOPE_TOGGLES.filter((g) => toggleable[g]), hidden: SLOPE_TOGGLES.filter((g) => hidden.has(g)),
    },
  };
}

// Schneiden sich zwei Strecken (echt, nicht nur berührend)?
function segCross(a, b) {
  const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const p1 = [a[0], a[1]];
  const p2 = [a[2], a[3]];
  const q1 = [b[0], b[1]];
  const q2 = [b[2], b[3]];
  const d1 = d(q1, q2, p1);
  const d2 = d(q1, q2, p2);
  const d3 = d(p1, p2, q1);
  const d4 = d(p1, p2, q2);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

export function drawSlopeFigure(model, sl, view) {
  const v = view && typeof view === 'object' ? view : {};
  const width = Math.round(clamp(num(v.width, 700), 240, 2400));
  const geo = readGeo(sl && typeof sl === 'object' ? sl.geometry : null);
  if (geo) geo.layers = withSoil(geo.layers, model);
  if (!geo) return { svg: '', frame: { width, height: 0, empty: true } };
  try {
    const out = build(model && typeof model === 'object' ? model : {}, sl, geo, v, width);
    // ein ungültiger Wert im Bild: lieber die vorläufige Skizze der Oberfläche als ein kaputtes Bild
    if (/NaN|undefined|Infinity/.test(out.svg)) return { svg: '', frame: { ...out.frame, failed: true } };
    return out;
  } catch (error) {
    return { svg: '', frame: { width, height: 0, failed: true, error } };
  }
}
