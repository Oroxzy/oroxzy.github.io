// Schaler – Datenmodell: Vorgaben, Zusammenführen, Prüfen der Eingaben, Speichern als JSON (ohne DOM).
import { L } from './i18n.js';
import { fixed } from '../shared/format.js';
import { G_ACC, weightKn } from './buoyancy.js';
import { DIN_CLASSES, ES_CONSISTENCY, rateMethod } from './pressure.js';
import { defaultTrench, normalizeTrench, validateTrench } from './trench.js';
import { TIES, tieAllowed, BEAMS, SHEETS, ANCHOR_BASES, BRACE_FRAMES, PANELS, WALER_FAMILIES, walerNames, walerSection, familyOfName, legacyWaler, refLever, panelStack, panelStacks, usesPanel, frameReach, MAKER_WALERS, isDokaWaler, dokaWalerRows, walerCross, walerByElement, lenText } from './catalog.js';

export const FILE_KIND = 'schaler';
// 2: seit 26.12.2026 Vorgabe γ_A 1.30 / 1.05 und γ_G 0.95 beim Auftrieb (vorher 1.0 / 1.0, siehe migrateModel)
export const FILE_VERSION = 2;

// Auftrieb: Wichte und Vorgabe von γ_A je Medium. Lastbeiwerte für das Aufschwimmen (UPL) nach DIN 1054:2010-12,
// Tab. A 2.1, Bauzustand BS-T: γ_Q,dst = 1.30 (veränderlich), γ_G,dst = 1.05 (ständig), γ_G,stb = 0.95. Frischbeton ist
// im Bauzustand eine veränderliche Einwirkung (EN 1991-1-6; SCI Advisory Desk AD 346, NSC June 2010:
// https://www.steelconstruction.info/images/8/88/AD-346.pdf), sein Auftrieb zählt darum mit 1.30; Wasser mit bekanntem
// Spiegel ist ständig, 1.05. Das Eigengewicht hält das Teil (günstig): 0.95. Freie Quelle der Tabelle: M. Ziegler,
// Geotechnische Nachweise nach EC 7 und DIN 1054, Leseprobe Wiley-VCH, Tab. 1-5:
// https://application.wiley-vch.de/books/sample/343302975X_c01.pdf. Entscheid des Nutzers in der Opus-Prüfung 26.12.
// (A1); vorher stand 1.0 / 1.0 im Feld, das zeigte bei F_A ≤ G < 1.105 · F_A „✓ hält“, obwohl das Teil aufschwimmt.
export const MEDIA = { concrete: 25, water: 10 };
export const GAMMA_A_OF = { concrete: 1.3, water: 1.05 };
export const GAMMA_G_STB = 0.95;
// Plausibilität der Teile (Opus-Prüfung 26.12.): kein Teil ist im Mittel schwerer als Vollstahl (Wichte 78.5 kN/m³,
// EN 1991-1-1, Tab. A.4) – sonst sind kg und kN vertauscht (A2); D, b, h über 5 m: wohl mm statt m getippt (C9)
export const STEEL_GAMMA = 78.5;
export const PART_DIM_MAX = 5;

export function defaultModel() {
  return {
    title: '',
    name: '',
    mode: 'pressure',
    pressure: {
      method: 'din',
      H: 3.0,
      top: null, // Schalungshöhe, leer = Betonierhöhe
      gamma: 25,
      plan: { kind: 'wall', L: 10, d: 0.25, a: 0.4, b: 0.4 },
      rate: { mode: 'output', v: 2.0, Q: 10, bucketVolume: 1.0, bucketMinutes: 10 },
      din: { cls: 'F3', tE: 5, useTemp: false, tPlace: 15, tRef: 15 },
      es: { consistency: 'plastic', temp: 15 },
      liquid: { gamma: 10, level: 3.0 },
    },
    system: {
      kind: 'double',
      // Schalungsart: 'girder' = Trägerschalung (Schalhaut, Träger, Gurte), 'panel' = Rahmenschalung des Herstellers
      // (Ankerlagen aus dem Element, Aufbau stack = 'auto' oder z. B. '2.70+1.35')
      form: 'girder',
      panel: { type: 'doka-framax', stack: 'auto' },
      gurtMode: 'manual', // 'manual': Höhen eingeben, 'auto': n Gurte, unterster u über UK, oberster o unter OK
      auto: { n: 3, bottom: 0.3, top: 0.4 },
      gurts: [0.4, 1.6, 2.7],
      tie: { type: 'dw15', F: 90, spacingMode: 'calc', spacing: 1.0 },
      back: { base: 'ig15' }, // einhäuptig rückverankert: Dübel im Fels oder Bestand (Katalog)
      // Stützbock: frame = Katalog oder 'custom' (h_d, b eingeben); anchor = Katalog (count Stück je Bock) oder 'custom' (anchorF)
      brace: { frame: 'custom', hd: 2.4, b: 1.6, anchor: 'cast15', count: 2, anchorF: 180, anchorAngle: 45, spacingMode: 'calc', spacing: 1.0 },
    },
    // Schalungsteile unter der Skizze: immer nachgewiesen. sheet.type = Katalog (Werte daraus) oder 'custom'
    members: {
      gammaF: 1.5,
      sheet: { type: 'muster21', t: 21, fm: 18.47, fv: 5.12, E: 6610 },
      beam: { type: 'h20', spacing: 0.4, b: 100, h: 120, fm: 12.9, fv: 2.15, E: 11000, MRd: 7.5, VRd: 16.5, EI: 450 },
      // Gurt: Walzprofil (family, profile, count) oder Riegel eines Herstellers (profile = Name in MAKER_WALERS).
      // mode 'span': zwischen den Ankern als Einfeldträger; 'element': je Element ein Riegel der Länge length mit
      // ties Ankern und Kragarm edge (Doka: Zeile layout der Tabelle, immer je Element)
      waler: { family: 'UPN', profile: 'UPN 120', count: 2, fyk: 235, gammaM: 1.1, mode: 'span', length: 2.0, ties: 2, edge: 0.4, layout: '400-1200-400' },
      wLimit: 4,
    },
    buoyancy: {
      medium: 'concrete',
      gamma: 25,
      gammaA: GAMMA_A_OF.concrete, // Frischbeton: veränderliche Einwirkung, DIN 1054 UPL BS-T (siehe GAMMA_A_OF)
      gammaG: GAMMA_G_STB,
      items: [{ kind: 'pipe', name: '', n: 1, l: 1.0, D: 0.16, b: 0.3, h: 0.3, V: 0.1, g: 3.0, gUnit: 'kg' }],
      holder: { on: false, F: 1.0 },
    },
    trench: defaultTrench(),
  };
}

// Dübel für die Rückverankerung in Fels oder Bestand (Auswahl in inputs.js; ohne die Anker der Bodenplatte aus den
// Stützbock-Tabellen)
export const BACK_BASES = ['fels15', 'fels20', 'ig15', 'ed15', 'ba15', 'ba15gfk'];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// Wert einer Auswahlliste, den die Liste nicht kennt (alte, kaputte oder veränderte Datei, Link): Vorgabe. Sonst zeigte
// die Liste ihren ersten Eintrag, gerechnet würde aber mit dem anderen Wert.
const oneOf = (obj, key, list, fallback = list[0]) => { if (!list.includes(obj[key])) obj[key] = fallback; };

// Werte aus src in eine Kopie von base übernehmen (nur bekannte Schlüssel, Typ wie in base; Listen ganz)
export function merge(base, src) {
  if (!isObj(src)) return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const key of Object.keys(base)) {
    if (!(key in src)) continue;
    const b = base[key];
    const s = src[key];
    if (isObj(b)) out[key] = merge(b, s);
    else if (Array.isArray(b)) out[key] = Array.isArray(s) ? JSON.parse(JSON.stringify(s)) : b;
    else if (b === null || typeof b === typeof s) out[key] = s;
    // Zahl mit null in der Datei (leeres oder ungültiges Feld; JSON kennt kein NaN – z. B. f_v der Schalhaut „eigene
    // Werte“ nach einer Platte ohne Schubwert): bleibt leer (NaN, wie ein leer getipptes Pflichtfeld) und wird am Feld
    // gemeldet, statt still zur Vorgabe zu werden (Rechenrunde 24.12., L-6: vorher stand nach Link, Datei und ↶
    // f_v = 5.12 N/mm² da, Meldung weg, ✓). Felder, die leer sein dürfen (Vorgabe null), behalten null.
    else if (typeof b === 'number' && s === null) out[key] = NaN;
  }
  return out;
}

export const cloneModel = (m) => JSON.parse(JSON.stringify(m));

// Buoyancy-Teil mit Vorgaben je Teil
export function normalizeModel(src) {
  const m = merge(defaultModel(), src || {});
  const itemBase = defaultModel().buoyancy.items[0];
  // je Teil eine eigene Kopie der Vorgaben (merge gibt bei einem Teil, das kein Objekt ist, die Vorgabe selbst zurück)
  m.buoyancy.items = (Array.isArray(m.buoyancy.items) ? m.buoyancy.items : []).map((it) => {
    const item = merge({ ...itemBase }, it);
    oneOf(item, 'kind', ['pipe', 'rect', 'volume']);
    oneOf(item, 'gUnit', ['kg', 'kN']);
    return item;
  });
  oneOf(m.buoyancy, 'medium', ['concrete', 'water', 'custom'], 'custom'); // „eigene Wichte“: die geladene Wichte bleibt
  // Medium ohne Wichte (Teilangabe): die Wichte des Mediums; Wasser mit γ = 25 aus Datei oder Link: „eigene Wichte“ (C11)
  if (src && isObj(src.buoyancy) && src.buoyancy.gamma === undefined && MEDIA[m.buoyancy.medium] !== undefined) m.buoyancy.gamma = MEDIA[m.buoyancy.medium];
  mediumOfGamma(m.buoyancy);
  oneOf(m.pressure.plan, 'kind', ['wall', 'column']);
  oneOf(m.pressure.rate, 'mode', ['output', 'direct', 'bucket']);
  oneOf(m.system.tie, 'spacingMode', ['calc', 'given']);
  oneOf(m.system.brace, 'spacingMode', ['calc', 'given']);
  m.system.gurts = (m.system.gurts || []).filter((v) => typeof v === 'number');
  if (!['din', 'es', 'hydro', 'liquid'].includes(m.pressure.method)) m.pressure.method = 'din';
  if (!DIN_CLASSES[m.pressure.din.cls]) m.pressure.din.cls = 'F3';
  if (!ES_CONSISTENCY[m.pressure.es.consistency]) m.pressure.es.consistency = 'plastic';
  if (!TIES[m.system.tie.type] && m.system.tie.type !== 'custom') m.system.tie.type = 'dw15';
  // Stützbock aus alten Dateien: eingegebene Tragkraft behalten
  const srcBrace = src && src.system && src.system.brace;
  if (srcBrace && srcBrace.anchorF !== undefined && srcBrace.anchor === undefined) m.system.brace.anchor = 'custom';
  // Schalhaut aus alten Dateien (ohne Typ): andere Werte als die Platte der Musterlösung bleiben als eigene Werte
  const srcSheet = src && src.members && src.members.sheet;
  if (srcSheet && srcSheet.type === undefined) {
    const ref = SHEETS.muster21;
    if (['t', 'fm', 'fv', 'E'].some((k) => srcSheet[k] !== undefined && srcSheet[k] !== ref[k])) m.members.sheet.type = 'custom';
  }
  syncCatalog(m);
  if (!['pressure', 'buoyancy', 'trench'].includes(m.mode)) m.mode = 'pressure';
  normalizeTrench(m.trench);
  if (typeof m.pressure.top !== 'number' || !Number.isFinite(m.pressure.top)) m.pressure.top = null;
  if (!['manual', 'auto'].includes(m.system.gurtMode)) m.system.gurtMode = 'manual';
  // senkrechte Verankerung gibt es nicht mehr (14.12.2026): alte Dateien und Links laden schräg
  delete m.system.brace.anchorMode;
  if (!['double', 'single', 'back'].includes(m.system.kind)) m.system.kind = 'double';
  if (!['girder', 'panel'].includes(m.system.form)) m.system.form = 'girder';
  return m;
}

// Katalogauswahl stimmig halten (beim Laden und nach jeder Auswahl): unbekannte Schlüssel auf Vorgaben, Gurtprofil
// passend zur Reihe (alte Dateien: „U120“ → „UPN 120“). changed: Pfad der eben geänderten Auswahl – bei der
// Rückverankerung folgt dann Stab oder Dübel, damit das Gewinde passt.
export function syncCatalog(m, changed = '') {
  const w = m.members.waler;
  w.profile = legacyWaler(w.profile);
  const mk = MAKER_WALERS[w.profile];
  if (mk) {
    // Riegel eines Herstellers: PERI immer 2 × U, Doka nach Tabelle; eben gewählt: je Element (kurze Riegel)
    w.family = mk.maker;
    if (mk.count) w.count = mk.count;
    if (changed === 'members.waler.profile') w.mode = 'element';
  } else {
    // Profil aus der Liste gewählt (alle Reihen in einer Liste): die Reihe folgt dem Profil
    if (changed === 'members.waler.profile' && familyOfName(w.profile) && walerSection(w.profile)) w.family = familyOfName(w.profile);
    if (!WALER_FAMILIES.includes(w.family)) w.family = familyOfName(w.profile) || 'UPN';
    if (familyOfName(w.profile) !== w.family || !walerSection(w.profile)) {
      const names = walerNames(w.family);
      w.profile = names.includes(`${w.family} 120`) ? `${w.family} 120` : names[Math.floor(names.length / 3)];
    }
  }
  if (!['span', 'element'].includes(w.mode)) w.mode = 'span';
  // Auswahllisten liefern Text: Zahlen daraus
  for (const k of ['length', 'ties', 'edge']) if (typeof w[k] === 'string' && w[k].trim() !== '' && Number.isFinite(Number(w[k]))) w[k] = Number(w[k]);
  if (isDokaWaler(w.profile)) {
    // Doka: Länge und Ankeraufteilung aus der Tabelle (sonst 2.00 m bzw. die erste Zeile)
    const rows = dokaWalerRows(w.profile);
    const lens = [...new Set(rows.map((r) => r.len))];
    if (!lens.some((x) => Math.abs(x - w.length) < 1e-9)) w.length = lens.includes(2) ? 2 : lens[0];
    const mine = rows.filter((r) => Math.abs(r.len - w.length) < 1e-9);
    if (!mine.some((r) => r.layout === w.layout)) w.layout = mine[0].layout;
  } else if (mk && mk.lengths && Number.isFinite(w.length) && !mk.lengths.some((x) => Math.abs(x - w.length) < 1e-9)) {
    // PERI mit Standardlängen: nächste Länge der Liste
    w.length = mk.lengths.reduce((a, b) => (Math.abs(b - w.length) < Math.abs(a - w.length) ? b : a));
  }
  if (!BEAMS[m.members.beam.type] && !['timber', 'custom'].includes(m.members.beam.type)) m.members.beam.type = 'h20';
  // Schalhaut aus dem Katalog: Werte übernehmen (bei „eigene Werte“ stehen sie dann als Startwerte da)
  const sh = m.members.sheet;
  if (!SHEETS[sh.type] && sh.type !== 'custom') sh.type = 'muster21';
  if (SHEETS[sh.type]) for (const k of ['t', 'fm', 'fv', 'E']) sh[k] = SHEETS[sh.type][k];
  if (!BACK_BASES.includes(m.system.back.base)) m.system.back.base = 'ig15';
  const br = m.system.brace;
  if (!ANCHOR_BASES[br.anchor] && br.anchor !== 'custom') br.anchor = 'cast15';
  if (!BRACE_FRAMES[br.frame] && br.frame !== 'custom') br.frame = 'custom';
  // Bock aus dem Katalog gewählt: Anker wie beim Hersteller (2 Stück unter 45°), Hebelarm b aus der Tabelle
  const frame = BRACE_FRAMES[br.frame];
  // Verankerung wie in der Unterlage: Neigung fest (Doka, PERI, MEVA 45°) oder im Bereich angles (Hünnebeck 35° bis
  // 55°), Prüfung 14.12.2026, catalog.js
  if (frame) {
    if (!frame.angles || changed === 'system.brace.frame' || !Number.isFinite(br.anchorAngle)) br.anchorAngle = frame.angle;
  }
  if (frame && changed === 'system.brace.frame') {
    br.count = frame.count;
    const lever = refLever(frame.ref);
    if (lever) br.b = Math.round(lever * 100) / 100;
    // ohne Belastungstabelle (PERI): Abstand vom Austritt des Ankers bis zur Abstützung hinten aus der Zeichnung
    else if (frame.shape) br.b = Math.round(frame.shape.rear * 100) / 100;
    if (frame.shape) br.hd = frame.shape.hd;
  }
  // Rahmenschalung: unbekanntes System → erstes im Katalog; System gewählt → Ankerstab aus der Unterlage (der
  // waagrechte Abstand folgt aus der Elementbreite, die App prüft die Ankerkraft)
  const pn = m.system.panel;
  if (!PANELS[pn.type]) pn.type = Object.keys(PANELS)[0] || pn.type;
  const pdata = PANELS[pn.type];
  if (pdata && pn.stack !== 'auto' && !panelStacks(pdata).some((x) => x.id === pn.stack)) {
    // Kennung mit zwei Stellen aus älteren Dateien („2.65+1.32“) → heutige („2.65+1.325“)
    const legacy = panelStacks(pdata).find((x) => x.old === pn.stack);
    pn.stack = legacy ? legacy.id : 'auto';
  }
  if (pdata && ['system.panel.type', 'system.form'].includes(changed) && m.system.form === 'panel' && m.system.kind !== 'back' && TIES[pdata.tie]) m.system.tie.type = pdata.tie;
  // einseitiger Anker ohne sein System (andere Schalung, rückverankert, Stütze): Anker der Unterlage bzw. DYWIDAG 15
  if (TIES[m.system.tie.type] && !tieAllowed(m.system.tie.type, m)) m.system.tie.type = pdata && tieAllowed(pdata.tie, m) ? pdata.tie : 'dw15';
  const base = ANCHOR_BASES[m.system.back.base];
  const bar = TIES[m.system.tie.type];
  if (m.system.kind === 'back' && base && bar && base.d !== bar.d) {
    // Stab gewählt oder auf „rückverankert“ gewechselt: der Dübel folgt dem Stab (der Stab der Wand bleibt); sonst
    // (Dübel gewählt, Datei geladen) folgt der Stab dem Dübel
    const fit = ['system.tie.type', 'system.kind'].includes(changed) ? Object.keys(ANCHOR_BASES).find((id) => ANCHOR_BASES[id].d === bar.d && ANCHOR_BASES[id].kind !== 'cast') : null;
    if (fit) m.system.back.base = fit;
    else {
      const fit = Object.keys(TIES).find((id) => TIES[id].d === base.d);
      if (fit) m.system.tie.type = fit;
    }
  }
  return m;
}

// RB4: ungültig Getipptes (raw: Pfad → Text, wie state.raw in app.js) übersteht Speichern im Browser, ↶, Datei und
// Link. Im JSON steht dort null (NaN), und normalizeModel setzte still die Vorgabe ein (γ 20 statt der gemeinten 24).
// Hier wieder NaN – die App meldet das Feld wie vor dem Speichern; eine ungültige Lage bzw. ein ungültiger Gurt bleibt
// in der Liste stehen statt wegzufallen. Gibt { model, raw } zurück; raw nur mit den Pfaden, die noch zutreffen.
export function restoreRaw(src, raw) {
  const model = normalizeModel(src);
  const keep = {};
  if (!isObj(raw) || !isObj(src)) return { model, raw: keep };
  for (const [path, text] of Object.entries(raw)) {
    if (typeof text !== 'string') continue;
    const keys = path.split('.');
    const last = keys[keys.length - 1];
    if (/^\d+$/.test(last)) {
      const listPath = keys.slice(0, -1).join('.');
      const list = getPath(src, listPath);
      if (!Array.isArray(list) || list[Number(last)] !== null || !list.every((v) => typeof v === 'number' || v === null)) continue;
      if (!Array.isArray(getPath(model, listPath))) continue;
      setPath(model, listPath, list.map((v) => (v === null ? NaN : v)));
    } else {
      // Felder, die leer bleiben dürfen (H_S, l_K: null = automatisch), nur mit Text – leer bleibt leer (Ä-2)
      const now = getPath(model, path);
      if (getPath(src, path) !== null || !(typeof now === 'number' || (now === null && text.trim() !== ''))) continue;
      setPath(model, path, NaN);
    }
    keep[path] = text;
  }
  return { model, raw: keep };
}

const withRaw = (raw) => (isObj(raw) && Object.keys(raw).length ? { raw } : {});

export function toFile(model, raw) {
  return JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, model, ...withRaw(raw) }, null, 2);
}

// Stand vor FILE_VERSION 2 (Datei, Link, Browser-Speicher): Beim Auftrieb waren γ_A = γ_G = 1.0 die Vorgabe der App,
// gespeichert auch, wer den Auftrieb nie öffnete. Genau dieses Paar gilt als alte Vorgabe und wird zur neuen (γ_A nach
// dem Medium, γ_G 0.95, Entscheid des Nutzers 26.12.2026) – sonst rechneten alle, die schon gespeichert hatten, weiter
// auf der unsicheren Seite (Änderungsprüfung 26.12.). Ein anderer Wert bleibt.
export function migrateModel(src, version) {
  if (!isObj(src) || Number(version) >= 2 || !isObj(src.buoyancy)) return src;
  const b = src.buoyancy;
  if (b.gammaA !== 1 || b.gammaG !== 1) return src;
  const medium = GAMMA_A_OF[b.medium] !== undefined ? b.medium : 'concrete';
  return { ...src, buoyancy: { ...b, gammaA: GAMMA_A_OF[medium], gammaG: GAMMA_G_STB } };
}

// Datei lesen: { model, raw } (raw siehe restoreRaw)
export function readFile(text) {
  const data = JSON.parse(text);
  if (!data || data.kind !== FILE_KIND || !data.model) throw new Error(L('Keine Schaler-Datei', 'Not a Schaler file'));
  return restoreRaw(migrateModel(data.model, data.version), data.raw);
}

export function fromFile(text) {
  return readFile(text).model;
}

// Link mit der ganzen Eingabe (wie StatiCulator): #m= und dieselben Daten wie die Datei, als UTF-8 in Base64url
export function toLink(model, raw) {
  const bytes = new TextEncoder().encode(JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, model, ...withRaw(raw) }));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function readLink(text) {
  const b64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return readFile(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

export function fromLink(text) {
  return readLink(text).model;
}

// Grenzen der Wichte [kN/m³]: Die Obergrenze fängt kg/m³ statt kN/m³ ab (Schwerbeton bleibt darunter), die
// Untergrenze t/m³ bzw. g/cm³ (2.4 statt 24 gab ohne Meldung den zehnfach kleineren Druck bzw. Auftrieb, Prüfrunde
// 14.12., R-A1/R-B2). Kein Frischbeton (auch Leichtbeton ab rund 8), keine Flüssigkeit und kein Boden liegt unter 5.
export const GAMMA_MIN = 5;
export const GAMMA_MAX = 60;
// Plausibilitätsgrenzen ohne Normwert (Prüfrunde 14.12., R-A3/R-B6): eine Null zu viel rechnete still weiter
export const FYK_MAX = 700; // N/mm², Baustahl bis S690
export const WLIMIT_MAX = 30; // mm, zulässiges Stichmass
export const TEMP_RANGE = [0, 40]; // °C, Bezugstemperatur
// Frischbeton beim Einbau mindestens +5 °C (DIN 1045-3, Zement-Merkblatt B 21, Tafel 1): darunter ist der Einbau nicht
// zulässig, und K nach Ertingshausen/Specht wüchse zur Kälte stark (Randwert 5 °C läge unsicher; RA2, Prüfrunde 22.12.)
export const PLACE_TEMP_RANGE = [5, 40];
export const BRACE_B_MAX = 10; // m, Hebelarm des eigenen Stützbocks
const gammaText = (what, example) => [`${what[0]} in kN/m³ von ${GAMMA_MIN} bis ${GAMMA_MAX} eingeben (${example[0]}; Dichte in t/m³ mal 10, z. B. 2.4 t/m³ ≈ 24 kN/m³)`, `Enter ${what[1]} in kN/m³ from ${GAMMA_MIN} to ${GAMMA_MAX} (${example[1]}; density in t/m³ times 10, e.g. 2.4 t/m³ ≈ 24 kN/m³)`];
const gammaOk = (g) => Number.isFinite(g) && g >= GAMMA_MIN && g <= GAMMA_MAX;
// Namen der Werte in den Meldungen „… > 0 eingeben“ (Schalhaut, Kantholz, eigener Träger)
// Obergrenzen eigener Bauteilwerte (RA10, Prüfrunde 22.12.): Eine Null zu viel (f_m 130 statt 13) machte aus ✕ ein ✓.
// Grösste Werte in den Unterlagen: Schalungsplatten f_m 46.4, E 11 400 N/mm², bis 50 mm dick (UPM-Leistungserklärung
// 01/2026); Vollholz/BSH f_m,d unter 30; Schalungsträger M_Rd bis rund 30 kNm. Die Grenzen fangen nur Tippfehler.
export const MEMBER_MAX = {
  sheet: { t: 60, fm: 60, fv: 12, E: 20000 },
  timber: { b: 500, h: 500, fm: 40, fv: 6, E: 20000 },
  custom: { MRd: 500, VRd: 1000, EI: 100000 },
};
const VALUE_UNITS = { t: 'mm', b: 'mm', h: 'mm', fm: 'N/mm²', fv: 'N/mm²', E: 'N/mm²', MRd: 'kNm', VRd: 'kN', EI: 'kNm²' };
const memberNeed = (need, value, path, key, max) => need(Number.isFinite(value) && value > 0 && value <= max + 1e-9, path, `${VALUE_NAMES[key][0]} > 0 und höchstens ${max} ${VALUE_UNITS[key]} eingeben`, `Enter ${VALUE_NAMES[key][1]} > 0 and at most ${max} ${VALUE_UNITS[key]}`);
const VALUE_NAMES = {
  t: ['Dicke t', 'a thickness t'], fm: ['Biegefestigkeit f_m', 'a bending strength f_m'], fv: ['Schubfestigkeit f_v', 'a shear strength f_v'], E: ['E-Modul E', 'a modulus E'],
  b: ['Breite b', 'a width b'], h: ['Höhe h', 'a depth h'], MRd: ['M_Rd', 'M_Rd'], VRd: ['V_Rd', 'V_Rd'], EI: ['Biegesteifigkeit EI', 'a bending stiffness EI'],
};

// Prüfen: Liste von { path, text }. Leer = rechenbar.
// Grenzen der Eingabe (Prüfrunde 11.12.): Wand höchstens 500 m lang, Stütze und Wanddicke höchstens 20 m, Höhe
// höchstens 30 m; vorgegebene Abstände (Anker, Bock, Träger) mindestens 5 cm wie die berechneten
export const WALL_MAX = 500;
export const COLUMN_MAX = 20;
export const H_MAX = 30;
// kN: eigene Ankertragkraft; grösster Katalog-Anker 250 kN, darüber nur Tippfehler (Abnahme 15.12., RA-1)
export const TIE_F_MAX = 1000;
export const H_MIN = 0.1; // m: darunter bricht die Rechnung ab (Lagerkräfte ≈ 0)
export const MIN_GIVEN = 0.05;

// Schalungshöhe H_S aus der Eingabe, nur wenn das Feld sichtbar ist (Frischbeton mit Trägerschalung); sonst null
export const topInput = (m) => (m.pressure.method !== 'liquid' && !usesPanel(m) && m.pressure.top !== null ? m.pressure.top : null);

export function validate(model) {
  const issues = [];
  const need = (ok, path, de, en) => { if (!ok) issues.push({ path, text: L(de, en) }); };
  const pos = (v) => Number.isFinite(v) && v > 0;
  if (model.mode === 'trench') {
    validateTrench(model.trench, need);
    return issues;
  }
  if (model.mode === 'buoyancy') {
    const b = model.buoyancy;
    // Obergrenze wie beim Schalungsdruck: fängt kg/m³ statt kN/m³ ab (2400 statt 24 gab den 100-fachen Auftrieb)
    need(gammaOk(b.gamma), 'buoyancy.gamma', ...gammaText(['Wichte des Mediums', 'a unit weight of the medium'], ['Frischbeton 25, Wasser 10', 'fresh concrete 25, water 10']));
    // Der Auftrieb wirkt ungünstig, das Eigengewicht hält das Teil (günstig): γ_A unter 1 oder γ_G über 1 lag auf der
    // unsicheren Seite und zeigte trotzdem „✓ hält“ (RA5, Prüfrunde 22.12.). Aufschwimmen nach DIN 1054: 1.05 / 0.95.
    // Vorgaben im Text wie GAMMA_A_OF und GAMMA_G_STB (Opus-Prüfung 26.12., A1): Frischbeton ist im Bauzustand eine
    // veränderliche Einwirkung (EN 1991-1-6, SCI AD 346), nach DIN 1054 Tab. A 2.1 (UPL, BS-T) also 1.30
    need(Number.isFinite(b.gammaA) && b.gammaA >= 1 - 1e-9 && b.gammaA <= 2 + 1e-9, 'buoyancy.gammaA', 'Lastbeiwert Auftrieb γ_A von 1 bis 2 eingeben (der Auftrieb wirkt ungünstig; Aufschwimmen nach DIN 1054, Bauzustand: 1.30 im Frischbeton, der dann eine veränderliche Einwirkung ist, 1.05 im Wasser)', 'Enter a load factor for uplift γ_A from 1 to 2 (uplift acts unfavourably; uplift to DIN 1054, construction stage: 1.30 in fresh concrete, which is then a variable action, 1.05 in water)');
    need(Number.isFinite(b.gammaG) && b.gammaG >= 0 && b.gammaG <= 1 + 1e-9, 'buoyancy.gammaG', 'Lastbeiwert Eigengewicht γ_G von 0 bis 1 eingeben (das Eigengewicht hält das Teil, wirkt also günstig; Aufschwimmen nach DIN 1054: 0.95)', 'Enter a load factor for self-weight γ_G from 0 to 1 (the self-weight holds the part down, so it acts favourably; uplift to DIN 1054: 0.95)');
    need(b.items.length > 0, 'buoyancy.items', 'Mindestens ein Teil eingeben', 'Enter at least one part');
    b.items.forEach((it, i) => {
      const p = `buoyancy.items.${i}`;
      need(['pipe', 'rect', 'volume'].includes(it.kind), `${p}.kind`, 'Art des Teils wählen (Rohr, Rechteck, Volumen)', 'Choose the kind of part (pipe, rectangle, volume)');
      need(['kg', 'kN'].includes(it.gUnit), `${p}.gUnit`, 'Einheit des Eigengewichts wählen (kg oder kN)', 'Choose the unit of the self-weight (kg or kN)');
      need(Number.isInteger(it.n) && it.n >= 1, `${p}.n`, 'Anzahl: ganze Zahl ≥ 1', 'Count: whole number ≥ 1');
      if (it.kind === 'pipe') need(pos(it.D), `${p}.D`, 'Durchmesser > 0 eingeben', 'Enter a diameter > 0');
      if (it.kind === 'rect') { need(pos(it.b), `${p}.b`, 'Breite > 0 eingeben', 'Enter a width > 0'); need(pos(it.h), `${p}.h`, 'Höhe > 0 eingeben', 'Enter a height > 0'); }
      if (it.kind === 'volume') need(pos(it.V), `${p}.V`, 'Volumen > 0 eingeben', 'Enter a volume > 0');
      if (it.kind !== 'volume') need(pos(it.l), `${p}.l`, 'Länge > 0 eingeben', 'Enter a length > 0');
      need(Number.isFinite(it.g) && it.g >= 0, `${p}.g`, 'Eigengewicht ≥ 0 eingeben', 'Enter a self-weight ≥ 0');
      // Im Mittel schwerer als Vollstahl (Opus-Prüfung 26.12., A2): Einheit kg/kN vertauscht. 1.8 kN/m statt 1.8 kg/m
      // auf einem Rohr D 125 mm gab 146.7 kN/m³ und „✓ Eigengewicht hält“, richtig schwimmt das Rohr auf.
      const cross = it.kind === 'pipe' ? (Math.PI * it.D * it.D) / 4 : it.kind === 'rect' ? it.b * it.h : it.kind === 'volume' ? it.V : NaN;
      const limit = STEEL_GAMMA * cross; // kN/m bzw. kN je Stück
      if (pos(cross) && Number.isFinite(it.g) && it.g >= 0 && ['kg', 'kN'].includes(it.gUnit)) {
        const kg = it.gUnit === 'kg';
        const unit = it.kind === 'volume' ? it.gUnit : `${it.gUnit}/m`;
        const mean = weightKn(it) / cross;
        const most = kg ? (limit * 1000) / G_ACC : limit;
        const num = (v) => { for (let k = 1; k < 6; k++) if (Math.abs(Number(fixed(v, k)) - v) <= 1e-3 * Math.abs(v)) return fixed(v, k); return fixed(v, 6); };
        need(weightKn(it) <= limit * (1 + 1e-9), `${p}.g`,
          `Teil schwerer als Vollstahl – Einheit kg/kN prüfen: g = ${num(it.g)} ${unit} gäbe im Mittel ${fixed(mean, 1)} kN/m³, Vollstahl hat ${STEEL_GAMMA} kN/m³ (höchstens ${num(most)} ${unit})`,
          `Part heavier than solid steel – check the unit kg/kN: g = ${num(it.g)} ${unit} would give a mean of ${fixed(mean, 1)} kN/m³, solid steel has ${STEEL_GAMMA} kN/m³ (at most ${num(most)} ${unit})`);
      }
    });
    if (b.holder.on) need(pos(b.holder.F), 'buoyancy.holder.F', 'Zulässige Last je Halterung > 0 eingeben (Gebrauchslast laut Hersteller, nicht Bruchlast)', 'Enter a permissible load per hold-down > 0 (working load from the manufacturer, not breaking load)');
    return issues;
  }
  const p = model.pressure;
  // Flüssigkeit: kein Beton – Feld H heisst dort „Schalungshöhe“, L „Länge der Wand“ (TA1, TB14)
  const liquid = p.method === 'liquid';
  const hDe = liquid ? 'Schalungshöhe' : 'Betonierhöhe';
  const hEn = liquid ? 'formwork height' : 'pour height';
  need(Number.isFinite(p.H) && p.H >= H_MIN - 1e-9 && p.H <= H_MAX, 'pressure.H', p.method === 'liquid' ? `Schalungshöhe H von ${H_MIN} bis ${H_MAX} m eingeben` : `Betonierhöhe H von ${H_MIN} bis ${H_MAX} m eingeben`, p.method === 'liquid' ? `Enter a formwork height H from ${H_MIN} to ${H_MAX} m` : `Enter a pour height H from ${H_MIN} to ${H_MAX} m`);
  // Schalungshöhe H_S nur, wo das Feld sichtbar ist (nicht bei Flüssigkeit, dort ist H die Schalungshöhe, und nicht
  // bei Rahmenschalung, dort bestimmen die Elemente die Höhe); ein verdeckter alter Wert zählt nicht (Prüfrunde 11.12.)
  const topShown = topInput(model);
  const top = topShown === null ? p.H : topShown;
  // Vergleiche mit H bzw. der Schalungshöhe nur, wenn diese gültig sind: sonst meldet nur das ungültige Feld, nicht
  // ein gültiges als Folgefehler (Abnahme 15.12., TA-2, TB-3, TB-4)
  const hOk = Number.isFinite(p.H) && p.H >= H_MIN - 1e-9 && p.H <= H_MAX;
  const topOk = topShown === null ? hOk : Number.isFinite(top) && top > 0 && top <= H_MAX && (!hOk || top >= p.H - 1e-9);
  const ym = (y) => y.toFixed(2).replace('-', '−');
  if (topShown !== null) need(Number.isFinite(p.top) && p.top > 0 && (!hOk || p.top >= p.H - 1e-9) && p.top <= H_MAX, 'pressure.top', `Schalungshöhe H_S mindestens so gross wie die Betonierhöhe H und höchstens ${H_MAX} m eingeben`, `Enter a formwork height H_S of at least the pour height H and at most ${H_MAX} m`);
  if (p.method === 'liquid') {
    need(gammaOk(p.liquid.gamma), 'pressure.liquid.gamma', ...gammaText(['Wichte', 'a unit weight'], ['Wasser 10', 'water 10']));
    // Untergrenze wie bei H (H_MIN): bei h_F ≈ 0 sind alle Lagerkräfte ≈ 0, der berechnete Ankerabstand wird ∞ und
    // die Rechnung brach ab (Rechenrunde 24.12., L-4: h_F = 0.00001 m → RangeError in spreadPoints)
    need(Number.isFinite(p.liquid.level) && p.liquid.level >= H_MIN - 1e-9 && (!hOk || p.liquid.level <= p.H + 1e-9), 'pressure.liquid.level', `Füllhöhe h_F von ${H_MIN} m bis zur Schalungshöhe H eingeben`, `Enter a fill height h_F from ${H_MIN} m up to the formwork height H`);
  } else {
    need(gammaOk(p.gamma), 'pressure.gamma', ...gammaText(['Wichte', 'a unit weight'], ['Normalbeton 25', 'normal concrete 25']));
  }
  if (rateMethod(p.method)) {
    const r = p.rate;
    if (r.mode === 'direct') need(pos(r.v), 'pressure.rate.v', 'Steiggeschwindigkeit > 0 eingeben', 'Enter a rate of rise > 0');
    else {
      if (r.mode === 'output') need(pos(r.Q), 'pressure.rate.Q', 'Betonierleistung > 0 eingeben', 'Enter a placing rate > 0');
      else { need(pos(r.bucketVolume), 'pressure.rate.bucketVolume', 'Kübelinhalt > 0 eingeben', 'Enter a bucket volume > 0'); need(pos(r.bucketMinutes), 'pressure.rate.bucketMinutes', 'Zeit zwischen zwei Kübeln t_K > 0 eingeben', 'Enter a time between two buckets t_K > 0'); }
    }
  }
  if (p.method === 'din') {
    need(pos(p.din.tE), 'pressure.din.tE', 'Erstarrungsende t_E > 0 h eingeben', 'Enter a final setting time t_E > 0 h');
    if (p.din.useTemp) {
      need(Number.isFinite(p.din.tPlace) && p.din.tPlace >= PLACE_TEMP_RANGE[0] && p.din.tPlace <= PLACE_TEMP_RANGE[1], 'pressure.din.tPlace', `Frischbetontemperatur beim Einbau von ${PLACE_TEMP_RANGE[0]} bis ${PLACE_TEMP_RANGE[1]} °C eingeben (beim Einbau mindestens +5 °C nach DIN 1045-3)`, `Enter a concrete temperature at placing from ${PLACE_TEMP_RANGE[0]} to ${PLACE_TEMP_RANGE[1]} °C (at least +5 °C at placing to DIN 1045-3)`);
      need(Number.isFinite(p.din.tRef) && p.din.tRef >= TEMP_RANGE[0] && p.din.tRef <= TEMP_RANGE[1], 'pressure.din.tRef', `Referenztemperatur von ${TEMP_RANGE[0]} bis ${TEMP_RANGE[1]} °C eingeben`, `Enter a reference temperature from ${TEMP_RANGE[0]} to ${TEMP_RANGE[1]} °C`);
    }
  }
  if (p.method === 'es') need(Number.isFinite(p.es.temp) && p.es.temp >= PLACE_TEMP_RANGE[0] && p.es.temp <= PLACE_TEMP_RANGE[1], 'pressure.es.temp', `Betontemperatur von ${PLACE_TEMP_RANGE[0]} bis ${PLACE_TEMP_RANGE[1]} °C eingeben (beim Einbau mindestens +5 °C nach DIN 1045-3)`, `Enter a concrete temperature from ${PLACE_TEMP_RANGE[0]} to ${PLACE_TEMP_RANGE[1]} °C (at least +5 °C at placing to DIN 1045-3)`);
  // Grundriss: Länge der Schalung (Ansicht, Anker- und Bockstellen)
  // Obergrenzen: Die Ansicht legt jede Anker-, Bock- und Trägerstelle an; riesige Werte brachten die App zum Absturz
  if (p.plan.kind === 'column') { need(pos(p.plan.a) && p.plan.a <= COLUMN_MAX, 'pressure.plan.a', `Seite a > 0 und höchstens ${COLUMN_MAX} m eingeben`, `Enter side a > 0 and at most ${COLUMN_MAX} m`); need(pos(p.plan.b) && p.plan.b <= COLUMN_MAX, 'pressure.plan.b', `Seite b > 0 und höchstens ${COLUMN_MAX} m eingeben`, `Enter side b > 0 and at most ${COLUMN_MAX} m`); }
  else {
    need(pos(p.plan.L) && p.plan.L <= WALL_MAX, 'pressure.plan.L', liquid ? `Länge der Wand L > 0 und höchstens ${WALL_MAX} m eingeben` : `Länge des Betonierabschnitts L > 0 und höchstens ${WALL_MAX} m eingeben`, liquid ? `Enter a wall length L > 0 and at most ${WALL_MAX} m` : `Enter a pour section length L > 0 and at most ${WALL_MAX} m`);
    need(pos(p.plan.d) && p.plan.d <= COLUMN_MAX, 'pressure.plan.d', `Wanddicke d > 0 und höchstens ${COLUMN_MAX} m eingeben`, `Enter a wall thickness d > 0 and at most ${COLUMN_MAX} m`);
  }
  const s = model.system;
  const panel = usesPanel(model);
  if (panel) {
    const pd = PANELS[s.panel.type];
    const st = panelStack(pd, s.panel.stack, p.H);
    const hmax = Math.max(...panelStacks(pd).map((x) => x.h));
    if (!hOk) {
      // H fehlt oder ist ungültig: keine Aussage über den Aufbau (meldet nur das Feld H)
    } else if (s.panel.stack === 'auto') need(!!st, 'system.panel.stack', `Elemente zu niedrig: Der höchste Aufbau nach der Unterlage ist ${lenText(hmax)} m. ${hDe} verkleinern oder Trägerschalung wählen`, `Panels too low: the tallest arrangement per the document is ${lenText(hmax)} m. Reduce the ${hEn} or choose timber-beam formwork`);
    else need(!!st && st.h >= p.H - 1e-9, 'system.panel.stack', `Aufbau ${st ? lenText(st.h) : ''} m niedriger als die ${hDe}: höheren Aufbau wählen`, `Panel arrangement ${st ? lenText(st.h) : ''} m lower than the ${hEn}: choose a taller one`);
  } else if (s.gurtMode === 'auto') {
    const a = s.auto;
    const nOk = Number.isInteger(a.n) && a.n >= 2 && a.n <= 12;
    need(nOk, 'system.auto.n', 'Anzahl Gurte: ganze Zahl von 2 bis 12', 'Number of walers: whole number from 2 to 12');
    need(Number.isFinite(a.bottom) && a.bottom >= 0, 'system.auto.bottom', 'Abstand des untersten Gurts über der Unterkante u ≥ 0 eingeben', 'Enter a distance u of the lowest waler above the base ≥ 0');
    need(Number.isFinite(a.top) && a.top >= 0, 'system.auto.top', 'Abstand des obersten Gurts unter der Oberkante o ≥ 0 eingeben', 'Enter a distance o of the top waler below the top ≥ 0');
    if (nOk && Number.isFinite(a.bottom) && a.bottom >= 0 && Number.isFinite(a.top) && a.top >= 0 && topOk) {
      // u oder o allein schon zu gross (auch zwei Gurte hätten keinen Platz): Meldung am grösseren der beiden, nicht
      // an der Anzahl (Rechenrunde 24.12., L-3: u = 4 m bei H = 3.6 m meldete „Zu viele Gurte“ an n)
      const room = top - a.top - a.bottom;
      if (room < 0.2 - 1e-9) need(false, a.bottom >= a.top ? 'system.auto.bottom' : 'system.auto.top', `u + o = ${ym(a.bottom + a.top)} m lässt bei ${top.toFixed(2)} m Schalungshöhe keinen Platz für die Gurte: zwischen dem untersten und dem obersten mindestens 0.2 m`, `u + o = ${ym(a.bottom + a.top)} m leaves no room for the walers in a formwork ${top.toFixed(2)} m high: at least 0.2 m between the lowest and the top one`);
      else need(room >= 0.2 * (a.n - 1) - 1e-9, 'system.auto.n', `Zu viele Gurte für die Höhe: zwischen u und o braucht jeder Gurt mindestens 0.2 m`, `Too many walers for the height: each waler needs at least 0.2 m between u and o`);
    }
  } else {
    need(s.gurts.length >= 2, 'system.gurts', 'Mindestens zwei Gurte eingeben', 'Enter at least two walers');
    // Pfad mit dem Index der Eingabe (Feld leer: NaN, nicht über indexOf auffindbar); gleiche Höhe am zweiten der beiden
    const order = s.gurts.map((y, i) => ({ y, i })).filter((g) => Number.isFinite(g.y)).sort((a, b) => a.y - b.y);
    // Oberkante nur prüfen, wenn H (bzw. H_S) gültig ist; sonst meldet nur das Feld H (Abnahme 15.12., TA-2)
    const gName = (i) => String.fromCharCode(65 + i);
    s.gurts.forEach((y, i) => need(Number.isFinite(y) && y >= -1e-9 && (!topOk || y <= top + 1e-9), `system.gurts.${i}`,
      !Number.isFinite(y) ? `Höhe y von Gurt ${gName(i)} eingeben` : y >= -1e-9 ? `Gurt ${gName(i)} bei y = ${ym(y)} m liegt ausserhalb der Schalung: y von 0 bis ${top.toFixed(2)} m eingeben` : `Gurt ${gName(i)} bei y = ${ym(y)} m liegt unter der Unterkante: y ≥ 0 m eingeben`,
      !Number.isFinite(y) ? `Enter the height y of waler ${gName(i)}` : y >= -1e-9 ? `Waler ${gName(i)} at y = ${ym(y)} m lies outside the formwork: enter y from 0 to ${top.toFixed(2)} m` : `Waler ${gName(i)} at y = ${ym(y)} m lies below the base: enter y ≥ 0 m`));
    order.forEach((g, k) => { if (k > 0) need(g.y - order[k - 1].y > 0.005, `system.gurts.${Math.max(g.i, order[k - 1].i)}`, `Zwei Gurte auf gleicher Höhe y = ${g.y.toFixed(2)} m: einen verschieben oder löschen`, `Two walers at the same height y = ${g.y.toFixed(2)} m: move or delete one`); });
  }
  if (s.kind === 'single' && p.plan.kind === 'column') need(false, 'system.kind', 'Stützbock nur bei Wänden: Stützen zweihäuptig rechnen', 'Brace frames only for walls: calculate columns as double-sided');
  if (s.kind === 'back' && p.plan.kind === 'column') need(false, 'system.kind', 'Rückverankerung nur bei Wänden: Stützen zweihäuptig rechnen', 'Back-anchoring only for walls: calculate columns as double-sided');
  if (s.kind === 'back') {
    const base = ANCHOR_BASES[s.back.base];
    const bar = TIES[s.tie.type];
    if (base && bar) need(bar.d === base.d, 'system.back.base', `Dübel mit Gewinde DW ${base.d}, Ankerstab Ø ${bar.d} mm: passenden Stab wählen`, `Anchor with thread DW ${base.d}, tie rod Ø ${bar.d} mm: choose a matching rod`);
  }
  if (s.kind === 'double' || s.kind === 'back') {
    if (s.tie.type === 'custom') need(pos(s.tie.F) && s.tie.F <= TIE_F_MAX, 'system.tie.F', `Tragkraft je Anker über 0 bis ${TIE_F_MAX} kN eingeben`, `Enter a capacity per tie above 0 up to ${TIE_F_MAX} kN`);
    // Stütze: Anker aussen an den Ecken, kein Abstand (das Feld ist dann verborgen, Prüfrunde 12.12.)
    if (s.tie.spacingMode === 'given' && !walerByElement(model) && !panel && p.plan.kind !== 'column') need(Number.isFinite(s.tie.spacing) && s.tie.spacing >= MIN_GIVEN - 1e-9, 'system.tie.spacing', 'Ankerabstand mindestens 0.05 m eingeben', 'Enter a tie spacing of at least 0.05 m');
  } else {
    const frame = BRACE_FRAMES[s.brace.frame];
    // Schalungshöhe: bei Rahmenschalung die Höhe des Aufbaus
    // Vergleiche mit H nur bei gültigem H (hOk) bzw. gültiger Schalungshöhe (topOk): H = 31 m meldete sonst auch am
    // Bock „trägt bis 4.00 m (hier 31.00 m)“ (Rechenrunde 24.12., L-3)
    const stB = panel && hOk ? panelStack(PANELS[s.panel.type], s.panel.stack, p.H) : null;
    const topF = stB ? stB.h : topOk ? top : NaN;
    if (frame && hOk) need(p.H <= frame.Hmax + 1e-9, 'system.brace.frame', `Dieser Bock trägt laut Hersteller bis H = ${frame.Hmax.toFixed(2)} m ${hDe} (hier ${p.H.toFixed(2)} m): höheren Bock wählen oder ${liquid ? 'weniger hoch füllen' : 'in Abschnitten betonieren'}`, `According to the manufacturer this frame is for ${hEn}s up to H = ${frame.Hmax.toFixed(2)} m (here ${p.H.toFixed(2)} m): choose a taller frame or ${liquid ? 'fill to a lower level' : 'pour in sections'}`);
    if (frame && frame.Hmin && hOk) need(p.H >= frame.Hmin - 1e-9, 'system.brace.frame', `Dieser Bock gilt laut Belastungstabelle erst ab H = ${frame.Hmin.toFixed(2)} m ${hDe}. Kleineren oder eigenen Bock wählen`, `According to the load table this frame applies from H = ${frame.Hmin.toFixed(2)} m ${hEn}. Choose a smaller frame or your own`);
    if (!(frame && frame.shape)) need(pos(s.brace.hd) && (!topOk || s.brace.hd <= top + 1e-9), 'system.brace.hd', 'Höhe des Strebenanschlusses h_d > 0 und höchstens die Schalungshöhe eingeben', 'Enter a strut connection height h_d > 0 and at most the formwork height');
    else if (pos(topF) && !frame.Hmin) need(frame.shape.hd <= topF + 1e-9, 'system.brace.frame', `Bock zu hoch für diese Schalung: Die Strebe greift bei h_d = ${frame.shape.hd.toFixed(2)} m an, die Schalung ist ${topF.toFixed(2)} m hoch. Kleineren oder eigenen Bock wählen`, `Frame too tall for this formwork: the strut connects at h_d = ${frame.shape.hd.toFixed(2)} m, the formwork is ${topF.toFixed(2)} m high. Choose a smaller frame or your own`);
    // Gurte bzw. Riegel hängen am Stiel des Bocks: keiner über dessen Oberkante, sonst trägt er nichts zum Bock
    const reach = frameReach(frame);
    if (reach && pos(topF) && hOk) {
      const levels = panel ? (stB ? stB.z : []) : s.gurtMode === 'auto' ? [top - s.auto.top] : s.gurts;
      const hi = Math.max(...levels.filter(Number.isFinite));
      if (Number.isFinite(hi) && hi > reach + 1e-9) {
        // passende Böcke aus dem Katalog: reichen bis zur obersten Lage und gelten für diese Betonierhöhe
        const fits = Object.values(BRACE_FRAMES)
          .filter((x) => x !== frame && frameReach(x) >= hi - 1e-9 && p.H <= x.Hmax + 1e-9 && (!x.Hmin || p.H >= x.Hmin - 1e-9) && (x.Hmin || x.shape.hd <= topF + 1e-9) && (panel || !x.panelOnly))
          .sort((a, b) => frameReach(a) - frameReach(b)).slice(0, 3);
        // TA3: Aufzählung ohne Regex – Namen enthalten selbst Kommas („Variabel, Typ B“); bei mehr als zwei mit „;“ getrennt
        const names = (i) => {
          const list = fits.map((x) => (Array.isArray(x.name) ? x.name[i] : x.name));
          return list.length > 1 ? `${list.slice(0, -1).join(list.length > 2 ? '; ' : ', ')}${i ? ' or ' : ' oder '}${list[list.length - 1]}` : list[0];
        };
        const hint = fits.length ? [` Passend wäre z. B. ${names(0)}.`, ` For example ${names(1)} would fit.`] : ['', ''];
        const H2 = hi.toFixed(2);
        const R2 = reach.toFixed(2);
        if (panel) need(false, 'system.brace.frame', `Bock zu niedrig: Die oberste Ankerlage des Elements liegt bei ${H2} m, der Bock reicht nur bis ${R2} m. Der Riegel dort ist nicht am Bock angeschlossen, das Element dort nicht gelagert. Höheren Bock oder niedrigeren Aufbau wählen.${hint[0]}`, `Frame too low: the top tie level of the panel is at ${H2} m, the frame only reaches ${R2} m. The waler there is not connected to the frame and the panel is not supported there. Choose a taller frame or a lower arrangement.${hint[1]}`);
        else if (s.gurtMode === 'auto') need(false, 'system.auto.top', `Oberster Gurt bei ${H2} m liegt über dem Bock (reicht bis ${R2} m): Dort ist er nicht angeschlossen und trägt nichts. o mindestens ${(top - reach).toFixed(2)} m oder höheren Bock wählen.${hint[0]}`, `Top waler at ${H2} m lies above the frame (reaches ${R2} m): it is not connected there and carries nothing. Make o at least ${(top - reach).toFixed(2)} m or choose a taller frame.${hint[1]}`);
        else s.gurts.forEach((y, i) => { if (Number.isFinite(y) && y > reach + 1e-9) need(false, `system.gurts.${i}`, `Gurt bei ${y.toFixed(2)} m liegt über dem Bock (reicht bis ${R2} m): Dort ist er nicht angeschlossen und trägt nichts. Gurt tiefer legen (die Träger kragen dann aus) oder höheren Bock wählen.${hint[0]}`, `Waler at ${y.toFixed(2)} m lies above the frame (reaches ${R2} m): it is not connected there and carries nothing. Lower the waler (the beams then cantilever) or choose a taller frame.${hint[1]}`); });
      }
    }
    need(pos(s.brace.b) && s.brace.b <= BRACE_B_MAX, 'system.brace.b', `Hebelarm b bis zur Abstützung hinten über 0 bis ${BRACE_B_MAX} m eingeben`, `Enter a lever arm b to the rear support above 0 up to ${BRACE_B_MAX} m`);
    if (s.brace.anchor === 'custom') need(pos(s.brace.anchorF) && s.brace.anchorF <= TIE_F_MAX, 'system.brace.anchorF', `Tragkraft des Ankers über 0 bis ${TIE_F_MAX} kN eingeben`, `Enter an anchor capacity above 0 up to ${TIE_F_MAX} kN`);
    else need(Number.isInteger(s.brace.count) && s.brace.count >= 1 && s.brace.count <= 8, 'system.brace.count', 'Anzahl Anker: ganze Zahl von 1 bis 8', 'Number of anchors: whole number from 1 to 8');
    const fa = BRACE_FRAMES[s.brace.frame] && BRACE_FRAMES[s.brace.frame].angles;
    if (fa) need(Number.isFinite(s.brace.anchorAngle) && s.brace.anchorAngle >= fa[0] - 1e-9 && s.brace.anchorAngle <= fa[1] + 1e-9, 'system.brace.anchorAngle', `Ankerneigung beim Hünnebeck-Stützbock ${fa[0]}° bis ${fa[1]}° (SB-Ankerlager)`, `Anchor inclination for the Hünnebeck brace frame ${fa[0]}° to ${fa[1]}° (SB anchor bearing)`);
    else need(Number.isFinite(s.brace.anchorAngle) && s.brace.anchorAngle >= 20 && s.brace.anchorAngle <= 70, 'system.brace.anchorAngle', 'Neigung des Ankers φ zwischen 20° und 70° eingeben', 'Enter an anchor inclination φ between 20° and 70°');
    if (s.brace.spacingMode === 'given') need(Number.isFinite(s.brace.spacing) && s.brace.spacing >= MIN_GIVEN - 1e-9, 'system.brace.spacing', 'Abstand mindestens 0.05 m eingeben', 'Enter a spacing of at least 0.05 m');
  }
  // Schalungsteile (unter der Skizze): immer nachgewiesen
  const m = model.members;
  // γ_F wirkt überall, auch an der zweihäuptigen Rahmenschalung (verschärft p_zul und die Anker, F3) – darum immer geprüft
  need(Number.isFinite(m.gammaF) && m.gammaF >= 1, 'members.gammaF', 'Lastbeiwert γ_F mindestens 1 eingeben', 'Enter a load factor γ_F of at least 1');
  // Rahmenschalung mit Stützböcken: Riegel (Gurt) wie bei der Trägerschalung nachgewiesen, Schalhaut und Träger nicht
  if (!panel || s.kind === 'single') {
    if (!panel) {
      // Schalhaut aus dem Katalog: Werte aus der Unterlage (Schub fehlt dort teils: nicht nachgewiesen)
      if (m.sheet.type === 'custom') for (const key of ['t', 'fm', 'fv', 'E']) memberNeed(need, m.sheet[key], `members.sheet.${key}`, key, MEMBER_MAX.sheet[key]);
      // TB18: auch eine Obergrenze (Schalungsträger liegen üblich 0.25–0.75 m auseinander; 2 m ist nur Plausibilität)
      need(Number.isFinite(m.beam.spacing) && m.beam.spacing >= MIN_GIVEN - 1e-9 && m.beam.spacing <= 2 + 1e-9, 'members.beam.spacing', 'Trägerabstand 0.05 bis 2 m eingeben', 'Enter a beam spacing from 0.05 to 2 m');
      if (m.beam.type === 'timber') for (const key of ['b', 'h', 'fm', 'fv', 'E']) memberNeed(need, m.beam[key], `members.beam.${key}`, key, MEMBER_MAX.timber[key]);
      if (m.beam.type === 'custom') for (const key of ['MRd', 'VRd', 'EI']) memberNeed(need, m.beam[key], `members.beam.${key}`, key, MEMBER_MAX.custom[key]);
    }
    const wl = m.waler;
    const doka = isDokaWaler(wl.profile);
    need(doka || !!walerCross(wl.profile, wl.count), 'members.waler.profile', 'Profil aus der Liste wählen', 'Choose a section from the list');
    if (!MAKER_WALERS[wl.profile]) need(Number.isInteger(wl.count) && wl.count >= 1 && wl.count <= 4, 'members.waler.count', 'Anzahl: ganze Zahl von 1 bis 4', 'Count: whole number from 1 to 4');
    if (!doka) {
      need(pos(wl.fyk) && wl.fyk <= FYK_MAX, 'members.waler.fyk', `Streckgrenze in N/mm² über 0 bis ${FYK_MAX} eingeben (S235: 235)`, `Enter a yield strength in N/mm² above 0 up to ${FYK_MAX} (S235: 235)`);
      need(Number.isFinite(wl.gammaM) && wl.gammaM >= 1, 'members.waler.gammaM', 'Widerstandsbeiwert Stahl γ_M mindestens 1 eingeben', 'Enter a resistance factor for steel γ_M of at least 1');
    }
    // Doka-Riegel: Tabelle je Element, nur bei der Wand mit Ankern
    const Lw = model.pressure.plan.L;
    // nur mit gültigem L (sonst meldet allein das Feld L; Rechenrunde 24.12., L-3: L = −3 m)
    if (walerByElement(model) && pos(wl.length) && pos(Lw) && Lw <= WALL_MAX) need(wl.length <= Lw + 1e-9, 'members.waler.length', `Riegel länger als die Wand (L = ${Lw} m): kürzeren Riegel wählen`, `Waler longer than the wall (L = ${Lw} m): choose a shorter waler`);
    if (doka) need(dokaWalerRows(wl.profile).some((r) => Math.abs(r.len - wl.length) < 1e-9 && r.layout === wl.layout), 'members.waler.layout', 'Riegellänge und Ankeraufteilung aus der Tabelle wählen', 'Choose waler length and tie layout from the table');
    if (doka) need(walerByElement(model), 'members.waler.profile', 'Doka-Riegel: Die Tabelle gilt je Element an einer Wand mit Ankern. Für Stützböcke oder Stützen ein Walzprofil oder PERI-Riegel wählen', 'Doka walers: the table applies per panel on a wall with ties. For brace frames or columns choose a rolled section or PERI waler');
    else if (walerByElement(model)) {
      need(pos(wl.length) && wl.length <= 12, 'members.waler.length', 'Riegellänge > 0 und höchstens 12 m eingeben', 'Enter a waler length > 0 and at most 12 m');
      need(Number.isInteger(wl.ties) && wl.ties >= 2 && wl.ties <= 8, 'members.waler.ties', 'Anker je Riegel: ganze Zahl von 2 bis 8', 'Ties per waler: whole number from 2 to 8');
      need(Number.isFinite(wl.edge) && wl.edge >= 0.05 - 1e-9 && (!pos(wl.length) || wl.length - 2 * wl.edge >= 0.1 * Math.max(1, (Number.isInteger(wl.ties) && wl.ties >= 2 && wl.ties <= 8 ? wl.ties : 2) - 1) - 1e-9), 'members.waler.edge', 'Kragarm mindestens 0.05 m (Anker im Riegel, nicht am Stoss) und so klein, dass zwischen den Ankern Platz bleibt (je Feld mindestens 0.10 m)', 'Cantilever at least 0.05 m (ties within the waler, not at the joint) and small enough to leave room between the ties (at least 0.10 m per span)');
    }
    // Ebenheit nur bei der Trägerschalung (bei Rahmenschalung mit Stützböcken ist das Feld verborgen)
    if (!panel) need(pos(m.wLimit) && m.wLimit <= WLIMIT_MAX, 'members.wLimit', `Zulässiges Stichmass in mm über 0 bis ${WLIMIT_MAX} eingeben`, `Enter a permissible deviation in mm above 0 up to ${WLIMIT_MAX}`);
  }
  return issues;
}

// Wert unter einem Pfad wie 'pressure.din.tE' oder 'system.gurts.2'
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
}

// Medium des Auftriebs gewählt (prev: das bisherige): Wichte des Mediums; γ_A auf die Vorgabe des neuen Mediums, aber
// nur, solange es noch die Vorgabe des alten ist – ein eigener Wert bleibt (Opus-Prüfung 26.12., A1). „Eigene Wichte“
// hat keine eigene Vorgabe: Von dort zählt jede Vorgabe (1.30 oder 1.05) als Vorgabe, dorthin bleibt γ_A stehen.
export function chooseMedium(b, medium, prev) {
  if (MEDIA[medium] !== undefined) b.gamma = MEDIA[medium];
  const was = GAMMA_A_OF[prev] !== undefined ? [GAMMA_A_OF[prev]] : Object.values(GAMMA_A_OF);
  if (GAMMA_A_OF[medium] !== undefined && was.some((v) => Math.abs(b.gammaA - v) < 1e-9)) b.gammaA = GAMMA_A_OF[medium];
}

// Wichte von Hand getippt (app.js onFieldInput) oder aus Datei und Link: Weicht sie von der des gewählten Mediums ab,
// gilt „eigene Wichte“ – sonst stand z. B. „Wasser γ = 25.0“ in der Skizze (Opus-Prüfung 26.12., C11). γ_A bleibt.
// Gibt true zurück, wenn das Medium wechselte.
// Beim Tippen der Wichte (app.js): from = Medium vor dem Tippen. Trifft γ wieder dessen Wichte (über „1“ zu „10“ bei
// Wasser), gilt es wieder; sonst wie mediumOfGamma (Änderungsprüfung 26.12.: blieb sonst auf „eigene Wichte“).
export function mediumWhileTyping(b, from) {
  if (MEDIA[from] !== undefined && Number.isFinite(b.gamma) && Math.abs(b.gamma - MEDIA[from]) < 1e-9) {
    const changed = b.medium !== from;
    b.medium = from;
    return changed;
  }
  return mediumOfGamma(b);
}

export function mediumOfGamma(b) {
  if (MEDIA[b.medium] === undefined || !Number.isFinite(b.gamma) || Math.abs(b.gamma - MEDIA[b.medium]) < 1e-9) return false;
  b.medium = 'custom';
  return true;
}

// Auswahl oder Haken geändert (app.js onFieldChange): Wert setzen und abhängige Werte nachführen (Graben: Profil zur
// Reihe; Auftrieb: Wichte und γ_A zum Medium; Katalog: Profil zur Reihe, Gewinde von Stab und Dübel, Bock: b, h_d,
// Anzahl Anker). raw: Rohtexte ungültiger Felder – ein Wert, den die Auswahl eben gesetzt hat, ersetzt den Rohtext.
// Die Liste der Rohtexte entsteht vor dem Medium: sonst blieb nach „2,5a“ im Feld γ und dem Wechsel auf „Wasser“ der
// rote Text stehen, gerechnet wurde still mit 10 (Opus-Prüfung 26.12., C5).
export function applyChoice(model, raw, path, value) {
  const prevMedium = model.buoyancy.medium;
  setPath(model, path, value);
  if (path.startsWith('trench.')) normalizeTrench(model.trench);
  const before = Object.keys(raw).map((p) => [p, getPath(model, p)]);
  if (path === 'buoyancy.medium') chooseMedium(model.buoyancy, value, prevMedium);
  syncCatalog(model, path);
  for (const [p, v] of before) if (!Object.is(getPath(model, p), v)) delete raw[p];
}
