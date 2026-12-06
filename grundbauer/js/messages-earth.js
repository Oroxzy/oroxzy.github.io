// Meldungen des Bereichs "earth" (siehe messages.js): code: (params) => L('Deutsch', 'English')
// Codes von earth-pressure.js (computeEarthPressure → errors / warnings). Fehlende Parameter erscheinen als „–“.
import { L } from './i18n.js';

const num = (value) => {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return '–';
  return String(Math.round(n * 1000) / 1000).replace('-', '−');
};
const layer = (p) => num(p.layer);
const sideDe = (p) => (p.side === 'passive' ? 'passiv' : p.side === 'atRest' ? 'Ruhedruck' : 'aktiv');
const sideEn = (p) => (p.side === 'passive' ? 'passive' : p.side === 'atRest' ? 'at rest' : 'active');

export const MESSAGES = {
  // Fehler
  epInputInvalid: (p) => (Number(p.count) === 1
    ? L('Der Erddruck wird nicht gerechnet: Eine Eingabe ist ungültig.', 'Earth pressure is not calculated: one input is invalid.')
    : L(`Der Erddruck wird nicht gerechnet: ${num(p.count)} Eingaben sind ungültig.`, `Earth pressure is not calculated: ${num(p.count)} inputs are invalid.`)),
  epActiveProfileShort: (p) => L(
    `„Unterste Schicht fortsetzen“ ist aus: Die aktiven Schichten reichen nur bis ${num(p.value)} m, gerechnet wird bis ${num(p.depth)} m.`,
    `“Continue lowest layer” is off: the active layers only reach ${num(p.value)} m, the calculation needs ${num(p.depth)} m.`,
  ),
  epPassiveProfileShort: (p) => L(
    `„Unterste Schicht fortsetzen“ ist aus: Die passiven Schichten reichen nur bis ${num(p.value)} m, gerechnet wird bis ${num(p.depth)} m.`,
    `“Continue lowest layer” is off: the passive layers only reach ${num(p.value)} m, the calculation needs ${num(p.depth)} m.`,
  ),
  epKUndefined: (p) => L(
    `Schicht ${layer(p)} (${sideDe(p)}): Für φ = ${num(p.phi)}°, α = ${num(p.alpha)}°, β = ${num(p.beta)}° ist der Erddruckbeiwert nicht definiert (z. B. Gelände steiler als φ).`,
    `Layer ${layer(p)} (${sideEn(p)}): the earth pressure coefficient is not defined for φ = ${num(p.phi)}°, α = ${num(p.alpha)}°, β = ${num(p.beta)}° (e.g. ground steeper than φ).`,
  ),
  epPolygonSingular: (p) => L(
    `Kräfteparallelogramm (${sideDe(p)}): Zerlegung nicht möglich, weil cos θ = 0 (θ = ${num(p.value)}°).`,
    `Force parallelogram (${sideEn(p)}): resolution is not possible because cos θ = 0 (θ = ${num(p.value)}°).`,
  ),

  // Hinweise
  epPassivePhiHigh: (p) => L(
    `Passive Schicht ${layer(p)}: Bei φ = ${num(p.phi)}° > 35° überschätzt die Formel nach Coulomb den Erdwiderstand K_ph.`,
    `Passive layer ${layer(p)}: with φ = ${num(p.phi)}° > 35° the Coulomb formula overestimates the passive coefficient K_ph.`,
  ),
  epMinPressureUndefined: (p) => L(
    `Schicht ${layer(p)}: Der Mindesterddruck mit φ = 40° ist für diese Winkel nicht definiert und wird nicht angesetzt.`,
    `Layer ${layer(p)}: the minimum earth pressure with φ = 40° is not defined for these angles and is not applied.`,
  ),
  epMinPressurePhiHigh: (p) => L(
    `Schicht ${layer(p)}: φ = ${num(p.phi)}° ist grösser als 40°; der Mindesterddruck mit φ = 40° liegt über dem Erddruck ohne Kohäsion.`,
    `Layer ${layer(p)}: φ = ${num(p.phi)}° exceeds 40°; the minimum earth pressure with φ = 40° is larger than the earth pressure without cohesion.`,
  ),
  epNoPassiveLayers: () => L(
    'Keine Bodenschicht auf der passiven Seite: Der Erdwiderstand ist 0.',
    'No soil layer on the passive side: the passive earth pressure is 0.',
  ),
  epPassiveFromActiveIgnored: () => L(
    '„Passivprofil aus Aktivprofil“ wirkt nur ohne eigene passive Schichten; gerechnet wird mit den passiven Schichten.',
    '“Passive profile from active profile” only applies without own passive layers; the passive layers are used.',
  ),
  epAtRestNoPassive: () => L(
    'Ruhedruck: gerechnet wird nur bis zur Sohle; Einbindetiefe und passive Schichten bleiben unberücksichtigt.',
    'At-rest pressure: only down to the excavation level; embedment depth and passive layers are not considered.',
  ),
  epAtRestAngles: () => L(
    'Ruhedruck: K₀ = 1 − sin φ gilt für eine senkrechte Wand und waagrechtes Gelände; α und β gehen nicht in K₀ ein.',
    'At-rest pressure: K₀ = 1 − sin φ applies to a vertical wall and level ground; α and β do not enter K₀.',
  ),
  epAtRestCohesion: () => L(
    'Ruhedruck: Die Kohäsion wird nicht angesetzt.',
    'At-rest pressure: cohesion is not taken into account.',
  ),
};
