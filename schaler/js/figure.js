// Schaler – Skizzen als SVG.
//   pressureFigure: Schnitt – Druckbild am senkrechten Träger, Gurte (Lager) mit Lagerkräften, Masse; bei der
//                   einhäuptigen Wand der Stützbock
//   frontFigure:    Ansicht der Schalung von aussen – Schalhaut, Träger, Gurte, Anker bzw. Stützböcke, vermasst
//   buoyancyFigure: Auftrieb – Querschnitt mit Auftrieb und Eigengewicht
// Zeichenstil (model.view.style): 'simple' = Farbflächen (Vorgabe); 'hatch' = „Schraffur“ wie bei Grundbauer:
// Beton mit 45°-Schraffur, Druckbild mit kräftigem Umriss und Schraffur senkrecht zur Wand, Schalhaut und Träger in
// Holz, Gurte als Doppel-U aus Stahl, Anker mit Platte und Mutter, Boden mit Erdkamm, Zahlen auf Schildern.
// Farben stehen als Attribut am Element (Export, Druck); Klassen sk-* passen sie im Dark Mode an (css/schaler.css).
// Muster stehen in <defs>; ihre IDs tragen eine Kennung je Skizze (zwei Skizzen auf einer Seite).
import { fixed, escapeHtml } from '../shared/format.js';
import { dimLine, dimSlash, extLine, DIM_STYLE } from '../shared/dimension.js';
import { L } from './i18n.js';
import { pressureAt } from './pressure.js';
import { COLUMN_TIE_CLEAR } from './formwork.js';

const C = {
  beam: '#1f2933',
  load: '#2563eb',
  loadFill: 'rgba(37, 99, 235, 0.13)',
  react: '#b91c1c',
  concrete: '#94a3b8',
  water: 'rgba(56, 152, 236, 0.22)',
  text: '#1f2933',
  muted: '#526071',
  brace: '#7c3aed',
  up: '#15803d',
};
// Farben des Stils „Schraffur“ (hell; dunkel in css/schaler.css)
const HC = {
  concrete: '#e4e7eb',
  concreteLine: '#4b5563',
  wood: '#ecd3a3',
  woodFace: '#f6ead0',
  woodLine: '#8a6a3a',
  steel: '#cbd5e1',
  steelLine: '#334155',
  paper: '#ffffff',
  ground: '#5c4708',
  water: '#1d6fb8',
};
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const r1 = (v) => Math.round(v * 10) / 10;
const f = (v, d = 2) => fixed(v, d);
// Text; Indizes als „F_A“ oder „F_res“ werden tiefgestellt (tspan)
const subTspan = (s) => escapeHtml(s).replace(/([A-Za-zσγ])_([A-Za-z0-9]+)/g, '$1<tspan dy="3" font-size="0.75em">$2</tspan><tspan dy="-3">​</tspan>');
const txt = (x, y, s, { anchor = 'start', size = 12, color = C.text, cls = 'sk-text', weight = '' } = {}) => `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}>${subTspan(s)}</text>`;
// geschätzte Breite eines Texts (für Schilder)
const textWidth = (s, size) => String(s).replace(/_/g, '').length * size * 0.56;
// Schild in Papierfarbe hinter einem Text (Stil „Schraffur“: Linien laufen sonst durch die Schrift)
function plate(x, y, s, size, anchor = 'start') {
  const w = textWidth(s, size) + 6;
  const x0 = anchor === 'end' ? x - w + 3 : anchor === 'middle' ? x - w / 2 : x - 3;
  return `<rect class="sk-paper" x="${r1(x0)}" y="${r1(y - size * 0.95)}" width="${r1(w)}" height="${r1(size * 1.3)}" rx="2" fill="${HC.paper}" fill-opacity="0.92"/>`;
}

// Pfeil von (x1, y1) nach (x2, y2) mit Spitze am Ende
function arrow(x1, y1, x2, y2, color, { width = 1.6, head = 7, cls = '' } = {}) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const hx1 = x2 - head * Math.cos(a - 0.4);
  const hy1 = y2 - head * Math.sin(a - 0.4);
  const hx2 = x2 - head * Math.cos(a + 0.4);
  const hy2 = y2 - head * Math.sin(a + 0.4);
  return `<g class="${cls}"><line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2 - 0.6 * head * Math.cos(a))}" y2="${r1(y2 - 0.6 * head * Math.sin(a))}" stroke="${color}" stroke-width="${width}"/><path d="M${r1(x2)},${r1(y2)} L${r1(hx1)},${r1(hy1)} L${r1(hx2)},${r1(hy2)} Z" fill="${color}"/></g>`;
}

// senkrechtes Mass zwischen y1 und y2 (Bildkoordinaten) bei x, Hilfslinien ab xFrom
function vDim(x, y1, y2, label, xFrom = null, { html = false } = {}) {
  let s = '';
  if (xFrom !== null) {
    const dir = Math.sign(x - xFrom) || 1;
    s += extLine(xFrom + dir * DIM_STYLE.gap, y1, x + dir * DIM_STYLE.extOver, y1);
    s += extLine(xFrom + dir * DIM_STYLE.gap, y2, x + dir * DIM_STYLE.extOver, y2);
  }
  s += dimLine(x, Math.min(y1, y2) - DIM_STYLE.lineOver, x, Math.max(y1, y2) + DIM_STYLE.lineOver);
  s += dimSlash(x, y1, true) + dimSlash(x, y2, true);
  const ym = (y1 + y2) / 2;
  s += `<text class="dim-text" x="${r1(x - DIM_STYLE.textGap)}" y="${r1(ym)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}" transform="rotate(-90 ${r1(x - DIM_STYLE.textGap)} ${r1(ym)})">${html ? label : escapeHtml(label)}</text>`;
  return s;
}

// Masszahl über einer waagrechten Masslinie
const hText = (x, y, label) => `<text class="dim-text" x="${r1(x)}" y="${r1(y - DIM_STYLE.textGap)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}">${escapeHtml(label)}</text>`;

// Muster je Skizze (IDs mit Kennung), Farben als Attribut
function patterns(prefix) {
  const defs = new Map();
  const use = (key, w, h, body, transform = '') => {
    const id = `${prefix}-${key}`;
    if (!defs.has(id)) defs.set(id, `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${transform ? ` patternTransform="${transform}"` : ''}>${body}</pattern>`);
    return `url(#${id})`;
  };
  const lines = (key, color, gap, width, angle, cls) => use(key, gap, gap, `<line class="${cls}" x1="-1" y1="${gap / 2}" x2="${gap + 1}" y2="${gap / 2}" stroke="${color}" stroke-width="${width}"/>`, angle ? `rotate(${angle})` : '');
  return {
    concrete: () => lines('beton', HC.concreteLine, 7, 0.7, 45, 'sk-hatch-concrete'),
    load: () => lines('druck', C.load, 5, 0.8, 0, 'sk-hatch-load'),
    grain: () => use('holz', 40, 7, `<line class="sk-hatch-wood" x1="0" y1="3.5" x2="26" y2="3.5" stroke="${HC.woodLine}" stroke-width="0.5" stroke-opacity="0.45"/>`),
    water: () => use('wasser', 64, 18, `<path class="sk-hatch-water" d="M4,4.5h13M38,13.5h10" fill="none" stroke="${HC.water}" stroke-width="0.8" stroke-opacity="0.55" stroke-linecap="round"/>`),
    svg: () => (defs.size ? `<defs>${[...defs.values()].join('')}</defs>` : ''),
  };
}

// Erdkamm: kurze Schrägstriche unter einer waagrechten Linie (Stil „Schraffur“)
function comb(x0, x1, y) {
  let d = '';
  for (let x = x0 + 4; x <= x1 - 4; x += 9) d += `M${r1(x)},${r1(y + 1)} l-5.5,5.5`;
  return `<path class="sk-comb" d="${d}" fill="none" stroke="${HC.ground}" stroke-width="0.9" stroke-opacity="0.75"/>`;
}

const svgOpen = (cls, W, H, label) => `<svg class="diagram sk ${cls}" viewBox="0 0 ${W} ${r1(H)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(label)}" font-family="${FONT}">`;

// ---------- Schalungsdruck: Schnitt ----------

export function pressureFigure(model, r, { style = model.view ? model.view.style : 'simple' } = {}) {
  const hatch = style === 'hatch';
  const P = patterns('sks');
  const single = model.system.kind === 'single';
  const liquid = model.pressure.method === 'liquid';
  // Stil „Schraffur“: links die Wand im Schnitt (Beton, Schalung, Gurte, Anker), daneben auf gleicher Höhe das
  // Druckbild am Träger mit den Lagerkräften – wie im Lehrbuch und bei Grundbauer; nichts deckt den Beton zu
  const OX = hatch ? 150 : 0;
  const W = (single ? 820 : 640) + OX;
  const Hpx = 360;
  const top = 34;
  const bottom = single ? 46 : 34;
  const total = Hpx + top + bottom;
  const scaleY = Hpx / r.top;
  const Y = (y) => top + (r.top - y) * scaleY;
  const XB = 330 + OX; // Träger im Druckbild (Schalhaut-Ebene)
  const sigmaMax = Math.max(...r.profile.map((p) => p.p), 1e-9);
  const scaleX = 190 / sigmaMax;
  const X = (p) => XB - p * scaleX;
  let s = '';
  let over = ''; // Beschriftungen über allem

  const surface = liquid ? r.pressure.level : r.H;
  const yS = Y(surface);
  const y0 = Y(0);
  const yT = Y(r.top);
  let xSecL = 0; // linker Rand des Wandschnitts (Stil „Schraffur“)
  if (hatch) {
    // Wand im Schnitt
    const plan = model.pressure.plan;
    const thick = plan.kind === 'column' ? plan.a : plan.d;
    const wc = Math.min(90, Math.max(46, (thick || 0.25) * scaleY)); // Beton gut sichtbar, auch bei dünnen Wänden
    const x0 = 62;
    const xc0 = x0 + 45; // linke Betonseite
    const xc1 = xc0 + wc; // rechte Betonseite
    xSecL = single ? xc0 - 12 : x0;
    const rect = (xa, xb, y, h, cls, fill, stroke, sw = 0.9) => `<rect class="${cls}" x="${r1(Math.min(xa, xb))}" y="${r1(y)}" width="${r1(Math.abs(xb - xa))}" height="${r1(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    // Beton bzw. Flüssigkeit
    s += rect(xc0, xc1, yS, y0 - yS, liquid ? 'sk-water' : 'sk-conc', liquid ? C.water : HC.concrete, 'none', 0);
    s += `<rect x="${r1(xc0)}" y="${r1(yS)}" width="${r1(wc)}" height="${r1(y0 - yS)}" fill="${liquid ? P.water() : P.concrete()}"/>`;
    s += `<line class="sk-surface" x1="${r1(xc0)}" y1="${r1(yS)}" x2="${r1(xc1)}" y2="${r1(yS)}" stroke="${C.muted}" stroke-width="1"/>`;
    const sxm = (xc0 + xc1) / 2;
    s += `<path class="sk-surface" d="M${r1(sxm - 6)},${r1(yS - 9)} L${r1(sxm + 6)},${r1(yS - 9)} L${r1(sxm)},${r1(yS - 1)} Z" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`;
    // Schalung je Seite: Schalhaut, Träger, Gurt (2 U), Ankerplatte und Mutter; dir = +1 rechts, −1 links
    const side = (face, dir, ties) => {
      let wood = '';
      wood += rect(face, face + dir * 5, yT, y0 - yT, 'sk-wood', HC.wood, HC.woodLine);
      wood += rect(face + dir * 5, face + dir * 22, yT, y0 - yT, 'sk-wood-face', HC.woodFace, HC.woodLine);
      wood += `<path class="sk-wood-line" d="M${r1(face + dir * 9)},${r1(yT)} V${r1(y0)} M${r1(face + dir * 18)},${r1(yT)} V${r1(y0)}" stroke="${HC.woodLine}" stroke-width="0.6"/>`;
      const steel = r.reactions.map((q) => {
        const y = Y(q.s);
        let h = rect(face + dir * 22, face + dir * 36, y - 8.5, 6, 'sk-steel', HC.steel, HC.steelLine, 1);
        h += rect(face + dir * 22, face + dir * 36, y + 2.5, 6, 'sk-steel', HC.steel, HC.steelLine, 1);
        if (ties) {
          h += rect(face + dir * 36, face + dir * 39, y - 10, 20, 'sk-steel', HC.steel, HC.steelLine, 1);
          h += rect(face + dir * 39, face + dir * 45, y - 5, 10, 'sk-steel-dark', HC.steelLine, HC.steelLine, 1);
        }
        return h;
      }).join('');
      return { wood, steel };
    };
    const right = side(xc1, 1, !single);
    const left = single ? null : side(xc0, -1, true);
    s += right.wood + (left ? left.wood : '');
    if (single) {
      // einhäuptig: Beton gegen Bestand (Erdkamm senkrecht)
      s += `<line class="sk-ground" x1="${r1(xc0)}" y1="${r1(yT)}" x2="${r1(xc0)}" y2="${r1(y0)}" stroke="${HC.ground}" stroke-width="1.4"/>`;
      let d = '';
      for (let y = yT + 4; y <= y0 - 4; y += 9) d += `M${r1(xc0 - 1)},${r1(y)} l-5.5,5.5`;
      s += `<path class="sk-comb" d="${d}" fill="none" stroke="${HC.ground}" stroke-width="0.9" stroke-opacity="0.75"/>`;
    } else {
      // Ankerstäbe durch die Wand
      for (const q of r.reactions) s += `<line class="sk-tie-rod" x1="${r1(xc0 - 42)}" y1="${r1(Y(q.s))}" x2="${r1(xc1 + 42)}" y2="${r1(Y(q.s))}" stroke="${C.react}" stroke-width="2"/>`;
    }
    s += right.steel + (left ? left.steel : '');
    // Höhenlinien vom Schnitt zum Druckbild (Spiegel und Gurte)
    const xw = xc1 + 47;
    for (const y of [surface, ...r.reactions.map((q) => q.s)]) {
      const xe = X(pressureAt(r.profile, y)) - 4;
      if (xe > xw + 6) s += `<line class="sk-level" x1="${r1(xw)}" y1="${r1(Y(y))}" x2="${r1(xe)}" y2="${r1(Y(y))}" stroke="${C.muted}" stroke-width="0.8" stroke-dasharray="2 3"/>`;
    }
  } else {
    s += `<rect class="${liquid ? 'sk-water' : 'sk-concrete'}" x="${r1(XB - 230)}" y="${r1(yS)}" width="230" height="${r1(y0 - yS)}" fill="${liquid ? C.water : 'rgba(148, 163, 184, 0.16)'}"/>`;
    const sx = XB - 215;
    s += `<path class="sk-surface" d="M${r1(sx - 6)},${r1(yS - 9)} L${r1(sx + 6)},${r1(yS - 9)} L${r1(sx)},${r1(yS - 1)} Z" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`;
  }

  // Druckbild
  const pts = r.profile.map((p) => `${r1(X(p.p))},${r1(Y(p.y))}`);
  const poly = `${r1(XB)},${r1(Y(r.profile[0].y))} ${pts.join(' ')} ${r1(XB)},${r1(Y(r.profile[r.profile.length - 1].y))}`;
  if (hatch) {
    s += `<polygon class="sk-paper" points="${poly}" fill="${HC.paper}"/>`;
    s += `<polygon class="sk-load-tint" points="${poly}" fill="${C.load}" fill-opacity="0.07"/>`;
    s += `<polygon class="sk-load-hatch" points="${poly}" fill="${P.load()}" stroke="${C.load}" stroke-width="1.5"/>`;
  } else {
    s += `<polygon class="sk-load-fill" points="${poly}" fill="${C.loadFill}" stroke="${C.load}" stroke-width="1.6"/>`;
    const nArrows = Math.max(4, Math.round(Hpx / 34));
    for (let i = 0; i <= nArrows; i++) {
      const y = (surface * i) / nArrows;
      const p = pressureAt(r.profile, y);
      if (p * scaleX < 9) continue;
      s += arrow(X(p), Y(y), XB - 1, Y(y), C.load, { width: 1, head: 6, cls: 'sk-load' });
    }
  }
  // σ am Druckbild
  const knee = r.profile.find((p, i) => i > 0 && p.p === sigmaMax && r.profile[i + 1] && r.profile[i + 1].p < p.p) || r.profile[0];
  const lowKnee = knee.y < 0.12 * r.top;
  const sxT = X(sigmaMax) + 6;
  const syT = lowKnee ? Y(0) - 8 : Y(knee.y) + 17;
  const sigmaText = `σmax = ${f(sigmaMax)} kN/m²`;
  if (hatch) over += plate(sxT, syT, sigmaText, 12);
  over += `<text class="sk-load-text" x="${r1(sxT)}" y="${r1(syT)}" font-size="12" fill="${C.load}" font-weight="600">σ<tspan dy="3" font-size="9">max</tspan><tspan dy="-3"> = ${f(sigmaMax)} kN/m²</tspan></text>`;
  // h_s am Druckbild, H links (im Stil „Schraffur“ am Wandschnitt)
  const xd1 = XB - (hatch ? 205 : 250);
  const xdH = hatch ? 30 : xd1 - 34;
  if (knee.y > 1e-6 && model.pressure.method !== 'hydro') {
    s += vDim(xd1, yS, Y(knee.y), `h<tspan dy="3" font-size="9">s</tspan><tspan dy="-3"> = ${f(surface - knee.y)} m</tspan>`, X(sigmaMax), { html: true });
  }
  s += vDim(xdH, yS, y0, liquid ? `h<tspan dy="3" font-size="9">F</tspan><tspan dy="-3"> = ${f(surface)} m</tspan>` : `H = ${f(r.H)} m`, hatch ? xSecL : xd1, { html: true });
  if (r.top > surface + 1e-6) s += vDim(xdH, yT, yS, `${f(r.top - surface)} m`, hatch ? xSecL : XB);

  // Träger mit Lagern (im Stil „Schraffur“ steht die Schalung selbst links im Schnitt)
  s += `<line class="sk-beam" x1="${XB}" y1="${r1(yT)}" x2="${XB}" y2="${r1(y0)}" stroke="${C.beam}" stroke-width="${hatch ? 3 : 4}" stroke-linecap="square"/>`;
  r.reactions.forEach((g) => {
    const y = Y(g.s);
    s += `<g class="sk-support"><path d="M${XB + 2},${r1(y)} L${XB + 14},${r1(y - 7)} L${XB + 14},${r1(y + 7)} Z" fill="${hatch ? HC.paper : 'none'}" stroke="${C.beam}" stroke-width="1.4"/><line x1="${XB + 17}" y1="${r1(y - 9)}" x2="${XB + 17}" y2="${r1(y + 9)}" stroke="${C.beam}" stroke-width="1.4"/></g>`;
  });
  const xr = XB + 22; // Beginn der Lagerkraft-Pfeile
  // Lagerkräfte
  r.reactions.forEach((g) => {
    const y = Y(g.s);
    s += arrow(xr + 80, y, xr, y, C.react, { width: 2, head: 8, cls: 'sk-react' });
    const label = `${g.name} = ${f(g.R)} kN/m`;
    if (hatch) over += plate(xr + 86, y + 4, label, 12);
    over += txt(xr + 86, y + 4, label, { color: C.react, cls: 'sk-react-text', weight: '600' });
  });
  // Lage der Gurte rechts als Masskette
  const xd2 = single ? XB + 236 : W - 26;
  const ys = [0, ...r.reactions.map((g) => g.s), r.top];
  for (let i = 0; i < ys.length - 1; i++) {
    if (ys[i + 1] - ys[i] < 1e-6) continue;
    s += vDim(xd2, Y(ys[i + 1]), Y(ys[i]), f(ys[i + 1] - ys[i]), null);
  }
  for (const y of ys) s += extLine(XB + 22, Y(y), xd2 + DIM_STYLE.extOver, Y(y));
  // Boden
  const gx1 = single ? W - 20 : XB + 60;
  const gx0 = hatch ? xSecL - 14 : XB - 240;
  s += `<line class="sk-ground" x1="${r1(gx0)}" y1="${r1(y0)}" x2="${gx1}" y2="${r1(y0)}" stroke="${hatch ? HC.ground : C.muted}" stroke-width="${hatch ? 1.4 : 1.2}"/>`;
  if (hatch) s += comb(gx0, gx1, y0);

  // Stützbock (einhäuptig)
  if (single && r.brace) {
    const b = r.brace;
    const x0 = XB + 300;
    const bx = Math.min(150, b.b * scaleY);
    const yd = Y(b.hd);
    const w1 = hatch ? 5 : 3;
    const w2 = hatch ? 4 : 2.4;
    if (hatch) {
      // Stahl: Doppellinie (Umriss) für Pfosten, Strebe und Schwelle
      const bar = (x1, y1, x2, y2, w) => `<line class="sk-brace-out" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${HC.steelLine}" stroke-width="${w + 2}" stroke-linecap="square"/><line class="sk-brace-in" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${C.brace}" stroke-width="${w}" stroke-linecap="square"/>`;
      s += `<g class="sk-brace-h">${bar(x0, yT, x0, y0, w1)}${bar(x0, yd, x0 + bx, y0, w2)}${bar(x0, y0, x0 + bx, y0, 3)}</g>`;
    } else {
      s += `<g class="sk-brace"><line x1="${x0}" y1="${r1(yT)}" x2="${x0}" y2="${r1(y0)}" stroke="${C.brace}" stroke-width="${w1}"/>`;
      s += `<line x1="${x0}" y1="${r1(yd)}" x2="${r1(x0 + bx)}" y2="${r1(y0)}" stroke="${C.brace}" stroke-width="${w2}"/>`;
      s += `<line x1="${x0}" y1="${r1(y0)}" x2="${r1(x0 + bx)}" y2="${r1(y0)}" stroke="${C.brace}" stroke-width="2"/></g>`;
    }
    // Anker am Fuss, Druck hinten
    s += arrow(x0, y0 + 2, x0, y0 + 26, C.react, { width: 2, head: 7, cls: 'sk-react' });
    over += txt(x0 - 4, y0 + 26, `Z = ${f(b.Z)}`, { anchor: 'end', color: C.react, cls: 'sk-react-text', size: 11 });
    s += arrow(x0 + bx, y0 + 26, x0 + bx, y0 + 2, C.up, { width: 2, head: 7, cls: 'sk-up' });
    over += txt(x0 + bx - 5, y0 + 24, `D = ${f(b.D)}`, { anchor: 'end', color: C.up, cls: 'sk-up-text', size: 11 });
    const sLabel = `S = ${f(b.S)}`;
    if (hatch) over += plate(x0 + bx / 2 + 8, (yd + y0) / 2, sLabel, 11);
    over += txt(x0 + bx / 2 + 8, (yd + y0) / 2, sLabel, { color: C.brace, cls: 'sk-brace-text', size: 11 });
    over += txt(x0 + 6, yT + 4, L('je m Wand, kN', 'per m wall, kN'), { color: C.muted, size: 10.5, cls: 'sk-muted' });
    s += vDim(x0 - 18, yd, y0, `h<tspan dy="3" font-size="9">d</tspan><tspan dy="-3"> = ${f(b.hd)}</tspan>`, null, { html: true });
  }
  const label = L('Schnitt: Druckbild und Lagerkräfte je m Wandlänge', 'Section: pressure diagram and reactions per m of wall');
  return `${svgOpen(`sk-section${hatch ? ' sk-hatched' : ''}`, W, total, label)}${P.svg()}${s}${over}</svg>`;
}

// ---------- Schalungsdruck: Ansicht von aussen ----------

// Masskette auf einer waagrechten Linie bei y: Punkte xs (m), Felder mit Beschriftung; gleiche innere Felder als
// „n × s = Summe“ zusammengefasst. X: Abbildung m → px (null = im Bruch), from: Hilfslinien ab dieser Höhe
function hChain(y, points, X, from, { group = true } = {}) {
  let s = '';
  const vis = points.filter((x) => X(x) !== null);
  if (vis.length < 2) return s;
  const xa = X(vis[0]);
  const xb = X(vis[vis.length - 1]);
  s += dimLine(xa - DIM_STYLE.lineOver, y, xb + DIM_STYLE.lineOver, y);
  // Hilfslinien nur, wenn die Stellen nicht zu dicht stehen (sonst nur an den Enden)
  const dense = vis.some((x, i) => i > 0 && X(x) - X(vis[i - 1]) < 14 && X(x) - X(vis[i - 1]) > 0);
  vis.forEach((x, i) => {
    s += dimSlash(X(x), y);
    if (from !== null && (!dense || i === 0 || i === vis.length - 1)) s += extLine(X(x), from + DIM_STYLE.gap, X(x), y + DIM_STYLE.extOver);
  });
  // Felder
  const fields = [];
  for (let i = 0; i < points.length - 1; i++) fields.push({ a: points[i], b: points[i + 1], d: points[i + 1] - points[i] });
  const n = fields.length;
  const mid = (a, b) => {
    const pa = X(a);
    const pb = X(b);
    if (pa !== null && pb !== null) return (pa + pb) / 2;
    return pa !== null ? pa + 30 : pb !== null ? pb - 30 : null;
  };
  if (group && n >= 4 && fields.slice(1, -1).every((g) => Math.abs(g.d - fields[1].d) < 1e-6)) {
    const k = n - 2;
    const inner = fields[1].d;
    for (const g of [fields[0], fields[n - 1]]) {
      const m = mid(g.a, g.b);
      if (m !== null) s += hText(m, y, f(g.d));
    }
    const m = mid(fields[1].a, fields[n - 2].b);
    if (m !== null) s += hText(m, y, k > 1 ? `${k} × ${f(inner)} = ${f(k * inner)}` : f(inner));
  } else {
    for (const g of fields) {
      const m = mid(g.a, g.b);
      if (m !== null && (X(g.a) === null || X(g.b) === null || Math.abs(X(g.b) - X(g.a)) > 22)) s += hText(m, y, f(g.d));
    }
  }
  return s;
}

export function frontFigure(model, r, { style = model.view ? model.view.style : 'simple' } = {}) {
  const hatch = style === 'hatch';
  const P = patterns('skf');
  const single = model.system.kind === 'single';
  const col = !!r.column;
  const Lw = r.length;
  const Ht = r.top;
  const W = 760;
  const padL = 74;
  const padR = 104;
  const padT = 52;
  const padB = 92;
  const availW = W - padL - padR;
  const over = col ? COLUMN_TIE_CLEAR + 0.12 : 0.06; // Gurte stehen etwas über
  const xMin = -over;
  const xMax = Lw + over;
  // Reihe für Bruch und Kette: Anker (Wand) oder Stützböcke
  const row = single ? r.braceRow : r.tieRow;
  let sc = Math.min(availW / (xMax - xMin), 300 / Ht);
  let brk = null;
  const minH = 170; // Ansicht nicht flacher als das; lange Wände mit Bruch
  if (!col && sc * Ht < minH && row && row.n >= 5) {
    // lange Wand: Mitte ausgelassen (Bruch); Schnitt jeweils in der Mitte zwischen zwei Stellen
    const gapPx = 30;
    sc = minH / Ht;
    const visible = (availW - gapPx) / sc;
    const mids = row.xs.slice(0, -1).map((x, i) => (x + row.xs[i + 1]) / 2);
    const left = mids.filter((m) => m <= visible * 0.64);
    const xa = left.length ? left[left.length - 1] : mids[0];
    const right = mids.filter((m) => m >= Lw - (visible - xa) && m > xa + 1e-9);
    const xb = right.length ? right[0] : mids[mids.length - 1];
    if (xb > xa + 1e-9) {
      sc = Math.min((availW - gapPx) / (xa + over + (Lw - xb) + over), 300 / Ht);
      brk = { xa, xb, gapPx };
    }
  }
  const drawnW = brk ? (brk.xa - xMin + xMax - brk.xb) * sc + brk.gapPx : (xMax - xMin) * sc;
  const x0 = padL + Math.max(0, (availW - drawnW) / 2);
  const X = (x) => {
    if (!brk) return x0 + (x - xMin) * sc;
    if (x <= brk.xa + 1e-9) return x0 + (x - xMin) * sc;
    if (x >= brk.xb - 1e-9) return x0 + (brk.xa - xMin) * sc + brk.gapPx + (x - brk.xb) * sc;
    return null;
  };
  const pieces = (a, b) => {
    if (!brk) return [[a, b]];
    const out = [];
    if (a < brk.xa) out.push([a, Math.min(b, brk.xa)]);
    if (b > brk.xb) out.push([Math.max(a, brk.xb), b]);
    return out;
  };
  const Y = (y) => padT + (Ht - y) * sc;
  const total = padT + Ht * sc + padB;
  const y0 = Y(0);
  const yT = Y(Ht);
  let s = '';
  let lab = '';

  // Schalhaut
  for (const [a, b] of pieces(0, Lw)) {
    s += `<rect class="${hatch ? 'sk-wood-face' : 'sk-panel'}" x="${r1(X(a))}" y="${r1(yT)}" width="${r1(X(b) - X(a))}" height="${r1(y0 - yT)}" fill="${hatch ? HC.woodFace : 'rgba(148, 163, 184, 0.12)'}" stroke="${hatch ? HC.woodLine : C.muted}" stroke-width="1"/>`;
    if (hatch) s += `<rect x="${r1(X(a))}" y="${r1(yT)}" width="${r1(X(b) - X(a))}" height="${r1(y0 - yT)}" fill="${P.grain()}"/>`;
  }
  // Betonspiegel bzw. Füllhöhe
  const liquid = model.pressure.method === 'liquid';
  const surface = liquid ? r.pressure.level : r.H;
  if (Ht > surface + 1e-6) {
    for (const [a, b] of pieces(0, Lw)) s += `<line class="sk-level" x1="${r1(X(a))}" y1="${r1(Y(surface))}" x2="${r1(X(b))}" y2="${r1(Y(surface))}" stroke="${liquid ? HC.water : C.muted}" stroke-width="1" stroke-dasharray="6 4"/>`;
  }
  // Träger
  const bw = Math.max(3, 0.08 * sc);
  for (const x of r.beamRow.xs) {
    if (X(x) === null) continue;
    s += `<rect class="${hatch ? 'sk-wood' : 'sk-timber'}" x="${r1(X(x) - bw / 2)}" y="${r1(yT)}" width="${r1(bw)}" height="${r1(y0 - yT)}" fill="${hatch ? HC.wood : '#cbd5e1'}" stroke="${hatch ? HC.woodLine : C.muted}" stroke-width="0.8"/>`;
  }
  // Stützböcke hinter den Gurten
  if (single && r.braceRow) {
    for (const x of r.braceRow.xs) {
      if (X(x) === null) continue;
      s += `<rect class="sk-post" x="${r1(X(x) - 4)}" y="${r1(yT)}" width="8" height="${r1(y0 - yT)}" fill="${C.brace}" fill-opacity="${hatch ? 0.85 : 0.7}" stroke="${hatch ? HC.steelLine : C.brace}" stroke-width="1"/>`;
      s += `<rect class="sk-post" x="${r1(X(x) - 11)}" y="${r1(y0 - 5)}" width="22" height="5" fill="${C.brace}" stroke="${hatch ? HC.steelLine : C.brace}" stroke-width="1"/>`;
      s += `<circle class="sk-anchor" cx="${r1(X(x))}" cy="${r1(y0 - 2.5)}" r="2.2" fill="${C.react}"/>`;
    }
  }
  // Gurte
  const hg = Math.max(7, 0.14 * sc);
  r.gurts.forEach((g, i) => {
    const y = Y(g);
    for (const [a, b] of pieces(xMin, xMax)) {
      if (hatch) {
        s += `<rect class="sk-steel" x="${r1(X(a))}" y="${r1(y - hg / 2)}" width="${r1(X(b) - X(a))}" height="${r1(hg / 2 - 1)}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
        s += `<rect class="sk-steel" x="${r1(X(a))}" y="${r1(y + 1)}" width="${r1(X(b) - X(a))}" height="${r1(hg / 2 - 1)}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
      } else {
        s += `<rect class="sk-waler" x="${r1(X(a))}" y="${r1(y - hg / 2)}" width="${r1(X(b) - X(a))}" height="${r1(hg)}" fill="#64748b" stroke="#334155" stroke-width="0.8"/>`;
      }
    }
    const name = r.reactions[i] ? r.reactions[i].name : '';
    lab += txt(X(xMax) + 8, y + 4, name, { weight: '700', size: 12 });
  });
  // Anker
  if (!single && r.tieRow) {
    for (const g of r.gurts) {
      for (const x of r.tieRow.xs) {
        if (X(x) === null) continue;
        const cx = X(x);
        const cy = Y(g);
        s += `<g class="sk-tie"><circle cx="${r1(cx)}" cy="${r1(cy)}" r="4.6" fill="${HC.paper}" stroke="${C.react}" stroke-width="1.8"/><path d="M${r1(cx - 2.6)},${r1(cy - 2.6)} L${r1(cx + 2.6)},${r1(cy + 2.6)} M${r1(cx - 2.6)},${r1(cy + 2.6)} L${r1(cx + 2.6)},${r1(cy - 2.6)}" stroke="${C.react}" stroke-width="1.2"/></g>`;
      }
    }
  }
  // Bruch
  if (brk) {
    const xm = X(brk.xa) + brk.gapPx / 2;
    const zig = `M${r1(xm - 3)},${r1(yT - 12)} L${r1(xm - 3)},${r1((yT + y0) / 2 - 8)} L${r1(xm + 4)},${r1((yT + y0) / 2 - 3)} L${r1(xm - 4)},${r1((yT + y0) / 2 + 3)} L${r1(xm + 3)},${r1((yT + y0) / 2 + 8)} L${r1(xm + 3)},${r1(y0 + 12)}`;
    s += `<path class="sk-break" d="${zig}" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`;
  }
  // Boden
  for (const [a, b] of pieces(xMin - 0.1, xMax + 0.1)) {
    s += `<line class="sk-ground" x1="${r1(X(a))}" y1="${r1(y0)}" x2="${r1(X(b))}" y2="${r1(y0)}" stroke="${hatch ? HC.ground : C.muted}" stroke-width="${hatch ? 1.4 : 1.2}"/>`;
    if (hatch) s += comb(X(a), X(b), y0);
  }

  // Masse unten: Anker- bzw. Bockstellen, darunter die Länge
  const yA = y0 + 30;
  const yB = yA + DIM_STYLE.chainGap;
  if (col) {
    const c = COLUMN_TIE_CLEAR;
    s += hChain(yA, [-c, 0, Lw, Lw + c], X, y0, { group: false });
    s += hChain(yB, [-c, Lw + c], X, null, { group: false });
  } else if (row) {
    s += hChain(yA, [0, ...row.xs, Lw], X, y0);
    s += dimLine(X(0) - DIM_STYLE.lineOver, yB, X(Lw) + DIM_STYLE.lineOver, yB) + dimSlash(X(0), yB) + dimSlash(X(Lw), yB);
    s += extLine(X(0), yA + DIM_STYLE.extOver, X(0), yB + DIM_STYLE.extOver) + extLine(X(Lw), yA + DIM_STYLE.extOver, X(Lw), yB + DIM_STYLE.extOver);
    s += hText((X(0) + X(Lw)) / 2, yB, `L = ${f(Lw)}`);
  }
  // Masse oben: Träger (bei der schmalen Stütze weggelassen)
  const yTop = yT - 22;
  const xLab = Math.max(6, X(xMin) - 96);
  if (!col) {
    s += hChain(yTop, [0, ...r.beamRow.xs, Lw], X, yT - 2 * DIM_STYLE.gap);
    lab += txt(xLab, yTop + 4, L('Träger', 'Beams'), { size: 11, color: C.muted, cls: 'sk-muted' });
  }
  lab += txt(xLab, yA + 4, single ? L('Böcke', 'Frames') : L('Anker', 'Ties'), { size: 11, color: C.muted, cls: 'sk-muted' });
  // rechts: Lage der Gurte
  const xd = X(xMax) + 48;
  const ys = [0, ...r.gurts, Ht];
  for (let i = 0; i < ys.length - 1; i++) {
    if (ys[i + 1] - ys[i] < 1e-6) continue;
    s += vDim(xd, Y(ys[i + 1]), Y(ys[i]), f(ys[i + 1] - ys[i]), null);
  }
  for (const y of ys) s += extLine(X(xMax) + 24, Y(y), xd + DIM_STYLE.extOver, Y(y));
  // links: Höhe
  const xl = X(xMin) - 30;
  s += vDim(xl, yT, y0, `${f(Ht)}`, X(xMin));

  const label = L('Ansicht der Schalung mit Trägern, Gurten und Ankerstellen', 'Elevation of the formwork with beams, walers and tie positions');
  return `${svgOpen(`sk-front${hatch ? ' sk-hatched' : ''}`, W, total, label)}${P.svg()}${s}${lab}</svg>`;
}

// ---------- Auftrieb ----------

export function buoyancyFigure(model, r, { style = model.view ? model.view.style : 'simple' } = {}) {
  const hatch = style === 'hatch';
  const P = patterns('skb');
  const b = model.buoyancy;
  const W = 640;
  const H = 300;
  let s = '';
  let over = '';
  const water = b.medium === 'water';
  s += `<rect class="${water ? 'sk-water' : hatch ? 'sk-conc' : 'sk-concrete'}" x="20" y="60" width="${W - 40}" height="${H - 90}" fill="${water ? C.water : hatch ? HC.concrete : 'rgba(148, 163, 184, 0.22)'}" stroke="${C.muted}" stroke-width="1"/>`;
  if (hatch) s += `<rect x="20" y="60" width="${W - 40}" height="${H - 90}" fill="${water ? P.water() : P.concrete()}"/>`;
  s += txt(28, 54, water ? L(`Wasser γ = ${f(b.gamma, 1)} kN/m³`, `Water γ = ${f(b.gamma, 1)} kN/m³`) : L(`Frischbeton γ = ${f(b.gamma, 1)} kN/m³`, `Fresh concrete γ = ${f(b.gamma, 1)} kN/m³`), { color: C.muted, cls: 'sk-muted' });
  // Teile nebeneinander (Querschnitt, höchstens 12 Symbole)
  const shapes = [];
  r.rows.forEach((row) => {
    for (let k = 0; k < Math.min(row.item.n, 6); k++) shapes.push(row);
  });
  const n = Math.min(shapes.length, 12);
  const slot = (W - 80) / Math.max(n, 1);
  const maxDim = Math.max(...r.rows.map((row) => (row.item.kind === 'pipe' ? row.item.D : row.item.kind === 'rect' ? Math.max(row.item.b, row.item.h) : Math.cbrt(row.item.V))), 1e-6);
  const scale = Math.min(slot * 0.7, 110) / maxDim;
  const cy = 60 + (H - 90) / 2;
  shapes.slice(0, n).forEach((row, i) => {
    const cx = 40 + slot * (i + 0.5);
    const it = row.item;
    if (it.kind === 'pipe') s += `<circle class="sk-part" cx="${r1(cx)}" cy="${r1(cy)}" r="${r1((it.D * scale) / 2)}" fill="#ffffff" stroke="${C.beam}" stroke-width="2"/>`;
    else {
      const w = it.kind === 'rect' ? it.b * scale : Math.cbrt(it.V) * scale;
      const h = it.kind === 'rect' ? it.h * scale : Math.cbrt(it.V) * scale;
      s += `<rect class="sk-part" x="${r1(cx - w / 2)}" y="${r1(cy - h / 2)}" width="${r1(w)}" height="${r1(h)}" fill="#ffffff" stroke="${C.beam}" stroke-width="2"/>`;
    }
  });
  // Kräfte
  const xa = W / 2;
  s += arrow(xa - 60, 250, xa - 60, 80, C.up, { width: 2.4, head: 9, cls: 'sk-up' });
  const faText = `F_A = ${f(r.FA, 3)} kN`;
  if (hatch) over += plate(xa - 66, 96, faText, 12, 'end');
  over += txt(xa - 66, 96, faText, { anchor: 'end', color: C.up, cls: 'sk-up-text', weight: '600' });
  s += arrow(xa + 60, 80, xa + 60, 250, C.react, { width: 2.4, head: 9, cls: 'sk-react' });
  const gText = `G = ${f(r.G, 3)} kN`;
  if (hatch) over += plate(xa + 66, 246, gText, 12);
  over += txt(xa + 66, 246, gText, { color: C.react, cls: 'sk-react-text', weight: '600' });
  over += txt(W / 2, 22, r.floats ? L(`F_res = ${f(r.res, 3)} kN nach oben – halten`, `F_res = ${f(r.res, 3)} kN upwards – hold down`) : L(`F_res = ${f(r.res, 3)} kN – Eigengewicht hält`, `F_res = ${f(r.res, 3)} kN – self-weight holds`), { anchor: 'middle', size: 14, weight: '700', color: r.floats ? C.react : C.up, cls: r.floats ? 'sk-react-text' : 'sk-up-text' });
  const label = L('Auftrieb und Eigengewicht', 'Uplift and self-weight');
  return `${svgOpen(`sk-buoy${hatch ? ' sk-hatched' : ''}`, W, H, label)}${P.svg()}${s}${over}</svg>`;
}
