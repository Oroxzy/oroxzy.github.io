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
// (baustatik-web-lang, gemeinsam für beide Apps wie der Schrift-Zoom), sonst die erste von de/en in den
// Browsersprachen, sonst Deutsch. Ein kleines Skript im <head> von index.html wählt gleich und verbirgt die Seite
// bei Englisch, bis die Texte übersetzt sind (html.i18n-wait). Umschalten lädt die Seite neu: Das System bleibt,
// weil die Apps es ohnehin im Browser speichern.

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

function load() {
  try {
    return localStorage.getItem(LANG_KEY);
  } catch {
    return null;
  }
}

function save(code) {
  try {
    localStorage.setItem(LANG_KEY, code);
  } catch {
    // privates Fenster o. Ä.: dann eben nur für diese Sitzung
  }
}

export function browserLang(list = typeof navigator === 'undefined' ? [] : navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']) {
  for (const entry of list) {
    const code = String(entry).slice(0, 2).toLowerCase();
    if (LANGS.includes(code)) return code;
  }
  return 'de';
}

// ?lang= in der Adresse gilt (und wird gespeichert), danach die gespeicherte Wahl, sonst der Browser
export function chooseLang() {
  if (typeof location !== 'undefined') {
    const asked = new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(asked)) {
      save(asked);
      // aus der Adresse nehmen, damit ein späteres Umschalten nicht wieder überschrieben wird
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* egal */ }
      return asked;
    }
  }
  const stored = load();
  return LANGS.includes(stored) ? stored : browserLang();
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

export function initLangSwitch(container) {
  if (!container) return;
  container.classList.add('lang-switch');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', 'Sprache / Language');
  container.innerHTML = LANGS.map((code) => `<button type="button" data-lang="${code}" lang="${code}" title="${LANG_NAMES[code]}" aria-pressed="${code === current}"${code === current ? ' class="on"' : ''}>${code.toUpperCase()}</button>`).join('');
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-lang]');
    if (!button || button.dataset.lang === current) return;
    save(button.dataset.lang);
    location.reload();
  });
}
