// Meldungen des Bereichs "footing" (Fundament, siehe messages.js): code: (params, opts) => L('Deutsch', 'English')
// Codes mit Präfix ft; Schema: docs/web/schema-fundament.md (Rechenkern js/footing.js).
import { L } from './i18n.js';
import { addMessages } from './messages.js';
import { verdictDigits, verdictTexts } from './verdict.js';

// Zahl für den Text: höchstens `decimals` Stellen, echtes Minuszeichen; ohne Zahl „…“ (nie „undefined“/„NaN“)
const fmt = (value, decimals = 3) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '…';
  const f = 10 ** decimals;
  return String(Math.round(value * f) / f).replace('-', '−');
};
const digitsOf = (opts) => (opts && Number.isInteger(opts.decimals) ? opts.decimals : 2);
// „ (eingegeben: 90°)“ nur, wenn eine Zahl vorliegt
const given = (value, unit = '') => (typeof value === 'number' && Number.isFinite(value)
  ? [` (eingegeben: ${fmt(value)}${unit})`, ` (entered: ${fmt(value)}${unit})`]
  : ['', '']);

const NAMES = {
  b: ['Die Breite b', 'The width b', 'm'],
  l: ['Die Länge l', 'The length l', 'm'],
  t: ['Die Einbindetiefe t', 'The embedment depth t', 'm'],
  VG: ['Die ständige Last V_G,k', 'The permanent load V_G,k', ''],
  VQ: ['Die veränderliche Last V_Q,k', 'The variable load V_Q,k', ''],
  eb: ['Die Ausmitte e_b', 'The eccentricity e_b', 'm'],
  el: ['Die Ausmitte e_l', 'The eccentricity e_l', 'm'],
  deltaR: ['Die Lastneigung δ_R', 'The load inclination δ_R', '°'],
  alpha: ['Die Sohlneigung α', 'The base inclination α', '°'],
  beta: ['Die Geländeneigung β', 'The ground inclination β', '°'],
  gammaG: ['Der Teilsicherheitsbeiwert γ_G', 'The partial factor γ_G', ''],
  gammaQ: ['Der Teilsicherheitsbeiwert γ_Q', 'The partial factor γ_Q', ''],
  gammaPhi: ['Der Teilsicherheitsbeiwert γ_φ', 'The partial factor γ_φ', ''],
  gammaC: ['Der Teilsicherheitsbeiwert γ_c', 'The partial factor γ_c', ''],
  gammaGamma: ['Der Teilsicherheitsbeiwert γ_γ', 'The partial factor γ_γ', ''],
  gammaR: ['Der Teilsicherheitsbeiwert γ_R', 'The partial factor γ_R', ''],
  zs: ['Die Einflusstiefe z_s', 'The influence depth z_s', 'm'],
  q: ['Die Auflast q', 'The surcharge q', 'kN/m²'],
  gws: ['Die Tiefe des Grundwasserspiegels', 'The depth of the groundwater level', 'm'],
};
const LAYER_FIELDS = {
  h: ['die Mächtigkeit h', 'the thickness h', 'm', 'grösser als 0', 'greater than 0'],
  gamma: ['die Wichte γ', 'the unit weight γ', 'kN/m³', 'zwischen 10 und 30 kN/m³', 'between 10 and 30 kN/m³'],
  phi: ['der Reibungswinkel φ', 'the friction angle φ', '°', 'zwischen 0° und 60°', 'between 0° and 60°'],
  c: ['die Kohäsion c', 'the cohesion c', 'kN/m²', 'grösser/gleich 0', 'greater than or equal to 0'],
  ME: ['der Steifemodul M_E', 'the constrained modulus M_E', 'MN/m²', 'grösser als 0 (oder leer)', 'greater than 0 (or empty)'],
};

// Seitentausch: welche Neigungen damit in Richtung l wirken
const swapNote = (p) => {
  const names = [[p.inclined, 'Die Lastneigung δ_R', 'The load inclination δ_R', 'δ_R'], [p.alpha, 'Die Sohlneigung α', 'The base inclination α', 'α'], [p.beta, 'Die Geländeneigung β', 'The ground inclination β', 'β']].filter((x) => x[0]);
  if (!names.length) return '';
  if (names.length === 1) return L(` ${names[0][1]} wirkt damit in Richtung l; die Skizze zeigt sie im Schnitt b.`, ` ${names[0][2]} thus acts in direction l; the sketch shows it in section b.`);
  const last = names.pop()[3];
  const list = names.map((x) => x[3]).join(', ');
  return L(` Die Neigungen ${list} und ${last} wirken damit in Richtung l; die Skizze zeigt sie im Schnitt b.`, ` The inclinations ${list} and ${last} thus act in direction l; the sketch shows them in section b.`);
};

export const MESSAGES = {
  // Eingabe
  ftNoLayer: () => L('Für das Fundament fehlt eine Bodenschicht.', 'The footing needs at least one soil layer.'),
  ftValueInvalid: (p) => {
    const name = NAMES[p.name] || ['Ein Wert des Fundaments', 'A footing value', ''];
    const unit = name[2] ? ` ${name[2]}` : '';
    const [de, en] = given(p.value, unit);
    const hasMax = typeof p.max === 'number' && Number.isFinite(p.max);
    const ruleDe = hasMax ? `zwischen ${fmt(p.min)} und ${fmt(p.max)}${unit} liegen` : `grösser/gleich ${fmt(p.min)}${unit} sein`;
    const ruleEn = hasMax ? `lie between ${fmt(p.min)} and ${fmt(p.max)}${unit}` : `be greater than or equal to ${fmt(p.min)}${unit}`;
    return L(`${name[0]} muss ${ruleDe}${de}.`, `${name[1]} must ${ruleEn}${en}.`);
  },
  ftLayerInvalid: (p) => {
    const field = LAYER_FIELDS[p.name] || ['ein Wert', 'a value', '', 'gültig', 'valid'];
    const nr = Number.isFinite(p.layer) ? ` ${p.layer}` : '';
    const [de, en] = given(p.value, field[2] ? ` ${field[2]}` : '');
    return L(`Schicht${nr}: ${field[0]} muss ${field[3]} sein${de}.`, `Layer${nr}: ${field[1]} must be ${field[4]}${en}.`);
  },
  ftNoStrength: (p) => L(
    `Schicht ${fmt(p.layer, 0)} an der Sohle hat weder Reibung noch Kohäsion (φ = 0 und c = 0): Sie trägt nichts.`,
    `Layer ${fmt(p.layer, 0)} at the base has neither friction nor cohesion (φ = 0 and c = 0): it carries nothing.`),
  ftResultantOutside: () => L(
    'Die Last greift ausserhalb des Fundaments an (Ausmitte ≥ halbe Seite): Es bleibt keine reduzierte Fläche.',
    'The load acts outside the footing (eccentricity ≥ half the side): no effective area remains.'),
  ftComputeFailed: () => L('Das Fundament liess sich nicht berechnen (interner Fehler).', 'The footing could not be computed (internal error).'),
  // Hinweise
  ftSidesSwapped: (p) => L(
    `Die Länge war kürzer als die Breite: gerechnet mit b = ${fmt(p.b)} m (kürzere Seite) und l = ${fmt(p.l)} m; die Ausmitten sind mitgetauscht.${swapNote(p)}`,
    `The length was shorter than the width: computed with b = ${fmt(p.b)} m (shorter side) and l = ${fmt(p.l)} m; the eccentricities are swapped as well.${swapNote(p)}`),
  ftEffSwapped: (p) => L(
    `Die reduzierte Länge ist kürzer als die reduzierte Breite: Die Formel rechnet mit b′ = ${fmt(p.bEff)} m und l′ = ${fmt(p.lEff)} m.`,
    `The reduced length is shorter than the reduced width: the formula uses b′ = ${fmt(p.bEff)} m and l′ = ${fmt(p.lEff)} m.`),
  ftGapOverHalf: (p) => (p.strip || !(p.el > 0) || !(p.eb > 0)
    ? L(
      'Die Fuge klafft über mehr als die halbe Fundamentbreite (Ausmitte grösser als ein Drittel der Seite).',
      'The open joint extends beyond half the footing width (eccentricity larger than one third of the side).')
    : L(
      'Die Fuge klafft bis über den Schwerpunkt der Sohle hinaus, also über mehr als die halbe Sohle: (e_b/b)² + (e_l/l)² > 1/9.',
      'The open joint extends beyond the centroid of the base, i.e. over more than half of it: (e_b/b)² + (e_l/l)² > 1/9.')),
  ftLayerInZone: (p) => L(
    `Schicht ${fmt(p.layer, 0)} beginnt ${fmt(p.depth, 2)} m unter der Sohle, innerhalb des Bruchkörpers (Tiefe rund ${fmt(p.zone, 2)} m). Die Formel setzt einen Boden voraus; gerechnet ist mit Schicht ${fmt(p.base, 0)} an der Sohle.`,
    `Layer ${fmt(p.layer, 0)} starts ${fmt(p.depth, 2)} m below the base, within the failure zone (depth about ${fmt(p.zone, 2)} m). The formula assumes one soil; layer ${fmt(p.base, 0)} at the base is used.`),
  ftIcClipped: () => L(
    'Bei diesem kleinen Reibungswinkel und der Lastneigung wird i_c nach der Formel negativ; gerechnet ist mit i_c = 0 (Kohäsionsglied entfällt).',
    'With this small friction angle and the load inclination, the formula gives a negative i_c; i_c = 0 is used (the cohesion term drops out).'),
  ftSlopeSteep: (p) => L(
    `Das Gelände ist mit β = ${fmt(p.beta, 1)}° mindestens so steil wie φ_d = ${fmt(p.phiD, 1)}°: Die Geländeneigungsfaktoren gelten nicht mehr. Die Böschung selbst prüfen (Modus Böschung).`,
    `With β = ${fmt(p.beta, 1)}° the ground is at least as steep as φ_d = ${fmt(p.phiD, 1)}°: the ground inclination factors no longer apply. Check the slope itself (Slope mode).`),
  ftSlopeCheck: () => L(
    'Geneigtes Gelände: Die Standsicherheit der Böschung mit dem Fundament ist getrennt nachzuweisen (Modus Böschung).',
    'Inclined ground: the stability of the slope with the footing must be checked separately (Slope mode).'),
  ftBelowRequired: (p, opts) => {
    const t = verdictTexts(p.E, p.R, false, digitsOf(opts), 'le', null);
    // Einheit wie in Kopfzeile und Karte (Streifen je Meter); ohne Angabe der Form nur die Zahlen
    const unit = p.strip === true ? ' kN/m' : p.strip === false ? ' kN' : '';
    return L(
      `E_N,d = ${t.value}${unit} > R_N,d = ${t.limit}${unit}: Die Tragfähigkeit ist nicht nachgewiesen.`,
      `E_N,d = ${t.value}${unit} > R_N,d = ${t.limit}${unit}: the bearing capacity is not verified.`);
  },
  ftSettlementNoME: (p) => L(
    `Setzung: Schicht ${fmt(p.layer, 0)} liegt in der Einflusstiefe und hat keinen Steifemodul M_E.`,
    `Settlement: layer ${fmt(p.layer, 0)} lies within the influence depth and has no constrained modulus M_E.`),
  ftSettlementEccentric: () => L(
    'Setzung für die mittige Last auf der ganzen Fläche; die Schiefstellung aus der Ausmitte ist nicht gerechnet.',
    'Settlement for the concentric load on the whole area; the tilt caused by the eccentricity is not computed.'),
  ftNetZero: () => L(
    'Die Entlastung durch den Aushub ist mindestens so gross wie der Sohldruck: keine Setzung aus der Last.',
    'The excavation unloading is at least as large as the base pressure: no settlement from the load.'),
  // net === false: keine Aushubentlastung gerechnet, der Satz dazu entfällt
  ftWaterAboveBase: (p) => L(
    `Der Grundwasserspiegel liegt über der Sohle: Den Auftrieb des Fundaments in den Lasten V selbst abziehen (wirksame Last)${p && p.net === false ? '' : '; die Aushubentlastung der Setzung rechnet dazu passend mit γ′ unter dem Wasserspiegel'}.`,
    `The groundwater level lies above the base: subtract the uplift on the footing from the loads V yourself (effective load)${p && p.net === false ? '' : '; the excavation unloading for the settlement uses γ′ below the water level accordingly'}.`),
  ftSliding: (p) => {
    const unit = p.strip === true ? ' kN/m' : p.strip === false ? ' kN' : '';
    // so viele Stellen, dass die beiden Zahlen verschieden dastehen („417.2 kN, mehr als … 417.2 kN“)
    const load = p.T < 0 ? -p.T : p.alpha > 0 ? p.T : p.H;
    const most = verdictDigits(load, p.R, false, 1, 'le');
    const d = fmt(load, most) === fmt(p.R, most) ? 1 : most; // auf sechs Stellen gleich: kurz bleiben
    // geneigte Sohle: verglichen wird in der Sohle; mit T_d < 0 gleitet es die Sohle hinunter
    const h = p.H > 0; // ohne Lastneigung gibt es kein H_d
    // ohne Last: Kräfte bei der Höchstlast
    const free = Number.isFinite(p.atMax);
    const lead = free ? L(`Ohne Last gerechnet mit der Höchstlast V_d = E_d,max = ${fmt(p.atMax, d)}${unit}${h ? ' und H_d = V_d·tan δ_R' : ''}. `, `Without load, calculated with the maximum load V_d = E_d,max = ${fmt(p.atMax, d)}${unit}${h ? ' and H_d = V_d·tan δ_R' : ''}. `) : '';
    const pull = `V_d·sin α${h ? ' − H_d·cos α' : ''}`;
    const press = `V_d·cos α${h ? ' + H_d·sin α' : ''}`;
    const normal = p.undrained || !Number.isFinite(p.N) ? '' : L(` mit N_d = ${press} = ${fmt(p.N, d)}${unit}`, ` with N_d = ${press} = ${fmt(p.N, d)}${unit}`);
    if (p.T < 0) {
      const R = p.undrained ? 'A′·c_d' : 'N_d·tan φ_d + A′·c_d';
      return L(
        `${lead}Die Vertikallast zieht das Fundament mit ${pull} = ${fmt(load, d)}${unit} die geneigte Sohle hinunter, mehr als der Widerstand gegen Gleiten ${R} = ${fmt(p.R, d)}${unit}${normal}: Das Fundament gleitet.`,
        `${lead}The vertical load pulls the footing down the inclined base with ${pull} = ${fmt(load, d)}${unit}, more than the sliding resistance ${R} = ${fmt(p.R, d)}${unit}${normal}: the footing slides.`);
    }
    if (p.alpha > 0) {
      return L(
        `${lead}In der geneigten Sohle ist T_d = H_d·cos α − V_d·sin α = ${fmt(load, d)}${unit} grösser als der Widerstand gegen Gleiten N_d·tan φ_d + A′·c_d = ${fmt(p.R, d)}${unit}${normal}: Das Fundament gleitet.`,
        `${lead}In the inclined base T_d = H_d·cos α − V_d·sin α = ${fmt(load, d)}${unit} exceeds the sliding resistance N_d·tan φ_d + A′·c_d = ${fmt(p.R, d)}${unit}${normal}: the footing slides.`);
    }
    return L(
      `${lead}Die waagrechte Last H_d = ${fmt(load, d)}${unit} ist grösser als der Widerstand gegen Gleiten V_d·tan φ_d + A′·c_d = ${fmt(p.R, d)}${unit}: Das Fundament gleitet.`,
      `${lead}The horizontal load H_d = ${fmt(load, d)}${unit} exceeds the sliding resistance V_d·tan φ_d + A′·c_d = ${fmt(p.R, d)}${unit}: the footing slides.`);
  },
  // leeres Feld zählt als 0: Ohne Eigengewicht stand „✓“ ohne Hinweis da (Prüfrunde 24.12.2026)
  ftNoPermanent: () => L('V_G,k = 0: Das Eigengewicht des Fundaments und die übrigen ständigen Lasten fehlen. Trag sie ein, sonst ist die Einwirkung zu klein.',
    'V_G,k = 0: the self-weight of the footing and the other permanent loads are missing. Enter them, otherwise the action is too small.'),
  ftSurchargeHolding: (p) => L(
    `q = ${fmt(p.value)} kN/m² neben dem Fundament erhöht den Tragwiderstand. Das gilt nur für eine ständige Last; Verkehr oder Lager nicht ansetzen (q = 0).`,
    `q = ${fmt(p.value)} kN/m² next to the footing increases the bearing resistance. This only applies to a permanent load; do not apply traffic or storage (q = 0).`),
  ftMELarge: (p) => L(
    `M_E = ${fmt(p.value)} MN/m² in Schicht ${fmt(p.layer, 0)} ist sehr gross (üblich sind etwa 1 bis 300 MN/m²); die Setzung wird dadurch fast 0. Ist der Wert in kN/m² gemeint, ${fmt(p.value / 1000)} eingeben.`,
    `M_E = ${fmt(p.value)} MN/m² in layer ${fmt(p.layer, 0)} is very large (usual values are about 1 to 300 MN/m²); this makes the settlement almost zero. If the value is meant in kN/m², enter ${fmt(p.value / 1000)}.`),
  ftUndrainedSliding: (p) => L(
    `Undrainiert (φ = 0)${Number.isFinite(p && p.atMax) ? ', ohne Last gerechnet mit der Höchstlast E_d,max' : ''}: Die waagrechte Last H_d ist grösser als A′·c_d – das Fundament gleitet; gerechnet ist mit i_c = 0.`,
    `Undrained (φ = 0)${Number.isFinite(p && p.atMax) ? ', without load calculated with the maximum load E_d,max' : ''}: the horizontal load H_d exceeds A′·c_d – the footing slides; i_c = 0 is used.`),
};

addMessages('footing', MESSAGES);
