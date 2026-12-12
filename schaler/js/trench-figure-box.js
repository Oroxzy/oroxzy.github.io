// Schaler – Skizzen der Verbaubox (SVG), Zeichenstil wie die übrigen Grabenskizzen (trench-figure-kit.js):
//   trenchBoxFigure       Schnitt quer zum Graben: Boden, Platten (Grund- und Aufsatzplatte), Streben, Auflast,
//                         Erddruck nach Lehmann, R_k je Platte, Massketten
//   trenchBoxFrontFigure  Ansicht einer Platte von innen: Stützen an den Enden mit den Streben im Schnitt,
//                         Rohrdurchlass L_c × h_c
// Die Lage der Streben über die Plattenhöhe ist schematisch: Die Unterlagen nennen nur h_c, die lichte Höhe unter der
// unteren Strebe (boxStrutLevels). Die Skizzen ändern keine Zahl.
import { L } from './i18n.js';
import { trenchKit, soilKindOf, textWidth, clamp, memberScale, r1, f } from './trench-figure-kit.js';

const STRUT_MM = 120; // gezeichneter Durchmesser der Streben (schematisch, in den Unterlagen nicht angegeben)

// Höhen der Strebenachsen über der Sohle [m], nur in der Grundplatte (die Aufsatzplatte ist auf sie gesteckt):
// untere knapp über h_c, obere 0.35 m unter ihrer Oberkante, wenn mindestens 0.6 m Platz ist
export function boxStrutLevels(b) {
  const low = b.base.hc + STRUT_MM / 2000 + 0.02;
  const up = b.base.H - 0.35;
  return up > low + 0.6 ? [low, up] : [low];
}

const plateText = (p) => (p.kind === 'base' ? L('Grundplatte', 'Base plate') : L('Aufsatzplatte', 'Top plate'));

// ---------- Schnitt quer zum Graben ----------
export function trenchBoxFigure(model, r) {
  const t = model.trench;
  const b = r.box;
  const K = trenchKit('tb');
  const { pal, lw, T } = K;
  const kind = soilKindOf(t);
  const top = t.box.top;
  const over = Math.max(0, b.over); // Platten über Gelände
  const D = b.stack; // Oberkante Platte bis Sohle
  const k = Math.min(340 / D, 130);
  const yTop = 80;
  const Y = (s) => yTop + s * k; // s ab Oberkante der Platten
  const y0 = Y(over);
  const yS = Y(D);
  const yBot = yS + 46;
  const px = memberScale([b.d, STRUT_MM], k, { gain: 2.1, minPx: 6, maxPx: 44 });
  const tw = Math.max(4, px(b.d));
  const ds = Math.max(6, px(STRUT_MM));
  const xH = 24;
  const xDim = 50;
  const xS0 = 76;
  const xL = xS0 + 92;
  const xIn1 = xL + tw;
  const Wt = clamp(t.width * k, 130, 300);
  const xR = xIn1 + Wt;
  const xOut = xR + tw;
  const xE = xOut + 72;
  const xEnd = xE + 44;
  const xLab = xEnd + 10;
  const W = xLab + 150;
  const yb = yBot + 24;
  const H = yb + 34;
  let s = '';
  let ov = '';
  const placed = [];

  // Boden beidseits und unter der Sohle, Gelände und Sohle mit Erdkamm
  s += K.soil(kind, { d: `M${r1(xS0)},${r1(y0)} H${r1(xIn1)} V${r1(yS)} H${r1(xR)} V${r1(y0)} H${r1(xEnd)} V${r1(yBot)}${K.wavy(xEnd, xS0, yBot)} Z` });
  s += K.ground(xS0, xL, y0) + K.ground(xOut, xEnd, y0) + K.ground(xIn1, xR, yS);

  // Auflast p
  if (t.p > 0) {
    for (const [a, c] of [[xS0 + 4, xL - 6], [xOut + 6, xEnd - 2]]) {
      s += K.S.force('load', { points: [[a, y0 - 30], [c, y0 - 30], [c, y0 - 21], [a, y0 - 21]] }, { cls: 'sk-load-hatch', angle: 90 });
      const n = Math.max(3, Math.round((c - a) / 20));
      for (let i = 0; i < n; i++) {
        const x = a + ((c - a) * (i + 0.5)) / n;
        s += K.arrow(x, y0 - 21, x, y0 - 2, pal.load, { width: 1.1, head: 5, cls: 'sk-load' });
      }
    }
    ov += K.label(xOut + 6, y0 - 36, `p = ${f(t.p, 1)} kN/m²`, { ...T.load });
  }

  // Erddruck nach Lehmann rechts: Rechteck von Gelände bis Sohle
  s += K.force('earth', [[xOut, y0], [xE, y0], [xE, yS], [xOut, yS]], 'sk-moment-hatch');
  const nArr = Math.max(3, Math.min(8, Math.round((yS - y0) / 44)));
  for (let i = 0; i < nArr; i++) {
    const y = y0 + ((yS - y0) * (i + 0.5)) / nArr;
    s += K.arrow(xE - 3, y, xOut + 2.5, y, pal.earth, { width: 1.3, head: 6, cls: 'sk-earth' });
  }
  ov += K.label(xOut + 4, yS + 17, `e_ah = ${f(r.eah)} kN/m²`, { ...T.earth });

  // Platten: Grundplatte auf der Sohle, Aufsatzplatte darüber; Blech an der Bodenseite im Schnitt
  const yJoint = yS - b.base.H * k;
  const plates = (xi, side) => {
    const R = (a, c, y1, y2) => ({ x: Math.min(xi + side * a, xi + side * c), y: y1, w: Math.abs(c - a), h: y2 - y1 });
    const skin = clamp(tw * 0.22, 1.6, 3.2);
    let w = '';
    for (const [y1, y2] of top > 0 ? [[yJoint, yS], [Y(0), yJoint]] : [[Y(0), yS]]) {
      w += K.part('steelView', R(0, tw, y1, y2));
      w += K.part('steel', R(tw - skin, tw, y1, y2), { width: lw.thin, hatch: false });
      w += K.part('steel', R(0, skin, y1, y2), { width: lw.thin, hatch: false });
    }
    if (top > 0) w += K.line(xi, yJoint, xi + side * tw, yJoint, { color: pal.ink, width: lw.edge + 0.4, cls: 'sk-beam' });
    return w;
  };
  s += plates(xIn1, -1) + plates(xR, 1);

  // Streben: Kopfplatten an den Platten, Spindel mit Gewinde, Rohr
  const strutAt = (y) => {
    const pw = 3;
    const sl = clamp((xR - xIn1) * 0.18, 10, 26);
    let g = K.line(xIn1 - 2, y, xR + 2, y, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    for (const x of [xIn1, xR - pw]) g += K.part('steel', { x, y: y - ds / 2 - 4, w: pw, h: ds + 8 }, { width: lw.thin, hatch: false });
    g += K.part('steelView', { x: xIn1 + pw, y: y - ds * 0.22, w: sl, h: ds * 0.44 }, { width: lw.thin + 0.2 });
    let th = '';
    for (let x = xIn1 + pw + 2.5; x < xIn1 + pw + sl - 4; x += 2.6) th += `M${r1(x)},${r1(y - ds * 0.22)} l1.2,${r1(ds * 0.44)}`;
    g += `<path class="sk-brace-out" d="${th}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.hatch}"/>`;
    g += K.part('strut', { x: xIn1 + pw + sl, y: y - ds / 2, w: xR - xIn1 - 2 * pw - sl, h: ds });
    return g;
  };
  const levels = boxStrutLevels(b);
  for (const z of levels) s += strutAt(yS - z * k);

  // Rohrdurchlass h_c unter der unteren Strebe
  const yC = yS - b.base.hc * k;
  s += K.vChain(xR - 16, [yC, yS], [f(b.base.hc)]);
  ov += K.labelFree(placed, xR - 24, yC + (yS - yC) * 0.22 + 4, 'h_c', { ...T.muted, anchor: 'end', size: 10.5 });

  // Beschriftung: Strebe über der obersten, System unter der Sohle, R_k je Platte rechts
  const room = xR - xIn1 - 10;
  const sName = L(...b.strut.name);
  const sTxt = textWidth(sName, 10) <= room ? sName : sName.replace(/ mit .*| with .*/, '');
  ov += K.labelFree(placed, (xIn1 + xR) / 2, yS - levels[levels.length - 1] * k - ds / 2 - 9, sTxt, { ...T.muted, anchor: 'middle', size: 10 });
  const sysTxt = `${L(...b.sys.name)} · L = ${f(b.len.L)} m`;
  ov += K.txt(xS0, 16, sysTxt, { ...T.ink, size: 10.5, weight: '600' });
  for (const p of b.plates) {
    const yMid = p.kind === 'base' ? (yJoint + yS) / 2 : (Y(0) + yJoint) / 2;
    s += K.line(xE, yMid, xLab - 2, yMid, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    ov += K.labelFree(placed, xLab, yMid + 4, p.loaded ? `R_k = ${f(p.Rk, 1)} kN/m²` : L('über Gelände', 'above ground'), { ...(p.loaded ? (p.eta > 1 + 1e-9 ? T.react : T.ink) : T.muted), size: 10.5 });
    ov += K.labelFree(placed, xLab, yMid + 18, plateText(p), { ...T.muted, size: 10 });
  }

  // Massketten links: Platten (Aufsatz, Grund), Grabentiefe h; unten lichte Breite und Grabenbreite
  const keys = top > 0 ? [Y(0), yJoint, yS] : [Y(0), yS];
  s += K.vChain(xDim, keys, top > 0 ? [f(top), f(b.base.H)] : [f(b.base.H)], xS0);
  s += K.vChain(xH, [y0, yS], [`h = ${f(t.h)}`]);
  s += K.hChain(yb, [xIn1, xR], [`b = ${f(t.width)}`], yBot - 4);
  s += K.hChain(yb + 20, [xL, xOut], [`≈ ${f(b.gb)}`], yb + 4);
  ov += K.txt(xS0, 32, L('Lage der Streben schematisch (Unterlage: nur h_c)', 'Strut positions schematic (documentation: h_c only)'), { ...T.muted, size: 10 });

  const aria = L('Schnitt quer zum Graben mit Verbaubox: Boden, Platten, Streben, Erddruck nach Lehmann und R_k je Platte', 'Section across the trench with a trench box: soil, plates, struts, earth pressure after Lehmann and R_k per plate');
  return K.svg('sk-section', W, H, aria, s + ov);
}

// ---------- Ansicht einer Platte von innen ----------
export function trenchBoxFrontFigure(model, r) {
  const t = model.trench;
  const b = r.box;
  const K = trenchKit('tbf');
  const { pal, lw, T } = K;
  const kind = soilKindOf(t);
  const top = t.box.top;
  const over = Math.max(0, b.over);
  const D = b.stack;
  const Lp = b.len.L;
  const e = 0.5; // Rand links und rechts [m]
  const k = Math.min(110, 360 / D, 600 / (Lp + 2 * e));
  const x0 = 62;
  const X = (x) => x0 + (x + e) * k;
  const yTop = 52;
  const Y = (s) => yTop + s * k;
  const y0 = Y(over);
  const yS = Y(D);
  const ySoil = yS + 30;
  const xA = X(-e);
  const xB = X(Lp + e);
  const W = xB + 120;
  const H = ySoil + 52;
  let s = '';
  let ov = '';
  const placed = [];
  const px = memberScale([STRUT_MM], k, { gain: 1.3, minPx: 7, maxPx: 22 });
  const ds = px(STRUT_MM);

  // Sohle mit Boden darunter, Gelände als Linie
  s += K.soil(kind, { d: `M${r1(xA)},${r1(yS)} H${r1(xB)} V${r1(ySoil)}${K.wavy(xB, xA, ySoil)} Z` });
  s += K.ground(xA, xB, yS);
  if (over * k > 3) s += K.line(xA, y0, xB, y0, { color: pal.ground, width: lw.thin + 0.3, cls: 'sk-ground', dash: lw.hidden });

  // Platte (Grund und Aufsatz) mit den Stützen an den Enden; Rohrdurchlass L_c zwischen den Stützen
  const yJoint = yS - b.base.H * k;
  const xa = X(0);
  const xb = X(Lp);
  const post = b.len.Lc ? ((Lp - b.len.Lc) / 2) * k : clamp(0.1 * k, 6, 14);
  for (const [y1, y2] of top > 0 ? [[yJoint, yS], [Y(0), yJoint]] : [[Y(0), yS]]) s += K.part('steelView', { x: xa, y: y1, w: xb - xa, h: y2 - y1 }, { width: lw.edge + 0.3 });
  for (const x of [xa, xb - post]) s += K.part('steel', { x, y: Y(0), w: post, h: yS - Y(0) }, { width: lw.edge, hatch: false });
  if (top > 0) s += K.line(xa, yJoint, xb, yJoint, { color: pal.ink, width: lw.edge + 0.4, cls: 'sk-beam' });

  // Streben im Schnitt an beiden Stützen
  const levels = boxStrutLevels(b);
  for (const z of levels) {
    const y = yS - z * k;
    for (const xc of [xa + post / 2, xb - post / 2]) {
      const ro = ds / 2;
      const ri = Math.max(ro - clamp(ro * 0.28, 1.6, 3), 1);
      const circle = (rr, sweep) => `M${r1(xc - rr)},${r1(y)} a${r1(rr)},${r1(rr)} 0 1 ${sweep} ${r1(2 * rr)},0 a${r1(rr)},${r1(rr)} 0 1 ${sweep} ${r1(-2 * rr)},0 Z`;
      s += K.part('strutCut', { d: `${circle(ro, 0)} ${circle(ri, 1)}` }, { hatch: false });
    }
  }
  // Rohrdurchlass: Fläche unter der unteren Strebe zwischen den Stützen, gestrichelt umrandet
  const yC = yS - b.base.hc * k;
  s += `<rect class="sk-level" x="${r1(xa + post)}" y="${r1(yC)}" width="${r1(xb - xa - 2 * post)}" height="${r1(yS - yC)}" fill="none" stroke="${pal.muted}" stroke-width="${lw.thin + 0.2}" stroke-dasharray="${lw.hidden}"/>`;
  ov += K.labelFree(placed, (xa + xb) / 2, (yC + yS) / 2 + 4, b.len.Lc ? L(`Rohrdurchlass L_c × h_c = ${f(b.len.Lc)} × ${f(b.base.hc)} m`, `pipe clearance L_c × h_c = ${f(b.len.Lc)} × ${f(b.base.hc)} m`) : L(`Rohrdurchlass h_c = ${f(b.base.hc)} m`, `pipe clearance h_c = ${f(b.base.hc)} m`), { ...T.muted, anchor: 'middle', size: 10 });

  // Masse: L oben, L_c und h_c, Plattenhöhen links
  s += K.hChain(Y(0) - 22, [xa, xb], [`L = ${f(Lp)}`], Y(0));
  if (b.len.Lc) s += K.hChain(yS + 18 + 30, [xa + post, xb - post], [f(b.len.Lc)], yS);
  s += K.vChain(xb + 24, [yC, yS], [f(b.base.hc)], xb);
  const keys = top > 0 ? [Y(0), yJoint, yS] : [Y(0), yS];
  s += K.vChain(34, keys, top > 0 ? [f(top), f(b.base.H)] : [f(b.base.H)], xa - 6);
  ov += K.labelFree(placed, xb + 40, yS + 4, L('Sohle', 'base'), { ...T.muted, size: 10 });
  if (over * k > 3) ov += K.labelFree(placed, xb + 40, y0 + 4, L('Gelände', 'ground'), { ...T.muted, size: 10 });
  ov += K.txt(xA, 16, L('Ansicht von innen', 'Elevation from inside'), { ...T.muted, size: 10.5, weight: '600' });

  const aria = L('Ansicht einer Platte der Verbaubox von innen: Stützen mit Streben, Rohrdurchlass', 'Elevation of a trench box plate from inside: posts with struts, pipe clearance');
  return K.svg('sk-front', W, H, aria, s + ov);
}
