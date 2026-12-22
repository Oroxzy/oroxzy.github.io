// Querkraft- und Momentenfläche als SVG, im gleichen x-Massstab wie die Systemskizze.
// Schulkonvention (Musterlösungen): positive Werte unterhalb der Achse.
import { label, measure, escapeHtml, grouped, svgIndexText } from './format.js';
import { t, tr } from './i18n.js';

// Flächen wie in den Musterlösungen schraffiert, dazu ein Farbverlauf (an der Achse hell, zur
// Linie hin kräftig). Die Flächenfarben kommen aus CSS (--dg-pos, --dg-neg), auch für den Dark Mode.
const POS_LINE = '#1d4ed8';
const NEG_LINE = '#be123c';
const HEIGHT = 210;
// Unter der jeweils untersten Fläche (M, Biegelinie) ein eigener Streifen für das Mass am Mauszeiger (app.js),
// damit es nie mit den Beschriftungen der Fläche zusammenstösst
export const CURSOR_BAND = 26;
const AMPLITUDE = 66;

// Breite einer Beschriftung (fett gemessen, damit die Platzierung sicher ist; ohne Browser geschätzt)
let measureCtx = null;
export function labelWidth(content, size) {
  if (typeof document !== 'undefined') {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    return measureCtx.measureText(content).width;
  }
  return content.length * size * 0.62;
}

function r(v) {
  return Math.round(v * 10) / 10;
}

// Untertitel („+ unten, − oben“): am Handy wird das Bild verkleinert, dort setzt app.css .dg-sub auf diese Grösse
const SUB_MOBILE = 14;

// Schriftfaktor (options.textScale der App, wie bei der Skizze): Am Handy wird das Bild verkleinert gezeigt, die
// Schrift fiele dort auf 7 bis 8 px. Schrift, Abstände und Höhe wachsen um den Faktor (1 bis 1.7), das Bild wird
// dafür höher; der x-Massstab (gleich wie die Skizze) bleibt. Ohne Angabe 1: Ausgabe wie bisher.
// 1.7 statt früher 1.4: Mit Schrift-Zoom (A+) wird das Bild am Handy noch schmaler gezeigt, die Schrift wächst mit
// (120 % bei 375 px Fensterbreite: Faktor 1.70); darüber fänden die Werte nebeneinander keinen Platz mehr.
export const TEXT_SCALE_MAX = 1.7;
// Druck: Schraffur als Linien statt als Muster (siehe fillPolygons). Von selbst während des Druckens (beforeprint bis
// afterprint; dieses Modul ist vor der App geladen, sein Zuhörer läuft vor ihrem Neuzeichnen), ausdrücklich mit
// options.print.
let printing = false;
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('beforeprint', () => { printing = true; });
  window.addEventListener('afterprint', () => { printing = false; });
}
const printOf = (options) => (options && typeof options.print === 'boolean' ? options.print : printing);

function scaleOf(options) {
  const k = Number(options && options.textScale);
  return Number.isFinite(k) ? Math.min(TEXT_SCALE_MAX, Math.max(1, k)) : 1;
}

// Höhe, Ausschlag und Achse eines Diagramms beim Faktor k, dazu die Grösse des Untertitels: ohne Faktor 11 (am Handy
// setzt app.css 14, darum wird so viel Platz frei gehalten), mit Faktor gilt die Grösse im Bild (svg.dg-scaled)
// Achse etwas tiefer und Ausschlag etwas kleiner als früher (Achse 109 → 115, Ausschlag 72 → 66 bei Faktor 1): Werte
// über dem höchsten Punkt der Linie stehen so nie auf Höhe von Titel und Untertitel (Prüfrunde 2, SC2-23), auch nicht
// mit Schriftfaktor; unter dem tiefsten Punkt bleibt Platz für eine Zeile Werte. Höhe des Bilds unverändert.
// Mit Schriftfaktor (Handy) wächst der Kopf um 18 · k: Die Fläche beginnt so viel tiefer, Werte über ihr halten
// eine Zeile Abstand zum Untertitel (SC2-23). Ohne Faktor bleibt alles wie bisher.
// subLines: Zeilen des Untertitels (Biegelinie, Abnahme AZ-3); jede weitere Zeile macht den Kopf um eine Zeile höher
// (Zeilenabstand SUB_LINE: so hoch wie der Kasten einer Zeile mit Ober- und Unterlängen, die Zeilen berühren sich nicht).
const SUB_LINE = 1.35;
function frameOf(k, subLines = 1) {
  const subSize = k > 1 ? Math.max(11 * k, SUB_MOBILE) : 11;
  const subRoom = Math.max(subSize, SUB_MOBILE);
  const subExtra = (subLines - 1) * subRoom * SUB_LINE;
  const head = (k > 1 ? 18 * k : 0) + subExtra;
  const height = HEIGHT * k + head;
  const amp = AMPLITUDE * k;
  return { k, height, amp, base: (HEIGHT * k) / 2 + 10 * k + head, subSize, subRoom, subExtra };
}

// Untertitel in Zeilen, die ins Bild passen (Abnahme AZ-3: „+ unten, − oben · GL24h 160/2600, E·I = 2 694 987 kNm²“
// lief am Handy mit Schrift-Zoom rechts aus dem Bild). Umbruch nur nach der Vorzeichenregel („ · “ fällt am Zeilenende
// weg) und vor „E·I“ („, “: das Komma bleibt), nicht im Namen des Querschnitts; was in eine Zeile passt, bleibt eine
// Zeile wie bisher.
function subtitleLines(subtitle, size, room) {
  if (labelWidth(subtitle, size) <= room) return [subtitle];
  const first = subtitle.indexOf(' · ');
  const last = subtitle.lastIndexOf(', ');
  if (first < 0 || last <= first) return [subtitle];
  const pieces = [subtitle.slice(0, first), ' · ', subtitle.slice(first + 3, last), ', ', subtitle.slice(last + 2)];
  const lines = [];
  let line = pieces[0];
  for (let i = 1; i < pieces.length; i += 2) {
    const next = line + pieces[i] + pieces[i + 1];
    if (labelWidth(next, size) <= room) { line = next; continue; }
    lines.push(pieces[i] === ', ' ? `${line},` : line);
    line = pieces[i + 1];
  }
  lines.push(line);
  return lines;
}

// Senkrechte Hilfslinie an einer Ereignisstelle; links unter dem Untertitel beginnt sie erst unter ihm
// (subtitle: bei mehreren Zeilen die breiteste; frame.subExtra: Höhe der weiteren Zeilen)
function helpLine(x, frame, subtitle) {
  const { k, base, amp, subRoom, subExtra = 0 } = frame;
  const top = base - amp - 14 * k;
  const underSub = x < 8 * k + labelWidth(subtitle, subRoom) + 8 * k;
  const y1 = underSub ? Math.max(top, 32 * k + subExtra + subRoom * 0.32 + 4 * k) : top;
  return `<line x1="${r(x)}" y1="${r(y1)}" x2="${r(x)}" y2="${r(base + amp + 14 * k)}" stroke="#e7ebf0" stroke-width="1" shape-rendering="crispEdges"/>`;
}

function text(x, y, content, options = {}) {
  const anchor = options.anchor || 'middle';
  const size = options.size || 12;
  const color = options.color || '#1f2933';
  const weight = options.weight ? ` font-weight="${options.weight}"` : '';
  const cls = options.cls ? ` class="${options.cls}"` : '';
  // Index tiefgestellt wie im Lösungsweg: „M_max = …“ (X-10)
  // (Index 7/8 so gross: nicht kleiner als die kleinste Schrift der Fläche, die Lagernamen)
  return `<text${cls} x="${r(x)}" y="${r(y)}" text-anchor="${anchor}" font-size="${r(size)}" fill="${color}"${weight} paint-order="stroke" stroke="#ffffff" stroke-width="${r(options.halo || 3)}" stroke-linejoin="round">${svgIndexText(content, size, 0.875)}</text>`;
}

// Fläche in Papierfarbe hinter einer Beschriftung (#ffffff: im dunklen Schema setzt app.css die Kartenfarbe, im Druck
// bleibt sie weiss), damit eine Linie darunter sie nicht durchstreicht
function paper(x, y, content, anchor, size) {
  const width = labelWidth(content, size);
  const pad = size * 0.2;
  const left = (anchor === 'end' ? x - width : anchor === 'start' ? x : x - width / 2) - pad;
  return `<rect class="dg-paper" x="${r(left)}" y="${r(y - size * 0.86)}" width="${r(width + 2 * pad)}" height="${r(size * 1.18)}" rx="${r(pad)}" fill="#ffffff"/>`;
}

// Zähler der Linien, die einen Kasten schneiden (Platzsuche der Beschriftungen; G-L1: bei 200 Lasten lag rund zwei
// Drittel der Zeit der Flächen im Test jedes Kastens gegen jedes Stück des Linienzugs). curve: Stücke [x1, y1, x2, y2]
// des Linienzugs von links nach rechts (senkrechte Sprünge erlaubt); others: übrige Linien (Achse, Bezugsstriche), die
// Liste darf danach noch wachsen. Vom Linienzug werden nur die Stücke geprüft, deren x-Bereich den Kasten erreicht
// (binäre Suche); others immer. Gezählt wird genau wie mit allen Stücken. Läuft ein Zug nicht von links nach rechts,
// werden alle seine Stücke geprüft.
export function lineHitCounter(curve, others) {
  const sorted = curve.every(([x1, , x2], i) => x1 <= x2 && (i === 0 || curve[i - 1][2] <= x1));
  const count = (list, from, to, b) => {
    let n = 0;
    for (let i = from; i < to; i++) {
      const [x1, y1, x2, y2] = list[i];
      if (segmentHitsRect(x1, y1, x2, y2, b)) n++;
    }
    return n;
  };
  return (b) => {
    const n = count(others, 0, others.length, b);
    if (!sorted) return n + count(curve, 0, curve.length, b);
    // erstes Stück, das bis an den Kasten reicht; ab dem ersten, das rechts davon beginnt, keines mehr
    // (1e-6: ein Stück, das den Rand nur berührt, wird wie bisher geprüft)
    let lo = 0;
    let hi = curve.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (curve[mid][2] < b.left - 1e-6) lo = mid + 1;
      else hi = mid;
    }
    let end = lo;
    while (end < curve.length && curve[end][0] <= b.right + 1e-6) end++;
    return n + count(curve, lo, end, b);
  };
}

// Liefert die Polylinie [x, Wert] eines Diagramms mit senkrechten Sprüngen.
function samples(forces, kind) {
  const pts = [];
  forces.segments.forEach((seg, index) => {
    const start = kind === 'V' ? seg.v0 : seg.m0;
    if (index === 0) pts.push([seg.a, 0]);
    pts.push([seg.a, start]);
    // V gerade (q gleichmässig) oder Parabel (Trapezlast), M Parabel bzw. kubisch: dann fein abtasten
    const slope = seg.k || 0;
    const curved = kind === 'V' ? Math.abs(slope) > 1e-12 : Math.abs(seg.q) > 1e-12 || Math.abs(slope) > 1e-12;
    if (!curved) {
      pts.push([seg.b, kind === 'V' ? seg.v1 : seg.m1]);
    } else {
      const n = 24;
      for (let k = 1; k <= n; k++) {
        const t = ((seg.b - seg.a) * k) / n;
        pts.push([seg.a + t, kind === 'V'
          ? seg.v0 + seg.q * t + (slope * t * t) / 2
          : seg.m0 + seg.v0 * t + (seg.q * t * t) / 2 + (slope * t * t * t) / 6]);
      }
    }
  });
  const last = forces.segments[forces.segments.length - 1];
  if (last) pts.push([last.b, 0]);
  return pts;
}

function hatchDefs(kind, base, amp = AMPLITUDE) {
  const pattern = (id, sign) => `<pattern id="${id}" width="6" height="12" patternUnits="userSpaceOnUse">`
    + `<line class="dg-hatch dg-${sign}" x1="0.5" y1="0" x2="0.5" y2="12" stroke-width="1" shape-rendering="crispEdges"/></pattern>`;
  // Verlauf von der Achse (base) bis zur grössten Ordinate: positiv nach unten, negativ nach oben
  const gradient = (id, sign, y2) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${r(base)}" x2="0" y2="${r(y2)}">`
    + `<stop offset="0" class="dg-stop-near dg-${sign}"/><stop offset="1" class="dg-stop-far dg-${sign}"/></linearGradient>`;
  return `<defs>${pattern(`dg-pos-${kind}`, 'pos')}${pattern(`dg-neg-${kind}`, 'neg')}`
    + `${gradient(`dg-grad-pos-${kind}`, 'pos', base + amp)}${gradient(`dg-grad-neg-${kind}`, 'neg', base - amp)}</defs>`;
}

// Lagermarke auf der Achse (Dreieck); Fläche, die für Beschriftungen belegt ist. Den Namen setzt placeSupportName.
function supportMark(X, x, name, base, k) {
  const svg = `<path d="M${r(X(x))},${r(base)} l${r(-5.5 * k)},${r(9 * k)} l${r(11 * k)},0 Z" fill="#ffffff" stroke="#1f2933" stroke-width="1"/>`;
  return { svg, box: { left: X(x) - 7 * k, right: X(x) + 7 * k, top: base, bottom: base + 10 * k } };
}

// Bereich des Lagernamens: von der Mitte zum linken bis zur Mitte zum rechten Nachbarlager (in Bildkoordinaten)
// (nach Lage, nicht nach Reihenfolge der Liste: in StatiCulator darf B links von A stehen)
function namesZone(X, supportsByX, i) {
  const own = X(supportsByX[i][0]);
  const others = supportsByX.filter((_, j) => j !== i).map(([x]) => X(x));
  const left = others.filter((o) => o <= own);
  const right = others.filter((o) => o >= own);
  return [left.length ? (Math.max(...left) + own) / 2 : -Infinity, right.length ? (Math.min(...right) + own) / 2 : Infinity];
}

// Viele Lager in einer schmal gezeigten V- oder M-Fläche (Handy): dort ohne Lagernamen (siehe diagram)
const MANY_SUPPORTS = 8;
const NARROW_DIAGRAM = 640;
function manyOnPhone(layout, supportsByX, k, print) {
  return !print && supportsByX.length >= MANY_SUPPORTS && layout.width / k <= NARROW_DIAGRAM;
}

// Name der Lagermarke dort, wo keine Linie ihn kreuzt (BS2-8): rechts neben dem Dreieck, links daneben, mittig darunter,
// über der Achse; sonst die Stelle mit den wenigsten Linien. tryPlace: wie im Diagramm (Text nie auf Text).
// lo, hi: Mitte zum Nachbarlager links bzw. rechts (BeamSmith G-A6): Seitlich steht der Name nur, wenn er ganz vor
// dieser Mitte endet – bei eng stehenden Lagern stand „A“ sonst rechts neben A schon beim Dreieck von B und las sich
// „B A“. Dann steht er mittig unter, über oder eine Zeile tiefer unter seiner eigenen Marke.
function placeSupportName(X, x, name, base, k, tryPlace, lo = -Infinity, hi = Infinity) {
  const px = X(x);
  const y = base + 12 * k;
  const width = labelWidth(name, 11 * k) + 4;
  const fits = (c) => (c.anchor === 'start' ? c.x + width <= hi : c.anchor === 'end' ? c.x - width >= lo : true);
  const candidates = [
    { x: px + 8 * k, y, anchor: 'start' }, { x: px - 8 * k, y, anchor: 'end' }, { x: px, y: base + 21 * k },
    { x: px + 6 * k, y: base - 5 * k, anchor: 'start' }, { x: px - 6 * k, y: base - 5 * k, anchor: 'end' },
  ].filter(fits);
  if (candidates.length < 5) candidates.push({ x: px, y: base - 5 * k }, { x: px, y: base + 31 * k });
  // (11 statt früher 10.5: am Handy sonst knapp unter 11 px)
  return tryPlace(name, candidates, { size: 11 * k, weight: 700, color: '#52606d', fewest: true });
}

// Liang–Barsky: schneidet die Strecke das Rechteck {left, right, top, bottom}?
function segmentHitsRect(x1, y1, x2, y2, b) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - b.left, b.right - x1, y1 - b.top, b.bottom - y1];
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

// Im Druck (print) die Schraffur als Linien, an der Fläche abgeschnitten: Chrome legt jedes SVG-Muster im PDF als
// Pixelbild mit 96 dpi ab, grob auf dem Papier und gross (StatiCulator 0.42 statt 0.13 MB; Entscheid 21.12., nach
// Grundbauer). Gleiche Lage wie das Muster: senkrecht alle 6 px bei x = 0.5 + 6·n.
const HATCH_STEP = 6;
let hatchCuts = 0; // fortlaufend, damit jede clipPath-id im Dokument nur einmal vorkommt

function fillPolygons(pts, X, Yv, kind, print = false) {
  // Flächenstücke zwischen Nachbarpunkten, eingefärbt nach Vorzeichen.
  const polys = [];
  for (let i = 1; i < pts.length; i++) {
    const [xa, va] = pts[i - 1];
    const [xb, vb] = pts[i];
    if (Math.abs(xb - xa) < 1e-12) continue;
    if (va * vb < 0) {
      const xm = xa + ((xb - xa) * va) / (va - vb);
      polys.push({ pts: [[xa, 0], [xa, va], [xm, 0]], positive: va > 0 });
      polys.push({ pts: [[xm, 0], [xb, vb], [xb, 0]], positive: vb > 0 });
    } else {
      polys.push({ pts: [[xa, 0], [xa, va], [xb, vb], [xb, 0]], positive: va + vb > 0 });
    }
  }
  return polys
    .map((p) => {
      const d = `${p.pts.map(([x, v], k) => `${k ? 'L' : 'M'}${r(X(x))},${r(Yv(v))}`).join(' ')} Z`;
      const sign = p.positive ? 'pos' : 'neg';
      // erst der Farbverlauf, darüber die Schraffur
      const gradient = `<path d="${d}" fill="url(#dg-grad-${sign}-${kind})" stroke="none"/>`;
      if (!print) return `${gradient}<path d="${d}" fill="url(#dg-${sign}-${kind})" stroke="none"/>`;
      const xs = p.pts.map(([x]) => X(x));
      const ys = p.pts.map(([, v]) => Yv(v));
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      let lines = '';
      // auch Linien bis einen halben Strich ausserhalb: Jedes Stück schneidet auf seine Fläche zu, eine Linie auf der
      // Grenze zweier Stücke zeichnen so beide je zur Hälfte (sonst fehlte eine Hälfte, Gegenprüfung 22.12.)
      for (let x = Math.floor((left - 1) / HATCH_STEP) * HATCH_STEP + 0.5; x <= right + 0.5; x += HATCH_STEP) {
        if (x >= left - 0.5) lines += `M${r(x)},${r(top)}V${r(bottom)}`;
      }
      if (!lines) return gradient;
      hatchCuts += 1;
      const id = `dg-cut-${kind}-${hatchCuts}`;
      return `${gradient}<clipPath id="${id}"><path d="${d}"/></clipPath><path class="dg-hatch dg-${sign}" d="${lines}" clip-path="url(#${id})" fill="none" stroke-width="1" shape-rendering="crispEdges"/>`;
    })
    .join('');
}

function diagram(forces, layout, kind, decimals, supportsByX, band = 0, k = 1, print = false) {
  const { X } = layout;
  const pts = samples(forces, kind);
  const maxAbs = Math.max(1e-9, ...pts.map(([, v]) => Math.abs(v)));
  const frame = frameOf(k);
  const { base, amp, height } = frame;
  const halo = 3 * k;
  // positive Werte nach unten (Schulkonvention)
  const Yv = (v) => base + (v / maxAbs) * amp;
  const parts = [];
  const unit = kind === 'V' ? 'kN' : 'kNm';
  const title = kind === 'V' ? t('V-Fläche (Querkraft)') : t('M-Fläche (Biegemoment)');
  const subtitle = t('+ unten, − oben');

  parts.push(text(8 * k, 16 * k, `${title} [${unit}]`, { anchor: 'start', size: 13 * k, weight: 700, halo }));
  parts.push(text(8 * k, 32 * k, subtitle, { anchor: 'start', size: frame.subSize, color: '#64748b', cls: 'dg-sub', halo }));

  // Hilfslinien an allen Ereignisstellen (unter dem Untertitel erst darunter, sonst streichen sie ihn durch)
  for (const e of forces.events) parts.push(helpLine(X(e.x), frame, subtitle));

  parts.push(hatchDefs(kind, base, amp), fillPolygons(pts, X, Yv, kind, print));
  const linePath = pts.map(([x, v], i) => `${i ? 'L' : 'M'}${r(X(x))},${r(Yv(v))}`).join(' ');
  parts.push(`<path d="${linePath}" fill="none" stroke="#334155" stroke-width="1.7" stroke-linejoin="round"/>`);
  parts.push(`<line x1="${r(X(forces.xmin))}" y1="${r(base)}" x2="${r(X(forces.xmax))}" y2="${r(base)}" stroke="#1f2933" stroke-width="1.3" shape-rendering="crispEdges"/>`);
  const underLabels = parts.length; // Bezugsstriche der Schilder „V = 0“ hier, unter allen Beschriftungen (ihr weisser Rand deckt sie)

  // ---------- Beschriftungen ohne Überdeckung ----------
  // Hindernisse sind alle schon gesetzten Texte und Marken sowie der Linienzug samt Achse.
  // Jede Beschriftung nimmt die erste Stelle ihrer Kandidatenliste, die weder Text noch Linie
  // berührt; sonst die erste ohne Textüberdeckung (eine Linie durch Text mit weissem Rand bleibt
  // lesbar); sonst bleibt sie weg. Text auf Text gibt es nie.
  const placed = [];
  const curve = [];
  const lines = []; // Achse und Bezugsstriche
  let lastPlaced = null; // zuletzt gesetzte Beschriftung (Stelle und Fläche), für den Bezugsstrich
  const eventX = forces.events.map((e) => X(e.x));
  for (let i = 1; i < pts.length; i++) curve.push([X(pts[i - 1][0]), Yv(pts[i - 1][1]), X(pts[i][0]), Yv(pts[i][1])]);
  lines.push([X(forces.xmin), base, X(forces.xmax), base]);
  const boxOf = (x, y, content, anchor, size) => {
    const width = labelWidth(content, size) + 4;
    const left = anchor === 'end' ? x - width : anchor === 'start' ? x : x - width / 2;
    return { left, right: left + width, top: y - size * 0.86, bottom: y + size * 0.32 }; // mit Unterlängen und weissem Rand
  };
  const gap = 3 * k;
  const hitsText = (b) => placed.some((p) => b.left < p.right + gap && b.right > p.left - gap && b.top < p.bottom + gap && b.bottom > p.top - gap);
  const lineHits = lineHitCounter(curve, lines);
  const inside = (b) => b.top >= 1 && b.bottom <= height - 1 && b.left >= 1 && b.right <= layout.width - 1;
  // Waagrecht ins Bild schieben: Ein Wert am Trägerende (zwei Lager eng am Ende) ragte sonst über den Rand und verlor
  // am Handy Minus oder Ziffern (Abnahme BT-1: «150.25» statt «−4150.25»); senkrecht entscheidet weiter inside()
  const fitX = (c, content, size) => {
    const b = boxOf(c.x, c.y, content, c.anchor || 'middle', size);
    const dx = b.left < 1 ? 1 - b.left : b.right > layout.width - 1 ? layout.width - 1 - b.right : 0;
    return dx ? { ...c, x: c.x + dx } : c;
  };
  // style.paper: Fläche in Papierfarbe dahinter, und ohne Stelle frei von Linien die mit den wenigsten Linien
  // style.strict: nur eine Stelle ohne Text und ohne Linie, sonst false; style.fit: waagrecht ins Bild schieben (fitX)
  const tryPlace = (content, candidates, style) => {
    const size = style.size || 12;
    const take = (c, b) => {
      const anchor = c.anchor || 'middle';
      lastPlaced = { c, b };
      placed.push({ ...b, x: c.x, text: content });
      if (style.paper) parts.push(paper(c.x, c.y, content, anchor, size));
      parts.push(text(c.x, c.y, content, { ...style, anchor, halo }));
      return true;
    };
    for (const c0 of candidates) {
      const c = style.fit ? fitX(c0, content, size) : c0;
      const b = boxOf(c.x, c.y, content, c.anchor || 'middle', size);
      if (inside(b) && !hitsText(b) && !lineHits(b)) return take(c, b);
    }
    if (style.strict) return false;
    // ohne linienfreie Stelle: mit Papierfläche bzw. style.fewest die Stelle mit den wenigsten Linien (eine Zahl liegt
    // so nicht mit dem Minus auf der Linie, BS2-8), sonst die erste ohne Text
    let best = null;
    for (const c0 of candidates) {
      const c = style.fit ? fitX(c0, content, size) : c0;
      const b = boxOf(c.x, c.y, content, c.anchor || 'middle', size);
      if (!inside(b) || hitsText(b)) continue;
      if (!style.paper && !style.fewest) return take(c, b);
      const hits = lineHits(b);
      if (!best || hits < best.hits) best = { c, b, hits };
    }
    return best ? take(best.c, best.b) : false;
  };
  // Untertitel mit der Grösse am Handy (CSS .dg-sub: 14 px), damit dort nichts in ihn hineinläuft
  placed.push(boxOf(8 * k, 16 * k, `${title} [${unit}]`, 'start', 13 * k), boxOf(8 * k, 32 * k, subtitle, 'start', frame.subRoom));

  // Lagermarken auf der Achse; der Name dort, wo kein Sprung der Linie ihn durchschneidet. Ab 8 Lagern in einer
  // schmalen Fläche (gezeigt bis 640 px breit, am Handy; layout.width / k) ohne Namen: Sie drängten sich zwischen Werte
  // und Kurven und stehen in der Skizze darüber. Die Dreiecke bleiben, im Druck auch die Namen (Entscheid vom 22.12.)
  const supportMarks = supportsByX.map(([x, name]) => supportMark(X, x, name, base, k));
  for (const mark of supportMarks) parts.push(mark.svg);
  if (!manyOnPhone(layout, supportsByX, k, print)) supportsByX.forEach(([x, name], i) => placeSupportName(X, x, name, base, k, tryPlace, ...namesZone(X, supportsByX, i)));
  for (const mark of supportMarks) placed.push(mark.box);
  // Punkte für V = 0 vorab als belegt markieren
  const crossings = kind === 'V' ? forces.zeroCrossings.filter((z) => z.inSegment) : [];
  for (const z of crossings) {
    const x = X(z.x);
    parts.push(`<circle cx="${r(x)}" cy="${r(base)}" r="${r(3 * k)}" fill="#1f2933" stroke="#ffffff" stroke-width="1.2"/>`);
    placed.push({ left: x - 4 * k, right: x + 4 * k, top: base - 4 * k, bottom: base + 4 * k });
  }

  // Werte an den Ereignisstellen. Derselbe Wert gleich daneben (konstante Strecke) nur einmal;
  // bei Platzmangel weicht die Zahl senkrecht vom Linienzug weg aus, nie seitlich zu einem
  // anderen Sprung hin.
  // Die Werte werden erst gesammelt und dann nach Betrag gesetzt: Der grösste Wert (V_max, V_min) bekommt zuerst
  // seinen Platz und fällt nie weg (SC2-1); findet er keine freie Stelle, steht er trotzdem an der ersten.
  const queue = [];
  const place = (x, y, content, anchor, value) => queue.push({ x, y, content, anchor, value });
  const flush = (extremes) => {
    queue.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    for (const { x, y, content, anchor, value } of queue) {
      if (placed.some((p) => p.text === content && Math.abs(p.x - x) < 140)) continue;
      const away = (y > base ? 13 : -13) * k;
      const side = anchor === 'end' ? -1 : 1;
      const rows = [0, 1, 2].map((n) => ({ x, y: y + n * away, anchor }));
      const sideways = [1, 2].map((n) => ({ x: x + side * n * 14 * k, y: y + away, anchor }));
      // seitlich nur, wenn die Zahl dabei höchstens rund 20 neben ihrem Punkt steht und über kein weiteres Ereignis
      // (Lager, Sprung, Knick) reicht als an ihrer Stelle
      const reach = (c) => {
        const b = boxOf(c.x, c.y, content, anchor, 12 * k);
        return eventX.filter((ex) => Math.abs(ex - x) > 5 * k && ex > Math.min(x, b.left) + 2 && ex < Math.max(x, b.right) - 2).length;
      };
      const near = (c) => Math.abs(c.x - x) + (anchor === 'middle' ? 0 : 4 * k) <= 20.5 && reach(c) <= reach(rows[0]);
      const style = { size: 12 * k, color: colorOf(value), weight: 600, cls: signClass(value), fewest: true, fit: true };
      const must = extremes.some((v) => Math.abs(v - value) < 1e-9);
      if (tryPlace(content, [...rows, ...sideways.filter(near)], style)) continue;
      // Kein Wert fällt weg (am Handy fehlte bei engen Sprüngen der zweite Wert), und keiner steht seitlich weit weg
      // oder jenseits des nächsten Lagers oder Sprungs – dort läse man ihn der falschen Stelle zu. Ohne Platz an der
      // Linie steht er an seiner Stelle x eine oder mehrere Zeilen weiter weg (die nächste freie zuerst, auch in der
      // Fläche oder gegenüber der Achse) und bekommt einen feinen Bezugsstrich zu seinem Punkt.
      // zuerst wie bisher in der Fläche zwischen Linie und Achse (wenn sie dort hoch genug ist), sonst bei einem
      // kleinen Wert gleich gegenüber an der Achse
      const inArea = Math.abs(Yv(value) - base) > 24 * k;
      const first = { x, y: inArea ? y - (y > base ? 21 : -21) * k : y > base ? base - 6 * k : base + 15 * k, anchor };
      if (tryPlace(content, [first], { ...style, strict: true })) continue;
      const step = 6.5 * k;
      const stack = [];
      for (let n = 1; n * step < frame.height; n++) stack.push({ x, y: y + n * step, anchor }, { x, y: y - n * step, anchor });
      if (tryPlace(content, stack, style)) {
        const { c, b } = lastPlaced;
        const px = anchor === 'middle' ? x : x - side * 4 * k;
        const py = Yv(value);
        // vom Punkt zur nächsten Kante der Zahl (Ober- oder Unterkante, etwas eingerückt)
        const ty = b.top > py ? b.top : b.bottom < py ? b.bottom : null;
        if (ty !== null && Math.abs(ty - py) > 4 * k) {
          const tx = anchor === 'middle' ? c.x : c.x + side * Math.min(9 * k, (b.right - b.left) / 2);
          parts.push(`<line class="dg-lead ${value >= 0 ? 'dg-pos' : 'dg-neg'}" x1="${r(px)}" y1="${r(py)}" x2="${r(tx)}" y2="${r(ty)}" stroke="${colorOf(value)}" stroke-width="${r(0.9 * k)}" stroke-dasharray="${r(2 * k)} ${r(2.5 * k)}"/>`);
          lines.push([px, py, tx, ty]);
        }
        continue;
      }
      if (must) {
        const c = fitX({ x, y, anchor }, content, 12 * k);
        placed.push({ ...boxOf(c.x, y, content, anchor, 12 * k), x: c.x, text: content });
        parts.push(text(c.x, y, content, { ...style, anchor, halo }));
      }
    }
  };
  const valueY = (v) => (v > 0 ? Yv(v) + 15 * k : Yv(v) - 6 * k);
  const colorOf = (v) => (v >= 0 ? POS_LINE : NEG_LINE);
  // Farbe kommt aus dem gewählten Farbschema (CSS), colorOf ist nur der Rückfall
  const signClass = (v) => (v >= 0 ? 'dg-val dg-pos' : 'dg-val dg-neg');

  // Mmax/Mmin zuerst setzen; gleiche Werte werden an der Stelle nicht noch einmal beschriftet.
  const marks = [];
  if (kind === 'M') {
    if (forces.mMax.m > 0.5 * Math.pow(10, -decimals)) marks.push({ ...forces.mMax, text: 'M_max' });
    if (forces.mMin.m < -0.5 * Math.pow(10, -decimals)) marks.push({ ...forces.mMin, text: 'M_min' });
    for (const mark of marks) {
      const x = X(mark.x);
      const y = Yv(mark.m);
      parts.push(`<circle cx="${r(x)}" cy="${r(y)}" r="${r(3.5 * k)}" class="dg-mark dg-${mark.m >= 0 ? 'pos' : 'neg'}" fill="${colorOf(mark.m)}" stroke="#ffffff" stroke-width="1.5"/>`);
      const ty = mark.m > 0 ? y + 17 * k : y - 8 * k;
      const away = (mark.m > 0 ? 13 : -13) * k;
      const content = `${mark.text} = ${label(mark.m, decimals)} kNm`;
      const style = { size: 12 * k, weight: 700, color: colorOf(mark.m), cls: signClass(mark.m) };
      // erst direkt an der Marke, dann seitlich weiter weg und auf der anderen Seite der Linie (nie auf Text)
      const near = [{ x, y: ty }, { x: x + 8 * k, y: ty, anchor: 'start' }, { x: x - 8 * k, y: ty, anchor: 'end' }, { x, y: ty + away }];
      const otherY = mark.m > 0 ? y - 8 * k : y + 17 * k;
      const further = [];
      for (const row of [ty, ty + away, otherY]) {
        for (const n of [1, 2, 3, 4]) further.push({ x: x + (8 + n * 30) * k, y: row, anchor: 'start' }, { x: x - (8 + n * 30) * k, y: row, anchor: 'end' });
      }
      if (!tryPlace(content, [...near, { x, y: otherY }, ...further], style)) {
        placed.push({ ...boxOf(x, ty, content, 'middle', 12 * k), x, text: content });
        parts.push(text(x, ty, content, { ...style, halo }));
      }
    }
  }
  // … auch eine andere Stelle mit derselben gezeigten Zahl gleich daneben: Zwei Lager 0.2 m auseinander, beide −9.53,
  // zeigten „−9.53“ noch einmal über „M_min = −9.53 kNm“, am Handy bis in den Untertitel (Prüfrunde 12.12.)
  const isMarked = (x, v) => marks.some((m) => Math.abs(m.m - v) < 0.5 * Math.pow(10, -decimals)
    && (Math.abs(m.x - x) < 1e-7 || (label(m.m, decimals) === label(v, decimals) && Math.abs(X(m.x) - X(x)) <= 40 * k)));

  for (const e of forces.events) {
    const left = kind === 'V' ? e.vLeft : e.mLeft;
    const right = kind === 'V' ? e.vRight : e.mRight;
    const atStart = e.x <= forces.xmin + 1e-9;
    const atEnd = e.x >= forces.xmax - 1e-9;
    const jump = Math.abs(left - right) > 0.5 * Math.pow(10, -decimals);
    if (!atStart && Math.abs(left) > 0.5 * Math.pow(10, -decimals) && !isMarked(e.x, left)) {
      place(X(e.x) - 4 * k, valueY(left), label(left, decimals), jump || atEnd ? 'end' : 'middle', left);
    }
    if (!atEnd && jump && Math.abs(right) > 0.5 * Math.pow(10, -decimals) && !isMarked(e.x, right)) {
      place(X(e.x) + 4 * k, valueY(right), label(right, decimals), 'start', right);
    }
    if (atStart && Math.abs(right) > 0.5 * Math.pow(10, -decimals) && !isMarked(e.x, right)) {
      place(X(e.x) + 4 * k, valueY(right), label(right, decimals), 'start', right);
    }
  }
  // Extremwert von V mitten im Abschnitt (wo q = 0 wird, z. B. Trapezlast gegen eine Gegenlast)
  if (kind === 'V') {
    for (const c of forces.vInner || []) {
      if (Math.abs(c.v) > 0.5 * Math.pow(10, -decimals)) place(X(c.x), valueY(c.v), label(c.v, decimals), 'middle', c.v);
    }
  }
  flush(kind === 'V' ? [forces.vMax.v, forces.vMin.v].filter((v) => Math.abs(v) > 0.5 * Math.pow(10, -decimals)) : []);

  // „V = 0 bei x = …“: zuerst über der Achse auf der Seite, auf der die Linie unten verläuft (frei),
  // dann unter der Achse auf der anderen Seite, dann weiter aussen und seitlich weiter weg. Immer auf Papierfarbe:
  // Findet sich keine Stelle ohne Linie (enge Lasten am Handy), nimmt sie die mit den wenigsten Linien darunter.
  // Seitlich weiter weg nur so weit, dass zwischen dem Punkt und dem Text kein Lager liegt und der Text über keiner
  // anderen Nullstelle steht – sonst stünde er im Nachbarfeld und gehörte scheinbar zu einem anderen Punkt. Nur wenn
  // es so gar keine Stelle gibt (überall Text oder Rand), gelten wieder alle Stellen.
  const supportX = supportsByX.map(([x]) => X(x));
  const zeroX = crossings.map((z) => X(z.x));
  const sizeV0 = 11 * k;
  const besideOther = (x, c, content) => {
    const b = boxOf(c.x, c.y, content, c.anchor || 'middle', sizeV0);
    const near = x < b.left ? b.left : x > b.right ? b.right : x;
    const lo = Math.min(x, b.left);
    const hi = Math.max(x, b.right);
    return supportX.some((m) => (m - x) * (m - near) < 0) || zeroX.some((m) => Math.abs(m - x) > 0.5 && m > lo && m < hi);
  };
  for (const z of crossings) {
    const x = X(z.x);
    const vRight = forces.valueAt(Math.min(forces.xmax, z.x + 1e-4)).v;
    const free = vRight < 0 ? -1 : 1;
    const side = (s, y, shift = 0) => ({ x: x + s * (6 + shift) * k, y, anchor: s > 0 ? 'start' : 'end' });
    const row = (dy) => base + dy * k;
    const candidates = [
      side(free, row(-8)), side(-free, row(17)),
      side(free, row(-21)), side(-free, row(30)),
      side(-free, row(-8)), side(free, row(17)),
      side(free, row(-34)), side(-free, row(43)),
      { x, y: row(-21) }, { x, y: row(30) }, { x, y: row(-34) }, { x, y: row(43) },
    ];
    for (const shift of [24, 48]) {
      for (const dy of [-8, 17, -21, 30]) candidates.push(side(dy < 0 ? free : -free, row(dy), shift), side(dy < 0 ? -free : free, row(dy), shift));
    }
    const content = tr`V = 0 bei x = ${measure(z.x)}`;
    const style = { size: sizeV0, color: '#1f2933', paper: true };
    const own = candidates.filter((c) => !besideOther(x, c, content));
    if (own.length && tryPlace(content, own, style)) continue;
    // Kein Platz nahe am Punkt (zwei Lager eng, ihre Werte daneben): über bzw. unter der eigenen Stelle weiter weg, mit
    // feinem Bezugsstrich zum Punkt. Vorher stand das Schild dann irgendwo seitlich und schien zu einer anderen
    // Nullstelle zu gehören (Prüfrunde 12.12.: „V = 0 bei x = 3.00“ zwischen B und C stand unter x = 4.879).
    // Nicht in der Zeile des Untertitels („+ unten, − oben“): dort las es sich als dessen Fortsetzung (Fable 21.12.)
    const belowSub = 32 * k + frame.subRoom * 0.32 + 4 * k;
    const stack = [];
    for (let n = 1; n * 13 * k < frame.height; n++) stack.push({ x, y: row(-34 - n * 13) }, { x, y: row(43 + n * 13) });
    if (tryPlace(content, stack.filter((c) => c.y - sizeV0 * 0.86 >= belowSub && !besideOther(x, c, content)), style)) {
      const { b } = lastPlaced;
      // 3 px Luft zwischen Schrift und Strich, sonst wächst er aus dem Text
      const [y1, y2] = b.bottom < base ? [base - 4 * k, b.bottom + 3 * k] : [base + 4 * k, b.top - 3 * k];
      parts.splice(underLabels, 0, `<line class="dg-lead-zero" x1="${r(x)}" y1="${r(y1)}" x2="${r(x)}" y2="${r(y2)}" stroke="#1f2933" stroke-width="${r(0.9 * k)}" stroke-dasharray="${r(2 * k)} ${r(2.5 * k)}"/>`);
      lines.push([x, y1, x, y2]);
      continue;
    }
    tryPlace(content, candidates, style);
  }

  // data-*: Massstab für den Mauszeiger (app.js zeigt dort Wert und Mass an der Stelle x)
  return `<svg class="diagram dg-${kind}${k > 1 ? ' dg-scaled' : ''}" viewBox="0 0 ${layout.width} ${r(height + band)}" data-band="${band}" data-kind="${kind}" data-base="${r(base)}" data-max="${maxAbs}" data-amp="${r(amp)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(title)}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${parts.join('')}</svg>`;
}

// Biegelinie des gewählten Trägers (aus der Bemessung), im gleichen Stil wie V- und M-Fläche:
// positive Werte (Senkung) unten, Schraffur und Verlauf, Werte an den massgebenden Stellen.
// data: { line: { points: [[x, w]] (w in m), max }, checks: [{ what, w, x, up, allowed }], name, EI }
// options.textScale: Schriftfaktor am Handy wie bei renderDiagrams
export function renderDeflection(data, layout, supportsByX, eventXs = [], decimals = 1, options = {}) {
  const { X } = layout;
  const k = scaleOf(options);
  const print = printOf(options);
  // E·I mit schmalem Leerzeichen als Tausendertrennung wie überall (BS2-16: nicht „17'556“ neben „8 360“)
  const subtitle = tr`+ unten, − oben · ${data.name}, E·I = ${grouped(data.EI)} kNm²`;
  const subRoom = frameOf(k).subRoom;
  const subLines = subtitleLines(subtitle, subRoom, layout.width - 16 * k);
  const frame = frameOf(k, subLines.length);
  const { base, amp, height } = frame;
  const halo = 3 * k;
  const pts = data.line.points.map(([x, w]) => [x, w * 1000]); // mm
  const maxAbs = Math.max(1e-9, ...pts.map(([, w]) => Math.abs(w)));
  const Yv = (w) => base + (w / maxAbs) * amp;
  const kind = 'W';
  const title = t('Biegelinie w [mm]');
  const subY = (i) => 32 * k + i * subRoom * SUB_LINE;
  const widest = subLines.reduce((a, b) => (labelWidth(b, subRoom) > labelWidth(a, subRoom) ? b : a));
  const parts = [];
  parts.push(text(8 * k, 16 * k, title, { anchor: 'start', size: 13 * k, weight: 700, halo }));
  subLines.forEach((line, i) => parts.push(text(8 * k, subY(i), line, { anchor: 'start', size: frame.subSize, color: '#64748b', cls: 'dg-sub', halo })));
  for (const x of eventXs) parts.push(helpLine(X(x), frame, widest));
  parts.push(hatchDefs(kind, base, amp), fillPolygons(pts, X, Yv, kind, print));
  const linePath = pts.map(([x, w], i) => `${i ? 'L' : 'M'}${r(X(x))},${r(Yv(w))}`).join(' ');
  parts.push(`<path d="${linePath}" fill="none" stroke="#334155" stroke-width="1.7" stroke-linejoin="round"/>`);
  parts.push(`<line x1="${r(X(pts[0][0]))}" y1="${r(base)}" x2="${r(X(pts[pts.length - 1][0]))}" y2="${r(base)}" stroke="#1f2933" stroke-width="1.3" shape-rendering="crispEdges"/>`);

  const placed = [];
  const boxOf = (x, y, content, anchor, size) => {
    const width = labelWidth(content, size) + 4;
    const left = anchor === 'end' ? x - width : anchor === 'start' ? x : x - width / 2;
    return { left, right: left + width, top: y - size * 0.86, bottom: y + size * 0.32 }; // mit Unterlängen und weissem Rand
  };
  placed.push(boxOf(8 * k, 16 * k, title, 'start', 13 * k), ...subLines.map((line, i) => boxOf(8 * k, subY(i), line, 'start', subRoom)));
  const gap = 3 * k;
  const free = (b) => b.top >= 1 && b.bottom <= height - 1 && b.left >= 1 && b.right <= layout.width - 1
    && !placed.some((p) => b.left < p.right + gap && b.right > p.left - gap && b.top < p.bottom + gap && b.bottom > p.top - gap);
  // Linienzug und Achse: Beschriftungen kreuzen sie möglichst nicht (SC2-8: „w Kragarm“ lag auf der Kurve)
  const curve = [];
  for (let i = 1; i < pts.length; i++) curve.push([X(pts[i - 1][0]), Yv(pts[i - 1][1]), X(pts[i][0]), Yv(pts[i][1])]);
  const lineHits = lineHitCounter(curve, [[X(pts[0][0]), base, X(pts[pts.length - 1][0]), base]]);
  // erste Stelle ohne Text und ohne Linie, sonst die ohne Text mit den wenigsten Linien
  const tryPlace = (content, candidates, style) => {
    const size = style.size || 12;
    let best = null;
    for (const c of candidates) {
      const b = boxOf(c.x, c.y, content, c.anchor || 'middle', size);
      if (!free(b)) continue;
      const hits = lineHits(b);
      if (!best || hits < best.hits) best = { c, b, hits };
      if (!hits) break;
    }
    if (!best) return false;
    placed.push(best.b);
    parts.push(text(best.c.x, best.c.y, content, { ...style, anchor: best.c.anchor || 'middle', halo }));
    return true;
  };
  const supportMarks = supportsByX.map(([x, name]) => supportMark(X, x, name, base, k));
  for (const mark of supportMarks) parts.push(mark.svg);
  supportsByX.forEach(([x, name], i) => placeSupportName(X, x, name, base, k, tryPlace, ...namesZone(X, supportsByX, i)));
  for (const mark of supportMarks) placed.push(mark.box);
  // Massgebende Werte wie Mmax: Marke auf der Linie, Wert mit Grenzwert, über bzw. unter der Linie
  const marks = data.checks.length ? data.checks : [{ what: 'Feld', w: data.line.max.w, x: data.line.max.x, up: false, allowed: null }];
  // Zwei Kragarme (Abnahme AZ-4): Jeder Wert nennt seine Seite und steht auf ihrer Hälfte (Mitte des Texts auf der Seite
  // der Mitte zwischen beiden Marken). Am Handy mit Schrift-Zoom ist der Text fast so breit wie das Bild: dort steht er
  // bündig am eigenen Bildrand statt vom anderen Kragarm her über die Mitte.
  const arms = marks.filter((c) => /^Kragarm/.test(c.what) && c.w > 1e-7);
  const between = arms.length > 1 ? (X(arms[0].x) + X(arms[1].x)) / 2 : null;
  for (const c of marks) {
    if (!(c.w > 1e-7)) continue;
    const w = (c.up ? -c.w : c.w) * 1000;
    const x = X(c.x);
    const y = Yv(w);
    const bad = Number.isFinite(c.allowed) && c.w > c.allowed + 1e-12;
    const sign = w >= 0 ? 'pos' : 'neg';
    parts.push(`<circle cx="${r(x)}" cy="${r(y)}" r="${r(3.5 * k)}" class="dg-mark dg-${sign}" fill="${w >= 0 ? POS_LINE : NEG_LINE}" stroke="#ffffff" stroke-width="1.5"/>`);
    // „Feld“, „Feld A–B“ (Durchlaufträger) bzw. „Kragarm links/rechts“ (what bleibt deutsch, beam-check.js)
    const side = between === null ? null : c.what === 'Kragarm links' ? 'links' : c.what === 'Kragarm rechts' ? 'rechts' : null;
    const name = side === 'links' ? t('w Kragarm links') : side === 'rechts' ? t('w Kragarm rechts') : /^Kragarm/.test(c.what) ? t('w Kragarm') : 'w';
    const limit = Number.isFinite(c.allowed) ? ` ${bad ? '>' : '≤'} ${label(c.allowed * 1000, decimals)}` : '';
    // mit Grenzwert zählt der Betrag: nach oben „|w Kragarm| = 22.34 > 10.00 mm“ statt „−22.34 > 10.00“ (Prüfrunde 12.12.)
    const content = limit && w < 0 ? `|${name}| = ${label(-w, decimals)}${limit} mm` : `${name} = ${label(w, decimals)}${limit} mm`;
    const ty = w >= 0 ? y + 17 * k : y - 8 * k;
    const away = (w >= 0 ? 13 : -13) * k;
    const size = 12 * k;
    const style = { size, weight: 700, color: bad ? '#dc2626' : w >= 0 ? POS_LINE : NEG_LINE, cls: bad ? 'dg-val bad' : `dg-val dg-${sign}`, halo };
    // zuletzt die andere Seite der Linie (z. B. Kragarm links oben, wo der Untertitel steht): der Wert fehlt sonst
    const other = w >= 0 ? y - 8 * k : y + 17 * k;
    const dx = 8 * k;
    // aussen an der Linie (nicht in der Fläche), auch weiter weg; seitlich weiter, wo der Untertitel steht
    const outside = [ty, ty + away, ty + 2 * away];
    const candidates = [];
    // zwei Kragarme: dazu bündig am eigenen Bildrand, auf beiden Seiten der Linie
    const edge = side === 'links' ? { x: 2, anchor: 'start' } : side === 'rechts' ? { x: layout.width - 2, anchor: 'end' } : null;
    for (const row of outside) {
      candidates.push({ x, y: row }, { x: x + dx, y: row, anchor: 'start' }, { x: x - dx, y: row, anchor: 'end' });
      if (edge) candidates.push({ ...edge, y: row });
    }
    for (const n of [1, 2, 3]) candidates.push({ x: x + dx + n * 30 * k, y: ty + away, anchor: 'start' }, { x: x - dx - n * 30 * k, y: ty + away, anchor: 'end' });
    candidates.push({ x: x + dx, y: other, anchor: 'start' }, { x, y: other }, { x: x - dx, y: other, anchor: 'end' });
    if (edge) for (const row of [other, other - away, other - 2 * away]) candidates.push({ ...edge, y: row });
    // auf der eigenen Seite zuerst; die übrigen Stellen bleiben als Rückfall, damit kein Wert wegfällt
    const mid = (cand) => { const b = boxOf(cand.x, cand.y, content, cand.anchor || 'middle', size); return (b.left + b.right) / 2; };
    const own = (cand) => (side === 'links' ? mid(cand) <= between : mid(cand) >= between);
    const done = tryPlace(content, side ? [...candidates.filter(own), ...candidates.filter((cand) => !own(cand))] : candidates, style);
    // sonst weiter weg am eigenen Bildrand, auf der anderen Seite der Linie (die längeren Texte mit Seite fanden sonst
    // neben dem Untertitel und dem Wert des anderen Kragarms keinen Platz mehr)
    if (!done && edge) tryPlace(content, [3, 4, 5, 6, 7, 8].map((n) => ({ ...edge, y: other - n * away })), style);
  }
  return `<svg class="diagram dg-${kind}${k > 1 ? ' dg-scaled' : ''}" viewBox="0 0 ${layout.width} ${r(height + CURSOR_BAND)}" data-band="${CURSOR_BAND}" data-kind="${kind}" data-base="${r(base)}" data-max="${maxAbs}" data-amp="${r(amp)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(title)}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${parts.join('')}</svg>`;
}

// V- und M-Fläche. options.textScale (optional): Schriftfaktor am Handy, siehe scaleOf
export function renderDiagrams(forces, layout, result, decimals = 2, options = {}) {
  const supportsByX = result.reactions.map((s) => [s.x, s.name]);
  const k = scaleOf(options);
  const print = printOf(options);
  return diagram(forces, layout, 'V', decimals, supportsByX, 0, k, print) + diagram(forces, layout, 'M', decimals, supportsByX, CURSOR_BAND, k, print);
}
