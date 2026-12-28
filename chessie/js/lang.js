// Sprache von Chessie: Deutsch, oder Englisch mit den Wörterbüchern in js/en/. Gerüst: shared/i18n.js (der deutsche Text steht im Code
// und ist der Schlüssel). Dieses Modul wartet, bis die Wörterbücher geladen sind, und jedes Modul mit Texten holt t, tr und T von hier.
// Darum gilt die Sprache schon, wenn deren Tabellen entstehen; umgeschaltet wird mit Neuladen.
//   t('Zug vor')                      fester Text
//   tr`${figur} schlägt ${ziel}.`     Satz mit Werten; die Werte sind schon in der Sprache der Seite
//   T({ … }) oder T([ … ])            Tabelle, in der jede Zeichenkette ein Text ist; Funktionen darin bleiben, wie sie sind
// Auf Deutsch geben alle drei genau das zurück, was dasteht: An den deutschen Texten hängen die Aufnahmen der Stimme.
// Ob etwas fehlt, zeigt node tools/englisch-pruefen.mjs
import { initI18n, isEnglish, useLang, t, tr } from '../shared/i18n.js';

export { isEnglish, t, tr };

const dictionaries = () => Promise.all([import('./en/phrases.js'), import('./en/app.js'), import('./en/coach.js'), import('./en/lessons.js'), import('./en/openings.js')]);
// Tests laufen auf Deutsch, was immer im Browser gewählt ist (tests.html); mit CHESSIE_LANG=en prüft Node das Englische
const fixed = globalThis.CHESSIE_LANG || globalThis.process?.env?.CHESSIE_LANG || (typeof document === 'undefined' ? 'de' : '');

if (!fixed) await initI18n(dictionaries);
else if (fixed === 'en') useLang('en', ...(await dictionaries()));
// Kamen die Wörterbücher nicht an, ist die Seite deutsch: Dann darf sie sich nicht englisch nennen (index.html hat es vorweg gesetzt)
if (!fixed && !isEnglish()) document.documentElement.lang = 'de';

const deep = (value) => (typeof value === 'string' ? t(value) : Array.isArray(value) ? value.map(deep) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, deep(one)])) : value);
export const T = (value) => (isEnglish() ? deep(value) : value);
