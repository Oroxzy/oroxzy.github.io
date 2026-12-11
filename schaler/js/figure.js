// Schaler – Skizzen als SVG.
//   pressureFigure: Schnitt – Druckbild am senkrechten Träger, Gurte (Lager) mit Lagerkräften, Masse; bei der
//                   einhäuptigen Wand der Stützbock
//   frontFigure:    Ansicht der Schalung von aussen – Schalhaut, Träger, Gurte, Anker bzw. Stützböcke, vermasst
//   buoyancyFigure: Auftrieb – Querschnitt mit Auftrieb und Eigengewicht
// Zeichenstil „Schraffur“ wie bei Grundbauer (einziger Stil; „Einfach“ mit Farbflächen ist entfallen):
// Beton mit Kreuzschraffur (SIA 400), Schnitt mit Stützbock, Querkraftfläche, Druckbild mit kräftigem Umriss und Schraffur senkrecht zur Wand, Schalhaut und Träger in
// Holz, Gurte als Doppel-U aus Stahl, Anker mit Platte und Mutter, Boden mit Erdkamm, Zahlen auf Schildern.
// Farben stehen als Attribut am Element (Export, Druck); Klassen sk-* passen sie im Dark Mode an (css/schaler.css).
// Muster stehen in <defs>; ihre IDs tragen eine Kennung je Skizze (zwei Skizzen auf einer Seite).
import { fixed, escapeHtml } from '../shared/format.js';
import { dimLine, dimSlash, extLine, DIM_STYLE } from '../shared/dimension.js';
import { L } from './i18n.js';
import { pressureAt } from './pressure.js';
import { COLUMN_TIE_CLEAR, spreadPoints } from './formwork.js';
import { BEAMS, TIES, nm, frameGap, walerCross } from './catalog.js';

const C = {
  beam: '#1f2933',
  load: '#2563eb',
  react: '#b91c1c',
  concrete: '#94a3b8',
  water: 'rgba(56, 152, 236, 0.22)',
  text: '#1f2933',
  muted: '#526071',
  brace: '#7c3aed',
  up: '#15803d',
  shear: '#0f766e',
  moment: '#c2410c',
  defl: '#7c3aed',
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
  rock: '#e9dfcc',
  rockLine: '#6b5a3e',
  old: '#d3d8de',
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
    // Beton (bewehrt und unbewehrt) im Schnitt: weite Kreuzschraffur ±45° wie in Schweizer Plänen nach SIA 400;
    // einfache 45°-Linien stehen für Mauerwerk, enge Kreuzschraffur für Estrich
    concrete: () => use('beton', 10, 10, `<path class="sk-hatch-concrete" d="M-1,5H11M5,-1V11" fill="none" stroke="${HC.concreteLine}" stroke-width="0.7"/>`, 'rotate(45)'),
    load: () => lines('druck', C.load, 5, 0.8, 0, 'sk-hatch-load'),
    shear: () => lines('querkraft', C.shear, 5, 0.7, 0, 'sk-hatch-shear'),
    moment: () => lines('moment', C.moment, 5, 0.7, 0, 'sk-hatch-moment'),
    grain: () => use('holz', 40, 7, `<line class="sk-hatch-wood" x1="0" y1="3.5" x2="26" y2="3.5" stroke="${HC.woodLine}" stroke-width="0.5" stroke-opacity="0.45"/>`),
    // Fels: kurze Striche in wechselnder Richtung; Bestand: Beton-Kreuzschraffur auf dunklerem Grund
    rock: () => use('fels', 30, 24, `<path class="sk-hatch-rock" d="M3,6l7,-3M15,10l5,5M24,3l2,7M5,17l8,2M19,20l7,-3M11,1l-2,4" fill="none" stroke="${HC.rockLine}" stroke-width="0.8" stroke-linecap="round"/>`),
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

// ---------- Stützbock: Anker in der Bodenplatte, nachgezeichneter Bock ----------
// Anker je Art (Katalog): gerade einbetoniert, Schlaufe, Betonanker mit Innengewinde, Hülse eingeklebt,
// Einschlaganker, Felsanker. len: Einbindung längs des Stabs [m] – Setztiefe h_ef aus dem Katalog, bei
// einbetonierten Stäben Richtmass für die Skizze.
function anchorKind(base) {
  if (!base) return { kind: 'cast', len: 0.4 };
  const de = Array.isArray(base.name) ? base.name[0] : String(base.name || '');
  if (base.kind === 'cast') {
    if (/schlaufe/i.test(de)) return { kind: 'loop', len: 0.36 };
    if (/Betonanker/.test(de)) return { kind: 'sleeve', len: 0.12 };
    return { kind: 'cast', len: 0.4 };
  }
  if (base.kind === 'bonded') return { kind: 'bonded', len: (base.hef || 160) / 1000 };
  if (base.kind === 'dropin') return { kind: 'dropin', len: (base.hef || 80) / 1000 };
  if (base.kind === 'rock') return { kind: 'rock', len: (base.hef || 200) / 1000 };
  return { kind: 'cast', len: 0.4 };
}

// Ankerstab schräg unter φ: Austritt aus der Platte bei (xE, yE), k px/m. Über der Platte bis t2 [m] längs des Stabs,
// bei t1 Superplatte und Mutter, darunter auf Wunsch der Ankerriegel; in der Platte der Anker nach Art.
function anchorSvg({ xE, yE, phi, k, t1, t2, base, waler }) {
  const ph = (phi * Math.PI) / 180;
  const ux = Math.cos(ph);
  const uy = -Math.sin(ph); // längs des Stabs nach oben (zur Bockseite hin)
  const nx = Math.sin(ph);
  const ny = Math.cos(ph); // quer zum Stab
  const pt = (t, n = 0) => [xE + ux * t * k + nx * n, yE + uy * t * k + ny * n];
  const P = (t, n = 0) => pt(t, n).map(r1).join(',');
  // Rechteck längs des Stabs von ta bis tb [m], halbe Breite hw [px]
  const box = (ta, tb, hw, cls, fill, stroke, sw = 0.9) => `<path class="${cls}" d="M${P(ta, -hw)} L${P(tb, -hw)} L${P(tb, hw)} L${P(ta, hw)} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const a = anchorKind(base);
  const te = -a.len; // Ende in der Platte
  let s = '';
  // in der Platte: Bohrloch bzw. Mörtel, dann Hülse oder Stab
  if (a.kind === 'bonded' || a.kind === 'rock' || a.kind === 'dropin') s += box(te - 0.01, 0, 4.2, 'sk-mortar', HC.paper, HC.concreteLine, 0.7);
  if (a.kind === 'bonded' || a.kind === 'dropin' || a.kind === 'sleeve') {
    s += box(te, 0, 2.8, 'sk-steel', HC.steel, HC.steelLine, 0.9);
    if (a.kind === 'sleeve') s += box(te, te + 0.02, 5.5, 'sk-steel-dark', HC.steelLine, HC.steelLine, 0.8); // Ankerteller
  } else if (a.kind === 'rock') {
    s += `<path class="sk-tie-rod" d="M${P(te)} L${P(0)}" stroke="${C.react}" stroke-width="2"/>`;
    s += box(te, te + Math.min(0.08, a.len * 0.4), 3.6, 'sk-steel', HC.steel, HC.steelLine, 0.9); // Spreizhülse
  } else {
    s += `<path class="sk-tie-rod" d="M${P(te)} L${P(0)}" stroke="${C.react}" stroke-width="2"/>`;
    if (a.kind === 'loop') {
      // Schlaufe am Ende
      const [cx, cy] = pt(te - 0.035);
      s += `<ellipse class="sk-tie-rod" cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(0.035 * k + 1)}" ry="4" transform="rotate(${r1(-phi)} ${r1(cx)} ${r1(cy)})" fill="none" stroke="${C.react}" stroke-width="1.6"/>`;
    } else {
      s += box(te, te + 0.015, 3.2, 'sk-steel-dark', HC.steelLine, HC.steelLine, 0.8); // Mutter am Ende
    }
  }
  // über der Platte: Stab, Ankerriegel, Superplatte, Mutter
  s += `<path class="sk-tie-rod" d="M${P(0)} L${P(t2)}" stroke="${C.react}" stroke-width="2.2"/>`;
  if (waler) s += box(t1 - 0.075, t1 - 0.005, 0.075 * k, 'sk-steel', HC.steel, HC.steelLine, 1);
  s += box(t1, t1 + 0.02, Math.max(5, 0.06 * k), 'sk-steel-dark', HC.steelLine, HC.steelLine, 0.8);
  s += box(t1 + 0.02, t1 + 0.055, 3.2, 'sk-steel-dark', HC.steelLine, HC.steelLine, 0.8);
  return { s, depth: a.len * Math.sin(ph) * k, kind: a.kind };
}

// Bock nach der Zeichnung des Herstellers (shape im Katalog): Boxen (Pfosten, Aufstockung, Schwelle, Fuss) mit
// Lochreihe, Stäbe (Streben, Zugstab, Spindel) mit Bolzen. PX, PZ: m → px; k px/m.
function shapeSvg(shp, PX, PZ, k) {
  let s = '';
  for (const [xa, xb, za, zb] of shp.boxes) {
    const y = PZ(zb);
    const h = PZ(za) - y;
    if (h < 0.8) continue;
    const w = (xb - xa) * k;
    s += `<rect class="sk-post" x="${r1(PX(xa))}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${C.brace}" fill-opacity="0.9" stroke="${HC.steelLine}" stroke-width="1"/>`;
    // Lochreihe in Pfosten und Aufstockung (hohe Boxen), wie in der Zeichnung
    if (h > 1.0 * k && w >= 6) {
      const cx = PX((xa + xb) / 2);
      for (let z = za + 0.15; z < zb - 0.08; z += 0.25) {
        if (PZ(z) < y + 3) break;
        s += `<circle class="sk-pin" cx="${r1(cx)}" cy="${r1(PZ(z))}" r="1.3" fill="${HC.paper}" stroke="${HC.steelLine}" stroke-width="0.6"/>`;
      }
    }
  }
  for (const [x1, z1, x2, z2, w] of shp.bars) {
    const wp = Math.max(3, w * k);
    const d = `x1="${r1(PX(x1))}" y1="${r1(PZ(z1))}" x2="${r1(PX(x2))}" y2="${r1(PZ(z2))}"`;
    s += `<line class="sk-brace-out" ${d} stroke="${HC.steelLine}" stroke-width="${r1(wp + 2)}" stroke-linecap="round"/>`;
    s += `<line class="sk-brace-in" ${d} stroke="${C.brace}" stroke-width="${r1(wp)}" stroke-linecap="round"/>`;
  }
  for (const [x1, z1, x2, z2] of shp.bars) {
    for (const [x, z] of [[x1, z1], [x2, z2]]) s += `<circle class="sk-pin" cx="${r1(PX(x))}" cy="${r1(PZ(z))}" r="2.3" fill="${HC.paper}" stroke="${HC.steelLine}" stroke-width="1"/>`;
  }
  return s;
}

// Hinterkante des Bocks in Höhe z [m] (für Höhenlinien rechts davon)
function shapeBackAt(shp, z) {
  let x = -Infinity;
  for (const [xa, xb, za, zb] of shp.boxes) if (z >= za - 1e-9 && z <= zb + 1e-9) x = Math.max(x, xb);
  for (const [x1, z1, x2, z2] of shp.bars) {
    const lo = Math.min(z1, z2);
    const hi = Math.max(z1, z2);
    if (z < lo - 1e-9 || z > hi + 1e-9 || hi - lo < 1e-9) continue;
    x = Math.max(x, x1 + ((z - z1) / (z2 - z1)) * (x2 - x1));
  }
  return x;
}

// Strebe mit dem höchsten Anschluss (Beschriftung S, Mass h_d)
const topBar = (shp) => shp.bars.reduce((a, b) => (Math.max(b[1], b[3]) > Math.max(a[1], a[3]) ? b : a));

// ---------- Schalungsdruck: Schnitt ----------
// Drei Felder auf gleicher Höhe wie im Lehrbuch: links der Schnitt (Beton, Schalhaut, Träger, Gurte, Anker bzw.
// Stützbock direkt an der Schalung, Bodenplatte mit Bruchlinien), in der Mitte das Druckbild am Träger mit Lagern
// und Lagerkräften, rechts die Querkraftfläche V. Punktierte Höhenlinien verbinden Spiegel und Gurte.
// Höhenmassstab des Schnitts: Querkraft und Moment daneben (beamFigure) nehmen denselben, damit die Lager auf
// einer Höhe liegen
export function sectionFrame(model, r) {
  const single = model.system.kind === 'single';
  const br = single ? r.brace : null;
  const Hpx = 360;
  // Bock aus dem Katalog mit Systemmassen (X, a ab Betonfläche): zwei Masslinien unter der Bodenplatte; mit Umriss
  // aus der Zeichnung des Herstellers (shape) massstäblich nachgezeichnet
  const geoF = br && br.frame && br.frame.geo ? br.frame.geo : null;
  const shp = br && br.frame && br.frame.shape && geoF && geoF.X !== undefined ? br.frame.shape : null;
  // Bock höher als die Schalung (MEVA STB 450 ab 3.70 m): ganz zeigen, das Bild wächst nach oben
  const zDraw = Math.max(r.top, shp ? Math.max(...shp.boxes.map((b) => b[3]), ...shp.bars.flatMap((b) => [b[1], b[3]])) : 0);
  // Massstab: Schalungshöhe auf 360 px, bei niedrigen Wänden höchstens 240 px/m (sonst wüchsen Anker und Bock aus dem Bild)
  const scaleY = Math.min(Hpx / zDraw, 240);
  const top = 44 + (zDraw - r.top) * scaleY;
  // Bodenplatte so dick, dass der schräge Anker darin Platz hat
  const embed = br && br.anchor && br.anchor.inclined ? anchorKind(br.cap ? br.cap.base : null) : null;
  const SLAB = Math.max(26, embed ? Math.ceil(embed.len * Math.sin((br.anchor.phi * Math.PI) / 180) * scaleY + 10) : 26);
  const bottom = SLAB + 44 + (geoF ? 34 : 0);
  const total = r.top * scaleY + top + bottom;
  return { br, geoF, shp, scaleY, top, embed, SLAB, total };
}

export function pressureFigure(model, r) {
  const P = patterns('sks');
  const single = model.system.kind === 'single';
  const back = model.system.kind === 'back' && r.back ? r.back : null; // rückverankert in Fels oder Bestand
  const liquid = model.pressure.method === 'liquid';
  const plan = model.pressure.plan;
  const column = plan.kind === 'column';
  const { br, geoF, shp, scaleY, top, embed, SLAB, total } = sectionFrame(model, r);
  const Y = (y) => top + (r.top - y) * scaleY;
  const surface = liquid ? r.pressure.level : r.H;
  const yS = Y(surface);
  const y0 = Y(0);
  const yT = Y(r.top);
  let s = '';
  let over = '';
  const title = (x, t, anchor = 'start') => txt(x, 16, t, { anchor, size: 11.5, color: C.muted, cls: 'sk-muted', weight: '600' });
  const rect = (xa, xb, y, h, cls, fill, stroke, sw = 0.9) => `<rect class="${cls}" x="${r1(Math.min(xa, xb))}" y="${r1(y)}" width="${r1(Math.abs(xb - xa))}" height="${r1(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;

  // ----- Feld 1: Schnitt -----
  const thick = column ? plan.a : plan.d;
  const wc = Math.min(90, Math.max(46, (thick || 0.25) * scaleY));
  const xc0 = single ? 74 : 110; // linke Betonseite
  const xc1 = xc0 + wc; // rechte Betonseite
  const xSecL = single ? xc0 - 12 : xc0 - 45;
  s += rect(xc0, xc1, yS, y0 - yS, liquid ? 'sk-water' : 'sk-conc', liquid ? C.water : HC.concrete, 'none', 0);
  s += `<rect x="${r1(xc0)}" y="${r1(yS)}" width="${r1(wc)}" height="${r1(y0 - yS)}" fill="${liquid ? P.water() : P.concrete()}"/>`;
  s += `<line class="sk-surface" x1="${r1(xc0)}" y1="${r1(yS)}" x2="${r1(xc1)}" y2="${r1(yS)}" stroke="${C.muted}" stroke-width="1"/>`;
  const sxm = (xc0 + xc1) / 2;
  s += `<path class="sk-surface" d="M${r1(sxm - 6)},${r1(yS - 9)} L${r1(sxm + 6)},${r1(yS - 9)} L${r1(sxm)},${r1(yS - 1)} Z" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`;
  // Schalung je Seite: Schalhaut, Träger, Gurt (2 U), Ankerplatte und Mutter; dir = +1 rechts, −1 links
  // depth: Dicke bis zur Hinterkante der Gurte (Vorgabe 36 px; beim nachgezeichneten Bock bis zu dessen Pfosten)
  const side = (face, dir, ties, depth = 36) => {
    const q = depth / 36;
    if (r.panel) {
      // Rahmenschalung, geschnitten im Elementstoss: Schalhaut, Randprofil des Rahmens über die ganze Höhe, an den
      // Ankerlagen Ankerplatte und Mutter direkt am Rahmen (keine Träger, keine Gurte)
      let wood = rect(face, face + dir * 5, yT, y0 - yT, 'sk-wood', HC.wood, HC.woodLine);
      wood += rect(face + dir * 5, face + dir * 20, yT, y0 - yT, 'sk-steel sk-panel-frame', HC.steel, HC.steelLine, 1);
      wood += `<path class="sk-steel-line" d="M${r1(face + dir * 8)},${r1(yT)} V${r1(y0)}" stroke="${HC.steelLine}" stroke-width="0.6"/>`;
      // Elementstoss bei aufgestockten Elementen
      let zj = 0;
      for (const h of r.panel.stack.parts.slice(0, -1)) {
        zj += h;
        wood += `<line class="sk-panel-joint" x1="${r1(face + dir * 5)}" y1="${r1(Y(zj))}" x2="${r1(face + dir * 20)}" y2="${r1(Y(zj))}" stroke="${HC.steelLine}" stroke-width="1.6"/>`;
      }
      const steel = !ties ? '' : r.reactions.map((q2) => {
        const y = Y(q2.s);
        return rect(face + dir * 20, face + dir * 23, y - 10, 20, 'sk-steel', HC.steel, HC.steelLine, 1) + rect(face + dir * 23, face + dir * 29, y - 5, 10, 'sk-steel-dark', HC.steelLine, HC.steelLine, 1);
      }).join('');
      return { wood, steel };
    }
    let wood = rect(face, face + dir * 5 * q, yT, y0 - yT, 'sk-wood', HC.wood, HC.woodLine);
    wood += rect(face + dir * 5 * q, face + dir * 22 * q, yT, y0 - yT, 'sk-wood-face', HC.woodFace, HC.woodLine);
    wood += `<path class="sk-wood-line" d="M${r1(face + dir * 9 * q)},${r1(yT)} V${r1(y0)} M${r1(face + dir * 18 * q)},${r1(yT)} V${r1(y0)}" stroke="${HC.woodLine}" stroke-width="0.6"/>`;
    const steel = r.reactions.map((q2) => {
      const y = Y(q2.s);
      let h = rect(face + dir * 22 * q, face + dir * depth, y - 8.5, 6, 'sk-steel', HC.steel, HC.steelLine, 1);
      h += rect(face + dir * 22 * q, face + dir * depth, y + 2.5, 6, 'sk-steel', HC.steel, HC.steelLine, 1);
      if (ties) {
        h += rect(face + dir * 36, face + dir * 39, y - 10, 20, 'sk-steel', HC.steel, HC.steelLine, 1);
        h += rect(face + dir * 39, face + dir * 45, y - 5, 10, 'sk-steel-dark', HC.steelLine, HC.steelLine, 1);
      }
      return h;
    }).join('');
    return { wood, steel };
  };
  // Bock mit Systemmass X, aber ohne nachgezeichneten Umriss (Doka Universal): Schalung und Pfosten so tief, dass der
  // Anker bei X aus der Platte tritt
  const geoX = !shp && geoF && geoF.X !== undefined ? geoF.X * scaleY : null;
  const right = side(xc1, 1, !single && !column, shp ? Math.min(36, Math.max(10, (geoF.X + shp.boxes[0][0]) * scaleY)) : geoX !== null ? Math.min(36, Math.max(10, geoX - 6)) : 36);
  const left = single || back ? null : side(xc0, -1, !column);
  s += right.wood + (left ? left.wood : '');
  if (single) {
    // einhäuptig: Beton gegen Bestand (Erdkamm senkrecht)
    s += `<line class="sk-ground" x1="${r1(xc0)}" y1="${r1(yT)}" x2="${r1(xc0)}" y2="${r1(y0)}" stroke="${HC.ground}" stroke-width="1.4"/>`;
    let d = '';
    for (let y = yT + 4; y <= y0 - 4; y += 9) d += `M${r1(xc0 - 1)},${r1(y)} l-5.5,5.5`;
    s += `<path class="sk-comb" d="${d}" fill="none" stroke="${HC.ground}" stroke-width="0.9" stroke-opacity="0.75"/>`;
  } else if (back) {
    // Fels oder Bestand hinter dem Beton (oben abgebrochen), Anker durch die Wand bis in den Dübel
    const rock = back.base.kind === 'rock';
    const xb0 = xc0 - 40;
    const yb = yT - 4;
    const band = `M${r1(xc0)},${r1(y0 + SLAB)} V${r1(yb)} H${r1(xb0 + 22)} L${r1(xb0 + 17)},${r1(yb - 4)} L${r1(xb0 + 9)},${r1(yb + 4)} L${r1(xb0 + 4)},${r1(yb)} H${r1(xb0)} V${r1(y0 + SLAB)} Z`;
    s += `<path class="${rock ? 'sk-rock' : 'sk-old'}" d="${band}" fill="${rock ? HC.rock : HC.old}"/>`;
    s += `<path d="${band}" fill="${rock ? P.rock() : P.concrete()}" stroke="${rock ? HC.rockLine : HC.concreteLine}" stroke-width="0.9"/>`;
    s += `<line class="sk-ground" x1="${r1(xc0)}" y1="${r1(yb)}" x2="${r1(xc0)}" y2="${r1(y0 + SLAB)}" stroke="${rock ? HC.rockLine : HC.concreteLine}" stroke-width="1.6"/>`;
    for (const q of r.reactions) {
      const y = Y(q.s);
      s += `<line class="sk-tie-rod" x1="${r1(xc0 - 27)}" y1="${r1(y)}" x2="${r1(xc1 + (r.panel ? 26 : 42))}" y2="${r1(y)}" stroke="${C.react}" stroke-width="2"/>`;
      // Dübel: Spreizhülse (Fels), Hülse im Mörtel (eingeklebt) oder Hülse (eingeschlagen, einbetoniert)
      if (back.base.kind === 'bonded') s += rect(xc0 - 33, xc0, y - 5.5, 11, 'sk-mortar', HC.paper, HC.concreteLine, 0.7);
      s += rect(xc0 - 30, xc0 - 1, y - 3.5, 7, 'sk-steel', HC.steel, HC.steelLine, 1);
      if (rock) s += `<path class="sk-steel-dark" d="M${r1(xc0 - 30)},${r1(y - 3.5)} l-4,-2 v11 l4,-2" fill="${HC.steelLine}" stroke="none"/>`;
    }
    const bl = rock ? L('Fels', 'Rock') : L('Bestand', 'Existing');
    // Name senkrecht im Band, zwischen den zwei untersten Gurten
    const ys = r.reactions.map((q) => Y(q.s));
    const ly = ys.length > 1 ? (ys[0] + ys[1]) / 2 : (yb + y0) / 2;
    const lx = xb0 + 24;
    const lw = textWidth(bl, 10.5) + 6;
    over += `<rect class="sk-paper" x="${r1(lx - 11)}" y="${r1(ly - lw / 2)}" width="14" height="${r1(lw)}" rx="2" fill="${HC.paper}" fill-opacity="0.92"/>`;
    over += `<text class="sk-muted" x="${r1(lx)}" y="${r1(ly)}" font-size="10.5" font-weight="600" text-anchor="middle" fill="${C.muted}" transform="rotate(-90 ${r1(lx)} ${r1(ly)})">${escapeHtml(bl)}</text>`;
    const nt = L(`Rückverankert: ${back.base.kind === 'rock' ? 'Felsanker' : back.base.kind === 'bonded' ? 'Hülse eingeklebt' : back.base.kind === 'dropin' ? 'Einschlaganker' : 'Betonanker einbetoniert'}, ${f(back.F, back.F % 1 ? 1 : 0)} kN je Anker`, `Anchored back: ${back.base.kind === 'rock' ? 'rock anchor' : back.base.kind === 'bonded' ? 'bonded sleeve' : back.base.kind === 'dropin' ? 'drop-in anchor' : 'cast-in anchor'}, ${f(back.F, back.F % 1 ? 1 : 0)} kN per tie`);
    over += txt(xb0, 32, nt, { size: 10.5, color: C.muted, cls: 'sk-muted' });
  } else {
    // Ankerstäbe durch die Wand; bei der Stütze aussen an den Ecken (verdeckt, gestrichelt)
    const tieOut = r.panel ? 26 : 42;
    for (const q of r.reactions) s += `<line class="${column ? 'sk-tie-hidden' : 'sk-tie-rod'}" x1="${r1(xc0 - tieOut)}" y1="${r1(Y(q.s))}" x2="${r1(xc1 + tieOut)}" y2="${r1(Y(q.s))}" stroke="${C.react}" stroke-width="${column ? 1.4 : 2}"${column ? ' stroke-dasharray="5 3"' : ''}/>`;
  }
  s += right.steel + (left ? left.steel : '');

  // Stützbock direkt hinter den Gurten: Pfosten, Strebe, Schwelle; Kräfte je m Wand
  let xSecR = xc1 + 64;
  let strutX = () => xc1 + 47;
  let hdDim = null; // Mass h_d: Höhenlinien lassen dort eine Lücke
  if (br) {
    const an = br.anchor;
    const base = br.cap ? br.cap.base : null;
    const frName = br.frame ? nm(br.frame.name) : L('Stützbock', 'Brace frame');
    over += txt(xc1 + 48, 32, L(`${frName}: Kräfte je m Wand in kN`, `${frName}: forces per m of wall in kN`), { size: 10.5, color: C.muted, cls: 'sk-muted' });
    let xRear; // Abstützung hinten (Kraft D)
    let xBack; // hinterste Kante des Bocks
    let xE; // Austritt des Ankers aus der Platte
    let sMid; // Ort der Beschriftung S
    let hdTop; // Höhe des Strebenanschlusses im Bild
    if (shp) {
      // Bock nach der Zeichnung des Herstellers, massstäblich: Austritt des Ankers in X ab der Betonfläche
      xE = xc1 + geoF.X * scaleY;
      const PX = (x) => xE + x * scaleY;
      const PZ = (z) => Y(z);
      s += `<g class="sk-brace-h sk-brace-shape">${shapeSvg(shp, PX, PZ, scaleY)}</g>`;
      const xMaxM = Math.max(...shp.boxes.map((b) => b[1]), ...shp.bars.flatMap((b) => [b[0], b[2]]));
      xBack = PX(xMaxM);
      xRear = PX(shp.rear);
      strutX = (y) => {
        const x = shapeBackAt(shp, y);
        return (Number.isFinite(x) ? PX(x) : xc1 + 40) + 7;
      };
      const tb = topBar(shp);
      sMid = [(PX(tb[0]) + PX(tb[2])) / 2, (PZ(tb[1]) + PZ(tb[3])) / 2];
      hdTop = PZ(shp.hd);
    } else {
      // eigene Geometrie: Pfosten, Strebe in h_d, Schwelle bis b; Anker am Fuss des Pfostens
      const xp = xc1 + (geoX !== null ? Math.min(40, Math.max(14, geoX - 2)) : 40);
      const bx = Math.min(240, Math.max(70, br.b * scaleY));
      const yd = Y(br.hd);
      strutX = (y) => (y < br.hd ? xp + bx * (1 - y / br.hd) : xp + 3) + 7;
      const bar = (x1, y1, x2, y2, w) => `<line class="sk-brace-out" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${HC.steelLine}" stroke-width="${w + 2}" stroke-linecap="square"/><line class="sk-brace-in" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${C.brace}" stroke-width="${w}" stroke-linecap="square"/>`;
      s += `<g class="sk-brace-h">${bar(xp, yT, xp, y0 - 2, 5)}${bar(xp, yd, xp + bx, y0 - 2, 4)}${bar(xp, y0 - 2, xp + bx, y0 - 2, 3)}</g>`;
      xE = geoX !== null ? xc1 + geoX : xp;
      xRear = xp + bx;
      xBack = xp + bx;
      sMid = [xp + bx * 0.55, yd + (y0 - yd) * 0.55];
      hdTop = yd;
    }
    if (an && an.inclined) {
      // Ankerstab mit Superplatte und Mutter, beim Bock aus dem Katalog durch den Ankerriegel am Fuss; in der Platte
      // der gewählte Anker (gerade, Schlaufe, Hülse eingeklebt, Einschlaganker, Felsanker)
      const ax = anchorSvg({ xE, yE: y0, phi: an.phi, k: scaleY, t1: shp ? shp.plate : 0.03, t2: shp ? shp.rod : 0.11, base, waler: !!shp });
      s += `<g class="sk-anchor-set">${ax.s}</g>`;
      // Kraft auf den Fuss: parallel zum Stab, seitlich versetzt, in die Platte hinein
      const ph = (an.phi * Math.PI) / 180;
      const sx = xE + Math.sin(ph) * 10;
      const sy = y0 + Math.cos(ph) * 10;
      s += arrow(sx, sy, sx - Math.cos(ph) * 26, sy + Math.sin(ph) * 26, C.react, { width: 2, head: 7, cls: 'sk-react' });
      const fl = `F_A = ${f(an.FA)}`;
      const ly = y0 + SLAB + 20;
      over += plate(xE + 8, ly, fl, 11) + txt(xE + 8, ly, fl, { color: C.react, cls: 'sk-react-text', size: 11 });
    } else {
      s += arrow(xE, y0 + 2, xE, y0 + SLAB + 8, C.react, { width: 2, head: 7, cls: 'sk-react' });
      const zl = `Z = ${f(br.Z)}`;
      over += plate(xE + 6, y0 + SLAB + 20, zl, 11) + txt(xE + 6, y0 + SLAB + 20, zl, { color: C.react, cls: 'sk-react-text', size: 11 });
    }
    s += arrow(xRear, y0 + SLAB + 10, xRear, y0 + 1, C.up, { width: 2, head: 7, cls: 'sk-up' });
    const dl = `D = ${f(br.D)}`;
    const dx = Math.max(xRear + 6, xE + 8 + textWidth(`F_A = ${f(an && an.inclined ? an.FA : br.Z)}`, 11) + 14);
    over += plate(dx, y0 + SLAB + 20, dl, 11) + txt(dx, y0 + SLAB + 20, dl, { color: C.up, cls: 'sk-up-text', size: 11 });
    const sl = `S = ${f(br.S)}`;
    over += plate(sMid[0] + 8, sMid[1], sl, 11) + txt(sMid[0] + 8, sMid[1], sl, { color: C.brace, cls: 'sk-brace-text', size: 11 });
    const xh = xBack + 22;
    s += vDim(xh, hdTop, y0, `h<tspan dy="3" font-size="9">d</tspan><tspan dy="-3"> = ${f(br.hd)}</tspan>`, shp ? xBack - 30 : xE + 4, { html: true });
    hdDim = { x: xh, y: br.hd };
    if (geoF) {
      // Systemmasse des Herstellers ab der Betonfläche: X (Ankeraustritt), a (Abstützung hinten)
      const yd1 = y0 + SLAB + 40;
      const yd2 = y0 + SLAB + 62;
      const ext = (x, y2) => extLine(x, y0 + SLAB + 3, x, y2 + DIM_STYLE.extOver);
      const xR = geoF.a ? xc1 + geoF.a * scaleY : xRear;
      if (geoF.a) {
        s += ext(xc1, yd2) + ext(xR, yd2);
        s += dimLine(xc1 - DIM_STYLE.lineOver, yd2, xR + DIM_STYLE.lineOver, yd2) + dimSlash(xc1, yd2) + dimSlash(xR, yd2);
        s += hText((xc1 + xR) / 2, yd2, `a = ${f(geoF.a)}`);
      }
      if (geoF.X !== undefined) {
        const xX = xc1 + geoF.X * scaleY;
        if (!geoF.a) s += ext(xc1, yd1);
        s += ext(xX, yd1);
        s += dimLine(xc1 - DIM_STYLE.lineOver, yd1, xX + DIM_STYLE.lineOver, yd1) + dimSlash(xc1, yd1) + dimSlash(xX, yd1);
        s += `<text class="dim-text" x="${r1(xX + 10)}" y="${r1(yd1 + 3.5)}" font-size="${DIM_STYLE.size}" fill="${DIM_STYLE.text}">X = ${f(geoF.X)}</text>`;
      }
    }
    xSecR = Math.max(xBack, xRear) + 44 + (shp ? 8 : 0);
  }
  // H links am Schnitt
  s += vDim(26, yS, y0, liquid ? `h<tspan dy="3" font-size="9">F</tspan><tspan dy="-3"> = ${f(surface)} m</tspan>` : `H = ${f(r.H)} m`, xSecL, { html: true });
  if (r.top > surface + 1e-6) s += vDim(26, yT, yS, `${f(r.top - surface)} m`, xSecL);
  // Bodenplatte unter dem Schnitt, an beiden Enden abgebrochen (Bruchlinie), darunter Erdkamm – zuunterst gezeichnet
  const gx0 = back ? xc0 : xSecL - 16;
  const gx1 = xSecR - 8;
  const s0 = s;
  s = '';
  s += `<rect class="sk-conc" x="${r1(gx0)}" y="${r1(y0)}" width="${r1(gx1 - gx0)}" height="${SLAB}" fill="${HC.concrete}"/>`;
  s += `<rect x="${r1(gx0)}" y="${r1(y0)}" width="${r1(gx1 - gx0)}" height="${SLAB}" fill="${P.concrete()}"/>`;
  s += `<path class="sk-slab" d="M${r1(gx0)},${r1(y0)} H${r1(gx1)} M${r1(gx0)},${r1(y0 + SLAB)} H${r1(gx1)}" stroke="${HC.concreteLine}" stroke-width="1"/>`;
  const brk = (x) => {
    const ym = y0 + SLAB / 2;
    return `<path class="sk-break" d="M${r1(x)},${r1(y0 - 5)} V${r1(ym - 6)} L${r1(x + 4)},${r1(ym - 3)} L${r1(x - 4)},${r1(ym + 3)} L${r1(x)},${r1(ym + 6)} V${r1(y0 + SLAB + 5)}" fill="none" stroke="${C.muted}" stroke-width="1"/>`;
  };
  s += (back ? '' : brk(gx0)) + brk(gx1);
  s += comb(gx0 + 4, gx1 - 4, y0 + SLAB);
  s += s0;
  over += title(xSecL, L('Schnitt', 'Section'));

  // ----- Feld 2: Druckbild am Träger, Lager und Lagerkräfte -----
  const XB = xSecR + 214;
  const sigmaMax = Math.max(...r.profile.map((p) => p.p), 1e-9);
  const scaleX = 180 / sigmaMax;
  const X = (p) => XB - p * scaleX;
  // Höhenlinien vom Schnitt zum Druckbild (Spiegel und Gurte)
  for (const y of [surface, ...r.reactions.map((q) => q.s)]) {
    const xa = Math.max(xc1 + 47, strutX(y));
    const xe = X(pressureAt(r.profile, y)) - 4;
    const segs = hdDim && y <= hdDim.y + 1e-9 && xa < hdDim.x - 14 ? [[xa, hdDim.x - 14], [hdDim.x + 4, xe]] : [[xa, xe]];
    for (const [x1, x2] of segs) if (x2 > x1 + 6) s += `<line class="sk-level" x1="${r1(x1)}" y1="${r1(Y(y))}" x2="${r1(x2)}" y2="${r1(Y(y))}" stroke="${C.muted}" stroke-width="0.8" stroke-dasharray="2 3"/>`;
  }
  const pts = r.profile.map((p) => `${r1(X(p.p))},${r1(Y(p.y))}`);
  const poly = `${r1(XB)},${r1(Y(r.profile[0].y))} ${pts.join(' ')} ${r1(XB)},${r1(Y(r.profile[r.profile.length - 1].y))}`;
  s += `<polygon class="sk-paper" points="${poly}" fill="${HC.paper}"/>`;
  s += `<polygon class="sk-load-tint" points="${poly}" fill="${C.load}" fill-opacity="0.07"/>`;
  s += `<polygon class="sk-load-hatch" points="${poly}" fill="${P.load()}" stroke="${C.load}" stroke-width="1.5"/>`;
  const knee = r.profile.find((p, i) => i > 0 && p.p === sigmaMax && r.profile[i + 1] && r.profile[i + 1].p < p.p) || r.profile[0];
  const lowKnee = knee.y < 0.12 * r.top;
  const sxT = X(sigmaMax) + 6;
  const syT = lowKnee ? y0 - 8 : Y(knee.y) + 17;
  over += plate(sxT, syT, `σmax = ${f(sigmaMax)} kN/m²`, 12);
  over += `<text class="sk-load-text" x="${r1(sxT)}" y="${r1(syT)}" font-size="12" fill="${C.load}" font-weight="600">σ<tspan dy="3" font-size="9">max</tspan><tspan dy="-3"> = ${f(sigmaMax)} kN/m²</tspan></text>`;
  if (knee.y > 1e-6 && model.pressure.method !== 'hydro') {
    s += vDim(XB - 196, yS, Y(knee.y), `h<tspan dy="3" font-size="9">s</tspan><tspan dy="-3"> = ${f(surface - knee.y)} m</tspan>`, X(sigmaMax), { html: true });
  }
  // Träger mit Lagern (Gurte) und Lagerkräften
  s += `<line class="sk-beam" x1="${XB}" y1="${r1(yT)}" x2="${XB}" y2="${r1(y0)}" stroke="${C.beam}" stroke-width="3" stroke-linecap="square"/>`;
  r.reactions.forEach((g) => {
    const y = Y(g.s);
    s += `<g class="sk-support"><path d="M${XB + 2},${r1(y)} L${XB + 14},${r1(y - 7)} L${XB + 14},${r1(y + 7)} Z" fill="${HC.paper}" stroke="${C.beam}" stroke-width="1.4"/><line x1="${XB + 17}" y1="${r1(y - 9)}" x2="${XB + 17}" y2="${r1(y + 9)}" stroke="${C.beam}" stroke-width="1.4"/></g>`;
  });
  const xr = XB + 22;
  r.reactions.forEach((g) => {
    const y = Y(g.s);
    s += arrow(xr + 56, y, xr, y, C.react, { width: 2, head: 8, cls: 'sk-react' });
    const label = `${g.name} = ${f(g.R)}`;
    over += plate(xr + 62, y + 4, label, 12) + txt(xr + 62, y + 4, label, { color: C.react, cls: 'sk-react-text', weight: '600' });
  });
  over += txt(xr + 62, yT - 6, L('Lager, kN/m', 'Supports, kN/m'), { size: 10.5, color: C.muted, cls: 'sk-muted' });
  // Lage der Gurte als Masskette
  const xd2 = XB + 176;
  const ys = [0, ...r.reactions.map((g) => g.s), r.top];
  for (let i = 0; i < ys.length - 1; i++) {
    if (ys[i + 1] - ys[i] < 1e-6) continue;
    s += vDim(xd2, Y(ys[i + 1]), Y(ys[i]), f(ys[i + 1] - ys[i]), null);
  }
  for (const y of ys) s += extLine(XB + 22, Y(y), xd2 + DIM_STYLE.extOver, Y(y));
  over += title(XB - 180, L('Druck und Lager', 'Pressure and supports'));

  const W = xd2 + 24;

  const label = L('Schnitt mit Schalung, Druckbild mit Lagerkräften je m Wandlänge', 'Section with formwork, pressure diagram with reactions per m of wall');
  return `${svgOpen('sk-section sk-hatched', W, total, label)}${P.svg()}${s}${over}</svg>`;
}

// ---------- Träger je m: Querkraft, Moment, Biegelinie ----------
// Derselbe Durchlaufträger wie im Schnitt (Last = Druckbild, Lager = Gurte bzw. Ankerlagen): V und M je m Wand. Die
// Biegelinie gilt für einen senkrechten Träger (Last = Druck · Trägerabstand, EI des gewählten Trägers, Lösung aus
// memberChecks). Schalhaut und Gurt spannen waagrecht, quer zum Schnitt: ihre Durchbiegung steht bei der Ebenheit.
// Rahmenschalung: ohne Biegelinie (der Hersteller nennt kein EI, die Ebenheit sichert er selbst zu).
export function beamFigure(model, r) {
  const sm = (r && r.beam && r.beam.samples) || [];
  if (!sm.length) return '';
  const P = patterns('skb');
  const bs = r.members && r.members.beam && r.members.beam.ok ? r.members.beam : null;
  const nodes = bs && bs.solution ? bs.solution.nodes : null;
  // gleicher Höhenmassstab wie der Schnitt: neben ihm liegen die Lager auf einer Höhe
  const { scaleY, top, total } = sectionFrame(model, r);
  const Y = (y) => top + (r.top - y) * scaleY;
  const yT = Y(r.top);
  const y0 = Y(0);
  const HALF = 48;
  const GAP = 80; // Platz zwischen zwei Flächen für die Zahlen rechts der einen und links der nächsten
  const PITCH = 2 * HALF + GAP;
  const xd = 4;
  let s = '';
  let over = '';
  const keys = [0, ...r.reactions.map((g) => g.s), r.top];
  // Namen der Lager und gestrichelte Linien über alle Felder (die Masskette steht im Schnitt daneben)
  const panels = [
    { key: 'V', title: L('Querkraft V, kN/m', 'Shear V, kN/m'), pts: sm.map((q) => ({ s: q.s, v: q.V })), color: C.shear, fill: P.shear(), cls: 'sk-shear' },
    { key: 'M', title: L('Moment M, kNm/m', 'Moment M, kNm/m'), pts: sm.map((q) => ({ s: q.s, v: q.M })), color: C.moment, fill: P.moment(), cls: 'sk-moment' },
  ];
  if (nodes) panels.push({ key: 'w', title: L('Biegelinie Träger w, mm', 'Deflection of a beam w, mm'), sub: `a_T = ${f(bs.a)} m, EI = ${f(bs.EI, 0)} kNm²`, pts: nodes.map((q) => ({ s: q.s, v: q.w * 1000 })), color: C.defl, fill: 'none', cls: 'sk-defl' });
  const X0 = xd + 64;
  const placed = []; // belegte Schilder [x, y, b, h]
  const W = X0 + panels.length * PITCH - GAP + 52;
  for (const g of r.reactions) {
    const y = Y(g.s);
    s += `<line class="sk-level" x1="${r1(xd + 8)}" y1="${r1(y)}" x2="${r1(W - 8)}" y2="${r1(y)}" stroke="${C.muted}" stroke-width="0.8" stroke-dasharray="2 3"/>`;
    over += plate(xd + 10, y - 4, g.name, 11) + txt(xd + 10, y - 4, g.name, { size: 11, color: C.react, cls: 'sk-react-text', weight: '600' });
    placed.push([xd + 7, y - 14.5, textWidth(g.name, 11) + 6, 14.3]);
  }
  // Zahlen: die grössten zuerst; eine Zahl, die eine schon gesetzte überdecken würde, entfällt
  const label = (x, y, v, color, cls) => {
    const t = f(v);
    const xx = x + (v >= 0 ? 4 : -4);
    const anchor = v >= 0 ? 'start' : 'end';
    const w = textWidth(t, 10) + 6;
    const box = [anchor === 'end' ? xx - w + 3 : xx - 3, y - 9.5, w, 13];
    if (placed.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) return '';
    placed.push(box);
    return plate(xx, y, t, 10, anchor) + txt(xx, y, t, { anchor, size: 10, color, cls: `${cls}-text` });
  };
  panels.forEach((pn, i) => {
    const xc = X0 + HALF + i * PITCH;
    const vmax = Math.max(...pn.pts.map((q) => Math.abs(q.v)), 1e-9);
    const sc = HALF / vmax;
    const Xv = (v) => xc + v * sc;
    const line = pn.pts.map((q) => `${r1(Xv(q.v))},${r1(Y(q.s))}`).join(' ');
    if (pn.key === 'w') {
      s += `<polygon class="sk-paper" points="${r1(xc)},${r1(Y(pn.pts[0].s))} ${line} ${r1(xc)},${r1(Y(pn.pts[pn.pts.length - 1].s))}" fill="${HC.paper}"/>`;
      s += `<polyline class="sk-defl-line" points="${line}" fill="none" stroke="${pn.color}" stroke-width="1.8" stroke-linejoin="round"/>`;
    } else {
      const poly = `${r1(xc)},${r1(Y(pn.pts[0].s))} ${line} ${r1(xc)},${r1(Y(pn.pts[pn.pts.length - 1].s))}`;
      s += `<polygon class="sk-paper" points="${poly}" fill="${HC.paper}"/>`;
      s += `<polygon class="${pn.cls}-hatch" points="${poly}" fill="${pn.fill}" stroke="${pn.color}" stroke-width="1.4"/>`;
    }
    s += `<line class="sk-beam" x1="${r1(xc)}" y1="${r1(yT)}" x2="${r1(xc)}" y2="${r1(y0)}" stroke="${C.beam}" stroke-width="1.6"/>`;
    for (const g of r.reactions) s += `<circle class="sk-node" cx="${r1(xc)}" cy="${r1(Y(g.s))}" r="2.4" fill="${C.beam}"/>`;
    over += txt(xc, 16, pn.title, { anchor: 'middle', size: 11.5, color: C.muted, cls: 'sk-muted', weight: '600' });
    if (pn.sub) over += txt(xc, 31, pn.sub, { anchor: 'middle', size: 10, color: C.muted, cls: 'sk-muted' });
    const small = (v) => Math.abs(v) < 0.03 * vmax;
    const cand = [];
    if (pn.key === 'V') {
      // Werte unter und über den Sprüngen an den Lagern
      for (const g of r.reactions) {
        const at = pn.pts.filter((q) => Math.abs(q.s - g.s) < 1e-9);
        if (at.length < 2) continue;
        for (const [q, dy] of [[at[0], 12], [at[1], -5]]) if (!small(q.v)) cand.push({ q, dy });
      }
    } else {
      // Werte an den Lagern und das grösste Moment bzw. die grösste Durchbiegung je Feld
      const found = [];
      if (pn.key === 'M') for (const g of r.reactions) {
        const q = pn.pts.find((x) => Math.abs(x.s - g.s) < 1e-9);
        if (q && !small(q.v)) found.push(q);
      }
      for (let k = 0; k < keys.length - 1; k++) {
        const inside = pn.pts.filter((q) => q.s > keys[k] + 1e-6 && q.s < keys[k + 1] - 1e-6);
        if (!inside.length) continue;
        // Extremwert im Feld: grösster bzw. kleinster Wert, der über beide Feldenden hinausgeht (echter Buckel)
        const ends = pn.pts.filter((q) => Math.abs(q.s - keys[k]) < 1e-9 || Math.abs(q.s - keys[k + 1]) < 1e-9).map((q) => q.v);
        const hi = inside.reduce((m, q) => (q.v > m.v ? q : m));
        const lo = inside.reduce((m, q) => (q.v < m.v ? q : m));
        const tol = 0.02 * vmax;
        if (!small(hi.v) && hi.v > Math.max(...ends) + tol) found.push(hi);
        if (!small(lo.v) && lo.v < Math.min(...ends) - tol) found.push(lo);
      }
      // freie Enden (Kragarm oben und unten) bei der Biegelinie
      if (pn.key === 'w') for (const q of [pn.pts[0], pn.pts[pn.pts.length - 1]]) if (!small(q.v) && !found.includes(q)) found.push(q);
      for (const q of found) cand.push({ q, dy: 4 });
    }
    cand.sort((a, b) => Math.abs(b.q.v) - Math.abs(a.q.v));
    for (const { q, dy } of cand) over += label(Xv(q.v), Y(q.s) + dy, q.v, pn.color, pn.cls);
  });
  const aria = nodes ? L('Querkraft und Moment je m Wand, Biegelinie eines senkrechten Trägers', 'Shear and moment per m of wall, deflection of one vertical beam') : L('Querkraft und Moment je m Wand', 'Shear and moment per m of wall');
  return `${svgOpen('sk-beamfig sk-hatched', W, total, aria)}${P.svg()}${s}${over}</svg>`;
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

// ---------- Stütze: Grundriss auf Höhe eines Gurts ----------
// Wie Bild 2 der Musterlösung Aufgabe 4.1: Beton a × b, ringsum Schalhaut und senkrechte Träger (geschnitten), aussen
// die Gurte (Säulenriegel) als Rahmen, die vier Anker an den Ecken, wo sich die Gurte kreuzen. Spannweite des Gurts
// ℓ = Seite + 2·c mit c = COLUMN_TIE_CLEAR. Tiefen von Schalhaut und Träger schematisch, damit die Gurtachse bei c liegt.
export function columnPlanFigure(model, r) {
  const P = patterns('skp');
  const { a, b } = model.pressure.plan;
  const c = COLUMN_TIE_CLEAR;
  const W = 640;
  const span = Math.max(a, b) + 2 * c + 0.2;
  const sc = Math.min(300 / span, 900);
  const padT = 40;
  const H = padT + (b + 2 * c + 0.2) * sc + 96;
  const x0 = (W - a * sc) / 2 - 30; // Betonkante links
  const y0 = padT + (c + 0.1) * sc; // Betonkante oben
  const X = (x) => x0 + x * sc;
  const Y = (y) => y0 + y * sc;
  const tS = 0.021; // Schalhaut
  const dB = c - 0.05 - tS; // Träger bis kurz vor die Gurtachse (schematisch)
  const hG = 0.05; // halbe Gurtbreite im Grundriss
  let s = '';
  let lab = '';
  const rect = (xa, ya, xb, yb, cls, fill, stroke, sw = 0.9) => `<rect class="${cls}" x="${r1(Math.min(X(xa), X(xb)))}" y="${r1(Math.min(Y(ya), Y(yb)))}" width="${r1(Math.abs(X(xb) - X(xa)))}" height="${r1(Math.abs(Y(yb) - Y(ya)))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  // Beton
  s += rect(0, 0, a, b, 'sk-conc', HC.concrete, HC.concreteLine, 1.2);
  s += `<rect x="${r1(X(0))}" y="${r1(Y(0))}" width="${r1(a * sc)}" height="${r1(b * sc)}" fill="${P.concrete()}"/>`;
  // Schalhaut und Träger je Seite; Träger nach spreadPoints über die Seite verteilt
  const aT = model.members && model.members.beam.spacing > 0 ? model.members.beam.spacing : 0.4;
  const woodFill = HC.wood;
  const woodLine = HC.woodLine;
  const bw = 0.08; // Trägerbreite
  const faces = [
    { len: a, at: (t, d) => [t, -d], horiz: true }, // oben
    { len: a, at: (t, d) => [t, b + d], horiz: true }, // unten
    { len: b, at: (t, d) => [-d, t], horiz: false }, // links
    { len: b, at: (t, d) => [a + d, t], horiz: false }, // rechts
  ];
  for (const fc of faces) {
    const [p1, p2] = [fc.at(-0.0, 0), fc.at(fc.len, tS)];
    s += rect(p1[0], p1[1], p2[0], p2[1], 'sk-wood', woodFill, woodLine, 0.8);
    for (const t of spreadPoints(fc.len, aT).xs) {
      const q1 = fc.horiz ? fc.at(t - bw / 2, tS) : fc.at(t - bw / 2, tS);
      const q2 = fc.horiz ? fc.at(t + bw / 2, tS + dB) : fc.at(t + bw / 2, tS + dB);
      s += rect(q1[0], q1[1], q2[0], q2[1], 'sk-wood-face', HC.woodFace, woodLine, 0.8);
    }
  }
  // Gurte (Säulenriegel, 2 U) als Rahmen; Achse im Abstand c von der Betonkante, etwas über die Anker hinaus
  const over = 0.07;
  const steelFill = HC.steel;
  const steelLine = HC.steelLine;
  const wal = (xa, ya, xb, yb) => rect(xa, ya, xb, yb, 'sk-steel', steelFill, steelLine, 0.9);
  s += wal(-c - over, -c - hG, a + c + over, -c + hG);
  s += wal(-c - over, b + c - hG, a + c + over, b + c + hG);
  s += wal(-c - hG, -c - over, -c + hG, b + c + over);
  s += wal(a + c - hG, -c - over, a + c + hG, b + c + over);
  // Anker an den Ecken: Kreis mit Kreuz (Stab von oben gesehen), Platte und Mutter angedeutet
  for (const [tx, ty] of [[-c, -c], [a + c, -c], [-c, b + c], [a + c, b + c]]) {
    const cx = X(tx);
    const cy = Y(ty);
    s += `<rect class="sk-steel-dark" x="${r1(cx - 7)}" y="${r1(cy - 7)}" width="14" height="14" fill="${HC.steelLine}" fill-opacity="0.25" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
    s += `<g class="sk-tie"><circle cx="${r1(cx)}" cy="${r1(cy)}" r="4.6" fill="${HC.paper}" stroke="${C.react}" stroke-width="1.8"/><path d="M${r1(cx - 2.6)},${r1(cy - 2.6)} L${r1(cx + 2.6)},${r1(cy + 2.6)} M${r1(cx - 2.6)},${r1(cy + 2.6)} L${r1(cx + 2.6)},${r1(cy - 2.6)}" stroke="${C.react}" stroke-width="1.2"/></g>`;
  }
  // Beschriftung
  const sl = `${L('Stütze', 'Column')} ${f(a)} × ${f(b)}`;
  lab += plate(X(a / 2), Y(b / 2) + 4, sl, 12, 'middle') + txt(X(a / 2), Y(b / 2) + 4, sl, { anchor: 'middle', weight: '600', cls: 'sk-plan-label' });
  const tl = L('Anker', 'Tie');
  lab += txt(X(a + c) + 6, Y(-c - hG) - 6, tl, { size: 11, color: C.react, cls: 'sk-react-text' });
  const gl = L('Gurt (2 U)', 'Waler (2 U)');
  lab += txt(X(a / 2), Y(-c - hG) - 6, gl, { anchor: 'middle', size: 11, color: C.muted, cls: 'sk-muted' });
  // Masse: unten c | a | c und ℓ, rechts c | b | c und ℓ
  const yA = Y(b + c) + 30;
  const yB = yA + DIM_STYLE.chainGap;
  const xs = [-c, 0, a, a + c];
  s += dimLine(X(-c) - DIM_STYLE.lineOver, yA, X(a + c) + DIM_STYLE.lineOver, yA);
  for (const x of xs) s += dimSlash(X(x), yA) + extLine(X(x), (x === -c || x === a + c ? Y(b + c) : Y(b)) + DIM_STYLE.gap, X(x), yA + DIM_STYLE.extOver);
  s += hText((X(-c) + X(0)) / 2, yA, f(c)) + hText((X(0) + X(a)) / 2, yA, `a = ${f(a)}`) + hText((X(a) + X(a + c)) / 2, yA, f(c));
  s += dimLine(X(-c) - DIM_STYLE.lineOver, yB, X(a + c) + DIM_STYLE.lineOver, yB) + dimSlash(X(-c), yB) + dimSlash(X(a + c), yB);
  s += extLine(X(-c), yA + DIM_STYLE.extOver, X(-c), yB + DIM_STYLE.extOver) + extLine(X(a + c), yA + DIM_STYLE.extOver, X(a + c), yB + DIM_STYLE.extOver);
  s += hText((X(-c) + X(a + c)) / 2, yB, `ℓ = ${f(a + 2 * c)}`);
  const xR = X(a + c) + 34;
  const ysR = [-c, 0, b, b + c];
  s += dimLine(xR, Y(-c) - DIM_STYLE.lineOver, xR, Y(b + c) + DIM_STYLE.lineOver);
  for (const y of ysR) s += dimSlash(xR, Y(y), true) + extLine((y === -c || y === b + c ? X(a + c) : X(a)) + DIM_STYLE.gap, Y(y), xR + DIM_STYLE.extOver, Y(y));
  const vt = (y1, y2, t) => `<text class="dim-text" x="${r1(xR - DIM_STYLE.textGap)}" y="${r1((Y(y1) + Y(y2)) / 2)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}" transform="rotate(-90 ${r1(xR - DIM_STYLE.textGap)} ${r1((Y(y1) + Y(y2)) / 2)})">${escapeHtml(t)}</text>`;
  s += vt(-c, 0, f(c)) + vt(0, b, `b = ${f(b)}`) + vt(b, b + c, f(c));
  const xR2 = xR + DIM_STYLE.chainGap;
  s += dimLine(xR2, Y(-c) - DIM_STYLE.lineOver, xR2, Y(b + c) + DIM_STYLE.lineOver) + dimSlash(xR2, Y(-c), true) + dimSlash(xR2, Y(b + c), true);
  s += extLine(xR + DIM_STYLE.extOver, Y(-c), xR2 + DIM_STYLE.extOver, Y(-c)) + extLine(xR + DIM_STYLE.extOver, Y(b + c), xR2 + DIM_STYLE.extOver, Y(b + c));
  s += `<text class="dim-text" x="${r1(xR2 - DIM_STYLE.textGap)}" y="${r1((Y(-c) + Y(b + c)) / 2)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}" transform="rotate(-90 ${r1(xR2 - DIM_STYLE.textGap)} ${r1((Y(-c) + Y(b + c)) / 2)})">${escapeHtml(`ℓ = ${f(b + 2 * c)}`)}</text>`;
  const label = L('Grundriss der Stützenschalung mit Gurten und Ankern', 'Plan of the column formwork with walers and ties');
  return `${svgOpen('sk-front sk-plan sk-hatched', W, H, label)}${P.svg()}${s}${lab}</svg>`;
}

// Achse längs der Wand (Ansicht, Grundriss): Massstab höchstens maxSc. Reicht der Platz für minSc nicht und stehen
// mindestens 5 Stellen in der Reihe, fällt die Mitte weg (Bruch jeweils in der Mitte zwischen zwei Stellen).
// X(x): m → px (null im Bruch); pieces(a, b): sichtbare Teilstücke von a bis b
function lengthAxis({ Lw, over, availW, padL, row, minSc, maxSc, allowBreak = true }) {
  const xMin = -over;
  const xMax = Lw + over;
  const fit = Math.min(availW / (xMax - xMin), maxSc);
  let sc = fit;
  let brk = null;
  if (allowBreak && sc < minSc && row && row.n >= 5) {
    const gapPx = 30;
    const visible = (availW - gapPx) / minSc;
    const mids = row.xs.slice(0, -1).map((x, i) => (x + row.xs[i + 1]) / 2);
    const left = mids.filter((m) => m <= visible * 0.64);
    const xa = left.length ? left[left.length - 1] : mids[0];
    const right = mids.filter((m) => m >= Lw - (visible - xa) && m > xa + 1e-9);
    const xb = right.length ? right[0] : mids[mids.length - 1];
    if (xb > xa + 1e-9) {
      sc = Math.min((availW - gapPx) / (xa + over + (Lw - xb) + over), maxSc);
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
  return { sc, brk, X, pieces, xMin, xMax };
}

// Bruch (Zickzack) quer über die Zeichnung zwischen y1 und y2
function breakLine(ax, y1, y2) {
  const xm = ax.X(ax.brk.xa) + ax.brk.gapPx / 2;
  const ym = (y1 + y2) / 2;
  const zig = `M${r1(xm - 3)},${r1(y1)} L${r1(xm - 3)},${r1(ym - 8)} L${r1(xm + 4)},${r1(ym - 3)} L${r1(xm - 4)},${r1(ym + 3)} L${r1(xm + 3)},${r1(ym + 8)} L${r1(xm + 3)},${r1(y2)}`;
  return `<path class="sk-break" d="${zig}" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`;
}

export function frontFigure(model, r) {
  if (r.column) return columnPlanFigure(model, r);
  const P = patterns('skf');
  const single = model.system.kind === 'single';
  const col = !!r.column;
  const Lw = r.length;
  const Ht = r.top;
  const W = 760;
  const padL = 74;
  const padR = 104;
  const lyRow = r.panel && r.lyingRow ? r.lyingRow : null; // Anker in liegenden Elementen: eigene Kette oben
  const padT = lyRow ? 52 + DIM_STYLE.chainGap : 52;
  const elRow = !r.panel && r.tieRow && r.tieRow.element && r.tieRow.nE > 1 ? r.tieRow : null; // Riegel je Element: eigene Kette
  const padB = elRow ? 92 + DIM_STYLE.chainGap : 92;
  const availW = W - padL - padR;
  const over = col ? COLUMN_TIE_CLEAR + 0.12 : 0.06; // Gurte stehen etwas über
  // Reihe für Bruch und Kette: Anker (Wand) oder Stützböcke; lange Wände mit Bruch, Ansicht nicht flacher als 170 px
  const row = single ? r.braceRow : r.tieRow;
  const { sc, brk, X, pieces, xMin, xMax } = lengthAxis({ Lw, over, availW, padL, row, minSc: 170 / Ht, maxSc: 300 / Ht, allowBreak: !col });
  const Y = (y) => padT + (Ht - y) * sc;
  const total = padT + Ht * sc + padB;
  const y0 = Y(0);
  const yT = Y(Ht);
  let s = '';
  let lab = '';

  // Schalhaut bzw. Rahmenelemente (von aussen: Rahmen mit Randprofil, Stösse im Raster der Standardbreite)
  const pn = r.panel;
  for (const [a, b] of pieces(0, Lw)) {
    s += `<rect class="sk-wood-face" x="${r1(X(a))}" y="${r1(yT)}" width="${r1(X(b) - X(a))}" height="${r1(y0 - yT)}" fill="${HC.woodFace}" stroke="${HC.woodLine}" stroke-width="1"/>`;
    if (!pn) s += `<rect x="${r1(X(a))}" y="${r1(yT)}" width="${r1(X(b) - X(a))}" height="${r1(y0 - yT)}" fill="${P.grain()}"/>`;
  }
  if (pn) {
    const xsStand = [0, ...r.panelRow.xs, Lw];
    // liegende Elemente: Stösse im Raster ihrer Länge (so lang wie ein stehendes hoch)
    const lyLen = pn.lying ? pn.lying.len : Lw;
    const xsLying = [0, ...Array.from({ length: Math.max(0, Math.ceil(Lw / lyLen - 1e-9) - 1) }, (_, k) => (k + 1) * lyLen), Lw];
    const zs = [0];
    for (const h of pn.stack.parts) zs.push(zs[zs.length - 1] + h);
    const fw = Math.max(3, 0.06 * sc); // Randprofil
    for (let j = 0; j < zs.length - 1; j++) {
      const xs = pn.stack.lying[j] ? xsLying : xsStand;
      for (let i = 0; i < xs.length - 1; i++) {
        for (const [a, b] of pieces(xs[i], xs[i + 1])) {
          const xa = X(a) + (a === xs[i] ? fw / 2 : 0);
          const xb = X(b) - (b === xs[i + 1] ? fw / 2 : 0);
          const ya = Y(zs[j + 1]) + fw / 2;
          const yb = Y(zs[j]) - fw / 2;
          s += `<rect class="sk-panel-frame${pn.stack.lying[j] ? ' sk-panel-lying' : ''}" x="${r1(xa)}" y="${r1(ya)}" width="${r1(xb - xa)}" height="${r1(yb - ya)}" fill="none" stroke="${HC.steelLine}" stroke-width="${r1(fw)}"/>`;
        }
      }
    }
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
    s += `<rect class="sk-wood" x="${r1(X(x) - bw / 2)}" y="${r1(yT)}" width="${r1(bw)}" height="${r1(y0 - yT)}" fill="${HC.wood}" stroke="${HC.woodLine}" stroke-width="0.8"/>`;
  }
  // Gurte (Rahmenschalung: keine, nur die Namen der Ankerlagen); je Element: ein Riegel je Element, Stoss mit Fuge
  const hg = Math.max(7, 0.14 * sc);
  const walerParts = !pn && r.tieRow && r.tieRow.element ? r.tieRow.parts : [[xMin, xMax]];
  const jointGap = walerParts.length > 1 ? 1.5 : 0; // halbe Fuge in px
  r.gurts.forEach((g, i) => {
    const y = Y(g);
    if (!pn) for (const [p0, p1] of walerParts) for (const [a, b] of pieces(p0, p1)) {
      const xa = X(a) + (a === p0 && p0 > xMin + 1e-9 ? jointGap : 0);
      const xb = X(b) - (b === p1 && p1 < xMax - 1e-9 ? jointGap : 0);
      if (xb - xa < 1) continue; // Rest am Bruch: zu kurz zum Zeichnen
      s += `<rect class="sk-steel" x="${r1(xa)}" y="${r1(y - hg / 2)}" width="${r1(xb - xa)}" height="${r1(hg / 2 - 1)}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
      s += `<rect class="sk-steel" x="${r1(xa)}" y="${r1(y + 1)}" width="${r1(xb - xa)}" height="${r1(hg / 2 - 1)}" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
    }
    const name = r.reactions[i] ? r.reactions[i].name : '';
    lab += txt(X(xMax) + 8, y + 4, name, { weight: '700', size: 12 });
  });
  // Stützböcke vor den Gurten: von aussen gesehen Schalhaut, Träger, Gurt (Longarine), aussen daran der Bock
  if (single && r.braceRow) {
    // Bock so hoch wie in der Zeichnung des Herstellers (höchstens bis zur Oberkante der Schalung); Anker je Bock
    // im Abstand nach dem Hersteller (Doka 0.30 m, PERI je nach Stab), sonst 0.30 m
    const br = r.brace;
    const shp = br && br.frame && br.frame.shape ? br.frame.shape : null;
    const zTop = shp ? Math.min(Ht, Math.max(...shp.boxes.map((b) => b[3]))) : Ht;
    const nA = br && br.count ? br.count : 1;
    const gapA = frameGap(br && br.frame, br && br.cap && br.cap.base ? br.cap.base.d : null) || 0.3;
    const offs = Array.from({ length: nA }, (_, i) => (i - (nA - 1) / 2) * gapA);
    for (const x of r.braceRow.xs) {
      if (X(x) === null) continue;
      s += `<rect class="sk-post" x="${r1(X(x) - 4)}" y="${r1(Y(zTop))}" width="8" height="${r1(y0 - Y(zTop))}" fill="${C.brace}" stroke="${HC.steelLine}" stroke-width="1"/>`;
      s += `<rect class="sk-post" x="${r1(X(x) - 11)}" y="${r1(y0 - 5)}" width="22" height="5" fill="${C.brace}" stroke="${HC.steelLine}" stroke-width="1"/>`;
      for (const o of offs) {
        const xx = X(x + o);
        if (xx === null) continue;
        s += `<circle class="sk-anchor" cx="${r1(xx)}" cy="${r1(y0 - 2.5)}" r="2.2" fill="${C.react}"/>`;
      }
    }
  }
  // Anker
  if (!single && r.tieRow) {
    r.gurts.forEach((g, i) => {
      const lying = r.panel && r.panel.stack.levels[i] && r.panel.stack.levels[i].lying;
      for (const x of lying ? lyRow.xs : r.tieRow.xs) {
        if (X(x) === null) continue;
        const cx = X(x);
        const cy = Y(g);
        s += `<g class="sk-tie"><circle cx="${r1(cx)}" cy="${r1(cy)}" r="4.6" fill="${HC.paper}" stroke="${C.react}" stroke-width="1.8"/><path d="M${r1(cx - 2.6)},${r1(cy - 2.6)} L${r1(cx + 2.6)},${r1(cy + 2.6)} M${r1(cx - 2.6)},${r1(cy + 2.6)} L${r1(cx + 2.6)},${r1(cy - 2.6)}" stroke="${C.react}" stroke-width="1.2"/></g>`;
      }
    });
  }
  // Bruch
  if (brk) {
    const xm = X(brk.xa) + brk.gapPx / 2;
    const zig = `M${r1(xm - 3)},${r1(yT - 12)} L${r1(xm - 3)},${r1((yT + y0) / 2 - 8)} L${r1(xm + 4)},${r1((yT + y0) / 2 - 3)} L${r1(xm - 4)},${r1((yT + y0) / 2 + 3)} L${r1(xm + 3)},${r1((yT + y0) / 2 + 8)} L${r1(xm + 3)},${r1(y0 + 12)}`;
    s += `<path class="sk-break" d="${zig}" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`;
  }
  // Boden
  for (const [a, b] of pieces(xMin - 0.1, xMax + 0.1)) {
    s += `<line class="sk-ground" x1="${r1(X(a))}" y1="${r1(y0)}" x2="${r1(X(b))}" y2="${r1(y0)}" stroke="${HC.ground}" stroke-width="1.4"/>`;
    s += comb(X(a), X(b), y0);
  }

  // Masse unten: Anker- bzw. Bockstellen, darunter die Länge
  const yA = y0 + 30;
  const yB = yA + DIM_STYLE.chainGap;
  if (col) {
    const c = COLUMN_TIE_CLEAR;
    s += hChain(yA, [-c, 0, Lw, Lw + c], X, y0, { group: false });
    s += hChain(yB, [-c, Lw + c], X, null, { group: false });
  } else if (row) {
    s += hChain(yA, row.panel ? row.xs : [0, ...row.xs, Lw], X, y0);
    // Riegel je Element: Stösse der Riegel als zweite Kette, die Länge darunter
    const yL = elRow ? yB + DIM_STYLE.chainGap : yB;
    if (elRow) s += hChain(yB, [0, ...elRow.joints, Lw], X, null);
    s += dimLine(X(0) - DIM_STYLE.lineOver, yL, X(Lw) + DIM_STYLE.lineOver, yL) + dimSlash(X(0), yL) + dimSlash(X(Lw), yL);
    s += extLine(X(0), yA + DIM_STYLE.extOver, X(0), yL + DIM_STYLE.extOver) + extLine(X(Lw), yA + DIM_STYLE.extOver, X(Lw), yL + DIM_STYLE.extOver);
    s += hText((X(0) + X(Lw)) / 2, yL, `L = ${f(Lw)}`);
  }
  // Masse oben: Träger (bei der schmalen Stütze weggelassen)
  const yTop = yT - 22;
  const xLab = Math.max(6, X(xMin) - 96);
  if (!col) {
    s += hChain(yTop, [0, ...(pn ? r.panelRow.xs : r.beamRow.xs), Lw], X, yT - 2 * DIM_STYLE.gap);
    lab += txt(xLab, yTop + 4, pn ? L('Elemente', 'Panels') : L('Träger', 'Beams'), { size: 11, color: C.muted, cls: 'sk-muted' });
    if (lyRow) {
      const yLy = yTop - DIM_STYLE.chainGap;
      s += hChain(yLy, [0, ...lyRow.xs, Lw], X, null);
      lab += txt(xLab, yLy + 4, L('Anker liegend', 'Ties lying'), { size: 11, color: C.muted, cls: 'sk-muted' });
    }
  }
  lab += txt(xLab, yA + 4, single ? L('Böcke', 'Frames') : L('Anker', 'Ties'), { size: 11, color: C.muted, cls: 'sk-muted' });
  if (elRow) lab += txt(xLab, yB + 4, L('Riegel', 'Walers'), { size: 11, color: C.muted, cls: 'sk-muted' });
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

  const label = pn ? L('Ansicht der Rahmenschalung mit Elementen und Ankerstellen', 'Elevation of the panel formwork with panels and tie positions') : L('Ansicht der Schalung mit Trägern, Gurten und Ankerstellen', 'Elevation of the formwork with beams, walers and tie positions');
  return `${svgOpen('sk-front sk-hatched', W, total, label)}${P.svg()}${s}${lab}</svg>`;
}

// ---------- Einhäuptige Wand: Grundriss der Bodenplatte ----------
// Draufsicht: Wand (Beton, geschnitten) gegen das Erdreich, davor die Schalung (Schalhaut, Träger geschnitten, Gurt),
// senkrecht dazu die Stützböcke an ihren Stellen, je Bock die Anker in der Bodenplatte und hinten die Abstützung.
// Quer zur Wand z ab der Betonfläche: Anker bei X (Systemmass des Herstellers), Abstützung hinten bei X + b. Der
// schräge Anker läuft in der Platte zur Wand hin (verdeckt, gestrichelt), über der Platte zum Bock.
// Masse: längs der Wand Rand – Bockabstände – Rand und L, quer Wanddicke, X und Abstand bis zur Abstützung.
// Bock mit eigener Geometrie: Lage des Ankers schematisch (ohne Mass X).
export function slabPlanFigure(model, r) {
  const br = r.brace;
  const row = r.braceRow;
  if (!br || !row) return '';
  const P = patterns('skg');
  const Lw = r.length;
  const d = model.pressure.plan.d > 0 ? model.pressure.plan.d : 0.25;
  const fr = br.frame;
  const geo = fr && fr.geo && fr.geo.X !== undefined ? fr.geo : null;
  const shp = fr && fr.shape && geo ? fr.shape : null;
  // zF: Hinterkante der Schalung (Bock steht daran), zE: Austritt des Ankers, zR: Abstützung hinten, zB: Ende des Bocks
  let zF;
  let zE;
  let zR;
  let zB;
  if (shp) {
    zE = geo.X;
    zF = Math.max(0.06, geo.X + Math.min(...shp.boxes.map((b) => b[0])));
    zR = geo.X + shp.rear;
    zB = geo.X + Math.max(...shp.boxes.map((b) => b[1]), ...shp.bars.flatMap((b) => [b[0], b[2]]));
  } else if (geo) {
    zE = geo.X;
    zF = Math.max(0.06, geo.X - 0.05);
    zR = zE + br.b;
    zB = zR + 0.05;
  } else {
    zF = 0.3;
    zE = zF + 0.05;
    zR = zE + br.b;
    zB = zR + 0.05;
  }
  const margin = 0.35; // Platte über die Böcke hinaus
  const W = 760;
  const padL = 40;
  const padR = 150;
  const availW = W - padL - padR;
  const depth = d + zB + margin;
  const maxSc = Math.min(150, 330 / depth);
  // lange Wände mit Bruch: mindestens 70 px/m, damit die Ankerpaare je Bock lesbar bleiben
  const ax = lengthAxis({ Lw, over: margin, availW, padL, row, minSc: Math.min(70, maxSc), maxSc });
  const { sc, X, pieces } = ax;
  const padT = 26;
  const Y = (z) => padT + (d + z) * sc;
  const yW = Y(-d);
  const y0 = Y(0);
  const ySlab = Y(zB + margin);
  let s = '';
  let lab = '';
  const box = (xa, xb, za, zb, cls, fill, stroke, sw = 0.9) => pieces(xa, xb).map(([a, b]) => `<rect class="${cls}" x="${r1(X(a))}" y="${r1(Y(za))}" width="${r1(X(b) - X(a))}" height="${r1(Y(zb) - Y(za))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`).join('');
  // Bodenplatte (Ansicht von oben, ohne Schraffur), Wand im Schnitt, Erdreich dahinter
  s += box(-margin, Lw + margin, 0, zB + margin, 'sk-slab-top', HC.concrete, HC.concreteLine, 0.8);
  for (const [a, b] of pieces(0, Lw)) {
    s += `<rect class="sk-conc" x="${r1(X(a))}" y="${r1(yW)}" width="${r1(X(b) - X(a))}" height="${r1(y0 - yW)}" fill="${HC.concrete}" stroke="${HC.concreteLine}" stroke-width="1.2"/>`;
    s += `<rect x="${r1(X(a))}" y="${r1(yW)}" width="${r1(X(b) - X(a))}" height="${r1(y0 - yW)}" fill="${P.concrete()}"/>`;
    s += `<line class="sk-ground" x1="${r1(X(a))}" y1="${r1(yW)}" x2="${r1(X(b))}" y2="${r1(yW)}" stroke="${HC.ground}" stroke-width="1.4"/>`;
    let dd = '';
    for (let x = X(a) + 4; x <= X(b) - 4; x += 9) dd += `M${r1(x)},${r1(yW - 1)} l-5.5,-5.5`;
    s += `<path class="sk-comb" d="${dd}" fill="none" stroke="${HC.ground}" stroke-width="0.9" stroke-opacity="0.75"/>`;
  }
  // Schalung: Schalhaut, Träger (geschnitten), Gurt – schematisch in der Tiefe bis zF wie im Schnitt
  const k = zF / 36;
  s += box(0, Lw, 0, 5 * k, 'sk-wood', HC.wood, HC.woodLine, 0.8);
  for (const x of r.beamRow.xs) {
    if (X(x) === null) continue;
    s += box(x - 0.04, x + 0.04, 5 * k, 22 * k, 'sk-wood-face', HC.woodFace, HC.woodLine, 0.7);
  }
  s += box(-0.06, Lw + 0.06, 22 * k, zF, 'sk-steel', HC.steel, HC.steelLine, 0.9);
  // Böcke, Abstützung hinten, Anker
  const nA = br.count || 1;
  const gapA = frameGap(fr, br.cap && br.cap.base ? br.cap.base.d : null) || 0.3;
  const offs = Array.from({ length: nA }, (_, i) => (i - (nA - 1) / 2) * gapA);
  const an = br.anchor;
  const ph = ((an && an.inclined ? an.phi : 90) * Math.PI) / 180;
  const embed = anchorKind(br.cap ? br.cap.base : null).len * Math.cos(ph);
  const above = (shp ? shp.rod : 0.11) * Math.cos(ph);
  const half = Math.max(0.05, 2.5 / sc);
  const foot = Math.max(7, 0.12 * sc);
  for (const x of row.xs) {
    if (X(x) === null) continue;
    s += `<rect class="sk-post" x="${r1(X(x - half))}" y="${r1(Y(zF))}" width="${r1(X(x + half) - X(x - half))}" height="${r1(Y(zB) - Y(zF))}" fill="${C.brace}" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
    s += `<rect class="sk-steel" x="${r1(X(x) - foot)}" y="${r1(Y(zR) - 3)}" width="${r1(2 * foot)}" height="6" fill="${HC.steel}" stroke="${HC.steelLine}" stroke-width="0.9"/>`;
    for (const o of offs) {
      const cx = X(x + o);
      if (cx === null) continue;
      if (an && an.inclined) {
        s += `<line class="sk-tie-hidden" x1="${r1(cx)}" y1="${r1(Y(zE))}" x2="${r1(cx)}" y2="${r1(Y(zE - embed))}" stroke="${C.react}" stroke-width="1.3" stroke-dasharray="4 3"/>`;
        s += `<line class="sk-tie-rod" x1="${r1(cx)}" y1="${r1(Y(zE))}" x2="${r1(cx)}" y2="${r1(Y(zE + above))}" stroke="${C.react}" stroke-width="2"/>`;
      }
      s += `<circle class="sk-anchor" cx="${r1(cx)}" cy="${r1(Y(zE))}" r="3.4" fill="${C.react}"/>`;
    }
  }
  if (ax.brk) s += breakLine(ax, yW - 10, ySlab + 6);
  // Beschriftung
  const wl = L(`Wand d = ${f(d)}`, `Wall d = ${f(d)}`);
  lab += plate(X(0) + 8, (yW + y0) / 2 + 4, wl, 11) + txt(X(0) + 8, (yW + y0) / 2 + 4, wl, { size: 11, weight: '600', cls: 'sk-plan-label' });
  const xEnd = X(Lw + margin);
  lab += txt(xEnd - 6, ySlab - 6, L('Bodenplatte', 'Base slab'), { anchor: 'end', size: 11, color: C.muted, cls: 'sk-muted' });
  // Masse längs der Wand: Rand – Böcke – Rand, darunter L
  const yA = ySlab + 28;
  const yB = yA + DIM_STYLE.chainGap;
  s += hChain(yA, [0, ...row.xs, Lw], X, Y(zB));
  s += dimLine(X(0) - DIM_STYLE.lineOver, yB, X(Lw) + DIM_STYLE.lineOver, yB) + dimSlash(X(0), yB) + dimSlash(X(Lw), yB);
  s += extLine(X(0), y0 + DIM_STYLE.gap, X(0), yB + DIM_STYLE.extOver) + extLine(X(Lw), y0 + DIM_STYLE.gap, X(Lw), yB + DIM_STYLE.extOver);
  s += hText((X(0) + X(Lw)) / 2, yB, `L = ${f(Lw)}`);
  // Masse quer zur Wand rechts: Wanddicke, X (nur mit Systemmass), Abstand bis zur Abstützung; Zahlen waagrecht daneben
  const xd = xEnd + 26;
  const marks = [[-d, 0, `d = ${f(d)}`], ...(geo ? [[0, zE, `X = ${f(zE)}`]] : []), [zE, zR, L(`bis Abstützung ${f(zR - zE)}`, `to rear support ${f(zR - zE)}`)]];
  const zs = [...new Set(marks.flatMap((mk) => [mk[0], mk[1]]))];
  s += dimLine(xd, Y(Math.min(...zs)) - DIM_STYLE.lineOver, xd, Y(Math.max(...zs)) + DIM_STYLE.lineOver);
  for (const z of zs) s += dimSlash(xd, Y(z), true) + extLine(xEnd - 14, Y(z), xd + DIM_STYLE.extOver, Y(z));
  // Masszahlen nicht übereinander: jede mindestens 13 px unter der vorigen
  let yPrev = -Infinity;
  for (const [za, zb, t] of marks) {
    const yt = Math.max((Y(za) + Y(zb)) / 2 + 4, yPrev + 13);
    lab += txt(xd + 8, yt, t, { size: 11.5, color: DIM_STYLE.text, cls: 'dim-text' });
    yPrev = yt;
  }
  // Legende: Anker je Bock, Abstand, Lage
  const name = br.cap ? nm(br.cap.base.name) : L('Anker', 'anchor');
  const where = geo ? L(`Austritt X = ${f(zE)} m vor der Betonfläche`, `exit X = ${f(zE)} m in front of the concrete face`) : L('Lage am Fuss schematisch (eigener Bock)', 'position at the foot schematic (own frame)');
  const leg1 = L(`${row.n} Böcke, je ${nA} × ${name}${nA > 1 ? ` im Abstand s = ${f(gapA)} m` : ''}`, `${row.n} frames, each ${nA} × ${name}${nA > 1 ? ` at s = ${f(gapA)} m` : ''}`);
  const leg2 = `${where}${an && an.inclined ? L(`, unter ${f(an.phi, 0)}° zur Wand hin (gestrichelt: in der Platte)`, `, at ${f(an.phi, 0)}° towards the wall (dashed: inside the slab)`) : L(', senkrecht', ', vertical')}`;
  const yL = yB + 30;
  lab += txt(padL, yL, leg1, { size: 11.5, color: C.text, cls: 'sk-text' });
  lab += txt(padL, yL + 16, leg2, { size: 11, color: C.muted, cls: 'sk-muted' });
  const total = yL + 26;
  const label = L('Grundriss der Bodenplatte mit Stützböcken und Ankern', 'Plan of the base slab with brace frames and anchors');
  return `${svgOpen('sk-front sk-plan sk-slabplan sk-hatched', W, total, label)}${P.svg()}${s}${lab}</svg>`;
}

// ---------- Auftrieb ----------

export function buoyancyFigure(model, r) {
  const P = patterns('skb');
  const b = model.buoyancy;
  const W = 640;
  const H = 300;
  let s = '';
  let over = '';
  const water = b.medium === 'water';
  s += `<rect class="${water ? 'sk-water' : 'sk-conc'}" x="20" y="60" width="${W - 40}" height="${H - 90}" fill="${water ? C.water : HC.concrete}" stroke="${C.muted}" stroke-width="1"/>`;
  s += `<rect x="20" y="60" width="${W - 40}" height="${H - 90}" fill="${water ? P.water() : P.concrete()}"/>`;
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
  over += plate(xa - 66, 96, faText, 12, 'end');
  over += txt(xa - 66, 96, faText, { anchor: 'end', color: C.up, cls: 'sk-up-text', weight: '600' });
  s += arrow(xa + 60, 80, xa + 60, 250, C.react, { width: 2.4, head: 9, cls: 'sk-react' });
  const gText = `G = ${f(r.G, 3)} kN`;
  over += plate(xa + 66, 246, gText, 12);
  over += txt(xa + 66, 246, gText, { color: C.react, cls: 'sk-react-text', weight: '600' });
  over += txt(W / 2, 22, r.floats ? L(`F_res = ${f(r.res, 3)} kN nach oben – halten`, `F_res = ${f(r.res, 3)} kN upwards – hold down`) : L(`F_res = ${f(r.res, 3)} kN – Eigengewicht hält`, `F_res = ${f(r.res, 3)} kN – self-weight holds`), { anchor: 'middle', size: 14, weight: '700', color: r.floats ? C.react : C.up, cls: r.floats ? 'sk-react-text' : 'sk-up-text' });
  const label = L('Auftrieb und Eigengewicht', 'Uplift and self-weight');
  return `${svgOpen('sk-buoy sk-hatched', W, H, label)}${P.svg()}${s}${over}</svg>`;
}

// ---------- Querschnitte Träger und Gurt (Masse aus den Datenblättern) ----------
// Links der Träger im waagrechten Schnitt hinter der Schalhaut (I-Form, Gitterträger mit zwei Gurten, Kantholz),
// rechts der Gurt im senkrechten Schnitt: n Profile übereinander, Steg waagrecht (Biegung um die starke Achse),
// bei zwei Profilen Rücken an Rücken mit Spalt für den Ankerstab. Massstäblich in mm, vereinfacht ohne Radien und
// Flanschneigung; der Spalt zwischen den Profilen ist schematisch.
export function memberSectionFigure(model, r) {
  const P = patterns('skm');
  const m = model.members;
  const t = Math.max(m.sheet.t || 21, 1);
  const cat = BEAMS[m.beam.type];
  const beam = cat
    ? { name: nm(cat.name), h: cat.h, bf: cat.bf, tf: cat.tf, tw: cat.tw, lattice: !!cat.lattice }
    : m.beam.type === 'timber'
      ? { name: L('Kantholz', 'Timber'), h: m.beam.h, bf: m.beam.b, rect: true }
      : null;
  // Gurt: Walzprofil oder PERI-Riegel (2 × UPN); Doka-Riegel ohne veröffentlichten Querschnitt: nicht gezeichnet
  const wc = walerCross(m.waler.profile, m.waler.count);
  const wl = wc ? wc.prof : null;
  const n = wc ? wc.n : 1;
  const tied = model.system.kind !== 'single';
  const tie = TIES[model.system.tie && model.system.tie.type];
  const d = tie ? tie.d : 15;
  const gap = n > 1 ? Math.max(40, d + 20) : 0;
  const wlStack = wl ? n * wl.b + (n - 1) * gap : 0;
  const bh = beam ? beam.h : 200;
  const k = Math.min(0.9, 190 / Math.max(bh + t, wl ? wl.h : 0, wlStack, 120));
  const top = 34;
  let s = '';
  let over = '';
  const R = (x, y, w, h, cls, fill, stroke, sw = 0.9, extra = '') => `<rect class="${cls}" x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${extra}/>`;
  const hDim = (x1, x2, y, label) => dimLine(Math.min(x1, x2) - DIM_STYLE.lineOver, y, Math.max(x1, x2) + DIM_STYLE.lineOver, y) + dimSlash(x1, y) + dimSlash(x2, y) + hText((x1 + x2) / 2, y, label);
  const title = (x, s2) => txt(x, 16, s2, { size: 11.5, color: C.muted, cls: 'sk-muted', weight: '600' });
  const steelCls = 'sk-steel';
  const steelFill = HC.steel;
  const steelLine = HC.steelLine;

  // --- Träger: Schalhaut oben (Betonseite), Träger darunter ---
  const cx = 120;
  const yA = top + 26;
  let x1 = 250;
  let textBottom = 0; // tiefste Schriftzeile unter dem Träger (Höhe der Skizze)
  over += title(16, L('Träger – Schnitt waagrecht', 'Beam – horizontal section'));
  if (beam) {
    const bf = beam.bf * k;
    const ww = Math.max(bf * 2.4, 150);
    s += R(cx - ww / 2, yA, ww, t * k, 'sk-wood', HC.wood, HC.woodLine);
    s += `<rect x="${r1(cx - ww / 2)}" y="${r1(yA)}" width="${r1(ww)}" height="${r1(t * k)}" fill="${P.grain()}"/>`;
    over += txt(cx + ww / 2 + 4, yA + (t * k) / 2 + 4, L(`Schalhaut ${f(t, 0)} mm`, `sheathing ${f(t, 0)} mm`), { size: 10, color: C.muted, cls: 'sk-muted' });
    const yb = yA + t * k;
    const h = beam.h * k;
    if (beam.rect) {
      s += R(cx - bf / 2, yb, bf, h, 'sk-wood-face', HC.woodFace, HC.woodLine, 1);
    } else {
      const tf = beam.tf * k;
      const tw = (beam.tw || 25) * k;
      s += R(cx - bf / 2, yb, bf, tf, 'sk-wood-face', HC.woodFace, HC.woodLine, 1);
      s += R(cx - bf / 2, yb + h - tf, bf, tf, 'sk-wood-face', HC.woodFace, HC.woodLine, 1);
      if (beam.lattice) {
        // Gitterträger: Streben zwischen den Gurten (im Schnitt nur angedeutet)
        s += `<path class="sk-wood-line" d="M${r1(cx - tw / 2)},${r1(yb + tf)} V${r1(yb + h - tf)} M${r1(cx + tw / 2)},${r1(yb + tf)} V${r1(yb + h - tf)}" stroke="${HC.woodLine}" stroke-width="0.9" stroke-dasharray="4 3"/>`;
      } else {
        s += R(cx - tw / 2, yb + tf, tw, h - 2 * tf, 'sk-wood', HC.wood, HC.woodLine, 1, beam.tw ? '' : ' stroke-dasharray="3 2"');
      }
      s += hDim(cx - bf / 2, cx + bf / 2, yb + h + 16, f(beam.bf, 0));
      if (beam.tw) over += txt(cx + tw / 2 + 4, yb + h / 2 + 4, `t_w = ${f(beam.tw, 1).replace(/\.0$/, '')}`, { size: 10, color: C.muted, cls: 'sk-muted' });
      over += txt(cx + bf / 2 + 6, yb + tf / 2 + 4, f(beam.tf, 0), { size: 10, color: C.muted, cls: 'sk-muted' });
    }
    if (beam.rect) s += hDim(cx - bf / 2, cx + bf / 2, yb + h + 16, f(beam.bf, 0));
    s += vDim(cx - ww / 2 + 2, yb, yb + h, `h = ${f(beam.h, 0)}`, cx - bf / 2);
    const note = beam.lattice ? L('Gitterträger: Gurte und Streben', 'lattice girder: chords and struts') : !beam.rect && !beam.tw ? L('Stegdicke im Datenblatt nicht angegeben', 'web thickness not given in the data sheet') : '';
    over += txt(16, yb + h + 40, beam.name, { size: 10.5, color: C.text, cls: 'sk-text', weight: '600' });
    if (note) over += txt(16, yb + h + 54, note, { size: 10, color: C.muted, cls: 'sk-muted' });
    textBottom = yb + h + (note ? 54 : 40);
    x1 = Math.max(250, cx + ww / 2 + 100);
  } else {
    over += txt(16, yA + 20, L('eigene Werte: kein Querschnitt', 'custom values: no cross-section'), { size: 10.5, color: C.muted, cls: 'sk-muted' });
  }

  // --- Gurt: Schalhaut und Träger links (senkrecht), Profile rechts davon ---
  const x0 = x1 + 20;
  over += txt(x0, 16, L('Gurt – Schnitt senkrecht', 'Waler – vertical section'), { size: 11.5, color: C.muted, cls: 'sk-muted', weight: '600' });
  let W = x0 + 200;
  let Hh = Math.max(yA + bh * k + 70, textBottom + 8);
  if (wl) {
    const hw = wl.h * k;
    const span = Math.max(wlStack * k + 50, 120);
    const yTop = yA;
    const xs = x0 + 10;
    s += R(xs, yTop, t * k, span, 'sk-wood', HC.wood, HC.woodLine);
    s += R(xs + t * k, yTop, bh * k, span, 'sk-wood-face', HC.woodFace, HC.woodLine);
    const xw = xs + t * k + bh * k;
    const yc = yTop + span / 2;
    const y0w = yc - (wlStack * k) / 2;
    const isU = /^U/.test(wl.name);
    let tieLabel = null;
    for (let i = 0; i < n; i++) {
      const ya = y0w + i * (wl.b + gap) * k;
      const b = wl.b * k;
      const tw = wl.tw * k;
      const tf = wl.tf * k;
      let d2;
      if (isU) {
        // obere Hälfte: Flansche nach oben, Steg unten am Spalt; untere Hälfte umgekehrt
        const up = i < n / 2 || n === 1;
        const yw = up ? ya + b - tw : ya;
        const yf0 = ya;
        d2 = `M${r1(xw)},${r1(yw)} h${r1(hw)} v${r1(tw)} h${r1(-hw)} Z`;
        d2 += `M${r1(xw)},${r1(yf0)} h${r1(tf)} v${r1(b)} h${r1(-tf)} Z`;
        d2 += `M${r1(xw + hw - tf)},${r1(yf0)} h${r1(tf)} v${r1(b)} h${r1(-tf)} Z`;
      } else {
        const yw = ya + b / 2 - tw / 2;
        d2 = `M${r1(xw + tf)},${r1(yw)} h${r1(hw - 2 * tf)} v${r1(tw)} h${r1(-(hw - 2 * tf))} Z`;
        d2 += `M${r1(xw)},${r1(ya)} h${r1(tf)} v${r1(b)} h${r1(-tf)} Z`;
        d2 += `M${r1(xw + hw - tf)},${r1(ya)} h${r1(tf)} v${r1(b)} h${r1(-tf)} Z`;
      }
      s += `<path class="${steelCls}" d="${d2}" fill="${steelFill}" stroke="${steelLine}" stroke-width="0.9"/>`;
    }
    if (tied) {
      const yt = n > 1 ? y0w + (wl.b * k) + (gap * k) / 2 : yc;
      const xe = xw + hw;
      // Ankerstab: neben dem Träger (hier verdeckt, gestrichelt), sichtbar im Spalt zwischen den Profilen
      const sw = r1(Math.min(Math.max(2, d * k), gap * k * 0.6 || 6));
      s += `<line class="sk-tie-hidden" x1="${r1(xs - 14)}" y1="${r1(yt)}" x2="${r1(xw)}" y2="${r1(yt)}" stroke="${C.react}" stroke-width="1.4" stroke-dasharray="5 3"/>`;
      s += `<line class="sk-tie-rod" x1="${r1(xw)}" y1="${r1(yt)}" x2="${r1(xe + 34)}" y2="${r1(yt)}" stroke="${C.react}" stroke-width="${sw}"/>`;
      s += R(xe, yt - 22, 5, 44, 'sk-steel', HC.steel, steelLine, 1);
      s += R(xe + 5, yt - 9, 12, 18, 'sk-steel-dark', steelLine, steelLine, 1);
      tieLabel = { y: yt + 4, text: tie ? nm(tie.name) : L('Ankerstab', 'tie rod') };
    }
    s += hDim(xw, xw + hw, y0w - 14, f(wl.h, 0));
    const ya0 = y0w;
    const xd = xw + hw + (tied ? 52 : 18);
    s += vDim(xd, ya0, ya0 + wl.b * k, f(wl.b, 0), xw + hw);
    // Name des Ankerstabs rechts vom Mass, damit nichts überlappt
    let xr = xd + 8;
    if (tieLabel) {
      over += txt(xd + 10, tieLabel.y, tieLabel.text, { size: 10, color: C.react, cls: 'sk-react-text' });
      xr = xd + 14 + textWidth(tieLabel.text, 10);
    }
    const lab = `${wc.maker ? `${m.waler.profile} = ` : ''}${n > 1 ? `${n} × ` : ''}${wl.name}: h = ${f(wl.h, 0)}, b = ${f(wl.b, 0)}, t_w = ${f(wl.tw, 1).replace(/\.0$/, '')}, t_f = ${f(wl.tf, 1).replace(/\.0$/, '')} mm`;
    over += txt(x0, yTop + span + 22, lab, { size: 10.5, color: C.text, cls: 'sk-text', weight: '600' });
    const simp = L('vereinfacht: ohne Radien und Flanschneigung, Spalt schematisch', 'simplified: no radii or flange taper, gap schematic');
    over += txt(x0, yTop + span + 36, simp, { size: 10, color: C.muted, cls: 'sk-muted' });
    W = Math.max(xr + 12, x0 + textWidth(lab, 10.5) + 10, x0 + textWidth(simp, 10) + 10);
    Hh = Math.max(Hh, yTop + span + 46);
  } else {
    const doka = /^Doka /.test(m.waler.profile);
    over += txt(x0, yA + 20, doka ? L(`${m.waler.profile}: kein Querschnitt veröffentlicht`, `${m.waler.profile}: no section published`) : L('Profil nicht gefunden', 'profile not found'), { size: 10.5, color: C.muted, cls: 'sk-muted' });
  }
  const label = L('Querschnitte von Träger und Gurt mit Massen aus den Datenblättern', 'Cross-sections of beam and waler with dimensions from the data sheets');
  return `${svgOpen('sk-members sk-hatched', Math.ceil(W), Hh, label)}${P.svg()}${s}${over}</svg>`;
}
