// Meldungen des Bereichs "slope" (Böschung, siehe messages.js): code: (params, opts) => L('Deutsch', 'English')
// Codes mit Präfix sl; Schema: docs/web/schema-boeschung.md (Rechenkern js/slope.js).
import { L } from './i18n.js';
import { fixed } from '../shared/format.js';
import { verdictDigits } from './verdict.js';

// Zahl für den Text: höchstens `decimals` Stellen, echtes Minuszeichen; ohne Zahl „…“ (nie „undefined“/„NaN“)
const fmt = (value, decimals = 3) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '…';
  const f = 10 ** decimals;
  return String(Math.round(value * f) / f).replace('-', '−');
};
// Sicherheit mit den Nachkommastellen der Ergebnisse (opts.decimals wie in Kopf und Karte), sonst 2
const fmtF = (value, opts) => fmt(value, opts && Number.isInteger(opts.decimals) ? opts.decimals : 2);
// F gegen F_erf wie Kopfzeile und Karte: feste Stellen, so viele, dass die Rundung das Urteil nicht umdreht;
// F_erf mit den Stellen, die es braucht (mindestens 2)
const digitsOf = (opts) => (opts && Number.isInteger(opts.decimals) ? opts.decimals : 2);
const fBelow = (F, Freq, opts) => (typeof F === 'number' && Number.isFinite(F) && typeof Freq === 'number' && Number.isFinite(Freq)
  ? fixed(F, verdictDigits(F, Freq, false, digitsOf(opts), 'ge', 'exact')).replace('-', '−') : fmtF(F, opts));
const fReq = (Freq) => (typeof Freq === 'number' && Number.isFinite(Freq) ? fixed(Freq, Math.max(2, (String(Freq).split('.')[1] || '').length)) : '…');
// „ (eingegeben: 90°)“ nur, wenn eine Zahl vorliegt
const given = (value, unit = '') => (typeof value === 'number' && Number.isFinite(value)
  ? [` (eingegeben: ${fmt(value)}${unit})`, ` (entered: ${fmt(value)}${unit})`]
  : ['', '']);

const NAMES = {
  H: ['Die Böschungshöhe H', 'The slope height H', 'm'],
  q: ['Die Auflast q', 'The surcharge q', 'kN/m²'],
  gws: ['Die Lage des Wassers (GWS bzw. Flurabstand)', 'The water position (GWL or depth below ground)', 'm'],
  Freq: ['Die erforderliche Sicherheit F_erf', 'The required factor of safety F_req', ''],
  qDist: ['Der Abstand der Auflast von der Böschungskante', 'The distance of the surcharge from the top edge of the slope', 'm'],
  qWidth: ['Die Breite der Auflast', 'The width of the surcharge', 'm'],
};
const RULES = {
  H: ['eine Zahl grösser als 0 sein', 'be a number greater than 0'],
  q: ['eine Zahl grösser/gleich 0 sein', 'be a number greater than or equal to 0'],
  gws: ['eine Zahl grösser/gleich 0 sein', 'be a number greater than or equal to 0'],
  Freq: ['eine Zahl grösser als 0 sein', 'be a number greater than 0'],
  qDist: ['eine Zahl grösser/gleich 0 sein', 'be a number greater than or equal to 0'],
  qWidth: ['eine Zahl grösser als 0 sein (leer = unbegrenzt)', 'be a number greater than 0 (empty = unlimited)'],
};
const LAYER_FIELDS = {
  h: ['die Mächtigkeit h', 'the thickness h', 'm', 'grösser als 0', 'greater than 0'],
  gamma: ['die Wichte γ', 'the unit weight γ', 'kN/m³', 'grösser als 0', 'greater than 0'],
  phi: ['der Reibungswinkel φ', 'the friction angle φ', '°', 'zwischen 0° und 90° (ohne 90°)', 'between 0° and 90° (excluding 90°)'],
  c: ['die Kohäsion c', 'the cohesion c', 'kN/m²', 'grösser/gleich 0', 'greater than or equal to 0'],
};

// „Berme 2“ nur mit Nummer
const bermNr = (p, word) => (Number.isFinite(p.berm) ? `${word} ${p.berm}` : word);

export const MESSAGES = {
  // Eingabe
  slNoLayer: () => L('Für die Böschung fehlt eine Bodenschicht.', 'The slope needs at least one soil layer.'),
  slAngleInvalid: (p) => {
    const [de, en] = given(p.value, '°');
    return L(`Die Böschungsneigung β muss zwischen 5° und 85° liegen${de}.`, `The slope angle β must lie between 5° and 85°${en}.`);
  },
  slValueInvalid: (p) => {
    const name = NAMES[p.name] || ['Ein Wert der Böschung', 'A slope value', ''];
    const rule = RULES[p.name] || ['eine gültige Zahl sein', 'be a valid number'];
    const unit = name[2] ? ` ${name[2]}` : '';
    const [de, en] = given(p.value, unit);
    return L(`${name[0]} muss ${rule[0]}${de}.`, `${name[1]} must ${rule[1]}${en}.`);
  },
  slLayerInvalid: (p) => {
    const field = LAYER_FIELDS[p.name] || ['ein Wert', 'a value', '', 'gültig', 'valid'];
    const nr = Number.isFinite(p.layer) ? ` ${p.layer}` : '';
    const [de, en] = given(p.value, field[2] ? ` ${field[2]}` : '');
    return L(`Schicht${nr}: ${field[0]} muss ${field[3]} sein${de}.`, `Layer${nr}: ${field[1]} must be ${field[4]}${en}.`);
  },
  slBermInvalid: (p) => {
    const field = p.name === 'b' ? ['die Breite b', 'the width b'] : ['die Höhe z über dem Fuss', 'the height z above the toe'];
    const [de, en] = given(p.value, ' m');
    return L(`${bermNr(p, 'Berme')}: ${field[0]} muss eine Zahl grösser als 0 sein${de}.`, `${bermNr(p, 'Berm')}: ${field[1]} must be a number greater than 0${en}.`);
  },
  slBermAboveCrest: (p) => L(
    `${bermNr(p, 'Berme')}: Sie muss unter der Krone liegen (z = ${fmt(p.z)} m, H = ${fmt(p.H)} m).`,
    `${bermNr(p, 'Berm')}: it must lie below the crest (z = ${fmt(p.z)} m, H = ${fmt(p.H)} m).`),
  slBermOrder: (p) => L(
    `${bermNr(p, 'Berme')}: Sie muss höher liegen als die Berme darunter (z = ${fmt(p.z)} m, darunter ${fmt(p.below)} m).`,
    `${bermNr(p, 'Berm')}: it must lie higher than the berm below (z = ${fmt(p.z)} m, below ${fmt(p.below)} m).`),
  slBermAngleInvalid: (p) => {
    const [de, en] = given(p.value, '°');
    const lo = Number.isFinite(p.min) ? p.min : 5;
    const hi = Number.isFinite(p.max) ? p.max : 85;
    return L(`${bermNr(p, 'Berme')}: Die Neigung der Böschung darüber muss zwischen ${lo}° und ${hi}° liegen${de}.`, `${bermNr(p, 'Berm')}: the slope angle above it must lie between ${lo}° and ${hi}°${en}.`);
  },
  // Rechnung
  slNoCircle: () => L(
    'Kein gültiger Gleitkreis gefunden: Im Suchbereich bildet kein Kreis einen Gleitkörper, der breit genug ist und ganz im Boden liegt.',
    'No valid slip circle found: within the search range no circle forms a sliding body that is wide enough and lies entirely in the soil.'),
  slComputeFailed: () => L('Die Böschung liess sich nicht berechnen (interner Fehler).', 'The slope could not be computed (internal error).'),
  slWaterAboveToe: () => L(
    'Der Grundwasserspiegel liegt über dem Böschungsfuss: Das Wasser tritt an der Böschung aus. Freies Wasser vor dem Fuss und Strömungskräfte sind nicht berücksichtigt.',
    'The groundwater level lies above the toe: water seeps out of the slope face. Free water in front of the toe and seepage forces are not considered.'),
  slInfiniteNoCohesion: () => L(
    'Unendlich lange Böschung: Der Überschlag gilt für Reibungsböden, die Kohäsion bleibt dort unberücksichtigt.',
    'Infinite slope: the estimate applies to frictional soils; cohesion is not taken into account there.'),
  slShallowC0: (p) => L(
    `Ohne Kohäsion (c = 0) nähern sich flache Gleitkreise dicht unter der Oberfläche dem Wert der unendlich langen Böschung; gesucht wird ab einer Breite des Gleitkörpers von b_min = ${fmt(p.minWidth, 2)} m.`,
    `Without cohesion (c = 0), shallow slip circles just below the surface approach the value of the infinite slope; the search starts at a sliding body width of b_min = ${fmt(p.minWidth, 2)} m.`),
  slSearchEdge: (p) => (p.bottom
    ? L(
      `Der kritische Kreis liegt am Rand des Suchbereichs (Kreisunterkante an der Suchtiefe y = ${fmt(p.yMin, 2)} m); tiefere Kreise können ungünstiger sein.`,
      `The critical circle lies at the edge of the search range (bottom of the circle at the search depth y = ${fmt(p.yMin, 2)} m); deeper circles may be more critical.`)
    : L(
      'Der kritische Kreis liegt am Rand des Suchbereichs (Mittelpunkt am Rand); grössere Kreise können ungünstiger sein.',
      'The critical circle lies at the edge of the search range (centre at the edge); larger circles may be more critical.')),
  slFBelowOne: (p, opts) => L(
    `F = ${fBelow(p.F, 1, opts)} < 1: Die Böschung ist rechnerisch instabil.`,
    `F = ${fBelow(p.F, 1, opts)} < 1: the slope is unstable by calculation.`),
  slFBelowReq: (p, opts) => L(
    `F = ${fBelow(p.F, p.Freq, opts)} < F_erf = ${fReq(p.Freq)}: Die erforderliche Sicherheit ist nicht erreicht.`,
    `F = ${fBelow(p.F, p.Freq, opts)} < F_req = ${fReq(p.Freq)}: the required factor of safety is not reached.`),
  // Nachweis mit Bemessungswerten nach SIA 267 (slope.method = 'sia267'): Grenze 1.00 statt F_erf
  slFdBelowOne: (p, opts) => L(
    `F_d = ${fBelow(p.F, 1, opts)} < 1.00: Der Nachweis mit Bemessungswerten nach SIA 267 ist nicht erfüllt.`,
    `F_d = ${fBelow(p.F, 1, opts)} < 1.00: the check with design values to SIA 267 is not satisfied.`),
};
