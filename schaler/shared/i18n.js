// Sprache der Oberfläche (Deutsch / Englisch), gleich in StatiCulator Web und BeamSmith Web.
//
// Grundsatz wie gettext: Der deutsche Text bleibt im Code und ist zugleich der Schlüssel. Umhüllt wird dort, wo
// der Text entsteht:
//   tr`Lager ${name} liegt nicht auf dem Träger.`   Vorlage mit Werten, Schlüssel „Lager ${0} liegt nicht auf dem Träger.“
//   t('Nachweis')                                     fester Text oder ein Text aus einer Variablen (z. B. Schritt-Titel)
//   t_('Übersicht')                                   markiert einen festen Text für tools/i18n-check.mjs, übersetzt
//                                                     aber nicht – für Tabellen, die erst bei der Ausgabe t() bekommen
// Auf Deutsch geben tr und t genau den Text der Vorlage zurück. Darum bleiben Fingerabdrücke und die Logik, die an
// deutschen Texten hängt (Schritt-Titel, explain.js), gleich: übersetzt wird erst bei der Ausgabe.
// Einen Text ohne Eintrag lassen t und tr stehen, wie er ist (Absicht, kein Fehler): Apps mit eigener Übersetzung
// (TrigoBro, Fachwerker) geben gemeinsamen Bausteinen ihre Texte schon übersetzt mit, z. B. Schritt-Titel an step(),
// Gruppentitel und flipText an shared/self-check.js. In der Entwicklung listet missingTexts() solche Texte mit auf.
// Englisch steht in zwei Wörterbüchern, die nur bei Englisch geladen werden: shared/i18n-en.js (gemeinsame Module
// und Texte, die beide Apps haben) und js/i18n-en.js (Texte nur dieser App). Platzhalter ${0}, ${1} … stehen für die
// Werte der Vorlage und dürfen im Englischen umgestellt werden. tools/i18n-check.mjs prüft, dass jeder umhüllte Text
// (auch in index.html) einen Eintrag hat und jeder Eintrag am richtigen Ort steht.
//
// Feste Texte der Seite (index.html) übersetzt translatePage(): Textknoten, die Attribute title, placeholder,
// aria-label und alt, ganze Elemente mit data-t (Text mit <sub>, <b> …) als ein Schlüssel; Elemente mit
// translate="no" (Name der App, © …) bleiben, wie sie sind.
//
// Welche Sprache? ?lang=en bzw. ?lang=de in der Adresse (wird gespeichert), sonst die gespeicherte Wahl
// (baustatik-web-lang, gemeinsam für alle Apps wie der Schrift-Zoom), sonst einmalig ein alter Schlüssel von
// TrigoBro oder Fachwerker (LEGACY_LANG_KEYS), sonst die erste von de/en in den Browsersprachen, sonst Deutsch.
// Ein kleines Skript im <head> von index.html wählt gleich und verbirgt die Seite bei Englisch, bis die Texte
// übersetzt sind (html.i18n-wait). Umschalten lädt die Seite neu (oder ohne Neuladen, siehe initLangSwitch): Das
// System bleibt, weil die Apps es ohnehin im Browser speichern – ohne Speicher reist es in der Adresse mit. Den
// Verlauf für ↶/↷ legen die Apps vorher im Sitzungsspeicher des Tabs ab (stashHistory, takeHistory).

export const LANG_KEY = 'baustatik-web-lang';
export const LANGS = ['de', 'en'];
const LANG_NAMES = { de: 'Deutsch', en: 'English' };

let current = 'de';
let table = null; // Englisch: deutscher Text → englischer Text
let patterns = null; // Einträge mit Platzhaltern für t() (erst beim ersten Bedarf gebaut)
const missing = new Set();

export const lang = () => current;
export const isEnglish = () => current === 'en';
// Gebietsschema für Datum und Zeit (Zahlen schreiben beide Sprachen mit Punkt, siehe format.js)
export const locale = () => (current === 'en' ? 'en-GB' : 'de-CH');

// Braucht ein Text eine Übersetzung? Reine Zahlen, Einheiten (kN, kNm, N/mm²), Namen wie IPE und Zeichen nicht:
// erst ab einem Buchstaben mit zwei Kleinbuchstaben dahinter („Neu“, nicht „kNm“)
export const needsText = (text) => /[A-Za-zÄÖÜäöüß][a-zäöüß]{2}/.test(String(text));

// Sprache und Wörterbücher setzen, z. B. in den Tests: useLang('en', shared, app) … useLang('de')
export function useLang(code, ...dicts) {
  current = code === 'en' ? 'en' : 'de';
  table = null;
  patterns = null;
  if (current === 'en') {
    table = Object.create(null);
    for (const dict of dicts) Object.assign(table, (dict && dict.default) || dict || {});
  }
  missing.clear();
}

// Texte ohne Eintrag seit dem letzten useLang (Entwicklung und Tests)
export const missingTexts = () => [...missing];

function lookup(key, patternsToo = false) {
  const hit = table && table[key];
  if (typeof hit === 'string') return hit;
  const filled = patternsToo ? matchPattern(key) : null;
  if (filled !== null) return filled;
  if (needsText(key)) missing.add(key);
  return null;
}

const fill = (template, values) => template.replace(/\$\{(\d+)\}/g, (all, i) => (Number(i) < values.length ? String(values[Number(i)]) : all));
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Ein deutscher Text, der aus einer Vorlage mit Werten entstand (markiert mit t_`Gewählt: ${name}`), passt auf den
// Eintrag „Gewählt: ${0}“: Werte herauslesen und ins Englische einsetzen
function matchPattern(text) {
  if (!table) return null;
  if (!patterns) {
    patterns = [];
    for (const [key, value] of Object.entries(table)) {
      if (!key.includes('${')) continue;
      const parts = key.split(/\$\{(\d+)\}/);
      const literals = parts.filter((part, i) => i % 2 === 0);
      const order = parts.filter((part, i) => i % 2 === 1).map(Number);
      patterns.push({ prefix: literals[0], re: new RegExp(`^${literals.map(escapeRe).join('([\\s\\S]*?)')}$`), order, value });
    }
  }
  for (const p of patterns) {
    if (!text.startsWith(p.prefix)) continue;
    const m = p.re.exec(text);
    if (!m) continue;
    const values = [];
    p.order.forEach((index, k) => { values[index] = m[k + 1]; });
    return fill(p.value, values);
  }
  return null;
}

// Fester Text oder ein Text aus einer Variablen – auch ein deutscher Text, der mit t_`…` aus einer Vorlage entstand
export function t(text) {
  if (current === 'de' || text === null || text === undefined) return text;
  const key = String(text);
  const hit = lookup(key, true);
  return hit === null ? key : hit;
}

// Nur Markierung für tools/i18n-check.mjs, übersetzt nicht: t_('Übersicht') bzw. t_`Gewählt: ${name}` ergibt den
// deutschen Text. Für Texte, die erst später mit t() ausgegeben werden – Tabellen auf Modulebene (die entstehen beim
// Laden, noch vor der Wahl der Sprache) und Texte, an denen Logik hängt (Schritt-Titel, Nachweiszeilen).
export function t_(strings, ...values) {
  if (!Array.isArray(strings) || !strings.raw) return strings;
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += String(values[i]) + strings[i + 1];
  return out;
}

// Vorlage mit Werten: tr`Feld ${n} von ${m}` – Schlüssel „Feld ${0} von ${1}“
export function tr(strings, ...values) {
  if (current === 'de') {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += String(values[i]) + strings[i + 1];
    return out;
  }
  let key = strings[0];
  for (let i = 1; i < strings.length; i++) key += `\${${i - 1}}${strings[i]}`;
  const template = lookup(key);
  return fill(template === null ? key : template, values);
}

// ---------- Welche Sprache? ----------

function loadKey(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// true, wenn die Wahl wirklich gespeichert ist (zurückgelesen)
function save(code) {
  try {
    localStorage.setItem(LANG_KEY, code);
    return localStorage.getItem(LANG_KEY) === code;
  } catch {
    // privates Fenster, gesperrter Speicher: dann eben nur für diese Sitzung
    return false;
  }
}

// Frühere eigene Schlüssel von TrigoBro Web und Fachwerker Web (Werte de/en; „system“ = Browser, zählt nicht).
// Fehlt der gemeinsame Schlüssel, gilt einmalig der erste, der eine Sprache enthält, und wird übernommen.
export const LEGACY_LANG_KEYS = ['trigobro-web-language', 'fachwerker-web-language'];

// Welche Sprache? asked: ?lang= aus der Adresse, get(key): liest den Speicher, browser: Sprache des Browsers.
// Liefert { code, from } mit from = 'url' | 'stored' | 'legacy' | 'browser' (rein, für die Tests)
export function pickLang({ asked = null, get = () => null, browser = 'de' } = {}) {
  if (LANGS.includes(asked)) return { code: asked, from: 'url' };
  const stored = get(LANG_KEY);
  if (LANGS.includes(stored)) return { code: stored, from: 'stored' };
  for (const key of LEGACY_LANG_KEYS) {
    const value = get(key);
    if (LANGS.includes(value)) return { code: value, from: 'legacy' };
  }
  return { code: LANGS.includes(browser) ? browser : 'de', from: 'browser' };
}

export function browserLang(list = typeof navigator === 'undefined' ? [] : navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']) {
  for (const entry of list) {
    const code = String(entry).slice(0, 2).toLowerCase();
    if (LANGS.includes(code)) return code;
  }
  return 'de';
}

// ?lang= in der Adresse gilt (und wird gespeichert), danach die gespeicherte Wahl, dann einmalig ein alter Schlüssel
// (TrigoBro, Fachwerker), sonst der Browser
export function chooseLang() {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang');
  const { code, from } = pickLang({ asked, get: loadKey, browser: browserLang() });
  if (from === 'url') {
    save(code);
    // aus der Adresse nehmen, damit ein späteres Umschalten nicht wieder überschrieben wird
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* egal */ }
  } else if (from === 'legacy') {
    save(code);
  }
  return code;
}

// Beim Start der App, vor dem ersten Zeichnen: loadEnglish() liefert die Wörterbücher (dynamisches import(), damit
// Deutsch nichts zusätzlich lädt). Ohne Wörterbuch (offline und nicht im Speicher) bleibt es Deutsch.
export async function initI18n(loadEnglish) {
  const code = chooseLang();
  if (code === 'en') {
    try {
      useLang('en', ...(await loadEnglish()));
    } catch (error) {
      useLang('de');
    }
  } else {
    useLang('de');
  }
  if (typeof document !== 'undefined') {
    translatePage();
    document.documentElement.classList.remove('i18n-wait');
    // Entwicklung: fehlende Einträge in der Konsole abrufbar
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.i18nMissing = missingTexts;
  }
  return current;
}

// ---------- Feste Texte der Seite ----------

const ATTRIBUTES = ['title', 'placeholder', 'aria-label', 'alt'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'svg']);
export const normalize = (text) => String(text).replace(/\s+/g, ' ').trim();

// Element samt Inhalt übersetzen (Textknoten, Attribute, data-t als Ganzes)
export function translateTree(node) {
  if (current === 'de' || !node) return;
  if (node.nodeType === 3) {
    const raw = node.nodeValue;
    const key = normalize(raw);
    if (!key || !needsText(key)) return;
    const out = t(key);
    if (out !== key) node.nodeValue = `${/^\s/.test(raw) ? ' ' : ''}${out}${/\s$/.test(raw) ? ' ' : ''}`;
    return;
  }
  if (node.nodeType !== 1 || SKIP.has(node.tagName) || node.getAttribute('translate') === 'no') return;
  for (const name of ATTRIBUTES) {
    const value = node.getAttribute(name);
    if (value && needsText(value)) node.setAttribute(name, t(normalize(value)));
  }
  if (node.hasAttribute('data-t')) {
    const key = normalize(node.innerHTML);
    const out = t(key);
    if (out !== key) node.innerHTML = out;
    return;
  }
  for (const child of [...node.childNodes]) translateTree(child);
}

export function translatePage() {
  if (current === 'de' || typeof document === 'undefined') return;
  document.documentElement.lang = current;
  document.title = t(normalize(document.title));
  const description = document.querySelector('meta[name="description"]');
  if (description) description.setAttribute('content', t(normalize(description.getAttribute('content'))));
  translateTree(document.body);
}

// ---------- Umschalter DE | EN in der Kopfzeile ----------
// Gleich in allen Apps: zwei Knöpfe „DE | EN“ (keine Auswahlliste, kein „System“) in einem Platzhalter, z. B.
// <span id="langControl" class="hdr-menu-item"></span>. Gespeichert unter baustatik-web-lang.
//   initLangSwitch(el)                          Seite neu laden (BeamSmith, StatiCulator): Das System bleibt, weil
//                                               die App es im Browser speichert
//   initLangSwitch(el, { link: () => '#m=…' })  dazu: Speichert der Browser nichts, geht es mit ?lang=en und dem
//                                               System in der Adresse neu los, damit die Arbeit nicht verloren geht
//   initLangSwitch(el, { beforeReload: () => … })  dazu: kurz vor dem Neuladen, z. B. den Verlauf für ↶/↷ ablegen
//                                               (stashHistory); ein Fehler darin hält den Wechsel nicht auf
//   initLangSwitch(el, { onChange: (code) => … })  ohne Neuladen (TrigoBro, Fachwerker): die App setzt die Texte
//                                               selbst neu; setLangButtons(el, code) zeigt die Wahl

export function setLangButtons(container, code) {
  if (!container) return;
  container.querySelectorAll('button[data-lang]').forEach((button) => {
    const on = button.dataset.lang === code;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  });
}

// Adresse für den Neustart in einer anderen Sprache ohne Speicher: ?lang=xx (sonstige Parameter bleiben) und das
// System als #m=… (link), sonst der bisherige Teil nach #
export function langReloadUrl(href, code, hash = '') {
  const url = new URL(href);
  url.searchParams.set('lang', code);
  url.hash = hash ? hash.replace(/^#?/, '#') : url.hash;
  return url.pathname + url.search + url.hash;
}

export function initLangSwitch(container, { onChange = null, link = null, beforeReload = null } = {}) {
  if (!container) return;
  container.classList.add('lang-switch');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', 'Sprache / Language');
  container.innerHTML = LANGS.map((code) => `<button type="button" data-lang="${code}" lang="${code}" title="${LANG_NAMES[code]}" aria-pressed="${code === current}"${code === current ? ' class="on"' : ''}>${code.toUpperCase()}</button>`).join('');
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-lang]');
    const code = button && button.dataset.lang;
    if (!code || code === current) return;
    const saved = save(code);
    if (onChange) {
      setLangButtons(container, code);
      onChange(code, saved);
      return;
    }
    if (beforeReload) {
      try {
        beforeReload(code);
      } catch {
        // z. B. Verlauf nicht abgelegt: umgeschaltet wird trotzdem
      }
    }
    if (saved) location.reload();
    else location.assign(langReloadUrl(location.href, code, link ? link() : ''));
  });
}

// ---------- Rückgängig über den Sprachwechsel ----------
// BeamSmith und StatiCulator laden beim Umschalten die Seite neu. Damit ↶/↷ danach dieselben Schritte haben, legt
// die App ihren Verlauf vorher im Sitzungsspeicher des Tabs ab (beforeReload → stashHistory) und holt ihn beim Start
// zurück (takeHistory). Übernommen wird er nur, wenn das System nach dem Neuladen dem abgelegten Stand entspricht
// (same); sonst gehört er zu etwas anderem, z. B. hat ein anderer Tab inzwischen gespeichert. Der Eintrag wird beim
// Holen in jedem Fall gelöscht. Höchstens maxChars Zeichen (HISTORY_STASH_CHARS): Ist der Verlauf grösser, fallen
// die vom aktuellen Stand am weitesten entfernten Schritte weg. Ohne Platz oder ohne Speicher geht der Verlauf
// verloren, sonst ändert sich nichts.
// Ein Stand ist der Text der App (JSON mit model.title und exampleId, js/app.js modelSnapshot). Steht darin der Titel
// eines Beispiels unverändert (exampleTitle(id) liefert den deutschen Titel, null für kein Beispiel), reist er als
// deutscher Schlüssel mit und kommt in der neuen Sprache zurück – wie der Titel des Systems selbst beim Start.
export const HISTORY_STASH_CHARS = 1000000;

function sessionStore() {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    // gesperrter Speicher
    return null;
  }
}

const isText = (value) => typeof value === 'string';

// Titel eines Beispiels im Stand: toKey = true von der Sprache der Seite zum deutschen Schlüssel, sonst zurück
function exampleTitleIn(snapshot, exampleTitle, toKey) {
  if (!exampleTitle) return snapshot;
  try {
    const data = JSON.parse(snapshot);
    const key = data && data.model && data.exampleId ? exampleTitle(data.exampleId) : null;
    if (!isText(key) || !isText(data.model.title)) return snapshot;
    const from = toKey ? t(key) : key;
    const to = toKey ? key : t(key);
    if (from === to || data.model.title.trim() !== from) return snapshot;
    data.model.title = to;
    return JSON.stringify(data);
  } catch {
    return snapshot;
  }
}

// Verlauf { undo, redo, current } (älteste Schritte vorn) unter key ablegen; true, wenn er im Speicher steht
export function stashHistory(key, { undo = [], redo = [], current = null } = {}, { storage = sessionStore(), maxChars = HISTORY_STASH_CHARS, exampleTitle = null } = {}) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    if (!isText(current) || !(undo.length || redo.length)) return false;
    const neutral = (snapshot) => exampleTitleIn(snapshot, exampleTitle, true);
    const back = undo.filter(isText).map(neutral);
    const ahead = redo.filter(isText).map(neutral);
    const data = { v: 1, current: neutral(current), undo: back, redo: ahead };
    // Grösse wie im Speicher (JSON mit Escapes), je Stand mit Komma
    const size = (snapshot) => JSON.stringify(snapshot).length + 1;
    let total = JSON.stringify({ ...data, undo: [], redo: [] }).length + [...back, ...ahead].reduce((sum, snapshot) => sum + size(snapshot), 0);
    // zu gross: vorn weg, was am weitesten weg liegt (ältester ↶-Schritt bzw. letzter ↷-Schritt)
    while (total > maxChars && (back.length || ahead.length)) total -= size((back.length >= ahead.length ? back : ahead).shift());
    if (total > maxChars || !(back.length || ahead.length)) return false;
    storage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    // voller oder gesperrter Speicher: ohne Verlauf weiter
    try { storage.removeItem(key); } catch { /* egal */ }
    return false;
  }
}

// Abgelegten Verlauf holen und löschen: { undo, redo } (je höchstens limit Schritte, die nächsten bleiben) oder null,
// wenn nichts da ist oder er nicht zu current passt (same(abgelegter Stand, current))
export function takeHistory(key, current, { storage = sessionStore(), same = (a, b) => a === b, exampleTitle = null, limit = Infinity } = {}) {
  if (!storage) return null;
  let raw = null;
  try {
    raw = storage.getItem(key);
    if (raw !== null) storage.removeItem(key);
  } catch {
    return null;
  }
  try {
    const data = JSON.parse(raw || 'null');
    if (!data || data.v !== 1 || !isText(data.current) || !Array.isArray(data.undo) || !Array.isArray(data.redo)) return null;
    const local = (snapshot) => exampleTitleIn(snapshot, exampleTitle, false);
    if (!same(local(data.current), current)) return null;
    const keep = (list) => {
      const texts = list.filter(isText);
      return texts.slice(Math.max(0, texts.length - limit)).map(local);
    };
    return { undo: keep(data.undo), redo: keep(data.redo) };
  } catch {
    return null;
  }
}
