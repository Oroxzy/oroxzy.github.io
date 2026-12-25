// Abschnitte im Lösungsweg (Entscheid des Nutzers 06.12.2026: Zwischentitel und mitlaufende Leiste).
// Ein Abschnittstitel steht zwischen den Schritten (<section class="sol-step">) und nutzt die Klasse .sol-part aus
// shared/app.css. Die Leiste mit Sprungmarken und Urteilen baut app.js nach dem Rendern aus diesen Titeln
// (data-part = Schlüssel, Text = Titel); Urteile ✓/✗ findet sie über die Schritte bis zum nächsten Titel.
//
// Schlüssel (fest, auch für Tests und die Leiste):
//   earth    Erddruck (aktive Seite)          passive  Erdwiderstand
//   water    Wasserdruck                       check    Nachweis Erdwiderstand
//   polygon  Resultierende und Zerlegung (Kräfteparallelogramme)
//   wall     Mauer und Abmessungen             loads    Gewichte und Lasten
//   moments  Momente                           proofs   Nachweise (Kippen, Gleiten, Sohldruck, Setzung)
//   sheet    Spundwand: System und Beiwerte    design   Spundwand: Bemessung (M, W, Profil)
//   heave    Hydraulischer Grundbruch          length   Einbindetiefe und Wandlänge
//   slopeGeo     Böschung und Boden            slopeInf    Unendlich lange Böschung
//   slopeWedge   Starrkörper (ebene Gleitfuge)  slopeCircle Gleitkreis nach Bishop
//   slopeFree    Freie Gleitfläche nach Spencer (nur mit dem Umschalter slope.freeSurface)
//   slopeProof   Nachweis (Böschung, js/solution-slope.js)
//   footGeo      Fundament und Boden (Lasten, Bemessungswerte)      footPressure Sohldruck (Kern, reduzierte Fläche)
//   footN        Tragfähigkeitsbeiwerte N_q, N_c, N_γ                footFactors  Korrekturfaktoren s, d, i, g, b
//   footSigma    Bruchspannung σ_f (σ′_t, γ₂, drei Glieder)          footProof    Tragfähigkeit (R_N,d, Höchstlast, Nachweis)
//   footSettle   Setzung (J_s am Punkt K; Fundament, js/solution-footing.js)

import { L } from './i18n.js';
import { escapeHtml } from '../shared/format.js';

const TITLES = {
  earth: ['Erddruck', 'Earth pressure'],
  passive: ['Erdwiderstand', 'Passive resistance'],
  water: ['Wasserdruck', 'Water pressure'],
  check: ['Nachweis Erdwiderstand', 'Passive resistance check'],
  polygon: ['Resultierende und Zerlegung', 'Resultants and components'],
  wall: ['Mauer und Abmessungen', 'Wall and dimensions'],
  loads: ['Gewichte und Lasten', 'Weights and loads'],
  moments: ['Momente', 'Moments'],
  proofs: ['Nachweise', 'Checks'],
  sheet: ['System und Beiwerte', 'System and coefficients'],
  sheetBeam: ['System, Last und Bauzustände', 'System, load and construction stages'],
  design: ['Bemessung', 'Design'],
  heave: ['Hydraulischer Grundbruch', 'Hydraulic heave'],
  length: ['Einbindetiefe und Wandlänge', 'Embedment and wall length'],
  slopeGeo: ['Böschung und Boden', 'Slope and soil'],
  slopeInf: ['Unendlich lange Böschung', 'Infinite slope'],
  slopeWedge: ['Ebene Gleitfuge', 'Planar slip surface'],
  slopeCircle: ['Gleitkreis nach Bishop', 'Slip circle (Bishop)'],
  slopeFree: ['Freie Gleitfläche nach Spencer', 'Free slip surface (Spencer)'],
  slopeProof: ['Nachweis', 'Check'],
  footGeo: ['Fundament und Boden', 'Footing and soil'],
  footPressure: ['Sohldruck', 'Base pressure'],
  footN: ['Tragfähigkeitsbeiwerte', 'Bearing capacity factors'],
  footFactors: ['Korrekturfaktoren', 'Correction factors'],
  footSigma: ['Bruchspannung', 'Ultimate bearing pressure'],
  footProof: ['Tragfähigkeit', 'Bearing capacity'],
  footSettle: ['Setzung', 'Settlement'],
};

export const PART_KEYS = Object.keys(TITLES);

// Titel eines Abschnitts in der aktuellen Sprache; unbekannter Schlüssel: title (falls gegeben) oder der Schlüssel
export function partTitle(key, title) {
  const t = TITLES[key];
  return t ? L(t[0], t[1]) : String(title || key);
}

// HTML des Abschnittstitels. title überschreibt den Standardtitel (z. B. „Erddruck, Schicht 1–3“).
export function partHead(key, title) {
  const k = escapeHtml(String(key));
  return `<h3 class="sol-part gb-part" id="sol-part-${k}" data-part="${k}">${escapeHtml(title ? String(title) : partTitle(key))}</h3>`;
}
