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

// K_ph bei ebenem Gelände zum Vergleich
const flatDe = (p) => (Number.isFinite(p.flat) && p.flat > 0 ? ` (bei ebenem Gelände ${num(p.flat)})` : '');
const flatEn = (p) => (Number.isFinite(p.flat) && p.flat > 0 ? ` (level ground: ${num(p.flat)})` : '');

export const MESSAGES = {
  // Fehler
  epInputInvalid: (p) => (Number(p.count) === 1
    ? L('Der Erddruck wird nicht gerechnet: Eine Eingabe ist ungültig.', 'Earth pressure is not calculated: one input is invalid.')
    : L(`Der Erddruck wird nicht gerechnet: ${num(p.count)} Eingaben sind ungültig.`, `Earth pressure is not calculated: ${num(p.count)} inputs are invalid.`)),
  epActiveProfileShort: (p) => L(
    `„Unterste Schicht fortsetzen“ ist aus: Die aktiven Schichten reichen nur bis ${num(p.value)} m, gerechnet wird bis ${num(p.depth)} m.`,
    `“Continue the lowest layer” is off: the active layers only reach ${num(p.value)} m, the calculation needs ${num(p.depth)} m.`,
  ),
  epPassiveProfileShort: (p) => L(
    `„Unterste Schicht fortsetzen“ ist aus: Die passiven Schichten reichen nur bis ${num(p.value)} m, gerechnet wird bis ${num(p.depth)} m.`,
    `“Continue the lowest layer” is off: the passive layers only reach ${num(p.value)} m, the calculation needs ${num(p.depth)} m.`,
  ),
  epKUndefined: (p) => L(
    `Schicht ${layer(p)} (${sideDe(p)}): Für φ = ${num(p.phi)}°, α = ${num(p.alpha)}°, β = ${num(p.beta)}° ist der Erddruckbeiwert nicht definiert (${p.side === 'passive' ? 'Gelände vor der Wand zu steil für dieses φ' : 'Gelände steiler als φ'} oder Wand zu stark geneigt).`,
    `Layer ${layer(p)} (${sideEn(p)}): the earth pressure coefficient is not defined for φ = ${num(p.phi)}°, α = ${num(p.alpha)}°, β = ${num(p.beta)}° (${p.side === 'passive' ? 'ground in front of the wall too steep for this φ' : 'ground steeper than φ'} or wall too strongly inclined).`,
  ),
  epPolygonSingular: (p) => L(
    `Kräfteparallelogramm (${sideDe(p)}): Zerlegung nicht möglich, weil cos θ = 0 (θ = ${num(p.value)}°).`,
    `Force parallelogram (${sideEn(p)}): resolution is not possible because cos θ = 0 (θ = ${num(p.value)}°).`,
  ),

  // Hinweise
  epPassivePhiHigh: (p) => L(
    `Passive Schicht ${layer(p)}: Bei φ = ${num(p.phi)}° > 35° überschätzt die Formel nach Coulomb den Erdwiderstandsbeiwert K_ph.`,
    `Passive layer ${layer(p)}: with φ = ${num(p.phi)}° > 35° the Coulomb formula overestimates the passive earth pressure coefficient K_ph.`,
  ),
  // drei Fälle: φ/2 ≤ β_p ≤ φ (auch bindig) · steiler als φ und bindig · steiler als φ und nichtbindig
  epPassiveSteep: (p) => (p.beta <= p.phi
    ? L(
      `Passive Schicht ${layer(p)}: Das Gelände vor der Wand steigt mit β_p = ${num(p.beta)}°, das ist mindestens φ/2 = ${num(p.phi / 2)}°. Dann überschätzt die Formel nach Coulomb den Erdwiderstand (unsichere Seite): K_ph = ${num(p.value)}${flatDe(p)}. Vorsichtiger ist β_p = 0.`,
      `Passive layer ${layer(p)}: the ground in front of the wall rises at β_p = ${num(p.beta)}°, which is at least φ/2 = ${num(p.phi / 2)}°. The Coulomb formula then overestimates the passive earth pressure (unsafe side): K_ph = ${num(p.value)}${flatEn(p)}. β_p = 0 is more cautious.`,
    )
    : p.c > 0 ? L(
      `Passive Schicht ${layer(p)}: Das Gelände vor der Wand steigt mit β_p = ${num(p.beta)}° steiler an als φ = ${num(p.phi)}°. K_ph = ${num(p.value)}${flatDe(p)} gilt nur, wenn die bindige Schicht so steil steht; das ist nachzuweisen, sonst liegt der Wert auf der unsicheren Seite.`,
      `Passive layer ${layer(p)}: the ground in front of the wall rises at β_p = ${num(p.beta)}°, steeper than φ = ${num(p.phi)}°. K_ph = ${num(p.value)}${flatEn(p)} only applies if the cohesive layer stands that steeply; this must be checked, otherwise the value is on the unsafe side.`,
    )
    : L(
      `Passive Schicht ${layer(p)}: Das Gelände vor der Wand steigt mit β_p = ${num(p.beta)}° steiler an als φ = ${num(p.phi)}°. So steil steht nichtbindiger Boden nicht; K_ph = ${num(p.value)}${flatDe(p)} ist viel zu gross (unsichere Seite).`,
      `Passive layer ${layer(p)}: the ground in front of the wall rises at β_p = ${num(p.beta)}°, steeper than φ = ${num(p.phi)}°. Cohesionless soil does not stand that steeply; K_ph = ${num(p.value)}${flatEn(p)} is far too large (unsafe side).`,
    )),
  // geneigte Wand vor der Baugrube (α_p), Entscheid 26.12.2026: ab +10° ebene Gleitfläche, ab −10° Kohäsionsanteil
  epPassiveTilt: (p) => L(
    `Passive Schicht ${layer(p)}: Bei der Wandneigung α_p = ${num(p.alpha)}° (10° oder mehr) überschätzt die Formel nach Coulomb den Erdwiderstand merklich (unsichere Seite): K_ph = ${num(p.value)}${Number.isFinite(p.upright) && p.upright > 0 ? ` (bei senkrechter Wand ${num(p.upright)})` : ''}. Vorsichtiger ist α_p = 0.`,
    `Passive layer ${layer(p)}: with the wall inclination α_p = ${num(p.alpha)}° (10° or more) the Coulomb formula noticeably overestimates the passive earth pressure (unsafe side): K_ph = ${num(p.value)}${Number.isFinite(p.upright) && p.upright > 0 ? ` (vertical wall: ${num(p.upright)})` : ''}. α_p = 0 is more cautious.`,
  ),
  epPassiveTiltCohesion: (p) => L(
    `Passive Schicht ${layer(p)}: Bei α_p = ${num(p.alpha)}° ist der Kohäsionsanteil 2·c·√K_ph zu gross (unsichere Seite). Der Erdwiderstand dieser Schicht kann dadurch einige Prozent zu gross sein, bei starker Neigung 10 % und mehr.`,
    `Passive layer ${layer(p)}: with α_p = ${num(p.alpha)}° the cohesion term 2·c·√K_ph is too large (unsafe side). The passive earth pressure of this layer may therefore be a few percent too large, with strong inclination 10% or more.`,
  ),
  epMinPressureUndefined: (p) => L(
    `Schicht ${layer(p)}: Der Mindesterddruck mit φ = 40° ist für diese Winkel nicht definiert und wird nicht angesetzt.`,
    `Layer ${layer(p)}: the minimum earth pressure with φ = 40° is not defined for these angles and is not applied.`,
  ),
  epMinPressurePhiHigh: (p) => L(
    `Schicht ${layer(p)}: φ = ${num(p.phi)}° ist grösser als 40°; der Mindesterddruck mit φ = 40° liegt über dem Erddruck ohne Kohäsion.`,
    `Layer ${layer(p)}: φ = ${num(p.phi)}° exceeds 40°; the minimum earth pressure with φ = 40° is larger than the earth pressure without cohesion.`,
  ),
  // Entscheid des Nutzers 26.12.2026; Stützmauer und Spundwand haben eigene Texte (wallPSoleHolding, spSoleLoad)
  epSoleLoad: (p) => L(
    `Die Auflast auf der Sohle (${num(p.value)} kN/m²) erhöht den Erdwiderstand E_ph. Nur ansetzen, wenn sie dauernd da ist.`,
    `The surcharge at excavation level (${num(p.value)} kN/m²) raises the passive resistance E_ph. Only use it if it is always there.`,
  ),
  epNoPassiveLayers: (p) => (p.T > 0
    ? L(
      'Keine Bodenschicht auf der passiven Seite: Der Erdwiderstand ist 0. Entweder eine Schicht vor der Wand eingeben (oder „Passivprofil aus Aktivprofil“ einschalten) oder die Einbindetiefe T auf 0 setzen.',
      'No soil layer on the passive side: the passive earth pressure is 0. Either enter a layer in front of the wall (or switch on “Passive profile from active profile”) or set the embedment depth T to 0.',
    )
    : L(
      'Keine Bodenschicht auf der passiven Seite: Der Erdwiderstand ist 0.',
      'No soil layer on the passive side: the passive earth pressure is 0.',
    )),
  epPassiveFromActiveIgnored: () => L(
    '„Passivprofil aus Aktivprofil“ wirkt nur ohne eigene passive Schichten; gerechnet wird mit den passiven Schichten.',
    '“Passive profile from active profile” only applies without own passive layers; the passive layers are used.',
  ),
  epAtRestNoPassive: () => L(
    'Ruhedruck: gerechnet wird nur bis zur Sohle; Einbindetiefe und passive Schichten bleiben unberücksichtigt.',
    'At-rest pressure: only down to the excavation level; embedment depth and passive layers are not considered.',
  ),
  epAtRestAngles: () => L(
    'Ruhedruck: K₀ = 1 − sin φ gilt für eine senkrechte Wand und waagrechtes Gelände; α und β werden nicht angesetzt.',
    'At-rest pressure: K₀ = 1 − sin φ applies to a vertical wall and level ground; α and β are not applied.',
  ),
  epAtRestCohesion: () => L(
    'Ruhedruck: Die Kohäsion wird nicht angesetzt.',
    'At-rest pressure: cohesion is not taken into account.',
  ),
};
