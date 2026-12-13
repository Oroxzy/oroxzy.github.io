// Abnahme 1 „Zeichnungen“, Funde 2, 4, 5 und 6: Systemskizze am Handy bei unbequemen Eingaben (enge und viele Lager,
// benannte Lasten nach oben, Lager mit Höhe im Massstab). Ohne Browser prüfbar wie tests-figure-pruefung.js: Die Skizze
// wird wie in app.js gezeichnet (Breite 440, Schriftfaktor wie am Handy) und das SVG ausgewertet; Textbreiten über
// textWidth aus figure.js (ausserhalb des Browsers geschätzt, gleich wie beim Setzen).
import { EXAMPLES } from './examples.js';
import { solve, resolveModel } from './statik.js';
import { renderFigure, textWidth } from './figure.js';

// Handy 375 px bei Schrift 100 / 130 / 150 % (Skizze 321 / 305 / 295 px breit), dazu breit (1000)
const HANDY = [1, 1.3, 1.5].map((zoom, i) => ({ zoom, width: 440, textScale: (440 * zoom) / [321, 305, 295][i] }));
const WIDE = { zoom: 1, width: 1000, textScale: 1 };
// Reihe von Schriftfaktoren am Handy (1.2 bis 2.4): Ob eine Beschriftung auf ein Lager rückt, hängt an wenigen Einheiten
// Textbreite, und die ist hier geschätzt, im Browser gemessen – so fällt ein Fehler, den der Prüfer bei einem Faktor
// sah, hier bei einem benachbarten auf
const SWEEP = (step) => Array.from({ length: Math.round(1.2 / step) + 1 }, (_, i) => ({ sweep: true, width: 440, textScale: 1.2 + i * step }));
const where = (c) => (c.sweep ? `Handy Faktor ${c.textScale.toFixed(2)}` : c.width === 440 ? `Handy ${Math.round(c.zoom * 100)} %` : `${c.width}`);

const beam = { E: 210000, I: 8360, A: 53.8 };
const F = (dir, value, x, name = '') => ({ kind: 'F', dir, value, x, z: null, name });
const Q = (dir, value, x1, x2, name = '') => ({ kind: 'q', dir, value, x1, x2, name });
const S = (type, x, z) => ({ type, x, ...(z !== undefined ? { z } : {}) });
const M = (L, supports, loads) => ({ title: '', axis: [{ x: 0, z: 0 }, { x: L, z: 0 }], beam, supports, loads });
// Eingaben des Prüfers (Bericht Abnahme 1, Zeichnungen)
const PROBES = {
  // Fund 2 (a): zwei Lager 0.3 m auseinander
  eng03: M(6, [S('fest', 0), S('rolle', 3), S('rolle', 3.3), S('rolle', 6)], [Q('down', 10, 0, 6)]),
  eng01: M(6, [S('fest', 0), S('rolle', 3), S('rolle', 3.1), S('rolle', 6)], [Q('down', 10, 0, 6)]),
  // Fund 2 (b), Fund 4 bei 150 %: viele kurze Abstände
  kurz: M(6, [S('fest', 0), S('rolle', 0.3), S('rolle', 5.8), S('rolle', 6)], [F('down', 12, 0.1), F('down', 7.5, 0.15), F('down', 3, 0.45), { kind: 'q', dir: 'down', value: 5, x1: 0.6, x2: 0.75, name: '' }, F('down', 20, 3), F('down', 9, 5.9)]),
  // Fund 2 (d), Fund 6: 8 Lager im 3-m-Abstand
  lager8: M(21, [0, 3, 6, 9, 12, 15, 18, 21].map((x, i) => S(i ? 'rolle' : 'fest', x)), [Q('down', 12.5, 0, 21), F('down', 40, 1.5), F('down', 40, 10.5), F('up', 15, 19.5)]),
  // Fund 2 (c): 12 Lager unregelmässig, drei davon je 0.5 m auseinander
  lager12: M(30, [0, 1, 2.2, 3, 7, 7.6, 12, 18, 18.5, 19, 26, 30].map((x, i) => S(i ? 'rolle' : 'fest', x)), [Q('down', 20, 0, 30), F('down', 100, 15), F('down', 100, 22.5)]),
  // Fund 4: Lasten nach oben mit langen Namen
  up: M(6, [S('fest', 0), S('rolle', 6)], [F('up', 20, 1, 'Windsog Dachrand'), F('up', 35.75, 3, 'Auftrieb'), F('up', 5, 5.5), Q('up', 4.2, 0, 6, 'Windsog')]),
  // Fund 5: Lager mit Höhe (Stütze, Hänger) im Massstab
  hoehe: M(6, [S('fest', 0, -1.5), S('rolle', 3, 1.2), S('rolle', 6, -0.8)], [Q('down', 10, 0, 6), F('down', 20, 4.5)]),
};
const PAPER = { hoehe: { length: 0.5, force: 20, moment: 50 } };

function draw(id, c, paper = null) {
  const model = { pivot: 'B', ...(PROBES[id] || EXAMPLES.find((e) => e.id === id).model) };
  const result = solve(model);
  const resolved = result.resolved || resolveModel(model);
  return { fig: renderFigure(result, resolved, { width: c.width, textScale: c.textScale, paper }), resolved };
}

// ---------- SVG auswerten ----------

// Texte mit sichtbarem Schriftkasten (Ober- bis Unterlänge, Breite wie figure.js), Lager-Bezug der Beschriftung und
// ihre Führungslinie (x2, y2: der Punkt, zu dem sie führt), sonst false
function parseTexts(svg) {
  const out = [];
  const stack = [];
  const re = /<g\b([^>]*)>|<\/g>|<line class="lbl-leader" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"|<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = re.exec(svg))) {
    if (m[0].startsWith('</g')) { stack.pop(); continue; }
    if (m[0].startsWith('<g')) {
      const s = m[1].match(/transform="scale\(([\d.]+)\)"/);
      stack.push({ scale: s ? Number(s[1]) : 1, ref: /class="lbl"/.test(m[1]) ? (m[1].match(/data-ref="([^"]*)"/) || [])[1] || null : null, leader: false });
      continue;
    }
    if (m[0].startsWith('<line')) {
      if (stack.length) stack[stack.length - 1].leader = { x1: Number(m[2]), y1: Number(m[3]), x2: Number(m[4]), y2: Number(m[5]) };
      continue;
    }
    const attr = (name) => (m[6].match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`)) || [])[1] ?? null;
    const scale = stack.reduce((p, g) => p * g.scale, 1);
    const size = Number(attr('font-size'));
    const text = m[7].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    const content = m[7].replace(/<tspan dy="[^"]*" font-size="[\d.]+">([^<]*)<\/tspan>/, '_$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    const weight = attr('font-weight');
    const w = textWidth(content, size, weight ? Number(weight) : undefined);
    const x = Number(attr('x'));
    const y = Number(attr('y'));
    const anchor = attr('text-anchor') || 'start';
    const x1 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    const rotated = /rotate\(/.test(attr('transform') || '');
    const box = rotated
      ? { x1: x - 0.72 * size, y1: y - w / 2, x2: x + 0.22 * size, y2: y + w / 2 }
      : { x1: x1 + 1, y1: y - 0.72 * size, x2: x1 + w - 1, y2: y + 0.22 * size };
    const group = [...stack].reverse().find((g) => g.ref);
    // inner: die innerste Gruppe (Masszahlen stehen mit ihrer Führungslinie in einer Gruppe ohne Lager-Bezug)
    out.push({ text, rotated, inner: stack[stack.length - 1] || null, size: size * scale, box: scale === 1 ? box : { x1: box.x1 * scale, y1: box.y1 * scale, x2: box.x2 * scale, y2: box.y2 * scale }, weight, ref: group ? group.ref : null, group });
  }
  return out;
}
const segmentsOfPath = (d) => {
  const pts = [...d.matchAll(/([ML])([-\d.]+),([-\d.]+)/g)].map((m) => [m[1], Number(m[2]), Number(m[3])]);
  const out = [];
  for (let i = 1; i < pts.length; i++) if (pts[i][0] === 'L') out.push({ x1: pts[i - 1][1], y1: pts[i - 1][2], x2: pts[i][1], y2: pts[i][2] });
  return out;
};
const segmentsOfLines = (svg) => [...svg.matchAll(/<line\b[^>]*?x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)]
  .map((m) => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) }));
// Trägerachse
const beamSegments = (svg) => [...svg.matchAll(/<path class="axis-base" d="([^"]*)"/g)].flatMap((m) => segmentsOfPath(m[1]));
// Lagersymbole: Dreieck, Rollen- und Bodenlinie, Schraffur, Wand; dazu Stützen und Hänger
function supportShapes(svg) {
  const out = [];
  for (const m of svg.matchAll(/<g class="drag" data-drag="S:(\d+)" data-ref="S:\d+">([\s\S]*?)<\/g>/g)) {
    const segs = [...[...m[2].matchAll(/<path d="([^"]*)"/g)].flatMap((p) => segmentsOfPath(p[1])), ...segmentsOfLines(m[2])];
    out.push({ index: Number(m[1]), segs });
  }
  for (const m of svg.matchAll(/<line data-ref="S:(\d+)" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)) {
    out.push({ index: Number(m[1]), segs: [{ x1: Number(m[2]), y1: Number(m[3]), x2: Number(m[4]), y2: Number(m[5]) }], member: true });
  }
  return out;
}
// Länge der Strecke im Kasten (Liang–Barsky)
function inside(s, b) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, s.x1 - b.x1], [dx, b.x2 - s.x1], [-dy, s.y1 - b.y1], [dy, b.y2 - s.y1]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return 0; } else {
      const t = q / p;
      if (p < 0) { if (t > t1) return 0; if (t > t0) t0 = t; } else { if (t < t0) return 0; if (t < t1) t1 = t; }
    }
  }
  return Math.max(0, t1 - t0) * Math.hypot(dx, dy);
}

// ---------- Prüfungen ----------

export function figureAbnahmeChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const ids = EXAMPLES.map((e) => e.id);

  // Fund 2: Jeder Lagername steht bei seinem Lager – näher bei ihm als bei jedem anderen, die Namen in derselben
  // Reihenfolge wie die Lager und am Symbol: höchstens 32 Einheiten daneben, auf der Seite des Trägers höchstens eine
  // Schriftgrösse über dem Lagerpunkt, auf der Seite des Symbols höchstens 2.5 Schriftgrössen unter dessen Ende (neben
  // dem Pfeil der Lagerkraft); steht er weiter weg, führt eine Führungslinie zu seinem Lager. Bisher: „C“ am Pfeil von
  // B_z (eng03), „B“ unter A (kurz), Folge „A C B D … I H“ (lager12), Namen über dem Lastblock (lager8).
  const nameBad = [];
  const nameCases = [];
  for (const c of [...HANDY, WIDE]) for (const id of ['eng03', 'eng01', 'kurz', 'lager8', 'lager12', ...ids]) nameCases.push({ id, c });
  for (const c of SWEEP(0.08)) for (const id of ['eng03', 'kurz', 'lager8', 'lager12']) nameCases.push({ id, c });
  {
    for (const { id, c } of nameCases) {
      const { fig, resolved } = draw(id, c);
      const texts = parseTexts(fig.svg);
      const shapes = supportShapes(fig.svg);
      const placed = [];
      resolved.supports.forEach((s, i) => {
        const name = texts.find((t) => t.ref === `S:${i}` && t.weight === '700' && t.text === s.name);
        if (!name) { nameBad.push(`${id} ${where(c)}: ${s.name} fehlt`); return; }
        const cx = (name.box.x1 + name.box.x2) / 2;
        placed.push({ name: s.name, cx, x: s.x });
        const sx = fig.layout.X(s.x);
        if (name.group.leader) {
          if (Math.abs(name.group.leader.x2 - sx) > 1) nameBad.push(`${id} ${where(c)}: Führungslinie von ${s.name} nicht zu seinem Lager`);
          return;
        }
        const nearest = resolved.supports.reduce((best, o) => (Math.abs(fig.layout.X(o.x) - cx) < Math.abs(fig.layout.X(best.x) - cx) ? o : best), s);
        if (nearest !== s && Math.abs(fig.layout.X(nearest.x) - cx) < Math.abs(sx - cx) - 0.5) nameBad.push(`${id} ${where(c)}: ${s.name} näher bei ${nearest.name}`);
        const segs = shapes.filter((sh) => sh.index === i && !sh.member).flatMap((sh) => sh.segs);
        const sb = { x1: Math.min(...segs.map((g) => Math.min(g.x1, g.x2))), x2: Math.max(...segs.map((g) => Math.max(g.x1, g.x2))), y1: Math.min(...segs.map((g) => Math.min(g.y1, g.y2))), y2: Math.max(...segs.map((g) => Math.max(g.y1, g.y2))) };
        const gapX = Math.max(0, sb.x1 - name.box.x2, name.box.x1 - sb.x2);
        const hanging = s.z > s.axisZ + 1e-9;
        const beamSide = hanging ? name.box.y1 - sb.y2 : sb.y1 - name.box.y2;
        const symbolSide = hanging ? sb.y1 - name.box.y2 : name.box.y1 - sb.y2;
        if (gapX > 32 || beamSide > name.size || symbolSide > 2.5 * name.size) nameBad.push(`${id} ${where(c)}: ${s.name} ${gapX > 32 ? `${gapX.toFixed(0)} neben` : beamSide > name.size ? `${beamSide.toFixed(0)} über` : `${symbolSide.toFixed(0)} unter`} dem Symbol`);
      });
      const order = [...placed].sort((a, b) => a.cx - b.cx).map((p) => p.name).join('');
      const want = [...placed].sort((a, b) => a.x - b.x).map((p) => p.name).join('');
      if (order !== want) nameBad.push(`${id} ${where(c)}: Folge ${order} statt ${want}`);
    }
  }
  add(!nameBad.length, `Lagernamen bei ihrem Lager und in der Reihenfolge der Lager (enge und viele Lager, alle Beispiele; Handy 100/130/150 %, 1000; Schriftfaktor 1.2–2.4)${nameBad.length ? ` – ${nameBad.slice(0, 10).join(', ')}${nameBad.length > 10 ? ` (+${nameBad.length - 10})` : ''}` : ''}`);

  // Fund 4: keine Beschriftung auf der Trägerachse (bisher „Windsog Dachrand“ mitten auf dem Träger, mit Papierfläche
  // darunter; bei 150 % „F₃“ in kurz)
  // Fund 5 und 6: keine Beschriftung auf einem Lagersymbol, seiner Schraffur oder Stütze (bisher „1.40 cm“ auf Lager C
  // im Massstab, „F₃ = 15.00 kN“ quer über zwei Lager in lager8)
  const onBeam = [];
  const onSupport = [];
  const cases = [];
  for (const c of [...HANDY, WIDE]) {
    for (const id of [...ids, 'eng03', 'kurz', 'lager8', 'lager12', 'up']) cases.push({ id, c, paper: null });
    for (const id of ['hoehe', 'demo', 'zweifeld', 'kragarm-q']) cases.push({ id, c, paper: PAPER[id] || { length: 0.5, force: 10, moment: 20 } });
    cases.push({ id: 'hoehe', c, paper: null });
  }
  for (const c of SWEEP(0.04)) {
    cases.push({ id: 'lager8', c, paper: null });
    cases.push({ id: 'hoehe', c, paper: PAPER.hoehe });
  }
  for (const c of SWEEP(0.08)) for (const id of ['up', 'kurz']) cases.push({ id, c, paper: null });
  for (const { id, c, paper } of cases) {
    const { fig } = draw(id, c, paper);
    const texts = parseTexts(fig.svg);
    const beamSegs = beamSegments(fig.svg);
    const shapes = supportShapes(fig.svg);
    const tag = `${id}${paper ? ' Massstab' : ''} ${where(c)}`;
    for (const t of texts) {
      if (beamSegs.some((s) => inside(s, t.box) > 1)) onBeam.push(`${tag}: „${t.text}“`);
      const hit = shapes.find((sh) => sh.segs.some((s) => inside(s, t.box) > 1));
      if (hit) onSupport.push(`${tag}: „${t.text}“ auf ${hit.member ? 'Stütze' : 'Lager'} ${String.fromCharCode(65 + hit.index)}`);
    }
  }
  add(!onBeam.length, `Keine Beschriftung auf der Trägerachse (Lasten nach oben mit Namen, enge Lasten, alle Beispiele; Handy 100/130/150 %, 1000; beide auch bei Schriftfaktor 1.2–2.4)${onBeam.length ? ` – ${onBeam.slice(0, 8).join(', ')}` : ''}`);
  add(!onSupport.length, `Keine Beschriftung auf Lagersymbol, Schraffur oder Stütze (8 und 12 Lager, Lager mit Höhe im Massstab, alle Beispiele; 8 Lager und Höhe im Massstab bei Schriftfaktor 1.2–2.4)${onSupport.length ? ` – ${onSupport.slice(0, 8).join(', ')}${onSupport.length > 8 ? ` (+${onSupport.length - 8})` : ''}` : ''}`);

  // Fund 4 und 6 im Einzelnen: die benannte Last und F₃ stehen noch in der Skizze (voll oder mit Namen)
  const present = [];
  for (const c of HANDY) {
    const up = parseTexts(draw('up', c).fig.svg).map((t) => t.text);
    if (!up.some((s) => s.startsWith('Windsog Dachrand'))) present.push(`up ${where(c)}: Windsog Dachrand`);
    const l8 = parseTexts(draw('lager8', c).fig.svg).map((t) => t.text);
    if (!l8.some((s) => s.startsWith('F3'))) present.push(`lager8 ${where(c)}: F₃`);
    // Höhenmasse voll oder, wo neben dem Lager kein Platz ist, ohne „cm“ (wie die anderen Kurzformen)
    const h = parseTexts(draw('hoehe', c, PAPER.hoehe).fig.svg).map((t) => t.text);
    for (const want of ['2.40', '1.60', '1.40']) if (!h.includes(`${want} cm`) && !h.includes(want)) present.push(`hoehe ${where(c)}: ${want} cm`);
  }
  // Fund 5, Gegenprobe: Die Höhenmasse, die dem Lager ausweichen, bleiben bei ihrem Mass – neben ihm (höchstens eine
  // Zeile darüber oder darunter, nahe der Masslinie) oder mit einer Führungslinie zu ihm – und von oben nach unten in
  // der Folge der Masse (sonst liest man 1.60 und 1.40 vertauscht)
  const dimBad = [];
  for (const c of [...HANDY, WIDE, ...SWEEP(0.08)]) {
    for (const [paper, want] of [[PAPER.hoehe, ['2.40', '1.60', '1.40']], [null, ['1.20', '0.80', '0.70']]]) {
      const svg = draw('hoehe', c, paper).fig.svg;
      const tag = `hoehe${paper ? ' Massstab' : ''} ${where(c)}`;
      const chain = [...svg.matchAll(/<line class="dim-line" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)]
        .map((m) => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) }))
        .find((g) => Math.abs(g.x1 - g.x2) < 0.01 && Math.abs(g.y1 - g.y2) > 1);
      if (!chain) { dimBad.push(`${tag}: Höhenmass fehlt`); continue; }
      const dx = chain.x1;
      const levels = [...new Set([...svg.matchAll(/<line class="dim-ext" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)]
        .filter((m) => m[2] === m[4] && Math.max(Number(m[1]), Number(m[3])) >= dx)
        .map((m) => Number(m[2])))].sort((a, b) => a - b);
      if (levels.length !== want.length + 1) { dimBad.push(`${tag}: ${levels.length} Höhen statt ${want.length + 1}`); continue; }
      const texts = parseTexts(svg);
      const at = [];
      want.forEach((v, i) => {
        const ya = levels[i];
        const yb = levels[i + 1];
        const t = texts.find((x) => x.text === v || x.text === `${v} cm`);
        if (!t) { dimBad.push(`${tag}: ${v} fehlt`); return; }
        const cy = (t.box.y1 + t.box.y2) / 2;
        const l = t.inner && t.inner.leader;
        if (l) {
          if (Math.abs(l.x2 - dx) > 1.5 || l.y2 < ya - 0.5 || l.y2 > yb + 0.5) dimBad.push(`${tag}: Führungslinie von ${t.text} nicht zu seinem Mass`);
          at.push(l.y2);
          return;
        }
        const gap = Math.max(0, t.box.x1 - dx, dx - t.box.x2);
        if (cy < ya - 1.3 * t.size || cy > yb + 1.3 * t.size || gap > 16 + (t.rotated ? t.size : 0)) dimBad.push(`${tag}: ${t.text} nicht bei seinem Mass`);
        at.push(cy);
      });
      if (at.length === want.length && at.some((y, i) => i && y <= at[i - 1])) dimBad.push(`${tag}: Folge der Höhenmasse vertauscht`);
    }
  }
  add(!dimBad.length, `Höhenmasse bei ihrem Mass oder mit Führungslinie dorthin, in der Folge der Masse (Lager mit Höhe, mit und ohne Massstab; Handy 100/130/150 %, 1000, Schriftfaktor 1.2–2.4)${dimBad.length ? ` – ${dimBad.slice(0, 8).join(', ')}${dimBad.length > 8 ? ` (+${dimBad.length - 8})` : ''}` : ''}`);

  add(!present.length, `Beschriftungen bleiben vollständig (Windsog Dachrand, F₃, Höhenmasse 2.40/1.60/1.40 cm, auch als Kurzform)${present.length ? ` – fehlt: ${present.join(', ')}` : ''}`);

  return checks;
}
