// Grundbauer Web – Sprache der gemeinsamen Module (shared/, Byte für Byte von StatiCulator Web) an die Sprachwahl von
// Grundbauer koppeln (wie Fachwerker und TrigoBro js/shared-lang.js).
//
// Grundbauer behält seine eigene Sprachverwaltung (js/i18n.js: L(de, en), UI_TEXTS, Wechsel ohne Neuladen). Die
// gemeinsamen Module übersetzen ihre Texte selbst mit shared/i18n.js (t, tr) und dem gemeinsamen Wörterbuch
// shared/i18n-en.js: Kopfzeile, Schriftgrösse, Stufen des Lösungswegs, Farbschema, Toast, „Neue Version da“,
// Aufklappen der Schritte, Nachweis-Bausteine, Rundungshinweis, Bildexport. Dieses Modul stellt ihre Sprache beim
// Laden und nach jedem Wechsel auf die von Grundbauer (useLang). Eine eigene Übersetzung dieser Texte gibt es nicht mehr.
//
// Grundbauer gibt seine eigenen Texte schon übersetzt an die gemeinsamen Module (z. B. Schritt-Titel an step(), das
// sie mit t() nachschlägt). Sie haben im gemeinsamen Wörterbuch keinen Eintrag und bleiben, wie sie sind.
//
// Das Wörterbuch (rund 44 KB gepackt) braucht nur Englisch: Auf Deutsch lädt der Start es nicht. loadSharedEnglish()
// holt es – app.js vor dem Start auf Englisch (index.html lädt es dann schon im <head> vor), vor dem Wechsel auf Englisch
// und sonst in Ruhe nach dem Start; tests.js vor den Tests. Im Offline-Speicher (sw.js) liegt es immer.
//
// Reihenfolge: app.js (Seite) und tests.js (Selbsttest) importieren dieses Modul, bevor sie auf onLanguageChange hören
// bzw. die Sprache umstellen. Der Zuhörer hier kommt darum vor dem Neuaufbau der Oberfläche dran, und die gemeinsamen
// Module zeichnen schon in der neuen Sprache. js/i18n.js selbst importiert es nicht (sonst ein Ring).
import { useLang, lang as sharedLanguage } from '../shared/i18n.js';
import { lang, onLanguageChange } from './i18n.js';

let english = null; // Wörterbuch, sobald geladen
let loading = null;

export const hasSharedEnglish = () => english !== null;

// Wörterbuch laden (nur einmal); true, wenn es da ist. Ohne Netz und ohne Offline-Speicher false: Die eigenen Texte von
// Grundbauer sind trotzdem englisch, nur die gemeinsamen Bausteine bleiben deutsch, bis ein nächster Versuch gelingt.
export function loadSharedEnglish() {
  if (!loading) {
    loading = import('../shared/i18n-en.js').then((module) => {
      english = module.default;
      syncSharedLanguage();
      return true;
    }, () => {
      loading = null;
      return false;
    });
  }
  return loading;
}

// Sprache der gemeinsamen Module = Sprache von Grundbauer (Deutsch oder Englisch)
export function syncSharedLanguage() {
  const code = lang() === 'en' ? 'en' : 'de';
  useLang(code, ...(code === 'en' && english ? [english] : []));
  return sharedLanguage();
}

syncSharedLanguage();
onLanguageChange(syncSharedLanguage);
