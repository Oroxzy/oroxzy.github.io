// Schrittskizzen am Handy, im Schritt und im Druck (Prüfrunde 19.12.2026): Schrift mindestens 11 px, das Bild passt in
// seinen Rahmen, alle Namen stehen frei, der Knopf „gross zeigen“ deckt nichts ab, Kräfte heissen und zeigen überall
// gleich. Gezeichnet wird wie auf der Seite: am Bildschirm in der eigenen Breite, am Handy in der Breite des Rahmens.
import { EXAMPLES } from './examples.js';
import { renderSolution } from './solution.js';
import { bindSketches, drawSketch, setSketchOpen, sketchAtWidth, sketchUnits, withSketch } from './solution-sketch.js';
import { solveAny } from './tests-drawing.js';
import { setLanguage, lang } from './i18n.js';
import { clone } from './model.js';
// Lösungswege und Skizzen von Spundwand und Stützmauer melden sich beim Laden an
import './solution-sheet.js';
import './solution-wall.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const ROOMS = [[333, 11], [278, 10.4]]; // Platz im Rahmen bei 375 und 320 px Fensterbreite, kleinste Schrift in der Anzeige
const STEP_EXAMPLES = EXAMPLES.filter((ex) => !['slope', 'footing'].includes(ex.model.mode));
const WALLS = STEP_EXAMPLES.filter((ex) => ex.model.mode === 'wall');

const attr = (text, name) => (text.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`)) || [])[1];
export const num = (text, name) => Number(attr(text, name));
const decode = (text) => text.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\u200b/g, '');

// Alle Schrittskizzen eines Modells: [{ id, kind, svg, at(room) }] – svg wie am Bildschirm, at(room) wie am Handy
function sketches(model, style = 'hatch', decimals = 2) {
  const { model: m, ep, extra } = solveAny(model);
  const html = renderSolution(m, ep, extra, { mode: 'explain', decimals, sketch: { style } });
  return [...html.matchAll(/<figure class="sol-sk" id="([^"]+)" data-sk="(\w+)"[^>]*>(<svg[\s\S]*?<\/svg>)/g)]
    .map(([, id, kind, svg]) => ({ id, kind, svg, narrow: ROOMS.map(([room]) => sketchAtWidth(id, room)) }));
}
const example = (id) => STEP_EXAMPLES.find((ex) => ex.id === id).model;
const wallWith = (change) => { const m = clone(example('stuetzmauer')); change(m.wall, m); return m; };

const viewBox = (svg) => (attr(svg.slice(0, 400), 'viewBox') || '').split(' ').map(Number);

// Teile des Bilds in der Reihenfolge, wie sie gemalt werden, mit Verknüpfung und Merkmal „Zusatzangabe“
export function parts(svg) {
  const out = [];
  const stack = [];
  for (const t of svg.matchAll(/<\/g>|<g\b([^>]*)>|<text\b([^>]*)>([\s\S]*?)<\/text>|<(line|path)\b([^>]*)\/?>/g)) {
    if (t[0] === '</g>') { stack.pop(); continue; }
    if (t[0].startsWith('<g')) { stack.push({ detail: /class="sk-detail"/.test(t[1]), id: attr(t[1], 'data-sk') || '' }); continue; }
    const own = { detail: stack.some((g) => g.detail), id: (stack.find((g) => g.id) || { id: '' }).id };
    if (t[4]) { out.push({ ...own, tag: t[4], attrs: t[5] }); continue; }
    out.push({ ...own, tag: 'text', size: num(t[2], 'font-size'), x: num(t[2], 'x'), y: num(t[2], 'y'), anchor: attr(t[2], 'text-anchor') || 'start',
      turned: /transform=/.test(t[2]), bold: num(t[2], 'font-weight') >= 600, text: decode(t[3]), raw: t[3] });
  }
  return out;
}
// Kästchen einer Beschriftung. Ohne Browser schätzt die Zeichnung die Breite selbst so; im Browser ist die Schrift
// schmaler, dort prüft der knappere Wert
const WIDE = typeof document === 'undefined' ? 0.54 : 0.44;
export function boxOf(l) {
  let w = 0;
  for (const m of l.raw.matchAll(/<tspan([^>]*)>([^<]*)<\/tspan>|([^<]+)/g)) w += decode(m[2] ?? m[3]).length * (num(m[1] || '', 'font-size') || l.size) * WIDE;
  if (l.turned) return { x1: l.x - l.size * 0.7, x2: l.x + l.size * 0.15, y1: l.y - w / 2, y2: l.y + w / 2 };
  const x1 = l.anchor === 'middle' ? l.x - w / 2 : l.anchor === 'end' ? l.x - w : l.x;
  return { x1, x2: x1 + w, y1: l.y - l.size * 0.7, y2: l.y + l.size * 0.15 };
}
const overlap = (a, b, gap = 0.5) => a.x1 + gap < b.x2 && b.x1 + gap < a.x2 && a.y1 + gap < b.y2 && b.y1 + gap < a.y2;
export const shown = (svg) => parts(svg).filter((p) => p.tag === 'text' && !p.detail);

// Verläuft die Strecke durch das Kästchen?
export function crosses(b, x1, y1, x2, y2) {
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x2 - x1) * i) / n;
    const y = y1 + ((y2 - y1) * i) / n;
    if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return true;
  }
  return false;
}

async function readText(name) {
  if (typeof document === 'undefined') {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  }
  return (await fetch(new URL(`../${name}`, import.meta.url))).text();
}
// Regeln samt den Bedingungen darum: [{ at: '@media print', sel, body }]
function cssRules(css) {
  const out = [];
  const stack = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const t of text.matchAll(/([^{}]*)([{}])/g)) {
    if (t[2] === '{') { stack.push(t[1].trim()); continue; }
    const sel = stack.pop() || '';
    if (!sel.startsWith('@')) out.push({ at: stack.join(' '), sel: sel.replace(/\s+/g, ' '), body: t[1].replace(/\s+/g, ' ').trim() });
  }
  return out;
}

export async function testGroups() {
  const groups = [];
  const before = lang();
  try {
    // ---- 1, 2: Schrift, Breite, Namen am Handy
    {
      const small = [];
      const wide = [];
      const outside = [];
      const hit = [];
      const lost = [];
      let count = 0;
      for (const [code, style] of [['de', 'hatch'], ['en', 'book']]) {
        setLanguage(code, { store: false });
        for (const ex of STEP_EXAMPLES) {
          for (const sk of sketches(ex.model, style)) {
            const names = shown(sk.svg).map((l) => l.text);
            [sk.svg, ...sk.narrow].forEach((svg, i) => {
              const [room, min] = i ? ROOMS[i - 1] : [0, 11];
              const tag = `${ex.id} ${sk.id} ${code} ${room || 'Bildschirm'}`;
              const [, , W, H] = viewBox(svg);
              if (room && !(W <= room)) wide.push(`${tag}: ${W}`);
              // der Rahmen zeigt das Bild höchstens so stark vergrössert, wie es hineinpasst, und nie verkleinert
              const k = room >= 290 ? Math.max(1, room / W) : 1;
              const labels = parts(svg).filter((p) => p.tag === 'text');
              for (const l of labels) {
                count++;
                if (!(l.size * k >= (room ? min : 10.4) - 0.05)) small.push(`${tag}: „${l.text}“ ${l.size}`);
                const b = boxOf(l);
                // am Rand zählt die echte Schrift; Serifen laufen im Browser enger als jede Schätzung
                const slack = typeof document === 'undefined' ? 0.5 : 0.5 + (b.x2 - b.x1) * 0.1;
                if (b.x1 < -slack || b.x2 > W + slack || b.y1 < -0.5 || b.y2 > H + 0.5) outside.push(`${tag}: „${l.text}“`);
              }
              const main = labels.filter((l) => !l.detail);
              const boxes = main.map(boxOf);
              boxes.forEach((a, m) => boxes.slice(m + 1).forEach((b, n) => { if (overlap(a, b)) hit.push(`${tag}: „${main[m].text}“ auf „${main[m + 1 + n].text}“`); }));
              if (!room) return;
              const have = main.map((l) => l.text);
              // der lange Name der Ebene darf am Handy kurz stehen
              const short = (t) => (/^(Ebene|plane)/.test(t) ? t.split(' ')[0] : t);
              const missing = names.map(short).filter((t) => { const at = have.map(short).indexOf(t); if (at >= 0) have.splice(at, 1); return at < 0; });
              if (missing.length) lost.push(`${tag}: ${missing.join(', ')}`);
            });
          }
        }
      }
      const more = (list) => (list.length ? ` – ${list.length}: ${list.slice(0, 3).join('; ')}` : '');
      groups.push({ title: 'Schrittskizzen am Handy: lesbar und im Rahmen', checks: [
        check(count > 5000 && !small.length, `Schrift mindestens 11 px in der Anzeige, bei 320 px Fensterbreite mindestens 10.4 px (${count} Beschriftungen)${more(small)}`),
        check(!wide.length, `Das Bild ist nie breiter als sein Rahmen (333 und 278 px)${more(wide)}`),
        check(!outside.length, `Alle Beschriftungen stehen im Bild${more(outside)}`),
        check(!hit.length, `Keine Beschriftung steht auf einer anderen${more(hit)}`),
        check(!lost.length, `Am Handy fehlt kein Name, der am Bildschirm steht${more(lost)}`),
      ] });
    }
    setLanguage('de', { store: false });
    // ---- 2: die Namen der Druckanteile lagen ausserhalb
    {
      const checks = [];
      for (const ex of WALLS) {
        const fig = sketches(ex.model).find((f) => f.kind === 'moments');
        const want = shown(fig.svg).map((l) => l.text).filter((t) => /^E(aq|ah|ph)/.test(t));
        const ok = fig.narrow.every((svg) => { const W = viewBox(svg)[2]; return want.every((t) => shown(svg).some((l) => l.text === t && boxOf(l).x2 <= W - 4)); });
        checks.push(check(want.length >= 3 && ok, `${ex.id}: ${want.join(', ')} stehen am Handy im Bild`));
      }
      groups.push({ title: 'Erddruck-Anteile und Momente: Namen im Bild', checks });
    }
    // ---- 3: Drehpfeile beim Kippen
    {
      const checks = [];
      for (const ex of WALLS) {
        const fig = sketches(ex.model).find((f) => f.kind === 'tipping');
        const bad = [fig.svg, ...fig.narrow].flatMap((svg) => {
          const all = parts(svg);
          const labels = all.filter((p) => p.tag === 'text' && !p.detail);
          // Bogen „M x y A rx ry 0 0 s x y“ und gleich danach seine Spitze
          return all.flatMap((p, i) => {
            const a = p.tag === 'path' && (attr(p.attrs, 'd') || '').match(/^M([\d.-]+),([\d.-]+)A([\d.]+),([\d.]+) 0 0 ([01]) ([\d.-]+),([\d.-]+)$/);
            if (!a || Number(a[3]) < 60) return [];
            const [x1, y1, rx, ry, sweep, x2, y2] = a.slice(1).map(Number);
            const pad = num(p.attrs, 'stroke-width') / 2;
            // Mittelpunkt: Beide Bögen beginnen oben und laufen nach aussen; gesucht in der Höhe, auf der beide Enden passen
            const cx0 = viewBox(svg)[2] / 2;
            let best = null;
            for (let cx = cx0 - 60; cx <= cx0 + 60; cx += 0.25) {
              const t = (x1 - cx) / rx;
              if (Math.abs(t) > 1) continue;
              const cy = y1 + ry * Math.sqrt(1 - t * t);
              const off = Math.abs(((x2 - cx) / rx) ** 2 + ((y2 - cy) / ry) ** 2 - 1);
              const outward = sweep ? x2 > cx : x2 < cx;
              if (outward && (!best || off < best.off)) best = { off, cx, cy };
            }
            const a1 = Math.atan2((y1 - best.cy) / ry, (x1 - best.cx) / rx);
            let a2 = Math.atan2((y2 - best.cy) / ry, (x2 - best.cx) / rx);
            if (sweep && a2 < a1) a2 += 2 * Math.PI;
            if (!sweep && a2 > a1) a2 -= 2 * Math.PI;
            const pts = Array.from({ length: 41 }, (_, n) => { const w = a1 + ((a2 - a1) * n) / 40; return [best.cx + rx * Math.cos(w), best.cy + ry * Math.sin(w)]; });
            const tip = (attr(all[i + 1].attrs, 'd') || '').match(/-?[\d.]+/g).map(Number);
            pts.push([tip[0], tip[1]], [tip[2], tip[3]], [tip[4], tip[5]]);
            return labels.filter((l) => { const b = boxOf(l); return pts.some(([x, y]) => x > b.x1 - pad && x < b.x2 + pad && y > b.y1 - pad && y < b.y2 + pad); }).map((l) => l.text);
          });
        });
        const arcs = (fig.svg.match(/<path d="M[^"]*A[^"]*"/g) || []).length;
        checks.push(check(arcs >= 2 && !bad.length, `${ex.id}: die Drehpfeile laufen durch keine Beschriftung${bad.length ? ` – ${bad.join(', ')}` : ''}`));
      }
      groups.push({ title: 'Kippen: Drehpfeile frei', checks });
    }
    // ---- 4: mittlere Sohlspannung
    {
      const checks = [];
      for (const ex of WALLS) {
        const svg = sketches(ex.model).find((f) => f.kind === 'base').svg;
        const mean = parts(svg).filter((p) => p.id === 'sigma_m');
        const lines = mean.filter((p) => p.tag === 'line');
        const label = mean.find((p) => p.tag === 'text');
        const figure = shown(svg).length > 5;
        checks.push(check(figure && lines.length && lines.every((l) => l.detail) && label && label.detail && /^σm = /.test(label.text), `${ex.id}: Linie σ_m nur zusammen mit ihrer Beschriftung (beim Hervorheben)`));
        // ganze Breite der Sohle: in der Mitte deckte die Spannungsfigur sie halb zu
        const len = Math.max(0, ...lines.map((l) => Math.abs(num(l.attrs, 'x2') - num(l.attrs, 'x1'))));
        checks.push(check(len > viewBox(svg)[2] * 0.6, `${ex.id}: Linie σ_m über die ganze Sohle (${Math.round(len)} px)`));
      }
      groups.push({ title: 'Sohlspannung: keine Linie ohne Namen', checks });
    }
    // ---- 5: Abmessungen im engen Bild
    {
      const checks = [];
      const models = [...WALLS.map((ex) => [ex.id, ex.model]), ['alle Formen', wallWith((w) => Object.assign(w, { crownDrop: 20, soleAngle: 8, keyX: 40, keyB: 80, keyT: 50 }))]];
      for (const [name, model] of models) {
        const fig = sketches(model).find((f) => f.kind === 'dimensions');
        const bad = fig.narrow.flatMap((svg) => {
          const all = parts(svg);
          return all.flatMap((l) => {
            if (l.tag !== 'text' || l.detail || !(l.text === 'y' || l.text.startsWith('ΔhK'))) return [];
            const b = boxOf(l);
            const line = all.some((p) => p.tag === 'line' && crosses(b, ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))));
            return line ? [l.text] : [];
          }).concat([...svg.matchAll(/<polygon\b[^>]*points="([^"]+)"[^>]*stroke="(?!none)[^"]*"/g)].flatMap((m) => {
            const y = all.find((l) => l.tag === 'text' && l.text === 'y');
            const pts = m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
            return y && pts.some((p, i) => crosses(boxOf(y), ...p, ...pts[(i + 1) % pts.length])) ? ['y auf einer Kante'] : [];
          }));
        });
        const has = !/ΔhK/.test(shown(fig.svg).map((l) => l.text).join(' ')) || fig.narrow.every((svg) => shown(svg).some((l) => l.text.startsWith('ΔhK')));
        checks.push(check(has && !bad.length, `${name}: „y“ und „Δh_K“ frei von Massstrichen und Mauerkanten${bad.length ? ` – ${bad.join(', ')}` : ''}`));
      }
      groups.push({ title: 'Abmessungen am Handy: Zeichen frei', checks });
    }
    // Sonderformen der Mauer: Jeder Zahlenwert hat auch in der grösseren Schrift einen Platz
    {
      const forms = [['geneigte Sohle', { soleAngle: 8, influenceDepth: 3, Js: 0.8 }, ['hFL', 'hFM', 'hFR', 'Δhs', 'DR']], ['alle Formen, Kippachse Ferse', { crownDrop: 20, soleAngle: 8, keyX: 40, keyB: 80, keyT: 50, axis: 'heelR' }, ['hFL', 'hFM', 'hFR', 'Δhs', 'ΔhK', 'aN', 'bN', 'tN', 'TN']]];
      const checks = forms.map(([name, wall, want]) => {
        const fig = sketches(wallWith((w) => Object.assign(w, wall))).find((f) => f.kind === 'dimensions');
        const missing = [fig.svg, ...fig.narrow].flatMap((svg) => want.filter((s) => !shown(svg).some((l) => l.text.startsWith(`${s} = `))));
        return check(!missing.length, `${name}: ${want.join(', ')} beschriftet${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`);
      });
      const set = sketches(wallWith((w) => Object.assign(w, { influenceDepth: 3, Js: 0.8 }))).find((f) => f.kind === 'settlement');
      checks.push(check([set.svg, ...set.narrow].every((svg) => shown(svg).some((l) => /^s = [\d.]+ cm$/.test(l.text))), 'Setzung: s steht in jeder Breite im Bild'));
      // Änderungsprüfung 20.12.2026: lange Zahlen und kleine Teile – was am Mass keinen Platz hat, steht unter dem Bild
      const small = [
        ['Nocke ganz vorn', { hW: 480, bWtop: 85, bW: 95, bL: 45, bR: 380, hFL: 105, hFM: 115, hFR: 95, keyX: 5, keyB: 35, keyT: 55, axis: 'wallR' }, 4.8],
        ['kleine Mauer, geneigte Sohle', { hW: 70, bWtop: 12, bW: 12, bL: 6, bR: 45, hFL: 18, hFM: 24, hFR: 14, soleAngle: 11, keyX: 22, keyB: 35, keyT: 10 }, 0.7],
        ['Sohle 20° geneigt', { hW: 65, bWtop: 18, bW: 18, bL: 30, bR: 48, hFL: 0, hFM: 16, hFR: 11, soleAngle: 20 }, 0.65],
        ['sehr breit', { hW: 195, bWtop: 28, bW: 38, bL: 18, bR: 1850, hFL: 42, hFM: 48, hFR: 38 }, 1.95],
      ];
      for (const [name, wall, H] of small) {
        for (const decimals of [2, 4]) {
          const fig = sketches(wallWith((w, m) => { Object.assign(w, { crown: 0 }, wall); m.H = H; }), 'hatch', decimals).find((f) => f.kind === 'dimensions');
          const aria = attr(fig.svg.slice(0, 2500), 'aria-label');
          const want = [...aria.matchAll(/(?:^|[ ,:])(b_L|b_W|b_R|b|h_FM|h_W|D|H|T|D_R|Δh_s|α_s|a_N|b_N|t_N|T_N) = ([\d.]+)/g)].filter((m) => Number(m[2]) > 0).map((m) => m[1].replace('_', ''));
          const bad = [fig.svg, ...fig.narrow].flatMap((svg) => want.filter((s) => !shown(svg).some((l) => l.text.startsWith(`${s} = `))));
          const dims = [fig.svg, ...fig.narrow].flatMap((svg) => {
            const lines = parts(svg).filter((p) => p.tag === 'line' && !p.detail && /class="dim-line/.test(p.attrs));
            return shown(svg).filter((l) => lines.some((p) => crosses(boxOf(l), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))))).map((l) => l.text);
          });
          checks.push(check(want.length >= 8 && !bad.length && !dims.some((t) => /^tN/.test(t)), `${name}, ${decimals} Stellen: ${want.length} Masse beschriftet, „t_N“ nicht auf einer Masslinie${bad.length ? ` – fehlt: ${bad.join(', ')}` : ''}${dims.length ? ` (${dims.join(', ')})` : ''}`));
        }
      }
      // Zeile unter dem Bild nur für Zahlen ohne Platz, und dann steht am Mass wenigstens der Name (ausser an den kaum
      // 10 px hohen Linien der 20 m breiten Mauer)
      const notes = (svg) => {
        const axis = shown(svg).find((l) => /^(Kippachse|overturning axis)/.test(l.text));
        return shown(svg).filter((l) => axis && / = /.test(l.text) && l.y > axis.y + 3).map((l) => l.text.split(' = ')[0]);
      };
      const keyed = sketches(WALLS.find((ex) => ex.id === 'stuetzmauer-sohle-nocke').model).find((f) => f.kind === 'dimensions');
      const moved = [keyed.svg, ...keyed.narrow].flatMap(notes);
      checks.push(check(!moved.length, `Beispiel mit Schubnocke: alle Zahlen stehen am Mass${moved.length ? ` – darunter: ${moved.join(', ')}` : ''}`));
      const forms2 = [...small, ['Überstand', { hW: 400, crown: 40 }, 4], ['Überstand 5 cm', { hW: 400, crown: 5 }, 4],
        ['Sohle 15° mit Nocke', { hW: 500, bWtop: 75, bW: 100, bL: 50, bR: 400, hFL: 110, hFM: 125, hFR: 100, soleAngle: 15, keyX: 50, keyB: 60, keyT: 40, crownDrop: 10, crown: 30 }, 5]];
      for (const [name, wall, H] of forms2) {
        const bad = [2, 4].flatMap((decimals) => {
          const fig = sketches(wallWith((w, m) => { Object.assign(w, { crown: 0 }, wall); m.H = H; }), 'hatch', decimals).find((f) => f.kind === 'dimensions');
          return [fig.svg, ...fig.narrow].flatMap((svg) => notes(svg).filter((sym) => !shown(svg).some((l) => l.text === sym) && !(name === 'sehr breit' && ['T', 'hFL'].includes(sym))).map((sym) => `${sym} (${decimals})`));
        });
        checks.push(check(!bad.length, `${name}: Zahl unter dem Bild nur mit Namen am Mass${bad.length ? ` – ohne: ${bad.join(', ')}` : ''}`));
      }
      const crown = [5, 40].flatMap((c) => { const fig = sketches(wallWith((w, m) => { Object.assign(w, { hW: 400, crown: c }); m.H = 4; })).find((f) => f.kind === 'dimensions'); return [fig.svg, ...fig.narrow]; });
      checks.push(check(crown.every((svg) => shown(svg).some((l) => /^ü = 0\.(05|40)$/.test(l.text)) && !notes(svg).includes('ü')), 'Überstand: „ü = …“ steht an der Mauerkrone, der Name der Ebene weicht aus'));
      // schmale Ferse mit Auflast: „Ebene“ neben dem Pfeil G_q
      const heel = sketches(wallWith((w, m) => { Object.assign(w, { bWtop: 95, bW: 95, bL: 0, bR: 12, hFL: 110, hFM: 120, hFR: 100 }); m.q = 12; })).find((f) => f.kind === 'moments');
      const onArrow = [heel.svg, ...heel.narrow].filter((svg) => {
        const all = parts(svg).filter((p) => !p.detail);
        const name = all.find((p) => p.tag === 'text' && p.text === 'Ebene');
        return !name || all.some((p) => p.tag === 'line' && Math.abs(num(p.attrs, 'x1') - num(p.attrs, 'x2')) < 0.1 && crosses(boxOf(name), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))));
      });
      checks.push(check(!onArrow.length, 'schmale Ferse mit Auflast: „Ebene“ steht neben dem Pfeil G_q, nicht auf ihm'));
      // Überstand und geneigtes Gelände bei kurzer Ferse: „ü“ nahm „Δh“ den Platz, und das Mass blieb ohne Zahl
      const raised = [[30, 100, 20], [65, 100, 20], [0, 35, 10], [45, 160, 10]].map(([c, bR, beta]) => {
        const fig = sketches(wallWith((w, m) => { Object.assign(w, { hW: 400 + c, crown: c, bR }); m.H = 4; m.beta = beta; })).find((f) => f.kind === 'dimensions');
        const bad = [fig.svg, ...fig.narrow].filter((svg) => {
          const l = shown(svg);
          const [a, b] = [l.find((t) => /^(Ebene|plane)/.test(t.text)), l.find((t) => t.text.startsWith('β'))].map((t) => t && boxOf(t));
          return !l.some((t) => /^Δh = 0\.\d+$/.test(t.text)) || !l.some((t) => /^β = /.test(t.text)) || (a && b && a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2);
        });
        return bad.length ? `ü ${c}, b_R ${bR}, β ${beta}` : '';
      }).filter(Boolean);
      checks.push(check(!raised.length, `kurze Ferse und geneigtes Gelände: „Δh = …“ und „β = …“ stehen da, „Ebene“ nicht auf „β“${raised.length ? ` – ${raised.join('; ')}` : ''}`));
      // Wer zuerst einen Platz bekommt, hängt von der Mauer ab (RAISE_ORDERS): Mal nahm „β“ oder „ü“ der Zahl von Δh den
      // Platz, mal Δh der Zahl von h_W. Im Browser ist die Schrift schmaler, dort hat auch h_W Platz
      const inBrowser = typeof document !== 'undefined';
      const four = [
        ['niedrige breite Mauer', { hW: 120, bWtop: 30, bW: 40, bL: 150, bR: 300, hFL: 30, hFM: 40, hFR: 30, crown: 0 }, 1.2, 0, ['T'], []],
        ['kurze Ferse unter Böschung', { hW: 350, bWtop: 55, bW: 70, bL: 35, bR: 80, hFL: 75, hFM: 90, hFR: 70, crown: 0 }, 3.5, 20, ['Δh', 'β', 'hW'], []],
        ['breite Ferse unter Böschung', { hW: 350, bWtop: 55, bW: 70, bL: 200, bR: 700, hFL: 75, hFM: 90, hFR: 70, crown: 0 }, 3.5, 20, inBrowser ? ['Δh', 'β', 'hW'] : ['Δh', 'β'], ['hW']],
        ['Überstand und kurze Ferse unter Böschung', { hW: 390, bWtop: 55, bW: 70, bL: 35, bR: 60, hFL: 75, hFM: 90, hFR: 70, crown: 40 }, 3.5, 20, ['ü'], ['Δh', 'β']],
      ];
      for (const [name, wall, H, beta, inside, named] of four) {
        const fig = sketches(wallWith((w, m) => { Object.assign(w, wall); m.H = H; m.beta = beta; })).find((f) => f.kind === 'dimensions');
        const bad = [fig.svg, ...fig.narrow].flatMap((svg) => {
          const texts = shown(svg).map((l) => l.text);
          const under = notes(svg);
          return [...inside.filter((sym) => under.includes(sym) || !texts.some((t) => t.startsWith(`${sym} = `))),
            ...named.filter((sym) => !texts.some((t) => t.startsWith(`${sym} = `)) || (under.includes(sym) && !texts.includes(sym)))];
        });
        checks.push(check(!bad.length, `${name}: ${inside.join(', ')} mit Zahl am Mass${named.length ? `, ${named.join(', ')} wenigstens mit Namen` : ''}${bad.length ? ` – nicht: ${[...new Set(bad)].join(', ')}` : ''}`));
      }
      // kurze Einbindung: „T = …“ und „h_FL = …“ nicht auf den Schrägstrichen der Kette, „T = …“ mit Abstand zum gedrehten „H = …“;
      // „h_FL“ steht nur einmal
      for (const [hW, H, beta, wall] of [[320, 4, 0, {}], [172, 1.92, 0, { bWtop: 25, bW: 35, bL: 20, bR: 270, hFL: 25, hFM: 30, hFR: 25 }], [270, 3.5, 20, { bWtop: 55, bW: 70, bL: 35, bR: 280, hFL: 75, hFM: 90, hFR: 70 }]]) {
        const fig = sketches(wallWith((w, m) => { Object.assign(w, { hW, crown: 0, keyX: 0, keyB: 0, keyT: 0, ...wall }); m.H = H; m.beta = beta; })).find((f) => f.kind === 'dimensions');
        const bad = [fig.svg, ...fig.narrow].flatMap((svg) => {
          const all = shown(svg);
          const tLine = all.find((l) => l.text.startsWith('T = '));
          const named = all.filter((l) => l.text === 'hFL' || l.text.startsWith('hFL = '));
          const hLine = all.find((l) => l.text.startsWith('H = '));
          const tooClose = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && b.y1 - a.y2 < 4.5;
          const wider = (b, d) => ({ x1: b.x1 - d, x2: b.x2 + d, y1: b.y1 - d, y2: b.y2 + d });
          const slashes = parts(svg).filter((p) => p.tag === 'line' && !p.detail && Math.hypot(num(p.attrs, 'x2') - num(p.attrs, 'x1'), num(p.attrs, 'y2') - num(p.attrs, 'y1')) < 12);
          return [...(named.length === 1 ? [] : [`h_FL ${named.length}-mal`]), ...(tLine && slashes.some((p) => crosses(wider(boxOf(tLine), 12), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n)))) ? [] : ['T nicht an der Kette']),
            ...[tLine, ...named.filter((l) => l.text !== 'hFL')].filter((l) => l && slashes.some((p) => crosses(wider(boxOf(l), l === tLine ? 0.5 : 2), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))))).map((l) => `${l.text} am Schrägstrich`),
            ...(tLine && hLine && tooClose(boxOf(hLine), boxOf(tLine)) ? ['T dicht unter H'] : [])];
        });
        checks.push(check(!bad.length, `kurze Einbindung (h_W ${hW}, H ${H}): T und h_FL frei neben der Kette, T mit Abstand zu H, h_FL einmal${bad.length ? ` – ${[...new Set(bad)].join(', ')}` : ''}`));
      }
      // flache Nocke und kurze Einbindung: „T = …“ nahm „T_N = …“ den Platz, die Zahl stand unter dem Bild und an der Linie nur
      // „T_N“. Nur im Browser mit seiner Schrift; ohne ihn ist die geschätzte Breite für den Rand links zu gross
      if (typeof document !== 'undefined') {
        for (const [H, hW, keyT] of [[5, 390, 20], [4, 320, 15], [6, 470, 25]]) {
          const fig = sketches(wallWith((w, m) => { Object.assign(w, { hW, bWtop: 75, bW: 100, bL: 50, bR: 400, hFL: 80, hFM: H * 100 + 15 - hW, hFR: 80, crown: 0, keyX: 30, keyB: 50, keyT, soleAngle: 0 }); m.H = H; })).find((x) => x.kind === 'dimensions');
          const bad = [fig.svg, ...fig.narrow].filter((svg) => { const t = shown(svg).map((l) => l.text); return t.includes('TN') || !t.some((x) => x.startsWith('TN = ')); });
          checks.push(check(!bad.length, `flache Nocke, kurze Einbindung (H ${H}, t_N 0.${keyT}): „T_N = …“ steht an seiner Linie${bad.length ? ` – nicht in ${bad.length} Bildern` : ''}`));
        }
      }
      // Nocke nahe der Ferse: „t_N = …“ steht rechts der Nocke; die Kante behält ihren Namen „h_FR“
      const tight = sketches(wallWith((w, m) => { Object.assign(w, { hW: 470, bWtop: 35, bW: 110, bL: 50, bR: 50, hFL: 55, hFM: 120, hFR: 105, crown: 20, keyX: 140, keyB: 30, keyT: 40 }); m.H = 4.5; })).find((f) => f.kind === 'dimensions');
      checks.push(check([tight.svg, ...tight.narrow].every((svg) => ['hFR', 'hFM'].every((sym) => shown(svg).some((l) => l.text === sym || l.text.startsWith(`${sym} = `)) && (shown(svg).some((l) => l.text === sym) || sym === 'hFM'))), 'Nocke nahe der Ferse: „h_FR“ steht an der Fersenkante'));
      // Hilfslinien der Massketten enden vor einer Zahl und gehen danach weiter
      const crossed = [keyed.svg, ...keyed.narrow, tight.svg, ...tight.narrow].flatMap((svg) => {
        const lines = parts(svg).filter((p) => p.tag === 'line' && !p.detail && Math.abs(num(p.attrs, 'x1') - num(p.attrs, 'x2')) < 0.1);
        return shown(svg).filter((l) => /^(aN|bN|bL|bW|bR|tN) = /.test(l.text) && lines.some((p) => crosses(boxOf(l), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))))).map((l) => l.text);
      });
      checks.push(check(!crossed.length, `Hilfslinien unter Zahlen unterbrochen${crossed.length ? ` – quer: ${crossed.join(', ')}` : ''}`));
      // geneigtes Gelände und schmale Ferse: „β“ stand auf „Ebene“
      const steep = sketches(wallWith((w, m) => { Object.assign(w, { hW: 350, bWtop: 55, bW: 70, bL: 200, bR: 15, hFL: 75, hFM: 90, hFR: 70, crown: 0 }); m.H = 3.5; m.beta = 20; })).find((f) => f.kind === 'dimensions');
      const pile = [steep.svg, ...steep.narrow].filter((svg) => {
        const [a, b] = ['Ebene', 'β = '].map((t) => shown(svg).find((l) => l.text.startsWith(t))).map((l) => l && boxOf(l));
        return !b || (a && a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2);
      });
      checks.push(check(!pile.length, 'geneigtes Gelände, schmale Ferse: „Ebene“ und „β“ stehen nicht aufeinander'));
      // „netto“ stand vor der Zahl der Nachbarschicht („netto 16.04“)
      const net = EXAMPLES.filter((ex) => /kohaesion/.test(ex.id)).flatMap((ex) => sketches(ex.model).filter((f) => f.kind === 'layer').flatMap((f) => [f.svg, ...f.narrow]).flatMap((svg) => {
        const tag = shown(svg).find((l) => l.text === 'netto');
        if (!tag) return [];
        const b = boxOf(tag);
        return [shown(svg).some((l) => l !== tag && /^[\d.]+$/.test(l.text) && Math.abs(l.y - tag.y) < 5 && boxOf(l).x1 > b.x1 && boxOf(l).x1 - b.x2 < 20)];
      }));
      checks.push(check(net.length >= 3 && !net.some(Boolean), `„netto“ steht nicht vor einer Zahl (${net.length} Bilder)`));
      // Spundwand, letzter Schritt bei kleiner Einbindung: „T = 1.00“ stand auf der Linie von L_Profil
      const over = structuredClone(EXAMPLES.find((ex) => ex.id === 'spundwand-frei').model);
      Object.assign(over, { H: 3.5, gws: 5, T: 1 });
      for (const [name, model] of [['Fallwechsel', over], ['frei', EXAMPLES.find((ex) => ex.id === 'spundwand-frei').model], ['Anker', EXAMPLES.find((ex) => ex.id === 'spundwand-anker').model]]) {
        const bad = [2, 4].flatMap((decimals) => sketches(model, 'hatch', decimals).filter((f) => f.kind === 'embedment').flatMap((f) => [f.svg, ...f.narrow]).flatMap((svg) => {
          const lines = parts(svg).filter((p) => p.tag === 'line' && !p.detail && /class="dim-line/.test(p.attrs));
          const on = shown(svg).filter((l) => /^(H|T|LProfil) = /.test(l.text) && lines.some((p) => crosses(boxOf(l), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))))).map((l) => l.text);
          return /Tmassg/.test(shown(svg).map((l) => l.text).join(' ')) && !shown(svg).some((l) => /^LProfil = /.test(l.text)) ? [...on, 'ohne LProfil'] : on;
        }));
        checks.push(check(!bad.length, `Spundwand, ${name}: H, T und L_Profil neben den Masslinien${bad.length ? ` – ${bad.join(', ')}` : ''}`));
      }
      groups.push({ title: 'Sonderformen: kein Mass ohne Zahl', checks });
    }

    {
      // Änderungsprüfung vom 20.12.2026: Mit der grösseren Schrift lagen Zahlen auf fremden Linien
      const checks = [];
      const tall = wallWith((w, m) => { m.H = 9; });
      const models = [...WALLS.map((ex) => [ex.id, ex.model]), ['9 m hoch', tall]];
      const struck = (svg, names) => { // Beschriftungen, durch die eine sichtbare Linie läuft
        const all = parts(svg).filter((x) => !x.detail);
        const lines = all.filter((x) => x.tag === 'line');
        return all.filter((x) => x.tag === 'text' && names.test(x.text) && lines.some((l) => crosses(boxOf(x), ...['x1', 'y1', 'x2', 'y2'].map((k) => num(l.attrs, k))))).map((x) => x.text);
      };
      for (const [id, model] of models) {
        const list = sketches(model);
        for (const [kind, names, what] of [['moments', /^a\S+ = /, 'Hebel a'], ['dimensions', /^b[LWR] = /, 'b_L, b_W, b_R']]) {
          const bad = list.filter((s) => s.kind === kind).flatMap((s) => [s.svg, ...s.narrow].flatMap((svg) => struck(svg, names)));
          checks.push(check(list.some((s) => s.kind === kind) && !bad.length, `${id}: ${what} frei von Linien${bad.length ? ` – ${[...new Set(bad)].join(', ')}` : ''}`));
        }
      }
      // Kraft einer Schicht mit Abzug: nicht auf der Strichlinie der Bruttowerte; die Einheitenzeile nennt die Kräfte auch
      // dann, wenn Name und Zahl untereinander stehen
      for (const id of ['start', 'kohaesion-gws']) {
        const list = sketches(example(id)).filter((s) => s.kind === 'layer');
        const bad = [];
        let found = 0;
        for (const svg of list.flatMap((s) => [s.svg, s.narrow[0]])) {
          const dashed = [...svg.matchAll(/<polyline\b([^>]*stroke-dasharray[^>]*)>/g)].map((m) => attr(m[1], 'points').split(' ').map((q) => q.split(',').map(Number)));
          const names = shown(svg).filter((x) => /^E\S+( = |$)/.test(x.text));
          found += names.length;
          names.forEach((x) => { if (dashed.some((q) => q.slice(1).some((b, i) => crosses(boxOf(x), ...q[i], ...b)))) bad.push(x.text); });
          if (names.length && !sketchUnits(svg, 'layer').includes('force')) bad.push(`${names[0].text} ohne Einheit der Kraft`);
        }
        checks.push(check(found >= 4 && !bad.length, `${id}: Kraft der Schicht frei von der Strichlinie, mit Einheit${bad.length ? ` – ${bad.join(', ')}` : ''}`));
      }
      const css = await readText('css/figure.css');
      checks.push(check(/:is\(\.gb-style-book, \.gb-style-accent\)\) > \.sol-sk-zoom \{ background: color-mix\(in srgb, #ffffff/.test(css), 'dunkles Farbschema, helles Blatt: Knopf „gross zeigen“ auf hellem Grund'));
      // Der Rahmen gleicht am Handy den Einzug der Rechnung aus, in jeder Stufe bis gleich weit links (10 px vor der Karte)
      const own = await readText('css/solution-sketch.css');
      const shared = await readText('shared/app.css');
      const px = (text, re) => Number((text.match(re) || [])[1]);
      const exam = px(shared, /@container steps \(max-width: 450px\) \{\s*html\[data-sol-mode="exam"\] \.sol-body \{ margin-left: (\d+)px; \}/);
      checks.push(check(px(own, /--sk-in: (\d+)px;\n\s*--sk-need/) === 24 && px(own, /data-sol-mode="exam"\] #solution \.sol-sk, html\[data-sol-mode="exam"\] #solution \.sol-body:has\(> \.gb-table-wrap, > \.sol-table\) > \.sol-sk \{ --sk-in: (\d+)px; \}/) === exam + 10,
        `Stufe „Prüfung“: Rahmen der Skizze gleicht den Einzug von ${exam} px aus`));
      groups.push({ title: 'Zahlen der Schrittskizzen frei von fremden Linien', checks });
    }
    // ---- 7, 8: Namen und Richtung der Kräfte
    {
      const checks = [];
      for (const ex of STEP_EXAMPLES) {
        for (const fig of sketches(ex.model)) {
          const labels = parts(fig.svg).filter((p) => p.tag === 'text').map((l) => l.text);
          if (fig.kind === 'coef') {
            const force = labels.filter((t) => /^E/.test(t));
            checks.push(check(force.length === 1 && ['Ea', 'Ep', 'E0'].includes(force[0]), `${ex.id} ${fig.id}: die geneigte Kraft heisst wie im Rechenweg (${force.join(', ')}), nicht E_ah`));
            const aria = attr(fig.svg.slice(0, 2000), 'aria-label') || '';
            if (force[0] !== 'E0') checks.push(check(aria.includes(force[0] === 'Ep' ? 'E_p' : 'E_a') && !/E_[ap]h/.test(aria), `${ex.id} ${fig.id}: ebenso in der Beschreibung`));
            // δ steht neben der Gleitlinie und neben der Unterkante des Bodens, nicht auf ihnen
            const onSlip = [fig.svg, ...fig.narrow].flatMap((svg) => {
              const all = parts(svg);
              const slip = all.filter((p) => p.tag === 'line' && p.attrs.includes('stroke-dasharray="4 3"'));
              return all.filter((l) => l.tag === 'text' && /^δ/.test(l.text) && slip.some((p) => crosses(boxOf(l), ...['x1', 'y1', 'x2', 'y2'].map((n) => num(p.attrs, n))))).map((l) => l.text);
            });
            checks.push(check(!onSlip.length, `${ex.id} ${fig.id}: δ frei von der Gleitlinie${onSlip.length ? ` – ${onSlip.join(', ')}` : ''}`));
          }
          if (fig.kind === 'polygon') {
            const passive = labels.some((t) => /^Eph? /.test(t));
            // waagrechter Anteil: Strich seiner Gruppe, gezeichnet vom Anfang zur Spitze
            const line = parts(fig.svg).find((p) => p.tag === 'line' && /\b(Eh|Es)\b/.test(p.id) && Math.abs(num(p.attrs, 'y1') - num(p.attrs, 'y2')) < 0.1 && Math.abs(num(p.attrs, 'x1') - num(p.attrs, 'x2')) > 30);
            const dir = line ? Math.sign(num(line.attrs, 'x2') - num(line.attrs, 'x1')) : 0;
            checks.push(check(dir === (passive ? 1 : -1), `${ex.id} ${fig.id}: ${passive ? 'E_ph zeigt nach rechts' : 'E_ah zeigt nach links'}, wie in der Zeichnung`));
          }
        }
      }
      groups.push({ title: 'Gleitkeil und Krafteck: Namen und Richtung wie in Rechnung und Zeichnung', checks });
    }
    // ---- 6, 9, 10, 11: Knöpfe und Druck
    {
      const rules = cssRules(await readText('css/solution-sketch.css'));
      const figureRule = /\.sol-sk(?:\[[^\]]*\]|:not\((?:[^()]|\([^()]*\))*\))*$/;
      const ofFigure = rules.filter((r) => r.sel.split(/,(?![^()]*\))/).some((s) => figureRule.test(s.trim())));
      const base = ofFigure.find((r) => !r.at && r.sel === '#solution .sol-sk' && /--sk-foot/.test(r.body));
      const direct = ofFigure.filter((r) => /(?:^|[;\s])padding(?:-bottom)?\s*:/.test(r.body));
      const px = (body, name) => Number((body.match(new RegExp(`(?:^|[;\\s])${name}:\\s*(-?[\\d.]+)px`)) || [])[1]);
      const coarse = rules.filter((r) => /pointer: coarse/.test(r.at));
      const knobAt = (list) => px((list.find((r) => r.sel === '#solution .sol-sk' && /--sk-knob/.test(r.body)) || { body: '' }).body, '--sk-knob');
      const foot = rules.find((r) => !r.at && r.sel === '#solution .sol-sk:not(:has(> .sol-sk-units))');
      const units = rules.find((r) => !r.at && r.sel === '#solution .sol-sk > .sol-sk-units' && /min-height/.test(r.body));
      const knobRule = rules.find((r) => !r.at && r.sel === '#solution .sol-sk-zoom');
      const inset = (sel) => ((coarse.find((r) => r.sel === sel) || { body: '' }).body.match(/inset: ([^;]+)/) || ['', ''])[1].split(' ').map((v) => -parseFloat(v));
      const [top, right, bottom, left] = inset('#solution .sol-sk-zoom::after');
      const [btnY, btnX] = inset('#solution .sol-sk-btn::after');
      const btn = coarse.find((r) => r.sel === '#solution .sol-sk-btn');
      const shut = coarse.find((r) => /:not\(\.is-open\) \.sol-sk-btn$/.test(r.sel));
      const head = rules.find((r) => !r.at && r.sel === '#solution .sol-step > h3:has(> .sol-sk-btn)');
      const title = rules.find((r) => !r.at && r.sel === '#solution .sol-step > h3:has(> .sol-sk-btn) > .sol-toggle');
      const knob = knobAt(coarse);
      const print = rules.filter((r) => /@media print/.test(r.at));
      const keep = print.find((r) => /^#solution \.sol-body.*--sk-ph.*::before$/.test(r.sel));
      groups.push({ title: 'Knöpfe der Schrittskizzen und Druck', checks: [
        check(base && direct.length === 1 && direct[0] === base && /padding: var\(--sk-pad\) var\(--sk-pad\) var\(--sk-foot\)/.test(base.body),
          `„Skizze gross zeigen“: Der Platz unter dem Bild kommt aus --sk-foot, keine Regel hebt ihn auf (${direct.length} mit padding)`),
        check(foot && /--sk-foot: calc\(var\(--sk-knob\) \+ 4px\)/.test(foot.body) && /height: var\(--sk-knob\)/.test(knobRule.body) && px(knobRule.body, 'bottom') === 3,
          'ohne Einheitenzeile hat der Knopf eine eigene Zeile unter der Zeichnung'),
        check(units && /min-height: calc\(var\(--sk-knob\) - 3px\)/.test(units.body), 'mit Einheitenzeile ist sie so hoch wie der Knopf, auch der grössere am Handy'),
        check(head && /flex-wrap: wrap/.test(head.body) && title && Number((title.body.match(/flex: 1 1 ([\d.]+)em/) || [])[1]) >= 7, 'Schritttitel: Der Knopf „Skizze“ rutscht unter den Titel, wenn diesem keine Breite bliebe'),
        check(knob === 32 && knob - 2 + top + bottom >= 44 && knob - 2 + left + right >= 44, `„Skizze gross zeigen“ am Handy: Trefferfläche ${knob - 2 + left + right} × ${knob - 2 + top + bottom} px`),
        check(btn && px(btn.body, 'min-height') - 2 + 2 * btnY >= 44 && shut && px(shut.body, 'min-width') - 2 + 2 * btnX >= 44, `Knopf „Skizze“ am Handy: Trefferfläche mindestens 44 × ${btn ? px(btn.body, 'min-height') - 2 + 2 * btnY : 0} px`),
        check(keep && /break-inside: avoid/.test(keep.body) && /padding-top: calc\(var\(--sk-ph, 0\) \* /.test(keep.body) && /margin-bottom: calc\(var\(--sk-ph, 0\) \* -1 \* /.test(keep.body),
          'Druck: Schrittanfang und Skizze stehen auf derselben Seite (Platzhalter in der Höhe des Bilds)'),
      ] });
    }
    // ---- im Browser: Bild im Rahmen neu gezeichnet, Höhe für den Druck
    if (typeof document !== 'undefined') {
      setSketchOpen('test:breite', true);
      const { model, ep, extra } = solveAny(example('stuetzmauer-sohle-nocke'));
      const host = document.createElement('div');
      host.style.cssText = 'position: absolute; left: -9999px; top: 0;';
      document.body.append(host);
      host.innerHTML = renderSolution(model, ep, extra, { mode: 'explain', decimals: 2, sketch: { style: 'hatch' } });
      const figure = host.querySelector('.sol-sk[data-sk="dimensions"]');
      figure.style.width = '278px';
      figure.style.setProperty('--sk-fit', '1');
      const drawn = () => Number(figure.querySelector(':scope > svg').getAttribute('viewBox').split(' ')[2]);
      const wide = drawn();
      bindSketches(host);
      const narrow = drawn();
      // kurzer Schritt: Breite und Verhältnis für den Platzhalter im Druck; die Abmessungen (17 Zeilen) brechen um
      const kept = (fig) => ['--sk-pw', '--sk-ph'].map((name) => parseFloat(fig.parentElement.style.getPropertyValue(name)));
      const total = host.querySelector('.sol-sk[data-sk="total"]');
      const [pw, ph] = kept(total);
      const [, , w2, h2] = viewBox(total.querySelector(':scope > svg').outerHTML);
      const long = kept(figure);
      host.remove();
      groups.push({ title: 'Schrittskizzen im Browser: Breite des Rahmens', checks: [
        check(wide > 333 && narrow === 278, `Im schmalen Rahmen entsteht das Bild neu in seiner Breite (${wide} → ${narrow})`),
        check(pw === w2 && Math.abs(ph - h2 / w2) < 0.002, `Breite und Verhältnis des Bilds stehen für den Druck am kurzen Schritt (${pw} px, ${ph})`),
        check(long.every(Number.isNaN), 'ein langer Schritt darf umbrechen: kein Platzhalter'),
      ] });
    }
    // unbekannte Figur oder Breite: kein Absturz, Bildschirmfassung unverändert
    {
      const step = '<section class="sol-step"><h3><span class="sol-num">4</span> Titel</h3><p>x</p></section>';
      const solved = solveAny(example('stuetzmauer'));
      const data = { wall: solved.extra.wall, model: solved.model, decimals: 2 };
      withSketch(step, { style: 'simple' }, 'tipping', data);
      groups.push({ title: 'Schrittskizzen: andere Breite', checks: [
        check(sketchAtWidth('gibtsnicht', 300) === '', 'unbekannte Figur: leer'),
        check(sketchAtWidth('solsk-4-tipping', 0) === drawSketch('tipping', data, { style: 'simple', uid: '4tipping' }), 'ohne Breite: wie am Bildschirm'),
        check(viewBox(sketchAtWidth('solsk-4-tipping', 900))[2] === viewBox(sketchAtWidth('solsk-4-tipping', 0))[2], 'breiter Rahmen: nicht breiter gezeichnet als am Bildschirm'),
        check(viewBox(sketchAtWidth('solsk-4-tipping', 120))[2] === 278, 'sehr schmaler Rahmen: nicht schmaler als 278 gezeichnet'),
      ] });
    }
  } finally {
    setLanguage(before, { store: false });
  }
  return groups;
}
