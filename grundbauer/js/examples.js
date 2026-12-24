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
  if (extra.slope) Object.assign(model.slope, extra.slope);
  if (extra.footing) Object.assign(model.footing, extra.footing);
  return model;
}

const EARTH = { group: 'earth', groupTitle: 'Erddruck', groupTitleEn: 'Earth pressure' };
const SHEET = { group: 'sheet', groupTitle: 'Spundwand', groupTitleEn: 'Sheet pile wall' };
const WALL = { group: 'wall', groupTitle: 'Stützmauer', groupTitleEn: 'Retaining wall' };
const SLOPE = { group: 'slope', groupTitle: 'Böschung', groupTitleEn: 'Slope' };
const FOOTING = { group: 'footing', groupTitle: 'Fundament', groupTitleEn: 'Footing' };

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
    id: 'wandneigung-gelaende', ...EARTH,
    title: 'Geneigte Wand, geneigtes Gelände und Auflast',
    titleEn: 'Inclined wall, sloping ground and surcharge',
    model: make({ H: 5, q: 10, alpha: 10, beta: 15, delta: '2/3' }, [
      layer(0, 'active', 2, 18, 32.5, 0),
      layer(1, 'active', 3, 20, 30, 0),
    ]),
  },
  // Obere Schicht: der Abzug aus der Kohäsion ist grösser als der Erddruck – massgebend ist dort der Mindesterddruck
  {
    id: 'kohaesion-mindesterddruck', ...EARTH,
    title: 'Zwei bindige Schichten, Mindesterddruck',
    titleEn: 'Two cohesive layers, minimum earth pressure',
    model: make({ H: 5, q: 0, delta: '2/3' }, [
      layer(0, 'active', 1.5, 19, 25, 12),
      layer(1, 'active', 3.5, 20, 27.5, 5),
    ]),
  },
  // T auf 0.05 m über T_massg aufgerundet: Die Einbindetiefe reicht (Prüfrunde 26-12, Vorschlag 1); die Schicht reicht
  // wie zuvor genau bis zum Wandfuss H + T
  {
    id: 'spundwand-frei', ...SHEET,
    title: 'Spundwand unverankert, ohne Grundwasser',
    titleEn: 'Cantilever sheet pile wall, no groundwater',
    model: make({ mode: 'sheetPile', H: 3.5, q: 10, T: 3.75, delta: '1/3' }, [
      layer(0, 'active', 7.25, 19, 30, 0),
    ], { sheetPile: { anchored: false } }),
  },
  {
    id: 'spundwand-anker', ...SHEET,
    title: 'Spundwand verankert, mit Grundwasser',
    titleEn: 'Anchored sheet pile wall with groundwater',
    model: make({ mode: 'sheetPile', H: 6, q: 10, gws: 4, T: 4.9, delta: '1/3' }, [
      layer(0, 'active', 10.9, 20, 32.5, 0),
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
  // Mehrfach verankert, geschichtet: Durchlaufträger mit allen Bauzuständen
  {
    id: 'spundwand-mehrfach', ...SHEET,
    title: 'Baugrube mehrfach verankert, drei Schichten mit Grundwasser',
    titleEn: 'Multi-anchored excavation, three layers with groundwater',
    model: make({ mode: 'sheetPile', H: 9, q: 10, gws: 6, T: 5.5, delta: '1/3' }, [
      layer(0, 'active', 3, 21, 35, 0),
      layer(1, 'active', 4, 19.5, 27.5, 0),
      layer(2, 'active', 9, 22, 35, 0),
    ], { sheetPile: { anchored: true, method: 'beam', anchors: [1.5, 4.5, 7.5], soil: 'coarse' } }),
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
  {
    id: 'stuetzmauer-sohle-nocke', ...WALL,
    title: 'Stützmauer mit geneigter Sohle, Schubnocke und schräger Krone',
    titleEn: 'Retaining wall with inclined base, shear key and sloping crest',
    model: make({ mode: 'wall', H: 5, q: 10, qCategory: 'Q1', delta: '2/3' }, [
      layer(0, 'active', 5, 19, 32.5, 0, 35),
      layer(1, 'active', 4, 20, 30, 0, 50),
      layer(2, 'passive', 1.5, 20, 30, 0),
    ], { wall: { ...wallSuggestion(5), axis: 'toeL', crownDrop: 10, soleAngle: 5, keyX: 50, keyB: 60, keyT: 40 } }),
  },
  {
    id: 'stuetzmauer-boeschung', ...WALL,
    title: 'Stützmauer unter einer Böschung (β = 20°)',
    titleEn: 'Retaining wall below a slope (β = 20°)',
    model: make({ mode: 'wall', H: 3.5, q: 0, beta: 20, delta: '2/3' }, [
      layer(0, 'active', 3.5, 19, 32.5, 0, 30),
      layer(1, 'active', 3, 20, 32.5, 0, 45),
      layer(2, 'passive', 1, 19, 32.5, 0),
    ], { wall: { ...wallSuggestion(3.5), axis: 'toeL' } }),
  },
  // Böschungen: frei gewählte Werte. Neigung als Verhältnis 1 : n gerundet auf 0.001°.
  {
    id: 'boeschung-lehm', ...SLOPE,
    title: 'Einschnitt in Lehm, 1 : 1.5',
    titleEn: 'Cutting in loam, 1 : 1.5',
    model: make({ mode: 'slope', H: 6, q: 0 }, [
      layer(0, 'active', 6, 20, 27.5, 8),
    ], { slope: { angle: 33.69, Freq: 1.3 } }),
  },
  {
    id: 'boeschung-gws-auflast', ...SLOPE,
    title: 'Zwei Schichten, Grundwasser und Auflast',
    titleEn: 'Two layers, groundwater and surcharge',
    // GWS auf Höhe des Fusses; der massgebende Kreis reicht unter den Fuss in den tonigen Boden und trägt die Auflast
    model: make({ mode: 'slope', H: 8, q: 20, gws: 8 }, [
      layer(0, 'active', 3, 19, 30, 4),
      layer(1, 'active', 5, 20, 20, 10),
    ], { slope: { angle: 26.565, qDist: 1, qWidth: 4, water: 'level', Freq: 1.5 } }),
  },
  {
    id: 'boeschung-hangwasser', ...SLOPE,
    title: 'Hang mit Hangwasser, 1 : 2',
    titleEn: 'Natural slope with seepage water, 1 : 2',
    model: make({ mode: 'slope', H: 5, q: 0, gws: 1 }, [
      layer(0, 'active', 2.5, 20, 32, 2),
      layer(1, 'active', 10, 21, 30, 15),
    ], { slope: { angle: 26.565, water: 'parallel', Freq: 1.3 } }),
  },
  {
    id: 'boeschung-berme', ...SLOPE,
    title: 'Baugrube mit Berme, unten 1 : 1, oben 1 : 1.25',
    titleEn: 'Excavation with a berm, 1 : 1 below, 1 : 1.25 above',
    // Temporäre Baugrube: Berme auf halber Höhe, 2 m breit; massgebend rutscht der obere Teil allein (ohne Berme,
    // durchgehend 1 : 1, wäre F deutlich kleiner)
    model: make({ mode: 'slope', H: 6, q: 10 }, [
      layer(0, 'active', 2.5, 19, 30, 2),
      layer(1, 'active', 10, 20, 28, 8),
    ], { slope: { angle: 45, qDist: 1, Freq: 1.2, berms: [{ z: 3, b: 2, angle: 38.66 }] } }),
  },
  {
    id: 'boeschung-weiche-schicht', ...SLOPE,
    title: 'Böschung über einer weichen Schicht, 1 : 1.5 (freie Gleitfläche)',
    titleEn: 'Slope above a soft layer, 1 : 1.5 (free slip surface)',
    // Dünne weiche Schicht 0.5 … 1 m unter dem Fuss: Die Kreise schneiden sie nur kurz, die freie Gleitfläche nach
    // Spencer läuft auf ihrer Unterkante und ist rund 7 % ungünstiger als der Gleitkreis nach Bishop (massgebend)
    model: make({ mode: 'slope', H: 6, q: 0 }, [
      layer(0, 'active', 6.5, 19.5, 32, 8),
      layer(1, 'active', 0.5, 18.5, 16, 3),
      layer(2, 'active', 10, 21, 34, 20),
    ], { slope: { angle: 33.69, Freq: 1.3, freeSurface: true } }),
  },
  // Fundamente: frei gewählte Werte
  {
    id: 'fundament-streifen-kies', ...FOOTING,
    title: 'Streifenfundament auf Kies, mittig',
    titleEn: 'Strip footing on gravel, centric',
    model: make({ mode: 'footing', H: 5, q: 0 }, [
      layer(0, 'active', 0.8, 18, 30, 0, 25),
      layer(1, 'active', 8, 20, 35, 0, 60),
    ], { footing: { shape: 'strip', b: 1.2, t: 0.8, VG: 280, VQ: 80, zs: 4 } }),
  },
  {
    id: 'fundament-einzel-ausmitte', ...FOOTING,
    title: 'Einzelfundament mit Ausmitte, Lastneigung und Grundwasser',
    titleEn: 'Pad footing with eccentricity, inclined load and groundwater',
    model: make({ mode: 'footing', H: 5, q: 10, gws: 2 }, [
      layer(0, 'active', 1, 18.5, 28, 2, 20),
      layer(1, 'active', 10, 19.5, 26, 8, 18),
    ], { footing: { shape: 'rect', b: 2.2, l: 2.8, t: 1.2, VG: 900, VQ: 350, eb: 0.15, deltaR: 5, zs: 6 } }),
  },
  {
    id: 'fundament-ton-undrainiert', ...FOOTING,
    title: 'Einzelfundament auf weichem Ton, undrainiert',
    titleEn: 'Pad footing on soft clay, undrained',
    model: make({ mode: 'footing', H: 5, q: 0 }, [
      layer(0, 'active', 1, 18, 28, 0, 15),
      layer(1, 'active', 12, 18.5, 0, 40, 6),
    ], { footing: { shape: 'rect', b: 1.8, l: 1.8, t: 1, VG: 350, VQ: 100, zs: 5, netPressure: true } }),
  },
  // Die weiche Schicht liegt unter dem Bruchkörper: Sie zählt nur für die Setzung (ΔJ_s je Schicht)
  {
    id: 'fundament-setzung-schichten', ...FOOTING,
    title: 'Quadratisches Fundament, Setzung in vier Schichten',
    titleEn: 'Square footing, settlement in four layers',
    model: make({ mode: 'footing', H: 5, q: 0 }, [
      layer(0, 'active', 1, 18, 30, 0, 15),
      layer(1, 'active', 5, 19.5, 32.5, 0, 40),
      layer(2, 'active', 4, 20, 27.5, 5, 12),
      layer(3, 'active', 10, 21, 35, 0, 80),
    ], { footing: { shape: 'rect', b: 2.5, l: 2.5, t: 1, VG: 1400, VQ: 400, zs: 9 } }),
  },
  {
    id: 'fundament-baugrube', ...FOOTING,
    title: 'Fundament in der Baugrube: Aushubentlastung, Grundwasser unter der Sohle',
    titleEn: 'Footing in an excavation: excavation unloading, groundwater below the base',
    model: make({ mode: 'footing', H: 5, q: 0, gws: 3.5 }, [
      layer(0, 'active', 2, 19, 30, 0, 20),
      layer(1, 'active', 12, 20, 32.5, 0, 45),
    ], { footing: { shape: 'rect', b: 2.4, l: 3.2, t: 2, VG: 3000, VQ: 1000, zs: 8, netPressure: true } }),
  },
];
