// BeamSmith Web – Oberfläche (Aufbau und Darstellung wie StatiCulator Web)
import { solve, internalForces, resolveModel, axisZAt, SUPPORT_TYPES, SUPPORT_TEXT, DEFAULT_BEAM, indeterminacy } from './statik.js';
import { parseFileText, looksLikeModel, staticulatorLosses, replacedEntries, supportHeight, encodeShare, decodeShare, shareSettings, fileContent, isOwnFile, isOldFileFormat } from './file-check.js';
import { renderFigure, arrowHeadPath } from './figure.js';
import { DIM_STYLE, dimSlash, dimLine } from '../shared/dimension.js';
import { renderDiagrams, renderDeflection } from '../shared/diagrams.js';
import { buildBeamLine, lineDeflectionAt, lineMarks } from './beam-line.js';
import { renderSolution, renderMessages, hasLoads, fieldMessage, mergeMessages, forceText, shownForce, shownSign } from './solution.js';
import { EXAMPLES, EXAMPLE_GROUPS, exampleById, emptyModel, deletionPlan, exampleTitleKeyOf, recentTitle } from './examples.js';
import { parseNumber, plain, escapeHtml, label, fixed, htmlName, length } from '../shared/format.js';
import { initDesign, updateDesign, renderDesignForm, sanitizeDesign, designBeamLine } from './design-ui.js';
import { enhanceSteps, resetSteps } from '../shared/step-list.js';
import { initZoom, initModeSwitch, initJumpBar, initTheme } from '../shared/ui-prefs.js';
import { initHeader } from '../shared/header.js';
import { initTermTips } from '../shared/term-tips.js';
import { fitToSpan, restoreFrom } from '../shared/span.js';
import { initPhotoImport, resetImport } from '../shared/photo-import.js';
import { PHOTO_APP, isPhotoTask, photoTaskModel } from './photo-task.js';
import { exportImage } from '../shared/export-image.js';
import { flash, flashFigure, changedItems, toast } from '../shared/flash.js';
import { initSelfCheck, updateSelfCheck, clearSelfCheck } from './self-check.js';
import { shearDerivation, momentDerivation, shearAreas, deflectionDerivation } from './cursor-derive.js';
import { initI18n, initLangSwitch, stashHistory, takeHistory, t, t_, tr, locale } from '../shared/i18n.js';
import { initWide, outsideWide, wideFigureColumn } from './wide.js';
import { initServiceWorker } from '../shared/sw-update.js';

// Sprache vor allem anderen: Englisch lädt die Wörterbücher nach (Deutsch lädt nichts zusätzlich)
await initI18n(() => Promise.all([import('../shared/i18n-en.js'), import('./i18n-en.js')]));

const STORAGE_KEY = 'beamsmith-web-model-v1';
// BeamSmith rechnet nur senkrechte Lasten
const DIRECTION_OPTIONS = {
  F: [['down', '↓'], ['up', '↑']],
  q: [['down', '↓'], ['up', '↑']],
};
// Grenzen wie in der Desktop-App (BeamModel.MaximumSupportCount / MaximumLoadCount)
const MAX_SUPPORTS = 128;
const MAX_LOADS = 512;
// Längere Träger rechnet die App, warnt aber (meist mm statt m getippt)
const MAX_PLAUSIBLE_LENGTH = 1000;
// Übliche Bereiche der Querschnittswerte und Lasten: ausserhalb rechnet BeamSmith weiter, fragt aber am Feld nach der
// Einheit (E = 210 statt 210 000 N/mm², q = 10 000 statt 10 kN/m). Grenzen weit gefasst: Blech bis Brettschichtholz-
// Träger, Holz (E ≈ 7 000) bis Stahl (210 000). Prüfrunde 12.12. (vorher still durchgerechnet, w = 6 619 mm)
const PLAUSIBLE_SECTION = { E: [1000, 500000, 'N/mm²'], I: [0.001, 1e8, 'cm⁴'], A: [0.01, 1e5, 'cm²'] };
const MAX_PLAUSIBLE_LOAD = 1e5; // kN bzw. kN/m
// Darüber verliert die Rechnung die Genauigkeit oder läuft über: Fehler statt einer falschen Meldung „verschieblich“
const MAX_COMPUTABLE = 1e12;
// Zahl für diese Meldungen: gross oder sehr klein als Zehnerpotenz (2.1 · 10¹¹ statt 210000000000 oder 1e+30)
const SUPERSCRIPT = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
function plausibleNumber(value) {
  if (!Number.isFinite(value)) return `> 10${[...'308'].map((c) => SUPERSCRIPT[c]).join('')}`;
  const size = Math.abs(value);
  if (size === 0 || (size >= 0.001 && size < 1e6)) return plain(value);
  const [mantissa, exponent] = value.toExponential(2).split('e');
  const m = mantissa.replace(/\.?0+$/, '');
  return `${m === '1' ? '' : `${m} · `}10${[...String(Number(exponent))].map((c) => SUPERSCRIPT[c]).join('')}`;
}
// Eingabefelder, in denen getippt wird (Strg+Z und Pfeile bleiben dort im Feld)
const TEXT_INPUT_TYPES = ['text', 'search', 'number', 'email', 'url', 'tel', 'password'];
// Lagernamen A, B, C … in der Reihenfolge der Tabelle
const supportName = (index) => (index < 26 ? String.fromCharCode(65 + index) : `A${index - 25}`);

const state = {
  model: null,
  decimals: 2,
  exampleId: '',
  view: { snap: true, snapPoints: true, grid: false, step: 0.05, angles: true, highlight: 'frame', dim: true, coords: false, scale: null, scheme: 'family', scaleMode: false, explain: false, lever: true, design: false, cursor: true, derive: false },
  guide: null,
  // Auswahl und Hover als Verweise "S:i" (Lager), "L:i" (Last), "P:i" (Achspunkt)
  selection: [],
  selectionSource: '',
  hover: null,
  last: null,
};

const TABLE_KIND = { beamTable: 'P', supportTable: 'S', loadTable: 'L' };

const $ = (id) => document.getElementById(id);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// ---------- Laden und Speichern ----------

// Ein negativer Lastwert kehrt die Richtung um: als Betrag mit umgedrehtem Pfeil speichern,
// damit Tabelle, Skizze und Lösungsweg dasselbe zeigen (↓ −50 wird ↑ 50)
const OPPOSITE_DIR = { down: 'up', up: 'down', left: 'right', right: 'left' };
function positiveLoad(load) {
  // massgebend ist der erste Wert ungleich 0 (wie im Rechenkern): Dreieckslast 0 → −30 zeigt dann ↑ 0 → 30
  const end = typeof load.value2 === 'number' && Number.isFinite(load.value2) ? load.value2 : null;
  const lead = typeof load.value === 'number' && Number.isFinite(load.value) && load.value !== 0 ? load.value : end;
  if (typeof lead === 'number' && lead < 0) {
    // Trapezlast: der Wert am Ende kehrt mit um
    const flipped = { ...load, dir: OPPOSITE_DIR[load.dir] || load.dir };
    if (typeof load.value === 'number' && Number.isFinite(load.value)) flipped.value = load.value === 0 ? 0 : -load.value;
    if (end !== null) flipped.value2 = end === 0 ? 0 : -end;
    return flipped;
  }
  return load;
}

// Link und Datei: System samt Dezimalstellen und „Bemessung an“ (js/file-check.js encodeShare, shareSettings)
function currentSettings() {
  return { decimals: state.decimals, design: state.view.design };
}

function applySettings(settings) {
  if (!settings) return;
  if (Number.isInteger(settings.decimals)) state.decimals = settings.decimals;
  if (typeof settings.design === 'boolean') state.view.design = settings.design;
}

function encodeModel(model) {
  return encodeShare(model, currentSettings());
}

// → { model, settings }
function decodeModel(text) {
  const { raw, settings } = decodeShare(text);
  return { model: sanitizeModel(raw), settings };
}

function numberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// Nimmt nur bekannte Felder mit passenden Typen an (Datei, Link, Speicher).
// Gerader Träger von x = 0 bis L (wie in der Desktop-App); die Achse bleibt intern als zwei Punkte erhalten,
// damit Skizze, Diagramme und Ziehen wie in StatiCulator arbeiten.
function sanitizeModel(raw) {
  // {} , [] oder ein Link ohne Modell ({"v":1}) sind kein System (js/file-check.js), statt sie als leeres zu übernehmen
  if (!looksLikeModel(raw)) throw new Error('Kein gültiges Modell.');
  const axisXs = Array.isArray(raw.axis) ? raw.axis.map((p) => numberOrNull(p && p.x)).filter((x) => x !== null) : [];
  let length = numberOrNull(raw.length);
  if (length === null && axisXs.length >= 2) length = Math.max(...axisXs) - Math.min(...axisXs);
  const shift = axisXs.length >= 2 ? Math.min(...axisXs) : 0;
  const at = (x) => (x === null ? null : Math.round((x - shift) * 1e6) / 1e6);
  if (length === null || length <= 0) length = 6;
  const supports = (Array.isArray(raw.supports) ? raw.supports : []).slice(0, MAX_SUPPORTS).map((s, i) => {
    const type = SUPPORT_TYPES.includes(s && s.type) ? s.type : 'fest';
    // Höhe über bzw. unter der Achse (Hänger bzw. Stützenfuss, wie StatiCulator Web); eine Einspannung liegt auf der Achse
    return { name: supportName(i), type, x: at(numberOrNull(s && s.x)), z: type === 'einspannung' ? null : supportHeight(raw.axis, s) };
  });
  const loads = [];
  for (const l of (Array.isArray(raw.loads) ? raw.loads : []).slice(0, MAX_LOADS)) {
    const name = typeof (l && l.name) === 'string' ? l.name.slice(0, 20) : '';
    if (l && l.kind === 'q') {
      // value2: Wert am Ende einer Trapez- oder Dreieckslast (fehlt = gleichmässig)
      const value2 = numberOrNull(l.value2);
      loads.push(positiveLoad({ kind: 'q', dir: l.dir === 'up' ? 'up' : 'down', value: numberOrNull(l.value), ...(value2 !== null ? { value2 } : {}), x1: at(numberOrNull(l.x1)), x2: at(numberOrNull(l.x2)), name }));
      continue;
    }
    // Horizontallasten gibt es in BeamSmith nicht
    if (l && (l.dir === 'left' || l.dir === 'right')) continue;
    loads.push(positiveLoad({ kind: 'F', dir: l && l.dir === 'up' ? 'up' : 'down', value: numberOrNull(l && l.value), x: at(numberOrNull(l && l.x)), z: null, name }));
  }
  const beamRaw = raw.beam && typeof raw.beam === 'object' ? raw.beam : {};
  const positive = (value, fallback) => (numberOrNull(value) !== null ? value : fallback);
  const beam = {
    E: positive(beamRaw.E, DEFAULT_BEAM.E),
    I: positive(beamRaw.I, DEFAULT_BEAM.I),
    A: positive(beamRaw.A, DEFAULT_BEAM.A),
    selfWeight: beamRaw.selfWeight === true,
    g: numberOrNull(beamRaw.g),
    profile: typeof beamRaw.profile === 'string' ? beamRaw.profile.slice(0, 60) : '',
  };
  const names = supports.map((s) => s.name);
  return {
    title: typeof raw.title === 'string' ? raw.title.slice(0, 200) : '',
    axis: [{ x: 0, z: 0 }, { x: Math.round(length * 1e6) / 1e6, z: 0 }],
    beam,
    supports,
    loads,
    pivot: names.includes(raw.pivot) ? raw.pivot : names[1] || 'A',
    design: sanitizeDesign(raw.design),
  };
}

// Steht der Titel des Beispiels unverändert da (in der Sprache der Seite)? Dann übersetzt ihn init() nach einem
// Sprachwechsel mit (exampleTitle im Speicher, wie StatiCulator Web)
function hasExampleTitle(model, exampleId) {
  const example = exampleById(exampleId);
  return !!example && (model.title || '').trim() === t(example.title);
}

// Zwei Tabs (BS2-5): Kein Tab überschreibt still die Arbeit eines anderen. Der gespeicherte Stand trägt die Kennung
// seines Tabs; stammt er beim Speichern von einem anderen Tab, kommt er vorher unter „Zuletzt“. Jeder Tab hält
// seinen Stand zusätzlich in sessionStorage und nimmt ihn beim Neuladen (ein neuer Tab nimmt den zuletzt gespeicherten).
const TAB_KEY = 'beamsmith-tab';
const TAB_MODEL_KEY = 'beamsmith-web-model-tab';
const TAB_ID = (() => {
  try {
    const known = sessionStorage.getItem(TAB_KEY);
    if (known) return known;
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(TAB_KEY, id);
    return id;
  } catch (error) {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
})();

// Stand eines anderen Tabs unter „Zuletzt“ legen (true, wenn er dort neu bzw. wieder oben steht). Je Tab ein Eintrag:
// Tippt der andere Tab weiter, ersetzt sein neuer Stand den vorigen (sonst füllte jeder Tastendruck die Liste).
const foreignKeys = new Map();
function rememberForeign(raw) {
  try {
    const stored = JSON.parse(raw || 'null');
    if (!stored || !stored.model || !stored.tab || stored.tab === TAB_ID) return false;
    // derselbe Stand wie hier (z. B. der andere Tab hat ihn nur geladen): nichts zu merken
    const model = sanitizeModel(stored.model);
    const key = systemKey(model);
    if (key === systemKey(state.model)) return false;
    const kept = rememberModel(model, typeof stored.exampleId === 'string' ? stored.exampleId : '', foreignKeys.get(stored.tab));
    if (kept) foreignKeys.set(stored.tab, key);
    return kept;
  } catch (error) {
    return false;
  }
}

function storeModel() {
  try {
    rememberForeign(localStorage.getItem(STORAGE_KEY));
    const payload = JSON.stringify({ model: state.model, decimals: state.decimals, exampleId: state.exampleId, exampleTitle: hasExampleTitle(state.model, state.exampleId), view: state.view, tab: TAB_ID });
    localStorage.setItem(STORAGE_KEY, payload);
    try { sessionStorage.setItem(TAB_MODEL_KEY, payload); } catch (error) { /* ohne Sitzungsspeicher */ }
  } catch (error) {
    // Privater Modus oder voller Speicher: Ohne Zwischenspeicher weiterarbeiten.
  }
}

// Darstellungseinstellungen aus dem Speicher (gelten auch, wenn ein geteilter Link geöffnet wird).
function restoreSettings(stored) {
  if (!stored) return;
  if (Number.isInteger(stored.decimals)) state.decimals = Math.min(5, Math.max(0, stored.decimals));
  if (stored.view && typeof stored.view === 'object') {
    const v = stored.view;
    state.view = {
      snap: v.snap !== false,
      snapPoints: v.snapPoints !== false,
      grid: v.grid === true,
      step: [0.01, 0.05, 0.1, 0.25, 0.5, 1].includes(v.step) ? v.step : 0.05,
      angles: v.angles !== false,
      highlight: HIGHLIGHTS.includes(v.highlight) ? v.highlight : (v.highlight === 'focus' ? 'none' : 'frame'),
      dim: v.dim !== false,
      coords: v.coords === true,
      scaleMode: v.scaleMode === true,
      explain: v.explain === true,
      lever: v.lever !== false,
      cursor: v.cursor !== false,
      derive: v.derive === true,
      design: v.design === true,
      scheme: ['family', 'sign', 'six'].includes(v.scheme) ? v.scheme : 'family',
      scale: v.scale && typeof v.scale === 'object' && [v.scale.length, v.scale.force, v.scale.moment].every((n) => typeof n === 'number' && n > 0)
        ? { length: v.scale.length, force: v.scale.force, moment: v.scale.moment, custom: v.scale.custom === true }
        : null,
    };
  }
}

function initialModel() {
  let stored = null;
  try {
    // derselbe Tab neu geladen: sein eigener Stand (auch wenn ein anderer Tab inzwischen gespeichert hat)
    let own = null;
    try { own = sessionStorage.getItem(TAB_MODEL_KEY); } catch (error) { own = null; }
    stored = JSON.parse(own || localStorage.getItem(STORAGE_KEY) || 'null');
  } catch (error) {
    stored = null;
  }
  restoreSettings(stored);
  const hash = location.hash.replace(/^#/, '');
  if (hash.startsWith('m=')) {
    // Den Link nach dem Einlesen aus der Adresse nehmen: sonst lädt F5 später wieder den alten
    // Stand aus dem Link und überschreibt die inzwischen weitergeführte Arbeit.
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const { model: linked, settings } = decodeModel(hash.slice(2));
      // Link in einem neuen Tab: das bisher gespeicherte System nicht verlieren, sondern wie bei Beispiel, Neu,
      // Öffnen und Link im selben Tab unter „Zuletzt“ merken
      try {
        if (stored && stored.model) {
          const previous = sanitizeModel(stored.model);
          if (systemKey(previous) !== systemKey(linked) && rememberModel(previous, typeof stored.exampleId === 'string' ? stored.exampleId : '')) {
            toast(t('Link geöffnet. Dein bisheriges System liegt unter „Zuletzt“.'), 5000);
          }
        }
      } catch (error) {
        // gespeicherter Stand unlesbar: nichts zu merken
      }
      // Dezimalstellen und „Bemessung an“ wie beim Absender (ältere Links ohne sie: eigene Einstellungen)
      applySettings(settings);
      return { model: linked, exampleId: '' };
    } catch (error) {
      toast(t('Der Link enthält kein gültiges System.'));
    }
  }
  try {
    if (stored && stored.model) {
      return { model: sanitizeModel(stored.model), exampleId: typeof stored.exampleId === 'string' ? stored.exampleId : '', exampleTitle: stored.exampleTitle === true };
    }
  } catch (error) {
    // ignorieren
  }
  const first = EXAMPLES[0];
  return { model: sanitizeModel(clone(first.model)), exampleId: first.id };
}

// ---------- Eingabetabellen ----------

// aria-invalid folgt der Klasse „invalid“ (rot markierte Felder), in der ganzen App, auch in den Bausteinen aus
// shared/ und der Bemessung (Abschnitt 3 der Prüfrunde 2): Screenreader melden das Feld dann als ungültig.
// Entfernt wird nur, was von hier kommt (data-aria-invalid): „Eigene Lösung prüfen“ setzt es selbst.
function syncInvalid(element) {
  if (element.classList.contains('invalid')) {
    element.setAttribute('aria-invalid', 'true');
    element.dataset.ariaInvalid = 'class';
  } else if (element.dataset.ariaInvalid === 'class') {
    element.removeAttribute('aria-invalid');
    delete element.dataset.ariaInvalid;
  }
}
function watchInvalid() {
  const fields = 'input, select, textarea';
  document.querySelectorAll(fields).forEach(syncInvalid);
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target.matches(fields)) syncInvalid(record.target);
        continue;
      }
      for (const node of record.addedNodes) {
        // Skizze und Flächen (SVG) enthalten keine Felder
        if (node.nodeType !== 1 || node instanceof SVGElement) continue;
        if (node.matches(fields)) syncInvalid(node);
        node.querySelectorAll('input.invalid, select.invalid, textarea.invalid').forEach(syncInvalid);
      }
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

function input(field, value, attrs = '') {
  return `<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-field="${field}" value="${escapeHtml(plain(value))}" ${attrs}>`;
}

// Länge (Achspunkt P2) und Querschnitt; data-index="1" verknüpft die Länge mit dem Trägerende in der Skizze
function renderBeamTable() {
  const beam = state.model.beam;
  const L = state.model.axis[1].x;
  const gTitle = t('Eigengewicht als Gleichlast über die ganze Länge (kN/m); mit einem Profil aus der Bemessung kommt es aus der Profiltabelle');
  $('beamTable').innerHTML = `<tbody>
      <tr data-index="1"><td class="label strong">L</td><td><label class="cell unit-after">${input('L', L, `aria-label="${t('Trägerlänge in m')}"`)}<span>m</span></label></td>
        <td class="label strong">E</td><td><label class="cell unit-after">${input('E', beam.E, `aria-label="${t('Elastizitätsmodul in N/mm²')}"`)}<span>N/mm²</span></label></td></tr>
      <tr data-index="section"><td class="label strong">I</td><td><label class="cell unit-after">${input('I', beam.I, `aria-label="${t('Trägheitsmoment in cm⁴')}"`)}<span>cm⁴</span></label></td>
        <td class="label strong">A</td><td><label class="cell unit-after">${input('A', beam.A, `aria-label="${t('Querschnittsfläche in cm²')}"`)}<span>cm²</span></label></td></tr>
      <tr data-index="selfweight"><td class="label" colspan="3"><label class="check self-weight" title="${gTitle}"><input type="checkbox" data-field="selfWeight"${beam.selfWeight ? ' checked' : ''}> ${t('Eigengewicht g')}</label></td>
        <td><label class="cell unit-after" title="${gTitle}">${input('g', beam.g, `placeholder="0" aria-label="${t('Eigengewicht in kN/m')}"${beam.selfWeight ? '' : ' disabled'}`)}<span>kN/m</span></label></td></tr>
      ${beam.profile ? `<tr data-index="profile"><td class="label">${t('Profil')}</td><td colspan="3" class="profile-name">${escapeHtml(beam.profile.replace(/^(\d+)x /, '$1× '))} <button type="button" class="icon" data-action="clear-profile" title="${t('Profilbindung lösen (Werte bleiben)')}" aria-label="${t('Profilbindung lösen')}">✕</button></td></tr>` : ''}
    </tbody>`;
}

function renderSupportTable() {
  const many = state.model.supports.length > 1;
  const pivotShown = pivotRelevant();
  const rows = state.model.supports.map((s, i) => `<tr data-index="${i}">
      <td class="label strong">${escapeHtml(s.name)}</td>
      <td class="type"><select data-field="type" aria-label="${tr`Lagerart ${escapeHtml(s.name)}`}">
        ${SUPPORT_TYPES.map((type) => `<option value="${type}"${s.type === type ? ' selected' : ''}>${t(SUPPORT_TEXT[type])}</option>`).join('')}
      </select></td>
      <td><label class="cell"><span>x</span>${input('x', s.x, `aria-label="${tr`Lager ${escapeHtml(s.name)}: x in m`}"`)}</label></td>
      <td><label class="cell" title="${t('Höhe des Lagers: leer = auf der Achse, unten (z &lt; 0) = Stützenfuss, oben = Hänger. Auch durch Ziehen in der Skizze.')}"><span>z</span>${input('z', s.z, `aria-label="${tr`Lager ${escapeHtml(s.name)}: Höhe z in m (leer = auf der Achse)`}" placeholder="${t('Achse')}"${s.type === 'einspannung' ? ' disabled' : ''}`)}</label></td>
      <td class="pivot">${pivotShown ? `<label class="pivot-pick" title="${t('Drehpunkt (DP) für die Momentensumme')}"><input type="radio" name="pivotPick" data-pivot="${escapeHtml(s.name)}"${state.model.pivot === s.name ? ' checked' : ''}>${t('DP')}</label>` : ''}</td>
      <td class="tools">${many ? `<button type="button" class="icon" data-action="remove-support" title="${t('Lager entfernen')}" aria-label="${tr`Lager ${escapeHtml(s.name)} entfernen`}">✕</button>` : ''}</td>
    </tr>`);
  $('supportTable').innerHTML = rows.length ? `<tbody>${rows.join('')}</tbody>` : `<tbody><tr><td class="empty">${t('Noch keine Lager.')}</td></tr></tbody>`;
}

// Drehpunkt wählbar nur beim Träger auf zwei Lagern (Fest- und Loslager): dort ΣM um einen Lagerpunkt
function pivotRelevant(model = state.model) {
  return model.supports.length === 2 && model.supports.every((s) => s.type !== 'einspannung');
}

// Automatische Namen nach Position in der Liste (F1, q1), wie im Rechenkern.
function autoLabels() {
  let f = 0;
  let q = 0;
  return state.model.loads.map((l) => {
    if (l.kind === 'q') { q += 1; return `q${q}`; }
    f += 1;
    return `F${f}`;
  });
}

// Automatische Namen ändern sich, wenn eine Last zwischen senkrecht und waagrecht wechselt:
// nur die Platzhalter nachführen, damit das gerade bediente Feld den Fokus behält.
function refreshLoadPlaceholders() {
  const auto = autoLabels();
  document.querySelectorAll('#loadTable tr[data-index] input[data-field="name"]').forEach((field) => {
    const label = auto[Number(field.closest('tr').dataset.index)] || '';
    field.placeholder = label;
    field.title = tr`Name wie in der Aufgabe, z. B. F_A, G oder Q_1 (Unterstrich = Index). Leer lassen = ${label}`;
  });
}

function renderLoadTable() {
  const auto = autoLabels();
  const labels = state.model.loads.map((l, i) => (l.name || '').trim() || auto[i]);
  if (!state.model.loads.length) {
    $('loadTable').innerHTML = `<tbody><tr><td class="empty">${t('Noch keine Lasten.')}</td></tr></tbody>`;
    return;
  }
  const rows = state.model.loads.map((l, i) => {
    const isQ = l.kind === 'q';
    const options = DIRECTION_OPTIONS[isQ ? 'q' : 'F']
      .map(([value, text]) => `<option value="${value}"${l.dir === value ? ' selected' : ''}>${text}</option>`)
      .join('');
    const position = isQ
      ? `<td><label class="cell"><span>${t('von')}</span>${input('x1', l.x1, `aria-label="${tr`${escapeHtml(labels[i])}: von x in m`}"`)}</label></td><td><label class="cell"><span>${t('bis')}</span>${input('x2', l.x2, `aria-label="${tr`${escapeHtml(labels[i])}: bis x in m`}"`)}</label></td>`
      : `<td><label class="cell"><span>x</span>${input('x', l.x, `aria-label="${tr`${escapeHtml(labels[i])}: x in m`}"`)}</label></td><td></td>`;
    return `<tr data-index="${i}" class="${isQ ? 'is-q' : 'is-f'}">
      <td class="label strong"><input type="text" class="name-input" data-field="name" value="${escapeHtml(l.name || '')}" placeholder="${escapeHtml(auto[i])}" maxlength="20" autocomplete="off" spellcheck="false" aria-label="${tr`Name der Last ${escapeHtml(auto[i])}`}" title="${l.name ? `${escapeHtml(l.name)}&#10;` : ''}${tr`Name wie in der Aufgabe, z. B. F_A, G oder Q_1 (Unterstrich = Index). Leer: ${escapeHtml(auto[i])}`}"></td>
      <td class="dir"><select data-field="dir" title="${t('Richtung')}" aria-label="${tr`Richtung ${escapeHtml(labels[i])}`}">${options}</select></td>
      ${isQ
    ? `<td><div class="cell q-values" title="${t('Wert am Anfang („von“) und am Ende („bis“). Ende leer = gleichmässig, anderer Wert = Trapezlast, 0 = Dreieckslast')}"><span>kN/m</span>${input('value', l.value, `aria-label="${tr`Wert am Anfang von ${escapeHtml(labels[i])}`}"`)}<span class="q-to" aria-hidden="true">→</span>${input('value2', l.value2, `placeholder="=" aria-label="${tr`Wert am Ende von ${escapeHtml(labels[i])} (leer = gleichmässig)`}"`)}</div></td>`
    : `<td><label class="cell"><span>kN</span>${input('value', l.value, `aria-label="${tr`${escapeHtml(labels[i])}: Wert in kN`}"`)}</label></td>`}
      ${position}
      <td class="tools"><button type="button" class="icon" data-action="remove-load" title="${t('Last entfernen')}" aria-label="${tr`Last ${escapeHtml(labels[i])} entfernen`}">✕</button></td>
    </tr>`;
  });
  $('loadTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

function renderPivotSelect() {
  $('pivotLabel').hidden = !pivotRelevant();
  $('pivotSelect').innerHTML = state.model.supports
    .map((s) => `<option value="${escapeHtml(s.name)}"${state.model.pivot === s.name ? ' selected' : ''}>${tr`Lager ${escapeHtml(s.name)}`}</option>`)
    .join('');
}

// Drehpunkt wechseln: aus der Lagertabelle (DP), der Skizze (Legende), dem Lösungsweg oder „Darstellung“.
function setPivot(name) {
  if (!state.model.supports.some((s) => s.name === name) || state.model.pivot === name) return;
  state.model.pivot = name;
  renderPivotSelect();
  document.querySelectorAll('input[data-pivot]').forEach((radio) => { radio.checked = radio.dataset.pivot === name; });
  scheduleUpdate();
}

function togglePivot() {
  const other = state.model.supports.find((s) => s.name !== state.model.pivot);
  if (other) setPivot(other.name);
}

function renderInputs() {
  $('titleInput').value = state.model.title || '';
  renderBeamTable();
  renderSupportTable();
  renderLoadTable();
  renderPivotSelect();
  $('decimalsSelect').value = String(state.decimals);
  $('exampleSelect').value = state.exampleId || '';
  renderDesignForm();
}

// ---------- Berechnen und Darstellen ----------

// Setzt HTML nur, wenn es sich geändert hat: spart Seitenaufbau, z. B. wenn beim Ziehen
// ein eingerastetes Element an derselben Stelle bleibt.
function setHtml(element, html) {
  if (element.__html === html) return;
  element.__html = html;
  element.innerHTML = html;
}

// ---------- Lager und Lasten nur auf dem Träger (shared/span.js) ----------
// Was ausserhalb der Trägerachse läge, rückt aufs Trägerende (Streckenlasten werden abgeschnitten). Beim
// Ziehen eines Achsknotens und beim Tippen der Länge bzw. eines Achspunkts zählt der Stand vor der Änderung
// (drag.snapshot bzw. spanBase): Wird der Träger wieder länger, liegt alles wieder an seinem alten Platz.
const SPAN_FIELDS = '#beamTable input[data-field="L"], #axisTable input[data-field="x"]';
const POSITION_FIELDS = '#supportTable input[data-field="x"], #loadTable input[data-field="x"], #loadTable input[data-field="x1"], #loadTable input[data-field="x2"]';
// Stand beim Fokus auf ein Lagefeld: { model, base, kind, index, field }. kind null = Länge bzw. Achspunkt
// (alles darf zurückkommen), sonst Lager oder Last, deren getipptes Feld als einziges vom Stand abweicht.
let spanBase = null;
let nudgeSeries = null; // Pfeiltasten am Trägerende bzw. an Achspunkten (siehe nudgeSelection)

function spanTarget(element) {
  if (!element || !element.matches) return null;
  if (element.matches(SPAN_FIELDS)) return { kind: null };
  if (!element.matches(POSITION_FIELDS)) return null;
  const row = element.closest('tr[data-index]');
  if (!row) return null;
  return { kind: element.closest('#supportTable') ? 'support' : 'load', index: Number(row.dataset.index), field: element.dataset.field };
}

function startSpanEdit(element) {
  const target = spanTarget(element);
  spanBase = target ? { model: state.model, base: clone(state.model), ...target } : null;
}

// field: das Eingabefeld, das gerade getippt wird (beim change das verlassene Feld; sonst das aktive)
function keepOnBeam(field = document.activeElement) {
  const range = axisXRange();
  let base = null;
  let keep;
  if (drag && (drag.kind === 'P' || drag.kind === 'Am')) {
    base = drag.snapshot;
    // was am gezogenen Knoten hängt, wandert mit (moveAttached) und wird nicht zurückgesetzt
    const attached = drag.attached;
    keep = (kind, index, end) => {
      if (!attached) return false;
      if (kind === 'support') return attached.supports.some((x) => x.i === index);
      if (!attached.loads.some((x) => x.i === index)) return false;
      const b = base.loads[index];
      return end === 'x' || end === 'z' || (b && attached.hit(b[end]));
    };
  } else if (!drag && spanBase && spanBase.model === state.model
    && spanBase.base.supports.length === state.model.supports.length && spanBase.base.loads.length === state.model.loads.length) {
    // nur solange genau dieses Feld aktiv ist (die Tabelle kann neu gezeichnet worden sein)
    const active = spanTarget(field);
    if (active && active.kind === spanBase.kind && active.index === spanBase.index && active.field === spanBase.field) {
      base = spanBase.base;
      if (spanBase.kind) {
        const sb = spanBase;
        keep = (kind, index, end) => kind === sb.kind && index === sb.index && end === sb.field;
      }
    }
  } else if (!drag && nudgeSeries && nudgeSeries.model === state.model && nudgeSeries.after === JSON.stringify(state.model)) {
    return []; // schon beim Tastendruck begrenzt
  }
  if (base) restoreFrom(state.model, base, keep);
  return fitToSpan(state.model, range.min, range.max, base);
}

function spanMessage(moved) {
  const auto = autoLabels();
  const names = moved.map((m) => (m.kind === 'support'
    ? tr`Lager ${state.model.supports[m.index].name}`
    : (state.model.loads[m.index].name || '').trim() || auto[m.index]));
  return tr`Nur auf dem Träger möglich – ans Trägerende gesetzt: ${names.join(', ')}.`;
}

// Tabellen neu zeichnen, wenn Lage oder Werte nicht mehr zum Eingetippten passen; Fokus bleibt im Feld
function refreshPositionTables() {
  const active = document.activeElement;
  const row = active && active.closest && active.closest('tr[data-index]');
  const table = row && row.closest('table');
  const keep = row && table ? { table: table.id, index: row.dataset.index, field: active.dataset.field, action: active.dataset.action } : null;
  renderSupportTable();
  renderLoadTable();
  if (keep && (keep.field || keep.action)) {
    const inner = keep.field ? `[data-field="${keep.field}"]` : `[data-action="${keep.action}"]`;
    const again = document.querySelector(`#${keep.table} tr[data-index="${keep.index}"] ${inner}`);
    if (again && again !== active) again.focus();
  }
  // Rot/Orange der Felder gehört zu den neuen Zeilen: sonst fehlt die Markierung, wenn das Neuzeichnen (setTimeout
  // nach dem Verlassen des Feldes) erst nach der Rechnung kommt
  if (state.last) showInputIssues(checkInputs(state.model));
}

function update() {
  const moved = keepOnBeam();
  state.spanMoved = moved;
  // Hinweis nur, wenn gerade niemand tippt oder zieht (sonst beim Loslassen bzw. Verlassen des Feldes)
  const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('.inputs input');
  if (moved.length && !drag && !typing && !spanBase) {
    refreshPositionTables();
    toast(spanMessage(moved), 5000);
  }
  const model = state.model;
  const result = solve(model);
  const resolved = result.resolved || resolveModel(model);
  const forces = result.ok ? internalForces(result) : null;
  state.last = { result, resolved, forces };
  // Cursor und Herleitung gehören zur alten Rechnung (Eingabe, Rückgängig, Pfeiltasten ohne Mausbewegung)
  hideDiagramCursor();
  drawFigure();

  state.beamLine = forces && forces.ok ? buildBeamLine(result, model) : null;
  drawDiagrams();

  // Beim Ziehen nur Skizze und Diagramme nachführen (je unter 1 ms). Der Lösungsweg mit KaTeX
  // kostet rund 10 ms und folgt beim Loslassen, ebenso das Speichern.
  if (drag) return;
  const issues = checkInputs(model);
  const shownResult = topMessages(result, issues);
  setHtml($('messages'), renderMessages(shownResult));
  const example = exampleById(state.exampleId);
  const title = (model.title || '').trim();
  setHtml($('taskTitle'), title
    ? `<strong>${escapeHtml(title)}</strong>${example && t(example.title) === title ? `<span>${escapeHtml(t(example.source))}</span>` : ''}`
    : `<strong>${t('Eigenes System')}</strong>`);
  setHtml($('summary'), result.ok ? '' : `<div class="sol-error">${escapeHtml(shownResult.error)}</div>`);
  showInputIssues(issues);
  renderScaleCard();
  updateDesign();
  updateSelfCheck();
  storeModel();
  recordHistory();
  // Lösungsweg (KaTeX, bei vielen Lasten der teuerste Teil): beim Tippen erst kurz nach der letzten Taste, sonst gleich.
  // Skizze, Diagramme, Bemessung, Speicher und Rückgängig sind schon auf dem neuen Stand.
  scheduleSolution(typing || Date.now() - lastSolutionAt < SOLUTION_DELAY);
}

// ---------- Lösungsweg (entprellt) ----------
const SOLUTION_DELAY = 180; // ms nach der letzten Eingabe
let solutionTimer = 0;
let solutionDue = false;
let lastSolutionAt = 0;
let solutionBasis = ''; // Grundlage der Biegelinie im gezeigten Lösungsweg (Vergleich bei einer Änderung der Bemessung)

function scheduleSolution(debounce = false) {
  clearTimeout(solutionTimer);
  solutionDue = true;
  if (debounce) solutionTimer = setTimeout(renderSolutionNow, SOLUTION_DELAY);
  else renderSolutionNow();
}

// Ausstehenden Lösungsweg sofort zeichnen (Drucken, Bild der Lösung, Selbstprüfung …)
function flushSolution() {
  if (solutionDue) renderSolutionNow();
}

function renderSolutionNow() {
  clearTimeout(solutionTimer);
  solutionDue = false;
  lastSolutionAt = Date.now();
  if (!state.last) return;
  const { result, forces } = state.last;
  const deflection = deflectionInfo();
  solutionBasis = JSON.stringify(deflection);
  // Aufgeklappte Abschnitte (z. B. „Glieder der Momentensumme“) bleiben nach dem Neuaufbau offen
  const openSections = [...$('solution').querySelectorAll('details[open] > summary')].map((s) => s.textContent);
  setHtml($('solution'), renderSolution(result, forces, state.decimals, { explain: state.view.explain, deflection }));
  $('solution').querySelectorAll('details > summary').forEach((s) => { if (openSections.includes(s.textContent)) s.parentElement.open = true; });
  // Übersicht: pro Schritt Titel und Ergebnis, die Rechnung zum Aufklappen
  enhanceSteps($('solution'), { explain: state.view.explain });
}

// Grundlage der Biegelinie wie im Bild (BS-5): gewähltes Profil der Bemessung oder E und I der Karte „Träger“
function deflectionInfo() {
  const forces = state.last && state.last.forces;
  const line = forces && forces.ok ? shownBeamLine() : null;
  if (!line || !line.line) return null;
  const chosen = line === state.beamLine ? null : designBeamLine();
  const info = { w: line.line.max.w, x: line.line.max.x };
  return chosen ? { ...info, name: chosen.name, E: chosen.E, I: chosen.I, EI: chosen.EI, selfWeight: chosen.selfWeight || 0 } : info;
}

// ---------- Rückgängig / Wiederholen ----------
// Nach jeder vollständigen Neuberechnung wird das System mit dem letzten Stand verglichen. Tippen im selben
// Feld und gehaltene Pfeiltasten werden zu einem Schritt zusammengefasst; beim Ziehen zählt erst das Loslassen.
// Die Einstellungen der Bemessung gehören nicht dazu (sie bleiben beim Rückgängigmachen, wie sie sind).
const HISTORY_LIMIT = 100;
const HISTORY_SAME_KEY_MS = 4000; // gleiches Feld: so lange zählt weiteres Tippen zum selben Schritt
const HISTORY_BURST_MS = 250; // sehr schnelle Folgen (Tastenwiederholung) immer zusammen
const undoHistory = { undo: [], redo: [], current: null, lastChange: 0, lastKey: null };
let historyKey = null; // Herkunft der nächsten Änderung (Feld, Pfeiltasten), gesetzt von den Eingaben
let importDepth = null; // Länge von undoHistory.undo, bei der das System aus dem Foto-Import steht (sonst null)

function modelSnapshot() {
  const { design, ...system } = state.model;
  return JSON.stringify({ model: system, exampleId: state.exampleId });
}

function recordHistory() {
  const now = modelSnapshot();
  const key = historyKey;
  historyKey = null;
  if (undoHistory.current === null) {
    undoHistory.current = now;
    // erster Stand nach dem Start: nach einem Sprachwechsel kommt der Verlauf von vorher zurück
    takeCarriedHistory(now);
    updateHistoryButtons();
    return;
  }
  if (now === undoHistory.current) return;
  const time = Date.now();
  const since = time - undoHistory.lastChange;
  const merge = since < HISTORY_BURST_MS || (key !== null && key === undoHistory.lastKey && since < HISTORY_SAME_KEY_MS);
  if (!merge) {
    undoHistory.undo.push(undoHistory.current);
    if (undoHistory.undo.length > HISTORY_LIMIT) {
      undoHistory.undo.shift();
      if (importDepth !== null) importDepth = Math.max(0, importDepth - 1);
    }
  }
  undoHistory.lastChange = time;
  undoHistory.lastKey = key;
  undoHistory.redo = [];
  undoHistory.current = now;
  updateHistoryButtons();
}

// Sprachwechsel lädt die Seite neu (shared/i18n.js): Verlauf vorher im Sitzungsspeicher des Tabs ablegen und beim
// ersten Stand nach dem Start zurückholen, damit ↶/↷ dieselben Schritte haben (gleiche Grenze HISTORY_LIMIT). Nur
// wenn das System dann dasselbe ist; die Bündelung nach Herkunft (lastKey) beginnt neu. importDepth bleibt null:
// Hinweis „Aus Foto übernommen“ und Originalfoto gibt es nach dem Neuladen nicht mehr, ↶ hat nichts auszublenden.
const HISTORY_STASH_KEY = 'beamsmith-web-history-tab';
const exampleTitleKey = (id) => {
  const example = id ? exampleById(id) : null;
  return example ? example.title : null;
};

function stashHistoryForReload() {
  flushRender();
  stashHistory(HISTORY_STASH_KEY, undoHistory, { exampleTitle: exampleTitleKey });
}

// Derselbe Stand? Beide so, wie ↶ sie setzen würde (sanitizeModel ordnet die Felder und bereinigt die Werte); einen
// leeren oder deutschen Titel eines Beispiels ersetzt init() durch den Titel in der Sprache der Seite
function canonicalSnapshot(snapshot) {
  const data = JSON.parse(snapshot);
  const { design, ...system } = sanitizeModel({ ...data.model, design: state.model.design });
  const example = data.exampleId ? exampleById(data.exampleId) : null;
  if (example && (!system.title || system.title === example.title)) system.title = t(example.title);
  return JSON.stringify({ model: system, exampleId: example ? data.exampleId : '' });
}

function takeCarriedHistory(now) {
  const carried = takeHistory(HISTORY_STASH_KEY, now, {
    exampleTitle: exampleTitleKey,
    same: (a, b) => canonicalSnapshot(a) === canonicalSnapshot(b),
    limit: HISTORY_LIMIT,
  });
  if (!carried) return;
  undoHistory.undo = carried.undo;
  undoHistory.redo = carried.redo;
  undoHistory.lastChange = 0;
  undoHistory.lastKey = null;
  importDepth = null;
}

function updateHistoryButtons() {
  $('undoButton').disabled = !undoHistory.undo.length;
  $('redoButton').disabled = !undoHistory.redo.length;
}

// back = true: rückgängig, sonst wiederholen
function stepHistory(back) {
  const from = back ? undoHistory.undo : undoHistory.redo;
  const to = back ? undoHistory.redo : undoHistory.undo;
  if (!from.length || drag) return;
  to.push(undoHistory.current);
  const snapshot = JSON.parse(from.pop());
  const before = clone(state.model);
  state.model = sanitizeModel({ ...snapshot.model, design: state.model.design });
  resetSteps();
  state.exampleId = snapshot.exampleId && exampleById(snapshot.exampleId) ? snapshot.exampleId : '';
  undoHistory.current = modelSnapshot();
  undoHistory.lastChange = 0;
  clearSelection();
  $('exampleSelect').value = state.exampleId;
  renderInputs();
  update();
  updateHistoryButtons();
  // ↶ vor den Foto-Import zurück: Hinweis „Aus Foto übernommen“ und Originalfoto gehören nicht mehr zum System
  if (importDepth !== null && undoHistory.undo.length < importDepth) {
    resetImport();
    importDepth = null;
  }
  // was zurückgesetzt bzw. wiederholt wurde, ploppt in Tabelle und Skizze kurz auf
  flashChanges(before, { figure: true });
  toast(back ? t('Rückgängig gemacht') : t('Wiederholt'));
}

// ---------- Eingabeprüfung ----------
// Hinweise mit Zielfeld: Fehler (rot) verhindern die Rechnung oder machen sie falsch,
// Warnungen (orange) sind Annahmen, die man prüfen sollte. Ein Hinweis ohne Text markiert
// nur ein weiteres beteiligtes Feld.

const ISSUE_TABLES = { beam: 'beamTable', support: 'supportTable', load: 'loadTable' };

// Einheit eines Zahlenfelds der Tabellen: Lage und Länge in m, Kraft in kN, Streckenlast in kN/m, Querschnitt wie
// angeschrieben. Ein Wert mit dieser Einheit („6.5 m“, „12 kN“) gilt, eine Länge in mm oder cm wird umgerechnet, eine
// andere Einheit gemeldet (BS2-15, wie StatiCulator SC2-13).
const BEAM_UNITS = { L: 'm', E: 'N/mm²', I: 'cm⁴', A: 'cm²', g: 'kN/m' };
function fieldUnit(table, field, index) {
  if (table === 'beam' || table === 'beamTable') return BEAM_UNITS[field] || 'm';
  if (field !== 'value' && field !== 'value2') return 'm';
  const load = table === 'load' || table === 'loadTable' ? state.model.loads[index] : null;
  return load && load.kind === 'q' ? 'kN/m' : 'kN';
}

function checkInputs(model) {
  const issues = [];
  const add = (level, table, index, field, text) => issues.push({ level, table, index, field, text });
  const num = (value) => typeof value === 'number' && Number.isFinite(value);
  // Satzende „… ist keine gültige Zahl.“ bzw. „… fehlt.“ (Englisch gleich gebaut: „… is not a valid number.“)
  const missing = (value) => (Number.isNaN(value) ? t('ist keine gültige Zahl') : t('fehlt'));
  const notPositive = () => t('muss grösser als 0 sein');
  const L = model.axis[1].x;
  const validL = num(L) && L > 0;
  // ohne gültige Länge sagt die Lage der Lager und Lasten nichts aus (keine Meldungen „0 bis … m“)
  const onBeam = (x) => !validL || (x >= -1e-6 && x <= L + 1e-6);

  // Träger: Länge und Querschnitt (Zeile 1 = Länge und E, die anderen Felder über ihr data-field). Eine getippte 0 oder
  // negative Länge steht im Modell als ungültig (NaN, damit nichts ans Trägerende rückt): Meldung nach dem Feld
  const lengthField = typeof document !== 'undefined' ? document.querySelector('#beamTable input[data-field="L"]') : null;
  const typedL = lengthField ? parseNumber(lengthField.value, 'm') : null;
  if (!validL) add('error', 'beam', 1, 'L', tr`Trägerlänge L ${num(L) || Number.isFinite(typedL) ? notPositive() : missing(L)}.`);
  // Tippfehler in der Einheit (mm statt m): gerechnet wird trotzdem, aber mit einem Hinweis
  else if (L > MAX_PLAUSIBLE_LENGTH) add('warn', 'beam', 1, 'L', tr`Trägerlänge L = ${plain(L)} m ist aussergewöhnlich lang (mehr als ${MAX_PLAUSIBLE_LENGTH} m). Stimmt die Einheit (Meter)?`);
  const beam = model.beam;
  [['E', t('E (Elastizitätsmodul)')], ['I', t('I (Trägheitsmoment)')], ['A', t('A (Fläche)')]].forEach(([field, text]) => {
    const row = field === 'E' ? 1 : 'section';
    const value = beam[field];
    const [lo, hi, unit] = PLAUSIBLE_SECTION[field];
    if (!num(value) || value <= 0) add('error', 'beam', row, field, `${text} ${num(value) ? notPositive() : missing(value)}.`);
    else if (value > MAX_COMPUTABLE) add('error', 'beam', row, field, tr`${text} = ${plausibleNumber(value)} ${unit} ist zu gross zum Rechnen. Stimmt die Einheit (${unit})?`);
    else if (value < lo) add('warn', 'beam', row, field, tr`${text} = ${plausibleNumber(value)} ${unit} ist aussergewöhnlich klein (üblich ab ${plausibleNumber(lo)} ${unit}). Stimmt die Einheit (${unit})?`);
    else if (value > hi) add('warn', 'beam', row, field, tr`${text} = ${plausibleNumber(value)} ${unit} ist aussergewöhnlich gross (üblich bis ${plausibleNumber(hi)} ${unit}). Stimmt die Einheit (${unit})?`);
  });
  if (beam.selfWeight && !num(beam.g)) add('error', 'beam', 'selfweight', 'g', tr`Eigengewicht g ${missing(beam.g)}.`);

  // Lager
  if (!model.supports.length) add('error', 'support', 0, 'x', t('Es gibt noch kein Lager: „+ Lager“.'));
  model.supports.forEach((s, i) => {
    if (Number.isNaN(s.z)) add('error', 'support', i, 'z', tr`Lager ${s.name}: z ist keine gültige Zahl.`);
    if (!num(s.x)) add('error', 'support', i, 'x', tr`Lager ${s.name}: x ${missing(s.x)}.`);
    else if (!onBeam(s.x)) add('error', 'support', i, 'x', tr`Lager ${s.name} liegt nicht auf dem Träger (0 bis ${plain(L)} m).`);
    else if (s.type === 'einspannung' && Math.abs(s.x) > 1e-6 && Math.abs(s.x - L) > 1e-6) add('error', 'support', i, 'type', tr`Lager ${s.name}: Eine Einspannung geht nur am Trägeranfang (x = 0) oder am Trägerende (x = ${plain(L)} m).`);
    const twin = model.supports.findIndex((o, j) => j < i && num(o.x) && num(s.x) && Math.abs(o.x - s.x) < 1e-6);
    if (twin >= 0) {
      add('error', 'support', i, 'x', tr`Lager ${model.supports[twin].name} und ${s.name} liegen an derselben Stelle – eines verschieben oder löschen.`);
      add('error', 'support', twin, 'x', null);
    }
  });
  // Zwei Lager fast an derselben Stelle (unter L/1000, höchstens 5 cm): rechnerisch möglich, die Auflagerkräfte werden
  // aber riesig
  if (validL) {
    const placed = model.supports.map((s, i) => ({ s, i })).filter(({ s }) => num(s.x) && onBeam(s.x)).sort((a, b) => a.s.x - b.s.x);
    for (let k = 1; k < placed.length; k++) {
      const a = placed[k - 1];
      const b = placed[k];
      const gap = b.s.x - a.s.x;
      if (gap >= 1e-6 && gap < Math.min(L / 1000, 0.05)) {
        add('warn', 'support', b.i, 'x', tr`Lager ${a.s.name} und ${b.s.name} liegen fast aufeinander (${plain(Math.round(gap * 1e6) / 1e6)} m auseinander): Die Lagerkräfte werden dadurch sehr gross. Stimmt die Lage?`);
        add('warn', 'support', a.i, 'x', null);
      }
    }
  }
  if (model.supports.length && model.supports.every((s) => num(s.x)) && indeterminacy(model.supports) < 0) {
    add('error', 'support', 0, 'type', t('Das System ist verschieblich: Es braucht mindestens zwei Lager oder eine Einspannung.'));
  }
  const rollers = model.supports.filter((s) => s.type === 'rolle').length;
  if (model.supports.length >= 2 && rollers === model.supports.length) {
    add('warn', 'support', 0, 'type', t('Nur Loslager: Für senkrechte Lasten geht die Rechnung, waagrecht wäre das System aber verschieblich. Ein Lager als Festlager wählen.'));
  }

  // Lasten
  const auto = autoLabels();
  model.loads.forEach((l, i) => {
    const name = (l.name || '').trim() || auto[i];
    // Trapez-/Dreieckslast: Wert am Ende (leer = gleichmässig); 0 am Anfang ist dann eine Dreieckslast
    const hasEnd = l.kind === 'q' && l.value2 !== null && l.value2 !== undefined;
    // ungültig: statik.js rechnet gleichmässig mit dem Wert am Anfang – das sagt die Meldung (auch oben, mergeMessages)
    const typedEnd = typedText('load', i, 'value2');
    if (hasEnd && !num(l.value2)) add('error', 'load', i, 'value2', tr`${name}: Wert am Ende${typedEnd && typedEnd.trim() ? ` „${typedEnd.trim()}“` : ''} ist keine gültige Zahl – gerechnet wird gleichmässig mit dem Wert am Anfang. Zahl in ${l.kind === 'q' ? 'kN/m' : 'kN'} eingeben oder leer lassen.`);
    else if (hasEnd && num(l.value) && l.value * l.value2 < 0) add('warn', 'load', i, 'value2', tr`${name}: Anfang und Ende zeigen in verschiedene Richtungen: Die Last wechselt dazwischen die Richtung und wird an der Nullstelle in zwei Dreieckslasten geteilt.`);
    const loadUnit = l.kind === 'q' ? 'kN/m' : 'kN';
    const biggest = Math.max(Math.abs(num(l.value) ? l.value : 0), Math.abs(hasEnd && num(l.value2) ? l.value2 : 0));
    if (!num(l.value)) add('error', 'load', i, 'value', tr`${name}: Wert ${missing(l.value)}.`);
    else if (biggest > MAX_COMPUTABLE) add('error', 'load', i, 'value', tr`${name}: Wert ${plausibleNumber(biggest)} ${loadUnit} ist zu gross zum Rechnen. Stimmt die Einheit (${loadUnit})?`);
    else if (biggest > MAX_PLAUSIBLE_LOAD) add('warn', 'load', i, 'value', tr`${name}: Wert ${plausibleNumber(biggest)} ${loadUnit} ist aussergewöhnlich gross (mehr als ${plausibleNumber(MAX_PLAUSIBLE_LOAD)} ${loadUnit}). Stimmt die Einheit (${loadUnit})?`);
    else if (l.value === 0 && !(hasEnd && num(l.value2) && l.value2 !== 0)) add('warn', 'load', i, 'value', tr`${name}: Der Wert ist 0, die Last wirkt nicht.`);
    if (l.kind === 'q') {
      if (!num(l.x1)) add('error', 'load', i, 'x1', tr`${name}: Anfang („von“) ${missing(l.x1)}.`);
      if (!num(l.x2)) add('error', 'load', i, 'x2', tr`${name}: Ende („bis“) ${missing(l.x2)}.`);
      if (num(l.x1) && num(l.x2)) {
        if (Math.abs(l.x1 - l.x2) < 1e-9) {
          add('warn', 'load', i, 'x2', tr`${name}: Die Streckenlast hat keine Länge und wird nicht berücksichtigt.`);
        } else {
          if (!onBeam(l.x1)) add('error', 'load', i, 'x1', tr`${name} beginnt ausserhalb des Trägers (0 bis ${plain(L)} m).`);
          if (!onBeam(l.x2)) add('error', 'load', i, 'x2', tr`${name} endet ausserhalb des Trägers (0 bis ${plain(L)} m).`);
        }
      }
    } else if (!num(l.x)) {
      add('error', 'load', i, 'x', tr`${name}: x ${missing(l.x)}.`);
    } else if (!onBeam(l.x)) {
      add('error', 'load', i, 'x', tr`${name} liegt ausserhalb des Trägers (0 bis ${plain(L)} m).`);
    }
  });
  // Prüfrunde 12.12. (Abnahme): Die Meldung nennt den getippten Text und was zu tun ist (fieldMessage, solution.js)
  for (const issue of issues) {
    if (issue.text && issue.level === 'error') issue.text = fieldMessage(issue.text, typedText(issue.table, issue.index, issue.field), fieldUnit(issue.table, issue.field, issue.index));
  }
  return issues;
}

// Text im Eingabefeld (null ausserhalb des Browsers oder ohne Feld)
function typedText(table, index, field) {
  if (typeof document === 'undefined') return null;
  const row = document.querySelector(`#${ISSUE_TABLES[table]} tr[data-index="${index}"]`);
  const input = row && row.querySelector(`input[data-field="${field}"]`);
  return input ? input.value : null;
}

// Markiert die betroffenen Felder (rot/orange, Tooltip) und listet die Meldungen unter der Tabelle.
// Wie StatiCulator: das Feld zeigt auf seine Meldung (aria-describedby), eine falsche Einheit steht in der Meldung.
// Meldungen oben wie an den Feldern (Prüfrunde 12.12.): Eine Last mit ungültigem Wert „fehlt“ nicht – oben steht dann
// die Meldung des Feldes statt „Wert oder Position fehlt“; Warnungen der Felder (zwei Lager fast aufeinander,
// aussergewöhnliche Werte) stehen auch oben, weil sie die Ergebnisse betreffen
function topMessages(result, issues) {
  if (!result) return result;
  const auto = autoLabels();
  return mergeMessages(result, issues, state.model.loads.map((load, i) => (load && (load.name || '').trim()) || auto[i]));
}

function showInputIssues(issues) {
  document.querySelectorAll('.inputs [data-field].invalid, .inputs [data-field].warn, .inputs [data-field][aria-describedby]').forEach((field) => {
    field.classList.remove('invalid', 'warn');
    field.removeAttribute('aria-describedby');
    if (field.dataset.baseTitle !== undefined) field.title = field.dataset.baseTitle;
  });
  document.querySelectorAll('.inputs tr.has-error, .inputs tr.has-warn').forEach((row) => row.classList.remove('has-error', 'has-warn'));
  // Meldung ohne eigenen Text (weiteres Feld zur selben Meldung): das Feld zeigt auf die Meldung davor in derselben
  // Tabelle
  const lastText = {};
  // Eine Zahl mit falscher Einheit sagt die Meldung schon selbst (fieldMessage in checkInputs)
  const textOf = (issue) => issue.text;
  for (const issue of issues) {
    if (issue.text) lastText[issue.table] = issueId(issue);
    const describedBy = issue.text ? issueId(issue) : lastText[issue.table];
    const row = document.querySelector(`#${ISSUE_TABLES[issue.table]} tr[data-index="${issue.index}"]`);
    const field = row && row.querySelector(`[data-field="${issue.field}"]`);
    if (!field) continue;
    const error = issue.level === 'error';
    if (error) field.classList.remove('warn');
    if (error || !field.classList.contains('invalid')) field.classList.add(error ? 'invalid' : 'warn');
    row.classList.add(error ? 'has-error' : 'has-warn');
    // Bildschirmleser lesen die Meldung unter der Tabelle beim Feld vor
    if (describedBy && !field.hasAttribute('aria-describedby')) field.setAttribute('aria-describedby', describedBy);
    if (field.dataset.baseTitle === undefined) field.dataset.baseTitle = field.title || '';
    if (issue.text) field.title = textOf(issue);
  }
  document.querySelectorAll('.inputs tr.has-error.has-warn').forEach((row) => row.classList.remove('has-warn'));
  for (const [table, listId] of [['beam', 'beamIssues'], ['support', 'supportIssues'], ['load', 'loadIssues']]) {
    const items = issues
      .filter((issue) => issue.table === table && issue.text)
      .map((issue) => `<li class="${issue.level}" id="${issueId(issue)}"><button type="button" data-goto="${table}:${issue.index}:${issue.field}">${escapeHtml(textOf(issue))}</button></li>`);
    setHtml($(listId), items.join(''));
  }
}

// Kennung der Meldung unter der Tabelle (aria-describedby des Felds)
function issueId(issue) {
  return `issue-${issue.table}-${issue.index}-${issue.field}`;
}

// Klick auf eine Meldung: zum Feld springen und es auswählen
function gotoIssue(target) {
  const [table, index, field] = target.split(':');
  const element = document.querySelector(`#${ISSUE_TABLES[table]} tr[data-index="${index}"] [data-field="${field}"]`);
  if (!element) return;
  element.focus();
  if (typeof element.select === 'function') element.select();
}

// Zeichenbreite = tatsächliche Breite der Karte in CSS-Pixeln: Linien und Schrift erscheinen
// 1:1 (nicht hochskaliert), Haarlinien bleiben scharf. Sehr schmale Ansichten verkleinern.
// Beim Drucken: Zeichenbreite der A4-Seite (186 mm Satzspiegel ≈ 700 px), damit Schrift und Linien auf dem
// Papier nicht verkleinert werden (sonst würde die Bildschirmbreite aufs Blatt gestaucht)
const PRINT_WIDTH = 700;
let printing = false;
// Breite für „Bild speichern“ (shared/export-image.js, EXPORT_WIDTH): solange gesetzt, zeichnen Skizze und Flächen
// in dieser Breite und mit Schriftfaktor 1 – das Bild ist am Handy, am Desktop und im Breitbild gleich (BS2-4)
let exportWidth = 0;

// Nur die Zeichnungen neu (Skizze, V-/M-Fläche, Biegelinie), ohne Speichern und Rückgängig-Schritt
function redrawDrawings() {
  if (!state.last) return;
  hideDiagramCursor();
  drawFigure();
  drawDiagrams();
  updateDesign();
}

// Querkraft, Moment und Biegelinie (die Biegelinie gehört in BeamSmith immer zum System). Ohne Lasten keine Flächen
// (wie StatiCulator SC2-21: leere Diagramme wären nur Nullen); der Lösungsweg sagt dann, wie es weitergeht
function drawDiagrams() {
  const { result, forces } = state.last;
  if (forces && forces.ok && hasLoads(result)) {
    setHtml($('diagrams'), renderDiagrams(forces, state.layout, result, state.decimals, { textScale: figureTextScale() }));
    $('diagramCard').hidden = false;
  } else {
    setHtml($('diagrams'), '');
    $('diagramCard').hidden = true;
  }
  drawDeflection();
}

// Biegelinie unter der M-Fläche. Mit gewähltem Träger in der Bemessung (Reiter „Träger“) wie in StatiCulator Web die
// Linie dieses Profils mit dem Grenzwert („w = 12.2 ≤ 15.0 mm“), sonst mit E und I aus der Karte „Träger“
function drawDeflection() {
  const { result, forces } = state.last;
  const line = forces && forces.ok ? shownBeamLine() : null;
  setHtml($('deflectionDiagram'), line
    ? renderDeflection(line, state.layout, result.reactions.map((s) => [s.x, s.name]), forces.events.map((e) => e.x), Math.max(1, state.decimals), { textScale: figureTextScale() })
    : '');
  $('deflectionDiagram').hidden = !line;
}

// Gezeigte Biegelinie: EI ist über die ganze Länge gleich, darum ist w umgekehrt proportional zu EI (die Momentenlinie
// hängt nicht von EI ab). Die Linie des Profils ist die des Systems der Bemessung (mit dem Eigengewicht des Profils,
// falls angehakt) mal EI_System / EI_Profil. Beim Ziehen die Linie der Karte, gleich skaliert und noch ohne Grenzwerte
// (die Bemessung folgt beim Loslassen).
let shownCache = null; // { card, chosen, drag, line }: der Cursor fragt bei jeder Mausbewegung
function shownBeamLine() {
  const card = state.beamLine;
  const chosen = designBeamLine();
  if (!card || !chosen) return card;
  const dragging = !!drag;
  if (shownCache && shownCache.card === card && shownCache.chosen === chosen && shownCache.drag === dragging) return shownCache.line;
  const line = profileLine(card, chosen, dragging);
  shownCache = { card, chosen, drag: dragging, line };
  return line;
}

function profileLine(card, chosen, dragging) {
  const base = (!dragging && buildBeamLine(chosen.result, state.model)) || card;
  const k = base.EI / chosen.EI;
  const marks = dragging || base === card
    ? card.checks.map((c) => ({ ...c, w: c.w * k, signed: c.signed * k, allowed: null }))
    : chosen.checks.map((c) => ({ ...c, signed: c.up ? -c.w : c.w }));
  return {
    ...base,
    line: { points: base.line.points.map(([x, w]) => [x, w * k]), max: { ...base.line.max, w: base.line.max.w * k } },
    checks: marks,
    name: chosen.name,
    EI: chosen.EI,
    scale: k,
  };
}

// Biegelinie am Cursor (Werte genau aus dem Rechenkern, wie gezeigt)
function deflectionAt(x) {
  const line = shownBeamLine();
  const w = lineDeflectionAt(line, x);
  return w === null ? null : w * (line.scale || 1);
}
function deflectionMarks() {
  return lineMarks(shownBeamLine());
}
function deflectionBasis() {
  const line = shownBeamLine();
  return line ? { EI: line.EI, name: line.name } : null;
}

function figureInner() {
  const box = $('figure');
  const style = getComputedStyle(box);
  return box.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
}

function figureWidth() {
  if (printing) return PRINT_WIDTH;
  if (exportWidth) return exportWidth;
  return Math.round(Math.min(1600, Math.max(440, figureInner() || 1000)));
}

// Am Handy ist die Skizze schmaler als ihre Mindestbreite (440) und wird verkleinert gezeigt: Beschriftungen um
// denselben Faktor grösser setzen, damit Masszahlen und Werte lesbar bleiben (mindestens rund 10 px)
function figureTextScale() {
  if (printing || exportWidth) return 1;
  const inner = figureInner();
  return inner > 0 && inner < 440 ? 440 / inner : 1;
}

// Nur die Skizze neu zeichnen (Auswahl, Raster, Winkel): Rechnung und Lösungsweg bleiben.
function drawFigure() {
  if (!state.last) return;
  const figure = renderFigure(state.last.result, state.last.resolved, {
    width: figureWidth(),
    textScale: figureTextScale(),
    decimals: state.decimals,
    grid: { show: state.view.grid, step: state.view.step },
    showAngles: false,
    guide: drag ? state.guide : null,
    focus: state.selection,
    layout: drag ? drag.layout : null,
    paper: state.view.scaleMode ? currentScales() : null,
    top: drag ? drag.top : null,
  });
  const previousViewTop = state.viewTop || 0;
  setHtml($('figure'), figure.svg);
  state.layout = figure.layout;
  state.top = figure.top;
  state.viewTop = figure.viewTop;
  state.figureDims = { dimY: figure.dimY, lowestAt: figure.lowestAt };
  const svg = $('figure').querySelector('svg');
  if (drag && svg) {
    svg.classList.add('dragging');
    // Fläche ist oben gewachsen (oder wieder geschrumpft): Seite um denselben Betrag verschieben,
    // damit die Zeichnung am Platz bleibt und das gezogene Element unter dem Zeiger.
    const shift = previousViewTop - figure.viewTop;
    if (Math.abs(shift) > 0.01) scrollFigureBy(shift * (svg.getBoundingClientRect().width / figure.layout.width));
  }
  applyHighlight();
  if (figurePop) {
    if (Date.now() - figurePop.at < 1000) flashFigure($('figure'), figurePop.refs);
    figurePop = null;
  }
  // Schatten der alten Lage (gestrichelt) unter allen Formen, solange gezogen wird
  if (drag && drag.moved && drag.ghost && svg && !svg.querySelector(':scope > .drag-ghost')) {
    const ghost = document.createElementNS(SVG_NS, 'g');
    ghost.setAttribute('class', 'drag-ghost');
    ghost.innerHTML = drag.ghost;
    const anchor = svg.querySelector(':scope > .hl-layer') || svg.querySelector(':scope > .hit-layer') || svg.querySelector(':scope > defs');
    if (anchor) anchor.after(ghost);
    else svg.prepend(ghost);
  }
  drawSelectionLever();
  renderCursorLayer();
}

// Skizze um dy Bildschirm-Pixel verschieben (beim Ziehen, wenn die Fläche oben wächst). Im Breitbild steht die Skizze
// in einer eigenen Spalte mit Bildlauf: zuerst diese verschieben, was dort nicht geht, mit der Seite.
function scrollFigureBy(dy) {
  const column = wideFigureColumn();
  if (column) {
    const z = pageZoom();
    const before = column.scrollTop;
    column.scrollTop = before + dy / z;
    dy -= (column.scrollTop - before) * z;
    if (Math.abs(dy) < 0.5) return;
  }
  window.scrollBy(0, dy);
}

let pending = 0;
let pendingFull = false;
// Ausstehende Neuberechnung sofort (vor dem Neuladen beim Sprachwechsel): Speicher und Verlauf haben dann den
// letzten Stand
function flushRender() {
  if (!pendingFull) return;
  cancelAnimationFrame(pending);
  pendingFull = false;
  update();
}
function queueRender(full) {
  if (full) pendingFull = true;
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    const doFull = pendingFull || !state.last;
    pendingFull = false;
    if (doFull) update();
    else drawFigure();
  });
}
function scheduleUpdate() {
  queueRender(true);
}
function scheduleFigure() {
  queueRender(false);
}

// ---------- Auswahl und Markierung ----------

// Zeile → Element der Skizze. Die Karte „Träger“ hat keine Zeile je Element (L und E stehen in einer Zeile, I, A und
// das Eigengewicht haben kein Element in der Skizze): dort gilt nur das Feld L (fieldRef)
function rowRef(row) {
  const table = row && row.closest('table');
  const kind = table && table.id !== 'beamTable' && TABLE_KIND[table.id];
  return kind ? `${kind}:${row.dataset.index}` : null;
}

// Eingabefeld bzw. Stelle in den Tabellen → Element der Skizze: die Länge L gehört zum Trägerende (P:1)
function fieldRef(element) {
  if (!element || !element.closest) return null;
  if (element.closest('#beamTable')) return element.matches && element.matches('input[data-field="L"]') ? 'P:1' : null;
  return rowRef(element.closest('tr[data-index]'));
}

function findRow(ref) {
  const [kind, index] = String(ref).split(':');
  const id = Object.keys(TABLE_KIND).find((key) => TABLE_KIND[key] === kind);
  return id ? document.querySelector(`#${id} tr[data-index="${index}"]`) : null;
}

// Kurz aufleuchten lassen, was sich gegenüber before (Modell vor der Aktion) geändert hat (shared/flash.js, gleich wie
// StatiCulator Web): Zeilen der Lager und Lasten, in der Karte „Träger“ L (Trägerende), E, I, A, g, Eigengewicht, Profil
// Tabelle → Skizze: Elemente der Skizze aufploppen lassen (shared/flash.js). Die Skizze wird oft erst im nächsten Bild
// neu gezeichnet: dann dort noch einmal (drawFigure), aber nur kurz danach
let figurePop = null;
function popFigure(refs) {
  const list = refs.filter(Boolean);
  if (!list.length) return;
  figurePop = { refs: list, at: Date.now() };
  flashFigure($('figure'), list);
}

function flashChanges(before, options = {}) {
  // Lager ohne ihre Namen vergleichen: Beim Sortieren werden A, B, C … neu vergeben, das allein ist keine Änderung
  const unnamed = (model) => ({ ...model, supports: (model.supports || []).map(({ name, ...support }) => support) });
  const now = unnamed(state.model);
  const changed = changedItems(unnamed(before), now);
  const supportIndex = (s) => now.supports.indexOf(s);
  const beamTable = $('beamTable');
  const targets = [
    ...changed.supports.map((s) => findRow(`S:${supportIndex(s)}`)),
    ...changed.loads.map((l) => findRow(`L:${state.model.loads.indexOf(l)}`)),
  ];
  if (changed.axis.length) targets.push(beamTable.querySelector('input[data-field="L"]'));
  for (const key of changed.beam) {
    if (key === 'profile') targets.push(beamTable.querySelector('.profile-name'));
    else if (key === 'selfWeight') targets.push(beamTable.querySelector('label.self-weight'));
    else if (['E', 'I', 'A', 'g'].includes(key)) targets.push(beamTable.querySelector(`input[data-field="${key}"]`));
  }
  flash(targets, options);
  // figure: auch die Elemente der Skizze (Rückgängig/Wiederholen), nicht wenn die Änderung aus der Skizze kommt
  if (options.figure) {
    popFigure([
      ...changed.axis.map((p) => `P:${state.model.axis.indexOf(p)}`),
      ...changed.supports.map((x) => `S:${supportIndex(x)}`),
      ...changed.loads.map((l) => `L:${state.model.loads.indexOf(l)}`),
    ]);
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const HIGHLIGHTS = ['frame', 'color', 'glow', 'none'];

// Ein Achsabschnitt ("A:i") steht für seine beiden Endpunkte: die werden mit markiert und
// zeigen ihre Griffe zum Ziehen.
function expandRefs(refs) {
  const out = new Set(refs.filter(Boolean));
  for (const ref of refs) {
    if (!ref || !ref.startsWith('A:')) continue;
    const element = $('figure').querySelector(`[data-ref="${ref}"]:not(.touch-hit)`);
    const ends = element && element.getAttribute('data-ends');
    if (ends) ends.split(',').forEach((end) => out.add(end));
  }
  return out;
}

// Umgebendes Rechteck aller Teile eines Elements (Form, Pfeile, Beschriftungen).
function refBox(svg, ref) {
  let box = null;
  svg.querySelectorAll(`[data-ref="${ref}"]:not(.touch-hit)`).forEach((element) => {
    const b = element.getBBox();
    if (!b.width && !b.height) return;
    box = box
      ? { x1: Math.min(box.x1, b.x), y1: Math.min(box.y1, b.y), x2: Math.max(box.x2, b.x + b.width), y2: Math.max(box.y2, b.y + b.height) }
      : { x1: b.x, y1: b.y, x2: b.x + b.width, y2: b.y + b.height };
  });
  return box;
}

// Ziehschlüssel (data-drag) zu einem Element: Lager, Achspunkt, Einzel- oder Streckenlast.
function dragKey(ref) {
  const [kind, index] = String(ref).split(':');
  if (kind === 'S' || kind === 'P') return ref;
  if (kind === 'A') {
    const element = $('figure').querySelector(`[data-ref="${ref}"]:not(.touch-hit)`);
    const ends = element ? (element.getAttribute('data-ends') || '').split(',').map((e) => e.split(':')[1]) : [];
    return ends.length === 2 ? `Am:${ends[0]}:${ends[1]}` : null;
  }
  if (kind !== 'L') return null;
  const load = state.model.loads[Number(index)];
  if (!load) return null;
  return `${load.kind === 'q' ? 'q' : 'F'}:${index}`;
}

// Unsichtbare Griffflächen unter gewählten Elementen: Wer irgendwo in den Auswahlrahmen greift,
// zieht das Element. Sie liegen unter den Formen, damit andere Elemente anwählbar bleiben.
function drawSelectionHits(svg) {
  const old = svg.querySelector('.hit-layer');
  if (old) old.remove();
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', 'hit-layer');
  for (const ref of state.selection) {
    if (!dragKey(ref)) continue;
    const box = refBox(svg, ref);
    if (!box) continue;
    const rect = document.createElementNS(SVG_NS, 'rect');
    const pad = 4;
    Object.entries({ x: box.x1 - pad, y: box.y1 - pad, width: box.x2 - box.x1 + 2 * pad, height: box.y2 - box.y1 + 2 * pad, fill: 'transparent', class: 'sel-hit', 'data-hit-ref': ref })
      .forEach(([key, value]) => rect.setAttribute(key, String(value)));
    layer.appendChild(rect);
  }
  const anchor = svg.querySelector(':scope > .touch-layer') || svg.querySelector(':scope > g.grid') || svg.querySelector(':scope > defs');
  if (anchor) anchor.after(layer);
  else svg.prepend(layer);
}

// Am Handy (grober Zeiger): unsichtbare Tippflächen von mindestens 44 × 44 px um alles, was sich ziehen lässt
// (Lager, Lastpfeil, Streckenlast, Trägerende, Griffe). Sie liegen unter den Formen: Wer ein Element direkt trifft,
// bekommt dieses, die Fläche fängt nur das Tippen knapp daneben. Beim Ziehen nicht neu (jedes Bild).
const COARSE = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
const TOUCH_TARGET = 44;

function drawTouchHits(svg) {
  if (!COARSE || !COARSE.matches || drag || svg.querySelector(':scope > .touch-layer')) return;
  const width = svg.getBoundingClientRect().width;
  const viewBox = svg.viewBox && svg.viewBox.baseVal;
  if (!width || !viewBox || !viewBox.width) return;
  const size = (TOUCH_TARGET * viewBox.width) / width;
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', 'touch-layer');
  // Griffe (nur am gewählten Element) zuletzt, damit sie vor den Nachbarn liegen
  const elements = [...svg.querySelectorAll('[data-drag]')].sort((a, b) => Number(a.matches('.grip-node, .grip-mid, .vertex, .edge')) - Number(b.matches('.grip-node, .grip-mid, .vertex, .edge')));
  for (const element of elements) {
    let box;
    try {
      box = element.getBBox();
    } catch (error) {
      continue;
    }
    const w = Math.max(box.width, size);
    const h = Math.max(box.height, size);
    const rect = document.createElementNS(SVG_NS, 'rect');
    const grip = element.matches('.grip-node, .grip-mid');
    Object.entries({
      x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - h / 2, width: w, height: h, fill: 'transparent',
      class: grip ? 'touch-hit grip-hit' : 'touch-hit', 'data-drag': element.dataset.drag, 'data-ref': element.dataset.ref,
    }).forEach(([key, value]) => rect.setAttribute(key, String(value)));
    layer.appendChild(rect);
  }
  const anchor = svg.querySelector(':scope > g.grid') || svg.querySelector(':scope > defs');
  if (anchor) anchor.after(layer);
  else svg.prepend(layer);
}

// Variante „Rahmen“: gestrichelter Auswahlrahmen mit Eckpunkten um alle Teile des Elements.
function drawFrames(svg) {
  const old = svg.querySelector('.hl-layer');
  if (old) old.remove();
  if (state.view.highlight !== 'frame') return;
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', 'hl-layer');
  const shape = (tag, attrs) => {
    const element = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
    layer.appendChild(element);
  };
  const frame = (ref, selected) => {
    const box = refBox(svg, ref);
    if (!box) return;
    const pad = 4;
    const x = Math.round(box.x1 - pad) + 0.5;
    const y = Math.round(box.y1 - pad) + 0.5;
    const w = Math.round(box.x2 - box.x1 + 2 * pad);
    const h = Math.round(box.y2 - box.y1 + 2 * pad);
    shape('rect', { x, y, width: w, height: h, rx: 3, class: selected ? 'hl-frame-sel' : 'hl-frame-hover' });
  };
  state.selection.forEach((ref) => frame(ref, true));
  if (state.hover && !state.selection.includes(state.hover)) frame(state.hover, false);
  // Hinter Formen und Beschriftungen legen: der weisse Rand der Schrift deckt die Rahmenlinie ab,
  // so überdeckt der Rahmen nie Text. Direkt über Raster und Griffflächen.
  const anchor = svg.querySelector(':scope > .hit-layer') || svg.querySelector(':scope > g.grid') || svg.querySelector(':scope > defs');
  if (anchor) anchor.after(layer);
  else svg.prepend(layer);
}

// Markiert Hover und Auswahl in der Skizze und in den Eingabetabellen.
function applyHighlight() {
  const figure = $('figure');
  const selected = expandRefs(state.selection);
  const hovered = state.hover ? expandRefs([state.hover]) : new Set();
  figure.dataset.hl = state.view.highlight;
  figure.dataset.dim = state.view.dim ? '1' : '0';
  // abgeblendet wird nur, wenn die Auswahl auch ein Element der Skizze trifft (sonst wäre alles abgeblendet)
  let anySelected = false;
  let anyHovered = false;
  figure.querySelectorAll('[data-ref]').forEach((element) => {
    const ref = element.getAttribute('data-ref');
    const isSelected = selected.has(ref);
    element.classList.toggle('hl-sel', isSelected);
    element.classList.toggle('hl-hover', hovered.has(ref) && !isSelected);
    anySelected = anySelected || isSelected;
    anyHovered = anyHovered || hovered.has(ref);
  });
  const svg = figure.querySelector('svg');
  if (svg) {
    svg.classList.toggle('has-sel', anySelected);
    // Abblenden beim Überfahren nur von der Tabelle aus; in der Skizze selbst würde es beim Bewegen flackern
    svg.classList.toggle('has-hover', anyHovered && state.hoverSource === 'table');
    drawSelectionHits(svg);
    drawTouchHits(svg);
    drawFrames(svg);
  }
  document.querySelectorAll('.inputs tr[data-index]').forEach((row) => {
    const ref = rowRef(row);
    row.classList.toggle('row-sel', selected.has(ref));
    row.classList.toggle('row-hover', hovered.has(ref));
  });
  // Platz bleibt immer reserviert, damit die Skizze beim Anwählen nicht springt
  $('selectionHint').classList.toggle('is-hidden', !anySelected);
}

function setHover(ref, source = 'figure') {
  if (ref === state.hover && source === state.hoverSource) return;
  state.hover = ref;
  state.hoverSource = ref ? source : '';
  applyHighlight();
}

// Neue Auswahl: die Skizze wird neu gezeichnet, weil sich die Vermassung danach richtet.
function setSelection(list, source) {
  const next = [...new Set(list.filter(Boolean))];
  state.selectionSource = next.length ? source : '';
  if (next.length === state.selection.length && next.every((ref, i) => ref === state.selection[i])) return;
  state.selection = next;
  announceSelection();
  scheduleFigure();
}

// Satz zur Auswahl für Bildschirmleser (Live-Zeile #figureStatus unter der Skizze, BS2-7, wie StatiCulator SC2-18):
// „Lager B, Loslager, x = 6.5 m“, „F1 = 30 kN nach unten, x = 4 m“, „Trägerende, x = 6 m“. Mehrere: „3 Elemente gewählt“.
const DIR_TEXT = { down: 'nach unten', up: 'nach oben' };

function selectionText(list) {
  if (!list.length) return '';
  if (list.length > 1) return tr`${list.length} Elemente gewählt`;
  const m = (value) => length(value, state.decimals);
  const [kind, indexText] = String(list[0]).split(':');
  const index = Number(indexText);
  if (kind === 'S') {
    const s = state.model.supports[index];
    if (!s) return '';
    const z = Number.isFinite(s.z) ? `, z = ${m(s.z)} m` : '';
    return `${tr`Lager ${s.name}`}, ${t(SUPPORT_TEXT[s.type] || '')}, x = ${m(s.x)} m${z}`;
  }
  if (kind === 'L') {
    const l = state.model.loads[index];
    if (!l) return '';
    const name = (l.name || '').trim() || autoLabels()[index];
    const dir = DIR_TEXT[l.dir] ? ` ${t(DIR_TEXT[l.dir])}` : '';
    if (l.kind === 'q') {
      const end = Number.isFinite(l.value2) ? ` … ${plain(l.value2)}` : '';
      return `${name} = ${plain(l.value)}${end} kN/m${dir}, ${tr`von x = ${m(l.x1)} bis ${m(l.x2)} m`}`;
    }
    const z = Number.isFinite(l.z) ? `, z = ${m(l.z)} m` : '';
    return `${name} = ${plain(l.value)} kN${dir}, x = ${m(l.x)} m${z}`;
  }
  // BeamSmith: der Träger (A) und sein Ende (P) – die Länge ändert sich mit dem Trägerende
  if (kind === 'P') {
    const p = state.model.axis[index];
    return p ? tr`Trägerende, x = ${m(p.x)} m` : '';
  }
  if (kind === 'A') {
    const end = state.model.axis[state.model.axis.length - 1];
    return end && Number.isFinite(end.x) ? tr`Träger, L = ${m(end.x)} m` : '';
  }
  return '';
}

function announceSelection() {
  const status = $('figureStatus');
  if (status) status.textContent = selectionText(state.selection);
}

function clearSelection() {
  state.selection = [];
  state.selectionSource = '';
  state.hover = null;
}

// Zeigt die Tabellenzeile zur Auswahl in der Eingabespalte, ohne die Seite zu verschieben.
function revealRow(ref) {
  const row = findRow(ref);
  const box = document.querySelector('.inputs');
  if (!row || !box || box.scrollHeight <= box.clientHeight + 1) return;
  const rowBox = row.getBoundingClientRect();
  const view = box.getBoundingClientRect();
  const z = pageZoom();
  if (rowBox.top < view.top) box.scrollTop -= (view.top - rowBox.top + 10) / z;
  else if (rowBox.bottom > view.bottom) box.scrollTop += (rowBox.bottom - view.bottom + 10) / z;
}

function figurePointerDown(event) {
  if (event.button !== 0) return;
  // Ein Feld ausserhalb der Skizze (Beispiel, Titel, Haken, Tabelle, Mass-Editor …) verliert den Fokus wie bei jedem
  // Klick daneben. startDrag verhindert das Standardverhalten (preventDefault): sonst blieb der Fokus im Feld, und
  // Strg+Z, Strg+Y und die Pfeiltasten gingen nach dem Ziehen ins Feld statt an die Skizze.
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === 'function' && !$('figure').contains(active)) {
    const model = state.model;
    const order = model.supports.slice();
    active.blur();
    // Das Verlassen eines Lagefelds bzw. des Mass-Editors kann die Lager neu ordnen (change): dann passen die Verweise
    // dieser Skizze nicht mehr, also hier nicht wählen und nicht ziehen
    if (state.model !== model || model.supports.length !== order.length || model.supports.some((s, i) => s !== order[i])) {
      event.preventDefault();
      return;
    }
  }
  // Fokus in die Skizze (startDrag verhindert den gewöhnlichen Fokus): Entf und Pfeiltasten wirken nur dort
  // (ohne Fokusrahmen: der gehört zur Tastatur)
  if (!$('figure').contains(document.activeElement)) {
    $('figure').classList.add('pointer-focus');
    $('figure').focus({ preventScroll: true, focusVisible: false });
  }
  // Blaues Mass: wird beim Klick bearbeitet (click-Handler), Auswahl bleibt bestehen
  const dim = event.target.closest('[data-dim]');
  if (dim && (dim.dataset.a || dim.dataset.b)) return;
  // Legende „Drehpunkt (DP): Lager …“ wechselt den Drehpunkt
  if (event.target.closest('[data-pivot-toggle]')) {
    togglePivot();
    event.preventDefault();
    return;
  }
  // Treffer auf ein Element, sonst auf die Grifffläche (Auswahlrahmen) eines gewählten Elements
  const selectionBefore = state.selection.slice();
  const target = event.target.closest('[data-ref]');
  const hit = event.target.closest('[data-hit-ref]');
  const ref = target ? target.getAttribute('data-ref') : hit ? hit.getAttribute('data-hit-ref') : null;
  const multi = event.ctrlKey || event.metaKey;
  if (multi) {
    if (ref) setSelection(state.selection.includes(ref) ? state.selection.filter((item) => item !== ref) : [...state.selection, ref], 'figure');
  } else if (!ref) {
    setSelection([], 'figure');
  } else if (!state.selection.includes(ref) && !expandRefs(state.selection).has(ref)) {
    setSelection([ref], 'figure');
  } else {
    // gehört zur Auswahl (z. B. Endecke eines gewählten Abschnitts): Auswahl bleibt, damit Griffe und Spur bleiben
    state.selectionSource = 'figure';
  }
  if (ref) revealRow(ref);
  // Ziehen am Element selbst, an seiner Beschriftung oder irgendwo in seinem Auswahlrahmen
  const handle = event.target.closest('[data-drag]');
  startDrag(event, handle ? handle.dataset.drag : ref && !multi ? dragKey(ref) : null);
  if (drag && drag.touch) drag.selectionBefore = selectionBefore;
}

// ---------- Ziehen mit der Maus ----------

let drag = null;

function axisXRange() {
  const xs = state.model.axis.map((p) => p.x).filter((x) => Number.isFinite(x));
  if (!xs.length) return { min: -Infinity, max: Infinity };
  return { min: Math.min(...xs), max: Math.max(...xs) };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Ziehschlüssel: S/F/q/q1/q2/P wie bisher, dazu die Griffe am gewählten Stab:
// Sn/Fn = Endgriff (Lager- bzw. Lastpunkt am Ende von Stütze, Hänger, Stiel), Sm/Fm = Mittelgriff
// (Stab waagrecht verschieben), Am:a:b = Mittelgriff eines Achsabschnitts (ganzen Abschnitt verschieben).
function axisPointsValid() {
  return state.model.axis.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
}

function axisZModel(x) {
  return axisZAt(axisPointsValid(), x);
}

// Lager und Lasten, die an Achsknoten hängen (between: auch dazwischen, beim Verschieben eines
// ganzen Abschnitts). Sie wandern mit; ein Lager an einer Stütze behält seine Stützenlänge.
function attachedTo(nodeIndices, between) {
  const xs = nodeIndices.map((i) => state.model.axis[i] && state.model.axis[i].x).filter(Number.isFinite);
  if (!xs.length) return { supports: [], loads: [] };
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const hit = (x) => Number.isFinite(x) && (between ? x >= lo - 1e-6 && x <= hi + 1e-6 : xs.some((v) => Math.abs(v - x) < 1e-6));
  return {
    supports: state.model.supports.map((s, i) => ({ i, x: s.x, z: s.z })).filter((s) => hit(s.x)),
    loads: state.model.loads.map((l, i) => ({ i, x: l.x, z: l.z, x1: l.x1, x2: l.x2 }))
      .filter((l) => (state.model.loads[l.i].kind === 'q' ? hit(l.x1) || hit(l.x2) : hit(l.x))),
    hit,
  };
}

function moveAttached(attached, deltaX, deltaZ) {
  if (!attached) return;
  for (const s of attached.supports) {
    const support = state.model.supports[s.i];
    support.x = roundMm(s.x + deltaX);
    if (Number.isFinite(s.z)) support.z = roundMm(s.z + deltaZ);
  }
  for (const l of attached.loads) {
    const load = state.model.loads[l.i];
    if (load.kind === 'q') {
      if (attached.hit(l.x1)) load.x1 = roundMm(l.x1 + deltaX);
      if (attached.hit(l.x2)) load.x2 = roundMm(l.x2 + deltaX);
    } else {
      load.x = roundMm(l.x + deltaX);
      if (Number.isFinite(l.z)) load.z = roundMm(l.z + deltaZ);
    }
  }
}

// Anderes Ende eines gewählten Achsabschnitts, an dem der Achspunkt index hängt (für die Spurführung)
function selectedSegmentOther(index) {
  const svg = $('figure').querySelector('svg');
  for (const ref of state.selection) {
    if (!ref.startsWith('A:') || !svg) continue;
    const element = svg.querySelector(`[data-ref="${ref}"]:not(.touch-hit)`);
    const ends = element ? (element.getAttribute('data-ends') || '').split(',').map((e) => Number(e.split(':')[1])) : [];
    if (ends.length === 2 && ends.includes(index)) return ends[0] === index ? ends[1] : ends[0];
  }
  return null;
}

// Schatten der alten Lage: Kopie der gewählten Formen (ohne Beschriftungen und Griffe), gestrichelt
function captureGhost(refs) {
  const svg = $('figure').querySelector('svg');
  if (!svg) return '';
  const wanted = expandRefs(refs);
  const parts = [];
  svg.querySelectorAll('[data-ref]').forEach((element) => {
    if (!wanted.has(element.getAttribute('data-ref'))) return;
    if (element.matches('.lbl, .vertex, .grip-node, .grip-mid, .edge, .touch-hit')) return;
    parts.push(element.outerHTML);
  });
  return parts.join('').replace(/ data-(ref|drag|ends)="[^"]*"/g, '').replace(/ class="[^"]*"/g, '');
}

function startDrag(event, key) {
  if (!key || event.button !== 0 || !state.layout) return;
  // Ziehen in der Skizze beendet das Tippen der Länge (das Feld behält beim Ziehen den Fokus)
  spanBase = null;
  const [kind, indexText, extraText] = key.split(':');
  const index = Number(indexText);
  const svg = $('figure').querySelector('svg');
  if (!svg) return;
  let item;
  if (kind === 'S' || kind === 'Sn' || kind === 'Sm') item = state.model.supports[index];
  else if (kind === 'P' || kind === 'Am') item = state.model.axis[index];
  else item = state.model.loads[index];
  if (!item) return;
  // Streckenlast mit „von > bis“: erst ordnen, sonst passen die Griffe (links = von) nicht zum Modell
  if (item.kind === 'q' && Number.isFinite(item.x1) && Number.isFinite(item.x2) && item.x1 > item.x2) {
    [item.x1, item.x2] = [item.x2, item.x1];
    // Trapezlast: die Werte gehören zu ihren Enden und wandern mit (sonst wäre die Last gespiegelt)
    if (Number.isFinite(item.value2)) {
      [item.value, item.value2] = [item.value2, item.value];
      Object.assign(item, positiveLoad(item));
    }
  }
  const ghostRefs = state.selection.length ? state.selection : [];
  drag = {
    kind,
    index,
    // Massstab und Lage der Skizze bleiben beim Ziehen fest, damit der Punkt dem Zeiger folgt
    layout: state.layout,
    top: state.top,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    unitsPerPixel: state.layout.width / svg.getBoundingClientRect().width,
    scale: state.layout.scale,
    start: clone(item),
    snapshot: clone(state.model),
    ghost: captureGhost(ghostRefs),
    moved: false,
    // Finger oder Stift: ein Wisch rollt die Seite und verändert nie das System. Gezogen wird erst, wenn die
    // Bewegung überwiegend waagrecht beginnt; senkrecht (Höhe z) erst nach langem Drücken. Griffe am gewählten
    // Element (Quadrat, Kreis) sind gezielt getroffen und ziehen sofort in jede Richtung (BS2-3).
    touch: event.pointerType === 'touch' || event.pointerType === 'pen',
    grip: !!(event.target.closest && event.target.closest('.grip-node, .grip-mid, .grip-hit')),
    longPress: false,
  };
  if (drag.touch && !drag.grip) {
    const current = drag;
    drag.pressTimer = setTimeout(() => {
      if (drag !== current || current.moved) return;
      current.longPress = true;
      $('figure').classList.add('drag-armed');
    }, LONG_PRESS_MS);
  }
  // Endgriff von Stütze, Hänger oder Stiel: Knoten am Stabende, Spur entlang der (senkrechten) Stabachse
  if (kind === 'Sn' || kind === 'Fn') {
    const axisZ = axisZModel(item.x);
    const z0 = Number.isFinite(item.z) ? item.z : axisZ;
    if (Number.isFinite(axisZ) && Number.isFinite(z0)) {
      const dir = Math.abs(z0 - axisZ) > 1e-9 ? Math.sign(z0 - axisZ) : -1;
      drag.node = { x: item.x, z: z0 };
      drag.track = { fx: item.x, fz: axisZ, ux: 0, uz: dir, length: Math.abs(z0 - axisZ) };
    }
  }
  // Achsecke: hängt sie an einem gewählten Abschnitt, Spur entlang dieses Abschnitts (Länge ändern)
  if (kind === 'P') {
    drag.node = { x: item.x, z: item.z };
    const other = selectedSegmentOther(index);
    const fixed = other !== null ? state.model.axis[other] : null;
    if (fixed && Number.isFinite(fixed.x) && Number.isFinite(fixed.z)) {
      const length = Math.hypot(item.x - fixed.x, item.z - fixed.z);
      if (length > 1e-9) drag.track = { fx: fixed.x, fz: fixed.z, ux: (item.x - fixed.x) / length, uz: (item.z - fixed.z) / length, length };
    }
    drag.attached = attachedTo([index], false);
  }
  // Ganzer Achsabschnitt: beide Knoten samt allem, was darauf steht
  if (kind === 'Am') {
    drag.extra = Number(extraText);
    const other = state.model.axis[drag.extra];
    if (!other) { drag = null; return; }
    drag.nodes = [{ i: index, x: item.x, z: item.z }, { i: drag.extra, x: other.x, z: other.z }];
    drag.attached = attachedTo([index, drag.extra], true);
  }
  try {
    $('figure').setPointerCapture(event.pointerId);
  } catch (error) {
    // ohne Capture weiterziehen (z. B. synthetische Ereignisse)
  }
  svg.classList.add('dragging');
  event.preventDefault();
}

const SNAP_PIXELS = 9;
// Finger: so weit (px) darf er sich bewegen, bevor die Richtung feststeht; so lange (ms) drücken für „frei ziehen“
const TOUCH_SLOP = 10;
const LONG_PRESS_MS = 350;

function roundMm(value) {
  return Math.round(value * 1000) / 1000;
}

function snapToGrid(value) {
  const step = state.view.step;
  return roundMm(Math.round(value / step) * step);
}

// Was gerade gezogen wird, rastet nicht an sich selbst ein.
function dragExcludes(target) {
  const supports = ['S', 'Sn', 'Sm'].includes(target.kind) ? [target.index] : [];
  const loads = ['F', 'Fn', 'Fm', 'q', 'q1', 'q2'].includes(target.kind) ? [target.index] : [];
  const axis = target.kind === 'P' ? [target.index] : target.kind === 'Am' ? [target.index, target.extra] : [];
  if (target.attached) {
    target.attached.supports.forEach((s) => supports.push(s.i));
    target.attached.loads.forEach((l) => loads.push(l.i));
  }
  return { supports, loads, axis };
}

// x-Stellen, an denen ein gezogenes Element einrasten kann (ohne das Element selbst).
function snapTargetsX(exclude) {
  const ex = dragExcludes(exclude);
  const xs = [];
  const add = (x) => { if (Number.isFinite(x)) xs.push(x); };
  state.model.axis.forEach((p, i) => { if (!ex.axis.includes(i)) add(p.x); });
  state.model.supports.forEach((s, i) => { if (!ex.supports.includes(i)) add(s.x); });
  state.model.loads.forEach((l, i) => {
    if (ex.loads.includes(i)) return;
    if (l.kind === 'q') { add(l.x1); add(l.x2); } else add(l.x);
  });
  return xs;
}

function snapTargetsZ(exclude) {
  const ex = dragExcludes(exclude);
  const zs = [];
  state.model.axis.forEach((p, i) => { if (!ex.axis.includes(i) && Number.isFinite(p.z)) zs.push(p.z); });
  state.model.supports.forEach((s, i) => { if (!ex.supports.includes(i) && Number.isFinite(s.z)) zs.push(s.z); });
  state.model.loads.forEach((l, i) => { if (!ex.loads.includes(i) && Number.isFinite(l.z)) zs.push(l.z); });
  return zs;
}

// Rastet einen Wert ein: zuerst an einem nahen Punkt (Hilfslinie), sonst am Raster.
function snapCoordinate(raw, targets, free) {
  if (free || !state.view.snap) return { value: roundMm(raw), guide: null };
  if (state.view.snapPoints) {
    const tolerance = SNAP_PIXELS * drag.unitsPerPixel / drag.scale;
    let best = null;
    for (const t of targets) {
      const distance = Math.abs(t - raw);
      if (distance <= tolerance && (!best || distance < best.distance)) best = { value: t, distance };
    }
    if (best) return { value: roundMm(best.value), guide: best.value };
  }
  return { value: snapToGrid(raw), guide: null };
}

const signed = (value) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`;

function moveDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  let dx = ((event.clientX - drag.startX) * drag.unitsPerPixel) / drag.scale;
  let dz = (-(event.clientY - drag.startY) * drag.unitsPerPixel) / drag.scale;
  const anyDirection = !drag.touch || drag.grip || drag.longPress;
  if (!drag.moved) {
    const ax = Math.abs(event.clientX - drag.startX);
    const ay = Math.abs(event.clientY - drag.startY);
    if (Math.hypot(ax, ay) < (anyDirection ? 3 : TOUCH_SLOP)) return;
    // Finger beginnt überwiegend senkrecht: Das ist Rollen der Seite, kein Ziehen
    if (!anyDirection && ay > ax) {
      touchScrolled();
      return;
    }
    clearTimeout(drag.pressTimer);
  }
  drag.moved = true;
  // am Handy ohne langes Drücken nur waagrecht (die Höhe z bleibt)
  if (!anyDirection) dz = 0;
  // Umschalttaste: nur waagrecht oder senkrecht. Alt: ohne Einrasten.
  if (event.shiftKey) {
    if (Math.abs(dx) >= Math.abs(dz)) dz = 0;
    else dx = 0;
  }
  const free = event.altKey;
  const range = axisXRange();
  const s = drag.start;
  const targets = snapTargetsX(drag);
  let guide = null;
  let info = '';
  const snapX = (raw) => {
    const snapped = snapCoordinate(raw, targets, free);
    if (snapped.guide !== null) guide = { ...(guide || {}), x: snapped.guide };
    return snapped.value;
  };
  const snapZ = (raw, extra = []) => {
    const snapped = snapCoordinate(raw, [...snapTargetsZ(drag), ...extra].filter(Number.isFinite), free);
    if (snapped.guide !== null) guide = { ...(guide || {}), z: snapped.guide };
    return snapped.value;
  };
  // Höhe z (Lager an Stütze/Hänger, Horizontallast am Stiel): erst ab 8 px senkrechter Bewegung,
  // damit waagrechtes Ziehen nichts verstellt. Rastet an Achse, Lagern und Achspunkten; zurück
  // auf der Achse wird z wieder leer („Achse“).
  const dragHeight = (item) => {
    if (!drag.zActive && Math.abs(event.clientY - drag.startY) > 8 && dz !== 0) drag.zActive = true;
    if (!drag.zActive) return;
    const startZ = Number.isFinite(s.z) ? s.z : axisZModel(s.x);
    if (!Number.isFinite(startZ)) return;
    const axisHere = axisZModel(item.x);
    const value = snapZ(startZ + dz, [axisHere]);
    item.z = Number.isFinite(axisHere) && Math.abs(value - axisHere) < 1e-6 ? null : value;
  };
  // Knoten am Stabende: nahe der Stabachse (< 10 px daneben) ändert sich nur die Länge, sonst frei
  const moveNode = (node) => {
    let x = node.x + dx;
    let z = node.z + dz;
    const t = drag.track;
    if (t) {
      const vx = x - t.fx;
      const vz = z - t.fz;
      const along = vx * t.ux + vz * t.uz;
      const offPixels = (Math.abs(-vx * t.uz + vz * t.ux) * drag.scale) / drag.unitsPerPixel;
      if (offPixels < 10) {
        const length = free || !state.view.snap ? roundMm(along) : snapToGrid(along);
        info = `L = ${Math.abs(length).toFixed(2)} m (${signed(Math.abs(length) - t.length)})`;
        return { x: roundMm(t.fx + t.ux * length), z: roundMm(t.fz + t.uz * length), tracked: true };
      }
    }
    x = snapX(x);
    z = snapZ(z);
    info = `Δx = ${signed(x - node.x)} m  ·  Δz = ${signed(z - node.z)} m`;
    return { x, z, tracked: false };
  };
  switch (drag.kind) {
    case 'S': {
      const support = state.model.supports[drag.index];
      support.x = clamp(snapX(s.x + dx), range.min, range.max);
      // Einspannung nur an einem Trägerende: zum näheren Ende springen
      if (support.type === 'einspannung') support.x = s.x + dx < (range.min + range.max) / 2 ? range.min : range.max;
      // nach unten bzw. oben ziehen: Stützenfuss bzw. Hänger (wie StatiCulator Web), zurück auf die Achse = keine Stütze
      else dragHeight(support);
      info = `Δx = ${signed(support.x - s.x)} m`;
      break;
    }
    case 'F': {
      const load = state.model.loads[drag.index];
      load.x = clamp(snapX(s.x + dx), range.min, range.max);
      info = `Δx = ${signed(load.x - s.x)} m`;
      break;
    }
    case 'Sn':
    case 'Fn': {
      if (!drag.node) return;
      const item = drag.kind === 'Sn' ? state.model.supports[drag.index] : state.model.loads[drag.index];
      const next = moveNode(drag.node);
      item.x = clamp(next.x, range.min, range.max);
      const axisHere = axisZModel(item.x);
      item.z = Number.isFinite(axisHere) && Math.abs(next.z - axisHere) < 1e-6 ? null : next.z;
      break;
    }
    case 'Sm':
    case 'Fm': {
      // ganze Stütze bzw. ganzer Stiel: waagrecht verschieben, oben bleibt er an der Achse
      const item = drag.kind === 'Sm' ? state.model.supports[drag.index] : state.model.loads[drag.index];
      item.x = clamp(snapX(s.x + dx), range.min, range.max);
      info = `Δx = ${signed(item.x - s.x)} m`;
      break;
    }
    case 'q': {
      // Der ganze Block rastet mit seinem linken oder rechten Ende ein, je nachdem was näher liegt.
      const length = s.x2 - s.x1;
      const left = snapCoordinate(s.x1 + dx, targets, free);
      const right = snapCoordinate(s.x2 + dx, targets, free);
      let x1 = left.value;
      guide = left.guide !== null ? { x: left.guide } : null;
      if (right.guide !== null && (left.guide === null || Math.abs(right.guide - (s.x2 + dx)) < Math.abs(left.guide - (s.x1 + dx)))) {
        x1 = roundMm(right.value - length);
        guide = { x: right.guide };
      }
      x1 = clamp(x1, range.min, range.max - length);
      state.model.loads[drag.index].x1 = x1;
      state.model.loads[drag.index].x2 = roundMm(x1 + length);
      info = `Δx = ${signed(x1 - s.x1)} m`;
      break;
    }
    case 'q1':
      state.model.loads[drag.index].x1 = clamp(snapX(s.x1 + dx), range.min, s.x2 - 0.01);
      info = `L = ${(s.x2 - state.model.loads[drag.index].x1).toFixed(2)} m`;
      break;
    case 'q2':
      state.model.loads[drag.index].x2 = clamp(snapX(s.x2 + dx), s.x1 + 0.01, range.max);
      info = `L = ${(state.model.loads[drag.index].x2 - s.x1).toFixed(2)} m`;
      break;
    case 'P': {
      // Trägerende: nur die Länge ändert sich; Lager und Lasten am Ende wandern mit
      if (drag.index !== 1) return;
      const point = state.model.axis[1];
      const x = Math.max(0.1, snapX(drag.node.x + dx));
      point.x = x;
      point.z = 0;
      moveAttached(drag.attached, x - drag.node.x, 0);
      info = `L = ${x.toFixed(2)} m (${signed(x - drag.node.x)})`;
      break;
    }
    case 'Am': {
      // ganzen Abschnitt verschieben: der erste Knoten rastet ein, der zweite folgt
      const [n0, n1] = drag.nodes;
      const x0 = snapX(n0.x + dx);
      const z0 = snapZ(n0.z + dz);
      const deltaX = x0 - n0.x;
      const deltaZ = z0 - n0.z;
      Object.assign(state.model.axis[n0.i], { x: roundMm(n0.x + deltaX), z: roundMm(n0.z + deltaZ) });
      Object.assign(state.model.axis[n1.i], { x: roundMm(n1.x + deltaX), z: roundMm(n1.z + deltaZ) });
      moveAttached(drag.attached, deltaX, deltaZ);
      info = `Δx = ${signed(deltaX)} m  ·  Δz = ${signed(deltaZ)} m`;
      break;
    }
    default:
      return;
  }
  state.guide = guide;
  state.dragInfo = info;
  state.exampleId = '';
  scheduleUpdate();
}

// Hat das Ziehen ein Lager von der Achse genommen (Hänger oder Stütze)? Dann immer sagen, was geschah (BS2-3).
function supportLeftAxis(target) {
  if (target.kind !== 'S' && target.kind !== 'Sn') return '';
  const support = state.model.supports[target.index];
  if (!support) return '';
  const onAxis = (item) => {
    const axisZ = axisZModel(item.x);
    return !Number.isFinite(item.z) || !Number.isFinite(axisZ) || Math.abs(item.z - axisZ) < 1e-6;
  };
  if (!onAxis(target.start) || onAxis(support)) return '';
  const z = support.z.toFixed(2).replace('-', '−');
  const name = support.name || '';
  return support.z > axisZModel(support.x)
    ? tr`Lager ${name} ist jetzt ein Hänger (z = ${z} m) – ↶ holt es zurück.`
    : tr`Lager ${name} steht jetzt auf einer Stütze (z = ${z} m) – ↶ holt es zurück.`;
}

function endDrag(event) {
  if (!drag || (event && event.pointerId !== drag.pointerId)) return;
  removeGhost();
  const moved = drag.moved;
  const before = drag.snapshot;
  // die letzte Bewegung ist evtl. noch nicht gerechnet (nächstes Bild): jetzt mit dem Stand vor dem Ziehen
  if (moved && (drag.kind === 'P' || drag.kind === 'Am')) state.spanMoved = keepOnBeam();
  const leftAxis = moved ? supportLeftAxis(drag) : '';
  clearTimeout(drag.pressTimer);
  drag = null;
  state.guide = null;
  state.dragInfo = '';
  $('figure').classList.remove('drag-armed');
  const svg = $('figure').querySelector('svg');
  if (svg) svg.classList.remove('dragging');
  if (moved && state.spanMoved && state.spanMoved.length) toast(spanMessage(state.spanMoved), 5000);
  else if (leftAxis) toast(leftAxis, 6000);
  if (moved) {
    $('exampleSelect').value = '';
    if (sortSupports()) renderPivotSelect();
    renderBeamTable();
    renderSupportTable();
    renderLoadTable();
    // was in der Skizze verschoben wurde (auch mitgenommene Lasten), leuchtet in den Tabellen kurz auf
    flashChanges(before);
    scheduleUpdate();
  }
}

// Pfeiltasten: gewählte Elemente um (dx, dz) verschieben; Achsknoten nehmen ihre Lager und Lasten mit.
// Pfeiltasten am Trägerende bzw. an Achspunkten: eine Serie von Schritten rechnet wie das Ziehen vom Stand
// davor aus, damit abgeschnittene Lasten beim Zurückgehen wieder ganz sind. Jede andere Änderung beginnt eine
// neue Serie.
function nudgeSelection(dx, dz) {
  const before = clone(state.model);
  nudgeSteps(dx, dz);
  flashChanges(before);
  announceSelection();
}

function nudgeSteps(dx, dz) {
  const axisMove = state.selection.some((ref) => ref.startsWith('P:') || ref.startsWith('A:'));
  if (!axisMove) {
    nudgeSeries = null;
    nudgeApply(dx, dz);
    return;
  }
  const key = state.selection.join(',');
  const same = nudgeSeries && nudgeSeries.model === state.model && nudgeSeries.key === key && nudgeSeries.after === JSON.stringify(state.model);
  if (!same) nudgeSeries = { model: state.model, key, base: clone(state.model), dx: 0, dz: 0, after: null };
  nudgeSeries.dx = roundMm(nudgeSeries.dx + dx);
  nudgeSeries.dz = roundMm(nudgeSeries.dz + (dz || 0));
  const base = nudgeSeries.base;
  base.axis.forEach((p, i) => { if (state.model.axis[i]) Object.assign(state.model.axis[i], { x: p.x, z: p.z }); });
  restoreFrom(state.model, base);
  nudgeApply(nudgeSeries.dx, nudgeSeries.dz, base);
}

function nudgeApply(dx, dz, base = null) {
  // BeamSmith: gerader Träger, Lasten und Achse nur waagrecht; ein Lager (ausser der Einspannung) auch in der Höhe:
  // nach unten Stützenfuss, nach oben Hänger (wie StatiCulator Web)
  const dzSupport = dz || 0;
  dz = 0;
  if (!dx && !dzSupport && !base) return;
  const svg = $('figure').querySelector('svg');
  const moveZ = (item, step = dz) => {
    if (!step) return;
    const axisHere = axisZModel(item.x);
    const start = Number.isFinite(item.z) ? item.z : axisHere;
    if (!Number.isFinite(start)) return;
    const value = roundMm(start + step);
    item.z = Number.isFinite(axisHere) && Math.abs(value - axisHere) < 1e-6 ? null : value;
  };
  const moveNodes = (indices, between) => {
    const attached = attachedTo(indices, between);
    indices.forEach((i) => {
      const p = state.model.axis[i];
      if (p) { p.x = roundMm(p.x + dx); p.z = roundMm(p.z + dz); }
    });
    moveAttached(attached, dx, dz);
  };
  for (const ref of state.selection) {
    const [kind, indexText] = ref.split(':');
    const index = Number(indexText);
    if (kind === 'S') {
      const support = state.model.supports[index];
      if (!support) continue;
      if (Number.isFinite(support.x)) support.x = roundMm(support.x + dx);
      if (support.type !== 'einspannung') moveZ(support, dzSupport);
    } else if (kind === 'L') {
      const load = state.model.loads[index];
      if (!load) continue;
      if (load.kind === 'q') {
        load.x1 = roundMm(load.x1 + dx);
        load.x2 = roundMm(load.x2 + dx);
      } else {
        if (Number.isFinite(load.x)) load.x = roundMm(load.x + dx);
        if (load.dir === 'left' || load.dir === 'right' || Number.isFinite(load.z)) moveZ(load);
      }
    } else if (kind === 'P') {
      moveNodes([index], false);
    } else if (kind === 'A') {
      const element = svg && svg.querySelector(`[data-ref="${ref}"]:not(.touch-hit)`);
      const ends = element ? (element.getAttribute('data-ends') || '').split(',').map((e) => Number(e.split(':')[1])) : [];
      if (ends.length === 2) moveNodes(ends, true);
    }
  }
  // Serie (Pfeiltasten am Trägerende): gleich begrenzen, mit dem Stand vor der Serie
  if (base) {
    const range = axisXRange();
    fitToSpan(state.model, range.min, range.max, base);
  }
  state.exampleId = '';
  $('exampleSelect').value = '';
  // neue Reihenfolge der Lager: die Serie passt nicht mehr zum Stand davor
  if (sortSupports()) {
    renderPivotSelect();
    nudgeSeries = null;
  }
  if (nudgeSeries) nudgeSeries.after = JSON.stringify(state.model);
  renderBeamTable();
  renderSupportTable();
  renderLoadTable();
  scheduleUpdate();
}

// ---------- Blaue Masse direkt ändern ----------
// Ein Klick auf ein blaues Mass (Auswahl) öffnet darüber ein Eingabefeld. Bewegt wird das Ende,
// das zu einem gewählten Element gehört (bei zwei solchen das rechte bzw. untere). Eine
// Streckenlast ändert bei ihrem eigenen Mass die Länge, sonst wird sie als Ganzes verschoben.

let dimEditor = null;

function closeDimEditor(commit) {
  if (!dimEditor) return;
  const { input, info } = dimEditor;
  dimEditor = null;
  input.remove();
  if (commit) applyDimension(info, parseNumber(input.value, 'm'));
}

function openDimEditor(textElement) {
  const info = {
    axis: textElement.dataset.dim,
    a: textElement.dataset.a || '',
    b: textElement.dataset.b || '',
    va: Number(textElement.dataset.va),
    vb: Number(textElement.dataset.vb),
  };
  if ((!info.a && !info.b) || !Number.isFinite(info.va) || !Number.isFinite(info.vb)) return;
  closeDimEditor(false);
  const box = textElement.getBoundingClientRect();
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.className = 'dim-editor';
  input.setAttribute('aria-label', t('Mass in m'));
  input.value = plain(roundMm(Math.abs(info.vb - info.va)));
  const z = pageZoom();
  input.style.left = `${(box.left + box.width / 2 + window.scrollX) / z}px`;
  input.style.top = `${(box.top + box.height / 2 + window.scrollY) / z}px`;
  document.body.appendChild(input);
  dimEditor = { input, info };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      closeDimEditor(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeDimEditor(false);
    }
  });
  input.addEventListener('blur', () => closeDimEditor(true));
  input.focus();
  input.select();
}

function applyDimension(info, value) {
  if (value === null) return;
  if (!Number.isFinite(value) || value < 0) {
    toast(t('Bitte eine Länge ab 0 in m eingeben.'));
    return;
  }
  if (Math.abs(value - Math.abs(info.vb - info.va)) < 1e-9) return;
  const moveB = !!info.b;
  const ref = moveB ? info.b : info.a;
  const oldValue = moveB ? info.vb : info.va;
  // x wächst nach rechts (a links, b rechts); z: a ist die obere, b die untere Stelle
  const target = info.axis === 'x'
    ? (moveB ? info.va + value : info.vb - value)
    : (moveB ? info.va - value : info.vb + value);
  const before = clone(state.model);
  moveOwner(ref, info.axis, oldValue, roundMm(target), info.a !== info.b);
  state.exampleId = '';
  $('exampleSelect').value = '';
  if (sortSupports()) renderPivotSelect();
  renderBeamTable();
  renderSupportTable();
  renderLoadTable();
  flashChanges(before);
  scheduleUpdate();
}

function moveOwner(ref, axis, oldValue, newValue, whole) {
  const [kind, indexText] = String(ref).split(':');
  const index = Number(indexText);
  if (kind === 'S' || kind === 'P') {
    const item = kind === 'S' ? state.model.supports[index] : state.model.axis[index];
    if (item) item[axis] = newValue;
    return;
  }
  const load = kind === 'L' ? state.model.loads[index] : null;
  if (!load) return;
  if (load.kind !== 'q') {
    load[axis] = newValue;
    return;
  }
  const field = Math.abs(load.x1 - oldValue) <= Math.abs(load.x2 - oldValue) ? 'x1' : 'x2';
  if (whole) {
    const delta = newValue - load[field];
    load.x1 = roundMm(load.x1 + delta);
    load.x2 = roundMm(load.x2 + delta);
  } else {
    load[field] = newValue;
  }
}

function removeGhost() {
  const ghost = $('figure').querySelector('.drag-ghost');
  if (ghost) ghost.remove();
}

// Bricht ein laufendes Ziehen ab, wenn das Modell ersetzt oder gekürzt wird (sonst veraltete Indizes).
function cancelDrag() {
  if (!drag) return;
  removeGhost();
  const pointerId = drag.pointerId;
  clearTimeout(drag.pressTimer);
  drag = null;
  state.guide = null;
  state.dragInfo = '';
  $('figure').classList.remove('drag-armed');
  try {
    $('figure').releasePointerCapture(pointerId);
  } catch (error) {
    // Capture war schon weg
  }
  const svg = $('figure').querySelector('svg');
  if (svg) svg.classList.remove('dragging');
}

// Am Handy wird aus dem Antippen ein Rollen der Seite: Lage und Auswahl bleiben wie vorher
function touchScrolled() {
  const before = drag && drag.selectionBefore;
  revertDrag();
  if (before) setSelection(before, 'figure');
}

// Wo Entf, Rücktaste und Pfeiltasten wirken (Abschnitt 3 der Prüfrunde 2): in der Skizze und in den Zeilen der Eingabe
const EDIT_SCOPE = '#figure, .inputs tr[data-index]';

// Ziehen abbrechen und die alte Lage wiederherstellen (Esc; am Handy, wenn der Browser die Geste als Rollen übernimmt)
function revertDrag() {
  if (!drag) return;
  const snapshot = drag.snapshot;
  const moved = drag.moved;
  cancelDrag();
  if (!moved) return;
  if (snapshot) state.model = snapshot;
  renderBeamTable();
  renderSupportTable();
  renderLoadTable();
  scheduleUpdate();
}

// ---------- Ereignisse ----------

function setField(target) {
  const row = target.closest('tr[data-index]');
  const table = target.closest('table');
  if (!row || !table) return;
  const index = Number(row.dataset.index);
  const field = target.dataset.field;
  let item;
  if (table.id === 'beamTable') {
    // Länge = Lage des Trägerendes, sonst Querschnitt und Eigengewicht
    if (field === 'selfWeight') {
      state.model.beam.selfWeight = target.checked;
      renderBeamTable();
      return;
    }
    if (field === 'L') {
      const value = parseNumber(target.value, 'm');
      const ok = Number.isFinite(value) && value > 0;
      target.classList.toggle('invalid', !ok);
      state.model.axis[1].x = ok ? value : value === null ? null : NaN;
      return;
    }
    item = state.model.beam;
    // eigene Querschnittswerte lösen die Bindung an ein Profil
    if (['E', 'I', 'A'].includes(field) && item.profile) item.profile = '';
  } else if (table.id === 'supportTable') item = state.model.supports[index];
  else if (table.id === 'loadTable') item = state.model.loads[index];
  if (!item || !field) return;

  if (field === 'name') {
    // eigener Name wie in der Aufgabe; leer = automatischer Name
    item.name = target.value.trim().slice(0, 20);
    // voller Name im Tooltip (das Feld zeigt am Handy nur die ersten Zeichen, BS2-18)
    target.title = `${item.name ? `${item.name}\n` : ''}${tr`Name wie in der Aufgabe, z. B. F_A, G oder Q_1 (Unterstrich = Index). Leer: ${target.placeholder}`}`;
    return;
  }
  if (target.tagName === 'SELECT') {
    item[field] = target.value;
    // Lagerart: Drehpunkt (DP) gibt es nur beim Träger auf zwei Lagern. Die Tabelle wird dafür neu gezeichnet; die
    // Auswahl behält den Fokus (Tastatur: weitere Pfeile wählen die nächste Lagerart, wie in StatiCulator Web)
    if (table.id === 'supportTable' && field === 'type') {
      // eine Einspannung liegt auf der Achse (keine Stütze und kein Hänger darunter bzw. darüber)
      if (item.type === 'einspannung') item.z = null;
      const focused = document.activeElement === target;
      renderSupportTable();
      renderPivotSelect();
      const again = focused ? document.querySelector(`#supportTable tr[data-index="${index}"] select[data-field="type"]`) : null;
      if (again) again.focus();
    }
    return;
  }
  const value = parseNumber(target.value, fieldUnit(table.id, field, index));
  // der Wert am Ende einer Streckenlast und das Eigengewicht dürfen leer sein; leer heisst „fehlt“ (null), Text
  // „keine gültige Zahl“ (NaN)
  const optional = field === 'value2' || field === 'g' || field === 'z';
  if (value === null) {
    target.classList.toggle('invalid', !optional);
    item[field] = null;
  } else if (Number.isNaN(value)) {
    target.classList.add('invalid');
    item[field] = NaN;
  } else {
    target.classList.remove('invalid');
    item[field] = value;
  }
}

function addLoad(kind) {
  const axis = state.model.axis.filter((p) => Number.isFinite(p.x));
  const xs = axis.map((p) => p.x);
  const xmin = xs.length ? Math.min(...xs) : 0;
  const xmax = xs.length ? Math.max(...xs) : 6;
  const middle = Math.round(((xmin + xmax) / 2) * 100) / 100;
  if (kind === 'q') state.model.loads.push({ kind: 'q', dir: 'down', value: 10, x1: xmin, x2: xmax, name: '' });
  else state.model.loads.push({ kind: 'F', dir: 'down', value: 10, x: middle, z: null, name: '' });
}

// Neues Lager: in die grösste Lücke zwischen den vorhandenen Lagern und den Trägerenden (Mitte), als Loslager;
// das erste Lager ist ein Festlager am Trägeranfang
function addSupport() {
  const L = Number.isFinite(state.model.axis[1].x) ? state.model.axis[1].x : 6;
  const xs = [0, L, ...state.model.supports.map((s) => s.x).filter(Number.isFinite)].sort((a, b) => a - b);
  let best = { gap: -1, x: L / 2 };
  for (let i = 1; i < xs.length; i++) {
    const gap = xs[i] - xs[i - 1];
    if (gap > best.gap + 1e-9) best = { gap, x: (xs[i] + xs[i - 1]) / 2 };
  }
  const first = !state.model.supports.length;
  const x = first ? 0 : Math.round(best.x * 100) / 100;
  state.model.supports.push({ name: supportName(state.model.supports.length), type: first ? 'fest' : 'rolle', x, z: null });
}

// Lager nach ihrer Lage ordnen und A, B, C … von links neu benennen (Felder im Lösungsweg: A–B, B–C …)
function sortSupports() {
  // Solange ein x fehlt oder ungültig ist, nicht umsortieren: sonst spränge die Zeile, in der man gerade tippt, ans
  // Ende und das Lager hiesse plötzlich anders (B wird C)
  if (state.model.supports.some((s) => !Number.isFinite(s.x))) return false;
  const before = state.model.supports.slice();
  const key = (s) => (Number.isFinite(s.x) ? s.x : Infinity);
  const sorted = before.map((s, i) => ({ s, i })).sort((a, b) => key(a.s) - key(b.s) || a.i - b.i).map((e) => e.s);
  const changed = sorted.some((s, i) => s !== before[i]);
  state.model.supports = sorted;
  renameSupports();
  if (changed) clearSelection();
  return changed;
}

// Namen A, B, C … nach dem Entfernen neu vergeben (Drehpunkt folgt seinem Lager)
function renameSupports() {
  const pivotSupport = state.model.supports.find((s) => s.name === state.model.pivot);
  state.model.supports.forEach((s, i) => { s.name = supportName(i); });
  state.model.pivot = pivotSupport ? pivotSupport.name : (state.model.supports[1] || state.model.supports[0] || { name: 'A' }).name;
}

// Lasten, wie sie der Rechenkern zählt (MAXIMUM_LOAD_COUNT): Tabelle und Eigengewicht über die ganze Länge
function loadCount(model) {
  const beam = model.beam || {};
  return model.loads.length + (beam.selfWeight && Number.isFinite(beam.g) && beam.g !== 0 ? 1 : 0);
}

// Entf in der Skizze: gewählte Lager und Lasten löschen, ein Schritt im Rückgängig. Das letzte Lager bleibt wie beim
// Knopf in der Tabelle; Trägerende und Achse lassen sich nicht löschen. true, wenn etwas gelöscht wurde.
function deleteSelection() {
  const { loads, supports, keptSupport } = deletionPlan(state.model, state.selection);
  const total = loads.length + supports.length;
  if (!total) {
    if (keptSupport) toast(t('Das letzte Lager bleibt – ein Träger braucht mindestens ein Lager.'));
    return false;
  }
  cancelDrag();
  loads.forEach((i) => state.model.loads.splice(i, 1));
  supports.forEach((i) => state.model.supports.splice(i, 1));
  if (supports.length) renameSupports();
  clearSelection();
  historyKey = null;
  renderSupportTable();
  renderPivotSelect();
  renderLoadTable();
  state.exampleId = '';
  $('exampleSelect').value = '';
  scheduleUpdate();
  toast(total === 1 ? t('1 Element gelöscht – ↶ holt es zurück.') : tr`${total} Elemente gelöscht – ↶ holt sie zurück.`);
  return true;
}

// Reihenfolge für Tab in der Skizze: Lager, Lasten, Trägerende (nur, was gezeichnet ist)
function figureRefs() {
  const svg = $('figure').querySelector('svg');
  if (!svg) return [];
  const drawn = new Set([...svg.querySelectorAll('[data-ref]')].map((element) => element.getAttribute('data-ref')));
  return [...state.model.supports.map((_, i) => `S:${i}`), ...state.model.loads.map((_, i) => `L:${i}`), 'P:1'].filter((ref) => drawn.has(ref));
}

// Tab (step 1) bzw. Umschalt+Tab (−1) in der Skizze: nächstes Element wählen. false am Ende: Fokus geht weiter, die
// Auswahl aus der Skizze wird aufgehoben.
function tabFigure(step) {
  const refs = figureRefs();
  const current = state.selection.length === 1 ? refs.indexOf(state.selection[0]) : -1;
  // noch nichts (oder mehreres) gewählt: Tab beginnt beim ersten, Umschalt+Tab beim letzten Element
  const next = current < 0 ? (step > 0 ? 0 : refs.length - 1) : current + step;
  if (next >= 0 && next < refs.length) {
    setSelection([refs[next]], 'figure');
    revealRow(refs[next]);
    return true;
  }
  if (state.selectionSource === 'figure') setSelection([], '');
  return false;
}

function handleAction(action, button) {
  cancelDrag();
  const row = button.closest('tr[data-index]');
  const index = row ? Number(row.dataset.index) : -1;
  // Neue Zeile: Cursor ins erste Feld, damit das neue Element gleich markiert ist.
  const focusNewRow = (tableId, field) => {
    const rows = document.querySelectorAll(`#${tableId} tr[data-index]`);
    const fieldInput = rows.length ? rows[rows.length - 1].querySelector(`input[data-field="${field}"]`) : null;
    if (fieldInput) { fieldInput.focus(); fieldInput.select(); }
    if (rows.length) popFigure([rowRef(rows[rows.length - 1])]);
  };
  // Grenze der Lasten wie im Rechenkern: das Eigengewicht zählt dort als eigene Streckenlast mit
  if ((action === 'add-point' || action === 'add-q') && loadCount(state.model) >= MAX_LOADS) {
    toast(loadCount(state.model) > state.model.loads.length ? tr`Höchstens ${MAX_LOADS} Lasten (das Eigengewicht zählt mit).` : tr`Höchstens ${MAX_LOADS} Lasten.`);
    return;
  }
  switch (action) {
    case 'add-support':
      if (state.model.supports.length >= MAX_SUPPORTS) {
        toast(tr`Höchstens ${MAX_SUPPORTS} Lager.`);
        return;
      }
      addSupport();
      sortSupports();
      renderSupportTable();
      renderPivotSelect();
      focusNewRow('supportTable', 'x');
      break;
    case 'remove-support':
      if (state.model.supports.length > 1) state.model.supports.splice(index, 1);
      renameSupports();
      clearSelection();
      renderSupportTable();
      renderPivotSelect();
      break;
    case 'clear-profile':
      state.model.beam.profile = '';
      renderBeamTable();
      break;
    case 'add-point':
      addLoad('point');
      renderLoadTable();
      focusNewRow('loadTable', 'value');
      break;
    case 'add-q':
      addLoad('q');
      renderLoadTable();
      focusNewRow('loadTable', 'value');
      break;
    case 'remove-load':
      state.model.loads.splice(index, 1);
      clearSelection();
      renderLoadTable();
      break;
    default:
      return;
  }
  state.exampleId = '';
  $('exampleSelect').value = '';
  scheduleUpdate();
}

// Bemessung zum neuen System passend machen: Vorgabe des Beispiels (Tab, Werkstoff) übernehmen;
// sonst ohne Stütze im System vom Stützen-Tab (Quelle „aus dem System“) zurück zum Träger.
function fitDesign(design, model, hint) {
  const d = clone(design);
  if (!d || !d.beam || !d.column) return design;
  // ein von Hand gewähltes Profil gehört zur alten Aufgabe: im neuen System wieder automatisch wählen
  d.beam.profile = '';
  d.column.profile = '';
  // das Lager für die Stütze gehört ebenfalls zum alten System: wieder das mit der grössten Kraft vorwählen
  d.column.support = '';
  if (hint && (hint.tab === 'beam' || hint.tab === 'column')) d.tab = hint.tab;
  return d;
}

function loadExample(id) {
  const example = exampleById(id);
  if (!example) return;
  cancelDrag();
  rememberCurrent();
  // Die Einstellungen der Bemessung (Profilreihe, Stahlsorte …) bleiben beim Beispielwechsel erhalten;
  // Tab und Werkstoff passen sich dem Beispiel an
  state.model = sanitizeModel({ design: fitDesign(state.model.design, example.model, example.design), ...clone(example.model), title: t(example.title) });
  resetSteps();
  state.exampleId = id;
  clearSelection();
  resetImport();
  history.replaceState(null, '', location.pathname + location.search);
  renderInputs();
  update();
}

// Vom Foto-Import erkanntes System übernehmen (Bemessungseinstellungen bleiben, wie beim Beispielwechsel). Gibt
// zurück, was BeamSmith nicht darstellen kann (Höhen, Horizontallasten …): der Hinweis nennt es eigens.
function applyPhotoTask(task) {
  const { model: raw, lost } = photoTaskModel(task, { maxSupports: MAX_SUPPORTS, maxLoads: MAX_LOADS });
  const model = sanitizeModel({ design: fitDesign(state.model.design, raw, null), ...raw });
  cancelDrag();
  rememberCurrent();
  state.model = model;
  resetSteps();
  state.exampleId = '';
  clearSelection();
  history.replaceState(null, '', location.pathname + location.search);
  renderInputs();
  update();
  // ↶ hinter diesen Schritt zurück blendet den Hinweis „Aus Foto übernommen“ wieder aus (stepHistory)
  importDepth = undoHistory.undo.length;
  return lost;
}

// ---------- Zuletzt bearbeitet ----------
// Bevor ein anderes System geladen wird (Beispiel, Neu, Öffnen, Foto, Link), merkt sich die App das bisherige,
// wenn es etwas Eigenes ist (unverändertes Beispiel nicht). Höchstens sechs, das neueste zuerst.
const RECENT_KEY = 'beamsmith-recent';
const RECENT_MAX = 6;

function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((entry) => entry && entry.model && typeof entry.key === 'string') : [];
  } catch (error) {
    return [];
  }
}

function systemKey(model) {
  const { design, pivot, ...system } = model;
  return JSON.stringify(system);
}

function rememberCurrent() {
  clearSelfCheck();
  rememberModel(state.model, state.exampleId);
}

// System (mit seiner Bemessung) in „Zuletzt“ merken; false, wenn es nichts Eigenes ist (keine Last, unverändertes Beispiel)
// replaceKey: dieser frühere Eintrag geht dabei weg (neuer Stand desselben anderen Tabs)
function rememberModel(model, exampleId, replaceKey = null) {
  if (!model || !(model.loads || []).some((load) => Number.isFinite(load.value))) return false;
  const key = systemKey(model);
  // „Neu“ und nichts geändert: das unberührte Startsystem ist nichts Eigenes
  if (key === systemKey(sanitizeModel(emptyModel()))) return false;
  if (exampleId) {
    const example = exampleById(exampleId);
    // Beispiel ohne Blick auf den Titel vergleichen: der steht je nach Sprache deutsch oder englisch da (wie StatiCulator)
    const untitled = (m) => systemKey({ ...m, title: '' });
    if (example && untitled(model) === untitled(sanitizeModel(clone(example.model)))) return false;
  }
  const { design, ...system } = model;
  const list = readRecent().filter((entry) => entry.key !== key && (replaceKey === null || entry.key !== replaceKey));
  // Unveränderter Titel eines Beispiels: den deutschen Schlüssel mitmerken, damit „Zuletzt“ ihn nach einem
  // Sprachwechsel in der Sprache der Seite zeigt (wie init() den Titel des geladenen Beispiels)
  const exampleTitle = exampleTitleKeyOf(model, exampleId) || undefined;
  list.unshift({ key, title: model.title || t('ohne Titel'), exampleTitle, at: Date.now(), model: system, design });
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
  } catch (error) {
    // voller Speicher: ohne Liste weiter
  }
  renderRecent();
  return true;
}

function agoText(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return t('gerade eben');
  if (minutes < 60) return tr`vor ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return tr`vor ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? t('gestern') : tr`vor ${days} Tagen`;
}

function renderRecent() {
  const list = readRecent();
  $('recentPicker').hidden = !list.length;
  $('recentSelect').innerHTML = `<option value="">${t('Verlauf …')}</option>`
    + list.map((entry, i) => `<option value="${i}">${escapeHtml(recentTitle(entry))} · ${agoText(entry.at)}</option>`).join('');
  $('recentSelect').value = '';
}

function restoreRecent(index) {
  const entry = readRecent()[index];
  if (!entry) return;
  let model;
  try {
    // mit der Bemessung von damals (Tab, Profil, Lager der Stütze); ältere Einträge ohne sie wie beim Beispielwechsel
    const design = entry.design && typeof entry.design === 'object' ? entry.design : fitDesign(state.model.design, entry.model, null);
    model = sanitizeModel({ ...entry.model, design });
    // Beispieltitel in der Sprache der Seite (wie in der Liste)
    if (entry.exampleTitle) model.title = recentTitle(entry);
  } catch (error) {
    toast(t('Dieser Eintrag unter „Zuletzt“ ist beschädigt.'));
    return;
  }
  cancelDrag();
  rememberCurrent();
  state.model = model;
  resetSteps();
  state.exampleId = '';
  clearSelection();
  resetImport();
  history.replaceState(null, '', location.pathname + location.search);
  renderInputs();
  update();
  toast(tr`„${recentTitle(entry)}“ wieder geladen.`);
}

async function copyShareLink() {
  // Der Link geht nur in die Zwischenablage, nicht in die Adresszeile: sonst würde F5 später
  // diesen Stand laden und die inzwischen weitergeführte Arbeit überschreiben.
  const url = `${location.origin}${location.pathname}#m=${encodeModel(state.model)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast(t('Link kopiert – er enthält das ganze System.'));
  } catch (error) {
    window.prompt(t('Link zum Kopieren:'), url);
  }
}

// Gespeichert wird als .json (Inhalt: js/file-check.js fileContent): das ganze Modell der Web-Version mit Titel,
// Namen und Eingaben der Bemessung, dazu wie im Link die Dezimalstellen und „Bemessung an“.
function saveFile() {
  const blob = new Blob([JSON.stringify(fileContent(state.model, currentSettings()), null, 2)], { type: 'application/json' });
  const name = ((state.model.title || 'beamsmith').replace(/[^\wäöüÄÖÜ.-]+/g, '_').slice(0, 60) || 'beamsmith') + '.json';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  // wie in allen Apps: sagen, unter welchem Namen (X-11)
  toast(tr`Als „${name}“ gespeichert.`, 4000);
}

// Skizze (und Flächen) als Bild: ohne Auswahl, Hebelarm und Mauszeiger, immer im hellen Farbschema
// Skizze (und Flächen) als Bild: ohne Auswahl, Hebelarm und Mauszeiger, immer im hellen Farbschema.
// Funktionsform von exportImage wie StatiCulator: Es ruft die Zeichenfunktion mit der festen Breite auf (Skizze und
// Flächen in EXPORT_WIDTH, Schriftfaktor 1, ohne Breitbild), kopiert sofort und ruft danach restore auf – die
// gewöhnliche Ansicht kommt zurück, bevor der Browser die Bildbreite zeigt. Das Bild ist so unabhängig von
// Fensterbreite und Breitbild (BS2-4, SC2-9).
async function saveImage(format) {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  const selection = state.selection.slice();
  const name = (state.model.title || 'beamsmith').replace(/[^\wäöüÄÖÜ.-]+/g, '_').slice(0, 60) || 'beamsmith';
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    exportWidth = 0;
    if (theme) root.setAttribute('data-theme', theme);
    else root.removeAttribute('data-theme');
    state.selection = selection;
    redrawDrawings();
    drawSelectionLever();
  };
  try {
    root.setAttribute('data-theme', 'light');
    state.selection = [];
    removeLever();
    hideDiagramCursor();
    await exportImage(format, (width) => outsideWide(() => {
      exportWidth = width;
      drawFigure();
      drawDiagrams();
      // Tippflächen fürs Handy und die übrigen Bedienebenen entfernt shared/export-image.js
      const svgs = [$('figure').querySelector('svg')];
      if ($('exportDiagrams').checked) svgs.push(...document.querySelectorAll('#diagrams svg.diagram, #deflectionDiagram:not([hidden]) svg.diagram'));
      return svgs;
    }), state.model.title, name, { restore });
    toast(format === 'svg' ? t('Bild als SVG gespeichert.') : t('Bild als PNG gespeichert.'));
  } catch (error) {
    toast(error.message || t('Das Bild liess sich nicht speichern.'));
  } finally {
    restore();
  }
}

function openFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      // Byte-Order-Mark und Leerraum vorne erlaubt (Windows-Editoren)
      const data = parseFileText(reader.result);
      // älteres Format .bmxj: öffnet nicht mehr (gespeichert wird nur noch .json), statt Unsinn zu laden
      if (isOldFileFormat(data)) {
        toast(t('Die Datei hat das ältere Format .bmxj, das BeamSmith Web nicht mehr öffnet (nur noch .json).'), 6000);
        return;
      }
      // eigene Datei ({ app: 'BeamSmith Web', model, … }), Datei aus StatiCulator Web ({ model }) oder ein Modell allein
      const own = isOwnFile(data);
      const raw = (data && data.model) || data;
      // Datei aus StatiCulator Web: Horizontallasten und den Knick der Achse gibt es hier nicht \u2013 beim \u00D6ffnen sagen,
      // was wegf\u00E4llt, statt es still zu verwerfen (die H\u00F6he eines Lagers bleibt: St\u00FCtze bzw. H\u00E4nger)
      const lost = staticulatorLosses(raw, { maxSupports: MAX_SUPPORTS, maxLoads: MAX_LOADS });
      // eigene oder fremde JSON-Datei: was beim Einlesen ersetzt wird (unbekannte Lagerart, Text statt Zahl …) nennen
      const replaced = replacedEntries(raw, { maxSupports: MAX_SUPPORTS, maxLoads: MAX_LOADS });
      const model = sanitizeModel(raw);
      cancelDrag();
      rememberCurrent();
      // eigene Datei: Dezimalstellen und „Bemessung an“ wie beim Speichern
      if (own) applySettings(shareSettings(data));
      // eigene Datei: mit ihren Eingaben der Bemessung; andere Dateien (StatiCulator Web): die Bemessung bleibt
      state.model = own && raw.design ? model : { ...model, design: state.model.design };
      if (!state.model.title) state.model.title = file.name.replace(/\.json$/i, '');
      resetSteps();
      state.exampleId = '';
      clearSelection();
      resetImport();
      renderInputs();
      update();
      if (lost.length || replaced.length) {
        const parts = [
          lost.length ? tr`Nicht übernommen, weil es das in BeamSmith nicht gibt: ${lost.join('; ')}.` : '',
          replaced.length ? tr`Angepasst: ${[...replaced.slice(0, 6), ...(replaced.length > 6 ? [tr`${replaced.length - 6} weitere`] : [])].join('; ')}.` : '',
        ].filter(Boolean);
        toast(`${t('System geöffnet.')} ${parts.join(' ')}`, 9000);
      } else toast(t('System geöffnet.'));
    } catch (error) {
      // kein JSON oder kein System ('Kein gültiges Modell.' aus sanitizeModel wird nie angezeigt)
      toast(t('Die Datei enthält kein gültiges BeamSmith-System.'));
    }
  };
  reader.readAsText(file);
}

// ---------- Zeichnen im Massstab ----------
// Längen-, Kräfte- und Momentenmassstab wie in der Aufgabe (1 cm ≙ … m / kN / kNm). Ohne eigene
// Eingabe schlägt die App runde Massstäbe vor, mit denen alles auf ein A4-Blatt passt.

const NICE_STEPS = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
const SCALE_FIELDS = { length: 'scaleLength', force: 'scaleForce', moment: 'scaleMoment' };
// Einheit je Grösse (Massstab „1 cm ≙ … m“ und Umrechner): „2 m“ oder „5 kN“ im Feld gilt ebenfalls
const CONVERTER_UNITS = { length: 'm', force: 'kN', moment: 'kNm' };
const SCALE_NAMES = { length: t_('Länge'), force: t_('Kraft'), moment: t_('Moment') };

function niceScale(value, maxCm) {
  if (!(value > 0)) return 1;
  return NICE_STEPS.find((step) => value / step <= maxCm) ?? NICE_STEPS[NICE_STEPS.length - 1];
}

// Vorschlag: Träger höchstens 16 cm breit (A4 hoch), grösste Kraft 5 cm, grösstes Moment 4 cm
function suggestScales() {
  const { result, resolved, forces } = state.last || {};
  if (!resolved) return { length: 1, force: 10, moment: 50 };
  const xs = [];
  const zs = [];
  resolved.axis.forEach((p) => { xs.push(p.x); zs.push(p.z); });
  resolved.supports.forEach((s) => { if (Number.isFinite(s.x)) { xs.push(s.x); zs.push(s.z); } });
  resolved.points.forEach((p) => { xs.push(p.x); zs.push(p.z); });
  resolved.qloads.forEach((q) => xs.push(q.x1, q.x2));
  const span = xs.length ? Math.max(...xs) - Math.min(...xs) : 1;
  const height = zs.length ? Math.max(...zs) - Math.min(...zs) : 0;
  const forceValues = [
    ...resolved.points.map((p) => Math.abs(p.value)),
    ...resolved.qloads.map((q) => Math.abs(q.resultant)),
    ...(result && result.ok ? result.reactions.flatMap((r) => [Math.abs(r.Rx), Math.abs(r.Rz)]) : []),
  ];
  const momentValues = forces && forces.ok ? [Math.abs(forces.mMax.m), Math.abs(forces.mMin.m)] : [];
  return {
    length: niceScale(Math.max(span, height * 1.6), 16),
    force: niceScale(Math.max(0, ...forceValues), 5),
    moment: niceScale(Math.max(0, ...momentValues), 4),
  };
}

function currentScales() {
  const custom = state.view.scale;
  if (custom && custom.custom) return custom;
  return suggestScales();
}

function fillScaleInputs(scales, force = false) {
  for (const [key, id] of Object.entries(SCALE_FIELDS)) {
    const field = $(id);
    if (force || document.activeElement !== field) field.value = plain(scales[key]);
  }
}

function renderScaleCard() {
  const card = $('scaleCard');
  if (card) card.hidden = !state.view.scaleMode;
  const { result, resolved, forces } = state.last || {};
  if (!card || !resolved) return;
  const scales = currentScales();
  fillScaleInputs(scales);
  $('scaleRatio').textContent = tr`(Massstab 1:${plain(Math.round(scales.length * 100 * 1000) / 1000)})`;
  const toCm = (value, per) => fixed(value / per, 2);
  const rows = (items) => items.map((cells) => `<tr>${cells.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('');
  const table = (title, head, body) => (body ? `<div><h3>${title}</h3><table class="scale-table"><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>` : '');

  // Längen: Punkte entlang x mit Abstand vom Trägeranfang und zum vorherigen Punkt
  const points = [];
  const addPoint = (x, name) => {
    if (!Number.isFinite(x)) return;
    const found = points.find((p) => Math.abs(p.x - x) < 1e-7);
    if (found) { if (!found.names.includes(name)) found.names.push(name); } else points.push({ x, names: [name] });
  };
  resolved.axis.forEach((p, i) => addPoint(p.x, i === 0 ? t('Achse Anfang') : i === resolved.axis.length - 1 ? t('Achse Ende') : tr`Achspunkt P${i + 1}`));
  resolved.supports.forEach((s) => addPoint(s.x, tr`Lager ${escapeHtml(s.name)}`));
  resolved.points.forEach((p) => addPoint(p.x, htmlName(p.label)));
  resolved.qloads.forEach((q) => { addPoint(q.x1, tr`${htmlName(q.label)} Anfang`); addPoint(q.x2, tr`${htmlName(q.label)} Ende`); });
  points.sort((a, b) => a.x - b.x);
  const start = points.length ? points[0].x : 0;
  const lengthRows = rows(points.map((p, i) => [
    p.names.join(', '),
    `${label(p.x, 2)} m`,
    `${toCm(p.x - start, scales.length)} cm`,
    i ? `${toCm(p.x - points[i - 1].x, scales.length)} cm` : '–',
  ]));

  // Höhen: Niveaus über dem tiefsten Punkt (nur wenn es mehrere gibt)
  const levels = [];
  const addLevel = (z, name) => {
    if (!Number.isFinite(z)) return;
    const found = levels.find((l) => Math.abs(l.z - z) < 1e-7);
    if (found) { if (!found.names.includes(name)) found.names.push(name); } else levels.push({ z, names: [name] });
  };
  resolved.axis.forEach((p) => addLevel(p.z, t('Achse')));
  resolved.supports.forEach((s) => addLevel(s.z, tr`Lager ${escapeHtml(s.name)}`));
  resolved.points.forEach((p) => { if (Math.abs(p.z - p.axisZ) > 1e-9) addLevel(p.z, htmlName(p.label)); });
  levels.sort((a, b) => b.z - a.z);
  const bottom = levels.length ? levels[levels.length - 1].z : 0;
  const heightRows = levels.length > 1
    ? rows(levels.map((l) => [l.names.join(', '), `${label(l.z, 2)} m`, `${toCm(l.z - bottom, scales.length)} cm`]))
    : '';

  // Kräfte: Lasten (Streckenlast als Resultierende) und Auflagerkräfte als Pfeillängen
  const forceRows = [
    ...resolved.points.map((p) => [htmlName(p.label), `${fixed(p.value, 2)} kN`, `${toCm(p.value, scales.force)} cm`]),
    ...resolved.qloads.map((q) => [tr`${htmlName(q.label)} (Resultierende ${q.trapez ? `(${fixed(q.value, 2)} + ${fixed(q.value2, 2)}) / 2` : fixed(q.value, 2)} kN/m · ${fixed(q.length, 2)} m)`, `${fixed(Math.abs(q.resultant), 2)} kN`, `${toCm(Math.abs(q.resultant), scales.force)} cm`]),
  ];
  if (result && result.ok) {
    for (const r of result.reactions) {
      if (r.hasRx && Math.abs(r.Rx) > 1e-9) forceRows.push([`${escapeHtml(r.name)}<sub>x</sub>`, `${fixed(Math.abs(r.Rx), 2)} kN`, `${toCm(Math.abs(r.Rx), scales.force)} cm`]);
      if (Math.abs(r.Rz) > 1e-9) forceRows.push([`${escapeHtml(r.name)}<sub>z</sub>`, `${fixed(Math.abs(r.Rz), 2)} kN`, `${toCm(Math.abs(r.Rz), scales.force)} cm`]);
    }
  }

  // Schnittgrössen: Extremwerte als Ordinaten der V- und M-Fläche
  const internalRows = [];
  if (forces && forces.ok) {
    if (Math.abs(forces.vMax.v) > 1e-9) internalRows.push(['V<sub>max</sub>', `${label(forces.vMax.v, 2)} kN`, `${toCm(Math.abs(forces.vMax.v), scales.force)} cm`]);
    if (Math.abs(forces.vMin.v) > 1e-9) internalRows.push(['V<sub>min</sub>', `${label(forces.vMin.v, 2)} kN`, `${toCm(Math.abs(forces.vMin.v), scales.force)} cm`]);
    if (Math.abs(forces.mMax.m) > 1e-9) internalRows.push(['M<sub>max</sub>', `${label(forces.mMax.m, 2)} kNm`, `${toCm(Math.abs(forces.mMax.m), scales.moment)} cm`]);
    if (Math.abs(forces.mMin.m) > 1e-9) internalRows.push(['M<sub>min</sub>', `${label(forces.mMin.m, 2)} kNm`, `${toCm(Math.abs(forces.mMin.m), scales.moment)} cm`]);
  }

  setHtml($('scaleTables'), [
    table(tr`Längen (1 cm ≙ ${plain(scales.length)} m)`, [t('Punkt'), 'x', t('ab Anfang'), t('Abstand')], lengthRows),
    table(tr`Höhen (1 cm ≙ ${plain(scales.length)} m)`, [t('Niveau'), 'z', t('über tiefstem Punkt')], heightRows),
    table(tr`Kräfte (1 cm ≙ ${plain(scales.force)} kN)`, [t('Kraft'), t('Wert'), t('Pfeillänge')], rows(forceRows)),
    table(tr`V- und M-Fläche (1 cm ≙ ${plain(scales.force)} kN bzw. ${plain(scales.moment)} kNm)`, [t('Grösse'), t('Wert'), t('Ordinate')], rows(internalRows)),
  ].join(''));
  updateConverter();
}

function updateConverter() {
  const scales = currentScales();
  const unitScale = { length: scales.length, force: scales.force, moment: scales.moment };
  const unit = $('convUnit').value;
  const value = parseNumber($('convValue').value, CONVERTER_UNITS[unit]);
  $('convToPaper').textContent = Number.isFinite(value) ? fixed(value / unitScale[unit], 2) : '–';
  const paper = parseNumber($('convPaper').value, 'cm');
  $('convFromPaper').textContent = Number.isFinite(paper)
    ? `${fixed(paper * scales.length, 3)} m · ${fixed(paper * scales.force, 2)} kN · ${fixed(paper * scales.moment, 2)} kNm`
    : '–';
}

function initScaleCard() {
  fillScaleInputs(currentScales(), true);
  for (const [key, id] of Object.entries(SCALE_FIELDS)) {
    $(id).addEventListener('input', () => {
      const value = parseNumber($(id).value, CONVERTER_UNITS[key]);
      const bad = !(value > 0);
      $(id).classList.toggle('invalid', bad);
      // Meldung am Feld wie bei den übrigen Eingaben (Tooltip und Bildschirmleser)
      if (bad) $(id).title = tr`${t(SCALE_NAMES[key])}: Bitte eine Zahl grösser als 0 eingeben (${CONVERTER_UNITS[key]} je cm).`;
      else $(id).removeAttribute('title');
      $(id).setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad) return;
      state.view.scale = { ...currentScales(), [key]: value, custom: true };
      storeModel();
      renderScaleCard();
      scheduleFigure();
    });
  }
  $('scaleSuggest').addEventListener('click', () => {
    state.view.scale = { ...suggestScales(), custom: false };
    Object.values(SCALE_FIELDS).forEach((id) => { $(id).classList.remove('invalid'); $(id).removeAttribute('title'); $(id).setAttribute('aria-invalid', 'false'); });
    fillScaleInputs(state.view.scale, true);
    storeModel();
    renderScaleCard();
    scheduleFigure();
  });
  ['convValue', 'convPaper'].forEach((id) => $(id).addEventListener('input', updateConverter));
  $('convUnit').addEventListener('change', updateConverter);
}

// ---------- Lösungsweg: Glied überfahren → Last und Hebelarm in der Skizze ----------
// Die Glieder tragen data-term (solution.js): m:i / mu (ΣM), v:i / vu / vk (ΣV), h:i / hu (ΣH).

function termInfo(key) {
  const result = state.last && state.last.result;
  // Glieder zum Überfahren gibt es im Lösungsweg des Trägers auf zwei Lagern (ΣM um einen Lagerpunkt)
  if (!result || !result.ok || result.kind !== 'simple') return null;
  const { h, m, v } = result.steps;
  const f = (value) => fixed(value, state.decimals);
  // gegebene Werte wie im Lösungsweg ohne Informationsverlust (length: 7.25 bleibt 7.25 bei einer Dezimale), „=“ nur,
  // wenn die gezeigten Zahlen das gezeigte Ergebnis ergeben, sonst „≈“ (Prüfrunde 12.12., wie StatiCulator R-A3)
  const d = state.decimals;
  const name = (text) => String(text).replace('_', '');
  const dirWord = { up: t('nach oben'), down: t('nach unten'), right: t('nach rechts'), left: t('nach links') };
  // Hebelarm 0: die Kraft dreht nicht (wie StatiCulator R-A4)
  const senseText = (moment) => (Math.abs(moment) < 1e-9 ? t('kein Moment (Wirkungslinie durch den Drehpunkt)')
    : moment > 0 ? t('dreht im Uhrzeigersinn ↻ → positiv') : t('dreht gegen den Uhrzeigersinn ↺ → negativ'));
  // Teil einer Trapezlast: „ (Dreieck)“ bzw. „ (Rechteck)“ hinter dem Namen
  const partText = (part) => (part ? ` (${part === 'tri' ? t('Dreieck') : t('Rechteck')})` : '');
  const pivot = { pivotX: m.pivotX, pivotZ: m.pivotZ, pivotName: m.pivot };
  const [group, indexText] = key.split(':');
  const index = Number(indexText);
  if (key === 'mu') {
    return {
      ref: m.unknownRef, ...pivot, x: m.unknownX, z: m.unknownZ, vertical: true, lever: m.unknownLever, sense: m.unknownSense,
      text: tr`${name(m.unknown)} gesucht, nach oben angenommen · Hebelarm ${length(m.unknownLever, state.decimals)} m bis ${m.pivot} · ${senseText(m.unknownSense)}`,
    };
  }
  // (Glied heisst hier term, nicht t: t ist die Übersetzung)
  if (group === 'm' && m.terms[index]) {
    const term = m.terms[index];
    // Trapezlast: Rechteck (Resultierende in der Mitte) und Dreieck (im Drittelspunkt) getrennt
    const shown = f(term.force);
    const sign = shownSign(shownForce(term, d), shown);
    const what = term.kind === 'q'
      ? (term.part === 'tri'
        ? tr`${term.label} (Dreieck): ½ · ${length(term.q, d)} kN/m · ${length(term.length, d)} m ${sign} ${shown} kN, Resultierende im Drittelspunkt (x = ${length(term.x, d)} m)`
        : tr`${term.label}${partText(term.part)}: ${length(term.q, d)} kN/m · ${length(term.length, d)} m ${sign} ${shown} kN, Resultierende in der Mitte (x = ${length(term.x, d)} m)`)
      : `${name(term.label)} = ${forceText(term, d)} kN ${dirWord[term.dir] || ''}`;
    return {
      ref: term.ref, ...pivot, x: term.x, z: term.z, vertical: term.kind === 'v' || term.kind === 'q', lever: term.lever, sense: Math.sign(term.moment), resultant: term.kind === 'q',
      text: tr`${what} · Hebelarm ${length(term.lever, state.decimals)} m bis ${m.pivot} · ${senseText(term.moment)}`,
    };
  }
  if (group === 'v' && v.terms[index]) {
    const term = v.terms[index];
    const shown = f(Math.abs(term.value));
    const what = term.q !== undefined
      ? `${term.label}${partText(term.part)}: ${term.half ? '½ · ' : ''}${length(term.q, d)} kN/m · ${length(term.length, d)} m ${shownSign((term.half ? 0.5 : 1) * Math.abs(Number(length(term.q, d))) * Number(length(term.length, d)), shown)} ${shown} kN`
      : `${name(term.label)} = ${length(Math.abs(term.value), d)} kN`;
    return { ref: term.ref, text: term.value > 0 ? tr`${what} nach oben → positiv (nach oben positiv)` : tr`${what} nach unten → negativ (nach oben positiv)` };
  }
  if (key === 'vu') return { ref: v.unknownRef, text: tr`${name(v.unknown)} gesucht, nach oben angenommen` };
  if (key === 'vk') return { ref: v.knownRef, text: tr`${name(v.knownName)} = ${f(v.known)} kN aus ΣM` };
  if (group === 'h' && h.terms[index]) {
    const term = h.terms[index];
    const what = `${name(term.label)} = ${length(Math.abs(term.value), d)} kN`;
    return { ref: term.ref, text: term.value > 0 ? tr`${what} nach rechts → positiv (nach rechts positiv)` : tr`${what} nach links → negativ (nach rechts positiv)` };
  }
  if (key === 'hu' && h.supportName) {
    const support = state.model.supports.findIndex((s) => s.name === h.supportName);
    return { ref: support >= 0 ? `S:${support}` : null, text: tr`${name(h.unknown)} gesucht, nach rechts angenommen` };
  }
  return null;
}

function removeLever() {
  const figure = $('figure');
  const layer = figure.querySelector('.lever-layer');
  if (layer) layer.remove();
  const svg = figure.querySelector('svg');
  if (svg) {
    svg.classList.remove('lever-focus');
    svg.querySelectorAll('.lv-under').forEach((element) => element.classList.remove('lv-under'));
  }
}

let leverMeasure = null;
// Breite einer Plakette (Text fett 12.5 px plus Rand)
// Am Handy zeigt der Browser Skizze und Flächen verkleinert (viewBox breiter als das Bild, Faktor bis 1.4): Plaketten,
// Masse und Nummern am Zeiger und am Hebelarm wachsen um diesen Faktor, damit ihre Schrift auf dem Bildschirm so gross
// bleibt wie am Desktop (mindestens 11 px, Prüfrunde 12.12.). Druck und Export: 1.
function shrinkFactor(svg) {
  if (printing || exportWidth || !svg) return 1;
  const shown = svg.getBoundingClientRect().width;
  const vb = svg.viewBox && svg.viewBox.baseVal;
  return shown > 0 && vb && vb.width > shown + 0.5 ? Math.min(1.8, vb.width / shown) : 1;
}
// Schriftgrösse als Attribut nur, wenn das Bild verkleinert ist (sonst gilt die Grösse aus app.css)
const fontAttr = (size, ks) => (ks > 1 ? ` style="font-size: ${Math.round(size * ks * 10) / 10}px"` : '');

function pillWidth(content) {
  if (!leverMeasure) {
    leverMeasure = document.createElement('canvas').getContext('2d');
    leverMeasure.font = '700 12.5px system-ui, -apple-system, "Segoe UI", sans-serif';
  }
  return leverMeasure.measureText(content).width + 16;
}

// Breite einer Masszahl am Mauszeiger (11.5 px, halbfett wie .dc-dim-text)
let dimMeasure = null;
function dimTextWidth(content) {
  if (!dimMeasure) {
    dimMeasure = document.createElement('canvas').getContext('2d');
    dimMeasure.font = '400 12px system-ui, -apple-system, "Segoe UI", sans-serif';
  }
  return dimMeasure.measureText(content).width;
}

// Wirkungslinie (gestrichelt), Hebelarm als farbiges Mass (Doppelpfeil mit Plakette auf der Linie), Drehpunkt
// (Ring mit Hof) und bei gewählter Last der Drehsinn als Bogenpfeil mit dem Moment daneben.
// Farbe nach Drehsinn wie im Lösungsweg ([data-rot]): ↻ violett, ↺ grau (über CSS, auch im Dark Mode).
function drawLever(info) {
  removeLever();
  const svg = $('figure').querySelector('svg');
  const layout = state.layout;
  if (!svg || !layout || !info || !Number.isFinite(info.lever) || !Number.isFinite(info.pivotX)) return;
  const X = layout.X;
  const Y = (z) => state.top + (layout.zmax - z) * layout.scale;
  const r1 = (value) => Math.round(value * 10) / 10;
  const width = svg.viewBox.baseVal.width;
  const line = (x1, y1, x2, y2, cls) => `<line class="${cls}" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"/>`;
  // gleiche Pfeilspitze wie in der Skizze: schlankes, gefülltes Dreieck
  const head = (x, y, angle, size = 11) => `<path class="lv-fill" d="${arrowHeadPath(x, y, angle, size)}"/>`;
  // Hebelarm als Mass wie überall (dimension.js): Masslinie mit Überstand und Schrägstrichen, etwas
  // kräftiger und in der Farbe des Drehsinns (currentColor der Ebene)
  const lever = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const over = DIM_STYLE.lineOver;
    const vertical = Math.abs(x2 - x1) < 1e-6;
    return line(x1 - ux * over, y1 - uy * over, x2 + ux * over, y2 + uy * over, 'lv-arm')
      + dimSlash(x1, y1, vertical, { k: 1.2, color: 'currentColor' }) + dimSlash(x2, y2, vertical, { k: 1.2, color: 'currentColor' });
  };
  // Plakette: farbiges, abgerundetes Feld mit weisser Schrift; im Bild gehalten
  // am Handy um den Verkleinerungsfaktor grösser (shrinkFactor)
  const ks = shrinkFactor(svg);
  const pillH = 20 * ks;
  const pill = (cx, cy, content, anchor = 'middle') => {
    const w = pillWidth(content) * ks;
    let left = anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2;
    left = Math.min(width - w - 3, Math.max(3, left));
    return `<g class="lv-pill"><rect x="${r1(left)}" y="${r1(cy - pillH / 2)}" width="${r1(w)}" height="${r1(pillH)}" rx="${r1(pillH / 2)}"/>`
      + `<text x="${r1(left + w / 2)}" y="${r1(cy + 4.3 * ks)}" text-anchor="middle"${fontAttr(12.5, ks)}>${escapeHtml(content)}</text></g>`;
  };
  const px = X(info.pivotX);
  const py = Y(info.pivotZ);
  const fx = X(info.x);
  const fy = Y(info.z);
  const leverText = `a = ${length(info.lever, state.decimals)} m`;
  const parts = [];
  let momentAt = []; // Kandidaten für die Plakette mit dem Moment
  // Plaketten, Drehpunkt und Drehpfeil dürfen sich nie überdecken: jede Plakette nimmt die erste freie Lage
  const placed = [{ x: px - 13, y: py - 13, width: 26, height: 26 }];
  const momentArc = info.showMoment && info.lever > 1e-9 && Number.isFinite(info.moment) && Math.abs(info.moment) >= 1e-9;
  // beim Überfahren eines ΣM-Terms nur der Drehsinn (ohne Plakette): der Term zeigt Kraft · Hebelarm schon
  const senseArc = !info.showMoment && info.showArc && info.lever > 1e-9 && Math.abs(info.sense || 0) > 0;
  if (momentArc || senseArc) placed.push({ x: px - 32, y: py - 34, width: 64, height: 30 });
  const boxOf = (cx, cy, content, anchor = 'middle') => {
    const w = pillWidth(content) * ks;
    let left = anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2;
    left = Math.min(width - w - 3, Math.max(3, left));
    return { x: left, y: cy - pillH / 2, width: w, height: pillH };
  };
  const vb = svg.viewBox.baseVal;
  // Beschriftungen, die nicht zurücktreten (die gewählte Last, Drehpunkt-Zeile, Masse), zählen wie belegt: Die
  // Plakette soll sie nicht verdecken (Prüfrunde 12.12.: das Moment-Schild lag auf „F₁ = 20.00 kN“). Andere
  // Beschriftungen unter einer Plakette treten zurück (lv-under, unten).
  let labelCache = null;
  const keeps = (t) => {
    if (t.closest('.lever-layer')) return false;
    const owner = t.closest('[data-ref]');
    return !owner || owner.classList.contains('hl-sel') || owner.classList.contains('hl-hover');
  };
  const labelBoxes = () => labelCache || (labelCache = [...svg.querySelectorAll('text')].filter(keeps).map((t) => t.getBBox()));
  // shortContent (optional): kürzere Fassung, wenn die volle Plakette nirgends frei steht (am Handy)
  const placePill = (content, candidates, shortContent = '') => {
    if (shortContent && ks > 1) {
      const fits = (c) => {
        const box = boxOf(c.x, c.y, content, c.anchor);
        const outside = box.y < vb.y + 2 || box.y + box.height > vb.y + vb.height - 2;
        return !outside && !placed.some((o) => overlapArea(box, o, 3) > 0) && !labelBoxes().some((o) => overlapArea(box, o, 2) > 0);
      };
      if (!candidates.some(fits)) content = shortContent;
    }
    let best = null;
    const tryAt = (c) => {
      const box = boxOf(c.x, c.y, content, c.anchor);
      // oben oder unten aus dem Bild zählt wie eine Überdeckung
      const outside = Math.max(0, vb.y + 2 - box.y) + Math.max(0, box.y + box.height - (vb.y + vb.height - 2));
      const hit = placed.reduce((sum, o) => sum + overlapArea(box, o, 3), 0) + outside * box.width
        + labelBoxes().reduce((sum, o) => sum + overlapArea(box, o, 2), 0);
      if (!best || hit < best.hit) best = { c, hit, box };
      return hit === 0;
    };
    // erst die bevorzugten Lagen; ist keine frei (lange Zahlen, Rand), schrittweise darum herum suchen
    if (!candidates.some(tryAt)) {
      const steps = [[0, -22], [0, 22], [-40, 0], [40, 0], [-40, -22], [40, -22], [-40, 22], [40, 22]];
      search: for (let k = 1; k <= 3; k++) {
        for (const c of candidates) {
          for (const [dx, dy] of steps) {
            if (tryAt({ ...c, x: c.x + dx * k, y: c.y + dy * k * ks })) break search;
          }
        }
      }
    }
    placed.push(best.box);
    return pill(best.c.x, best.c.y, content, best.c.anchor);
  };
  // Hebelarm wie ein Mass: frei unter Lagern und Reaktionspfeilen, über der Masskette, mit Hilfslinien
  if (info.vertical) {
    const dims = state.figureDims || {};
    const lowest = (xm) => (dims.lowestAt ? dims.lowestAt(xm) : null);
    const lowP = lowest(info.pivotX);
    const lowF = lowest(info.x);
    let ly = Math.max(py + 26, (lowP ?? py) + 14, (lowF ?? fy) + 14);
    if (Number.isFinite(dims.dimY)) ly = Math.min(ly, dims.dimY - 34);
    parts.push(line(fx, Math.min(fy, ly), fx, Math.max(fy, ly) + DIM_STYLE.extOver, 'lv-action'));
    // Pfeil und Wirkungslinie der gewählten Last freihalten: die Plakette mit dem Moment kommt daneben, nicht darauf
    const top = Math.min(fy, ly) - 62;
    placed.push({ x: fx - 7, y: top, width: 14, height: Math.max(fy, ly) - top + 4 });
    if (Math.abs(fx - px) > 2) {
      // Hilfslinie am Drehpunkt erst unter Lager und Reaktion, damit sie das Lagersymbol nicht kreuzt
      const helpFrom = Math.min(ly - 8, (lowP ?? py) + 4);
      // Plakette auf der Masslinie (wie eine Masszahl); bei kurzem Hebelarm darüber
      const onLine = Math.abs(fx - px) > pillWidth(leverText) * ks + 34;
      const mid = (fx + px) / 2;
      parts.push(line(px, helpFrom, px, ly + DIM_STYLE.extOver, 'lv-help'), lever(fx, ly, px, ly), placePill(leverText, onLine ? [{ x: mid, y: ly }, { x: mid, y: ly - 15 }] : [{ x: mid, y: ly - 15 }, { x: mid, y: ly + 15 }]));
    }
    // Moment neben dem Drehpfeil über dem Drehpunkt, zur Bildmitte hin
    const inward = px > width / 2 ? [{ x: px - 36, y: py - 34, anchor: 'end' }, { x: px + 36, y: py - 34, anchor: 'start' }] : [{ x: px + 36, y: py - 34, anchor: 'start' }, { x: px - 36, y: py - 34, anchor: 'end' }];
    momentAt = [...inward, { x: px, y: py - 60 }, { x: (fx + px) / 2, y: ly + 24 }];
    if (info.resultant) {
      placed.push({ x: fx - 6, y: fy - 6, width: 12, height: 12 });
      parts.push(`<circle class="lv-fill" cx="${r1(fx)}" cy="${r1(fy)}" r="4.5"/>`, placePill('R', [{ x: fx, y: fy - 17 }, { x: fx, y: fy - 36 }, { x: fx + 12, y: fy - 17, anchor: 'start' }, { x: fx - 12, y: fy - 17, anchor: 'end' }]));
    }
  } else {
    const lx = px + 28;
    parts.push(line(Math.min(fx, lx), fy, Math.max(fx, lx + DIM_STYLE.extOver), fy, 'lv-action'));
    if (Math.abs(fy - py) > 2) {
      parts.push(line(px, py, lx + DIM_STYLE.extOver, py, 'lv-help'), lever(lx, fy, lx, py), placePill(leverText, [{ x: lx + 9, y: (fy + py) / 2, anchor: 'start' }, { x: lx - 9, y: (fy + py) / 2, anchor: 'end' }]));
    }
    const mid = (fy + py) / 2;
    momentAt = [{ x: lx + 9, y: mid + 24, anchor: 'start' }, { x: lx + 9, y: mid - 24, anchor: 'start' }, { x: px - 36, y: py - 34, anchor: 'end' }, { x: px + 36, y: py - 34, anchor: 'start' }, { x: px, y: py - 60 }, { x: px, y: py + 40 }];
  }
  // Drehpunkt: Hof, Ring und Mittelpunkt
  parts.push(`<circle class="lv-halo" cx="${r1(px)}" cy="${r1(py)}" r="13"/>`, `<circle class="lv-ring" cx="${r1(px)}" cy="${r1(py)}" r="7.5"/>`, `<circle class="lv-fill" cx="${r1(px)}" cy="${r1(py)}" r="2.6"/>`);
  // Drehsinn um den Drehpunkt: Bogenpfeil über dem Drehpunkt
  const arc = () => {
    const radius = 26;
    const headLength = 12;
    const a0 = (-160 * Math.PI) / 180;
    const a1 = (-20 * Math.PI) / 180;
    const cw = info.sense > 0;
    const point = (a) => [px + radius * Math.cos(a), py + radius * Math.sin(a)];
    // Der Bogen endet, wo die Spitze beginnt; die Spitze folgt der Sehne über ihre eigene Länge
    const back = headLength / radius;
    const [sx, sy] = point(cw ? a0 : a1);
    const [bx, by] = point(cw ? a1 - back : a0 + back);
    const [tx, ty] = point(cw ? a1 : a0);
    // in Bildschirmkoordinaten ist sweep 1 der Uhrzeigersinn
    parts.push(`<path class="lv-arc" d="M${r1(sx)},${r1(sy)} A${radius},${radius} 0 0 ${cw ? 1 : 0} ${r1(bx)},${r1(by)}"/>`);
    parts.push(head(tx, ty, Math.atan2(ty - by, tx - bx), headLength));
  };
  if (senseArc) arc();
  // bei gewählter Last zusätzlich das Moment daneben
  if (info.showMoment) {
    if (!(info.lever > 1e-9) || !Number.isFinite(info.moment) || Math.abs(info.moment) < 1e-9) {
      parts.push(placePill(t('Hebelarm 0: geht durch den Drehpunkt, kein Moment'),[{ x: px, y: py - 24 }, { x: px, y: py - 46 }, { x: px, y: py + 40 }]));
    } else {
      arc();
      const cw = info.sense > 0;
      const f = (value) => fixed(value, state.decimals);
      // Kraft wie im Lösungsweg (gegebene Last ohne Informationsverlust), „≈“, wenn das Produkt der gezeigten Zahlen
      // nicht das gezeigte Moment ergibt (wie StatiCulator R-A3)
      const force = info.forceText ?? f(info.force);
      const lever = length(info.lever, state.decimals);
      const moment = f(Math.abs(info.moment));
      const content = `M = ${force} · ${lever} ${shownSign(Number(force) * Number(lever), moment)} ${moment} kNm ${cw ? '↻' : '↺'}`;
      // am Handy ohne Platz nur das Ergebnis: F und a stehen schon an Last und Hebelarm
      parts.push(placePill(content, momentAt, `M = ${f(Math.abs(info.moment))} kNm ${cw ? '↻' : '↺'}`));
    }
  }
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', `lever-layer ${info.sense > 0 ? 'cw' : 'ccw'}`);
  layer.innerHTML = parts.join('');
  svg.appendChild(layer);
  // Der Rest der Skizze tritt zurück, solange der Hebelarm gezeigt wird
  svg.classList.add('lever-focus');
  // Beschriftungen, über die Hebelarm oder Plaketten laufen, treten fast ganz zurück (ausser der eigenen Last)
  const marks = [...layer.querySelectorAll('.lv-arm, .lv-pill')].map((element) => element.getBBox());
  for (const text of svg.querySelectorAll('text')) {
    if (text.closest('.lever-layer')) continue;
    const owner = text.closest('[data-ref]');
    if (owner && (owner.classList.contains('hl-sel') || owner.classList.contains('hl-hover'))) continue;
    const box = text.getBBox();
    const hit = marks.some((m) => box.x < m.x + m.width + 2 && box.x + box.width > m.x - 2 && box.y < m.y + m.height + 2 && box.y + box.height > m.y - 2);
    if (hit) text.classList.add('lv-under');
  }
}

let activeTerm = null;
// letzte Lage des Zeigers über dem Glied und das Formelzeichen darunter: Geht das blaue Fenster auf oder zu, wird der
// Hinweis ohne Ereignis neu gelegt (positionTip). tipWaitFor: Zeichen, auf dessen Fenster der Hinweis gerade wartet;
// tipSettled: Zeichen, auf dessen Fenster er nicht mehr wartet (kam nicht oder ging zu)
let tipPointer = null;
let tipWait = 0;
let tipWaitFor = null;
let tipSettled = null;

function showTerm(element, event) {
  const info = termInfo(element.dataset.term);
  if (!info) return;
  activeTerm = element;
  element.classList.add('term-active');
  if (info.ref) setHover(info.ref, 'solution');
  // ohne Hebelarm (ΣV, ΣH) auch keinen Hebelarm einer gewählten Last zeigen, sonst wirkt es wie ΣM
  if (info.lever !== undefined) drawLever({ ...info, showArc: true });
  else removeLever();
  const tip = $('termTip');
  tip.textContent = info.text;
  tip.hidden = false;
  // zuerst die schwebende Skizze: Der Hinweis lässt sie frei, wenn er dem blauen Fenster ausweichen muss
  showFigurePeek(event);
  positionTip(event);
}

// Ausschnitt für das schwebende Fenster: Hebelarm (Wirkungslinie, Mass, Drehpunkt, Drehpfeil) und die
// markierte Last samt Beschriftung, mit Rand und Mindestbreite; im Bild gehalten. Ohne Markierung: null.
function peekRegion(svg, focus) {
  const vb = svg.viewBox.baseVal;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  const hasLever = !!svg.querySelector('.lever-layer');
  const parts = [...svg.querySelectorAll('.lever-layer, [data-ref]')]
    .filter((element) => element.classList.contains('lever-layer') || focus.has(element.getAttribute('data-ref')));
  for (const element of parts) {
    let box;
    try { box = element.getBBox(); } catch (error) { continue; }
    if (!(box.width > 0 || box.height > 0)) continue;
    x1 = Math.min(x1, box.x);
    y1 = Math.min(y1, box.y);
    x2 = Math.max(x2, box.x + box.width);
    y2 = Math.max(y2, box.y + box.height);
  }
  if (!Number.isFinite(x1)) return null;
  x1 -= 40;
  x2 += 40;
  y1 -= 28;
  y2 += 28;
  // Mindestbreite (eine einzelne Last soll nicht riesig werden) und ein angenehmes Seitenverhältnis
  // ohne Hebelarm (z. B. ΣV) mehr Umgebung, damit man sieht, wo die Last im System sitzt
  const minWidth = Math.max(320, vb.width * (hasLever ? 0.4 : 0.6), (y2 - y1) * 1.8);
  if (x2 - x1 < minWidth) {
    const center = (x1 + x2) / 2;
    x1 = center - minWidth / 2;
    x2 = center + minWidth / 2;
  }
  // Mindesthöhe, damit Träger und Lager rund um die Last mit drauf sind
  const minHeight = (x2 - x1) * 0.45;
  if (y2 - y1 < minHeight) {
    const middle = (y1 + y2) / 2;
    y1 = middle - minHeight / 2;
    y2 = middle + minHeight / 2;
  }
  // im Bild halten (verschieben statt abschneiden)
  const width = Math.min(x2 - x1, vb.width);
  x1 = Math.min(Math.max(x1, vb.x), vb.x + vb.width - width);
  const height = Math.min(y2 - y1, vb.height);
  y1 = Math.min(Math.max(y1, vb.y), vb.y + vb.height - height);
  // lohnt sich nur, wenn der Ausschnitt deutlich kleiner als das ganze Bild ist
  if (width > vb.width * 0.9) return null;
  const round = (v) => Math.round(v * 10) / 10;
  return { x: round(x1), y: round(y1), width: round(width), height: round(height) };
}

// In der Vorschau tritt alles zurück, was mit dem überfahrenen Term nichts zu tun hat: kräftig bleiben die Last
// (bzw. Lagerkraft), der Hebelarm und am Drehpunkt das Lager mit Namen; der Träger bleibt als Bezug halb sichtbar.
function fadePeek(copy, info, focus) {
  copy.querySelectorAll(':scope > .hl-layer, :scope > .hit-layer').forEach((element) => element.remove());
  if (!focus.size) return;
  const pivot = info && info.pivotName !== undefined ? state.model.supports.findIndex((s) => s.name === info.pivotName) : -1;
  const pivotRef = pivot >= 0 ? `S:${pivot}` : null;
  for (const child of copy.children) {
    if (child.tagName === 'defs' || child.classList.contains('lever-layer')) continue;
    const ref = child.getAttribute('data-ref');
    if (ref && focus.has(ref)) continue;
    // Lagersymbol und Name am Drehpunkt bleiben; seine Lagerkraft (Hebelarm 0) tritt zurück
    const pivotPart = ref && ref === pivotRef
      && (child.classList.contains('drag') || (child.classList.contains('lbl') && !child.textContent.includes('=')));
    if (pivotPart) continue;
    child.classList.add(ref && ref.startsWith('A:') ? 'peek-context' : 'peek-faded');
  }
}

// Ist die Skizze weggescrollt, zeigt ein schwebendes Fenster eine Kopie mit Markierung und Hebelarm
let peekPointerY = 0;

// Lage der schwebenden Skizze (Abnahme 2, O2-8). Sie steht gegenüber dem Zeiger: oben, wenn er in der unteren Hälfte
// des Fensters steht, sonst unten, bis 42 % der Fensterhöhe gross. Stand die überfahrene Gleichung etwa in der
// Fenstermitte, deckte sie so deren oberen Rand ab (Drehpfeile, ΣM). Jetzt nie auf der Zeile: Passt die Skizze auf
// der gewohnten Seite nicht ganz neben die Zeile, kommt sie auf die andere, wenn sie dort ganz passt; sonst auf die
// Seite mit mehr Platz, so weit verkleinert, dass die Zeile frei bleibt. Ist dort weniger als minHeight frei,
// entfällt sie (null) – eine winzige Skizze hilft nicht. Ohne Zeile wie bisher.
// Rein rechnend (geprüft in js/tests-ui-abnahme.js), alles in Bildschirm-Pixeln: view { h }; top: Oberkante der
// Skizze, wenn sie oben steht; bottom: ihre Unterkante, wenn sie unten steht; line { top, bottom }: überfahrene
// Zeile oder null; pointerY; height: Höhe der Skizze ohne Verkleinerung. Ergebnis { atTop, height } oder null.
function figurePeekSpot({ view, top, bottom, line = null, pointerY, height, minHeight = 150, gap = 8 }) {
  const usual = pointerY > view.h / 2;
  if (!line) return { atTop: usual, height };
  const room = (atTop) => (atTop ? line.top - gap - top : bottom - line.bottom - gap);
  if (room(usual) >= height) return { atTop: usual, height };
  if (room(!usual) >= height) return { atTop: !usual, height };
  const atTop = room(true) >= room(false);
  const space = room(atTop);
  return space >= minHeight ? { atTop, height: space } : null;
}

// Zeile, die frei bleiben soll: die ganze Gleichung bzw. die Tabellenzeile des Glieds
function peekLine() {
  if (!activeTerm || !activeTerm.isConnected) return null;
  const line = activeTerm.closest('.katex-display, .katex, tr') || activeTerm;
  const r = line.getBoundingClientRect();
  return r.bottom > r.top ? { top: r.top, bottom: r.bottom } : null;
}

function showFigurePeek(event) {
  if (event && Number.isFinite(event.clientY)) peekPointerY = event.clientY;
  const peek = $('figurePeek');
  const svg = $('figure').querySelector('svg');
  const rect = $('figure').getBoundingClientRect();
  // Oberkante des sichtbaren Bereichs: unter der Kopfzeile, solange sie oben klebt
  const topbar = document.querySelector('.topbar');
  const top = topbar ? Math.max(0, topbar.getBoundingClientRect().bottom) : 0;
  const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, top);
  if (!svg || visible > Math.min(rect.height, window.innerHeight - top) * 0.5) {
    peek.hidden = true;
    return;
  }
  const copy = svg.cloneNode(true);
  // keine doppelten IDs im Dokument: Verweise (Filter) zeigen dann auf die Originale in der Skizze
  copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  const info = activeTerm ? termInfo(activeTerm.dataset.term) : null;
  const focus = expandRefs([info && info.ref]);
  fadePeek(copy, info, focus);
  // nur den Ausschnitt um Last, Hebelarm und Drehpunkt zeigen: so wird er gross und lesbar
  const region = peekRegion(svg, focus);
  if (region) copy.setAttribute('viewBox', `${region.x} ${region.y} ${region.width} ${region.height}`);
  // mit Schrift-Zoom gleich gross wie bei 100 % (sonst verdeckt es Zeiger und Formel)
  const z = pageZoom();
  peek.style.width = z === 1 ? '' : `${Math.min(760, window.innerWidth - 28) / z}px`;
  copy.style.maxHeight = z === 1 ? '' : `${(window.innerHeight * 0.42) / z}px`;
  peek.replaceChildren(copy);
  peek.hidden = false;
  // Gegenüber dem Mauszeiger, damit das Fenster die Formel nicht verdeckt – und nie auf der überfahrenen Zeile
  // (figurePeekSpot); dafür die Höhe ohne Verkleinerung messen
  const height = peek.getBoundingClientRect().height;
  const spot = figurePeekSpot({
    view: { h: window.innerHeight },
    top: top + 10,
    bottom: window.innerHeight - 14 * z,
    line: peekLine(),
    pointerY: peekPointerY,
    height,
    minHeight: 150 * z,
  });
  if (!spot) {
    peek.hidden = true;
    peek.replaceChildren();
    return;
  }
  peek.classList.toggle('at-top', spot.atTop);
  peek.style.top = spot.atTop ? `${(top + 10) / z}px` : '';
  if (spot.height < height - 0.5) {
    const svgHeight = copy.getBoundingClientRect().height;
    copy.style.maxHeight = `${Math.max(0, svgHeight - (height - spot.height)) / z}px`;
  }
}

function hideTerm() {
  if (activeTerm) activeTerm.classList.remove('term-active');
  activeTerm = null;
  tipPointer = null;
  clearTimeout(tipWait);
  tipWaitFor = null;
  tipSettled = null;
  $('termTip').hidden = true;
  $('termTip').style.visibility = '';
  $('figurePeek').hidden = true;
  $('figurePeek').replaceChildren();
  removeLever();
  setHover(null);
  drawSelectionLever();
}

// Genau eine Einzel- oder Streckenlast gewählt: Hebelarm und Drehsinn um den aktuellen Drehpunkt
// dauerhaft zeigen (auch beim Ziehen, dann mit den neuen Werten).
function drawSelectionLever() {
  if (activeTerm) return;
  removeLever();
  if (!state.view.lever) return;
  const result = state.last && state.last.result;
  if (state.selection.length !== 1 || !state.selection[0].startsWith('L:') || !result || !result.ok || result.kind !== 'simple') return;
  const index = result.steps.m.terms.findIndex((t) => t.ref === state.selection[0]);
  if (index < 0) return;
  const term = result.steps.m.terms[index];
  const info = termInfo(`m:${index}`);
  if (!info) return;
  // Trapezlast (Rechteck + Dreieck im Lösungsweg): hier die ganze Last mit der Resultierenden im Schwerpunkt
  const parts = result.steps.m.terms.filter((t) => t.ref === state.selection[0]);
  const load = parts.length > 1 ? result.resolved.qloads.find((q) => `L:${q.source}` === state.selection[0]) : null;
  if (load) {
    const moment = parts.reduce((s, t) => s + t.moment, 0);
    drawLever({ ...info, x: load.xc, lever: Math.abs(load.xc - info.pivotX), showMoment: true, moment, force: Math.abs(load.resultant), sense: Math.sign(moment) || 1 });
    return;
  }
  drawLever({ ...info, showMoment: true, moment: term.moment, force: term.force, forceText: term.kind === 'q' ? undefined : forceText(term, state.decimals), sense: Math.sign(term.moment) || 1 });
}

// Lage des Glied-Hinweises in Bildschirm-Pixeln: neben dem Zeiger, immer mit 8 px Abstand im Bild (rechts und
// unten; sonst über dem Zeiger). Abnahme 1, Fund 3: Ist das Glied zugleich ein Formelzeichen (A_x in ΣH = 0), öffnet
// shared/term-tips.js das blaue Fenster zum Zeichen darunter (ohne Platz: darüber) – genau dort, wo der Hinweis
// stand. Ist das blaue Fenster offen und der Platz am Zeiger belegt, weicht der Hinweis aus: auf die andere Seite des
// Glieds, hinter das Fenster, neben das Fenster; dabei lässt er wenn möglich auch die schwebende Skizze (#figurePeek)
// frei. Passt nichts (sehr kleines Fenster, grosse Schrift), gibt es null: Der Hinweis wartet unsichtbar, bis das
// blaue Fenster zu ist. Beide Erklärungen bleiben so lesbar. Ohne blaues Fenster wie bisher.
// Rein rechnend (geprüft in js/tests-ui-abnahme.js): size { w, h }, pointer { x, y }, view { w, h }; term (Glied),
// pop (blaues Fenster), peek (schwebende Skizze): { left, top, right, bottom } oder null; topLimit: Unterkante der
// Kopfzeile bzw. Sprungleiste, die oben klebt (darüber weicht der Hinweis nicht aus)
function termTipSpot({ size, pointer, view, term = null, pop = null, peek = null, topLimit = 8 }) {
  const { w, h } = size;
  const left = Math.max(8, Math.min(view.w - w - 8, pointer.x + 14));
  let top = pointer.y + 18;
  if (top + h > view.h - 8) top = Math.max(8, pointer.y - h - 12);
  // frei von einem Rechteck, mit 4 px Luft
  const clear = (spot, r) => !r || spot.left + w <= r.left - 4 || spot.left >= r.right + 4 || spot.top + h <= r.top - 4 || spot.top >= r.bottom + 4;
  if (clear({ left, top }, pop)) return { left, top };
  const around = term || { top: pointer.y, bottom: pointer.y };
  const popBelow = pop.top + pop.bottom > around.top + around.bottom;
  const fitsY = (y) => y >= Math.max(8, topLimit) && y + h <= view.h - 8;
  const fitsX = (x) => x >= 8 && x + w <= view.w - 8;
  // über bzw. unter Glied und Fenster: senkrecht im Bild; neben dem Fenster: waagrecht im Bild
  const spots = [
    { left, top: popBelow ? around.top - h - 6 : around.bottom + 6 },
    { left, top: popBelow ? pop.bottom + 6 : pop.top - h - 6 },
    { left: pop.right + 6, top },
    { left: pop.left - w - 6, top },
  ].filter((spot, i) => (i < 2 ? fitsY(spot.top) : fitsX(spot.left)) && clear(spot, pop));
  return spots.find((spot) => clear(spot, peek)) || spots[0] || null;
}

// Schrift-Zoom (CSS zoom auf <html>, shared/ui-prefs.js): Mauszeiger, getBoundingClientRect und Fenstergrösse
// sind Bildschirm-Pixel, style.left/top und offsetWidth dagegen Pixel der gezoomten Seite – mit z umrechnen
const pageZoom = () => document.documentElement.currentCSSZoom || 1;

// Steht der Zeiger auf einem Formelzeichen, öffnet das blaue Fenster gleich (Maus nach 120 ms, Tippen sofort): Der
// Hinweis erscheint erst mit ihm, schon an seinem Platz – sonst spränge er. Kommt das Fenster nicht (nach 400 ms)
// oder geht es zu, während der Zeiger auf dem Zeichen bleibt (Esc, nochmals tippen), steht er wie bisher am Zeiger.
function positionTip(event) {
  const tip = $('termTip');
  if (tip.hidden) return;
  if (event && Number.isFinite(event.clientX)) {
    tipPointer = { x: event.clientX, y: event.clientY, symbol: (event.target && event.target.closest && event.target.closest('.sym-tip')) || null };
  }
  if (!tipPointer) return;
  const pop = document.querySelector('.sym-tip-pop');
  const popOpen = !!pop && !pop.hidden;
  if (popOpen) {
    clearTimeout(tipWait);
    tipWaitFor = null;
  } else if (tipPointer.symbol && tipPointer.symbol !== tipSettled) {
    tip.style.visibility = 'hidden';
    if (tipWaitFor !== tipPointer.symbol) {
      tipWaitFor = tipPointer.symbol;
      clearTimeout(tipWait);
      tipWait = setTimeout(() => {
        tipSettled = tipWaitFor;
        positionTip();
      }, 400);
    }
    return;
  }
  const z = pageZoom();
  const box = (element) => {
    const r = element.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };
  // Kopfzeile (Desktop) bzw. Sprungleiste (Handy, Tablet), solange sie oben im Bild steht
  const bars = [...document.querySelectorAll('.topbar, .jump-bar')].map(box).filter((r) => r.bottom > r.top && r.top < 2 && r.bottom > 0);
  const peek = $('figurePeek');
  // zuerst links ansetzen, damit die Breite nach dem Umbruch gemessen wird
  tip.style.left = '8px';
  tip.style.top = '0px';
  const spot = termTipSpot({
    size: { w: tip.offsetWidth * z, h: tip.offsetHeight * z },
    pointer: tipPointer,
    view: { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight },
    term: activeTerm && activeTerm.isConnected ? box(activeTerm) : null,
    pop: popOpen ? box(pop) : null,
    peek: peek.hidden ? null : box(peek),
    topLimit: bars.reduce((limit, r) => Math.max(limit, r.bottom + 4), 8),
  });
  tip.style.visibility = spot ? '' : 'hidden';
  if (!spot) return;
  tip.style.left = `${spot.left / z}px`;
  tip.style.top = `${spot.top / z}px`;
}

// ---------- Mauszeiger in der V- und M-Fläche ----------
// Senkrechte Linie durch beide Flächen, Punkt und Wert auf der Kurve, unten das Mass vom Trägeranfang
// bis zum Zeiger (und ab dem Lager links davon). Nahe einer Ereignisstelle (Last, Lager) rastet der
// Zeiger dort ein und zeigt den Sprung in V als „links → rechts“.
const cursorSvgs = () => [...$('diagrams').querySelectorAll('svg.diagram'), ...($('deflectionDiagram').hidden ? [] : $('deflectionDiagram').querySelectorAll('svg.diagram'))];

function diagramCursor(event) {
  const svg = event.target.closest && event.target.closest('#diagrams svg.diagram, #deflectionDiagram svg.diagram');
  const forces = state.last && state.last.forces;
  const layout = state.layout;
  if (!state.view.cursor || !svg || !forces || !forces.ok || !layout || drag) {
    hideDiagramCursor();
    return;
  }
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
  const X = layout.X;
  const toX = (px) => layout.xmin + (px - layout.offsetX) / layout.scale;
  if (point.x < X(forces.xmin) - 12 || point.x > X(forces.xmax) + 12) {
    hideDiagramCursor();
    return;
  }
  // auf cm gerundet (wie man es abliest), an Ereignisstellen eingerastet
  let x = Math.min(forces.xmax, Math.max(forces.xmin, Math.round(toX(point.x) * 100) / 100));
  const snap = forces.events.find((e) => Math.abs(X(e.x) - point.x) <= 6);
  if (snap) {
    x = snap.x;
  } else {
    // auch an den markierten Werten der Fläche unter dem Zeiger: V = 0 in der V-Fläche, Mmax/Mmin (und V = 0)
    // in der M-Fläche, die Werte der Biegelinie (Feld, Kragarme) – dann zeigt der Cursor genau diesen Wert
    const kind = svg.dataset.kind;
    const zeros = forces.zeroCrossings.filter((z) => z.inSegment).map((z) => z.x);
    const marks = kind === 'V' ? zeros
      : kind === 'M' ? [...zeros, forces.mMax.x, forces.mMin.x]
        : kind === 'W' ? deflectionMarks().map((m) => m.x) : [];
    let near = null;
    for (const mx of marks) {
      const distance = Math.abs(X(mx) - point.x);
      if (Number.isFinite(mx) && distance <= 6 && (!near || distance < near.distance)) near = { x: mx, distance };
    }
    if (near) x = near.x;
  }
  const at = forces.valueAt(x);
  const w = deflectionAt(x);
  const values = {
    V: snap ? [snap.vLeft, snap.vRight] : [at.v],
    M: snap ? [snap.mLeft, snap.mRight] : [at.m],
    W: w === null ? [] : [w * 1000],
  };
  // am Trägerende gibt es nur eine Seite
  if (snap && Math.abs(x - forces.xmin) < 1e-9) { values.V = [snap.vRight]; values.M = [snap.mRight]; }
  if (snap && Math.abs(x - forces.xmax) < 1e-9) { values.V = [snap.vLeft]; values.M = [snap.mLeft]; }
  for (const kind of ['V', 'M']) {
    const list = values[kind];
    if (list.length === 2 && Math.abs(list[0] - list[1]) < 1e-9) list.pop();
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  const f = (v) => label(Math.abs(v) < 1e-9 ? 0 : v, state.decimals);
  const px = X(x);
  const svgs = cursorSvgs();
  const hoverKind = svg.dataset.kind;
  const derive = state.view.derive;
  // Mass im Streifen unter der untersten Fläche (data-band), sonst in der letzten Fläche
  const dimSvg = [...svgs].reverse().find((s) => Number(s.dataset.band) > 0) || svgs[svgs.length - 1];
  svgs.forEach((s) => {
    const kind = s.dataset.kind;
    const base = Number(s.dataset.base);
    const max = Number(s.dataset.max);
    const amp = Number(s.dataset.amp);
    const width = s.viewBox.baseVal.width;
    const height = s.viewBox.baseVal.height;
    const band = Number(s.dataset.band) || 0;
    const contentHeight = height - band; // ohne den Streifen für das Mass
    const withDim = s === dimSvg;
    const dimY = height - 8; // Masslinie im Streifen
    const Yv = (v) => base + (v / max) * amp;
    const list = values[kind] || [];
    const unit = { V: 'kN', M: 'kNm', W: 'mm' }[kind] || '';
    const name = kind === 'W' ? 'w' : kind;
    // auch die Durchbiegung (mm) mit den eingestellten Dezimalstellen, wie V und M
    const fmt = f;
    // Herleitung: beim Zeigen in die M-Fläche die Querkraftflächen bis zum Cursor in der V-Fläche,
    // in der M-Fläche die Tangente mit der Steigung V (dM/dx = V)
    const extra = derive && max > 0
      ? (kind === 'V' && hoverKind === 'M' ? shearAreaMarks(forces, x, X, base, Yv, r1, s) : kind === 'M' ? tangentMarks(values, x, forces, X, px, Yv, max, amp, r1) : { svg: '', boxes: [] })
      : { svg: '', boxes: [] };
    const parts = [extra.svg, `<line class="dc-line" x1="${r1(px)}" y1="${r1(base - amp - 16)}" x2="${r1(px)}" y2="${r1(withDim ? dimY + DIM_STYLE.extOver : base + amp + 16)}"/>`];
    for (const v of list) parts.push(`<circle class="dc-dot" cx="${r1(px)}" cy="${r1(Yv(v))}" r="4"/>`);
    // Wert als Plakette neben dem Punkt: erste Lage, die keine Beschriftung der Fläche und keinen Punkt überdeckt
    const content = `${name} = ${list.map(fmt).join(' → ')} ${unit}`;
    const ks = shrinkFactor(s); // am Handy grösser, siehe shrinkFactor
    const pillH = 20 * ks;
    const w = pillWidth(content) * ks;
    const right = px < width / 2;
    const yMid = list.length ? Yv(list[list.length - 1]) : base;
    if (list.length) {
      const obstacles = [...diagramTextBoxes(s), ...extra.boxes, ...list.map((v) => ({ x: px - 6, y: Yv(v) - 6, width: 12, height: 12 }))];
      const sides = right ? [px + 10, px - 10 - w] : [px - 10 - w, px + 10];
      // zuerst neben dem Punkt; ist dort alles belegt (lange Zahlen), auch mittig über/unter dem Punkt und weiter weg
      const candidates = [];
      for (const dy of [-26, 8, -50, 32, -74, 56]) sides.forEach((x) => candidates.push([x, dy]));
      for (const dy of [-26, 8, -50, 32, -74, 56, -98, 80]) candidates.push([px - w / 2, dy]);
      for (const dy of [-98, 80]) sides.forEach((x) => candidates.push([x, dy]));
      let best = null;
      for (const [x, dy] of candidates) {
        const left = Math.min(width - w - 3, Math.max(3, x));
        const top = Math.min(contentHeight - pillH - 2, Math.max(2, yMid + dy * ks));
        const box = { x: left, y: top, width: w, height: pillH };
        const hit = obstacles.reduce((sum, o) => sum + overlapArea(box, o, 2), 0);
        if (!best || hit < best.hit) best = { left, top, hit };
        if (hit === 0) break;
      }
      // dicht beschriftete Fläche: freie Lage im Raster suchen, möglichst nah am Punkt und nicht über dem Zeiger
      if (best.hit > 0) {
        let near = null;
        for (let top = 2; top <= contentHeight - pillH - 2; top += 6) {
          for (let left = 3; left <= width - w - 3; left += 8) {
            const box = { x: left, y: top, width: w, height: pillH };
            if (obstacles.some((o) => overlapArea(box, o, 2) > 0)) continue;
            const distance = Math.hypot(left + w / 2 - px, top + pillH / 2 - yMid) + (left < px && left + w > px ? 60 : 0);
            if (!near || distance < near.distance) near = { left, top, distance };
          }
        }
        if (near) best = { left: near.left, top: near.top, hit: 0 };
      }
      parts.push(`<g class="dc-pill"><rect x="${r1(best.left)}" y="${r1(best.top)}" width="${r1(w)}" height="${r1(pillH)}" rx="${r1(pillH / 2)}"/><text x="${r1(best.left + w / 2)}" y="${r1(best.top + 14.3 * ks)}" text-anchor="middle"${fontAttr(12.5, ks)}>${escapeHtml(content)}</text></g>`);
    }
    // Mass beidseitig in der unteren Fläche: Trägeranfang bis Zeiger und Zeiger bis Trägerende,
    // dazu der Abstand zum nächsten Lager auf der jeweiligen Seite (wenn es nicht am Trägerende steht)
    if (withDim) {
      const y = dimY;
      const x0 = X(forces.xmin);
      const x1 = X(forces.xmax);
      // gleiche Vermassung wie in der Skizze (dimension.js): Schrägstriche, Masslinie mit Überstand,
      // kurze Hilfslinien an den Trägerenden, Masszahl über der Linie
      const tick = (tx) => dimSlash(tx, y);
      const reactions = state.last.result.reactions || [];
      const inside = (s2) => s2.x > forces.xmin + 1e-9 && s2.x < forces.xmax - 1e-9;
      const leftSupport = reactions.filter((s2) => inside(s2) && s2.x < x - 1e-9).sort((a, b) => b.x - a.x)[0];
      const rightSupport = reactions.filter((s2) => inside(s2) && s2.x > x + 1e-9).sort((a, b) => a.x - b.x)[0];
      const textWidth = (content) => dimTextWidth(content) * ks + 4;
      const dist = (d) => `${length(d, state.decimals)} m`;
      // links: Trägeranfang bis Zeiger, rechts: Zeiger bis Trägerende; Text lang (mit Lagerabstand) und kurz
      const specs = [];
      if (x - forces.xmin > 1e-9) specs.push({ from: x0, to: px, side: 'left', short: dist(x - forces.xmin), long: leftSupport ? tr`${dist(x - forces.xmin)} (${dist(x - leftSupport.x)} ab ${leftSupport.name})` : dist(x - forces.xmin) });
      if (forces.xmax - x > 1e-9) specs.push({ from: px, to: x1, side: 'right', short: dist(forces.xmax - x), long: rightSupport ? tr`${dist(forces.xmax - x)} (${dist(rightSupport.x - x)} bis ${rightSupport.name})` : dist(forces.xmax - x) });
      // Masszahl über der Linie, mittig; passt sie nicht hinein, aussen neben das Mass; immer im Bild
      const placeText = (spec, content, forceOutside = false) => {
        const tw = textWidth(content);
        let tx = (spec.from + spec.to) / 2;
        let anchor = 'middle';
        if (forceOutside || Math.abs(spec.to - spec.from) < tw) {
          tx = spec.side === 'left' ? spec.from - 6 : spec.to + 6;
          anchor = spec.side === 'left' ? 'end' : 'start';
        }
        if (anchor === 'middle') tx = Math.min(width - 4 - tw / 2, Math.max(4 + tw / 2, tx));
        if (anchor === 'end' && tx - tw < 2) { tx = spec.to + 6; anchor = 'start'; }
        if (anchor === 'start' && tx + tw > width - 2) { tx = spec.from - 6; anchor = 'end'; }
        const left = anchor === 'middle' ? tx - tw / 2 : anchor === 'end' ? tx - tw : tx;
        return { content, tx, anchor, box: { x: left, y: y - 5 - 11 * ks, width: tw, height: 13 * ks } };
      };
      const clash = (labels) => labels.length === 2 && overlapArea(labels[0].box, labels[1].box, 4) > 0;
      // Zwei Masszahlen dürfen sich nie berühren: erst ohne Lagerabstand, dann die kürzere aussen, sonst nur eine
      let labels = specs.map((spec) => placeText(spec, spec.long));
      if (clash(labels)) labels = specs.map((spec) => placeText(spec, spec.short));
      if (clash(labels)) {
        const shorter = Math.abs(specs[0].to - specs[0].from) < Math.abs(specs[1].to - specs[1].from) ? 0 : 1;
        labels[shorter] = placeText(specs[shorter], specs[shorter].short, true);
        if (clash(labels)) labels[shorter] = null;
      }
      if (specs.length) {
        const from = Math.min(...specs.map((spec) => spec.from));
        const to = Math.max(...specs.map((spec) => spec.to));
        for (const ex of [x0, x1]) parts.push(`<line class="dim-ext" x1="${r1(ex)}" y1="${r1(y - 12)}" x2="${r1(ex)}" y2="${r1(y + DIM_STYLE.extOver)}" stroke="${DIM_STYLE.ext}" stroke-width="1" shape-rendering="crispEdges"/>`);
        parts.push(dimLine(from - DIM_STYLE.lineOver, y, to + DIM_STYLE.lineOver, y));
      }
      specs.forEach((spec, i) => {
        const lab = labels[i];
        if (lab) parts.push(`<text class="dc-dim-text dim-text" x="${r1(lab.tx)}" y="${r1(y - DIM_STYLE.textGap)}" text-anchor="${lab.anchor}"${fontAttr(12, ks)}>${escapeHtml(lab.content)}</text>`);
      });
      if (x - forces.xmin > 1e-9) parts.push(tick(x0));
      if (forces.xmax - x > 1e-9) parts.push(tick(x1));
      parts.push(tick(px));
    }
    let layer = s.querySelector('g.diagram-cursor');
    if (!layer) {
      layer = document.createElementNS(SVG_NS, 'g');
      layer.setAttribute('class', 'diagram-cursor');
      s.appendChild(layer);
    }
    layer.innerHTML = parts.join('');
  });
  if (derive) showDerivePanel(hoverKind, x, snap, values, event);
  else hideDerivePanel();
}

// Querkraftflächen vom Trägeranfang bis x in der V-Fläche: blau (+, M nimmt zu), rot (−, M nimmt ab),
// jede mit ihrer Nummer A1, A2 … wie im Herleitungsfenster (gerundet 0 zählt nicht als eigene Fläche)
function shearAreaMarks(forces, x, X, base, Yv, r1, svg) {
  const parts = [];
  const boxes = [];
  const taken = diagramTextBoxes(svg);
  const free = (box) => ![...taken, ...boxes].some((o) => overlapArea(box, o, 1) > 0);
  // am Handy (verkleinertes Bild) Nummer mindestens 11 px auf dem Bildschirm, Kreis entsprechend grösser
  const ks = shrinkFactor(svg);
  for (const p of shearAreas(forces, x, 0.5 / 10 ** state.decimals)) {
    const xa = X(p.a);
    const xb = X(p.b);
    // Kante der Fläche: gerade (q gleichmässig) oder Parabel durch Anfang, Mitte und Ende (Trapezlast)
    const vq = (s) => p.va * (1 - s) * (1 - 2 * s) + 4 * p.vm * s * (1 - s) + p.vb * s * (2 * s - 1);
    const edge = p.shape === 'para'
      ? Array.from({ length: 13 }, (_, j) => `${r1(xa + ((xb - xa) * j) / 12)},${r1(Yv(vq(j / 12)))}`).join(' ')
      : `${r1(xa)},${r1(Yv(p.va))} ${r1(xb)},${r1(Yv(p.vb))}`;
    parts.push(`<polygon class="dc-area ${p.area > 0 ? 'pos' : 'neg'}" points="${r1(xa)},${r1(base)} ${edge} ${r1(xb)},${r1(base)}"/>`);
    const width = xb - xa;
    if (width < 5) continue;
    // Nummer mitten in der Fläche; ist sie zu flach oder zu schmal, kleiner und ausserhalb (über der Kurve
    // oder jenseits der Nulllinie) – nie auf einer Beschriftung oder einer anderen Nummer
    const far = Yv(p.shape === 'para' ? p.vm : (p.va + p.vb) / 2);
    const out = far > base ? 1 : -1; // Richtung der Fläche von der Nulllinie aus
    const cx = (xa + xb) / 2;
    const big = width >= 18;
    const radius = ks > 1 ? (big ? 9 : 8) * ks : big ? 8.5 : 6.5;
    const spots = [];
    if (big && Math.abs(far - base) >= 20) spots.push((base + far) / 2);
    spots.push(base - out * (radius + 3), far + out * (radius + 3));
    const cy = spots.find((y) => free({ x: cx - radius - 1, y: y - radius - 1, width: 2 * radius + 2, height: 2 * radius + 2 }));
    if (cy === undefined) continue;
    parts.push(`<g class="dc-area-num${big ? '' : ' small'}"><circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(radius)}"/><text x="${r1(cx)}" y="${r1(cy + (ks > 1 ? 3.8 * ks : big ? 3.6 : 3))}" text-anchor="middle"${ks > 1 ? fontAttr(11, ks) : ''}>${p.n}</text></g>`);
    boxes.push({ x: cx - radius - 1, y: cy - radius - 1, width: 2 * radius + 2, height: 2 * radius + 2 });
  }
  return { svg: parts.join(''), boxes };
}

// Tangente an der M-Linie am Cursor: Steigung = V (an einer Einzelkraft links und rechts verschieden)
function tangentMarks(values, x, forces, X, px, Yv, max, amp, r1) {
  const layout = state.layout;
  const slopes = values.V.length === 2 ? values.V : [values.V[0], values.V[0]];
  const mLeft = values.M[0];
  const mRight = values.M[values.M.length - 1];
  if (![...slopes, mLeft, mRight].every(Number.isFinite)) return { svg: '', boxes: [] };
  const k = (v) => ((v / max) * amp) / layout.scale; // Bildschirm-y pro Pixel in x
  // gleiche Länge (nicht gleiche Breite), damit eine steile Tangente nicht aus der Fläche schiesst
  const half = 46;
  const reach = (v) => half / Math.hypot(1, k(v));
  const xl = Math.max(X(forces.xmin), px - reach(slopes[0]));
  const xr = Math.min(X(forces.xmax), px + reach(slopes[1]));
  const parts = [];
  const boxes = [];
  const seg = (x1, y1, x2, y2) => {
    parts.push(`<line class="dc-tangent" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"/>`);
    // für die Plakette: die Tangente als Hindernis (in drei Stücken, damit schräge Linien nicht zu viel sperren)
    for (let i = 0; i < 3; i++) {
      const ax = x1 + ((x2 - x1) * i) / 3;
      const ay = y1 + ((y2 - y1) * i) / 3;
      const bx = x1 + ((x2 - x1) * (i + 1)) / 3;
      const by = y1 + ((y2 - y1) * (i + 1)) / 3;
      boxes.push({ x: Math.min(ax, bx) - 2, y: Math.min(ay, by) - 2, width: Math.abs(bx - ax) + 4, height: Math.abs(by - ay) + 4 });
    }
  };
  if (px - xl > 1) seg(xl, Yv(mLeft) + k(slopes[0]) * (xl - px), px, Yv(mLeft));
  if (xr - px > 1) seg(px, Yv(mRight), xr, Yv(mRight) + k(slopes[1]) * (xr - px));
  return { svg: parts.join(''), boxes };
}

// Herleitungsfenster neben dem Mauszeiger: V nach dem Schnittprinzip (mit Skizze, rechts vom Schnitt
// abgedeckt), M aus den Querkraftflächen. Inhalt nur neu, wenn sich Stelle oder Rechnung ändern.
let deriveKey = '';
let deriveSketch = null;
// Fensterbreite (CSS-Pixel), ab der das Herleitungs-Fenster bei V die kleine Skizze mit dem Schnitt zeigt
const DERIVE_SKETCH_MIN = 600;

function showDerivePanel(kind, x, snap, values, event) {
  const panel = $('derivePanel');
  const result = state.last && state.last.result;
  const forces = state.last && state.last.forces;
  const basis = kind === 'W' ? deflectionBasis() : null;
  if (!(kind === 'V' || kind === 'M' || (kind === 'W' && basis)) || !result || !result.ok || !forces || !forces.ok) {
    hideDerivePanel();
    return;
  }
  const atStart = Math.abs(x - forces.xmin) < 1e-9;
  // am Trägerende mit Kraft (Lager, Last an der Kragarmspitze): V links und der Sprung zurück auf 0 als Kontrolle
  const atEnd = Math.abs(x - forces.xmax) < 1e-9 && Math.abs(values.V[0]) > 1e-9;
  const side = kind === 'V' && (values.V.length === 2 || atEnd) ? 'both' : atStart ? 'right' : 'left';
  const key = `${kind}|${x}|${side}|${state.decimals}|${basis ? basis.EI : ''}`;
  const figureSvg = $('figure').querySelector('svg');
  if (key !== deriveKey || panel.__last !== state.last || panel.__figure !== figureSvg) {
    deriveKey = key;
    panel.__last = state.last;
    panel.__figure = figureSvg;
    // mit Skizze breiter, damit ihre Beschriftung lesbar bleibt
    panel.classList.toggle('wide', kind === 'V' || kind === 'W');
    panel.classList.remove('compact');
    const where = `x = ${length(x, state.decimals)} m`;
    if (kind === 'V') {
      // am Handy ohne die kleine Skizze: verkleinert wäre ihre Schrift unlesbar, und die grosse Skizze zeigt den
      // Schnitt schon (Prüfrunde 2, BS2-14)
      const sketch = document.documentElement.clientWidth >= DERIVE_SKETCH_MIN;
      panel.classList.toggle('wide', sketch);
      panel.innerHTML = `<div class="dp-head">${tr`<b>Querkraft V</b> bei ${where} · Schnitt, alle Kräfte links davon`}</div>${sketch ? '<div class="dp-sketch figure-box"></div>' : ''}`
        + `<div class="dp-body">${shearDerivation(result, forces, x, side, state.decimals)}</div>`;
      if (sketch) panel.querySelector('.dp-sketch').appendChild(deriveSketchAt(x, side));
    } else if (kind === 'W') {
      // EI mit schmalem Leerzeichen (U+2009) als Tausendertrennung wie I im Untertitel der Biegelinie (beam-line.js) und
      // „\,“ im Lösungsweg – nicht mehr mit dem Apostroph von toLocaleString (BS2-16)
      const ei = String(Math.round(basis.EI)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      panel.innerHTML = `<div class="dp-head">${tr`<b>Durchbiegung w</b> bei ${where} · Anteil jeder Last (Überlagerung)${basis.name ? ` · ${escapeHtml(basis.name)}` : ''}, EI = ${ei} kNm²`}</div>`
        + `<div class="dp-body">${deflectionDerivation(state.model, state.last, x, basis.EI, state.decimals)}</div>`;
    } else {
      const slopes = values.V.length === 2 ? values.V : [values.V[0]];
      const { html } = momentDerivation(result, forces, x, atStart, state.decimals, slopes);
      const jump = values.M.length === 2
        ? `<p class="dp-note">${tr`An der Stelle wirkt ein Einzelmoment: rechts davon ist M = ${label(values.M[1], state.decimals)} kNm.`}</p>`
        : '';
      panel.innerHTML = `<div class="dp-head">${tr`<b>Moment M</b> bei ${where} · Fläche unter der Querkraft bis zum Schnitt (in der V-Fläche: <span class="dp-pos">blau +</span>, <span class="dp-neg">rot −</span>)`}</div>`
        + `<div class="dp-body">${html}${jump}</div>`;
    }
    panel.hidden = false;
    // passt es nicht ganz auf den Bildschirm: Hinweise und Kontrolle weglassen, Skizze kleiner
    if (panel.scrollHeight > panel.clientHeight + 1) panel.classList.add('compact');
  }
  panel.hidden = false;
  placeDerivePanel(panel, kind, event);
}

// Kopie der Skizze, rechts vom Schnitt abgedeckt; die Kopie wird nur bei einer neuen Skizze neu gemacht
function deriveSketchAt(x, side) {
  const source = $('figure').querySelector('svg');
  const layout = state.layout;
  if (!source || !layout) return document.createElement('div');
  if (!deriveSketch || deriveSketch.source !== source) {
    const copy = source.cloneNode(true);
    copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    copy.removeAttribute('id');
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('.hl-layer, .hit-layer, .lever-layer, .drag-ghost, .grip, .grip-node, .grip-mid, .vertex, .pivot-toggle, .touch-layer').forEach((element) => element.remove());
    // ohne Vermassung: Die Skizze ist unten abgeschnitten, Masshilfslinien endeten sonst im Leeren (SC2-14)
    copy.querySelectorAll('.dim-ext, .dim-line, .dim-tick, .dim-line-color, .dim-tick-color').forEach((element) => element.remove());
    copy.querySelectorAll('text.dim-text, text[data-dim]').forEach((element) => {
      const parent = element.parentNode;
      if (parent && parent !== copy && parent.tagName === 'g' && !parent.hasAttribute('data-ref')) parent.remove();
      else element.remove();
    });
    copy.classList.remove('has-sel', 'has-hover', 'dragging', 'lever-focus');
    // nur der Träger mit Lasten, Lagern und Lagerkräften (ohne Vermassung und Kopfzeile): so wird er grösser
    let y1 = Infinity;
    let y2 = -Infinity;
    for (const element of source.querySelectorAll('[data-ref]')) {
      if (element.closest('.hit-layer, .hl-layer, .lever-layer, .touch-layer')) continue;
      let box;
      try { box = element.getBBox(); } catch (error) { continue; }
      if (!(box.width > 0 || box.height > 0)) continue;
      y1 = Math.min(y1, box.y);
      y2 = Math.max(y2, box.y + box.height);
    }
    const full = source.viewBox.baseVal;
    if (Number.isFinite(y1) && y2 - y1 < full.height - 30) copy.setAttribute('viewBox', `${full.x} ${Math.round(y1 - 16)} ${full.width} ${Math.round(y2 - y1 + 26)}`);
    const cut = document.createElementNS(SVG_NS, 'g');
    cut.setAttribute('class', 'dp-cut');
    cut.innerHTML = `<rect class="dp-fade"/><g class="dp-labels"></g><line class="dp-cut-line"/><text class="dp-cut-text" text-anchor="middle">${t('Schnitt')}</text>`;
    copy.appendChild(cut);
    // Beschriftungen über die Abdeckung legen: Sie werden je nach Seite ihres Lagers bzw. ihrer Last ganz gezeigt oder
    // ganz abgeblendet, nie mitten im Wort (SC2-14, BS2-14)
    const labelLayer = cut.querySelector('.dp-labels');
    const labels = [...copy.querySelectorAll('g.lbl[data-ref]')].map((element) => {
      labelLayer.appendChild(element);
      return { element, ref: element.getAttribute('data-ref') };
    });
    deriveSketch = { source, copy, labels };
  }
  const { copy, labels } = deriveSketch;
  const vb = copy.viewBox.baseVal;
  const cx = layout.X(x) + (side === 'right' ? 3 : -3);
  const beamY = state.top + (layout.zmax - state.last.forces.z0) * layout.scale;
  const rect = copy.querySelector('.dp-fade');
  rect.setAttribute('x', cx);
  rect.setAttribute('y', vb.y);
  rect.setAttribute('width', Math.max(0, vb.x + vb.width - cx));
  rect.setAttribute('height', vb.height);
  // Seite eines Elements nach seiner Lage im System: links vom Schnitt (zählt mit) oder rechts davon (abgeblendet).
  // Am Anfang (side 'right') und an einer Einzelkraft (side 'both') zählen Kräfte genau an der Stelle mit.
  const startOf = (ref) => {
    const [kind, index] = String(ref).split(':');
    const item = kind === 'S' ? state.model.supports[Number(index)] : kind === 'L' ? state.model.loads[Number(index)] : null;
    if (!item) return null;
    return item.kind === 'q' ? Math.min(item.x1, item.x2) : item.x;
  };
  for (const { element, ref } of labels) {
    const start = startOf(ref);
    const right = Number.isFinite(start) && (side === 'left' ? start > x - 1e-9 : start > x + 1e-9);
    element.classList.toggle('dp-faded', right);
  }
  // Schnittlinie über und unter dem Träger; „Schnitt“ unter dem unteren Ende (dort liegt keine Lastbeschriftung)
  const cutLine = copy.querySelector('.dp-cut-line');
  const lineBottom = Math.min(vb.y + vb.height - 16, beamY + 44);
  cutLine.setAttribute('x1', cx);
  cutLine.setAttribute('x2', cx);
  cutLine.setAttribute('y1', Math.max(vb.y + 4, beamY - 44));
  cutLine.setAttribute('y2', lineBottom);
  const cutText = copy.querySelector('.dp-cut-text');
  cutText.setAttribute('x', Math.min(vb.x + vb.width - 24, Math.max(vb.x + 24, cx)));
  cutText.setAttribute('y', lineBottom + 12);
  return copy;
}

// Das Fenster soll nichts verdecken, was zur Herleitung gehört: bei M die V-Fläche (mit den Teilflächen) und
// die M-Fläche, bei V die V-Fläche – davon nur der Teil links vom Cursor samt Plakette und Tangente, und nie
// den Zeiger selbst. Mehrere Lagen werden bewertet (verdeckte Fläche), bei Gleichstand gilt die Reihenfolge.
function placeDerivePanel(panel, kind, event) {
  const z = pageZoom();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const topbar = document.querySelector('.topbar');
  const top0 = (topbar ? Math.max(0, topbar.getBoundingClientRect().bottom) : 0) + 8;
  const cx = event && Number.isFinite(event.clientX) ? event.clientX : vw / 2;
  const cy = event && Number.isFinite(event.clientY) ? event.clientY : vh / 2;
  const kinds = kind === 'M' ? ['V', 'M'] : kind === 'W' ? ['W'] : ['V'];
  const rects = cursorSvgs().filter((s) => kinds.includes(s.dataset.kind)).map((s) => s.getBoundingClientRect());
  const keep = rects.map((r) => ({ x: r.left, y: r.top, width: Math.max(0, Math.min(r.right, cx + 80) - r.left), height: r.height }));
  // die übrigen Flächen (z. B. M und Biegelinie unter V): möglichst frei lassen, das liest man als Nächstes (BS2-14)
  const others = cursorSvgs().filter((s) => !kinds.includes(s.dataset.kind)).map((s) => {
    const r = s.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
  const pointer = { x: cx - 30, y: cy - 30, width: 60, height: 60 };
  const keepTop = rects.length ? Math.min(...rects.map((r) => r.top)) : cy;
  const keepBottom = rects.length ? Math.max(...rects.map((r) => r.bottom)) : cy;
  const bestPlace = () => {
    const w = panel.offsetWidth * z;
    const h = panel.offsetHeight * z;
    const nearX = cx - w / 2;
    const candidates = [
      [nearX, keepBottom + 8], // unter den Flächen
      [nearX, keepTop - 8 - h], // darüber
      [cx + 70, cy - h / 2], // rechts vom Cursor
      [cx - 70 - w, cy - h / 2], // links vom Cursor
      [vw - w - 8, vh - h - 8],
      [vw - w - 8, top0],
      [8, vh - h - 8],
      [8, top0],
    ];
    let best = null;
    for (const [x0, y0] of candidates) {
      const box = {
        x: Math.min(Math.max(8, x0), Math.max(8, vw - w - 8)),
        y: Math.min(Math.max(top0, y0), Math.max(top0, vh - h - 8)),
        width: w,
        height: h,
      };
      const cost = keep.reduce((sum, r) => sum + overlapArea(box, r), 0) + 0.3 * others.reduce((sum, r) => sum + overlapArea(box, r), 0)
        + 50 * overlapArea(box, pointer);
      if (!best || cost < best.cost - 1) best = { box, cost };
      if (cost === 0) break;
    }
    return best;
  };
  let best = bestPlace();
  // nirgends frei: kompakt (ohne Kontrolle und Hinweise) versuchen und nehmen, wenn es weniger verdeckt
  if (best.cost > 0 && !panel.classList.contains('compact')) {
    panel.classList.add('compact');
    const compact = bestPlace();
    if (compact.cost < best.cost) best = compact;
    else panel.classList.remove('compact');
  }
  panel.style.left = `${Math.round(best.box.x / z)}px`;
  panel.style.top = `${Math.round(best.box.y / z)}px`;
}

function hideDerivePanel() {
  const panel = $('derivePanel');
  if (panel && !panel.hidden) panel.hidden = true;
}

// Überdeckungsfläche zweier Rechtecke (mit Sicherheitsabstand)
function overlapArea(a, b, margin = 0) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + margin;
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + margin;
  return w > 0 && h > 0 ? w * h : 0;
}

// Beschriftungen einer Fläche (ohne die Zeiger-Schicht), einmal pro gezeichnetem SVG gemessen
const textBoxCache = new WeakMap();
function diagramTextBoxes(svg) {
  if (!textBoxCache.has(svg)) {
    textBoxCache.set(svg, [...svg.querySelectorAll('text')].filter((t) => !t.closest('g.diagram-cursor')).map((t) => t.getBBox()));
  }
  return textBoxCache.get(svg);
}

function hideDiagramCursor() {
  document.querySelectorAll('g.diagram-cursor').forEach((g) => g.remove());
  hideDerivePanel();
}

function initDiagramCursor() {
  const boxes = [$('diagrams'), $('deflectionDiagram')];
  for (const box of boxes) {
    box.addEventListener('pointermove', diagramCursor);
    box.addEventListener('pointerdown', diagramCursor);
    // Antippen (Touch): Cursor und Herleitung bleiben stehen, bis woanders hingetippt wird
    box.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch') hideDiagramCursor();
    });
  }
  document.addEventListener('pointerdown', (event) => {
    if (!boxes.some((box) => box.contains(event.target))) hideDiagramCursor();
  });
  // beim Scrollen wandern die Flächen unter dem festen Fenster weg: ausblenden, die nächste Bewegung zeigt es neu
  window.addEventListener('scroll', () => {
    if (!$('derivePanel').hidden || document.querySelector('g.diagram-cursor')) hideDiagramCursor();
  }, { passive: true });
}

function initTermHover() {
  const solution = $('solution');
  solution.addEventListener('pointerover', (event) => {
    const element = event.target.closest('[data-term]');
    if (!element || element === activeTerm) return;
    if (activeTerm) hideTerm();
    showTerm(element, event);
  });
  solution.addEventListener('pointerout', (event) => {
    // Antippen (Touch): bleibt stehen, bis woanders hingetippt wird
    if (event.pointerType === 'touch') return;
    const element = event.target.closest('[data-term]');
    if (!element || (event.relatedTarget && element.contains(event.relatedTarget))) return;
    hideTerm();
  });
  solution.addEventListener('pointermove', (event) => { if (activeTerm) positionTip(event); });
  // Das blaue Fenster zum Formelzeichen (shared/term-tips.js, legt initTermTips an) geht auf, zu oder wandert beim
  // Blättern mit: den Glied-Hinweis gleich neu legen, damit er nie darauf liegt (termTipSpot). Geht es zu, während
  // der Zeiger auf dem Zeichen bleibt (Esc, nochmals tippen), wartet der Hinweis nicht mehr darauf.
  const symbolPop = document.querySelector('.sym-tip-pop');
  if (symbolPop) {
    new MutationObserver(() => {
      if (!activeTerm) return;
      if (symbolPop.hidden && tipPointer && tipPointer.symbol) tipSettled = tipPointer.symbol;
      positionTip();
    }).observe(symbolPop, { attributes: true, attributeFilter: ['hidden', 'style'] });
  }
  document.addEventListener('pointerdown', (event) => {
    if (activeTerm && event.pointerType === 'touch' && !event.target.closest('[data-term]')) hideTerm();
  });
  // Beim Scrollen das Fenster nachführen (Skizze kommt ins Bild oder verschwindet) und den Hinweis neben ihm halten
  window.addEventListener('scroll', () => {
    if (!activeTerm) return;
    showFigurePeek();
    positionTip();
  }, { passive: true });
}

// ---------- Cursor-Koordinaten (Haken „Koordinaten“) ----------

function hideCursorCoords() {
  const layer = $('figure').querySelector('.cursor-layer');
  if (layer) layer.remove();
}

// Fadenkreuz und Anzeige x | z in Metern am Mauszeiger, ohne die Skizze neu zu zeichnen.
function showCursorCoords(event) {
  state.lastPointer = { x: event.clientX, y: event.clientY };
  renderCursorLayer();
}

// Etikett am Mauszeiger: Koordinaten (Haken „Koordinaten“, mit Fadenkreuz) und beim Ziehen
// die Verschiebung Δx/Δz bzw. die Stablänge L. Wird nach jedem Neuzeichnen wieder eingesetzt.
function renderCursorLayer() {
  const svg = $('figure').querySelector('svg');
  const layout = state.layout;
  const pointer = state.lastPointer;
  const dragText = drag && drag.moved ? state.dragInfo : '';
  if (!svg || !pointer || (!state.view.coords && !dragText)) {
    hideCursorCoords();
    return;
  }
  const ctm = svg.getScreenCTM();
  if (!ctm || !layout || !Number.isFinite(state.top)) return;
  const point = new DOMPoint(pointer.x, pointer.y).matrixTransform(ctm.inverse());
  const x = layout.xmin + (point.x - layout.offsetX) / layout.scale;
  const z = layout.zmax - (point.y - state.top) / layout.scale;
  let layer = svg.querySelector('.cursor-layer');
  if (!layer) {
    layer = document.createElementNS(SVG_NS, 'g');
    layer.setAttribute('class', 'cursor-layer');
    layer.innerHTML = '<line class="cursor-line"/><line class="cursor-line"/><rect class="cursor-chip" rx="4" height="19"/><text class="cursor-text"/>';
    svg.appendChild(layer);
  }
  const [vertical, horizontal] = layer.querySelectorAll('line');
  const width = svg.viewBox.baseVal.width;
  const viewY = svg.viewBox.baseVal.y;
  const height = viewY + svg.viewBox.baseVal.height;
  const set = (element, attrs) => Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
  const showLines = state.view.coords;
  set(vertical, { x1: point.x, y1: viewY, x2: point.x, y2: height, visibility: showLines ? 'visible' : 'hidden' });
  set(horizontal, { x1: 0, y1: point.y, x2: width, y2: point.y, visibility: showLines ? 'visible' : 'hidden' });
  const text = layer.querySelector('text');
  const coords = state.view.coords ? `x = ${label(x, 2)} m  ·  z = ${label(z, 2)} m` : '';
  text.textContent = [coords, dragText].filter(Boolean).join('   |   ');
  const chipWidth = text.getComputedTextLength() + 14;
  const left = point.x + 14 + chipWidth > width ? point.x - 14 - chipWidth : point.x + 14;
  const top = point.y + 16 + 19 > height ? point.y - 16 - 19 : point.y + 16;
  set(layer.querySelector('rect'), { x: left, y: top, width: chipWidth });
  set(text, { x: left + 7, y: top + 13.5 });
}

function init() {
  const select = $('exampleSelect');
  // in Gruppen (Einfeld, Durchlauf, Einspannung); ein Beispiel ohne Gruppe käme am Ende dazu
  const option = (e) => `<option value="${e.id}">${escapeHtml(t(e.title))}</option>`;
  const grouped = new Set(EXAMPLE_GROUPS.flatMap((group) => group.ids));
  select.innerHTML = `<option value="">${t('– eigenes System –')}</option>`
    + EXAMPLE_GROUPS.map((group) => `<optgroup label="${escapeHtml(t(group.title))}">${group.ids.map(exampleById).filter(Boolean).map(option).join('')}</optgroup>`).join('')
    + EXAMPLES.filter((e) => !grouped.has(e.id)).map(option).join('');
  // Kopfzeile (am Handy „☰ Menü“, beim Blättern bleibt nur die Knopfzeile) vor dem Messen der Schriftgrösse
  initHeader();

  const initial = initialModel();
  state.model = initial.model;
  state.exampleId = initial.exampleId;
  // Titel eines Beispiels in der Sprache der Seite: auch nach einem Sprachwechsel, solange er nicht geändert wurde
  // (gespeichert als exampleTitle; ältere Stände: der deutsche Titel). Mit dem Titel kommt auch die Quellenzeile zurück.
  const example = state.exampleId ? exampleById(state.exampleId) : null;
  if (example && (!state.model.title || initial.exampleTitle || state.model.title === example.title)) state.model.title = t(example.title);

  renderInputs();
  // Bemessung (Träger, Stütze): eigene Karte, rechnet mit M, V und den Auflagerkräften des Systems
  initDesign({
    getDesign: () => state.model.design,
    getLast: () => state.last,
    getDecimals: () => state.decimals,
    getExplain: () => state.view.explain,
    getLayout: () => state.layout,
    getEnabled: () => state.view.design,
    setEnabled: (on) => { state.view.design = on; },
    onChange: storeModel,
    // BeamSmith: aktuelles Modell (für die Neuberechnung mit dem Eigengewicht eines Profils) und
    // „Profil übernehmen“ wie in der Desktop-App: E, I, A und Eigengewicht g des Profils in die Karte „Träger“
    getModel: () => state.model,
    // Bemessung neu gerechnet: Biegelinie mit dem gewählten Profil (bzw. wieder mit der Karte „Träger“)
    // Biegelinie im Bild und im Schritt „Biegelinie“ des Lösungswegs nachführen (gleiche Grundlage, BS-5)
    redrawDeflection: () => {
      if (!state.last) return;
      drawDeflection();
      if (JSON.stringify(deflectionInfo()) !== solutionBasis) scheduleSolution(true);
    },
    applyProfile: ({ name, E, I, A, g, selfWeight }) => {
      const before = clone(state.model);
      const beam = state.model.beam;
      state.model.beam = {
        ...beam,
        E, I, A,
        g: Number.isFinite(g) ? Math.round(g * 1e6) / 1e6 : beam.g,
        selfWeight: selfWeight === undefined ? beam.selfWeight : !!selfWeight,
        profile: String(name || '').slice(0, 60),
      };
      state.exampleId = '';
      $('exampleSelect').value = '';
      renderBeamTable();
      // zeigen, wohin übernommen wurde: Felder der Karte „Träger“ leuchten auf (und kommen ins Bild)
      flashChanges(before, { scroll: true });
      scheduleUpdate();
    },
  });
  // vor dem ersten Zeichnen, damit die Schritte gleich richtig offen oder zu sind.
  // Lösungsweg: Übersicht (zu) · Prüfung (offen, ohne Erklärungen) · Erklärt (offen, mit „Warum?“-Boxen).
  // Gilt für beide Apps (gemeinsamer Speicher); ein altes „Schritt für Schritt erklären“ wird übernommen.
  const solMode = initModeSwitch($('solMode'), (mode) => {
    state.view.explain = mode === 'explain';
    storeModel();
    scheduleUpdate();
  }, state.view.explain ? 'explain' : 'overview');
  state.view.explain = solMode === 'explain';
  // Stufe „Erklärt“: Erklärung beim Überfahren und Antippen der Formelzeichen (shared/term-tips.js)
  initTermTips();
  // Schriftgrösse (A− 100 % A+): Skizze und Diagramme neu zeichnen, weil sich die Breite ändert
  // initZoom ruft den Rückruf schon beim Einrichten auf; das erste Zeichnen macht update() unten. Vorher plante das
  // ein zweites volles update() im nächsten Bild (Prüfrunde 12.12.: bei 512 Lasten 1.4 s, am Handy 7–10 s doppelt).
  let zoomReady = false;
  initZoom($('zoomControl'), () => { if (zoomReady) scheduleUpdate(); });
  // Sprache: Seite neu laden; speichert der Browser nichts, reist das System in der Adresse mit (BS2-2)
  // ↶/↷: der Verlauf reist im Sitzungsspeicher mit (stashHistoryForReload)
  initLangSwitch($('langControl'), { link: () => `#m=${encodeModel(state.model)}`, beforeReload: stashHistoryForReload });
  initJumpBar();
  // Menü „Ansicht“: ragt es rechts hinaus (mittlere Fensterbreite, Schrift-Zoom), nach links aufklappen
  document.querySelectorAll('.view-menu').forEach((menu) => menu.addEventListener('toggle', () => {
    const panel = menu.querySelector('.view-menu-panel');
    if (!menu.open || !panel) return;
    panel.classList.remove('to-left');
    // im Breitbild endet der sichtbare Bereich am Rand der Skizzen-Spalte (eigener Bildlauf)
    const column = wideFigureColumn();
    const right = column ? Math.min(column.getBoundingClientRect().right, document.documentElement.clientWidth) : document.documentElement.clientWidth;
    if (panel.getBoundingClientRect().right > right - 8) panel.classList.add('to-left');
  }));
  zoomReady = true;
  update();
  // KaTeX wird als normales Skript geladen; falls es noch fehlt, nach dem Laden neu setzen.
  if (!window.katex) window.addEventListener('load', update, { once: true });

  const inputs = document.querySelector('.inputs');
  inputs.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'titleInput') {
      historyKey = 'title';
      state.model.title = target.value;
      scheduleUpdate();
      return;
    }
    if (target.matches('input[data-field]')) {
      const row = target.closest('tr[data-index]');
      const table = target.closest('table');
      historyKey = `${table ? table.id : ''}:${row ? row.dataset.index : ''}:${target.dataset.field}`;
      setField(target);
      state.exampleId = '';
      $('exampleSelect').value = '';
      scheduleUpdate();
    }
  });
  inputs.addEventListener('focusin', (event) => {
    if (spanTarget(event.target)) startSpanEdit(event.target);
  });
  // nach dem Verlassen des Feldes gilt der neue Stand (change kommt vorher und zeigt, was verschoben wurde)
  inputs.addEventListener('focusout', (event) => {
    if (spanTarget(event.target)) spanBase = null;
  });
  // Tabelle → Skizze: das geänderte Element ploppt in der Skizze auf (gleich in beiden Apps)
  inputs.addEventListener('change', (event) => {
    const ref = fieldRef(event.target);
    if (ref) popFigure([ref]);
  });
  inputs.addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches(SPAN_FIELDS) || target.matches(POSITION_FIELDS)) {
      const moved = keepOnBeam(target);
      // Enter: Feld bleibt aktiv, weiteres Tippen geht vom neuen Stand aus
      spanBase = null;
      if (document.activeElement === target) startSpanEdit(target);
      // beim Tippen schon begrenzt (update): dann steht im Feld noch die eingetippte Zahl
      const row = target.closest('tr[data-index]');
      const item = row && target.matches(POSITION_FIELDS)
        ? (target.closest('#supportTable') ? state.model.supports : state.model.loads)[Number(row.dataset.index)]
        : null;
      const typed = parseNumber(target.value, 'm');
      const clipped = item && Number.isFinite(typed) && Number.isFinite(item[target.dataset.field]) && Math.abs(item[target.dataset.field] - typed) > 1e-9;
      if (moved.length || clipped) {
        toast(spanMessage(moved.length ? moved : [{ kind: target.closest('#supportTable') ? 'support' : 'load', index: Number(row.dataset.index) }]), 5000);
        // erst nach dem Fokuswechsel (Tab) neu zeichnen, sonst ginge der Fokus mit der alten Zeile verloren
        setTimeout(() => {
          refreshPositionTables();
          if (spanBase) startSpanEdit(document.activeElement);
        }, 0);
        scheduleUpdate();
      }
    }
    if (target.matches('select[data-field]')) {
      setField(target);
      state.exampleId = '';
      $('exampleSelect').value = '';
      scheduleUpdate();
    } else if (target.matches('#loadTable input[data-field="value"], #loadTable input[data-field="value2"]')) {
      // Minus beim Verlassen des Feldes in die Pfeilrichtung übernehmen (↓ −50 wird ↑ 50; bei Trapezlasten
      // zählt der erste Wert ungleich 0)
      const row = target.closest('tr[data-index]');
      const index = row ? Number(row.dataset.index) : -1;
      const load = state.model.loads[index];
      const flipped = load ? positiveLoad(load) : load;
      if (load && flipped !== load) {
        state.model.loads[index] = flipped;
        const active = document.activeElement;
        const activeRow = active && active.closest && active.closest('#loadTable tr[data-index]');
        const keep = activeRow ? { index: activeRow.dataset.index, field: active.dataset.field } : null;
        historyKey = `loadTable:${index}:${target.dataset.field}`;
        renderLoadTable();
        if (keep && keep.field) {
          const again = document.querySelector(`#loadTable tr[data-index="${keep.index}"] [data-field="${keep.field}"]`);
          if (again) again.focus();
        }
        scheduleUpdate();
      }
    } else if (target.matches('#supportTable input[data-field="x"]')) {
      // Lager beim Verlassen des Feldes nach ihrer Lage ordnen und neu benennen. Das Ziel von Tab lag in der alten
      // Tabelle: ist der Fokus danach weg, folgt er dem Lager in seine neue Zeile (✕ dahinter, sonst x)
      const row = target.closest('tr[data-index]');
      const support = row ? state.model.supports[Number(row.dataset.index)] : null;
      if (sortSupports()) {
        renderSupportTable();
        renderPivotSelect();
        scheduleUpdate();
        setTimeout(() => {
          const active = document.activeElement;
          if (active && active !== document.body && document.contains(active)) return;
          const newRow = document.querySelector(`#supportTable tr[data-index="${state.model.supports.indexOf(support)}"]`);
          const next = newRow && (newRow.querySelector('[data-action="remove-support"]') || newRow.querySelector('input[data-field="x"]'));
          if (next) next.focus();
        }, 0);
      }
    } else if (target.id === 'pivotSelect') {
      setPivot(target.value);
    } else if (target.matches('input[data-pivot]')) {
      setPivot(target.dataset.pivot);
    } else if (target.id === 'decimalsSelect') {
      state.decimals = Number(target.value);
      scheduleUpdate();
    }
  });
  inputs.addEventListener('click', (event) => {
    const issue = event.target.closest('button[data-goto]');
    if (issue) {
      gotoIssue(issue.dataset.goto);
      return;
    }
    // Klick irgendwo in eine Tabellenzeile (auch auf „A“, „P1“ oder in eine Lücke) wählt das Element an.
    // Eingabefelder und Auswahllisten erledigen das selbst über den Fokus.
    const row = event.target.closest('tr[data-index]');
    if (row && !event.target.closest('button, input, select, label')) setSelection([rowRef(row)], 'row');
    const button = event.target.closest('button[data-action]');
    if (button) handleAction(button.dataset.action, button);
  });
  // Zeile unter der Maus bzw. mit dem Cursor: zugehöriges Element in der Skizze markieren
  inputs.addEventListener('pointerover', (event) => {
    setHover(fieldRef(event.target), 'table');
  });
  inputs.addEventListener('pointerleave', () => setHover(null));
  inputs.addEventListener('focusin', (event) => {
    const row = event.target.closest('tr[data-index]');
    // Karte „Träger“: nur L wählt das Trägerende; E, I, A und g wählen nichts (fieldRef)
    if (row) setSelection([fieldRef(event.target)], 'table');
  });
  inputs.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (next && next.closest && next.closest('tr[data-index]')) return;
    if (state.selectionSource === 'table') setSelection([], '');
  });

  select.addEventListener('change', () => {
    if (select.value) loadExample(select.value);
  });
  const figureBox = $('figure');
  figureBox.addEventListener('pointerdown', figurePointerDown);
  figureBox.addEventListener('blur', () => figureBox.classList.remove('pointer-focus'));
  figureBox.addEventListener('keydown', (event) => { if (event.key === 'Tab') figureBox.classList.remove('pointer-focus'); });
  figureBox.addEventListener('click', (event) => {
    const dim = event.target.closest('[data-dim]');
    if (dim) openDimEditor(dim);
  });
  $('solution').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-pivot]');
    if (button) setPivot(button.dataset.pivot);
  });
  figureBox.addEventListener('pointermove', moveDrag);
  figureBox.addEventListener('pointerup', endDrag);
  // Am Handy übernimmt der Browser einen senkrechten Wisch als Rollen (pointercancel): nichts ändern (BS2-3)
  figureBox.addEventListener('pointercancel', (event) => {
    if (drag && drag.touch && event.pointerId === drag.pointerId) touchScrolled();
    else endDrag(event);
  });
  figureBox.addEventListener('lostpointercapture', endDrag);
  // Steht das Ziehen fest (waagrecht begonnen, langes Drücken oder Griff), rollt die Seite nicht mehr mit.
  // Die Touch-Ereignisse gehen immer an das zuerst berührte Element; die Skizze wird beim Antippen aber neu
  // gezeichnet (Auswahl), dann hängt es nicht mehr im Dokument. Darum hört das Element selbst mit.
  const holdPage = (event) => {
    if (drag && drag.touch && (drag.moved || drag.longPress || drag.grip) && event.cancelable) event.preventDefault();
  };
  figureBox.addEventListener('touchmove', holdPage, { passive: false });
  figureBox.addEventListener('touchstart', (event) => {
    const target = event.target;
    if (!target || target === figureBox) return;
    const done = () => {
      target.removeEventListener('touchmove', holdPage);
      target.removeEventListener('touchend', done);
      target.removeEventListener('touchcancel', done);
    };
    target.addEventListener('touchmove', holdPage, { passive: false });
    target.addEventListener('touchend', done);
    target.addEventListener('touchcancel', done);
  }, { passive: true });
  figureBox.addEventListener('contextmenu', (event) => {
    if (drag && drag.touch) event.preventDefault();
  });
  figureBox.addEventListener('pointerover', (event) => {
    if (drag) return;
    const target = event.target.closest('[data-ref]');
    setHover(target ? target.getAttribute('data-ref') : null);
  });
  figureBox.addEventListener('pointerleave', () => { if (!drag) setHover(null); });
  figureBox.addEventListener('pointermove', showCursorCoords);
  figureBox.addEventListener('pointerleave', () => {
    if (drag) return;
    state.lastPointer = null;
    hideCursorCoords();
  });

  // Farbschema: Auto (folgt dem System), Hell, Dunkel – gemeinsam mit den anderen Apps (shared/ui-prefs.js); die
  // alte Wahl unter „beamsmith-theme“ wird einmal übernommen. Ein anderer Tab, der umstellt, wirkt hier sofort mit.
  initTheme($('themeButton'), { own: 'beamsmith-theme' });
  document.addEventListener('keydown', (event) => {
    // Esc beim Ziehen: zurück auf die alte Lage
    if (event.key === 'Escape' && drag) {
      revertDrag();
      event.preventDefault();
      return;
    }
    if (event.key === 'Escape' && state.selection.length) {
      setSelection([], '');
      if (document.activeElement && document.activeElement.closest('tr[data-index]')) document.activeElement.blur();
      return;
    }
    // Pfeiltasten: Auswahl um einen Rasterschritt verschieben (mit Umschalttaste zehn)
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    // Tippen heisst nur: Fokus in einem Textfeld (dort gelten Strg+Z und die Pfeile im Feld). Haken, Knöpfe und
    // Auswahllisten geben Strg+Z/Y an die App; Auswahllisten und Optionsfelder (DP) nutzen die Pfeile selbst
    const field = event.target && event.target.closest ? event.target.closest('input, select, textarea, [contenteditable]') : null;
    const typing = !!field && (field.tagName === 'TEXTAREA' || field.isContentEditable
      || (field.tagName === 'INPUT' && TEXT_INPUT_TYPES.includes(String(field.type || 'text').toLowerCase())));
    const ownArrows = typing || (!!field && (field.tagName === 'SELECT' || (field.tagName === 'INPUT' && field.type === 'radio')));
    // Strg+Z / Strg+Y (Strg+Umschalt+Z): ganzes Modell; in einem Textfeld bleibt das Rückgängig des Felds
    const key = String(event.key || '').toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !typing && (key === 'z' || key === 'y')) {
      stepHistory(key === 'z' && !event.shiftKey);
      event.preventDefault();
      return;
    }
    const plainKey = !event.ctrlKey && !event.metaKey && !event.altKey;
    // Entf, Rücktaste und Pfeiltasten ändern das System nur mit dem Fokus in der Skizze oder in einer Zeile der
    // Eingabetabellen (wie Fachwerker): Wer nach einem Klick in die Ergebnisse den Lösungsweg liest, rollt mit den
    // Pfeilen nur die Seite
    const inScope = !!(event.target && event.target.closest && event.target.closest(EDIT_SCOPE));
    // Entf bzw. Rücktaste ausserhalb eines Felds: gewählte Lager und Lasten löschen (wie Fachwerker); ↶ holt sie zurück
    if ((event.key === 'Delete' || event.key === 'Backspace') && plainKey && inScope && state.selection.length && !drag && !field) {
      if (deleteSelection()) event.preventDefault();
      return;
    }
    // Skizze mit der Tastatur: Tab wählt darin nacheinander Lager, Lasten und Trägerende, Umschalt+Tab rückwärts;
    // nach dem letzten (bzw. vor dem ersten) geht der Fokus weiter wie sonst
    if (event.key === 'Tab' && plainKey && !drag && document.activeElement === $('figure')) {
      if (tabFigure(event.shiftKey ? -1 : 1)) event.preventDefault();
      return;
    }
    if (arrows[event.key] && inScope && state.selection.length && !drag && !ownArrows) {
      const step = state.view.step * (event.shiftKey ? 10 : 1);
      // je Auswahl ein eigener Schritt: gehaltene Pfeile am selben Element bleiben einer, ein anderes Element nicht
      historyKey = `nudge:${state.selection.join(',')}`;
      nudgeSelection(arrows[event.key][0] * step, arrows[event.key][1] * step);
      event.preventDefault();
    }
  });
  // Neue Kartenbreite (Fenstergrösse, Bildlaufleiste, Breitbild): Skizze und Diagramme 1:1 neu zeichnen. Solange der
  // Griff des Breitbilds gezogen wird, wird die Zeichnung nur gestreckt; neu gezeichnet wird beim Loslassen.
  let lastWidth = figureWidth();
  const relayout = () => {
    lastWidth = figureWidth();
    scheduleUpdate();
  };
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      const width = figureWidth();
      if (width !== lastWidth && !drag && !document.documentElement.classList.contains('split-dragging')) relayout();
    }).observe(figureBox);
  }
  // Breitbild (Knopf in der Kopfzeile, nur ab 1400 px): Eingabe, Skizze und Ergebnisse nebeneinander
  initWide({ onLayout: relayout, onDrag: () => { if (state.last) { hideDiagramCursor(); drawFigure(); drawDiagrams(); } }, toast });
  // Ausdruck immer mit allen Massen und ohne Markierung, Skizze und Flächen in der Breite der Seite. Die Auswahl
  // wird nur für den Druck aufgehoben und danach wiederhergestellt.
  let printSelection = null;
  window.addEventListener('beforeprint', () => {
    // entprellter Lösungsweg: im Ausdruck der aktuelle Stand
    flushSolution();
    printSelection = state.selection.length ? { list: [...state.selection], source: state.selectionSource } : null;
    if (state.selection.length || state.hover) clearSelection();
    printing = true;
    redrawDrawings();
  });
  window.addEventListener('afterprint', () => {
    printing = false;
    if (printSelection && !state.selection.length) {
      state.selection = printSelection.list;
      state.selectionSource = printSelection.source;
    }
    printSelection = null;
    redrawDrawings();
  });

  // Darstellung der Skizze: Einrasten, Raster, Winkel
  $('snapCheck').checked = state.view.snap;
  $('snapPointsCheck').checked = state.view.snapPoints;
  $('snapPointsCheck').disabled = !state.view.snap;
  $('gridCheck').checked = state.view.grid;
  $('gridSelect').value = String(state.view.step);
  $('highlightSelect').value = state.view.highlight;
  $('dimCheck').checked = state.view.dim;
  $('coordCheck').checked = state.view.coords;
  $('leverCheck').checked = state.view.lever;
  // Cursor in den Flächen und die Herleitung dazu (V: Schnittprinzip, M: Querkraftflächen)
  $('cursorCheck').checked = state.view.cursor;
  $('deriveCheck').checked = state.view.derive;
  $('deriveCheck').disabled = !state.view.cursor;
  $('cursorCheck').addEventListener('change', (event) => {
    state.view.cursor = event.target.checked;
    $('deriveCheck').disabled = !state.view.cursor;
    storeModel();
    if (!state.view.cursor) hideDiagramCursor();
  });
  $('deriveCheck').addEventListener('change', (event) => {
    state.view.derive = event.target.checked;
    storeModel();
    // Flächen und Tangente gehören zur Herleitung: mit dem Fenster weg (die nächste Bewegung zeigt den Cursor neu)
    hideDiagramCursor();
  });
  $('scaleCheck').checked = state.view.scaleMode;
  initTermHover();
  initDiagramCursor();
  // Ohne Netz sagt der Foto-Dialog das gleich beim Öffnen und sperrt „Auswerten“ (shared/photo-import.js, BS2-22)
  initPhotoImport({ app: PHOTO_APP, isTask: isPhotoTask, apply: applyPhotoTask });
  // Offline-Speicher und Hinweis „Neue Version da“ (nur auf der Website)
  initServiceWorker();
  // Sprunglinks „Zur Skizze“ und „Zum Ergebnis“ (erste Elemente der Seite, nur mit Tab sichtbar, BS2-19 wie
  // StatiCulator SC2-18): ohne #-Eintrag in der Adresse; das Ziel bekommt den Fokus, Tab geht von dort weiter
  document.querySelectorAll('.skip-link[data-skip]').forEach((link) => link.addEventListener('click', (event) => {
    event.preventDefault();
    const target = $(link.dataset.skip);
    if (!target) return;
    const focusTarget = target.id === 'figure' ? target : target.querySelector('h2') || target;
    if (!focusTarget.hasAttribute('tabindex')) focusTarget.setAttribute('tabindex', '-1');
    target.scrollIntoView({ block: target.id === 'figure' ? 'center' : 'start' });
    focusTarget.focus({ preventScroll: true });
  }));
  initSelfCheck({ getLast: () => state.last, getDecimals: () => state.decimals });
  watchInvalid();
  updateSelfCheck();
  // Farbschema der V- und M-Fläche (nur CSS, kein Neuzeichnen nötig)
  $('schemeSelect').value = state.view.scheme;
  $('diagrams').dataset.scheme = state.view.scheme;
  $('deflectionDiagram').dataset.scheme = state.view.scheme;
  $('schemeSelect').addEventListener('change', (event) => {
    state.view.scheme = event.target.value;
    $('diagrams').dataset.scheme = state.view.scheme;
    $('deflectionDiagram').dataset.scheme = state.view.scheme;
    storeModel();
  });
  initScaleCard();
  // Menüs „Ansicht“ und „Bild speichern“: schliessen bei einem Klick daneben und mit Esc
  for (const menu of [$('viewMenu'), $('exportMenu')]) {
    document.addEventListener('pointerdown', (event) => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !menu.open) return;
      menu.open = false;
      menu.querySelector('summary').focus();
      event.stopPropagation();
    });
    // Fokus per Tab aus dem Menü hinaus: Menü schliessen
    menu.addEventListener('focusout', (event) => {
      if (menu.open && event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
  }
  $('exportMenu').addEventListener('click', (event) => {
    const button = event.target.closest('[data-export]');
    if (!button) return;
    $('exportMenu').open = false;
    saveImage(button.dataset.export);
  });
  document.querySelector('.figure-tools').addEventListener('change', (event) => {
    const target = event.target;
    if (target.id === 'highlightSelect') {
      state.view.highlight = HIGHLIGHTS.includes(target.value) ? target.value : 'frame';
      storeModel();
      applyHighlight();
      return;
    }
    if (target.id === 'scaleCheck') {
      // Massstab-Modus: Karte einblenden und die Skizze nach den Massstäben zeichnen
      state.view.scaleMode = target.checked;
      storeModel();
      renderScaleCard();
      scheduleFigure();
      return;
    }
    if (target.id === 'leverCheck') {
      state.view.lever = target.checked;
      storeModel();
      drawSelectionLever();
      return;
    }
    if (target.id === 'coordCheck') {
      state.view.coords = target.checked;
      storeModel();
      if (!target.checked) hideCursorCoords();
      return;
    }
    if (target.id === 'dimCheck') {
      state.view.dim = target.checked;
      storeModel();
      applyHighlight();
      return;
    }
    if (target.id === 'snapCheck') {
      state.view.snap = target.checked;
      $('snapPointsCheck').disabled = !target.checked;
    } else if (target.id === 'snapPointsCheck') state.view.snapPoints = target.checked;
    else if (target.id === 'gridCheck') state.view.grid = target.checked;
    else if (target.id === 'gridSelect') state.view.step = Number(target.value);
    else return;
    storeModel();
    scheduleFigure();
  });

  $('newButton').addEventListener('click', () => {
    cancelDrag();
    rememberCurrent();
    const empty = emptyModel();
    state.model = sanitizeModel({ ...empty, design: fitDesign(state.model.design, empty, null) });
    resetSteps();
    state.exampleId = '';
    clearSelection();
    resetImport();
    history.replaceState(null, '', location.pathname + location.search);
    renderInputs();
    update();
    // was „Neu“ macht und wie man zurückkommt (X-3)
    toast(t('Neu angefangen. ↶ holt den bisherigen Stand zurück.'), 4000);
  });
  $('undoButton').addEventListener('click', () => stepHistory(true));
  $('redoButton').addEventListener('click', () => stepHistory(false));
  $('shareButton').addEventListener('click', copyShareLink);
  $('saveButton').addEventListener('click', saveFile);
  $('openButton').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (event) => {
    openFile(event.target.files[0]);
    event.target.value = '';
  });
  $('printButton').addEventListener('click', () => window.print());
  renderRecent();
  $('recentSelect').addEventListener('change', (event) => {
    if (event.target.value !== '') restoreRecent(Number(event.target.value));
    renderRecent();
  });
  // Name für die Kopfzeile im Ausdruck (bleibt im Browser gespeichert); Kopfzeile vor jedem Drucken füllen
  const NAME_KEY = 'beamsmith-name';
  try { $('nameInput').value = localStorage.getItem(NAME_KEY) || ''; } catch (error) { /* ohne Speicher */ }
  $('nameInput').addEventListener('input', () => {
    try { localStorage.setItem(NAME_KEY, $('nameInput').value.trim()); } catch (error) { /* ohne Speicher */ }
  });
  window.addEventListener('beforeprint', () => {
    const name = $('nameInput').value.trim();
    // ohne Titel wie die Überschrift der Seite (#taskTitle)
    $('printTitle').textContent = (state.model.title || '').trim() || t('Eigenes System');
    $('printName').textContent = name;
    $('printName').classList.toggle('blank', !name);
    $('printDate').textContent = new Date().toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  });
  // Link im offenen Tab (BS2-24): Der Browser legt dafür einen Verlaufseintrag an. Er bekommt die blanke Adresse
  // (replaceState) und merkt sich, welcher Link es war; „Zurück“ holt beim ersten Druck das System von vorher,
  // „Vor“ öffnet den Link wieder. Das System von vorher liegt ausserdem unter „Zuletzt“.
  const linkBefore = new Map();
  // Kennung = Zeitpunkt: wächst auch über ein Neuladen hinweg (ältere Einträge haben kleinere Kennungen)
  let linkEntry = history.state && history.state.beamsmithLink ? history.state.beamsmithLink : null;
  let linkCount = 0;
  const openLink = (code) => {
    const { model: linked, settings } = decodeModel(code);
    cancelDrag();
    const before = { model: clone(state.model), exampleId: state.exampleId };
    const kept = rememberModel(state.model, state.exampleId);
    clearSelfCheck();
    state.model = linked;
    applySettings(settings);
    resetSteps();
    state.exampleId = '';
    clearSelection();
    // ein anderes System: Hinweis und Originalfoto eines früheren Foto-Imports gehören nicht mehr dazu
    resetImport();
    renderInputs();
    update();
    toast(kept ? t('Link geöffnet. Dein bisheriges System liegt unter „Zuletzt“.') : t('Link geöffnet.'), 5000);
    return before;
  };
  window.addEventListener('hashchange', () => {
    const hash = location.hash.replace(/^#/, '');
    if (!hash.startsWith('m=')) return;
    const id = Math.max(Date.now(), linkCount + 1);
    linkCount = id;
    history.replaceState({ beamsmithLink: id, code: hash.slice(2) }, '', location.pathname + location.search);
    try {
      linkBefore.set(id, openLink(hash.slice(2)));
      linkEntry = id;
    } catch (error) {
      toast(t('Der Link enthält kein gültiges System.'));
    }
  });
  window.addEventListener('popstate', (event) => {
    const arriving = event.state && event.state.beamsmithLink ? event.state : null;
    const leaving = linkEntry;
    linkEntry = arriving ? arriving.beamsmithLink : null;
    if (leaving !== null && (!arriving || arriving.beamsmithLink < leaving) && linkBefore.has(leaving)) {
      // zurück vor den Link: das System von damals
      const before = linkBefore.get(leaving);
      cancelDrag();
      rememberCurrent();
      state.model = sanitizeModel(before.model);
      state.exampleId = before.exampleId && exampleById(before.exampleId) ? before.exampleId : '';
      resetSteps();
      clearSelection();
      resetImport();
      $('exampleSelect').value = state.exampleId;
      renderInputs();
      update();
      toast(t('Zurück: das System von vor dem Link.'), 4000);
    } else if (arriving && (leaving === null || arriving.beamsmithLink > leaving)) {
      // wieder vor: den Link noch einmal öffnen
      try {
        linkBefore.set(arriving.beamsmithLink, openLink(arriving.code));
      } catch (error) {
        toast(t('Der Link enthält kein gültiges System.'));
      }
    }
  });
  // Zwei Tabs (BS2-5): Hat ein anderer Tab gespeichert, behält dieser Tab seinen Stand; der andere kommt unter
  // „Zuletzt“, einmal mit Hinweis. „Zuletzt“ gilt sofort in allen Tabs (das Farbschema: shared/ui-prefs.js initTheme).
  let tabNoticeShown = false;
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      // nur melden, wenn der andere Tab wirklich ein anderes System hat (nicht beim blossen Öffnen)
      if (rememberForeign(event.newValue) && !tabNoticeShown) {
        tabNoticeShown = true;
        toast(t('In einem anderen Tab geändert. Dieser Tab behält seinen Stand; der andere liegt unter „Zuletzt“.'), 6000);
      }
    } else if (event.key === RECENT_KEY && document.activeElement !== $('recentSelect')) {
      renderRecent();
    }
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
