// Projektdatei .mwjson wie die Desktop-App (Window1.ProjectJsonText / LoadProjectJsonText): format
// «mauerwerker-project», version 2, Materialzeilen, Geometriezeilen als Text, Optionen samt wirksamen Fugenwerten.
// Dateien der Desktop-App lassen sich hier öffnen und umgekehrt. Beim Laden korrigiert die App widersprüchliche
// Fugenwerte wie Window1.UiFixValidateLoadedJointSettings und meldet, was sie geändert hat.
import { csvBoolean } from './catalog.js';
import { defaultSettings, FINE_KEYS, joints, PROFILE_NAMES, WALL_THICKNESS_MM } from './settings.js';

export const FORMAT = 'mauerwerker-project';
export const VERSION = 2;
/** Window1.WallThicknessPopup (InitialValue) */
export const WALL_THICKNESS_TEXT = ['Auto', '7.5 cm', '10 cm', '11.5 cm', '12 cm', '12.5 cm', '14.5 cm', '15 cm', '17.5 cm', '18 cm', '20 cm', '25 cm'];
export const HALF_SIDES = ['links', 'rechts'];

/** Standardzeilen der Desktop-App (Window1.SeedDefaultRows) */
export function defaultGeometry() {
  return [
    { kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '4.00', height: '2.50' },
    { kind: 'Öffnung', material: 'Auto', x: '1.20', y: '0.00', width: '0.90', height: '1.00' },
  ];
}

/** Projekt → Text der Datei (Window1.ProjectJsonText; GenerateJSON mit Einzug) */
export function projectToJson(project) {
  const s = project.settings;
  const j = joints(s);
  const thicknessIndex = Math.max(0, WALL_THICKNESS_MM.indexOf(Number(s.wallThicknessMm)));
  const profileIndex = Math.max(0, PROFILE_NAMES.indexOf(s.profile));
  const sideIndex = s.firstCourseHalfSide === 'rechts' ? 1 : 0;
  const root = {
    format: FORMAT,
    version: VERSION,
    materials: project.materials.map((m) => ({
      group: m.group, active: !!m.active, type: m.type, article: m.article ?? '', name: m.name,
      lengthMm: m.lengthMm, heightMm: m.heightMm, widthMm: m.widthMm, jointMm: m.jointMm, massKg: m.massKg,
    })),
    geometry: project.geometry.map((g) => ({ kind: g.kind, material: g.material, x: g.x, y: g.y, width: g.width, height: g.height })),
    options: {
      wallThicknessIndex: thicknessIndex,
      wallThicknessText: WALL_THICKNESS_TEXT[thicknessIndex],
      wallThicknessStrict: !!s.wallThicknessStrict,
      calculationProfileIndex: profileIndex,
      calculationProfileName: PROFILE_NAMES[profileIndex],
      firstCourseHalf: !!s.firstCourseHalf,
      firstCourseHalfSideIndex: sideIndex,
      firstCourseHalfSideText: HALF_SIDES[sideIndex],
      perfectBond: !!s.perfectBond,
      compensationBottom: !!s.compensationBottom,
      boundaryJointLeft: !!s.boundaryLeft,
      boundaryJointRight: !!s.boundaryRight,
      boundaryJointTop: !!s.topFill,
      boundaryJointBottom: !!s.boundaryBottom,
      topFillJoint: !!s.topFill,
      topFillJointText: s.topFillJointText ?? '',
      pdfHeaderText: project.title ?? '',
      normalJointMinMm: j.normalMin,
      normalJointTargetMm: j.normalTarget,
      normalJointMaxMm: j.normalMax,
      boundaryJointLeftMaxMm: j.cfgLeft,
      boundaryJointRightMaxMm: j.cfgRight,
      boundaryJointBottomMaxMm: j.cfgBottom,
      boundaryJointTopMaxMm: j.cfgTop,
      topFillJointMinMm: j.topFillMin,
      topFillJointTargetMm: j.topFillTarget,
      topFillJointMaxMm: j.topFillMax,
      lintelJointMaxMm: j.lintel,
    },
  };
  return JSON.stringify(root, null, 2);
}

// ---------------------------------------------------------------- Laden

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Window1.JsonString: Werte als Text (Zahlen und Wahrheitswerte wie Xojo StringValue) */
function str(obj, key, fallback) {
  if (!isObject(obj) || !(key in obj) || obj[key] === null || obj[key] === undefined) return fallback;
  const v = obj[key];
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  return String(v);
}
function bool(obj, key, fallback) {
  if (!isObject(obj) || !(key in obj)) return fallback;
  const v = obj[key];
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return csvBoolean(String(v), fallback);
}
function num(obj, key, fallback) {
  if (!isObject(obj) || !(key in obj)) return fallback;
  const v = Number(obj[key]);
  return Number.isFinite(v) ? v : fallback;
}
function int(obj, key, fallback) {
  const v = num(obj, key, fallback);
  return Number.isInteger(v) ? v : fallback;
}

/** Window1.SelectPopupRowByTextOrIndex */
function pick(list, text, index, fallbackIndex) {
  const clean = String(text ?? '').trim();
  if (clean !== '') {
    const i = list.indexOf(clean);
    if (i >= 0) return i;
  }
  if (index >= 0 && index < list.length) return index;
  return fallbackIndex;
}

const same = (a, b) => Math.abs(a - b) < 0.05;
const f1 = (v) => v.toFixed(1);

/** Window1.NormalizeLoadedJointSettings: alte Standardwerte (Projektversion 1) */
function normalizeOld(fine) {
  if (same(fine.normalJointMinMm, 8) && same(fine.normalJointTargetMm, 10) && same(fine.normalJointMaxMm, 12)) Object.assign(fine, { normalJointMinMm: 8, normalJointTargetMm: 10, normalJointMaxMm: 15 });
  if (same(fine.normalJointMinMm, 10) && same(fine.normalJointTargetMm, 12) && same(fine.normalJointMaxMm, 15)) Object.assign(fine, { normalJointMinMm: 8, normalJointTargetMm: 10, normalJointMaxMm: 15 });
  if (same(fine.normalJointMinMm, 12) && same(fine.normalJointTargetMm, 12) && fine.normalJointMaxMm >= 15 && fine.normalJointMaxMm <= 20) Object.assign(fine, { normalJointMinMm: 8, normalJointTargetMm: 10, normalJointMaxMm: 15 });
  if (same(fine.boundaryJointLeftMaxMm, 12) && same(fine.boundaryJointRightMaxMm, 12) && same(fine.boundaryJointBottomMaxMm, 12) && same(fine.boundaryJointTopMaxMm, 12)) {
    Object.assign(fine, { boundaryJointLeftMaxMm: 20, boundaryJointRightMaxMm: 20, boundaryJointBottomMaxMm: 20, boundaryJointTopMaxMm: 30 });
  }
}

/** Window1.UiFixValidateLoadedJointSettings → Liste der Korrekturen (Text) */
function validateLoaded(settings) {
  const fine = settings.fine;
  const out = [];
  if (fine.normalJointMinMm < 0 || fine.normalJointTargetMm < 0 || fine.normalJointMaxMm < 0 || (fine.normalJointMinMm > 0 && fine.normalJointMaxMm > 0 && fine.normalJointMinMm > fine.normalJointMaxMm)) {
    out.push(`Normale Fugen ${f1(fine.normalJointMinMm)}/${f1(fine.normalJointTargetMm)}/${f1(fine.normalJointMaxMm)} mm -> 8.0/10.0/15.0 mm`);
    Object.assign(fine, { normalJointMinMm: 8, normalJointTargetMm: 10, normalJointMaxMm: 15 });
  }
  if (fine.normalJointMaxMm > 30) {
    out.push(`Normalfugen-Maximum ${f1(fine.normalJointMaxMm)} mm -> 30.0 mm (absolute Obergrenze)`);
    fine.normalJointMaxMm = 30;
  }
  if (fine.topFillJointMinMm < 0 || fine.topFillJointTargetMm < 0 || fine.topFillJointMaxMm < 0 || (fine.topFillJointMinMm > 0 && fine.topFillJointMaxMm > 0 && fine.topFillJointMinMm > fine.topFillJointMaxMm)) {
    out.push(`Deckenfuge ${f1(fine.topFillJointMinMm)}/${f1(fine.topFillJointTargetMm)}/${f1(fine.topFillJointMaxMm)} mm -> 15.0/20.0/30.0 mm`);
    Object.assign(fine, { topFillJointMinMm: 15, topFillJointTargetMm: 20, topFillJointMaxMm: 30 });
  }
  if (fine.boundaryJointLeftMaxMm < 0 || fine.boundaryJointRightMaxMm < 0 || fine.boundaryJointBottomMaxMm < 0 || fine.boundaryJointTopMaxMm < 0) {
    out.push('Negative Randfugen-Maxima -> 20/20/20/30 mm');
    Object.assign(fine, { boundaryJointLeftMaxMm: 20, boundaryJointRightMaxMm: 20, boundaryJointBottomMaxMm: 20, boundaryJointTopMaxMm: 30 });
  }
  let j = joints(settings);
  if (fine.boundaryJointTopMaxMm > 0 && fine.boundaryJointTopMaxMm < j.topFillMin) {
    out.push(`Randfuge oben Maximum ${f1(fine.boundaryJointTopMaxMm)} mm liegt unter dem Deckenfugen-Minimum ${f1(j.topFillMin)} mm -> ${f1(j.topFillMax)} mm`);
    fine.boundaryJointTopMaxMm = j.topFillMax;
  }
  j = joints(settings);
  if (fine.lintelJointMaxMm < 0 || fine.lintelJointMaxMm > 30 || (fine.lintelJointMaxMm > 0 && fine.lintelJointMaxMm < j.normalMin)) {
    out.push(`Sturzfuge max ${f1(fine.lintelJointMaxMm)} mm -> 30.0 mm (zulässig: Normalfugen-Minimum bis 30 mm)`);
    fine.lintelJointMaxMm = 30;
  }
  if (fine.lintelJointMaxMm > 0 && fine.lintelJointMaxMm < j.normalMax) {
    out.push(`Sturzfuge max ${f1(fine.lintelJointMaxMm)} mm -> ${f1(j.normalMax)} mm (wirksam ist mindestens das Normalfugen-Maximum)`);
    fine.lintelJointMaxMm = j.normalMax;
  }
  return out;
}

/**
 * Text einer Projektdatei → { project, corrections } oder wirft einen Error mit deutscher Meldung.
 * Fehlende Optionen behalten die Standardwerte (die Desktop-App: die Werte des vorher offenen Projekts).
 */
export function projectFromJson(text) {
  let root;
  try {
    root = JSON.parse(String(text ?? '').replace(/^﻿/, ''));
  } catch {
    throw new Error('Die Datei ist kein gültiges Mauerwerker-Projekt.');
  }
  if (!isObject(root)) throw new Error('Die Datei ist kein gültiges Mauerwerker-Projekt.');
  const formatName = str(root, 'format', '');
  if (formatName !== '' && formatName !== FORMAT) throw new Error('Die Datei ist kein Mauerwerker-Projekt.');
  const version = int(root, 'version', 1);
  const settings = defaultSettings();
  const o = isObject(root.options) ? root.options : null;
  let title = '';
  if (o) {
    settings.wallThicknessMm = WALL_THICKNESS_MM[pick(WALL_THICKNESS_TEXT, str(o, 'wallThicknessText', ''), int(o, 'wallThicknessIndex', 0), 0)];
    settings.wallThicknessStrict = bool(o, 'wallThicknessStrict', settings.wallThicknessStrict);
    settings.profile = PROFILE_NAMES[pick(PROFILE_NAMES, str(o, 'calculationProfileName', ''), int(o, 'calculationProfileIndex', 0), 0)];
    settings.firstCourseHalf = bool(o, 'firstCourseHalf', settings.firstCourseHalf);
    settings.firstCourseHalfSide = HALF_SIDES[pick(HALF_SIDES, str(o, 'firstCourseHalfSideText', ''), int(o, 'firstCourseHalfSideIndex', 0), 0)];
    settings.perfectBond = bool(o, 'perfectBond', settings.perfectBond);
    settings.compensationBottom = bool(o, 'compensationBottom', settings.compensationBottom);
    settings.boundaryLeft = bool(o, 'boundaryJointLeft', settings.boundaryLeft);
    settings.boundaryRight = bool(o, 'boundaryJointRight', settings.boundaryRight);
    settings.topFill = bool(o, 'boundaryJointTop', bool(o, 'topFillJoint', settings.topFill));
    settings.boundaryBottom = bool(o, 'boundaryJointBottom', settings.boundaryBottom);
    settings.topFillJointText = str(o, 'topFillJointText', '');
    title = str(o, 'pdfHeaderText', '');
    for (const k of FINE_KEYS) settings.fine[k] = num(o, k, 0);
    // Projektdateien ohne Sturzfuge max: Standard 30 mm
    settings.fine.lintelJointMaxMm = num(o, 'lintelJointMaxMm', 30);
  }
  if (version < 2) normalizeOld(settings.fine);
  const corrections = validateLoaded(settings);

  const materials = [];
  let nextId = 1;
  for (const row of Array.isArray(root.materials) ? root.materials : []) {
    if (!isObject(row)) continue;
    let group = str(row, 'group', 'Weitere Materialien');
    if (group.trim() === '') group = 'Weitere Materialien';
    materials.push({
      id: `M${nextId++}`, active: bool(row, 'active', true), group, type: str(row, 'type', 'Stein'), article: str(row, 'article', ''), name: str(row, 'name', 'Stein'),
      lengthMm: str(row, 'lengthMm', '240'), heightMm: str(row, 'heightMm', '115'), widthMm: str(row, 'widthMm', '115'), jointMm: str(row, 'jointMm', '10'), massKg: str(row, 'massKg', '0'),
    });
  }
  const geometry = [];
  for (const row of Array.isArray(root.geometry) ? root.geometry : []) {
    if (!isObject(row)) continue;
    geometry.push({ kind: str(row, 'kind', 'Wand'), material: str(row, 'material', 'Auto'), x: str(row, 'x', '0.00'), y: str(row, 'y', '0.00'), width: str(row, 'width', '4.00'), height: str(row, 'height', '2.50') });
  }
  if (geometry.length === 0) geometry.push({ kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '4.00', height: '2.50' });
  return { project: { title, settings, materials, geometry }, corrections, version, hadMaterials: Array.isArray(root.materials) };
}
