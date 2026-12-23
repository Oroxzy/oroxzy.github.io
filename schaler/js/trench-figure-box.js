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

// Farben der Hersteller wie bei der Rahmenschalung (figure-panel.js), nach Herstellerfotos (abgerufen 23.12.2026, Farbwert
// nach Augenmass). plate: Bleche im Schnitt, Stützen und Schneide; face: Platte in Ansicht und Teile in Ansicht (heller,
// wie Stahl in Ansicht heller ist als geschnitten); strut, strutLine: Rohr der Streben und sein Umriss
//   SBH 100/300/600               Platten und Stiele gelb, Streben blau (sbh-verbau.de, shoring-solutions/box-shoring)
//   BPG Leichtbox 100/300,        gelb lackiert, Streben rot (baupowergroup.ch, produkte/standardbox-600)
//   Standardbox 600
//   Ischebeck GIGANT Alu          Aluminium blank, Streben rot (ischebeck.de, verbausysteme)
// Gewinde der Spindel, Stellmutter und Kopfplatten bleiben Stahl. Papierstile ohne Farbe; dunkle Gegenstücke in
// css/schaler.css (Skizzen im dunklen Thema, Verbaubox).
const BOX_TONES = [
  [/^sbh-/, { plate: '#f2c500', face: '#f9e280', strut: '#1f3a93', strutLine: '#13245b' }],
  [/^bpg-/, { plate: '#efbe1c', face: '#f7df8e', strut: '#c8242b', strutLine: '#7c161b' }],
  [/^gigant-/, { plate: '#c3c7cb', face: '#e1e3e5', strut: '#c4202a', strutLine: '#7c161b' }],
];
const boxTone = (K, id) => (K.S.paper ? null : (BOX_TONES.find(([re]) => re.test(id || '')) || [null, null])[1]);
// Farben für K.part: Teil der Platte (steel geschnitten bzw. Stütze, steelView in Ansicht) bzw. Strebe; ohne Farbe {}
const toneOf = (col) => (kind) => (!col ? {} : kind === 'strut' ? { fill: col.strut, stroke: col.strutLine } : { fill: kind === 'steel' ? col.plate : col.face });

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
  const col = boxTone(K, t.box.type);
  const tone = toneOf(col);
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
    // Schneide der Grundplatte: Aussenseite gerade, Innenseite läuft unten schräg auf das äussere Blech zu
    const cut = clamp(0.16 * k, 7, 16);
    const X = (a) => xi + side * a;
    (top > 0 ? [[yJoint, yS], [Y(0), yJoint]] : [[Y(0), yS]]).forEach(([y1, y2], i) => {
      if (i > 0 || tw < 7) {
        w += K.part('steelView', R(0, tw, y1, y2), { width: lw.cut, ...tone('steelView') });
        w += K.part('steel', R(tw - skin, tw, y1, y2), { width: lw.edge, hatch: false, ...tone('steel') });
        w += K.part('steel', R(0, skin, y1, y2), { width: lw.edge, hatch: false, ...tone('steel') });
        return;
      }
      const tip = tw - skin * 1.3;
      w += `<polygon class="sk-paper" points="${r1(X(0))},${r1(y2 - cut)} ${r1(X(tip))},${r1(y2 + 0.5)} ${r1(X(0))},${r1(y2 + 0.5)}" fill="${pal.paper}"/>`;
      // Sohle bis an die Spitze der Schneide (sonst grenzte unter der Fase Boden ohne Linie an Weiss; Änderungsprüfung F-3)
      w += K.ground(X(tip), X(0), y2, false);
      w += K.part('steelView', { points: [[X(0), y1], [X(tw), y1], [X(tw), y2], [X(tip), y2], [X(0), y2 - cut]] }, { width: lw.cut, ...tone('steelView') });
      w += K.part('steel', R(tw - skin, tw, y1, y2), { width: lw.edge, hatch: false, ...tone('steel') });
      w += K.part('steel', { points: [[X(0), y1], [X(skin), y1], [X(skin), y2 - cut + skin * 0.9], [X(tip), y2], [X(tip - skin * 0.2), y2], [X(0), y2 - cut]] }, { width: lw.edge, hatch: false, ...tone('steel') });
    });
    if (top > 0) {
      w += K.line(xi, yJoint, xi + side * tw, yJoint, { color: pal.ink, width: lw.edge + 0.4, cls: 'sk-beam' });
      // Stecklasche am Stoss (Verbinder mit zwei Bolzen), grabenseitig auf den Stützen
      const lh = clamp(0.22 * k, 10, 20);
      w += K.part('steelView', { x: Math.min(X(0), X(-2.2)), y: yJoint - lh / 2, w: 2.2, h: lh }, { width: lw.thin + 0.2, ...tone('steelView') });
      w += `<path class="sk-brace-out sk-box-bolt" d="M${r1(X(-1.1))},${r1(yJoint - lh * 0.3)}h0M${r1(X(-1.1))},${r1(yJoint + lh * 0.3)}h0" fill="none" stroke="${pal.steelLine}" stroke-width="1.7" stroke-linecap="round"/>`;
    }
    // Anschlagöse oben auf der Stütze
    const er = clamp(tw * 0.22, 2, 3.4);
    w += `<path class="sk-brace-out sk-box-eye" d="M${r1(X(tw / 2) - er)},${r1(Y(0))} v${r1(-er * 0.7)} a${r1(er)},${r1(er)} 0 0 1 ${r1(2 * er)},0 v${r1(er * 0.7)}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(lw.edge)}" stroke-linecap="round"/>`;
    return w;
  };
  s += plates(xIn1, -1) + plates(xR, 1);

  // Streben: Kopfplatten an den Platten, Spindel mit Gewinde, Rohr
  const strutAt = (y) => {
    const pw = 3;
    const sl = clamp((xR - xIn1) * 0.18, 10, 26);
    let g = K.line(xIn1 - 2, y, xR + 2, y, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    const dsp = ds * 0.46;
    g += K.spindle(xIn1 + pw + 2, xIn1 + pw + sl - 2, y, dsp);
    // Rohr in der Farbe des Herstellers: Lichtkante hell statt im Umriss (auf dem dunklen Rohr sonst unsichtbar)
    g += K.part('strut', { x: xIn1 + pw + sl, y: y - ds / 2, w: xR - xIn1 - 2 * pw - sl, h: ds }, tone('strut')) + (col ? K.tubeShine(xIn1 + pw + sl, xR - pw, y, ds, pal.paper, 'sk-box-shine') : K.tubeShine(xIn1 + pw + sl, xR - pw, y, ds));
    // Spindelmutter (Sechskant) mit Knebel am Rohrende
    g += K.nutSide(xIn1 + pw + sl - 5.5, y, 5.5, ds * 0.7, { handle: true });
    // Kopfplatten an den Stützen der Platten, an der Spindel mit kurzer Aufnahme
    g += K.headPlate(xIn1, y, pw, ds + 8, { neck: 2, dn: dsp + 2.6 }) + K.headPlate(xR - pw, y, pw, ds + 8);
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
    ov += K.labelFree(placed, xLab, yMid + 21, plateText(p), { ...T.muted, size: 10 });
  }

  // Massketten links: Platten (Aufsatz, Grund), Grabentiefe h; unten lichte Breite und Grabenbreite
  const keys = top > 0 ? [Y(0), yJoint, yS] : [Y(0), yS];
  s += K.vChain(xDim, keys, top > 0 ? [f(top), f(b.base.H)] : [f(b.base.H)], xS0);
  s += K.vChain(xH, [y0, yS], [`h = ${f(t.h)}`]);
  s += K.hChain(yb, [xIn1, xR], [`b = ${f(t.width)}`], yBot - 4);
  s += K.hChain(yb + 20, [xL, xOut], [`≈ ${f(b.gb)}`], yb + 4);
  ov += K.txt(xS0, 32, L('Lage der Streben schematisch (Unterlage: nur h_c)', 'Strut positions schematic (documentation: h_c only)'), { ...T.muted, size: 10 });

  const aria = L('Schnitt quer zum Graben mit Verbaubox: Boden, Platten, Streben, Erddruck nach Lehmann und Rk je Platte', 'Section across the trench with a trench box: soil, plates, struts, earth pressure after Lehmann and Rk per plate');
  return K.svg('sk-section', W, H, aria, s + ov);
}

// ---------- Ansicht einer Platte von innen ----------
export function trenchBoxFrontFigure(model, r) {
  const t = model.trench;
  const b = r.box;
  const K = trenchKit('tbf');
  const { pal, lw, T } = K;
  const tone = toneOf(boxTone(K, t.box.type));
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
  // Umriss der Platten kräftig (Hauptbauteil), Holme oben und unten als feine Kanten, an der Grundplatte unten die
  // Schneide (dunkler Streifen mit der Fase als feine Linie)
  const mid = (lw.cut + lw.edge) / 2;
  const rail = clamp(0.12 * k, 5, 11);
  const cutH = clamp(0.1 * k, 5, 9);
  (top > 0 ? [[yJoint, yS], [Y(0), yJoint]] : [[Y(0), yS]]).forEach(([y1, y2], i) => {
    s += K.part('steelView', { x: xa, y: y1, w: xb - xa, h: y2 - y1 }, { width: 0, ...tone('steelView') });
    if (i === 0) s += K.part('steel', { x: xa + post, y: y2 - cutH, w: xb - xa - 2 * post, h: cutH }, { width: lw.thin + 0.2, hatch: false, ...tone('steel') })
      + K.line(xa + post, y2 - cutH * 0.45, xb - post, y2 - cutH * 0.45, { color: pal.steelLine, width: lw.hatch, cls: 'sk-brace-out' });
    if (y2 - y1 > 4 * rail) s += `<path class="sk-brace-out sk-box-rail" d="M${r1(xa + post)},${r1(y1 + rail)} H${r1(xb - post)}${i === 0 ? '' : ` M${r1(xa + post)},${r1(y2 - rail)} H${r1(xb - post)}`}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.thin}"/>`;
  });
  for (const x of [xa, xb - post]) s += K.part('steel', { x, y: Y(0), w: post, h: yS - Y(0) }, { width: lw.edge, hatch: false, ...tone('steel') });
  for (const [y1, y2] of top > 0 ? [[yJoint, yS], [Y(0), yJoint]] : [[Y(0), yS]]) s += `<rect class="sk-brace-out" x="${r1(xa)}" y="${r1(y1)}" width="${r1(xb - xa)}" height="${r1(y2 - y1)}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(mid)}" stroke-linejoin="round"/>`;
  if (top > 0) {
    s += K.line(xa, yJoint, xb, yJoint, { color: pal.ink, width: lw.edge + 0.4, cls: 'sk-beam' });
    // Stecklaschen am Stoss auf beiden Stützen, je zwei Bolzen
    const lw2 = clamp(post * 0.5, 4, 9);
    const lh = clamp(0.22 * k, 10, 20);
    for (const xc of [xa + post / 2, xb - post / 2]) {
      s += K.part('steelView', { x: xc - lw2 / 2, y: yJoint - lh / 2, w: lw2, h: lh }, { width: lw.thin + 0.3, ...tone('steelView') });
      s += `<path class="sk-brace-out sk-box-bolt" d="M${r1(xc)},${r1(yJoint - lh * 0.3)}h0M${r1(xc)},${r1(yJoint + lh * 0.3)}h0" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(clamp(lw2 * 0.36, 1.6, 2.6))}" stroke-linecap="round"/>`;
    }
  }
  // Anschlagösen oben auf den Stützen
  if (post >= 6) for (const xc of [xa + post / 2, xb - post / 2]) {
    const er = clamp(post * 0.2, 2.2, 3.6);
    s += `<path class="sk-brace-out sk-box-eye" d="M${r1(xc - er)},${r1(Y(0))} v${r1(-er * 0.7)} a${r1(er)},${r1(er)} 0 0 1 ${r1(2 * er)},0 v${r1(er * 0.7)}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(lw.edge)}" stroke-linecap="round"/>`;
  }

  // Streben im Schnitt an beiden Stützen
  const levels = boxStrutLevels(b);
  for (const z of levels) {
    const y = yS - z * k;
    for (const xc of [xa + post / 2, xb - post / 2]) {
      const ro = ds / 2;
      const ri = Math.max(ro - clamp(ro * 0.28, 1.6, 3), 1);
      // Aufnahme der Strebe an der Stütze (Platte mit vier Schrauben), davor das Rohr im Schnitt
      const sw2 = Math.min(post - 1.5, ro * 2 + 7);
      const sh2 = ro * 2 + 8;
      if (sw2 > ro * 2 + 1.5) {
        s += K.part('steelView', { x: xc - sw2 / 2, y: y - sh2 / 2, w: sw2, h: sh2 }, { width: lw.thin + 0.3, ...tone('steelView') });
        s += `<path class="sk-brace-out sk-box-bolt" d="${[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => `M${r1(xc + u * (sw2 / 2 - 1.8))},${r1(y + v * (sh2 / 2 - 1.8))}h0`).join('')}" fill="none" stroke="${pal.steelLine}" stroke-width="1.5" stroke-linecap="round"/>`;
      }
      const circle = (rr, sweep) => `M${r1(xc - rr)},${r1(y)} a${r1(rr)},${r1(rr)} 0 1 ${sweep} ${r1(2 * rr)},0 a${r1(rr)},${r1(rr)} 0 1 ${sweep} ${r1(-2 * rr)},0 Z`;
      s += K.part('strutCut', { d: `${circle(ro, 0)} ${circle(ri, 1)}` }, { hatch: false, ...tone('strut') });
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
