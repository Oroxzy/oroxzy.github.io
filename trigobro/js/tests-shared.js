// Tests des gemeinsamen Teils (web/shared/, Byte für Byte von StatiCulator Web) in TrigoBro Web: Jedes Modul darin
// lädt samt seinen Importen, und die Sprache der gemeinsamen Module (shared/i18n.js) folgt der Sprachwahl von
// TrigoBro (js/shared-lang.js). Ohne Browser lauffähig (node tools/run-web-tests.mjs) und in tests.html.
//
// Von den gemeinsamen Tests (shared/tests-*.js) läuft hier nur shared/tests-shell.js mit (Sprache, Farbschema,
// Kopfzeile, neue Version – gleich in allen Apps). Die übrigen prüfen Module, die nur StatiCulator und BeamSmith haben
// (Träger, Stützen, Profile, Holz) und die TrigoBro nicht übernimmt.
import { useLang, lang as sharedLang, t as sharedT, tr as sharedTr, LANG_KEY as SHARED_LANG_KEY, LEGACY_LANG_KEYS, pickLang } from '../shared/i18n.js';
import { shellGroups } from '../shared/tests-shell.js';
import sharedEnglish from '../shared/i18n-en.js';
import { MODES } from '../shared/ui-prefs.js';
import { step, srcText, listText, ROUNDING_NOTE } from '../shared/steps.js';
import { syncSharedLanguage } from './shared-lang.js';
import { setLanguage, currentLanguage, isUsingSystemLanguage, STORAGE_KEY } from './i18n.js';
import { MainWindow, NullView } from './app.js';
import { renderOutput } from './solution.js';
import { convertAngle } from './converter.js';
import { EXAMPLES } from './examples.js';

const inNode = typeof process !== 'undefined' && process.versions && process.versions.node;

// Datei der Web-Fassung lesen (Node: fs, Browser: fetch); '' wenn nicht lesbar
async function readWebFile(path) {
  try {
    if (inNode) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(path, import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

// Module in shared/ (ohne Tests): Node liest den Ordner, der Browser die Import-Map von index.html
async function sharedModules() {
  if (inNode) {
    const fs = await import('node:fs');
    return fs.readdirSync(new URL('../shared/', import.meta.url)).filter((name) => name.endsWith('.js') && !name.startsWith('tests')).sort();
  }
  const html = await readWebFile('../index.html');
  return [...new Set([...html.matchAll(/"\.\/shared\/([\w.-]+\.js)"/g)].map((m) => m[1]))].sort();
}

// ---------- jedes Modul lädt ----------

async function loadChecks() {
  const checks = [];
  const names = await sharedModules();
  checks.push({ ok: names.includes('i18n.js') && names.includes('i18n-en.js'), text: `shared/ enthält das gemeinsame Sprachmodul i18n.js und sein Wörterbuch i18n-en.js (${names.length} Module)` });
  const failed = [];
  for (const name of names) {
    try {
      await import(`../shared/${name}`);
    } catch (error) {
      failed.push(`${name}: ${error && error.message ? error.message : error}`);
    }
  }
  checks.push({ ok: !failed.length, text: `Alle Module in shared/ laden samt ihren Importen (${names.join(', ')})${failed.length ? ` – Fehler: ${failed.join('; ')}` : ''}` });
  return checks;
}

// ---------- Sprache folgt TrigoBro ----------

function couplingChecks() {
  const checks = [];
  const seen = [];
  for (const code of ['en', 'de', 'en', '']) {
    setLanguage(code);
    seen.push([code || 'System', currentLanguage(), sharedLang()]);
  }
  checks.push({
    ok: seen.every(([, own, shared]) => own === shared),
    text: `Sprachwahl von TrigoBro stellt die gemeinsamen Module mit um: ${seen.map(([choice, own, shared]) => `${choice} → TrigoBro ${own}, shared ${shared}`).join(' · ')}`,
  });
  checks.push({ ok: isUsingSystemLanguage(), text: 'Ohne Wahl (setLanguage mit leerem Text) gilt die Sprache des Browsers („System“); die Kopfzeile bietet nur DE | EN' });

  setLanguage('en');
  const en = {
    toggle: sharedT('Rechnung auf- oder zuklappen'),
    zoom: sharedTr`Schriftgrösse ${110} %, zurück auf 100 %`,
    modes: MODES.map(([, label, tip]) => `${sharedT(label)} (${sharedT(tip)})`),
    image: [sharedT('Keine Zeichnung zum Speichern.'), sharedT('Das Bild liess sich nicht erzeugen.')],
    page: srcText({ book: 'C4', page: '39' }),
    list: listText(['a', 'b', 'c']),
  };
  setLanguage('de');
  const de = {
    toggle: sharedT('Rechnung auf- oder zuklappen'),
    zoom: sharedTr`Schriftgrösse ${110} %, zurück auf 100 %`,
    modes: MODES.map(([, label]) => sharedT(label)),
    page: srcText({ book: 'C4', page: '39' }),
    list: listText(['a', 'b', 'c']),
  };
  checks.push({
    ok: en.toggle === 'Expand or collapse the calculation' && en.zoom === 'Font size 110 %, reset to 100 %' && en.image[0] === 'No drawing to save.' && en.image[1] === 'The image could not be created.',
    text: `Englisch: gemeinsame Module übersetzen sich (Tooltip „${en.toggle}“, Vorlesetext „${en.zoom}“, Bild: „${en.image.join('“ / „')}“)`,
  });
  checks.push({
    ok: en.modes.join() === [
      'Overview (Title and result of each step; click to expand the calculation)',
      'Exam (Everything expanded, no explanations: just what you would write down in an exam)',
      'Explained (Everything expanded, with notes and a “Why?” for every step)',
    ].join() && en.page === 'C4/21 p. 39' && en.list === 'a, b and c',
    text: `Englisch: Stufen ${en.modes.map((m) => m.split(' (')[0]).join(' · ')}, Seitenangabe „${en.page}“, Aufzählung „${en.list}“`,
  });
  checks.push({
    ok: de.toggle === 'Rechnung auf- oder zuklappen' && de.zoom === 'Schriftgrösse 110 %, zurück auf 100 %' && de.modes.join() === 'Übersicht,Prüfung,Erklärt' && de.page === 'C4/21 S. 39' && de.list === 'a, b und c',
    text: 'Deutsch: gemeinsame Module geben ihre deutschen Texte unverändert aus (nichts Englisches)',
  });
  return checks;
}

// Speicher: seit Prüfrunde 2 (Phase B) ein Schlüssel für alle Apps (baustatik-web-lang). Der frühere eigene Schlüssel
// trigobro-web-language gilt beim Start einmal und wird übernommen (shared/i18n.js pickLang und chooseLang).
function storageChecks() {
  const checks = [];
  checks.push({ ok: STORAGE_KEY === 'baustatik-web-lang' && SHARED_LANG_KEY === STORAGE_KEY && LEGACY_LANG_KEYS.includes('trigobro-web-language'),
    text: `Speicher: TrigoBro und die anderen Apps unter ${STORAGE_KEY}; alter Schlüssel trigobro-web-language wird übernommen` });
  const from = (table, extra = {}) => pickLang({ get: (key) => (key in table ? table[key] : null), browser: 'de', ...extra });
  const legacy = from({ 'trigobro-web-language': 'en' });
  const stored = from({ 'baustatik-web-lang': 'de', 'trigobro-web-language': 'en' });
  const asked = from({ 'baustatik-web-lang': 'de' }, { asked: 'en' });
  const system = from({ 'trigobro-web-language': 'system' }, { browser: 'en' });
  checks.push({
    ok: legacy.code === 'en' && legacy.from === 'legacy' && stored.code === 'de' && stored.from === 'stored' && asked.code === 'en' && asked.from === 'url'
      && system.code === 'en' && system.from === 'browser',
    text: `Sprache beim Start: alter Wert „en“ → ${legacy.code} (${legacy.from}), gespeichert vor alt → ${stored.code}, ?lang=en vor gespeichert → ${asked.code}, alter Wert „system“ → Browser (${system.code})`,
  });
  let store = null;
  try { store = !inNode && typeof localStorage !== 'undefined' ? localStorage : null; } catch { store = null; }
  if (store) {
    const before = store.getItem(STORAGE_KEY);
    const choice = isUsingSystemLanguage() ? '' : currentLanguage();
    setLanguage('en');
    const en = store.getItem(STORAGE_KEY);
    setLanguage('de');
    const de = store.getItem(STORAGE_KEY);
    setLanguage(choice);
    if (before === null) store.removeItem(STORAGE_KEY);
    else store.setItem(STORAGE_KEY, before);
    checks.push({ ok: en === 'en' && de === 'de', text: `Sprachwechsel speichert unter ${STORAGE_KEY} (${en}, ${de})` });
  }
  return checks;
}

// ---------- Kopfzeile und Bedienung wie in allen Apps (Prüfrunde 2, Phase B) ----------

async function shellChecks() {
  const checks = [];
  const page = await readWebFile('../index.html');
  const app = await readWebFile('./app.js');
  const css = await readWebFile('../css/trigobro.css');
  const head = page.slice(0, page.indexOf('</head>'));
  const header = page.slice(page.indexOf('<header'), page.indexOf('</header>'));
  const controls = ((header.match(/id="menuButton"[^>]*aria-controls="([^"]+)"/) || [])[1] || '').split(' ');
  const menuItems = controls.filter((id) => new RegExp(`id="${id}" class="[^"]*hdr-menu-item`).test(header));
  checks.push({
    ok: header.startsWith('<header class="topbar" data-header>') && controls.length === 9 && menuItems.length === 7 && controls[0] === 'recentPicker' && controls.includes('zoomControl')
      && /<span class="pref-group">\s*<span id="zoomControl"><\/span>\s*<span id="langControl" class="hdr-menu-item"><\/span>\s*<button type="button" id="themeButton" class="theme-button hdr-menu-item"/.test(header)
      && header.includes('<h1 translate="no">') && header.includes('<span class="credit-sep"> · </span><span class="credit" translate="no">©')
      && header.includes('class="hdr-long"') && header.includes('class="hdr-short"') && header.includes('class="hdr-wide"') && !header.includes('languageSelect'),
    text: `Kopfzeile nach shared/header.js: ☰ Menü für ${controls.join(', ')} (am Handy auch „Zuletzt“ und Schriftgrösse); Schriftgrösse, DE | EN und Farbschema als Gruppe; © in eigener Zeile am Handy; lange/kurze Beschriftungen`,
  });
  checks.push({
    ok: head.includes("localStorage.getItem('baustatik-web-theme')") && head.includes("'trigobro-theme'") && head.includes("localStorage.getItem('baustatik-web-lang')")
      && head.includes("localStorage.getItem('trigobro-web-language')") && head.includes("classList.add('i18n-wait')") && app.includes("document.documentElement.classList.remove('i18n-wait')")
      && page.includes('<a class="skip-link" id="skipToInput"'),
    text: 'Kopfskript: Farbschema baustatik-web-theme (alt: trigobro-theme), Sprache baustatik-web-lang (alt: trigobro-web-language), Englisch verborgen bis übersetzt; Sprunglink .skip-link',
  });
  checks.push({
    ok: /import \{ initHeader \} from '\.\.\/shared\/header\.js'/.test(app) && /initTheme\(\$\('themeButton'\), \{ own: 'trigobro-theme' \}\)/.test(app)
      && /initLangSwitch\(\$\('langControl'\), \{ onChange:/.test(app) && /import \{ toast, scrollBehavior \} from '\.\.\/shared\/flash\.js'/.test(app)
      && /import \{ initServiceWorker \} from '\.\.\/shared\/sw-update\.js'/.test(app) && !/function toast\(/.test(app) && !app.includes('THEME_KEY')
      && app.indexOf('initHeader();') < app.indexOf("initZoom($('zoomControl')") && (await readWebFile('./sw-update.js')) === '',
    text: 'js/app.js: Kopfzeile, Farbschema, DE | EN (ohne Neuladen), Toast, weiches Scrollen und „Neue Version da“ aus shared/; keine eigenen Kopien mehr',
  });
  checks.push({
    ok: !/\.lang-picker|\.update-toast|\.tb-skip|\.tb-sc-group|\.topbar|\.example-picker/.test(css),
    text: 'css/trigobro.css: keine eigenen Regeln mehr für Kopfzeile, Sprachwahl, Toast, Sprunglink und Gruppen der Selbstprüfung',
  });
  return checks;
}

// ---------- Jeder markierte Text hat einen englischen Eintrag ----------

// Schlüssel wie shared/i18n.js: t('…') / t_('…') fester Text, tr`…${x}…` / t_`…` Vorlage mit ${0}, ${1} …
function markedTexts(source) {
  const keys = [];
  const unquote = (body, quote) => body.replace(new RegExp(`\\\\${quote}`, 'g'), quote).replace(/\\\\/g, '\\');
  for (const m of source.matchAll(/\bt_?\(\s*'((?:[^'\\\n]|\\.)*)'\s*\)/g)) keys.push(unquote(m[1], "'"));
  for (const m of source.matchAll(/\bt_?\(\s*"((?:[^"\\\n]|\\.)*)"\s*\)/g)) keys.push(unquote(m[1], '"'));
  for (const m of source.matchAll(/\b(?:tr|t_)`((?:[^`\\]|\\.)*)`/g)) {
    let i = 0;
    keys.push(m[1].replace(/\$\{[^{}]*\}/g, () => `\${${i++}}`));
  }
  return keys;
}

async function dictionaryChecks() {
  const checks = [];
  const names = (await sharedModules()).filter((name) => !name.startsWith('i18n'));
  const missing = [];
  let count = 0;
  for (const name of names) {
    const keys = markedTexts(await readWebFile(`../shared/${name}`));
    count += keys.length;
    for (const key of keys) if (typeof sharedEnglish[key] !== 'string') missing.push(`${name}: ${key}`);
  }
  checks.push({ ok: count > 20 && !missing.length, text: `${count} markierte Texte der gemeinsamen Module haben einen Eintrag in shared/i18n-en.js${missing.length ? ` – fehlt: ${missing.join('; ')}` : ''}` });
  return checks;
}

// ---------- TrigoBros eigene Texte werden nicht ein zweites Mal übersetzt ----------

function windowFor(model) {
  const win = new MainWindow(new NullView());
  win.applyModel(model);
  return win;
}

function typedWindow(entries, units = {}) {
  const win = new MainWindow(new NullView());
  for (const [angle, unit] of Object.entries(units)) win.angleUnitChanged(angle, unit);
  for (const [name, value] of entries) win.textChanged(name, value);
  win.calculate();
  return win;
}

function sampleWindows() {
  const list = [];
  for (const example of EXAMPLES) {
    list.push([example.id, windowFor(example.model)]);
    const second = windowFor(example.model);
    if (second.currentSolution && second.currentSolution.alternativeSolution) {
      second.selectSolutionIndex(second.currentSolution.alternativeSolution.solutionIndex);
      list.push([`${example.id} (Lösung 2)`, second]);
    }
  }
  list.push(['SSS 5/6/7', typedWindow([['InputSideA', '5'], ['InputSideB', '6'], ['InputSideC', '7']])]);
  const ssw = typedWindow([['InputSideA', '5'], ['InputSideB', '7'], ['InputAngleAlpha', '40']]);
  list.push(['SsW 5/7/40°', ssw]);
  const ssw2 = typedWindow([['InputSideA', '5'], ['InputSideB', '7'], ['InputAngleAlpha', '40']]);
  if (ssw2.currentSolution && ssw2.currentSolution.alternativeSolution) ssw2.selectSolutionIndex(2);
  list.push(['SsW 5/7/40° (Lösung 2)', ssw2]);
  list.push(['WSW in gon', typedWindow([['InputSideA', '8'], ['InputAngleBeta', '50'], ['InputAngleGamma', '70']], { beta: 'Gon', gamma: 'Gon' })]);
  list.push(['Fehler Dreiecksungleichung', typedWindow([['InputSideA', '1'], ['InputSideB', '1'], ['InputSideC', '5']])]);
  list.push(['Fehler zu wenig', typedWindow([['InputSideA', '3']])]);
  return list;
}

function cardsHtml(win, explain) {
  const cards = renderOutput(win.output, { ...win.outputCtx, explain });
  return `${cards.summary}${cards.result}${cards.solution}`;
}

function noDoubleTranslationChecks() {
  const checks = [];
  setLanguage('en');
  const differing = [];
  let parts = 0;
  const windows = sampleWindows();
  const outputs = (shared) => {
    useLang(shared, ...(shared === 'en' ? [sharedEnglish] : []));
    const out = [];
    for (const [id, win] of windows) {
      out.push([`${id} (Übersicht)`, cardsHtml(win, false)], [`${id} (Erklärt)`, cardsHtml(win, true)]);
    }
    for (const [input, from, to] of [['30', 'Grad', 'Radiant'], ['50', 'Gon', 'Grad, Minute, Sekunde'], ['2*pi/3', 'Radiant', 'Umdrehung'], ['abc', 'Radiant', 'Grad']]) {
      out.push([`Winkelumrechner ${input} ${from} → ${to}`, convertAngle(input, from, to, 3).html]);
    }
    return out;
  };
  const withShared = outputs('en');
  const withoutShared = outputs('de');
  syncSharedLanguage();
  // Der Hinweis zu „≈“ (shared/steps.js, roundingNote) ist ein Text der gemeinsamen Module, kein eigener von TrigoBro:
  // Ihn übersetzt das gemeinsame Wörterbuch (unten geprüft); der Vergleich lässt ihn weg
  const roundNote = /<p class="sol-round-note">([^<]*)<\/p>/;
  // Ebenso die Box „Begriffe“ der Stufe „Erklärt“ (shared/design-terms.js termsBox): Titel und Sprache der Texte aus
  // js/terms.js wählt das gemeinsame Modul; geprüft wird sie unten
  const termsBoxes = /<div class="d-terms">[\s\S]*?<\/dl><\/div>/g;
  const own = (html) => html.replace(roundNote, '').replace(termsBoxes, '');
  const notes = [];
  const boxes = [];
  withShared.forEach(([id, html], i) => {
    parts++;
    if (own(html) !== own(withoutShared[i][1])) differing.push(id);
    const note = roundNote.exec(html);
    if (note) notes.push(note[1]);
    boxes.push(...(html.match(termsBoxes) || []));
  });
  const germanBox = boxes.find((box) => !box.includes('Terms</div>') || /Seiten des Dreiecks|Innenwinkel|Fläche des/.test(box));
  checks.push({
    ok: boxes.length > 10 && !germanBox,
    text: `Englisch: Box „Begriffe“ in „Erklärt“ mit Titel „Terms“ und den englischen Texten aus js/terms.js (${boxes.length} Boxen)${germanBox ? ` – deutsch: ${germanBox.slice(0, 160)}` : ''}`,
  });
  checks.push({
    ok: parts > 20 && !differing.length && sharedLang() === 'en',
    text: `Englisch: TrigoBros schon übersetzte Titel und Texte bleiben in den gemeinsamen Modulen, wie sie sind (${parts} Ausgaben gleich mit und ohne gemeinsames Wörterbuch)${differing.length ? ` – anders: ${differing.join(', ')}` : ''}`,
  });
  const english = sharedEnglish[ROUNDING_NOTE];
  checks.push({
    ok: notes.length > 0 && notes.every((note) => note === english),
    text: `Englisch: Hinweis zu „≈“ aus dem gemeinsamen Wörterbuch („${english}“, ${notes.length} Ausgaben)`,
  });
  const title = step(1, 'Area', 'Heron', '');
  checks.push({ ok: title.includes('>Area<') && title.includes('Heron'), text: 'Englisch: step() lässt einen englischen Titel stehen' });
  setLanguage('de');
  return checks;
}

export async function testGroups() {
  const before = isUsingSystemLanguage() ? '' : currentLanguage();
  const groups = [];
  try {
    groups.push({ title: 'Gemeinsamer Teil: Module laden', checks: await loadChecks() });
    groups.push({ title: 'Gemeinsamer Teil: Sprache folgt der Sprachwahl von TrigoBro', checks: [...couplingChecks(), ...storageChecks()] });
    groups.push({ title: 'Gemeinsamer Teil: englisches Wörterbuch vollständig', checks: await dictionaryChecks() });
    groups.push({ title: 'Gemeinsamer Teil: keine doppelte Übersetzung', checks: noDoubleTranslationChecks() });
    groups.push({ title: 'Gemeinsamer Teil: Kopfzeile und Bedienung wie in allen Apps', checks: await shellChecks() });
    for (const group of shellGroups()) groups.push({ title: `Gemeinsamer Teil: ${group.title}`, checks: group.checks });
  } finally {
    setLanguage(before);
  }
  return groups;
}
