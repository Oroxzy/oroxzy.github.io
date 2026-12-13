// Skizze (auf Wunsch mit V-, M- und w-Fläche) als Bild speichern: PNG für Word und Abgaben, SVG als Vektor.
// Die Zeichnungen werden geklont, ihre berechneten Stile direkt eingetragen (das Bild braucht kein CSS)
// und alles Interaktive entfernt (Griffe, Trefferflächen, Tippflächen fürs Handy, Markierungen, Raster, Mauszeiger und
// Koordinaten) – in allen Apps gleich, die App muss dafür nichts selbst entfernen.
import { t } from './i18n.js';

const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity',
  'stroke-opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'paint-order',
  'display', 'visibility', 'shape-rendering', 'stop-color', 'stop-opacity'];
const REMOVE = '.hit-layer, .hl-layer, .lever-layer, .touch-layer, .touch-hit, .cursor-layer, .drag-ghost, .diagram-cursor, .grip, .grip-node, .grip-mid, .vertex, .pivot-toggle, .grid, #sc-grid-dots';
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

function xml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Stil eines Elements als style-Attribut für das gespeicherte Bild (berechnete Werte).
// Untertitel der Flächen (text.dg-sub): Die Handy-Regel in app.css (14 px unter 480 px Fensterbreite) gilt dem
// verkleinert gezeigten Bild, nicht dem gespeicherten – dort zählt die Grösse aus dem Bild selbst (Attribut), sonst
// wäre der Untertitel grösser als der Titel und das Bild hinge von der Fensterbreite ab.
export function inlineStyle(element, style) {
  const own = element.classList && element.classList.contains('dg-sub') && element.getAttribute('font-size');
  return PROPS.map((p) => `${p}:${p === 'font-size' && own ? `${own}px` : style.getPropertyValue(p)}`).join(';')
    // Verweise wie url("http://…#id") auf url(#id) kürzen, sonst findet das Bild die Muster nicht
    .replace(/url\("?[^#")]*#([^")]+)"?\)/g, 'url(#$1)');
}

function inlineClone(live) {
  const copy = live.cloneNode(true);
  const from = [live, ...live.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((element, i) => {
    to[i].setAttribute('style', inlineStyle(element, getComputedStyle(element)));
  });
  copy.querySelectorAll(REMOVE).forEach((element) => element.remove());
  // Grösse in Einheiten der Zeichnung (viewBox), nicht wie gross sie gerade am Bildschirm steht
  const box = live.getBoundingClientRect();
  const vb = live.viewBox && live.viewBox.baseVal && live.viewBox.baseVal.width > 0 ? live.viewBox.baseVal : null;
  return { svg: copy, view: vb ? { x: vb.x, y: vb.y, width: vb.width, height: vb.height } : { x: 0, y: 0, width: box.width, height: box.height } };
}

function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Inhalt einer Kopie messen (ohne Trefferflächen und Griffe, die schon entfernt sind): unsichtbar ins Dokument hängen
function contentBox(part) {
  const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  host.setAttribute('style', 'position:absolute;left:-100000px;top:0;visibility:hidden');
  host.setAttribute('width', part.view.width);
  host.setAttribute('height', part.view.height);
  document.body.appendChild(host);
  try {
    host.appendChild(part.svg);
    const b = part.svg.getBBox();
    return b && b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
  } catch {
    return null;
  } finally {
    if (part.svg.parentNode === host) host.removeChild(part.svg);
    host.remove();
  }
}

// Titel in höchstens zwei Zeilen; was nicht passt, endet mit „…“ (SC2-9, BS2-4)
function titleLines(title, maxWidth, font) {
  const words = String(title).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const context = document.createElement('canvas').getContext('2d');
  const measure = context ? (text) => { context.font = font; return context.measureText(text).width; } : (text) => text.length * 0.56 * parseFloat(font.match(/(\d+)px/)[1]);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= maxWidth || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length <= 2) return lines;
  let last = lines[1];
  const rest = `${last} ${lines.slice(2).join(' ')}`;
  last = rest;
  while (last.length > 1 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1).trimEnd();
  return [lines[0], `${last}…`];
}

// Breite der Zeichnungen im Bild (Einheiten der Zeichnung ≈ CSS-Pixel), wenn die App sie dafür neu zeichnet
export const EXPORT_WIDTH = 860;

// Zeichnungen als Bild speichern.
// source: die Zeichnungen (SVG-Elemente im Dokument, in der gewünschten Reihenfolge) – oder eine Funktion
//   (width, height) => [svg, …], die sie für das Bild in der festen Breite width zeichnet (dann ist das Bild
//   unabhängig von der Fensterbreite; FW2-6, BS2-4). Kopiert wird sofort beim Aufruf, vor dem ersten await: Die App
//   darf danach gleich wieder ihre gewöhnliche Ansicht zeichnen (options.restore wird dafür nach dem Kopieren
//   aufgerufen).
// options: width (Zeichenbreite, sonst EXPORT_WIDTH), height (Zeichenhöhe als Zahl oder als Funktion der Breite, z. B.
//   (w) => w * 3 / 4 für ein festes Seitenverhältnis 4 : 3 wie TrigoBro – nötig, wenn die Höhe der Figur sonst am
//   Fenster hängt; ohne height bestimmt die App die Höhe selbst und bekommt null), restore, scale (PNG, Standard 2).
// title: Überschrift im Bild (bricht um, höchstens zwei Zeilen). Alle Zeichnungen stehen bündig am linken Rand;
//   leere Ränder fallen weg (gemeinsamer Ausschnitt in x, damit V-, M-Fläche und Skizze übereinander passen).
// Für alle Apps gleich (StatiCulator, BeamSmith, Fachwerker, TrigoBro).
export async function exportImage(format, source, title, fileName, options = {}) {
  const width = options.width || EXPORT_WIDTH;
  const drawHeight = typeof options.height === 'function' ? Math.round(options.height(width)) : options.height > 0 ? Math.round(options.height) : null;
  let parts;
  try {
    const svgs = typeof source === 'function' ? source(width, drawHeight) : source;
    parts = [...(svgs || [])].filter(Boolean).map(inlineClone).filter((part) => part.view.width > 0 && part.view.height > 0);
  } finally {
    if (typeof options.restore === 'function') options.restore();
  }
  // Fehlertexte schon übersetzt: die App zeigt error.message so, wie es ist
  if (!parts.length) throw new Error(t('Keine Zeichnung zum Speichern.'));
  // Ausschnitt: in y je Zeichnung, in x gemeinsam, wenn alle gleich breit gezeichnet sind (gleiche x-Achse)
  const margin = 12;
  const boxes = parts.map(contentBox);
  const sameAxis = parts.every((part) => Math.abs(part.view.width - parts[0].view.width) < 0.5 && Math.abs(part.view.x - parts[0].view.x) < 0.5);
  const found = boxes.filter(Boolean);
  const commonX = sameAxis && found.length
    ? [Math.max(parts[0].view.x, Math.min(...found.map((b) => b.x)) - margin), Math.min(parts[0].view.x + parts[0].view.width, Math.max(...found.map((b) => b.x + b.width)) + margin)]
    : null;
  parts.forEach((part, i) => {
    const b = boxes[i];
    const v = part.view;
    const x0 = commonX ? commonX[0] : b ? Math.max(v.x, b.x - margin) : v.x;
    const x1 = commonX ? commonX[1] : b ? Math.min(v.x + v.width, b.x + b.width + margin) : v.x + v.width;
    const y0 = b ? Math.max(v.y, b.y - margin) : v.y;
    const y1 = b ? Math.min(v.y + v.height, b.y + b.height + margin) : v.y + v.height;
    part.crop = { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
  });
  const pad = 16;
  const gap = 14;
  const contentWidth = Math.max(...parts.map((part) => part.crop.width));
  const imageWidth = Math.round(contentWidth + 2 * pad);
  // Titel wächst mit der Zeichnung (breit gezeichnet, Schrift 150 %), bleibt aber lesbar klein bei schmalen
  const fontSize = Math.round(Math.min(28, Math.max(16, contentWidth * 0.021)));
  const font = `700 ${fontSize}px ${FONT}`;
  const lines = title ? titleLines(title, imageWidth - 2 * pad, font) : [];
  const lineHeight = Math.round(fontSize * 1.3);
  const titleHeight = lines.length ? lines.length * lineHeight + Math.round(fontSize * 0.6) : 0;
  let y = pad + titleHeight;
  const body = parts.map((part) => {
    const c = part.crop;
    part.svg.setAttribute('x', pad);
    part.svg.setAttribute('y', Math.round(y));
    part.svg.setAttribute('width', Math.round(c.width * 100) / 100);
    part.svg.setAttribute('height', Math.round(c.height * 100) / 100);
    part.svg.setAttribute('viewBox', `${c.x} ${c.y} ${c.width} ${c.height}`);
    part.svg.removeAttribute('class');
    y += c.height + gap;
    return new XMLSerializer().serializeToString(part.svg);
  }).join('');
  const height = Math.round(y - gap + pad);
  const header = lines.map((line, i) => `<text x="${pad}" y="${pad + Math.round(fontSize * 0.95) + i * lineHeight}" font-family="${xml(FONT)}" font-size="${fontSize}" font-weight="700" fill="#1f2933">${xml(line)}</text>`).join('');
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${imageWidth}" height="${height}" viewBox="0 0 ${imageWidth} ${height}"><rect width="${imageWidth}" height="${height}" fill="#ffffff"/>${header}${body}</svg>`;
  if (format === 'svg') {
    download(new Blob([doc], { type: 'image/svg+xml;charset=utf-8' }), `${fileName}.svg`);
    return;
  }
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error(t('Das Bild liess sich nicht erzeugen.')));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(doc)}`;
  });
  const scale = options.scale || 2; // doppelte Auflösung: scharf auch im Druck
  const canvas = document.createElement('canvas');
  canvas.width = imageWidth * scale;
  canvas.height = height * scale;
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.drawImage(image, 0, 0, imageWidth, height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  download(blob, `${fileName}.png`);
}
