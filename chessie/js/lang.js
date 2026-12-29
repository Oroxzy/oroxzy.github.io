// Sprache von Chessie: Deutsch, oder Englisch mit den Wörterbüchern in js/en/. Gerüst: shared/i18n.js (der deutsche Text steht im Code
// und ist der Schlüssel). Dieses Modul wartet, bis die Wörterbücher geladen sind, und jedes Modul mit Texten holt t, tr und T von hier.
// Darum gilt die Sprache schon, wenn deren Tabellen entstehen; umgeschaltet wird mit Neuladen.
//   t('Zug vor')                      fester Text
//   tr`${figur} schlägt ${ziel}.`     Satz mit Werten; die Werte sind schon in der Sprache der Seite
//   T({ … }) oder T([ … ])            Tabelle, in der jede Zeichenkette ein Text ist; Funktionen darin bleiben, wie sie sind
// Auf Deutsch geben alle drei genau das zurück, was dasteht: An den deutschen Texten hängen die Aufnahmen der Stimme.
// Ob etwas fehlt, zeigt node tools/englisch-pruefen.mjs
// Chessie merkt sich seine Sprache selbst (LANG_STORE): Die Fach-Apps auf derselben Seite teilen sich ihre Wahl unter LANG_KEY, und man will
// sie vielleicht auf Deutsch und Chessie auf Englisch. Darum laufen Start und Umschalter hier und nicht über initI18n und initLangSwitch
// aus shared/i18n.js: Die speichern unter dem gemeinsamen Schlüssel. Chessie liest ihn nur beim ersten Mal und schreibt ihn nie.
import { LANG_KEY, LANGS, browserLang, isEnglish, langReloadUrl, missingTexts, pickLang, translatePage, useLang, t, tr } from '../shared/i18n.js';

export { isEnglish, t, tr };
export const LANG_STORE = 'chessie-lang';

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
// true, wenn die Wahl wirklich gespeichert ist
const keep = (code) => { try { localStorage.setItem(LANG_STORE, code); return localStorage.getItem(LANG_STORE) === code; } catch { return false; } };
// ?lang= in der Adresse, sonst Chessies eigene Wahl, sonst (erstes Mal) die der anderen Apps, sonst die Sprache des Browsers.
// index.html und lizenzen.html wählen vorweg in derselben Reihenfolge
export const startLang = ({ asked, get, browser }) => pickLang({ asked, get: (key) => (key === LANG_KEY && LANGS.includes(get(LANG_STORE)) ? get(LANG_STORE) : get(key)), browser }).code;

// Gespeichert wird bei jedem Start, auch die Sprache des Browsers: Sonst stellte später eine andere App Chessie um
async function start() {
  const url = new URL(location.href), asked = url.searchParams.get('lang'), code = startLang({ asked, get: read, browser: browserLang() });
  keep(code);
  if (LANGS.includes(asked)) {
    url.searchParams.delete('lang');       // sonst überschriebe die Adresse ein späteres Umschalten
    try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* egal */ }
  }
  try { useLang(code, ...(code === 'en' ? await dictionaries() : [])); } catch { useLang('de'); }
  translatePage();
  document.documentElement.classList.remove('i18n-wait');
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.i18nMissing = missingTexts;   // Entwicklung: fehlende Einträge
}

// Knöpfe DE | EN in der Kopfzeile, aussen gleich wie bei den anderen Apps (.lang-switch in shared/app.css). Umschalten lädt die Seite neu;
// beforeReload läuft kurz davor. Speichert der Browser nichts, reisen Sprache und Stand (link) in der Adresse mit
export function initLangSwitch(container, { beforeReload, link }) {
  const now = isEnglish() ? 'en' : 'de';
  container.classList.add('lang-switch');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', 'Sprache / Language');
  container.innerHTML = [['de', 'Deutsch'], ['en', 'English']].map(([code, name]) => `<button type="button" data-lang="${code}" lang="${code}" title="${name}" aria-pressed="${code === now}"${code === now ? ' class="on"' : ''}>${code.toUpperCase()}</button>`).join('');
  container.addEventListener('click', ({ target }) => {
    const code = target.closest('button[data-lang]')?.dataset.lang;
    if (!code || code === now) return;
    const kept = keep(code);
    try { beforeReload(code); } catch { /* umgeschaltet wird trotzdem */ }
    if (kept) location.reload(); else location.assign(langReloadUrl(location.href, code, link()));
  });
}

const dictionaries = () => Promise.all([import('./en/phrases.js'), import('./en/app.js'), import('./en/coach.js'), import('./en/lessons.js'), import('./en/openings.js')]);
// Tests laufen auf Deutsch, was immer im Browser gewählt ist (tests.html); mit CHESSIE_LANG=en prüft Node das Englische
const fixed = globalThis.CHESSIE_LANG || globalThis.process?.env?.CHESSIE_LANG || (typeof document === 'undefined' ? 'de' : '');

if (!fixed) await start();
else if (fixed === 'en') useLang('en', ...(await dictionaries()));
// Kamen die Wörterbücher nicht an, ist die Seite deutsch: Dann darf sie sich nicht englisch nennen (index.html hat es vorweg gesetzt)
if (!fixed && !isEnglish()) document.documentElement.lang = 'de';

const deep = (value) => (typeof value === 'string' ? t(value) : Array.isArray(value) ? value.map(deep) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, deep(one)])) : value);
export const T = (value) => (isEnglish() ? deep(value) : value);
