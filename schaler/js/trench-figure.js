// Schaler – Skizzen des Grabenverbaus (SVG). Zeichenstil aus sketch-style.js (Menü „Stil“: Einfach, Schraffur,
// Lehrbuch, Sepia, Tusche), Linienstärken wie im Plan (geschnitten breit, Ansicht mittel, Masse fein), Klassen sk-*
// für das dunkle Farbschema. Werkzeug: trench-figure-kit.js.
//   trenchSectionFigure  Schnitt quer zum Graben: Boden mit Signatur, Verbau (Dielen bzw. Spundbohlen im Schnitt,
//                        Rühlwand mit Holzbohlen), Longarinen als Profil im Schnitt, Spriesse mit Kopfplatten und
//                        Spindel, Auflast, Erddruck nach Lehmann, Lagerkräfte, Massketten
//   trenchWallFigure     Wand als Durchlaufträger: Querkraft und Moment je m Wand bzw. je Träger
//   trenchWalerFigure    massgebende Longarine im Grundriss: Verbau, Last, Spriesse mit Lagerkräften, Querkraft, Moment
//   trenchFrontFigure    Ansicht der Grabenwand mit Grundriss (trench-figure-front.js)
// Die Skizzen ändern keine Zahl: Sie zeichnen nur, was trench.js gerechnet hat. Profile sind überhöht gezeichnet.
import { L } from './i18n.js';
import { rakerGeometry } from './trench.js';
import { trenchPitFigure, PIT_MARGIN, PIT_SPAN_PX } from './trench-figure-pit.js';
import { trenchKit, memberGeo, soilKindOf, unitsOf, keyValues, textWidth, clamp, memberScale, r1, f } from './trench-figure-kit.js';

export { trenchFrontFigure } from './trench-figure-front.js';

const RAD = Math.PI / 180;

// ---------- Schnitt quer zum Graben ----------
// Gemeinsamer Höhenmassstab von Schnitt und Wand (stehen nebeneinander): gleiche px je m, gleiche Lage des
// Wandkopfs und gleiche Bildhöhe, damit Lagen, Gelände und Sohle in beiden Bildern auf einer Linie liegen
// Baugrube: auch so, dass die Fundamente und ihr Abstand zur Wand waagrecht im gleichen Massstab Platz haben (höchstens
// PIT_SPAN_PX, damit die ganze Skizze nicht breiter wird als der Schnitt des Grabens, etwa 600: figRow in app.js
// verlangt 0.75 · Breite, sonst wird sie links abgeschnitten)
// TA7a: Holzspriess im Englischen wie in Auswahl, Lösungsweg und Ansicht („Round timber Ø10“, „Squared timber 10/10“)
const timberShort = (n) => L(n, n.replace('Rundholz', 'Round timber').replace('Kantholz', 'Squared timber'));

export function trenchFrame(t) {
  const D = t.top + t.h;
  let k = Math.min(340 / D, 130);
  if (t.layout === 'pit') {
    const zs = t.levels.filter(Number.isFinite);
    if (zs.length) {
      const g = rakerGeometry(t, zs);
      const span = g.cMax + t.abut.l + PIT_MARGIN; // bis hinter das fernste Fundament
      if (Number.isFinite(span) && span > 0) k = Math.min(k, PIT_SPAN_PX / span);
    }
  }
  const yTop = 62;
  return { D, k, yTop, H: yTop + D * k + 84 };
}

export function trenchSectionFigure(model, r) {
  const t = model.trench;
  if (r.pit) return trenchPitFigure(model, r, trenchFrame(t));
  const K = trenchKit('ts');
  const { pal, lw, T } = K;
  const U = unitsOf(r);
  const G = memberGeo(t);
  const kind = soilKindOf(t);
  const { D, k, yTop } = trenchFrame(t);
  const Y = (s) => yTop + s * k; // s ab Wandkopf
  const y0 = Y(t.top);
  const yS = Y(D);
  const emb = t.foot === 'fixed' ? 30 : t.foot === 'pinned' ? 10 : 0; // gezeichnete Einbindung unter der Sohle
  const yBot = yS + 46;
  // Bauteile (px): ein Massstab für Wand, Longarine und Spriess (memberScale)
  const count = Math.max(1, t.waler.count || 1);
  const wallH = r.soldier ? G.post.h : G.sheet.h;
  const px = memberScale([wallH, G.waler.h, count * G.waler.b, G.strut.h], k, { gain: 2.1, minPx: 6, maxPx: 44 });
  const tw = Math.max(4, px(wallH));
  const hw = Math.max(6, px(G.waler.h));
  const bw = Math.max(4, px(G.waler.b));
  const tfw = clamp(hw * 0.16, 1.2, 3.6);
  const tww = Math.max(1, tfw * 0.7);
  const ds = Math.max(5, px(G.strut.h));
  // Lage in x
  const xH = 24;
  const xDim = 50;
  const xS0 = 76;
  const xL = xS0 + 92; // linke Wand aussen
  const xIn1 = xL + tw;
  const Wt = clamp(t.width * k, 2 * hw + 92, 300);
  const xR = xIn1 + Wt; // rechte Wand innen
  const xOut = xR + tw;
  const ePx = 72;
  const xE = xOut + ePx;
  const xEnd = xE + 44;
  const xLab = xEnd + 10;
  const W = xLab + 128;
  const yb = yBot + 24;
  const H = yb + 14;
  let s = '';
  let over = '';
  const placed = [];

  // Boden beidseits und unter der Sohle (Unterkante als Bruchkante), Gelände und Sohle mit Erdkamm
  s += K.soil(kind, { d: `M${r1(xS0)},${r1(y0)} H${r1(xIn1)} V${r1(yS)} H${r1(xR)} V${r1(y0)} H${r1(xEnd)} V${r1(yBot)}${K.wavy(xEnd, xS0, yBot)} Z` });
  s += K.ground(xS0, xL, y0) + K.ground(xOut, xEnd, y0) + K.ground(xIn1, xR, yS);

  // Auflast p: Streifen mit Pfeilen auf beiden Seiten
  if (t.p > 0) {
    for (const [a, b] of [[xS0 + 4, xL - 6], [xOut + 6, xEnd - 2]]) {
      s += K.S.force('load', { points: [[a, y0 - 30], [b, y0 - 30], [b, y0 - 21], [a, y0 - 21]] }, { cls: 'sk-load-hatch', angle: 90 });
      const n = Math.max(3, Math.round((b - a) / 20));
      for (let i = 0; i < n; i++) {
        const x = a + ((b - a) * (i + 0.5)) / n;
        s += K.arrow(x, y0 - 21, x, y0 - 2, pal.load, { width: 1.1, head: 5, cls: 'sk-load' });
      }
    }
    over += K.label(xOut + 6, y0 - 36, `p = ${f(t.p, 1)} kN/m²`, { ...T.load });
  }

  // Erddruck nach Lehmann an der rechten Wand: Rechteck von Gelände bis Sohle
  s += K.force('earth', [[xOut, y0], [xE, y0], [xE, yS], [xOut, yS]], 'sk-moment-hatch');
  const nArr = Math.max(3, Math.min(8, Math.round((yS - y0) / 44)));
  for (let i = 0; i < nArr; i++) {
    const y = y0 + ((yS - y0) * (i + 0.5)) / nArr;
    s += K.arrow(xE - 3, y, xOut + 2.5, y, pal.earth, { width: 1.3, head: 6, cls: 'sk-earth' });
  }
  over += K.label(xOut + 4, yS + 17, `e_ah = ${f(r.eah)} kN/m²`, { ...T.earth });

  // Verbau: xi Innenseite (Graben), side +1 = Boden rechts
  const wall = (xi, side) => {
    const R = (a, b, y1, y2) => ({ x: Math.min(xi + side * a, xi + side * b), y: y1, w: Math.abs(b - a), h: y2 - y1 });
    let w = '';
    if (!r.soldier) {
      // Diele bzw. Bohle längs geschnitten: Blech an der Bodenseite im Schnitt, dahinter die Ansicht des Profils
      const tc = clamp(tw * 0.3, 2, 3.2);
      w += K.part('steelView', R(0, tw, Y(0), yS + emb), { width: lw.cut });
      w += K.part('steel', R(tw - tc, tw, Y(0), yS + emb), { width: lw.edge, hatch: false });
      return w;
    }
    // Rühlwand: Schnitt zwischen zwei Trägern, Blick auf den Träger. Holzbohlen im Schnitt hinter dem grabenseitigen
    // Flansch; der Träger dahinter liegt im Boden (verdeckt, gestrichelt), über Gelände in Ansicht
    const tf = clamp(tw * 0.17, 2.4, 3.6);
    const bt = clamp(tw * 0.34, 5, 8);
    if (t.top > 0) {
      w += K.part('steelView', R(0, tw, Y(0), y0));
      w += K.line(xi + side * (tw - tf), Y(0), xi + side * (tw - tf), y0, { color: pal.steelLine, cls: 'sk-brace-out' });
    }
    const xh1 = xi + side * (tw - tf);
    const xh2 = xi + side * tw;
    w += `<path class="sk-brace-out" d="M${r1(xh1)},${r1(y0)} V${r1(yS + emb)} M${r1(xh2)},${r1(y0)} V${r1(yS + emb)} H${r1(xi + side * tf)}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}" stroke-dasharray="${lw.hidden}"/>`;
    const yB0 = t.top > 0 ? y0 - Math.min(5, t.top * k) : y0;
    const nB = Math.max(1, Math.round((yS - yB0) / clamp(0.22 * k, 11, 24)));
    for (let i = 0; i < nB; i++) w += K.part('timber', R(tf, tf + bt, yB0 + ((yS - yB0) * i) / nB, yB0 + ((yS - yB0) * (i + 1)) / nB), { width: (lw.cut + lw.edge) / 2 });
    w += K.part('steelView', R(0, tf, Y(0), yS + emb), { width: lw.edge });
    return w;
  };
  s += wall(xIn1, -1) + wall(xR, 1);

  // Longarine im Schnitt (liegendes Profil: Flansche parallel zur Wand), d = Richtung in den Graben, mit Konsole
  const walerCut = (xi, d, yc) => {
    let w = '';
    const total = count * bw + (count - 1) * 2;
    const yLow = yc + total / 2;
    w += `<path class="sk-part" d="M${r1(xi)},${r1(yLow)} h${r1(d * hw * 0.85)} L${r1(xi)},${r1(yLow + hw * 0.7)} Z" fill="${pal.paper}" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}" stroke-linejoin="round"/>`;
    for (let i = 0; i < count; i++) {
      const y1 = yc - total / 2 + i * (bw + 2);
      const P = G.waler.kind === 'U'
        ? [[0, 0], [hw, 0], [hw, bw], [hw - tfw, bw], [hw - tfw, tww], [tfw, tww], [tfw, bw], [0, bw]]
        : [[0, 0], [tfw, 0], [tfw, bw / 2 - tww / 2], [hw - tfw, bw / 2 - tww / 2], [hw - tfw, 0], [hw, 0], [hw, bw], [hw - tfw, bw], [hw - tfw, bw / 2 + tww / 2], [tfw, bw / 2 + tww / 2], [tfw, bw], [0, bw]];
      w += K.part('steel', { points: P.map(([u, v]) => [xi + d * u, y1 + v]) }, { width: hw >= 11 ? (lw.cut + lw.edge) / 2 : lw.edge, hatch: false });
    }
    return w;
  };

  // Gewinde als schräge Striche über [xa, xb], Höhe d um cy; dir −1: Linksgewinde
  const thread = (xa, xb, d, cy, dir = 1) => {
    let th = '';
    for (let x = xa + 2; x < xb - 1.5; x += 2.6) th += `M${r1(x)},${r1(cy - d / 2)} l${dir * 1.2},${r1(d)}`;
    return th ? `<path class="sk-brace-out" d="${th}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.hatch}"/>` : '';
  };
  // Kanalstrebe: gelenkige Köpfe, Spindeln mit Rechts- und Linksgewinde, Stellrohr mit Knebel in der Mitte
  const channelView = (x1, x2, cy, pw) => {
    const dsp = Math.max(3, (ds * G.strut.spindle) / G.strut.D);
    const jr = clamp(ds * 0.3, 2.2, 4);
    const xs1 = x1 + pw + 1.6 * jr;
    const xs2 = x2 - pw - 1.6 * jr;
    const tl = (xs2 - xs1) * 0.5;
    const cx = (x1 + x2) / 2;
    const xt1 = cx - tl / 2;
    const xt2 = cx + tl / 2;
    let g = '';
    g += K.spindle(xs1, xt1, cy, dsp) + K.spindle(xt2, xs2, cy, dsp, { dir: -1 });
    g += K.part('strut', { x: xt1, y: cy - ds / 2, w: tl, h: ds }) + K.tubeShine(xt1, xt2, cy, ds);
    g += `<path class="sk-brace-out" d="M${r1(cx)},${r1(cy - ds * 0.95)} V${r1(cy + ds * 0.95)}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(lw.edge + 0.8)}" stroke-linecap="round"/>`;
    for (const x of [x1 + pw + jr, x2 - pw - jr]) g += `<circle class="sk-pin" cx="${r1(x)}" cy="${r1(cy)}" r="${r1(jr)}" fill="${pal.paper}" stroke="${pal.steelLine}" stroke-width="${lw.thin + 0.2}"/>`;
    return g;
  };
  // Deckenstütze: Aussenrohr mit Gewinde, Stellmutter, Steckbolzen, Innenrohr mit Lochreihe; rot schraffiert, weil
  // als Spriess nicht zugelassen
  const propView = (x1, x2, cy, pw) => {
    const di = Math.max(3, ds * 0.68);
    const xo2 = x1 + pw + (x2 - x1 - 2 * pw) * 0.55;
    const th = clamp(ds * 1.6, 8, 22);
    let g = K.part('strut', { x: x1 + pw, y: cy - ds / 2, w: xo2 - x1 - pw, h: ds }) + thread(xo2 - th, xo2, ds, cy, 1);
    g += K.part('steelView', { x: xo2, y: cy - di / 2, w: x2 - pw - xo2, h: di }, { width: lw.thin + 0.2 });
    for (let x = xo2 + 8; x < x2 - pw - 5; x += 10) g += `<circle cx="${r1(x)}" cy="${r1(cy)}" r="0.9" fill="${pal.steelLine}"/>`;
    g += K.part('steelView', { x: xo2 - th * 0.6, y: cy - ds * 0.72, w: 5.5, h: ds * 1.44 }, { width: lw.edge });
    g += `<path class="sk-brace-out" d="M${r1(xo2 + 2.5)},${r1(cy - ds * 0.82)} V${r1(cy + ds * 0.82)}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(lw.edge + 0.6)}" stroke-linecap="round"/>`;
    let x = '';
    for (let u = x1; u < x2; u += 7) x += `M${r1(u)},${r1(cy + ds / 2 + 3)} l6,${r1(-ds - 6)}`;
    g += `<path class="sk-not-approved" d="${x}" fill="none" stroke="${pal.react}" stroke-width="${r1(lw.thin + 0.4)}" stroke-opacity="0.85"/>`;
    return g;
  };
  // Holzspriess: Rund- bzw. Kantholz mit Faserlinien. Am rechten Ende ein Keilpaar aus Hartholz zwischen Spriess und
  // Longarine (Nutzer 14.12.2026: der einzelne Keil sah aus wie ein Ausschnitt im Holz): zwei Keile mit gemeinsamer
  // schräger Fläche, der linke von oben, der rechte von unten eingetrieben – je das dicke Ende steht über den Spriess vor
  const timberView = (x1, x2, cy) => {
    const wl = clamp(ds * 0.9, 6, 14);
    const xe = x2 - wl;
    const top = cy - ds / 2;
    const bot = cy + ds / 2;
    const ext = clamp(ds * 0.2, 1.5, 3.5);
    let g = K.part('timberLong', { x: x1, y: top, w: xe - x1, h: ds }, { width: lw.edge + 0.2 });
    let fib = '';
    for (const v of [-0.22, 0.08, 0.3]) fib += `M${r1(x1 + 4)},${r1(cy + v * ds)} C${r1(x1 + (xe - x1) * 0.35)},${r1(cy + v * ds - 1.2)} ${r1(x1 + (xe - x1) * 0.65)},${r1(cy + v * ds + 1.2)} ${r1(xe - 4)},${r1(cy + v * ds)}`;
    g += `<path class="sk-wood-line" d="${fib}" fill="none" stroke="${pal.woodLine}" stroke-width="${lw.hatch}" stroke-opacity="0.7"/>`;
    // gemeinsame schräge Fläche von (xe + 0.8 · wl, top − ext) nach (xe + 0.2 · wl, bot + ext)
    const xAt = (y) => xe + wl * 0.8 - (wl * 0.6 * (y - (top - ext))) / (ds + 2 * ext);
    const wedges = [
      [[xe, top - ext], [xAt(top - ext), top - ext], [xAt(bot), bot], [xe, bot]],
      [[xAt(top), top], [x2, top], [x2, bot + ext], [xAt(bot + ext), bot + ext]],
    ];
    for (const P of wedges) {
      g += K.part('timberLong', { points: P }, { width: lw.edge });
      g += `<polygon class="sk-wedge" points="${P.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}" fill="${pal.woodLine}" fill-opacity="0.35" stroke="none"/>`;
    }
    return g;
  };
  // Spriess in Ansicht: Kopfplatten, Spindel mit Mutter, Rohr bzw. Profil, Achse; geneigt um den Winkel der Enden.
  // Kanalstrebe und Deckenstütze mit eigener Darstellung (channelView, propView)
  const strutView = (xa, ya, xb, yB) => {
    const Ls = Math.hypot(xb - xa, yB - ya);
    const cx = (xa + xb) / 2;
    const cy = (ya + yB) / 2;
    const x1 = cx - Ls / 2;
    const x2 = cx + Ls / 2;
    const pw = 3;
    const sl = clamp(Ls * 0.17, 12, 26);
    let g = K.line(x1 - 6, cy, x2 + 6, cy, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    const special = G.strut.special === 'channel' ? channelView(x1, x2, cy, pw) : G.strut.special === 'prop' ? propView(x1, x2, cy, pw) : G.strut.special === 'timber' ? timberView(x1, x2, cy) : '';
    if (special) {
      g += special;
      if (G.strut.special !== 'timber') for (const x of [x1, x2 - pw]) g += K.headPlate(x, cy, pw, ds + 7);
      const angS = (Math.atan2(yB - ya, xb - xa) * 180) / Math.PI;
      return Math.abs(angS) > 0.05 ? `<g transform="rotate(${r1(angS)} ${r1(cx)} ${r1(cy)})">${g}</g>` : g;
    }
    // Spindel mit Gewinde und Mutter
    const dsp = Math.max(3.4, ds * 0.42);
    g += K.spindle(x1 + pw + 2, x1 + pw + sl - 2, cy, dsp);
    // Rohr bzw. Walzprofil
    g += K.part('strut', { x: x1 + pw + sl, y: cy - ds / 2, w: Ls - 2 * pw - sl, h: ds });
    if (G.strut.kind !== 'CHS') {
      const tfs = clamp(ds * 0.16, 1.8, 3);
      for (const y of [cy - ds / 2 + tfs, cy + ds / 2 - tfs]) g += K.line(x1 + pw + sl, y, x2 - pw, y, { color: pal.brace, cls: 'sk-brace-in' });
    } else g += K.tubeShine(x1 + pw + sl, x2 - pw, cy, ds);
    // Stellmutter mit Knebel am Rohrende
    g += K.nutSide(x1 + pw + sl - 5.5, cy, 5.5, ds * 0.72, { handle: true });
    // Kopfplatten, an der Spindel mit kurzer Aufnahme
    g += K.headPlate(x1, cy, pw, ds + 7, { neck: 2, dn: dsp + 2.4 }) + K.headPlate(x2 - pw, cy, pw, ds + 7);
    const ang = (Math.atan2(yB - ya, xb - xa) * 180) / Math.PI;
    return Math.abs(ang) > 0.05 ? `<g transform="rotate(${r1(ang)} ${r1(cx)} ${r1(cy)})">${g}</g>` : g;
  };

  // Lagen: Longarinen an beiden Wänden, Spriess dazwischen, Lagerkraft rechts
  const xa = xIn1 + hw;
  const xb = xR - hw;
  const tanA = Math.tan(clamp(t.strut.alpha || 0, 0, 59) * RAD);
  const half = (count * bw + (count - 1) * 2) / 2;
  // geneigte Spriesse: alle gleich gerichtet, linkes Ende tiefer wie in der Rechnung (Lage z an der rechten, gerechneten
  // Wand, unteres Ende an der Gegenwand um b · tan α tiefer; die Eingabe hält es über der Sohle). Reicht der Platz für
  // den Winkel nicht, wird flacher gezeichnet (die Beschriftung nennt den Winkel der Rechnung); nur wenn unten gar
  // kein Platz ist, nach oben
  let dyStrut = 0;
  if (tanA > 0 && r.wall.levels.length) {
    const dy = (xb - xa) * tanA;
    const ys = r.wall.levels.map((lv) => Y(lv.s));
    const down = Math.min(dy, yS - half - 6 - Math.max(...ys));
    const up = Math.min(dy, Math.min(...ys) - Y(0) - half);
    dyStrut = down >= Math.min(dy, 6) ? down : -Math.max(0, up);
  }
  r.wall.levels.forEach((lv, i) => {
    const y = Y(lv.s);
    const yl = y + dyStrut;
    s += walerCut(xIn1, 1, yl) + walerCut(xR, -1, y);
    s += strutView(xa, yl, xb, y);
    if (tanA > 0) for (const [x, yy] of [[xa, yl], [xb, y]]) s += `<circle class="sk-pin" cx="${r1(x)}" cy="${r1(yy)}" r="2.6" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
    const ym = (y + yl) / 2;
    over += K.labelFree(placed, (xa + xb) / 2 + 8, ym - ds / 2 - 6, lv.name, { ...T.brace, anchor: 'middle', weight: '600', size: 12 });
    if (tanA > 0 && i === 0) over += K.labelFree(placed, xIn1 + 4, yl >= y ? yl - half - 7 : yl + half + hw * 0.7 + 12, `α = ${f(t.strut.alpha, 1)}°`, { ...T.muted, size: 10 });
    // Lagerkraft der Wand: Pfeil in Richtung Boden, Bezugslinie zur Zahl
    s += K.line(xE, y, xLab - 2, y, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    s += K.arrow(xE + 5, y, xE + 34, y, pal.react, { width: 1.7, head: 7, cls: 'sk-react' });
    over += K.labelFree(placed, xLab, y + 4, `R_${lv.name} = ${f(lv.R)} ${U.R}`, { ...T.react });
  });

  // Fuss: gelenkig gestützt (Lager an der Sohle) oder eingespannt (Einbindung in den Boden)
  if (r.wall.foot) {
    if (t.foot === 'pinned') for (const [xi, d] of [[xIn1, 1], [xR, -1]]) s += `<g class="sk-support"><path class="sk-paper" d="M${r1(xi)},${r1(yS - 6)} l${d * 10},-6 v12 Z" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.edge}" stroke-linejoin="round"/></g>`;
    else {
      // Einspannung: Kamm beidseits des eingebundenen Teils
      let d = '';
      for (let y = yS + 5; y <= yS + emb - 2; y += 6) d += `M${r1(xR - 1)},${r1(y)} l-5,4 M${r1(xOut + 1)},${r1(y)} l5,4 M${r1(xIn1 + 1)},${r1(y)} l5,4 M${r1(xL - 1)},${r1(y)} l-5,4`;
      s += `<path class="sk-beam" d="${d}" fill="none" stroke="${pal.ink}" stroke-width="${lw.thin + 0.3}"/>`;
    }
    s += K.line(xE, yS, xLab - 2, yS, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    s += K.arrow(xE + 5, yS, xE + 34, yS, pal.react, { width: 1.7, head: 7, cls: 'sk-react' });
    over += K.labelFree(placed, xLab, yS + 4, `R_F = ${f(r.wall.foot.R)} ${U.R}`, { ...T.react });
  }

  // Bezeichnung der Bauteile im Graben und unter der Sohle
  const room = xb - xa - 10;
  const fit = (long, short) => (textWidth(long, 10) <= room ? long : short);
  const lvs = r.wall.levels;
  const walerName = `${count > 1 ? `${count} × ` : ''}${t.waler.profile}`;
  const yUnder = (lv) => Y(lv.s) + Math.max(ds / 2, half) + 14;
  if (lvs.length) {
    const tx = (xa + xb) / 2;
    const first = lvs[0];
    const last = lvs[lvs.length - 1];
    const sk = r.strut.kind;
    const sLong = sk === 'timber' ? L(`Holzspriess ${t.strut.profile} cm · C24`, `${timberShort(t.strut.profile).replace(/ (Ø|\d)/, ' strut $1')} cm · C24`) : sk === 'channel' ? L(`Kanalstrebe ${t.strut.profile} · L = ${f(r.strut.L)} m`, `Trench strut ${t.strut.profile} · L = ${f(r.strut.L)} m`)
      : sk === 'prop' ? L(`${t.strut.profile}: nicht zugelassen`, `${t.strut.profile}: not permitted`)
      : r.pit ? L(`Steife ${t.strut.profile}`, `Raker ${t.strut.profile}`) : L(`Spriess ${t.strut.profile}`, `Strut ${t.strut.profile}`);
    const sTxt = fit(sLong, sk === 'prop' ? L('nicht zugelassen', 'not permitted') : sk === 'timber' ? timberShort(t.strut.profile) : t.strut.profile);
    const sStyle = sk === 'prop' ? { ...T.react, anchor: 'middle', size: 10 } : { ...T.muted, anchor: 'middle', size: 10 };
    const wTxt = fit(L(`Longarine ${walerName}`, `Waler ${walerName}`), walerName);
    if (tanA === 0) {
      over += K.labelFree(placed, tx, yUnder(first), sTxt, sStyle);
      const yw = lvs.length > 1 ? yUnder(last) : yUnder(first) + 13;
      if (yw < yS - 4) over += K.labelFree(placed, tx, yw, wTxt, { ...T.muted, anchor: 'middle', size: 10 });
    } else {
      over += K.labelFree(placed, tx, Y(0) - 6 > 30 && t.top * k > 16 ? Y(0) + 12 : yS - 20, sTxt, sStyle);
      over += K.labelFree(placed, tx, yS - 7, wTxt, { ...T.muted, anchor: 'middle', size: 10 });
    }
  }
  const wallText = r.soldier ? `${r.wall.name} · b_T = ${f(t.post.spacing)} m` : r.wall.name;
  over += K.label((xIn1 + xR) / 2, yS + 17, wallText, { ...T.muted, anchor: 'middle', size: 10.5 });

  // Massketten links: Wandkopf, Gelände, Lagen, Sohle; daneben die Grabentiefe h
  const keys = [0, t.top, ...lvs.map((lv) => lv.s), D].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-6);
  s += K.vChain(xDim, keys.map(Y), keys.slice(1).map((v, i) => f(v - keys[i])), xS0);
  s += K.vChain(xH, [y0, yS], [`h = ${f(t.h)}`]);
  // lichte Breite unter dem Boden
  s += K.hChain(yb, [xIn1, xR], [`b = ${f(t.width)}`], yBot - 4);

  const aria = L('Schnitt quer zum Graben: Boden, Verbau, Longarinen, Spriesse, Erddruck nach Lehmann und Lagerkräfte', 'Section across the trench: soil, sheeting, walers, struts, earth pressure after Lehmann and reactions');
  return `${K.svg('sk-section', W, H, aria, s + over)}`;
}

// Zahlenschild an einer Kurve, nur wenn der Platz frei ist
// echtes Minus; mit W bleibt die Zahl ganz in der Skizze (Opus-Prüfung 26.12.2026, U6: siebenstellige Momente ragten
// rechts hinaus)
const numberPut = (K, placed, W = Infinity) => (x, y, v, style, anchor = 'start', d = 2) => {
  const txt = f(v, d).replace('-', '−');
  const b = K.boxOf(x, y, txt, 10, anchor);
  const dx = b[0] < 1 ? 1 - b[0] : b[0] + b[2] > W - 1 ? W - 1 - b[0] - b[2] : 0;
  return K.labelFree(placed, x + dx, y, txt, { ...style, anchor, size: 10 });
};

// ---------- Wand: Querkraft und Moment ----------
export function trenchWallFigure(model, r) {
  const t = model.trench;
  const w = r.wall;
  const sm = w.sol.samples;
  const U = unitsOf(r);
  const K = trenchKit('tw');
  const { pal, lw, T } = K;
  const frame = trenchFrame(t); // wie der Schnitt daneben (w.L = t.top + t.h)
  const k = frame.k;
  const top = frame.yTop;
  const Y = (s) => top + s * k;
  const HALF = 60;
  const GAP = 96;
  const xd = 30;
  const xW = xd + 46; // Wand als Stab mit Lagern
  const X0 = xW + 44;
  // Lager im massgebenden Fall; eine ausgefallene Lage (Zug) nur gestrichelt mit Namen (Änderungsprüfung 26.12.)
  const gcase = (w.cases || []).find((c) => c.key === w.gov);
  const supports = [...w.levels.map((lv, i) => ({ s: lv.s, name: lv.name, out: !!(gcase && gcase.active && !gcase.active[i]) })), ...(w.foot ? [{ s: w.L, name: 'F' }] : [])];
  const keys = [0, ...supports.map((x) => x.s), w.L].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-9);
  const panels = [
    { key: 'V', title: L(`Querkraft V, ${U.R}`, `Shear V, ${U.R}`), pts: sm.map((q) => ({ s: q.s, v: q.V })), kind: 'shear', cls: 'sk-shear' },
    { key: 'M', title: L(`Moment M, ${U.M}`, `Moment M, ${U.M}`), pts: sm.map((q) => ({ s: q.s, v: -q.M })), kind: 'moment', cls: 'sk-moment', sign: -1 },
  ];
  const W = X0 + panels.length * (2 * HALF + GAP) - GAP + 58;
  const H = frame.H;
  let s = '';
  let over = '';
  const placed = [];
  const put = numberPut(K, placed);
  s += K.vChain(xd, keys.map(Y), keys.slice(1).map((v, i) => f(v - keys[i])));
  // Gelände
  if (t.top > 0) {
    s += K.line(xd + 8, Y(t.top), W - 8, Y(t.top), { color: pal.ground, width: lw.thin + 0.2, cls: 'sk-ground', dash: '6 3' }) + K.comb(W - 50, W - 8, Y(t.top));
    over += K.label(W - 10, Y(t.top) - 4, L('Gelände', 'ground'), { ...T.muted, size: 10, anchor: 'end' });
  }
  // Wand als Stab: Lager an den Lagen (Longarinen), Fuss frei, gelenkig oder eingespannt
  s += K.part('steelView', { x: xW - 3, y: Y(0), w: 6, h: Y(w.L) - Y(0) });
  for (const sp of supports) {
    const y = Y(sp.s);
    s += K.line(xW + 4, y, W - 8, y, { color: pal.muted, cls: 'sk-level', dash: '2 3' });
    if (sp.out) {
      over += K.label(xW - 17, y + 4, `${sp.name} ${L('fällt aus', 'drops out')}`, { ...T.muted, anchor: 'end', size: 10 });
      continue;
    }
    if (sp.name === 'F' && t.foot === 'fixed') {
      let d = `M${r1(xW - 11)},${r1(y)} H${r1(xW + 11)}`;
      for (let x = xW - 9; x <= xW + 11; x += 5) d += `M${r1(x)},${r1(y + 1)} l-4,5`;
      s += `<path class="sk-beam" d="${d}" fill="none" stroke="${pal.ink}" stroke-width="${lw.edge}"/>`;
    } else s += `<g class="sk-support"><path class="sk-paper" d="M${r1(xW - 3)},${r1(y)} l-9,-5.5 v11 Z" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${lw.edge}" stroke-linejoin="round"/></g>`;
    over += K.label(xW - 17, y + (sp.name === 'F' && t.foot === 'fixed' ? -4 : 4), sp.name, { ...T.react, anchor: 'end', weight: '600' });
    placed.push(K.boxOf(xW - 17, y + 4, sp.name, 11, 'end'));
  }
  panels.forEach((pn, i) => {
    const xc = X0 + HALF + i * (2 * HALF + GAP);
    const vmax = Math.max(...pn.pts.map((q) => Math.abs(q.v)), 1e-9);
    const sc = HALF / vmax;
    const Xv = (v) => xc + v * sc;
    const first = pn.pts[0];
    const last = pn.pts[pn.pts.length - 1];
    s += K.force(pn.kind, [[xc, Y(first.s)], ...pn.pts.map((q) => [Xv(q.v), Y(q.s)]), [xc, Y(last.s)]], `${pn.cls}-hatch`);
    s += K.line(xc, Y(0), xc, Y(w.L), { width: lw.cut, cap: 'square' });
    for (const sp of supports) s += `<circle class="sk-node" cx="${r1(xc)}" cy="${r1(Y(sp.s))}" r="2.6" fill="${pal.ink}"/>`;
    over += K.txt(xc, 20, pn.title, { ...T.muted, anchor: 'middle', size: 11.5, weight: '600' });
    const cand = [];
    if (pn.key === 'V') {
      for (const sp of supports) {
        const at = pn.pts.filter((q) => Math.abs(q.s - sp.s) < 1e-9);
        for (const [q, dy] of at.length >= 2 ? [[at[0], -4], [at[at.length - 1], 12]] : at.map((q) => [q, 4])) if (Math.abs(q.v) > 0.03 * vmax) cand.push({ q, dy });
      }
    } else for (const q of keyValues(pn.pts, keys, vmax, true)) cand.push({ q, dy: 4 });
    cand.sort((a, b) => Math.abs(b.q.v) - Math.abs(a.q.v));
    for (const { q, dy } of cand) over += put(Xv(q.v) + (q.v >= 0 ? 4 : -4), Y(q.s) + dy, pn.sign ? -q.v : q.v, T[pn.kind], q.v >= 0 ? 'start' : 'end');
  });
  const aria = L(`Wand als Durchlaufträger: Querkraft und Moment ${U.per}`, `Wall as a continuous beam: shear and moment ${U.per}`);
  return `${K.svg('sk-beamfig', W, H, aria, s + over)}`;
}

// ---------- Longarine im Grundriss ----------
export function trenchWalerFigure(model, r) {
  const t = model.trench;
  const wl = r.waler;
  const g = wl.gov;
  const sol = g.waler.sol;
  const K = trenchKit('tl');
  const { pal, lw, T } = K;
  const G = memberGeo(t);
  const x0 = 46;
  const Wpx = 580;
  const k = Wpx / wl.L;
  const X = (x) => x0 + x * k;
  const W = x0 + Wpx + 46;
  let s = '';
  let over = '';
  const placed = [];
  const put = numberPut(K, placed, W);
  // Grundriss: Boden, Verbau im waagrechten Schnitt, Longarine in Draufsicht, Spriesse abgebrochen
  const yTop = 30;
  const soilH = 30;
  const P = K.planStrip({ X, x0: 0, x1: wl.L, y: yTop, soilH, t, r, G, k, posts: wl.posts, struts: wl.supports, wal: [0, wl.L], stub: 22 });
  s += P.svg;
  // Last aus der Wand: Streckenlast (Dielen) bzw. Einzellasten der Träger
  const yL0 = yTop + 4;
  if (r.soldier) {
    for (const x of wl.posts) s += K.arrow(X(x), yL0, X(x), P.yWall - 2, pal.earth, { width: 1.9, head: 7, cls: 'sk-earth' });
    over += K.label(x0, yTop - 8, `F = R_${g.name} = ${f(g.R)} kN ${L('je Träger', 'per pile')}, b_T = ${f(t.post.spacing)} m, ${L('erster Träger', 'first pile')} δ = ${f(wl.offsetM)} m`, { ...T.earth });
  } else {
    const n = Math.max(6, Math.round(Wpx / 26));
    s += K.line(X(0), yL0, X(wl.L), yL0, { color: pal.earth, width: lw.edge, cls: 'sk-moment-hatch' });
    for (let i = 0; i <= n; i++) s += K.arrow(X(0) + (Wpx * i) / n, yL0, X(0) + (Wpx * i) / n, P.yWall - 2, pal.earth, { width: 1.1, head: 5, cls: 'sk-earth' });
    over += K.label(x0, yTop - 8, `q = R_${g.name} = ${f(g.R)} kN/m`, { ...T.earth });
  }
  over += K.txt(W - 46, yTop - 8, L('Grundriss', 'Plan'), { ...T.muted, anchor: 'end', size: 10 });
  // Lagerkräfte = Kräfte in den Spriessen (in der gezeichneten Lage der Träger)
  const yR = P.yEnd + 22;
  // Nummer unter allen Spriessen der Longarine wie in den Meldungen; ein ausgefallener (Zug) ohne Pfeil, „fällt aus“
  // (Änderungsprüfung 26.12.: sonst rutschten die Nummern nach, S4 fehlte)
  wl.supports.forEach((sx, j) => {
    const x = X(sx);
    const re = sol.reactions.find((q) => Math.abs(q.s - sx) < 1e-6);
    if (re) {
      s += K.arrow(x, P.yEnd + 9, x, P.yPlate + 5, pal.react, { width: 1.6, head: 6, cls: 'sk-react' });
      over += K.label(x + 6, P.yEnd + 7, f(re.R, 1), { ...T.react, size: 10 });
    } else over += K.label(x + 6, P.yEnd + 7, L('fällt aus', 'drops out'), { ...T.muted, size: 10 });
    over += K.txt(x, yR + 4, `S${j + 1}`, { ...(re ? T.brace : T.muted), size: 10, anchor: 'middle', weight: '600' });
  });
  // Nachweis des Spriesses mit einer anderen Lage der Träger (Rühlwand: δ für die grösste Spriesskraft) oder aus einer
  // anderen Lage der Longarinen: massgebende Spriesskraft wie im Nachweis dazuschreiben
  const sg = r.strut.gov;
  const otherOffset = r.soldier && Math.abs(wl.offsetR - wl.offsetM) > 1e-9;
  const govText = otherOffset || sg !== g
    ? L(`${r.pit ? 'Steifenkraft' : 'Spriesskraft'} massgebend${sg !== g ? ` in Lage ${sg.name}` : ''}${otherOffset ? ` mit erstem Träger bei δ = ${f(wl.offsetR)} m` : ''}: R_max = ${f(sg.waler.Rmax, 1)} kN (S${sg.waler.RmaxIdx + 1})`,
      `Governing ${r.pit ? 'raker' : 'strut'} force${sg !== g ? ` at level ${sg.name}` : ''}${otherOffset ? ` with the first pile at δ = ${f(wl.offsetR)} m` : ''}: R_max = ${f(sg.waler.Rmax, 1)} kN (S${sg.waler.RmaxIdx + 1})`)
    : '';
  if (govText) over += K.label(x0, yR + 22, govText, { ...T.react, size: 10.5 });
  // Masskette
  const yd = yR + 30 + (govText ? 18 : 0);
  const pts = [0, ...wl.supports, wl.L].filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-9);
  s += K.hChain(yd, pts.map(X), pts.slice(1).map((v, i) => f(v - pts[i])));
  // V und M
  const HALF = 46;
  const panels = [
    { key: 'V', title: L('Querkraft V, kN', 'Shear V, kN'), pts: sol.samples.map((q) => ({ s: q.s, v: q.V })), kind: 'shear', cls: 'sk-shear', yc: yd + 44 + HALF, flip: -1 },
    { key: 'M', title: L('Moment M, kNm', 'Moment M, kNm'), pts: sol.samples.map((q) => ({ s: q.s, v: q.M })), kind: 'moment', cls: 'sk-moment', yc: yd + 44 + HALF + 2 * HALF + 50, flip: 1 },
  ];
  const keys = sol.reactions.map((re) => re.s);
  for (const pn of panels) {
    const vmax = Math.max(...pn.pts.map((q) => Math.abs(q.v)), 1e-9);
    const sc = HALF / vmax;
    const Yv = (v) => pn.yc + pn.flip * v * sc;
    const first = pn.pts[0];
    const last = pn.pts[pn.pts.length - 1];
    s += K.force(pn.kind, [[X(first.s), pn.yc], ...pn.pts.map((q) => [X(q.s), Yv(q.v)]), [X(last.s), pn.yc]], `${pn.cls}-hatch`, 90);
    s += K.line(X(0), pn.yc, X(wl.L), pn.yc, { width: lw.cut, cap: 'square' });
    for (const ks of keys) s += `<circle class="sk-node" cx="${r1(X(ks))}" cy="${r1(pn.yc)}" r="2.4" fill="${pal.ink}"/>`;
    over += K.txt(x0 - 6, pn.yc - HALF - 16, pn.title, { ...T.muted, size: 11.5, weight: '600' });
    placed.push(K.boxOf(x0 - 6, pn.yc - HALF - 16, pn.title, 11.5, 'start'));
    const cand = [];
    if (pn.key === 'V') {
      for (const ks of [...keys, ...(r.soldier ? wl.posts : [])]) {
        const at = pn.pts.filter((q) => Math.abs(q.s - ks) < 1e-9);
        for (const q of at.length >= 2 ? [at[0], at[at.length - 1]] : at) if (Math.abs(q.v) > 0.03 * vmax) cand.push(q);
      }
    } else for (const q of keyValues(pn.pts, [0, ...keys, wl.L], vmax, true)) cand.push(q);
    cand.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    // Zahl ausserhalb der Fläche; ist dort kein Platz (z. B. Titel darüber), innen an der Spitze
    for (const q of cand) {
      const out = pn.flip * q.v >= 0;
      over += put(X(q.s), Yv(q.v) + (out ? 12 : -4), q.v, T[pn.kind], 'middle', 1) || put(X(q.s), Yv(q.v) + (out ? -4 : 12), q.v, T[pn.kind], 'middle', 1);
    }
  }
  const H = panels[1].yc + HALF + 24;
  const aria = L(`Longarine der Lage ${g.name} im Grundriss: Last, ${r.pit ? 'Steifen' : 'Spriesse'}, Querkraft und Moment`, `Waler of level ${g.name} in plan: load, ${r.pit ? 'rakers' : 'struts'}, shear and moment`);
  return `${K.svg('sk-beamfig', W, H, aria, s + over)}`;
}
