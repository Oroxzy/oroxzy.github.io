// Foto-Import (Dialog: shared/photo-import.js, gemeinsam mit StatiCulator und BeamSmith): Antwort des Foto-Workers in
// ein Modell von Grundbauer übertragen. Ohne Seite und ohne Netz, damit die Tests es prüfen (js/tests-photo.js).
// Auftrag und Antwortformat stehen im Worker (Repo StatiCulator, worker/src/prompt.js, Auftrag „grundbauer“:
// GRUNDBAUER_PROMPT, GRUNDBAUER_SCHEMA):
//   { aufgabe: 'erddruck' | 'ruhedruck' | 'spundwand' | 'stuetzmauer' | 'boeschung' | 'fundament' | 'keine', title,
//     layers: [{ seite: 'aktiv' | 'passiv', h, gamma, phi, c, ME (0 = ohne) }],
//     werte: [{ feld, wert }], optionen: [{ feld, wert }],          Pfade im Modell (model.js), nur was auf dem Blatt steht
//     bermen: [{ z, b, neigung, n }],                               neigung bzw. n 0 = wie der unterste Teil
//     anker: [Tiefe unter OK Gelände],                              nur Spundwand, von oben nach unten; -1 = Tiefe fehlt
//     Böschung mit Koten: H und z bleiben Höhen über dem Fuss, dazu "slope.toeLevel" (Kote des Fusses) → Koten-Eingabe
//     nicht_uebertragen: [Text], hinweise: [Text] }
// Zahlen und Auswahlen kommen als Paare, weil strukturierte Ausgaben höchstens 16 Felder „Zahl oder null“ erlauben.
// Statt "erkannt" meldet "aufgabe": "keine", dass nichts erkannt wurde: Die gemeinsame Meldung des Dialogs spricht
// von einer Trägeraufgabe, darum nimmt isPhotoTask jede Antwort an und photoTaskModel wirft eine eigene Meldung.
import { L } from './i18n.js';
import { emptyModel, wallSuggestion, suggestAnchors, clone, LIMITS, WALL_CM_FIELDS } from './model.js';
import { wallDimSymbol } from './wall-editor.js';
import { chooseSoil, soilsFromText, soilLayers, soilPhotoNote, hydraulicKind } from './soil-classes.js';

// Auftrag an den Worker
export const PHOTO_APP = 'grundbauer';

export const PHOTO_MODES = {
  erddruck: 'earth', ruhedruck: 'atRest', spundwand: 'sheetPile', stuetzmauer: 'wall', boeschung: 'slope', fundament: 'footing',
};

// Felder je Aufgabe (Pfade im Modell); andere Angaben der Antwort gehören nicht zur Aufgabe und bleiben weg – der
// Hinweis nennt sie mit ihrem Wert (Prüfrunde 10.12.2026: β, α, δ beim Ruhedruck wurden still verworfen)
const COMMON = ['H', 'q', 'gws'];
const WALL_FIELDS = WALL_CM_FIELDS.map((key) => `wall.${key}`).concat(['wall.soleAngle', 'wall.keyX', 'wall.keyB', 'wall.keyT']);
const NUMBER_FIELDS = {
  earth: [...COMMON, 'alpha', 'beta', 'T', 'alphaP', 'betaP', 'pSole'],
  atRest: COMMON,
  sheetPile: [...COMMON, 'alpha', 'beta', 'alphaP', 'betaP', 'pSole', 'sheetPile.u'],
  wall: [...COMMON, 'alpha', 'beta', 'alphaP', 'betaP', 'pSole', ...WALL_FIELDS],
  slope: [...COMMON, 'slope.angle', 'slope.n', 'slope.Freq', 'slope.qDist', 'slope.qWidth', 'slope.toeLevel'],
  footing: ['q', 'gws', 'footing.b', 'footing.l', 'footing.t', 'footing.VG', 'footing.VQ', 'footing.eb', 'footing.el',
    'footing.deltaR', 'footing.alpha', 'footing.beta', 'footing.zs'],
};
// Auswahlen: Feld → { Wert der Antwort: Wert im Modell }
const CHOICES = {
  delta: { 0: '0', '1/3': '1/3', '2/3': '2/3' },
  qCategory: { G: 'G', GE: 'GE', Q1: 'Q1', Q2: 'Q2' },
  'sheetPile.anchored': { ja: true, nein: false },
  'sheetPile.soil': { fine: 'fine', coarse: 'coarse' },
  'slope.water': { level: 'level', parallel: 'parallel' },
  'slope.method': { char: 'char', sia267: 'sia267' },
  'footing.shape': { strip: 'strip', rect: 'rect' },
};
const CHOICE_FIELDS = {
  earth: ['delta'],
  atRest: [],
  sheetPile: ['delta', 'sheetPile.anchored', 'sheetPile.soil'],
  wall: ['delta', 'qCategory'],
  slope: ['slope.water', 'slope.method'],
  footing: ['footing.shape'],
};
// Grössen, ohne die die Aufgabe nicht vollständig ist: fehlen sie auf dem Foto, gilt die Vorgabe der App, und der
// Hinweis nennt sie (die Stützmauer ergänzt ihre Masse eigens aus dem Vorschlag zur Wandhöhe)
const KEY_FIELDS = {
  earth: ['H'], atRest: ['H'], sheetPile: ['H', 'q'], wall: ['H'], slope: ['H', 'slope.angle'],
  footing: ['footing.b', 'footing.t', 'footing.VG'],
};

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);
const texts = (value) => (Array.isArray(value) ? value.filter((text) => typeof text === 'string' && text.trim()).map((text) => text.trim()) : []);
const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);
const round = (value, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;
const num = (value) => String(round(value, 3));
// Neigung 1 : n in Grad (auf 0.001° wie die Eingabe „1 : n“ der Böschung)
const angleOfN = (n) => (isNum(n) && n > 0 ? round(Math.atan(1 / n) * 180 / Math.PI, 3) : NaN);

function getPath(object, path) {
  return path.split('.').reduce((target, key) => (target && typeof target === 'object' ? target[key] : undefined), object);
}

function setPath(object, path, value) {
  const keys = path.split('.');
  let target = object;
  for (const key of keys.slice(0, -1)) {
    if (!target[key] || typeof target[key] !== 'object') target[key] = {};
    target = target[key];
  }
  target[keys[keys.length - 1]] = value;
}

// Name einer Grösse für die Hinweise: Wort und Zeichen wie im Eingabefeld, nie der Pfad im Modell
function fieldName(path) {
  const names = {
    H: ['Höhe H', 'height H'], q: ['Auflast q', 'surcharge q'], 'slope.angle': ['Neigung β', 'inclination β'],
    alpha: ['Wandneigung α', 'wall inclination α'], beta: ['Geländeneigung β', 'ground inclination β'], delta: ['Wandreibung δ/φ', 'wall friction δ/φ'],
    alphaP: ['Wandneigung α_p', 'wall inclination α_p'], betaP: ['Geländeneigung β_p', 'ground inclination β_p'], pSole: ['Auflast vor der Wand p_Sohle', 'surcharge in front of the wall p_exc'],
    gws: ['Grundwasserspiegel z_GWS', 'groundwater level z_GWL'], qCategory: ['Kategorie der Auflast', 'surcharge category'], T: ['Einbindetiefe T', 'embedment T'],
    'footing.b': ['Breite b', 'width b'], 'footing.l': ['Länge l', 'length l'], 'footing.t': ['Einbindetiefe t', 'embedment t'],
    'footing.VG': ['ständige Last V_G', 'permanent load V_G'], 'footing.VQ': ['veränderliche Last V_Q', 'variable load V_Q'],
    'footing.eb': ['Ausmitte e_b', 'eccentricity e_b'], 'footing.el': ['Ausmitte e_l', 'eccentricity e_l'], 'footing.deltaR': ['Lastneigung δ_R', 'load inclination δ_R'],
    'footing.alpha': ['Sohlneigung α', 'base inclination α'], 'footing.beta': ['Geländeneigung β', 'ground inclination β'], 'footing.zs': ['Einflusstiefe z_s', 'influence depth z_s'],
    'footing.shape': ['Form', 'shape'],
    'slope.n': ['Neigung 1 : n, n', 'inclination 1 : n, n'], 'slope.Freq': ['erforderliche Sicherheit F_erf', 'required factor of safety F_req'],
    'slope.qDist': ['Abstand der Auflast a', 'distance of the surcharge a'], 'slope.qWidth': ['Breite der Auflast b', 'width of the surcharge b'], 'slope.toeLevel': ['Kote des Fusses', 'level of the toe'],
    'slope.water': ['Wasser', 'water'], 'slope.method': ['Nachweis', 'check'],
    'sheetPile.u': ['Kopfüberstand u', 'head projection u'], 'sheetPile.soil': ['Bodenart', 'soil type'], 'sheetPile.anchored': ['Anker', 'anchors'],
    'wall.soleAngle': ['Sohlneigung α_s', 'base inclination α_s'],
  };
  const entry = names[path];
  if (entry) return L(entry[0], entry[1]);
  if (path.startsWith('wall.')) {
    const [base, sub] = wallDimSymbol(path.slice(5));
    return sub ? `${base}_${sub}` : base;
  }
  return L('unbekannte Angabe', 'unknown value');
}

// Wert einer Auswahl für die Hinweise, wie er in der Liste steht
function choiceName(path, value) {
  const names = {
    'sheetPile.anchored': { ja: ['ja', 'yes'], nein: ['nein', 'no'] },
    'sheetPile.soil': { fine: ['feinkörnig', 'fine-grained'], coarse: ['grobkörnig', 'coarse-grained'] },
    'slope.water': { level: ['waagrechter GWS', 'horizontal GWL'], parallel: ['Hangwasser', 'seepage parallel to the ground'] },
    'slope.method': { char: ['Kap. 9', 'ch. 9'], sia267: ['SIA 267', 'SIA 267'] },
    'footing.shape': { strip: ['Streifen', 'strip'], rect: ['Rechteck', 'rectangle'] },
    qCategory: { G: ['ständig', 'permanent'], GE: ['ständig (Erddruck)', 'permanent (earth pressure)'], Q1: ['veränderlich', 'variable'], Q2: ['veränderlich', 'variable'] },
  };
  const entry = names[path] && Object.hasOwn(names[path], value) ? names[path][value] : null;
  return entry ? L(entry[0], entry[1]) : String(value).slice(0, 20);
}

function unitOf(path, model = null) {
  if (path === 'q' || path === 'pSole') return ' kN/m²';
  if (['slope.angle', 'alpha', 'beta', 'alphaP', 'betaP', 'footing.alpha', 'footing.beta', 'footing.deltaR', 'wall.soleAngle'].includes(path)) return '°';
  if (path.startsWith('wall.')) return ' cm';
  if (path === 'footing.VG' || path === 'footing.VQ') return model && model.mode === 'footing' && model.footing.shape === 'strip' ? ' kN/m' : ' kN';
  if (path === 'slope.Freq' || path === 'slope.n' || fieldName(path) === L('unbekannte Angabe', 'unknown value')) return '';
  return ' m';
}

// Ist die Antwort eine Aufgabe? Grundbauer nimmt jede Antwort an und meldet „nichts erkannt“ selbst (photoTaskModel)
export function isPhotoTask(task) {
  return !!task && typeof task === 'object';
}

// { model, lost, given }: model ist roh (app.js gibt es an sanitizeModel), lost sind kurze Texte für den Abschnitt
// „Weggelassen oder von der App ergänzt“ des Hinweises, given die Pfade, die vom Foto stammen. base(mode) liefert das
// Ausgangsmodell der Aufgabe (app.js: wie „Neu“ mit den Vorgaben des Modus; ohne: emptyModel). Wirft, wenn die
// Antwort keine Grundbau-Aufgabe ist.
export function photoTaskModel(task, base = null) {
  const notes = texts(task && task.hinweise);
  const mode = task && Object.hasOwn(PHOTO_MODES, task.aufgabe) ? PHOTO_MODES[task.aufgabe] : null;
  if (!mode) {
    throw new Error(`${L('Auf dem Foto wurde keine Grundbau-Aufgabe erkannt.', 'No geotechnical task was recognised in the photo.')}${notes.length ? ` ${notes.join(' ')}` : ''}`);
  }
  const start = typeof base === 'function' ? base(mode) : null;
  const model = start ? clone(start) : emptyModel();
  model.mode = mode;
  model.title = typeof task.title === 'string' && task.title.trim() ? task.title.trim().slice(0, LIMITS.title) : L('Aufgabe aus Foto', 'Task from photo');
  const lost = texts(task.nicht_uebertragen);
  const given = new Set();

  // Schichten: Böschung, Fundament und Ruhedruck kennen nur die Erdseite. γ oder φ ohne Angabe auf dem Blatt kommt als −1
  // (Worker seit 24.12.2026), beim älteren Worker als 0: φ = 0 ohne Kohäsion trägt nichts und gilt darum auch als
  // fehlend; mit Kohäsion heisst es undrainiert. Steht eine Bodenklasse auf dem Blatt (boden, z. B. „CL / CM“; ältere
  // Worker liefern das Feld nicht), füllt ihr Schätzwert, was fehlt; sonst bleibt das Feld leer und wird genannt.
  const several = new Map(); // Schicht → alle Klassen auf dem Blatt, wenn es mehr als eine ist
  const tied = new Map(); // Schicht → Klassen, zwischen denen der Nutzer wählen muss
  const classes = new Map(); // Schicht → Klassen vom Blatt
  let layers = list(task.layers).map((item) => {
    const c = isNum(item.c) ? item.c : 0;
    const layer = {
      side: item.seite === 'passiv' ? 'passive' : 'active',
      h: item.h, gamma: isNum(item.gamma) && item.gamma > 0 ? item.gamma : null,
      phi: isNum(item.phi) && (item.phi > 0 || (item.phi === 0 && c > 0)) ? item.phi : null, c,
      ME: isNum(item.ME) && item.ME > 0 ? item.ME : null,
    };
    const soils = soilsFromText(item.boden);
    classes.set(layer, soils);
    // Gleiches kleinstes φ (SC / ML) und kein γ auf dem Blatt: Schwer gibt mehr Erddruck, leicht weniger Widerstand –
    // keine Wahl liegt immer auf der sicheren Seite. Die Klasse bleibt offen, der Nutzer entscheidet
    const equal = soils.filter((soil) => soil.phi === soils[0].phi);
    if (equal.length > 1 && layer.gamma === null) tied.set(layer, equal);
    else {
      if (soils.length) chooseSoil(layer, soils[0].key);
      if (soils.length > equal.length) several.set(layer, soils); // sonst ist es gleich, welche
    }
    return layer;
  });
  // φ = 0 (undrainiert) kennt nur das Fundament; die anderen Aufgaben verlangen φ ≥ 0.1° (Prüfrunde 5, O2: das Feld
  // wurde rot). Mit 0.1° rechnen und es sagen.
  const phiMin = LIMITS.phi[0];
  if (mode !== 'footing') {
    const zero = [];
    layers.forEach((layer, i) => {
      if (isNum(layer.phi) && layer.phi >= 0 && layer.phi < phiMin) {
        layer.phi = phiMin;
        zero.push(i + 1);
      }
    });
    if (zero.length) {
      lost.push(L(`Mit φ = 0 (undrainiert) rechnet diese Aufgabe nicht. Eingesetzt ist φ = ${num(phiMin)}°: Schicht ${zero.join(', ')}.`,
        `This task cannot be calculated with φ = 0 (undrained). φ = ${num(phiMin)}° is used instead: layer ${zero.join(', ')}.`));
    }
  }
  if (['slope', 'footing', 'atRest'].includes(mode) && layers.some((layer) => layer.side === 'passive')) {
    layers = layers.filter((layer) => layer.side === 'active');
    lost.push(mode === 'atRest'
      ? L('Schichten vor der Wand (passive Seite): Der Ruhedruck rechnet nur mit den Schichten ab OK Gelände.', 'Layers in front of the wall (passive side): at-rest pressure only uses the layers from ground level.')
      : L('Schichten der passiven Seite: Diese Aufgabe rechnet nur mit den Schichten ab OK Gelände.', 'Layers of the passive side: this task only uses the layers from ground level.'));
  }
  if (layers.length > LIMITS.layers) {
    lost.push(L(`Nur die ersten ${LIMITS.layers} Schichten übernommen.`, `Only the first ${LIMITS.layers} layers imported.`));
    layers = layers.slice(0, LIMITS.layers);
  }
  layers.forEach((layer, id) => { layer.id = id; });
  model.layers = layers;
  const numbered = soilLayers(model).map((item) => ({ ...item, name: `${L('Schicht', 'layer')} ${item.nr}${item.side ? ` ${item.side}` : ''}` }));
  const guessed = soilPhotoNote(numbered);
  if (guessed) lost.push(guessed);
  const keys = (soils) => soils.map((soil) => soil.key).sort().join(' / ');
  const chosen = numbered.filter(({ layer }) => several.has(layer)).map(({ layer, name }) => `${name} ${keys(several.get(layer))} → ${layer.soil}`);
  const open = numbered.filter(({ layer }) => tied.has(layer)).map(({ layer, name }) => `${name} ${keys(tied.get(layer))}`);
  if (open.length) lost.push(L(`Mehrere Bodenklassen passen, sie haben dasselbe φ, aber ein anderes γ: ${open.join('; ')} – bitte die Klasse unter der Schicht wählen.`, `Several soil classes fit; they have the same φ but a different γ: ${open.join('; ')} – please choose the class below the layer.`));
  if (chosen.length) lost.push(L(`Mehrere Bodenklassen auf dem Foto, genommen ist die mit dem kleineren φ: ${chosen.join('; ')}.`, `Several soil classes in the photo, the one with the smaller φ is used: ${chosen.join('; ')}.`));
  const absent = numbered.flatMap(({ layer, name }) => [['phi', 'φ'], ['gamma', 'γ']].filter(([field]) => layer[field] === null).map(([, sym]) => `${sym} (${name})`));
  if (absent.length) lost.push(L(`Auf dem Foto nicht gefunden: ${absent.join(', ')} – bitte eingeben oder die Bodenklasse wählen.`, `Not found in the photo: ${absent.join(', ')} – please enter the value or choose the soil class.`));
  const cu = mode === 'footing' ? numbered.filter(({ layer }) => layer.phi === 0 && (layer.soil || tied.has(layer))).map(({ name }) => name) : [];
  if (cu.length) lost.push(L(`φ = 0 mit Kohäsion als undrainiert (c_u) gelesen: ${cu.join(', ')} – bitte prüfen.`, `φ = 0 with cohesion read as undrained (c_u): ${cu.join(', ')} – please check.`));
  if (!model.layers.some((layer) => layer.side === 'active')) {
    lost.push(L('Keine Bodenschicht erkannt – bitte die Schichten mit γ, φ und c eingeben.', 'No soil layer recognised – please enter the layers with γ, φ and c.'));
  }

  // Zahlen
  const numbers = new Set(NUMBER_FIELDS[mode]);
  const unused = [];
  const named = (feld) => (typeof feld === 'string' && feld ? feld.slice(0, 40) : '?');
  for (const item of list(task.werte)) {
    if (!numbers.has(item.feld) && isNum(item.wert)) unused.push(`${fieldName(named(item.feld))} = ${num(item.wert)}${unitOf(named(item.feld))}`);
    if (!numbers.has(item.feld) || !isNum(item.wert)) continue;
    if (item.feld === 'slope.n') {
      const angle = angleOfN(item.wert);
      if (!Number.isFinite(angle) || given.has('slope.angle')) continue;
      setPath(model, 'slope.angle', angle);
      given.add('slope.angle');
      continue;
    }
    setPath(model, item.feld, item.wert);
    given.add(item.feld);
    // Kote des Böschungsfusses auf dem Blatt (Worker seit 10.12.2026): die Höhen als Koten zeigen wie auf dem Blatt
    if (item.feld === 'slope.toeLevel') setPath(model, 'slope.heights', 'levels');
  }
  // Auswahlen
  const choices = new Set(CHOICE_FIELDS[mode]);
  for (const item of list(task.optionen)) {
    if (!choices.has(item.feld) && (typeof item.wert === 'string' || isNum(item.wert))) unused.push(`${fieldName(named(item.feld))} = ${choiceName(item.feld, item.wert)}`);
    if (!choices.has(item.feld) || !CHOICES[item.feld] || !Object.hasOwn(CHOICES[item.feld], item.wert)) continue;
    setPath(model, item.feld, CHOICES[item.feld][item.wert]);
    given.add(item.feld);
  }

  const foreign = mode === 'sheetPile' || !Array.isArray(task.anker) ? [] : task.anker.filter(isNum);
  if (foreign.length) unused.push(foreign.length === 1 ? L('1 Anker', '1 anchor') : L(`${foreign.length} Ankerlagen`, `${foreign.length} anchor levels`));
  if (unused.length) {
    const why = mode === 'atRest'
      ? L('wirkt beim Ruhedruck nicht (gerechnet mit waagrechtem Gelände, lotrechter Wand und ohne Wandreibung)', 'has no effect for at-rest pressure (calculated with level ground, vertical wall and no wall friction)')
      : L('gehört nicht zu dieser Aufgabe', 'is not part of this task');
    lost.push(L(`Nicht übernommen, ${why}: ${unused.join(', ')}.`, `Not imported, ${why}: ${unused.join(', ')}.`));
  }
  if (mode === 'atRest' && model.layers.some((layer) => isNum(layer.c) && layer.c > 0)) {
    lost.push(L('Kohäsion c: wirkt beim Ruhedruck nicht (E_0 ohne c).', 'Cohesion c: has no effect for at-rest pressure (E_0 without c).'));
  }
  if (mode === 'slope') slopeBerms(model, task, lost);
  if (mode === 'wall') wallDimensions(model, given, lost);
  if (mode === 'sheetPile') {
    sheetAnchors(model, task, given, lost);
    sheetSoil(model, classes, given, lost);
  }
  if (mode === 'footing') footingShape(model, given, lost);

  // fehlende Hauptgrössen: Vorgabe der App, im Hinweis genannt
  const missing = KEY_FIELDS[mode].filter((path) => !given.has(path) && isNum(getPath(model, path)));
  if (missing.length) {
    const items = missing.map((path) => `${fieldName(path)} = ${num(getPath(model, path))}${unitOf(path, model)}`).join(', ');
    lost.push(L(`Ohne Angabe auf dem Foto, Vorgabe übernommen: ${items}.`, `Not given in the photo, default used: ${items}.`));
  }
  return { model, lost, given: [...given] };
}

// Bermen der Böschung (höchstens 3, aufsteigend; Neigung darüber in Grad oder 1 : n, 0 = wie der unterste Teil)
function slopeBerms(model, task, lost) {
  let berms = list(task.bermen).filter((berm) => isNum(berm.z) && isNum(berm.b))
    .map((berm) => {
      const angle = isNum(berm.neigung) && berm.neigung > 0 ? berm.neigung : angleOfN(berm.n);
      return { z: berm.z, b: berm.b, angle: Number.isFinite(angle) ? angle : null };
    })
    .sort((a, b) => a.z - b.z);
  if (berms.length > LIMITS.berms) {
    lost.push(L(`Nur die untersten ${LIMITS.berms} Bermen übernommen.`, `Only the lowest ${LIMITS.berms} berms imported.`));
    berms = berms.slice(0, LIMITS.berms);
  }
  model.slope.berms = berms;
}

// Ankerlagen der Spundwand (Worker seit 24.12.2026; ältere liefern das Feld nicht): Ab zwei Lagen rechnet Grundbauer den
// Durchlaufträger mit den Tiefen vom Blatt. Eine einzelne bleibt beim Weg nach Kap. 8 mit dem Anker auf 0.2 · H – liegt
// sie auf dem Blatt woanders, sagt es der Hinweis; die Tiefe steht bereit, wenn der Nutzer umstellt. Die Tiefe -1 heisst
// „nicht auf dem Blatt“: Solche Lagen verteilen sich gleichmässig zwischen ihren Nachbarn.
const NO_DEPTH = -1;
function sheetAnchors(model, task, given, lost) {
  const all = Array.isArray(task.anker) ? task.anker.filter(isNum) : [];
  if (!all.length) return;
  const sheet = model.sheetPile;
  sheet.anchored = true;
  given.add('sheetPile.anchored');
  const count = Math.min(all.length, LIMITS.anchors);
  const known = all.filter((z) => z !== NO_DEPTH).sort((a, b) => a - b);
  const sorted = all.map((z) => (z === NO_DEPTH ? null : known.shift()));
  const depth = (z) => `${num(z)} m`;
  const table = round(0.2 * model.H, 2);
  if (count === 1 && sorted[0] === null) {
    lost.push(L(`Die Tiefe des Ankers steht nicht auf dem Foto: Der Rechenweg nach Kap. 8 setzt ihn auf 0.2 · H = ${depth(table)}.`,
      `The depth of the anchor is not in the photo: the method of chapter 8 places it at 0.2 · H = ${depth(table)}.`));
    return;
  }
  // zuerst alle Lagen verteilen, dann kürzen: sonst rückten die obersten fünf bis zur Sohle auseinander
  const anchors = all.some((z) => z !== NO_DEPTH) || all.length > count ? fillDepths(sorted, model.H).slice(0, count) : suggestAnchors(model.H, count);
  sheet.anchors = anchors;
  if (count === 1) {
    if (Math.abs(sorted[0] - table) > 0.1 + 1e-9) {
      lost.push(L(`Der Anker liegt auf dem Foto ${depth(sorted[0])} unter OK Gelände. Der Rechenweg nach Kap. 8 setzt ihn auf 0.2 · H = ${depth(table)} und gilt nicht für diese Tiefe; dafür bei „Anker“ „1 bis 5 Anker in freier Tiefe“ wählen.`,
        `In the photo the anchor lies ${depth(sorted[0])} below ground level. The method of chapter 8 places it at 0.2 · H = ${depth(table)} and is not valid for this depth; for that, choose “1 to 5 anchors, any depth” under “Anchors”.`));
    }
    return;
  }
  sheet.method = 'beam';
  given.add('sheetPile.anchors');
  if (all.length > count) {
    lost.push(L(`Auf dem Foto sind ${all.length} Ankerlagen, Grundbauer rechnet höchstens ${count}: Nur die obersten ${count} sind übernommen, das Ergebnis gilt nicht für die ganze Wand.`,
      `The photo shows ${all.length} anchor levels, Grundbauer calculates at most ${count}: only the top ${count} are imported, the result is not valid for the whole wall.`));
  }
  const filled = anchors.map((z, i) => (sorted[i] === null ? `${L('Anker', 'anchor')} ${i + 1}: ${depth(z)}` : '')).filter(Boolean);
  if (filled.length) {
    lost.push(L(`Ankertiefe nicht auf dem Foto, gleichmässig verteilt: ${filled.join(', ')} – bitte prüfen.`, `Anchor depth not in the photo, evenly spaced: ${filled.join(', ')} – please check.`));
  }
}

// Bodenart für den hydraulischen Grundbruch aus den Bodenklassen vom Blatt. Die KI nahm für SM (siltiger Sand)
// „grobkörnig“, weil die Klassifikation ihn so einteilt; mit 1.56 statt 1.78 wird die Einbindetiefe zu klein (Fund des
// Nutzers 28.12.2026). Es zählt der Boden unter der Sohle: die Schichten vor der Wand, sonst die der Erdseite, die tiefer
// als H reichen. Ein siltiger oder toniger genügt für „feinkörnig“ (sichere Seite); „grobkörnig“ setzt die App selbst nur,
// wenn die Antwort nichts sagt und alle Schichten sauberer Kies sind.
function sheetSoil(model, classes, given, lost) {
  let below = model.layers.filter((layer) => layer.side === 'passive');
  if (!below.length) {
    let bottom = 0;
    below = model.layers.filter((layer, i, all) => {
      bottom += isNum(layer.h) ? layer.h : 0;
      return i === all.length - 1 || !(bottom <= model.H + 1e-9);
    });
  }
  const kinds = below.map((layer) => (classes.get(layer) || []).map((soil) => ({ key: soil.key, kind: hydraulicKind(soil.key) })));
  const fine = [...new Set(kinds.flat().filter((item) => item.kind === 'fine').map((item) => item.key))];
  if (fine.length) {
    const changed = model.sheetPile.soil === 'coarse';
    model.sheetPile.soil = 'fine';
    given.add('sheetPile.soil');
    if (changed && isNum(model.gws) && model.gws < model.H) {
      lost.push(L(`Bodenart für den hydraulischen Grundbruch: „feinkörnig“ gesetzt, weil der Boden unter der Baugrubensohle siltig oder tonig ist (${fine.join(', ')}).`,
        `Soil type for hydraulic heave: set to “fine-grained” because the soil below the excavation level is silty or clayey (${fine.join(', ')}).`));
    }
  } else if (!given.has('sheetPile.soil') && kinds.length && kinds.every((list) => list.length && list.every((item) => item.kind === 'coarse'))) {
    model.sheetPile.soil = 'coarse';
    given.add('sheetPile.soil');
  }
}

// Fehlende Tiefen (null) gleichmässig zwischen die Nachbarn setzen; oben zählt OK Gelände, unten die Sohle
function fillDepths(list, H) {
  const out = list.slice();
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) continue;
    let end = i;
    while (end < out.length && out[end] === null) end++;
    const top = i ? out[i - 1] : 0;
    const bottom = end < out.length ? out[end] : Math.max(H, top);
    const step = (bottom - top) / (end - i + 1);
    for (let k = i; k < end; k++) out[k] = round(top + step * (k - i + 1), 1);
  }
  return out;
}

function wallDimText(key, value) {
  if (key === 'keyX' || key === 'keyB' || key === 'keyT') return `${key} = ${num(value)} cm`;
  const [base, sub] = wallDimSymbol(key);
  return `${sub ? `${base}_${sub}` : base} = ${num(value)} cm`;
}

// Masse der Stützmauer: Fehlendes aus dem Vorschlag zur Wandhöhe (wie die Desktop-App), mit zwei Ausnahmen, die der
// Form auf dem Blatt näher sind: ohne Dicke oben ist die Wand gleich dick, ohne Dicke am Sporn- bzw. Fersenende ist
// das Fundament gleich dick wie unter der Wand. Ohne H gilt der Geländesprung gleich der Wandhöhe.
function wallDimensions(model, given, lost) {
  const wall = model.wall;
  const has = (key) => given.has(`wall.${key}`);
  // Masse in Metern statt cm (Prüfrunde 5, O1: h_W 4, b_W 0.4 … ergab eine 4 cm hohe Mauer ohne Eingabefehler): sind
  // alle gelieferten Masse kleiner als 20 und ist h_W dabei (sonst alle kleiner als 5: eine Nocke von 15 cm allein
  // bleibt cm), sind es Meter – mal 100 und im Hinweis sagen
  const cmKeys = [...WALL_CM_FIELDS, 'keyX', 'keyB', 'keyT'].filter((key) => has(key) && isNum(wall[key]) && wall[key] > 0);
  const below = (limit) => cmKeys.every((key) => wall[key] < limit);
  if (cmKeys.length && below(20) && (cmKeys.includes('hW') || below(5))) {
    for (const key of cmKeys) wall[key] = round(wall[key] * 100, 4);
    lost.push(L(`Masse der Mauer in Metern erkannt und in cm umgerechnet (z. B. ${wallDimText(cmKeys[0], wall[cmKeys[0]])}) – bitte prüfen.`,
      `Wall dimensions recognised in metres and converted to cm (e.g. ${wallDimText(cmKeys[0], wall[cmKeys[0]])}) – please check.`));
  }
  if (!given.has('H') && has('hW') && isNum(wall.hW) && wall.hW > 0) {
    model.H = round(wall.hW / 100, 4);
    given.add('H');
    lost.push(L(`Geländesprung H ohne Angabe: gleich der Wandhöhe h_W gesetzt (${num(model.H)} m).`, `Retained height H not given: set equal to the wall height h_W (${num(model.H)} m).`));
  }
  const suggestion = wallSuggestion(has('hW') && isNum(wall.hW) && wall.hW > 0 ? wall.hW / 100 : model.H);
  const filled = [];
  for (const key of WALL_CM_FIELDS) {
    if (has(key)) continue;
    let value = suggestion[key];
    if (key === 'bWtop' && has('bW')) value = wall.bW;
    else if ((key === 'hFL' || key === 'hFR') && has('hFM')) value = wall.hFM;
    else if (key === 'crown') value = 0;
    else {
      const [base, sub] = wallDimSymbol(key);
      filled.push(`${sub ? `${base}_${sub}` : base} = ${num(value)} cm`);
    }
    wall[key] = value;
  }
  if (filled.length) {
    lost.push(L(`Masse der Mauer ohne Angabe auf dem Foto, aus dem Vorschlag zur Wandhöhe: ${filled.join(', ')}.`, `Wall dimensions not given in the photo, from the suggestion for the wall height: ${filled.join(', ')}.`));
  }
  // Nocke ohne Lage: vorn bündig mit der Wand (wie die neue Nocke im Lösungsvorschlag), im Hinweis genannt
  if (has('keyT') && has('keyB') && !has('keyX') && isNum(wall.keyT) && wall.keyT > 0) {
    wall.keyX = isNum(wall.bL) ? wall.bL : 0;
    lost.push(L(`Lage der Schubnocke ohne Angabe: vorn bündig mit der Wand gesetzt, x = b_L = ${num(wall.keyX)} cm.`, `Position of the shear key not given: set flush with the front of the wall, x = b_L = ${num(wall.keyX)} cm.`));
  }
}

// Fundament: ohne Form ein Einzelfundament, wenn eine Länge da ist, sonst ein Streifen; ein Einzelfundament ohne
// Länge ist quadratisch; ohne Lasten V_G = V_Q = 0 statt der Vorgabe 1000 kN
function footingShape(model, given, lost) {
  const ft = model.footing;
  if (!given.has('footing.shape')) ft.shape = given.has('footing.l') ? 'rect' : 'strip';
  if (ft.shape === 'rect' && !given.has('footing.l') && isNum(ft.b)) {
    ft.l = ft.b;
    lost.push(L(`Länge l ohne Angabe: quadratisch gesetzt, l = b = ${num(ft.b)} m.`, `Length l not given: set square, l = b = ${num(ft.b)} m.`));
  }
  if (!given.has('footing.VG') && !given.has('footing.VQ')) {
    ft.VG = 0;
    ft.VQ = 0;
    given.add('footing.VG');
    lost.push(L('Keine Last erkannt: V_G und V_Q sind 0 – bitte die Lasten eingeben.', 'No load recognised: V_G and V_Q are 0 – please enter the loads.'));
  } else if (!given.has('footing.VG')) {
    ft.VG = 0;
    given.add('footing.VG');
  }
}
