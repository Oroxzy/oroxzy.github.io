// Schraffuren und Bodensignaturen im Druck als echte Linien. Chrome legt jedes SVG-Muster (<pattern>) im PDF als Pixelbild
// mit 96 dpi ab: grobe Schraffur auf dem Papier und bis 200 kB je Fläche. Für den Druck wird das Muster darum ausgelegt
// und an der Fläche abgeschnitten (clipPath); am Bildschirm und im gespeicherten Bild bleibt es beim Muster.

const r2 = (v) => Math.round(v * 100) / 100;
const num = (text, name, fallback = 0) => {
  const m = text.match(new RegExp(`\\s${name}="([^"]*)"`));
  const v = m ? Number(m[1]) : NaN;
  return Number.isFinite(v) ? v : fallback;
};
const str = (text, name) => (text.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1] || '';
const MAX_TILES = 20000;

// Muster { width, height, body, transform: '' | 'rotate(45)' } über den Kasten box { x, y, width, height } ausgelegt:
// ein <path> je Element der Kachel (Punkt, Ring, Strich). null, wenn etwas darin nicht bekannt ist – dann bleibt das Muster.
export function hatchPaths({ width, height, body, transform = '' }, box) {
  if (!(width > 0) || !(height > 0) || !(box && box.width >= 0 && box.height >= 0)) return null;
  const turn = transform.match(/^rotate\((-?[\d.]+)\)$/);
  if (transform && !turn) return null;
  const a = turn ? (-Number(turn[1]) * Math.PI) / 180 : 0;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => {
    const x = box.x + i * box.width;
    const y = box.y + j * box.height;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  });
  const span = (k, size) => [Math.floor(Math.min(...corners.map((c) => c[k])) / size) - 1, Math.ceil(Math.max(...corners.map((c) => c[k])) / size) + 1];
  const [i0, i1] = span(0, width);
  const [j0, j1] = span(1, height);
  if ((i1 - i0) * (j1 - j0) > MAX_TILES) return null;
  const tiles = (piece) => {
    let d = '';
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) d += piece(i * width, j * height);
    return d;
  };
  const out = [];
  for (const [el, tag] of body.matchAll(/<(\w+)\b[^>]*>/g)) {
    const cls = str(el, 'class');
    const stroke = str(el, 'stroke');
    const pen = (color, w, opacity, cap) => `class="${cls}" fill="none" stroke="${color}" stroke-width="${w}"${opacity ? ` stroke-opacity="${opacity}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}`;
    if (tag === 'circle') {
      const [cx, cy, r] = [num(el, 'cx'), num(el, 'cy'), num(el, 'r')];
      const fill = str(el, 'fill');
      if (fill && fill !== 'none') out.push(`<path d="${tiles((x, y) => `M${r2(x + cx)},${r2(y + cy)}h.01`)}" ${pen(fill, r2(2 * r), str(el, 'fill-opacity'), 'round').replace(/class="([^"]*)"/, 'class="gb-sig-dot"')}/>`);
      else if (stroke) out.push(`<path d="${tiles((x, y) => `M${r2(x + cx - r)},${r2(y + cy)}a${r},${r} 0 1,0 ${r2(2 * r)},0a${r},${r} 0 1,0 ${r2(-2 * r)},0`)}" ${pen(stroke, num(el, 'stroke-width', 1), str(el, 'stroke-opacity'))}/>`);
      else return null;
    } else if (tag === 'line' && stroke) {
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((name) => num(el, name));
      let d = '';
      // Strich über die ganze Kachel: eine durchgehende Linie je Reihe
      if (y1 === y2 && Math.min(x1, x2) <= 0 && Math.max(x1, x2) >= width) for (let j = j0; j < j1; j++) d += `M${r2(i0 * width)},${r2(j * height + y1)}H${r2(i1 * width)}`;
      else d = tiles((x, y) => `M${r2(x + x1)},${r2(y + y1)}L${r2(x + x2)},${r2(y + y2)}`);
      out.push(`<path d="${d}" ${pen(stroke, num(el, 'stroke-width', 1), str(el, 'stroke-opacity'), str(el, 'stroke-linecap'))}/>`);
    } else if (tag === 'path' && stroke && /^(?:M-?[\d.]+,-?[\d.]+(?:[a-z][-\d., ]*)*)+$/.test(str(el, 'd'))) {
      // nur die Anfangspunkte M stehen absolut, der Rest ist relativ
      const d = str(el, 'd');
      out.push(`<path d="${tiles((x, y) => d.replace(/M(-?[\d.]+),(-?[\d.]+)/g, (_, px, py) => `M${r2(x + Number(px))},${r2(y + Number(py))}`))}" ${pen(stroke, num(el, 'stroke-width', 1), str(el, 'stroke-opacity'), str(el, 'stroke-linecap'))}/>`);
    } else return null;
  }
  return out.length ? out.join('') : null;
}

// Alle mit einem Muster gefüllten Flächen der Skizze auslegen. Gibt die Zahl der ersetzten Flächen zurück.
export function expandHatches(svg) {
  if (!svg || typeof svg.querySelectorAll !== 'function') return 0;
  let n = 0;
  for (const shape of svg.querySelectorAll('[fill^="url(#"]')) {
    const id = shape.getAttribute('fill').slice(5, -1);
    const pattern = [...svg.querySelectorAll('pattern')].find((p) => p.id === id);
    if (!pattern || shape.closest('pattern, clipPath, defs')) continue;
    const style = getComputedStyle(shape);
    if (style.display === 'none' || Number(style.fillOpacity) < 1) continue;
    const paths = hatchPaths({ width: Number(pattern.getAttribute('width')), height: Number(pattern.getAttribute('height')), body: pattern.innerHTML.replace(/ xmlns="[^"]*"/g, ''), transform: pattern.getAttribute('patternTransform') || '' }, shape.getBBox());
    if (!paths) continue;
    const clipId = `${id}-schnitt${n}`;
    const cut = shape.cloneNode(false);
    for (const name of ['id', 'class', 'fill', 'stroke', 'stroke-width', 'style']) cut.removeAttribute(name);
    const transform = pattern.getAttribute('patternTransform');
    shape.insertAdjacentHTML('beforebegin', `<clipPath id="${clipId}">${cut.outerHTML}</clipPath><g class="gb-hatch-lines" clip-path="url(#${clipId})"><g${transform ? ` transform="${transform}"` : ''}>${paths}</g></g>`);
    shape.setAttribute('fill', 'none');
    n++;
  }
  return n;
}
