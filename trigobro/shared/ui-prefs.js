// Einstellungen der Oberfläche, gleich in allen Apps: Schriftgrösse (Zoom), Darstellung des Lösungswegs und
// Farbschema. Die Apps liegen auf derselben Website und teilen sich darum den Speicher: Wer in der einen App die
// Schrift grösser oder das Farbschema dunkel stellt, hat es in den anderen auch.
//
// Zoom: CSS zoom auf <html> (alles wächst mit, auch Skizzen und Formeln). Die Umbruchpunkte im CSS sind
// Container-Abfragen auf <body> (nicht @media), damit die Seite mit Zoom wie ein schmaleres Fenster umbricht.
// CSS zoom rechnet auch vh und vw mit (bei 90 % wären 100vh nur 90 % der Fensterhöhe): Darum steht der Zoom
// zusätzlich als --ui-zoom auf <html> (1 ohne Zoom), und app.css teilt, was sich nach dem Fenster richtet, durch ihn.
// Damit beim Laden nichts springt, setzt ein kleines Skript im <head> von index.html den Zoom schon vorher
// (gleicher Schlüssel wie hier; am besten auch --ui-zoom).
//
// Lösungsweg: drei Stufen statt Häkchen und „Alle aufklappen“
//   Übersicht – je Schritt Titel und Ergebnis, die Rechnung zum Aufklappen
//   Prüfung   – alles offen, nur was man abschreibt: Angaben, Formeln, Ergebnisse, Nachweis, Seitenangaben
//   Erklärt   – alles offen mit Hinweisen, „Warum?“-Boxen und Begriffen
// Die Stufe steht als data-sol-mode auf <html>; das CSS blendet danach aus (siehe app.css, „Prüfungsmodus“).
//
// Beschriftet werden die Knöpfe beim Aufbau (initTheme, initZoom, initModeSwitch). Apps, die die Sprache ohne
// Neuladen wechseln (TrigoBro, Fachwerker), rufen danach relabelPrefs() auf – erst, wenn shared/i18n.js die neue
// Sprache hat (useLang).

import { t, t_, tr } from './i18n.js';

// Beschriftungen der Knöpfe, die init… aufgebaut haben (für relabelPrefs)
const relabels = new Set();

// Nach einem Sprachwechsel ohne Neuladen: Farbschema (Wort und Vorlesetext), Schriftgrösse (Tooltips, Vorlesetexte)
// und Stufen des Lösungswegs (Text, Tooltip, Name der Gruppe) in der jetzt gültigen Sprache neu beschriften
export function relabelPrefs() {
  relabels.forEach((label) => label());
}

export const ZOOM_KEY = 'baustatik-web-zoom';
export const MODE_KEY = 'baustatik-web-solution-mode';
export const ZOOM_STEPS = [0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5];
export const MODES = [
  ['overview', t_('Übersicht'), t_('Je Schritt Titel und Ergebnis; die Rechnung klappt per Klick auf')],
  ['exam', t_('Prüfung'), t_('Alles offen, ohne Erklärungen: nur was man in der Prüfung hinschreibt')],
  ['explain', t_('Erklärt'), t_('Alles offen, mit Hinweisen und „Warum?“ zu jedem Schritt')],
];

function load(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // privates Fenster o. Ä.: dann eben nur für diese Sitzung
  }
}

// Speichert der Browser überhaupt (gesperrte Cookies, verwaltete Schulgeräte)? Einmal schreiben und zurücklesen.
export function storageWorks() {
  const key = 'baustatik-web-probe';
  try {
    localStorage.setItem(key, '1');
    const ok = localStorage.getItem(key) === '1';
    localStorage.removeItem(key);
    return ok;
  } catch {
    return false;
  }
}

// ---------- Farbschema: Auto · Hell · Dunkel ----------
// Ein Schlüssel für alle Apps. Früher hatte jede App ihren eigenen: beim ersten Start einmal übernehmen (zuerst den
// der eigenen App, dann die der anderen). Ein kleines Skript im <head> von index.html setzt data-theme schon vor dem
// ersten Zeichnen (gleiche Schlüssel und Reihenfolge wie hier).
// Knopf (index.html): <button type="button" id="themeButton" class="theme-button hdr-menu-item"
//   title="Farbschema: automatisch, hell oder dunkel"><span aria-hidden="true">◐</span><span class="theme-word"> Auto</span></button>

export const THEME_KEY = 'baustatik-web-theme';
export const LEGACY_THEME_KEYS = ['staticulator-theme', 'beamsmith-theme', 'trigobro-theme', 'fachwerker-theme'];
export const THEMES = ['auto', 'light', 'dark'];
const THEME_SIGNS = { auto: '◐', light: '☀', dark: '☾' };
// Beschriftung nur markiert (Modulebene, vor der Wahl der Sprache), übersetzt beim Zeichnen
const THEME_WORDS = { auto: t_('Auto'), light: t_('Hell'), dark: t_('Dunkel') };

// Gewähltes Farbschema aus dem Speicher (get(key) liest einen Schlüssel); own: alter Schlüssel der eigenen App.
// migrate: aus einem alten Schlüssel übernommen, also unter dem gemeinsamen speichern
export function pickTheme(get, own = '') {
  const stored = get(THEME_KEY);
  if (THEMES.includes(stored)) return { theme: stored, migrate: false };
  const order = own ? [own, ...LEGACY_THEME_KEYS.filter((key) => key !== own)] : LEGACY_THEME_KEYS;
  for (const key of order) {
    const value = get(key);
    if (THEMES.includes(value)) return { theme: value, migrate: true };
  }
  return { theme: 'auto', migrate: false };
}

export function readTheme(own = '') {
  const { theme, migrate } = pickTheme(load, own);
  if (migrate) save(THEME_KEY, theme);
  return theme;
}

const prefersDark = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

// data-theme auf <html> (light/dark); liefert true bei dunkel
export function applyTheme(choice) {
  const dark = choice === 'dark' || (choice !== 'light' && prefersDark());
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  return dark;
}

// Knopf „◐ Auto“ → „☀ Hell“ → „☾ Dunkel“. own: alter Schlüssel der App (einmalige Übernahme), onChange(dark) z. B.
// für Zeichnungen mit festen Farben. Ein anderer Tab, der das Farbschema umstellt, wirkt hier sofort mit.
export function initTheme(button, { own = '', onChange } = {}) {
  let choice = readTheme(own);
  const label = () => {
    if (!button) return;
    const word = t(THEME_WORDS[choice]);
    button.innerHTML = `<span aria-hidden="true">${THEME_SIGNS[choice]}</span><span class="theme-word"> ${word}</span>`;
    button.setAttribute('aria-label', tr`Farbschema: ${word}`);
    button.dataset.theme = choice;
  };
  const render = () => {
    const dark = applyTheme(choice);
    label();
    if (onChange) onChange(dark, choice);
  };
  if (button) relabels.add(label);
  if (button) {
    button.addEventListener('click', () => {
      choice = THEMES[(THEMES.indexOf(choice) + 1) % THEMES.length];
      save(THEME_KEY, choice);
      render();
    });
  }
  if (typeof window !== 'undefined') {
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (choice === 'auto') render();
      });
    }
    window.addEventListener('storage', (event) => {
      if (event.key !== THEME_KEY || !THEMES.includes(event.newValue) || event.newValue === choice) return;
      choice = event.newValue;
      render();
    });
  }
  render();
  return choice;
}

// ---------- Schriftgrösse ----------

function nearestStep(value) {
  return ZOOM_STEPS.reduce((best, z) => (Math.abs(z - value) < Math.abs(best - value) ? z : best), 1);
}

export function readZoom() {
  const value = Number.parseFloat(load(ZOOM_KEY));
  return Number.isFinite(value) ? nearestStep(value) : 1;
}

let zoomListeners = [];

// Zoom z auf <html> (root): CSS zoom (leer bei 100 %) und --ui-zoom für app.css – 100vh / var(--ui-zoom) ist wieder
// die ganze Fensterhöhe
export function setZoomStyle(root, z) {
  root.style.zoom = z === 1 ? '' : String(z);
  root.style.setProperty('--ui-zoom', String(z));
}

export function applyZoom(value) {
  const z = nearestStep(value);
  setZoomStyle(document.documentElement, z);
  save(ZOOM_KEY, z === 1 ? null : String(z));
  zoomListeners.forEach((fn) => fn(z));
  return z;
}

// Knöpfe „A− 100 % A+“ in den Platzhalter (z. B. <span id="zoomControl">) setzen
// Höhe der klebenden Kopfzeile als --topbar-h auf <html>: Die Eingabespalte klebt darunter (app.css .inputs).
// Die Kopfzeile bricht je nach Breite, Knöpfen der App und Schrift-Zoom in eine zweite Zeile um.
// Nur für Apps ohne die gemeinsame Kopfzeile: mit <header class="topbar" data-header> misst shared/header.js.
function trackTopbarHeight() {
  if (typeof document === 'undefined' || typeof ResizeObserver === 'undefined') return;
  const bar = document.querySelector('.topbar');
  if (!bar || bar.topbarObserved || bar.hasAttribute('data-header')) return;
  bar.topbarObserved = true;
  const set = () => document.documentElement.style.setProperty('--topbar-h', `${Math.ceil(bar.offsetHeight)}px`);
  new ResizeObserver(set).observe(bar);
  set();
}

// Klebende Eingabespalte (app.css .inputs): Sie soll auch ganz ins Fenster passen, solange sie noch nicht klebt –
// oben auf der Seite steht sie tiefer (unter der ganzen Kopfzeile, zweizeilig samt Namenszeile, und unter allem, was
// die App sonst darüber zeigt). --inputs-drop: wie weit sie gerade tiefer steht als beim Kleben, in Pixeln der Seite;
// um so viel ist sie kürzer. Beim Blättern rückt sie hoch und wächst mit, bis sie klebt: Unten bleibt immer derselbe
// Rand, weder ragt sie oben auf der Seite hinaus, noch bleibt beim Kleben eine Lücke. Gesetzt wird nur, wenn sich der
// Wert ändert, beim Blättern also bloss auf den ersten Pixeln.
// Aus den Massen der Spalte: top und height aus getBoundingClientRect (Bildschirm-Pixel), offsetHeight und
// stickyTop (berechnetes top aus app.css) in Pixeln der Seite. Mit Schrift-Zoom unterscheiden sich die beiden um den
// Zoom; height / offsetHeight rechnet um. Ergebnis in Pixeln der Seite, ganzzahlig, nie unter 0 (klebt die Spalte
// oder schiebt das Seitenende sie hoch: 0).
export function inputsDrop({ top = 0, height = 0, offsetHeight = 0, stickyTop = 0, sticky = true }) {
  if (!sticky) return 0;
  const scale = height > 0 && offsetHeight > 0 ? height / offsetHeight : 1;
  return Math.max(0, Math.round(top / scale - stickyTop));
}

function trackInputsDrop() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const column = document.querySelector('.inputs');
  if (!column || column.dropTracked) return;
  column.dropTracked = true;
  let drop = null;
  const follow = () => {
    const style = getComputedStyle(column);
    const box = column.getBoundingClientRect();
    const value = inputsDrop({ top: box.top, height: box.height, offsetHeight: column.offsetHeight, stickyTop: Number.parseFloat(style.top) || 0, sticky: style.position === 'sticky' });
    if (value === drop) return;
    drop = value;
    document.documentElement.style.setProperty('--inputs-drop', `${value}px`);
  };
  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', follow);
  // Kopfzeile bricht um, Schrift-Zoom, Hinweise über der Spalte: die Seite ändert ihre Grösse. Im nächsten Bild
  // nachmessen, nicht im Beobachter selbst (die kürzere Spalte ändert die Seite noch einmal)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => requestAnimationFrame(follow)).observe(document.body);
  follow();
}

// Handy und Tablet: Sprungleiste zu den Abschnitten (nav.jump-bar, nur unter 980 px sichtbar). Scrollen ohne
// #-Eintrag in Adresse und Verlauf (die Adresse trägt geteilte Links); ausgeblendete Karten werden übersprungen.
export function initJumpBar() {
  const bar = document.querySelector('.jump-bar');
  if (!bar || bar.jumpReady) return;
  bar.jumpReady = true;
  bar.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-jump]');
    const target = button && document.querySelector(button.dataset.jump);
    if (!target || target.hidden || !target.offsetParent) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  });
}

// onChange(z) läuft bei jeder Änderung, nicht schon beim Einrichten (L-14: sonst baute die App beim Start doppelt auf).
// Was vom Zoom abhängt, liest die App beim Start selbst (readZoom, var(--ui-zoom) in CSS).
export function initZoom(container, onChange) {
  trackTopbarHeight();
  trackInputsDrop();
  if (!container) {
    if (onChange) zoomListeners.push(onChange);
    return;
  }
  container.classList.add('zoom-buttons');
  container.setAttribute('role', 'group');
  container.innerHTML = '<button type="button" data-zoom="-1">A−</button><button type="button" data-zoom="0" class="zoom-value"></button><button type="button" data-zoom="1">A+</button>';
  let shown = 1;
  const render = (z) => {
    shown = z;
    const i = ZOOM_STEPS.indexOf(z);
    container.querySelector('[data-zoom="-1"]').disabled = i <= 0;
    container.querySelector('[data-zoom="1"]').disabled = i >= ZOOM_STEPS.length - 1;
    const value = container.querySelector('.zoom-value');
    value.textContent = `${Math.round(z * 100)} %`;
    value.setAttribute('aria-label', tr`Schriftgrösse ${Math.round(z * 100)} %, zurück auf 100 %`);
  };
  const label = () => {
    container.setAttribute('aria-label', t('Schriftgrösse'));
    for (const [step, text] of [['-1', t_('Schrift kleiner')], ['1', t_('Schrift grösser')]]) {
      const button = container.querySelector(`[data-zoom="${step}"]`);
      button.title = t(text);
      button.setAttribute('aria-label', t(text));
    }
    container.querySelector('[data-zoom="0"]').title = t('Schriftgrösse zurück auf 100 %');
    render(shown);
  };
  relabels.add(label);
  label();
  const zoomStep = (step) => {
    const i = ZOOM_STEPS.indexOf(readZoom());
    const next = step === 0 ? 1 : ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + step))];
    render(applyZoom(next));
  };
  // Mit der Schrift wächst oder schrumpft die Kopfzeile, und der Knopf wandert unter dem Zeiger weg. Ein weiterer Klick
  // (oder Tipp) an derselben Stelle, ohne die Maus zu bewegen, gilt wieder diesem Schriftknopf – nicht dem Knopf, der
  // jetzt dort liegt (sonst 1280 px: „100 %“, 1024 px: „Speichern“, Handy: Farbschema; Prüfrunde 12.12., U1).
  // Bildschirmkoordinaten (screenX/Y): die ändert der Schrift-Zoom nicht.
  let last = null; // { x, y, step, time }
  const SPOT = 4;
  const SPOT_MS = 2500;
  const onSpot = (event) => last && Math.abs(event.screenX - last.x) <= SPOT && Math.abs(event.screenY - last.y) <= SPOT && performance.now() - last.time < SPOT_MS;
  const sameButton = (event) => {
    const button = event.target && event.target.closest && event.target.closest('button[data-zoom]');
    return !!button && container.contains(button) && Number(button.dataset.zoom) === last.step;
  };
  const guard = (event) => {
    if (!onSpot(event) || sameButton(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'click') {
      last.time = performance.now();
      zoomStep(last.step);
    }
  };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) window.addEventListener(type, guard, true);
  window.addEventListener('pointermove', (event) => { if (last && !onSpot(event)) last = null; }, true);
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-zoom]');
    if (!button) return;
    const step = Number(button.dataset.zoom);
    // nur Maus und Finger (detail > 0), nicht Enter/Leertaste
    last = event.detail > 0 ? { x: event.screenX, y: event.screenY, step, time: performance.now() } : null;
    zoomStep(step);
  });
  // in einem anderen Tab umgestellt: hier gleich mit
  window.addEventListener('storage', (event) => {
    if (event.key === ZOOM_KEY) render(applyZoom(readZoom()));
  });
  render(applyZoom(readZoom()));
  if (onChange) zoomListeners.push(onChange);
}

// ---------- Lösungsweg: Übersicht · Prüfung · Erklärt ----------

export function readMode(fallback = 'overview') {
  const value = load(MODE_KEY);
  return MODES.some(([id]) => id === value) ? value : fallback;
}

export function applyMode(mode) {
  const value = MODES.some(([id]) => id === mode) ? mode : 'overview';
  document.documentElement.dataset.solMode = value;
  save(MODE_KEY, value);
  return value;
}

// Umschalter in den Platzhalter setzen; onChange(mode) zeichnet den Lösungsweg neu. Bedienung wie eine Gruppe von
// Optionsfeldern: ein Tab-Stopp (die gewählte Stufe), ←/→ (auch ↑/↓) wählt die vorige bzw. nächste, Pos1 und Ende die
// erste bzw. letzte (TB2-18). title(id): eigener Tooltip je Stufe in der gültigen Sprache (TrigoBro hat keine
// „Warum?“-Boxen), sonst der gemeinsame.
export function initModeSwitch(container, onChange, fallback = 'overview', { title = null } = {}) {
  const current = applyMode(readMode(fallback));
  // Drucken in „Erklärt“: alle „Warum?“-Boxen aufklappen (zugeklappte fehlten sonst im Ausdruck), danach wie vorher
  let opened = [];
  window.addEventListener('beforeprint', () => {
    if (document.documentElement.dataset.solMode !== 'explain') return;
    opened = [...document.querySelectorAll('details.why:not([open])')];
    opened.forEach((d) => { d.open = true; });
  });
  window.addEventListener('afterprint', () => {
    opened.forEach((d) => { d.open = false; });
    opened = [];
  });
  if (!container) return current;
  container.classList.add('d-seg', 'mode-switch');
  container.setAttribute('role', 'radiogroup');
  container.innerHTML = MODES.map(([id]) => `<button type="button" role="radio" data-mode="${id}"></button>`).join('');
  const buttons = () => [...container.querySelectorAll('button[data-mode]')];
  const label = () => {
    container.setAttribute('aria-label', t('Darstellung des Lösungswegs'));
    for (const button of buttons()) {
      const [id, text, tip] = MODES.find(([key]) => key === button.dataset.mode);
      button.textContent = t(text);
      button.title = (title && title(id)) || t(tip);
    }
  };
  const render = (mode) => {
    for (const button of buttons()) {
      const on = button.dataset.mode === mode;
      button.classList.toggle('on', on);
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
    }
  };
  const choose = (button) => {
    const mode = applyMode(button.dataset.mode);
    render(mode);
    if (onChange) onChange(mode);
  };
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (button) choose(button);
  });
  container.addEventListener('keydown', (event) => {
    const button = event.target.closest('button[data-mode]');
    const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Home: 'first', End: 'last' };
    if (!button || !(event.key in keys) || event.altKey || event.ctrlKey || event.metaKey) return;
    const list = buttons();
    const step = keys[event.key];
    const at = list.indexOf(button);
    const next = list[step === 'first' ? 0 : step === 'last' ? list.length - 1 : (at + step + list.length) % list.length];
    event.preventDefault();
    if (next.getAttribute('aria-checked') !== 'true') choose(next);
    next.focus();
  });
  relabels.add(label);
  label();
  render(current);
  return current;
}
