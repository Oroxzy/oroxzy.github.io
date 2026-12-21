// Kurzes Aufblitzen, gleich in BeamSmith Web und StatiCulator Web: zeigt, wo sich durch eine Aktion an anderer Stelle
// etwas geändert hat – Lager oder Last in der Skizze gezogen oder mit den Pfeiltasten verschoben (Zeile der Tabelle),
// in der Tabelle geändert oder neu (Element in der Skizze), Rückgängig/Wiederholen (beides), „Profil übernehmen“
// (Felder der Karte „Träger“), Auflagerkraft übernommen (Feld N).
// Aussehen in shared/app.css (.flash: neongrüne Umrandung blitzt zweimal auf; nur mit Bewegung zusätzlich ein Hüpfer;
// mit „Bewegung reduzieren“ steht sie ruhig und klingt aus).
// Dazu die kurze Meldung unten in der Mitte (toast) und scrollBehavior() für Bildläufe, gleich in allen Apps.
import { t } from './i18n.js';

const DURATION = 1600; // ms, wie die Animation in app.css

const asList = (targets) => {
  if (!targets) return [];
  if (typeof targets.length === 'number' && typeof targets !== 'string') return [...targets].flat().filter(Boolean);
  return [targets];
};

// Elemente kurz aufblitzen lassen. scroll: das erste ins Bild holen, wenn es nicht sichtbar ist (z. B. die Karte
// „Träger“ nach „Profil übernehmen“ weiter unten auf der Seite)
export function flash(targets, { scroll = false } = {}) {
  if (typeof document === 'undefined') return;
  const list = asList(targets).filter((el) => el && el.classList);
  for (const el of list) {
    el.classList.remove('flash');
    void el.offsetWidth; // Animation neu starten, auch wenn sie noch läuft
    el.classList.add('flash');
    clearTimeout(el.flashTimer);
    el.flashTimer = setTimeout(() => el.classList.remove('flash'), DURATION + 100);
  }
  if (scroll && list.length) reveal(list[0]);
}

// Elemente der Skizze aufblitzen lassen (Tabelle → Skizze). root: Behälter der Skizze (#figure); refs wie die Zeilen
// der Tabellen und data-ref der Skizze, z. B. ['S:1', 'L:0', 'P:1']. Beschriftungen (.lbl) blitzen mit.
export function flashFigure(root, refs) {
  const svg = root && root.querySelector && root.querySelector('svg');
  if (!svg || !refs || !refs.length) return;
  flash(refs.flatMap((ref) => [...svg.querySelectorAll(`[data-ref="${ref}"]`)]));
}

// Bildlauf „weich“ nur ohne „Bewegung reduzieren“ (Betriebssystem bzw. Browser): für scrollIntoView und scrollTo,
// z. B. el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }) – Sprungleiste, Link zur Bemessung, reveal
export function scrollBehavior() {
  const calm = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return calm ? 'auto' : 'smooth';
}

// ins Bild holen, nur wenn nötig; die Kopfzeile oben ist fest, darum mittig
function reveal(el) {
  const rect = el.getBoundingClientRect();
  const height = window.innerHeight || document.documentElement.clientHeight;
  const top = (document.querySelector('.topbar') || { getBoundingClientRect: () => ({ bottom: 0 }) }).getBoundingClientRect().bottom;
  if (rect.top >= Math.max(0, top) && rect.bottom <= height) return;
  el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
}

// ---------- Kurze Meldung (Toast) ----------
// Gleich in allen Apps: unten in der Mitte, role="status" (Bildschirmleser lesen sie vor), verschwindet von selbst.
//   toast('Link kopiert.')                         2.6 s
//   toast('Link geöffnet …', 5000)                 eigene Dauer in ms (so riefen die Apps es bisher auf)
//   toast('Neue Version da', { duration: 0, action: { label: 'Neu laden', run: () => location.reload() } })
//                                                  mit Knopf; bleibt stehen, bis man ihn drückt oder ✕ schliesst
// Optionen: duration (ms; 0 = bleibt stehen, dann mit ✕), action { label, run }, close (Text für ✕, sonst „Schliessen“
// in der gültigen Sprache).
// Eine stehende Meldung kommt nach einer kurzen Meldung dazwischen wieder.
// Platz: <div id="toast" class="toast" role="status" hidden></div> (fehlt er, wird er angelegt); CSS .toast in app.css.
const TOAST_DURATION = 2600;
let toastTimer = null;
let sticky = null;

function toastElement() {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

function hideToast() {
  clearTimeout(toastTimer);
  const el = document.getElementById('toast');
  if (!el) return;
  if (sticky && el.dataset.sticky !== '1') {
    showToast(sticky.message, sticky.options);
    return;
  }
  el.hidden = true;
  el.textContent = '';
  el.classList.remove('has-action');
  delete el.dataset.sticky;
}

function showToast(message, options) {
  const el = toastElement();
  el.textContent = '';
  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;
  el.appendChild(text);
  const action = options.action;
  if (action && action.label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      sticky = null;
      hideToast();
      if (typeof action.run === 'function') action.run();
    });
    el.appendChild(button);
  }
  const keep = options.duration === 0;
  if (keep) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.textContent = '✕';
    const closeText = options.close || t('Schliessen');
    close.setAttribute('aria-label', closeText);
    close.title = closeText;
    close.addEventListener('click', () => {
      sticky = null;
      hideToast();
    });
    el.appendChild(close);
  }
  el.classList.toggle('has-action', !!(action && action.label) || keep);
  if (keep) el.dataset.sticky = '1';
  else delete el.dataset.sticky;
  el.hidden = false;
  clearTimeout(toastTimer);
  if (!keep) toastTimer = setTimeout(hideToast, options.duration);
}

export function toast(message, options) {
  if (typeof document === 'undefined') return;
  const opts = typeof options === 'number' ? { duration: options } : { ...(options || {}) };
  if (!(opts.duration >= 0)) opts.duration = TOAST_DURATION;
  if (opts.duration === 0) sticky = { message: String(message), options: opts };
  showToast(String(message), opts);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Was hat sich gegenüber before (Kopie des Modells vor der Aktion) geändert? Liefert je Liste (axis, supports, loads)
// die geänderten oder neuen Einträge als Objekte des aktuellen Modells – Lager können danach umsortiert werden, darum
// keine Nummern – und beim Träger (beam) die geänderten Felder.
export function changedItems(before, model) {
  const out = { axis: [], supports: [], loads: [], beam: [] };
  if (!before || !model) return out;
  for (const key of ['axis', 'supports', 'loads']) {
    const old = Array.isArray(before[key]) ? before[key] : [];
    const now = Array.isArray(model[key]) ? model[key] : [];
    // gleicher Inhalt an anderer Stelle (Lager umsortiert) zählt nicht als Änderung
    const rest = old.map((item) => JSON.stringify(item));
    for (const item of now) {
      const at = rest.indexOf(JSON.stringify(item));
      if (at >= 0) rest.splice(at, 1);
      else out[key].push(item);
    }
  }
  const b0 = before.beam || {};
  const b1 = model.beam || {};
  out.beam = Object.keys({ ...b0, ...b1 }).filter((key) => !same(b0[key], b1[key]));
  return out;
}
