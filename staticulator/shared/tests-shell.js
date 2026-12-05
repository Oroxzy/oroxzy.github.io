// Tests der gemeinsamen Bedienung, gleich in allen Apps und ohne Browser prüfbar: Sprache aus Adresse, Speicher und
// alten Schlüsseln (shared/i18n.js), Farbschema unter einem Schlüssel für alle Apps (shared/ui-prefs.js), Höhe der
// klebenden Kopfzeile (shared/header.js), neue Version melden (shared/sw-update.js).
import { pickLang, langReloadUrl, LANG_KEY, LEGACY_LANG_KEYS } from './i18n.js';
import { pickTheme, THEME_KEY, LEGACY_THEME_KEYS } from './ui-prefs.js';
import { headerLayout, STUCK_MARGIN } from './header.js';
import { versionFrom, isNewVersion, SW_HOSTS } from './sw-update.js';

// Speicher als Tabelle: get(key) wie localStorage.getItem
const store = (entries) => (key) => (key in entries ? entries[key] : null);
const show = (value) => JSON.stringify(value);

// Sprache: ?lang= vor dem Gespeicherten vor den alten Schlüsseln von TrigoBro und Fachwerker vor dem Browser
export function langPickChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  checks.push({ ok: LANG_KEY === 'baustatik-web-lang' && show(LEGACY_LANG_KEYS) === show(['trigobro-web-language', 'fachwerker-web-language']),
    text: `Ein Schlüssel für alle Apps (${LANG_KEY}), alte Schlüssel ${LEGACY_LANG_KEYS.join(', ')}` });
  same('?lang=en gewinnt gegen den Speicher', pickLang({ asked: 'en', get: store({ [LANG_KEY]: 'de' }) }), { code: 'en', from: 'url' });
  same('?lang=fr zählt nicht, gespeichert ist de', pickLang({ asked: 'fr', get: store({ [LANG_KEY]: 'de' }), browser: 'en' }), { code: 'de', from: 'stored' });
  same('Gespeichert vor altem Schlüssel', pickLang({ get: store({ [LANG_KEY]: 'de', 'trigobro-web-language': 'en' }) }), { code: 'de', from: 'stored' });
  same('Nur der alte Schlüssel von TrigoBro: übernehmen', pickLang({ get: store({ 'trigobro-web-language': 'en' }) }), { code: 'en', from: 'legacy' });
  same('Nur der alte Schlüssel von Fachwerker: übernehmen', pickLang({ get: store({ 'fachwerker-web-language': 'en' }), browser: 'de' }), { code: 'en', from: 'legacy' });
  same('Ungültiger Wert im Speicher: Browser entscheidet', pickLang({ get: store({ [LANG_KEY]: 'english' }), browser: 'en' }), { code: 'en', from: 'browser' });
  same('Nichts gespeichert, Browser fr: Deutsch', pickLang({ browser: 'fr' }), { code: 'de', from: 'browser' });
  // Umschalten ohne Speicher: neu laden mit ?lang= und dem System in der Adresse
  same('Adresse fürs Umschalten ohne Speicher', langReloadUrl('https://oroxzy.github.io/staticulator/?lang=de#m=alt', 'en', '#m=neu'), '/staticulator/?lang=en#m=neu');
  same('Andere Parameter bleiben, ohne neues System bleibt der Anker', langReloadUrl('http://localhost:8851/?x=1#m=abc', 'de'), '/?x=1&lang=de#m=abc');
  same('Anker auch ohne #', langReloadUrl('http://localhost:8851/', 'en', 'm=abc'), '/?lang=en#m=abc');
  return checks;
}

// Farbschema: baustatik-web-theme für alle Apps; alte Schlüssel werden übernommen, der eigene zuerst
export function themePickChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  checks.push({ ok: THEME_KEY === 'baustatik-web-theme' && LEGACY_THEME_KEYS.length === 4, text: `Ein Schlüssel für alle Apps (${THEME_KEY}), alte: ${LEGACY_THEME_KEYS.join(', ')}` });
  same('Gemeinsamer Schlüssel gesetzt', pickTheme(store({ [THEME_KEY]: 'dark', 'staticulator-theme': 'light' }), 'staticulator-theme'), { theme: 'dark', migrate: false });
  same('Nur der alte eigene Schlüssel: übernehmen', pickTheme(store({ 'staticulator-theme': 'light' }), 'staticulator-theme'), { theme: 'light', migrate: true });
  same('Eigener alter Schlüssel vor dem einer anderen App', pickTheme(store({ 'beamsmith-theme': 'dark', 'staticulator-theme': 'light' }), 'staticulator-theme'), { theme: 'light', migrate: true });
  same('Ungültiger Wert: nächster alter Schlüssel', pickTheme(store({ [THEME_KEY]: 'blau', 'fachwerker-theme': 'dark' })), { theme: 'dark', migrate: true });
  same('Nichts gespeichert: automatisch', pickTheme(store({})), { theme: 'auto', migrate: false });
  return checks;
}

// Kopfzeile: einzeilig klebt sie ganz, zweizeilig nur die Knopfzeile mit 8 px Rand oben
export function headerChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: show(got) === show(want), text: `${text}: ${show(got)}${show(got) === show(want) ? '' : ` statt ${show(want)}`}` });
  same('Einzeilig (Knöpfe neben dem Namen, 4 px tiefer)', headerLayout({ brandTop: 8, brandHeight: 40, actionsTop: 12, height: 56 }), { wrapped: false, hide: 0, stuck: 56 });
  same('Zweizeilig: der Name rollt weg, 52 px kleben', headerLayout({ brandTop: 8, brandHeight: 44, actionsTop: 60, height: 104 }), { wrapped: true, hide: 52, stuck: 52 });
  same('Halbe Pixel: Höhe aufgerundet', headerLayout({ brandTop: 8, brandHeight: 44, actionsTop: 60.4, height: 104.6 }), { wrapped: true, hide: 52, stuck: 53 });
  same('Nicht klebend (Handy, Sprungleiste klebt): 0 px', headerLayout({ brandTop: 8, brandHeight: 44, actionsTop: 60, height: 104, sticky: false }), { wrapped: true, hide: 52, stuck: 0 });
  same('Ohne Namen (versteckt, Höhe 0): nicht zweizeilig', headerLayout({ brandTop: 8, brandHeight: 0, actionsTop: 8, height: 50 }), { wrapped: false, hide: 0, stuck: 50 });
  checks.push({ ok: STUCK_MARGIN === 8, text: 'Rand über der klebenden Knopfzeile: 8 px' });
  return checks;
}

// Neue Version: die Seite kennt ihre Version aus ?v= ihrer Adresse, sw.js meldet seine
export function versionChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: ${show(got)}${got === want ? '' : ` statt ${show(want)}`}` });
  same('Version aus der Adresse', versionFrom('https://oroxzy.github.io/staticulator/shared/sw-update.js?v=202612051658'), '202612051658');
  same('Version als zweiter Parameter', versionFrom('/shared/sw-update.js?x=1&v=abc'), 'abc');
  same('Lokal ohne ?v=: keine', versionFrom('http://localhost:8851/shared/sw-update.js'), '');
  same('Andere Version: melden', isNewVersion('202612051658', '202612061200'), true);
  same('Gleiche Version: still', isNewVersion('202612051658', '202612051658'), false);
  same('Seite ohne Version (lokal): still', isNewVersion('', '202612061200'), false);
  same('Keine Antwort: still', isNewVersion('202612051658', undefined), false);
  checks.push({ ok: show(SW_HOSTS) === show(['oroxzy.github.io']), text: 'Offline-Speicher nur auf der Website, nicht lokal' });
  return checks;
}

export function shellGroups() {
  return [
    { title: 'Sprache: Adresse, Speicher, alte Schlüssel, Umschalten ohne Speicher', source: 'shared/i18n.js (pickLang, langReloadUrl)', checks: langPickChecks() },
    { title: 'Farbschema: ein Schlüssel für alle Apps', source: 'shared/ui-prefs.js (pickTheme)', checks: themePickChecks() },
    { title: 'Kopfzeile: was beim Blättern klebt', source: 'shared/header.js (headerLayout)', checks: headerChecks() },
    { title: 'Offline-Speicher: neue Version melden', source: 'shared/sw-update.js, sw.js', checks: versionChecks() },
  ];
}
