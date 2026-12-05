// TrigoBro Web – Sprache der gemeinsamen Module (shared/, Byte für Byte von StatiCulator Web) an die Sprachwahl von
// TrigoBro koppeln.
//
// TrigoBro behält seine eigene Sprachverwaltung (js/i18n.js, Port der Desktop-App: Wechsel ohne Neuladen, eigene
// Texte mit text(de, en) und auto()). Gespeichert wird seit Prüfrunde 2 wie in allen Apps unter baustatik-web-lang;
// ?lang= und die Übernahme des alten Schlüssels trigobro-web-language kommen aus shared/i18n.js (pickLang,
// chooseLang), die Knöpfe DE | EN in der Kopfzeile ebenso (initLangSwitch mit onChange, ohne Neuladen; js/app.js).
// Die gemeinsamen Module übersetzen ihre Texte selbst mit shared/i18n.js (t, tr) und dem gemeinsamen Wörterbuch
// shared/i18n-en.js – in TrigoBro u. a. der Tooltip „Rechnung auf- oder zuklappen“ (step-list.js), die Knöpfe für
// Schriftgrösse, Stufe und Farbschema (ui-prefs.js), „Eigene Lösung prüfen“ (self-check.js), die Kopfzeile
// (header.js) und „Neue Version da“ (sw-update.js). Dieses Modul stellt ihre Sprache beim Laden und nach jedem
// Wechsel auf die von TrigoBro (useLang); initI18n() und das Neuladen beim Umschalten braucht TrigoBro nicht.
//
// TrigoBro gibt seine eigenen Texte schon übersetzt an die gemeinsamen Module (z. B. Schritt-Titel an step(), das
// sie mit t() nachschlägt). Sie haben im gemeinsamen Wörterbuch keinen Eintrag und bleiben, wie sie sind
// (tests-shared.js prüft das für alle Beispiele) – ein eigenes js/i18n-en.js braucht TrigoBro darum nicht.
//
// Das Wörterbuch ist fest importiert, nicht erst bei Englisch nachgeladen wie in StatiCulator: TrigoBro wechselt die
// Sprache ohne Neuladen, und der Offline-Speicher (sw.js) holt ohnehin alle Module. So gilt die neue Sprache sofort.
//
// Reihenfolge: app.js importiert dieses Modul, bevor es selbst auf onLanguageChange hört. Der Zuhörer hier kommt
// darum vor dem Neuaufbau der Oberfläche dran, und die gemeinsamen Module zeichnen schon in der neuen Sprache.
import { useLang, lang as sharedLanguage } from '../shared/i18n.js';
import sharedEnglish from '../shared/i18n-en.js';
import { currentLanguage, onLanguageChange } from './i18n.js';

// Sprache der gemeinsamen Module = Sprache von TrigoBro (Deutsch oder Englisch)
export function syncSharedLanguage() {
  const code = currentLanguage() === 'en' ? 'en' : 'de';
  useLang(code, ...(code === 'en' ? [sharedEnglish] : []));
  return sharedLanguage();
}

syncSharedLanguage();
onLanguageChange(syncSharedLanguage);
