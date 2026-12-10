// Mauerwerker Web: Oberfläche. Eingaben wie die Desktop-App (Wände und Öffnungen, Einstellungen, Fugen, Material),
// Berechnung mit dem übersetzten Rechenkern im Worker, Wandbild mit Ziehen und Einrasten, Bedarfsliste.
//
// Regeln aus dem README der Desktop-App, die hier gelten:
//   R-P0-INT-001  Ziehen: Vorschau rastet live ein, gerechnet wird erst nach dem Loslassen
//   R-P4-INT-002  Ein neues Ziehen bricht die laufende Berechnung ab (Worker beenden, neu starten)
//   R-P4-INT-004  30 s Frist der Berechnung (die Engine bricht selbst ab)
//   R-P4-SNA-005  Einrast-Quelle: gültiger Plan, sonst letzter gültiger Plan derselben Wände, sonst Plan ohne Öffnungen
//   R-P4-REP-004  Fehler/Konflikt: «Kein gültiger Plan» mit Gründen, kein Teilplan, kein Ausdruck
import { initI18n, initLangSwitch, isEnglish, locale, t, tr } from '../shared/i18n.js';
import { initJumpBar, initZoom } from '../shared/ui-prefs.js';
import { escapeHtml } from '../shared/format.js';
import { defaultCatalog, dimensionText, groupsOf, isLintel, isStone, numberOrFallback, positiveNumber } from './catalog.js';
import {
  applyWallThicknessSelection, buildRequestData, defaultSettings, effectiveFine, FINE_KEYS, isOpeningKind, isWallKind, joints,
  materialAllowedByWallThickness, PROFILE_NAMES, validateFine, WALL_THICKNESS_MM, WALL_THICKNESS_TEXT,
} from './settings.js';
import { buildWall, cellText, clampToWall, commitDrag, prepareDrag, previewDrag, snapOpeningToPlanEdges, wallRowForOpening } from './snap.js';
import { requiredRows } from './required.js';
import { PlanView } from './plan-svg.js';
import { projectFromJson, projectFromOldStore, projectToJson } from './project-file.js';
import { EXAMPLES, exampleProject } from './examples.js';

const STORE_KEY = 'mauerwerker-web-project'; // { file, project: Text der Projektdatei .json }
const OLD_STORE_KEY = 'mauerwerker-project'; // bis Version 202612051811, früheres Format: einmal übernommen, dann gelöscht
const THEME_KEY = 'mauerwerker-theme';
const WORKER_URL = './engine/calc-worker.js?v=202612101720';
const HARD_LIMIT_MS = 45000; // Sicherheitsnetz, falls die Engine die 30-s-Frist nicht selbst einhält
const HISTORY_MAX = 60;
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- Zustand

/** Neue Wand wie die Desktop-App (SeedDefaultRows), die Öffnung schon an Steinkanten eingerastet */
function newProject() {
  return {
    title: '',
    settings: defaultSettings(),
    materials: defaultCatalog(),
    geometry: [
      { kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '4.00', height: '2.50' },
      { kind: 'Öffnung', material: 'Auto', x: '1.1975', y: '0.000', width: '0.9425', height: '0.94462' },
    ],
  };
}

const state = {
  project: newProject(),
  fileName: '',
  selected: null,
  result: null, // { sig, ws, result, req, plan, ms, cancelled } bzw. { sig, error }
  lastValid: null, // { sig: Wand-Signatur, plan }
  freePlan: null, // { sig: Wand-Signatur, plan|null }
  dragging: false,
  openGroups: new Set(),
};

// ---------------------------------------------------------------- Signaturen

function signatureOf(data) {
  return JSON.stringify([data.Options, data.Geometry, data.Materials.map((m) => [m.Active, m.MaterialName, m.MaterialType, m.LengthMm, m.HeightMm, m.WidthMm, m.JointMm, m.MassKg])]);
}
const projectSig = (p = state.project) => signatureOf(buildRequestData(p, 0));
/** Wände, Einstellungen und Material ohne Öffnungen: bleibt beim Ziehen gleich */
const wallSig = (p = state.project) => signatureOf(buildRequestData(p, 0, { withoutOpenings: true }));

/** Einrast-Quelle (R-P4-SNA-005) */
function snapPlan() {
  const ws = wallSig();
  if (state.lastValid && state.lastValid.sig === ws) return state.lastValid.plan;
  if (state.freePlan && state.freePlan.sig === ws) return state.freePlan.plan;
  return null;
}

// ---------------------------------------------------------------- Verlauf (Rückgängig)

const history = { undo: [], redo: [], pending: null };
const snapshot = () => JSON.stringify({ project: state.project, fileName: state.fileName });
function restore(text) {
  const s = JSON.parse(text);
  state.project = s.project;
  state.fileName = s.fileName;
  state.selected = null;
}
/** Vor jeder Änderung: Stand merken */
function remember(before = snapshot()) {
  history.undo.push(before);
  if (history.undo.length > HISTORY_MAX) history.undo.shift();
  history.redo.length = 0;
  updateHistoryButtons();
}
function undo() {
  if (!history.undo.length) return;
  history.redo.push(snapshot());
  restore(history.undo.pop());
  changed({ all: true });
}
function redo() {
  if (!history.redo.length) return;
  history.undo.push(snapshot());
  restore(history.redo.pop());
  changed({ all: true });
}
function updateHistoryButtons() {
  $('undoButton').disabled = history.undo.length === 0;
  $('redoButton').disabled = history.redo.length === 0;
}

// ---------------------------------------------------------------- Speichern im Browser

let saveTimer = 0;
function scheduleAutosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ file: state.fileName, project: projectToJson(state.project) }));
    } catch { /* privates Fenster oder voll: dann nur Datei */ }
  }, 300);
}
function loadAutosave() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return migrateOldStore();
    const stored = JSON.parse(raw);
    state.project = projectFromJson(stored.project).project;
    state.fileName = typeof stored.file === 'string' ? stored.file : '';
    return true;
  } catch {
    return false;
  }
}

/** Browser-Speicher älterer Fassungen (früheres Format) einmal ins neue Format übernehmen, danach löschen */
function migrateOldStore() {
  const raw = localStorage.getItem(OLD_STORE_KEY);
  if (raw === null) return false;
  let loaded = null;
  let file = '';
  try {
    const stored = JSON.parse(raw);
    loaded = projectFromOldStore(stored.project);
    if (typeof stored.file === 'string') file = stored.file;
  } catch { /* unlesbar: nichts zu übernehmen */ }
  if (!loaded) {
    localStorage.removeItem(OLD_STORE_KEY);
    return false;
  }
  state.project = loaded.project;
  // gespeichert wird künftig als .json
  state.fileName = file.replace(/\.mwjson$/i, '.json');
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ file: state.fileName, project: projectToJson(state.project) }));
    localStorage.removeItem(OLD_STORE_KEY);
  } catch { /* Speicher voll: beim nächsten Start nochmals */ }
  return true;
}

// ---------------------------------------------------------------- Berechnung im Worker

const calc = { worker: null, busy: false, timer: 0, tick: 0, seq: 0, current: null };

function scheduleCalc(delay = 250) {
  clearTimeout(calc.timer);
  calc.timer = setTimeout(startCalc, delay);
  renderStatus();
}

/** Laufende Rechnung abbrechen (R-P4-INT-002): der Worker rechnet synchron und lässt sich nur beenden */
function stopCalc() {
  clearTimeout(calc.timer);
  clearInterval(calc.tick);
  if (calc.busy && calc.worker) {
    calc.worker.terminate();
    calc.worker = null;
  }
  calc.busy = false;
  calc.current = null;
}

function ensureWorker() {
  if (calc.worker) return calc.worker;
  const worker = new Worker(new URL(WORKER_URL, import.meta.url), { type: 'module' });
  worker.onmessage = (event) => onCalcDone(event.data);
  worker.onerror = (event) => {
    event.preventDefault?.();
    const cur = calc.current;
    stopCalc();
    if (calc.worker) { calc.worker.terminate(); calc.worker = null; }
    if (cur) {
      state.result = { sig: cur.sig, ws: cur.ws, error: event.message || t('Rechenkern konnte nicht geladen werden.') };
      renderResults();
    }
  };
  calc.worker = worker;
  return worker;
}

function startCalc() {
  clearTimeout(calc.timer);
  if (state.dragging) return;
  const sig = projectSig();
  if (state.result && state.result.sig === sig && !calc.busy) { renderStatus(); return; }
  if (calc.busy && calc.current && calc.current.sig === sig) return;
  if (calc.busy) stopCalc();
  const ws = wallSig();
  const needFree = !(state.lastValid && state.lastValid.sig === ws) && !(state.freePlan && state.freePlan.sig === ws);
  const id = ++calc.seq;
  calc.current = { id, sig, ws, started: performance.now() };
  calc.busy = true;
  try {
    ensureWorker().postMessage({ id, data: buildRequestData(state.project, id), freePlan: needFree });
  } catch (error) {
    calc.busy = false;
    calc.current = null;
    state.result = { sig, ws, error: String(error && error.message ? error.message : error) };
    renderResults();
    return;
  }
  clearInterval(calc.tick);
  calc.tick = setInterval(() => {
    if (calc.current && performance.now() - calc.current.started > HARD_LIMIT_MS) {
      const cur = calc.current;
      stopCalc();
      state.result = { sig: cur.sig, ws: cur.ws, error: t('Die Berechnung hat die Frist überschritten und wurde beendet.') };
      renderResults();
      return;
    }
    renderStatus();
  }, 400);
  renderStatus();
}

function onCalcDone(msg) {
  const cur = calc.current;
  if (!cur || msg.id !== cur.id) return;
  calc.busy = false;
  calc.current = null;
  clearInterval(calc.tick);
  if (msg.error) {
    state.result = { sig: cur.sig, ws: cur.ws, error: msg.error, ms: msg.ms };
  } else {
    const req = requiredRows(msg.result);
    state.result = { sig: cur.sig, ws: cur.ws, result: msg.result, req, plan: msg.plan, ms: msg.ms, cancelled: msg.cancelled || req.cancelled };
    if (req.valid && msg.plan) state.lastValid = { sig: cur.ws, plan: msg.plan };
    if ('freePlan' in msg) state.freePlan = { sig: cur.ws, plan: msg.freePlan };
  }
  renderResults();
}

// ---------------------------------------------------------------- Änderungen

/** Nach einer Änderung am Projekt: zeichnen, speichern, rechnen */
function changed({ all = false, table = false, settings = false, materials = false, calcDelay = 0 } = {}) {
  if (all || table) renderGeometry();
  if (all || settings) renderSettings();
  if (all || materials) renderMaterials();
  if (all) renderProject();
  updateHistoryButtons();
  renderPlan();
  renderStatus();
  scheduleAutosave();
  scheduleCalc(calcDelay);
}

function setProject(project, { fileName = '', message = '' } = {}) {
  stopCalc();
  state.project = project;
  state.fileName = fileName;
  state.selected = null;
  changed({ all: true });
  if (message) toast(message, 6000);
}

// ---------------------------------------------------------------- Anzeige: Projekt, Geometrie

function renderProject() {
  $('titleInput').value = state.project.title || '';
  const name = $('fileName');
  name.hidden = !state.fileName;
  name.textContent = state.fileName;
  name.title = state.fileName;
}

const NUMBER_RE = /^\s*[+-]?(\d+([.,]\d*)?|[.,]\d+)\s*$/;
const GEO_FIELDS = ['x', 'y', 'width', 'height'];

function materialChoices(kind) {
  const s = state.project.settings;
  const opening = isOpeningKind(kind);
  return state.project.materials.filter((m) => m.active && (opening ? isLintel(m) : isStone(m)) && materialAllowedByWallThickness(s, m.widthMm)).map((m) => m.name);
}

function renderGeometry() {
  const rows = state.project.geometry;
  const head = `<thead><tr><th class="num">#</th><th>${escapeHtml(t('Art'))}</th><th>${escapeHtml(t('Material'))}</th><th>x</th><th>y</th><th>${escapeHtml(t('Breite'))}</th><th>${escapeHtml(t('Höhe'))}</th><th></th></tr></thead>`;
  const body = rows.map((row, i) => {
    const opening = isOpeningKind(row.kind);
    const choices = materialChoices(row.kind);
    const current = String(row.material ?? '').trim();
    const list = ['Auto', ...choices];
    if (current && !list.some((c) => c.toLowerCase() === current.toLowerCase())) list.push(current);
    const options = list.map((name) => `<option value="${escapeHtml(name)}"${name.toLowerCase() === (current || 'auto').toLowerCase() ? ' selected' : ''}>${escapeHtml(name === 'Auto' ? t('Auto') : name)}</option>`).join('');
    const kindOptions = [['Wand', t('Wand')], ['Öffnung', t('Öffnung')]].map(([v, l]) => `<option value="${v}"${(v === 'Wand' ? isWallKind(row.kind) : opening) ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('');
    const cells = GEO_FIELDS.map((f) => `<td><input type="text" inputmode="decimal" data-f="${f}" value="${escapeHtml(row[f])}" aria-label="${escapeHtml(tr`Zeile ${i + 1}: ${f === 'x' ? 'x' : f === 'y' ? 'y' : f === 'width' ? t('Breite') : t('Höhe')} in m`)}"${NUMBER_RE.test(row[f]) ? '' : ' class="invalid"'}></td>`).join('');
    return `<tr data-row="${i}" class="${opening ? 'opening-row' : 'wall-row'}${state.selected === i ? ' selected' : ''}"><td class="label">${i + 1}</td>`
      + `<td class="kind"><select data-f="kind" aria-label="${escapeHtml(tr`Zeile ${i + 1}: Art`)}">${kindOptions}</select></td>`
      + `<td class="mat"><select data-f="material" aria-label="${escapeHtml(tr`Zeile ${i + 1}: Material`)}">${options}</select></td>`
      + `${cells}<td class="tools"><button type="button" class="icon" data-del title="${escapeHtml(t('Zeile löschen'))}" aria-label="${escapeHtml(tr`Zeile ${i + 1} löschen`)}">✕</button></td></tr>`;
  }).join('');
  $('geoTable').innerHTML = head + `<tbody>${body}</tbody>`;
  renderGeoIssues();
}

function geometryIssues(project) {
  const out = [];
  const walls = project.geometry.filter((r) => isWallKind(r.kind) && positiveNumber(r.width, 0) > 0 && positiveNumber(r.height, 0) > 0);
  if (!walls.length) out.push(t('Keine Wand: mindestens eine Zeile «Wand» mit Breite und Höhe eintragen.'));
  project.geometry.forEach((row, i) => {
    const bad = GEO_FIELDS.find((f) => !NUMBER_RE.test(row[f]));
    if (bad) out.push(tr`Zeile ${i + 1}: «${row[bad]}» ist keine Zahl.`);
    else if (positiveNumber(row.width, 0) <= 0 || positiveNumber(row.height, 0) <= 0) out.push(tr`Zeile ${i + 1}: Breite und Höhe müssen grösser als 0 sein.`);
    else if (isOpeningKind(row.kind) && wallRowForOpening(project.geometry, numberOrFallback(row.x, 0), numberOrFallback(row.y, 0), positiveNumber(row.width, 0), positiveNumber(row.height, 0)) < 0) out.push(tr`Zeile ${i + 1}: Die Öffnung liegt in keiner Wand.`);
  });
  return out;
}

function renderGeoIssues() {
  $('geoIssues').innerHTML = geometryIssues(state.project).map((text) => `<li>${escapeHtml(text)}</li>`).join('');
}

function selectRow(row) {
  state.selected = row;
  for (const tr of $('geoTable').querySelectorAll('tr[data-row]')) tr.classList.toggle('selected', Number(tr.dataset.row) === row);
  renderPlan();
}

function initGeometry() {
  const table = $('geoTable');
  table.addEventListener('focusin', (event) => {
    if (event.target.matches('input[data-f]')) history.pending = snapshot();
    const tr = event.target.closest('tr[data-row]');
    if (tr && isOpeningKind(state.project.geometry[Number(tr.dataset.row)]?.kind)) selectRow(Number(tr.dataset.row));
  });
  table.addEventListener('input', (event) => {
    const input = event.target.closest('input[data-f]');
    if (!input) return;
    const row = state.project.geometry[Number(input.closest('tr').dataset.row)];
    row[input.dataset.f] = input.value;
    input.classList.toggle('invalid', !NUMBER_RE.test(input.value));
    renderGeoIssues();
    renderPlan();
    renderStatus();
    scheduleAutosave();
    scheduleCalc(700);
  });
  table.addEventListener('change', (event) => {
    const field = event.target.closest('[data-f]');
    if (!field) return;
    const i = Number(field.closest('tr').dataset.row);
    const row = state.project.geometry[i];
    if (field.tagName === 'INPUT') {
      if (history.pending && history.pending !== snapshot()) remember(history.pending);
      history.pending = snapshot();
      scheduleCalc(0);
      return;
    }
    remember();
    row[field.dataset.f] = field.value;
    if (field.dataset.f === 'kind') {
      row.material = 'Auto';
      if (!isOpeningKind(row.kind) && state.selected === i) state.selected = null;
    }
    changed({ table: true });
  });
  table.addEventListener('click', (event) => {
    const del = event.target.closest('button[data-del]');
    if (del) {
      const i = Number(del.closest('tr').dataset.row);
      remember();
      state.project.geometry.splice(i, 1);
      if (state.selected === i) state.selected = null;
      else if (state.selected > i) state.selected -= 1;
      changed({ table: true });
      return;
    }
    const tr = event.target.closest('tr[data-row]');
    if (tr && isOpeningKind(state.project.geometry[Number(tr.dataset.row)]?.kind)) selectRow(Number(tr.dataset.row));
  });
  $('addWallButton').addEventListener('click', addWall);
  $('addOpeningButton').addEventListener('click', addOpening);
}

const geo = (row) => ({ x: numberOrFallback(row.x, 0), y: numberOrFallback(row.y, 0), w: positiveNumber(row.width, 0), h: positiveNumber(row.height, 0) });

function addWall() {
  remember();
  const walls = state.project.geometry.filter((r) => isWallKind(r.kind)).map(geo).filter((g) => g.w > 0 && g.h > 0);
  const last = walls.length ? walls.reduce((a, b) => (b.x + b.w > a.x + a.w ? b : a)) : null;
  const wall = last
    ? { kind: 'Wand', material: 'Auto', x: (last.x + last.w).toFixed(2), y: last.y.toFixed(2), width: '2.00', height: last.h.toFixed(2) }
    : { kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '4.00', height: '2.50' };
  // Wände vor die Öffnungen (wie die Desktop-App die Zeilen anlegt: Wände oben)
  const firstOpening = state.project.geometry.findIndex((r) => isOpeningKind(r.kind));
  if (firstOpening >= 0) {
    state.project.geometry.splice(firstOpening, 0, wall);
    if (state.selected !== null && state.selected >= firstOpening) state.selected += 1;
  } else state.project.geometry.push(wall);
  changed({ table: true });
}

function addOpening() {
  const project = state.project;
  let wallRow = -1;
  if (state.selected !== null && project.geometry[state.selected]) {
    const g = geo(project.geometry[state.selected]);
    wallRow = wallRowForOpening(project.geometry, g.x, g.y, g.w, g.h);
  }
  if (wallRow < 0) wallRow = project.geometry.findIndex((r) => isWallKind(r.kind) && positiveNumber(r.width, 0) > 0 && positiveNumber(r.height, 0) > 0);
  if (wallRow < 0) { toast(t('Zuerst eine Wand mit Breite und Höhe eintragen.')); return; }
  remember();
  const wall = geo(project.geometry[wallRow]);
  const o = { w: Math.min(1.0, Math.max(0.1, wall.w - 0.5)), h: Math.min(1.2, Math.max(0.1, wall.h * 0.5)) };
  o.x = wall.x + (wall.w - o.w) / 2;
  o.y = Math.min(wall.y + 0.9, wall.y + wall.h - o.h - 0.3);
  if (o.y < wall.y) o.y = wall.y;
  const plan = snapPlan();
  if (plan) snapOpeningToPlanEdges(buildWall(plan, project, wallRow), project, 'Auto', 'all', o);
  clampToWall(project, o);
  project.geometry.push({ kind: 'Öffnung', material: 'Auto', x: cellText(o.x), y: cellText(o.y), width: cellText(o.w), height: cellText(o.h) });
  state.selected = project.geometry.length - 1;
  changed({ table: true });
}

// ---------------------------------------------------------------- Einstellungen und Fugen

const FINE_LABELS = {
  normalJointMinMm: 'Normalfuge min',
  normalJointTargetMm: 'Normalfuge Soll',
  normalJointMaxMm: 'Normalfuge max',
  boundaryJointLeftMaxMm: 'Randfuge links max',
  boundaryJointRightMaxMm: 'Randfuge rechts max',
  boundaryJointBottomMaxMm: 'Randfuge unten max',
  boundaryJointTopMaxMm: 'Randfuge oben max',
  topFillJointMinMm: 'Deckenfuge min',
  topFillJointTargetMm: 'Deckenfuge Soll',
  topFillJointMaxMm: 'Deckenfuge max',
  lintelJointMaxMm: 'Sturzfuge max',
};
const mmText = (v) => String(Math.round(v * 10) / 10);

function renderSettings() {
  const s = state.project.settings;
  $('profileSelect').value = PROFILE_NAMES.includes(s.profile) ? s.profile : PROFILE_NAMES[0];
  $('thicknessSelect').value = String(WALL_THICKNESS_MM.includes(Number(s.wallThicknessMm)) ? Number(s.wallThicknessMm) : 0);
  $('strictCheck').checked = !!s.wallThicknessStrict;
  $('halfCheck').checked = !!s.firstCourseHalf;
  $('halfSideSelect').value = s.firstCourseHalfSide === 'rechts' ? 'rechts' : 'links';
  $('halfSideSelect').disabled = !s.firstCourseHalf;
  $('perfectCheck').checked = !!s.perfectBond;
  $('compBottomCheck').checked = !!s.compensationBottom;
  $('boundLeftCheck').checked = !!s.boundaryLeft;
  $('boundRightCheck').checked = !!s.boundaryRight;
  $('boundBottomCheck').checked = !!s.boundaryBottom;
  $('topFillCheck').checked = !!s.topFill;
  const fine = effectiveFine(s);
  for (const key of FINE_KEYS) {
    const input = $('fineGrid').querySelector(`input[data-k="${key}"]`);
    if (input && document.activeElement !== input) input.value = mmText(fine[key]);
    if (input) input.classList.remove('invalid');
  }
  $('fineIssues').innerHTML = '';
  renderFineSummary();
}

function renderFineSummary() {
  const j = joints(state.project.settings);
  let text = `${mmText(j.normalMin)}/${mmText(j.normalTarget)}/${mmText(j.normalMax)} mm`;
  if (j.lintel !== 30) text += ` · ${t('Sturz')} ${mmText(j.lintel)}`;
  $('fineSummary').textContent = text;
}

function initSettings() {
  $('profileSelect').innerHTML = PROFILE_NAMES.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(t(n))}</option>`).join('');
  $('thicknessSelect').innerHTML = WALL_THICKNESS_MM.map((mm, i) => `<option value="${mm}">${escapeHtml(i === 0 ? t('Auto') : WALL_THICKNESS_TEXT[i])}</option>`).join('');
  $('fineGrid').innerHTML = FINE_KEYS.map((key) => `<label>${escapeHtml(t(FINE_LABELS[key]))}<input type="text" inputmode="decimal" data-k="${key}"></label>`).join('');
  const s = () => state.project.settings;
  const bind = (id, apply, extra = {}) => $(id).addEventListener('change', (event) => {
    remember();
    apply(event.target);
    changed({ settings: true, ...extra });
  });
  bind('profileSelect', (el) => { s().profile = el.value; });
  bind('thicknessSelect', (el) => {
    s().wallThicknessMm = Number(el.value);
    // Window1.ApplyWallThicknessMaterialSelection: die Wahl setzt die Häkchen nach Breite
    applyWallThicknessSelection(s(), state.project.materials);
  }, { materials: true, table: true });
  bind('strictCheck', (el) => { s().wallThicknessStrict = el.checked; }, { materials: true, table: true });
  bind('halfCheck', (el) => { s().firstCourseHalf = el.checked; });
  bind('halfSideSelect', (el) => { s().firstCourseHalfSide = el.value; });
  bind('perfectCheck', (el) => { s().perfectBond = el.checked; });
  bind('compBottomCheck', (el) => { s().compensationBottom = el.checked; });
  bind('boundLeftCheck', (el) => { s().boundaryLeft = el.checked; });
  bind('boundRightCheck', (el) => { s().boundaryRight = el.checked; });
  bind('boundBottomCheck', (el) => { s().boundaryBottom = el.checked; });
  bind('topFillCheck', (el) => { s().topFill = el.checked; });

  $('fineGrid').addEventListener('change', () => {
    const values = {};
    for (const input of $('fineGrid').querySelectorAll('input[data-k]')) values[input.dataset.k] = Number(String(input.value).replace(',', '.').trim());
    const errors = validateFine(values);
    for (const input of $('fineGrid').querySelectorAll('input[data-k]')) input.classList.toggle('invalid', errors.some((e) => e.key === input.dataset.k));
    if (errors.length) {
      $('fineIssues').innerHTML = errors.map((e) => `<li>${escapeHtml(t(FINE_LABELS[e.key]))}: ${escapeHtml(t(e.text))}</li>`).join('');
      return;
    }
    remember();
    s().fine = values;
    changed({ settings: true });
  });
  $('fineResetButton').addEventListener('click', () => {
    remember();
    s().fine = defaultSettings().fine;
    changed({ settings: true });
  });
}

// ---------------------------------------------------------------- Material

function materialMatches(row, query) {
  if (!query) return true;
  const hay = `${row.name} ${row.group} ${dimensionText(row)}`.toLowerCase().replace(/\s+/g, ' ');
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((part) => hay.includes(part));
}

function renderMaterials() {
  const s = state.project.settings;
  const query = $('materialSearch').value.trim();
  const rows = state.project.materials;
  const active = rows.filter((m) => m.active).length;
  const usable = rows.filter((m) => m.active && materialAllowedByWallThickness(s, m.widthMm)).length;
  $('materialSummary').textContent = usable === active ? tr`${active} von ${rows.length} aktiv` : tr`${usable} von ${rows.length} nutzbar`;
  const html = [];
  for (const group of groupsOf(rows)) {
    const list = group.rows.filter((m) => materialMatches(m, query));
    if (!list.length) continue;
    const on = group.rows.filter((m) => m.active).length;
    const open = query !== '' || state.openGroups.has(group.name);
    html.push(`<details class="mat-group" data-group="${escapeHtml(group.name)}"${open ? ' open' : ''}><summary>`
      + `<input type="checkbox" class="group-check" aria-label="${escapeHtml(tr`Ganze Gruppe ${t(group.name)}`)}"${on === group.rows.length ? ' checked' : ''} data-mixed="${on > 0 && on < group.rows.length ? '1' : ''}">`
      + `<span class="mat-group-name">${escapeHtml(t(group.name))}</span><span class="mat-count">${on}/${group.rows.length}</span></summary><ul>`);
    for (const m of list) {
      const allowed = materialAllowedByWallThickness(s, m.widthMm);
      html.push(`<li class="${allowed ? '' : 'off-width'}"><label><input type="checkbox" data-id="${escapeHtml(m.id)}"${m.active ? ' checked' : ''}>`
        + `<span class="mat-name">${escapeHtml(m.name)}</span><span class="mat-dim">${escapeHtml(dimensionText(m))}${allowed ? '' : ` · ${escapeHtml(t('andere Breite'))}`}</span></label></li>`);
    }
    html.push('</ul></details>');
  }
  $('materialGroups').innerHTML = html.join('') || `<p class="help">${escapeHtml(t('Kein Material passt zur Suche.'))}</p>`;
  for (const box of $('materialGroups').querySelectorAll('.group-check')) box.indeterminate = box.dataset.mixed === '1';
}

function initMaterials() {
  $('materialSearch').addEventListener('input', renderMaterials);
  const host = $('materialGroups');
  host.addEventListener('toggle', (event) => {
    const d = event.target.closest('details.mat-group');
    if (!d || $('materialSearch').value.trim()) return;
    if (d.open) state.openGroups.add(d.dataset.group); else state.openGroups.delete(d.dataset.group);
  }, true);
  host.addEventListener('click', (event) => {
    // Häkchen der Gruppe im <summary>: nicht auf- oder zuklappen
    if (event.target.matches('.group-check')) event.stopPropagation();
  });
  host.addEventListener('change', (event) => {
    const box = event.target;
    if (box.matches('.group-check')) {
      const name = box.closest('details').dataset.group;
      remember();
      for (const m of state.project.materials) if (m.group === name) m.active = box.checked;
      changed({ materials: true, table: true });
      return;
    }
    if (box.matches('input[data-id]')) {
      const m = state.project.materials.find((r) => r.id === box.dataset.id);
      if (!m) return;
      remember();
      m.active = box.checked;
      changed({ materials: true, table: true });
    }
  });
}

// ---------------------------------------------------------------- Wandbild

let planView = null;

function planState() {
  const r = state.result;
  const current = !!r && r.sig === projectSig();
  const valid = !!(r && r.req && r.req.valid && r.plan);
  return { project: state.project, plan: valid ? r.plan : null, valid, stale: valid && !current, selected: state.selected };
}

function renderPlan() {
  if (!planView || state.dragging) return;
  planView.render(planState());
  // Legende: Stein und Halbstein in der Farbe, in der sie gezeichnet sind (Backstein rot)
  $('planLegend').classList.toggle('brick', !!planView.host.querySelector('.piece.brick'));
}

function writeOpening(row, o) {
  const cell = state.project.geometry[row];
  const next = { x: cellText(o.x), y: cellText(o.y), width: cellText(o.w), height: cellText(o.h) };
  if (next.x === cell.x && next.y === cell.y && next.width === cell.width && next.height === cell.height) return false;
  remember();
  Object.assign(cell, next);
  return true;
}

function endDrag() {
  state.dragging = false;
}

function initPlan() {
  planView = new PlanView($('planFigure'), {
    prepareDrag: (row) => {
      const plan = snapPlan();
      const prep = prepareDrag(plan, state.project, row);
      if (prep) prep.plan = plan;
      return prep;
    },
    onDragStart: (row) => {
      stopCalc(); // R-P4-INT-002
      state.dragging = true;
      state.selected = row;
      for (const tr of $('geoTable').querySelectorAll('tr[data-row]')) tr.classList.toggle('selected', Number(tr.dataset.row) === row);
      renderStatus();
    },
    preview: (prep, mode, dx, dy) => previewDrag(prep, mode, dx, dy),
    onCommit: (row, mode, prep, g) => {
      endDrag();
      const o = commitDrag(prep.plan, state.project, prep, mode, g);
      writeOpening(row, o);
      changed({ table: true });
    },
    onCancel: () => {
      endDrag();
      renderPlan();
      scheduleCalc(0);
    },
    onSelect: (row) => {
      if (state.dragging) { endDrag(); scheduleCalc(0); }
      selectRow(row);
      renderStatus();
    },
    onNudge: nudge,
    onDelete: (row) => {
      if (row === null || !isOpeningKind(state.project.geometry[row]?.kind)) return;
      remember();
      state.project.geometry.splice(row, 1);
      state.selected = null;
      changed({ table: true });
    },
  });
  $('planLegend').innerHTML = [
    ['full', 'Stein'], ['half', 'Halbstein'], ['cut', 'Zuschnitt'], ['comp', 'Ausgleich'], ['lintel', 'Sturz'], ['opening', 'Öffnung'],
  ].map(([cls, label]) => `<span class="legend-item"><span class="swatch ${cls}"></span>${escapeHtml(t(label))}</span>`).join('')
    + `<span class="legend-hint">${escapeHtml(t('Öffnung ziehen: Kanten rasten an Steinkanten ein, gerechnet wird beim Loslassen. Pfeiltasten: nächste Kante, mit Umschalt 1 cm.'))}</span>`;
}

/** Pfeiltasten: gewählte Öffnung zur nächsten Einrast-Lage (mit Umschalt: 1 cm ohne Einrasten) */
function nudge(row, sx, sy, fine) {
  const plan = fine ? null : snapPlan();
  const prep = prepareDrag(plan, state.project, row);
  if (!prep) return;
  let g = null;
  if (fine) {
    g = previewDrag({ ...prep, jsWall: null }, 'move', sx * 0.01, sy * 0.01).g;
  } else {
    const limit = Math.max(prep.clampWall.w, prep.clampWall.h) + 0.01;
    for (let d = 0.005; d <= limit; d += 0.005) {
      const p = previewDrag(prep, 'move', sx * d, sy * d).g;
      if ((sx && Math.abs(p.x - prep.start.x) > 0.0005) || (sy && Math.abs(p.y - prep.start.y) > 0.0005)) { g = p; break; }
    }
  }
  if (!g) return;
  stopCalc();
  const o = commitDrag(plan, state.project, prep, 'move', g);
  if (writeOpening(row, o)) changed({ table: true });
}

// ---------------------------------------------------------------- Ergebnisse

const fmt = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '–');

function renderStatus() {
  const el = $('calcStatus');
  const r = state.result;
  const current = r && r.sig === projectSig();
  let cls = '', text = '';
  if (state.dragging) { cls = 'busy'; text = t('Ziehen – gerechnet wird beim Loslassen'); }
  else if (calc.busy && calc.current) {
    cls = 'busy';
    const s = (performance.now() - calc.current.started) / 1000;
    text = s < 0.8 ? t('rechnet …') : tr`rechnet … ${s.toFixed(1)} s`;
  } else if (!current) { cls = 'busy'; text = t('Änderung – rechnet gleich'); }
  else if (r.error) { cls = 'bad'; text = t('Rechenfehler'); }
  else if (r.cancelled) { cls = 'bad'; text = t('abgebrochen nach 30 s'); }
  else if (r.req.valid) { cls = 'ok'; text = tr`gültiger Plan · ${(r.ms / 1000).toFixed(2)} s`; }
  else { cls = 'bad'; text = t('kein gültiger Plan'); }
  el.className = `calc-status ${cls}`;
  el.textContent = text;
  document.documentElement.classList.toggle('calc-busy', cls === 'busy');
}

function typeText(type) {
  const clean = String(type ?? '').trim();
  return t(clean);
}

function renderResults() {
  const r = state.result;
  const current = r && r.sig === projectSig();
  renderStatus();
  renderPlan();
  // Hinweise und Gründe
  const notice = $('planNotice');
  const parts = [];
  if (r && current && r.error) {
    parts.push(`<div class="no-plan"><strong>${escapeHtml(t('Kein gültiger Plan'))}</strong><p>${escapeHtml(t('Die Berechnung ist mit einem Fehler abgebrochen:'))} <code>${escapeHtml(r.error)}</code></p></div>`);
  } else if (r && current && r.req && !r.req.valid) {
    const reasons = r.req.problems.map((p) => `<li><b>${escapeHtml(typeText(p.type))}</b>${p.name ? ` ${escapeHtml(p.name)}` : ''}${p.info ? `: ${escapeHtml(p.info)}` : ''}</li>`);
    if (r.cancelled) reasons.unshift(`<li>${escapeHtml(t('Die Berechnung wurde nach 30 s abgebrochen. Wand oder Öffnungen ändern, ein anderes Berechnungsprofil wählen oder weniger Material zulassen.'))}</li>`);
    parts.push(`<div class="no-plan"><strong>${escapeHtml(t('Kein gültiger Plan'))}</strong><p>${escapeHtml(t('Die Wand lässt sich mit diesen Eingaben nicht regelkonform mauern. Darum zeigt die App keinen Teilplan und keine Bedarfsliste. Gründe:'))}</p><ul>${reasons.join('')}</ul>`
      + `<p class="help">${escapeHtml(t('Tipp: Öffnung im Wandbild ziehen – Kanten rasten an Steinkanten und gültigen Sturzlagen ein.'))}</p></div>`);
  }
  if (r && current && r.req && r.req.warnings.length) {
    parts.push(`<div class="calc-hints"><strong>${escapeHtml(t('Hinweise zur Berechnung'))}</strong><ul>${r.req.warnings.map((w) => `<li>${w.name ? `${escapeHtml(w.name)}: ` : ''}${escapeHtml(w.info)}</li>`).join('')}</ul></div>`);
  }
  notice.innerHTML = parts.join('');
  notice.hidden = parts.length === 0;
  renderFigures();
  renderList();
}

function renderFigures() {
  const r = state.result;
  const box = $('keyFigures');
  const valid = r && r.req && r.req.valid;
  const s = state.project.settings;
  const j = joints(s);
  const thickness = Number(s.wallThicknessMm) > 0 ? WALL_THICKNESS_TEXT[WALL_THICKNESS_MM.indexOf(Number(s.wallThicknessMm))] : t('Auto');
  const settingsLine = `<p class="settings-line">${escapeHtml(tr`Berechnung ${t(s.profile)} · Wandstärke ${thickness} · Fugen ${mmText(j.normalMin)}/${mmText(j.normalTarget)}/${mmText(j.normalMax)} mm`)}${s.topFill ? ` · ${escapeHtml(t('Deckenfuge'))}` : ''}${s.firstCourseHalf ? ` · ${escapeHtml(tr`1. Schicht Halbstein ${t(s.firstCourseHalfSide)}`)}` : ''}</p>`;
  if (!valid) {
    box.innerHTML = `<div class="figures empty">${escapeHtml(t('Kennzahlen erscheinen mit einem gültigen Plan.'))}</div>${settingsLine}`;
    box.classList.remove('stale');
    return;
  }
  const res = r.result;
  const bags = Math.ceil(res.MortarLiters / 15.5);
  const mass = res.TotalMassKg >= 1000 ? `${fmt(res.TotalMassKg / 1000, 2)} t` : `${fmt(res.TotalMassKg, 0)} kg`;
  const tiles = [
    [t('Steine'), `${fmt(res.StoneCount)}`, t('Stk.')],
    [t('Stürze'), `${fmt(res.LintelCount)}`, t('Stk.')],
    [t('Mörtel'), `${fmt(res.MortarLiters, 0)} l`, res.MortarLiters > 0 ? tr`≈ ${bags} Sack à 25 kg` : ''],
    [t('Mauerfläche netto'), `${fmt(res.NetAreaM2, 2)} m²`, ''],
    [t('Gewicht'), mass, t('Steine und Stürze')],
  ];
  box.innerHTML = `<div class="figures">${tiles.map(([label, value, sub]) => `<div class="figure-tile"><span class="fig-label">${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong>${sub ? `<span class="fig-sub">${escapeHtml(sub)}</span>` : ''}</div>`).join('')}</div>${settingsLine}`;
  box.classList.toggle('stale', r.sig !== projectSig());
}

function renderList() {
  const r = state.result;
  const table = $('reqTable');
  const valid = r && r.req && r.req.valid;
  const head = `<thead><tr><th>${escapeHtml(t('Material'))}</th><th>${escapeHtml(t('Art'))}</th><th class="num">${escapeHtml(t('Anzahl'))}</th><th class="num">${escapeHtml(t('Länge cm'))}</th><th class="num">${escapeHtml(t('Höhe cm'))}</th><th>${escapeHtml(t('Säcke'))}</th><th>${escapeHtml(t('Hinweis'))}</th></tr></thead>`;
  if (!valid) {
    table.innerHTML = `${head}<tbody><tr><td colspan="7" class="empty">${escapeHtml(r && r.sig === projectSig() ? t('Ohne gültigen Plan keine Bedarfsliste.') : t('Wird berechnet …'))}</td></tr></tbody>`;
    $('listSummary').textContent = '';
    $('listFoot').textContent = '';
    table.classList.remove('stale');
    return;
  }
  const rows = r.req.rows.map((row) => {
    const bags = row.bags > 0 ? `950: ${row.bags} ${t('Sack')} / 920: ${row.bags} ${t('Sack')}` : '';
    const cls = row.error ? ' class="error"' : row.warning ? ' class="warning"' : '';
    return `<tr${cls}><td>${escapeHtml(row.name)}</td><td>${escapeHtml(typeText(row.art))}</td><td class="num">${escapeHtml(row.qty)}</td><td class="num">${escapeHtml(row.length)}</td><td class="num">${escapeHtml(row.height)}</td><td class="bags">${escapeHtml(bags)}</td><td class="info">${escapeHtml(row.info)}</td></tr>`;
  });
  table.innerHTML = `${head}<tbody>${rows.join('')}</tbody>`;
  table.classList.toggle('stale', r.sig !== projectSig());
  $('listSummary').textContent = tr`${r.req.rows.length} Positionen`;
  $('listFoot').textContent = t('Säcke: Webermur 950 bzw. 920 à 25 kg ergeben je ca. 15.5 l Frischmörtel. Länge und Höhe der Zuschnitte in cm.')
    + (isEnglish() ? ` ${t('Hinweise der Berechnung stehen auf Deutsch.')}` : '');
}

// ---------------------------------------------------------------- Dateien, Drucken

function fileBaseName() {
  const title = String(state.project.title || '').trim();
  if (state.fileName) return state.fileName.replace(/\.json$/i, '');
  if (!title) return 'Mauerwerker-Projekt';
  return title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Mauerwerker-Projekt';
}

function saveFile() {
  const name = `${fileBaseName()}.json`;
  const blob = new Blob([projectToJson(state.project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  state.fileName = name;
  renderProject();
  scheduleAutosave();
  toast(tr`Gespeichert als ${name}.`);
}

/** Nur Projektdateien von Mauerwerker Web (.json); .mwjson lehnt projectFromJson mit einer Meldung ab */
async function openFile(file) {
  if (!file) return;
  try {
    const loaded = projectFromJson(await file.text(), file.name);
    remember();
    const opened = tr`Projekt ${file.name} geöffnet.`;
    const message = loaded.fineReset ? `${opened} ${t('Die Fugenwerte der Datei waren ungültig, es gelten die Standardwerte.')}` : opened;
    setProject(loaded.project, { fileName: file.name, message });
  } catch (error) {
    toast(`${t('Projekt konnte nicht geöffnet werden:')} ${t(error.message || String(error))}`, 8000);
  }
}

function printable() {
  const r = state.result;
  return !!(r && r.req && r.req.valid && r.sig === projectSig() && !calc.busy);
}

function preparePrint() {
  $('printTitle').textContent = state.project.title || t('Mauerwerk');
  $('printDate').textContent = new Date().toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  document.documentElement.classList.toggle('print-blocked', !printable());
}

function printPlan() {
  if (!printable()) {
    const r = state.result;
    if (calc.busy || !r || r.sig !== projectSig()) toast(t('Die Berechnung läuft noch – gleich nochmals drucken.'));
    else toast(t('Kein gültiger Plan: Ausdruck und PDF gibt es erst mit einem gültigen Plan.'), 6000);
    return;
  }
  preparePrint();
  window.print();
}

// ---------------------------------------------------------------- Kopfzeile, Farbschema, Meldungen

let toastTimer = 0;
function toast(message, ms = 3600) {
  const box = $('toast');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, ms);
}

const THEMES = ['auto', 'light', 'dark'];
function readTheme() {
  try { const v = localStorage.getItem(THEME_KEY); return THEMES.includes(v) ? v : 'auto'; } catch { return 'auto'; }
}
function applyTheme(choice) {
  const dark = choice === 'dark' || (choice === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  $('themeButton').textContent = choice === 'light' ? `☀ ${t('Hell')}` : choice === 'dark' ? `☾ ${t('Dunkel')}` : `◐ ${t('Auto')}`;
}

function initHeader() {
  const select = $('exampleSelect');
  select.innerHTML = `<option value="">${escapeHtml(t('Beispiel wählen …'))}</option>`
    + EXAMPLES.map((e) => `<option value="${e.key}">${escapeHtml(t(e.title))}</option>`).join('');
  select.addEventListener('change', () => {
    const project = exampleProject(select.value);
    const title = select.selectedOptions[0]?.textContent || '';
    select.value = '';
    if (!project) return;
    project.title = title;
    remember();
    setProject(project, { message: tr`Beispiel geladen: ${title}. Strg+Z holt den vorherigen Stand zurück.` });
  });
  $('newButton').addEventListener('click', () => {
    remember();
    setProject(newProject(), { message: t('Neue Wand mit Standardwerten. Strg+Z holt den vorherigen Stand zurück.') });
  });
  $('undoButton').addEventListener('click', undo);
  $('redoButton').addEventListener('click', redo);
  $('openButton').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (event) => {
    openFile(event.target.files[0]);
    event.target.value = '';
  });
  $('saveButton').addEventListener('click', saveFile);
  $('printButton').addEventListener('click', printPlan);
  $('titleInput').addEventListener('focus', () => { history.pending = snapshot(); });
  $('titleInput').addEventListener('input', (event) => {
    state.project.title = event.target.value;
    scheduleAutosave();
  });
  $('titleInput').addEventListener('change', () => {
    if (history.pending && history.pending !== snapshot()) remember(history.pending);
    history.pending = snapshot();
  });
  let theme = readTheme();
  applyTheme(theme);
  $('themeButton').addEventListener('click', () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* egal */ }
    applyTheme(theme);
  });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(theme));
  // Drucken über das Menü des Browsers (Strg+P): ohne gültigen Plan nur ein Hinweis auf dem Blatt
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', () => document.documentElement.classList.remove('print-blocked'));
  // Dateien auf die Seite ziehen
  document.addEventListener('dragover', (event) => { if (event.dataTransfer?.types?.includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    event.preventDefault();
    openFile(file);
  });
  document.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    const key = event.key.toLowerCase();
    const inField = event.target.matches?.('input[type="text"], textarea');
    if (key === 's') { event.preventDefault(); saveFile(); }
    else if (key === 'o') { event.preventDefault(); $('fileInput').click(); }
    else if (key === 'p') { event.preventDefault(); printPlan(); }
    else if (!inField && key === 'z' && !event.shiftKey) { event.preventDefault(); undo(); }
    else if (!inField && (key === 'y' || (key === 'z' && event.shiftKey))) { event.preventDefault(); redo(); }
  });
}

// ---------------------------------------------------------------- Start

async function init() {
  await initI18n(async () => [await import('../shared/i18n-en.js'), await import('./i18n-en.js')]);
  initZoom($('zoomControl'));
  initLangSwitch($('langSwitch'));
  initJumpBar();
  initHeader();
  initGeometry();
  initSettings();
  initMaterials();
  initPlan();
  const restored = loadAutosave();
  if (!restored) state.project.title = '';
  changed({ all: true });
  updateHistoryButtons();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline-Nutzung ist ein Zusatz */ });
  }
  // für Tests im Browser (tests.html) und die Entwicklung
  window.mauerwerker = { state, calc, projectSig, snapPlan, startCalc, printable };
}

init();
