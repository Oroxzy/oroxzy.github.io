// Schaler – Skizze der einseitigen Baugrube (SVG): Schnitt quer zur Wand mit Boden hinter der Wand, Verbau (Dielen
// bzw. Spundbohlen oder Rühlwand) mit Einbindung unter die Sohle (gezeichnet, nicht gerechnet), Longarinen im Schnitt
// auf Konsole mit Knagge darüber, Schrägsteifen in Ansicht mit Keilplatte am Kopf, je Steife ein Betonfundament
// (Widerlager) mit Lagerfläche rechtwinklig zur Steife, Berme im Bauzustand gestrichelt, Auflast, Erddruck nach
// Lehmann, Lagerkräfte, Kräfte an Wand und Fundamenten, Massketten.
// So gezeichnet nach dem Abgleich mit Fotos und Unterlagen vom 13.12.2026 (Bericht im Notizordner Schaler-Realismus):
// Fuss knapp über der Sohle auf einer Lagerfläche, Blöcke in die Sohle betoniert, Träger binden ein, Knaggen gegen das
// Abheben, Aushub mit Berme.
// Gleicher Zeichenstil und gleicher Höhenmassstab wie die übrigen Grabenskizzen (trenchFrame in trench-figure.js,
// Bauteile mit memberScale aus trench-figure-kit.js); waagrecht im selben Massstab wie senkrecht. Die Baugrube links
// ist bei c_max + l_F + 0.3 m abgebrochen (Breite B als Text). Die Skizze ändert keine Zahl.
import { L } from './i18n.js';
import { trenchKit, memberGeo, soilKindOf, unitsOf, clamp, memberScale, r1, f } from './trench-figure-kit.js';

// Platz links vom fernsten Fundament bis zum Bruch der Baugrube [m]
export const PIT_MARGIN = 0.3;
// grösste Breite der Baugrube in der Skizze (Fundamente, Abstand c, Rand) in px
export const PIT_SPAN_PX = 250;
// Einbindung der Wand unter die Sohle, nur gezeichnet: 0.3 · h, 1.5 … 2.5 m (Grössenordnung aus der Recherche), höchstens
// 64 px, darunter eine Bruchlinie
export const PIT_EMBED = { ratio: 0.3, min: 1.5, max: 2.5, maxPx: 64 };
// Berme im Bauzustand: Oberkante an der Wand so weit unter der obersten Lage [m], dann mit α parallel zur Steife
export const PIT_BERM_DROP = 0.5;

const RAD = Math.PI / 180;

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
  const ab = r.abut;
  const ta = Math.tan(geo.alpha * RAD);
  const embPx = Math.min(PIT_EMBED.maxPx, clamp(PIT_EMBED.ratio * t.h, PIT_EMBED.min, PIT_EMBED.max) * k);
  const yWallEnd = yS + embPx;
  const yFb = yS + a.emb * k; // Unterkante der Fundamente
  const yBot = Math.max(yS + 46, yFb + 30, yWallEnd + 16);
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
  const xIn = xP0 + (geo.cMax + a.l + PIT_MARGIN) * k; // Wand innen (Baugrubenseite)
  const xOut = xIn + tw;
  const yT = yS - geo.hs * k; // Oberkante der Fundamente
  const ePx = 72;
  const xE = xOut + ePx;
  const xEnd = xE + 44;
  const xLab = xEnd + 10;
  const W = xLab + 112;
  const yb = yBot + 24;
  let H = yb + 34;
  let s = '';
  let over = '';
  const placed = [];

  // je Steife: Fundament (Vorderkante xF1, Rückseite xF0) und Fusspunkt in der Mitte der Lagerfläche
  const lvs = r.wall.levels;
  const feet = lvs.map((lv) => {
    const xF1 = xIn - lv.rake.c * k;
    return { lv, xF1, xF0: xF1 - a.l * k, xP: xIn - lv.rake.xP * k, yP: yS - geo.yP * k, block: ab.blocks.find((b) => b.name === lv.name) };
  });
  const byX = [...feet].sort((p, q) => p.xF0 - q.xF0); // fernstes Fundament zuerst

  // Boden hinter der Wand und unter der Sohle (links Bruchkante der Baugrube), Gelände und Sohle zwischen den Fundamenten
  s += K.soil(kind, { d: `M${r1(xP0)},${r1(yS)} H${r1(xIn)} V${r1(y0)} H${r1(xEnd)} V${r1(yBot)}${K.wavy(xEnd, xP0, yBot)} Z` });
  s += K.ground(xOut, xEnd, y0);
  let gx = xP0;
  for (const ft of byX) {
    if (ft.xF0 - gx > 2) s += K.ground(gx, ft.xF0, yS);
    gx = ft.xF1;
  }
  if (xIn - gx > 2) s += K.ground(gx, xIn, yS);
  s += `<path class="sk-break" d="M${r1(xP0)},${r1(yS - 16)} V${r1(yBot)}" fill="none" stroke="${pal.muted}" stroke-width="${lw.thin}" stroke-dasharray="${lw.axis}"/>`;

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

  // Wand (Innenseite xIn, Boden rechts), unter der Sohle eingebunden bis zur Bruchlinie: Sie endet an der Zacke
  // (Zuschnitt), der Boden läuft darunter weiter (vorher deckte ein weisses Feld den Boden ab)
  const yCut = yWallEnd + 6;
  let wall = '';
  if (!r.soldier) {
    const tc = clamp(tw * 0.3, 2, 3.2);
    wall += K.part('steelView', { x: xIn, y: Y(0), w: tw, h: yCut - Y(0) }, { width: lw.cut });
    wall += K.part('steel', { x: xIn + tw - tc, y: Y(0), w: tc, h: yCut - Y(0) }, { width: lw.edge, hatch: false });
  } else {
    const tf = clamp(tw * 0.17, 2.4, 3.6);
    const bt = clamp(tw * 0.34, 5, 8);
    if (t.top > 0) {
      wall += K.part('steelView', { x: xIn, y: Y(0), w: tw, h: y0 - Y(0) });
      wall += K.line(xIn + tw - tf, Y(0), xIn + tw - tf, y0, { color: pal.steelLine, cls: 'sk-brace-out' });
    }
    // unter der Sohle ohne Bohlen: Träger in Ansicht
    wall += K.part('steelView', { x: xIn, y: yS, w: tw, h: yCut - yS });
    wall += `<path class="sk-brace-out" d="M${r1(xIn + tw - tf)},${r1(y0)} V${r1(yS)} M${r1(xIn + tw)},${r1(y0)} V${r1(yS)}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}" stroke-dasharray="${lw.hidden}"/>`;
    const yB0 = t.top > 0 ? y0 - Math.min(5, t.top * k) : y0;
    const nB = Math.max(1, Math.round((yS - yB0) / clamp(0.22 * k, 11, 24)));
    // Bohlen hinter dem vorderen Flansch (zwischen den Flanschen, erdseitig)
    for (let i = 0; i < nB; i++) wall += K.part('timber', { x: xIn + tf, y: yB0 + ((yS - yB0) * i) / nB, w: bt, h: (yS - yB0) / nB }, { width: (lw.cut + lw.edge) / 2 });
    wall += K.part('steelView', { x: xIn, y: Y(0), w: tf, h: yCut - Y(0) }, { width: lw.edge });
  }
  const zig = [[xIn - 4, yWallEnd + 1], [xIn - 4 + (tw + 8) * 0.3, yWallEnd - 3], [xIn - 4 + (tw + 8) * 0.7, yWallEnd + 5], [xOut + 4, yWallEnd + 1]];
  const clip = `M${r1(xIn - 20)},${r1(Y(0) - 30)} H${r1(xOut + 20)} V${r1(yWallEnd + 1)} ${zig.slice().reverse().map(([x, y]) => `L${r1(x)},${r1(y)}`).join(' ')} H${r1(xIn - 20)} Z`;
  // Kennung mit der Lage, damit zwei Skizzen auf einer Seite (Druck, Test) nicht denselben Zuschnitt teilen
  const cid = `skc-tp-foot-${Math.round(xIn)}-${Math.round(yWallEnd)}-${Math.round(tw)}`;
  s += `<clipPath id="${cid}"><path d="${clip}"/></clipPath><g clip-path="url(#${cid})">${wall}</g>`;
  s += `<path class="sk-break" d="M${r1(xIn - 4)},${r1(yWallEnd + 1)} l${r1((tw + 8) * 0.3)},-4 l${r1((tw + 8) * 0.4)},8 l${r1((tw + 8) * 0.3)},-4" fill="none" stroke="${pal.muted}" stroke-width="${lw.thin + 0.2}" stroke-linejoin="round"/>`;
  if (r.wall.foot && t.foot === 'fixed') {
    let d = '';
    for (let y = yS + 5; y <= yS + emb - 2; y += 6) d += `M${r1(xIn - 1)},${r1(y)} l-5,4 M${r1(xOut + 1)},${r1(y)} l5,4`;
    s += `<path class="sk-beam" d="${d}" fill="none" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
  } else if (r.wall.foot) s += `<g class="sk-support"><path class="sk-paper" d="M${r1(xIn)},${r1(yS - 6)} l-10,-6 v12 Z" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.edge}" stroke-linejoin="round"/></g>`;

  // Longarine im Schnitt an der Innenseite (in die Baugrube), darunter die Konsole, darüber die Knagge gegen das Abheben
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
    const kh = clamp(hw * 0.22, 2.5, 4.5);
    w += K.part('steel', { x: xIn - hw * 0.75, y: yc - half - kh, w: hw * 0.75, h: kh }, { width: lw.edge, hatch: false });
    return w;
  };

  // Schrägsteife in Ansicht von (xa, ya) am Kopf bis (xb, yb2) am Fuss: Kopfplatten, Rohr bzw. Walzprofil
  const pw = 3;
  const plateHalf = (ds + 7) / 2;
  const raker = (xa, ya, xb, yb2) => {
    const Ls = Math.hypot(xb - xa, yb2 - ya);
    const cx = (xa + xb) / 2;
    const cy = (ya + yb2) / 2;
    const x1 = cx - Ls / 2;
    const x2 = cx + Ls / 2;
    let g = K.line(x1 - 6, cy, x2 + 6, cy, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    g += K.part('strut', { x: x1 + pw, y: cy - ds / 2, w: Ls - 2 * pw, h: ds });
    if (G.strut.kind !== 'CHS') {
      const tfs = clamp(ds * 0.16, 1.8, 3);
      for (const y of [cy - ds / 2 + tfs, cy + ds / 2 - tfs]) g += K.line(x1 + pw, y, x2 - pw, y, { color: pal.brace, cls: 'sk-brace-in' });
    }
    for (const x of [x1, x2 - pw]) g += K.part('steel', { x, y: cy - plateHalf, w: pw, h: 2 * plateHalf }, { width: lw.thin, hatch: false });
    const ang = (Math.atan2(yb2 - ya, xb - xa) * 180) / Math.PI;
    return `<g transform="rotate(${r1(ang)} ${r1(cx)} ${r1(cy)})">${g}</g>`;
  };

  const xa = xIn - hw; // Vorderseite der Longarine
  const heads = [];
  const one = lvs.length === 1; // eine Lage: Kräfte mit Zahl, sonst nur Namen (Zahlen im Ergebnis)
  feet.forEach((ft) => {
    const { lv } = ft;
    const y = Y(lv.s);
    s += walerCut(y);
    // gezeichnete Neigung von der Mitte der Longarine bis zum Fusspunkt (Longarine in der Skizze überhöht)
    const al = Math.atan2(ft.yP - y, xa - ft.xP);
    const sa = Math.sin(al);
    const ca = Math.cos(al);
    // Fundament: Rechteck mit der Lagerfläche rechtwinklig zur Steife, Mitte im Fusspunkt
    const sT = (yT - ft.yP) / ca; // < 0: zur Oberseite
    const sW = (ft.xF1 - ft.xP) / sa; // > 0: zur Vorderseite
    const pts = [[ft.xF0, yT], [Math.max(ft.xF0 + 1, ft.xP + sa * sT), yT], [ft.xF1, Math.min(yFb - 1, ft.yP + ca * sW)], [ft.xF1, yFb], [ft.xF0, yFb]];
    s += S.area('concrete', { points: pts }, { cls: 'sk-conc', width: lw.cut });
    // Kopf: Keilplatte zwischen der senkrechten Vorderseite der Longarine und der Kopfplatte
    const qx = xa - plateHalf * sa;
    const qy = y + plateHalf * sa * Math.tan(al);
    s += K.part('steel', { points: [[xa, qy - plateHalf * ca], [xa, qy + plateHalf * ca], [xa - 2 * plateHalf * sa, qy - plateHalf * ca]] }, { width: lw.thin, hatch: false });
    s += raker(qx, qy, ft.xP, ft.yP);
    s += `<circle class="sk-pin" cx="${r1(ft.xP)}" cy="${r1(ft.yP)}" r="2.6" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
    heads.push({ ft, y, qx, qy, sa, ca });
    // Lagerkraft der Wand: Pfeil in Richtung Boden, Bezugslinie zur Zahl
    s += K.line(xE, y, xLab - 2, y, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    s += K.arrow(xE + 5, y, xE + 34, y, pal.react, { width: 1.7, head: 7, cls: 'sk-react' });
    over += K.labelFree(placed, xLab, y + 4, `R_${lv.name} = ${f(lv.R)} ${U.R}`, { ...T.react });
  });
  if (r.wall.foot) {
    s += K.line(xE, yS, xLab - 2, yS, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    s += K.arrow(xE + 5, yS, xE + 34, yS, pal.react, { width: 1.7, head: 7, cls: 'sk-react' });
    over += K.labelFree(placed, xLab, yS + 4, `R_F = ${f(r.wall.foot.R)} ${U.R}`, { ...T.react });
  }

  // Bezeichnungen: Longarine, Steife, Fundamente, Wand
  const walerName = `${count > 1 ? `${count} × ` : ''}${t.waler.profile}`;
  const sTxt = L(`Steife ${t.strut.profile}`, `Raker ${t.strut.profile}`);
  const wTxt = L(`Longarine ${walerName}, Knagge, Konsole`, `Waler ${walerName}, stop, bracket`);
  // nur, was ganz in der Skizze steht (Opus-Prüfung 26.12.2026, U6: ab h ≈ 15 m begann der Text links ausserhalb)
  const inside = (x, txt, anchor) => { const b = K.boxOf(x, 0, txt, 10, anchor); return b[0] >= 1 && b[0] + b[2] <= W - 1; };
  if (lvs.length) {
    const y1 = Y(lvs[0].s);
    const wShort = L(`Longarine ${walerName}`, `Waler ${walerName}`);
    const wx = xIn - hw - 6;
    over += (inside(wx, wTxt, 'end') && K.labelFree(placed, wx, y1 - half - 8, wTxt, { ...T.muted, anchor: 'end', size: 10 }))
      || (inside(wx, wShort, 'end') && K.labelFree(placed, wx, y1 - half - 8, wShort, { ...T.muted, anchor: 'end', size: 10 }))
      || (inside(xIn + hw + 6, wShort, 'start') && K.labelFree(placed, xIn + hw + 6, y1 - half - 8, wShort, { ...T.muted, size: 10 })) || '';
    const top = feet[0];
    const xs = (xa + top.xP) / 2;
    const ys = (y1 + top.yP) / 2;
    over += K.labelFree(placed, xs - ds / 2 - 8, ys - ds / 2 - 6, sTxt, { ...T.muted, anchor: 'end', size: 10 }) || K.labelFree(placed, xP0 + 4, Y(0) + 14, sTxt, { ...T.muted, size: 10 });
  }
  feet.forEach((ft, i) => {
    const h = heads[i];
    const xm = (xa + ft.xP) / 2;
    const ym = (h.y + ft.yP) / 2;
    // Name der Lage unter der Steife (rechts unten ist bis zur Wand frei)
    over += K.labelFree(placed, xm + ds / 2 + 6, ym + ds / 2 + 10, ft.lv.name, { ...T.brace, anchor: 'start', weight: '600', size: 12 });
    over += K.labelFree(placed, (ft.xF0 + ft.xF1) / 2, yFb + 13, L(`Fundament ${ft.lv.name}`, `Footing ${ft.lv.name}`), { ...T.muted, anchor: 'middle', size: 10 });
  });
  let bermLabel = true; // false: Name der Berme im Text unter der Skizze
  // Berme im Bauzustand: von der Wand unter der obersten Lage parallel zu den Steifen bis zur Sohle (gestrichelt)
  if (lvs.length) {
    const yB = Y(lvs[0].s) + PIT_BERM_DROP * k;
    if (yS - yB > 12) {
      const xT = xIn - (yS - yB) / ta;
      s += `<path class="sk-break" d="M${r1(xIn)},${r1(yB)} L${r1(xT)},${r1(yS)}" fill="none" stroke="${pal.muted}" stroke-width="${lw.thin + 0.3}" stroke-dasharray="6 4"/>`;
      // Name unter der Linie (in der Mitte, sonst näher an der Sohle), wenn dort keine Steife zu nah liegt; sonst im Text unten
      const cA = Math.cos(geo.alpha * RAD);
      const sA = Math.sin(geo.alpha * RAD);
      const bTxt = L('Berme im Bauzustand', 'Berm during construction');
      const bw2 = K.boxOf(0, 0, bTxt, 9.5, 'start')[2];
      bermLabel = false;
      for (const at of [0.45, 0.7]) {
        const tx = xIn - ((yS - yB) * at) / ta;
        const ty = yB + (yS - yB) * at;
        const nearRaker = heads.some((h) => {
          const dist = (h.ft.yP - (tx - h.ft.xP) * ta - ty) * cA; // Abstand zur Steifenachse unter der Linie
          return dist > 0 && dist < 26;
        });
        const bx = tx + 13 * sA;
        const by = ty + 15 * cA;
        const boxes = [-1, 0, 1].map((m) => [bx + ((m * bw2) / 3) * cA - bw2 / 6 - 2, by - ((m * bw2) / 3) * sA - 12, bw2 / 3 + 4, 16]);
        const free = boxes.every((b) => !placed.some((q) => b[0] < q[0] + q[2] && q[0] < b[0] + b[2] && b[1] < q[1] + q[3] && q[1] < b[1] + b[3]));
        if (nearRaker || !free || bx - bw2 * cA / 2 < xT) continue;
        placed.push(...boxes);
        over += `<text class="sk-muted" x="${r1(bx)}" y="${r1(by)}" font-size="10" fill="${pal.muted}" text-anchor="middle" transform="rotate(${r1(-geo.alpha)} ${r1(bx)} ${r1(by)})">${bTxt}</text>`;
        bermLabel = true;
        break;
      }
    }
  }

  // senkrechte Kraft der Steife auf die Wand (hebt Longarine und Wand an), links neben der Keilplatte
  for (const h of heads) {
    const b = h.ft.block;
    if (!b || b.V <= 0) continue;
    const xv = xa - 2 * plateHalf * h.sa - 5;
    const yv = h.qy - plateHalf * h.ca - 3;
    s += K.arrow(xv, yv, xv, yv - 18, pal.react, { width: 1.4, head: 5, cls: 'sk-react' });
    over += (one && K.labelFree(placed, xv - 4, yv - 8, `V_${b.name} = ${f(b.V)} kN`, { ...T.react, size: 10, anchor: 'end' })) || K.labelFree(placed, xv - 4, yv - 8, `V_${b.name}`, { ...T.react, size: 10, anchor: 'end' }) || K.labelFree(placed, xv, yv - 22, `V_${b.name}`, { ...T.react, size: 10, anchor: 'middle' });
  }
  // Kräfte der Steife auf ihr Fundament: H nach links (unter der Steife), V nach unten auf die Oberseite
  for (const ft of feet) {
    const b = ft.block;
    if (!b) continue;
    const yH = Math.min(ft.yP + 4, yS - 3);
    s += K.arrow(ft.xF1 + 30, yH, ft.xF1 + 2, yH, pal.react, { width: 1.5, head: 6, cls: 'sk-react' });
    const xV = Math.max(ft.xF0 + 6, ft.xP - 18);
    s += K.arrow(xV, yT - 26, xV, yT - 2, pal.react, { width: 1.5, head: 6, cls: 'sk-react' });
    over += (one && K.labelFree(placed, ft.xF1 + 34, yH + 4, `H_${b.name} = ${f(b.H)} kN`, { ...T.react, size: 10 })) || K.labelFree(placed, ft.xF1 + 34, yH + 4, `H_${b.name}`, { ...T.react, size: 10 });
    over += (one && K.labelFree(placed, xV - 4, yT - 16, `V_${b.name} = ${f(b.V)} kN`, { ...T.react, size: 10, anchor: 'end' })) || K.labelFree(placed, xV - 4, yT - 16, `V_${b.name}`, { ...T.react, size: 10, anchor: 'end' });
  }

  // Neigung einmal an der untersten Steife (alle gleich)
  if (feet.length) {
    const aTxt = `α = ${f(geo.alpha, 1)}°`;
    const tries = [[feet.length - 1, 0.35], [feet.length - 1, 0.6], [0, 0.25], [0, 0.5]];
    let aOut = '';
    for (const [i, u] of tries) {
      const ft = feet[i];
      const h = heads[i];
      aOut = K.labelFree(placed, ft.xP + (h.qx - ft.xP) * u - ds / 2 - 6, ft.yP + (h.qy - ft.yP) * u - ds / 2 - 4, aTxt, { ...T.muted, anchor: 'end', size: 10 });
      if (aOut) break;
    }
    over += aOut;
  }
  const wallText = r.soldier ? `${r.wall.name} · b_T = ${f(t.post.spacing)} m` : r.wall.name;
  over += K.labelFree(placed, xIn - 4, yS + 17, wallText, { ...T.muted, anchor: 'end', size: 10.5 });
  const eTxt = L('Einbindung (nicht nachgewiesen)', 'Embedment (not checked)');
  over += K.labelFree(placed, xOut + 5, yWallEnd - 3, eTxt, { ...T.muted, size: 10 }) || K.labelFree(placed, xIn - 6, yWallEnd - 3, eTxt, { ...T.muted, anchor: 'end', size: 10 });

  // Massketten links: Wandkopf, Gelände, Lagen, Oberkante Fundament, Sohle; daneben h
  const keys = [0, t.top, ...lvs.map((lv) => lv.s), D - geo.hs, D].filter((v) => v >= -1e-9 && v <= D + 1e-9).sort((p, q) => p - q).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1e-6);
  s += K.vChain(xDim, keys.map(Y), keys.slice(1).map((v, i) => f(v - keys[i])), xP0);
  s += K.vChain(xH, [y0, yS], [`h = ${f(t.h)}`]);
  // unten: l_F des fernsten Fundaments, Abstände der Vorderkanten, c des nächsten; darunter Breite und Fundamente als Text
  if (byX.length) {
    const xs = [byX[0].xF0, ...byX.map((ft) => ft.xF1), xIn];
    const near = byX[byX.length - 1];
    const texts = [`l_F = ${f(a.l)}`, ...byX.slice(1).map((ft, i) => f(byX[i].lv.rake.c - ft.lv.rake.c)), `c_${near.lv.name} = ${f(near.lv.rake.c)}`];
    s += K.hChain(yb, xs, texts, yBot - 4);
  }
  const bTxt = L(`Baugrube B = ${f(t.width)} m, links abgebrochen · ${lvs.length > 1 ? `${lvs.length} Fundamente je` : 'Fundament'} ${f(a.l)} × ${f(a.b)} × ${f(a.d)} m`, `Pit B = ${f(t.width)} m, broken off on the left · ${lvs.length > 1 ? `${lvs.length} footings each` : 'footing'} ${f(a.l)} × ${f(a.b)} × ${f(a.d)} m`);
  // zu lang für die Breite: in zwei Zeilen (U6: bei B = 10 m ragte die Zeile rechts hinaus)
  const bCut = bTxt.indexOf(' · ');
  const bLines = inside(xP0, bTxt, 'start') || bCut < 0 ? [bTxt] : [bTxt.slice(0, bCut), bTxt.slice(bCut + 3)];
  bLines.forEach((line, i) => { over += K.label(xP0, yb + 22 + 14 * i, line, { ...T.muted, size: 10 }); });
  const yBerm = yb + 22 + 14 * bLines.length;
  H += 14 * (bLines.length - 1);
  if (!bermLabel) {
    const berm = L('gestrichelt: Berme im Bauzustand (gerechnet ist der Endzustand)', 'dashed: berm during construction (the final state is calculated)');
    const cut = berm.indexOf(' (');
    const parts = inside(xP0, berm, 'start') || cut < 0 ? [berm] : [berm.slice(0, cut), berm.slice(cut + 1)];
    parts.forEach((line, k) => { over += K.label(xP0, yBerm + 14 * k, line, { ...T.muted, size: 10 }); });
    H += 14 * (parts.length - 1);
  }

  const aria = L('Schnitt durch die einseitige Baugrube: Boden, Verbau mit Einbindung, Longarinen mit Konsole und Knagge, Schrägsteifen mit Keilplatte, je Steife ein Betonfundament mit Lagerfläche, Berme im Bauzustand, Erddruck nach Lehmann und Lagerkräfte', 'Section through the one-sided pit: soil, sheeting with embedment, walers with bracket and stop, rakers with wedge plate, one concrete footing per raker with bearing face, berm during construction, earth pressure after Lehmann and reactions');
  if (!bermLabel) H += 14;
  return `${K.svg('sk-section', W, H, aria, s + over)}`;
}
