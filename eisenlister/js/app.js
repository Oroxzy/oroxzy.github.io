// Eisenlister Web – Oberfläche.
//
// Zustand: Modell (Projekt → Liste → Positionen), Entwurf der Position im Editor, bearbeitete Position (editingId)
// und das Profil. Jede Änderung ergibt einen Schnappschuss für Rückgängig/Wiederholen und wird im Browser
// gesichert (IndexedDB). Die Datei .eisenliste ist die sichere Ablage.
import { initZoom, initJumpBar } from '../shared/ui-prefs.js';
import { parseNumber, escapeHtml, fixed } from '../shared/format.js';
import { flash } from '../shared/flash.js';
import { createModel, createListe, sanitizeModel, sanitizeListe, sanitizePosition, sanitizeZubehoer, newId, newProjectId, nextPos, renumber, nextListeNr, ZUBEHOER_ARTEN, LIMITS, MAX_LISTEN } from './model.js';
import { DIAMETERS, SORTEN, positionFigures, checkPosition, summarize, accessoryFigures, cleanLegs, minLegFor, legMinDetail, minLegSource, rollText, rollLabel, rollDiameter, sanitizeRoll, legRoll, isCustomRoll, ROLL_MM } from './rebar-core.js';
import { TEMPLATES, FREE_ID, templateById, defaultParams, toSchenkel, matchTemplate, carryRolls } from './shapes.js';
import { editorSvg, compactSvg, cmText, formText, envelopeSvg, LISTE_MINI } from './sketch.js';
import { HistoryStack } from './history.js';
import { kvGet, kvSet, kvList, kvSetMany, kvUpdate, saveProject, storageOk, storageLost, requestPersist, prefGet, prefSet, sessionGet, sessionSet } from './storage.js';
import { modelHasContent, projectTitle, indexEntry, makeRecord, copyModel, recordSaved, loadIndex, migrate, trashProject, getAnsicht, draftKey, pKey, iKey, dKey, draftPending } from './library.js';
import { parseFile, serializeModel, serializeProfile, sanitizeProfile, createProfile, fileBaseName, EXT_LIST, EXT_PROFILE, KETTE_MAX, TEMPLATES_MAX, profilFelder, profilZusammen, profilUebernehmen } from './files.js';
import { initSketchDrag, applyLegLength, applyBendAngle } from './editor.js';
// statisch: Strg+P (beforeprint) muss die Druckansicht sofort zeichnen können, nicht erst nach dem Laden
import { renderPrint, kopfVorschau, seitenPlan } from './print.js';
import { sanitizeKopf, kopfGewaehlt, kontaktZeilen, fussZeile, KONTAKT_ZEILEN, KONTAKT_ZEILE_MAX, FUSS_ZEICHEN } from './kopf.js';
import { revisionState, revisionSummary, createRevision, nextRevIndex, revMarkSvg, REV_MARK_PX, contentStamp, changedSinceIssue } from './revision.js';
import { parseTermin, terminBezug, terminText, terminLang, terminVorbei, datumKurz, heuteIso } from './termin.js';
import { evalExpr, isExpression, stkCheck, stkFieldText, spacingFromFields, legLengthCheck, accessoryHeight, angleCheck, applyFormText, parseQuickLine, positionsToTsv, tsvToPositions, formTextFull, rohText, rohSetzen, rohWeg, rohAktiv } from './inputs.js';
import { exampleModel } from './example.js';
import { sshvFigure, figureText, checkWithFigure, SSHV_SOURCE, weightByBg } from './figure.js';
import { summarizeMatten, checkMatte } from './matten.js';
import { betonM3, betonAusserhalb, listeGehalt, projektGehalt, gehaltHtml, gehaltHinweis, kgm3Text } from './gehalt.js';
import { createMattenUi } from './matten-ui.js';
import { createStartUi } from './start.js';
import { shareLink, decodeShare, isShareHash } from './share.js';
import { scanFolder, markConflictCopies, readLock, writeLock, removeLock, lockActive, resolvePath, LOCK_RENEW_MS } from './folder.js';
import { mergeProject, withoutKept, standHash, shiftBasis, basisZurueck, neueKopien } from './merge.js';
import { paletteIcon, freeFormIcon, STAR_SVG } from './palette-icons.js';

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;
const clone = (x) => JSON.parse(JSON.stringify(x));

const state = {
  model: createModel(),
  draft: null,
  editingId: null,
  profile: createProfile(),
  library: [], // Indexeinträge aller Projekte im Browser (library.js), für die Übersicht «Projekte»
  saved: null, // Modell (JSON) beim letzten Speichern/Öffnen als Datei
  basis: null, // Modell (JSON) beim Öffnen aus der Datei bzw. letzten Speichern dorthin (Zusammenführen)
  anker: null, // Fingerabdruck des Dateistands, von dem basis stammt (meta.kette: baut die Datei darauf auf?)
  mergeGen: 0, // Anzahl Zusammenführungen im jetzigen Verlaufsschritt (steht im Schnappschuss, siehe mergeLog)
  geaendert: 0, // letzte Änderung am Modell (ms) – Tippen im Editor zählt nicht
  geoeffnet: 0, // wann dieser Tab das Projekt geöffnet hat
  quelle: 'browser', // browser | datei | ordner
  view: null, // Abbildung der Skizze (für das Ziehen)
  geometry: null,
  selLegs: null,
  listIndex: 0, // offene Liste im Projekt
};
const history = new HistoryStack();
// Je Zusammenführung die Basis davor und danach: Strg+Z über eine Zusammenführung hinweg setzt die Basis zurück –
// sonst gälte die Datei beim nächsten Speichern als «unverändert» und die Änderungen von dort gingen verloren
let mergeLog = [];

// offene Liste des Projekts (state.listIndex); Ausgaben bekommen eine Sicht nur mit dieser Liste (outputModel)
const liste = () => {
  const all = state.model.projekt.listen;
  if (!(state.listIndex >= 0 && state.listIndex < all.length)) state.listIndex = 0;
  return all[state.listIndex];
};
const outputModel = () => ({ ...state.model, projekt: { ...state.model.projekt, listen: [liste()] } });
// Das Modell als JSON wird nur nach einer Änderung neu gebildet (modelChanged); reine Entwurfsänderungen (Tippen im
// Editor, Ziehen in der Skizze) brauchen es so nicht jedes Mal. Der Verlauf hält das Modell ohne die Revisionsstände
// (basis): die ändern sich nach dem Anlegen nie und liegen einmal in revBases – sonst trüge jeder der 100 Schritte
// alle Stände mit (bei grossen Projekten Hunderte MB).
let modelVersion = 0;
let modelCache = null;
let historyCache = null;
const revBases = new Map();
function modelChanged() {
  modelVersion++;
  modelCache = null;
  historyCache = null;
}
const modelJson = () => {
  if (modelCache === null) modelCache = JSON.stringify(state.model);
  return modelCache;
};
function historyModelJson() {
  if (historyCache === null) {
    const m = state.model;
    const listen = m.projekt.listen.map((l) => (l.revisionen.length ? {
      ...l,
      revisionen: l.revisionen.map((r) => { if (r.basis) revBases.set(r.id, r.basis); return { ...r, basis: undefined }; }),
    } : l));
    historyCache = JSON.stringify({ ...m, projekt: { ...m.projekt, listen } });
  }
  return historyCache;
}
const snapshot = () => `{"model":${historyModelJson()},"draft":${JSON.stringify(state.draft)},"draftBase":${JSON.stringify(state.draftBase ?? null)},"editingId":${JSON.stringify(state.editingId)},"listIndex":${state.listIndex},"mg":${state.mergeGen}}`;

// Revisionsstand der offenen Liste: einmal je Modellstand (Liste, Revisionen und Zusammenfassung brauchen ihn)
let revMemo = { v: -1, i: -1, rs: null };
function listRevState() {
  if (revMemo.v !== modelVersion || revMemo.i !== state.listIndex) revMemo = { v: modelVersion, i: state.listIndex, rs: revisionState(liste()) };
  return revMemo.rs;
}

// Mattenliste (liste.art 'matten'): eigene Oberfläche, gleiche Liste, gleicher Verlauf
const isMatList = () => liste().art === 'matten';
// eslint-disable-next-line no-use-before-define
// commit: Modell ändern ohne die Mattentabelle neu zu zeichnen (Fokus in einer Zelle bleibt); die Zeile zeichnet matUi selbst
const matUi = createMattenUi({ liste, changeModel: (...a) => changeModel(...a), commit: (mutate) => { mutate(state.model); committed(); renderLists(); renderRevisions(); renderHeadSummary(); }, toast: (...a) => toast(...a), revState: () => listRevState(), newId, LIMITS, askChoice: (...a) => askChoice(...a), draftChanged: () => scheduleAutosave() });
// Startseite «Projekte» (start.js): was sie vom Zustand der App braucht, kommt über diese Funktionen
const startUi = createStartUi({
  esc,
  toast: (...a) => toast(...a),
  askChoice: (...a) => askChoice(...a),
  library: () => state.library,
  folders: () => team.folders.map((f) => ({ key: f.key, name: f.name, granted: f.granted, ...(team.results.get(f.key) || { items: [], locks: {} }) })),
  links: () => team.links, // Projekt-id → Datei im Ordner, mit der es verknüpft ist
  foldersReady: () => team.ready || null, // Zwischenspeicher der Team-Ordner geladen (sonst stünden Ordnerprojekte kurz als «nur im Browser» da)
  hintTab: () => HINT_TAB,
  current: () => ({ id: state.model.projekt.id, titel: projectTitle(state.model, state.listIndex), hasContent: hasContent() }),
  // neuer Tab mit der Übersicht vorne: das Projekt für «Weiter mit» (noch nicht geladen und nicht gesperrt)
  candidate: () => {
    if (!continueId || state.model.projekt.id !== continueFor || hasContent()) return null;
    const e = state.library.find((x) => x.id === continueId);
    return e ? { id: e.id, titel: e.titel } : null;
  },
  openRow: (r, opts) => openRow(r, opts),
  openList: (i) => openList(i),
  modelFor: (r) => modelForRow(r),
  addProject: (m) => addProject(m),
  openNew: (m, note) => openNewModel(m, note),
  saveRowFile: (r) => saveRowFile(r),
  mergeCopy: (r) => mergeConflictCopy(r.ordner.key, r.pfad, r.konflikt),
  folderLookup: (id) => folderProject(id), // Import: Stand des Projekts in einer Datei im Team-Ordner
  moreMenuOpen: () => { const m = $('moreMenu'); const s = m && m.querySelector('summary'); return Boolean(m && m.open && s && getComputedStyle(s).display !== 'none'); },
  trash: (id) => trashFromStart(id),
  putProject: (...a) => putProject(...a),
  libraryChanged: (ids) => libraryChanged(ids),
  pickFiles: () => pickFiles(),
  openFile: (file, handle) => openFile(file, handle),
  newProject: () => newList(),
  loadExample: () => loadExample(),
  connectFolder: (h) => connectFolder(h),
  canFolders: () => canFolders(),
  profile: () => state.profile,
  userName: () => prefGet('name', ''),
  download: (...a) => download(...a),
  flush: () => saveWorkNow(),
  broadcast: (msg) => { if (tabs) { try { tabs.postMessage({ ...msg, tab: TAB_ID, v: 2 }); } catch { /* Kanal zu */ } } },
});
// Editor-Kürzel (Strg+S, Strg+Z, U …) nur, solange die Übersicht nicht offen ist
const editorActive = () => !startUi.isOpen();

// Karten je nach Art der offenen Liste zeigen; die Sprungleiste springt zu den sichtbaren
function renderMode() {
  const mat = isMatList();
  for (const id of ['posCard', 'sketchCard', 'listCard', 'sumCard']) $(id).hidden = mat;
  for (const id of ['matCard', 'matSketchCard', 'matListCard', 'matSumCard']) $(id).hidden = !mat;
  if (!mat) $('matCutCard').hidden = true; // bei Mattenlisten entscheidet matUi.renderSummary (nur mit Zuschnitten)
  const jump = { '#posCard': '#matCard', '#sketchCard': '#matSketchCard', '#listCard': '#matListCard', '#sumCard': '#matSumCard' };
  const matLabel = { '#posCard': 'Matte', '#listCard': 'Matten' };
  document.querySelectorAll('.jump-bar [data-jump]').forEach((b) => {
    if (!b.dataset.jumpBar) { b.dataset.jumpBar = b.dataset.jump; b.dataset.jumpLabel = b.textContent; }
    b.dataset.jump = mat && jump[b.dataset.jumpBar] ? jump[b.dataset.jumpBar] : b.dataset.jumpBar;
    b.textContent = mat && matLabel[b.dataset.jumpBar] ? matLabel[b.dataset.jumpBar] : b.dataset.jumpLabel;
  });
}

function newDraft(over = {}) {
  const tpl = templateById('winkel90');
  const params = defaultParams(tpl);
  return {
    id: null,
    pos: null,
    stk: 2,
    ds: state.profile.standard.ds || 10,
    rolle: 'd3',
    form: { vorlage: tpl.id, params, schenkel: toSchenkel(tpl, params) },
    bemerkung: '',
    ...over,
  };
}

// ---------- Melden ----------
// Meldungen unten: gestapelt statt ersetzt – jede mit eigener Zeit, höchstens TOAST_MAX zugleich (die älteste geht),
// dieselbe Meldung nochmals verlängert nur ihre Zeit. Maus darüber hält sie an, × schliesst. Bei offenem Dialog
// liegen sie in dessen oberster Ebene (sonst dahinter); geht der Dialog zu, kommen sie zurück auf die Seite.
const TOAST_MAX = 3;
const toastBox = document.getElementById('toast'); // fest gemerkt: wird mit einem Dialog entfernt, kommt sie wieder
const toasts = []; // { el, text, end, left, timer }
function toastHome() {
  const host = document.querySelector('dialog[open]') || document.body;
  if (toastBox.parentNode === host) return;
  host.appendChild(toastBox);
  if (host !== document.body) host.addEventListener('close', () => { if (toastBox.parentNode === host) document.body.appendChild(toastBox); }, { once: true });
}
// Dialog samt Meldungen entfernt (askChoice, askRevision: close() und gleich remove() – «close» kommt dann nicht an):
// Stapel sofort zurück auf die Seite, offene Meldungen bleiben sichtbar
new MutationObserver(() => {
  const p = toastBox.parentNode;
  if (!toastBox.isConnected || (p && p !== document.body && p.tagName === 'DIALOG' && !p.open)) document.body.appendChild(toastBox);
}).observe(document.body, { childList: true });
function toastDrop(t) {
  clearTimeout(t.timer);
  const i = toasts.indexOf(t);
  if (i >= 0) toasts.splice(i, 1);
  t.el.remove();
  toastBox.hidden = toasts.length === 0;
}
function toastRun(t, ms) {
  clearTimeout(t.timer);
  t.end = Date.now() + ms;
  t.timer = setTimeout(() => toastDrop(t), ms);
}
function toast(message, duration = 0, { action = null } = {}) {
  const text = String(message);
  duration = Math.max(duration, 3200, 1200 + text.length * 55); // lange Meldungen länger stehen lassen
  toastHome();
  const same = !action && toasts.find((t) => t.text === text);
  if (same) {
    toastRun(same, Math.max(duration, same.end - Date.now()));
    same.el.classList.remove('again');
    void same.el.offsetWidth; // Animation neu starten
    same.el.classList.add('again');
    return;
  }
  while (toasts.length >= TOAST_MAX) toastDrop(toasts[0]);
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.innerHTML = '<span class="toast-text"></span><button type="button" class="toast-close" aria-label="Meldung schliessen" title="Schliessen">×</button>';
  el.firstChild.textContent = text;
  const t = { el, text, end: 0, left: 0, timer: 0 };
  el.lastChild.addEventListener('click', () => toastDrop(t));
  // Knopf in der Meldung (z. B. «Rückgängig»): schliesst sie und führt die Aktion aus
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.addEventListener('click', () => { toastDrop(t); action.run(); });
    el.insertBefore(b, el.lastChild);
  }
  // zum Lesen anhalten: Restzeit merken, beim Verlassen mindestens 2.5 s weiter
  el.addEventListener('pointerenter', () => { t.left = Math.max(0, t.end - Date.now()); clearTimeout(t.timer); });
  el.addEventListener('pointerleave', () => toastRun(t, Math.max(2500, t.left)));
  toasts.push(t);
  toastBox.appendChild(el);
  toastBox.hidden = false;
  if (document.visibilityState === 'hidden') t.left = duration; // läuft erst, wenn der Tab wieder sichtbar ist
  else toastRun(t, duration);
}
// verborgener Tab: Meldungen warten (sonst liefen sie ungesehen ab); zurück im Tab mindestens noch 3 s
document.addEventListener('visibilitychange', () => {
  const hidden = document.visibilityState === 'hidden';
  for (const t of toasts) {
    if (hidden) { t.left = Math.max(0, t.end - Date.now()); clearTimeout(t.timer); } else toastRun(t, Math.max(3000, t.left));
  }
});

// ---------- Ändern, Rückgängig, Sichern ----------
// Jedes Projekt hat im Browser seinen eigenen Satz (library.js); der Autosave schreibt den des offenen Projekts. Ein
// Tab hält sein Projekt gesperrt (Web Locks): dasselbe Projekt in zwei Tabs gibt es nur, wenn man es übernimmt.
let autosaveTimer = null;
let persistAsked = false;
const revs = new Map(); // Projekt-id → rev des Satzes, den dieser Tab zuletzt gelesen oder geschrieben hat
let saveChain = Promise.resolve();
let indexMemo = { key: '', entry: null };

// gehört das offene Projekt in die Bibliothek? Leer oder unverändertes Beispiel: nein – ausser es steht schon drin.
// Eine angefangene Position im Editor zählt mit (sie geht sonst beim Neuladen verloren).
const worthStoring = () => revs.has(state.model.projekt.id) || (hasContent() && !(state.pristine && modelJson() === state.pristine))
  || draftDirty() || (isMatList() && matUi.dirty());

function currentRecord() {
  return makeRecord({ model: state.model, listIndex: state.listIndex, draft: state.draft, draftBase: state.draftBase || null, editingId: state.editingId, mat: matUi.getWork(), saved: state.saved, basis: state.basis, anker: state.anker, geaendert: state.geaendert, geoeffnet: state.geoeffnet, quelle: state.quelle });
}

// Indexeintrag nur neu rechnen, wenn sich etwas daran ändern kann (Gewicht aller Listen)
function currentIndex(rec) {
  const key = `${modelVersion}|${state.listIndex}|${state.saved === modelJson()}|${rec.geaendert}|${rec.geoeffnet}|${rec.quelle}`;
  if (indexMemo.key !== key) indexMemo = { key, entry: indexEntry(rec) };
  return indexMemo.entry;
}

// Sichern im Browser. Gibt ein Promise zurück (ein Projektwechsel wartet darauf). Nie zwei gleichzeitig: jedes
// Sichern geht vom rev des vorherigen aus.
function saveWorkNow() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  const id = state.model.projekt.id;
  if (lockLostId === id || !worthStoring()) return saveChain;
  const rec = currentRecord();
  const index = currentIndex(rec);
  saveChain = saveChain.then(() => writeProject(id, rec, index)).catch((error) => console.warn(error));
  return saveChain;
}

// Ergebnis: true = der Stand liegt sicher im Browser (bei einem Konflikt als Kopie)
async function writeProject(id, rec, index) {
  let r = await saveProject(id, rec, index, revs.get(id) || 0);
  // Satz fehlt, obwohl dieser Tab ihn kannte (in einem anderen Tab in den Papierkorb gelegt, Websitedaten gelöscht):
  // das offene Projekt neu anlegen – sonst sicherte der Autosave still gar nichts mehr
  if (r.missing && !trashedHere.has(id) && state.model.projekt.id === id) {
    revs.delete(id);
    r = await saveProject(id, rec, index, 0);
  }
  if (r.conflict) { await saveConflict(id); return true; }
  if (r.written) {
    revs.set(id, r.rev);
    if (id === state.model.projekt.id && sessionGet('offen') !== id) sessionSet('offen', id); // Neuladen: dieses Projekt
    updateLibrary({ ...index, rev: r.rev }, false);
    if (tabs) tabs.postMessage({ type: 'lib', id, tab: TAB_ID, v: 2 });
  }
  const ok = Boolean(r.written && r.durable);
  if (id === state.model.projekt.id) { saveFailed = !ok; renderStoreBadge(); }
  // misslungen: melden; gelungen: beim nächsten Misserfolg wieder melden
  if (ok) storageWarned = false; else warnStorage();
  return ok;
}
const trashedHere = new Set(); // in diesem Tab in den Papierkorb gelegt: nicht wieder anlegen
let saveFailed = false; // letztes Sichern des offenen Projekts im Browser misslungen (leaveProject fragt dann)
// gilt saveFailed und ist der Stand auch nicht als Datei gespeichert, wäre er mit dem Tab weg
const unsafeWork = () => saveFailed && lockLostId !== state.model.projekt.id && worthStoring() && state.saved !== modelJson();
// bleibendes Zeichen im Kopf (die Meldung kommt nur einmal) – antippen speichert als Datei
function renderStoreBadge() {
  const b = $('storeBadge');
  if (b) b.hidden = !unsafeWork();
}

// Ein anderer Tab hat dieses Projekt inzwischen gesichert (ohne Sperre: alter Browser, älterer Tab): nichts
// überschreiben – der Stand hier wird ein eigenes Projekt («Kopie aus diesem Tab») und bleibt offen (beim Verlassen
// steht es danach unter «Projekte»).
let leaving = false;
async function saveConflict(id) {
  if (state.model.projekt.id !== id) return;
  const copy = copyModel(state.model, 'Kopie aus diesem Tab');
  releaseLock(id);
  state.model.projekt.id = copy.projekt.id;
  state.model.projekt.objekt = copy.projekt.objekt;
  modelChanged();
  state.saved = null;
  setBasis(null);
  state.file = null;
  state.quelle = 'browser';
  renderFileName();
  requestLock(copy.projekt.id);
  sessionSet('offen', copy.projekt.id);
  history.reset(snapshot());
  renderAll();
  saveWorkNow();
  toast(`Dieses Projekt wurde inzwischen in einem anderen Tab geändert. Nichts wurde überschrieben: Der Stand von hier ist als «${copy.projekt.objekt}» gesichert${leaving ? ' und steht unter «Projekte»' : ' und offen'}.`, 15000);
}

// Eintrag in state.library ersetzen oder anfügen; render = Übersicht neu zeichnen
function updateLibrary(entry, render = true) {
  const i = state.library.findIndex((e) => e.id === entry.id);
  if (i >= 0) state.library[i] = entry; else state.library.push(entry);
  if (render) renderRecent();
}
function dropFromLibrary(id, render = true) {
  state.library = state.library.filter((e) => e.id !== id);
  if (render) renderRecent();
}
const broadcastLib = (id) => { if (tabs) { try { tabs.postMessage({ type: 'lib', id, tab: TAB_ID, v: 2 }); } catch { /* Kanal zu */ } } };

// Sicherung im Browser gesperrt oder voll: einmal deutlich sagen (sonst wäre beim Schliessen des Tabs alles weg)
let storageWarned = false;
function warnStorage() {
  if (storageWarned) return;
  storageWarned = true;
  if (storageLost()) toast('Achtung: Eisenlister wurde in einem anderen Tab erneuert – dieser Tab kann nichts mehr im Browser sichern. Bitte mit «Speichern» als Datei sichern und den Tab neu laden.', 20000);
  else toast('Achtung: Der Browser lässt keine automatische Sicherung zu (Speicher gesperrt, voll oder privates Fenster). Bitte mit «Speichern» als Datei sichern.', 15000);
}

// ---------- Mehrere Tabs ----------
// Jeder Tab sperrt sein offenes Projekt (Web Locks, Name eisenlister:p:<id>); ein anderer Tab bekommt es nur, wenn
// er es übernimmt («Hier weiterarbeiten»): Er bittet über den Kanal um Abgabe, der bisherige Tab sichert, gibt frei
// und zeigt das Projekt nicht mehr zum Bearbeiten. Antwortet er nicht (eingefroren), wird die Sperre genommen (steal).
// Ohne Web Locks schützt der Zähler rev (saveProject) – dann entsteht im Zweifel eine Kopie, nie ein Verlust.
const TAB_ID = newId();
const LOCKS = typeof navigator !== 'undefined' && Boolean(navigator.locks) && typeof navigator.locks.request === 'function';
const held = new Map(); // Projekt-id → Freigabe der Sperre
let locksOff = false; // der Browser lehnt Web Locks ab (z. B. Website-Daten blockiert): wie ohne – rev schützt
let lockLostId = null; // Projekt, das ein anderer Tab übernommen hat: dieser Tab sichert es nicht mehr
const lockName = (id) => `eisenlister:p:${id}`;
let continueId = null; // neuer Tab, Übersicht vorne: zuletzt geöffnetes freies Projekt (erst beim Betreten geladen)
let continueFor = null; // … solange das leere Anfangsprojekt dieses Tabs offen ist

// zuletzt geöffnetes Projekt, das kein anderer Tab offen hat – ohne es zu sperren
// und das nicht archiviert ist (sonst holte «Weiter mit» es aus dem Archiv)
async function freeRecent() {
  let busy = new Set();
  try {
    if (LOCKS && !locksOff && typeof navigator.locks.query === 'function') busy = new Set((await navigator.locks.query()).held.map((l) => l.name));
  } catch { /* ohne Abfrage: das zuletzt geöffnete */ }
  let arch = new Set();
  try { const a = await getAnsicht(); arch = new Set(Object.keys(a).filter((id) => a[id] && a[id].archiviert)); } catch { /* ohne Marken */ }
  const e = [...state.library].sort((x, y) => (y.geoeffnet || 0) - (x.geoeffnet || 0)).find((x) => !busy.has(lockName(x.id)) && !arch.has(x.id));
  return e ? e.id : null;
}

// how: 'try' = sofort (sonst false), 'wait' = höchstens ms warten, 'steal' = einem anderen Tab wegnehmen
function requestLock(id, how = 'try', ms = 2500) {
  if (held.has(id)) return Promise.resolve(true);
  if (!LOCKS || locksOff) { held.set(id, () => {}); return Promise.resolve(true); }
  return new Promise((resolve) => {
    let release;
    const hold = new Promise((r) => { release = r; });
    let granted = false;
    let timer = 0;
    const opts = how === 'steal' ? { steal: true } : how === 'wait' ? {} : { ifAvailable: true };
    if (how === 'wait' && typeof AbortController === 'function') {
      const ctl = new AbortController();
      opts.signal = ctl.signal;
      timer = setTimeout(() => ctl.abort(), ms);
    }
    navigator.locks.request(lockName(id), opts, (lock) => {
      clearTimeout(timer);
      if (!lock) { resolve(false); return undefined; }
      granted = true;
      held.set(id, release);
      resolve(true);
      return hold;
    }).catch((error) => {
      clearTimeout(timer);
      if (!granted) {
        // abgelehnt, nicht abgelaufen (SecurityError u. ä.): sonst gälte jedes Projekt als «in einem anderen Tab offen»
        if (error && error.name !== 'AbortError') { locksOff = true; held.set(id, () => {}); resolve(true); return; }
        resolve(false);
        return;
      }
      // ein anderer Tab hat die Sperre genommen
      if (held.get(id) === release) { held.delete(id); lockTaken(id); }
    });
  });
}

function releaseLock(id) {
  const release = held.get(id);
  if (!release) return;
  held.delete(id);
  release();
}

// Projekt für diesen Tab sperren; ist es in einem anderen Tab offen, fragen. true = gesperrt
async function ensureLock(id, title) {
  if (await requestLock(id, 'try')) return true;
  const choice = await askChoice({
    title: 'In einem anderen Tab offen',
    text: `«${title}» ist schon in einem anderen Tab offen. Wer hier weiterarbeitet, übernimmt es: Der andere Tab sichert seinen Stand und zeigt das Projekt danach nicht mehr zum Bearbeiten.`,
    choices: [{ value: 'here', label: 'Hier weiterarbeiten', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
  });
  return choice === 'here' && takeOver(id);
}

async function takeOver(id) {
  if (tabs) tabs.postMessage({ type: 'abgeben', id, tab: TAB_ID, v: 2 });
  if (await requestLock(id, 'wait')) return true;
  return requestLock(id, 'steal');
}

// der andere Tab bittet um das offene Projekt: sichern, freigeben, nicht mehr bearbeiten
async function handOver(id) {
  if (!held.has(id)) return;
  if (id === state.model.projekt.id) {
    await saveWorkNow();
    lockLostId = id;
    releaseLock(id);
    showTaken();
  } else {
    releaseLock(id);
  }
}

function lockTaken(id) {
  if (id !== state.model.projekt.id) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  lockLostId = id;
  showTaken();
}

// Projekt in einem anderen Tab: nur «Hier weiterarbeiten» (übernimmt es zurück, mit dem dort gesicherten Stand)
// oder «Neues Projekt»; Esc schliesst den Dialog nicht, sonst arbeitete man an einem Stand weiter, der nicht mehr gilt
let takenOpen = false;
// Liess sich der Stand von hier nicht im Browser sichern (Speicher voll), hat der andere Tab einen älteren: zuerst
// «Als Datei speichern» anbieten; «Hier weiterarbeiten» behält dann den Stand von hier, solange dort nichts gesichert wurde.
async function showTaken() {
  syncLockHint();
  renderStoreBadge();
  if (takenOpen) return;
  takenOpen = true;
  const id = lockLostId;
  const unsafe = () => saveFailed && worthStoring() && state.saved !== modelJson();
  let choice;
  for (;;) {
    const lost = unsafe();
    choice = await askChoice({
      title: 'In einem anderen Tab übernommen',
      text: lost
        ? `«${projectTitle(state.model, state.listIndex)}» wird jetzt in einem anderen Tab bearbeitet. Der Stand von hier liess sich im Browser nicht sichern (Speicher voll oder gesperrt) – der andere Tab hat einen älteren. Am besten zuerst als Datei speichern.`
        : `«${projectTitle(state.model, state.listIndex)}» wird jetzt in einem anderen Tab bearbeitet. Der Stand von hier ist gesichert. «Hier weiterarbeiten» holt das Projekt mit dem zuletzt gesicherten Stand hierher zurück – der andere Tab gibt es dann ab.`,
      choices: [
        ...(lost ? [{ value: 'file', label: 'Als Datei speichern', primary: true }] : []),
        { value: 'here', label: 'Hier weiterarbeiten', primary: !lost },
        { value: 'new', label: 'Neues Projekt' },
      ],
    });
    if (choice === 'file') { await saveFile(); continue; }
    if (choice !== 'cancel') break;
  }
  takenOpen = false;
  if (lockLostId !== id) return;
  if (choice === 'new') { startNew(); return; }
  const keepHere = unsafe();
  const knownRev = revs.get(id) || 0;
  if (!(await takeOver(id))) { showTaken(); return; }
  const rec = await kvGet(pKey(id));
  lockLostId = null;
  if (keepHere && (!rec || (rec.rev || 0) === knownRev)) {
    // dort wurde nichts gesichert: der (neuere) Stand von hier bleibt offen
    saveWorkNow();
    renderStoreBadge();
    toast('Projekt wieder hier offen – mit dem Stand von hier. Im Browser liess er sich noch nicht sichern: bitte als Datei speichern.', 9000);
    return;
  }
  if (rec && rec.model) {
    enterRecord(rec, { reopened: true });
    toast('Projekt wieder hier offen – mit dem zuletzt gesicherten Stand.', 5000);
    return;
  }
  // im anderen Tab gelöscht (Papierkorb): der Stand von hier bleibt offen und wird neu gesichert
  revs.delete(id);
  saveWorkNow();
  toast('Projekt wieder hier offen. Im Browser war es nicht mehr gespeichert (im anderen Tab in den Papierkorb gelegt?) – der Stand von hier ist wieder gesichert.', 9000);
}

// Tabs mit älterem Code (ohne v: 2) kennen die Sperre nicht und schreiben noch in «arbeit»: Hinweis im Kopf
let tabs = null;
let tabWarned = false;
const oldTabs = new Map(); // Tab → zuletzt gehört (ms)
const TAB_PING_MS = 20000;
const TAB_STALE_MS = 150000;
const OLD_TAB_TEXT = 'In einem anderen Tab läuft noch eine ältere Eisenlister-Fassung. Bitte dort als Datei speichern und den Tab neu laden – sonst entstehen zwei Stände.';
function showTabBadge() {
  const b = $('tabBadge');
  if (b) b.hidden = oldTabs.size === 0;
}
function initTabs() {
  if (typeof BroadcastChannel !== 'function') return;
  try {
    tabs = new BroadcastChannel('eisenlister');
  } catch {
    return;
  }
  const send = (type) => { try { tabs.postMessage({ type, tab: TAB_ID, v: 2 }); } catch { /* Kanal zu */ } };
  tabs.addEventListener('message', (event) => {
    const msg = event.data || {};
    if (msg.tab === TAB_ID) return;
    if (msg.v !== 2) {
      // älterer Code: hello/here/saved/ping/bye
      if (msg.type === 'bye') { oldTabs.delete(msg.tab); showTabBadge(); return; }
      if (msg.type === 'hello') send('here');
      oldTabs.set(msg.tab, Date.now());
      showTabBadge();
      if (!tabWarned) { tabWarned = true; toast(OLD_TAB_TEXT, 12000); }
      return;
    }
    if (msg.type === 'abgeben') handOver(msg.id);
    else if (msg.type === 'lib' && msg.id) kvGet(iKey(msg.id)).then((entry) => { if (entry) updateLibrary(entry); else dropFromLibrary(msg.id); startUi.reloadTrash(); });
    else if (msg.type === 'lib-alle') loadIndex().then((all) => { state.library = all; renderRecent(); });
    else if (msg.type === 'ansicht') startUi.reloadAnsicht();
    else if (msg.type === 'papierkorb') startUi.reloadTrash();
    else if (msg.type === 'sicherung') startUi.reloadSicherung();
    else if (msg.type === 'profil') kvGet('profil').then((p) => { if (p) profilVonDort(p); });
  });
  // ältere Tabs sollen weiter merken, dass noch ein Tab offen ist (sie warnen dann selbst)
  send('hello');
  setInterval(() => {
    send('ping');
    const now = Date.now();
    for (const [id, t] of oldTabs) if (now - t > TAB_STALE_MS) oldTabs.delete(id);
    showTabBadge();
  }, TAB_PING_MS);
  window.addEventListener('pagehide', () => send('bye'));
  window.addEventListener('pageshow', (event) => { if (event.persisted) send('hello'); });
  $('tabBadge').addEventListener('click', () => toast(OLD_TAB_TEXT, 12000));
}

function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveWorkNow, 300);
  if (!persistAsked) {
    persistAsked = true;
    requestPersist();
  }
}

// draftOnly = nur der Entwurf hat sich geändert (das Modell-JSON bleibt gültig)
function committed(key = null, { draftOnly = false } = {}) {
  const before = history.current;
  if (!draftOnly) { modelChanged(); state.geaendert = Date.now(); }
  history.record(snapshot(), key);
  if (!draftOnly) {
    checkIssued(before);
    // Zellen-Änderungen bauen den Listenkopf nicht neu: Hinweis «seither geändert» hier nachführen
    if (liste().status === 'abgegeben' || !$('statusNote').hidden) renderStatus();
  }
  scheduleAutosave();
  updateChrome();
}

function changeModel(mutate, key = null) {
  mutate(state.model);
  committed(key);
  renderModelViews();
}

function changeDraft(mutate, { key = null, fields = false } = {}) {
  mutate(state.draft);
  committed(key, { draftOnly: true });
  if (fields) renderDraftFields();
  renderDraftViews();
}

function restore(text) {
  const s = JSON.parse(text);
  const before = historyModelJson();
  const beforeList = state.listIndex;
  const id = state.model.projekt.id;
  for (const l of (s.model && s.model.projekt && s.model.projekt.listen) || []) {
    for (const r of l.revisionen || []) if (!r.basis && revBases.has(r.id)) r.basis = revBases.get(r.id);
  }
  state.model = sanitizeModel(s.model);
  // die id gehört zum Projekt, nicht zum Stand: Rückgängig nach einer Kopie (saveConflict) bleibt in der Kopie
  state.model.projekt.id = id;
  modelChanged();
  if (historyModelJson() !== before) state.geaendert = Date.now();
  state.draft = s.draft;
  if (typeof s.draftBase === 'string') state.draftBase = s.draftBase;
  state.editingId = s.editingId;
  state.listIndex = Number.isInteger(s.listIndex) ? s.listIndex : 0;
  restoreMergeGen(Number.isInteger(s.mg) ? s.mg : 0);
  lastPick = null;
  if (state.listIndex !== beforeList) matUi.reset();
  scheduleAutosave();
  if (historyModelJson() === before && state.listIndex === beforeList) {
    // nur der Entwurf hat sich geändert: Liste nicht neu aufbauen
    renderHeadFields();
    renderDraftFields();
    renderDraftViews();
    markSelectedRow();
    updateChrome();
  } else {
    renderAll();
  }
}

// Rückgängig/Wiederholen über eine Zusammenführung: Basis dazu passend verschieben (shiftBasis). Zurück: Listen und
// Felder, die die andere Seite damals geändert hatte, bekommen in der Basis wieder den Stand von vorher – beim nächsten
// Speichern kommen nur diese wieder dazu. Was dieser Tab inzwischen selbst in die Datei geschrieben hat, bleibt Basis:
// nimmt man es hier zurück, gilt das als eigene Änderung und kommt so in die Datei. «gesichert» gilt danach nicht
// mehr; fehlte die Basis damals, «null» statt null – sonst entschiede die Dateizeit «unverändert».
function restoreMergeGen(mg) {
  if (mg === state.mergeGen) return;
  const anker = state.anker; // die Datei, gegen die zusammengeführt wird, bleibt dieselbe
  if (mg < state.mergeGen) {
    let fremd = false;
    let written = false;
    let verloren = false;
    for (let g = state.mergeGen - 1; g >= mg; g--) {
      const e = mergeLog[g];
      if (!e) continue;
      if (e.before !== e.after) fremd = true;
      if (e.written) written = true;
      if (e.written && e.verworfen && e.before !== e.after) verloren = true;
      state.basis = basisZurueck(state.basis, e);
    }
    state.saved = null;
    if (verloren) toast('Zusammenführung zurückgenommen. Was du dabei mit «Meine» bzw. «Gelöscht lassen» verworfen hast, ist schon aus der Datei überschrieben und kommt nicht wieder; die übrigen Änderungen von dort kommen beim nächsten Speichern wieder dazu.', 12000);
    else if (fremd) toast('Zusammenführung zurückgenommen. Beim nächsten Speichern kommen die Änderungen von dort wieder dazu – was du hier zurückgenommen hast, bleibt zurückgenommen.', 9000);
    else toast(written ? 'Zusammenführung zurückgenommen – beim nächsten Speichern auch in der Datei.' : 'Zusammenführung zurückgenommen.', 6000);
  } else {
    for (let g = state.mergeGen; g < mg; g++) {
      const e = mergeLog[g];
      if (e) state.basis = shiftBasis(state.basis, e.before, e.after, 'after');
    }
  }
  state.anker = anker;
  state.mergeGen = mg;
}

// Markierung der bearbeiteten Zeile umschalten, ohne die Liste neu zu bauen
function markSelectedRow() {
  document.querySelectorAll('#posTable tr[data-id]').forEach((tr) => tr.classList.toggle('row-sel', tr.dataset.id === state.editingId));
}

function undo() {
  const s = history.undo();
  if (s) restore(s);
}

function redo() {
  const s = history.redo();
  if (s) restore(s);
}

const hasContent = (model = state.model) => modelHasContent(model);

function updateChrome() {
  $('undoButton').disabled = !history.canUndo;
  $('redoButton').disabled = !history.canRedo;
  $('unsavedBadge').hidden = !(hasContent() && modelJson() !== state.saved);
  renderStoreBadge();
  updateDraftState();
  syncLockHint();
}

// Zustand der Position im Editor an der Skizze: oranger Rand und «Übernehmen»/«Hinzufügen», solange sie geändert,
// aber noch nicht in der Liste ist (beim Bearbeiten deutlich, bei einer neuen Position schwächer); ↶ ↷ daneben
function updateDraftState() {
  if (!state.draft || !$('sketchWrap')) return;
  const editing = Boolean(state.editingId);
  const dirty = draftDirty();
  $('sketchWrap').classList.toggle('draft-dirty', dirty && editing);
  $('sketchWrap').classList.toggle('draft-new', dirty && !editing);
  $('sketchActions').hidden = !dirty;
  if (dirty) {
    $('sketchState').textContent = editing ? `Pos. ${state.draft.pos ?? ''} geändert` : 'neu, noch nicht in der Liste';
    $('sketchApply').textContent = editing ? 'Übernehmen' : 'Hinzufügen';
    $('sketchApply').title = editing ? 'Änderung in die Liste übernehmen (Strg+Enter)' : 'Position zur Liste hinzufügen (Strg+Enter)';
    $('sketchDiscard').title = editing ? 'Zurück auf den Stand in der Liste (Strg+Z holt die Änderung zurück)' : 'Zurück auf den Stand nach dem letzten Hinzufügen (Strg+Z holt es zurück)';
  }
  $('sketchUndo').disabled = !history.canUndo;
  $('sketchRedo').disabled = !history.canRedo;
}

// ---------- Kopf der Liste ----------
function fieldTarget(path) {
  const [scope, key] = path.split('.');
  return { obj: scope === 'projekt' ? state.model.projekt : liste(), key };
}

function renderHeadFields() {
  document.querySelectorAll('[data-field]').forEach((el) => {
    const { obj, key } = fieldTarget(el.dataset.field);
    if (document.activeElement !== el) el.value = obj[key] || '';
  });
  renderHeadSummary();
  renderStatus();
}

function renderHeadSummary() {
  const l = liste();
  const ab = l.status === 'abgegeben' ? `abgegeben${l.abgegebenAm ? ` ${datumKurz(l.abgegebenAm)}` : ''}` : '';
  const text = [l.listeNr, state.model.projekt.objekt || l.bauteil, ab].filter(Boolean).join(' · ');
  $('headSummary').textContent = text;
}

let headListTimer = null;
function initHeadFields() {
  $('sorteSelect').innerHTML = SORTEN.map((s) => `<option>${s}</option>`).join('');
  document.querySelectorAll('[data-field]').forEach((el) => {
    const handler = () => {
      const { obj, key } = fieldTarget(el.dataset.field);
      obj[key] = el.value;
      committed(`field:${el.dataset.field}`);
      renderHeadSummary();
      if (el.dataset.field === 'liste.liefertermin' || el.dataset.field === 'liste.datum') renderTerminHint(); // Datum = Bezug für Termine ohne Jahr
      if (/^liste\.(listeNr|bauteil|rev|beton|liefertermin)$/.test(el.dataset.field)) {
        clearTimeout(headListTimer);
        headListTimer = setTimeout(renderLists, 150); // nicht bei jedem Zeichen alle Listen neu rechnen
      }
      if (el.dataset.field === 'liste.sorte') {
        if (isMatList()) { matUi.renderList(); matUi.renderSummary(); matUi.renderEditor(); } else renderSummary();
      }
      if (el.dataset.field === 'liste.beton') { if (isMatList()) matUi.renderSummary(); else renderSummary(); }
    };
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', handler);
  });
}

// ---------- Status der Liste (In Arbeit / Abgegeben) ----------
const listName = (l, i = state.listIndex) => l.listeNr || l.bauteil || `Liste ${i + 1}`;
const issueAsked = new Set(); // Listen-ids: in dieser Sitzung schon gefragt («Ohne Revision ändern» fragt nicht mehr)

// Liste (nach id) abgeben oder zurück in Arbeit; ein Schritt im Verlauf
// stamp: Fingerabdruck des abgegebenen Stands (nach Druck/Export: der damalige), sonst der jetzige
function setIssued(listId, on, stamp = null) {
  const i = state.model.projekt.listen.findIndex((l) => l.id === listId);
  if (i < 0) return;
  changeModel((m) => {
    const l = m.projekt.listen[i];
    l.status = on ? 'abgegeben' : '';
    l.abgegebenAm = on ? heuteIso() : '';
    l.abgabeStand = on ? stamp || contentStamp(l) : '';
  });
  issueAsked.delete(listId);
  renderStatus();
  const l = state.model.projekt.listen[i];
  toast(on ? `Liste «${listName(l, i)}» als abgegeben markiert (${datumKurz(l.abgegebenAm)}). Strg+Z nimmt es zurück.` : `Liste «${listName(l, i)}» ist wieder in Arbeit.`);
}

function toggleIssued(i) {
  const l = state.model.projekt.listen[i];
  if (l) setIssued(l.id, l.status !== 'abgegeben');
}

// Status in der Projekttabelle: Knopf zum Umschalten (Termin der offenen Listen gleich daneben)
function statusChip(l, i) {
  if (l.status === 'abgegeben') {
    const changed = changedSinceIssue(l);
    return `<button type="button" class="status-chip on${changed ? ' changed' : ''}" data-status-toggle="${i}" title="Abgegeben${l.abgegebenAm ? ` am ${datumKurz(l.abgegebenAm)}` : ''}${changed ? ' – seither geändert, ohne Revision' : ''}. Antippen: wieder in Arbeit">✓ ${esc(datumKurz(l.abgegebenAm) || 'abgegeben')}${changed ? ' Δ' : ''}</button>`;
  }
  const t = parseTermin(l.liefertermin, Date.now(), terminBezug(l.datum));
  const late = terminVorbei(t);
  return `<button type="button" class="status-chip" data-status-toggle="${i}" title="In Arbeit${t ? ` – Liefertermin ${terminLang(t)}` : ''}. Antippen: als abgegeben markieren">in Arbeit</button>${t ? ` <span class="list-termin${late ? ' late' : ''}">${esc(terminText(t))}</span>` : ''}`;
}

// Kopf: Umschalter, Datum, Hinweis «seither geändert», erkannter Liefertermin
function renderStatus() {
  const l = liste();
  const ab = l.status === 'abgegeben';
  $('statusField').querySelectorAll('[data-status]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.status === 'abgegeben') === ab)));
  $('statusDateLabel').hidden = !ab;
  if (ab && document.activeElement !== $('abgegebenAmInput')) $('abgegebenAmInput').value = l.abgegebenAm || '';
  const changed = changedSinceIssue(l);
  $('statusNote').hidden = !changed;
  if (changed) $('statusNoteText').textContent = `Abgegeben am ${datumKurz(l.abgegebenAm) || '…'} und seither geändert – ohne Revision.`;
  renderTerminHint();
}

function renderTerminHint() {
  const v = String(liste().liefertermin || '').trim();
  const t = parseTermin(v, Date.now(), terminBezug(liste().datum));
  const el = $('terminHint');
  el.textContent = !v ? '' : t ? `→ ${terminLang(t)}` : 'kein Datum erkannt – zählt nicht für «Termin bald»';
  el.classList.toggle('none', Boolean(v) && !t);
}

// nach einer Änderung (committed): ist die offene Liste abgegeben und hat diese Änderung ihren Inhalt verändert,
// einmal je Liste und Sitzung eine Revision vorschlagen. before = Stand vor der Änderung (aus dem Verlauf): Grundlage
// der Revision, so trägt schon diese Änderung das Dreieck
function checkIssued(before) {
  const l = liste();
  if (issueAsked.has(l.id) || !changedSinceIssue(l)) return;
  let prev = null;
  try { prev = JSON.parse(before).model.projekt.listen.find((x) => x.id === l.id) || null; } catch { prev = null; }
  if (!prev || contentStamp(prev) === contentStamp(l)) return; // nur Kopf geändert (oder ohne Vorstand)
  issueAsked.add(l.id);
  // Grundlage der Revision: der abgegebene Stand – meist der vor dieser Änderung, sonst der letzte passende im Verlauf.
  // Fehlt er (schon vorher ohne Revision geändert, neu geladen), bekommen nur die Änderungen ab jetzt das Dreieck.
  const issued = contentStamp(prev) === l.abgabeStand ? prev : issuedInHistory(l.id, l.abgabeStand);
  const src = issued || prev;
  const basis = { positionen: src.positionen || [], matten: src.matten || [], zubehoer: src.zubehoer || [] };
  // Stahlsorte geändert: trägt keine Position ein Dreieck – die Revision nennt sie im Text
  const sorteText = src.sorte && l.sorte && src.sorte !== l.sorte ? `Stahlsorte ${src.sorte} → ${l.sorte}` : '';
  const onlySorte = Boolean(sorteText) && contentStamp({ ...src, sorte: l.sorte }) === contentStamp(l);
  // «Rückgängig» der Frage nimmt nur diese Änderung zurück – kam inzwischen etwas dazu, nicht blind
  const after = history.current;
  // nach dem Zeichnen fragen; Listenwechsel, Druck, Export und Speichern warten darauf (confirmDraft, saveFile)
  const p = new Promise((resolve) => { setTimeout(() => askIssued(l.id, basis, Boolean(issued), { sorteText, onlySorte, after }).finally(resolve), 0); });
  pendingIssue = p;
  p.then(() => { if (pendingIssue === p) pendingIssue = null; });
}
let pendingIssue = null; // offene Frage «Revision anlegen?»

// letzter Stand im Verlauf, in dem die Liste genau so war wie bei der Abgabe (Fingerabdruck); sonst null
function issuedInHistory(listId, stamp) {
  if (!stamp) return null;
  for (let k = history.undoList.length - 1; k >= 0; k--) {
    let l = null;
    try { l = JSON.parse(history.undoList[k]).model.projekt.listen.find((x) => x.id === listId) || null; } catch { l = null; }
    if (l && contentStamp(l) === stamp) return l;
  }
  return null;
}

async function askIssued(listId, basis, fromIssue, { sorteText = '', onlySorte = false, after = null } = {}) {
  const l = liste();
  // inzwischen andere Liste oder rückgängig gemacht: bei der nächsten Änderung wieder fragen
  if (l.id !== listId || !changedSinceIssue(l)) { issueAsked.delete(listId); return; }
  const { index } = nextFreeRev(l);
  const earlier = fromIssue ? '' : ' Die Liste wurde schon vorher ohne Revision geändert – diese früheren Änderungen bekommen kein Dreieck.';
  const choice = await askChoice({
    title: `Liste «${listName(l)}» ist abgegeben`,
    text: onlySorte
      ? `Abgegeben am ${datumKurz(l.abgegebenAm) || '…'} – die Biegerei hat diesen Stand vielleicht schon. Für die Änderung der Stahlsorte (${sorteText.replace('Stahlsorte ', '')}) Revision ${index} anlegen? Die Revision nennt sie im Text, in der Liste, im Druck und in Excel.${earlier}`
      : `Abgegeben am ${datumKurz(l.abgegebenAm) || '…'} – die Biegerei hat diesen Stand vielleicht schon. Für die Änderung Revision ${index} anlegen? Geänderte und neue Positionen bekommen dann das Dreieck ${index}, in der Liste, im Druck, in Excel und CSV.${sorteText ? ` Die geänderte Stahlsorte steht im Text der Revision.` : ''}${earlier}`,
    choices: [{ value: 'rev', label: `Revision ${index} anlegen`, primary: true }, { value: 'keep', label: 'Ohne Revision ändern' }, { value: 'undo', label: 'Rückgängig' }],
  });
  if (liste().id !== listId) { issueAsked.delete(listId); return; }
  if (choice === 'undo') {
    if (after !== null && history.current !== after) {
      toast('Nicht rückgängig gemacht: Inzwischen kam ein weiterer Schritt dazu. Strg+Z nimmt die Schritte einzeln zurück.', 8000);
      return;
    }
    undo();
    issueAsked.delete(listId);
    return;
  }
  if (choice === 'rev') addRevision({ index, datum: todayText(), text: sorteText, gez: liste().gez || '' }, basis, fromIssue ? 'seit der Abgabe' : 'ab der letzten Änderung');
}

// nach Druck und Export (PDF, ABS, Excel): anbieten, die offene Liste als abgegeben zu markieren
let offeredAt = 0;
let printedStart = false; // Strg+P auf der Übersicht: gedruckt wurde die Projekttabelle, keine Liste
let printedUnrevised = false; // Strg+P aus einer geänderten Zelle einer abgegebenen Liste (Frage kam erst danach)
let printedFehler = 0; // Strg+P mit Fehlerpositionen (die Rückfrage vor dem Druck kommt nur beim Knopf «Drucken»)
// l, stamp: die gedruckte bzw. exportierte Liste und ihr Stand (beim Start des Exports festgehalten)
function offerIssue(l = liste(), stamp = contentStamp(l)) {
  if (l.status === 'abgegeben' || !(l.art === 'matten' ? l.matten.length : l.positionen.length)) return;
  if (Date.now() - offeredAt < 4000) return; // Druck: nach window.print() und afterprint nur einmal
  offeredAt = Date.now();
  const id = l.id;
  toast(`Liste «${listName(l)}» abgegeben?`, 12000, { action: { label: 'Als abgegeben markieren', run: () => setIssued(id, true, stamp) } });
}

function initStatus() {
  $('statusField').addEventListener('click', (event) => {
    const b = event.target.closest('[data-status]');
    if (!b) return;
    const on = b.dataset.status === 'abgegeben';
    if (on === (liste().status === 'abgegeben')) return;
    setIssued(liste().id, on);
  });
  $('abgegebenAmInput').addEventListener('change', () => {
    const v = $('abgegebenAmInput').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || liste().status !== 'abgegeben') { renderStatus(); return; }
    changeModel((m) => { m.projekt.listen[state.listIndex].abgegebenAm = v; });
  });
  $('statusRevButton').addEventListener('click', newRevision);
  $('statusReissueButton').addEventListener('click', () => setIssued(liste().id, true));
}

// ---------- Editor: Formkacheln, Felder ----------
function paletteOrder() {
  const fav = state.profile.favoriten.filter((id) => templateById(id));
  return [...fav.map(templateById), ...TEMPLATES.filter((t) => !fav.includes(t.id))];
}

// Formpalette (Variante D2 «Stahl fein»): zwei Spalten, Stahl-Piktogramm auf heller Platte (palette-icons.js), voller
// Name, Stern unten rechts als eigener Knopf (per Tastatur und auf Touch erreichbar); Freie Form über die ganze Breite
function renderPalette() {
  const current = state.draft.form.vorlage || FREE_ID;
  const tiles = paletteOrder().map((tpl) => {
    const fav = state.profile.favoriten.includes(tpl.id);
    const meta = tpl.sshvNr && tpl.sshvNr !== 'Fix' ? ` (SSHV ${tpl.sshvNr} · BG ${tpl.bg})` : '';
    return `<div class="tile-wrap"><button type="button" class="tile${current === tpl.id ? ' on' : ''}" data-tpl="${tpl.id}" aria-pressed="${current === tpl.id}" title="${esc(tpl.name)}${meta}"><span class="plate">${paletteIcon(tpl.id)}</span><span class="nm">${esc(tpl.name)}</span></button>`
      + `<button type="button" class="fav${fav ? ' on' : ''}" data-fav="${tpl.id}" aria-pressed="${fav}" aria-label="${esc(tpl.name)} als Favorit" title="${fav ? 'Aus den Favoriten nehmen' : 'Als Favorit nach vorne'}">${STAR_SVG}</button></div>`;
  });
  tiles.push(`<div class="tile-wrap free"><button type="button" class="tile free${current === FREE_ID ? ' on' : ''}" data-tpl="${FREE_ID}" aria-pressed="${current === FREE_ID}" title="Beliebige Form aus Schenkeln und Winkeln">${freeFormIcon()}<span class="nm">Freie Form – beliebige Schenkel und Winkel</span></button></div>`);
  // Fokus auf einem Stern bleibt nach dem Neuzeichnen auf demselben Stern (Tastatur)
  const focusFav = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fav : null;
  $('palette').innerHTML = tiles.join('');
  if (focusFav) {
    const again = $('palette').querySelector(`[data-fav="${focusFav}"]`);
    if (again) again.focus();
  }
}

function choosePalette(id) {
  if (id === (state.draft.form.vorlage || FREE_ID)) return; // schon gewählt: Masse nicht auf die Vorgaben zurücksetzen
  changeDraft((d) => {
    if (id === FREE_ID) {
      d.form = { vorlage: null, params: null, schenkel: cleanLegs(d.form.schenkel).length ? cleanLegs(d.form.schenkel) : [{ L: 1000, A: 0 }] };
      return;
    }
    const tpl = templateById(id);
    const params = defaultParams(tpl);
    d.form = { vorlage: tpl.id, params, schenkel: toSchenkel(tpl, params) };
  }, { fields: true });
  // gleich die Masse eintippen: erstes Feld wählen, der Browser rollt es ins Bild (nur mit Maus – auf Touch nicht
  // ungefragt die Tastatur öffnen)
  if (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const first = (id === FREE_ID ? $('legsTable') : $('paramFields')).querySelector('input');
    if (first) { first.focus(); first.select(); }
  }
}

function dsOptions(selected) {
  const list = DIAMETERS.includes(selected) ? DIAMETERS : [...DIAMETERS, selected].sort((a, b) => a - b);
  return list.map((d) => `<option value="${d}"${d === selected ? ' selected' : ''}>${d}</option>`).join('');
}

// Felder des Entwurfs aus dem Zustand füllen (nach Kachelwahl, Laden, Ziehen, Rückgängig)
// force: auch das Feld mit dem Fokus neu füllen (nach Hinzufügen, Verwerfen, Positionswechsel – sonst stünde dort der
// alte Text, während der Entwurf schon leer ist)
// Meldung zu einer ungültigen Eingabe im Entwurf (draft.roh, E-2/E-4): Feld, Wert, erlaubter Bereich
function rohMeldung(d, key) {
  const text = rohText(d, key) ?? '';
  const [art, k] = key.split(':');
  if (key === 'pos') return `Pos. «${text}»: eine ganze Zahl von 1 bis 99999 – leer lassen für die nächste Nummer.`;
  if (key === 'rolleMm') return `Eigener Rollen-Ø «${text}»: in mm von ${ROLL_MM.min} bis ${ROLL_MM.max}.`;
  if (art === 'leg') return legLengthCheck(text, Number(k) + 1).error || `Schenkel ${Number(k) + 1} «${text}» ist ungültig.`;
  if (art === 'ang') return angleCheck(text, { label: `Winkel nach Schenkel ${Number(k) + 1}` }).error || `Winkel «${text}» ist ungültig.`;
  const tpl = templateById(d.form.vorlage);
  const def = tpl && tpl.params.find((p) => p.key === k);
  if (def && def.kind === 'angle') return angleCheck(text, { label: def.label, min: def.min, max: def.max }).error || `${def.label} «${text}» ist ungültig.`;
  return `${def ? def.label : 'Mass'} «${text}»: Länge in cm von 1 bis ${LIMITS.laenge / 10}.`;
}

function renderDraftFields({ force = false } = {}) {
  const d = state.draft;
  const typing = (el) => !force && document.activeElement === el;
  const plain = (el) => { el.classList.remove('invalid'); el.title = ''; };
  if (!keepBendPop) closeBendPopover(); // andere Position, Vorlage, Rückgängig …
  const editing = Boolean(state.editingId);
  $('posTitle').textContent = editing ? `Position ${d.pos} bearbeiten` : 'Neue Position';
  $('addButton').textContent = editing ? 'Übernehmen' : 'Hinzufügen';
  $('addButton').title = editing ? 'Änderung in die Liste übernehmen (Strg+Enter)' : 'Position zur Liste hinzufügen (Strg+Enter)';
  $('saveAsNewButton').hidden = !editing;
  $('cancelEditButton').hidden = !editing;
  $('posCard').classList.toggle('editing', editing);
  // ungültige Eingabe (draft.roh, auch nach dem Neuladen) bleibt rot mit ihrer Meldung (E-2)
  const rohFeld = (el, key, wert) => {
    const t = rohText(d, key);
    el.value = t ?? wert;
    el.classList.toggle('invalid', t !== null);
    el.title = t !== null ? rohMeldung(d, key) : '';
  };
  if (!typing($('posInput'))) rohFeld($('posInput'), 'pos', d.pos ?? '');
  if (!typing($('stkInput'))) {
    const stk = stkFieldText(d); // ungültige Eingabe (auch nach dem Neuladen) bleibt rot mit ihrer Meldung
    $('stkInput').value = stk.text;
    $('stkInput').classList.toggle('invalid', Boolean(stk.error));
    $('stkInput').title = stk.error;
  }
  if (!typing($('formTextInput'))) { $('formTextInput').value = formText(d.form.schenkel); $('formTextInput').classList.remove('invalid'); }
  $('dsSelect').innerHTML = dsOptions(d.ds);
  const customRoll = isCustomRoll(d.rolle);
  $('rolleSelect').value = customRoll ? 'eigen' : d.rolle;
  $('rolleMmLabel').hidden = !customRoll;
  if (!typing($('rolleMm'))) { if (customRoll) rohFeld($('rolleMm'), 'rolleMm', String(d.rolle)); else { $('rolleMm').value = ''; plain($('rolleMm')); } }
  renderBendRolls(true);
  if (!typing($('bemInput'))) $('bemInput').value = d.bemerkung || '';
  const tpl = templateById(d.form.vorlage);
  $('freeForm').hidden = Boolean(tpl);
  $('paramFields').hidden = !tpl;
  if (tpl) {
    $('paramFields').dataset.tpl = tpl.id;
    $('paramFields').innerHTML = tpl.params.map((p) => {
      const value = d.form.params ? d.form.params[p.key] : p.def;
      if (p.kind === 'angle' && p.choices) {
        return `<label>${esc(p.label)}<select data-param="${p.key}">${p.choices.map((c) => `<option value="${c}"${Number(value) === c ? ' selected' : ''}>${c}°</option>`).join('')}</select></label>`;
      }
      const unit = p.kind === 'angle' ? '°' : 'cm';
      const shown = p.kind === 'angle' ? String(value) : cmText(value);
      const roh = rohText(d, `param:${p.key}`);
      return `<label>${esc(p.label)} <small>${unit}</small><input type="text" inputmode="decimal" data-param="${p.key}" value="${esc(roh ?? shown)}"${roh !== null ? ` class="invalid" title="${esc(rohMeldung(d, `param:${p.key}`))}"` : ''}></label>`;
    }).join('');
  } else {
    $('paramFields').dataset.tpl = '';
    renderLegsTable();
  }
  renderPalette();
}

// beim Ziehen: nur die Werte der Parameterfelder bzw. die Schenkeltabelle nachführen (Palette, Ø und Felder bleiben)
function syncFormFieldValues() {
  const d = state.draft;
  if (document.activeElement !== $('formTextInput')) $('formTextInput').value = formText(d.form.schenkel);
  const tpl = templateById(d.form.vorlage);
  const fieldsTpl = $('paramFields').dataset.tpl || '';
  if (!tpl) {
    if ($('freeForm').hidden) renderDraftFields(); else renderLegsTable();
    return;
  }
  if (fieldsTpl !== tpl.id || !$('freeForm').hidden) {
    renderDraftFields();
    return;
  }
  $('paramFields').querySelectorAll('[data-param]').forEach((el) => {
    const p = tpl.params.find((x) => x.key === el.dataset.param);
    const value = d.form.params ? d.form.params[p.key] : p.def;
    const roh = rohText(d, `param:${p.key}`);
    el.value = roh ?? (p.kind === 'angle' ? String(value) : cmText(value));
    el.classList.toggle('invalid', roh !== null);
    el.title = roh !== null ? rohMeldung(d, `param:${p.key}`) : '';
  });
}

// Zeile «Biegerollen je Biegung»: für jede Biegung «wie Position», d3, d1, d2 oder eigener Ø (R am Schenkel davor).
// Nur neu aufbauen, wenn sich Biegungen oder Rollen geändert haben und kein Feld darin den Fokus hat.
let bendRollsKey = '';
function renderBendRolls(force = false) {
  const d = state.draft;
  const legs = d.form.schenkel;
  const bent = legs.map((s, i) => ({ s, i })).filter(({ s, i }) => i < legs.length - 1 && Number(s.L) > 0 && Math.abs(Number(s.A) || 0) >= 0.5);
  const key = JSON.stringify([d.rolle, d.ds, bent.map(({ s, i }) => [i, s.A, s.R ?? null])]);
  const box = $('bendRollFields');
  if (!force && key === bendRollsKey) return;
  if (box.contains(document.activeElement) && !force) return;
  bendRollsKey = key;
  $('bendRolls').hidden = !bent.length;
  if (bent.some(({ s }) => s.R !== undefined && s.R !== null)) $('bendRolls').open = true;
  const focused = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset : null;
  box.innerHTML = bent.map(({ s, i }, k) => {
    const R = s.R ?? null;
    const custom = isCustomRoll(R);
    const val = R === null ? '' : custom ? 'eigen' : R;
    const opt = (v, label) => `<option value="${v}"${val === v ? ' selected' : ''}>${label}</option>`;
    return `<label class="bend-roll${R !== null ? ' own' : ''}" data-bend-row="${i}">Biegung ${k + 1} <small>${esc(String(Math.abs(Number(s.A))))}°</small>`
      + `<select data-bend-roll="${i}" aria-label="Biegerolle Biegung ${k + 1}">${opt('', `wie Position (${esc(rollLabel(d.rolle))})`)}${opt('d3', 'd3')}${opt('d1', 'd1')}${opt('d2', 'd2')}${opt('eigen', 'eigener Ø …')}</select>`
      + `<input type="text" inputmode="numeric" data-bend-mm="${i}" value="${custom ? R : ''}" placeholder="mm" aria-label="Rollen-Ø Biegung ${k + 1} in mm"${custom ? '' : ' hidden'}></label>`;
  }).join('');
  if (focused) {
    const again = focused.bendRoll !== undefined ? box.querySelector(`[data-bend-roll="${focused.bendRoll}"]`) : box.querySelector(`[data-bend-mm="${focused.bendMm}"]`);
    if (again) again.focus();
  }
}

// ---------- Biegung direkt in der Skizze: genauer Winkel und Biegerolle ----------
// Klick (ohne Ziehen) auf einen orangen Winkelgriff bzw. auf eine Rollenscheibe öffnet ein kleines Feld an der Biegung.
// Es bleibt offen, solange man darin arbeitet; Klick daneben, Esc, Ziehen oder ein Wechsel der Position schliesst es.
let bendPop = null; // { i, el }
let dragMark = null; // Verlauf beim Anfassen eines Griffs (für ein abgebrochenes Ziehen)
let keepBendPop = false; // true, während das Feld selbst den Entwurf ändert

function closeBendPopover() {
  if (!bendPop) return;
  bendPop.el.remove();
  bendPop = null;
}

// Nummer i in der Skizze (nur Schenkel mit L > 0, wie cleanLegs) → Index im Entwurf, der beim Tippen in der
// Schenkeltabelle auch Schenkel mit 0 haben kann
function rawLegIndex(i, schenkel = state.draft.form.schenkel) {
  for (let j = 0, k = -1; j < schenkel.length; j++) if (Number(schenkel[j] && schenkel[j].L) > 0 && ++k === i) return j;
  return -1;
}

// Biegung i als Rolle setzen: '' = wie Position, d3/d1/d2 oder Zahl (mm)
function setBendRoll(i, value) {
  changeDraft((d) => {
    const leg = d.form.schenkel[rawLegIndex(i, d.form.schenkel)];
    if (!leg) return;
    if (value === '' || value === null) delete leg.R;
    else leg.R = value;
  });
  renderBendRolls(true);
}

// Nummer der Biegung wie in der Zeile «Biegerollen» und im Kurztext (B1, B2 …)
function bendNumber(legs, i) {
  let k = 0;
  for (let j = 0; j <= i && j < legs.length - 1; j++) if (Number(legs[j].L) > 0 && Math.abs(Number(legs[j].A) || 0) >= 0.5) k++;
  return k;
}

// Lage eines Elements in der Skizzenkarte, in den Pixeln von style.left/top/width. Die App vergrössert mit CSS-Zoom
// auf <html> (A−/A+): getBoundingClientRect liefert dann sichtbare Pixel, style-Werte zählen ungezoomt – ohne
// Umrechnung läge ein Feld bei jeder Stufe ausser 100 % neben der Zahl.
function rectInCard(el) {
  const card = $('sketchCard');
  const c = card.getBoundingClientRect();
  const z = card.offsetWidth ? c.width / card.offsetWidth : 1;
  const r = el.getBoundingClientRect();
  return {
    left: (r.left - c.left) / z - card.clientLeft,
    top: (r.top - c.top) / z - card.clientTop,
    width: r.width / z,
    height: r.height / z,
    cardWidth: card.clientWidth,
    cardHeight: card.clientHeight,
  };
}

function positionBendPopover() {
  if (!bendPop) return;
  const grip = $('sketchBox').querySelector(`[data-drag="ang"][data-bend="${bendPop.i}"]`) || $('sketchBox').querySelector(`[data-roll-bend="${bendPop.i}"]`);
  if (!grip) { closeBendPopover(); return; }
  const el = bendPop.el;
  if (getComputedStyle(el).position === 'static') { el.style.left = ''; el.style.top = ''; return; } // Handy: unter der Skizze
  const g = rectInCard(grip);
  const bar = $('sketchBox').querySelector('path.bar');
  const f = bar ? rectInCard(bar) : g; // Umriss der Form
  const w = el.offsetWidth || 300;
  const h = el.offsetHeight || 150;
  const W = g.cardWidth;
  const H = g.cardHeight;
  const gx = g.left + g.width / 2;
  const gy = g.top + g.height / 2;
  // Kandidaten neben dem Griff und neben der Form; gewählt wird der, der Form und Griff am wenigsten verdeckt
  // (bei Gleichstand der nächste am Griff) – immer ganz in der Karte
  const cands = [
    [g.left + g.width + 10, g.top - 8], [g.left - w - 10, g.top - 8],
    [g.left + g.width + 10, g.top + g.height - h + 8], [g.left - w - 10, g.top + g.height - h + 8],
    [f.left + f.width + 10, gy - h / 2], [f.left - w - 10, gy - h / 2],
    [gx - w / 2, f.top + f.height + 10], [gx - w / 2, f.top - h - 10],
  ];
  const overlap = (x, y, r) => Math.max(0, Math.min(x + w, r.left + r.width) - Math.max(x, r.left)) * Math.max(0, Math.min(y + h, r.top + r.height) - Math.max(y, r.top));
  let best = null;
  for (const [x0, y0] of cands) {
    const x = Math.max(8, Math.min(W - w - 8, x0));
    const y = Math.max(8, Math.min(H - h - 8, y0));
    const score = overlap(x, y, f) + 20 * overlap(x, y, { left: g.left - 6, top: g.top - 6, width: g.width + 12, height: g.height + 12 }) + Math.hypot(x + w / 2 - gx, y + h / 2 - gy) * 0.5;
    if (!best || score < best.score) best = { x, y, score };
  }
  el.style.left = `${Math.round(best.x)}px`;
  el.style.top = `${Math.round(best.y)}px`;
}

// Werte im offenen Feld nachführen (ohne Felder anzufassen, in denen gerade getippt wird)
function updateBendPopover() {
  if (!bendPop) return;
  const { i, el } = bendPop;
  const d = state.draft;
  const legs = cleanLegs(d.form.schenkel);
  const leg = legs[i];
  if (!leg || i >= legs.length - 1 || !(Math.abs(Number(leg.A) || 0) >= 0.5)) { closeBendPopover(); return; }
  const R = leg.R ?? null;
  const cur = R === null ? '' : isCustomRoll(R) ? 'eigen' : R;
  el.querySelector('.bp-title').textContent = `Biegung ${bendNumber(legs, i)}`;
  el.querySelectorAll('[data-roll]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.roll === cur)));
  el.querySelector('[data-roll=""]').textContent = `wie Position (${rollLabel(d.rolle)})`;
  const angle = el.querySelector('.bp-angle');
  if (document.activeElement !== angle) { angle.value = String(Math.abs(Number(leg.A))); angle.classList.remove('invalid'); }
  const mmRow = el.querySelector('.bp-mm');
  mmRow.hidden = cur !== 'eigen';
  const mm = mmRow.querySelector('input');
  if (document.activeElement !== mm) mm.value = isCustomRoll(R) ? String(R) : '';
  const eff = legRoll(leg, d.rolle);
  el.querySelector('.bp-info').textContent = `Rollen-Ø ${Math.round(rollDiameter(d.ds, eff))} mm${R !== null ? ' · eigene Rolle dieser Biegung (Bearbeitungsgrad S)' : ''}`;
  positionBendPopover();
}

function openBendPopover(i) {
  closeBendPopover();
  const legs = cleanLegs(state.draft.form.schenkel);
  if (!legs[i] || i >= legs.length - 1) return;
  const el = document.createElement('div');
  el.className = 'bend-pop';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="bp-head"><strong class="bp-title"></strong>`
    + `<label class="bp-angle-label">Winkel <input type="text" inputmode="decimal" class="bp-angle" aria-label="Winkel dieser Biegung in Grad" title="Winkel in Grad; bleibt auf derselben Seite (mit + oder − davor: diese Seite)"> °</label>`
    + `<button type="button" class="icon bp-close" title="Schliessen (Esc)" aria-label="Schliessen">✕</button></div>`
    + `<div class="bp-rolls" role="group" aria-label="Biegerolle dieser Biegung">`
    + `<button type="button" data-roll=""></button><button type="button" data-roll="d3">d3</button><button type="button" data-roll="d1">d1</button><button type="button" data-roll="d2">d2</button><button type="button" data-roll="eigen">Ø …</button></div>`
    + `<label class="bp-mm" hidden>Rollen-Ø <input type="text" inputmode="numeric" aria-label="Rollendurchmesser in mm"> mm</label>`
    + `<p class="bp-info"></p>`;
  $('sketchCard').appendChild(el);
  bendPop = { i, el };
  el.setAttribute('aria-label', `Biegung ${bendNumber(legs, i)}: Winkel und Biegerolle`);
  const withKeep = (fn) => { keepBendPop = true; try { fn(); } finally { keepBendPop = false; } updateBendPopover(); };
  // Rolle
  el.querySelector('.bp-rolls').addEventListener('click', (event) => {
    const b = event.target.closest('[data-roll]');
    if (!b) return;
    const leg = cleanLegs(state.draft.form.schenkel)[i];
    if (!leg) return;
    if (b.dataset.roll === 'eigen') {
      const start = isCustomRoll(leg.R) ? leg.R : sanitizeRoll(Math.round(rollDiameter(state.draft.ds, legRoll(leg, state.draft.rolle))), 48);
      withKeep(() => setBendRoll(i, start));
      const mm = el.querySelector('.bp-mm input');
      mm.focus();
      mm.select();
      return;
    }
    withKeep(() => setBendRoll(i, b.dataset.roll));
  });
  el.querySelector('.bp-mm input').addEventListener('input', (event) => {
    const r = sanitizeRoll(event.target.value, null);
    event.target.classList.toggle('invalid', r === null);
    if (r === null) return;
    withKeep(() => changeDraft((d) => { const j = rawLegIndex(i, d.form.schenkel); if (j >= 0) d.form.schenkel[j].R = r; }, { key: `bendMm:${i}` }));
    renderBendRolls(true);
  });
  // genauer Winkel: Enter oder Verlassen; ohne Vorzeichen bleibt die Seite der Biegung
  const angle = el.querySelector('.bp-angle');
  const applyAngle = () => {
    const txt = angle.value.trim().replace('°', '');
    const v = parseNumber(txt);
    const leg = cleanLegs(state.draft.form.schenkel)[i];
    if (!leg) return;
    if (!Number.isFinite(v) || v === null || Math.abs(v) < 1 || Math.abs(v) > 180) { angle.classList.add('invalid'); return; }
    const cur = Number(leg.A) || 0;
    const A = /^[+-]/.test(txt) ? v : (cur < 0 ? -Math.abs(v) : Math.abs(v));
    if (A === cur) { angle.classList.remove('invalid'); return; }
    withKeep(() => changeDraft((d) => { d.form = applyBendAngle(d.form, i, A); }, { fields: true }));
    angle.classList.remove('invalid');
    if (document.activeElement === angle) angle.select();
  };
  angle.addEventListener('change', applyAngle);
  angle.addEventListener('input', () => angle.classList.remove('invalid'));
  angle.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) { event.preventDefault(); applyAngle(); }
  });
  el.querySelector('.bp-close').addEventListener('click', () => { closeBendPopover(); $('sketchBox').focus({ preventScroll: true }); });
  el.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); closeBendPopover(); $('sketchBox').focus({ preventScroll: true }); }
  });
  updateBendPopover();
  if (getComputedStyle(el).position === 'static') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  // mit Maus gleich tippen können; auf Touch nicht (die Bildschirmtastatur würde die Skizze verdecken)
  if (!(window.matchMedia && window.matchMedia('(hover: none)').matches)) {
    angle.focus({ preventScroll: true });
    angle.select();
  }
}

function initBendPopover() {
  // Klick daneben schliesst (ein anderer Winkelgriff öffnet danach sein eigenes Feld); ein getippter Winkel gilt
  // vorher noch (blur → change), auch beim Klick auf «Übernehmen»
  document.addEventListener('pointerdown', (event) => {
    if (!bendPop || bendPop.el.contains(event.target)) return;
    if (bendPop.el.contains(document.activeElement)) document.activeElement.blur();
    closeBendPopover();
  }, true);
  // Rollenscheibe (mit «Biegerolle zeigen») anklicken
  $('sketchBox').addEventListener('click', (event) => {
    const disc = event.target.closest('[data-roll-bend]');
    if (disc) openBendPopover(Number(disc.dataset.rollBend));
  });
  window.addEventListener('resize', () => positionBendPopover());
}

// ---------- Masse und Winkel direkt in der Skizze eintippen ----------
// Zahl in der Skizze antippen: an ihrer Stelle erscheint ein Eingabefeld (Masse in cm, Winkel in Grad, auch als
// Rechnung «32+5»). Enter oder Verlassen übernimmt, Esc bricht ab, Tab / Umschalt+Tab springt zur nächsten Zahl
// entlang des Stabs. Ein Winkel bleibt auf seiner Seite (mit + oder − davor: diese Seite).
let inlineEdit = null; // { kind: 'len' | 'ang', index, el, done }

const editSelector = (kind, index) => (kind === 'len' ? `[data-edit="len"][data-leg="${index}"]` : `[data-edit="ang"][data-bend="${index}"]`);
const editOrder = (kind, index) => index * 2 + (kind === 'ang' ? 1 : 0); // Schenkel, dann Winkel danach, …

function closeInlineEdit() {
  if (!inlineEdit) return;
  const { el } = inlineEdit;
  inlineEdit.done = true;
  inlineEdit = null;
  el.remove();
}

function placeInlineEdit() {
  if (!inlineEdit) return;
  const hit = $('sketchBox').querySelector(editSelector(inlineEdit.kind, inlineEdit.index));
  if (!hit) { closeInlineEdit(); return; }
  // genau über der Zahl (etwas grösser, damit sie ganz verdeckt ist), Schrift passend zur Pille
  const r = rectInCard(hit);
  const h = Math.max(28, r.height + 4);
  const w = Math.max(60, r.width + 12);
  const el = inlineEdit.el;
  el.style.left = `${Math.round(r.left + r.width / 2 - w / 2)}px`;
  el.style.top = `${Math.round(r.top + r.height / 2 - h / 2)}px`;
  el.style.width = `${Math.round(w)}px`;
  el.style.height = `${Math.round(h)}px`;
  el.style.fontSize = `${Math.max(13, Math.round(h * 0.56))}px`;
}

// übernehmen; false = Eingabe ungültig (Feld bleibt offen und rot)
function commitInlineEdit() {
  if (!inlineEdit) return true;
  const { kind, index, el } = inlineEdit;
  const txt = el.value.trim().replace(/°|cm/g, '').trim();
  const leg = cleanLegs(state.draft.form.schenkel)[index];
  const v = evalExpr(txt);
  if (!leg || v === null) { closeInlineEdit(); return true; } // leer: nichts ändern
  if (kind === 'len') {
    if (!Number.isFinite(v) || v < 1 || v * 10 > LIMITS.laenge) { el.classList.add('invalid'); return false; }
    const L = Math.round(v * 10);
    closeInlineEdit();
    if (L !== Number(leg.L)) changeDraft((d) => { d.form = applyLegLength(d.form, index, L); }, { fields: true });
    return true;
  }
  if (!Number.isFinite(v) || Math.abs(v) < 1 || Math.abs(v) > 180) { el.classList.add('invalid'); return false; }
  const cur = Number(leg.A) || 0;
  const A = /^[+-]/.test(txt) ? v : (cur < 0 ? -Math.abs(v) : Math.abs(v));
  closeInlineEdit();
  if (A !== cur) changeDraft((d) => { d.form = applyBendAngle(d.form, index, A); }, { fields: true });
  return true;
}

function openInlineEdit(kind, index) {
  if (inlineEdit) closeInlineEdit();
  closeBendPopover();
  const leg = cleanLegs(state.draft.form.schenkel)[index];
  if (!leg || !$('sketchBox').querySelector(editSelector(kind, index))) return;
  const el = document.createElement('input');
  el.type = 'text';
  el.className = `inline-edit${kind === 'ang' ? ' ang' : ''}`;
  el.inputMode = 'decimal';
  el.autocomplete = 'off';
  el.spellcheck = false;
  el.value = kind === 'len' ? cmText(leg.L) : String(Math.abs(Number(leg.A)));
  el.setAttribute('aria-label', kind === 'len' ? `Schenkel ${index + 1} in cm` : `Winkel nach Schenkel ${index + 1} in Grad`);
  el.title = kind === 'len' ? 'Aussenmass in cm – Enter übernimmt, Esc bricht ab, Tab: nächste Zahl' : 'Winkel in Grad (Seite bleibt; mit + oder − davor wählbar) – Enter übernimmt, Esc bricht ab';
  $('sketchCard').appendChild(el);
  const me = { kind, index, el, done: false };
  inlineEdit = me;
  placeInlineEdit();
  el.focus({ preventScroll: true });
  el.select();
  el.addEventListener('input', () => el.classList.remove('invalid'));
  el.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (commitInlineEdit()) $('sketchBox').focus({ preventScroll: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeInlineEdit();
      $('sketchBox').focus({ preventScroll: true });
    } else if (event.key === 'Tab') {
      event.preventDefault();
      const from = editOrder(kind, index);
      if (!commitInlineEdit()) return;
      // nächste Zahl in der neu gezeichneten Skizze (rundum)
      const targets = [...$('sketchBox').querySelectorAll('[data-edit]')]
        .map((t) => ({ kind: t.dataset.edit, index: Number(t.dataset.edit === 'len' ? t.dataset.leg : t.dataset.bend) }))
        .map((t) => ({ ...t, key: editOrder(t.kind, t.index) }))
        .sort((a, b) => a.key - b.key);
      if (!targets.length) return;
      const next = event.shiftKey
        ? ([...targets].reverse().find((t) => t.key < from) || targets[targets.length - 1])
        : (targets.find((t) => t.key > from) || targets[0]);
      openInlineEdit(next.kind, next.index);
    }
  });
  // Klick daneben: übernehmen (ungültig: verwerfen)
  el.addEventListener('blur', () => {
    if (me.done) return;
    if (!commitInlineEdit()) closeInlineEdit();
  });
}

function initInlineEdit() {
  $('sketchBox').addEventListener('click', (event) => {
    const hit = event.target.closest('[data-edit]');
    if (!hit) return;
    openInlineEdit(hit.dataset.edit, Number(hit.dataset.edit === 'len' ? hit.dataset.leg : hit.dataset.bend));
  });
  window.addEventListener('resize', () => placeInlineEdit());
}

// ---------- Schnelleingabe, Auswahl, Kopieren und Einfügen ----------
// Schnelleingabe «4 Ø12 45-15-54-50 untere Lage» + Enter legt eine Position an (der Entwurf im Editor bleibt).
// Auswahl über die Kästchen links (Umschalt-Klick = Bereich): Ø setzen, Stk. vervielfachen, Bemerkung setzen,
// duplizieren, kopieren, löschen. Kopiert wird als Tabelle (Tabulator, auch für Excel); innerhalb der App bleiben
// Biegerollen und Vorlagen genau erhalten. Einfügen mit Strg+V (ausserhalb von Textfeldern) oder «Einfügen».
state.picked = new Set();
state.clip = null; // { tsv, positions } – zuletzt in der App kopiert
let lastPick = null;

function pickedPositions() {
  return liste().positionen.filter((p) => state.picked.has(p.id));
}

function renderSelBar() {
  const ids = new Set(liste().positionen.map((p) => p.id));
  for (const id of [...state.picked]) if (!ids.has(id)) state.picked.delete(id);
  const n = state.picked.size;
  $('selBar').hidden = n === 0;
  $('selCount').textContent = n === 1 ? '1 Position' : `${n} Positionen`;
  const all = $('posTable').querySelector('#pickAll');
  if (all) {
    all.checked = n > 0 && n === ids.size;
    all.indeterminate = n > 0 && n < ids.size;
  }
  $('posTable').querySelectorAll('tr[data-id]').forEach((tr) => {
    const on = state.picked.has(tr.dataset.id);
    tr.classList.toggle('row-picked', on);
    const box = tr.querySelector('.row-pick');
    if (box) box.checked = on;
  });
}

// neue Positionen ans Ende der Liste (neue ids, fortlaufende Nummern); ausgewählt danach. Ergebnis { n, cut }:
// n eingefügt, cut wegen der Grenze nicht – die Meldung macht der Aufrufer (eine statt mehrerer, die sich überschreiben)
function appendPositions(list, { select = true } = {}) {
  const l = liste();
  const room = LIMITS.positionen - l.positionen.length;
  if (room <= 0) return { n: 0, cut: list.length };
  const items = list.slice(0, room);
  const added = [];
  changeModel((m) => {
    const target = m.projekt.listen[state.listIndex];
    for (const p of items) {
      const pos = sanitizePosition({ ...clone(p), id: newId(), pos: nextPos(target) }, target.positionen.length);
      target.positionen.push(pos);
      added.push(pos.id);
    }
  });
  if (select) {
    state.picked = new Set(added);
    renderSelBar();
  }
  // Blitzen nur für die letzten Zeilen (flash misst jede Zeile einzeln – bei Hunderten friert die Seite sonst ein)
  const rows = added.slice(-12).map((id) => document.querySelector(`#posTable tr[data-id="${id}"]`)).filter(Boolean);
  if (rows.length) { flash(rows); if (select) rows[rows.length - 1].scrollIntoView({ block: 'nearest' }); }
  return { n: added.length, cut: list.length - items.length };
}
const cutNote = (cut) => (cut ? ` – ${cut} nicht, höchstens ${LIMITS.positionen} Positionen pro Liste` : '');

function copyPicked() {
  const list = pickedPositions();
  if (!list.length) return null;
  const tsv = positionsToTsv(list);
  state.clip = { tsv, positions: clone(list) };
  return tsv;
}

function pasteText(text) {
  if (isMatList()) { toast('Positionen lassen sich nur in eine Stabliste einfügen – diese Liste ist eine Mattenliste.'); return; }
  if (!text || !text.trim()) { toast('Die Zwischenablage ist leer.'); return; }
  let list;
  let notes = [];
  if (state.clip && text.replace(/\r\n/g, '\n').trim() === state.clip.tsv.replace(/\r\n/g, '\n').trim()) {
    list = clone(state.clip.positions); // aus der App: genau gleich (Biegerollen je Biegung, Vorlagen)
  } else {
    const r = tsvToPositions(text);
    if (!r.positions.length) { toast(`Nichts eingefügt: ${r.errors[0] || 'keine Positionen erkannt'}. Erwartet: Tabelle mit Kopfzeile (Stk., Ø, Form …) oder ohne Kopf die Spalten Pos., Stk., Ø, Form (z. B. 45/90-15/-90-50), Rolle, Bemerkung.`, 9000); return; }
    list = r.positions;
    notes = [
      r.errors.length ? `${r.errors.length} Zeile${r.errors.length === 1 ? '' : 'n'} übersprungen (${r.errors.slice(0, 2).join('; ')}${r.errors.length > 2 ? ' …' : ''})` : '',
      r.warnings.length ? `Hinweis: ${r.warnings[0]}${r.warnings.length > 1 ? ` (und ${r.warnings.length - 1} weitere)` : ''}` : '',
    ].filter(Boolean);
    if (r.errors.length || r.warnings.length) console.info('Einfügen:', [...r.errors, ...r.warnings].join('\n'));
  }
  const { n, cut } = appendPositions(list);
  if (!n) { toast(`Nichts eingefügt${cutNote(cut)}.`); return; }
  toast([`${n} Position${n === 1 ? '' : 'en'} eingefügt${cutNote(cut)} – Strg+Z macht es rückgängig.`, ...notes].join(' · '), notes.length || cut ? 12000 : 3200);
}

// Änderung an den ausgewählten Positionen; der Entwurf einer davon bearbeiteten Position zieht mit
function changePicked(mutate) {
  const ids = new Set(state.picked);
  const editing = Boolean(state.editingId && ids.has(state.editingId));
  changeModel((m) => {
    for (const p of m.projekt.listen[state.listIndex].positionen) if (ids.has(p.id)) mutate(p);
    if (editing) mutate(state.draft); // im selben Schritt: Rückgängig und der Rand «geändert» passen zusammen
  });
  if (editing) { renderDraftFields(); renderDraftViews(); }
  renderSelBar();
}

function initPicking() {
  const table = $('posTable');
  // Kästchen: einzeln, mit Umschalt einen Bereich; Kopfkästchen = alle
  table.addEventListener('click', (event) => {
    const box = event.target.closest('.row-pick');
    if (!box) return;
    const ids = liste().positionen.map((p) => p.id);
    const id = box.closest('tr[data-id]').dataset.id;
    const i = ids.indexOf(id);
    if (event.shiftKey && lastPick !== null && ids[lastPick]) {
      const [a, b] = [Math.min(lastPick, i), Math.max(lastPick, i)];
      for (let k = a; k <= b; k++) { if (box.checked) state.picked.add(ids[k]); else state.picked.delete(ids[k]); }
    } else if (box.checked) {
      state.picked.add(id);
    } else {
      state.picked.delete(id);
    }
    lastPick = i;
    renderSelBar();
  });
  table.addEventListener('change', (event) => {
    if (event.target.id !== 'pickAll') return;
    state.picked = event.target.checked ? new Set(liste().positionen.map((p) => p.id)) : new Set();
    renderSelBar();
  });
  $('selDs').addEventListener('change', () => {
    const ds = Number($('selDs').value);
    if (ds > 0) changePicked((p) => { p.ds = ds; });
    $('selDs').value = '';
  });
  $('selStk').addEventListener('change', () => {
    const f = Number($('selStk').value);
    if (f > 0) changePicked((p) => { p.stk = Math.min(LIMITS.stk, Math.max(0, Math.round(p.stk * f))); });
    $('selStk').value = '';
  });
  const applyBem = () => {
    const v = $('selBem').value.slice(0, 200);
    changePicked((p) => { p.bemerkung = v; });
    toast(v ? `Bemerkung «${v}» gesetzt.` : 'Bemerkung gelöscht.');
  };
  $('selBemApply').addEventListener('click', applyBem);
  $('selBem').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); applyBem(); } });
  $('selDup').addEventListener('click', () => {
    const { n, cut } = appendPositions(pickedPositions());
    toast(n ? `${n} Position${n === 1 ? '' : 'en'} dupliziert (am Ende der Liste, ausgewählt)${cutNote(cut)}.` : `Nichts dupliziert${cutNote(cut)}.`, cut ? 8000 : 3200);
  });
  $('selCopy').addEventListener('click', async () => {
    const tsv = copyPicked();
    if (!tsv) return;
    try {
      await navigator.clipboard.writeText(tsv);
      toast(`${state.clip.positions.length} Position${state.clip.positions.length === 1 ? '' : 'en'} kopiert – mit Strg+V hier oder in einer anderen Liste einfügen, auch in Excel.`, 5000);
    } catch {
      toast('Kopieren in die Zwischenablage ging nicht – mit Strg+C versuchen.');
    }
  });
  $('selDel').addEventListener('click', () => {
    const ids = new Set(state.picked);
    const n = ids.size;
    changeModel((m) => {
      const l = m.projekt.listen[state.listIndex];
      l.positionen = l.positionen.filter((p) => !ids.has(p.id));
      if (state.editingId && ids.has(state.editingId)) freshDraft();
    });
    state.picked = new Set();
    lastPick = null;
    renderSelBar();
    renderDraftFields();
    renderDraftViews();
    toast(`${n} Position${n === 1 ? '' : 'en'} gelöscht – Strg+Z holt sie zurück.`);
  });
  $('selNone').addEventListener('click', () => { state.picked = new Set(); renderSelBar(); });
  // Einfügen: Knopf (fragt der Browser evtl. nach) oder Strg+V ausserhalb von Textfeldern
  $('pasteButton').addEventListener('click', async () => {
    try {
      pasteText(await navigator.clipboard.readText());
    } catch {
      toast('Der Browser gibt die Zwischenablage hier nicht frei – mit Strg+V einfügen.');
    }
  });
  // Einfügen, Kopieren und Drucken wirken nur im Projekt – nicht auf der Übersicht «Projekte», unter der das zuletzt
  // offene Projekt verdeckt geladen bleibt
  document.addEventListener('paste', (event) => {
    if (!editorActive() || isTextField(document.activeElement) || document.querySelector('dialog[open]')) return;
    const text = event.clipboardData && event.clipboardData.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    pasteText(text);
  });
  // Strg+C mit Auswahl (und ohne markierten Text): Positionen kopieren
  document.addEventListener('copy', (event) => {
    if (!editorActive() || !state.picked.size || isTextField(document.activeElement) || String(window.getSelection && window.getSelection()).trim()) return;
    const tsv = copyPicked();
    if (!tsv) return;
    event.clipboardData.setData('text/plain', tsv);
    event.preventDefault();
    toast(`${state.clip.positions.length} Position${state.clip.positions.length === 1 ? '' : 'en'} kopiert.`);
  });
  // Schnelleingabe
  const quick = $('quickInput');
  const hint = () => {
    const txt = quick.value.trim();
    if (!txt) { $('quickHint').textContent = ''; quick.classList.remove('invalid'); return; }
    const r = parseQuickLine(txt, { stk: state.draft.stk, ds: state.draft.ds, rolle: state.draft.rolle });
    quick.classList.remove('invalid');
    if (r.error) { $('quickHint').textContent = r.error.startsWith('Masse fehlen') ? 'Masse fehlen noch (z. B. 45-15-54-50)' : `⚠ ${r.error}`; return; }
    const p = r.position;
    const tpl = templateById(p.form.vorlage);
    const fehler = checkPosition(p).find((m) => m.level === 'error');
    $('quickHint').textContent = `→ ${p.stk} Stk. · Ø ${p.ds}${p.rolle !== 'd3' ? ` · ${rollLabel(p.rolle)}` : ''} · ${tpl ? tpl.name : 'freie Form'} ${formTextFull(p.form.schenkel)}${p.bemerkung ? ` · «${p.bemerkung}»` : ''}${fehler ? ` · ⚠ ${fehler.text}` : ''}`;
  };
  quick.addEventListener('input', hint);
  quick.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation(); // Strg+Enter wie Enter: die getippte Zeile, nicht den Entwurf im Editor
    const r = parseQuickLine(quick.value, { stk: state.draft.stk, ds: state.draft.ds, rolle: state.draft.rolle });
    if (r.error) { quick.classList.add('invalid'); toast(r.error, 6000); return; }
    // Fehler (nicht herstellbar) wie im Editor: nicht anlegen (Gesamtprüfung 26.12.2026, G-6)
    const fehler = checkPosition(r.position).find((m) => m.level === 'error');
    if (fehler) { quick.classList.add('invalid'); toast(`Nicht angelegt: ${fehler.text}`, 8000); return; }
    const { n, cut } = appendPositions([r.position], { select: false });
    if (n) {
      quick.value = '';
      hint();
      const last = liste().positionen[liste().positionen.length - 1];
      // die Seite rollt nicht zur neuen Zeile (das Feld bliebe sonst ausser Sicht): Bestätigung hier
      if (last) $('quickHint').textContent = `✓ Pos. ${last.pos} angelegt (${last.stk} Stk. Ø ${last.ds}) – Strg+Z nimmt sie zurück.`;
    } else if (cut) {
      toast(`Eine Liste hat höchstens ${LIMITS.positionen} Positionen – für mehr eine zweite Liste anlegen.`, 6000);
    }
  });
}

// Betonvolumen im Listenkopf: Ergebnis der Rechnung und Bewehrungsgehalt der Liste gleich neben dem Feld
function renderBetonOut() {
  const out = $('betonOut');
  const l = liste();
  const v = betonM3(l.beton);
  out.classList.remove('warn');
  out.title = '';
  if (v === null) { out.textContent = ''; return; }
  if (Number.isNaN(v)) {
    // Zahl ausserhalb der Spanne oder gar keine Zahl («12a», «1 5»): verschiedene Meldungen (E-5)
    out.textContent = betonAusserhalb(l.beton) ? 'ungültig: über 0 bis 100\u00a0000\u00a0m³' : 'ungültig: keine Zahl'; // geschützt: «100 000 m³» bricht nicht um
    out.title = `Betonvolumen «${l.beton}»: Zahl in m³ über 0 bis 100 000 oder Rechnung wie 12.5×8×0.25 eingeben.`;
    out.classList.add('warn');
    return;
  }
  const g = listeGehalt(l);
  const hint = gehaltHinweis(g);
  out.textContent = `${isExpression(l.beton) ? `= ${fixed(v, 2)} m³ · ` : ''}${kgm3Text(g.kgm3)}`;
  out.title = `Stahl dieser Liste ${fixed(g.kg, 2)} kg / ${fixed(v, 2)} m³ Beton${hint ? ` – ${hint}` : ''}`;
  if (hint) out.classList.add('warn');
}

// ---------- Mehrere Listen pro Projekt ----------
// Projekt-Karte: alle Listen mit Positionen, Gewicht und Revision, Gesamtgewicht; neue Liste, Liste kopieren,
// Liste löschen. Gearbeitet wird immer in einer Liste (state.listIndex); Druck und Exporte gelten für sie.

function renderLists() {
  const all = state.model.projekt.listen;
  let total = 0;
  // Spalte kg/m³ erst, wenn eine Liste ein Betonvolumen hat (gehalt.js)
  const pg = projektGehalt(state.model.projekt);
  const withG = pg.mit > 0;
  const rows = all.map((l, i) => {
    const mat = l.art === 'matten';
    const s = mat ? summarizeMatten(l) : summarize(l);
    total += s.totalKg;
    const cur = i === state.listIndex;
    const g = withG ? listeGehalt(l, s.totalKg) : null;
    const gCell = !withG ? '' : g.ungueltig
      ? `<td class="num warn" title="${esc(`Betonvolumen «${l.beton}» ist ungültig (Zahl in m³ über 0 bis 100 000 oder Rechnung) – fehlt im Projektwert`)}">ungültig</td>`
      : `<td class="num${gehaltHinweis(g) ? ' warn' : ''}"${g.m3 ? ` title="${esc(`${fixed(g.kg, 2)} kg / ${fixed(g.m3, 2)} m³ Beton`)}"` : ''}>${g.kgm3 !== null ? fixed(g.kgm3, 1) : ''}</td>`;
    return `<tr data-list="${i}" class="${cur ? 'list-cur' : ''}" tabindex="0" title="${cur ? 'Offene Liste' : 'Liste öffnen'}">`
      + `<td class="list-mark">${cur ? '●' : ''}</td><td><span class="list-nr">${esc(l.listeNr || `Liste ${i + 1}`)}</span>${mat ? '<span class="list-art" title="Mattenliste">Matten</span>' : ''}</td><td>${esc(l.bauteil || '–')}</td>`
      + `<td class="num">${mat ? l.matten.length : l.positionen.length}</td><td class="num">${fixed(s.totalKg, 1)}</td>${gCell}<td class="num">${esc(l.rev || '')}</td><td class="list-status">${statusChip(l, i)}</td></tr>`;
  });
  const nAb = all.filter((l) => l.status === 'abgegeben').length;
  const nPos = all.reduce((n, l) => n + (l.art === 'matten' ? l.matten.length : l.positionen.length), 0);
  const ohne = pg.ohne ? ` – ${pg.ohne} Liste${pg.ohne === 1 ? '' : 'n'} ohne eigenes Volumen mitgezählt` : '';
  const pHint = gehaltHinweis(pg);
  const gFoot = withG ? `<td class="num${pHint ? ' warn' : ''}" title="${esc(`Projekt: ${fixed(pg.kg, 2)} kg Stahl aller Listen / ${fixed(pg.m3, 2)} m³ Beton${ohne}${pHint ? ` – ${pHint}` : ''}`)}">${fixed(pg.kgm3, 1)}</td>` : '';
  const nFalsch = pg.falsch.length;
  const falschText = nFalsch ? ` (${nFalsch === 1 ? 'ein\u00a0Betonvolumen' : `${nFalsch}\u00a0Betonvolumen`} ungültig)` : '';
  $('listsTable').innerHTML = `<thead><tr><th></th><th>Liste</th><th>Bauteil</th><th class="num">Pos.</th><th class="num">kg</th>${withG ? '<th class="num" title="Bewehrungsgehalt: kg Stahl je m³ Beton">kg/m³</th>' : ''}<th class="num">rev.</th><th>Status</th></tr></thead><tbody>${rows.join('')}</tbody>`
    + (all.length > 1 ? `<tfoot><tr><td></td><td colspan="2">Projekt total</td><td class="num">${nPos}</td><td class="num">${fixed(total, 1)}</td>${gFoot}<td></td><td class="list-status">${nAb ? `${nAb} von ${all.length} abgegeben` : ''}</td></tr></tfoot>` : '');
  renderBetonOut();
  // mit mehreren Listen aufgeklappt, solange man die Karte nicht selbst zugeklappt hat
  if (all.length > 1 && !$('projectCard').dataset.userToggled) $('projectCard').open = true;
  $('projectSummary').textContent = all.length > 1 ? `${all.length} Listen · ${fixed(total, 1)} kg${withG ? ` · ${kgm3Text(pg.kgm3)}${falschText}` : ''}` : '1 Liste';
  $('projectSummary').classList.toggle('has-warn', all.length > 1 && withG && Boolean(falschText));
  $('deleteListButton').disabled = all.length < 2;
  $('newListButton').disabled = all.length >= 50;
  $('newMatListButton').disabled = all.length >= 50;
  $('copyListButton').disabled = all.length >= 50;
}

async function openList(i) {
  if (i === state.listIndex || !state.model.projekt.listen[i]) return;
  if (!(await confirmDraft())) return;
  state.listIndex = i;
  state.picked = new Set();
  lastPick = null;
  freshDraft();
  committed(null, { draftOnly: true }); // Listenwechsel ändert das Projekt nicht («Geändert» bleibt)
  matUi.reset();
  renderAll();
  const l = liste();
  toast(`${l.art === 'matten' ? 'Mattenliste' : 'Liste'} ${l.listeNr || i + 1}${l.bauteil ? ` · ${l.bauteil}` : ''} geöffnet.`);
}

// neue Liste nach der offenen einfügen und öffnen; copy = Positionen und Zubehör der offenen Liste mitnehmen;
// art = 'matten' für eine leere Mattenliste
async function addList(copy, art = 'staebe') {
  if (!(await confirmDraft())) return;
  const cur = liste();
  // nächste freie Listen-Nr. (B-001.1 → B-001.2; gibt es die schon, B-001.3 …)
  const used = new Set(state.model.projekt.listen.map((l) => l.listeNr).filter(Boolean));
  let nr = nextListeNr(cur.listeNr);
  for (let k = 0; nr && used.has(nr) && k < 60; k++) nr = nextListeNr(nr);
  const fresh = createListe({ sorte: cur.sorte, planNr: cur.planNr, gez: cur.gez, gepr: cur.gepr, listeNr: nr, art: copy ? cur.art : art });
  if (copy) {
    fresh.bauteil = cur.bauteil ? `${cur.bauteil} (Kopie)` : '';
    fresh.liefertermin = cur.liefertermin;
    fresh.bemerkung = cur.bemerkung;
    fresh.positionen = cur.positionen.map((p) => ({ ...clone(p), id: newId() }));
    fresh.matten = cur.matten.map((m) => ({ ...clone(m), id: newId() }));
    fresh.zubehoer = cur.zubehoer.map((z) => ({ ...clone(z), id: newId() }));
  }
  const at = state.listIndex + 1;
  state.model.projekt.listen.splice(at, 0, sanitizeListe(fresh));
  state.listIndex = at;
  state.picked = new Set();
  lastPick = null;
  freshDraft();
  committed();
  matUi.reset();
  renderAll();
  $('listHeadCard').open = true;
  toast(copy ? 'Liste kopiert (ohne Revisionen) und geöffnet.' : fresh.art === 'matten' ? 'Neue Mattenliste angelegt – Matten gehören auf eine eigene Liste (RL 4.2.3). Listen-Nr. und Bauteil oben ergänzen.' : 'Neue Liste im Projekt angelegt – Listen-Nr. und Bauteil oben ergänzen.', 6000);
}

async function deleteList() {
  const all = state.model.projekt.listen;
  if (all.length < 2) return;
  if (!(await confirmDraft())) return;
  const l = liste();
  const n = l.art === 'matten' ? l.matten.length : l.positionen.length;
  const choice = await askChoice({
    title: `Liste ${l.listeNr || state.listIndex + 1} löschen?`,
    text: `${n === 0 ? 'Die Liste ist leer.' : `${n} Position${n === 1 ? '' : 'en'}${l.bauteil ? ` (${l.bauteil})` : ''} ${n === 1 ? 'geht' : 'gehen'} mit.`} Strg+Z holt die Liste zurück.`,
    choices: [{ value: 'del', label: 'Löschen', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
  });
  if (choice !== 'del') return;
  const i = state.listIndex;
  state.model.projekt.listen.splice(i, 1);
  state.listIndex = Math.max(0, i - 1);
  state.picked = new Set();
  lastPick = null;
  freshDraft();
  committed();
  matUi.reset();
  renderAll();
  const now = liste();
  toast(`Liste ${l.listeNr || i + 1} gelöscht – Strg+Z holt sie zurück. Offen: ${now.listeNr || state.listIndex + 1}${now.bauteil ? ` · ${now.bauteil}` : ''}.`, 5000);
}

function initLists() {
  $('listsTable').addEventListener('click', (event) => {
    const b = event.target.closest('[data-status-toggle]');
    if (b) { toggleIssued(Number(b.dataset.statusToggle)); return; }
    const tr = event.target.closest('tr[data-list]');
    if (tr) openList(Number(tr.dataset.list));
  });
  $('listsTable').addEventListener('keydown', (event) => {
    if (event.target.closest('[data-status-toggle]')) return; // Enter/Leertaste drückt den Knopf, öffnet nicht die Liste
    const tr = event.target.closest('tr[data-list]');
    if (tr && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openList(Number(tr.dataset.list)); }
  });
  $('projectCard').querySelector('summary').addEventListener('click', () => { $('projectCard').dataset.userToggled = '1'; });
  $('newListButton').addEventListener('click', () => addList(false));
  $('newMatListButton').addEventListener('click', () => addList(false, 'matten'));
  $('copyListButton').addEventListener('click', () => addList(true));
  $('deleteListButton').addEventListener('click', deleteList);
}

// Biegung i in der Zeile «Biegerollen» zeigen
function focusBendRoll(i) {
  renderBendRolls(true);
  const select = $('bendRollFields').querySelector(`[data-bend-roll="${i}"]`);
  if (!select) return;
  $('bendRolls').open = true;
  select.focus();
  select.closest('label').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderLegsTable() {
  const d = state.draft;
  const legs = d.form.schenkel;
  // ungültige Eingabe (draft.roh) bleibt rot mit ihrer Meldung (E-2)
  const feld = (key, wert) => { const t = rohText(d, key); return `value="${esc(t ?? wert)}"${t !== null ? ` class="invalid" title="${esc(rohMeldung(d, key))}"` : ''}`; };
  const rows = legs.map((s, i) => `<tr data-leg="${i}"><td class="label">${i + 1}</td><td><input type="text" inputmode="decimal" data-leg-l="${i}" ${feld(`leg:${i}`, cmText(s.L))} aria-label="Schenkel ${i + 1} in cm"></td><td class="unit">cm</td>`
    + `<td>${i < legs.length - 1 ? `<input type="text" inputmode="decimal" data-leg-a="${i}" ${feld(`ang:${i}`, String(s.A))} aria-label="Winkel nach Schenkel ${i + 1}">` : ''}</td><td class="unit">${i < legs.length - 1 ? '°' : ''}</td>`
    + `<td class="tools"><button type="button" class="icon" data-leg-del="${i}" title="Schenkel löschen" aria-label="Schenkel ${i + 1} löschen"${legs.length < 2 ? ' disabled' : ''}>✕</button></td></tr>`);
  $('legsTable').innerHTML = `<thead><tr><th></th><th>Länge</th><th></th><th>Winkel danach</th><th></th><th></th></tr></thead><tbody>${rows.join('')}</tbody>`;
}

function initDraftFields() {
  $('dsSelect').addEventListener('change', () => changeDraft((d) => { d.ds = Number($('dsSelect').value); }));
  $('rolleSelect').addEventListener('change', () => {
    const v = $('rolleSelect').value;
    if (v === 'eigen') {
      // eigener Ø: mit dem bisherigen Rollendurchmesser beginnen, dann im Feld daneben ändern
      changeDraft((d) => { if (!isCustomRoll(d.rolle)) d.rolle = sanitizeRoll(Math.round(rollDiameter(d.ds, d.rolle)), 48); }, { fields: true });
      $('rolleMm').focus();
      $('rolleMm').select();
      return;
    }
    changeDraft((d) => { d.rolle = v; }, { fields: true });
  });
  $('rolleMm').addEventListener('input', () => {
    const text = $('rolleMm').value;
    const r = sanitizeRoll(text, null);
    // ungültig: Rohtext in den Entwurf, die Rolle bleibt (E-2)
    changeDraft((d) => { if (r !== null) { rohWeg(d, 'rolleMm'); d.rolle = r; } else rohSetzen(d, 'rolleMm', text); }, { key: 'rolleMm' });
    $('rolleMm').classList.toggle('invalid', r === null);
    $('rolleMm').title = r === null ? rohMeldung(state.draft, 'rolleMm') : '';
  });
  // Rolle einzelner Biegungen (R am Schenkel vor der Biegung)
  $('bendRollFields').addEventListener('change', (event) => {
    const select = event.target.closest('[data-bend-roll]');
    if (!select) return;
    const i = Number(select.dataset.bendRoll);
    const v = select.value;
    changeDraft((d) => {
      const leg = d.form.schenkel[i];
      if (!leg) return;
      if (v === '') delete leg.R;
      else if (v === 'eigen') leg.R = sanitizeRoll(Math.round(rollDiameter(d.ds, legRoll(leg, d.rolle))), 48);
      else leg.R = v;
    });
    renderBendRolls(true);
    if (v === 'eigen') {
      const mm = $('bendRollFields').querySelector(`[data-bend-mm="${i}"]`);
      if (mm) { mm.focus(); mm.select(); }
    }
  });
  $('bendRollFields').addEventListener('input', (event) => {
    const el = event.target.closest('[data-bend-mm]');
    if (!el) return;
    const r = sanitizeRoll(el.value, null);
    el.classList.toggle('invalid', r === null);
    if (r === null) return;
    const i = Number(el.dataset.bendMm);
    changeDraft((d) => { if (d.form.schenkel[i]) d.form.schenkel[i].R = r; }, { key: `bendMm:${i}` });
  });
  // Biegung in der Skizze hervorheben (die beiden Schenkel daneben)
  $('bendRollFields').addEventListener('focusin', (event) => {
    const el = event.target.closest('[data-bend-roll], [data-bend-mm]');
    if (!el) return;
    const i = Number(el.dataset.bendRoll ?? el.dataset.bendMm);
    state.selLegs = new Set([i, i + 1]);
    renderSketch();
  });
  $('bendRollFields').addEventListener('focusout', () => { state.selLegs = null; renderSketch(); });
  // Stückzahl auch als Rechnung («2×14+3»); beim Verlassen steht das Ergebnis im Feld. Keine ganze Zahl («2,5»),
  // Tippfehler, negativ oder über der Höchstzahl: Feld rot mit Meldung, nie still gerundet (stkCheck). Die ungültige
  // Eingabe kommt als stkText in den Entwurf: nach dem Neuladen steht sie wieder rot da, nicht still der alte Wert.
  $('stkInput').addEventListener('input', () => {
    const text = $('stkInput').value;
    const c = stkCheck(text);
    $('stkInput').classList.toggle('invalid', Boolean(c.error));
    $('stkInput').title = c.error || (c.value !== null && isExpression(text) ? `= ${c.value} Stk.` : '');
    changeDraft((d) => {
      if (c.error) d.stkText = text;
      else { delete d.stkText; d.stk = c.value === null ? 0 : c.value; }
    }, { key: 'stk' });
  });
  $('stkInput').addEventListener('change', () => {
    if (!$('stkInput').classList.contains('invalid') && isExpression($('stkInput').value)) {
      $('stkInput').value = String(state.draft.stk);
      $('stkInput').title = '';
    }
  });
  $('stkSpacingButton').addEventListener('click', spacingDialog);
  // Masse als Text: Enter oder Verlassen des Felds übernimmt
  $('formTextInput').addEventListener('change', applyFormTextInput);
  $('formTextInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) { event.preventDefault(); applyFormTextInput(); }
  });
  $('posInput').addEventListener('input', () => {
    const v = parseNumber($('posInput').value);
    // keine ganze Zahl («1,5») ist ungültig, nicht still gerundet (E-3); ungültig: Rohtext in den Entwurf, die Nummer bleibt
    // (E-2). Bis 99999 wie in der Datei (G-2)
    const text = $('posInput').value;
    const ok = v === null || (Number.isInteger(v) && v > 0 && v <= 99999);
    changeDraft((d) => { if (ok) { rohWeg(d, 'pos'); d.pos = v; } else rohSetzen(d, 'pos', text); }, { key: 'pos' });
    $('posInput').classList.toggle('invalid', !ok);
    $('posInput').title = ok ? '' : rohMeldung(state.draft, 'pos');
  });
  $('bemInput').addEventListener('input', () => changeDraft((d) => { d.bemerkung = $('bemInput').value; }, { key: 'bem' }));
  $('paramFields').addEventListener('input', (event) => {
    const el = event.target.closest('[data-param]');
    if (!el) return;
    const tpl = templateById(state.draft.form.vorlage);
    const def = tpl && tpl.params.find((p) => p.key === el.dataset.param);
    if (!def) return;
    const raw = parseNumber(el.value);
    // Längen der Vorlage mindestens 1 cm (0 zerlegte die Form); das Feld zeigt den zu kleinen Wert als ungültig
    const tooShort = def.kind !== 'angle' && raw !== null && !Number.isNaN(raw) && raw * 10 < 10;
    const tooLong = def.kind !== 'angle' && raw !== null && !Number.isNaN(raw) && raw * 10 > LIMITS.laenge;
    // Winkel über 180° (oder ausserhalb der Grenzen der Vorlage): rot mit Wert und Grund, der Entwurf bleibt (nie still gekappt)
    const ang = def.kind === 'angle' ? angleCheck(el.value, { label: def.label, min: def.min, max: def.max }) : null;
    const bad = raw === null || Number.isNaN(raw) || tooShort || tooLong || Boolean(ang && ang.error);
    // ungültig: Rohtext in den Entwurf, der Wert bleibt – nie still auf 2000 cm bzw. 1 cm gekappt (E-2, G-1)
    if (bad) {
      changeDraft((d) => { rohSetzen(d, `param:${def.key}`, el.value); }, { key: `param:${def.key}` });
      el.classList.add('invalid');
      el.title = rohMeldung(state.draft, `param:${def.key}`);
      return;
    }
    el.classList.remove('invalid');
    el.title = '';
    const value = ang ? ang.value : Math.round(raw * 10);
    changeDraft((d) => {
      rohWeg(d, `param:${def.key}`);
      d.form.params = { ...(d.form.params || defaultParams(tpl)), [def.key]: value };
      d.form.schenkel = carryRolls(toSchenkel(tpl, d.form.params), d.form.schenkel);
    }, { key: `param:${def.key}` });
  });
  $('paramFields').addEventListener('change', (event) => {
    const el = event.target.closest('select[data-param]');
    if (!el) return;
    const tpl = templateById(state.draft.form.vorlage);
    changeDraft((d) => {
      d.form.params = { ...(d.form.params || defaultParams(tpl)), [el.dataset.param]: Number(el.value) };
      d.form.schenkel = carryRolls(toSchenkel(tpl, d.form.params), d.form.schenkel);
    });
  });
  $('paramFields').addEventListener('focusin', (event) => {
    const el = event.target.closest('[data-param]');
    const tpl = templateById(state.draft.form.vorlage);
    if (!el || !tpl) return;
    state.selLegs = new Set(tpl.legs.map((leg, i) => (leg.L === el.dataset.param || String(leg.A).replace('-', '') === el.dataset.param ? i : -1)).filter((i) => i >= 0));
    renderSketch();
  });
  $('paramFields').addEventListener('focusout', () => { state.selLegs = null; renderSketch(); });
  $('legsTable').addEventListener('input', (event) => {
    const el = event.target;
    if (el.dataset.legL !== undefined) {
      // Länge: leer, Tippfehler, 0, negativ oder zu lang → rot mit Meldung (nie still 0 mm)
      const i = Number(el.dataset.legL);
      const c = legLengthCheck(el.value, i + 1);
      el.classList.toggle('invalid', Boolean(c.error));
      el.title = c.error;
      // ungültig: Rohtext in den Entwurf, die Länge bleibt (E-2)
      changeDraft((d) => { if (c.error) rohSetzen(d, `leg:${i}`, el.value); else { rohWeg(d, `leg:${i}`); d.form.schenkel[i].L = c.mm; } }, { key: `leg:${i}` });
      return;
    }
    if (el.dataset.legA === undefined) return;
    // Winkel: leer, Tippfehler oder über 180° → rot mit Wert und Grund, der Entwurf bleibt (nie still auf ±180° gekappt)
    const i = Number(el.dataset.legA);
    const c = angleCheck(el.value, { label: `Winkel nach Schenkel ${i + 1}` });
    el.classList.toggle('invalid', Boolean(c.error));
    el.title = c.error;
    changeDraft((d) => { if (c.error) rohSetzen(d, `ang:${i}`, el.value); else { rohWeg(d, `ang:${i}`); d.form.schenkel[i].A = c.value; } }, { key: `ang:${i}` });
  });
  $('legsTable').addEventListener('focusin', (event) => {
    const row = event.target.closest('tr[data-leg]');
    // Zeile der Tabelle (zählt auch Schenkel ohne Länge) → Schenkel der Skizze
    const sch = state.draft.form.schenkel;
    const j = row ? Number(row.dataset.leg) : -1;
    const ok = j >= 0 && Number(sch[j] && sch[j].L) > 0;
    state.selLegs = ok ? new Set([sch.slice(0, j).filter((s) => Number(s && s.L) > 0).length]) : null;
    renderSketch();
  });
  $('legsTable').addEventListener('focusout', () => { state.selLegs = null; renderSketch(); });
  $('legsTable').addEventListener('click', (event) => {
    const del = event.target.closest('[data-leg-del]');
    if (!del) return;
    const i = Number(del.dataset.legDel);
    changeDraft((d) => {
      d.form.schenkel.splice(i, 1);
      if (d.form.schenkel.length) {
        const last = d.form.schenkel[d.form.schenkel.length - 1];
        last.A = 0;
        delete last.R; // nach dem letzten Schenkel gibt es keine Biegung
      }
    }, { fields: true });
  });
  $('addLegButton').addEventListener('click', () => {
    if (state.draft.form.schenkel.length >= LIMITS.schenkel) {
      toast(`Eine Form hat höchstens ${LIMITS.schenkel} Schenkel.`);
      return;
    }
    changeDraft((d) => {
      const legs = d.form.schenkel;
      if (legs.length) legs[legs.length - 1].A = legs[legs.length - 1].A || 90;
      legs.push({ L: legs.length ? legs[legs.length - 1].L : 1000, A: 0 });
    }, { fields: true });
    const inputs = $('legsTable').querySelectorAll('[data-leg-l]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  $('palette').addEventListener('click', (event) => {
    const fav = event.target.closest('[data-fav]');
    if (fav) {
      event.stopPropagation();
      toggleFavorite(fav.dataset.fav);
      return;
    }
    const tile = event.target.closest('[data-tpl]');
    if (tile) choosePalette(tile.dataset.tpl);
  });
  $('addButton').addEventListener('click', () => addOrUpdate(false));
  $('saveAsNewButton').addEventListener('click', () => addOrUpdate(true));
  $('cancelEditButton').addEventListener('click', () => {
    freshDraft();
    committed(null, { draftOnly: true });
    renderDraftFields();
    renderDraftViews();
    markSelectedRow();
  });
}

function toggleFavorite(id) {
  const fav = state.profile.favoriten;
  const i = fav.indexOf(id);
  if (i >= 0) fav.splice(i, 1); else fav.push(id);
  saveProfile();
  renderPalette();
}

// ---------- Position hinzufügen / übernehmen ----------
// Meldung zu einem rot markierten Feld: Feld (aria-label oder Text der Beschriftung ohne Einheit) und Wert
function badFieldText(el) {
  let name = el.getAttribute('aria-label');
  if (!name) {
    const label = el.closest('label');
    const copy = label ? label.cloneNode(true) : null;
    if (copy) copy.querySelectorAll('input, select, button, textarea, small').forEach((x) => x.remove());
    name = copy ? copy.textContent.replace(/\s+/g, ' ').trim() : '';
  }
  const value = String(el.value || '').trim();
  const shown = value.length > 40 ? `${value.slice(0, 40)} …` : value;
  return value ? `Eingabe prüfen: ${name || 'Feld'} «${shown}» ist ungültig oder ausserhalb des erlaubten Bereichs.` : `Eingabe prüfen: ${name || 'Feld'} ist leer.`;
}

function addOrUpdate(asNew) {
  const d = state.draft;
  // rot markiertes Feld (unfertige Rechnung, Tippfehler): sonst gälte still der letzte gültige Wert, der nirgends steht
  const bad = [...document.querySelectorAll('#posCard .invalid, .bend-pop .invalid')].find((el) => !el.closest('[hidden]'));
  if (bad) {
    toast(bad.title && bad.title.includes('«') ? `Eingabe prüfen: ${bad.title}` : badFieldText(bad), 6000);
    bad.focus();
    return false;
  }
  const roh = rohAktiv(d)[0]; // ungültige Eingabe im Entwurf, deren Feld gerade nicht zu sehen ist (E-2)
  if (roh) {
    toast(`Eingabe prüfen: ${rohMeldung(d, roh)}`, 6000);
    renderDraftFields({ force: true });
    return false;
  }
  const errors = checkPosition(d).filter((m) => m.level === 'error');
  if (errors.length) {
    toast(errors[0].text);
    return false;
  }
  const l = liste();
  const editing = state.editingId && !asNew;
  if (!editing && l.positionen.length >= LIMITS.positionen) {
    toast(`Eine Liste hat höchstens ${LIMITS.positionen} Positionen – für mehr eine zweite Liste anlegen.`, 6000);
    return false;
  }
  let id = editing ? state.editingId : newId();
  const old = editing ? l.positionen.find((p) => p.id === id) : null;
  // beim Bearbeiten ohne Nummer im Feld: die bisherige behalten (nicht still die nächste freie)
  const pos = editing ? (d.pos || (old && old.pos) || nextPos(l)) : (asNew || !d.pos ? nextPos(l) : d.pos);
  const position = sanitizePosition({ ...d, id, pos }, l.positionen.length);
  // passt die Form noch zur Vorlage?
  const tpl = templateById(position.form.vorlage);
  if (tpl && !matchTemplate(tpl, position.form.schenkel)) position.form.vorlage = null;
  // doppelte Nummer melden – auch beim Übernehmen einer geänderten Nummer
  if (l.positionen.some((p) => p.pos === position.pos && p.id !== id)) toast(`Pos. ${position.pos} gibt es schon – «Neu nummerieren» räumt auf.`);
  if (editing) {
    const i = l.positionen.findIndex((p) => p.id === id);
    if (i >= 0) l.positionen[i] = position; else l.positionen.push(position);
  } else {
    l.positionen.push(position);
  }
  state.editingId = null;
  state.draft = newDraft({ ds: d.ds, stk: d.stk, rolle: d.rolle, form: clone(d.form) });
  markDraftClean();
  committed();
  renderDraftFields({ force: true });
  renderAllViews();
  const row = document.querySelector(`#posTable tr[data-id="${id}"]`);
  if (row) flash([row]);
  return true;
}

// ---------- Ungespeicherte Änderungen im Editor ----------
// Bearbeitete Position: geändert, wenn sie nicht mehr der Position in der Liste entspricht. Neue Position: geändert
// seit dem letzten frischen Entwurf (nach Hinzufügen, Abbrechen, Öffnen).

function markDraftClean() {
  state.draftBase = draftKey(state.draft);
}

// Frischer Entwurf für die nächste neue Position: Ø, Stk., Rolle und Form bleiben stehen, Pos.-Nr. und Bemerkung nicht
function freshDraft() {
  const d = state.draft;
  state.editingId = null;
  state.draft = newDraft({ ds: d.ds, stk: d.stk, rolle: d.rolle, form: clone(d.form) });
  markDraftClean();
}

// Entwurf auf den Ausgangsstand zurück (ohne Meldung und ohne Verlaufsschritt); false = nichts zu tun
function revertDraft() {
  if (state.editingId) {
    const p = liste().positionen.find((x) => x.id === state.editingId);
    if (!p) return false;
    state.draft = clone(p);
  } else {
    let base = null;
    try { base = JSON.parse(state.draftBase || 'null'); } catch { base = null; }
    if (!Array.isArray(base)) { state.draft = newDraft(); } else {
      const [pos, stk, ds, rolle, schenkel, bemerkung] = base;
      const legs = Array.isArray(schenkel) ? schenkel : [];
      const tpl = TEMPLATES.find((t) => matchTemplate(t, legs));
      const params = tpl ? matchTemplate(tpl, legs) : null;
      state.draft = newDraft({ pos, stk, ds, rolle, bemerkung, form: params ? { vorlage: tpl.id, params, schenkel: legs } : { vorlage: null, params: null, schenkel: legs } });
    }
  }
  if (!state.editingId) markDraftClean();
  return true;
}

// Änderung im Editor verwerfen: bearbeitete Position = Stand in der Liste; neue Position = Ausgangsentwurf
// (gemerkter Vergleichsstand, Vorlage wird wieder erkannt). Rückgängig holt die Änderung zurück.
function discardDraft() {
  if (!revertDraft()) return;
  committed(null, { draftOnly: true });
  renderDraftFields({ force: true });
  renderDraftViews();
  toast('Änderung verworfen – Strg+Z holt sie zurück.');
}

function draftDirty() {
  if (state.editingId) {
    const p = liste().positionen.find((x) => x.id === state.editingId);
    return !p || draftKey(state.draft) !== draftKey(p);
  }
  return Boolean(state.draftBase) && draftKey(state.draft) !== state.draftBase;
}

// Kleine Rückfrage mit eigenen Knöpfen; Esc = abbrechen
function askChoice({ title, text, choices }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'profile-dialog choice-dialog';
    const hid = `dlg-${newId()}`;
    dlg.setAttribute('aria-labelledby', hid);
    dlg.innerHTML = `<form method="dialog"><h2 id="${hid}">${esc(title)}</h2><p>${esc(text)}</p><div class="dialog-actions">${choices.map((c) => `<button value="${c.value}"${c.primary ? ' class="primary"' : ''}>${esc(c.label)}</button>`).join('')}</div></form>`;
    document.body.appendChild(dlg);
    // Wahl direkt über die Knöpfe melden (das close-Ereignis kommt in manchen Umgebungen spät oder gar nicht)
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      try { if (dlg.open) dlg.close(); } catch { /* schon zu */ }
      dlg.remove();
      resolve(value);
    };
    dlg.querySelectorAll('button[value]').forEach((b) => b.addEventListener('click', (event) => { event.preventDefault(); finish(b.value); }));
    dlg.addEventListener('cancel', (event) => { event.preventDefault(); finish('cancel'); });
    dlg.addEventListener('close', () => finish(dlg.returnValue || 'cancel'));
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    const primary = dlg.querySelector('button.primary');
    if (primary) primary.focus();
  });
}

// Vor dem Ersetzen des Entwurfs fragen, was mit der geänderten Position geschehen soll. true = weitermachen
async function confirmDraft() {
  const ok = await confirmDraftNow();
  // hat das Übernehmen eine abgegebene Liste geändert: erst die Frage «Revision anlegen?» beantworten
  if (ok && pendingIssue) await pendingIssue;
  return ok;
}
async function confirmDraftNow() {
  if (isMatList()) return matUi.confirmDraft();
  if (!draftDirty()) return true;
  const editing = Boolean(state.editingId);
  const choice = await askChoice({
    title: editing ? `Änderungen an Pos. ${state.draft.pos} übernehmen?` : 'Neue Position zur Liste hinzufügen?',
    text: editing ? 'Die Position im Editor ist geändert, aber noch nicht übernommen.' : 'Im Editor steht eine Position, die noch nicht in der Liste ist.',
    choices: [
      { value: 'apply', label: editing ? 'Übernehmen' : 'Hinzufügen', primary: true },
      { value: 'discard', label: 'Verwerfen' },
      { value: 'cancel', label: 'Abbrechen' },
    ],
  });
  if (choice === 'cancel') return false;
  if (choice === 'apply') return addOrUpdate(false) === true;
  revertDraft(); // «Verwerfen»: die Änderung ist weg (Strg+Z holt sie zurück)
  return true;
}

async function editPosition(id) {
  if (id === state.editingId) return;
  if (!(await confirmDraft())) return;
  const p = liste().positionen.find((x) => x.id === id);
  if (!p) return;
  state.editingId = id;
  state.draft = clone(p);
  committed(null, { draftOnly: true });
  renderDraftFields({ force: true });
  renderDraftViews();
  markSelectedRow();
  if (window.matchMedia('(max-width: 980px)').matches) $('posCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Skizze, Kennzahlen, Hinweise ----------
function sketchSize() {
  const w = $('sketchBox').clientWidth || 760;
  // «bis zum unteren Rand»: Zeichenfläche im Seitenverhältnis der Box; ab 700 px Breite 760 Einheiten breit, damit
  // Zahlen und Griffe mit der Skizze grösser werden (wie beim Ziehen)
  const h = $('sketchBox').style.height ? $('sketchBox').clientHeight : 0;
  if (h > 200) return w >= 700 ? { width: 760, height: Math.round((760 * h) / w) } : { width: Math.round(w), height: Math.round(h) };
  if (w >= 700) return { width: 760, height: 420 };
  const width = Math.max(300, Math.round(w));
  return { width, height: Math.round(Math.max(300, width * 0.78)) };
}

// Ummass-Ansicht (Kästchen «Ummass» bzw. Taste U): nur Stab und Rechteck um die Aussenkanten, ohne Griffe
state.envelope = false;
function setEnvelope(on) {
  state.envelope = Boolean(on);
  $('showEnvelope').checked = state.envelope;
  $('sketchBox').classList.toggle('envelope', state.envelope);
  if (state.envelope) { closeBendPopover(); closeInlineEdit(); }
  renderSketch();
}

function renderSketch(view = null) {
  const d = state.draft;
  if (state.envelope) {
    const env = envelopeSvg(d, { ...sketchSize() });
    $('sketchBox').innerHTML = env.svg;
    const svgEl = $('sketchBox').firstElementChild;
    if (svgEl) svgEl.setAttribute('aria-label', `Ummass ${cmText(env.wMm)} × ${cmText(env.hMm)} cm`);
    return;
  }
  const issues = checkWithFigure(d);
  const bad = new Set(issues.filter((m) => m.leg !== null && m.level !== 'hint').map((m) => m.leg));
  // Zeichenfläche an die Breite der Box anpassen (Handy): Pillen und Griffe behalten so ihre Pixelgrösse
  const size = view ? { width: view.width, height: view.height } : sketchSize();
  const out = editorSvg(d, { ...size, interactive: true, bad, view, selected: state.selLegs, active: state.dragInfo || null, showRoll: prefGet('show-roll') === '1' });
  $('sketchBox').innerHTML = out.svg;
  const svgEl = $('sketchBox').firstElementChild;
  if (svgEl) svgEl.setAttribute('aria-hidden', 'true'); // Bedienung ohne Maus über die Felder
  if (!view) state.view = out.view;
  state.geometry = out.geometry || null;
  if (bendPop) positionBendPopover(); // Griffe sind neu gezeichnet
  if (inlineEdit) placeInlineEdit();
}

function renderDraftViews() {
  renderSketch();
  renderBendRolls();
  updateBendPopover();
  if (document.activeElement !== $('formTextInput')) $('formTextInput').value = formText(state.draft.form.schenkel);
  const d = state.draft;
  const f = positionFigures(d);
  const parts = [`abgew. Länge <b class="nw">${fixed(f.lengthM, 2)} m</b>`, `Total <b class="nw">${fixed(f.totalM, 2)} m</b>`, `<b class="nw">${fixed(f.kgTotal, 2)} kg</b>`, `${f.fix ? 'Fix-/Lagerlänge' : `${f.bends} Biegung${f.bends === 1 ? '' : 'en'}`}`];
  if (!f.fix && f.axisMm > 0) parts.push(`<span class="muted" title="Länge der Stabachse, nur zur Information – Liste und Gewicht rechnen mit der Summe der Schenkel (RL 4.2.1)">Achse <span class="nw">${fixed(f.axisMm / 1000, 3)} m</span></span>`);
  if (!f.fix) {
    const fig = sshvFigure(d);
    const why = fig.reasons.length ? `\nBG S: ${fig.reasons.join('; ')}` : '';
    parts.push(`<span class="sshv-fig${fig.bg === 'S' ? ' bg-s' : ''}" title="${esc(`Figur und Bearbeitungsgrad nach ${SSHV_SOURCE} – zum Nachschlagen; verrechnet wird nach Gewicht und Bearbeitungsgrad (RL 7).${why}`)}">${esc(figureText(fig))}</span>`);
  }
  $('posFigures').innerHTML = parts.join(' · ');
  const issues = checkWithFigure(d);
  $('posIssues').innerHTML = issues.map((m) => `<li class="${m.level}"><button type="button"${m.leg !== null ? ` data-focus-leg="${m.leg}"` : ''}>${esc(m.text)}</button></li>`).join('');
}

// ---------- Liste ----------
// Rechnung, Prüfung und Miniskizze einer Zeile hängen nur an Stk., Ø, Rolle und Form: einmal je Inhalt rechnen
const rowCache = new Map();
function rowParts(p) {
  const key = JSON.stringify([p.stk, p.ds, p.rolle, p.form.vorlage, p.form.schenkel]);
  let r = rowCache.get(key);
  if (!r) {
    if (rowCache.size > 3000) rowCache.clear();
    const rt = rollText(p);
    const fig = sshvFigure(p);
    r = {
      fig,
      f: positionFigures(p),
      issues: checkWithFigure(p).filter((m) => m.level !== 'hint'),
      title: `${formText(p.form.schenkel)} cm${rt ? ` · ${rt}` : ''} · ${figureText(fig)}`,
      svg: compactSvg(p.form.schenkel, p.ds, p.rolle, LISTE_MINI), // Schrift am Bildschirm mindestens 11 px
    };
    rowCache.set(key, r);
  }
  return r;
}

// Zeile i (von n) der Positionsliste
function rowHtml(p, i, n, rs) {
  {
    const mark = rs.marks.get(p.id);
    const { f, issues, title, svg } = rowParts(p);
    const cls = [p.id === state.editingId ? 'row-sel' : '', state.picked.has(p.id) ? 'row-picked' : ''].filter(Boolean).join(' ');
    return `<tr data-id="${p.id}"${cls ? ` class="${cls}"` : ''}>`
      + `<td class="pick"><label class="pick-hit"><input type="checkbox" class="row-pick" aria-label="Pos. ${p.pos} auswählen"${state.picked.has(p.id) ? ' checked' : ''}></label></td>`
      + `<td class="pos">${p.pos}${mark ? `<span class="rev-badge" title="geändert oder neu in Revision ${esc(mark)}">${revMarkSvg(mark, { size: 15, minPx: REV_MARK_PX })}</span>` : ''}${issues.length ? ` <span class="warn-dot" title="${esc(issues.map((m) => m.text).join('\n'))}">!</span>` : ''}</td>`
      + `<td><input type="text" inputmode="numeric" class="cell-stk" value="${p.stk}" aria-label="Stückzahl Pos. ${p.pos}"></td>`
      + `<td><select class="cell-ds" aria-label="Ø Pos. ${p.pos}">${dsOptions(p.ds)}</select></td>`
      + `<td class="num">${fixed(f.lengthM, 2)}</td><td class="num">${fixed(f.totalM, 2)}</td><td class="num">${fixed(f.kgTotal, 2)}</td>`
      + `<td class="form" title="${esc(title)}">${svg}</td>`
      + `<td><input type="text" class="cell-bem" value="${esc(p.bemerkung)}" aria-label="Bemerkung Pos. ${p.pos}"${p.bemerkung ? ` title="${esc(p.bemerkung)}"` : ''}></td>`
      + `<td class="tools"><button type="button" class="icon" data-act="up" title="nach oben" aria-label="Pos. ${p.pos} nach oben"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="icon" data-act="down" title="nach unten" aria-label="Pos. ${p.pos} nach unten"${i === n - 1 ? ' disabled' : ''}>↓</button><button type="button" class="icon" data-act="dup" title="Duplizieren" aria-label="Pos. ${p.pos} duplizieren">⧉</button><button type="button" class="icon" data-act="edit" title="Bearbeiten" aria-label="Pos. ${p.pos} bearbeiten">✎</button><button type="button" class="icon del" data-act="del" title="Löschen" aria-label="Pos. ${p.pos} löschen">✕</button></td>`
      + '</tr>';
  }
}

function renderList() {
  const l = liste();
  const rs = listRevState();
  const rows = l.positionen.map((p, i) => rowHtml(p, i, l.positionen.length, rs));
  $('posTable').innerHTML = `<thead><tr><th class="pick"><input type="checkbox" id="pickAll" aria-label="Alle Positionen auswählen" title="Alle auswählen"></th><th>Pos.</th><th>Stk.</th><th>Ø</th><th class="num">abgew. L<br>m</th><th class="num">Total<br>m</th><th class="num">kg</th><th>Form (cm)</th><th>Bemerkung</th><th></th></tr></thead>`
    + `<tbody>${rows.join('') || '<tr><td colspan="10" class="empty">Noch keine Positionen – Form wählen, Masse eingeben, «Hinzufügen». Zum Kennenlernen: <button type="button" class="link-button" data-example>Beispielprojekt laden</button></td></tr>'}</tbody>`;
  $('posCount').textContent = l.positionen.length ? `(${l.positionen.length})` : '';
  $('renumberButton').disabled = l.positionen.length < 2;
  $('sortButton').disabled = l.positionen.length < 2;
  renderSelBar();
}

// eine Zeile ersetzen (Stk., Ø oder Bemerkung geändert: die anderen Zeilen bleiben gleich)
function renderListRow(id) {
  const l = liste();
  const i = l.positionen.findIndex((p) => p.id === id);
  const tr = $('posTable').querySelector(`tr[data-id="${id}"]`);
  if (i < 0 || !tr) { renderList(); return; }
  const body = document.createElement('tbody');
  body.innerHTML = rowHtml(l.positionen[i], i, l.positionen.length, listRevState());
  tr.replaceWith(body.firstElementChild);
}

function initList() {
  const table = $('posTable');
  table.addEventListener('click', (event) => {
    if (event.target.closest('[data-example]')) { loadExample(); return; }
    const row = event.target.closest('tr[data-id]');
    if (!row) return;
    const id = row.dataset.id;
    const act = event.target.closest('[data-act]');
    if (act) {
      const l = liste();
      const i = l.positionen.findIndex((p) => p.id === id);
      if (i < 0) return;
      if (act.dataset.act === 'edit') return editPosition(id);
      if (act.dataset.act === 'dup' && l.positionen.length >= LIMITS.positionen) {
        toast(`Eine Liste hat höchstens ${LIMITS.positionen} Positionen.`);
        return;
      }
      changeModel((m) => {
        const list = m.projekt.listen[state.listIndex].positionen;
        if (act.dataset.act === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
        if (act.dataset.act === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
        if (act.dataset.act === 'dup') list.splice(i + 1, 0, { ...clone(list[i]), id: newId(), pos: nextPos(m.projekt.listen[state.listIndex]) });
        if (act.dataset.act === 'del') {
          list.splice(i, 1);
          if (state.editingId === id) freshDraft(); // sonst stünde die gelöschte Position als «neu» im Editor
        }
      });
      if (act.dataset.act === 'del') {
        toast('Position gelöscht – Strg+Z holt sie zurück.');
        renderDraftFields();
        renderDraftViews();
      } else {
        // Tastatur: Fokus bleibt auf demselben Knopf derselben Position (↓ mehrmals hintereinander drückbar)
        const again = document.querySelector(`#posTable tr[data-id="${id}"] [data-act="${act.dataset.act}"]`);
        if (again && !again.disabled) again.focus();
      }
      return;
    }
    if (event.target.closest('input, select, button, label')) return;
    editPosition(id);
  });
  table.addEventListener('change', (event) => {
    const row = event.target.closest('tr[data-id]');
    if (!row || event.target.classList.contains('row-pick')) return;
    const p = liste().positionen.find((x) => x.id === row.dataset.id);
    if (!p) return;
    // nur das geänderte Feld auch in den Entwurf (eine ungespeicherte Formänderung im Editor bleibt)
    const editing = state.editingId === p.id;
    let field = null;
    if (event.target.classList.contains('cell-stk')) {
      // wie das Stk.-Feld: keine ganze Zahl oder über der Höchstzahl melden, nicht still runden oder kappen
      const c = stkCheck(event.target.value);
      if (c.error || c.value === null) {
        toast(`${c.error || `Stk. «${event.target.value}» ist keine gültige Zahl.`} Pos. ${p.pos} behält ${p.stk} Stk.`, 6000);
        event.target.value = p.stk;
        return;
      }
      field = 'stk';
      p.stk = c.value;
      if (editing) { state.draft.stk = p.stk; delete state.draft.stkText; }
    } else if (event.target.classList.contains('cell-ds')) {
      field = 'ds';
      p.ds = Number(event.target.value);
      if (editing) state.draft.ds = p.ds;
    } else if (event.target.classList.contains('cell-bem')) {
      field = 'bemerkung';
      p.bemerkung = event.target.value.slice(0, 200);
      if (editing) state.draft.bemerkung = p.bemerkung;
    }
    if (!field) return;
    committed();
    // neu zeichnen erst, wenn der Fokus weitergezogen ist (Tab, Klick): dann dieselbe Zelle wieder fokussieren –
    // sonst landete er nach dem Neuaufbau der Tabelle auf der Seite und Tab finge oben wieder an
    setTimeout(() => {
      const a = document.activeElement;
      const tr = a && a.closest ? a.closest('#posTable tr[data-id]') : null;
      const cls = tr && ['cell-stk', 'cell-ds', 'cell-bem', 'row-pick'].find((c) => a.classList.contains(c));
      const act = tr && a.dataset ? a.dataset.act : null;
      renderListRow(p.id);
      renderLists();
      renderRevisions();
      renderSummary();
      renderHeadSummary();
      updateChrome();
      if (editing) { renderDraftFields(); renderDraftViews(); }
      if (tr && (cls || act)) {
        const el = document.querySelector(`#posTable tr[data-id="${tr.dataset.id}"] ${cls ? `.${cls}` : `[data-act="${act}"]`}`);
        if (el) { el.focus({ preventScroll: true }); if (el.select && el.type === 'text') el.select(); }
      }
    }, 0);
  });
  // nach dem Umnummerieren trägt der Entwurf der bearbeiteten Position die neue Nummer (sonst setzte «Übernehmen» die alte zurück)
  const syncDraftPos = (m) => {
    const p = state.editingId && m.projekt.listen[state.listIndex].positionen.find((x) => x.id === state.editingId);
    if (p) state.draft.pos = p.pos;
  };
  $('renumberButton').addEventListener('click', async () => {
    if (liste().revisionen.length) {
      const choice = await askChoice({
        title: 'Positionen neu nummerieren?',
        text: 'Die Liste hat schon Revisionen: Pläne und die Biegerei kennen die bisherigen Nummern. Jede verschobene Nummer zählt danach als Änderung der laufenden Revision.',
        choices: [{ value: 'go', label: 'Neu nummerieren' }, { value: 'cancel', label: 'Abbrechen', primary: true }],
      });
      if (choice !== 'go') return;
    }
    changeModel((m) => { renumber(m.projekt.listen[state.listIndex]); syncDraftPos(m); });
    if (state.editingId) renderDraftFields();
  });
  $('sortButton').addEventListener('click', () => changeModel((m) => m.projekt.listen[state.listIndex].positionen.sort((a, b) => a.pos - b.pos)));
}

// ---------- Zusammenzug ----------
function renderSummary() {
  const s = summarize(liste());
  const table = (title, rows, totalM, totalKg) => `<div class="sum-block"><h3>${title}</h3><table class="sum-table"><thead><tr><th>Ø mm</th><th class="num">Länge m</th><th class="num">kg/m</th><th class="num">Gewicht kg</th></tr></thead><tbody>`
    + (rows.length ? rows.map((r) => `<tr><td>${r.ds}</td><td class="num">${fixed(r.m, 2)}</td><td class="num muted">${fixed(r.kgm, 3)}</td><td class="num">${fixed(r.kg, 2)}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">–</td></tr>')
    + `</tbody><tfoot><tr><td>Total</td><td class="num">${fixed(totalM, 2)} m</td><td></td><td class="num">${fixed(totalKg, 2)} kg</td></tr></tfoot></table></div>`;
  // Gewicht je Bearbeitungsgrad (Figurenliste SSHV): danach verrechnet die Biegerei (RL 7) – nur zur Abschätzung
  // je Ø aus dem Zusammenzug verteilt (weightByBg): 1 + 2 + S ergibt genau «Total bearbeitet»
  const bg = weightByBg(liste(), { sum: s, teile: rowParts }); // Zeilen-Cache (Bereich 8, L4)
  const unsure = bg.frei;
  const bgLine = s.totalBearbKg > 0
    ? `<p class="sum-bg" title="${esc(`Bearbeitungsgrad je Position nach ${SSHV_SOURCE}. BG S: Biegerolle ≠ d3, geschlossene Bügel unter 21 cm und Formen ausserhalb der Figurenliste (RL 7.3–7.4). Freie Formen ordnet die Biegerei zu – hier unter S gezählt.`)}">Bearbeitet nach Bearbeitungsgrad: `
      + `<span>BG 1 <b>${fixed(bg[1], 2)} kg</b></span><span>BG 2 <b>${fixed(bg[2], 2)} kg</b></span><span>BG S <b>${fixed(bg.S, 2)} kg</b>${unsure > 0 ? ` <span class="muted">(davon freie Formen ${fixed(unsure, 2)} kg)</span>` : ''}</span></p>`
    : '';
  $('summary').innerHTML = `<div class="sum-grid">${table('Fix- und Lagerlängen', s.fix, s.totalFixM, s.totalFixKg)}${table('Bearbeitet', s.bearb, s.totalBearbM, s.totalBearbKg)}</div>`
    + `<p class="sum-total"><span>Anzahl Positionen <b>${s.anzahl}</b></span><span class="sum-main">Gesamttotal <b>${fixed(s.totalKg, 2)} kg</b></span>${gehaltHtml(listeGehalt(liste(), s.totalKg))}<span class="muted">Stahlsorte ${esc(liste().sorte)}</span></p>`
    + bgLine;
}

// ---------- Zubehör ----------
function renderAccessories() {
  const items = liste().zubehoer;
  const rows = items.map((z) => {
    const f = accessoryFigures(z);
    const arten = ZUBEHOER_ARTEN.includes(z.art) ? ZUBEHOER_ARTEN : [...ZUBEHOER_ARTEN, z.art];
    return `<tr data-id="${z.id}"><td><select data-acc="art" aria-label="Art">${arten.map((a) => `<option${a === z.art ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select></td>`
      + `<td><input type="text" inputmode="decimal" data-acc="hoehe" value="${z.hoehe ? cmText(z.hoehe) : ''}" placeholder="cm" aria-label="Höhe in cm"></td>`
      + `<td><input type="text" inputmode="numeric" data-acc="stk" value="${z.stk || ''}" placeholder="Stk." aria-label="Stück"></td>`
      + `<td class="acc-info">${f.isDk ? `${fixed(f.bunde, f.bunde % 1 ? 1 : 0)} Bund · ${fixed(f.laengeM, 2)} m` : ''}</td>`
      + `<td><input type="text" data-acc="bemerkung" value="${esc(z.bemerkung)}" placeholder="Bemerkung" aria-label="Bemerkung"></td>`
      + `<td class="tools"><button type="button" class="icon" data-acc-del title="Zeile löschen" aria-label="Zeile löschen">✕</button></td></tr>`;
  });
  $('accTable').innerHTML = items.length ? `<thead><tr><th>Art</th><th>Höhe cm</th><th>Stück</th><th></th><th>Bemerkung</th><th></th></tr></thead><tbody>${rows.join('')}</tbody>` : '';
}

function initAccessories() {
  $('addAccButton').addEventListener('click', () => {
    if (liste().zubehoer.length >= LIMITS.zubehoer) { toast(`Höchstens ${LIMITS.zubehoer} Zeilen Zubehör pro Liste.`); return; }
    changeModel((m) => m.projekt.listen[state.listIndex].zubehoer.push(sanitizeZubehoer({ art: 'DK ohne Fuss', hoehe: 0, stk: 10 })));
  });
  $('accTable').addEventListener('change', (event) => {
    const row = event.target.closest('tr[data-id]');
    const z = row && liste().zubehoer.find((x) => x.id === row.dataset.id);
    const key = event.target.dataset.acc;
    if (!z || !key) return;
    if (key === 'art') z.art = event.target.value.slice(0, 60);
    if (key === 'bemerkung') z.bemerkung = event.target.value.slice(0, 200);
    if (key === 'hoehe' || key === 'stk') {
      // «12a», −5, «2,5» Stk. oder über 500 cm: Feld rot mit Meldung, die Zeile behält ihren Wert (nie still 0); leer = 0
      const c = key === 'stk' ? stkCheck(event.target.value, { label: 'Zubehör Stk.' }) : accessoryHeight(event.target.value);
      event.target.classList.toggle('invalid', Boolean(c.error));
      event.target.title = c.error;
      if (c.error) {
        toast(`${c.error} Die Zeile behält ${key === 'stk' ? `${z.stk} Stk.` : z.hoehe ? `${cmText(z.hoehe)} cm.` : 'keine Höhe.'}`, 6000);
        return;
      }
      if (key === 'stk') { z.stk = c.value || 0; event.target.value = z.stk || ''; }
      else { z.hoehe = c.mm; event.target.value = z.hoehe ? cmText(z.hoehe) : ''; }
    }
    committed();
    // die Tabelle nicht neu bauen (Tab und Klick ins nächste Feld gingen sonst ins Leere): Infozelle und Zusammenzug
    const f = accessoryFigures(z);
    row.querySelector('.acc-info').textContent = f.isDk ? `${fixed(f.bunde, f.bunde % 1 ? 1 : 0)} Bund · ${fixed(f.laengeM, 2)} m` : '';
    renderLists();
    if (isMatList()) matUi.renderSummary(); else renderSummary();
  });
  $('accTable').addEventListener('click', (event) => {
    if (!event.target.closest('[data-acc-del]')) return;
    const row = event.target.closest('tr[data-id]');
    changeModel((m) => { const list = m.projekt.listen[state.listIndex].zubehoer; list.splice(list.findIndex((z) => z.id === row.dataset.id), 1); });
  });
}

// ---------- Zeichnen ----------
// ---------- Revisionen ----------
// Tabelle im Kopf der Liste und Hinweis auf entfallene Positionen unter der Positionsliste
function renderRevisions() {
  const rs = listRevState();
  const last = rs.perRev.length - 1;
  const row = (r, k) => `<tr data-rev="${k}">`
    + `<td class="rev-idx">${revMarkSvg(r.index, { size: 17, minPx: REV_MARK_PX })}</td>`
    + `<td><input type="text" data-rev-field="datum" value="${esc(r.datum)}" maxlength="20" aria-label="Datum rev. ${esc(r.index)}"></td>`
    + `<td><input type="text" data-rev-field="text" value="${esc(r.text)}" maxlength="200" placeholder="Grund der Änderung" aria-label="Änderung rev. ${esc(r.index)}"><div class="rev-sum">${esc(revisionSummary(r))}</div></td>`
    + `<td><input type="text" data-rev-field="gez" value="${esc(r.gez)}" maxlength="20" aria-label="gez. rev. ${esc(r.index)}"></td>`
    + `<td class="tools">${k === last ? `<button type="button" class="icon" data-rev-del title="Revision ${esc(r.index)} entfernen" aria-label="Revision ${esc(r.index)} entfernen">✕</button>` : ''}</td></tr>`;
  $('revTable').innerHTML = rs.perRev.length
    ? `<thead><tr><th>rev.</th><th>Datum</th><th>Änderung</th><th>gez.</th><th></th></tr></thead><tbody>${rs.perRev.map(row).join('')}</tbody>`
    : '';
  $('revHelp').hidden = rs.perRev.length > 0;
  const removed = rs.perRev.flatMap((r) => r.removed.map((n) => `Pos. ${n} (rev. ${r.index})`));
  $('revRemoved').hidden = !removed.length || isMatList();
  $('revRemoved').textContent = removed.length ? `Entfallen: ${removed.join(', ')}` : '';
}

// Kleiner Dialog für eine neue Revision; Ergebnis { index, datum, text, gez } oder null
// used: schon vergebene Buchstaben – ein doppelter bleibt im Dialog stehen (rot markiert), statt ihn zu schliessen
function askRevision(defaults, used = new Set()) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'profile-dialog choice-dialog rev-dialog';
    dlg.innerHTML = `<form method="dialog"><h2>Neue Revision</h2>
      <p>Der jetzige Stand der Liste wird festgehalten. Was du danach änderst, neu anlegst oder löschst, gehört zu dieser Revision und wird mit einem Dreieck markiert.</p>
      <div class="form-grid">
        <label>Revision<input type="text" name="index" maxlength="8" value="${esc(defaults.index)}"></label>
        <label>Datum<input type="text" name="datum" maxlength="20" value="${esc(defaults.datum)}"></label>
        <label class="wide">Änderung<input type="text" name="text" maxlength="200" placeholder="z. B. Öffnung verschoben, Pos. 7 verstärkt"></label>
        <label>gez.<input type="text" name="gez" maxlength="20" value="${esc(defaults.gez)}"></label>
      </div>
      <p class="rev-err" role="alert" hidden></p>
      <div class="dialog-actions"><button value="ok" class="primary">Revision anlegen</button><button value="cancel">Abbrechen</button></div></form>`;
    document.body.appendChild(dlg);
    let done = false;
    const indexEl = dlg.querySelector('input[name="index"]');
    const errEl = dlg.querySelector('.rev-err');
    const checkIndex = () => {
      const v = indexEl.value.trim() || defaults.index;
      const dup = used.has(v);
      indexEl.classList.toggle('invalid', dup);
      indexEl.setAttribute('aria-invalid', dup ? 'true' : 'false');
      errEl.hidden = !dup;
      errEl.textContent = dup ? `Revision «${v}» gibt es schon – bitte einen anderen Buchstaben wählen.` : '';
      return !dup;
    };
    indexEl.addEventListener('input', checkIndex);
    const finish = (ok) => {
      if (done) return;
      const form = dlg.querySelector('form');
      if (ok && !checkIndex()) {
        form.elements.index.focus();
        form.elements.index.select();
        return;
      }
      done = true;
      const value = ok ? { index: form.elements.index.value.trim() || defaults.index, datum: form.elements.datum.value.trim(), text: form.elements.text.value.trim(), gez: form.elements.gez.value.trim() } : null;
      try { if (dlg.open) dlg.close(); } catch { /* schon zu */ }
      dlg.remove();
      resolve(value);
    };
    dlg.querySelectorAll('button[value]').forEach((b) => b.addEventListener('click', (event) => { event.preventDefault(); finish(b.value === 'ok'); }));
    dlg.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); finish(true); });
    dlg.addEventListener('cancel', (event) => { event.preventDefault(); finish(false); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.querySelector('input[name="text"]').focus();
  });
}

const todayText = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

// nächster freier Revisionsindex der offenen Liste
function nextFreeRev(l) {
  const used = new Set(l.revisionen.map((r) => r.index));
  let index = nextRevIndex(l.revisionen.length ? l.revisionen[l.revisionen.length - 1].index : l.rev);
  while (used.has(index)) index = nextRevIndex(index);
  return { index, used };
}

// Revision an der offenen Liste anlegen; basis = Stand, ab dem Änderungen zählen (ohne: der jetzige). Eine abgegebene
// Liste ist danach wieder in Arbeit (sie wird mit der Revision neu abgegeben).
// since: wofür die Grundlage steht (Text der Meldung)
function addRevision(answer, basis = null, since = 'seit der Abgabe') {
  const l = liste();
  if (l.revisionen.length >= LIMITS.revisionen) { toast(`Höchstens ${LIMITS.revisionen} Revisionen pro Liste.`); return false; }
  const wasIssued = l.status === 'abgegeben';
  changeModel((m) => {
    const list = m.projekt.listen[state.listIndex];
    const rev = createRevision(list, { ...answer, id: newId() });
    if (basis) rev.basis = clone(basis);
    list.revisionen.push(rev);
    list.rev = answer.index;
    list.status = '';
    list.abgegebenAm = '';
    list.abgabeStand = '';
  });
  issueAsked.delete(liste().id);
  renderHeadFields();
  toast(`Revision ${answer.index} angelegt: Änderungen ${basis ? since : 'ab jetzt'} werden mit «${answer.index}» markiert.${wasIssued ? ' Die Liste ist wieder in Arbeit; nach dem Druck als abgegeben markieren.' : ''}`, 7000);
  return true;
}

async function newRevision() {
  const l = liste();
  if (!(l.art === 'matten' ? l.matten.length : l.positionen.length)) { toast('Die Liste hat noch keine Positionen – eine Revision braucht einen Stand.'); return; }
  if (l.revisionen.length >= LIMITS.revisionen) { toast(`Höchstens ${LIMITS.revisionen} Revisionen pro Liste.`); return; }
  const { index, used } = nextFreeRev(l);
  const answer = await askRevision({ index, datum: todayText(), gez: l.gez || '' }, used);
  if (!answer) return;
  if (used.has(answer.index)) return; // der Dialog lässt das nicht zu
  addRevision(answer);
}

function initRevisions() {
  $('newRevButton').addEventListener('click', newRevision);
  $('revTable').addEventListener('change', (event) => {
    const el = event.target.closest('[data-rev-field]');
    const tr = event.target.closest('tr[data-rev]');
    if (!el || !tr) return;
    const k = Number(tr.dataset.rev);
    const r = liste().revisionen[k];
    if (!r) return;
    r[el.dataset.revField] = el.value.slice(0, el.dataset.revField === 'text' ? 200 : 20);
    committed(); // Tabelle bleibt stehen: der Fokus geht mit Tab ins nächste Feld
  });
  $('revTable').addEventListener('click', async (event) => {
    if (!event.target.closest('[data-rev-del]')) return;
    const l = liste();
    const r = l.revisionen[l.revisionen.length - 1];
    if (!r) return;
    const prev = l.revisionen[l.revisionen.length - 2];
    const choice = await askChoice({
      title: `Revision ${r.index} entfernen?`,
      text: prev ? `Die Änderungen seit ${r.index} zählen dann zu Revision ${prev.index}. Strg+Z holt sie zurück.` : 'Die Markierungen verschwinden, die Positionen bleiben, wie sie sind. Strg+Z holt die Revision zurück.',
      choices: [{ value: 'del', label: 'Entfernen', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
    });
    if (choice !== 'del') return;
    changeModel((m) => {
      const list = m.projekt.listen[state.listIndex];
      list.revisionen.pop();
      if (list.rev === r.index) list.rev = prev ? prev.index : '';
    });
    renderHeadFields();
  });
}

function renderModelViews() {
  renderMode();
  renderLists();
  if (isMatList()) {
    matUi.renderList();
    matUi.renderSummary();
  } else {
    renderList();
    renderSummary();
  }
  renderRevisions();
  renderAccessories();
  renderHeadSummary();
  renderStatus();
  updateChrome();
}

function renderAllViews() {
  if (!isMatList()) renderDraftViews();
  renderModelViews();
}

function renderAll() {
  renderHeadFields();
  renderMode();
  if (state.sketchMax && wideActive()) applySketchMax();
  if (isMatList()) matUi.renderEditor(); else renderDraftFields();
  renderAllViews();
}

// Karte «Liste» zuklappen, wenn Projekt und Bauteil schon stehen (mehr Platz für die Position)
function collapseHeadIfFilled() {
  if (state.model.projekt.objekt && liste().bauteil) $('listHeadCard').open = false;
}

// ---------- Neu, Projekte, Dateien ----------
function ago(at) {
  const min = Math.round((Date.now() - at) / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} h`;
  return `am ${new Date(at).toLocaleDateString('de-CH')}`;
}

// Übersicht «Projekte» neu zeichnen, wenn sie offen ist (Bibliothek oder Team-Ordner geändert)
function renderRecent() {
  startUi.refresh();
}

// offenes Projekt verlassen: sichern und (ausser es geht gleich wieder um dasselbe) die Sperre freigeben. Liess sich
// der Stand nicht im Browser sichern (Speicher voll oder gesperrt), zuerst fragen.
// Ergebnis: false = abgebrochen (nichts verlassen), sonst { saved } – saved: das Bisherige steht unter «Projekte»
async function leaveProject(nextId = null) {
  const id = state.model.projekt.id;
  const taken = lockLostId === id;
  if (!taken) {
    leaving = true;
    try {
      // bis nichts mehr nachkommt (ein Konflikt sichert danach noch die Kopie)
      let p = saveWorkNow();
      await p;
      while (p !== saveChain) { p = saveChain; await p; }
    } finally {
      leaving = false;
    }
  }
  const cur = state.model.projekt.id; // nach einem Konflikt: die Kopie
  const worth = worthStoring();
  // ohne Datenbank (Website-Daten blockiert, privates Fenster) liegt das Projekt bis zum Schliessen des Tabs unter
  // «Projekte»: das einmal je Projekt sagen, nicht bei jedem Wechsel
  const memoryOnly = !taken && saveFailed && !(await storageOk());
  if (!taken && saveFailed && worth && state.saved !== modelJson() && !(memoryOnly && memoryWarned.has(cur))) {
    const choice = await askChoice(memoryOnly ? {
      title: 'Nur in diesem Tab abgelegt',
      text: `Dieser Browser lässt keine dauerhafte Ablage zu (Website-Daten blockiert oder privates Fenster). «${projectTitle(state.model, state.listIndex)}» steht unter «Projekte», aber nur, bis dieser Tab geschlossen wird – sicher ist es erst als Datei.`,
      choices: [{ value: 'file', label: 'Als Datei speichern', primary: true }, { value: 'go', label: 'Wechseln' }, { value: 'cancel', label: 'Abbrechen' }],
    } : {
      title: 'Im Browser nicht abgelegt',
      text: `«${projectTitle(state.model, state.listIndex)}» liess sich im Browser nicht ablegen (Speicher voll oder gesperrt). Wer jetzt wechselt, verliert alles seit dem letzten Speichern als Datei.`,
      choices: [{ value: 'file', label: 'Als Datei speichern', primary: true }, { value: 'go', label: 'Trotzdem wechseln' }, { value: 'cancel', label: 'Abbrechen' }],
    });
    if (choice === 'cancel') return false;
    if (choice === 'file') {
      await saveFile();
      if (state.model.projekt.id !== cur || state.saved !== modelJson()) return false; // nicht gespeichert
    }
    if (memoryOnly) memoryWarned.add(cur);
  }
  if (nextId !== cur) releaseLock(cur);
  return { saved: worth && !taken && (!saveFailed || memoryOnly) };
}
const memoryWarned = new Set(); // ohne Datenbank: «nur in diesem Tab» schon gesagt (Projekt-ids)

// Satz aus der Bibliothek in den Zustand übernehmen (ohne Zeichnen)
function applyRecord(rec) {
  state.model = sanitizeModel(rec.model);
  modelChanged();
  state.pristine = null;
  lastPick = null;
  state.listIndex = Number.isInteger(rec.listIndex) && rec.listIndex >= 0 && rec.listIndex < state.model.projekt.listen.length ? rec.listIndex : 0;
  state.draft = rec.draft && rec.draft.form ? { ...newDraft(), ...rec.draft } : newDraft();
  state.editingId = liste().positionen.some((p) => p.id === rec.editingId) ? rec.editingId : null;
  // gesicherter Stand in der Form dieser Version (neue Felder wie beton): sonst hiesse er nach einem Update «ungesichert»
  let saved = typeof rec.saved === 'string' ? rec.saved : null;
  try { if (saved) saved = JSON.stringify(sanitizeModel(JSON.parse(saved))); } catch { /* alter Stand bleibt */ }
  state.saved = saved;
  let basis = typeof rec.basis === 'string' ? rec.basis : null;
  try { if (basis) basis = JSON.stringify(sanitizeModel(JSON.parse(basis))); } catch { /* alter Stand bleibt */ }
  setBasis(basis, basis && typeof rec.anker === 'string' ? rec.anker : undefined);
  state.geaendert = rec.geaendert || Date.now();
  state.geoeffnet = Date.now();
  state.quelle = rec.quelle || 'browser';
  state.picked = new Set();
  // Vergleichsstand des Entwurfs mitgesichert: eine noch nicht hinzugefügte Position bleibt «geändert»
  if (!state.editingId && typeof rec.draftBase === 'string') state.draftBase = rec.draftBase;
  else markDraftClean();
  revs.set(state.model.projekt.id, rec.rev || 0);
  trashedHere.delete(state.model.projekt.id);
  saveFailed = false;
  state.mergeGen = 0;
  mergeLog = [];
  lockLostId = null;
  sessionSet('offen', state.model.projekt.id);
}

// Projekt aus der Bibliothek in diesem Tab zeigen (die Sperre ist schon geholt)
function enterRecord(rec, { reopened = false } = {}) {
  startUi.hide();
  applyRecord(rec);
  matUi.reset();
  if (rec.mat && isMatList()) matUi.setWork(rec.mat);
  state.file = null;
  restoreFileHandle();
  history.reset(snapshot());
  if (!reopened) scheduleAutosave(); // geoeffnet für die Übersicht
  renderAll();
  renderRecent();
  collapseHeadIfFilled();
}

// Projekt aus der Bibliothek öffnen (Übersicht «Projekte»): sperren (anderer Tab? fragen), Offenes sichern, laden. true = offen
async function openLibraryProject(id) {
  if (id === state.model.projekt.id) return true;
  const entry = state.library.find((e) => e.id === id);
  if (!(await ensureLock(id, entry ? entry.titel : 'Das Projekt'))) return false;
  const rec = await kvGet(pKey(id));
  if (!rec || !rec.model) {
    releaseLock(id);
    state.library = state.library.filter((e) => e.id !== id);
    renderRecent();
    toast('Dieses Projekt ist nicht mehr im Browser gespeichert.', 6000);
    return false;
  }
  if (!(await leaveProject(id))) { releaseLock(id); return false; }
  enterRecord(rec);
  return true;
}

// neues oder aus Datei/Link geöffnetes Modell laden (das bisherige ist mit leaveProject verlassen); stay = die
// Übersicht bleibt offen (offenes Projekt in den Papierkorb gelegt)
function loadModel(model, { saved = null, file = null, fileId = null, listIndex = 0, basis = null, geaendert = 0, stay = false } = {}) {
  if (!stay) startUi.hide();
  state.model = sanitizeModel(model);
  modelChanged();
  state.pristine = null;
  lastPick = null;
  state.file = null;
  setBasis(basis);
  state.geaendert = geaendert || Date.now();
  state.geoeffnet = Date.now();
  state.quelle = file ? 'datei' : 'browser';
  lockLostId = null;
  trashedHere.delete(state.model.projekt.id);
  saveFailed = false;
  state.mergeGen = 0;
  mergeLog = [];
  requestLock(state.model.projekt.id);
  sessionSet('offen', state.model.projekt.id);
  if (file) rememberFile(file, fileId || state.model.projekt.id); else restoreFileHandle();
  state.listIndex = Number.isInteger(listIndex) && listIndex > 0 && listIndex < state.model.projekt.listen.length ? listIndex : 0;
  matUi.reset();
  state.picked = new Set();
  state.editingId = null;
  state.draft = newDraft();
  markDraftClean();
  state.saved = saved;
  history.reset(snapshot());
  scheduleAutosave();
  renderAll();
  renderRecent();
  collapseHeadIfFilled();
}

// leeres Projekt mit Firmenkopf und Standardsorte aus dem Profil
function blankModel() {
  const model = createModel();
  model.projekt.verfasser = state.profile.verfasser;
  model.projekt.listen[0] = createListe({ sorte: state.profile.standard.sorte || 'B500B' });
  return model;
}

// neue Liste ohne Rückfrage und ohne das Offene zu sichern (nach «in einem anderen Tab übernommen»)
function startNew() {
  releaseLock(state.model.projekt.id);
  loadModel(blankModel());
  toast('Neues Projekt.');
}

async function loadExample() {
  if (!(await confirmDraft())) return;
  const left = await leaveProject();
  if (!left) return;
  loadModel(exampleModel({ today: todayText() }));
  state.pristine = modelJson();
  toast(`Beispielprojekt geladen (alle Angaben erfunden).${left.saved ? ' Das vorherige steht unter «Projekte».' : ''}`, 6000);
}

// Masse als Text übernehmen; true = übernommen oder nichts zu tun
function applyFormTextInput() {
  const el = $('formTextInput');
  const text = el.value.trim();
  if (!text || text === formText(state.draft.form.schenkel)) { el.classList.remove('invalid'); return true; }
  const form = applyFormText(state.draft.form, text);
  el.classList.toggle('invalid', !form);
  if (!form) { toast(`Masse als Text «${text.length > 40 ? `${text.slice(0, 40)} …` : text}» nicht lesbar – z. B. 45-15-54-50 (cm), Winkel nach «/»: 45/90-15/-90-50.`, 6000); return false; }
  if (form.schenkel.length > LIMITS.schenkel) { el.classList.add('invalid'); toast(`Eine Form hat höchstens ${LIMITS.schenkel} Schenkel.`); return false; }
  const tooLong = form.schenkel.findIndex((s) => s.L > LIMITS.laenge);
  if (tooLong >= 0) { el.classList.add('invalid'); toast(`Schenkel ${tooLong + 1}: ${cmText(form.schenkel[tooLong].L)} cm – höchstens ${LIMITS.laenge / 10} cm.`, 6000); return false; }
  changeDraft((d) => { d.form = form; }, { fields: true });
  return true;
}

// Stückzahl aus Verteillänge und Abstand (e); die letzten Werte merkt sich der Browser
function spacingDialog() {
  let last = {};
  try { last = JSON.parse(prefGet('verteilung', '{}')) || {}; } catch { last = {}; }
  const dlg = document.createElement('dialog');
  dlg.className = 'profile-dialog choice-dialog spacing-dialog';
  dlg.innerHTML = `<form method="dialog"><h2>Stückzahl aus Verteilung</h2>
    <div class="form-grid">
      <label>Verteillänge <small>m</small><input type="text" inputmode="decimal" name="laenge" value="${esc(last.laenge || '')}" placeholder="z. B. 6.40"></label>
      <label>Abstand e <small>cm</small><input type="text" inputmode="decimal" name="abstand" value="${esc(last.abstand || '')}" placeholder="z. B. 15"></label>
      <label>Felder / Lagen <small>×</small><input type="text" inputmode="numeric" name="mal" value="${esc(last.mal || '1')}"></label>
      <label class="check"><input type="checkbox" name="rand"${last.rand === false ? '' : ' checked'}> Stab an beiden Rändern (+1)</label>
      <label class="check wide"><input type="checkbox" name="notiz"${last.notiz ? ' checked' : ''}> Abstand in die Bemerkung (e = … cm)</label>
    </div>
    <p class="spacing-result" aria-live="polite"></p>
    <div class="dialog-actions"><button value="ok" class="primary">Übernehmen</button><button value="cancel">Abbrechen</button></div></form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form');
  // ungültige Felder und mehr als die Höchstzahl: rot mit Meldung am Feld, kein Ergebnis (spacingFromFields)
  const read = () => spacingFromFields({ laenge: form.elements.laenge.value, abstand: form.elements.abstand.value, mal: form.elements.mal.value, ends: form.elements.rand.checked, ds: state.draft.ds });
  const show = () => {
    const { r, errors, error } = read();
    for (const key of ['laenge', 'abstand', 'mal']) {
      form.elements[key].classList.toggle('invalid', Boolean(errors[key]));
      form.elements[key].title = errors[key] || '';
    }
    const ds = state.draft.ds;
    dlg.querySelector('.spacing-result').innerHTML = r
      ? `= <b>${r.total} Stk.</b> (${r.gaps} Abstände à ${fixed(r.real / 10, 1)} cm${r.total !== r.each ? `, ${r.each} pro Feld` : ''})${ds <= 16 && r.total % 2 ? ' · bis Ø 16 verrechnet die Biegerei gerade Stückzahlen' : ''}`
      : error ? `⚠ ${esc(error)}` : 'Verteillänge und Abstand eingeben.';
    dlg.querySelector('button[value="ok"]').disabled = !r;
  };
  form.addEventListener('input', show);
  let done = false;
  const finish = (ok) => {
    if (done) return;
    const { r, e } = read();
    if (ok && !r) return;
    done = true;
    if (ok) {
      prefSet('verteilung', JSON.stringify({ laenge: form.elements.laenge.value, abstand: form.elements.abstand.value, mal: form.elements.mal.value, rand: form.elements.rand.checked, notiz: form.elements.notiz.checked }));
      const note = form.elements.notiz.checked ? `e = ${String(Math.round(e * 10) / 10).replace(/\.0$/, '')} cm` : null;
      changeDraft((d) => {
        d.stk = r.total;
        delete d.stkText;
        if (note) {
          const bem = String(d.bemerkung || '');
          d.bemerkung = /\be\s*=\s*[\d.,]+\s*cm\b/.test(bem) ? bem.replace(/\be\s*=\s*[\d.,]+\s*cm\b/, note) : [bem, note].filter(Boolean).join(', ');
        }
      }, { fields: true });
    }
    try { if (dlg.open) dlg.close(); } catch { /* schon zu */ }
    dlg.remove();
    $('stkInput').focus();
  };
  dlg.querySelectorAll('button[value]').forEach((b) => b.addEventListener('click', (event) => { event.preventDefault(); finish(b.value === 'ok'); }));
  form.addEventListener('submit', (event) => { event.preventDefault(); finish(true); });
  dlg.addEventListener('cancel', (event) => { event.preventDefault(); finish(false); });
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  show();
  (form.elements.laenge.value ? form.elements.abstand : form.elements.laenge).focus();
}

async function newList() {
  if (!(await confirmDraft())) return;
  const left = await leaveProject();
  if (!left) return;
  loadModel(blankModel());
  toast(left.saved ? 'Neues Projekt. Das vorherige steht unter «Projekte».' : 'Neues Projekt.');
}

function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- Datei: direkt hineinspeichern (Chrome, Edge) ----------
// File System Access: einmal Datei wählen, danach schreibt Strg+S still in diese Datei. Der Verweis liegt je Projekt
// (id) im Browser-Speicher (kv «dateien»), damit er nach dem Neuladen und in der Übersicht wieder gilt; der Browser
// fragt dann einmal pro Sitzung, ob die App die Datei wieder beschreiben darf. Ohne diese Schnittstelle (Firefox,
// Safari) wird wie bisher heruntergeladen.
const canPickFiles = () => typeof window.showSaveFilePicker === 'function' && typeof window.showOpenFilePicker === 'function';
const LIST_TYPES = [{ description: 'Eisenliste', accept: { 'application/json': [EXT_LIST] } }];
state.file = null; // { handle, name } der Datei zum offenen Projekt

function renderFileName() {
  const el = $('fileName');
  el.hidden = !state.file;
  el.textContent = state.file ? state.file.name : '';
  el.title = state.file ? `Strg+S speichert in diese Datei: ${state.file.name}` : '';
  $('saveButton').title = state.file ? `In «${state.file.name}» speichern (Strg+S)` : 'Projekt als Datei speichern (.eisenliste, Strg+S) – die sichere Ablage, der Browser-Speicher kann gelöscht werden';
}

// Datei zum offenen Projekt merken (oder vergessen): Verweis unter d:<id>, damit Strg+S nach dem Neuladen und beim
// Öffnen aus der Übersicht wieder in dieselbe Datei schreibt. expectId = id des Projekts, das jetzt in der Datei steht:
// Strg+S prüft vorher, ob das noch so ist. Eine Datei gehört immer nur zu einem Projekt – andere Verweise auf dieselbe
// Datei fallen weg (sonst überschriebe Strg+S dort später eine andere Fassung).
// trustTime = false: die Datei hat nicht den Stand von hier (eigenen Stand weitergeführt) – dann zählt beim Speichern
// nur der Inhalt, nicht die Änderungszeit.
let fileEpoch = 0; // zählt jedes Setzen des Verweises: ein langsames restoreFileHandle überschreibt kein neueres
async function rememberFile(handle, expectId = state.model.projekt.id, { trustTime = true } = {}) {
  // id vor dem ersten await: wechselt inzwischen das Projekt, gehört die Datei trotzdem zu dem, für das sie gewählt wurde
  const id = state.model.projekt.id;
  fileEpoch++;
  state.file = handle ? { handle, name: handle.name, expectId, modified: null, folder: null } : null;
  if (handle && state.quelle === 'browser') state.quelle = 'datei';
  renderFileName();
  // Änderungszeit merken (ohne Basis erkennt Strg+S daran, ob die Datei inzwischen anderswo geändert wurde) und ob
  // sie in einem Team-Ordner liegt (Hinweisdatei «wird bearbeitet von»)
  let modified = null;
  if (handle && trustTime) { try { modified = (await handle.getFile()).lastModified; } catch { modified = null; } }
  const folder = handle ? await locateInFolders(handle) : null;
  if (state.file && state.file.handle === handle && state.model.projekt.id === id) {
    state.file.modified = modified;
    state.file.folder = folder;
    if (folder) state.quelle = 'ordner';
    syncLockHint();
  }
  if (!handle) { await kvSetMany([[dKey(id), undefined]]); return; }
  const writes = [];
  if (typeof handle.isSameEntry === 'function') {
    for (const { key, value } of await kvList('d:')) {
      if (key === dKey(id) || !value || !value.handle) continue;
      try { if (await handle.isSameEntry(value.handle)) { writes.push([key, undefined]); team.links.delete(key.slice(2)); } } catch { /* Verweis unlesbar */ }
    }
  }
  writes.push([dKey(id), { handle, name: handle.name, expectId, modified, folder, at: Date.now() }]);
  if (folder) team.links.set(id, folder); else team.links.delete(id);
  await kvSetMany(writes);
}

// Verweis zum offenen Projekt nachladen (nach dem Öffnen aus der Übersicht): ein Strg+S gleich danach wartet darauf –
// sonst ginge es an der verknüpften Team-Datei vorbei in den Dateidialog bzw. Download
let fileRestoring = null;
function restoreFileHandle() {
  const p = restoreFileHandleNow().catch((error) => console.warn(error));
  fileRestoring = p;
  p.finally(() => { if (fileRestoring === p) fileRestoring = null; });
  return p;
}
async function restoreFileHandleNow() {
  const id = state.model.projekt.id;
  const epoch = ++fileEpoch;
  const e = await kvGet(dKey(id));
  if (state.model.projekt.id !== id || fileEpoch !== epoch) return; // inzwischen ein anderes Projekt bzw. eine andere Datei gewählt
  state.file = e && e.handle ? { handle: e.handle, name: e.name || e.handle.name, expectId: e.expectId || id, modified: e.modified || null, folder: e.folder || null } : null;
  renderFileName();
  syncLockHint();
}

async function mayWrite(handle) {
  const opts = { mode: 'readwrite' };
  if (typeof handle.queryPermission !== 'function') return true; // ohne Rechteabfrage (privater Ordner des Browsers)
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  return typeof handle.requestPermission === 'function' && (await handle.requestPermission(opts)) === 'granted';
}

function markSaved(json = modelJson()) {
  state.saved = json;
  scheduleAutosave();
  updateChrome();
}

// Inhalt einer vorhandenen Datei: Projekt-id, Änderungszeit, Grösse, Modell (bereinigt) mit JSON und «gespeichert
// von» ({ id: null } = leer oder keine Eisenliste; unreadable = liess sich gerade nicht lesen)
async function fileInfo(handle) {
  let file = null;
  let text = '';
  try {
    file = await handle.getFile();
    text = await file.text();
  } catch (error) {
    if (error && error.name === 'NotFoundError') throw error;
    return { id: null, modified: file ? file.lastModified : null, size: file ? file.size : null, model: null, meta: null, json: null, unreadable: true };
  }
  const info = { id: null, modified: file.lastModified, size: file.size, model: null, meta: null, json: null };
  try {
    const raw = JSON.parse(text.replace(/^\uFEFF/, ''));
    info.id = raw && raw.projekt && typeof raw.projekt.id === 'string' ? raw.projekt.id : null;
    const parsed = parseFile(text, handle.name);
    if (parsed && parsed.kind === 'model') Object.assign(info, { model: parsed.model, meta: parsed.meta, json: JSON.stringify(parsed.model) });
  } catch { /* kein JSON bzw. keine Eisenliste */ }
  return info;
}

// hat sich die Datei seit fileInfo geändert (Zeit oder Grösse)? Nicht lesbar: nein (das Schreiben zeigt den Fehler)
async function fileChangedSince(handle, cur) {
  try {
    const f = await handle.getFile();
    return f.lastModified !== cur.modified || f.size !== cur.size;
  } catch {
    return false;
  }
}

// Steht in der verknüpften Datei noch, was hier zuletzt gelesen oder gespeichert wurde (oder schon der Stand von hier)?
// Ohne Basis (vor dieser Fassung geöffnet) entscheidet die Änderungszeit.
function fileUnchanged(cur) {
  if (cur.json === modelJson() || (state.basis && cur.json === state.basis) || (state.saved && cur.json === state.saved)) return true;
  return !state.basis && Boolean(state.file && state.file.modified && cur.modified) && Math.abs(cur.modified - state.file.modified) <= 2000;
}

// Abstammung (meta.kette in der Datei): Fingerabdrücke der Stände, auf denen eine Datei aufbaut, der eigene zuerst.
// Datei einer älteren Fassung ohne Kette: nur ihr eigener Stand
const chainOf = (cur) => (cur && cur.meta && cur.meta.kette ? cur.meta.kette : cur && cur.json ? [standHash(cur.json)] : []);
function chainFor(json, ...more) {
  const out = [];
  for (const h of [standHash(json), ...more.flat()]) if (h && !out.includes(h)) out.push(h);
  return out.slice(0, KETTE_MAX);
}
// baut die Datei nicht auf dem Stand auf, den dieser Tab zuletzt dort gelesen oder gespeichert hat (state.anker)?
// Sagen lässt sich das nur bei Dateien mit Kette (ab dieser Fassung gespeichert)
const notDescended = (cur) => Boolean(state.anker && cur && cur.meta && cur.meta.kette && cur.meta.kette.length && !cur.meta.kette.includes(state.anker));
// Basis setzen: Stand der Datei, wie dieser Tab ihn zuletzt gelesen oder geschrieben hat, samt Fingerabdruck (anker)
function setBasis(json, anker = undefined) {
  state.basis = json;
  state.anker = anker !== undefined ? anker : json && json !== 'null' ? standHash(json) : null;
}
// Konfliktkopie ins Original zusammengeführt: beim nächsten Speichern dorthin kommt auch die Abstammung der Kopie in
// die Kette (wer die Kopie geschrieben hat, führt danach mit Basis zusammen statt jede Liste zu fragen)
let copyChain = null; // { id, kette }

// as = neue Datei wählen («Speichern unter …»); copy = als Kopie herunterladen (die verknüpfte Datei bleibt, wie sie
// ist – darum zählt das nicht als gesichert). Ergebnis: { ziel: 'datei', handle } | { ziel: 'download' } | null
let saving = false;
async function saveFile({ as = false, copy = false } = {}) {
  if (saving) return null;
  saving = true;
  try {
    if (fileRestoring) await fileRestoring;
    // offene Frage «Revision anlegen?» zuerst beantworten (sie kann die Änderung zurücknehmen)
    if (pendingIssue) await pendingIssue;
    return await saveFileNow({ as, copy });
  } finally {
    saving = false;
  }
}
async function saveFileNow({ as, copy }) {
  const id = state.model.projekt.id; // wechselt während des Schreibens das Projekt, gilt das Ergebnis diesem
  const meta = (kette) => ({ gespeichert: new Date().toISOString(), von: prefGet('name', ''), kette });
  let json = modelJson(); // als gesichert gilt dieser Stand, auch wenn während des Schreibens weitergetippt wird
  // Abstammung ohne gelesenen Dateistand (neue Datei, Überschreiben): der Stand von hier und der, von dem er stammt.
  // ownAnker vor dem Zusammenführen festhalten (danach zeigt state.anker auf den gelesenen Dateistand)
  const ownAnker = state.anker;
  let kette = chainFor(json, ownAnker ? [ownAnker] : []);
  let data = serializeModel(state.model, meta(kette));
  const name = `${fileBaseName(state.model)}${EXT_LIST}`;
  // direkt in die Datei: mit Dateidialog oder in eine schon verknüpfte Datei (z. B. aus dem Team-Ordner)
  if (!copy && (canPickFiles() || Boolean(!as && state.file && state.file.handle))) {
    let handle = null;
    try {
      const linked = !as && state.file && state.file.handle;
      // «Speichern unter …» beginnt im Team-Ordner, wenn einer verbunden ist
      const start = team.folders.find((f) => f.granted);
      handle = linked || await window.showSaveFilePicker({ id: start ? 'eisenlister-team' : 'eisenlister', ...(start ? { startIn: start.handle } : {}), suggestedName: name, types: LIST_TYPES });
      if (!(await mayWrite(handle))) {
        toast('Ohne Erlaubnis kann der Browser nicht in die Datei schreiben – «Speichern unter …» wählt eine neue.', 7000);
        return null;
      }
      let mergeNote = '';
      // im Dateidialog eine Datei gewählt, in der schon dieses Projekt steht (Team-Datei nach «gibt es nicht mehr»,
      // «Speichern unter …» auf die eigene Datei, Stand aus einer Sicherung): wie eine verknüpfte – erst lesen und
      // zusammenführen, sonst wären Änderungen von anderen still weg. Ein anderes Projekt darin: fragen
      let check = Boolean(linked);
      if (!linked) {
        let cur = null;
        try { cur = await fileInfo(handle); } catch { cur = null; }
        if (state.model.projekt.id !== id) return null;
        if (cur && cur.id === id) check = true;
        else if (cur && cur.id) {
          const choice = await askChoice({
            title: `In «${handle.name}» steht ein anderes Projekt`,
            text: `Die gewählte Datei enthält ${cur.model ? `«${projectTitle(cur.model)}»` : 'ein anderes Projekt'}. Überschreiben ersetzt es durch dieses Projekt.`,
            choices: [{ value: 'as', label: 'Andere Datei wählen …', primary: true }, { value: 'over', label: 'Überschreiben' }, { value: 'cancel', label: 'Abbrechen' }],
          });
          if (choice === 'cancel' || state.model.projekt.id !== id) return null;
          if (choice === 'as') return saveFileNow({ as: true, copy: false });
        }
      }
      if (check) {
        // steht in der Datei noch das, was die App zuletzt dort gelesen oder gespeichert hat? Unmittelbar vor dem
        // Schreiben nochmals nachsehen: Rückfragen können dauern, inzwischen kann jemand wieder gespeichert haben –
        // dann dasselbe nochmals (höchstens viermal)
        const expectId = linked ? state.file.expectId : id;
        for (let round = 0; round < 4; round++) {
          const cur = await fileInfo(handle);
          if (state.model.projekt.id !== id) return null; // inzwischen ein anderes Projekt offen
          const other = cur.id && cur.id !== expectId && cur.id !== id;
          if (cur.unreadable || (!cur.model && !other)) {
            // nicht lesbar, leer oder halb abgeglichen ist nicht «unverändert»: blind geschrieben gingen Änderungen
            // von dort verloren
            const choice = await askChoice({
              title: `«${handle.name}» gerade nicht lesbar`,
              text: `Die Datei lässt sich im Moment nicht lesen${cur.unreadable ? '' : ' oder ist leer bzw. unvollständig'} (OneDrive noch nicht abgeglichen, gesperrt oder Netz weg). Ohne sie zu lesen, könnte Speichern Änderungen von anderen überschreiben – am besten etwas später nochmals speichern.`,
              choices: [{ value: 'cancel', label: 'Abbrechen', primary: true }, { value: 'as', label: 'Speichern unter …' }, { value: 'over', label: 'Trotzdem überschreiben' }],
            });
            if (choice === 'cancel' || state.model.projekt.id !== id) return null;
            if (choice === 'as') return saveFileNow({ as: true, copy: false });
            break;
          }
          if (other) {
            const choice = await askChoice({
              title: `«${handle.name}» überschreiben?`,
              text: 'In der Datei steht inzwischen ein anderes Projekt oder eine andere Fassung (anderswo gespeichert). Überschreiben ersetzt sie durch dieses Projekt.',
              choices: [{ value: 'as', label: 'Speichern unter …', primary: true }, { value: 'over', label: 'Überschreiben' }, { value: 'cancel', label: 'Abbrechen' }],
            });
            if (choice === 'cancel' || state.model.projekt.id !== id) return null;
            if (choice === 'as') return saveFileNow({ as: true, copy: false });
            break;
          }
          if (!fileUnchanged(cur)) {
            // dasselbe Projekt, inzwischen anderswo gespeichert (Kollege, anderer Rechner, Tab): zusammenführen
            const merged = await mergeIntoHere(cur, id);
            if (!merged) return null;
            mergeNote = [mergeNote, merged.note].filter(Boolean).join(' ');
          }
          // die neue Datei baut auf dem gelesenen Stand auf (unverändert oder zusammengeführt)
          json = modelJson();
          const extra = copyChain && copyChain.id === id ? copyChain.kette : [];
          const own = chainOf(cur);
          // der neue Stand baut auf der Datei und auf dem eigenen Stand auf (zusammengeführt): beide in die Kette
          kette = chainFor(json, own.slice(0, 1), ownAnker ? [ownAnker] : [], extra.slice(0, 1), own.slice(1), extra.slice(1));
          data = serializeModel(state.model, meta(kette));
          if (!(await fileChangedSince(handle, cur))) break;
        }
      }
      const foreign = state.file && state.file.handle === handle && state.file.folder ? await foreignLock(state.file.folder) : null;
      const w = await handle.createWritable();
      try {
        await w.write(data);
        await w.close();
      } catch (error) {
        try { await w.abort(); } catch { /* schon zu */ }
        throw error;
      }
      if (state.model.projekt.id !== id) {
        // während des Schreibens ein anderes Projekt geöffnet: Verweis für das gespeicherte nachführen, sonst nichts
        if (!linked) await kvSetMany([[dKey(id), { handle, name: handle.name, expectId: id, modified: null, folder: null, at: Date.now() }]]);
        toast(`Gespeichert in «${handle.name}».`, 3200);
        return { ziel: 'datei', handle };
      }
      await rememberFile(handle);
      if (state.model.projekt.id !== id) return { ziel: 'datei', handle }; // inzwischen ein anderes Projekt offen
      setBasis(json, kette[0]);
      if (copyChain && copyChain.id === id) copyChain = null;
      for (let g = 0; g < state.mergeGen; g++) if (mergeLog[g]) mergeLog[g].written = true; // für die Meldung bei Strg+Z
      markSaved(json);
      // nach dem Speichern den Ordner neu einlesen (ein laufendes Einlesen hat die Datei noch mit der alten Zeit)
      if (team.folders.length) Promise.resolve(team.scanning).catch(() => {}).then(() => scanTeam());
      const note = draftNote('in der Datei');
      const lockNote = foreign ? ` ${foreign.von || 'Jemand'} hat das Projekt seit ${timeText(foreign.seit)} offen – dort werden die Stände beim Speichern zusammengeführt.` : '';
      const long = note || mergeNote || lockNote;
      toast(`Gespeichert in «${handle.name}».${mergeNote ? ` ${mergeNote}` : ''}${lockNote}${note}`, long ? 10000 : 3200);
      return { ziel: 'datei', handle };
    } catch (error) {
      if (error && error.name === 'AbortError') return null; // Dialog abgebrochen
      console.warn(error);
      // die gewählte bzw. verknüpfte Datei ist nicht geschrieben: der Stand kommt in den Download-Ordner, gilt aber nicht
      // als gespeichert (in der Team-Datei steht weiter der alte Stand)
      const fname = handle ? handle.name : name;
      if (error && error.name === 'NotFoundError' && state.file && handle === state.file.handle) {
        await rememberFile(null); // Datei verschoben oder gelöscht: nächstes Strg+S fragt nach einer Datei
        toast(`«${fname}» gibt es nicht mehr (verschoben, gelöscht oder Laufwerk getrennt). Der Stand liegt jetzt im Download-Ordner, gilt aber nicht als gespeichert – Strg+S fragt nach einer Datei (wer die alte wieder wählt, führt zusammen).`, 14000);
      } else {
        toast(`Nicht in «${fname}» gespeichert (Datei gesperrt, Netz weg?). Der Stand liegt als Kopie im Download-Ordner – später nochmals Strg+S.`, 14000);
      }
      download(name, data, 'application/json');
      return { ziel: 'download' };
    }
  }
  download(name, data, 'application/json');
  const note = draftNote('in der Datei');
  if (copy) toast(`Kopie heruntergeladen${state.file ? ' – die verknüpfte Datei ist unverändert' : ''}.${note}`, note ? 8000 : 3200);
  else { markSaved(json); if (note) toast(`Heruntergeladen.${note}`, 8000); }
  return { ziel: 'download' };
}

// ---------- Zusammenführen beim Speichern (merge.js) ----------
const HEAD_LABELS = { objekt: 'Objekt', adresse: 'Adresse', verfasser: 'Verfasser', unternehmer: 'Unternehmer' };
const listText = (titles) => titles.map((t) => `«${t}»`).join(', ');
const WHAT = { neu: ' (neu)', geloescht: ' (dort gelöscht)', geaendert: '', status: ' (Status)' };

// Stand aus der Datei (cur) mit dem von hier zusammenführen; bei Konflikten je Liste fragen. null = abgebrochen,
// sonst { note } für die Meldung. Das Ergebnis ist danach offen (ein Schritt im Verlauf: Strg+Z nimmt es zurück).
// Baut die Datei nicht auf dem Stand auf, von dem die Basis stammt (fremd: z. B. jemand hat eine ältere Fassung oder
// eine Sicherung darüber gespeichert), sagt die Basis nichts darüber, wer was geändert hat: ohne Basis zusammenführen
// (jede verschiedene Liste wird gefragt) – sonst gälte ein alter Stand dort still als «dort geändert».
async function mergeIntoHere(cur, id = state.model.projekt.id) {
  const von = (cur.meta && cur.meta.von) || '';
  const who = von || 'jemand anderem'; // nach «von», «mit»
  const fremd = notDescended(cur);
  let basis = null;
  if (!fremd) try { basis = state.basis ? JSON.parse(state.basis) : null; } catch { basis = null; }
  let r = mergeProject(basis, state.model, cur.model, { von });
  if (r.conflicts.length) {
    const choices = {};
    for (const c of r.conflicts) {
      const choice = await askConflict(c, von, fremd);
      if (choice === 'cancel') { toast('Nicht gespeichert – die Datei ist unverändert.', 5000); return null; }
      if (state.model.projekt.id !== id) break;
      choices[c.id] = choice;
    }
    // während der Fragen ein anderes Projekt geöffnet (Übersicht, anderer Tab): nichts vermischen
    if (state.model.projekt.id !== id) { toast('Nicht gespeichert – inzwischen ist ein anderes Projekt offen.', 6000); return null; }
    r = mergeProject(basis, state.model, cur.model, { von, choices });
  }
  if (r.overflow) {
    toast(`Nicht gespeichert: Zusammen mit dem Stand von ${who} wären es ${r.overflow} Listen, ein Projekt hat höchstens ${MAX_LISTEN}. Bitte Listen in ein eigenes Projekt verschieben oder hier löschen und nochmals speichern – die Datei ist unverändert.`, 12000);
    return null;
  }
  applyMerged(r.changed ? r.model : null, cur.json, fremd, r.conflicts);
  const parts = [];
  if (fremd && r.changed) parts.push(`Die Datei baut nicht auf deinem letzten Stand auf (${von ? `von ${von} ` : ''}aus einer anderen Fassung gespeichert) – zusammengeführt, ohne zu wissen, welche Seite neuer ist.`);
  const taken = [...r.fromTheirs.map((x) => `«${x.title}»${WHAT[x.what] || ''}`), ...r.headFromTheirs.map((f) => HEAD_LABELS[f] || f)];
  if (taken.length) parts.push(`Von ${who} übernommen: ${taken.join(', ')}.`);
  const both = r.conflicts.filter((c) => c.choice === 'both' && c.kind === 'beide');
  if (both.length) parts.push(`Beide Stände behalten bei ${listText(both.map((c) => c.title))} – der von ${who} steht als eigene Liste daneben.`);
  if (r.headKept.length) parts.push(`Im Projektkopf gilt dein Wert bei ${r.headKept.map((f) => HEAD_LABELS[f] || f).join(', ')} (${von || 'jemand anders'} hatte ihn auch geändert).`);
  if (!parts.length && r.changed) parts.push(`Die Datei war inzwischen von ${who} gespeichert worden – zusammengeführt.`);
  return { note: parts.join(' ') };
}

function askConflict(c, von, fremd = false) {
  const who = von || 'jemand anders'; // «… hat», «Du und … habt»
  const theirs = von ? `Die von ${von}` : 'Die aus der Datei';
  if (fremd && c.kind === 'beide') {
    return askChoice({
      title: `Liste «${c.title}»: hier und in der Datei verschieden`,
      text: `Welche Seite neuer ist, lässt sich nicht sagen – die Datei baut nicht auf deinem letzten Stand auf (${von ? `${von} hat` : 'jemand hat'} sie aus einer anderen Fassung gespeichert, z. B. einer älteren Datei oder einer Sicherung). «Beide behalten» legt die aus der Datei als eigene Liste daneben – so geht nichts verloren.`,
      choices: [{ value: 'both', label: 'Beide behalten', primary: true }, { value: 'mine', label: 'Meine' }, { value: 'theirs', label: theirs }, { value: 'cancel', label: 'Abbrechen' }],
    });
  }
  if (c.kind === 'geloescht-dort') {
    return askChoice({
      title: `Liste «${c.title}»: dort gelöscht`,
      text: `${who[0].toUpperCase()}${who.slice(1)} hat diese Liste gelöscht, du hast sie seit dem Öffnen geändert.`,
      choices: [{ value: 'mine', label: 'Behalten', primary: true }, { value: 'theirs', label: 'Löschen' }, { value: 'cancel', label: 'Abbrechen' }],
    });
  }
  if (c.kind === 'geloescht-hier') {
    return askChoice({
      title: `Liste «${c.title}»: hier gelöscht`,
      text: `Du hast diese Liste gelöscht, ${who} hat sie inzwischen geändert.`,
      choices: [{ value: 'theirs', label: 'Wiederherstellen', primary: true }, { value: 'mine', label: 'Gelöscht lassen' }, { value: 'cancel', label: 'Abbrechen' }],
    });
  }
  return askChoice({
    title: `Liste «${c.title}»: beide geändert`,
    text: `Du und ${who} habt diese Liste seit dem Öffnen geändert. «Beide behalten» legt die von ${von || 'jemand anderem'} als eigene Liste daneben – so geht nichts verloren.`,
    choices: [{ value: 'both', label: 'Beide behalten', primary: true }, { value: 'mine', label: 'Meine' }, { value: 'theirs', label: theirs }, { value: 'cancel', label: 'Abbrechen' }],
  });
}

// zusammengeführten Stand übernehmen (model null: nichts zu ändern): offene Liste (nach id) und bearbeitete Position
// bleiben, wenn es sie noch gibt. Neue Basis ist der gelesene Dateistand – der offene Stand enthält ihn; scheitert
// danach das Schreiben, fragt das nächste Speichern nicht dieselben Konflikte nochmals (sonst zweite Kopie).
// Ein eigener Schritt im Verlauf; Strg+Z darüber setzt auch die Basis zurück (restoreMergeGen).
// fremd: die Datei baut nicht auf der Basis auf – Rückgängig führt danach ohne Basis zusammen.
// conflicts: die Entscheidungen (für Strg+Z: was mit «Meine»/«Gelöscht lassen» verworfen wurde, kommt nach dem Schreiben
// nicht wieder). kopien: Listen, die das Zusammenführen als «… (Stand von …)» neu angelegt hat – Strg+Z nimmt sie auch aus
// der Basis, damit sie beim nächsten Speichern aus der Datei wieder dazukommen, statt als «hier gelöscht» still aus der
// Datei zu fallen (Gesamtprüfung 26.12.2026, D-1/D-5)
function applyMerged(model, fileJson, fremd = false, conflicts = []) {
  if (!model) { setBasis(fileJson); return; }
  const kopien = neueKopien(state.model, fileJson, model);
  const verworfen = conflicts.some((c) => c.choice === 'mine' && (c.kind === 'beide' || c.kind === 'geloescht-hier'));
  mergeLog.length = state.mergeGen;
  mergeLog.push({ before: fremd ? null : state.basis, after: fileJson, kopien, verworfen });
  setBasis(fileJson);
  history.seal(); // die letzte eigene Änderung bleibt ein eigener Schritt
  const openId = liste().id;
  const before = JSON.stringify(liste());
  const id = state.model.projekt.id;
  state.model = sanitizeModel(model);
  state.model.projekt.id = id;
  modelChanged();
  state.geaendert = Date.now();
  const i = state.model.projekt.listen.findIndex((l) => l.id === openId);
  state.listIndex = i >= 0 ? i : 0;
  if (state.editingId && !(liste().positionen || []).some((p) => p.id === state.editingId)) state.editingId = null;
  // Matten-Editor neu aufbauen, die Eingabe darin bleibt (angefangene Matte; ist die bearbeitete Matte weg, steht
  // sie als neue, noch nicht hinzugefügte im Editor) – solange dieselbe Liste offen ist
  if (isMatList() && JSON.stringify(liste()) !== before) {
    const work = liste().id === openId ? matUi.getWork() : null;
    matUi.reset();
    if (work) matUi.setWork(work);
  }
  lastPick = null;
  state.mergeGen++;
  history.record(snapshot());
  history.seal();
  scheduleAutosave();
  renderAll();
}

// ---------- Team-Ordner (folder.js) ----------
// Ein Ordner auf dem Netzlaufwerk oder in OneDrive mit den .eisenliste-Dateien des Teams (nur Chrome/Edge am Desktop).
// Der Verweis liegt im Browser (kv «ordner»); nach dem Neuladen fragt der Browser einmal, ob die App wieder hinein
// darf (dafür braucht es einen Klick: «Ordner wieder verbinden»). Je Ordner merkt sich der Browser, was er schon
// gelesen hat (kv f:<key>), und liest beim nächsten Mal nur Geändertes.
const canFolders = () => typeof window.showDirectoryPicker === 'function';
const team = { folders: [], results: new Map(), scannedAt: 0, scanning: null, ready: null, links: new Map() };
// folders: [{ key, handle, name, granted }]; results: key → { items: [{ path, name, entry, error }], locks, cache }
const RESCAN_MS = 20000;

const timeText = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '?';
  const time = d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('de-CH')} ${time}`;
};

async function permitted(handle, ask = false) {
  const opts = { mode: 'readwrite' };
  try {
    if (typeof handle.queryPermission !== 'function') return true;
    if ((await handle.queryPermission(opts)) === 'granted') return true;
    return ask && typeof handle.requestPermission === 'function' && (await handle.requestPermission(opts)) === 'granted';
  } catch {
    return false;
  }
}

// Stand aus dem Zwischenspeicher, bis der Ordner (wieder) gelesen ist
function resultFromCache(cache) {
  const items = Object.entries(cache || {}).filter(([, c]) => c && c.entry).map(([path, c]) => ({ path, name: path.split('/').pop(), entry: c.entry, error: '' }));
  return { items: markConflictCopies(items), locks: {}, cache: cache || {} };
}

async function loadFolders() {
  const saved = await kvGet('ordner');
  team.folders = [];
  for (const f of Array.isArray(saved) ? saved : []) {
    if (!f || !f.handle || !f.key) continue;
    team.folders.push({ key: f.key, handle: f.handle, name: f.name || f.handle.name || 'Ordner', granted: await permitted(f.handle) });
    team.results.set(f.key, resultFromCache(await kvGet(`f:${f.key}`)));
  }
  renderFolderButton();
}

const saveFolders = () => kvSetMany([['ordner', team.folders.map(({ key, handle, name }) => ({ key, handle, name }))]], { strict: true });

// alle erlaubten Ordner einlesen (nur Neues und Geändertes wird gelesen); loud = Ergebnis melden
function scanTeam({ loud = false } = {}) {
  if (team.scanning) return team.scanning;
  team.scanning = (async () => {
    const notes = [];
    await loadLinks();
    for (const f of team.folders) {
      if (!f.granted) continue;
      try {
        const prev = team.results.get(f.key);
        // «Neu einlesen»: auch Dateien, die beim letzten Mal kaputt waren, nochmals lesen
        const cache = prev ? (loud ? Object.fromEntries(Object.entries(prev.cache).filter(([, v]) => !v.error)) : prev.cache) : {};
        const r = await scanFolder(f.handle, cache);
        team.results.set(f.key, { items: r.items, locks: r.locks, cache: r.cache });
        await kvSetMany([[`f:${f.key}`, r.cache]]);
        const ok = r.items.filter((it) => it.entry).length;
        const bad = r.items.length - ok;
        notes.push(`«${f.name}»: ${ok === 1 ? '1 Eisenliste' : `${ok} Eisenlisten`}${bad ? `, ${bad} nicht lesbar (offline oder kaputt)` : ''}`);
      } catch (error) {
        // Laufwerk getrennt oder Erlaubnis entzogen: der letzte Stand bleibt sichtbar
        console.warn(error);
        if (error && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) f.granted = false;
        notes.push(`«${f.name}» liess sich nicht lesen${error && error.name === 'NotFoundError' ? ' (verschoben, umbenannt oder Laufwerk getrennt)' : ''}`);
      }
    }
    team.scannedAt = Date.now();
    renderFolderButton();
    renderRecent();
    noteFileChanged();
    if (loud && notes.length) toast(`Team-Ordner ${notes.join('; ')}. Die Projekte stehen in der Übersicht «Projekte».`, 7000);
  })().finally(() => { team.scanning = null; });
  return team.scanning;
}

// Verweise d:<id> mit Ordner und Pfad (für die Übersicht: welche Datei zum Stand im Browser gehört)
async function loadLinks() {
  try {
    team.links = new Map((await kvList('d:')).filter((x) => x.value && x.value.folder).map((x) => [x.key.slice(2), x.value.folder]));
  } catch { /* bleibt */ }
}

// Die offene, verknüpfte Datei wurde inzwischen anderswo gespeichert (Ordner neu eingelesen): einmal je neuem Stand
// sagen – sonst zeigten Editor, Druck und Export still den alten Stand, bis jemand Strg+S drückt
let fileChangeNoted = '';
function noteFileChanged() {
  const f = state.file;
  if (!f || !f.folder || !f.modified) return;
  const res = team.results.get(f.folder.key);
  const c = res && res.cache ? res.cache[f.folder.path] : null;
  // nur, wenn die Datei neuer ist als der Stand hier (ein Einlesen, das vor dem eigenen Speichern begann, hat die alte Zeit)
  if (!c || !c.lastModified || c.lastModified <= f.modified + 2000 || !c.entry || c.entry.id !== state.model.projekt.id) return;
  const sig = `${state.model.projekt.id}|${c.lastModified}`;
  if (fileChangeNoted === sig) return;
  fileChangeNoted = sig;
  const who = c.entry.von || 'jemand anderem';
  const mine = state.basis !== null && modelJson() !== state.basis;
  const { key, path } = f.folder;
  toast(`«${f.name}» wurde inzwischen von ${who} gespeichert – hier steht noch der Stand davor (auch für Druck und Export).${mine ? ' Beim Speichern kommen die Änderungen von dort dazu.' : ''}`, 15000, { action: { label: 'Dateistand laden', run: () => openFolderItem(key, path) } });
}

function renderFolderButton() {
  const b = $('folderButton');
  b.hidden = !canFolders();
  const waiting = team.folders.filter((f) => !f.granted);
  b.classList.toggle('needs', waiting.length > 0);
  if (!team.folders.length) {
    b.textContent = 'Team-Ordner …';
    b.title = 'Ordner auf dem Netzlaufwerk oder in OneDrive verbinden: seine Eisenlisten stehen dann in der Übersicht «Projekte», und wer speichert, nimmt die Änderungen der anderen mit';
  } else if (waiting.length) {
    b.textContent = '⟳ Ordner verbinden';
    b.title = `Der Browser fragt nach dem Neuladen, ob Eisenlister wieder in ${waiting.map((f) => `«${f.name}»`).join(', ')} darf`;
  } else {
    b.textContent = `Ordner: ${team.folders.map((f) => f.name).join(', ')}`;
    b.title = 'Team-Ordner: neu einlesen, weiteren verbinden oder trennen';
  }
}

async function folderCommand() {
  if (team.folders.some((f) => !f.granted)) { await reconnectFolders(); return; }
  if (!team.folders.length) { await connectFolder(); return; }
  const n = [...team.results.values()].reduce((s, r) => s + r.items.filter((it) => it.entry).length, 0);
  const choice = await askChoice({
    title: 'Team-Ordner',
    text: `Verbunden: ${team.folders.map((f) => `«${f.name}»`).join(', ')} mit ${n === 1 ? '1 Eisenliste' : `${n} Eisenlisten`} (in der Übersicht). Wer speichert, nimmt die Änderungen der anderen mit; offene Projekte zeigen «offen bei …».`,
    choices: [{ value: 'scan', label: 'Neu einlesen', primary: true }, { value: 'add', label: 'Weiteren Ordner …' }, { value: 'drop', label: 'Trennen' }, { value: 'cancel', label: 'Abbrechen' }],
  });
  if (choice === 'scan') await scanTeam({ loud: true });
  else if (choice === 'add') await connectFolder();
  else if (choice === 'drop') await disconnectFolders();
}

async function reconnectFolders() {
  for (const f of team.folders) if (!f.granted) f.granted = await permitted(f.handle, true);
  renderFolderButton();
  if (team.folders.some((f) => f.granted)) await scanTeam({ loud: true });
  else toast('Ohne Erlaubnis kann Eisenlister den Ordner nicht lesen – nochmals «Ordner verbinden» und «Zulassen» wählen.', 7000);
}

// handle = schon gewählter Ordner (Test: OPFS-Verzeichnis), sonst Ordnerdialog
async function connectFolder(handle = null) {
  if (!handle) {
    try {
      handle = await window.showDirectoryPicker({ id: 'eisenlister-team', mode: 'readwrite' });
    } catch (error) {
      if (!(error && error.name === 'AbortError')) toast('Der Ordner liess sich nicht verbinden.', 6000);
      return;
    }
  }
  for (const f of team.folders) {
    let same = false;
    try { same = await f.handle.isSameEntry(handle); } catch { same = false; }
    if (same) {
      f.handle = handle;
      f.granted = await permitted(handle, true);
      await saveFolders();
      await scanTeam({ loud: true });
      return;
    }
  }
  if (team.folders.length) {
    const choice = await askChoice({
      title: 'Weiteren Ordner verbinden?',
      text: `Verbunden ist schon ${team.folders.map((f) => `«${f.name}»`).join(', ')}. «${handle.name || 'Ordner'}» kann dazukommen oder ihn ersetzen.`,
      choices: [{ value: 'add', label: 'Zusätzlich verbinden', primary: true }, { value: 'replace', label: 'Ersetzen' }, { value: 'cancel', label: 'Abbrechen' }],
    });
    if (choice === 'cancel') return;
    if (choice === 'replace') { await dropLockHint(); await dropFolders(); } // eigene Hinweisdatei im alten Ordner weg
  }
  team.folders.push({ key: newId(), handle, name: handle.name || 'Ordner', granted: await permitted(handle, true) });
  await saveFolders();
  renderFolderButton();
  if (!prefGet('name', '')) await askName();
  await scanTeam({ loud: true });
  relocateOpenFile(); // die offene Datei liegt vielleicht im neuen Ordner (Hinweisdatei)
}

// liegt die verknüpfte Datei (noch) in einem verbundenen Ordner? Nur das nachführen – Änderungszeit und Basis bleiben
async function relocateOpenFile() {
  const file = state.file;
  if (!file || !file.handle) return;
  const id = state.model.projekt.id;
  const folder = await locateInFolders(file.handle);
  if (state.file !== file || state.model.projekt.id !== id) return;
  file.folder = folder;
  if (folder) state.quelle = 'ordner';
  const e = await kvGet(dKey(id));
  if (e && e.handle) await kvSetMany([[dKey(id), { ...e, folder }]]);
  syncLockHint();
}

async function dropFolders() {
  await kvSetMany(team.folders.map((f) => [`f:${f.key}`, undefined]));
  team.folders = [];
  team.results.clear();
}

async function disconnectFolders() {
  await dropLockHint();
  await dropFolders();
  await saveFolders();
  await relocateOpenFile();
  renderFolderButton();
  renderRecent();
  toast('Team-Ordner getrennt. Die Dateien darin bleiben, wie sie sind; geöffnete Projekte speichern weiter in ihre Datei.', 6000);
}

// Name oder Kürzel für «gespeichert von» und «offen bei» (nur in diesem Browser; auch im Profil änderbar)
function askName() {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'profile-dialog choice-dialog';
    dlg.innerHTML = `<form method="dialog"><h2>Wer bist du?</h2>
      <p>Im Team-Ordner sieht man so, wer eine Liste zuletzt gespeichert hat und wer sie gerade offen hat. Der Name bleibt in diesem Browser (änderbar unter «Profil»).</p>
      <label>Name oder Kürzel <input type="text" name="name" maxlength="60" placeholder="z. B. M. Keller oder MK" autocomplete="name"></label>
      <div class="dialog-actions"><button value="ok" class="primary">Übernehmen</button><button value="cancel">Später</button></div></form>`;
    document.body.appendChild(dlg);
    const input = dlg.querySelector('input');
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      const name = ok ? input.value.trim().slice(0, 60) : '';
      if (name) prefSet('name', name);
      try { if (dlg.open) dlg.close(); } catch { /* schon zu */ }
      dlg.remove();
      resolve(name);
    };
    dlg.querySelectorAll('button[value]').forEach((b) => b.addEventListener('click', (event) => { event.preventDefault(); finish(b.value === 'ok'); }));
    dlg.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); finish(true); });
    dlg.addEventListener('cancel', (event) => { event.preventDefault(); finish(false); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    input.focus();
  });
}

// liegt die Datei in einem verbundenen Ordner? { key, path } oder null
async function locateInFolders(handle) {
  for (const f of team.folders) {
    try {
      const parts = typeof f.handle.resolve === 'function' ? await f.handle.resolve(handle) : null;
      if (parts && parts.length) return { key: f.key, path: parts.join('/') };
    } catch { /* kein Zugriff */ }
  }
  return null;
}

// Datei aus dem Team-Ordner öffnen (Übersicht): Hinweis «wird bearbeitet von» zeigen, dann wie eine Datei öffnen
async function openFolderItem(key, path) {
  const f = team.folders.find((x) => x.key === key);
  if (!f) return;
  if (!f.granted) {
    await reconnectFolders();
    if (!f.granted) return;
  }
  let loc;
  try {
    loc = await resolvePath(f.handle, path);
  } catch {
    toast(`«${path}» gibt es im Ordner «${f.name}» nicht mehr (verschoben, umbenannt oder gelöscht).`, 7000);
    scanTeam();
    return;
  }
  const info = await readLock(loc.dir, loc.name);
  if (lockActive(info, HINT_TAB)) {
    const choice = await askChoice({
      title: 'Wird gerade bearbeitet',
      text: `${info.von || 'Jemand'} hat «${loc.name}» seit ${timeText(info.seit)} offen und noch nicht gespeichert. Ändert ihr beide, führt Eisenlister die Stände beim Speichern zusammen; wer dieselbe Liste ändert, wird gefragt.`,
      choices: [{ value: 'open', label: 'Trotzdem öffnen', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
    });
    if (choice !== 'open') return;
  }
  let file;
  try {
    file = await loc.handle.getFile();
  } catch (error) {
    toast(`«${loc.name}» liess sich nicht lesen${error && error.name === 'NotReadableError' ? ' (offline oder nur online in OneDrive?)' : ''}.`, 7000);
    return;
  }
  await openFile(file, loc.handle, { team: true });
}

// OneDrive-Konfliktkopie (dieselbe Projekt-id wie das Original) ins Original zusammenführen: Original öffnen, den
// Stand der Kopie dazunehmen und in die Originaldatei speichern. Einen gemeinsamen Ursprung gibt es nicht – welche
// Seite eine Liste geändert hat, weiss niemand; darum wird jede Liste, die verschieden ist, einzeln gefragt (Listen,
// die es nur auf einer Seite gibt, bleiben). Die Kopie bleibt im Ordner: Team-Dateien löscht Eisenlister nicht.
async function mergeConflictCopy(key, copyPath, origPath) {
  const f = team.folders.find((x) => x.key === key);
  if (!f || !origPath) return;
  if (!f.granted) {
    await reconnectFolders();
    if (!f.granted) return;
  }
  let orig;
  try {
    orig = await resolvePath(f.handle, origPath);
  } catch {
    toast(`Das Original «${origPath}» gibt es im Ordner «${f.name}» nicht mehr – nichts zusammengeführt.`, 8000);
    scanTeam();
    return;
  }
  let copy;
  try {
    const loc = await resolvePath(f.handle, copyPath);
    const file = await loc.handle.getFile();
    const parsed = parseFile(await file.text(), file.name);
    if (parsed.kind !== 'model') throw new Error('keine Eisenliste');
    copy = { model: parsed.model, name: loc.name, kette: parsed.meta && parsed.meta.kette ? parsed.meta.kette : [standHash(JSON.stringify(parsed.model))] };
  } catch {
    toast(`Die Kopie «${copyPath}» liess sich nicht lesen – nichts zusammengeführt.`, 8000);
    return;
  }
  const id = copy.model.projekt.id;
  // offen und mit der Originaldatei verknüpft? Sonst zuerst das Original öffnen (mit den üblichen Rückfragen)
  const atOriginal = async () => {
    if (state.model.projekt.id !== id || !state.file || !state.file.handle) return false;
    try { return await state.file.handle.isSameEntry(orig.handle); } catch { return false; }
  };
  if (!(await atOriginal())) {
    await openFolderItem(key, origPath);
    if (!(await atOriginal())) {
      toast(`Nichts zusammengeführt: Das Original «${orig.name}» ist nicht offen oder nicht mit seiner Datei verknüpft.`, 8000);
      return;
    }
  }
  if (startUi.isOpen()) startUi.hide();
  const herkunft = 'Stand aus der Kopie';
  const theirs = withoutKept(state.model, copy.model, herkunft); // schon einmal zusammengeführt: nicht nochmals daneben
  let r = mergeProject(null, state.model, theirs, { herkunft });
  if (r.conflicts.length) {
    const choices = {};
    for (const c of r.conflicts) {
      const choice = await askCopyConflict(c, orig.name, copy.name);
      if (choice === 'cancel') { toast('Nicht zusammengeführt – Original und Kopie sind unverändert.', 5000); return; }
      choices[c.id] = choice;
    }
    if (state.model.projekt.id !== id) return; // während der Fragen ein anderes Projekt geöffnet (anderer Tab)
    r = mergeProject(null, state.model, withoutKept(state.model, copy.model, herkunft), { herkunft, choices });
  }
  if (r.overflow) {
    toast(`Nicht zusammengeführt: Zusammen wären es ${r.overflow} Listen, ein Projekt hat höchstens ${MAX_LISTEN}. Bitte Listen in ein eigenes Projekt verschieben oder löschen und nochmals versuchen.`, 12000);
    return;
  }
  if (!r.changed) {
    toast(`In «${copy.name}» steht nichts, was nicht schon im Original steht – die Kopie kann im Ordner gelöscht werden.`, 9000);
    return;
  }
  // Basis bleibt der Dateistand des Originals: Strg+S schreibt ohne neue Rückfragen hinein (Strg+Z nimmt es zurück).
  // Die Abstammung der Kopie kommt beim Speichern mit in die Kette: wer die Kopie geschrieben hat, führt danach mit
  // Basis zusammen
  applyMerged(r.model, state.basis);
  copyChain = { id, kette: copy.kette };
  const parts = [];
  const taken = r.fromTheirs.map((x) => `«${x.title}»${WHAT[x.what] || ''}`);
  if (taken.length) parts.push(`Aus der Kopie übernommen: ${taken.join(', ')}.`);
  const both = r.conflicts.filter((c) => c.choice === 'both' && c.kind === 'beide');
  if (both.length) parts.push(`Beide behalten bei ${listText(both.map((c) => c.title))} – die aus der Kopie steht als eigene Liste daneben.`);
  if (r.headKept.length) parts.push(`Im Projektkopf gilt das Original bei ${r.headKept.map((h) => HEAD_LABELS[h] || h).join(', ')}.`);
  const res = await saveFile();
  let saved = false;
  if (state.model.projekt.id === id && res && res.ziel === 'datei') {
    try { saved = await res.handle.isSameEntry(orig.handle); } catch { saved = false; }
  }
  toast(saved
    ? `«${copy.name}» ist in «${orig.name}» zusammengeführt und gespeichert. ${parts.join(' ')} Die Kopie liegt noch im Ordner – wer sie nicht mehr braucht, löscht sie dort.`
    : `Zusammengeführt, aber noch nicht in «${orig.name}» gespeichert – Strg+S speichert. ${parts.join(' ')}`, 14000);
}

function askCopyConflict(c, origName, copyName) {
  if (c.kind !== 'beide') return askConflict(c, ''); // ohne Basis nicht zu erwarten
  return askChoice({
    title: `Liste «${c.title}»: in Original und Kopie verschieden`,
    text: `In «${origName}» steht diese Liste anders als in der Kopie «${copyName}». Welche Seite neuer ist, lässt sich nicht sagen. «Beide behalten» legt die aus der Kopie als eigene Liste daneben – so geht nichts verloren.`,
    choices: [{ value: 'both', label: 'Beide behalten', primary: true }, { value: 'mine', label: 'Original' }, { value: 'theirs', label: 'Kopie' }, { value: 'cancel', label: 'Abbrechen' }],
  });
}

// ---------- Hinweisdatei «<Datei>.lock» ----------
// Solange ein Projekt aus einem Team-Ordner hier ungesicherte Änderungen hat, liegt neben der Datei ein Hinweis «offen
// bei …» (alle 2 min erneuert, beim Speichern oder Verlassen entfernt; bleibt er liegen, gilt er nach 5 min als
// verwaist). Er sperrt nichts – er sagt den anderen nur, dass hier gerade jemand daran ist.
const hint = { id: null, key: null, path: null, seit: null, timer: 0 };
// Kennung im Hinweis: bleibt beim Neuladen desselben Tabs (sessionStorage) – sonst hielte der Tab seinen eigenen
// Hinweis, den er beim Verlassen nicht mehr löschen konnte, 5 min lang für den eines anderen
const HINT_TAB = sessionGet('hinweis-tab') || (() => { const t = newId(); sessionSet('hinweis-tab', t); return t; })();

async function hintLoc(key, path) {
  const f = team.folders.find((x) => x.key === key);
  if (!f || !f.granted) return null;
  try { return await resolvePath(f.handle, path); } catch { return null; }
}

function syncLockHint() {
  const f = state.file && state.file.folder;
  const id = state.model.projekt.id;
  const dirty = Boolean(f) && lockLostId !== id && hasContent() && modelJson() !== state.saved;
  const want = dirty ? `${id}|${f.key}|${f.path}` : '';
  const have = hint.id ? `${hint.id}|${hint.key}|${hint.path}` : '';
  if (want === have) return;
  if (have) dropLockHint();
  if (want) placeLockHint(id, f);
}

function placeLockHint(id, f) {
  Object.assign(hint, { id, key: f.key, path: f.path, seit: null });
  const write = async () => {
    if (hint.id !== id) return;
    const loc = await hintLoc(f.key, f.path);
    if (!loc || hint.id !== id) return;
    try {
      // wer zuerst da war, steht im Hinweis (wie bei LibreOffice): einen fremden, noch gültigen nie überschreiben
      if (lockActive(await readLock(loc.dir, loc.name), HINT_TAB)) return;
      const seit = await writeLock(loc.dir, loc.name, { von: prefGet('name', ''), tab: HINT_TAB, seit: hint.seit });
      if (hint.id === id) hint.seit = seit;
      else await removeLock(loc.dir, loc.name, HINT_TAB); // inzwischen gespeichert oder verlassen
    } catch (error) {
      console.warn(error);
    }
  };
  write();
  clearInterval(hint.timer);
  hint.timer = setInterval(write, LOCK_RENEW_MS);
}

function dropLockHint() {
  const { id, key, path } = hint;
  clearInterval(hint.timer);
  Object.assign(hint, { id: null, key: null, path: null, seit: null, timer: 0 });
  if (!id) return Promise.resolve();
  return hintLoc(key, path).then((loc) => loc && removeLock(loc.dir, loc.name, HINT_TAB)).catch(() => {});
}

// Hinweis von jemand anderem neben der Datei (vor dem Speichern: nur melden, nie blockieren)
async function foreignLock(folder) {
  const loc = await hintLoc(folder.key, folder.path);
  if (!loc) return null;
  const info = await readLock(loc.dir, loc.name);
  return lockActive(info, HINT_TAB) ? info : null;
}

function initTeam() {
  renderFolderButton();
  // Test im Browser (nur lokal): ein OPFS-Verzeichnis als Team-Ordner, ohne Ordnerdialog; Dateien importieren ohne Dialog
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local) {
    window.eisenlisterTest = {
      connectFolder: (h) => connectFolder(h),
      scanTeam: () => scanTeam({ loud: true }),
      importFiles: (files) => startUi.importItems(files.map((file) => ({ file, handle: null }))),
    };
  }
  if (!canFolders() && !local) return;
  $('folderButton').addEventListener('click', folderCommand);
  const loaded = loadFolders();
  team.ready = loaded.catch(() => {});
  loaded.then(() => {
    renderRecent();
    // Hinweisdatei: vor dem Laden der Ordner (Neuladen mit ungesicherten Änderungen) kam sie nicht an – jetzt setzen
    if (hint.id) { clearInterval(hint.timer); hint.id = null; syncLockHint(); }
    if (state.file && state.file.handle && !state.file.folder) relocateOpenFile();
    if (pendingLink) openPendingLink();
    return scanTeam();
  }).catch((error) => console.warn(error));
  // zurück im Tab oder Fenster: neu einlesen (Kollegen haben vielleicht gespeichert)
  const rescan = () => { if (team.folders.length && Date.now() - team.scannedAt > RESCAN_MS) scanTeam(); };
  window.addEventListener('focus', rescan);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rescan(); });
  window.addEventListener('pagehide', () => { dropLockHint(); });
}

// Satz für Meldungen: geänderte Position bzw. Matte im Editor ist noch nicht in der Liste
function draftNote(where) {
  const mat = isMatList();
  if (!(mat ? matUi.dirty() : draftDirty())) return '';
  return ` Achtung: Die ${mat ? 'Matte' : 'Position'} im Editor ist noch nicht in der Liste und fehlt ${where}.`;
}

// Öffnen mit Datei-Verweis (danach speichert Strg+S in dieselbe Datei); sonst das gewohnte Dateifeld
async function openPicked() {
  if (!canPickFiles()) { $('fileInput').click(); return; }
  let handle;
  try {
    [handle] = await window.showOpenFilePicker({
      id: 'eisenlister',
      types: [{ description: 'Eisenliste, Profil', accept: { 'application/json': [EXT_LIST, EXT_PROFILE, '.json'] } }],
    });
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    console.warn(error);
    $('fileInput').click(); // gewohntes Dateifeld (manche Browser blockieren es ohne neuen Klick – dann nochmals «Öffnen»)
    return;
  }
  let file;
  try {
    file = await handle.getFile();
  } catch (error) {
    toast(`«${handle.name}» liess sich nicht lesen${error && error.message ? ` (${error.message})` : ''}.`, 7000);
    return;
  }
  await openFile(file, handle);
}

// ---------- Teilen per Link (share.js) ----------
// Der Link geht in die Zwischenablage, nicht in die Adresszeile (sonst lädt F5 später diesen Stand). Safari schreibt
// nur aus dem Klick heraus: darum ClipboardItem mit einem Promise, sonst writeText nach dem Packen.
async function copyShareLink() {
  const pending = shareLink(state.model, `${location.origin}${location.pathname}`, { offen: state.listIndex });
  let copied = false;
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
    try {
      const blob = pending.then((r) => { if (r.tooLong) throw new Error('lang'); return new Blob([r.url], { type: 'text/plain' }); });
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      copied = true;
    } catch { copied = false; }
  }
  let r;
  try {
    r = await pending;
  } catch (error) {
    console.error(error);
    toast('Der Link liess sich nicht erstellen – bitte als Datei speichern.', 6000);
    return;
  }
  if (r.tooLong) { toast(`Das Projekt ist zu gross für einen Link (${r.length.toLocaleString('de-CH')} Zeichen) – bitte als Datei speichern und die Datei schicken.`, 8000); return; }
  if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(r.url); copied = true; } catch { copied = false; }
  }
  if (!copied) { window.prompt('Link zum Kopieren (enthält das ganze Projekt):', r.url); return; }
  const n = state.model.projekt.listen.length;
  const parts = [
    `Link kopiert (${r.length.toLocaleString('de-CH')} Zeichen). Er enthält das ganze Projekt mit ${n === 1 ? '1 Liste' : `${n} Listen`}, ohne Logo und Excel-Vorlagen; die Daten stehen im Link selbst und gehen über keinen Server.`,
    r.warn ? 'Achtung, langer Link: Manche Mail- und Chatprogramme kürzen ihn – sicherer ist die Datei.' : '',
    draftDirty() && !isMatList() ? 'Die Position im Editor ist noch nicht in der Liste und fehlt im Link.' : '',
    isMatList() && matUi.dirty() ? 'Die Matte im Editor ist noch nicht in der Liste und fehlt im Link.' : '',
  ];
  toast(parts.filter(Boolean).join(' '), r.warn ? 10000 : 7000);
}

// Link mit #e1.… geöffnet (beim Laden oder in der offenen Seite): Projekt übernehmen, die bisherige Arbeit kommt
// unter «Projekte»
let openingShare = false;
async function openShareHash() {
  if (openingShare) return;
  const hash = location.hash;
  // aus der Adresse nehmen: sonst öffnete F5 später wieder den Stand aus dem Link
  window.history.replaceState(null, '', location.pathname + location.search);
  openingShare = true;
  try {
    let shared;
    try {
      shared = await decodeShare(hash);
    } catch (error) {
      toast(error && error.message ? error.message : 'Der Link liess sich nicht lesen.', 8000);
      return;
    }
    if (!(await confirmDraft())) { toast('Geteiltes Projekt nicht geöffnet. Den Link einfach nochmals öffnen.', 6000); return; }
    const opened = sanitizeModel(shared.model);
    const id = opened.projekt.id;
    const known = await kvGet(pKey(id));
    if (known && known.model && JSON.stringify(sanitizeModel(known.model)) === JSON.stringify(opened)) {
      // derselbe Stand liegt schon im Browser: diesen öffnen
      if (await openLibraryProject(id)) toast(['Geteiltes Projekt geöffnet – derselbe Stand war schon im Browser.', ...(shared.notes || [])].join(' '), shared.notes && shared.notes.length ? 12000 : 6000);
      return;
    }
    // andere Fassung eines Projekts von hier (oder hier mit einer Datei verknüpft): eigene id, sonst ersetzte sie den
    // Stand im Browser bzw. schriebe Strg+S sie still in die fremde Datei
    if ((known && known.model) || (await kvGet(dKey(id)))) opened.projekt.id = newProjectId();
    const left = await leaveProject();
    if (!left) { toast('Geteiltes Projekt nicht geöffnet. Den Link einfach nochmals öffnen.', 6000); return; }
    loadModel(opened, { listIndex: shared.offen });
    const l = liste();
    const name = [l.listeNr, state.model.projekt.objekt || l.bauteil].filter(Boolean).join(' ');
    const notes = shared.notes || [];
    toast([`Geteiltes Projekt geöffnet${name ? ` (${name})` : ''}.${left.saved ? ' Die bisherige Arbeit steht unter «Projekte».' : ''} Mit «Speichern» als eigene Datei ablegen.`, ...notes].join(' '), notes.length ? 12000 : 7000);
  } finally {
    openingShare = false;
  }
}

// Datei mit einer Projekt-id, die es im Browser schon gibt: 'same' (gleicher Inhalt), 'file', 'browser' oder 'cancel'
// Satz = Basis (zuletzt aus der verknüpften Datei gelesen bzw. dorthin geschrieben)?
function recordAtBasis(rec) {
  if (!rec || typeof rec.basis !== 'string') return false;
  try { return JSON.stringify(sanitizeModel(rec.model)) === JSON.stringify(sanitizeModel(JSON.parse(rec.basis))); } catch { return false; }
}

async function chooseVersion(known, json, fileName, { team: inTeam = false, otherFile = null } = {}) {
  const kmodel = sanitizeModel(known.model);
  if (JSON.stringify(kmodel) === json) return 'same';
  if (inTeam && otherFile) {
    // der Stand im Browser gehört zu einer anderen Datei: nicht mit dieser verknüpfen (Strg+S vermischte sonst beide)
    const elsewhere = recordAtBasis(known) ? ` steht in «${otherFile}»` : ' bleibt als Kopie';
    return askChoice({
      title: 'Stand aus einer anderen Datei',
      text: `Dieses Projekt ist im Browser mit «${otherFile}» verknüpft, nicht mit «${fileName}» (gleiche Projekt-id, z. B. eine Variante aus «Speichern unter …»). Geöffnet wird «${fileName}»; der Stand aus dem Browser${elsewhere}.`,
      choices: [{ value: 'file', label: 'Dateistand öffnen', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
    });
  }
  // eine angefangene Position/Matte im Editor zählt wie eine ungesicherte Änderung (sie fiele sonst still weg:
  // Gesamtprüfung 26.12.2026, D-2) – beim Dateistand bleibt der Stand aus dem Browser dann als Kopie
  const entwurf = draftPending(known);
  const unsaved = !recordSaved(known) || entwurf;
  // Team-Ordner: steht im Browser nichts über den zuletzt mit der Datei abgeglichenen Stand hinaus, gilt die Datei;
  // sonst eigenen Stand weiterführen (beim Speichern kommt dazu, was andere inzwischen in der Datei gespeichert haben)
  // oder den Dateistand öffnen. «Gesichert» genügt nicht: das kann ein Download sein, der nicht in der Datei steht.
  const nurEntwurf = recordAtBasis(known);
  if (inTeam && nurEntwurf && !entwurf) return 'file';
  if (inTeam) {
    return askChoice({
      title: 'Eigene Änderungen im Browser',
      text: nurEntwurf
        ? `Im Browser liegt bei «${projectTitle(kmodel, known.listIndex)}» eine angefangene Eingabe im Editor (noch nicht hinzugefügt, geändert ${ago(known.geaendert || Date.now())}). Weiterführen: Sie bleibt im Editor, beim Speichern kommen die Änderungen aus der Datei dazu. Dateistand: Der Stand aus dem Browser bleibt mit ihr als Kopie.`
        : `Im Browser liegt ein Stand von «${projectTitle(kmodel, known.listIndex)}» (geändert ${ago(known.geaendert || Date.now())}), der nicht in «${fileName}» steht. Weiterführen: Beim Speichern kommen die Änderungen aus der Datei dazu. Dateistand: Der Stand aus dem Browser bleibt als Kopie.`,
      choices: [{ value: 'mine', label: 'Meine weiterführen', primary: true }, { value: 'file', label: 'Dateistand öffnen' }, { value: 'cancel', label: 'Abbrechen' }],
    });
  }
  return askChoice({
    title: 'Dieses Projekt gibt es schon im Browser',
    text: `«${fileName}» ist eine andere Fassung von «${projectTitle(kmodel, known.listIndex)}» (im Browser zuletzt geändert ${ago(known.geaendert || Date.now())}).${entwurf && recordSaved(known) ? ' Im Editor steht eine angefangene Eingabe (noch nicht hinzugefügt) – öffnest du die Datei, bleibt der Stand aus dem Browser mit ihr als Kopie erhalten.' : unsaved ? ' Der Stand im Browser ist nicht als Datei gespeichert – öffnest du die Datei, bleibt er als Kopie erhalten.' : ''}`,
    choices: [{ value: 'file', label: 'Dateistand öffnen', primary: true }, { value: 'browser', label: 'Browser-Stand öffnen' }, { value: 'cancel', label: 'Abbrechen' }],
  });
}

// Satz als eigenes Projekt «Browser-Stand» sichern (bevor ein anderer Stand ihn ersetzt)
async function keepAsCopy(rec) {
  const model = copyModel(rec.model, 'Browser-Stand');
  const copy = makeRecord({ ...rec, model, saved: null, basis: null, quelle: 'browser' });
  const index = indexEntry(copy);
  const r = await saveProject(model.projekt.id, copy, index, 0, { strict: true });
  if (!r.written) return null; // Speicher voll: der Aufrufer ersetzt dann nichts
  updateLibrary({ ...index, rev: r.rev });
  broadcastLib(model.projekt.id);
  return model.projekt.id;
}

async function openFile(file, handle = null, { profileOnly = false, team: inTeam = false } = {}) {
  try {
    const text = await file.text();
    const result = parseFile(text, file.name);
    if (profileOnly && result.kind !== 'profile') { toast(`«${file.name}» ist kein Profil (${EXT_PROFILE}) – Projekte (${EXT_LIST}) über «Öffnen» laden.`, 6000); return; }
    if (result.kind === 'profile') {
      const cur = state.profile;
      const n = (cur.vorlagen || []).length;
      const lost = [cur.verfasser ? 'Firmenkopf' : '', cur.logo ? 'Logo' : '', kopfGewaehlt(cur.kopf) ? 'Kopf im Druck' : '', n ? `${n} eigene Excel-Vorlage${n === 1 ? '' : 'n'}` : ''].filter(Boolean);
      if (lost.length) {
        const choice = await askChoice({
          title: 'Profil ersetzen?',
          text: `«${file.name}» ist ein Profil. Es ersetzt das jetzige mit ${lost.join(', ')} und den Favoriten – das lässt sich nicht rückgängig machen.`,
          choices: [{ value: 'go', label: 'Profil ersetzen' }, { value: 'cancel', label: 'Abbrechen', primary: true }],
        });
        if (choice !== 'go') return;
      }
      state.profile = result.profile;
      saveProfile();
      const logoOk = await pruefeLogo();
      renderPalette();
      renderProfileDialog();
      if (logoOk) toast('Profil geladen.');
      else toast('Profil geladen. Das Logo darin lässt sich nicht anzeigen (Datei beschädigt?) und wird nicht gedruckt – im Profil neu wählen oder entfernen.', 8000);
      return;
    }
    if (!(await confirmDraft())) return;
    const opened = sanitizeModel(result.model);
    const id = opened.projekt.id;
    const json = JSON.stringify(opened);
    // eine .eisenliste aus dem Dateidialog: Strg+S speichert danach in dieselbe Datei
    const linked = handle && file.name.toLowerCase().endsWith(EXT_LIST) ? handle : null;
    // dasselbe Projekt liegt schon im Browser? Ist es offen, zuerst den Stand nach der Frage zum Entwurf sichern – sonst
    // läse die nächste Frage noch den verworfenen bzw. hinzugefügten Entwurf (Änderungsprüfung 1, A5)
    if (id === state.model.projekt.id) await saveWorkNow();
    const known = await kvGet(pKey(id));
    if (known && known.model) {
      // gleiche Projekt-id, aber im Browser mit einer anderen Datei verknüpft (Variante, Konfliktkopie)?
      let otherFile = null;
      const link = linked ? await kvGet(dKey(id)) : null;
      if (link && link.handle && typeof linked.isSameEntry === 'function') {
        try { if (!(await linked.isSameEntry(link.handle))) otherFile = link.name || link.handle.name || 'einer anderen Datei'; } catch { /* Verweis unlesbar */ }
      }
      const choice = await chooseVersion(known, json, file.name, { team: inTeam && Boolean(linked), otherFile });
      if (choice === 'cancel') return;
      if (choice === 'mine') {
        // eigenen Stand weiterführen, mit der Datei verknüpft: Basis bleibt der Stand beim letzten Öffnen/Speichern,
        // Strg+S führt mit der Datei zusammen
        if (!(await openLibraryProject(id))) return;
        await rememberFile(linked, id, { trustTime: false });
        scheduleAutosave();
        toast(`Dein Stand aus dem Browser ist offen und mit «${file.name}» verknüpft. Beim Speichern kommen die Änderungen aus der Datei dazu.`, 8000);
        return;
      }
      if (choice === 'same' || choice === 'browser') {
        if (!(await openLibraryProject(id))) return;
        if (choice === 'same') {
          // gleicher Inhalt: gilt als gesichert und ist mit der Datei verknüpft
          state.saved = json;
          if (linked) { setBasis(json); rememberFile(linked, id); }
          updateChrome();
          scheduleAutosave();
          toast(['Projekt geöffnet (derselbe Stand war schon im Browser).', ...result.notes].join(' '), result.notes.length ? 12000 : 4000);
        } else {
          toast(`Stand aus dem Browser geöffnet. «${file.name}» ist unverändert und nicht verknüpft.`, 7000);
        }
        return;
      }
      // Dateistand: Sperre holen; ein ungesicherter Browser-Stand bleibt als Kopie
      if (id !== state.model.projekt.id && !(await ensureLock(id, projectTitle(sanitizeModel(known.model))))) return;
      if (id === state.model.projekt.id) await saveWorkNow(); // offener Stand zuerst in den Browser, dann frisch lesen
      const fresh = (await kvGet(pKey(id))) || known;
      // Kopie, wenn der Browser-Stand in keiner Datei steht – im Team-Ordner auch, wenn er nicht der dieser Datei ist
      const keep = !recordSaved(fresh) || (inTeam && !recordAtBasis(fresh)) || draftPending(fresh);
      if (keep && !(await keepAsCopy(fresh))) {
        if (id !== state.model.projekt.id) releaseLock(id);
        toast('Der Stand im Browser liess sich nicht als Kopie sichern (Speicher voll?). Die Datei wurde darum nicht geöffnet.', 9000);
        return;
      }
      revs.set(id, fresh.rev || 0);
    }
    if (!(await leaveProject(id))) {
      if (id !== state.model.projekt.id) releaseLock(id);
      return;
    }
    // geändert: wann die Datei gespeichert wurde (meta) – die Änderungszeit der Datei ist oft die des Herunterladens
    const savedAt = (result.meta && Date.parse(result.meta.gespeichert)) || 0;
    loadModel(opened, { saved: json, file: linked, fileId: id, basis: linked ? json : null, geaendert: savedAt || file.lastModified || 0 });
    const by = inTeam && result.meta && result.meta.von ? ` (zuletzt gespeichert von ${result.meta.von}${result.meta.gespeichert ? `, ${timeText(result.meta.gespeichert)}` : ''})` : '';
    toast([`Projekt geöffnet${by}.`, ...result.notes].join(' '), result.notes.length ? 12000 : 3200);
  } catch (error) {
    toast(error && error.message ? error.message : 'Datei konnte nicht gelesen werden.', 6000);
  }
}

// ---------- Profil ----------
// Mehrere Tabs teilen das Profil (files.js profilZusammen): geschrieben werden nur die hier geänderten Felder, in einer
// Transaktion mit dem gespeicherten Stand; danach erfahren die anderen Tabs davon und übernehmen ihn (Gesamtprüfung
// 26.12.2026, D-4)
let profilGelesen = {};
let profilKette = Promise.resolve();
function saveProfile() {
  const mine = sanitizeProfile(state.profile);
  profilKette = profilKette.then(() => {
    const gelesen = profilGelesen;
    let felder = [];
    return kvUpdate('profil', (stored) => { const r = profilZusammen(stored, mine, gelesen); felder = r.felder; return r.profil; })
      .then((saved) => {
        if (saved === undefined) return;
        const mf = profilFelder(mine);
        for (const f of felder) profilGelesen[f] = mf[f];
        profilVonDort(saved);
        if (felder.length && tabs) { try { tabs.postMessage({ type: 'profil', tab: TAB_ID, v: 2 }); } catch { /* Kanal zu */ } }
      });
  });
  return profilKette;
}
// gespeichertes Profil übernehmen (ein anderer Tab hat es geändert) und neu zeigen; den Profildialog nur, wenn darin
// gerade nicht getippt wird
function profilVonDort(stored) {
  const r = profilUebernehmen(state.profile, stored, profilGelesen);
  profilGelesen = r.gelesen;
  if (!r.neu) return;
  state.profile = r.profil;
  renderPalette();
  const dialog = $('profileDialog');
  if (dialog.open && !dialog.contains(document.activeElement)) renderProfileDialog();
}

function renderProfileDialog() {
  const p = state.profile;
  $('profVerfasser').value = p.verfasser;
  $('profName').value = prefGet('name', '');
  $('profLogoPreview').hidden = !p.logo || logoDefekt();
  $('profLogoRemove').hidden = !p.logo;
  if (p.logo) $('profLogoPreview').src = p.logo;
  $('profDs').innerHTML = dsOptions(p.standard.ds);
  $('profSorte').innerHTML = SORTEN.map((s) => `<option${s === p.standard.sorte ? ' selected' : ''}>${s}</option>`).join('');
  // je Vorlage: für Stablisten und/oder Mattenlisten wählbar (je eine Standardwahl)
  const items = [
    { id: 'standard', name: 'Standardvorlage Stabliste (nach Richtlinie)', arten: ['stab'], href: 'vorlagen/eisenliste.xlsx' },
    { id: 'standard', name: 'Standardvorlage Mattenliste', arten: ['matten'], href: 'vorlagen/mattenliste.xlsx' },
    ...p.vorlagen,
  ];
  const use = (v, art) => {
    if (!v.arten.includes(art)) return '';
    const [name, current, label] = art === 'stab' ? ['stdTemplate', p.standardVorlage, 'für Stablisten'] : ['stdTemplateMat', p.standardVorlageMatten, 'für Mattenlisten'];
    return `<label class="tpl-use"><input type="radio" name="${name}" value="${esc(v.id)}"${current === v.id ? ' checked' : ''}> ${label}</label>`;
  };
  $('templateList').innerHTML = items.map((v) => `<li><span class="tpl-name">${esc(v.name)}</span>${use(v, 'stab')}${use(v, 'matten')}${v.href ? ` <a href="${v.href}" download>herunterladen</a>` : ` <button type="button" class="icon" data-tpl-del="${esc(v.id)}" title="Vorlage entfernen" aria-label="Vorlage ${esc(v.name)} entfernen">✕</button>`}</li>`).join('');
  renderKopfFields();
}

// ---------- Kopf im Druck (Profil, kopf.js): Wahl A/B/C, Fusszeile, Firmenname, Kontakt, Logo-Höhe, Vorschau ----------
// Die Vorschau ist der echte Kopf aus print.js (kopfVorschau) mit der offenen Liste, verkleinert auf die Dialogbreite.
const KOPF_NAMEN = { A: 'Kopf A, Logo links', B: 'Kopf B, Logo rechts', C: 'Kopf C, Kopfband' };
let kopfNote = ''; // Hinweis zum Kontakt (zu lang / gekürzt) bis zur nächsten Änderung
let kopfTimer = null;

function renderKopfFields() {
  const k = state.profile.kopf;
  for (const radio of document.querySelectorAll('input[name="kopfVariante"]')) radio.checked = radio.value === k.variante;
  $('profFusszeile').checked = k.fusszeile;
  $('profFirma').value = k.firma;
  $('profKontakt').value = k.kontakt;
  showLogoHoehe(k.logoHoehe);
  kopfNote = '';
  renderKopfVorschau(true);
}

function showLogoHoehe(mm) {
  $('profLogoHoehe').value = String(mm);
  $('profLogoHoehe').setAttribute('aria-valuetext', `${mm} mm`);
  $('profLogoHoeheWert').textContent = `${mm} mm`;
}

// now: sofort zeichnen (Wahl, Häkchen, Öffnen); beim Tippen kurz warten
function renderKopfVorschau(now = false) {
  clearTimeout(kopfTimer);
  if (!now) { kopfTimer = setTimeout(() => renderKopfVorschau(true), 80); return; }
  const k = state.profile.kopf;
  const prof = druckProfil();
  const model = outputModel();
  // ohne Projektverfasser in der Liste: der aus dem Profil (so beginnt jede neue Liste)
  const view = model.projekt.verfasser ? model : { ...model, projekt: { ...model.projekt, verfasser: state.profile.verfasser } };
  let html = '';
  let plan = null;
  try {
    // Plan und Seitenzahl einmal, ohne den ganzen Druck zu zeichnen (lange Listen: Tippen bleibt flüssig)
    const sp = seitenPlan(view, prof);
    plan = sp.plan;
    html = kopfVorschau(view, prof, sp);
  } catch (error) {
    console.error(error);
  }
  $('kopfPapier').innerHTML = html;
  $('kopfVorschau').setAttribute('aria-label', `Vorschau des Deckblatt-Kopfs: ${KOPF_NAMEN[k.variante]}${k.fusszeile ? ', mit Fusszeile' : ''}`);
  const notes = [kopfNote];
  if (k.variante === 'C' && !prof.logo && !k.firma && !k.kontakt) notes.push('Kopf C zeigt Logo, Firmenname und Kontakt – ohne sie bleibt nur der Projektverfasser.');
  if (k.fusszeile && !k.firma && !k.kontakt) notes.push('Fusszeile ohne Firmenname und Kontakt: dort steht nur die Seitenzahl.');
  if (logoDefekt()) notes.push('Das Logo im Profil lässt sich nicht anzeigen (Datei beschädigt?) und wird nicht gedruckt – oben neu wählen oder entfernen.');
  else if (k.variante !== 'A' && !prof.logo) notes.push('Noch kein Logo gewählt (oben).');
  if (k.fusszeile && fussZeile(k).gekuerzt) notes.push(`Fusszeile: Firma und Kontakt sind länger als eine Zeile (rund ${FUSS_ZEICHEN} Zeichen) – der Rest endet mit «…».`);
  // sehr volles Deckblatt: der Druck verkleinert Logo bzw. Kopfband (die Vorschau zeigt es schon so)
  const voll = !plan ? [] : [prof.logo && plan.logoMm < k.logoHoehe ? `Logo ${plan.logoMm} statt ${k.logoHoehe} mm hoch` : '',
    plan.kompakt ? 'Kopfband einzeilig' : '', plan.revsWeg ? 'Revisionen auf Seite 2' : '',
    plan.sumCut !== null && plan.sumCut !== undefined ? 'Zusammenfassung zum Teil auf Seite 2' : ''].filter(Boolean);
  if (voll.length) notes.push(`Deckblatt dieser Liste sehr voll: dort ${voll.join(', ')}.`);
  $('kopfHinweis').textContent = notes.filter(Boolean).join(' ');
  fitKopfVorschau();
}

// Wahl oder Häkchen geändert: die Vorschau sanft in Sicht rollen (der Dialog scrollt, der Fokus bleibt), höchstens so
// weit, dass die Kacheln oben sichtbar bleiben – sie tragen den Fokus. Im niedrigen Fenster (oder bei grosser Schrift)
// sieht man dann die Kacheln und darunter so viel Vorschau wie Platz hat.
function kopfVorschauInSicht() {
  const dialog = $('profileDialog');
  const d = dialog.getBoundingClientRect();
  const b = $('kopfVorschau').getBoundingClientRect();
  const k = dialog.querySelector('.kopf-wahl').getBoundingClientRect();
  const delta = Math.min(b.bottom + 8 - d.bottom, k.top - 8 - d.top);
  if (!(delta > 0) || !dialog.offsetHeight) return;
  const zoom = d.height / dialog.offsetHeight || 1; // CSS zoom (Schriftgrösse): Rechteck gezoomt, scrollTop nicht
  const smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  dialog.scrollBy({ top: delta / zoom, behavior: smooth ? 'smooth' : 'auto' });
}

// Papier (198 mm) auf die Breite des Rahmens verkleinern; die Höhe des Rahmens folgt
function fitKopfVorschau() {
  const box = $('kopfVorschau');
  const paper = $('kopfPapier');
  const width = box.clientWidth;
  if (!width || !paper.offsetWidth) return;
  const scale = width / paper.offsetWidth;
  const transform = `scale(${scale})`;
  const height = `${Math.ceil(paper.offsetHeight * scale)}px`;
  if (paper.style.transform !== transform) paper.style.transform = transform;
  if (box.style.height !== height) box.style.height = height;
}

function initKopf(saveSoon) {
  const change = (part, now = false) => {
    state.profile.kopf = sanitizeKopf({ ...state.profile.kopf, ...part });
    saveSoon();
    renderKopfVorschau(now);
  };
  // Kachel und Häkchen: sofort zeichnen und die Vorschau in Sicht holen
  const choose = (part) => {
    change(part, true);
    requestAnimationFrame(kopfVorschauInSicht);
  };
  document.querySelector('#profileDialog .kopf-wahl').addEventListener('change', (event) => {
    if (event.target.name === 'kopfVariante') choose({ variante: event.target.value });
  });
  $('profFusszeile').addEventListener('change', () => choose({ fusszeile: $('profFusszeile').checked }));
  $('profLogoHoehe').addEventListener('input', () => {
    const mm = Number($('profLogoHoehe').value);
    showLogoHoehe(mm);
    change({ logoHoehe: mm });
  });
  $('profFirma').addEventListener('input', () => change({ firma: $('profFirma').value }));
  $('profFirma').addEventListener('change', () => { $('profFirma').value = state.profile.kopf.firma; });
  // Kontakt: höchstens 3 Zeilen à 60 Zeichen – beim Tippen sagen, dass der Rest wegfällt, beim Verlassen zeigen, was bleibt
  const tooLong = () => {
    const typed = kontaktZeilen($('profKontakt').value);
    return typed.length > KONTAKT_ZEILEN || typed.some((x) => x.length > KONTAKT_ZEILE_MAX);
  };
  const limit = `höchstens ${KONTAKT_ZEILEN} Zeilen à ${KONTAKT_ZEILE_MAX} Zeichen`;
  $('profKontakt').addEventListener('input', () => {
    kopfNote = tooLong() ? `Kontakt zu lang (${limit}): der Rest fällt weg.` : '';
    change({ kontakt: $('profKontakt').value });
  });
  $('profKontakt').addEventListener('change', () => {
    kopfNote = tooLong() ? `Kontakt gekürzt (${limit}).` : '';
    $('profKontakt').value = state.profile.kopf.kontakt;
    renderKopfVorschau(true);
  });
  // Rahmenbreite (Fenster, Schriftgrösse) und Papierhöhe (Logo geladen) ändern sich: neu einpassen – im nächsten Bild,
  // nicht im Beobachter selbst (die neue Höhe des Rahmens meldete er sonst gleich wieder: Fehler «ResizeObserver loop»)
  if (window.ResizeObserver) {
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fitKopfVorschau);
    });
    ro.observe($('kopfVorschau'));
    ro.observe($('kopfPapier'));
  }
}

// zeigt der Browser das Bild? (decode scheitert bei beschädigten oder abgeschnittenen Dateien, auch wenn der Kopf lesbar ist)
async function bildLesbar(src) {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
    return true;
  } catch {
    return false;
  }
}

// Logo aus dem gespeicherten oder einem geladenen Profil (K5-4): zeigt der Browser es nicht (beschädigt, abgeschnitten),
// druckt der Kopf ohne Logo statt mit leerem Rahmen, und der Profil-Dialog sagt es. Das Profil selbst bleibt, wie es ist
// (kein stilles Überschreiben); ein intaktes Logo druckt unverändert (druckProfil ist dann state.profile).
let logoPruefung = { logo: '', ok: true, warten: Promise.resolve(true) };
function pruefeLogo() {
  const logo = state.profile.logo;
  if (!logo) return Promise.resolve(true);
  if (logoPruefung.logo !== logo) {
    const p = { logo, ok: true, warten: null };
    p.warten = bildLesbar(logo).then((ok) => { p.ok = ok; return ok; });
    logoPruefung = p;
  }
  return logoPruefung.warten;
}
const logoDefekt = () => Boolean(state.profile.logo) && logoPruefung.logo === state.profile.logo && !logoPruefung.ok;
const druckProfil = () => (logoDefekt() ? { ...state.profile, logo: '' } : state.profile);

const readAs = (file, how) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  if (how === 'dataurl') reader.readAsDataURL(file); else reader.readAsArrayBuffer(file);
});

function initProfile() {
  const dialog = $('profileDialog');
  $('profileButton').addEventListener('click', () => {
    renderProfileDialog();
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  });
  let profTimer = null;
  const saveSoon = () => {
    clearTimeout(profTimer);
    profTimer = setTimeout(saveProfile, 400); // das Profil trägt alle Excel-Vorlagen mit
  };
  $('profVerfasser').addEventListener('input', () => {
    state.profile.verfasser = $('profVerfasser').value;
    saveSoon();
    if (!state.model.projekt.verfasser) renderKopfVorschau(); // die Vorschau zeigt dann den aus dem Profil
  });
  initKopf(saveSoon);
  $('profVerfasser').addEventListener('change', () => {
    // leeres Feld in der aktuellen Liste gleich füllen
    if (!state.model.projekt.verfasser && state.profile.verfasser) {
      changeModel((m) => { m.projekt.verfasser = state.profile.verfasser; });
      renderHeadFields();
    }
  });
  $('profDs').addEventListener('change', () => { state.profile.standard.ds = Number($('profDs').value); saveProfile(); });
  $('profSorte').addEventListener('change', () => { state.profile.standard.sorte = $('profSorte').value; saveProfile(); });
  // Name/Kürzel: je Browser (localStorage), nicht im Profil – das wird im Team weitergegeben
  $('profName').addEventListener('change', () => prefSet('name', $('profName').value.trim().slice(0, 60)));
  $('profLogo').addEventListener('change', async () => {
    const file = $('profLogo').files[0];
    $('profLogo').value = '';
    if (!file) return;
    // abgelehnt (zu gross, kein PNG/JPG/SVG, nicht lesbar): das bisherige Logo bleibt
    if (file.size > 400 * 1024) { toast('Logo zu gross (höchstens 400 KB).'); return; }
    let logo = '';
    try { logo = await readAs(file, 'dataurl'); } catch { toast('Logo nicht lesbar: Die Datei lässt sich nicht öffnen.'); return; }
    if (!sanitizeProfile({ ...state.profile, logo }).logo) { toast('Logo nicht lesbar (PNG, JPG oder SVG).'); return; }
    // ein Bild, das der Browser nicht zeigen kann (Datei beschädigt oder abgeschnitten), gar nicht erst übernehmen
    if (!(await bildLesbar(logo))) { toast('Logo nicht lesbar: Das Bild lässt sich nicht anzeigen (Datei beschädigt?).'); return; }
    state.profile.logo = logo;
    state.profile = sanitizeProfile(state.profile);
    logoPruefung = { logo: state.profile.logo, ok: true, warten: Promise.resolve(true) };
    saveProfile();
    renderProfileDialog();
  });
  $('profLogoRemove').addEventListener('click', () => { state.profile.logo = ''; saveProfile(); renderProfileDialog(); });
  $('profTemplate').addEventListener('change', async () => {
    const file = $('profTemplate').files[0];
    $('profTemplate').value = '';
    if (!file) return;
    const buffer = new Uint8Array(await readAs(file, 'buffer'));
    let arten = ['stab'];
    try {
      const { checkTemplate } = await import('./xlsx-export.js');
      const check = await checkTemplate(buffer);
      if (check.problem) { toast(check.problem, 7000); return; }
      arten = check.arten;
    } catch {
      // Prüfung nicht verfügbar: trotzdem übernehmen (als Vorlage für Stablisten)
    }
    let binary = '';
    for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
    const entry = { id: newId(), name: file.name.replace(/\.xlsx$/i, ''), data: btoa(binary), arten };
    const full = state.profile.vorlagen.length >= TEMPLATES_MAX;
    state.profile.vorlagen.push(entry);
    state.profile = sanitizeProfile(state.profile);
    if (!state.profile.vorlagen.some((v) => v.id === entry.id)) {
      toast(full ? `Vorlage nicht übernommen: höchstens ${TEMPLATES_MAX} Vorlagen – zuerst eine entfernen.` : `Vorlage nicht übernommen: «${file.name}» ist zu gross (höchstens rund 3 MB) – die Datei verkleinern.`, 7000);
      return;
    }
    if (arten.includes('stab')) state.profile.standardVorlage = entry.id;
    if (arten.includes('matten')) state.profile.standardVorlageMatten = entry.id;
    saveProfile();
    renderProfileDialog();
    const fuer = arten.length === 2 ? 'Stab- und Mattenlisten' : arten.includes('matten') ? 'Mattenlisten' : 'Stablisten';
    toast(`Vorlage übernommen und für ${fuer} als Standard gewählt.`);
  });
  $('templateList').addEventListener('change', (event) => {
    if (event.target.name === 'stdTemplate') state.profile.standardVorlage = event.target.value;
    else if (event.target.name === 'stdTemplateMat') state.profile.standardVorlageMatten = event.target.value;
    else return;
    saveProfile();
  });
  $('templateList').addEventListener('click', async (event) => {
    const del = event.target.closest('[data-tpl-del]');
    if (!del) return;
    const tpl = state.profile.vorlagen.find((v) => v.id === del.dataset.tplDel);
    const choice = await askChoice({
      title: `Vorlage «${tpl ? tpl.name : ''}» entfernen?`,
      text: 'Sie ist danach nur noch in der Originaldatei vorhanden – das lässt sich nicht rückgängig machen.',
      choices: [{ value: 'del', label: 'Entfernen' }, { value: 'cancel', label: 'Abbrechen', primary: true }],
    });
    if (choice !== 'del') return;
    state.profile.vorlagen = state.profile.vorlagen.filter((v) => v.id !== del.dataset.tplDel);
    state.profile = sanitizeProfile(state.profile);
    saveProfile();
    renderProfileDialog();
  });
  $('profSaveFile').addEventListener('click', () => download(`Eisenlister-Profil${EXT_PROFILE}`, serializeProfile(state.profile), 'application/json'));
  $('profLoadFile').addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${EXT_PROFILE},.json,application/json`;
    input.addEventListener('change', () => { if (input.files[0]) openFile(input.files[0], null, { profileOnly: true }); });
    input.click();
  });
}

// ---------- Ausgaben (Module werden erst bei Bedarf geladen) ----------
// Positionen bzw. Matten der Liste mit einem Fehler (in der Liste «!»; z. B. aus Schnelleingabe, Einfügen oder einer Datei):
// vor dem Drucken und Exportieren nachfragen – sonst ginge eine nicht herstellbare Form still an die Biegerei
// (Gesamtprüfung 26.12.2026, V1/G-8)
function listenFehler(l) {
  const out = [];
  if (l.art === 'matten') {
    for (const m of l.matten) { const e = checkMatte(m, { sorte: l.sorte }).find((x) => x.level === 'error'); if (e) out.push({ pos: m.pos, text: e.text }); }
  } else {
    for (const p of l.positionen) { const e = checkWithFigure(p).find((x) => x.level === 'error'); if (e) out.push({ pos: p.pos, text: e.text }); }
  }
  return out;
}
async function trotzFehlern(l) {
  const f = listenFehler(l);
  if (!f.length) return true;
  const was = l.art === 'matten' ? (f.length === 1 ? 'Matte' : 'Matten') : (f.length === 1 ? 'Position' : 'Positionen');
  const choice = await askChoice({
    title: `${f.length} ${was} mit Fehler`,
    text: `So lässt sich die Liste nicht herstellen (in der Liste mit «!» markiert): Pos. ${f[0].pos}: ${f[0].text}${f.length > 1 ? ` – dazu Pos. ${f.slice(1, 6).map((x) => x.pos).join(', ')}${f.length > 6 ? ' …' : ''}` : ''} Zuerst korrigieren oder trotzdem ausgeben?`,
    choices: [{ value: 'cancel', label: 'Abbrechen', primary: true }, { value: 'go', label: 'Trotzdem ausgeben' }],
  });
  return choice === 'go';
}

async function runExport(kind) {
  $('exportMenu').open = false;
  if (!(await confirmDraft())) return; // geänderte Position im Editor: erst hinzufügen oder verwerfen
  const mat = isMatList();
  if (!(mat ? liste().matten.length : liste().positionen.length)) { toast('Die Liste hat noch keine Positionen.'); return; }
  if (!(await trotzFehlern(liste()))) return;
  // Stand beim Start festhalten: wechselt während des Ladens die Liste, gilt der Export trotzdem dieser
  const model = outputModel();
  const base = fileBaseName(model);
  const l = liste();
  const stamp = contentStamp(l);
  try {
    if (kind === 'csv') {
      const { listToCsv } = await import('./csv.js');
      download(`${base}.csv`, listToCsv(model), 'text/csv;charset=utf-8');
    } else if (kind === 'abs') {
      const { listToBvbs } = await import('./bvbs.js');
      const { text, notes } = listToBvbs(model);
      if (!text.trim()) { toast(['Keine Position lässt sich als ABS schreiben – es entsteht keine Datei.', ...notes].join(' '), 9000); return; }
      download(`${base}.abs`, text, 'text/plain');
      toast([`ABS-Datei erstellt${mat ? ' (BVBS-Matten BFMA)' : ''}. Annahme vorher mit der Biegerei klären; die PDF-Liste gehört immer dazu.`, ...notes].join(' '), 9000);
      offerIssue(l, stamp);
    } else if (kind === 'xlsx') {
      const { exportXlsx } = await import('./xlsx-export.js');
      const { bytes, notes } = await exportXlsx(model, state.profile);
      download(`${base}.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      if (notes.length) toast(notes.join(' '), 9000);
      offerIssue(l, stamp);
    }
  } catch (error) {
    console.error(error);
    toast(`Export fehlgeschlagen: ${error && error.message ? error.message : error}`, 8000);
  }
}

async function printList() {
  if (!(await confirmDraft())) return;
  if (!(await trotzFehlern(liste()))) return;
  await pruefeLogo();
  try {
    $('printArea').innerHTML = renderPrint(outputModel(), druckProfil());
  } catch (error) {
    console.error(error);
    toast('Druckansicht nicht verfügbar.');
    return;
  }
  window.print();
  offerIssue();
}

// ---------- Tastatur, Farbschema ----------
function isTextField(el) {
  return el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'file'].includes(el.type)));
}

// Feld mit dem Fokus verlassen, damit «change» seinen Wert übernimmt (Zellen der Listen, Masse als Text, Feld an der
// Biegung) – vor Speichern und Drucken. Liefert eine Funktion, die den Fokus wieder zurückgibt.
function flushFocusedField() {
  const a = document.activeElement;
  if (!a || !/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) || typeof a.blur !== 'function') return () => {};
  a.blur();
  return () => { if (a.isConnected && !document.querySelector('dialog[open]') && document.activeElement === document.body) a.focus({ preventScroll: true }); };
}

function initKeys() {
  document.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    // offener Dialog (Profil, Rückfrage): keine Kürzel für die Liste dahinter
    if (document.querySelector('dialog[open]')) {
      if (mod && event.key.toLowerCase() === 's') event.preventDefault();
      return;
    }
    // Übersicht offen: keine Kürzel für das Projekt dahinter (start.js hat eigene); Strg+S öffnet nicht «Seite speichern»
    if (!editorActive()) {
      if (mod && event.key.toLowerCase() === 's') event.preventDefault();
      return;
    }
    // Strg+Enter im Listen- oder Projektkopf (Bemerkung zur Liste, Bauteil …): dort keine Position anlegen
    if (mod && event.key === 'Enter' && document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-field]')) return;
    if (mod && event.key === 'Enter' && isMatList()) {
      event.preventDefault();
      const a = document.activeElement;
      // Felder, die erst beim Verlassen übernehmen (Zellen, Format eines eigenen Typs): vorher verlassen
      if (a && a.closest && a.closest('#matTable, #revTable, #accTable, #matFormatL, #matFormatB') && typeof a.blur === 'function') a.blur();
      matUi.addOrUpdate(false);
      return;
    }
    if (mod && event.key === 'Enter') {
      event.preventDefault();
      if (inlineEdit && !commitInlineEdit()) return;
      if (document.activeElement === $('formTextInput') && !applyFormTextInput()) return;
      // Felder, die erst beim Verlassen übernehmen (Feld an der Biegung, Zellen der Listen): vorher verlassen
      const a = document.activeElement;
      if (a && a.closest && a.closest('.bend-pop, #posTable, #revTable, #accTable') && typeof a.blur === 'function') a.blur();
      addOrUpdate(false);
      return;
    }
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      // eine eben getippte Zelle übernimmt erst beim Verlassen: vorher verlassen, sonst fehlte sie in der Datei
      const back = flushFocusedField();
      Promise.resolve(saveFile({ as: event.shiftKey })).finally(back);
      return;
    }
    // U: Ummass ein/aus (nicht beim Tippen, nicht in der Mattenliste)
    if (!mod && !event.altKey && event.key.toLowerCase() === 'u' && !isTextField(document.activeElement) && document.activeElement.tagName !== 'SELECT' && !isMatList() && !$('sketchBox').classList.contains('dragging')) {
      event.preventDefault();
      setEnvelope(!state.envelope);
      toast(state.envelope ? 'Ummass: Rechteck um die Aussenkanten (U blendet die Masse wieder ein).' : 'Skizze wieder mit allen Massen.');
      return;
    }
    // im leeren Feld der Schnelleingabe bzw. «Bemerkung für alle» gibt es nichts zurückzunehmen: dort gilt der Verlauf der App
    const a = document.activeElement;
    const emptyQuick = a && (a.id === 'quickInput' || a.id === 'selBem') && !a.value;
    if (mod && !event.altKey && ['z', 'y'].includes(event.key.toLowerCase()) && (!isTextField(a) || emptyQuick)) {
      event.preventDefault();
      if (event.key.toLowerCase() === 'y' || event.shiftKey) redo(); else undo();
    }
  });
}

// ---------- Breitbild-Modus ----------
// Eingabe | Skizze | Liste nebeneinander (CSS html.wide, nur ab 1400 px Breite wirksam); der Browser merkt es sich
// Skizze bis zum unteren Fensterrand (nur im Breitbild, wo sie oben klebt): wie von Hand gezogen – der Griff rückt so
// weit, dass die Skizze in ihrem Seitenverhältnis gerade bis unten reicht (höchstens bis die Liste ihre Mindestbreite hat)
state.sketchMax = false;
const wideActive = () => document.documentElement.classList.contains('wide') && getComputedStyle($('wideSplit')).display !== 'none';
// sichtbare Zeichenfläche und die Höhe, die sie bis zum unteren Fensterrand hat (CSS-Pixel, Zoom herausgerechnet)
function maxBox() {
  const box = $(isMatList() ? 'matSketch' : 'sketchBox');
  const card = box.closest('.card');
  const cr = card.getBoundingClientRect();
  const br = box.getBoundingClientRect();
  const z = card.offsetWidth ? cr.width / card.offsetWidth : 1;
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 62;
  const head = (br.top - cr.top) / z; // Kartenkopf über der Zeichenfläche
  const below = (cr.bottom - br.bottom) / z; // Rand und Hinweise darunter
  return { box, card, height: Math.max(280, Math.round(window.innerHeight / z - (topbar + 12) - head - below - 12)) };
}
// Anteil der Skizze, bei dem sie für diese Höhe breit genug ist (Seitenverhältnis wie beim Ziehen: 0.78, Matten 0.62);
// höchstens bis die Liste ihre Mindestbreite hat
function maxRatio() {
  const { box, card, height } = maxBox();
  const w = height / (isMatList() ? 0.62 : 0.78);
  const res = document.querySelector('.results');
  const avail = res.clientWidth - 20 - 12;
  const maxR = Math.min(SPLIT_MAX, (avail - 420) / avail);
  return Math.max(SPLIT_MIN, Math.min(maxR, (w + card.offsetWidth - box.clientWidth) / avail));
}
// «bis zum unteren Rand»: erst so breit wie nötig (Griff rückt), dann reicht die Zeichenfläche bis unten; die Zeichnung
// wird darin im Massstab vergrössert (sketchSize: Zeichenfläche im Seitenverhältnis der Box)
function applySketchMax() {
  const on = state.sketchMax && wideActive();
  document.documentElement.classList.toggle('sketch-max', on);
  for (const id of ['sketchBox', 'matSketch']) $(id).style.height = '';
  if (!on) return;
  for (let k = 0; k < 2; k++) applySplit(maxRatio()); // zwei Runden: der Kartenkopf kann mit der Breite umbrechen
  const { box, height } = maxBox();
  box.style.height = `${height}px`;
}

function applyWide(on) {
  document.documentElement.classList.toggle('wide', on);
  $('wideButton').setAttribute('aria-pressed', String(on));
  $('wideButton').title = on
    ? 'Breitbild aus: Liste wieder unter der Skizze'
    : 'Breitbild: Positionen, Zusammenzug und Zubehör rechts neben der Skizze – Eingabe, Skizze und Liste nebeneinander (für breite Bildschirme)';
}
// Grenze zwischen Skizze und Liste im Breitbild: Anteil der Skizze r (0.25–0.75 der Breite); der Browser merkt ihn sich
const SPLIT_MIN = 0.25;
const SPLIT_MAX = 0.75;
function applySplit(r) {
  const res = document.querySelector('.results');
  if (!(r >= SPLIT_MIN && r <= SPLIT_MAX)) { res.style.gridTemplateColumns = ''; return; }
  // Anteile mal 100: fällt eine Spalte auf ihr Minimum, bekommt die andere den ganzen Rest (unter 1fr nur einen Teil)
  res.style.gridTemplateColumns = `minmax(360px, ${(r * 100).toFixed(1)}fr) 20px minmax(420px, ${((1 - r) * 100).toFixed(1)}fr)`;
}
function splitDone() {
  if (isMatList()) { matUi.renderEditor(); return; } // Mattenskizze an die neue Breite
  renderSketch();
  positionBendPopover();
  placeInlineEdit();
}
function initSplit() {
  const split = $('wideSplit');
  const res = document.querySelector('.results');
  const saved = Number(prefGet('wide-split'));
  if (saved) applySplit(saved);
  // Anteil der Skizze aus der Zeigerposition (CSS-Zoom: sichtbare Pixel in CSS-Pixel umrechnen)
  const ratioAt = (clientX) => {
    const rr = res.getBoundingClientRect();
    const z = res.offsetWidth ? rr.width / res.offsetWidth : 1;
    const avail = res.clientWidth - 20 - 12; // Griff und Abstände
    const left = (clientX - rr.left) / z - 16;
    return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, left / avail));
  };
  let drag = null;
  split.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try { split.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    drag = { r: null, x: event.clientX };
    split.classList.add('dragging');
    document.documentElement.classList.add('split-dragging');
  });
  split.addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (drag.r === null && Math.abs(event.clientX - drag.x) < 4) return;
    drag.r = ratioAt(event.clientX);
    applySplit(drag.r);
  });
  const manual = () => {
    if (!state.sketchMax) return;
    state.sketchMax = false;
    prefSet('sketch-max', '0');
    applySketchMax(); // Höhe wieder automatisch
  };
  const end = () => {
    if (!drag) return;
    if (drag.r) { prefSet('wide-split', drag.r.toFixed(3)); manual(); }
    drag = null;
    split.classList.remove('dragging');
    document.documentElement.classList.remove('split-dragging');
    splitDone();
  };
  split.addEventListener('pointerup', end);
  split.addEventListener('pointercancel', end);
  split.addEventListener('lostpointercapture', end);
  // Doppelklick: Skizze bis zum unteren Fensterrand (und zurück); Pos1 setzt die Breite zurück
  split.addEventListener('dblclick', () => {
    state.sketchMax = !state.sketchMax;
    prefSet('sketch-max', state.sketchMax ? '1' : '0');
    if (state.sketchMax) {
      prefSet('wide-split-prev', prefGet('wide-split') || ''); // für den Weg zurück
      applySketchMax();
    } else {
      const prev = Number(prefGet('wide-split-prev'));
      prefSet('wide-split', prev ? prev.toFixed(3) : '');
      applySketchMax(); // aus: Höhe der Zeichenfläche wieder automatisch
      applySplit(prev || null);
    }
    splitDone();
    toast(state.sketchMax ? 'Skizze so gross, dass sie bis zum unteren Fensterrand reicht – Doppelklick auf den Griff: zurück.' : 'Skizze wieder in der vorherigen Grösse.');
  });
  split.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home') return;
    event.preventDefault();
    manual();
    if (event.key === 'Home') { prefSet('wide-split', ''); applySplit(null); splitDone(); return; }
    const cur = Number(prefGet('wide-split')) || 0.39;
    const r = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, cur + (event.key === 'ArrowRight' ? 0.03 : -0.03)));
    prefSet('wide-split', r.toFixed(3));
    applySplit(r);
    splitDone();
  });
}

function initWide() {
  applyWide(prefGet('wide') === '1');
  state.sketchMax = prefGet('sketch-max') === '1';
  initSplit();
  // Fenster- und Zoomänderung: Höhe der grossen Skizze nachführen
  let maxTimer = null;
  window.addEventListener('resize', () => {
    if (!state.sketchMax) return;
    clearTimeout(maxTimer);
    maxTimer = setTimeout(() => { applySketchMax(); splitDone(); }, 120);
  });
  $('wideButton').addEventListener('click', () => {
    const on = !document.documentElement.classList.contains('wide');
    prefSet('wide', on ? '1' : '0');
    applyWide(on);
    applySketchMax();
    // Skizze an die neue Spaltenbreite anpassen (der ResizeObserver tut das auch, hier ohne Verzögerung)
    splitDone();
    toast(on ? 'Breitbild: Eingabe, Skizze und Liste nebeneinander.' : 'Liste wieder unter der Skizze.');
  });
}

const THEMES = ['auto', 'light', 'dark'];
function applyTheme(choice) {
  const dark = choice === 'dark' || (choice === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  $('themeButton').textContent = choice === 'light' ? '☀ Hell' : choice === 'dark' ? '☾ Dunkel' : '◐ Auto';
}

// «⋯»-Menü der Kopfleiste: breit immer offen (alle Befehle stehen in der Leiste, «⋯» ist ausgeblendet), schmal
// (Handy) zu und als Ausklappmenü. Ob schmal, entscheidet das CSS (Container-Abfrage, berücksichtigt den Zoom).
function initMoreMenu() {
  const menu = $('moreMenu');
  const summary = menu.querySelector('summary');
  let compact = null;
  const update = () => {
    const now = getComputedStyle(summary).display !== 'none';
    if (now === compact) return;
    compact = now;
    menu.open = !now;
  };
  update();
  if (typeof ResizeObserver === 'function') new ResizeObserver(update).observe(document.body);
  menu.addEventListener('toggle', () => { if (compact === false && !menu.open) menu.open = true; });
  document.addEventListener('click', (event) => {
    if (!compact || !menu.open) return;
    if (!event.target.closest('#moreMenu')) { menu.open = false; return; }
    // Befehl gewählt: Menü zu (Export ▾, Zoom und Farbschema lassen es offen)
    if (event.target.closest('#exampleButton, #openButton, #printButton, #profileButton, [data-export]')) menu.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && compact && menu.open && !$('exportMenu').open) {
      event.preventDefault(); // die Startseite verlässt sich darauf: nur das Menü schliessen
      menu.open = false;
      summary.focus();
    }
  });
}

// ---------- Start ----------
async function init() {
  initMoreMenu();
  initWide();
  // Schrift-Zoom: die vergrösserte Skizze neu einpassen (die Höhe der Eingabespalte regelt shared/app.css selbst)
  initZoom($('zoomControl'), () => {
    if (state.sketchMax) requestAnimationFrame(() => { applySketchMax(); splitDone(); });
  });
  initJumpBar();
  const theme = THEMES.includes(prefGet('theme')) ? prefGet('theme') : 'auto';
  applyTheme(theme);
  $('themeButton').addEventListener('click', () => {
    const next = THEMES[(THEMES.indexOf(prefGet('theme', 'auto')) + 1) % THEMES.length];
    prefSet('theme', next);
    applyTheme(next);
  });

  state.profile = sanitizeProfile(await kvGet('profil'));
  pruefeLogo().then((ok) => { if (!ok && $('profileDialog').open) renderProfileDialog(); });
  profilGelesen = profilFelder(state.profile);
  // Bibliothek: was ältere Fassungen unter arbeit/zuletzt/dateien gesichert haben, übernehmen (auch von alten Tabs)
  let migrated = null;
  try { migrated = await migrate(); } catch (error) { console.warn(error); }
  state.library = await loadIndex();
  // Welches Projekt? Neuladen: das dieses Tabs (sessionStorage; bis 202612051602 hiess der Schlüssel tab-projekt).
  // Link aus der Übersicht (Strg+Klick, neuer Tab): #p/<id> bzw. #f/<Ordner>/<Pfad> (öffnet, sobald der Ordner da ist).
  // Neuer Tab: das zuletzt geöffnete, das kein anderer Tab offen hat.
  const link = parseStartLink(location.hash);
  // unbekannter Link (fremdes Präfix wie #e2. aus einer neueren Fassung, kaputte Kodierung): nicht still übergehen (X-4)
  const fremderLink = !link && unbekannterLink(location.hash);
  if (link || fremderLink) window.history.replaceState(null, '', location.pathname + location.search);
  if (link && link.f) pendingLink = link.f;
  // Nach der Übernahme aus einer älteren Fassung: deren offene Arbeit («arbeit»)
  let wanted = (link && link.id) || sessionGet('offen') || sessionGet('tab-projekt') || (migrated && migrated.offen) || null;
  // gibt es den Satz nicht (mehr) – leeres Anfangsprojekt, inzwischen gelöscht –, gilt der Tab als neu (ausser bei einem Link)
  let wantedRec = wanted ? await kvGet(pKey(wanted)) : null;
  if (wanted && !(wantedRec && wantedRec.model) && !(link && link.id)) { wanted = null; wantedRec = null; }
  // Startseite: in einem neuen Tab (ohne Projekt in sessionStorage) ab 2 Projekten, mit #projekte und für einen
  // Ordner-Link (bis er offen ist); beim Neuladen, beim ersten Besuch und für geteilte Links der Editor
  const startFirst = location.hash === '#projekte' || Boolean(pendingLink)
    || (!wanted && !isShareHash(location.hash) && state.library.length + (await folderOnlyCount()) >= 2);
  let rec = null;
  let blocked = null; // eigenes Projekt, das ein anderer Tab offen hat (z. B. duplizierter Tab): danach fragen
  if (wanted) {
    const r = wantedRec;
    if (r && r.model) { if (await requestLock(wanted, 'try')) rec = r; else blocked = r; }
  } else if (startFirst) {
    // Übersicht vorne: noch kein Projekt laden und sperren (sonst hielte dieser Tab eines im Hintergrund fest und
    // setzte dessen «geöffnet»); «Weiter mit» bzw. Esc lädt das zuletzt geöffnete erst beim Betreten
    continueId = await freeRecent();
  } else {
    const order = [...state.library].sort((x, y) => (y.geoeffnet || 0) - (x.geoeffnet || 0)).slice(0, 12);
    for (const e of order) {
      if (!(await requestLock(e.id, 'try'))) continue;
      const r = await kvGet(pKey(e.id));
      if (r && r.model) { rec = r; break; }
      releaseLock(e.id);
    }
  }
  sessionSet('tab-projekt', null);
  // offene Änderung sofort sichern, wenn die Seite verlassen oder verborgen wird
  window.addEventListener('pagehide', () => { if (autosaveTimer) saveWorkNow(); });
  // nimmt der Browser nichts mehr an und ist der Stand nicht als Datei gespeichert: vor dem Schliessen oder Neuladen
  // fragt der Browser nach (eigener Text ist dort nicht möglich)
  window.addEventListener('beforeunload', (event) => {
    if (autosaveTimer) saveWorkNow(); // früher als pagehide: beim Neuladen kam die Sicherung aus pagehide nicht mehr an (D-3)
    if (!unsafeWork()) return;
    event.preventDefault();
    event.returnValue = '';
  });
  $('storeBadge').addEventListener('click', () => {
    const back = flushFocusedField();
    Promise.resolve(saveFile()).finally(back);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && autosaveTimer) saveWorkNow(); });
  if (rec) {
    applyRecord(rec);
  } else {
    state.model = blankModel();
    modelChanged();
    state.draft = newDraft();
    markDraftClean();
    state.geaendert = Date.now();
    state.geoeffnet = Date.now();
    requestLock(state.model.projekt.id);
    // nicht in sessionStorage: beim Neuladen gilt der Tab wieder als neu (Startseite, «Weiter mit»); sobald das
    // Projekt gesichert ist, merkt writeProject es sich
    if (continueId) continueFor = state.model.projekt.id;
  }
  history.reset(snapshot());

  initTabs();
  initHeadFields();
  initDraftFields();
  initList();
  matUi.init();
  if (rec && rec.mat && isMatList()) matUi.setWork(rec.mat);
  initLists();
  initPicking();
  initAccessories();
  initRevisions();
  initStatus();
  initBendPopover();
  $('sketchApply').addEventListener('click', () => addOrUpdate(false));
  $('sketchDiscard').addEventListener('click', discardDraft);
  $('sketchUndo').addEventListener('click', undo);
  $('sketchRedo').addEventListener('click', redo);
  initInlineEdit();
  initProfile();
  initKeys();
  startUi.init();
  initSketchDrag($('sketchBox'), {
    getDraft: () => state.draft,
    getView: () => state.view,
    getGeometry: () => state.geometry,
    // gezogener Griff (state.dragInfo): Hervorhebung und Anzeige des Werts in der Skizze
    dragStart(info) { closeBendPopover(); closeInlineEdit(); dragMark = history.mark(); state.dragInfo = info; renderSketch(state.view); },
    preview(form, view, info) {
      state.draft.form = form;
      state.dragInfo = info || null;
      committed('drag', { draftOnly: true });
      renderSketch(view);
      syncFormFieldValues();
    },
    // jeder Zug ein eigener Rückgängig-Schritt (sonst fasste der Verlauf zwei Züge innert 4 s zusammen)
    commit() { state.dragInfo = null; dragMark = null; history.seal(); renderDraftViews(); renderDraftFields(); },
    bendClick(i) { openBendPopover(i); },
    // abgebrochen (z. B. der Browser übernimmt die Geste): Verlauf wie vor dem Zug – kein Schritt, Wiederholen bleibt
    cancel(form) {
      state.dragInfo = null;
      state.draft.form = form;
      if (dragMark) history.rollback(dragMark); else committed(null, { draftOnly: true });
      dragMark = null;
      scheduleAutosave();
      updateChrome();
      renderDraftViews();
      renderDraftFields();
    },
    // Doppelklick auf einen Längengriff: zu kurzen Schenkel auf den Mindestschenkel (RL 2025 Tabelle 1/2) setzen
    minLeg(i) {
      const need = minLegFor(state.draft, i);
      const legs = cleanLegs(state.draft.form.schenkel);
      const leg = legs[i];
      if (need === null || !leg) { toast('Für diesen Schenkel gilt kein Mindestschenkel (gerader Stab, kein Winkel zum Nachbarschenkel oder Ø fehlt).'); return; }
      // Nummer wie in der Schenkeltabelle und in den Prüfmeldungen (Schenkel ohne Länge mitgezählt); i ist der Index der Skizze
      const no = (state.draft.form.schenkel.map((s, k) => (Number(s && s.L) > 0 ? k : -1)).filter((k) => k >= 0)[i] ?? i) + 1;
      // massgebende Rolle der Biegung(en) neben dem Schenkel, nicht die der Position
      const src = minLegSource(legMinDetail(legs, i, Number(state.draft.ds) || 0, state.draft.rolle || 'd3'));
      if (leg.L >= need) { toast(`Schenkel ${no} erfüllt den Mindestschenkel (${cmText(need)} cm) schon.`); return; }
      changeDraft((d) => { d.form = applyLegLength(d.form, i, need); }, { fields: true });
      toast(`Schenkel ${no} auf den Mindestschenkel ${cmText(need)} cm gesetzt (${src}).`);
    },
  });
  $('showEnvelope').addEventListener('change', () => setEnvelope($('showEnvelope').checked));
  $('showRoll').checked = prefGet('show-roll') === '1';
  $('showRoll').addEventListener('change', () => {
    prefSet('show-roll', $('showRoll').checked ? '1' : '0');
    renderSketch();
  });
  $('posIssues').addEventListener('click', (event) => {
    const b = event.target.closest('[data-focus-leg]');
    if (!b) return;
    state.selLegs = new Set([Number(b.dataset.focusLeg)]);
    renderSketch();
    $('sketchCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  $('undoButton').addEventListener('click', undo);
  $('redoButton').addEventListener('click', redo);
  $('newButton').addEventListener('click', newList);
  $('exampleButton').addEventListener('click', loadExample);
  $('saveButton').addEventListener('click', () => saveFile());
  $('saveMenu').addEventListener('click', (event) => {
    const b = event.target.closest('[data-save]');
    if (!b) return;
    $('saveMenu').open = false;
    if (b.dataset.save === 'link') { copyShareLink(); return; }
    saveFile({ as: b.dataset.save === 'as', copy: b.dataset.save === 'copy' });
  });
  $('openButton').addEventListener('click', openPicked);
  $('fileInput').addEventListener('change', () => {
    const files = [...$('fileInput').files];
    $('fileInput').value = '';
    if (!files.length) return;
    // mehrere Dateien oder eine Sicherung (.zip): importieren, Bericht auf der Übersicht
    if (files.length > 1 || startUi.isOpen() || files[0].name.toLowerCase().endsWith('.zip')) {
      startUi.show().then(() => startUi.importItems(files.map((file) => ({ file, handle: null }))));
      return;
    }
    openFile(files[0]);
  });
  $('printButton').addEventListener('click', printList);
  $('exportMenu').addEventListener('click', (event) => {
    const b = event.target.closest('[data-export]');
    if (b) runExport(b.dataset.export);
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('#exportMenu')) $('exportMenu').open = false;
    if (!event.target.closest('#saveMenu')) $('saveMenu').open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('exportMenu').open) { $('exportMenu').open = false; $('exportMenu').querySelector('summary').focus(); }
    if (event.key === 'Escape' && $('saveMenu').open) { $('saveMenu').open = false; $('saveMenu').querySelector('summary').focus(); }
  });
  // Strg+P bzw. Drucken im Browsermenü: Druckansicht sofort (synchron) zeichnen, sonst druckt der Browser die leere Seite
  window.addEventListener('beforeprint', () => {
    if ($('printArea').innerHTML) return;
    if (!editorActive()) { $('printArea').innerHTML = startUi.printHtml(); printedStart = true; return; }
    const pending = pendingIssue;
    flushFocusedField(); // eben getippte Zelle mitdrucken
    // dabei an einer abgegebenen Liste geändert: die Frage «Revision anlegen?» kommt erst nach dem Druck (der Browser
    // lässt sich hier nicht aufhalten) – nach dem Druck sagen, was gedruckt wurde
    printedUnrevised = Boolean(pendingIssue && pendingIssue !== pending);
    printedFehler = listenFehler(liste()).length; // Strg+P lässt sich nicht aufhalten: danach sagen (V1)
    try {
      $('printArea').innerHTML = renderPrint(outputModel(), druckProfil());
    } catch (error) {
      console.error(error);
    }
  });
  window.addEventListener('afterprint', () => {
    $('printArea').innerHTML = '';
    if (printedUnrevised) toast('Gedruckt wurde der eben geänderte Stand ohne Revisionsdreieck. Wer jetzt eine Revision anlegt, druckt danach nochmals.', 10000);
    else if (!printedStart && editorActive()) offerIssue();
    if (printedFehler) toast(`Gedruckt mit ${printedFehler} ${isMatList() ? (printedFehler === 1 ? 'Matte' : 'Matten') : (printedFehler === 1 ? 'Position' : 'Positionen')} mit Fehler (in der Liste mit «!» markiert) – so lässt sich die Liste nicht herstellen.`, 10000);
    printedStart = false;
    printedUnrevised = false;
    printedFehler = 0;
  });

  renderAll();
  renderRecent();
  collapseHeadIfFilled();
  restoreFileHandle(); // Strg+S speichert wieder in die zuletzt gewählte Datei dieses Projekts
  initTeam();
  storageOk().then((ok) => { if (!ok) warnStorage(); });
  // ohne Datei-Schnittstelle (Firefox, Safari) laden «Speichern», «Speichern unter …» und «Als Kopie» dasselbe herunter
  if (!canPickFiles()) document.querySelectorAll('[data-save="as"], [data-save="copy"]').forEach((b) => { b.hidden = true; });
  watchSketchSize();
  watchListFit();
  if (state.sketchMax) { applySketchMax(); splitDone(); }
  window.addEventListener('hashchange', () => {
    if (isShareHash(location.hash)) openShareHash();
    else if (unbekannterLink(location.hash)) { window.history.replaceState(null, '', location.pathname + location.search); toast(LINK_UNBEKANNT, 9000); }
  });
  if (rec && !startFirst) scheduleAutosave(); // geöffnet: für die Übersicht festhalten (nicht, solange nur die Übersicht offen ist)
  if (isShareHash(location.hash)) openShareHash();
  else if (blocked) reopenBlocked(blocked);
  else if (startFirst) startUi.show({ replace: true });
  if (fremderLink) toast(LINK_UNBEKANNT, 9000);
  else if (link && link.id && !(wantedRec && wantedRec.model)) toast('Das Projekt aus dem Link gibt es in diesem Browser nicht (mehr) – z. B. gelöscht oder in einem anderen Browser angelegt.', 9000);
}

const LINK_UNBEKANNT = 'Der Link lässt sich nicht öffnen: Der Teil nach «#» ist unbekannt oder beschädigt. Stammt er aus einer neueren Fassung von Eisenlister, hilft Neuladen der Seite.';
// Teil nach «#», den die App nicht kennt: nicht leer, keine Übersicht, kein geteiltes Projekt, kein Link aus der Übersicht
function unbekannterLink(hash) {
  const h = String(hash || '');
  return h !== '' && h !== '#' && h !== '#projekte' && !isShareHash(h) && !parseStartLink(h);
}

// Link aus der Übersicht: { id } für #p/<id>, { f: { key, path } } für #f/<Ordner>/<Pfad>; sonst null
function parseStartLink(hash) {
  try {
    let m = /^#p\/([^/]+)$/.exec(hash || '');
    if (m) return { id: decodeURIComponent(m[1]) };
    m = /^#f\/([^/]+)\/(.+)$/.exec(hash || '');
    if (m) return { f: { key: decodeURIComponent(m[1]), path: m[2].split('/').map(decodeURIComponent).join('/') } };
  } catch {
    // kaputte Kodierung: kein Link
  }
  return null;
}
let pendingLink = null; // Datei im Team-Ordner aus einem Link: öffnen, sobald die Ordner geladen sind

function openPendingLink() {
  const { key, path } = pendingLink;
  pendingLink = null;
  const f = team.folders.find((x) => x.key === key);
  if (f && f.granted) { openFolderItem(key, path); return; }
  toast(f ? `Der Team-Ordner «${f.name}» ist in diesem Tab noch nicht freigegeben: «⟳ Ordner verbinden» antippen und das Projekt dann in der Liste öffnen.` : 'Dieser Team-Ordner ist in diesem Browser nicht verbunden.', 9000);
}

// Projekte nur im Team-Ordner (Zwischenspeicher vom letzten Einlesen), die nicht auch in der Bibliothek stehen
async function folderOnlyCount() {
  const ids = new Set(state.library.map((e) => e.id));
  const folders = await kvGet('ordner');
  let n = 0;
  for (const f of Array.isArray(folders) ? folders : []) {
    if (!f || !f.key) continue;
    const cache = await kvGet(`f:${f.key}`);
    for (const c of Object.values(cache || {})) if (c && c.id && !ids.has(c.id)) { ids.add(c.id); n++; }
  }
  return n;
}

// ---------- Startseite «Projekte»: Anbindung (start.js) ----------
// Import aus einer Sicherung: steht das Projekt in einer Datei im Team-Ordner? { json, t } oder null (nicht lesbar: null)
async function folderProject(id) {
  for (const f of team.folders) {
    if (!f.granted) continue;
    const res = team.results.get(f.key);
    for (const it of (res && res.items) || []) {
      if (!it.entry || it.entry.id !== id) continue;
      try {
        const loc = await resolvePath(f.handle, it.path);
        const file = await loc.handle.getFile();
        const parsed = parseFile(await file.text(), file.name);
        if (parsed.kind !== 'model' || parsed.model.projekt.id !== id) continue;
        return { json: JSON.stringify(parsed.model), t: (parsed.meta && Date.parse(parsed.meta.gespeichert)) || file.lastModified || 0 };
      } catch { /* nicht lesbar: nächste */ }
    }
  }
  return null;
}

// Zeile der Übersicht öffnen: Projekt im Browser oder Datei im Team-Ordner
// listIndex: gleich diese Liste zeigen (aufgeklappte Listen, Suchtreffer der Übersicht)
async function openRow(r, { listIndex = null } = {}) {
  const showList = async () => {
    if (listIndex !== null && r.id === state.model.projekt.id && state.model.projekt.listen[listIndex] && listIndex !== state.listIndex) await openList(listIndex);
  };
  if (r.key.startsWith('dir:')) { await openFolderItem(r.ordner.key, r.pfad); await showList(); return; }
  if (r.id === state.model.projekt.id) { await showList(); startUi.leave(); return; }
  if (!(await confirmDraft())) return;
  if (await openLibraryProject(r.id)) {
    if (listIndex !== null && listIndex !== state.listIndex) await showList();
    else toast(`«${r.objekt || r.titel}» geöffnet.`);
  }
}

// Modell zu einer Zeile (für Kopie und Vorlage): das offene, der Satz im Browser oder die Datei im Ordner
async function modelForRow(r) {
  try {
    if (r.offen) return sanitizeModel(clone(state.model)); // die Zeile des offenen Projekts (bei gleicher id in zwei Dateien nur eine)
    if (r.key.startsWith('lib:') || r.lokalGeaendert) {
      const rec = await kvGet(pKey(r.id));
      if (rec && rec.model) return sanitizeModel(rec.model);
    }
    if (r.key.startsWith('dir:')) {
      const f = team.folders.find((x) => x.key === r.ordner.key);
      if (!f || !(await permitted(f.handle, true))) return null;
      const loc = await resolvePath(f.handle, r.pfad);
      const res = parseFile(await (await loc.handle.getFile()).text(), loc.name);
      return res.kind === 'model' ? res.model : null;
    }
  } catch (error) {
    console.warn(error);
  }
  return null;
}

// neues Projekt in die Bibliothek (Kopie), ohne es zu öffnen; Ergebnis: id oder null
async function addProject(model) {
  const rec = makeRecord({ model, geaendert: Date.now() });
  const index = indexEntry(rec);
  const r = await saveProject(model.projekt.id, rec, index, 0, { strict: true });
  if (!r.written) { toast('Das Projekt liess sich nicht im Browser sichern.', 6000); return null; }
  updateLibrary({ ...index, rev: r.rev });
  broadcastLib(model.projekt.id);
  return model.projekt.id;
}

// neues Projekt öffnen (Vorlage aus einem anderen)
async function openNewModel(model, note) {
  if (!(await confirmDraft())) return;
  if (!(await leaveProject())) return;
  loadModel(model);
  toast(note, 7000);
}

// «Als Datei speichern» aus der Übersicht: Projekt öffnen und speichern (mit allen Rückfragen wie Strg+S)
async function saveRowFile(r) {
  if (r.id !== state.model.projekt.id) {
    if (!(await confirmDraft())) return;
    if (!(await openLibraryProject(r.id))) return;
  } else {
    startUi.hide();
  }
  await saveFile();
}

// Projekt in den Papierkorb: nur, wenn kein anderer Tab es offen hat (Sperre); das offene hier wird zuvor gesichert,
// danach ist ein neues, leeres offen. true = im Papierkorb
async function trashFromStart(id) {
  const cur = id === state.model.projekt.id;
  if (cur && lockLostId === id) { toast('Dieses Projekt wird gerade in einem anderen Tab bearbeitet.', 6000); return false; }
  if (!cur && !(await requestLock(id, 'try'))) {
    toast('Dieses Projekt ist in einem anderen Tab offen – dort zuerst ein anderes öffnen oder den Tab schliessen.', 7000);
    return false;
  }
  let done = false;
  try {
    if (cur) {
      await saveWorkNow(); // der letzte Stand kommt mit in den Papierkorb
      if (unsafeWork()) {
        const choice = await askChoice({
          title: 'Im Browser nicht abgelegt',
          text: `Der neuste Stand von «${projectTitle(state.model, state.listIndex)}» liess sich im Browser nicht ablegen (Speicher voll oder gesperrt). In den Papierkorb käme ein älterer Stand – alles seit dem letzten Speichern als Datei wäre weg.`,
          choices: [{ value: 'file', label: 'Als Datei speichern', primary: true }, { value: 'go', label: 'Trotzdem in den Papierkorb' }, { value: 'cancel', label: 'Abbrechen' }],
        });
        if (choice === 'cancel' || state.model.projekt.id !== id) return false;
        if (choice === 'file') {
          await saveFile();
          if (state.model.projekt.id !== id || state.saved !== modelJson()) return false; // nicht gespeichert
        }
      }
    }
    if (!(await trashProject(id))) {
      toast('Nicht in den Papierkorb gelegt – der Browser hat nichts gespeichert (Speicher voll oder gesperrt).', 8000);
      return false;
    }
    done = true;
    trashedHere.add(id);
    revs.delete(id);
    dropFromLibrary(id);
    broadcastLib(id);
    if (cur) {
      await dropLockHint();
      loadModel(blankModel(), { stay: true });
    }
    return true;
  } finally {
    // das offene Projekt bleibt gesperrt, wenn es nicht in den Papierkorb kam
    if (done || !cur) releaseLock(id);
  }
}

// Import: Satz in die Bibliothek; replace = einen vorhandenen ersetzen (nur ohne Sperre eines Tabs; keepCopy: der
// bisherige Stand liegt in keiner Datei und bleibt als Kopie). handle = Datei-Verweis (Strg+S speichert dorthin).
// Ergebnis 'ok', 'offen' (in einem Tab offen, nicht ersetzt) oder 'fehler'. fromBackup: Stand aus einer Sicherung –
// ersetzt er einen Satz, bleiben dessen Datei-Angaben (gesichert, Basis, Quelle): in der Datei steht weiter der alte Stand
async function putProject(id, recIn, { replace = false, keepCopy = false, handle = null, fromBackup = false } = {}) {
  let rec = recIn;
  let index = indexEntry(rec);
  if (replace) {
    if (id === state.model.projekt.id || !(await requestLock(id, 'try'))) return 'offen';
    try {
      const old = await kvGet(pKey(id));
      if (fromBackup && old && old.model) {
        rec = { ...rec, saved: typeof old.saved === 'string' ? old.saved : null, basis: typeof old.basis === 'string' ? old.basis : null, anker: typeof old.anker === 'string' ? old.anker : null, quelle: old.quelle || rec.quelle };
        index = indexEntry(rec);
      }
      // der bisherige Stand liegt in keiner Datei: erst als Kopie sichern; gelingt das nicht, nichts ersetzen
      if (keepCopy && old && old.model && !recordSaved(old) && !(await keepAsCopy(old))) return 'fehler';
      const r = await saveProject(id, rec, index, old ? old.rev || 0 : 0, { strict: true });
      if (!r.written) return r.conflict ? 'offen' : 'fehler';
      updateLibrary({ ...index, rev: r.rev }, false);
    } finally {
      releaseLock(id);
    }
  } else {
    const r = await saveProject(id, rec, index, 0, { strict: true });
    if (!r.written) return r.conflict ? 'offen' : 'fehler';
    updateLibrary({ ...index, rev: r.rev }, false);
  }
  if (handle) await kvSetMany([[dKey(id), { handle, name: handle.name, expectId: id, modified: null, folder: null, at: Date.now() }]]);
  return 'ok';
}

// Bibliothek nach Import oder Wiederherstellen nachführen und den anderen Tabs melden
async function libraryChanged(ids) {
  if (ids.length > 20) {
    state.library = await loadIndex();
    if (tabs) { try { tabs.postMessage({ type: 'lib-alle', tab: TAB_ID, v: 2 }); } catch { /* Kanal zu */ } }
  } else {
    for (const id of ids) {
      const entry = await kvGet(iKey(id));
      if (entry) updateLibrary(entry, false); else dropFromLibrary(id, false);
      broadcastLib(id);
    }
  }
  renderRecent();
}

// mehrere Dateien wählen (mit Datei-Verweisen, wo der Browser das kann); null = abgebrochen bzw. Dateifeld geöffnet
async function pickFiles() {
  if (!canPickFiles()) { $('fileInput').click(); return null; }
  let handles;
  try {
    handles = await window.showOpenFilePicker({
      id: 'eisenlister',
      multiple: true,
      types: [{ description: 'Eisenliste, Sicherung, Profil', accept: { 'application/json': [EXT_LIST, EXT_PROFILE, '.json'], 'application/zip': ['.zip'] } }],
    });
  } catch (error) {
    if (error && error.name === 'AbortError') return null;
    console.warn(error);
    $('fileInput').click();
    return null;
  }
  const items = [];
  for (const handle of handles) {
    try {
      items.push({ file: await handle.getFile(), handle });
    } catch {
      toast(`«${handle.name}» liess sich nicht lesen.`, 6000);
    }
  }
  return items;
}

// Neuladen bzw. duplizierter Tab, dessen Projekt ein anderer Tab offen hat: übernehmen oder hier neu beginnen
async function reopenBlocked(rec) {
  const id = sanitizeModel(rec.model).projekt.id;
  if (!(await ensureLock(id, projectTitle(sanitizeModel(rec.model), rec.listIndex)))) {
    toast('Hier ist eine neue, leere Liste offen – das Projekt bleibt im anderen Tab.', 7000);
    return;
  }
  const fresh = await kvGet(pKey(id));
  if (!(await leaveProject(id))) { releaseLock(id); return; }
  enterRecord(fresh && fresh.model ? fresh : rec);
}

// Skizze neu zeichnen, wenn sich ihre Breite ändert (Handy drehen, Fenster ziehen, A− / A+): sonst blieben Masse,
// Griffe und Trefferflächen im alten Massstab
function watchSketchSize() {
  if (typeof ResizeObserver !== 'function') return;
  // je Zeichenfläche (Stab- und Mattenskizze) die zuletzt gezeichnete Breite
  const last = { sketchBox: $('sketchBox').clientWidth, matSketch: $('matSketch').clientWidth };
  let timer = null;
  const check = () => {
    const id = isMatList() ? 'matSketch' : 'sketchBox';
    const w = $(id).clientWidth;
    if (!w || Math.abs(w - last[id]) < 2) return;
    last[id] = w;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (id === 'matSketch') { matUi.renderEditor(); return; }
      if ($('sketchBox').classList.contains('dragging')) return;
      renderSketch();
      positionBendPopover();
      placeInlineEdit();
    }, 80);
  };
  const ro = new ResizeObserver(check);
  ro.observe($('sketchBox'));
  ro.observe($('matSketch'));
  window.addEventListener('resize', check); // zusätzlich: Fensterbreite (falls der Beobachter einmal nicht meldet)
}

// Positions- und Mattenliste einzeilig, solange die Tabelle in die Liste passt, sonst das zweizeilige Raster (.raster,
// eisenlister.css). Gemessen statt einer festen Grenze: Der Platzbedarf hängt vom Inhalt ab (Pos. mit Revisionsdreieck
// und Warnpunkt, grosse Totale, Typ der Matte), mit der Schrift (CSS zoom) ändert er sich nicht (Ä2-1). Beobachtet wird
// der Kopf der Karte – so breit wie die Tabelle, aber seine Höhe hängt nicht vom Raster ab (kein Kreislauf).
// leere Liste: zur Probe eine übliche erste Zeile (4 Ø12 300 bzw. eine Lagermatte) einzeilig messen – leer und mit der
// ersten Position gleich entschieden (Ä3-4: die feste Breite 854 px galt nur fürs breite Fenster; bei 860–900 und
// 1380–1400 px zeigte die leere Liste den Raster-Kopf und sprang mit «4 Ø12 300» auf einzeilig)
const LIST_FIT_PROBE = {
  posTable: () => rowHtml({ id: '', pos: 1, stk: 4, ds: 12, rolle: 'd3', form: { vorlage: 'gerade', params: { A: 3000 }, schenkel: [{ L: 3000, A: 0 }] }, bemerkung: '' }, 0, 1, { marks: new Map() }),
  matTable: () => matUi.probeRow(),
};
function watchListFit() {
  // je Tabelle der einzeilige Bedarf (px) der letzten Messung, mit Seitenbreite (key) und Inhaltsmerkmal (sig): solange
  // beide gleich bleiben, entscheidet die Zahl ohne neues Messen (Breitbild-Griff ziehen, Stk. ändern, Zeile schieben)
  const need = new Map();
  const changed = new Set(); // Inhalt neu gezeichnet, seit zuletzt entschieden wurde
  const observers = new Map();
  // Inhaltsmerkmal: je Spalte die längste Zelle in Zeichen. Skizzen, Felder und Knöpfe haben feste Breiten; einzeilig
  // richtet sich die Tabelle nach der längsten Zahl, dem Typ und der Pos. mit Dreieck und Warnpunkt. Gleiches Merkmal:
  // einzeilig wäre sie gleich breit wie gemessen – im Raster also nicht für jede Änderung neu messen (Ä3-2: zweimal die
  // ganze Liste gesetzt, bei 999 Positionen 0.8 s je geänderter Stückzahl)
  const sig = (table) => {
    const max = [];
    for (const tr of table.tBodies[0] ? table.tBodies[0].rows : []) {
      for (let i = 0; i < tr.cells.length; i++) {
        const c = tr.cells[i];
        if (!c.classList.contains('form') && !c.classList.contains('mat-mini')) max[i] = Math.max(max[i] || 0, c.textContent.length);
      }
    }
    return max.join(' ');
  };
  // das Feld mit dem Fokus (sonst die oberste sichtbare Zeile) bleibt beim Umschalten am Bildschirm, wo es war (Ä3-3:
  // Stk. 99999 bei 1440 px kippte die Liste ins Raster, die bearbeitete Zeile rutschte 416 px nach unten)
  const setRaster = (table, on, flip = () => table.classList.toggle('raster', on)) => {
    if (table.classList.contains('raster') === on) return;
    const a = document.activeElement;
    const anchor = a && a !== document.body && a.isConnected ? a
      : [...(table.tBodies[0] ? table.tBodies[0].rows : [])].find((tr) => tr.getBoundingClientRect().bottom > 0);
    const y0 = anchor ? anchor.getBoundingClientRect().top : 0;
    flip();
    if (!anchor) return;
    const dy = anchor.getBoundingClientRect().top - y0;
    if (Math.abs(dy) >= 1) window.scrollBy(0, dy);
  };
  // leere Liste: Probezeile kurz einsetzen (eigene Änderung, der Beobachter vergisst sie wieder); Bedarf in px, 0 = passt
  const probeNeed = (table, wrap) => {
    const body = table.tBodies[0];
    const make = LIST_FIT_PROBE[table.id];
    if (!body || !make) return 0;
    const had = table.classList.contains('raster');
    const tmp = document.createElement('tbody');
    tmp.innerHTML = make();
    const row = tmp.firstElementChild;
    if (!row) return 0;
    const rest = [...body.rows];
    rest.forEach((tr) => { tr.style.display = 'none'; });
    body.append(row);
    table.classList.remove('raster');
    const px = wrap.scrollWidth > wrap.clientWidth ? wrap.scrollWidth : 0;
    row.remove();
    rest.forEach((tr) => { tr.style.display = ''; });
    table.classList.toggle('raster', had);
    const mo = observers.get(table);
    if (mo) mo.takeRecords();
    return px;
  };
  const check = (table) => {
    const wrap = table.parentElement;
    if (!wrap || !wrap.offsetParent) return; // ausgeblendet (andere Listenart): beim Einblenden meldet der Beobachter
    const fresh = changed.delete(table);
    // Handy (Seite bis 640 px wie @container app): immer das Raster mit seinen eigenen Spalten, Knöpfe der Matten unten
    if (parseFloat(getComputedStyle(document.body).width) <= 640) { table.classList.add('raster'); return; }
    const avail = wrap.clientWidth;
    const key = document.body.clientWidth; // andere Schrift oder Handy/Tablet: andere Spalten und Knöpfe – neu messen
    let known = need.get(table);
    if (known && known.key !== key) known = null;
    if (!table.querySelector('tbody tr[data-id]')) {
      // passte die Probe, gilt das nur ab dieser Breite (schmaler gezogen: neu proben)
      if (!known || !known.leer || (!known.px && avail < known.at)) need.set(table, known = { key, leer: true, at: avail, px: probeNeed(table, wrap) });
      setRaster(table, known.px > avail);
      return;
    }
    if (known && known.leer) known = null;
    const raster = table.classList.contains('raster');
    if (!raster) {
      // einzeilig: die Breite liest sich ohne Umschalten (dasselbe Layout, das ohnehin gezeichnet wird)
      const over = wrap.scrollWidth > wrap.clientWidth;
      if (over) {
        need.set(table, { key, px: wrap.scrollWidth, sig: sig(table) });
        setRaster(table, true, () => table.classList.toggle('raster', over));
      }
      return;
    }
    // im Raster: der gemerkte Bedarf gilt, solange Seitenbreite und Inhaltsmerkmal gleich sind
    if (known && fresh && sig(table) !== known.sig) known = null;
    if (known) {
      if (known.px <= avail) setRaster(table, false);
      return;
    }
    // einzeilig messen (kurz ausgeschaltet – in derselben Aufgabe, dazwischen wird nichts gezeichnet)
    table.classList.remove('raster');
    const over = wrap.scrollWidth > wrap.clientWidth;
    if (over) need.set(table, { key, px: wrap.scrollWidth, sig: sig(table) }); else need.delete(table);
    table.classList.add('raster');
    setRaster(table, over);
  };
  const tables = [$('posTable'), $('matTable')];
  tables.forEach((t) => {
    const mo = new MutationObserver(() => { changed.add(t); check(t); });
    mo.observe(t, { childList: true, subtree: true });
    observers.set(t, mo);
    changed.add(t);
    check(t);
  });
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => tables.forEach((t) => check(t)));
    tables.forEach((t) => ro.observe(t.closest('.card').querySelector('.card-head')));
  } else window.addEventListener('resize', () => tables.forEach((t) => check(t)));
}

init();
