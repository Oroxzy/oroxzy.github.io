// Sprache von Grundbauer Web: Deutsch oder Englisch.
// Jeder Text steht an seiner Stelle zweisprachig: L('Knoten', 'Node'). Oberflächentexte in index.html tragen
// data-l10n="schlüssel" (Text), data-l10n-title, data-l10n-aria, data-l10n-placeholder; die Tabelle dazu
// (UI_TEXTS in app.js) gibt je Schlüssel [de, en]. Ohne Browser (Node-Tests) gilt Deutsch, setLanguage() schaltet um.
import { useLang } from '../shared/i18n.js';

export const LANGUAGE_KEY = 'grundbauer-web-language';

// Texte der gemeinsamen Bausteine (web/shared/, gleich wie StatiCulator) auf Englisch. shared/i18n.js übersetzt mit
// diesem Wörterbuch, sobald hier Englisch gilt (syncShared); die Texte zu den Bautabellen braucht Grundbauer nicht.
const SHARED_EN = {
  ' und ': ' and ',
  '✓ Nachweis erfüllt': '✓ Check satisfied',
  '✕ Nachweis nicht erfüllt': '✕ Check not satisfied',
  Nachweis: 'Check',
  'Ausnutzung ${0} %': 'Utilisation ${0} %',
  'Rechnung auf- oder zuklappen': 'Expand or collapse the calculation',
  'Keine Zeichnung zum Speichern.': 'No drawing to save.',
  'Das Bild liess sich nicht erzeugen.': 'The image could not be created.',
  Schriftgrösse: 'Font size',
  'Schrift kleiner': 'Smaller text',
  'Schrift grösser': 'Larger text',
  'Schriftgrösse zurück auf 100 %': 'Reset font size to 100 %',
  'Schriftgrösse ${0} %, zurück auf 100 %': 'Font size ${0} %, reset to 100 %',
  'Darstellung des Lösungswegs': 'Display of the worked solution',
};
const syncShared = () => useLang(current, SHARED_EN);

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
  syncShared();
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
  syncShared();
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
