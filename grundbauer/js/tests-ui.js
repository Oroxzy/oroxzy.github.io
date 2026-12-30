// Tests der Oberfläche von Grundbauer Web ohne Browser (node tools/run-web-tests.mjs und tests.html): Link #m=,
// Datei .json, Unsinn im Link und in der Datei, Beispiele, Moduswechsel-Vorgaben, Rückgängig-Stapel, Ergebnis-HTML,
// Eigene Lösung prüfen und alle Texte der Oberfläche in Deutsch und Englisch (deutsche Reste im Englischen sind Fehler).
import {
  UI_TEXTS, uiTextTable, encodeLink, decodeLink, parseModelFile, modelFileText, fileKind, fileBaseName, HistoryStack,
  snapshotText, reviveSnapshot, agoText, exampleMenu, exampleModel, exampleTitle, contentKey, getPath, setPath,
  modeAssumptions, modeDeviations, switchMode, applyModeDefaults, modeNoticeHtml, modeDescription, modeName, fieldText,
  sheetCaseLocal, sheetCaseText, situationKey, situationLabel, compute, resultMessages, issueEntries, cardOfField, statusOf, sheetField,
  earthHtml, sheetHtml, wallHtml, ratioHtml, fallbackFigure, fbFont, fbMuted, countsText, layerColorIndex, LAYER_COLORS, fx,
  clampSplit, splitAt, stepSplit, splitColumns, stickyTop, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT,
  STORAGE_KEY, RECENT_KEY, NAME_KEY, OLD_THEME_KEY, WIDE_KEY, SPLIT_KEY, MODE_FIELDS, EXPORT_WIDTH, THEME_COLORS, themeColorFor, savedText,
  escSub, openErrorText, linkPayload, FORMAT_VERSION, MAX_FILE_BYTES, recentLabels, cleanModeRestore, parseSnapshot, intactExample,
  sheetProfileGaps, issueDomId, keepStyle, newModel, figureStyle, imageFont, verdictShown,
  ZOOM_MIN, ZOOM_MAX, ZOOM_STEPS, clampZoom, stepZoom, wheelZoom, zoomText, zoomFrameHeight,
  slopeHtml, fallbackSlopeFigure, slopeRatioOf, slopeAngleOf, slopeAngleText, slopeWideRow, SLOPE_NOTES, SLOPE_HINTS, resizeBerms, slopeOutline,
  slopePartHeight, slopeLengthShown, slopeAngleOfLength, applySlopeLevel, slopeLevels, slopeLevelShown, slopeLevelsOn, typeSlopeLevel,
  slopeMethodOptions, SLOPE_FIXED_FREQ, ownCirclePrefill, ownCircleHint, slopeOwnRows, slopeOwnSection,
  slopeFreeRows, slopeFreeSection, slopeGovernsName, toggleSlopeLayer, slopeHiddenList, fieldReadable,
  footingHtml, fallbackFootingFigure, footingVerdictHtml, FOOTING_NOTES, figureFitFor,
} from './app.js';
import { showsPartBar } from './solution-ui.js';
import { eavPlaced } from './verdict.js';
import { message, fieldPathText } from './messages.js';
import { judgeValue, selfCheckTargets, evaluateEntries, summaryText, groupTitle } from './self-check.js';
import { keepEntries } from '../shared/self-check.js';
import { parseNumber, fixed } from '../shared/format.js';
import { EXAMPLES } from './examples.js';
import { MODES, defaultModel, emptyModel, sanitizeModel, inputIssues, clone, modelKey, SKETCH_STYLES, DEFAULT_SKETCH_STYLE } from './model.js';
import { FIGURE_STYLE_DEFS } from './figure.js';
import * as earthPressure from './earth-pressure.js';
import * as retainingWall from './retaining-wall.js';
import { setLanguage, lang, LANGUAGE_KEY, OLD_LANGUAGE_KEY, adoptOldLanguage } from './i18n.js';
import { LANG_KEY, pickLang, lang as sharedLang, t as sharedT } from '../shared/i18n.js';
import { THEME_KEY, pickTheme } from '../shared/ui-prefs.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const plainText = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ').replace(/\s+/g, ' ');
const b64 = (text) => {
  let binary = '';
  new TextEncoder().encode(text).forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const throws = (fn) => {
  try {
    fn();
    return '';
  } catch (error) {
    return String(error && error.message) || 'error';
  }
};

// deutsche Wörter, die in der englischen Ausgabe nicht vorkommen dürfen (Umlaute oder typische Wörter)
const GERMAN = /[äöüÄÖÜß]|(?<![\p{L}])(?:der|das|und|nicht|ist|mit|oder|für|von|vom|zum|zur|ein|eine|einen|wird|sind|bis|bei|auf|aus|Schicht|Schichten|Sohle|Erddruck|Ruhedruck|Erdwiderstand|Spundwand|Stützmauer|Gelände|Tiefe|oben|unten|links|rechts|aktiv|passiv|Beiwert|Beiwerte|Wasserdruck|Grundwasser|Lösung|Werte|Wert|Eingabe|Eingaben|Aufgabe|Beispiel|Kippen|Gleiten|Sohldruck|Setzung|Vorgabe|Vorgaben|gesetzt|vorher|über|unter|kein|keine|keines|noch|bitte|siehe|zuerst|Länge|Wandlänge|Einbindetiefe|Kohäsion|Mindesterddruck|fortgesetzt|Seite|erfüllt|stimmt|fast|daneben|gestern|vor|Tagen|gerade|eben|verankert|unverankert|Fall|Fehler|folgt|Skizze|Stahl|Beton|glatt|GWS)(?![\p{L}])/u;
const germanIn = (text) => {
  const found = new Set();
  const re = new RegExp(GERMAN.source, 'gu');
  for (const m of String(text).matchAll(re)) found.add(m[0]);
  return [...found];
};

// ---------- Musterergebnisse nach dem Schema EP (docs/web/ARCHITEKTUR.md), damit die Tabellen ohne Rechenkern prüfbar sind

const part = (o = {}) => ({
  layerId: 0, nr: 1, piece: 0, top: 0, bottom: 2, h: 2, continued: false, gamma: 20, gammaEff: 20, wet: false, phi: 30, c: 0,
  alpha: 0, beta: 0, deltaRatio: 2 / 3, delta: 20, K: 0.279, Kexact: 0.27941, Kmin: null, sv: 10, eTop: 2.79, eBottom: 13.95,
  rect: 5.58, tri: 11.16, Egross: 16.74, sigmaC: 0, Ec: 0, net: null, min: null, governs: 'gross', E: 16.74, zRel: 1.222, z: 1.222,
  pTop: 2.79, pBottom: 13.95, ...o,
});

function mockEp() {
  const active = {
    kind: 'active', E: 61.42, Egross: 70, Ec: 8.58, z: 3.111, phiMean: 28.5,
    parts: [
      part(),
      part({ layerId: 1, nr: 2, piece: 1, aboveGws: true, top: 2, bottom: 3.5, h: 1.5, c: 8, governs: 'net', net: { top: -1.2, bottom: 6.4, E: 4.1, zRel: 1.1, tension: true, t0: 0.42 }, E: 4.1, z: 3.1, pTop: -1.2, pBottom: 6.4 }),
      part({ layerId: 1, nr: 2, piece: 2, top: 3.5, bottom: 7, h: 3.5, wet: true, continued: true, c: 8, Kmin: 0.202, governs: 'min', min: { top: 12, bottom: 20, E: 40.58, zRel: 1.85 }, E: 40.58, z: 5.4, pTop: 12, pBottom: 20 }),
    ],
  };
  const passive = { kind: 'passive', E: 123.456, Egross: 123.456, Ec: 0, z: 6.333, phiMean: 30, parts: [part({ layerId: 2, nr: 1, top: 5, bottom: 7, K: 4.0, eTop: 0, eBottom: 160, E: 123.456, z: 6.333, pTop: 0, pBottom: 160 })] };
  const water = { gws: 3.5, hw: 1.5, parts: [{ top: 3.5, bottom: 5, eTop: 0, eBottom: 15, E: 11.25, zRel: 1, z: 4.5 }, { top: 5, bottom: 7, eTop: 15, eBottom: 15, E: 30, zRel: 1, z: 6 }], E: 41.25, z: 5.59 };
  return {
    ok: true, errors: [], warnings: [], issues: [], mode: 'earth', H: 5, T: 2, gws: 3.5, bottomActive: 7, bottomPassive: 7,
    active, passive, atRest: null, water,
    polygon: {
      active: { Eh: 61.42, phiMean: 28.5, deltaRatio: 2 / 3, delta: 19, alpha: 0, theta: 19, Ev: 21.15, E: 64.96, withWater: true, Ehw: 102.67, Ewater: 41.25 },
      passive: { Eh: 123.456, phiMean: 30, deltaRatio: -1 / 3, delta: -10, alpha: 0, theta: -10, Ev: -21.77, E: 125.36, withWater: false, Ehw: 123.456, Ewater: 0 },
      atRest: null,
    },
    ratio: { Eph: 123.456, Eah: 61.42, value: 2.01, required: 1.35, ok: true },
  };
}

function mockSheet() {
  return {
    ok: true, errors: [], warnings: [], case: 3, phi: 30, gamma: 19, Hfict: 4.026, need: ['alpha', 'beta'], coef: { alpha: 1.95, beta: 0.82, delta: null },
    L: 7.65, Treq: 3.65, M: 169.4, A: NaN, W: { S240: 1059, S270: 941, S355: 706 },
    profiles: [{ series: 'Serie A', steel: 'S240', name: 'A 12', W: 1200, unit: 'cm³/m' }, { series: 'Serie A', steel: 'S355', name: 'A 8', W: 800, unit: 'cm³/m' }],
    hydraulic: { needed: true, hw: 2, Gp: 32, F: 1.6, Fmin: 1.78, ok: false, treq: 3.9, layers: [] }, Tgov: 3.9, length: 7.9,
  };
}

// Datei der App lesen (Node: Datei, Browser: fetch) – index.html für die data-l10n-Schlüssel, sw.js, tests.html
async function readWebFile(name) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const { readFileSync } = await import('node:fs');
      return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(`../${name}`, import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

const readIndexHtml = () => readWebFile('index.html');

async function tryImport(path) {
  try {
    return await import(path);
  } catch {
    return null;
  }
}

async function textGroup() {
  const checks = [];
  const table = uiTextTable();
  const keys = Object.keys(table);
  const same = new Set(['Name', 'System', 'Link', 'normal', 'Sepia']);
  const bad = keys.filter((key) => {
    const [de, en] = table[key];
    return !String(de || '').trim() || !String(en || '').trim() || (de === en && !same.has(de));
  });
  checks.push(check(!bad.length && keys.length > 80, `${keys.length} Texte der Oberfläche mit deutscher und englischer Fassung${bad.length ? ` – fehlt: ${bad.join(', ')}` : ''}`));
  const leftovers = keys.map((key) => [key, germanIn(table[key][1])]).filter(([, words]) => words.length);
  checks.push(check(!leftovers.length, `UI_TEXTS: keine deutschen Reste im Englischen${leftovers.length ? ` – ${leftovers.map(([k, w]) => `${k}: ${w.join(', ')}`).join('; ')}` : ''}`));
  const sharp = keys.filter((key) => /ß/.test(table[key][0]));
  checks.push(check(!sharp.length, `UI_TEXTS: Schweizer Schreibweise ohne ß${sharp.length ? ` – ${sharp.join(', ')}` : ''}`));
  const html = await readIndexHtml();
  if (html) {
    const used = new Set([...html.matchAll(/data-l10n(?:-title|-aria|-placeholder|-alt)?="([^"]+)"/g)].map((m) => m[1]));
    const missing = [...used].filter((key) => !table[key]);
    checks.push(check(used.size > 60 && !missing.length, `index.html: alle ${used.size} data-l10n-Schlüssel stehen in UI_TEXTS${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`));
    const unused = keys.filter((key) => !used.has(key) && !['pageTitle', 'wideTip', 'wideTipOff', 'wideOn', 'wideOff', 'wideSplitReset', 'epTitle', 'selfCheckHelpSlope', 'selfCheckHelpFooting', 'figureAriaSlope', 'figureAriaFooting'].includes(key));
    checks.push(check(!unused.length, `UI_TEXTS: kein Text ohne Platz in index.html${unused.length ? ` – ${unused.join(', ')}` : ''}`));
    const head = html.slice(0, html.indexOf('</head>'));
    const at = (text) => head.indexOf(text);
    checks.push(check(at("'baustatik-web-theme'") >= 0 && at("'grundbauer-web-theme'") > at("'baustatik-web-theme'"), 'index.html setzt das Farbschema vor dem ersten Zeichnen: baustatik-web-theme, sonst einmalig grundbauer-web-theme'));
    checks.push(check(at("'baustatik-web-lang'") >= 0 && at("'grundbauer-web-language'") > at("'baustatik-web-lang'") && head.includes('[?&]lang=(de|en)') && head.includes('i18n-wait'), 'index.html wählt die Sprache vor dem ersten Zeichnen: ?lang=, baustatik-web-lang, sonst einmalig grundbauer-web-language; Englisch wartet auf die Texte'));
    checks.push(check(/location\.hostname === 'oroxzy\.github\.io'/.test(html) && !html.includes("register('sw.js')"), 'Statistik nur auf oroxzy.github.io; den Service Worker meldet shared/sw-update.js an, nicht index.html'));
    checks.push(check(html.includes('<link rel="canonical" href="https://oroxzy.github.io/grundbauer/">'), 'index.html nennt die kanonische Adresse'));
  }
  const storageKeys = [STORAGE_KEY, RECENT_KEY, NAME_KEY, WIDE_KEY, SPLIT_KEY, OLD_THEME_KEY, OLD_LANGUAGE_KEY];
  checks.push(check(storageKeys.every((key) => key.startsWith('grundbauer-web-')) && new Set(storageKeys).size === storageKeys.length, 'Eigene Speicherschlüssel beginnen mit grundbauer-web- und sind verschieden'));
  checks.push(check(LANGUAGE_KEY === 'baustatik-web-lang' && LANGUAGE_KEY === LANG_KEY && THEME_KEY === 'baustatik-web-theme', 'Sprache und Farbschema unter den gemeinsamen Schlüsseln aller Apps (baustatik-web-lang, baustatik-web-theme)'));
  return { title: 'Oberfläche: Texte Deutsch und Englisch', checks };
}

function linkGroup() {
  const checks = [];
  const models = EXAMPLES.map((e) => sanitizeModel(clone(e.model)));
  const roundTrip = models.every((model) => modelKey(decodeLink(encodeLink(model)).model) === modelKey(model));
  checks.push(check(roundTrip, `Link #m=: alle ${models.length} Beispiele hin und zurück unverändert`));
  const m = defaultModel();
  m.title = 'Übung 3 – Stützmauer «Süd» ✓';
  m.gws = 2.5;
  m.sheetPile.coefAlpha = 1.95;
  m.sheetPile.coefFor = 'unverankert|Fall 1|phi 30';
  const code = encodeLink(m);
  checks.push(check(/^[A-Za-z0-9_-]+$/.test(code), 'Link ist base64url (nur Buchstaben, Ziffern, - und _)'));
  const back = decodeLink(code).model;
  checks.push(check(back.title === m.title && back.gws === 2.5 && back.sheetPile.coefAlpha === 1.95 && back.sheetPile.coefFor === m.sheetPile.coefFor, 'Link behält Titel mit Umlauten und Sonderzeichen, GWS und Beiwerte'));
  const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  checks.push(check(payload.v === 1 && payload.model && payload.model.H === 7, 'Link-Inhalt ist { v: 1, model }'));
  checks.push(check(decodeLink(b64(JSON.stringify(m))).model.H === 7, 'Link mit dem blossen Modell (ohne Hülle) wird gelesen'));
  checks.push(check(throws(() => decodeLink('%%%')) && throws(() => decodeLink(b64('kein json'))), 'Unsinn im Link: Fehler statt Absturz der Seite'));
  checks.push(check(throws(() => decodeLink(b64('[1,2,3]'))) === 'notModel' && throws(() => decodeLink(b64('{"x":1}'))) === 'notModel' && throws(() => decodeLink(b64('null'))) === 'notModel', 'Link ohne Modell (Liste, fremdes Objekt, null) wird abgelehnt'));
  const dirtyRead = decodeLink(b64(JSON.stringify({ v: 1, model: { mode: 'earth', H: '<script>', q: -5, layers: [{ h: 'x', side: 7 }, 3, null], view: { decimals: 99 }, wall: 'nein', sheetPile: [] } })));
  const dirty = dirtyRead.model;
  checks.push(check(dirty.mode === 'earth' && dirty.H === 5 && dirty.layers.length === 1 && dirty.layers[0].side === 'active' && dirty.view.decimals === 4 && typeof dirty.wall.hW === 'number' && dirty.sheetPile.soil === 'fine', 'Link mit Unsinn in den Feldern: sanitizeModel liefert ein vollständiges Modell'));
  const replaced = dirtyRead.warnings.find((w) => w.code === 'fileValuesReplaced');
  checks.push(check(!!replaced && ['H', 'layers.0.h', 'layers.0.side', 'layers.1', 'wall', 'sheetPile'].every((f) => replaced.params.fields.includes(f)) && !replaced.params.fields.includes('q'),
    'Link: ersetzte oder weggelassene Angaben werden gemeldet (H, Schicht, wall …), Werte ausserhalb der Grenzen nicht (die zeigt das Feld)'));
  checks.push(check(message(replaced).includes('Schicht 1: h') && message(replaced).startsWith('Unbrauchbare Angaben'), `Meldung nennt die Felder lesbar: ${message(replaced)}`));
  // Befund 2: fremdes JSON ist keine Aufgabe
  const foreign = [{ mode: 'dark', theme: 1 }, { H: 'abc' }, { layers: [1, 2, 3] }, { mode: 'hack', layers: [] }, { mode: 'x' },
    { app: 'StatiCulator', v: 1, model: { mode: 'earth', H: 3, layers: [] } }];
  checks.push(check(foreign.every((data) => throws(() => decodeLink(b64(JSON.stringify(data)))) === 'notModel' && throws(() => parseModelFile(JSON.stringify(data))) === 'notModel'),
    'Fremdes JSON (falscher oder fehlender Modus, keine Liste layers, andere App) wird in Link und Datei abgelehnt'));
  checks.push(check(decodeLink(b64(JSON.stringify({ app: 'Grundbauer', v: 1, model: { H: 4 } }))).model.H === 4 && decodeLink(b64(JSON.stringify({ mode: 'wall', layers: [] }))).model.mode === 'wall',
    'Eigenes Kennzeichen oder gültiger Modus mit Liste layers genügt'));
  checks.push(check(openErrorText('notModel').includes('keine Grundbauer-Aufgabe') && openErrorText('notModel', 'link').includes('keine Grundbauer-Aufgabe') && openErrorText('notJson').includes('keine Grundbauer-Aufgabe'),
    'Meldung: „keine Grundbauer-Aufgabe“ (Datei und Link)'));
  // Befund 3: neuere Version
  checks.push(check(throws(() => decodeLink(b64(JSON.stringify({ v: 2, model: m })))) === 'newerVersion' && throws(() => parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 2, model: m }))) === 'newerVersion'
    && throws(() => parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: { ...m, v: 3 } }))) === 'newerVersion' && FORMAT_VERSION === 1,
    'Link oder Datei aus einer neueren Version (v > 1) wird abgelehnt'));
  checks.push(check(openErrorText('newerVersion').includes('neueren Version von Grundbauer') && openErrorText('newerVersion', 'link').startsWith('Der Link stammt aus einer neueren Version von Grundbauer'),
    'Meldung: „stammt aus einer neueren Version von Grundbauer“'));
  // Befund 10: alles ab dem ersten fremden Zeichen fällt weg
  checks.push(check(linkPayload(`${code}&utm_source=x`) === code && linkPayload(`${code}.`) === code && linkPayload(`${code} `) === code && linkPayload(`${code}%20`) === code && linkPayload(null) === '',
    'Link: Anhang ab dem ersten Zeichen ausserhalb von base64url fällt weg'));
  checks.push(check(decodeLink(`${code}&fbclid=abc`).model.title === m.title && decodeLink(`${code})`).model.gws === 2.5, 'Link mit Anhang (Satzzeichen, Tracking) wird trotzdem gelesen'));
  setLanguage('en', { store: false });
  const enTexts = ['notModel', 'notJson', 'newerVersion', 'tooLarge', 'readError'].map((c) => openErrorText(c)).concat(openErrorText('notModel', 'link'), openErrorText('newerVersion', 'link'));
  setLanguage('de', { store: false });
  checks.push(check(enTexts[0].includes('not a Grundbauer task') && enTexts[2].includes('newer version of Grundbauer') && !germanIn(enTexts.join(' ')).length, 'Meldungen zu Datei und Link auch englisch'));
  checks.push(check(inputIssues(dirty).some((issue) => issue.field === 'q') && inputIssues(dirty).some((issue) => issue.field === 'layer.h'), 'Werte ausserhalb der Grenzen bleiben sichtbar (Eingabeprüfung meldet sie)'));
  return { title: 'Oberfläche: Link', checks };
}

async function fileGroup() {
  const checks = [];
  const models = EXAMPLES.map((e) => sanitizeModel(clone(e.model)));
  const ok = models.every((model) => {
    const read = parseModelFile(modelFileText(model));
    return read.kind === 'json' && modelKey(read.model) === modelKey(model);
  });
  checks.push(check(ok, `Datei .json: alle ${models.length} Beispiele hin und zurück unverändert`));
  const data = JSON.parse(modelFileText(models[0]));
  checks.push(check(data.app === 'Grundbauer' && data.v === 1 && data.model.layers.length === 2, 'Datei-Inhalt ist { app: "Grundbauer", v: 1, model }'));
  checks.push(check(parseModelFile(`﻿${modelFileText(models[1])}\n`).model.gws === 3.5, 'Datei mit BOM und Leerzeile am Ende wird gelesen'));
  checks.push(check(parseModelFile(JSON.stringify(models[2])).model.T === 2.5, 'Datei mit dem blossen Modell wird gelesen'));
  checks.push(check(throws(() => parseModelFile('kein json')) === 'notJson' && throws(() => parseModelFile('')) === 'notJson', 'Datei ohne JSON: Fehler notJson'));
  checks.push(check(throws(() => parseModelFile('[]')) === 'notModel' && throws(() => parseModelFile('{"a":1}')) === 'notModel' && throws(() => parseModelFile('42')) === 'notModel', 'Datei ohne Modell: Fehler notModel'));
  // Dateien der früheren Desktop-App (.erdinator) öffnet die App nicht mehr (Entscheid vom 10.12.2026)
  const desktopJson = JSON.stringify({ format: 'ErdinatorProject', version: 1 });
  checks.push(check(throws(() => parseModelFile(desktopJson)) === 'notModel' && throws(() => parseModelFile('ERDINATOR-PROJEKT\nFormat-Version: 1\nPayload: JSON\n\n{}')) === 'notJson'
    && !/erdinator|desktop/i.test(openErrorText('notJson') + openErrorText('notModel')), 'Datei der früheren Desktop-App: abgelehnt wie jede fremde Datei, Meldung ohne .erdinator'));
  checks.push(check(fileKind('a.JSON') === 'json' && fileKind('Übung.erdinator') === '' && fileKind('x.txt') === '', 'Dateiart aus der Endung'));
  checks.push(check(fileBaseName('  Übung 3: Stützmauer/Süd ') === 'Übung_3_Stützmauer_Süd' && fileBaseName('') === 'grundbauer', 'Dateiname aus dem Titel'));
  // Befund 9: Buchstaben aller Sprachen, keine führenden Punkte, keine reservierten Windows-Namen
  checks.push(check(fileBaseName('Ελληνικά τοίχος') === 'Ελληνικά_τοίχος' && fileBaseName('擁壁 3') === '擁壁_3' && fileBaseName('Łódź Ørsted') === 'Łódź_Ørsted',
    'Dateiname: Buchstaben und Ziffern aller Sprachen bleiben'));
  checks.push(check(fileBaseName('.htaccess') === 'htaccess' && fileBaseName('...') === 'grundbauer' && fileBaseName('-x-') === 'x', 'Dateiname: keine führenden Punkte (versteckte Datei)'));
  checks.push(check(fileBaseName('CON') === '_CON' && fileBaseName('nul') === '_nul' && fileBaseName('com1.txt') === '_com1.txt' && fileBaseName('LPT9') === '_LPT9' && fileBaseName('Console') === 'Console',
    'Dateiname: unter Windows reservierte Namen werden umgangen'));
  checks.push(check(Array.from(fileBaseName('ä'.repeat(80))).length === 60 && fileBaseName('😀 Mauer') === 'Mauer', 'Dateiname: höchstens 60 Zeichen, Bildzeichen fallen weg'));
  // Befund 8: Grösse, abgeschnittene Schichten, ersetzte Werte
  checks.push(check(MAX_FILE_BYTES === 2097152 && throws(() => parseModelFile(' '.repeat(MAX_FILE_BYTES + 1))) === 'tooLarge' && openErrorText('tooLarge').includes('2 MB'), 'Datei über 2 MB: abgelehnt wie .erdinator'));
  const many = { ...models[0], layers: Array.from({ length: 33 }, (_, i) => ({ id: i, side: 'active', h: 1, gamma: 20, phi: 30, c: 0, ME: null })) };
  const cut = parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: many }));
  const cutNote = cut.warnings.find((w) => w.code === 'fileLayersTruncated');
  checks.push(check(cut.model.layers.length === 30 && !!cutNote && message(cutNote).includes('33 Bodenschichten') && message(cutNote).includes('ersten 30'), `Mehr als 30 Schichten: Hinweis beim Kürzen (${cutNote ? message(cutNote) : '–'})`));
  checks.push(check(parseModelFile(modelFileText(models[0])).warnings.length === 0, 'Eigene Datei ohne Hinweise'));
  const odd = parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: { ...models[0], H: 'viel', delta: '5/7', wall: { ...models[0].wall, bR: 'x' } } }));
  const oddFields = (odd.warnings.find((w) => w.code === 'fileValuesReplaced') || { params: { fields: [] } }).params.fields;
  checks.push(check(oddFields.includes('H') && oddFields.includes('delta') && oddFields.includes('wall.bR'), `Unbrauchbare Werte werden gemeldet statt still ersetzt (${oddFields.join(', ')})`));
  return { title: 'Oberfläche: Datei', checks };
}

async function exampleGroup() {
  const checks = [];
  const ids = EXAMPLES.map((e) => e.id);
  checks.push(check(EXAMPLES.length >= 7 && new Set(ids).size === ids.length, `${EXAMPLES.length} Beispiele mit eindeutiger ID`));
  checks.push(check(EXAMPLES.every((e) => e.title && e.titleEn && e.title !== e.titleEn && e.groupTitle && e.groupTitleEn), 'Jedes Beispiel hat Titel und Gruppe in beiden Sprachen'));
  const dirty = EXAMPLES.filter((e) => inputIssues(sanitizeModel(clone(e.model))).length).map((e) => e.id);
  checks.push(check(!dirty.length, `Beispiele ohne Eingabefehler${dirty.length ? ` – ${dirty.join(', ')}` : ''}`));
  const changed = EXAMPLES.filter((e) => JSON.stringify(sanitizeModel(clone(e.model))) !== JSON.stringify(e.model)).map((e) => e.id);
  checks.push(check(!changed.length, `Beispiele sind vollständige Modelle (sanitizeModel ändert nichts)${changed.length ? ` – ${changed.join(', ')}` : ''}`));
  checks.push(check(modelKey(EXAMPLES[0].model) === modelKey(defaultModel()), 'Erstes Beispiel ist das Startbeispiel der Desktop-App'));
  for (const mode of MODES) checks.push(check(EXAMPLES.some((e) => e.model.mode === mode), `Beispiel für den Modus ${mode}`));
  const sheets = EXAMPLES.filter((e) => e.model.mode === 'sheetPile');
  checks.push(check(sheets.length >= 2 && sheets.some((e) => e.model.sheetPile.anchored) && sheets.some((e) => !e.model.sheetPile.anchored), 'Spundwand unverankert und verankert'));
  checks.push(check(sheets.every((e) => e.model.sheetPile.coefAlpha === null && e.model.sheetPile.coefBeta === null && e.model.sheetPile.coefDelta === null && e.model.delta === '1/3' && e.model.alpha === 0 && e.model.beta === 0), 'Spundwand-Beispiele: Beiwerte leer (kommen aus der eigenen Unterlage), δ/φ = 1/3, α = β = 0'));
  // die mehrfach verankerte Wand (Durchlaufträger) darf geschichtet sein, die Tabelle Kap. 8 nicht
  const table = sheets.filter((e) => e.model.sheetPile.method === 'kap8');
  checks.push(check(table.length >= 4 && table.every((e) => e.model.layers.length === 1 && e.model.layers[0].c === 0), 'Spundwand-Beispiele nach Kap. 8: ein gleichmässiger Boden ohne Kohäsion'));
  const beams = sheets.filter((e) => e.model.sheetPile.method === 'beam');
  checks.push(check(beams.length >= 1 && beams.every((e) => e.model.layers.length > 1 && e.model.sheetPile.anchors.length > 1 && e.model.layers.every((l) => l.c === 0)), 'Spundwand-Beispiel mehrfach verankert: mehrere Schichten und Ankerlagen'));
  checks.push(check(EXAMPLES.some((e) => e.model.gws !== null && e.model.layers.some((l) => l.c > 0)), 'Beispiel mit Kohäsion und Grundwasser'));
  checks.push(check(EXAMPLES.some((e) => e.model.mode === 'earth' && e.model.T > 0 && e.model.layers.some((l) => l.side === 'passive')), 'Beispiel mit passiver Seite'));
  const menu = exampleMenu(EXAMPLES);
  checks.push(check(menu.length === 5 && menu.reduce((sum, g) => sum + g.items.length, 0) === EXAMPLES.length, 'Beispielmenü in fünf Gruppen (Erddruck, Spundwand, Stützmauer, Böschung, Fundament)'));
  setLanguage('en', { store: false });
  const en = exampleModel(EXAMPLES[1]).title;
  setLanguage('de', { store: false });
  const de = exampleModel(EXAMPLES[1]).title;
  checks.push(check(en === EXAMPLES[1].titleEn && de === EXAMPLES[1].title && exampleTitle(EXAMPLES[0]) === EXAMPLES[0].title, 'Beispieltitel in der Sprache der Oberfläche'));
  const a = exampleModel(EXAMPLES[0]);
  const b = clone(a);
  b.title = 'anders';
  checks.push(check(contentKey(a) === contentKey(b) && contentKey(a) !== contentKey(exampleModel(EXAMPLES[1])), '„Unverändertes Beispiel“ hängt nicht am Titel'));
  const styled = SKETCH_STYLES.map((style) => {
    const copy = clone(a);
    copy.view.style = style;
    return copy;
  });
  const legacy = clone(a);
  delete legacy.view.style;
  legacy.view.hatch = true;
  const styledAs = (style) => styled[SKETCH_STYLES.indexOf(style)];
  checks.push(check(styled.every((m) => contentKey(m) === contentKey(a)) && styled.map((m) => m.view.style).join() === 'simple,hatch,book,sepia,accent' && contentKey(legacy) === contentKey(a),
    '„Unverändertes Beispiel“ und „Zuletzt“ hängen nicht am Stil der Skizze (auch nicht am alten Haken hatch)'));
  const keptAll = SKETCH_STYLES.map((style, i) => keepStyle(exampleModel(EXAMPLES[1]), styled[i]));
  checks.push(check(keptAll.every((m, i) => m.view.style === SKETCH_STYLES[i] && figureStyle(m) === SKETCH_STYLES[i] && intactExample(m, EXAMPLES[1].id))
    && keepStyle(exampleModel(EXAMPLES[1]), null).view.style === 'hatch' && keepStyle(exampleModel(EXAMPLES[1]), { view: { style: 'aquarell' } }).view.style === 'hatch'
    && keepStyle(emptyModel(), styledAs('accent')).view.style === 'accent' && keepStyle(emptyModel(), styledAs('book')).view.style === 'book'
    && keepStyle(emptyModel(), styledAs('sepia')).view.style === 'sepia',
    'Beispielwechsel, „Neu“ und „Zuletzt“ übernehmen den Stil (Einfach, Schraffur, Lehrbuch, Sepia, Tusche); das Beispiel gilt weiter als unverändert'));
  const freshSheet = newModel({ mode: 'sheetPile', view: { style: 'accent' } });
  const freshWall = newModel({ mode: 'wall', view: { style: 'simple' } });
  checks.push(check(freshSheet.mode === 'sheetPile' && freshSheet.q === 10 && freshSheet.view.style === 'accent' && freshSheet.layers.length === 0
    && freshWall.mode === 'wall' && freshWall.q === 0 && newModel(null).mode === 'earth' && newModel({ mode: 'x' }).q === 0,
  '„Neu“: Modus und Stil bleiben, Spundwand beginnt mit q = 10 kN/m² (Beiwerte Kap. 8), sonst q = 0'));
  checks.push(check(figureStyle({ view: { style: 'gibtsnicht' } }) === 'hatch' && figureStyle({ view: { hatch: true } }) === 'hatch' && figureStyle(null) === 'hatch',
    'Unbekannter oder fehlender Stil zeichnet die Skizze im Standard-Stil „Schraffur“'));
  const figures = EXAMPLES.map((e) => fallbackFigure(sanitizeModel(clone(e.model))));
  checks.push(check(figures.every((svg) => svg.startsWith('<svg') && svg.endsWith('</svg>') && !/NaN|undefined|Infinity/.test(svg)), 'Vorläufige Skizze für alle Beispiele ohne NaN/undefined'));
  {
    // Vorläufige Skizzen (Änderungsprüfung 20.12.2026, Runden 15 bis 18): Die Schrift richtet sich nach der gezeigten Breite der
    // Skizze (fbFont), und mit ihr rechnen Lage und Ausweichen. Jede Skizze wird bei mehreren Breiten gezeichnet und mit genau
    // ihrer Schrift gemessen (Textbreite 0.5 · Schrift je Zeichen, Grössen aus --gb-fb und --gb-fbm): ganz im Bild; kein Text auf
    // einem anderen; Schichtangaben nicht auf Schichtgrenzen oder der Wasserlinie und links nicht über die Masslinie T; H über
    // dem Gelände vor dem Fuss und am Bildschirm einzeilig; β nicht auf der Masslinie H; b an der Sohle, nur an Stellen
    // verschoben, wo die Zahl frei ist, nie auf ihrer Masslinie; „t = …“ nicht von Linien durchgestrichen (Runde 19)
    const SHOWN = [266, 300, 340, 400, 455, 520, 600, 720, 900, 1366];
    const boxesOf = (svg, F) => [...svg.matchAll(/<text([^>]*)>(.*?)<\/text>/g)].flatMap((m) => {
      const at = (key) => Number((m[1].match(new RegExp(`(?:^| )${key}="([-0-9.]+)"`)) || [])[1]);
      const cls = (m[1].match(/class="([^"]*)"/) || [])[1] || '';
      const Fm = Number((svg.match(/--gb-fbm: ([\d.]+)px/) || [])[1]);
      const fs = /gb-fig-muted/.test(cls) ? Fm : /gb-fig-in/.test(cls) ? 0.96 * F : F;
      const anchor = (m[1].match(/text-anchor="(\w+)"/) || [])[1] || 'start';
      const dy = Number((m[1].match(/ dy="([\d.]+)em"/) || [])[1] || 0) * fs;
      return m[2].split(/<tspan(?=[^>]* x=)/).map((part, k) => {
        const text = part.replace(/^[^>]*>/, '').replace(/<[^>]*>/g, '').replace(/​/g, '');
        const w = 0.5 * fs * text.length;
        const x0 = anchor === 'end' ? at('x') - w : anchor === 'middle' ? at('x') - w / 2 : at('x');
        const base = at('y') + dy + k * 1.1 * fs;
        // Unterlänge nur bei Zeichen, die eine haben (g, j, p, q, y, γ, φ, β, μ, Klammern, Komma)
        return { cls, text, base, x0, x1: x0 + w, y0: base - 0.72 * fs, y1: base + (/[gjpqyγφβμ(),;]/.test(text) ? 0.2 : 0.03) * fs };
      });
    });
    const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const crossed = (t, ly) => ly > t.y0 + 0.5 && ly < t.y1 - 0.5;
    const edgesOf = (svg) => [...svg.matchAll(/<rect class="gb-fig-layer" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)]
      .flatMap((m) => [Number(m[2]), Number(m[2]) + Number(m[4])].map((y) => ({ y, x0: Number(m[1]), x1: Number(m[1]) + Number(m[3]) })));
    const waterOf = (svg) => [...svg.matchAll(/class="gb-fig-water" d="M[-\d.]+ ([-\d.]+)H/g)].map((m) => Number(m[1]));
    const bad = [];
    const ex = (id) => sanitizeModel(clone(EXAMPLES.find((e) => e.id === id).model));
    const layersOf = (rows) => rows.map(([side, h, gamma, phi, c], id) => ({ id, side, h, gamma, phi, c, ME: null }));
    const inImage = (name, svg, F) => {
      const [W, Hh] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
      for (const t of boxesOf(svg, F)) if (t.x0 < 0 || t.x1 > W || t.y0 < 0 || t.y1 > Hh) bad.push(`${name}, Schrift ${F.toFixed(1)}: „${t.text}“ ragt hinaus`);
    };
    checks.push(check(fbFont(266) === 32 && fbFont(720) === 12.5 && fbFont(null) === 12.5 && fbFont(432) === 20 && fbFont(150) === 32
      && fbMuted(32) === 32 && Math.abs(fbMuted(20) - 18.4) < 1e-9
      && SHOWN.every((w) => /--gb-fb: [\d.]+px; --gb-fbm: [\d.]+px/.test(fallbackFigure(ex('spundwand-anker'), { width: w }))), 'Vorläufige Skizze: Schrift aus der gezeigten Breite (fbFont), grau bei der grössten gleich gross (fbMuted)'));
    for (const code of ['de', 'en']) {
      const before = lang();
      setLanguage(code, { store: false });
      try {
        const wall = (extra) => sanitizeModel({ ...ex('spundwand-anker'), ...extra });
        const walls = [
          ['dünne Schichten', wall({ H: 6, T: 4, gws: 2.5, layers: layersOf(Array.from({ length: 10 }, () => ['active', 1, 19.5, 27.5, 12.5])) })],
          ['GWS in dünner Schicht', wall({ H: 14.25, T: 5.5, gws: 5.4, layers: layersOf([['active', 4.5, 20.5, 22.5, 0], ['active', 1.3, 18, 30, 0], ['active', 1.5, 19, 35, 22.5], ['passive', 0.6, 19.5, 40, 0]]) })],
          ['passive Schicht neben T', wall({ H: 6.25, T: 4.25, q: 120, gws: 0.2, layers: layersOf([['active', 5.7, 22, 22.5, 10], ['active', 1.5, 21, 27.5, 5], ['passive', 1.7, 17, 25, 2.5]]) })],
          ['passive Schicht 3 m', wall({ H: 7, T: 1.5, gws: null, layers: layersOf([['active', 10, 20, 30, 0], ['passive', 3, 19, 27.5, 10]]) })],
          ['GWS in 0.8-m-Schicht', wall({ H: 3, T: 1, gws: 0.4, layers: layersOf([['active', 0.8, 18, 30, 0], ['active', 8, 20, 32.5, 0]]) })],
          ['GWS in 0.6-m-Schicht', wall({ gws: 1.1, layers: layersOf([['active', 0.4, 18, 30, 0], ['active', 0.4, 19, 32.5, 0], ['active', 0.6, 20, 27.5, 0], ['active', 7, 20, 32.5, 0]]) })],
          ['passive Schichten 2 und 4 m', wall({ H: 6, T: 4, gws: 6, layers: layersOf([['active', 12, 20, 30, 0], ['passive', 2, 19, 27.5, 0], ['passive', 4, 20, 32.5, 0]]) })],
          ['tief mit c', wall({ H: 30, T: 25, gws: null, layers: layersOf([['active', 60, 20, 30, 0], ['passive', 30, 19.5, 27.5, 12.5]]) })],
          // Runde 20: hohe Wand mit kleinem T (englisch „excavation level“ auf „T = …“), GWS unter der Sohle, kleines H und T, GWS 0 mit Auflast
          ['hoch, T klein', wall({ H: 25, T: 0.5, gws: 0, beta: 10, layers: layersOf([['active', 1, 19.5, 37.5, 0], ['active', 15, 21, 30, 12.5], ['active', 20, 18, 30, 12.5], ['passive', 0.2, 21, 30, 0], ['passive', 3, 20, 30, 0]]) })],
          ['GWS unter der Sohle', wall({ H: 4, T: 4, q: 5, gws: 6, layers: layersOf([['active', 4, 19.5, 30, 0], ['active', 4, 20.5, 27.5, 10], ['passive', 1, 19.5, 27.5, 15.5], ['passive', 1, 20.5, 22.5, 20], ['passive', 2, 21, 35, 0]]) })],
          ['H und T klein', wall({ H: 2, T: 0.5, q: 0, gws: 0.2, layers: layersOf([['active', 0.3, 19, 30, 0], ['active', 3, 20, 25, 8], ['passive', 0.5, 20, 30, 0]]) })],
          ['GWS 0 mit Auflast', wall({ H: 5, T: 2.5, q: 10, gws: 0, layers: layersOf([['active', 3, 19, 30, 0], ['active', 4.5, 20, 32.5, 0], ['passive', 2.5, 20, 32.5, 0]]) })],
          // Runde 21: fallendes Gelände mit GWS nahe OK Gelände, kleines T mit passiven Schichten, sehr kleines H
          ['fallendes Gelände', wall({ H: 6, T: 3, beta: -25, q: 10, gws: 0.4, layers: layersOf([['active', 0.5, 19, 30, 0], ['active', 10, 20, 32.5, 0], ['passive', 3, 20, 32.5, 0]]) })],
          ['T klein, passive Schichten', wall({ H: 4.5, T: 0.5, q: 0, gws: null, layers: layersOf([['active', 2, 19, 30, 0], ['active', 8, 20, 32.5, 0], ['passive', 0.2, 20, 30, 0], ['passive', 3, 21, 35, 0]]) })],
          ['H sehr klein', wall({ H: 0.5, T: 0.5, q: 2.5, gws: 0.25, layers: layersOf([['active', 0.3, 19, 30, 0], ['active', 3, 20, 32.5, 0]]) })],
          // Runde 22: Kote weit weg von ihrer Linie (steigendes Gelände), Gelände durch die Kote (fallendes Gelände, grosse Auflast)
          ['steigendes Gelände, GWS tief', wall({ H: 3, T: 0.5, beta: 20, q: 10, gws: 3.3, layers: layersOf([0.3, 0.3, 0.3, 0.4, 0.5, 0.6, 10].map((h) => ['active', h, 19, 30, 0]).concat([['passive', 3, 20, 32.5, 0]])) })],
          ['fallendes Gelände, grosse Auflast', wall({ H: 0.3, T: 0.5, beta: -15, q: 1234.5, gws: 0.15, layers: layersOf([['active', 0.2, 19, 30, 0], ['active', 5, 20, 32.5, 0], ['passive', 3, 20, 32.5, 0]]) })],
        ];
        const sm = ex('stuetzmauer');
        sm.wall.bR = 1e9;
        sm.gws = 2;
        walls.push(['Stützmauer GWS 2', sm]);
        const sm2 = ex('stuetzmauer');
        sm2.wall.bR = 1e9;
        Object.assign(sm2, { H: 2, gws: 0.3, layers: layersOf([['active', 0.6, 18, 30, 0], ['active', 8, 20, 32.5, 0]]) });
        walls.push(['Stützmauer GWS 0.3', sanitizeModel(sm2)]);
        for (const [name, m] of walls) {
          for (const shown of SHOWN) {
            const F = fbFont(shown);
            const svg = fallbackFigure(m, { T: m.mode === 'wall' ? null : m.T, width: shown });
            inImage(`Wand ${name}, ${code}`, svg, F);
            const all = boxesOf(svg, F);
            const edges = edgesOf(svg);
            all.forEach((t, i) => { const o = all.find((x, j) => j > i && overlap(t, x)); if (o) bad.push(`Wand ${name}, ${code}, ${shown} px: „${t.text}“ auf „${o.text}“`); });
            // GWS am Gelände heisst „±0 m“ wie in der fertigen Skizze (Änderungsprüfung 21.12.2026: „−0 m“)
            if (/[−-]0 m</.test(svg)) bad.push(`Wand ${name}, ${code}, ${shown} px: Kote „−0 m“`);
            for (const t of all.filter((x) => /gb-fig-in/.test(x.cls))) {
              const edge = edges.find((e) => crossed(t, e.y) && e.x0 < t.x1 && t.x0 < e.x1);
              if (edge) bad.push(`Wand ${name}, ${code}, ${shown} px: Schichtgrenze durch „${t.text}“`);
              if (waterOf(svg).some((ly) => crossed(t, ly))) bad.push(`Wand ${name}, ${code}, ${shown} px: Wasserlinie durch „${t.text}“`);
              if (t.x1 < 300 && t.x1 > 270) bad.push(`Wand ${name}, ${code}, ${shown} px: „${t.text}“ über der Masslinie T`);
            }
            // „T = …“ nicht von der Sohlenlinie durchgestrichen, GWS-Kote nicht auf den Lastpfeilen (Runde 20)
            const sole = Number((svg.match(/class="gb-fig-ground" d="M24 ([-\d.]+)H/) || [])[1]);
            const tt = all.find((x) => /^T = /.test(x.text));
            if (tt && crossed(tt, sole)) bad.push(`Wand ${name}, ${code}, ${shown} px: Sohlenlinie durch „${tt.text}“`);
            if (tt && tt.y0 < sole - 0.5) bad.push(`Wand ${name}, ${code}, ${shown} px: „${tt.text}“ über der Sohlenlinie`);
            // GWS-Kote und Schichtangaben rechts nicht vom (schrägen) Gelände durchgestrichen
            const gp = svg.match(/class="gb-fig-ground" d="M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)"/).slice(1).map(Number);
            const gAt = (x) => gp[1] + ((gp[3] - gp[1]) * (Math.min(gp[2], Math.max(gp[0], x)) - gp[0])) / (gp[2] - gp[0]);
            for (const x of all.filter((o) => o.x0 > gp[0] && /^(GWS|GWL) |^\d+:/.test(o.text))) {
              const [a, b] = [gAt(x.x0), gAt(x.x1)];
              if (Math.max(a, b) > x.y0 + 0.5 && Math.min(a, b) < x.y1 - 0.5) bad.push(`Wand ${name}, ${code}, ${shown} px: Gelände durch „${x.text}“`);
            }
            const heads = [...svg.matchAll(/class="gb-fig-load" d="M([-\d.]+) ([-\d.]+)v18"/g)].map((h) => ({ x0: Number(h[1]) - 4, x1: Number(h[1]) + 4, y0: Number(h[2]), y1: Number(h[2]) + 24 }));
            const kw = all.find((x) => /^(GWS|GWL) /.test(x.text));
            // Kote an ihrer Wasserlinie; bei fallendem Gelände darf sie unter das Gelände ausweichen, höchstens 2.5 Schriften tief
            const wy = (svg.match(/class="gb-fig-water" d="M[-\d.]+ ([-\d.]+)/) || [])[1];
            if (kw && wy !== undefined && Math.max(0, kw.y0 - Number(wy), Number(wy) - kw.y1) > (gp[3] > gp[1] + 0.5 ? 2.5 * F : 0.6 * F + 6)) bad.push(`Wand ${name}, ${code}, ${shown} px: GWS-Kote weit weg von ihrer Wasserlinie`);
            if (kw && heads.some((h) => overlap(kw, h))) bad.push(`Wand ${name}, ${code}, ${shown} px: GWS-Kote auf den Lastpfeilen`);
          }
        }
        const slope = (H, angle, extra = {}) => { const m = ex('boeschung-gws-auflast'); Object.assign(m, { H, ...extra }); Object.assign(m.slope, { angle, Freq: 0, berms: [] }); return sanitizeModel(m); };
        for (const [name, m] of [['sehr flach', slope(12.5, 5, { q: 123.5, gws: 8 })], ['Hang', slope(22.75, 14, { q: 0, gws: 1 })], ['flach ohne H', slope(NaN, 5)],
          ['flach', slope(12.5, 10, { q: 20, gws: 8 })], ['flach mit Auflast', slope(12.5, 11.3, { q: 100 })], ['steil', slope(3, 80, { q: 123.5, gws: null })], ['5° ohne Auflast', slope(6, 5, { q: 0, gws: null })], ['β 95 (ungültig)', slope(6, 95, { q: 20, gws: null })],
          ['Berme, β 120 (ungültig)', slope(6, 120, { q: 0, gws: null, berms: [{ z: 2, b: 3, angle: 120 }] })], ['Berme, β 85', slope(5, 85, { q: 0, gws: null, berms: [{ z: 2, b: 2, angle: 85 }] })]]) {
          for (const shown of SHOWN) {
            const F = fbFont(shown);
            const svg = fallbackSlopeFigure(m, { width: shown });
            inImage(`Böschung ${name}, ${code}`, svg, F);
            const foot = Number(svg.match(/class="gb-fig-ground" d="M[-\d.]+ ([-\d.]+)/)[1]);
            const dimm = svg.match(/class="gb-fig-dim" d="M([-\d.]+) ([-\d.]+)V([-\d.]+)/).slice(1).map(Number);
            const all = boxesOf(svg, F);
            const hs = all.filter((t) => /^H =|^[-–\d.]+ m$|^–$/.test(t.text) && t.x1 <= dimm[0]);
            if (hs.some((t) => t.y1 > foot - 1)) bad.push(`Böschung ${name}, ${code}, ${shown} px: Text H auf dem Gelände vor dem Fuss`);
            if (shown >= 900 && name === 'flach' && !(hs.length === 1 && hs[0].text === 'H = 12.5 m')) bad.push(`Böschung flach, ${code}, ${shown} px: „H = 12.5 m“ nicht in einer Zeile`);
            const beta = all.find((t) => t.text.startsWith('β = '));
            // β nicht auf der Böschungslinie (Runde 23: bei 5° lag die Unterlänge von β darauf)
            const gpts = (svg.match(/class="gb-fig-ground" d="M([^"]+)"/) || [0, ''])[1].split('L').map((p) => p.trim().split(/\s+/).map(Number));
            if (beta) for (let i = 1; i < gpts.length; i++) {
              const [[ax, ay], [bx2, by]] = [gpts[i - 1], gpts[i]];
              if (bx2 - ax < 0.5 || beta.x1 < ax || beta.x0 > bx2) continue;
              const at = (x) => ay + ((by - ay) * (Math.min(bx2, Math.max(ax, x)) - ax)) / (bx2 - ax);
              const [u, v] = [at(Math.max(ax, beta.x0)), at(Math.min(bx2, beta.x1))];
              if (Math.max(u, v) > beta.y0 + 0.5 && Math.min(u, v) < beta.y1 - 0.5) bad.push(`Böschung ${name}, ${code}, ${shown} px: Böschungslinie durch „${beta.text}“`);
            }
            if (beta && beta.x0 < dimm[0] + 2 && beta.x1 > dimm[0] - 2 && beta.y1 > dimm[2] && beta.y0 < dimm[1]) bad.push(`Böschung ${name}, ${code}, ${shown} px: „${beta.text}“ auf der Masslinie H`);
          }
        }
        const footing = (id, top, f0) => { const m = ex(id); Object.assign(m, top); Object.assign(m.footing, f0); return sanitizeModel(m); };
        const ausmitte = 'fundament-einzel-ausmitte';
        const three = layersOf([['active', 1, 19, 30, 0], ['active', 1.5, 20, 32.5, 0], ['active', 6, 20, 32.5, 0]]);
        const foots = [
          ['dünne Schichten', footing(ausmitte, { gws: 0.9, layers: layersOf(Array.from({ length: 8 }, () => ['active', 0.4, 19.5, 27.5, 12.5])) }, { b: 2.2, t: 0.8 })],
          ['GWS unter der Sohle', footing(ausmitte, { gws: 6.2, q: 217.5, layers: layersOf([['active', 3, 17.5, 32.5, 25], ['active', 1.6, 19, 17.5, 7.5], ['active', 3.3, 21.5, 32.5, 2.5]]) }, { b: 7.2, t: 1.4 })],
          ['GWS knapp unter Gelände', footing(ausmitte, { gws: 0.4, q: 0, layers: layersOf([['active', 0.3, 21, 22.5, 0]]) }, { b: 2.4, t: 2.8 })],
          ['GWS 2 unter b', footing(ausmitte, { gws: 2, layers: three }, { b: 2, t: 1.5, l: NaN })],
          ['GWS 1 neben t', footing(ausmitte, { gws: 1 }, { b: 4, t: 1.5, l: NaN })],
          ['GWS 0.6', footing(ausmitte, { gws: 0.6, layers: three }, { b: 2, t: 0.8, l: NaN })],
          ['schmal', footing(ausmitte, {}, { b: 1, t: 2, l: NaN })],
          ['GWS 1.6', footing(ausmitte, { gws: 1.6 }, { l: 0 })],
          ['GWS 2', footing(ausmitte, { gws: 2 }, { l: 0 })],
          ['Baugrube ohne b', footing('fundament-baugrube', {}, { b: NaN })],
          ['GWS t/2', footing(ausmitte, { gws: 1.4 }, { b: 5, t: 2.8, l: NaN })],
          ['GWS unter dünnen Schichten', footing(ausmitte, { gws: 1.7, layers: layersOf([0.3, 0.5, 0.4, 0.6, 0.3, 0.5, 0.4, 6].map((h) => ['active', h, 19, 30, 0])) }, { b: 1.5, t: 1.25, l: NaN })],
          ...['fundament-baugrube', ausmitte].map((id) => [`${id} GWS t/2`, footing(id, { gws: ex(id).footing.t / 2 }, { l: NaN })]),
          // Runde 20: breites flaches Fundament mit GWS an der Sohle, tiefes schmales, breites mit dünnen Schichten, GWS knapp unter der Sohle
          ['breit, GWS an der Sohle', footing(ausmitte, { q: 10, gws: 1, layers: layersOf([0.2, 0.5, 0.3, 8, 2].map((h) => ['active', h, 19, 30, 0])) }, { b: 20, t: 1, l: NaN })],
          ['breit, t 0.5', footing(ausmitte, { q: 0, gws: 0.5, layers: layersOf([['active', 0.5, 18, 30, 0], ['active', 30, 20, 35, 0]]) }, { b: 20, t: 0.5, l: NaN })],
          ['schmal und tief', footing(ausmitte, { q: 0, gws: 2.5, layers: layersOf([0.2, 4, 2].map((h) => ['active', h, 19.5, 30, 0])) }, { b: 1, t: 5, l: NaN })],
          ['breit, Schichten', footing(ausmitte, { q: 0, gws: null, layers: layersOf([4, 1, 2, 1].map((h) => ['active', h, 21, 22.5, 0])) }, { b: 12, t: 0.5, l: NaN })],
          ['GWS knapp unter der Sohle', footing(ausmitte, { q: 5, gws: 1.3, layers: layersOf([0.2, 0.2, 0.2, 0.9, 10].map((h) => ['active', h, 19, 30, 0])) }, { b: 2, t: 1, l: NaN })],
          // Runde 21: „t = …“ blieb weit unter seiner Masslinie
          ['sehr breit, GWS unter der Sohle', footing(ausmitte, { q: 10, gws: 12.5 }, { b: 100, t: 10.25, l: NaN })],
          // Runde 22: b auf dem unteren Rand, Schichtangabe auf der Masslinie b, „q = …“ im Fundament, t an der Wasserlinie
          ['schmal und sehr tief, GWS am Bodenrand', footing(ausmitte, { q: 0, gws: 14 }, { b: 1.2, t: 12, l: NaN })],
          ['sehr breit, Schichten mit c', footing(ausmitte, { q: 10, gws: null, layers: layersOf([['active', 0.5, 19.5, 35, 12.5], ['active', 0.7, 20, 30, 5], ['active', 1, 21, 32.5, 10], ['active', 10, 19, 30, 0]]) }, { b: 40, t: 0.8, l: NaN })],
          ['grosse Auflast, t 0', footing(ausmitte, { q: 1234.5, gws: null }, { b: 3.5, t: 0, l: NaN })],
          ['t 0.8 mit GWS 0.8', footing(ausmitte, { q: 10, gws: 0.8 }, { b: 6, t: 0.8, l: NaN })],
          // Runde 23: „t = …“ klebte an der Kote, „V_k = …“ mit sehr langen Zahlen rechts abgeschnitten
          ['t 4 mit GWS 4.4', footing(ausmitte, { q: 20, gws: 4.4 }, { b: 8, t: 4, l: NaN })],
          ['lange Last mit Ausmitte', footing(ausmitte, { q: 10, gws: null }, { shape: 'strip', b: 6, t: 0.4, eb: 2.995, VG: 999999.5, VQ: 999999.25, l: NaN })],
          // Runde 24: „V_k = …“ unnötig auf den Pfeil bzw. auf „q = …“ gerückt, „(e_b = …)“ und Schichtangabe 1 ohne Not weggelassen
          ['Last 12345.6 mit Ausmitte', footing(ausmitte, { q: 20, gws: null }, { shape: 'strip', b: 2, t: 1, eb: 0.9, VG: 10000, VQ: 2345.6, l: NaN })],
          ['breit, lange Last', footing(ausmitte, { q: 5, gws: 0 }, { shape: 'strip', b: 20, t: 0.4, eb: 6.667, VG: 999999.5, VQ: 999999.25, l: NaN })],
          ['e_b knapp', footing(ausmitte, { q: 0, gws: 2 }, { b: 8, t: 1, eb: 3.995, VG: 1234.5, VQ: 2345.25, l: NaN })],
          // Runde 25: „t = …“ zwischen den Lastpfeilen bzw. von der Geländelinie gestrichen
          ['breit, grosse Auflast, dünne Schichten', footing(ausmitte, { q: 250, gws: 0.8, layers: layersOf([0.5, 0.6, 0.8, 8].map((h) => ['active', h, 19, 30, 0])) }, { b: 12, t: 0.5, l: NaN })],
          ['t 1.5 mit GWS 1.6', footing(ausmitte, { q: 10, gws: 1.6, layers: layersOf([['active', 1, 19, 30, 0], ['active', 10, 20, 32.5, 0]]) }, { b: 8, t: 1.5, l: NaN })],
          // Runde 26/27: Kote neben dünnen Schichten knapp unter der Sohle (Schichtangabe 1 darf hier fehlen: Zielkonflikt mit „t“)
          ['schmal, GWS knapp unter t, dünne Schichten', footing(ausmitte, { q: 0, gws: 0.35, layers: layersOf([0.5, 0.6, 0.8, 8].map((h) => ['active', h, 19, 30, 0])) }, { b: 2, t: 0.3, l: NaN })],
          ['GWS 0.6 neben dünnem t', footing(ausmitte, { q: 20, gws: 0.6, layers: layersOf([['active', 2, 19, 30, 0], ['active', 10, 20, 32.5, 0]]) }, { b: 6, t: 0.2, l: NaN })],
          ['lange Zahlen', footing(ausmitte, { q: 123.45, gws: 1.255 }, { b: 12.345, t: 1.255, l: NaN })],
          ['t 0.2 mit GWS 0.2', footing(ausmitte, { q: 10, gws: 0.2 }, { b: 4, t: 0.2, l: NaN })],
        ];
        for (const [name, m] of foots) {
          for (const shown of SHOWN) {
            const F = fbFont(shown);
            const svg = fallbackFootingFigure(m, { width: shown });
            inImage(`Fundament ${name}, ${code}`, svg, F);
            const walls2 = [...svg.matchAll(/<rect class="gb-fig-wall" x="[-\d.]+" y="([-\d.]+)" width="[-\d.]+" height="([-\d.]+)"/g)];
            const yb0 = Number(walls2[1][1]) + Number(walls2[1][2]) + 18;
            const yb = Number(svg.match(/class="gb-fig-dim" d="M[-\d.]+ ([-\d.]+)H/)[1]);
            const lines = edgesOf(svg).map((e) => e.y).filter((y, i, a) => a.indexOf(y) === i).concat(waterOf(svg));
            const all = boxesOf(svg, F);
            const bt = all.find((t) => /^b( = |$)/.test(t.text));
            const kote = all.find((t) => /^(GWS|GWL) /.test(t.text));
            const tt = all.find((t) => /^t( = |$)/.test(t.text));
            if (bt.y0 < yb + 5.5) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${bt.text}“ an der eigenen Masslinie`);
            // verschoben nur, wo weniger Linien durch die Zahl gehen und die Masslinie auf keiner liegt
            const bt0 = { ...bt, y0: bt.y0 - (yb - yb0), y1: bt.y1 - (yb - yb0) };
            if (yb > yb0 + 0.5 && (lines.some((ly) => Math.abs(ly - yb) <= 4) || lines.filter((ly) => crossed(bt, ly)).length >= Math.max(1, lines.filter((ly) => crossed(bt0, ly)).length))) bad.push(`Fundament ${name}, ${code}, ${shown} px: b verschoben und trotzdem auf einer Linie`);
            if (kote && tt && overlap(kote, tt)) bad.push(`Fundament ${name}, ${code}, ${shown} px: GWS-Kote auf „${tt.text}“`);
            if (kote && overlap(kote, bt)) bad.push(`Fundament ${name}, ${code}, ${shown} px: GWS-Kote auf „${bt.text}“`);
            all.forEach((x, i) => { const o = all.find((z, j) => j > i && overlap(x, z)); if (o && !/gb-fig-load-text/.test(x.cls + o.cls)) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${x.text}“ auf „${o.text}“`); });
            if (waterOf(svg).some((ly) => crossed(bt, ly))) bad.push(`Fundament ${name}, ${code}, ${shown} px: Wasserlinie durch „${bt.text}“`);
            // b verschoben nur im Boden (Runde 20: „b = 1 m“ auf dem unteren Rand)
            const bottom = Number(svg.match(/<rect class="gb-fig-rest" x="[-\d.]+" y="([-\d.]+)" width="[-\d.]+" height="([-\d.]+)"/).slice(1).reduce((a, v) => a + Number(v), 0));
            if (yb > yb0 + 0.5 && bt.y1 > bottom) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${bt.text}“ auf dem unteren Rand`);
            const vt = all.find((o) => /^Vk/.test(o.text.replace(/\u200b/g, '')));
            const shaft = svg.match(/class="gb-fig-load" d="M([-\d.]+) ([-\d.]+)V([-\d.]+)"/);
            if (vt && shaft && vt.x0 < Number(shaft[1]) + 1 && vt.x1 > Number(shaft[1]) - 1 && vt.y1 > Number(shaft[2]) && vt.y0 < Number(shaft[3])) bad.push(`Fundament ${name}, ${code}, ${shown} px: Lastpfeil durch „V_k“`);
            const qt = all.find((o) => /^q = /.test(o.text));
            if (vt && qt && overlap(vt, qt)) bad.push(`Fundament ${name}, ${code}, ${shown} px: „V_k“ auf „q = …“`);
            if (name === 'e_b knapp' && (shown === 520 || shown === 600) && !/gb-fig-more/.test(svg)) bad.push(`Fundament ${name}, ${code}, ${shown} px: „(e_b = …)“ ohne Not weggelassen`);
            if (name === 'GWS 0.6 neben dünnem t' && F <= 19 && !/>1: /.test(svg)) bad.push(`Fundament ${name}, ${code}, ${shown} px: Schichtangabe 1 ohne Not weggelassen`);
            if (qt) { const ql = svg.match(/class="gb-fig-load" d="M([-\d.]+) ([-\d.]+)H/); if (ql && qt.y1 > Number(ql[2]) - 1.5 && qt.y0 < Number(ql[2])) bad.push(`Fundament ${name}, ${code}, ${shown} px: Lastlinie an „q = …“`); }
            if (tt && kote && overlap({ x0: kote.x0 - 2, x1: kote.x1 + 2, y0: kote.y0 - 2, y1: kote.y1 + 2 }, tt)) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${tt.text}“ ohne Abstand zur Kote`);
            // Schichtangaben und „q = …“ nicht auf Fundament oder Stütze, Schichtangaben nicht auf der Masslinie b
            const blocks = [...svg.matchAll(/<rect class="gb-fig-wall" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)].map((r) => ({ x0: Number(r[1]), x1: Number(r[1]) + Number(r[3]), y0: Number(r[2]), y1: Number(r[2]) + Number(r[4]) }));
            const bdim = svg.match(/class="gb-fig-dim" d="M([-\d.]+) ([-\d.]+)H([-\d.]+)/).slice(1).map(Number);
            for (const x of all.filter((o) => /^\d+:|^q = /.test(o.text))) {
              if (blocks.some((r) => overlap(x, r))) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${x.text.slice(0, 12)}…“ auf dem Fundament`);
              if (/^\d+:/.test(x.text) && crossed(x, bdim[1]) && x.x0 < bdim[2] && x.x1 > bdim[0]) bad.push(`Fundament ${name}, ${code}, ${shown} px: Masslinie b durch „${x.text.slice(0, 12)}…“`);
            }
            if (/font-size="80%"/.test(svg)) bad.push(`Fundament ${name}, ${code}, ${shown} px: Index mit 80 % (unter 11 px)`);
            if (/[−-]0 m</.test(svg)) bad.push(`Fundament ${name}, ${code}, ${shown} px: Kote „−0 m“`);
            const fheads = [...svg.matchAll(/class="gb-fig-load" d="M([-\d.]+) ([-\d.]+)v18"/g)].map((h) => ({ x0: Number(h[1]) - 4, x1: Number(h[1]) + 4, y0: Number(h[2]), y1: Number(h[2]) + 24 }));
            if (tt && fheads.some((h) => overlap(tt, h))) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${tt.text}“ auf den Lastpfeilen`);
            if (kote && /^breit/.test(name) && fheads.some((h) => overlap(kote, h))) bad.push(`Fundament ${name}, ${code}, ${shown} px: GWS-Kote auf den Lastpfeilen`);
            const tRoom = Number(walls2[1][1]) + Number(walls2[1][2]) - Number(svg.match(/class="gb-fig-ground" d="M[-\d.]+ ([-\d.]+)/)[1]);
            // „t = …“ frei von Linien, wo zwischen Gelände und Sohle eine Lücke für den Text ist
            const ground = Number(svg.match(/class="gb-fig-ground" d="M[-\d.]+ ([-\d.]+)/)[1]);
            if (tt && name === 't 1.5 mit GWS 1.6' && crossed(tt, ground)) bad.push(`Fundament ${name}, ${code}, ${shown} px: Geländelinie durch „${tt.text}“`);
            const stops = [ground, ...lines.filter((ly) => ly > ground && ly < ground + tRoom), ground + tRoom].sort((p, q) => p - q);
            const gap = Math.max(...stops.slice(1).map((v, i) => v - stops[i]));
            // Masszahl t an ihrer Masslinie: beginnt höchstens eine Viertelschrift + 2 unter der Sohle und endet höchstens so viel über
            // dem Gelände (Runde 21: 17 … 19 px darunter); ist dort Platz, ganz unter dem Gelände
            if (tt && (tt.y0 > ground + tRoom + 0.25 * F + 2 || tt.y1 < ground - 0.25 * F - 2 || (tRoom >= F && tt.y0 < ground - 0.5))) bad.push(`Fundament ${name}, ${code}, ${shown} px: „${tt.text}“ weit weg von seiner Masslinie`);
            if (tt && gap >= 0.85 * F + 5 && lines.some((ly) => crossed(tt, ly))) bad.push(`Fundament ${name}, ${code}, ${shown} px: Linie durch „${tt.text}“`);
            if (/^GWS (1\.6|2|0\.6|2 unter b)$/.test(name) && shown >= 900 && lines.some((ly) => crossed(bt, ly) || (kote && crossed(kote, ly)))) bad.push(`Fundament ${name}, ${code}, ${shown} px: Linie durch b oder die GWS-Kote`);
            if (name.startsWith('Baugrube')) for (const t of all.filter((x) => /gb-fig-in/.test(x.cls))) if (waterOf(svg).some((ly) => crossed(t, ly))) bad.push(`Fundament ${name}, ${code}, ${shown} px: Wasserlinie durch „${t.text}“`);
          }
        }
      } finally {
        setLanguage(before, { store: false });
      }
    }
    if (bad.length && globalThis.process?.env?.ALLE_MELDUNGEN) console.log(bad.join('\n'));
    checks.push(check(!bad.length, `Vorläufige Skizzen bei jeder Breite: Texte im Bild, ohne Überdeckung, H über dem Gelände, b an der Sohle${bad.length ? ` – ${bad[0]} (${bad.length}×)` : ''}`));
    // auf dem Bildschirm mindestens 11 px (graue Schrift; unter 300 px Skizzenbreite 10.4) bei jeder Breite der Skizze, auch im
    // Breitbild; vorher bei 981 … 1290 px Fensterbreite (Skizze neben der Eingabe) 6.8 … 10.3 px
    const small = [];
    for (let shown = 264; shown <= 1400; shown++) {
      const px = (0.92 * fbFont(shown) * shown) / 720;
      if (px < (shown < 300 ? 10.4 : 11)) small.push(`${shown} px: ${px.toFixed(1)}`);
    }
    checks.push(check(!small.length, `Vorläufige Skizze: Schrift auf dem Bildschirm mindestens 11 px${small.length ? ` – ${small[0]} (${small.length})` : ''}`));
  }
  const broken = defaultModel();
  broken.H = NaN;
  broken.layers[0].h = NaN;
  broken.gws = 3;
  {
    // Änderungsprüfung 20.12.2026: mit leerem H stand „H = 1 m“ bzw. „H = 0.1 m“ in der vorläufigen Skizze
    const bad = [];
    for (const id of ['spundwand-anker', 'ruhedruck', 'boeschung-berme']) {
      for (const value of [NaN, 0, -2, null]) {
        const m = sanitizeModel(clone(EXAMPLES.find((e) => e.id === id).model));
        m.H = value;
        const words = plainText(fallbackFigure(m));
        if (!words.includes('H = –') || /H = -?\d/.test(words)) bad.push(`${id} ${value}`);
      }
    }
    const b = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'boeschung-berme').model));
    b.slope.angle = NaN;
    checks.push(check(!bad.length && plainText(fallbackFigure(b)).includes('β = –'), `Vorläufige Skizze: ungültiges H oder β als „–“${bad.length ? `, nicht ${bad.join('; ')}` : ''}`));
    // β, 1 : n und Länge zeigen denselben Wert: rot wird das Feld, in dem der ungültige steht
    checks.push(check(fieldReadable('1.5', 'ratio') && !fieldReadable('0', 'ratio') && !fieldReadable('-2', 'rationull') && !fieldReadable('0', 'partlen') && fieldReadable('3.75 m', 'partlen')
      && fieldReadable('0', 'num') && !fieldReadable('abc', 'num') && !fieldReadable('', 'ratio'), '1 : n und waagrechte Länge: 0 und negative Werte sind ungültig'));
  }
  checks.push(check(!/NaN|undefined|Infinity/.test(fallbackFigure(broken)) && !/NaN/.test(fallbackFigure(emptyModel())), 'Vorläufige Skizze hält ungültige und fehlende Eingaben aus'));
  {
    // B11 der Spundwand-Prüfung 07.12.2026: vorläufige Skizze im gewählten Stil, ohne Wörter, die die Hauptskizze nicht kennt
    const sheet = sanitizeModel(clone(EXAMPLES.find((e) => e.model.mode === 'sheetPile').model));
    const head = (svg) => svg.slice(0, svg.indexOf('>'));
    const styled = SKETCH_STYLES.every((style) => head(fallbackFigure(sheet, { style })).includes(`gb-fig gb-fig-${style}"`));
    checks.push(check(styled && !/gb-fig-[a-z]+"/.test(head(fallbackFigure(sheet, { style: 'gibtsnicht' }))) && !/gb-fig-[a-z]+"/.test(head(fallbackFigure(sheet))),
      'Vorläufige Skizze trägt den Stil der Hauptskizze als Klasse (unbekannter Stil: keine)'));
    const text = plainText(fallbackFigure(sheet, { style: 'book' }));
    checks.push(check(!/Erdseite|retained side/.test(text) && /class="gb-fig-load-text"[^>]*>q = 10 kN\/m²/.test(fallbackFigure(sheet)),
      'Vorläufige Skizze: Auflast als eigene Klasse (Farbe der Hauptskizze), kein „Erdseite (aktiv)“'));
  }

  // mit Rechenkern: jedes Beispiel ergibt einen Erddruck
  const earth = await tryImport('./earth-pressure.js');
  if (earth && typeof earth.computeEarthPressure === 'function') {
    const modules = { earth, sheet: await tryImport('./sheet-pile.js'), wall: await tryImport('./retaining-wall.js') };
    if (!modules.sheet || typeof modules.sheet.computeSheetPile !== 'function') modules.sheet = null;
    if (!modules.wall || typeof modules.wall.computeWall !== 'function') modules.wall = null;
    const failed = [];
    // Böschungen und Fundamente rechnen ohne Erddruck (eigene Prüfung in tests-slope.js, tests-footing.js)
    const earthExamples = EXAMPLES.filter((e) => !['slope', 'footing'].includes(e.model.mode));
    for (const e of earthExamples) {
      const result = compute(sanitizeModel(clone(e.model)), modules);
      if (!result.ep || !result.ep.ok || result.crashed.length) failed.push(`${e.id}${result.ep ? `: ${resultMessages(result).errors.join(' | ')}` : ''}`);
    }
    checks.push(check(!failed.length, `Erddruck: alle Beispiele rechnen ohne Fehler (ep.ok)${failed.length ? ` – ${failed.join('; ')}` : ''}`));
    const html = earthExamples.map((e) => earthHtml(compute(sanitizeModel(clone(e.model)), modules).ep, { decimals: 2 }));
    checks.push(check(html.every((text) => text.includes('<table') && !/NaN|undefined/.test(text)), 'Erddruck-Tabelle für alle Beispiele ohne NaN/undefined'));
    // Rechenprüfung 26.12.2026: Karte wie Lösungsweg – Teilung an der Kreuzung, δ_min, senkrechter Anteil des Wassers
    const cardOf = (change) => {
      const model = clone(EXAMPLES[0].model);
      Object.assign(model, { H: 6, T: 0, alpha: 0, beta: 0, q: 0, gws: null, delta: '2/3', minPressure: true, layers: [{ id: 0, side: 'active', h: 20, gamma: 20, phi: 25, c: 10, ME: 30 }] }, change);
      const { ep } = compute(sanitizeModel(model), modules);
      return { ep, html: earthHtml(ep, { decimals: 2 }), text: plainText(earthHtml(ep, { decimals: 2 })) };
    };
    const split = cardOf({});
    checks.push(check(Math.abs(split.ep.active.E - 74.69) < 0.01 && split.text.includes('74.69') && split.text.includes('1.1') && split.text.includes('1.2') && split.text.includes('wo Mindesterddruck und Erddruck mit Kohäsion gleich gross sind (z = 3.52 m)'), 'Karte: Schicht an der Kreuzung geteilt (1.1 und 1.2), mit Tiefe der Teilung'));
    checks.push(check(!split.text.includes('über GWS') && !split.text.includes('unter GWS'), 'Karte: Teilung ohne Grundwasser trägt kein Kennzeichen „über/unter GWS“'));
    checks.push(check(/Teilkräfte haben verschiedene/.test(split.text) && split.text.includes('δ/φ · 40°'), 'Karte: Mindesterddruck mit δ_min = δ/φ · 40° zerlegt'));
    const onlyMin = cardOf({ layers: [{ id: 0, side: 'active', h: 20, gamma: 20, phi: 25, c: 60, ME: 30 }] });
    checks.push(check(onlyMin.ep.active.parts.every((p) => p.governs === 'min') && onlyMin.text.includes('26.67°'), 'Karte: nur Mindesterddruck – δ = 2/3 · 40° = 26.67°'));
    const tilted = cardOf({ alpha: -10, gws: 2, layers: [{ id: 0, side: 'active', h: 20, gamma: 20, phi: 30, c: 0, ME: 30 }] });
    checks.push(check(tilted.html.includes('E<sub>av,ges</sub>') && tilted.text.includes('W · tan(−α) = 14.11'), 'Karte: geneigte Wand mit Wasser – E_av,ges und W_v = 80 · tan 10° = 14.11'));
    const upright = cardOf({ gws: 2, layers: [{ id: 0, side: 'active', h: 20, gamma: 20, phi: 30, c: 0, ME: 30 }] });
    checks.push(check(!upright.html.includes('E<sub>av,ges</sub>') && upright.text.includes('zerlegt wird nur der Bodenanteil'), 'Karte: senkrechte Wand – kein W_v'));
    if (modules.wall) {
      const wallExample = EXAMPLES.find((e) => e.model.mode === 'wall');
      const result = compute(sanitizeModel(clone(wallExample.model)), modules);
      checks.push(check(result.wall && result.wall.ok && !result.crashed.length, `Stützmauer-Beispiel rechnet ohne Fehler${result.wall && !result.wall.ok ? ` – ${resultMessages(result).errors.join(' | ')}` : ''}`));
    }
    if (modules.sheet) {
      const crashed = EXAMPLES.filter((e) => e.model.mode === 'sheetPile').filter((e) => {
        const result = compute(sanitizeModel(clone(e.model)), modules);
        return result.crashed.length || !result.sheet;
      }).map((e) => e.id);
      checks.push(check(!crashed.length, `Spundwand-Beispiele: Rechnung ohne Absturz, auch ohne Beiwerte${crashed.length ? ` – ${crashed.join(', ')}` : ''}`));
    }
  }
  return { title: 'Oberfläche: Beispiele', checks };
}

function modeGroup() {
  const checks = [];
  const start = defaultModel(); // δ/φ = 2/3, β = 10
  const fresh = switchMode(start, 'sheetPile', []);
  checks.push(check(fresh.model.mode === 'sheetPile' && fresh.model.delta === '1/3' && fresh.model.beta === 0 && fresh.model.alpha === 0, 'Wechsel zu Spundwand: Vorgaben δ/φ = 1/3, α = β = 0 (wie Desktop), wenn der Nutzer sie nicht selbst gesetzt hat'));
  checks.push(check(fresh.applied.length === 2 && fresh.applied.some((a) => a.path === 'delta' && a.from === '2/3' && a.to === '1/3') && fresh.applied.some((a) => a.path === 'beta' && a.from === 10 && a.to === 0) && !fresh.kept.length, 'Der Wechsel meldet, was gesetzt wurde (mit altem Wert)'));
  checks.push(check(start.mode === 'earth' && start.delta === '2/3' && start.beta === 10, 'Das Ausgangsmodell bleibt unverändert (neues Modell)'));
  const own = switchMode(start, 'sheetPile', ['beta', 'delta']);
  checks.push(check(own.model.beta === 10 && own.model.delta === '2/3' && own.applied.length === 0 && own.kept.length === 2, 'Selbst gesetzte Werte werden nicht überschrieben'));
  checks.push(check(modeDeviations(own.model).length === 2 && modeDeviations(fresh.model).length === 0, 'Abweichungen von den Vorgaben werden erkannt'));
  const mixed = switchMode(start, 'sheetPile', ['beta']);
  checks.push(check(mixed.model.beta === 10 && mixed.model.delta === '1/3' && mixed.applied.length === 1 && mixed.kept.length === 1, 'Gemischt: eigenes β bleibt, δ/φ wird gesetzt'));
  const applied = applyModeDefaults(own.model);
  checks.push(check(applied.model.beta === 0 && applied.model.delta === '1/3' && applied.applied.length === 2 && own.model.beta === 10, '„Vorgaben übernehmen“ setzt alle Vorgaben'));
  const rest = switchMode(start, 'atRest', []);
  checks.push(check(rest.model.mode === 'atRest' && rest.model.beta === 10 && rest.model.T === start.T && rest.applied.length === 0, 'Wechsel zu Ruhedruck überschreibt nichts (α, β, δ und passive Seite wirken dort nur nicht)'));
  const back = switchMode(fresh.model, 'earth', []);
  checks.push(check(back.model.mode === 'earth' && back.model.delta === '1/3' && back.applied.length === 0, 'Zurück zu Erddruck: nichts wird still zurückgestellt'));
  checks.push(check(switchMode(start, 'unsinn', []).model.mode === 'earth' && modeAssumptions('wall').length === 0 && modeAssumptions('earth').length === 0, 'Unbekannter Modus → Erddruck; Erddruck und Stützmauer ohne Vorgaben'));
  checks.push(check(JSON.stringify(switchMode(start, 'wall', []).model.layers) === JSON.stringify(start.layers), 'Der Wechsel lässt Schichten und übrige Eingaben stehen'));
  const notice = modeNoticeHtml(fresh.model, { applied: fresh.applied });
  checks.push(check(notice.includes('δ/φ = 1/3') && notice.includes('vorher 2/3') && notice.includes('vorher 10°') && !notice.includes('data-action'), 'Hinweis nach dem Wechsel nennt die gesetzten Vorgaben und die alten Werte'));
  const warn = modeNoticeHtml(own.model, null);
  checks.push(check(warn.includes('data-action="mode-defaults"') && warn.includes('β = 10°') && warn.includes('is-warn'), 'Hinweis bei Abweichung mit Knopf „Vorgaben übernehmen“'));
  const edited = clone(fresh.model);
  edited.beta = 5;
  const later = modeNoticeHtml(edited, { applied: fresh.applied });
  checks.push(check(!later.includes('vorher 10°') && later.includes('β = 5°'), 'Nach eigener Änderung verschwindet „gesetzt“ für dieses Feld, die Abweichung wird gezeigt'));
  checks.push(check(MODES.every((mode) => modeDescription(mode).length > 30 && modeName(mode)), 'Jeder Modus hat Name und Beschreibung'));
  checks.push(check(fieldText('delta', '1/3') === 'δ/φ = 1/3' && fieldText('alpha', -10) === 'α = −10°', 'Feldtexte mit echtem Minus'));
  checks.push(check(MODE_FIELDS.every((path) => modeAssumptions('sheetPile').some((a) => a.path === path)), 'Alle Vorgabefelder sind bekannt'));
  // Befund 7: hin und zurück – die Vorgaben der Spundwand werden beim Verlassen zurückgenommen
  const restore = { mode: 'sheetPile', applied: fresh.applied };
  const home = switchMode(fresh.model, 'earth', [], restore);
  checks.push(check(home.model.delta === '2/3' && home.model.beta === 10 && home.restored.length === 2 && home.restored.some((r) => r.path === 'delta' && r.from === '1/3' && r.to === '2/3'),
    'Erddruck → Spundwand → Erddruck: δ/φ und β kommen auf die Werte von vorher zurück'));
  const touchedBack = clone(fresh.model);
  touchedBack.beta = 5;
  const partly = switchMode(touchedBack, 'earth', ['beta'], restore);
  checks.push(check(partly.model.beta === 5 && partly.model.delta === '2/3' && partly.restored.length === 1, 'Seither selbst geänderte Werte bleiben, die übrigen kommen zurück'));
  checks.push(check(switchMode(fresh.model, 'wall', [], { mode: 'wall', applied: fresh.applied }).restored.length === 0 && switchMode(fresh.model, 'earth', [], null).restored.length === 0,
    'Ohne passende Angabe vom letzten Wechsel wird nichts zurückgestellt'));
  const homeNotice = plainText(modeNoticeHtml(home.model, { applied: [], restored: home.restored, from: 'sheetPile' }));
  checks.push(check(homeNotice.includes('zurückgenommen') && homeNotice.includes('δ/φ = 2/3') && homeNotice.includes('„Spundwand“ 1/3'), `Hinweis nennt die zurückgenommenen Vorgaben: ${homeNotice}`));
  checks.push(check(cleanModeRestore({ mode: 'sheetPile', applied: [{ path: 'delta', from: '2/3', to: '1/3' }, { path: 'H', from: 1, to: 2 }] }).applied.length === 1 && cleanModeRestore({ mode: 'x', applied: [] }) === null && cleanModeRestore(null) === null,
    'Angabe zum Zurücknehmen wird geprüft (nur Vorgabefelder, gültiger Modus)'));
  // „Beispiel“ nur, solange der Inhalt unverändert ist
  const ex = EXAMPLES[1];
  const exModel = exampleModel(ex);
  const exChanged = clone(exModel);
  exChanged.layers[0].phi += 1;
  const exView = clone(exModel);
  exView.view.decimals = 3;
  exView.title = 'eigener Titel';
  checks.push(check(intactExample(exModel, ex.id) === ex && intactExample(exChanged, ex.id) === null && intactExample(exView, ex.id) === ex && intactExample(exModel, '') === null,
    '„Beispiel“ nur bei unverändertem Inhalt (Titel und Darstellung zählen nicht)'));
  checks.push(check(intactExample(switchMode(exModel, exModel.mode === 'earth' ? 'wall' : 'earth', []).model, ex.id) === null, 'Nach einem Moduswechsel ist es kein Beispiel mehr'));
  return { title: 'Oberfläche: Moduswechsel', checks };
}

function sheetSituationGroup() {
  const checks = [];
  checks.push(check(sheetCaseLocal(6, 3, null) === 1 && sheetCaseLocal(6, 3, 9.5) === 1 && sheetCaseLocal(6, 3, 9) === 2 && sheetCaseLocal(6, 3, 6) === 2 && sheetCaseLocal(6, 3, 5.9) === 3 && sheetCaseLocal(6, 3, 3) === 3 && sheetCaseLocal(6, 3, 2.9) === 4 && sheetCaseLocal(6, 3, 0) === 4, 'Grundwasserfall 1–4 wie Desktop (Grenzen H + T, H, H/2)'));
  const m = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'spundwand-anker').model));
  const key = situationKey(m, null);
  checks.push(check(key === 'verankert|Fall 3|phi 32.5', `Schlüssel der Situation ohne Rechenkern: ${key}`));
  checks.push(check(situationKey(m, { coefSituationKey: () => 'unverankert|Fall 1|phi 30' }) === 'unverankert|Fall 1|phi 30' && situationKey(m, { coefSituationKey: () => { throw new Error('x'); } }) === key, 'Mit js/sheet-pile.js gilt dessen Schlüssel; stürzt er ab, der eigene'));
  checks.push(check(situationLabel('unverankert|Fall 1|phi NaN') === 'unverankert, Fall 1, φ fehlt' && situationLabel('verankert|Fall 3|phi ?') === 'einfach verankert, Fall 3, φ fehlt', 'Situation ohne φ: „φ fehlt“ statt „φ = NaN°“'));
  checks.push(check(escSub('vertikal = Σ E_h,i · tan(δ_i − α), e − e_c, V_G, h_w, x') === 'vertikal = Σ E<sub>h,i</sub> · tan(δ<sub>i</sub> − α), e − e<sub>c</sub>, V<sub>G</sub>, h<sub>w</sub>, x', 'Tiefstellung auch mit Komma-Index („E_h,i“)'));
  checks.push(check(situationLabel('unverankert|Fall 3|phi 30') === 'unverankert, Fall 3, φ = 30°' && situationLabel(key) === 'einfach verankert, Fall 3, φ = 32.5°', 'Situation lesbar: „unverankert, Fall 3, φ = 30°“'));
  setLanguage('en', { store: false });
  const en = [situationLabel('unverankert|Fall 3|phi 30'), situationLabel(key), ...[1, 2, 3, 4].map(sheetCaseText)];
  setLanguage('de', { store: false });
  checks.push(check(en[0] === 'cantilever (no anchor), case 3, φ = 30°' && !germanIn(en.join(' ')).length, `Situation englisch ohne deutsche Reste${germanIn(en.join(' ')).length ? ` – ${germanIn(en.join(' ')).join(', ')}` : ''}`));
  checks.push(check(new Set([1, 2, 3, 4].map(sheetCaseText)).size === 4, 'Jeder Fall hat eine eigene Erklärung'));
  return { title: 'Oberfläche: Spundwand-Beiwerte', checks };
}

function historyGroup() {
  const checks = [];
  const stack = new HistoryStack();
  stack.record('a', null, 0);
  checks.push(check(!stack.canUndo && !stack.canRedo, 'Erster Stand ist kein Schritt'));
  stack.record('b', 'H:', 10000);
  stack.record('c', 'H:', 11000);
  checks.push(check(stack.undoList.length === 1, 'Tippen im selben Feld innert 4 s ist ein Schritt'));
  stack.record('d', 'q:', 12000);
  checks.push(check(stack.undoList.length === 2 && stack.undo() === 'c' && stack.undo() === 'a' && stack.undo() === null, 'Anderes Feld ist ein neuer Schritt; Rückgängig in der richtigen Reihenfolge'));
  checks.push(check(stack.redo() === 'c' && stack.redo() === 'd' && stack.redo() === null, 'Wiederholen'));
  stack.undo();
  stack.record('e', null, 99000);
  checks.push(check(!stack.canRedo && stack.current === 'e', 'Neue Änderung verwirft „Wiederholen“'));
  stack.record('e', null, 99500);
  checks.push(check(stack.undoList.length === 2, 'Gleicher Stand ist kein Schritt'));
  stack.boundary();
  stack.record('f', 'H:', 99600);
  checks.push(check(stack.undoList.length === 3, 'Nach einer Schrittgrenze entsteht ein eigener Schritt'));
  const small = new HistoryStack({ limit: 3 });
  for (let i = 0; i < 10; i++) small.record(`s${i}`, null, i * 1000);
  checks.push(check(small.undoList.length === 3, 'Höchstens „limit“ Schritte'));
  const m = defaultModel();
  m.H = NaN;
  m.layers[0].phi = NaN;
  m.gws = null;
  const revived = reviveSnapshot(snapshotText({ model: m, exampleId: 'start', touched: ['beta'] }));
  checks.push(check(Number.isNaN(revived.model.H) && Number.isNaN(revived.model.layers[0].phi) && revived.model.gws === null && revived.exampleId === 'start' && revived.touched[0] === 'beta', 'Schnappschuss behält ungültige Zahlen (NaN) und „kein Grundwasser“ (null)'));
  checks.push(check(inputIssues(revived.model).some((issue) => issue.field === 'H'), 'Ungültige Zahl bleibt nach Rückgängig als Eingabefehler sichtbar'));
  const now = 1e12;
  checks.push(check(agoText(now - 20000, now) === 'gerade eben' && agoText(now - 5 * 60000, now) === 'vor 5 min' && agoText(now - 3 * 3600000, now) === 'vor 3 h' && agoText(now - 26 * 3600000, now) === 'gestern' && agoText(now - 4 * 86400000, now) === 'vor 4 Tagen', '„Zuletzt“: Zeitangaben'));
  const o = {};
  setPath(o, 'a.b.c', 5);
  checks.push(check(getPath(o, 'a.b.c') === 5 && getPath(o, 'x.y') === undefined && getPath(defaultModel(), 'sheetPile.sigma.S355') === 240, 'Feldpfade lesen und setzen'));
  // Befund 5: ersetzen statt Schritt (Sprachwechsel)
  const lang5 = new HistoryStack();
  lang5.record('de-1', null, 0);
  lang5.record('de-2', 'H:', 10000);
  lang5.undo();
  lang5.replace('en-1');
  checks.push(check(lang5.current === 'en-1' && lang5.canRedo && lang5.redoList[0] === 'de-2' && !lang5.canUndo, 'Sprachwechsel ersetzt den Stand: kein Schritt, „Wiederholen“ bleibt'));
  lang5.record('en-1', null, 20000);
  checks.push(check(lang5.canRedo, 'Derselbe Stand danach legt keinen Schritt an'));
  // Befund 6: Zwischenspeicher und „Zuletzt“ behalten ungültige Eingaben
  const stored = parseSnapshot(snapshotText({ model: m, exampleId: '', touched: [] }));
  const back = sanitizeModel(stored.model);
  checks.push(check(Number.isNaN(back.H) && Number.isNaN(back.layers[0].phi) && inputIssues(back).some((i) => i.field === 'H' && i.code === 'valueNotNumber'),
    'Zwischenspeicher: ungültige Eingabe kommt nach dem Neuladen rot zurück statt als Standardwert'));
  const list = parseSnapshot(snapshotText([{ key: 'k', title: '', at: 1, model: m }]));
  checks.push(check(Number.isNaN(sanitizeModel(list[0].model).H), '„Zuletzt“ behält ungültige Eingaben ebenso'));
  // Befund 16: kein „vor NaN Tagen“, gleiche Titel unterscheidbar
  checks.push(check(agoText(undefined, now) === '' && agoText(NaN, now) === '' && agoText('x', now) === '' && !/NaN/.test(agoText(now - 1, NaN)), '„Zuletzt“: ohne gültige Zeit keine Zeitangabe (kein „vor NaN Tagen“)'));
  const ex0 = sanitizeModel(clone(EXAMPLES[0].model));
  const wallM = sanitizeModel(clone(EXAMPLES.find((e) => e.model.mode === 'wall').model));
  const labels = recentLabels([
    { title: 'Übung', at: now - 60000, model: ex0 }, { title: 'Übung', at: now - 120000, model: wallM }, { title: 'Andere', at: now - 60000, model: ex0 },
  ], now);
  checks.push(check(labels[0] !== labels[1] && labels[0].includes('Erddruck') && labels[1].includes('Stützmauer') && labels[2] === 'Andere · vor 1 min', `Gleiche Titel: Modus dazu (${labels.join(' | ')})`));
  const same = recentLabels([{ title: 'A', at: now - 60000, model: ex0 }, { title: 'A', at: now - 3600000, model: { ...ex0, H: 6 } }, { title: 'A', at: NaN, model: { ...ex0, H: 7 } }, { title: 'A', at: NaN, model: { ...ex0, H: 8 } }], now);
  checks.push(check(new Set(same).size === same.length && !same.some((t) => /NaN|undefined/.test(t)), `Gleicher Titel und Modus: Zeit bzw. Nummer unterscheidet (${same.join(' | ')})`));
  const untitled = recentLabels([{ title: '', at: now, model: ex0 }], now);
  checks.push(check(untitled[0].startsWith('Erddruck · ') && untitled[0].endsWith('gerade eben'), `Ohne Titel: Modus und Schichten (${untitled[0]})`));
  return { title: 'Oberfläche: Rückgängig, Zuletzt', checks };
}

function resultGroup() {
  const checks = [];
  const ep = mockEp();
  const html = earthHtml(ep, { decimals: 2, colorOf: (id) => id + 1 });
  const text = plainText(html);
  checks.push(check((html.match(/<table/g) || []).length === 4, 'Erddruck: Tabellen für aktiv, passiv, Wasser und Kräfteparallelogramm'));
  checks.push(check(html.includes('K<sub>ah</sub>') && html.includes('K<sub>ph</sub>') && text.includes('0.279') && text.includes('4.000'), 'Beiwerte K_ah und K_ph mit drei Stellen'));
  checks.push(check(text.includes('0.00 – 2.00') && text.includes('3.50 – 7.00') && text.includes('16.74') && text.includes('1.22'), 'Je Teilschicht Tiefe von–bis, E und Angriff'));
  checks.push(check(text.includes('0.202') && text.includes('Mindesterddruck') && text.includes('mit Kohäsion') && text.includes('t₀ = 0.42 m') && text.includes('unter GWS') && text.includes('über GWS') && text.includes('fortgesetzt'), 'Kennzeichen: über/unter GWS, fortgesetzt, mit Kohäsion (t₀), Mindesterddruck (mit K bei φ = 40°)'));
  checks.push(check(text.includes('−1.20'), 'Negative Ordinate (Zug bei Kohäsion) mit echtem Minus'));
  checks.push(check(text.includes('61.42') && text.includes('123.46') && text.includes('41.25'), 'Summen E_ah, E_ph und W'));
  checks.push(check(html.includes('E<sub>a,ges</sub> = 64.96') && html.includes('E<sub>av</sub> = 21.15') && text.includes('102.67'), 'Kräfteparallelogramm mit E_a, E_av und dem Anteil mit Wasser'));
  checks.push(check(html.includes('gb-verdict is-ok') && text.includes('2.01 ≥ 1.35 ✓'), 'E_ph / E_ah erfüllt: grün mit ✓'));
  const badRatio = ratioHtml({ Eph: 50, Eah: 61.42, value: 0.81, required: 1.35, ok: false });
  checks.push(check(badRatio.includes('is-bad') && plainText(badRatio).includes('✗') && badRatio.includes('&lt; 1.35'), 'E_ph / E_ah nicht erfüllt: rot mit ✗'));
  checks.push(check(html.includes('var(--gb-layer-1)') && html.includes('var(--gb-layer-2)'), 'Farbkennung der Schichten in der Tabelle'));
  checks.push(check(earthHtml(ep, { decimals: 0 }).includes('<td>61</td>') && earthHtml(ep, { decimals: 3 }).includes('61.420'), 'Dezimalstellen wie eingestellt'));
  checks.push(check(earthHtml(null, { available: false }).includes('gb-empty') && earthHtml({ ok: false }).includes('gb-empty') && earthHtml(null).includes('gb-empty'), 'Ohne Rechenkern oder ohne Ergebnis: Platzhalter statt leerer Karte'));
  const rest = { ...ep, mode: 'atRest', active: null, passive: null, water: null, ratio: null, polygon: { active: null, passive: null, atRest: null }, atRest: { kind: 'atRest', E: 33.3, z: 2, parts: [part({ K: 0.5 })] } };
  checks.push(check(earthHtml(rest).includes('K<sub>0</sub>') && (earthHtml(rest).match(/<table/g) || []).length === 1, 'Ruhedruck: eine Tabelle mit K_0'));
  checks.push(check(!/NaN|undefined/.test(html) && fx(NaN) === '–' && fx(-0.001, 2) === '0.00' && fx(-1.5, 1) === '−1.5', 'Zahlen: „–“ statt NaN, kein „−0.00“'));

  const sheet = sheetHtml(mockSheet(), { decimals: 2 });
  const sheetText = plainText(sheet);
  checks.push(check(sheetText.includes('7.65') && sheetText.includes('169.40') && sheetText.includes('1059') && sheetText.includes('A 12') && !sheetText.includes('Ankerkraft'), 'Spundwand: Länge, Moment, W_erf je Stahlsorte, Profilvorschlag; ohne Anker keine Ankerkraft'));
  checks.push(check(sheet.includes('is-bad') && sheetText.includes('F = 1.60') && sheetText.includes('1.78') && sheetText.includes('3.90'), 'Hydraulischer Grundbruch nicht erfüllt: rot, mit erforderlicher Tiefe'));
  const noHyd = sheetHtml({ ...mockSheet(), hydraulic: { needed: false } });
  checks.push(check(plainText(noHyd).includes('Kein Nachweis nötig'), 'Hydraulischer Grundbruch nicht nötig: Hinweis'));
  checks.push(check(sheetHtml(null, { available: false }).includes('gb-empty') && sheetHtml(null).includes('gb-empty') && sheetHtml({ ok: false, errors: [] }).includes('gb-empty'), 'Spundwand ohne Rechenkern oder Ergebnis: Platzhalter'));
  const wall = wallHtml({ ok: true, tipping: { ok: true, S: 1.85, required: 1, stabRaw: 300, driveNetRaw: 120 }, sliding: { ok: false, F: 0.82, required: 1, N: 200 }, soilPressure: { N: 210, e: 0.31, kern: 0.5, sigmaMax: 96.5, sigmaMin: 12, valid: true, inCore: true, maxAt: 'left' }, settlement: null, moments: { rows: [{ kind: 'concrete', F: 80, lever: 1.2, M: 96, use: 'stab' }, { kind: 'pressure', side: 'active', type: 'tri', nr: 1, piece: 0, F: 40, lever: -1.5, M: -60, use: 'drive' }] } });
  checks.push(check(wall.includes('is-ok') && wall.includes('is-bad') && plainText(wall).includes('= 1.85 ≥ 1.00') && plainText(wall).includes('= 0.82 ') && plainText(wall).includes('96.50') && plainText(wall).includes('treibend'), 'Stützmauer: Kippen und Gleiten mit ✓/✗, Sohldruck und Momententabelle'));
  checks.push(check(wallHtml(null, { available: false }).includes('gb-empty'), 'Stützmauer ohne Rechenkern: Platzhalter'));
  // M1: Kräfteparallelogramm mit Wasser – eigenes Zeichen statt E_ah
  checks.push(check(html.includes('E<sub>ah,ges</sub> = 61.42') && html.includes('E<sub>ph</sub> = 123.46'), 'Kräfteparallelogramm: mit Wasser E_ah,ges (wie im Lösungsweg), ohne Wasser E_ph'));
  // K4: ganze Schicht in der Zugzone
  const zone = mockEp();
  zone.active.parts = [part({ governs: 'net', c: 80, net: { top: -104.43, bottom: -80.15, E: 0, tension: true }, E: 0, z: 0, pTop: -104.43, pBottom: -80.15 })];
  zone.active.E = 0;
  zone.active.z = 0;
  const zoneText = plainText(earthHtml(zone, { decimals: 2 }));
  checks.push(check(zoneText.includes('ganze Schicht in der Zugzone') && /0\.00\s*–/.test(zoneText) && !zoneText.includes('0.00 0.00'), 'Ganze Schicht in der Zugzone: Kennzeichen und z „–“ statt 0.00'));
  // K7: W_erf mit den Stellen der Anzeige; kein Profil reicht
  checks.push(check(sheetText.includes('1059.00') && plainText(sheetHtml(mockSheet(), { decimals: 0 })).includes('1059'), 'W_erf mit den eingestellten Stellen (wie im Lösungsweg)'));
  const none = { ...mockSheet(), W: { S240: 427872.92, S270: 380000, S355: 290000 }, profiles: ['S240', 'S270', 'S355'].map((steel) => ({ series: 'Serie A', steel, name: null, W: null })) };
  const noneHtml = sheetHtml(none, { decimals: 2 });
  checks.push(check(noneHtml.includes('is-bad') && plainText(noneHtml).includes('Kein Profil reicht') && plainText(noneHtml).includes('427872.92'), 'Kein Profil reicht: deutlich in der Karte, W_erf gleich gerundet wie im Lösungsweg'));
  checks.push(check(sheetProfileGaps(none).all && sheetProfileGaps(mockSheet()).steels.length === 0 && sheetProfileGaps({ ...none, profiles: none.profiles.map((q) => (q.steel === 'S355' ? { ...q, name: 'X', W: 300000 } : q)) }).steels.join() === 'S240,S270',
    'Stahlsorten ohne passendes Profil'));
  // M8 und M1: Kippen und Gleiten wie im Lösungsweg
  const tipSlide = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.4, required: 1, stabRaw: 0, passiveRaw: 13.24, driveRaw: 20, cohesionRaw: 2, driveNetRaw: 18 },
    sliding: { ok: true, F: 1.2, required: 1, N: 200, EAct: 103.74, ECoh: 1.13, EActNet: 102.61, EPass: 5, numerator: 120, denominator: 100 }, pressures: [{ side: 'water', resisting: false, F: 20 }] }, { decimals: 2 }));
  checks.push(check(!tipSlide.includes('davon') && tipSlide.includes('Zusätzlich haltend: Erdwiderstand ΣM p 13.24') && tipSlide.includes('ΣM dst 20.00') && tipSlide.includes('ΣM c 2.00'),
    'Kippen: Erdwiderstand „zusätzlich haltend“ (nicht „davon“), ΣM_dst und ΣM_c wie im Lösungsweg'));
  checks.push(check(tipSlide.includes('H dst 103.74') && tipSlide.includes('E c 1.13') && tipSlide.includes('E ph 5.00') && tipSlide.includes('H d 100.00') && !/E ah\s*−/.test(tipSlide) && tipSlide.includes('mit dem Wasserdruck'),
    'Gleiten: H_dst, E_c, E_ph und H_d wie im Lösungsweg, mit Hinweis auf den Wasserdruck'));
  // Anteile mit eigenem Faktor (Auflast, Wasser) und Gleiten ohne Sohlkohäsion
  const parts = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.3, required: 1, stabRaw: 200, driveRaw: 90, surchargeRaw: 12.5, waterRaw: 7.25, gammaQ: 1.5, gammaW: 1.05 },
    sliding: { ok: true, F: 1.1, required: 1, N: 150, EAct: 60, ESurcharge: 6.4, EWater: 4.2, gammaQ: 1.5, gammaW: 1.2, numerator: 70, denominator: 64, cohesionUsed: false, sole: { phi: 30, c: 8 } },
    moments: { rows: [{ kind: 'pressure', side: 'active', type: 'surcharge', nr: 1, piece: 0, F: 6.4, lever: -2, M: -12.5, use: 'drive', group: 'surcharge' }] } }, { decimals: 2 }));
  checks.push(check(parts.includes('davon aus der Auflast (× 1.50) ΣM q 12.50') && parts.includes('davon Wasser (× 1.05) ΣM w 7.25')
    && parts.includes('davon aus der Auflast (× 1.50) E aq 6.40') && parts.includes('davon Wasser (× 1.20) E w 4.20')
    && parts.includes('Kohäsion in der Sohle nicht angesetzt') && parts.includes('Rechteck aus der Auflast') && parts.includes('treibend (Auflast)'),
  'Stützmauer-Karte: Anteile aus Auflast und Wasser mit Faktor, Sohlkohäsion nicht angesetzt'));
  // Entscheide vom 08.12.2026: Sohlwasserdruck U, gedrückte Breite b_c, tiefere Fuge, Sohldruck mit und ohne q
  const sp0 = { N: 138.75, e: 0.256, valid: true };
  const dec = plainText(wallHtml({ ok: true,
    sliding: { ok: true, F: 1.33, required: 1, N: 151.25, gammaG: 0.8, Nd: 121, U: 12.5, gammaU: 1.2, Nnormal: 106, numerator: 60, denominator: 45, cohesionUsed: true, sole: { phi: 30, c: 10 },
      cohesionWidth: { full: false, L: 1.55 }, deep: { skipped: false, psi: 5.71, N: 159.87, Rd: 76.92, Td: 30.26, F: 2.54, ok: true }, soleOk: true, required: 1,
      level: { depth: 5.1, U: 12.5, N: 118.4, Rd: 57.01, Td: 47.12, F: 1.21, ok: true }, governing: 'level' },
    soilPressure: { ...sp0, U: 12.5, kern: 0.42, sigmaMax: 69.69, sigmaMin: 41.31, inCore: true, maxAt: 'left', governing: 'withoutQ', cases: { withQ: { N: 150, e: 0.123, valid: true }, withoutQ: sp0 } } }, { decimals: 2 }));
  checks.push(check(dec.includes('Wasserdruck auf die Sohle U 12.50') && dec.includes('Eigenlast beim Gleiten N d = 0.80·N 121.00') && dec.includes('N′ = N d − 1.20·U 106.00') && dec.includes('b c = 3·(b/2 − e) 1.55')
    && dec.includes('Tiefere Fuge (Schubnocke): Neigung ψ 5.7') && dec.includes('Waagrechte Fuge (Unterkante Nocke): Tiefe z UK 5.10') && dec.includes('Waagrechte Fuge: Normalkraft N′ 118.40') && dec.includes('F G = 1.21 ≥ 1.00')
    && dec.includes('F G in der Sohle 1.33, in der tieferen Fuge F G,N = 2.54, in der waagrechten Fuge F G,UK = 1.21; massgebend ist die waagrechte Fuge')
    && dec.includes('N S = V S − U 138.75') && dec.includes('massgebend ist der Fall ohne q (anderer Fall: e = 0.123 m)'),
  'Stützmauer-Karte: U im Gleiten und Sohldruck, b_c, tiefere und waagrechte Fuge mit massgebendem Fall, Sohldruck ohne q massgebend'));
  // Entscheide vom 28.12.2026: σ_max mit E_av als Zusatzzeile, der Hauptwert bleibt; hebt E_av an, steht er in Kippen, Gleiten und Ausmitte
  {
    const card = (language, patch, wallPatch, gamma, phi) => {
      setLanguage(language, { store: false });
      const m = exampleModel(EXAMPLES.find((e) => e.id === 'stuetzmauer'));
      Object.assign(m, { q: 0, gws: null, beta: 0, ...patch, layers: [{ ...m.layers[0], side: 'active', h: 9, gamma, phi, c: 0 }] });
      Object.assign(m.wall, { axis: 'toeL', soleAngle: 0, ...wallPatch });
      return wallHtml(compute(sanitizeModel(m), { earth: earthPressure, wall: retainingWall }).wall, { decimals: 2 });
    };
    const before = lang();
    const USUAL = [{ H: 3, alpha: 0, delta: '2/3' }, { pressureOn: 'heel', hW: 300, hFL: 40, hFM: 40, hFR: 40, bL: 70, bW: 30, bWtop: 30, bR: 180 }, 21, 30];
    const LEAN = [{ H: 4, alpha: 12, delta: '0' }, { pressureOn: 'back', hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 60, bW: 120, bWtop: 60, bR: 0 }, 19, 35];
    const WET = [{ H: 4, alpha: 14, delta: '0', gws: 2 }, { pressureOn: 'back', hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 90, bW: 150, bWtop: 60, bR: 40 }, 19, 33];
    const [usual, usualEn, up, upEn, wet, wetEn] = [['de', USUAL], ['en', USUAL], ['de', LEAN], ['en', LEAN], ['de', WET], ['en', WET]].map(([l, args]) => card(l, ...args));
    setLanguage(before, { store: false });
    const [a, b, c, d] = [usual, usualEn, up, upEn].map(plainText);
    checks.push(check(a.includes('63.09 kN/m² σ max (mit E av , rechts, an der Ferse) 80.69 kN/m²') && a.includes('Der Hauptwert rechnet ohne den senkrechten Erddruck E av') && !a.includes('Anhebender'), 'Karte, übliche Mauer: σ_max 63.09 bleibt, Zusatzzeile mit E_av 80.69'));
    checks.push(check(b.includes('63.09 kN/m² σ max (with E av , right, at the heel) 80.69 kN/m²') && b.includes('The main value is calculated without the vertical earth pressure E av'), 'Karte, übliche Mauer: Zusatzzeile englisch'));
    checks.push(check(c.includes('Anhebender Erddruck (mit Lastfaktoren) M av,d 21.56') && c.includes('Anhebender Erddruck (mit Lastfaktoren) E av,d 10.65') && c.includes('F K = 1.62 ≥ 1.00 ✓') && /F G = 0\.92 (?:< )?1\.00 ✗/.test(c), 'Karte, anhebend: M_av,d, E_av,d, F_K = 1.62 und F_G = 0.92'));
    checks.push(check(d.includes('Uplifting earth pressure (with load factors) M av,d 21.56') && d.includes('E av,d 10.65') && !/Erddruck|Anhebend/.test(d), 'Karte, anhebend: englisch'));
    checks.push(check(wet.includes('E<sub>av,ges</sub>') && wetEn.includes('E<sub>av,tot</sub>') && !/<\/sub>,(ges|tot)/.test(wet + wetEn), 'Karte mit Wasser: „E_av,ges“ bzw. „E_av,tot“ ganz tiefgestellt'));
  }
  // Lage der Resultierenden E_av: bis b vor der Spornspitze und b hinter Fersenende bzw. Krone
  {
    const at = (x, top) => eavPlaced({ vertical: { x }, geometry: { b: 2, ...(top ? { terrainAtWall: { right: { x: top } } } : {}) } });
    checks.push(check(at(-1.99, 1) && !at(-2.01, 1) && at(3.99, 1) && !at(4.01, 1) && at(4.99, 3) && !at(5.01, 3) && at(3.99) && !at(4.01) && !at(NaN) && !eavPlaced({}), 'E_av: Lage gilt von −b bis b hinter Fersenende oder Krone'));
  }
  // ΣM_c behält sein Vorzeichen (Entscheid 26.12.2026): Unter der Kippachse vergrössert die Kohäsion das Kippmoment, und das steht da
  const below = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.2, required: 1, stabRaw: 200, driveRaw: 90, cohesionRaw: -3.5 } }, { decimals: 2 }));
  const none0 = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.2, required: 1, stabRaw: 200, driveRaw: 90, cohesionRaw: 0 } }, { decimals: 2 }));
  checks.push(check(/vergrössert das Kippmoment\) ΣM c [−-]3\.50/.test(below) && !none0.includes('ΣM c'), 'Stützmauer-Karte: negatives ΣM_c steht da, mit passender Beschriftung'));
  // „Nicht nachgewiesen“: Die Setzung nur, wenn eine gerechnet ist (Entscheid 26.12.2026)
  const noSet = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.2, required: 1, stabRaw: 200, driveRaw: 90 } }, { decimals: 2 }));
  const withSet = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.2, required: 1, stabRaw: 200, driveRaw: 90 }, settlement: { s: 0.01, sCm: 1, p: 80, B: 2 } }, { decimals: 2 }));
  checks.push(check(noSet.includes('Nicht nachgewiesen: Grundbruch') && !/Setzung/.test(noSet) && withSet.includes('und die Setzung gibt es hier keinen Grenzwert'), 'Stützmauer-Karte: Satz „Nicht nachgewiesen“ nennt die Setzung nur, wenn sie gerechnet ist'));
  // Prüfrunde 26-12: Schubnocke – ΣM_p vorzeichenrichtig (+15.81 über, −20.11 unter der Kippachse = −4.30);
  // M_stb,d = 0.9·120 + 0.7·(−4.30) = 104.99, M_dst,d = 1.35·74 = 99.90, F_K = 1.051
  const keyTip = plainText(wallHtml({ ok: true, tipping: { ok: true, S: 1.051, required: 1, stabRaw: 120, passiveSigned: true, passiveRaw: -4.3, passiveAboveRaw: 15.81,
    passiveBelowRaw: -20.11, gammaPassive: 0.7, driveRaw: 74, MstabDesign: 104.99, MdriveDesign: 99.9 } }, { decimals: 2 }));
  checks.push(check(keyTip.includes('Erdwiderstand (über der Kippachse haltend, darunter kippend) ΣM p −4.30') && !keyTip.includes('Zusätzlich haltend')
    && keyTip.includes('hält über der Kippachse (+15.81 kNm/m) und kippt darunter (−20.11 kNm/m)') && keyTip.includes('F K enthält das (× 0.7)'),
  'Stützmauer-Karte, Schubnocke: ΣM_p negativ gezeigt, welcher Teil hält und welcher kippt, F_K enthält das'));
  // Erdwiderstand höchstens der Schub von hinten (Entscheid 26.12.2026): Die Karte nennt den Anteil f_ph statt 0.7
  const cutTip = { ok: true, S: 1.2, required: 1, stabRaw: 120, passiveRaw: 17.37, gammaPassive: 0.44608, passive: { limited: true, factor: 0.44608 }, driveRaw: 74 };
  const cutCard = plainText(wallHtml({ ok: true, tipping: cutTip }, { decimals: 2 }));
  const cutKey = plainText(wallHtml({ ok: true, tipping: { ...cutTip, passiveSigned: true, passiveRaw: -4.3, passiveAboveRaw: 15.81, passiveBelowRaw: -20.11 } }, { decimals: 2 }));
  const freeCard = plainText(wallHtml({ ok: true, tipping: { ...cutTip, gammaPassive: 0.7, passive: { limited: false, factor: 0.7 } } }, { decimals: 2 }));
  checks.push(check(cutCard.includes('Erdwiderstand (× f ph = 0.4461, nicht mehr als der Schub von hinten) ΣM p 17.37') && cutKey.includes('F K enthält das (× f ph = 0.4461, nicht mehr als der Schub von hinten)') && !/f ph/.test(freeCard),
    'Stützmauer-Karte: begrenzter Erdwiderstand beim Kippen mit seinem Anteil f_ph'));
  // kippt er im Ganzen (ΣM_p < 0), ist die Grenze der Schub mit Lastfaktoren (tipping.passive.design)
  const designCard = plainText(wallHtml({ ok: true, tipping: { ...cutTip, passiveSigned: true, passiveRaw: -4.3, passiveAboveRaw: 15.81, passiveBelowRaw: -20.11, passive: { limited: true, factor: 0.44608, design: {} } } }, { decimals: 2 }));
  checks.push(check(designCard.includes('F K enthält das (× f ph = 0.4461, nicht mehr als der Schub von hinten mit Lastfaktoren)') && !cutCard.includes('Lastfaktoren'), 'Stützmauer-Karte: kippender Erdwiderstand, Grenze mit Lastfaktoren genannt'));
  return { title: 'Oberfläche: Ergebnisse', checks };
}

function statusGroup() {
  const checks = [];
  const all = { earth: true, sheet: true, wall: true };
  const m = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'passiv').model));
  const ep = mockEp();
  const ok = statusOf(m, { ep, sheet: null, wall: null, crashed: [] }, all);
  checks.push(check(ok.level === 'ok' && ok.html.includes('E<sub>ah</sub> = 61.42 kN/m') && ok.html.includes('2.01 ≥ 1.35'), 'Ergebniskopf grün mit E_ah, E_ph und Verhältnis'));
  // mit Wasserdruck rechnet das Verhältnis mit E_ah,ges – der Kopf schreibt es so wie Lösungsweg und Erddruckkarte (Fable-Prüfung 06.12.2026)
  const dryHead = statusOf(m, { ep: { ...ep, polygon: { ...ep.polygon, active: { ...ep.polygon.active, withWater: false } } }, crashed: [] }, all);
  checks.push(check(ok.html.includes('E<sub>ph</sub>/E<sub>ah,ges</sub> = 2.01') && dryHead.html.includes('E<sub>ph</sub>/E<sub>ah</sub> = 2.01'), 'Ergebniskopf mit Wasser: „E_ph/E_ah,ges“, ohne Wasser „E_ph/E_ah“'));
  const low = statusOf(m, { ep: { ...ep, ratio: { ...ep.ratio, value: 1.1, ok: false } }, crashed: [] }, all);
  checks.push(check(low.level === 'bad' && low.html.includes('1.10 &lt; 1.35') === false && low.html.includes('1.10 < 1.35'), 'Verhältnis nicht erfüllt: rot'));
  const warned = statusOf(m, { ep: { ...ep, warnings: [{ code: 'irgendwas', params: {} }] }, crashed: [] }, all);
  checks.push(check(warned.level === 'warn', 'Warnung des Rechenkerns: orange'));
  const failed = statusOf(m, { ep: { ok: false, errors: [{ code: 'fehlerCode', params: {} }], warnings: [] }, crashed: [] }, all);
  checks.push(check(failed.level === 'bad' && failed.html.includes('fehlerCode'), 'Fehler des Rechenkerns: rot mit Meldung (unbekannter Code bleibt sichtbar)'));
  checks.push(check(statusOf(m, { ep: null, crashed: [] }, { earth: false }).level === 'hint', 'Ohne Rechenkern: Hinweis statt Fehler'));
  const empty = emptyModel();
  checks.push(check(statusOf(empty, { ep: null, crashed: [] }, all).level === 'hint', 'Neue Aufgabe ohne Schicht: Hinweis, kein Fehler'));
  const broken = clone(m);
  broken.H = NaN;
  broken.layers[0].phi = 95;
  const st = statusOf(broken, { ep: null, crashed: [] }, all);
  checks.push(check(st.level === 'bad' && st.html.includes('2 Eingaben'), 'Eingabefehler: rot mit Anzahl'));
  const sm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'spundwand-frei').model));
  checks.push(check(statusOf(sm, { ep, sheet: null, crashed: [] }, { earth: true, sheet: false }).level === 'hint', 'Spundwand ohne Rechenkern: Hinweis'));
  const sp = statusOf(sm, { ep, sheet: mockSheet(), crashed: [] }, all);
  checks.push(check(sp.level === 'bad' && sp.html.includes('7.90 m'), 'Spundwand mit nicht erfülltem Grundbruch: rot, Wandlänge im Kopf'));
  const spOk = statusOf(sm, { ep, sheet: { ...mockSheet(), hydraulic: { needed: false } }, crashed: [] }, all);
  checks.push(check(spOk.level === 'ok', 'Spundwand ohne Befund: grün'));
  const spMissing = statusOf(sm, { ep, sheet: { ok: false, errors: [{ code: 'spCoefMissing', params: {} }], warnings: [] }, crashed: [] }, all);
  checks.push(check(spMissing.level === 'bad', 'Spundwand ohne Beiwerte: rot mit Meldung des Rechenkerns'));
  const wm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model));
  const w = statusOf(wm, { ep, wall: { ok: true, tipping: { ok: true }, sliding: { ok: false } }, crashed: [] }, all);
  checks.push(check(w.level === 'bad' && w.html.includes('Gleiten'), 'Stützmauer: nicht erfüllter Nachweis rot'));
  checks.push(check(statusOf(wm, { ep, wall: { ok: true, tipping: { ok: true }, sliding: { ok: true } }, crashed: [] }, all).level === 'ok', 'Stützmauer: alle Nachweise erfüllt grün'));
  const crashed = resultMessages({ ep: null, sheet: null, wall: null, crashed: ['earth'] });
  checks.push(check(crashed.errors.length === 1, 'Abgestürzte Rechnung wird gemeldet'));
  const twice = resultMessages({ ep: { errors: [{ code: 'a' }], warnings: [{ code: 'w' }] }, sheet: { errors: [{ code: 'a' }], warnings: [] }, wall: null, crashed: [] });
  checks.push(check(twice.errors.length === 1 && twice.warnings.length === 1, 'Gleiche Meldung nur einmal'));
  const logError = console.error;
  console.error = () => {}; // der absichtliche Absturz soll die Konsole nicht füllen
  const thrown = compute(m, { earth: { computeEarthPressure: () => { throw new Error('test'); } } });
  console.error = logError;
  // (die Konsole meldet den Absturz, das ist hier gewollt)
  checks.push(check(thrown.ep === null && thrown.crashed[0] === 'earth', 'Stürzt ein Rechenkern ab, läuft die Seite weiter'));
  const order = [];
  compute(sm, { earth: { computeEarthPressure: () => { order.push('e'); return ep; } }, sheet: { computeSheetPile: () => { order.push('s'); return mockSheet(); } }, wall: { computeWall: () => { order.push('w'); return {}; } } });
  checks.push(check(order.join('') === 'es', 'Spundwand rechnet nur im Modus Spundwand, Stützmauer nur im Modus Stützmauer'));
  checks.push(check(compute(m, {}).ep === null, 'Ohne Module: kein Ergebnis, kein Absturz'));

  const issues = issueEntries(broken, { ep: { errors: [{ code: 'epX', params: { field: 'beta' } }, { code: 'epY', params: { field: 'layer.c', layerId: broken.layers[1].id } }], warnings: [{ code: 'epW', field: 'T' }] } });
  checks.push(check(issues.some((i) => i.field === 'H' && i.card === 'general' && i.level === 'error') && issues.some((i) => i.field === 'layer.phi' && i.card === 'layer' && i.text.startsWith('Schicht 1 (aktiv), φ:')), 'Eingabefehler am Feld: H und φ der Schicht, mit Karte und Text'));
  checks.push(check(issues.some((i) => i.field === 'beta' && i.level === 'error') && issues.some((i) => i.field === 'layer.c' && i.id === broken.layers[1].id) && issues.some((i) => i.field === 'T' && i.level === 'warn' && i.card === 'passive'), 'Fehler und Warnungen der Ergebnisse landen am genannten Feld'));
  checks.push(check(issueEntries(emptyModel()).length === 1 && issueEntries(emptyModel())[0].level === 'warn', 'Fehlende Schicht ist ein Hinweis, kein roter Fehler'));
  checks.push(check(cardOfField('wall.bW') === 'wall' && cardOfField('sheetPile.coefAlpha') === 'sheet' && cardOfField('pSole') === 'passive' && cardOfField('layers') === 'layer' && cardOfField('view.decimals') === '', 'Felder gehören zur richtigen Karte'));
  checks.push(check(countsText(m) === '2 Schichten · 1 passiv · H = 5 m' && layerColorIndex(m, 2) === 3 && layerColorIndex(m, 99) === 1 && LAYER_COLORS === 8, 'Zählung und Farbkennung der Schichten'));
  // R4: W nur, wenn Wasserdruck wirkt
  const dry = statusOf(m, { ep: { ...ep, water: { E: 0, parts: [] } }, crashed: [] }, all);
  checks.push(check(!dry.html.includes('W =') && ok.html.includes('W = 41.25'), 'Kopf: „W = 0.00 kN/m“ fällt weg, wenn kein Wasserdruck wirkt'));
  checks.push(check(!statusOf({ ...m, mode: 'atRest' }, { ep: { ok: true, atRest: { E: 3 }, water: { E: 0 } }, crashed: [] }, all).html.includes('W ='), 'Ruhedruck ebenso'));
  // K7: kein Profil reicht im Kopf
  const noneSheet = { ...mockSheet(), hydraulic: { needed: false }, profiles: ['S240', 'S270', 'S355'].map((steel) => ({ series: 'Serie A', steel, name: null, W: null })) };
  const spNone = statusOf(sm, { ep, sheet: noneSheet, crashed: [] }, all);
  checks.push(check(spNone.level === 'bad' && spNone.html.includes('kein Profil reicht'), 'Kopf: „kein Profil reicht“ rot'));
  // Befund 1: ungültige Masse sperren Rechnung und Skizze
  const order1 = [];
  const mocks = { earth: { computeEarthPressure: () => { order1.push('e'); return ep; } }, sheet: { computeSheetPile: () => { order1.push('s'); return mockSheet(); } }, wall: { computeWall: () => { order1.push('w'); return {}; }, wallEmbedment: () => { order1.push('t'); return 1; } } };
  const huge = clone(wm);
  huge.wall.bR = 1e9;
  const hugeRun = compute(huge, mocks);
  checks.push(check(hugeRun.blocked && !order1.length && hugeRun.wall === null && inputIssues(huge).some((i) => i.field === 'wall.bR' && i.code === 'valueRange'), 'Stützmauer mit b_R = 1e9 cm: Feldfehler, nichts gerechnet (gesperrt)'));
  const hugeSp = clone(sm);
  hugeSp.sheetPile.u = 1e9;
  const spRun = compute(hugeSp, mocks);
  checks.push(check(spRun.blocked && spRun.sheet === null && order1.join('') === 'e', 'Spundwand mit u = 1e9: Erddruck ja, Spundwand nicht'));
  // Befund 13: leere Aufgabe – nur der Hinweis, kein roter Kasten
  const emptyRun = compute(emptyModel(), mocks);
  const emptyMsg = resultMessages({ ...emptyRun, ep: { ok: false, errors: [{ code: 'epInputInvalid', params: { count: 1 } }], warnings: [] } });
  checks.push(check(emptyRun.noLayers && emptyMsg.errors.length === 0, 'Leere Aufgabe: kein roter Kasten „Eine Eingabe ist ungültig“, nur der Hinweis'));
  {
    // Prüfrunde 10.12.2026: Spundwand mit ungültiger allgemeiner Eingabe (H = 150 m) rechnet nicht weiter
    const sp = sanitizeModel(clone(EXAMPLES.find((e) => e.model.mode === 'sheetPile').model));
    const okRun = compute(sp, mocks);
    const bad = compute({ ...clone(sp), H: 150 }, mocks);
    checks.push(check(!okRun.blocked && bad.blocked && bad.sheet === null, `Spundwand: H = 150 m hält die Bemessung an (blocked ${bad.blocked}, sheet ${bad.sheet === null ? 'null' : 'gerechnet'})`));
  }
  const emptyWall = { ...emptyModel(), mode: 'wall' };
  order1.length = 0;
  checks.push(check(compute(emptyWall, mocks).wall === null && !order1.includes('w'), 'Ohne aktive Schicht wird das Bauwerk nicht gerechnet (keine Folgefehler)'));
  const textIssue = issueEntries({ ...clone(m), H: NaN }).find((i) => i.field === 'H');
  checks.push(check(textIssue && textIssue.text.startsWith('H: Keine Zahl') && issueEntries({ ...clone(m), H: 500 }).find((i) => i.field === 'H').text.startsWith('H: Wert 500 ausserhalb'), 'Text statt Zahl: „Keine Zahl“ statt „ausserhalb“, mit dem Namen des Felds'));
  {
    // Die Liste der Meldungen steht am Ende der Karte: jede nennt ihr Feld mit dem Formelzeichen der Zeile (Prüfrunde 26.12.)
    const named = new Map();
    for (const example of EXAMPLES) {
      const base = sanitizeModel(clone(example.model));
      const visit = (node, path) => Object.entries(node).forEach(([key, value]) => {
        const at = [...path, key];
        if (value && typeof value === 'object') { visit(value, at); return; }
        if (typeof value !== 'number' && value !== null) return;
        const wrong = clone(base);
        let host = wrong;
        at.slice(0, -1).forEach((k) => { host = host[k]; });
        host[key] = 1e9;
        issueEntries(wrong).filter((i) => i.level === 'error' && /Wert \S+ ausserhalb/.test(i.text)).forEach((i) => named.set(i.field, i.text));
      });
      visit(base, []);
    }
    const raw = [...named].filter(([, text]) => !/^[^:]+: Wert \S+ ausserhalb/.test(text) || /[a-z][A-Z]|^(angle|[a-z]{3,}):/.test(text.split(':')[0]));
    checks.push(check(named.size >= 45 && !raw.length && named.get('wall.keyT').startsWith('t_N: ') && named.get('slope.angle').startsWith('β: ') && named.get('slope.berms.0.z').startsWith('Berme 1, z: '),
      `Jeder Eingabefehler nennt sein Feld (${named.size} Felder${raw.length ? `, ohne Namen: ${raw.map(([f]) => f).join(', ')}` : ''})`));
  }
  checks.push(check(issueDomId({ field: 'layer.phi', id: 3 }, 2) === 'gb-issue-2-layer-phi3' && issueDomId({ field: 'sheetPile.sigma.S240' }, 0) === 'gb-issue-0-sheetPile-sigma-S240', 'Kennung der Meldung für aria-describedby'));
  // K1: Meldungen runden wie Kopf und Karte
  const gap = { ep: { ok: true, errors: [], warnings: [] }, sheet: { ok: false, errors: [{ code: 'spHydInsufficient', params: { F: 1, Fmin: 1.78, T: 4, treq: 32.0449 } }], warnings: [] }, crashed: [] };
  const d0 = resultMessages(gap, { decimals: 0 }).errors[0] || '';
  const d2 = resultMessages(gap, { decimals: 2 }).errors[0] || '';
  // Mindestmass aufgerundet (Prüfrunde 10.12.2026): 32.0449 → „32.05“, mit 0 Stellen „33“
  checks.push(check(d0.includes('33 m') && d2.includes('32.05 m') && d2.includes('1.00') && d2.includes('1.78'), `Meldungen folgen der Stellenwahl, Mindestmass aufgerundet (${d2})`));
  {
    const gov = { ep: { ok: true, errors: [], warnings: [] }, sheet: { ok: true, errors: [], warnings: [{ code: 'spTBelowGov', params: { T: 2.57, Tgov: 2.573 } }] }, crashed: [] };
    const own = { ep: { ok: true, errors: [], warnings: [] }, sheet: { ok: false, errors: [{ code: 'spHydInsufficient', params: { F: 1.7805, Fmin: 1.781, T: 1.7805, treq: 1.781 } }], warnings: [] }, crashed: [] };
    const all = (r) => [...r.errors, ...r.warnings, ...(r.notes || [])].join(' ');
    const g2 = all(resultMessages(gov, { decimals: 2 }));
    const o2 = all(resultMessages(own, { decimals: 2 }));
    checks.push(check(g2.includes('2.58 m') && !g2.includes('2.57 m.') && o2.includes('F = 1.78 < F_min = 1.781'),
      `Spundwand: T_massg aufgerundet („${g2.slice(0, 120)}“), eigenes F_min mit seinen Stellen („${o2.slice(0, 90)}“)`));
  }
  // Gerundete Zahl und Grenzwert widersprechen sich nie (keine „1.35 < 1.35 ✗“): eine Stelle mehr, bis es passt
  const tight = statusOf(m, { ep: { ...ep, ratio: { ...ep.ratio, value: 1.3497, ok: false } }, crashed: [] }, all);
  checks.push(check(tight.level === 'bad' && tight.html.includes('1.3497 < 1.35') && !tight.html.includes('1.35 < 1.35'), `Kopf E_ph/E_ah knapp unter der Grenze: ${plainText(tight.html)}`));
  const tightCard = ratioHtml({ Eph: 82.9, Eah: 61.42, value: 1.3497, required: 1.35, ok: false });
  checks.push(check(tightCard.includes('1.3497 &lt; 1.35') && ratioHtml({ Eph: 83, Eah: 61.42, value: 1.3513, required: 1.35, ok: true }).includes('1.35 ≥ 1.35'), 'Karte E_ph/E_ah: 1.3497 < 1.35, aber 1.3513 → 1.35 ≥ 1.35'));
  const tightWall = wallHtml({ ok: true, tipping: { ok: false, S: 1.4996, required: 1.5, stabRaw: 300, driveNetRaw: 120 }, sliding: { ok: true, F: 1.50004, required: 1.5, N: 200 },
    soilPressure: { N: 210, e: 0.33338, kern: 0.33333, sigmaMax: 96.5, sigmaMin: 0, valid: true, inCore: false, gaping: true, bContact: 1.84, maxAt: 'left' }, settlement: null, moments: { rows: [] } });
  checks.push(check(tightWall.includes('1.4996 &lt; 1.50') && tightWall.includes('1.50 ≥ 1.50') && /0\.3334[\s\S]*0\.3333/.test(plainText(tightWall)) && !/Ausmitte e 0\.33 /.test(plainText(tightWall)),
    'Karte Stützmauer: F_K 1.4996 < 1.50, F_G 1.50 ≥ 1.50, e und b/6 mit so vielen Stellen, dass e > b/6 sichtbar ist'));
  checks.push(check(verdictShown(1.3497, 1.35, false).value === '1.3497' && verdictShown(1.3497, 1.35, true).value === '1.35' && verdictShown(0.6667, 0.66667, true, { kind: 'le', limitDigits: null }).value === '0.67'
    && verdictShown(1.77999, 1.785, false).limit === '1.785' && verdictShown(Infinity, 1.5, true).value === '∞',
  'verdictShown: Stellen nach Urteil, fester Grenzwert genau (1.785), ∞ bleibt ∞'));
  // J_s in ‰ eingegeben: kein gesperrter Mauer-Rechengang, sondern ein Hinweis mit Vorschlag am Feld
  const permille = clone(wm);
  Object.assign(permille.wall, { influenceDepth: 4, Js: 846 });
  const permilleRun = compute(permille, { earth: { computeEarthPressure: () => ep }, wall: { computeWall: () => ({ ok: true, errors: [], warnings: [{ code: 'wallJsPermille', params: { value: 846, suggestion: 0.846, field: 'wall.Js' } }] }), wallEmbedment: () => 1 } });
  const permilleIssue = issueEntries(permille, permilleRun).find((i) => i.field === 'wall.Js');
  checks.push(check(!permilleRun.blocked && permilleRun.wall && !inputIssues(permille).length && permilleIssue && permilleIssue.level === 'warn' && permilleIssue.card === 'wall'
    && permilleIssue.text.startsWith('J_s ist dimensionslos – meintest du 0.846?'), `J_s = 846: Mauer gerechnet, Hinweis am Feld (${permilleIssue && permilleIssue.text})`));
  const absurd = clone(wm);
  Object.assign(absurd.wall, { influenceDepth: 4, Js: 1e9 });
  checks.push(check(inputIssues(absurd).some((i) => i.field === 'wall.Js' && i.code === 'valueRange') && !compute(absurd, mocks).blocked, 'J_s = 1e9: Feldfehler, aber die Mauer rechnet weiter (nur die Setzung fehlt)'));
  return { title: 'Oberfläche: Zustand und Meldungen', checks };
}

// Spundwand: Meldungen ans richtige Feld, „Einbindetiefe übernehmen“ nur bei Abweichung, E_ph/E_ah nicht bei Kap. 8
function sheetUiGroup() {
  const checks = [];
  checks.push(check(sheetField({ code: 'spValueInvalid', params: { name: 'u' } }) === 'sheetPile.u' && sheetField({ code: 'spValueInvalid', params: { name: 'gammaG' } }) === 'sheetPile.gammaG', 'u und γ_G am eigenen Feld'));
  checks.push(check(sheetField({ code: 'spValueInvalid', params: { name: 'H' } }) === null, 'H prüft schon inputIssues (nicht doppelt)'));
  checks.push(check(sheetField({ code: 'spCoefInvalid', params: { name: 'beta' } }) === 'sheetPile.coefBeta' && sheetField({ code: 'spSigmaInvalid', params: { steel: 'S270' } }) === 'sheetPile.sigma.S270' && sheetField({ code: 'spHydFminInvalid', params: {} }) === 'sheetPile.Fmin', 'Beiwert, σ_zul und F_min am eigenen Feld'));
  const sm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'spundwand-frei').model));
  const marked = issueEntries(sm, { sheet: { errors: [{ code: 'spSigmaInvalid', params: { steel: 'S355', value: 0 } }], warnings: [] } });
  checks.push(check(marked.some((i) => i.field === 'sheetPile.sigma.S355' && i.card === 'sheet' && i.level === 'error'), 'Spundwand-Fehler erscheint in der Spundwand-Karte'));
  const offer = sheetHtml({ ...mockSheet(), Tgov: 3.901 }, { T: 2.5 });
  checks.push(check(offer.includes('data-action="sheet-adopt"') && offer.includes('3.91'), 'Abweichende Einbindetiefe: Knopf mit aufgerundetem T_gov'));
  checks.push(check(!sheetHtml({ ...mockSheet(), Tgov: 3.9 }, { T: 3.9 }).includes('sheet-adopt') && !sheetHtml(mockSheet()).includes('sheet-adopt'), 'T stimmt bzw. unbekannt: kein Knopf'));
  const ep = mockEp();
  checks.push(check(!plainText(earthHtml({ ...ep, mode: 'sheetPile' })).includes('/ E') && plainText(earthHtml({ ...ep, mode: 'earth' })).length > 0, 'E_ph/E_ah nicht im Spundwand-Modus'));
  return { title: 'Oberfläche: Spundwand-Bedienung', checks };
}

function selfCheckGroup() {
  const checks = [];
  checks.push(check(judgeValue(10, 10).state === 'good' && judgeValue(10.02, 10).state === 'good' && judgeValue(10.15, 10).state === 'near' && judgeValue(11, 10).state === 'off' && judgeValue(-10, 10).state === 'flip', 'Bewertung: stimmt, fast, daneben, Vorzeichen'));
  const ep = mockEp();
  const m = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'passiv').model));
  const targets = selfCheckTargets(m, ep);
  const keys = targets.map((t) => t.key).join(',');
  checks.push(check(keys === 'aE,az,pE,pz,wE,wz,ratio', `Ziele: E_ah, E_ph, Wasser je mit Angriff, Verhältnis (${keys})`));
  checks.push(check(selfCheckTargets(m, null).length === 0 && selfCheckTargets(m, { ok: false }).length === 0, 'Ohne Ergebnis keine Felder'));
  const rest = selfCheckTargets(m, { ok: true, active: null, passive: null, water: null, ratio: null, atRest: { E: 33.3, z: 2 } });
  checks.push(check(rest.length === 2 && rest[0].label.includes('E<sub>0h</sub>'), 'Ruhedruck: E_0h und Angriff'));
  const result = evaluateEntries(targets, { aE: '61,42', pE: '120', wE: 'abc', az: '' }, { decimals: 2, checked: true });
  checks.push(check(result.verdicts.aE.state === 'good' && result.verdicts.pE.state === 'bad' && result.verdicts.wE.state === 'bad' && result.verdicts.az.state === '' && result.filled === 2 && result.right === 1, 'Prüfen: Komma als Dezimalzeichen, daneben, keine Zahl, leer'));
  checks.push(check(evaluateEntries(targets, { aE: '5' }, { checked: false }).verdicts.aE.text === '' && evaluateEntries(targets, {}, { shown: true }).verdicts.aE.solution === '61.42 kN/m', 'Vor dem Prüfen keine Bewertung; „Lösung zeigen“ nennt den Wert'));
  checks.push(check(summaryText(2, 2).includes('2 von 2') && summaryText(0, 0) === '' && groupTitle('water') === 'Wasserdruck', 'Zusammenfassung'));
  // Lob nur, wenn jeder Wert stimmt: „≈ fast“ ist bis 2 % daneben (wie shared/self-check.js, RE-6)
  const close = evaluateEntries(targets, { aE: fixed(targets[0].value * 1.01, 2) }, { decimals: 2, checked: true });
  checks.push(check(targets[0].key === 'aE' && close.verdicts.aE.state === 'near' && close.near === 1 && close.right === 1
    && summaryText(2, 2).includes('sauber gerechnet') && !summaryText(close.filled, close.right, close.near).includes('sauber gerechnet') && summaryText(close.filled, close.right, close.near) === '1 von 1 Wert stimmt.',
  'Zusammenfassung: kein „sauber gerechnet!“, wenn ein Wert nur fast stimmt'));
  // Komma mit drei Ziffern dahinter: auf Deutsch Dezimalzeichen, auf Englisch Tausender (vorher still 1.5, tausendmal zu
  // klein). Beim Umschalten behält eine eingetragene Lösung ihren Wert.
  {
    const before = lang();
    const item = [{ key: 'az', label: 'z', value: 1.5, unit: 'm', group: 'active' }];
    const typed = { az: '1,500' };
    try {
      setLanguage('de', { store: false });
      keepEntries(typed);
      const de = [parseNumber('1,500'), evaluateEntries(item, typed, { checked: true }).verdicts.az.state];
      setLanguage('en', { store: false });
      const en = parseNumber('1,500');
      keepEntries(typed);
      const kept = evaluateEntries(item, typed, { checked: true }).verdicts.az.state;
      checks.push(check(de[0] === 1.5 && de[1] === 'good' && en === 1500 && kept === 'good' && typed.az === '1.500',
        `„1,500“: Deutsch ${de[0]}, Englisch ${en}; die eigene Lösung bleibt beim Umschalten ${typed.az}`));
    } finally {
      setLanguage(before, { store: false });
    }
  }
  // Spundwand: nur die Werte nach Kap. 8 (der geschichtete Erddruck spielt dort keine Rolle), A nur verankert
  const sm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'spundwand-frei').model));
  const sheet = { Hfict: 5.2, L: 7.1, Treq: 2.1, M: 120.5, A: 55, W: { S240: 753, S270: 669, S355: 502 }, anchored: false, hydraulic: { needed: true, Gp: 40, F: 2 } };
  const spKeys = selfCheckTargets(sm, ep, { sheetPile: sheet }).map((t) => t.key).join(',');
  checks.push(check(spKeys === 'spHf,spL,spT,spM,spW,hydG,hydF', `Spundwand: H′, L, T, M, W_erf, Grundbruch, ohne Anker kein A (${spKeys})`));
  const spAnchored = selfCheckTargets(sm, ep, { sheetPile: { ...sheet, anchored: true, hydraulic: { needed: false } } }).map((t) => t.key).join(',');
  checks.push(check(spAnchored === 'spHf,spL,spT,spM,spA,spW', `Spundwand verankert: mit A, Grundbruch nicht nötig (${spAnchored})`));
  const spBeam = selfCheckTargets(sm, ep, { sheetPile: { ...sheet, Hfict: null, L: 11.1, anchored: true, hydraulic: { needed: false }, beam: { maxA: [{ nr: 1, A: 90 }, { nr: 2, A: 120 }] } } });
  checks.push(check(spBeam.map((t) => t.key).join() === 'spT,spM,spA1,spA2,spW' && spBeam.find((t) => t.key === 'spA2').value === 120, `Mehrfach verankert: jede Ankerlage ein Feld, ohne H′ und L_erf (${spBeam.map((t) => t.key).join()})`));
  checks.push(check(selfCheckTargets(sm, ep, {}).length === 0 && selfCheckTargets(sm, ep).length === 0, 'Spundwand ohne Ergebnis: keine Felder'));
  // Stützmauer: Erddruck und die Nachweise; Unendliches (ohne Antrieb) und ungültiger Sohldruck fallen weg
  const wm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model));
  const wall = { tipping: { S: 1.85 }, sliding: { F: 1.42, trivial: false }, soilPressure: { valid: true, e: 0.31, sigmaMax: 96.5 }, settlement: { valid: true, sCm: 1.2 } };
  const wAll = selfCheckTargets(wm, ep, { wall }).map((t) => t.key);
  const wKeys = wAll.join(',');
  checks.push(check(/aE,az,.*mTip,mSlide,mE,mSmax,mSet$/.test(wKeys) && !wAll.includes('ratio') && new Set(wAll).size === wAll.length, `Stützmauer: Erddruck, Kippen, Gleiten, Sohldruck, Setzung, Schlüssel eindeutig (${wKeys})`));
  const wNone = selfCheckTargets(wm, ep, { wall: { tipping: { S: Infinity }, sliding: { F: 3, trivial: true }, soilPressure: { valid: false, e: 9 }, settlement: null } }).filter((t) => t.key.startsWith('m'));
  checks.push(check(wNone.length === 0, 'Stützmauer: ohne Antrieb, trivial oder ungültig keine Felder'));
  // Schubnocke: der kleinere F_G zählt – massgebend die tiefere Fuge (Entscheid 08.12.2026)
  const slideOf = (sliding) => (selfCheckTargets(wm, ep, { wall: { ...wall, sliding } }).find((t) => t.key === 'mSlide') || {}).value;
  checks.push(check(slideOf({ F: 1.42, trivial: false, governing: 'deep', deep: { F: 0.93 } }) === 0.93 && slideOf({ F: 1.42, trivial: false, governing: 'sole', deep: { F: 2.1 } }) === 1.42
    && slideOf({ F: Infinity, trivial: true, governing: 'deep', deep: { F: 1.7 } }) === 1.7
    // waagrechte Fuge auf der Höhe der Nockenunterkante (Entscheid 26.12.2026)
    && slideOf({ F: 1.42, trivial: false, governing: 'level', deep: { F: 1.6 }, level: { F: 1.18 } }) === 1.18, 'Stützmauer mit Schubnocke: F_G der massgebenden Fuge'));
  checks.push(check(groupTitle('sheet').includes('Spundwand') && groupTitle('hydraulic').includes('Grundbruch') && groupTitle('wall').includes('Kippen'), 'Überschriften für Spundwand, Grundbruch und Stützmauer'));
  return { title: 'Oberfläche: Eigene Lösung prüfen', checks };
}

function wideGroup() {
  const checks = [];
  checks.push(check(clampSplit('0.1') === SPLIT_MIN && clampSplit(0.9) === SPLIT_MAX && clampSplit('') === null && clampSplit('x') === null && clampSplit(0.4) === 0.4, 'Breitbild: Anteil der Skizze auf 25–75 % begrenzt, leer = Standard'));
  checks.push(check(near(splitAt(516, 1032), 0.5, 1e-9) && splitAt(0, 1032) === SPLIT_MIN && splitAt(5, 10) === SPLIT_DEFAULT, 'Anteil aus der Lage des Zeigers'));
  checks.push(check(stepSplit(null, 1) === 0.53 && stepSplit(0.74, 1) === SPLIT_MAX && stepSplit(0.26, -1) === SPLIT_MIN, 'Pfeiltasten in 3-%-Schritten'));
  checks.push(check(splitColumns(null) === null && splitColumns(0.4).sketch === '40.0fr' && splitColumns(0.4).result === '60.0fr', 'Spalten fürs CSS'));
  checks.push(check(stickyTop(900, 500, 62) === 74 && stickyTop(600, 700, 62) === -112, 'Stehenbleibende Skizze: Abstand oben'));
  // Grösse der Skizze auf grossen Bildschirmen (figureFitFor, 10.12.2026)
  const laptop = figureFitFor(700, 900);
  const ultra = figureFitFor(1900, 1100);
  const big = figureFitFor(1200, 900);
  const low = figureFitFor(2500, 450);
  checks.push(check(laptop.k === 1 && laptop.draw === 700 && laptop.room === 0, 'Skizze im schmalen Feld (700 px): wie bisher, ohne Vergrösserung'));
  checks.push(check(low.k === 1 && low.room === 0, 'Skizze im niedrigen Fenster (450 px frei): wie bisher'));
  checks.push(check(near(ultra.k, 1.3) && ultra.draw === Math.round(1900 / 1.3) && ultra.room === Math.floor(1100 / 1.3), 'Skizze auf dem Breitbild: Schrift höchstens 1.3-fach, Zeichnung schmaler, Höhe in eigenen Einheiten'));
  checks.push(check(big.k > 1 && big.k < 1.3 && big.draw < 1200, `Skizze mittlerer Grösse: Schrift wächst mit (k = ${big.k.toFixed(3)})`));
  return { title: 'Oberfläche: Breitbild', checks };
}

// ganze englische Ausgabe der Oberflächenlogik ohne deutsche Wörter
function englishGroup() {
  const checks = [];
  setLanguage('en', { store: false });
  let outputs = [];
  let isEn = false;
  try {
    isEn = lang() === 'en';
    const ep = mockEp();
    const m = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'passiv').model));
    const sm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'spundwand-frei').model));
    const wm = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model));
    const all = { earth: true, sheet: true, wall: true };
    const broken = clone(m);
    broken.H = NaN;
    broken.layers[2].gamma = 5;
    const start = defaultModel();
    const fresh = switchMode(start, 'sheetPile', []);
    const own = switchMode(start, 'sheetPile', ['beta', 'delta']);
    const targets = selfCheckTargets(m, ep);
    outputs = [
      ['earthHtml', plainText(earthHtml(ep))],
      ['earthHtml leer', plainText(earthHtml(null) + earthHtml(null, { available: false }))],
      ['atRest', plainText(earthHtml({ ok: true, atRest: { E: 1, z: 1, parts: [part()] }, polygon: { atRest: { Eh: 1, phiMean: 30, delta: 0, theta: 0, E: 1, Ev: 0 } } }))],
      ['sheetHtml', plainText(sheetHtml({ ...mockSheet(), A: 55 }) + sheetHtml(null) + sheetHtml(null, { available: false }) + sheetHtml({ ...mockSheet(), hydraulic: { needed: false } }))],
      ['wallHtml', plainText(wallHtml({ ...{ ok: true, tipping: { ok: true, S: 1.85, required: 1, stabRaw: 300, driveNetRaw: 120 }, sliding: { ok: false, F: 0.82, required: 1, N: 200 }, soilPressure: { N: 210, e: 0.31, kern: 0.5, sigmaMax: 96.5, sigmaMin: 12, valid: true, inCore: true, maxAt: 'left' }, settlement: null, moments: { rows: [{ kind: 'concrete', F: 80, lever: 1.2, M: 96, use: 'stab' }, { kind: 'pressure', side: 'active', type: 'tri', nr: 1, piece: 0, F: 40, lever: -1.5, M: -60, use: 'drive' }] } }, geometry: { b: 3, D: 4.5, T: 0.5 }, settlement: { s: 0.01, sCm: 1, p: 80, B: 3, MEm: 30 }, soilPressure: { N: 210, e: 0.7, kern: 0.5, sigmaMax: 96.5, sigmaMin: 0, valid: true, gaping: true, bContact: 2.4 }, axis: { x: 0 } }) + wallHtml({ tipping: { ok: true, noDrive: true }, sliding: { ok: true, trivial: true }, soilPressure: { N: 1, valid: false } }) + wallHtml(null) + wallHtml(null, { available: false }))],
      ['status', plainText([
        statusOf(m, { ep, crashed: [] }, all), statusOf(m, { ep: null, crashed: [] }, {}), statusOf(emptyModel(), { ep: null, crashed: [] }, all), statusOf(broken, { ep: null, crashed: [] }, all),
        statusOf(m, { ep: { ok: false, errors: [], warnings: [] }, crashed: [] }, all), statusOf(sm, { ep, sheet: mockSheet(), crashed: [] }, all), statusOf(sm, { ep, crashed: [] }, { earth: true }),
        statusOf(sm, { ep, sheet: { ok: false, errors: [] }, crashed: [] }, all), statusOf(wm, { ep, crashed: [] }, { earth: true }), statusOf(wm, { ep, wall: { ok: false, errors: [] }, crashed: [] }, all),
        statusOf(wm, { ep, wall: { ok: true, tipping: { ok: false }, sliding: { ok: true } }, crashed: [] }, all), statusOf(wm, { ep, wall: { ok: true, tipping: { ok: true } }, crashed: [] }, all), statusOf(wm, { ep, wall: { ok: true }, crashed: [] }, all),
        statusOf({ ...m, mode: 'atRest' }, { ep: { ok: true, atRest: { E: 3 }, water: { E: 1 } }, crashed: [] }, all),
      ].map((s) => s.html).join(' '))],
      ['messages', resultMessages({ ep: null, crashed: ['earth'] }).errors.join(' ')],
      ['issues', issueEntries(broken).map((i) => i.text).join(' ') + issueEntries(emptyModel()).map((i) => i.text).join(' ')],
      ['modes', MODES.map((mode) => `${modeName(mode)} ${modeDescription(mode)}`).join(' ')],
      ['modeNotice', plainText(modeNoticeHtml(fresh.model, { applied: fresh.applied }) + modeNoticeHtml(own.model, null))],
      ['figure', plainText(EXAMPLES.map((e) => fallbackFigure(sanitizeModel(clone(e.model)))).join(' '))],
      ['counts', EXAMPLES.map((e) => countsText(e.model)).join(' ')],
      ['examples', EXAMPLES.map((e) => `${exampleTitle(e)} ${exampleModel(e).title}`).join(' ') + exampleMenu(EXAMPLES).map((g) => g.title).join(' ')],
      ['ago', [0, 5, 200, 1500, 6000].map((min) => agoText(1e12 - min * 60000, 1e12)).join(' ')],
      ['selfCheck', plainText(targets.map((t) => t.label).join(' ')) + Object.values(evaluateEntries(targets, { aE: '61.42', az: '3.15', pE: '-123.456', pz: '9', wE: 'x' }, { checked: true, shown: true }).verdicts).map((v) => `${v.text} ${v.solution}`).join(' ')
        + summaryText(2, 2) + summaryText(1, 1) + summaryText(3, 1) + ['earth', 'water', 'check'].map(groupTitle).join(' ')],
    ];
  } finally {
    setLanguage('de', { store: false });
  }
  const found = outputs.map(([id, text]) => [id, germanIn(text)]).filter(([, words]) => words.length);
  checks.push(check(isEn && !found.length, `Englische Ausgabe (${outputs.length} Teile: Tabellen, Zustand, Meldungen, Moduswechsel, Skizze, Prüfen) ohne deutsche Wörter${found.length ? ` – ${found.slice(0, 8).map(([id, words]) => `${id}: ${words.join(', ')}`).join('; ')}` : ''}`));
  checks.push(check(lang() === 'de', 'Danach gilt wieder Deutsch'));
  return { title: 'Oberfläche: Englisch ohne deutsche Reste', checks };
}

// Gemeinsamer Stand der App-Familie (Prüfrunde 3): Sprache, Farbschema, Kopfzeile, Bildexport, Offline-Speicher
async function familyGroup() {
  const checks = [];
  // Sprache: alter Schlüssel von Grundbauer wird einmal übernommen, ?lang= gilt vor allem
  const store = (values) => {
    const data = { ...values };
    return { get: (key) => (key in data ? data[key] : null), set: (key, value) => { data[key] = value; }, data };
  };
  const a = store({ [OLD_LANGUAGE_KEY]: 'en' });
  const b = store({ [OLD_LANGUAGE_KEY]: 'en', [LANGUAGE_KEY]: 'de' });
  const c = store({ [OLD_LANGUAGE_KEY]: '' });
  checks.push(check(adoptOldLanguage(a.get, a.set) === 'en' && a.data[LANGUAGE_KEY] === 'en'
    && adoptOldLanguage(b.get, b.set) === '' && b.data[LANGUAGE_KEY] === 'de'
    && adoptOldLanguage(c.get, c.set) === '' && !(LANGUAGE_KEY in c.data), 'Sprache: grundbauer-web-language wird einmal nach baustatik-web-lang übernommen, eine gemeinsame Wahl bleibt'));
  checks.push(check(pickLang({ asked: 'en', get: () => 'de', browser: 'de' }).code === 'en' && pickLang({ asked: null, get: (key) => (key === LANG_KEY ? 'en' : null), browser: 'de' }).code === 'en', 'Sprache: ?lang=en gilt vor der gespeicherten Wahl, sonst gilt baustatik-web-lang'));
  // Die gemeinsamen Module folgen der Sprache von Grundbauer (js/shared-lang.js)
  const before = lang();
  setLanguage('en', { store: false });
  const sharedEn = sharedLang() === 'en' && sharedT('Neue Version da') === 'New version available' && sharedT('Schrift grösser') === 'Larger text';
  setLanguage('de', { store: false });
  const sharedDe = sharedLang() === 'de' && sharedT('Neue Version da') === 'Neue Version da';
  setLanguage(before, { store: false });
  checks.push(check(sharedEn && sharedDe, 'Sprache: shared/ übersetzt mit dem gemeinsamen Wörterbuch und folgt jedem Wechsel (js/shared-lang.js)'));
  // Farbschema: gemeinsamer Schlüssel, der alte eigene wird zuerst übernommen
  const themes = { [OLD_THEME_KEY]: 'dark', 'fachwerker-theme': 'light' };
  const picked = pickTheme((key) => themes[key] || null, OLD_THEME_KEY);
  checks.push(check(picked.theme === 'dark' && picked.migrate && pickTheme((key) => (key === THEME_KEY ? 'light' : 'dark'), OLD_THEME_KEY).theme === 'light', 'Farbschema: baustatik-web-theme, sonst einmalig grundbauer-web-theme (vor den Schlüsseln der anderen Apps)'));
  checks.push(check(themeColorFor('auto', '(prefers-color-scheme: dark)') === THEME_COLORS.dark && themeColorFor('auto', '(prefers-color-scheme: light)') === THEME_COLORS.light
    && themeColorFor('dark', '(prefers-color-scheme: light)') === THEME_COLORS.dark && themeColorFor('light', '(prefers-color-scheme: dark)') === THEME_COLORS.light && THEME_COLORS.light === '#2563eb', 'Browserleiste (theme-color): blau, Auto nach System, Hell und Dunkel fest'));
  checks.push(check(EXPORT_WIDTH === 860, 'Bild speichern: feste Breite 860 wie in allen Apps (shared/export-image.js)'));
  checks.push(check(savedText('Übung.json') === 'Als „Übung.json“ gespeichert.', 'Speichern: Toast „Als „Name.json“ gespeichert.“ wie in den anderen Apps'));
  const html = await readIndexHtml();
  if (html) {
    checks.push(check(html.includes('data-header') && html.includes('class="hdr-menu-button"') && html.includes('id="langControl"') && !html.includes('languageSelect'), 'Kopfzeile über shared/header.js, Sprache als DE | EN statt Auswahlliste'));
    checks.push(check((html.match(/<meta name="theme-color"[^>]*>/g) || []).length === 2 && html.includes('content="#2563eb" media="(prefers-color-scheme: light)"'), 'index.html: theme-color hell und dunkel (media), blau'));
    checks.push(check(html.includes('id="exportMenu"') && html.includes('data-export="png"') && html.includes('data-export="svg"'), 'Skizze: Menü „Bild speichern“ mit PNG und SVG'));
    const modules = ['./shared/header.js', './shared/sw-update.js', './shared/i18n-en.js', './js/shared-lang.js'];
    checks.push(check(modules.every((path) => html.includes(`"${path}": "${path}?v=`)), 'Import-Map kennt die neuen Module (modulepreload: tests-modules.js)'));
  }
  const sw = await readWebFile('sw.js');
  if (sw) {
    checks.push(check(sw.includes('function offlinePage') && sw.includes('url.pathname === SCOPE') && sw.includes("type !== 'version'") && sw.includes('olderCaches'), 'sw.js: offline nur die App selbst, sonst eine Offline-Seite; Version für „Neue Version da“; alter Speicher bleibt für offene Tabs'));
    const listed = ['./shared/header.js', './shared/sw-update.js', './shared/i18n-en.js', './js/shared-lang.js'].every((path) => sw.includes(`"${path}?v=`));
    checks.push(check(listed && !/"\.\/js\/tests/.test(sw), 'sw.js: alle Module im Offline-Speicher, die Tests nicht'));
  }
  const tests = await readWebFile('tests.html');
  if (tests) checks.push(check(tests.includes("await import('./js/tests.js')") && tests.includes('Internetverbindung'), 'tests.html: Selbsttest offline mit klarem Satz statt endlos „Läuft …“'));
  // Schrift-Zoom ist CSS zoom auf <html> und rechnet vh mit: Bei 90 % endete die Eingabespalte ein Zehntel über dem
  // Fensterrand. Die Eingabespalte regelt shared/app.css selbst (vh durch --ui-zoom, gleich wie in StatiCulator); keine
  // eigene Regel mehr, die das überdeckt. Die stehende Skizze im Breitbild teilt vh ebenso durch --ui-zoom.
  const [css, figCss, appJs, sharedCss, skCss, solUi] = await Promise.all(['css/grundbauer.css', 'css/figure.css', 'js/app.js', 'shared/app.css', 'css/solution-sketch.css', 'js/solution-ui.js'].map(readWebFile));
  if (css && figCss && appJs && sharedCss) {
    checks.push(check(!/\.inputs\s*\{[^}]*max-height/.test(css) && sharedCss.includes('100vh / var(--ui-zoom, 1)')
      && figCss.includes('max-height: calc(100vh / var(--ui-zoom, 1) - 150px - var(--gb-sbar-h, 0px))') && appJs.includes("initZoom($('zoomControl'), wideChanged)") && !(css + figCss + appJs).includes('--gb-zoom'),
    'Schrift-Zoom: Eingabespalte (shared/app.css) und stehende Skizze teilen durch --ui-zoom und reichen auch bei 90 % und 125 % bis an den Fensterrand'));
    // Erddruck: die hohe Leiste drückte die Skizze im Breitbild auf 209 px; Leiste, Karte und Knöpfe hängen an der Seite. „load“ gibt es
    // auch bei der Böschung (Auflast abrücken), darum gelten die Knöpfe hier nur beim Erddruck
    checks.push(check(/gb-stacked\.gb-mode-earth \{ max-height: max\(420px,/.test(figCss) && appJs.includes('free: freeStandingNow() }') && appJs.includes('own = earthSuggestBarHtml(embedmentSuggestion());')
      && appJs.includes("} else if (state.model.mode === 'earth' && ['free', 'load', 'dig', 'strip'].includes(kind)) {"),
    'Erddruck: Skizze im Breitbild mindestens 420 px hoch; Leiste, Kartenhinweis und die vier neuen Knöpfe sind angeschlossen, nur beim Erddruck'));
  }
  // Das Fenster „Skizze gross zeigen“ war bei 150 % breiter als der Bildschirm (320 px: 437 px)
  if (skCss && solUi) {
    const rules = [...skCss.matchAll(/dialog\.gb-sk-zoom \{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/max-(?:width|height):([^;]+);/g)].map((r) => r[1]));
    checks.push(check(rules.length === 4 && rules.every((r) => /100d?v[wh] \/ var\(--ui-zoom, 1\)/.test(r)) && solUi.includes('const narrow = window.innerWidth <= 560;') && skCss.includes('@media (max-width: 560px)'),
      'Schrift-Zoom: Das Fenster „Skizze gross zeigen“ teilt vw und vh durch --ui-zoom und bleibt im Bildschirm'));
  }
  return { title: 'Oberfläche: gemeinsamer Stand der App-Familie', checks };
}

// Stil der Skizze (model.view.style, Menü „Stil“) und Zoom der Skizze (nur Bildschirm, nicht im Modell)
// Prüfrunde 26.12.: Darstellung, die nur im CSS steckt
async function layoutRulesGroup() {
  const checks = [];
  const [css, sol, appJs] = await Promise.all(['css/grundbauer.css', 'css/solution.css', 'js/app.js'].map(readWebFile));
  if (!css || !sol || !appJs) return { name: 'Darstellung: Tabellenkopf, Rollhinweis, Druckkopf', checks: [check(true, 'CSS nicht lesbar – übersprungen')] };
  checks.push(check(/\.inputs table\.gb-layers \{ display: table;/.test(css) && /\.inputs table\.gb-layers > thead \{ display: table-header-group; \}/.test(css)
    && /\.inputs table\.gb-layers > tbody \{ display: table-row-group; \}/.test(css), 'Bodenschichten: Kopf und Felder in derselben Tabelle, h, γ, φ, c und M_E stehen über ihren Spalten'));
  const wrap = (css.match(/\n  \.gb-table-wrap \{ background:[^}]*\}/) || [''])[0];
  checks.push(check((wrap.match(/no-repeat local/g) || []).length === 2 && (wrap.match(/no-repeat scroll/g) || []).length === 2, 'Rollende Tabellen: Schatten am Rand, an dem es weitergeht, in allen Karten'));
  checks.push(check(/\.gb-partbar \{ position: sticky;[^}]*flex-wrap: wrap/.test(sol) && !/\.gb-partbar \{[^}]*overflow-x: auto/.test(sol) && sol.includes('--gb-partbar-h'), 'Abschnittsleiste bricht um statt ohne Zeichen zu rollen; Sprungziele kennen ihre Höhe'));
  checks.push(check(/\.topbar \{ position: relative; top: 0;/.test(css), 'Druck aus dem breiten Fenster: Logo und Name bleiben auf Seite 1 (top: 0)'));
  checks.push(check(/:not\(\.why, \.d-terms, \.sol-sk\) \{ border-left: 0;/.test(sol) && /\.results \{ padding-right: 1px; \}/.test(css), 'Druck: Rahmen der Schritt-Skizzen rundum geschlossen, mit Abstand zum Text'));
  checks.push(check(/const checking = isCovered\(\) && !\(state\.last && state\.last\.blocked\)/.test(appJs) && /const covered = checking && hasResult\(model, state\.last\);/.test(appJs) && /covered \? \{ errors: \[\], warnings: \[\] \}/.test(appJs) && /if \(checking\) warnings\.length = 0;/.test(appJs),
    '„Eigene Lösung prüfen“: auch ein nicht erfüllter Nachweis verrät das Ergebnis nicht; ohne Ergebnis bleibt der Eingabefehler stehen'));
  const html = await readIndexHtml();
  checks.push(check(!/<option[^>]*>[^<]*_/.test(html) && !/\['char', L\('[^']*_/.test(appJs), 'Auswahllisten ohne rohen Unterstrich (F_erf)'));
  const wallSl = wallHtml({ ok: true, geometry: { b: 2, D: 3, T: 1 } });
  checks.push(check(/<span class="gb-kv-f">T = D − H<\/span>/.test(wallSl), 'Ergebniskarte: Formel in der Beschriftung bleibt beim Umbruch zusammen'));
  return { name: 'Darstellung: Tabellenkopf, Rollhinweis, Druckkopf', checks };
}

async function sketchViewGroup() {
  const checks = [];
  const base = sanitizeModel(clone(EXAMPLES[0].model));
  const withView = (view) => ({ ...base, view });
  // Alte Stände mit dem Haken hatch öffnen wie gewählt; ohne Angabe und bei unbekannten Stilen der Standard „Schraffur“
  const read = (view, report = null) => sanitizeModel(withView(view), report).view;
  checks.push(check(DEFAULT_SKETCH_STYLE === 'hatch' && read({ decimals: 2, pressure: 'normal', hatch: true }).style === 'hatch' && read({ hatch: false }).style === 'simple' && read({}).style === 'hatch'
    && read(undefined).style === 'hatch' && emptyModel().view.style === 'hatch' && defaultModel().view.style === 'hatch',
  'Stil: Standard „Schraffur“ (Start, ohne Angabe); alter Haken hatch: true → „Schraffur“, abgewählt → „Einfach“'));
  checks.push(check(SKETCH_STYLES.join() === 'simple,hatch,book,sepia,accent' && SKETCH_STYLES.every((style) => read({ style }).style === style)
    && read({ style: 'accent', hatch: true }).style === 'accent' && read({ style: 'book', hatch: true }).style === 'book' && read({ style: 'simple', hatch: true }).style === 'simple',
  'Stil: Einfach, Schraffur, Lehrbuch, Sepia und Tusche bleiben; ein neuer Wert style geht dem alten Haken vor'));
  const report = [];
  const odd = read({ style: 'aquarell' }, report);
  const report2 = [];
  checks.push(check(odd.style === 'hatch' && read({ style: 7, hatch: false }, report2).style === 'hatch' && report.includes('view.style') && report2.includes('view.style') && fieldPathText('view.style') === 'Stil der Skizze',
    'Stil: unbekannter Wert → Standard „Schraffur“, beim Öffnen gemeldet als „Stil der Skizze“'));
  checks.push(check(Object.keys(read({ hatch: true, style: 'hatch' })).join() === 'decimals,pressure,style' && Object.keys(emptyModel().view).join() === 'decimals,pressure,style',
    'Modell: view = { decimals, pressure, style } ohne den alten Haken hatch'));
  // Link und Datei: alter Stand mit hatch, neuer mit style; Format-Version bleibt 1
  const oldLink = decodeLink(b64(JSON.stringify({ v: 1, model: withView({ decimals: 2, pressure: 'normal', hatch: true }) })));
  const oldFile = parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: withView({ decimals: 1, pressure: 'overlay', hatch: true }) }));
  checks.push(check(oldLink.model.view.style === 'hatch' && !oldLink.warnings.length && oldFile.model.view.style === 'hatch' && oldFile.model.view.pressure === 'overlay' && !oldFile.warnings.length,
    'Link und Datei aus der Zeit vor dem Menü „Stil“ (hatch: true) öffnen mit Schraffur, ohne Hinweis'));
  const ink = withView({ decimals: 2, pressure: 'normal', style: 'accent' });
  checks.push(check(decodeLink(encodeLink(ink)).model.view.style === 'accent' && parseModelFile(modelFileText(ink)).model.view.style === 'accent' && FORMAT_VERSION === 1,
    'Link und Datei behalten den Stil „Tusche“ (Format-Version bleibt 1)'));
  const kept = ['book', 'sepia'].every((style) => {
    const model = withView({ decimals: 2, pressure: 'normal', style });
    const link = decodeLink(encodeLink(model));
    const file = parseModelFile(modelFileText(model));
    return link.model.view.style === style && !link.warnings.length && file.model.view.style === style && !file.warnings.length;
  });
  checks.push(check(kept, 'Link und Datei behalten die Stile „Lehrbuch“ und „Sepia“, ohne Hinweis'));
  // Bild speichern: Lehrbuch und Sepia behalten ihre Serifenschrift (Times New Roman kennt auch Word), sonst serifenlos
  const sans = "'Segoe UI', Arial, Helvetica, sans-serif";
  checks.push(check(['book', 'sepia'].every((style) => imageFont(style, FIGURE_STYLE_DEFS).startsWith("'Times New Roman'") && /serif$/.test(imageFont(style, FIGURE_STYLE_DEFS)))
    && ['simple', 'hatch', 'accent', 'aquarell', undefined].every((style) => imageFont(style, FIGURE_STYLE_DEFS) === sans) && imageFont('book', null) === sans
    && imageFont('constructor', FIGURE_STYLE_DEFS) === sans,
  'Bild speichern: Lehrbuch und Sepia in Times New Roman, die anderen Stile serifenlos'));
  // Zoom: Grenzen, Stufen, Mausrad
  checks.push(check(ZOOM_MIN === 1 && ZOOM_MAX === 4 && ZOOM_STEPS[0] === ZOOM_MIN && ZOOM_STEPS[ZOOM_STEPS.length - 1] === ZOOM_MAX && ZOOM_STEPS.every((s, i) => i === 0 || s > ZOOM_STEPS[i - 1]),
    'Zoom: 100 % bis 400 %, Stufen aufsteigend'));
  checks.push(check(clampZoom(0.5) === 1 && clampZoom(9) === 4 && clampZoom(NaN) === 1 && clampZoom(undefined) === 1 && clampZoom(2.2) === 2.2, 'Zoom: Werte ausserhalb bleiben in 100 … 400 %'));
  let up = ZOOM_MIN;
  const path = [];
  for (let i = 0; i < 10; i++) { up = stepZoom(up, 1); path.push(up); }
  let down = ZOOM_MAX;
  for (let i = 0; i < 10; i++) down = stepZoom(down, -1);
  checks.push(check(path.slice(0, 6).join() === '1.25,1.5,2,2.5,3,4' && path.slice(5).every((z) => z === ZOOM_MAX) && down === ZOOM_MIN && stepZoom(ZOOM_MIN, -1) === ZOOM_MIN
    && stepZoom(1.3, 1) === 1.5 && stepZoom(1.3, -1) === 1.25 && stepZoom(99, 1) === ZOOM_MAX && stepZoom(-5, -1) === ZOOM_MIN,
  'Zoom: + und − gehen von Stufe zu Stufe und bleiben an den Grenzen stehen'));
  const notch = wheelZoom(1, -100);
  checks.push(check(wheelZoom(1, 100) === 1 && notch > 1.15 && notch < 1.3 && Math.abs(wheelZoom(notch, 100) - 1) < 1e-9 && wheelZoom(3.9, -5000) === 4 && wheelZoom(1.2, 5000) === 1
    && wheelZoom(2, -3, 1) > 2 && wheelZoom(2, NaN) === 2 && wheelZoom(2, -1, 2) <= 4,
  'Zoom mit Strg + Mausrad: stufenlos, eine Raste etwa × 1.2, hin und zurück gleich, Grenzen 100 % und 400 %'));
  checks.push(check(zoomText(1) === '100 %' && zoomText(2.5) === '250 %' && zoomText(1.226) === '123 %' && zoomText(10) === '400 %', 'Zoom: Anzeige in Prozent („250 %“)'));
  // Rahmen der vergrösserten Skizze: wächst in den freien Platz unter der Karte (Fenster 1000, Kopfleiste 62 → Karte
  // höchstens 1000 − 74 − 12 = 914 hoch), nie kleiner als eingepasst, nie höher als die vergrösserte Skizze
  const frame = (need, card) => zoomFrameHeight({ fit: 400, need, card, viewport: 1000, topbar: 62 });
  checks.push(check(frame(500, 600) === 500 && frame(900, 600) === 714 && frame(Infinity, 600) === 714 && frame(900, 950) === 400 && frame(300, 600) === 400
    && frame(NaN, 600) === 400 && zoomFrameHeight({ fit: 400, need: 900, card: NaN, viewport: 1000, topbar: 62 }) === 400,
  'Zoom: Rahmen wächst nach unten, solange die Karte ins Fenster passt (sonst Höhe der eingepassten Skizze)'));
  const appText = await readWebFile('js/app.js');
  const drawStart = appText.indexOf('function drawFigure()');
  // drawFigure zeichnet mit drawFigureSvg und zeigt mit showFigureSvg (seit 10.12.2026 aufgeteilt): alle drei zusammen
  const drawBody = ['function drawFigure()', 'function drawFigureSvg(', 'function showFigureSvg(']
    .map((name) => { const at = appText.indexOf(name); return at < 0 ? '' : appText.slice(at, appText.indexOf('\n}', at)); }).join('\n');
  checks.push(check(appText.includes('zoomFrameHeight({ fit: fit.rh, need, card: cardHeight, viewport, topbar })') && drawStart > 0
    && drawBody.indexOf("$('figureNote').textContent") > 0 && drawBody.indexOf("$('figureNote').textContent") < drawBody.lastIndexOf('layoutFigureZoom();'),
  'app.js: Rahmenhöhe aus zoomFrameHeight, der Hinweis unter der Skizze steht vor dem Einpassen fest'));
  checks.push(check(/fallbackFigure\(model, \{[^}]*style: figureStyle\(model\)/.test(drawBody), 'drawFigure gibt der vorläufigen Skizze den gewählten Stil'));
  // Der Zoom gehört nicht ins Modell: Datei und Link tragen ihn nicht, auch wenn ein Stand ihn enthält
  const zoomed = sanitizeModel({ ...base, zoom: 3, view: { ...base.view, zoom: 2.5, style: 'hatch' } });
  const file = modelFileText(zoomed);
  const link = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encodeLink(zoomed).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  checks.push(check(!/zoom/i.test(file) && !/zoom/i.test(JSON.stringify(link)) && zoomed.zoom === undefined && zoomed.view.zoom === undefined && zoomed.view.style === 'hatch',
    'Zoom nicht in Datei und Link (sanitizeModel lässt ihn weg)'));
  // Böschungsskizze: Ergebnisse über die Legende ein- und ausblenden – nur im Speicher der Seite, nicht im Modell
  {
    const slopeModel = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'boeschung-weiche-schicht').model));
    const fileBefore = modelFileText(slopeModel);
    const linkBefore = encodeLink(slopeModel);
    const keyBefore = modelKey(slopeModel);
    const start = slopeHiddenList();
    const shownArc = toggleSlopeLayer('arc');
    const shownFree = toggleSlopeLayer('free');
    const mid = slopeHiddenList();
    const backArc = toggleSlopeLayer('arc');
    const backFree = toggleSlopeLayer('free');
    checks.push(check(start.length === 0 && shownArc === false && shownFree === false && mid.join() === 'arc,free' && backArc === true && backFree === true
      && slopeHiddenList().length === 0 && toggleSlopeLayer('') === false && slopeHiddenList().length === 0,
    'Böschungsskizze: toggleSlopeLayer blendet aus und wieder ein (Zustand nur im Speicher, beim Laden alles eingeblendet)'));
    checks.push(check(modelFileText(slopeModel) === fileBefore && encodeLink(slopeModel) === linkBefore && modelKey(slopeModel) === keyBefore
      && !/hidden|slopeHidden|toggle/i.test(fileBefore) && !/hidden|toggle/i.test(JSON.stringify(sanitizeModel({ ...slopeModel, view: { ...slopeModel.view, hidden: ['arc'] } }).view)),
    'Böschungsskizze: Ein- und Ausblenden nicht in Datei, Link und Modell (sanitizeModel lässt view.hidden weg)'));
    const slopeCall = (drawBody.match(/drawSlopeFigure\(model, last\.slope, ([^;]+)\);/) || ['', ''])[1];
    checks.push(check(slopeCall === '{ ...view, hidden: [...slopeHidden], toggles: !printing && !exportWidth }'
      && /function saveImage[\s\S]*?exportWidth = width;\s*\$\('figure'\)\.__html = null;\s*drawFigure\(\);/.test(appText)
      && /addEventListener\('beforeprint', \(\) => \{[\s\S]*?printing = true;[\s\S]*?drawFigure\(\);/.test(appText),
    'Böschungsskizze: Druck und „Bild speichern“ zeichnen neu und tragen den Zustand ohne Knöpfe (toggles nur am Bildschirm)'));
    const initStart = appText.indexOf('function initSlopeToggles()');
    const initBody = appText.slice(initStart, appText.indexOf('\n}', initStart));
    const historyFns = ['function recordHistory', 'function stepHistory', 'function snapshotText', 'function encodeLink', 'function modelFileText']
      .map((name) => { const at = appText.indexOf(name); return at < 0 ? '' : appText.slice(at, appText.indexOf('\n}', at)); }).join('\n');
    checks.push(check(initStart > 0 && appText.includes('initSlopeToggles();') && initBody.includes("addEventListener('click'") && initBody.includes("addEventListener('keydown'")
      && initBody.includes("event.key !== 'Enter' && event.key !== ' '") && initBody.includes('event.preventDefault()') && initBody.includes('.focus(')
      && /pointerdown[\s\S]{0,260}closest\('\[data-sl-toggle\]'\)\) return;/.test(appText) && !/slopeHidden/.test(historyFns),
    'Böschungsskizze: Knöpfe mit Klick, Enter und Leertaste, Fokus bleibt nach dem Neuzeichnen, Ziehen im Zoom nicht auf den Knöpfen, nicht im Rückgängig'));
    checks.push(check(drawBody.includes("box.setAttribute('role', box.querySelector('[data-sl-toggle]') ? 'group' : 'img')"),
      'Böschungsskizze: mit Knöpfen ist #figure eine Gruppe (Kinder von role="img" wären für Bildschirmleser nur Bild)'));
    const figureCss = await readWebFile('css/figure.css');
    checks.push(check(/\.gb-sketch \.gb-sl-toggle \{ pointer-events: all; cursor: pointer; \}/.test(figureCss) && /\.gb-sl-toggle:focus-visible \.gb-sl-toggle-hit \{ stroke:/.test(figureCss)
      && /@media print \{\s*\.gb-sketch \.gb-sl-toggle \{ cursor: auto; \}\s*\.gb-sketch \.gb-sl-toggle-hit \{ display: none; \}/.test(figureCss),
    'css/figure.css: Knöpfe der Legende mit Hand-Zeiger und Fokusring nur am Bildschirm'));
  }
  // index.html: Menü „Stil“ neben „Bild speichern“, Haken „Schraffur“ weg, Zoom-Leiste mit Beschriftungen
  const html = await readIndexHtml();
  if (html) {
    const card = html.slice(html.indexOf('id="figureCard"'), html.indexOf('id="figure" class'));
    const radios = [...card.matchAll(/<input type="radio" name="figureStyle" value="([^"]+)"/g)].map((m) => m[1]);
    checks.push(check(radios.join() === SKETCH_STYLES.join() && card.indexOf('id="styleMenu"') > 0 && card.indexOf('id="styleMenu"') < card.indexOf('id="exportMenu"')
      && /<details class="view-menu[^"]*" id="styleMenu">/.test(card) && card.includes('role="radiogroup"') && (card.match(/ checked>/g) || []).length === 1,
    'index.html: Menü „Stil“ (Einfach, Schraffur, Lehrbuch, Sepia, Tusche) als Radiogruppe direkt vor „Bild speichern“'));
    // jeder Stil mit kurzem Namen und Untertitel in beiden Sprachen (Schlüssel style<Name> und style<Name>Hint)
    const named = SKETCH_STYLES.every((style) => {
      const key = `style${style[0].toUpperCase()}${style.slice(1)}`;
      const label = card.match(new RegExp(`value="${style}"[^>]*> <span class="gb-style-name"><span data-l10n="([^"]+)">([^<]+)</span> <small data-l10n="([^"]+)">([^<]+)</small>`));
      return label && label[1] === key && label[3] === `${key}Hint` && UI_TEXTS[key] && UI_TEXTS[`${key}Hint`] && UI_TEXTS[key][0] === label[2] && UI_TEXTS[`${key}Hint`][0] === label[4];
    });
    checks.push(check(named && UI_TEXTS.styleBook.join() === 'Lehrbuch,Textbook' && UI_TEXTS.styleSepia.join() === 'Sepia,Sepia',
      'index.html: jeder Stil mit Namen und Untertitel, Deutsch wie in UI_TEXTS (Lehrbuch, Sepia)'));
    checks.push(check(!html.includes('hatchCheck') && !html.includes('view.hatch') && !/data-l10n="hatch"/.test(html), 'index.html: Haken „Schraffur“ in der Karte „Darstellung“ entfernt'));
    const zoomIds = ['figZoomOut', 'figZoomIn', 'figZoomFit'];
    checks.push(check(zoomIds.every((id) => new RegExp(`<button type="button" id="${id}"[^>]* aria-label="[^"]+" data-l10n-aria="[^"]+"`).test(card)) && card.includes('id="figZoomValue"')
      && /class="gb-zoom" role="group" aria-label="[^"]+" data-l10n-aria="zoomGroup"/.test(card),
    'index.html: Zoom-Leiste − / Prozent / + / Einpassen mit aria-label in beiden Sprachen'));
  }
  return { title: 'Oberfläche: Stil und Zoom der Skizze', checks };
}

// Offline-Speicher (sw.js) in einem nachgebildeten Browser mit dem Speicher der vorigen Version: Skripte ohne
// Versionsnummer (Selbsttest) kommen immer aus dem Netz, nie aus einem Speicher – der Live-Selbsttest vom 07.12.2026
// zeigte sonst (zweimal) die Testzahl der vorigen Version. Alte Tabs bekommen unter alter Adresse weiter ihre Datei.
async function serviceWorkerGroup() {
  const title = 'Offline-Speicher: Dateien nach einem Update';
  const source = await readWebFile('sw.js');
  const version = (source.match(/const VERSION = '(\d+)'/) || [])[1];
  if (!version) return { title, checks: [check(false, 'sw.js mit Versionsnummer lesbar')] };
  const base = 'https://app.test/grundbauer/';
  const href = (request) => (typeof request === 'string' ? new URL(request, base).href : request.url);
  const store = new Map(); // Speichername → Map(Adresse → Antwort), in der Reihenfolge des Anlegens wie im Browser
  const open = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const entries = store.get(name);
    return { match: async (request) => entries.get(href(request)), put: async (request, response) => { entries.set(href(request), response); }, addAll: async () => {} };
  };
  const caches = {
    open: async (name) => open(name),
    keys: async () => [...store.keys()],
    delete: async (name) => store.delete(name),
    match: async (request) => {
      for (const name of store.keys()) {
        const hit = await open(name).match(request);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const answer = (body, ok = true) => ({ body, ok, type: 'basic', clone() { return this; }, text: async () => String(body) });
  const net = new Map();
  let online = true;
  let hanging = null; // hängendes Netz: die Antwort kommt erst mit hanging()
  const timers = []; // Uhr des Service Workers: läuft im Test erst ab, wenn der Test es sagt
  const fetch = async (request) => {
    if (!online) throw new TypeError('offline');
    if (hanging) await new Promise((resolve) => { hanging = resolve; });
    return net.has(request.url) ? answer(net.get(request.url)) : answer('', false);
  };
  const handlers = {};
  const self = {
    registration: { scope: base }, location: { origin: 'https://app.test' }, skipWaiting: () => {},
    clients: { claim: async () => {}, matchAll: async () => [] }, addEventListener: (type, fn) => { handlers[type] = fn; },
  };
  try {
    new Function('self', 'caches', 'fetch', 'Response', 'setTimeout', source)(self, caches, fetch, class { constructor(body) { this.body = body; } }, (fn, ms) => { timers.push({ fn, ms }); });
  } catch (error) {
    return { title, checks: [check(false, `sw.js lässt sich nachgebildet starten: ${error.message}`)] };
  }
  const get = async (path) => {
    let result = null;
    handlers.fetch({ request: { method: 'GET', url: new URL(path, base).href, mode: 'cors' }, respondWith: (promise) => { result = promise; }, waitUntil: () => {} });
    const body = result ? await result.then((response) => (response ? response.body : 'leer'), () => 'Fehler') : 'durchgelassen';
    await new Promise((resolve) => setTimeout(resolve, 0)); // cache.put läuft nach der Antwort
    return body;
  };
  const old = 'grundbauer-202601010000';
  const now = `grundbauer-${version}`;
  await open(old).put('js/tests.js', answer('Tests alt'));
  await open(old).put('js/app.js?v=202601010000', answer('App alt'));
  await open(old).put('icons/alt.png', answer('Symbol alt'));
  await open(now).put(`js/app.js?v=${version}`, answer('App neu'));
  net.set(href('js/tests.js'), 'Tests neu');
  net.set(href(`js/app.js?v=${version}`), 'App aus dem Netz');
  const checks = [];
  checks.push(check(await get('js/tests.js') === 'Tests neu' && !(await open(now).match('js/tests.js')),
    'Testdatei ohne Versionsnummer: nach einem Update aus dem Netz (nicht aus dem Speicher der vorigen Version), nicht gemerkt'));
  // Ein älterer Service Worker hatte Testdateien in seinem eigenen Speicher gemerkt und lieferte sie nach dem nächsten
  // Update noch einmal aus (zweiter Live-Selbsttest vom 07.12.2026): auch dann gilt das Netz
  await open(now).put('js/tests-figure.js', answer('Figur-Tests alt'));
  net.set(href('js/tests-figure.js'), 'Figur-Tests neu');
  checks.push(check(await get('js/tests-figure.js') === 'Figur-Tests neu', 'Testdatei ohne Versionsnummer: immer aus dem Netz, auch wenn der Speicher dieser Version eine alte hat'));
  checks.push(check(await get(`js/app.js?v=${version}`) === 'App neu' && await get('js/app.js?v=202601010000') === 'App alt',
    'Modul mit Versionsnummer aus dem Speicher; ein alter Tab bekommt unter alter Adresse die alte Datei'));
  // KaTeX lädt index.html ohne Versionsnummer, es steht aber in der Liste: aus dem Speicher dieser Version, ohne aufs Netz
  // zu warten. Aus dem Netz fehlten offline alle Formeln, und bei hängendem Netz blieb die App rund 50 s leer, weil
  // js/app.js erst nach diesem defer-Skript läuft (Leistungsprüfung 21.12.2026).
  const katex = 'vendor/katex/katex.min.js';
  await open(now).put(katex, answer('KaTeX'));
  net.set(href(katex), 'KaTeX aus dem Netz');
  const katexOnline = await get(katex);
  hanging = () => {};
  let katexHanging = null;
  handlers.fetch({ request: { method: 'GET', url: href(katex), mode: 'no-cors' }, respondWith: (promise) => { promise.then((response) => { katexHanging = response.body; }, () => {}); }, waitUntil: () => {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const katexInTime = katexHanging;
  hanging();
  hanging = null;
  online = false;
  const katexOffline = await get(katex);
  online = true;
  checks.push(check(katexOnline === 'KaTeX' && katexInTime === 'KaTeX' && katexOffline === 'KaTeX',
    'KaTeX (ohne Nummer, in der Liste): aus dem Speicher dieser Version – sofort, auch offline und bei hängendem Netz'));
  online = false;
  checks.push(check(await get('icons/alt.png') === 'Symbol alt' && await get('js/tests-neu.js') === 'Fehler' && await get('js/tests.js') === 'Fehler',
    'Offline: Datei ohne Nummer notfalls aus einem älteren Speicher; Skripte des Selbsttests nicht (der braucht das Netz)'));
  // Seite selbst: zuerst aus dem Netz; antwortet es nicht, nach höchstens 3 s aus dem Speicher (vorher rund 30 s leer)
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const openPage = (path) => {
    const page = { body: null, waits: [] };
    handlers.fetch({ request: { method: 'GET', url: new URL(path, base).href, mode: 'navigate' }, respondWith: (promise) => { promise.then((r) => { page.body = r.body; }, () => { page.body = 'Fehler'; }); }, waitUntil: (p) => page.waits.push(p) });
    return page;
  };
  // Seiten dieser Version tragen ?v=<Version> in ihren Adressen (tools/stamp-web-version.mjs)
  const page1 = `Seite 1 <script src="js/app.js?v=${version}">`;
  const page2 = `Seite 2 <script src="js/app.js?v=${version}">`;
  online = true;
  net.set(href('./'), page1);
  const first = openPage('./');
  await tick();
  checks.push(check(first.body === page1 && (await open(now).match('./')).body === page1, 'Seite: kommt aus dem Netz und liegt danach im Speicher'));
  // hängendes Netz: nach NAV_TIMEOUT die gespeicherte Seite, die späte Antwort fürs nächste Mal
  const late = async (body) => {
    timers.length = 0;
    hanging = () => {};
    net.set(href('./'), body);
    const slow = openPage('./');
    await tick();
    const before = slow.body;
    timers.forEach((timer) => timer.fn());
    await tick();
    const inTime = slow.body;
    hanging();
    await tick();
    await Promise.all(slow.waits);
    hanging = null;
    return { before, inTime, after: slow.body, ms: timers.length === 1 ? timers[0].ms : NaN };
  };
  const slow = await late(page2);
  checks.push(check(slow.before === null && slow.ms <= 2500 && slow.inTime === page1 && slow.after === page1 && (await open(now).match('./')).body === page2,
    `Netz antwortet nicht: Seite nach ${slow.ms / 1000} s aus dem Speicher, die späte Antwort wird für das nächste Mal gespeichert`));
  // Kommt spät die Seite einer neueren Version (gerade veröffentlicht), gehört sie nicht in diesen Speicher: Ihre Module
  // fehlen hier, offline startete die App sonst leer (Änderungsprüfung 21.12.2026). Den neuen Speicher füllt ihr eigener
  // Service Worker.
  const newer = await late('Seite C <script src="js/app.js?v=209901010000">');
  checks.push(check(newer.inTime === page2 && (await open(now).match('./')).body === page2,
    'Späte Seite einer neueren Version: nicht im Speicher dieser Version (dort fehlen ihre Module), die gespeicherte bleibt'));
  timers.length = 0;
  online = false;
  const gone = openPage('./');
  const other = openPage('tests.html');
  await tick();
  await tick();
  checks.push(check(gone.body === page2 && String(other.body).includes('Offline') && timers.length <= 1, 'Ohne Netz: die App sofort aus dem Speicher, andere Seiten mit der kurzen Offline-Seite'));
  return { title, checks };
}

// Modus Böschung in der Oberfläche: Neigung als Winkel oder 1 : n, Beispiele, Eingabeprüfung, Rechnung über compute(),
// Kopfzeile, Ergebniskarte und vorläufige Skizze (Rechenkern: eigene Tests in tests-slope.js)
async function slopeUiGroup() {
  const checks = [];
  checks.push(check(MODES.includes('slope') && modeName('slope') && modeDescription('slope'), 'Modus „Böschung“ ist bekannt, mit Namen und Beschreibung'));
  checks.push(check(near(slopeRatioOf(slopeAngleOf(1.5)), 1.5, 1e-4) && slopeAngleOf(2) === 26.565 && slopeAngleOf(1) === 45
    && Number.isNaN(slopeAngleOf(0)) && Number.isNaN(slopeAngleOf(-1)) && Number.isNaN(slopeRatioOf(90)) && Number.isNaN(slopeRatioOf(NaN)),
  'Neigung: Winkel ↔ 1 : n (auf 0.001° gerundet), ungültige Werte ergeben NaN'));
  // Bermen: Teilhöhen aus H und z, waagrechte Länge ↔ Neigung (l = h · n), z. B. oben 2.41 hoch und 1.60 lang
  {
    const bm = { H: 5.16, slope: { angle: 45, berms: [{ z: 2.75, b: 2, angle: null }] } };
    const a1 = slopeAngleOfLength(1.6, slopePartHeight(bm, 1));
    checks.push(check(near(slopePartHeight(bm, 0), 2.75, 1e-12) && near(slopePartHeight(bm, 1), 2.41, 1e-12) && Number.isNaN(slopePartHeight(bm, 2))
      && slopeLengthShown(45, 2.75) === '2.75' && a1 === 56.42 && a1 === slopeAngleOf(1.6 / 2.41) && slopeLengthShown(a1, 2.41) === '1.6'
      && Number.isNaN(slopeAngleOfLength(0, 2)) && Number.isNaN(slopeAngleOfLength(1, NaN)) && slopeLengthShown(null, 2) === ''
      && Number.isNaN(slopePartHeight({ H: 5, slope: { berms: [{ z: 6, b: 1, angle: null }] } }, 1)),
    'Bermen: Höhe je Teil aus H und z, waagrechte Länge ↔ Neigung (1.60 bei 2.41 m Höhe → 56.42°, zurück 1.6)'));
  }

  const slopes = EXAMPLES.filter((e) => e.model.mode === 'slope');
  checks.push(check(slopes.length >= 3, `Beispiele der Böschung vorhanden (${slopes.length})`));
  const models = slopes.map((e) => sanitizeModel(clone(e.model)));
  const clean = models.filter((model) => inputIssues(model).length).map((model, i) => slopes[i].id);
  checks.push(check(!clean.length, `Böschungsbeispiele ohne Eingabefehler${clean.length ? ` – ${clean.join(', ')}` : ''}`));
  checks.push(check(models.every((model) => modelKey(decodeLink(encodeLink(model)).model) === modelKey(model)) && models.every((model) => model.slope && Number.isFinite(model.slope.angle)),
    'Böschung: Link hin und zurück behält slope (Winkel, Auflast, Wasser, F_erf)'));
  {
    const bad = clone(models[0]);
    bad.slope.angle = 0;
    bad.slope.Freq = 0;
    const paths = inputIssues(bad).map((issue) => issue.field || issue.path || '');
    checks.push(check(paths.includes('slope.angle') && paths.includes('slope.Freq') && cardOfField('slope.angle') === 'general',
      `Böschung: Winkel 0° und F_erf = 0 sind Eingabefehler auf der Karte „Allgemein“ (${paths.join(', ')})`));
    const blocked = compute(bad, {});
    checks.push(check(blocked.blocked && !blocked.slope && !blocked.ep && !blocked.crashed.length, 'Böschung mit Eingabefehler: Rechnung angehalten, kein Erddruck, kein Absturz'));
  }
  {
    const none = compute(models[0], {});
    const st = statusOf(models[0], none, { earth: true, sheet: true, wall: true, slope: false });
    checks.push(check(!none.slope && !none.ep && !none.crashed.length && st.level === 'hint', 'Böschung ohne Rechenkern: kein Erddruck, Kopfzeile mit Hinweis'));
  }
  const figures = SKETCH_STYLES.flatMap((style) => models.map((model) => fallbackSlopeFigure(model, { style })));
  const broken = clone(models[1]);
  broken.H = NaN;
  broken.slope.angle = NaN;
  broken.gws = -3;
  figures.push(fallbackSlopeFigure(broken), fallbackSlopeFigure(emptyModel()));
  checks.push(check(figures.every((svg) => svg.startsWith('<svg') && !/NaN|undefined|Infinity/.test(svg)), 'Böschung: vorläufige Skizze für alle Stile und auch bei ungültigen Werten ohne NaN'));
  checks.push(check(/text-anchor="end">β = /.test(fallbackSlopeFigure(models[0])) && /H = 6 m/.test(fallbackSlopeFigure(models[0])),
    'Böschung: vorläufige Skizze mit H und β (β in der Luft neben der Böschung)'));
  // Bermen: Anzahl wählen, Umriss der vorläufigen Skizze, Eingabefehler
  {
    const one = resizeBerms([], 1, 6);
    const three = resizeBerms(one, 3, 6);
    const back = resizeBerms(three, 1, 6);
    checks.push(check(one.length === 1 && one[0].z === 3 && one[0].b === 1.5 && one[0].angle === null
      && three.length === 3 && three[0].z === 3 && three[1].z === 4 && three[2].z === 4.5 && back.length === 1 && back[0].z === 3
      && resizeBerms([], 1, NaN)[0].z === null && resizeBerms(three, 0, 6).length === 0,
    'Bermen: neue auf H·n/(n+1) über den bisherigen (3 | 4 | 4.5 m bei H = 6), weniger kürzt die Liste'));
    const outline = slopeOutline(6, 45, [{ z: 3, b: 2, angle: null }]);
    const plainOutline = slopeOutline(6, 45, [{ z: 7, b: 2, angle: null }]);
    checks.push(check(outline.length === 4 && near(outline[0].x, -8) && near(outline[1].x, -5) && near(outline[2].x, -3) && outline[3].x === 0
      && plainOutline.length === 2 && near(plainOutline[0].x, -6),
    'Bermen: Umriss Fuss → Berme → Kante; ungültige Bermen bleiben in der vorläufigen Skizze weg'));
    const withBerm = models.find((model) => Array.isArray(model.slope.berms) && model.slope.berms.length);
    checks.push(check(!!withBerm && /<svg/.test(fallbackSlopeFigure(withBerm)) && !/NaN|undefined/.test(fallbackSlopeFigure(withBerm)),
      'Böschung mit Berme: Beispiel vorhanden, vorläufige Skizze ohne NaN'));
    if (withBerm) {
      const bad = clone(withBerm);
      bad.slope.berms = [{ z: 7, b: 0, angle: 95 }, { z: 1, b: 1, angle: null }];
      const issues = inputIssues(bad);
      const fields = issues.map((issue) => `${issue.code}:${issue.field}`);
      checks.push(check(fields.includes('bermAboveCrest:slope.berms.0.z') && fields.includes('valueRange:slope.berms.0.b') && fields.includes('valueRange:slope.berms.0.angle')
        && issues.every((issue) => cardOfField(issue.field) === 'general'),
      `Bermen: Fehler am Feld (${fields.join(', ')})`));
      bad.slope.berms = [{ z: 3, b: 1, angle: null }, { z: 2, b: 1, angle: null }];
      checks.push(check(inputIssues(bad).some((issue) => issue.code === 'bermOrder' && issue.field === 'slope.berms.1.z'), 'Bermen: nicht aufsteigend ist ein Fehler an der oberen Berme'));
    }
  }

  const slope = await tryImport('./slope.js');
  if (!slope || typeof slope.computeSlope !== 'function') {
    checks.push(check(true, 'Rechenkern der Böschung (slope.js) fehlt noch – Rechnung über compute() übersprungen'));
    return { title: 'Oberfläche: Böschung', checks };
  }
  const failed = [];
  for (const [i, model] of models.entries()) {
    const result = compute(model, { slope });
    const sl = result.slope;
    const st = statusOf(model, result, { earth: true, sheet: true, wall: true, slope: true });
    const html = slopeHtml(sl, { decimals: 2 });
    const problems = [];
    if (!sl || !sl.ok || result.crashed.length) problems.push(`sl.ok: ${resultMessages(result).errors.join(' | ')}`);
    if (sl && sl.ok && !(Number.isFinite(sl.F) && sl.F > 0)) problems.push('F');
    if (!/F<sub>min<\/sub> = /.test(st.html) || !['ok', 'warn', 'bad'].includes(st.level)) problems.push(`Kopfzeile ${st.level}`);
    if (sl && sl.ok && (st.level === 'bad') === sl.verdict.ok) problems.push('Urteil');
    if (!html || /NaN|undefined/.test(html)) problems.push('Ergebniskarte');
    if (problems.length) failed.push(`${slopes[i].id}: ${problems.join(', ')}`);
  }
  checks.push(check(!failed.length, `Böschung: alle Beispiele rechnen über compute(), Kopfzeile und Ergebniskarte ohne NaN${failed.length ? ` – ${failed.join('; ')}` : ''}`));

  // Prüfung der Oberfläche 07.12.2026
  const all = { earth: true, sheet: true, wall: true, slope: true };
  const byId = (id) => models[slopes.findIndex((e) => e.id === id)];
  const keepLang = lang();
  setLanguage('de', { store: false });
  try {
    {
      // Kopfzeile bei nicht erfülltem Nachweis: „<“ maskiert, sonst streicht die Ansage für Bildschirmleser „< 1.50 = F<sub>“
      const model = byId('boeschung-gws-auflast');
      const st = model ? statusOf(model, compute(model, { slope }), all) : { html: '', level: '' };
      const spoken = st.html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<');
      checks.push(check(st.level === 'bad' && st.html.includes(' &lt; ') && !/ < /.test(st.html) && /Fmin = 1\.40 < 1\.50 = Ferf/.test(spoken),
        `Böschung: Kopfzeile ✗ mit maskiertem „<“, als Text vollständig („${spoken}“)`));
    }
    {
      // Erläuterungen (Überschlag ohne Kohäsion, flache Kreise) färben die Kopfzeile nicht gelb, echte Warnungen schon
      const model = byId('boeschung-lehm');
      const result = model ? compute(model, { slope }) : {};
      const codes = ((result.slope && result.slope.warnings) || []).map((w) => w.code);
      const st = model ? statusOf(model, result, all) : { level: '' };
      checks.push(check(codes.length > 0 && codes.every((code) => SLOPE_NOTES.includes(code)) && st.level === 'ok' && resultMessages(result).warnings.length === codes.length,
        `Böschung: nur Erläuterungen (${codes.join(', ')}) → Kopfzeile grün, die Hinweise stehen weiter unter der Skizze`));
      const wet = clone(model);
      wet.gws = 2;
      wet.slope.water = 'level';
      wet.slope.Freq = 1;
      for (const layer of wet.layers) layer.c += 10;
      const wetResult = compute(wet, { slope });
      const wetCodes = ((wetResult.slope && wetResult.slope.warnings) || []).map((w) => w.code);
      const wetSt = statusOf(wet, wetResult, all);
      checks.push(check(wetCodes.includes('slWaterAboveToe') && wetResult.slope.verdict.ok && wetSt.level === 'warn', `Böschung: echte Warnung (slWaterAboveToe) → Kopfzeile gelb (${wetSt.level})`));
    }
    {
      // Ergebniskarte: Zahlen und Begriffe wie im Lösungsweg
      const model = byId('boeschung-gws-auflast');
      const sl = compute(model, { slope }).slope;
      const html = slopeHtml(sl, { decimals: 2 });
      const text = plainText(html);
      const theta = fx(sl.wedge.theta, 2);
      checks.push(check(text.includes('β 26.565 °') && text.includes(`θ ${theta} °`), `Böschung, Karte: β wie eingegeben (26.565°) und θ mit zwei Stellen (${theta}°) wie im Lösungsweg`));
      checks.push(check(/F<sub>∞<\/sub> \([^)]*mit Kohäsion\)/.test(html) && text.includes('Schicht mit Kohäsion: F∞ ist nur ein Überschlag und zählt nicht zum Urteil.'), 'Böschung, Karte: Überschlag als F∞ mit Schicht, Fall und „mit Kohäsion“ bei c > 0, dazu der Satz, dass er nicht zählt'));
      checks.push(check(html.includes('Σ (W + P)·sin α'), 'Böschung, Karte: Antrieb mit Auflast als Σ (W + P)·sin α'));
      const dry = slopeHtml(compute(byId('boeschung-lehm'), { slope }).slope, { decimals: 2 });
      checks.push(check(dry.includes('Σ W·sin α') && !dry.includes('(W + P)'), 'Böschung, Karte: ohne Auflast Σ W·sin α (kein P)'));
      const hang = compute(byId('boeschung-hangwasser'), { slope }).slope;
      const hangHtml = slopeHtml(hang, { decimals: 2 });
      const wetCase = hang.infinite.governing.case === 'wet';
      checks.push(check(!hangHtml.includes('Wasser bis OK Gelände') && (!wetCase || hangHtml.includes('Strömung parallel zum Hang')), 'Böschung, Karte: Fall mit Wasser heisst wie im Lösungsweg „Strömung parallel zum Hang“'));
    }
    {
      // Bemessungswerte nach SIA 267 (slope.method): Kopfzeile F_d gegen 1.00, Karte mit den Bemessungswerten
      const base = byId('boeschung-gws-auflast');
      const model = clone(base);
      model.slope.method = 'sia267';
      model.slope.Freq = 0; // zählt mit SIA 267 nicht
      const result = compute(model, { slope });
      const sl = result.slope;
      const st = statusOf(model, result, all);
      const html = slopeHtml(sl, { decimals: 2 });
      const text = plainText(html);
      checks.push(check(!inputIssues(model).length && sl && sl.ok && sl.design && sl.Freq === 1 && /^F<sub>d<\/sub> = \d\.\d\d (≥|&lt;) 1\.00 · /.test(st.html)
        && st.html.includes('SIA 267') && !st.html.includes('F<sub>erf</sub>') && (st.level === 'bad') === !sl.verdict.ok,
      `SIA 267: kein Eingabefehler bei F_erf = 0, Kopfzeile „${plainText(st.html).trim()}“`));
      checks.push(check(html.includes('Bemessungswerte nach SIA 267') && text.includes('1.2 | 1.5 | 1.3') && text.includes('30 → 25.69') && text.includes('4 → 2.67') && text.includes('20 → 26')
        && html.includes('F<sub>Kreis,d</sub>') && html.includes('F<sub>Keil,d</sub>') && html.includes('F<sub>∞,d</sub>') && /F<sub>d<\/sub> = [\d.]+ (≥|&lt;) 1\.00 \(SIA 267\)/.test(html),
      'SIA 267, Karte: γ_φ | γ_c | γ_Q, φ → φ_d, c → c_d, q → q_d, Sicherheiten mit Index d, Urteil gegen 1.00'));
      const charHtml = slopeHtml(compute(base, { slope }).slope, { decimals: 2 });
      checks.push(check(!charHtml.includes('SIA 267') && !charHtml.includes(',d</sub>') && /F<sub>min<\/sub> = /.test(statusOf(base, compute(base, { slope }), all).html),
        'Kap. 9 (Standard): Karte und Kopfzeile ohne Bemessungswerte'));
      const opts = slopeMethodOptions();
      checks.push(check(opts.length === 2 && opts[0][0] === 'char' && opts[1][0] === 'sia267' && opts[1][1].includes('SIA 267') && opts[1][1].includes('1.0')
        && SLOPE_FIXED_FREQ.includes('gb-readonly') && plainText(SLOPE_FIXED_FREQ).trim() === '1.00'
        && cardOfField('slope.method') === 'general' && fieldPathText('slope.method') === 'Nachweis der Böschung',
      'Auswahl „Nachweis“: Kap. 9 (Standard) oder SIA 267, F_erf fest 1.00 (grau), Feld auf der Karte „Allgemein“'));
      checks.push(check(decodeLink(encodeLink(model)).model.slope.method === 'sia267' && decodeLink(encodeLink(base)).model.slope.method === 'char',
        'Link hin und zurück behält den Nachweis der Böschung'));
      checks.push(check(fieldPathText('slope.berms.0.z') === 'Berme 1: z' && fieldPathText('slope.berms.2.angle') === 'Berme 3: β' && fieldPathText('slope.berms') === 'Bermen',
        'Feldnamen der Bermen: „Berme 1: z“, „Berme 3: β“, ohne Nummer „Bermen“'));
      setLanguage('en', { store: false });
      const en = slopeHtml(sl, { decimals: 2 });
      const stEn = statusOf(model, result, all);
      const enOpts = slopeMethodOptions();
      const german = /[äöüÄÖÜß]|Bemessung|Schicht|Auflast/.exec(plainText(en) + plainText(stEn.html) + enOpts.map((o) => o[1]).join(' '));
      checks.push(check(en.includes('Design values to SIA 267') && stEn.html.includes('design values SIA 267') && !german,
        `SIA 267 auf Englisch ohne deutsche Reste${german ? ` – „${german[0]}“` : ''}`));
      setLanguage('de', { store: false });
    }
    {
      // Eigener Gleitkreis (slope.ownCircle): Eingabe, Vorbelegung, Ergebniskarte, Kopfzeile, Meldung am Feld, Link
      const base = byId('boeschung-gws-auflast');
      const off = slopeOwnRows(base).join('');
      checks.push(check(base.slope.ownCircle === null && /data-path="slope\.ownCircle" data-kind="owncircle">/.test(off) && !off.includes(' checked')
        && off.includes('Eigenen Gleitkreis prüfen') && !off.includes('slope.ownCircle.x') && cardOfField('slope.ownCircle.x') === 'general',
      'Eigener Kreis, Eingabe: Haken „Eigenen Gleitkreis prüfen“ auf der Karte „Allgemein“, aus ohne Felder'));
      const model = clone(base);
      model.slope.ownCircle = { x: -2.5, y: 9.75, R: 11 };
      const on = slopeOwnRows(model).join('');
      checks.push(check(on.includes('data-kind="owncircle" checked') && /id="slopeOwnHint">Fuss bei \(−[\d.]+ \| 0\), Kante bei \(0 \| [\d.]+\)/.test(on)
        && /data-path="slope\.ownCircle\.x" data-kind="num" value="-2\.5"/.test(on) && /data-path="slope\.ownCircle\.y" data-kind="num" value="9\.75"/.test(on)
        && /inputmode="decimal" autocomplete="off" spellcheck="false" data-path="slope\.ownCircle\.R" data-kind="num" value="11"/.test(on)
        && !/inputmode="decimal" autocomplete="off" spellcheck="false" data-path="slope\.ownCircle\.x"/.test(on) && on.includes('x<sub>M</sub>') && on.includes('y<sub>M</sub>'),
      'Eigener Kreis, Eingabe: eingeschaltet Hinweis zu Fuss und Kante, Felder x_M, y_M (mit Vorzeichen) und R'));
      const bermed = clone(base);
      bermed.H = 6;
      bermed.slope.angle = 45;
      bermed.slope.berms = [{ z: 3, b: 2, angle: null }];
      checks.push(check(ownCircleHint(bermed) === 'Fuss bei (−8 | 0), Kante bei (0 | 6); x nach rechts, y nach oben, in m',
        `Eigener Kreis, Hinweis mit Berme: „${ownCircleHint(bermed)}“`));
      // Vorbelegung: gesuchter Kreis auf 0.01 m gerundet; ohne ihn ein gültiger Kreis durch Fuss und Kante
      const baseSl = compute(base, { slope }).slope;
      const pre = ownCirclePrefill(baseSl, base);
      const c = baseSl.circle;
      checks.push(check(pre.x === Math.round(c.center.x * 100) / 100 && pre.y === Math.round(c.center.y * 100) / 100 && pre.R === Math.round(c.R * 100) / 100,
        `Eigener Kreis, Vorbelegung: gesuchter Kreis gerundet (${pre.x} | ${pre.y}), R = ${pre.R}`));
      const fallback = [];
      for (const [angle, berms] of [[12, []], [30, []], [45, []], [62, []], [80, []], [45, [{ z: 3, b: 2, angle: 35 }]]]) {
        const m = clone(base);
        m.H = 6;
        m.slope.angle = angle;
        m.slope.berms = berms;
        const p = ownCirclePrefill(null, m);
        m.slope.ownCircle = p;
        const o = compute(m, { slope }).slope.ownCircle;
        if (!o || !o.valid || ![p.x, p.y, p.R].every((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6)) fallback.push(`${angle}°${berms.length ? ' mit Berme' : ''}: ${o && o.reason}`);
      }
      checks.push(check(!fallback.length, `Eigener Kreis, Vorbelegung ohne Ergebnis: gültiger Kreis durch Fuss und Kante für 12° … 80° und mit Berme${fallback.length ? ` – ${fallback.join('; ')}` : ''}`));
      // Rechnung über compute(): Karte mit dem eigenen Kreis, Kopfzeile und Urteil unverändert
      const result = compute(model, { slope });
      const sl = result.slope;
      const html = slopeHtml(sl, { decimals: 2 });
      const text = plainText(html);
      const st = statusOf(model, result, all);
      const baseSt = statusOf(base, compute(base, { slope }), all);
      checks.push(check(sl.ownCircle && sl.ownCircle.valid && html.includes('<h3>Eigener Gleitkreis (Kontrolle)</h3>') && text.includes('M e (x | y) −2.50 | 9.75 m')
        && text.includes('R e 11.00 m') && text.includes('Eintritt (x | y)') && text.includes('Austritt (x | y)') && html.includes(`F<sub>eigen</sub></th><td>${fx(sl.ownCircle.F, 2)}`)
        && html.includes('Vergleich mit dem Kreis aus der Suche') && !/NaN|undefined/.test(html) && st.html === baseSt.html && st.level === baseSt.level,
      `Eigener Kreis, Karte: M_e, R_e, Ein- und Austritt, F_eigen = ${fx(sl.ownCircle && sl.ownCircle.F, 2)}, Vergleich; Kopfzeile unverändert`));
      checks.push(check(!slopeHtml(baseSl, { decimals: 2 }).includes('Eigener Gleitkreis') && !('ownCircle' in baseSl),
        'Ohne eigenen Kreis: kein Abschnitt in der Karte, kein sl.ownCircle'));
      // ungünstiger als die Suche (Auflast an der Kante, schmaler Kreis darunter): Hinweis, Kopfzeile bleibt grün
      const soft = clone(base);
      soft.H = 6;
      soft.q = 60;
      soft.gws = null;
      soft.slope.angle = 26.57;
      soft.slope.Freq = 1.3;
      soft.slope.qDist = 0;
      soft.slope.qWidth = null;
      soft.layers = [{ id: 0, side: 'active', h: 10, gamma: 19, phi: 36, c: 5, ME: null }];
      const softSt = statusOf(soft, compute(soft, { slope }), all);
      soft.slope.ownCircle = { x: -0.16, y: 6.12, R: 0.34 };
      const softResult = compute(soft, { slope });
      const softOwnSt = statusOf(soft, softResult, all);
      const softHtml = slopeHtml(softResult.slope, { decimals: 2 });
      checks.push(check(softResult.slope && softResult.slope.ownCircle && softResult.slope.ownCircle.compare && softResult.slope.ownCircle.compare.lower && softOwnSt.level === 'ok' && softOwnSt.html === softSt.html && SLOPE_NOTES.includes('slOwnCircleLower')
        && softHtml.includes('&lt;') && plainText(softHtml).includes('Das Urteil bleibt bei ihm') && resultMessages(softResult).warnings.some((w) => w.includes('F_eigen')),
      'Eigener Kreis ungünstiger: Hinweis in Karte und Meldungen, Kopfzeile bleibt grün mit F_min des gesuchten Kreises'));
      // Deckschicht ohne Kohäsion (Entscheid vom 21.12.2026, Frage 9): F∞ der Schicht 1 ist massgebend – Kopfzeile, Karte
      // (Abschnitt mit dem Urteil), eigener Kreis im Vergleich mit F∞; die Methodenhinweise grau (Vorschlag 2, SLOPE_HINTS)
      const soft0 = clone(soft);
      soft0.q = 0;
      soft0.slope.angle = 34;
      soft0.slope.ownCircle = { x: -1.46, y: 10.38, R: 5.05 };
      soft0.layers = [
        { id: 0, side: 'active', h: 0.7, gamma: 18, phi: 21, c: 0, ME: null },
        { id: 1, side: 'active', h: 10, gamma: 20, phi: 37, c: 12, ME: null },
      ];
      const soft0Result = compute(soft0, { slope });
      const s0 = soft0Result.slope;
      const soft0St = statusOf(soft0, soft0Result, all);
      const soft0Html = slopeHtml(s0, { decimals: 2 });
      const infPart = soft0Html.slice(soft0Html.indexOf('<h3>Unendlich lange Böschung (massgebend)</h3>'), soft0Html.indexOf('Ebene Gleitfuge durch den Fuss'));
      const msgs0 = resultMessages(soft0Result);
      checks.push(check(s0.governs === 'infinite' && soft0St.level === 'bad' && plainText(soft0St.html).endsWith('Unendlich lange Böschung, Schicht 1') && plainText(soft0St.html).includes('0.57')
        && infPart.includes('gb-verdict') && infPart.includes('Schicht ohne Kohäsion: F∞ zählt zum Urteil.') && soft0Html.includes('<h3>Gleitkreis nach Bishop</h3>')
        && soft0Html.includes('Vergleich mit der unendlich langen Böschung') && soft0Html.includes('Die unendlich lange Böschung (Schicht 1) bleibt massgebend.') && !/NaN|undefined/.test(soft0Html)
        && slopeGovernsName({ governs: 'infinite', infinite: { governing: { nr: 2 } } }) === 'Unendlich lange Böschung, Schicht 2',
      `F∞ massgebend: Kopfzeile „${plainText(soft0St.html)}“, Karte mit dem Urteil bei der unendlich langen Böschung, eigener Kreis verglichen mit F∞`));
      checks.push(check(SLOPE_HINTS.length === 2 && SLOPE_HINTS.includes('slInfiniteNoCohesion') && SLOPE_HINTS.includes('slShallowC0') && SLOPE_HINTS.every((code) => SLOPE_NOTES.includes(code))
        && msgs0.hints.length === 2 && msgs0.hints.every((text) => msgs0.warnings.includes(text)) && msgs0.warnings.some((w) => !msgs0.hints.includes(w))
        && msgs0.hints.some((t) => t.includes('zählt darum im Urteil mit')) && resultMessages(softResult).hints.length === 1,
      `Methodenhinweise der Böschung grau (SLOPE_HINTS): ${msgs0.hints.length} von ${msgs0.warnings.length} Meldungen; F < F_erf bleibt gelb`));
      // dieselbe Deckschicht mit c = 0.2 (N1/N3): schmaler Kreis massgebend, die Karte sagt, in welcher Schicht er liegt
      const thinModel = clone(soft0);
      delete thinModel.slope.ownCircle;
      thinModel.layers[0].c = 0.2;
      const thinSl = compute(thinModel, { slope }).slope;
      const thinHtml = slopeHtml(thinSl, { decimals: 2 });
      checks.push(check(thinSl.governs === 'circle' && thinSl.circle.search.thin && thinHtml.includes('data-note="slThinCircle"') && plainText(thinHtml).includes('Der Kreis liegt ganz in Schicht 1.') && !softHtml.includes('slThinCircle'),
        `Schmaler Kreis in der Deckschicht (F = ${fx(thinSl.F, 2)}): Karte nennt die Schicht`));
      // „Eigene Lösung prüfen“: F∞ mit Kohäsion ist richtig, der Wert ohne c (tan φ / tan β) auch, mit dem Zusatz dazu
      {
        const ts = selfCheckTargets(thinModel, null, { slope: thinSl });
        const t = ts.find((x) => x.key === 'slInf');
        const f0 = Math.min(...thinSl.infinite.rows.map((r) => r.F));
        const say = (v) => evaluateEntries(ts, { slInf: fx(v, 2) }, { decimals: 2, checked: true }).verdicts.slInf;
        const noC = selfCheckTargets(soft0, null, { slope: s0 }).find((x) => x.key === 'slInf');
        checks.push(check(t && t.value === thinSl.infinite.governing.F && say(t.value).text === '✓ stimmt' && say(f0).state === 'good' && say(f0).text === '✓ stimmt (ohne Kohäsion)' && say(f0 + 0.3).state === 'bad' && noC && !noC.also,
          `Eigene Lösung: F∞ = ${fx(t && t.value, 2)} mit und ${fx(f0, 2)} ohne Kohäsion gelten beide`));
      }
      // ungültiger Kreis: Meldung am Feld x_M, Karte mit dem Grund, Rechnung läuft weiter
      const wrong = clone(base);
      wrong.slope.ownCircle = { x: 3, y: 20, R: 4 };
      const wrongResult = compute(wrong, { slope });
      const entries = issueEntries(wrong, wrongResult).filter((e) => e.field === 'slope.ownCircle.x');
      const wrongHtml = slopeHtml(wrongResult.slope, { decimals: 2 });
      checks.push(check(wrongResult.slope.ok && wrongResult.slope.F === baseSl.F && entries.length === 1 && entries[0].level === 'warn' && entries[0].card === 'general'
        && entries[0].text.includes('schneidet das Gelände nicht zweimal') && wrongHtml.includes('schneidet das Gelände nicht zweimal') && !wrongHtml.includes('Vergleich mit'),
      `Eigener Kreis ungültig: Meldung am Feld x_M („${entries[0] && entries[0].text}“), Karte mit dem Grund, F_min unverändert`));
      // Eingabefehler halten die Rechnung an (wie bei den übrigen Feldern)
      const typo = clone(base);
      typo.slope.ownCircle = { x: NaN, y: 9, R: 0 };
      const typoIssues = inputIssues(typo).map((i) => i.field);
      checks.push(check(typoIssues.includes('slope.ownCircle.x') && typoIssues.includes('slope.ownCircle.R') && compute(typo, { slope }).blocked
        && fieldPathText('slope.ownCircle.x') === 'Eigener Kreis: x_M' && fieldPathText('slope.ownCircle.R') === 'Eigener Kreis: R' && fieldPathText('slope.ownCircle') === 'Eigener Kreis',
      'Eigener Kreis: x keine Zahl, R = 0 – Eingabefehler an den Feldern („Eigener Kreis: x_M“), Rechnung angehalten'));
      // Eigene Lösung prüfen: F_eigen als zusätzliches Ziel, nur mit gültigem eigenem Kreis
      const keys = (s, m) => selfCheckTargets(m, null, { slope: s }).map((t) => t.key);
      const own = selfCheckTargets(model, null, { slope: sl }).find((t) => t.key === 'slOwn');
      checks.push(check(own && own.value === sl.ownCircle.F && own.label.includes('F<sub>eigen</sub>') && !keys(baseSl, base).includes('slOwn') && !keys(wrongResult.slope, wrong).includes('slOwn'),
        'Eigene Lösung prüfen: Ziel F_eigen nur mit gültigem eigenem Kreis'));
      // Link und Datei tragen den eigenen Kreis
      const linkBack = decodeLink(encodeLink(model)).model;
      const fileBack = parseModelFile(modelFileText(model)).model;
      checks.push(check(JSON.stringify(linkBack.slope.ownCircle) === JSON.stringify(model.slope.ownCircle) && JSON.stringify(fileBack.slope.ownCircle) === JSON.stringify(model.slope.ownCircle)
        && decodeLink(encodeLink(base)).model.slope.ownCircle === null,
      'Link und Datei hin und zurück behalten den eigenen Kreis (aus bleibt aus)'));
      // SIA 267: Index d; Englisch ohne deutsche Reste
      const siaOwn = clone(model);
      siaOwn.slope.method = 'sia267';
      const siaHtml = slopeHtml(compute(siaOwn, { slope }).slope, { decimals: 2 });
      checks.push(check(siaHtml.includes('F<sub>eigen,d</sub>') && siaHtml.includes('F<sub>d</sub>'), 'Eigener Kreis mit SIA 267: F_eigen,d gegen F_d'));
      checks.push(check(slopeOwnSection({ valid: false, reason: 'cuts', input: { x: 1, y: 2, R: 3 } }).includes('schneidet das Gelände nicht zweimal'),
        'Eigener Kreis, Abschnitt der Karte für sich: ungültig mit Grund'));
      setLanguage('en', { store: false });
      const enHtml = slopeHtml(sl, { decimals: 2 }) + slopeOwnRows(model).join('') + slopeHtml(softResult.slope, { decimals: 2 }) + slopeHtml(wrongResult.slope, { decimals: 2 });
      const germanOwn = /[äöüÄÖÜß]|Eigen|eigen|Kreis|Fuss|Kante/.exec(plainText(enHtml.slice(enHtml.indexOf('Your own slip circle'))));
      checks.push(check(enHtml.includes('User-defined slip circle (check)') && enHtml.includes('F<sub>own</sub>') && enHtml.includes('Check your own slip circle') && enHtml.includes('Toe at (')
        && fieldPathText('slope.ownCircle.y') === 'Your own circle: y_M' && !germanOwn,
      `Eigener Kreis auf Englisch ohne deutsche Reste${germanOwn ? ` – „${germanOwn[0]}“` : ''}`));
      setLanguage('de', { store: false });
    }
    {
      // Freie Gleitfläche nach Spencer (slope.freeSurface, Entscheide 08.12.2026): Umschalter, Kopfzeile mit der
      // massgebenden Methode, Abschnitt der Karte, eigener Kreis, Eigene Lösung prüfen, Link und Datei, Beispiel
      const base = byId('boeschung-lehm');
      const off = slopeFreeRows(base).join('');
      checks.push(check(base.slope.freeSurface === false && /data-path="slope\.freeSurface" data-kind="check">/.test(off) && !off.includes(' checked')
        && off.includes('Auch frei geformte Gleitflächen prüfen (Spencer)') && !off.includes('slopeFreeHint')
        && cardOfField('slope.freeSurface') === 'general' && fieldPathText('slope.freeSurface') === 'Freie Gleitfläche (Spencer)',
      'Freie Fläche, Eingabe: Haken „Auch frei geformte Gleitflächen prüfen (Spencer)“ auf der Karte „Allgemein“, aus ohne Hinweis'));
      const onModel = clone(base);
      onModel.slope.freeSurface = true;
      const on = slopeFreeRows(onModel).join('');
      checks.push(check(on.includes('data-kind="check" checked') && /id="slopeFreeHint">Nicht in Kap\. 9\. Spencer erfüllt Kräfte- und Momentengleichgewicht\. Massgebend ist das kleinste F; in Schichten ohne Kohäsion zählt auch F∞\./.test(on),
        'Freie Fläche, Eingabe: eingeschaltet mit Hinweis „Nicht in Kap. 9. Spencer erfüllt Kräfte- und Momentengleichgewicht; …“'));
      // Ohne Umschalter: Karte und Kopfzeile wie ohne das Feld (Zeichen für Zeichen), kein Abschnitt der freien Fläche
      const baseResult = compute(base, { slope });
      const noField = clone(base);
      delete noField.slope.freeSurface;
      const noFieldResult = compute(noField, { slope });
      const baseHtml = slopeHtml(baseResult.slope, { decimals: 2 });
      checks.push(check(!('free' in baseResult.slope) && baseHtml === slopeHtml(noFieldResult.slope, { decimals: 2 }) && !/Spencer|Janbu/.test(baseHtml)
        && statusOf(base, baseResult, all).html === statusOf(noField, noFieldResult, all).html && statusOf(base, baseResult, all).html.endsWith('Gleitkreis nach Bishop')
        && baseHtml.includes('<h3>Gleitkreis nach Bishop (massgebend)</h3>'),
      'Freie Fläche aus: Karte und Kopfzeile Zeichen für Zeichen wie ohne das Feld, kein Abschnitt Spencer'));
      // Beispiel „Böschung über einer weichen Schicht“: die freie Fläche ist massgebend
      const soft = byId('boeschung-weiche-schicht');
      const softExample = EXAMPLES.find((e) => e.id === 'boeschung-weiche-schicht');
      const softResult = soft ? compute(soft, { slope }) : null;
      const sl = softResult && softResult.slope;
      const st = soft ? statusOf(soft, softResult, all) : { html: '', level: '' };
      const html = sl ? slopeHtml(sl, { decimals: 2 }) : '';
      const text = plainText(html);
      const fr = sl && sl.free;
      checks.push(check(soft && soft.slope.freeSurface === true && fr && fr.method === 'spencer' && sl.governs === 'free' && sl.F === fr.F && fr.F < 0.97 * sl.circle.F && sl.verdict.ok,
        `Beispiel „weiche Schicht“: freie Gleitfläche massgebend (F_Spencer = ${fx(fr && fr.F, 3)} < F_Kreis = ${fx(sl && sl.circle && sl.circle.F, 3)}), Nachweis erfüllt`));
      checks.push(check(st.level === 'ok' && st.html === `F<sub>min</sub> = ${fx(fr && fr.F, 2)} ≥ 1.30 = F<sub>erf</sub> · Freie Gleitfläche nach Spencer`,
        `Spencer massgebend, Kopfzeile nennt die Methode („${plainText(st.html).trim()}“)`));
      const freePart = html.slice(html.indexOf('<h3>Freie Gleitfläche nach Spencer'));
      checks.push(check(html.includes('<h3>Gleitkreis nach Bishop</h3>') && !html.includes('Gleitkreis nach Bishop (massgebend)') && html.includes('<h3>Freie Gleitfläche nach Spencer (massgebend)</h3>')
        && (html.match(/gb-verdict/g) || []).length === 1 && freePart.includes('gb-verdict is-ok')
        && text.includes('Eintritt (x | y)') && text.includes('Austritt (x | y)') && text.includes(`Lamellen ${fr && fr.slices.length}`)
        && freePart.includes(`Dicke des Gleitkörpers t</th><td>${fx(fr && fr.thickness, 2)}`)
        && freePart.includes(`Neigung der Zwischenkräfte θ<sub>Q</sub></th><td>${fx(fr && fr.theta, 2)}`)
        && freePart.includes(`F<sub>Spencer</sub></th><td>${fx(fr && fr.F, 2)}`)
        && !/F<sub>0<\/sub>|f<sub>0<\/sub>|b<sub>1<\/sub>|Janbu/.test(freePart)
        && freePart.includes('Vergleich mit dem Gleitkreis') && freePart.includes('&lt; ') && freePart.includes('Nicht in Kap. 9') && !/NaN|undefined/.test(html),
      'Spencer, Karte: Kreis ohne „massgebend“, Abschnitt der freien Fläche mit Ein-/Austritt, Breite, Dicke, Lamellen, θ, F_Spencer, Vergleich und dem Urteil (ohne F0/f0)'));
      // Freie Fläche eingeschaltet, Kreis massgebend bzw. keine Fläche gefunden (Abschnitt für sich)
      const circleWins = slopeFreeSection({ governs: 'circle', circle: { F: 1.21 }, free: { ...fr, F: 1.27 }, verdict: { F: 1.21, Freq: 1.3, ok: false } }, { decimals: 2 });
      checks.push(check(circleWins.includes('<h3>Freie Gleitfläche nach Spencer</h3>') && !circleWins.includes('gb-verdict') && circleWins.includes('Der Gleitkreis nach Bishop bleibt massgebend.')
        && circleWins.replace(/<\/?span[^>]*>/g, '').includes('F<sub>Spencer</sub> = 1.27 &gt; 1.21 = F<sub>Kreis</sub>'),
      'Spencer, Karte: Kreis massgebend – Abschnitt ohne Urteil, „Der Gleitkreis nach Bishop bleibt massgebend.“'));
      // Vorschlag 5 (21.12.2026): freie Fläche massgebend, weniger als 2 % über F_erf – „knapp erfüllt“ unter der Leiste;
      // F∞ massgebend – der Abschnitt nennt die Schicht
      const closeSec = slopeFreeSection({ governs: 'free', circle: { F: 1.4 }, free: { ...fr, F: 1.32 }, verdict: { F: 1.32, Freq: 1.3, ok: true, close: true } }, { decimals: 2 });
      const farSec = slopeFreeSection({ governs: 'free', circle: { F: 1.4 }, free: { ...fr, F: 1.35 }, verdict: { F: 1.35, Freq: 1.3, ok: true, close: false } }, { decimals: 2 });
      const infSec = slopeFreeSection({ governs: 'infinite', infinite: { governing: { nr: 2, F: 0.9 } }, circle: { F: 1.4 }, free: { ...fr, F: 1.27 }, verdict: { F: 0.9, Freq: 1.3, ok: false } }, { decimals: 2 });
      const infNone = slopeFreeSection({ governs: 'infinite', infinite: { governing: { nr: 2, F: 0.9 } }, circle: { F: 1.4 }, free: null }, { decimals: 2 });
      checks.push(check(closeSec.includes('data-note="slFreeClose"') && closeSec.includes('Knapp erfüllt – die Suche ist auf rund 1 % genau.') && closeSec.indexOf('gb-verdict') < closeSec.indexOf('slFreeClose')
        && !farSec.includes('slFreeClose') && !infSec.includes('gb-verdict') && infSec.includes('Massgebend ist die unendlich lange Böschung (Schicht 2).') && !infSec.includes('Der Gleitkreis nach Bishop bleibt massgebend.')
        && infNone.includes('Massgebend ist die unendlich lange Böschung (Schicht 2).'),
      'Spencer, Karte: „Knapp erfüllt – die Suche ist auf rund 1 % genau.“ nur mit verdict.close; bei F∞ massgebend die Schicht genannt'));
      const none = slopeFreeSection({ governs: 'circle', circle: { F: 1.4 }, free: null }, { decimals: 2 });
      const noneResult = compute(onModel, { slope });
      noneResult.slope.free = null;
      noneResult.slope.governs = 'circle';
      noneResult.slope.F = noneResult.slope.circle.F;
      noneResult.slope.verdict = { ...noneResult.slope.verdict, F: noneResult.slope.circle.F };
      noneResult.slope.warnings.push({ code: 'slFreeNone', params: {} });
      const noneSt = statusOf(onModel, noneResult, all);
      checks.push(check(none.includes('keine zulässige Gleitfläche gefunden') && !none.includes('gb-verdict') && SLOPE_NOTES.includes('slFreeNone')
        && noneSt.level === 'ok' && noneSt.html.endsWith('Gleitkreis nach Bishop') && slopeHtml(noneResult.slope, { decimals: 2 }).includes('<h3>Gleitkreis nach Bishop (massgebend)</h3>'),
      'Spencer ohne zulässige Fläche: Hinweis in der Karte, Kopfzeile grün mit dem Gleitkreis nach Bishop (Hinweis, keine Warnung)'));
      // SIA 267: Index d und Methode in der Kopfzeile
      const sia = clone(soft);
      sia.slope.method = 'sia267';
      const siaResult = compute(sia, { slope });
      const siaHtml = slopeHtml(siaResult.slope, { decimals: 2 });
      const siaSt = statusOf(sia, siaResult, all);
      checks.push(check(siaResult.slope.governs === 'free' && siaHtml.includes('F<sub>Spencer,d</sub>') && siaHtml.includes('F<sub>Kreis,d</sub>')
        && /F<sub>d<\/sub> = [\d.]+ (≥|&lt;) 1\.00 \(SIA 267\)/.test(siaHtml.slice(siaHtml.indexOf('Freie Gleitfläche nach Spencer')))
        && siaSt.html.endsWith('Freie Gleitfläche nach Spencer, Bemessungswerte SIA 267'),
      `Spencer mit SIA 267: F_Spencer,d, Urteil gegen 1.00, Kopfzeile „${plainText(siaSt.html).trim()}“`));
      // Eigener Kreis: verglichen mit dem massgebenden F, Text nennt die freie Gleitfläche
      const own = clone(soft);
      own.slope.ownCircle = ownCirclePrefill(sl, own);
      const ownSl = compute(own, { slope }).slope;
      const ownHtml = slopeHtml(ownSl, { decimals: 2 });
      checks.push(check(ownSl.ownCircle && ownSl.ownCircle.compare && ownSl.ownCircle.compare.governs === 'free' && ownHtml.includes('Vergleich mit der freien Gleitfläche nach Spencer')
        && ownHtml.includes('Die freie Gleitfläche nach Spencer bleibt massgebend.') && ownHtml.includes('das Urteil gilt für die gesuchte Gleitfläche') && !ownHtml.includes('Der Kreis aus der Suche bleibt massgebend'),
      'Spencer und eigener Kreis: Vergleich mit der freien Gleitfläche, sie bleibt massgebend'));
      // Eigene Lösung prüfen: F_Spencer nur mit Umschalter; Gruppentitel ohne feste Zahl der Verfahren
      const keys = (s, m) => selfCheckTargets(m, null, { slope: s }).map((t) => t.key);
      const target = selfCheckTargets(soft, null, { slope: sl }).find((t) => t.key === 'slFree');
      checks.push(check(target && target.value === fr.F && target.label.includes('F<sub>Spencer</sub>') && !keys(baseResult.slope, base).includes('slFree')
        && groupTitle('slope') === 'Böschung: Sicherheit F je Verfahren',
      'Eigene Lösung prüfen: Ziel F_Spencer nur mit Umschalter, Gruppe „Böschung: Sicherheit F je Verfahren“'));
      // Link und Datei tragen den Umschalter
      checks.push(check(decodeLink(encodeLink(soft)).model.slope.freeSurface === true && parseModelFile(modelFileText(soft)).model.slope.freeSurface === true
        && decodeLink(encodeLink(base)).model.slope.freeSurface === false,
      'Link und Datei hin und zurück behalten den Umschalter der freien Gleitfläche (aus bleibt aus)'));
      checks.push(check(slopeGovernsName({ governs: 'free' }) === 'Freie Gleitfläche nach Spencer' && slopeGovernsName({ governs: 'circle' }) === 'Gleitkreis nach Bishop' && slopeGovernsName(null) === 'Gleitkreis nach Bishop',
        'Name der massgebenden Methode: Gleitkreis nach Bishop (auch ohne Angabe) bzw. Freie Gleitfläche nach Spencer'));
      // Ton mit φ = 0.1° (kleinster Eingabewert; H 5 m, c 26, γ 18, β 30°): Die freie Fläche ist massgebend, der Rechenkern
      // meldet slFreeCohesive (φ ≤ 5° überall; Kreis zuverlässiger, freie Fläche bleibt zur sicheren Seite massgebend).
      // Hinweis in der Karte, Kopfzeile nicht gelb.
      const clayOf = (phi) => {
        const m = clone(base);
        m.H = 5; m.q = 0; m.gws = null;
        m.layers = [{ ...m.layers[0], h: 10, gamma: 18, phi, c: 26 }];
        m.slope = { ...m.slope, angle: 30, berms: [], qDist: 0, freeSurface: true };
        return sanitizeModel(m);
      };
      const claySl = slope.computeSlope(clayOf(0.1));
      const cohesive = (claySl.warnings || []).find((w) => w.code === 'slFreeCohesive');
      const clayHtml = slopeHtml(claySl, { decimals: 2 });
      const clayNote = (clayHtml.match(/<p class="gb-muted" data-note="slFreeCohesive">([^]*?)<\/p>/) || [])[1] || '';
      const clayModel = clayOf(0.1);
      const clayResult = compute(clayModel, { slope });
      const claySt = clayResult.slope ? statusOf(clayModel, clayResult, all) : { level: '', html: '' };
      checks.push(check(claySl.governs === 'free' && cohesive && SLOPE_NOTES.includes('slFreeCohesive')
        && clayHtml.slice(clayHtml.indexOf('<h3>Freie Gleitfläche nach Spencer (massgebend)')).includes('data-note="slFreeCohesive"')
        && plainText(clayNote).includes('φ ≤ 5°') && (clayResult.slope.warnings || []).some((w) => w.code === 'slFreeCohesive') && plainText(clayNote).includes(fx(claySl.circle.F, 2))
        && clayResult.slope && clayResult.slope.governs === 'free' && claySt.level === 'ok' && claySt.html.endsWith('Freie Gleitfläche nach Spencer'),
      `Ton φ = 0.1°: freie Fläche massgebend (F_Spencer = ${fx(claySl.free && claySl.free.F, 3)} < F_Kreis = ${fx(claySl.circle && claySl.circle.F, 3)}), Hinweis slFreeCohesive im Abschnitt der freien Fläche, Kopfzeile grün (${claySt.level})`));
      // Keine Reste von Janbu in der Oberfläche (Eingabe, Karte, Kopfzeile, Texte der Seite, Beispieltitel)
      const surface = slopeFreeRows(onModel).join('') + html + st.html + siaHtml + siaSt.html + ownHtml + none + circleWins
        + UI_TEXTS.modeSlopeTip.join(' ') + UI_TEXTS.footerText.join(' ') + modeDescription('slope') + exampleTitle(softExample);
      checks.push(check(!/Janbu/.test(surface) && /Spencer/.test(UI_TEXTS.modeSlopeTip.join(' ')) && /Spencer/.test(UI_TEXTS.footerText.join(' ')) && /Spencer/.test(modeDescription('slope'))
        && exampleTitle(softExample) === 'Böschung über einer weichen Schicht, 1 : 1.5 (freie Gleitfläche)',
      `Oberfläche ohne „Janbu“: Eingabe, Karte, Kopfzeile, Tooltip, Fusszeile, Beschreibung und Beispieltitel nennen Spencer bzw. die freie Gleitfläche`));
      // Englisch ohne deutsche Reste
      setLanguage('en', { store: false });
      const en = slopeHtml(sl, { decimals: 2 }) + slopeFreeRows(onModel).join('') + slopeFreeSection({ governs: 'circle', circle: { F: 1.4 }, free: null }, { decimals: 2 })
        + slopeFreeSection({ governs: 'circle', circle: { F: 1.21 }, free: { ...fr, F: 1.27 } }, { decimals: 2 }) + slopeHtml(ownSl, { decimals: 2 });
      const enSt = statusOf(soft, softResult, all);
      const germanFree = /[äöüÄÖÜß]|Gleit|Kreis|Fläche|Schicht|Eigen|eigen|nach Spencer|Janbu/.exec(plainText(en.slice(en.indexOf('Free slip surface'))) + plainText(enSt.html));
      checks.push(check(en.includes('Free slip surface (Spencer), governing') && en.includes('Also check free slip surfaces (Spencer)') && en.includes('F<sub>Spencer</sub>')
        && en.includes('Inclination of the interslice forces θ') && en.includes('Thickness of the sliding body t')
        && en.includes('Comparison with the free slip surface (Spencer)') && enSt.html.endsWith('free slip surface (Spencer)') && fieldPathText('slope.freeSurface') === 'Free slip surface (Spencer)'
        && exampleTitle(softExample) === 'Slope above a soft layer, 1 : 1.5 (free slip surface)' && !germanFree,
      `Spencer auf Englisch ohne deutsche Reste${germanFree ? ` – „${germanFree[0]}“` : ''}`));
      setLanguage('de', { store: false });
    }
  } finally {
    setLanguage(keepLang, { store: false });
  }
  checks.push(check(slopeAngleText(26.565) === '26.565' && slopeAngleText(NaN) === '' && slopeAngleText(undefined) === '',
    'Böschung: Winkelfeld ohne gültigen Winkel leer (kein alter Wert, wenn 1 : n ungültig wird)'));
  {
    const row = slopeWideRow('Wasser', '<select></select>', 'slope.water');
    checks.push(check(/^<tr data-row="slope\.water"><td class="gb-sym">Wasser<\/td><td class="gb-val gb-val-wide" colspan="2"><select><\/select><\/td><\/tr>$/.test(row),
      'Böschung: Zeile „Wasser“ – Auswahl über Beschreibung und Feld (keine überbreite Feldspalte, kein Querrollen am Handy)'));
  }
  return { title: 'Oberfläche: Böschung', checks };
}

// Modus Fundament in der Oberfläche: Modus, Seite (Knopf, Karte, Module), Beispiele, Link und Datei, Eingabeprüfung,
// Rechnung über compute(), Kopfzeile, Ergebniskarte, vorläufige Skizze, Eigene Lösung prüfen, Englisch
// (Rechenkern, Skizze und Lösungsweg: eigene Tests in tests-footing*.js)
async function footingUiGroup() {
  const checks = [];
  const title = 'Oberfläche: Fundament';
  const keepLang = lang();
  setLanguage('de', { store: false });
  try {
    checks.push(check(MODES.includes('footing') && modeName('footing') === 'Fundament' && /Grundbruch/.test(modeDescription('footing'))
      && ['modeFooting', 'modeFootingTip', 'jumpFooting', 'footingTitle', 'selfCheckHelpFooting'].every((key) => UI_TEXTS[key])
      && UI_TEXTS.pageTitle[0].includes('Fundament') && UI_TEXTS.subtitle[1].includes('footing'),
    'Modus „Fundament“ ist bekannt: Name, Beschreibung, Knopf, Sprungleiste, Karte, Titel und Untertitel (DE/EN)'));
    const html = await readIndexHtml();
    if (html) {
      const files = ['footing.js', 'footing-figure.js', 'messages-footing.js', 'solution-footing.js'];
      checks.push(check(html.includes('data-mode="footing" data-l10n="modeFooting"') && html.includes('data-jump="#footingCard"') && html.includes('id="footingCard" hidden')
        && html.includes('id="footingBody"') && html.includes('id="footingFactorTable"') && html.includes('id="footingHelp"') && html.includes('<title>Grundbauer – Erddruck, Spundwand, Stützmauer, Böschung und Fundament'),
      'index.html: Knopf „Fundament“, Sprungziel, Ergebniskarte, Beiwerte und Hilfe; Titel nennt das Fundament'));
      checks.push(check(files.every((name) => html.includes('"./js/' + name + '": "./js/' + name + '?v=')),
        'index.html: Import-Map kennt footing.js, footing-figure.js, messages-footing.js, solution-footing.js (modulepreload: tests-modules.js)'));
      const sw = await readWebFile('sw.js');
      if (sw) checks.push(check(files.every((name) => sw.includes('"./js/' + name + '?v=')), 'sw.js: die Module des Fundaments liegen im Offline-Speicher'));
    }

    const feet = EXAMPLES.filter((e) => e.model.mode === 'footing');
    checks.push(check(feet.length >= 3, 'Beispiele des Fundaments vorhanden (' + feet.length + ')'));
    const models = feet.map((e) => sanitizeModel(clone(e.model)));
    const dirty = models.filter((model) => inputIssues(model).length).map((model, i) => feet[i].id);
    checks.push(check(!dirty.length, 'Fundamentbeispiele ohne Eingabefehler' + (dirty.length ? ' – ' + dirty.join(', ') : '')));
    const same = (a, b) => JSON.stringify(a.footing) === JSON.stringify(b.footing) && a.mode === 'footing' && b.mode === 'footing';
    checks.push(check(models.every((model) => { const back = decodeLink(encodeLink(model)).model; return modelKey(back) === modelKey(model) && same(back, model); }),
      'Fundament: Link hin und zurück behält model.footing (Form, Masse, Lasten, Beiwerte, z_s, Aushubentlastung)'));
    checks.push(check(models.every((model) => { const read = parseModelFile(modelFileText(model)); return read.kind === 'json' && same(read.model, model); }),
      'Fundament: Datei .json hin und zurück behält model.footing'));
    {
      const strip = models.find((m) => m.footing.shape === 'strip');
      const rect = models.find((m) => m.footing.shape === 'rect');
      const counts = [countsText(strip), countsText(rect)];
      checks.push(check(/b = 1\.2 m$/.test(counts[0]) && /b × l = [\d.]+ × [\d.]+ m$/.test(counts[1]) && counts.every((t) => !t.includes('H =') && !t.includes('passiv')),
        'Fundament: Zeile unter dem Titel nennt b bzw. b × l statt H, ohne passive Seite (' + counts.join(' | ') + ')'));
      const fresh = newModel(rect);
      checks.push(check(fresh.mode === 'footing' && fresh.footing && fresh.footing.shape === 'rect', '„Neu“ im Modus Fundament bleibt im Modus, mit den Standardwerten des Fundaments'));
    }
    {
      const bad = clone(models[1]);
      bad.footing.b = 0;
      bad.footing.zs = 0;
      bad.footing.gammaR = 0;
      bad.layers[0].phi = 0; // φ = 0 ist erlaubt (undrainiert)
      const fields = inputIssues(bad).map((issue) => issue.field);
      checks.push(check(fields.includes('footing.b') && fields.includes('footing.zs') && fields.includes('footing.gammaR') && !fields.includes('layer.phi')
        && ['footing.b', 'footing.zs', 'footing.gammaR', 'footing.VG', 'footing.shape'].every((field) => cardOfField(field) === 'general'),
      'Fundament: b = 0, z_s = 0 und γ_R = 0 sind Eingabefehler auf „Allgemein“, φ = 0 nicht (' + fields.join(', ') + ')'));
      const entries = issueEntries(bad, {}).filter((entry) => String(entry.field).startsWith('footing.'));
      checks.push(check(entries.length === 3 && entries.every((entry) => entry.card === 'general' && entry.level === 'error' && entry.text), 'Fundament: die Fehler stehen am Feld und in der Liste der Karte „Allgemein“'));
      const blocked = compute(bad, { footing: { computeFooting: () => { throw new Error('darf nicht rechnen'); } } });
      checks.push(check(blocked.blocked && !blocked.footing && !blocked.ep && !blocked.crashed.length && statusOf(bad, blocked, { footing: true }).level === 'bad',
        'Fundament mit Eingabefehler: Rechnung angehalten, kein Erddruck, kein Absturz, Kopfzeile rot'));
      const strip = clone(models[0]);
      strip.footing.l = NaN;
      strip.footing.el = -5;
      checks.push(check(!inputIssues(strip).length, 'Streifen: l und e_l sind ausgeblendet und sperren nichts'));
      const empty = emptyModel();
      empty.mode = 'footing';
      const none = compute(empty, {});
      checks.push(check(none.noLayers && !none.blocked && statusOf(empty, none, { footing: true }).level === 'hint', 'Fundament ohne Schicht: nur der Hinweis „Bodenschicht eingeben“'));
      const noCore = compute(models[0], {});
      checks.push(check(!noCore.footing && !noCore.ep && statusOf(models[0], noCore, {}).level === 'hint' && /geladen/.test(footingHtml(null, { available: false })),
        'Fundament ohne Rechenkern: kein Erddruck, Kopfzeile und Karte mit Hinweis'));
    }
    {
      const broken = clone(models[1]);
      broken.footing.b = NaN;
      broken.footing.t = -1;
      broken.footing.eb = 1e9;
      broken.gws = -3;
      broken.q = NaN;
      const figures = SKETCH_STYLES.flatMap((style) => models.map((model) => fallbackFootingFigure(model, { style })));
      figures.push(fallbackFootingFigure(broken), fallbackFootingFigure({ ...emptyModel(), mode: 'footing' }), fallbackFootingFigure({ ...emptyModel(), mode: 'footing', footing: null }));
      checks.push(check(figures.every((svg) => svg.startsWith('<svg') && !/NaN|undefined|Infinity/.test(svg)) && fallbackFigure(models[0]) === fallbackFootingFigure(models[0]),
        'Fundament: vorläufige Skizze für alle Stile und auch bei ungültigen Werten ohne NaN (fallbackFigure leitet weiter)'));
      const sketch = fallbackFootingFigure(models[0]);
      checks.push(check(sketch.includes('b = 1.2 m') && sketch.includes('t = 0.8 m') && sketch.includes('gb-fig-wall'), 'Fundament: vorläufige Skizze mit Fundament, b und t'));
      // ungültige Masse stehen ohne erfundene Zahl da; die Last heisst wie in der fertigen Skizze V_k (Summe, Einheit)
      const brokenText = plainText(fallbackFootingFigure(broken));
      const unloaded = clone(models[0]);
      Object.assign(unloaded.footing, { VG: 0, VQ: 0 });
      checks.push(check(!/[bt] = /.test(brokenText) && / b /.test(brokenText) && / t /.test(brokenText), 'Fundament: vorläufige Skizze nennt ungültiges b und t ohne Zahl (kein Standardwert als Mass)'));
      checks.push(check(/V\s*k[\s​]*= 360 kN\/m/.test(plainText(sketch)) && /V\s*k[\s​]*= 1250 kN \(\s*e\s*b[\s​]*= 0\.15 m\)/.test(plainText(fallbackFootingFigure(models[1])))
        && !/gb-fig-load-text">V/.test(fallbackFootingFigure(unloaded)), 'Fundament: vorläufige Skizze mit V_k (Summe und Einheit), e_b; ohne Last kein Lastpfeil'));
    }
    checks.push(check(showsPartBar('footing', [{}, {}]) && !showsPartBar('footing', [{}]), 'Lösungsweg des Fundaments: Leiste der Abschnitte ab zwei Abschnitten'));

    const footing = await tryImport('./footing.js');
    if (!footing || typeof footing.computeFooting !== 'function') {
      checks.push(check(true, 'Rechenkern des Fundaments (footing.js) fehlt noch – Rechnung über compute() übersprungen'));
      return { title, checks };
    }
    const all = { earth: true, sheet: true, wall: true, slope: true, footing: true };
    const failed = [];
    for (const [i, model] of models.entries()) {
      const result = compute(model, { footing });
      const ft = result.footing;
      const st = statusOf(model, result, all);
      const card = footingHtml(ft, { decimals: 2 });
      const problems = [];
      if (!ft || !ft.ok || result.crashed.length || result.ep) problems.push('ft.ok: ' + resultMessages(result).errors.join(' | '));
      if (ft && ft.ok) {
        const unit = ft.strip ? 'kN/m' : 'kN';
        if (!st.html.startsWith('E<sub>N,d</sub> = ' + fx(ft.verdict.E, 2) + ' ' + unit + ' ≤ R<sub>N,d</sub> = ' + fx(ft.R, 2) + ' ' + unit)) problems.push('Kopfzeile: ' + st.html);
        if (ft.settlement && !st.html.includes('s = ' + fx(ft.settlement.sCm, 2) + ' cm')) problems.push('Setzung im Kopf');
        if ((st.level === 'bad') === ft.verdict.ok) problems.push('Urteil');
        for (const value of [ft.sigmaF, ft.R, ft.maxLoad.Ed, ft.maxLoad.Ek, ft.terms.c, ft.terms.q, ft.terms.g, ft.pressure.sigma]) if (!card.includes(fx(value, 2))) problems.push('Karte ohne ' + fx(value, 2));
        if (ft.settlement && !card.includes('<strong>' + fx(ft.settlement.sCm, 2) + '</strong>')) problems.push('Karte ohne s');
        if (!/class="gb-verdict is-ok">E<sub>N,d<\/sub>/.test(card)) problems.push('Nachweis in der Karte');
      }
      if (!card || /NaN|undefined|Infinity/.test(card)) problems.push('Ergebniskarte');
      if (problems.length) failed.push(feet[i].id + ': ' + problems.join(', '));
    }
    checks.push(check(!failed.length, 'Fundament: alle Beispiele rechnen über compute() (ohne Erddruck); Kopfzeile mit E_N,d ≤ R_N,d und s, Karte mit σ_f (drei Glieder), R_N,d, Höchstlast, Sohldruck und s' + (failed.length ? ' – ' + failed.join('; ') : '')));
    {
      // Dezimalstellen der Ansicht gelten auch hier
      const ft = compute(models[0], { footing }).footing;
      const m3 = clone(models[0]);
      m3.view.decimals = 3;
      checks.push(check(footingHtml(ft, { decimals: 3 }).includes(fx(ft.sigmaF, 3)) && statusOf(m3, { footing: ft, crashed: [] }, all).html.includes(fx(ft.verdict.E, 3)), 'Fundament: Karte und Kopfzeile mit den Dezimalstellen der Ansicht'));
    }
    {
      // Nachweis nicht erfüllt: „>“ maskiert, Kopfzeile rot
      const heavy = clone(models[0]);
      heavy.footing.VG = 5000;
      const result = compute(heavy, { footing });
      const st = statusOf(heavy, result, all);
      checks.push(check(result.footing.ok && !result.footing.verdict.ok && st.level === 'bad' && st.html.includes(' &gt; ') && !/ > /.test(st.html)
        && footingHtml(result.footing).includes('gb-verdict is-bad') && footingVerdictHtml(result.footing).includes('&gt;'),
      'Fundament: E_N,d > R_N,d → Kopfzeile rot mit maskiertem „>“, Karte ✗'));
    }
    {
      // ohne Last: Höchstlast statt Nachweis
      const free = clone(models[0]);
      free.footing.VG = 0;
      free.footing.VQ = 0;
      const result = compute(free, { footing });
      const st = statusOf(free, result, all);
      const card = footingHtml(result.footing);
      checks.push(check(result.footing.ok && !result.footing.verdict && /E<sub>d,max<\/sub> = /.test(st.html) && st.level !== 'bad' && card.includes('Ohne Last') && !card.includes('gb-verdict'),
        'Fundament ohne Last: Kopfzeile und Karte nennen die Höchstlast, kein Nachweis'));
    }
    {
      // zweiachsige Ausmitte: im inneren Kern σ_max/σ_min der Ecken, ausserhalb keine grösste Eckpressung
      const rect = clone(models[1]);
      Object.assign(rect.footing, { shape: 'rect', b: 2, l: 3, eb: 0.1, el: 0.1, zs: null });
      const inner = footingHtml(compute(rect, { footing }).footing);
      Object.assign(rect.footing, { eb: 0.3, el: 0.45 });
      const outerFt = compute(rect, { footing }).footing;
      const outer = footingHtml(outerFt);
      checks.push(check(inner.includes('σ<sub>max</sub>') && outerFt.ok && outerFt.pressure.biaxial && !outerFt.pressure.biaxial.inCore
        && !outer.includes('σ<sub>max</sub>') && !outer.includes('σ<sub>1</sub>') && outer.includes('nicht gerechnet'),
      'Fundament: zweiachsige Ausmitte – im inneren Kern Eckpressungen, ausserhalb kein σ_max und keine Randwerte je Richtung'));
      const one = clone(models[1]);
      const oneFt = compute(one, { footing }).footing;
      checks.push(check(footingHtml(oneFt).includes(fx(oneFt.pressure.dirs[0].sigma1, 2)) && footingHtml(oneFt).includes('b′ = b − 2·e<sub>b</sub>'), 'Fundament: einachsige Ausmitte mit Randpressungen σ₁ | σ₂ und reduzierter Breite b′'));
    }
    {
      // z_s leer: keine Setzung, die Karte sagt warum
      const plain = clone(models[0]);
      plain.footing.zs = null;
      const result = compute(plain, { footing });
      checks.push(check(result.footing.ok && !result.footing.settlement && !statusOf(plain, result, all).html.includes('s = ') && footingHtml(result.footing).includes('Nicht gerechnet'),
        'Fundament: z_s leer → keine Setzung (Kopfzeile ohne s, Karte mit Hinweis)'));
    }
    {
      // Erläuterung (Setzung für die mittige Last) färbt die Kopfzeile nicht
      const ecc = models[1];
      const result = compute(ecc, { footing });
      const codes = result.footing.warnings.map((w) => w.code);
      checks.push(check(codes.length > 0 && codes.every((code) => FOOTING_NOTES.includes(code)) && statusOf(ecc, result, all).level === 'ok' && resultMessages(result).warnings.length === codes.length,
        'Fundament: nur Erläuterungen (' + codes.join(', ') + ') → Kopfzeile grün, der Hinweis steht unter der Skizze'));
    }
    {
      // kein Widerstand an der Sohle (φ = c = 0): Fehler des Rechenkerns in Kopfzeile, Karte ohne NaN
      const weak = clone(models[0]);
      for (const layer of weak.layers) { layer.phi = 0; layer.c = 0; }
      const result = compute(weak, { footing });
      const st = statusOf(weak, result, all);
      checks.push(check(result.footing && !result.footing.ok && st.level === 'bad' && st.html.length > 10 && !/NaN|undefined/.test(footingHtml(result.footing)),
        'Fundament: φ = c = 0 an der Sohle → Fehler in der Kopfzeile, Karte ohne NaN'));
    }
    {
      // Eigene Lösung prüfen: σ_f, R_N,d, E_d,max und s
      const ft = compute(models[0], { footing }).footing;
      const targets = selfCheckTargets(models[0], null, { footing: ft });
      const keys = targets.map((t) => t.key);
      const byKey = (key) => targets.find((t) => t.key === key) || {};
      checks.push(check(['ftSigma', 'ftR', 'ftEmax', 'ftS'].every((key) => keys.includes(key)) && byKey('ftR').unit === 'kN/m' && byKey('ftS').unit === 'cm'
        && near(byKey('ftSigma').value, ft.sigmaF) && near(byKey('ftS').value, ft.settlement.sCm) && targets.every((t) => t.group === 'footing') && /Fundament/.test(groupTitle('footing'))
        && !selfCheckTargets(models[0], null, {}).length && selfCheckTargets(models[1], null, { footing: compute(models[1], { footing }).footing }).find((t) => t.key === 'ftR').unit === 'kN',
      'Eigene Lösung prüfen: σ_f, R_N,d, E_d,max und s (Streifen kN/m, Rechteck kN), ohne Ergebnis keine Felder'));
    }
    const solution = await tryImport('./solution-footing.js');
    if (solution && typeof solution.footingSolution === 'function') {
      const bad = [];
      for (const [i, model] of models.entries()) {
        const ft = compute(model, { footing }).footing;
        for (const mode of ['overview', 'exam', 'explain']) {
          const made = solution.footingSolution(model, ft, { mode, decimals: 2, start: 1, lang: 'de', sketch: { style: 'hatch' } });
          const out = String((made && made.html) || '');
          if (!out || /NaN|undefined/.test(out) || (out.match(/class="sol-part gb-part"/g) || []).length < 2) bad.push(feet[i].id + '/' + mode);
        }
      }
      checks.push(check(!bad.length, 'Lösungsweg des Fundaments für alle Beispiele und Stufen, mit Abschnitten für die Leiste' + (bad.length ? ' – ' + bad.join(', ') : '')));
    }
    {
      // Englisch: Karte, Kopfzeile, vorläufige Skizze, Beschreibung und Prüffelder ohne deutsche Wörter
      setLanguage('en', { store: false });
      const outputs = [];
      for (const model of models) {
        const result = compute(model, { footing });
        outputs.push(plainText(footingHtml(result.footing)), plainText(statusOf(model, result, all).html), plainText(fallbackFootingFigure(model)), countsText(model));
        outputs.push(plainText(selfCheckTargets(model, null, { footing: result.footing }).map((t) => t.label).join(' ')));
      }
      const free = clone(models[1]);
      Object.assign(free.footing, { VG: 0, VQ: 0, eb: 0.3, el: 0.45, zs: null });
      outputs.push(plainText(footingHtml(compute(free, { footing }).footing)), plainText(footingHtml(null) + footingHtml(null, { available: false })));
      outputs.push(modeName('footing'), modeDescription('footing'), groupTitle('footing'), plainText(statusOf(models[0], compute(models[0], {}), {}).html));
      const found = germanIn(outputs.join(' '));
      setLanguage('de', { store: false });
      checks.push(check(!found.length, 'Fundament auf Englisch ohne deutsche Wörter (Karte, Kopfzeile, Skizze, Prüffelder)' + (found.length ? ' – ' + found.join(', ') : '')));
    }
  } finally {
    setLanguage(keepLang, { store: false });
  }
  return { title, checks };
}

// Böschung mit Koten (Wunsch vom 10.12.2026): Höhen als BOK, BUK, Bermen- und GWS-Kote statt H, z und Tiefe. Jedes
// Kotenfeld ändert nur, was zu ihm gehört; die übrigen Koten bleiben stehen, in jeder Reihenfolge der Eingabe.
async function slopeLevelsGroup() {
  const checks = [];
  const before = lang();
  setLanguage('de');
  const base = () => sanitizeModel({
    v: 1, mode: 'slope', H: 5.75, gws: 1.5, layers: [{ id: 0, side: 'active', h: 3, gamma: 20, phi: 30, c: 5 }],
    slope: { angle: 45, water: 'level', heights: 'levels', toeLevel: 0, berms: [{ z: 2.75, b: 2, angle: null }] },
  });
  {
    const old = sanitizeModel({ v: 1, mode: 'slope', H: 6, slope: { angle: 30 } });
    const report = [];
    const bad = sanitizeModel({ v: 1, mode: 'slope', H: 6, slope: { angle: 30, heights: 'koten', toeLevel: 'abc' } }, report);
    const m = base();
    checks.push(check(old.slope.heights === 'relative' && old.slope.toeLevel === 0 && !slopeLevelsOn(old) && slopeLevelsOn(m)
      && bad.slope.heights === 'relative' && bad.slope.toeLevel === 0 && report.includes('slope.heights') && report.includes('slope.toeLevel')
      && modelKey(decodeLink(encodeLink(m)).model) === modelKey(m) && decodeLink(encodeLink(m)).model.slope.heights === 'levels',
    'Koten: ältere Stände rechnen mit Höhen über dem Fuss (BUK 0), Unsinn wird gemeldet, der Link behält Umschalter und BUK'));
  }
  {
    // Reihenfolge 1: BUK zuerst (Ziffer für Ziffer), dann BOK, Berme, GWS
    const a = base();
    for (const t of [4, 43, 432, 432.0]) applySlopeLevel(a, 'toe', t);
    const mid = slopeLevels(a);
    for (const t of [4, 43, 437, 437.7, 437.75]) applySlopeLevel(a, 'crest', t);
    applySlopeLevel(a, 'berm', 434.75, { index: 0 });
    applySlopeLevel(a, 'gws', 436.25);
    // Reihenfolge 2: GWS, Berme, BOK zuerst, BUK zuletzt
    const b = base();
    applySlopeLevel(b, 'gws', 436.25);
    applySlopeLevel(b, 'berm', 434.75, { index: 0 });
    applySlopeLevel(b, 'crest', 437.75);
    applySlopeLevel(b, 'toe', 432);
    const same = (m) => m.H === 5.75 && m.slope.berms[0].z === 2.75 && m.gws === 1.5 && m.slope.toeLevel === 432;
    const lv = slopeLevels(a);
    checks.push(check(mid.crest === 5.75 && mid.berms[0] === 2.75 && same(a) && same(b)
      && lv.crest === 437.75 && lv.toe === 432 && lv.berms[0] === 434.75 && lv.gws === 436.25 && !inputIssues(a).length && !inputIssues(b).length,
    `Koten: BUK ändert H und z, BOK und Bermen bleiben stehen; jede Reihenfolge ergibt H 5.75, z 2.75, GWS 1.50 unter der Krone (a: ${a.H}/${a.slope.berms[0].z}/${a.gws}, b: ${b.H}/${b.slope.berms[0].z}/${b.gws})`));
  }
  {
    // BOK nachträglich: der waagrechte GWS behält seine Kote; Hangwasser (Flurabstand) bleibt, wie es ist
    const m = base();
    applySlopeLevel(m, 'toe', 432);
    applySlopeLevel(m, 'crest', 437.75);
    applySlopeLevel(m, 'gws', 436.25);
    applySlopeLevel(m, 'berm', 434.75, { index: 0 });
    applySlopeLevel(m, 'crest', 438.1);
    const p = base();
    p.slope.water = 'parallel';
    applySlopeLevel(p, 'crest', 7);
    checks.push(check(near(m.H, 6.1) && near(m.gws, 1.85) && slopeLevels(m).gws === 436.25 && slopeLevels(m).berms[0] === 434.75
      && p.H === 7 && p.gws === 1.5,
    'Koten: BOK neu → H neu, GWS-Kote und Bermen-Kote bleiben; Hangwasser behält den Flurabstand'));
  }
  {
    // Prüfrunde 10.12.2026 (Böschung Fund 1 und 2): BOK beim Ändern kurz leer – die GWS-Kote bleibt stehen; eine
    // GWS-Kote, die bei leerer BOK eingetippt wird, gilt, sobald die BOK wieder da ist. Taste für Taste wie applyField.
    const typing = (m, which, values, anchors) => values.forEach((v) => typeSlopeLevel(m, which, v, anchors));
    const setup = (toe, crest, gws) => {
      const m = base();
      m.slope.berms = [];
      const anchors = { toe: 0, gws: NaN };
      typing(m, 'toe', [toe], anchors);
      typing(m, 'crest', [crest], anchors);
      typing(m, 'gws', [gws], anchors);
      return { m, anchors };
    };
    const a = setup(0, 8, 6);
    typing(a.m, 'crest', [8, NaN, 1, 10], a.anchors); // Rücktaste bis leer, dann „1“, „0“
    const b = setup(490, 498, 496);
    typing(b.m, 'crest', [49, 4, NaN, 5, 50, 503], b.anchors);
    const c = setup(400, 408, 406);
    typing(c.m, 'crest', [NaN], c.anchors); // BOK leer
    typing(c.m, 'gws', [4, 40, 405], c.anchors); // GWS-Kote neu
    typing(c.m, 'crest', [4, 40, 408], c.anchors); // BOK wieder da
    checks.push(check(a.m.H === 10 && a.m.gws === 4 && slopeLevels(a.m).gws === 6 && b.m.H === 13 && slopeLevels(b.m).gws === 496
      && c.m.H === 8 && c.m.gws === 3 && slopeLevels(c.m).gws === 405 && !inputIssues(c.m).length,
    `Koten: BOK kurz leer → GWS-Kote bleibt (${slopeLevels(a.m).gws}, ${slopeLevels(b.m).gws}); GWS bei leerer BOK getippt gilt danach (gws ${c.m.gws} m)`));
  }
  {
    // BUK leer (beim Tippen) und danach neu: H und z beziehen sich auf die letzte gültige BUK
    const m = base();
    applySlopeLevel(m, 'toe', 432);
    applySlopeLevel(m, 'crest', 437.75);
    applySlopeLevel(m, 'berm', 434.75, { index: 0 });
    applySlopeLevel(m, 'toe', NaN, { anchor: 432 });
    const blank = inputIssues(m).map((i) => `${i.code}:${i.field}`);
    applySlopeLevel(m, 'toe', 431.9, { anchor: 432 });
    const g = base();
    applySlopeLevel(g, 'gws', null);
    const noWater = g.gws === null;
    applySlopeLevel(g, 'toe', 431.9);
    applySlopeLevel(g, 'crest', 437.3);
    checks.push(check(blank.join() === 'valueNotNumber:slope.toeLevel' && m.H === 5.85 && m.slope.berms[0].z === 2.85 && slopeLevels(m).crest === 437.75
      && noWater && g.H === 5.4 && slopeLevelShown(432) === '432.00' && slopeLevelShown(437.755) === '437.755' && slopeLevelShown(431.9 + 5.4) === '437.30' && slopeLevelShown(NaN) === '',
    `Koten: leere BUK meldet nur die BUK (${blank.join(', ')}), danach gilt die letzte gültige; leerer GWS = keiner; 437.3 − 431.9 = 5.4 ohne Rundungsrest; Anzeige 432.00`));
  }
  {
    const codes = (m) => inputIssues(m).map((i) => `${i.code}:${i.field}`);
    const text = (m, code) => message(inputIssues(m).find((i) => i.code === code) || { code: 'x' });
    const low = base();
    applySlopeLevel(low, 'toe', 432);
    const crest = base();
    crest.slope.toeLevel = 432;
    applySlopeLevel(crest, 'crest', 640);
    const wet = base();
    applySlopeLevel(wet, 'gws', 7);
    const berm = base();
    applySlopeLevel(berm, 'berm', -1, { index: 0 });
    const top = base();
    applySlopeLevel(top, 'berm', 6, { index: 0 });
    const rel = base();
    rel.slope.heights = 'relative';
    rel.H = -1;
    checks.push(check(codes(low).includes('slopeCrestLevel:H') && !codes(low).some((c) => c.startsWith('valueRange:H')) && /BOK muss über der BUK liegen/.test(text(low, 'slopeCrestLevel'))
      && /BOK − BUK = 208 m: erlaubt 0\.01 … 100 m/.test(text(crest, 'slopeCrestLevel'))
      && codes(wet).includes('slopeGwsLevel:gws') && /Kote GWS darf nicht über der BOK liegen \(≤ 5\.75\)/.test(text(wet, 'slopeGwsLevel'))
      && codes(berm).includes('bermBelowToe:slope.berms.0.z') && /Kote muss über der BUK liegen \(> 0\.00\)/.test(text(berm, 'bermBelowToe'))
      && /Berme 1: Kote muss unter der BOK liegen \(< 5\.75\)/.test(text(top, 'bermAboveCrest'))
      && codes(rel).includes('valueRange:H') && inputIssues([low, crest, wet, berm, top][0]).every((i) => cardOfField(i.field) === 'general'),
    `Koten: Meldungen nennen BOK, BUK und Koten statt H und z (${[codes(low), codes(wet), codes(berm)].flat().join(', ')}); ohne Koten wie bisher`));
    setLanguage('en');
    const en = [text(low, 'slopeCrestLevel'), text(wet, 'slopeGwsLevel'), text(berm, 'bermBelowToe'), text(top, 'bermAboveCrest'), message({ code: 'valueNotNumber', params: { min: -500, max: 9000, unit: 'm ü. M.' } })];
    setLanguage('de');
    checks.push(check(en.every((t) => t && !/Kote|BOK|BUK|muss|ü\. M\./.test(t)) && /m a\.s\.l\./.test(en[4]), `Koten: Meldungen auf Englisch ohne deutsche Reste (${en.join(' | ')})`));
  }
  {
    const slope = await tryImport('./slope.js');
    const figure = await tryImport('./slope-figure.js');
    const solution = await tryImport('./solution-slope.js');
    if (slope && figure && solution) {
      const ex = EXAMPLES.find((e) => e.id === 'boeschung-berme');
      const plainM = sanitizeModel(clone(ex.model));
      const m = sanitizeModel(clone(ex.model));
      m.slope.heights = 'levels';
      m.slope.toeLevel = 432;
      m.gws = 4.6;
      const sl = slope.computeSlope(m);
      const svg = figure.drawSlopeFigure(m, sl, { width: 760, decimals: 2, style: 'hatch' }).svg;
      const narrow = figure.drawSlopeFigure(m, sl, { width: 360, decimals: 2, style: 'hatch' }).svg;
      const plainSvg = figure.drawSlopeFigure(plainM, slope.computeSlope(plainM), { width: 760, decimals: 2, style: 'hatch' }).svg;
      const koten = (s) => [...s.matchAll(/gb-level-text[^>]*>([^<]*)</g)].map((x) => x[1]).sort();
      const shown = (s) => [...koten(s), ...[...s.matchAll(/Koten: ([^<]*)/g)].map((x) => x[1])].join(' ');
      checks.push(check(koten(svg).join() === '432.00,435.00,438.00' && /GWS 433\.40/.test(svg) && ['432.00', '435.00', '438.00'].every((k) => shown(narrow).includes(k))
        && !plainSvg.includes('gb-level-mark') && !/GWS \d/.test(plainSvg),
      `Koten in der Skizze: BOK, Berme, BUK als Dreieck mit Zahl, GWS mit Kote; schmal notfalls in den Hinweisen (${shown(narrow)}); ohne Koten nichts davon`));
      const html = plainText(solution.slopeSolution(m, sl, {}).html);
      const plainHtml = plainText(solution.slopeSolution(plainM, slope.computeSlope(plainM), {}).html);
      checks.push(check(/Koten: Böschungsoberkante BOK = 438\.00, Böschungsunterkante BUK = 432\.00, Berme 1 auf 435\.00/.test(html)
        && html.includes('438.00 - 432.00') && html.includes('435.00 - 432.00') && /Grundwasserspiegel auf Kote 433\.40/.test(html) && html.includes('438.00 - 433.40')
        && !plainHtml.includes('Koten:') && !plainHtml.includes('BOK'),
      'Koten im Lösungsweg: H = BOK − BUK, z_1 = Kote − BUK, z_GWS = BOK − Kote_GWS; ohne Koten nichts davon'));
    }
  }
  {
    // Beim Eintippen der Koten ist H kurz negativ (BOK unter der BUK): Die vorläufige Skizze rechnet dann mit H = 0.1,
    // und Schichten unter dem Bildrand bekamen eine negative Höhe (Fehler „<rect> attribute height“ in der Konsole)
    const m = base();
    m.H = -426.25;
    m.layers = [{ id: 0, side: 'active', h: 3, gamma: 20, phi: 30, c: 5 }, { id: 1, side: 'active', h: 3, gamma: 19, phi: 28, c: 0 }];
    const svg = fallbackSlopeFigure(m);
    checks.push(check(svg.includes('<svg') && !/height="-/.test(svg), 'Vorläufige Skizze der Böschung mit H ≤ 0 (beim Tippen): kein Rechteck mit negativer Höhe'));
  }
  setLanguage(before);
  return { title: 'Oberfläche: Böschung mit Koten', checks };
}

export async function testGroups() {
  return [
    await textGroup(), linkGroup(), await fileGroup(), await exampleGroup(), modeGroup(), sheetSituationGroup(), historyGroup(),
    resultGroup(), statusGroup(), sheetUiGroup(), selfCheckGroup(), wideGroup(), englishGroup(), await familyGroup(), await layoutRulesGroup(), await sketchViewGroup(),
    await serviceWorkerGroup(), await slopeUiGroup(), await slopeLevelsGroup(), await footingUiGroup(),
  ];
}
