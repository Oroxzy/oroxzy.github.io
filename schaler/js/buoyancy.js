// Schaler – Auftrieb von Leerrohren, Aussparungen und Einbauteilen in Frischbeton oder Wasser (ohne DOM).
//
// Auftrieb = Wichte des Mediums × verdrängtes Volumen (Archimedes). Dagegen wirkt das Eigengewicht des Teils.
// Resultierende nach oben: F_res = γ_A · F_A − γ_G · G (Form wie DIN 1054, UPL). γ_A von 1 bis 2 (ungünstig), γ_G von
// 0 bis 1 (günstig), sonst Eingabefehler (model.js). Vorgabe nach DIN 1054:2010-12, Tab. A 2.1, UPL, Bauzustand: γ_A =
// 1.30 im Frischbeton (im Bauzustand eine veränderliche Einwirkung, EN 1991-1-6 und SCI AD 346), 1.05 im Wasser,
// γ_G = 0.95 (model.js GAMMA_A_OF, GAMMA_G_STB; Opus-Prüfung 26.12., A1).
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
  // Halterungen: Anzahl aus der zulässigen Last je Halterung (Gebrauchslast, nicht Bruchlast); bei gleich langen Teilen
    // auch der Abstand
  if (buoy.holder && buoy.holder.on && buoy.holder.F > 0 && out.floats) {
    const lengths = rows.filter((r) => r.item.kind !== 'volume').map((r) => r.item.l);
    const same = lengths.length === rows.length && lengths.every((l) => Math.abs(l - lengths[0]) < 1e-9);
    // mindestens eine: Das Teil schwimmt auf (sonst gab F_res / F_zul < 10⁻⁹ null Halterungen, Prüfrunde 12.12.)
    const count = Math.max(1, Math.ceil(res / buoy.holder.F - 1e-9));
    out.holder = { F: buoy.holder.F, count, l: same ? lengths[0] : null, perM: same ? res / lengths[0] : null };
    if (same) out.holder.e = buoy.holder.F / out.holder.perM;
    // ungleich lang: kein Abstand, aber eine Obergrenze über das längste Teil (für „Halterung zu schwach“)
    else if (lengths.length === rows.length && lengths.length) out.holder.eMax = (buoy.holder.F * Math.max(...lengths)) / res;
  }
  return out;
}
