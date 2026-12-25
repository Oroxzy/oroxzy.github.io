// Meldungen von Grundbauer Web, zweisprachig. Die Rechenmodule liefern nur { code, params }; der Text entsteht
// hier bzw. in den Bereichsdateien messages-<bereich>.js (je ein Agent, damit niemand dieselbe Datei ändert).
// Jede Bereichsdatei exportiert MESSAGES = { code: (params) => L('…', '…') }. tests-model.js prüft, dass jeder
// Code in beiden Sprachen einen Text hat und dass Codes nicht doppelt vorkommen.
// Fest dabei sind die Meldungen der Eingabe und des Erddrucks. Die der übrigen Bereiche melden sich mit addMessages() an,
// sobald ihre Datei lädt: Jeder Rechenkern (sheet-pile.js, retaining-wall.js, slope.js, footing.js) importiert seine
// Meldungen selbst – kein Ergebnis kommt ohne die Texte dazu, und der Start braucht sie nicht (js/mode-modules.js).
import { L } from './i18n.js';
import { MESSAGES as EARTH } from './messages-earth.js';

const fmt = (value) => String(value).replace('-', '−');

// Pfade aus sanitizeModel(raw, report) lesbar: 'layers.2.phi' → „Schicht 3: φ“, 'wall.bR' → „b_R“
const FIELD_NAMES = {
  title: () => L('Titel', 'title'), mode: () => L('Modus', 'mode'), qCategory: () => L('Kategorie der Auflast', 'surcharge category'),
  gws: () => L('GWS', 'GWL'), delta: () => 'δ/φ', alpha: () => 'α', beta: () => 'β', alphaP: () => 'α_p', betaP: () => 'β_p',
  pSole: () => L('p_Sohle', 'p_exc'), ratioRequired: () => 'E_ph/E_ah', continueLast: () => L('Unterste Schicht fortsetzen', 'continue lowest layer'),
  passiveFromActive: () => L('Passivprofil aus Aktivprofil', 'passive profile from active profile'), minPressure: () => L('Mindesterddruck', 'minimum pressure'),
  layers: () => L('Schichten', 'layers'), gamma: () => 'γ', phi: () => 'φ', ME: () => 'M_E', side: () => L('Seite', 'side'),
  sheetPile: () => L('Spundwand', 'sheet pile'), u: () => 'u', gammaG: () => 'γ_G', coefAlpha: () => L('Beiwert α', 'coefficient α'),
  coefBeta: () => L('Beiwert β', 'coefficient β'), coefDelta: () => L('Beiwert δ', 'coefficient δ'), sigma: () => 'σ', soil: () => L('Bodenart', 'soil type'),
  Fmin: () => 'F_min', wall: () => L('Stützmauer', 'retaining wall'), hW: () => 'h_W', bWtop: () => L('b_Wo', 'b_Wt'), bW: () => 'b_W', bL: () => 'b_L', bR: () => 'b_R',
  crownDrop: () => 'Δh_K', soleAngle: () => 'α_s', keyX: () => 'a_N', keyB: () => 'b_N', keyT: () => 't_N',
  hFL: () => 'h_FL', hFM: () => 'h_FM', hFR: () => 'h_FR', crown: () => L('ü', 'h_c'), axis: () => L('Kippachse', 'overturning axis'),
  terrainWedge: () => L('Geländekeil', 'ground wedge'), slidingCohesion: () => L('Kohäsion beim Gleiten', 'cohesion for sliding'),
  pressureOn: () => L('Erddruck auf', 'earth pressure on'),
  betaAllLayers: () => L('β auch in tieferen Schichten', 'β in deeper layers too'), gammaStab: () => L('γ_stabil', 'γ_stab'), gammaPhi: () => 'γ_φ', gammaE: () => 'γ_E', gammaC: () => 'γ_c',
  influenceDepth: () => 't_s', Js: () => 'J_s', view: () => L('Darstellung', 'display'), decimals: () => L('Dezimalstellen', 'decimal places'),
  pressure: () => L('Druckanzeige', 'pressure display'), style: () => L('Stil der Skizze', 'sketch style'),
  footing: () => L('Fundament', 'footing'), shape: () => L('Fundamentform', 'footing shape'), b: () => 'b', l: () => 'l', t: () => 't',
  VG: () => 'V_G,k', VQ: () => 'V_Q,k', eb: () => 'e_b', el: () => 'e_l', deltaR: () => 'δ_R', gammaQ: () => 'γ_Q',
  gammaGamma: () => 'γ_γ', gammaR: () => 'γ_R', zs: () => 'z_s', netPressure: () => L('Aushubentlastung', 'excavation unloading'),
  angle: () => 'β', qDist: () => 'a', qWidth: () => 'b', Freq: () => L('F_erf', 'F_req'),
  method: () => L('Nachweis der Böschung', 'slope check'),
  freeSurface: () => L('Freie Gleitfläche (Spencer)', 'Free slip surface (Spencer)'),
  heights: () => L('Eingabe der Höhen', 'height input'), toeLevel: () => L('BUK', 'toe level'),
};
const SHEET_NAMES = {
  method: () => L('Rechenweg der Verankerung', 'anchor method'), overdig: () => L('Aushub unter die nächste Ankerlage', 'excavation below the next anchor'),
  loadFigure: () => L('Lastfigur', 'pressure diagram'), loadFactor: () => L('Faktor der Umlagerung', 'redistribution factor'), foot: () => L('Fussauflager', 'toe support'),
};
export function fieldPathText(path) {
  const parts = String(path).split('.');
  if (parts[0] === 'layers' && /^\d+$/.test(parts[1] || '')) {
    const nr = `${L('Schicht', 'layer')} ${Number(parts[1]) + 1}`;
    if (parts[2] === 'soil') return `${nr}: ${L('Bodenklasse', 'soil class')}`;
    return parts[2] ? `${nr}: ${FIELD_NAMES[parts[2]] ? FIELD_NAMES[parts[2]]() : parts[2]}` : nr;
  }
  if (parts[0] === 'sheetPile' && parts[1] === 'sigma' && parts[2]) return `σ ${parts[2]}`;
  // Ankerlagen: 'sheetPile.anchors.1' → „Anker 2: z“
  if (parts[0] === 'sheetPile' && parts[1] === 'anchors') return /^\d+$/.test(parts[2] || '') ? `${L('Anker', 'anchor')} ${Number(parts[2]) + 1}: z` : L('Ankerlagen', 'anchor levels');
  if (parts[0] === 'sheetPile' && SHEET_NAMES[parts[1]]) return SHEET_NAMES[parts[1]]();
  // Bermen der Böschung: 'slope.berms.0.z' → „Berme 1: z“
  if (parts[0] === 'slope' && parts[1] === 'berms') {
    if (!/^\d+$/.test(parts[2] || '')) return L('Bermen', 'berms');
    const nr = `${L('Berme', 'berm')} ${Number(parts[2]) + 1}`;
    const names = { z: () => 'z', b: () => 'b', angle: () => 'β' };
    return parts[3] ? `${nr}: ${names[parts[3]] ? names[parts[3]]() : parts[3]}` : nr;
  }
  // Eigener Gleitkreis der Böschung: 'slope.ownCircle.x' → „Eigener Kreis: x_M“
  if (parts[0] === 'slope' && parts[1] === 'ownCircle') {
    const name = L('Eigener Kreis', 'Your own circle');
    const names = { x: 'x_M', y: 'y_M', R: 'R' };
    return parts[2] ? `${name}: ${names[parts[2]] || parts[2]}` : name;
  }
  const last = parts[parts.length - 1];
  return FIELD_NAMES[last] ? FIELD_NAMES[last]() : last;
}

const countWord = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Bermen: „Berme 2: “ nur mit Nummer; Zahlen nur, wenn vorhanden („ = 6 m“ bzw. „ (z > 3 m)“)
const bermNr = (p, word) => (Number.isFinite(p.berm) ? `${word} ${p.berm}: ` : `${word}: `);
const valueText = (v) => (Number.isFinite(v) ? ` ${fmt(v)}` : ''); // „Wert 5 ausserhalb …“
const numIs = (v, unit) => (Number.isFinite(v) ? ` = ${fmt(v)}${unit}` : '');
const numIn = (v, pre, unit) => (Number.isFinite(v) ? ` (${pre}${fmt(v)}${unit})` : '');
// Kote wie im Plan mit zwei Stellen (432.00), feinere Eingaben ungekürzt (437.755)
export const koteText = (v) => {
  if (!Number.isFinite(v)) return '';
  const t = Math.round(v * 1e6) / 1e6;
  return fmt(Math.abs(t * 100 - Math.round(t * 100)) < 1e-6 ? t.toFixed(2) : String(t));
};
const koteIn = (v, pre) => (Number.isFinite(v) ? ` (${pre}${koteText(v)})` : '');
const unitText = (u) => (u === 'm ü. M.' ? L('m ü. M.', 'm a.s.l.') : u ?? '');

// Eingabeprüfung (model.inputIssues) und Öffnen von Datei oder Link
export const MODEL_MESSAGES = {
  valueRange: (p) => L(`Wert${valueText(p.value)} ausserhalb ${fmt(p.min)} … ${fmt(p.max)} ${unitText(p.unit)}`.trim(), `Value${valueText(p.value)} outside ${fmt(p.min)} … ${fmt(p.max)} ${unitText(p.unit)}`.trim()),
  valueNotNumber: (p) => L(`Keine Zahl – erlaubt ${fmt(p.min)} … ${fmt(p.max)} ${unitText(p.unit)}`.trim(), `Not a number – allowed ${fmt(p.min)} … ${fmt(p.max)} ${unitText(p.unit)}`.trim()),
  // Böschung und Fundament haben keine Seiten (sideless)
  noActiveLayer: (p) => (p && p.sideless ? L('Noch keine Bodenschicht.', 'No soil layer yet.') : L('Noch keine Bodenschicht auf der aktiven Seite.', 'No soil layer on the active side yet.')),
  // mit Koten (p.crest, p.belowLevel): die Koten statt z und H
  bermAboveCrest: (p) => (Number.isFinite(p.crest)
    ? L(`${bermNr(p, 'Berme')}Kote muss unter der BOK liegen (< ${koteText(p.crest)})`, `${bermNr(p, 'Berm')}level must lie below the top of the slope (< ${koteText(p.crest)})`)
    : L(`${bermNr(p, 'Berme')}muss unter der Krone liegen (z < H${numIs(p.H, ' m')})`, `${bermNr(p, 'Berm')}must lie below the crest (z < H${numIs(p.H, ' m')})`)),
  bermOrder: (p) => (Number.isFinite(p.belowLevel)
    ? L(`${bermNr(p, 'Berme')}Kote muss über der Berme darunter liegen (> ${koteText(p.belowLevel)})`, `${bermNr(p, 'Berm')}level must lie above the berm below (> ${koteText(p.belowLevel)})`)
    : L(`${bermNr(p, 'Berme')}muss höher liegen als die Berme darunter${numIn(p.below, 'z > ', ' m')}`, `${bermNr(p, 'Berm')}must lie higher than the berm below${numIn(p.below, 'z > ', ' m')}`)),
  bermBelowToe: (p) => L(`${bermNr(p, 'Berme')}Kote muss über der BUK liegen${koteIn(p.toe, '> ')}`, `${bermNr(p, 'Berm')}level must lie above the toe of the slope${koteIn(p.toe, '> ')}`),
  // Böschung mit Koten: H = BOK − BUK (Zahlen nur, wenn vorhanden)
  slopeCrestLevel: (p) => (Number.isFinite(p.H) && p.H < p.min
    ? L(`BOK muss über der BUK liegen (BOK − BUK = ${fmt(p.H)} m)`, `The top of the slope must lie above its toe (top − toe = ${fmt(p.H)} m)`)
    : L(`Böschungshöhe BOK − BUK${numIs(p.H, ' m')}: erlaubt ${fmt(p.min)} … ${fmt(p.max)} m`, `Slope height top − toe${numIs(p.H, ' m')}: allowed ${fmt(p.min)} … ${fmt(p.max)} m`)),
  slopeGwsLevel: (p) => (Number.isFinite(p.gws) && p.gws < 0
    ? L(`Kote GWS darf nicht über der BOK liegen${koteIn(p.crest, '≤ ')}`, `Groundwater level must not lie above the top of the slope${koteIn(p.crest, '≤ ')}`)
    : L(`GWS höchstens ${fmt(p.max)} m unter der BOK`, `Groundwater at most ${fmt(p.max)} m below the top of the slope`)),
  fileValuesReplaced: (p) => {
    const list = (Array.isArray(p.fields) ? p.fields : []).map(fieldPathText);
    const shown = [...new Set(list)];
    const text = shown.slice(0, 8).join(', ') + (shown.length > 8 ? ' …' : '');
    return L(`Unbrauchbare Angaben durch zulässige Werte ersetzt oder weggelassen: ${text}.`, `Unusable entries replaced by permitted values or left out: ${text}.`);
  },
  fileGammaGReplaced: (p) => L(
    `Spundwand: γ_G = ${fmt(p.from)} ist in der App nicht wählbar (nur 1.0 oder 1.35); gerechnet ist mit γ_G = ${fmt(p.to)}.`,
    `Sheet pile wall: γ_G = ${fmt(p.from)} cannot be selected in the app (only 1.0 or 1.35); γ_G = ${fmt(p.to)} is used.`),
  fileLayersTruncated: (p) => L(
    `Die Aufgabe hat ${countWord(p.count, 'Bodenschicht', 'Bodenschichten')}; übernommen werden die ersten ${p.max}.`,
    `The task has ${countWord(p.count, 'soil layer', 'soil layers')}; the first ${p.max} are used.`),
};

export const AREAS = { model: MODEL_MESSAGES, earth: EARTH };
export const MESSAGES = { ...MODEL_MESSAGES, ...EARTH };

// Meldungen eines Bereichs anmelden (messages-<bereich>.js beim Laden)
export function addMessages(area, table) {
  AREAS[area] = table;
  Object.assign(MESSAGES, table);
}

// Text zu { code, params }; unbekannte Codes bleiben sichtbar statt zu verschwinden.
// opts.decimals: Nachkommastellen der Ergebnisse wie in Kopf und Karte (Meldungen mit Ergebniswerten folgen ihr)
export function message(item, opts = {}) {
  if (!item) return '';
  const fn = MESSAGES[item.code];
  return fn ? fn(item.params || {}, opts && typeof opts === 'object' ? opts : {}) : item.code;
}
