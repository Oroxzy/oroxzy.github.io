// Tests der Systemskizze (figure.js): alle Beispiele, Verweise, Abbildung, Farben, Kurszeichen (Dreiecke, „//“),
// Reaktionen, Lasten, Markierungen, Vorschau, Sprache.
import { drawFigure, zoomAt, barState, forceText, isDisplayZero, dimText } from './figure.js';
import { solveTruss } from './truss-core.js';
import { EXAMPLES } from './examples.js';
import { COLORS as FC, barColor, barColorDark, BAR_MODE_LOAD } from './colors.js';
import { setLanguage, lang } from './i18n.js';
import { clone } from './model.js';
import { length as lengthText } from '../shared/format.js';

const WIDTHS = [440, 800, 1400];
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const count = (text, needle) => text.split(needle).length - 1;
const fin2 = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const byId = (id) => EXAMPLES.find((e) => e.id === id);
const solvable = EXAMPLES.filter((e) => e.expected && e.expected.N && e.expected.R);

function model({ nodes, bars, supports = [], loads = [] }) {
  return {
    v: 1,
    title: '',
    nodes: nodes.map(([x, z], id) => ({ id, x, z, name: '' })),
    bars: bars.map(([a, b], id) => ({ id, a, b, name: '' })),
    supports: supports.map(([node, kind, side]) => ({ node, kind, side })),
    loads: loads.map(([node, F, angle, pull], id) => ({ id, node, F, angle, name: '', ...(pull ? { pull: true } : {}) })),
  };
}

// Viereck ohne Diagonale: labil
const square = () => model({
  nodes: [[0, 0], [4, 0], [4, 3], [0, 3]],
  bars: [[0, 1], [1, 2], [2, 3], [3, 0]],
  supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']],
  loads: [[2, 10, 180]],
});

// Einfaches Trapez ohne eigene Namen (Knoten 0–6, Stäbe 0–10)
const trapez = () => model({
  nodes: [[0, 0], [2, 2.5], [4, 0], [6, 2.5], [8, 0], [10, 2.5], [12, 0]],
  bars: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 4], [3, 5], [4, 5], [4, 6], [5, 6]],
  supports: [[0, 'fest', 'unten'], [6, 'los', 'unten']],
  loads: [[1, 10, 270], [3, 10, 270], [5, 10, 270]],
});

// Pfeile einer Gruppe: [{ tail: [x, y], tip: [x, y] }] (Schaft-Anfang und Spitze aus dem Pfad)
function arrowsIn(groupSvg) {
  const out = [];
  const re = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="[-\d.]+" y2="[-\d.]+" stroke="[^"]+" stroke-width="[\d.]+" stroke-linecap="butt"[^/]*\/><path d="M([-\d.]+),([-\d.]+)/g;
  for (const m of groupSvg.matchAll(re)) out.push({ tail: [Number(m[1]), Number(m[2])], tip: [Number(m[3]), Number(m[4])] });
  return out;
}

function groupsWithRef(svg, prefix) {
  return [...svg.matchAll(new RegExp(`<g class="([^"]*)" data-ref="(${prefix}:\\d+)"[^>]*>(.*?)</g>`, 'g'))].map((m) => ({ cls: m[1], ref: m[2], body: m[3] }));
}

// gedrehte Kästen der gesetzten Beschriftungen (frame.labels) und ihre Überdeckung (Trennachsen)
const poly = (b) => {
  const c = Math.cos(b.ang);
  const s = Math.sin(b.ang);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.cx + (c * i * b.w) / 2 - (s * j * b.h) / 2, b.cy + (s * i * b.w) / 2 + (c * j * b.h) / 2]);
};
const depth = (P, Q) => {
  let min = Infinity;
  for (const R of [P, Q]) {
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = R[i];
      const [x2, y2] = R[(i + 1) % 4];
      const l = Math.hypot(y1 - y2, x2 - x1);
      const n = [(y1 - y2) / l, (x2 - x1) / l];
      const a = P.map(([x, y]) => x * n[0] + y * n[1]);
      const b = Q.map(([x, y]) => x * n[0] + y * n[1]);
      const d = Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b));
      if (d <= 0) return 0;
      min = Math.min(min, d);
    }
  }
  return min;
};
const overlaps = (frame, filter = () => true) => {
  const list = frame.labels.map((b) => ({ ...b, P: poly(b) }));
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) if (filter(list[i].tag, list[j].tag) && depth(list[i].P, list[j].P) > 1.5) out.push(`${list[i].tag}×${list[j].tag}`);
  }
  return out;
};

export function testGroups() {
  const groups = [];

  // ---------------------------------------------------------------- Beispiele
  {
    const checks = [];
    for (const ex of EXAMPLES) {
      const result = solveTruss(ex.model);
      for (const width of WIDTHS) {
        let out = null;
        let error = null;
        try {
          out = drawFigure(ex.model, result, { width, showGrid: true, gridStep: (ex.gridCm || 100) / 100 });
        } catch (e) {
          error = e;
        }
        if (error || !out) {
          checks.push({ ok: false, text: `${ex.title} @${width}: Absturz ${error && error.stack}` });
          continue;
        }
        const { svg, frame } = out;
        const bad = /NaN|undefined|Infinity|\[object/.test(svg);
        const box = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
        checks.push({ ok: svg.startsWith('<svg') && svg.endsWith('</svg>') && !bad, text: `${ex.title} @${width}: SVG ohne NaN/undefined` });
        checks.push({
          ok: frame.width === width && box && Number(box[1]) === width && Number(box[2]) === frame.height && frame.height >= 160 && frame.height < 1400,
          text: `${ex.title} @${width}: Breite ${frame.width}, Höhe ${frame.height}`,
        });
        const inside = ex.model.nodes.every((n) => {
          const [px, py] = frame.toScreen(n.x, n.z);
          return px > 10 && px < width - 10 && py > 30 && py < frame.height - 20;
        });
        checks.push({ ok: inside, text: `${ex.title} @${width}: alle Knoten im Bild` });
      }
    }
    groups.push({ title: `Skizze: alle ${EXAMPLES.length} Beispiele in 440/800/1400 px`, checks });
  }

  // ---------------------------------------------------------------- Verweise
  {
    const checks = [];
    for (const ex of EXAMPLES) {
      const result = solveTruss(ex.model);
      const { svg } = drawFigure(ex.model, result, { width: 800 });
      const m = ex.model;
      const missing = [];
      for (const n of m.nodes) {
        if (!new RegExp(`<circle class="vertex[^"]*" data-ref="P:${n.id}" data-drag="P:${n.id}"`).test(svg)) missing.push(`vertex P:${n.id}`);
        if (!svg.includes(`class="fw-node" data-ref="P:${n.id}"`)) missing.push(`Knoten P:${n.id}`);
        if (!new RegExp(`class="lbl fw-node-name[^"]*" data-ref="P:${n.id}"`).test(svg)) missing.push(`Name P:${n.id}`);
      }
      for (const b of m.bars) {
        if (!svg.includes(`data-ref="A:${b.id}" data-ends="P:${b.a},P:${b.b}"><line class="fw-bar-line"`)) missing.push(`A:${b.id}`);
      }
      m.supports.forEach((s, i) => {
        if (!svg.includes(`data-ref="S:${i}" data-drag="S:${i}"`)) missing.push(`S:${i}`);
      });
      for (const l of m.loads) {
        if (!svg.includes(`data-ref="L:${l.id}" data-drag="L:${l.id}"`)) missing.push(`L:${l.id}`);
        if (!svg.includes(`data-drag="L:${l.id}:tip"`)) missing.push(`L:${l.id}:tip`);
      }
      result.reactions.forEach((r, i) => {
        const shown = result.ok && [r.rx, r.rz].some((v) => v !== null && !isDisplayZero(v, 2));
        if (shown !== svg.includes(`data-ref="R:${i}"`)) missing.push(`R:${i}`);
      });
      checks.push({ ok: !missing.length, text: `${ex.title}: data-ref für Knoten, Stäbe, Lager, Lasten, Reaktionen${missing.length ? ` – fehlt ${missing.slice(0, 5).join(', ')}` : ''}` });
    }
    // Massketten: Zahlen mit data-dim und den Knoten an beiden Enden
    const t = trapez();
    const { svg } = drawFigure(t, solveTruss(t), { width: 800 });
    const dims = [...svg.matchAll(/data-dim="(x|z)" data-a="([^"]+)" data-b="([^"]+)" data-va="([^"]+)" data-vb="([^"]+)"/g)];
    checks.push({ ok: dims.filter((d) => d[1] === 'x').length === 7 && dims.filter((d) => d[1] === 'z').length === 1, text: `Trapez: 6 Felder + Gesamtmass in x, 1 Höhe (${dims.length} data-dim)` });
    checks.push({ ok: dims.every((d) => /^P:\d+(,P:\d+)*$/.test(d[2]) && Number(d[5]) > Number(d[4])), text: 'data-dim: data-a/data-b sind Knoten, va < vb' });
    checks.push({ ok: svg.includes('>2.00<') && svg.includes('>12.00<') && svg.includes('>2.50<'), text: 'Masse in m mit 2 Dezimalen (2.00, 2.50, 12.00)' });
    checks.push({ ok: dimText(4) === '4.00' && dimText(2.1497) === '2.15' && dimText(1.125) === '1.13' && dimText(-0.0001) === '0.00', text: 'dimText: immer 2 Dezimalen' });
    const { svg: noDims } = drawFigure(t, null, { width: 800, showDims: false });
    checks.push({ ok: !noDims.includes('data-dim') && !noDims.includes('dim-line'), text: 'showDims: false ohne Massketten' });
    groups.push({ title: 'Skizze: Verweise (data-ref, data-drag, data-dim)', checks });
  }

  // ---------------------------------------------------------------- Abbildung
  {
    const checks = [];
    const t = trapez();
    const result = solveTruss(t);
    const points = [[0, 0], [3.85, 2.25], [12, 0], [-3.2, 7.5], [1e3, -4]];
    for (const view of [{ width: 440 }, { width: 800 }, { width: 1400 }, { width: 800, zoom: 2.5, pan: [-120, 40] }, { width: 800, fit: { x0: -5, x1: 5, z0: -1, z1: 4 } }]) {
      const { frame } = drawFigure(t, result, view);
      const ok = points.every(([x, z]) => {
        const [px, py] = frame.toScreen(x, z);
        const [x2, z2] = frame.toModel(px, py);
        return close(x, x2) && close(z, z2);
      });
      const [ax, ay] = frame.toScreen(0, 0);
      const [bx] = frame.toScreen(1, 0);
      const [, by] = frame.toScreen(0, 1);
      checks.push({ ok: ok && close(bx - ax, frame.scale) && close(ay - by, frame.scale), text: `toModel(toScreen(p)) = p, z nach oben (${JSON.stringify(view)})` });
    }
    const base = drawFigure(t, result, { width: 800 }).frame;
    const next = zoomAt(base, 300, 200, 2);
    const zoomed = drawFigure(t, result, { width: 800, ...next }).frame;
    const [mx, mz] = base.toModel(300, 200);
    const [px, py] = zoomed.toScreen(mx, mz);
    checks.push({ ok: close(px, 300) && close(py, 200) && close(zoomed.scale, 2 * base.scale) && zoomed.height === base.height, text: 'zoomAt: Punkt unter dem Zeiger bleibt, Höhe bleibt' });
    const moved = clone(t);
    moved.nodes[0].x += 30;
    const locked = drawFigure(moved, null, { width: 800, frame: base }).frame;
    const same = [[0, 0], [5, 3]].every(([x, z]) => close(locked.toScreen(x, z)[0], base.toScreen(x, z)[0]) && close(locked.toScreen(x, z)[1], base.toScreen(x, z)[1]));
    checks.push({ ok: same && locked.height === base.height, text: 'view.frame hält die Abbildung beim Ziehen fest' });
    let empty = null;
    try {
      empty = drawFigure({ v: 1, title: '', nodes: [], bars: [], supports: [], loads: [] }, null, { width: 600, showGrid: true });
    } catch {
      empty = null;
    }
    checks.push({ ok: !!empty && empty.svg.includes('class="grid"') && !/NaN/.test(empty.svg) && fin2(empty.frame.toModel(100, 100)), text: 'leeres Modell: Raster, Abbildung, kein NaN' });
    groups.push({ title: 'Skizze: Abbildung Modell ↔ Bild (frame)', checks });
  }

  // ---------------------------------------------------------------- Lasten
  {
    const checks = [];
    // Spitze am Knoten („zum Knoten hin“), feste Länge, in Wirkrichtung – auch bei vielen Lasten an einem Knoten
    for (const ex of [byId('strukturtest'), byId('kap4-b9'), byId('la1-a4')].filter(Boolean)) {
      const { frame } = drawFigure(ex.model, solveTruss(ex.model), { width: 800 });
      const ok = ex.model.loads.every((l) => {
        const a = frame.loads[l.id];
        const n = ex.model.nodes.find((k) => k.id === l.node);
        const [nx, ny] = frame.toScreen(n.x, n.z);
        const len = Math.hypot(a.tip[0] - a.tail[0], a.tip[1] - a.tail[1]);
        const dir = [(a.tip[0] - a.tail[0]) / len, (a.tip[1] - a.tail[1]) / len];
        const want = [Math.cos((l.angle * Math.PI) / 180), -Math.sin((l.angle * Math.PI) / 180)];
        const atNode = l.pull ? a.tail : a.tip;
        return a.free === (l.pull ? 'tip' : 'tail') && Math.hypot(atNode[0] - nx, atNode[1] - ny) < 12 && close(len, 56, 1e-6) && Math.hypot(dir[0] - want[0], dir[1] - want[1]) < 1e-3;
      });
      checks.push({ ok, text: `${ex.title}: Lastpfeile mit Spitze am Knoten, feste Länge, in Wirkrichtung` });
    }
    // load.pull: Pfeil beginnt am Knoten und zeigt weg, Wirkrichtung bleibt
    const pm = model({ nodes: [[0, 0], [4, 0], [2, 2]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270, true], [2, 5, 0]] });
    const { frame: pf } = drawFigure(pm, solveTruss(pm), { width: 800 });
    const [nx, ny] = pf.toScreen(2, 2);
    const pulled = pf.loads[0];
    const pushed = pf.loads[1];
    checks.push({ ok: pulled.free === 'tip' && Math.hypot(pulled.tail[0] - nx, pulled.tail[1] - ny) < 8 && pulled.tip[1] > pulled.tail[1] && Math.abs(pulled.tip[0] - pulled.tail[0]) < 1e-6, text: 'load.pull: Pfeil beginnt am Knoten und zeigt nach unten (vom Knoten weg)' });
    checks.push({ ok: pushed.free === 'tail' && Math.hypot(pushed.tip[0] - nx, pushed.tip[1] - ny) < 8 && pushed.tip[0] > pushed.tail[0], text: 'ohne pull: Spitze am Knoten (zum Knoten hin)' });
    // zwei gleich gerichtete Lasten am selben Knoten liegen nebeneinander
    const twin = model({ nodes: [[0, 0], [4, 0], [2, 2]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270], [2, 4, 270]] });
    const { frame: tf } = drawFigure(twin, solveTruss(twin), { width: 800 });
    checks.push({ ok: Math.abs(tf.loads[0].tail[0] - tf.loads[1].tail[0]) >= 6 && close(tf.loads[0].tail[1], tf.loads[1].tail[1]), text: 'gleich gerichtete Lasten am selben Knoten liegen parallel nebeneinander' });
    groups.push({ title: 'Skizze: Lasten (zum Knoten hin / vom Knoten weg)', checks });
  }

  // ---------------------------------------------------------------- Farben und Werte
  {
    const checks = [];
    // Nullstab nur bei echter 0 (RE-1, Entscheid 14.12.2026): eine Kraft, die nur gerundet 0 ergibt, bleibt Zug bzw. Druck
    checks.push({ ok: barState(12.3) === 'tension' && barState(-0.2) === 'compression' && barState(0) === 'zero' && barState(0.004) === 'tension' && barState(-0.0049) === 'compression' && barState(NaN) === 'plain', text: 'barState: Zug, Druck, Nullstab nur bei echter 0, ohne Ergebnis' });
    checks.push({ ok: barState(0.04, 1) === 'tension' && barState(-0.0004, 3) === 'compression' && barState(0, 0) === 'zero', text: 'RE-1: gerundet 0 ist kein Nullstab (unabhängig von den Dezimalen)' });
    checks.push({ ok: forceText(12.5) === '+12.50' && forceText(-6.4031) === '−6.40' && forceText(0) === '0' && forceText(0.001) === '+0.00' && forceText(-0.001) === '−0.00' && forceText(0.4, 0) === '+0', text: 'Stabwert mit Vorzeichen (+ Zug, − Druck), Nullstab „0“, gerundet 0 mit Vorzeichen' });
    for (const ex of solvable) {
      const result = solveTruss(ex.model);
      const { svg } = drawFigure(ex.model, result, { width: 800 });
      const bars = groupsWithRef(svg, 'A').filter((g) => g.cls.startsWith('fw-bar '));
      const wrong = [];
      for (const bar of ex.model.bars) {
        const g = bars.find((k) => k.ref === `A:${bar.id}`);
        const N = ex.expected.N[bar.id];
        const kind = Math.abs(N) < 0.005 ? 'zero' : N > 0 ? 'tension' : 'compression';
        if (!g || !g.cls.split(' ').includes(`fw-${kind}`)) {
          wrong.push(`A:${bar.id}`);
          continue;
        }
        if (!g.body.includes(`class="fw-bar-line" x1`) || !g.body.includes(`stroke="${FC[kind]}"`)) wrong.push(`Farbe A:${bar.id}`);
        // Kurszeichen: Nullstab gestrichelt mit „//“, sonst zwei Zug/Druck-Dreiecke (wenn der Stab lang genug ist)
        if (kind === 'zero' && (!g.body.includes('stroke-dasharray') || count(g.body, 'class="fw-zero-mark"') !== 2)) wrong.push(`// A:${bar.id}`);
        if (kind !== 'zero' && ![0, 2].includes(count(g.body, 'class="fw-tri"'))) wrong.push(`Dreiecke A:${bar.id}`);
      }
      const values = [...svg.matchAll(/<g class="lbl fw-value fw-(\w+)[^"]*" data-ref="A:(\d+)"[^>]*>.*?<text[^>]*>([^<]*)<\/text><\/g>/g)];
      const badValue = values.filter((m) => (m[1] === 'zero' ? m[3] !== '0' : m[3] !== forceText(ex.expected.N[m[2]], 2)));
      checks.push({ ok: !wrong.length && values.length === ex.model.bars.length && !badValue.length, text: `${ex.title}: Zug blau, Druck rot, Nullstab grau gestrichelt mit „//“, Werte mit Vorzeichen${wrong.length || badValue.length ? ` – ${[...wrong, ...badValue.map((m) => m[3])].slice(0, 4).join(', ')}` : ''}` });
    }
    // Dreiecke: Zug vom Knoten weg (Spitze weiter vom Knoten als die Grundseite), Druck zum Knoten hin
    const t = trapez();
    const tr = solveTruss(t);
    const { svg: ts, frame: tf } = drawFigure(t, tr, { width: 1000 });
    let triOk = true;
    let triCount = 0;
    for (const g of groupsWithRef(ts, 'A').filter((k) => k.cls.startsWith('fw-bar '))) {
      const bar = t.bars.find((b) => `A:${b.id}` === g.ref);
      const N = tr.N[t.bars.indexOf(bar)];
      for (const m of g.body.matchAll(/class="fw-tri" d="M([-\d.]+),([-\d.]+) L([-\d.]+),([-\d.]+) L([-\d.]+),([-\d.]+) Z"/g)) {
        triCount++;
        const apex = [Number(m[1]), Number(m[2])];
        const base = [(Number(m[3]) + Number(m[5])) / 2, (Number(m[4]) + Number(m[6])) / 2];
        const ends = [bar.a, bar.b].map((id) => t.nodes.find((n) => n.id === id)).map((n) => tf.toScreen(n.x, n.z));
        const near = ends.reduce((p, q) => (Math.hypot(q[0] - apex[0], q[1] - apex[1]) < Math.hypot(p[0] - apex[0], p[1] - apex[1]) ? q : p));
        const away = Math.hypot(apex[0] - near[0], apex[1] - near[1]) > Math.hypot(base[0] - near[0], base[1] - near[1]);
        if (away !== N > 0) triOk = false;
      }
    }
    checks.push({ ok: triOk && triCount === 2 * t.bars.length, text: `Zug/Druck-Dreiecke an beiden Stabenden: Zug vom Knoten weg, Druck zum Knoten hin (${triCount})` });
    checks.push({ ok: !drawFigure(t, tr, { width: 1000, showArrows: false }).svg.includes('fw-tri') && !drawFigure(t, null, { width: 1000 }).svg.includes('fw-tri'), text: 'showArrows: false bzw. ohne Ergebnis keine Dreiecke' });
    // Farbe je Stab wie im Kräfteplan
    const bySvg = drawFigure(t, tr, { width: 1000, colorBy: 'bar' }).svg;
    const ownOk = t.bars.every((bar, i) => {
      const g = groupsWithRef(bySvg, 'A').find((k) => k.ref === `A:${bar.id}` && k.cls.startsWith('fw-bar '));
      const kind = barState(tr.N[i]);
      return g && g.body.includes(`stroke="${kind === 'zero' ? FC.zero : barColor(i)}"`) && g.cls.includes(`fw-${kind}`);
    });
    checks.push({ ok: ownOk && /^<svg class="figure fw-sketch fw-by-bar/.test(bySvg), text: "colorBy 'bar': jeder Stab in seiner Farbe aus colors.js, Nullstab grau" });
    // ohne Ergebnis: neutral, keine Werte, keine Reaktionen
    const { svg } = drawFigure(t, null, { width: 800 });
    checks.push({ ok: !svg.includes('fw-tension') && !svg.includes('fw-value') && !svg.includes('data-ref="R:') && count(svg, 'fw-bar fw-plain') === t.bars.length && svg.includes(`stroke="${FC.unsolved}"`), text: 'ohne Ergebnis: Stäbe neutral, ohne Werte und Reaktionen' });
    const { svg: lengths } = drawFigure(t, null, { width: 800, showLengths: true });
    checks.push({ ok: lengths.includes(`>L = ${lengthText(4, 2)} m<`) && lengths.includes(`>L = ${lengthText(Math.hypot(2, 2.5), 2)} m<`), text: 'showLengths: Stablängen „L = 4.00 m“' });
    // FW2-8: mit Namen und Kraft die Länge abgesetzt und gedämpft – „·“ wäre das Malzeichen
    const { svg: both } = drawFigure(t, tr, { width: 1200, showLengths: true, labels: { nodes: true, bars: true } });
    checks.push({ ok: both.includes(`<tspan class="fw-len-part" fill="#64748b" font-weight="500"> | L = ${lengthText(4, 2)} m</tspan>`) && !/\d · \d/.test(both), text: 'showLengths mit Kraft: „O₁ = −24.00 | L = 4.00 m“, Länge gedämpft, kein „·“ zwischen Kraft und Länge' });
    const { svg: off } = drawFigure(t, tr, { width: 800, showForces: false });
    const { svg: offAlias } = drawFigure(t, tr, { width: 800, showValues: false });
    checks.push({ ok: !off.includes('fw-value') && !offAlias.includes('fw-value') && off.includes('fw-bar fw-compression'), text: 'showForces/showValues: false – Farben ohne Werte' });
    // Nullstab: „//“ immer, die Zahl 0 nur mit Werten
    const k11 = byId('kap4-b11');
    if (k11) {
      const r11 = solveTruss(k11.model);
      const zeros = r11.N.filter((N) => isDisplayZero(N, 2)).length;
      const on = drawFigure(k11.model, r11, { width: 800 }).svg;
      const offZero = drawFigure(k11.model, r11, { width: 800, showForces: false }).svg;
      checks.push({ ok: zeros > 0 && count(on, 'class="fw-zero-mark"') === 2 * zeros && count(offZero, 'class="fw-zero-mark"') === 2 * zeros && count(on, 'fw-value fw-zero') === zeros && !offZero.includes('fw-value fw-zero'), text: `Nullstab: „//“ immer, „0“ nur mit Werten (${zeros} Nullstäbe)` });
    }
    groups.push({ title: 'Skizze: Zug/Druck/Nullstab, Zeichen (Dreiecke, „//“), Farben', checks });
  }

  // ---------------------------------------------------------------- Lagerreaktionen
  {
    const checks = [];
    for (const ex of solvable) {
      const result = solveTruss(ex.model);
      const { svg } = drawFigure(ex.model, result, { width: 800, decimals: 2 });
      const labels = [...svg.matchAll(/<g class="lbl fw-reaction[^"]*" data-ref="R:(\d+)">(.*?)<\/g>/g)];
      const texts = labels.map((m) => m[2].replace(/<[^>]+>/g, ''));
      const noMinus = texts.every((t) => !/[−-]/.test(t));
      let okValues = true;
      let okDirs = true;
      result.reactions.forEach((r, i) => {
        const want = ex.expected.R[String(r.node)];
        if (!want) return;
        const mine = texts.filter((_, k) => labels[k][1] === String(i));
        for (const [value, key] of [[want[0], 'x'], [want[1], 'z']]) {
          if (Math.abs(value) < 0.005) continue;
          const t = mine.find((s) => new RegExp(`^[A-Z]+${key} = `).test(s));
          if (!t || t.split(' = ')[1] !== `${Math.abs(value).toFixed(2)} kN`) okValues = false;
        }
        for (const a of groupsWithRef(svg, 'R').filter((g) => g.ref === `R:${i}`).flatMap((g) => arrowsIn(g.body))) {
          const dx = a.tip[0] - a.tail[0];
          const dy = a.tip[1] - a.tail[1];
          if (Math.abs(dx) > Math.abs(dy)) {
            if (Math.sign(dx) !== Math.sign(want[0])) okDirs = false;
          } else if (Math.sign(-dy) !== Math.sign(want[1])) okDirs = false;
        }
      });
      checks.push({ ok: noMinus && okValues && okDirs && texts.length > 0, text: `${ex.title}: Reaktionen grün, Betrag ohne Vorzeichen, Pfeil in Wirkrichtung (${texts.join('; ')})` });
    }
    groups.push({ title: 'Skizze: Lagerreaktionen', checks });
  }

  // ---------------------------------------------------------------- Namen, Markierungen, Vorschau
  {
    const checks = [];
    const t = trapez();
    const result = solveTruss(t);
    const names = (svg) => [...svg.matchAll(/class="lbl fw-node-name[^"]*" data-ref="P:\d+"><text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')).sort().join(',');
    checks.push({ ok: names(drawFigure(t, result, { width: 800 }).svg) === '1,2,3,4,5,6,7', text: 'Knotennamen arabisch 1 … 7' });
    checks.push({ ok: names(drawFigure(t, result, { width: 800, roman: true }).svg) === 'I,II,III,IV,V,VI,VII', text: 'Knotennamen römisch I … VII (Option)' });
    const named = clone(t);
    named.nodes.forEach((n, i) => { n.name = `K${i + 1}`; });
    named.nodes[6].name = "3'";
    checks.push({ ok: names(drawFigure(named, null, { width: 800 }).svg) === '3′,K1,K2,K3,K4,K5,K6', text: 'eigene Knotennamen gehen vor, Strich als ′ (K₁, 3′ …)' });
    // Prüfrunde 05.12. (FW-11): reine Zahlennamen werden mit „römisch“ zu römischen Zahlen, andere Namen bleiben
    checks.push({ ok: names(drawFigure(named, null, { width: 800, roman: true }).svg) === 'III′,K1,K2,K3,K4,K5,K6', text: 'römisch: Name „3′“ erscheint als III′, K₁ … bleiben' });
    checks.push({ ok: !drawFigure(t, result, { width: 800, labels: false }).svg.includes('fw-node-name'), text: 'labels: false ohne Knotennamen' });
    const k = byId('la2-a1') || byId('sichel');
    const withBars = drawFigure(k.model, null, { width: 1400, labels: { nodes: true, bars: true } }).svg;
    const aliasBars = drawFigure(k.model, null, { width: 1400, showNames: true }).svg;
    checks.push({ ok: withBars.includes('>O<tspan') && withBars.includes('>1</tspan>') && aliasBars.includes('>O<tspan'), text: 'Stabnamen mit tiefgestelltem Index (O₁), auch über showNames' });
    const evil = clone(t);
    evil.nodes[0].name = '<b>&';
    const evilSvg = drawFigure(evil, null, { width: 800 }).svg;
    checks.push({ ok: evilSvg.includes('&lt;b&gt;&amp;') && !evilSvg.includes('<b>'), text: 'Namen werden maskiert' });

    // Auswahl und Hover
    const bar = t.bars[4];
    const sel = drawFigure(t, result, { width: 800, selection: new Set([`A:${bar.id}`]), hover: 'L:0', hoverSource: 'table' }).svg;
    checks.push({
      ok: new RegExp(`class="fw-bar fw-\\w+ hl-sel" data-ref="A:${bar.id}"`).test(sel) && new RegExp(`class="vertex drag hl-sel" data-ref="P:${bar.a}"`).test(sel)
        && new RegExp(`class="vertex drag hl-sel" data-ref="P:${bar.b}"`).test(sel) && /class="fw-load drag hl-hover" data-ref="L:0"/.test(sel)
        && /^<svg class="figure fw-sketch has-sel has-hover/.test(sel),
      text: 'Auswahl: hl-sel am Stab und seinen Knoten, hl-hover an der Last, has-sel/has-hover am SVG',
    });
    const printed = drawFigure(t, result, { width: 700, selection: [`A:${bar.id}`], print: true, preview: { kind: 'node', at: [1, 1] } }).svg;
    checks.push({ ok: !printed.includes('hl-sel') && !printed.includes('class="vertex') && !printed.includes('fw-preview') && /^<svg class="figure fw-sketch print/.test(printed), text: 'print: immer hell (Klasse print), ohne Auswahl, Griffe und Vorschau' });

    // Mechanismus: labil deutlich (Knoten und Stäbe), lösbar mit Mechanismus dezent (nur Ring, Werte bleiben)
    const sq = square();
    const sqResult = solveTruss(sq);
    const mechSvg = drawFigure(sq, sqResult, { width: 800 }).svg;
    const movingBars = sq.bars.filter((b) => sqResult.mechanism && (sqResult.mechanism.nodes.includes(b.a) || sqResult.mechanism.nodes.includes(b.b))).length;
    checks.push({ ok: sqResult.status === 'unstable' && count(mechSvg, '<circle class="fw-mech"') === sqResult.mechanism.nodes.length && count(mechSvg, '<line class="fw-mech"') === movingBars, text: `labil: ${sqResult.mechanism && sqResult.mechanism.nodes.length} bewegliche Knoten und ${movingBars} Stäbe rot markiert` });
    const bild21 = byId('kap5-bild21-labil');
    if (bild21) {
      const r21 = solveTruss(bild21.model);
      const s21 = drawFigure(bild21.model, r21, { width: 800 }).svg;
      checks.push({ ok: !r21.ok && r21.mechanism && r21.mechanism.nodes.length > 0 && count(s21, '<circle class="fw-mech"') === r21.mechanism.nodes.length && !/NaN/.test(s21), text: `Feld ohne Diagonale (labil trotz richtiger Stabzahl): Mechanismus markiert (${r21.mechanism ? r21.mechanism.nodes.length : 0} Knoten)` });
    }
    const soft = { ...result, mechanism: { nodes: [t.nodes[3].id], modes: [] } };
    const softSvg = drawFigure(t, soft, { width: 800 }).svg;
    checks.push({ ok: count(softSvg, 'class="fw-mech fw-mech-soft"') === 1 && !softSvg.includes('<line class="fw-mech"') && softSvg.includes('fw-value'), text: 'lösbar trotz Mechanismus: Knoten dezent markiert, Ergebnisse normal' });
    checks.push({ ok: !drawFigure(sq, sqResult, { width: 800, mechanismNodes: [] }).svg.includes('fw-mech') && count(drawFigure(sq, null, { width: 800, marked: [3] }).svg, '<circle class="fw-mech"') === 1, text: 'mechanismNodes/marked aus view gehen vor' });
    const over = clone(sq);
    over.bars.push({ id: 4, a: 0, b: 2, name: '' }, { id: 5, a: 1, b: 3, name: '' });
    over.supports[1].kind = 'fest';
    const overResult = solveTruss(over);
    checks.push({ ok: overResult.status === 'indeterminate' && count(drawFigure(over, overResult, { width: 800 }).svg, 'class="fw-redundant"') === overResult.redundant.bars.length, text: 'statisch unbestimmt: überzählige Stäbe markiert' });

    // Ritterschnitt (Stäbe 3, 4, 5 zwischen x = 4 und 6; linkes Teilsystem Knoten 0, 1, 2)
    const side = [0, 1, 2];
    const sideBars = t.bars.filter((b) => side.includes(b.a) && side.includes(b.b)).length;
    const cutSvg = drawFigure(t, result, { width: 800, cut: { bars: [3, 4, 5], line: [[5.2, 3.2], [4.4, -0.8]], side } }).svg;
    checks.push({ ok: count(cutSvg, 'class="fw-cut-line"') === 1 && count(cutSvg, 'class="fw-cut-bar"') === 3 && count(cutSvg, 'class="fw-cut-mark"') === 6 && count(cutSvg, '<line class="fw-cut-side"') === sideBars && count(cutSvg, '<circle class="fw-cut-side"') === 3, text: 'Ritterschnitt: Schnittlinie, 3 geschnittene Stäbe mit Schnittzeichen, Teilsystem eingefärbt' });

    // Vorschau beim Zeichnen
    const n0 = t.nodes[1];
    const pBar = drawFigure(t, null, { width: 800, preview: { kind: 'bar', from: n0.id, to: [n0.x + 1.8, n0.z] } }).svg;
    const pNode = drawFigure(t, null, { width: 800, preview: { kind: 'node', at: [3, 4] } }).svg;
    const pLoad = drawFigure(t, null, { width: 800, preview: { kind: 'load', node: n0.id, to: [n0.x, n0.z + 1.5] } }).svg;
    checks.push({ ok: /<g class="fw-preview"><line[^>]*stroke-dasharray/.test(pBar) && pBar.includes('>1.80 m<'), text: 'Vorschau Stab: Gummiband mit Länge' });
    checks.push({ ok: /<g class="fw-preview"><circle/.test(pNode), text: 'Vorschau Knoten' });
    checks.push({ ok: /<g class="fw-preview"><line[^>]*\/><path d="M/.test(pLoad) && pLoad.includes('>270.0°<'), text: 'Vorschau Last: Pfeil auf den Knoten mit Wirkrichtung 270°' });
    const ghost = drawFigure(t, null, { width: 800, ghost: t }).svg;
    checks.push({ ok: count(ghost, '<g class="drag-ghost">') === 1, text: 'Schatten beim Ziehen (drag-ghost)' });
    checks.push({ ok: drawFigure(t, null, { width: 800, grid: true }).svg.includes('class="grid"'), text: 'Raster über showGrid bzw. grid' });
    groups.push({ title: 'Skizze: Namen, Auswahl, Mechanismus, Schnitt, Vorschau', checks });
  }

  // ---------------------------------------------------------------- Handy und leeres Blatt
  {
    const checks = [];
    const visible = EXAMPLES.filter((e) => !e.hidden);
    const named = { labels: { nodes: true, bars: true } };
    for (const width of [800, 1400]) {
      const hits = visible.flatMap((ex) => overlaps(drawFigure(ex.model, solveTruss(ex.model), { width, ...named }).frame).map((h) => `${ex.title}: ${h}`));
      checks.push({ ok: !hits.length, text: `${width} px, Namen und Werte: keine Beschriftung überdeckt eine andere${hits.length ? ` – ${hits.slice(0, 3).join(', ')}` : ''}` });
    }
    const narrow = visible.flatMap((ex) => overlaps(drawFigure(ex.model, solveTruss(ex.model), { width: 440, ...named }).frame));
    checks.push({ ok: narrow.length <= 2, text: `440 px: höchstens 2 knappe Überdeckungen (${narrow.length})` });
    const tz = byId('trapez');
    // Prüfrunde 05.12. (FW-4): am Handy keine Schilder, die Stäbe und Knoten verdecken – finden auch die Namen keinen
    // sauberen Platz, entfallen die Schilder (Farbe, Tabelle, Hinweis); Lasten nur mit Namen
    const phone = drawFigure(tz.model, solveTruss(tz.model), { width: 322, ...named });
    checks.push({ ok: !overlaps(phone.frame).length && phone.frame.labels.some((b) => b.tag === 'L:0') && !phone.svg.includes('fw-value') && phone.frame.note === 'Stabnamen und Stabkräfte: siehe Tabelle' && !phone.svg.includes('siehe Tabelle'), text: 'Handy 322 px, Trapez: keine Beschriftung überdeckt eine andere, statt der Schilder der Hinweis „Stabnamen und Stabkräfte: siehe Tabelle“' });
    const wideTz = drawFigure(tz.model, solveTruss(tz.model), { width: 800, ...named }).svg;
    const firstValue = wideTz.indexOf('class="lbl fw-value');
    const lastValue = wideTz.lastIndexOf('class="lbl fw-value');
    const firstLoad = wideTz.indexOf('class="lbl fw-load-label');
    checks.push({ ok: firstValue > 0 && firstLoad > lastValue, text: 'Stabschilder liegen unter den übrigen Beschriftungen (Lasttext nie verdeckt)' });
    const loadTexts = [...phone.svg.matchAll(/class="lbl fw-load-label[^"]*" data-ref="L:\d+"><text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
    checks.push({ ok: loadTexts.length === tz.model.loads.length && loadTexts.every((t) => /^F\d+$/.test(t)) && phone.svg.includes('>[kN]<'), text: `Handy: Lasten nur mit Namen (${loadTexts.join(', ')}), Werte in der Lastentabelle` });
    const tri = byId('la1-a5');
    const triSvg = drawFigure(tri.model, solveTruss(tri.model), { width: 322, ...named }).svg;
    const pills = [...triSvg.matchAll(/class="lbl fw-value[^"]*"[^>]*>.*?<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
    checks.push({ ok: pills.length === tri.model.bars.length && pills.every((t) => !t.includes(' = ') && /\d\.\d/.test(t)), text: `Handy, Dreieck (Platz genug): Stabschilder knapp mit Wert („O₁ −24.00“): ${pills.slice(0, 2).join(', ')}` });

    // leeres Blatt wie von der Oberfläche (fit 0…8 × 0…3 m): Mindesthöhe, Ursprung mit x/z, Meterzahlen
    const empty = { v: 1, title: '', nodes: [], bars: [], supports: [], loads: [] };
    const fit = { x0: 0, x1: 8, z0: 0, z1: 3 };
    for (const width of [322, 829, 1400]) {
      const { svg, frame } = drawFigure(empty, null, { width, fit, showGrid: true, gridStep: 1 });
      const [ox, oy] = frame.toScreen(0, 0);
      const xs = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="middle" font-size="10"[^>]*>(\d+)<\/text>/g)].filter((m) => Number(m[2]) > frame.height - 12);
      const zero = xs.find((m) => m[3] === '0');
      checks.push({
        ok: frame.height >= Math.max(320, Math.round(0.55 * width)) && svg.includes('class="fw-axes fw-origin"') && svg.includes('<g class="fw-ruler">') && svg.includes('>[m]<')
          && xs.map((m) => m[3]).join(',') === '0,1,2,3,4,5,6,7,8' && zero && Math.abs(Number(zero[1]) - ox) < 0.2
          && ox > 30 && ox < width - 50 && oy > 50 && oy < frame.height - 30,
        text: `leeres Blatt ${width} px: Höhe ${frame.height} ≥ max(320, 0.55·Breite), Ursprung mit x/z, Meterzahlen 0 … 8 unter dem Raster`,
      });
    }
    const oneBar = model({ nodes: [[0, 0], [3, 2]], bars: [[0, 1]] });
    checks.push({ ok: drawFigure(oneBar, null, { width: 800, fit }).svg.includes('fw-ruler'), text: 'fast leer (ein Stab): Ursprung und Meterzahlen bleiben' });
    const full = trapez();
    const plain = drawFigure(full, solveTruss(full), { width: 800 });
    const drawing = drawFigure(full, solveTruss(full), { width: 800, fit: { x0: 0, x1: 12, z0: 0, z1: 2.5 } });
    checks.push({ ok: !plain.svg.includes('fw-ruler') && !plain.svg.includes('fw-origin') && plain.svg.includes('class="fw-axes"') && plain.frame.height < 440, text: 'fertiges Fachwerk: Koordinatenkreuz oben links, keine Meterzahlen, Höhe nach Inhalt' });
    checks.push({ ok: drawing.frame.height >= 440 && !drawing.svg.includes('fw-ruler'), text: 'fester Ausschnitt beim Zeichnen: Mindesthöhe bleibt (kein Sprung beim ersten Stab)' });
    groups.push({ title: 'Skizze: Handy und leeres Blatt', checks });
  }

  // ---------------------------------------------------------------- Befunde aus dem Darstellungs-Review
  {
    const checks = [];
    const tz = byId('trapez');
    const tr = solveTruss(tz.model);
    const named = { labels: { nodes: true, bars: true } };
    const base = drawFigure(tz.model, tr, { width: 800, ...named });
    // Druck: app.css setzt im Druck einen weissen Saum auf .lbl text – mit paint-order liegt er unter der Schrift
    const pillTexts = [...base.svg.matchAll(/class="lbl fw-value[^>]*>.*?(<text[^>]*>)/g)].map((m) => m[1]);
    checks.push({ ok: pillTexts.length === tz.model.bars.length && pillTexts.every((t) => t.includes('paint-order="stroke"')), text: 'Druck: Schrift in den Wertschildern mit paint-order (bleibt sichtbar)' });
    // je Stab: Lasten und Reaktionen orange wie im Kräfteplan, dunkle Stabfarbe als Variable
    const bar = drawFigure(tz.model, tr, { width: 1000, colorBy: 'bar' }).svg;
    const loadsOrange = groupsWithRef(bar, 'L').filter((g) => g.cls.startsWith('fw-load ')).every((g) => g.body.includes(`stroke="${BAR_MODE_LOAD}"`))
      && [...bar.matchAll(/class="lbl fw-load-label[^"]*"[^>]*><text[^>]*fill="([^"]+)"/g)].every((m) => m[1] === BAR_MODE_LOAD);
    const reactOrange = groupsWithRef(bar, 'R').filter((g) => g.cls.startsWith('fw-reaction')).every((g) => !g.body.includes(FC.reaction));
    const darkVars = tz.model.bars.every((b, i) => barState(tr.N[i]) === 'zero' || bar.includes(`--fw-own-dark: ${barColorDark(i)}`));
    checks.push({ ok: loadsOrange && reactOrange && darkVars, text: "colorBy 'bar': Lasten und Lagerkräfte orange (BAR_MODE_LOAD), dunkle Stabfarbe je Stab als --fw-own-dark" });
    // Akzent Blau (Prüfrunde 2): Masse der Auswahl und Vorschau in der Akzentfarbe aus colors.js
    const sel = drawFigure(tz.model, tr, { width: 800, selection: ['P:0'], preview: { kind: 'node', at: [1, 1] } }).svg;
    checks.push({ ok: FC.accent === '#2563eb' && sel.includes(`fill="${FC.accent}"`) && sel.includes(`stroke="${FC.accent}"`), text: 'Masse der Auswahl und Vorschau in der Akzentfarbe Blau (#2563eb)' });
    // nur Namen: aufrechte Schilder (6/9 nicht verwechselbar)
    const namesOnly = drawFigure(tz.model, tr, { width: 800, ...named, showForces: false }).svg;
    const transforms = [...namesOnly.matchAll(/class="lbl fw-value[^"]*"[^>]*transform="([^"]+)"/g)].map((m) => m[1]);
    checks.push({ ok: transforms.length === tz.model.bars.length && transforms.every((t) => !t.includes('rotate')), text: 'Schilder nur mit dem Namen stehen aufrecht' });
    // Bezugslinie bei versetzten Schildern (520 px: gerade noch nicht schmal, die Schilder weichen aus)
    const phone = drawFigure(tz.model, tr, { width: 520, ...named }).svg;
    const leaders = [...phone.matchAll(/<g class="lbl fw-value[^"]*"[^>]*>(<line class="fw-leader"[^>]*\/>)?<rect/g)];
    checks.push({ ok: leaders.length === tz.model.bars.length && leaders.some((m) => m[1]), text: `versetzte Schilder mit Bezugslinie zum Stab (${leaders.filter((m) => m[1]).length} von ${leaders.length})` });
    // dicht und schmal: nur die Stabnamen, Hinweis auf die Tabelle; breit bleiben die Werte
    const dense = byId('la2-a2');
    if (dense) {
      const rd = solveTruss(dense.model);
      const narrowFig = drawFigure(dense.model, rd, { width: 360, ...named });
      const narrow = narrowFig.svg;
      const wideFig = drawFigure(dense.model, rd, { width: 800, ...named });
      const wide = wideFig.svg;
      const narrowTexts = [...narrow.matchAll(/class="lbl fw-value[^>]*>.*?<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
      checks.push({ ok: /Stabkräfte: siehe Tabelle$/.test(narrowFig.frame.note) && !narrow.includes('siehe Tabelle') && narrowTexts.every((t) => !/\d\.\d/.test(t)) && !wideFig.frame.note && wide.includes('fw-value fw-compression'), text: `Pultdach-Kragfachwerk an der Wand: bei 360 px nur Stabnamen mit Hinweis auf die Tabelle, bei 800 px mit Werten (${narrowTexts.slice(0, 3).join(', ')})` });
    }
    // Lagerbuchstabe nicht doppelt, wenn der Knoten so heisst
    const ab = model({ nodes: [[0, 0], [4, 0], [2, 2]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
    ab.nodes[0].name = 'A';
    ab.nodes[1].name = 'B';
    const abSvg = drawFigure(ab, solveTruss(ab), { width: 800 }).svg;
    const abPlain = drawFigure(model({ nodes: [[0, 0], [4, 0], [2, 2]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']] }), null, { width: 800 }).svg;
    checks.push({ ok: !abSvg.includes('fw-support-letter') && count(abPlain, 'fw-support-letter') === 2, text: 'Lagerbuchstabe entfällt, wenn der Knoten schon A bzw. B heisst' });
    // Wandlager: senkrechte Reaktion direkt am Knoten (nicht neben der Schraffur)
    const wall = byId('kap4-b9');
    if (wall) {
      const rw = solveTruss(wall.model);
      const { svg: ws, frame: wf } = drawFigure(wall.model, rw, { width: 800 });
      let okWall = false;
      rw.reactions.forEach((r, i) => {
        if (r.rz === null || isDisplayZero(r.rz, 2)) return;
        const n = wall.model.nodes.find((k) => k.id === r.node);
        const [nx] = wf.toScreen(n.x, n.z);
        const vertical = groupsWithRef(ws, 'R').filter((g) => g.ref === `R:${i}`).flatMap((g) => arrowsIn(g.body)).find((a) => Math.abs(a.tip[0] - a.tail[0]) < 0.5);
        okWall = !!vertical && Math.abs(vertical.tail[0] - nx) < 0.6;
      });
      checks.push({ ok: okWall, text: 'Wandlager: senkrechte Reaktion steht über bzw. unter dem Knoten' });
    }
    // Schnittnummer an beiden Enden der Schnittlinie (Kurs: 1 … 1)
    const cutSvg = drawFigure(tz.model, tr, { width: 800, cut: { bars: [], line: [[5, 3.5], [5, -1]], number: 1 } }).svg;
    checks.push({ ok: [...cutSvg.matchAll(/<g class="fw-cut-number"><text[^>]*>1<\/text><\/g>/g)].length === 2 && !drawFigure(tz.model, tr, { width: 800, cut: { bars: [], line: [[5, 3.5], [5, -1]] } }).svg.includes('fw-cut-number'), text: 'Schnittnummer (view.cut.number) an beiden Enden der Schnittlinie' });
    // Legende: Unterlage, Nullstab-Muster ohne Strichelung
    const legend = (base.svg.match(/<g class="fw-fig-legend">(.*?)<\/g>/) || [])[1] || '';
    checks.push({ ok: legend.startsWith('<rect class="fw-legend-bg"') && !legend.includes('stroke-dasharray') && count(legend, 'class="fw-swatch fw-zero"') === 4, text: 'Legende mit Unterlage, Nullstab als „— // —“' });
    // Massketten einheitlich mit 2 Dezimalen
    const sk = byId('sichel-kurs') || byId('sichel');
    const skDims = [...drawFigure(sk.model, solveTruss(sk.model), { width: 800 }).svg.matchAll(/data-dim="[xz]"[^>]*>([^<]+)</g)].map((m) => m[1]);
    checks.push({ ok: skDims.length > 3 && skDims.every((t) => /^\d+\.\d\d$/.test(t)), text: `Massketten einheitlich mit 2 Dezimalen (${skDims.slice(0, 4).join(', ')})` });
    // Strich direkt am Buchstaben, dann der Index
    const primed = clone(tz.model);
    primed.bars[0].name = "D2'";
    checks.push({ ok: drawFigure(primed, null, { width: 1000, ...named }).svg.includes('>D′<tspan'), text: 'Stabname mit Strich: D′₂ (Strich direkt am Buchstaben)' });
    groups.push({ title: 'Skizze: Darstellung (Druck, Farben, Schilder, Lager, Schnitt)', checks });
  }

  // ---------------------------------------------------------------- Optik-Check 2
  {
    const checks = [];
    const named = { labels: { nodes: true, bars: true } };
    // M1: Last, deren Pfeil auf einem Stab läge, kommt auf die freie Seite (LA-2 A1, F₄ an Knoten 5 neben V₂)
    const la21 = byId('la2-a1');
    if (la21) {
      const r = solveTruss(la21.model);
      const { frame } = drawFigure(la21.model, r, { width: 800, ...named });
      const ok = la21.model.loads.every((l) => {
        const a = frame.loads[l.id];
        const n = la21.model.nodes.find((k) => k.id === l.node);
        const [nx, ny] = frame.toScreen(n.x, n.z);
        const body = a.free === 'tail' ? [a.tail[0] - nx, a.tail[1] - ny] : [a.tip[0] - nx, a.tip[1] - ny];
        const ang = Math.atan2(body[1], body[0]);
        return la21.model.bars.filter((b) => b.a === l.node || b.b === l.node).every((b) => {
          const o = la21.model.nodes.find((k) => k.id === (b.a === l.node ? b.b : b.a));
          const [ox, oy] = frame.toScreen(o.x, o.z);
          let d = Math.abs(Math.atan2(oy - ny, ox - nx) - ang) % (2 * Math.PI);
          if (d > Math.PI) d = 2 * Math.PI - d;
          return d > 8 * Math.PI / 180;
        });
      });
      checks.push({ ok, text: 'Trapezträger, Lager am Obergurt: kein Lastpfeil liegt auf einem Stab (F₄ auf der freien Seite)' });
    }
    // S5: senkrechte Schilder lesen sich wie die Masse von unten nach oben
    const k11 = byId('kap4-b11');
    const tall = drawFigure(k11.model, solveTruss(k11.model), { width: 800, ...named }).svg;
    const rotations = [...tall.matchAll(/class="lbl fw-value[^"]*"[^>]*transform="[^"]*rotate\(([-\d.]+)\)"/g)].map((m) => Number(m[1]));
    checks.push({ ok: rotations.length > 0 && rotations.every((d) => d >= -90 && d < 90) && rotations.includes(-90), text: `senkrechte Schilder um −90° gedreht wie die Masse (${[...new Set(rotations)].join(', ')})` });
    // S6: Masshilfslinien der Höhenkette reichen bis zum Knoten (durch Schrift unterbrochen)
    const sk = byId('sichel-kurs') || byId('sichel');
    const { svg: sks, frame: skf } = drawFigure(sk.model, solveTruss(sk.model), { width: 800, ...named });
    const exts = [...sks.matchAll(/<line class="dim-ext" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
    const reach = sk.model.nodes.every((n) => {
      const [nx, ny] = skf.toScreen(n.x, n.z);
      const atZ = exts.filter(([x1, y1, x2, y2]) => Math.abs(y1 - y2) < 0.2 && Math.abs(y1 - ny) < 0.3);
      const rightmost = Math.max(...sk.model.nodes.filter((m) => Math.abs(m.z - n.z) < 1e-7).map((m) => skf.toScreen(m.x, m.z)[0]));
      return atZ.length && Math.min(...atZ.map((e) => Math.min(e[0], e[2]))) <= rightmost + 50;
    });
    checks.push({ ok: reach, text: 'Höhenkette: jede Masshilfslinie beginnt am Bauteil, nicht im Leeren' });
    // K8: Raster auf ganzen Pixeln, dicht nur Hauptlinien
    const t = trapez();
    const gridSvg = drawFigure(t, null, { width: 800, showGrid: true, gridStep: 0.5 }).svg;
    const coords = [...gridSvg.matchAll(/class="grid-(?:major|minor)"|<line x1="([\d.]+)" y1="0" x2/g)].map((m) => m[1]).filter(Boolean).map(Number);
    checks.push({ ok: coords.length > 3 && coords.every((x) => Math.abs((x % 1) - 0.5) < 1e-9), text: 'Raster auf ganzen Pixeln (+0.5)' });
    const dense = drawFigure(t, null, { width: 360, showGrid: true, gridStep: 0.1 }).svg;
    checks.push({ ok: dense.includes('grid-major') && !dense.includes('grid-minor'), text: 'dichtes Raster (unter 10 px): nur Hauptlinien' });
    // K11: ein gewählter Stab hebt nur das überspannte Mass hervor
    const tr = solveTruss(t);
    const diag = t.bars.find((b) => b.a === 1 && b.b === 2); // Knoten (2, 2.5) – (4, 0)
    const focused = [...drawFigure(t, tr, { width: 800, selection: [`A:${diag.id}`] }).svg.matchAll(/<text[^>]*font-weight="700"[^>]*data-dim="(x|z)"[^>]*data-va="([^"]+)" data-vb="([^"]+)"/g)]
      .map((m) => `${m[1]}:${m[2]}-${m[3]}`);
    checks.push({ ok: focused.length === 2 && focused.includes('x:2-4') && focused.includes('z:0-2.5'), text: `Auswahl eines Stabs: nur das überspannte Mass hervorgehoben (${focused.join(', ')})` });
    // S9: Schrift 150 % – Beschriftung wächst mit (halb so stark), schmal früher „nur Namen“
    const big = drawFigure(t, tr, { width: 800, ...named, fontScale: 1.5 });
    const small = drawFigure(t, tr, { width: 800, ...named });
    const fontOf = (svg) => Number((svg.match(/class="lbl fw-load-label[^"]*"[^>]*><text[^>]*font-size="([\d.]+)"/) || [])[1]);
    checks.push({ ok: Math.abs(fontOf(big.svg) / fontOf(small.svg) - 1.25) < 0.02, text: `Schrift 150 %: Lastschrift ${fontOf(small.svg)} → ${fontOf(big.svg)} px` });
    // M5/M4: schmal einheitlich – entweder alle Schilder mit Wert auf dem Stab oder nur Namen mit Vorzeichen, nie gemischt
    let uniform = true;
    let signed = true;
    for (const ex of EXAMPLES.filter((e) => !e.hidden && e.expected && e.expected.N)) {
      for (const width of [322, 453]) {
        const { svg, frame: { note } } = drawFigure(ex.model, solveTruss(ex.model), { width, ...named });
        const texts = [...svg.matchAll(/class="lbl fw-value[^>]*>.*?<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
        // gemischt = Werte mit Vorzeichen (+12.81) neben blossen Vorzeichen (O₁ −)
        const values = texts.filter((x) => /[+−]\d/.test(x)).length;
        const bare = texts.filter((x) => / [+−]$/.test(x)).length;
        if (values && bare) uniform = false;
        if (note && !texts.every((x) => / [+−0]$/.test(x))) signed = false;
        if (!note && svg.includes('fw-leader')) uniform = false;
      }
    }
    checks.push({ ok: uniform, text: 'schmal (322/453 px): Schilder einheitlich, ohne Bezugslinien – sonst nur Namen' });
    checks.push({ ok: signed, text: 'nur Namen: mit Vorzeichen (O₁ −, D₂ +, V₁ 0), Zug/Druck auch ohne Farbe lesbar' });
    // S2/S3: kräftigere Stäbe und deutliche Dreiecke
    checks.push({ ok: small.svg.includes('stroke-width="3.2" stroke-linecap="butt"') && small.svg.includes('class="fw-tri"') && /class="fw-tri"[^>]*stroke-width="1.7"/.test(small.svg), text: 'Stäbe 3.2 px, Zug/Druck-Dreiecke mit 1.7 px Rand' });
    // Überdeckungen (frame.labels) schmal: keine
    const poly = (b) => {
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.cx + (c * i * b.w) / 2 - (s * j * b.h) / 2, b.cy + (s * i * b.w) / 2 + (c * j * b.h) / 2]);
    };
    const sep = (P, Q) => {
      for (const R of [P, Q]) {
        for (let i = 0; i < 4; i++) {
          const [x1, y1] = R[i];
          const [x2, y2] = R[(i + 1) % 4];
          const n = [y1 - y2, x2 - x1];
          const a = P.map(([x, y]) => x * n[0] + y * n[1]);
          const b = Q.map(([x, y]) => x * n[0] + y * n[1]);
          if (Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) <= 1.5 * Math.hypot(...n)) return true;
        }
      }
      return false;
    };
    let narrowHits = 0;
    for (const ex of EXAMPLES.filter((e) => !e.hidden && e.id !== 'strukturtest')) {
      for (const width of [322, 453]) {
        const list = drawFigure(ex.model, solveTruss(ex.model), { width, ...named }).frame.labels.map(poly);
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (!sep(list[i], list[j])) narrowHits++;
      }
    }
    checks.push({ ok: narrowHits === 0, text: `322 und 453 px (ohne den Stresstest mit fünf Lasten an einem Knoten): keine Beschriftung überdeckt eine andere (${narrowHits})` });
    groups.push({ title: 'Skizze: Darstellung (Lasten, Schilder, Masse, Raster, Schrift)', checks });
  }

  // ---------------------------------------------------------------- Sprache
  {
    const checks = [];
    const before = lang();
    const t = trapez();
    const result = solveTruss(t);
    setLanguage('de', { store: false });
    const de = drawFigure(t, result, { width: 800 }).svg;
    const deBar = drawFigure(t, result, { width: 1400, colorBy: 'bar' }).svg;
    setLanguage('en', { store: false });
    const en = drawFigure(t, result, { width: 800 }).svg;
    const enBar = drawFigure(t, result, { width: 1400, colorBy: 'bar' }).svg;
    const enPlain = drawFigure(t, null, { width: 800 }).svg;
    setLanguage(before === 'en' ? 'en' : 'de', { store: false });
    checks.push({ ok: de.includes('aria-label="Systemskizze des Fachwerks mit Lasten') && de.includes('Stabkräfte [kN]:') && de.includes('>Druck −<') && de.includes('>Nullstab<') && deBar.includes('Farbe je Stab'), text: 'Deutsch: aria-label und Legende' });
    checks.push({ ok: en.includes('aria-label="Truss diagram with loads') && en.includes('Bar forces [kN]:') && en.includes('>compression −<') && enBar.includes('one colour per bar') && enPlain.includes('aria-label="Truss diagram"'), text: 'Englisch: aria-label und Legende' });
    groups.push({ title: 'Skizze: Texte DE/EN', checks });
  }

  // ---------------------------------------------------------------- Prüfrunde 05.12.: Handy und dichte Fachwerke
  {
    const checks = [];
    const named = { labels: { nodes: true, bars: true } };
    const girder = (fields) => {
      const pts = [];
      const prs = [];
      for (let i = 0; i <= fields; i++) pts.push([2 * i, 0], [2 * i, 2]);
      for (let i = 0; i <= fields; i++) {
        prs.push([2 * i, 2 * i + 1]);
        if (i < fields) prs.push([2 * i, 2 * i + 2], [2 * i + 1, 2 * i + 3], [2 * i + 1, 2 * i + 2]);
      }
      const loads = [];
      for (let i = 1; i < fields; i++) loads.push([2 * i + 1, 10, 270]);
      return model({ nodes: pts, bars: prs, supports: [[0, 'fest', 'unten'], [2 * fields, 'los', 'unten']], loads });
    };
    const textsOf = (svg, cls) => [...svg.matchAll(new RegExp(`class="lbl ${cls}[^"]*"[^>]*>(?:<line[^>]*/>)?(?:<rect[^>]*/>)?<text[^>]*>(.*?)</text>`, 'g'))].map((m) => m[1].replace(/<[^>]+>/g, ''));
    // 50 Knoten / 97 Stäbe bei 874 px (Karte bei 1400 px): mittlere Stablänge rund 35 px → keine Werte an den Stäben
    const g24 = girder(24);
    const d24 = drawFigure(g24, solveTruss(g24), { width: 874, ...named });
    const values24 = textsOf(d24.svg, 'fw-value').filter((t) => /\d\.\d/.test(t));
    const loads24 = textsOf(d24.svg, 'fw-load-label');
    checks.push({ ok: !values24.length && loads24.length > 0 && loads24.every((t) => /^F\d+$/.test(t)) && /siehe Tabelle/.test(d24.frame.note), text: `Träger mit 24 Feldern bei 874 px: keine Werte an den Stäben, Lasten nur mit Namen, Hinweis auf die Tabelle (${loads24.slice(0, 3).join(', ')} …)` });
    // dicht: Last- und Knotennamen entfallen, wenn sie nur auf anderen Beschriftungen Platz fänden
    const g99 = girder(99);
    const d99 = drawFigure(g99, solveTruss(g99), { width: 874, ...named });
    const loads99 = textsOf(d99.svg, 'fw-load-label').length;
    checks.push({ ok: loads99 > 0 && loads99 < 98, text: `Träger mit 99 Feldern: nur die Lastnamen, die frei Platz finden (${loads99} von 98)` });
    // nicht dicht: 9 Felder (mittlere Stablänge über 70 px) behalten Werte und Lasten mit Wert
    const g9 = girder(9);
    const d9 = drawFigure(g9, solveTruss(g9), { width: 874, ...named });
    checks.push({ ok: textsOf(d9.svg, 'fw-value').some((t) => /\d\.\d/.test(t)) && textsOf(d9.svg, 'fw-load-label').every((t) => / = /.test(t)), text: 'Träger mit 9 Feldern bei 874 px: Werte an den Stäben und an den Lasten wie bisher' });
    // gezoomt wird die Skizze wieder weit genug: Werte kommen zurück
    const zoomed = drawFigure(g24, solveTruss(g24), { width: 874, ...named, zoom: 4 });
    checks.push({ ok: textsOf(zoomed.svg, 'fw-value').some((t) => /\d\.\d/.test(t)), text: 'Träger mit 24 Feldern, Zoom 400 %: Werte an den Stäben wieder da' });
    // kein Beispiel gilt bei 800 px als dicht (Werte wie bisher)
    const lost = EXAMPLES.filter((e) => !e.hidden && solveTruss(e.model).ok && e.model.bars.length > 2).filter((e) => !textsOf(drawFigure(e.model, solveTruss(e.model), { width: 800, ...named }).svg, 'fw-value').some((t) => /\d\.\d/.test(t)));
    checks.push({ ok: !lost.length, text: `Beispiele bei 800 px: alle mit Werten an den Stäben${lost.length ? ` – ohne: ${lost.map((e) => e.id).join(', ')}` : ''}` });
    // Handy: Schilder verdecken keine Knoten mehr; Lasten nur mit Namen (Wert in der Tabelle)
    for (const id of ['strukturtest', 'la2-a2', 'vorb2-pruefung']) {
      const ex = byId(id);
      const fig = drawFigure(ex.model, solveTruss(ex.model), { width: 335, ...named });
      const loadTexts = textsOf(fig.svg, 'fw-load-label');
      checks.push({ ok: !fig.svg.includes('fw-value') && loadTexts.every((t) => !t.includes('=')) && /siehe Tabelle/.test(fig.frame.note), text: `Handy 335 px, ${ex.title}: keine Stabschilder auf Stäben und Knoten, Lasten nur mit Namen` });
    }
    setLanguage('en', { store: false });
    const enNote = drawFigure(byId('trapez').model, solveTruss(byId('trapez').model), { width: 322, ...named }).frame.note;
    setLanguage('de', { store: false });
    checks.push({ ok: enNote.includes('Bar names and forces: see table'), text: 'Hinweis auf Englisch: „Bar names and forces: see table“' });
    groups.push({ title: 'Skizze: Handy und dichte Fachwerke (Prüfrunde 05.12.)', checks });
  }

  // ---------------------------------------------------------------- Tausendertrennung (Restpunkt Prüfrunde 2)
  // Stabkräfte, Lagerkräfte und Lasten ab 1 000 wie in den Ergebnistabellen mit schmalem Leerzeichen (U+202F)
  {
    const checks = [];
    const T = '\u202f';
    const named = { labels: { nodes: true, bars: true } };
    const textsOf = (svg, cls) => [...svg.matchAll(new RegExp(`<g class="lbl ${cls}[^"]*"[^>]*>(.*?)</g>`, 'g'))].map((m) => m[1].replace(/<[^>]+>/g, ''));
    const LONG = /(^|[^\d.A-Za-z])\d{4,}/;
    const pairs = [[forceText(-2561.25), `−2${T}561.25`], [forceText(1000), `+1${T}000.00`], [forceText(999.994), '+999.99'], [forceText(-1234.5, 0), `−1${T}235`], [forceText(12.5), '+12.50']];
    checks.push({ ok: pairs.every(([got, want]) => got === want), text: `Stabwert ab 1 000 getrennt, darunter wie bisher: ${pairs.map(([got]) => got).join(', ')}` });
    const big = (ex, factor) => {
      const m = clone(ex.model);
      m.loads.forEach((l) => { l.F *= factor; });
      return m;
    };
    const tz = big(byId('trapez'), 100);
    const seen = {};
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const { svg } = drawFigure(tz, solveTruss(tz), { width: 800, decimals: 2, ...named });
      const values = textsOf(svg, 'fw-value');
      const reactions = textsOf(svg, 'fw-reaction');
      const loads = textsOf(svg, 'fw-load-label');
      const all = [...values, ...reactions, ...loads];
      const ok = values.includes(`D1 = −2${T}561.25`) && values.includes(`U2 = +2${T}800.00`) && values.includes('D3 = −640.31')
        && reactions.includes(`Az = 2${T}000.00 kN`) && loads.includes(`F1 = 1${T}000.00 kN`) && loads.includes('F5 = 500.00 kN')
        && !all.some((t) => LONG.test(t));
      seen[language] = all.join(' | ');
      checks.push({ ok, text: `Trapez ×100, 800 px (${language}): Stäbe, Lager und Lasten getrennt (${[values[2], reactions[0], loads[0]].join('; ')})` });
    }
    setLanguage('de', { store: false });
    checks.push({ ok: seen.de === seen.en, text: 'Trapez ×100: dieselben Zahlen in DE und EN' });
    // längere Schilder: keine Beschriftung überdeckt eine andere (Schätzung der Textbreite ohne Browser)
    for (const factor of [100, 1000]) {
      const hits = [];
      for (const ex of EXAMPLES.filter((e) => !e.hidden)) {
        const m = big(ex, factor);
        for (const width of [343, 440, 800, 1400]) hits.push(...overlaps(drawFigure(m, solveTruss(m), { width, ...named }).frame).map((h) => `${ex.id}@${width}: ${h}`));
      }
      checks.push({ ok: !hits.length, text: `alle Beispiele mit ${factor}-fachen Lasten in 343/440/800/1400 px: keine Beschriftung überdeckt eine andere${hits.length ? ` – ${hits.slice(0, 3).join(', ')}` : ''}` });
    }
    // knappe Form ohne „ = “ nur als letzter Ausweg: bei normalen Lasten in 800 und 1400 px überall „Name = Wert“
    const terse = EXAMPLES.filter((e) => !e.hidden && solveTruss(e.model).ok).flatMap((ex) => [800, 1400].flatMap((width) => textsOf(drawFigure(ex.model, solveTruss(ex.model), { width, ...named }).svg, 'fw-value').filter((t) => /\d/.test(t) && !t.includes(' = ')).map((t) => `${ex.id}@${width}: ${t}`)));
    checks.push({ ok: !terse.length, text: `normale Lasten, 800/1400 px: Stabschilder mit „ = “${terse.length ? ` – ohne: ${terse.slice(0, 3).join(', ')}` : ''}` });
    groups.push({ title: 'Skizze: Tausendertrennung (Restpunkt Prüfrunde 2)', checks });
  }

  return groups;
}
