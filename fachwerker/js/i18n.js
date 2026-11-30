// Sprache von Fachwerker Web: Deutsch oder Englisch.
// Jeder Text steht an seiner Stelle zweisprachig: L('Knoten', 'Node'). Oberflächentexte in index.html tragen
// data-l10n="schlüssel" (Text), data-l10n-title, data-l10n-aria, data-l10n-placeholder; die Tabelle dazu
// (UI_TEXTS in app.js) gibt je Schlüssel [de, en]. Ohne Browser (Node-Tests) gilt Deutsch, setLanguage() schaltet um.
export const LANGUAGE_KEY = 'fachwerker-web-language';

const listeners = new Set();
let choice = ''; // '' = Sprache des Browsers
let current = 'de';

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function systemLanguage() {
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  if (!nav) return 'de';
  return /^de\b/i.test(nav) ? 'de' : 'en';
}

function resolve() {
  return choice === 'de' || choice === 'en' ? choice : systemLanguage();
}

// Beim Laden: gespeicherte Wahl übernehmen
(function init() {
  const store = storage();
  const saved = store ? store.getItem(LANGUAGE_KEY) : null;
  choice = saved === 'de' || saved === 'en' ? saved : '';
  current = typeof navigator === 'undefined' && !choice ? 'de' : resolve();
})();

export const lang = () => current;
export const languageChoice = () => choice;
export const isEnglish = () => current === 'en';

// Text in der aktuellen Sprache
export function L(de, en) {
  return current === 'en' && en !== undefined ? en : de;
}

// code: 'de' | 'en' | '' (System). Ruft die Zuhörer auf, wenn sich die Sprache ändert.
export function setLanguage(code, { store = true } = {}) {
  choice = code === 'de' || code === 'en' ? code : '';
  const before = current;
  current = typeof navigator === 'undefined' && !choice ? 'de' : resolve();
  const s = store ? storage() : null;
  if (s) {
    try {
      if (choice) s.setItem(LANGUAGE_KEY, choice);
      else s.removeItem(LANGUAGE_KEY);
    } catch {
      // ohne Speicher: nur für diese Sitzung
    }
  }
  if (typeof document !== 'undefined') document.documentElement.setAttribute('lang', current);
  if (before !== current) for (const fn of listeners) fn(current);
  return current;
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Alle [data-l10n…] unter root aus der Tabelle { key: [de, en] } füllen
export function applyTexts(root, table) {
  const pick = (key) => {
    const entry = table[key];
    if (!entry) return null;
    return current === 'en' ? entry[1] : entry[0];
  };
  for (const el of root.querySelectorAll('[data-l10n]')) {
    const text = pick(el.getAttribute('data-l10n'));
    if (text !== null) el.textContent = text;
  }
  for (const [attr, target] of [['data-l10n-title', 'title'], ['data-l10n-aria', 'aria-label'], ['data-l10n-placeholder', 'placeholder']]) {
    for (const el of root.querySelectorAll(`[${attr}]`)) {
      const text = pick(el.getAttribute(attr));
      if (text !== null) el.setAttribute(target, text);
    }
  }
}
