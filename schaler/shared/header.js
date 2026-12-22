// Kopfzeile, gleich in allen Apps (Muster Fachwerker Web): Name und Knöpfe in einer Zeile, sobald sie
// nebeneinander passen, sonst Name oben und Knöpfe darunter. Beim Blättern bleibt nur die Knopfzeile stehen
// (der Name rollt weg), damit Skizze und Lösungsweg Platz haben. Am Handy bleibt eine Bedienzeile „☰ Menü“, Beispiel,
// ↶ ↷; Zuletzt, Neu, Link, Speichern, Öffnen, Aus Foto, Drucken, Schriftgrösse, Sprache und Farbschema stehen hinter
// „☰ Menü“. Das Aussehen steht in shared/app.css (Abschnitt „Kopfzeile“).
//
// Aufbau (index.html), Klassen in Klammern:
//   <header class="topbar" data-header>
//     <div class="brand">Logo, <h1>, <p> mit .home-wrap (← Alle Tools) und .credit</div>
//     <nav class="actions">
//       <button id="menuButton" class="hdr-menu-button" aria-expanded="false" aria-controls="…">☰ Menü</button>
//       Beispiel, Zuletzt (#recentPicker), Knöpfe; was am Handy ins Menü gehört, trägt .hdr-menu-item (Zuletzt und
//       .pref-group kommen von selbst hinein; aria-controls nennt alle, auch recentPicker und zoomControl)
//       lange/kurze Beschriftung: <span class="hdr-long">Link kopieren</span><span class="hdr-short">Link</span>,
//       Zusatz, der bei mittlerer Breite wegfällt: <span class="hdr-wide"> / PDF</span>
//       <span class="pref-group"> Schriftgrösse, DE | EN, Farbschema </span> (bleiben zusammen, rechtsbündig)
//     </nav>
//   </header>
// Aufruf einmal beim Start, vor initZoom: initHeader(). Danach gilt auf <html>:
//   --topbar-h     Höhe des stehenden Teils (für klebende Spalten darunter, 0 wenn die Kopfzeile mitrollt)
//   --topbar-hide  wie weit die Kopfzeile beim Blättern nach oben weggeht (Namenszeile)
// und auf der Kopfzeile die Klasse .is-single (eine Zeile) bzw. .is-wrapped (zwei Zeilen).

import { toast } from './flash.js';
import { t } from './i18n.js';

// über der Knopfzeile bleibt beim Blättern so viel Rand stehen (px)
export const STUCK_MARGIN = 8;

// Aus den Massen der Kopfzeile: einzeilig? wie weit weg beim Blättern? wie hoch bleibt sie stehen?
// brandTop/actionsTop: offsetTop von .brand und .actions in der Kopfzeile, height: ganze Höhe, sticky: klebt sie?
export function headerLayout({ brandTop = 0, brandHeight = 0, actionsTop = 0, height = 0, sticky = true }) {
  // zweizeilig, wenn die Knöpfe unter dem Namen beginnen (nicht nur etwas tiefer, weil sie niedriger sind)
  const wrapped = actionsTop >= brandTop + brandHeight - 1 && actionsTop > brandTop + 4;
  const hide = wrapped ? Math.max(0, Math.round(actionsTop - STUCK_MARGIN)) : 0;
  return { wrapped, hide, stuck: sticky ? Math.max(0, Math.ceil(height - hide)) : 0 };
}

// Menü „☰ Menü“ (am Handy); exportiert für die Tests (tests-shell.js)
export function initMenu(bar) {
  const button = bar.querySelector('.hdr-menu-button');
  const actions = bar.querySelector('.actions');
  if (!button || !actions || button.menuReady) return;
  button.menuReady = true;
  const doc = bar.ownerDocument;
  const win = doc.defaultView;
  const isOpen = () => actions.classList.contains('hdr-menu-open');
  const setOpen = (open) => {
    actions.classList.toggle('hdr-menu-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => setOpen(!isOpen()));
  // nach einer Aktion (Neu, Link, Speichern, Öffnen, Drucken …) schliessen; Sprache und Farbschema lassen es offen,
  // damit man das Ergebnis gleich sieht
  actions.addEventListener('click', (event) => {
    if (!isOpen()) return;
    const item = event.target.closest('button');
    if (!item || item === button || !item.closest('.hdr-menu-item') || item.closest('.pref-group, [data-menu-keep]')) return;
    setOpen(false);
  });
  // „Zuletzt“: nach der Wahl eines Eintrags schliessen (das System wechselt)
  actions.addEventListener('change', (event) => {
    if (isOpen() && event.target.closest('#recentPicker')) setOpen(false);
  });
  actions.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    button.focus();
    event.stopPropagation();
  });
  // Esc schliesst es auch, wenn der Fokus nicht im Menü liegt (G-9)
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) setOpen(false);
  });
  // Tippen daneben schliesst es, ohne dort etwas auszulösen: Das offene Menü liegt im Fluss, beim Schliessen wird der
  // Kopf niedriger, und unter dem Finger läge sonst ein anderer Knopf oder ein Feld (G-1). Klick und mousedown (Fokus,
  // am Handy die Tastatur) dieses Tipps werden geschluckt; kommt kein Klick (Blättern, Abbruch), gilt der nächste Tipp
  // oder die nächste Taste wieder.
  let swallow = null;
  const noFocus = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  // Kommt nach dem Loslassen kein Klick (Tipp auf Text, Ziehen), gilt das Schlucken nur noch kurz: ein späterer Klick
  // aus dem Code (Download, Hilfstechnik ohne Zeiger) soll nicht verloren gehen (Gegenprüfung 22.12.)
  let release = 0;
  const released = () => {
    clearTimeout(release);
    release = setTimeout(endSwallow, 500);
  };
  const endSwallow = () => {
    if (!swallow) return;
    clearTimeout(release);
    win.removeEventListener('click', swallow, true);
    win.removeEventListener('mousedown', noFocus, true);
    win.removeEventListener('pointercancel', endSwallow, true);
    win.removeEventListener('keydown', endSwallow, true);
    win.removeEventListener('pointerup', released, true);
    swallow = null;
  };
  doc.addEventListener('pointerdown', (event) => {
    endSwallow();
    if (!isOpen() || bar.contains(event.target)) return;
    setOpen(false);
    // ☰ nicht zu sehen (der Kopf wurde breit: Fenster breiter, Schrift kleiner, Querformat): die Knöpfe stehen in der
    // Zeile statt im aufgeklappten Menü, beim Schliessen verschiebt sich nichts – der Tipp wirkt (Gegenprüfung 22.12.)
    if (!button.getClientRects().length) return;
    swallow = (click) => {
      click.preventDefault();
      click.stopPropagation();
      endSwallow();
    };
    win.addEventListener('click', swallow, true);
    win.addEventListener('mousedown', noFocus, true);
    win.addEventListener('pointercancel', endSwallow, true);
    win.addEventListener('keydown', endSwallow, true);
    win.addEventListener('pointerup', released, true);
  }, true);
}

function initLayout(bar) {
  const brand = bar.querySelector('.brand');
  const actions = bar.querySelector('.actions');
  if (!brand || !actions || typeof ResizeObserver === 'undefined') return;
  const root = document.documentElement;
  let busy = false;
  const measure = () => {
    busy = false;
    const sticky = getComputedStyle(bar).position === 'sticky';
    const layout = headerLayout({ brandTop: brand.offsetTop, brandHeight: brand.offsetHeight, actionsTop: actions.offsetTop, height: bar.offsetHeight, sticky });
    bar.classList.toggle('is-wrapped', layout.wrapped);
    bar.classList.toggle('is-single', !layout.wrapped);
    root.style.setProperty('--topbar-hide', `${sticky ? layout.hide : 0}px`);
    root.style.setProperty('--topbar-h', `${layout.stuck}px`);
  };
  // die Klassen ändern Abstände: einmal nachmessen (im nächsten Bild, nicht im Beobachter selbst)
  const schedule = () => {
    if (busy) return;
    busy = true;
    requestAnimationFrame(measure);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(bar);
  observer.observe(actions);
  measure();
  // Die App füllt danach noch Knöpfe (Schriftgrösse, Sprache …): vor dem ersten Bild noch einmal messen, sonst steht
  // die Kopfzeile ein Bild lang einzeilig da und springt dann auf zwei Zeilen (G-2)
  schedule();
}

// Unterzeile einzeilig mit „…“ gekürzt (lange Unterzeile, z. B. 1920 px): beim Überfahren der ganze Text als Tooltip
// (G-4, UI-14). Erst beim Überfahren gemessen, damit er auch nach einem Sprachwechsel ohne Neuladen stimmt.
export function initSubtitleTip(bar) {
  const sub = bar.querySelector('.brand p');
  if (!sub || sub.tipReady) return;
  sub.tipReady = true;
  sub.addEventListener('pointerenter', () => {
    if (sub.scrollWidth > sub.clientWidth + 1) sub.title = sub.textContent.replace(/\s+/g, ' ').trim();
    else sub.removeAttribute('title');
  });
}

// „← Alle Tools“ zeigt aus der App hinaus (ausserhalb des Offline-Speichers): ohne Netz eine Meldung statt der
// Fehlerseite des Browsers
function initHomeLink(bar) {
  const link = bar.querySelector('.home-link');
  if (!link) return;
  link.addEventListener('click', (event) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      event.preventDefault();
      toast(t('Die Übersicht aller Tools braucht eine Internetverbindung.'), 5000);
    }
  });
}

export function initHeader(bar = typeof document === 'undefined' ? null : document.querySelector('.topbar')) {
  if (!bar || bar.headerReady) return;
  bar.headerReady = true;
  // shared/ui-prefs.js misst dann nicht noch einmal (trackTopbarHeight)
  bar.topbarObserved = true;
  initMenu(bar);
  initLayout(bar);
  initSubtitleTip(bar);
  initHomeLink(bar);
}
