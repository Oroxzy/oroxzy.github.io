// Meldungen des Bereichs "wall" (siehe messages.js): code: (params) => L('Deutsch', 'English')
// Quelle der Texte: StuetzwandEingabe.xojo_code (:110-224) und StuetzwandBerechnung.xojo_code (:1078-1110).
import { L } from './i18n.js';
import { addMessages } from './messages.js';

// Zahl für den Text: höchstens 3 Stellen, echtes Minuszeichen; ohne Zahl „…“ (nie „undefined“/„NaN“)
const fmt = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '…';
  return String(Math.round(value * 1000) / 1000).replace('-', '−');
};

const FIELDS = {
  bL: ['Fundament links (Sporn)', 'Footing left (toe)'],
  bR: ['Fundament rechts (Ferse)', 'Footing right (heel)'],
  bW: ['Wandbreite unten', 'Wall width at the base'],
  bWtop: ['Wandbreite oben', 'Wall width at the top'],
  hFL: ['Fundamenthöhe links', 'Footing depth left'],
  hFM: ['Fundamenthöhe unter der Wand', 'Footing depth below the wall'],
  hFR: ['Fundamenthöhe rechts', 'Footing depth right'],
  hW: ['Wandhöhe ab OK Fundament', 'Stem height above the footing'],
  crown: ['Kronenüberstand', 'Crest projection'],
  crownDrop: ['Gefälle der Mauerkrone', 'Fall of the wall crest'],
  soleAngle: ['Sohlneigung α_s', 'Base inclination α_s'],
  keyX: ['Lage der Schubnocke', 'Position of the shear key'],
  keyB: ['Breite der Schubnocke', 'Width of the shear key'],
  keyT: ['Tiefe der Schubnocke', 'Depth of the shear key'],
  gammaStab: ['γ_stabil', 'γ_stab'],
  gammaPhi: ['γ_φ', 'γ_φ'],
  gammaE: ['γ_Erddruck', 'γ_earth pressure'],
  gammaC: ['γ_c', 'γ_c'],
  influenceDepth: ['Einflusstiefe', 'Influence depth'],
  Js: ['Setzungsbeiwert J_s', 'Settlement coefficient J_s'],
};
const field = (key) => {
  const entry = FIELDS[key];
  return entry ? L(entry[0], entry[1]) : L('Der Wert', 'The value');
};

// Namen wie in der Auswahl und der Zeichnung (wall-editor.js wallAxisName), dazu der Name im Desktop-Fenster
const AXES = {
  toeL: ['„Sporn aussen“ (Kipp L)', '“toe, outer edge”'],
  wallL: ['„Wand links“', '“wall, left face”'],
  wallR: ['„Wand rechts“', '“wall, right face”'],
  heelR: ['„Ferse aussen“ (Kipp R)', '“heel, outer edge”'],
};
const axis = (key) => {
  const entry = AXES[key];
  return entry ? L(entry[0], entry[1]) : L('die gewählte Achse', 'the selected axis');
};

const layer = (p) => (Number.isFinite(p.layer) ? ` ${p.layer}` : '');

export const MESSAGES = {
  // Eingabe der Geometrie (Desktop-Prüfung)
  wallNoGeometry: () => L('Es fehlen die Masse der Stützmauer.', 'The retaining wall dimensions are missing.'),
  wallValueNegative: (p) => L(`${field(p.field)} muss eine Zahl grösser/gleich 0 cm sein.`, `${field(p.field)} must be a number greater than or equal to 0 cm.`),
  wallValueNotPositive: (p) => L(`${field(p.field)} muss eine Zahl grösser als 0 cm sein.`, `${field(p.field)} must be a number greater than 0 cm.`),
  wallTopWiderThanBottom: () => L('Wandbreite oben darf nicht grösser als die Wandbreite unten sein.', 'Wall width at the top must not be greater than wall width at the base.'),
  wallFootLeftTooHigh: () => L('Fundamenthöhe links darf nicht grösser als die Fundamenthöhe unter der Wand sein.', 'Footing depth left must not be greater than footing depth below the wall.'),
  wallFootRightTooHigh: () => L('Fundamenthöhe rechts darf nicht grösser als die Fundamenthöhe unter der Wand sein.', 'Footing depth right must not be greater than footing depth below the wall.'),
  wallFootWidthZero: () => L('Die gesamte Fundamentbreite muss grösser als 0 cm sein.', 'The total footing width must be greater than 0 cm.'),
  // Neue Formen: schräge Krone, geneigte Sohle, Schubnocke
  wallShapeValueInvalid: (p) => L(`${field(p.field)} muss eine Zahl sein.`, `${field(p.field)} must be a number.`),
  wallSoleAngleInvalid: (p) => L(
    `Die Sohlneigung α_s muss zwischen ${fmt(p.min)}° und ${fmt(p.max)}° liegen (Ferse tiefer als die Spornspitze).`,
    `The base inclination α_s must be between ${fmt(p.min)}° and ${fmt(p.max)}° (heel lower than the toe).`),
  wallCrownDropTooLarge: () => L(
    'Das Gefälle der Mauerkrone muss kleiner sein als Wandhöhe plus Kronenüberstand – sonst hat die Wand vorn keine Höhe mehr.',
    'The fall of the wall crest must be smaller than the wall height plus the crest projection – otherwise the wall has no height left at the front.'),
  wallKeyWidthZero: () => L('Die Schubnocke braucht eine Breite grösser als 0 cm.', 'The shear key needs a width greater than 0 cm.'),
  wallKeyOutsideBase: () => L(
    'Die Schubnocke ragt über das Fundament hinaus: Lage plus Breite darf höchstens die Fundamentbreite sein.',
    'The shear key extends beyond the footing: position plus width must not exceed the footing width.'),
  wallAlphaInvalid: () => L('Mit dieser Wandneigung α lässt sich die Wand nicht zeichnen.', 'The wall cannot be drawn with this wall inclination α.'),
  wallSurchargeInvalid: () => L('Auflast muss eine Zahl grösser/gleich 0 kN/m² sein.', 'Surcharge must be a number greater than or equal to 0 kN/m².'),
  wallFactorInvalid: (p) => L(`${field(p.field)} muss grösser als 0 sein.`, `${field(p.field)} must be greater than 0.`),

  // Erddruck als Eingabe
  wallEarthPressureMissing: () => L('Für die Stützmauer fehlt der aktive Erddruck.', 'The active earth pressure for the retaining wall is missing.'),
  wallEarthPressureInvalid: () => L('Der Erddruck enthält Fehler; Kippen, Gleiten und Sohldruck werden nicht gerechnet.', 'The earth pressure contains errors; overturning, sliding and base pressure are not calculated.'),
  wallCohesionMissing: (p) => L(
    `Schicht${layer(p)} hat eine Kohäsion, aber keinen Kohäsionsanteil im Erddruck. Die Stützmauer rechnet ohne ihn nicht weiter.`,
    `Layer${layer(p)} has cohesion but no cohesion share in the earth pressure. The retaining wall is not calculated without it.`),

  // Nachweise
  wallSoleOutsideLayers: (p) => L(
    `Die Fundamentunterkante (${fmt(p.depth)} m unter Gelände) liegt ausserhalb der erfassten aktiven Bodenschichten. Bitte eine ausreichend tiefe Schicht ergänzen.`,
    `The footing underside (${fmt(p.depth)} m below ground) lies outside the recorded active soil layers. Please add a sufficiently deep layer.`),
  wallSolePhiInvalid: (p) => L(
    `Für das Gleiten braucht die Schicht${layer(p)} an der Fundamentunterkante einen Reibungswinkel zwischen 0° und 90°.`,
    `For sliding, layer${layer(p)} at the footing underside needs a friction angle between 0° and 90°.`),
  wallResultantOutsideBase: () => L(
    'Die Resultierende liegt ausserhalb der Fundamentsohle; der Sohldruck lässt sich nicht berechnen.',
    'The resultant lies outside the footing base; the base pressure cannot be calculated.'),

  // Hinweise
  wallAxisFallback: (p) => L(
    `Die Kippachse ${axis(p.from)} liegt auf keiner vorhandenen Kante; gerechnet wird mit ${axis(p.to)}.`,
    `The overturning axis ${axis(p.from)} is not on an existing edge; ${axis(p.to)} is used instead.`),
  // Entscheid 08.12.2026: Achse bleibt wählbar, mit Hinweis
  wallAxisHeel: () => L(
    'Kippachse „Ferse aussen“: kein üblicher Nachweis. Eine Winkelstützmauer kippt nach vorn über den Sporn; um die Ferse wirken alle Gewichte kippend, F_K wird darum sehr klein.',
    'Overturning axis “heel, outer edge”: not a usual check. A cantilever retaining wall overturns forwards over the toe; about the heel all weights act as overturning, so F_K becomes very small.'),
  wallEmbedmentMismatch: (p) => L(
    `Der Erddruck wurde mit T = ${fmt(p.value)} m gerechnet, die Stützmauer verlangt T = ${fmt(p.expected)} m (UK Fundament − H).`,
    `The earth pressure was calculated with T = ${fmt(p.value)} m, the retaining wall needs T = ${fmt(p.expected)} m (footing underside − H).`),
  wallPlaneMismatch: (p) => L(
    `Der Erddruck wurde nicht auf der Ebene durch das Fersenende gerechnet (Oberkante ${fmt(p.value)} m statt ${fmt(p.expected)} m über OK Gelände an der Wand).`,
    `The earth pressure was not calculated on the plane through the heel end (top ${fmt(p.value)} m instead of ${fmt(p.expected)} m above ground level at the wall).`),
  wallBaseAboveSole: (p) => L(
    `Die Fundamentunterkante (${fmt(p.depth)} m Tiefe) liegt höher als das Gelände vor der Mauer (H = ${fmt(p.H)} m): Das Fundament steckt vorne nicht im Boden. Bitte H und die Masse der Mauer prüfen. Erddruck unter der Fundamentunterkante wirkt mit umgekehrtem Hebel.`,
    `The underside of the footing (${fmt(p.depth)} m deep) is higher than the ground in front of the wall (H = ${fmt(p.H)} m): the footing is not embedded at the front. Please check H and the wall dimensions. Earth pressure below the underside acts with a reversed lever arm.`),
  wallPSoleHolding: (p) => L(
    `p_Sohle = ${fmt(p.value)} kN/m² vor der Mauer erhöht den Erdwiderstand E_ph und wirkt beim Kippen und Gleiten haltend. Das gilt nur für eine ständige Last; eine veränderliche Auflast vor der Mauer nicht ansetzen (p_Sohle = 0).`,
    `p_exc = ${fmt(p.value)} kN/m² in front of the wall increases the passive resistance E_ph and holds the wall against overturning and sliding. This only applies to a permanent load; do not apply a variable surcharge in front of the wall (p_exc = 0).`),
  wallMinPressureGoverns: (p) => L(
    `In Schicht${layer(p)} ist ${p.whole === false ? 'in einem Teil der Tiefe ' : ''}der Mindesterddruck massgebend; Kippen und Gleiten rechnen ${p.whole === false ? 'dort ' : ''}mit ihm (ohne Kohäsionsabzug).`,
    `In layer${layer(p)} the minimum earth pressure governs${p.whole === false ? ' over part of the depth' : ''}; overturning and sliding use it${p.whole === false ? ' there' : ''} (without cohesion deduction).`),
  wallSettlementInputMissing: () => L(
    'Für die Setzung braucht es Einflusstiefe und Setzungsbeiwert J_s.',
    'The settlement needs both the influence depth and the settlement coefficient J_s.'),
  wallSettlementValueInvalid: (p) => L(`${field(p.field)} muss grösser als 0 sein; die Setzung wird nicht gerechnet.`, `${field(p.field)} must be greater than 0; the settlement is not calculated.`),
  wallJsPermille: (p) => L(
    `J_s ist dimensionslos – meintest du ${fmt(p.suggestion)}? Werte aus einer Tabelle in ‰ durch 1000 teilen (${fmt(p.value)} ‰ = ${fmt(p.suggestion)}). Die Setzung wird erst mit dem dimensionslosen Wert gerechnet.`,
    `J_s is dimensionless – did you mean ${fmt(p.suggestion)}? Divide table values given in ‰ by 1000 (${fmt(p.value)} ‰ = ${fmt(p.suggestion)}). The settlement is only calculated with the dimensionless value.`),
  wallSettlementNoME: (p) => L(
    `Für die Setzung fehlt M_E in Schicht${layer(p)}.`,
    `M_E is missing in layer${layer(p)} for the settlement.`),
  wallMELarge: (p) => L(
    `M_E = ${fmt(p.value)} MN/m² in Schicht${layer(p)} ist sehr gross (üblich sind etwa 1 bis 300 MN/m²); die Setzung wird dadurch fast 0. Ist der Wert in kN/m² gemeint, ${fmt(p.value / 1000)} eingeben.`,
    `M_E = ${fmt(p.value)} MN/m² in layer${layer(p)} is very large (usual values are about 1 to 300 MN/m²); this makes the settlement almost zero. If the value is meant in kN/m², enter ${fmt(p.value / 1000)}.`),
  wallBaseWide: (p) => L(
    `Das Fundament ist mit b = ${fmt(p.b)} m mehr als viermal so breit, wie die Mauer hoch ist (D = ${fmt(p.D)} m). Die Masse sind in cm einzugeben, nicht in mm oder m.`,
    `With b = ${fmt(p.b)} m the footing is more than four times as wide as the wall is high (D = ${fmt(p.D)} m). Enter the dimensions in cm, not in mm or m.`),
  wallStemWide: (p) => L(
    `Die Wand ist mit b_W = ${fmt(p.bW)} m dicker, als die Mauer hoch ist (D = ${fmt(p.D)} m). Die Masse sind in cm einzugeben, nicht in mm oder m.`,
    `With b_W = ${fmt(p.bW)} m the wall is thicker than it is high (D = ${fmt(p.D)} m). Enter the dimensions in cm, not in mm or m.`),
  wallSettlementProfileShort: (p) => L(
    `Die Bodenschichten reichen nicht bis zur Einflusstiefe (${fmt(p.depth)} m unter Gelände); die Setzung wird nicht gerechnet.`,
    `The soil layers do not reach the influence depth (${fmt(p.depth)} m below ground); the settlement is not calculated.`),
};

addMessages('wall', MESSAGES);
