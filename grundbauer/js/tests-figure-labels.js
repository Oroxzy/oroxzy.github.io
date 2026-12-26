// Beschriftung der grossen Skizzen in engen und reich beschrifteten Fällen (Prüfrunde 19.12.2026): Keine Angabe fehlt
// still, keine steht halb da, keine ist durchgestrichen. Was in der Skizze keinen Platz hat, steht in der Liste darunter.
import { EXAMPLES } from './examples.js';
import { plainText, textBox, textWidth, segmentHitsBox } from './figure.js';
import { solveAny, drawAny } from './tests-drawing.js';
import { clone, activeLayers, passiveLayers, SKETCH_STYLES, suggestAnchors } from './model.js';
import { fixed } from '../shared/format.js';
import { setLanguage, lang } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const WIDTHS = [264, 322, 700, 1100]; // 264 und 322 px: Skizzenbreite auf Handys mit 320 und 375 px

// ---- Modelle: Beispiele und daraus abgeleitete enge Fälle
const example = (id, change = () => {}) => {
  const model = clone(EXAMPLES.find((e) => e.id === id).model);
  change(model);
  return solveAny(model);
};
const layer = (id, side, h, gamma, phi, c = 0) => ({ id, side, h, gamma, phi, c, ME: null });
const twelve = (m) => {
  Object.assign(m, { H: 14, gws: 5.35, q: 33.3 });
  m.layers = [0.4, 2.1, 0.3, 1.2, 0.6, 1.9, 0.5, 1.4, 0.8, 2.2, 0.7, 1.9].map((h, i) => layer(i + 1, 'active', h, 18 + (i % 5) * 0.75, 20.5 + ((i * 7) % 18), (i % 3) * 7.5));
};
const fourPassive = (m) => {
  m.layers = [...m.layers.filter((l) => l.side === 'active'), layer(21, 'passive', 0.4, 19, 28), layer(22, 'passive', 0.3, 20, 30, 5), layer(23, 'passive', 0.8, 21, 32), layer(24, 'passive', 0.5, 20, 34)];
};
const thinWall = (m) => {
  m.H = 1.2;
  Object.assign(m.wall, { hW: 120, bWtop: 12, bW: 15, bL: 10, bR: 60, hFL: 15, hFM: 18, hFR: 15 });
  m.layers = [layer(1, 'active', 1.2, 20, 30), layer(2, 'active', 2, 20, 32.5), layer(3, 'passive', 0.3, 20, 32.5)];
};
const threeBerms = (m) => {
  Object.assign(m, { H: 18, gws: 12 });
  m.slope.angle = 60;
  m.slope.berms = [{ z: 4, b: 1.5, angle: 55 }, { z: 9, b: 3, angle: 45 }, { z: 14, b: 1, angle: 70 }];
  m.layers = [layer(1, 'active', 3, 19, 32, 15), layer(2, 'active', 6, 20, 30, 20), layer(3, 'active', 1, 19, 22, 12), layer(4, 'active', 20, 21, 34, 25)];
};

// ---- Lesen der SVG-Zeichenkette
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
const numAttr = (tag, name) => Number(attr(tag, name));
const textsOf = (svg) => [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => {
  const text = m[2].replace(/<[^>]+>/g, '').replace(/\u200b/g, '').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  const size = numAttr(m[1], 'font-size');
  const [x, y] = [numAttr(m[1], 'x'), numAttr(m[1], 'y')];
  const b = textBox(x, y, textWidth(text, size, Number(attr(m[1], 'font-weight')) || 0), size, attr(m[1], 'text-anchor') || 'start', 0);
  // um −90° gedrehte Zahlen (Höhenmasse): Drehung um (x, y)
  const turned = /rotate\(-90/.test(attr(m[1], 'transform') || '');
  const box = turned ? { x0: x + (b.y0 - y), x1: x + (b.y1 - y), y0: y - (b.x1 - x), y1: y - (b.x0 - x) } : b;
  return { at: m.index, cls: attr(m[1], 'class') || '', raw: m[2], text, size, box };
});
const linesOf = (svg, cls) => [...svg.matchAll(new RegExp(`<line\\b[^>]*class="(?:[^"]* )?(?:${cls})(?: [^"]*)?"[^>]*>`, 'g'))]
  .filter((m) => !/gb-dim-leader/.test(m[0])).map((m) => ['x1', 'y1', 'x2', 'y2'].map((k) => numAttr(m[0], k)));
const platesOf = (svg) => [...svg.matchAll(/<rect\b[^>]*class="(?:[^"]* )?gb-plate(?: [^"]*)?"[^>]*>/g)].map((m) => {
  const [x, y] = [numAttr(m[0], 'x'), numAttr(m[0], 'y')];
  return { end: m.index + m[0].length, x0: x, y0: y, x1: x + numAttr(m[0], 'width'), y1: y + numAttr(m[0], 'height') };
});
const pointsOf = (svg, cls) => [...svg.matchAll(new RegExp(`<poly(?:gon|line)\\b[^>]*class="(?:[^"]* )?${cls}(?: [^"]*)?"[^>]*>`, 'g'))]
  .flatMap((m) => (attr(m[0], 'points') || '').trim().split(/\s+/).map((p) => p.split(',').map(Number)));
const spanOf = (list) => Math.max(...list) - Math.min(...list);
const inner = (box, by) => ({ x0: box.x0 + by, y0: box.y0 + by, x1: box.x1 - by, y1: box.y1 - by });

// alle Fassungen eines Falls; `find(svg, view)` gibt Mängel zurück
const sweep = (solved, find, { widths = WIDTHS, styles = SKETCH_STYLES, views = [{}] } = {}) => {
  const bad = [];
  for (const width of widths) {
    for (const style of styles) {
      for (const view of views) {
        const found = find(drawAny(solved, { width, style, ...view }), { width, style, ...view });
        for (const text of found) bad.push(`${width} px, ${style}${view.print ? ', Druck' : ''}: ${text}`);
      }
    }
  }
  return bad;
};
const verdict = (bad, text) => check(!bad.length, `${text}${bad.length ? ` – ${bad.length}× z. B. ${bad.slice(0, 3).join('; ')}` : ''}`);
const SCREEN_AND_PRINT = [{}, { print: true }];

const layerLine = (l, nr) => `${nr}: γ = ${plainText(l.gamma)} · φ = ${plainText(l.phi)}°${l.c > 0 ? ` · c = ${plainText(l.c)}` : ''}`;
// Kennwerte jeder Schicht vollständig, in der Skizze (eine Zeile oder gestapelt) oder in der Liste darunter
const layerIssues = (solved) => (svg) => {
  const all = textsOf(svg).map((t) => t.text);
  const joined = ` ${all.join(' · ')} ·`;
  const wanted = new Map();
  for (const list of [activeLayers(solved.model), passiveLayers(solved.model)]) {
    list.forEach((l, i) => { const line = layerLine(l, i + 1); wanted.set(line, (wanted.get(line) || 0) + 1); });
  }
  const bad = [];
  for (const [line, n] of wanted) if (joined.split(`${line} ·`).length - 1 < n) bad.push(`„${line}“ fehlt`);
  for (const t of all) if (/^(?:\D+ )?\d+: φ/.test(t)) bad.push(`halbe Kennwerte „${t}“`);
  return bad;
};
// Masszahlen: von keiner Masslinie und keiner Hilfslinie gekreuzt
const crossedNumbers = (svg) => {
  const lines = linesOf(svg, 'dim-line|dim-ext');
  return textsOf(svg).filter((t) => /dim-text|gb-sl-ratio-text/.test(t.cls)).filter((t) => lines.some((l) => segmentHitsBox(l, inner(t.box, 1.2)))).map((t) => `Linie durch „${t.text}“`);
};
const missingTexts = (svg, list) => { const all = textsOf(svg).map((t) => t.text); return list.filter((w) => !all.some((t) => (w instanceof RegExp ? w.test(t) : t === w))).map((w) => `„${w}“ fehlt`); };

export async function testGroups() {
  const groups = [];
  const before = lang();
  setLanguage('de', { store: false });
  try {
    const manyLayers = example('kohaesion-gws', twelve);
    const passives = example('passiv', fourPassive);
    const thin = example('stuetzmauer', thinWall);
    const wide = example('stuetzmauer-sohle-nocke', (m) => { m.gws = 2.3; m.wall.bR = 900; });
    const berms = example('boeschung-berme', threeBerms);
    const footing = example('fundament-einzel-ausmitte', (m) => { m.footing.el = 0.2; });
    {
      const checks = [];
      for (const [name, solved] of [['stuetzmauer', example('stuetzmauer')], ['passiv', example('passiv')], ['vier passive Schichten', passives], ['zwölf Schichten', manyLayers], ['dünne Wand', thin], ['kohaesion-gws', example('kohaesion-gws')]]) {
        checks.push(verdict(sweep(solved, layerIssues(solved), { views: SCREEN_AND_PRINT }), `${name}: Kennwerte jeder Schicht vollständig in der Skizze oder in der Liste darunter`));
      }
      const passive = textsOf(drawAny(passives, { width: 322, style: 'hatch' })).filter((t) => t.cls.includes('gb-layer-row')).map((t) => t.text);
      checks.push(check(passive.filter((t) => /^passiv \d: γ = /.test(t)).length >= 3, `Liste kennzeichnet passive Schichten: ${passive.join(' | ')}`));
      setLanguage('en', { store: false });
      const english = textsOf(drawAny(passives, { width: 322, style: 'hatch' })).filter((t) => t.cls.includes('gb-layer-row')).map((t) => t.text);
      checks.push(check(english.some((t) => /^passive 1: γ = /.test(t)) && !english.some((t) => /^passiv /.test(t)), `englisch: ${english.join(' | ')}`));
      setLanguage('de', { store: false });
      groups.push({ title: 'Skizzen-Beschriftung: Bodenschichten', checks });
    }
    {
      const checks = [];
      const ends = ({ ep }) => [ep.active, ep.passive].filter((p) => p && p.parts && p.parts.length).flatMap((p) => {
        const bottom = p.parts[p.parts.length - 1].eBottom;
        return [bottom, Math.max(...p.parts.flatMap((x) => [x.eTop, x.eBottom]))];
      }).map((v) => fixed(v, 2));
      for (const [name, solved] of [['vier passive Schichten', passives], ['zwölf Schichten', manyLayers], ['dünne Wand', thin], ['stuetzmauer', example('stuetzmauer')]]) {
        checks.push(verdict(sweep(solved, (svg) => missingTexts(svg, ends(solved)), { views: SCREEN_AND_PRINT }), `${name}: Endwert unten und grösster Wert stehen an der Druckfigur`));
      }
      // gezeichnet ist der Erdwiderstand mit dem Anteil der Kohäsion (Streifen e_c an der Achse)
      const every = passives.ep.passive.parts.map((p) => fixed(p.eBottom + (p.sigmaC || 0), 2));
      checks.push(verdict(sweep(passives, (svg) => missingTexts(svg, every)), `vier passive Schichten: alle unteren Randwerte (${every.join(', ')})`));
      checks.push(verdict(sweep(manyLayers, (svg) => {
        const dots = [...svg.matchAll(/<circle class="gb-res gb-ord-dot" cx="([\d.-]+)" cy="([\d.-]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
        const leaders = linesOf(svg, 'gb-ord-leader');
        return leaders.length && leaders.every((l) => dots.some(([x, y]) => Math.hypot(x - l[0], y - l[1]) < 0.2)) ? [] : [`${leaders.length} Hinweislinien, ${dots.length} Punkte`];
      }, { widths: [264, 322] }), 'versetzte Randwerte: Hinweislinie mit Punkt an ihrer Stelle'));
      checks.push(verdict(sweep(manyLayers, (svg, { width }) => { const w = spanOf(pointsOf(svg, 'gb-area-active').map((p) => p[0])); return w >= 0.2 * width ? [] : [`Figur ${w.toFixed(1)} px breit`]; }, { widths: [264, 322] }), 'zwölf Schichten am Handy: Druckfigur nimmt mindestens ein Fünftel der Breite ein'));
      groups.push({ title: 'Skizzen-Beschriftung: Randwerte der Druckfigur', checks });
    }
    {
      const checks = [];
      for (const [name, solved] of [['dünne Wand', thin], ['breite Sohle', wide], ['stuetzmauer', example('stuetzmauer')]]) {
        const { bL, bW, bR } = solved.model.wall;
        const values = [bL, bW, bR, bL + bW + bR].map((v) => new RegExp(`^(?:b = )?${fixed(v / 100, 2).replace('.', '\\.')}$`));
        checks.push(verdict(sweep(solved, (svg) => [...missingTexts(svg, values), ...crossedNumbers(svg)], { views: SCREEN_AND_PRINT }), `${name}: alle Teilmasse und die Summe der Sohle, keine Zahl durchgestrichen`));
      }
      groups.push({ title: 'Skizzen-Beschriftung: Masskette der Sohle', checks });
    }
    {
      const checks = [];
      for (const [name, solved] of [['boeschung-berme', example('boeschung-berme')], ['drei Bermen', berms]]) {
        checks.push(verdict(sweep(solved, crossedNumbers, { views: SCREEN_AND_PRINT }), `${name}: keine Masszahl und keine Neigungszahl von einer Masslinie oder Hilfslinie gekreuzt`));
        const { H, slope } = solved.model;
        checks.push(verdict(sweep(solved, (svg, { width }) => {
          const line = textsOf(svg).map((t) => t.text).join(' ');
          const bad = missingTexts(svg, [`H = ${fixed(H, 2)}`, /^L = \d/]);
          slope.berms.forEach((bm, i) => { if (!line.includes(`z${i + 1} = ${fixed(bm.z, 2)}, b${i + 1} = ${fixed(bm.b, 2)}`)) bad.push(`Textzeile der Berme ${i + 1} fehlt`); });
          if ((line.match(/\d: \d+\.\d\d × \d+\.\d\d/g) || []).length !== slope.berms.length + 1) bad.push('Textzeilen der Teile unvollständig');
          const ground = pointsOf(svg, 'gb-terrain');
          if (spanOf(ground.map((p) => p[0])) < 0.75 * width) bad.push(`Gelände nur ${spanOf(ground.map((p) => p[0])).toFixed(0)} px breit`);
          return bad;
        }, { widths: [280, 322] }), `${name} am Handy: H und L als Masslinien, Einzelmasse als Text, Zeichnung nutzt die Breite`));
      }
      const tall = spanOf(pointsOf(drawAny(berms, { width: 322, style: 'hatch' }), 'gb-terrain').map((p) => p[1]));
      checks.push(check(tall >= 105, `drei Bermen, 322 px: Böschung ${tall.toFixed(0)} px hoch (mindestens 105)`));
      // eigener Gleitkreis: Die Radiuslinien laufen nicht durch „a = 1.00“
      const bad = [];
      for (const [x, y] of [[-2, 12], [0, 12], [-1, 14]]) {
        for (const R of [6, 8.5, 11]) {
          const own = example('boeschung-gws-auflast', (m) => { m.slope.ownCircle = { x, y, R }; });
          bad.push(...sweep(own, (svg) => {
            const a = textsOf(svg).find((t) => /^a = /.test(t.text));
            return a && linesOf(svg, 'gb-sl-radius|gb-sl-own-radius').some((l) => segmentHitsBox(l, inner(a.box, 1))) ? [`M (${x} | ${y}), R ${R}: Radius durch „${a.text}“`] : [];
          }, { widths: [322, 724, 1100], styles: ['hatch', 'sepia'] }));
        }
      }
      checks.push(verdict(bad, 'eigener Gleitkreis: Radiuslinien laufen neben „a = …“ vorbei'));
      groups.push({ title: 'Skizzen-Beschriftung: Böschung', checks });
    }
    {
      const checks = [];
      // Kraft und Hebel: Schild auch in der einfachen Skizze (Kanten der Druckfigur strichen sie durch)
      for (const id of ['start', 'passiv', 'kohaesion-gws', 'spundwand-anker']) {
        checks.push(verdict(sweep(example(id), (svg) => {
          const plates = platesOf(svg);
          const forces = textsOf(svg).filter((t) => t.cls.includes('gb-force'));
          return forces.length && forces.every((t) => plates.some((p) => p.end === t.at)) ? [] : ['Kraft ohne Schild'];
        }, { styles: ['simple'] }), `${id}, einfach: Kraftbeschriftung auf einem Schild`));
      }
      // überlagert: Das Schild der Kraft löscht kein Stück der Bezugsachse
      checks.push(verdict(sweep(example('passiv'), (svg) => {
        const axes = linesOf(svg, 'gb-axis-line');
        return axes.length && !platesOf(svg).some((p) => axes.some((l) => segmentHitsBox(l, inner(p, 1)))) ? [] : ['Schild auf der Bezugsachse'];
      }, { widths: [322, 700, 724, 1100, 1280], views: [{ pressure: 'overlay' }] }), 'passiv, überlagert: Bezugsachse bleibt ganz'));
      checks.push(verdict(sweep(example('kohaesion-gws'), (svg) => { const n = textsOf(svg).filter((t) => /(?:^|: )ec = 9\.41$/.test(t.text)).length; return n === 1 ? [] : [`e_c = 9.41 steht ${n}×`]; }, { views: SCREEN_AND_PRINT }), 'kohaesion-gws: e_c steht in jeder Breite (Streifen oder Liste)'));
      const minimum = example('kohaesion-mindesterddruck');
      // die Strichlinie endet an der Kreuzung mit dem Erddruck mit Kohäsion, also am letzten Teil mit Mindesterddruck
      const value = fixed(minimum.ep.active.parts.filter((p) => p.governs === 'min').at(-1).min.bottom, 2);
      checks.push(verdict(sweep(minimum, (svg) => missingTexts(svg, [new RegExp(`^(?:\\d: )?(?:Mindesterddruck|min) ${value.replace('.', '\\.')}$`)]), { views: SCREEN_AND_PRINT }), `kohaesion-mindesterddruck: Strichlinie mit Name und Endwert ${value}`));
      checks.push(verdict(sweep(minimum, (svg) => missingTexts(svg, [/^(?:Mindesterddruck|min)$/]), { views: [{ pressure: 'cohesion' }] }), 'kohaesion-mindesterddruck, Kohäsion integriert: Name steht weiterhin'));
      groups.push({ title: 'Skizzen-Beschriftung: Kräfte und Kohäsion', checks });
    }
    {
      const checks = [];
      checks.push(verdict(sweep(example('spundwand-fall4'), (svg) => {
        const m = /<g class="gb-water-mark"><path d="M([-\d.]+),([-\d.]+)h10/.exec(svg);
        if (!m) return ['GWS-Zeichen fehlt'];
        const [x, y] = [Number(m[1]), Number(m[2])];
        const body = linesOf(svg, 'gb-anchor-body');
        return body.length && !body.some((l) => segmentHitsBox(l, { x0: x - 3, y0: y - 2.5, x1: x + 13, y1: y + 16 })) ? [] : ['Verpresskörper auf dem GWS-Zeichen'];
      }, { widths: [322, 700, 1100, 1280], views: SCREEN_AND_PRINT }), 'spundwand-fall4: GWS-Zeichen neben dem Verpresskörper'));
      // Abnahme 24.12.2026: Bei fünf Ankern lag das Dreieck auf „A₁“
      const five = example('spundwand-mehrfach').model;
      Object.assign(five, { H: 14, gws: 4, T: 6, layers: [{ ...five.layers[0], h: 30, gamma: 20, phi: 32.5, c: 0 }] });
      five.sheetPile.anchors = suggestAnchors(14, 5);
      checks.push(verdict(sweep(solveAny(five), (svg) => {
        const m = /<g class="gb-water-mark"><path d="M([-\d.]+),([-\d.]+)h10/.exec(svg);
        const names = textsOf(svg).filter((t) => /^A\d/.test(t.text));
        if (!m || names.length < 5) return ['GWS-Zeichen oder Ankernamen fehlen'];
        const [x, y] = [Number(m[1]), Number(m[2])];
        return names.filter((t) => t.box.x0 < x + 10 && t.box.x1 > x && t.box.y0 < y + 14 && t.box.y1 > y).map((t) => `GWS-Zeichen auf „${t.text}“`);
      }, { widths: [724, 1100, 1280] }), 'fünf Anker: GWS-Zeichen neben den Ankernamen'));
      for (const code of ['de', 'en']) {
        setLanguage(code, { store: false });
        const raw = [];
        for (const solved of [footing, ...EXAMPLES.map((ex) => solveAny(ex.model))]) {
          raw.push(...sweep(solved, (svg) => textsOf(svg).filter((t) => /[_{}]/.test(t.text)).map((t) => `„${t.text}“`), { widths: [322, 1100], styles: ['simple', 'hatch'] }));
        }
        checks.push(verdict(raw, `${code}: kein roher Unterstrich in den grossen Skizzen`));
        const note = textsOf(drawAny(footing, { width: 1100, style: 'hatch' })).find((t) => t.cls.includes('gb-ft-note') && /\bel\b/.test(t.text));
        checks.push(check(note && /<tspan[^>]*>l<\/tspan>/.test(note.raw), `${code}: Hinweis mit e und tiefgestelltem l${note ? ` („${note.text}“)` : ''}`));
        checks.push(verdict(sweep(footing, (svg, { width }) => textsOf(svg).filter((t) => t.cls.includes('gb-foot') && (t.box.x0 < 0 || t.box.x1 > width)).map((t) => `„${t.text}“ ausserhalb`), { widths: [280, 322] }), `${code}: Einheitenzeile des Fundaments ganz im Bild`));
      }
      // Enge Fälle: keine Schrift übereinander, keine ausserhalb, keine unter 11 px (englisch: längere Wörter)
      for (const [name, solved] of [['zwölf Schichten', manyLayers], ['vier passive Schichten', passives], ['dünne Wand', thin], ['breite Sohle', wide], ['drei Bermen', berms], ['passiv', example('passiv')]]) {
        for (const code of ['de', 'en']) {
          setLanguage(code, { store: false });
          checks.push(verdict(sweep(solved, (svg, { width }) => {
            const list = textsOf(svg);
            const out = list.filter((t) => t.size < 11 || t.box.x0 < -0.5 || t.box.x1 > Math.max(width, 280) + 0.5 || t.box.y0 < -0.5).map((t) => `„${t.text}“ ausserhalb oder zu klein`);
            list.forEach((a, i) => { for (const b of list.slice(i + 1)) if (Math.min(a.box.x1, b.box.x1) - Math.max(a.box.x0, b.box.x0) > 1.5 && Math.min(a.box.y1, b.box.y1) - Math.max(a.box.y0, b.box.y0) > 2.5) out.push(`„${a.text}“ auf „${b.text}“`); });
            return out;
          // Stile ohne Serifen: textWidth misst hier im Browser die serifenlose Schrift
          }, { styles: ['simple', 'hatch', 'accent'] }), `${name}, ${code}: Schrift ab 11 px, im Bild und ohne Überdeckung`));
        }
      }
      groups.push({ title: 'Skizzen-Beschriftung: Zeichen, Einheiten und enge Fälle', checks });
    }
  } finally {
    setLanguage(before, { store: false });
  }
  return groups;
}
