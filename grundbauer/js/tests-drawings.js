// Tests: Skizzen im Lösungsweg und in der Eingabe (Prüfrunde 26-12, zweiter Durchgang): Was im Bild steht, ist
// angeschrieben, liegt frei und gehört zum Schritt. Läuft ohne DOM.
import { EXAMPLES } from './examples.js';
import { compute, exampleModel } from './app.js';
import { sanitizeModel, clone } from './model.js';
import { renderSolution } from './solution.js';
import * as earth from './earth-pressure.js';
import * as sheet from './sheet-pile.js';
import * as wall from './retaining-wall.js';
import { keepProducts } from './solution-base.js';
import { parts, shown, boxOf, crosses, num } from './tests-sketch-fit.js';
import { drawFigure } from './figure.js';
import './solution-sheet.js';
import './solution-wall.js';

const MODULES = { earth, sheet, wall };
const check = (ok, text) => ({ ok: Boolean(ok), text });
const plain = (s) => String(s).replace(/<tspan font-size[^>]*>/g, '_').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

export const example = (id, change = null) => {
  const model = clone(exampleModel(EXAMPLES.find((e) => e.id === id)));
  if (change) change(model);
  return sanitizeModel(model);
};
// Zusatzangaben (sk-detail) erscheinen erst beim Darüberfahren: hier weg
function visible(svg) {
  let out = '';
  let depth = 0;
  for (const part of svg.split(/(<g\b[^>]*>|<\/g>)/)) {
    const opens = part.startsWith('<g');
    if (opens && (depth || part.includes('sk-detail'))) depth++;
    if (!depth) out += part;
    if (depth && part === '</g>') depth--;
  }
  return out;
}
// Skizzen eines Lösungswegs: [{ kind, svg, note (Zeile unter dem Bild), texts }]
export function figuresOf(model, mode = 'exam', style = 'hatch') {
  const run = compute(model, MODULES);
  const html = renderSolution(model, run.ep, { sheetPile: run.sheet, wall: run.wall }, { mode, decimals: 2, sketch: { style } });
  return [...html.matchAll(/<figure class="sol-sk"[^>]*data-sk="([^"]+)"[^>]*>([\s\S]*?)<\/figure>/g)].map(([, kind, inner]) => {
    const svg = inner.slice(0, inner.indexOf('</svg>') + 6);
    const shown = visible(svg);
    return { kind, svg, note: plain((inner.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/) || [])[1] || ''),
      texts: [...shown.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => plain(m[1])) };
  });
}

// ---------- Erddruck: Wasserdruck, Kohäsion, Krafteck
function earthGroup() {
  const checks = [];
  const figs = figuresOf(example('kohaesion-gws'));
  const water = figs.find((f) => f.kind === 'water');
  const soils = new Set([...water.svg.matchAll(/--gb-layer-(\d)/g)].map((m) => m[1]));
  checks.push(check(soils.has('1') && soils.has('2'), `Wasserdruck: jede Schicht mit ihrer Farbe (Schicht ${[...soils].join(', ')})`));
  checks.push(check(water.texts.some((t) => /^z_w = 5\.17$/.test(t)), 'Wasserdruck: die Tiefe z_w steht im Bild, nicht erst beim Darüberfahren'));
  const layers = figs.filter((f) => f.kind === 'layer');
  const cohesive = layers.filter((f) => f.svg.includes('data-sk="ec"'));
  checks.push(check(cohesive.length === 2 && cohesive.every((f) => /Gestrichelt: ohne Kohäsion, gepunktet: Mindesterddruck, dicker Strich unten: Anteil der Kohäsion$/.test(f.note)), `Schicht mit Kohäsion: Die Zeile unter dem Bild erklärt die Hilfslinien („${(cohesive[0] || {}).note}“)`));
  checks.push(check(layers.filter((f) => !cohesive.includes(f)).every((f) => !/estrichelt/.test(f.note)), 'Schicht ohne Kohäsion: keine solche Zeile'));
  const polygon = figs.find((f) => f.kind === 'polygon');
  checks.push(check(polygon.texts.some((t) => t.startsWith('E_a,ges = ')) && !polygon.texts.some((t) => t.startsWith('E_a = ')), 'Krafteck mit Wasser: Die Resultierende samt Wasser heisst E_a,ges'));
  const dry = figuresOf(example('wandneigung-gelaende')).find((f) => f.kind === 'polygon');
  checks.push(check(dry && dry.texts.some((t) => t.startsWith('E_a = ')), 'Krafteck ohne Wasser: E_a'));
  // Geneigte Wand mit Wasser (26.12.2026): W drückt rechtwinklig auf die Wand, W_v = W · tan(−α) steht im Krafteck
  const value = (texts, sign) => { const t = texts.find((x) => x.startsWith(`${sign} = `)); return t ? Number(t.slice(sign.length + 3).replace('−', '-').replace(/ kN\/m$/, '')) : NaN; };
  for (const [alpha, name] of [[-10, 'nach hinten geneigt'], [12, 'nach vorn geneigt']]) {
    const f = figuresOf(example('wandneigung-gelaende', (m) => { m.alpha = alpha; m.beta = 0; m.gws = 2; })).find((x) => x.kind === 'polygon');
    const [Eav, Wv, all, W] = ['E_av', 'W_v', 'E_av,ges', 'W'].map((sign) => value(f.texts, sign));
    checks.push(check(W > 0 && Math.abs(Wv - W * Math.tan((-alpha * Math.PI) / 180)) < 0.011 && Math.abs(Eav + Wv - all) < 0.011,
      `Krafteck, Wand ${name} (α = ${alpha}°): W_v = W · tan(−α) = ${Wv}, E_av,ges = ${Eav} + (${Wv}) = ${all}`));
    const Eh = value(f.texts, 'E_ah,ges');
    checks.push(check(Math.abs(Math.hypot(Eh, all) - value(f.texts, 'E_a,ges')) < 0.011, `Krafteck, α = ${alpha}°: E_a,ges = √(E_ah,ges² + E_av,ges²)`));
  }
  const upright = figuresOf(example('kohaesion-gws')).find((f) => f.kind === 'polygon');
  checks.push(check(!upright.texts.some((t) => t.startsWith('W_v') || t.startsWith('E_av,ges')), 'Krafteck, senkrechte Wand: kein W_v, kein E_av,ges'));
  return { title: 'Skizzen Erddruck: Schichten, Hilfslinien, Zeichen', checks };
}

// ---------- Stützmauer: Zahlen liegen frei, beim Gleiten stehen die Werte des Nachweises
const WALLS = ['stuetzmauer', 'stuetzmauer-sohle-nocke', 'stuetzmauer-boeschung'];
const lineEnds = (l) => ['x1', 'y1', 'x2', 'y2'].map((n) => num(l.attrs, n));
function wallGroup() {
  const checks = [];
  for (const id of WALLS) {
    const figs = figuresOf(example(id));
    const struck = figs.filter((f) => ['bodies', 'weight', 'soilLoad'].includes(f.kind)).flatMap((f) => {
      const guides = parts(f.svg).filter((l) => l.tag === 'line' && !l.detail && /dim-ext/.test(l.attrs));
      return shown(f.svg).filter((l) => /^[xa]\S* = /.test(l.text) && guides.some((g) => crosses(boxOf(l), ...lineEnds(g)))).map((l) => `${f.kind}: ${l.text}`);
    });
    checks.push(check(!struck.length, `${id}: keine Hilfslinie läuft durch die Zahl eines Masses${struck.length ? ` – ${struck.join(', ')}` : ''}`));
    const slide = figs.find((f) => f.kind === 'sliding');
    checks.push(check(slide.texts.some((x) => /^[NV]_d = /.test(x)) && !slide.texts.some((x) => /^[NV] = /.test(x)), `${id}: Gleiten zeigt die Last des Nachweises (N_d bzw. V_d), nicht N`));
    const plane = parts(slide.svg).filter((l) => l.tag === 'line' && !l.detail && num(l.attrs, 'x1') === num(l.attrs, 'x2') && /stroke-dasharray/.test(l.attrs));
    checks.push(check(!shown(slide.svg).some((l) => /^[NV]_?d = /.test(l.text) && plane.some((p) => crosses(boxOf(l), ...lineEnds(p)))), `${id}: Gleiten – die Ebene läuft nicht durch die Zahl der Last`));
    checks.push(check(/In H_?d ist 0\.7 · E_?ph schon abgezogen/.test(slide.note), `${id}: Gleiten sagt, dass der Erdwiderstand in H_d steckt – „${slide.note}“`));
  }
  // Kippachse nicht an der Zehe: zwei Masslinien untereinander. Keine läuft durch eine Zahl (24.12.2026: „1.601“ stand auf der
  // Linie von a_Mauer), und der Name der Achse steht frei darunter
  for (const id of WALLS) {
    for (const axis of ['toeL', 'wallL', 'heelR']) {
      const m = sanitizeModel({ ...clone(example(id)), wall: { ...clone(example(id).wall), axis } });
      for (const f of figuresOf(m).filter((x) => ['weight', 'soilLoad'].includes(x.kind))) {
        const numbers = shown(f.svg).filter((l) => /^[xa]\S* = /.test(l.text));
        const rows = parts(f.svg).filter((l) => l.tag === 'line' && !l.detail && /class="dim-line/.test(l.attrs));
        const names = shown(f.svg).filter((l) => l.text === 'Kippachse');
        const near = (b) => ({ ...b, y1: b.y1 - 2, y2: b.y2 + 2 });
        const hits = numbers.filter((l) => rows.some((r) => crosses(near(boxOf(l)), ...lineEnds(r))) || names.some((n) => { const [p, q] = [boxOf(l), boxOf(n)]; return p.x1 < q.x2 && q.x1 < p.x2 && p.y1 < q.y2 && q.y1 < p.y2; }));
        checks.push(check(numbers.length === (axis === 'toeL' ? 1 : 2) && !hits.length, `${id}, Kippachse ${axis}, ${f.kind}: ${numbers.map((l) => l.text).join(', ')} liegen frei${hits.length ? ` – nicht ${hits.map((l) => l.text).join(', ')}` : ''}`));
      }
    }
  }
  const pushed = figuresOf(sanitizeModel({ ...clone(example('stuetzmauer')), pSole: 80 })).find((f) => f.kind === 'sliding');
  checks.push(check(pushed.texts.some((x) => /^H_?dst = /.test(x)) && !/H_?d(?!st)/.test(pushed.note), `Gleiten ohne treibende Kraft: Das Bild zeigt H_dst, der Satz zu H_d fehlt – „${pushed.note}“`));
  const figs = figuresOf(example('stuetzmauer'));
  const total = figs.filter((f) => f.kind === 'total').map((f) => ({ f, l: shown(f.svg).find((l) => /^E_?ph = /.test(l.text)) })).find((x) => x.l);
  const area = [...total.f.svg.matchAll(/<polygon[^>]*points="([^"]+)"/g)].map((m) => m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number)));
  const hit = area.some((pts) => pts.some((p, i) => crosses(boxOf(total.l), ...p, ...pts[(i + 1) % pts.length])));
  checks.push(check(!hit, 'Erdwiderstand gesamt: „E_ph = …“ steht neben der Druckfläche, keine Kante läuft hindurch'));
  const marks = parts(figs.find((f) => f.kind === 'base').svg).filter((p) => p.id === 'e' && p.tag === 'line').map(lineEnds);
  checks.push(check(marks.length === 2 && marks[0][2] < marks[1][2], 'Sohldruck: Eine sehr kleine Ausmitte e hat Pfeile von aussen, keine Striche aufeinander'));
  const deep = figuresOf(example('stuetzmauer-sohle-nocke')).find((f) => f.kind === 'deepSliding');
  checks.push(check(/T_?d ist negativ/.test(deep.note), `Tiefere Fuge: Der Satz zum negativen T_d steht unter dem Bild – „${deep.note}“`));
  checks.push(check(!/T_?d ist negativ/.test(figs.find((f) => f.kind === 'sliding').note), 'Gleiten ohne geneigte Fuge: kein Satz zu T_d'));
  return { title: 'Skizzen Stützmauer: Zahlen frei, Werte des Nachweises', checks };
}

// ---------- mehrfach verankerte Wand: Hauptskizze und Schrittskizzen
const LAYER = (id, h, gamma, phi, c = 0) => ({ id, side: 'active', h, gamma, phi, c, ME: null });
const deepPit = (m) => { // 5 Anker, 8 Schichten
  Object.assign(m, { H: 14, T: 6, gws: 7, layers: [[1.5, 19, 30], [2, 20, 27.5, 5], [1.5, 20.5, 32.5], [2, 19.5, 25, 8], [2.5, 21, 35], [1.5, 20, 27.5, 3], [3, 21.5, 35], [10, 22, 37.5]].map((l, i) => LAYER(i, ...l)) });
  m.sheetPile.anchors = [1.5, 4, 6.5, 9, 11.5];
};
const shortFoot = (m) => { Object.assign(m, { T: 4, gws: 4, layers: [LAYER(0, 3, 21, 35), LAYER(1, 4, 19.5, 27.5), LAYER(2, 9, 22, 37.5)] }); };
function mainFigure(change, width = 724) {
  const model = example('spundwand-mehrfach', change);
  const run = compute(model, MODULES);
  const out = drawFigure(model, run.ep, { sheetPile: run.sheet, wall: run.wall }, { style: 'hatch', width, decimals: 2 });
  const svg = typeof out === 'string' ? out : out.svg;
  return { svg, texts: [...svg.matchAll(/<text[^>]*?x="([^"]+)" y="([^"]+)"[^>]*>([\s\S]*?)<\/text>/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), end: /text-anchor="end"/.test(m[0]), text: plain(m[3]).replace(/[_\u200b]/g, '') })) };
}
function anchoredGroup() {
  const checks = [];
  const heads = (svg) => [...svg.matchAll(/<rect class="gb-anchor gb-anchor-head"[^>]*y="([^"]+)"/g)].map((m) => Number(m[1]) + 8);
  const ends = (svg) => [...svg.matchAll(/<line class="gb-anchor gb-anchor-body"[^>]*>/g)].map((m) => ({ x: num(m[0], 'x2'), y: num(m[0], 'y2') }));
  for (const [name, change] of [['3 Anker', null], ['5 Anker, 8 Schichten', deepPit], ['Anker im Abstand 1 m', (m) => { m.sheetPile.anchors = [1.5, 2.5, 3.5]; }]]) for (const width of [724, 322]) {
    const { svg, texts } = mainFigure(change, width);
    const y = heads(svg);
    const tip = ends(svg);
    const labels = y.map((head, i) => ({ t: texts.find((t) => new RegExp(`^A${i + 1}( =|$)`).test(t.text)) }));
    // die Mitte der Schrift liegt beim eigenen Ankerkopf (oder hinter dem eigenen Ankerende) näher als bei jedem anderen
    const own = labels.every(({ t }, i) => { if (!t) return false; const marks = t.x > tip[i].x ? tip.map((p) => p.y) : y; const off = marks.map((v) => Math.abs(t.y - 4 - v)); return off[i] <= Math.min(...off) + 0.01; });
    const ordered = labels.every(({ t }, i) => t && (!i || (labels[i - 1].t && t.y > labels[i - 1].t.y)));
    if (width === 724 || !/8 Schichten/.test(name)) checks.push(check(ordered && own, `${name}, Breite ${width}: Jede Ankerkraft steht beim eigenen Anker, in der Reihenfolge der Lagen`));
    const w = texts.find((t) => t.text === 'w');
    const force = texts.find((t) => t.text.startsWith('Eah = '));
    checks.push(check(w && force && (force.end ? force.x : force.x + 90) < w.x, `${name}, Breite ${width}: „E_ah = …“ deckt den Wasserdruck nicht zu`));
    checks.push(check(texts.some((t) => /Anker schematisch/.test(t.text)), `${name}, Breite ${width}: Die Fusszeile sagt, dass die Anker schematisch sind`));
  }
  const foot = mainFigure(shortFoot).texts;
  const [above, below] = ['40.78', '26.62'].map((v) => foot.find((t) => t.text === v));
  checks.push(check(above && below && below.y > above.y, 'Schichtgrenze: Der Wert der unteren Schicht steht unter dem der oberen'));
  checks.push(check(!mainFigure((m) => { m.sheetPile.anchored = false; m.sheetPile.method = 'kap8'; }).texts.some((t) => /schematisch/.test(t.text)), 'Wand ohne Anker: kein Vermerk zu Ankern'));
  const figs = figuresOf(example('spundwand-mehrfach'));
  const stages = figs.find((f) => f.kind === 'wallStages');
  checks.push(check(/Gestrichelt: Sohle im Endzustand; Anker schematisch, Länge nicht bemessen/.test(stages.note), `Bauzustände: Die gestrichelte Linie ist erklärt – „${stages.note}“`));
  const load = figs.find((f) => f.kind === 'wallLoad');
  const at = (re) => shown(load.svg).find((l) => re.test(l.text));
  const [w, p, b] = [at(/^w = 30\.00/), at(/^p = 70\.59/), at(/^B = /)];
  checks.push(check(w && p && w.y < p.y && p.y <= b.y + 6, 'Lastfigur: „w“ steht beim Wasserdreieck, der Rest unter der Sohle hat seinen Wert p'));
  const one = figuresOf(example('spundwand-mehrfach', (m) => { Object.assign(m, { H: 4, T: 3, gws: null, layers: [LAYER(0, 10, 20, 32.5)] }); m.sheetPile.anchors = [1.2]; })).find((f) => f.kind === 'wallLoad');
  const e = shown(one.svg).find((l) => /^e\S* = /.test(l.text));
  const areas = [...one.svg.matchAll(/<polygon[^>]*points="([^"]+)"/g)].flatMap((m) => m[1].trim().split(/\s+/).map((q) => q.split(',').map(Number)).filter(([, y]) => y < e.y + 4).map(([x]) => x));
  checks.push(check(e && boxOf(e).x1 > Math.max(...areas) - 1, 'Lastfigur mit einem Anker: „e = …“ steht neben der Fläche, nicht auf der Schraffur'));
  return { title: 'Skizzen verankerte Wand: Zahlen beim richtigen Teil', checks };
}

// ---------- Erddruck bei geneigter Wand oder geneigtem Gelände: Die Skizze sagt, dass sie senkrecht und waagrecht zeichnet
function uprightGroup() {
  const noteOf = (id, kind) => (figuresOf(example(id)).find((f) => f.kind === kind) || { note: '' }).note;
  const both = noteOf('wandneigung-gelaende', 'layer');
  const slope = noteOf('stuetzmauer-boeschung', 'layer');
  return { title: 'Skizzen Erddruck: vereinfachte Lage angeschrieben', checks: [
    check(/vereinfacht gezeichnet: Wand senkrecht, Gelände waagrecht/i.test(both), `α = 10°, β = 15°: Hinweis unter der Skizze – „${both}“`),
    check(/vereinfacht gezeichnet: Gelände waagrecht/i.test(slope), `Stützmauer mit Böschung: nur das Gelände – „${slope}“`),
    check(!/vereinfacht/i.test(noteOf('kohaesion-gws', 'layer')), 'Senkrechte Wand, waagrechtes Gelände: kein Hinweis'),
  ] };
}
// ---------- Boden bis zur Geländelinie, Ebene ohne losen Punkt, Lage des Ankers (Prüfrunde 24.12.2026)
function groundGroup() {
  const checks = [];
  const points = (svg) => [...svg.matchAll(/<polygon[^>]*points="([^"]+)"/g)].map((m) => m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number)));
  for (const f of figuresOf(example('stuetzmauer-boeschung')).filter((x) => ['soilLoad', 'moments', 'tipping'].includes(x.kind))) {
    const lines = parts(f.svg).filter((l) => l.tag === 'line');
    const ground = lines.filter((l) => /class="gb-terrain"/.test(l.attrs)).map(lineEnds).find(([, y1, , y2]) => y2 < y1 - 1);
    const filled = ground && points(f.svg).some((pts) => pts.some(([x, y]) => Math.abs(x - ground[2]) < 0.3 && Math.abs(y - ground[3]) < 0.3));
    checks.push(check(filled, `${f.kind}: Der Boden reicht am Bildrand bis zur geneigten Geländelinie (kein weisser Keil)`));
    const above = ground && lines.filter((l) => /stroke-dasharray/.test(l.attrs)).map(lineEnds).filter(([x1, y1, x2, y2]) => Math.abs(x1 - x2) < 0.2 && x1 > ground[0] && x1 < ground[2]
      && Math.min(y1, y2) < ground[1] + ((ground[3] - ground[1]) * (x1 - ground[0])) / (ground[2] - ground[0]) - 1);
    checks.push(check(above && !above.length, `${f.kind}: Die Ebene endet am Gelände, kein loser Strich neben ihrem Namen`));
  }
  const system = figuresOf(example('spundwand-anker')).find((f) => f.kind === 'sheetSystem');
  const label = shown(system.svg).find((l) => l.text === '0.2 · H');
  const rows = parts(system.svg).filter((l) => l.tag === 'line');
  const head = [...system.svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="4" height="6"/g)].map((m) => Number(m[2]) + 3)[0];
  const dim = rows.filter((l) => /dim-line-color/.test(l.attrs)).map(lineEnds).find(([, y1, , y2]) => Math.abs(Math.max(y1, y2) - head) < 4 && Math.min(y1, y2) < head - 8);
  checks.push(check(label && dim && boxOf(label).x1 - dim[0] < 30 && boxOf(label).y2 < head + 6, 'Anker nach Kap. 8: „0.2 · H“ ist ein Mass vom Gelände bis zum Ankerkopf, nicht eine Zahl am Ende des Verpresskörpers'));
  return { title: 'Skizzen: Boden bis zum Gelände, Ebene, Lage des Ankers', checks };
}
// Bereiche „von – bis“ bleiben auf einer Zeile (Klasse rng)
function rangeGroup() {
  const model = example('spundwand-mehrfach');
  const run = compute(model, MODULES);
  const html = renderSolution(model, run.ep, { sheetPile: run.sheet, wall: run.wall }, { mode: 'exam', decimals: 2 });
  const cells = [...html.matchAll(/<td([^>]*)>(\d+\.\d+[\u00a0 ]–[\u00a0 ]\d+\.\d+)<\/td>/g)];
  const spans = [...html.matchAll(/<td([^>]*)>(\d+: A<sub>\d+<\/sub>[^<]*–[\s\S]*?)<\/td>/g)];
  return { title: 'Tabellen der verankerten Wand: Bereiche ohne Umbruch', checks: [
    check(cells.length >= 8 && cells.every((m) => /class="[^"]*\brng\b/.test(m[1])), `${cells.length} Zellen „von – bis“ mit der Klasse rng`),
    check(spans.length >= 3 && spans.every((m) => /class="[^"]*\brng\b/.test(m[1])), `${spans.length} Zellen „j: A–A“ mit der Klasse rng`),
    ...['spundwand-mehrfach', 'spundwand-anker', 'stuetzmauer'].map((id) => {
      const m = example(id);
      const r = compute(m, MODULES);
      const text = renderSolution(m, r.ep, { sheetPile: r.sheet, wall: r.wall }, { mode: 'exam', decimals: 2 });
      const loose = [...text.matchAll(/(.{0,28})<table class="([^"]*)"/g)].filter((x) => /sol-table/.test(x[2]) && !x[1].endsWith('<div class="gb-table-wrap">')).map((x) => x[2]);
      return check(/<table class="[^"]*sol-table/.test(text) && !loose.length, `${id}: jede Tabelle in einem Rollkasten (sonst am Handy abgeschnitten)${loose.length ? ` – ohne: ${loose.join(' | ')}` : ''}`);
    }),
  ] };
}

// ---------- Umbruch in langen Formeln
function breakGroup() {
  const kept = (s) => /\\cdot\\nobreak/.test(keepProducts(s));
  return { title: 'Formeln: kein Umbruch mitten in einem Produkt', checks: [
    check(keepProducts('1.35 \\cdot 67.23 - 0.7 \\cdot 47.42') === '1.35 \\cdot\\nobreak 67.23 - 0.7 \\cdot\\nobreak 47.42', '„0.7 · 47.42“ bleibt zusammen, hinter „+“ und „−“ darf die Zeile umbrechen'),
    check(kept('105.98 \\cdot \\left(1 + \\dfrac{6 \\cdot 0.123}{4.40}\\right)'), 'kurze Klammer: bleibt am Faktor'),
    check(!kept('0.123456 \\cdot 1234.567 \\cdot 12345.67 \\cdot 1.23'), 'langes Produkt: darf umbrechen (sonst rollt es am Handy)'),
    check(!kept('a \\cdot \\left(1 + \\dfrac{\\tan(43.8^\\circ - 18.14^\\circ)}{1.43}\\right)'), 'lange Klammer: darf auf die nächste Zeile'),
  ] };
}

export function testGroups() {
  return [earthGroup(), wallGroup(), anchoredGroup(), uprightGroup(), groundGroup(), rangeGroup(), breakGroup()];
}
