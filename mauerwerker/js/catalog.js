// Materialkatalog: Zeilen wie Window1.MaterialCacheRows der Desktop-App (alle Zahlen bleiben Text, genau wie dort)
// und die Zahl-Helfer von Window1 (PositiveNumber, NonNegativeNumber, NumberOrFallback), damit die Web-Version
// dieselbe Anfrage an die Engine schickt wie die Desktop-App.
import { CATALOG_CSV } from './catalog-data.js';

const lower = (s) => String(s ?? '').trim().toLowerCase();

/** Xojo Val(): führende Zahl, sonst 0. */
export function val(text) {
  const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(String(text ?? ''));
  if (!m) return 0;
  const v = Number(m[0].trim());
  return Number.isFinite(v) ? v : 0;
}

/** Window1.PositiveNumber */
export function positiveNumber(source, fallback = 0) {
  const clean = String(source ?? '').trim();
  if (clean === '') return fallback;
  const value = val(clean.replace(/,/g, '.'));
  return value <= 0 ? fallback : value;
}

/** Window1.NonNegativeNumber */
export function nonNegativeNumber(source, fallback = 0) {
  const clean = String(source ?? '').trim();
  if (clean === '') return fallback;
  const value = val(clean.replace(/,/g, '.'));
  return value < 0 ? fallback : value;
}

/** Window1.NumberOrFallback */
export function numberOrFallback(source, fallback = 0) {
  const clean = String(source ?? '').trim();
  if (clean === '') return fallback;
  return val(clean.replace(/,/g, '.'));
}

/** Window1.MaterialTypeMatches */
export function typeMatches(value, kind) {
  const materialType = lower(value);
  if (lower(kind) === 'sturz') return materialType === 'sturz' || materialType === 'lintel';
  return materialType === 'stein' || materialType === 'stone' || materialType === 'ziegel' || materialType === 'backstein';
}

export const isLintel = (row) => typeMatches(row.type, 'Sturz');
export const isStone = (row) => typeMatches(row.type, 'Stein');

/** Window1.GroupForMaterial */
export function groupForMaterial(materialType, materialName) {
  const t = lower(materialType);
  const n = lower(materialName);
  if (n.includes('back') || n.includes('ziegel')) return 'Backstein';
  if (n.includes('stahlton')) return 'Stahltonsturz';
  if (t === 'sturz' || t === 'lintel') return 'Betonsturz';
  if (t === 'backstein' || t === 'ziegel') return 'Backstein';
  return 'Kalksandstein';
}

/** Window1.CsvBoolean */
export function csvBoolean(value, fallback) {
  const c = lower(value);
  if (c === '') return fallback;
  if (['1', 'true', 'ja', 'yes', 'x'].includes(c)) return true;
  if (['0', 'false', 'nein', 'no'].includes(c)) return false;
  return fallback;
}

/**
 * Window1.LoadMaterialsFromCsv: ';'-getrennt, Kopfzeile «aktiv;…» wird übersprungen, Ids M1..Mn in Dateireihenfolge,
 * leere Gruppe → «Weitere Materialien». Neun- und zehnspaltige Dateien wie in der Desktop-App.
 */
export function parseCatalog(text) {
  const rows = [];
  let nextId = 1;
  for (const raw of String(text ?? '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    const p = line.split(';');
    if (p.length - 1 < 8 || lower(p[0]) === 'aktiv') continue;
    let r;
    if (p.length - 1 >= 9) {
      r = { group: p[1].trim(), type: p[2].trim(), article: p[3].trim(), name: p[4].trim(), lengthMm: p[5].trim(), heightMm: p[6].trim(), widthMm: p[7].trim(), jointMm: p[8].trim(), massKg: p[9].trim() };
    } else {
      r = { type: p[1].trim(), article: p[2].trim(), name: p[3].trim(), lengthMm: p[4].trim(), heightMm: p[5].trim(), widthMm: p[6].trim(), jointMm: p[7].trim(), massKg: p[8].trim() };
      r.group = groupForMaterial(r.type, r.name);
    }
    if (r.group.trim() === '') r.group = 'Weitere Materialien';
    rows.push({ id: `M${nextId++}`, active: csvBoolean(p[0], true), ...r });
  }
  return rows;
}

/** Der mitgelieferte Katalog (frische Kopie). */
export function defaultCatalog() {
  return parseCatalog(CATALOG_CSV);
}

/** Window1.MaterialDataLine (Tab-getrennt) */
export function dataLine(row) {
  return [row.id, row.group, row.active ? '1' : '0', row.type, row.article, row.name, row.lengthMm, row.heightMm, row.widthMm, row.jointMm, row.massKg].join('\t');
}

/** MasonryMaterialSnapshot wie Window1.BuildCalculationRequest bzw. Runner RequestBuilder.Build */
export function materialSnapshot(row) {
  return {
    SourceLine: dataLine(row),
    Id: row.id,
    GroupName: row.group,
    Active: !!row.active,
    MaterialType: row.type,
    Article: row.article ?? '',
    MaterialName: row.name,
    LengthMm: positiveNumber(row.lengthMm, 0),
    HeightMm: positiveNumber(row.heightMm, 0),
    WidthMm: positiveNumber(row.widthMm, 0),
    JointMm: nonNegativeNumber(row.jointMm, 0),
    MassKg: nonNegativeNumber(row.massKg, 0),
  };
}

/** Gruppen in Katalogreihenfolge: [{ name, rows }] */
export function groupsOf(rows) {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.group)) map.set(row.group, []);
    map.get(row.group).push(row);
  }
  return [...map].map(([name, list]) => ({ name, rows: list }));
}

/** Kurzform der Masse in cm, z. B. «25 × 14 × 15 cm» (Länge × Höhe × Breite). */
export function dimensionText(row) {
  const cm = (mm) => {
    const v = positiveNumber(mm, 0) / 10;
    return String(Math.round(v * 10) / 10);
  };
  return `${cm(row.lengthMm)} × ${cm(row.heightMm)} × ${cm(row.widthMm)} cm`;
}
