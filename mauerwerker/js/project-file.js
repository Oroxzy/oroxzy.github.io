// Projektdatei von Mauerwerker Web (.json): { app: 'Mauerwerker Web', v: 1, model } mit dem Projekt, wie es die Seite
// hält – model = { title, settings, materials, geometry }: Einstellungen mit fine (0 = Standard), Material und Wände/
// Öffnungen mit Zahlen als Text. Geöffnet wird nur dieses Format; Werte, die nicht passen, ersetzt der Leser durch
// Standardwerte. Dateien im früheren Format .mwjson lehnt er ab.
import { defaultCatalog } from './catalog.js';
import { defaultSettings, effectiveFine, FINE_KEYS, PROFILE_NAMES, validateFine, WALL_THICKNESS_MM } from './settings.js';

export const APP_NAME = 'Mauerwerker Web';
export const FORMAT_VERSION = 1; // Version der Datei; neuere lehnt die App ab
/** Kennung des früheren Formats (.mwjson): Dateien damit lehnt die App ab, nur der alte Browser-Speicher wird übernommen */
const OLD_FORMAT = 'mauerwerker-project';

const DEFAULT_WALL = () => ({ kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '4.00', height: '2.50' });
const FLAGS = ['wallThicknessStrict', 'firstCourseHalf', 'perfectBond', 'compensationBottom', 'boundaryLeft', 'boundaryRight', 'boundaryBottom', 'topFill', 'showOpeningMarkers'];
const MATERIAL_TEXT = [['type', 'Stein'], ['article', ''], ['name', 'Stein'], ['lengthMm', '240'], ['heightMm', '115'], ['widthMm', '115'], ['jointMm', '10'], ['massKg', '0']];
const GEOMETRY_TEXT = [['kind', 'Wand'], ['material', 'Auto'], ['x', '0.00'], ['y', '0.00'], ['width', '4.00'], ['height', '2.50']];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const flag = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
/** Text bleibt Text, Zahlen werden Text (so hält die Seite Masse und Material) */
const text = (v, fallback) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : fallback);

function readSettings(raw) {
  const s = isObject(raw) ? raw : {};
  const out = defaultSettings();
  if (WALL_THICKNESS_MM.includes(s.wallThicknessMm)) out.wallThicknessMm = s.wallThicknessMm;
  if (PROFILE_NAMES.includes(s.profile)) out.profile = s.profile;
  if (s.firstCourseHalfSide === 'links' || s.firstCourseHalfSide === 'rechts') out.firstCourseHalfSide = s.firstCourseHalfSide;
  for (const k of FLAGS) out[k] = flag(s[k], out[k]);
  const fine = isObject(s.fine) ? s.fine : {};
  for (const k of FINE_KEYS) out.fine[k] = typeof fine[k] === 'number' && Number.isFinite(fine[k]) && fine[k] > 0 ? fine[k] : 0;
  return out;
}

/** Projekt in genau der Form der Datei: nur bekannte Felder, Material-Ids M1 … Mn */
function cleanProject(raw) {
  const m = isObject(raw) ? raw : {};
  const materials = (Array.isArray(m.materials) ? m.materials : []).filter(isObject).map((row, i) => {
    const out = { id: `M${i + 1}`, active: flag(row.active, true), group: text(row.group, '').trim() || 'Weitere Materialien' };
    for (const [k, fallback] of MATERIAL_TEXT) out[k] = text(row[k], fallback);
    return out;
  });
  const geometry = (Array.isArray(m.geometry) ? m.geometry : []).filter(isObject).map((row) => {
    const out = {};
    for (const [k, fallback] of GEOMETRY_TEXT) out[k] = text(row[k], fallback);
    return out;
  });
  return { title: text(m.title, ''), settings: readSettings(m.settings), materials, geometry };
}

/**
 * Modell aus einer Datei oder dem Browser-Speicher → { project, fineReset }. Ohne Material gilt der mitgelieferte
 * Katalog, ohne Zeilen eine Wand 4.00 × 2.50 m. Fugenwerte (0 = Standard), die «Fugen in mm» nicht annehmen würde,
 * gehen alle auf die Standardwerte zurück (fineReset).
 */
function readModel(raw) {
  const project = cleanProject(raw);
  if (!project.materials.length) project.materials = defaultCatalog();
  if (!project.geometry.length) project.geometry.push(DEFAULT_WALL());
  const fine = project.settings.fine;
  const standard = effectiveFine(defaultSettings());
  const fineReset = validateFine(Object.fromEntries(FINE_KEYS.map((k) => [k, fine[k] > 0 ? fine[k] : standard[k]]))).length > 0;
  if (fineReset) project.settings.fine = defaultSettings().fine;
  return { project, fineReset };
}

/** Projekt → Inhalt der Datei */
export function projectData(project) {
  return { app: APP_NAME, v: FORMAT_VERSION, model: cleanProject(project) };
}

/** Projekt → Text der Datei (.json, mit Einzug) */
export function projectToJson(project) {
  return JSON.stringify(projectData(project), null, 2);
}

/**
 * Text einer Projektdatei → { project, fineReset } oder ein Error mit deutscher Meldung (für t()).
 * name: Dateiname; .mwjson wird abgelehnt, ebenso Inhalt im früheren Format.
 */
export function projectFromJson(source, name = '') {
  const unsupported = () => new Error('Das Format .mwjson wird nicht unterstützt – nur Projekte, die hier als .json gespeichert wurden.');
  if (/\.mwjson$/i.test(String(name))) throw unsupported();
  let data;
  try {
    data = JSON.parse(String(source ?? '').replace(/^﻿/, ''));
  } catch {
    data = null;
  }
  if (!isObject(data)) throw new Error('Die Datei ist kein gültiges Mauerwerker-Projekt.');
  if (data.format === OLD_FORMAT) throw unsupported();
  if (data.app !== APP_NAME || !isObject(data.model)) throw new Error('Die Datei ist kein Mauerwerker-Projekt.');
  if (typeof data.v === 'number' && data.v > FORMAT_VERSION) throw new Error('Die Datei stammt aus einer neueren Version von Mauerwerker und lässt sich hier nicht öffnen.');
  return readModel(data.model);
}

// ---------------------------------------------------------------- Browser-Speicher älterer Fassungen

/**
 * Einmalige Übernahme des Browser-Speichers bis Version 202612051811: Dort lag das Projekt im früheren Format
 * (format «mauerwerker-project»: Optionen mit Index und Text, wirksame Fugenwerte, Titel als pdfHeaderText).
 * Gelesen wird nur, was diese Fassungen selbst geschrieben haben → { project, fineReset } oder null.
 */
export function projectFromOldStore(source) {
  let root;
  try {
    root = JSON.parse(String(source ?? ''));
  } catch {
    return null;
  }
  if (!isObject(root) || root.format !== OLD_FORMAT) return null;
  const o = isObject(root.options) ? root.options : {};
  const settings = {
    wallThicknessMm: WALL_THICKNESS_MM[o.wallThicknessIndex],
    wallThicknessStrict: o.wallThicknessStrict,
    profile: o.calculationProfileName,
    firstCourseHalf: o.firstCourseHalf,
    firstCourseHalfSide: o.firstCourseHalfSideText,
    perfectBond: o.perfectBond,
    compensationBottom: o.compensationBottom,
    boundaryLeft: o.boundaryJointLeft,
    boundaryRight: o.boundaryJointRight,
    boundaryBottom: o.boundaryJointBottom,
    topFill: o.topFillJoint,
    fine: Object.fromEntries(FINE_KEYS.map((k) => [k, o[k]])),
  };
  return readModel({ title: o.pdfHeaderText, settings, materials: root.materials, geometry: root.geometry });
}
