// Schaler – Auftrieb von Leerrohren, Aussparungen und Einbauteilen in Frischbeton oder Wasser (ohne DOM).
//
// Auftrieb = Wichte des Mediums × verdrängtes Volumen (Archimedes). Dagegen wirkt das Eigengewicht des Teils.
// Resultierende nach oben: F_res = γ_A · F_A − γ_G · G (γ_A, γ_G: Lastfaktoren, frei wählbar, Vorgabe 1.0).
// F_res > 0: Das Teil schwimmt auf und muss gehalten werden.
//
// Teile: { kind: 'pipe' | 'rect' | 'volume', name, n (Anzahl), l (Länge in m), D (Rohr aussen, m), b, h (m),
//          V (m³ je Stück), g (Eigengewicht: kg/m bzw. kN/m; bei 'volume' kg bzw. kN je Stück), gUnit: 'kg' | 'kN' }

export const G_ACC = 9.81; // m/s², kg → N

export function itemVolume(item) {
  if (item.kind === 'pipe') return { A: (Math.PI * item.D * item.D) / 4, V: ((Math.PI * item.D * item.D) / 4) * item.l * item.n };
  if (item.kind === 'rect') return { A: item.b * item.h, V: item.b * item.h * item.l * item.n };
  return { A: NaN, V: item.V * item.n };
}

// Eigengewicht in kN (je m bzw. je Stück) aus der Eingabe
export const weightKn = (item) => (item.gUnit === 'kg' ? (item.g * G_ACC) / 1000 : item.g);

export function itemWeight(item) {
  const g = weightKn(item);
  return item.kind === 'volume' ? g * item.n : g * item.l * item.n;
}

// buoy: { gamma, gammaA, gammaG, items, holder: { on, F } }
export function computeBuoyancy(buoy) {
  const rows = buoy.items.map((item) => {
    const { A, V } = itemVolume(item);
    const FA = buoy.gamma * V;
    const G = itemWeight(item);
    return { item, A, V, FA, g: weightKn(item), G, res: buoy.gammaA * FA - buoy.gammaG * G };
  });
  const FA = rows.reduce((s, r) => s + r.FA, 0);
  const G = rows.reduce((s, r) => s + r.G, 0);
  const V = rows.reduce((s, r) => s + r.V, 0);
  const FAd = buoy.gammaA * FA;
  const Gd = buoy.gammaG * G;
  const res = FAd - Gd;
  const out = { rows, V, FA, G, FAd, Gd, res, floats: res > 1e-9 };
  // Halterungen: Anzahl aus der Tragkraft je Halterung; bei gleich langen Teilen auch der Abstand
  if (buoy.holder && buoy.holder.on && buoy.holder.F > 0 && out.floats) {
    const lengths = rows.filter((r) => r.item.kind !== 'volume').map((r) => r.item.l);
    const same = lengths.length === rows.length && lengths.every((l) => Math.abs(l - lengths[0]) < 1e-9);
    // mindestens eine: Das Teil schwimmt auf (sonst gab F_res / F_zul < 10⁻⁹ null Halterungen, Prüfrunde 12.12.)
    const count = Math.max(1, Math.ceil(res / buoy.holder.F - 1e-9));
    out.holder = { F: buoy.holder.F, count, l: same ? lengths[0] : null, perM: same ? res / lengths[0] : null };
    if (same) out.holder.e = buoy.holder.F / out.holder.perM;
  }
  return out;
}
