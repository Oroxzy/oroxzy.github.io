// Schaler – Ansicht der Grabenwand (längs des Grabens, Blick aus dem Graben auf die Wand) mit Grundriss darunter:
//   Ansicht    Verbau über die Länge: Dielen bzw. Spundbohlen nebeneinander mit Stössen und Kantungen, oder
//              Rühlwandträger im Abstand b_T mit Holzbohlen dazwischen; Longarinen je Lage über ihre Länge
//              (Kragarme, Felder), Spriesse geschnitten mit Kopfplatte, Gelände (hinter der Wand, gestrichelt),
//              Sohle mit Boden im Schnitt, Bruchlinien an den Enden
//   Grundriss  waagrechter Schnitt: Boden, Verbau als Profil, Longarine in Draufsicht, Spriesse abgebrochen
//   Masse      Lagen und Grabentiefe, Raster der Wand (Dielenbreite bzw. Trägerabstand), Kragarme, Spriessabstände
// Gleicher Massstab in beiden Richtungen. Ist die Longarine sehr lang, wird nur ihr Anfang gezeigt (Bruchlinie).
// Die Lage der Rühlwandträger zur Longarine ist die massgebende der Rechnung (r.waler.posts).
import { L } from './i18n.js';

// Holzquerschnitt auf Englisch (wie im Lösungsweg)
const timberEn = (n) => n.replace('Rundholz', 'Round timber').replace('Kantholz', 'Squared timber');
import { trenchKit, memberGeo, soilKindOf, textWidth, clamp, memberScale, r1, f } from './trench-figure-kit.js';

export function trenchFrontFigure(model, r) {
  const t = model.trench;
  const wl = r && r.waler;
  if (!wl || !r.wall || !(wl.L > 0)) return '';
  const K = trenchKit('tf');
  const { pal, lw, T } = K;
  const G = memberGeo(t);
  const kind = soilKindOf(t);
  const D = t.top + t.h;
  // dargestellte Länge: Longarine mit Überstand e beidseits; Massstab so, dass die Höhe lesbar bleibt
  const e = clamp(0.3 * t.waler.a, 0.3, 0.8);
  const Ltot = wl.L + 2 * e;
  const k = Math.min(110, 360 / D, Math.max(660 / Ltot, 230 / D));
  const vis = Math.min(Ltot, 660 / k);
  const cut = vis < Ltot - 1e-6;
  const xMax = -e + vis; // rechtes Ende der Darstellung [m]
  const x0 = 62;
  const X = (x) => x0 + (x + e) * k;
  const xA = x0;
  const xB = X(xMax);
  const yTop = 62;
  const Y = (s) => yTop + s * k;
  const y0 = Y(t.top);
  const yS = Y(D);
  const emb = t.foot === 'fixed' ? 26 : t.foot === 'pinned' ? 10 : 0;
  const ySoil = yS + 32;
  const xLab = xB + 14;
  let s = '';
  let over = '';
  const placed = [];
  // ein Massstab für Träger, Longarine und Spriess (memberScale)
  const count = Math.max(1, t.waler.count || 1);
  const px = memberScale([...(r.soldier ? [G.post.b] : []), count * G.waler.b, G.strut.h], k, { gain: 1.3, minPx: 5, maxPx: 30 });
  const dashed = (d) => `<path class="sk-brace-out" d="${d}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}" stroke-dasharray="${lw.hidden}"/>`;

  // ---------- Verbau in Ansicht ----------
  let grid = []; // Raster der Wand für die Masskette oben [px]
  let gridText = '';
  let hidden = '';
  const posts = [];
  if (r.soldier) {
    const sp = t.post.spacing;
    const first = wl.posts.length ? wl.posts[0] : 0;
    for (let x = first - Math.ceil((first + e) / sp) * sp; x <= xMax + 1e-9; x += sp) if (x >= -e - 1e-9) posts.push(x);
    const bp = Math.max(5, px(G.post.b));
    // Holzbohlen der Ausfachung (liegend, zwischen den Trägern)
    const yB0 = t.top > 0 ? y0 - Math.min(5, t.top * k) : y0;
    const nB = Math.max(1, Math.round((yS - yB0) / clamp(0.22 * k, 11, 24)));
    s += K.part('timberLong', { x: xA, y: yB0, w: xB - xA, h: yS - yB0 }, { width: 0 });
    let d = '';
    for (let i = 0; i <= nB; i++) d += `M${r1(xA)},${r1(yB0 + ((yS - yB0) * i) / nB)} H${r1(xB)}`;
    s += `<path class="sk-wood-line" d="${d}" fill="none" stroke="${pal.woodLine}" stroke-width="${lw.edge}"/>`;
    for (const xp of posts) {
      const xc = X(xp);
      const a = Math.max(xA, xc - bp / 2);
      const b = Math.min(xB, xc + bp / 2);
      if (b - a < 1) continue;
      s += K.part('steelView', { x: a, y: Y(0), w: b - a, h: yS - Y(0) }, { width: lw.edge + 0.3 });
      if (xc > xA + 1 && xc < xB - 1) s += K.line(xc, Y(0) - 7, xc, yS + emb + 5, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
      if (emb) hidden += `M${r1(a)},${r1(yS)} V${r1(yS + emb)} H${r1(b)} V${r1(yS)}`;
    }
    grid = posts.map(X).filter((x) => x > xA + 2 && x < xB - 2).slice(0, 2);
    gridText = f(sp);
  } else {
    const bPx = Math.max(10, (G.sheet.b / 1000) * k);
    s += K.part('steelView', { x: xA, y: Y(0), w: xB - xA, h: yS - Y(0) }, { width: 0 });
    let joints = '';
    let folds = '';
    const fr = G.sheet.wave ? [0.2, 0.8] : [0.1, 0.24, 0.76, 0.9];
    const flanks = G.sheet.wave ? [[0, 0.2], [0.8, 1]] : [[0.1, 0.24], [0.76, 0.9]];
    const flankFill = K.S.hatched ? K.S.lines('flanke', pal.steelLine, 2.4, lw.hatch * 0.8, 90, 0.55) : K.S.base('steel');
    let shade = '';
    for (let x = xA, i = 0; x < xB - 0.5 && i < 600; x += bPx, i++) {
      if (i > 0) {
        joints += `M${r1(x)},${r1(Y(0))} V${r1(yS)}`;
        if (emb) hidden += `M${r1(x)},${r1(yS)} V${r1(yS + emb)}`;
        if (grid.length < 2) grid.push(x);
      }
      if (bPx >= 22) for (const u of fr) if (x + u * bPx < xB - 0.5) folds += `M${r1(x + u * bPx)},${r1(Y(0))} V${r1(yS)}`;
      // schräge Flanken der Kantung: feine senkrechte Schraffur bzw. dunklere Tönung
      if (bPx >= 22) for (const [u1, u2] of flanks) {
        const a = x + u1 * bPx;
        const b = Math.min(xB, x + u2 * bPx);
        if (b - a > 0.8) shade += `<rect${K.S.hatched ? '' : ' class="sk-steel"'} x="${r1(a)}" y="${r1(Y(0))}" width="${r1(b - a)}" height="${r1(yS - Y(0))}" fill="${flankFill}"${K.S.hatched ? '' : ' fill-opacity="0.45" stroke-width="0"'}/>`;
      }
    }
    s += shade;
    if (emb) hidden += `M${r1(xA)},${r1(yS + emb)} H${r1(xB)}`;
    s += `<path class="sk-brace-out" d="${folds}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.thin}" stroke-opacity="0.75"/>`;
    s += `<path class="sk-brace-out" d="${joints}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.edge + 0.2}"/>`;
    s += K.line(xA, Y(0), xB, Y(0), { color: pal.steelLine, width: lw.edge + 0.2, cls: 'sk-brace-out' });
    gridText = f(G.sheet.b / 1000);
  }

  // ---------- Sohle: Boden im Schnitt vor der Wand; Gelände hinter der Wand ----------
  s += K.soil(kind, { d: `M${r1(xA)},${r1(yS)} H${r1(xB)} V${r1(ySoil)}${K.wavy(xB, xA, ySoil)} Z` });
  s += K.ground(xA, xB, yS);
  if (hidden) s += dashed(hidden);
  if (t.top * k > 3) s += K.line(xA, y0, xB, y0, { color: pal.ground, width: lw.thin + 0.3, cls: 'sk-ground', dash: lw.hidden });
  s += K.ground(xB + 3, xB + 12, y0, false) + K.ground(xA - 12, xA - 3, y0, false);

  // ---------- Longarinen je Lage, Spriesse geschnitten ----------
  const bw = Math.max(4, px(G.waler.b));
  const total = count * bw + (count - 1) * 2;
  const ds = Math.max(4, px(G.strut.h));
  const wa = X(0);
  const wb = X(Math.min(wl.L, xMax));
  const struts = wl.supports.filter((x) => x <= xMax - 22 / k || !cut);
  for (const lv of r.wall.levels) {
    const y = Y(lv.s);
    // Konsolen unter der Longarine
    for (const xs of struts) s += `<rect class="sk-part" x="${r1(X(xs) - 3)}" y="${r1(y + total / 2)}" width="6" height="7" fill="${pal.paper}" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}"/>`;
    for (let i = 0; i < count; i++) s += K.part('steelView', { x: wa, y: y - total / 2 + i * (bw + 2), w: wb - wa, h: bw }, { width: lw.edge + 0.4 });
    for (const xs of struts) {
      const xc = X(xs);
      const pl = ds + 8;
      if (G.strut.special === 'timber') {
        // Holz im Schnitt: volles Rund- bzw. Kantholz, ohne Kopfplatte
        s += G.strut.shape === 'round' ? K.part('timber', { cx: xc, cy: y, r: ds / 2 }) : K.part('timber', { x: xc - ds / 2, y: y - ds / 2, w: ds, h: ds });
      } else if (G.strut.kind === 'CHS') {
        s += K.part('steelView', { x: xc - pl / 2, y: y - pl / 2, w: pl, h: pl }, { width: lw.edge });
        const ro = ds / 2;
        const ri = Math.max(ro - clamp(ro * 0.28, 1.8, 3), 1);
        const circle = (rr, sweep) => `M${r1(xc - rr)},${r1(y)} a${r1(rr)},${r1(rr)} 0 1 ${sweep} ${r1(2 * rr)},0 a${r1(rr)},${r1(rr)} 0 1 ${sweep} ${r1(-2 * rr)},0 Z`;
        s += K.part('strutCut', { d: `${circle(ro, 0)} ${circle(ri, 1)}` }, { hatch: false });
      } else {
        s += K.part('steelView', { x: xc - pl / 2, y: y - pl / 2, w: pl, h: pl }, { width: lw.edge });
        const tf = clamp(ds * 0.18, 2, 3.2);
        const tw = Math.max(1.6, tf * 0.7);
        const h = ds / 2;
        const P = [[-h, -h], [h, -h], [h, -h + tf], [tw / 2, -h + tf], [tw / 2, h - tf], [h, h - tf], [h, h], [-h, h], [-h, h - tf], [-tw / 2, h - tf], [-tw / 2, -h + tf], [-h, -h + tf]];
        s += K.part('strutCut', { points: P.map(([u, v]) => [xc + u, y + v]) }, { hatch: false });
      }
      s += K.line(xc - ds / 2 - 7, y, xc + ds / 2 + 7, y, { color: pal.muted, cls: 'sk-level', dash: lw.axis }) + K.line(xc, y - ds / 2 - 7, xc, y + ds / 2 + 7, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    }
    over += K.labelFree(placed, xLab, y + 4, lv.name, { ...T.brace, weight: '600', size: 12 });
  }
  s += K.breakV(xA, Y(0), ySoil) + K.breakV(xB, Y(0), ySoil);
  over += K.labelFree(placed, xLab, yS + 4, L('Sohle', 'base'), { ...T.muted, size: 10 });
  over += K.labelFree(placed, xLab, y0 + (t.top * k > 3 ? 4 : -2), L('Gelände', 'ground'), { ...T.muted, size: 10 });
  over += K.txt(xA, 16, L('Ansicht', 'Elevation'), { ...T.muted, size: 10.5, weight: '600' });

  // ---------- Masse der Ansicht ----------
  const keys = [0, t.top, ...r.wall.levels.map((lv) => lv.s), D].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-6);
  s += K.vChain(34, keys.map(Y), keys.slice(1).map((v, i) => f(v - keys[i])), xA - 6);
  if (grid.length === 2) s += K.hChain(Y(0) - 22, grid, [gridText], Y(0));

  // ---------- Grundriss ----------
  const yP = ySoil + 30;
  const P = K.planStrip({ X, x0: -e, x1: xMax, y: yP, soilH: 15, t, r, G, k, posts, struts, wal: [0, wl.L], stub: 20 });
  s += P.svg + K.breakV(xA, yP + 2, P.yFace + P.hw) + K.breakV(xB, yP + 2, P.yFace + P.hw);
  over += K.txt(xA, yP - 8, L('Grundriss', 'Plan'), { ...T.muted, size: 10.5, weight: '600' });
  struts.forEach((xs, j) => { over += K.txt(X(xs) + P.ds / 2 + 5, P.yEnd - 3, `S${j + 1}`, { ...T.brace, size: 10, weight: '600' }); });

  // ---------- Masse der Länge: Kragarme und Spriessabstände, darunter die Länge der Longarine ----------
  const yd1 = P.yEnd + 28;
  const pts = [0, ...wl.supports, wl.L].filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-9).filter((v) => v <= xMax - 22 / k || !cut);
  if (pts.length > 1) s += K.hChain(yd1, pts.map(X), pts.slice(1).map((v, i) => f(v - pts[i])), P.yEnd + 2);
  let yEnd = yd1;
  if (!cut && pts.length > 2) {
    yEnd = yd1 + 26;
    s += K.hChain(yEnd, [X(0), X(wl.L)], [`L = ${f(wl.L)}`], yd1 + 1);
  }
  // Legende der Bauteile
  const walerName = `${count > 1 ? `${count} × ` : ''}${t.waler.profile}`;
  const lines = [
    `${r.soldier ? L('Rühlwandträger', 'Soldier piles') : L('Wand', 'Wall')} ${r.wall.name}${r.soldier ? `, b_T = ${f(t.post.spacing)} m, ${L('Holzbohlen', 'timber lagging')}` : ''}`,
    `${L('Longarine', 'Waler')} ${walerName}, L = ${f(wl.L)} m (${t.waler.n} ${t.waler.n === 1 ? L('Feld', 'span') : L('Felder', 'spans')} ${L('à', 'of')} ${f(t.waler.a)} m) · ${r.pit ? L('Steife', 'Raker') : L('Spriess', 'Strut')} ${L(t.strut.profile, timberEn(t.strut.profile))}${t.strut.alpha > 0 ? `, α = ${f(t.strut.alpha, 1)}°` : ''}`,
  ];
  if (cut) lines.push(L(`dargestellt sind die ersten ${f(xMax)} m der Longarine`, `shown: the first ${f(xMax)} m of the waler`));
  lines.forEach((text, i) => { over += K.txt(xA, yEnd + 22 + i * 14, text, { ...T.muted, size: 10.5 }); });
  const W = Math.max(xB + 78, xA + Math.max(...lines.map((x) => textWidth(x, 10.5))) + 12);
  const H = yEnd + 22 + (lines.length - 1) * 14 + 12;
  const aria = r.pit
    ? L('Ansicht der Baugrubenwand mit Grundriss: Verbau, Longarinen je Lage, Steifen, Gelände, Sohle und Masse', 'Elevation of the pit wall with plan: sheeting, walers per level, rakers, ground, base and dimensions')
    : L('Ansicht der Grabenwand mit Grundriss: Verbau, Longarinen je Lage, Spriesse, Gelände, Sohle und Masse', 'Elevation of the trench wall with plan: sheeting, walers per level, struts, ground, base and dimensions');
  return `${K.svg('sk-beamfig sk-elev', W, H, aria, s + over)}`;
}
