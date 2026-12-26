// Schaler – Beispiele mit eigenen Zahlen (keine Kurs- oder Klausurwerte).
// Jedes Beispiel ist eine Teilangabe; was fehlt, kommt aus defaultModel().
import { normalizeModel, defaultModel, merge, syncCatalog } from './model.js';

export const EXAMPLES = [
  {
    id: 'wall-din',
    title: 'Wand, DIN 18218 F3, drei Gurte',
    titleEn: 'Wall, DIN 18218 F3, three walers',
    model: {
      mode: 'pressure',
      pressure: { method: 'din', H: 3.6, top: null, gamma: 25, plan: { kind: 'wall', L: 16, d: 0.3 }, rate: { mode: 'output', Q: 12 }, din: { cls: 'F3', tE: 5, useTemp: false } },
      system: { kind: 'double', gurts: [0.35, 1.55, 2.85], tie: { type: 'dw15', spacingMode: 'calc' } },
      members: { beam: { type: 'doka-h20top', spacing: 0.25 }, waler: { family: 'UPN', profile: 'UPN 140', count: 2 } },
    },
  },
  {
    id: 'wall-members',
    title: 'Wand mit Nachweis Schalhaut, Träger, Gurt',
    titleEn: 'Wall with checks of sheathing, beam, waler',
    model: {
      mode: 'pressure',
      pressure: { method: 'din', H: 3.0, top: 3.3, gamma: 25, plan: { kind: 'wall', L: 12, d: 0.25 }, rate: { mode: 'output', Q: 6 }, din: { cls: 'F3', tE: 5, useTemp: false } },
      system: { kind: 'double', gurts: [0.3, 1.5, 2.7], tie: { type: 'dw15', spacingMode: 'given', spacing: 1.2 } },
      members: { gammaF: 1.5, beam: { type: 'h20', spacing: 0.35 }, waler: { family: 'UPN', profile: 'UPN 120', count: 2, fyk: 235, gammaM: 1.1 }, wLimit: 4 },
    },
  },
  {
    id: 'column-bucket',
    title: 'Stütze mit Kübel: Druck bis hydrostatisch',
    titleEn: 'Column with bucket: pressure up to hydrostatic',
    model: {
      mode: 'pressure',
      pressure: { method: 'din', H: 3.2, top: null, gamma: 25, plan: { kind: 'column', a: 0.45, b: 0.45 }, rate: { mode: 'bucket', bucketVolume: 0.75, bucketMinutes: 15 }, din: { cls: 'F5', tE: 5, useTemp: false } },
      system: { kind: 'double', gurts: [0.25, 0.95, 1.65, 2.35, 3.0], tie: { type: 'dw15', spacingMode: 'given', spacing: 0.75 } },
      members: { beam: { spacing: 0.25 } },
    },
  },
  {
    id: 'wall-es',
    title: 'Wand nach Ertingshausen/Specht',
    titleEn: 'Wall after Ertingshausen/Specht',
    model: {
      mode: 'pressure',
      pressure: { method: 'es', H: 2.8, top: null, gamma: 25, rate: { mode: 'direct', v: 1.5 }, es: { consistency: 'plastic', temp: 15 } },
      system: { kind: 'double', gurts: [0.35, 2.25], tie: { type: 'dw15', spacingMode: 'calc' } },
      members: { beam: { type: 'peri-gt24', spacing: 0.3 }, waler: { family: 'UPN', profile: 'UPN 200', count: 2 } },
    },
  },
  {
    id: 'single-brace',
    title: 'Einhäuptige Wand mit Stützbock',
    titleEn: 'Single-sided wall with brace frame',
    model: {
      mode: 'pressure',
      pressure: { method: 'din', H: 4.0, top: null, gamma: 25, rate: { mode: 'direct', v: 1.0 }, din: { cls: 'F3', tE: 7, useTemp: false } },
      system: { kind: 'single', gurts: [0.3, 1.4, 2.5, 3.5], brace: { frame: 'doka-variabel-b', anchor: 'cast15', spacingMode: 'calc' } },
    },
  },
  {
    id: 'single-panel',
    title: 'Einhäuptige Rahmenschalung mit Stützbock',
    titleEn: 'Single-sided panel formwork with brace frame',
    model: {
      mode: 'pressure',
      pressure: { method: 'din', H: 2.7, top: null, gamma: 25, rate: { mode: 'direct', v: 1.0 }, din: { cls: 'F3', tE: 7, useTemp: false }, plan: { kind: 'wall', L: 8.0, d: 0.3 } },
      system: { kind: 'single', form: 'panel', panel: { type: 'doka-framax', stack: 'auto' }, brace: { frame: 'doka-variabel-a', anchor: 'cast15', spacingMode: 'calc' } },
    },
  },
  {
    id: 'back-rock',
    title: 'Einhäuptige Wand gegen Fels, rückverankert',
    titleEn: 'Single-sided wall against rock, anchored back',
    model: {
      mode: 'pressure',
      pressure: { method: 'din', H: 3.4, top: 3.6, gamma: 25, plan: { kind: 'wall', L: 9, d: 0.35 }, rate: { mode: 'direct', v: 1.2 }, din: { cls: 'F3', tE: 6, useTemp: false } },
      system: { kind: 'back', gurts: [0.3, 1.25, 2.25, 3.25], tie: { type: 'dw15', spacingMode: 'calc' }, back: { base: 'fels15' } },
      members: { beam: { spacing: 0.35 }, waler: { family: 'UPN', profile: 'UPN 200', count: 2 } },
    },
  },
  {
    id: 'water-tank',
    title: 'Wasser in der Schalung (Dichtheitsprobe)',
    titleEn: 'Water in the formwork (tightness test)',
    model: {
      mode: 'pressure',
      pressure: { method: 'liquid', H: 3.0, top: null, liquid: { gamma: 10, level: 2.6 } },
      system: { kind: 'double', gurts: [0.3, 1.3, 2.3], tie: { type: 'dw15', spacingMode: 'given', spacing: 1.5 } },
    },
  },
  {
    id: 'buoy-pipes',
    title: 'Auftrieb: Leerrohre und Kasten im Frischbeton',
    titleEn: 'Uplift: ducts and box in fresh concrete',
    model: {
      mode: 'buoyancy',
      buoyancy: {
        // Vorgabe nach DIN 1054 (Aufschwimmen, Bauzustand): Frischbeton veränderlich 1.30, Eigengewicht 0.95 (model.js GAMMA_A_OF)
        medium: 'concrete', gamma: 25, gammaA: 1.3, gammaG: 0.95,
        items: [
          { kind: 'pipe', name: 'Leerrohr', nameEn: 'Duct', n: 4, l: 1.0, D: 0.125, g: 1.8, gUnit: 'kg' },
          { kind: 'rect', name: 'Kasten', nameEn: 'Box', n: 1, l: 1.0, b: 0.4, h: 0.3, g: 0.08, gUnit: 'kN' },
        ],
        holder: { on: true, F: 2.0 },
      },
    },
  },
  {
    id: 'buoy-water',
    title: 'Auftrieb: Rohr im gefluteten Graben',
    titleEn: 'Uplift: pipe in a flooded trench',
    model: {
      mode: 'buoyancy',
      buoyancy: {
        // Wasser mit bekanntem Spiegel ständig: 1.05, Eigengewicht 0.95
        medium: 'water', gamma: 10, gammaA: 1.05, gammaG: 0.95,
        items: [{ kind: 'pipe', name: 'Rohr DN 600', nameEn: 'Pipe DN 600', n: 1, l: 6.0, D: 0.6, g: 180, gUnit: 'kg' }],
        holder: { on: false, F: 10 },
      },
    },
  },
  {
    id: 'trench-sheets',
    title: 'Grabenverbau: Kanaldielen, zwei Lagen',
    titleEn: 'Trench shoring: trench sheets, two levels',
    model: {
      mode: 'trench',
      trench: {
        wall: 'sheet', h: 4.2, top: 0.1, width: 1.8, gamma: 20, kMode: 'phi', phi: 32, p: 15, levels: [0.8, 2.8], foot: 'free',
        sheet: { family: 'KD', profile: 'KD 600-6', grade: 'S355' },
        waler: { family: 'HEB', profile: 'HEB 120', count: 1, a: 2.0, n: 3, cL: 0, cR: 0 },
        strut: { family: 'ROR', profile: 'ROR 159x4', alpha: 0, lk: null, buckling: true },
        grade: 'S355', gammaF: 1.5, gammaM: 1.05,
      },
    },
  },
  {
    id: 'trench-soldier',
    title: 'Grabenverbau: Rühlwand, Fuss eingespannt',
    titleEn: 'Trench shoring: soldier pile wall, fixed toe',
    model: {
      mode: 'trench',
      trench: {
        wall: 'soldier', h: 5.0, top: 0.3, width: 2.4, gamma: 19, kMode: 'phi', phi: 30, p: 10, levels: [0.6, 2.9], foot: 'fixed',
        post: { family: 'HEB', profile: 'HEB 140', spacing: 2.0 },
        waler: { family: 'HEB', profile: 'HEB 220', count: 1, a: 4.0, n: 2, cL: 0, cR: 0 },
        strut: { family: 'ROR', profile: 'ROR 168.3x6.3', alpha: 0, lk: null, buckling: true },
        grade: 'S355', gammaF: 1.5, gammaM: 1.05,
      },
    },
  },
  {
    id: 'trench-pit',
    title: 'Baugrube einseitig: Spundwand mit Schrägsteifen auf Betonfundamenten',
    titleEn: 'One-sided pit: sheet pile wall with rakers on concrete footings',
    model: {
      mode: 'trench',
      trench: {
        layout: 'pit', wall: 'sheet', h: 3.2, top: 0.2, width: 7.5, gamma: 19, kMode: 'phi', phi: 34, p: 10, levels: [1.1], foot: 'pinned',
        sheet: { family: 'LARSSEN', profile: 'Larssen 600', grade: 'S240GP' },
        waler: { family: 'HEB', profile: 'HEB 160', count: 1, a: 1.5, n: 4, cL: 0, cR: 0 },
        strut: { family: 'HEB', profile: 'HEB 120', alpha: 0, lk: null, buckling: true },
        rake: { mode: 'alpha', alpha: 40, dist: 2.5 },
        abut: { l: 2.2, b: 1.3, d: 1.2, emb: 0.7, gc: 24, deltaMode: 'phi', delta: 30, sigR: 350, gRh: 1.1, passive: true, gRe: 1.4 },
        grade: 'S355', gammaF: 1.5, gammaM: 1.05,
      },
    },
  },
  {
    id: 'trench-box',
    title: 'Graben mit Verbaubox: Grund- und Aufsatzplatte',
    titleEn: 'Trench with a trench box: base and top plate',
    model: {
      mode: 'trench',
      trench: {
        wall: 'box', h: 3.3, width: 1.6, gamma: 19, kMode: 'phi', phi: 30, p: 10,
        box: { type: 'sbh-300', L: 3.0, H: 2.4, top: 1.4 },
        gammaF: 1.5,
      },
    },
  },
];

export const exampleById = (id) => EXAMPLES.find((e) => e.id === id) || null;

// Beispiel als vollständiges Modell (Vorgaben + Angabe), Titel in der gewählten Sprache
export function exampleModel(example, english = false) {
  const base = defaultModel();
  const src = JSON.parse(JSON.stringify(example.model));
  // Namen der Teile in der gewählten Sprache
  if (src.buoyancy && src.buoyancy.items) for (const it of src.buoyancy.items) if (english && it.nameEn) it.name = it.nameEn;
  const m = normalizeModel(merge(base, src));
  // Bock aus dem Katalog: h_d, b, Anzahl und Winkel der Anker wie beim Hersteller
  if (src.system && src.system.brace && src.system.brace.frame && src.system.brace.frame !== 'custom') syncCatalog(m, 'system.brace.frame');
  // merge ersetzt Listen ganz; Teile der Auftriebsliste bekommen ihre Vorgaben in normalizeModel
  m.title = english ? example.titleEn : example.title;
  return m;
}

// Wechsel der Berechnung (app.js chooseMode): Das geladene Beispiel gilt nicht mehr. Steht noch sein Titel (DE oder EN)
// da, wird er geleert, ein eigener Titel bleibt (Opus-Prüfung 26.12., C7: vorher hiess der Schalungsdruck nach dem
// Wechsel weiter „Auftrieb: Leerrohre und Kasten im Frischbeton“, und die Auswahl zeigte dieses Beispiel).
// Gibt die neue Nummer des Beispiels zurück: keine ('').
export function leaveExample(model, exampleId) {
  const ex = exampleById(exampleId);
  if (ex && [ex.title, ex.titleEn].includes(model.title)) model.title = '';
  return '';
}
