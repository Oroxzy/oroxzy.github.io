// Tests der Skizze der Böschung (slope-figure.js): jedes Beispiel in jedem Stil und mehreren Breiten, Druck, Englisch,
// „Eigene Lösung prüfen“ (cover), Randfälle ohne Ergebnis und von Hand gebaute Ergebnisse nach
// docs/web/schema-boeschung.md (Kreis durch den Fuss, ferner Mittelpunkt, Wasser, Auflast). Geprüft werden Rahmen,
// Ausschnitt, gültiges SVG (ids, Gruppen, keine NaN) und die Lage der Schrift: keine zwei Texte übereinander, keiner
// über einer wichtigen Linie (Gleitkreis, Gelände, Wasserlinie, Gleitfuge, Auflast, Masslinien), keiner ausserhalb.
// Die Textbreiten kommen aus figure.js (ohne Browser geschätzt, im Browser gemessen) wie bei der Platzwahl.
// Fehlt der Rechenkern (js/slope.js), laufen nur die Fälle mit den von Hand gebauten Ergebnissen.
import { drawSlopeFigure } from './slope-figure.js';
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
          checks.push(check(/class="gb-sl-slices"/.test(out.svg) && /class="gb-sl-mass"/.test(out.svg) && /class="gb-sl-move"/.test(out.svg), `${ex.id}, ${style}: Lamellen, getönte Gleitmasse und Bewegungspfeil`));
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
        checks.push(check(lvl.some((t) => t.text === 'zGWL = 4.00') && dd.some((t) => t.text === 'slope water'), 'Englisch: Mass z_GWL, Hangwasser heisst „slope water“ wie im Formular'));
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
  return groups;
}
