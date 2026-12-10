// Tests der Skizze des Fundaments (footing-figure.js): die drei Beispiele in jedem Stil und mehreren Breiten (Handy bis
// breit), Druck, Englisch, „Eigene Lösung prüfen“ (cover), Randfälle (Streifen und Rechteck, φ = 0, klaffende Fuge,
// β und α > 0, GWS über, an und unter der Sohle, ohne Last, ft.ok false, ohne Setzung, zweiachsige Ausmitte).
// Geprüft werden gültiges SVG (ids, Gruppen, keine NaN), Rahmen und Ausschnitt, die Lage der Schrift (keine zwei Texte
// übereinander, keiner über einer wichtigen Linie: Gelände, Wasser, Auflast, Last V, Masslinien, Fundament,
// Sohldruckfigur, Umriss des Bruchkörpers, b′; keiner ausserhalb) und die Zahlen: gleich wie im Rechenkern gerundet.
// Die Textbreiten kommen aus figure.js (ohne Browser geschätzt) wie bei der Platzwahl.
import { drawFootingFigure } from './footing-figure.js';
import { computeFooting } from './footing.js';
import { textWidth, segmentHitsBox, FIGURE_STYLES } from './figure.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone, activeLayers, emptyModel } from './model.js';
import { setLanguage, lang } from './i18n.js';
import { fixed } from '../shared/format.js';

const STYLES = ['hatch', 'simple', 'book', 'sepia', 'accent']; // Schraffur zuerst (Standard)
const WIDTHS = [322, 375, 700, 1100]; // 322 px: Skizzenbreite auf einem Handy mit 375 px
const BAD = /NaN|undefined|Infinity|\[object/;
const check = (ok, text) => ({ ok: Boolean(ok), text });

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

export function textsOf(svg) {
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
    return { text, cls, size, x, y, box };
  });
}

const polylines = (svg, cls) => [...svg.matchAll(new RegExp(`<polyline class="${cls}" points="([^"]+)"`, 'g'))]
  .map((m) => m[1].trim().split(/\s+/).map((pair) => pair.split(',').map(Number)));
const polygons = (svg, cls) => [...svg.matchAll(new RegExp(`<polygon class="${cls}" points="([^"]+)"`, 'g'))]
  .map((m) => m[1].trim().split(/\s+/).map((pair) => pair.split(',').map(Number)));
const segsOf = (pts) => pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], p[0], p[1]]);
const ringOf = (pts) => segsOf([...pts, pts[0]]);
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
    'Gelände': polylines(svg, 'gb-terrain').flatMap(segsOf),
    'Wasserlinie': polylines(svg, 'gb-water-line').flatMap(segsOf),
    'Auflast': [...linesOf(svg, /<g class="gb-load-arrow"><line([^>]*)>/g), ...linesOf(svg, /<line class="gb-load-line"([^>]*)>/g)],
    'Last V': linesOf(svg, /<g class="gb-ft-v"><line([^>]*)>/g),
    'Masslinie': linesOf(svg, /<line class="dim-line"([^>]*)>/g),
    'Fundament': polygons(svg, 'gb-concrete gb-ft-body').flatMap(ringOf),
    'Sohldruck': [...polygons(svg, 'gb-res gb-area gb-ft-pressure'), ...polygons(svg, 'gb-res gb-hatched gb-ft-pressure')].flatMap(ringOf),
    'Bruchkörper': polylines(svg, 'gb-ft-mech').flatMap(segsOf),
    'b′': linesOf(svg, /<line class="gb-ft-beff"([^>]*)>/g),
  };
}

// SVG ohne die Gruppe mit der Klasse cls (samt inneren Gruppen)
function withoutGroup(svg, cls) {
  const start = svg.indexOf(`<g class="${cls}">`);
  if (start < 0) return svg;
  const re = /<g[\s>]|<\/g>/g;
  re.lastIndex = start;
  let depth = 0;
  let m;
  while ((m = re.exec(svg))) {
    depth += m[0] === '</g>' ? -1 : 1;
    if (depth === 0) return svg.slice(0, start) + svg.slice(re.lastIndex);
  }
  return svg;
}

const overlap = (a, b, tol = 0.5) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > tol && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > tol;
const shrink = (b, d = 0.5) => ({ x0: b.x0 + d, y0: b.y0 + d, x1: b.x1 - d, y1: b.y1 - d });
const insideBox = (b, w, h, tol = 1) => b.x0 >= -tol && b.y0 >= -tol && b.x1 <= w + tol && b.y1 <= h + tol;
const ptIn = (p, w, h, tol = 1) => p[0] >= -tol && p[1] >= -tol && p[0] <= w + tol && p[1] <= h + tol;
const short = (t) => (t.length > 40 ? `${t.slice(0, 40)}…` : t);

// Alle Prüfungen eines Bildes; liefert die Fehler (leer = in Ordnung)
export function inspect(out, { needMech = false } = {}) {
  const errors = [];
  const { svg, frame } = out;
  if (!svg || !svg.startsWith('<svg') || !svg.endsWith('</svg>')) return [`kein SVG${frame && frame.error ? ` (${frame.error.message})` : ''}`];
  const W = frame.width;
  const Hh = frame.height;
  if (!svg.includes(`viewBox="0 0 ${W} ${Hh}"`)) errors.push('viewBox passt nicht zum Rahmen');
  if (!(Hh > 120 && Hh <= 1400)) errors.push(`Höhe ${Hh}`);
  if (BAD.test(svg)) errors.push(`ungültiger Wert: ${svg.match(BAD)[0]}`);
  if ((svg.match(/<g[\s>]/g) || []).length !== (svg.match(/<\/g>/g) || []).length) errors.push('Gruppen nicht ausgeglichen');
  if ((svg.match(/<text[\s>]/g) || []).length !== (svg.match(/<\/text>/g) || []).length) errors.push('Texte nicht ausgeglichen');
  if ((svg.match(/<tspan[\s>]/g) || []).length !== (svg.match(/<\/tspan>/g) || []).length) errors.push('tspan nicht ausgeglichen');
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  if (new Set(ids).size !== ids.length) errors.push('doppelte id');
  for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) if (!ids.includes(m[1])) errors.push(`url(#${m[1]}) fehlt`);

  // Fundament, Gelände, Masse im Bild
  const body = polygons(svg, 'gb-concrete gb-ft-body');
  if (body.length !== 1) errors.push('kein Fundament');
  for (const pts of body) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Fundament ragt aus dem Bild');
  if (!polylines(svg, 'gb-terrain').length) errors.push('kein Gelände');
  for (const pts of polylines(svg, 'gb-terrain')) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Gelände ragt aus dem Bild');
  for (const pts of polylines(svg, 'gb-water-line')) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Wasserlinie ragt aus dem Bild');
  const mech = polylines(svg, 'gb-ft-mech');
  if (needMech && !mech.length) errors.push('kein Bruchkörper');
  for (const pts of mech) if (!pts.every((p) => ptIn(p, W, Hh))) errors.push('Bruchkörper ragt aus dem Bild');
  const dimLines = linesOf(svg, /<line class="dim-[a-z-]+"([^>]*)>/g);
  if (!dimLines.length) errors.push('keine Masse');
  if (!dimLines.every((l) => ptIn([l[0], l[1]], W, Hh) && ptIn([l[2], l[3]], W, Hh))) errors.push('Masse ragen aus dem Bild');
  for (const l of linesOf(svg, /<g class="gb-ft-v"><line([^>]*)>/g)) if (!ptIn([l[0], l[1]], W, Hh) || !ptIn([l[2], l[3]], W, Hh)) errors.push('Last V ragt aus dem Bild');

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
  // Legende: frei von anderer Schrift und wichtigen Linien
  const legend = rectOf(svg, 'gb-ft-legend-box');
  if (legend) {
    if (!insideBox(legend, W, Hh)) errors.push('Legende ausserhalb');
    for (const t of texts) if (!t.cls.includes('gb-ft-legend-text') && overlap(legend, t.box)) errors.push(`Legende überdeckt „${short(t.text)}“`);
    for (const [name, segs] of Object.entries(hard)) if (segs.some((seg) => segmentHitsBox(seg, shrink(legend, 1)))) errors.push(`Legende auf ${name}`);
  }
  // Draufsicht: nicht über dem Schnitt
  const plan = frame.plan;
  if (plan) {
    if (!insideBox(plan, W, Hh)) errors.push('Draufsicht ausserhalb');
    // Linien des Schnitts (ohne die eigenen Masse der Draufsicht)
    const section = hardLines(withoutGroup(svg, 'gb-ft-plan-view'));
    for (const [name, segs] of Object.entries(section)) if (segs.some((seg) => segmentHitsBox(seg, shrink(plan, 1)))) errors.push(`Draufsicht auf ${name}`);
    if (legend && overlap(plan, legend)) errors.push('Draufsicht überdeckt die Legende');
  }
  return [...new Set(errors)];
}

const report = (errors) => (errors.length ? ` – ${errors.slice(0, 4).join('; ')}${errors.length > 4 ? ` (+${errors.length - 4})` : ''}` : '');
const allText = (out) => textsOf(out.svg).map((t) => t.text).join(' | ');

// ---------------------------------------------------------------- Modelle der Randfälle

const layer = (id, h, gamma, phi, c = 0, ME = null) => ({ id, side: 'active', h, gamma, phi, c, ME });
export function footingModel({ q = 0, gws = null, layers = null, ...footing } = {}) {
  const m = emptyModel();
  m.mode = 'footing';
  m.H = 5;
  m.q = q;
  m.gws = gws;
  m.layers = layers || [layer(0, 1, 18, 30, 0, 20), layer(1, 10, 20, 32.5, 0, 40)];
  Object.assign(m.footing, { shape: 'rect', b: 2, l: 3, t: 1, VG: 600, VQ: 200, eb: 0, el: 0, deltaR: 0, alpha: 0, beta: 0, zs: null }, footing);
  return sanitizeModel(m);
}
export const EDGE_CASES = [
  { name: 'Streifen mittig, ohne Setzung', model: () => footingModel({ shape: 'strip', b: 1.5, VG: 250, VQ: 50 }) },
  { name: 'Rechteck mittig mit Setzung', model: () => footingModel({ zs: 6 }) },
  { name: 'φ = 0 undrainiert', model: () => footingModel({ layers: [layer(0, 1.2, 18, 25, 0, 12), layer(1, 12, 18, 0, 35, 5)], t: 1.2, zs: 5 }) },
  { name: 'klaffende Fuge (e_b > b/6)', model: () => footingModel({ shape: 'strip', b: 2, eb: 0.55, VG: 300, VQ: 0 }) },
  { name: 'β = 20° und α = 10°, Lastneigung', model: () => footingModel({ shape: 'strip', b: 2, t: 1.2, beta: 20, alpha: 10, deltaR: 12, eb: 0.2, q: 10 }) },
  { name: 'GWS über der Sohle', model: () => footingModel({ gws: 0.5, t: 1.5, q: 5 }) },
  { name: 'GWS an der Sohle', model: () => footingModel({ gws: 1, t: 1 }) },
  { name: 'GWS unter der Sohle', model: () => footingModel({ gws: 2.2, t: 1, zs: 4 }) },
  { name: 'GWS tief unter dem Ausschnitt', model: () => footingModel({ gws: 40, t: 1 }) },
  { name: 'ohne Last', model: () => footingModel({ VG: 0, VQ: 0 }) },
  { name: 'Resultierende ausserhalb (ft.ok false)', model: () => footingModel({ eb: 1.2 }) },
  { name: 'zweiachsig ausserhalb des Kerns', model: () => footingModel({ eb: 0.35, el: 0.5, zs: 5 }) },
  { name: 't = 0, tiefe Einflusstiefe', model: () => footingModel({ t: 0, b: 1, l: 1.2, zs: 25 }) },
  { name: 'langes Rechteck l/b = 8, Ausmitte in l', model: () => footingModel({ b: 1.5, l: 12, el: 1, zs: 4 }) },
  { name: 'steiler Sand φ = 42°, viel Platz rechts', model: () => footingModel({ shape: 'strip', layers: [layer(0, 20, 20, 42, 0, 80)], b: 1, t: 0.5 }) },
  { name: 'Ausmitte nur in l, klaffende Fuge in l', model: () => footingModel({ b: 2, l: 3, el: 0.8, VG: 600, VQ: 0, zs: 4 }) },
  { name: 'zweiachsig im Kern', model: () => footingModel({ b: 2.4, l: 3.2, eb: 0.2, el: 0.15, VG: 1400, VQ: 300 }) },
];

// ---------------------------------------------------------------- Tests

export async function testGroups() {
  const groups = [];

  // ------------------------------------------------------------ Beispiele
  {
    const checks = [];
    const examples = EXAMPLES.filter((e) => e.model && e.model.mode === 'footing');
    checks.push(check(examples.length >= 3, `${examples.length} Beispiele des Fundaments`));
    for (const ex of examples) {
      const model = sanitizeModel(clone(ex.model));
      const ft = computeFooting(model);
      const colorOf = colorOfFor(model);
      checks.push(check(ft.ok && ft.mechanism, `${ex.id}: Rechenkern rechnet (Bruchkörper vorhanden)`));
      for (const style of STYLES) {
        for (const width of WIDTHS) {
          const out = drawFootingFigure(model, ft, { width, decimals: 2, colorOf, style });
          const errors = inspect(out, { needMech: true });
          checks.push(check(!errors.length, `${ex.id}, ${style}, ${width} px: Bild vollständig, Schrift frei${report(errors)}`));
        }
      }
      // Zahlen = Rechenkern (zwei und drei Nachkommastellen)
      for (const d of [2, 3]) {
        const out = drawFootingFigure(model, ft, { width: 700, decimals: d, colorOf, style: 'hatch' });
        const all = allText(out);
        const want = [`σf = ${fixed(ft.sigmaF, d)} kN/m²`, `RN,d = ${fixed(ft.R, d)}`, `b = ${fixed(ft.dims.b, 2)}`, `t = ${fixed(ft.dims.t, 2)}`];
        if (ft.verdict) want.push(`EN,d = ${fixed(ft.verdict.E, d)}`, `η = ${fixed(ft.verdict.eta, d)}`);
        if (ft.settlement) want.push(`s = ${fixed(ft.settlement.sCm, d)} cm`, `zs = ${fixed(ft.settlement.zs, 2)}`);
        if (ft.dims.eb > 0) want.push(`eb = ${fixed(ft.dims.eb, 2)}`, `b′ = ${fixed(ft.dims.bEff, 2)}`);
        const dirB = ft.pressure && ft.pressure.dirs.find((x) => x.dir === 'b');
        if (dirB) want.push(`σ₁ = ${fixed(dirB.sigma1, d)}`, `σ₂ = ${fixed(dirB.sigma2, d)}`);
        else if (ft.pressure) want.push(`σ = ${fixed(ft.pressure.sigma, d)}`);
        const missing = want.filter((w) => !all.includes(w));
        checks.push(check(!missing.length, `${ex.id}, ${d} Stellen: Zahlen wie im Rechenkern (σ_f, R, E, η, s, b, t, e_b, b′, σ)${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`));
      }
      // Inhalt: Bruchkörper, Sohldruck, b′, Schichten, Draufsicht beim Rechteck
      {
        const out = drawFootingFigure(model, ft, { width: 1100, decimals: 2, colorOf, style: 'hatch' });
        const all = allText(out);
        const rect = !ft.strip;
        checks.push(check(/class="gb-ft-mech"/.test(out.svg) && /gb-ft-pressure/.test(out.svg) && /class="gb-ft-v"/.test(out.svg) && all.includes('γ = '),
          `${ex.id}: Bruchkörper, Sohldruckfigur, Last V und Schichtangaben`));
        checks.push(check(rect === /gb-ft-plan-view/.test(out.svg) && rect === !!out.frame.plan && (!rect || all.includes('Draufsicht')),
          `${ex.id}: Draufsicht ${rect ? 'beim Rechteck vorhanden' : 'fehlt beim Streifen'}`));
        if (rect && ft.settlement) checks.push(check(/gb-ft-plan-k"/.test(out.svg) && textsOf(out.svg).some((t) => t.text === 'K'), `${ex.id}: Punkt K in der Draufsicht`));
        if (ft.dims.eb > 0) checks.push(check(/class="gb-ft-beff"/.test(out.svg) && /gb-ft-plan-eff/.test(out.svg), `${ex.id}: b′ auf der Sohle und b′ × l′ getönt`));
      }
      // Druck
      for (const style of ['hatch', 'simple']) {
        const out = drawFootingFigure(model, ft, { width: 700, decimals: 2, colorOf, style, print: true });
        const errors = inspect(out, { needMech: true });
        checks.push(check(!errors.length && /class="[^"]*\bprint\b/.test(out.svg) && !/paint-order/.test(out.svg), `${ex.id}, ${style}, Druck: Klasse print, Schrift auf Schildern ohne Saum${report(errors)}`));
      }
      // Englisch
      withLanguage('en', () => {
        for (const style of ['hatch', 'simple']) {
          for (const width of [322, 1100]) {
            const out = drawFootingFigure(model, ft, { width, decimals: 2, colorOf, style });
            const all = allText(out);
            const german = all.match(/[äöüÄÖÜß]|GWS|Draufsicht|Masse\b|\bund\b|\bunter\b|klaffend|Höchstlast/);
            const errors = inspect(out, { needMech: true });
            checks.push(check(!german && !errors.length && /lengths/.test(all), `${ex.id}, ${style}, ${width} px, Englisch: ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}${report(errors)}`));
          }
        }
      });
      // Eigene Lösung prüfen: ohne Ergebnisse
      {
        const out = drawFootingFigure(model, ft, { width: 700, decimals: 2, colorOf, style: 'hatch', cover: true });
        const errors = inspect(out);
        const clean = !/gb-ft-mech|gb-ft-pressure|gb-ft-beff|gb-ft-legend|gb-ft-plan-eff|gb-ft-plan-k"/.test(out.svg) && !/σf|RN,d|EN,d|η =/.test(allText(out));
        checks.push(check(clean && /class="[^"]*gb-cover/.test(out.svg) && !errors.length, `${ex.id}, cover: Fundament, Boden und Last ohne Ergebnisse${report(errors)}`));
      }
    }
    groups.push({ title: 'Skizze des Fundaments: Beispiele (Stile, Breiten, Zahlen, Druck, Englisch, cover)', checks });
  }

  // ------------------------------------------------------------ Randfälle
  {
    const checks = [];
    for (const c of EDGE_CASES) {
      const model = c.model();
      const ft = computeFooting(model);
      const colorOf = colorOfFor(model);
      for (const style of ['hatch', 'simple', 'book']) {
        for (const width of [322, 700, 1100]) {
          const out = drawFootingFigure(model, ft, { width, decimals: 2, colorOf, style });
          const errors = inspect(out, { needMech: !!(ft.ok && ft.mechanism) });
          checks.push(check(!errors.length, `${c.name}, ${style}, ${width} px: Bild vollständig, Schrift frei${report(errors)}`));
        }
      }
    }
    const run = (i, view = {}) => {
      const model = EDGE_CASES[i].model();
      const ft = computeFooting(model);
      return { model, ft, out: drawFootingFigure(model, ft, { width: 700, decimals: 2, style: 'hatch', ...view }) };
    };
    // Streifen: keine Draufsicht, Einheit kN/m
    {
      const { out } = run(0);
      checks.push(check(!/gb-ft-plan-view/.test(out.svg) && /kN\/m(?!²)/.test(allText(out)) && !/zs =/.test(allText(out)), 'Streifen: keine Draufsicht, Lasten in kN/m, ohne Setzung kein z_s'));
    }
    // φ = 0: Bruchkörper aus Kreisbogen, Ton-Signatur
    {
      const { out, ft } = run(2);
      checks.push(check(ft.ok && /class="gb-ft-mech"/.test(out.svg) && /gbft-a[^"]*-clay/.test(out.svg), 'φ = 0: Bruchkörper gezeichnet, Ton mit waagrechten Strichen'));
    }
    // klaffende Fuge: Dreieck, Fuge markiert, σ₁ = Rechenkern
    {
      const { out, ft } = run(3);
      const dirB = ft.pressure.dirs[0];
      const tri = polygons(out.svg, 'gb-res gb-hatched gb-ft-pressure');
      const all = allText(out);
      checks.push(check(dirB.gaping && tri.length === 1 && tri[0].length === 3 && /gb-ft-gap/.test(out.svg) && all.includes(`σ₁ = ${fixed(dirB.sigma1, 2)}`) && /klaffende Fuge/.test(all),
        'klaffende Fuge: Dreieck, Fuge markiert, σ₁ wie im Rechenkern'));
      const toX = out.frame.toX;
      checks.push(check(Math.abs(tri[0][0][0] - toX(ft.dims.b - dirB.contact)) < 1, 'klaffende Fuge: Druck nur auf 3a von der rechten Kante'));
    }
    // β, α, δ_R: Winkel beschriftet, Sohle geneigt, Bruchkörper unter dem Gelände
    {
      const { out } = run(4);
      const all = textsOf(out.svg).map((t) => t.text).join(' | ') + (out.svg.match(/gb-ft-legend[^]*$/) || [''])[0];
      checks.push(check(/β = 20°/.test(all) && /α = 10°/.test(all) && /δR = 12°/.test(all), 'β, α und δ_R beschriftet (Skizze oder Legende)'));
      const body = polygons(out.svg, 'gb-concrete gb-ft-body')[0];
      checks.push(check(body && body[0][1] > body[1][1] + 2, 'α > 0: Sohle steigt zur rechten Kante an'));
      const terrain = polylines(out.svg, 'gb-terrain');
      const right = terrain.find((pts) => pts[0][0] > body[1][0] - 1);
      checks.push(check(right && right[1][1] > right[0][1] + 5, 'β > 0: Vorgelände fällt rechts ab'));
      const v = linesOf(out.svg, /<g class="gb-ft-v"><line([^>]*)>/g)[0];
      checks.push(check(v && v[2] > v[0] + 2 && v[3] > v[1], 'δ_R > 0: Last V zeigt nach rechts unten'));
      // Bruchkörper unter dem Gelände: jeder Punkt unter der Geländelinie rechts
      const gy = (x) => right[0][1] + ((x - right[0][0]) * (right[1][1] - right[0][1])) / (right[1][0] - right[0][0]);
      const mech = polylines(out.svg, 'gb-ft-mech').flat();
      checks.push(check(mech.length && mech.every((p) => p[0] < right[0][0] || p[1] >= gy(p[0]) - 1.5), 'Bruchkörper über dem Vorgelände abgeschnitten'));
    }
    // GWS über, an und unter der Sohle; tief unter dem Ausschnitt als Hinweis
    {
      const above = run(5).out;
      const lines = polylines(above.svg, 'gb-water-line');
      const f = above.frame.footing;
      checks.push(check(lines.length >= 2 && lines.every((pts) => pts.every((p) => p[0] <= f.x0 + 0.6 || p[0] >= f.x1 - 0.6)) && /gb-water-mark/.test(above.svg), 'GWS über der Sohle: Linie links und rechts, nicht durch das Fundament, mit ▽'));
      const at = run(6).out;
      checks.push(check(polylines(at.svg, 'gb-water-line').length >= 1 && !inspect(at).length, 'GWS an der Sohle: Linie neben dem Fundament'));
      const belowSole = run(7).out;
      const one = polylines(belowSole.svg, 'gb-water-line');
      checks.push(check(one.length === 1 && one[0][0][0] < belowSole.frame.footing.x0 && one[0][one[0].length - 1][0] > belowSole.frame.footing.x1, 'GWS unter der Sohle: eine Linie unter dem Fundament durch'));
      const deep = run(8).out;
      checks.push(check(!/gb-water-line/.test(deep.svg) && /unter dem Ausschnitt/.test(allText(deep)), 'GWS tief: keine Linie, Hinweis unter dem Ausschnitt'));
    }
    // ohne Last: kein Pfeil, keine Sohldruckfigur, R in der Legende
    {
      const { out, ft } = run(9);
      const all = allText(out);
      checks.push(check(!/gb-ft-v"/.test(out.svg) && !/gb-ft-pressure/.test(out.svg) && all.includes(`RN,d = ${fixed(ft.R, 2)}`) && !/EN,d/.test(all) && /Höchstlast/.test(all), 'ohne Last: kein Pfeil, keine Sohldruckfigur, R_N,d (Höchstlast) ohne E_N,d'));
    }
    // ft.ok false: Fundament, Boden und Last ohne Ergebnisse
    {
      const { out, ft } = run(10);
      checks.push(check(!ft.ok && out.svg && /gb-ft-body/.test(out.svg) && /gb-ft-v"/.test(out.svg) && !/gb-ft-mech|gb-ft-pressure|gb-ft-legend|gb-ft-beff/.test(out.svg) && !inspect(out).length,
        'ft.ok false (Resultierende ausserhalb): Fundament, Boden und Last ohne Ergebnisse'));
    }
    // zweiachsig ausserhalb des Kerns: keine Werte als Maximum, Hinweis
    {
      const { out, ft } = run(11);
      const all = allText(out);
      checks.push(check(ft.pressure.biaxial && !ft.pressure.biaxial.inCore && !/σ₁|σ₂|σ =|σmax/.test(all.replace(/σf = /, '')) && /Eckpressung nicht gerechnet/.test(all), 'zweiachsig ausserhalb des Kerns: keine Randpressung beschriftet, Hinweis'));
    }
    // Ausmitte in l (Prüfrunde 10.12.2026): klafft die Fuge in l, keine Figur im Schnitt b, Hinweis; im Kern zeigt
    // die Figur den Schnitt durch die Mitte, mit Hinweis auf die Eckwerte der Karte
    {
      const gap = run(15);
      const gapText = allText(gap.out);
      const core = run(16);
      const coreText = allText(core.out);
      checks.push(check(gap.ft.ok && !/gb-ft-pressure/.test(gap.out.svg) && !/σ = 100/.test(gapText) && /klaffende Fuge in Richtung l/.test(gapText)
        && core.ft.ok && /gb-ft-pressure/.test(core.out.svg) && /Schnitt durch die Mitte/.test(coreText),
      'Ausmitte in l: mit klaffender Fuge keine Figur „σ = …“ im Schnitt b; im Kern Schnitt durch die Mitte mit Hinweis'));
    }
    // tiefe Einflusstiefe: Mass offen am unteren Rand
    {
      const { out } = run(12);
      checks.push(check(out.frame.zsCut && /gb-ft-zs-break/.test(out.svg) && allText(out).includes('zs = 25.00') && out.frame.height < 800, 'z_s = 25 m bei b = 1 m: Mass offen am unteren Rand, Bild bleibt klein'));
    }
    // langes Rechteck: Draufsicht gekürzt mit Bruchlinie, l′
    {
      const { out } = run(13);
      checks.push(check(/gb-ft-plan-break/.test(out.svg) && allText(out).includes('l = 12.00') && allText(out).includes('l′ = 10.00'), 'l/b = 8: Draufsicht mit Bruchlinie, l und l′ vermasst'));
    }
    // Spalte rechts (Draufsicht, Legende): keine Schrift des Schnitts ragt hinein (GWS-Name traf das Mass l), der
    // Titel „Draufsicht“ und das Mass b′ darunter berühren sich nicht; b′, l′ und σ₁ kursiv wie b, l und σ
    {
      const ex = EXAMPLES.find((x) => x.id === 'fundament-einzel-ausmitte');
      const cases = [{ VG: 0, VQ: 0 }, {}, { b: 12, l: 14, t: 1, eb: 0.5 }, { b: 1, l: 6, el: 0.5, eb: 0.1 }, { zs: null }];
      const bad = [];
      for (const patch of cases) {
        for (const width of [660, 808, 1100]) {
          const model = clone(ex.model);
          Object.assign(model.footing, patch);
          const out = drawFootingFigure(model, computeFooting(model), { width, decimals: 2, style: 'hatch', colorOf: colorOfFor(model) });
          const texts = textsOf(out.svg);
          const plan = out.frame.plan;
          const tag = `${JSON.stringify(patch)} ${width} px`;
          if (!plan) {
            bad.push(`${tag}: keine Draufsicht`);
            continue;
          }
          const hits = (a, b, gap = 0) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
          const column = texts.filter((t) => t.box.x0 >= plan.x0 - 8);
          for (const t of texts) {
            if (column.includes(t) || /gb-foot/.test(t.cls)) continue;
            // Hinweise und Schichten unter dem Schnitt dürfen unter der Spalte durchlaufen, aber nichts treffen
            const below = /gb-ft-note|gb-ft-layer-text/.test(t.cls) && t.box.y0 > plan.y1;
            if (!below && t.box.x1 > plan.x0 - 6) bad.push(`${tag}: „${t.text}“ ragt in die Spalte`);
            const hit = column.find((c) => hits(t.box, c.box, 1));
            if (hit) bad.push(`${tag}: „${t.text}“ auf „${hit.text}“`);
          }
          const title = texts.find((t) => /gb-ft-plan-title/.test(t.cls));
          const beff = column.find((t) => t.text.startsWith('b′ = '));
          if (!title) bad.push(`${tag}: Titel der Draufsicht fehlt`);
          else if (beff && hits(title.box, beff.box, 2)) bad.push(`${tag}: Titel der Draufsicht auf b′`);
        }
      }
      checks.push(check(!bad.length, `Draufsicht daneben: Schrift des Schnitts bleibt aus der Spalte, Titel frei vom Mass b′${report(bad)}`));
      const model = clone(ex.model);
      model.footing.el = 0.2;
      const ft = computeFooting(model);
      const it = (ch) => `<tspan font-style="italic">${ch}</tspan>`;
      const hatch = drawFootingFigure(model, ft, { width: 808, decimals: 2, style: 'hatch' }).svg;
      const simple = drawFootingFigure(model, ft, { width: 808, decimals: 2, style: 'simple' }).svg;
      const strip = clone(EXAMPLES.find((x) => x.id === 'fundament-streifen-kies').model);
      strip.footing.eb = 0.1;
      const stripSvg = drawFootingFigure(strip, computeFooting(strip), { width: 808, decimals: 2, style: 'book' }).svg;
      checks.push(check(hatch.includes(`${it('b')}′ = `) && hatch.includes(`${it('l')}′ = `) && hatch.includes(`${it('b')} = `) && stripSvg.includes(`${it('σ')}₁ = `) && stripSvg.includes(`${it('σ')}₂ = `)
        && !/font-style="italic"/.test(simple), 'Formelzeichen mit Strich oder Ziffernindex kursiv wie die übrigen (b′, l′, σ₁, σ₂); Stil Einfach ohne Kursive'));
    }
    // Stile, Muster-IDs, Klassen
    {
      const model = EDGE_CASES[1].model();
      const ft = computeFooting(model);
      for (const style of STYLES) {
        const out = drawFootingFigure(model, ft, { width: 700, decimals: 2, style });
        const tb = style !== 'simple';
        checks.push(check(tb ? out.svg.includes(`gb-style-${style}`) && out.svg.includes('gb-textbook') && /<pattern id="gbft-/.test(out.svg) : !/gb-textbook/.test(out.svg) && /gb-sl-layer/.test(out.svg), `Stil ${style}: Klassen${tb ? ' und Bodensignatur als Muster' : ' und Schichtfarben'}`));
      }
      const a = drawFootingFigure(model, ft, { width: 700, decimals: 2, style: 'hatch' }).svg;
      const b = drawFootingFigure(model, ft, { width: 700, decimals: 2, style: 'hatch', print: true }).svg;
      const c = drawFootingFigure(model, ft, { width: 700, decimals: 2, style: 'hatch', uid: 'x2' }).svg;
      const ids = (svg) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      checks.push(check(ids(a).length && !ids(a).some((id) => ids(b).includes(id) || ids(c).includes(id)), 'Muster-IDs: Bildschirm, Druck und view.uid getrennt (mehrere Bilder auf einer Seite)'));
      checks.push(check(FIGURE_STYLES.every((s) => STYLES.includes(s)), `alle Stile der Skizze geprüft (${FIGURE_STYLES.join(', ')})`));
    }
    // leer und kaputt
    {
      const model = EDGE_CASES[1].model();
      const ft = computeFooting(model);
      const empty = [null, undefined, {}, { dims: null }, { ok: false, errors: [{ code: 'ftNoLayer' }], dims: null }, { ...ft, dims: { b: -1, t: 1 } }];
      checks.push(check(empty.every((x) => drawFootingFigure(model, x, { width: 700 }).svg === ''), 'ohne gültige ft.dims: svg leer'));
      const noModel = drawFootingFigure(null, ft, null);
      checks.push(check(noModel.svg === '', 'model null: svg leer (Eingaben fehlen)'));
      const broken = { ...ft, mechanism: { points: [{ x: NaN, y: 0 }, { x: 1, y: 'a' }] }, pressure: { sigma: 'x' }, settlement: { sCm: NaN } };
      const out = drawFootingFigure(model, broken, { width: 700, style: 'hatch' });
      checks.push(check(out.svg && !BAD.test(out.svg) && !/gb-ft-mech"|gb-ft-pressure/.test(out.svg), 'kaputte Teilergebnisse: Bild ohne Bruchkörper und Sohldruck, kein NaN'));
      const thin = drawFootingFigure(model, ft, { width: 240, decimals: 2, style: 'hatch' });
      const wide = drawFootingFigure(model, ft, { width: 2400, decimals: 2, style: 'simple' });
      const e1 = inspect(thin, { needMech: true });
      const e2 = inspect(wide, { needMech: true });
      checks.push(check(!e1.length && !e2.length, `Grenzbreiten 240 und 2400 px vollständig${report([...e1, ...e2])}`));
    }
    groups.push({ title: 'Skizze des Fundaments: Randfälle (Streifen, φ = 0, klaffende Fuge, β, α, GWS, ohne Last, ft.ok false)', checks });
  }
  // ------------------------------------------------------------ freie Höhe auf grossen Bildschirmen (10.12.2026)
  {
    const checks = [];
    const ex = EXAMPLES.find((e) => e.id === 'fundament-einzel-ausmitte');
    const model = sanitizeModel(clone(ex.model));
    const ft = computeFooting(model);
    const colorOf = colorOfFor(model);
    const view = { width: 1600, decimals: 2, colorOf, style: 'hatch' };
    const base = drawFootingFigure(model, ft, view);
    const small = drawFootingFigure(model, ft, { ...view, height: 700 });
    const tall = drawFootingFigure(model, ft, { ...view, height: 900 });
    const print = drawFootingFigure(model, ft, { ...view, width: 700, print: true });
    const printTall = drawFootingFigure(model, ft, { ...view, width: 700, print: true, height: 1300 });
    const errors = inspect(tall, { needMech: true });
    checks.push(check(small.svg === base.svg, 'ohne oder mit wenig freier Höhe (≤ 760 px) genau wie bisher'));
    checks.push(check(tall.frame.height > base.frame.height * 1.2 && tall.frame.height <= 900 + 2 && !errors.length,
      `900 px frei: Skizze höher, höchstens so hoch wie der Platz (${base.frame.height} → ${tall.frame.height} px), Bild vollständig, Schrift frei${report(errors)}`));
    checks.push(check(printTall.svg === print.svg, 'Druck: freie Höhe ohne Wirkung'));
    groups.push({ title: 'Skizze des Fundaments: freie Fensterhöhe (view.height) auf grossen Bildschirmen', checks });
  }
  return groups;
}
