// Tests zu fullscreen.js (Vollbild); läuft in tests-core.js mit
import { canFull, isFull, showsBar, toggleFull, hidesBar, hintDue, FIRST, COLUMNS, hasMore, initFixed } from './fullscreen.js';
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

  // Vollbild steht fest (initFixed): nachgestellte Seite. wide: Stehen die Tafeln neben dem Brett (chessie.css --full-fixed)?
  const page = (wide, scrollY = 0) => {
    const calls = [], lists = () => { const on = new Set(); return { on, toggle: (name, yes) => { if (yes) on.add(name); else on.delete(name); } }; };
    const column = (scrollHeight) => ({ scrollHeight, clientHeight: 500, scrollTop: 40, classList: lists(), addEventListener() {} });
    const columns = [column(900), column(500)], watch = class { observe() {} };
    const win = { scrollY, scrollTo: (x, y) => { calls.push(y); win.scrollY = y; }, requestAnimationFrame: (run) => { run(); return 1; }, addEventListener: (type, run) => { if (type === 'scroll') win.rolled = (y) => { win.scrollY = y; run(); }; }, MutationObserver: watch, ResizeObserver: watch,
      getComputedStyle: (node) => (node === layout ? { getPropertyValue: () => (wide ? ' 1' : '') } : { overflowY: 'auto' }) };
    const layout = { querySelectorAll: (query) => (query === COLUMNS ? columns : []) };
    const root = { dataset: {} };
    return { root, win, calls, columns, fixed: initFixed(layout, { documentElement: root, defaultView: win }) };
  };
  check('Vollbild steht fest: Unter dem Rand steht noch etwas, acht Punkte Rundung zählen nicht', [[900, 0, 500], [900, 391, 500], [900, 392, 500], [500, 0, 500]].map(([scrollHeight, scrollTop, clientHeight]) => hasMore({ scrollHeight, scrollTop, clientHeight })), [true, true, false, false]);
  const still = page(true, 320);
  const before = [still.fixed.on, 'fixed' in still.root.dataset];
  still.root.dataset.full = '';
  const entered = [still.fixed.sync(), 'fixed' in still.root.dataset, still.win.scrollY, still.columns.map((one) => one.scrollTop), still.columns.map((one) => one.classList.on.has('more'))];
  delete still.root.dataset.full;
  const left = [still.fixed.sync(), 'fixed' in still.root.dataset, still.win.scrollY, still.columns.map((one) => one.classList.on.has('more'))];
  check('Vollbild steht fest: ohne Vollbild nichts; im Vollbild steht alles oben, und die Spalte mit mehr Inhalt zeigt es an; danach ist die Seite wieder, wo sie war',
    [before, entered, left], [[false, false], [true, true, 0, [0, 0], [true, false]], [false, false, 320, [false, false]]]);
  const far = page(true, 0);
  far.win.rolled(659);
  far.win.innerHeight = 900;
  far.win.rolled(610);      // das Fenster wächst schon, das Vollbild ist noch nicht gemeldet
  far.root.dataset.full = '';
  far.win.rolled(599);      // die Seite ist im Vollbild kürzer, der Browser kappt den Rollstand, bevor hier etwas geschieht
  far.fixed.sync();
  delete far.root.dataset.full;
  far.fixed.sync();
  check('Vollbild steht fest: Auch ganz unten kommt man wieder an dieselbe Stelle, nicht an die gekappte', far.win.scrollY, 659);
  const narrow = page(false, 320);
  narrow.root.dataset.full = '';
  check('Vollbild steht fest: nur mit Tafeln neben dem Brett; darunter (schmales Fenster, sehr grosse Schrift) rollt die Seite wie immer', [narrow.fixed.sync(), 'fixed' in narrow.root.dataset, narrow.calls], [false, false, []]);
}
