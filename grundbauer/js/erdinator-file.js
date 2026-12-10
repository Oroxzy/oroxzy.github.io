// Projektdatei .erdinator der Desktop-App Erdinator lesen und schreiben. Läuft ohne DOM.
//
// Format (Desktop ErdinatorToolbarSteuerung.ProjektDateiText / ProjektJsonTextAusDateiText):
//   ERDINATOR-PROJEKT\nFormat-Version: 1\nPayload: JSON\n\n{ … }
// Reines JSON, das mit „{“ beginnt, wird auch gelesen. Höchstens 2 MiB; CRLF/CR werden zu LF, ein BOM fällt weg.
// Das JSON ist flach: format = "ErdinatorProject", version = 1, Eingaben meist als Text (wie in den Eingabefeldern,
// Komma oder Punkt), Schichten als schicht_<i>_<feld>, Stützmauer-Masse als Zahlen in cm.
//
// parseErdinatorFile prüft so streng wie die Desktop-App (ValidiereProjekt): Was die Desktop-App ablehnt, lehnt auch
// das Web ab. Danach setzt es wie die Desktop-App beim Laden die Vorgaben des Rechenmodus (AktualisiereModusNachProjekt-
// Laden) und schickt das Ergebnis durch sanitizeModel.
// writeErdinatorFile schreibt die Felder in der Reihenfolge der Desktop-App (ProjektAlsJson); Angaben, die nur das Web
// kennt, stehen unter dem Präfix web_ (die Desktop-App übergeht unbekannte Felder).
// Genaue Feldliste: docs/web/schema-spundwand.md.

import { LIMITS, PRESSURE_VIEWS, WALL_AXES, WALL_PRESSURE_PLANES, WALL_SHAPE_LIMITS, sanitizeModel } from './model.js';
import { coefSituation, tableCoefficients } from './sheet-pile.js';

export const ERDINATOR_EXTENSION = '.erdinator';
export const ERDINATOR_HEADER = ['ERDINATOR-PROJEKT', 'Format-Version: 1', 'Payload: JSON'];
const MAX_BYTES = 2097152;
const MAX_KEYS = 6000;
const MAX_FILE_LAYERS = 500;

// Erdfarben der Desktop-App (FarbHelfer) für die Schichten, der Reihe nach
export const LAYER_COLORS = [
  [205, 133, 63], [222, 184, 135], [244, 164, 96], [255, 228, 181], [255, 239, 213], [239, 222, 205], [210, 105, 30],
  [160, 82, 45], [184, 134, 11], [205, 92, 92], [245, 222, 179], [240, 230, 140], [250, 250, 210], [194, 178, 128],
  [150, 111, 51],
];

// Anzeigetexte der Desktop-App (deutsch; die Desktop-App liest nur den Anfang bzw. den Index)
const Q_TEXT = { G: 'G ständig', GE: 'G,E Erddruck', Q1: 'Q,1 Nutz-/Verkehrslast', Q2: 'Q,2 veränderliche Last' };
const SOIL_TEXT = ['Feinkörnig (siltig) 1.78', 'Grobkörnig (kiesig) 1.56'];
const SOLUTION_MODE = { earth: 0, atRest: 1, sheetPile: 2, wall: 3 };

const NUMBER_TEXT_FIELDS = [
  'wandhoehe', 'auflast', 'grundwasser', 'einbindtiefe', 'auflast_sohle', 'wandneigung', 'gelaendeneigung',
  'boeschungsfuss', 'einbindneigung', 'spundwand_kopfueberstand', 'spundwand_gamma_g', 'gamma_stabil', 'gamma_phi',
  'gamma_erddruck', 'gamma_c', 'gesamtstabilitaet_erforderlich', 'setzung_einflusstiefe', 'setzung_js',
];
const BOOL_FIELDS = [
  'stuetzwand_gelaendedreieck', 'spundwand_verankert', 'wandneigung_aktiv', 'gelaendeneigung_aktiv', 'wandreibung_aktiv',
  'einbindtiefe_aktiv', 'verankert_aktiv', 'grundbruchbeiwert_aktiv', 'boeschungsfuss_aktiv', 'einbindneigung_aktiv',
  'auflast_sohle_aktiv', 'ruhedruck', 'spundwand', 'stuetzmauer', 'kompakt', 'schichten_unterste_fortsetzen',
  'passivprofil_aus_aktivprofil',
];
// Stützmauer: Feld der Desktop-Datei → Feld in model.wall (cm)
// Formen, die nur das Web kennt: schräge Mauerkrone und Schubnocke [cm]
const WEB_WALL_SHAPE_FIELDS = [
  ['web_stuetzmauer_krone_gefaelle', 'crownDrop'], ['web_stuetzmauer_nocke_abstand', 'keyX'],
  ['web_stuetzmauer_nocke_breite', 'keyB'], ['web_stuetzmauer_nocke_tiefe', 'keyT'],
];
const WALL_FIELDS = [
  ['stuetzwand_b_fundament_links', 'bL'], ['stuetzwand_b_fundament_rechts', 'bR'], ['stuetzwand_b_wand', 'bW'],
  ['stuetzwand_b_wand_oben', 'bWtop'], ['stuetzwand_h_wand', 'hW'], ['stuetzwand_h_fundament_links', 'hFL'],
  ['stuetzwand_h_fundament_mitte', 'hFM'], ['stuetzwand_h_fundament_rechts', 'hFR'],
  ['stuetzwand_h_krone_ueberstand', 'crown'], ['stuetzwand_sohlenneigung', null],
];

class FileError extends Error {
  constructor(code, params = {}) {
    super(code);
    this.code = code;
    this.params = params;
  }
}
const fail = (code, params = {}) => { throw new FileError(code, params); };
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const utf8Length = (text) => new TextEncoder().encode(text).length;

// Variant.StringValue der Desktop-App: Text bleibt, Zahl als Text, null leer; Objekte und Listen sind ungültig.
function stringValue(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  return null;
}

// ZahlEingabe.ParseDouble: ' und Leerzeichen weg, Komma → Punkt. Liefert null bei leerem Text, NaN bei Unsinn.
export function parseDesktopNumber(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? text : NaN;
  if (typeof text !== 'string') return NaN;
  const s = text.trim().replace(/'/g, '').replace(/ /g, '').replace(/,/g, '.');
  if (s === '') return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return NaN;
  return Number(s);
}

// Variant.IntegerValue / DoubleValue: Zahl oder Zahl als Text
function integerValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : null;
  if (typeof value === 'string' && /^\s*[+-]?\d+\s*$/.test(value)) return Number.parseInt(value, 10);
  return null;
}
function doubleValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const n = parseDesktopNumber(value);
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
  }
  return null;
}

// ---------- Datei → JSON ----------

// Erkennt eine Projektdatei der Desktop-App am Inhalt (Kopfzeile oder JSON mit format "ErdinatorProject").
export function isErdinatorFile(text) {
  if (typeof text !== 'string') return false;
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (t.startsWith(`${ERDINATOR_HEADER[0]}\n`)) return true;
  return /^\s*\{[\s\S]*"format"\s*:\s*"ErdinatorProject"/.test(t);
}

function payloadText(text) {
  if (typeof text !== 'string') fail('spFileNotProject');
  const bytes = utf8Length(text);
  if (bytes <= 0 || bytes > MAX_BYTES) fail('spFileTooLarge');
  let t = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  const trimmed = t.trim();
  if (trimmed.startsWith('{')) return trimmed;
  const sep = t.indexOf('\n\n');
  if (sep < 0) fail('spFileNotProject');
  const head = t.slice(0, sep).split('\n');
  if (head.length !== 3 || head.some((line, i) => line !== ERDINATOR_HEADER[i])) fail('spFileNotProject');
  const payload = t.slice(sep + 2).trim();
  if (!payload || utf8Length(payload) > MAX_BYTES) fail('spFileNotProject');
  return payload;
}

// ---------- Prüfung wie Desktop ValidiereProjekt ----------

function checkText(p, key, max) {
  if (!has(p, key)) return;
  const s = stringValue(p[key]);
  if (s === null || s.length > max || /[\0\n\r]/.test(s)) fail('spFileBadValue', { name: key });
}

function checkNumberText(p, key) {
  if (!has(p, key)) return;
  const s = stringValue(p[key]);
  if (s === null || s.length > 64 || /[\0\n\r]/.test(s)) fail('spFileBadNumber', { name: key });
  const n = parseDesktopNumber(s);
  if (n === null) return;
  if (Number.isNaN(n) || Math.abs(n) > 1e9) fail('spFileBadNumber', { name: key });
}

function checkRange(p, key, allowEmpty, min, max, minExclusive, maxExclusive = false) {
  if (!has(p, key)) return;
  const n = parseDesktopNumber(stringValue(p[key]) ?? 'x');
  if (n === null) {
    if (allowEmpty) return;
    fail('spFileEmptyField', { name: key });
  }
  const bad = Number.isNaN(n) || (maxExclusive ? n >= max : n > max) || (minExclusive ? n <= min : n < min);
  if (bad) fail('spFileRange', { name: key });
}

function checkBool(p, key) {
  if (has(p, key) && typeof p[key] !== 'boolean') fail('spFileBadValue', { name: key });
}

function checkInteger(p, key, min, max) {
  if (!has(p, key)) return;
  const n = integerValue(p[key]);
  if (n === null || n < min || n > max) fail('spFileBadValue', { name: key });
}

function checkDouble(p, key, min, max) {
  if (!has(p, key)) return;
  const n = doubleValue(p[key]);
  if (n === null || n < min || n > max) fail('spFileBadNumber', { name: key });
}

function requireField(p, key) {
  if (!has(p, key)) fail('spFileMissingField', { name: key });
}

const bool = (p, key, fallback) => (has(p, key) && typeof p[key] === 'boolean' ? p[key] : fallback);
const text = (p, key, fallback) => {
  if (!has(p, key)) return fallback;
  const s = stringValue(p[key]);
  return s === null ? fallback : s;
};
const integer = (p, key, fallback) => {
  if (!has(p, key)) return fallback;
  const n = integerValue(p[key]);
  return n === null ? fallback : n;
};

// Wandreibung wie Desktop ValidiereProjektWandreibungsanteil
function checkWallFriction(p) {
  if (!has(p, 'wandreibung')) return;
  checkText(p, 'wandreibung', 64);
  const t = stringValue(p.wandreibung).trim();
  const low = t.toLowerCase();
  if (['0', '0 frei', '0 free', '0 libre', '0 libero'].includes(low)) return;
  if (low === '1/3' || low.startsWith('1/3 ') || low === '2/3' || low.startsWith('2/3 ')) return;
  const n = parseDesktopNumber(t);
  if (typeof n === 'number' && Number.isFinite(n)
    && (Math.abs(n) <= 1e-6 || Math.abs(n - 1 / 3) <= 0.001 || Math.abs(n - 2 / 3) <= 0.001)) return;
  fail('spFileBadValue', { name: 'wandreibung' });
}

// strict: Prüfung wie die Desktop-App (sie gibt Mauern mit geneigter Sohle nicht für Nachweise frei). Beim Lesen im
// Web (strict = false) ist die Sohlenneigung kein Fehler: 0 … 20° übernimmt das Modell (wall.soleAngle), alles andere
// fällt mit Hinweis auf 0 (projectToModel).
function checkWallGeometry(p, strict = true) {
  if (!bool(p, 'stuetzmauer', false)) return;
  const keys = WALL_FIELDS.map(([key]) => key);
  if (!keys.some((key) => has(p, key))) fail('spFileWallGeometry');
  for (const key of keys) requireField(p, key);
  const v = Object.fromEntries(keys.map((key) => [key, doubleValue(p[key])]));
  const g = (key, fallback) => (v[key] === null ? fallback : v[key]);
  const bL = g('stuetzwand_b_fundament_links', -1);
  const bR = g('stuetzwand_b_fundament_rechts', -1);
  const bW = g('stuetzwand_b_wand', -1);
  const bWtop = g('stuetzwand_b_wand_oben', -1);
  const hW = g('stuetzwand_h_wand', -1);
  const hFL = g('stuetzwand_h_fundament_links', -1);
  const hFM = g('stuetzwand_h_fundament_mitte', -1);
  const hFR = g('stuetzwand_h_fundament_rechts', -1);
  const crown = g('stuetzwand_h_krone_ueberstand', -1);
  const incline = g('stuetzwand_sohlenneigung', 999);
  if (bL < 0 || bR < 0 || bW <= 0 || bWtop < 0 || hW <= 0 || hFL < 0 || hFM <= 0 || hFR < 0 || crown < 0) fail('spFileWallGeometry');
  if (bWtop > bW || hFL > hFM || hFR > hFM || bL + bW + bR <= 0) fail('spFileWallGeometry');
  if (strict && Math.abs(incline) > 1e-6) fail('spFileWallInclined');
}

// Wirft FileError, wenn die Desktop-App das Projekt ablehnen würde.
function validateProject(p, strict = true) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) fail('spFileNotProject');
  const names = Object.keys(p);
  if (names.length <= 0 || names.length > MAX_KEYS) fail('spFileStructure');
  if (names.some((name) => name.trim() === '' || name.length > 96)) fail('spFileStructure');
  if (text(p, 'format', '') !== 'ErdinatorProject') fail('spFileNotProject');
  if (!has(p, 'version') || integer(p, 'version', -1) !== 1) fail('spFileVersion');
  requireField(p, 'wandhoehe');
  requireField(p, 'schicht_count');
  const count = integer(p, 'schicht_count', 0);
  if (count < 1 || count > MAX_FILE_LAYERS) fail('spFileLayerCount');

  for (const key of NUMBER_TEXT_FIELDS) checkNumberText(p, key);
  checkRange(p, 'wandhoehe', false, 0, 1e6, true);
  for (const key of ['auflast', 'grundwasser', 'einbindtiefe', 'auflast_sohle', 'spundwand_kopfueberstand']) checkRange(p, key, true, 0, 1e9, false);
  for (const key of ['spundwand_gamma_g', 'gamma_stabil', 'gamma_phi', 'gamma_erddruck', 'gamma_c', 'gesamtstabilitaet_erforderlich', 'setzung_einflusstiefe', 'setzung_js']) {
    checkRange(p, key, true, 0, 1e9, true);
  }
  checkRange(p, 'gesamtstabilitaet_erforderlich', true, 0.1, 10, false);
  for (const key of ['wandneigung', 'gelaendeneigung', 'boeschungsfuss', 'einbindneigung']) checkRange(p, key, true, -89, 89, false);
  checkText(p, 'auflast_kategorie', 128);
  checkWallFriction(p);
  checkText(p, 'grundbruchbeiwert', 128);

  for (const key of BOOL_FIELDS) checkBool(p, key);
  if (['ruhedruck', 'spundwand', 'stuetzmauer'].filter((key) => bool(p, key, false)).length > 1) fail('spFileModeConflict');

  checkInteger(p, 'grundbruchbeiwert_index', -1, 1);
  checkInteger(p, 'loesungsweg_modus', 0, 4);
  checkInteger(p, 'druck_modus', 0, 2);
  checkInteger(p, 'dezimalstellen', 0, 14);
  checkInteger(p, 'stuetzwand_kippachse_modus', 0, 3);
  for (const [key] of WALL_FIELDS) checkDouble(p, key, -1e6, 1e6);
  checkWallGeometry(p, strict);

  for (let row = 0; row < count; row += 1) {
    const prefix = `schicht_${row}_`;
    for (const suffix of ['h', 'gamma', 'phi', 'c', 'r', 'g', 'b']) requireField(p, prefix + suffix);
    if (has(p, `${prefix}seite`)) checkText(p, `${prefix}seite`, 16);
    else {
      requireField(p, `${prefix}passiv`);
      checkBool(p, `${prefix}passiv`);
    }
    checkText(p, `${prefix}nr`, 32);
    for (const suffix of ['h', 'gamma', 'phi', 'c', 'me']) checkNumberText(p, prefix + suffix);
    if (has(p, `${prefix}seite`)) {
      const side = text(p, `${prefix}seite`, '').trim().toLowerCase();
      if (side !== 'aktiv' && side !== 'passiv' && side !== 'auto') fail('spFileBadValue', { name: `${prefix}seite` });
    }
    for (const suffix of ['r', 'g', 'b']) checkInteger(p, prefix + suffix, 0, 255);
    checkRange(p, `${prefix}h`, false, 0, 1e6, true);
    checkRange(p, `${prefix}gamma`, false, 10, 30, false);
    checkRange(p, `${prefix}phi`, false, 0, 90, true, true);
    checkRange(p, `${prefix}c`, true, 0, 200, false);
    checkRange(p, `${prefix}me`, true, 0, 1e9, true);
  }
  return count;
}

// ---------- Vorgaben des Rechenmodus (Desktop AktualisiereModusEingabenUndToolbar) ----------

// Setzt wie die Desktop-App beim Laden die festen Werte des Rechenmodus. Ändert model und liefert die geänderten Felder.
// Spundwand: α = β = 0, δ/φ = 1/3, α_p = β_p = 0. Ruhedruck: α = β = 0, δ/φ = 2/3, α_p = β_p = 0, keine Sohlauflast,
// T = 0. Erddruck/Stützmauer ohne Einbindetiefe: α_p = β_p = 0, keine Sohlauflast.
export function applyDesktopModeDefaults(model) {
  const changed = [];
  const set = (key, value) => {
    if (model[key] !== value) {
      changed.push(key);
      model[key] = value;
    }
  };
  if (model.mode === 'sheetPile') {
    set('alpha', 0); set('beta', 0); set('delta', '1/3'); set('alphaP', 0); set('betaP', 0);
  } else if (model.mode === 'atRest') {
    set('alpha', 0); set('beta', 0); set('delta', '2/3'); set('alphaP', 0); set('betaP', 0); set('pSole', 0); set('T', 0);
  } else if (!(Number.isFinite(model.T) && model.T > 0)) {
    set('alphaP', 0); set('betaP', 0); set('pSole', 0);
  }
  return changed;
}

// ---------- Lesen ----------

// AuflastKategorien.KeyAusAnzeige
function qCategoryOf(display) {
  const t = String(display ?? '').trim();
  if (t === '') return 'Q1';
  if (t.startsWith('G,E')) return 'GE';
  if (t.startsWith('Q,2')) return 'Q2';
  if (t.startsWith('Q,1')) return 'Q1';
  if (t.startsWith('Q')) return 'Q1';
  if (t.startsWith('G')) return 'G';
  return 'Q1';
}

// ErdinatorDruckHilfen.AnteilKey; ein Zahlenwert nahe 1/3 oder 2/3 zählt ebenfalls (die Prüfung lässt ±0.001 zu)
function deltaOf(display) {
  const t = String(display ?? '').trim();
  if (t === '') return '0';
  if (t.includes('2/3') || t.includes('0.666')) return '2/3';
  if (t.includes('1/3') || t.includes('0.333')) return '1/3';
  const n = parseDesktopNumber(t);
  if (typeof n === 'number' && Number.isFinite(n)) {
    if (Math.abs(n - 2 / 3) <= 0.001) return '2/3';
    if (Math.abs(n - 1 / 3) <= 0.001) return '1/3';
  }
  return '0';
}

// Boden für den hydraulischen Grundbruch: Index 0/1, sonst Text der Auswahl (alle Sprachen der Desktop-App)
function soilOf(p) {
  const index = integer(p, 'grundbruchbeiwert_index', -1);
  if (index === 0) return 'fine';
  if (index === 1) return 'coarse';
  const t = text(p, 'grundbruchbeiwert', '').trim().toLowerCase();
  if (/1[.,]56|^grob|^coarse|^sol grossier|^grossolano/.test(t)) return 'coarse';
  return 'fine';
}

// Liest eine Projektdatei. Liefert { ok: true, model, warnings } oder { ok: false, model: null, warnings: [], error }.
// error und warnings: { code, params } (Texte in messages-sheet.js).
export function parseErdinatorFile(input) {
  try {
    const payload = payloadText(input);
    let p;
    try {
      p = JSON.parse(payload);
    } catch {
      fail('spFileJson');
    }
    const count = validateProject(p, false);
    return { ok: true, ...modelFromProject(p, count) };
  } catch (error) {
    if (error instanceof FileError) return { ok: false, model: null, warnings: [], error: { code: error.code, params: error.params } };
    throw error;
  }
}

function modelFromProject(p, count) {
  const warnings = [];
  const warn = (code, params = {}) => warnings.push({ code, params });
  const num = (key, fallback) => {
    if (!has(p, key)) return fallback;
    const n = parseDesktopNumber(stringValue(p[key]) ?? '');
    return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  };
  // Felder des Webs (web_…): die Desktop-App prüft sie nicht; Unbrauchbares fällt mit Hinweis auf den Standard zurück
  const webNum = (key, fallback) => {
    if (!has(p, key)) return fallback;
    const s = stringValue(p[key]);
    const n = s === null ? NaN : parseDesktopNumber(s);
    if (n === null) return null;
    if (Number.isFinite(n)) return n;
    warn('spFileWebFieldIgnored', { name: key });
    return fallback;
  };
  const webBool = (key, fallback) => {
    if (!has(p, key)) return fallback;
    if (typeof p[key] === 'boolean') return p[key];
    warn('spFileWebFieldIgnored', { name: key });
    return fallback;
  };
  const webText = (key, fallback) => {
    if (!has(p, key)) return fallback;
    if (typeof p[key] === 'string') return p[key];
    warn('spFileWebFieldIgnored', { name: key });
    return fallback;
  };

  const mode = bool(p, 'ruhedruck', false) ? 'atRest' : bool(p, 'spundwand', false) ? 'sheetPile' : bool(p, 'stuetzmauer', false) ? 'wall' : 'earth';

  const layers = [];
  for (let row = 0; row < count; row += 1) {
    const prefix = `schicht_${row}_`;
    let side;
    if (has(p, `${prefix}seite`)) side = text(p, `${prefix}seite`, 'aktiv').trim().toLowerCase() === 'aktiv' ? 'active' : 'passive';
    else side = bool(p, `${prefix}passiv`, false) ? 'passive' : 'active';
    layers.push({
      id: row, side,
      h: num(`${prefix}h`, null), gamma: num(`${prefix}gamma`, null), phi: num(`${prefix}phi`, null),
      c: num(`${prefix}c`, 0), ME: num(`${prefix}me`, null),
    });
  }
  if (layers.length > LIMITS.layers) {
    warn('spFileLayersTruncated', { count: layers.length, max: LIMITS.layers });
    layers.length = LIMITS.layers;
  }

  const wall = {};
  for (const [key, field] of WALL_FIELDS) {
    if (!field || !has(p, key)) continue;
    const n = doubleValue(p[key]);
    if (n !== null) wall[field] = n;
  }
  const axis = integer(p, 'stuetzwand_kippachse_modus', 0);
  wall.axis = WALL_AXES[axis] || 'toeL';
  wall.terrainWedge = bool(p, 'stuetzwand_gelaendedreieck', false);
  // nur Web: Sohlkohäsion beim Gleiten, Ebene des Erddrucks (ohne Feld: Standard wie sanitizeModel)
  // Sohlenneigung der Desktop-Datei (positiv: Ferse tiefer, wie im Web). Das Web rechnet 0 … 20°; negative oder
  // steilere Werte übernimmt es nicht (Hinweis). Die Desktop-App selbst gibt solche Mauern nicht für Nachweise frei.
  if (mode === 'wall' && has(p, 'stuetzwand_sohlenneigung')) {
    const incline = doubleValue(p.stuetzwand_sohlenneigung);
    if (incline !== null && Math.abs(incline) > 1e-6) {
      if (incline >= LIMITS.soleAngle[0] && incline <= LIMITS.soleAngle[1]) {
        wall.soleAngle = incline;
        warn('spFileWallSoleTaken', { value: incline });
      } else warn('spFileBaseInclinationRange', { value: incline, min: LIMITS.soleAngle[0], max: LIMITS.soleAngle[1] });
    }
  }
  // nur Web: schräge Krone und Schubnocke
  for (const [name, field] of WEB_WALL_SHAPE_FIELDS) {
    const value = webNum(name, 0);
    const [lo, hi] = LIMITS[WALL_SHAPE_LIMITS[field][0]];
    if (value === null || value < lo || value > hi) warn('spFileWebFieldIgnored', { name });
    else if (value !== 0) wall[field] = value;
  }
  wall.slidingCohesion = webBool('web_stuetzmauer_kohaesion_gleiten', false);
  const webPlane = webText('web_stuetzmauer_erddruck_auf', 'heel');
  if (WALL_PRESSURE_PLANES.includes(webPlane)) wall.pressureOn = webPlane;
  else {
    warn('spFileWebFieldIgnored', { name: 'web_stuetzmauer_erddruck_auf' });
    wall.pressureOn = 'heel';
  }
  wall.gammaStab = num('gamma_stabil', 0.9);
  wall.gammaPhi = num('gamma_phi', 1.2);
  wall.gammaE = num('gamma_erddruck', 1.35);
  wall.gammaC = num('gamma_c', 1.5);
  wall.influenceDepth = num('setzung_einflusstiefe', null);
  wall.Js = num('setzung_js', null);
  // In anderen Modi gehört die Sohlneigung zur verdeckten Stützmauer: 0 … 20° still übernehmen wie schräge Krone und
  // Schubnocke, damit die eigene Datei nichts verliert (Prüfrunde 10.12.2026); andere Werte mit Hinweis weglassen
  if (mode !== 'wall' && has(p, 'stuetzwand_sohlenneigung')) {
    const incline = doubleValue(p.stuetzwand_sohlenneigung);
    if (incline !== null && Math.abs(incline) > 1e-6) {
      if (incline >= LIMITS.soleAngle[0] && incline <= LIMITS.soleAngle[1]) wall.soleAngle = incline;
      else warn('spFileBaseInclinationIgnored', { value: incline });
    }
  }

  let soil = soilOf(p);
  const webSoil = webText('web_grundbruch_boden', null);
  if (webSoil !== null) {
    if (['fine', 'coarse', 'custom'].includes(webSoil)) soil = webSoil;
    else warn('spFileWebFieldIgnored', { name: 'web_grundbruch_boden' });
  }

  const raw = {
    v: 1,
    title: webText('web_titel', ''),
    mode,
    H: num('wandhoehe', null),
    q: num('auflast', 0),
    qCategory: qCategoryOf(text(p, 'auflast_kategorie', '')),
    gws: num('grundwasser', null),
    alpha: num('wandneigung', 0),
    beta: num('gelaendeneigung', 0),
    delta: has(p, 'wandreibung') ? deltaOf(text(p, 'wandreibung', '')) : '2/3',
    T: num('einbindtiefe', 0),
    alphaP: num('einbindneigung', 0),
    betaP: num('boeschungsfuss', 0),
    pSole: num('auflast_sohle', 0),
    continueLast: bool(p, 'schichten_unterste_fortsetzen', true),
    passiveFromActive: bool(p, 'passivprofil_aus_aktivprofil', false),
    minPressure: webBool('web_mindesterddruck', true),
    betaAllLayers: webBool('web_beta_alle_schichten', true),
    ratioRequired: webNum('web_verhaeltnis_erforderlich', 1.35),
    layers,
    sheetPile: {
      anchored: bool(p, 'spundwand_verankert', false),
      u: num('spundwand_kopfueberstand', 0),
      gammaG: num('spundwand_gamma_g', 1.0),
      coefAlpha: webNum('web_spundwand_alpha', null),
      coefBeta: webNum('web_spundwand_beta', null),
      coefDelta: webNum('web_spundwand_delta', null),
      coefFor: webText('web_spundwand_beiwerte_fuer', ''),
      sigma: {
        S240: webNum('web_sigma_s240', 160),
        S270: webNum('web_sigma_s270', 180),
        S355: webNum('web_sigma_s355', 240),
      },
      soil,
      Fmin: webNum('web_grundbruch_fmin', null),
    },
    wall,
    view: {
      decimals: integer(p, 'dezimalstellen', 2),
      pressure: PRESSURE_VIEWS[integer(p, 'druck_modus', 0)] || 'normal',
    },
  };
  const model = sanitizeModel(raw);
  const changed = applyDesktopModeDefaults(model);
  if (changed.length) warn('spFileDesktopDefaults', { names: changed });
  return { model: sanitizeModel(model), warnings };
}

// ---------- Schreiben ----------

// Zahl als Text für die Desktop-App: höchstens 12 gültige Stellen, nie mit Exponent; leer, wenn keine Zahl.
export function desktopNumberText(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  let s = String(Number(value.toPrecision(12)));
  if (/e/i.test(s)) s = Number(s).toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}
const fmt = desktopNumberText;
const wallNumber = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

// Projekt-Objekt in der Feldreihenfolge der Desktop-App (ProjektAlsJson, SpeichereStuetzwandDatenInJson,
// SpeichereSchichtenInJson), danach die Felder des Webs.
export function erdinatorProject(model) {
  const m = sanitizeModel(model);
  applyDesktopModeDefaults(m);
  const sheet = m.mode === 'sheetPile';
  const atRest = m.mode === 'atRest';
  const sp = m.sheetPile;
  const w = m.wall;
  const withT = m.T > 0;
  const p = {
    format: 'ErdinatorProject',
    version: 1,
    wandhoehe: fmt(m.H),
    auflast: fmt(m.q),
    auflast_kategorie: Q_TEXT[m.qCategory] || Q_TEXT.Q1,
    grundwasser: fmt(m.gws),
    einbindtiefe: m.T === 0 ? '' : fmt(m.T),
    auflast_sohle: m.pSole === 0 ? '' : fmt(m.pSole),
    wandneigung: fmt(m.alpha),
    gelaendeneigung: fmt(m.beta),
    stuetzwand_gelaendedreieck: Boolean(w.terrainWedge),
    wandreibung: m.delta,
    boeschungsfuss: fmt(m.betaP),
    einbindneigung: fmt(m.alphaP),
    grundbruchbeiwert: sp.soil === 'coarse' ? SOIL_TEXT[1] : SOIL_TEXT[0],
    grundbruchbeiwert_index: sp.soil === 'coarse' ? 1 : 0,
    spundwand_verankert: Boolean(sp.anchored),
    spundwand_kopfueberstand: fmt(sp.u),
    spundwand_gamma_g: fmt(sp.gammaG),
    gamma_stabil: fmt(w.gammaStab),
    gamma_phi: fmt(w.gammaPhi),
    gamma_erddruck: fmt(w.gammaE),
    gamma_c: fmt(w.gammaC),
    gesamtstabilitaet_erforderlich: '1.30',
    setzung_einflusstiefe: fmt(w.influenceDepth),
    setzung_js: fmt(w.Js),

    wandneigung_aktiv: !sheet && !atRest,
    gelaendeneigung_aktiv: !sheet && !atRest,
    wandreibung_aktiv: !sheet && !atRest,
    einbindtiefe_aktiv: !atRest,
    verankert_aktiv: sheet,
    grundbruchbeiwert_aktiv: sheet,
    boeschungsfuss_aktiv: !sheet && !atRest && withT,
    einbindneigung_aktiv: !sheet && !atRest && withT,
    auflast_sohle_aktiv: sheet || (!atRest && withT),

    ruhedruck: atRest,
    spundwand: sheet,
    stuetzmauer: m.mode === 'wall',
    loesungsweg_modus: SOLUTION_MODE[m.mode] ?? 0,
    kompakt: false,
    druck_modus: Math.max(0, PRESSURE_VIEWS.indexOf(m.view.pressure)),
    dezimalstellen: m.view.decimals,
    schichten_unterste_fortsetzen: Boolean(m.continueLast),
    passivprofil_aus_aktivprofil: Boolean(m.passiveFromActive),
  };
  for (const [key, field] of WALL_FIELDS) p[key] = field ? wallNumber(w[field]) : 0;
  // geneigte Sohle: ehrlich in das Feld der Desktop-App (sie lehnt die Datei dann ab – erdinatorExportWarnings sagt es)
  p.stuetzwand_sohlenneigung = wallNumber(w.soleAngle);
  p.stuetzwand_kippachse_modus = Math.max(0, WALL_AXES.indexOf(w.axis));

  // Schichten wie in der Liste der Desktop-App: erst die aktiven, dann die passiven; nr zählt je Seite
  const ordered = [...m.layers.filter((l) => l.side !== 'passive'), ...m.layers.filter((l) => l.side === 'passive')];
  const counters = { active: 0, passive: 0 };
  ordered.forEach((layer, i) => {
    const side = layer.side === 'passive' ? 'passive' : 'active';
    counters[side] += 1;
    const prefix = `schicht_${i}_`;
    const [r, g, b] = LAYER_COLORS[i % LAYER_COLORS.length];
    p[`${prefix}nr`] = String(counters[side]);
    p[`${prefix}h`] = fmt(layer.h);
    p[`${prefix}gamma`] = fmt(layer.gamma);
    p[`${prefix}phi`] = fmt(layer.phi);
    p[`${prefix}c`] = fmt(layer.c ?? 0);
    p[`${prefix}me`] = fmt(layer.ME);
    p[`${prefix}seite`] = side === 'passive' ? 'passiv' : 'aktiv';
    p[`${prefix}r`] = r;
    p[`${prefix}g`] = g;
    p[`${prefix}b`] = b;
  });
  p.schicht_count = ordered.length;

  // nur Grundbauer Web
  p.web_titel = m.title;
  p.web_spundwand_alpha = fmt(sp.coefAlpha);
  p.web_spundwand_beta = fmt(sp.coefBeta);
  p.web_spundwand_delta = fmt(sp.coefDelta);
  p.web_spundwand_beiwerte_fuer = sp.coefFor;
  p.web_sigma_s240 = fmt(sp.sigma.S240);
  p.web_sigma_s270 = fmt(sp.sigma.S270);
  p.web_sigma_s355 = fmt(sp.sigma.S355);
  p.web_grundbruch_boden = sp.soil;
  p.web_grundbruch_fmin = fmt(sp.Fmin);
  p.web_mindesterddruck = Boolean(m.minPressure);
  p.web_verhaeltnis_erforderlich = fmt(m.ratioRequired);
  p.web_beta_alle_schichten = Boolean(m.betaAllLayers);
  p.web_stuetzmauer_kohaesion_gleiten = Boolean(w.slidingCohesion);
  p.web_stuetzmauer_erddruck_auf = w.pressureOn;
  for (const [name, field] of WEB_WALL_SHAPE_FIELDS) p[name] = wallNumber(w[field]);
  return p;
}

// Dateitext .erdinator (Kopfzeilen + JSON; Zeichen ausserhalb ASCII als \uXXXX, damit die Kodierung keine Rolle spielt)
export function writeErdinatorFile(model) {
  const json = JSON.stringify(erdinatorProject(model), null, 2)
    .replace(/[\u007f-￿]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `${ERDINATOR_HEADER.join('\n')}\n\n${json}\n`;
}

// Hinweise zum Speichern als .erdinator: [{ code, params }]
// - spExportRejected { reason, name? }  die Desktop-App würde die Datei ablehnen (reason = Code der Leseprüfung)
// - spFileDesktopDefaults { names }      Werte, die die Desktop-App im Rechenmodus fest setzt, weichen ab
// - spExportDesktopIgnores { names }     Angaben nur des Webs ('coef', 'sigma', 'Fmin', 'minPressure', 'ratioRequired')
export function erdinatorExportWarnings(model) {
  const m = sanitizeModel(model);
  const out = [];
  try {
    validateProject(erdinatorProject(m));
  } catch (error) {
    if (!(error instanceof FileError)) throw error;
    out.push({ code: 'spExportRejected', params: { reason: error.code, ...error.params } });
  }
  const changed = applyDesktopModeDefaults(sanitizeModel(m));
  if (changed.length) out.push({ code: 'spFileDesktopDefaults', params: { names: changed } });
  const sp = m.sheetPile;
  const ignored = [];
  if (m.mode === 'sheetPile') {
    // eingegebene Beiwerte zählen nur, wenn φ keine Tabellenzeile ist (sonst gelten auch im Web die Tabellenwerte);
    // dann bemisst die Desktop-App gar nicht
    let fromTable = false;
    try { fromTable = tableCoefficients(coefSituation(m)).found; } catch { fromTable = false; }
    if (!fromTable && [sp.coefAlpha, sp.coefBeta, ...(sp.anchored ? [sp.coefDelta] : [])].some((value) => value !== null)) ignored.push('coef');
    if (sp.sigma.S240 !== 160 || sp.sigma.S270 !== 180 || sp.sigma.S355 !== 240) ignored.push('sigma');
    if (sp.soil === 'custom') ignored.push('Fmin');
  }
  if (!m.minPressure) ignored.push('minPressure');
  if (m.ratioRequired !== 1.35) ignored.push('ratioRequired');
  if (m.mode === 'wall') {
    if (m.wall.crownDrop !== 0) ignored.push('crownDrop');
    if (m.wall.keyT > 0) ignored.push('shearKey');
  }
  if (ignored.length) out.push({ code: 'spExportDesktopIgnores', params: { names: ignored } });
  return out;
}
