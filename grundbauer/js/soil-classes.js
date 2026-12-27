// Bodenklassen nach USCS mit Schätzwerten für φ und γ, und die Klasse aus dem Plastizitätsdiagramm.
// Entscheid des Nutzers vom 24.12.2026: Fehlt φ in der Aufgabe, wählt man bei der Schicht die Klasse vom Blatt, und die
// App setzt φ und γ als markierte Schätzwerte ein. Die Tabelle steht nur hier (Grundbau Kap. 2, Baugrundwerte, u. a.
// nach SN 670 010b, VSS 1999); tools/check-web-data.mjs vergleicht sie mit data/baugrundwerte_uscs.csv. Kohäsion und
// M_E kommen nicht aus der Tabelle: c bleibt die Eingabe (sichere Seite), M_E gibt es dort nicht.
//
// Im Modell (model.js) trägt eine Schicht dazu drei Felder, jedes nur, wenn es etwas sagt:
//   soil: 'CM'          Klasse
//   est: ['phi']        Felder, in denen noch der Schätzwert der Klasse steht. Wer das Feld selbst ausfüllt, hat einen
//                       eigenen Wert (ownValue).
//   pre: ['phi']        Felder einer neuen Schicht („+ Schicht“), die noch so sind, wie die App sie vorgefüllt hat: Eine
//                       Klasse darf sie ersetzen. Im Modell, damit es auch nach Neuladen, Link, Datei und ↶ gilt.
// Läuft ohne DOM (Node-Tests: js/tests-soil.js).
import { L } from './i18n.js';

const row = (key, phi, gammaMin, gammaMax, kind, de, en) => Object.freeze({ key, phi, gammaMin, gammaMax, gamma: (gammaMin + gammaMax) / 2, kind, de, en });
// Klasse, φ in ° (Mittelwert), γ in kN/m³ (von, bis; eingesetzt wird die Mitte), Signatur der Skizze (figure.js), Name
export const SOIL_CLASSES = Object.freeze([
  row('GW', 40, 20, 22, 'gravel', 'gut abgestufter Kies', 'well-graded gravel'),
  row('GP', 38, 20, 22, 'gravel', 'schlecht abgestufter Kies', 'poorly graded gravel'),
  row('GM', 36, 21, 23, 'gravel', 'siltiger Kies', 'silty gravel'),
  row('GC', 32, 21, 23, 'gravel', 'toniger Kies', 'clayey gravel'),
  row('SW', 38, 19, 20, 'sand', 'gut abgestufter Sand', 'well-graded sand'),
  row('SP', 36, 19, 20, 'sand', 'schlecht abgestufter Sand', 'poorly graded sand'),
  row('SM', 31, 20, 21, 'sandsilt', 'siltiger Sand', 'silty sand'),
  row('SC', 30, 20, 22, 'sandsilt', 'toniger Sand', 'clayey sand'),
  row('ML', 30, 19, 20, 'silt', 'Silt', 'silt'),
  row('CL-ML', 28, 19, 21, 'silt', 'toniger Silt', 'clayey silt'),
  row('CL', 26, 19, 21, 'clay', 'Ton, leicht plastisch', 'clay, low plasticity'),
  row('CM', 24, 19, 20, 'clay', 'Ton, mittelplastisch', 'clay, medium plasticity'),
  row('CH', 20, 18, 19, 'clay', 'Ton, hochplastisch', 'clay, high plasticity'),
  row('MH', 25, 16, 18, 'silt', 'Silt, hochplastisch', 'silt, high plasticity'),
]);
export const PHI_TOLERANCE = 2; // ± in °, bei allen 14 Klassen gleich
export const EST_FIELDS = Object.freeze(['phi', 'gamma']);

const byKey = new Map(SOIL_CLASSES.map((item) => [item.key, item]));
export const soilClass = (key) => byKey.get(key) || null;
export const soilName = (key) => { const s = soilClass(key); return s ? L(s.de, s.en) : ''; };
export const soilSource = () => L('Baugrundwerte je Bodenklasse (USCS), u. a. nach SN 670 010b (VSS 1999)', 'soil parameters per soil class (USCS), based on SN 670 010b (VSS 1999) and others');

// ---------- Schätzwerte einer Schicht (ändern die übergebene Schicht)

export const isEstimated = (layer, field) => !!layer && !!soilClass(layer.soil) && Array.isArray(layer.est) && layer.est.includes(field);

// Feldliste setzen (feste Reihenfolge) oder, wenn leer, weglassen
function setFields(layer, name, fields) {
  if (fields.length) layer[name] = EST_FIELDS.filter((field) => fields.includes(field));
  else delete layer[name];
}

// Immer dieselbe Reihenfolge der Schlüssel: Gleiche Aufgaben erkennt die App am gleichen JSON (modelKey)
function arrange(layer) {
  for (const name of ['soil', 'est', 'pre']) {
    const value = layer[name];
    delete layer[name];
    if (value !== undefined) layer[name] = value;
  }
}

// φ = 0 mit Kohäsion ist eine Angabe (undrainiert, c = c_u) und bleibt in jeder Berechnung stehen: φ der Klasse (φ′)
// und c_u gehören nicht zusammen und ergäben zu viel Festigkeit. Auch ein c, das gerade keine Zahl ist („4o“), steht da
const undrained = (layer) => layer.phi === 0 && (layer.c > 0 || Number.isNaN(layer.c));
const missing = (layer, field) => !(layer[field] > 0) && !(field === 'phi' && undrained(layer));

// Klasse wählen ('' = keine). Eingesetzt wird nur, wo nichts steht, wo noch ein Schätzwert steht oder wo die App selbst
// vorgefüllt hat (pre). Ohne Klasse gibt es auch ihre Schätzwerte nicht mehr: Felder leer, statt geratene Zahlen ohne
// Markierung stehen zu lassen.
export function chooseSoil(layer, key) {
  const soil = soilClass(key);
  const old = EST_FIELDS.filter((field) => isEstimated(layer, field));
  if (!soil) {
    for (const field of old) {
      layer[field] = null;
      ownValue(layer, field); // leeres Feld: auch keine Vorgabe mehr
    }
    delete layer.soil;
    delete layer.est;
    return;
  }
  const now = EST_FIELDS.filter((field) => old.includes(field) || (layer.pre || []).includes(field) || missing(layer, field));
  for (const field of now) layer[field] = soil[field];
  layer.soil = soil.key;
  delete layer.pre;
  setFields(layer, 'est', now);
  arrange(layer);
}

// Neue Schicht: wie die darüber, samt ihrer Klasse – ein kopierter Schätzwert bleibt so als Schätzwert erkennbar. Eine
// andere Klasse darf die Vorgaben ersetzen, bis sie jemand selbst ausfüllt (pre). Ist φ oder γ darüber gerade keine Zahl,
// gilt der Schätzwert der Klasse statt der festen Vorgabe der App.
export function prefillSoil(layer, last) {
  setFields(layer, 'pre', EST_FIELDS);
  if (last && last.soil) {
    layer.soil = last.soil;
    setFields(layer, 'est', last.est || []);
    for (const field of EST_FIELDS) if (!Number.isFinite(last[field])) refillEstimate(layer, field);
  }
  arrange(layer);
}

// Text im Feld nach der Wahl der Klasse; null = stehen lassen (gleicher Wert oder eine Eingabe, die keine Zahl ist)
export function soilFieldText(value, shown) {
  if (value === null) return '';
  return Number.isFinite(value) && value !== shown ? plain(value) : null;
}

// Der Nutzer hat das Feld selbst ausgefüllt: kein Schätzwert und keine Vorgabe mehr
export function ownValue(layer, field) {
  for (const name of ['est', 'pre']) {
    if (Array.isArray(layer[name]) && layer[name].includes(field)) setFields(layer, name, layer[name].filter((item) => item !== field));
  }
}

// Geleertes Feld einer Schicht mit Klasse: wieder der Schätzwert. Liefert true, wenn eingesetzt wurde.
export function refillEstimate(layer, field) {
  const soil = soilClass(layer.soil);
  if (!soil || !EST_FIELDS.includes(field)) return false;
  layer[field] = soil[field];
  setFields(layer, 'est', [...(layer.est || []), field]);
  arrange(layer);
  return true;
}

// Klasse und Markierungen aus Datei oder Link in die geprüfte Schicht übernehmen. Eine Markierung zählt nur, solange im
// Feld wirklich der Wert der Klasse steht; ein leeres Feld mit Klasse (null) bekommt den Schätzwert, wie beim Leeren. Eine
// Eingabe, die keine Zahl ist (NaN im Speicher, „12a“), bleibt ein Fehler: Sie wurde sonst beim Neuladen still ersetzt.
export function readSoil(raw, layer) {
  const listed = (name, field) => Array.isArray(raw[name]) && raw[name].includes(field);
  const soil = soilClass(raw.soil);
  if (!soil) {
    setFields(layer, 'pre', EST_FIELDS.filter((field) => listed('pre', field) && layer[field] !== null));
    return;
  }
  layer.soil = soil.key;
  setFields(layer, 'pre', EST_FIELDS.filter((field) => listed('pre', field) && layer[field] !== null));
  setFields(layer, 'est', EST_FIELDS.filter((field) => listed('est', field) && layer[field] === soil[field]));
  for (const field of EST_FIELDS) if (layer[field] === null) refillEstimate(layer, field);
  arrange(layer);
}

// Klassen in einem Text wie „CL / CM“ (Foto), die mit dem kleinsten φ (sichere Seite) zuerst. Eine Doppelklasse ausserhalb der Tabelle (SC-SM) zählt als ihre zwei Teile.
export function soilsFromText(text) {
  const words = String(text ?? '').toUpperCase().replace(/[‐‑–—]/g, '-').match(/\b[A-Z]{2}(?:-[A-Z]{2})?\b/g) || [];
  const found = words.flatMap((word) => (soilClass(word) ? [word] : word.split('-'))).map(soilClass).filter(Boolean);
  return [...new Set(found)].sort((a, b) => a.phi - b.phi || b.gamma - a.gamma);
}

// Bodenart für den hydraulischen Grundbruch (sheetPile.soil) aus der Klasse: Die höhere Sicherheit gilt nach SIA 267 für
// siltige und feinsandige Böden, die tiefere für Kies und Grobsand. Es zählt also der Feinanteil, nicht die Gruppe
// „grobkörnig“ der Klassifikation (SM und GM gehören dort dazu, sind aber siltig). SW und SP lassen offen, ob der Sand
// fein oder grob ist: null.
export function hydraulicKind(key) {
  if (!soilClass(key) || key === 'SW' || key === 'SP') return null;
  return key === 'GW' || key === 'GP' ? 'coarse' : 'fine';
}

// ---------- Texte

// Schichten der Berechnung mit Nummer und Seite, wie in der Eingabe: [{ layer, nr, side }]. Ruhedruck, Böschung und
// Fundament rechnen ohne passive Seite; passive Schichten aus einem früheren Modus zählen dort nicht.
export function soilLayers(model) {
  const items = (side, name) => model.layers.filter((layer) => layer.side === side).map((layer, i) => ({ layer, nr: i + 1, side: name }));
  return [...items('active', ''), ...(['atRest', 'slope', 'footing'].includes(model.mode) ? [] : items('passive', L('passiv', 'passive')))];
}

// Nur Schichten, die mitrechnen (Hinweis und Annahme zum Schätzwert). Beim Erddruck reicht die Figur bis H + T, beim
// Ruhedruck bis H, und die passive Seite zählt erst ab T > 0. Die übrigen Berechnungen reichen je nach Ergebnis tiefer
// (Einbindetiefe, Gleitkreis, Setzung): dort zählt jede Schicht
export function countedSoilLayers(model) {
  const all = soilLayers(model);
  if (!['earth', 'atRest'].includes(model.mode) || !Number.isFinite(model.H)) return all;
  const T = model.mode === 'earth' && Number.isFinite(model.T) ? Math.max(0, model.T) : 0;
  const top = { active: 0, passive: 0 };
  return all.filter(({ layer }) => {
    const z = top[layer.side];
    top[layer.side] += Number.isFinite(layer.h) ? layer.h : 0;
    return z < (layer.side === 'passive' ? T : model.H + T) - 1e-9;
  });
}

const plain = (value) => String(Math.round(value * 1000) / 1000);
// „φ = 24° ± 2°, γ = 19.5 kN/m³“ – nur die geschätzten Felder; feste Leerzeichen, damit keine Angabe umbricht
export function estimateText(layer) {
  return [
    isEstimated(layer, 'phi') ? `φ = ${plain(layer.phi)}° ± ${PHI_TOLERANCE}°` : '',
    isEstimated(layer, 'gamma') ? `γ = ${plain(layer.gamma)} kN/m³` : '',
  ].filter(Boolean).map((text) => text.replace(/ /g, '\u00a0')).join(', ');
}

// Hinweis in der Zeile „Boden“ der Eingabe; '' ohne Klasse. invalid: Felder, die in der Eingabe rot sind; mode:
// Berechnung (der Ruhedruck rechnet ohne Kohäsion, dort gibt es den Satz zu c′ nicht)
export function soilHelp(layer, invalid = [], mode = '') {
  const soil = soilClass(layer && layer.soil);
  if (!soil) return '';
  const name = (field) => (field === 'phi' ? 'φ' : 'γ');
  const est = EST_FIELDS.filter((field) => isEstimated(layer, field));
  const valid = (field) => Number.isFinite(layer[field]) && !invalid.includes(field);
  const open = EST_FIELDS.filter((field) => !est.includes(field) && !valid(field)).map(name);
  const pre = EST_FIELDS.filter((field) => !est.includes(field) && valid(field) && (layer.pre || []).includes(field)).map(name);
  const own = EST_FIELDS.filter((field) => !est.includes(field) && valid(field)).map(name).filter((item) => !pre.includes(item));
  return [
    est.length === 2 ? L(`Schätzwerte für ${soil.key}: ${estimateText(layer)}.`, `Estimates for ${soil.key}: ${estimateText(layer)}.`)
      : est.length ? L(`Schätzwert für ${soil.key}: ${estimateText(layer)}.`, `Estimate for ${soil.key}: ${estimateText(layer)}.`) : '',
    est.includes('phi') && layer.c > 0 && mode !== 'atRest' ? drained() : '',
    pre.length ? L(`${pre.join(' und ')}: Vorgabe, bitte prüfen.`, `${pre.join(' and ')}: default, please check.`) : '',
    own.length === 2 ? L('Deine Werte für φ und γ bleiben; leer gilt der Schätzwert.', 'Your values for φ and γ are kept; leave them empty for the estimate.')
      : own.length ? L(`Dein Wert für ${own[0]} bleibt. Leerst du das Feld, gilt wieder der Schätzwert.`, `Your value for ${own[0]} is kept. Clear the field to get the estimate back.`) : '',
    open.length ? L(`${open.join(' \u00b7 ')}: noch kein gültiger Wert.`, `${open.join(' \u00b7 ')}: no valid value yet.`) : '',
  ].filter(Boolean).join(' ');
}
// φ der Klasse ist φ′: mit c_u zusammen wäre die Festigkeit zu gross
const drained = () => L('Dieses φ gilt für entwässerten Boden: Dazu gehört die Kohäsion c′ (drainiert), nicht c_u (undrainiert).', 'This φ applies to drained soil: it goes with the cohesion c′ (drained), not c_u (undrained).');

// Geschätzte Schichten als Aufzählung: „Schicht 1 (CM): φ = 24° ± 2°; Schicht 3 (GP): …“. layers: [{ layer, nr, side }]
const estimateList = (layers) => layers.map(({ layer, nr, side }) => `${L('Schicht', 'layer')} ${nr}${side ? ` ${side}` : ''} (${layer.soil}): ${estimateText(layer)}`).join('; ');
const estimated = (layers) => layers.filter(({ layer }) => EST_FIELDS.some((field) => isEstimated(layer, field)));
const single = (layers) => layers.length === 1 && layers[0].layer.est.length === 1;

// Hinweis unter der Skizze; '' ohne Schätzwert
export function soilNote(layers, mode = '') {
  const list = estimated(layers);
  if (!list.length) return '';
  const what = estimateList(list);
  const text = single(list)
    ? L(`Schätzwert aus der Bodenklasse, kein Messwert – ${what}. Nur für Vorprojekte und einfache Bauwerke.`, `Estimate from the soil class, not a measured value – ${what}. Only for preliminary designs and simple structures.`)
    : L(`Schätzwerte aus der Bodenklasse, keine Messwerte – ${what}. Nur für Vorprojekte und einfache Bauwerke.`, `Estimates from the soil class, not measured values – ${what}. Only for preliminary designs and simple structures.`);
  return mode !== 'atRest' && list.some(({ layer }) => isEstimated(layer, 'phi') && layer.c > 0) ? `${text} ${drained()}` : text;
}

// Zeile für den Hinweis nach „Aus Foto“; '' ohne Schätzwert
export function soilPhotoNote(layers) {
  const list = estimated(layers);
  return list.length ? L(`Aus der Bodenklasse auf dem Blatt geschätzt: ${estimateList(list)}.`, `Estimated from the soil class on the sheet: ${estimateList(list)}.`) : '';
}

// Annahme über dem Lösungsweg, mit Quelle; '' ohne Schätzwert
export function soilAssumption(layers) {
  const list = estimated(layers);
  return list.length ? L(`Annahme: ${estimateList(list)}. Quelle: ${soilSource()}, Mittelwerte.`, `Assumption: ${estimateList(list)}. Source: ${soilSource()}, mean values.`) : '';
}

// ---------- Plastizitätsdiagramm

// Fliessgrenze w_L und Ausrollgrenze w_P in % → { ip, a, limit, above, key }. a ist die A-Linie 0.73 · (w_L − 20), die
// links bei I_P = 4 waagrecht ausläuft (limit). Auf der Linie zählt der Punkt als darüber. Grenzen nach SN 670 004-2b-NA:
// CL-ML bei 4 ≤ I_P ≤ 7 und w_L < 30, mittelplastisch 30 ≤ w_L ≤ 50, hochplastisch erst w_L > 50.
export const A_LINE_FLAT = 25.5; // bis zu diesem w_L liegt die Grenze waagrecht bei I_P = 4
export function classifyPlasticity(wl, wp) {
  const ip = Math.round((wl - wp) * 1e6) / 1e6; // 27.3 − 20.3 soll 7 sein, nicht 6.999…
  const a = 0.73 * (wl - 20);
  const limit = wl <= A_LINE_FLAT ? 4 : a;
  const above = ip >= limit - 1e-9;
  const clay = ip <= 7 && wl < 30 ? 'CL-ML' : wl < 30 ? 'CL' : wl <= 50 ? 'CM' : 'CH';
  return { ip, a, limit, above, key: above ? clay : wl <= 50 ? 'ML' : 'MH' };
}
