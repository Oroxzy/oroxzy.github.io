// Schraffuren und Bodensignaturen im Druck als echte Linien (nach Grundbauer, print-hatch.js). Chrome legt jedes
// SVG-Muster (<pattern>) im PDF als Pixelbild mit 96 dpi ab: grobe Schraffur auf dem Papier und bis 5 MB je Ausdruck.
// Vor dem Druck wird das Muster darum ausgelegt und an der Fläche abgeschnitten (clipPath); nach dem Druck kommt das
// Muster zurück. Am Bildschirm bleibt es beim Muster.

const r2 = (v) => Math.round(v * 100) / 100;
const num = (text, name, fallback = 0) => {
  const m = text.match(new RegExp(`\\s${name}="([^"]*)"`));
  const v = m ? Number(m[1]) : NaN;
  return Number.isFinite(v) ? v : fallback;
};
const str = (text, name) => (text.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1] || '';
const MAX_TILES = 20000;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
// je Befehl: welche Zahlen (Stelle in der Gruppe) x bzw. y sind, und wie viele Zahlen eine Gruppe hat
const ABS = { M: [2, [0], [1]], L: [2, [0], [1]], T: [2, [0], [1]], H: [1, [0], []], V: [1, [], [0]], C: [6, [0, 2, 4], [1, 3, 5]], S: [4, [0, 2], [1, 3]], Q: [4, [0, 2], [1, 3]], A: [7, [5], [6]] };

// Pfad um (dx, dy) verschieben: absolute Befehle bekommen den Versatz, relative bleiben. null, wenn er nicht lesbar ist.
export function shiftPath(d, dx, dy) {
  if (!/^\s*[Mm]/.test(d) || /[^MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]/.test(d)) return null;
  let out = '';
  for (const [, cmd, args] of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
    const nums = (args.match(NUMBER) || []).map(Number);
    const rule = ABS[cmd];
    if (/[Zz]/.test(cmd)) { out += cmd; continue; }
    const [size, xs, ys] = rule || ABS[cmd.toUpperCase()];
    if (!nums.length || nums.length % size) return null;
    if (rule) for (let g = 0; g < nums.length; g += size) {
      for (const i of xs) nums[g + i] += dx;
      for (const i of ys) nums[g + i] += dy;
    }
    out += cmd + nums.map(r2).join(',');
  }
  return out;
}

// Muster { width, height, body, transform: '' | 'rotate(45)' } über den Kasten box { x, y, width, height } ausgelegt:
// ein <path> je Element der Kachel (Punkt, Ring, Strich, Pfad). null, wenn etwas darin nicht bekannt ist – dann
// bleibt das Muster.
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
    const stroke = str(el, 'stroke');
    const fill = str(el, 'fill');
    // Klasse bleibt (Farben im dunklen Thema am Bildschirm hinter dem Druckdialog), ausser beim Punkt: der wird ein Strich
    const cls = str(el, 'class');
    const pen = (color, w, opacity, cap, join, keep = true) => `${keep && cls ? `class="${cls}" ` : ''}fill="none" stroke="${color}" stroke-width="${w}"${opacity ? ` stroke-opacity="${opacity}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}${join ? ` stroke-linejoin="${join}"` : ''}`;
    if (tag === 'circle') {
      const [cx, cy, r] = [num(el, 'cx'), num(el, 'cy'), num(el, 'r')];
      if (fill && fill !== 'none') out.push(`<path d="${tiles((x, y) => `M${r2(x + cx)},${r2(y + cy)}h.01`)}" ${pen(fill, r2(2 * r), str(el, 'fill-opacity'), 'round', '', false)}/>`);
      else if (stroke) out.push(`<path d="${tiles((x, y) => `M${r2(x + cx - r)},${r2(y + cy)}a${r},${r} 0 1,0 ${r2(2 * r)},0a${r},${r} 0 1,0 ${r2(-2 * r)},0`)}" ${pen(stroke, num(el, 'stroke-width', 1), str(el, 'stroke-opacity'))}/>`);
      else return null;
    } else if (tag === 'line' && stroke) {
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((name) => num(el, name));
      let d = '';
      // Strich über die ganze Kachel: eine durchgehende Linie je Reihe
      if (y1 === y2 && Math.min(x1, x2) <= 0 && Math.max(x1, x2) >= width) for (let j = j0; j < j1; j++) d += `M${r2(i0 * width)},${r2(j * height + y1)}H${r2(i1 * width)}`;
      else d = tiles((x, y) => `M${r2(x + x1)},${r2(y + y1)}L${r2(x + x2)},${r2(y + y2)}`);
      out.push(`<path d="${d}" ${pen(stroke, num(el, 'stroke-width', 1), str(el, 'stroke-opacity'), str(el, 'stroke-linecap'))}/>`);
    } else if (tag === 'path' && stroke && (!fill || fill === 'none')) {
      const d = str(el, 'd');
      if (shiftPath(d, 0, 0) === null) return null;
      out.push(`<path d="${tiles((x, y) => shiftPath(d, x, y))}" ${pen(stroke, num(el, 'stroke-width', 1), str(el, 'stroke-opacity'), str(el, 'stroke-linecap'), str(el, 'stroke-linejoin'))}/>`);
    } else return null;
  }
  return out.length ? out.join('') : null;
}

// Alle mit einem Muster gefüllten Flächen der Skizzen unter root auslegen. Gibt eine Funktion zurück, die das Muster
// wieder herstellt (nach dem Druck), und in n die Zahl der ersetzten Flächen.
export function expandHatches(root) {
  const undo = [];
  const restore = () => { while (undo.length) undo.pop()(); };
  restore.n = 0;
  if (!root || typeof root.querySelectorAll !== 'function') return restore;
  for (const svg of root.querySelectorAll('svg')) {
    const pats = new Map([...svg.querySelectorAll('pattern')].map((p) => [p.id, p]));
    for (const shape of svg.querySelectorAll('[fill^="url(#"]')) {
      const id = shape.getAttribute('fill').slice(5, -1);
      const pattern = pats.get(id);
      if (!pattern || shape.closest('pattern, clipPath, defs, mask')) continue;
      const style = getComputedStyle(shape);
      if (style.display === 'none' || Number(style.fillOpacity) < 1 || Number(shape.getAttribute('fill-opacity') ?? 1) < 1) continue;
      let box;
      try { box = shape.getBBox(); } catch { continue; }
      if (!(box.width > 0 && box.height > 0)) continue;
      const transform = pattern.getAttribute('patternTransform') || '';
      const paths = hatchPaths({ width: Number(pattern.getAttribute('width')), height: Number(pattern.getAttribute('height')), body: pattern.innerHTML.replace(/ xmlns="[^"]*"/g, ''), transform }, box);
      if (!paths) continue;
      const clipId = `${id}-druck${restore.n}`;
      const cut = shape.cloneNode(false);
      const own = cut.getAttribute('transform') || '';
      for (const name of ['id', 'class', 'fill', 'stroke', 'stroke-width', 'style', 'transform', 'filter']) cut.removeAttribute(name);
      // Linien im selben Koordinatensystem wie die Fläche (eigene Verschiebung der Fläche mitnehmen)
      const html = `<g class="sk-hatch-lines"${own ? ` transform="${own}"` : ''}><clipPath id="${clipId}">${cut.outerHTML}</clipPath><g clip-path="url(#${clipId})"><g${transform ? ` transform="${transform}"` : ''}>${paths}</g></g></g>`;
      shape.insertAdjacentHTML('beforebegin', html);
      const added = shape.previousElementSibling;
      shape.setAttribute('fill', 'none');
      undo.push(() => { added.remove(); shape.setAttribute('fill', `url(#${id})`); });
      restore.n++;
    }
  }
  return restore;
}
