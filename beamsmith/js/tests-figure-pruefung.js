// Prüfrunde „Zeichnungen“ (Funde ZA-… und ZB-…): Systemskizze am Handy, mit Schrift-Zoom und im Massstab.
// Ohne Browser prüfbar: Die Skizze wird wie in app.js gezeichnet (Breite 440 und Schriftfaktor wie am Handy) und das
// SVG ausgewertet. Textbreiten schätzt figure.js ausserhalb des Browsers (Zeichen × Grösse), hier gleich.
import { EXAMPLES } from './examples.js';
import { solve, resolveModel } from './statik.js';
import { renderFigure, computeLayout, textWidth } from './figure.js';

// Handy 375 px: Skizze 321 px breit (100 %), 305 px (130 %), 295 px (150 %); app.js gibt textScale = 440 / Breite in
// CSS-Pixeln (die mit dem Zoom sinkt). Ein Bildpunkt der Skizze ist am Schirm breite / 440 px gross.
const PHONE = [
  { zoom: 1, screen: 321 },
  { zoom: 1.3, screen: 305 },
  { zoom: 1.5, screen: 295 },
].map((p) => ({ ...p, textScale: (440 * p.zoom) / p.screen, k: p.screen / 440 }));
const HANDY = PHONE[0].textScale;
const COLORS = { q: '#b8329e', reaction: '#15803d' };

const F = (dir, value, x) => ({ kind: 'F', dir, value, x, z: null, name: '' });
const Q = (dir, value, x1, x2, v2) => ({ kind: 'q', dir, value, x1, x2, ...(v2 != null ? { value2: v2 } : {}), name: '' });
const beam = (L) => [{ x: 0, z: 0 }, { x: L, z: 0 }];
const B = { E: 210000, I: 8356, A: 53.8 };
// eigene Proben der Prüfer: „eng“ (viele kurze Masse, ZB-1), „fuenf“ (5 Lager auf 20 m, ZB-2), Stütze (ZA-8)
const PROBES = {
  eng: { axis: beam(8), beam: B, supports: [{ type: 'fest', x: 0 }, { type: 'rolle', x: 4 }, { type: 'rolle', x: 8 }], loads: [F('down', 12.5, 1), F('down', 250.75, 1.3), F('down', 7, 1.5), Q('down', 3.25, 2, 2.6), Q('down', 15, 5.9, 7.9, 30), F('up', 20, 7.95)] },
  fuenf: { axis: beam(20), beam: B, supports: [{ type: 'einspannung', x: 0 }, { type: 'rolle', x: 4 }, { type: 'rolle', x: 9 }, { type: 'rolle', x: 13 }, { type: 'einspannung', x: 20 }], loads: [Q('down', 12, 0, 20), F('down', 40, 6.5), F('down', 40, 11), F('up', 15, 16.5), Q('down', 0, 13, 20, 25)] },
};
const demo = EXAMPLES.find((e) => e.id === 'demo').model;
PROBES.stuetze = { ...demo, supports: demo.supports.map((s, i) => (i === 1 ? { ...s, z: -3 } : s)) };

const modelOf = (id) => PROBES[id] || EXAMPLES.find((e) => e.id === id).model;
function draw(id, width, textScale, extra = {}) {
  const model = { pivot: 'B', ...modelOf(id) };
  const result = solve(model);
  const resolved = result.resolved || resolveModel(model);
  return { fig: renderFigure(result, resolved, { width, textScale, ...extra }), result, resolved };
}

// ---------- SVG auswerten ----------

// Texte mit Lage, Grösse (samt Faktor umschliessender scale-Gruppen), geschätzter Breite und Kasten der Schrift
function parseTexts(svg) {
  const out = [];
  const stack = [];
  const re = /<g\b([^>]*)>|<\/g>|<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = re.exec(svg))) {
    if (m[0].startsWith('</g')) { stack.pop(); continue; }
    if (m[0].startsWith('<g')) {
      const s = m[1].match(/transform="scale\(([\d.]+)\)"/);
      stack.push({ scale: s ? Number(s[1]) : 1, ref: (m[1].match(/data-ref="([^"]*)"/) || [])[1] || null, lbl: /class="lbl"/.test(m[1]) });
      continue;
    }
    const attr = (name) => (m[2].match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`)) || [])[1] ?? null;
    const scale = stack.reduce((p, g) => p * g.scale, 1);
    const size = Number(attr('font-size'));
    const text = m[3].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    // Breite wie in figure.js (im Browser gemessen, sonst geschätzt), Index als „A_z“
    const content = m[3].replace(/<tspan dy="[^"]*" font-size="[\d.]+">([^<]*)<\/tspan>/, '_$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    const weight = attr('font-weight');
    const w = textWidth(content, size, weight ? Number(weight) : undefined);
    const x = Number(attr('x'));
    const y = Number(attr('y'));
    const anchor = attr('text-anchor') || 'start';
    const x1 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    const rotated = /rotate\(/.test(attr('transform') || '');
    // sichtbare Schrift (Ober- bis Unterlänge), gedrehte Masszahl um ihren Punkt gedreht
    const box = rotated
      ? { x1: x - 0.72 * size, y1: y - w / 2, x2: x + 0.22 * size, y2: y + w / 2 }
      : { x1: x1 + 1, y1: y - 0.72 * size, x2: x1 + w - 1, y2: y + 0.22 * size };
    const group = [...stack].reverse().find((g) => g.ref);
    out.push({ text, x, y, size, shown: size * scale, anchor, box, rotated, fill: attr('fill'), cls: attr('class') || '', ref: group ? group.ref : null, lbl: stack.some((g) => g.lbl) });
  }
  return out;
}
const lines = (svg, cls) => [...svg.matchAll(new RegExp(`<line class="${cls}" x1="([-\\d.]+)" y1="([-\\d.]+)" x2="([-\\d.]+)" y2="([-\\d.]+)"`, 'g'))]
  .map((m) => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) }));
// schneidet die Strecke den Kasten (Liang–Barsky)?
function hits(s, b, pad = 0) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, s.x1 - (b.x1 - pad)], [dx, b.x2 + pad - s.x1], [-dy, s.y1 - (b.y1 - pad)], [dy, b.y2 + pad - s.y1]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; } else {
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
  }
  return t1 - t0 > 1e-9;
}
const num = (s) => parseFloat(String(s).replace(',', '.'));
// Massstellen der Kette ohne Auswahl (wie figure.js): Achse, Lager, Lasten, Enden der Streckenlasten
function chainXs(resolved) {
  const xs = [];
  const add = (x) => { if (Number.isFinite(x) && !xs.some((v) => Math.abs(v - x) < 1e-7)) xs.push(x); };
  resolved.axis.forEach((p) => add(p.x));
  resolved.supports.forEach((s) => add(s.x));
  resolved.points.forEach((p) => add(p.x));
  resolved.qloads.forEach((q) => { add(q.x1); add(q.x2); });
  return xs.sort((a, b) => a - b);
}

// ---------- Prüfungen ----------

export function figurePruefungChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const ids = EXAMPLES.map((e) => e.id);

  // Punkt 1–3: jedes Teilmass mit Zahl, Summe = Gesamtmass, keine Teilmass-Zahl unter der Kettenlinie (ZA-1, ZA-2,
  // ZA-3, ZB-1, ZB-2); im Massstab keine Masszahl auf einem Schrägstrich (ZB-3)
  const chainCase = (id, width, textScale, extra = {}) => {
    const { fig, resolved } = draw(id, width, textScale, extra);
    const xs = chainXs(resolved);
    const dims = parseTexts(fig.svg).filter((t) => /dim-text/.test(t.cls) && !t.rotated);
    const pieces = dims.filter((t) => t.y < fig.dimY);
    const totals = dims.filter((t) => t.y > fig.dimY);
    const sum = pieces.reduce((s, t) => s + num(t.text), 0);
    const total = xs.length > 2 ? num(totals[0] && totals[0].text) : sum;
    const ok = pieces.length === xs.length - 1 && totals.length === (xs.length > 2 ? 1 : 0) && Math.abs(sum - total) < 0.011;
    const slashes = lines(fig.svg, 'dim-tick');
    const onSlash = pieces.filter((t) => slashes.some((s) => hits(s, t.box, 0.5))).map((t) => t.text);
    return { ok: ok && !onSlash.length, note: `${id}: ${pieces.map((t) => t.text).join(' + ')} = ${totals.map((t) => t.text).join('')}${onSlash.length ? ` (auf Schrägstrich: ${onSlash.join(', ')})` : ''}` };
  };
  const chainGroup = (title, list) => {
    const bad = list.filter((c) => !c.ok);
    add(!bad.length, `${title}: ${list.length - bad.length}/${list.length} Ketten vollständig, Summe = Gesamtmass, Zahlen über der Kettenlinie${bad.length ? ` – ${bad.map((c) => c.note).join('; ')}` : ''}`);
  };
  chainGroup('Masskette am Handy (375 px)', [...ids, 'eng', 'fuenf', 'stuetze'].map((id) => chainCase(id, 440, HANDY)));
  chainGroup('Masskette am Handy mit Schrift 130 %', ids.map((id) => chainCase(id, 440, PHONE[1].textScale)));
  chainGroup('Masskette bei 1280 px mit Schrift 130 % (Skizze 558 breit)', [...ids, 'eng'].map((id) => chainCase(id, 558, 1)));
  chainGroup('Masskette breit (1000)', [...ids, 'eng', 'fuenf'].map((id) => chainCase(id, 1000, 1)));
  const paperOf = { demo: { length: 0.5, force: 5, moment: 10 }, 'desktop-beispiel': { length: 1, force: 2, moment: 5 }, zweifeld: { length: 0.5, force: 25, moment: 50 } };
  chainGroup('Zeichnen im Massstab: Masskette in cm am Handy und bei 768/1280 px, keine Zahl auf einem Schrägstrich',
    Object.entries(paperOf).flatMap(([id, paper]) => [chainCase(id, 440, HANDY, { paper }), chainCase(id, 714, 1, { paper }), chainCase(id, 724, 1, { paper })]));

  // Punkt 5 und 12: Masshilfslinien laufen nicht durch Beschriftungen, Lagernamen halten Abstand (ZA-6, ZA-15, ZB-13)
  const struck = [];
  const namesClose = [];
  for (const [width, textScale] of [[440, HANDY], [440, PHONE[1].textScale], [558, 1], [1000, 1]]) {
    for (const id of [...ids, 'eng', 'fuenf']) {
      const { fig, resolved } = draw(id, width, textScale);
      const texts = parseTexts(fig.svg);
      const ext = lines(fig.svg, 'dim-ext');
      for (const t of texts) if (ext.some((s) => hits(s, t.box))) struck.push(`${id} ${width}: „${t.text}“`);
      // Lagername: keine fremde Hilfslinie näher als 2 Einheiten; bei seinem Lager (höchstens 50 Einheiten daneben)
      resolved.supports.forEach((s, i) => {
        const name = texts.find((t) => t.ref === `S:${i}` && t.text === s.name);
        if (!name) return;
        const sx = fig.layout.X(s.x);
        const far = Math.abs((name.box.x1 + name.box.x2) / 2 - sx) > 50;
        if (ext.some((e) => hits(e, name.box, 2)) || far) namesClose.push(`${id} ${width}: ${s.name}${far ? ' (weit weg)' : ''}`);
      });
    }
  }
  add(!struck.length, `Masshilfslinien enden vor jeder Beschriftung (Handy 100/130 %, 558, 1000)${struck.length ? ` – durch: ${struck.slice(0, 8).join(', ')}` : ''}`);
  add(!namesClose.length, `Lagernamen mit Abstand zu fremden Masshilfslinien und bei ihrem Lager${namesClose.length ? ` – ${namesClose.slice(0, 8).join(', ')}` : ''}`);

  // Punkt 6 und 9: am Handy keine Schrift unter 11 px, auch das Höhenmass der Stütze; mit dem Zoom wächst sie
  // (ZA-8, ZA-9, ZB-9: bisher Schriftfaktor auf 1.4 begrenzt, bei 150 % nur 11.3 px; Höhenmass 8.8 px)
  for (const p of PHONE) {
    let min = Infinity;
    let where = '';
    for (const id of [...ids, 'stuetze', 'eng', 'fuenf']) {
      for (const t of parseTexts(draw(id, 440, p.textScale).fig.svg)) {
        const px = t.shown * p.k;
        if (px < min) { min = px; where = `${id} „${t.text}“`; }
      }
    }
    add(min >= 11 - 1e-6, `Handy, Schrift ${Math.round(p.zoom * 100)} %: kleinste Schrift der Skizze ${min.toFixed(1)} px (${where}), mindestens 11 px`);
  }
  const heightText = parseTexts(draw('stuetze', 440, HANDY).fig.svg).find((t) => t.rotated);
  add(heightText && heightText.shown * PHONE[0].k >= 11, `Höhenmass der Stütze am Handy: ${heightText ? `„${heightText.text}“ ${(heightText.shown * PHONE[0].k).toFixed(1)} px` : 'fehlt'}`);
  const grow = PHONE.map((p) => {
    const t = parseTexts(draw('demo', 440, p.textScale).fig.svg).find((x) => x.text.startsWith('Bz ='));
    return t ? t.shown * p.k : 0;
  });
  add(grow[0] < grow[1] && grow[1] < grow[2] && PHONE.every((p, i) => Math.abs(grow[i] - 12 * p.zoom) < 0.2),
    `Schrift-Zoom am Handy: B_z ${grow.map((g) => g.toFixed(1)).join(' → ')} px bei 100/130/150 % (wächst wie die übrige Schrift)`);

  // Punkt 4: Werte stehen, wo Platz ist (ZA-5, ZB-10). Ohne Browser wird fette Schrift breiter geschätzt (0.6 × Grösse
  // je Zeichen); geprüft werden daher die Werte, die am Handy wegfielen, obwohl daneben Platz ist. D_z in dreifeld hat
  // am Handy keinen Platz (zwischen C- und D-Pfeil steht C_z) und steht weiterhin nur mit Namen.
  const shortForms = [];
  const expected = { 'kragarm-q': ['A_z'], beidseitig: ['M_B'], zweifeld: ['A_z'], dreifeld: ['A_z'], 'desktop-beispiel': ['q_1'] };
  for (const id of ['kragarm-q', 'beidseitig', 'zweifeld', 'dreifeld', 'desktop-beispiel', 'demo', 'teil-q', 'einspannung-rolle', 'kragarm', 'einfeld-q']) {
    const { fig } = draw(id, 440, HANDY);
    const shown = parseTexts(fig.svg).map((t) => t.text);
    const shorts = [...fig.svg.matchAll(/<g class="lbl" data-ref="[^"]*"><title>([^<]*)<\/title>/g)].map((m) => m[1]);
    // Beispiele ohne Eintrag: gar keine Kurzform; sonst die genannten Werte voll
    if (!expected[id]) shorts.forEach((x) => shortForms.push(`${id}: ${x}`));
    else for (const name of expected[id]) if (!shown.some((x) => x.startsWith(`${name.replace('_', '')} = `))) shortForms.push(`${id}: ${name}`);
  }
  add(!shortForms.length, `Handy: Werte mit Zahl (kragarm-q A_z, beidseitig M_B, zweifeld/dreifeld A_z, desktop-beispiel q₁; demo, teil-q, einspannung-rolle, kragarm, einfeld-q ganz)${shortForms.length ? ` – nur Name: ${shortForms.join(', ')}` : ''}`);

  // Punkt 4 und 8: Einspannmoment nicht neben dem Schaft der Lagerkraft (ZA-5, ZA-16), Führungslinien berühren keine
  // Schrift (ZB-12)
  const beside = [];
  const touching = [];
  for (const [width, textScale] of [[440, HANDY], [1000, 1], [1364, 1]]) {
    for (const id of ['kragarm', 'kragarm-q', 'einspannung-rolle', 'beidseitig', 'desktop-beispiel']) {
      const { fig } = draw(id, width, textScale);
      const texts = parseTexts(fig.svg);
      // senkrechte Pfeile der Lagerkräfte (grün)
      const shafts = [...fig.svg.matchAll(/<g data-ref="(S:\d+)"><line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" stroke="#15803d"/g)]
        .map((m) => ({ ref: m[1], x: Number(m[2]), y1: Math.min(Number(m[3]), Number(m[5])) - 10, y2: Math.max(Number(m[3]), Number(m[5])) + 10, vertical: Math.abs(Number(m[2]) - Number(m[4])) < 1e-6 }))
        .filter((s) => s.vertical);
      for (const t of texts.filter((x) => x.text.startsWith('M') && x.fill === COLORS.reaction)) {
        for (const s of shafts) {
          const gap = Math.min(Math.abs(t.box.x1 - s.x), Math.abs(t.box.x2 - s.x));
          if (t.box.y2 > s.y1 && t.box.y1 < s.y2 && gap < 14 && t.ref === s.ref) beside.push(`${id} ${width}: „${t.text}“`);
        }
      }
      for (const l of lines(fig.svg, 'lbl-leader')) {
        for (const t of texts) {
          const inside = (x, y) => x > t.box.x1 - 0.5 && x < t.box.x2 + 0.5 && y > t.box.y1 - 0.5 && y < t.box.y2 + 0.5;
          if (inside(l.x1, l.y1) || inside(l.x2, l.y2)) touching.push(`${id} ${width}: „${t.text}“`);
        }
      }
    }
  }
  add(!beside.length, `Einspannmoment steht am Bogen, nicht neben dem Pfeil der Lagerkraft (Handy, 1000, 1364)${beside.length ? ` – ${beside.join(', ')}` : ''}`);
  add(!touching.length, `Führungslinien enden mit Abstand vor der Schrift${touching.length ? ` – berührt: ${touching.join(', ')}` : ''}`);

  // Punkt 4: eine Führungslinie läuft nicht durch eine fremde Beschriftung, sonst scheint der Wert zu dieser zu gehören
  const crossing = [];
  for (const [width, textScale] of [[440, HANDY], [440, PHONE[1].textScale], [558, 1], [1000, 1]]) {
    for (const id of [...ids, 'eng', 'fuenf']) {
      const { fig } = draw(id, width, textScale);
      const texts = parseTexts(fig.svg);
      const re = /<line class="lbl-leader" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"[^>]*\/>(?:<rect[^>]*\/>)?<text x="([-\d.]+)" y="([-\d.]+)"/g;
      for (const m of fig.svg.matchAll(re)) {
        const s = { x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) };
        const own = texts.find((t) => t.x === Number(m[5]) && t.y === Number(m[6]));
        for (const t of texts) {
          if (t === own || t.rotated) continue;
          if (hits(s, t.box, -1)) crossing.push(`${id} ${width}/${textScale.toFixed(2)}: Linie von „${own ? own.text : '?'}“ durch „${t.text}“`);
        }
      }
    }
  }
  add(!crossing.length, `Führungslinien laufen durch keine fremde Beschriftung (Handy 100/130 %, 558, 1000)${crossing.length ? ` – ${crossing.slice(0, 8).join('; ')}` : ''}`);

  // Punkt 7: Beschriftung der Streckenlast frei über dem Block, über dem Block mittig (ZA-11, ZB-4)
  const qBad = [];
  // (desktop-beispiel bei 130 % nicht: ohne Browser reicht dort die geschätzte Breite von M_A über den ganzen Block)
  for (const [width, textScale] of [[440, HANDY], [440, PHONE[1].textScale], [1000, 1]]) {
    for (const id of ['einfeld-q', 'teil-q', 'demo', 'desktop-beispiel', 'kragarm-q', 'dreieck', 'zweifeld']) {
      if (id === 'desktop-beispiel' && textScale === PHONE[1].textScale) continue;
      const { fig } = draw(id, width, textScale);
      const block = fig.svg.match(/<polygon points="([^"]*)" fill="[^"]*" stroke="#b8329e"/);
      const label = parseTexts(fig.svg).find((t) => t.fill === COLORS.q);
      if (!block || !label) { qBad.push(`${id} ${width}: fehlt`); continue; }
      const pts = block[1].split(' ').map((p) => p.split(',').map(Number));
      const top = Math.min(...pts.map((p) => p[1]));
      const x1 = Math.min(...pts.map((p) => p[0]));
      const x2 = Math.max(...pts.map((p) => p[0]));
      const cx = (label.box.x1 + label.box.x2) / 2;
      if (label.box.y2 > top - 1.5) qBad.push(`${id} ${width}: Unterkante ${label.box.y2.toFixed(1)} / Block ${top.toFixed(1)}`);
      else if (cx < x1 || cx > x2) qBad.push(`${id} ${width}: neben dem Block`);
    }
  }
  add(!qBad.length, `Streckenlast: Beschriftung mit Abstand über dem Block und über ihm (Handy 100/130 %, 1000)${qBad.length ? ` – ${qBad.join(', ')}` : ''}`);

  // Punkt 10: Zeichnen im Massstab bei 1920 px (Skizze 1364 breit) nicht höher als das Fenster, Längen und Kräfte im
  // selben Verhältnis wie auf dem Blatt (ZA-18, ZB-17)
  {
    const paper = paperOf.demo;
    const { fig, result, resolved } = draw('demo', 1364, 1, { paper });
    const bz = result.reactions.find((s) => s.name === 'B');
    const shaft = fig.svg.match(/<g data-ref="S:1"><line x1="[-\d.]+" y1="([-\d.]+)" x2="[-\d.]+" y2="([-\d.]+)" stroke="#15803d"/);
    const arrow = shaft ? Math.abs(Number(shaft[2]) - Number(shaft[1])) + 9.5 : 0;
    const pxPerCm = fig.layout.scale * paper.length;
    const expected = (Math.abs(bz.Rz) / paper.force) * pxPerCm;
    const beamPx = (fig.layout.X(6) - fig.layout.X(0)) / (6 / paper.length);
    add(fig.height - fig.viewTop <= 800 && Math.abs(arrow - expected) < 1.5 && Math.abs(beamPx - pxPerCm) < 0.01,
      `Massstab bei 1920 px: Skizze ${Math.round(fig.height)} hoch (Fenster 1080), B_z ${arrow.toFixed(0)} px = ${(Math.abs(bz.Rz) / paper.force).toFixed(2)} cm · ${pxPerCm.toFixed(1)} px/cm wie die Trägerlänge`);
    const normal = computeLayout(resolved, 724).scale;
    add(Math.abs(draw('demo', 724, 1, { paper }).fig.layout.scale - normal) < 1e-9, 'Massstab bei 1280 px: Zeichnung nicht verkleinert (Pfeile kürzer als 300 px)');
  }

  // Punkt 11: Massstab-Angabe am Handy ganz im Bild – eigene Zeile unter der Drehpunkt-Zeile (ZA-4)
  const legendBad = [];
  for (const [id, paper] of [['einfeld-q', { length: 0.5, force: 20, moment: 50 }], ['teil-q', { length: 0.5, force: 10, moment: 50 }], ['einfeld-f', { length: 0.5, force: 5, moment: 20 }]]) {
    for (const [width, textScale] of [[440, HANDY], [440, PHONE[2].textScale], [1000, 1]]) {
      const t = parseTexts(draw(id, width, textScale, { paper }).fig.svg).find((x) => x.text.startsWith('Massstab 1:'));
      const right = t ? (t.x + t.box.x2 - t.box.x1 + 2) * (t.shown / t.size) : Infinity;
      if (!t || right > width - 2) legendBad.push(`${id} ${width}: ${t ? `endet bei ${right.toFixed(0)}` : 'fehlt'}`);
      if (t && width === 1000 && t.y !== 34) legendBad.push(`${id} 1000: nicht mehr neben der Drehpunkt-Zeile`);
    }
  }
  add(!legendBad.length, `Massstab-Angabe ganz lesbar, am Handy unter der Drehpunkt-Zeile, breit daneben${legendBad.length ? ` – ${legendBad.join(', ')}` : ''}`);

  return checks;
}
