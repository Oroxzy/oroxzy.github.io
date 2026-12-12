// Tests der Zeichenstile (sketch-style.js): Stilwahl und Speichern, Skizze (figure.js) und Kräfteplan
// (force-figure.js) in „Einfach“, „Schraffur“, „Lehrbuch“, „Sepia“ und „Tusche“.
import { SKETCH_STYLES, DEFAULT_SKETCH_STYLE, SKETCH_STYLE_DEFS, normalizeSketchStyle, sketchTheme, SERIF } from './sketch-style.js';
import { drawFigure, COLORS as FIG } from './figure.js';
import { drawForcePolygon, drawCremona } from './force-figure.js';
import { forcePolygon, cremonaPlan } from './cremona.js';
import { solveTruss } from './truss-core.js';
import { EXAMPLES } from './examples.js';
import { clone } from './model.js';
import { COLORS as FC, barColor } from './colors.js';
import { restoreView, uiTextTable } from './app.js';

const count = (text, needle) => text.split(needle).length - 1;
const TECH = SKETCH_STYLES.filter((s) => s !== 'simple');
const PAPER = ['book', 'sepia', 'accent'];
const example = (id) => {
  const model = clone(EXAMPLES.find((e) => e.id === id).model);
  return { model, result: solveTruss(model) };
};
// Inhalt der Gruppe eines Stabs
const barGroup = (svg, id) => {
  const m = svg.match(new RegExp(`<g class="fw-bar [^"]*" data-ref="A:${id}"[^>]*>(.*?)<line [^>]*stroke="transparent"`));
  return m ? m[1] : '';
};

function choiceGroup() {
  const checks = [];
  checks.push({ ok: SKETCH_STYLES.join(' ') === 'simple hatch book sepia accent' && DEFAULT_SKETCH_STYLE === 'simple', text: 'fünf Stile: Einfach (Vorgabe), Schraffur, Lehrbuch, Sepia, Tusche' });
  checks.push({ ok: normalizeSketchStyle('sepia') === 'sepia' && normalizeSketchStyle('x') === 'simple' && normalizeSketchStyle(undefined) === 'simple' && normalizeSketchStyle(null) === 'simple', text: 'unbekannter Stil → Einfach' });
  const d = { roman: false, nullCheck: true, grid: true, gridStep: 0.5, snap: true, snapPoints: true, values: true, names: true, lengths: false, dims: true, coords: false, highlight: 'frame', dim: true, colorBy: 'sign', style: 'simple', table: 'columns', pivot: 'A', method: 'joints' };
  const round = (style) => restoreView(JSON.parse(JSON.stringify({ ...d, style })), d).style;
  checks.push({ ok: SKETCH_STYLES.every((s) => round(s) === s), text: 'Stil wird gespeichert und wieder geladen (alle fünf)' });
  checks.push({ ok: round('comic') === 'simple' && restoreView(null, d).style === 'simple' && restoreView({ colorBy: 'bar' }, d).style === 'simple' && restoreView({ style: 7 }, d).style === 'simple', text: 'gespeicherter Stil ungültig oder fehlend (alter Speicherstand) → Einfach' });
  checks.push({ ok: restoreView({ style: 'book', colorBy: 'bar' }, d).colorBy === 'bar' && restoreView({ style: 'book' }, d).highlight === 'frame', text: 'Stil ändert die übrigen Einstellungen nicht' });
  const table = uiTextTable();
  const keys = ['style', 'styleTip', 'styleGroup', ...['Simple', 'Hatch', 'Book', 'Sepia', 'Accent'].flatMap((k) => [`style${k}`, `style${k}Hint`])];
  checks.push({ ok: keys.every((k) => Array.isArray(table[k]) && table[k][0] && table[k][1]), text: 'Menü „Stil“: alle Texte deutsch und englisch' });
  const menu = SKETCH_STYLES.every((s) => {
    const key = { simple: 'Simple', hatch: 'Hatch', book: 'Book', sepia: 'Sepia', accent: 'Accent' }[s];
    return table[`style${key}`][0] === SKETCH_STYLE_DEFS[s].label[0] && table[`style${key}`][1] === SKETCH_STYLE_DEFS[s].label[1] && table[`style${key}Hint`][0] === SKETCH_STYLE_DEFS[s].hint[0];
  });
  checks.push({ ok: menu, text: 'Namen im Menü stimmen mit sketch-style.js überein' });
  const t = sketchTheme('simple');
  checks.push({ ok: Object.keys(FIG).every((k) => t.pal[k] === FIG[k]) && !t.tech && !t.paper, text: '„Einfach“ hat genau die bisherigen Farben der Skizze' });
  checks.push({ ok: PAPER.every((s) => sketchTheme(s).paper && sketchTheme(s).tech) && !sketchTheme('hatch').paper && sketchTheme('hatch').tech, text: 'Papierstile: Lehrbuch, Sepia, Tusche; Schraffur passt sich dem dunklen Schema an' });
  checks.push({ ok: sketchTheme('book').font === SERIF && sketchTheme('sepia').serif && !sketchTheme('accent').serif && /Times/.test(sketchTheme('sepia').imageFont) && /Segoe UI/.test(sketchTheme('accent').imageFont), text: 'Lehrbuch und Sepia in Serifenschrift (auch im gespeicherten Bild), sonst serifenlos' });
  const lw = (s) => sketchTheme(s).lw;
  checks.push({ ok: TECH.every((s) => lw(s).cut > lw(s).edge && lw(s).edge > lw(s).thin && lw(s).thin >= lw(s).hatch), text: 'Linienstärken wie im Tuscheplan: breit > mittel > fein ≥ Schraffur' });
  return { title: 'Stile: Wahl und Speichern', checks };
}

function figureGroup() {
  const checks = [];
  const { model, result } = example('trapez');
  const draw = (style, extra = {}) => drawFigure(model, result, { width: 1000, style, labels: { nodes: true, bars: true }, ...extra });
  const plain = drawFigure(model, result, { width: 1000, labels: { nodes: true, bars: true } }).svg;
  checks.push({ ok: draw('simple').svg === plain && draw('unbekannt').svg === plain && !plain.includes('fw-tech') && !plain.includes('fw-style-'), text: '„Einfach“ und unbekannter Stil: Skizze unverändert wie ohne Stil' });
  const svgs = Object.fromEntries(TECH.map((s) => [s, draw(s).svg]));
  checks.push({ ok: TECH.every((s) => svgs[s].includes(`fw-tech fw-style-${s}`) && draw(s).frame.style === s) && draw('simple').frame.style === 'simple', text: 'Wurzel trägt fw-tech und fw-style-<Stil>, frame.style nennt den Stil' });
  checks.push({ ok: PAPER.every((s) => svgs[s].includes(' fw-paper') && count(svgs[s], 'class="fw-paper-bg"') === 1 && svgs[s].includes(`class="fw-paper-bg" x="0" y="0" width="1000" height="${draw(s).frame.height}" fill="${sketchTheme(s).pal.paper}"`)) && !svgs.hatch.includes('fw-paper'), text: 'Papierstile: Blatt in Papierfarbe über das ganze Bild; Schraffur ohne Blatt' });
  // Zug/Druck ohne Farbe unterscheidbar
  const kinds = model.bars.map((b, i) => (Math.abs(result.N[i]) < 0.005 ? 'zero' : result.N[i] > 0 ? 'tension' : 'compression'));
  const shapeOk = TECH.every((s) => model.bars.every((b, i) => {
    const g = barGroup(svgs[s], b.id);
    if (kinds[i] === 'compression') return count(g, 'fw-band-edge') === 2 && count(g, 'class="fw-band"') === 1;
    return !g.includes('fw-band') && count(g, 'class="fw-bar-line"') === 1;
  }));
  checks.push({ ok: shapeOk && kinds.includes('tension') && kinds.includes('compression'), text: 'technische Stile: Druckstab als Doppellinie (Band), Zugstab als eine Linie' });
  const widthOk = TECH.every((s) => {
    const lw = sketchTheme(s).lw;
    const i = kinds.indexOf('tension');
    const j = kinds.indexOf('compression');
    return barGroup(svgs[s], model.bars[i].id).includes(`stroke-width="${lw.cut}"`) && count(barGroup(svgs[s], model.bars[j].id), `stroke-width="${lw.edge}" stroke-linecap="butt"`) === 2;
  });
  checks.push({ ok: widthOk, text: 'Zugstab in breiter Linie, Ränder des Druckbands in mittlerer' });
  checks.push({ ok: svgs.hatch.includes('fw-band-hatch') && PAPER.every((s) => !svgs[s].includes('fw-band-hatch')), text: 'nur „Schraffur“ schraffiert das Druckband' });
  checks.push({ ok: TECH.every((s) => count(svgs[s], 'class="fw-tri"') === count(plain, 'class="fw-tri"') && count(svgs[s], 'class="fw-tri"') > 0), text: 'Zug/Druck-Dreiecke bleiben in allen Stilen' });
  // Farben
  const mono = ['book', 'sepia'].every((s) => {
    const p = sketchTheme(s).pal;
    return !svgs[s].includes(FC.tension) && !svgs[s].includes(FC.compression) && !svgs[s].includes(FC.tensionInk) && svgs[s].includes(`stroke="${p.ink}"`);
  });
  checks.push({ ok: mono, text: 'Lehrbuch und Sepia: keine Zug/Druck-Farben, Stäbe in Tinte' });
  const byBar = Object.fromEntries(SKETCH_STYLES.map((s) => [s, draw(s, { colorBy: 'bar' }).svg]));
  checks.push({ ok: ['book', 'sepia'].every((s) => !byBar[s].includes(barColor(0)) && !byBar[s].includes('fw-own')) && byBar.hatch.includes(barColor(0)) && byBar.accent.includes(barColor(0)), text: 'Farbe je Stab: in Schraffur und Tusche, in Lehrbuch und Sepia schwarzweiss' });
  const accentBar = barGroup(byBar.accent, model.bars[0].id);
  checks.push({ ok: /class="fw-bar-line[^"]*"[^>]*stroke="#14181d"/.test(accentBar) && !new RegExp(`class="fw-bar-line[^"]*"[^>]*stroke="${barColor(0)}"`).test(accentBar) && new RegExp(`fw-value[^>]*data-ref="A:${model.bars[0].id}".*?<text[^>]*fill="${barColor(0)}"`).test(byBar.accent), text: 'Tusche: Stablinie schwarz, Wert in der Farbe des Stabs' });
  checks.push({ ok: TECH.every((s) => svgs[s].includes('>Zug +<') && svgs[s].includes('>Druck −<')) && TECH.every((s) => byBar[s].includes('>Druck −<') && !byBar[s].includes('Farbe je Stab')), text: 'Legende zeigt in den technischen Stilen die Linienarten (auch im Modus „je Stab“)' });
  // Schilder, Schrift, Knoten, Lager
  checks.push({ ok: TECH.every((s) => count(svgs[s], 'class="fw-tag"') === count(plain, '<g class="lbl fw-value') && !/fw-value[^>]*>(<line[^>]*>)?<rect/.test(svgs[s])), text: 'Wertschilder ohne Rahmen (Papier hinter der Schrift)' });
  const values = (svg) => [...svg.matchAll(/<g class="lbl fw-value[^>]*data-ref="(A:\d+)"/g)].map((m) => m[1]).sort().join(' ');
  checks.push({ ok: TECH.every((s) => values(svgs[s]) === values(plain)), text: 'gleiche Stabwerte in allen Stilen' });
  checks.push({ ok: ['book', 'sepia'].every((s) => svgs[s].includes(`font-family="${SERIF}"`) && svgs[s].includes('<tspan font-style="italic">')) && svgs.accent.includes('font-family="system-ui') && !plain.includes('font-style="italic"'), text: 'Lehrbuch und Sepia: Serifenschrift, Formelzeichen kursiv' });
  checks.push({ ok: TECH.every((s) => !/fw-node-name[^>]*>.*?font-style="italic".*?<\/g>/.test((svgs[s].match(/<g class="lbl fw-node-name[^>]*>.*?<\/g>/g) || []).join(''))), text: 'Knotennamen bleiben aufrecht' });
  checks.push({ ok: TECH.every((s) => count(svgs[s], 'class="fw-node') === count(plain, 'class="fw-node') && count(svgs[s], 'class="vertex drag') === model.nodes.length && count(svgs[s], 'data-drag="S:') === model.supports.length), text: 'Knoten, Trefferkreise und Lager zum Bearbeiten in allen Stilen' });
  checks.push({ ok: TECH.every((s) => count(svgs[s], 'class="dim-tick"') === count(plain, 'class="dim-tick"') && count(plain, 'class="dim-tick"') > 0), text: 'Massketten mit Schrägstrich-Endmarken in allen Stilen' });
  // gleiche Geometrie: Abbildung und Bildgrösse
  const frames = SKETCH_STYLES.map((s) => draw(s).frame);
  checks.push({ ok: frames.every((f) => f.width === frames[0].width && f.height === frames[0].height && Math.abs(f.scale - frames[0].scale) < 1e-9 && f.toScreen(2, 1).join() === frames[0].toScreen(2, 1).join()), text: 'Abbildung Modell ↔ Bild in allen Stilen gleich (Ziehen und Einrasten unverändert)' });
  // Markierung, Schnitt, Druck
  const sel = draw('book', { selection: [`A:${model.bars[0].id}`] }).svg;
  checks.push({ ok: sel.includes('has-sel') && count(sel, ' hl-sel') >= 2, text: 'Auswahl bleibt markiert (Lehrbuch)' });
  const cut = draw('sepia', { cut: { bars: [model.bars[0].id, model.bars[1].id], line: [[1, -1], [1.5, 4]], number: 2 } }).svg;
  checks.push({ ok: cut.includes('fw-cut-line') && count(cut, 'fw-cut-mark') === 4 && cut.includes(`stroke="${sketchTheme('sepia').pal.cut}"`), text: 'Ritterschnitt mit Schnittlinie und Schnittzeichen in Tinte des Stils (Sepia)' });
  const print = draw('sepia', { print: true, showGrid: true }).svg;
  checks.push({ ok: print.includes('fw-style-sepia') && print.includes('fw-paper-bg') && print.includes(' print') && !print.includes('class="grid"'), text: 'Druck und Bild zeigen den gewählten Stil, ohne Raster' });
  const grid = draw('book', { showGrid: true }).svg;
  checks.push({ ok: grid.includes(`<g class="grid" stroke="${sketchTheme('book').pal.grid}"`) && grid.indexOf('fw-paper-bg') < grid.indexOf('class="grid"'), text: 'Raster liegt auf dem Papier' });
  // alle Beispiele in allen Stilen und Breiten ohne Fehler
  let drawn = 0;
  const bad = [];
  for (const ex of EXAMPLES) {
    const m = clone(ex.model);
    const r = solveTruss(m);
    for (const style of TECH) for (const width of [343, 800]) for (const colorBy of ['sign', 'bar']) {
      let svg = '';
      try {
        svg = drawFigure(m, r, { width, style, colorBy, labels: { nodes: true, bars: true } }).svg;
      } catch (error) {
        bad.push(`${ex.id}/${style}: ${error.message}`);
        continue;
      }
      if (/NaN|undefined|Infinity/.test(svg) || !svg.includes(`fw-style-${style}`)) bad.push(`${ex.id}/${style}/${width}`);
      drawn++;
    }
  }
  checks.push({ ok: !bad.length && drawn === EXAMPLES.length * TECH.length * 4, text: `alle ${EXAMPLES.length} Beispiele in den vier technischen Stilen, schmal und breit, nach Vorzeichen und je Stab (${drawn} Skizzen)${bad.length ? ` – ${bad.slice(0, 5).join(', ')}` : ''}` });
  // ohne Ergebnis
  const none = drawFigure(model, null, { width: 800, style: 'accent' }).svg;
  checks.push({ ok: count(none, 'fw-bar fw-plain') === model.bars.length && !none.includes('fw-band') && !none.includes('fw-value'), text: 'ohne Ergebnis: alle Stäbe als einfache Linie' });
  return { title: 'Stile: Skizze', checks };
}

function planGroup() {
  const checks = [];
  const { model, result } = example('trapez');
  const node = model.nodes[1].id;
  const cre = (style, colorBy = 'sign') => drawCremona(cremonaPlan(model, result, { clockwise: true, colorBy }), { width: 640, style, colorBy, node }).svg;
  const pol = (style, colorBy = 'sign') => drawForcePolygon(forcePolygon(model, result, node, { clockwise: true, colorBy }), { width: 640, style, colorBy, withNode: true }).svg;
  const base = cre(undefined);
  checks.push({ ok: cre('simple') === base && !base.includes('ff-tech') && pol('simple') === pol(undefined), text: '„Einfach“: Cremonaplan und Krafteck wie ohne Stil' });
  checks.push({ ok: TECH.every((s) => cre(s).includes(`ff-tech ff-style-${s}`) && pol(s).includes(`ff-tech ff-style-${s}`)), text: 'Kräfteplan trägt den Stil (ff-style-<Stil>)' });
  checks.push({ ok: PAPER.every((s) => count(cre(s), 'class="ff-paper-bg"') === 1 && cre(s).includes(`fill="${sketchTheme(s).pal.paper}"`) && pol(s).includes('class="ff-paper-bg"')) && !cre('hatch').includes('class="ff-paper-bg"'), text: 'Papierstile: Kräfteplan auf Papier' });
  checks.push({ ok: PAPER.every((s) => base.includes(`html:root .ff-fig.ff-paper.ff-style-${s}{--ff-ink:${sketchTheme(s).pal.ink}`)), text: 'Farben der Papierstile stehen im eingebetteten Stil (gilt auch im dunklen Schema)' });
  // Zuordnung Stab ↔ Kraft ohne Farbe: Namen an allen Kräften, Druck breit, Zug fein
  const names = (svg) => [...svg.matchAll(/class="lbl [^"]*"[^>]*data-ref="(A:\d+)"/g)].map((m) => m[1]);
  const plan = cremonaPlan(model, result, { clockwise: true });
  const drawnBars = plan.bars.filter((b) => b.F > 1e-9);
  const inPlan = (svg) => drawnBars.every((b) => names(svg).filter((r) => r === b.ref).length >= 1);
  checks.push({ ok: ['book', 'sepia'].every((s) => inPlan(cre(s)) && inPlan(cre(s, 'bar'))), text: 'schwarzweiss: jede Stabkraft im Cremonaplan trägt ihren Stabnamen (Zuordnung ohne Farbe)' });
  const widths = (svg) => {
    const out = { tension: new Set(), compression: new Set() };
    for (const b of drawnBars) {
      const m = svg.match(new RegExp(`<g class="[^"]*" color="[^"]*"[^>]* data-ref="${b.ref}"><line [^>]*stroke-width="([\\d.]+)"`));
      if (m) out[b.state === 'tension' ? 'tension' : 'compression'].add(Number(m[1]));
    }
    return out;
  };
  const w = widths(cre('book'));
  checks.push({ ok: w.tension.size === 1 && w.compression.size === 1 && Math.min(...w.compression) > 2 * Math.max(...w.tension), text: `Cremonaplan: Druck breit (${[...w.compression]} px), Zug fein (${[...w.tension]} px)` });
  const ws = widths(base);
  checks.push({ ok: [...ws.tension].join() === '2.4' && [...ws.compression].join() === '2.4', text: '„Einfach“: Stabkräfte wie bisher in einer Linienstärke' });
  checks.push({ ok: ['book', 'sepia'].every((s) => !cre(s, 'bar').includes('class="lbl ff-bar"') && !cre(s, 'bar').includes(`--ff-c:${barColor(0)}`)) && cre('accent', 'bar').includes(`--ff-c:${barColor(0)}`) && cre('hatch', 'bar').includes(`--ff-c:${barColor(0)}`), text: 'Farbe je Stab im Kräfteplan: Schraffur und Tusche ja, Lehrbuch und Sepia nein' });
  const word = (svg) => svg.includes('(Druck)') || svg.includes('(compression)');
  checks.push({ ok: word(pol('book')) && word(pol('sepia')) && !word(pol('simple')) && !word(pol('accent')), text: 'Krafteck schwarzweiss: „(Zug)“ bzw. „(Druck)“ steht bei der Stabkraft' });
  checks.push({ ok: ['book', 'sepia'].every((s) => cre(s).includes(`font-family="${SERIF}"`) && cre(s).includes('font-style="italic"')) && !/NaN|undefined/.test(TECH.map((s) => cre(s) + pol(s) + cre(s, 'bar') + pol(s, 'bar')).join('')), text: 'Lehrbuch und Sepia: Kräfteplan in Serifenschrift; keine fehlerhaften Werte' });
  return { title: 'Stile: Krafteck und Cremonaplan', checks };
}

// Lageplan im Cremonaplan wie die Systemskizze: gleiche Stäbe (Band, Linie, Nullstab), Knoten, Pfeile, Schrift und
// Strichstärken in jedem Stil; Papier bleibt im dunklen Schema Papier
function spaceGroup() {
  const checks = [];
  const { model, result } = example('trapez');
  const zeroEx = example('uebpr-a4');
  const cre = (m, r, style, colorBy = 'sign') => drawCremona(cremonaPlan(m, r, { clockwise: true, colorBy }), { width: 800, style, colorBy }).svg;
  const fig = (m, r, style, colorBy = 'sign') => drawFigure(m, r, { width: 800, style, colorBy, labels: { nodes: true, bars: true } }).svg;
  // Inhalt der Stabgruppe im Lageplan (die Gruppen dort tragen data-ends)
  const spaceBar = (svg, id) => {
    const m = svg.match(new RegExp(`<g class="[^"]*" color="[^"]*"(?: style="[^"]*")? data-ref="A:${id}" data-ends="[^"]*">(.*?)</g>`));
    return m ? m[1] : '';
  };
  const lineWidths = (part) => [...part.matchAll(/class="fw-bar-line[^"]*"[^>]*stroke-width="([\d.]+)"/g)].map((x) => x[1]).join(',');
  const state = (i) => (result.N[i] > 1e-9 ? 'tension' : result.N[i] < -1e-9 ? 'compression' : 'zero');
  const comp = model.bars.findIndex((b, i) => state(i) === 'compression');
  const tens = model.bars.findIndex((b, i) => state(i) === 'tension');
  for (const style of SKETCH_STYLES) {
    const c = cre(model, result, style);
    const f = fig(model, result, style);
    const same = model.bars.every((b) => lineWidths(spaceBar(c, b.id)) !== '' && lineWidths(spaceBar(c, b.id)) === lineWidths(barGroup(f, b.id)));
    const T = sketchTheme(style);
    const band = spaceBar(c, model.bars[comp].id);
    const shape = T.tech
      ? count(band, 'class="fw-band"') === 1 && count(band, 'fw-band-edge') === 2 && (style === 'hatch') === band.includes('fw-band-hatch') && !spaceBar(c, model.bars[tens].id).includes('fw-band')
      : !c.includes('class="fw-band"');
    checks.push({ ok: same && shape, text: `${T.key}: Stäbe im Lageplan wie in der Skizze (${T.tech ? 'Druckstab als Band, Zugstab als Linie' : 'farbige Linie'}, Strichstärken ${lineWidths(spaceBar(c, model.bars[comp].id))} / ${lineWidths(spaceBar(c, model.bars[tens].id))})` });
    const node = (svg) => (svg.match(/data-ref="P:0"><circle [^>]*r="([\d.]+)"[^>]*stroke-width="([\d.]+)"/) || []).slice(1).join('/');
    const figNode = (f.match(/<circle class="fw-node[^"]*" data-ref="P:0" [^>]*r="([\d.]+)"[^>]*stroke-width="([\d.]+)"/) || []).slice(1).join('/');
    checks.push({ ok: node(c) !== '' && node(c) === figNode, text: `${T.key}: Knoten im Lageplan wie in der Skizze (r/Strich ${node(c)})` });
  }
  // Nullstab: fein gestrichelt mit „//“ wie in der Skizze
  const zi = zeroEx.model.bars.findIndex((b, i) => Math.abs(zeroEx.result.N[i]) < 1e-9);
  const zeroOk = SKETCH_STYLES.every((s) => {
    const part = spaceBar(cre(zeroEx.model, zeroEx.result, s), zeroEx.model.bars[zi].id);
    return count(part, 'class="fw-zero-mark"') === 2 && part.includes('stroke-dasharray="7 4"') && lineWidths(part) === lineWidths(barGroup(fig(zeroEx.model, zeroEx.result, s), zeroEx.model.bars[zi].id));
  });
  checks.push({ ok: zeroOk, text: 'Nullstab im Lageplan gestrichelt mit „//“ wie in der Skizze (alle Stile)' });
  // Pfeile wie in der Skizze: Lasten 1.6 px, Lagerkräfte 1.9 px
  const book = cre(model, result, 'book');
  const arrowWidth = (ref) => (book.match(new RegExp(`data-ref="${ref}" data-key="[^"]*"><line [^>]*stroke-width="([\\d.]+)"`)) || [])[1];
  checks.push({ ok: arrowWidth('L:0') === '1.6' && arrowWidth('R:0') === '1.9', text: `Lageplan: Lastpfeil ${arrowWidth('L:0')} px, Lagerkraft ${arrowWidth('R:0')} px wie in der Skizze` });
  // Schrift: Serifenschrift nur normal oder fett wie in der Skizze
  checks.push({ ok: ['book', 'sepia'].every((s) => !cre(model, result, s).includes('font-weight="600"') && cre(model, result, s).includes('font-weight="700"')) && cre(model, result, 'simple').includes('font-weight="600"'), text: 'Lehrbuch und Sepia: Beschriftung normal, Überschriften fett (kein Halbfett wie in der Skizze)' });
  // Strichstärken des Kräfteplans aus dem Stil (Tusche kräftiger), Legende gleich
  const planW = (style) => {
    const svg = cre(model, result, style);
    const bar = (i) => (svg.match(new RegExp(`<g class="[^"]*" color="[^"]*" data-ref="A:${model.bars[i].id}"><line [^>]*stroke-width="([\\d.]+)"`)) || [])[1];
    return [bar(comp), bar(tens)];
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  const lwOk = TECH.every((s) => {
    const lw = sketchTheme(s).lw;
    const [c, t] = planW(s);
    const legend = cre(model, result, s).match(/stroke-width="([\d.]+)" stroke-linecap="round"\/><text [^>]*>Druck/);
    return Number(c) === r1(lw.cut + 1.2) && Number(t) === r1(lw.edge + 0.3) && legend && Number(legend[1]) === Number(c);
  });
  checks.push({ ok: lwOk && Number(planW('accent')[0]) > Number(planW('book')[0]), text: `Kräfteplan: Strichstärken aus dem Stil (Druck ${TECH.map((s) => planW(s)[0]).join('/')} px), Legende gleich` });
  // dunkles Schema: Papierstile behalten Papier auch unter Druckband und Schildern (sonst Kartenfarbe aus shared/app.css)
  checks.push({ ok: book.includes('html:root .ff-fig.ff-paper :is(.ff-knot,.ff-paper-bg,.fw-band){fill:var(--ff-node)}') && book.includes('html:root .ff-fig.ff-paper .ff-halo-bg{fill:var(--ff-halo)}'), text: 'Papierstile im dunklen Schema: Druckband und Grund der Schilder bleiben Papier' });
  const noBad = SKETCH_STYLES.every((s) => ['sign', 'bar'].every((by) => !/NaN|undefined|Infinity/.test(cre(model, result, s, by) + cre(zeroEx.model, zeroEx.result, s, by))));
  checks.push({ ok: noBad, text: 'Lageplan in allen Stilen und Farbgebungen ohne fehlerhafte Werte' });
  return { title: 'Stile: Lageplan wie die Skizze', checks };
}

export function testGroups() {
  return [choiceGroup(), figureGroup(), planGroup(), spaceGroup()];
}
