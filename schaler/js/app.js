// Schaler Web – Oberfläche: Eingabe, Rückgängig, Beispiele, Datei, Druck, Sprache; Ausgabe von Skizze,
// Ergebnis und Lösungsweg. Der Rechenkern steht in pressure.js, beam.js, formwork.js, buoyancy.js und trench.js.
import { L, lang, setLanguage, onLanguageChange, applyTexts } from './i18n.js';
import './shared-lang.js';
import { initLangSwitch } from '../shared/i18n.js';
import { readNumber, numberIssue, escapeHtml, plain } from '../shared/format.js';
import { enhanceSteps } from '../shared/step-list.js';
import { initZoom, initModeSwitch, initJumpBar, initTheme, relabelPrefs } from '../shared/ui-prefs.js';
import { initHeader } from '../shared/header.js';
import { initServiceWorker } from '../shared/sw-update.js';
import { toast, flash } from '../shared/flash.js';
import { initWide, refreshWideTexts } from './wide.js';
import { loadSketchStyle, setSketchStyle, sketchStyle, SKETCH_STYLES } from './sketch-style.js';
import { defaultModel, getPath, setPath, applyChoice, mediumWhileTyping, toFile, readFile, toLink, readLink, restoreRaw, migrateModel, FILE_VERSION } from './model.js';
import { EXAMPLES, exampleById, exampleModel, leaveExample } from './examples.js';
import { cardsHtml, partsHtml, newGurtHeight } from './inputs.js';
import { computeAll, summaryHtml, messages, sourcesHtml, partsResults, fieldMarks } from './results.js';
import { fitState, fixSlotSteps, fitAllSteps, slowerFixSteps } from './fixit.js';
import { pressureSolution, buoyancySolution, subs } from './solution.js';
import { pressureFigure, beamFigure, frontFigure, slabPlanFigure, memberSectionFigure, buoyancyFigure } from './figure.js';
import { trenchAction, sheetWord } from './trench.js';
import { trenchSolution } from './trench-solution.js';
import { initTermTips } from '../shared/term-tips.js';
import { expandHatches } from './print-hatch.js';
import { termsFor, withTerms } from './terms.js';
import { trenchSectionFigure, trenchWallFigure, trenchWalerFigure, trenchFrontFigure } from './trench-figure.js';
import { trenchBoxFigure, trenchBoxFrontFigure } from './trench-figure-box.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'schaler-model';

// Texte der festen Seite: data-l10n="schlüssel" → [de, en]
export const UI_TEXTS = {
  skipFigure: ['Zur Skizze', 'To the sketch'],
  skipResult: ['Zum Ergebnis', 'To the result'],
  homeLink: ['← Alle Tools', '← All tools'],
  homeLinkTip: ['Zur Übersicht aller Tools', 'Overview of all tools'],
  subtitle: ['Schalungsdruck · Frischbeton, Flüssigkeit, Gurte, Anker, Auftrieb und Grabenverbau mit Lösungsweg', 'Formwork pressure · fresh concrete, liquids, walers, ties, uplift and trench shoring with worked solution'],
  navLabel: ['Datei und Ansicht', 'File and view'],
  menu: ['Menü', 'Menu'],
  menuTip: ['Neu, Link, Speichern, Öffnen, Drucken, Schriftgrösse, Sprache und Farbschema', 'New, link, save, open, print, font size, language and colour scheme'],
  example: ['Beispiel', 'Example'],
  new: ['Neu', 'New'],
  newTip: ['Neu: mit den Vorgabewerten beginnen – ↶ holt den bisherigen Stand zurück', 'New: start with the default values – ↶ brings the previous state back'],
  undoTip: ['Rückgängig (Strg+Z)', 'Undo (Ctrl+Z)'],
  undo: ['Rückgängig', 'Undo'],
  redoTip: ['Wiederholen (Strg+Y)', 'Redo (Ctrl+Y)'],
  redo: ['Wiederholen', 'Redo'],
  share: ['Link kopieren', 'Copy link'],
  shareShort: ['Link', 'Link'],
  shareTip: ['Link mit der ganzen Eingabe in die Zwischenablage kopieren', 'Copy a link with all inputs to the clipboard'],
  save: ['Speichern', 'Save'],
  saveTip: ['Als Datei speichern (.json)', 'Save as file (.json)'],
  open: ['Öffnen', 'Open'],
  openTip: ['Gespeicherte Datei öffnen (.json)', 'Open a saved file (.json)'],
  print: ['Drucken', 'Print'],
  printTip: ['Drucken oder als PDF speichern', 'Print or save as PDF'],
  wide: ['Breitbild', 'Widescreen'],
  themeTip: ['Farbschema: automatisch, hell oder dunkel', 'Colour scheme: automatic, light or dark'],
  jumpTo: ['Springen zu', 'Jump to'],
  jumpInputs: ['Eingabe', 'Input'],
  jumpFigure: ['Skizze', 'Sketch'],
  jumpResult: ['Ergebnis', 'Result'],
  jumpSolution: ['Lösung', 'Solution'],
  printTask: ['Aufgabe', 'Task'],
  printName: ['Name', 'Name'],
  printDate: ['Datum', 'Date'],
  inputs: ['Eingabe', 'Input'],
  task: ['Aufgabe', 'Task'],
  titlePlaceholder: ['Titel (optional)', 'Title (optional)'],
  namePlaceholder: ['Dein Name (steht im Ausdruck)', 'Your name (appears in the printout)'],
  // Name der Felder für Bildschirmleser (ein Platzhalter allein gilt nicht als Beschriftung)
  titleLabel: ['Titel der Aufgabe', 'Title of the task'],
  nameLabel: ['Name für den Ausdruck', 'Name for the printout'],
  modeLabel: ['Berechnung', 'Calculation'],
  modePressure: ['Schalungsdruck', 'Formwork pressure'],
  modeBuoyancy: ['Auftrieb', 'Uplift'],
  modeTrench: ['Grabenverbau', 'Trench shoring'],
  figureTitle: ['Skizze', 'Sketch'],
  style: ['Stil', 'Style'],
  styleTip: ['Zeichenstil der Skizze: einfach, schraffiert, Lehrbuch, Sepia oder Tusche (gilt auch für den Druck)', 'Drawing style of the sketch: simple, hatched, textbook, sepia or ink (also for printing)'],
  styleGroup: ['Stil der Skizze', 'Sketch style'],
  styleSimple: ['Einfach', 'Simple'],
  styleSimpleHint: ['Farbflächen', 'colour fills'],
  styleHatch: ['Schraffur', 'Hatching'],
  styleHatchHint: ['farbig, Schraffuren wie im Plan', 'colour, hatching as on drawings'],
  styleBook: ['Lehrbuch', 'Textbook'],
  styleBookHint: ['schwarzweiss, Serifenschrift', 'black and white, serif'],
  styleSepia: ['Sepia', 'Sepia'],
  styleSepiaHint: ['getöntes Papier, braune Tinte', 'tinted paper, brown ink'],
  styleAccent: ['Tusche', 'Ink'],
  styleAccentHint: ['Schnitt schwarzweiss, Kräfte farbig', 'section in ink, forces in colour'],
  partsLabel: ['Schalungsteile', 'Formwork parts'],
  resultTitle: ['Ergebnis', 'Result'],
  solutionTitle: ['Lösungsweg', 'Worked solution'],
  sourcesTitle: ['Quellen', 'Sources'],
  footerText: ['Frischbetondruck auf lotrechte Schalungen und hydrostatischer Druck, Lagerkräfte am senkrechten Träger, Anker, Stützbock, Bauteilnachweise und Auftrieb, dazu Grabenverbau, Verbaubox und einseitige Baugrube. Lernhilfe ohne Gewähr – ersetzt keine Prüfung durch eine Fachperson.', 'Fresh concrete pressure on vertical formwork and hydrostatic pressure, reactions on the vertical beam, ties, brace frames, member checks and uplift, plus trench shoring, trench boxes and one-sided pits. Learning aid without warranty – does not replace a check by a qualified engineer.'],
  footerTests: ['Selbsttest', 'Self-test'],
  footerKatex: ['Formeln mit', 'Formulas with'],
  footerLicense: ['(MIT-Lizenz)', '(MIT licence)'],
};

const state = {
  model: null,
  exampleId: '',
  undo: [],
  redo: [],
  raw: {}, // Pfad → Rohtext ungültiger Felder
  last: null, // Stand für Rückgängig (JSON)
  fw: null, // letzte Rechnung Schalungsdruck (für „Gurte: Höhen eingeben“ nach der automatischen Lage)
};

// ---------- Speichern im Browser ----------

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function store() {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(STORE_KEY, snapshot());
  } catch {
    // voll oder gesperrt: ohne Speichern weiter
  }
}

function restore() {
  const s = storage();
  if (!s) return null;
  try {
    const data = JSON.parse(s.getItem(STORE_KEY) || 'null');
    if (data && data.model) return { ...restoreRaw(migrateModel(data.model, data.version), data.raw), exampleId: data.exampleId || '' };
  } catch {
    // kaputt: Beispiel laden
  }
  return null;
}

// ---------- Rückgängig ----------

// RB4: mit den ungültig getippten Texten (state.raw), sonst setzte ↶ bzw. Neu laden still die Vorgabe ein
const snapshot = () => JSON.stringify({ version: FILE_VERSION, model: state.model, exampleId: state.exampleId, ...(Object.keys(state.raw).length ? { raw: state.raw } : {}) });

function commit() {
  const now = snapshot();
  if (now === state.last) return;
  if (state.last) state.undo.push(state.last);
  if (state.undo.length > 200) state.undo.shift();
  state.redo = [];
  state.last = now;
  updateHistoryButtons();
  store();
}

function restoreSnapshot(text) {
  const data = JSON.parse(text);
  const back = restoreRaw(data.model, data.raw);
  state.model = back.model;
  state.exampleId = data.exampleId || '';
  state.raw = back.raw;
  state.last = text;
  renderAll();
  store();
}

function undo() {
  flushCommit();
  if (!state.undo.length) return;
  state.redo.push(snapshot());
  restoreSnapshot(state.undo.pop());
  updateHistoryButtons();
}

function redo() {
  flushCommit();
  if (!state.redo.length) return;
  state.undo.push(snapshot());
  restoreSnapshot(state.redo.pop());
  updateHistoryButtons();
}

function updateHistoryButtons() {
  $('undoButton').disabled = !state.undo.length;
  $('redoButton').disabled = !state.redo.length;
}

let commitTimer = 0;
const commitSoon = () => {
  clearTimeout(commitTimer);
  commitTimer = setTimeout(() => {
    commitTimer = 0;
    commit();
  }, 600);
};

// Getipptes, das commitSoon noch nicht gemerkt hat, zuerst als eigenen Schritt merken: vor Rückgängig, Wiederholen,
// Neu, Beispiel, Datei, Link und Wechsel der Berechnung (sonst sprang ↶ innert 0.6 s über diesen Stand hinweg)
function flushCommit() {
  if (!commitTimer) return;
  clearTimeout(commitTimer);
  commitTimer = 0;
  commit();
}

// ---------- Eingabe ----------

// Eingabe steht an zwei Stellen: Karten links, Schalungsteile unter der Skizze
const inputBoxes = () => [$('inputCards'), $('parts')];
// Feld zu einem Pfad (oder das erste darunter: 'system.gurts' → 'system.gurts.0'); eine leere Liste (Gurte, Teile,
// Lagen): ihr Knopf „+ …“
const ADD_FOR = { 'system.gurts': 'add-gurt', 'buoyancy.items': 'add-item', 'trench.levels': 'add-level' };
const findField = (path) => {
  for (const box of inputBoxes()) {
    const el = box.querySelector(`[data-path="${path}"]`) || box.querySelector(`[data-path^="${path}."]`);
    if (el) return el;
  }
  return ADD_FOR[path] ? $('inputCards').querySelector(`[data-action="${ADD_FOR[path]}"]`) : null;
};

function renderInputs() {
  const active = document.activeElement;
  const focusBox = inputBoxes().find((b) => active && b.contains(active));
  const focus = focusBox ? active.getAttribute('data-path') : null;
  $('inputCards').innerHTML = cardsHtml(state.model, state.raw);
  // aufgeklappte „Weitere Werte“ bleiben offen
  const open = [...$('parts').querySelectorAll('details[data-more][open]')].map((d) => d.dataset.more);
  $('parts').innerHTML = partsHtml(state.model, state.raw, open);
  $('parts').hidden = state.model.mode !== 'pressure';
  for (const [path] of Object.entries(state.raw)) {
    const el = findField(path);
    if (el) el.setAttribute('aria-invalid', 'true');
  }
  if (focus) {
    const el = focusBox.querySelector(`[data-path="${focus}"]`);
    if (el) el.focus();
  }
  $('titleInput').value = state.model.title || '';
  $('nameInput').value = state.model.name || '';
  for (const b of $('modeSwitch').querySelectorAll('button')) {
    const on = b.dataset.mode === state.model.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1; // ein Tab-Halt für die Gruppe, Pfeiltasten wählen (start)
  }
}

function readField(el) {
  const path = el.dataset.path;
  if (el.type === 'checkbox') return { path, value: el.checked };
  if (el.tagName === 'SELECT' || el.dataset.text) return { path, value: el.value };
  const text = el.value;
  if (text.trim() === '' && el.dataset.nullable) return { path, value: null, ok: true };
  const read = readNumber(text, el.dataset.unit ? [el.dataset.unit] : undefined);
  let value = read.value;
  if (value === null) value = NaN;
  if (el.dataset.int && Number.isFinite(value)) value = Math.round(value) === value ? value : NaN;
  return { path, value, ok: Number.isFinite(value), text };
}

// Medium vor dem Tippen der Wichte ({ model, medium }); eine Auswahl im Feld „Medium“ setzt es zurück
let gammaFrom = null;

function onFieldInput(event) {
  const el = event.target;
  if (!el.dataset || !el.dataset.path || el.type === 'checkbox' || el.tagName === 'SELECT') return;
  const r = readField(el);
  setPath(state.model, r.path, r.value);
  if (r.ok === false) {
    state.raw[r.path] = r.text;
    el.setAttribute('aria-invalid', 'true');
  } else {
    delete state.raw[r.path];
    el.removeAttribute('aria-invalid');
  }
  // eigene Wichte getippt: Auswahl „Medium“ springt auf „eigene Wichte“ (model.js mediumOfGamma, Opus-Prüfung 26.12., C11);
  // zurück auf die Wichte des Mediums von vor dem Tippen: wieder dieses Medium (mediumWhileTyping)
  if (r.path === 'buoyancy.gamma' && r.ok) {
    const b = state.model.buoyancy;
    if (!gammaFrom || gammaFrom.model !== state.model || b.medium !== 'custom') gammaFrom = { model: state.model, medium: b.medium };
    if (mediumWhileTyping(b, gammaFrom.medium)) {
      const sel = findField('buoyancy.medium');
      if (sel) sel.value = b.medium;
    }
  }
  scheduleUpdate();
  commitSoon();
}

function onFieldChange(event) {
  const el = event.target;
  if (!el.dataset || !el.dataset.path) return;
  const r = readField(el);
  if (el.type === 'checkbox' || el.tagName === 'SELECT') {
    // Wert setzen, Graben: Profil zur Reihe, Auftrieb: Wichte und γ_A zum Medium, Katalog: Profil zur Reihe, Gewinde
    // von Stab und Dübel; Werte, die so eben gesetzt wurden, ersetzen einen ungültigen Feldtext (model.js)
    applyChoice(state.model, state.raw, r.path, r.value);
    if (r.path === 'buoyancy.medium') gammaFrom = null;
    // von „automatisch“ zurück auf „Höhen eingeben“: die zuletzt gelegten Gurte als Startwerte übernehmen
    if (r.path === 'system.gurtMode' && r.value === 'manual' && state.fw && state.fw.gurtAuto) state.model.system.gurts = [...state.fw.gurts];
    renderInputs();
    update();
    commit();
    return;
  }
  // Gurte und Lagen nach der Eingabe der Höhe ordnen – nur wenn alle gültig sind: Der Rohtext eines ungültigen Felds
  // hängt an seinem Platz in der Liste (state.raw) und stünde nach dem Ordnen bei einem anderen Gurt
  const list = r.path.startsWith('system.gurts.') ? state.model.system.gurts : r.path.startsWith('trench.levels.') ? state.model.trench.levels : null;
  if (list && r.ok && list.every(Number.isFinite)) {
    const before = list.join();
    list.sort((a, b) => a - b);
    // Werte an ihrem Platz neu schreiben, die Karte nicht neu aufbauen: Mit Tab kommt change, wenn der Fokus schon
    // unterwegs ist – ein Neuaufbau entfernte sein Ziel, und der Fokus fiel an den Anfang der Seite (Prüfrunde 12.12.)
    if (list.join() !== before) {
      const prefix = r.path.replace(/\d+$/, '');
      list.forEach((v, k) => {
        const input = findField(`${prefix}${k}`);
        if (input) input.value = plain(v);
      });
      update();
    }
  }
  commit();
}

// Listen mit Knöpfen „+ …“ und „✕“: Pfad der Einträge und Knopf zum Hinzufügen
const LISTS = {
  'add-gurt': 'system.gurts.', 'del-gurt': 'system.gurts.',
  'add-item': 'buoyancy.items.', 'del-item': 'buoyancy.items.',
  'add-level': 'trench.levels.', 'del-level': 'trench.levels.',
};
const ADD_OF = { 'del-gurt': 'add-gurt', 'del-item': 'add-item', 'del-level': 'add-level' };

function onCardClick(event) {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const m = state.model;
  const action = btn.dataset.action;
  const i = Number(btn.dataset.index);
  const hadFocus = document.activeElement === btn;
  switch (action) {
    case 'add-gurt': {
      const g = m.system.gurts;
      g.push(newGurtHeight(m));
      if (g.every(Number.isFinite)) g.sort((a, b) => a - b);
      break;
    }
    case 'del-gurt':
      m.system.gurts.splice(i, 1);
      break;
    case 'add-item':
      m.buoyancy.items.push({ ...defaultModel().buoyancy.items[0] });
      break;
    case 'del-item':
      m.buoyancy.items.splice(i, 1);
      break;
    default:
      if (!trenchAction(m, action, i)) return;
  }
  // Rohtext ungültiger Felder dieser Liste verwerfen (die Plätze haben sich verschoben); andere Felder behalten ihn
  for (const path of Object.keys(state.raw)) if (path.startsWith(LISTS[action])) delete state.raw[path];
  renderInputs();
  update();
  commit();
  // Tastatur: Der Knopf ist nach dem Neuaufbau ein neuer. Fokus auf denselben Knopf, beim Entfernen auf das nächste
  // „✕“ (sonst „+ …“), statt an den Anfang der Seite zu fallen
  if (hadFocus) {
    const box = $('inputCards');
    const same = [...box.querySelectorAll(`[data-action="${action}"]`)].filter((b) => !b.disabled);
    const next = ADD_OF[action] ? same[Math.min(i, same.length - 1)] || box.querySelector(`[data-action="${ADD_OF[action]}"]`) : same[0];
    if (next) next.focus();
  }
}

// ---------- Ausgabe ----------

let updateTimer = 0;
function scheduleUpdate() {
  clearTimeout(updateTimer);
  updateTimer = setTimeout(update, 120);
}

function update() {
  clearTimeout(updateTimer);
  try {
    showOutput();
  } catch (error) {
    // Absturz in Rechnung oder Skizze (Grenzfall der Eingabe): Die Seite bleibt bedienbar und sagt es, ↶ holt den
    // Stand davor zurück. Sonst brach auch der Start mit einem so gespeicherten Stand ab.
    console.error(error);
    for (const id of ['figure', 'figureMore', 'summary', 'solution']) $(id).classList.add('is-stale');
    $('messages').innerHTML = '';
    try { applyMarks({ marks: [], rows: {} }); } catch (e) { console.error(e); }
    // laufende Suche abbrechen, sonst setzte sie die Knöpfe wieder hin
    try { stopFixes(); showFitAll(null); placeFixes({ slots: [], held: [] }); dropFitToast(); } catch (e) { console.error(e); }
    $('inputIssues').innerHTML = `<li class="error"><span class="msg">${escapeHtml(L('Mit dieser Eingabe bricht die Rechnung ab. Zuletzt geänderten Wert prüfen oder mit ↶ zurück.', 'The calculation stops with these inputs. Check the value changed last or go back with ↶.'))}</span></li>`;
  }
}

// Meldungen, Skizzen, Ergebnis und Lösungsweg zur Eingabe
// TA13: Bei einer Eingabe, die keine Zahl ist („12a“, „12 kN“), steht der Grund vor der Meldung („Einheit passt nicht:
// erwartet m – Betonierhöhe H von 0.1 bis 30 m eingeben“); numberIssue() aus dem gemeinsamen Teil
function withReason(issue) {
  const raw = state.raw[issue.path];
  if (raw === undefined) return issue.text;
  const el = document.querySelector(`[data-path="${CSS.escape(issue.path)}"]`);
  const unit = el && el.dataset.unit;
  const why = numberIssue(raw, unit ? [unit] : undefined);
  return why ? `${why.charAt(0).toUpperCase()}${why.slice(1)} – ${issue.text}` : issue.text;
}

// Meldung direkt an der Eingabe (fieldMarks in results.js): Feld bzw. Auswahl rot (Fehler, Nachweis nicht erfüllt)
// oder orange (Warnung) umrandet, Zeile hinterlegt, darunter der Kern der Meldung mit Sprung zur ganzen Meldung im
// Ergebnis. Nach jeder Rechnung neu gesetzt: Ist das Problem behoben, ist die Markierung weg.
const MARK_CLASSES = ['has-error', 'has-warn', 'sch-bad', 'sch-warn'];
function applyMarks({ marks, rows }) {
  const active = document.activeElement;
  const refocus = active && active.classList && active.classList.contains('sch-mark-go') ? active.dataset.for : null;
  for (const box of inputBoxes()) {
    for (const el of box.querySelectorAll('.sch-mark')) el.remove();
    for (const el of box.querySelectorAll(MARK_CLASSES.map((c) => `.${c}`).join(','))) el.classList.remove(...MARK_CLASSES);
    for (const el of box.querySelectorAll('[data-marked]')) {
      el.removeAttribute('aria-describedby');
      el.removeAttribute('data-marked');
    }
  }
  for (const [key, kind] of Object.entries(rows)) {
    const row = document.getElementById(`part-${key}`);
    if (row) row.classList.add(kind === 'warn' ? 'has-warn' : 'has-error');
  }
  marks.forEach((mk, i) => {
    const el = findField(mk.path);
    if (!el) return;
    const rowKey = el.closest('.sch-part') && el.closest('.sch-part').dataset.part;
    const kind = mk.kind === 'warn' && rowKey && rows[rowKey] === 'bad' ? 'bad' : mk.kind;
    const red = kind !== 'warn';
    const tone = red ? 'has-error' : 'has-warn';
    if (mk.kind === 'error') el.setAttribute('aria-invalid', 'true');
    else if (!el.classList.contains('sch-bad')) el.classList.add(red ? 'sch-bad' : 'sch-warn');
    const host = el.closest('label') || el;
    const row = el.closest('.sch-part');
    for (const x of [host, row]) {
      if (!x || x.classList.contains('has-error')) continue;
      x.classList.remove('has-warn');
      x.classList.add(tone);
    }
    // Fehler in zugeklappten „Weiteren Werten“ klappt showOutput auf; eine Warnung dort bleibt an der Zeile sichtbar
    const note = document.createElement('p');
    note.className = `sch-mark ${red ? 'error' : 'warn'}`;
    note.id = `mark-${i}`;
    note.dataset.path = mk.path; // Knopf „Lösung: … wählen“ (showFixes) findet so seine Meldung
    const more = mk.list && mk.short !== mk.text
      ? ` <button type="button" class="sch-mark-go" data-list="${mk.list}" data-index="${mk.index}" data-for="${escapeHtml(`${mk.path}#${i}`)}" aria-label="${escapeHtml(L('Ganze Meldung im Ergebnis zeigen', 'Show the full message in the result'))}">${escapeHtml(L('mehr', 'more'))} ↓</button>`
      : '';
    note.innerHTML = `<span class="sch-mark-ico" aria-hidden="true">${red ? '✕' : '!'}</span><span><span class="sch-mark-kind">${escapeHtml(kind === 'warn' ? L('Warnung: ', 'Warning: ') : kind === 'error' ? L('Fehler: ', 'Error: ') : '')}</span>${subs(escapeHtml(mk.short))}${more}</span>`;
    // mehrere Meldungen am selben Feld: untereinander, in der Reihenfolge des Ergebnisses
    let after = host;
    while (after.nextElementSibling && after.nextElementSibling.classList.contains('sch-mark')) after = after.nextElementSibling;
    after.insertAdjacentElement('afterend', note);
    el.setAttribute('aria-describedby', [el.dataset.marked ? el.getAttribute('aria-describedby') : '', note.id].filter(Boolean).join(' '));
    el.dataset.marked = '1';
  });
  if (refocus) {
    const again = [...document.querySelectorAll('.sch-mark-go')].find((b) => b.dataset.for === refocus);
    if (again) again.focus();
  }
}

// ---------- Ein Klick zur passenden Auswahl (fixit.js) ----------
// Je Teil, das nicht passt (Fehler oder über 100 %), an seiner Meldung bzw. unter dem Ergebnis der Zeile ein Knopf
// „Lösung: ‹Name› wählen“ – nur mit einem Teil, das danach nachgewiesen passt (nicht bloss „prüfen“). Gibt es keins
// (oder ist es die feste Rahmenschalung bzw. Schalhaut und Träger), steht dort „Langsamer betonieren: v = … m/h“,
// sofern das Verfahren ein v hat. „Alles passend machen“ (im Ergebnis und im Kopf der Schalungsteile) erscheint nur,
// wenn es etwas ändert, also ein Teil eine Lösung hat; es ändert v nie selbst, bietet den v-Knopf aber in seiner
// Meldung an, wenn keine vollständige Lösung gelingt. Die Rahmenschalung (bzw. Schalhaut und Träger), Geometrie und
// Beton bleiben fest. Jede Wahl ist ein Schritt für ↶; jeder Knopf trägt seine Wahl (ist die Eingabe inzwischen
// anders, ändert er nichts und die Anzeige kommt neu).
// Die Lösungen sucht fixit.js mit einigen Dutzend Rechnungen: kurz nach der Anzeige, in Stücken von höchstens SLICE ms
// (der Browser bleibt bedienbar), gemerkt, solange die Eingabe gleich bleibt; neue Eingabe bricht die Suche ab.
const fixes = { key: '', map: new Map(), slow: new Map(), run: 0, job: Promise.resolve(), fitJob: Promise.resolve(), fitting: false, timer: 0, done: null, barHtml: null, toast: null, toastSeq: 0 };
const fixKey = (m) => `${lang()}|${JSON.stringify(m)}`;
const fixRefs = new WeakMap(); // Knopf → { key, fix }

const SLICE = 30;
const STOP = Symbol('stop');
const pause = () => (globalThis.scheduler && typeof globalThis.scheduler.yield === 'function' ? globalThis.scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0)));
// Generator aus fixit.js in Stücken rechnen; alive() falsch (neue Eingabe, anderer Modus) bricht mit STOP ab. clock
// teilen sich alle Generatoren einer Suche (sonst begänne jeder ein neues Stück, samt der Knöpfe dazwischen)
async function runSteps(gen, alive, clock = { t0: performance.now() }) {
  for (;;) {
    if (performance.now() - clock.t0 > SLICE) {
      await pause();
      if (!alive()) throw STOP;
      clock.t0 = performance.now();
    }
    const r = gen.next();
    if (r.done) return r.value;
  }
}
// wie runSteps, ein Fehler der Suche (Grenzfall) zählt als „keine Lösung“
async function trySteps(gen, alive, clock) {
  try {
    return await runSteps(gen, alive, clock);
  } catch (error) {
    if (error === STOP) throw error;
    console.error(error);
    return null;
  }
}

// laufende Suche abbrechen (ihr Versprechen gilt als erledigt, sonst wartete der Selbsttest ewig)
function stopFixes() {
  fixes.run++;
  clearTimeout(fixes.timer);
  if (fixes.done) fixes.done();
  fixes.done = null;
}

function showFixes(m, ev) {
  const st = fitState(m, ev);
  const key = fixKey(m);
  if (fixes.key !== key) {
    fixes.key = key;
    fixes.map = new Map();
    fixes.slow = new Map();
  }
  // die stehende Meldung von „Alles passend machen“ gilt nur für die Eingabe, zu der sie gehört
  if (fixes.toast && fixes.toast.key !== key) dropFitToast();
  showFitAll(st);
  placeFixes(st);
  stopFixes();
  const open = () => st.slots.some((s) => !fixes.map.has(s.id) || (!fixes.map.get(s.id) && !fixes.slow.has(`slot:${s.id}`))) || st.held.some((h) => !fixes.slow.has(`row:${h.row}`));
  if (!open()) return;
  const run = fixes.run;
  const alive = () => run === fixes.run && fixKey(state.model) === key;
  fixes.job = new Promise((resolve) => {
    fixes.done = resolve;
    fixes.timer = setTimeout(async () => {
      try {
        if (!alive()) throw STOP;
        const clock = { t0: performance.now() };
        const copy = structuredClone(state.model);
        // zuerst die Teile (entscheidet „Alles passend machen“), dann „Langsamer betonieren“
        for (const s of st.slots) {
          if (fixes.map.has(s.id)) continue;
          const fix = await trySteps(fixSlotSteps(copy, s.id, ev), alive, clock);
          if (!alive()) throw STOP;
          fixes.map.set(s.id, fix);
          showFitAll(st);
          placeFixes(st);
        }
        const slowTodo = [...st.slots.filter((s) => !fixes.map.get(s.id)).map((s) => [`slot:${s.id}`, s.id]), ...st.held.map((h) => [`row:${h.row}`, h.row])];
        for (const [slowKey, target] of slowTodo) {
          if (fixes.slow.has(slowKey)) continue;
          const slow = await trySteps(slowerFixSteps(copy, target), alive, clock);
          if (!alive()) throw STOP;
          fixes.slow.set(slowKey, slow);
          placeFixes(st);
        }
        showFitAll(st);
      } catch (error) {
        if (error !== STOP) console.error(error);
      }
      if (fixes.done === resolve) fixes.done = null;
      resolve();
    }, 80);
  });
}

// Knopf an die rote Meldung des Teils, sonst unter das Ergebnis seiner Zeile (Anker, Gurt über 100 % ohne Meldung)
function placeFix(button, paths, row) {
  let host = null;
  for (const path of paths) {
    host = inputBoxes().map((b) => b.querySelector(`.sch-mark.error[data-path="${path}"]`)).find(Boolean);
    if (host) break;
  }
  if (!host && !paths.length && row) host = document.querySelector(`#part-${row} .sch-mark.error`);
  if (host) {
    host.lastElementChild.append(button);
    return;
  }
  const cell = row && document.querySelector(`#part-${row} [data-result]`);
  if (!cell) return;
  const wrap = document.createElement('span');
  wrap.className = 'sch-fix-row';
  wrap.append(button);
  cell.append(wrap);
}

function fixButton(data, value, text, label, fix) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = data === 'slow' ? 'sch-fix sch-slow' : 'sch-fix';
  button.dataset[data] = value;
  button.textContent = text;
  button.setAttribute('aria-label', label);
  fixRefs.set(button, { key: fixes.key, fix });
  return button;
}

function placeFixes(st) {
  const active = document.activeElement;
  const refocus = active && active.classList && active.classList.contains('sch-fix') ? (active.dataset.slow ? `[data-slow="${active.dataset.slow}"]` : `[data-fix="${active.dataset.fix}"]`) : null;
  for (const box of inputBoxes()) for (const el of box.querySelectorAll('.sch-fix, .sch-fix-row')) el.remove();
  for (const s of st.slots || []) {
    const fix = fixes.map.get(s.id);
    const slow = !fix && fixes.slow.get(`slot:${s.id}`);
    if (fix) placeFix(fixButton('fix', s.id, L(`Lösung: ${fix.name} wählen`, `Fix: use ${fix.name}`), L(`${s.title}: ${fix.name} wählen`, `${s.title}: use ${fix.name}`), fix), s.paths, s.row);
    else if (slow) placeFix(fixButton('slow', `slot:${s.id}`, slow.label, `${s.title}: ${slow.label}`, slow), s.paths, s.row);
  }
  for (const h of st.held || []) {
    const slow = fixes.slow.get(`row:${h.row}`);
    if (slow) placeFix(fixButton('slow', `row:${h.row}`, slow.label, `${h.title}: ${slow.label}`, slow), [], h.row);
  }
  if (refocus) {
    const again = document.querySelector(`.sch-fix${refocus}`);
    if (again) again.focus();
  }
}

// „Alles passend machen“ ändert genau dann etwas, wenn ein Teil eine Lösung hat: true, false oder null (Suche läuft)
function fitAllHelps(st) {
  if (!st || !st.needed) return false;
  if (st.slots.some((s) => fixes.map.get(s.id))) return true;
  return st.slots.every((s) => fixes.map.has(s.id)) ? false : null;
}

// „Alles passend machen“ im Ergebnis und im Kopf der Schalungsteile; während der Suche bleibt es, wie es war (sonst
// spränge das Ergebnis bei jedem Tastendruck)
function showFitAll(st) {
  const bar = $('fitAllBar');
  const helps = fitAllHelps(st);
  const need = helps === null ? !bar.hidden : helps;
  const names = need ? [...st.slots.map((s) => s.title), ...st.held.map((h) => L(`${h.title} (bleibt fest)`, `${h.title} (stays fixed)`))] : [];
  const label = L('Alles passend machen', 'Make everything fit');
  bar.hidden = !need;
  const html = need ? `<button type="button" class="sch-fitall-btn" data-fitall aria-describedby="fitAllNote">${escapeHtml(label)}</button><span class="sch-fitall-note" id="fitAllNote">${escapeHtml(L(`Passt nicht: ${names.join(', ')}`, `Not fitting: ${names.join(', ')}`))}</span>` : '';
  // nur bei neuem Inhalt neu bauen (sonst verlöre der Knopf bei jeder Rechnung den Fokus)
  if (fixes.barHtml !== html) {
    fixes.barHtml = html;
    bar.innerHTML = html;
  }
  const head = $('parts').querySelector('.sch-parts-head');
  const old = head && head.querySelector('.sch-fitall-btn');
  if (old && !need) old.remove();
  if (head && need && !old) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sch-fitall-btn sch-fitall-head';
    b.dataset.fitall = '';
    b.textContent = label;
    b.setAttribute('aria-describedby', 'fitAllNote');
    head.insertBefore(b, head.querySelector('.sch-parts-form'));
  }
}

// neue Eingabe aus fixit.js übernehmen: ein Schritt für ↶; ungültige Feldtexte der geänderten Felder fallen weg, die
// der übrigen Felder bleiben (structuredClone behält ihr NaN, JSON machte daraus null)
function adoptModel(next, changes) {
  const before = state.model;
  state.model = structuredClone(next); // eigene Kopie (die gemerkte Lösung bleibt unberührt)
  for (const path of Object.keys(state.raw)) if (!Object.is(getPath(before, path), getPath(state.model, path))) delete state.raw[path];
  renderInputs();
  update();
  commit();
  const fields = changes.flatMap((c) => c.paths || []).map(findField).filter(Boolean);
  flash(fields.map((el) => el.closest('label') || el));
  return fields;
}

// stehende Meldung von „Alles passend machen“ schliessen; ist sie gerade von einer kurzen Meldung verdeckt, sobald sie
// wieder erscheint (flash.js zeigt sie danach wieder an)
function dropFitToast() {
  const t = fixes.toast;
  fixes.toast = null;
  const el = document.getElementById('toast');
  if (!t || !el) return;
  const close = () => {
    if (fixes.toastSeq !== t.seq) return true; // inzwischen eine neue
    if (el.hidden || el.dataset.sticky !== '1' || !el.textContent.startsWith(t.message)) return false;
    const button = el.querySelector('.toast-close');
    if (button) button.click();
    return true;
  };
  if (close()) return;
  const watch = new MutationObserver(() => { if (close()) watch.disconnect(); });
  watch.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden', 'data-sticky'] });
  setTimeout(() => watch.disconnect(), 30000);
}

// „Rückgängig“ im Toast nimmt genau die Änderung des Knopfs zurück: nur, solange nichts anderes dazukam (Opus-Prüfung
// 26.12.2026, U10: getippt in den 6 bzw. 9 s, nahm das allgemeine undo() das Tippen zurück statt der Änderung)
function undoOf(after) {
  return () => {
    flushCommit();
    if (state.last === after) undo();
    else toast(L('Inzwischen weiter geändert – mit ↶ Schritt für Schritt zurück.', 'Changed again since – use ↶ to step back.'), { duration: 4000 });
  };
}

function adoptFix(fix) {
  dropFitToast();
  const fields = adoptModel(fix.model, fix.changes);
  if (fields[0]) fields[0].focus({ preventScroll: true });
  const what = fix.changes.map((c) => `${c.title} → ${c.to}`).join('; ') || `${fix.title} → ${fix.name}`;
  toast(L(`Geändert: ${what}.`, `Changed: ${what}.`), { duration: 6000, action: { label: L('Rückgängig', 'Undo'), run: undoOf(state.last) } });
}

// Klick auf „Lösung“ bzw. „Langsamer betonieren“: die Wahl, die der Knopf trägt – nur zur Eingabe, für die sie
// gesucht wurde (innert 120 ms nach dem Tippen ist die Anzeige noch alt); sonst nichts ändern, neu anzeigen
function applyRef(ref) {
  if (!ref || !ref.fix || ref.key !== fixKey(state.model)) {
    update();
    return;
  }
  flushCommit();
  adoptFix(ref.fix);
}

// „Alles passend machen“: in Stücken gerechnet; ändert sich die Eingabe inzwischen, ändert es nichts
function doFitAll(origin) {
  if (fixes.fitting) return fixes.fitJob;
  flushCommit();
  dropFitToast();
  const key = fixKey(state.model);
  const alive = () => fixKey(state.model) === key;
  const start = structuredClone(state.model);
  const buttons = () => [...document.querySelectorAll('[data-fitall]')];
  fixes.fitting = true;
  for (const b of buttons()) b.setAttribute('aria-busy', 'true');
  fixes.fitJob = (async () => {
    let res;
    let slow = null;
    try {
      const clock = { t0: performance.now() };
      res = await runSteps(fitAllSteps(start), alive, clock);
      // keine vollständige Lösung: der v-Knopf in der Meldung gilt für das Ergebnis (das gleich übernommen wird)
      if (!res.ok) slow = await trySteps(slowerFixSteps(res.model), alive, clock);
    } catch (error) {
      if (error !== STOP) console.error(error);
      return null;
    } finally {
      fixes.fitting = false;
      for (const b of buttons()) b.removeAttribute('aria-busy');
    }
    if (!alive()) return null;
    let fields = [];
    if (res.changes.length) fields = adoptModel(res.model, res.changes);
    // Knopf weg (alles passt): Fokus auf das erste geänderte Feld, sonst bleibt er am Knopf
    if (origin && !document.body.contains(origin)) {
      const again = document.querySelector(origin.classList.contains('sch-fitall-head') ? '.sch-fitall-head' : '#fitAllBar .sch-fitall-btn');
      if (again && again.offsetParent) again.focus();
      else if (fields[0]) fields[0].focus({ preventScroll: true });
    }
    if (res.ok) {
      toast(res.message, { duration: 9000, action: res.changes.length ? { label: L('Rückgängig', 'Undo'), run: undoOf(state.last) } : undefined });
      return res;
    }
    // keine vollständige Lösung: Meldung bleibt stehen (bis zur nächsten Rechnung); v ändert nur der eigene Knopf darin
    const ref = { key: fixKey(state.model), fix: slow };
    fixes.toastSeq++;
    fixes.toast = { key: ref.key, message: res.message, seq: fixes.toastSeq };
    const back = res.changes.length ? { label: L('Rückgängig', 'Undo'), run: (() => { const run = undoOf(state.last); return () => { fixes.toast = null; run(); }; })() } : undefined;
    toast(res.message, { duration: 0, action: slow ? { label: slow.label, run: () => { fixes.toast = null; applyRef(ref); } } : back });
    return res;
  })();
  return fixes.fitJob;
}

// für den Selbsttest: warten, bis Suche und „Alles passend machen“ fertig sind (auch die Suche danach)
async function fixesSettled() {
  for (;;) {
    const { job, fitJob } = fixes;
    await Promise.all([job, fitJob]);
    if (job === fixes.job && fitJob === fixes.fitJob) return;
  }
}

function showOutput() {
  const m = state.model;
  const all = computeAll(m);
  const issues = $('inputIssues');
  issues.innerHTML = all.issues.map((x) => `<li class="error"><button type="button" data-path="${escapeHtml(x.path)}">${subs(escapeHtml(withReason(x)))}</button></li>`).join('');
  for (const box of inputBoxes()) {
    for (const el of box.querySelectorAll('[data-path]')) {
      const bad = all.issues.some((x) => x.path === el.dataset.path) || state.raw[el.dataset.path] !== undefined;
      if (bad) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    }
  }
  // ungültiger Wert in zugeklappten „Weiteren Werten“: aufklappen, damit man ihn sieht
  for (const el of $('parts').querySelectorAll('details[data-more] [aria-invalid="true"]')) el.closest('details').open = true;
  const stale = all.issues.length > 0;
  for (const id of ['figure', 'figureMore', 'summary', 'solution']) $(id).classList.toggle('is-stale', stale);
  const res = partsResults(m, all);
  for (const el of $('parts').querySelectorAll('[data-result]')) el.innerHTML = stale ? '<span class="sch-part-sub">–</span>' : res[el.dataset.result] || '';
  if (stale) {
    $('messages').innerHTML = '';
    const fm = fieldMarks(m, all);
    applyMarks(fm);
    showFixes(m, { all, issues: all.issues, msgs: [], ...fm });
    return;
  }
  state.fw = all.fw || null;
  const cap = (text, svg, unit = true) => `<figure class="sch-fig"><figcaption>${subs(escapeHtml(text))}${unit ? ` · ${dimM}` : ''}</figcaption>${svg}</figure>`;
  // TA-12: Masse der Skizzen in m (Querschnitte in mm und der Grundriss der Platte sagen es selbst)
  const dimM = escapeHtml(L('Masse in m', 'dimensions in m'));
  // Schnitt oben, rechts daneben Querkraft und Moment (gleicher Höhenmassstab, schmal untereinander); darunter die
  // Schalungsteile (#parts), dann Ansicht bzw. Grundriss und Querschnitte
  $('figure').innerHTML = all.trench && all.trench.box
    ? `<figure class="sch-fig"><figcaption>${subs(escapeHtml(L('Schnitt quer zum Graben – Verbaubox, Erddruck nach Lehmann und R_k der Platten', 'Section across the trench – trench box, earth pressure after Lehmann and R_k of the plates')))} · ${dimM}</figcaption>${figRow([trenchBoxFigure(m, all.trench)])}</figure>`
    : all.trench
    ? `<figure class="sch-fig"><figcaption>${escapeHtml(all.trench.pit ? L('Schnitt durch die Baugrube – Schrägsteifen, Fundament, Erddruck nach Lehmann und Lagerkräfte', 'Section through the pit – rakers, footing, earth pressure after Lehmann and reactions') : L('Schnitt quer zum Graben – Erddruck nach Lehmann und Lagerkräfte', 'Section across the trench – earth pressure after Lehmann and reactions'))} · ${escapeHtml(all.trench.soldier ? L('Rühlwandträger – Querkraft und Moment je Träger', 'Soldier pile – shear and moment per pile') : L(`${sheetWord(m.trench).de} – Querkraft und Moment je m Wand`, `${sheetWord(m.trench).en.replace(/^./, (c) => c.toUpperCase())} – shear and moment per m of wall`))} · ${dimM}</figcaption>${figRow([trenchSectionFigure(m, all.trench), trenchWallFigure(m, all.trench)])}</figure>`
    : all.buoy
    // in <figure> mit Unterschrift wie die übrigen Skizzen (Opus-Prüfung 26.12., C11); ohne Masse, darum ohne „Masse in m“
    ? `<figure class="sch-fig"><figcaption>${escapeHtml(L('Querschnitt – Auftrieb und Eigengewicht der Teile (Teile im gleichen Massstab)', 'Cross-section – uplift and self-weight of the parts (parts to the same scale)'))}</figcaption>${buoyancyFigure(m, all.buoy)}</figure>`
    : `<figure class="sch-fig"><figcaption>${escapeHtml(L('Schnitt – Druckbild und Lagerkräfte je m', 'Section – pressure diagram and reactions per m'))} · ${escapeHtml(beamCaption(m, all.fw))} · ${dimM}</figcaption>${figRow([pressureFigure(m, all.fw), beamFigure(m, all.fw)])}</figure>`;
  const front = all.trench && !all.trench.box ? trenchFrontFigure(m, all.trench) : '';
  $('figureMore').innerHTML = all.trench && all.trench.box
    ? cap(L('Ansicht einer Platte von innen – Stützen, Streben und Rohrdurchlass', 'Elevation of a plate from inside – posts, struts and pipe clearance'), trenchBoxFrontFigure(m, all.trench))
    : all.trench
    ? (front ? cap(all.trench.pit ? L('Ansicht der Baugrubenwand – Verbau, Longarinen und Steifenköpfe', 'Elevation of the pit wall – sheeting, walers and raker heads') : L('Ansicht der Grabenwand – Verbau, Longarinen und Spriesse', 'Elevation of the trench wall – sheeting, walers and struts'), front) : '')
      + cap(all.trench.pit ? L(`Longarine der Lage ${all.trench.waler.gov.name} im Grundriss – Last, Steifen, Querkraft und Moment`, `Waler of level ${all.trench.waler.gov.name} in plan – load, rakers, shear and moment`) : L(`Longarine der Lage ${all.trench.waler.gov.name} im Grundriss – Last, Spriesse, Querkraft und Moment`, `Waler of level ${all.trench.waler.gov.name} in plan – load, struts, shear and moment`), trenchWalerFigure(m, all.trench))
    : all.buoy
    ? ''
    : cap(m.pressure.plan.kind === 'column' ? L('Grundriss auf Höhe eines Gurts – Gurte als Rahmen, Anker aussen an den Ecken', 'Plan at waler level – walers as a frame, ties outside at the corners') : all.fw.panel ? (all.fw.brace ? L('Ansicht von aussen – Rahmenelemente, Riegel und Stützböcke', 'Elevation from outside – panels, walers and brace frames') : L('Ansicht von aussen – Rahmenelemente und Ankerstellen', 'Elevation from outside – panels and tie positions')) : m.system.kind === 'single' ? L('Ansicht von aussen – Gurte und Stützböcke', 'Elevation from outside – walers and brace frames') : L('Ansicht von aussen – Gurte und Ankerstellen', 'Elevation from outside – walers and tie positions'), frontFigure(m, all.fw))
      + (all.fw.brace ? cap(L('Grundriss der Bodenplatte – Stützböcke und Anker in der Platte, Masse in m', 'Plan of the base slab – brace frames and anchors in the slab, dimensions in m'), slabPlanFigure(m, all.fw), false) : '')
      + (all.fw.members ? cap(L('Querschnitte Träger und Gurt – Masse in mm aus den Datenblättern', 'Cross-sections of beam and waler – dimensions in mm from the data sheets'), memberSectionFigure(m, all.fw), false) : '');
  const msgs = messages(m, all);
  $('summary').innerHTML = summaryHtml(m, all, msgs);
  $('messages').innerHTML = msgs.map((x) => `<li class="${x.kind === 'warn' ? 'warn' : 'note'}">${x.path ? `<button type="button" data-path="${escapeHtml(x.path)}">` : '<span class="msg">'}${subs(escapeHtml(x.text))}${x.path ? '</button>' : '</span>'}</li>`).join('');
  const fm = fieldMarks(m, all, msgs);
  applyMarks(fm);
  showFixes(m, { all, issues: all.issues, msgs, ...fm });
  const explain = document.documentElement.dataset.solMode === 'explain';
  const raw = all.trench ? trenchSolution(m, all.trench, { explain }) : all.buoy ? buoyancySolution(m, all.buoy, { explain }) : pressureSolution(m, all.fw, { explain });
  // Stufe „Erklärt“: Box „Begriffe“ je Schritt (terms.js), dazu die Erklärung beim Überfahren der Formelzeichen
  const terms = termsFor(m.mode);
  syncTermTips(terms);
  const solution = explain ? withTerms(raw, terms) : raw;
  const box2 = $('solution');
  box2.innerHTML = solution;
  enhanceSteps(box2, { explain });
}

// Erklärung beim Überfahren und Antippen der Formelzeichen (shared/term-tips.js): Liste des Modus (Schalungsdruck,
// Auftrieb, Graben); neu eingerichtet nur, wenn der Modus wechselt
let termList = null;
function syncTermTips(list) {
  if (list === termList) return;
  termList = list;
  initTermTips({ terms: list });
}

// Skizzen nebeneinander mit gleicher Höhe: jede so breit, wie ihr Bild im gleichen Massstab ist (flex-grow = Breite
// der viewBox, gleiche Höhe); unter drei Vierteln der Grösse brechen sie um und stehen untereinander
function figRow(svgs) {
  const cells = svgs.filter(Boolean).map((svg) => {
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    const w = vb ? Number(vb[1]) : 600;
    const h = vb ? Number(vb[2]) : 400;
    return `<div class="sch-fig-cell" style="flex: ${w} 1 0px; min-width: ${Math.round(0.75 * w)}px; max-width: ${Math.round((w * 560) / h)}px">${svg}</div>`;
  });
  return `<div class="sch-fig-row">${cells.join('')}</div>`;
}

// Überschrift der Skizze mit Querkraft, Moment und Biegelinie
function beamCaption(m, fw) {
  const perM = m.pressure.plan.kind === 'column' ? L('je m Seitenbreite', 'per m of side width') : L('je m Wandlänge', 'per m of wall length');
  if (fw.panel) return L(`Rahmenelement: Querkraft und Moment ${perM}, gelagert an den Ankerlagen`, `Panel: shear and moment ${perM}, supported at the tie levels`);
  const w = fw.members && fw.members.beam.ok ? L(', Biegelinie eines Trägers', ', deflection of one beam') : '';
  return L(`Senkrechter Träger: Querkraft und Moment ${perM}${w}`, `Vertical beam: shear and moment ${perM}${w}`);
}

function renderAll() {
  renderInputs();
  update();
  renderExampleSelect();
}

// ---------- Beispiele, Datei, Druck ----------

function renderExampleSelect() {
  const sel = $('exampleSelect');
  const en = lang() === 'en';
  sel.innerHTML = `<option value="">${escapeHtml(L('– eigene Eingabe –', '– own input –'))}</option>`
    + EXAMPLES.map((e) => `<option value="${e.id}"${e.id === state.exampleId ? ' selected' : ''}>${escapeHtml(en ? e.titleEn : e.title)}</option>`).join('');
}

function loadExample(id) {
  const ex = exampleById(id);
  if (!ex) return;
  flushCommit();
  const name = state.model.name;
  state.model = exampleModel(ex, lang() === 'en');
  state.model.name = name; // der eigene Name für den Ausdruck bleibt
  state.exampleId = id;
  state.raw = {};
  renderAll();
  commit();
}

// Neu: Vorgabewerte der gewählten Berechnung (Schalungsdruck, Auftrieb oder Graben bleibt gewählt, der eigene Name
// für den Ausdruck auch)
function newModel() {
  flushCommit();
  const { mode, name } = state.model;
  state.model = defaultModel();
  Object.assign(state.model, { mode, name });
  state.exampleId = '';
  state.raw = {};
  renderAll();
  commit();
  toast(L('Neu begonnen – ↶ holt den bisherigen Stand zurück.', 'Started anew – ↶ brings the previous state back.'));
}

function saveFile() {
  const blob = new Blob([toFile(state.model, state.raw)], { type: 'application/json' });
  const name = (state.model.title || 'schaler').replace(/[^\w\-äöüÄÖÜ ]+/g, '').trim().replace(/\s+/g, '-') || 'schaler';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

// Link kopieren: nur in die Zwischenablage, nicht in die Adresszeile – sonst lädt F5 später diesen Stand und
// überschreibt die inzwischen weitergeführte Arbeit
async function copyShareLink() {
  const url = `${location.origin}${location.pathname}#m=${toLink(state.model, state.raw)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast(L('Link kopiert – er enthält die ganze Eingabe.', 'Link copied – it contains all inputs.'));
  } catch {
    window.prompt(L('Link zum Kopieren:', 'Link to copy:'), url);
  }
}

// Eingabe aus einem Link (#m=) lesen und den Link gleich aus der Adresse nehmen (sonst lädt F5 ihn wieder)
function linkedModel() {
  const hash = location.hash.replace(/^#/, '');
  if (!hash.startsWith('m=')) return null;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    return readLink(hash.slice(2));
  } catch {
    toast(L('Der Link enthält keine gültige Eingabe.', 'The link does not contain valid inputs.'));
    return null;
  }
}

const LINK_OPENED = () => L('Link geöffnet – ↶ holt deinen bisherigen Stand zurück.', 'Link opened – ↶ brings your previous state back.');

function openFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    flushCommit();
    try {
      const read = readFile(String(reader.result));
      state.model = read.model;
      state.exampleId = '';
      state.raw = read.raw;
      renderAll();
      commit();
      toast(L(`Geöffnet: ${file.name}`, `Opened: ${file.name}`));
    } catch (error) {
      toast(error instanceof SyntaxError
        ? L('Datei lässt sich nicht öffnen: keine Schaler-Datei (.json) oder beschädigt. Eine mit „Speichern“ erstellte Datei wählen.', 'Cannot open the file: not a Schaler file (.json) or damaged. Choose a file created with “Save”.')
        : L(`Datei lässt sich nicht öffnen: ${error.message}`, `Cannot open the file: ${error.message}`));
    }
  };
  reader.readAsText(file);
}

// Kopf des Ausdrucks: Titel, Name, Datum (auch bei Strg+P über beforeprint)
function fillPrintHeader() {
  $('printTitle').textContent = state.model.title || (state.model.mode === 'trench' ? L('Grabenverbau', 'Trench shoring') : state.model.mode === 'buoyancy' ? L('Auftrieb', 'Uplift') : L('Schalungsdruck', 'Formwork pressure'));
  $('printName').textContent = state.model.name || '';
  $('printName').classList.toggle('blank', !state.model.name);
  $('printDate').textContent = new Date().toLocaleDateString(lang() === 'en' ? 'en-GB' : 'de-CH');
}

function printPage() {
  fillPrintHeader();
  window.print();
}

function applyLocalization() {
  applyTexts(document, UI_TEXTS);
  document.title = L('Schaler – Schalungsdruck mit Lösungsweg', 'Schaler – formwork pressure with worked solution');
  // Beschreibung der Seite in der gewählten Sprache (TA-14; deutsch wie index.html und Manifest)
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.content = L('Frischbetondruck nach DIN 18218 oder Ertingshausen/Specht, hydrostatischer Druck, Lagerkräfte an den Gurten, Ankerabstand, Stützbock, Bauteilnachweise und Auftrieb, dazu Grabenverbau und Baugrube – mit Lösungsweg Schritt für Schritt.', 'Fresh concrete pressure to DIN 18218 or Ertingshausen/Specht, hydrostatic pressure, waler reactions, tie spacing, brace frames, member checks and uplift, plus trench shoring and excavation support – with a step-by-step worked solution.');
  $('sources').innerHTML = sourcesHtml();
  refreshWideTexts();
  relabelPrefs();
  if (state.exampleId) {
    const ex = exampleById(state.exampleId);
    if (ex && [ex.title, ex.titleEn].includes(state.model.title)) state.model.title = lang() === 'en' ? ex.titleEn : ex.title;
    // Teile im Auftrieb: Name aus dem Beispiel in der neuen Sprache, solange nicht von Hand geändert
    const exItems = ex && ex.model.buoyancy && ex.model.buoyancy.items;
    const items = state.model.buoyancy && state.model.buoyancy.items;
    if (exItems && items) items.forEach((it, i) => {
      const src = exItems[i];
      if (src && src.nameEn && [src.name, src.nameEn].includes(it.name)) it.name = lang() === 'en' ? src.nameEn : src.name;
    });
  }
  renderAll();
}

// ---------- Stil der Skizze (js/sketch-style.js) ----------
// Einstellung im Browser, nicht im Modell: gilt für jede Aufgabe, Beispiel und Datei. Menü schliesst nach der Wahl.
function initStyleMenu() {
  const menu = $('styleMenu');
  if (!menu) return;
  loadSketchStyle();
  const sync = () => { for (const r of menu.querySelectorAll('input[name="sketchStyle"]')) r.checked = r.value === sketchStyle(); };
  sync();
  menu.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('input[name="sketchStyle"]') || !input.checked || !SKETCH_STYLES.includes(input.value)) return;
    setSketchStyle(input.value);
    update();
  });
  menu.addEventListener('click', (event) => {
    if (event.target.closest('.view-menu-panel label')) setTimeout(() => { menu.open = false; }, 0);
  });
  document.addEventListener('click', (event) => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
}

// ---------- Start ----------

function start() {
  const saved = restore();
  if (saved) {
    state.model = saved.model;
    state.exampleId = saved.exampleId;
    state.raw = saved.raw;
  } else {
    state.model = exampleModel(EXAMPLES[0], lang() === 'en');
    state.exampleId = EXAMPLES[0].id;
  }
  state.last = snapshot();
  // Link in einem neuen Tab: der bisher gespeicherte Stand bleibt über ↶ erreichbar
  const linked = linkedModel();
  if (linked) {
    state.undo.push(state.last);
    state.model = linked.model;
    state.exampleId = '';
    state.raw = linked.raw;
    state.last = snapshot();
    store();
  }

  onLanguageChange(() => applyLocalization());
  initHeader();
  initModeSwitch($('solMode'), () => update(), 'overview', { title: (id) => (id === 'explain' ? L('Alles offen, mit Hinweisen und „Warum?“ bei einzelnen Schritten', 'Everything expanded, with hints and “Why?” at selected steps') : null) });
  // Schrift-Zoom: CSS zoom auf <html>; die Höhe der Eingabespalte rechnet shared/app.css mit --ui-zoom zurück. Der
  // Zuhörer läuft erst bei einer Änderung, nicht schon beim Einrichten (shared L-14): kein doppelter Aufbau beim Start
  initZoom($('zoomControl'), () => update());
  initJumpBar();
  initLangSwitch($('langControl'), { onChange: (code) => setLanguage(code, { store: false }) });
  initTheme($('themeButton'));
  // Breitbild: Skizzen sind SVG mit viewBox und passen sich der Spalte ohne Neuzeichnen an
  initWide({ onLayout: () => {}, toast });
  initStyleMenu();

  for (const box of inputBoxes()) {
    box.addEventListener('input', onFieldInput);
    box.addEventListener('change', onFieldChange);
    box.addEventListener('click', onCardClick);
  }
  const chooseMode = (mode) => {
    if (mode === state.model.mode) return;
    flushCommit();
    state.model.mode = mode;
    // das Beispiel gilt nicht mehr: Auswahl leer, sein Titel (DE oder EN) weg, ein eigener Titel bleibt (Opus-Prüfung 26.12., C7)
    state.exampleId = leaveExample(state.model, state.exampleId);
    renderAll();
    commit();
  };
  $('modeSwitch').addEventListener('click', (event) => {
    const b = event.target.closest('[data-mode]');
    if (b) chooseMode(b.dataset.mode);
  });
  // Tastatur wie bei der Stufe des Lösungswegs (shared/ui-prefs.js initModeSwitch): Pfeile, Pos1 und Ende wählen
  $('modeSwitch').addEventListener('keydown', (event) => {
    const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Home: 'first', End: 'last' };
    const b = event.target.closest('[data-mode]');
    if (!b || !(event.key in keys) || event.altKey || event.ctrlKey || event.metaKey) return;
    const list = [...$('modeSwitch').querySelectorAll('[data-mode]')];
    const step = keys[event.key];
    const at = list.indexOf(b);
    const next = list[step === 'first' ? 0 : step === 'last' ? list.length - 1 : (at + step + list.length) % list.length];
    event.preventDefault();
    chooseMode(next.dataset.mode);
    next.focus();
  });
  $('titleInput').addEventListener('input', (event) => { state.model.title = event.target.value; commitSoon(); });
  $('nameInput').addEventListener('input', (event) => { state.model.name = event.target.value; commitSoon(); });
  const jumpToField = (event) => {
    const b = event.target.closest('[data-path]');
    if (!b) return;
    const el = findField(b.dataset.path);
    if (!el) return;
    const more = el.closest('details');
    if (more) more.open = true;
    el.focus();
  };
  // „mehr ↓“ an der Eingabe: zur ganzen Meldung im Ergebnis
  const jumpToMessage = (event) => {
    const b = event.target.closest('.sch-mark-go');
    if (!b) return;
    const li = $(b.dataset.list).children[Number(b.dataset.index)];
    if (!li) return;
    li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const target = li.querySelector('button');
    if (target) target.focus({ preventScroll: true });
    li.classList.add('sch-flash');
    setTimeout(() => li.classList.remove('sch-flash'), 1800);
  };
  for (const box of inputBoxes()) box.addEventListener('click', jumpToMessage);
  const onFixClick = (event) => {
    const fix = event.target.closest('.sch-fix');
    if (fix) { applyRef(fixRefs.get(fix)); return; }
    const all = event.target.closest('[data-fitall]');
    if (all) doFitAll(all);
  };
  for (const box of inputBoxes()) box.addEventListener('click', onFixClick);
  $('fitAllBar').addEventListener('click', onFixClick);
  $('inputIssues').addEventListener('click', jumpToField);
  $('messages').addEventListener('click', jumpToField);
  $('exampleSelect').addEventListener('change', (event) => {
    if (event.target.value) loadExample(event.target.value);
    else {
      state.exampleId = '';
      commit();
    }
  });
  $('newButton').addEventListener('click', newModel);
  $('undoButton').addEventListener('click', undo);
  $('redoButton').addEventListener('click', redo);
  $('shareButton').addEventListener('click', copyShareLink);
  $('saveButton').addEventListener('click', saveFile);
  $('openButton').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) openFile(file);
    event.target.value = '';
  });
  $('printButton').addEventListener('click', printPage);
  document.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    const inText = event.target && event.target.tagName === 'INPUT' && event.target.type === 'text';
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      saveFile();
    } else if (!inText && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      undo();
    } else if (!inText && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault();
      redo();
    }
  });
  // Druck: Muster der Skizzen als Linien (im PDF sonst Pixelbilder mit 96 dpi), danach wieder das Muster
  let unHatch = null;
  window.addEventListener('beforeprint', () => {
    fillPrintHeader();
    if (unHatch) unHatch();
    unHatch = expandHatches(document.querySelector('main') || document.body);
  });
  window.addEventListener('afterprint', () => {
    if (unHatch) unHatch();
    unHatch = null;
  });

  // Link im offenen Tab (Adresszeile, Lesezeichen): wie Öffnen einer Datei, ↶ holt den Stand davor zurück
  // linkedModel() gibt { model, raw } (RB4): ungültige Eingaben des Links bleiben als Text stehen (Ä-1, Prüfrunde 22.12.:
  // hier stand noch state.model = linkedModel(), die Rechnung stürzte ab und der Speicher verlor den Stand)
  window.addEventListener('hashchange', () => {
    const linked = linkedModel();
    if (!linked) return;
    flushCommit();
    state.model = linked.model;
    state.exampleId = '';
    state.raw = linked.raw || {};
    renderAll();
    commit();
    toast(LINK_OPENED());
  });

  applyLocalization();
  updateHistoryButtons();
  if (linked) toast(LINK_OPENED(), 5000);
  document.documentElement.classList.remove('i18n-wait');
  initServiceWorker();
  // für den Selbsttest der Oberfläche
  window.schaler = { state, update, loadExample, renderAll, fixesDone: fixesSettled };
}

// KaTeX wird mit defer geladen: Module laufen danach, katex steht also bereit
start();
