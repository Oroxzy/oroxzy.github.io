// Dateien und Links vor dem Öffnen prüfen (Öffnen, Link, Zuletzt). Gegenstück in StatiCulator Web: js/file-check.js
// mit denselben Grundregeln (Byte-Order-Mark, nur Objekte mit Achse, Lagern oder Lasten).

import { t, tr } from '../shared/i18n.js';

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);

// Text einer Datei als JSON: Byte-Order-Mark und Leerraum vorne erlaubt (wie in der Desktop-App)
export function parseFileText(text) {
  return JSON.parse(String(text).replace(/^﻿/, '').trim());
}

// Sieht das wie ein System aus? Ein Objekt (kein Array) mit Achse, Länge, Lagern oder Lasten; {} , [] oder {"v":1}
// sind keins und werden beim Öffnen bzw. im Link abgelehnt statt als leeres System übernommen
export function looksLikeModel(raw) {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw) && ['axis', 'length', 'supports', 'loads'].some((key) => key in raw);
}

// Höhe der Achse bei x (Gerade zwischen den Achspunkten, ausserhalb das nächste Ende)
function axisZ(axis, x) {
  const points = axis.filter((p) => p && isNum(p.x) && isNum(p.z)).sort((a, b) => a.x - b.x);
  if (!points.length) return 0;
  if (x <= points[0].x) return points[0].z;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (x <= b.x) return b.x - a.x < 1e-12 ? b.z : a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
  }
  return points[points.length - 1].z;
}

// Höhe eines Lagers über bzw. unter der Achse (Hänger bzw. Stützenfuss) in m, auf der Achse oder ohne z: null.
// BeamSmith legt die Achse gerade auf z = 0; die Höhe bleibt relativ zur Achse der Datei an dieser Stelle.
export function supportHeight(axis, s) {
  if (!s || !isNum(s.z) || !isNum(s.x)) return null;
  const h = s.z - axisZ(Array.isArray(axis) ? axis : [], s.x);
  return Math.abs(h) < 1e-9 ? null : Math.round(h * 1000) / 1000;
}

// Was geht verloren, wenn ein System aus StatiCulator Web (Horizontallasten, geknickte Achse) in BeamSmith
// geöffnet wird? BeamSmith rechnet einen geraden Träger mit senkrechten Lasten; die Höhe eines Lagers (Stütze,
// Hänger) bleibt. Liefert kurze Texte für den Hinweis.
export function staticulatorLosses(raw, { maxSupports = 128, maxLoads = 512 } = {}) {
  if (!looksLikeModel(raw)) return [];
  const lost = [];
  const axis = Array.isArray(raw.axis) ? raw.axis : [];
  const points = axis.filter((p) => p && isNum(p.x));
  const heights = points.map((p) => (isNum(p.z) ? p.z : 0));
  if (points.length > 2 || heights.some((z) => Math.abs(z - heights[0]) > 1e-9)) lost.push(t('Knick bzw. Höhen der Trägerachse (Träger gerade übernommen)'));
  const loads = Array.isArray(raw.loads) ? raw.loads : [];
  let h = 0;
  const horizontal = [];
  for (const load of loads) {
    if (!load || load.kind === 'q' || (load.dir !== 'left' && load.dir !== 'right')) continue;
    h += 1;
    horizontal.push(typeof load.name === 'string' && load.name.trim() ? load.name.trim() : `H${h}`);
  }
  if (horizontal.length) lost.push(horizontal.length === 1 ? tr`Horizontallast ${horizontal.join(', ')}` : tr`Horizontallasten ${horizontal.join(', ')}`);
  const supports = Array.isArray(raw.supports) ? raw.supports : [];
  if (supports.length > maxSupports) lost.push(tr`Lager ab Nummer ${maxSupports + 1} (höchstens ${maxSupports})`);
  const vertical = loads.length - horizontal.length;
  if (vertical > maxLoads) lost.push(tr`Lasten ab Nummer ${maxLoads + 1} (höchstens ${maxLoads})`);
  return lost;
}
