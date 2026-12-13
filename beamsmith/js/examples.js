// Beispiele mit Sollwerten für die Tests: Referenzfälle mit Lehrbuchformeln (aus BeamAnalysisSelfTest übernommen),
// Tabellenwerte für Durchlaufträger und zwei Beispielsysteme ohne Sollwerte.
// Längen in m, Kräfte in kN bzw. kN/m, Querschnitt E in N/mm², I in cm⁴, A in cm².
// expect: Lagerkräfte (nach oben positiv), Einspannmomente als inneres Moment am Trägerende (Zug unten positiv),
// Momente und Durchbiegungen (mm, nach unten positiv) an einzelnen Stellen.

import { t, t_ } from '../shared/i18n.js';

const F = (dir, value, x, name = '') => ({ kind: 'F', dir, value, x, z: null, name });
const Q = (dir, value, x1, x2, name = '') => ({ kind: 'q', dir, value, x1, x2, name });
const beam = (length) => [{ x: 0, z: 0 }, { x: length, z: 0 }];
const S = (type, x) => ({ type, x });
// Querschnitt der Selbsttests: IPE 300, E = 210 000 N/mm², I = 8356 cm⁴ (EI = 17 547.6 kNm²)
const IPE300 = { E: 210000, I: 8356, A: 53.8 };
const EI = 210000 * 1000 * 8356e-8; // kNm²
const mm = (metres) => metres * 1000;

// Titel und Quellen nur markiert (Modulebene): app.js gibt sie mit t() aus. Quellen mit Formel als ganzer Text
// (nicht aus SELFTEST zusammengesetzt), damit t() sie als Ganzes findet.
const SELFTEST = t_('Lehrbuchformel');

export const EXAMPLES = [
  {
    id: 'demo',
    title: t_('Zweifeldträger mit Einzel- und Trapezlast'),
    source: t_('Startbeispiel von BeamSmith'),
    model: {
      axis: beam(6),
      beam: { E: 210000, I: 8360, A: 53.8 },
      supports: [S('fest', 0), S('rolle', 3), S('rolle', 6)],
      loads: [F('down', 18, 2.4), { ...Q('down', 4, 3.4, 5.2), value2: 8 }],
    },
  },
  {
    id: 'einfeld-q',
    title: t_('Einfeldträger mit Gleichlast'),
    source: t_('Lehrbuchformel: M = qL²/8, w = 5qL⁴/(384 EI)'),
    model: { axis: beam(6), beam: IPE300, supports: [S('fest', 0), S('rolle', 6)], loads: [Q('down', 10, 0, 6)], pivot: 'B' },
    expect: { reactions: { A: 30, B: 30 }, mMax: 45, moments: [[3, 45]], w: [[3, mm((5 * 10 * 6 ** 4) / (384 * EI))]] },
  },
  {
    id: 'einfeld-f',
    title: t_('Einfeldträger mit Einzellast'),
    source: t_('Lehrbuchformel: M = F·a·b/L'),
    model: { axis: beam(6), beam: IPE300, supports: [S('fest', 0), S('rolle', 6)], loads: [F('down', 20, 2)], pivot: 'B' },
    expect: { reactions: { A: 40 / 3, B: 20 / 3 }, mMax: 80 / 3, moments: [[2, 80 / 3]], w: [[6 - Math.sqrt(32 / 3), mm((20 * 2 * 32 ** 1.5) / (9 * Math.sqrt(3) * 6 * EI))]] },
  },
  {
    id: 'dreieck',
    title: t_('Einfeldträger mit Dreieckslast'),
    source: t_('Lehrbuchformel: Mmax = q·L²/(9√3) bei L/√3'),
    model: { axis: beam(6), beam: IPE300, supports: [S('fest', 0), S('rolle', 6)], loads: [{ ...Q('down', 0, 0, 6), value2: 10 }], pivot: 'B' },
    expect: { reactions: { A: 10, B: 20 }, mMax: 360 / (9 * Math.sqrt(3)), moments: [[6 / Math.sqrt(3), 360 / (9 * Math.sqrt(3))]] },
  },
  {
    id: 'teil-q',
    title: t_('Einfeldträger mit Teil-Gleichlast'),
    source: SELFTEST,
    model: { axis: beam(6), beam: IPE300, supports: [S('fest', 0), S('rolle', 6)], loads: [Q('down', 10, 1, 4)], pivot: 'B' },
    expect: { reactions: { A: 17.5, B: 12.5 }, mMax: 32.8125, moments: [[2.75, 32.8125]] },
  },
  {
    id: 'ueberstand',
    title: t_('Träger mit Kragarm'),
    source: t_('Lehrbuchformel: w = F·a²·(L + a)/(3 EI)'),
    model: { axis: beam(6), beam: IPE300, supports: [S('fest', 0), S('rolle', 4)], loads: [F('down', 20, 6)], pivot: 'B' },
    expect: { reactions: { A: -10, B: 30 }, mMin: -40, moments: [[4, -40]], w: [[6, mm((20 * 4 * 6) / (3 * EI))], [4 / Math.sqrt(3), mm((-20 * 2 * 16) / (9 * Math.sqrt(3) * EI))]] },
  },
  {
    id: 'kragarm',
    title: t_('Kragarm mit Einzellast'),
    source: t_('Lehrbuchformel: M = −F·L, w = F·L³/(3 EI)'),
    model: { axis: beam(6), beam: IPE300, supports: [S('einspannung', 0)], loads: [F('down', 20, 6)] },
    expect: { reactions: { A: 20 }, clamp: { A: -120 }, mMin: -120, w: [[6, mm((20 * 6 ** 3) / (3 * EI))]] },
  },
  {
    id: 'kragarm-q',
    title: t_('Kragarm mit Gleichlast'),
    source: t_('Lehrbuchformel: M = −q·L²/2, w = q·L⁴/(8 EI)'),
    model: { axis: beam(6), beam: IPE300, supports: [S('einspannung', 0)], loads: [Q('down', 10, 0, 6)] },
    expect: { reactions: { A: 60 }, clamp: { A: -180 }, w: [[6, mm((10 * 6 ** 4) / (8 * EI))]] },
  },
  {
    id: 'kragarm-rechts',
    title: t_('Kragarm, rechts eingespannt'),
    source: SELFTEST,
    model: { axis: beam(6), beam: IPE300, supports: [S('einspannung', 6)], loads: [F('down', 20, 0)] },
    expect: { reactions: { A: 20 }, clamp: { A: -120 }, w: [[0, mm((20 * 6 ** 3) / (3 * EI))]] },
  },
  {
    id: 'einspannung-rolle',
    title: t_('Einspannung und Loslager'),
    source: t_('Lehrbuchformel: Einspannmoment −q·L²/8'),
    model: { axis: beam(6), beam: IPE300, supports: [S('einspannung', 0), S('rolle', 6)], loads: [Q('down', 10, 0, 6)] },
    expect: { reactions: { A: 37.5, B: 22.5 }, clamp: { A: -45 }, moments: [[3.75, 25.3125]] },
  },
  {
    id: 'beidseitig',
    title: t_('Beidseitig eingespannt'),
    source: t_('Lehrbuchformel: −q·L²/12, q·L²/24, w = q·L⁴/(384 EI)'),
    model: { axis: beam(6), beam: IPE300, supports: [S('einspannung', 0), S('einspannung', 6)], loads: [Q('down', 10, 0, 6)] },
    expect: { reactions: { A: 30, B: 30 }, clamp: { A: -30, B: -30 }, moments: [[3, 15]], w: [[3, mm((10 * 6 ** 4) / (384 * EI))]] },
  },
  {
    id: 'zweifeld',
    title: t_('Zweifeldträger mit Gleichlast'),
    source: t_('Lehrbuchformel: 3qL/8, 10qL/8, Stützmoment −q·L²/8'),
    model: { axis: beam(12), beam: IPE300, supports: [S('fest', 0), S('rolle', 6), S('rolle', 12)], loads: [Q('down', 10, 0, 12)] },
    expect: { reactions: { A: 22.5, B: 75, C: 22.5 }, mMin: -45, moments: [[6, -45], [2.25, 25.3125]] },
  },
  {
    id: 'zweifeld-1',
    title: t_('Zweifeldträger, ein Feld belastet'),
    source: t_('Lehrbuchformel: Stützmoment −q·L²/16'),
    model: { axis: beam(12), beam: IPE300, supports: [S('fest', 0), S('rolle', 6), S('rolle', 12)], loads: [Q('down', 10, 0, 6)] },
    expect: { reactions: { A: 26.25, B: 37.5, C: -3.75 }, mMax: 34.453125, moments: [[6, -22.5], [2.625, 34.453125]] },
  },
  {
    id: 'dreifeld',
    title: t_('Dreifeldträger mit Gleichlast'),
    source: t_('Durchlaufträgertafel, gleiche Felder: 0.4·q·l, 1.1·q·l, Stützmoment −0.1·q·l²'),
    model: { axis: beam(15), beam: IPE300, supports: [S('fest', 0), S('rolle', 5), S('rolle', 10), S('rolle', 15)], loads: [Q('down', 10, 0, 15)] },
    expect: { reactions: { A: 20, B: 55, C: 55, D: 20 }, mMin: -25, moments: [[5, -25], [10, -25], [2, 20], [7.5, 6.25]] },
  },
  {
    id: 'desktop-beispiel',
    title: t_('Einspannung, Festlager und Kragarm'),
    source: t_('Beispielsystem von BeamSmith'),
    model: {
      axis: beam(10),
      beam: { E: 210000, I: 8360, A: 53.8 },
      supports: [S('einspannung', 0), S('fest', 8)],
      loads: [Q('down', 4, 4, 6), F('down', 2, 10), F('down', 1, 2)],
    },
  },
];

// Gruppen der Beispielliste (Prüfrunde 2, X-20; wie Fachwerker): Reihenfolge der Liste, jedes Beispiel genau einmal
export const EXAMPLE_GROUPS = [
  { title: t_('Einfeld'), ids: ['einfeld-q', 'einfeld-f', 'dreieck', 'teil-q', 'ueberstand'] },
  { title: t_('Durchlauf'), ids: ['demo', 'zweifeld', 'zweifeld-1', 'dreifeld'] },
  { title: t_('Einspannung'), ids: ['kragarm', 'kragarm-q', 'kragarm-rechts', 'einspannung-rolle', 'beidseitig', 'desktop-beispiel'] },
];

export function exampleById(id) {
  return EXAMPLES.find((e) => e.id === id) || null;
}

// Unveränderter Titel eines Beispiels (in der Sprache der Seite oder deutsch): sein deutscher Schlüssel, sonst null.
// „Zuletzt“ (app.js rememberModel) merkt ihn sich, damit der Titel nach einem Sprachwechsel übersetzt erscheint.
export function exampleTitleKeyOf(model, exampleId) {
  const example = exampleId ? exampleById(exampleId) : null;
  const title = String((model && model.title) || '').trim();
  return example && title && (title === t(example.title) || title === example.title) ? example.title : null;
}

// Titel eines Eintrags unter „Zuletzt“ in der Sprache der Seite: Beispieltitel übersetzt, eigener Titel wie eingegeben
export function recentTitle(entry) {
  return entry && typeof entry.exampleTitle === 'string' && entry.exampleTitle ? t(entry.exampleTitle) : entry.title;
}

// Entf in der Skizze (app.js deleteSelection): welche Lager und Lasten aus der Auswahl ("S:1", "L:0" …) gelöscht
// werden – Indizes absteigend, damit splice der Reihe nach passt. Das letzte Lager bleibt wie beim Knopf in der
// Tabelle (bei allen gewählten das mit dem kleinsten Index); Trägerende und Achse ("P:", "A:") löscht Entf nicht.
export function deletionPlan(model, refs) {
  const picked = (kind, list) => [...new Set(refs.filter((ref) => String(ref).startsWith(`${kind}:`)).map((ref) => Number(String(ref).slice(2))))]
    .filter((i) => Number.isInteger(i) && i >= 0 && list[i])
    .sort((a, b) => b - a);
  const supportsPicked = picked('S', model.supports);
  const supports = supportsPicked.slice(0, Math.max(0, model.supports.length - 1));
  return { loads: picked('L', model.loads), supports, keptSupport: supports.length < supportsPicked.length };
}

export function emptyModel() {
  return {
    title: '',
    axis: beam(6),
    beam: { E: 210000, I: 8360, A: 53.8 },
    supports: [S('fest', 0), S('rolle', 6)],
    loads: [F('down', 10, 3)],
    pivot: 'B',
  };
}
