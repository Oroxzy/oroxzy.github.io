// Wandbild als SVG: Wände, Steine, Zuschnitte, Ausgleich, Stürze, Öffnungen, Masse (R-P4-REP-002: Masse nur unten und
// links, Gesamtmass aussen, Öffnungsketten näher an der Wand; rechts nur Höhenkoten der Schichtoberkanten ab 0.00).
// Ziehen der Öffnungen: Vorschau mit Einrasten bei jeder Bewegung, gestrichelte Führungslinien an den aktiven Kanten
// (R-P4-REP-003), Übernahme und Neuberechnung erst beim Loslassen (R-P0-INT-001).
import { t, tr } from '../shared/i18n.js';
import { escapeHtml } from '../shared/format.js';
import { numberOrFallback, positiveNumber } from './catalog.js';
import { isOpeningKind, isWallKind } from './settings.js';
import { n5 } from './snap.js';

const NS = 'http://www.w3.org/2000/svg';
const fmt = (v, d = 2) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
/** Masse in m: 2 Stellen, eine 3. nur wenn nötig (Schichtkanten wie 0.1745) */
export function m3(v) {
  const r3 = Math.round(v * 1000) / 1000;
  const r2 = Math.round(v * 100) / 100;
  return Math.abs(r3 - r2) < 1e-9 ? fmt(v, 2) : fmt(v, 3);
}

/** Format einer Masskette: alle Masse mit 2 Stellen, oder alle mit 3, sobald eines die 3. Stelle braucht */
function chainFormat(points) {
  const needs3 = points.some((v, i) => i > 0 && m3(v - points[i - 1]).split('.')[1]?.length === 3);
  return (v) => fmt(v, needs3 ? 3 : 2);
}

const geoOf = (row) => ({ x: numberOrFallback(row.x, 0), y: numberOrFallback(row.y, 0), w: positiveNumber(row.width, 0), h: positiveNumber(row.height, 0) });

function kindClass(piece) {
  const e = String(piece.e ?? '').trim().toLowerCase();
  const k = String(piece.k ?? '').trim().toLowerCase();
  if (e === 'sturz') return 'lintel';
  if (k.includes('comp') || k.includes('ausgleich')) return k.includes('cut') ? 'comp cut' : 'comp';
  if (k.includes('cut') || k.includes('schnitt')) return 'cut';
  if (k.includes('half') || k.includes('halb')) return 'half';
  return 'full';
}

function pieceTitle(piece) {
  const c = kindClass(piece);
  const kind = c === 'lintel' ? t('Sturz') : c === 'cut' ? t('Zuschnitt') : c === 'comp cut' ? t('Ausgleich, Zuschnitt') : c === 'comp' ? t('Ausgleich') : c === 'half' ? t('Halbstein') : t('Stein');
  return `${kind}: ${piece.m}\n${(piece.w * 100).toFixed(1)} × ${(piece.h * 100).toFixed(1)} cm`;
}

const isBrick = (name) => /back|ziegel/i.test(String(name ?? ''));

export class PlanView {
  constructor(host, callbacks) {
    this.host = host;
    this.cb = callbacks;
    this.state = null;
    this.drag = null;
    host.addEventListener('pointerdown', (e) => this.onDown(e));
    host.addEventListener('pointermove', (e) => this.onMove(e));
    host.addEventListener('pointerup', (e) => this.onUp(e));
    host.addEventListener('pointercancel', () => this.cancelDrag());
    host.addEventListener('lostpointercapture', () => { if (this.drag) this.finishDrag(); });
    host.addEventListener('keydown', (e) => this.onKey(e));
  }

  // ---------------------------------------------------------------- Massstab
  layout(project) {
    const walls = [];
    project.geometry.forEach((row, i) => {
      if (!isWallKind(row.kind)) return;
      const g = geoOf(row);
      if (g.w > 0 && g.h > 0) walls.push({ row: i, ...g });
    });
    const openings = [];
    project.geometry.forEach((row, i) => {
      if (!isOpeningKind(row.kind)) return;
      const g = geoOf(row);
      if (g.w > 0 && g.h > 0) openings.push({ row: i, ...g });
    });
    if (!walls.length) return { walls, openings, empty: true };
    const minX = Math.min(...walls.map((w) => w.x));
    const maxX = Math.max(...walls.map((w) => w.x + w.w));
    const minY = Math.min(...walls.map((w) => w.y));
    const maxY = Math.max(...walls.map((w) => w.y + w.h));
    const spanX = maxX - minX, spanY = maxY - minY;
    // 760 Einheiten Breite für die Wand: Schrift in Einheiten bleibt bei jeder Wandgrösse gleich gross am Bildschirm
    const k = Math.min(760 / Math.max(spanX, 0.5), 520 / Math.max(spanY, 0.3));
    const ml = 118, mr = 92, mt = 26, mb = 96;
    const W = ml + spanX * k + mr, H = mt + spanY * k + mb;
    return { walls, openings, minX, maxX, minY, maxY, k, ml, mr, mt, mb, W, H, X: (x) => ml + (x - minX) * k, Y: (y) => mt + (maxY - y) * k };
  }

  // ---------------------------------------------------------------- Zeichnen
  render(state) {
    this.state = state;
    const L = this.layout(state.project);
    this.L = L;
    if (L.empty) {
      this.host.innerHTML = `<p class="plan-empty">${escapeHtml(t('Keine Wand: in der Tabelle eine Zeile «Wand» mit Breite und Höhe eintragen.'))}</p>`;
      return;
    }
    const { X, Y, k } = L;
    const out = [];
    out.push(`<svg xmlns="${NS}" class="plan${state.stale ? ' stale' : ''}" viewBox="0 0 ${fmt(L.W, 1)} ${fmt(L.H, 1)}" role="img" aria-label="${escapeHtml(t('Wandbild'))}" tabindex="0">`);
    out.push(`<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="hatch-line"/></pattern></defs>`);
    // Wände (Mörtel als Hintergrund)
    for (const w of L.walls) out.push(`<rect class="wall-bg" x="${fmt(X(w.x), 2)}" y="${fmt(Y(w.y + w.h), 2)}" width="${fmt(w.w * k, 2)}" height="${fmt(w.h * k, 2)}"/>`);
    // Steine und Stürze (nur bei gültigem Plan: kein Teilplan, R-P4-REP-004)
    const plan = state.valid ? state.plan : null;
    if (plan) {
      out.push('<g class="pieces">');
      for (const p of plan.pieces) {
        if (!(p.w > 0 && p.h > 0)) continue;
        const cls = kindClass(p);
        const brick = cls !== 'lintel' && isBrick(p.m) ? ' brick' : '';
        const x0 = X(p.x), y0 = Y(p.y + p.h), pw = p.w * k, ph = p.h * k;
        const title = `<title>${escapeHtml(pieceTitle(p))}</title>`;
        if (p.cut && p.cut.length) {
          let d = `M${fmt(x0, 2)} ${fmt(y0, 2)}h${fmt(pw, 2)}v${fmt(ph, 2)}h${fmt(-pw, 2)}z`;
          for (let i = 0; i + 3 < p.cut.length; i += 4) {
            const cx = X(p.cut[i]), cy = Y(p.cut[i + 1] + p.cut[i + 3]), cw = p.cut[i + 2] * k, ch = p.cut[i + 3] * k;
            d += `M${fmt(cx, 2)} ${fmt(cy, 2)}h${fmt(cw, 2)}v${fmt(ch, 2)}h${fmt(-cw, 2)}z`;
          }
          out.push(`<path class="piece ${cls}${brick}" fill-rule="evenodd" d="${d}">${title}</path>`);
        } else {
          out.push(`<rect class="piece ${cls}${brick}" x="${fmt(x0, 2)}" y="${fmt(y0, 2)}" width="${fmt(pw, 2)}" height="${fmt(ph, 2)}">${title}</rect>`);
        }
        // Mass der Zuschnitte (cm), wo Platz ist (R-P4-DAR-003: Text verdeckt keine Steine – er steht im Stein selbst)
        if ((cls === 'cut' || cls === 'comp cut') && pw > 26 && ph > 11) {
          const label = (p.w * 100).toFixed(1).replace(/\.0$/, '');
          out.push(`<text class="cut-label" x="${fmt(x0 + pw / 2, 1)}" y="${fmt(y0 + ph / 2, 1)}">${label}</text>`);
        }
        if (cls === 'lintel' && pw > 60 && ph > 9) {
          out.push(`<text class="lintel-label" x="${fmt(x0 + pw / 2, 1)}" y="${fmt(y0 + ph / 2, 1)}">${escapeHtml(tr`Sturz ${(p.w * 100).toFixed(0)} cm`)}</text>`);
        }
      }
      out.push('</g>');
    }
    // Öffnungen mit Griffen
    out.push('<g class="openings">');
    for (const o of L.openings) out.push(this.openingSvg(o, state.selected === o.row));
    out.push('</g>');
    // Wandumriss
    for (const w of L.walls) out.push(`<rect class="wall-outline" x="${fmt(X(w.x), 2)}" y="${fmt(Y(w.y + w.h), 2)}" width="${fmt(w.w * k, 2)}" height="${fmt(w.h * k, 2)}"/>`);
    out.push(this.dimensionsSvg(L, plan));
    out.push('<g class="drag-guide" id="dragGuide"></g>');
    out.push('</svg>');
    const hadFocus = !!this.svg && document.activeElement === this.svg;
    this.host.innerHTML = out.join('');
    this.svg = this.host.querySelector('svg');
    if (hadFocus) this.svg.focus({ preventScroll: true });
  }

  openingSvg(o, selected) {
    const { X, Y, k } = this.L;
    const x0 = X(o.x), y0 = Y(o.y + o.h), w = o.w * k, h = o.h * k;
    const g = 12; // Griffbreite (Trefferfläche, auch für den Finger)
    const label = `${t('Öffnung')} ${o.row + 1}`;
    const parts = [`<g class="opening${selected ? ' selected' : ''}" data-row="${o.row}">`];
    parts.push(`<rect class="opening-main" data-mode="move" x="${fmt(x0, 2)}" y="${fmt(y0, 2)}" width="${fmt(w, 2)}" height="${fmt(h, 2)}"><title>${escapeHtml(tr`${label}: ziehen zum Verschieben, an Kanten und Ecken ziehen für die Grösse`)}</title></rect>`);
    parts.push(`<path class="opening-cross" d="M${fmt(x0, 1)} ${fmt(y0, 1)}L${fmt(x0 + w, 1)} ${fmt(y0 + h, 1)}M${fmt(x0 + w, 1)} ${fmt(y0, 1)}L${fmt(x0, 1)} ${fmt(y0 + h, 1)}"/>`);
    if (w > 70 && h > 26) parts.push(`<text class="open-label" x="${fmt(x0 + w / 2, 1)}" y="${fmt(y0 + h / 2, 1)}">${escapeHtml(label)}</text>`);
    // Kanten und Ecken (unsichtbare Trefferflächen, sichtbare Griffe bei Auswahl)
    const edge = (mode, x, y, ew, eh) => `<rect class="handle-hit" data-mode="${mode}" x="${fmt(x, 2)}" y="${fmt(y, 2)}" width="${fmt(ew, 2)}" height="${fmt(eh, 2)}"/>`;
    parts.push(edge('left', x0 - g / 2, y0 + g, g, Math.max(h - 2 * g, 2)));
    parts.push(edge('right', x0 + w - g / 2, y0 + g, g, Math.max(h - 2 * g, 2)));
    parts.push(edge('top', x0 + g, y0 - g / 2, Math.max(w - 2 * g, 2), g));
    parts.push(edge('bottom', x0 + g, y0 + h - g / 2, Math.max(w - 2 * g, 2), g));
    for (const [mode, cx, cy] of [['top-left', x0, y0], ['top-right', x0 + w, y0], ['bottom-left', x0, y0 + h], ['bottom-right', x0 + w, y0 + h]]) {
      parts.push(`<rect class="handle-hit corner" data-mode="${mode}" x="${fmt(cx - g, 2)}" y="${fmt(cy - g, 2)}" width="${2 * g}" height="${2 * g}"/>`);
      parts.push(`<rect class="corner-grip" x="${fmt(cx - 5, 2)}" y="${fmt(cy - 5, 2)}" width="10" height="10"/>`);
    }
    parts.push('</g>');
    return parts.join('');
  }

  dimensionsSvg(L, plan) {
    const { X, Y, k } = L;
    const out = ['<g class="dims">'];
    const tick = (x, y) => `<line class="dim-slash" x1="${fmt(x - 4, 1)}" y1="${fmt(y + 4, 1)}" x2="${fmt(x + 4, 1)}" y2="${fmt(y - 4, 1)}"/>`;
    const hChain = (points, y, cls = '') => {
      const xs = [...new Set(points.map((p) => n5(p)))].sort((a, b) => a - b);
      if (xs.length < 2) return;
      out.push(`<line class="dim ${cls}" x1="${fmt(X(xs[0]), 1)}" y1="${fmt(y, 1)}" x2="${fmt(X(xs[xs.length - 1]), 1)}" y2="${fmt(y, 1)}"/>`);
      for (const x of xs) out.push(tick(X(x), y));
      const f = chainFormat(xs);
      for (let i = 0; i + 1 < xs.length; i++) {
        const len = xs[i + 1] - xs[i];
        const px = (X(xs[i]) + X(xs[i + 1])) / 2;
        if (len * k > 26) out.push(`<text class="dim-text" x="${fmt(px, 1)}" y="${fmt(y - 8, 1)}">${f(len)}</text>`);
      }
    };
    const vChain = (points, x) => {
      const ys = [...new Set(points.map((p) => n5(p)))].sort((a, b) => a - b);
      if (ys.length < 2) return;
      out.push(`<line class="dim" x1="${fmt(x, 1)}" y1="${fmt(Y(ys[0]), 1)}" x2="${fmt(x, 1)}" y2="${fmt(Y(ys[ys.length - 1]), 1)}"/>`);
      for (const y of ys) out.push(tick(x, Y(y)));
      const f = chainFormat(ys);
      for (let i = 0; i + 1 < ys.length; i++) {
        const len = ys[i + 1] - ys[i];
        const py = (Y(ys[i]) + Y(ys[i + 1])) / 2;
        if (len * k > 30) out.push(`<text class="dim-text vertical" transform="translate(${fmt(x - 8, 1)} ${fmt(py, 1)}) rotate(-90)">${f(len)}</text>`);
      }
    };
    const bottomY = Y(L.minY);
    // unten: Öffnungskette je Wand (näher an der Wand), ganz unten das Gesamtmass
    const chainPoints = [];
    for (const w of L.walls) {
      const pts = [w.x, w.x + w.w];
      for (const o of L.openings) if (o.x < w.x + w.w && o.x + o.w > w.x && o.y < w.y + w.h && o.y + o.h > w.y) pts.push(Math.max(o.x, w.x), Math.min(o.x + o.w, w.x + w.w));
      chainPoints.push(pts);
    }
    const hasOpenings = L.openings.length > 0;
    if (hasOpenings || L.walls.length > 1) chainPoints.forEach((pts) => hChain(pts, bottomY + 30));
    hChain([L.minX, L.maxX, ...L.walls.flatMap((w) => [w.x, w.x + w.w])].filter((v, i, a) => L.walls.length > 1 || v === L.minX || v === L.maxX), bottomY + (hasOpenings || L.walls.length > 1 ? 66 : 34));
    // links: Öffnungskette (unten/Öffnung/oben) der ersten Wand, ganz links die Gesamthöhe
    const leftX = X(L.minX);
    const vPts = [L.minY, L.maxY];
    for (const o of L.openings) vPts.push(o.y, o.y + o.h);
    if (hasOpenings) vChain(vPts, leftX - 34);
    vChain([L.minY, L.maxY], leftX - (hasOpenings ? 76 : 36));
    // rechts: Höhenkoten ab 0.000 – Wandfuss, Wandoberkante und die Oberkanten der Schichten (wenn der Plan gültig
    // ist); nur an Wänden, rechts von denen keine weitere Wand anschliesst
    for (const w of L.walls) {
      if (Math.abs(w.x + w.w - L.maxX) > 0.001) continue;
      const rx = X(w.x + w.w) + 10;
      const drawn = [];
      const level = (v) => {
        const y = Y(v);
        if (drawn.some((d) => Math.abs(Y(d) - y) < 17)) return; // Platz für die Kote auch bei grösserer Schrift (schmales Fenster)
        drawn.push(v);
        out.push(`<line class="elev" x1="${fmt(rx, 1)}" y1="${fmt(y, 1)}" x2="${fmt(rx + 6, 1)}" y2="${fmt(y, 1)}"/>`);
        out.push(`<text class="elev-text" x="${fmt(rx + 9, 1)}" y="${fmt(y, 1)}">${fmt(v - L.minY, 3)}</text>`);
      };
      level(w.y);
      level(w.y + w.h);
      if (!plan) continue;
      const tops = new Set();
      for (const p of plan.pieces) {
        if (String(p.e).toLowerCase() !== 'stein' || p.row !== w.row) continue;
        tops.add(Math.round((p.y + p.h) * 10000) / 10000);
      }
      for (const top of [...tops].sort((a, b) => a - b)) level(top);
    }
    out.push('</g>');
    return out.join('');
  }

  // ---------------------------------------------------------------- Ziehen
  toWorld(e) {
    const pt = this.svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(this.svg.getScreenCTM().inverse());
    const { minX, maxY, ml, mt, k } = this.L;
    return { x: minX + (p.x - ml) / k, y: maxY - (p.y - mt) / k };
  }

  onDown(e) {
    if (e.button !== 0 || !this.svg) return;
    const target = e.target.closest('[data-mode]');
    const group = e.target.closest('.opening');
    if (!target || !group) {
      if (this.state && this.state.selected != null) this.cb.onSelect(null);
      return;
    }
    const row = Number(group.dataset.row);
    const prep = this.cb.prepareDrag(row);
    if (!prep) return;
    e.preventDefault();
    this.drag = { row, mode: target.dataset.mode, start: this.toWorld(e), prep, preview: null, moved: false, pointerId: e.pointerId, group };
    try { this.host.setPointerCapture(e.pointerId); } catch { /* egal */ }
    this.host.classList.add('dragging');
    this.cb.onDragStart(row);
  }

  onMove(e) {
    const d = this.drag;
    if (!d) return;
    const p = this.toWorld(e);
    const dx = p.x - d.start.x, dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx * this.L.k, dy * this.L.k) < 2) return;
    d.moved = true;
    d.preview = this.cb.preview(d.prep, d.mode, dx, dy);
    this.showPreview(d);
  }

  showPreview(d) {
    const { X, Y, k } = this.L;
    const g = d.preview.g;
    const x0 = X(g.x), y0 = Y(g.y + g.h), w = g.w * k, h = g.h * k;
    // Öffnung an die neue Lage zeichnen (nur diese Gruppe, kein Neuaufbau)
    const old = this.svg.querySelector(`.opening[data-row="${d.row}"]`);
    if (old) {
      const tmp = document.createElementNS(NS, 'g');
      tmp.innerHTML = this.openingSvg({ row: d.row, ...g }, true);
      const fresh = tmp.firstElementChild;
      fresh.classList.add('dragging');
      old.replaceWith(fresh);
    }
    // Führungslinien an den aktiven Kanten über die ganze Wand (R-P4-REP-003)
    const wall = d.prep.clampWall;
    const wx0 = X(wall.x), wx1 = X(wall.x + wall.w), wy0 = Y(wall.y + wall.h), wy1 = Y(wall.y);
    const lines = [];
    const m = d.mode;
    const vertical = (x) => `<line x1="${fmt(x, 1)}" y1="${fmt(wy0, 1)}" x2="${fmt(x, 1)}" y2="${fmt(wy1, 1)}"/>`;
    const horizontal = (y) => `<line x1="${fmt(wx0, 1)}" y1="${fmt(y, 1)}" x2="${fmt(wx1, 1)}" y2="${fmt(y, 1)}"/>`;
    if (m === 'move' || m.includes('left')) lines.push(vertical(x0));
    if (m === 'move' || m.includes('right')) lines.push(vertical(x0 + w));
    if (m === 'move' || m.includes('top')) lines.push(horizontal(y0));
    if (m === 'move' || m.includes('bottom')) lines.push(horizontal(y0 + h));
    // Masse der Lage während des Ziehens
    lines.push(`<text class="drag-text" x="${fmt(x0 + w / 2, 1)}" y="${fmt(y0 - 10, 1)}">${fmt(g.w, 3)} × ${fmt(g.h, 3)}</text>`);
    lines.push(`<text class="drag-text" x="${fmt(x0 + w / 2, 1)}" y="${fmt(y0 + h + 16, 1)}">x ${fmt(g.x, 3)} · y ${fmt(g.y, 3)}</text>`);
    const guide = this.svg.querySelector('#dragGuide');
    if (guide) guide.innerHTML = lines.join('');
  }

  onUp() {
    if (this.drag) this.finishDrag();
  }

  finishDrag() {
    const d = this.drag;
    this.drag = null;
    this.host.classList.remove('dragging');
    try { this.host.releasePointerCapture(d.pointerId); } catch { /* egal */ }
    if (d.moved && d.preview) this.cb.onCommit(d.row, d.mode, d.prep, d.preview.g);
    else this.cb.onSelect(d.row, true);
  }

  cancelDrag() {
    if (!this.drag) return;
    this.drag = null;
    this.host.classList.remove('dragging');
    this.cb.onCancel();
  }

  onKey(e) {
    if (e.key === 'Escape' && this.drag) { this.cancelDrag(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !this.drag && this.state && this.state.selected != null) { e.preventDefault(); this.cb.onDelete(this.state.selected); return; }
    // Pfeiltasten: gewählte Öffnung um eine Schicht/Steinkante weiter (mit Umschalt: 1 cm ohne Einrasten)
    if (!this.state || this.state.selected == null) return;
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (!dirs[e.key]) return;
    e.preventDefault();
    this.cb.onNudge(this.state.selected, dirs[e.key][0], dirs[e.key][1], e.shiftKey);
  }
}
