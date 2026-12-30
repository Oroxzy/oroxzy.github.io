// Meldungen des Bereichs "slope" (Böschung, siehe messages.js): code: (params, opts) => L('Deutsch', 'English')
// Codes mit Präfix sl; Schema: docs/web/schema-boeschung.md (Rechenkern js/slope.js).
import { L } from './i18n.js';
import { addMessages } from './messages.js';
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

// Eigener Gleitkreis: Grund, warum er keinen gültigen Gleitkörper bildet (slope.js OWN_CIRCLE_REASONS)
const OWN_REASONS = {
  input: ['Mittelpunkt und Radius müssen Zahlen sein, R grösser als 0', 'centre and radius must be numbers, R greater than 0'],
  cuts: ['Der untere Kreisbogen schneidet das Gelände nicht zweimal – er liegt ganz über oder ganz unter dem Gelände',
    'the lower arc of the circle does not cut the ground twice – it lies entirely above or below the ground'],
  above: ['Der Kreisbogen verläuft zwischen Austritt und Eintritt nicht ganz unter dem Gelände',
    'between exit and entry the arc does not run entirely below the ground'],
  empty: ['Der Gleitkörper ist leer oder zu klein für zwei Lamellen', 'the sliding body is empty or too small for two slices'],
  drive: ['Der Gleitkörper treibt nicht zum Fuss hin (Σ (W + P)·sin α ≤ 0) – meist liegt der Mittelpunkt zu weit rechts',
    'the sliding body does not drive towards the toe (Σ (W + P)·sin α ≤ 0) – usually the centre lies too far to the right'],
  mAlpha: ['Bei einer Lamelle wird m_α = cos α + sin α·tan φ / F nicht positiv – der Bogen steigt an einem Ende zu steil an',
    'for one slice m_α = cos α + sin α·tan φ / F is not positive – the arc rises too steeply at one end'],
  water: ['Der Wasserdruck übersteigt bei einer Lamelle ihr Gewicht samt Auflast (U > W + P)',
    'for one slice the water pressure exceeds its weight including surcharge (U > W + P)'],
  iteration: ['Die Iteration nach Bishop findet keinen Wert F', 'the Bishop iteration finds no value F'],
  other: ['Der Kreis bildet keinen gültigen Gleitkörper', 'the circle does not form a valid sliding body'],
};
const ownReason = (reason) => OWN_REASONS[reason] || OWN_REASONS.other;
// Zwei Sicherheiten so genau, dass sie sich im Text unterscheiden (höchstens 6 Stellen)
const pairDigits = (a, b, opts) => {
  let d = digitsOf(opts);
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return d;
  while (d < 6 && fixed(a, d) === fixed(b, d)) d++;
  return d;
};
const fNum = (value, d) => (typeof value === 'number' && Number.isFinite(value) ? fixed(value, d).replace('-', '−') : '…');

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
  // Ebene Gleitfuge unter F_erf, das massgebende F reicht: kein ✓ beim Urteil (Entscheide vom 26.12.2026)
  slWedgeLower: (p, opts) => {
    const from = {
      free: ['aus der freien Gleitfläche nach Spencer', 'from the free slip surface (Spencer)'],
      infinite: ['aus der unendlich langen Böschung', 'from the infinite slope'],
    }[p.governs] || ['aus dem Gleitkreis nach Bishop', 'from the slip circle (Bishop)'];
    const d = p.design ? ',d' : '';
    const [low, req] = [fBelow(p.Fwedge, p.Freq, opts), fReq(p.Freq)];
    const F = typeof p.F === 'number' && Number.isFinite(p.F) && Number.isFinite(p.Freq) ? fixed(p.F, verdictDigits(p.F, p.Freq, true, digitsOf(opts), 'ge', 'exact')) : fmtF(p.F, opts);
    const why = p.narrow ? L(
      ` Der Keil ist vom Fuss bis zum oberen Ende waagrecht nur ${fNum(p.width, 2)} m breit (Höhe / tan θ), schmaler als die Mindestbreite der Kreise b_min = ${fNum(p.minWidth, 2)} m; darum erfasst ihn die Suche nicht.`,
      ` From the toe to its upper end the wedge is only ${fNum(p.width, 2)} m wide horizontally (height / tan θ), narrower than the minimum width of the circles b_min = ${fNum(p.minWidth, 2)} m; the search therefore does not cover it.`) : '';
    return L(
      `Die ebene Gleitfuge liegt unter der Grenze: F_Keil${d} = ${low} < ${p.design ? '' : 'F_erf = '}${req}.${why} F${p.design ? '_d' : '_min'} = ${F} ${from[0]} reicht, gilt aber nicht für den Keil: Darum steht beim Urteil kein ✓. Böschung flacher ausführen oder sichern.`,
      `The planar slip surface lies below the limit: F_wedge${d} = ${low} < ${p.design ? '' : 'F_req = '}${req}.${why} F${p.design ? '_d' : '_min'} = ${F} ${from[1]} is sufficient but does not apply to the wedge: the verdict therefore carries no ✓. Make the slope flatter or secure it.`);
  },
  slInfiniteNoCohesion: () => L(
    'Unendlich lange Böschung: Für Schichten mit Kohäsion ist F∞ nur ein Überschlag, meist deutlich zu klein, und zählt nicht zum Urteil.',
    'Infinite slope: for layers with cohesion F∞ is only an estimate, usually clearly too low, and does not count in the verdict.'),
  // F∞ der Schichten ohne Kohäsion zählt zum Urteil (Entscheid vom 21.12.2026, Frage 9): der letzte Satz sagt das
  // depth: Hangwasser erst d unter dem Gelände – flache Kreise liegen darüber im Trockenen (Prüfrunde 3)
  slShallowC0: (p) => (p.parallel && p.depth > 0
    ? L(
      `Ohne Kohäsion (c = 0) nähern sich flache Gleitkreise dicht unter der Oberfläche dem Wert der unendlich langen Böschung ohne Wasser (es liegt erst d = ${fmt(p.depth, 4)} m unter dem Gelände). Reicht ein Kreis ins Wasser, kann sein F auch unter F∞ liegen: Die Lamellen rechnen mit der lotrechten Wasserhöhe (sichere Seite). Gesucht wird ab einer Breite des Gleitkörpers von b_min = ${fmt(p.minWidth, 2)} m${p.thin ? ', in dünnen Schichten ab ihrer halben Höhe' : ''}. F∞ dieser Schichten zählt im Urteil mit.`,
      `Without cohesion (c = 0), shallow slip circles just below the surface approach the value of the infinite slope without water (it lies d = ${fmt(p.depth, 4)} m below the ground surface). If a circle reaches into the water, its F can also lie below F∞: the slices use the vertical height of water (safe side). The search starts at a sliding body width of b_min = ${fmt(p.minWidth, 2)} m${p.thin ? ', in thin layers at half their height' : ''}. F∞ of these layers counts in the verdict.`)
    : p.parallel
    ? L(
      `Ohne Kohäsion (c = 0) nähern sich flache Gleitkreise dicht unter der Oberfläche einem Grenzwert unter F∞ der unendlich langen Böschung: Die Lamellen setzen den Porenwasserdruck mit der lotrechten Wasserhöhe an (sichere Seite), F∞ rechnet mit γ′/γ. Gesucht wird ab einer Breite des Gleitkörpers von b_min = ${fmt(p.minWidth, 2)} m${p.thin ? ', in dünnen Schichten ab ihrer halben Höhe' : ''}. F∞ dieser Schichten zählt im Urteil mit.`,
      `Without cohesion (c = 0), shallow slip circles just below the surface approach a limit below F∞ of the infinite slope: the slices take the pore water pressure from the vertical water height (safe side), F∞ uses γ′/γ. The search starts at a sliding body width of b_min = ${fmt(p.minWidth, 2)} m${p.thin ? ', in thin layers at half their height' : ''}. F∞ of these layers counts in the verdict.`)
    : L(
      `Ohne Kohäsion (c = 0) nähern sich flache Gleitkreise dicht unter der Oberfläche dem Wert der unendlich langen Böschung${p.wet ? ', unter Wasser einem kleineren Wert (die Lamellen rechnen mit der lotrechten Wasserhöhe, sichere Seite)' : ''}; gesucht wird ab einer Breite des Gleitkörpers von b_min = ${fmt(p.minWidth, 2)} m${p.thin ? ', in dünnen Schichten ab ihrer halben Höhe' : ''}. F∞ dieser Schichten zählt darum im Urteil mit.`,
      `Without cohesion (c = 0), shallow slip circles just below the surface approach the value of the infinite slope${p.wet ? ', under water a smaller value (the slices use the vertical height of water, safe side)' : ''}; the search starts at a sliding body width of b_min = ${fmt(p.minWidth, 2)} m${p.thin ? ', in thin layers at half their height' : ''}. F∞ of these layers therefore counts in the verdict.`)),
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
  // Eigener Gleitkreis (model.slope.ownCircle): ungültig bzw. ungünstiger als der gesuchte Kreis; das Urteil bleibt
  // in beiden Fällen beim gesuchten Kreis
  slOwnCircleInvalid: (p) => {
    const [de, en] = ownReason(p.reason);
    const at = `M (${fmt(p.x)} | ${fmt(p.y)}), R = ${fmt(p.R)} m`;
    return L(
      `Eigener Gleitkreis ${at}: ${de}. Er wird nicht gerechnet; Suche und Nachweis gelten unverändert.`,
      `Your own slip circle ${at}: ${en}. It is not computed; the search and the check remain unchanged.`);
  },
  slOwnCircleLower: (p, opts) => {
    const d = pairDigits(p.F, p.Fmin, opts);
    const own = p.design ? ['F_eigen,d', 'F_own,d'] : ['F_eigen', 'F_own'];
    const min = p.design ? 'F_d' : 'F_min';
    const reasons = [];
    if (p.narrow) reasons.push([`der Gleitkörper ist schmaler als b_min = ${fmt(p.minWidth, 2)} m`, `the sliding body is narrower than b_min = ${fmt(p.minWidth, 2)} m`]);
    if (p.crown) reasons.push(['der Gleitkörper liegt ganz auf der Krone (Grundbruch unter der Last, kein Böschungsbruch)', 'the sliding body lies entirely on the crest (bearing capacity failure under the load, not a slope failure)']);
    if (p.deep) reasons.push(['der Kreis reicht unter die Suchtiefe', 'the circle reaches below the search depth']);
    if (p.outside) reasons.push(['sein Mittelpunkt liegt ausserhalb des Suchbereichs', 'its centre lies outside the search range']);
    const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
    const why = reasons.length
      ? [`${upper(reasons.map((r) => r[0]).join('; '))} – solche Kreise lässt die Suche aus.`, `${upper(reasons.map((r) => r[1]).join('; '))} – the search leaves such circles out.`]
      : ['Er erfüllt die Regeln der Suche, wurde von ihr aber nicht gefunden – bitte als möglichen massgebenden Kreis prüfen.',
        'It meets the rules of the search but was not found by it – please check it as a possibly critical circle.'];
    // massgebend ist F∞ einer Schicht ohne Kohäsion (p.governs = 'infinite', p.layer; Entscheid vom 21.12.2026)
    if (p.governs === 'infinite') {
      const nr = Number.isFinite(p.layer) ? ` ${p.layer}` : '';
      return L(
        `Eigener Gleitkreis: ${own[0]} = ${fNum(p.F, d)} < ${min} = ${fNum(p.Fmin, d)} der unendlich langen Böschung (Schicht${nr}). ${why[0]} Das Urteil bleibt bei der unendlich langen Böschung.`,
        `Your own slip circle: ${own[1]} = ${fNum(p.F, d)} < ${min} = ${fNum(p.Fmin, d)} of the infinite slope (layer${nr}). ${why[1]} The verdict stays with the infinite slope.`);
    }
    // mit freier Fläche (p.governs): verglichen wird mit der massgebenden Fläche, die auch die freie Gleitfläche sein kann
    if (p.governs === 'free') {
      return L(
        `Eigener Gleitkreis: ${own[0]} = ${fNum(p.F, d)} < ${min} = ${fNum(p.Fmin, d)} der freien Gleitfläche nach Spencer. ${why[0]} Das Urteil bleibt bei der gesuchten Gleitfläche.`,
        `Your own slip circle: ${own[1]} = ${fNum(p.F, d)} < ${min} = ${fNum(p.Fmin, d)} of the free slip surface (Spencer). ${why[1]} The verdict stays with the searched slip surface.`);
    }
    return L(
      `Eigener Gleitkreis: ${own[0]} = ${fNum(p.F, d)} < ${min} = ${fNum(p.Fmin, d)} des Kreises aus der Suche. ${why[0]} Das Urteil bleibt bei ihm.`,
      `Your own slip circle: ${own[1]} = ${fNum(p.F, d)} < ${min} = ${fNum(p.Fmin, d)} of the circle found by the search. ${why[1]} The verdict stays with it.`);
  },
  // Freie Gleitfläche (model.slope.freeSurface): keine zulässige Fläche gefunden – massgebend bleibt der Kreis
  // p.layer: F∞ dieser Schicht ohne Kohäsion ist massgebend (Entscheid vom 21.12.2026), sonst der Kreis
  slFreeNone: (p) => (p && Number.isFinite(p.layer)
    ? L(
      `Freie Gleitfläche nach Spencer: Es wurde keine zulässige Gleitfläche gefunden. Massgebend ist die unendlich lange Böschung (Schicht ${p.layer}).`,
      `Free slip surface (Spencer): no admissible slip surface was found. The infinite slope (layer ${p.layer}) governs.`)
    : L(
      'Freie Gleitfläche nach Spencer: Es wurde keine zulässige Gleitfläche gefunden. Massgebend bleibt der Gleitkreis nach Bishop.',
      'Free slip surface (Spencer): no admissible slip surface was found. The slip circle (Bishop) remains governing.')),
  // Freie Fläche massgebend und F_erf ≤ F < 1.02 · F_erf (sl.verdict.close; Vorschlag 5, Entscheid vom 21.12.2026): nur
  // in der Karte und im Lösungsweg beim Urteil, keine Warnung unter der Skizze
  slFreeClose: () => L(
    'Knapp erfüllt – die Suche ist auf rund 1 % genau.',
    'Only just satisfied – the search is accurate to about 1 %.'),
  // Freie Fläche massgebend und ganz in Boden mit φ = 0 (Hinweis): Verfahren mit freier Gleitfläche geben dort bei tiefen,
  // geknickten Körpern oft ein zu kleines F; massgebend bleibt sie trotzdem (zur sicheren Seite). Fcircle mit so vielen
  // Stellen, dass es sich vom F der freien Fläche unterscheidet; mit SIA 267 F_d
  slFreeCohesive: (p, opts) => {
    const d = pairDigits(p.F, p.Fcircle, opts);
    const f = p.design ? 'F_d' : 'F';
    const phi = `${p.design ? 'φ_d' : 'φ'} ≤ ${fmt(typeof p.phiMax === 'number' ? p.phiMax : 5, 1)}°`;
    return L(
      `Die freie Gleitfläche liegt ganz in Boden mit ${phi} (fast nur Kohäsion). Für solchen Boden geben Verfahren mit freier Gleitfläche bei tiefen, geknickten Gleitkörpern oft eine zu kleine Sicherheit; der Gleitkreis nach Bishop (${f} = ${fNum(p.Fcircle, d)}) gilt hier als zuverlässiger. Massgebend bleibt zur sicheren Seite die freie Gleitfläche.`,
      `The free slip surface lies entirely in soil with ${phi} (almost cohesion only). For such soil, methods with a free slip surface often give too low a factor of safety for deep, kinked sliding bodies; the slip circle (Bishop, ${f} = ${fNum(p.Fcircle, d)}) is considered more reliable here. To be on the safe side, the free slip surface remains governing.`);
  },
};

addMessages('slope', MESSAGES);
