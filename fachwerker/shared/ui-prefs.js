// Einstellungen der Oberfläche, gleich in StatiCulator Web und BeamSmith Web: Schriftgrösse (Zoom) und
// Darstellung des Lösungswegs. Beide Apps liegen auf derselben Website und teilen sich darum den Speicher:
// Wer in der einen App die Schrift grösser stellt, hat sie in der anderen auch gross.
//
// Zoom: CSS zoom auf <html> (alles wächst mit, auch Skizzen und Formeln). Die Umbruchpunkte im CSS sind
// Container-Abfragen auf <body> (nicht @media), damit die Seite mit Zoom wie ein schmaleres Fenster umbricht.
// Damit beim Laden nichts springt, setzt ein kleines Skript im <head> von index.html den Zoom schon vorher
// (gleicher Schlüssel wie hier).
//
// Lösungsweg: drei Stufen statt Häkchen und „Alle aufklappen“
//   Übersicht – je Schritt Titel und Ergebnis, die Rechnung zum Aufklappen
//   Prüfung   – alles offen, nur was man abschreibt: Angaben, Formeln, Ergebnisse, Nachweis, Seitenangaben
//   Erklärt   – alles offen mit Hinweisen, „Warum?“-Boxen und Begriffen
// Die Stufe steht als data-sol-mode auf <html>; das CSS blendet danach aus (siehe app.css, „Prüfungsmodus“).

import { t, t_, tr } from './i18n.js';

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

// ---------- Schriftgrösse ----------

function nearestStep(value) {
  return ZOOM_STEPS.reduce((best, z) => (Math.abs(z - value) < Math.abs(best - value) ? z : best), 1);
}

export function readZoom() {
  const value = Number.parseFloat(load(ZOOM_KEY));
  return Number.isFinite(value) ? nearestStep(value) : 1;
}

let zoomListeners = [];

export function applyZoom(value) {
  const z = nearestStep(value);
  document.documentElement.style.zoom = z === 1 ? '' : String(z);
  save(ZOOM_KEY, z === 1 ? null : String(z));
  zoomListeners.forEach((fn) => fn(z));
  return z;
}

// Knöpfe „A− 100 % A+“ in den Platzhalter (z. B. <span id="zoomControl">) setzen
// Höhe der klebenden Kopfzeile als --topbar-h auf <html>: Die Eingabespalte klebt darunter (app.css .inputs).
// Die Kopfzeile bricht je nach Breite, Knöpfen der App und Schrift-Zoom in eine zweite Zeile um.
function trackTopbarHeight() {
  if (typeof document === 'undefined' || typeof ResizeObserver === 'undefined') return;
  const bar = document.querySelector('.topbar');
  if (!bar || bar.topbarObserved) return;
  bar.topbarObserved = true;
  const set = () => document.documentElement.style.setProperty('--topbar-h', `${Math.ceil(bar.offsetHeight)}px`);
  new ResizeObserver(set).observe(bar);
  set();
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

export function initZoom(container, onChange) {
  if (onChange) zoomListeners.push(onChange);
  trackTopbarHeight();
  if (!container) return;
  container.classList.add('zoom-buttons');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', t('Schriftgrösse'));
  container.innerHTML = `<button type="button" data-zoom="-1" title="${t('Schrift kleiner')}" aria-label="${t('Schrift kleiner')}">A−</button>`
    + `<button type="button" data-zoom="0" class="zoom-value" title="${t('Schriftgrösse zurück auf 100 %')}"></button>`
    + `<button type="button" data-zoom="1" title="${t('Schrift grösser')}" aria-label="${t('Schrift grösser')}">A+</button>`;
  const render = (z) => {
    const i = ZOOM_STEPS.indexOf(z);
    container.querySelector('[data-zoom="-1"]').disabled = i <= 0;
    container.querySelector('[data-zoom="1"]').disabled = i >= ZOOM_STEPS.length - 1;
    const value = container.querySelector('.zoom-value');
    value.textContent = `${Math.round(z * 100)} %`;
    value.setAttribute('aria-label', tr`Schriftgrösse ${Math.round(z * 100)} %, zurück auf 100 %`);
  };
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-zoom]');
    if (!button) return;
    const step = Number(button.dataset.zoom);
    const i = ZOOM_STEPS.indexOf(readZoom());
    const next = step === 0 ? 1 : ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + step))];
    render(applyZoom(next));
  });
  render(applyZoom(readZoom()));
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

// Umschalter in den Platzhalter setzen; onChange(mode) zeichnet den Lösungsweg neu
export function initModeSwitch(container, onChange, fallback = 'overview') {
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
  container.setAttribute('aria-label', t('Darstellung des Lösungswegs'));
  container.innerHTML = MODES.map(([id, text, title]) => `<button type="button" role="radio" data-mode="${id}" title="${t(title)}">${t(text)}</button>`).join('');
  const render = (mode) => {
    container.querySelectorAll('button[data-mode]').forEach((button) => {
      const on = button.dataset.mode === mode;
      button.classList.toggle('on', on);
      button.setAttribute('aria-checked', String(on));
    });
  };
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (!button) return;
    const mode = applyMode(button.dataset.mode);
    render(mode);
    if (onChange) onChange(mode);
  });
  render(current);
  return current;
}
