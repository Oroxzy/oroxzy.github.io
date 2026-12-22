// Schaler – Zeichenhelfer der Skizzen des Schalungsdrucks (figure.js, figure-parts.js).
// drawKit(id) bindet den Stil (sketch-style.js) an die kleinen Bausteine: Text mit Schild in Papierfarbe, Pfeil,
// Linien in den Stärken des Plans (cut, edge, thin, verdeckt, Achse), Masse nach shared/dimension.js, Bruchlinie,
// Gelände mit Erdkamm, eigene Muster (Holz längs in senkrechten Bauteilen, Schalhaut liegend).
// Farben stehen als Attribut (Druck, Bild ohne CSS). Im dunklen Farbschema der App färbt css/schaler.css die Stile
// „Einfach“ und „Schraffur“ über die Farbwerte um (Klasse sk-fw am <svg>); die Papierstile bleiben hell. Dort heissen
// die Massklassen skd-* statt dim-*, damit die dunklen Regeln der gemeinsamen app.css sie nicht aufhellen.
import { fixed, escapeHtml } from '../shared/format.js';
import { dimLine, dimSlash, extLine, DIM_STYLE } from '../shared/dimension.js';
import { sketchKit } from './sketch-style.js';

export const r1 = (v) => Math.round(v * 10) / 10;
export const f = (v, d = 2) => fixed(v, d);
// Masszahl mit 2 Stellen, mit 3 nur wenn nötig (Randabstand 0.685, Ankerlage 0.575): so geht jede Kette auf
export const fm = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? f(v, 2) : f(v, 3));
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export { DIM_STYLE };

// geschätzte Breite eines Texts (für Schilder); Indizes „F_A“ zählen ohne den Unterstrich
export const textWidth = (s, size) => String(s).replace(/_/g, '').length * size * 0.56;

// Masslinien und Hilfslinien in den Stärken des Stils (lw.dim, lw.ext) statt 1 px aus shared/dimension.js: Auf einem
// Bauplan sind sie die feinsten Linien neben der Schraffur (Linienhierarchie, Wunsch des Nutzers 22.12.2026)
export const thinDims = (svg, lw) => svg
  .replace(/(<line class="dim-line(?:-color)?"[^>]*? stroke-width=")1(")/g, `$1${lw.dim}$2`)
  .replace(/(<line class="dim-ext"[^>]*? stroke-width=")1(")/g, `$1${lw.ext}$2`);

export function drawKit(id) {
  const S = sketchKit(id);
  const { pal, lw } = S;
  // Linienstärken: mid liegt zwischen Schnitt und Ansicht (geschnittene schlanke Teile wie Träger und Schalhaut)
  const w = { cut: lw.cut, mid: r1((lw.cut + lw.edge) / 2), edge: lw.edge, ground: lw.ground, thin: lw.thin, hatch: lw.hatch };
  // Stützbock in Ansicht: helle Füllung in der Farbe des Bocks (Papierstile: Papier)
  const braceFill = S.paper ? pal.paper : '#e9ddfd';

  // ----- Text -----
  // Indizes als „F_A“ tiefgestellt; ital: Formelzeichen kursiv (Buchstabe vor dem Index bzw. vor „ =“)
  const it = (ch) => (S.italic ? `<tspan font-style="italic">${ch}</tspan>` : ch);
  function fmt(s, ital = true) {
    // Minuszeichen statt Bindestrich vor einer Zahl (TB11)
    let t = escapeHtml(String(s)).replace(/(^|[\s=(])-(?=\.?\d)/g, '$1−');
    if (ital && S.italic) t = t.replace(/(^|[\s·(])([A-Za-zσγℓ])(?= =)/g, (m, lead, ch) => lead + it(ch));
    return t.replace(/([A-Za-zσγℓ])_([A-Za-z0-9]+)/g, (m, ch, sub) => `${ital ? it(ch) : ch}<tspan dy="3" font-size="0.75em">${sub}</tspan><tspan dy="-3">​</tspan>`);
  }
  const txt = (x, y, s, { anchor = 'start', size = 12, color = pal.ink, cls = 'sk-text', weight = '', ital = true, rot = 0 } = {}) => `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}${rot ? ` transform="rotate(${rot} ${r1(x)} ${r1(y)})"` : ''}>${fmt(s, ital)}</text>`;
  // Schild in Papierfarbe hinter einem Text: Schraffuren und Linien laufen sonst durch die Schrift
  function plate(x, y, s, size = 12, anchor = 'start') {
    const tw = textWidth(s, size) + 6;
    const x0 = anchor === 'end' ? x - tw + 3 : anchor === 'middle' ? x - tw / 2 : x - 3;
    return `<rect class="sk-paper" x="${r1(x0)}" y="${r1(y - size * 0.95)}" width="${r1(tw)}" height="${r1(size * 1.3)}" rx="2" fill="${pal.paper}" fill-opacity="0.92"/>`;
  }
  const label = (x, y, s, opts = {}) => plate(x, y, s, opts.size || 12, opts.anchor || 'start') + txt(x, y, s, opts);
  // senkrechter Text mit Schild (Mitte bei x, y)
  function vLabel(x, y, s, { size = 10.5, color = pal.muted, cls = 'sk-muted', weight = '600' } = {}) {
    const tw = textWidth(s, size) + 6;
    return `<rect class="sk-paper" x="${r1(x - size)}" y="${r1(y - tw / 2)}" width="${r1(size * 1.35)}" height="${r1(tw)}" rx="2" fill="${pal.paper}" fill-opacity="0.92"/>`
      + `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="${color}" transform="rotate(-90 ${r1(x)} ${r1(y)})">${fmt(s)}</text>`;
  }
  const title = (x, t, anchor = 'start') => txt(x, 16, t, { anchor, size: 11.5, color: pal.muted, cls: 'sk-muted', weight: '600' });

  // ----- Linien und Flächen -----
  const line = (x1, y1, x2, y2, color = pal.ink, width = w.edge, { dash = '', cls = '', cap = '' } = {}) => `<line${cls ? ` class="${cls}"` : ''} x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}/>`;
  const path = (d, { fill = 'none', stroke = pal.ink, width = w.edge, cls = '', dash = '', join = 'round', cap = '', opacity = null } = {}) => `<path${cls ? ` class="${cls}"` : ''} d="${d}" fill="${fill}"${opacity !== null ? ` fill-opacity="${opacity}"` : ''} stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${width}" stroke-linejoin="${join}"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}/>`;
  const rect = (x, y, wd, h, { fill = pal.paper, stroke = pal.ink, width = w.edge, cls = '', rx = 0, opacity = null, dash = '' } = {}) => `<rect${cls ? ` class="${cls}"` : ''} x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(0, wd))}" height="${r1(Math.max(0, h))}"${rx ? ` rx="${rx}"` : ''} fill="${fill}"${opacity !== null ? ` fill-opacity="${opacity}"` : ''} stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${width}"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  // Rechteck zwischen zwei x (Reihenfolge egal)
  const box = (xa, xb, y, h, opts) => rect(Math.min(xa, xb), y, Math.abs(xb - xa), h, opts);
  const circle = (cx, cy, r, { fill = pal.paper, stroke = pal.ink, width = w.edge, cls = '' } = {}) => `<circle${cls ? ` class="${cls}"` : ''} cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${fill}" stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${width}"` : ''}/>`;
  // Schraube bzw. Bolzen von vorn (Blick auf den Kopf): Sechskant mit Schlüsselweite 2 r in der Farbe des Bauteils,
  // ab r = 1.6 mit hellem Punkt für das Schaftende. Ein Element (bzw. zwei), die Klasse bleibt am Sechskant.
  const bolt = (cx, cy, r, color = pal.steelLine, cls = 'sk-bolt') => {
    const R = r * 1.16;
    const pts = [0, 1, 2, 3, 4, 5].map((i) => `${r1(cx + R * Math.sin((i * Math.PI) / 3))},${r1(cy - R * Math.cos((i * Math.PI) / 3))}`).join(' ');
    return `<polygon class="${cls}" points="${pts}" fill="${color}" stroke="${color}" stroke-width="0.4" stroke-linejoin="round"/>`
      + (r >= 1.6 ? `<path class="sk-thread sk-bolt-eye" d="M${r1(cx)},${r1(cy)}h0" fill="none" stroke="${pal.paper}" stroke-width="${r1(r * 0.7)}" stroke-linecap="round"/>` : '');
  };
  // verdeckte Kante (gestrichelt) und Achse (strichpunktiert), beide fein
  const hidden = (x1, y1, x2, y2, color = pal.muted, cls = 'sk-hidden') => line(x1, y1, x2, y2, color, w.thin + 0.15, { dash: lw.hidden, cls });
  const axis = (x1, y1, x2, y2, color = pal.muted, cls = 'sk-axis') => line(x1, y1, x2, y2, color, w.thin, { dash: lw.axis, cls });

  // Pfeil von (x1, y1) nach (x2, y2) mit Spitze am Ende
  function arrow(x1, y1, x2, y2, color, { width = 1.6, head = 7, cls = '' } = {}) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const hx1 = x2 - head * Math.cos(a - 0.4);
    const hy1 = y2 - head * Math.sin(a - 0.4);
    const hx2 = x2 - head * Math.cos(a + 0.4);
    const hy2 = y2 - head * Math.sin(a + 0.4);
    return `<g class="${cls}"><line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2 - 0.6 * head * Math.cos(a))}" y2="${r1(y2 - 0.6 * head * Math.sin(a))}" stroke="${color}" stroke-width="${width}"/><path d="M${r1(x2)},${r1(y2)} L${r1(hx1)},${r1(hy1)} L${r1(hx2)},${r1(hy2)} Z" fill="${color}"/></g>`;
  }

  // ----- Masse -----
  const dimText = (x, y, s, { anchor = 'middle', rot = 0 } = {}) => `<text class="dim-text" x="${r1(x)}" y="${r1(y)}" font-size="${DIM_STYLE.size}" text-anchor="${anchor}" fill="${DIM_STYLE.text}"${rot ? ` transform="rotate(${rot} ${r1(x)} ${r1(y)})"` : ''}>${fmt(s, false)}</text>`;
  // senkrechtes Mass zwischen y1 und y2 bei x, Hilfslinien ab xFrom
  function vDim(x, y1, y2, text, xFrom = null, { plate = false, out = 0 } = {}) {
    let s = '';
    if (xFrom !== null) {
      const dir = Math.sign(x - xFrom) || 1;
      s += extLine(xFrom + dir * DIM_STYLE.gap, y1, x + dir * DIM_STYLE.extOver, y1);
      s += extLine(xFrom + dir * DIM_STYLE.gap, y2, x + dir * DIM_STYLE.extOver, y2);
    }
    s += dimLine(x, Math.min(y1, y2) - DIM_STYLE.lineOver, x, Math.max(y1, y2) + DIM_STYLE.lineOver);
    s += dimSlash(x, y1, true) + dimSlash(x, y2, true);
    // Feld niedriger, als die Zahl lang ist (z. B. 0.20 m über dem Spiegel): Zahl waagrecht zwischen die Hilfslinien
    // setzen statt gedreht über beide Schrägstriche
    const fits = (t) => xFrom !== null && Math.abs(xFrom - x) > textWidth(t, DIM_STYLE.size) * 0.85 + 13;
    if (Math.abs(y2 - y1) < textWidth(text, DIM_STYLE.size) * 0.85 + 2 && (fits(text) || fits(text.replace(/ m$/, '')))) {
      // reicht der Platz bis zum Bauteil nicht, fällt die Einheit weg (sie steht am Mass daneben)
      if (!fits(text)) text = text.replace(/ m$/, '');
      const tw = textWidth(text, DIM_STYLE.size) * 0.85;
      const side = Math.sign(xFrom - x) || 1;
      const xt = x + side * 9;
      const ym = (y1 + y2) / 2;
      return s + `<rect class="sk-paper sk-dim-plate" x="${r1(side > 0 ? xt - 2 : xt - tw - 2)}" y="${r1(ym - 6)}" width="${r1(tw + 4)}" height="12" rx="2" fill="${pal.paper}"/>` + dimText(xt, ym + 4, text, { anchor: side > 0 ? 'start' : 'end' });
    }
    // out (±1): Feld einer Kette, in das die gedrehte Zahl nicht passt (eng liegende Gurte) – Zahl waagrecht auf die
    // freie Seite der Masslinie; unter 12 px Feldhöhe ohne Zahl (zwei Nachbarn stiessen sonst zusammen)
    if (out && Math.abs(y2 - y1) < textWidth(text, DIM_STYLE.size) * 0.85 + 2) {
      return Math.abs(y2 - y1) < 12 ? s : s + dimText(x + out * 9, (y1 + y2) / 2 + 4, text, { anchor: out > 0 ? 'start' : 'end' });
    }
    // plate: Schild hinter der gedrehten Zahl, wo Höhenlinien das Mass kreuzen (h_s im Druckbild)
    if (plate) {
      const th = Math.min(textWidth(text, DIM_STYLE.size) * 0.9 + 4, Math.abs(y2 - y1) - 2 * DIM_STYLE.slash - 2);
      if (th > 8) s += `<rect class="sk-paper sk-dim-plate" x="${r1(x - DIM_STYLE.textGap - 10.5)}" y="${r1((y1 + y2) / 2 - th / 2)}" width="13.5" height="${r1(th)}" rx="2" fill="${pal.paper}"/>`;
    }
    return s + dimText(x - DIM_STYLE.textGap, (y1 + y2) / 2, text, { rot: -90 });
  }
  // Masszahl über einer waagrechten Masslinie
  const hText = (x, y, text) => dimText(x, y - DIM_STYLE.textGap, text);
  const hDim = (x1, x2, y, text) => dimLine(Math.min(x1, x2) - DIM_STYLE.lineOver, y, Math.max(x1, x2) + DIM_STYLE.lineOver, y) + dimSlash(x1, y) + dimSlash(x2, y) + hText((x1 + x2) / 2, y, text);
  // Masskette auf einer waagrechten Linie bei y: Punkte in m, Felder mit Zahl; gleiche innere Felder als
  // „n × s = Summe“. X: m → px (null = im Bruch), from: Hilfslinien ab dieser Höhe
  function hChain(y, points, X, from, { group = true } = {}) {
    let s = '';
    const vis = points.filter((x) => X(x) !== null);
    if (vis.length < 2) return s;
    s += dimLine(X(vis[0]) - DIM_STYLE.lineOver, y, X(vis[vis.length - 1]) + DIM_STYLE.lineOver, y);
    // Hilfslinien nur, wenn die Stellen nicht zu dicht stehen (sonst nur an den Enden)
    const dense = vis.some((x, i) => i > 0 && X(x) - X(vis[i - 1]) < 14 && X(x) - X(vis[i - 1]) > 0);
    vis.forEach((x, i) => {
      s += dimSlash(X(x), y);
      if (from !== null && (!dense || i === 0 || i === vis.length - 1)) s += extLine(X(x), from + DIM_STYLE.gap, X(x), y + DIM_STYLE.extOver);
    });
    const fields = [];
    for (let i = 0; i < points.length - 1; i++) fields.push({ a: points[i], b: points[i + 1], d: points[i + 1] - points[i] });
    const n = fields.length;
    const mid = (a, b) => {
      const pa = X(a);
      const pb = X(b);
      if (pa !== null && pb !== null) return (pa + pb) / 2;
      return pa !== null ? pa + 30 : pb !== null ? pb - 30 : null;
    };
    let grouped = group && n >= 4 && fields.slice(1, -1).every((g) => Math.abs(g.d - fields[1].d) < 1e-4);
    if (grouped && n > 3) {
      // kurze Kette (z. B. Wand 1.20 m): „n × s = Summe“ stiesse an die Zahlen der Randfelder – dann jedes Feld einzeln
      const [p0, pa, pb, p1] = [X(fields[0].a), X(fields[1].a), X(fields[n - 2].b), X(fields[n - 1].b)];
      const half = (t) => (textWidth(t, DIM_STYLE.size) * 0.9) / 2;
      const tg = half(`${n - 2} × ${fm(fields[1].d)} = ${fm(fields[n - 2].b - fields[1].a)}`);
      if ([p0, pa, pb, p1].every((v) => v !== null) && ((pa + pb) / 2 - tg < (p0 + pa) / 2 + half(fm(fields[0].d)) + 4 || (pa + pb) / 2 + tg > (pb + p1) / 2 - half(fm(fields[n - 1].d)) - 4)) grouped = false;
    }
    if (grouped) {
      const k = n - 2;
      const inner = fields[1].d;
      for (const g of [fields[0], fields[n - 1]]) {
        const m = mid(g.a, g.b);
        if (m !== null) s += hText(m, y, fm(g.d));
      }
      const m = mid(fields[1].a, fields[n - 2].b);
      if (m !== null) {
        // „n × s = Summe“ ist breiter als ein Feld: Schild in Papierfarbe, damit keine Hilfslinie durch die Zahl läuft
        const t = k > 1 ? `${k} × ${fm(inner)} = ${fm(fields[n - 2].b - fields[1].a)}` : fm(inner);
        const tw = textWidth(t, DIM_STYLE.size) + 4;
        // und 2 px höher als die Randfelder, damit die Schrägstriche darunter die Ziffern nicht berühren
        const up = k > 1 ? 2 : 0;
        if (k > 1) s += `<rect class="sk-paper sk-dim-plate" x="${r1(m - tw / 2)}" y="${r1(y - up - DIM_STYLE.textGap - 10.5)}" width="${r1(tw)}" height="11.5" rx="2" fill="${pal.paper}"/>`;
        s += hText(m, y - up, t);
      }
    } else {
      for (const g of fields) {
        const m = mid(g.a, g.b);
        if (m !== null && (X(g.a) === null || X(g.b) === null || Math.abs(X(g.b) - X(g.a)) > 22)) s += hText(m, y, fm(g.d));
      }
    }
    return s;
  }

  // ----- Zeichen des Plans -----
  // Bruchlinie (Zickzack) senkrecht bei x zwischen y1 und y2
  const brk = (x, y1, y2) => {
    const ym = (y1 + y2) / 2;
    return path(`M${r1(x)},${r1(y1)} V${r1(ym - 6)} L${r1(x + 4)},${r1(ym - 3)} L${r1(x - 4)},${r1(ym + 3)} L${r1(x)},${r1(ym + 6)} V${r1(y2)}`, { stroke: pal.muted, width: w.thin + 0.4, cls: 'sk-break', join: 'miter' });
  };
  // Gelände: Linie mit Erdkamm darunter (down) bzw. darüber
  const ground = (x0, x1, y, down = true) => line(x0, y, x1, y, pal.ground, w.ground, { cls: 'sk-ground' }) + S.comb(x0, x1, y, { down });
  // senkrechte Erdlinie bei x (Erdreich links davon)
  function groundV(x, y1, y2) {
    let d = '';
    for (let y = y1 + 4; y <= y2 - 4; y += 9) d += `M${r1(x - 1)},${r1(y)} l-5.5,5.5`;
    return line(x, y1, x, y2, pal.ground, w.ground, { cls: 'sk-ground' }) + path(d, { stroke: pal.ground, width: lw.hatch + 0.3, cls: 'sk-comb' });
  }
  // Spiegel: Dreieck auf der Linie
  const levelMark = (x, y, color = pal.muted) => path(`M${r1(x - 6)},${r1(y - 9)} L${r1(x + 6)},${r1(y - 9)} L${r1(x)},${r1(y - 1)} Z`, { stroke: color, width: w.thin + 0.5, cls: 'sk-surface', fill: pal.paper });

  // ----- eigene Muster -----
  const pats = {
    // Holz längs in senkrechten Bauteilen (Trägergurt im Längsschnitt): Faserlinien senkrecht, versetzt
    grainV: () => (S.hatched ? S.pattern('holzv', 7, 46, `<path d="M2,0V30M5.5,14V46" fill="none" stroke="${pal.woodLine}" stroke-width="${lw.hatch}" stroke-opacity="0.55" stroke-linecap="round"/>`) : null),
    // Mehrschichtplatte liegend: Lagen waagrecht
    plyH: () => (S.hatched ? S.lines('platteh', pal.woodLine, 2.6, lw.hatch * 0.8, 0, 0.7) : null),
    // Stahl in Ansicht bleibt leer; Dämmstoff/Aussparung: weite Schrägschraffur
    void: () => (S.hatched ? S.lines('leer', pal.muted, 6, lw.hatch, 45, 0.6) : null),
  };
  // Fläche mit eigenem Muster über einer Grundfarbe
  const patRect = (x, y, wd, h, base, pat, cls = '') => rect(x, y, wd, h, { fill: base, stroke: 'none', cls }) + (pat ? rect(x, y, wd, h, { fill: pat, stroke: 'none' }) : '');

  // ----- <svg> -----
  const open = (cls, W, H, aria) => `<svg class="diagram sk sk-fw sk-st-${S.style} ${cls}${S.svgClass ? ` ${S.svgClass}` : ''}" viewBox="0 0 ${r1(W)} ${r1(H)}" style="--sk-w:${r1(W)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(aria)}" ${S.svgAttrs()}>${S.background(W, H)}`;
  // Papierstile: Masse in der Tinte des Stils, eigene Klassen (bleiben im dunklen Farbschema dunkel auf Papier)
  function close(body) {
    let s = thinDims(`${body}${S.defs()}</svg>`, lw);
    if (S.paper) {
      s = s.replace(/class="dim-(line|ext|tick|text)"/g, 'class="skd-$1"');
      if (S.style === 'sepia') s = s.split(`stroke="${DIM_STYLE.line}"`).join('stroke="#7a6650"').split(`stroke="${DIM_STYLE.ext}"`).join('stroke="#a8977c"').split(`stroke="${DIM_STYLE.term}"`).join(`stroke="${pal.ink}"`).split(`fill="${DIM_STYLE.text}"`).join(`fill="${pal.ink}"`);
      else s = s.split(`stroke="${DIM_STYLE.term}"`).join(`stroke="${pal.ink}"`).split(`fill="${DIM_STYLE.text}"`).join(`fill="${pal.ink}"`);
    }
    return s;
  }

  return { S, pal, lw, w, braceFill, fmt, txt, plate, label, vLabel, title, line, path, rect, box, circle, bolt, hidden, axis, arrow, dimText, vDim, hText, hDim, hChain, brk, ground, groundV, levelMark, pats, patRect, open, close };
}

// Achse längs der Wand (Ansicht, Grundriss): Massstab höchstens maxSc. Reicht der Platz für minSc nicht und stehen
// mindestens 5 Stellen in der Reihe, fällt die Mitte weg (Bruch jeweils in der Mitte zwischen zwei Stellen).
// X(x): m → px (null im Bruch); pieces(a, b): sichtbare Teilstücke von a bis b
export function lengthAxis({ Lw, over, availW, padL, row, minSc, maxSc, allowBreak = true }) {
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
