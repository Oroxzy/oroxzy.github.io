// Tests zu fullscreen.js (Vollbild); läuft in tests-core.js mit
import { canFull, isFull, showsBar, toggleFull, hidesBar, hintDue, FIRST } from './fullscreen.js';
import { KEYS, HINTS, deedOf } from './keys.js';

export function fullscreenTests(check) {
  const go = () => {}, doc = (more, root = { requestFullscreen: go }) => ({ documentElement: root, ...more });
  check('Vollbild: PC und Android ja, iPhone nein, eingebettet ohne Erlaubnis nein, älteres iPad ja',
    [doc({ fullscreenEnabled: true }), doc({}, {}), doc({ fullscreenEnabled: false }), doc({ webkitFullscreenEnabled: true }, { webkitRequestFullscreen: go })].map(canFull), [true, false, false, true]);
  check('Vollbild: an oder aus', [doc({ fullscreenElement: null }), doc({ fullscreenElement: {} }), doc({ webkitFullscreenElement: {} })].map(isFull), [false, true, true]);
  const bar = (y, shown, held = false) => showsBar({ y, bottom: 63, shown, held });
  check('Vollbild: Die Kopfzeile kommt erst am obersten Rand, nicht schon auf der achten Reihe', [bar(0, false), bar(6, false), bar(7, false), bar(40, false)], [true, true, false, false]);
  check('Vollbild: Ist sie da, bleibt sie, bis die Maus darunter ist', [bar(40, true), bar(63, true), bar(64, true)], [true, true, false]);
  check('Vollbild: Offenes Menü oder Tastatur halten sie', bar(500, true, true), true);
  check('Vollbild: Gleich nach dem Einschalten bleibt die Kopfzeile länger stehen als sonst, aber keine zwei Sekunden', FIRST > 500 && FIRST < 2000, true);
  const win = (mouse) => ({ matchMedia: (query) => ({ matches: mouse && /hover: hover/.test(query) && /pointer: fine/.test(query) }) });
  check('Vollbild: Die Kopfzeile geht nur mit Maus weg, mit dem Finger bleibt sie da', [hidesBar(win(true)), hidesBar(win(false))], [true, false]);
  const kept = {}, store = { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } };
  check('Vollbild: Der Hinweis zur Kopfzeile kommt die ersten drei Male, mit dem Finger nie; gemerkt unter chessie-…', [hintDue(win(false), store), hintDue(win(true), store), hintDue(win(true), store), hintDue(win(true), store), hintDue(win(true), store), Object.keys(kept).join()], [false, true, true, true, false, 'chessie-full-hint']);
  check('Vollbild: Ohne Speicher kommt der Hinweis jedes Mal, nichts bricht', [hintDue(win(true), null), hintDue(win(true), null)], [true, true]);
  let calls = [];
  const live = (full) => ({ fullscreenElement: full ? {} : null, exitFullscreen: async () => calls.push('aus'), documentElement: { requestFullscreen: async () => calls.push('an') }, defaultView: { navigator: {} } });
  toggleFull(live(false)); toggleFull(live(true));
  check('Vollbild: derselbe Knopf schaltet ein und aus, auch ohne Tastensperre', calls, ['an', 'aus']);
  check('Vollbild: Taste V, sie beginnt keinen Zug, steht am Knopf und in der Übersicht', [deedOf('v')?.deed, deedOf('V')?.deed, HINTS.fullButton, KEYS.some(({ keys }) => keys[0] === 'V')], ['full', 'full', 'V', true]);
}
