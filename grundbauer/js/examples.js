// Beispiele von Grundbauer Web. Läuft ohne DOM (Node-Tests).
// Alle Zahlen sind frei gewählte, übliche Bodenkennwerte – keine Werte aus Kursunterlagen. Bei den Spundwänden bleiben
// die Beiwerte α, β, δ leer: φ liegt auf einer Zeile der Tabelle Kap. 8 (js/kap8-table.js), die App liest sie dort ab.
// Jedes Beispiel: { id, title, titleEn, group, groupTitle, groupTitleEn, model } – model geht durch sanitizeModel.
import { defaultModel, emptyModel, defaultWall, wallSuggestion } from './model.js';

const layer = (id, side, h, gamma, phi, c = 0, ME = null) => ({ id, side, h, gamma, phi, c, ME });

function make(changes, layers, extra = {}) {
  const model = emptyModel();
  Object.assign(model, changes);
  model.layers = layers;
  model.wall = defaultWall(model.H);
  if (extra.sheetPile) Object.assign(model.sheetPile, extra.sheetPile);
  if (extra.wall) Object.assign(model.wall, extra.wall);
  return model;
}

const EARTH = { group: 'earth', groupTitle: 'Erddruck', groupTitleEn: 'Earth pressure' };
const SHEET = { group: 'sheet', groupTitle: 'Spundwand', groupTitleEn: 'Sheet pile wall' };
const WALL = { group: 'wall', groupTitle: 'Stützmauer', groupTitleEn: 'Retaining wall' };

export const EXAMPLES = [
  {
    id: 'start', ...EARTH,
    title: 'Zwei Schichten, geneigtes Gelände',
    titleEn: 'Two layers, sloping ground',
    // Startbeispiel der Desktop-App
    model: defaultModel(),
  },
  {
    id: 'kohaesion-gws', ...EARTH,
    title: 'Bindige Schicht und Grundwasser',
    titleEn: 'Cohesive layer and groundwater',
    model: make({ H: 6, q: 10, gws: 3.5, delta: '2/3' }, [
      layer(0, 'active', 2.5, 19, 30, 0),
      layer(1, 'active', 3.5, 20, 25, 8),
    ]),
  },
  {
    id: 'passiv', ...EARTH,
    title: 'Wand mit Einbindung: aktiv und passiv',
    titleEn: 'Embedded wall: active and passive',
    model: make({ H: 5, q: 10, T: 2.5, delta: '2/3' }, [
      layer(0, 'active', 3, 19, 30, 0),
      layer(1, 'active', 4.5, 20, 32.5, 0),
      layer(2, 'passive', 2.5, 20, 32.5, 0),
    ]),
  },
  {
    id: 'ruhedruck', ...EARTH,
    title: 'Ruhedruck auf eine Kellerwand',
    titleEn: 'At-rest pressure on a basement wall',
    model: make({ mode: 'atRest', H: 3, q: 5, delta: '2/3' }, [
      layer(0, 'active', 1.2, 18, 30, 0),
      layer(1, 'active', 1.8, 20, 35, 0),
    ]),
  },
  {
    id: 'spundwand-frei', ...SHEET,
    title: 'Spundwand unverankert, ohne Grundwasser',
    titleEn: 'Cantilever sheet pile wall, no groundwater',
    model: make({ mode: 'sheetPile', H: 3.5, q: 10, T: 3, delta: '1/3' }, [
      layer(0, 'active', 6.5, 19, 30, 0),
    ], { sheetPile: { anchored: false } }),
  },
  {
    id: 'spundwand-anker', ...SHEET,
    title: 'Spundwand verankert, mit Grundwasser',
    titleEn: 'Anchored sheet pile wall with groundwater',
    model: make({ mode: 'sheetPile', H: 6, q: 10, gws: 4, T: 4, delta: '1/3' }, [
      layer(0, 'active', 10, 20, 32.5, 0),
    ], { sheetPile: { anchored: true } }),
  },
  // Fall 2 (GWS zwischen Sohle und Fuss): kein Grundbruch-Nachweis nötig, T schon so tief wie verlangt
  {
    id: 'spundwand-fall2', ...SHEET,
    title: 'Spundwand unverankert, Grundwasser unter der Sohle (Fall 2)',
    titleEn: 'Cantilever sheet pile wall, groundwater below the base (case 2)',
    model: make({ mode: 'sheetPile', H: 3.5, q: 10, gws: 4.5, T: 5.25, delta: '1/3' }, [
      layer(0, 'active', 10, 20, 30, 0),
    ], { sheetPile: { anchored: false } }),
  },
  // Fall 4 (GWS über H/2), grobkörniger Boden: Mit T = 5 m reicht der Grundbruch nicht, „übernehmen“ führt auf T_massg
  {
    id: 'spundwand-fall4', ...SHEET,
    title: 'Spundwand verankert, hoher Grundwasserspiegel (Fall 4)',
    titleEn: 'Anchored sheet pile wall, high groundwater level (case 4)',
    model: make({ mode: 'sheetPile', H: 5, q: 10, gws: 1.5, T: 5, delta: '1/3' }, [
      layer(0, 'active', 15, 20, 27.5, 0),
    ], { sheetPile: { anchored: true, soil: 'coarse' } }),
  },
  {
    id: 'stuetzmauer', ...WALL,
    title: 'Winkelstützmauer mit Vorschlagswerten',
    titleEn: 'Cantilever retaining wall with suggested dimensions',
    model: make({ mode: 'wall', H: 4, q: 10, qCategory: 'Q1', delta: '2/3' }, [
      layer(0, 'active', 4, 20, 30, 0, 30),
      layer(1, 'active', 3, 20, 32.5, 0, 40),
      layer(2, 'passive', 1, 20, 32.5, 0),
    ], { wall: { ...wallSuggestion(4), axis: 'toeL' } }),
  },
];
