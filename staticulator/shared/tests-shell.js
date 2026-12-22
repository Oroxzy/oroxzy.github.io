// Tests der gemeinsamen Bedienung, gleich in allen Apps und ohne Browser prüfbar: Sprache aus Adresse, Speicher und
// alten Schlüsseln (shared/i18n.js), Farbschema unter einem Schlüssel für alle Apps (shared/ui-prefs.js), Höhe der
// klebenden Kopfzeile (shared/header.js), im Browser auch das Menü „☰“ (Tippen daneben, Esc), Schrift-Zoom und
// Höhe der Eingabespalte (shared/ui-prefs.js), neue Version melden (shared/sw-update.js), Verlauf für ↶/↷ über den
// Sprachwechsel (shared/i18n.js stashHistory, takeHistory).
import { pickLang, langReloadUrl, LANG_KEY, LEGACY_LANG_KEYS, stashHistory, takeHistory, useLang } from './i18n.js';
import { pickTheme, THEME_KEY, LEGACY_THEME_KEYS, setZoomStyle, inputsDrop, initZoom, readZoom, applyZoom } from './ui-prefs.js';
import { headerLayout, STUCK_MARGIN, initMenu, initSubtitleTip } from './header.js';
import { versionFrom, isNewVersion, SW_HOSTS } from './sw-update.js';

// Speicher als Tabelle: get(key) wie localStorage.getItem
const store = (entries) => (key) => (key in entries ? entries[key] : null);
const show = (value) => JSON.stringify(value);

// Sprache: ?lang= vor dem Gespeicherten vor den alten Schlüsseln von TrigoBro und Fachwerker vor dem Browser
export function langPickChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  checks.push({ ok: LANG_KEY === 'baustatik-web-lang' && show(LEGACY_LANG_KEYS) === show(['trigobro-web-language', 'fachwerker-web-language']),
    text: `Ein Schlüssel für alle Apps (${LANG_KEY}), alte Schlüssel ${LEGACY_LANG_KEYS.join(', ')}` });
  same('?lang=en gewinnt gegen den Speicher', pickLang({ asked: 'en', get: store({ [LANG_KEY]: 'de' }) }), { code: 'en', from: 'url' });
  same('?lang=fr zählt nicht, gespeichert ist de', pickLang({ asked: 'fr', get: store({ [LANG_KEY]: 'de' }), browser: 'en' }), { code: 'de', from: 'stored' });
  same('Gespeichert vor altem Schlüssel', pickLang({ get: store({ [LANG_KEY]: 'de', 'trigobro-web-language': 'en' }) }), { code: 'de', from: 'stored' });
  same('Nur der alte Schlüssel von TrigoBro: übernehmen', pickLang({ get: store({ 'trigobro-web-language': 'en' }) }), { code: 'en', from: 'legacy' });
  same('Nur der alte Schlüssel von Fachwerker: übernehmen', pickLang({ get: store({ 'fachwerker-web-language': 'en' }), browser: 'de' }), { code: 'en', from: 'legacy' });
  same('Ungültiger Wert im Speicher: Browser entscheidet', pickLang({ get: store({ [LANG_KEY]: 'english' }), browser: 'en' }), { code: 'en', from: 'browser' });
  same('Nichts gespeichert, Browser fr: Deutsch', pickLang({ browser: 'fr' }), { code: 'de', from: 'browser' });
  // Umschalten ohne Speicher: neu laden mit ?lang= und dem System in der Adresse
  same('Adresse fürs Umschalten ohne Speicher', langReloadUrl('https://oroxzy.github.io/staticulator/?lang=de#m=alt', 'en', '#m=neu'), '/staticulator/?lang=en#m=neu');
  same('Andere Parameter bleiben, ohne neues System bleibt der Anker', langReloadUrl('http://localhost:8851/?x=1#m=abc', 'de'), '/?x=1&lang=de#m=abc');
  same('Anker auch ohne #', langReloadUrl('http://localhost:8851/', 'en', 'm=abc'), '/?lang=en#m=abc');
  return checks;
}

// Sitzungsspeicher zum Testen: wie sessionStorage, mit Platz für quota Zeichen je Eintrag (sonst Fehler wie ein
// voller Speicher); auch für die Tests der Apps mit ihren Beispielen (js/tests-english.js)
export function memoryStorage(quota = Infinity) {
  const items = new Map();
  return {
    items,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => {
      if (String(value).length > quota) throw new Error('QuotaExceededError');
      items.set(key, String(value));
    },
    removeItem: (key) => { items.delete(key); },
  };
}

// Verlauf über den Sprachwechsel (Neuladen): ablegen, wiederholen, nur zum selben Stand, Platz begrenzt, Titel der
// Beispiele in der neuen Sprache
export function historyCarryChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  const snap = (x, title = 'Mein Träger', exampleId = '') => JSON.stringify({ model: { title, loads: [{ x }] }, exampleId });
  const titleOf = (snapshot) => JSON.parse(snapshot).model.title;
  const KEY = 'test-history-tab';
  const [a, b, c, d] = [1, 2, 3, 4].map((x) => snap(x));

  // ablegen und wieder holen: dieselben Schritte, danach ist der Eintrag weg
  let storage = memoryStorage();
  same('Abgelegt', stashHistory(KEY, { undo: [a, b], redo: [d], current: c }, { storage }), true);
  same('Wiederhergestellt (↶ a, b; ↷ d)', takeHistory(KEY, c, { storage }), { undo: [a, b], redo: [d] });
  same('Eintrag nach dem Holen gelöscht', storage.getItem(KEY), null);
  same('Zweites Holen: nichts', takeHistory(KEY, c, { storage }), null);

  // anderer Stand nach dem Neuladen (z. B. ein anderer Tab hat gespeichert): nicht übernehmen, trotzdem löschen
  stashHistory(KEY, { undo: [a, b], redo: [], current: c }, { storage });
  same('Anderes System: nicht übernommen', takeHistory(KEY, d, { storage }), null);
  same('… und der Eintrag ist trotzdem weg', storage.getItem(KEY), null);
  // Vergleich der App (z. B. nach sanitizeModel): gleich trotz anderer Schreibweise
  stashHistory(KEY, { undo: [a], redo: [], current: c }, { storage });
  same('Vergleich der App entscheidet', takeHistory(KEY, `${c} `, { storage, same: (x, y) => x.trim() === y.trim() }), { undo: [a], redo: [] });
  stashHistory(KEY, { undo: [a], redo: [], current: c }, { storage });
  same('Vergleich wirft: nicht übernommen', takeHistory(KEY, c, { storage, same: () => { throw new Error('kaputt'); } }), null);

  // leerer Verlauf: nichts ablegen (und einen alten Eintrag entfernen)
  storage.setItem(KEY, 'alt');
  same('Leerer Verlauf: nichts abgelegt', stashHistory(KEY, { undo: [], redo: [], current: c }, { storage }), false);
  same('… alter Eintrag entfernt', storage.getItem(KEY), null);
  storage.setItem(KEY, '{"v":1,"current":');
  same('Kaputter Eintrag: nichts', takeHistory(KEY, c, { storage }), null);
  storage.setItem(KEY, JSON.stringify({ v: 2, current: c, undo: [a], redo: [] }));
  same('Unbekannte Fassung: nichts', takeHistory(KEY, c, { storage }), null);

  // Grenze der Schritte wie HISTORY_LIMIT der App: die nächsten bleiben
  stashHistory(KEY, { undo: [a, b, d], redo: [a, b, d], current: c }, { storage });
  same('Höchstens limit Schritte je Richtung (die nächsten)', takeHistory(KEY, c, { storage, limit: 2 }), { undo: [b, d], redo: [b, d] });

  // Platz: zu gross → die entferntesten Schritte fallen weg, abwechselnd aus der längeren Richtung
  const many = Array.from({ length: 10 }, (_, i) => snap(100 + i));
  const one = JSON.stringify(many[0]).length + 1;
  const base = JSON.stringify({ v: 1, current: c, undo: [], redo: [] }).length;
  stashHistory(KEY, { undo: many.slice(0, 6), redo: many.slice(6), current: c }, { storage, maxChars: base + 5 * one });
  same('Zu gross: die 5 nächsten Schritte bleiben (2 ↶, 3 ↷)', takeHistory(KEY, c, { storage }), { undo: many.slice(4, 6), redo: many.slice(7) });
  same('Nur der Stand passt nicht hinein: nichts abgelegt', stashHistory(KEY, { undo: [a], redo: [], current: c }, { storage, maxChars: 10 }), false);
  // voller Speicher: kein Fehler, nichts abgelegt
  storage = memoryStorage(50);
  same('Voller Speicher: kein Fehler, nichts abgelegt', [stashHistory(KEY, { undo: many, redo: [], current: c }, { storage }), storage.getItem(KEY)], [false, null]);
  // kein Speicher (gesperrt) bzw. Speicher wirft
  same('Ohne Speicher: ablegen geht nicht', stashHistory(KEY, { undo: [a], redo: [], current: c }, { storage: null }), false);
  same('Ohne Speicher: nichts zu holen', takeHistory(KEY, c, { storage: null }), null);
  const broken = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); }, removeItem() { throw new Error('gesperrt'); } };
  same('Speicher wirft: ablegen ohne Fehler', stashHistory(KEY, { undo: [a], redo: [], current: c }, { storage: broken }), false);
  same('Speicher wirft: holen ohne Fehler', takeHistory(KEY, c, { storage: broken }), null);

  // Titel eines Beispiels: reist als deutscher Schlüssel und kommt in der neuen Sprache zurück; ein eigener Titel und
  // ein Titel ohne Beispiel bleiben, wie sie sind
  storage = memoryStorage();
  const exampleTitle = (id) => (id === 'ex1' ? 'Einfeldträger mit Einzellast' : null);
  const dict = { 'Einfeldträger mit Einzellast': 'Simple beam with point load' };
  try {
    useLang('de');
    const deExample = snap(1, 'Einfeldträger mit Einzellast', 'ex1');
    const deOwn = snap(2, 'Eigener Titel', 'ex1');
    const deFree = snap(3, 'Einfeldträger mit Einzellast', '');
    stashHistory(KEY, { undo: [deExample, deOwn], redo: [deFree], current: deExample }, { storage, exampleTitle });
    useLang('en', dict);
    const enExample = snap(1, 'Simple beam with point load', 'ex1');
    const toEn = takeHistory(KEY, enExample, { storage, exampleTitle });
    same('DE → EN: Titel des Beispiels übersetzt, eigener und ohne Beispiel bleiben', toEn && [...toEn.undo, ...toEn.redo].map(titleOf), ['Simple beam with point load', 'Eigener Titel', 'Einfeldträger mit Einzellast']);
    stashHistory(KEY, { undo: [enExample], redo: [], current: snap(5, 'Simple beam with point load ', 'ex1') }, { storage, exampleTitle });
    useLang('de');
    const toDe = takeHistory(KEY, snap(5, 'Einfeldträger mit Einzellast', 'ex1'), { storage, exampleTitle });
    same('EN → DE: zurück auf Deutsch (auch mit Leerzeichen am Ende)', toDe && toDe.undo.map(titleOf), ['Einfeldträger mit Einzellast']);
  } finally {
    useLang('de');
  }
  return checks;
}

// Farbschema: baustatik-web-theme für alle Apps; alte Schlüssel werden übernommen, der eigene zuerst
export function themePickChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  checks.push({ ok: THEME_KEY === 'baustatik-web-theme' && LEGACY_THEME_KEYS.length === 4, text: `Ein Schlüssel für alle Apps (${THEME_KEY}), alte: ${LEGACY_THEME_KEYS.join(', ')}` });
  same('Gemeinsamer Schlüssel gesetzt', pickTheme(store({ [THEME_KEY]: 'dark', 'staticulator-theme': 'light' }), 'staticulator-theme'), { theme: 'dark', migrate: false });
  same('Nur der alte eigene Schlüssel: übernehmen', pickTheme(store({ 'staticulator-theme': 'light' }), 'staticulator-theme'), { theme: 'light', migrate: true });
  same('Eigener alter Schlüssel vor dem einer anderen App', pickTheme(store({ 'beamsmith-theme': 'dark', 'staticulator-theme': 'light' }), 'staticulator-theme'), { theme: 'light', migrate: true });
  same('Ungültiger Wert: nächster alter Schlüssel', pickTheme(store({ [THEME_KEY]: 'blau', 'fachwerker-theme': 'dark' })), { theme: 'dark', migrate: true });
  same('Nichts gespeichert: automatisch', pickTheme(store({})), { theme: 'auto', migrate: false });
  return checks;
}

// Kopfzeile: einzeilig klebt sie ganz, zweizeilig nur die Knopfzeile mit 8 px Rand oben
export function headerChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  same('Einzeilig (Knöpfe neben dem Namen, 4 px tiefer)', headerLayout({ brandTop: 8, brandHeight: 40, actionsTop: 12, height: 56 }), { wrapped: false, hide: 0, stuck: 56 });
  same('Zweizeilig: der Name rollt weg, 52 px kleben', headerLayout({ brandTop: 8, brandHeight: 44, actionsTop: 60, height: 104 }), { wrapped: true, hide: 52, stuck: 52 });
  same('Halbe Pixel: Höhe aufgerundet', headerLayout({ brandTop: 8, brandHeight: 44, actionsTop: 60.4, height: 104.6 }), { wrapped: true, hide: 52, stuck: 53 });
  same('Nicht klebend (Handy, Sprungleiste klebt): 0 px', headerLayout({ brandTop: 8, brandHeight: 44, actionsTop: 60, height: 104, sticky: false }), { wrapped: true, hide: 52, stuck: 0 });
  same('Ohne Namen (versteckt, Höhe 0): nicht zweizeilig', headerLayout({ brandTop: 8, brandHeight: 0, actionsTop: 8, height: 50 }), { wrapped: false, hide: 0, stuck: 50 });
  checks.push({ ok: STUCK_MARGIN === 8, text: 'Rand über der klebenden Knopfzeile: 8 px' });
  return checks;
}

// Menü „☰“ (nur im Browser, tests.html): Tippen daneben schliesst es, ohne dort etwas auszulösen (G-1); Esc schliesst
// es auch mit dem Fokus ausserhalb (G-9)
export function headerMenuChecks() {
  if (typeof document === 'undefined' || typeof PointerEvent === 'undefined') return [];
  const checks = [];
  const ok = (text, cond) => checks.push({ ok: Boolean(cond), text });
  const host = document.createElement('div');
  host.innerHTML = '<header><nav class="actions"><button type="button" class="hdr-menu-button" aria-expanded="false">☰ Menü</button>'
    + '<button type="button" class="hdr-menu-item">Neu</button></nav></header><button type="button" class="beside">daneben</button>';
  document.body.append(host);
  try {
    const bar = host.querySelector('header');
    const button = bar.querySelector('.hdr-menu-button');
    const item = bar.querySelector('.hdr-menu-item');
    const beside = host.querySelector('.beside');
    initMenu(bar);
    let hits = 0;
    beside.addEventListener('click', () => { hits += 1; });
    const open = () => bar.querySelector('.actions').classList.contains('hdr-menu-open');
    const pointer = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true }));
    // gibt zurück, ob der Fokus (mousedown) verhindert wurde
    const tap = (el) => {
      pointer(el, 'pointerdown');
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      el.dispatchEvent(down);
      pointer(el, 'pointerup');
      el.click();
      return down.defaultPrevented;
    };
    button.click();
    ok('☰ öffnet das Menü', open() && button.getAttribute('aria-expanded') === 'true');
    const noFocus = tap(beside);
    ok('Tippen daneben schliesst es …', !open() && button.getAttribute('aria-expanded') === 'false');
    ok('… und löst dort nichts aus, weder Klick noch Fokus (der Kopf ist niedriger, unter dem Finger läge ein anderer Knopf)', hits === 0 && noFocus);
    const noFocus2 = tap(beside);
    ok('Der nächste Tipp wirkt wieder', hits === 1 && !noFocus2);
    button.click();
    pointer(beside, 'pointerdown');
    pointer(beside, 'pointercancel');
    beside.click();
    ok('Tipp abgebrochen (Blättern): der nächste Klick, auch per Tastatur, wirkt', !open() && hits === 2);
    button.click();
    tap(item);
    ok('Ein Eintrag im Menü wirkt und schliesst es', !open());
    button.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('Esc schliesst es auch, wenn der Fokus nicht im Menü liegt', !open());
    button.click();
    item.focus();
    item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ok('Esc im Menü: zu, Fokus zurück auf ☰', !open() && document.activeElement === button);
    // Kopf inzwischen breit (☰ ausgeblendet, Knöpfe in der Zeile): der Tipp daneben wirkt, statt still verschluckt
    button.click();
    button.style.display = 'none';
    const before = hits;
    const noFocus3 = tap(beside);
    button.style.display = '';
    ok('☰ ausgeblendet (Kopf breit geworden): Tipp daneben schliesst und wirkt', !open() && hits === before + 1 && !noFocus3);
  } finally {
    host.remove();
  }
  // Unterzeile mit „…“ gekürzt: Tooltip mit dem ganzen Text, sonst keiner (G-4)
  const head = document.createElement('div');
  head.innerHTML = '<header><div class="brand"><p style="width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Träger auf zwei Lagern · Lagerkräfte mit Lösungsweg</p></div></header>';
  document.body.append(head);
  try {
    const sub = head.querySelector('p');
    initSubtitleTip(head.querySelector('header'));
    sub.dispatchEvent(new PointerEvent('pointerenter'));
    const cut = sub.title;
    sub.style.width = 'auto';
    sub.style.display = 'inline-block';
    sub.dispatchEvent(new PointerEvent('pointerenter'));
    ok('Gekürzte Unterzeile: ganzer Text als Tooltip, ungekürzt keiner', cut === 'Träger auf zwei Lagern · Lagerkräfte mit Lösungsweg' && !sub.hasAttribute('title'));
  } finally {
    head.remove();
  }
  return checks;
}

// Schrift-Zoom und Fensterhöhe: CSS zoom rechnet vh mit, darum --ui-zoom für app.css; die klebende Eingabespalte ist
// um --inputs-drop kürzer, solange sie tiefer steht als beim Kleben (oben auf der Seite), damit sie bei jedem Zoom und
// jeder Stelle der Seite genau bis 12 px über den Fensterrand reicht
export function zoomHeightChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  // <html> ohne Browser: style mit zoom und setProperty
  const root = { style: { zoom: '', vars: {}, setProperty(name, value) { this.vars[name] = value; } } };
  setZoomStyle(root, 0.9);
  same('90 %: zoom und --ui-zoom', [root.style.zoom, root.style.vars['--ui-zoom']], ['0.9', '0.9']);
  setZoomStyle(root, 1.3);
  same('130 %: zoom und --ui-zoom', [root.style.zoom, root.style.vars['--ui-zoom']], ['1.3', '1.3']);
  setZoomStyle(root, 1);
  same('100 %: kein zoom, --ui-zoom 1', [root.style.zoom, root.style.vars['--ui-zoom']], ['', '1']);
  // Spalte klebt bei top 64 px; zweizeilig steht sie oben auf der Seite 62 px tiefer (Namenszeile und Rand)
  same('100 %, oben auf der Seite: 62 px kürzer', inputsDrop({ top: 126, height: 812, offsetHeight: 812, stickyTop: 64 }), 62);
  same('100 %, 40 px geblättert: noch 22 px', inputsDrop({ top: 86, height: 812, offsetHeight: 812, stickyTop: 64 }), 22);
  same('100 %, klebt: 0 (sonst bliebe unten eine Lücke)', inputsDrop({ top: 64, height: 812, offsetHeight: 812, stickyTop: 64 }), 0);
  same('90 %: Bildschirm-Pixel in Pixel der Seite umgerechnet', inputsDrop({ top: 113.4, height: 730.8, offsetHeight: 812, stickyTop: 64 }), 62);
  same('130 %: ebenso', inputsDrop({ top: 163.8, height: 910, offsetHeight: 700, stickyTop: 64 }), 62);
  same('130 %, klebt: 0', inputsDrop({ top: 83.2, height: 910, offsetHeight: 700, stickyTop: 64 }), 0);
  same('Seitenende schiebt die Spalte hoch: 0, nicht negativ', inputsDrop({ top: -200, height: 812, offsetHeight: 812, stickyTop: 64 }), 0);
  same('Schmal (Spalte rollt mit der Seite): 0', inputsDrop({ top: 400, height: 812, offsetHeight: 812, stickyTop: 64, sticky: false }), 0);
  same('Ausgeblendet (Höhe 0): ohne Umrechnung', inputsDrop({ top: 70, height: 0, offsetHeight: 0, stickyTop: 64 }), 6);
  return checks;
}

// Schrift-Zoom (nur im Browser): Das Einrichten ruft den Zuhörer der App nicht, erst eine Änderung (L-14); danach
// steht der Zoom wieder wie vorher
export function zoomListenerChecks() {
  if (typeof document === 'undefined') return [];
  const checks = [];
  const before = readZoom();
  const box = document.createElement('span');
  document.body.append(box);
  const calls = [];
  try {
    initZoom(box, (z) => calls.push(z));
    checks.push({ ok: calls.length === 0, text: `Einrichten ruft den Zuhörer nicht (sonst baut die App beim Start doppelt auf): ${calls.length} Aufrufe` });
    box.querySelector('[data-zoom="0"]').click();
    box.querySelector('[data-zoom="1"]').click();
    checks.push({ ok: calls.length === 2 && calls[0] === 1 && calls[1] > 1, text: `100 %, dann A+: zwei Aufrufe (${calls.join(', ')})` });
  } finally {
    applyZoom(before);
    box.remove();
  }
  return checks;
}

// Neue Version: die Seite kennt ihre Version aus ?v= ihrer Adresse, sw.js meldet seine
export function versionChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: ${show(got)}${got === want ? '' : ` statt ${show(want)}`}` });
  same('Version aus der Adresse', versionFrom('https://oroxzy.github.io/staticulator/shared/sw-update.js?v=202612051658'), '202612051658');
  same('Version als zweiter Parameter', versionFrom('/shared/sw-update.js?x=1&v=abc'), 'abc');
  same('Lokal ohne ?v=: keine', versionFrom('http://localhost:8851/shared/sw-update.js'), '');
  same('Andere Version: melden', isNewVersion('202612051658', '202612061200'), true);
  same('Seite neuer als der Worker (gleich nach dem Update): still', isNewVersion('202612061200', '202612051658'), false);
  same('Gleiche Version: still', isNewVersion('202612051658', '202612051658'), false);
  same('Seite ohne Version (lokal): still', isNewVersion('', '202612061200'), false);
  same('Keine Antwort: still', isNewVersion('202612051658', undefined), false);
  checks.push({ ok: show(SW_HOSTS) === show(['oroxzy.github.io']), text: 'Offline-Speicher nur auf der Website, nicht lokal' });
  return checks;
}

export function shellGroups() {
  return [
    { title: 'Sprache: Adresse, Speicher, alte Schlüssel, Umschalten ohne Speicher', source: 'shared/i18n.js (pickLang, langReloadUrl)', checks: langPickChecks() },
    { title: 'Sprachwechsel: Verlauf für ↶/↷ bleibt', source: 'shared/i18n.js (stashHistory, takeHistory)', checks: historyCarryChecks() },
    { title: 'Farbschema: ein Schlüssel für alle Apps', source: 'shared/ui-prefs.js (pickTheme)', checks: themePickChecks() },
    { title: 'Kopfzeile: was beim Blättern klebt', source: 'shared/header.js (headerLayout)', checks: headerChecks() },
    ...(typeof document === 'undefined' ? [] : [{ title: 'Kopfmenü ☰: Tippen daneben, Esc; gekürzte Unterzeile', source: 'shared/header.js (initMenu, initSubtitleTip)', checks: headerMenuChecks() }]),
    ...(typeof document === 'undefined' ? [] : [{ title: 'Schrift-Zoom: Zuhörer erst bei einer Änderung', source: 'shared/ui-prefs.js (initZoom)', checks: zoomListenerChecks() }]),
    { title: 'Schrift-Zoom: Eingabespalte reicht bis an den Fensterrand', source: 'shared/ui-prefs.js (setZoomStyle, inputsDrop), shared/app.css', checks: zoomHeightChecks() },
    { title: 'Offline-Speicher: neue Version melden', source: 'shared/sw-update.js, sw.js', checks: versionChecks() },
  ];
}
