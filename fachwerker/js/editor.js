// Fachwerker Web – Bedienung der Skizze: Werkzeuge Auswählen, Knoten, Stab, Lager, Last und Schnitt, Einrasten,
// Ziehen mit Schatten, Rahmenauswahl, Zoom und Verschieben der Ansicht.
//
// Aufbau:
//   - Reine Hilfsfunktionen ohne DOM (Einrasten, Knoten/Stab/Lager/Last setzen, Löschen, Verschieben, Ansicht):
//     in Node testbar (js/tests-ui.js).
//   - fallbackFigure(): schlichte Skizze, solange js/figure.js fehlt oder scheitert – mit derselben Abbildung (frame)
//     und denselben Verweisen (data-ref), damit Zeichnen und Auswahl immer gehen.
//   - createEditor(ctx): Zeigerereignisse auf #figure. Die Skizze selbst zeichnet app.js (drawFigure aus figure.js);
//     nach jedem Zeichnen ruft app.js afterRender(svg, frame) auf: Dann setzt der Editor Zoom bzw. die beim Ziehen
//     festgehaltene Abbildung (viewBox) und seine Vorschau (Gummiband, Lastpfeil, Schnittlinie, Rahmen, Schatten).
//
// Koordinaten: Modell in m (x nach rechts, z nach oben). frame.toScreen(x, z) liefert SVG-Einheiten der Skizze,
// frame.toModel(px, py) zurück. Bildschirm → SVG über Rechteck und viewBox des <svg> (gilt auch mit Schrift-Zoom).
import { nodeMap, nextId, normAngle, LIMITS, SIDES, SAME_POINT, nodeLabel, barLabel, loadLabel, supportLetters, loadComponents } from './model.js';
import { L } from './i18n.js';
import { grouped } from '../shared/format.js';

export const TOOLS = ['select', 'node', 'bar', 'support', 'load', 'cut'];
export const SNAP_PX = 9; // Fangweite in Bildschirmpixeln
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 16;
const MOVE_PX = 4; // ab so viel Bewegung ist ein Klick ein Ziehen
const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------- reine Hilfsfunktionen (ohne DOM)

export function roundMm(value) {
  const r = Math.round(value * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

export function snapToGrid(value, step) {
  if (!(step > 0)) return roundMm(value);
  return roundMm(Math.round(value / step) * step);
}

// Punkt einrasten: zuerst an einem Knoten (Fangweite tol in m), sonst je Achse an der Flucht eines Knotens
// (Hilfslinie) oder am Raster. free (Alt): nur auf mm runden. lock: 'x' hält x fest (nur senkrecht), 'z' hält z fest.
export function snapPoint(x, z, { model, exclude = [], step = 0.5, snap = true, snapPoints = true, tol = 0.1, free = false, lock = null, origin = null } = {}) {
  const others = model ? model.nodes.filter((n) => !exclude.includes(n.id)) : [];
  if (lock === 'x' && origin) x = origin.x;
  if (lock === 'z' && origin) z = origin.z;
  if (free || !snap) return { x: roundMm(x), z: roundMm(z), node: null, guide: null };
  if (snapPoints && !lock) {
    let best = null;
    for (const n of others) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d <= tol && (!best || d < best.d)) best = { n, d };
    }
    if (best) return { x: best.n.x, z: best.n.z, node: best.n.id, guide: null };
  }
  let sx = lock === 'x' ? x : snapToGrid(x, step);
  let sz = lock === 'z' ? z : snapToGrid(z, step);
  let gx = null;
  let gz = null;
  if (snapPoints) {
    let bx = null;
    let bz = null;
    for (const n of others) {
      const dx = Math.abs(n.x - x);
      const dz = Math.abs(n.z - z);
      if (lock !== 'x' && dx <= tol && (!bx || dx < bx.d)) bx = { v: n.x, d: dx };
      if (lock !== 'z' && dz <= tol && (!bz || dz < bz.d)) bz = { v: n.z, d: dz };
    }
    // Flucht nur, wenn sie näher liegt als der Rasterpunkt (sonst gewinnt das Raster)
    if (bx && bx.d < Math.abs(sx - x) + 1e-9) { sx = bx.v; gx = bx.v; }
    if (bz && bz.d < Math.abs(sz - z) + 1e-9) { sz = bz.v; gz = bz.v; }
  }
  const node = others.find((n) => Math.abs(n.x - sx) <= SAME_POINT && Math.abs(n.z - sz) <= SAME_POINT);
  return { x: roundMm(sx), z: roundMm(sz), node: node ? node.id : null, guide: gx !== null || gz !== null ? { x: gx, z: gz } : null };
}

// Achse sperren (Umschalttaste): die grössere Bewegung gilt, die andere Koordinate bleibt
export function axisLock(dx, dz) {
  return Math.abs(dx) >= Math.abs(dz) ? 'z' : 'x';
}

// nächster Knoten innerhalb von tol (m) oder null
export function findNodeAt(model, x, z, tol) {
  let best = null;
  for (const n of model.nodes) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d <= tol && (!best || d < best.d)) best = { id: n.id, d };
  }
  return best ? best.id : null;
}

// Knoten an (x, z) setzen; liegt dort schon einer, wird er zurückgegeben (keine doppelten Knoten)
export function addNode(model, x, z) {
  const existing = model.nodes.find((n) => Math.abs(n.x - x) <= SAME_POINT && Math.abs(n.z - z) <= SAME_POINT);
  if (existing) return { id: existing.id, created: false };
  if (model.nodes.length >= LIMITS.nodes) return { id: null, created: false, error: 'limit' };
  const id = nextId(model.nodes);
  model.nodes.push({ id, x: roundMm(x), z: roundMm(z), name: '' });
  return { id, created: true };
}

// Stab von a nach b; kein Stab auf sich selbst und keine doppelten Stäbe
export function addBar(model, a, b) {
  if (a === b) return { id: null, error: 'same' };
  const nodes = nodeMap(model);
  if (!nodes.has(a) || !nodes.has(b)) return { id: null, error: 'node' };
  const twin = model.bars.find((bar) => (bar.a === a && bar.b === b) || (bar.a === b && bar.b === a));
  if (twin) return { id: twin.id, error: 'double' };
  if (model.bars.length >= LIMITS.bars) return { id: null, error: 'limit' };
  const id = nextId(model.bars);
  model.bars.push({ id, a, b, name: '' });
  return { id, error: null };
}

// Lager am Knoten setzen oder umschalten. Ohne Lager: neu (kind 'auto' = Festlager, solange es keines gibt, sonst
// Loslager). Mit Lager: rotate dreht die Seite (unten → rechts → oben → links), sonst Fest ↔ Los.
const SIDE_ORDER = ['unten', 'rechts', 'oben', 'links'];
export function toggleSupport(model, nodeId, { kind = 'auto', side = 'unten', rotate = false } = {}) {
  const index = model.supports.findIndex((s) => s.node === nodeId);
  if (index < 0) {
    if (model.supports.length >= LIMITS.supports) return { action: 'limit', index: -1 };
    const chosen = kind === 'fest' || kind === 'los' ? kind : model.supports.some((s) => s.kind === 'fest') ? 'los' : 'fest';
    model.supports.push({ node: nodeId, kind: chosen, side: SIDES.includes(side) ? side : 'unten' });
    return { action: 'added', index: model.supports.length - 1 };
  }
  const support = model.supports[index];
  if (rotate) {
    support.side = SIDE_ORDER[(SIDE_ORDER.indexOf(support.side) + 1) % SIDE_ORDER.length];
    return { action: 'rotated', index };
  }
  support.kind = support.kind === 'fest' ? 'los' : 'fest';
  return { action: 'toggled', index };
}

// Last am Knoten anfügen (F in kN, angle = Wirkrichtung ab +x im Gegenuhrzeigersinn)
export function addLoadAt(model, nodeId, F, angle) {
  if (model.loads.length >= LIMITS.loads) return { id: null, error: 'limit' };
  const id = nextId(model.loads);
  model.loads.push({ id, node: nodeId, F, angle: normAngle(angle), name: '' });
  return { id, error: null };
}

// Richtung einer am Knoten gezogenen Last: frei (Alt) auf 1°, sonst auf 15°, mit Umschalttaste auf 90° gerundet
export function loadAngleFromDrag(dx, dz, { free = false, lock = false } = {}) {
  const raw = (Math.atan2(dz, dx) * 180) / Math.PI;
  const step = lock ? 90 : free ? 1 : 15;
  return normAngle(Math.round(raw / step) * step);
}

// Verweise (P:id, A:id, S:index, L:id) aus dem Modell löschen. Ein Knoten nimmt seine Stäbe, Lager und Lasten mit.
// Liefert, was gelöscht wurde: { nodes, bars, supports, loads } (Anzahl).
export function deleteRefs(model, refs) {
  const nodeIds = new Set();
  const barIds = new Set();
  const loadIds = new Set();
  const supportIdx = new Set();
  for (const ref of refs) {
    const [kind, raw] = String(ref).split(':');
    const id = Number(raw);
    if (!Number.isInteger(id)) continue;
    if (kind === 'P') nodeIds.add(id);
    else if (kind === 'A') barIds.add(id);
    else if (kind === 'L') loadIds.add(id);
    else if (kind === 'S' || kind === 'R') supportIdx.add(id);
  }
  const before = { nodes: model.nodes.length, bars: model.bars.length, supports: model.supports.length, loads: model.loads.length };
  model.supports = model.supports.filter((s, i) => !supportIdx.has(i) && !nodeIds.has(s.node));
  model.loads = model.loads.filter((l) => !loadIds.has(l.id) && !nodeIds.has(l.node));
  model.bars = model.bars.filter((b) => !barIds.has(b.id) && !nodeIds.has(b.a) && !nodeIds.has(b.b));
  model.nodes = model.nodes.filter((n) => !nodeIds.has(n.id));
  return {
    nodes: before.nodes - model.nodes.length,
    bars: before.bars - model.bars.length,
    supports: before.supports - model.supports.length,
    loads: before.loads - model.loads.length,
  };
}

// Knoten, die eine Auswahl verschiebt: Knoten selbst und beide Enden gewählter Stäbe
export function nodesOfRefs(model, refs) {
  const ids = new Set();
  const nodes = nodeMap(model);
  for (const ref of refs) {
    const [kind, raw] = String(ref).split(':');
    const id = Number(raw);
    if (kind === 'P' && nodes.has(id)) ids.add(id);
    if (kind === 'A') {
      const bar = model.bars.find((b) => b.id === id);
      if (bar) {
        ids.add(bar.a);
        ids.add(bar.b);
      }
    }
  }
  return model.nodes.filter((n) => ids.has(n.id)).map((n) => n.id);
}

export function moveNodes(model, ids, dx, dz) {
  const set = new Set(ids);
  for (const n of model.nodes) {
    if (!set.has(n.id)) continue;
    n.x = roundMm(n.x + dx);
    n.z = roundMm(n.z + dz);
  }
}

// Liegt einer der Knoten ids auf einem anderen Knoten? Liefert [id, anderer] oder null
export function overlappingNode(model, ids) {
  const set = new Set(ids);
  for (const n of model.nodes) {
    if (!set.has(n.id)) continue;
    const other = model.nodes.find((m) => m.id !== n.id && Math.abs(m.x - n.x) <= SAME_POINT && Math.abs(m.z - n.z) <= SAME_POINT);
    if (other) return [n.id, other.id];
  }
  return null;
}

// Rahmenauswahl: Knoten im Rechteck und Stäbe, deren beide Enden darin liegen
export function refsInRect(model, x1, z1, x2, z2) {
  const [xa, xb] = x1 < x2 ? [x1, x2] : [x2, x1];
  const [za, zb] = z1 < z2 ? [z1, z2] : [z2, z1];
  const inside = new Set(model.nodes.filter((n) => n.x >= xa && n.x <= xb && n.z >= za && n.z <= zb).map((n) => n.id));
  return [
    ...model.nodes.filter((n) => inside.has(n.id)).map((n) => `P:${n.id}`),
    ...model.bars.filter((b) => inside.has(b.a) && inside.has(b.b)).map((b) => `A:${b.id}`),
  ];
}

// Stäbe, die eine Strecke p–q im Innern kreuzen (Schnittlinie; Ersatz, solange js/ritter.js fehlt)
export function barsCrossingSegment(model, p, q) {
  const nodes = nodeMap(model);
  const out = [];
  const cross = (ax, az, bx, bz) => ax * bz - az * bx;
  for (const bar of model.bars) {
    const A = nodes.get(bar.a);
    const B = nodes.get(bar.b);
    if (!A || !B) continue;
    const rx = B.x - A.x;
    const rz = B.z - A.z;
    const sx = q[0] - p[0];
    const sz = q[1] - p[1];
    const denom = cross(rx, rz, sx, sz);
    if (Math.abs(denom) < 1e-12) continue;
    const t = cross(p[0] - A.x, p[1] - A.z, sx, sz) / denom;
    const u = cross(p[0] - A.x, p[1] - A.z, rx, rz) / denom;
    if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) out.push(bar.id);
  }
  return out;
}

// Ansicht: Zoom k (1 = eingepasst) um den Mittelpunkt (cx, cz) im Modell; null = eingepasst
export function zoomViewBox(base, frame, zoom) {
  if (!zoom || !frame) return base;
  const [ux, uy] = frame.toScreen(zoom.cx, zoom.cz);
  const w = base.w / zoom.k;
  const h = base.h / zoom.k;
  return { x: ux - w / 2, y: uy - h / 2, w, h };
}

// Neuer Zoom, wenn um den Faktor gezoomt wird und der Punkt (ax, ay) (SVG-Einheiten) am Platz bleibt.
// vb: die gerade gezeigte viewBox, frame: Abbildung des gezeigten Bildes (mit Zoom von figure.js oder ohne)
// Bezugspunkt der Zoom-Knöpfe: Mitte des Fachwerks (box), wenn sie zu sehen ist; sonst die Mitte des sichtbaren Teils
// des Fachwerks, sonst die Mitte des Ausschnitts (visible); beides { x0, y0, x1, y1 } in SVG-Einheiten (rein, tests-ui.js)
export function zoomAnchor(visible, box) {
  if (box) {
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    if (cx >= visible.x0 && cx <= visible.x1 && cy >= visible.y0 && cy <= visible.y1) return [cx, cy];
    const x0 = Math.max(visible.x0, box.x0);
    const x1 = Math.min(visible.x1, box.x1);
    const y0 = Math.max(visible.y0, box.y0);
    const y1 = Math.min(visible.y1, box.y1);
    if (x1 >= x0 && y1 >= y0) return [(x0 + x1) / 2, (y0 + y1) / 2];
  }
  return [(visible.x0 + visible.x1) / 2, (visible.y0 + visible.y1) / 2];
}

export function zoomAround(current, vb, frame, factor, ax, ay) {
  const k0 = current ? current.k : 1;
  const k1 = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k0 * factor));
  const [cx, cz] = frame.toModel(vb.x + vb.w / 2, vb.y + vb.h / 2);
  const [mx, mz] = frame.toModel(ax, ay);
  return { k: k1, cx: mx + ((cx - mx) * k0) / k1, cz: mz + ((cz - mz) * k0) / k1 };
}

// viewBox, mit der eine neu gezeichnete Skizze (frame1) die Modellpunkte an denselben Stellen zeigt wie zu Beginn
// des Ziehens (frame0 mit viewBox vb0): So bleibt der gezogene Knoten unter dem Zeiger, auch wenn die Skizze
// beim Neuzeichnen anders einpasst.
export function lockedViewBox(frame0, vb0, frame1) {
  const r = frame1.scale / frame0.scale;
  const [a0, b0] = frame0.toScreen(0, 0);
  const [a1, b1] = frame1.toScreen(0, 0);
  return { x: a1 - (a0 - vb0.x) * r, y: b1 - (b0 - vb0.y) * r, w: vb0.w * r, h: vb0.h * r };
}

export function parseViewBox(text) {
  const parts = String(text || '').trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite) || parts[2] <= 0 || parts[3] <= 0) return null;
  return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
}

const vbText = (vb) => [vb.x, vb.y, vb.w, vb.h].map((v) => Math.round(v * 1000) / 1000).join(' ');

// ---------------------------------------------------------------- schlichte Ersatz-Skizze

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (v) => Math.round(v * 100) / 100;

// Skizze ohne js/figure.js: Raster, Stäbe (Zug blau, Druck rot, Nullstab grau gestrichelt), Lager, Lasten, Knoten.
// view: { width, decimals, roman, grid, gridStep, showValues, showNames }
export function fallbackFigure(model, result, view = {}) {
  const width = Math.max(320, Math.round(view.width || 800));
  const pad = 56;
  const xs = model.nodes.map((n) => n.x).filter(Number.isFinite);
  const zs = model.nodes.map((n) => n.z).filter(Number.isFinite);
  let xmin = xs.length ? Math.min(...xs) : 0;
  let xmax = xs.length ? Math.max(...xs) : 8;
  let zmin = zs.length ? Math.min(...zs) : 0;
  let zmax = zs.length ? Math.max(...zs) : 3;
  // Mindestausdehnung, damit ein leeres oder sehr kleines Fachwerk Platz zum Zeichnen hat
  const spanX = Math.max(xmax - xmin, 4);
  const spanZ = Math.max(zmax - zmin, 2);
  const midX = (xmin + xmax) / 2;
  const midZ = (zmin + zmax) / 2;
  xmin = midX - spanX / 2;
  xmax = midX + spanX / 2;
  zmin = midZ - spanZ / 2;
  zmax = midZ + spanZ / 2;
  const maxHeight = Math.max(260, Math.min(620, width * 0.62));
  const scale = Math.min((width - 2 * pad) / spanX, (maxHeight - 2 * pad) / spanZ);
  const height = Math.round(spanZ * scale + 2 * pad);
  const offsetX = (width - spanX * scale) / 2;
  const toScreen = (x, z) => [offsetX + (x - xmin) * scale, pad + (zmax - z) * scale];
  const toModel = (px, py) => [xmin + (px - offsetX) / scale, zmax - (py - pad) / scale];
  const frame = { scale, toScreen, toModel, width, height };
  const parts = [];
  // Raster über die ganze Fläche
  const step = view.gridStep > 0 ? view.gridStep : 0.5;
  if (view.grid !== false && scale * step >= 6) {
    const [x0, z1] = toModel(0, 0);
    const [x1, z0] = toModel(width, height);
    const lines = [];
    for (let i = Math.ceil(x0 / step); i * step <= x1; i++) {
      const [px] = toScreen(i * step, 0);
      lines.push(`<line x1="${r2(px)}" y1="0" x2="${r2(px)}" y2="${height}" class="grid-${i % 2 ? 'minor' : 'major'}"/>`);
    }
    for (let j = Math.ceil(z0 / step); j * step <= z1; j++) {
      const [, py] = toScreen(0, j * step);
      lines.push(`<line x1="0" y1="${r2(py)}" x2="${width}" y2="${r2(py)}" class="grid-${j % 2 ? 'minor' : 'major'}"/>`);
    }
    parts.push(`<g class="grid" stroke-width="1">${lines.join('')}</g>`);
  }
  const nodes = nodeMap(model);
  const decimals = Number.isInteger(view.decimals) ? view.decimals : 2;
  const ok = result && result.ok;
  // Stäbe
  model.bars.forEach((bar, i) => {
    const A = nodes.get(bar.a);
    const B = nodes.get(bar.b);
    if (!A || !B) return;
    const [ax, ay] = toScreen(A.x, A.z);
    const [bx, by] = toScreen(B.x, B.z);
    const N = ok ? result.N[i] : NaN;
    const zero = ok && Math.abs(N) < 0.5 * Math.pow(10, -decimals);
    const color = !ok ? '#52606d' : zero ? '#7b8794' : N > 0 ? '#2563eb' : '#d0312d';
    const dash = zero ? ' stroke-dasharray="6 4"' : '';
    const label = [];
    if (view.showNames !== false) label.push(barLabel(model, bar.id));
    // ab 1 000 mit Tausendertrennung wie in den Tabellen
    if (ok && view.showValues !== false) label.push(zero ? '0' : `${N > 0 ? '+' : '−'}${grouped(Math.abs(N), decimals)}`);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    parts.push(`<g data-ref="A:${bar.id}" data-ends="P:${bar.a},P:${bar.b}"><line x1="${r2(ax)}" y1="${r2(ay)}" x2="${r2(bx)}" y2="${r2(by)}" stroke="transparent" stroke-width="12"/>`
      + `<line x1="${r2(ax)}" y1="${r2(ay)}" x2="${r2(bx)}" y2="${r2(by)}" stroke="${color}" stroke-width="2.6"${dash} stroke-linecap="round"/>`
      + (label.length ? `<text x="${r2(mx)}" y="${r2(my - 6)}" text-anchor="middle" font-size="11.5" fill="${color}" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(label.join(' '))}</text>` : '')
      + '</g>');
  });
  // Lager: Dreieck (Festlager mit Schraffur-Strich, Loslager mit Rollen-Strich), gedreht nach der Seite
  const letters = supportLetters(model);
  const rot = { unten: 0, links: 90, oben: 180, rechts: 270 };
  model.supports.forEach((s, i) => {
    const n = nodes.get(s.node);
    if (!n) return;
    const [px, py] = toScreen(n.x, n.z);
    const base = s.kind === 'fest' ? '<path d="M-14 20h28" stroke="#1f2933" stroke-width="1.6"/>' : '<path d="M-14 23h28" stroke="#1f2933" stroke-width="1.6"/>';
    parts.push(`<g data-ref="S:${i}" transform="translate(${r2(px)} ${r2(py)}) rotate(${rot[s.side] || 0})"><path d="M0 0 -10 17h20z" fill="#ffffff" stroke="#1f2933" stroke-width="1.6"/>${base}</g>`
      + `<text data-ref="S:${i}" x="${r2(px + 16)}" y="${r2(py + 26)}" font-size="12" font-weight="700" fill="#1f2933">${esc(letters[i])}</text>`);
  });
  // Lasten: Pfeil auf den Knoten zu
  model.loads.forEach((load) => {
    const n = nodes.get(load.node);
    if (!n || !Number.isFinite(load.F) || !Number.isFinite(load.angle)) return;
    const { fx, fz } = loadComponents({ F: 1, angle: load.angle });
    const [px, py] = toScreen(n.x, n.z);
    const ux = fx;
    const uy = -fz; // Bildschirm: y nach unten
    const tipX = px - ux * 7;
    const tipY = py - uy * 7;
    const tailX = tipX - ux * 46;
    const tailY = tipY - uy * 46;
    const head = `M${r2(tipX)} ${r2(tipY)} L${r2(tipX - ux * 10 - uy * 5)} ${r2(tipY - uy * 10 + ux * 5)} L${r2(tipX - ux * 10 + uy * 5)} ${r2(tipY - uy * 10 - ux * 5)}z`;
    parts.push(`<g data-ref="L:${load.id}"><line x1="${r2(tailX)}" y1="${r2(tailY)}" x2="${r2(tipX - ux * 8)}" y2="${r2(tipY - uy * 8)}" stroke="#b8329e" stroke-width="2.4"/><path d="${head}" fill="#b8329e"/>`
      + `<text x="${r2(tailX - ux * 6)}" y="${r2(tailY - uy * 6 + 4)}" text-anchor="middle" font-size="11.5" fill="#b8329e" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(loadLabel(model, load.id))} = ${esc(grouped(Number(load.F), Math.min(decimals, 2)))}</text></g>`);
  });
  // Knoten
  model.nodes.forEach((n) => {
    if (!Number.isFinite(n.x) || !Number.isFinite(n.z)) return;
    const [px, py] = toScreen(n.x, n.z);
    parts.push(`<g data-ref="P:${n.id}"><circle cx="${r2(px)}" cy="${r2(py)}" r="4.2" fill="#ffffff" stroke="#1f2933" stroke-width="1.6"/>`
      + `<text x="${r2(px - 8)}" y="${r2(py - 8)}" text-anchor="end" font-size="12" font-weight="600" fill="#1f2933" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(nodeLabel(model, n.id, { roman: !!view.roman }))}</text></g>`
      + `<circle class="vertex" data-ref="P:${n.id}" data-drag="P:${n.id}" cx="${r2(px)}" cy="${r2(py)}" r="9"/>`);
  });
  const note = `<text x="10" y="${height - 10}" font-size="11" fill="#7b8794">${esc(L('Vereinfachte Skizze', 'Simplified sketch'))}</text>`;
  const svg = `<svg xmlns="${SVG_NS}" class="figure fw-fallback" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(L('Skizze des Fachwerks', 'Sketch of the truss'))}">${parts.join('')}${note}</svg>`;
  return { svg, frame };
}

// ---------------------------------------------------------------- Bedienung im Browser

// ctx (von app.js):
//   box                     #figure
//   state                   Zustand der App (model, view, selection, zoom, toolOptions …)
//   getFrame()              Abbildung der zuletzt gezeichneten Skizze
//   select(refs, source)    Auswahl setzen; hover(ref, source)
//   revealRow(ref)          Tabellenzeile in der Eingabespalte zeigen
//   redraw()                nur die Skizze neu (Vorschau, Zoom)
//   dragUpdate()            Modell beim Ziehen geändert: Skizze nachführen (ohne Lösungsweg, Speichern, Rückgängig)
//   commit({ structural, key, select })  Modell geändert: alles neu, Rückgängig-Schritt
//   restore(snapshot)       Esc beim Ziehen: Modell zurück
//   toggleCutBar(id), setCutLine(p, q)   Ritterschnitt
//   pickNode(id)            Knoten fürs Krafteck
//   openLoadEditor(loadId, clientX, clientY)
//   toast(text)
//   toolChanged(tool)
export function createEditor(ctx) {
  const box = ctx.box;
  const state = ctx.state;
  let tool = 'select';
  let op = null; // laufende Aktion
  let chain = null; // Stab-Werkzeug im Klickmodus: Knoten, an dem der nächste Stab beginnt
  let hoverPoint = null; // Vorschau ohne gedrückte Taste: { x, z, node }
  let pointer = null; // letzte Zeigerposition (clientX/Y) für die Koordinaten
  let lastSvg = null;

  const svgEl = () => box.querySelector('svg');
  // Koordinaten am Zeiger: eingeschaltet oder, solange das Fachwerk noch leer ist, beim Zeichnen immer
  const coordsOn = () => state.view.coords || !state.model.bars.length;
  // Touch: aufgesetzte Finger (pointerId → Lage) und laufendes Zwei-Finger-Zoomen/Verschieben
  const touches = new Map();
  let pinch = null;
  const frame = () => ctx.getFrame();

  function currentViewBox(svg = svgEl()) {
    if (!svg) return null;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    if (vb && vb.width > 0) return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
    const rect = svg.getBoundingClientRect();
    return { x: 0, y: 0, w: rect.width, h: rect.height };
  }

  // Bildschirm → SVG-Einheiten (mit der Lage beim Start des Ziehens, falls festgehalten)
  function toUser(clientX, clientY, lock = op && op.lock) {
    if (lock) return [lock.vb.x + ((clientX - lock.rect.left) * lock.vb.w) / lock.rect.width, lock.vb.y + ((clientY - lock.rect.top) * lock.vb.h) / lock.rect.height];
    const svg = svgEl();
    const rect = svg.getBoundingClientRect();
    const vb = currentViewBox(svg);
    return [vb.x + ((clientX - rect.left) * vb.w) / rect.width, vb.y + ((clientY - rect.top) * vb.h) / rect.height];
  }

  function toModel(clientX, clientY) {
    const f = op && op.lock ? op.lock.frame : frame();
    const [ux, uy] = toUser(clientX, clientY);
    return f.toModel(ux, uy);
  }

  // Fangweite in m (SNAP_PX Bildschirmpixel)
  function tolerance() {
    const f = op && op.lock ? op.lock.frame : frame();
    const svg = svgEl();
    if (!f || !svg) return 0.1;
    const rect = op && op.lock ? op.lock.rect : svg.getBoundingClientRect();
    const vb = op && op.lock ? op.lock.vb : currentViewBox(svg);
    return (SNAP_PX * (vb.w / rect.width)) / f.scale;
  }

  function snapOptions(extra = {}) {
    const v = state.view;
    return { model: state.model, step: v.gridStep, snap: v.snap, snapPoints: v.snapPoints, tol: tolerance(), ...extra };
  }

  function captureLock() {
    const svg = svgEl();
    const f = frame();
    if (!svg || !f) return null;
    const rect = svg.getBoundingClientRect();
    return { rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, vb: currentViewBox(svg), frame: f, width: svg.getAttribute('width'), height: svg.getAttribute('height') };
  }

  function refAt(target) {
    const el = target && target.closest ? target.closest('[data-ref], [data-hit-ref]') : null;
    if (!el || !box.contains(el)) return null;
    const ref = el.getAttribute('data-ref') || el.getAttribute('data-hit-ref');
    // Reaktionspfeil steht fürs Lager
    if (ref && ref.startsWith('R:')) return `S:${ref.slice(2)}`;
    return ref;
  }

  const idOf = (ref, kind) => (ref && ref.startsWith(`${kind}:`) ? Number(ref.slice(kind.length + 1)) : null);

  function setTool(next) {
    if (!TOOLS.includes(next)) return;
    cancel(false);
    chain = null;
    hoverPoint = null;
    tool = next;
    box.dataset.tool = tool;
    ctx.toolChanged(tool);
    ctx.redraw();
  }

  // Ziehen/Vorschau abbrechen. restore: Modell auf den Stand vor dem Ziehen
  function cancel(restore = true) {
    if (!op) return false;
    const done = op;
    op = null;
    try {
      if (done.pointerId !== undefined) box.releasePointerCapture(done.pointerId);
    } catch {
      // Capture war schon weg
    }
    box.classList.remove('fw-busy');
    if (restore && done.snapshot && done.moved) ctx.restore(done.snapshot);
    else ctx.redraw();
    return true;
  }

  function begin(event, data) {
    op = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, lock: captureLock(), ...data };
    try {
      box.setPointerCapture(event.pointerId);
    } catch {
      // ohne Capture weiter (z. B. synthetische Ereignisse)
    }
    box.classList.add('fw-busy');
  }

  function movedEnough(event) {
    return Math.hypot(event.clientX - op.startX, event.clientY - op.startY) >= MOVE_PX;
  }

  // ---------- Zeiger gedrückt

  function onTouchDown(event) {
    if (event.pointerType !== 'touch') return false;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size !== 2 || !frame() || !svgEl()) return false;
    // zweiter Finger: laufende Aktion abbrechen (gezogener Knoten zurück) und zoomen/verschieben
    if (op) cancel(true);
    const [a, b] = [...touches.values()];
    const svg = svgEl();
    const rect = svg.getBoundingClientRect();
    const vb = currentViewBox(svg);
    pinch = {
      ids: [...touches.keys()], d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), mid0: [(a.x + b.x) / 2, (a.y + b.y) / 2],
      lock: { rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, vb }, frame0: frame(), k0: state.zoom ? state.zoom.k : 1,
    };
    try {
      box.setPointerCapture(event.pointerId);
    } catch {
      // ohne Capture weiter
    }
    event.preventDefault();
    return true;
  }

  function onTouchMove(event) {
    if (!touches.has(event.pointerId)) return false;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!pinch) return false;
    const [a, b] = pinch.ids.map((id) => touches.get(id));
    if (!a || !b) return true;
    const k1 = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinch.k0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0)));
    const r = k1 / pinch.k0;
    const f0 = pinch.frame0;
    const vb = pinch.lock.vb;
    const U = [vb.x + vb.w / 2, vb.y + vb.h / 2];
    const mid0 = toUser(pinch.mid0[0], pinch.mid0[1], pinch.lock);
    const mid1 = toUser((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.lock);
    // der Modellpunkt unter der Mitte der Finger zu Beginn bleibt unter der jetzigen Mitte
    const c0 = f0.toModel(U[0], U[1]);
    const M = f0.toModel(mid0[0], mid0[1]);
    const p = f0.toModel(U[0] + (mid1[0] - U[0]) / r, U[1] + (mid1[1] - U[1]) / r);
    state.zoom = { k: k1, cx: c0[0] + M[0] - p[0], cz: c0[1] + M[1] - p[1] };
    ctx.viewChanged();
    event.preventDefault();
    return true;
  }

  function onTouchUp(event) {
    if (!touches.has(event.pointerId)) return false;
    touches.delete(event.pointerId);
    if (pinch) {
      if (!touches.size) pinch = null;
      return true;
    }
    return false;
  }

  function onPointerDown(event) {
    if (onTouchDown(event)) return;
    if (pinch) return;
    if (!frame() || !svgEl()) return;
    // Ein Feld ausserhalb der Skizze verliert den Fokus wie bei jedem Klick daneben – sonst gingen Strg+Z, Entf und
    // die Pfeiltasten nach dem Klick in die Skizze noch ins letzte Feld (Fokus-Falle aus StatiCulator Web)
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function' && !box.contains(active)) active.blur();
    if (typeof box.focus === 'function') box.focus({ preventScroll: true });
    pointer = { x: event.clientX, y: event.clientY };
    if (event.button === 1) {
      startPan(event);
      event.preventDefault();
      return;
    }
    if (event.button !== 0) return;
    const ref = refAt(event.target);
    const multi = event.ctrlKey || event.metaKey;
    const [mx, mz] = toModel(event.clientX, event.clientY);

    if (tool === 'select') {
      if (multi) {
        if (ref) ctx.select(state.selection.includes(ref) ? state.selection.filter((r) => r !== ref) : [...state.selection, ref], 'figure');
        else begin(event, { type: 'rect', p0: [mx, mz], p1: [mx, mz], additive: true });
        event.preventDefault();
        return;
      }
      if (!ref) {
        if (event.shiftKey) begin(event, { type: 'rect', p0: [mx, mz], p1: [mx, mz], additive: false });
        // Finger auf leerer Fläche ohne Zoom: die Seite darf scrollen (touch-action pan-y), Antippen hebt die Auswahl auf
        else if (event.pointerType === 'touch' && !state.zoom) begin(event, { type: 'tap' });
        else startPan(event, { clickClears: true });
        event.preventDefault();
        return;
      }
      if (!state.selection.includes(ref)) ctx.select([ref], 'figure');
      ctx.revealRow(ref);
      if (startHandle(event)) return;
      const nodeId = idOf(ref, 'P');
      if (nodeId !== null) ctx.pickNode(nodeId);
      if (ref.startsWith('P:') || ref.startsWith('A:')) startMove(event, ref);
      event.preventDefault();
      return;
    }

    if (tool === 'node') {
      if (ref && ref.startsWith('P:')) {
        ctx.select([ref], 'figure');
        ctx.revealRow(ref);
        startMove(event, ref);
      } else {
        const p = snapPoint(mx, mz, snapOptions({ free: event.altKey }));
        begin(event, { type: 'place', point: p });
      }
      event.preventDefault();
      return;
    }

    if (tool === 'bar') {
      const nodeId = idOf(ref, 'P');
      const p = nodeId !== null ? nodeEnd(nodeId) : snapPoint(mx, mz, snapOptions({ free: event.altKey }));
      begin(event, { type: 'bar', from: chain !== null ? nodeEnd(chain) : p, to: p, clickPoint: p });
      event.preventDefault();
      return;
    }

    if (tool === 'support') {
      const nodeId = idOf(ref, 'P') ?? supportNode(ref);
      if (nodeId === null) {
        ctx.toast(L('Lager: einen Knoten anklicken.', 'Support: click a node.'));
        return;
      }
      const snapshot = JSON.parse(JSON.stringify(state.model));
      const result = toggleSupport(state.model, nodeId, { kind: state.toolOptions.supportKind, side: state.toolOptions.supportSide, rotate: event.altKey });
      if (result.action === 'limit') {
        state.model = snapshot;
        return;
      }
      ctx.commit({ structural: true, key: null, select: [`S:${result.index}`] });
      event.preventDefault();
      return;
    }

    if (tool === 'load') {
      const loadId = idOf(ref, 'L');
      if (loadId !== null && startHandle(event)) {
        ctx.select([ref], 'figure');
        return;
      }
      if (loadId !== null) {
        ctx.select([ref], 'figure');
        ctx.revealRow(ref);
        ctx.openLoadEditor(loadId, event.clientX, event.clientY);
        event.preventDefault();
        return;
      }
      const nodeId = idOf(ref, 'P') ?? supportNode(ref);
      if (nodeId === null) {
        ctx.toast(L('Last: am Knoten in Wirkrichtung ziehen.', 'Load: drag from a node in the direction of action.'));
        return;
      }
      begin(event, { type: 'load', node: nodeId, angle: 270 });
      event.preventDefault();
      return;
    }

    if (tool === 'cut') {
      const barId = idOf(ref, 'A');
      if (barId !== null) {
        ctx.toggleCutBar(barId);
        event.preventDefault();
        return;
      }
      begin(event, { type: 'cut', p0: [mx, mz], p1: [mx, mz] });
      event.preventDefault();
    }
  }

  function supportNode(ref) {
    const index = idOf(ref, 'S');
    if (index === null) return null;
    const support = state.model.supports[index];
    return support ? support.node : null;
  }

  function nodeEnd(nodeId) {
    const n = state.model.nodes.find((node) => node.id === nodeId);
    return n ? { x: n.x, z: n.z, node: n.id } : null;
  }

  function startPan(event, extra = {}) {
    const svg = svgEl();
    const vb = currentViewBox(svg);
    begin(event, { type: 'pan', vb, zoom0: state.zoom, frame0: frame(), ...extra });
    op.lock = null; // Verschieben arbeitet mit der laufenden Ansicht
    op.rect = svg.getBoundingClientRect();
  }

  // Griffe von figure.js: freies Ende einer Last (data-drag="L:id:tip") dreht die Last, ein Lager (data-drag="S:i")
  // zieht man auf einen anderen Knoten
  function startHandle(event) {
    const handle = event.target.closest ? event.target.closest('[data-drag]') : null;
    if (!handle || !box.contains(handle)) return false;
    const key = handle.getAttribute('data-drag');
    let m = /^L:(\d+):tip$/.exec(key);
    if (m) {
      const load = state.model.loads.find((l) => l.id === Number(m[1]));
      if (!load) return false;
      begin(event, { type: 'loadEnd', loadId: load.id, end: handle.getAttribute('data-end') === 'tip' ? 'tip' : 'tail', snapshot: JSON.parse(JSON.stringify(state.model)) });
      event.preventDefault();
      return true;
    }
    m = /^S:(\d+)$/.exec(key);
    if (m && tool === 'select' && state.model.supports[Number(m[1])]) {
      begin(event, { type: 'support', index: Number(m[1]), target: null });
      event.preventDefault();
      return true;
    }
    return false;
  }

  function startMove(event, ref) {
    // gewählte Knoten (und Stabenden) ziehen; der angefasste Knoten rastet ein, die anderen folgen
    const refs = state.selection.includes(ref) ? state.selection : [ref];
    const ids = nodesOfRefs(state.model, refs);
    if (!ids.length) return;
    const anchorId = ref.startsWith('P:') ? Number(ref.slice(2)) : ids[0];
    const start = new Map(state.model.nodes.filter((n) => ids.includes(n.id)).map((n) => [n.id, { x: n.x, z: n.z }]));
    const [mx, mz] = toModel(event.clientX, event.clientY);
    begin(event, { type: 'move', ids, anchorId, start, p0: [mx, mz], snapshot: JSON.parse(JSON.stringify(state.model)) });
  }

  // ---------- Zeiger bewegt

  function onPointerMove(event) {
    if (onTouchMove(event)) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!op) {
      updateHoverPreview(event);
      if (coordsOn()) drawCursor();
      return;
    }
    if (event.pointerId !== op.pointerId) return;
    if (!op.moved && !movedEnough(event)) return;
    const first = !op.moved;
    op.moved = true;
    if (op.type === 'place') {
      // Knoten-Werkzeug: Ziehen auf leerer Fläche verschiebt die Ansicht
      const point = op.point;
      op = null;
      startPan(event);
      op.startX = event.clientX;
      op.startY = event.clientY;
      op.moved = true;
      op.point = point;
    }
    const [mx, mz] = toModel(event.clientX, event.clientY);
    switch (op.type) {
      case 'pan': {
        const dxUser = ((event.clientX - op.startX) * op.vb.w) / op.rect.width;
        const dyUser = ((event.clientY - op.startY) * op.vb.h) / op.rect.height;
        // Abbildung vom Beginn: figure.js zeichnet beim Verschieben jedes Mal neu
        const [cx, cz] = op.frame0.toModel(op.vb.x + op.vb.w / 2 - dxUser, op.vb.y + op.vb.h / 2 - dyUser);
        state.zoom = { k: op.zoom0 ? op.zoom0.k : 1, cx, cz };
        ctx.viewChanged();
        return;
      }
      case 'move': {
        let dx = mx - op.p0[0];
        let dz = mz - op.p0[1];
        const s = op.start.get(op.anchorId);
        const lock = event.shiftKey ? axisLock(dx, dz) : null;
        const p = snapPoint(s.x + dx, s.z + dz, snapOptions({ exclude: op.ids, free: event.altKey, lock, origin: s }));
        dx = p.x - s.x;
        dz = p.z - s.z;
        for (const n of state.model.nodes) {
          const s0 = op.start.get(n.id);
          if (!s0) continue;
          n.x = roundMm(s0.x + dx);
          n.z = roundMm(s0.z + dz);
        }
        op.guide = p.guide;
        op.info = `x = ${fmt(p.x)} m · z = ${fmt(p.z)} m`;
        if (first) box.classList.add('fw-dragging');
        ctx.dragUpdate();
        return;
      }
      case 'bar': {
        const from = op.from;
        const lock = event.shiftKey && from ? axisLock(mx - from.x, mz - from.z) : null;
        const p = snapPoint(mx, mz, snapOptions({ free: event.altKey, lock, origin: from }));
        op.to = p;
        op.guide = p.guide;
        op.info = from ? `L = ${fmt(Math.hypot(p.x - from.x, p.z - from.z))} m` : '';
        ctx.redraw();
        return;
      }
      case 'load': {
        const n = state.model.nodes.find((node) => node.id === op.node);
        if (!n) return;
        op.angle = loadAngleFromDrag(mx - n.x, mz - n.z, { free: event.altKey, lock: event.shiftKey });
        op.info = angleText(op.angle);
        ctx.redraw();
        return;
      }
      case 'loadEnd': {
        const load = state.model.loads.find((l) => l.id === op.loadId);
        const n = load && state.model.nodes.find((node) => node.id === load.node);
        if (!n) return;
        // freies Ende am Pfeilende (drückt): Wirkrichtung zum Knoten hin; an der Spitze (zieht): vom Knoten weg
        const dx = op.end === 'tail' ? n.x - mx : mx - n.x;
        const dz = op.end === 'tail' ? n.z - mz : mz - n.z;
        load.angle = loadAngleFromDrag(dx, dz, { free: event.altKey, lock: event.shiftKey });
        op.info = angleText(load.angle);
        ctx.dragUpdate();
        return;
      }
      case 'support': {
        const id = findNodeAt(state.model, mx, mz, tolerance() * 2.2);
        op.target = id;
        op.info = id !== null ? nodeLabel(state.model, id, { roman: !!state.view.roman }) : '';
        ctx.redraw();
        return;
      }
      case 'cut':
      case 'rect':
        op.p1 = [mx, mz];
        ctx.redraw();
        return;
      default:
    }
  }

  // Vorschau ohne gedrückte Taste: Knotenpunkt im Knoten-Werkzeug, Gummiband der Stabkette
  function updateHoverPreview(event) {
    if (!frame() || !svgEl()) return;
    if (tool !== 'node' && !(tool === 'bar' && chain !== null)) {
      if (hoverPoint) {
        hoverPoint = null;
        ctx.redraw();
      }
      return;
    }
    const [mx, mz] = toModel(event.clientX, event.clientY);
    const from = chain !== null ? nodeEnd(chain) : null;
    const lock = event.shiftKey && from ? axisLock(mx - from.x, mz - from.z) : null;
    hoverPoint = snapPoint(mx, mz, snapOptions({ free: event.altKey, lock, origin: from }));
    ctx.redraw();
  }

  // ---------- Zeiger losgelassen

  function onPointerUp(event) {
    if (onTouchUp(event)) return;
    if (event.pointerType === 'touch') pointer = null;
    if (!op || event.pointerId !== op.pointerId) return;
    const done = op;
    op = null;
    try {
      box.releasePointerCapture(done.pointerId);
    } catch {
      // schon frei
    }
    box.classList.remove('fw-busy', 'fw-dragging');
    switch (done.type) {
      case 'pan':
        if (!done.moved && done.clickClears) ctx.select([], 'figure');
        if (!done.moved && done.point) placeNode(done.point);
        ctx.redraw();
        return;
      case 'place':
        placeNode(done.point);
        return;
      case 'tap':
        if (!done.moved) ctx.select([], 'figure');
        ctx.redraw();
        return;
      case 'move': {
        if (!done.moved) {
          ctx.redraw();
          return;
        }
        const overlap = overlappingNode(state.model, done.ids);
        if (overlap) {
          ctx.restore(done.snapshot);
          ctx.toast(L(`Knoten ${nodeLabel(done.snapshot, overlap[0], { roman: state.view.roman })} läge auf Knoten ${nodeLabel(done.snapshot, overlap[1], { roman: state.view.roman })} – zurückgesetzt.`,
            `Node ${nodeLabel(done.snapshot, overlap[0], { roman: state.view.roman })} would lie on node ${nodeLabel(done.snapshot, overlap[1], { roman: state.view.roman })} – moved back.`));
          return;
        }
        ctx.commit({ structural: false, key: `move:${done.ids.join(',')}:${Date.now()}` });
        return;
      }
      case 'bar':
        if (done.moved) {
          const end = createBar(done.from, done.to);
          chain = null;
          if (end === undefined) ctx.redraw();
        } else clickChain(done.clickPoint);
        return;
      case 'load': {
        const angle = done.moved ? done.angle : 270;
        const F = state.toolOptions.loadF > 0 ? state.toolOptions.loadF : 10;
        const result = addLoadAt(state.model, done.node, F, angle);
        if (result.id === null) {
          ctx.toast(L('Zu viele Lasten.', 'Too many loads.'));
          ctx.redraw();
          return;
        }
        ctx.commit({ structural: true, key: null, select: [`L:${result.id}`] });
        ctx.openLoadEditor(result.id, event.clientX, event.clientY);
        return;
      }
      case 'loadEnd':
        if (done.moved) ctx.commit({ structural: false, key: null, select: [`L:${done.loadId}`] });
        else ctx.redraw();
        return;
      case 'support': {
        if (!done.moved) {
          ctx.redraw();
          return;
        }
        const support = state.model.supports[done.index];
        const taken = done.target !== null && state.model.supports.some((s, i) => i !== done.index && s.node === done.target);
        if (support && done.target !== null && done.target !== support.node && !taken) {
          support.node = done.target;
          ctx.commit({ structural: true, key: null, select: [`S:${done.index}`] });
        } else {
          if (taken) ctx.toast(L('Dort steht schon ein Lager.', 'There is already a support there.'));
          else if (done.target === null) ctx.toast(L('Lager auf einen Knoten ziehen.', 'Drag the support onto a node.'));
          ctx.redraw();
        }
        return;
      }
      case 'cut':
        if (done.moved) ctx.setCutLine(done.p0, done.p1);
        else ctx.redraw();
        return;
      case 'rect': {
        const refs = refsInRect(state.model, done.p0[0], done.p0[1], done.p1[0], done.p1[1]);
        ctx.select(done.additive ? [...new Set([...state.selection, ...refs])] : refs, 'figure');
        ctx.redraw();
        return;
      }
      default:
        ctx.redraw();
    }
  }

  function onPointerCancel(event) {
    if (onTouchUp(event)) return;
    if (!op || event.pointerId !== op.pointerId) return;
    cancel(true);
  }

  function placeNode(point) {
    const result = addNode(state.model, point.x, point.z);
    if (result.id === null) {
      ctx.toast(L('Zu viele Knoten.', 'Too many nodes.'));
      return;
    }
    if (!result.created) {
      ctx.select([`P:${result.id}`], 'figure');
      ctx.redraw();
      return;
    }
    ctx.commit({ structural: true, key: null, select: [`P:${result.id}`] });
  }

  // Stab von from nach to (Knoten oder Punkt); fehlende Knoten entstehen. Liefert den Endknoten (für die Kette).
  function createBar(from, to) {
    if (!from || !to) return undefined;
    const model = state.model;
    const before = JSON.stringify(model);
    const a = from.node ?? addNode(model, from.x, from.z).id;
    const b = to.node ?? addNode(model, to.x, to.z).id;
    if (a === null || b === null) {
      ctx.toast(L('Zu viele Knoten.', 'Too many nodes.'));
      return undefined;
    }
    const result = addBar(model, a, b);
    if (result.error === 'same') {
      if (JSON.stringify(model) !== before) ctx.commit({ structural: true, key: null, select: [`P:${a}`] });
      return undefined;
    }
    if (result.error === 'double') {
      ctx.toast(L(`Diesen Stab gibt es schon (${barLabel(model, result.id)}).`, `This bar already exists (${barLabel(model, result.id)}).`));
      if (JSON.stringify(model) !== before) ctx.commit({ structural: true, key: null });
      ctx.select([`A:${result.id}`], 'figure');
      return b;
    }
    if (result.error) {
      ctx.toast(L('Zu viele Stäbe.', 'Too many bars.'));
      return undefined;
    }
    ctx.commit({ structural: true, key: null, select: [`A:${result.id}`] });
    return b;
  }

  // Stab-Werkzeug ohne Ziehen: Knoten nacheinander anklicken (Kette), Klick auf den Startknoten oder Esc beendet
  function clickChain(point) {
    if (!point) return;
    if (chain === null) {
      if (point.node !== null && point.node !== undefined) chain = point.node;
      else {
        const result = addNode(state.model, point.x, point.z);
        if (result.id === null) return;
        chain = result.id;
        if (result.created) ctx.commit({ structural: true, key: null, select: [`P:${result.id}`] });
      }
      ctx.redraw();
      return;
    }
    if (point.node === chain) {
      chain = null;
      hoverPoint = null;
      ctx.redraw();
      return;
    }
    const end = createBar(nodeEnd(chain), point);
    chain = end === undefined ? chain : end;
    ctx.redraw();
  }

  // ---------- Mausrad und Zoom

  function onWheel(event) {
    const svg = svgEl();
    const f = frame();
    if (!svg || !f || op) return;
    event.preventDefault();
    const factor = Math.exp(-Math.max(-300, Math.min(300, event.deltaY)) * 0.0018);
    const [ax, ay] = toUser(event.clientX, event.clientY, null);
    state.zoom = zoomAround(state.zoom, currentViewBox(svg), f, factor, ax, ay);
    ctx.viewChanged();
  }

  // Knöpfe + und −: um die Mitte des Fachwerks im sichtbaren Ausschnitt (FW2-3), nicht um die Mitte des ganzen Bildes
  // (dort liegen auch Masse und Reaktionen, der Ausschnitt rutschte nach rechts unten)
  function zoomBy(factor) {
    const svg = svgEl();
    const f = frame();
    if (!svg || !f) return;
    const vb = currentViewBox(svg);
    const rect = svg.getBoundingClientRect();
    const view = typeof window !== 'undefined' ? [window.innerWidth, window.innerHeight] : [rect.right, rect.bottom];
    const [vx0, vy0] = toUser(Math.max(rect.left, 0), Math.max(rect.top, 0), null);
    const [vx1, vy1] = toUser(Math.min(rect.right, view[0]), Math.min(rect.bottom, view[1]), null);
    const visible = vx1 > vx0 && vy1 > vy0 ? { x0: vx0, y0: vy0, x1: vx1, y1: vy1 } : { x0: vb.x, y0: vb.y, x1: vb.x + vb.w, y1: vb.y + vb.h };
    const points = state.model.nodes.filter((n) => Number.isFinite(n.x) && Number.isFinite(n.z)).map((n) => f.toScreen(n.x, n.z));
    const box = points.length ? { x0: Math.min(...points.map((p) => p[0])), x1: Math.max(...points.map((p) => p[0])), y0: Math.min(...points.map((p) => p[1])), y1: Math.max(...points.map((p) => p[1])) } : null;
    const [ax, ay] = zoomAnchor(visible, box);
    state.zoom = zoomAround(state.zoom, vb, f, factor, ax, ay);
    ctx.viewChanged();
  }

  function fit() {
    state.zoom = null;
    ctx.viewChanged();
  }

  // ---------- nach jedem Zeichnen: Ansicht setzen und Vorschau einzeichnen

  function afterRender(svg, f) {
    lastSvg = svg;
    if (!svg || !f) return;
    if (!svg.__fwBase) {
      svg.__fwBase = parseViewBox(svg.getAttribute('viewBox')) || { x: 0, y: 0, w: f.width || 800, h: f.height || 400 };
      svg.__fwSize = [svg.getAttribute('width'), svg.getAttribute('height')];
    }
    const base = svg.__fwBase;
    let vb = base;
    if (op && op.lock && op.type !== 'pan') {
      vb = lockedViewBox(op.lock.frame, op.lock.vb, f);
      // gleiche Seitenverhältnisse wie zu Beginn, sonst verschiebt preserveAspectRatio die Zeichnung
      if (op.lock.width) svg.setAttribute('width', op.lock.width);
      if (op.lock.height) svg.setAttribute('height', op.lock.height);
    } else {
      if (svg.__fwSize[0]) svg.setAttribute('width', svg.__fwSize[0]);
      if (svg.__fwSize[1]) svg.setAttribute('height', svg.__fwSize[1]);
      // figure.js zoomt selbst (frame.base), die Ersatz-Skizze über die viewBox
      if (state.zoom && !f.base) vb = zoomViewBox(base, f, state.zoom);
    }
    svg.setAttribute('viewBox', vbText(vb));
    svg.classList.toggle('fw-zoomed', !!state.zoom);
    drawOverlay(svg, f, vb);
    drawCursor();
  }

  function drawOverlay(svg, f, vb) {
    const old = svg.querySelector(':scope > .fw-overlay');
    if (old) old.remove();
    const parts = [];
    const px = (x, z) => f.toScreen(x, z).map(r2);
    const unit = vb.w / Math.max(1, svg.getBoundingClientRect().width || vb.w); // SVG-Einheiten je Bildschirmpixel
    const line = (a, b, cls) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="${cls}" vector-effect="non-scaling-stroke"/>`;
    const dot = (p, r, cls) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r2(r * unit)}" class="${cls}" vector-effect="non-scaling-stroke"/>`;
    const guide = (g) => {
      if (!g) return;
      if (g.x !== null && g.x !== undefined) {
        const [gx] = px(g.x, 0);
        parts.push(line([gx, r2(vb.y)], [gx, r2(vb.y + vb.h)], 'fw-guide'));
      }
      if (g.z !== null && g.z !== undefined) {
        const [, gy] = px(0, g.z);
        parts.push(line([r2(vb.x), gy], [r2(vb.x + vb.w), gy], 'fw-guide'));
      }
    };
    if (op && op.type === 'move' && op.moved) {
      // Schatten der alten Lage: Stäbe an den gezogenen Knoten und die Knoten selbst
      const start = op.start;
      const nodes = nodeMap(state.model);
      const at = (id) => (start.has(id) ? start.get(id) : nodes.get(id));
      for (const bar of state.model.bars) {
        if (!start.has(bar.a) && !start.has(bar.b)) continue;
        const A = at(bar.a);
        const B = at(bar.b);
        if (A && B) parts.push(line(px(A.x, A.z), px(B.x, B.z), 'fw-ghost'));
      }
      for (const s of start.values()) parts.push(dot(px(s.x, s.z), 4, 'fw-ghost-node'));
      guide(op.guide);
    }
    if (op && op.type === 'bar' && op.moved && op.from && op.to) {
      parts.push(line(px(op.from.x, op.from.z), px(op.to.x, op.to.z), 'fw-rubber'));
      parts.push(dot(px(op.to.x, op.to.z), 5, op.to.node !== null && op.to.node !== undefined ? 'fw-snap-node' : 'fw-new-node'));
      guide(op.guide);
    }
    if (!op && tool === 'bar' && chain !== null) {
      const from = nodeEnd(chain);
      if (from) {
        parts.push(dot(px(from.x, from.z), 8, 'fw-chain'));
        if (hoverPoint) {
          parts.push(line(px(from.x, from.z), px(hoverPoint.x, hoverPoint.z), 'fw-rubber'));
          parts.push(dot(px(hoverPoint.x, hoverPoint.z), 5, hoverPoint.node !== null ? 'fw-snap-node' : 'fw-new-node'));
          guide(hoverPoint.guide);
        }
      }
    }
    if (!op && tool === 'node' && hoverPoint) {
      parts.push(dot(px(hoverPoint.x, hoverPoint.z), 5, hoverPoint.node !== null ? 'fw-snap-node' : 'fw-new-node'));
      guide(hoverPoint.guide);
    }
    if (op && op.type === 'load') {
      const n = state.model.nodes.find((node) => node.id === op.node);
      if (n) {
        const [nx, ny] = px(n.x, n.z);
        const { fx, fz } = loadComponents({ F: 1, angle: op.angle });
        // wie die fertige Last („drückt“, FW2-9): Spitze am Knoten, Schaft entgegen der Ziehrichtung – das Bild springt
        // beim Loslassen nicht mehr
        const len = 52 * unit;
        const gap = 7 * unit;
        const tip = [r2(nx - fx * gap), r2(ny + fz * gap)];
        const tail = [r2(tip[0] - fx * len), r2(tip[1] + fz * len)];
        const h = 10 * unit;
        const w = 5 * unit;
        const base = [tip[0] - fx * h, tip[1] + fz * h];
        parts.push(line(tail, [r2(base[0]), r2(base[1])], 'fw-load-preview'));
        parts.push(`<path d="M${tip[0]} ${tip[1]} L${r2(base[0] - fz * w)} ${r2(base[1] - fx * w)} L${r2(base[0] + fz * w)} ${r2(base[1] + fx * w)}z" class="fw-load-head"/>`);
      }
    }
    if (op && op.type === 'support' && op.moved && op.target !== null) {
      const n = state.model.nodes.find((node) => node.id === op.target);
      if (n) parts.push(dot(px(n.x, n.z), 11, 'fw-snap-node'));
    }
    if (op && op.type === 'cut' && op.moved) {
      parts.push(line(px(...op.p0), px(...op.p1), 'fw-cut-preview'));
    }
    if (op && op.type === 'rect' && op.moved) {
      const a = px(...op.p0);
      const b = px(...op.p1);
      parts.push(`<rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${r2(Math.abs(b[0] - a[0]))}" height="${r2(Math.abs(b[1] - a[1]))}" class="fw-rect" vector-effect="non-scaling-stroke"/>`);
    }
    // gezogene Schnittlinie des Ritterschnitts (bleibt, bis der Schnitt aufgehoben wird)
    if (!f.base && state.cut && state.cut.line && !(op && op.type === 'cut')) {
      parts.push(line(px(...state.cut.line[0]), px(...state.cut.line[1]), 'fw-cut-preview fw-cut-kept'));
    }
    if (!parts.length) return;
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'fw-overlay');
    g.setAttribute('pointer-events', 'none');
    g.innerHTML = parts.join('');
    svg.appendChild(g);
  }

  // Koordinaten am Mauszeiger (Haken „Koordinaten“) und beim Ziehen die Lage, Länge bzw. der Winkel
  function drawCursor() {
    const svg = lastSvg && lastSvg.isConnected ? lastSvg : svgEl();
    if (!svg) return;
    const old = svg.querySelector(':scope > .cursor-layer');
    const f = frame();
    const info = op && op.moved && op.info ? op.info : '';
    if (!pointer || !f || (!coordsOn() && !info)) {
      if (old) old.remove();
      return;
    }
    const rect = svg.getBoundingClientRect();
    const vb = currentViewBox(svg);
    if (!rect.width) return;
    const ux = vb.x + ((pointer.x - rect.left) * vb.w) / rect.width;
    const uy = vb.y + ((pointer.y - rect.top) * vb.h) / rect.height;
    const [mx, mz] = f.toModel(ux, uy);
    const unit = vb.w / rect.width;
    const coords = coordsOn() && !info ? `x = ${fmt(mx)} m · z = ${fmt(mz)} m` : '';
    const text = [coords, info].filter(Boolean).join('   ');
    let layer = old;
    if (!layer) {
      layer = document.createElementNS(SVG_NS, 'g');
      layer.setAttribute('class', 'cursor-layer');
      layer.innerHTML = '<rect class="cursor-chip"/><text class="cursor-text"/>';
      svg.appendChild(layer);
    }
    const t = layer.querySelector('text');
    t.textContent = text;
    t.setAttribute('font-size', r2(11 * unit));
    const width = (t.getComputedTextLength ? t.getComputedTextLength() : text.length * 6 * unit) + 14 * unit;
    const height = 19 * unit;
    let left = ux + 14 * unit;
    let top = uy + 16 * unit;
    if (left + width > vb.x + vb.w) left = ux - 14 * unit - width;
    if (top + height > vb.y + vb.h) top = uy - 16 * unit - height;
    const chip = layer.querySelector('rect');
    chip.setAttribute('x', r2(left));
    chip.setAttribute('y', r2(top));
    chip.setAttribute('width', r2(width));
    chip.setAttribute('height', r2(height));
    chip.setAttribute('rx', r2(4 * unit));
    t.setAttribute('x', r2(left + 7 * unit));
    t.setAttribute('y', r2(top + 13.5 * unit));
  }

  function onPointerLeave() {
    if (op) return;
    pointer = null;
    if (hoverPoint) {
      hoverPoint = null;
      ctx.redraw();
    } else drawCursor();
  }

  function onPointerOver(event) {
    if (op) return;
    ctx.hover(refAt(event.target), 'figure');
  }

  // Esc: Ziehen abbrechen bzw. Kette beenden. Liefert true, wenn etwas abgebrochen wurde.
  function escape() {
    if (op) {
      cancel(true);
      return true;
    }
    if (chain !== null || hoverPoint) {
      chain = null;
      hoverPoint = null;
      ctx.redraw();
      return true;
    }
    return false;
  }

  box.addEventListener('pointerdown', onPointerDown);
  box.addEventListener('pointermove', onPointerMove);
  box.addEventListener('pointerup', onPointerUp);
  box.addEventListener('pointercancel', onPointerCancel);
  // Finger, die ausserhalb der Skizze losgelassen werden, nicht weiter mitzählen
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (event) => {
      if (event.pointerType !== 'touch' || !touches.has(event.pointerId)) return;
      touches.delete(event.pointerId);
      if (!touches.size) pinch = null;
    });
  }
  box.addEventListener('lostpointercapture', (event) => {
    if (op && event.pointerId === op.pointerId) onPointerUp(event);
  });
  box.addEventListener('pointerover', onPointerOver);
  box.addEventListener('pointerleave', onPointerLeave);
  box.addEventListener('wheel', onWheel, { passive: false });
  box.addEventListener('contextmenu', (event) => {
    // Rechtsklick beendet die Stabkette (statt Kontextmenü)
    if (chain !== null) {
      event.preventDefault();
      escape();
    }
  });
  box.dataset.tool = tool;

  return {
    setTool,
    getTool: () => tool,
    busy: () => !!(op && op.moved && (op.type === 'move' || op.type === 'loadEnd')),
    // beim Ziehen festgehaltene Abbildung für figure.js (view.frame)
    lockFrame: () => (op && op.moved && op.lock && (op.type === 'move' || op.type === 'loadEnd') ? op.lock.frame : null),
    active: () => !!op,
    escape,
    cancel,
    afterRender,
    zoomBy,
    fit,
    resetChain: () => {
      chain = null;
      hoverPoint = null;
    },
  };
}

// Winkel für die Anzeige im Bereich (−180°, 180°]
// Richtung einer Last wie in der Tabelle (FW2-9): ↓ ↑ → ← oder Quadrantenpfeil mit α zur Horizontalen (0° … 90°)
export function angleText(angle) {
  const a = normAngle(angle);
  const key = Math.round(a * 1e6) / 1e6;
  const straight = { 0: '→', 90: '↑', 180: '←', 270: '↓' }[key];
  if (straight) return straight;
  const alpha = a <= 90 ? a : a <= 180 ? 180 - a : a <= 270 ? a - 180 : 360 - a;
  const arrow = a < 90 ? '↗' : a < 180 ? '↖' : a < 270 ? '↙' : '↘';
  return `${arrow} α = ${Math.round(alpha * 100) / 100}°`;
}

export function displayAngle(angle) {
  let a = normAngle(angle);
  if (a > 180) a -= 360;
  return Math.round(a * 100) / 100;
}

const fmt = (value) => (Math.round(value * 1000) / 1000).toFixed(Math.abs(value * 100 - Math.round(value * 100)) > 1e-6 ? 3 : 2).replace('-', '−');
