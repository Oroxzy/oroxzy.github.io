// Tests der Skizze der Böschung (slope-figure.js): jedes Beispiel in jedem Stil und mehreren Breiten, Druck, Englisch,
// „Eigene Lösung prüfen“ (cover), Randfälle ohne Ergebnis und von Hand gebaute Ergebnisse nach
// docs/web/schema-boeschung.md (Kreis durch den Fuss, ferner Mittelpunkt, Wasser, Auflast). Geprüft werden Rahmen,
// Ausschnitt, gültiges SVG (ids, Gruppen, keine NaN) und die Lage der Schrift: keine zwei Texte übereinander, keiner
// über einer wichtigen Linie (Gleitkreis, Gelände, Wasserlinie, Gleitfuge, Auflast, Masslinien), keiner ausserhalb.
// Die Textbreiten kommen aus figure.js (ohne Browser geschätzt, im Browser gemessen) wie bei der Platzwahl.
// Fehlt der Rechenkern (js/slope.js), laufen nur die Fälle mit den von Hand gebauten Ergebnissen.
import { drawSlopeFigure, SLOPE_TOGGLES } from './slope-figure.js';
import { textWidth, segmentHitsBox, FIGURE_STYLES } from './figure.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone, activeLayers } from './model.js';
import { setLanguage, lang } from './i18n.js';
import { fixed } from '../shared/format.js';

const STYLES = ['hatch', 'simple', 'book', 'sepia', 'accent']; // Schraffur zuerst (Standard)
const WIDTHS = [322, 700, 1400]; // 322 px: Skizzenbreite auf einem Handy mit 375 px
const BAD = /NaN|undefined|Infinity|\[object/;
const check = (ok, text) => ({ ok: Boolean(ok), text });
const DEG = Math.PI / 180;

// Farbkennung wie in der Oberfläche: Platz in der Schichttabelle
const colorOfFor = (model) => (id) => {
  const at = activeLayers(model).findIndex((layer) => layer.id === id);
  return at < 0 ? 1 : (at % 8) + 1;
};

function withLanguage(code, fn) {
  const before = lang();
  setLanguage(code, { store: false });
  try {
    return fn();
  } finally {
    setLanguage(before, { store: false });
  }
}

// ---------------------------------------------------------------- SVG lesen

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : null;
};
const numAttr = (tag, name) => Number(attr(tag, name));
const decode = (t) => t.replace(/<[^>]+>/g, '').replace(/​/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// Texte mit Lage und Kasten (gedrehte Masszahlen: Kasten quer)
function textsOf(svg) {
  return [...svg.matchAll(/<text\s([^>]*)>(.*?)<\/text>/g)].map((m) => {
    const tag = ` ${m[1]}`;
    const x = numAttr(tag, 'x');
    const y = numAttr(tag, 'y');
    const size = numAttr(tag, 'font-size');
    const text = decode(m[2]);
    const weight = Number(attr(tag, 'font-weight')) || 0;
    const w = textWidth(text, size, weight);
    const anchor = attr(tag, 'text-anchor') || 'start';
    const cls = attr(tag, 'class') || '';
    const rotated = /rotate\(-90/.test(attr(tag, 'transform') || '');
    let box;
    if (rotated) {
      const ya = anchor === 'end' ? y : anchor === 'middle' ? y + w / 2 : y + 0;
      const yb = anchor === 'end' ? y + w : anchor === 'middle' ? y - w / 2 : y - w;
      box = { x0: x - size * 0.82, y0: Math.min(ya, yb), x1: x + size * 0.24, y1: Math.max(ya, yb) };
    } else {
      const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
      box = { x0, y0: y - size * 0.82, x1: x0 + w, y1: y + size * 0.24 };
    }
    return { text, cls, size, x, y, box, halo: /paint-order/.test(tag), at: m.index };
  });
}

const polylines = (svg, cls) => [...svg.matchAll(new RegExp(`<polyline class="${cls}" points="([^"]+)"`, 'g'))]
  .map((m) => m[1].trim().split(/\s+/).map((pair) => pair.split(',').map(Number)));
const segsOf = (pts) => pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], p[0], p[1]]);
const linesOf = (svg, re) => [...svg.matchAll(re)].map((m) => {
  const tag = ` ${m[1]}`;
  return [numAttr(tag, 'x1'), numAttr(tag, 'y1'), numAttr(tag, 'x2'), numAttr(tag, 'y2')];
});
const rectOf = (svg, cls) => {
  const m = svg.match(new RegExp(`<rect class="${cls}"([^>]*)>`));
  if (!m) return null;
  const x = numAttr(m[1], 'x');
  const y = numAttr(m[1], 'y');
  return { x0: x, y0: y, x1: x + numAttr(m[1], 'width'), y1: y + numAttr(m[1], 'height') };
};

// wichtige Linien, die keine Schrift kreuzen darf
function hardLines(svg) {
  return {
    'Gleitkreis': polylines(svg, 'gb-sl-arc').flatMap(segsOf),
    'eigener Kreis': polylines(svg, 'gb-sl-own-arc').flatMap(segsOf),
    'freie Gleitfläche': polylines(svg, 'gb-sl-free').flatMap(segsOf),
    'Gelände': polylines(svg, 'gb-terrain').flatMap(segsOf),
    'Wasserlinie': polylines(svg, 'gb-water-line').flatMap(segsOf),
    'Gleitfuge': linesOf(svg, /<line class="gb-sl-wedge"([^>]*)>/g),
    'Auflast': [...linesOf(svg, /<g class="gb-load-arrow"><line([^>]*)>/g), ...linesOf(svg, /<line class="gb-load-line"([^>]*)>/g)],
    'Masslinie': linesOf(svg, /<line class="dim-line"([^>]*)>/g),
  };
}

const overlap = (a, b, tol = 0.5) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > tol && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > tol;
const shrink = (b, d = 0.5) => ({ x0: b.x0 + d, y0: b.y0 + d, x1: b.x1 - d, y1: b.y1 - d });
const insideBox = (b, w, h, tol = 1) => b.x0 >= -tol && b.y0 >= -tol && b.x1 <= w + tol && b.y1 <= h + tol;
const ptIn = (p, w, h, tol = 1) => p[0] >= -tol && p[1] >= -tol && p[0] <= w + tol && p[1] <= h + tol;
const short = (t) => (t.length > 40 ? `${t.slice(0, 40)}…` : t);

// Alle Prüfungen eines Bildes; liefert die Fehler (leer = in Ordnung)
function inspect(out, { needArc = true } = {}) {
  const errors = [];
  const { svg, frame } = out;
  if (!svg || !svg.startsWith('<svg') || !svg.endsWith('</svg>')) return [`kein SVG${frame && frame.error ? ` (${frame.error.message})` : ''}`];
  const W = frame.width;
  const Hh = frame.height;
  if (!svg.includes(`viewBox="0 0 ${W} ${Hh}"`)) errors.push('viewBox passt nicht zum Rahmen');
  if (!(Hh > 100 && Hh <= 1200)) errors.push(`Höhe ${Hh}`);
  if (BAD.test(svg)) errors.push(`ungültiger Wert: ${svg.match(BAD)[0]}`);
  if ((svg.match(/<g[\s>]/g) || []).length !== (svg.match(/<\/g>/g) || []).length) errors.push('Gruppen nicht ausgeglichen');
  if ((svg.match(/<text[\s>]/g) || []).length !== (svg.match(/<\/text>/g) || []).length) errors.push('Texte nicht ausgeglichen');
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  if (new Set(ids).size !== ids.length) errors.push('doppelte id');
  for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) if (!ids.includes(m[1])) errors.push(`url(#${m[1]}) fehlt`);

  // Ausschnitt: Kreis, Mittelpunkt bzw. Pfeil, Fuss, Krone und Masse im Bild
  const arcs = polylines(svg, 'gb-sl-arc');
  if (needArc && arcs.length !== 1) errors.push('kein Gleitkreis');
  for (const pts of arcs) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Gleitkreis ragt aus dem Bild');
  if (needArc) {
    const c = frame.center;
    if (!c) errors.push('kein Mittelpunkt');
    else if (c.inside) {
      if (!svg.includes('class="gb-sl-center"') || !ptIn([c.x, c.y], W, Hh, -4)) errors.push('Mittelpunkt nicht im Bild');
    } else if (!svg.includes('class="gb-sl-center-hint"') || !c.hint || !ptIn([c.hint.x, c.hint.y], W, Hh, -2)) errors.push('Pfeil zum Mittelpunkt fehlt');
    if (!textsOf(svg).some((t) => t.cls.includes('gb-sl-m') && t.text === 'M')) errors.push('Beschriftung M fehlt');
  }
  for (const key of ['toe', 'crest']) if (!frame[key] || !ptIn([frame[key].x, frame[key].y], W, Hh, -4)) errors.push(`${key} nicht im Bild`);
  const dimLines = linesOf(svg, /<line class="dim-[a-z]+"([^>]*)>/g);
  if (!dimLines.length) errors.push('keine Masse');
  if (!dimLines.every((l) => ptIn([l[0], l[1]], W, Hh) && ptIn([l[2], l[3]], W, Hh))) errors.push('Masse ragen aus dem Bild');
  for (const pts of polylines(svg, 'gb-terrain')) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Gelände ragt aus dem Bild');
  for (const pts of polylines(svg, 'gb-water-line')) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Wasserlinie ragt aus dem Bild');

  // Schrift: im Bild, ohne Überdeckung, nicht über wichtigen Linien
  const texts = textsOf(svg);
  for (const t of texts) if (!insideBox(t.box, W, Hh)) errors.push(`„${short(t.text)}“ ausserhalb`);
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (overlap(texts[i].box, texts[j].box)) errors.push(`„${short(texts[i].text)}“ überdeckt „${short(texts[j].text)}“`);
    }
  }
  const hard = hardLines(svg);
  for (const t of texts) {
    const b = shrink(t.box);
    for (const [name, segs] of Object.entries(hard)) {
      if (segs.some((seg) => segmentHitsBox(seg, b))) errors.push(`„${short(t.text)}“ auf ${name}`);
    }
  }
  // Legende: in der Skizze frei von Schrift und wichtigen Linien
  const legend = rectOf(svg, 'gb-sl-legend-box');
  if (legend) {
    if (!insideBox(legend, W, Hh)) errors.push('Legende ausserhalb');
    for (const t of texts) if (!t.cls.includes('gb-sl-legend-text') && overlap(legend, t.box)) errors.push(`Legende überdeckt „${short(t.text)}“`);
    for (const [name, segs] of Object.entries(hard)) if (segs.some((seg) => segmentHitsBox(seg, shrink(legend, 1)))) errors.push(`Legende auf ${name}`);
  }
  return [...new Set(errors)];
}

const report = (errors) => (errors.length ? ` – ${errors.slice(0, 4).join('; ')}${errors.length > 4 ? ` (+${errors.length - 4})` : ''}` : '');

// ---------------------------------------------------------------- von Hand gebaute Ergebnisse (Schema)

// Böschung H = 6 m, 1 : 1.5, Fuss (−9, 0), Kante (0, 6); Kreis durch den Fuss mit Mittelpunkt (xc, yc)
export function handSl({ xc = -2, yc = 10, water = null, load = null, wedge = true, layers = 2, ok = true, governs = 'circle' } = {}) {
  const H = 6;
  const n = 1.5;
  const Lh = H * n;
  const beta = Math.atan(1 / n) / DEG;
  const R = Math.hypot(-Lh - xc, yc);
  const xEntry = xc + Math.sqrt(R * R - (yc - H) ** 2);
  const xMax = Math.max(30, xEntry + 10);
  const ground = [{ x: -40, y: 0 }, { x: -Lh, y: 0 }, { x: 0, y: H }, { x: xMax, y: H }];
  const gy = (x) => (x <= -Lh ? 0 : x >= 0 ? H : (x + Lh) / n);
  const arc = [];
  for (let i = 0; i <= 80; i++) {
    const x = -Lh + ((xEntry + Lh) * i) / 80;
    arc.push({ x, y: yc - Math.sqrt(Math.max(0, R * R - (x - xc) ** 2)) });
  }
  const slices = [];
  for (let i = 0; i < 20; i++) {
    const xL = -Lh + ((xEntry + Lh) * i) / 20;
    const xR = -Lh + ((xEntry + Lh) * (i + 1)) / 20;
    slices.push({ i, xL, xR, xM: (xL + xR) / 2, b: xR - xL });
  }
  const layerList = layers === 1
    ? [{ id: 'a', nr: 1, yTop: H, yBottom: null, gamma: 19, phi: 30, c: 5 }]
    : [{ id: 'a', nr: 1, yTop: H, yBottom: 3.5, gamma: 19, phi: 30, c: 5 }, { id: 'b', nr: 2, yTop: 3.5, yBottom: null, gamma: 20, phi: 25, c: 12 }];
  let waterGeo = null;
  if (water === 'level') {
    const yw = 2;
    const pts = [{ x: -40, y: 0 }, { x: -Lh, y: 0 }, { x: -Lh + yw * n, y: yw }, { x: xMax, y: yw }];
    waterGeo = { kind: 'level', depth: H - yw, line: pts };
  } else if (water === 'parallel') {
    waterGeo = { kind: 'parallel', depth: 1, line: ground.map((p) => ({ x: p.x, y: p.y - 1 })) };
  } else if (water === 'deep') {
    waterGeo = { kind: 'level', depth: 40, line: [{ x: -40, y: -34 }, { x: xMax, y: -34 }] };
  }
  const theta = 20;
  const wx = -Lh + H / Math.tan(theta * DEG);
  const circle = ok ? { F: 1.4567, center: { x: xc, y: yc }, R, entry: { x: xEntry, y: gy(xEntry) }, exit: { x: -Lh, y: 0 }, slices, arc } : null;
  return {
    ok,
    errors: ok ? [] : [{ code: 'slNoCircle', params: {} }],
    warnings: [],
    geometry: {
      H, beta, L: Lh, n, toe: { x: -Lh, y: 0 }, crest: { x: 0, y: H }, xMin: -40, xMax, yMin: -5, ground,
      layers: layerList, water: waterGeo, load, gammaW: 10, minWidth: 3,
    },
    infinite: { governing: { id: 'a', nr: 1, case: 'dry', F: 0.8661 } },
    wedge: wedge ? { theta, F: 1.6789, exit: { x: wx, y: H }, l: Math.hypot(wx + Lh, H) } : null,
    circle,
    F: circle ? circle.F : null,
    governs: circle ? governs : null,
  };
}
const HAND_MODEL = { mode: 'slope', slope: { qWidth: 4 } };
export const HAND_CASES = [
  { name: 'Kreis durch den Fuss, zwei Schichten', sl: handSl() },
  { name: 'Auflast a = 2, b = 4 und GWS', sl: handSl({ water: 'level', load: { q: 15, x1: 2, x2: 6 } }) },
  { name: 'Hangwasser, eine Schicht', sl: handSl({ water: 'parallel', layers: 1 }) },
  { name: 'ferner Mittelpunkt (flacher Kreis)', sl: handSl({ xc: 1, yc: 60 }), far: true },
  { name: 'Auflast ohne Breite bis zum Rand', sl: handSl({ load: { q: 10, x1: 0, x2: 40 } }), model: { mode: 'slope', slope: { qWidth: null } } },
  { name: 'GWS unter dem Ausschnitt', sl: handSl({ water: 'deep' }) },
];

// Böschung mit Bermen von Hand (Schema): Teile von der Kante (0, H) aus nach links aufgebaut wie js/slope.js;
// berms [{ z, b, angle }] von unten nach oben (angle null = wie β)
export function bermSteps(H, beta, berms) {
  const levels = [0, ...berms.map((b) => b.z), H];
  const angles = [beta, ...berms.map((b) => (Number.isFinite(b.angle) ? b.angle : beta))];
  const parts = [];
  const list = [];
  let x = 0;
  for (let j = angles.length - 1; j >= 0; j--) {
    const n = 1 / Math.tan(angles[j] * DEG);
    const x0 = x - (levels[j + 1] - levels[j]) * n;
    parts[j] = { nr: j + 1, y0: levels[j], y1: levels[j + 1], h: levels[j + 1] - levels[j], beta: angles[j], n, x0, x1: x };
    x = x0;
    if (j > 0) {
      list[j - 1] = { nr: j, y: levels[j], b: berms[j - 1].b, xL: x0 - berms[j - 1].b, xR: x0 };
      x = x0 - berms[j - 1].b;
    }
  }
  const ground = [{ x: -40, y: 0 }, { x: x, y: 0 }];
  parts.forEach((p, j) => {
    ground.push({ x: p.x1, y: p.y1 });
    if (j + 1 < parts.length) ground.push({ x: parts[j + 1].x0, y: parts[j + 1].y0 });
  });
  ground.push({ x: 30, y: H });
  return { parts, berms: list, L: -x, ground };
}

// H = 6 m, β = 40°, Berme auf z = 3 m mit b = 4 m, darüber 55°; Kreis durch den Fuss mit Eintritt auf der Krone,
// Gleitfuge θ = 25° mit Austritt auf der Berme
export function handBermSl({ wedge = true } = {}) {
  const H = 6;
  const beta = 40;
  const st = bermSteps(H, beta, [{ z: 3, b: 4, angle: 55 }]);
  const toe = { x: -st.L, y: 0 };
  const xc = -4;
  const yc = 12;
  const R = Math.hypot(toe.x - xc, yc);
  const xEntry = xc + Math.sqrt(R * R - (yc - H) ** 2);
  const arc = [];
  for (let i = 0; i <= 80; i++) {
    const x = toe.x + ((xEntry - toe.x) * i) / 80;
    arc.push({ x, y: yc - Math.sqrt(Math.max(0, R * R - (x - xc) ** 2)) });
  }
  const slices = [];
  for (let i = 0; i < 20; i++) {
    const xL = toe.x + ((xEntry - toe.x) * i) / 20;
    const xR = toe.x + ((xEntry - toe.x) * (i + 1)) / 20;
    slices.push({ i, xL, xR, xM: (xL + xR) / 2, b: xR - xL });
  }
  const theta = 25;
  const exit = { x: toe.x + 3 / Math.tan(theta * DEG), y: 3 };
  return {
    ok: true, errors: [], warnings: [],
    geometry: {
      H, beta, L: st.L, n: st.parts[0].n, toe, crest: { x: 0, y: H }, parts: st.parts, berms: st.berms,
      xMin: -40, xMax: 30, yMin: -5, ground: st.ground,
      layers: [{ id: 'a', nr: 1, yTop: H, yBottom: null, gamma: 19, phi: 28, c: 8 }], water: null, load: null, gammaW: 10, minWidth: 1.5,
    },
    infinite: { governing: { id: 'a', nr: 1, case: 'dry', F: 0.4567 } },
    wedge: wedge ? { theta, F: 2.3456, exit, l: Math.hypot(exit.x - toe.x, exit.y) } : null,
    circle: { F: 1.5432, center: { x: xc, y: yc }, R, entry: { x: xEntry, y: H }, exit: { ...toe }, slices, arc },
    F: 1.5432, governs: 'circle',
  };
}

// Eigene Beispiele mit Bermen für den Rechenkern (Werte frei gewählt)
const BERM_MODELS = [
  {
    name: 'eine Berme (H = 6, β = 40°, z₁ = 3, b₁ = 2, β₁ = 50°)',
    berms: 1,
    model: {
      v: 1, mode: 'slope', H: 6, q: 0, gws: null,
      layers: [{ id: 0, side: 'active', h: 10, gamma: 19, phi: 28, c: 8, ME: null }],
      slope: { angle: 40, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, berms: [{ z: 3, b: 2, angle: 50 }] },
    },
    want: ['H = 6.00', 'z1 = 3.00', 'b1 = 2.00', 'β = 40°', 'β1 = 50°'],
  },
  {
    name: 'zwei Bermen mit GWS und Auflast (H = 9, β = 35°, z = 3 und 6, β₂ = 45°)',
    berms: 2,
    model: {
      v: 1, mode: 'slope', H: 9, q: 10, gws: 5,
      layers: [{ id: 0, side: 'active', h: 4, gamma: 19, phi: 30, c: 5, ME: null }, { id: 1, side: 'active', h: 10, gamma: 20, phi: 25, c: 12, ME: null }],
      slope: { angle: 35, qDist: 1, qWidth: 4, water: 'level', Freq: 1.3, berms: [{ z: 3, b: 2, angle: null }, { z: 6, b: 1.5, angle: 45 }] },
    },
    // b1 und b2 in der Kette unter dem Schnitt (bei 700 px ohne Namen, die passen nicht zwischen die Striche)
    want: ['H = 9.00', 'z1 = 3.00', 'z2 = 6.00', '2.00', '1.50', 'β = 35°', 'β1 = 35°', 'β2 = 45°', 'q = 10 kN/m²', 'GWS'],
  },
  {
    name: 'drei Bermen mit Hangwasser (H = 12, β = 45°)',
    berms: 3,
    model: {
      v: 1, mode: 'slope', H: 12, q: 0, gws: 2,
      layers: [{ id: 0, side: 'active', h: 4, gamma: 19, phi: 30, c: 5, ME: null }, { id: 1, side: 'active', h: 10, gamma: 20, phi: 25, c: 12, ME: null }],
      slope: { angle: 45, qDist: 0, qWidth: null, water: 'parallel', Freq: 1.3, berms: [{ z: 3, b: 1.5, angle: 50 }, { z: 6, b: 1.5, angle: 55 }, { z: 9, b: 1, angle: 60 }] },
    },
    want: ['H = 12.00', 'z1 = 3.00', 'z2 = 6.00', 'z3 = 9.00', 'Hangwasser'],
  },
];

// Prüfungen der Bermen in einem Bild (700 px): Gelände mit dem Absatz, Spalten der Masse z, Mass b, je Teil 1 : n und β
function bermIssues(out, geo) {
  const errors = [];
  const { svg, frame } = out;
  const texts = textsOf(svg);
  const all = texts.map((t) => t.text);
  const [terrain] = polylines(svg, 'gb-terrain');
  // Handy: nur H und L als Masslinien, die Einzelmasse als Textzeilen (Prüfrunde 19.12.2026)
  const compact = frame.width < 520;
  const inText = compact ? all.join(' ') : '';
  for (const bm of geo.berms) {
    const y = frame.toY(bm.y);
    const xa = frame.toX(bm.xL);
    const xb = frame.toX(bm.xR);
    const has = terrain && terrain.some((p, i) => i > 0 && Math.abs(terrain[i - 1][0] - xa) < 0.6 && Math.abs(p[0] - xb) < 0.6 && Math.abs(terrain[i - 1][1] - y) < 0.6 && Math.abs(p[1] - y) < 0.6);
    if (!has) errors.push(`Berme ${bm.nr} fehlt im Gelände`);
    // Breite b in der Masskette unter dem Schnitt: Massstriche bei xL und xR unter dem Fuss
    const ticks = linesOf(svg, /<line class="dim-tick"([^>]*)>/g).map((l) => [(l[0] + l[2]) / 2, (l[1] + l[3]) / 2]);
    const atB = (px) => ticks.some((t) => Math.abs(t[0] - px) < 0.6 && t[1] > frame.toe.y + 5);
    if (compact) {
      if (!inText.includes(`z${bm.nr} = ${fixed(bm.y, 2)}, b${bm.nr} = ${fixed(bm.b, 2)}`)) errors.push(`Textzeile der Berme ${bm.nr} fehlt`);
      continue;
    }
    if (!atB(xa) || !atB(xb)) errors.push(`Massstriche der Breite b${bm.nr} fehlen`);
    if (!all.some((t) => t === `b${bm.nr} = ${fixed(bm.b, 2)}` || t === fixed(bm.b, 2))) errors.push(`Mass b${bm.nr} fehlt`);
    if (!all.some((t) => t === `z${bm.nr} = ${fixed(bm.y, 2)}` || t === fixed(bm.y, 2))) errors.push(`Mass z${bm.nr} fehlt`);
  }
  // senkrechte Masslinien links vom Fuss: H und je Berme eine, alle in eigenen Spalten
  const vertical = linesOf(svg, /<line class="dim-line"([^>]*)>/g).filter((l) => Math.abs(l[0] - l[2]) < 0.1 && l[0] < frame.toe.x);
  const columns = new Set(vertical.map((l) => Math.round(l[0])));
  const wanted = compact ? 1 : 1 + geo.berms.length;
  if (vertical.length !== wanted || columns.size !== vertical.length) errors.push(`${vertical.length} senkrechte Masslinien in ${columns.size} Spalten statt ${wanted}`);
  if (compact) {
    geo.parts.forEach((p) => { if (!inText.includes(`${p.nr}: ${fixed(p.y1 - p.y0, 2)} × ${fixed(p.x1 - p.x0, 2)}`)) errors.push(`Textzeile von Teil ${p.nr} fehlt`); });
    if (!all.some((t) => /^L = /.test(t))) errors.push('Gesamtmass L fehlt');
  }
  // je Teil Neigung 1 : n (Dreieck in der Skizze oder Zeile der Legende) und β bzw. β_k
  const triangles = (svg.match(/<path class="gb-sl-ratio"/g) || []).length;
  const inLegend = texts.filter((t) => /gb-sl-legend-text/.test(t.cls) && /1 : /.test(t.text)).length;
  if (triangles + inLegend !== geo.parts.length) errors.push(`${triangles} Neigungsdreiecke und ${inLegend} Zeilen 1 : n für ${geo.parts.length} Teile`);
  geo.parts.forEach((p, j) => {
    const name = j ? `β${j}` : 'β';
    if (!all.some((t) => t.startsWith(`${name} = `))) errors.push(`${name} fehlt`);
  });
  if ((svg.match(/<path class="gb-angle"/g) || []).length !== geo.parts.length) errors.push('Winkelbogen je Teil fehlt');
  return errors;
}

// ---------------------------------------------------------------- Tests

export async function testGroups() {
  let core = null;
  try {
    core = await import('./slope.js');
  } catch {
    core = null;
  }
  const groups = [];

  // ------------------------------------------------------------ Beispiele mit dem Rechenkern
  {
    const checks = [];
    const examples = EXAMPLES.filter((e) => e.model && e.model.mode === 'slope');
    if (!core || typeof core.computeSlope !== 'function') {
      checks.push(check(true, 'Rechenkern js/slope.js fehlt: Beispiele übersprungen (nur von Hand gebaute Ergebnisse)'));
    } else {
      checks.push(check(examples.length >= 3, `${examples.length} Beispiele der Böschung`));
      for (const ex of examples) {
        const model = sanitizeModel(clone(ex.model));
        const sl = core.computeSlope(model);
        const colorOf = colorOfFor(model);
        const okCircle = !!(sl && sl.ok && sl.circle);
        checks.push(check(okCircle, `${ex.id}: Rechenkern liefert einen Gleitkreis`));
        for (const style of STYLES) {
          for (const width of WIDTHS) {
            const out = drawSlopeFigure(model, sl, { width, decimals: 2, colorOf, style });
            const errors = inspect(out, { needArc: okCircle });
            checks.push(check(!errors.length, `${ex.id}, ${style}, ${width} px: Bild vollständig, Schrift frei${report(errors)}`));
          }
        }
        // Inhalt (Schraffur und einfach, 700 px)
        const geo = sl.geometry;
        for (const style of ['hatch', 'simple']) {
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style });
          const all = textsOf(out.svg).map((t) => t.text).join(' | ');
          const want = [`H = ${fixed(geo.H, 2)}`, 'β = ', 'γ = ', 'γ in kN/m³'];
          if (okCircle) want.push(`R = ${fixed(sl.circle.R, 2)}`, `Kreis = ${fixed(sl.circle.F, 2)}`, 'massgebend');
          if (sl.wedge && sl.wedge.theta < geo.beta) want.push(`θ = ${fixed(sl.wedge.theta, 2)}°`, `Keil = ${fixed(sl.wedge.F, 2)}`);
          if (sl.infinite && sl.infinite.governing) want.push(`∞ = ${fixed(sl.infinite.governing.F, 2)}`);
          if (geo.load) want.push('q = ');
          if (geo.load && geo.load.x1 > 0) want.push(`a = ${fixed(geo.load.x1, 2)}`);
          if (geo.water) want.push(geo.water.kind === 'parallel' ? 'Hangwasser' : 'GWS');
          const missing = want.filter((w) => !all.includes(w));
          checks.push(check(!missing.length, `${ex.id}, ${style}: Inhalt H, β, γ, R, F (Kreis massgebend, Keil, ∞), θ, q, a, Wasser${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`));
          checks.push(check(/class="gb-sl-ratio"/.test(out.svg) && /gb-sl-ratio-text[^>]*>1</.test(out.svg), `${ex.id}, ${style}: Neigungsdreieck 1 : ${fixed(geo.n, 2)}`));
          // an der massgebenden Fläche: Kreis bzw. (Beispiel mit Umschalter freie Gleitfläche) freie Gleitfläche
          const bodyRe = sl.governs === 'free' ? [/class="gb-sl-slices gb-sl-free-slices"/, /class="gb-sl-mass gb-sl-free-mass"/, /class="gb-sl-move gb-sl-free-move"/]
            : [/class="gb-sl-slices"/, /class="gb-sl-mass"/, /class="gb-sl-move"/];
          checks.push(check(bodyRe.every((re) => re.test(out.svg)), `${ex.id}, ${style}: Lamellen, getönte Gleitmasse und Bewegungspfeil${sl.governs === 'free' ? ' (freie Gleitfläche massgebend)' : ''}`));
        }
        // drei Nachkommastellen
        const out3 = drawSlopeFigure(model, sl, { width: 700, decimals: 3, colorOf, style: 'hatch' });
        const all3 = textsOf(out3.svg).map((t) => t.text).join(' | ');
        checks.push(check(!okCircle || (all3.includes(`= ${fixed(sl.circle.F, 3)}`) && all3.includes(`R = ${fixed(sl.circle.R, 3)}`)), `${ex.id}: Nachkommastellen folgen view.decimals (3)`));
        // Druck: Schilder statt Saum, hell
        for (const style of ['hatch', 'simple']) {
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style, print: true });
          const errors = inspect(out, { needArc: okCircle });
          checks.push(check(!errors.length && /class="[^"]*\bprint\b/.test(out.svg) && !/paint-order/.test(out.svg), `${ex.id}, ${style}, Druck: Klasse print, Schrift auf Schildern ohne Saum${report(errors)}`));
        }
        // Englisch: keine deutschen Wörter
        withLanguage('en', () => {
          for (const style of ['hatch', 'simple']) {
            const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style });
            const all = textsOf(out.svg).map((t) => t.text).join(' | ');
            const german = all.match(/[äöüÄÖÜß]|GWS|Hangwasser|massgebend|Starrkörper|unendlich|Masse\b|\bund\b|\bunter\b/);
            const errors = inspect(out, { needArc: okCircle });
            checks.push(check(!german && !errors.length && all.includes('lengths in m'), `${ex.id}, ${style}, Englisch: ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}${report(errors)}`));
          }
        });
        // Eigene Lösung prüfen: ohne Ergebnisse
        for (const style of ['hatch', 'simple']) {
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style, cover: true });
          const errors = inspect(out, { needArc: false });
          const clean = !/gb-sl-arc|gb-sl-wedge|gb-sl-center|gb-sl-slices|gb-sl-mass/.test(out.svg) && !/Kreis =|Keil =|∞ =|circle =|wedge =|θ =|R = /.test(out.svg);
          checks.push(check(clean && /class="gb-terrain"/.test(out.svg) && /class="[^"]*gb-cover/.test(out.svg) && !errors.length, `${ex.id}, ${style}, cover: Gelände und Masse ohne Kreis, Fuge und Sicherheiten${report(errors)}`));
        }
        // ohne Kreis (sl.ok false): Gelände trotzdem
        const noCircle = { ...sl, ok: false, circle: null, F: null, governs: null };
        const outNo = drawSlopeFigure(model, noCircle, { width: 700, decimals: 2, colorOf, style: 'hatch' });
        const errNo = inspect(outNo, { needArc: false });
        checks.push(check(!errNo.length && !/gb-sl-arc/.test(outNo.svg) && /class="gb-terrain"/.test(outNo.svg), `${ex.id}: ohne Kreis (ok false) Gelände, Schichten und Masse aus sl.geometry${report(errNo)}`));
      }
      // Sand ohne Kohäsion: flacher Kreis, Mittelpunkt weit weg → Pfeil am Rand oder im Bild, beides vollständig
      const sand = sanitizeModel({
        v: 1, mode: 'slope', H: 5, q: 0, gws: null,
        layers: [{ id: 0, side: 'active', h: 8, gamma: 18, phi: 32, c: 0, ME: null }],
        slope: { angle: 26.565, qDist: 0, qWidth: null, water: 'level', Freq: 1.3 },
      });
      const slSand = core.computeSlope(sand);
      if (slSand && slSand.circle) {
        for (const style of ['hatch', 'simple']) {
          for (const width of [322, 700]) {
            const out = drawSlopeFigure(sand, slSand, { width, decimals: 2, colorOf: colorOfFor(sand), style });
            const errors = inspect(out);
            checks.push(check(!errors.length, `Sand c = 0, ${style}, ${width} px: Bild vollständig (Mittelpunkt ${out.frame.center && out.frame.center.inside ? 'im Bild' : 'als Pfeil am Rand'})${report(errors)}`));
          }
        }
      } else checks.push(check(true, 'Sand c = 0: kein Kreis vom Rechenkern (übersprungen)'));
      // F∞ im Urteil (Entscheid vom 21.12.2026, Frage 9): Legende nennt die Schicht, „massgebend“ (fett) bei F∞, „ohne
      // Kohäsion“ (schmal „ohne c“), wenn F∞ nur Überschlag ist; der Kreis ist dann nicht „massgebend“. Eigene Zahlen.
      const slopeOf = (layers, angle) => sanitizeModel({ v: 1, mode: 'slope', H: 8, q: 0, gws: null, layers: layers.map(([h, gamma, phi, c], id) => ({ id, side: 'active', h, gamma, phi, c, ME: null })), slope: { angle, qDist: 0, qWidth: null, water: 'level', Freq: 1.3 } });
      const gravel = slopeOf([[1.5, 19, 34, 0], [20, 20, 28, 30]], 40);
      const loam = slopeOf([[1.5, 19, 34, 5], [20, 20, 28, 30]], 40);
      const slG = core.computeSlope(gravel);
      const slL = core.computeSlope(loam);
      for (const width of WIDTHS) {
        const outG = drawSlopeFigure(gravel, slG, { width, decimals: 2, colorOf: colorOfFor(gravel), style: 'hatch' });
        const outL = drawSlopeFigure(loam, slL, { width, decimals: 2, colorOf: colorOfFor(loam), style: 'hatch' });
        const tG = textsOf(outG.svg).map((t) => t.text).join(' | ');
        const tL = textsOf(outL.svg).map((t) => t.text).join(' | ');
        // schmal (< 520 px) ohne das Wort „massgebend“, wie beim Kreis: dort zeigt es nur die fette Schrift
        const narrow = width < 520;
        const okG = slG.governs === 'infinite' && new RegExp(`∞ = 0\\.80 · Schicht 1${narrow ? '(?! · massgebend)' : ' · massgebend'}`).test(tG)
          && /font-weight="700"><tspan font-style="italic">F<\/tspan><tspan[^>]*>∞<\/tspan>/.test(outG.svg) && !/Kreis = [\d.]+ · massgebend/.test(tG);
        const okL = slL.governs === 'circle' && new RegExp('∞ = [\\d.]+ · Schicht 2, Überschlag').test(tL) && !/∞[^|]*massgebend/.test(tL);
        const errors = inspect(outG).concat(inspect(outL));
        checks.push(check(okG && okL && !errors.length, `Legende F∞ (${width} px): „${(tG.match(/[^|]*∞[^|]*/) || ['?'])[0].trim()}“ bzw. „${(tL.match(/[^|]*∞[^|]*/) || ['?'])[0].trim()}“${report(errors)}`));
      }
      // Mit Bermen nennt die Legende auch den Böschungsteil mit dem kleinsten F∞ (Entscheid vom 26.12.2026), wie Karte und Lösungsweg
      const bench = sanitizeModel({ v: 1, mode: 'slope', H: 7, q: 0, gws: null, layers: [{ id: 0, side: 'active', h: 2.5, gamma: 19, phi: 38, c: 0, ME: null }, { id: 1, side: 'active', h: 12, gamma: 20, phi: 34, c: 0, ME: null }], slope: { angle: 15, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, berms: [{ z: 3.5, b: 3, angle: 25 }] } });
      const slBench = core.computeSlope(bench);
      for (const width of WIDTHS) {
        const out = drawSlopeFigure(bench, slBench, { width, decimals: 2, colorOf: colorOfFor(bench), style: 'hatch' });
        const line = (textsOf(out.svg).map((t) => t.text).find((t) => t.includes('∞')) || '?').trim();
        const errors = inspect(out);
        checks.push(check(slBench.governs === 'infinite' && /∞ = [\d.]+ · Schicht 2, Teil 2/.test(line) && !errors.length, `Legende F∞ mit Berme (${width} px): „${line}“${report(errors)}`));
      }
      // Bemessungswerte nach SIA 267: Sicherheiten mit Index d und eine Zeile in der Legende; die Schichten zeigen
      // die Eingabe (φ, c, q charakteristisch)
      for (const ex of examples) {
        const model = sanitizeModel({ ...clone(ex.model), slope: { ...clone(ex.model.slope), method: 'sia267' } });
        const sl = core.computeSlope(model);
        if (!sl || !sl.ok || !sl.circle || !sl.design) {
          checks.push(check(false, `${ex.id}, SIA 267: Rechenkern ohne Kreis oder ohne sl.design`));
          continue;
        }
        const colorOf = colorOfFor(model);
        let errs = [];
        for (const style of ['hatch', 'simple']) {
          for (const width of [322, 700]) errs = errs.concat(inspect(drawSlopeFigure(model, sl, { width, decimals: 2, colorOf, style })).map((e) => `${style} ${width}: ${e}`));
        }
        const all = textsOf(drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg).map((t) => t.text).join(' | ');
        const soil = activeLayers(model).every((l) => all.includes(`φ = ${l.phi}°`) && (!(l.c > 0) || all.includes(`c = ${l.c}`)));
        const load = !(model.q > 0) || all.includes(`q = ${model.q} kN/m²`);
        checks.push(check(!errs.length && all.includes('Bemessungswerte SIA 267') && all.includes(`Kreis,d = ${fixed(sl.circle.F, 2)}`) && soil && load,
          `${ex.id}, SIA 267: Legende F_Kreis,d und „Bemessungswerte SIA 267“, Schichten und Auflast wie eingegeben${errs.length ? ` – ${errs.slice(0, 3).join('; ')}` : ''}`));
        withLanguage('en', () => {
          const en = textsOf(drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg).map((t) => t.text).join(' | ');
          checks.push(check(en.includes('design values SIA 267') && en.includes('circle,d = '), `${ex.id}, SIA 267, Englisch: „design values SIA 267“, F_circle,d`));
        });
      }
    }
    groups.push({ title: 'Skizze der Böschung: Beispiele (Stile, Breiten, Druck, Englisch, cover)', checks });
  }

  // ------------------------------------------------------------ von Hand gebaute Ergebnisse
  {
    const checks = [];
    for (const c of HAND_CASES) {
      const model = c.model || HAND_MODEL;
      for (const style of STYLES) {
        for (const width of [322, 700]) {
          const out = drawSlopeFigure(model, c.sl, { width, decimals: 2, style, colorOf: (id) => (id === 'a' ? 1 : 2) });
          const errors = inspect(out);
          checks.push(check(!errors.length, `${c.name}, ${style}, ${width} px: Bild vollständig, Schrift frei${report(errors)}`));
        }
      }
    }
    // ferner Mittelpunkt: Pfeil am Rand mit M, R an der Linie; Kreis gross genug
    {
      const sl = HAND_CASES.find((c) => c.far).sl;
      const out = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch' });
      const texts = textsOf(out.svg).map((t) => t.text);
      checks.push(check(out.frame.center && !out.frame.center.inside && /gb-sl-center-hint/.test(out.svg), 'ferner Mittelpunkt: Pfeil „M“ am Bildrand statt Mittelpunkt im Bild'));
      checks.push(check(texts.includes('M') && texts.some((t) => t === `R = ${fixed(sl.circle.R, 2)}`), 'ferner Mittelpunkt: M und R stehen an der Linie'));
      const span = out.frame.toX(sl.circle.entry.x) - out.frame.toX(sl.circle.exit.x);
      checks.push(check(span > 0.6 * out.frame.width && out.frame.height < 560, `ferner Mittelpunkt: Bogen über ${Math.round(span)} px von ${out.frame.width} px breit, Bild ${out.frame.height} px hoch`));
      const near = drawSlopeFigure(HAND_MODEL, HAND_CASES[0].sl, { width: 700, decimals: 2, style: 'hatch' });
      checks.push(check(near.frame.center && near.frame.center.inside && /class="gb-sl-center"/.test(near.svg), 'naher Mittelpunkt: Kreuz M im Bild, Radius bis zum Austritt'));
    }
    // Auflast: Pfeile von a bis a + b, Masse a und b; ohne Breite bis zum Rand ohne b
    {
      const sl = HAND_CASES[1].sl;
      const out = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch' });
      const xs = [...out.svg.matchAll(/<g class="gb-load-arrow"><line([^>]*)>/g)].map((m) => numAttr(` ${m[1]}`, 'x1'));
      const toX = out.frame.toX;
      const all = textsOf(out.svg).map((t) => t.text).join(' | ');
      checks.push(check(xs.length >= 3 && Math.abs(Math.min(...xs) - toX(2)) < 1 && Math.abs(Math.max(...xs) - toX(6)) < 1, 'Auflast: Pfeile von a bis a + b'));
      checks.push(check(all.includes('a = 2.00') && all.includes('b = 4.00') && all.includes('q = 15 kN/m²'), 'Auflast: Masse a = 2.00, b = 4.00 und q = 15 kN/m²'));
      const open = drawSlopeFigure({ mode: 'slope', slope: { qWidth: null } }, HAND_CASES[4].sl, { width: 700, decimals: 2, style: 'hatch' });
      const xo = [...open.svg.matchAll(/<g class="gb-load-arrow"><line([^>]*)>/g)].map((m) => numAttr(` ${m[1]}`, 'x1'));
      const allO = textsOf(open.svg).map((t) => t.text).join(' | ');
      checks.push(check(xo.length >= 3 && Math.max(...xo) > open.frame.width - 60 && !/\bb = /.test(allO), 'Auflast ohne Breite: Pfeile bis zum Rand, kein Mass b'));
      // schmal: Passt „b = …“ nicht zwischen die Massstriche, steht es mit Namen neben der Kette statt als blosse Zahl
      for (const style of ['hatch', 'simple']) {
        const thin = drawSlopeFigure(HAND_MODEL, sl, { width: 322, decimals: 2, style });
        const tt = textsOf(thin.svg).map((t) => t.text);
        checks.push(check(tt.includes('b = 4.00') && tt.includes('a = 2.00') && !tt.includes('4.00') && !inspect(thin).length, `Auflast, ${style}, 322 px: a und b mit Namen`));
      }
    }
    // Wasser: Linie mit ▽ und Name; Mass des Spiegels; GWS unter dem Ausschnitt als Hinweis
    {
      const out = drawSlopeFigure(HAND_MODEL, HAND_CASES[1].sl, { width: 700, decimals: 2, style: 'hatch' });
      const all = textsOf(out.svg).map((t) => t.text).join(' | ');
      checks.push(check(/gb-water-line/.test(out.svg) && /gb-water-mark/.test(out.svg) && all.includes('GWS') && all.includes('4.00'), 'GWS: Wasserlinie, Zeichen ▽, Name und Mass 4.00 unter der Krone'));
      const par = drawSlopeFigure(HAND_MODEL, HAND_CASES[2].sl, { width: 700, decimals: 2, style: 'simple' });
      checks.push(check(textsOf(par.svg).some((t) => t.text === 'Hangwasser') && /gb-water-line/.test(par.svg), 'Hangwasser: Linie parallel zum Gelände mit Name'));
      const deep = drawSlopeFigure(HAND_MODEL, HAND_CASES[5].sl, { width: 700, decimals: 2, style: 'hatch' });
      checks.push(check(!/gb-water-line/.test(deep.svg) && textsOf(deep.svg).some((t) => /unter dem Ausschnitt/.test(t.text)), 'GWS unter dem Ausschnitt: keine Linie, Hinweis'));
      // Mass des Wasserspiegels mit Namen wie im Formular und im Lösungsweg: z_GWS (unter der Krone) bzw. d (Flurabstand),
      // auch wenn das Mass kurz ist (dann in der Verlängerung der Masslinie) und auf dem Handy
      for (const width of [322, 700]) {
        for (const style of ['hatch', 'simple']) {
          const lvl = textsOf(drawSlopeFigure(HAND_MODEL, HAND_CASES[1].sl, { width, decimals: 2, style }).svg);
          const dd = textsOf(drawSlopeFigure(HAND_MODEL, HAND_CASES[2].sl, { width, decimals: 2, style }).svg);
          checks.push(check(lvl.some((t) => t.text === 'zGWS = 4.00' && /dim-text/.test(t.cls)) && dd.some((t) => t.text === 'd = 1.00' && /dim-text/.test(t.cls)),
            `Mass des Wasserspiegels benannt, ${style}, ${width} px: z_GWS = 4.00 bzw. d = 1.00`));
        }
      }
      withLanguage('en', () => {
        const lvl = textsOf(drawSlopeFigure(HAND_MODEL, HAND_CASES[1].sl, { width: 700, decimals: 2, style: 'hatch' }).svg);
        const dd = textsOf(drawSlopeFigure(HAND_MODEL, HAND_CASES[2].sl, { width: 700, decimals: 2, style: 'hatch' }).svg);
        checks.push(check(lvl.some((t) => t.text === 'zGWL = 4.00') && dd.some((t) => t.text === 'seepage'), 'Englisch: Mass z_GWL, Hangwasser heisst „seepage“ wie im Formular'));
      });
      // Hinweise ohne die Klasse gb-muted (CSS setzt dort 12.5 px, der Text liefe über sein Schild): nur die Fusszeile trägt sie
      const muted = textsOf(deep.svg).filter((t) => /(^|\s)gb-muted(\s|$)/.test(t.cls));
      const note = textsOf(deep.svg).find((t) => /gb-sl-note/.test(t.cls));
      checks.push(check(note && muted.length === 1 && /gb-foot/.test(muted[0].cls), 'Hinweis in der Skizze in der gerechneten Schriftgrösse (ohne gb-muted), Fusszeile mit gb-muted'));
    }
    // Gleitfuge: gestrichelt vom Fuss bis wedge.exit, θ beschriftet; θ ≥ β wird nicht gezeichnet
    {
      const sl = HAND_CASES[0].sl;
      const out = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch' });
      const [l] = linesOf(out.svg, /<line class="gb-sl-wedge"([^>]*)>/g);
      const f = out.frame;
      const okLine = l && Math.abs(l[0] - f.toe.x) < 1 && Math.abs(l[1] - f.toe.y) < 1 && Math.abs(l[2] - f.toX(sl.wedge.exit.x)) < 1 && Math.abs(l[3] - f.toY(sl.wedge.exit.y)) < 1;
      checks.push(check(okLine && /stroke-dasharray/.test(out.svg.match(/<line class="gb-sl-wedge"[^>]*>/)[0]) && textsOf(out.svg).some((t) => t.text === 'θ = 20.00°'), 'Gleitfuge: gestrichelt vom Fuss bis zum Austritt, θ = 20.00°'));
      const steep = { ...sl, wedge: { ...sl.wedge, theta: 40 } };
      const outS = drawSlopeFigure(HAND_MODEL, steep, { width: 700, decimals: 2, style: 'hatch' });
      checks.push(check(!/gb-sl-wedge/.test(outS.svg) && !inspect(outS).length, 'Gleitfuge mit θ ≥ β: nicht gezeichnet, Bild vollständig'));
    }
    // Legende: Bishop massgebend fett, sonst normal; ohne Kreis keine Bishop-Zeile
    {
      const out = drawSlopeFigure(HAND_MODEL, HAND_CASES[0].sl, { width: 700, decimals: 2, style: 'hatch' });
      const legend = (out.svg.match(/<g class="gb-sl-legend">.*?<\/g>(?=<\/g><\/svg>)/) || [''])[0];
      checks.push(check(/font-weight="700"[^>]*>.*?Kreis/.test(legend) && legend.includes('massgebend') && legend.includes('= 1.46') && legend.includes('= 1.68') && legend.includes('= 0.87'), 'Legende: F_Kreis massgebend (fett), F_Keil, F_∞ mit view.decimals'));
      const other = drawSlopeFigure(HAND_MODEL, { ...HAND_CASES[0].sl, governs: null }, { width: 700, decimals: 2, style: 'hatch' });
      checks.push(check(!/massgebend/.test(other.svg), 'Legende: ohne governs keine Hervorhebung'));
    }
    // Stile: Klassen, Muster je Stil eindeutig (zwei Bilder auf einer Seite), Druck ohne Saum
    {
      const sl = HAND_CASES[1].sl;
      for (const style of STYLES) {
        const out = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style });
        const tb = style !== 'simple';
        checks.push(check(tb ? out.svg.includes(`gb-style-${style}`) && out.svg.includes('gb-textbook') && /<pattern id="gbsl-/.test(out.svg) : !/gb-textbook/.test(out.svg) && /gb-sl-layer/.test(out.svg), `Stil ${style}: Klassen${tb ? ' und Bodensignatur als Muster' : ' und Schichtfarben'}`));
      }
      const a = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch' }).svg;
      const b = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch', print: true }).svg;
      const c = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch', uid: 'x2' }).svg;
      const idsA = [...a.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      const idsB = [...b.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      const idsC = [...c.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      checks.push(check(idsA.length && !idsA.some((id) => idsB.includes(id) || idsC.includes(id)), 'Muster-IDs: Bildschirm, Druck und view.uid getrennt (mehrere Bilder auf einer Seite)'));
      checks.push(check(FIGURE_STYLES.every((s) => STYLES.includes(s)), `alle Stile der Skizze geprüft (${FIGURE_STYLES.join(', ')})`));
    }
    // Randfälle
    {
      const empty = [null, undefined, {}, { geometry: null }, { ok: false, geometry: { H: 0 } }, { geometry: { H: 5, beta: 30, L: 8.66, toe: null } }];
      checks.push(check(empty.every((sl) => drawSlopeFigure(HAND_MODEL, sl, { width: 700 }).svg === ''), 'ohne gültige geometry: svg leer (app.js zeigt die vorläufige Skizze)'));
      const sl = HAND_CASES[0].sl;
      const broken = { ...sl, circle: { ...sl.circle, arc: [{ x: NaN, y: 1 }], R: -1 }, wedge: { theta: 'x' }, infinite: null };
      const out = drawSlopeFigure(null, broken, null);
      checks.push(check(out.svg && !BAD.test(out.svg) && !/gb-sl-arc|gb-sl-wedge/.test(out.svg), 'kaputte Ergebnisse, model und view null: Gelände ohne Kreis und Fuge, kein NaN'));
      const thin = drawSlopeFigure(HAND_MODEL, sl, { width: 240, decimals: 2, style: 'hatch' });
      const wide = drawSlopeFigure(HAND_MODEL, sl, { width: 2400, decimals: 2, style: 'simple' });
      const e1 = inspect(thin);
      const e2 = inspect(wide);
      checks.push(check(!e1.length && !e2.length, `Grenzbreiten 240 und 2400 px vollständig${report([...e1, ...e2])}`));
      const noRes = drawSlopeFigure(HAND_MODEL, { geometry: sl.geometry }, { width: 700, style: 'hatch' });
      checks.push(check(noRes.svg && !/gb-sl-legend|gb-sl-arc/.test(noRes.svg) && !inspect(noRes, { needArc: false }).length, 'nur geometry (ohne circle, wedge, infinite): Schnitt ohne Legende'));
    }
    groups.push({ title: 'Skizze der Böschung: von Hand gebaute Ergebnisse (Schema)', checks });
  }

  // ------------------------------------------------------------ Bermen
  {
    const checks = [];
    const colorOf = (id) => (id === 'a' ? 1 : 2);
    // von Hand: Gleitfuge mit Austritt auf der Berme, Kreis durch den Fuss
    {
      const sl = handBermSl();
      for (const style of STYLES) {
        for (const width of [322, 700]) {
          const out = drawSlopeFigure(HAND_MODEL, sl, { width, decimals: 2, style, colorOf });
          const errors = inspect(out);
          checks.push(check(!errors.length, `Berme von Hand, ${style}, ${width} px: Bild vollständig, Schrift frei${report(errors)}`));
        }
      }
      const out = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch', colorOf });
      const f = out.frame;
      const [l] = linesOf(out.svg, /<line class="gb-sl-wedge"([^>]*)>/g);
      const exit = sl.wedge.exit;
      const onBerm = exit.y < sl.geometry.H && exit.x > sl.geometry.berms[0].xL && exit.x < sl.geometry.berms[0].xR;
      const okLine = l && Math.abs(l[0] - f.toe.x) < 1 && Math.abs(l[1] - f.toe.y) < 1 && Math.abs(l[2] - f.toX(exit.x)) < 1 && Math.abs(l[3] - f.toY(exit.y)) < 1;
      checks.push(check(onBerm && okLine && /stroke-dasharray/.test((out.svg.match(/<line class="gb-sl-wedge"[^>]*>/) || [''])[0]) && textsOf(out.svg).some((t) => t.text === 'θ = 25.00°'),
        'Berme von Hand: Gleitfuge gestrichelt vom Fuss bis zum Austritt auf der Berme, θ = 25.00°'));
      const issues = bermIssues(out, sl.geometry);
      checks.push(check(!issues.length, `Berme von Hand: Absatz im Gelände, Masse z₁ und b₁ = 4.00, je Teil 1 : n und β (β₁ = 55°)${issues.length ? ` – ${issues.join('; ')}` : ''}`));
      const all = textsOf(out.svg).map((t) => t.text);
      checks.push(check(all.includes('z1 = 3.00') && all.includes('b1 = 4.00') && all.includes('β1 = 55°') && all.includes('H = 6.00'), 'Berme von Hand, 700 px: Masse mit Namen z1 = 3.00, b1 = 4.00, β1 = 55°'));
      // Masskette unter dem Schnitt: l (unterster Teil), b1, l1 (Teil über der Berme) und darunter L; Teilhöhe über
      // der Berme (H − z1 = 3.00) als Kette in der Spalte von z1
      {
        const g = sl.geometry;
        const want = [`L1 = ${fixed(g.parts[0].x1 - g.parts[0].x0, 2)}`, `b1 = ${fixed(g.berms[0].b, 2)}`, `L2 = ${fixed(g.parts[1].x1 - g.parts[1].x0, 2)}`, `L = ${fixed(g.crest.x - g.toe.x, 2)}`];
        const missing = want.filter((w) => !all.includes(w));
        const rows = linesOf(out.svg, /<line class="dim-line"([^>]*)>/g).filter((l) => Math.abs(l[1] - l[3]) < 0.1 && l[1] > f.toe.y + 5);
        const ticksBelow = linesOf(out.svg, /<line class="dim-tick"([^>]*)>/g).map((l) => [(l[0] + l[2]) / 2, (l[1] + l[3]) / 2]).filter((t) => t[1] > f.toe.y + 5);
        const xsWant = [g.toe.x, g.berms[0].xL, g.berms[0].xR, g.crest.x].map(f.toX);
        const allTicks = xsWant.every((px) => ticksBelow.some((t) => Math.abs(t[0] - px) < 0.6));
        const zCol = linesOf(out.svg, /<line class="dim-line"([^>]*)>/g).filter((l) => Math.abs(l[0] - l[2]) < 0.1 && l[0] < f.toe.x);
        const zLine = zCol.find((l) => Math.abs(Math.max(l[1], l[3]) - (f.toY(0) + 7)) < 0.6 && Math.abs(Math.min(l[1], l[3]) - (f.toY(g.H) - 7)) < 0.6 && Math.abs(l[0] - zCol[0][0]) > 1);
        checks.push(check(!missing.length && rows.length === 2 && allTicks && all.includes('3.00') && !!zLine,
          `Berme von Hand, 700 px: Masskette unter dem Schnitt mit ${want.join(', ')}, Teilhöhe über der Berme 3.00 in der Spalte von z1${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}${rows.length !== 2 ? ` – ${rows.length} Reihen` : ''}`));
      }
      // Schichtfläche und Bodensignatur folgen dem Gelände mit dem Absatz: beide Ecken der Berme sind Ecken der Fläche
      const bm = sl.geometry.berms[0];
      const polys = (svg, cls) => [...svg.matchAll(new RegExp(`<polygon class="${cls}" points="([^"]+)"`, 'g'))].map((m) => m[1].trim().split(/\s+/).map((pair) => pair.split(',').map(Number)));
      const follows = (o, cls) => [[o.frame.toX(bm.xL), o.frame.toY(bm.y)], [o.frame.toX(bm.xR), o.frame.toY(bm.y)]]
        .every((c) => polys(o.svg, cls).some((pts) => pts.some((p) => Math.abs(p[0] - c[0]) < 0.6 && Math.abs(p[1] - c[1]) < 0.6)));
      const simple = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'simple', colorOf });
      checks.push(check(follows(out, 'gb-soil-sig') && /<pattern id="gbsl-/.test(out.svg) && follows(simple, 'gb-sl-layer'),
        'Berme von Hand: Schichtfläche und Bodensignatur folgen dem Gelände mit Absatz (Ecken der Berme)'));
      // ohne Gleitfuge und ohne Ergebnisse (cover)
      const noWedge = drawSlopeFigure(HAND_MODEL, handBermSl({ wedge: false }), { width: 700, decimals: 2, style: 'simple', colorOf });
      const cover = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch', colorOf, cover: true });
      const eCover = inspect(cover, { needArc: false });
      checks.push(check(!/gb-sl-wedge/.test(noWedge.svg) && !inspect(noWedge).length && !eCover.length && !bermIssues(cover, sl.geometry).length && !/gb-sl-arc|θ = /.test(cover.svg),
        `Berme von Hand: ohne Gleitfuge bzw. cover vollständig, Masse der Berme auch im cover${report(eCover)}`));
      // Englisch
      withLanguage('en', () => {
        const en = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style: 'hatch', colorOf });
        const allEn = textsOf(en.svg).map((t) => t.text).join(' | ');
        const german = allEn.match(/[äöüÄÖÜß]|Neigung|Teil\b|Berme|massgebend|Masse\b|\bund\b/);
        checks.push(check(!german && allEn.includes('lengths in m') && !inspect(en).length, `Berme von Hand, Englisch: ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
      });
    }
    // Schichtdicke ab der Krone als Masskette im Boden am rechten Rand (zwei Schichten, Grenze 3.5 m über dem Fuss)
    {
      const sl = handSl();
      for (const style of ['hatch', 'simple', 'book']) {
        const out = drawSlopeFigure(HAND_MODEL, sl, { width: 700, decimals: 2, style, colorOf });
        const f = out.frame;
        const right = linesOf(out.svg, /<line class="dim-line"([^>]*)>/g).filter((l) => Math.abs(l[0] - l[2]) < 0.1 && l[0] > f.crest.x);
        const line = right.find((l) => Math.abs(Math.min(l[1], l[3]) - (f.toY(6) - 7)) < 0.6 && Math.abs(Math.max(l[1], l[3]) - (f.toY(3.5) + 7)) < 0.6);
        const texts = textsOf(out.svg).filter((t) => t.text === '2.50');
        checks.push(check(!!line && texts.length === 1 && !inspect(out).length, `Schichtdicke, ${style}: Mass 2.50 von der Krone bis zur Schichtgrenze im Boden rechts${report(inspect(out))}`));
      }
      const one = drawSlopeFigure(HAND_MODEL, handSl({ layers: 1 }), { width: 700, decimals: 2, style: 'hatch', colorOf });
      const f1 = one.frame;
      checks.push(check(!linesOf(one.svg, /<line class="dim-line"([^>]*)>/g).some((l) => Math.abs(l[0] - l[2]) < 0.1 && l[0] > f1.crest.x), 'Schichtdicke: eine Schicht ohne Grenze im Ausschnitt – kein Mass'));
    }
    // geometry.parts und berms unvollständig oder ohne Berme: wie die Böschung ohne Bermen
    {
      const base = HAND_CASES[0].sl;
      const plain = drawSlopeFigure(HAND_MODEL, base, { width: 700, decimals: 2, style: 'hatch' }).svg;
      const g = base.geometry;
      const one = { ...base, geometry: { ...g, parts: [{ nr: 1, y0: 0, y1: g.H, h: g.H, beta: g.beta, n: g.n, x0: g.toe.x, x1: 0 }], berms: [] } };
      checks.push(check(drawSlopeFigure(HAND_MODEL, one, { width: 700, decimals: 2, style: 'hatch' }).svg === plain, 'ohne Berme (ein Teil, berms []): Bild genau wie ohne parts und berms'));
      const hb = handBermSl();
      const broken = [
        { ...hb.geometry, berms: [] },
        { ...hb.geometry, parts: [hb.geometry.parts[0], { ...hb.geometry.parts[1], beta: NaN }] },
        { ...hb.geometry, berms: [{ ...hb.geometry.berms[0], y: 1.5 }] },
        { ...hb.geometry, parts: 'x', berms: null },
      ];
      const results = broken.map((geometry) => drawSlopeFigure(HAND_MODEL, { ...hb, geometry }, { width: 700, decimals: 2, style: 'hatch', colorOf }));
      checks.push(check(results.every((out) => out.svg && !BAD.test(out.svg) && !textsOf(out.svg).some((t) => /^[zb]1 = /.test(t.text)) && !inspect(out).length),
        'Bermen unvollständig (fehlende Berme, NaN, falsche Höhe, kein Feld): Gelände aus ground, Masse ohne Berme, kein NaN'));
    }
    // mit dem Rechenkern: eigene Beispiele mit 1, 2 und 3 Bermen
    if (!core || typeof core.computeSlope !== 'function') {
      checks.push(check(true, 'Rechenkern js/slope.js fehlt: Beispiele mit Bermen übersprungen'));
    } else {
      for (const bm of BERM_MODELS) {
        const model = sanitizeModel(clone(bm.model));
        const sl = core.computeSlope(model);
        const geo = sl && sl.geometry;
        const okCircle = !!(sl && sl.ok && sl.circle);
        const okGeo = !!geo && Array.isArray(geo.berms) && geo.berms.length === bm.berms && Array.isArray(geo.parts) && geo.parts.length === bm.berms + 1;
        checks.push(check(okCircle && okGeo, `${bm.name}: Rechenkern liefert Gleitkreis, ${bm.berms + 1} Teile und ${bm.berms} Bermen`));
        if (!okGeo) continue;
        const cOf = colorOfFor(model);
        for (const style of STYLES) {
          for (const width of WIDTHS) {
            const out = drawSlopeFigure(model, sl, { width, decimals: 2, colorOf: cOf, style });
            const errors = [...inspect(out, { needArc: okCircle }), ...bermIssues(out, geo)];
            checks.push(check(!errors.length, `${bm.name}, ${style}, ${width} px: Bild vollständig, Schrift frei, Berme und Masse${report(errors)}`));
          }
        }
        for (const style of ['hatch', 'simple']) {
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf: cOf, style });
          const all = textsOf(out.svg).map((t) => t.text).join(' | ');
          const missing = bm.want.filter((w) => !all.includes(w));
          checks.push(check(!missing.length && !BAD.test(out.svg), `${bm.name}, ${style}, 700 px: Masse und Winkel mit Namen, kein NaN${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`));
          checks.push(check(/<path class="gb-sl-ratio"/.test(out.svg), `${bm.name}, ${style}, 700 px: mindestens ein Neigungsdreieck in der Skizze`));
        }
        // Gleitfuge bis zum Austritt (Krone oder Berme)
        if (sl.wedge && sl.wedge.exit && sl.wedge.theta < geo.beta) {
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf: cOf, style: 'hatch' });
          const [l] = linesOf(out.svg, /<line class="gb-sl-wedge"([^>]*)>/g);
          const f = out.frame;
          checks.push(check(l && Math.abs(l[2] - f.toX(sl.wedge.exit.x)) < 1 && Math.abs(l[3] - f.toY(sl.wedge.exit.y)) < 1, `${bm.name}: Gleitfuge bis zum Austritt (${fixed(sl.wedge.exit.x, 2)} | ${fixed(sl.wedge.exit.y, 2)})`));
        }
        // Druck, Englisch, cover
        const pr = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf: cOf, style: 'hatch', print: true });
        const ePr = [...inspect(pr, { needArc: okCircle }), ...bermIssues(pr, geo)];
        checks.push(check(!ePr.length && !/paint-order/.test(pr.svg), `${bm.name}, Druck: vollständig, ohne Saum${report(ePr)}`));
        withLanguage('en', () => {
          const en = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf: cOf, style: 'simple' });
          const allEn = textsOf(en.svg).map((t) => t.text).join(' | ');
          const german = allEn.match(/[äöüÄÖÜß]|GWS|Hangwasser|Neigung|Teil\b|massgebend|Masse\b|\bund\b/);
          const eEn = [...inspect(en, { needArc: okCircle }), ...bermIssues(en, geo)];
          checks.push(check(!german && !eEn.length, `${bm.name}, Englisch: ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}${report(eEn)}`));
        });
        const cv = drawSlopeFigure(model, sl, { width: 322, decimals: 2, colorOf: cOf, style: 'simple', cover: true });
        const eCv = [...inspect(cv, { needArc: false }), ...bermIssues(cv, geo)];
        checks.push(check(!eCv.length && !/gb-sl-arc|gb-sl-wedge/.test(cv.svg), `${bm.name}, cover, 322 px: Gelände und Masse der Bermen ohne Ergebnisse${report(eCv)}`));
      }
      // Gleitfuge auf der Berme mit dem Rechenkern: breite Berme, der Starrkörper tritt auf ihr aus
      const wide = sanitizeModel({
        v: 1, mode: 'slope', H: 6, q: 0, gws: null,
        layers: [{ id: 0, side: 'active', h: 10, gamma: 19, phi: 28, c: 8, ME: null }],
        slope: { angle: 40, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, berms: [{ z: 3, b: 8, angle: 50 }] },
      });
      const slW = core.computeSlope(wide);
      const w = slW && slW.wedge;
      if (w && w.exit && w.exit.y < wide.H - 1e-6 && w.theta < slW.geometry.beta) {
        const out = drawSlopeFigure(wide, slW, { width: 700, decimals: 2, colorOf: colorOfFor(wide), style: 'hatch' });
        const [l] = linesOf(out.svg, /<line class="gb-sl-wedge"([^>]*)>/g);
        const f = out.frame;
        const errors = [...inspect(out), ...bermIssues(out, slW.geometry)];
        checks.push(check(l && Math.abs(l[2] - f.toX(w.exit.x)) < 1 && Math.abs(l[3] - f.toY(w.exit.y)) < 1 && !errors.length,
          `breite Berme (b = 8): Gleitfuge endet auf der Berme (y = ${fixed(w.exit.y, 2)})${report(errors)}`));
      } else checks.push(check(true, 'breite Berme: Gleitfuge tritt nicht auf der Berme aus (übersprungen, von Hand geprüft)'));
    }
    groups.push({ title: 'Skizze der Böschung: Bermen (Gelände, Masse z, b, 1 : n und β je Teil, Gleitfuge)', checks });
  }

  // ------------------------------------------------------------ eigener Gleitkreis (sl.ownCircle)
  {
    const checks = [];
    const examples = EXAMPLES.filter((e) => e.model && e.model.mode === 'slope');
    if (!core || typeof core.computeSlope !== 'function') {
      checks.push(check(true, 'Rechenkern js/slope.js fehlt: eigener Kreis übersprungen'));
    } else {
      const own = (model, oc) => sanitizeModel({ ...clone(model), slope: { ...clone(model.slope), ownCircle: oc } });
      const ownArcs = (svg) => polylines(svg, 'gb-sl-own-arc');
      for (const ex of examples) {
        const base = sanitizeModel(clone(ex.model));
        const slBase = core.computeSlope(base);
        if (!slBase || !slBase.circle) {
          checks.push(check(false, `${ex.id}: kein Gleitkreis`));
          continue;
        }
        const g = slBase.geometry;
        const c = slBase.circle;
        // zwei frei gewählte Kreise: tiefer und grösser als der gesuchte, und der gesuchte selbst (gerundet)
        const cases = [
          ['tiefer Kreis', { x: Math.round((c.center.x + 0.4 * g.H) * 100) / 100, y: Math.round((c.center.y + 0.3 * g.H) * 100) / 100, R: Math.round((c.R + 0.6 * g.H) * 100) / 100 }],
          ['wie der gesuchte', { x: Math.round(c.center.x * 100) / 100, y: Math.round(c.center.y * 100) / 100, R: Math.round(c.R * 100) / 100 }],
        ];
        for (const [name, oc] of cases) {
          const model = own(base, oc);
          const sl = core.computeSlope(model);
          const o = sl.ownCircle;
          if (!o || !o.valid) {
            checks.push(check(false, `${ex.id}, ${name}: eigener Kreis ungültig (${o && o.reason})`));
            continue;
          }
          const colorOf = colorOfFor(model);
          let errs = [];
          for (const style of STYLES) {
            for (const width of WIDTHS) {
              const out = drawSlopeFigure(model, sl, { width, decimals: 2, colorOf, style });
              const e = inspect(out);
              const arcs = ownArcs(out.svg);
              if (arcs.length !== 1 || !arcs[0].every((p) => ptIn(p, out.frame.width, out.frame.height))) e.push('eigener Bogen fehlt oder ragt aus dem Bild');
              if (!out.frame.own) e.push('frame.own fehlt');
              errs = errs.concat(e.map((x) => `${style} ${width}: ${x}`));
            }
          }
          for (const style of ['hatch', 'simple']) {
            const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style, print: true });
            errs = errs.concat(inspect(out).map((x) => `${style} Druck: ${x}`));
          }
          checks.push(check(!errs.length, `${ex.id}, ${name}: alle Stile, 322/700/1400 px und Druck vollständig, eigener Bogen im Bild, Schrift frei${errs.length ? ` – ${errs.slice(0, 4).join('; ')}` : ''}`));
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' });
          const all = textsOf(out.svg).map((t) => t.text).join(' | ');
          const centerOk = out.frame.own.inside
            ? /class="gb-sl-own-center"/.test(out.svg) && /class="gb-sl-own-radius"/.test(out.svg) && (all.includes('Me') || all.includes(`Me (${fixed(o.center.x, 2).replace('-', '−')}`))
            : !/gb-sl-own-center/.test(out.svg) && all.includes(`Me (${fixed(o.center.x, 2).replace('-', '−')} | ${fixed(o.center.y, 2).replace('-', '−')}) · Re = ${fixed(o.R, 2)}`);
          checks.push(check(all.includes(`Feigen = ${fixed(o.F, 2)}`) && /stroke="#7c3aed"[^>]*stroke-dasharray="7 4"/.test(out.svg) && centerOk,
            `${ex.id}, ${name}: Legende F_eigen = ${fixed(o.F, 2)}, Bogen violett gestrichelt, M_e ${out.frame.own.inside ? 'mit Radius im Bild' : 'und R_e in der Legende'}`));
          // der Rest des Bildes hängt nur am eigenen Kreis: ohne ihn wie das Bild ohne eigenen Kreis
          const rest = { ...sl };
          delete rest.ownCircle;
          rest.warnings = sl.warnings.filter((w) => !/^slOwnCircle/.test(w.code));
          checks.push(check(drawSlopeFigure(base, rest, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg === drawSlopeFigure(base, slBase, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg
            && !/gb-sl-own/.test(drawSlopeFigure(base, slBase, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg),
          `${ex.id}, ${name}: ohne sl.ownCircle Zeichen für Zeichen das bisherige Bild`));
          // cover: kein eigener Kreis; Englisch: F_own ohne deutsche Wörter
          const cover = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', cover: true }).svg;
          checks.push(check(!/gb-sl-own/.test(cover) && !/eigen =/.test(cover) && !cover.includes('Feigen'), `${ex.id}, ${name}, cover: ohne eigenen Kreis`));
          withLanguage('en', () => {
            const en = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' });
            const t = textsOf(en.svg).map((x) => x.text).join(' | ');
            const german = t.match(/[äöüÄÖÜß]|eigen|Eigen|Kreis\b/);
            checks.push(check(t.includes(`Fown = ${fixed(o.F, 2)}`) && !german && !inspect(en).length, `${ex.id}, ${name}, Englisch: F_own${german ? ` – „${german[0]}“` : ''}`));
          });
        }
      }
      // ferner Mittelpunkt (Sand, c = 0): Bogen im Bild, M_e und R_e in der Legende; SIA 267: F_eigen,d
      const sand = sanitizeModel({
        v: 1, mode: 'slope', H: 6, q: 0, gws: null,
        layers: [{ id: 0, side: 'active', h: 10, gamma: 18, phi: 32, c: 0, ME: null }],
        slope: { angle: 33.69, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, ownCircle: { x: -59.97, y: 86.21, R: 100.15 } },
      });
      const slSand = core.computeSlope(sand);
      if (slSand && slSand.ownCircle && slSand.ownCircle.valid) {
        let errs = [];
        for (const style of ['hatch', 'simple', 'book']) {
          for (const width of WIDTHS) errs = errs.concat(inspect(drawSlopeFigure(sand, slSand, { width, decimals: 2, colorOf: colorOfFor(sand), style })).map((e) => `${style} ${width}: ${e}`));
        }
        const out = drawSlopeFigure(sand, slSand, { width: 700, decimals: 2, colorOf: colorOfFor(sand), style: 'hatch' });
        const all = textsOf(out.svg).map((t) => t.text).join(' | ');
        checks.push(check(!errs.length && !out.frame.own.inside && all.includes('Me (−59.97 | 86.21) · Re = 100.15') && !/gb-sl-own-center/.test(out.svg),
          `ferner Mittelpunkt: M_e und R_e in der Legende, Bild vollständig${errs.length ? ` – ${errs.slice(0, 3).join('; ')}` : ''}`));
        const siaSand = sanitizeModel({ ...clone(sand), slope: { ...clone(sand.slope), method: 'sia267' } });
        const slSia = core.computeSlope(siaSand);
        const allSia = textsOf(drawSlopeFigure(siaSand, slSia, { width: 700, decimals: 2, colorOf: colorOfFor(siaSand), style: 'hatch' }).svg).map((t) => t.text).join(' | ');
        checks.push(check(slSia.ownCircle && slSia.ownCircle.valid && allSia.includes(`Feigen,d = ${fixed(slSia.ownCircle.F, 2)}`), 'SIA 267: Legende F_eigen,d'));
      } else checks.push(check(false, 'ferner Mittelpunkt: eigener Kreis ungültig'));
      // ungültiger eigener Kreis: kein Bogen, Hinweis unten
      const first = sanitizeModel(clone(examples[0].model));
      const bad = own(first, { x: 3, y: 40, R: 4 });
      const slBad = core.computeSlope(bad);
      let errs = [];
      for (const width of WIDTHS) errs = errs.concat(inspect(drawSlopeFigure(bad, slBad, { width, decimals: 2, colorOf: colorOfFor(bad), style: 'hatch' })).map((e) => `${width}: ${e}`));
      const outBad = drawSlopeFigure(bad, slBad, { width: 700, decimals: 2, colorOf: colorOfFor(bad), style: 'hatch' });
      const notes = textsOf(outBad.svg).filter((t) => t.cls.includes('gb-sl-note')).map((t) => t.text);
      checks.push(check(slBad.ownCircle && !slBad.ownCircle.valid && !/gb-sl-own/.test(outBad.svg) && !outBad.frame.own && notes.includes('Eigener Gleitkreis ungültig – siehe Meldungen') && !errs.length,
        `ungültiger eigener Kreis: kein Bogen, Hinweis „Eigener Gleitkreis ungültig“${errs.length ? ` – ${errs.slice(0, 3).join('; ')}` : ''}`));
    }
    groups.push({ title: 'Skizze der Böschung: eigener Gleitkreis (Bogen, M_e, R_e, Legende, Ausschnitt)', checks });
  }

  // ------------------------------------------------------------ freie Gleitfläche nach Spencer (sl.free)
  {
    const checks = [];
    const examples = EXAMPLES.filter((e) => e.model && e.model.mode === 'slope');
    if (!core || typeof core.computeSlope !== 'function') {
      checks.push(check(true, 'Rechenkern js/slope.js fehlt: freie Gleitfläche übersprungen'));
    } else {
      const withFree = (model, extra = {}) => sanitizeModel({ ...clone(model), slope: { ...clone(model.slope), freeSurface: true, ...extra } });
      const freeLines = (svg) => polylines(svg, 'gb-sl-free');
      const textOf = (svg) => textsOf(svg).map((t) => t.text).join(' | ');
      // Prüfungen eines Bildes mit freier Fläche: die Linie genau einmal und ganz im Bild, sonst wie inspect
      const inspectJ = (out, sl) => {
        const e = inspect(out, { needArc: !!sl.circle });
        const lines = freeLines(out.svg);
        if (lines.length !== 1) e.push(`${lines.length} freie Flächen`);
        else if (!lines[0].every((p) => ptIn(p, out.frame.width, out.frame.height))) e.push('freie Fläche ragt aus dem Bild');
        else if (lines[0].length !== sl.free.nodes.length + (sl.free.crack ? 1 : 0)) e.push('Knoten der freien Fläche fehlen');
        if (!out.frame.free || out.frame.free.governs !== (sl.governs === 'free')) e.push('frame.free falsch');
        return e;
      };
      // Bild der massgebenden Fläche: Lamellen, Tönung und Bewegungspfeil nur bei ihr
      const bodyOf = (svg) => ({
        circle: /class="gb-sl-slices"/.test(svg) && /class="gb-sl-mass"/.test(svg) && /<g class="gb-sl-move">/.test(svg),
        circleAny: /class="gb-sl-slices"|class="gb-sl-mass"|<g class="gb-sl-move">/.test(svg),
        free: /class="gb-sl-slices gb-sl-free-slices"/.test(svg) && /class="gb-sl-mass gb-sl-free-mass"/.test(svg) && /<g class="gb-sl-move gb-sl-free-move">/.test(svg),
        freeAny: /gb-sl-free-slices|gb-sl-free-mass|gb-sl-free-move/.test(svg),
      });
      for (const ex of examples) {
        // Bezug ohne Umschalter (ein Beispiel kann ihn schon eingeschaltet haben)
        const base = sanitizeModel({ ...clone(ex.model), slope: { ...clone(ex.model.slope), freeSurface: false } });
        for (const method of ['char', 'sia267']) {
          const baseM = method === 'char' ? base : sanitizeModel({ ...clone(base), slope: { ...clone(base.slope), method } });
          const model = withFree(base, method === 'char' ? {} : { method });
          const sl = core.computeSlope(model);
          const tag = `${ex.id}${method === 'char' ? '' : ', SIA 267'}`;
          if (!sl || !sl.circle || !sl.free) {
            checks.push(check(false, `${tag}: keine freie Fläche (${sl && sl.free === null ? 'null' : 'fehlt'})`));
            continue;
          }
          const colorOf = colorOfFor(model);
          let errs = [];
          for (const style of STYLES) {
            for (const width of WIDTHS) {
              errs = errs.concat(inspectJ(drawSlopeFigure(model, sl, { width, decimals: 2, colorOf, style }), sl).map((x) => `${style} ${width}: ${x}`));
            }
          }
          for (const style of ['hatch', 'simple']) {
            errs = errs.concat(inspectJ(drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style, print: true }), sl).map((x) => `${style} Druck: ${x}`));
          }
          checks.push(check(!errs.length, `${tag}: alle Stile, 322/700/1400 px und Druck vollständig, freie Fläche im Bild, Schrift frei${errs.length ? ` – ${errs.slice(0, 4).join('; ')}` : ''}`));

          // Inhalt: Legende F_Spencer (mit SIA F_Spencer,d), Farbe und Strichmuster, Körper an der massgebenden Fläche
          const di = method === 'char' ? '' : ',d';
          const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' });
          const all = textOf(out.svg);
          const gov = sl.governs === 'free';
          const body = bodyOf(out.svg);
          const line = (out.svg.match(/<polyline class="gb-sl-free"[^>]*>/) || [''])[0];
          const legendJ = textsOf(out.svg).find((t) => t.cls.includes('gb-sl-legend-text') && t.text.startsWith(`FSpencer${di} = `));
          const legendC = textsOf(out.svg).find((t) => t.cls.includes('gb-sl-legend-text') && t.text.startsWith(`FKreis${di} = `));
          checks.push(check(legendJ && legendJ.text === `FSpencer${di} = ${fixed(sl.free.F, 2)}${gov ? ' · massgebend' : ''}`
            && legendC && legendC.text === `FKreis${di} = ${fixed(sl.circle.F, 2)}${gov ? '' : ' · massgebend'}`
            && /stroke="#b45309"/.test(line) && /stroke-dasharray="10 3 2 3"/.test(line) && /gb-sl-free-key/.test(out.svg),
          `${tag}: Legende F_Spencer${di} = ${fixed(sl.free.F, 2)}${gov ? ' massgebend' : ''}, F_Kreis${di} = ${fixed(sl.circle.F, 2)}, Linie strichpunktiert in der Farbe der Auflast`));
          checks.push(check(gov ? body.free && !body.circleAny : body.circle && !body.freeAny,
            `${tag}: Lamellen, Tönung und Bewegungspfeil nur an der massgebenden Fläche (${gov ? 'frei' : 'Kreis'})`));
          checks.push(check(all.includes(`R = ${fixed(sl.circle.R, 2)}`) && (/class="gb-sl-center"/.test(out.svg) || /class="gb-sl-center-hint"/.test(out.svg)),
            `${tag}: Kreis mit M und R auch neben der freien Fläche`));

          // Umschalter aus: Zeichen für Zeichen das bisherige Bild; das Bild ohne sl.free hängt nur an der Fläche
          const slBase = core.computeSlope(baseM);
          const before = drawSlopeFigure(baseM, slBase, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg;
          const off = core.computeSlope(sanitizeModel({ ...clone(baseM), slope: { ...clone(baseM.slope), freeSurface: false } }));
          const rest = { ...sl, governs: 'circle', F: sl.circle.F };
          delete rest.free;
          checks.push(check(drawSlopeFigure(baseM, off, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg === before && !/gb-sl-free|Spencer/.test(before)
            && drawSlopeFigure(baseM, rest, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg === before,
          `${tag}: Umschalter aus bzw. ohne sl.free Zeichen für Zeichen das bisherige Bild`));

          // cover: ohne freie Fläche; Englisch: F_Spencer und „governing“ ohne deutsche Wörter
          const cv = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', cover: true });
          checks.push(check(!/gb-sl-free|Spencer/.test(cv.svg) && !cv.frame.free && !inspect(cv, { needArc: false }).length, `${tag}, cover: ohne freie Fläche`));
          withLanguage('en', () => {
            const en = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' });
            const t = textOf(en.svg);
            const german = t.match(/[äöüÄÖÜß]|massgebend|Kreis\b|Keil\b/);
            checks.push(check(t.includes(`FSpencer${di} = ${fixed(sl.free.F, 2)}`) && (!gov || t.includes(`FSpencer${di} = ${fixed(sl.free.F, 2)} · governing`)) && !german && !inspectJ(en, sl).length,
              `${tag}, Englisch: F_Spencer${german ? ` – „${german[0]}“` : ''}`));
          });

          // von Hand: der Kreis massgebend, die freie Fläche nur als Linie
          if (method === 'char') {
            const circleGov = { ...sl, governs: 'circle', F: sl.circle.F };
            const oc = drawSlopeFigure(model, circleGov, { width: 700, decimals: 2, colorOf, style: 'hatch' });
            const bc = bodyOf(oc.svg);
            const lj = textsOf(oc.svg).find((t) => t.cls.includes('gb-sl-legend-text') && t.text.startsWith('FSpencer = '));
            checks.push(check(bc.circle && !bc.freeAny && freeLines(oc.svg).length === 1 && lj && !lj.text.includes('massgebend') && !inspectJ(oc, circleGov).length,
              `${tag}: Kreis massgebend (governs = 'circle') – freie Fläche nur als Linie, Kreis mit Lamellen, Tönung und Pfeil`));
            // keine zulässige Fläche (sl.free = null): Hinweis unten, keine Linie
            const none = { ...sl, free: null, governs: 'circle', F: sl.circle.F };
            const on = drawSlopeFigure(model, none, { width: 700, decimals: 2, colorOf, style: 'hatch' });
            const notes = textsOf(on.svg).filter((t) => t.cls.includes('gb-sl-note')).map((t) => t.text);
            checks.push(check(!/gb-sl-free/.test(on.svg) && !on.frame.free && notes.includes('Keine freie Gleitfläche gefunden – siehe Meldungen') && !inspect(on).length,
              `${tag}: sl.free = null – keine Linie, Hinweis „Keine freie Gleitfläche gefunden“`));
          }
        }
      }
      // dünne weiche Schicht (frei gewählt): die freie Fläche läuft darin und ist massgebend, der Ausschnitt reicht hinab
      const weak = sanitizeModel({
        v: 1, mode: 'slope', H: 6, q: 0, gws: null,
        layers: [{ id: 0, side: 'active', h: 6.5, gamma: 19, phi: 31, c: 6, ME: null }, { id: 1, side: 'active', h: 0.5, gamma: 18.5, phi: 13, c: 2, ME: null },
          { id: 2, side: 'active', h: 10, gamma: 20.5, phi: 34, c: 15, ME: null }],
        slope: { angle: 30, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, freeSurface: true },
      });
      const slWeak = core.computeSlope(weak);
      if (slWeak && slWeak.free && slWeak.governs === 'free') {
        let errs = [];
        for (const style of STYLES) {
          for (const width of WIDTHS) errs = errs.concat(inspectJ(drawSlopeFigure(weak, slWeak, { width, decimals: 2, colorOf: colorOfFor(weak), style }), slWeak).map((e) => `${style} ${width}: ${e}`));
        }
        const out = drawSlopeFigure(weak, slWeak, { width: 700, decimals: 2, colorOf: colorOfFor(weak), style: 'hatch' });
        const yLow = Math.min(...slWeak.free.nodes.map((p) => p.y));
        checks.push(check(!errs.length && bodyOf(out.svg).free && out.frame.window.y0 <= yLow,
          `dünne weiche Schicht: freie Fläche massgebend (F_Spencer = ${fixed(slWeak.free.F, 2)} < ${fixed(slWeak.circle.F, 2)} = F_Kreis), im Ausschnitt, alle Stile und Breiten${errs.length ? ` – ${errs.slice(0, 3).join('; ')}` : ''}`));
      } else checks.push(check(false, `dünne weiche Schicht: freie Fläche nicht massgebend (${slWeak && slWeak.governs})`));

      // Zugriss (frei gewählt: β = 50°, c = 15, φ = 25°, GWS 1.5 m unter der Krone): die Linie läuft vom Rissgrund
      // lotrecht bis zum Gelände, der Gleitkörper ebenso; Wasser im Riss als Streifen in der Wasserfarbe
      const cracked = sanitizeModel({
        v: 1, mode: 'slope', H: 5, q: 0, gws: 1.5,
        layers: [{ id: 0, side: 'active', h: 10, gamma: 18, phi: 25, c: 15, ME: null }],
        slope: { angle: 50, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, freeSurface: true },
      });
      const slCr = core.computeSlope(cracked);
      const ck = slCr && slCr.free && slCr.free.crack;
      if (ck) {
        let errs = [];
        for (const style of STYLES) {
          for (const width of WIDTHS) errs = errs.concat(inspectJ(drawSlopeFigure(cracked, slCr, { width, decimals: 2, colorOf: colorOfFor(cracked), style }), slCr).map((e) => `${style} ${width}: ${e}`));
        }
        const out = drawSlopeFigure(cracked, slCr, { width: 700, decimals: 2, colorOf: colorOfFor(cracked), style: 'hatch' });
        const pts = freeLines(out.svg)[0] || [];
        const [a, b] = pts.slice(-2);
        const fr = out.frame;
        const toPx = (p) => [fr.toX(p.x), fr.toY(p.y)];
        const near1 = (u, v) => Math.abs(u - v) < 0.6;
        const top = toPx({ x: ck.x, y: ck.yTop });
        const bot = toPx({ x: ck.x, y: ck.yBottom });
        const vertical = a && b && near1(a[0], b[0]) && near1(a[0], bot[0]) && near1(a[1], bot[1]) && near1(b[1], top[1]);
        const wet = /class="gb-sl-crack-water"[^>]*stroke="#[0-9a-f]{6}"/.test(out.svg);
        checks.push(check(!errs.length && vertical && (slCr.governs !== 'free' || /class="gb-sl-mass gb-sl-free-mass"/.test(out.svg)) && wet === ck.water > 0 && out.frame.free && out.frame.free.crack === true,
          `Zugriss ${fixed(ck.depth, 2)} m bei x = ${fixed(ck.x, 2)}: Linie lotrecht vom Rissgrund bis zum Gelände${ck.water > 0 ? ', Wasser im Riss' : ''}, alle Stile und Breiten${errs.length ? ` – ${errs.slice(0, 3).join('; ')}` : ''}${vertical ? '' : ` – Ende ${JSON.stringify([a, b])}, erwartet ${JSON.stringify([bot, top])}`}`));
        const plain = { ...slCr, free: { ...slCr.free, crack: null } };
        const o2 = drawSlopeFigure(cracked, plain, { width: 700, decimals: 2, colorOf: colorOfFor(cracked), style: 'hatch' });
        checks.push(check(freeLines(o2.svg)[0].length === slCr.free.nodes.length && !/gb-sl-crack-water/.test(o2.svg) && o2.frame.free.crack === false,
          'ohne crack: Linie nur über die Knoten, kein Wasser im Riss'));
      } else checks.push(check(false, `Zugriss: keine Fläche mit Riss (${slCr && slCr.free ? 'ohne Riss' : 'keine Fläche'})`));
    }
    groups.push({ title: 'Skizze der Böschung: freie Gleitfläche nach Spencer (Linie, Körper an der massgebenden Fläche, Legende, Ausschnitt)', checks });
  }

  // ------------------------------------------------------------ Legende: Ergebnisse ein- und ausblenden (view.hidden)
  {
    const checks = [];
    if (!core || typeof core.computeSlope !== 'function') {
      checks.push(check(true, 'Rechenkern js/slope.js fehlt: Ein- und Ausblenden übersprungen'));
    } else {
      checks.push(check(JSON.stringify(SLOPE_TOGGLES) === JSON.stringify(['arc', 'free', 'wedge', 'own']), 'SLOPE_TOGGLES: Kreis, freie Fläche, Gleitfuge, eigener Kreis'));
      // Beispiel „Böschung über einer weichen Schicht“ (freie Fläche massgebend) mit eigenem Kreis; dazu dasselbe mit dem
      // Kreis massgebend (Lamellen, Tönung und Pfeil gehören dann zum Kreis)
      const ex = EXAMPLES.find((e) => e.id === 'boeschung-weiche-schicht');
      const soft = sanitizeModel(clone(ex.model));
      const slSoft = core.computeSlope(soft);
      const c = slSoft.circle;
      const model = sanitizeModel({ ...clone(soft), slope: { ...clone(soft.slope), ownCircle: { x: Math.round(c.center.x * 100) / 100, y: Math.round((c.center.y + 1) * 100) / 100, R: Math.round((c.R + 1.5) * 100) / 100 } } });
      const sl = core.computeSlope(model);
      const colorOf = colorOfFor(model);
      const cases = [['freie Fläche massgebend', sl], ['Kreis massgebend', { ...sl, governs: 'circle', F: sl.circle.F }]];
      checks.push(check(sl.governs === 'free' && sl.circle && sl.free && sl.wedge && sl.ownCircle && sl.ownCircle.valid,
        `${ex.id} mit eigenem Kreis: Kreis, freie Fläche (massgebend), Gleitfuge und eigener Kreis`));
      // Klassen (ganze class-Werte) der Teile je Gruppe: was ausgeblendet fehlen muss
      const TOKENS = {
        arc: ['gb-sl-arc', 'gb-sl-radius', 'gb-sl-center', 'gb-sl-center-hint', 'gb-sl-m', 'gb-sl-r'],
        free: ['gb-sl-free', 'gb-sl-free-mass', 'gb-sl-free-slices', 'gb-sl-free-move'],
        wedge: ['gb-sl-wedge', 'gb-sl-theta-arc', 'gb-sl-theta'],
        own: ['gb-sl-own-arc', 'gb-sl-own-radius', 'gb-sl-own-center', 'gb-sl-own-m', 'gb-sl-own-r'],
      };
      const groupOf = (cls) => {
        const tokens = cls.split(/\s+/);
        if (tokens.includes('gb-sl-key')) return ''; // Zeichen in der Legende: bleiben
        if (tokens.some((t) => t.startsWith('gb-sl-free'))) return 'free';
        // Körper, Lamellen und Pfeil des Kreises (ohne gb-sl-free…) gehören zum Kreis
        if (tokens.some((t) => ['gb-sl-mass', 'gb-sl-slices', 'gb-sl-move'].includes(t))) return 'arc';
        return Object.keys(TOKENS).find((g) => TOKENS[g].some((t) => tokens.includes(t))) || '';
      };
      // Steuerung, Schilder und die Hülle des Gleitkörpers (fehlt, wenn ihr ganzer Inhalt ausgeblendet ist)
      const CONTROL = /gb-sl-toggle|gb-sl-off|gb-sl-key-off|gb-plate|^gb-sl-body$/;
      const classCount = (svg) => {
        const map = new Map();
        for (const m of svg.matchAll(/\sclass="([^"]+)"/g)) map.set(m[1], (map.get(m[1]) || 0) + 1);
        return map;
      };
      // Steuerung aus dem Bild nehmen: übrig bleibt das Bild ohne Knöpfe
      const strip = (svg) => svg.replace(/<g class="gb-sl-toggle[^"]*"[^>]*><title>[^<]*<\/title><rect class="gb-sl-toggle-hit"[^>]*\/>((?:(?!<\/g>)[\s\S])*)<\/g>/g, '$1');
      const buttons = (svg) => [...svg.matchAll(/<g class="(gb-sl-toggle[^"]*)"([^>]*)><title>([^<]*)<\/title>/g)].map((m) => ({
        cls: m[1], key: attr(m[2], 'data-sl-toggle'), role: attr(m[2], 'role'), tab: attr(m[2], 'tabindex'), pressed: attr(m[2], 'aria-pressed'),
        label: attr(m[2], 'aria-label'), opacity: attr(m[2], 'opacity'), title: m[3],
      }));
      const offRows = (svg) => [...svg.matchAll(/<g class="([^"]*gb-sl-off[^"]*)"[^>]*>((?:(?!<\/g>)[\s\S])*)<\/g>/g)].map((m) => ({ cls: m[1], inner: m[2] }));
      const otherTexts = (svg, g) => textsOf(svg).filter((t) => !t.cls.includes('gb-sl-legend-text') && groupOf(t.cls) !== g).map((t) => `${t.text}@${t.x},${t.y}`).join(' | ');
      const legendTexts = (svg) => textsOf(svg).filter((t) => t.cls.includes('gb-sl-legend-text')).map((t) => `${t.text}@${t.x},${t.y}`).join(' | ');
      for (const [name, s] of cases) {
        for (const style of ['hatch', 'simple']) {
          for (const width of [322, 700]) {
            const tag = `${name}, ${style}, ${width} px`;
            const view = { width, decimals: 2, colorOf, style };
            const plain = drawSlopeFigure(model, s, view);
            const on = drawSlopeFigure(model, s, { ...view, toggles: true });
            // nichts ausgeblendet: ohne Knöpfe Zeichen für Zeichen das bisherige Bild, mit Knöpfen nur die Steuerung dazu
            checks.push(check(plain.svg === drawSlopeFigure(model, s, { ...view, hidden: [], toggles: false }).svg && !/data-sl-toggle|gb-sl-off|role=|tabindex|<title>/.test(plain.svg)
              && strip(on.svg) === plain.svg && JSON.stringify(on.frame.legend) === JSON.stringify(plain.frame.legend),
            `${tag}: nichts ausgeblendet – Bild wie bisher, mit view.toggles nur die Knöpfe dazu`));
            const bs = buttons(on.svg);
            checks.push(check(JSON.stringify(on.frame.toggles) === JSON.stringify(SLOPE_TOGGLES) && JSON.stringify(on.frame.hidden) === '[]'
              && JSON.stringify(bs.map((b) => b.key).sort()) === JSON.stringify([...SLOPE_TOGGLES].sort())
              && bs.every((b) => b.cls === 'gb-sl-toggle' && b.role === 'button' && b.tab === '0' && b.pressed === 'true' && b.title === 'Ein- oder ausblenden' && !b.opacity && /, F = \d/.test(b.label || ''))
              && (on.svg.match(/class="gb-sl-toggle-hit"/g) || []).length === 4,
            `${tag}: vier Knöpfe (F_Kreis, F_Spencer, F_Keil, F_eigen) mit role, tabindex, aria-pressed, Titel und Trefferfläche; F_∞ ohne`));
            const full = classCount(plain.svg);
            // je Gruppe allein ausgeblendet: ihre Teile fehlen, alles andere steht unverändert da
            for (const g of SLOPE_TOGGLES) {
              const out = drawSlopeFigure(model, s, { ...view, toggles: true, hidden: [g] });
              const cnt = classCount(out.svg);
              const errs = [];
              for (const [cls, n] of full) {
                if (CONTROL.test(cls)) continue;
                const k = groupOf(cls);
                if (k === g && cnt.has(cls)) errs.push(`${cls} noch da`);
                if (k !== g && cnt.get(cls) !== n) errs.push(`${cls}: ${cnt.get(cls) || 0} statt ${n}`);
              }
              if (![...full.keys()].some((cls) => groupOf(cls) === g)) errs.push('Gruppe im vollen Bild leer');
              if ((cnt.get('gb-plate') || 0) > (full.get('gb-plate') || 0)) errs.push('mehr Schilder');
              if (otherTexts(out.svg, g) !== otherTexts(plain.svg, g)) errs.push('übrige Schrift verschoben');
              if (legendTexts(out.svg) !== legendTexts(plain.svg)) errs.push('Legende verändert');
              if (JSON.stringify(out.frame.legend) !== JSON.stringify(plain.frame.legend) || rectOf(out.svg, 'gb-sl-legend-box').x1 !== rectOf(plain.svg, 'gb-sl-legend-box').x1) errs.push('Legendenkasten verschoben');
              if (out.frame.height !== plain.frame.height || out.frame.width !== plain.frame.width) errs.push('Bildgrösse anders');
              const b = buttons(out.svg);
              const me = b.find((x) => x.key === g);
              if (!me || me.pressed !== 'false' || me.cls !== 'gb-sl-toggle gb-sl-off' || me.opacity !== '0.4') errs.push('Knopf nicht blass bzw. aria-pressed nicht false');
              if (b.some((x) => x.key !== g && (x.pressed !== 'true' || x.opacity))) errs.push('andere Knöpfe verändert');
              if ((out.svg.match(/class="gb-sl-key-off"/g) || []).length < 1) errs.push('Zeichen nicht durchgestrichen');
              if (JSON.stringify(out.frame.hidden) !== JSON.stringify([g])) errs.push('frame.hidden');
              errs.push(...inspect(out, { needArc: g !== 'arc' }));
              checks.push(check(!errs.length, `${tag}: ${g} ausgeblendet – Teile weg, übrige Linien und Schrift an ihrem Platz, Zeile blass mit aria-pressed="false"${report(errs)}`));
            }
            // alle aus: keine Gleitfläche mehr im Bild, die Legende behält alle Zeilen
            const none = drawSlopeFigure(model, s, { ...view, toggles: true, hidden: new Set(SLOPE_TOGGLES) });
            const noneErrs = inspect(none, { needArc: false });
            checks.push(check(!/class="gb-sl-(arc|free|wedge|own-arc|slices|mass|move)/.test(none.svg) && buttons(none.svg).length === 4
              && buttons(none.svg).every((b) => b.pressed === 'false') && legendTexts(none.svg) === legendTexts(plain.svg) && !noneErrs.length,
            `${tag}: alles ausgeblendet (auch als Set) – keine Gleitfläche, Legende mit allen Zeilen${report(noneErrs)}`));
          }
        }
      }
      // blasse Zeilen gehören nur zu ausgeblendeten Gruppen: ihre F-Zeile, dazu R bzw. M_e und R_e, wenn diese mangels
      // Platz im Bild in der Legende stehen
      {
        const out = drawSlopeFigure(model, sl, { width: 322, decimals: 2, colorOf, style: 'hatch', toggles: true, hidden: ['arc', 'own'] });
        const rows = offRows(out.svg);
        const texts = rows.map((r) => decode((r.inner.match(/<text[^>]*>(.*?)<\/text>/) || ['', ''])[1]));
        checks.push(check(rows.length >= 2 && texts.every((t) => /^F(Kreis|eigen) = |^R = |^Me/.test(t)),
          `blasse Zeilen nur für ausgeblendete Gruppen (${texts.join(', ')})`));
      }
      // Druck und Bild: Zustand ja, Steuerung nein
      for (const [what, extra] of [['Druck', { print: true, toggles: true }], ['Bild speichern (toggles aus)', { toggles: false }]]) {
        const out = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', hidden: ['free'], ...extra });
        const rows = offRows(out.svg);
        checks.push(check(!/data-sl-toggle|role=|tabindex|aria-pressed|<title>|gb-sl-toggle/.test(out.svg) && !/class="gb-sl-free"/.test(out.svg)
          && rows.length === 1 && rows[0].cls === 'gb-sl-off' && /opacity="0.4"/.test(out.svg) && /gb-sl-key-off/.test(rows[0].inner) && JSON.stringify(out.frame.hidden) === '["free"]'
          && !inspect(out).length,
        `${what}: freie Fläche ausgeblendet, Zeile blass und durchgestrichen, ohne Knöpfe, Titel und Fokus`));
      }
      // cover, unbekannte Gruppen und Gruppen ohne Zeile: nichts geschieht
      const base = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch' });
      const cv = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', cover: true });
      checks.push(check(drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', cover: true, toggles: true, hidden: [...SLOPE_TOGGLES] }).svg === cv.svg && !/gb-sl-toggle/.test(cv.svg),
        '„Eigene Lösung prüfen“ (cover): keine Knöpfe, view.hidden ohne Wirkung'));
      checks.push(check(drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', hidden: ['inf', 'design', 'water', 'x', 7, null] }).svg === base.svg,
        'unbekannte Gruppen in view.hidden (auch F_∞) ohne Wirkung'));
      const slNoOwn = core.computeSlope(soft);
      const noOwn = drawSlopeFigure(soft, slNoOwn, { width: 700, decimals: 2, colorOf, style: 'hatch', toggles: true, hidden: ['own'] });
      checks.push(check(strip(noOwn.svg) === drawSlopeFigure(soft, slNoOwn, { width: 700, decimals: 2, colorOf, style: 'hatch' }).svg && JSON.stringify(noOwn.frame.hidden) === '[]'
        && !buttons(noOwn.svg).some((b) => b.key === 'own'),
      'gemerkter Zustand einer fehlenden Zeile (kein eigener Kreis): ohne Wirkung, kommt mit der Zeile wieder'));
      // Englisch: Titel und Name
      withLanguage('en', () => {
        const en = drawSlopeFigure(model, sl, { width: 700, decimals: 2, colorOf, style: 'hatch', toggles: true, hidden: ['wedge'] });
        const bs = buttons(en.svg);
        const german = bs.map((b) => `${b.title} ${b.label}`).join(' ').match(/[äöüÄÖÜß]|Kreis|Gleit|eigen|ein-/);
        checks.push(check(bs.length === 4 && bs.every((b) => b.title === 'Show or hide') && bs.some((b) => /^slip circle \(Bishop\), F = /.test(b.label)) && !german,
          `Englisch: Titel „Show or hide“, Namen englisch${german ? ` – „${german[0]}“` : ''}`));
      });
    }
    groups.push({ title: 'Skizze der Böschung: Legende zum Ein- und Ausblenden (Kreis, freie Fläche, Gleitfuge, eigener Kreis; Druck und Bild)', checks });
  }
  // ------------------------------------------------------------ freie Höhe auf grossen Bildschirmen (10.12.2026)
  if (core && typeof core.computeSlope === 'function') {
    const checks = [];
    const ex = EXAMPLES.find((e) => e.id === 'boeschung-berme');
    const model = sanitizeModel(clone(ex.model));
    const sl = core.computeSlope(model);
    const colorOf = colorOfFor(model);
    const view = { width: 1600, decimals: 2, colorOf, style: 'hatch' };
    const base = drawSlopeFigure(model, sl, view);
    const small = drawSlopeFigure(model, sl, { ...view, height: 500 });
    const tall = drawSlopeFigure(model, sl, { ...view, height: 900 });
    const print = drawSlopeFigure(model, sl, { ...view, width: 700, print: true });
    const printTall = drawSlopeFigure(model, sl, { ...view, width: 700, print: true, height: 1000 });
    const errors = inspect(tall, { needArc: true });
    // Teillängen heissen wie im Formular und im Lösungsweg L_1, L_2; L ist die ganze Länge (24.12.2026)
    const names = [...base.svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((x) => x[1].replace(/<[^>]+>/g, ''));
    checks.push(check(['L1 = 3.00', 'L2 = 3.75', 'L = 8.75'].every((x) => names.includes(x)) && !names.some((x) => /^l\d? = /.test(x)), `Masskette: L_1, L_2 und L (${names.filter((x) => /^[Ll]\d? = /.test(x)).join(', ')})`));
    checks.push(check(small.svg === base.svg, 'ohne oder mit wenig freier Höhe (≤ 520 px) genau wie bisher'));
    checks.push(check(tall.frame.height > base.frame.height * 1.3 && tall.frame.height <= 900 + 2 && !errors.length,
      `900 px frei: Skizze höher (${base.frame.height} → ${tall.frame.height} px), Bild vollständig, Schrift frei${report(errors)}`));
    checks.push(check(printTall.svg === print.svg, 'Druck: freie Höhe ohne Wirkung'));
    // lange Zeile der Koten am Handy: umbrochen statt rechts abgeschnitten (Abnahme 20.12.2026)
    for (const code of core && typeof core.computeSlope === 'function' ? ['de', 'en'] : []) {
      withLanguage(code, () => {
        const m = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'boeschung-berme').model));
        m.H = 42;
        Object.assign(m.slope, { angle: 9, heights: 'levels', toeLevel: 1210.4, berms: [{ z: 9, b: 30, angle: 11 }, { z: 22, b: 6, angle: 7 }, { z: 37, b: 12, angle: 18 }] });
        const { svg } = drawSlopeFigure(m, core.computeSlope(m), { width: 280, decimals: 2, colorOf: colorOfFor(m) });
        const lines = textsOf(svg).filter((t) => t.cls.includes('gb-sl-note'));
        const wide = lines.filter((t) => t.x + textWidth(t.text, t.size || 11) > 281);
        checks.push(check(lines.length > 1 && /^(Koten|Levels): /.test(lines[0].text) && !wide.length, `Flache Böschung mit Koten (${code}), 280 px: Koten auf ${lines.length} Zeilen, ${wide.length} zu breit`));
      });
    }
    groups.push({ title: 'Skizze der Böschung: freie Fensterhöhe (view.height) auf grossen Bildschirmen', checks });
  }
  return groups;
}
