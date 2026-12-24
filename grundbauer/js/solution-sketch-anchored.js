// Skizzen der mehrfach verankerten Wand (Lösungsweg und Ergebniskarte): Bauzustände, Last und Auflagerkräfte eines
// Zustands, Momentenlinien mit Hüllkurve, Nachweis des Fussauflagers. Alles massstäblich aus dem Ergebnis von
// anchored-wall.js (sheet.beam). Bausteine und Stile: solution-sketch.js; solution-sheet.js importiert dieses Modul.
// Läuft ohne DOM (Node-Tests: tests-sketch.js, tests-anchored.js).
import { L } from './i18n.js';
import { momentLine, clipLoads, addLoads, PASSIVE_FACTOR } from './anchored-wall.js';
import {
  EPS, fin, num, r1, clamp, nf, P, HL, viewWidth, readable, richWidth, Labels, ln, pl, pg, rectPts, arrow, dimV, dimVLabel, areaFill,
  soilFill, soilBook, terrain, waterMark, svgRoot, skg, labIn, registerSketches,
} from './solution-sketch.js';

const pile = (x, y1, y2) => pg(rectPts(x - 1.6, y1, x + 1.6, y2), { fill: P.pile, stroke: P.ink, w: 0.6, cls: 'gb-pile' });
// Anker: Zugglied schräg in den Boden mit Verpresskörper, Kopf an der Wand
const tendon = (x, y, len) => ln(x, y, x + len, y + len * 0.21, P.ink, { w: 1 }) + ln(x + len * 0.62, y + len * 0.13, x + len, y + len * 0.21, P.ink, { w: 3, cap: 'round' })
  + `<rect x="${r1(x - 4)}" y="${r1(y - 2.5)}" width="3.4" height="5" fill="${P.ink}"/>`;
const stageName = (nr) => (nr === 0 ? L('Voraushub', 'First excavation') : L(`Bauzustand ${nr}`, `Stage ${nr}`));
// Text unter dem Bild, am Wort umbrochen
function note(lab, x, y, content) {
  const size = readable(9);
  let line = '';
  let row = 0;
  const flush = () => { lab.put([{ x, y: y + row * (size + 2.5) }], line, { size, color: P.muted, force: true }); row += 1; line = ''; };
  for (const word of String(content).split(' ')) {
    if (line && x + richWidth(`${line} ${word}`, size) > lab.W - 5) flush();
    line = line ? `${line} ${word}` : word;
  }
  if (line) flush();
}

// Schichten einer Seite als Bänder [z0, z1] von der Tiefe from bis to; die letzte reicht bis unten
function soilBands(model, side, from, to) {
  const layers = (model && Array.isArray(model.layers) ? model.layers : []).filter((l) => l && l.side === side && fin(l.h) && l.h > 0);
  const out = [];
  let z = from;
  layers.forEach((layer, i) => {
    const end = i === layers.length - 1 ? to : Math.min(to, z + layer.h);
    if (end - z > EPS) out.push({ layer, z0: z, z1: end });
    z = Math.max(z, end);
  });
  return out;
}

// Alle Bauzustände nebeneinander: Boden, Aushub, gesetzte Anker, Wand in ihrer Länge
const edge = (x0, y0, x1, y1) => ln(x0, y0, x1, y1, P.layerLine, { w: 0.6, op: 0.55 });
function stagesSketch(d) {
  const wall = d.sheet.beam;
  const H = d.sheet.H;
  const D = H + Math.max(num(d.sheet.T), 0.05 * H);
  const book = soilBook(d.model);
  const back = soilBands(d.model, 'active', 0, D * 1.06);
  const own = soilBands(d.model, 'passive', H, D * 1.06);
  // vor der Wand: gewachsener Boden wie dahinter; eigene passive Schichten gelten erst unter der Endsohle
  const front = own.length ? [...back.filter((b) => b.z0 < H).map((b) => ({ ...b, z1: Math.min(b.z1, H) })), ...own] : back;
  const W = viewWidth(300);
  const list = wall.table;
  const per = list.length <= 4 ? list.length : 3;
  const wB = (W - 8) / per;
  const hB = 96;
  const row = hB + 30;
  const lab = new Labels(W);
  let body = '';
  const text = [];
  list.forEach((t, i) => {
    const x0 = 4 + (i % per) * wB;
    const y0 = 10 + Math.floor(i / per) * row;
    const s = hB / (D * 1.06);
    const Y = (z) => y0 + z * s;
    const x = x0 + wB * 0.44;
    const [xl, xr] = [x0 + 3, x0 + wB - 5];
    // Schichten ohne Umriss, nur Schichtgrenzen und Rahmen: Eine Kante unter dem Wandfuss sähe aus wie die Wand selbst.
    // Gleicher Boden auf beiden Seiten ist eine Fläche, damit das Muster unter dem Fuss durchläuft
    const band = (b, xa, xb, from) => {
      const a = Math.max(b.z0, from);
      if (!(b.z1 - a > EPS)) return '';
      return soilFill(rectPts(xa, Y(a), xb, Y(b.z1)), book(b.layer.id, b.layer), { op: 0.6, edge: false }) + (a > from + EPS ? edge(xa, Y(a), xb, Y(a)) : '');
    };
    const both = own.length ? H + D : t.h; // eigene passive Schichten: links und rechts verschieden
    let one = back.map((b) => band({ ...b, z1: Math.min(b.z1, both) }, x, xr, 0)).join('')
      + (own.length ? front.map((b) => band(b, xl, x, t.h)).join('') : back.map((b) => band(b, xl, xr, t.h)).join(''))
      + (own.length ? '' : back.filter((b) => Math.abs(b.z0 - t.h) < EPS && t.h > EPS).map(() => edge(x, Y(t.h), xr, Y(t.h))).join(''))
      + edge(xl, Y(t.h), xl, Y(D * 1.06)) + edge(xl, Y(D * 1.06), xr, Y(D * 1.06)) + edge(xr, Y(0), xr, Y(D * 1.06));
    one += terrain(x, Y(0), x0 + wB - 5, Y(0), { comb: false }) + terrain(x0 + 3, Y(t.h), x, Y(t.h), { comb: false });
    if (t.h < H - EPS) one += ln(x0 + 3, Y(H), x, Y(H), P.ink, { w: 1, dash: '4 2.5' });
    wall.anchors.slice(0, t.nr).forEach((z) => { one += tendon(x, Y(z), wB * 0.38); });
    one += pile(x, Y(0) - 3, Y(D));
    body += skg(`s${t.nr}`, one);
    labIn(lab, `s${t.nr}`, () => {
      lab.put([{ x: x0 + wB / 2, y: y0 + hB + 12, anchor: 'middle' }], `${t.nr}: h = ${nf(t.h, 2)}`, { size: 10, color: P.ink, weight: t.last ? 700 : 600 });
    });
    text.push(`${stageName(t.nr)} ${nf(t.h, 2)} m`);
  });
  return svgRoot(W, lab.bottom + 6, body + lab.svg, `${L('Skizze der Bauzustände mit Aushubtiefe', 'Sketch of the construction stages with excavation depth')}: ${text.join(', ')}.`);
}

// Last und Auflagerkräfte eines Zustands: links die Kräfte A_1 … A_n und B, rechts umgelagerter Erddruck und Wasser
function loadSketch(d) {
  const wall = d.sheet.beam;
  const stage = d.stage || wall.final;
  if (!stage || stage.kind !== 'beam') return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const W = viewWidth(290);
  const { h, zFoot } = stage;
  const x = W * 0.47;
  const zBot = zFoot + 0.1 * h;
  const maxH = 178;
  const top = 18;
  const s = maxH / zBot;
  const Y = (z) => top + z * s;
  const lab = new Labels(W);
  const wide = W - x - 14;
  const soil = clipLoads(stage.soil, 0, h, false);
  const both = addLoads([{ segs: stage.loads }], 0, zFoot).filter((p) => p.z1 - p.z0 > 1e-6);
  const pMax = Math.max(...both.map((p) => Math.max(Math.abs(p.p0), Math.abs(p.p1))), EPS);
  const k = (wide * 0.86) / pMax;
  const X = (p) => x + 3 + p * k;
  let body = terrain(x, Y(0), W - 4, Y(0), { comb: false }) + terrain(4, Y(h), x, Y(h));
  // Erddruck an der Wand, Wasser (und unter der Sohle der Rest) aussen daran
  const poly = (segs, base) => {
    const outer = [];
    const inner = [];
    for (const p of segs) {
      const b0 = base ? base(p.z0 + 1e-7) : 0;
      const b1 = base ? base(p.z1 - 1e-7) : 0;
      inner.push([X(b0), Y(p.z0)], [X(b1), Y(p.z1)]);
      outer.push([X(p.p0), Y(p.z0)], [X(p.p1), Y(p.z1)]);
    }
    return [...outer, ...inner.reverse()];
  };
  const soilAt = (z) => { const p = soil.find((q) => z >= q.z0 - 1e-6 && z <= q.z1 + 1e-6); return p ? p.p0 + ((p.p1 - p.p0) * (z - p.z0)) / (p.z1 - p.z0) : 0; };
  body += skg('e', areaFill(poly(soil), P.active));
  const upper = both.filter((p) => p.z1 <= h + 1e-6 && (p.p0 - soilAt(p.z0 + 1e-7) > 1e-3 || p.p1 - soilAt(p.z1 - 1e-7) > 1e-3));
  if (upper.length) body += skg('w', areaFill(poly(upper, soilAt), P.water));
  const under = both.filter((p) => p.z0 >= h - 1e-6);
  if (under.length) body += skg('u', areaFill(poly(under), P.active, { op: 0.12 }));
  body += pile(x, Y(0) - 4, Y(zFoot) + 4);
  lab.block(x - 3, Y(0) - 4, x + 3, Y(zFoot) + 4);
  lab.blockLine([...both.flatMap((p) => [[X(p.p0), Y(p.z0)], [X(p.p1), Y(p.z1)]])], 1.5);
  lab.block(4, Y(h) - 1.5, x, Y(h) + 5);
  lab.block(x, Y(0) - 1.5, W - 4, Y(0) + 1.5);
  // Kräfte: Pfeile zur Wand hin (sie halten sie zurück), nach Grösse
  const big = Math.max(...stage.anchors.map((a) => a.A), Math.abs(stage.B), EPS);
  const size = 10;
  const force = (id, z, value, name) => {
    const len = 16 + 26 * clamp(Math.abs(value) / big, 0, 1);
    const y = Y(z) + (id === 'B' && z <= h + EPS ? 9 : 0); // Fuss in der Sohle: Pfeil unter der Geländelinie
    if (Math.abs(value) > 1e-6) body += skg(id, value > 0 ? arrow(x - 4 - len, y, x - 3, y, P.result, { w: 2, head: 7 }) : arrow(x - 3, y, x - 4 - len, y, P.result, { w: 2, head: 7 }));
    lab.block(x - 4 - len, y - 3, x, y + 3);
    const t = `${name} = ${nf(value, dd)}`;
    labIn(lab, id, () => lab.put([{ x: x - 8 - len, y: y + 3.5, anchor: 'end' }, { x: x - 6, y: y - 6, anchor: 'end' }, { x: x - 6, y: y + 14, anchor: 'end' }, { x: x - 6, y: y + 24, anchor: 'end' }], t, { size, color: P.result, weight: 700 }));
  };
  stage.anchors.forEach((a) => force(`A${a.nr}`, a.z, a.A, `A_${a.nr}`));
  force('B', zFoot, stage.B, 'B');
  // Ordinaten
  labIn(lab, 'e', () => lab.put([{ x: X(stage.e) + 4, y: Y(h * 0.3) }, { x: X(stage.e) + 4, y: Y(h * 0.18) }, { x: X(stage.e / 2), y: Y(h * 0.45), anchor: 'middle' }, { x: X(0) + 6, y: Y(h * 0.55) }], `e = ${nf(stage.e, dd)}`, { size, color: P.active, weight: 600 }));
  if (stage.w > EPS) {
    const xw = X(soilAt(h - 1e-6) + stage.w);
    labIn(lab, 'w', () => lab.put([{ x: xw, y: Y(h) + 14, anchor: 'end' }, { x: W - 5, y: Y(h) + 14, anchor: 'end' }, { x: W - 5, y: Y(h) - 14, anchor: 'end' }, { x: W - 5, y: Y(h) + 26, anchor: 'end' }], `w = ${nf(stage.w, dd)}`, { size, color: P.water, weight: 600 }));
    const gws = d.sheet.gws;
    if (fin(gws) && gws > 0) body += ln(W - 34, Y(gws), W - 6, Y(gws), P.water, { w: 1 }) + waterMark(W - 20, Y(gws));
  }
  lab.put([{ x: 5, y: 10 }], `${stageName(stage.nr)}, ${stage.figure === 'trap' ? L('Trapez', 'trapezium') : L('Rechteck', 'rectangle')}`, { size: 9.5, color: P.muted, weight: 600 });
  const aria = `${L('Skizze der Last und der Auflagerkräfte', 'Sketch of the load and the support forces')}, ${stageName(stage.nr)}: e = ${nf(stage.e, dd)} kN/m²${stage.w > EPS ? `, w = ${nf(stage.w, dd)} kN/m²` : ''}, `
    + `${stage.anchors.map((a) => `A_${a.nr} = ${nf(a.A, dd)}`).join(', ')}, B = ${nf(stage.B, dd)} kN/m.`;
  return svgRoot(W, Math.max(Y(zBot), lab.bottom) + 5, body + lab.svg, aria);
}

// Momentenlinien aller Zustände (dünn) und die massgebende (kräftig), massstäblich; links Feldmoment (Zug auf der
// Luftseite), rechts Stützmoment (Zug auf der Erdseite)
function momentSketch(d) {
  const wall = d.sheet.beam;
  const H = d.sheet.H;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const best = d.stage || wall.Mstage;
  const lines = wall.stages.map((stage) => ({ stage, pts: momentLine(stage) })).filter((l) => l.pts.length > 1);
  const deep = Math.max(H, ...lines.map((l) => l.pts[l.pts.length - 1][0]));
  const W = viewWidth(290);
  const top = 26;
  const s = 178 / (deep * 1.04);
  const Y = (z) => top + z * s;
  const all = lines.flatMap((l) => l.pts.map((p) => p[1]));
  const pos = Math.max(0, ...all);
  const neg = Math.max(0, ...all.map((v) => -v));
  const room = W - 100;
  const k = room / Math.max(pos + neg, EPS);
  const x = clamp(50 + pos * k, W * 0.3, W * 0.7);
  const X = (m) => x - m * k;
  const lab = new Labels(W);
  // Aushub des massgebenden Zustands; die Endsohle gestrichelt, wenn er sie noch nicht erreicht hat
  const dug = fin(best.h) ? best.h : H;
  let body = terrain(x, Y(0), W - 4, Y(0), { comb: false }) + terrain(4, Y(dug), x, Y(dug), { comb: false });
  if (dug < H - EPS) body += ln(4, Y(H), x, Y(H), P.muted, { w: 0.7, dash: '3 2' });
  const main = lines.find((l) => l.stage === best) || lines[0];
  for (const l of lines) if (l !== main) body += pl(l.pts.map(([z, m]) => [X(m), Y(z)]), P.muted, { w: 0.8 });
  const pts = main.pts.map(([z, m]) => [X(m), Y(z)]);
  body += skg('M', pg([[x, Y(0)], ...pts, [x, pts[pts.length - 1][1]]], { fill: P.result, op: 0.16 }) + pl(pts, P.result, { w: 1.8 }));
  // Lagen, die im massgebenden Zustand noch nicht gesetzt sind: blass
  const set = (i) => i < best.nr;
  wall.anchors.forEach((z, i) => {
    body += set(i) ? tendon(x, Y(z), 26) : `<g opacity="0.35">${tendon(x, Y(z), 26)}</g>`;
    lab.block(x, Y(z) - 2, x + 27, Y(z) + 8);
  });
  const names = () => wall.anchors.forEach((z, i) => {
    lab.put([{ x: W - 5, y: Y(z) + 3.5, anchor: 'end' }, { x: x + 31, y: Y(z) + 9 }, { x: x + 31, y: Y(z) - 3 }, { x: x - 8, y: Y(z) - 4, anchor: 'end' }], `A_${i + 1}`, { size: 9.5, color: P.muted, weight: 600 });
  });
  body += ln(x, Y(0) - 4, x, Y(deep) + 3, P.ink, { w: 2.2 });
  lab.block(x - 2, Y(0) - 4, x + 2, Y(deep) + 3);
  const xM = X(best.M);
  const yM = Y(best.Mz);
  body += skg('M', `<circle cx="${r1(xM)}" cy="${r1(yM)}" r="2.6" fill="${P.result}"/>` + ln(x, yM, xM, yM, P.result, { w: 1 }));
  lab.blockLine(pts, 1.5);
  lab.put([{ x: 5, y: 10 }], `${L('massgebend', 'governing')}: ${stageName(best.nr)}${best.figure ? `, ${best.figure === 'trap' ? L('Trapez', 'trapezium') : L('Rechteck', 'rectangle')}` : ''}`, { size: 9.5, color: P.muted, weight: 600 });
  note(lab, 5, Y(deep) + 17, L('dünn: die übrigen Bauzustände', 'thin: the other stages'));
  const left = best.M > 0;
  const out = { x: left ? xM - 6 : xM + 6, anchor: left ? 'end' : 'start' };
  // in der Fläche, über oder unter der Linie zum Wert
  const within = [10, 18, 26, 34].flatMap((g) => [-4, 12].map((dy) => ({ x: left ? xM + g : xM - g, y: yM + dy, anchor: left ? 'start' : 'end' })));
  labIn(lab, 'M', () => lab.put([{ ...out, y: yM + 3.5 }, { ...out, y: yM - 8 }, { ...out, y: yM + 16 }, ...within, { x: left ? 5 : W - 5, y: yM - 12, anchor: left ? 'start' : 'end' }, { x: left ? 5 : W - 5, y: yM + 18, anchor: left ? 'start' : 'end' },
    { ...out, y: yM - 20 }, { ...out, y: yM + 28 }, { ...out, y: yM - 32 }, { ...out, y: yM + 40 }, { x: 5, y: lab.bottom + 11 }], `M_{max} = ${nf(Math.abs(best.M), dd)}`, { size: 10, color: P.result, weight: 700 }));
  names();
  const aria = `${L('Momentenlinien aller Bauzustände, massgebend', 'Moment diagrams of all stages, governing')}: ${stageName(best.nr)}, M_max = ${nf(Math.abs(best.M), dd)} kNm/m ${L('in der Tiefe', 'at the depth')} ${nf(best.Mz, 2)} m `
    + `(${left ? L('Feldmoment', 'span moment') : L('Stützmoment am Anker', 'support moment at the anchor')}).`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Halt des Fussauflagers im massgebenden Zustand: links der Erdwiderstand durch 1.5, rechts Erd- und Wasserdruck von hinten
// (mal γ_G), dazu B im Auflager, die Tiefe z_0 des Gleichgewichts und die nötige Einbindung t
function footSketch(d) {
  const wall = d.sheet.beam;
  const stage = d.stage || wall.TreqStage;
  if (!stage || stage.kind !== 'beam' || !stage.support || !fin(stage.Dreq) || !(stage.Dreq - stage.h > 0.05)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const zero = wall.foot === 'zero';
  const W = viewWidth(290);
  const h = stage.h;
  const { D0 } = stage.support;
  const D = Math.max(stage.Dreq, D0);
  const zT = Math.max(0, h - 0.25 * (D - h));
  const s = 150 / (D * 1.02 - zT);
  const top = 20;
  const Y = (z) => top + (z - zT) * s;
  const x = W * 0.54;
  const lab = new Labels(W);
  const p = stage.pressures;
  const back = addLoads([{ segs: p.active, f: wall.gammaG }, { segs: p.water, f: wall.gammaG }], h, D0);
  const front = addLoads([{ segs: p.passive, f: 1 / PASSIVE_FACTOR }], h, D0);
  const max = Math.max(EPS, ...back.map((q) => Math.max(q.p0, q.p1)), ...front.map((q) => Math.max(q.p0, q.p1)));
  const k = (W * 0.36) / max;
  // Beim Lastnullpunkt zählt für das Gleichgewicht nur, was unter z_F liegt: darüber blass
  const zA = zero ? Math.min(Math.max(stage.zFoot, h), D0) : h;
  const area = (list, side, z0, z1) => { const segs = clipLoads(list, z0, z1); return [[x, Y(z0)], ...segs.flatMap((q) => [[x + side * q.p0 * k, Y(q.z0)], [x + side * q.p1 * k, Y(q.z1)]]), [x, Y(z1)]]; };
  const pale = (list, side, color) => (zA > h + EPS ? pg(area(list, side, h, zA), { fill: color, op: 0.08, stroke: color, w: 0.6, sop: 0.6 }) : '');
  let body = terrain(4, Y(h), x, Y(h));
  if (front.length) body += pale(front, -1, P.passive) + (D0 > zA + EPS ? skg('R', areaFill(area(front, -1, zA, D0), P.passive)) : '');
  if (back.length) body += pale(back, 1, P.active) + (D0 > zA + EPS ? skg('S', areaFill(area(back, 1, zA, D0), P.active)) : '');
  body += pile(x, Y(zT), Y(stage.Dreq));
  lab.block(x - 3, Y(zT), x + 3, Y(stage.Dreq));
  lab.block(4, Y(h) - 1.5, x, Y(h) + 5);
  if (front.length) lab.blockLine(area(front, -1, h, D0).slice(1, -1), 1.5);
  if (back.length) lab.blockLine(area(back, 1, h, D0).slice(1, -1), 1.5);
  if (stage.B > EPS) {
    const y = Y(stage.zFoot);
    body += skg('B', arrow(x + 48, y, x + 4, y, P.result, { w: 2, head: 7 }));
    lab.block(x, y - 4, x + 48, y + 4);
    labIn(lab, 'B', () => lab.put([{ x: x + 52, y: y - 1 }, { x: x + 8, y: y - 8 }, { x: x + 52, y: y - 12 }, { x: x + 52, y: y + 12 }], `B = ${nf(stage.B, dd)}`, { size: 10, color: P.result, weight: 700 }));
  }
  // Tiefen: links aussen die nötige Einbindung, daneben die Tiefe des Gleichgewichts
  const depth = (id, xd, z, name) => {
    const y = Y(z);
    body += skg(id, ln(x - 30, y, x + 30, y, HL(), { w: 1.2, dash: '4 2' }) + dimV(xd, Y(h), y, { color: HL(), ext: [[x - 4, y]] }));
    lab.block(xd - 2, Y(h), xd + 2, y);
    lab.block(x - 30, y - 1, x + 30, y + 1);
    labIn(lab, id, () => dimVLabel(lab, xd, Y(h), y, `${name} = ${nf(z - h, 2)}`, { color: HL(), size: 9.5, side: 'right' }));
  };
  if (stage.Dreq > D0 + EPS) depth('t', 32, D0, 't_0');
  depth('t', 12, stage.Dreq, stage.last ? `T_{${L('erf', 'req')}}` : 't');
  const names = zero
    ? [`e_{ph} / ${PASSIVE_FACTOR}`, `${wall.gammaG === 1 ? '' : 'γ_G · '}${stage.w > EPS ? wall.gammaG === 1 ? 'e_{ah} + w' : '(e_{ah} + w)' : 'e_{ah}'}`]
    : [`R = ${nf(stage.support.R, dd)}`, `S = ${nf(stage.support.S, dd)}`];
  const yN = Y(D) + 14;
  labIn(lab, 'R', () => lab.put([{ x: x - 8, y: yN, anchor: 'end' }, { x: 5, y: yN }, { x: 5, y: Y(h) - 7 }], names[0], { size: 10, color: P.passive, weight: 700 }));
  labIn(lab, 'S', () => lab.put([{ x: x + 8, y: yN }, { x: W - 5, y: yN, anchor: 'end' }], names[1], { size: 10, color: P.active, weight: 700 }));
  const aria = `${L('Skizze zum Fussauflager', 'Sketch of the toe support')}, ${stageName(stage.nr)}: B = ${nf(stage.B, dd)} kN/m, ${L('nötige Einbindung', 'required embedment')} ${nf(stage.Dreq - h, 2)} m${zero ? '' : `, R = S = ${nf(stage.support.R, dd)} kN/m`}.`;
  return svgRoot(W, Math.max(Y(D) + 6, lab.bottom + 4), body + lab.svg, aria);
}

const ready = (data) => Boolean(data && data.sheet && data.sheet.beam && data.sheet.beam.final && data.sheet.beam.table.length);
registerSketches({
  wallStages: (data) => (ready(data) ? stagesSketch(data) : ''),
  wallLoad: (data) => (ready(data) ? loadSketch(data) : ''),
  wallMoment: (data) => (ready(data) ? momentSketch(data) : ''),
  wallFoot: (data) => (ready(data) ? footSketch(data) : ''),
});
