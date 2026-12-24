// Skizze des Fundaments (Modus „Fundament“) als SVG-String – ohne DOM, in Node testbar.
//
// drawFootingFigure(model, ft, view) → { svg, frame }
//   model  Datenmodell (model.js, mode 'footing'); gelesen über footingInput (js/footing.js) wie im Rechenkern:
//          Schichten, GWS, Auflast q, Lasten, δ_R, α, β und z_s
//   ft     Ergebnis von computeFooting (Schema docs/web/schema-fundament.md). Masse b, l, t, e_b, e_l kommen aus ft.dims.
//          Ist ft.ok false, aber ft.dims vorhanden (z. B. Resultierende ausserhalb, φ = c = 0), zeigt die Skizze
//          Fundament, Boden, Wasser und Lasten ohne Ergebnisse. Ohne ft.dims oder ohne gültige Eingaben: { svg: '' }.
//   view   { width, decimals, print, cover, lang, colorOf(layerId) → 1…8, style, uid } wie bei slope-figure.js
//   frame  { width, height, scale (px/m), toX(x), toY(y), window { x0, x1, y0, y1 } [m], footing { x0, x1, sole,
//            ground } [px], load { x, y } [px] | null, plan { x0, y0, x1, y1 } | null, legend { x0, y0, x1, y1, below }
//            | null, results, zsCut }
//
// Koordinaten wie im Rechenkern: x nach rechts, y nach oben, rechte Sohlkante (b, 0), OK Gelände y = t. Die Bruchseite
// liegt rechts: Dort fällt das Vorgelände mit β ab, die Sohle steigt mit α zur rechten Kante an (Drehpunkt rechte
// Sohlkante, t ist die Einbindung an der Bruchseite), die Last V greift mit der Ausmitte e_b rechts der Mitte an und
// zeigt mit δ_R nach rechts unten. Die reduzierte Breite b′ liegt rechts (x von 2·e_b bis b).
// Inhalt des Schnitts: Schichten mit Farbe bzw. Bodensignatur (Stile wie figure.js) und Schichtgrenzen, GWS mit ▽,
// Auflast q links und rechts neben dem Fundament, Fundamentkörper bis über das Gelände mit kurzem Stützenstummel
// (Bruchlinie), Last V als Resultierende bis in die Sohlfuge, b′ als kräftige Linie auf der Sohle, die Sohldruckfigur
// (charakteristisch, gleichmässig, Trapez oder Dreieck mit klaffender Fuge; zweiachsig ausserhalb des inneren Kerns ist
// die grösste Eckpressung nicht gerechnet, dann ohne Figur mit Hinweis), der Prandtl-Bruchkörper gestrichelt (Keil,
// Spirale, Rankine-Keil aus ft.mechanism; bei α > 0 mit der Sohle um die rechte Kante gedreht, über dem Gelände
// abgeschnitten), Masse t und z_s links, e_b, b′ und b unter der Sohldruckfigur, Winkel α, β und δ_R.
// Beim Rechteck steht daneben (breit) bzw. darunter (schmal) die Draufsicht b × l mit der getönten reduzierten Fläche
// b′ × l′, dem Lastpunkt ⊗, den Achsen und – mit Setzung – dem kennzeichnenden Punkt K bei 0.13 der Seiten.
// Die Legende nennt σ_f, R_N,d, E_N,d, η und s (Zahlen mit view.decimals wie im Lösungsweg); was im Schnitt keinen
// freien Platz findet (σ der Sohldruckfigur, Winkel, q, Name des Wassers), steht ebenfalls dort.
//
// Ausschnitt: Fundament, Lastpfeil, Bruchkörper (höchstens 6.5·b rechts der Sohle und 4·b tief) und z_s. Würde eine
// tiefe Einflusstiefe das Bild zu klein machen, endet ihr Mass offen am unteren Rand (frame.zsCut). Ein GWS weit unter
// dem Bruchkörper steht als Hinweis unter dem Schnitt.
//
// Beschriftungen nehmen wie in slope-figure.js den freien Platz mit den geringsten Kosten: nie über anderer Schrift oder
// einer wichtigen Linie (Gelände, Wasser, Lasten, Masslinien, Fundament, Sohldruckfigur, Umriss des Bruchkörpers),
// möglichst nicht über Hilfslinien. Im Boden oder auf einer Linie bekommen sie ein Schild in Papierfarbe, im Druck und in
// Lehrbuch, Sepia und Tusche immer. Muster-IDs „gbft-…“ tragen Stil, Druck-Kennung und view.uid. Für das dunkle Thema
// tragen die Bodenflächen zusätzlich die Klassen der Böschung (gb-sl-layer, gb-sl-rest, gb-sl-edge, css/figure.css).
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash } from '../shared/dimension.js';
import {
  COLORS, FIGURE_STYLE_DEFS, LAYER_HEX, FONT, soilKind, withSoil, plainText, textWidth, textBox, segmentHitsBox, createPlacer,
  lineSvg, polySvg, arrowSvg,
  LINE_WEIGHTS, dimLine, extLine,
} from './figure.js';
import { footingInput } from './footing.js';

const DEG = Math.PI / 180;
const FOOT_PX = 12.5; // Schriftgrösse von .gb-muted am Bildschirm (Fusszeile, css/grundbauer.css)
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, fallback = 0) => (fin(v) ? v : fallback);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r1 = (v) => Math.round(v * 10) / 10;
const esc = escapeHtml;
const isPt = (p) => !!p && typeof p === 'object' && fin(p.x) && fin(p.y);
const ptsText = (pts) => pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
const uniqSorted = (list) => list.filter(fin).sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-9);
const segsOf = (pts) => pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], p[0], p[1]]);
const BAD = /NaN|undefined|Infinity/;

// ---------------------------------------------------------------- Eingaben und Ergebnis lesen

function readInput(model, ft) {
  const d = ft.dims;
  if (!d || typeof d !== 'object' || !(fin(d.b) && d.b > 0) || !(fin(d.t) && d.t >= 0)) return null;
  let input = null;
  try {
    input = footingInput(model && typeof model === 'object' ? model : {}).input;
  } catch {
    input = null;
  }
  if (!input) return null;
  const strip = ft.shape === 'strip' || ft.shape === 'rect' ? ft.shape === 'strip' : input.strip;
  const layers = withSoil(input.layers.filter((x) => fin(x.top)).map((x) => ({ ...x })), model);
  if (!layers.length) return null;
  return {
    strip, b: d.b, l: strip ? 1 : fin(d.l) && d.l > 0 ? d.l : input.l, t: d.t,
    eb: fin(d.eb) && d.eb > 0 ? d.eb : 0, el: !strip && fin(d.el) && d.el > 0 ? d.el : 0,
    VG: num(input.VG), VQ: num(input.VQ), deltaR: num(input.deltaR), alpha: num(input.alpha), beta: num(input.beta),
    zs: fin(input.zs) && input.zs > 0 ? input.zs : null, q: num(input.q), gws: fin(input.gws) ? input.gws : null, layers,
  };
}

function readMech(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.points)) return null;
  const points = m.points.filter(isPt).map((p) => ({ x: p.x, y: p.y }));
  if (points.length < 3 || points.length !== m.points.length) return null;
  const pt = (p) => (isPt(p) ? { x: p.x, y: p.y } : null);
  return { points, apex: pt(m.apex), center: pt(m.center), p1: pt(m.p1), p2: pt(m.p2) };
}

// Sohldruck im Schnitt (Richtung b): von xa bis b, links sL, rechts sR (charakteristisch). biaxialOut: zweiachsig
// ausserhalb des inneren Kerns (keine Figur, nur Hinweis). Mit Ausmitte in Richtung l (Prüfrunde 10.12.2026): klafft
// die Fuge in l, ist die Pressung im Schnitt nicht σ (lOut: keine Figur, Hinweis); sonst zeigt die Figur den Schnitt
// durch die Mitte (mid: Hinweis, die Eckwerte stehen in der Karte)
function readPressure(pr, b) {
  if (!pr || typeof pr !== 'object' || !fin(pr.sigma) || !(pr.sigma > 0)) return null;
  if (pr.biaxial && typeof pr.biaxial === 'object' && pr.biaxial.inCore === false) return { biaxialOut: true };
  const dirL = Array.isArray(pr.dirs) ? pr.dirs.find((x) => x && x.dir === 'l' && num(x.e) > 0) : null;
  if (dirL && dirL.gaping) return { lOut: true };
  const mid = Boolean(dirL);
  const dirB = Array.isArray(pr.dirs) ? pr.dirs.find((x) => x && x.dir === 'b') : null;
  if (!dirB) return { kind: 'uniform', xa: 0, sL: pr.sigma, sR: pr.sigma, mid };
  if (!fin(dirB.sigma1) || !(dirB.sigma1 > 0)) return null;
  if (!dirB.gaping) return { kind: 'trapez', xa: 0, sL: Math.max(0, num(dirB.sigma2)), sR: dirB.sigma1, s1: dirB.sigma1, s2: Math.max(0, num(dirB.sigma2)), mid };
  const contact = clamp(num(dirB.contact, b), 0, b);
  if (!(contact > 1e-9)) return null;
  return { kind: 'gap', xa: b - contact, sL: 0, sR: dirB.sigma1, s1: dirB.sigma1, contact, mid };
}

// ---------------------------------------------------------------- Geometrie in Metern

// Höhe eines Polygonzugs (von links nach rechts) bei x; ausserhalb waagrecht fortgesetzt
function polyY(points, x) {
  const first = points[0];
  const last = points[points.length - 1];
  if (x <= first.x) return first.y;
  if (x >= last.x) return last.y;
  let best = -Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (x < a.x - 1e-12 || x > b.x + 1e-12) continue;
    const y = b.x - a.x < 1e-12 ? Math.max(a.y, b.y) : a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
    if (y > best) best = y;
  }
  return fin(best) ? best : last.y;
}

// Stützstellen um die Schnittpunkte der (stückweise linearen) Funktionen ergänzen
function refine(xs, fns) {
  const out = [...xs];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    for (let j = 0; j < fns.length; j++) {
      for (let k = j + 1; k < fns.length; k++) {
        const da = fns[j](a) - fns[k](a);
        const db = fns[j](b) - fns[k](b);
        if ((da > 1e-12 && db < -1e-12) || (da < -1e-12 && db > 1e-12)) out.push(a + ((b - a) * da) / (da - db));
      }
    }
  }
  return uniqSorted(out);
}

const area = (poly) => Math.abs(poly.reduce((sum, p, i) => {
  const q = poly[(i + 1) % poly.length];
  return sum + p[0] * q[1] - q[0] * p[1];
}, 0)) / 2;

// Flächen zwischen top(x) (oben) und bottom(x) (unten) über den Stützstellen xs, je zusammenhängendem Stück ein Vieleck
function bandPolys(xs, top, bottom) {
  const fine = [];
  for (let i = 0; i < xs.length; i++) {
    fine.push(xs[i]);
    if (i + 1 < xs.length) {
      const a = xs[i];
      const b = xs[i + 1];
      const da = top(a) - bottom(a);
      const db = top(b) - bottom(b);
      if ((da > 1e-12 && db < -1e-12) || (da < -1e-12 && db > 1e-12)) fine.push(a + ((b - a) * da) / (da - db));
    }
  }
  const polys = [];
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const poly = [...run.map((x) => [x, top(x)]), ...run.slice().reverse().map((x) => [x, bottom(x)])];
      if (area(poly) > 1e-9) polys.push(poly);
    }
    run = [];
  };
  for (const x of fine) {
    if (top(x) - bottom(x) > -1e-9) run.push(x);
    else flush();
  }
  flush();
  return polys;
}

// Polygonzüge an f(p) ≥ 0 abschneiden (f linear längs jeder Strecke); liefert die verbleibenden Stücke
function clipRuns(runs, f) {
  const out = [];
  for (const run of runs) {
    let cur = [];
    for (let i = 0; i < run.length; i++) {
      const p = run[i];
      const fp = f(p);
      if (i === 0) {
        if (fp >= 0) cur = [p];
        continue;
      }
      const q = run[i - 1];
      const fq = f(q);
      const cut = () => {
        const k = fq / (fq - fp);
        return { x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k };
      };
      if (fq >= 0 && fp >= 0) cur.push(p);
      else if (fq >= 0) {
        cur.push(cut());
        if (cur.length >= 2) out.push(cur);
        cur = [];
      } else if (fp >= 0) cur = [cut(), p];
    }
    if (cur.length >= 2) out.push(cur);
  }
  return out;
}

// Vieleck an f(p) ≥ 0 abschneiden (Sutherland–Hodgman)
function clipPoly(points, f) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0) && Math.abs(fp - fq) > 1e-12) {
      const k = fp / (fp - fq);
      out.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Zeichnen

function build(inp, ft, view, width) {
  const decimals = clamp(Math.round(num(view.decimals, 2)), 0, 4);
  const cover = !!view.cover;
  const print = !!view.print;
  const colorOf = typeof view.colorOf === 'function' ? view.colorOf : () => 1;
  const narrow = width < 520;
  const fs = narrow ? 11 : 11.5; // Beschriftung
  const fsS = 11; // Nebentexte
  const S = typeof view.style === 'string' && Object.prototype.hasOwnProperty.call(FIGURE_STYLE_DEFS, view.style) ? FIGURE_STYLE_DEFS[view.style] : null;
  const tb = !!S; // Stile mit Signatur (Schraffur, Lehrbuch, Sepia, Tusche)
  const P = S ? { ...COLORS, ...S.colors } : COLORS;
  const font = (S && S.font) || FONT;
  const PLATE = print || !!(S && S.plate);
  const PLATE_OP = S && S.plate ? S.plate : 0.92;
  const fx = (value, d = decimals) => fixed(value, d).replace('-', '−');
  const italic = (t) => (tb ? `<tspan font-style="italic">${t}</tspan>` : t);
  // Formelzeichen vor „ =“ kursiv, auch mit Strich oder Ziffernindex (b′, l′, σ₁, σ₂) und A′ vor dem Malpunkt
  const ital = (t) => (tb ? String(t).replace(/(^|[\s·(])([A-Za-zαβγδηφσ])(?=[′₁₂]? =|′·)/g, (m, lead, ch) => lead + italic(ch)) : t);
  // Text mit Indizes in der Schreibweise X_{ab}: { svg, plain }; Formelzeichen kursiv (Stile mit Signatur)
  const rich = (text) => {
    const src = String(text);
    const plain = src.replace(/_\{([^}]*)\}/g, '$1');
    const re = /([A-Za-zα-ωΑ-Ω])_\{([^}]*)\}/g;
    let svg = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      svg += ital(esc(src.slice(last, m.index)));
      svg += `${italic(esc(m[1]))}<tspan dy="2.6" font-size="78%">${esc(m[2])}</tspan><tspan dy="-2.6">​</tspan>`;
      last = re.lastIndex;
    }
    svg += ital(esc(src.slice(last)));
    return { svg, plain };
  };

  // ------------------------------------------------------------ Werte
  const { strip, b, l, t, eb, el } = inp;
  const results = !!ft.ok && !cover;
  const alpha = clamp(inp.alpha, 0, 45);
  const beta = clamp(inp.beta, 0, 45);
  const delta = clamp(inp.deltaR, 0, 60);
  const tanA = Math.tan(alpha * DEG);
  const tanB = Math.tan(beta * DEG);
  const ys = (x) => (x - b) * tanA; // Sohle (steigt zur rechten Kante)
  const gY = (x) => (x <= b ? t : t - (x - b) * tanB); // Gelände
  const Vk = inp.VG + inp.VQ;
  const hasV = Vk > 0;
  const Sx = b / 2 + eb; // Angriffspunkt der Resultierenden in der Sohlfuge
  const Sy = ys(Sx);
  const bEff = b - 2 * eb;
  const showEff = results && bEff > 1e-9 && eb > 1e-9;
  const unitF = strip ? 'kN/m' : 'kN';
  const soleLow = Math.min(0, ys(0)); // tiefster Punkt der Sohle (linke Kante)

  const mech = results ? readMech(ft.mechanism) : null;
  const pres = results && hasV ? readPressure(ft.pressure, b) : null;
  const presFig = pres && !pres.biaxialOut && !pres.lOut ? pres : null;
  const settle = results && ft.settlement && typeof ft.settlement === 'object' && fin(ft.settlement.sCm) ? ft.settlement : null;
  const verdict = results && ft.verdict && fin(ft.verdict.E) && fin(ft.verdict.R) && fin(ft.verdict.eta) ? ft.verdict : null;
  const sigmaF = results && fin(ft.sigmaF) ? ft.sigmaF : null;
  const Rd = results && fin(ft.R) ? ft.R : null;
  const slides = results && !!(ft.factors && ft.factors.slides);
  const zs = inp.zs;
  const water = inp.gws !== null ? { y: t - inp.gws, depth: inp.gws } : null;

  // Bruchkörper: mit der Sohle um die rechte Kante gedreht, unter dem Gelände
  const cA = Math.cos(alpha * DEG);
  const sA = Math.sin(alpha * DEG);
  const rot = (p) => (alpha > 0 ? { x: b + (p.x - b) * cA - p.y * sA, y: (p.x - b) * sA + p.y * cA } : { x: p.x, y: p.y });
  const underGround = (p) => gY(p.x) - p.y;
  let mechM = null;
  if (mech) {
    const outline = mech.points.map(rot);
    const inner = [];
    if (mech.apex && mech.center) inner.push([rot(mech.apex), rot(mech.center)]);
    if (mech.center && mech.p1) inner.push([rot(mech.center), rot(mech.p1)]);
    const runs = clipRuns([outline], underGround);
    const body = clipPoly(outline, underGround);
    if (runs.length) {
      const all = runs.flat();
      mechM = {
        runs, inner: clipRuns(inner, underGround), body,
        xMax: Math.max(...all.map((p) => p.x)), yMin: Math.min(...all.map((p) => p.y)),
      };
    }
  }
  const capR = b + 6.5 * b;
  const capD = -4 * b + Math.min(0, soleLow);

  // ------------------------------------------------------------ Aufteilung des Bilds
  const padX = narrow ? 5 : 8;
  const showT = t > 1e-9;
  const colL = showT || zs !== null ? (narrow ? 26 : 32) : 6; // Masskette t | z_s
  const sideMode = !strip && width >= 640; // Draufsicht und Legende in einer Spalte rechts
  const colW = sideMode ? clamp(Math.round(width * 0.27), 190, 300) : 0;
  const gapCol = sideMode ? 18 : 0;
  const secLeft = padX + colL;
  const secRight = width - padX - (sideMode ? colW + gapCol : 0) - 2;
  const avail = secRight - secLeft;
  const topPad = 8;
  const footRoom = fsS + 14;
  const upPx = 8; // Fundament über dem Gelände
  const stubPx = narrow ? 13 : 17; // Stützenstummel
  const arrowTopPx = narrow ? 26 : 32; // Lastpfeil über dem Stummel
  const lenA = narrow ? 16 : 20; // Pfeile der Auflast
  const thickMin = Math.min(0.3 * b, 0.8); // Mindestdicke des Fundaments (t = 0)
  const yBody = Math.max(t, thickMin); // Oberkante des Fundaments [m], dazu upPx
  const rowGap = fsS + 8;
  const nRows = (eb > 1e-9 ? 1 : 0) + (showEff ? 1 : 0) + 1;
  const hPmaxOf = (s) => clamp(0.3 * b * s, 12, narrow ? 22 : 30);
  // erste Masszeile unter der tiefsten Sohlkante [px]; liegt der GWS in den Masszeilen, beginnen sie darunter
  const rowOffOf = (s) => {
    let off = (presFig ? hPmaxOf(s) + 4 : 0) + 14 + rowGap * 0.35;
    if (water) {
      const wOff = (soleLow - water.y) * s;
      if (wOff > off - fsS - 7 && wOff < off + (nRows - 1) * rowGap + 6) off = wOff + fsS + 9;
    }
    return off;
  };
  const belowSoleOf = (s) => rowOffOf(s) + (nRows - 1) * rowGap + 10;
  const qRoom = inp.q > 0 ? 3 + lenA + 5 + fs + 4 : 0;
  // Lastpfeil von über dem Stummel bis in die Sohlfuge; bei starker Neigung höchstens 0.3·Breite seitlich versetzt
  const arrowLenOf = (s) => {
    const full = (yBody - Sy) * s + upPx + stubPx + arrowTopPx;
    const sd = Math.sin(delta * DEG);
    return sd > 1e-9 ? Math.min(full, Math.max(60, (0.3 * avail) / sd)) : full;
  };
  const topRoomOf = (s) => Math.max(qRoom, (yBody - t) * s + upPx + stubPx + (hasV ? arrowTopPx + fs + 10 : 10), 22);
  const pLeft = clamp(0.2 * avail, 34, 92); // Boden links des Fundaments für Winkel α, σ und Masse
  // Inhalt in Metern
  const cx0 = mechM ? -Math.max(0.3 * b, 0.2) : -Math.max(0.6 * b, 0.4);
  const cx1 = mechM ? Math.max(b, Math.min(mechM.xMax, capR)) + Math.max(0.15 * b, 0.15) : b + Math.max(0.9 * b, 0.6);
  const mechLow = mechM ? Math.max(mechM.yMin, capD) : 0;
  // view.height (App: freie Fensterhöhe): auf grossen Bildschirmen darf die Skizze höher werden als 760 px
  const heightMax = print ? 640 : Math.min(clamp(width * (narrow ? 1.2 : 0.8), 340, Math.max(760, num(view.height, 0))), Math.max(340, num(view.heightLimit, Infinity)));

  const layoutOf = (s, withZs, withWater) => {
    const tail = hasV ? arrowLenOf(s) * Math.sin(delta * DEG) + 10 : 0;
    const x0 = Math.min(cx0, -pLeft / s, Sx - tail / s, Sx - 12 / s);
    const x1 = Math.max(cx1, b + 14 / s, Sx + 14 / s);
    let yLow = Math.min(soleLow, mechLow);
    if (withZs && zs !== null) yLow = Math.min(yLow, -zs - 10 / s);
    if (withWater && water) yLow = Math.min(yLow, water.y - 16 / s);
    yLow = Math.min(yLow, gY(x1) - 16 / s);
    const top = topRoomOf(s);
    const core = Math.max((t - yLow) * s + 12, (t - soleLow) * s + belowSoleOf(s));
    return { x0, x1, yLow, top, span: (x1 - x0) * s, height: topPad + top + core + footRoom };
  };
  const fitScale = (withZs, withWater) => {
    let lo = 0.01;
    let hi = 5000;
    for (let k = 0; k < 60; k++) {
      const mid = Math.sqrt(lo * hi);
      const L1 = layoutOf(mid, withZs, withWater);
      if (L1.span <= avail && L1.height <= heightMax) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const sNoZs = fitScale(false, false);
  const sZs = zs !== null ? fitScale(true, false) : sNoZs;
  let zsCut = zs !== null && sZs < 0.62 * sNoZs;
  let s = zsCut ? sNoZs : sZs;
  let withWater = false;
  if (water) {
    const sW = fitScale(zs !== null && !zsCut, true);
    withWater = sW >= 0.85 * s;
    if (withWater) s = sW;
  }
  const lay = layoutOf(s, zs !== null && !zsCut, withWater);
  if (zsCut) {
    // offene Einflusstiefe: so weit nach unten zeigen, wie die Höhe des Bilds erlaubt
    const extraPx = 0.92 * heightMax - lay.height;
    if (extraPx > 0) {
      const want = lay.yLow - extraPx / s;
      if (want <= -zs - 10 / s) {
        lay.yLow = Math.min(lay.yLow, -zs - 10 / s);
        zsCut = false;
      } else lay.yLow = want;
    }
  }
  let wx0 = lay.x0;
  let wx1 = lay.x1;
  {
    // übrige Breite: mehr Boden an der Bruchseite, ein fallendes Vorgelände darf aber nicht unter den Ausschnitt laufen
    const extra = (avail - lay.span) / s;
    if (extra > 1e-9) {
      let right = extra * 0.65;
      if (tanB > 1e-9) right = Math.max(0, Math.min(right, (gY(wx1) - (lay.yLow + 16 / s) - 1e-9) / tanB));
      wx1 += right;
      wx0 -= extra - right;
    }
  }
  const topRoom = lay.top;
  const yTopPx = topPad + topRoom;
  const X = (x) => secLeft + (x - wx0) * s;
  const Y = (y) => yTopPx + (t - y) * s;
  const Wx = (px) => wx0 + (px - secLeft) / s;
  const P2 = (p) => [X(p[0]), Y(p[1])];
  const PP = (p) => [X(p.x), Y(p.y)];
  const yBotSec = Math.max(Y(lay.yLow) + 12, Y(soleLow) + belowSoleOf(s));
  const wy0 = t - (yBotSec - yTopPx) / s;
  let heightCore = Math.round(yBotSec + footRoom);

  // ------------------------------------------------------------ Belegung für die Beschriftungen
  // Die Spalte rechts (Draufsicht, Legende) kann höher als der Schnitt sein: Der Platzwähler kennt das ganze Bild
  const placerH = () => heightCore + 4000;
  const placer = createPlacer(width, placerH());
  // Die Spalte rechts gehört Draufsicht und Legende: Schrift des Schnitts (GWS, Last) darf nicht hineinragen,
  // sonst trifft sie das Mass l der Draufsicht
  if (sideMode) placer.add(width - padX - colW - 7, 0, width, placerH());
  const hard = []; // Linien, die keine Schrift kreuzen soll
  const soft = []; // Linien, die Schrift nur mit Schild kreuzen darf
  const hitCount = (list, box) => {
    const bx = { x0: box.x0 - 1, y0: box.y0 - 1, x1: box.x1 + 1, y1: box.y1 + 1 };
    let n = 0;
    for (const seg of list) if (segmentHitsBox(seg, bx)) n++;
    return n;
  };
  const inSection = (box) => box.x0 >= padX - 0.5 && box.x1 <= width - padX + 0.5 && box.y0 >= 1 && box.y1 <= heightCore - footRoom + 6;
  const costOf = (c, softW) => {
    const taken = placer.cost(c.box) + (inSection(c.box) || c.free ? 0 : 1e5);
    const crossed = hitCount(hard, c.box);
    return (taken > 0 || crossed > 0 ? 1e6 : 0) + taken * 1000 + crossed * 4000 + hitCount(soft, c.box) * softW + (c.rank || 0);
  };
  const pick = (cands, softW = 6) => {
    let best = null;
    let bestCost = Infinity;
    for (const c of cands) {
      if (!c || !c.box) continue;
      const k = costOf(c, softW);
      if (k < bestCost - 1e-9) {
        best = c;
        bestCost = k;
      }
    }
    return best ? { ...best, cost: bestCost } : null;
  };
  const boxInSoil = (box) => {
    const xa = Wx(box.x0);
    const xb = Wx(box.x1);
    const gMax = Math.max(gY(xa), gY(xb), xa < b && xb > b ? t : -Infinity);
    return box.y1 > Y(gMax) + 0.5;
  };

  // ------------------------------------------------------------ Text
  const textSvg = (x, y, content, { size = fsS, anchor = 'start', color = P.ink, cls = '', weight = 0, halo = false, rot: turn = 0 } = {}) => {
    const saum = halo ? ` stroke="${P.paper}" stroke-width="3" paint-order="stroke" stroke-linejoin="round"` : '';
    const tr = turn ? ` transform="rotate(${turn} ${r1(x)} ${r1(y)})"` : '';
    return `<text class="gb-t${cls ? ` ${cls}` : ''}${halo ? ' gb-halo' : ''}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}${saum}${tr}>${content}</text>`;
  };
  const plateSvg = (box, op) => `<rect class="gb-plate" x="${r1(box.x0)}" y="${r1(box.y0)}" width="${r1(box.x1 - box.x0)}" height="${r1(box.y1 - box.y0)}" rx="2.5" fill="${P.paper}" fill-opacity="${op}"/>`;
  const labels = [];
  // Beschriftung an einen gewählten Platz setzen (im Boden oder auf einer Linie mit Schild); ohne freien Platz false
  const put = (spot, content, { size = fsS, color = P.ink, cls = '', weight = 0, force = false } = {}) => {
    if (!spot || !spot.box) return false;
    if (!force && (placer.cost(spot.box) > 0 || hitCount(hard, spot.box) > 0 || !(inSection(spot.box) || spot.free))) return false;
    const box = spot.box;
    const crossing = hitCount(soft, box) + hitCount(hard, box) > 0;
    const soilHere = boxInSoil(box);
    placer.add(box.x0, box.y0, box.x1, box.y1);
    const plated = soilHere || crossing || PLATE;
    if (plated) labels.push(plateSvg(box, PLATE ? Math.max(PLATE_OP, soilHere || crossing ? 0.96 : 0) : tb ? 1 : 0.9));
    labels.push(textSvg(spot.x, spot.y, content, { size, anchor: spot.anchor || 'start', color, cls, weight, halo: !plated }));
    return true;
  };
  const cand = (x, y, plain, size, anchor, rank = 0, weight = 0, extra = {}) => ({ x, y, anchor, rank, box: textBox(x, y, textWidth(plain, size, weight), size, anchor, 1.5), ...extra });

  // Fusszeile: Einheiten (zuerst belegen)
  const withME = zs !== null;
  const footLong = withME
    ? L('γ in kN/m³ · c, q, σ in kN/m² · M_{E} in MN/m² · Masse in m', 'γ in kN/m³ · c, q, σ in kN/m² · M_{E} in MN/m² · lengths in m')
    : L('γ in kN/m³ · c, q und σ in kN/m² · Masse in m', 'γ in kN/m³ · c, q and σ in kN/m² · lengths in m');
  const footShort = withME ? L('γ kN/m³ · c, q, σ kN/m² · M_{E} MN/m² · Masse m', 'γ kN/m³ · c, q, σ kN/m² · M_{E} MN/m² · lengths m') : L('γ kN/m³ · c, q, σ kN/m² · Masse m', 'γ kN/m³ · c, q, σ kN/m² · lengths m');
  const footPx = Math.max(fsS, FOOT_PX); // so gross zeigt css/figure.css die Zeile am Handy
  const footFits = (text) => textWidth(rich(text).plain, footPx) * 1.04 < width - 2 * padX;
  // Passt am kleinsten Handy auch die kurze Zeile nicht (englisch „lengths m“), stehen die Einheiten auf zwei Zeilen
  const footTexts = (footFits(footLong) ? [footLong] : footFits(footShort) ? [footShort]
    : (() => { const i = footShort.lastIndexOf(' · ', footShort.lastIndexOf(' · ') - 1); return [footShort.slice(0, i), footShort.slice(i + 3)]; })()).map(rich);
  const footW = Math.max(...footTexts.map((t) => textWidth(t.plain, footPx)));
  const footExtra = (footTexts.length - 1) * (footPx + 2);

  // ------------------------------------------------------------ Muster (Stile mit Signatur)
  const pats = new Map();
  const uid = typeof view.uid === 'string' || typeof view.uid === 'number' ? String(view.uid).replace(/[^A-Za-z0-9_-]/g, '') : '';
  const pattern = (key, w, h, body, transform = '') => {
    const id = `gbft-${S ? S.key : 's'}${print ? 'p' : ''}${uid}-${key}`;
    if (!pats.has(id)) pats.set(id, `<pattern id="${id}" width="${r1(w)}" height="${r1(h)}" patternUnits="userSpaceOnUse"${transform ? ` patternTransform="${transform}"` : ''}>${body}</pattern>`);
    return `url(#${id})`;
  };
  const lineHatch = (key, color, gap, sw, angle = 0, cls = 'gb-hatch') => pattern(key, gap, gap,
    `<line class="${cls}" x1="-1" y1="${r1(gap / 2)}" x2="${r1(gap + 1)}" y2="${r1(gap / 2)}" stroke="${color}" stroke-width="${sw}"/>`, angle ? `rotate(${angle})` : '');
  // Bodensignatur wie figure.js und slope-figure.js
  const soilPattern = (kind, variant) => {
    const f = variant ? 1.4 : 1;
    const op = S.sigOp;
    const dot = (tt, x, y) => `<circle class="gb-sig-f" cx="${r1(x * tt)}" cy="${r1(y * tt)}" r="${S.dot}" fill="${S.sig}" fill-opacity="${op}"/>`;
    const ring = (tt, x, y, r) => `<circle class="gb-sig-s" cx="${r1(x * tt)}" cy="${r1(y * tt)}" r="${r}" fill="none" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}"/>`;
    const dash = (x1, y1, x2, y2) => `<line class="gb-sig-s" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}" stroke-linecap="round"/>`;
    const key = `${kind}${variant}`;
    if (kind === 'gravel') {
      const tt = 28 * f;
      return pattern(key, tt, tt, [[0.2, 0.24, 2.6], [0.68, 0.16, 2], [0.44, 0.56, 2.9], [0.84, 0.62, 2.1], [0.16, 0.8, 2.2], [0.62, 0.88, 1.8]].map((p) => ring(tt, ...p)).join('')
        + [[0.42, 0.2], [0.12, 0.5], [0.66, 0.4], [0.38, 0.86], [0.88, 0.9]].map((p) => dot(tt, ...p)).join(''));
    }
    if (kind === 'gsand') {
      const tt = 30 * f;
      return pattern(key, tt, tt, [[0.3, 0.3, 2.1], [0.76, 0.74, 1.8]].map((p) => ring(tt, ...p)).join('')
        + [[0.1, 0.12], [0.62, 0.1], [0.86, 0.36], [0.5, 0.48], [0.1, 0.62], [0.34, 0.8], [0.6, 0.92], [0.9, 0.9]].map((p) => dot(tt, ...p)).join(''));
    }
    if (kind === 'silt' || kind === 'sandsilt') {
      const u = 20 * f;
      const v = 13 * f;
      return pattern(key, u, v, dash(1.5, v * 0.25, u * 0.5 - 2, v * 0.25) + dash(u * 0.5 + 1.5, v * 0.75, u - 2, v * 0.75)
        + (kind === 'sandsilt' ? dot(1, u * 0.75, v * 0.25) + dot(1, u * 0.25, v * 0.75) : ''), `rotate(${variant ? 45 : -45})`);
    }
    if (kind === 'clay') {
      const w = 28 * f;
      const h = 13 * f;
      return pattern(key, w, h, dash(2, h * 0.25, 13 * f, h * 0.25) + dash(16 * f, h * 0.75, w - 2, h * 0.75));
    }
    const tt = 24 * f;
    return pattern(key, tt, tt, [[0.12, 0.18], [0.58, 0.08], [0.85, 0.36], [0.36, 0.44], [0.08, 0.7], [0.62, 0.66], [0.9, 0.88], [0.34, 0.9]].map((p) => dot(tt, ...p)).join(''));
  };
  // Beton im Schnitt: Fläche, in den Stilen mit Signatur mit 45°-Schraffur (wie figure.js)
  const concreteSvg = (cls, points) => (tb
    ? polySvg(`gb-concrete ${cls}`, points, { fill: P.concrete, stroke: P.concreteLine, width: r1(LINE_WEIGHTS.cut * (narrow ? 0.86 : 1)) })
      + polySvg('gb-concrete-hatch', points, { fill: lineHatch('beton', P.concreteLine, 6.5, LINE_WEIGHTS.hatch, 45, 'gb-hatch-concrete') })
    : polySvg(`gb-concrete ${cls}`, points, { fill: P.concrete, stroke: P.concreteLine, width: r1(LINE_WEIGHTS.cut * 0.8 * (narrow ? 0.86 : 1)) }));

  // ------------------------------------------------------------ Boden
  const layers = inp.layers.map((x) => ({ ...x, yTop: t - x.top, yBottom: x.bottom === Infinity || !fin(x.bottom) ? null : t - x.bottom }));
  const groundPts = [{ x: wx0, y: t }, ...(b > wx0 && b < wx1 ? [{ x: b, y: t }] : []), { x: wx1, y: gY(wx1) }];
  const gPoly = (x) => polyY(groundPts, x);
  const wY = water ? () => water.y : null;
  const levelYs = [];
  for (const x of layers) {
    levelYs.push(x.yTop);
    if (x.yBottom !== null) levelYs.push(x.yBottom);
  }
  const baseXs = uniqSorted([wx0, wx1, ...groundPts.map((p) => p.x)].filter((x) => x >= wx0 && x <= wx1));
  const xs = refine(baseXs, [gPoly, ...(wY ? [wY] : []), ...uniqSorted([...levelYs, wy0]).map((v) => () => v)]);
  const under = [];
  const layerStyle = (id) => {
    const n = clamp(Math.round(num(colorOf(id), 1)), 1, 8);
    return { fill: LAYER_HEX[n - 1], style: `fill:var(--gb-layer-${n}, ${LAYER_HEX[n - 1]})` };
  };
  const sigOf = new Map();
  {
    let prev = null;
    for (const x of layers) {
      const kind = soilKind(x);
      const variant = prev && prev.kind === kind ? 1 - prev.variant : 0;
      prev = { kind, variant };
      sigOf.set(x, prev);
    }
  }
  const soilFill = (poly, layer) => {
    if (!layer) return [polySvg(tb ? 'gb-soil-rest gb-sl-rest' : 'gb-sl-rest', poly, { fill: P.rest })];
    if (tb) {
      const out = [];
      if (S.paper) out.push(polySvg('gb-soil-paper', poly, { fill: P.paper }));
      else {
        const st = layerStyle(layer.id);
        out.push(polySvg('gb-soil-tint', poly, { fill: st.fill, opacity: S.soilOp, style: st.style }));
      }
      const sig = sigOf.get(layer) || { kind: soilKind(layer), variant: 0 };
      out.push(polySvg('gb-soil-sig', poly, { fill: soilPattern(sig.kind, sig.variant) }));
      return out;
    }
    const st = layerStyle(layer.id);
    return [polySvg('gb-sl-layer gb-ft-layer', poly, { fill: st.fill, style: st.style })];
  };
  const bands = [];
  for (const layer of layers) {
    const yT = layer.yTop;
    const yB = layer.yBottom === null ? wy0 : Math.max(layer.yBottom, wy0);
    if (!(yT > yB)) continue;
    const polys = bandPolys(xs, (x) => Math.min(gPoly(x), yT), () => yB);
    for (const poly of polys) under.push(...soilFill(poly.map(P2), layer));
    if (polys.length) bands.push({ layer, yT, yB, polys });
  }
  {
    const last = layers[layers.length - 1];
    if (last && last.yBottom !== null && last.yBottom > wy0) {
      for (const poly of bandPolys(xs, (x) => Math.min(gPoly(x), last.yBottom), () => wy0)) under.push(...soilFill(poly.map(P2), null));
    }
  }
  if (tb && water && withWater) {
    const fill = pattern('wasser', 64, 18, `<path class="gb-hatch-water" d="M4,4.5h13M38,13.5h10" fill="none" stroke="${P.water}" stroke-width="0.8" stroke-opacity="0.55" stroke-linecap="round"/>`);
    for (const poly of bandPolys(xs, (x) => Math.min(gPoly(x), water.y), () => wy0)) {
      const px = poly.map(P2);
      if (S.waterTint) under.push(polySvg('gb-wet gb-wet-tint', px, { fill: P.water, opacity: S.waterTint }));
      under.push(polySvg('gb-wet', px, { fill }));
    }
  }
  for (const x of layers) {
    if (x.yBottom === null || x.yBottom <= wy0) continue;
    for (const poly of bandPolys(xs, gPoly, () => x.yBottom)) {
      const xa = Math.min(...poly.map((p) => p[0]));
      const xb = Math.max(...poly.map((p) => p[0]));
      if ((xb - xa) * s < 1) continue;
      under.push(lineSvg('gb-soil-edge gb-sl-edge', X(xa), Y(x.yBottom), X(xb), Y(x.yBottom), P.layerLine, { width: tb ? 0.8 : 0.7 }).replace('/>', ` stroke-opacity="${tb ? 0.8 : 0.45}"/>`));
      soft.push([X(xa), Y(x.yBottom), X(xb), Y(x.yBottom)]);
    }
  }

  // ------------------------------------------------------------ Bruchkörper (Ergebnis)
  const body = [];
  const mid = [];
  const marks = [];
  const winClip = (runs) => clipRuns(clipRuns(clipRuns(runs, (p) => p.x - wx0), (p) => wx1 - p.x), (p) => p.y - wy0);
  let mechRuns = [];
  if (mechM) {
    let poly = clipPoly(clipPoly(clipPoly(mechM.body, (p) => p.x - wx0), (p) => wx1 - p.x), (p) => p.y - wy0);
    if (poly.length >= 3) body.push(polySvg('gb-ft-mech-body', poly.map(PP), { fill: P.active, opacity: tb ? (S.paper ? 0.06 : 0.08) : 0.09 }));
    mechRuns = winClip(mechM.runs).map((run) => run.map(PP));
    for (const pts of mechRuns) {
      mid.push(`<polyline class="gb-ft-mech" points="${ptsText(pts)}" fill="none" stroke="${P.active}" stroke-width="${tb ? 1.6 : 1.7}" stroke-dasharray="7 4" stroke-linejoin="round"/>`);
      hard.push(...segsOf(pts));
    }
    for (const run of winClip(mechM.inner)) {
      const pts = run.map(PP);
      mid.push(`<polyline class="gb-ft-mech-inner" points="${ptsText(pts)}" fill="none" stroke="${P.active}" stroke-width="0.9" stroke-dasharray="4 3" stroke-opacity="0.8"/>`);
      soft.push(...segsOf(pts));
    }
  }

  // ------------------------------------------------------------ Gelände und Wasser
  const groundLeft = [[X(wx0), Y(t)], [X(0), Y(t)]];
  const groundRight = [[X(b), Y(t)], [X(wx1), Y(gY(wx1))]];
  const rB = narrow ? 26 : 34; // Winkelbogen β
  for (const pts of [groundLeft, groundRight]) {
    if (pts[1][0] - pts[0][0] < 1) continue;
    mid.push(`<polyline class="gb-terrain" points="${ptsText(pts)}" fill="none" stroke="${P.layerLine}" stroke-width="${r1(LINE_WEIGHTS.ground * (narrow ? 0.86 : 1))}" stroke-linejoin="round" stroke-linecap="round"/>`);
    hard.push(...segsOf(pts));
  }
  if (tb) {
    // Erdkamm unter der Geländelinie; rechts erst hinter dem Winkelbogen β
    const step = narrow ? 24 : 28;
    let d = '';
    for (const [pts, skip] of [[groundLeft, 9], [groundRight, beta > 0 ? rB + 12 : 9]]) {
      const [[x0, y0], [x1, y1]] = pts;
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (!(len > 16)) continue;
      const ux = (x1 - x0) / len;
      const uy = (y1 - y0) / len;
      const nx = -uy;
      const ny = ux;
      const tx = r1(5.5 * (nx - ux));
      const ty = r1(5.5 * (ny - uy));
      for (let g = skip; g + 10 < len; g += step) {
        for (const o of [0, 4.5, 9]) d += `M${r1(x0 + ux * (g + o) + nx * 0.6)},${r1(y0 + uy * (g + o) + ny * 0.6)}l${tx},${ty}`;
      }
    }
    if (d) mid.push(`<path class="gb-terrain gb-comb" d="${d}" fill="none" stroke="${P.layerLine}" stroke-width="${S.sigW}" stroke-linecap="round"/>`);
  }
  // Wasserlinie: unter dem Gelände, nicht durch das Fundament
  const waterRuns = [];
  if (water && withWater) {
    const tol = 2 / s;
    const xCut = water.y > -tol ? (tanA > 1e-9 ? Math.min(b, b + (water.y + tol) / tanA) : b) : null; // im Fundament bis xCut
    const ws = uniqSorted([...xs, 0, ...(xCut !== null ? [xCut] : [])]).filter((x) => x >= wx0 && x <= wx1);
    let run = null;
    for (let i = 0; i + 1 < ws.length; i++) {
      const a = ws[i];
      const c = ws[i + 1];
      const m = (a + c) / 2;
      const inside = xCut !== null && m > 0 && m < xCut;
      if (!inside && gPoly(m) - water.y > 0.6 / s && water.y - wy0 > 0.6 / s) {
        if (!run) run = [[a, water.y]];
        run.push([c, water.y]);
      } else if (run) {
        waterRuns.push(run.map(P2));
        run = null;
      }
    }
    if (run) waterRuns.push(run.map(P2));
    for (const pts of waterRuns) {
      mid.push(`<polyline class="gb-water-case" points="${ptsText(pts)}" fill="none" stroke="${P.paper}" stroke-width="3.6" stroke-opacity="0.6"/>`);
      mid.push(`<polyline class="gb-water-line" points="${ptsText(pts)}" fill="none" stroke="${P.water}" stroke-width="1.5" stroke-dasharray="7 4"/>`);
    }
  }
  const waterSegs = waterRuns.flatMap(segsOf);
  hard.push(...waterSegs);

  // Einflusstiefe z_s (unnachgiebige Schicht): gestrichelte Linie über den Schnitt
  if (zs !== null && !zsCut && -zs >= wy0) {
    const yz = Y(-zs);
    mid.push(lineSvg('gb-ft-zs', X(wx0), yz, X(wx1), yz, P.muted, { width: 1, dash: '9 3 2 3' }));
    soft.push([X(wx0), yz, X(wx1), yz]);
  }

  // ------------------------------------------------------------ Fundament, Stummel
  const bodyTopPx = Y(yBody) - upPx;
  const footPoly = [[X(0), Y(ys(0))], [X(b), Y(0)], [X(b), bodyTopPx], [X(0), bodyTopPx]];
  const xm = X(b / 2);
  const wsPx = clamp(0.3 * b * s, 10, Math.max(10, 0.6 * b * s));
  const stubTopPx = bodyTopPx - stubPx;
  const stubPoly = [[xm - wsPx / 2, bodyTopPx], [xm + wsPx / 2, bodyTopPx], [xm + wsPx / 2, stubTopPx], [xm + 3, stubTopPx], [xm + 1, stubTopPx - 3.5], [xm - 1, stubTopPx + 3.5], [xm - 3, stubTopPx], [xm - wsPx / 2, stubTopPx]];
  const parts = [];
  parts.push(concreteSvg('gb-ft-body', footPoly));
  parts.push(concreteSvg('gb-ft-stub', stubPoly));
  hard.push(...segsOf([...footPoly, footPoly[0]]));
  hard.push(...segsOf([stubPoly[0], stubPoly[7], stubPoly[6]]), ...segsOf([stubPoly[1], stubPoly[2], stubPoly[3]]));
  placer.add(X(0), bodyTopPx - 3, X(b), Y(ys(0)));
  placer.add(xm - wsPx / 2 - 2, stubTopPx - 5, xm + wsPx / 2 + 2, bodyTopPx);

  // ------------------------------------------------------------ Sohldruck (Ergebnis, charakteristisch)
  let presInfo = null;
  if (presFig) {
    const hP = hPmaxOf(s);
    const sMax = Math.max(presFig.sL, presFig.sR);
    const k = sMax > 0 ? hP / sMax : 0;
    const xa = presFig.xa;
    const A = [X(xa), Y(ys(xa))];
    const B = [X(b), Y(0)];
    const C = [X(b), Y(0) + presFig.sR * k];
    const D = [X(xa), Y(ys(xa)) + presFig.sL * k];
    const poly = presFig.sL * k > 0.4 ? [A, B, C, D] : [A, B, C];
    if (tb) {
      parts.push(polySvg('gb-res gb-area-paper gb-ft-pressure-paper', poly, { fill: P.paper }));
      if (S.tint) parts.push(polySvg('gb-res gb-area gb-tint gb-ft-pressure-tint', poly, { fill: P.result, opacity: S.tint }));
      parts.push(polySvg('gb-res gb-hatched gb-ft-pressure', poly, { fill: lineHatch('h90-result', P.result, S.gap, S.hatchW, 90), stroke: P.result, width: S.line }));
    } else parts.push(polySvg('gb-res gb-area gb-ft-pressure', poly, { fill: P.result, opacity: 0.18, stroke: P.result, width: 1.1 }));
    hard.push(...segsOf([...poly, poly[0]]));
    presInfo = { A, B, C, D, poly };
  }

  // b′ auf der Sohle
  if (showEff) {
    const pa = [X(2 * eb), Y(ys(2 * eb))];
    const pb = [X(b), Y(0)];
    parts.push(lineSvg('gb-ft-beff', ...pa, ...pb, P.result, { width: 3.4, cap: 'butt' }));
    hard.push([...pa, ...pb]);
  }

  // ------------------------------------------------------------ Lastpfeil V (Resultierende bis in die Sohlfuge)
  let vInfo = null;
  if (hasV) {
    const Lpx = arrowLenOf(s);
    const dx = Math.sin(delta * DEG);
    const dy = Math.cos(delta * DEG);
    const head = [X(Sx), Y(Sy)];
    const tail = [head[0] - Lpx * dx, head[1] - Lpx * dy];
    marks.push(lineSvg('gb-ft-v-case', ...tail, ...head, P.paper, { width: 5, cap: 'round' }).replace('/>', ' stroke-opacity="0.85"/>'));
    marks.push(arrowSvg('gb-ft-v', ...tail, ...head, P.load, { width: 2, head: 9 }));
    hard.push([...tail, ...head]);
    vInfo = { tail, head, Lpx, dx, dy };
  }

  // Achse b/2 (mit Ausmitte)
  const rowY0 = Y(soleLow) + rowOffOf(s);
  const rows = [];
  if (eb > 1e-9) rows.push('e');
  if (showEff) rows.push('beff');
  rows.push('b');
  const rowYOf = (key) => rowY0 + rows.indexOf(key) * rowGap;
  if (eb > 1e-9) {
    const y1 = stubTopPx - 8;
    const y2 = rowYOf('e') + DIM_STYLE.extOver;
    mid.push(lineSvg('gb-ft-axis', xm, y1, xm, y2, P.muted, { width: 0.8, dash: '7 2 1.5 2' }));
    soft.push([xm, y1, xm, y2]);
  }

  // ------------------------------------------------------------ Auflast q links und rechts
  const qInfo = [];
  const notes = [];
  if (inp.q > 0) {
    const runsQ = [[X(wx0) + 4, X(0) - 7]];
    // auf dem Vorgelände erst hinter dem Winkelbogen β und seiner Beschriftung am Ende der Bezugslinie
    const betaRoom = beta > 0 ? rB + 12 + (beta > 0.05 ? textWidth(`β = ${plainText(beta)}°`, fsS) + 8 : 0) : 0;
    runsQ.push([X(b) + 7 + betaRoom, X(wx1) - 4]);
    const qParts = [];
    for (const [pa, pb] of runsQ) {
      if (pb - pa < 14) continue;
      const count = Math.max(1, Math.round((pb - pa) / (narrow ? 22 : 28)));
      const tops = [];
      const xs = [];
      for (let i = 0; i <= count; i++) {
        const x = pa + ((pb - pa) * i) / count;
        const yg = Y(gY(Wx(x))) - 3;
        qParts.push(arrowSvg('gb-load-arrow', x, yg - lenA, x, yg, P.load, { width: 1, head: 6 }));
        hard.push([x, yg - lenA, x, yg]);
        tops.push(yg - lenA);
        xs.push(x);
      }
      qParts.push(lineSvg('gb-load-line', pa, tops[0], pb, tops[tops.length - 1], P.load, { width: 1.8 }));
      hard.push([pa, tops[0], pb, tops[tops.length - 1]]);
      // Belegung je Pfeilfeld: auf dem geneigten Vorgelände bleibt der Boden darunter frei
      if (Math.abs(tops[tops.length - 1] - tops[0]) < 1) placer.add(pa - 2, Math.min(...tops) - 1, pb + 2, Math.max(...tops) + lenA + 3);
      else {
        for (let i = 0; i < count; i++) {
          placer.add(xs[i] - 2, Math.min(tops[i], tops[i + 1]) - 1, xs[i + 1] + 2, Math.max(tops[i], tops[i + 1]) + lenA + 3);
        }
      }
      qInfo.push({ pa, pb, yTop: tops[0], yTopB: tops[tops.length - 1] });
    }
    if (qParts.length) mid.push(`<g class="gb-load">${qParts.join('')}</g>`);
  }

  // ------------------------------------------------------------ Masse: t und z_s links, e_b, b′, b unter der Sohle
  const dims = [];
  const vLabel = (x, ya, yb, options, order, color = DIM_STYLE.text) => {
    // gedreht längs der Masslinie; Fassungen von lang nach kurz, je auf der Linie oder in ihrer Verlängerung
    const opts = options.map((o) => (typeof o === 'string' ? rich(o) : o));
    const len = Math.abs(yb - ya);
    const lo = Math.max(ya, yb);
    const hi = Math.min(ya, yb);
    let chosen = null;
    let ym = (ya + yb) / 2;
    for (const o of opts) {
      const w = textWidth(o.plain, fsS);
      let ok = false;
      for (const where of order) {
        if (where === 'on' && w + 8 <= len) ym = (ya + yb) / 2;
        else if (where === 'below' && lo + 6 + w + 2 < heightCore - footRoom + 4) ym = lo + 6 + w / 2;
        else if (where === 'above' && hi - 6 - w > 2) ym = hi - 6 - w / 2;
        else continue;
        const tx = x - DIM_STYLE.textGap;
        if (placer.cost({ x0: tx - fsS * 0.82 - 1.5, y0: ym - w / 2 - 1.5, x1: tx + fsS * 0.24 + 1.5, y1: ym + w / 2 + 1.5 }) > 0) continue;
        ok = true;
        break;
      }
      if (ok) {
        chosen = o;
        break;
      }
    }
    if (!chosen) {
      chosen = opts[opts.length - 1];
      ym = (ya + yb) / 2;
    }
    const w = textWidth(chosen.plain, fsS);
    const tx = x - DIM_STYLE.textGap;
    placer.add(tx - fsS * 0.82 - 1.5, ym - w / 2 - 1.5, tx + fsS * 0.24 + 1.5, ym + w / 2 + 1.5);
    dims.push(textSvg(tx, ym, chosen.svg, { size: fsS, anchor: 'middle', color, cls: 'dim-text', rot: -90 }));
  };
  {
    const xd = padX + colL - 11;
    const yG = Y(t);
    const y0 = Y(0);
    const pts = [];
    if (showT) pts.push(yG);
    if (showT || zs !== null) pts.push(y0);
    let yz = null;
    if (zs !== null) {
      yz = zsCut ? yBotSec - 4 : Y(-zs);
      pts.push(yz);
    }
    if (pts.length >= 2) {
      const yTopD = pts[0];
      const yEnd = pts[pts.length - 1];
      dims.push(dimLine(xd, yTopD - DIM_STYLE.lineOver, xd, yEnd + (zsCut ? 0 : DIM_STYLE.lineOver)));
      hard.push([xd, yTopD - DIM_STYLE.lineOver, xd, yEnd + (zsCut ? 0 : DIM_STYLE.lineOver)]);
      placer.add(xd - 0.5, yTopD - DIM_STYLE.lineOver, xd + 2, yEnd + DIM_STYLE.lineOver);
      if (showT) {
        dims.push(extLine(xd - DIM_STYLE.extOver, yG, secLeft - 1, yG), dimSlash(xd, yG, true));
        soft.push([xd - DIM_STYLE.extOver, yG, secLeft - 1, yG]);
      }
      // Sohle: Hilfslinie bis vor das Fundament (Höhe der rechten Sohlkante)
      dims.push(extLine(xd - DIM_STYLE.extOver, y0, X(0) - DIM_STYLE.gap, y0), dimSlash(xd, y0, true));
      soft.push([xd - DIM_STYLE.extOver, y0, X(0) - DIM_STYLE.gap, y0]);
      if (zs !== null) {
        if (!zsCut) {
          dims.push(extLine(xd - DIM_STYLE.extOver, yz, secLeft - 1, yz), dimSlash(xd, yz, true));
        } else {
          // offenes Ende: Bruchzeichen am unteren Rand
          dims.push(`<path class="dim-line gb-ft-zs-break" d="M${r1(xd - 4)},${r1(yz - 6)}l8,-3M${r1(xd - 4)},${r1(yz - 2)}l8,-3" fill="none" stroke="${DIM_STYLE.line}" stroke-width="1"/>`);
        }
      }
      if (showT) vLabel(xd, yG, y0, [`t = ${fixed(t, 2)}`, fixed(t, 2)], ['on', 'above']);
      if (zs !== null) vLabel(xd, y0, yz, [`z_{s} = ${fixed(zs, 2)}`, fixed(zs, 2)], zsCut ? ['on'] : ['on', 'below']);
    }
  }
  // waagrechte Masse unter der Sohldruckfigur: Fassung mit Namen zwischen den Strichen, sonst daneben, dann die Zahl
  const hDim = (key, xa, xb, fromA, fromB, name, value, color = null) => {
    const yy = rowYOf(key);
    const pa = Math.min(xa, xb);
    const pb = Math.max(xa, xb);
    dims.push(dimLine(pa - DIM_STYLE.lineOver, yy, pb + DIM_STYLE.lineOver, yy, color ? { color } : {}));
    hard.push([pa - DIM_STYLE.lineOver, yy, pb + DIM_STYLE.lineOver, yy]);
    for (const [px, from] of [[xa, fromA], [xb, fromB]]) {
      if (from !== null && yy - from > 2) {
        dims.push(extLine(px, from, px, yy + DIM_STYLE.extOver));
        soft.push([px, from, px, yy + DIM_STYLE.extOver]);
      }
      dims.push(dimSlash(px, yy, false, color ? { color } : {}));
    }
    placer.add(pa - DIM_STYLE.lineOver, yy - 4, pb + DIM_STYLE.lineOver, yy + 4);
    return { yy, pa, pb, name, value, color };
  };
  const hLabels = [];
  if (rows.includes('e')) hLabels.push(hDim('e', xm, X(Sx), null, Y(Sy) + 3, `e_{b} = ${fixed(eb, 2)}`, fixed(eb, 2)));
  if (rows.includes('beff')) hLabels.push(hDim('beff', X(2 * eb), X(b), Y(ys(2 * eb)) + 3, Y(0) + 3, `b′ = ${fixed(bEff, 2)}`, fixed(bEff, 2), P.result));
  hLabels.push(hDim('b', X(0), X(b), Y(ys(0)) + 3, Y(0) + 3, `b = ${fixed(b, 2)}`, fixed(b, 2)));
  const dimText = (spot, text, color) => {
    placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
    const crossing = hitCount(soft, spot.box) > 0 || hitCount(hard, spot.box) > 0;
    if (crossing || PLATE || boxInSoil(spot.box)) dims.push(plateSvg(spot.box, PLATE ? Math.max(PLATE_OP, 0.96) : 0.9));
    dims.push(textSvg(spot.x, spot.y, text.svg, { size: fsS, anchor: spot.anchor, color: color || DIM_STYLE.text, cls: 'dim-text', weight: color ? 600 : 0 }));
  };
  for (const h of hLabels) {
    const full = rich(h.name);
    const short = rich(h.value);
    const yAbove = h.yy - DIM_STYLE.textGap;
    const yBeside = h.yy + fsS * 0.35;
    const wt = h.color ? 600 : 0;
    const c = [];
    const mk = (text, x, y, anchor, rank) => ({ ...cand(x, y, text.plain, fsS, anchor, rank, wt), text });
    const wFull = textWidth(full.plain, fsS, wt);
    if (wFull + 6 <= h.pb - h.pa) {
      for (const [f, rk] of [[0.5, 0], [0.3, 3], [0.7, 4]]) {
        const xc = clamp(h.pa + (h.pb - h.pa) * f, h.pa + wFull / 2 + 2, h.pb - wFull / 2 - 2);
        c.push(mk(full, xc, yAbove, 'middle', rk));
      }
    }
    c.push(mk(full, h.pa - DIM_STYLE.lineOver - 3, yBeside, 'end', 10));
    c.push(mk(full, h.pb + DIM_STYLE.lineOver + 3, yBeside, 'start', 14));
    c.push(mk(full, h.pa - DIM_STYLE.lineOver - 3, yAbove - 1, 'end', 18));
    c.push(mk(full, h.pb + DIM_STYLE.lineOver + 3, yAbove - 1, 'start', 20));
    if (textWidth(short.plain, fsS, wt) + 6 <= h.pb - h.pa) c.push(mk(short, (h.pa + h.pb) / 2, yAbove, 'middle', 40));
    let spot = pick(c, 30);
    if (!spot || spot.cost >= 1e5) {
      // nichts frei: Name daneben mit Schild (Masse stehen immer)
      const alt = [mk(full, h.pa - DIM_STYLE.lineOver - 3, yBeside, 'end', 0), mk(full, h.pb + DIM_STYLE.lineOver + 3, yBeside, 'start', 1), mk(short, (h.pa + h.pb) / 2, yAbove, 'middle', 2)];
      spot = alt.reduce((a, x) => (placer.cost(x.box) + (inSection(x.box) ? 0 : 1e5) < placer.cost(a.box) + (inSection(a.box) ? 0 : 1e5) ? x : a), alt[0]);
    }
    dimText(spot, spot.text, h.color);
  }

  // ------------------------------------------------------------ Beschriftungen: V, δ_R, q, β, α, σ, Wasser
  const inKey = {};
  if (vInfo) {
    const { tail, head } = vInfo;
    const lab = rich(`V_{k} = ${plainText(Vk)} ${unitF}`);
    const cands = [
      cand(tail[0], tail[1] - 6, lab.plain, fs, 'middle', 0, 600),
      cand(tail[0] - 7, tail[1] + fs * 0.4, lab.plain, fs, 'end', 3, 600),
      cand(tail[0] + 8, tail[1] + fs * 0.4, lab.plain, fs, 'start', 5, 600),
      cand(tail[0] - 6, tail[1] - 6, lab.plain, fs, 'end', 6, 600),
      cand(tail[0] + 6, tail[1] - 6, lab.plain, fs, 'start', 7, 600),
    ];
    for (const f of [0.2, 0.35]) {
      const px = tail[0] + (head[0] - tail[0]) * f;
      const py = tail[1] + (head[1] - tail[1]) * f;
      cands.push(cand(px - 8, py, lab.plain, fs, 'end', 12 + f, 600), cand(px + 8, py, lab.plain, fs, 'start', 14 + f, 600));
    }
    // Pfeil beginnt im Fundament (starke Neigung, tiefe Sohle): neben dem Stummel bzw. über dem Fundament
    for (const [dxs, anchor] of [[wsPx / 2 + 6, 'start'], [-wsPx / 2 - 6, 'end']]) {
      cands.push(cand(xm + dxs, stubTopPx + fs * 0.4, lab.plain, fs, anchor, 20, 600), cand(xm + dxs, stubTopPx - 6, lab.plain, fs, anchor, 22, 600));
    }
    cands.push(cand(xm, stubTopPx - 8, lab.plain, fs, 'middle', 24, 600));
    if (!put(pick(cands), lab.svg, { size: fs, color: P.load, cls: 'gb-ft-v-text', weight: 600 })) inKey.V = lab;
    // δ_R am Pfeilanfang: Lot und Bogen
    if (delta > 0.05) {
      const r = narrow ? 20 : 26;
      const Lpx0 = Math.min(vInfo.Lpx, 60);
      const len = r + 9;
      mid.push(lineSvg('gb-angle gb-ft-delta', tail[0], tail[1], tail[0], tail[1] + len, P.muted, { width: 0.9, dash: '3 3' }));
      soft.push([tail[0], tail[1], tail[0], tail[1] + len]);
      const ex = tail[0] + r * vInfo.dx;
      const ey = tail[1] + r * vInfo.dy;
      mid.push(`<path class="gb-angle gb-ft-delta" d="M${r1(tail[0])},${r1(tail[1] + r)}A${r},${r} 0 0 0 ${r1(ex)},${r1(ey)}" fill="none" stroke="${P.muted}" stroke-width="0.9"/>`);
      for (let i = 0; i < 4; i++) {
        const a = (delta * i) / 4;
        const c2 = (delta * (i + 1)) / 4;
        soft.push([tail[0] + r * Math.sin(a * DEG), tail[1] + r * Math.cos(a * DEG), tail[0] + r * Math.sin(c2 * DEG), tail[1] + r * Math.cos(c2 * DEG)]);
      }
      const lt = rich(`δ_{R} = ${plainText(delta)}°`);
      const mida = (delta / 2) * DEG;
      const dc = [];
      for (const rr of [r + 6, r + 16]) dc.push(cand(tail[0] + rr * Math.sin(mida) + 2, tail[1] + rr * Math.cos(mida) + fsS * 0.35, lt.plain, fsS, 'start', rr * 0.2));
      for (const f of [0.35, 0.6]) dc.push(cand(tail[0] + Lpx0 * f * vInfo.dx + 9, tail[1] + Lpx0 * f * vInfo.dy - 2, lt.plain, fsS, 'start', 5 + f * 4));
      dc.push(cand(tail[0] - 5, tail[1] + r + fsS * 0.35, lt.plain, fsS, 'end', 8));
      dc.push(cand(tail[0] - 5, tail[1] + r + fsS + 4, lt.plain, fsS, 'end', 10));
      // dicht unter dem Pfeilanfang rechts neben dem Pfeil (Stummel oder Fundament knapp unter dem Pfeilanfang)
      const slope = vInfo.dy > 1e-9 ? vInfo.dx / vInfo.dy : 0;
      for (const [dyb, rk] of [[fsS * 0.82 + 2, 7], [fsS * 0.82 + 6, 9]]) {
        const yb = tail[1] + dyb;
        dc.push(cand(tail[0] + (yb + fsS * 0.24 + 1.5 - tail[1]) * slope + 6, yb, lt.plain, fsS, 'start', rk));
      }
      dc.push(cand(tail[0] - 6, tail[1] + fsS * 0.82 + 2, lt.plain, fsS, 'end', 12));
      if (!put(pick(dc, 40), lt.svg, { size: fsS, color: P.ink, cls: 'gb-angle-text gb-ft-delta-text' })) inKey.delta = lt;
    }
  }
  if (qInfo.length) {
    const lab = rich(`q = ${plainText(inp.q)} kN/m²`);
    const cands = [];
    qInfo.forEach((qi, i) => {
      const yy = Math.min(qi.yTop, qi.yTopB) - 7;
      cands.push(cand(qi.pa + 2, yy, lab.plain, fs, 'start', i * 6, 600), cand((qi.pa + qi.pb) / 2, yy, lab.plain, fs, 'middle', 2 + i * 6, 600), cand(qi.pb - 2, yy, lab.plain, fs, 'end', 4 + i * 6, 600));
    });
    if (!put(pick(cands), lab.svg, { size: fs, color: P.load, cls: 'gb-load-text', weight: 600 })) inKey.q = lab;
  }
  if (beta > 0.05) {
    const o = [X(b), Y(t)];
    const reach = rB + 10;
    mid.push(lineSvg('gb-angle gb-ft-beta', o[0] + 2, o[1], o[0] + reach, o[1], P.muted, { width: 0.9, dash: '3 3' }));
    soft.push([o[0] + 2, o[1], o[0] + reach, o[1]]);
    const ex = o[0] + rB * Math.cos(beta * DEG);
    const ey = o[1] + rB * Math.sin(beta * DEG);
    mid.push(`<path class="gb-angle gb-ft-beta" d="M${r1(o[0] + rB)},${r1(o[1])}A${rB},${rB} 0 0 1 ${r1(ex)},${r1(ey)}" fill="none" stroke="${P.muted}" stroke-width="0.9"/>`);
    soft.push([o[0] + rB, o[1], ex, ey]);
    const lb = rich(`β = ${plainText(beta)}°`);
    const ma = (beta / 2) * DEG;
    const bc = [];
    for (const rr of [rB + 5, rB + 14]) bc.push(cand(o[0] + rr * Math.cos(ma), o[1] + rr * Math.sin(ma) + fsS * 0.35, lb.plain, fsS, 'start', rr * 0.2));
    bc.push(cand(o[0] + reach + 3, o[1] + fsS * 0.35, lb.plain, fsS, 'start', 12), cand(o[0] + rB, o[1] - 5, lb.plain, fsS, 'start', 16));
    if (!put(pick(bc, 40), lb.svg, { size: fsS, color: P.ink, cls: 'gb-angle-text gb-ft-beta-text' })) inKey.beta = lb;
  }
  if (alpha > 0.05) {
    const o = [X(0), Y(ys(0))];
    const rA = narrow ? 18 : 24;
    const reach = rA + 8;
    mid.push(lineSvg('gb-angle gb-ft-alpha', o[0] - 2, o[1], o[0] - reach, o[1], P.muted, { width: 0.9, dash: '3 3' }));
    mid.push(lineSvg('gb-angle gb-ft-alpha', o[0] - 2 * cA, o[1] + 2 * sA, o[0] - reach * cA, o[1] + reach * sA, P.muted, { width: 0.9, dash: '3 3' }));
    soft.push([o[0] - 2, o[1], o[0] - reach, o[1]], [o[0], o[1], o[0] - reach * cA, o[1] + reach * sA]);
    const ex = o[0] - rA * cA;
    const ey = o[1] + rA * sA;
    mid.push(`<path class="gb-angle gb-ft-alpha" d="M${r1(o[0] - rA)},${r1(o[1])}A${rA},${rA} 0 0 0 ${r1(ex)},${r1(ey)}" fill="none" stroke="${P.muted}" stroke-width="0.9"/>`);
    const la = rich(`α = ${plainText(alpha)}°`);
    const ac = [
      cand(o[0] - reach - 3, o[1] + fsS * 0.35, la.plain, fsS, 'end', 0),
      cand(o[0] - reach - 3, o[1] + reach * sA + fsS * 0.6, la.plain, fsS, 'end', 3),
      cand(o[0] - reach - 3, o[1] - 4, la.plain, fsS, 'end', 6),
      cand(o[0] - rA, o[1] + reach * sA + fsS + 3, la.plain, fsS, 'middle', 9),
    ];
    if (!put(pick(ac, 40), la.svg, { size: fsS, color: P.ink, cls: 'gb-angle-text gb-ft-alpha-text' })) inKey.alpha = la;
  }
  // Sohldruck: Werte an den Rändern der Figur, sonst in der Legende
  if (presInfo) {
    const { A, B, C, D } = presInfo;
    const items = [];
    if (presFig.kind === 'uniform') items.push({ text: rich(`σ = ${fx(presFig.sR)}`), side: 'right' });
    else {
      items.push({ text: rich(`σ₁ = ${fx(presFig.s1)}`), side: 'right' });
      if (presFig.kind === 'trapez') items.push({ text: rich(`σ₂ = ${fx(presFig.s2)}`), side: 'left' });
    }
    const failed = [];
    for (const it of items) {
      const c = [];
      if (it.side === 'right') {
        const yMid = (B[1] + C[1]) / 2 + fsS * 0.35;
        c.push(cand(B[0] + 5, yMid, it.text.plain, fsS, 'start', 0, 600));
        c.push(cand(C[0] - 3, C[1] + fsS + 2, it.text.plain, fsS, 'end', 6, 600));
        c.push(cand(B[0] - 4, Math.max(B[1] + fsS + 2, yMid), it.text.plain, fsS, 'end', 12, 600));
        c.push(cand(C[0] + 5, C[1] + fsS * 0.6, it.text.plain, fsS, 'start', 16, 600));
      } else {
        const yMid = (A[1] + D[1]) / 2 + fsS * 0.35;
        c.push(cand(A[0] - 5, yMid, it.text.plain, fsS, 'end', 0, 600));
        c.push(cand(D[0] + 3, D[1] + fsS + 2, it.text.plain, fsS, 'start', 6, 600));
        c.push(cand(A[0] + 4, Math.max(A[1] + fsS + 2, yMid), it.text.plain, fsS, 'start', 12, 600));
        c.push(cand(D[0] - 5, D[1] + fsS * 0.6, it.text.plain, fsS, 'end', 16, 600));
      }
      if (!put(pick(c, 30), it.text.svg, { size: fsS, color: P.result, cls: 'gb-ft-pressure-text', weight: 600 })) failed.push(it.text.plain);
    }
    if (presFig.kind === 'gap') {
      const gapText = L('klaffende Fuge', 'gaping joint');
      const x0g = X(0);
      const x1g = X(presFig.xa);
      const yg = Math.max(Y(ys(0)), Y(ys(presFig.xa))) + fsS + 3;
      const gc = [cand((x0g + x1g) / 2, yg, gapText, fsS - 0.5, 'middle', 0), cand(x0g - 4, yg, gapText, fsS - 0.5, 'end', 6)];
      if (x1g - x0g > 6) {
        parts.push(lineSvg('gb-ft-gap', x0g, Y(ys(0)) + 2.5, x1g, Y(ys(presFig.xa)) + 2.5, P.active, { width: 1.4, dash: '2 2' }));
      }
      if (!put(pick(gc, 30), esc(gapText), { size: fsS - 0.5, color: P.active, cls: 'gb-ft-gap-text' })) failed.push(gapText);
    }
    if (failed.length) inKey.sigma = rich(failed.join(' · '));
  }
  if (pres && pres.biaxialOut) notes.push(L('Sohldruck zweiachsig ausserhalb des Kerns: grösste Eckpressung nicht gerechnet', 'biaxial base pressure outside the kern: largest corner pressure not computed'));
  if (pres && pres.lOut) notes.push(L('Sohldruck: klaffende Fuge in Richtung l, quer zum Schnitt – Werte in der Ergebniskarte', 'base pressure: gaping joint in direction l, across the section – values in the results card'));
  if (presFig && presFig.mid) notes.push(L('Sohldruck im Schnitt durch die Mitte; mit e_{l} stehen die Eckwerte in der Ergebniskarte', 'base pressure in the section through the centre; with e_{l} the corner values are in the results card'));

  // Wasser: Zeichen ▽ und Name
  if (water) {
    const name = L('GWS', 'GWL');
    if (waterSegs.length) {
      const cands = [];
      let rank = 0;
      for (const pts of waterRuns) {
        const x0 = pts[0][0];
        const x1 = pts[pts.length - 1][0];
        for (let xg = x1 - 12; xg >= x0 + 10; xg -= 12) {
          const yg = pts[0][1];
          const mark = { x0: xg - 7, y0: yg - 9, x1: xg + 7, y1: yg + 1 };
          for (const right2 of [true, false]) {
            const tt = right2 ? cand(xg + 9, yg - 6, name, fsS, 'start', 0, 600) : cand(xg - 9, yg - 6, name, fsS, 'end', 0, 600);
            cands.push({ ...tt, xg, yg, mark, rank: rank++ * 0.5 + (right2 ? 0 : 3) });
          }
        }
      }
      const dry = hard.filter((seg) => !waterSegs.includes(seg));
      const markBox = (c) => ({ x0: c.mark.x0, y0: c.mark.y0, x1: c.mark.x1, y1: c.yg + 8 });
      const markFree = (c) => placer.cost(markBox(c)) === 0 && hitCount(dry, c.mark) === 0;
      const textFree = (c) => placer.cost(c.box) === 0 && hitCount(hard, c.box) === 0 && inSection(c.box);
      const score = (c) => (markFree(c) ? 0 : 2e6) + (textFree(c) ? 0 : 1e6) + (hitCount(soft, c.box) + hitCount(soft, c.mark)) * 20 + c.rank;
      const best = cands.reduce((a, c) => (!a || score(c) < score(a) ? c : a), null);
      if (best && markFree(best)) {
        const { xg, yg } = best;
        marks.push(`<g class="gb-water-mark"><path d="M${r1(xg - 5)},${r1(yg - 8)}h10l-5,8z" fill="${tb ? P.paper : P.water}"${tb ? ` stroke="${P.water}" stroke-width="1.2" stroke-linejoin="round"` : ''}/>`
          + `<path d="M${r1(xg - 5)},${r1(yg + 3.5)}h10M${r1(xg - 3)},${r1(yg + 6.5)}h6" fill="none" stroke="${P.water}" stroke-width="1.1"/></g>`);
        const mb = markBox(best);
        placer.add(mb.x0, mb.y0, mb.x1, mb.y1);
        if (!textFree(best) || !put(best, esc(name), { size: fsS, color: P.water, cls: 'gb-water-text', weight: 600 })) inKey.water = rich(name);
      } else inKey.water = rich(name);
    } else if (!withWater || water.y < wy0) {
      notes.push(L(`GWS ${fixed(water.depth, 2)} m unter OK Gelände (unter dem Ausschnitt)`, `GWL ${fixed(water.depth, 2)} m below ground level (below the view)`));
    } else if (water.y >= t - 1e-9) {
      notes.push(L('GWS auf OK Gelände', 'GWL at ground level'));
    }
  }

  // ------------------------------------------------------------ Draufsicht (Rechteck)
  const belowFlow = { x: secLeft, y: yBotSec + 8, rowH: 0, bottom: 0, used: false };
  // Spalte rechts (Draufsicht, Legende) im breiten Bild: reicht sie tiefer als der Schnitt, endet die Zeile unter dem
  // Schnitt vor ihr (Prüfrunde 10.12.2026: Hinweis lief bei 640–700 px in die Legende)
  let sideCol = null;
  const rightAt = (y) => (sideCol && y < sideCol.y1 + 4 ? sideCol.x0 - 12 : width - padX);
  const reserveBelow = (w, h) => {
    if (belowFlow.x === secLeft && sideCol && secLeft + w > rightAt(belowFlow.y)) belowFlow.y = Math.max(belowFlow.y, sideCol.y1 + 8);
    if (belowFlow.x > secLeft && belowFlow.x + w > rightAt(belowFlow.y)) {
      belowFlow.y += belowFlow.rowH + 8;
      belowFlow.x = secLeft;
      belowFlow.rowH = 0;
    }
    const box = { x0: belowFlow.x, y0: belowFlow.y, x1: belowFlow.x + w, y1: belowFlow.y + h };
    belowFlow.x += w + 16;
    belowFlow.rowH = Math.max(belowFlow.rowH, h);
    belowFlow.bottom = Math.max(belowFlow.bottom, box.y1);
    belowFlow.used = true;
    return box;
  };
  const planParts = [];
  let planBox = null;
  const plan = !strip ? (() => {
    const showBE = showEff;
    const showLE = results && el > 1e-9 && l - 2 * el > 1e-9;
    const ratio = l / b;
    const ratioDraw = Math.min(ratio, 3);
    const broken = ratio > 3 + 1e-9;
    const mL = 24;
    const mR = showLE ? 24 : 8;
    const mT = fsS + 8 + (showBE ? 25 : 6); // Titel, darunter das Mass b′ mit Abstand zum Titel
    const mB = 30;
    const size = (maxW, maxH) => {
      const sp = Math.min((maxW - mL - mR) / b, (maxH - mT - mB) / (ratioDraw * b), 170 / b, 190 / (ratioDraw * b));
      const wR = b * sp;
      const hR = ratioDraw * b * sp;
      return { sp, wR, hR, w: Math.ceil(mL + wR + mR), h: Math.ceil(mT + hR + mB) };
    };
    const draw = (x0, y0, dim) => {
      const { wR, hR } = dim;
      const rx0 = x0 + mL;
      const ry1 = y0 + mT + hR; // Unterkante
      const PX = (u) => rx0 + (u / b) * wR; // u in Richtung b
      const PY = (v) => ry1 - (v / l) * hR; // v in Richtung l (Anteil der Seite)
      const out = [];
      out.push(textSvg(x0, y0 + fsS, esc(L('Draufsicht', 'Plan view')), { size: fsS, color: P.muted, cls: 'gb-ft-plan-title', weight: 600 }));
      placer.add(x0 - 1, y0, x0 + textWidth(L('Draufsicht', 'Plan view'), fsS, 600) + 2, y0 + fsS + 4);
      const rect = [[PX(0), PY(0)], [PX(b), PY(0)], [PX(b), PY(l)], [PX(0), PY(l)]];
      out.push(polySvg('gb-concrete gb-ft-plan', rect, { fill: P.concrete, stroke: P.concreteLine, width: tb ? S.line : LINE_WEIGHTS.edge }));
      if (results && bEff > 1e-9 && l - 2 * el > 1e-9) {
        const eff = [[PX(2 * eb), PY(2 * el)], [PX(b), PY(2 * el)], [PX(b), PY(l)], [PX(2 * eb), PY(l)]];
        out.push(polySvg('gb-ft-plan-eff', eff, { fill: P.result, opacity: 0.2, stroke: P.result, width: 1.2, dash: '4 2' }));
      }
      // Achsen
      out.push(lineSvg('gb-ft-plan-axis', PX(b / 2), PY(0) + 5, PX(b / 2), PY(l) - 5, P.muted, { width: 0.7, dash: '6 2 1.5 2' }));
      out.push(lineSvg('gb-ft-plan-axis', PX(0) - 5, PY(l / 2), PX(b) + 5, PY(l / 2), P.muted, { width: 0.7, dash: '6 2 1.5 2' }));
      if (broken) {
        const yb2 = PY(l / 2);
        const zig = `M${r1(PX(0) - 4)},${r1(yb2)}H${r1(PX(b / 2) - 5)}l2.5,-5l5,10l2.5,-5H${r1(PX(b) + 4)}`;
        out.push(`<path class="gb-ft-plan-break" d="${zig}" fill="none" stroke="${P.paper}" stroke-width="5"/>`);
        out.push(`<path class="gb-ft-plan-break" d="${zig}" fill="none" stroke="${P.ink}" stroke-width="0.9"/>`);
      }
      // Lastpunkt ⊗ (Last in die Bildebene)
      if (hasV) {
        const lx = PX(b / 2 + eb);
        const ly = PY(l / 2 + el);
        out.push(`<g class="gb-ft-plan-load"><circle cx="${r1(lx)}" cy="${r1(ly)}" r="4.4" fill="${P.paper}" stroke="${P.load}" stroke-width="1.4"/>`
          + `<path d="M${r1(lx - 3)},${r1(ly - 3)}l6,6M${r1(lx - 3)},${r1(ly + 3)}l6,-6" fill="none" stroke="${P.load}" stroke-width="1.2"/></g>`);
      }
      // kennzeichnender Punkt K
      if (settle) {
        const kp = num(settle.kPoint, 0.13);
        const kx = PX(kp * b);
        const ky = PY(kp * l);
        out.push(`<circle class="gb-ft-plan-k" cx="${r1(kx)}" cy="${r1(ky)}" r="2.6" fill="${P.ink}"/>`);
        // K nicht auf die Kanten der reduzierten Fläche, die Achsen oder die Bruchlinie setzen
        const wK = textWidth('K', fsS, 700);
        const avoid = [
          [PX(2 * eb), PY(2 * el), PX(b), PY(2 * el)], [PX(2 * eb), PY(2 * el), PX(2 * eb), PY(l)],
          [PX(b / 2), PY(0), PX(b / 2), PY(l)], [PX(0), PY(l / 2), PX(b), PY(l / 2)],
          ...segsOf([...rect, rect[0]]),
        ];
        const kCands = [[kx + 4, ky - 3, 'start'], [kx + 4, ky + fsS * 0.82 + 2, 'start'], [kx - 4, ky - 3, 'end'], [kx - 4, ky + fsS * 0.82 + 2, 'end']];
        const kHits = (c) => avoid.filter((s) => segmentHitsBox(s, textBox(c[0], c[1], wK, fsS, c[2], 1))).length;
        const kAt = kCands.reduce((best, c) => (kHits(c) < kHits(best) ? c : best), kCands[0]);
        out.push(textSvg(kAt[0], kAt[1], italic('K'), { size: fsS, color: P.ink, cls: 'gb-ft-plan-k-text', weight: 700, halo: !PLATE, anchor: kAt[2] }));
        const kb = textBox(kAt[0], kAt[1], wK, fsS, kAt[2], 1);
        placer.add(kb.x0, kb.y0, kb.x1, kb.y1);
      }
      // Masse: b unten, l links, b′ oben, l′ rechts
      const hD = (xa, xb, yy, text, color, extFrom) => {
        out.push(dimLine(xa - DIM_STYLE.lineOver, yy, xb + DIM_STYLE.lineOver, yy, color ? { color } : {}));
        for (const px of [xa, xb]) {
          out.push(extLine(px, extFrom, px, yy + (yy > extFrom ? DIM_STYLE.extOver : -DIM_STYLE.extOver)));
          out.push(dimSlash(px, yy, false, color ? { color } : {}));
        }
        const tt = rich(text);
        const wt = color ? 600 : 0;
        const w = textWidth(tt.plain, fsS, wt);
        const above = yy - DIM_STYLE.textGap;
        // passt die Zahl nicht zwischen die Hilfslinien: zuerst links daneben (über dem nicht wirksamen Streifen 2e_b),
        // sonst rechts – nie über den Bildrand (Prüfrunde 10.12.2026: „b′“ halb abgeschnitten bzw. in der Legende)
        const xLeft = xa - DIM_STYLE.lineOver - 3 - w / 2;
        const xRight = xb + DIM_STYLE.lineOver + 3 + w / 2;
        const boxAt = (xc) => ({ x0: xc - w / 2 - 1.5, y0: above - fsS * 0.82 - 1.5, x1: xc + w / 2 + 1.5, y1: yy + 4 });
        const costAt = (xc) => 1000 * (Math.max(0, x0 + 1 - (xc - w / 2)) + Math.max(0, xc + w / 2 - (x0 + dim.w - 1))) + placer.cost(boxAt(xc));
        // etwas breiter als die Masslinie: mittig, solange das in der Draufsicht frei ist (ragt nur wenig über)
        const xMid = (xa + xb) / 2;
        const x = w + 6 <= xb - xa || costAt(xMid) === 0 ? xMid : [xLeft, xRight, xMid].reduce((p, c) => (costAt(c) < costAt(p) ? c : p));
        out.push(textSvg(x, above, tt.svg, { size: fsS, color: color || DIM_STYLE.text, cls: 'dim-text', anchor: 'middle', weight: wt }));
        placer.add(x - w / 2 - 1.5, above - fsS * 0.82 - 1.5, x + w / 2 + 1.5, yy + 4);
      };
      const vD = (xx, ya, yb, text, color, extFrom, leftSide) => {
        out.push(dimLine(xx, ya - DIM_STYLE.lineOver, xx, yb + DIM_STYLE.lineOver, color ? { color } : {}));
        for (const py of [ya, yb]) {
          out.push(extLine(extFrom, py, xx + (leftSide ? -DIM_STYLE.extOver : DIM_STYLE.extOver), py));
          out.push(dimSlash(xx, py, true, color ? { color } : {}));
        }
        const tt = rich(text);
        const wt = color ? 600 : 0;
        const w = textWidth(tt.plain, fsS, wt);
        const tx = leftSide ? xx - DIM_STYLE.textGap : xx + DIM_STYLE.textGap + fsS * 0.82;
        // passt die Zahl nicht: zuerst darunter (über dem nicht wirksamen Streifen 2e_l), sonst darüber – im Bild
        const yBelow = yb + DIM_STYLE.lineOver + 3 + w / 2;
        const yAbove = ya - DIM_STYLE.lineOver - 3 - w / 2;
        // unten bis knapp über die Zahl des Masses b (sie kann rechts über die Draufsicht hinausragen)
        const boxAt = (yc) => ({ x0: tx - fsS * 0.82 - 1.5, y0: yc - w / 2 - 1.5, x1: tx + fsS * 0.24 + 1.5, y1: yc + w / 2 + 1.5 });
        const costAt = (yc) => 1000 * (Math.max(0, yc + w / 2 - (y0 + dim.h - 1)) + Math.max(0, y0 + 1 - (yc - w / 2))) + placer.cost(boxAt(yc));
        const yMid = (ya + yb) / 2;
        const ym = w + 6 <= yb - ya || costAt(yMid) === 0 ? yMid : [yBelow, yAbove, yMid].reduce((p, c) => (costAt(c) < costAt(p) ? c : p));
        out.push(textSvg(tx, ym, tt.svg, { size: fsS, color: color || DIM_STYLE.text, cls: 'dim-text', anchor: 'middle', weight: wt, rot: -90 }));
        placer.add(tx - fsS * 0.82 - 1.5, ym - w / 2 - 1.5, tx + fsS * 0.24 + 1.5, ym + w / 2 + 1.5);
      };
      // Rechteck zuerst als belegt; dann b′ und l′, danach b und l – jede Zahl sucht den freien Platz (Prüfrunde 10.12.2026)
      placer.add(rx0 - 2, PY(l) - 2, PX(b) + 2, PY(0) + 2);
      if (showBE) hD(PX(2 * eb), PX(b), PY(l) - 12, `b′ = ${fixed(bEff, 2)}`, P.result, PY(l) - 3);
      if (showLE) vD(PX(b) + 13, PY(l), PY(2 * el), `l′ = ${fixed(l - 2 * el, 2)}`, P.result, PX(b) + 3, false);
      hD(PX(0), PX(b), ry1 + 20, `b = ${fixed(b, 2)}`, null, ry1 + 3);
      vD(rx0 - 13, PY(l), PY(0), `l = ${fixed(l, 2)}`, null, rx0 - 3, true);
      planParts.push(`<g class="gb-ft-plan-view">${out.join('')}</g>`);
      planBox = { x0, y0, x1: x0 + dim.w, y1: y0 + dim.h };
    };
    return { size, draw };
  })() : null;

  // ------------------------------------------------------------ Legende
  let legendInfo = null;
  let legendSvg = '';
  const legendLines = () => {
    const lines = [];
    const atMax = results && !hasV && ft.maxLoad && ft.loads && fin(ft.loads.at);
    if (sigmaF !== null) lines.push({ key: mechM ? 'mech' : '', label: rich(`σ_{f} = ${fx(sigmaF)} kN/m²`), color: P.ink, weight: 400 });
    if (Rd !== null) lines.push({ key: '', label: rich(`R_{N,d} = ${fx(Rd)} ${unitF}`), color: P.ink, weight: 400, tail: atMax ? L(' · Höchstlast', ' · max. load') : '' });
    if (verdict) {
      lines.push({ key: '', label: rich(`E_{N,d} = ${fx(verdict.E)} ${unitF}`), color: P.ink, weight: 400 });
      // grün nur, wenn der Nachweis gilt: nicht bei klaffender Fuge über die halbe Sohle, Gleiten oder β ≥ φ_d
      const valid = verdict.ok && !(ft.pressure && ft.pressure.halfOk === false) && !(ft.sliding && ft.sliding.ok === false) && ft.slopeValid !== false;
      const tone = valid ? P.result : P.active;
      lines.push({ key: '', label: rich(`η = ${fx(verdict.eta)}`), color: tone, weight: 700, tail: verdict.ok ? ' ≤ 1' : ' > 1', tailColor: tone });
    }
    if (slides) lines.push({ key: '', label: rich(L('Gleiten: H_{d} > A′·c_{d}', 'sliding: H_{d} > A′·c_{d}')), color: P.active, weight: 600 });
    if (settle) lines.push({ key: '', label: rich(`s = ${fx(settle.sCm)} cm`), color: P.ink, weight: 400 });
    if (inKey.sigma) lines.push({ key: 'pressure', label: inKey.sigma, color: P.result, weight: 600 });
    if (inKey.V) lines.push({ key: '', label: inKey.V, color: P.load, weight: 600 });
    for (const [k, color] of [['delta', P.ink], ['beta', P.ink], ['alpha', P.ink], ['q', P.load], ['water', P.water]]) {
      if (inKey[k]) lines.push({ key: k === 'water' ? 'water' : '', label: inKey[k], color, weight: k === 'water' || k === 'q' ? 600 : 400 });
    }
    return lines;
  };
  const legendSize = (lines) => {
    const pad = 6;
    const anyKey = lines.some((x) => x.key);
    const keyW = anyKey ? 16 : 0;
    const lineH = fsS + 6;
    const textW = Math.max(...lines.map((x) => textWidth(x.label.plain, fsS, x.weight) + (x.tail ? textWidth(x.tail, fsS) : 0)));
    return { pad, keyW, lineH, w: Math.ceil(pad + keyW + (anyKey ? 6 : 0) + textW + pad), h: Math.ceil(pad + lines.length * lineH) };
  };
  const drawLegend = (lines, box, dim, below) => {
    const { pad, keyW, lineH, w, h } = dim;
    const out = [`<rect class="gb-ft-legend-box" x="${r1(box.x0)}" y="${r1(box.y0)}" width="${w}" height="${h}" rx="3" fill="${P.paper}" fill-opacity="${tb || PLATE ? 1 : 0.94}" stroke="${P.guide}" stroke-width="1"/>`];
    lines.forEach((x, i) => {
      const yy = box.y0 + pad + i * lineH + fsS * 0.82;
      const ky = yy - fsS * 0.32;
      const kx = box.x0 + pad;
      if (x.key === 'mech') out.push(`<path class="gb-ft-key" d="M${r1(kx)},${r1(ky - 4)}Q${r1(kx + keyW / 2)},${r1(ky + 5)} ${r1(kx + keyW)},${r1(ky - 4)}" fill="none" stroke="${P.active}" stroke-width="1.6" stroke-dasharray="4 2.5"/>`);
      if (x.key === 'pressure') out.push(polySvg('gb-ft-key', [[kx, ky - 4], [kx + keyW, ky - 4], [kx + keyW, ky + 4], [kx, ky]], { fill: P.result, opacity: 0.25, stroke: P.result, width: 1 }));
      if (x.key === 'water') {
        const xw = kx + keyW / 2;
        out.push(`<path class="gb-ft-key" d="M${r1(xw - 5)},${r1(ky - 5)}h10l-5,8z" fill="${tb ? P.paper : P.water}"${tb ? ` stroke="${P.water}" stroke-width="1.2" stroke-linejoin="round"` : ''}/>`);
      }
      const content = x.label.svg + (x.tail ? `<tspan font-weight="${x.tailColor ? 700 : 400}" fill="${x.tailColor || P.muted}">${esc(x.tail)}</tspan>` : '');
      out.push(textSvg(kx + keyW + (keyW ? 6 : 0), yy, content, { size: fsS, color: x.color, cls: 'gb-ft-legend-text', weight: x.weight }));
    });
    legendSvg = `<g class="gb-ft-legend">${out.join('')}</g>`;
    legendInfo = { x0: box.x0, y0: box.y0, x1: box.x0 + w, y1: box.y0 + h, below };
  };

  const lines = legendLines();
  const legDim = lines.length ? legendSize(lines) : null;
  if (sideMode) {
    // Spalte rechts: Draufsicht oben, Legende darunter
    const cx = width - padX - colW;
    let cy = topPad;
    if (plan) {
      const dim = plan.size(colW, Math.max(150, Math.min(260, (yBotSec - topPad) * 0.62)));
      plan.draw(cx, cy, dim);
      cy += dim.h + 12;
      sideCol = { x0: cx, y1: cy - 12 };
    }
    if (legDim) {
      if (legDim.w <= colW) {
        const box = { x0: cx, y0: cy };
        drawLegend(lines, box, legDim, false);
        placer.add(box.x0, box.y0, box.x0 + legDim.w, box.y0 + legDim.h);
        cy += legDim.h;
        sideCol = { x0: cx, y1: cy };
      } else drawLegend(lines, reserveBelow(legDim.w, legDim.h), legDim, true);
    }
    heightCore = Math.max(heightCore, Math.round(cy + 4 + footRoom));
  } else {
    if (plan) {
      const dim = plan.size(Math.min(width - 2 * padX, 240), narrow ? 210 : 240);
      const box = reserveBelow(dim.w, dim.h);
      plan.draw(box.x0, box.y0, dim);
    }
    if (legDim) {
      let box = null;
      if (strip) {
        // Streifen: ruhiger Platz in der Skizze (Luft oben, Boden unten), sonst unter dem Schnitt
        const { w, h } = legDim;
        const at = (x0, y0, rank) => ({ x0, y0, rank, box: { x0, y0, x1: x0 + w, y1: y0 + h } });
        const cands = [];
        for (const y0 of [topPad - 2, topPad + 14]) cands.push(at(secRight - w - 2, y0, 0), at(secLeft + 2, y0, 4));
        cands.push(at(secRight - w - 2, yBotSec - h - 4, 10), at(secLeft + 2, yBotSec - h - 4, 14));
        for (let y0 = yBotSec - h - 40; y0 > Y(soleLow) + 20; y0 -= 30) cands.push(at(secRight - w - 2, y0, 20 + (yBotSec - y0) / 10));
        const spot = pick(cands, 400);
        if (spot && spot.cost < 300) box = spot.box;
      }
      if (box) {
        drawLegend(lines, box, legDim, false);
        placer.add(box.x0, box.y0, box.x1, box.y1);
      } else {
        const b2 = reserveBelow(legDim.w, legDim.h);
        drawLegend(lines, b2, legDim, true);
      }
    }
  }

  // ------------------------------------------------------------ Schichtbeschriftung (γ, φ, c, M_E)
  const layerParts = (x) => {
    const out = [`γ = ${plainText(x.gamma)}`, `φ = ${plainText(x.phi)}°`];
    if (fin(x.c) && x.c > 0) out.push(`c = ${plainText(x.c)}`);
    if (withME && fin(x.ME) && x.ME > 0) out.push(`M_{E} = ${plainText(x.ME)}`);
    return out;
  };
  const busyX0 = X(Math.min(0, Sx)) - 4;
  const busyX1 = mechRuns.length ? Math.max(...mechRuns.flat().map((p) => p[0])) + 4 : X(b) + 4;
  // unter Bruchkörper und Masszeilen ist der Boden wieder ruhig: Dort darf die einzeilige Fassung stehen
  const busyY1 = Math.max(rowYOf('b') + 8, ...mechRuns.flat().map((p) => p[1])) + 4;
  const busyY0 = Math.min(Y(0), ...mechRuns.flat().map((p) => p[1])) - 3; // rechts des Fundaments über der Sohle ebenso
  const layersBelow = [];
  for (const band of bands) {
    const x = band.layer;
    const lp = layerParts(x);
    const forms = [
      { lines: [`${x.nr}: ${lp.join(' · ')}`], size: fs, rank: 0 },
      { lines: [`${x.nr}: ${lp.slice(0, 2).join(' · ')}`, ...(lp.length > 2 ? [lp.slice(2).join(' · ')] : [])], size: fsS, rank: 8 },
      { lines: [`${x.nr}: ${lp[0]}`, ...lp.slice(1)], size: fsS, rank: 14 },
    ];
    const yLow = Math.min(Y(band.yB) - 3, yBotSec - 3);
    const cands = [];
    const xMinB = Math.max(secLeft + 3, Math.min(...band.polys.flatMap((p) => p.map((q) => X(q[0]))))) + 3;
    const xMaxB = Math.min(secRight - 3, Math.max(...band.polys.flatMap((p) => p.map((q) => X(q[0]))))) - 3;
    for (const form of forms) {
      const rl = form.lines.map(rich);
      const w = Math.max(...rl.map((r) => textWidth(r.plain, form.size)));
      const hBlock = form.lines.length * (form.size + 2.5);
      for (let xr = xMaxB, k = 0; xr - w >= xMinB - 0.5; xr -= 22, k++) {
        const xl = xr - w;
        let gMin = Math.min(gY(Wx(xl)), gY(Wx(xr)));
        if (Wx(xl) < b && Wx(xr) > b) gMin = Math.min(gMin, t);
        const yA = Y(Math.min(gMin, band.yT)) + 4;
        const room = yLow - yA;
        if (hBlock > room) continue;
        [0.5, 0.3, 0.7, 0.12, 0.88].forEach((frac, fi) => {
          const y0 = yA + (room - hBlock) * frac;
          const clean = xl > busyX1 || xr < busyX0 || y0 > busyY1 || (xl > X(b) + 6 && y0 + hBlock < busyY0) ? 0 : 40;
          cands.push({ form, rl, x: xr, y0, box: { x0: xl - 2, y0, x1: xr + 2, y1: y0 + hBlock }, rank: form.rank + clean + k * 1.2 + fi * 2 });
        });
      }
    }
    const spot = pick(cands, 25);
    if (!spot || placer.cost(spot.box) > 0 || hitCount(hard, spot.box) > 0 || !inSection(spot.box)) {
      layersBelow.push({ layer: x, parts: lp });
      continue;
    }
    placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
    const crossing = hitCount(soft, spot.box) + hitCount(hard, spot.box) > 0;
    labels.push(plateSvg({ x0: spot.box.x0 - 2, y0: spot.box.y0 - 1.5, x1: spot.box.x1 + 2, y1: spot.box.y1 + 0.5 }, crossing || PLATE ? Math.max(PLATE_OP, 0.94) : tb ? S.plate || 0.86 : 0.6));
    spot.rl.forEach((r, i) => {
      labels.push(textSvg(spot.x, spot.y0 + (i + 1) * (spot.form.size + 2.5) - 3, r.svg, { size: spot.form.size, color: P.layerInk, cls: 'gb-in', anchor: 'end' }));
    });
  }
  if (layersBelow.length) {
    const sw = 14;
    const lineH = fsS + 5;
    const rowsL = [];
    for (const { layer, parts: lp } of layersBelow) {
      const one = rich(`${layer.nr}: ${lp.join(' · ')}`);
      const fit = sw + 6 + textWidth(one.plain, fsS) <= width - 2 * padX - (secLeft - padX);
      (fit ? [one] : [rich(`${layer.nr}: ${lp[0]}`), ...lp.slice(1).map(rich)]).forEach((r, i) => rowsL.push({ layer: i ? null : layer, r }));
    }
    const w = Math.ceil(sw + 6 + Math.max(...rowsL.map((x) => textWidth(x.r.plain, fsS))));
    const box = reserveBelow(w, rowsL.length * lineH);
    const out = [];
    rowsL.forEach((x, i) => {
      const yy = box.y0 + i * lineH + fsS * 0.82 + 1;
      if (x.layer) {
        const yq = yy - fsS * 0.78;
        const rect = [[box.x0, yq], [box.x0 + sw, yq], [box.x0 + sw, yq + 9], [box.x0, yq + 9]];
        out.push(...soilFill(rect, x.layer));
        out.push(`<rect class="gb-sl-swatch" x="${r1(box.x0)}" y="${r1(yq)}" width="${sw}" height="9" fill="none" stroke="${P.layerLine}" stroke-width="0.7"/>`);
      }
      out.push(textSvg(box.x0 + sw + 6, yy, x.r.svg, { size: fsS, color: P.ink, cls: 'gb-ft-layer-text' }));
    });
    labels.push(`<g class="gb-ft-layers-below">${out.join('')}</g>`);
  }

  // ------------------------------------------------------------ Hinweise und Fusszeile
  // Hinweise: unten links im Schnitt, sonst unter dem Schnitt (zu lang: in Zeilen umbrochen)
  // Formelzeichen mit Index wie in den übrigen Beschriftungen („e_{l}“ → rich), gemessen wird die gesetzte Fassung
  const wrap = (text, maxW) => {
    const out = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(rich(next).plain, fsS) > maxW) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  notes.forEach((text, i) => {
    const yy = yBotSec - 6 - i * (fsS + 5);
    const note = rich(text);
    const spot = cand(secLeft + 4, yy, note.plain, fsS, 'start');
    if (placer.cost(spot.box) === 0 && hitCount(hard, spot.box) === 0 && spot.box.x1 <= secRight) put(spot, note.svg, { size: fsS, color: P.muted, cls: 'gb-ft-note' });
    else {
      const room = rightAt(belowFlow.y) - secLeft;
      const lines2 = wrap(text, room >= 160 ? room : width - padX - secLeft).map(rich);
      const box = reserveBelow(Math.ceil(Math.max(...lines2.map((x) => textWidth(x.plain, fsS)))), lines2.length * (fsS + 4) - 1);
      lines2.forEach((x, k) => labels.push(textSvg(box.x0, box.y0 + k * (fsS + 4) + fsS * 0.82 + 1, x.svg, { size: fsS, color: P.muted, cls: 'gb-ft-note' })));
    }
  });
  let height = heightCore;
  if (belowFlow.used) {
    const besideFoot = belowFlow.x - 16 + 16 + footW < width - padX && belowFlow.y + belowFlow.rowH >= belowFlow.bottom - 1;
    height = Math.max(heightCore, Math.round(belowFlow.bottom + 6 + (besideFoot ? fsS : footRoom)));
  }
  height = Math.round(Math.max(height, heightCore) + footExtra);
  footTexts.forEach((t, i) => labels.push(textSvg(width - padX, height - 6 - (footTexts.length - 1 - i) * (footPx + 2), t.svg, { size: fsS, color: P.muted, cls: 'gb-muted gb-foot', anchor: 'end' })));

  // ------------------------------------------------------------ zusammensetzen
  const classes = ['figure', 'gb-sketch', 'gb-footing', 'gb-mode-footing'];
  if (print) classes.push('print');
  if (cover) classes.push('gb-cover');
  if (narrow) classes.push('gb-narrow');
  // Draufsicht bzw. Legende unter dem Schnitt: das Bild darf wie die gestapelte Mauer höher als 62vh werden
  // (Prüfrunde 10.12.2026: am Handy auf 72–94 % verkleinert, Schrift bis 6.5 px)
  if (!sideMode && belowFlow.used) classes.push('gb-stacked');
  if (tb) classes.push('gb-textbook', `gb-style-${view.style}`);
  const paperBg = tb && S.bg ? `<rect class="gb-paper-bg" width="${width}" height="${height}" fill="${P.paper}"/>` : '';
  const defs = pats.size ? `<defs>${[...pats.values()].join('')}</defs>` : '';
  const svg = `<svg class="${classes.join(' ')}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${font}">`
    + `${defs}${paperBg}<g class="gb-soil">${under.join('')}</g>${body.length ? `<g class="gb-ft-body-tint">${body.join('')}</g>` : ''}`
    + `<g class="gb-parts">${mid.join('')}${parts.join('')}${marks.join('')}</g><g class="gb-dims">${dims.join('')}</g>`
    + `<g class="gb-labels">${labels.join('')}${planParts.join('')}${legendSvg}</g></svg>`;
  return {
    svg,
    frame: {
      width, height, scale: s, toX: X, toY: Y,
      window: { x0: wx0, x1: wx1, y0: wy0, y1: t + yTopPx / s },
      footing: { x0: X(0), x1: X(b), sole: Y(0), ground: Y(t) },
      load: vInfo ? { x: vInfo.head[0], y: vInfo.head[1] } : null,
      plan: planBox, legend: legendInfo, results, zsCut,
    },
  };
}

export function drawFootingFigure(model, ft, view) {
  const v = view && typeof view === 'object' ? view : {};
  const width = Math.round(clamp(num(v.width, 700), 240, 2400));
  if (!ft || typeof ft !== 'object' || !ft.dims || typeof ft.dims !== 'object') return { svg: '', frame: { width, height: 0, empty: true } };
  const inp = readInput(model, ft);
  if (!inp) return { svg: '', frame: { width, height: 0, empty: true } };
  try {
    const out = build(inp, ft, v, width);
    // ein ungültiger Wert im Bild: lieber kein Bild als ein kaputtes
    if (BAD.test(out.svg)) return { svg: '', frame: { ...out.frame, failed: true } };
    return out;
  } catch (error) {
    return { svg: '', frame: { width, height: 0, failed: true, error } };
  }
}
