// Schaler – Frischbetondruck und hydrostatischer Druck (Rechenkern ohne DOM).
//
// Verfahren (umschaltbar):
//   din        DIN 18218:2010 – σ_hk,max = (A_n·v + B_n)·K1 ≥ 25 kN/m² (F1–F4), 25 + C_n·v·K1 ≥ 30 kN/m² (F5, F6, SVB);
//              Faktor K1 für das Erstarrungsende t_E, Faktor λ = γ_c/25 für andere Wichten, Temperatur-Zuschlag oder
//              -Abschlag; höchstens hydrostatisch γ_c·H. Quelle: frei zugängliche Leseprobe „Schalungsplanung – Ein
//              Lehr- und Übungsbuch“, Kap. 2.4 (schalungsplanung.de), Tabellen 2.3–2.5. F5, F6, SVB nicht nach der Leseprobe
//              (sie nennt C·v·K1 mit 44 / 62.5 / 52.5), sondern nach Schmitt 2017, Tab. 2-3 (Dissertation TU Kaiserslautern),
//              bestätigt durch Gamil et al. 2021, Gl. (6) und Bild 3: SVB (1 + 0.26·v·t_E)·γ_c = 25 + 32.5·v·K1.
//   es         Ertingshausen/Specht – P = (7.5·v + 21)·K mit K nach Konsistenz und Betontemperatur (Tabelle vom Nutzer
//              für die App freigegeben); höchstens hydrostatisch.
//   hydro      voll hydrostatisch (Frischbeton): σ = γ_c·H.
//   liquid     Flüssigkeit (Wasser, Suspension …): σ = γ·h bis zum Spiegel.
//
// Lage: y in m ab Unterkante Schalung nach oben. Das Druckbild ist ein Polygonzug [{ y, p }] von y = 0 bis zur
// Oberkante der Schalung (p in kN/m²), linear zwischen den Punkten.

export const GAMMA_C = 25;

// DIN 18218:2010 Tabelle 1 (Leseprobe Tab. 2.3) und Tabelle 2 (Tab. 2.4): K1 bei t_E = 5, 10, 20 h und Steigung der
// allgemeinen Formel K1 = 1 + k·(t_E − 5) bzw. t_E/5
export const DIN_CLASSES = {
  F1: { A: 5, B: 21, min: 25, k: 0.03, table: [1.0, 1.15, 1.45] },
  F2: { A: 10, B: 19, min: 25, k: 0.053, table: [1.0, 1.25, 1.8] },
  F3: { A: 14, B: 18, min: 25, k: 0.077, table: [1.0, 1.4, 2.15] },
  F4: { A: 17, B: 17, min: 25, k: 0.14, table: [1.0, 1.7, 3.1] },
  F5: { B: 25, C: 30, min: 30, table: [1.0, 2.0, 4.0] },
  F6: { B: 25, C: 38, min: 30, table: [1.0, 2.0, 4.0] },
  SVB: { B: 25, C: 33, min: 30, table: [1.0, 2.0, 4.0] },
};
export const DIN_CLASS_IDS = Object.keys(DIN_CLASSES);
export const DIN_TABLE_TE = [5, 10, 20];
export const DIN_V_MAX = 7; // m/h, Annahme der Tabelle für F1–F4
export const DIN_H_MAX = 10; // m, Fussnote a) für F1–F4

// Verfahren, bei denen der Druck von der Steiggeschwindigkeit v abhängt (DIN 18218, Ertingshausen/Specht) – nur dort
// gibt es die Eingabe zur Steiggeschwindigkeit, h_s und den Rat „langsamer betonieren“
export const rateMethod = (method) => method === 'din' || method === 'es';

export const isFlowing = (cls) => !('A' in (DIN_CLASSES[cls] || {}));

// Faktor K1: Tabellenwert bei t_E = 5, 10 oder 20 h, sonst die allgemeine Formel (gilt für 5 h ≤ t_E ≤ 20 h).
// Unter 5 h: Wert für 5 h (K1 = 1.0, sichere Seite); über 20 h: Formel, mit Warnung.
// Liefert { value, how: 'table' | 'formula' | 'below' | 'above', tE }
export function dinK1(cls, tE) {
  const c = DIN_CLASSES[cls];
  if (!c) return { value: NaN, how: 'invalid', tE };
  const i = DIN_TABLE_TE.findIndex((t) => Math.abs(t - tE) < 1e-9);
  if (i >= 0) return { value: c.table[i], how: 'table', tE };
  if (tE < 5) return { value: 1.0, how: 'below', tE };
  const value = isFlowing(cls) ? tE / 5 : 1 + c.k * (tE - 5);
  return { value, how: tE > 20 ? 'above' : 'formula', tE };
}

// Temperatur (DIN 18218 Abschnitt 5.3.2 laut Leseprobe): Abweichung der Einbautemperatur von der Referenztemperatur
// um mehr als 1 K → je 1 K wärmer −3 % (höchstens −30 %), je 1 K kälter +3 % (F1–F4) bzw. +5 % (F5, F6, SVB).
// Liefert { factor, dT, rate, capped }
export function dinTemperatureFactor(cls, tPlace, tRef) {
  if (!Number.isFinite(tPlace) || !Number.isFinite(tRef)) return { factor: 1, dT: 0, rate: 0, capped: false, off: true };
  const dT = tPlace - tRef;
  if (Math.abs(dT) <= 1 + 1e-9) return { factor: 1, dT, rate: 0, capped: false, small: true };
  if (dT > 0) {
    const raw = 1 - 0.03 * dT;
    return { factor: Math.max(0.7, raw), dT, rate: -0.03, capped: raw < 0.7 };
  }
  const rate = isFlowing(cls) ? 0.05 : 0.03;
  return { factor: 1 + rate * -dT, dT, rate, capped: false };
}

// Ertingshausen/Specht: Beiwert K nach Konsistenz und Betontemperatur (°C). Spalten 5 … 30 °C.
export const ES_TEMPS = [5, 10, 15, 20, 25, 30];
export const ES_CONSISTENCY = {
  fluid: [2.75, 2.1, 1.6, 1.15, 0.9, 0.65], // flüssig
  softPlastic: [2.35, 1.8, 1.35, 1.0, 0.75, 0.55], // weichplastisch
  plastic: [1.9, 1.45, 1.1, 0.8, 0.6, 0.45], // plastisch
  stiffPlastic: [1.7, 1.3, 1.0, 0.7, 0.55, 0.4], // steifplastisch
  stiff: [1.45, 1.1, 0.8, 0.6, 0.45, 0.35], // steif
};
export const ES_IDS = Object.keys(ES_CONSISTENCY);

// K nach Ertingshausen/Specht: auf den Tabellenspalten genau, dazwischen linear; ausserhalb 5 … 30 °C der Randwert
// (Warnung). Liefert { value, how: 'table' | 'interp' | 'below' | 'above', t0, t1, k0, k1 }
export function esK(consistency, temp) {
  const row = ES_CONSISTENCY[consistency];
  if (!row || !Number.isFinite(temp)) return { value: NaN, how: 'invalid' };
  if (temp <= ES_TEMPS[0] + 1e-9) return { value: row[0], how: temp < ES_TEMPS[0] - 1e-9 ? 'below' : 'table', t0: 5, k0: row[0] };
  const last = ES_TEMPS.length - 1;
  if (temp >= ES_TEMPS[last] - 1e-9) return { value: row[last], how: temp > ES_TEMPS[last] + 1e-9 ? 'above' : 'table', t0: 30, k0: row[last] };
  for (let i = 0; i < last; i++) {
    const t0 = ES_TEMPS[i];
    const t1 = ES_TEMPS[i + 1];
    if (Math.abs(temp - t0) < 1e-9) return { value: row[i], how: 'table', t0, k0: row[i] };
    if (temp > t0 && temp < t1) {
      const k0 = row[i];
      const k1 = row[i + 1];
      return { value: k0 + ((k1 - k0) * (temp - t0)) / (t1 - t0), how: 'interp', t0, t1, k0, k1 };
    }
  }
  return { value: NaN, how: 'invalid' };
}

// Steiggeschwindigkeit. rate: { mode: 'direct' | 'output' | 'bucket', v, Q, bucketVolume, bucketMinutes }
// plan: Grundriss { A } in m² (Länge × Dicke bzw. a × b), H: Betonierhöhe in m.
// Liefert { v, Q, A, V, T, mode } (V = Betonmenge, T = Betonierdauer in h)
export function riseRate(rate, A, H) {
  const mode = rate.mode || 'direct';
  if (mode === 'direct') return { mode, v: rate.v };
  const Q = mode === 'bucket' ? (rate.bucketVolume * 60) / rate.bucketMinutes : rate.Q;
  const V = A * H;
  const T = V / Q;
  return { mode, Q, A, V, T, v: H / T };
}

// Maximaler Druck nach dem gewählten Verfahren.
// input: { method, H, gamma, v, din: { cls, tE, tPlace, tRef, useTemp }, es: { consistency, temp }, liquid: { level } }
// Liefert { method, sigma, hs, capped, hydro, ...Teilwerte }
export function maxPressure(input) {
  const { method, H } = input;
  const gamma = input.gamma;
  const hydro = gamma * H;
  if (method === 'hydro') return { method, sigma: hydro, hs: H, hydro, capped: false, gamma };
  if (method === 'liquid') {
    const level = input.liquid.level;
    return { method, sigma: gamma * level, hs: level, hydro: gamma * level, level, capped: false, gamma };
  }
  const v = input.v;
  if (method === 'es') {
    const k = esK(input.es.consistency, input.es.temp);
    const base = 7.5 * v + 21;
    const raw = base * k.value;
    const capped = raw > hydro;
    const sigma = capped ? hydro : raw;
    return { method, v, base, k, raw, sigma, hs: sigma / gamma, hydro, capped, gamma };
  }
  // DIN 18218
  const cls = input.din.cls;
  const c = DIN_CLASSES[cls];
  const k1 = dinK1(cls, input.din.tE);
  // F1–F4: (A·v + B)·K1; F5, F6, SVB: 25 + C·v·K1 (K1 nur am Glied mit v)
  const base = isFlowing(cls) ? c.C * v : c.A * v + c.B;
  const withK = isFlowing(cls) ? c.B + base * k1.value : base * k1.value;
  const atMin = withK < c.min;
  const sigma0 = atMin ? c.min : withK;
  const lambda = gamma / GAMMA_C;
  const temp = input.din.useTemp ? dinTemperatureFactor(cls, input.din.tPlace, input.din.tRef) : { factor: 1, off: true };
  // Rechenrunde 24.12. (2), Punkt 5: Mindestwert auch nach dem Temperatur-Abschlag (Annahme, sichere Seite). Vorher
  // senkte der Abschlag (3 %/K, höchstens 30 %) σ unter den Mindestwert der Grundformel (F1, v = 0.2 m/h, +10 K: 17.5
  // statt 25 kN/m²; SVB: 21 statt 30). Die Norm nennt „≥ 25“ bzw. „≥ 30“ an der Grundformel; ob das nach dem Abschlag
  // gilt, belegt keine freie Quelle eindeutig (Leseprobe „Schalungsplanung“, Kap. 2.4, schweigt zur Reihenfolge).
  // Indiz: Der PERI-Schalungslastenrechner (apps.peri.com/SLR) nennt nach dem Abschlag die Untergrenze 25.0 kN/m².
  // Der Mindestwert geht wie bisher mit λ = γ_c/25.
  const scaled = sigma0 * lambda * temp.factor;
  const floor = c.min * lambda;
  const tempMin = temp.factor < 1 && scaled < floor - 1e-9;
  const raw = tempMin ? floor : scaled;
  // F1–F4 über 7 m/h: ausserhalb der Gleichungen (Annahme der Tabelle, Leseprobe Kap. 2.4, S. 36); der grösstmögliche
  // Wert ist der hydrostatische Druck (ebd., S. 37) – bis Prüfrunde 22.12. rechnete die App linear weiter (RA1)
  const vOut = !isFlowing(cls) && v > DIN_V_MAX + 1e-9;
  const capped = !vOut && raw > hydro;
  const sigma = vOut || capped ? hydro : raw;
  const hE = v * input.din.tE;
  return { method, cls, v, k1, base, withK, atMin, min: c.min, sigma0, lambda, temp, raw, sigma, hs: sigma / gamma, hydro, capped, vOut, gamma, hE, ...(tempMin ? { tempMin, scaled } : {}) };
}

// Druckbild als Polygonzug von y = 0 bis y = top (Oberkante der Schalung).
// Frischbeton (din, es, hydro): Betonspiegel bei y = H, hydrostatisch bis h_s darunter, dann konstant σ_max
// (Umhüllende der wandernden Last). Flüssigkeit: Spiegel bei y = level.
export function pressureProfile(result, H, top = H) {
  const pts = [];
  const surface = result.method === 'liquid' ? result.level : H;
  const hs = Math.min(result.hs, surface);
  const yKnee = surface - hs;
  if (yKnee > 1e-9) pts.push({ y: 0, p: result.sigma }, { y: yKnee, p: result.sigma });
  else pts.push({ y: 0, p: result.gamma * surface });
  pts.push({ y: surface, p: 0 });
  if (top > surface + 1e-9) pts.push({ y: top, p: 0 });
  return pts;
}

// Druck an der Stelle y (linear zwischen den Punkten, ausserhalb 0)
export function pressureAt(profile, y) {
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    if (y >= a.y - 1e-12 && y <= b.y + 1e-12) {
      if (b.y - a.y < 1e-12) return Math.max(a.p, b.p);
      return a.p + ((b.p - a.p) * (y - a.y)) / (b.y - a.y);
    }
  }
  return 0;
}

// Resultierende des Druckbilds (kN/m) und ihre Lage y_R; Teilflächen (Rechteck unten, Dreieck oben) für den
// Lösungsweg: [{ kind: 'rect' | 'tri' | 'trap', F, y, y0, y1, p0, p1 }]
export function profileResultants(profile) {
  const parts = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    const L = b.y - a.y;
    if (L < 1e-12 || (a.p === 0 && b.p === 0)) continue;
    const F = ((a.p + b.p) / 2) * L;
    // Schwerpunkt eines Trapezes ab a.y: L·(p0 + 2·p1) / (3·(p0 + p1))
    const y = a.y + (L * (a.p + 2 * b.p)) / (3 * (a.p + b.p));
    const kind = Math.abs(a.p - b.p) < 1e-9 ? 'rect' : a.p === 0 || b.p === 0 ? 'tri' : 'trap';
    parts.push({ kind, F, y, y0: a.y, y1: b.y, p0: a.p, p1: b.p });
  }
  const F = parts.reduce((s, p) => s + p.F, 0);
  const yR = F > 0 ? parts.reduce((s, p) => s + p.F * p.y, 0) / F : 0;
  return { F, yR, parts };
}
