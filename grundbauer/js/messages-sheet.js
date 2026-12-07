// Meldungen des Bereichs "sheet" (siehe messages.js): code: (params) => L('Deutsch', 'English')
// Spundwand Kap. 8, hydraulischer Grundbruch, Profilwahl und Desktop-Datei .erdinator. Alle Codes beginnen mit "sp".
// Die Texte vertragen fehlende Parameter (dann „–“), damit nie „undefined“ oder „NaN“ erscheint.
import { L } from './i18n.js';
import { fixed } from '../shared/format.js';
import { verdictDigits } from './verdict.js';

// Zahl für den Text: höchstens d Nachkommastellen, Minus als „−“, ∞ für unendlich, „–“ wenn keine Zahl (Eingaben)
const n = (value, d = 2) => {
  if (value === Infinity) return '∞';
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  return String(Number(value.toFixed(d))).replace('-', '−');
};
// Ergebnis (Tiefe, Länge) wie im Ergebniskopf und in der Karte: Nachkommastellen der Darstellung (o.decimals, sonst 2)
const r = (value, o = {}) => {
  if (value === Infinity) return '∞';
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  const d = o && Number.isInteger(o.decimals) ? Math.min(4, Math.max(0, o.decimals)) : 2;
  return fixed(value, d).replace('-', '−');
};
// Sicherheit wie in der Karte: immer 2 Stellen („1.00“, nicht „1“)
const f2 = (value) => r(value, { decimals: 2 });
const s = (value) => (value === null || value === undefined || value === '' ? '–' : String(value));
// F unter F_min: so viele Stellen, dass die Zahl sichtbar kleiner ist (keine „F = 1.78 < F_min = 1.78“)
const fBelow = (F, Fmin) => (typeof F === 'number' && Number.isFinite(F) && typeof Fmin === 'number' && Number.isFinite(Fmin)
  ? fixed(F, verdictDigits(F, Fmin, false, 2, 'ge', 2)).replace('-', '−') : f2(F));

const GREEK = { alpha: 'α', beta: 'β', delta: 'δ' };
const coefList = (names, fallback = ['alpha', 'beta']) => {
  const list = (Array.isArray(names) && names.length ? names : fallback).map((name) => GREEK[name] || String(name));
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} ${L('und', 'and')} ${list[list.length - 1]}`;
};

const sideText = (side) => (side === 'passive' ? L('passive Seite', 'passive side') : L('aktive Seite', 'active side'));
const layerText = (p) => `${L('Schicht', 'Layer')} ${s(p.layer)} (${sideText(p.side)})`;

const VALUE_NAMES = {
  H: () => L('Wandhöhe H', 'wall height H'),
  T: () => L('Einbindetiefe T', 'embedment depth T'),
  gws: () => L('Grundwasserspiegel', 'groundwater level'),
  q: () => L('Auflast q', 'surcharge q'),
  u: () => L('Kopfüberstand u', 'head projection u'),
  gammaG: () => L('Partialfaktor γ_G', 'partial factor γ_G'),
};
const valueName = (name) => (VALUE_NAMES[name] ? VALUE_NAMES[name]() : s(name));

const ANGLE_NAMES = { alpha: 'α', beta: 'β', alphaP: 'α_p', betaP: 'β_p' };

// Situation der Beiwerte aus dem Schlüssel 'unverankert|Fall 3|phi 30' (sheet-pile.js coefSituationKey)
export function situationText(key) {
  const parts = typeof key === 'string' ? key.split('|') : [];
  if (parts.length !== 3) return '–';
  const anchored = parts[0] === 'verankert';
  const kase = parts[1].replace(/^Fall\s*/, '');
  const phi = parts[2].replace(/^phi\s*/, '');
  return `${anchored ? L('einfach verankert', 'single anchored') : L('unverankert', 'cantilever')}, ${L('Fall', 'case')} ${kase}, φ = ${phi === '?' ? '?' : `${phi}°`}`;
}

// Regel des Grundwasserfalls (sheet-pile.js sheetPileCase)
const caseRule = (kase) => ({
  1: () => L('GWS > H + T oder kein GWS', 'GWL > H + T or no GWL'),
  2: () => L('H ≤ GWS ≤ H + T', 'H ≤ GWL ≤ H + T'),
  3: () => L('H/2 ≤ GWS < H', 'H/2 ≤ GWL < H'),
  4: () => L('GWS < H/2', 'GWL < H/2'),
}[kase] || (() => '–'))();

const anchoredText = (anchored) => (anchored ? L('einfach verankerte', 'single-anchored') : L('unverankerte', 'cantilever'));

// Feldnamen der Desktop-Datei für Meldungen
const fileField = (p) => s(p.name);

const WEB_ONLY = {
  coef: () => L('Beiwerte α, β, δ (Desktop: eigene Tabelle)', 'coefficients α, β, δ (desktop: own table)'),
  sigma: () => L('zulässige Spannungen σ_zul', 'allowable stresses σ_lim'),
  Fmin: () => L('eigener Wert F_min', 'custom F_min'),
  minPressure: () => L('Mindesterddruck aus', 'minimum earth pressure off'),
  ratioRequired: () => L('erforderliches E_ph/E_ah', 'required E_ph/E_ah'),
  crownDrop: () => L('schräge Mauerkrone', 'sloping wall crest'),
  shearKey: () => L('Schubnocke', 'shear key'),
};
const DEFAULT_FIELDS = {
  alpha: () => L('Wandneigung α', 'wall inclination α'),
  beta: () => L('Geländeneigung β', 'terrain inclination β'),
  delta: () => L('Wandreibung δ', 'wall friction δ'),
  alphaP: () => L('Einbindneigung α_p', 'embedment inclination α_p'),
  betaP: () => L('Böschungsfuss β_p', 'slope toe β_p'),
  pSole: () => L('Auflast an der Sohle', 'surcharge at the base'),
  T: () => L('Einbindetiefe', 'embedment depth'),
};
const nameList = (names, table) => (Array.isArray(names) && names.length
  ? names.map((name) => (table[name] ? table[name]() : String(name))).join(', ')
  : '–');

const REASONS = {
  spLayered: () => L('anderer Boden', 'different soil'),
  spCohesion: () => L('Kohäsion', 'cohesion'),
  spProfileGap: () => L('Schichten reichen nicht so tief', 'layers do not reach that deep'),
};

export const MESSAGES = {
  // ---------- Eingaben ----------
  spValueInvalid: (p) => L(`Ungültiger Wert für ${valueName(p.name)}.`, `Invalid value for ${valueName(p.name)}.`),
  spNoLayers: () => L('Keine Bodenschicht auf der aktiven Seite – die Spundwand kann nicht bemessen werden.', 'No soil layer on the active side – the sheet pile cannot be designed.'),
  spLayerInvalid: (p) => L(`${layerText(p)}: Höhe, Wichte, Reibungswinkel oder Kohäsion fehlt oder ist ungültig.`, `${layerText(p)}: height, unit weight, friction angle or cohesion is missing or invalid.`),
  spAnglesNotZero: (p) => L(
    `Die Spundwand nach Kap. 8 gilt für eine senkrechte Wand und waagrechtes Gelände. Bitte auf 0 setzen: ${Array.isArray(p.names) && p.names.length ? p.names.map((k) => ANGLE_NAMES[k] || k).join(', ') : 'α, β'}.`,
    `The sheet-pile method of chapter 8 assumes a vertical wall and horizontal ground. Please set to 0: ${Array.isArray(p.names) && p.names.length ? p.names.map((k) => ANGLE_NAMES[k] || k).join(', ') : 'α, β'}.`),
  spSigmaInvalid: (p) => L(`Die zulässige Spannung für ${s(p.steel)} muss grösser als 0 sein.`, `The allowable stress for ${s(p.steel)} must be greater than 0.`),

  // ---------- Boden ----------
  spProfileGap: (p, o) => L(
    `Die Bodenschichten reichen nicht bis zum Spundwandfuss (Tiefe ${r(p.depth, o)} m). Unterste Schicht verlängern oder „unterste Schicht fortsetzen“ einschalten.`,
    `The soil layers do not reach the toe of the sheet pile (depth ${r(p.depth, o)} m). Extend the lowest layer or switch on “continue lowest layer”.`),
  spCohesion: (p) => L(
    `Die Bemessung nach Kap. 8 kennt keine Kohäsion: ${layerText(p)} hat c > 0. Mit α und β lässt sich nur kohäsionsloser Boden bemessen; der Erddruck bleibt schichtweise zu rechnen.`,
    `The chapter-8 design has no cohesion term: ${layerText(p)} has c > 0. α and β only apply to cohesionless soil; the earth pressure must still be calculated layer by layer.`),
  spLayered: (p) => L(
    `Die Bemessung nach Kap. 8 gilt nur für einen einheitlichen Boden (ein φ und eine Wichte γ) bis zum Spundwandfuss. ${layerText(p)} weicht ab (φ = ${n(p.phi, 3)}°, γ = ${n(p.gamma, 3)} kN/m³).`,
    `The chapter-8 design only applies to uniform soil (one φ and one unit weight γ) down to the toe. ${layerText(p)} differs (φ = ${n(p.phi, 3)}°, γ = ${n(p.gamma, 3)} kN/m³).`),

  // ---------- Beiwerte ----------
  spCoefMissing: (p) => L(
    `Für die ${anchoredText(p.anchored)} Spundwand, Fall ${s(p.case)}, φ = ${n(p.phi, 3)}° die Beiwerte ${coefList(p.names)} selbst eingeben. Bis dahin rechnet nur der hydraulische Grundbruch.`,
    `For the ${anchoredText(p.anchored)} sheet pile, case ${s(p.case)}, φ = ${n(p.phi, 3)}°, enter the coefficients ${coefList(p.names)} yourself. Until then only hydraulic heave is calculated.`),
  // φ liegt zwischen den Zeilen der Tabelle Kap. 8 (Desktop: keine Bemessung, Web: Beiwerte selbst eingeben)
  spCoefNotInTable: (p) => L(
    `φ = ${n(p.phi, 3)}° ist keine Zeile der Tabelle Kap. 8 (φ = ${(p.rows || []).map((v) => n(v, 3)).join(', ')}°), und Zwischenwerte sieht die Unterlage nicht vor. Nimm φ aus der Tabelle oder gib die Beiwerte selbst ein.`,
    `φ = ${n(p.phi, 3)}° is not a row of the chapter-8 table (φ = ${(p.rows || []).map((v) => n(v, 3)).join(', ')}°), and the course material gives no in-between values. Use a φ from the table or enter the coefficients yourself.`),
  spCoefNeed: (p) => L(
    `Gebraucht: ${coefList(p.names)} für ${anchoredText(p.anchored)} Spundwand, Fall ${s(p.case)}, φ = ${n(p.phi, 3)}°.`,
    `Needed: ${coefList(p.names)} for ${anchoredText(p.anchored)} sheet pile, case ${s(p.case)}, φ = ${n(p.phi, 3)}°.`),
  spCoefInvalid: (p) => L(
    `Der Beiwert ${GREEK[p.name] || s(p.name)} muss eine Zahl grösser als 0 sein (δ als Zahl bis 10 oder als Tausenderwert, z. B. 111).`,
    `Coefficient ${GREEK[p.name] || s(p.name)} must be a number greater than 0 (δ as a number up to 10 or as a per-mille value, e.g. 111).`),
  spCoefStale: (p) => L(
    `Die Beiwerte wurden für „${situationText(p.given)}“ eingegeben, jetzt gilt „${situationText(p.expected)}“. Bitte α, β (und δ) neu aus der Tabelle lesen und bestätigen.`,
    `The coefficients were entered for “${situationText(p.given)}”, now “${situationText(p.expected)}” applies. Please read α, β (and δ) again from the table and confirm.`),
  spCoefUnconfirmed: (p) => L(
    `Bitte bestätigen, dass die eingegebenen Beiwerte für „${situationText(p.expected)}“ gelten.`,
    `Please confirm that the entered coefficients apply to “${situationText(p.expected)}”.`),

  // ---------- Fälle (für die Anzeige) ----------
  spCase1: () => L('Fall 1: kein Grundwasser oder Grundwasser unter dem Spundwandfuss', 'Case 1: no groundwater or groundwater below the toe'),
  spCase2: () => L('Fall 2: Grundwasser zwischen Sohle und Spundwandfuss', 'Case 2: groundwater between base and toe'),
  spCase3: () => L('Fall 3: Grundwasser zwischen H/2 und der Sohle', 'Case 3: groundwater between H/2 and the base'),
  spCase4: () => L('Fall 4: Grundwasser höher als H/2', 'Case 4: groundwater above H/2'),

  // ---------- Ergebnis, massgebende Tiefe ----------
  spGovUndetermined: () => L(
    'Die massgebende Einbindetiefe ist nicht bestimmbar, weil der nötige Nachweis gegen hydraulischen Grundbruch nicht gerechnet werden kann.',
    'The governing embedment depth cannot be determined because the required check against hydraulic heave cannot be calculated.'),
  spTargetInvalid: (p, o) => L(
    `Die massgebende Einbindetiefe reicht bis ${r(p.depth, o)} m unter Gelände; bis dorthin erfüllt das Bodenprofil die Bedingungen von Kap. 8 nicht (${REASONS[p.reason] ? REASONS[p.reason]() : '–'}). Keine Länge bestimmbar.`,
    `The governing embedment depth reaches ${r(p.depth, o)} m below ground; down to there the soil profile does not satisfy the chapter-8 conditions (${REASONS[p.reason] ? REASONS[p.reason]() : '–'}). No length can be determined.`),
  spCaseChangesAtTgov: (p, o) => L(
    `Mit der massgebenden Einbindetiefe ${r(p.depth, o)} m gilt Fall ${s(p.caseNew)} statt Fall ${s(p.case)}: Einbindetiefe übernehmen und die Beiwerte für Fall ${s(p.caseNew)} eingeben.`,
    `With the governing embedment depth of ${r(p.depth, o)} m, case ${s(p.caseNew)} applies instead of case ${s(p.case)}: adopt the embedment depth and enter the coefficients for case ${s(p.caseNew)}.`),
  spCaseNearBoundary: (p) => {
    const dist = typeof p.gws === 'number' && typeof p.depth === 'number' ? Math.abs(p.gws - p.depth) : NaN;
    const cm = Number.isFinite(dist) ? Math.round(dist * 100) : NaN;
    const above = typeof p.gws === 'number' && typeof p.depth === 'number' && p.gws < p.depth;
    const name = p.boundary === 'H+T' ? 'H + T' : s(p.boundary);
    let where = L('nahe an', 'close to');
    if (Number.isFinite(dist) && dist < 1e-9) where = L('genau auf', 'exactly at');
    else if (Number.isFinite(cm)) where = `${cm < 1 ? L('weniger als 1', 'less than 1') : cm} cm ${above ? L('über', 'above') : L('unter', 'below')}`;
    return L(
      `GWS ${n(p.gws, 3)} m liegt ${where} der Fallgrenze ${name} = ${n(p.depth, 3)} m: Die App wählt Fall ${s(p.case)} (${caseRule(p.case)}). Läge der Wasserspiegel auf der anderen Seite der Grenze, gälte Fall ${s(p.caseOther)} mit anderen Beiwerten – die Lage des GWS prüfen.`,
      `GWL ${n(p.gws, 3)} m lies ${where} the case boundary ${name} = ${n(p.depth, 3)} m: the app chooses case ${s(p.case)} (${caseRule(p.case)}). If the water level were on the other side of the boundary, case ${s(p.caseOther)} would apply with different coefficients – check the groundwater level.`);
  },
  spQNotStandard: (p, o) => (p.q === 0
    ? L(
      `Ohne Auflast (q = 0): Die Beiwerte aus Kap. 8 gelten für eine Auflast von 10 kN/m². Die App rechnet darum mit der fiktiven Höhe H′ = H − 0.5 m = ${r(p.Hfict, o)} m. Ist eine Auflast vorgesehen, q = 10 kN/m² eingeben (dann H′ = H).`,
      `No surcharge (q = 0): the coefficients from chapter 8 apply to a surcharge of 10 kN/m². The app therefore uses the fictitious height H′ = H − 0.5 m = ${r(p.Hfict, o)} m. If a surcharge is intended, enter q = 10 kN/m² (then H′ = H).`)
    : L(
      `Auflast q = ${n(p.q, 2)} kN/m² statt 10 kN/m²: Die Beiwerte aus Kap. 8 gelten für 10 kN/m². Die App rechnet mit der fiktiven Höhe H′ = H − 0.5 + q/γ = ${r(p.Hfict, o)} m.`,
      `Surcharge q = ${n(p.q, 2)} kN/m² instead of 10 kN/m²: the coefficients from chapter 8 apply to 10 kN/m². The app uses the fictitious height H′ = H − 0.5 + q/γ = ${r(p.Hfict, o)} m.`)),
  spTBelowGov: (p, o) => L(
    `Die eingegebene Einbindetiefe T = ${n(p.T, 3)} m ist kleiner als die massgebende Einbindetiefe ${r(p.Tgov, o)} m.`,
    `The entered embedment depth T = ${n(p.T, 3)} m is smaller than the governing embedment depth of ${r(p.Tgov, o)} m.`),
  spDepthConvergence: () => L(
    'Die Einbindetiefe wurde nicht automatisch übernommen, weil sie sich nicht eindeutig einpendelt. Bitte Eingaben und Beiwerte prüfen.',
    'The embedment depth was not adopted automatically because it does not settle to a unique value. Please check the inputs and coefficients.'),
  spDepthCaseChanged: (p) => L(
    `Die Einbindetiefe wurde nicht übernommen: Mit der grösseren Tiefe gilt Fall ${s(p.caseNew)} statt Fall ${s(p.case)}. Bitte die Beiwerte für Fall ${s(p.caseNew)} eingeben.`,
    `The embedment depth was not adopted: with the greater depth case ${s(p.caseNew)} applies instead of case ${s(p.case)}. Please enter the coefficients for case ${s(p.caseNew)}.`),
  spDepthValidation: () => L(
    'Mit der grösseren Einbindetiefe ergibt sich keine gültige Bemessung; die Eingabe bleibt unverändert.',
    'The greater embedment depth does not give a valid design; the input remains unchanged.'),

  // ---------- Hydraulischer Grundbruch ----------
  spHydFminInvalid: () => L('Der eigene Wert F_min muss grösser als 0 sein.', 'The custom value F_min must be greater than 0.'),
  spHydInsufficient: (p, o) => L(
    `Hydraulischer Grundbruch: F = ${fBelow(p.F, p.Fmin)} < F_min = ${f2(p.Fmin)} mit T = ${n(p.T, 3)} m – die Einbindetiefe muss mindestens ${r(p.treq, o)} m sein.`,
    `Hydraulic heave: F = ${fBelow(p.F, p.Fmin)} < F_min = ${f2(p.Fmin)} with T = ${n(p.T, 3)} m – the embedment depth must be at least ${r(p.treq, o)} m.`),
  spHydTreqInfinite: () => L(
    'Unter der Sohle fehlt Boden mit γ′ > 0: Keine Einbindetiefe sichert gegen hydraulischen Grundbruch.',
    'There is no soil with γ′ > 0 below the base: no embedment depth secures against hydraulic heave.'),
  spHydWeightNonPositive: () => L(
    'Der Boden unter der Sohle hat unter Auftrieb kein positives Gewicht (γ′ ≤ 0).',
    'The soil below the base has no positive weight under buoyancy (γ′ ≤ 0).'),

  // ---------- Desktop-Datei .erdinator ----------
  spFileNotProject: () => L('Das ist keine Erdinator-Projektdatei.', 'This is not an Erdinator project file.'),
  spFileTooLarge: () => L('Die Projektdatei ist leer oder grösser als 2 MB.', 'The project file is empty or larger than 2 MB.'),
  spFileJson: () => L('Die Projektdatei enthält kein gültiges JSON.', 'The project file does not contain valid JSON.'),
  spFileStructure: () => L('Die Projektstruktur ist leer, zu gross oder hat einen ungültigen Feldnamen.', 'The project structure is empty, too large or has an invalid field name.'),
  spFileVersion: () => L('Diese Projektversion wird nicht unterstützt.', 'This project version is not supported.'),
  spFileMissingField: (p) => L(`Erforderliches Projektfeld fehlt: ${fileField(p)}.`, `Required project field is missing: ${fileField(p)}.`),
  spFileBadNumber: (p) => L(`Ungültige Zahl im Projektfeld ${fileField(p)}.`, `Invalid number in project field ${fileField(p)}.`),
  spFileBadValue: (p) => L(`Ungültiger Wert im Projektfeld ${fileField(p)}.`, `Invalid value in project field ${fileField(p)}.`),
  spFileEmptyField: (p) => L(`Leeres Pflichtfeld im Projekt: ${fileField(p)}.`, `Empty required project field: ${fileField(p)}.`),
  spFileWebFieldIgnored: (p) => L(`Das Feld ${fileField(p)} ist unbrauchbar und wird übergangen (Standardwert).`, `Field ${fileField(p)} is unusable and is skipped (default value).`),
  spFileRange: (p) => L(`Projektwert ausserhalb des erlaubten Bereichs: ${fileField(p)}.`, `Project value outside the permitted range: ${fileField(p)}.`),
  spFileLayerCount: () => L('Die Anzahl der Bodenschichten muss zwischen 1 und 500 liegen.', 'The number of soil layers must be between 1 and 500.'),
  spFileModeConflict: () => L('Das Projekt enthält widersprüchliche Rechenmodi.', 'The project contains conflicting calculation modes.'),
  spFileWallGeometry: () => L('Die Stützmauer-Geometrie fehlt oder ist widersprüchlich.', 'The retaining-wall geometry is missing or inconsistent.'),
  spFileWallInclined: () => L('Stützmauern mit geneigter Sohle sind noch nicht für Nachweise freigegeben.', 'Retaining walls with an inclined base are not yet approved for checks.'),
  spFileLayersTruncated: (p) => L(`Die Datei hat ${s(p.count)} Bodenschichten; übernommen werden die ersten ${s(p.max)}.`, `The file has ${s(p.count)} soil layers; the first ${s(p.max)} are used.`),
  spFileBaseInclinationIgnored: (p) => L(`Die Sohlneigung der Stützmauer (${n(p.value)}°) wird nicht übernommen.`, `The base inclination of the retaining wall (${n(p.value)}°) is not used.`),
  spFileWallSoleTaken: (p) => L(
    `Sohlneigung der Stützmauer (${n(p.value)}°) übernommen: Das Web neigt die Unterkante des Fundaments um die Spornspitze und rechnet das Gleiten in der schiefen Fuge. Die Desktop-App gibt solche Mauern nicht für Nachweise frei.`,
    `Base inclination of the retaining wall (${n(p.value)}°) taken over: the web app inclines the underside of the footing about the toe and checks sliding in the inclined joint. The desktop app does not approve such walls for checks.`),
  spFileBaseInclinationRange: (p) => L(
    `Die Sohlneigung der Stützmauer (${n(p.value)}°) liegt ausserhalb ${n(p.min)} … ${n(p.max)}° und wird nicht übernommen: Die Sohle ist waagrecht.`,
    `The base inclination of the retaining wall (${n(p.value)}°) is outside ${n(p.min)} … ${n(p.max)}° and is not used: the base is horizontal.`),
  spFileDesktopDefaults: (p) => L(
    `Wie in der Desktop-App auf die Vorgabe des Rechenmodus gesetzt: ${nameList(p.names, DEFAULT_FIELDS)}.`,
    `Set to the defaults of the calculation mode as in the desktop app: ${nameList(p.names, DEFAULT_FIELDS)}.`),
  spExportRejected: (p) => L(
    `Die Desktop-App wird diese Datei nicht öffnen (${p.reason && MESSAGES[p.reason] && p.reason !== 'spExportRejected' ? MESSAGES[p.reason]({ name: p.name }) : '–'}).`,
    `The desktop app will not open this file (${p.reason && MESSAGES[p.reason] && p.reason !== 'spExportRejected' ? MESSAGES[p.reason]({ name: p.name }) : '–'}).`),
  spExportDesktopIgnores: (p) => L(
    `Die Desktop-App kennt diese Eingaben nicht und rechnet mit ihren eigenen Werten: ${nameList(p.names, WEB_ONLY)}.`,
    `The desktop app does not know these inputs and uses its own values: ${nameList(p.names, WEB_ONLY)}.`),
};
