// Systemskizze als SVG: Trägerachse, Stützen/Stiele, Lager, Lasten, Reaktionen, Masse.
//
// Ablauf: Zuerst werden alle Formen gezeichnet und als Hindernisse registriert
// (Linien, Pfeile, Lastblöcke, Lagersymbole, Masse). Danach bekommt jede Beschriftung
// die erste Position aus einer Kandidatenliste, die nichts überdeckt.
// Ziehbare Elemente tragen data-drag="art:index" (siehe app.js).
import { axisZAt, isNum } from './statik.js';
import { label, measure, escapeHtml, indexName, indexParts, svgIndexText } from '../shared/format.js';
import { DIM_STYLE, dimSlash, dimLine, extLine } from '../shared/dimension.js';
import { t, tr } from '../shared/i18n.js';

export const COLORS = {
  axis: '#1f2933',
  member: '#52606d',
  load: '#d0312d',
  q: '#b8329e',
  qFill: 'rgba(184, 50, 158, 0.08)',
  reaction: '#15803d',
  dim: '#64748b',
  text: '#1f2933',
  muted: '#64748b',
  pivot: '#2563eb',
};

const WIDTH = 1000;
const SIDE = 96;
const Q_GAP = 6;
// Streckenlasten: Blockhöhe nach dem Betrag, im Verhältnis zur grössten im Bild (gleiche Lasten gleich hoch);
// zwischen Q_MIN und Q_MAX, damit kleine sichtbar bleiben und grosse nicht ausufern. Q_STEP: Abstand der Ebenen,
// wenn sich Streckenlasten überlappen.
const Q_MIN = 10;
const Q_MAX = 30;
const Q_STEP = Q_MAX + 8;
const ARROW = 50;
const H_ARROW = 58;
const REACTION = 48;

// Zeichnen im Massstab: längster Kraftpfeil höchstens so lang (px). Sonst wird die ganze Zeichnung kleiner – Längen
// und Kräfte gemeinsam, die Verhältnisse auf dem Blatt bleiben (ZA-18, ZB-17: bei 1920 px höher als das Fenster).
const PAPER_ARROW_MAX = 300;
// Obergrenze des Schriftfaktors: deckt 150 % Schrift-Zoom auch auf einem 320 px schmalen Handy (ZA-9, ZB-9)
const FONT_SCALE_MAX = 2.5;
// Zeilenabstand der Legende oben links (Massstab-Angabe unter der Drehpunkt-Zeile)
const LEGEND_ROW = 22;

// Gemeinsamer Massstab für Skizze und Diagramme. maxScale (px/m): höchstens so gross (Zeichnen im Massstab).
export function computeLayout(resolved, width = WIDTH, maxScale = Infinity) {
  const xs = [];
  const zs = [];
  for (const p of resolved.axis) { xs.push(p.x); zs.push(p.z); }
  for (const s of resolved.supports) if (isNum(s.x)) { xs.push(s.x); zs.push(s.z); }
  for (const p of resolved.points) { xs.push(p.x); zs.push(p.z); }
  for (const q of resolved.qloads) { xs.push(q.x1, q.x2); }
  if (!xs.length) { xs.push(0, 1); zs.push(0); }
  if (!zs.length) zs.push(0);
  const xmin = Math.min(...xs);
  const xmax = Math.max(...xs);
  const zmin = Math.min(...zs);
  const zmax = Math.max(...zs);
  const spanX = Math.max(xmax - xmin, 1e-6);
  const spanZ = zmax - zmin;
  // rechts Platz für das Höhenmass, wenn es mehrere Ebenen gibt
  // Seitenränder für Beschriftungen; auf schmalen Bildschirmen etwas knapper
  const side = Math.round(Math.min(SIDE, Math.max(60, width * 0.1)));
  // Horizontallast am Trägerende, die nach aussen ragt: Pfeil (58 px) und Beschriftung brauchen Platz
  const outward = (end, dir) => resolved.points.some((p) => p.horizontal && p.dir === dir && Math.abs(p.x - end) < 0.75);
  // Einspannung am Trägerende: Platz für Wand, Momentenpfeil und dessen Beschriftung
  const clampAt = (end) => resolved.supports.some((s) => s.type === 'einspannung' && isNum(s.x) && Math.abs(s.x - end) < 1e-6);
  const left = Math.max(outward(xmin, 'right') ? Math.max(side, 112) : side, clampAt(xmin) ? Math.min(118, Math.max(side, width * 0.12)) : 0);
  const right = Math.max(outward(xmax, 'left') ? Math.max(side, 112) : side, clampAt(xmax) ? Math.min(118, Math.max(side, width * 0.12)) : 0) + (spanZ > 1e-9 ? 40 : 0);
  let scale = (width - left - right) / spanX;
  if (scale > maxScale) scale = maxScale;
  if (spanZ * scale > 300) scale = 300 / spanZ;
  const offsetX = left + (width - left - right - spanX * scale) / 2;
  return {
    width,
    xmin, xmax, zmin, zmax, scale, offsetX,
    X: (x) => offsetX + (x - xmin) * scale,
  };
}

function r(v) {
  return Math.round(v * 10) / 10;
}

// Pfeil wie in der Technischen Zeichnung: schlankes, gefülltes Dreieck (Länge head, Breite ≈ 0.7 · head),
// der Schaft endet an dessen Fuss und sticht nicht durch die Spitze.
export function arrowHeadPath(x, y, angle, head = 9) {
  const half = head * 0.36;
  const bx = x - head * Math.cos(angle);
  const by = y - head * Math.sin(angle);
  const px = -Math.sin(angle) * half;
  const py = Math.cos(angle) * half;
  return `M${r(x)},${r(y)} L${r(bx + px)},${r(by + py)} L${r(bx - px)},${r(by - py)} Z`;
}

function arrowSvg(x1, y1, x2, y2, color, width = 1.7, head = 9) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  // Schaft bis knapp in den Fuss der Spitze (0.5 px Überlappung gegen Lücken beim Kantenglätten)
  const ex = x2 - (head - 0.5) * Math.cos(angle);
  const ey = y2 - (head - 0.5) * Math.sin(angle);
  return `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(ex)}" y2="${r(ey)}" stroke="${color}" stroke-width="${width}" stroke-linecap="butt"/>`
    + `<path d="${arrowHeadPath(x2, y2, angle, head)}" fill="${color}" stroke="${color}" stroke-width="0.5" stroke-linejoin="miter"/>`;
}

function textSvg(x, y, content, options = {}) {
  const anchor = options.anchor || 'middle';
  const size = options.size || 13;
  const color = options.color || COLORS.text;
  const weight = options.weight ? ` font-weight="${options.weight}"` : '';
  const extra = options.attrs || '';
  return `<text x="${r(x)}" y="${r(y)}" text-anchor="${anchor}" font-size="${size}" fill="${color}"${weight}${extra} paint-order="stroke" stroke="#ffffff" stroke-width="3" stroke-linejoin="round">${svgIndexText(content, size, INDEX_RATIO)}</text>`;
}

// Name mit Index tiefgestellt (shared/format.js, gleich wie StatiCulator): „F_A = 85.00 kN“ → F mit kleinem A; ein
// Index über 3 Zeichen („Schnee_Dach“) ist Teil des Namens und bleibt normaler Text (BS2-18). Namen der Lasten mit
// indexName: „F1“ → „F_1“, „q2 (Teil 1)“ → „q_2 (Teil 1)“ (X-10). Index etwas kleiner als die Schrift: bei 12 px (am
// Handy und am Desktop gleich gross gezeigt) noch 10 px (SC2-3).
const INDEX_RATIO = 0.84;

// ---------- Kollisionsfreie Beschriftung ----------

function segmentHitsRect(s, rect) {
  // Liang–Barsky: schneidet die Strecke das Rechteck?
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const p = [-dx, dx, -dy, dy];
  const q = [s.x1 - rect.x1, rect.x2 - s.x1, s.y1 - rect.y1, rect.y2 - s.y1];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

// Genaue Textbreite (Canvas), ausserhalb des Browsers eine Schätzung
let measureContext = null;
export function textWidth(content, size, weight) {
  if (typeof document !== 'undefined') {
    if (!measureContext) measureContext = document.createElement('canvas').getContext('2d');
    if (measureContext) {
      measureContext.font = `${weight || 400} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      // tiefgestellter Index in kleinerer Schrift (svgIndexText)
      const parts = indexParts(content);
      if (!parts) return measureContext.measureText(String(content)).width;
      return measureContext.measureText(parts[0] + parts[2]).width + measureContext.measureText(parts[1]).width * INDEX_RATIO;
    }
  }
  const parts = indexParts(content);
  const length = parts ? parts[0].length + parts[2].length + parts[1].length * INDEX_RATIO : String(content).length;
  return length * size * (weight ? 0.6 : 0.56);
}

// Spaltenraster für die Suche: jedes Rechteck und jede Strecke steht in den Spalten, die es berührt. So prüft eine
// Kandidatenstelle nur die Nachbarn statt aller Elemente (bei 512 Lasten sonst über eine Sekunde je Tastendruck).
const BIN = 48;
// Ab diesem Abstand (px) zwischen Beschriftung und ihrem Pfeil verbindet eine dünne Führungslinie die beiden
const LEADER_MIN = 16;
// Schriftfaktor der Beschriftungen (renderFigure, options.textScale): am Handy wird die Skizze verkleinert gezeigt;
// damit Masszahlen und Werte dort nicht unter 11 px fallen und mit dem Schrift-Zoom wachsen, werden sie im Bild
// entsprechend grösser gesetzt. Abstände der Beschriftungen zu ihren Formen wachsen mit (fs in renderFigure).
let fontScale = 1;

function createPlacer(width, height, minY = 0) {
  const boxes = [];
  const segments = [];
  const boxBins = new Map();
  const textBins = new Map();
  const segmentBins = new Map();
  let stamp = 0;
  const overlap = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  // Zellen BIN × BIN/2 (Beschriftungen sind breiter als hoch); Schlüssel aus Spalte und Zeile
  const cells = (x1, y1, x2, y2, visit) => {
    const ca = Math.floor(Math.min(x1, x2) / BIN);
    const cb = Math.floor(Math.max(x1, x2) / BIN);
    const ra = Math.floor(Math.min(y1, y2) / (BIN / 2));
    const rb = Math.floor(Math.max(y1, y2) / (BIN / 2));
    for (let c = ca; c <= cb; c++) for (let row = ra; row <= rb; row++) visit(c * 100003 + row);
  };
  const file = (bins, item, x1, y1, x2, y2) => cells(x1, y1, x2, y2, (key) => {
    const list = bins.get(key);
    if (list) list.push(item);
    else bins.set(key, [item]);
  });
  // Elemente in den Zellen des Rechtecks, jedes nur einmal
  const near = (bins, x1, y1, x2, y2, visit) => {
    stamp += 1;
    cells(x1, y1, x2, y2, (key) => {
      const list = bins.get(key);
      if (!list) return;
      for (const item of list) {
        if (item.seen === stamp) continue;
        item.seen = stamp;
        visit(item);
      }
    });
  };
  const addBox = (box) => {
    boxes.push(box);
    file(boxBins, box, box.x1, box.y1, box.x2, box.y2);
    if (box.text) file(textBins, box, box.x1, box.y1, box.x2, box.y2);
  };
  const addSegment = (s) => {
    segments.push(s);
    // lange Strecken (Träger, Masslinie) schräg durch viele Zellen: in ihr Hüllrechteck einordnen, das genügt
    file(segmentBins, s, Math.min(s.x1, s.x2) - s.pad, Math.min(s.y1, s.y2) - s.pad, Math.max(s.x1, s.x2) + s.pad, Math.max(s.y1, s.y2) + s.pad);
  };
  // Formen, auf denen nie Schrift stehen darf: Trägerachse, Stützen und Hänger, Lagersymbole samt Schraffur (Abnahme 1,
  // Funde 4–6: „Windsog Dachrand“ lag mit Papierfläche auf dem Träger, „1.40 cm“ und „F₃ = …“ auf Lagersymbolen). Sie
  // stehen zusätzlich zu den Kästen und Strecken oben, zählen nicht in die Kosten (die Wahl unter freien Stellen bleibt
  // wie bisher), aber eine Stelle, deren Schrift sie berührt, gilt als belegt: Es wird weiter gesucht bzw. die kurze
  // Fassung gesetzt. Strecken mit Rand (pad, halbe Strichstärke), Flächen (Schraffur) als Rechteck.
  const solidBins = new Map();
  const addSolid = (item) => file(solidBins, item, Math.min(item.x1, item.x2) - item.pad, Math.min(item.y1, item.y2) - item.pad, Math.max(item.x1, item.x2) + item.pad, Math.max(item.y1, item.y2) + item.pad);

  const textRect = (c, w, size) => {
    const x1 = c.anchor === 'start' ? c.x : c.anchor === 'end' ? c.x - w : c.x - w / 2;
    // voller Schriftkasten (Ober- und Unterlängen); anchor: auf welcher Seite der Rand von 6 Einheiten liegt (place, within)
    return { x1, y1: c.y - size * 0.92, x2: x1 + w, y2: c.y + size * 0.3, anchor: c.anchor };
  };
  const crossesSegment = (rect, s) => segmentHitsRect(s, { x1: rect.x1 - s.pad, y1: rect.y1 - s.pad, x2: rect.x2 + s.pad, y2: rect.y2 + s.pad });
  const cost = (rect) => {
    let total = 0;
    if (rect.x1 < 2 || rect.x2 > width - 2 || rect.y1 < minY + 2 || rect.y2 > height - 2) total += 100000;
    near(boxBins, rect.x1, rect.y1, rect.x2, rect.y2, (b) => { total += overlap(rect, b) * b.weight; });
    near(segmentBins, rect.x1 - 4, rect.y1 - 4, rect.x2 + 4, rect.y2 + 4, (s) => { if (crossesSegment(rect, s)) total += 600 * s.weight; });
    return total;
  };
  const textHit = (rect) => {
    let sum = 0;
    near(textBins, rect.x1, rect.y1, rect.x2, rect.y2, (b) => { sum += overlap(rect, b); });
    return sum;
  };
  // Läuft eine Linie (auch eine Masshilfslinie) durch den Text? Dann bekommt er eine Fläche in Papierfarbe.
  // Liegt das Rechteck auf einem Pfeil oder einer Linie voller Stärke (nicht nur auf einer Masshilfslinie)?
  const onArrow = (rect) => {
    let hit = false;
    near(segmentBins, rect.x1 - 4, rect.y1 - 4, rect.x2 + 4, rect.y2 + 4, (s) => { if (!hit && s.weight >= 1 && crossesSegment(rect, s)) hit = true; });
    return hit;
  };
  // Liegt die Schrift selbst (ohne Rand und Ober-/Unterlängenreserve) auf einer Fläche (Lastblock, Momentenbogen:
  // Gewicht ab 1.5, ohne deren Rand)? Die Kästen der Lager sind grosszügig und zählen hier nicht.
  const onShape = (rect) => {
    const h = rect.y2 - rect.y1;
    const glyphs = { x1: rect.x1 + 3, y1: rect.y1 + 0.16 * h, x2: rect.x2 - 3, y2: rect.y2 - 0.06 * h };
    let area = 0;
    near(boxBins, glyphs.x1, glyphs.y1, glyphs.x2, glyphs.y2, (b) => { if (!b.text && b.weight >= 1.5) area += overlap(glyphs, b.core || b); });
    return area > 4;
  };
  // Liegt die Schrift auf der Führungslinie einer anderen Beschriftung?
  const onLeader = (rect) => {
    const glyphs = { x1: rect.x1 + 3, y1: rect.y1 + 2, x2: rect.x2 - 3, y2: rect.y2 - 1 };
    let hit = false;
    near(segmentBins, glyphs.x1, glyphs.y1, glyphs.x2, glyphs.y2, (s) => { if (!hit && s.leader && segmentHitsRect(s, glyphs)) hit = true; });
    return hit;
  };
  const crossed = (rect) => {
    let hit = false;
    near(segmentBins, rect.x1, rect.y1, rect.x2, rect.y2, (s) => { if (!hit && segmentHitsRect(s, rect)) hit = true; });
    return hit;
  };
  // Berührt die Schrift (ohne Rand und Ober-/Unterlängenreserve, dazu 1 Einheit Luft) eine feste Form (addSolid)?
  const onSolid = (rect) => {
    const h = rect.y2 - rect.y1;
    const glyphs = { x1: rect.x1 + 2, y1: rect.y1 + 0.16 * h - 1, x2: rect.x2 - 2, y2: rect.y2 - 0.06 * h + 1 };
    let hit = false;
    near(solidBins, glyphs.x1, glyphs.y1, glyphs.x2, glyphs.y2, (s) => {
      if (hit) return;
      const g = { x1: glyphs.x1 - s.pad, y1: glyphs.y1 - s.pad, x2: glyphs.x2 + s.pad, y2: glyphs.y2 + s.pad };
      hit = s.area ? overlap(g, s) > 0 : segmentHitsRect(s, g);
    });
    return hit;
  };
  const outside = (rect) => rect.x1 < 2 || rect.x2 > width - 2 || rect.y1 < minY + 2 || rect.y2 > height - 2;
  // stand die zuletzt gesetzte Beschriftung auf Text, einem Pfeil, einer Form oder auf Träger bzw. Lager (place)?
  let lastBlocked = false;

  return {
    box(x1, y1, x2, y2, weight = 1, pad = 0, text = false) {
      const core = { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
      addBox({ x1: core.x1 - pad, y1: core.y1 - pad, x2: core.x2 + pad, y2: core.y2 + pad, weight, text, core });
    },
    segment(x1, y1, x2, y2, weight = 1, pad = 3) {
      addSegment({ x1, y1, x2, y2, weight, pad });
    },
    // feste Form (siehe addSolid): Strecke mit halber Strichstärke pad bzw. Fläche (area); axis: Trägerachse (eine
    // Führungslinie darf sie kreuzen, siehe leaderHitsSupport)
    solid(x1, y1, x2, y2, pad = 1, axis = false) {
      addSolid({ x1, y1, x2, y2, pad, axis });
    },
    solidArea(x1, y1, x2, y2) {
      addSolid({ x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2), pad: 0, area: true });
    },
    // Ist das Rechteck frei (nichts überdeckt, keine Linie geschnitten)?
    free(x1, y1, x2, y2) {
      return cost({ x1, y1, x2, y2 }) === 0;
    },
    // Stücke einer senkrechten oder waagrechten Linie (Masshilfslinie) ohne die Stellen, an denen sie durch eine
    // Beschriftung liefe: Die Linie endet mit Abstand gap vor der Schrift und setzt danach wieder an (DIN 406).
    cut(x1, y1, x2, y2, gap = 2.5) {
      const vertical = Math.abs(x1 - x2) < 1e-9;
      const lo = vertical ? Math.min(y1, y2) : Math.min(x1, x2);
      const hi = vertical ? Math.max(y1, y2) : Math.max(x1, x2);
      const holes = [];
      stamp += 1;
      cells(Math.min(x1, x2) - 1, Math.min(y1, y2) - 1, Math.max(x1, x2) + 1, Math.max(y1, y2) + 1, (key) => {
        for (const b of textBins.get(key) || []) {
          if (b.seen === stamp || !b.inner) continue;
          b.seen = stamp;
          const t = b.inner;
          if (vertical && x1 > t.x1 + 1 && x1 < t.x2 - 1) holes.push([t.y1 - gap, t.y2 + gap]);
          if (!vertical && y1 > t.y1 + 1 && y1 < t.y2 - 1) holes.push([t.x1 - gap, t.x2 + gap]);
        }
      });
      holes.sort((a, b) => a[0] - b[0]);
      const pieces = [];
      let from = lo;
      for (const [a, b] of holes) {
        if (b <= from || a >= hi) continue;
        if (a - from > 1) pieces.push([from, a]);
        from = Math.max(from, b);
      }
      if (hi - from > 1) pieces.push([from, hi]);
      return pieces.map(([a, b]) => (vertical ? [x1, a, x1, b] : [a, y1, b, y1]));
    },
    lastBlocked: () => lastBlocked,
    // Rechter Rand aller Elemente in einem waagrechten Band (für das Höhenmass).
    extentRight(y1, y2) {
      let right = -Infinity;
      for (const b of boxes) if (b.y2 >= y1 && b.y1 <= y2 && b.x2 > right) right = b.x2;
      for (const s of segments) {
        if (Math.max(s.y1, s.y2) >= y1 && Math.min(s.y1, s.y2) <= y2) right = Math.max(right, s.x1, s.x2);
      }
      return right;
    },
    // Wählt die erste freie Kandidatenposition, sonst die mit der kleinsten Überdeckung.
    // options.short: kürzere Fassung (nur der Name, z. B. „F2“), wenn die volle an keiner Kandidatenstelle frei ist –
    // bei dicht gesetzten Lasten; der volle Text steht dann im Tooltip, der Wert in der Tabelle.
    // Sicherheitsnetz: Text liegt nie auf Text und möglichst nicht auf einem Pfeil. Ist die beste Stelle so belegt,
    // wird rund um die Kandidaten weiter gesucht; landet die Beschriftung dabei weiter weg, verbindet sie eine dünne
    // Führungslinie mit options.leader (Punkt am Pfeil).
    place(content, candidates, options = {}) {
      const size = (options.size || 13) * fontScale;
      // options.within: Bereich, in dem die Mitte der Beschriftung liegen muss (Lagername bei seinem Lager); Stellen
      // ausserhalb kommen nur in Frage, wenn keine Kandidatenstelle darin liegt, und werden beim Suchen übergangen
      let area = options.within;
      let leadTo = options.leader;
      const allowed = (rect) => {
        const a = area;
        if (!a) return true;
        // Mitte der Schrift selbst (der Rand von 6 Einheiten liegt bei start und end nur auf einer Seite)
        const cx = (rect.x1 + rect.x2) / 2 + (rect.anchor === 'start' ? -3 : rect.anchor === 'end' ? 3 : 0);
        const cy = (rect.y1 + rect.y2) / 2;
        return cx >= a.x1 && cx <= a.x2 && cy >= a.y1 && cy <= a.y2;
      };
      const pick = (text, list = candidates) => {
        const w = textWidth(text, size, options.weight) + 6;
        let best = null;
        for (const c of list) {
          const rect = textRect(c, w, size);
          // eine Führungslinie quer durch fremde Schrift nur, wenn es gar nicht anders geht
          const c0 = cost(rect) + (leadTo && leaderHitsText(rect) ? 5000 : 0) + (allowed(rect) ? 0 : 1e6);
          if (!best || c0 < best.cost - 1e-9) best = { c, rect, cost: c0 };
          if (c0 === 0) break;
        }
        return best && { ...best, w, text };
      };
      // Führungslinie zur Stelle rect: vom Rand des Textes (mit etwas Abstand, damit sie keinen Buchstaben berührt,
      // ZB-12) zum nächsten Punkt von options.leader (ein Punkt oder mehrere, z. B. Mitte und Enden eines Bogens);
      // null, wenn sie nicht nötig ist (Text nah genug am Pfeil)
      const leaderOf = (rect) => {
        let best = null;
        for (const point of [].concat(leadTo || [])) {
          const x = Math.max(rect.x1 - 1, Math.min(rect.x2 + 1, point.x));
          const y = Math.max(rect.y1 - 1.5, Math.min(rect.y2 + 1.5, point.y));
          const d = Math.hypot(x - point.x, y - point.y);
          if (!best || d < best.d) best = { x1: x, y1: y, x2: point.x, y2: point.y, d };
        }
        return best && best.d > LEADER_MIN ? best : null;
      };
      // Liefe die Führungslinie durch eine fremde Schrift? Dann gehörte sie scheinbar zu dieser.
      const leaderHitsText = (rect) => {
        const l = leaderOf(rect);
        if (!l) return false;
        let hit = false;
        near(textBins, Math.min(l.x1, l.x2), Math.min(l.y1, l.y2), Math.max(l.x1, l.x2), Math.max(l.y1, l.y2), (b) => {
          if (!hit && segmentHitsRect(l, b.inner || b)) hit = true;
        });
        return hit;
      };
      // Liefe sie quer durch ein Lager oder eine Stütze (feste Form ausser der Trägerachse, die eine Führungslinie zum
      // Pfeil auf der anderen Seite kreuzen darf)? Die letzten 4 Einheiten vor ihrem Punkt zählen nicht, der liegt oft an
      // einer solchen Form (am Handy führte „B_z = …“ sonst von über dem Träger durch Lager B zu seinem Pfeil).
      const leaderHitsSupport = (rect) => {
        const l = leaderOf(rect);
        if (!l) return false;
        const k = Math.max(0, (l.d - 4) / l.d);
        const seg = { x1: l.x1, y1: l.y1, x2: l.x1 + (l.x2 - l.x1) * k, y2: l.y1 + (l.y2 - l.y1) * k };
        const side = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        let hit = false;
        near(solidBins, Math.min(seg.x1, seg.x2), Math.min(seg.y1, seg.y2), Math.max(seg.x1, seg.x2), Math.max(seg.y1, seg.y2), (f) => {
          if (hit || f.axis) return;
          if (f.area) { hit = segmentHitsRect(seg, f); return; }
          hit = side(f.x1, f.y1, f.x2, f.y2, seg.x1, seg.y1) * side(f.x1, f.y1, f.x2, f.y2, seg.x2, seg.y2) < 0
            && side(seg.x1, seg.y1, seg.x2, seg.y2, f.x1, f.y1) * side(seg.x1, seg.y1, seg.x2, seg.y2, f.x2, f.y2) < 0;
        });
        return hit;
      };
      // Rund um die Kandidaten weiter suchen (Schritte wachsen mit der Schrift); reach begrenzt die Entfernung
      // (dx, dy in Einheiten vor dem Schriftfaktor), freeOnly: nur Stellen ohne jede Überdeckung, strict: nur Stellen
      // ohne Pfeil und Form (dünne Linien wie Masshilfslinien dürfen sie kreuzen)
      const search = (from, reach = { dx: 160, dy: 70 }, freeOnly = false, strict = false) => {
        const { w, text } = from;
        let found = null;
        const step = Math.max(1, fontScale);
        // sehr viele Beschriftungen (über 150): nur rund um die beste Stelle suchen, sonst wird jeder Tastendruck zäh
        for (const base of boxes.length > 300 ? [from.c] : [from.c, ...candidates]) {
          for (const dy of [0, -14, 14, -28, 28, -42, 42, -56, 56, -70, 70]) {
            if (Math.abs(dy) > reach.dy) continue;
            for (const dx of [0, 24, -24, 48, -48, 72, -72, 100, -100, 130, -130, 160, -160]) {
              if (Math.abs(dx) > reach.dx) continue;
              const c = { ...base, x: base.x + dx * step, y: base.y + dy * step };
              const rect = textRect(c, w, size);
              if (outside(rect) || textHit(rect) > 0 || onLeader(rect) || onSolid(rect) || !allowed(rect)) continue;
              // weiter weg kostet etwas mehr: bei gleicher Überdeckung die nähere Stelle
              const pure = cost(rect);
              if (freeOnly && pure > 0) continue;
              if (strict && (onArrow(rect) || onShape(rect))) continue;
              // eine Führungslinie quer durch fremde Schrift nur, wenn es gar nicht anders geht
              const c0 = pure + (Math.abs(dx) + Math.abs(dy)) * 0.5 + (leadTo && leaderHitsText(rect) ? 5000 : 0);
              if (!found || c0 < found.cost) found = { c, rect, cost: c0, pure, w, text };
            }
          }
          if (found) break;
        }
        return found;
      };
      // belegt: auf Text, auf einem Pfeil, zu einem guten Teil auf einer Form (z. B. quer über einem Lastblock) oder auf
      // Träger, Stütze oder Lagersymbol (onSolid)
      const blocked = (b) => textHit(b.rect) > 0 || onArrow(b.rect) || onShape(b.rect) || onLeader(b.rect) || onSolid(b.rect);
      let best = pick(content);
      if (!best) return '';
      // Kurze Fassung nur, wenn die volle wirklich keinen Platz hat (liegt auf Text oder einem Pfeil), nicht schon wegen
      // einer dünnen Masshilfslinie – und erst, wenn auch in der Nähe der Kandidaten keine freie Stelle für die volle
      // Fassung ist (ZA-5, ZB-10: am Handy fielen Werte weg, obwohl daneben Platz war). Dort verbindet sie eine
      // Führungslinie mit ihrem Pfeil.
      if (options.short && options.short !== content && blocked(best)) {
        const near = options.leader && !options.fixed ? search(best, { dx: 96, dy: 42 }) : null;
        // höchstens eine dünne Linie gekreuzt (Masshilfslinie, sie wird dort ausgespart)
        if (near && !onArrow(near.rect) && !onShape(near.rect) && !leaderHitsText(near.rect) && !leaderHitsSupport(near.rect) && near.pure <= 300) best = near;
        else {
          const short = pick(options.short);
          if (short.cost < best.cost) best = short;
        }
      }
      // options.nudge: liegt die beste Stelle auf einer Linie (z. B. ein Lagername auf einer fremden Masshilfslinie),
      // in der Nähe eine ganz freie Stelle suchen (ZA-15: „B“ klebte an der Hilfslinie von F₁)
      if (options.nudge && best.cost > 0) {
        const free = search(best, options.nudge, true);
        if (free) best = free;
      }
      // options.more: weitere Stellen, erst wenn an den ersten (samt nudge) keine frei ist – so bleibt, was dort Platz
      // fand, wie bisher (Lagernamen bei engen Lagern unter dem Symbol neben dem Pfeil der Lagerkraft)
      // (Überdeckung ohne den Zuschlag für die Entfernung, den search dazurechnet)
      const covered = (b) => b.pure ?? b.cost;
      if (options.more && (covered(best) > 0 || onSolid(best.rect))) {
        let extra = pick(content, options.more);
        if (options.nudge && extra.cost > 0) extra = search(extra, options.nudge, true) || extra;
        if (covered(extra) < covered(best) || (onSolid(best.rect) && !onSolid(extra.rect))) best = extra;
      }
      if (!options.fixed && best.cost > 0 && (textHit(best.rect) > 0 || (options.leader && onArrow(best.rect)) || onShape(best.rect) || onLeader(best.rect) || onSolid(best.rect))) {
        const found = search(best);
        if (found && (textHit(best.rect) > 0 || onSolid(best.rect) || found.cost < best.cost)) best = { ...found, w: best.w, text: best.text };
        // Liegt die volle Fassung danach auf einer Form (quer über einem Lastblock, einem Lager oder einem Pfeil),
        // steht besser nur der Name an einer freien Stelle (am Handy im Massstab lag „F₁ = …“ quer über q₁)
        if (options.short && best.text !== options.short && (blocked(best) || leaderHitsText(best.rect))) {
          let short = pick(options.short);
          if (short.cost > 0) short = search(short) || short;
          if (!blocked(short) && !leaderHitsText(short.rect)) best = short;
        }
      }
      // Liegt sie danach noch immer auf einem Pfeil oder einer Form (Abnahme 1, Fund 4: am Handy deckte „Windsog
      // Dachrand“, vom Träger verdrängt, die Spitze des Nachbarpfeils zu), eine Stelle suchen, an der sie höchstens
      // dünne Linien kreuzt, mit einer Führungslinie zu ihrem Pfeil (nicht bei sehr vielen Beschriftungen: dort kostete es
      // zu viel Zeit, und die Werte stehen ohnehin meist nur mit Namen)
      if (!options.fixed && options.leader && !options.fallback && boxes.length <= 120 && (onArrow(best.rect) || onShape(best.rect))) {
        const clear = search(best, undefined, false, true);
        if (clear && !leaderHitsText(clear.rect) && !leaderHitsSupport(clear.rect)) best = { ...clear, w: best.w, text: best.text };
      }
      // options.fallback: Steht die Beschriftung noch immer auf etwas, im weiteren Bereich fallback.within eine Stelle ohne
      // Überdeckung suchen und mit einer Führungslinie zu fallback.leader verbinden (Lagernamen bei dicht stehenden
      // Lagern, Abnahme 1, Fund 2)
      if (options.fallback && blocked(best)) {
        area = options.fallback.within;
        leadTo = options.fallback.leader;
        // zuerst die Stellen von fallback.candidates (die erste ohne Überdeckung), sonst rundum suchen
        const clean = (rect) => !outside(rect) && allowed(rect) && !textHit(rect) && !onArrow(rect) && !onShape(rect) && !onLeader(rect) && !onSolid(rect) && !leaderHitsText(rect);
        let found = null;
        for (const c of options.fallback.candidates || []) {
          const rect = textRect(c, best.w, size);
          if (clean(rect)) {
            found = { c, rect, cost: cost(rect), w: best.w, text: best.text };
            break;
          }
        }
        if (!found) found = search(best, undefined, false, true);
        if (found && !leaderHitsText(found.rect)) best = found;
        else {
          area = options.within;
          leadTo = options.leader;
        }
      }
      lastBlocked = blocked(best);
      const { w, text: shown } = best;
      const rect = best.rect;
      // Schrift ohne Rand (für die Aussparung in Masshilfslinien, cut)
      const anchor = best.c.anchor || 'middle';
      const tw = w - 6;
      const ix1 = anchor === 'start' ? best.c.x : anchor === 'end' ? best.c.x - tw : best.c.x - tw / 2;
      addBox({ ...rect, x1: rect.x1 - 3, x2: rect.x2 + 3, y1: rect.y1 - 2, y2: rect.y2 + 2, weight: 1, text: true, inner: { x1: ix1, y1: rect.y1, x2: ix1 + tw, y2: rect.y2 } });
      const parts = [];
      // Führungslinie vom Rand des Textes zum Pfeil, wenn er weit weg steht (leaderOf)
      const lead = leaderOf(rect);
      if (lead) {
        parts.push(`<line class="lbl-leader" x1="${r(lead.x1)}" y1="${r(lead.y1)}" x2="${r(lead.x2)}" y2="${r(lead.y2)}" stroke="${options.color || COLORS.text}" stroke-width="0.8" stroke-dasharray="2 2" opacity="0.8"/>`);
        addSegment({ x1: lead.x1, y1: lead.y1, x2: lead.x2, y2: lead.y2, weight: 0.3, pad: 1, leader: true });
      }
      if (crossed(rect)) parts.push(`<rect class="lbl-bg" x="${r(rect.x1 + 2)}" y="${r(rect.y1 + 1)}" width="${r(rect.x2 - rect.x1 - 4)}" height="${r(rect.y2 - rect.y1 - 1)}" rx="2" fill="#ffffff" opacity="0.88"/>`);
      const title = shown !== content ? `<title>${escapeHtml(content)}</title>` : '';
      parts.push(textSvg(best.c.x, best.c.y, shown, { ...options, size: Math.round(size * 10) / 10, anchor: best.c.anchor || 'middle' }));
      if (options.ref) return `<g class="lbl" data-ref="${options.ref}">${title}${parts.join('')}</g>`;
      return parts.length > 1 || title ? `<g>${title}${parts.join('')}</g>` : parts[0];
    },
  };
}

// ---------- Hilfen für Streckenlasten ----------

// Unter der Achse belegt das Symbol eines Lagers auf der Achse die erste Ebene; aufwärts wirkende
// Streckenlasten, die es überdecken würden, rücken eine Ebene weiter nach unten.
function supportSlots(supports, tolerance) {
  return supports
    .filter((s) => isNum(s.x) && Math.abs(s.z - s.axisZ) <= 1e-9)
    .map((s) => ({ level: 0, x1: s.x - tolerance, x2: s.x + tolerance, bottom: s.type === 'rolle' ? 34 : s.type === 'einspannung' ? 24 : 28 }));
}

function assignQLevels(qloads, reservedBelow = []) {
  const placed = { down: [], up: [...reservedBelow] };
  return qloads.map((q) => {
    const side = q.dir === 'up' ? 'up' : 'down';
    let level = 0;
    while (placed[side].some((p) => p.level === level && p.x1 < q.x2 - 1e-9 && q.x1 < p.x2 - 1e-9)) level += 1;
    placed[side].push({ level, x1: q.x1, x2: q.x2 });
    return level;
  });
}

function axisExtremeZ(axis, x1, x2, wantMax) {
  const zs = [];
  for (const x of [x1, x2, (x1 + x2) / 2]) {
    const z = axisZAt(axis, x);
    if (isNum(z)) zs.push(z);
  }
  for (const p of axis) if (p.x > x1 && p.x < x2) zs.push(p.z);
  if (!zs.length) return 0;
  return wantMax ? Math.max(...zs) : Math.min(...zs);
}

// ---------- Zeichnung ----------

// firstNames, pass: nur intern, weitere Durchgänge (Lagernamen ohne freien Platz zuerst, siehe placeName)
export function renderFigure(result, resolved, options = {}, firstNames = null, pass = 1) {
  // Zeichnen im Massstab (Haken „Massstab“): Pfeillängen nach dem Kräftemassstab, Masse in cm auf dem Blatt
  const paper = options.paper && options.paper.length > 0 && options.paper.force > 0 ? options.paper : null;
  // Beim Ziehen bleibt der Massstab fest (options.layout), sonst folgt ein Achspunkt nicht dem Zeiger
  let layout = options.layout || computeLayout(resolved, options.width);
  if (paper && !options.layout) {
    // längster Kraftpfeil auf dem Blatt (cm): wird er länger als PAPER_ARROW_MAX, die ganze Zeichnung verkleinern
    const forces = resolved.points.map((p) => Math.abs(p.value) || 0);
    if (result && result.ok) for (const s of result.reactions) forces.push(Math.abs(s.Rz || 0), s.hasRx ? Math.abs(s.Rx || 0) : 0);
    const longest = Math.max(0, ...forces) / paper.force;
    const limit = longest > 0 ? PAPER_ARROW_MAX / (longest * paper.length) : Infinity;
    // höchstens auf 40 % verkleinern, sonst würde der Träger zum Strich (dann greift die Kappung in forceLength)
    if (limit < layout.scale) layout = computeLayout(resolved, options.width, Math.max(limit, layout.scale * 0.4));
  }
  // Schriftfaktor (siehe fontScale): ohne die frühere Grenze 1.4, sonst wurde die Schrift am Handy mit dem
  // Schrift-Zoom kleiner statt grösser (ZA-9, ZB-9)
  fontScale = Number.isFinite(options.textScale) ? Math.min(FONT_SCALE_MAX, Math.max(1, options.textScale)) : 1;
  const fs = fontScale;
  const { X } = layout;
  const decimals = options.decimals ?? 2;
  // Halbe Breite eines Lagersymbols in Metern: so nah gilt etwas als „am Lager“.
  const nearSupport = 22 / layout.scale;
  const slots = supportSlots(resolved.supports, nearSupport);
  const qLevels = assignQLevels(resolved.qloads, slots);
  // Höhe nach dem Betrag (mindestens Q_MIN); Trapezlast: Höhe an jedem Ende, 0 bleibt 0 (Dreieck)
  const qMax = Math.max(0, ...resolved.qloads.map((q) => Math.max(Math.abs(q.value) || 0, Math.abs(q.value2 ?? q.value) || 0)));
  const qEndHeight = (v) => (qMax > 0 ? (Math.abs(v) < 1e-12 ? 0 : Math.min(Q_MAX, Math.max(Q_MIN, (Q_MAX * Math.abs(v)) / qMax))) : Q_MAX);
  // Trapez: nur das grössere Ende auf die Mindesthöhe begrenzen, das kleinere im richtigen Verhältnis
  // (sonst sähe ein flaches Trapez neben einer grossen Gleichlast wie ein Rechteck aus)
  const qEnds = (q) => {
    if (!q.trapez) {
      const h = qEndHeight(q.value || 1e-9) || Q_MIN;
      return [h, h];
    }
    const big = Math.max(q.value, q.value2);
    const hBig = qEndHeight(big);
    return [(hBig * q.value) / big, (hBig * q.value2) / big];
  };
  const qHeight = (q) => Math.max(...qEnds(q));
  // Höhe einer Streckenlast an der Stelle x (Trapez: zwischen den Enden)
  const qHeightAt = (q, x) => {
    const [h1, h2] = qEnds(q);
    const t = q.x2 - q.x1 > 1e-12 ? Math.min(1, Math.max(0, (x - q.x1) / (q.x2 - q.x1))) : 0;
    return h1 + (h2 - h1) * t;
  };
  const reactionsReady = !!(result && result.ok);
  const pxPerCm = paper ? layout.scale * paper.length : 0;
  const paperCm = (value) => (paper ? Math.abs(value) / paper.force : 0);
  // Ohne Massstab: Pfeillänge nach dem Betrag, im Verhältnis zur grössten Last bzw. Lagerkraft im Bild (gleiche
  // Kräfte gleich lang); mindestens 45 %, damit auch kleine Kräfte lesbar bleiben
  const pointMax = Math.max(0, ...resolved.points.map((p) => Math.abs(p.value) || 0));
  const reactionMax = result && result.ok ? Math.max(0, ...result.reactions.flatMap((s) => [Math.abs(s.Rz || 0), Math.abs(s.Rx || 0)])) : 0;
  const relative = (value, max) => (max > 0 ? Math.min(1, Math.max(0.45, Math.abs(value) / max)) : 1);
  const forceLength = (value, fallback, max = pointMax) => (paper ? Math.min(420, Math.max(8, paperCm(value) * pxPerCm)) : fallback * relative(value, max));
  const cmText = (value) => (paper ? `  ·  ${label(paperCm(value), 2)} cm` : '');
  const reactionOf = (s) => (reactionsReady ? result.reactions.find((item) => item.name === s.name) : null);

  // Unterkante des Stapels an einer Stelle (Pixel ab der Achse): Lastblöcke und, unter der
  // Achse, Lagersymbole. side 'down' = über der Achse, 'up' = unter der Achse.
  const stackBottom = (x, side, tolerance = 1e-9) => {
    let bottom = 0;
    resolved.qloads.forEach((q, i) => {
      const qSide = q.dir === 'up' ? 'up' : 'down';
      // bei der Trapezlast die Höhe an dieser Stelle (eine Einzellast über dem flachen Ende schwebt sonst)
      if (qSide === side && x >= q.x1 - tolerance && x <= q.x2 + tolerance) bottom = Math.max(bottom, Q_GAP + qLevels[i] * Q_STEP + qHeightAt(q, x));
    });
    if (side === 'up') for (const slot of slots) if (x >= slot.x1 && x <= slot.x2) bottom = Math.max(bottom, slot.bottom);
    return bottom;
  };
  // Abstand eines Lastpfeils von der Achse: er beginnt unter bzw. über dem Stapel an seiner Stelle.
  const pointClearance = (p) => {
    if (p.dir !== 'down' && p.dir !== 'up') return 0;
    if (Math.abs(p.z - p.axisZ) > 1e-9) return 0;
    return stackBottom(p.x, p.dir === 'down' ? 'down' : 'up');
  };
  // Abstand vom Lagerpunkt bis unter alles, was unter dem Lager liegt (Symbol, Lastblöcke,
  // aufwärts wirkende Lastpfeile): dort beginnt der Stapel der Auflagerreaktionen.
  const supportBase = (s) => {
    const hanging = s.z > s.axisZ + 1e-9;
    const onAxis = Math.abs(s.z - s.axisZ) <= 1e-9;
    if (hanging || !onAxis) return 38;
    let bottom = stackBottom(s.x, 'up', nearSupport);
    for (const p of resolved.points) {
      if (p.dir === 'up' && Math.abs(p.z - p.axisZ) <= 1e-9 && Math.abs(p.x - s.x) <= nearSupport) {
        bottom = Math.max(bottom, 3 + pointClearance(p) + forceLength(p.value, ARROW));
      }
    }
    return Math.max(38, bottom + 8);
  };

  // Platzbedarf über der obersten und unter der untersten Ebene: nur so viel Rand wie nötig.
  let needAbove = 10;
  let needBelow = 16;
  const fromTop = (z) => (layout.zmax - z) * layout.scale;
  const fromBottom = (z) => (z - layout.zmin) * layout.scale;
  const needUp = (z, extent) => { needAbove = Math.max(needAbove, extent - fromTop(z)); };
  const needDown = (z, extent) => { needBelow = Math.max(needBelow, extent - fromBottom(z)); };
  // Platz für die Beschriftung wächst mit der Schrift (bei fs = 1 wie bisher 20, 22, 30, 34)
  for (const p of resolved.points) {
    if (p.dir === 'down') needUp(p.z, 3 + pointClearance(p) + forceLength(p.value, ARROW) + 8 + 12 * fs);
    else if (p.dir === 'up') needDown(p.z, 3 + pointClearance(p) + forceLength(p.value, ARROW) + 10 + 12 * fs);
    else { needUp(p.z, 30 * fs); needDown(p.z, 34 * fs); }
  }
  // Streckenlast: Beschriftung mit Abstand über dem Block (ZA-11, ZB-4), auch mit grösserer Schrift am Handy
  const qLabelRoom = Math.max(22, 7 + 15 * fs);
  resolved.qloads.forEach((q, i) => {
    const down = q.dir !== 'up';
    const z = axisExtremeZ(resolved.axis, q.x1, q.x2, down);
    const extent = Q_GAP + qLevels[i] * Q_STEP + qHeight(q) + qLabelRoom;
    if (down) needUp(z, extent);
    else needDown(z, extent);
  });
  for (const s of resolved.supports) {
    if (!isNum(s.x)) continue;
    const hanging = s.z > s.axisZ + 1e-9;
    const extent = supportBase(s) + (reactionsReady ? forceLength((reactionOf(s) || {}).Rz || 0, REACTION, reactionMax) + 14 + 16 * fs : 0);
    if (hanging) needUp(s.z, extent);
    else needDown(s.z, extent);
  }
  // Ausgewählte Elemente (Klick in der Skizze oder Zeile in der Eingabe): Masse nur für diese.
  const focus = new Set(Array.isArray(options.focus) ? options.focus : []);
  // Ein angewählter Achsabschnitt steht für seine beiden Endpunkte.
  const direct = new Set(focus);
  for (let i = 1; i < resolved.axis.length; i++) {
    if (focus.has(`A:${resolved.axis[i - 1].source}`)) {
      focus.add(`P:${resolved.axis[i - 1].source}`);
      focus.add(`P:${resolved.axis[i].source}`);
    }
  }
  const focused = focus.size > 0;
  const isFocused = (kind, item, i) => focus.has(`${kind}:${item.source ?? i}`);
  // Masszahlen: dunkelgrau wie im Bauplan, die Masse der Auswahl blau
  const dimColor = focused ? COLORS.pivot : DIM_STYLE.text;
  const dimClass = focused ? '' : ' class="dim-text"';

  // Masskette in x (unten): Achsenden und alle Punkte bzw. nur die Auswahl
  const dimXs = [];
  // Zu wem gehört eine Massstelle? Damit lässt sich ein blaues Mass anklicken und ändern (app.js).
  const xOwners = [];
  const addX = (x, owner) => {
    if (!isNum(x)) return;
    if (!dimXs.some((v) => Math.abs(v - x) < 1e-7)) dimXs.push(x);
    if (owner) xOwners.push({ value: x, owner });
  };
  const ownerAt = (owners, value) => (owners.find((o) => Math.abs(o.value - value) < 1e-7) || {}).owner || '';
  if (focused) {
    const axisXs = resolved.axis.map((p) => p.x).filter(isNum);
    if (axisXs.length) { addX(Math.min(...axisXs)); addX(Math.max(...axisXs)); }
    resolved.supports.forEach((s, i) => { if (focus.has(`S:${i}`)) addX(s.x, `S:${i}`); });
    resolved.points.forEach((p, i) => { if (isFocused('L', p, i)) addX(p.x, `L:${p.source ?? i}`); });
    resolved.qloads.forEach((q, i) => { if (isFocused('L', q, i)) { addX(q.x1, `L:${q.source ?? i}`); addX(q.x2, `L:${q.source ?? i}`); } });
    resolved.axis.forEach((p, i) => { if (isFocused('P', p, i)) addX(p.x, `P:${p.source ?? i}`); });
  } else {
    for (const p of resolved.axis) addX(p.x);
    for (const s of resolved.supports) addX(s.x);
    for (const p of resolved.points) addX(p.x);
    for (const q of resolved.qloads) { addX(q.x1); addX(q.x2); }
  }
  dimXs.sort((a, b) => a - b);
  // Im Massstab-Modus Längen in cm auf dem Blatt
  const dimText = (d) => (paper ? `${measure(d / paper.length)} cm` : measure(d));
  // Jedes Teilmass bekommt seine Zahl, damit die Kette aufgeht (ZA-1, ZB-1). Passt sie nicht zwischen die
  // Schrägstriche, steht sie wie im Bauplan am Kettenende aussen neben der Masslinie, sonst mittig über ihrem Stück
  // eine Zeile höher (bei Nachbarn in der gleichen Zeile noch eine höher). Versetzte Zahlen bleiben immer über der
  // Kettenlinie, nie in der Zeile des Gesamtmasses (ZA-3, ZB-2); die Masshilfslinien setzen an ihnen aus.
  // Zeilen über der Kette, Abstand Kette – Gesamtmass und Rand wachsen mit der Schrift (bei fs = 1 wie bisher).
  const dimRowStep = 13.4 * fs + 3;
  const chainGap = Math.max(DIM_STYLE.chainGap, 13 + 0.92 * DIM_STYLE.size * fs);
  const chainTop = Math.max(16, 4 + 0.92 * DIM_STYLE.size * fs);
  const dimPieces = [];
  let dimRows = 0;
  {
    const rows = [];
    // Platz für die Zahl zwischen den Schrägstrichen (sie ragen 4.5 Einheiten ins Stück), sonst versetzt (ZB-3)
    const slashRoom = 2 * DIM_STYLE.slash + 1;
    for (let i = 1; i < dimXs.length; i++) {
      const xa = X(dimXs[i - 1]);
      const xb = X(dimXs[i]);
      const text = dimText(dimXs[i] - dimXs[i - 1]);
      const size = xb - xa < 42 ? 11 : DIM_STYLE.size;
      // wie gezeichnet: Auswahl blau, fett und etwas grösser (siehe dimTexts)
      const w = textWidth(text, (focused ? size + 0.5 : size) * fs, focused ? 700 : undefined);
      let spot;
      if (w + slashRoom <= xb - xa) spot = { x: (xa + xb) / 2, row: 0 };
      else if (i === 1 && xa - 8 - w >= 4) spot = { x: xa - 8, row: 0, anchor: 'end' };
      else if (i === dimXs.length - 1 && xb + 8 + w <= layout.width - 4) spot = { x: xb + 8, row: 0, anchor: 'start' };
      else {
        const half = w / 2 + 5;
        const x = Math.min(layout.width - 4 - half, Math.max(4 + half, (xa + xb) / 2));
        let row = 1;
        while ((rows[row] || []).some(([a, b]) => a < x + half && x - half < b)) row += 1;
        (rows[row] = rows[row] || []).push([x - half, x + half]);
        spot = { x, row };
        dimRows = Math.max(dimRows, row);
      }
      dimPieces.push({ i, xa, xb, text, size, spot });
    }
  }
  const belowChain = chainGap + 24;

  // Oben das Band der Legende: Achsen, Drehpunkt, Massstab. Am Handy mit der Schrift vergrössert (ls), aber nur so
  // weit, wie es in die Breite passt (mit Schrift 150 % lief es sonst rechts aus dem Bild).
  const pivotName = result && result.ok ? result.pivotName : null;
  const pivotText = pivotName ? tr`Drehpunkt (DP): Lager ${pivotName}` : '';
  // rechter Rand der Drehpunkt-Zeile (Text samt ⇄, wie unten gezeichnet)
  const pivotRight = pivotName ? 102 + 7 * pivotText.length + 6 + 14 : 70;
  // Legende „Massstab …“ (Zeichnen im Massstab) neben der Drehpunkt-Zeile, wenn beides in die Breite passt, sonst in
  // einer eigenen Zeile darunter, am Ursprung der Achsen beginnend (am Handy stand sonst nur „Mas“, ZA-4)
  const ratio = paper ? Math.round(paper.length * 100 * 1000) / 1000 : 0;
  const legend = paper ? tr`Massstab 1:${ratio}  ·  1 cm ≙ ${paper.force} kN` : '';
  const legendW = paper ? textWidth(legend, 12, 600) : 0;
  const fitScale = (right) => (layout.width - 4) / right;
  const legendOwnRow = !!(paper && pivotName && 300 + legendW + 4 > (layout.width - 4) / Math.min(fontScale, fitScale(pivotRight)));
  const legendX = !paper ? 0 : legendOwnRow ? 18 : pivotName ? 300 : 84;
  const legendY = legendOwnRow ? 34 + LEGEND_ROW : 34;
  const ls = Math.max(1, Math.min(fontScale, fitScale(Math.max(pivotRight, paper ? legendX + legendW + 4 : 0))));
  const naturalTop = (44 + (legendOwnRow ? LEGEND_ROW : 0)) * ls + needAbove;
  const top = Number.isFinite(options.top) ? options.top : naturalTop;
  // Beim Ziehen bleibt die Lage fest (options.top). Braucht der Inhalt oben mehr Platz, wächst die
  // Fläche über y = 0 hinaus nach oben (viewTop < 0); app.js gleicht das mit der Bildlaufposition aus.
  const viewTop = Math.min(0, top - naturalTop);
  const Y = (z) => top + (layout.zmax - z) * layout.scale;
  // unten: Platz bis zur Masskette (dazu die Zeilen versetzter Masszahlen), Kette und Gesamtmass (bei fs = 1: 66)
  const height = Y(layout.zmin) + needBelow + chainTop + dimRows * dimRowStep + belowChain;
  const dimY = height - belowChain;

  const shapes = [];
  const handles = [];
  const labels = [];
  const placer = createPlacer(layout.width, height, viewTop);
  const reactions = result && result.ok ? result.reactions : null;

  // Koordinatenrichtung und Legende; am Handy mit der Schrift vergrössert wie die Beschriftungen (SC2-3: keine Schrift
  // unter 10 px), oben links verankert (Faktor ls siehe oben)
  const scaled = (svg) => (ls === 1 ? svg : `<g transform="scale(${r(ls * 100) / 100})">${svg}</g>`);
  shapes.push(scaled(arrowSvg(18, 34, 50, 34, COLORS.muted, 1.4, 7) + textSvg(56, 38, 'x', { anchor: 'start', size: 12, color: COLORS.muted })
    + arrowSvg(18, 34, 18, 6, COLORS.muted, 1.4, 7) + textSvg(26, 14, 'z', { anchor: 'start', size: 12, color: COLORS.muted })));
  placer.box(8 * ls, 0, 70 * ls, 44 * ls);
  if (pivotName) {
    // Klick auf die Legende wechselt den Drehpunkt (siehe app.js)
    shapes.push(scaled(`<g class="pivot-toggle" data-pivot-toggle="1"><title>${t('Klicken: Drehpunkt wechseln')}</title>`
      + `<rect x="82" y="18" width="250" height="24" rx="6" fill="transparent"/>`
      + `<circle cx="92" cy="30" r="5" fill="#ffffff" stroke="${COLORS.pivot}" stroke-width="2"/>`
      + textSvg(102, 34, pivotText, { anchor: 'start', size: 12, color: COLORS.pivot, weight: 600 })
      + textSvg(102 + 7 * pivotText.length + 6, 34, '⇄', { anchor: 'start', size: 12, color: COLORS.pivot, weight: 600, attrs: ' class="pivot-swap"' })
      + '</g>'));
    placer.box(84 * ls, 18 * ls, 300 * ls, 42 * ls, 1, 0, true);
  }
  if (paper) {
    shapes.push(scaled(textSvg(legendX, legendY, legend, { anchor: 'start', size: 12, color: COLORS.text, weight: 600 })));
    placer.box((legendX - 4) * ls, (legendY - 16) * ls, (legendX + legendW + 4) * ls, (legendY + 8) * ls, 1, 0, true);
  }

  // Feines Raster im Hintergrund (Häkchen „Raster anzeigen“)
  const gridParts = [];
  const grid = options.grid;
  if (grid && grid.show && grid.step > 0) {
    let step = grid.step;
    while (step * layout.scale < 7) step *= 2;
    const xFrom = layout.xmin - layout.offsetX / layout.scale;
    const xTo = layout.xmin + (layout.width - layout.offsetX) / layout.scale;
    const zFrom = layout.zmax - (height - top) / layout.scale;
    const zTo = layout.zmax + (top - viewTop) / layout.scale;
    const isMajor = (v) => Math.abs(v - Math.round(v)) < 1e-7;
    const lines = [];
    for (let k = Math.ceil(xFrom / step); k * step <= xTo && lines.length < 900; k++) {
      const v = k * step;
      lines.push(`<line x1="${r(X(v))}" y1="${r(viewTop)}" x2="${r(X(v))}" y2="${r(height)}" class="${isMajor(v) ? 'grid-major' : 'grid-minor'}"/>`);
    }
    for (let k = Math.ceil(zFrom / step); k * step <= zTo && lines.length < 1800; k++) {
      const v = k * step;
      lines.push(`<line x1="0" y1="${r(Y(v))}" x2="${layout.width}" y2="${r(Y(v))}" class="${isMajor(v) ? 'grid-major' : 'grid-minor'}"/>`);
    }
    gridParts.push(`<g class="grid" stroke-width="1" shape-rendering="crispEdges">${lines.join('')}</g>`);
  }

  // Trägerachse
  const angleMarks = [];
  if (resolved.axis.length >= 2) {
    const d = resolved.axis.map((p, i) => `${i ? 'L' : 'M'}${r(X(p.x))},${r(Y(p.z))}`).join(' ');
    shapes.push(`<path class="axis-base" d="${d}" fill="none" stroke="${COLORS.axis}" stroke-width="2.6" stroke-linejoin="miter" stroke-linecap="butt"/>`);
    for (let i = 1; i < resolved.axis.length; i++) {
      const a = resolved.axis[i - 1];
      const b = resolved.axis[i];
      placer.segment(X(a.x), Y(a.z), X(b.x), Y(b.z), 1, 4);
      placer.solid(X(a.x), Y(a.z), X(b.x), Y(b.z), 1.5, true);
      // BeamSmith: gerader Träger ab x = 0; nur sein Ende lässt sich ziehen (Länge), der Träger selbst nicht
      // Neigungswinkel schräger Abschnitte gegen die Waagrechte
      const dxModel = b.x - a.x;
      const dzModel = b.z - a.z;
      if (options.showAngles !== false && Math.abs(dxModel) > 1e-9 && Math.abs(dzModel) > 1e-9) {
        const px = X(a.x);
        const py = Y(a.z);
        const a0 = dxModel > 0 ? 0 : Math.PI;
        const a1 = Math.atan2(Y(b.z) - py, X(b.x) - px);
        const radius = 30;
        const sweep = Math.cos(a0) * Math.sin(a1) - Math.sin(a0) * Math.cos(a1) > 0 ? 1 : 0;
        const sx = px + radius * Math.cos(a0);
        const sy = py + radius * Math.sin(a0);
        const ex = px + radius * Math.cos(a1);
        const ey = py + radius * Math.sin(a1);
        shapes.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(px + 46 * Math.cos(a0))}" y2="${r(py)}" stroke="${COLORS.dim}" stroke-width="0.9" stroke-dasharray="3 3"/>`);
        shapes.push(`<path d="M${r(sx)},${r(sy)} A${radius},${radius} 0 0 ${sweep} ${r(ex)},${r(ey)}" fill="none" stroke="${COLORS.pivot}" stroke-width="1.2"/>`);
        placer.box(Math.min(sx, ex) - 2, Math.min(sy, ey) - 2, Math.max(sx, ex) + 2, Math.max(sy, ey) + 2, 1);
        const degrees = (Math.atan2(Math.abs(dzModel), Math.abs(dxModel)) * 180) / Math.PI;
        const mid = (a0 + (a1 < 0 && a0 === Math.PI ? a1 + 2 * Math.PI : a1)) / 2;
        angleMarks.push({ px, py, mid, text: `${degrees.toFixed(1)}°` });
      }
    }
  }

  // Stützen und Hänger zu Lagern neben der Achse
  resolved.supports.forEach((s, i) => {
    if (!isNum(s.x) || Math.abs(s.z - s.axisZ) <= 1e-9) return;
    shapes.push(`<line data-ref="S:${i}" x1="${r(X(s.x))}" y1="${r(Y(s.axisZ))}" x2="${r(X(s.x))}" y2="${r(Y(s.z))}" stroke="${COLORS.member}" stroke-width="3.6" stroke-linecap="butt"/>`);
    placer.segment(X(s.x), Y(s.axisZ), X(s.x), Y(s.z), 1, 4);
    placer.solid(X(s.x), Y(s.axisZ), X(s.x), Y(s.z), 2);
  });
  // Stiele/Konsolen zu Lasten neben der Achse
  resolved.points.forEach((p, i) => {
    if (Math.abs(p.z - p.axisZ) <= 1e-9) return;
    shapes.push(`<g data-ref="L:${p.source ?? i}"><line x1="${r(X(p.x))}" y1="${r(Y(p.axisZ))}" x2="${r(X(p.x))}" y2="${r(Y(p.z))}" stroke="${COLORS.member}" stroke-width="2.4" stroke-linecap="butt"/>`
      + `<circle cx="${r(X(p.x))}" cy="${r(Y(p.z))}" r="3.5" fill="${COLORS.member}"/></g>`);
    placer.segment(X(p.x), Y(p.axisZ), X(p.x), Y(p.z), 1, 3);
    placer.solid(X(p.x), Y(p.axisZ), X(p.x), Y(p.z), 1.5);
  });

  // Streckenlasten
  const qBlocks = [];
  resolved.qloads.forEach((q, i) => {
    const down = q.dir !== 'up';
    const level = qLevels[i];
    const x1 = X(q.x1);
    const x2 = X(q.x2);
    const zEdge = axisExtremeZ(resolved.axis, q.x1, q.x2, down);
    const yAxis = Y(zEdge);
    const qh = qHeight(q);
    const yNear = down ? yAxis - Q_GAP - level * Q_STEP : yAxis + Q_GAP + level * Q_STEP;
    const yFar = down ? yNear - qh : yNear + qh;
    const yTop = Math.min(yNear, yFar);
    const source = q.source ?? i;
    // Trapez (bzw. Rechteck): Grundlinie an der Achse, obere Kante von Höhe h1 nach h2; Pfeile so lang wie q dort
    const [h1, h2] = qEnds(q);
    const dirSign = down ? -1 : 1;
    const farAt = (t) => yNear + dirSign * (h1 + (h2 - h1) * t);
    // unsichtbare Trefferfläche über das ganze Rechteck, damit auch die flache Seite eines Dreiecks anklickbar bleibt
    shapes.push(`<g class="drag" data-drag="q:${source}" data-ref="L:${source}"><rect x="${r(x1)}" y="${r(yTop)}" width="${r(x2 - x1)}" height="${r(qh)}" fill="transparent"/>`
      + `<polygon points="${r(x1)},${r(yNear)} ${r(x1)},${r(farAt(0))} ${r(x2)},${r(farAt(1))} ${r(x2)},${r(yNear)}" fill="${COLORS.qFill}" stroke="${COLORS.q}" stroke-width="1" stroke-linejoin="miter"/>`);
    const count = Math.max(2, Math.round((x2 - x1) / 34));
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const x = x1 + (x2 - x1) * t;
      // zu kurze Pfeile (spitzes Ende eines Dreiecks) weglassen, die Spitze braucht Platz
      if (Math.abs(farAt(t) - yNear) >= 6.5) shapes.push(arrowSvg(x, farAt(t), x, yNear, COLORS.q, 1, 5.5));
    }
    shapes.push('</g>');
    // Griffe an beiden Enden: unsichtbar, beim Überfahren oder Anwählen der Streckenlast sichtbar
    const grip = (kind, x) => `<g class="drag edge" data-drag="${kind}:${source}" data-ref="L:${source}">`
      + `<rect x="${r(x - 6)}" y="${r(yTop - 3)}" width="12" height="${r(qh + 6)}" fill="transparent"/>`
      + `<rect class="grip" x="${r(x - 3.5)}" y="${r(yTop + qh / 2 - 8)}" width="7" height="16" rx="2.5"/></g>`;
    handles.push(grip('q1', x1), grip('q2', x2));
    placer.box(x1, yTop, x2, yTop + qh, 1.5, 4);
    qBlocks.push({ q, x1, x2, yTop, down, h: qh });
  });

  // Einzellasten (Pfeile)
  const pointArrows = [];
  resolved.points.forEach((p, i) => {
    const x = X(p.x);
    const y = Y(p.z);
    const source = p.source ?? i;
    let tail;
    let tip;
    if (p.dir === 'down' || p.dir === 'up') {
      const clearance = pointClearance(p);
      const sign = p.dir === 'down' ? -1 : 1;
      tip = { x, y: y + sign * (3 + clearance) };
      tail = { x, y: tip.y + sign * forceLength(p.value, ARROW) };
    } else {
      const toRight = p.dir === 'right';
      tip = { x: toRight ? x - 4 : x + 4, y };
      const hLength = forceLength(p.value, H_ARROW);
      tail = { x: toRight ? x - hLength : x + hLength, y };
    }
    shapes.push(`<g class="drag" data-drag="F:${source}" data-ref="L:${source}">${arrowSvg(tail.x, tail.y, tip.x, tip.y, COLORS.load, 1.6, 9.5)}<line x1="${r(tail.x)}" y1="${r(tail.y)}" x2="${r(tip.x)}" y2="${r(tip.y)}" stroke="transparent" stroke-width="14"/></g>`);
    placer.segment(tail.x, tail.y, tip.x, tip.y, 1, 3);
    pointArrows.push({ p, tail, tip });
  });

  // Lager
  const supportGeometry = [];
  resolved.supports.forEach((s, i) => {
    if (!isNum(s.x)) return;
    const x = X(s.x);
    const y = Y(s.z);
    const hanging = s.z > s.axisZ + 1e-9;
    const dirSign = hanging ? -1 : 1;
    if (s.type === 'einspannung') {
      // Einspannung: Wand quer zur Achse, schraffiert auf der Aussenseite (links am Anfang, rechts am Ende)
      const outer = Math.abs(s.x - layout.xmin) < 1e-6 ? -1 : 1;
      const parts = [`<line x1="${r(x)}" y1="${r(y - 22)}" x2="${r(x)}" y2="${r(y + 22)}" stroke="${COLORS.axis}" stroke-width="1.8" shape-rendering="crispEdges"/>`];
      for (let k = -3; k <= 3; k++) {
        const hy = y + k * 6.5;
        parts.push(`<line x1="${r(x)}" y1="${r(hy + 3)}" x2="${r(x + outer * 7)}" y2="${r(hy - 3)}" stroke="${COLORS.member}" stroke-width="1.1"/>`);
      }
      if (pivotName === s.name) parts.push(`<circle cx="${r(x)}" cy="${r(y)}" r="5" fill="#ffffff" stroke="${COLORS.pivot}" stroke-width="2"/>`);
      parts.push(`<rect x="${r(outer < 0 ? x - 12 : x - 6)}" y="${r(y - 24)}" width="18" height="48" fill="transparent"/>`);
      shapes.push(`<g class="drag" data-drag="S:${i}" data-ref="S:${i}">${parts.join('')}</g>`);
      placer.box(outer < 0 ? x - 10 : x - 2, y - 24, outer < 0 ? x + 2 : x + 10, y + 24, 1, 1);
      // Wand und Schraffur: keine Schrift darauf (placer.solid)
      placer.solid(x, y - 22, x, y + 22);
      placer.solidArea(x, y - 22.5, x + outer * 7, y + 22.5);
      supportGeometry.push({ s, index: i, x, y, hanging: false, dirSign: 1, clamp: true, outer });
      return;
    }
    const groundY = y + dirSign * (s.type === 'rolle' ? 28 : 22);
    const parts = [];
    // Nur die beiden Seiten des Dreiecks: Die Grundseite liegt immer auf einer waagrechten Linie (Boden bzw.
    // Rollenlinie), und die wird pixelgenau (crispEdges) gezeichnet, sonst verschmiert sie über zwei Pixelreihen.
    const baseY = y + dirSign * 22;
    parts.push(`<path d="M${r(x - 13)},${r(baseY)} L${r(x)},${r(y)} L${r(x + 13)},${r(baseY)}" fill="#ffffff" stroke="${COLORS.axis}" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="butt"/>`);
    if (s.type === 'rolle') {
      parts.push(`<line x1="${r(x - 15)}" y1="${r(baseY)}" x2="${r(x + 15)}" y2="${r(baseY)}" stroke="${COLORS.axis}" stroke-width="1.5" shape-rendering="crispEdges"/>`);
    }
    parts.push(`<line x1="${r(x - 19)}" y1="${r(groundY)}" x2="${r(x + 19)}" y2="${r(groundY)}" stroke="${COLORS.axis}" stroke-width="1.5" shape-rendering="crispEdges"/>`);
    for (let k = -3; k <= 2; k++) {
      const hx = x + k * 6.5;
      parts.push(`<line x1="${r(hx)}" y1="${r(groundY)}" x2="${r(hx + 6)}" y2="${r(groundY + dirSign * 6)}" stroke="${COLORS.member}" stroke-width="1.1"/>`);
    }
    if (pivotName === s.name) parts.push(`<circle cx="${r(x)}" cy="${r(y)}" r="5" fill="#ffffff" stroke="${COLORS.pivot}" stroke-width="2"/>`);
    parts.push(`<rect x="${r(x - 20)}" y="${r(Math.min(y, groundY + dirSign * 6))}" width="40" height="${r(Math.abs(groundY + dirSign * 6 - y))}" fill="transparent"/>`);
    shapes.push(`<g class="drag" data-drag="S:${i}" data-ref="S:${i}">${parts.join('')}</g>`);
    placer.box(x - 20, y, x + 20, groundY + dirSign * 7, 1, 1);
    // Dreieck, Rollen- und Bodenlinie, Schraffur: keine Schrift darauf (placer.solid)
    placer.solid(x - 13, baseY, x, y);
    placer.solid(x, y, x + 13, baseY);
    if (s.type === 'rolle') placer.solid(x - 15, baseY, x + 15, baseY);
    placer.solid(x - 19.5, groundY, x + 19.5, groundY);
    placer.solidArea(x - 19.5, groundY, x + 19.5, groundY + dirSign * 6);
    supportGeometry.push({ s, index: i, x, y, hanging, dirSign });
  });

  // Auflagerreaktionen als Stapel unter dem Lager: Vertikal- und Horizontalkomponente
  // gehen vom selben Punkt aus (Ecke), die Horizontalkomponente zur Aussenseite.
  const reactionArrows = [];
  if (reactions) {
    const xsOfSupports = resolved.supports.filter((s) => isNum(s.x)).map((s) => s.x);
    const leftMost = Math.min(...xsOfSupports);
    for (const geometry of supportGeometry) {
      const { s, index, x, y, hanging, dirSign } = geometry;
      const ref = `S:${index}`;
      const rx = reactions.find((item) => item.name === s.name);
      if (!rx) continue;
      const corner = y + dirSign * supportBase(s);
      const outerSide = Math.abs(s.x - leftMost) < 1e-9 && xsOfSupports.length > 1 ? -1 : 1;
      const hasZ = Math.abs(rx.Rz) > 1e-9;
      const hasX = rx.hasRx && Math.abs(rx.Rx) > 1e-9;
      if (hasZ) {
        // positiv = nach oben; der Pfeil zeigt in die tatsächliche Richtung
        const towardSupport = (rx.Rz > 0) !== hanging;
        const far = corner + dirSign * forceLength(rx.Rz, REACTION, reactionMax);
        const tail = towardSupport ? far : corner;
        const tip = towardSupport ? corner : far;
        shapes.push(`<g data-ref="${ref}">${arrowSvg(x, tail, x, tip, COLORS.reaction, 1.9, 10)}</g>`);
        placer.segment(x, tail, x, tip, 1, 3);
        reactionArrows.push({ kind: 'z', rx, ref, x, y1: corner, y2: far, dirSign, outerSide });
      }
      if (geometry.clamp && rx.hasM && Math.abs(rx.M) > 1e-9) {
        // Einspannmoment als Bogenpfeil um den Lagerpunkt, auf der Aussenseite (im Uhrzeigersinn positiv)
        const radius = 30;
        const outerAngle = geometry.outer < 0 ? Math.PI : 0;
        const span = (65 * Math.PI) / 180;
        const cw = rx.M > 0;
        // im Bild nimmt der Winkel im Uhrzeigersinn zu (y nach unten)
        const a0 = cw ? outerAngle - span : outerAngle + span;
        const a1 = cw ? outerAngle + span : outerAngle - span;
        const p0 = { x: x + radius * Math.cos(a0), y: y + radius * Math.sin(a0) };
        const p1 = { x: x + radius * Math.cos(a1), y: y + radius * Math.sin(a1) };
        const sweep = cw ? 1 : 0;
        const tangent = a1 + (cw ? Math.PI / 2 : -Math.PI / 2);
        // Bogen endet am Fuss der Spitze (auf dem Kreis)
        const backAngle = a1 - (cw ? 1 : -1) * (9.5 / radius);
        const headBack = { x: x + radius * Math.cos(backAngle), y: y + radius * Math.sin(backAngle) };
        shapes.push(`<g data-ref="${ref}"><path d="M${r(p0.x)},${r(p0.y)} A${radius},${radius} 0 0 ${sweep} ${r(headBack.x)},${r(headBack.y)}" fill="none" stroke="${COLORS.reaction}" stroke-width="1.9"/>`
          + `<path d="${arrowHeadPath(p1.x, p1.y, tangent, 10)}" fill="${COLORS.reaction}" stroke="${COLORS.reaction}" stroke-width="0.5"/></g>`);
        placer.box(Math.min(p0.x, p1.x, x + geometry.outer * radius) - 3, y - radius - 3, Math.max(p0.x, p1.x, x + geometry.outer * radius) + 3, y + radius + 3, 3, 2);
        reactionArrows.push({ kind: 'm', rx, ref, x, y, outer: geometry.outer, radius });
      }
      if (hasX) {
        // auf Höhe der Ecke, wenn es keine Vertikalkomponente gibt, sonst gleich daneben
        const yh = hasZ ? corner + dirSign * 6 : corner;
        const outerX = x + outerSide * forceLength(rx.Rx, 66, reactionMax);
        const pointsOutward = (rx.Rx > 0) === (outerSide > 0);
        const tail = pointsOutward ? x : outerX;
        const tip = pointsOutward ? outerX : x;
        shapes.push(`<g data-ref="${ref}">${arrowSvg(tail, yh, tip, yh, COLORS.reaction, 1.9, 10)}</g>`);
        placer.segment(tail, yh, tip, yh, 1, 3);
        reactionArrows.push({ kind: 'x', rx, ref, x1: Math.min(tail, tip), x2: Math.max(tail, tip), y: yh, dirSign, outerSide });
      }
    }
  }

  // Griffe am gewählten Stab (Stütze, Hänger, Stiel, Achsabschnitt):
  // Endgriff (Quadrat) = Stablänge bzw. Knoten verschieben, Mittelgriff (Kreis) = ganzen Stab verschieben.
  const chosen = new Set(Array.isArray(options.focus) ? options.focus : []);
  const orientOf = (ddx, ddy) => (Math.abs(ddy) < Math.abs(ddx) * 0.25 ? 'ew' : Math.abs(ddx) < Math.abs(ddy) * 0.25 ? 'ns' : 'free');
  const gripNode = (x, y, key, ref, orient) => `<rect class="grip-node ${orient} drag" data-drag="${key}" data-ref="${ref}" x="${r(x - 5)}" y="${r(y - 5)}" width="10" height="10" rx="2"/>`;
  const gripMid = (x, y, key, ref) => `<circle class="grip-mid drag" data-drag="${key}" data-ref="${ref}" cx="${r(x)}" cy="${r(y)}" r="5.5"/>`;
  const vertexOrient = new Map();
  for (let i = 1; i < resolved.axis.length; i++) {
    const a = resolved.axis[i - 1];
    const b = resolved.axis[i];
    if (!chosen.has(`A:${a.source}`)) continue;
    const orient = orientOf(X(b.x) - X(a.x), Y(b.z) - Y(a.z));
    vertexOrient.set(a.source, orient);
    vertexOrient.set(b.source, orient);
    handles.push(gripMid((X(a.x) + X(b.x)) / 2, (Y(a.z) + Y(b.z)) / 2, `Am:${a.source}:${b.source}`, `A:${a.source}`));
  }
  resolved.supports.forEach((s, i) => {
    if (!chosen.has(`S:${i}`) || !isNum(s.x)) return;
    handles.push(gripNode(X(s.x), Y(s.z), `Sn:${i}`, `S:${i}`, 'ns'));
    if (Math.abs(s.z - s.axisZ) > 1e-9) handles.push(gripMid(X(s.x), (Y(s.z) + Y(s.axisZ)) / 2, `Sm:${i}`, `S:${i}`));
  });
  resolved.points.forEach((p) => {
    const ref = `L:${p.source}`;
    if (!chosen.has(ref)) return;
    const stiel = Math.abs(p.z - p.axisZ) > 1e-9;
    if (stiel || p.horizontal) handles.push(gripNode(X(p.x), Y(p.z), `Fn:${p.source}`, ref, 'ns'));
    if (stiel) handles.push(gripMid(X(p.x), (Y(p.z) + Y(p.axisZ)) / 2, `Fm:${p.source}`, ref));
  });

  // Ziehpunkt am Trägerende (Länge); der Trägeranfang liegt fest bei x = 0
  resolved.axis.forEach((p, i) => {
    const source = p.source ?? i;
    if (source === 0) return;
    handles.push(`<circle class="drag vertex ew" data-drag="P:${source}" data-ref="P:${source}" cx="${r(X(p.x))}" cy="${r(Y(p.z))}" r="7"><title>${t('Trägerende ziehen: Länge ändern')}</title></circle>`);
  });

  const dimTexts = [];
  // Masshilfslinien [x1, y1, x2, y2], gezeichnet nach allen Beschriftungen (mit Aussparungen, placer.cut)
  const extLines = [];
  // Bauplan-Stil (dimension.js, überall gleich): Masshilfslinien vom Bauteil (mit Abstand) bis über die
  // Masslinie, kräftige Schrägstriche, Masslinie überstehend, Masszahl über der Linie.
  const DIM_GAP = DIM_STYLE.gap;
  const DIM_OVER = DIM_STYLE.lineOver;
  const EXT_OVER = DIM_STYLE.extOver;
  const tick = (x, y, vertical = false) => dimSlash(x, y, vertical);
  const extension = (x1, y1, x2, y2) => extLine(x1, y1, x2, y2);
  // Unterkante dessen, was an der Stelle x gezeichnet ist: Achse, Lager samt Reaktionspfeil,
  // Lastpfeile, Lastblöcke. Dort beginnt die Masshilfslinie.
  const lowestAt = (xm) => {
    const px = X(xm);
    const near = (v) => Math.abs(v - px) < 1.5;
    let y = null;
    const take = (v) => { if (Number.isFinite(v) && (y === null || v > y)) y = v; };
    const az = axisZAt(resolved.axis, xm);
    if (isNum(az)) take(Y(az) + 2);
    for (const g of supportGeometry) if (near(g.x)) take(g.hanging ? g.y + 2 : g.y + (g.s.type === 'rolle' ? 34 : 28));
    for (const a of reactionArrows) {
      if (a.kind === 'z' && near(a.x)) take(Math.max(a.y1, a.y2));
      if (a.kind === 'x' && (near(a.x1) || near(a.x2))) take(a.y + 2);
    }
    for (const a of pointArrows) if (near(a.tip.x) || near(a.tail.x)) take(Math.max(a.tail.y, a.tip.y));
    for (const q of qBlocks) if (near(q.x1) || near(q.x2)) take(q.yTop + q.h);
    return y;
  };
  if (dimXs.length >= 2) {
    const a = X(dimXs[0]);
    const b = X(dimXs[dimXs.length - 1]);
    // Gesamtmass nur, wenn die Kette aus mehreren Stücken besteht (sonst stünde dasselbe Mass zweimal da)
    const withTotal = dimXs.length > 2;
    const totalY = dimY + chainGap;
    shapes.push(dimLine(a - DIM_OVER, dimY, b + DIM_OVER, dimY));
    placer.segment(a, dimY, b, dimY, 1, 2);
    dimXs.forEach((xm, i) => {
      const px = X(xm);
      const low = lowestAt(xm);
      const outer = withTotal && (i === 0 || i === dimXs.length - 1);
      const from = low === null ? dimY - 12 : Math.min(low + DIM_GAP, dimY - 6);
      // gezeichnet erst nach den Beschriftungen (extLines): dort, wo eine Schrift auf ihr läge, setzt sie aus
      extLines.push([px, from, px, (outer ? totalY : dimY) + EXT_OVER]);
      // Rand 3: Beschriftungen halten Abstand und kleben nicht an der Linie (Lagername „B“, ZA-15)
      placer.segment(px, from, px, dimY, 0.4, 3);
      shapes.push(tick(px, dimY));
    });
    // Zahlen der Teilmasse an der vorher bestimmten Stelle (dimPieces): über ihrem Stück, am Kettenende aussen oder
    // versetzt eine bzw. mehrere Zeilen höher; fest, kein Ausweichen unter die Kettenlinie
    for (const { i, text, size, spot } of dimPieces) {
      // Blaue Masse (Auswahl) sind anklickbar: Enden und Werte stehen als data-Attribute dabei
      const attrs = focused && !paper
        ? ` data-dim="x" data-a="${ownerAt(xOwners, dimXs[i - 1])}" data-b="${ownerAt(xOwners, dimXs[i])}" data-va="${dimXs[i - 1]}" data-vb="${dimXs[i]}"`
        : '';
      const y = dimY - DIM_STYLE.textGap - spot.row * dimRowStep;
      dimTexts.push({ x: spot.x, y, anchor: spot.anchor, text, size, color: focused ? dimColor : null, attrs });
    }
    if (withTotal) {
      shapes.push(dimLine(a - DIM_OVER, totalY, b + DIM_OVER, totalY));
      for (const x of [a, b]) shapes.push(tick(x, totalY));
      dimTexts.push({ x: (a + b) / 2, y: totalY - DIM_STYLE.textGap, text: dimText(dimXs[dimXs.length - 1] - dimXs[0]), size: DIM_STYLE.size });
    }
  }

  for (const t of dimTexts) {
    // Masse der Auswahl blau und fett
    const candidates = t.candidates || [{ x: t.x, y: t.y, anchor: t.anchor || 'middle' }];
    labels.push(placer.place(t.text, candidates, { size: t.color ? t.size + 0.5 : t.size, color: t.color || DIM_STYLE.text, weight: t.color ? 700 : undefined, attrs: `${t.attrs || ''}${t.color ? '' : ' class="dim-text"'}`, fixed: true }));
  }

  // ---------- Beschriftungen ----------

  // Neigungswinkel
  for (const m of angleMarks) {
    const candidates = [44, 56, 70].map((radius) => ({ x: m.px + radius * Math.cos(m.mid), y: m.py + radius * Math.sin(m.mid) + 4 }));
    labels.push(placer.place(m.text, candidates, { size: 11.5, color: COLORS.pivot, weight: 600 }));
  }

  // Lagernamen: Jeder Name bleibt bei seinem Lager (Abnahme 1, Fund 2: bei engen oder vielen Lagern stand „C“ am Pfeil
  // von B_z, Namen schwebten über dem Lastblock, die Folge lautete „A C B D … I H“). Seine Mitte liegt zwischen den
  // Mitten zu den Nachbarlagern (so näher bei ihm als bei jedem anderen, und die Reihenfolge bleibt), auf der Seite des
  // Trägers höchstens gut eine Schriftzeile vom Lagerpunkt, auf der Seite des Symbols höchstens gut zwei Zeilen von
  // dessen Ende (neben dem Pfeil der Lagerkraft; options.within).
  const nameSize = 14 * fs;
  const byX = supportGeometry.filter((g) => isNum(g.x)).sort((a, b) => a.x - b.x);
  const nameCell = (g) => {
    const k = byX.indexOf(g);
    const prev = byX[k - 1];
    const next = byX[k + 1];
    const open = Math.max(50, 30 + 1.2 * nameSize);
    return {
      left: Math.max(g.x - open, prev ? (prev.x + g.x) / 2 + Math.min(2, (g.x - prev.x) / 4) : -Infinity),
      right: Math.min(g.x + open, next ? (g.x + next.x) / 2 - Math.min(2, (next.x - g.x) / 4) : Infinity),
    };
  };
  // Weitere Durchgänge (firstNames, siehe Ende): Namen, die im ersten keinen freien Platz bei ihrem Lager fanden, kommen
  // vor den Lagerkräften an die Reihe – sie brauchen die wenigen Stellen beim Lager, die Werte können ausweichen oder
  // stehen nur mit Namen. Ist auch dann keine Stelle frei (Feld schmaler als der Name, wenn drei und mehr Lager dicht
  // beieinander stehen), steht der Name weiter unter (bzw. über) dem Symbol, über seinem Lager, mit einer Führungslinie.
  // Nur bei einem nahen Nachbarn (der Name hat nicht wie sonst links und rechts neben dem Symbol Platz) lohnt ein weiterer
  // Durchgang; bei weit stehenden Lagern (sehr viele Lasten) bliebe er ohne Nutzen und kostete Zeit.
  const crowded = (g) => {
    const k = byX.indexOf(g);
    const room = 2 * (24 + textWidth(g.s.name, nameSize, 700) + 6) + 4;
    return (k > 0 && g.x - byX[k - 1].x < room) || (k < byX.length - 1 && byX[k + 1].x - g.x < room);
  };
  const forcedNames = new Set();
  const placeName = (g) => {
    const { s, index, x, y, dirSign, clamp } = g;
    const { left: cellLeft, right: cellRight } = nameCell(g);
    const base = y + dirSign * 16 * fs + 5;
    // Ende des Symbols: Schraffur unter bzw. über dem Lagerpunkt, bei der Einspannung die Wand
    const symbolEnd = clamp ? y + 24 : y + dirSign * (s.type === 'rolle' ? 34 : 28);
    const top = Math.min(clamp ? y - 24 : y, symbolEnd);
    const bottom = Math.max(y, symbolEnd);
    // unter (bzw. über) dem Symbol neben dem Pfeil der Lagerkraft – wo die Nachbarn zu nahe stehen für einen Platz daneben
    const beyond = dirSign > 0 ? symbolEnd + 3 + 0.92 * nameSize : symbolEnd - 3 - 0.3 * nameSize;
    const near = { x1: cellLeft, x2: cellRight, y1: top - (dirSign > 0 ? 1.3 : 2.4) * nameSize - 6, y2: bottom + (dirSign > 0 ? 2.4 : 1.3) * nameSize + 6 };
    // Rückfall: senkrecht unter (bzw. über) dem Lager, hinter dem Ende des Pfeils der Lagerkraft, mit Führungslinie zum
    // Symbol
    const arrow = reactionArrows.find((a) => a.kind === 'z' && a.ref === `S:${index}`);
    const arrowEnd = arrow ? (dirSign > 0 ? Math.max(arrow.y1, arrow.y2) : Math.min(arrow.y1, arrow.y2)) : symbolEnd;
    const below = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x, y: dirSign > 0 ? arrowEnd + 6 + 0.92 * nameSize + k * 0.5 * nameSize : arrowEnd - 6 - 0.3 * nameSize - k * 0.5 * nameSize, anchor: 'middle' }));
    const far = dirSign > 0 ? { ...near, y2: Math.max(bottom, arrowEnd) + 6 * nameSize } : { ...near, y1: Math.min(top, arrowEnd) - 6 * nameSize };
    labels.push(placer.place(s.name, [
      { x: x - 24, y: base, anchor: 'end' },
      { x: x + 24, y: base, anchor: 'start' },
      { x: x - 12, y: y - dirSign * 10 * fs, anchor: 'end' },
      { x: x + 12, y: y - dirSign * 10 * fs, anchor: 'start' },
      { x: x - 24, y: base + dirSign * 18 * fs, anchor: 'end' },
      // zuletzt mittig auf der anderen Seite des Trägers, über dem Lagerpunkt
      { x, y: y - dirSign * 12 * fs, anchor: 'middle' },
    ], { size: 14, weight: 700, ref: `S:${index}`, nudge: { dx: 0, dy: 28 }, more: [
      { x: x + 24, y: base + dirSign * 18 * fs, anchor: 'start' },
      { x: x + 5, y: beyond, anchor: 'start' },
      { x: x - 5, y: beyond, anchor: 'end' },
    ], within: near, fallback: firstNames ? { within: far, leader: { x, y: symbolEnd }, candidates: below } : null }));
    if (placer.lastBlocked() && crowded(g)) forcedNames.add(index);
  };
  if (firstNames) for (const g of supportGeometry) if (firstNames.has(g.index)) placeName(g);

  // Reaktionen: Horizontalkomponente zuerst (neben ihrem Pfeil), dann die Vertikalkomponente
  // auf der Innenseite des senkrechten Pfeils, so bleibt der Stapel am Lager kompakt.
  const reactionSize = { size: 12, color: COLORS.reaction, weight: 600 };
  for (const a of reactionArrows.filter((item) => item.kind === 'x')) {
    const content = `${a.rx.name}_x = ${label(Math.abs(a.rx.Rx), decimals)} kN${cmText(a.rx.Rx)}`;
    const midX = (a.x1 + a.x2) / 2;
    const outerEnd = a.outerSide > 0 ? a.x2 : a.x1;
    // bündig neben dem senkrechten Reaktionspfeil am Lager, damit die Zahl ihn nicht überdeckt
    const besideShaft = a.outerSide > 0 ? { x: a.x1 + 6, anchor: 'start' } : { x: a.x2 - 6, anchor: 'end' };
    const below = a.y + a.dirSign * 16 * fs + (a.dirSign < 0 ? 9 * fs : 0);
    const above = a.y - a.dirSign * 7 * fs + (a.dirSign < 0 ? 9 * fs : 0);
    const further = a.y + a.dirSign * 32 * fs + (a.dirSign < 0 ? 9 * fs : 0);
    labels.push(placer.place(content, [
      { x: midX, y: below },
      { ...besideShaft, y: below },
      { x: outerEnd + a.outerSide * 6, y: a.y + 4 * fs, anchor: a.outerSide > 0 ? 'start' : 'end' },
      { x: midX, y: above },
      { ...besideShaft, y: above },
      { x: midX, y: further },
      { ...besideShaft, y: further },
    ], { ...reactionSize, ref: a.ref, short: `${a.rx.name}_x`, leader: { x: midX, y: a.y } }));
  }
  // Vertikalkomponente vor dem Einspannmoment: Ihr Wert steht dann direkt an ihrem Pfeil, und das Moment kann ihn
  // nicht mehr verdrängen (ZA-5: „M_A = …“ stand am Pfeil von A_z und las sich als dessen Wert).
  for (const a of reactionArrows.filter((item) => item.kind === 'z')) {
    const content = `${a.rx.name}_z = ${label(Math.abs(a.rx.Rz), decimals)} kN${cmText(a.rx.Rz)}`;
    const mid = (a.y1 + a.y2) / 2 + 4 * fs;
    const end = a.y2 + a.dirSign * 16 * fs + (a.dirSign < 0 ? 8 * fs : 0);
    const inner = -a.outerSide;
    const toInner = inner > 0 ? 'start' : 'end';
    const toOuter = inner > 0 ? 'end' : 'start';
    // weitere Stellen (ZA-5, ZB-10): unter dem Pfeilende zur Innen- bzw. Aussenseite hin, neben dem Pfeil höher
    // oder tiefer – erst wenn keine frei ist, steht nur der Name
    labels.push(placer.place(content, [
      { x: a.x + inner * 8, y: mid, anchor: toInner },
      { x: a.x - inner * 8, y: mid + 12 * fs, anchor: toOuter },
      { x: a.x, y: end, anchor: 'middle' },
      { x: a.x + inner * 8, y: a.y2, anchor: toInner },
      { x: a.x - inner * 6, y: end, anchor: toInner },
      { x: a.x + inner * 6, y: end, anchor: toOuter },
      { x: a.x + inner * 8, y: mid - 12 * fs, anchor: toInner },
      { x: a.x + inner * 8, y: mid + 12 * fs, anchor: toInner },
      { x: a.x - inner * 8, y: mid, anchor: toOuter },
      // Führungslinie zur Mitte oder zu einem Ende des Pfeils, je nachdem, was näher liegt
    ], { ...reactionSize, ref: a.ref, short: `${a.rx.name}_z`, leader: [{ x: a.x, y: (a.y1 + a.y2) / 2 }, { x: a.x, y: a.y1 }, { x: a.x, y: a.y2 }] }));
  }
  // Einspannmoment: zuerst aussen über dem Bogenpfeil (frei von der Lagerkraft darunter; ZA-16, ZB-12: unter dem
  // Bogen stiess „kNm“ an den Pfeil von A_z), dann aussen daneben, über bzw. unter dem Träger an der Wand (am Handy,
  // wo aussen kein Platz ist; unten auf Höhe der Bogenspitze, über dem Pfeil der Lagerkraft), zuletzt unter dem Bogen.
  // Nicht mehr neben dem Schaft der Lagerkraft: dort las sich das Moment als deren Wert (ZA-5).
  for (const a of reactionArrows.filter((item) => item.kind === 'm')) {
    const content = `M_${a.rx.name} = ${label(Math.abs(a.rx.M), decimals)} kNm`;
    const side = a.outer;
    const anchor = side < 0 ? 'end' : 'start';
    const inward = side < 0 ? 'start' : 'end';
    // Grundlinie so hoch, dass die Schrift den Bogen (samt Rand) nicht berührt
    const overArc = a.y - a.radius - 6 - 3.6 * fs;
    // Endpunkte des Bogens (65° beidseits der Aussenseite): die Führungslinie geht zum nächstgelegenen
    const tipDx = side * a.radius * Math.cos((65 * Math.PI) / 180);
    const tipDy = a.radius * Math.sin((65 * Math.PI) / 180);
    labels.push(placer.place(content, [
      { x: a.x + side * 4, y: overArc, anchor },
      { x: a.x + side * (a.radius + 6), y: a.y + 4 * fs, anchor },
      { x: a.x - side * 4, y: overArc, anchor: inward },
      { x: a.x - side * 6, y: a.y + 5 + 11 * fs, anchor: inward },
      { x: a.x + side * (a.radius + 6), y: a.y - a.radius + 4 * fs, anchor },
      { x: a.x + side * 8, y: a.y + a.radius + 16 * fs, anchor },
      { x: a.x + side * (a.radius + 6), y: a.y + a.radius + 6 * fs, anchor },
      { x: a.x + side * 8, y: a.y + a.radius + 32 * fs, anchor },
    ], { ...reactionSize, ref: a.ref, short: `M_${a.rx.name}`, leader: [{ x: a.x + side * a.radius, y: a.y }, { x: a.x + tipDx, y: a.y - tipDy }, { x: a.x + tipDx, y: a.y + tipDy }] }));
  }

  // Lagernamen nach den Lagerkräften (sie haben mehr Ausweichstellen). Senkrechte Abstände wachsen mit der Schrift,
  // sonst stösst der Name am Handy an den Träger; liegt er auf einer fremden Masshilfslinie, rückt er in der Nähe an
  // eine freie Stelle (ZA-15). Im zweiten Durchgang stehen manche schon (firstNames).
  for (const g of supportGeometry) if (!firstNames || !firstNames.has(g.index)) placeName(g);

  // Streckenlasten
  for (const b of qBlocks) {
    // Trapezlast: Wert am Anfang … Wert am Ende
    const content = b.q.trapez
      ? `${indexName(b.q.label)} = ${label(b.q.value, decimals)} … ${label(b.q.value2, decimals)} kN/m`
      : `${indexName(b.q.label)} = ${label(b.q.value, decimals)} kN/m`;
    const center = (b.x1 + b.x2) / 2;
    // Grundlinie mit Abstand zur Lastkante: die Schrift (samt Unterlänge und Index) liegt frei über dem Block, so
    // bleibt die Mitte frei und die Beschriftung wandert nicht seitlich neben einen kurzen Block (ZA-11, ZB-4)
    const above = b.yTop - 4.5 - 3.6 * fs;
    const belowY = b.yTop + b.h + 4 + 11 * fs;
    const inside = b.yTop + b.h / 2 + 4 * fs;
    // mehrere Stellen entlang des Blocks, damit die Beschriftung zwischen Lastpfeilen Platz findet
    const along = [0.5, 0.3, 0.7, 0.18, 0.82, 0.4, 0.6].map((f) => b.x1 + (b.x2 - b.x1) * f);
    const rowY = b.down ? above : belowY;
    const outer = [
      ...along.map((x) => ({ x, y: rowY })),
      { x: b.x1, y: rowY, anchor: 'start' },
      { x: b.x2, y: rowY, anchor: 'end' },
      ...along.slice(0, 3).map((x) => ({ x, y: b.down ? above - 16 * fs : belowY + 16 * fs })),
    ];
    labels.push(placer.place(content, [
      ...outer,
      { x: b.x1 - 6, y: inside, anchor: 'end' },
      { x: b.x2 + 6, y: inside, anchor: 'start' },
      { x: b.x1 + 6, y: inside, anchor: 'start' },
      // Führungslinie zur nächsten Stelle der Lastkante (kurz, läuft nicht quer über Nachbarn)
    ], { size: 12, color: COLORS.q, weight: 500, ref: `L:${b.q.source}`, short: indexName(b.q.label), leader: [center, ...along].map((x) => ({ x, y: b.down ? b.yTop : b.yTop + b.h })) }));
  }

  // Einzellasten
  for (const { p, tail, tip } of pointArrows) {
    const content = `${indexName(p.label)} = ${label(p.value, decimals)} kN${cmText(p.value)}`;
    let candidates;
    if (p.dir === 'down') {
      candidates = [
        { x: tail.x, y: tail.y - 6 * fs },
        { x: tail.x + 6, y: tail.y + 10 * fs, anchor: 'start' },
        { x: tail.x - 6, y: tail.y + 10 * fs, anchor: 'end' },
        { x: tail.x + 6, y: tail.y + 26 * fs, anchor: 'start' },
        { x: tail.x - 6, y: tail.y + 26 * fs, anchor: 'end' },
        { x: tail.x, y: tail.y - 22 * fs },
        { x: tail.x + 6, y: tail.y - 6 * fs, anchor: 'start' },
        { x: tail.x - 6, y: tail.y - 6 * fs, anchor: 'end' },
      ];
    } else if (p.dir === 'up') {
      candidates = [
        { x: tail.x, y: tail.y + 15 * fs },
        { x: tail.x + 6, y: tail.y - 2 * fs, anchor: 'start' },
        { x: tail.x - 6, y: tail.y - 2 * fs, anchor: 'end' },
        { x: tail.x + 6, y: tail.y - 18 * fs, anchor: 'start' },
        { x: tail.x - 6, y: tail.y - 18 * fs, anchor: 'end' },
        { x: tail.x, y: tail.y + 31 * fs },
        { x: tail.x + 6, y: tail.y + 15 * fs, anchor: 'start' },
        { x: tail.x - 6, y: tail.y + 15 * fs, anchor: 'end' },
      ];
    } else {
      const midX = (tail.x + tip.x) / 2;
      const left = Math.min(tail.x, tip.x);
      const right = Math.max(tail.x, tip.x);
      const outward = tail.x < tip.x ? { x: tail.x - 6, y: tail.y + 4 * fs, anchor: 'end' } : { x: tail.x + 6, y: tail.y + 4 * fs, anchor: 'start' };
      // Mitte über bzw. unter dem Pfeil, sonst bündig an einem Pfeilende – so weicht die Zahl einem
      // senkrechten Pfeil am selben Punkt aus (z. B. F und H am Trägerende).
      candidates = [
        { x: midX, y: tail.y - 8 * fs },
        { x: left + 4, y: tail.y - 8 * fs, anchor: 'start' },
        { x: right - 4, y: tail.y - 8 * fs, anchor: 'end' },
        { x: midX, y: tail.y + 18 * fs },
        { x: left + 4, y: tail.y + 18 * fs, anchor: 'start' },
        { x: right - 4, y: tail.y + 18 * fs, anchor: 'end' },
        outward,
        { x: midX, y: tail.y - 24 * fs },
        { x: left + 4, y: tail.y - 24 * fs, anchor: 'start' },
        { x: right - 4, y: tail.y - 24 * fs, anchor: 'end' },
        { x: midX, y: tail.y + 34 * fs },
      ];
    }
    // Führungslinie zum Pfeilende oder zur Pfeilmitte, je nachdem, was näher liegt
    const leader = [{ x: tail.x, y: tail.y }, { x: (tail.x + tip.x) / 2, y: (tail.y + tip.y) / 2 }];
    labels.push(placer.place(content, candidates, { size: 12, color: COLORS.load, weight: 500, ref: `L:${p.source}`, short: indexName(p.label), leader }));
  }

  // Höhenmass rechts hinter allen Pfeilen, Lasten und Beschriftungen (deshalb zuletzt)
  const dimZs = [];
  const zOwners = [];
  const addZ = (z, owner) => {
    if (!isNum(z)) return;
    if (!dimZs.some((v) => Math.abs(v - z) < 1e-7)) dimZs.push(z);
    if (owner) zOwners.push({ value: z, owner });
  };
  if (focused) {
    // Lager: Lagerpunkt und Achse (Stützen- bzw. Hängerlänge); Last: Angriffspunkt und Achse (Hebel);
    // Achspunkt: seine Höhe und die der Nachbarpunkte (Stufe, Neigung).
    // Änderbar sind nur Höhen neben der Achse (Lager an Stütze/Hänger, Last an Stiel) und Achspunkte.
    const offAxis = (item) => Math.abs(item.z - item.axisZ) > 1e-9;
    resolved.supports.forEach((s, i) => { if (focus.has(`S:${i}`)) { addZ(s.z, offAxis(s) ? `S:${i}` : ''); addZ(s.axisZ); } });
    resolved.points.forEach((p, i) => { if (isFocused('L', p, i)) { addZ(p.z, offAxis(p) ? `L:${p.source ?? i}` : ''); addZ(p.axisZ); } });
    resolved.axis.forEach((p, i) => {
      if (!isFocused('P', p, i)) return;
      addZ(p.z, `P:${p.source ?? i}`);
      if (!direct.has(`P:${p.source ?? i}`)) return;
      if (resolved.axis[i - 1]) addZ(resolved.axis[i - 1].z);
      if (resolved.axis[i + 1]) addZ(resolved.axis[i + 1].z);
    });
  } else {
    for (const p of resolved.axis) addZ(p.z);
    for (const s of resolved.supports) addZ(s.z);
    for (const p of resolved.points) if (p.horizontal) addZ(p.z);
  }
  dimZs.sort((a, b) => b - a);
  if (dimZs.length >= 2) {
    const zTop = Y(dimZs[0]);
    const zBottom = Y(dimZs[dimZs.length - 1]);
    // Bei einer Auswahl direkt rechts neben das gewählte Element, wenn dort Platz ist, sonst ganz
    // aussen rechts. Die Masszahl steht links der Linie (gedreht), deshalb etwas Abstand zum Bauteil.
    let dx;
    if (focused) {
      const anchors = [];
      resolved.supports.forEach((s, i) => { if (focus.has(`S:${i}`) && isNum(s.x)) anchors.push(X(s.x) + (Math.abs(s.z - s.axisZ) > 1e-9 ? 0 : 20)); });
      resolved.points.forEach((p, i) => { if (isFocused('L', p, i)) anchors.push(X(p.x)); });
      resolved.axis.forEach((p, i) => { if (isFocused('P', p, i)) anchors.push(X(p.x)); });
      if (anchors.length) {
        const right = Math.max(...anchors);
        dx = [right + 26, right + 40, right + 58, right + 80]
          .map((c) => c + (fs - 1) * DIM_STYLE.size)
          .find((c) => c < layout.width - 12 && placer.free(c - 5 - DIM_STYLE.size * fs, zTop + 6, c + 7, zBottom - 6));
      }
    }
    if (dx === undefined) {
      const rightExtent = Math.max(X(layout.xmax) + 20, placer.extentRight(zTop - 12, zBottom + 12));
      dx = Math.min(layout.width - 20, rightExtent + 14 + DIM_STYLE.size * fs);
    }
    // Rechte Kante dessen, was auf der Höhe z gezeichnet ist: dort beginnt die Masshilfslinie
    const rightmostAt = (zm) => {
      let x = null;
      const take = (v) => { if (Number.isFinite(v) && (x === null || v > x)) x = v; };
      const same = (v) => Math.abs(v - zm) < 1e-7;
      for (const p of resolved.axis) if (same(p.z)) take(X(p.x));
      for (const g of supportGeometry) {
        if (same(g.s.z)) take(g.x + 20);
        if (same(g.s.axisZ)) take(g.x);
      }
      for (const a of pointArrows) {
        if (same(a.p.z)) take(Math.max(a.tail.x, a.tip.x));
        if (same(a.p.axisZ)) take(a.tip.x);
      }
      return x;
    };
    shapes.push(dimLine(dx, zTop - DIM_OVER, dx, zBottom + DIM_OVER));
    placer.segment(dx, zTop, dx, zBottom, 1, 2);
    for (const z of dimZs) {
      const right = rightmostAt(z);
      const from = right === null ? dx - 12 : Math.min(right + DIM_GAP, dx - 6);
      extLines.push([from, Y(z), dx + EXT_OVER, Y(z)]);
      shapes.push(tick(dx, Y(z), true));
      // Masshilfslinie für die Platzierung der Masszahlen merken (nichts darf sie überdecken)
      placer.segment(from, Y(z), dx + EXT_OVER, Y(z), 1, 1);
    }
    const shortDims = [];
    for (let i = 1; i < dimZs.length; i++) {
      const ya = Y(dimZs[i - 1]);
      const yb = Y(dimZs[i]);
      const tx = dx - DIM_STYLE.textGap;
      const ty = (ya + yb) / 2;
      const editAttrs = (focused && !paper
        ? ` data-dim="z" data-a="${ownerAt(zOwners, dimZs[i - 1])}" data-b="${ownerAt(zOwners, dimZs[i])}" data-va="${dimZs[i - 1]}" data-vb="${dimZs[i]}"`
        : '') + dimClass;
      const content = dimText(dimZs[i - 1] - dimZs[i]);
      const size = focused ? DIM_STYLE.size + 0.5 : DIM_STYLE.size;
      const weight = focused ? 700 : undefined;
      // Schrift wie die übrigen Masszahlen mit dem Schriftfaktor (ZA-8: am Handy sonst 8.8 px)
      const shown = size * fs;
      const half = textWidth(content, shown, weight) / 2 + 2;
      if (yb - ya < Math.max(26, 2 * half + 4)) {
        shortDims.push({ ya, yb, ty, content, size, weight, editAttrs });
        continue;
      }
      // gedrehte Zahl belegt einen schmalen, hohen Streifen links der Masslinie; ist dort schon eine
      // Beschriftung, rechts der Linie; ist beides belegt, waagrecht mit Ausweichen (wie kurze Masse)
      const sides = [tx, dx + DIM_STYLE.textGap + shown].map((x) => ({ x, box: [x - shown, ty - half, x + 2, ty + half] }));
      const side = sides.find((sd) => placer.free(...sd.box));
      if (!side) {
        shortDims.push({ ya, yb, ty, content, size, weight, editAttrs });
        continue;
      }
      const attrs = `${editAttrs} transform="rotate(-90 ${r(side.x)} ${r(ty)})"`;
      labels.push(textSvg(side.x, ty, content, { anchor: 'middle', size: r(shown), color: dimColor, weight, attrs }));
      placer.box(...side.box, 1, 0, true);
    }
    // Zu kurz für die gedrehte Zahl zwischen den Masshilfslinien: wie im Bauplan waagrecht daneben,
    // zuerst rechts auf halber Höhe, sonst links oder über bzw. unter dem Mass. Ist dort kein Platz (am Handy im
    // Massstab steht links das Lager samt Stütze, Abnahme 1, Fund 5): beim obersten und untersten Mass mittig über bzw.
    // unter dem Ende der Masslinie, sonst die Zahl ohne „cm“ oder weiter weg mit einer Führungslinie zur Mitte des Masses.
    for (const s of shortDims) {
      const ends = [];
      if (Math.abs(s.ya - zTop) < 0.5) ends.push({ x: dx, y: s.ya - DIM_OVER - 4, anchor: 'middle' });
      if (Math.abs(s.yb - zBottom) < 0.5) ends.push({ x: dx, y: s.yb + DIM_OVER + 3 + 12 * fs, anchor: 'middle' });
      labels.push(placer.place(s.content, [
        { x: dx + 10, y: s.ty + 4 * fs, anchor: 'start' },
        { x: dx - 7, y: s.ty + 4 * fs, anchor: 'end' },
        { x: dx + 10, y: s.ya - 5, anchor: 'start' },
        { x: dx + 10, y: s.yb + 13 * fs, anchor: 'start' },
        { x: dx - 7, y: s.ya - 5, anchor: 'end' },
        { x: dx - 7, y: s.yb + 13 * fs, anchor: 'end' },
        ...ends,
      ], { size: s.size, color: dimColor, weight: s.weight, attrs: s.editAttrs, short: / cm$/.test(s.content) ? s.content.slice(0, -3) : undefined, leader: { x: dx, y: s.ty } }));
    }
  }

  // Masshilfslinien erst jetzt, da alle Beschriftungen stehen: Wo eine Schrift auf der Linie läge, endet sie davor und
  // setzt danach wieder an (ZA-6, ZB-13: die Linie lief durch „B_z = …“ und Lagernamen)
  for (const [x1, y1, x2, y2] of extLines) {
    for (const [a1, b1, a2, b2] of placer.cut(x1, y1, x2, y2)) shapes.push(extension(a1, b1, a2, b2));
  }

  // Hilfslinie beim Einrasten an einem Punkt (während des Ziehens)
  const guides = [];
  if (options.guide && isNum(options.guide.x)) {
    guides.push(`<line x1="${r(X(options.guide.x))}" y1="${r(viewTop)}" x2="${r(X(options.guide.x))}" y2="${r(height)}" stroke="${COLORS.pivot}" stroke-width="1" stroke-dasharray="5 4" shape-rendering="crispEdges"/>`);
  }
  if (options.guide && isNum(options.guide.z)) {
    guides.push(`<line x1="0" y1="${r(Y(options.guide.z))}" x2="${layout.width}" y2="${r(Y(options.guide.z))}" stroke="${COLORS.pivot}" stroke-width="1" stroke-dasharray="5 4" shape-rendering="crispEdges"/>`);
  }

  // Markierung (Hover/Auswahl): blauer Saum um die Form, per CSS-Klasse eingeschaltet
  const halo = (id, opacity) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="${r(viewTop)}" width="${layout.width}" height="${r(height - viewTop)}">`
    + '<feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="d"/><feGaussianBlur in="d" stdDeviation="1.3" result="b"/>'
    + `<feFlood flood-color="${COLORS.pivot}" flood-opacity="${opacity}"/><feComposite in2="b" operator="in" result="h"/>`
    + '<feMerge><feMergeNode in="h"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  const defs = `<defs>${halo('sc-hl-hover', 0.32)}${halo('sc-hl-sel', 0.6)}</defs>`;

  // Fand der Name eines Lagers mit nahem Nachbarn keinen freien Platz, noch einmal mit diesen Namen vor den Lagerkräften;
  // fehlt dann noch immer einem der Platz (die anders gesetzten Werte verdrängten einen Namen, der zuvor Platz hatte), ein
  // letztes Mal mit den Namen aller Lager mit nahem Nachbarn zuerst
  if (forcedNames.size && pass < 3) {
    const next = pass === 1 ? forcedNames : new Set(byX.filter(crowded).map((g) => g.index));
    return renderFigure(result, resolved, options, next, pass + 1);
  }

  return {
    layout,
    top,
    height,
    viewTop,
    // für den Hebelarm (app.js): Höhe der Masskette und Unterkante des Gezeichneten an einer Stelle x [m]
    dimY,
    lowestAt,
    svg: `<svg class="figure" viewBox="0 ${r(viewTop)} ${layout.width} ${r(height - viewTop)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${t('Systemskizze mit Lasten und Lagerkräften')}" shape-rendering="geometricPrecision" text-rendering="geometricPrecision" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${defs}${gridParts.join('')}${shapes.join('')}${guides.join('')}${labels.join('')}${handles.join('')}</svg>`,
  };
}
