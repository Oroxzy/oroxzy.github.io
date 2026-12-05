// TrigoBro Web – Sprache der gemeinsamen Module (shared/, Byte für Byte von StatiCulator Web) an die Sprachwahl von
// TrigoBro koppeln.
//
// TrigoBro behält seine eigene Sprachverwaltung (js/i18n.js: Auswahl „System / Deutsch / English“, gespeichert unter
// trigobro-web-language, Wechsel ohne Neuladen, „System“ folgt dem Browser). Die gemeinsamen Module übersetzen ihre
// Texte selbst mit shared/i18n.js (t, tr) und dem gemeinsamen Wörterbuch shared/i18n-en.js – in TrigoBro der Tooltip
// „Rechnung auf- oder zuklappen“ (step-list.js) und die Knöpfe für Schriftgrösse und Stufe samt Vorlesetext nach
// jedem Klick (ui-prefs.js); dazu alles, was eine neue Fassung von StatiCulator dort übersetzt. Dieses Modul stellt
// ihre Sprache beim Laden und nach jedem Wechsel auf die von TrigoBro (useLang). Die Sprachwahl von shared/i18n.js
// selbst (initI18n, ?lang=, Speicher baustatik-web-lang, Umschalter DE | EN mit Neuladen) braucht TrigoBro nicht.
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
