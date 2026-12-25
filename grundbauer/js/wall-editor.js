// Editor der Stützmauer in der Eingabekarte: die Mauer im Massstab auf einem Raster, Massketten mit Masszahlen (cm
// bzw. °), Ziehgriffe an den Punkten, die ein Mass bestimmen, und die vier Punkte der Kippachse auf der Sohle.
//
// Der obere Teil läuft ohne DOM (Node-Tests in tests-wall-editor.js): Geometrie, Raster, Rasten, Grenzen, die
// Schalter und die Zeichnung als SVG-Text. Der untere Teil (createWallEditor) hängt die Zeichnung in die Seite: Ziehen
// mit Maus, Stift und Finger, Pfeiltasten, Feld in der Zeichnung.
//
// Koordinaten wie im Rechenkern (retaining-wall.js buildGeometry), hier in cm mit y nach OBEN: x ab der Spornspitze
// nach rechts (zur Erdseite), y ab der Sohle an der Spornspitze. Der Rechenkern gibt seine Geometrie erst mit einem
// gültigen Modell heraus; der Editor muss auch halbfertige Eingaben zeichnen und rechnet die wenigen Punkte deshalb
// selbst (tests-wall-editor.js vergleicht sie mit computeWall).
//
// Masse: die neun Masse der Mauer (WALL_DIMENSIONS, cm), die Wandneigung α (model.alpha, °, Griff immer da) und die
// Masse der drei zuschaltbaren Formen – schräge Krone (crownDrop, cm), geneigte Sohle (soleAngle, °), Schubnocke (keyX,
// keyB, keyT, cm).
//
// Die Schalter sind Oberflächenzustand ({ uniform, flat, crownSlope, soleSlope, key }) und stehen nicht im Modell:
// Datei und Link kennen nur die Masse. „Wand gleich dick“ / „Fundament eben“ fassen Masse zusammen; die
// drei Formen zeigen ihre Felder und Griffe erst, wenn sie eingeschaltet sind (aus = Mass 0).
import { LIMITS, WALL_AXES } from './model.js';
import { L } from './i18n.js';
import { parseNumber, plain, escapeHtml } from '../shared/format.js';

const esc = escapeHtml;
const RAD = Math.PI / 180;
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const px = (value) => (Math.round(value * 10) / 10).toString();

// ---------------------------------------------------------------- Masse, Gruppen, Schalter

// Die neun Masse der Mauer in der Reihenfolge der Felder: Wand, dann Fundament
export const WALL_DIMENSIONS = ['hW', 'bW', 'bWtop', 'crown', 'bL', 'bR', 'hFL', 'hFM', 'hFR'];
// Weitere Masse: Wandneigung (immer) und die drei zuschaltbaren Formen
export const WALL_EXTRAS = ['alpha', 'crownDrop', 'soleAngle', 'keyX', 'keyB', 'keyT'];
export const WALL_ANGLES = ['alpha', 'soleAngle'];
// Schalter der Formen → ihre Masse
export const WALL_SHAPES = { crownSlope: ['crownDrop'], soleSlope: ['soleAngle'], key: ['keyX', 'keyB', 'keyT'] };
// Masse, die grösser als 0 sein müssen (retaining-wall.js DIMENSIONS)
export const WALL_POSITIVE = ['hW', 'bW', 'hFM'];
// … und die Nocke, solange sie eingeschaltet ist (Tiefe 0 hiesse „keine Nocke“)
const POSITIVE = [...WALL_POSITIVE, 'keyB', 'keyT'];
export const WALL_SNAP = 5; // cm beim Ziehen und mit den Pfeiltasten
export const WALL_SNAP_FINE = 1; // cm mit der Umschalttaste
export const WALL_PAGE = 50; // cm mit Bild auf / Bild ab
export const WALL_ANGLE_SNAP = 1; // ° beim Ziehen und mit den Pfeiltasten
export const WALL_ANGLE_FINE = 0.5; // ° mit der Umschalttaste
export const WALL_ANGLE_PAGE = 5; // ° mit Bild auf / Bild ab

export const wallUnit = (key) => (WALL_ANGLES.includes(key) ? '°' : 'cm');
// Pfad im Modell: die Wandneigung steht nicht in model.wall
export const wallPath = (key) => (key === 'alpha' ? 'alpha' : `wall.${key}`);
export const wallKeyOfPath = (path) => (path === 'alpha' ? 'alpha' : String(path).startsWith('wall.') ? String(path).slice(5) : '');
export const wallValue = (model, key) => (key === 'alpha' ? (model ? model.alpha : undefined) : model && model.wall ? model.wall[key] : undefined);
const stepsOf = (key) => (WALL_ANGLES.includes(key)
  ? { snap: WALL_ANGLE_SNAP, fine: WALL_ANGLE_FINE, page: WALL_ANGLE_PAGE }
  : { snap: WALL_SNAP, fine: WALL_SNAP_FINE, page: WALL_PAGE });
// Wert mit Einheit: „400 cm“, „5°“
export const wallValueText = (key, value) => (finite(value) ? `${plain(value).replace('-', '−')}${WALL_ANGLES.includes(key) ? '°' : ' cm'}` : L('keine Zahl', 'not a number'));

const SYMBOLS = {
  hW: ['h', 'W'], bW: ['b', 'W'], get bWtop() { return ['b', L('Wo', 'Wt')]; }, // oben / top
  crown: ['ü', ''], bL: ['b', 'L'], bR: ['b', 'R'],
  hFL: ['h', 'FL'], hFM: ['h', 'FM'], hFR: ['h', 'FR'],
  alpha: ['α', ''], crownDrop: ['Δh', 'K'], soleAngle: ['α', 's'], keyX: ['a', 'N'], keyB: ['b', 'N'], keyT: ['t', 'N'],
};

// Formelzeichen als [Zeichen, Index]; mit „Fundament eben“ heisst die eine Höhe h_F
export function wallDimSymbol(key, links = {}) {
  if (key === 'hFM' && links.flat) return ['h', 'F'];
  // Kronenüberstand: deutsch „ü“, englisch h_c wie im Lösungsweg
  if (key === 'crown') return L(['ü', ''], ['h', 'c']);
  return SYMBOLS[key] || [key, ''];
}

export const wallDimSymbolHtml = (key, links = {}) => {
  const [base, sub] = wallDimSymbol(key, links);
  return sub ? `${esc(base)}<sub>${esc(sub)}</sub>` : esc(base);
};

export function wallDimName(key, links = {}) {
  switch (key) {
    case 'hW': return L('Wandhöhe ab OK Fundament', 'Stem height above the footing');
    case 'bW': return links.uniform ? L('Wandbreite', 'Wall width') : L('Wandbreite unten', 'Wall width at the base');
    case 'bWtop': return L('Wandbreite oben', 'Wall width at the top');
    case 'crown': return L('Kronenüberstand über dem Gelände', 'Crest projection above ground level');
    case 'bL': return L('Fundament links (Sporn)', 'Footing left (toe)');
    case 'bR': return L('Fundament rechts (Ferse)', 'Footing right (heel)');
    case 'hFL': return L('Fundamenthöhe links', 'Footing depth left');
    case 'hFM': return links.flat ? L('Fundamenthöhe', 'Footing depth') : L('Fundamenthöhe unter der Wand', 'Footing depth below the wall');
    case 'hFR': return L('Fundamenthöhe rechts', 'Footing depth right');
    case 'alpha': return L('Wandneigung (α > 0: Wandkopf zur Erdseite)', 'Wall inclination (α > 0: wall top towards the retained soil)');
    case 'crownDrop': return L('Gefälle der Mauerkrone (vorn tiefer; negativ: vorn höher)', 'Fall of the wall crest (front lower; negative: front higher)');
    case 'soleAngle': return L('Sohlneigung (Ferse tiefer als die Spornspitze)', 'Base inclination (heel lower than the toe)');
    case 'keyX': return L('Schubnocke: Abstand von der Spornspitze', 'Shear key: distance from the toe');
    case 'keyB': return L('Schubnocke: Breite', 'Shear key: width');
    case 'keyT': return L('Schubnocke: Tiefe unter der Sohle', 'Shear key: depth below the base');
    default: return key;
  }
}

export function wallAxisName(key) {
  switch (key) {
    case 'toeL': return L('Sporn aussen (Kipp L)', 'toe, outer edge');
    case 'wallL': return L('Wand links', 'wall, left face');
    case 'wallR': return L('Wand rechts', 'wall, right face');
    case 'heelR': return L('Ferse aussen (Kipp R)', 'heel, outer edge');
    default: return key;
  }
}

// Kurzer Hinweis zur Kippachse „Ferse aussen“ (Editor-Punkt und Auswahlliste der Eingabe)
export function wallAxisNote() {
  return L('kein üblicher Nachweis: alle Gewichte wirken kippend, F_K wird sehr klein', 'not a usual check: all weights act as overturning, F_K becomes very small');
}

// gleich, auch wenn beide gerade keine Zahl sind (leeres Feld beim Tippen)
const same = (a, b) => Object.is(a, b) || (a === 0 && b === 0);
// Form vorhanden: Mass nicht 0 (oder gerade keine Zahl – beim Tippen bleibt der Schalter an)
const present = (value) => (typeof value === 'number' && Number.isNaN(value)) || (finite(value) && value !== 0);
const shapeOn = (w, name) => (name === 'key' ? present(w.keyT) : WALL_SHAPES[name].some((key) => present(w[key])));

// Schalter aus den Werten (beim Laden und Öffnen): „gleich dick“ / „eben“ an, wenn die Werte gleich sind; die Formen
// an, wenn ihr Mass nicht 0 ist
export function wallLinks(wall) {
  const w = wall || {};
  return {
    uniform: finite(w.bW) && same(w.bW, w.bWtop),
    flat: finite(w.hFM) && same(w.hFL, w.hFM) && same(w.hFR, w.hFM),
    crownSlope: shapeOn(w, 'crownSlope'), soleSlope: shapeOn(w, 'soleSlope'), key: shapeOn(w, 'key'),
  };
}

// Schalter nach einer Änderung am Modell (Rückgängig, Vorschlagswerte): „gleich dick“ / „eben“ bleiben nur an, solange
// die Werte gleich sind. Eine Form bleibt an (auch wenn ihr Mass gerade auf 0 gezogen wurde) und geht an, wenn ihr
// Mass nicht 0 ist.
export function keepWallLinks(wall, links = {}) {
  const w = wall || {};
  return {
    uniform: !!links.uniform && same(w.bW, w.bWtop),
    flat: !!links.flat && same(w.hFL, w.hFM) && same(w.hFR, w.hFM),
    crownSlope: !!links.crownSlope || shapeOn(w, 'crownSlope'),
    soleSlope: !!links.soleSlope || shapeOn(w, 'soleSlope'),
    key: !!links.key || shapeOn(w, 'key'),
  };
}

// Masse, die mit key zusammen gesetzt werden
export function wallLinkedKeys(key, links = {}) {
  if (key === 'bW' && links.uniform) return ['bW', 'bWtop'];
  if (key === 'hFM' && links.flat) return ['hFM', 'hFL', 'hFR'];
  return [key];
}

// Wert setzen (samt den verknüpften Massen). Liefert die gesetzten Schlüssel. Die Wandneigung (key 'alpha') steht
// nicht in wall: sie wird nur gemeldet, der Aufrufer setzt model.alpha.
export function applyWallValue(wall, key, value, links = {}) {
  const keys = wallLinkedKeys(key, links);
  if (key === 'alpha') return keys;
  for (const k of keys) wall[k] = value;
  return keys;
}

// Schalter einschalten: die ausgeblendeten Masse übernehmen den Wert des sichtbaren. Liefert true, wenn sich etwas änderte.
export function equalizeWall(wall, name) {
  const before = JSON.stringify(wall);
  if (name === 'uniform') wall.bWtop = wall.bW;
  if (name === 'flat') {
    wall.hFL = wall.hFM;
    wall.hFR = wall.hFM;
  }
  return JSON.stringify(wall) !== before;
}

const round5 = (value) => Math.round(value / WALL_SNAP) * WALL_SNAP;

// Form ein- oder ausschalten. Ein: übliche Startwerte (nur wenn die Form noch fehlt) – Krone 10 cm Gefälle, Sohle 5°,
// Nocke 40 cm tief unter der Wand. Aus: Masse 0 (die bisherige Form). Liefert true, wenn sich das Modell änderte.
export function setWallShape(wall, name, on) {
  if (!WALL_SHAPES[name]) return false;
  const before = JSON.stringify(wall);
  const num = (value) => (finite(value) && value > 0 ? value : 0);
  if (!on) {
    for (const key of WALL_SHAPES[name]) wall[key] = 0;
  } else if (!shapeOn(wall, name)) {
    if (name === 'crownSlope') wall.crownDrop = Math.min(10, Math.max(0, round5((num(wall.hW) + num(wall.crown)) / 4)));
    if (name === 'soleSlope') wall.soleAngle = 5;
    if (name === 'key') {
      const b = num(wall.bL) + num(wall.bW) + num(wall.bR);
      const width = clamp(round5(num(wall.bW)) || 40, 5, Math.max(5, b));
      wall.keyB = width;
      wall.keyX = clamp(round5(num(wall.bL)), 0, Math.max(0, b - width));
      wall.keyT = 40;
    }
  }
  return JSON.stringify(wall) !== before;
}

// Felder der Karte in zwei Gruppen; mit „gleich dick“ und „eben“ 6 statt 9 Masse. Die Felder einer
// Form stehen nur da, wenn sie eingeschaltet ist. switches: alle Schalter der Gruppe ([{ name, text, tip }]); link und
// linkText nennen den ersten (wie bisher).
export function wallFieldGroups(links = {}) {
  const wallKeys = links.uniform ? ['hW', 'bW', 'crown'] : ['hW', 'bW', 'bWtop', 'crown'];
  const footKeys = links.flat ? ['bL', 'bR', 'hFM'] : ['bL', 'bR', 'hFL', 'hFM', 'hFR'];
  const uniformText = L('Wand gleich dick', 'Wall of uniform thickness');
  const flatText = L('Fundament eben', 'Flat footing');
  return [
    {
      id: 'wall', title: L('Wand', 'Wall'), link: 'uniform', linkText: uniformText,
      switches: [
        { name: 'uniform', text: uniformText, tip: '' },
        { name: 'crownSlope', text: L('Krone schräg', 'Sloping crest'), tip: L('Die Oberkante der Wand fällt zur Luftseite (oder steigt, mit negativem Wert).', 'The top of the wall falls towards the front side (or rises, with a negative value).') },
      ],
      keys: links.crownSlope ? [...wallKeys, 'crownDrop'] : wallKeys,
    },
    {
      id: 'footing', title: L('Fundament', 'Footing'), link: 'flat', linkText: flatText,
      switches: [
        { name: 'flat', text: flatText, tip: '' },
        { name: 'soleSlope', text: L('Sohle geneigt', 'Inclined base'), tip: L('Die Fundamentunterkante fällt zur Ferse; Gleiten wird in der schiefen Fuge gerechnet.', 'The underside of the footing falls towards the heel; sliding is checked in the inclined joint.') },
        { name: 'key', text: L('Schubnocke', 'Shear key'), tip: L('Zahn unter der Sohle: Der Erdwiderstand vor der Mauer reicht bis zu seiner Unterkante.', 'Tooth below the base: the passive resistance in front of the wall reaches down to its underside.') },
      ],
      keys: [...footKeys, ...(links.soleSlope ? ['soleAngle'] : []), ...(links.key ? ['keyX', 'keyB', 'keyT'] : [])],
    },
  ];
}

export const wallVisibleKeys = (links = {}) => wallFieldGroups(links).flatMap((group) => group.keys);
// Masse der Zeichnung (Masszahl und Griff): die Felder der Karte und immer die Wandneigung α – ihr Feld steht bei den
// allgemeinen Angaben (model.alpha), in der Zeichnung folgt sie auf die Masse der Wand
export function wallHandleKeys(links = {}) {
  const [wall, footing] = wallFieldGroups(links);
  return [...wall.keys, 'alpha', ...footing.keys];
}

// ---------------------------------------------------------------- Grenzen, Rasten

// Bereich eines Masses beim Ziehen und mit den Pfeiltasten: LIMITS und was die Form verlangt (b_Wo ≤ b_W, h_FL und
// h_FR ≤ h_FM, Wandhöhe, Wandbreite und Fundamenthöhe unter der Wand > 0; α wie das Feld; Gefälle der Krone kleiner
// als die Wandhöhe; Sohle 0 … 20°; Nocke ganz unter dem Fundament). Die Felder nehmen weiterhin jede Zahl an und
// melden sie rot.
export function wallRange(wall, key, links = {}) {
  const w = wall || {};
  const or = (value, fallback) => (finite(value) ? value : fallback);
  if (key === 'alpha') return [LIMITS.angle[0], LIMITS.angle[1]];
  if (key === 'soleAngle') return [LIMITS.soleAngle[0], LIMITS.soleAngle[1]];
  if (key === 'crownDrop') {
    const hTotal = Math.max(0, or(w.hW, 0)) + Math.max(0, or(w.crown, 0));
    const top = Math.max(0, hTotal - WALL_SNAP);
    return [Math.max(LIMITS.crownDrop[0], -hTotal), Math.min(LIMITS.crownDrop[1], top)];
  }
  const [lo, hi] = LIMITS.cm;
  let min = POSITIVE.includes(key) ? 1 : lo;
  let max = hi;
  if (key === 'bW' && !links.uniform) min = Math.max(min, or(w.bWtop, lo));
  if (key === 'bWtop') max = or(w.bW, hi);
  if (key === 'hFM' && !links.flat) min = Math.max(min, or(w.hFL, lo), or(w.hFR, lo));
  if (key === 'hFL' || key === 'hFR') max = or(w.hFM, hi);
  if (key === 'keyX' || key === 'keyB') {
    const b = Math.max(0, or(w.bL, 0)) + Math.max(0, or(w.bW, 0)) + Math.max(0, or(w.bR, 0));
    max = Math.max(min, b - Math.max(0, or(key === 'keyX' ? w.keyB : w.keyX, 0)));
  }
  // Gegenrichtung (Prüfrunde 10.12.2026): Wandhöhe und Überstand nicht unter das Kronengefälle, die Fundamentbreite
  // nicht unter die Nocke – sonst endete das Ziehen in einem roten Fehler ohne Rechnung
  const drop = Math.max(0, or(w.crownDrop, 0));
  if (key === 'hW' && drop > 0) min = Math.max(min, drop - Math.max(0, or(w.crown, 0)) + WALL_SNAP);
  if (key === 'crown' && drop > 0) min = Math.max(min, drop - Math.max(0, or(w.hW, 0)) + WALL_SNAP);
  if ((key === 'bL' || key === 'bW' || key === 'bR') && or(w.keyT, 0) > 0 && or(w.keyB, 0) > 0) {
    const others = ['bL', 'bW', 'bR'].filter((k) => k !== key).reduce((sum, k) => sum + Math.max(0, or(w[k], 0)), 0);
    min = Math.max(min, Math.max(0, or(w.keyX, 0)) + w.keyB - others);
  }
  min = clamp(min, lo, hi);
  max = clamp(max, lo, hi);
  return min <= max ? [min, max] : [lo, hi];
}

const tidy = (value) => Math.round(value * 1e6) / 1e6;

// Rohwert aufs Raster: 5 cm bzw. 1°, fine = 1 cm bzw. 0.5°; dann in den Bereich. Ein Mass, das > 0 sein muss, endet
// beim kleinsten Rasterwert statt bei 1 cm.
export function snapWallValue(wall, key, raw, { fine = false, links = {} } = {}) {
  const steps = stepsOf(key);
  const step = fine ? steps.fine : steps.snap;
  const [min, max] = wallRange(wall, key, links);
  let value = clamp(tidy(Math.round((finite(raw) ? raw : 0) / step) * step), min, max);
  if (POSITIVE.includes(key) && value < step) value = clamp(step, min, max);
  return value;
}

// Pfeiltaste: nächster Rasterwert in der Richtung dir (+1 / −1); nie gegen die Richtung. current: heutiger Wert
// (Standard wall[key]; für die Wandneigung model.alpha).
export function stepWallValue(wall, key, dir, { fine = false, page = false, links = {}, current: given } = {}) {
  const steps = stepsOf(key);
  const step = page ? steps.page : fine ? steps.fine : steps.snap;
  const now = given !== undefined ? given : wall && wall[key];
  const current = finite(now) ? now : 0;
  const raw = dir > 0 ? Math.floor(tidy(current / step)) * step + step : Math.ceil(tidy(current / step)) * step - step;
  const [min, max] = wallRange(wall, key, links);
  let value = clamp(tidy(raw), min, max);
  const least = fine ? steps.fine : steps.snap;
  if (POSITIVE.includes(key) && value < least) value = clamp(least, min, max);
  if ((dir > 0 && value < current) || (dir < 0 && value > current)) return current;
  return value;
}

// ---------------------------------------------------------------- Geometrie (cm, y nach oben)

const P = (x, y) => ({ x, y });

// Punkte der Mauer wie retaining-wall.js buildGeometry. Unbrauchbare Werte (keine Zahl, negativ, über der Grenze)
// zeichnet der Editor mit 0 bzw. der Grenze – rot markiert werden sie über die Liste bad.
export function wallShape(wall, alphaDeg = 0) {
  const w = wall || {};
  const v = (value) => (finite(value) ? clamp(value, 0, LIMITS.cm[1]) : 0);
  const bL = v(w.bL);
  const bW = v(w.bW);
  const bR = v(w.bR);
  const bWtop = v(w.bWtop);
  const hFL = v(w.hFL);
  const hFM = v(w.hFM);
  const hFR = v(w.hFR);
  const hW = v(w.hW);
  const crown = v(w.crown);
  const alpha = finite(alphaDeg) && Math.abs(alphaDeg) < 80 ? alphaDeg * RAD : 0;
  const xML = bL;
  const xMR = bL + bW;
  const xR = bL + bW + bR;
  const hTotal = hW + crown;
  // neue Formen: schräge Krone, geneigte Sohle (dreht um die Spornspitze), Schubnocke (Unterseite parallel zur Sohle)
  const crownDrop = finite(w.crownDrop) ? clamp(w.crownDrop, -Math.max(hTotal, 0), Math.max(hTotal, 0)) : 0;
  const soleAngle = finite(w.soleAngle) ? clamp(w.soleAngle, 0, 45) : 0;
  const tanS = soleAngle > 0 ? Math.tan(soleAngle * RAD) : 0;
  const drop = xR * tanS;
  const soleY = (x) => (tanS > 0 ? -x * tanS : 0);
  let key = null;
  if (v(w.keyT) > 0 && v(w.keyB) > 0) {
    const x1 = v(w.keyX);
    const x2 = x1 + v(w.keyB);
    const t = v(w.keyT);
    key = { x1, x2, t, points: [P(x1, soleY(x1)), P(x2, soleY(x2)), P(x2, soleY(x2) - t), P(x1, soleY(x1) - t)] };
  }
  const lowL = P(xML, hFM);
  const lowR = P(xMR, hFM);
  const topR = P(lowR.x + Math.tan(alpha) * hTotal, hFM + hTotal);
  // b_Wo waagrecht ab der Wandrückseite auf der Höhe der vorderen Ecke (wie retaining-wall.js buildGeometry)
  const topL = P(topR.x - Math.tan(alpha) * crownDrop - bWtop, topR.y - crownDrop);
  const t = hTotal > 0 ? crown / hTotal : 0;
  const terrainR = P(topR.x + t * (lowR.x - topR.x), topR.y + t * (lowR.y - topR.y));
  let terrainL = P(topL.x + t * (lowL.x - topL.x), topL.y + t * (lowL.y - topL.y));
  if (crownDrop !== 0) {
    const span = topL.y - lowL.y;
    const tF = span > 1e-9 ? clamp((topL.y - terrainR.y) / span, 0, 1) : 0;
    terrainL = P(topL.x + tF * (lowL.x - topL.x), topL.y + tF * (lowL.y - topL.y));
  }
  const yMin = Math.min(0, -drop, ...(key ? key.points.map((p) => p.y) : [0]));
  return {
    bL, bW, bR, bWtop, hFL, hFM, hFR, hW, crown, xML, xMR, xR, hTotal,
    crownDrop, soleAngle, tanS, drop, soleY, key, yMin, yMax: Math.max(topR.y, topL.y),
    footing: [P(0, 0), P(0, hFL), P(xML, hFM), P(xMR, hFM), P(xR, hFR), P(xR, -drop)],
    wall: [lowL, lowR, topR, topL],
    lowL, lowR, topL, topR, terrainL, terrainR,
    axisX: { toeL: 0, wallL: xML, wallR: xMR, heelR: xR },
  };
}

// Kippachse nur auf einer vorhandenen Kante (retaining-wall.js axisValid)
export function wallAxisValid(wall, key) {
  const w = wall || {};
  if (key === 'toeL') return w.bL > 0.0001;
  if (key === 'wallL' || key === 'wallR') return w.bW > 0.0001;
  if (key === 'heelR') return w.bR > 0.0001;
  return false;
}

// ---------------------------------------------------------------- Raster

const GRID_STEPS = [[10, 100], [20, 100], [50, 500], [100, 500], [200, 1000], [500, 5000], [1000, 5000], [2000, 10000]];
export const GRID_MIN_PX = 4;

// Raster zum Massstab scale [px je cm]: feine Linien alle 10 cm, kräftige jeden Meter; bei grossen Mauern gröber,
// damit die feinen Linien mindestens GRID_MIN_PX und die kräftigen rund 20 px auseinander liegen
export function gridSteps(scale) {
  const s = finite(scale) && scale > 0 ? scale : 1;
  const found = GRID_STEPS.find(([fine]) => fine * s >= GRID_MIN_PX) || GRID_STEPS[GRID_STEPS.length - 1];
  return { fine: found[0], coarse: found[1] };
}

const lengthText = (cm) => (cm >= 100 ? `${plain(cm / 100)} m` : `${plain(cm)} cm`);
export const gridText = (grid) => L(`Raster ${lengthText(grid.fine)} · ${lengthText(grid.coarse)}`, `Grid ${lengthText(grid.fine)} · ${lengthText(grid.coarse)}`);

// ---------------------------------------------------------------- Ansicht

const MARGIN = { left: 58, right: 62, top: 30, bottom: 46 };
const KEY_ROW = 28; // zweite Masskette unter dem Fundament (Schubnocke)
export const WALL_EDITOR_WIDTH = 340; // ohne Seite (Tests) und bis die Karte gemessen ist

export const editorHeight = (width) => Math.round(clamp(width * 0.8, 230, 360));

// Massstab und Lage so, dass die Mauer samt Massketten in die Fläche passt. Der Punkt Wand links an der Sohle
// (x = b_L) liegt bei ox, die Höhe der Spornspitze (y = 0) bei oy: beim Ziehen bleibt diese Ansicht stehen (view wird
// wieder hineingegeben), der Sporn wächst dann nach links und die Ferse nach rechts. Geneigte Sohle und Schubnocke
// reichen unter y = 0; die Massketten stehen unter dem tiefsten Punkt.
export function fitWallView(shape, width, height) {
  const xMin = Math.min(0, shape.topL.x, shape.topR.x);
  const xMax = Math.max(shape.xR, shape.topR.x, shape.topL.x);
  const yMin = finite(shape.yMin) ? shape.yMin : 0;
  const yMax = finite(shape.yMax) ? shape.yMax : shape.topR.y;
  const spanX = Math.max(10, xMax - xMin);
  const spanY = Math.max(10, yMax - yMin);
  const bottom = MARGIN.bottom + (shape.key ? KEY_ROW : 0);
  const availW = Math.max(40, width - MARGIN.left - MARGIN.right);
  const availH = Math.max(40, height - MARGIN.top - bottom);
  const s = Math.min(availW / spanX, availH / spanY);
  const ox = MARGIN.left + (availW - spanX * s) / 2 + (shape.xML - xMin) * s;
  const oy = height - bottom + yMin * s;
  return { s, ox, oy };
}

// ---------------------------------------------------------------- Zeichnung (SVG-Text)

const LABEL_FONT = 11;
const labelWidth = (key, text, links) => {
  const [base, sub] = wallDimSymbol(key, links);
  return Math.round(base.length * 6.6 + sub.length * 4.8 + 5 + String(text).length * 6.4);
};

// Beschriftungen entlang einer Achse auseinanderschieben, bis sie sich nicht mehr überdecken
function spread(items, lo, hi, gap = 4) {
  const order = items.slice().sort((a, b) => a.pos - b.pos);
  let prev = null;
  for (const item of order) {
    const min = prev ? prev.pos + (prev.size + item.size) / 2 + gap : lo + item.size / 2;
    if (item.pos < min) item.pos = min;
    prev = item;
  }
  let next = null;
  for (const item of order.reverse()) {
    const max = next ? next.pos - (next.size + item.size) / 2 - gap : hi - item.size / 2;
    if (item.pos > max) item.pos = max;
    next = item;
  }
}

export const HANDLE_GAP = 22; // px: Mindestabstand zweier Griffe (Mitte zu Mitte), Ring r = 9
const AXIS_GAP = 16; // px: Abstand eines Griffs zu einem Punkt der Kippachse

// Griffe ohne Überdeckung setzen: Jeder Griff hat einen Ankerpunkt (die Kante, die er bewegt) und eine Liste von
// Versätzen; genommen wird der erste Platz, der von allen schon gesetzten Griffen HANDLE_GAP und von den Punkten der
// Kippachse AXIS_GAP entfernt ist und in der Zeichnung liegt – sonst der mit dem grössten Abstand.
function placeHandles(wanted, dots, width, height) {
  const placed = [];
  const inside = (c) => c.x >= 10 && c.x <= width - 10 && c.y >= 10 && c.y <= height - 10;
  const room = (c) => {
    let least = Infinity;
    for (const other of placed) least = Math.min(least, Math.hypot(c.x - other.x, c.y - other.y) - HANDLE_GAP);
    for (const dot of dots) least = Math.min(least, Math.hypot(c.x - dot.x, c.y - dot.y) - AXIS_GAP);
    return least;
  };
  for (const item of wanted) {
    const cands = item.offsets.map(([dx, dy]) => ({ x: item.ax + dx, y: item.ay + dy }));
    let best = cands.find((c) => inside(c) && room(c) >= 0);
    if (!best) {
      // kein freier Platz: der mit dem grössten Abstand; ein Mass ausserhalb der Zeichnung (halbfertige Eingabe)
      // bekommt seinen Griff am Rand
      const pool = cands.filter(inside);
      const edge = cands.map((c) => ({ x: clamp(c.x, 10, Math.max(10, width - 10)), y: clamp(c.y, 10, Math.max(10, height - 10)) }));
      best = (pool.length ? pool : edge).reduce((a, b) => (room(b) > room(a) ? b : a));
    }
    placed.push({ ...item, x: best.x, y: best.y });
  }
  return placed;
}

// Zeichnet die Mauer. Liefert { html, width, height, view, grid, shape, handles, dims, axes }:
//   html     Inhalt des <svg> (ohne das Element selbst)
//   handles  [{ key, x, y, ax, ay, axis: 'x' | 'y', sign, len, value, min, max }]  Griffe in px (ax, ay: Ankerpunkt);
//            Wert = Start + sign · Weg / s, bei Winkeln (len > 0, cm) über den Tangens: tan = tan(Start) + sign · Weg / (s · len)
//   dims     [{ key, x, y, anchor }]  Lage der Masszahlen (für das Feld in der Zeichnung)
// options: width, links { uniform, flat, crownSlope, soleSlope, key }, bad [Schlüssel mit Eingabefehler], hot
//          (hervorgehobenes Mass), view (stehende Ansicht beim Ziehen), active (Mass, das gerade gezogen wird)
export function drawWallEditor(model, { width = WALL_EDITOR_WIDTH, links = {}, bad = [], hot = '', view = null, active = '' } = {}) {
  const wall = (model && model.wall) || {};
  const valueOf = (key) => wallValue(model, key);
  const W = Math.max(200, Math.round(width));
  const H = editorHeight(W);
  const shape = wallShape(wall, model ? model.alpha : 0);
  const v = view || fitWallView(shape, W, H);
  const { s, ox, oy } = v;
  const sx = (x) => ox + (x - shape.xML) * s;
  const sy = (y) => oy - y * s;
  const grid = gridSteps(s);
  const visible = wallHandleKeys(links);
  const isBad = (key) => wallLinkedKeys(key, links).some((k) => bad.includes(k));
  const out = [];

  // --- Raster (am Ursprung der Mauer ausgerichtet)
  const xa = shape.xML + (0 - ox) / s;
  const xb = shape.xML + (W - ox) / s;
  const ya = (oy - H) / s;
  const yb = oy / s;
  const lines = { fine: [], coarse: [] };
  const each = (from, to, fn) => {
    for (let k = Math.ceil(from / grid.fine); k * grid.fine <= to; k++) fn(k * grid.fine, (k * grid.fine) % grid.coarse === 0 ? 'coarse' : 'fine');
  };
  each(xa, xb, (x, kind) => lines[kind].push(`M${px(sx(x))} 0V${H}`));
  each(ya, yb, (y, kind) => lines[kind].push(`M0 ${px(sy(y))}H${W}`));
  out.push(`<g class="gb-we-grid" aria-hidden="true"><path class="gb-we-grid-fine" d="${lines.fine.join('')}"/><path class="gb-we-grid-coarse" d="${lines.coarse.join('')}"/></g>`);

  // --- Erde hinter der Mauer (Gelände mit β angedeutet), Gelände vor der Mauer; unter y = 0 (geneigte Sohle, Nocke)
  //     ein Band Boden bis zum tiefsten Punkt
  const beta = model && finite(model.beta) ? clamp(model.beta, -45, 45) * RAD : 0;
  const yT = shape.hFM + shape.hW;
  const midLow = (shape.lowL.x + shape.lowR.x) / 2;
  const midTerrain = (shape.terrainL.x + shape.terrainR.x) / 2;
  const xEnd = xb + 10;
  const yEnd = yT + Math.tan(beta) * Math.max(0, xEnd - shape.terrainR.x);
  const pts = (list) => list.map((p) => `${px(sx(p.x))} ${px(sy(p.y))}`).join(' ');
  out.push(`<polygon class="gb-we-soil" points="${pts([P(midLow, 0), P(midLow, shape.hFM), P(midTerrain, yT), shape.terrainR, P(xEnd, yEnd), P(xEnd, 0)])}"/>`);
  if (shape.yMin < 0) {
    const yLow = shape.yMin - 9 / s;
    out.push(`<polygon class="gb-we-soil gb-we-soil-low" points="${pts([P(xa - 10, 0), P(xEnd, 0), P(xEnd, yLow), P(xa - 10, yLow)])}"/>`);
  }
  out.push(`<path class="gb-we-ground" d="M${pts([shape.terrainR])}L${pts([P(xEnd, yEnd)])}"/>`);
  const yP = model && finite(model.H) ? yT - model.H * 100 : NaN;
  if (finite(yP) && yP >= 0 && yP <= shape.topL.y) {
    let xFront = 0;
    if (yP > shape.hFM) {
      const span = shape.topL.y - shape.lowL.y;
      xFront = span > 0 ? shape.lowL.x + ((yP - shape.lowL.y) / span) * (shape.topL.x - shape.lowL.x) : shape.lowL.x;
    } else if (yP > shape.hFL && shape.hFM > shape.hFL) {
      xFront = ((yP - shape.hFL) / (shape.hFM - shape.hFL)) * shape.xML;
    }
    out.push(`<path class="gb-we-ground" d="M0 ${px(sy(yP))}H${px(sx(xFront))}"/>`);
  }

  // --- Beton
  const structural = [...WALL_DIMENSIONS, ...WALL_EXTRAS].some((key) => bad.includes(key));
  out.push(`<g class="gb-we-body${structural ? ' is-bad' : ''}"><polygon points="${pts(shape.footing)}"/>${shape.key ? `<polygon class="gb-we-key" points="${pts(shape.key.points)}"/>` : ''}<polygon points="${pts(shape.wall)}"/></g>`);

  // --- Massketten
  const shown = (key) => (finite(valueOf(key)) ? `${plain(valueOf(key)).replace('-', '−')}${WALL_ANGLES.includes(key) ? '°' : ''}` : '?');
  const dims = [];
  const dim = (key, line, at) => {
    dims.push({ key, line, ...at, text: shown(key), size: labelWidth(key, shown(key), links) });
    return dims[dims.length - 1];
  };
  const hLine = (x1, x2, y) => `M${px(x1)} ${px(y)}H${px(x2)}M${px(x1)} ${px(y - 4)}v8M${px(x2)} ${px(y - 4)}v8`;
  const vLine = (x, y1, y2) => `M${px(x)} ${px(y1)}V${px(y2)}M${px(x - 4)} ${px(y1)}h8M${px(x - 4)} ${px(y2)}h8`;
  const spreadX = (list, lo = 3, hi = W - 3) => {
    const pos = list.map((item) => ({ item, pos: item.x, size: item.size }));
    spread(pos, lo, hi);
    for (const entry of pos) entry.item.x = entry.pos;
  };
  // unten: b_L | b_W | b_R unter dem tiefsten Punkt, mit Schubnocke darunter a_N | b_N und t_N
  const yLowPx = sy(shape.yMin);
  const yChain = yLowPx + 20;
  const bottom = [];
  for (const [key, x1, x2] of [['bL', 0, shape.xML], ['bW', shape.xML, shape.xMR], ['bR', shape.xMR, shape.xR]]) {
    bottom.push(dim(key, hLine(sx(x1), sx(x2), yChain), { x: (sx(x1) + sx(x2)) / 2, y: yChain + 17, anchor: 'middle' }));
  }
  spreadX(bottom);
  const keyOn = visible.includes('keyX');
  const k = shape.key || { x1: 0, x2: 0, t: 0, points: [P(0, 0), P(0, 0), P(0, 0), P(0, 0)] };
  if (keyOn) {
    const y2 = yChain + KEY_ROW;
    const row = [
      dim('keyX', hLine(sx(0), sx(k.x1), y2), { x: (sx(0) + sx(k.x1)) / 2, y: y2 + 17, anchor: 'middle' }),
      dim('keyB', hLine(sx(k.x1), sx(k.x2), y2), { x: (sx(k.x1) + sx(k.x2)) / 2, y: y2 + 17, anchor: 'middle' }),
    ];
    const xT = sx(k.x2) + 6;
    row.push(dim('keyT', vLine(xT, sy(k.points[1].y), sy(k.points[2].y)), { x: xT + 30, y: y2 + 17, anchor: 'middle' }));
    spreadX(row);
  }
  // oben: Wandbreite oben, Wandneigung und Gefälle der Krone in einer Zeile über der Mauer
  const yTopR = sy(shape.topR.y);
  const yTopL = sy(shape.topL.y);
  const yTop = Math.min(yTopR, yTopL);
  const topRow = [];
  if (visible.includes('crownDrop')) {
    const xD = sx(shape.topL.x) - 9;
    topRow.push(dim('crownDrop', `${vLine(xD, yTopL, yTopR)}${Math.abs(yTopL - yTopR) > 0.5 ? `M${px(xD + 4)} ${px(yTopR)}H${px(sx(shape.topR.x))}` : ''}`,
      { x: sx(shape.topL.x) - 26, y: yTop - 20, anchor: 'middle' }));
  }
  if (visible.includes('bWtop')) {
    topRow.push(dim('bWtop', hLine(sx(shape.topL.x), sx(shape.topR.x), yTop - 13), { x: (sx(shape.topL.x) + sx(shape.topR.x)) / 2, y: yTop - 20, anchor: 'middle' }));
  }
  // Lot durch den Wandfuss hinten: zeigt, wogegen α gemessen wird
  const leans = Math.abs(sx(shape.topR.x) - sx(shape.lowR.x)) > 0.5;
  topRow.push(dim('alpha', leans ? `M${px(sx(shape.lowR.x))} ${px(sy(shape.lowR.y))}V${px(yTopR)}H${px(sx(shape.topR.x))}` : '',
    { x: sx(Math.max(shape.topR.x, shape.lowR.x)) + 26, y: yTop - 20, anchor: 'middle' }));
  spreadX(topRow);
  // rechts: Wandhöhe (OK Fundament bis Gelände), Kronenüberstand darüber (an der Erdseite), Fundamenthöhe rechts, α_s
  const xRight = sx(Math.max(shape.xR, shape.topR.x, shape.terrainR.x)) + 16;
  const right = [];
  right.push(dim('hW', vLine(xRight, sy(shape.hFM), sy(yT)), { x: xRight + 7, y: (sy(shape.hFM) + sy(yT)) / 2 + 4, anchor: 'start' }));
  right.push(dim('crown', `${vLine(xRight, sy(yT), yTopR)}${shape.crown > 0 ? `M${px(xRight - 4)} ${px(yTopR)}H${px(sx(shape.topR.x))}` : ''}`,
    { x: xRight + 7, y: (sy(yT) + yTopR) / 2 + (shape.crown > 0 ? 4 : -3), anchor: 'start' }));
  if (visible.includes('hFR')) {
    right.push(dim('hFR', vLine(xRight, sy(0), sy(shape.hFR)), { x: xRight + 7, y: (sy(0) + sy(shape.hFR)) / 2 + 4, anchor: 'start' }));
  }
  if (visible.includes('soleAngle')) {
    // Waagrechte durch die Spornspitze: zeigt, wogegen α_s gemessen wird
    right.push(dim('soleAngle', shape.drop > 0 ? `M${px(sx(0))} ${px(sy(0))}H${px(sx(shape.xR))}` : '', { x: xRight + 7, y: sy(-shape.drop / 2) + 12, anchor: 'start' }));
  }
  const posY = right.map((item) => ({ item, pos: item.y, size: LABEL_FONT + 2 }));
  spread(posY, 12, Math.max(oy, yLowPx) + 8, 1);
  for (const entry of posY) entry.item.y = entry.pos;
  // links: Fundamenthöhe links, mit „Fundament eben“ die eine Fundamenthöhe
  const xLeft = sx(Math.min(0, shape.topL.x)) - 16;
  if (links.flat) dim('hFM', vLine(xLeft, sy(0), sy(shape.hFM)), { x: xLeft - 7, y: (sy(0) + sy(shape.hFM)) / 2 + 4, anchor: 'end' });
  else {
    dim('hFL', vLine(sx(0) - 16, sy(0), sy(shape.hFL)), { x: sx(0) - 23, y: (sy(0) + sy(shape.hFL)) / 2 + 4, anchor: 'end' });
    const xIn = sx(midLow);
    // Zahl rechts der Kette im Fundament; bei kurzer Ferse links davon (sonst läge sie unter den Massen am Fersenende)
    const tight = shape.bR * s < 64 && shape.bL > shape.bR;
    dim('hFM', vLine(xIn, sy(0), sy(shape.hFM)), { x: tight ? xIn - 7 : xIn + 7, y: (sy(0) + sy(shape.hFM)) / 2 + 4, anchor: tight ? 'end' : 'start' });
  }

  const order = (key) => visible.indexOf(key);
  dims.sort((a, b) => order(a.key) - order(b.key));
  for (const d of dims) {
    const [base, sub] = wallDimSymbol(d.key, links);
    const cls = `gb-we-dim${isBad(d.key) ? ' is-bad' : ''}${d.key === hot || d.key === active ? ' is-hot' : ''}`;
    const left = d.anchor === 'middle' ? d.x - d.size / 2 : d.anchor === 'end' ? d.x - d.size : d.x;
    const name = `${wallDimName(d.key, links)}: ${wallValueText(d.key, valueOf(d.key))}`;
    const label = sub
      ? `<tspan class="gb-we-sym">${esc(base)}</tspan><tspan class="gb-we-sub" dy="2.5">${esc(sub)}</tspan><tspan class="gb-we-num" dy="-2.5" dx="4">${esc(d.text)}</tspan>`
      : `<tspan class="gb-we-sym">${esc(base)}</tspan><tspan class="gb-we-num" dx="4">${esc(d.text)}</tspan>`;
    out.push(`<g class="${cls}" data-key="${d.key}" data-edit="${d.key}"><title>${esc(`${name} – ${L('anklicken zum Ändern', 'click to change')}`)}</title>`
      + (d.line ? `<path d="${d.line}"/>` : '')
      + `<rect class="gb-we-hit" x="${px(left - 3)}" y="${px(d.y - 13)}" width="${px(d.size + 6)}" height="18" rx="3"/>`
      + `<rect class="gb-we-hit gb-we-coarse" x="${px(left - 6)}" y="${px(d.y - 26)}" width="${px(d.size + 12)}" height="44" rx="3"/>`
      + `<text x="${px(d.x)}" y="${px(d.y)}" text-anchor="${d.anchor}">${label}</text></g>`);
  }

  // --- Kippachse: Punkte auf der Sohle, je Stelle einer (der markierte geht vor). Markiert ist die Achse, mit der
  // gerechnet wird: die gewählte, wenn sie auf einer Kante liegt, sonst die erste gültige wie retaining-wall.js
  // wallAxisWithFallback (Prüfrunde 10.12.2026: vorher war „Ferse aussen“ ohne Ferse an der Wandrückseite markiert,
  // gerechnet wurde um die Spornspitze)
  const picked = WALL_AXES.includes(wall.axis) ? wall.axis : 'toeL';
  const chosen = wallAxisValid(wall, picked) ? picked : WALL_AXES.find((key) => wallAxisValid(wall, key)) || 'toeL';
  const axes = [];
  for (const key of WALL_AXES) {
    if (key !== chosen && !wallAxisValid(wall, key)) continue;
    const x = sx(shape.axisX[key]);
    const y = sy(shape.soleY(shape.axisX[key]));
    const twin = axes.findIndex((item) => Math.abs(item.x - x) < 0.5);
    if (twin >= 0) {
      if (key === chosen) axes[twin] = { key, x, y };
      continue;
    }
    axes.push({ key, x, y });
  }
  out.push(`<g class="gb-we-axes" role="radiogroup" aria-label="${esc(L('Kippachse', 'Overturning axis'))}">${axes.map(({ key, x, y }) => {
    const on = key === chosen;
    // Ferse aussen bleibt wählbar, mit Hinweis (Entscheid 08.12.2026, Meldung wallAxisHeel)
    const name = `${L('Kippachse', 'Overturning axis')}: ${wallAxisName(key)}${key === 'heelR' ? ` – ${wallAxisNote()}` : ''}`;
    return `<g class="gb-we-axis${on ? ' is-on' : ''}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-axis="${key}" aria-label="${esc(name)}"><title>${esc(name)}</title>`
      + `<circle class="gb-we-hit" cx="${px(x)}" cy="${px(y)}" r="10"/><circle class="gb-we-hit gb-we-coarse" cx="${px(x)}" cy="${px(y)}" r="22"/>`
      + `<circle class="gb-we-ring" cx="${px(x)}" cy="${px(y)}" r="9"/><circle class="gb-we-dot" cx="${px(x)}" cy="${px(y)}" r="${on ? 5 : 4}"/></g>`;
  }).join('')}</g>`);

  // --- Griffe: Ankerpunkt und mögliche Versätze (der erste freie Platz gilt, siehe placeHandles)
  const wanted = [];
  const want = (key, ax, ay, axis, sign, offsets, len = 0) => {
    if (!visible.includes(key)) return;
    const [min, max] = wallRange(wall, key, links);
    wanted.push({ key, ax, ay, axis, sign, len, offsets, value: finite(valueOf(key)) ? valueOf(key) : 0, min, max });
  };
  const onBack = (t) => P(shape.lowR.x + t * (shape.topR.x - shape.lowR.x), shape.lowR.y + t * (shape.topR.y - shape.lowR.y));
  const onFront = (t) => P(shape.topL.x + t * (shape.lowL.x - shape.topL.x), shape.topL.y + t * (shape.lowL.y - shape.topL.y));
  const wallPx = shape.hTotal * s;
  const backT = links.uniform ? 0.5 : wallPx > 0 ? Math.min(0.5, 16 / wallPx) : 0;
  const back = onBack(backT);
  // Versatz entlang einer Wandkante um d px (nach oben bzw. unten)
  const along = (from, to, d) => {
    const len = Math.hypot((to.x - from.x) * s, (to.y - from.y) * s);
    if (!(len > 0)) return [0, d];
    return [((to.x - from.x) * s * d) / len, (-(to.y - from.y) * s * d) / len];
  };
  const frontPx = Math.hypot((shape.topL.x - shape.lowL.x) * s, (shape.topL.y - shape.lowL.y) * s);
  const down = (d) => along(shape.topL, shape.lowL, Math.min(d, Math.max(0, frontPx - 6)));
  const up = (d) => along(shape.lowR, shape.topR, Math.min(d, Math.max(0, wallPx * (1 - backT) - 30)));
  const yToe = oy - Math.max((shape.hFL * s) / 2, 11);
  const yHeel = (sy(-shape.drop) + sy(shape.hFR)) / 2;
  const yHeelMid = shape.drop > 0 ? yHeel : oy - Math.max((shape.hFR * s) / 2, 11);
  want('hW', (sx(shape.topL.x) + sx(shape.topR.x)) / 2, (yTopL + yTopR) / 2, 'y', 1, [[0, 0]]);
  want('bL', sx(0), yToe, 'x', -1, [[0, 0], [-13, 0], [-13, -8], [-18, 0]]);
  want('bR', sx(shape.xR), yHeelMid, 'x', 1, [[0, 0], [13, 0], [13, -8], [18, 0]]);
  want('hFM', sx(midLow), sy(shape.hFM), 'y', 1, [[0, 0]]);
  want('hFL', sx(0) + Math.min(8, (shape.bL * s) / 2), sy(shape.hFL), 'y', 1, [[0, 0], [10, 0], [0, -12], [10, -12], [-8, -12], [-14, -8], [-14, -16], [-22, -12], [-30, -12]]);
  want('hFR', sx(shape.xR) - Math.min(8, (shape.bR * s) / 2), sy(shape.hFR), 'y', 1, [[0, 0], [-10, 0], [0, -12], [-10, -12], [8, -12], [14, -8], [14, -16], [22, -12], [30, -12]]);
  want('bW', sx(back.x), sy(back.y), 'x', 1, [[0, 0], up(10), up(20), up(34), [13, 0]]);
  want('crown', xRight, yTopR, 'y', 1, [[0, 0], [0, -12], [12, 0]]);
  want('bWtop', sx(shape.topL.x), yTopL, 'x', -1, [[0, 0], down(24), down(36), down(50), [-13, 0]]);
  want('alpha', sx(shape.topR.x), yTopR, 'x', 1, [[22, 0], [22, 14], [26, -10], [34, 0], [22, 26]], shape.hTotal);
  want('crownDrop', sx(shape.topL.x), yTopL, 'y', -1, [[-22, 0], [-22, 14], [-22, -14], [-34, 0]]);
  want('soleAngle', sx(shape.xR), sy(-shape.drop), 'y', -1, [[8, 22], [22, 22], [0, 24], [-14, 22], [30, 10]], shape.xR);
  const yKey = (sy(k.points[0].y) + sy(k.points[3].y) + sy(k.points[1].y) + sy(k.points[2].y)) / 4;
  want('keyX', sx(k.x1), yKey, 'x', 1, [[-15, 2], [-22, 2], [-15, 12], [-28, 2]]);
  want('keyB', sx(k.x2), yKey, 'x', 1, [[15, 2], [22, 2], [15, 12], [28, 2]]);
  want('keyT', (sx(k.x1) + sx(k.x2)) / 2, (sy(k.points[2].y) + sy(k.points[3].y)) / 2, 'y', -1, [[0, 14], [0, 22], [-12, 16], [12, 16]]);
  const handles = placeHandles(wanted, axes, W, H).sort((a, b) => order(a.key) - order(b.key));
  const cmHint = L('Ziehen rastet auf 5 cm, mit der Umschalttaste auf 1 cm. Pfeiltasten: ±5 cm, mit Umschalt ±1 cm. Enter: Zahl eingeben.',
    'Dragging snaps to 5 cm, with Shift to 1 cm. Arrow keys: ±5 cm, with Shift ±1 cm. Enter: type a number.');
  const angleHint = L('Ziehen rastet auf 1°, mit der Umschalttaste auf 0.5°. Pfeiltasten: ±1°, mit Umschalt ±0.5°. Enter: Zahl eingeben.',
    'Dragging snaps to 1°, with Shift to 0.5°. Arrow keys: ±1°, with Shift ±0.5°. Enter: type a number.');
  out.push(`<g class="gb-we-handles">${handles.map((h) => {
    const [base, sub] = wallDimSymbol(h.key, links);
    // ohne Unterstrich: Bildschirmleser sagten „b Unterstrich R“ (Prüfrunde 10.12.2026)
    const name = `${wallDimName(h.key, links)} ${base}${sub || ''}`;
    const text = wallValueText(h.key, valueOf(h.key));
    const cls = `gb-we-handle gb-we-${h.axis}${isBad(h.key) ? ' is-bad' : ''}${h.key === hot || h.key === active ? ' is-hot' : ''}${h.key === active ? ' is-active' : ''}`;
    // Führungslinie vom Ankerpunkt zum versetzten Griff
    const lead = Math.hypot(h.x - h.ax, h.y - h.ay) > 6 ? `<path class="gb-we-lead" d="M${px(h.ax)} ${px(h.ay)}L${px(h.x)} ${px(h.y)}"/>` : '';
    return `<g class="${cls}" role="slider" tabindex="0" data-key="${h.key}" data-handle="${h.key}" aria-label="${esc(name)}" aria-orientation="${h.axis === 'x' ? 'horizontal' : 'vertical'}"`
      + ` aria-valuemin="${h.min}" aria-valuemax="${h.max}" aria-valuenow="${clamp(h.value, h.min, h.max)}" aria-valuetext="${esc(text)}"><title>${esc(`${name}: ${text}. ${WALL_ANGLES.includes(h.key) ? angleHint : cmHint}`)}</title>`
      + lead
      + `<circle class="gb-we-hit" cx="${px(h.x)}" cy="${px(h.y)}" r="12"/><circle class="gb-we-hit gb-we-coarse" cx="${px(h.x)}" cy="${px(h.y)}" r="22"/>`
      + `<circle class="gb-we-ring" cx="${px(h.x)}" cy="${px(h.y)}" r="9"/>`
      + `<rect class="gb-we-knob" x="${px(h.x - 4.5)}" y="${px(h.y - 4.5)}" width="9" height="9" rx="2"/></g>`;
  }).join('')}</g>`);

  out.push(`<text class="gb-we-note" x="${W - 5}" y="12" text-anchor="end" aria-hidden="true">${esc(gridText(grid))}</text>`);
  return { html: out.join(''), width: W, height: H, view: v, grid, shape, handles, dims, axes };
}

export const wallEditorAria = (grid) => L(
  `Stützmauer im Massstab mit Raster (${lengthText(grid.fine)}, kräftige Linien alle ${lengthText(grid.coarse)}). Griffe ziehen oder Masszahl anklicken.`,
  `Retaining wall to scale on a grid (${lengthText(grid.fine)}, bold lines every ${lengthText(grid.coarse)}). Drag the handles or click a dimension.`);

// Wert eines Griffs aus dem Weg des Zeigers (px, y nach unten) seit dem Start. Winkel (handle.len > 0): der Griff
// sitzt am Ende eines Hebels der Länge len [cm] – tan(Winkel) = tan(Start) + Weg / len.
export function dragWallValue(wall, handle, dxPx, dyPx, scale, { fine = false, links = {}, start = handle.value } = {}) {
  const way = handle.axis === 'x' ? dxPx : -dyPx;
  const delta = (handle.sign * way) / scale;
  const raw = handle.len > 0 ? Math.atan(Math.tan(start * RAD) + delta / handle.len) / RAD : start + delta;
  return snapWallValue(wall, handle.key, raw, { fine, links });
}

// Richtung einer Pfeiltaste für einen Griff: +1 / −1 / 0. Entlang der Achse des Griffs bewegt die Taste den Griff
// dorthin, wohin sie zeigt (beim Sporn vergrössert ← das Mass); quer dazu gilt ↑ → mehr, ↓ ← weniger.
export function keyDirection(handle, key) {
  const along = handle.axis === 'x' ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowUp: 1, ArrowDown: -1 };
  const across = handle.axis === 'x' ? { ArrowUp: 1, ArrowDown: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
  if (along[key]) return along[key] * handle.sign;
  if (across[key]) return across[key];
  if (key === 'PageUp') return 1;
  if (key === 'PageDown') return -1;
  return 0;
}

// ---------------------------------------------------------------- Seite

export const TOUCH_HOLD_MS = 280; // Finger: Ziehen erst nach kurzem Halten, damit Scrollen die Mauer nicht verstellt
const TOUCH_SLOP = 10; // px: mehr Bewegung vor Ablauf der Haltezeit gilt als Scrollen
const MOUSE_SLOP = 3; // px: ein Klick ohne Bewegung ändert nichts

// Hängt den Editor in host (div). callbacks:
//   change(key, value, { live, source })  source: 'drag' (live), 'key', 'edit'
//   dragStart(key), dragEnd(key)          ein Zug = ein Schritt im Verlauf (die Seite fasst zusammen)
//   axis(key)                             Kippachse gewählt
//   hover(key | '')                       Mass in der Zeichnung berührt oder fokussiert
// Liefert { render({ model, links, bad }), setHot(key), dragging }.
export function createWallEditor(host, callbacks = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'gb-we');
  svg.setAttribute('role', 'group');
  host.textContent = '';
  host.appendChild(svg);

  let current = { model: null, links: {}, bad: [] };
  let drawn = null;
  let hot = '';
  let frozen = null;
  let drag = null;
  let edit = null;
  let width = 0;

  const call = (name, ...args) => (typeof callbacks[name] === 'function' ? callbacks[name](...args) : undefined);
  const handleOf = (key) => (drawn ? drawn.handles.find((h) => h.key === key) : null);

  function paint() {
    if (!current.model) return;
    const measured = host.clientWidth;
    if (measured > 0) width = measured;
    const focused = svg.contains(document.activeElement) ? document.activeElement : null;
    const refocus = focused ? (focused.dataset.handle ? `[data-handle="${focused.dataset.handle}"]` : focused.dataset.axis ? '[data-axis][aria-checked="true"]' : '') : '';
    drawn = drawWallEditor(current.model, { width: width || WALL_EDITOR_WIDTH, links: current.links, bad: current.bad, hot, view: frozen, active: drag && drag.active ? drag.key : '' });
    svg.setAttribute('viewBox', `0 0 ${drawn.width} ${drawn.height}`);
    svg.setAttribute('aria-label', wallEditorAria(drawn.grid));
    svg.innerHTML = drawn.html;
    if (refocus) {
      const again = svg.querySelector(refocus);
      if (again) again.focus({ preventScroll: true });
    }
    if (edit) placeEdit();
  }

  function setHot(key, { tell = false } = {}) {
    const next = key || '';
    if (next === hot) return;
    hot = next;
    svg.querySelectorAll('.is-hot').forEach((el) => { if (!el.classList.contains('is-active')) el.classList.remove('is-hot'); });
    if (hot) svg.querySelectorAll(`[data-key="${hot}"]`).forEach((el) => el.classList.add('is-hot'));
    if (tell) call('hover', hot);
  }

  // ---------- Ziehen
  const scaleOf = () => {
    const rect = svg.getBoundingClientRect();
    return rect.width > 0 && drawn ? drawn.width / rect.width : 1;
  };

  function activate() {
    if (!drag || drag.active) return;
    clearTimeout(drag.timer);
    drag.active = true;
    frozen = drawn.view;
    try { svg.setPointerCapture(drag.pointerId); } catch { /* Zeiger schon weg */ }
    svg.classList.add('is-dragging', `is-dragging-${drag.handle.axis}`);
    call('dragStart', drag.key);
    paint();
  }

  function finish(revert = false) {
    if (!drag) return;
    const was = drag;
    clearTimeout(was.timer);
    drag = null;
    try { svg.releasePointerCapture(was.pointerId); } catch { /* nicht gefangen */ }
    svg.classList.remove('is-dragging', 'is-dragging-x', 'is-dragging-y');
    if (!was.active) return;
    frozen = null;
    if (revert && was.last !== was.start) call('change', was.key, was.start, { live: true, source: 'drag' });
    call('dragEnd', was.key);
    paint();
  }

  svg.addEventListener('pointerdown', (event) => {
    if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const target = event.target.closest('[data-handle]');
    if (!target || !drawn) return;
    const handle = handleOf(target.dataset.handle);
    if (!handle) return;
    closeEdit(false);
    const touch = event.pointerType === 'touch';
    drag = { key: handle.key, handle, pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: handle.value, last: handle.value, active: false, touch, scale: drawn.view.s, timer: 0 };
    if (touch) drag.timer = setTimeout(activate, TOUCH_HOLD_MS);
    else {
      event.preventDefault(); // keine Textauswahl beim Ziehen
      target.focus({ preventScroll: true });
    }
  });
  svg.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const factor = scaleOf();
    const dx = (event.clientX - drag.x) * factor;
    const dy = (event.clientY - drag.y) * factor;
    if (!drag.active) {
      const moved = Math.hypot(dx, dy);
      if (drag.touch) {
        if (moved > TOUCH_SLOP) finish(); // Scrollen
        return;
      }
      if (moved < MOUSE_SLOP) return;
      activate();
    }
    event.preventDefault();
    const value = dragWallValue(current.model.wall, drag.handle, dx, dy, drag.scale, { fine: event.shiftKey, links: current.links, start: drag.start });
    if (value === drag.last) return;
    drag.last = value;
    call('change', drag.key, value, { live: true, source: 'drag' });
  });
  svg.addEventListener('pointerup', (event) => { if (drag && event.pointerId === drag.pointerId) finish(); });
  svg.addEventListener('pointercancel', (event) => { if (drag && event.pointerId === drag.pointerId) finish(); });
  svg.addEventListener('lostpointercapture', (event) => { if (drag && drag.active && event.pointerId === drag.pointerId) finish(); });
  // Finger: läuft ein Zug, rollt die Seite nicht mit
  svg.addEventListener('touchmove', (event) => { if (drag && drag.active && event.cancelable) event.preventDefault(); }, { passive: false });
  svg.addEventListener('contextmenu', (event) => { if (drag) event.preventDefault(); });

  // ---------- Zeigen und Fokus: Mass in der Zeichnung ↔ Feld
  svg.addEventListener('pointerover', (event) => {
    if (drag || edit) return;
    const target = event.target.closest('[data-key]');
    setHot(target ? target.dataset.key : '', { tell: true });
  });
  svg.addEventListener('pointerleave', () => { if (!drag && !edit) setHot(svg.contains(document.activeElement) && document.activeElement.dataset.key ? document.activeElement.dataset.key : '', { tell: true }); });
  svg.addEventListener('focusin', (event) => {
    const target = event.target.closest('[data-key]');
    if (target) setHot(target.dataset.key, { tell: true });
  });
  svg.addEventListener('focusout', (event) => {
    if (event.relatedTarget && svg.contains(event.relatedTarget)) return;
    if (!drag && !edit) setHot('', { tell: true });
  });

  // ---------- Klick: Masszahl → Feld in der Zeichnung, Punkt → Kippachse
  svg.addEventListener('click', (event) => {
    const axis = event.target.closest('[data-axis]');
    if (axis) {
      call('axis', axis.dataset.axis);
      return;
    }
    const label = event.target.closest('[data-edit]');
    if (label) openEdit(label.dataset.edit);
  });
  svg.addEventListener('dblclick', (event) => {
    const target = event.target.closest('[data-handle]');
    if (target) openEdit(target.dataset.handle);
  });

  // ---------- Tastatur
  svg.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag && drag.active) {
      event.preventDefault();
      finish(true);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const axis = event.target.closest('[data-axis]');
    if (axis && drawn) {
      const order = drawn.axes.map((item) => item.key);
      const at = order.indexOf(axis.dataset.axis);
      const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
      if (step && at >= 0) {
        event.preventDefault();
        call('axis', order[(at + step + order.length) % order.length]);
        const now = svg.querySelector('[data-axis][aria-checked="true"]');
        if (now) now.focus({ preventScroll: true });
      } else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        call('axis', axis.dataset.axis);
      }
      return;
    }
    const target = event.target.closest('[data-handle]');
    if (!target || !drawn || drag) return;
    const handle = handleOf(target.dataset.handle);
    if (!handle) return;
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      openEdit(handle.key);
      return;
    }
    const dir = keyDirection(handle, event.key);
    if (!dir) return;
    event.preventDefault();
    const now = wallValue(current.model, handle.key);
    const value = stepWallValue(current.model.wall, handle.key, dir, { fine: event.shiftKey, page: event.key.startsWith('Page'), links: current.links, current: now });
    if (value !== now) call('change', handle.key, value, { live: false, source: 'key' });
  });

  // ---------- Feld in der Zeichnung
  function placeEdit() {
    const d = drawn && drawn.dims.find((item) => item.key === edit.key);
    if (!d) {
      closeEdit(false);
      return;
    }
    const rect = svg.getBoundingClientRect();
    const f = drawn.width > 0 ? rect.width / drawn.width : 1;
    const w = 68;
    const left = d.anchor === 'middle' ? d.x * f - w / 2 : d.anchor === 'end' ? d.x * f - w : d.x * f - 6;
    edit.input.style.left = `${clamp(left, 0, Math.max(0, rect.width - w))}px`;
    edit.input.style.top = `${clamp(d.y * f - 20, 0, Math.max(0, rect.height - 30))}px`;
  }

  function openEdit(key) {
    closeEdit(false);
    if (!drawn || !drawn.dims.some((item) => item.key === key)) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'gb-we-input';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.spellcheck = false;
    const value = wallValue(current.model, key);
    input.value = finite(value) ? plain(value) : '';
    // Winkel dürfen negativ sein (α): Tastatur mit Minuszeichen
    if (WALL_ANGLES.includes(key) || key === 'crownDrop') input.inputMode = 'text';
    input.setAttribute('aria-label', `${wallDimName(key, current.links)} (${wallUnit(key)}) – ${L('Enter übernimmt, Escape bricht ab', 'Enter applies, Escape cancels')}`);
    edit = { key, input };
    host.appendChild(input);
    placeEdit();
    setHot(key, { tell: true });
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        closeEdit(true, true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeEdit(false, true);
      }
    });
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
    input.addEventListener('blur', () => closeEdit(true));
    input.focus({ preventScroll: true });
    input.select();
  }

  // apply: Wert übernehmen (keine Zahl: mit Enter bleibt das Feld rot offen, sonst fällt es weg); focus: zurück zum Griff
  function closeEdit(apply, focus = false) {
    if (!edit) return;
    const { key, input } = edit;
    const value = apply ? parseNumber(input.value) : null;
    if (apply && focus && (value === null || !finite(value))) {
      input.setAttribute('aria-invalid', 'true');
      input.select();
      return;
    }
    edit = null;
    input.remove();
    if (apply && finite(value) && value !== wallValue(current.model, key)) call('change', key, value, { live: false, source: 'edit' });
    if (focus) {
      const back = svg.querySelector(`[data-handle="${key}"]`);
      if (back) back.focus({ preventScroll: true });
    } else setHot('', { tell: true });
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const measured = host.clientWidth;
      if (measured > 0 && measured !== width && !drag) paint();
    }).observe(host);
  }

  return {
    render(next) {
      current = { model: next.model, links: next.links || {}, bad: next.bad || [] };
      paint();
    },
    setHot: (key) => setHot(key),
    get dragging() { return !!(drag && drag.active); },
    get editing() { return edit ? edit.key : ''; },
  };
}
