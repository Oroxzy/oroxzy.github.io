// Schaler – Skizzen der Grabenspriessung (SVG, Stil „Schraffur“ wie figure.js, gleiche Klassen sk-* für den Dark Mode):
//   trenchSectionFigure  Schnitt quer zum Graben: beide Wände, Longarinen, Spriesse, Auflast, Erddruck nach Lehmann als
//                        Rechteck an der rechten Wand, Lagerkräfte, Masskette der Lagen und lichte Breite
//   trenchWallFigure     Wand als Durchlaufträger: Querkraft und Moment je m Wand bzw. je Träger
//   trenchWalerFigure    massgebende Longarine im Grundriss: Last, Spriesse mit Lagerkräften, Querkraft und Moment
// Die kleinen Zeichenhelfer stehen wie in figure.js hier noch einmal (figure.js exportiert sie nicht).
import { fixed, escapeHtml } from '../shared/format.js';
import { dimLine, dimSlash, extLine, DIM_STYLE } from '../shared/dimension.js';
import { L } from './i18n.js';

const C = { beam: '#1f2933', load: '#2563eb', react: '#b91c1c', text: '#1f2933', muted: '#526071', shear: '#0f766e', moment: '#c2410c', strut: '#7c3aed' };
const HC = { steel: '#cbd5e1', steelLine: '#334155', paper: '#ffffff', ground: '#5c4708' };
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const r1 = (v) => Math.round(v * 10) / 10;
const f = (v, d = 2) => fixed(v, d);
const subTspan = (s) => escapeHtml(s).replace(/([A-Za-zσγ])_([A-Za-z0-9]+)/g, '$1<tspan dy="3" font-size="0.75em">$2</tspan><tspan dy="-3">​</tspan>');
const txt = (x, y, s, { anchor = 'start', size = 12, color = C.text, cls = 'sk-text', weight = '' } = {}) => `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}>${subTspan(s)}</text>`;
const textWidth = (s, size) => String(s).replace(/_/g, '').length * size * 0.56;
function plate(x, y, s, size, anchor = 'start') {
  const w = textWidth(s, size) + 6;
  const x0 = anchor === 'end' ? x - w + 3 : anchor === 'middle' ? x - w / 2 : x - 3;
  return `<rect class="sk-paper" x="${r1(x0)}" y="${r1(y - size * 0.95)}" width="${r1(w)}" height="${r1(size * 1.3)}" rx="2" fill="${HC.paper}" fill-opacity="0.92"/>`;
}
const label = (x, y, s, opts = {}) => plate(x, y, s, opts.size || 12, opts.anchor || 'start') + txt(x, y, s, opts);
function arrow(x1, y1, x2, y2, color, { width = 1.6, head = 7, cls = '' } = {}) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const hx1 = x2 - head * Math.cos(a - 0.4);
  const hy1 = y2 - head * Math.sin(a - 0.4);
  const hx2 = x2 - head * Math.cos(a + 0.4);
  const hy2 = y2 - head * Math.sin(a + 0.4);
  return `<g class="${cls}"><line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2 - 0.6 * head * Math.cos(a))}" y2="${r1(y2 - 0.6 * head * Math.sin(a))}" stroke="${color}" stroke-width="${width}"/><path d="M${r1(x2)},${r1(y2)} L${r1(hx1)},${r1(hy1)} L${r1(hx2)},${r1(hy2)} Z" fill="${color}"/></g>`;
}
function vDim(x, y1, y2, text, xFrom = null) {
  let s = '';
  if (xFrom !== null) {
    const dir = Math.sign(x - xFrom) || 1;
    s += extLine(xFrom + dir * DIM_STYLE.gap, y1, x + dir * DIM_STYLE.extOver, y1);
    s += extLine(xFrom + dir * DIM_STYLE.gap, y2, x + dir * DIM_STYLE.extOver, y2);
  }
  s += dimLine(x, Math.min(y1, y2) - DIM_STYLE.lineOver, x, Math.max(y1, y2) + DIM_STYLE.lineOver);
  s += dimSlash(x, y1, true) + dimSlash(x, y2, true);
  const ym = (y1 + y2) / 2;
  if (Math.abs(y2 - y1) >= 14) s += `<text class="dim-text" x="${r1(x - DIM_STYLE.textGap)}" y="${r1(ym)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}" transform="rotate(-90 ${r1(x - DIM_STYLE.textGap)} ${r1(ym)})">${escapeHtml(text)}</text>`;
  return s;
}
const hText = (x, y, text) => `<text class="dim-text" x="${r1(x)}" y="${r1(y - DIM_STYLE.textGap)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}">${escapeHtml(text)}</text>`;
function patterns(prefix) {
  const defs = new Map();
  const lines = (key, color, gap, width, cls) => {
    const id = `${prefix}-${key}`;
    if (!defs.has(id)) defs.set(id, `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><line class="${cls}" x1="-1" y1="${gap / 2}" x2="${gap + 1}" y2="${gap / 2}" stroke="${color}" stroke-width="${width}"/></pattern>`);
    return `url(#${id})`;
  };
  return {
    load: () => lines('druck', C.load, 5, 0.8, 'sk-hatch-load'),
    shear: () => lines('querkraft', C.shear, 5, 0.7, 'sk-hatch-shear'),
    moment: () => lines('moment', C.moment, 5, 0.7, 'sk-hatch-moment'),
    loadV: () => {
      const id = `${prefix}-druckv`;
      if (!defs.has(id)) defs.set(id, `<pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse"><line class="sk-hatch-load" x1="2.5" y1="-1" x2="2.5" y2="6" stroke="${C.load}" stroke-width="0.8"/></pattern>`);
      return `url(#${id})`;
    },
    svg: () => (defs.size ? `<defs>${[...defs.values()].join('')}</defs>` : ''),
  };
}
function comb(x0, x1, y) {
  let d = '';
  for (let x = x0 + 4; x <= x1 - 4; x += 9) d += `M${r1(x)},${r1(y + 1)} l-5.5,5.5`;
  return `<path class="sk-comb" d="${d}" fill="none" stroke="${HC.ground}" stroke-width="0.9" stroke-opacity="0.75"/>`;
}
const groundLine = (x0, x1, y) => `<line class="sk-ground" x1="${r1(x0)}" y1="${r1(y)}" x2="${r1(x1)}" y2="${r1(y)}" stroke="${HC.ground}" stroke-width="1.4"/>${comb(x0, x1, y)}`;
const svgOpen = (cls, W, H, aria) => `<svg class="diagram sk ${cls}" viewBox="0 0 ${r1(W)} ${r1(H)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(aria)}" font-family="${FONT}">`;
const unitsOf = (r) => (r.soldier ? { R: 'kN', M: 'kNm', per: L('je Träger', 'per pile') } : { R: 'kN/m', M: 'kNm/m', per: L('je m Wand', 'per m of wall') });

// ---------- Schnitt quer zum Graben ----------
export function trenchSectionFigure(model, r) {
  const t = model.trench;
  const P = patterns('skt');
  const U = unitsOf(r);
  const D = t.top + t.h;
  const k = Math.min(300 / D, 120);
  const yTop = 52;
  const Y = (s) => yTop + s * k; // s ab Wandkopf
  const y0 = Y(t.top);
  const yS = Y(D);
  const xDim = 34;
  const soil = 92;
  const tw = 6;
  const xL = xDim + 40 + soil; // linke Wand (aussen)
  const Wt = Math.max(110, Math.min(280, t.width * k));
  const xIn1 = xL + tw;
  const xR = xIn1 + Wt; // rechte Wand (innen)
  const xOut = xR + tw;
  const ePx = 70;
  const xE = xOut + ePx;
  const xEnd = xE + 40;
  const xLab = xEnd + 10;
  let s = '';
  let over = '';
  // Boden: Gelände links und rechts, Sohle
  s += groundLine(xDim + 40, xL, y0) + groundLine(xOut, xEnd, y0) + groundLine(xIn1, xR, yS);
  // Auflast p auf beiden Seiten
  if (t.p > 0) {
    for (const [a, b] of [[xDim + 46, xL - 6], [xOut + 6, xEnd - 4]]) {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const x = a + ((b - a) * (i + 0.5)) / n;
        s += arrow(x, y0 - 26, x, y0 - 2, C.load, { width: 1.2, head: 5, cls: 'sk-load' });
      }
      s += `<line class="sk-load" x1="${r1(a)}" y1="${r1(y0 - 26)}" x2="${r1(b)}" y2="${r1(y0 - 26)}" stroke="${C.load}" stroke-width="1.2"/>`;
    }
    over += label(xOut + 6, y0 - 32, `p = ${f(t.p, 1)} kN/m²`, { size: 11, color: C.load, cls: 'sk-load-text' });
  }
  // Erddruck nach Lehmann an der rechten Wand: Rechteck von Gelände bis Sohle
  s += `<rect class="sk-paper" x="${r1(xOut)}" y="${r1(y0)}" width="${ePx}" height="${r1(yS - y0)}" fill="${HC.paper}"/>`;
  s += `<rect class="sk-load-hatch" x="${r1(xOut)}" y="${r1(y0)}" width="${ePx}" height="${r1(yS - y0)}" fill="${P.load()}" stroke="${C.load}" stroke-width="1.4"/>`;
  const nArr = Math.max(3, Math.min(7, Math.round((yS - y0) / 45)));
  for (let i = 0; i < nArr; i++) {
    const y = y0 + ((yS - y0) * (i + 0.5)) / nArr;
    s += arrow(xE - 4, y, xOut + 3, y, C.load, { width: 1.3, head: 6, cls: 'sk-load' });
  }
  over += label(xOut + ePx / 2, yS + 16, `e_ah = ${f(r.eah)} kN/m²`, { size: 11, anchor: 'middle', color: C.load, cls: 'sk-load-text' });
  // Wände
  const wallFill = (x) => `<rect class="sk-steel" x="${r1(x)}" y="${r1(Y(0))}" width="${tw}" height="${r1(yS - Y(0))}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="1"/>`;
  s += wallFill(xL) + wallFill(xR);
  // Lagen: Longarinen an beiden Wänden, Spriess dazwischen, Kraft rechts
  const lh = 10;
  for (const lv of r.wall.levels) {
    const y = Y(lv.s);
    s += `<rect class="sk-steel" x="${r1(xIn1)}" y="${r1(y - lh / 2)}" width="9" height="${lh}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="1"/>`;
    s += `<rect class="sk-steel" x="${r1(xR - 9)}" y="${r1(y - lh / 2)}" width="9" height="${lh}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="1"/>`;
    s += `<line class="sk-brace-in" x1="${r1(xIn1 + 9)}" y1="${r1(y)}" x2="${r1(xR - 9)}" y2="${r1(y)}" stroke="${C.strut}" stroke-width="4" stroke-linecap="butt"/>`;
    over += label((xIn1 + xR) / 2, y - 6, lv.name, { size: 11, anchor: 'middle', color: C.strut, cls: 'sk-brace-text', weight: '600' });
    s += `<line class="sk-level" x1="${r1(xE)}" y1="${r1(y)}" x2="${r1(xLab - 2)}" y2="${r1(y)}" stroke="${C.muted}" stroke-width="0.8" stroke-dasharray="2 3"/>`;
    over += label(xLab, y + 4, `R_${lv.name} = ${f(lv.R)} ${U.R}`, { size: 11, color: C.react, cls: 'sk-react-text' });
  }
  // Fuss: gestützt (Dreieck) oder eingespannt (Kamm)
  if (r.wall.foot) {
    const xc = xR + tw / 2;
    if (t.foot === 'pinned') s += `<path class="sk-support" d="M${r1(xc)},${r1(yS)} l-6,9 h12 Z" fill="${HC.paper}" stroke="${C.beam}" stroke-width="1.2"/>`;
    else s += `<rect class="sk-steel-dark" x="${r1(xR - 3)}" y="${r1(yS)}" width="${tw + 6}" height="5" fill="${HC.steelLine}"/>`;
    over += label(xLab, yS + 4, `R_F = ${f(r.wall.foot.R)} ${U.R}`, { size: 11, color: C.react, cls: 'sk-react-text' });
  }
  // Masskette links: Wandkopf, Gelände, Lagen, Sohle
  const keys = [0, t.top, ...r.wall.levels.map((lv) => lv.s), D].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-6);
  for (let i = 0; i < keys.length - 1; i++) s += vDim(xDim, Y(keys[i]), Y(keys[i + 1]), f(keys[i + 1] - keys[i]), null);
  for (const v of keys) s += extLine(xDim + DIM_STYLE.extOver, Y(v), xL - DIM_STYLE.gap, Y(v));
  // lichte Breite unter der Sohle
  const yb = yS + 36;
  s += dimLine(xIn1 - DIM_STYLE.lineOver, yb, xR + DIM_STYLE.lineOver, yb) + dimSlash(xIn1, yb) + dimSlash(xR, yb);
  s += extLine(xIn1, yS + DIM_STYLE.gap, xIn1, yb + DIM_STYLE.extOver) + extLine(xR, yS + DIM_STYLE.gap, xR, yb + DIM_STYLE.extOver);
  s += hText((xIn1 + xR) / 2, yb, `b = ${f(t.width)}`);
  // Beschriftung der Wand
  const wallText = r.soldier ? `${r.wall.name} · b_T = ${f(t.post.spacing)} m` : r.wall.name;
  over += label(xL - 6, yS + 16, wallText, { size: 11, anchor: 'end', color: C.muted, cls: 'sk-muted' });
  const W = xLab + 130;
  const H = yb + 14;
  const aria = L('Schnitt quer zum Graben: Wände, Longarinen, Spriesse, Erddruck nach Lehmann und Lagerkräfte', 'Section across the trench: walls, walers, struts, earth pressure after Lehmann and reactions');
  return `${svgOpen('sk-section sk-hatched', W, H, aria)}${P.svg()}${s}${over}</svg>`;
}

// Zahlenschilder ohne Überdeckung: gesetzte Kästen merken
function labeler(placed) {
  return (x, y, v, color, cls, anchor = 'start', d = 2) => {
    const text = f(v, d);
    const w = textWidth(text, 10) + 6;
    const box = [anchor === 'end' ? x - w + 3 : anchor === 'middle' ? x - w / 2 : x - 3, y - 9.5, w, 13];
    if (placed.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) return '';
    placed.push(box);
    return plate(x, y, text, 10, anchor) + txt(x, y, text, { anchor, size: 10, color, cls });
  };
}

// Extremwerte je Feld (Buckel) und Werte an den Stützen
function keyValues(pts, keys, vmax, atSupports) {
  const small = (v) => Math.abs(v) < 0.03 * vmax;
  const found = [];
  if (atSupports) for (const k of keys) {
    const q = pts.find((x) => Math.abs(x.s - k) < 1e-9);
    if (q && !small(q.v)) found.push(q);
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const inside = pts.filter((q) => q.s > keys[i] + 1e-6 && q.s < keys[i + 1] - 1e-6);
    if (!inside.length) continue;
    const ends = pts.filter((q) => Math.abs(q.s - keys[i]) < 1e-9 || Math.abs(q.s - keys[i + 1]) < 1e-9).map((q) => q.v);
    const hi = inside.reduce((m, q) => (q.v > m.v ? q : m));
    const lo = inside.reduce((m, q) => (q.v < m.v ? q : m));
    const tol = 0.02 * vmax;
    if (!small(hi.v) && hi.v > Math.max(...ends) + tol) found.push(hi);
    if (!small(lo.v) && lo.v < Math.min(...ends) - tol) found.push(lo);
  }
  return found;
}

// ---------- Wand: Querkraft und Moment ----------
export function trenchWallFigure(model, r) {
  const t = model.trench;
  const w = r.wall;
  const sm = w.sol.samples;
  const U = unitsOf(r);
  const P = patterns('skw');
  const Hpx = 300;
  const k = Hpx / w.L;
  const top = 50;
  const Y = (s) => top + s * k;
  const HALF = 60;
  const GAP = 96;
  const xd = 30;
  const X0 = xd + 76;
  const supports = [...w.levels.map((lv) => ({ s: lv.s, name: lv.name })), ...(w.foot ? [{ s: w.L, name: 'F' }] : [])];
  const keys = [0, ...supports.map((x) => x.s), w.L].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-9);
  const panels = [
    { key: 'V', title: L(`Querkraft V, ${U.R}`, `Shear V, ${U.R}`), pts: sm.map((q) => ({ s: q.s, v: q.V })), color: C.shear, fill: P.shear(), cls: 'sk-shear' },
    { key: 'M', title: L(`Moment M, ${U.M}`, `Moment M, ${U.M}`), pts: sm.map((q) => ({ s: q.s, v: -q.M })), color: C.moment, fill: P.moment(), cls: 'sk-moment', sign: -1 },
  ];
  const W = X0 + panels.length * (2 * HALF + GAP) - GAP + 56;
  const H = top + Hpx + 30;
  let s = '';
  let over = '';
  const placed = [];
  const put = labeler(placed);
  for (let i = 0; i < keys.length - 1; i++) s += vDim(xd, Y(keys[i]), Y(keys[i + 1]), f(keys[i + 1] - keys[i]), null);
  // Gelände
  if (t.top > 0) {
    s += `<line class="sk-level" x1="${r1(xd + 8)}" y1="${r1(Y(t.top))}" x2="${r1(W - 8)}" y2="${r1(Y(t.top))}" stroke="${HC.ground}" stroke-width="0.8" stroke-dasharray="6 3"/>`;
    over += label(W - 10, Y(t.top) - 4, L('Gelände', 'ground'), { size: 10, anchor: 'end', color: C.muted, cls: 'sk-muted' });
  }
  for (const sp of supports) {
    const y = Y(sp.s);
    s += `<line class="sk-level" x1="${r1(xd + 8)}" y1="${r1(y)}" x2="${r1(W - 8)}" y2="${r1(y)}" stroke="${C.muted}" stroke-width="0.8" stroke-dasharray="2 3"/>`;
    over += label(xd + 10, y - 4, sp.name, { size: 11, color: C.react, cls: 'sk-react-text', weight: '600' });
    placed.push([xd + 7, y - 14.5, textWidth(sp.name, 11) + 6, 14.3]);
  }
  panels.forEach((pn, i) => {
    const xc = X0 + HALF + i * (2 * HALF + GAP);
    const vmax = Math.max(...pn.pts.map((q) => Math.abs(q.v)), 1e-9);
    const sc = HALF / vmax;
    const Xv = (v) => xc + v * sc;
    const line = pn.pts.map((q) => `${r1(Xv(q.v))},${r1(Y(q.s))}`).join(' ');
    const poly = `${r1(xc)},${r1(Y(pn.pts[0].s))} ${line} ${r1(xc)},${r1(Y(pn.pts[pn.pts.length - 1].s))}`;
    s += `<polygon class="sk-paper" points="${poly}" fill="${HC.paper}"/>`;
    s += `<polygon class="${pn.cls}-hatch" points="${poly}" fill="${pn.fill}" stroke="${pn.color}" stroke-width="1.4"/>`;
    s += `<line class="sk-beam" x1="${r1(xc)}" y1="${r1(Y(0))}" x2="${r1(xc)}" y2="${r1(Y(w.L))}" stroke="${C.beam}" stroke-width="1.6"/>`;
    for (const sp of supports) s += `<circle class="sk-node" cx="${r1(xc)}" cy="${r1(Y(sp.s))}" r="2.4" fill="${C.beam}"/>`;
    over += txt(xc, 18, pn.title, { anchor: 'middle', size: 11.5, color: C.muted, cls: 'sk-muted', weight: '600' });
    const cand = [];
    if (pn.key === 'V') {
      for (const sp of supports) {
        const at = pn.pts.filter((q) => Math.abs(q.s - sp.s) < 1e-9);
        for (const [q, dy] of at.length >= 2 ? [[at[0], -4], [at[at.length - 1], 12]] : at.map((q) => [q, 4])) if (Math.abs(q.v) > 0.03 * vmax) cand.push({ q, dy });
      }
    } else for (const q of keyValues(pn.pts, keys, vmax, true)) cand.push({ q, dy: 4 });
    cand.sort((a, b) => Math.abs(b.q.v) - Math.abs(a.q.v));
    for (const { q, dy } of cand) {
      const shown = pn.sign ? -q.v : q.v;
      over += put(Xv(q.v) + (q.v >= 0 ? 4 : -4), Y(q.s) + dy, shown, pn.color, `${pn.cls}-text`, q.v >= 0 ? 'start' : 'end');
    }
  });
  const aria = L(`Wand als Durchlaufträger: Querkraft und Moment ${U.per}`, `Wall as a continuous beam: shear and moment ${U.per}`);
  return `${svgOpen('sk-beamfig sk-hatched', W, H, aria)}${P.svg()}${s}${over}</svg>`;
}

// ---------- Longarine im Grundriss ----------
export function trenchWalerFigure(model, r) {
  const t = model.trench;
  const wl = r.waler;
  const g = wl.gov;
  const sol = g.waler.sol;
  const P = patterns('skl');
  const x0 = 44;
  const Wpx = 560;
  const k = Wpx / wl.L;
  const X = (x) => x0 + x * k;
  const W = x0 + Wpx + 44;
  let s = '';
  let over = '';
  const placed = [];
  const put = labeler(placed);
  // Last
  const yB = 74;
  if (r.soldier) {
    for (const x of wl.posts) s += arrow(X(x), yB - 34, X(x), yB - 2, C.load, { width: 1.5, head: 6, cls: 'sk-load' });
    over += label(X(wl.posts[0]) + 6, yB - 38, `F = ${f(g.R)} kN ${L('je Träger', 'per pile')}, b_T = ${f(t.post.spacing)} m`, { size: 11, color: C.load, cls: 'sk-load-text' });
  } else {
    s += `<rect class="sk-paper" x="${r1(X(0))}" y="${yB - 22}" width="${r1(Wpx)}" height="20" fill="${HC.paper}"/>`;
    s += `<rect class="sk-load-hatch" x="${r1(X(0))}" y="${yB - 22}" width="${r1(Wpx)}" height="20" fill="${P.loadV()}" stroke="${C.load}" stroke-width="1.2"/>`;
    over += label(X(0) + 4, yB - 28, `q = R_${g.name} = ${f(g.R)} kN/m`, { size: 11, color: C.load, cls: 'sk-load-text' });
  }
  // Träger und Spriesse (Lager) mit Lagerkräften
  s += `<line class="sk-beam" x1="${r1(X(0))}" y1="${yB}" x2="${r1(X(wl.L))}" y2="${yB}" stroke="${C.beam}" stroke-width="3"/>`;
  sol.reactions.forEach((re, j) => {
    const x = X(re.s);
    s += `<path class="sk-support" d="M${r1(x)},${yB + 1} l-6,10 h12 Z" fill="${HC.paper}" stroke="${C.strut}" stroke-width="1.3"/>`;
    over += label(x, yB + 25, f(re.R, 1), { size: 10, anchor: 'middle', color: C.react, cls: 'sk-react-text' });
    over += txt(x, yB + 38, `S${j + 1}`, { size: 9.5, anchor: 'middle', color: C.strut, cls: 'sk-brace-text' });
  });
  // Masskette
  const yd = yB + 58;
  const pts = [0, ...wl.supports, wl.L].filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-9);
  s += dimLine(X(0) - DIM_STYLE.lineOver, yd, X(wl.L) + DIM_STYLE.lineOver, yd);
  for (const x of pts) s += dimSlash(X(x), yd);
  for (let i = 0; i < pts.length - 1; i++) if (X(pts[i + 1]) - X(pts[i]) > 22) s += hText((X(pts[i]) + X(pts[i + 1])) / 2, yd, f(pts[i + 1] - pts[i]));
  // V und M
  const HALF = 46;
  const panels = [
    { key: 'V', title: L('Querkraft V, kN', 'Shear V, kN'), pts: sol.samples.map((q) => ({ s: q.s, v: q.V })), color: C.shear, fill: P.shear(), cls: 'sk-shear', yc: yd + 34 + HALF, flip: -1 },
    { key: 'M', title: L('Moment M, kNm', 'Moment M, kNm'), pts: sol.samples.map((q) => ({ s: q.s, v: q.M })), color: C.moment, fill: P.moment(), cls: 'sk-moment', yc: yd + 34 + HALF + 2 * HALF + 40, flip: 1 },
  ];
  const keys = sol.reactions.map((re) => re.s);
  for (const pn of panels) {
    const vmax = Math.max(...pn.pts.map((q) => Math.abs(q.v)), 1e-9);
    const sc = HALF / vmax;
    const Yv = (v) => pn.yc + pn.flip * v * sc;
    const line = pn.pts.map((q) => `${r1(X(q.s))},${r1(Yv(q.v))}`).join(' ');
    const poly = `${r1(X(pn.pts[0].s))},${r1(pn.yc)} ${line} ${r1(X(pn.pts[pn.pts.length - 1].s))},${r1(pn.yc)}`;
    s += `<polygon class="sk-paper" points="${poly}" fill="${HC.paper}"/>`;
    s += `<polygon class="${pn.cls}-hatch" points="${poly}" fill="${pn.fill}" stroke="${pn.color}" stroke-width="1.3"/>`;
    s += `<line class="sk-beam" x1="${r1(X(0))}" y1="${r1(pn.yc)}" x2="${r1(X(wl.L))}" y2="${r1(pn.yc)}" stroke="${C.beam}" stroke-width="1.4"/>`;
    over += txt(x0 - 6, pn.yc - HALF - 8, pn.title, { size: 11.5, color: C.muted, cls: 'sk-muted', weight: '600' });
    const cand = [];
    if (pn.key === 'V') {
      for (const ks of [...keys, ...(r.soldier ? wl.posts : [])]) {
        const at = pn.pts.filter((q) => Math.abs(q.s - ks) < 1e-9);
        for (const q of at.length >= 2 ? [at[0], at[at.length - 1]] : at) if (Math.abs(q.v) > 0.03 * vmax) cand.push(q);
      }
    } else for (const q of keyValues(pn.pts, [0, ...keys, wl.L], vmax, true)) cand.push(q);
    cand.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    for (const q of cand) {
      const y = Yv(q.v) + (pn.flip * q.v >= 0 ? 12 : -4);
      over += put(X(q.s), y, q.v, pn.color, `${pn.cls}-text`, 'middle', 1);
    }
  }
  const H = panels[1].yc + HALF + 24;
  const aria = L(`Longarine der Lage ${g.name} im Grundriss: Last, Spriesse, Querkraft und Moment`, `Waler of level ${g.name} in plan: load, struts, shear and moment`);
  return `${svgOpen('sk-beamfig sk-hatched', W, H, aria)}${P.svg()}${s}${over}</svg>`;
}
