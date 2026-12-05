// Breitbild-Modus (Knopf „▥ Breitbild“ in der Kopfzeile): Eingabe | Skizze mit Querkraft, Moment und Biegelinie |
// Ergebnisse (Auflagerkräfte, Zeichnen im Massstab, Bemessung, Lösungsweg) nebeneinander statt untereinander.
// Wirksam nur am Bildschirm und erst ab 1400 px Breite der App (css/beamsmith.css, Klasse html.wide); darunter fehlt
// der Knopf und alles bleibt wie gewohnt. Die Grenze zwischen Skizze und Ergebnissen lässt sich ziehen (Griff
// #wideSplit: Zeiger, Pfeiltasten ← →, Ende = grösste Skizze, Pos1 oder Doppelklick = zurück). Ein/Aus und Anteil merkt sich der Browser;
// das Skript im Kopf von index.html setzt beides schon vor dem ersten Zeichnen (gleiche Schlüssel und Grenzen).
import { t, tr } from '../shared/i18n.js';

export const WIDE_KEY = 'beamsmith-wide';
export const SPLIT_KEY = 'beamsmith-wide-split';
// Anteil der Skizze an der Breite neben der Eingabe (ohne Griff); Standard: Skizze und Ergebnisse gleich breit
export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_STEP = 0.03;
// Griff und die Abstände links und rechts davon (wie css/beamsmith.css; 20 px wie in Eisenlister und den anderen Apps)
export const SPLIT_GRIP = 20;
export const SPLIT_GAP = 6;
// Mindestbreiten von Skizze und Ergebnissen (wie css/beamsmith.css: minmax(480px, …) und minmax(380px, …)) und der
// Spielraum, ab dem der Griff etwas bewirkt. Darunter (z. B. 1400 px Fensterbreite) ist er gesperrt: nur die
// Trennlinie, Ziehen und Tasten bleiben ohne Wirkung (gleich wie StatiCulator Web)
export const SKETCH_MIN = 480;
export const RESULTS_MIN = 380;
export const SPLIT_PLAY_MIN = 60;

// ---------- reine Rechnung (Tests in js/tests-ui.js) ----------

// Gespeicherter oder berechneter Anteil: nur Zahlen im erlaubten Bereich, sonst null (= Standard)
export function splitValue(value) {
  if (value === null || value === undefined || value === '') return null;
  const r = Number(value);
  return Number.isFinite(r) && r >= SPLIT_MIN && r <= SPLIT_MAX ? r : null;
}

export function clampSplit(r) {
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r));
}

// Spaltenanteile für die CSS-Variablen --wide-sketch und --wide-results: mal 100, damit die Summe über 1fr liegt
// (fällt eine Spalte auf ihre Mindestbreite, bekommt die andere den ganzen Rest; unter 1fr nur einen Teil davon)
export function splitShares(r) {
  const value = splitValue(r);
  if (value === null) return null;
  return { sketch: `${(value * 100).toFixed(1)}fr`, results: `${((1 - value) * 100).toFixed(1)}fr` };
}

// Anteil aus der Zeigerposition: Der Griff soll mittig unter dem Zeiger stehen. pointerX und left in Bildschirm-
// Pixeln (clientX, getBoundingClientRect), width = Breite des Rasters in Bildschirm-Pixeln, cssWidth = dieselbe Breite in
// CSS-Pixeln (offsetWidth) – so stimmt es auch mit dem Schrift-Zoom (CSS zoom auf <html>).
export function splitRatioAt(pointerX, { left, width, cssWidth }) {
  const zoom = cssWidth > 0 && width > 0 ? width / cssWidth : 1;
  const avail = cssWidth - SPLIT_GRIP - 2 * SPLIT_GAP;
  if (!(avail > 0)) return SPLIT_DEFAULT;
  const sketch = (pointerX - left) / zoom - SPLIT_GRIP / 2 - SPLIT_GAP;
  return clampSplit(sketch / avail);
}

// Pfeiltaste: einen Schritt nach links (−1) oder rechts (+1), ausgehend vom gespeicherten Anteil bzw. dem Standard
export function stepSplit(current, direction) {
  const from = splitValue(current) ?? SPLIT_DEFAULT;
  return clampSplit(Math.round((from + direction * SPLIT_STEP) * 1000) / 1000);
}

// Spielraum in CSS-Pixeln, um den sich die Grenze bei der Rasterbreite cssWidth (offsetWidth von .results) verschieben
// lässt: was über Griff, Abstände und die beiden Mindestbreiten hinaus bleibt
export function splitPlay(cssWidth) {
  if (!Number.isFinite(cssWidth)) return 0;
  return Math.max(0, cssWidth - SPLIT_GRIP - 2 * SPLIT_GAP - SKETCH_MIN - RESULTS_MIN);
}

// Wirksamer Bereich des Anteils bei der Rasterbreite cssWidth: innerhalb 25–75 %, aber nur so weit, wie keine Spalte an
// ihrer Mindestbreite steht – darüber hinaus bewegt sich nichts mehr (toter Bereich beim Ziehen und bei den Pfeilen)
export function splitRange(cssWidth) {
  const avail = cssWidth - SPLIT_GRIP - 2 * SPLIT_GAP;
  if (!(avail > 0)) return { min: SPLIT_MIN, max: SPLIT_MAX };
  const min = Math.max(SPLIT_MIN, Math.ceil((SKETCH_MIN / avail) * 1000) / 1000);
  const max = Math.min(SPLIT_MAX, Math.floor((1 - RESULTS_MIN / avail) * 1000) / 1000);
  if (min > max) {
    const middle = Math.round(((min + max) / 2) * 1000) / 1000;
    return { min: middle, max: middle };
  }
  return { min, max };
}

export function clampToRange(r, range) {
  return Math.min(range.max, Math.max(range.min, r));
}

// Wirklicher Anteil der Skizze aus den gezeigten Spaltenbreiten (begrenzt auf 25–75 %), ohne Breiten null. Er kann vom
// gewählten Anteil abweichen, wenn eine Spalte an ihrer Mindestbreite steht
export function shownSplit(sketch, results) {
  if (!(sketch > 0) || !(results > 0)) return null;
  return clampSplit(Math.round((sketch / (sketch + results)) * 1000) / 1000);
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

// Etwas ohne Breitbild ausführen und gleich wieder einschalten (Bild speichern: die Zeichnungen in der Breite der
// gewöhnlichen Ansicht). Alles läuft in einem Zug, der Browser zeichnet dazwischen nicht.
export function outsideWide(run) {
  const on = isWide();
  if (on) root().classList.remove('wide');
  try {
    return run(on);
  } finally {
    if (on) root().classList.add('wide');
  }
}

// Spalte mit der Skizze, wenn sie im Breitbild einen eigenen Bildlauf hat (sonst null)
export function wideFigureColumn() {
  const column = document.querySelector('.figure-col');
  if (!column || !isWide()) return null;
  const overflow = getComputedStyle(column).overflowY;
  return overflow === 'auto' || overflow === 'scroll' ? column : null;
}

function applyWide(on) {
  root().classList.toggle('wide', on);
  const button = document.getElementById('wideButton');
  button.setAttribute('aria-pressed', String(on));
  // Wortlaute wie in allen Apps (Prüfrunde 2, X-16)
  button.title = on
    ? t('Breitbild aus: alles wieder untereinander')
    : t('Breitbild: Eingabe, Skizze und Ergebnisse nebeneinander (für breite Bildschirme)');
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

// Breite des Rasters und der Skizzen-Spalte in CSS-Pixeln (ohne Breitbild null)
function splitBoxes() {
  const grid = document.querySelector('.results');
  const sketch = document.querySelector('.figure-col');
  if (!grid || !sketch || !isWide()) return null;
  const gridWidth = grid.offsetWidth;
  const sketchWidth = sketch.offsetWidth;
  if (!(gridWidth > 0) || !(sketchWidth > 0)) return null;
  return { gridWidth, sketchWidth, resultsWidth: gridWidth - sketchWidth - SPLIT_GRIP - 2 * SPLIT_GAP };
}

// Anteil, wie er zu sehen ist (Spaltenbreiten), sonst der gewählte bzw. der Standard
function seenSplit() {
  const boxes = splitBoxes();
  const seen = boxes ? shownSplit(boxes.sketchWidth, boxes.resultsWidth) : null;
  return seen ?? current ?? SPLIT_DEFAULT;
}

let locked = false;
let baseTitle = '';
// aria-valuenow aus den wirklichen Spaltenbreiten, aria-valuemin/-max aus dem wirksamen Bereich; Griff sperren, wenn
// kaum Spielraum bleibt (splitPlay)
function measureSplit() {
  const split = document.getElementById('wideSplit');
  if (!split) return;
  const boxes = splitBoxes();
  const range = boxes ? splitRange(boxes.gridWidth) : { min: SPLIT_MIN, max: SPLIT_MAX };
  const percent = Math.round(clampToRange(seenSplit(), range) * 100);
  split.setAttribute('aria-valuenow', String(percent));
  split.setAttribute('aria-valuetext', tr`Skizze ${percent} %`);
  // ohne Breitbild ist der Griff nicht zu sehen: Zustand lassen, bis er wieder erscheint
  if (!boxes || !split.offsetWidth) return;
  split.setAttribute('aria-valuemin', String(Math.round(range.min * 100)));
  split.setAttribute('aria-valuemax', String(Math.round(range.max * 100)));
  const now = splitPlay(boxes.gridWidth) < SPLIT_PLAY_MIN;
  if (now === locked) return;
  locked = now;
  split.classList.toggle('locked', locked);
  split.tabIndex = locked ? -1 : 0;
  if (locked) {
    split.setAttribute('aria-disabled', 'true');
    split.title = t('Kein Platz zum Verschieben: Skizze und Ergebnisse stehen beide an ihrer Mindestbreite. Ein breiteres Fenster oder kleinere Schrift (A−) gibt Spielraum.');
    if (document.activeElement === split) split.blur();
  } else {
    split.removeAttribute('aria-disabled');
    split.title = baseTitle;
  }
}

// onLayout: Skizze und Flächen an die neue Spaltenbreite anpassen; onDrag (wahlweise): nur die Zeichnungen neu, je Bild
// einmal während des Ziehens (sonst würden sie gestreckt und sprängen beim Loslassen, SC2-10); toast: kurze Meldung
export function initWide({ onLayout, onDrag = onLayout, toast }) {
  const button = document.getElementById('wideButton');
  const split = document.getElementById('wideSplit');
  const grid = document.querySelector('.results');
  if (!button || !split || !grid) return;
  baseTitle = split.title;
  applyWide(readPref(WIDE_KEY) === '1');
  applySplit(splitValue(readPref(SPLIT_KEY)));
  // Fensterbreite, Schrift-Zoom, Breitbild ein/aus: Spielraum, Bereich und Anteil neu bestimmen
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => measureSplit());
    observer.observe(grid);
    const sketch = document.querySelector('.figure-col');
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
  const ratioAt = (clientX) => {
    const box = grid.getBoundingClientRect();
    // nur im wirksamen Bereich: darüber hinaus stünde eine Spalte an ihrer Mindestbreite und nichts bewegte sich
    return clampToRange(splitRatioAt(clientX, { left: box.left, width: box.width, cssWidth: grid.offsetWidth }), splitRange(grid.offsetWidth));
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
    // Zeichnungen in der neuen Breite, höchstens einmal je Bild
    if (!drag.frame) {
      drag.frame = requestAnimationFrame(() => {
        if (drag) drag.frame = 0;
        onDrag();
      });
    }
  });
  const end = () => {
    if (!drag) return;
    const { r, frame } = drag;
    drag = null;
    if (frame) cancelAnimationFrame(frame);
    split.classList.remove('dragging');
    root().classList.remove('split-dragging');
    if (r !== null) {
      // gespeichert wird, was zu sehen ist (steht eine Spalte an ihrer Mindestbreite, weicht der Zeigerwert ab, SC2-11)
      writePref(SPLIT_KEY, clampToRange(seenSplit(), splitRange(grid.offsetWidth)).toFixed(3));
      onLayout();
    }
  };
  split.addEventListener('pointerup', end);
  split.addEventListener('pointercancel', end);
  split.addEventListener('lostpointercapture', end);
  split.addEventListener('dblclick', () => {
    if (locked) return;
    reset();
    toast(t('Skizze und Ergebnisse wieder gleich breit.'));
  });
  split.addEventListener('keydown', (event) => {
    if (locked || !['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    // die Pfeile gehören hier dem Griff (sonst verschiebt app.js zugleich die Auswahl in der Skizze)
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Home') {
      reset();
      return;
    }
    // Ende: grösste Skizze, die sich noch zeigen lässt
    if (event.key === 'End') {
      const r = splitRange(grid.offsetWidth).max;
      writePref(SPLIT_KEY, r.toFixed(3));
      applySplit(r);
      onLayout();
      return;
    }
    // vom Anteil aus, der zu sehen ist, und nur im wirksamen Bereich: jeder Schritt bewegt die Grenze sichtbar
    const r = clampToRange(stepSplit(seenSplit(), event.key === 'ArrowRight' ? 1 : -1), splitRange(grid.offsetWidth));
    writePref(SPLIT_KEY, r.toFixed(3));
    applySplit(r);
    onLayout();
  });
}
