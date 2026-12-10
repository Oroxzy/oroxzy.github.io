// Sprache von Grundbauer Web: Deutsch oder Englisch.
// Jeder Text steht an seiner Stelle zweisprachig: L('Knoten', 'Node'). Oberflächentexte in index.html tragen
// data-l10n="schlüssel" (Text), data-l10n-title, data-l10n-aria, data-l10n-placeholder, data-l10n-alt; die Tabelle dazu
// (UI_TEXTS in app.js) gibt je Schlüssel [de, en]. Ohne Browser (Node-Tests) gilt Deutsch, setLanguage() schaltet um.
//
// Welche Sprache gilt, entscheidet beim Laden dasselbe wie in allen Apps (shared/i18n.js chooseLang): ?lang=de|en in
// der Adresse, sonst die gemeinsame Wahl baustatik-web-lang, sonst einmalig der alte Schlüssel grundbauer-web-language
// (dann der von TrigoBro oder Fachwerker), sonst die erste von de/en in den Browsersprachen, sonst Deutsch.
// Gewechselt wird mit den Knöpfen DE | EN (shared initLangSwitch) ohne Neuladen: Die Arbeit samt Rückgängig bleibt.
// Die gemeinsamen Module (shared/) folgen über js/shared-lang.js (wie Fachwerker).
import { LANG_KEY, LANGS, chooseLang } from '../shared/i18n.js';

export const LANGUAGE_KEY = LANG_KEY;
// früherer eigener Schlüssel (de, en oder fehlt = Browser); wird einmal unter LANGUAGE_KEY übernommen
export const OLD_LANGUAGE_KEY = 'grundbauer-web-language';

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

// Alte Wahl von Grundbauer übernehmen, wenn der gemeinsame Schlüssel noch nichts Gültiges hat. get/set lesen und
// schreiben den Speicher; liefert die übernommene Sprache oder '' (rein, für die Tests)
export function adoptOldLanguage(get, set) {
  if (LANGS.includes(get(LANGUAGE_KEY))) return '';
  const old = get(OLD_LANGUAGE_KEY);
  if (!LANGS.includes(old)) return '';
  set(LANGUAGE_KEY, old);
  return old;
}

function startLanguage() {
  const s = storage();
  if (s) {
    try {
      adoptOldLanguage((key) => s.getItem(key), (key, value) => s.setItem(key, value));
    } catch {
      // ohne Speicher: wie der Browser
    }
  }
  return chooseLang();
}

const listeners = new Set();
let current = typeof document === 'undefined' ? 'de' : startLanguage();

export const lang = () => current;
export const isEnglish = () => current === 'en';

// Text in der aktuellen Sprache
export function L(de, en) {
  return current === 'en' && en !== undefined ? en : de;
}

// code: 'de' | 'en'. Ruft die Zuhörer auf, wenn sich die Sprache ändert (zuerst js/shared-lang.js, dann die Seite).
// store: false, wenn die Wahl schon gespeichert ist (Knöpfe DE | EN) oder nur für einen Test gilt
export function setLanguage(code, { store = true } = {}) {
  const before = current;
  current = code === 'en' ? 'en' : 'de';
  const s = store ? storage() : null;
  if (s) {
    try {
      s.setItem(LANGUAGE_KEY, current);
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
  for (const [attr, target] of [['data-l10n-title', 'title'], ['data-l10n-aria', 'aria-label'], ['data-l10n-placeholder', 'placeholder'], ['data-l10n-alt', 'alt']]) {
    for (const el of root.querySelectorAll(`[${attr}]`)) {
      const text = pick(el.getAttribute(attr));
      if (text !== null) el.setAttribute(target, text);
    }
  }
}
