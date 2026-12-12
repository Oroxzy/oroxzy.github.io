// Schaler – Skizze der einseitigen Baugrube (SVG): Schnitt quer zur Wand mit Boden hinter der Wand, Verbau (Dielen
// bzw. Spundbohlen oder Rühlwand), Longarinen im Schnitt, Schrägsteifen in Ansicht bis zum Betonfundament
// (Widerlager) in der Sohle, Auflast, Erddruck nach Lehmann, Lagerkräfte, Kräfte am Fundament, Massketten.
// Gleicher Zeichenstil und gleicher Höhenmassstab wie die übrigen Grabenskizzen (trenchFrame in trench-figure.js,
// Bauteile mit memberScale aus trench-figure-kit.js); waagrecht im selben Massstab wie senkrecht. Die Baugrube links
// ist bei c + l_F + 0.5 m abgebrochen (Breite B als Text). Die Skizze ändert keine Zahl.
import { L } from './i18n.js';
import { trenchKit, memberGeo, soilKindOf, unitsOf, clamp, memberScale, r1, f } from './trench-figure-kit.js';

// Platz links vom Fundament bis zum Bruch der Baugrube [m]
export const PIT_MARGIN = 0.3;
// grösste Breite der Baugrube in der Skizze (Fundament, Abstand c, Rand) in px
export const PIT_SPAN_PX = 250;

export function trenchPitFigure(model, r, frame) {
  const t = model.trench;
  const K = trenchKit('tp');
  const { S, pal, lw, T } = K;
  const U = unitsOf(r);
  const G = memberGeo(t);
  const kind = soilKindOf(t);
  const { D, k, yTop } = frame;
  const Y = (s) => yTop + s * k; // s ab Wandkopf
  const y0 = Y(t.top);
  const yS = Y(D);
  const emb = t.foot === 'fixed' ? 30 : t.foot === 'pinned' ? 10 : 0;
  const a = t.abut;
  const geo = r.rake;
  const yBot = Math.max(yS + 46, yS + a.emb * k + 22);
  // Bauteile: ein Massstab für Wand, Longarine und Steife
  const count = Math.max(1, t.waler.count || 1);
  const wallH = r.soldier ? G.post.h : G.sheet.h;
  const px = memberScale([wallH, G.waler.h, count * G.waler.b, G.strut.h], k, { gain: 2.1, minPx: 6, maxPx: 44 });
  const tw = Math.max(4, px(wallH));
  const hw = Math.max(6, px(G.waler.h));
  const bw = Math.max(4, px(G.waler.b));
  const tfw = clamp(hw * 0.16, 1.2, 3.6);
  const tww = Math.max(1, tfw * 0.7);
  const ds = Math.max(5, px(G.strut.h));
  // x: Massketten, Baugrube (abgebrochen), Wand, Boden mit Erddruck, Lagerkräfte
  const xH = 24;
  const xDim = 50;
  const xP0 = 76;
  const xIn = xP0 + (geo.c + a.l + PIT_MARGIN) * k; // Wand innen (Baugrubenseite)
  const xOut = xIn + tw;
  const xF1 = xIn - geo.c * k; // Vorderkante Fundament (wandseitig)
  const xF0 = xF1 - a.l * k;
  const ySeat = yS - geo.hs * k; // Oberkante Fundament = Fuss der Steifen
  const yFb = yS + a.emb * k; // Unterkante Fundament
  const ePx = 72;
  const xE = xOut + ePx;
  const xEnd = xE + 44;
  const xLab = xEnd + 10;
  const W = xLab + 112;
  const yb = yBot + 24;
  const H = yb + 34;
  let s = '';
  let over = '';
  const placed = [];

  // Boden hinter der Wand und unter der Sohle (links Bruchkante der Baugrube), Gelände und Sohle mit Erdkamm
  s += K.soil(kind, { d: `M${r1(xP0)},${r1(yS)} H${r1(xIn)} V${r1(y0)} H${r1(xEnd)} V${r1(yBot)}${K.wavy(xEnd, xP0, yBot)} Z` });
  s += K.ground(xOut, xEnd, y0) + K.ground(xP0, xF0, yS) + K.ground(xF1, xIn, yS);
  s += `<path class="sk-break" d="M${r1(xP0)},${r1(yS - 16)} V${r1(yBot)}" fill="none" stroke="${pal.muted}" stroke-width="${lw.thin}" stroke-dasharray="${lw.axis}"/>`;

  // Fundament (Ortbeton im Schnitt), die Steifen stehen an der wandseitigen Oberkante
  s += S.area('concrete', { x: xF0, y: ySeat, w: xF1 - xF0, h: yFb - ySeat }, { cls: 'sk-conc', width: lw.cut });

  // Auflast p hinter der Wand
  if (t.p > 0) {
    const [xa1, xb1] = [xOut + 6, xEnd - 2];
    s += K.S.force('load', { points: [[xa1, y0 - 30], [xb1, y0 - 30], [xb1, y0 - 21], [xa1, y0 - 21]] }, { cls: 'sk-load-hatch', angle: 90 });
    const n = Math.max(3, Math.round((xb1 - xa1) / 20));
    for (let i = 0; i < n; i++) {
      const x = xa1 + ((xb1 - xa1) * (i + 0.5)) / n;
      s += K.arrow(x, y0 - 21, x, y0 - 2, pal.load, { width: 1.1, head: 5, cls: 'sk-load' });
    }
    over += K.label(xOut + 6, y0 - 36, `p = ${f(t.p, 1)} kN/m²`, { ...T.load });
  }

  // Erddruck nach Lehmann: Rechteck von Gelände bis Sohle
  s += K.force('earth', [[xOut, y0], [xE, y0], [xE, yS], [xOut, yS]], 'sk-moment-hatch');
  const nArr = Math.max(3, Math.min(8, Math.round((yS - y0) / 44)));
  for (let i = 0; i < nArr; i++) {
    const y = y0 + ((yS - y0) * (i + 0.5)) / nArr;
    s += K.arrow(xE - 3, y, xOut + 2.5, y, pal.earth, { width: 1.3, head: 6, cls: 'sk-earth' });
  }
  over += K.label(xOut + 4, yS + 17, `e_ah = ${f(r.eah)} kN/m²`, { ...T.earth });

  // Wand (Innenseite xIn, Boden rechts)
  if (!r.soldier) {
    const tc = clamp(tw * 0.3, 2, 3.2);
    s += K.part('steelView', { x: xIn, y: Y(0), w: tw, h: yS + emb - Y(0) });
    s += K.part('steel', { x: xIn + tw - tc, y: Y(0), w: tc, h: yS + emb - Y(0) }, { width: lw.thin, hatch: false });
  } else {
    const tf = clamp(tw * 0.17, 2.4, 3.6);
    const bt = clamp(tw * 0.34, 5, 8);
    if (t.top > 0) {
      s += K.part('steelView', { x: xIn, y: Y(0), w: tw, h: y0 - Y(0) });
      s += K.line(xIn + tw - tf, Y(0), xIn + tw - tf, y0, { color: pal.steelLine, cls: 'sk-brace-out' });
    }
    s += `<path class="sk-brace-out" d="M${r1(xIn + tw - tf)},${r1(y0)} V${r1(yS + emb)} M${r1(xIn + tw)},${r1(y0)} V${r1(yS + emb)} H${r1(xIn + tf)}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}" stroke-dasharray="${lw.hidden}"/>`;
    const yB0 = t.top > 0 ? y0 - Math.min(5, t.top * k) : y0;
    const nB = Math.max(1, Math.round((yS - yB0) / clamp(0.22 * k, 11, 24)));
    for (let i = 0; i < nB; i++) s += K.part('timber', { x: xIn + tf, y: yB0 + ((yS - yB0) * i) / nB, w: bt, h: (yS - yB0) / nB }, { width: lw.edge });
    s += K.part('steelView', { x: xIn, y: Y(0), w: tf, h: yS + emb - Y(0) }, { width: lw.edge });
  }
  if (r.wall.foot && t.foot === 'fixed') {
    let d = '';
    for (let y = yS + 5; y <= yS + emb - 2; y += 6) d += `M${r1(xIn - 1)},${r1(y)} l-5,4 M${r1(xOut + 1)},${r1(y)} l5,4`;
    s += `<path class="sk-beam" d="${d}" fill="none" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
  } else if (r.wall.foot) s += `<g class="sk-support"><path class="sk-paper" d="M${r1(xIn)},${r1(yS - 6)} l-10,-6 v12 Z" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.edge}" stroke-linejoin="round"/></g>`;

  // Longarine im Schnitt an der Innenseite (in die Baugrube, d = −1), mit Konsole
  const half = (count * bw + (count - 1) * 2) / 2;
  const walerCut = (yc) => {
    let w = `<path class="sk-part" d="M${r1(xIn)},${r1(yc + half)} h${r1(-hw * 0.85)} L${r1(xIn)},${r1(yc + half + hw * 0.7)} Z" fill="${pal.paper}" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}" stroke-linejoin="round"/>`;
    for (let i = 0; i < count; i++) {
      const y1 = yc - half + i * (bw + 2);
      const P = G.waler.kind === 'U'
        ? [[0, 0], [hw, 0], [hw, bw], [hw - tfw, bw], [hw - tfw, tww], [tfw, tww], [tfw, bw], [0, bw]]
        : [[0, 0], [tfw, 0], [tfw, bw / 2 - tww / 2], [hw - tfw, bw / 2 - tww / 2], [hw - tfw, 0], [hw, 0], [hw, bw], [hw - tfw, bw], [hw - tfw, bw / 2 + tww / 2], [tfw, bw / 2 + tww / 2], [tfw, bw], [0, bw]];
      w += K.part('steel', { points: P.map(([u, v]) => [xIn - u, y1 + v]) }, { width: lw.edge, hatch: false });
    }
    return w;
  };

  // Schrägsteife in Ansicht von (xa, ya) am Kopf bis (xb, yb2) am Fundament: Kopfplatten, Rohr bzw. Walzprofil
  const raker = (xa, ya, xb, yb2) => {
    const Ls = Math.hypot(xb - xa, yb2 - ya);
    const cx = (xa + xb) / 2;
    const cy = (ya + yb2) / 2;
    const x1 = cx - Ls / 2;
    const x2 = cx + Ls / 2;
    const pw = 3;
    let g = K.line(x1 - 6, cy, x2 + 6, cy, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    g += K.part('strut', { x: x1 + pw, y: cy - ds / 2, w: Ls - 2 * pw, h: ds });
    if (G.strut.kind !== 'CHS') {
      const tfs = clamp(ds * 0.16, 1.8, 3);
      for (const y of [cy - ds / 2 + tfs, cy + ds / 2 - tfs]) g += K.line(x1 + pw, y, x2 - pw, y, { color: pal.brace, cls: 'sk-brace-in' });
    }
    for (const x of [x1, x2 - pw]) g += K.part('steel', { x, y: cy - ds / 2 - 3.5, w: pw, h: ds + 7 }, { width: lw.thin, hatch: false });
    const ang = (Math.atan2(yb2 - ya, xb - xa) * 180) / Math.PI;
    return `<g transform="rotate(${r1(ang)} ${r1(cx)} ${r1(cy)})">${g}</g>`;
  };

  const xa = xIn - hw; // Kopf der Steife an der Longarine
  const lvs = r.wall.levels;
  lvs.forEach((lv, i) => {
    const y = Y(lv.s);
    s += walerCut(y);
    s += raker(xa, y, xF1, ySeat);
    s += `<circle class="sk-pin" cx="${r1(xa)}" cy="${r1(y)}" r="2.6" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
    const xm = (xa + xF1) / 2;
    const ym = (y + ySeat) / 2;
    // Name der Lage unter der Steife (rechts unten ist bis zur Wand frei), Neigung darüber links
    over += K.labelFree(placed, xm + ds / 2 + 6, ym + ds / 2 + 10, lv.name, { ...T.brace, anchor: 'start', weight: '600', size: 12 });
    const u = 0.3 + 0.15 * i;
    over += K.labelFree(placed, xF1 + (xa - xF1) * u - ds / 2 - 6, ySeat + (y - ySeat) * u - ds / 2 - 4, `α_${lv.name} = ${f(lv.rake.alpha, 1)}°`, { ...T.muted, anchor: 'end', size: 10 });
    // Lagerkraft der Wand: Pfeil in Richtung Boden, Bezugslinie zur Zahl
    s += K.line(xE, y, xLab - 2, y, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    s += K.arrow(xE + 5, y, xE + 34, y, pal.react, { width: 1.7, head: 7, cls: 'sk-react' });
    over += K.labelFree(placed, xLab, y + 4, `R_${lv.name} = ${f(lv.R)} ${U.R}`, { ...T.react });
  });
  s += `<circle class="sk-pin" cx="${r1(xF1)}" cy="${r1(ySeat)}" r="2.6" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
  if (r.wall.foot) {
    s += K.line(xE, yS, xLab - 2, yS, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    s += K.arrow(xE + 5, yS, xE + 34, yS, pal.react, { width: 1.7, head: 7, cls: 'sk-react' });
    over += K.labelFree(placed, xLab, yS + 4, `R_F = ${f(r.wall.foot.R)} ${U.R}`, { ...T.react });
  }

  // Kräfte der Steifen auf das Fundament je Steifenachse: H nach links, V nach unten
  const ab = r.abut;
  // H von rechts gegen die Vorderseite (über der Sohle, unter der Steife frei), V von oben links vom Steifenfuss
  const yH = Math.min(ySeat + 7, (ySeat + yS) / 2);
  s += K.arrow(xF1 + 32, yH, xF1 + 2, yH, pal.react, { width: 1.6, head: 6, cls: 'sk-react' });
  s += K.arrow(xF1 - 14, ySeat - 30, xF1 - 14, ySeat - 2, pal.react, { width: 1.6, head: 6, cls: 'sk-react' });
  over += K.labelFree(placed, xF1 + 6, yS - 5, `H = ${f(ab.H)} kN`, { ...T.react, size: 10 });
  over += K.labelFree(placed, xF1 - 18, ySeat - 20, `V = ${f(ab.V)} kN`, { ...T.react, size: 10, anchor: 'end' });

  // Bezeichnungen: Steife, Longarine, Wand, Fundament
  const walerName = `${count > 1 ? `${count} × ` : ''}${t.waler.profile}`;
  const sTxt = L(`Steife ${t.strut.profile}`, `Raker ${t.strut.profile}`);
  const wTxt = L(`Longarine ${walerName}`, `Waler ${walerName}`);
  if (lvs.length) {
    const y1 = Y(lvs[0].s);
    over += K.labelFree(placed, xIn - hw - 6, y1 - half - 8, wTxt, { ...T.muted, anchor: 'end', size: 10 });
    // Profil der obersten Steife: in der Mitte, oberhalb links der Achse
    const xs = (xa + xF1) / 2;
    const ys = (y1 + ySeat) / 2;
    over += K.labelFree(placed, xs - ds / 2 - 8, ys - ds / 2 - 6, sTxt, { ...T.muted, anchor: 'end', size: 10 }) || K.labelFree(placed, xP0 + 4, Y(0) + 14, sTxt, { ...T.muted, size: 10 });
  }
  const wallText = r.soldier ? `${r.wall.name} · b_T = ${f(t.post.spacing)} m` : r.wall.name;
  over += K.labelFree(placed, xIn - 4, yS + 17, wallText, { ...T.muted, anchor: 'end', size: 10.5 });
  const fTxt = L(`Fundament ${f(a.l)} × ${f(a.b)} × ${f(a.d)} m`, `Footing ${f(a.l)} × ${f(a.b)} × ${f(a.d)} m`);
  over += K.labelFree(placed, (xF0 + xF1) / 2, yFb + 15, fTxt, { ...T.muted, anchor: 'middle', size: 10 });

  // Massketten links: Wandkopf, Gelände, Lagen, Oberkante Fundament, Sohle; daneben h
  const keys = [0, t.top, ...lvs.map((lv) => lv.s), D - geo.hs, D].filter((v) => v >= -1e-9 && v <= D + 1e-9).sort((p, q) => p - q).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1e-6);
  s += K.vChain(xDim, keys.map(Y), keys.slice(1).map((v, i) => f(v - keys[i])), xP0);
  s += K.vChain(xH, [y0, yS], [`h = ${f(t.h)}`]);
  // unten: l_F und c bis zur Wand, darunter die Breite der Baugrube als Text
  s += K.hChain(yb, [xF0, xF1, xIn], [`l_F = ${f(a.l)}`, `c = ${f(geo.c)}`], yBot - 4);
  const bTxt = L(`Baugrube B = ${f(t.width)} m, links abgebrochen`, `Pit B = ${f(t.width)} m, broken off on the left`);
  over += K.label(xP0, yb + 22, bTxt, { ...T.muted, size: 10 });

  const aria = L('Schnitt durch die einseitige Baugrube: Boden, Verbau, Longarinen, Schrägsteifen, Betonfundament, Erddruck nach Lehmann und Lagerkräfte', 'Section through the one-sided pit: soil, sheeting, walers, rakers, concrete footing, earth pressure after Lehmann and reactions');
  return `${K.svg('sk-section', W, H, aria, s + over)}`;
}
