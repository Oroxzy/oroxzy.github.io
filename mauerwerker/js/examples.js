// Beispiele: Öffnungen schon an Steinkanten und gültigen Sturzlagen eingerastet (erzeugt mit snapAllOpenings gegen
// den Plan der Wände ohne Öffnungen; tests.js prüft, dass jedes Beispiel einen gültigen Plan ergibt).
import { defaultCatalog } from './catalog.js';
import { applyWallThicknessSelection, defaultSettings } from './settings.js';

const W = (x, y, width, height) => ({ kind: 'Wand', material: 'Auto', x, y, width, height });
const O = (x, y, width, height) => ({ kind: 'Öffnung', material: 'Auto', x, y, width, height });

export const EXAMPLES = [
  {
    key: 'fenster',
    title: 'Wand 4.00 × 2.50 m mit Fenster',
    settings: {},
    geometry: [W('0.00', '0.00', '4.00', '2.50'), O('1.1975', '0.81962', '1.2075', '1.33653')],
  },
  {
    key: 'tuere-fenster',
    title: 'Wand 5.00 × 2.60 m mit Türe und Fenster, KS 14.5 cm',
    settings: { wallThicknessMm: 145 },
    geometry: [W('0.00', '0.00', '5.00', '2.60'), O('0.65714', '0.000', '0.93036', '2.135'), O('2.8875', '0.810', '1.325', '1.325')],
  },
  {
    key: 'decke',
    title: 'Wand 6.00 × 2.70 m unter einer Decke (Deckenfuge), zwei Fenster, KS 18 cm',
    settings: { wallThicknessMm: 180, topFill: true },
    geometry: [W('0.00', '0.00', '6.00', '2.70'), O('0.9116', '0.840', '1.44257', '1.355'), O('3.64583', '0.840', '1.3125', '1.355')],
  },
  {
    key: 'backstein',
    title: 'Backstein 12.5 cm mit Türe, 1. Schicht mit Halbstein',
    settings: { wallThicknessMm: 125, firstCourseHalf: true },
    geometry: [W('0.00', '0.00', '3.60', '2.40'), O('1.34643', '0.000', '0.90714', '2.0225')],
  },
  {
    key: 'zwei-waende',
    title: 'Zwei Wände nebeneinander, KS 12 cm',
    settings: { wallThicknessMm: 120 },
    geometry: [W('0.00', '0.00', '3.00', '2.50'), W('3.00', '0.00', '2.50', '2.50'), O('0.910', '0.810', '1.050', '1.125'), O('3.78545', '0.000', '0.9291', '1.935')],
  },
];

/** Projekt eines Beispiels (frische Kopie, Material nach Wandstärke wie beim Wählen in der App) */
export function exampleProject(key) {
  const ex = EXAMPLES.find((e) => e.key === key);
  if (!ex) return null;
  const settings = { ...defaultSettings(), ...ex.settings };
  const materials = defaultCatalog();
  applyWallThicknessSelection(settings, materials);
  return { title: ex.title, settings, materials, geometry: ex.geometry.map((g) => ({ ...g })) };
}
