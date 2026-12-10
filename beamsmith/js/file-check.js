// Dateien und Links vor dem Öffnen prüfen (Öffnen, Link, Zuletzt). Gegenstück in StatiCulator Web: js/file-check.js
// mit denselben Grundregeln (Byte-Order-Mark, nur Objekte mit Achse, Lagern oder Lasten).

import { t, tr } from '../shared/i18n.js';

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);

// Text einer Datei als JSON: Byte-Order-Mark und Leerraum vorne erlaubt (Windows-Editoren)
export function parseFileText(text) {
  return JSON.parse(String(text).replace(/^﻿/, '').trim());
}

// ---------- Datei (.json) ----------
// Inhalt: { app: 'BeamSmith Web', v: 1, model, decimals, design } – das ganze Modell der Web-Version wie im Link
// (Titel, Namen, Eingaben der Bemessung), dazu die Dezimalstellen und „Bemessung an“. Daran erkennt auch
// StatiCulator Web eine BeamSmith-Datei (dort js/file-check.js beamSmithFile).
export const FILE_APP = 'BeamSmith Web';

export function fileContent(model, settings = {}) {
  return { app: FILE_APP, v: 1, model, ...shareSettings(settings) };
}

// Eigene Datei (gespeichert von BeamSmith Web)? Dann gelten ihre Einstellungen und ihre Eingaben der Bemessung.
export function isOwnFile(data) {
  return !!data && typeof data === 'object' && data.app === FILE_APP && !!data.model && typeof data.model === 'object' && !Array.isArray(data.model);
}

// Älteres Dateiformat .bmxj (JSON „BeamSmithXojo“, Lager mit kind/position statt type/x): öffnet nicht mehr.
// app.js sagt das, statt die Datei als leeres oder falsches System zu übernehmen.
export function isOldFileFormat(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  return data.format === 'BeamSmithXojo' || (Array.isArray(data.supports) && data.supports.some((s) => s && isNum(s.kind)));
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

// Was das Öffnen (sanitizeModel in app.js) still ersetzen würde: unbekannte Lagerart (→ Festlager), unbekannte
// Richtung bzw. Lastart (→ ↓ bzw. Einzellast), Werte und Lagen, die keine Zahl sind (Feld bleibt leer, z. B. "12"
// als Text). Kurze Texte für den Hinweis beim Öffnen einer eigenen oder fremden JSON-Datei. Horizontallasten nennt
// schon staticulatorLosses.
const SUPPORT_KINDS = ['fest', 'rolle', 'einspannung'];
const LOAD_DIRS = ['down', 'up', 'left', 'right'];
export function replacedEntries(raw, { maxSupports = 128, maxLoads = 512 } = {}) {
  if (!looksLikeModel(raw)) return [];
  const out = [];
  const given = (value) => value !== null && value !== undefined && value !== '';
  const shown = (value) => (typeof value === 'string' ? `„${value.slice(0, 20)}“` : String(JSON.stringify(value)).slice(0, 20));
  const supports = (Array.isArray(raw.supports) ? raw.supports : []).slice(0, maxSupports);
  supports.forEach((s, i) => {
    const name = i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`;
    if (!s || typeof s !== 'object') {
      out.push(tr`Lager ${name}: kein gültiger Eintrag (Festlager ohne Lage)`);
      return;
    }
    if (given(s.type) && !SUPPORT_KINDS.includes(s.type)) out.push(tr`Lager ${name}: Lagerart ${shown(s.type)} unbekannt (→ Festlager)`);
    for (const key of ['x', 'z']) if (given(s[key]) && !isNum(s[key])) out.push(tr`Lager ${name}: ${key} = ${shown(s[key])} ist keine Zahl (Feld leer)`);
  });
  let f = 0;
  let q = 0;
  const loads = (Array.isArray(raw.loads) ? raw.loads : []).filter((l) => !(l && l.kind !== 'q' && (l.dir === 'left' || l.dir === 'right')));
  for (const l of loads.slice(0, maxLoads)) {
    const isQ = !!l && l.kind === 'q';
    const auto = isQ ? `q${(q += 1)}` : `F${(f += 1)}`;
    if (!l || typeof l !== 'object') {
      out.push(tr`${auto}: kein gültiger Eintrag (Einzellast ohne Wert)`);
      continue;
    }
    const name = typeof l.name === 'string' && l.name.trim() ? l.name.trim().slice(0, 20) : auto;
    if (given(l.kind) && !['F', 'q'].includes(l.kind)) out.push(tr`${name}: Lastart ${shown(l.kind)} unbekannt (→ Einzellast)`);
    if (given(l.dir) && !LOAD_DIRS.includes(l.dir)) out.push(tr`${name}: Richtung ${shown(l.dir)} unbekannt (→ ↓)`);
    for (const key of isQ ? ['value', 'value2', 'x1', 'x2'] : ['value', 'x']) {
      if (given(l[key]) && !isNum(l[key])) out.push(tr`${name}: ${key} = ${shown(l[key])} ist keine Zahl (Feld leer)`);
    }
  }
  return out;
}

// ---------- Link teilen (#m=…) ----------
// Inhalt: { v: 1, model, decimals, design } – die Dezimalstellen und „Bemessung an“ reisen mit, damit der Empfänger
// dasselbe sieht (die Eingaben der Bemessung stehen schon im Modell). Ältere Links ohne die beiden Felder bleiben gültig.

export function encodeShare(model, settings = {}) {
  const json = JSON.stringify({ v: 1, model, ...shareSettings(settings) });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// → { raw: Modell (noch ungeprüft), settings }; wirft bei kaputtem Text
export function decodeShare(text) {
  const base64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const data = JSON.parse(new TextDecoder().decode(bytes));
  const raw = data && typeof data === 'object' && data.model ? data.model : data;
  return { raw, settings: shareSettings(data) };
}

// Nur gültige Einstellungen: decimals 0 … 5 (ganze Zahl), design true/false; was fehlt, bleibt weg (= unverändert).
// Gilt auch für die Datei (fileContent)
export function shareSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  if (Number.isInteger(raw.decimals) && raw.decimals >= 0 && raw.decimals <= 5) out.decimals = raw.decimals;
  if (typeof raw.design === 'boolean') out.design = raw.design;
  return out;
}
