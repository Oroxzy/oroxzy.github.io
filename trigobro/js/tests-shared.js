// Tests des gemeinsamen Teils (web/shared/, Byte für Byte von StatiCulator Web) in TrigoBro Web: Jedes Modul darin
// lädt samt seinen Importen, und die Sprache der gemeinsamen Module (shared/i18n.js) folgt der Sprachwahl von
// TrigoBro (js/shared-lang.js). Ohne Browser lauffähig (node tools/run-web-tests.mjs) und in tests.html.
//
// Die gemeinsamen Tests von StatiCulator (shared/tests-*.js) laufen hier nicht mit: Sie prüfen Module, die nur
// StatiCulator und BeamSmith haben (Träger, Stützen, Profile, Holz) und die TrigoBro nicht übernimmt.
import { useLang, lang as sharedLang, t as sharedT, tr as sharedTr, LANG_KEY as SHARED_LANG_KEY } from '../shared/i18n.js';
import sharedEnglish from '../shared/i18n-en.js';
import { MODES } from '../shared/ui-prefs.js';
import { step, srcText, listText } from '../shared/steps.js';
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
  checks.push({ ok: isUsingSystemLanguage(), text: '„Systemsprache“ bleibt als Wahl erhalten (Auswahl zeigt wieder „System“)' });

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

// Eigener Speicher bleibt: TrigoBro speichert unter trigobro-web-language, nie unter dem Schlüssel von StatiCulator
function storageChecks() {
  const checks = [];
  checks.push({ ok: STORAGE_KEY === 'trigobro-web-language' && SHARED_LANG_KEY === 'baustatik-web-lang', text: `Speicher: TrigoBro ${STORAGE_KEY}, gemeinsame Apps ${SHARED_LANG_KEY}` });
  let store = null;
  try { store = !inNode && typeof localStorage !== 'undefined' ? localStorage : null; } catch { store = null; }
  if (store) {
    const before = { own: store.getItem(STORAGE_KEY), shared: store.getItem(SHARED_LANG_KEY) };
    const choice = isUsingSystemLanguage() ? '' : currentLanguage();
    setLanguage('en');
    const own = store.getItem(STORAGE_KEY);
    const shared = store.getItem(SHARED_LANG_KEY);
    setLanguage(choice);
    if (before.own === null) store.removeItem(STORAGE_KEY);
    checks.push({ ok: own === 'en' && shared === before.shared, text: `Sprachwechsel speichert nur unter ${STORAGE_KEY} (${own}); ${SHARED_LANG_KEY} bleibt ${before.shared === null ? 'leer' : before.shared}` });
  }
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
  withShared.forEach(([id, html], i) => {
    parts++;
    if (html !== withoutShared[i][1]) differing.push(id);
  });
  checks.push({
    ok: parts > 20 && !differing.length && sharedLang() === 'en',
    text: `Englisch: TrigoBros schon übersetzte Titel und Texte bleiben in den gemeinsamen Modulen, wie sie sind (${parts} Ausgaben gleich mit und ohne gemeinsames Wörterbuch)${differing.length ? ` – anders: ${differing.join(', ')}` : ''}`,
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
  } finally {
    setLanguage(before);
  }
  return groups;
}
