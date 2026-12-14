// Zeichnungen der grafischen Statik als SVG-Strings (ohne DOM): Krafteck eines Knotens, auf Wunsch mit dem
// freigeschnittenen Knoten daneben (Skript S. 5.11 „Beispiel am Knoten B“), und Cremonaplan mit Lageplan und
// Feldbezeichnungen (Bow'sche Notation). Die Daten liefert cremona.js.
//
// Massstab: 1 cm der Zeichnung (bei 100 %, 96 px pro Zoll) entspricht `scale` kN. Ohne Vorgabe (opts.scale) wird
// ein runder Massstab gewählt (feine Stufen, niceScale), mit dem die Figur in opts.width und die verfügbare Höhe passt.
// Die Höhe wächst mit der Breite; am Bildschirm (opts.viewHeight, Fensterhöhe in CSS-px) auch über 480/560 px hinaus,
// bis der Plan etwa 80 % der Fensterhöhe füllt: So wird er im breiten Fenster grösser, wie die Skizze. Der Lageplan hat
// die Höhenregel der Skizze (sketchMaxHeight). Ein Massstabsbalken stimmt bei jedem Zoom.
// Grösse wie die Systemskizze (js/figure.js): Die Zeichnung wird für die Breite opts.width neu angeordnet (nicht als
// Bild gestreckt) und ist nie breiter (ausser bei einem festen Massstab, der nicht passt): So bleibt die Schrift in
// Originalgrösse (mindestens 11 px). Mit dem Schrift-Zoom der Seite (opts.fontScale, sonst der CSS-Zoom auf <html>)
// wachsen Schrift und Pfeile halb so stark mit wie in der Skizze: Die Zeichnung wird um textGrow schmaler angeordnet
// und um denselben Faktor grösser gezeigt (width/height-Attribute, viewBox in Zeichnungseinheiten). Schmal (unter
// 520 px durch den Schrift-Zoom, Handy) steht der freigeschnittene Knoten über dem Krafteck, Titel brechen um, und
// der Cremonaplan zeigt nur die Namen (Werte stehen in der Tabelle).
// Zeichenstil (opts.style, js/sketch-style.js) wie die Skizze: Papier, Farben, Schrift, Strichstärken; der Lageplan
// zeichnet Stäbe, Knoten und Pfeile mit denselben Bausteinen wie die Skizze (Druckstab als Band usw.).
// Farben (js/colors.js, gleich wie in der Skizze), opts.colorBy:
// - 'sign' (Standard): Zug türkis, Druck korallrot (Farben der Desktop-App, Schrift dunkler), Nullstab grau, Lasten
//   dunkel, Reaktionen grün; Hilfslinien (Wirkungslinien der gesuchten Kräfte) neutral grau;
// - 'bar' (wie im Kurs): jeder Stab in seiner Farbe barColor(Index) bzw. dunkel barColorDark(Index), gleich in Lage-
//   und Kräfteplan; Lasten und Lagerkräfte orange (BAR_MODE_LOAD); Zug/Druck steht dann im Text („(Druck)“ bzw.
//   Vorzeichen) und in der Pfeilrichtung am Knoten.
// Jede Gruppe setzt `color`; Linien, Spitzen und Texte zeichnen mit currentColor. Die festen Farben stehen als
// CSS-Variablen (--ff-…) im eingebetteten Stil, der sie für html[data-theme="dark"] umstellt (nur am Bildschirm und
// nicht mit Klasse print, wie css/figure.css: Druck und Bild-Export bleiben hell).
// Namen mit Index wie im Kurs: O1 → O₁, D1' → D′₁ (Strich direkt am Buchstaben), A_z → A mit z.
// Verweise wie in der Skizze: data-ref="A:<Stab-ID>", "L:<Last-ID>", "R:<Lager-Index>", "P:<Knoten-ID>".
import { L } from './i18n.js';
import { COLORS, barColor, barColorDark, BAR_MODE_LOAD } from './colors.js';
import { label as fmt, grouped, escapeHtml } from '../shared/format.js';
import { groupText } from './model.js';
import { sketchTheme, SKETCH_STYLES, fontScaleOf, textGrow, sketchMaxHeight, barBodySvg, zeroMarkSvg, nodeStrokeWidth, NODE_R } from './sketch-style.js';

export const PX_PER_CM = 96 / 2.54;
// Unter dieser Breite (px) gilt die Zeichnung als schmal (Handy)
export const NARROW = 520;

export const FORCE_COLORS = {
  ink: '#1f2933', muted: '#64748b', tension: COLORS.tension, compression: COLORS.compression, zero: COLORS.zero,
  load: COLORS.load, reaction: COLORS.reaction, external: BAR_MODE_LOAD, halo: '#ffffff',
};

const STYLE = '<style>'
  + `.ff-fig{--ff-ink:${FORCE_COLORS.ink};--ff-muted:${FORCE_COLORS.muted};--ff-zug:${FORCE_COLORS.tension};`
  + `--ff-druck:${FORCE_COLORS.compression};--ff-null:${FORCE_COLORS.zero};--ff-last:${FORCE_COLORS.load};`
  + `--ff-reak:${FORCE_COLORS.reaction};--ff-plan:${FORCE_COLORS.external};--ff-halo:#ffffff;--ff-node:#ffffff;`
  + '--ff-hilfe:#475569;--ff-hi:rgba(100,116,139,0.14);color:var(--ff-ink)}'
  + '.ff-fig .ff-ink{color:var(--ff-ink)}.ff-fig .ff-muted{color:var(--ff-muted)}.ff-fig .ff-zug{color:var(--ff-zug)}'
  + '.ff-fig .ff-druck{color:var(--ff-druck)}.ff-fig .ff-null{color:var(--ff-null)}.ff-fig .ff-last{color:var(--ff-last)}'
  + '.ff-fig .ff-reak{color:var(--ff-reak)}.ff-fig .ff-plan{color:var(--ff-plan)}.ff-fig .ff-bar{color:var(--ff-c)}'
  + '.ff-fig .ff-hilfe{color:var(--ff-hilfe)}'
  + `.ff-fig .ff-zug text{fill:${COLORS.tensionInk}}.ff-fig .ff-druck text{fill:${COLORS.compressionInk}}`
  + '.ff-fig .ff-halo{stroke:var(--ff-halo)}.ff-fig .ff-halo-bg{fill:var(--ff-halo)}.ff-fig .ff-knot{fill:var(--ff-node)}.ff-fig .ff-hi{fill:var(--ff-hi)}'
  + '@media screen{html[data-theme="dark"] .ff-fig:not(.print){--ff-ink:#e5e7eb;--ff-muted:#94a3b8;--ff-zug:#6bbcc8;'
  + '--ff-druck:#ff6a61;--ff-null:#8b98a9;--ff-last:#e5e7eb;--ff-reak:#4ade80;--ff-plan:#fb923c;'
  + '--ff-hilfe:#a3b0c2;--ff-halo:var(--card,#171d26);--ff-node:var(--card,#171d26);--ff-hi:rgba(148,163,184,0.16)}'
  + 'html[data-theme="dark"] .ff-fig:not(.print) .ff-bar{color:var(--ff-cd)}'
  + 'html[data-theme="dark"] .ff-fig:not(.print) :is(.ff-zug,.ff-druck) text{fill:currentColor}}'
  + paperCss()
  + '</style>';

// Zeichenstile (js/sketch-style.js, opts.style): Die Papierstile setzen die Farbvariablen auf ihre Tinte und bleiben
// im dunklen Farbschema hell (höhere Spezifität als die dunklen Regeln oben und in shared/app.css). „Schraffur“ hat
// die Farben von „Einfach“ und nur andere Linienstärken.
function paperCss() {
  let css = '';
  for (const key of SKETCH_STYLES) {
    const T = sketchTheme(key);
    if (!T.paper) continue;
    const p = T.pal;
    const root = `html:root .ff-fig.ff-paper.ff-style-${key}`;
    css += `${root}{--ff-ink:${p.ink};--ff-muted:${p.muted};--ff-zug:${p.tension};--ff-druck:${p.compression};--ff-null:${p.zero};`
      + `--ff-last:${p.load};--ff-reak:${p.reaction};--ff-plan:${p.planLoad};--ff-halo:${p.paper};--ff-node:${p.paper};`
      + `--ff-hilfe:${p.muted};--ff-hi:rgba(100,116,139,0.14)}`
      + `${root} .ff-bar{color:var(--ff-c)}`
      + `${root} .ff-zug text{fill:${p.tensionInk}}${root} .ff-druck text{fill:${p.compressionInk}}`;
  }
  return `${css}html:root .ff-fig.ff-paper .ff-halo{stroke:var(--ff-halo)}html:root .ff-fig.ff-paper :is(.ff-knot,.ff-paper-bg,.fw-band){fill:var(--ff-node)}html:root .ff-fig.ff-paper .ff-halo-bg{fill:var(--ff-halo)}`;
}
let TH = sketchTheme('simple');
// Faktor, um den die laufende Zeichnung grösser gezeigt wird als angeordnet (Schrift-Zoom, siehe sizing)
let GROW = 1;

// Breite: gezeigt (opts.width, mindestens min) und angeordnet (um textGrow schmaler); schmal wie die Skizze, wenn die
// gezeigte Breite durch den Schriftfaktor unter NARROW liegt. tall(base): Höhendeckel des Plans in Zeichnungseinheiten,
// base oder am Bildschirm (opts.viewHeight) bis 80 % der Fensterhöhe
const VIEW_SHARE = 0.8;
function sizing(opts, fallback, min) {
  const shown = Math.max(min, Math.round(opts.width || fallback));
  const f = fontScaleOf(opts);
  GROW = textGrow(f);
  const width = GROW === 1 ? shown : Math.max(min, Math.round(shown / GROW));
  const view = opts.viewHeight > 0 ? (VIEW_SHARE * opts.viewHeight) / GROW : 0;
  return { width, compact: shown / f < NARROW, maxHeight: opts.maxHeight > 0 ? opts.maxHeight / GROW : 0, tall: (base) => Math.max(base, view) };
}

// Klasse und Ersatzfarbe je Art
const CLASS = {
  tension: ['ff-zug', FORCE_COLORS.tension], compression: ['ff-druck', FORCE_COLORS.compression],
  zero: ['ff-null', FORCE_COLORS.zero], load: ['ff-last', FORCE_COLORS.load], reaction: ['ff-reak', FORCE_COLORS.reaction],
  external: ['ff-plan', FORCE_COLORS.external], ink: ['ff-ink', FORCE_COLORS.ink], muted: ['ff-muted', FORCE_COLORS.muted],
  // Hilfslinien (Wirkungslinien der gesuchten Kräfte): neutral, damit sie sich von Zug, Druck und Akzent abheben
  construct: ['ff-hilfe', '#475569'],
};
const group = (kind, inner, attrs = '', extra = '') => {
  const [cls, color] = CLASS[kind] || CLASS.ink;
  return `<g class="${extra ? `${extra} ` : ''}${cls}" color="${color}"${attrs}>${inner}</g>`;
};


// Farbgebung einer Zeichnung: paint(Kraft, Inhalt) setzt die Gruppe in der Farbe nach opts.colorBy.
// Kraft: Vektor aus forcePolygon, Stab oder Kraft aus cremonaPlan (kind 'bar' | 'load' | 'reaction').
function painter(opts) {
  TH = sketchTheme(opts.style);
  const T = TH;
  // schwarzweiss (Lehrbuch, Sepia): keine Farbe je Stab, Zug/Druck steht in Linienstärke und Text
  const bw = T.mono && !T.forces;
  const readOff = !!opts.readOff;
  const decimals = readOff ? 0 : (opts.decimals ?? 2);
  const byBar = opts.colorBy === 'bar';
  // Nullstab nur bei echter 0 (cremona.js: state aus N === 0; RE-1), nicht schon, wenn die Kraft gerundet 0 ergibt
  const kindOf = (it) => (it.kind === 'bar' ? it.state : it.kind);
  const paint = (it, inner, attrs = '', extra = '') => {
    if (byBar && !bw && it.kind === 'bar' && Number.isInteger(it.index)) {
      const light = barColor(it.index);
      const dark = barColorDark(it.index);
      return `<g class="${extra ? `${extra} ` : ''}ff-bar" color="${light}" style="--ff-c:${light};--ff-cd:${dark}"${attrs}>${inner}</g>`;
    }
    if (byBar && it.kind !== 'bar') return group('external', inner, attrs, extra);
    return group(kindOf(it), inner, attrs, extra);
  };
  // Wert für die Beschriftung: Stabkraft mit Vorzeichen (Zug +, Druck −), Lasten als Betrag; nach Stabfarben dazu
  // Zug/Druck im Text, „abgelesen“ ganze kN
  // FW2-12: dieselbe Schreibweise wie die Skizze, mit Einheit: „U₁ = +16.00 kN“, „D₁ = −25.61 kN“; ab 1 000 mit
  // Tausendertrennung wie in den Tabellen: „D₁ = −1 250.00 kN“
  const value = (it, { unit = true, signed = false } = {}) => {
    const kind = kindOf(it);
    const v = signed && it.kind === 'bar' && kind !== 'zero' ? it.N : it.F;
    const plus = signed && it.kind === 'bar' && kind === 'tension' ? '+' : '';
    return `${plus}${grouped(v, decimals)}${unit ? ' kN' : ''}`;
  };
  const relation = readOff ? '≙' : '=';
  const stateWord = (it) => {
    if (it.kind !== 'bar') return '';
    const kind = kindOf(it);
    if (kind === 'tension') return ` ${L('(Zug)', '(tension)')}`;
    if (kind === 'compression') return ` ${L('(Druck)', '(compression)')}`;
    return '';
  };
  // Stäbe im Lageplan: in „Tusche“ ist das Tragwerk schwarz (Kräfte bleiben farbig)
  const paintStructure = (it, inner, attrs = '', extra = '') => (T.mono && T.forces ? group(kindOf(it) === 'zero' ? 'zero' : 'ink', inner, attrs, extra) : paint(it, inner, attrs, extra));
  // Linienstärke einer Stabkraft: technische Stile zeichnen Druck breit und Zug fein (auch ohne Farbe lesbar), aus den
  // Strichstärken des Stils (Tusche kräftiger)
  const barWidth = (it, base) => {
    if (!T.tech) return base;
    const kind = kindOf(it);
    const lw = T.lw;
    return kind === 'compression' ? r1(Math.max(lw.cut + 1.2, base * 1.3)) : kind === 'tension' ? r1(lw.edge + 0.3) : r1(lw.thin + 0.5);
  };
  return { byBar, decimals, readOff, kindOf, paint, value, relation, stateWord, paintStructure, barWidth, T, bw, tech: T.tech, words: byBar || bw };
}

const r1 = (v) => Math.round(v * 10) / 10;

// Runder Massstab (kN pro cm) ≥ v: 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8 · 10^n. Die Stufen liegen höchstens ein Drittel
// auseinander, damit der Plan den Platz zu mindestens drei Vierteln füllt (mit 1, 2, 2.5, 5 oft nur zur Hälfte, und
// er wuchs im breiteren Fenster nicht mit)
export const NICE_STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
export function niceScale(v) {
  if (!(v > 0) || !Number.isFinite(v)) return 1;
  const e = Math.floor(Math.log10(v));
  for (const m of [...NICE_STEPS, 10]) {
    const s = m * Math.pow(10, e);
    if (s >= v * (1 - 1e-12)) return Number(s.toPrecision(12));
  }
  return Number((10 * Math.pow(10, e)).toPrecision(12));
}
// Zahl des Massstabs ohne angehängte Nullen, ab 1 000 mit Tausendertrennung wie in den Tabellen („1 cm ≙ 1 000 kN“)
const plainNumber = (v) => groupText(String(Number(v.toPrecision(12))));

// ---------------------------------------------------------------- Bausteine

function arrowHead(x, y, angle, head) {
  const half = head * 0.36;
  const bx = x - head * Math.cos(angle);
  const by = y - head * Math.sin(angle);
  const px = -Math.sin(angle) * half;
  const py = Math.cos(angle) * half;
  return `M${r1(x)},${r1(y)} L${r1(bx + px)},${r1(by + py)} L${r1(bx - px)},${r1(by - py)} Z`;
}

// Pfeil von (x1, y1) nach (x2, y2); die Spitze sitzt am Ende, der Schaft endet an ihrem Fuss
function arrow(x1, y1, x2, y2, width = 2, head = 10, dash = '') {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (!(len > 0.5)) return '';
  const h = Math.min(head, len * 0.6);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const ex = x2 - (h - 0.5) * Math.cos(angle);
  const ey = y2 - (h - 0.5) * Math.sin(angle);
  const d = dash ? ` stroke-dasharray="${dash}"` : '';
  return `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(ex)}" y2="${r1(ey)}" stroke="currentColor" stroke-width="${width}"${d}/>`
    + `<path d="${arrowHead(x2, y2, angle, h)}" fill="currentColor" stroke="currentColor" stroke-width="0.5"/>`;
}

const line = (x1, y1, x2, y2, width = 1.5, dash = '') => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="currentColor" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="round"/>`;

// Name in Grundzeichen und Index zerlegen: „O1“ → O + 1, „D1'“ → D′ + 1, „A_z“ → A + z; sonst null
// (reine Zahlen wie Programmnummern und Namen ohne Ziffer bleiben unverändert)
function splitName(name) {
  const t = String(name ?? '');
  let m = t.match(/^([A-Za-z]+)(\d+)(['′’]*)$/);
  if (m) return { base: m[1] + '′'.repeat(m[3].length), sub: m[2] };
  m = t.match(/^([A-Za-z]+)_\{?([A-Za-z0-9]+)\}?$/);
  if (m) return { base: m[1], sub: m[2] };
  return null;
}

// Text mit tiefgestellten Indizes. Ohne names gilt das für das erste Wort (Beschriftung „D1 = 25.61 kN“),
// mit names für jedes Wort, das ein Name aus der Liste ist (Sätze wie „Bekannt: A_z · gesucht: D1, U1.“).
// Nach einem Index setzt der nächste Textteil die Grundlinie zurück (ein leeres tspan täte das nicht).
function rich(content, size, names = null) {
  const shift = r1(size * 0.28);
  const small = r1(size * 0.78);
  let out = '';
  let lowered = false;
  const emit = (text) => {
    if (!text) return;
    if (lowered) {
      out += `<tspan dy="${-shift}">${escapeHtml(text)}</tspan>`;
      lowered = false;
    } else {
      out += escapeHtml(text);
    }
  };
  String(content).split(/(\s+)/).forEach((token, i) => {
    const m = token.match(/^(.*?)([,.;:)]*)$/);
    const core = m[1];
    const isName = names ? names.has(core) : i === 0;
    const p = isName ? splitName(core) : null;
    if (!p) {
      emit(token);
      return;
    }
    if (TH.italic) {
      out += `<tspan font-style="italic"${lowered ? ` dy="${-shift}"` : ''}>${escapeHtml(p.base)}</tspan>`;
      lowered = false;
    } else {
      emit(p.base);
    }
    out += `<tspan dy="${shift}" font-size="${small}">${escapeHtml(p.sub)}</tspan>`;
    lowered = true;
    emit(m[2]);
  });
  return out;
}

// FW2-12: farbige Beschriftungen (Stäbe, Lasten, Lagerkräfte) wie in der Skizze 11.5 px halbfett – dünne farbige
// Schrift bekommt unter Windows Farbsäume. Platz wird für 12 px normal gesucht (etwa so breit wie 11.5 px halbfett).
const LBL = { size: 11.5, weight: 600 };
const LBL_PLACE = 12;

// (Schätzung je Zeichen; das schmale Leerzeichen der Tausendertrennung U+202F ist im Browser etwa 0.14 em breit und
// zählt wie „i“ mit 0.3)
function textWidth(content, size) {
  const plain = String(content).replace(/_/g, '');
  let w = 0;
  for (const ch of plain) w += /[0-9.,−\-+ ]/.test(ch) ? 0.56 : /[ilI'′|\u202f]/.test(ch) ? 0.3 : /[mwMW≙]/.test(ch) ? 0.85 : 0.6;
  return w * size;
}

// bg: Kasten { x1, x2, y1, y2 } – liegt der Text auf einer Linie, bekommt er dort einen Grund in Kartenfarbe (der
// schmale Saum allein lässt die Linie zwischen den Zeichen durchscheinen)
// Schriftstärke wie in der Skizze: Serifenschrift (Lehrbuch, Sepia) nur normal oder fett (halbfett wirkt dort zu schwer)
const fontWeight = (weight) => (TH.serif && weight ? (weight >= 700 ? 700 : '') : weight);
function textEl(x, y, content, { size = 12, anchor = 'middle', weight = '', italic = false, names = null, bg = null } = {}) {
  const fw = fontWeight(weight);
  const extra = (fw ? ` font-weight="${fw}"` : '') + (italic ? ' font-style="italic"' : '');
  const back = bg ? `<rect class="ff-halo-bg" x="${r1(bg.x1 - 1)}" y="${r1(bg.y1)}" width="${r1(bg.x2 - bg.x1 + 2)}" height="${r1(bg.y2 - bg.y1)}" rx="3" fill="#ffffff" fill-opacity="0.92" stroke="none"/>` : '';
  return `${back}<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" font-size="${size}"${extra} fill="currentColor" class="ff-halo" stroke="#ffffff" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${rich(content, size, names)}</text>`;
}

// Text in Zeilen von höchstens maxWidth px umbrechen
function wrapText(text, size, maxWidth) {
  const lines = [];
  let current = '';
  for (const word of String(text).split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (current && textWidth(next, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Überschrift aus Teilen („ · “ dazwischen); passt ein Teil nicht mehr auf die Zeile, beginnt er eine neue
function titleLines(parts, size, maxWidth) {
  const lines = [];
  for (const part of parts) {
    const last = lines[lines.length - 1];
    const joined = last ? `${last} · ${part}` : part;
    if (last && textWidth(joined, size) * 1.06 <= maxWidth) lines[lines.length - 1] = joined;
    else lines.push(...wrapText(part, size, maxWidth / 1.06));
  }
  return lines;
}
const TITLE = 13;
const TITLE_STEP = 17;
// Überschrift halbfett, in Serifenschrift fett
const titleSvg = (x, y, lines) => group('ink', lines.map((t, i) => textEl(x, y + i * TITLE_STEP, t, { size: TITLE, anchor: 'start', weight: TH.serif ? 700 : 600 })).join(''));

// Liang–Barsky: schneidet die Strecke das Rechteck?
function segmentHitsRect(s, b) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const p = [-dx, dx, -dy, dy];
  const q = [s.x1 - b.x1, b.x2 - s.x1, s.y1 - b.y1, b.y2 - s.y1];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

// Strecke auf ein Rechteck zuschneiden (für Konstruktionslinien); null, wenn sie ausserhalb liegt
function clipLine(x1, y1, x2, y2, b) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - b.x1, b.x2 - x1, y1 - b.y1, b.y2 - y1];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  if (t0 >= t1) return null;
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

// Einfaches Ausweichen: jede Beschriftung nimmt den ersten Kandidaten mit den kleinsten Kosten (Überdeckung anderer
// Beschriftungen, Knoten und Pfeilspitzen teuer, Linien darunter billig, ausserhalb des Bilds teuer). Eine
// Beschriftung mit optional = true entfällt, wenn sie nirgends frei Platz findet; crowded zählt die übrigen, die
// trotzdem überdecken mussten.
const OVERLAP = 100;
// Raster für die Suche (LE-5): Jeder Kandidat prüfte alle Kästen und Linien – bei 200 Knoten quadratisch (Klick auf
// „Cremonaplan“ 2 s, am Handy 11 s). Kästen stehen in allen Zellen, die sie berühren; Linien in den Zellen ihrer
// Stützpunkte im Abstand SEG_STEP. Die Abfrage nimmt die Zellen um den Kasten plus SEG_STEP (jeder Punkt einer Linie
// liegt höchstens SEG_STEP/2 neben einem Stützpunkt) und prüft die Treffer in der ursprünglichen Reihenfolge – das
// Ergebnis ist dasselbe wie mit der vollen Schleife.
const CELL = 32;
const SEG_STEP = 16;
function makePlacer(bounds) {
  const boxes = [];
  const segs = [];
  const boxCells = new Map();
  const segCells = new Map();
  const key = (i, j) => i * 100003 + j;
  const addTo = (map, i, j, index) => {
    const k = key(i, j);
    const list = map.get(k);
    if (list) {
      if (list[list.length - 1] !== index) list.push(index);
    } else map.set(k, [index]);
  };
  const addBox = (box) => {
    const index = boxes.length;
    boxes.push(box);
    for (let i = Math.floor(box.x1 / CELL); i <= Math.floor(box.x2 / CELL); i++) {
      for (let j = Math.floor(box.y1 / CELL); j <= Math.floor(box.y2 / CELL); j++) addTo(boxCells, i, j, index);
    }
  };
  const addSeg = (sg) => {
    const index = segs.length;
    segs.push(sg);
    const len = Math.hypot(sg.x2 - sg.x1, sg.y2 - sg.y1);
    const n = Number.isFinite(len) ? Math.max(1, Math.ceil(len / SEG_STEP)) : 0;
    for (let k = 0; k <= n; k++) {
      const x = sg.x1 + ((sg.x2 - sg.x1) * k) / n;
      const y = sg.y1 + ((sg.y2 - sg.y1) * k) / n;
      if (Number.isFinite(x) && Number.isFinite(y)) addTo(segCells, Math.floor(x / CELL), Math.floor(y / CELL), index);
    }
  };
  // Treffer (hit(index) wahr) in den Zellen um b, jeder einmal (Marke je Abfrage), aufsteigend wie in der vollen Schleife
  const seen = { box: [], seg: [] };
  let query = 0;
  const hits = (map, marks, b, pad, hit) => {
    query++;
    const out = [];
    for (let i = Math.floor((b.x1 - pad) / CELL); i <= Math.floor((b.x2 + pad) / CELL); i++) {
      for (let j = Math.floor((b.y1 - pad) / CELL); j <= Math.floor((b.y2 + pad) / CELL); j++) {
        const list = map.get(key(i, j));
        if (!list) continue;
        for (const index of list) {
          if (marks[index] === query) continue;
          marks[index] = query;
          if (hit(index)) out.push(index);
        }
      }
    }
    return out.length > 1 ? out.sort((p, q) => p - q) : out;
  };
  const placer = {
    boxes,
    segs,
    crowded: 0,
    seg(x1, y1, x2, y2, weight = 1) {
      addSeg({ x1, y1, x2, y2, weight });
    },
    block(box) {
      addBox({ ...box, weight: 1 });
    },
    place(content, size, candidates, { optional = false } = {}) {
      const w = textWidth(content, size) + 2;
      const h = size * 1.15;
      let best = null;
      // FW2-20: eine lange Beschriftung (eigener Name bis 20 Zeichen) ragt nie seitlich aus dem Bild – passt sie in
      // den Rahmen, wird jeder Kandidat waagrecht hineingeschoben (unten und oben wächst das Bild ohnehin mit)
      const fits = bounds && w <= bounds.x2 - bounds.x1;
      candidates.forEach((c0, order) => {
        const c = fits ? { x: Math.min(Math.max(c0.x, bounds.x1 + w / 2), bounds.x2 - w / 2), y: c0.y } : c0;
        const b = { x1: c.x - w / 2, x2: c.x + w / 2, y1: c.y - h / 2, y2: c.y + h / 2 };
        let cost = order * 0.02;
        const overlaps = (k) => Math.min(b.x2, boxes[k].x2) > Math.max(b.x1, boxes[k].x1) && Math.min(b.y2, boxes[k].y2) > Math.max(b.y1, boxes[k].y1);
        for (const index of hits(boxCells, seen.box, b, 0, overlaps)) {
          const o = boxes[index];
          const ox = Math.min(b.x2, o.x2) - Math.max(b.x1, o.x1);
          const oy = Math.min(b.y2, o.y2) - Math.max(b.y1, o.y1);
          cost += OVERLAP * o.weight + ox * oy * 0.2;
        }
        for (const index of hits(segCells, seen.seg, b, SEG_STEP, (k) => segmentHitsRect(segs[k], b))) cost += 6 * segs[index].weight;
        if (bounds && (b.x1 < bounds.x1 || b.x2 > bounds.x2 || b.y1 < bounds.y1 || b.y2 > bounds.y2)) cost += 80;
        if (!best || cost < best.cost) best = { x: c.x, y: c.y, b, cost };
      });
      if (!best) return null;
      if (best.cost >= OVERLAP) {
        if (optional) return null;
        placer.crowded++;
      }
      addBox({ x1: best.b.x1 - 2, x2: best.b.x2 + 2, y1: best.b.y1 - 1, y2: best.b.y2 + 1, weight: 1, label: true });
      // liegt der Text auf einer Linie? Dann bekommt er einen Grund (textEl bg)
      const onLine = hits(segCells, seen.seg, best.b, SEG_STEP, (k) => segmentHitsRect(segs[k], best.b)).length > 0;
      return { x: best.x, y: best.y + size * 0.36, box: best.b, bg: onLine ? best.b : null };
    },
  };
  return placer;
}

// Kandidaten neben einer Strecke: zuerst auf der bevorzugten Seite (Normale n), in der Mitte, dann weiter weg
function segCandidates(x1, y1, x2, y2, nx, ny, content, size, gap = 4) {
  const w = textWidth(content, size) + 2;
  const h = size * 1.15;
  const out = [];
  for (const extra of [0, 9, 20, 34]) {
    for (const side of [1, -1]) {
      for (const t of [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86]) {
        const e = (Math.abs(nx) * w) / 2 + (Math.abs(ny) * h) / 2 + gap + extra;
        out.push({ x: x1 + t * (x2 - x1) + side * nx * e, y: y1 + t * (y2 - y1) + side * ny * e });
      }
    }
  }
  return out;
}

// Kandidaten rund um einen Punkt, zuerst in Richtung (dx, dy)
function pointCandidates(x, y, content, size, dx = 0, dy = -1, gap = 5) {
  const w = textWidth(content, size) + 2;
  const h = size * 1.15;
  const base = Math.atan2(dy, dx);
  const out = [];
  for (const extra of [0, 8, 18, 30]) {
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const a = base + (k * Math.PI) / 4;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const e = (Math.abs(ux) * w) / 2 + (Math.abs(uy) * h) / 2 + gap + extra;
      out.push({ x: x + ux * e, y: y + uy * e });
    }
  }
  return out;
}

// Normale einer Strecke, die vom Punkt (cx, cy) weg zeigt (Beschriftung aussen am Krafteck)
function outward(x1, y1, x2, y2, cx, cy) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  let nx = -(y2 - y1) / len;
  let ny = (x2 - x1) / len;
  if (nx * ((x1 + x2) / 2 - cx) + ny * ((y1 + y2) / 2 - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

// Liegen zwei Strecken auf derselben Geraden und überdecken sich (mehr als 2 px)?
function overlapsOnLine(a, b) {
  const dx = a.x2 - a.x1;
  const dy = a.y2 - a.y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0.5)) return false;
  const dist = (x, y) => Math.abs(dx * (y - a.y1) - dy * (x - a.x1)) / len;
  if (dist(b.x1, b.y1) > 1 || dist(b.x2, b.y2) > 1) return false;
  const t = (x, y) => (dx * (x - a.x1) + dy * (y - a.y1)) / len;
  const lo = Math.max(0, Math.min(t(b.x1, b.y1), t(b.x2, b.y2)));
  const hi = Math.min(len, Math.max(t(b.x1, b.y1), t(b.x2, b.y2)));
  return hi - lo > 2;
}

// Massstabsbalken mit Text „Massstab 1 cm ≙ … kN“; der Text steht rechts daneben oder, wenn er nicht passt, darunter
function scaleBar(x, y, kNPerCm, maxWidth) {
  let cm = 1;
  for (const n of [4, 3, 2]) {
    if (n * PX_PER_CM <= Math.min(180, maxWidth * 0.45)) {
      cm = n;
      break;
    }
  }
  const len = cm * PX_PER_CM;
  let out = line(x, y, x + len, y, 1.6);
  for (let i = 0; i <= cm; i++) {
    const tx = x + i * PX_PER_CM;
    out += line(tx, y - (i === 0 || i === cm ? 5 : 3), tx, y + (i === 0 || i === cm ? 5 : 3), 1.2);
  }
  out += textEl(x, y + 17, '0', { size: 11 });
  out += textEl(x + len, y + 17, `${plainNumber(cm * kNPerCm)} kN`, { size: 11 });
  const caption = L(`Massstab 1 cm ≙ ${plainNumber(kNPerCm)} kN`, `Scale 1 cm ≙ ${plainNumber(kNPerCm)} kN`);
  const beside = len + 16 + textWidth(caption, 12) <= maxWidth;
  out += beside ? textEl(x + len + 16, y + 4, caption, { size: 12, anchor: 'start' }) : textEl(x, y + 34, caption, { size: 12, anchor: 'start' });
  return { svg: group('ink', out, ' data-scale="1"'), height: beside ? 22 : 40 };
}

// Legende: kurze Linie in der Farbe und Text; bricht um, wenn die Breite nicht reicht. Liefert die Höhe.
// widthOf(kind): Linienstärke wie im Plan (technische Stile: Druck breit, Zug fein), sonst 3 px
function legend(x, y, kinds, note, maxWidth, widthOf = null) {
  const names = {
    tension: L('Zug', 'Tension'), compression: L('Druck', 'Compression'), zero: L('Nullstab', 'Zero-force bar'),
    load: L('Last', 'Load'), reaction: L('Lagerkraft', 'Support reaction'), external: L('Last / Lagerkraft', 'Load / reaction'),
  };
  let out = '';
  let cx = x;
  let cy = y;
  const fit = (w) => {
    if (cx > x && cx + w > x + maxWidth) {
      cx = x;
      cy += 17;
    }
  };
  for (const kind of kinds) {
    const t = names[kind];
    const w = 23 + textWidth(t, 11.5);
    fit(w);
    const sw = widthOf ? widthOf(kind) : 3;
    out += group(kind, line(cx, cy - 4, cx + 18, cy - 4, sw) + textEl(cx + 23, cy, t, { size: 11.5, anchor: 'start' }));
    cx += w + 16;
  }
  if (note) {
    for (const part of wrapText(note.text, 11.5, maxWidth)) {
      fit(textWidth(part, 11.5));
      out += group(note.kind, textEl(cx, cy, part, { size: 11.5, anchor: 'start', names: note.names }));
      cx += textWidth(part, 11.5) + 16;
    }
  }
  return { svg: out, height: cy - y + 17 };
}

// Legende je nach Farbgebung: nach Vorzeichen die vorkommenden Arten, nach Stäben Hinweis und Orange für äussere Kräfte
function legendFor(P, x, y, items, maxWidth, zeroNote) {
  const widthOf = P.tech ? (kind) => (kind === 'tension' || kind === 'compression' ? P.barWidth({ kind: 'bar', state: kind, F: 1 }, 2.4) : 2.4) : null;
  if (P.byBar && !P.bw) {
    const kinds = items.some((it) => it.kind !== 'bar') ? ['external'] : [];
    const text = L('Stäbe in ihrer Farbe wie im Lageplan', 'Bars in their colour as in the space diagram');
    const first = legend(x, y, kinds, { kind: 'muted', text }, maxWidth);
    if (!zeroNote) return first;
    const second = legend(x, y + first.height, [], zeroNote, maxWidth);
    return { svg: first.svg + second.svg, height: first.height + second.height };
  }
  const kinds = [];
  for (const kind of ['tension', 'compression', 'load', 'reaction']) if (items.some((it) => P.kindOf(it) === kind)) kinds.push(kind);
  // schwarzweiss nach Stäben: Lasten und Lagerkräfte sind eine Art (wie im farbigen Plan orange)
  if (P.byBar) {
    const both = kinds.filter((kind) => kind === 'tension' || kind === 'compression');
    if (kinds.length > both.length) both.push('external');
    return legend(x, y, both, zeroNote, maxWidth, widthOf);
  }
  return legend(x, y, kinds, zeroNote, maxWidth, widthOf);
}

function wrapSvg(width, y0, height, body, extraClass = '') {
  const w = Math.ceil(width);
  const h = Math.ceil(height);
  const T = TH;
  const cls = `ff-fig${extraClass ? ` ${extraClass}` : ''}${T.tech ? ` ff-tech ff-style-${T.key}` : ''}${T.paper ? ' ff-paper' : ''}`;
  const paper = T.paper ? `<rect class="ff-paper-bg" x="0" y="${r1(y0)}" width="${w}" height="${h}" fill="${T.pal.paper}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 ${r1(y0)} ${w} ${h}" width="${Math.round(w * GROW)}" height="${Math.round(h * GROW)}" color="${T.tech ? T.pal.ink : FORCE_COLORS.ink}" font-family="${T.font}">${STYLE}${paper}${body}</svg>`;
}

// ---------------------------------------------------------------- Krafteck eines Knotens

// opts: width (px, Standard 640), scale (kN pro cm; leer = automatisch), decimals (2), withNode (freigeschnittener Knoten
// links daneben, schmal darüber), maxHeight (px für das Krafteck), viewHeight (Fensterhöhe in CSS-px: Krafteck darf bis
// 80 % davon hoch werden), fontScale (Schrift-Zoom), colorBy ('sign' | 'bar'), readOff (abgelesen:
// ganze kN mit ≙). Liefert { svg, scale (kN pro cm), pxPerKN, width, height, crowded (Beschriftungen, die überdecken) }.
export function drawForcePolygon(data, opts = {}) {
  if (!data || !data.ok) return { svg: '', scale: null, pxPerKN: null };
  const P = painter(opts);
  const size = sizing(opts, 640, 260);
  const width0 = size.width;
  const withNode = !!opts.withNode;
  const narrow = size.compact;
  const stacked = withNode && narrow;
  const nodeW = withNode && !stacked ? Math.round(Math.min(300, Math.max(200, width0 * 0.36))) : 0;
  const M = narrow ? 50 : 64;
  const tiny = Math.max(data.scale, 1e-12) * 1e-9;
  const step = data.step && data.step.construct && data.step.construct.possible ? data.step.construct : null;

  // Kopf (bricht um, wenn er nicht in die Breite passt); eine andere Reihenfolge (polygonVariants) steht im Titel
  const sense = data.variant ? L('andere Reihenfolge', 'other order') : data.clockwise ? L('im Uhrzeigersinn', 'clockwise') : L('gegen den Uhrzeigersinn', 'anticlockwise');
  const head = titleLines([L(`Krafteck zu Knoten ${data.label}`, `Force polygon for node ${data.label}`), sense], TITLE, width0 - 16);
  const headH = 18 + (head.length - 1) * TITLE_STEP + 10;
  // Freischnitt: links neben dem Krafteck oder (schmal) darüber
  const R = withNode ? (stacked ? Math.min(width0 / 2 - 52, 76) : Math.min(nodeW / 2 - 44, 96)) : 0;
  const nodeH = stacked ? 2 * R + 92 : 0;

  // Ausdehnung des Kraftecks in kN
  const pts = data.points.slice();
  if (step && step.meet) pts.push(step.meet);
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const spanX = Math.max(maxX - minX, tiny);
  const spanZ = Math.max(maxZ - minZ, tiny);
  const availW = Math.max(120, width0 - nodeW - 2 * M);
  const availH = size.maxHeight || Math.max(160, Math.min(size.tall(480), availW * 0.95));
  const kNPerCm = opts.scale > 0 ? opts.scale : niceScale((Math.max(spanX / availW, spanZ / availH) || 1) * PX_PER_CM);
  const k = PX_PER_CM / kNPerCm;
  const polyW = (maxX - minX) * k;
  const polyH = (maxZ - minZ) * k;
  // Nur ein vorgegebener Massstab, der nicht passt, macht die Zeichnung breiter
  const width = opts.scale > 0 ? Math.max(width0, nodeW + 2 * M + polyW) : width0;
  const panelX = nodeW;
  const panelW = width - nodeW;
  const top = headH + nodeH;
  // FW2-21: oben wenig Rand (Beschriftungen über dem Krafteck finden trotzdem Platz), unten Platz für „Start“
  const MT = narrow ? 26 : 30;
  const MB = narrow ? 40 : 44;
  const bodyH = Math.max(polyH + MT + MB, withNode && !stacked ? 2 * R + 124 : 0);
  const x0 = panelX + (panelW - polyW) / 2;
  const y0 = top + MT + (bodyH - (polyH + MT + MB)) / 2;
  const X = (x) => x0 + (x - minX) * k;
  const Y = (z) => y0 + (maxZ - z) * k;
  const placer = makePlacer({ x1: panelX + 2, x2: width - 2, y1: top, y2: top + bodyH });

  const parts = [titleSvg(8, 18, head)];
  const labels = [];

  // Konstruktion des Knotenschritts: Wirkungslinien der gesuchten Kräfte durch P und durch den Startpunkt
  if (step) {
    const clip = { x1: panelX + 6, x2: width - 6, y1: top + 4, y2: top + bodyH - 4 };
    const far = (Math.hypot(spanX, spanZ) + 60 / k) * 1.5;
    step.lines.forEach((ln) => {
      const v = data.vectors.find((it) => it.key === ln.key);
      const [px, pz] = ln.through;
      const seg = clipLine(X(px - far * ln.dir[0]), Y(pz - far * ln.dir[1]), X(px + far * ln.dir[0]), Y(pz + far * ln.dir[1]), clip);
      if (!seg) return;
      placer.seg(...seg, 0.3);
      parts.push(group('construct', line(...seg, 1.3, '6 4'), ` data-ref="${v ? v.ref : ''}" data-construct="1"`));
    });
    if (step.meet) parts.push(group('ink', `<circle cx="${r1(X(step.meet[0]))}" cy="${r1(Y(step.meet[1]))}" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/>`));
  }

  // Krafteck: Pfeile in Umlaufrichtung
  const cx = X(data.points.reduce((s, p) => s + p[0], 0) / data.points.length);
  const cy = Y(data.points.reduce((s, p) => s + p[1], 0) / data.points.length);
  const drawn = data.vectors.filter((v) => v.F > tiny);
  for (const v of drawn) {
    const [x1, y1, x2, y2] = [X(v.from[0]), Y(v.from[1]), X(v.to[0]), Y(v.to[1])];
    placer.seg(x1, y1, x2, y2, 1);
    placer.block({ x1: x2 - 6, x2: x2 + 6, y1: y2 - 6, y2: y2 + 6 });
    parts.push(P.paint(v, arrow(x1, y1, x2, y2, 2.8, 12), ` data-ref="${v.ref}" data-key="${v.key}"${v.known ? '' : ' data-unknown="1"'}`));
  }
  for (const p of data.points) parts.push(group('ink', `<circle cx="${r1(X(p[0]))}" cy="${r1(Y(p[1]))}" r="2.2" fill="currentColor"/>`));
  // Startpunkt
  const sx = X(data.points[0][0]);
  const sy = Y(data.points[0][1]);
  parts.push(group('ink', `<circle cx="${r1(sx)}" cy="${r1(sy)}" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/>`, ' data-start="1"'));
  placer.block({ x1: sx - 7, x2: sx + 7, y1: sy - 7, y2: sy + 7 });
  // Schlussfehler sichtbar machen (sollte nie vorkommen)
  if (!data.closed) {
    const last = data.points[data.points.length - 1];
    parts.push(group('compression', line(X(last[0]), Y(last[1]), sx, sy, 1.4, '3 3')));
  }
  for (const v of drawn) {
    const [x1, y1, x2, y2] = [X(v.from[0]), Y(v.from[1]), X(v.to[0]), Y(v.to[1])];
    const [nx, ny] = outward(x1, y1, x2, y2, cx, cy);
    const content = `${v.label} ${P.relation} ${P.value(v, { signed: true })}${P.words ? P.stateWord(v) : ''}`;
    const at = placer.place(content, LBL_PLACE, segCandidates(x1, y1, x2, y2, nx, ny, content, LBL_PLACE));
    labels.push(P.paint(v, textEl(at.x, at.y, content, { ...LBL, bg: at.bg }), ` data-ref="${v.ref}"`, 'lbl'));
  }
  const startText = L('Start', 'Start');
  const sAt = placer.place(startText, 11, pointCandidates(sx, sy, startText, 11, -1, 1, 8), { optional: true });
  if (sAt) labels.push(group('muted', textEl(sAt.x, sAt.y, startText, { size: 11 })));

  // Freigeschnittener Knoten mit den Kraftrichtungen
  let freeCrowded = 0;
  if (withNode) {
    const fb = freeBody(data, stacked ? { x: width / 2, y: headH + R + 32, R, P, half: width / 2 - 4 } : { x: nodeW / 2, y: Math.min(Math.max(y0 + polyH / 2, top + R + 34), top + bodyH - R - 50), R, P, half: nodeW / 2 - 4 });
    parts.push(fb.svg);
    freeCrowded = fb.crowded;
  }

  // Fuss: Massstab, Legende mit Nullstäben, Knotenschritt in Worten
  let fy = top + bodyH + 20;
  // Massstab und Legende an der linken Kante des Kraftecks (FW2-21)
  const footX = Math.max(stacked || !withNode ? 10 : panelX + 10, Math.min(x0, width - 10 - 300));
  const footW = width - footX - 10;
  const bar = scaleBar(footX, fy, kNPerCm, footW);
  parts.push(bar.svg);
  fy += bar.height + 12;
  const zero = data.vectors.filter((v) => v.kind === 'bar' && P.kindOf(v) === 'zero').map((v) => v.label);
  const zeroNote = zero.length ? { kind: 'zero', names: new Set(zero), text: L(`Nullstab (Länge 0): ${zero.join(', ')}`, `Zero-force bar (length 0): ${zero.join(', ')}`) } : null;
  const leg = legendFor(P, footX, fy, drawn, footW, zeroNote);
  parts.push(leg.svg);
  fy += leg.height;
  if (data.step) {
    const names = new Set(data.vectors.map((v) => v.label));
    const lines = wrapText(stepText(data), 11.5, width - 20);
    lines.forEach((text, i) => parts.push(group('muted', textEl(10, fy + 6 + i * 15, text, { size: 11.5, anchor: 'start', names }), ' data-step-note="1"')));
    fy += lines.length * 15 + 6;
  }
  const height = fy + 4;
  const yMin = Math.min(0, ...placer.boxes.map((b) => b.y1 - 4));
  const yMax = Math.max(height, ...placer.boxes.map((b) => b.y2 + 4));
  const svg = wrapSvg(width, yMin, yMax - yMin, parts.join('') + labels.join(''), 'ff-polygon');
  // width, height: gezeigte Grösse (px); pxPerKN in Zeichnungseinheiten
  return { svg, scale: kNPerCm, pxPerKN: k, width: Math.round(Math.ceil(width) * GROW), height: Math.round(Math.ceil(yMax - yMin) * GROW), crowded: placer.crowded + freeCrowded };
}

// Kleines Bild eines Kraftecks für die Auswahl anderer Reihenfolgen (js/app.js, Fenster „Andere Reihenfolge“): nur
// Pfeile, Startpunkt und Namen, im Zeichenstil der Skizze (Papier, Farben, Schrift). Feste Grösse opts.width ×
// opts.height (Standard 220 × 160 px; die Seite skaliert das Bild auf die Breite der Kachel), Namen 11 px, ohne
// Massstab: Jedes Bild füllt seinen Rahmen. Liefert { svg, crowded }.
export function drawPolygonThumb(data, opts = {}) {
  if (!data || !data.ok) return { svg: '', crowded: 0 };
  // Ragt eine Beschriftung aus dem Bild (am Handy oben abgeschnitten, ZE-15), mit entsprechend grösserem Rand neu zeichnen
  let out = thumbOnce(data, opts, 24);
  for (let i = 0; i < 3 && out.over > 0.5; i++) out = thumbOnce(data, opts, out.margin + out.over + 2);
  return { svg: out.svg, crowded: out.crowded };
}

function thumbOnce(data, opts, M) {
  const P = painter(opts);
  GROW = 1;
  const W = Math.round(opts.width || 220);
  const H = Math.round(opts.height || 160);
  const tiny = Math.max(data.scale, 1e-12) * 1e-9;
  const xs = data.points.map((p) => p[0]);
  const zs = data.points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const k = Math.max(1e-9, Math.min((W - 2 * M) / Math.max(maxX - minX, tiny), (H - 2 * M) / Math.max(maxZ - minZ, tiny)));
  const x0 = (W - (maxX - minX) * k) / 2;
  const y0 = (H - (maxZ - minZ) * k) / 2;
  const X = (x) => x0 + (x - minX) * k;
  const Y = (z) => y0 + (maxZ - z) * k;
  const placer = makePlacer({ x1: 2, x2: W - 2, y1: 2, y2: H - 2 });
  const parts = [];
  const labels = [];
  const drawn = data.vectors.filter((v) => v.F > tiny);
  for (const v of drawn) {
    const [x1, y1, x2, y2] = [X(v.from[0]), Y(v.from[1]), X(v.to[0]), Y(v.to[1])];
    placer.seg(x1, y1, x2, y2, 1);
    placer.block({ x1: x2 - 5, x2: x2 + 5, y1: y2 - 5, y2: y2 + 5 });
    parts.push(P.paint(v, arrow(x1, y1, x2, y2, 2.2, 9)));
  }
  const sx = X(data.points[0][0]);
  const sy = Y(data.points[0][1]);
  parts.push(group('ink', `<circle cx="${r1(sx)}" cy="${r1(sy)}" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/>`, ' data-start="1"'));
  placer.block({ x1: sx - 6, x2: sx + 6, y1: sy - 6, y2: sy + 6 });
  const cx = X(data.points.reduce((s, p) => s + p[0], 0) / data.points.length);
  const cy = Y(data.points.reduce((s, p) => s + p[1], 0) / data.points.length);
  let over = 0;
  for (const v of drawn) {
    const [x1, y1, x2, y2] = [X(v.from[0]), Y(v.from[1]), X(v.to[0]), Y(v.to[1])];
    const [nx, ny] = outward(x1, y1, x2, y2, cx, cy);
    const at = placer.place(v.label, 11, segCandidates(x1, y1, x2, y2, nx, ny, v.label, 11, 3));
    over = Math.max(over, -at.box.x1, at.box.x2 - W, -at.box.y1, at.box.y2 - H);
    labels.push(P.paint(v, textEl(at.x, at.y, v.label, { size: 11, weight: LBL.weight, bg: at.bg })));
  }
  return { svg: wrapSvg(W, 0, H, parts.join('') + labels.join(''), 'ff-thumb'), crowded: placer.crowded, over, margin: M };
}

// Text zum Knotenschritt: was bekannt ist, was gesucht ist und wie man das Krafteck schliesst
function stepText(data) {
  const name = (key) => {
    const v = data.vectors.find((it) => it.key === key);
    return v ? v.label : key;
  };
  const known = data.step.known.map(name).join(', ') || '–';
  const unknown = data.step.unknown.map(name);
  const head = L(`Bekannt: ${known} · gesucht: ${unknown.join(', ') || '–'}.`, `Known: ${known} · unknown: ${unknown.join(', ') || '–'}.`);
  const c = data.step.construct;
  if (!c) return `${head} ${L('Alle Kräfte bekannt: Das Krafteck ist die Kontrolle.', 'All forces known: the polygon is the check.')}`;
  if (!c.possible && c.reason === 'tooMany') return `${head} ${L('Mehr als zwei Unbekannte – an diesem Knoten allein nicht lösbar.', 'More than two unknowns – not solvable at this node alone.')}`;
  if (!c.possible) return `${head} ${L('Die Richtungen der gesuchten Kräfte sind parallel – so schliesst sich das Krafteck nicht.', 'The unknown forces are parallel – the polygon cannot be closed this way.')}`;
  if (unknown.length === 1) {
    return `${head} ${L(`${unknown[0]} führt vom Ende der bekannten Kräfte zurück zum Startpunkt.`, `${unknown[0]} runs from the end of the known forces back to the start.`)}`;
  }
  return `${head} ${L(
    `Richtung von ${unknown[0]} durch das Ende der bekannten Kräfte, Richtung von ${unknown[1]} durch den Startpunkt: Ihr Schnittpunkt schliesst das Krafteck. Die Pfeilrichtung am Knoten zeigt Zug (vom Knoten weg) oder Druck (zum Knoten hin).`,
    `Direction of ${unknown[0]} through the end of the known forces, direction of ${unknown[1]} through the start: their intersection closes the polygon. The arrow at the node shows tension (away from the node) or compression (towards it).`,
  )}`;
}

// Knoten mit Stabstummeln und Kraftpfeilen: Zug zeigt vom Knoten weg, Druck zum Knoten hin; Lasten und Reaktionen
// auf ihrer Seite (drückend oder ziehend) wie im Krafteck
function freeBody(data, { x, y, R, P, half: room = Infinity }) {
  const parts = [];
  const placer = makePlacer(null);
  // FW2-20: lange Namen nicht über den Bildrand hinaus – Mitte so weit einrücken, dass der Name ganz im Bild steht
  const inside = (at, content) => {
    const w = textWidth(content, LBL_PLACE) / 2 + 2;
    return room - w >= 0 ? Math.min(Math.max(at.x, x - room + w), x + room - w) : x;
  };
  const bodies = [];
  const lbls = [];
  // Erst alle Stummel und Pfeile als Hindernis, dazu Titel und Erklärzeilen, dann die Namen
  const caption = L(`Knoten ${data.label} freigeschnitten`, `Free body of node ${data.label}`);
  const notes = [L('Zug: Pfeil vom Knoten weg', 'Tension: arrow away from node'), L('Druck: Pfeil zum Knoten hin', 'Compression: arrow towards node')];
  const capY = y - R - 20;
  const ty = y + R + 30;
  const half = (text, size) => (textWidth(text, size) * 1.06) / 2 + 2;
  placer.block({ x1: x - half(caption, 12), x2: x + half(caption, 12), y1: capY - 12, y2: capY + 4 });
  const noteHalf = Math.max(...notes.map((t) => half(t, 11)));
  placer.block({ x1: x - noteHalf, x2: x + noteHalf, y1: ty - 11, y2: ty + 19 });
  placer.block({ x1: x - 7, x2: x + 7, y1: y - 7, y2: y + 7 });
  for (const v of data.vectors) {
    if (v.kind === 'bar') {
      placer.seg(x, y, x + R * v.ux, y - R * v.uz, 1);
    } else {
      const a = (v.pos * Math.PI) / 180;
      placer.seg(x + 0.16 * R * Math.cos(a), y - 0.16 * R * Math.sin(a), x + 0.96 * R * Math.cos(a), y - 0.96 * R * Math.sin(a), 1);
    }
  }
  for (const v of data.vectors) {
    const kind = P.kindOf(v);
    if (v.kind === 'bar') {
      const dx = v.ux;
      const dy = -v.uz;
      const ex = x + R * dx;
      const ey = y + R * dy;
      let body = group('muted', line(x, y, ex, ey, 1.4, kind === 'zero' ? '4 3' : ''));
      if (kind !== 'zero') {
        const [a, b] = kind === 'tension' ? [0.3, 0.84] : [0.84, 0.3];
        body += P.paint(v, arrow(x + a * R * dx, y + a * R * dy, x + b * R * dx, y + b * R * dy, 2.8, 11));
      }
      bodies.push(`<g data-ref="${v.ref}">${body}</g>`);
      const content = kind === 'zero' ? `${v.label} = 0` : v.label;
      const at = placer.place(content, LBL_PLACE, pointCandidates(ex, ey, content, LBL_PLACE, dx, dy, 3));
      lbls.push(P.paint(v, textEl(inside(at, content), at.y, content, LBL), ` data-ref="${v.ref}"`));
    } else {
      const a = (v.pos * Math.PI) / 180;
      const dx = Math.cos(a);
      const dy = -Math.sin(a);
      const [p, q] = v.side === 'pull' ? [0.16, 0.96] : [0.96, 0.16];
      bodies.push(P.paint(v, arrow(x + p * R * dx, y + p * R * dy, x + q * R * dx, y + q * R * dy, 2.6, 11), ` data-ref="${v.ref}"`));
      const at = placer.place(v.label, LBL_PLACE, pointCandidates(x + 0.96 * R * dx, y + 0.96 * R * dy, v.label, LBL_PLACE, dx, dy, 3));
      lbls.push(P.paint(v, textEl(inside(at, v.label), at.y, v.label, LBL), ` data-ref="${v.ref}"`));
    }
  }
  parts.push(...bodies);
  parts.push(group('ink', `<circle cx="${r1(x)}" cy="${r1(y)}" r="5" fill="#ffffff" class="ff-knot" stroke="currentColor" stroke-width="1.6"/>`, ` data-ref="P:${data.node}"`));
  parts.push(...lbls);
  parts.push(group('ink', textEl(x, capY, caption, { size: 12, weight: 600 })));
  parts.push(group(P.byBar ? 'muted' : 'tension', textEl(x, ty, notes[0], { size: 11 })));
  parts.push(group(P.byBar ? 'muted' : 'compression', textEl(x, ty + 15, notes[1], { size: 11 })));
  return { svg: `<g class="ff-node">${parts.join('')}</g>`, crowded: placer.crowded };
}

// ---------------------------------------------------------------- Cremonaplan

// opts: width (640), scale (kN pro cm; leer = automatisch), decimals (2), withTruss (Lageplan mit Feldern oben,
// Standard ja), node (Knoten-ID: dessen Krafteck im Plan hervorheben), maxHeight (px für den Plan), viewHeight und
// fontScale wie beim Krafteck, colorBy ('sign' |
// 'bar'; nach Stäben stehen die Werte mit Vorzeichen, Zug +, Druck −), readOff (ganze kN mit ≙).
// Beschriftung „B_z = 20.00 kN“ wie im Krafteck; schmal oder dicht nur die Namen (die Werte stehen in der Tabelle).
export function drawCremona(data, opts = {}) {
  if (!data || !data.ok) return { svg: '', scale: null, pxPerKN: null };
  const P = painter(opts);
  const size = sizing(opts, 640, 280);
  const width0 = size.width;
  const compact = size.compact;
  const withTruss = opts.withTruss !== false;
  const parts = [];
  const labels = [];
  let y = 0;
  const placers = [];

  if (withTruss) {
    const out = trussPanel(data, { width: width0, y, P, compact });
    parts.push(out.svg);
    labels.push(out.labels);
    placers.push(out.placer);
    y += out.height;
  }

  // Kräfteplan
  const M = compact ? 44 : 64;
  const pts = data.fields.map((f) => [f.x, f.z]);
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const tiny = Math.max(data.scale, 1e-12) * 1e-9;
  const spanX = Math.max(maxX - minX, tiny);
  const spanZ = Math.max(maxZ - minZ, tiny);
  const availW = Math.max(120, width0 - 2 * M);
  const availH = size.maxHeight || Math.max(200, Math.min(size.tall(560), availW * 0.9));
  const kNPerCm = opts.scale > 0 ? opts.scale : niceScale((Math.max(spanX / availW, spanZ / availH) || 1) * PX_PER_CM);
  const k = PX_PER_CM / kNPerCm;
  const polyW = (maxX - minX) * k;
  const polyH = (maxZ - minZ) * k;
  const width = opts.scale > 0 ? Math.max(width0, polyW + 2 * M) : width0;
  // Dicht (Prüfrunde 05.12.): Bräuchten die Schilder „S1 = −12.34 kN“ zusammen mehr als ein Viertel der Fläche des
  // Plans, stehen wie am Handy nur die Namen (Werte in der Tabelle)
  const drawnBars = data.bars.filter((b) => b.F > tiny).length;
  const dense = !compact && drawnBars * 1400 > 0.25 * (polyW + 2 * M) * (polyH + 2 * M);
  const short = compact || dense;
  const sense = data.clockwise ? L('Umlaufsinn: Uhrzeigersinn', 'clockwise') : L('Umlaufsinn: gegen den Uhrzeigersinn', 'anticlockwise');
  const titleParts = [L('Cremonaplan (Gesamtkrafteck)', 'Cremona diagram (combined force polygon)'), sense];
  if (short) titleParts.push(L('Werte in der Tabelle der Stabkräfte', 'values in the bar forces table'));
  const head = titleLines(titleParts, TITLE, width0 - 16);
  parts.push(titleSvg(8, y + 18, head));
  const top = y + 18 + (head.length - 1) * TITLE_STEP + 10;
  // FW2-21: Plan samt Beschriftungen waagrecht mittig und oben nur so viel Rand, wie die Beschriftungen brauchen:
  // zur Probe zeichnen, Überstand messen, verschoben neu zeichnen
  const drawPlan = (x0, y0) => {
    const parts = [];
    const labels = [];
    const X = (x) => x0 + (x - minX) * k;
    const Y = (z) => y0 + (maxZ - z) * k;
    const bodyBottom = y0 + polyH + M;
    const placer = makePlacer({ x1: 2, x2: width - 2, y1: top, y2: bodyBottom });

    const byLabel = new Map(data.fields.map((f) => [f.label, f]));
    const cx = X(xs.reduce((s, v) => s + v, 0) / xs.length);
    const cy = Y(zs.reduce((s, v) => s + v, 0) / zs.length);
    const highlight = opts.node !== undefined && opts.node !== null ? data.nodes.find((n) => n.node === opts.node) : null;

    // Hervorgehobener Knoten: sein Krafteck als Fläche mit Pfeilen in Umlaufrichtung
    if (highlight && highlight.fields.length > 2) {
      const d = highlight.fields.map((lb, i) => `${i ? 'L' : 'M'}${r1(X(byLabel.get(lb).x))},${r1(Y(byLabel.get(lb).z))}`).join(' ');
      parts.push(`<path d="${d} Z" class="ff-hi" fill="rgba(37,99,235,0.12)" stroke="none" data-node="${highlight.node}"/>`);
    }

    // Stäbe als Strecken zwischen ihren Feldern (ohne Pfeil: jeder Stab gehört zu zwei Kraftecken)
    // Liegen Stäbe deckungsgleich auf derselben Geraden (z. B. Ober- und Untergurt eines Trapezfachwerks), verdeckte der
    // spätere den früheren ganz (ZE-7): dann wird er um etwas mehr als die halben Strichbreiten seitlich versetzt, wie
    // die Pfeile der Lastlinie; die Feldpunkte bleiben auf der Linie.
    const segs = [];
    for (const b of data.bars) {
      if (b.F <= tiny) continue;
      const s = { item: b, ref: b.ref, label: b.label, x1: X(b.p[0]), y1: Y(b.p[1]), x2: X(b.q[0]), y2: Y(b.q[1]), w: P.barWidth(b, 2.4) };
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      const under = len > 0.5 ? segs.filter((o) => overlapsOnLine(o, s)) : [];
      if (under.length) {
        let nx = -(s.y2 - s.y1) / len;
        let ny = (s.x2 - s.x1) / len;
        if (nx < -1e-9 || (Math.abs(nx) <= 1e-9 && ny < 0)) {
          nx = -nx;
          ny = -ny;
        }
        const step = Math.max(...under.map((o) => o.w)) / 2 + s.w / 2 + 1;
        for (const off of [step, -step, 2 * step, -2 * step, 3 * step, -3 * step]) {
          const c = { x1: s.x1 + nx * off, y1: s.y1 + ny * off, x2: s.x2 + nx * off, y2: s.y2 + ny * off };
          if (!segs.some((o) => overlapsOnLine(o, c))) {
            Object.assign(s, c);
            break;
          }
        }
      }
      segs.push(s);
      placer.seg(s.x1, s.y1, s.x2, s.y2, 1);
      parts.push(P.paint(b, line(s.x1, s.y1, s.x2, s.y2, s.w), ` data-ref="${b.ref}"`));
    }
    // Lastlinie mit Pfeilen in Umlaufrichtung. Liegen Pfeile aufeinander (z. B. Lasten nach unten, Reaktionen nach
    // oben auf derselben Geraden), wird der spätere um 7 px seitlich versetzt; die Feldpunkte bleiben auf der Linie.
    const lineSegs = [];
    for (const s of data.loadLine) {
      const seg = { item: s, ref: s.ref, label: s.label, x1: X(s.p[0]), y1: Y(s.p[1]), x2: X(s.q[0]), y2: Y(s.q[1]) };
      const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
      if (len > 0.5) {
        let nx = -(seg.y2 - seg.y1) / len;
        let ny = (seg.x2 - seg.x1) / len;
        if (nx < -1e-9 || (Math.abs(nx) <= 1e-9 && ny < 0)) {
          nx = -nx;
          ny = -ny;
        }
        for (const off of [0, 7, -7, 14, -14, 21, -21]) {
          const c = { x1: seg.x1 + nx * off, y1: seg.y1 + ny * off, x2: seg.x2 + nx * off, y2: seg.y2 + ny * off };
          if (!lineSegs.some((o) => overlapsOnLine(o, c))) {
            Object.assign(seg, c);
            break;
          }
        }
      }
      lineSegs.push(seg);
      placer.seg(seg.x1, seg.y1, seg.x2, seg.y2, 1);
      // Pfeilspitze freihalten (keine Feldbuchstaben darauf)
      placer.block({ x1: seg.x2 - 7, x2: seg.x2 + 7, y1: seg.y2 - 7, y2: seg.y2 + 7 });
      parts.push(P.paint(s, arrow(seg.x1, seg.y1, seg.x2, seg.y2, 2.8, 12), ` data-ref="${s.ref}" data-key="${s.key}"`));
    }
    // Pfeile des hervorgehobenen Kraftecks
    if (highlight) {
      for (const it of highlight.items) {
        const a = byLabel.get(it.from);
        const b = byLabel.get(it.to);
        const bar = data.bars.find((x) => x.key === it.key);
        if (!bar || bar.F <= tiny) continue;
        placer.block({ x1: X(b.x) - 7, x2: X(b.x) + 7, y1: Y(b.z) - 7, y2: Y(b.z) + 7 });
        parts.push(P.paint(bar, arrow(X(a.x), Y(a.z), X(b.x), Y(b.z), 3, 12), ` data-ref="${bar.ref}" data-node="${highlight.node}"`));
      }
    }
    // Feldpunkte
    for (const f of data.fields) {
      const px = X(f.x);
      const py = Y(f.z);
      parts.push(group('ink', `<circle cx="${r1(px)}" cy="${r1(py)}" r="2.6" fill="currentColor"/>`, ` data-field="${escapeHtml(f.label)}"`));
      placer.block({ x1: px - 3, x2: px + 3, y1: py - 3, y2: py + 3 });
    }
    // Beschriftungen: zuerst die Felder (kurz), dann Lastlinie und Stäbe
    for (const f of data.fields) {
      const px = X(f.x);
      const py = Y(f.z);
      let dx = px - cx;
      let dy = py - cy;
      if (Math.hypot(dx, dy) < 1) {
        dx = -1;
        dy = -1;
      }
      const at = placer.place(f.label, 13, pointCandidates(px, py, f.label, 13, dx, dy, 4));
      labels.push(group('ink', textEl(at.x, at.y, f.label, { size: 13, weight: 700, italic: f.kind === 'outer', bg: at.bg }), ` data-field="${escapeHtml(f.label)}"`));
    }
    // „Name = Wert“; findet das nirgends frei Platz, nur der Name (schmal immer nur der Name). Stabnamen entfallen
    // schmal, wenn auch der Name keinen Platz hat; Kräfte der Lastlinie stehen immer.
    const size = LBL_PLACE;
    for (const s of [...lineSegs, ...segs]) {
      const [nx, ny] = outward(s.x1, s.y1, s.x2, s.y2, cx, cy);
      const tries = short ? [s.label] : [`${s.label} ${P.relation} ${P.value(s.item, { signed: true })}`, s.label];
      let at = null;
      let content = '';
      for (const [i, text] of tries.entries()) {
        const last = i === tries.length - 1;
        content = text;
        at = placer.place(text, size, segCandidates(s.x1, s.y1, s.x2, s.y2, nx, ny, text, size, 3), { optional: !last || (short && s.item.kind === 'bar') });
        if (at) break;
      }
      if (at) labels.push(P.paint(s.item, textEl(at.x, at.y, content, { ...LBL, bg: at.bg }), ` data-ref="${s.ref}"`, 'lbl'));
    }

    // Ausdehnung von Plan und Beschriftungen
    const px = [...data.fields.map((fd) => X(fd.x)), ...lineSegs.flatMap((sg) => [sg.x1, sg.x2])];
    const py = [...data.fields.map((fd) => Y(fd.z)), ...lineSegs.flatMap((sg) => [sg.y1, sg.y2])];
    const lb = placer.boxes.filter((bx) => bx.label);
    const ext = {
      x1: Math.min(...px, ...lb.map((bx) => bx.x1)), x2: Math.max(...px, ...lb.map((bx) => bx.x2)),
      y1: Math.min(...py, ...lb.map((bx) => bx.y1)), y2: Math.max(...py, ...lb.map((bx) => bx.y2)),
    };
    return { parts, labels, placer, segs, lineSegs, ext, bodyBottom };
  };
  let plan = drawPlan((width - polyW) / 2, top + M);
  const shiftX = Math.max(4 - plan.ext.x1, Math.min(width - 4 - plan.ext.x2, width / 2 - (plan.ext.x1 + plan.ext.x2) / 2));
  const shiftY = Math.min(0, top + 16 - plan.ext.y1);
  if (Math.abs(shiftX) > 2 || shiftY < -2) plan = drawPlan((width - polyW) / 2 + shiftX, top + M + shiftY);
  parts.push(...plan.parts);
  labels.push(...plan.labels);
  placers.push(plan.placer);
  const { segs, lineSegs } = plan;

  // Fuss: Massstab und Legende direkt unter dem Plan, an seiner linken Kante (FW2-21)
  let fy = Math.min(plan.bodyBottom, plan.ext.y2 + 8) + 20;
  const footX = Math.max(10, Math.min(plan.ext.x1, width - 10 - 320));
  const bar = scaleBar(footX, fy, kNPerCm, width - footX - 10);
  parts.push(bar.svg);
  fy += bar.height + 12;
  const zero = data.bars.filter((b) => P.kindOf(b) === 'zero').map((b) => b.label);
  const zeroNote = zero.length ? { kind: 'zero', names: new Set(zero), text: L(`Nullstäbe (ein Punkt im Plan): ${zero.join(', ')}`, `Zero-force bars (a point in the diagram): ${zero.join(', ')}`) } : null;
  const leg = legendFor(P, footX, fy, [...segs, ...lineSegs].map((s) => s.item), width - footX - 10, zeroNote);
  parts.push(leg.svg);
  const height = fy + leg.height + 2;
  const allBoxes = placers.flatMap((p) => p.boxes);
  const yMin = Math.min(0, ...allBoxes.map((b) => b.y1 - 4));
  const yMax = Math.max(height, ...allBoxes.map((b) => b.y2 + 4));
  const svg = wrapSvg(width, yMin, yMax - yMin, parts.join('') + labels.join(''), 'ff-cremona');
  // width, height: gezeigte Grösse (px); pxPerKN in Zeichnungseinheiten
  return { svg, scale: kNPerCm, pxPerKN: k, width: Math.round(Math.ceil(width) * GROW), height: Math.round(Math.ceil(yMax - yMin) * GROW), crowded: placers.reduce((s, p) => s + p.crowded, 0), dense };
}

// Lageplan: Fachwerk, äussere Kräfte aussen (Pfeile auf ihrer Seite), Feldbezeichnungen a, b … und 1, 2 …;
// Stabnamen nur, wo sie frei Platz finden (Knoten und Felder gehen vor)
function trussPanel(data, { width, y, P, compact }) {
  const g = data.geometry;
  const xs = g.nodes.map((n) => n.x);
  const zs = g.nodes.map((n) => n.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const M = compact ? 48 : 78;
  const ARROW = compact ? 32 : 40;
  const head = titleLines([L('Lageplan mit Feldern', 'Space diagram with regions'), L('Bow’sche Bezeichnung', 'Bow’s notation')], TITLE, width - 16);
  const top0 = y + 18 + (head.length - 1) * TITLE_STEP + 10;
  const availW = width - 2 * M;
  const availH = sketchMaxHeight(width);
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const s = Math.min(spanX > 0 ? availW / spanX : Infinity, spanZ > 0 ? availH / spanZ : Infinity, 400);
  const scale = Number.isFinite(s) ? s : 100;
  // Höhe aus dem wirklich Gezeichneten (Prüfrunde 05.12.): Reichen Pfeile oder Namen über den Rand, rückt der Plan
  // unter die Überschrift bzw. die nächste Überschrift unter den Plan
  const first = panelBody(data, { width, top: top0, P, M, ARROW, scale, minX, maxZ, minZ, availW, spanX });
  const limit = top0 - 4;
  const shift = first.minY < limit ? limit - first.minY : 0;
  const out = shift ? panelBody(data, { width, top: top0 + shift, P, M, ARROW, scale, minX, maxZ, minZ, availW, spanX }) : first;
  return {
    svg: titleSvg(8, y + 18, head) + out.svg,
    labels: out.labels,
    height: Math.max(out.bottom, out.maxY + 4) - y + 6,
    placer: out.placer,
  };
}

function panelBody(data, { width, top, P, M, ARROW, scale, minX, maxZ, minZ, availW, spanX }) {
  const g = data.geometry;
  const X = (x) => M + (availW - spanX * scale) / 2 + (x - minX) * scale;
  const Y = (z) => top + M * 0.7 + (maxZ - z) * scale;
  const bottom = Y(minZ) + M * 0.7;
  const placer = makePlacer({ x1: 2, x2: width - 2, y1: top, y2: bottom });
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const parts = [];
  const labels = [];
  for (const b of g.bars) {
    const A = nodes.get(b.a);
    const B = nodes.get(b.b);
    const kind = P.kindOf(b);
    const p = [X(A.x), Y(A.z)];
    const q = [X(B.x), Y(B.z)];
    placer.seg(p[0], p[1], q[0], q[1], 1);
    // wie in der Skizze (js/sketch-style.js): technische Stile Druckstab als Band auf Papier, Zugstab breite Linie,
    // Nullstab fein gestrichelt mit „//“; „Einfach“ farbige Linie. Farbe über die Gruppe (currentColor).
    let body = barBodySvg(P.T, p, q, kind, { color: 'currentColor', paper: P.T.pal.paper });
    if (kind === 'zero') {
      body += zeroMarkSvg(P.T, p, q, 'currentColor');
      // Querstriche freihalten (wie in der Skizze)
      const mx = (p[0] + q[0]) / 2;
      const my = (p[1] + q[1]) / 2;
      placer.block({ x1: mx - 8, x2: mx + 8, y1: my - 8, y2: my + 8 });
    }
    parts.push(P.paintStructure(b, body, ` data-ref="A:${b.id}" data-ends="P:${b.a},P:${b.b}"`));
  }
  for (const f of g.externals) {
    const n = nodes.get(f.node);
    const a = (f.pos * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = -Math.sin(a);
    const [p, q] = f.side === 'pull' ? [6, ARROW] : [ARROW, 6];
    const px = X(n.x);
    const py = Y(n.z);
    placer.seg(px + 6 * dx, py + 6 * dy, px + ARROW * dx, py + ARROW * dy, 1);
    const tipX = px + q * dx;
    const tipY = py + q * dy;
    placer.block({ x1: tipX - 5, x2: tipX + 5, y1: tipY - 5, y2: tipY + 5 });
    // Pfeile wie in der Skizze: Lasten 1.6 px mit Spitze 9.5 px, Lagerkräfte 1.9 px mit Spitze 10 px
    const [aw, ah] = f.kind === 'reaction' ? [1.9, 10] : [1.6, 9.5];
    parts.push(P.paint(f, arrow(px + p * dx, py + p * dy, tipX, tipY, aw, ah), ` data-ref="${f.ref}" data-key="${f.key}"`));
  }
  for (const n of g.nodes) {
    parts.push(group('ink', `<circle cx="${r1(X(n.x))}" cy="${r1(Y(n.z))}" r="${NODE_R}" fill="#ffffff" class="ff-knot" stroke="currentColor" stroke-width="${nodeStrokeWidth(P.T)}"/>`, ` data-ref="P:${n.id}"`));
    placer.block({ x1: X(n.x) - 6, x2: X(n.x) + 6, y1: Y(n.z) - 6, y2: Y(n.z) + 6 });
  }
  // Feldbezeichnungen zuerst (wichtigste Beschriftung), dann Kräfte, zuletzt die Stabnamen
  for (const f of data.fields) {
    if (!f.anchor) continue;
    const ax = X(f.anchor.x);
    const ay = Y(f.anchor.z);
    const outer = f.kind === 'outer';
    const dx = f.anchor.dx;
    const dy = -f.anchor.dz;
    const base = outer ? [ax + dx * 20, ay + dy * 20] : [ax, ay];
    const cands = outer ? pointCandidates(base[0], base[1], f.label, 14, dx, dy, 0) : [{ x: ax, y: ay }, ...pointCandidates(ax, ay, f.label, 14, 0, -1, 2)];
    const at = placer.place(f.label, 14, cands);
    labels.push(group(outer ? 'ink' : 'muted', textEl(at.x, at.y, f.label, { size: 14, weight: 700, italic: outer, bg: at.bg }), ` data-field="${escapeHtml(f.label)}"`));
  }
  for (const f of g.externals) {
    const n = nodes.get(f.node);
    const a = (f.pos * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = -Math.sin(a);
    const at = placer.place(f.label, LBL_PLACE, pointCandidates(X(n.x) + ARROW * dx, Y(n.z) + ARROW * dy, f.label, LBL_PLACE, dx, dy, 3));
    labels.push(P.paint(f, textEl(at.x, at.y, f.label, { ...LBL, bg: at.bg }), ` data-ref="${f.ref}"`, 'lbl'));
  }
  for (const b of g.bars) {
    const A = nodes.get(b.a);
    const B = nodes.get(b.b);
    const [x1, y1, x2, y2] = [X(A.x), Y(A.z), X(B.x), Y(B.z)];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    // nur nah am Stab (zwei Abstände je Seite): weiter weg gehört ein Name scheinbar zu einem anderen Stab oder Pfeil
    const at = placer.place(b.label, LBL_PLACE, segCandidates(x1, y1, x2, y2, -(y2 - y1) / len, (x2 - x1) / len, b.label, LBL_PLACE, 2).slice(0, 28), { optional: true });
    if (at) labels.push(P.paint(b, textEl(at.x, at.y, b.label, { ...LBL, bg: at.bg }), ` data-ref="A:${b.id}"`, 'lbl'));
  }
  // Ausdehnung von Beschriftungen, Pfeilen und Knoten (für den Abstand zu den Überschriften)
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of placer.boxes) {
    minY = Math.min(minY, b.y1);
    maxY = Math.max(maxY, b.y2);
  }
  for (const sg of placer.segs) {
    minY = Math.min(minY, sg.y1 - 2, sg.y2 - 2);
    maxY = Math.max(maxY, sg.y1 + 2, sg.y2 + 2);
  }
  return { svg: parts.join(''), labels: labels.join(''), bottom, minY, maxY, placer };
}
