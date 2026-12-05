// Breitbild-Modus (Knopf „▥ Breitbild“ in der Kopfzeile): Eingabe | Skizze mit Querkraft- und Momentenfläche |
// Ergebnisse (Aufgabe, Zeichnen im Massstab, Bemessung, Lösungsweg) nebeneinander statt untereinander.
// Wirksam nur am Bildschirm und erst ab 1400 px Breite der App (css/staticulator.css, Klasse html.wide); darunter
// fehlt der Knopf und alles bleibt wie gewohnt. Die Grenze zwischen Skizze und Ergebnissen lässt sich ziehen (Griff
// #wideSplit: Zeiger, Pfeiltasten ← →, Ende = grösste Skizze, Pos1 oder Doppelklick = wieder halb und halb). Beim
// Ziehen werden Skizze und Flächen laufend neu gezeichnet (einmal je Bild), gespeichert wird der Anteil, der zu sehen
// ist; aria-valuemin/-max nennen, was bei dieser Breite erreichbar ist. Bleibt dafür kaum Platz
// (Mindestbreiten der Spalten, z. B. bei 1400 px), ist er gesperrt und zeigt nur die Trennlinie. Ein/Aus und Anteil merkt sich
// der Browser; das Skript im Kopf von index.html setzt beides schon vor dem ersten Zeichnen (gleiche Schlüssel und
// Grenzen). Gleich aufgebaut wie in BeamSmith Web, aber mit eigenen Texten und Schlüsseln.
import { t, tr } from '../shared/i18n.js';

export const WIDE_KEY = 'staticulator-wide';
export const SPLIT_KEY = 'staticulator-wide-split';
// Anteil der Skizze an der Breite neben der Eingabe (ohne Griff); Standard: Skizze und Ergebnisse gleich breit
export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_STEP = 0.03;
// Griff und die Abstände links und rechts davon (wie css/staticulator.css; gleich wie Eisenlister: 20 px, je 6 px)
export const SPLIT_GRIP = 20;
export const SPLIT_GAP = 6;
// Mindestbreiten von Skizze und Ergebnissen (wie css/staticulator.css: minmax(480px, …) und minmax(400px, …)) und
// der Spielraum, ab dem der Griff etwas bewirkt. Darunter (z. B. 1400 px Fensterbreite: 2 px) ist er gesperrt: ohne
// Pille, Ziehen und Tasten bleiben ohne Wirkung
export const SKETCH_MIN = 480;
export const RESULTS_MIN = 400;
export const SPLIT_PLAY_MIN = 60;

// ---------- reine Rechnung (Tests in js/tests-ui.js) ----------

// Gespeicherter oder berechneter Anteil: nur Zahlen im erlaubten Bereich, sonst null (= Standard)
export function splitValue(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const r = Number(value);
  return Number.isFinite(r) && r >= SPLIT_MIN && r <= SPLIT_MAX ? r : null;
}

export function clampSplit(r) {
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r));
}

// Spaltenanteile für --wide-sketch und --wide-results: mal 100, damit die Summe über 1fr liegt (fällt eine Spalte
// auf ihre Mindestbreite, bekommt die andere den ganzen Rest; unter 1fr nur einen Teil davon)
export function splitShares(r) {
  const value = splitValue(r);
  if (value === null) return null;
  return { sketch: `${(value * 100).toFixed(1)}fr`, results: `${((1 - value) * 100).toFixed(1)}fr` };
}

// Anteil aus der Zeigerposition, der Griff mittig unter dem Zeiger. pointerX und left in Bildschirm-Pixeln (clientX,
// getBoundingClientRect), width = Breite des Rasters in Bildschirm-Pixeln, cssWidth = dieselbe Breite in CSS-Pixeln
// (offsetWidth) – so stimmt es auch mit dem Schrift-Zoom (CSS zoom auf <html>).
export function splitRatioAt(pointerX, { left, width, cssWidth }) {
  const zoom = cssWidth > 0 && width > 0 ? width / cssWidth : 1;
  const avail = cssWidth - SPLIT_GRIP - 2 * SPLIT_GAP;
  if (!(avail > 0) || !Number.isFinite(pointerX)) return SPLIT_DEFAULT;
  const sketch = (pointerX - left) / zoom - SPLIT_GRIP / 2 - SPLIT_GAP;
  return clampSplit(sketch / avail);
}

// Spielraum in CSS-Pixeln, um den sich die Grenze bei der Rasterbreite cssWidth (offsetWidth von .results) verschieben
// lässt: was über Griff, Abstände und die beiden Mindestbreiten hinaus bleibt
export function splitPlay(cssWidth) {
  if (!Number.isFinite(cssWidth)) return 0;
  return Math.max(0, cssWidth - SPLIT_GRIP - 2 * SPLIT_GAP - SKETCH_MIN - RESULTS_MIN);
}

// Wirklicher Anteil der Skizze aus den gezeigten Spaltenbreiten (begrenzt auf 25–75 %), ohne Breiten null. Er kann vom
// gewählten Anteil abweichen, wenn eine Spalte an ihrer Mindestbreite steht
export function shownSplit(sketch, results) {
  if (!(sketch > 0) || !(results > 0)) return null;
  return clampSplit(Math.round((sketch / (sketch + results)) * 1000) / 1000);
}

// Erreichbarer Bereich des Anteils bei der Rasterbreite cssWidth: innerhalb 25–75 %, aber nicht schmaler, als die
// Mindestbreiten von Skizze und Ergebnissen erlauben (sonst stünde die Grenze anders, als der Wert sagt)
export function splitBounds(cssWidth) {
  const avail = cssWidth - SPLIT_GRIP - 2 * SPLIT_GAP;
  if (!(avail > 0)) return { min: SPLIT_MIN, max: SPLIT_MAX };
  const round = (r) => Math.round(r * 1000) / 1000;
  const min = round(Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, SKETCH_MIN / avail)));
  const max = round(Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, 1 - RESULTS_MIN / avail)));
  // kein Spielraum: beide auf die Mitte dessen, was bleibt
  if (min > max) {
    const mid = round((min + max) / 2);
    return { min: mid, max: mid };
  }
  return { min, max };
}

// Anteil in den erreichbaren Bereich nehmen
export function clampToBounds(r, bounds) {
  return Math.min(bounds.max, Math.max(bounds.min, r));
}

// Pfeiltaste: einen Schritt nach links (−1) oder rechts (+1), ausgehend vom gezeigten Anteil bzw. dem Standard
export function stepSplit(current, direction) {
  const from = splitValue(current) ?? SPLIT_DEFAULT;
  return clampSplit(Math.round((from + direction * SPLIT_STEP) * 1000) / 1000);
}

// ---------- Seite ----------

const root = () => document.documentElement;
const readPref = (key) => {
  try { return localStorage.getItem(key); } catch (error) { return null; }
};
const writePref = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch (error) {
    // ohne Speicher gilt die Wahl nur bis zum Neuladen
  }
};

export const isWide = () => root().classList.contains('wide');

// Spalte mit Skizze und Flächen, wenn sie gerade im Breitbild steht (eigener Bildlauf, klebt oben), sonst null
export function wideFigureColumn() {
  const column = document.querySelector('.wide-figures');
  if (!column || !isWide()) return null;
  const overflow = getComputedStyle(column).overflowY;
  return overflow === 'auto' || overflow === 'scroll' ? column : null;
}

// Etwas ohne Breitbild ausführen (Bild speichern: Zeichnungen so breit wie in der gewöhnlichen Ansicht) und danach
// sofort zurück; relayout zeichnet dann wieder in der Spaltenbreite. Gibt zurück, was run zurückgibt (ein async run
// läuft bis zu seinem ersten await ohne Breitbild). Alles in einem Zug, der Browser zeichnet dazwischen nicht. Die
// Bildlaufstellen (Seite, Eingabe, Skizzen-Spalte) gehen dabei nicht verloren: Ohne Breitbild hat die Skizzen-Spalte
// keinen eigenen Bildlauf, und die Seite ist anders hoch. Sie werden erst nach relayout gesetzt, wenn alles wieder
// so hoch ist wie vorher.
export function outsideWide(run, relayout = () => {}) {
  if (!isWide()) return run();
  const keep = [document.querySelector('.wide-figures'), document.querySelector('.inputs')]
    .filter(Boolean).map((element) => [element, element.scrollTop]);
  const pageY = window.scrollY;
  root().classList.remove('wide');
  try {
    return run();
  } finally {
    root().classList.add('wide');
    try {
      relayout();
    } finally {
      keep.forEach(([element, top]) => { element.scrollTop = top; });
      if (window.scrollY !== pageY) window.scrollTo(window.scrollX, pageY);
    }
  }
}

function applyWide(on) {
  root().classList.toggle('wide', on);
  const button = document.getElementById('wideButton');
  button.setAttribute('aria-pressed', String(on));
  button.title = on
    ? t('Breitbild aus: alles wieder untereinander')
    : t('Breitbild für grosse Bildschirme: Skizze mit Querkraft- und Momentenfläche in der Mitte, Aufgabe, Bemessung und Lösungsweg rechts daneben – beim Blättern im Lösungsweg bleibt die Skizze stehen');
}

let current = null; // gezeigter Anteil (null = Standard)
function applySplit(r) {
  current = splitValue(r);
  const shares = splitShares(current);
  const style = root().style;
  if (shares) {
    style.setProperty('--wide-sketch', shares.sketch);
    style.setProperty('--wide-results', shares.results);
  } else {
    style.removeProperty('--wide-sketch');
    style.removeProperty('--wide-results');
  }
  measureSplit();
}

// Anteil, wie er zu sehen ist (Spaltenbreiten), sonst der gewählte bzw. der Standard
function seenSplit() {
  const sketch = document.querySelector('.wide-figures');
  const results = document.querySelector('.wide-results');
  const seen = isWide() && sketch && results ? shownSplit(sketch.offsetWidth, results.offsetWidth) : null;
  return seen ?? current ?? SPLIT_DEFAULT;
}

let locked = false;
let baseTitle = '';
// aria-valuenow aus den wirklichen Spaltenbreiten; Griff sperren, wenn kaum Spielraum bleibt (splitPlay)
function measureSplit() {
  const split = document.getElementById('wideSplit');
  const grid = document.querySelector('.results');
  if (!split) return;
  const percent = Math.round(seenSplit() * 100);
  split.setAttribute('aria-valuenow', String(percent));
  split.setAttribute('aria-valuetext', tr`Skizze ${percent} % der Breite`);
  // ohne Breitbild ist der Griff nicht zu sehen: Zustand lassen, bis er wieder erscheint
  if (!grid || !isWide() || !split.offsetWidth) return;
  const bounds = splitBounds(grid.offsetWidth);
  split.setAttribute('aria-valuemin', String(Math.round(bounds.min * 100)));
  split.setAttribute('aria-valuemax', String(Math.round(bounds.max * 100)));
  const now = splitPlay(grid.offsetWidth) < SPLIT_PLAY_MIN;
  if (now === locked) return;
  locked = now;
  split.classList.toggle('locked', locked);
  split.tabIndex = locked ? -1 : 0;
  if (locked) {
    split.setAttribute('aria-disabled', 'true');
    split.title = t('Kein Platz zum Verschieben: Skizze und Lösungsweg stehen beide an ihrer Mindestbreite. Ein breiteres Fenster oder kleinere Schrift (A−) gibt Spielraum.');
    if (document.activeElement === split) split.blur();
  } else {
    split.removeAttribute('aria-disabled');
    split.title = baseTitle;
  }
}

// Wird gerade am Griff gezogen? (app.js zeichnet dann nicht über seinen ResizeObserver neu, sondern wide.js je Bild)
export const splitDragging = () => root().classList.contains('split-dragging');

// onLayout: Skizze und Flächen an die neue Spaltenbreite anpassen; toast: kurze Meldung
export function initWide({ onLayout, toast }) {
  const button = document.getElementById('wideButton');
  const split = document.getElementById('wideSplit');
  const grid = document.querySelector('.results');
  if (!button || !split || !grid) return;
  baseTitle = split.title;
  applyWide(readPref(WIDE_KEY) === '1');
  applySplit(readPref(SPLIT_KEY));
  // Fensterbreite, Schrift-Zoom, Breitbild ein/aus: Spielraum und Anteil neu bestimmen
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => measureSplit());
    observer.observe(grid);
    const sketch = document.querySelector('.wide-figures');
    if (sketch) observer.observe(sketch);
  }

  button.addEventListener('click', () => {
    const on = !isWide();
    writePref(WIDE_KEY, on ? '1' : '0');
    applyWide(on);
    measureSplit();
    onLayout();
    toast(on ? t('Breitbild: Eingabe, Skizze und Ergebnisse nebeneinander.') : t('Breitbild aus: alles wieder untereinander.'));
  });

  const reset = () => {
    writePref(SPLIT_KEY, null);
    applySplit(null);
    onLayout();
  };
  let drag = null;
  // beim Ziehen neu zeichnen, höchstens einmal je Bild (SC2-10: sonst würde die alte Zeichnung gestreckt und spränge
  // beim Loslassen zurück)
  let frame = 0;
  const layoutSoon = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      onLayout();
    });
  };
  // den Anteil merken, der zu sehen ist (SC2-11), nicht den Zeigerwert jenseits der Mindestbreiten
  const keepSeen = () => {
    const seen = seenSplit();
    writePref(SPLIT_KEY, seen.toFixed(3));
    applySplit(seen);
  };
  const ratioAt = (clientX) => {
    const box = grid.getBoundingClientRect();
    return splitRatioAt(clientX, { left: box.left, width: box.width, cssWidth: grid.offsetWidth });
  };
  split.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || locked) return;
    event.preventDefault();
    split.focus({ preventScroll: true });
    try { split.setPointerCapture(event.pointerId); } catch (error) { /* Zeiger schon weg */ }
    drag = { r: null };
    split.classList.add('dragging');
    root().classList.add('split-dragging');
  });
  split.addEventListener('pointermove', (event) => {
    if (!drag) return;
    drag.r = ratioAt(event.clientX);
    applySplit(drag.r);
    layoutSoon();
  });
  const end = () => {
    if (!drag) return;
    const { r } = drag;
    drag = null;
    split.classList.remove('dragging');
    root().classList.remove('split-dragging');
    cancelAnimationFrame(frame);
    frame = 0;
    if (r !== null) keepSeen();
    onLayout();
  };
  split.addEventListener('pointerup', end);
  split.addEventListener('pointercancel', end);
  split.addEventListener('lostpointercapture', end);
  split.addEventListener('dblclick', () => {
    if (locked) return;
    reset();
    toast(t('Skizze und Lösungsweg wieder gleich breit.'));
  });
  split.addEventListener('keydown', (event) => {
    if (locked || !['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    // die Tasten gehören hier dem Griff (sonst verschiebt app.js mit den Pfeilen zugleich die Auswahl in der Skizze)
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Home') {
      reset();
      return;
    }
    // vom Anteil aus, der zu sehen ist: steht eine Spalte an ihrer Mindestbreite, wirkt schon der erste Schritt zurück;
    // Ende: grösste Skizze. Nie über das hinaus, was bei dieser Breite erreichbar ist
    const bounds = splitBounds(grid.offsetWidth);
    const r = event.key === 'End' ? bounds.max : clampToBounds(stepSplit(seenSplit(), event.key === 'ArrowRight' ? 1 : -1), bounds);
    writePref(SPLIT_KEY, r.toFixed(3));
    applySplit(r);
    onLayout();
  });
}
