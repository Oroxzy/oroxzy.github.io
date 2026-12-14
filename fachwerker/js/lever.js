// Hebelarm in der Skizze: Wird im Lösungsweg ein Glied einer Momentensumme überfahren, zeigt die Skizze die
// Wirkungslinie der Kraft (gestrichelt), den Hebelarm als farbiges Mass mit Plakette „a = … m“, den Drehpunkt (Ring
// mit Hof) und den Drehsinn als Bogenpfeil. Vorbild ist StatiCulator Web (gleiche CSS-Klassen aus shared/app.css,
// Farben nach Drehsinn aus css/figure.css). Dazu der Ausschnitt für die kleine Ansicht, wenn die Skizze weggescrollt ist.
//
// info (aus solution.js, data-terms): { ref, pivotRef, px, pz (Drehpunkt in m), x, z (Angriffspunkt in m),
//   comp ('z' senkrechte Kraft → waagrechter Hebelarm | 'x' waagrechte Kraft → senkrechter Hebelarm),
//   lever (m), leverText, sense (+1 ↻, −1 ↺, 0 ohne Hebelarm) }
// frame: Abbildung der Skizze (figure.js) mit toScreen(x, z) → [px, py] in Einheiten der viewBox.
import { DIM_STYLE, dimSlash } from '../shared/dimension.js';
import { escapeHtml } from '../shared/format.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const r1 = (value) => Math.round(value * 10) / 10;

// schlanke, gefüllte Pfeilspitze wie in der Skizze (figure.js arrowHeadPath)
function arrowHeadPath(x, y, angle, head = 9) {
  const half = head * 0.36;
  const bx = x - head * Math.cos(angle);
  const by = y - head * Math.sin(angle);
  const px = -Math.sin(angle) * half;
  const py = Math.cos(angle) * half;
  return `M${r1(x)},${r1(y)} L${r1(bx + px)},${r1(by + py)} L${r1(bx - px)},${r1(by - py)} Z`;
}

// Breite einer Plakette (Text fett 12.5 px plus Rand)
let measure = null;
function pillWidth(content) {
  if (!measure) {
    measure = document.createElement('canvas').getContext('2d');
    measure.font = '700 12.5px system-ui, -apple-system, "Segoe UI", sans-serif';
  }
  return measure.measureText(content).width + 16;
}

// Überdeckung zweier Rechtecke { x, y, width, height } (mit Abstand pad)
export function overlapArea(a, b, pad = 0) {
  const w = Math.min(a.x + a.width, b.x + b.width) + pad - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) + pad - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// Rahmen eines Elements in Einheiten der viewBox (auch für gedrehte Beschriftungen und bei Schrift-Zoom);
// toSvg = svg.getScreenCTM().inverse(), einmal je Zeichnung bestimmt
const screenToSvg = (svg) => {
  const ctm = svg.getScreenCTM();
  return ctm ? ctm.inverse() : null;
};
function boxInSvg(svg, element, toSvg = screenToSvg(svg)) {
  let bb;
  try {
    bb = element.getBBox();
  } catch (error) {
    return null;
  }
  if (!(bb.width > 0 || bb.height > 0)) return null;
  const inner = element.getScreenCTM();
  if (!toSvg || !inner) return { x1: bb.x, y1: bb.y, x2: bb.x + bb.width, y2: bb.y + bb.height };
  const m = toSvg.multiply(inner);
  const corners = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
    .map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

export function removeLever(svg) {
  if (!svg) return;
  const layer = svg.querySelector(':scope > .lever-layer');
  if (layer) layer.remove();
  svg.classList.remove('lever-focus');
  svg.querySelectorAll('.lv-under').forEach((element) => element.classList.remove('lv-under'));
}

// Hebelarm, Wirkungslinie, Drehpunkt und Drehsinn in die Skizze zeichnen (ersetzt einen früheren)
export function drawLever(svg, frame, info) {
  removeLever(svg);
  if (!svg || !frame || !info || !Number.isFinite(info.lever) || !Number.isFinite(info.px)) return;
  const vb = svg.viewBox.baseVal;
  const width = vb.width;
  const line = (x1, y1, x2, y2, cls) => `<line class="${cls}" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"/>`;
  const head = (x, y, angle, size = 11) => `<path class="lv-fill" d="${arrowHeadPath(x, y, angle, size)}"/>`;
  // Hebelarm als Mass wie die Masskette: Masslinie mit Überstand und Schrägstrichen, kräftiger, in der Farbe des Drehsinns
  const lever = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const over = DIM_STYLE.lineOver;
    const vertical = Math.abs(x2 - x1) < 1e-6;
    return line(x1 - ux * over, y1 - uy * over, x2 + ux * over, y2 + uy * over, 'lv-arm')
      + dimSlash(x1, y1, vertical, { k: 1.2, color: 'currentColor' }) + dimSlash(x2, y2, vertical, { k: 1.2, color: 'currentColor' });
  };
  // Plakette: farbiges, abgerundetes Feld mit heller Schrift, im Bild gehalten
  const boxOf = (cx, cy, content, anchor = 'middle') => {
    const w = pillWidth(content);
    let left = anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2;
    left = Math.min(vb.x + width - w - 3, Math.max(vb.x + 3, left));
    return { x: left, y: cy - 10, width: w, height: 20 };
  };
  const pill = (box, content) => `<g class="lv-pill"><rect x="${r1(box.x)}" y="${r1(box.y)}" width="${r1(box.width)}" height="20" rx="10"/>`
    + `<text x="${r1(box.x + box.width / 2)}" y="${r1(box.y + 14.3)}" text-anchor="middle">${escapeHtml(content)}</text></g>`;

  const [px, py] = frame.toScreen(info.px, info.pz);
  const [fx, fy] = frame.toScreen(info.x, info.z);
  const leverText = `a = ${info.leverText || r1(info.lever)} m`;
  const hasLever = info.lever > 1e-9 && Math.abs(info.sense || 0) > 0;
  const parts = [];
  // Plaketten, Drehpunkt und Drehpfeil dürfen sich nicht überdecken: jede Plakette nimmt die erste freie Lage
  const placed = [{ x: px - 13, y: py - 13, width: 26, height: 26 }];
  if (hasLever) placed.push({ x: px - 32, y: py - 34, width: 64, height: 30 });
  const placePill = (content, candidates) => {
    let best = null;
    const tryAt = (c) => {
      const box = boxOf(c.x, c.y, content, c.anchor);
      const outside = Math.max(0, vb.y + 2 - box.y) + Math.max(0, box.y + box.height - (vb.y + vb.height - 2));
      const hit = placed.reduce((sum, o) => sum + overlapArea(box, o, 3), 0) + outside * box.width;
      if (!best || hit < best.hit) best = { hit, box };
      return hit === 0;
    };
    if (!candidates.some(tryAt)) {
      const steps = [[0, -22], [0, 22], [-40, 0], [40, 0], [-40, -22], [40, -22], [-40, 22], [40, 22]];
      search: for (let k = 1; k <= 3; k++) {
        for (const c of candidates) {
          for (const [dx, dy] of steps) {
            if (tryAt({ ...c, x: c.x + dx * k, y: c.y + dy * k })) break search;
          }
        }
      }
    }
    placed.push(best.box);
    return pill(best.box, content);
  };

  // Was schon in der Skizze steht (Stäbe, Lager, Reaktionen, Lasten, Beschriftungen) und wo die Masskette liegt
  const toSvg = screenToSvg(svg);
  const boxes = [];
  for (const element of svg.querySelectorAll(':scope > [data-ref], :scope > g.lbl')) {
    const box = boxInSvg(svg, element, toSvg);
    if (box) boxes.push(box);
  }
  const lowestAt = (xm) => boxes.reduce((low, b) => (xm >= b.x1 - 4 && xm <= b.x2 + 4 ? Math.max(low ?? -Infinity, b.y2) : low), null);
  // waagrechte Masslinien der Masskette unter dem Fachwerk (y in Einheiten der viewBox)
  const dimRows = [...new Set([...svg.querySelectorAll(':scope > .fw-dims line')]
    .filter((l) => l.getAttribute('y1') === l.getAttribute('y2') && l.getAttribute('x1') !== l.getAttribute('x2'))
    .map((l) => Number(l.getAttribute('y1'))).filter(Number.isFinite))];
  const nodeXs = [...svg.querySelectorAll(':scope > circle.fw-node')].map((c) => Number(c.getAttribute('cx'))).filter(Number.isFinite);

  if (info.comp === 'z') {
    // senkrechte Kraft: waagrechter Hebelarm unter Lagern und Reaktionspfeilen, über der Masskette
    const lowP = lowestAt(px);
    const lowF = lowestAt(fx);
    let ly = Math.max(py + 26, (lowP ?? py) + 14, (lowF ?? fy) + 14);
    // knapp über der Masskette: genau auf deren erste Reihe legen (keine zwei Linien dicht übereinander). Drehpunkt
    // und Angriffspunkt sind Knoten, also Punkte der Kette – der Hebelarm deckt sich dort mit einem Kettenstück.
    const rows = dimRows.filter((y) => y > Math.max(py, fy) + 10);
    const firstRow = rows.length ? Math.min(...rows) : null;
    if (firstRow !== null && ly > firstRow - 14) ly = firstRow;
    parts.push(line(fx, Math.min(fy, ly), fx, Math.max(fy, ly) + DIM_STYLE.extOver, 'lv-action'));
    // Wirkungslinie und Pfeil der Kraft freihalten
    const top = Math.min(fy, ly) - 62;
    placed.push({ x: fx - 7, y: top, width: 14, height: Math.max(fy, ly) - top + 4 });
    if (Math.abs(fx - px) > 2) {
      // Hilfslinie am Drehpunkt erst unter Lager und Reaktion, damit sie das Lagersymbol nicht kreuzt
      const helpFrom = Math.min(ly - 8, (lowP ?? py) + 4);
      const onLine = Math.abs(fx - px) > pillWidth(leverText) + 34;
      const mid = (fx + px) / 2;
      parts.push(line(px, helpFrom, px, ly + DIM_STYLE.extOver, 'lv-help'), lever(fx, ly, px, ly),
        placePill(leverText, onLine ? [{ x: mid, y: ly }, { x: mid, y: ly - 15 }] : [{ x: mid, y: ly - 15 }, { x: mid, y: ly + 15 }]));
    }
  } else {
    // waagrechte Kraft: senkrechter Hebelarm neben dem Fachwerk, auf der Seite des Drehpunkts
    const left = nodeXs.length ? Math.min(...nodeXs) : px;
    const right = nodeXs.length ? Math.max(...nodeXs) : px;
    const outLeft = px - left <= right - px;
    let lx = outLeft ? Math.min(left, px, fx) - 30 : Math.max(right, px, fx) + 30;
    lx = Math.min(vb.x + width - 14, Math.max(vb.x + 14, lx));
    const toward = outLeft ? -1 : 1; // Plakette nach aussen
    parts.push(line(Math.min(fx, lx), fy, Math.max(fx, lx), fy, 'lv-action'));
    if (Math.abs(fy - py) > 2) {
      parts.push(line(Math.min(px, lx), py, Math.max(px, lx), py, 'lv-help'), lever(lx, fy, lx, py),
        placePill(leverText, [{ x: lx + 9 * toward, y: (fy + py) / 2, anchor: toward > 0 ? 'start' : 'end' }, { x: lx - 9 * toward, y: (fy + py) / 2, anchor: toward > 0 ? 'end' : 'start' }]));
    }
  }
  // Drehpunkt: Hof, Ring und Mittelpunkt
  parts.push(`<circle class="lv-halo" cx="${r1(px)}" cy="${r1(py)}" r="13"/>`, `<circle class="lv-ring" cx="${r1(px)}" cy="${r1(py)}" r="7.5"/>`, `<circle class="lv-fill" cx="${r1(px)}" cy="${r1(py)}" r="2.6"/>`);
  // Drehsinn: Bogenpfeil über dem Drehpunkt
  if (hasLever) {
    const radius = 26;
    const headLength = 12;
    const a0 = (-160 * Math.PI) / 180;
    const a1 = (-20 * Math.PI) / 180;
    const cw = info.sense > 0;
    const point = (a) => [px + radius * Math.cos(a), py + radius * Math.sin(a)];
    const back = headLength / radius;
    const [sx, sy] = point(cw ? a0 : a1);
    const [bx, by] = point(cw ? a1 - back : a0 + back);
    const [tx, ty] = point(cw ? a1 : a0);
    parts.push(`<path class="lv-arc" d="M${r1(sx)},${r1(sy)} A${radius},${radius} 0 0 ${cw ? 1 : 0} ${r1(bx)},${r1(by)}"/>`);
    parts.push(head(tx, ty, Math.atan2(ty - by, tx - bx), headLength));
  }
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', `lever-layer ${info.sense > 0 ? 'cw' : 'ccw'}`);
  layer.innerHTML = parts.join('');
  svg.appendChild(layer);
  // Der Rest der Skizze tritt zurück; Beschriftungen unter Hebelarm oder Plakette fast ganz
  svg.classList.add('lever-focus');
  // erst alles messen, dann die Klassen setzen (kein Wechsel von Lesen und Schreiben im DOM)
  const marks = [...layer.querySelectorAll('.lv-arm, .lv-pill')].map((element) => boxInSvg(svg, element, toSvg)).filter(Boolean);
  const under = [];
  for (const text of svg.querySelectorAll('text')) {
    if (text.closest('.lever-layer')) continue;
    const owner = text.closest('[data-ref]');
    if (owner && (owner.classList.contains('hl-sel') || owner.classList.contains('hl-hover'))) continue;
    const box = boxInSvg(svg, text, toSvg);
    if (box && marks.some((m) => box.x1 < m.x2 + 2 && box.x2 > m.x1 - 2 && box.y1 < m.y2 + 2 && box.y2 > m.y1 - 2)) under.push(text);
  }
  for (const text of under) text.classList.add('lv-under');
}

// Ausschnitt für die kleine Ansicht: Hebelarm samt markierter Kraft und Drehpunkt, mit Rand und Mindestgrösse,
// im Bild gehalten. null, wenn der Ausschnitt fast das ganze Bild wäre.
export function peekRegion(svg, focus) {
  const vb = svg.viewBox.baseVal;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  const parts = [...svg.querySelectorAll(':scope > .lever-layer, :scope > [data-ref]')]
    .filter((element) => element.classList.contains('lever-layer') || focus.has(element.getAttribute('data-ref')));
  const toSvg = screenToSvg(svg);
  for (const element of parts) {
    const box = boxInSvg(svg, element, toSvg);
    if (!box) continue;
    x1 = Math.min(x1, box.x1);
    y1 = Math.min(y1, box.y1);
    x2 = Math.max(x2, box.x2);
    y2 = Math.max(y2, box.y2);
  }
  if (!Number.isFinite(x1)) return null;
  x1 -= 40;
  x2 += 40;
  y1 -= 28;
  y2 += 28;
  const minWidth = Math.max(320, vb.width * 0.4, (y2 - y1) * 1.8);
  if (x2 - x1 < minWidth) {
    const center = (x1 + x2) / 2;
    x1 = center - minWidth / 2;
    x2 = center + minWidth / 2;
  }
  const minHeight = (x2 - x1) * 0.45;
  if (y2 - y1 < minHeight) {
    const middle = (y1 + y2) / 2;
    y1 = middle - minHeight / 2;
    y2 = middle + minHeight / 2;
  }
  const w = Math.min(x2 - x1, vb.width);
  x1 = Math.min(Math.max(x1, vb.x), vb.x + vb.width - w);
  const h = Math.min(y2 - y1, vb.height);
  y1 = Math.min(Math.max(y1, vb.y), vb.y + vb.height - h);
  if (w > vb.width * 0.9 && h > vb.height * 0.9) return null;
  return { x: r1(x1), y: r1(y1), width: r1(w), height: r1(h) };
}

// In der kleinen Ansicht tritt zurück, was mit dem Glied nichts zu tun hat: kräftig bleiben die Kraft, der Hebelarm
// und am Drehpunkt das Lager mit Buchstaben; Stäbe und Knoten bleiben als Bezug halb sichtbar.
export function fadePeek(copy, focus, pivotRef) {
  copy.querySelectorAll(':scope > .hl-layer, :scope > .fw-load-end, :scope > circle.vertex').forEach((element) => element.remove());
  for (const child of copy.children) {
    // das Blatt der Papierstile bleibt Blatt (sonst scheint im dunklen Schema die Karte durch, ZE-12)
    if (child.tagName === 'defs' || child.classList.contains('lever-layer') || child.classList.contains('fw-paper-bg')) continue;
    const ref = child.getAttribute('data-ref');
    if (ref && focus.has(ref)) continue;
    const pivotPart = ref && ref === pivotRef && (child.classList.contains('fw-support') || child.classList.contains('fw-support-letter'));
    if (pivotPart) continue;
    child.classList.add(ref && (ref.startsWith('A:') || ref.startsWith('P:')) ? 'peek-context' : 'peek-faded');
  }
}
