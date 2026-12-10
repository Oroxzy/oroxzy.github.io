// Dateien und Links vor dem Öffnen prüfen (Öffnen, Link, Zuletzt). Gegenstück in BeamSmith Web: js/file-check.js
// mit denselben Grundregeln (Byte-Order-Mark, nur Objekte mit Achse, Lagern oder Lasten).

import { t, tr } from '../shared/i18n.js';

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);

// Text einer Datei als JSON: Byte-Order-Mark und Leerraum vorne erlaubt (wie in BeamSmith Web)
export function parseFileText(text) {
  return JSON.parse(String(text).replace(/^﻿/, '').trim());
}

// Sieht das wie ein System aus? Ein Objekt (kein Array) mit Achse, Lagern oder Lasten; {} , [] oder {"v":1}
// sind keins und werden beim Öffnen bzw. im Link abgelehnt statt als leeres System übernommen
export function looksLikeModel(raw) {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw) && ['axis', 'supports', 'loads'].some((key) => key in raw);
}

// Datei in einem fremden Format (eigenes Feld „format“, z. B. das ältere BeamSmith-Format .bmxj)? StatiCulator Web
// und BeamSmith Web speichern { app, v, model }; so eine Datei ist kein StatiCulator-System und wird abgelehnt, statt
// Unsinn zu laden.
export function isForeignFormat(data) {
  return !!data && typeof data === 'object' && !Array.isArray(data) && 'format' in data;
}

// Datei aus BeamSmith Web (.json: { app: 'BeamSmith Web', v: 1, model, … })?
// null: keine BeamSmith-Datei. { model, notes }: ein Träger auf zwei Lagern ohne Einspannung, den StatiCulator
// darstellen kann (notes: was nicht mitkommt). { message }: in StatiCulator nicht darstellbar, bitte in BeamSmith öffnen.
export function beamSmithFile(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.app !== 'BeamSmith Web') return null;
  const web = data.model && typeof data.model === 'object' && !Array.isArray(data.model) ? data.model : null;
  if (!web) return null;
  const supports = Array.isArray(web.supports) ? web.supports : [];
  const fixed = supports.some((s) => s && s.type === 'einspannung');
  if (supports.length !== 2 || fixed) {
    const what = fixed ? t('mit Einspannung') : supports.length === 1 ? tr`mit ${supports.length} Lager` : tr`mit ${supports.length} Lagern`;
    return { message: tr`Die Datei stammt aus BeamSmith (Träger ${what}). StatiCulator rechnet nur Träger auf zwei Lagern ohne Einspannung – bitte in BeamSmith Web öffnen.` };
  }
  // Was nicht mitkommt: kurze Texte, schon übersetzt (app.js setzt sie in den Hinweis)
  const notes = [];
  const beam = web.beam && typeof web.beam === 'object' ? web.beam : {};
  if (beam.selfWeight === true && isNum(beam.g) && beam.g !== 0) notes.push(t('Eigengewicht g'));
  if (typeof beam.profile === 'string' && beam.profile) notes.push(tr`Profil ${beam.profile}`);
  return {
    model: { title: web.title, axis: web.axis, supports, loads: web.loads, pivot: web.pivot },
    notes,
  };
}

// Was sanitizeModel (app.js) beim Öffnen einer Datei verworfen oder ersetzt hat, als Aufzählung („1 Lager, 2 Werte (keine Zahlen)“), sonst ''
export function droppedText(report) {
  const parts = [];
  const add = (count, one, many) => { if (count) parts.push(count === 1 ? one : many); };
  const r = report || {};
  add(r.supports, t('1 Lager'), tr`${r.supports} Lager`);
  add(r.loads, t('1 Last'), tr`${r.loads} Lasten`);
  add(r.points, t('1 Achspunkt'), tr`${r.points} Achspunkte`);
  add(r.values, t('1 Wert (keine Zahl)'), tr`${r.values} Werte (keine Zahlen)`);
  add(r.dirs, t('1 unbekannte Richtung (↓ angenommen)'), tr`${r.dirs} unbekannte Richtungen (↓ angenommen)`);
  add(r.types, t('1 unbekannte Lagerart (Festlager angenommen)'), tr`${r.types} unbekannte Lagerarten (Festlager angenommen)`);
  return parts.join(', ');
}
