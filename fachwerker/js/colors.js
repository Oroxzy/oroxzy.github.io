// Farben von Fachwerker Web – gemeinsam für Skizze, Krafteck/Cremonaplan und Lösungsweg, damit dieselbe Kraft
// überall gleich aussieht. Zug türkis und Druck korallrot wie in der Desktop-App, Nullstab grau, Reaktionen grün, Lasten dunkel (Kurs: orange für
// Lasten und Lagerkräfte im Kräfteplan → COLORS.planLoad). Je Stab eine eigene Farbe wie im Kurs-Cremonaplan.
export const COLORS = {
  // Zug und Druck wie in der Desktop-App BeamBro2D (farben.csv: ZugStab 107/188/200, DruckStab 255/106/97)
  tension: '#6bbcc8',
  compression: '#ff6a61',
  // Schrift in denselben Tönen, auf hellem Grund dunkler gesetzt (lesbar); im dunklen Thema gelten tension/compression
  tensionInk: '#1f7f8c',
  compressionInk: '#d1372d',
  zero: '#8a8f96',
  unsolved: '#334155',
  reaction: '#15803d',
  load: '#111827',
  planLoad: '#ea580c',
  accent: '#2563eb', // Akzent Blau wie die anderen Apps (Vorschau, Masse der Auswahl); Zug ist Türkis
};

// Stabfarben für den Modus „je Stab“ (wie im Kurs: jeder Stab eigene Farbe, gleich in Lage- und Kräfteplan).
// Mitteldunkel und gut unterscheidbar, als kleine Schrift auf Weiss lesbar; bewusst ohne Türkis/Petrol (Zug #6bbcc8,
// Akzent), ohne Koralle/Rot (Druck #ff6a61), ohne Orange (Lasten/Lagerkräfte im Kräfteplan) und ohne Grün (Reaktionen).
// Für das dunkle Thema hellere Töne.
const PALETTE = ['#7c3aed', '#4338ca', '#be185d', '#a16207', '#475569', '#86198f', '#78350f', '#4d7c0f', '#c026d3'];
const PALETTE_DARK = ['#a78bfa', '#818cf8', '#f472b6', '#facc15', '#94a3b8', '#e879f9', '#d6a86b', '#bef264', '#f0abfc'];

const wrap = (list, index) => list[((index % list.length) + list.length) % list.length];
export function barColor(index) {
  return wrap(PALETTE, index);
}
export function barColorDark(index) {
  return wrap(PALETTE_DARK, index);
}
// Im Modus „je Stab“ zeichnen Skizze und Kräfteplan Lasten und Lagerkräfte einheitlich orange (Kurs), sonst wie gewohnt
export const BAR_MODE_LOAD = COLORS.planLoad;

// Farbe einer Stabkraft nach Vorzeichen. Nullstab nur bei echter 0 (RE-1, Entscheid 14.12.2026): Der Rechenkern setzt
// Werte unter 1e−12 · Kraftmassstab genau auf 0; eine Kraft, die nur gerundet 0 ergibt, bleibt Zug bzw. Druck.
// decimals bleibt als Parameter (frühere Regel nach der Anzeige), wirkt aber nicht mehr.
export function signColor(N, decimals = 2) {
  if (!Number.isFinite(N)) return COLORS.unsolved;
  if (N === 0) return COLORS.zero;
  return N > 0 ? COLORS.tension : COLORS.compression;
}

// 'tension' | 'compression' | 'zero' | 'unsolved' nach derselben Regel
export function forceKind(N, decimals = 2) {
  if (!Number.isFinite(N)) return 'unsolved';
  if (N === 0) return 'zero';
  return N > 0 ? 'tension' : 'compression';
}

// Stabfarben im Lösungsweg (Modus „je Stab“): Glieder und Texte tragen data-barc = Farbnummer, die Farben kommen als
// CSS-Regeln dazu (app.js setzt sie einmal in ein <style>) – hell auf dem Bildschirm und im Druck, dunkel im dunklen Thema
export const barColorIndex = (index) => ((index % PALETTE.length) + PALETTE.length) % PALETTE.length;
export function barColorRules() {
  const light = PALETTE.map((c, i) => `[data-barc="${i}"] { color: ${c}; }`);
  const dark = PALETTE_DARK.map((c, i) => `  html[data-theme="dark"] [data-barc="${i}"] { color: ${c}; }`);
  return `${light.join('\n')}\n@media screen {\n${dark.join('\n')}\n}\n`;
}
