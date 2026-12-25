// Vollbild (Wunsch des Nutzers, 25.12.2026): Knopf #fullButton und Taste „V“. Im Vollbild steht data-full auf <html>; mit Maus geht
// die Kopfzeile dann weg und kommt wieder, sobald man an den oberen Rand fährt (data-full="bar"). Das Aussehen steht in chessie.css.
// Auf dem iPhone gibt es kein Vollbild für Seiten, dort bleibt der Knopf weg. F11 ist Sache des Browsers und ändert hier nichts.
const EDGE = 6;            // so nah am oberen Rand (px) holt die Maus die Kopfzeile
const LINGER = 500;        // so lange (ms) bleibt sie noch, wenn die Maus sie verlassen hat
export const FIRST = 900;  // und so lange gleich nach dem Einschalten: Man sieht sie nach oben weggehen und weiss, wo sie ist

// Safari vor 16.4 (iPad) kennt nur die Namen mit webkit
export const canFull = (doc) => Boolean((doc.fullscreenEnabled || doc.webkitFullscreenEnabled) && (doc.documentElement.requestFullscreen || doc.documentElement.webkitRequestFullscreen));
export const isFull = (doc) => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

// Soll die Kopfzeile jetzt zu sehen sein? y: Maus (px vom oberen Rand), bottom: Unterkante der Kopfzeile, shown: Ist sie es schon?
// held: Darin ist ein Menü offen oder etwas mit der Tastatur angewählt. Erst am Rand kommt sie, dann bleibt sie, bis die Maus darunter ist
export const showsBar = ({ y, bottom, shown, held }) => held || y <= EDGE || (shown && y <= bottom);

export async function toggleFull(doc) {
  const root = doc.documentElement;
  try {
    if (isFull(doc)) await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    else {
      await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      // Esc schliesst in Chessie Fenster und Erklärungen. Wo der Browser es erlaubt (Chrome, Edge), kommt die Taste erst hierher; sonst
      // (Brave, Firefox, Safari) beendet sie das Vollbild sofort. Lange drücken beendet es immer
      doc.defaultView.navigator.keyboard?.lock?.(['Escape'])?.catch(() => {});
    }
  } catch { /* vom Browser abgelehnt (eingebettete Seite, Einstellung): Es bleibt, wie es war */ }
}

// button: der Knopf (ohne Vollbild versteckt), bar: die Kopfzeile, onChange(full): danach. Ergebnis: Gibt es ein Vollbild?
export function initFull({ button, bar, onChange = () => {} }, doc = document) {
  const able = canFull(doc), root = doc.documentElement, win = doc.defaultView;
  if (button) button.hidden = !able;
  if (!able) return false;
  const mouse = win.matchMedia('(hover: hover) and (pointer: fine)');
  let timer = 0, last = Infinity;
  const held = () => Boolean(bar.querySelector('.hdr-menu-open, :focus-visible'));
  const show = (shown) => { root.dataset.full = shown || !mouse.matches ? 'bar' : ''; };
  const look = (wait = LINGER) => {
    if (!isFull(doc)) return;
    const shown = root.dataset.full === 'bar', wants = showsBar({ y: last, bottom: bar.getBoundingClientRect().bottom, shown, held: held() });
    if (wants) { win.clearTimeout(timer); timer = 0; if (!shown) show(true); }
    else if (shown && !timer) timer = win.setTimeout(() => { timer = 0; if (isFull(doc) && !showsBar({ y: last, bottom: bar.getBoundingClientRect().bottom, shown: true, held: held() })) show(false); }, wait);
  };
  const change = () => {
    const full = isFull(doc);
    win.clearTimeout(timer); timer = 0;
    if (full) { show(true); last = Infinity; look(FIRST); } else delete root.dataset.full;   // zuerst noch da, dann geht sie: So sieht man, wohin
    button?.setAttribute('aria-pressed', String(full));
    onChange(full);
  };
  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(name, change);
  button?.addEventListener('click', () => toggleFull(doc));
  doc.addEventListener('pointermove', ({ pointerType, clientY }) => { if (pointerType === 'mouse') { last = clientY; look(); } }, { passive: true });
  // die Maus verlässt das Bild oben (zweiter Bildschirm): zählt als Rand, unten und seitlich nicht
  root.addEventListener('mouseleave', ({ clientY }) => { last = clientY <= EDGE ? 0 : Infinity; look(); });
  for (const name of ['focusin', 'focusout', 'click']) bar.addEventListener(name, () => win.setTimeout(() => look()));
  // Esc: Ist etwas offen, schliesst es nur das (Fenster und Menü merken sich nicht, dass die Taste verbraucht ist, darum vorher nachsehen)
  let open = false;
  win.addEventListener('keydown', ({ key }) => { if (key === 'Escape') open = Boolean(doc.querySelector('dialog[open], .hdr-menu-open')); }, true);
  win.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented && !open && isFull(doc)) toggleFull(doc); });
  return true;
}

// Mit Maus geht die Kopfzeile im Vollbild weg: Dann sagt ein Hinweis neben dem Brett, wie man sie holt (app.js fullHint)
export const hidesBar = (win) => win.matchMedia('(hover: hover) and (pointer: fine)').matches;
// Er kommt nur die ersten paar Male; gezählt unter chessie-full-hint („Alles zurücksetzen“ löscht es mit). Ohne Speicher jedes Mal
export const HINT_TIMES = 3;
export function hintDue(win, store) {
  if (!hidesBar(win)) return false;
  try {
    const seen = Number(store.getItem('chessie-full-hint')) || 0;
    if (seen >= HINT_TIMES) return false;
    store.setItem('chessie-full-hint', String(seen + 1));
  } catch { /* ohne Speicher */ }
  return true;
}
