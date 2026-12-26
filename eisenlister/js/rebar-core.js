// Rechenkern von Eisenlister Web (ohne DOM, in Node testbar).
//
// Grundlage ist die SSHV/SIA-«Richtlinie Betonstahlverarbeitung», 1. Auflage 2025 (frei erhältlich beim SSHV):
// - Form = Schenkelliste [{ L, A }]: L = Aussenmass des Schenkels in mm, A = Abbiegewinkel nach dem Schenkel in Grad
//   (positiv = im Uhrzeigersinn, wie in BenderPro; beim letzten Schenkel ohne Bedeutung). Haken sind gewöhnliche
//   Schenkel mit 135° bzw. 180°.
// - Abgewickelte Länge der Liste = Summe der Schenkellängen («Verkaufslänge», RL 4.2.1). Die Länge der Stabachse
//   rechnet der Kern nur zur Information.
// - In der Regel eine Biegerolle pro Position (RL 3.1.3); ohne Angabe d3 = 4Ø (Ø ≤ 16) bzw. 7Ø (RL 3.1.2), d1 = 15Ø.
//   d2 gibt es in der Richtlinie nicht mehr; als Sonderwahl wie im Biegerei-Merkblatt 2023 (6/8/10Ø).
//   Sonderfälle (Bearbeitungsgrad S): eigener Rollendurchmesser in mm statt d1/d2/d3 (Zahl statt Text) und eine
//   abweichende Rolle für einzelne Biegungen – am Schenkel vor der Biegung als R (wie A: «nach dem Schenkel»).
// - Metergewichte wie im Muster der Richtlinie (Anhang A): Nennwerte mit drei geltenden Ziffern.
import { tr } from '../shared/i18n.js';

export const DIAMETERS = [6, 8, 10, 12, 14, 16, 18, 20, 22, 26, 30, 34, 40];
export const ROLLEN = ['d3', 'd1', 'd2'];
export const SORTEN = ['B500B', 'B500C', 'B500A', 'B700B'];
export const RHO = 7850; // kg/m³

// Metergewichte [kg/m] wie in RL 2025 Anhang A. Sie entsprechen ρ·π/4·Ø² mit drei geltenden Ziffern (Ausnahme
// Ø 40: 9.87 statt 9.86). Die Biegereien verrechnen mit diesen Werten, darum rechnet die App auch damit.
const NENN_KG_M = { 6: 0.222, 8: 0.395, 10: 0.617, 12: 0.888, 14: 1.21, 16: 1.58, 18: 2.0, 20: 2.47, 22: 2.98, 26: 4.17, 30: 5.55, 34: 7.13, 40: 9.87 };

// kaufmännisch runden, ohne Fehler der Binärdarstellung (3.5 m × 1.21 kg/m = 4.235 → 4.24, nicht 4.23)
const round = (value, decimals) => {
  const f = 10 ** decimals;
  return (Math.sign(value) * Math.round(Math.abs(value) * f * (1 + 1e-12))) / f;
};
const sig3 = (value) => {
  if (!(value > 0)) return 0;
  const digits = 2 - Math.floor(Math.log10(value));
  return round(value, Math.max(0, digits));
};

// Metergewicht [kg/m]
export function kgPerM(ds) {
  if (!(ds > 0)) return 0;
  if (NENN_KG_M[ds] !== undefined) return NENN_KG_M[ds];
  return sig3(RHO * Math.PI / 4 * ds * ds / 1e6);
}

// exakt aus der Dichte (nur zur Kontrolle)
export function kgPerMExact(ds) {
  return ds > 0 ? RHO * Math.PI / 4 * ds * ds / 1e6 : 0;
}

// Biegerolle: 'd3' | 'd1' | 'd2' oder eigener Rollendurchmesser in mm (Zahl). Ungültiges ergibt fallback.
export const ROLL_MM = { min: 10, max: 4000 };
export function sanitizeRoll(value, fallback = 'd3') {
  if (ROLLEN.includes(value)) return value;
  if (typeof value === 'number' || (typeof value === 'string' && /^\s*\d+([.,]\d+)?\s*$/.test(value))) {
    const n = Math.round(Number(String(value).replace(',', '.')));
    if (n >= ROLL_MM.min && n <= ROLL_MM.max) return n;
  }
  return fallback;
}
export const isCustomRoll = (rolle) => typeof rolle === 'number';
// Kurzbezeichnung für Editor, Liste, Bemerkung im Druck, CSV und Excel: d3, d1, d2 bzw. «Ø 120 mm»
export const rollLabel = (rolle) => (isCustomRoll(rolle) ? `Ø ${rolle} mm` : String(rolle || 'd3'));
// Beschriftung in der Biegeform (RL 4.3.3): d1, d3 bzw. bei speziellen Abbiegeradien der Biegerollenradius in cm
// («r = 6» für eine Rolle von 120 mm), wie im Beispiel der Richtlinie (Anhang A: «r = 30»)
export const rollFormLabel = (rolle) => (isCustomRoll(rolle) ? `r = ${Math.round(rolle * 5) / 100}` : String(rolle || 'd3'));

// Biegerollendurchmesser (Innenmass) [mm]
export function rollDiameter(ds, rolle = 'd3') {
  if (isCustomRoll(rolle)) return rolle;
  if (!(ds > 0)) return 0;
  switch (rolle) {
    case 'd1': return 15 * ds;
    case 'd2': return (ds <= 20 ? 6 : ds <= 30 ? 8 : 10) * ds;
    default: return (ds <= 16 ? 4 : 7) * ds; // d3
  }
}

// gültige Schenkel (L > 0); fehlende Winkel = 0; R (Rolle der Biegung nach dem Schenkel) nur, wo gesetzt
export function cleanLegs(schenkel) {
  if (!Array.isArray(schenkel)) return [];
  return schenkel
    .map((s) => {
      const leg = { L: Number(s && s.L) || 0, A: Number(s && s.A) || 0 };
      if (s && s.R !== undefined && s.R !== null) leg.R = s.R;
      return leg;
    })
    .filter((s) => s.L > 0);
}

// Rolle der Biegung nach Schenkel i: eigene Rolle der Biegung oder die der Position
// eigener Rollendurchmesser, der genau d3 entspricht (4Ø bis Ø 16, 7Ø darüber, RL 3.1.2), gilt als d3: RL 7.3 nennt für
// BG S «Biegerollendurchmesser, die nicht d3 entsprechen» – nicht BG S, kein Radius an der Form (Gesamtprüfung 26.12.2026, V2)
export const rollNorm = (rolle, ds) => (isCustomRoll(rolle) && ds > 0 && rolle === rollDiameter(ds, 'd3') ? 'd3' : rolle);
export const legRoll = (leg, rolle = 'd3') => (leg && leg.R !== undefined && leg.R !== null ? leg.R : rolle);
// Rollen aller Biegungen (ohne Winkel unter 0.5° und ohne den letzten Schenkel), in der Reihenfolge der Schenkel
export function bendRolls(schenkel, rolle = 'd3') {
  return cleanLegs(schenkel).slice(0, -1).filter((s) => Math.abs(s.A) >= 0.5).map((s) => legRoll(s, rolle));
}

// Summe der Schenkellängen [mm] = abgewickelte Länge der Liste («Verkaufslänge»), auf ganze cm gerundet
export function sumLegsMm(schenkel) {
  const sum = cleanLegs(schenkel).reduce((acc, s) => acc + s.L, 0);
  return Math.round(sum / 10) * 10;
}

// Anschnitt eines Schenkels an einer Biegung [mm]: Abstand vom Beginn des Bogens bis zum Aussenmass.
// Bis 90° der Schnittpunkt der Aussentangenten, darüber (spitze Winkel, Haken) die äussere Kante des Bogens.
function setback(A, rOut) {
  const a = Math.abs(A);
  if (a < 1e-6) return 0;
  return a <= 90 ? rOut * Math.tan((a * Math.PI) / 360) : rOut;
}

// Länge der Stabachse [mm] (nur Information): Geraden ohne Anschnitte plus Bögen auf dem Achsradius
export function axisLengthMm(schenkel, ds, rolle = 'd3') {
  const legs = cleanLegs(schenkel);
  if (!legs.length || !(ds > 0)) return 0;
  // Radien je Biegung (eigene Rolle der Biegung oder die der Position)
  const rIn = legs.map((s) => rollDiameter(ds, legRoll(s, rolle)) / 2);
  let total = 0;
  for (let i = 0; i < legs.length; i++) {
    const before = i > 0 ? setback(legs[i - 1].A, rIn[i - 1] + ds) : 0;
    const after = i < legs.length - 1 ? setback(legs[i].A, rIn[i] + ds) : 0;
    total += Math.max(0, legs[i].L - before - after);
    if (i < legs.length - 1) total += (Math.abs(legs[i].A) * Math.PI / 180) * (rIn[i] + ds / 2);
  }
  return total;
}

// Biegerollen einer Position als kurzer Text für Liste, Druck, CSV und Excel: '' (nur d3 oder keine Biegung),
// 'd1', 'Ø 120 mm' bzw. bei verschiedenen Rollen 'd3; Biegung 2 d1; Biegung 4 Ø 120 mm' (Biegungen gezählt in der
// Reihenfolge der Schenkel, wie im Editor)
export function rollText(position) {
  const ds = position && position.ds;
  const rolle = rollNorm((position && position.rolle) || 'd3', ds);
  const legs = cleanLegs(position && position.form ? position.form.schenkel : []);
  const rolls = legs.slice(0, -1).filter((s) => Math.abs(s.A) >= 0.5).map((s) => rollNorm(legRoll(s, rolle), ds));
  if (!rolls.length) return '';
  if (new Set(rolls.map(String)).size === 1) return rolls[0] === 'd3' ? '' : rollLabel(rolls[0]);
  const parts = [rollLabel(rolle)];
  rolls.forEach((r, k) => { if (String(r) !== String(rolle)) parts.push(`Biegung ${k + 1} ${rollLabel(r)}`); });
  return parts.join('; ');
}

// Anschnitt (Aussenmass bis Beginn des Bogens) an der Biegung nach Schenkel i [mm] – für BVBS-Bögen
export function bendSetbackMm(A, ds, rolle) {
  return setback(A, rollDiameter(ds, rolle) / 2 + ds);
}

// Biegungen (ohne den bedeutungslosen Winkel am letzten Schenkel)
export function bends(schenkel) {
  const legs = cleanLegs(schenkel);
  return legs.slice(0, -1).map((s) => s.A).filter((a) => Math.abs(a) >= 0.5);
}

// Fix-/Lagerlänge = gerader Stab ohne Biegung, sonst bearbeitet
export const isFix = (schenkel) => cleanLegs(schenkel).length > 0 && bends(schenkel).length === 0;

// Polylinie der Aussenmasse (mm, y nach oben) – für Hüllrechteck und einfache Skizzen
export function outlinePoints(schenkel) {
  const legs = cleanLegs(schenkel);
  const points = [{ x: 0, y: 0 }];
  let heading = 0; // Grad, 0 = nach rechts
  let x = 0;
  let y = 0;
  legs.forEach((s, i) => {
    x += s.L * Math.cos((heading * Math.PI) / 180);
    y += s.L * Math.sin((heading * Math.PI) / 180);
    points.push({ x, y });
    if (i < legs.length - 1) heading -= s.A; // positiv = im Uhrzeigersinn
  });
  return points;
}

// Hüllrechteck [mm] in der günstigsten Lage (Breite ≥ Höhe), gedreht in 1°-Schritten
export function envelopeMm(schenkel) {
  const pts = outlinePoints(schenkel);
  if (pts.length < 2) return { long: 0, short: 0 };
  let best = null;
  for (let deg = 0; deg < 180; deg++) {
    const c = Math.cos((deg * Math.PI) / 180);
    const s = Math.sin((deg * Math.PI) / 180);
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const p of pts) {
      const rx = p.x * c - p.y * s;
      const ry = p.x * s + p.y * c;
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
      minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
    }
    const w = maxX - minX;
    const h = maxY - minY;
    const cand = { long: Math.max(w, h), short: Math.min(w, h) };
    if (!best || cand.short < best.short - 1e-9 || (Math.abs(cand.short - best.short) < 1e-9 && cand.long < best.long)) best = cand;
  }
  return best;
}

// Passt die Form in irgendeiner Lage in ein Rechteck short × long [mm] (RL 3.3: 2.4 × 12 m)? Gedreht zuerst in 0.5°-Schritten,
// danach um jede Mulde des Überstands fein gesucht: Schräg gelegte Formen passen oft nur in einem Fenster von Zehntelgrad
// (Gesamtprüfung 26.12.2026: 995/255 cm mit 30° passt bei 84.7–85.0°, die 0.5°-Schritte trafen es nicht → falsche Warnung).
// Nicht die schmalste Lage allein: ein Winkel 11.95 × 1.50 m passt achsparallel, schräg gelegt wäre er länger als 12 m.
export function fitsRectMm(schenkel, short = 2400, long = 12000) {
  const pts = outlinePoints(schenkel);
  if (pts.length < 2) return true;
  // Überstand in der Lage t (Bogenmass): ≤ 0 heisst, die Form passt (in einer der beiden Richtungen des Rechtecks)
  const over = (t) => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const p of pts) {
      const rx = p.x * c - p.y * s;
      const ry = p.x * s + p.y * c;
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
      minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
    }
    const w = maxX - minX;
    const h = maxY - minY;
    return Math.min(Math.max(w - short, h - long), Math.max(h - short, w - long));
  };
  const N = 360;
  const step = Math.PI / N;
  const g = [];
  for (let i = 0; i < N; i++) {
    g.push(over(i * step));
    if (g[i] <= 1e-6) return true;
  }
  // je Mulde (Wert nicht grösser als die Nachbarn) im Intervall der beiden Nachbarn fein suchen (Goldener Schnitt)
  const phi = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < N; i++) {
    const prev = g[(i + N - 1) % N];
    const next = g[(i + 1) % N];
    if (g[i] > prev || g[i] > next) continue;
    let a = (i - 1) * step;
    let b = (i + 1) * step;
    let x1 = b - phi * (b - a);
    let x2 = a + phi * (b - a);
    let f1 = over(x1);
    let f2 = over(x2);
    for (let k = 0; k < 60 && b - a > 1e-9; k++) {
      if (Math.min(f1, f2) <= 1e-6) return true;
      if (f1 < f2) { b = x2; x2 = x1; f2 = f1; x1 = b - phi * (b - a); f1 = over(x1); } else { a = x1; x1 = x2; f1 = f2; x2 = a + phi * (b - a); f2 = over(x2); }
    }
    if (Math.min(f1, f2) <= 1e-6) return true;
  }
  return false;
}

// Kennzahlen einer Position
export function positionFigures(position) {
  const ds = Number(position && position.ds) || 0;
  const stk = Math.max(0, Math.round(Number(position && position.stk) || 0));
  const rolle = (position && position.rolle) || 'd3';
  const schenkel = position && position.form ? position.form.schenkel : [];
  const lengthMm = sumLegsMm(schenkel);
  const lengthM = lengthMm / 1000;
  const totalM = round(lengthM * stk, 2);
  const kgm = kgPerM(ds);
  const kgPiece = lengthM * kgm;
  const kgTotal = round(totalM * kgm, 2);
  const bendList = bends(schenkel);
  const rollen = bendRolls(schenkel, rolle);
  return {
    ds, stk, rolle, lengthMm, lengthM, totalM, kgm, kgPiece, kgTotal,
    rollen, // Rolle jeder Biegung
    mixedRolls: new Set(rollen.map(String)).size > 1,
    axisMm: axisLengthMm(schenkel, ds, rolle),
    fix: isFix(schenkel),
    bends: bendList.length,
    // geschlossen = die Richtung dreht einmal ganz herum (Vorzeichen zählt: ein Stützbügel mit −90/+90/+90/−90 ist offen),
    // und zwar ein Bügel: mindestens 4 Biegungen (ein Stab mit zwei 180°-Haken dreht auch 360°, ist aber kein Bügel)
    closed: bendList.length >= 4 && Math.abs(bendList.reduce((acc, a) => acc + a, 0)) >= 359,
  };
}

// ---------- Prüfungen nach RL 2025 (nur Hinweise, nichts wird blockiert) ----------
// level: 'error' (so nicht sinnvoll), 'warn' (gegen die Richtlinie), 'hint' (gut zu wissen, z. B. Verrechnung)

// Mindestschenkel [mm] nach RL 2025 Tabelle 1 (d3) und Tabelle 2 (d1). Bei d1 prüft die App den Mittelschenkel
// zwischen zwei Biegungen (A_min 26Ø) und Anfangs-/Endschenkel (B_min 18Ø); ein Mittelschenkel zwischen einer d1- und
// einer d3-Biegung bekommt als Hinweis C_min 18Ø bzw. D_min 8Ø (Figur 2) für das gerade Stück zwischen den Bögen
// (legMinDetail; die RL regelt d1/d3 nicht ausdrücklich).
// Eigener Rollendurchmesser: Tabelle d1, wenn er näher bei d1 als bei d3 liegt, sonst d3 (Näherung, Sonderfall);
// die grössere Rolle verlängert den Mindestschenkel um den grösseren Anschnitt (legMinDetail)
export function rollTable(ds, rolle = 'd3') {
  if (rolle === 'd1' || rolle === 'd3') return rolle;
  if (isCustomRoll(rolle) && ds > 0) return rolle >= (rollDiameter(ds, 'd3') + rollDiameter(ds, 'd1')) / 2 ? 'd1' : 'd3';
  return null; // d2: nicht in der Richtlinie
}

export function minLegs(ds, rolle = 'd3') {
  if (!(ds > 0)) return null;
  const table = rollTable(ds, rolle);
  if (table === 'd1') return { end: 18 * ds, middle: 26 * ds };
  if (table === 'd3') return ds <= 16 ? { end: 8 * ds, middle: 10 * ds } : { end: 12 * ds, middle: 14 * ds };
  return null;
}

// Mindestschenkel für Schenkel i [mm] mit der massgebenden Rolle: Liegen an seinen beiden Enden Biegungen mit
// verschiedenen Rollen, gilt die strengere. Eine grössere Rolle als die der Tabelle (eigener Ø, d2) verlängert ihn um
// den halben Unterschied je Biegung (der Bogen beginnt so viel früher). Mittelschenkel zwischen einer d1- und einer
// d3-Biegung: { mixed, need = C_min 18Ø + Bögen, low = D_min 8Ø + Bögen } – C und D sind in Figur 2 das gerade Stück
// zwischen den Bögen (wie bei der Kröpfung); die RL regelt d1/d3 nicht ausdrücklich. Mittelschenkel zwischen
// zwei gegensinnigen d1-Biegungen (Kröpfung): { kroepf, straight = 18Ø, need = 18Ø + Bögen }, wo das strenger ist als
// A_min. null, wo keiner gilt (gerader Stab, ungültiger Schenkel, Schenkel in einer Flucht mit dem nächsten).
export function legMinDetail(legs, i, ds, rolle = 'd3') {
  if (legs.length < 2 || !(i >= 0 && i < legs.length) || !(ds > 0)) return null;
  const end = i === 0 || i === legs.length - 1;
  const sides = [];
  for (const b of [i - 1, i]) {
    if (b < 0 || b >= legs.length - 1) continue;
    if (Math.abs(Number(legs[b].A) || 0) < 0.5) return null; // keine Biegung: «zusammenfassen» meldet checkPosition
    const r = legRoll(legs[b], rolle);
    const table = rollTable(ds, r) || 'd3'; // d2 (nicht mehr in der RL): mindestens wie d3, plus grössere Rolle
    const min = minLegs(ds, table);
    sides.push({ r, table, need: end ? min.end : min.middle, extra: Math.max(0, (rollDiameter(ds, r) - rollDiameter(ds, table)) / 2) });
  }
  if (!sides.length) return null;
  const extra = sides.reduce((a, s) => a + s.extra, 0);
  if (!end && sides.length === 2 && sides[0].table !== sides[1].table) {
    // Bögen mit den tatsächlichen Rollen (bendSpaceMm): eine grössere eigene Rolle steckt schon darin, extra nicht dazu
    const space = bendSpaceMm(legs, i, ds, rolle);
    return { need: 18 * ds + space, low: 8 * ds + space, straight: 18 * ds, straightLow: 8 * ds, space, roll: 'd1', table: 'd1', end, mixed: true, extra: 0 };
  }
  const top = sides.reduce((a, s) => (s.need > a.need ? s : a));
  const out = { need: top.need + extra, roll: top.r, table: top.table, end, extra };
  // Kröpfung, Schräge: zwei gegensinnige d1-Biegungen – dazu das gerade Stück zwischen den Bögen mindestens C_min 18Ø
  // (Tabelle 2, Figur 2: C ist von Bogenende bis Bogenbeginn bemasst). Gleichsinnige Biegungen: A_min wie bisher.
  if (!end && sides.length === 2 && sides[0].table === 'd1' && sides[1].table === 'd1'
    && Math.sign(Number(legs[i - 1].A)) !== Math.sign(Number(legs[i].A))) {
    const straight = 18 * ds;
    const need = straight + bendSpaceMm(legs, i, ds, rolle);
    if (need > out.need) return { ...out, need, straight, kroepf: true };
  }
  return out;
}

// Platz, den die Bögen der beiden Biegungen an einem Mittelschenkel brauchen [mm] (Summe der Anschnitte, je mit
// der Rolle der Biegung); null, wenn der Schenkel nicht zwischen zwei Biegungen liegt
export function bendSpaceMm(legs, i, ds, rolle = 'd3') {
  if (!(i > 0 && i < legs.length - 1) || !(ds > 0)) return null;
  let sum = 0;
  for (const b of [i - 1, i]) {
    const A = Number(legs[b].A) || 0;
    if (Math.abs(A) < 0.5) return null;
    sum += setback(A, rollDiameter(ds, legRoll(legs[b], rolle)) / 2 + ds);
  }
  return sum;
}

// Platz, den der Bogen der einen Biegung an einem Anfangs- oder Endschenkel braucht [mm] (Anschnitt mit der Rolle der
// Biegung); null für Mittelschenkel oder ohne Biegung daneben. Ein kürzerer Endschenkel endet im Bogen.
export function endBendSpaceMm(legs, i, ds, rolle = 'd3') {
  if (!(ds > 0) || legs.length < 2 || (i !== 0 && i !== legs.length - 1)) return null;
  const b = i === 0 ? 0 : legs.length - 2;
  const A = Number(legs[b].A) || 0;
  if (Math.abs(A) < 0.5) return null;
  return setback(A, rollDiameter(ds, legRoll(legs[b], rolle)) / 2 + ds);
}

// Mindestschenkel für Schenkel i einer Position [mm], auf ganze cm aufgerundet; null, wo keiner gilt.
// Für «Doppelklick auf den Griff = auf Mindestschenkel setzen».
export function minLegFor(position, i) {
  const legs = cleanLegs(position && position.form ? position.form.schenkel : []);
  const d = legMinDetail(legs, i, Number(position && position.ds) || 0, (position && position.rolle) || 'd3');
  return d ? Math.ceil(d.need / 10) * 10 : null;
}

const cm = (mm) => {
  const v = round(mm / 10, 1);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

// Quelle eines Mindestschenkels: Tabelle 1 (d3) bzw. Tabelle 2 (d1); d2 und ein eigener Ø gelten wie die
// zugeordnete Tabelle, eine grössere Rolle verlängert den Schenkel (legMinDetail). Auch für die Meldung beim
// Doppelklick auf den Längengriff (app.js).
export const minLegSource = (m) => {
  if (m.mixed) return `die RL regelt d1/d3 nicht ausdrücklich; nach RL 3.2, Tabelle 2/Figur 2 gerades Stück C_min 18Ø = ${cm(m.straight)} cm plus die Bögen ${cm(m.space)} cm – mit der Biegerei klären`;
  const src = `RL 3.2, ${m.table === 'd1' ? 'Tabelle 2' : 'Tabelle 1'} für ${m.table}`;
  if (m.extra > 0) return `${src}, um ${cm(m.extra)} cm verlängert für die grössere Rolle`;
  return String(m.roll) === m.table ? src : `${src}; Rolle ${rollLabel(m.roll)} wie ${m.table} gerechnet`;
};

export function checkPosition(position, { fromPalette = false } = {}) {
  const out = [];
  const push = (level, text, leg = null) => out.push({ level, text, leg });
  const raw = position && position.form && Array.isArray(position.form.schenkel) ? position.form.schenkel : [];
  const ds = Number(position && position.ds) || 0;
  const rolle = (position && position.rolle) || 'd3';
  const stk = Math.round(Number(position && position.stk) || 0);

  if (!(ds > 0)) push('error', tr`Durchmesser fehlt.`);
  // Ø ausserhalb der Reihe (kommt über Tabelle einfügen, Datei oder Link): Metergewicht nicht aus RL Anhang A
  // (Gesamtprüfung 26.12.2026: vorher ohne Meldung, die Schnelleingabe lehnt dieselbe Zahl ab)
  else if (!DIAMETERS.includes(ds)) push('warn', tr`Ø ${String(ds)} mm ist kein Stab-Ø nach RL Anhang A (${DIAMETERS.join(', ')} mm): Metergewicht ${kgPerM(ds).toFixed(3)} kg/m aus Querschnitt × Dichte gerechnet – Ø prüfen.`);
  if (!(stk > 0)) push('error', tr`Stückzahl fehlt oder ist 0 – mindestens 1 Stk. eingeben.`);
  raw.forEach((s, i) => {
    if (!(Number(s && s.L) > 0)) push('error', tr`Schenkel ${i + 1}: Länge fehlt.`); // nicht in der Skizze
  });
  const legs = cleanLegs(raw);
  // Meldungen zählen die Schenkel wie die Eingabe (Schenkel ohne Länge mitgezählt), «leg» bleibt der Index der Skizze
  const rawIdx = raw.map((s, i) => (Number(s && s.L) > 0 ? i : -1)).filter((i) => i >= 0);
  const n = (i) => (rawIdx[i] !== undefined ? rawIdx[i] : i) + 1;
  if (!legs.length) {
    push('error', tr`Die Form hat keinen Schenkel.`);
    return out;
  }
  const f = positionFigures(position);
  // Biegungen zählen wie im Editor und in der Spalte Biegerolle: nur echte Biegungen (ab 0.5°)
  const bn = (i) => legs.slice(0, i + 1).filter((s) => Math.abs(s.A) >= 0.5).length;
  const deg = (a) => String(round(a, 1));

  // Winkel
  legs.slice(0, -1).forEach((s, i) => {
    const a = Math.abs(s.A);
    if (a < 0.5) push('warn', tr`Zwischen Schenkel ${n(i)} und ${n(i + 1)} ist kein Winkel – zu einem Schenkel zusammenfassen.`, i);
    else if (a < 4) push('warn', tr`Biegung ${bn(i)}: ${deg(a)}° ist weniger als 4°. Polygonal angenäherte Bögen sind ab 4° je Abbiegung zweckmässig (RL 3.1.5) – gerade bestellen (RL 3.1.4) oder mit der Biegerei klären.`, i);
    else if (a > 180) push('error', tr`Biegung ${bn(i)}: ${deg(a)}° ist mehr als 180° – höchstens 180° eingeben, die Gegenrichtung mit −.`, i);
  });

  // Mindestschenkel (je Schenkel die strengere Rolle der beiden Biegungen daneben)
  if (ds > 0 && legs.length > 1) {
    legs.forEach((s, i) => {
      const m = legMinDetail(legs, i, ds, rolle);
      // Mittelschenkel kürzer als die beiden Bögen daneben: die Bögen überlappen, so lässt er sich bei keiner Rolle
      // biegen – ein Fehler, nicht nur ein Mindestschenkel nach der Richtlinie
      const space = bendSpaceMm(legs, i, ds, rolle);
      if (space !== null && s.L + 1e-6 < space) {
        const rl = !m ? '' : m.mixed
          ? tr` Die RL regelt d1/d3 nicht ausdrücklich; nach RL 3.2, Tabelle 2/Figur 2 (C_min 18Ø, gerades Stück zwischen den Bögen) wären es mindestens ${cm(m.need)} cm – mit der Biegerei klären.`
          : tr` Mindestschenkel nach RL 3.2: ${cm(m.need)} cm.`;
        push('error', tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als die Bögen der beiden Biegungen daneben (zusammen ${cm(space)} cm): Die Bögen überlappen, so lässt er sich nicht biegen. Schenkel verlängern oder eine kleinere Biegerolle wählen.${rl}`, i);
        return;
      }
      // Anfangs- oder Endschenkel kürzer als der Bogen daneben: Er endet im Bogen, so lässt er sich nicht biegen – ein
      // Fehler wie beim Mittelschenkel (Gesamtprüfung 26.12.2026: vorher nur die Warnung «kürzer als der Mindestschenkel»)
      const endSpace = endBendSpaceMm(legs, i, ds, rolle);
      if (endSpace !== null && s.L + 1e-6 < endSpace) {
        const rl = m ? tr` Mindestschenkel nach RL 3.2: ${cm(m.need)} cm.` : '';
        push('error', tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als der Bogen der Biegung daneben (${cm(endSpace)} cm): Er endet im Bogen, so lässt er sich nicht biegen. Schenkel verlängern oder eine kleinere Biegerolle wählen.${rl}`, i);
        return;
      }
      if (!m || s.L + 1e-6 >= m.need) return;
      if (m.kroepf) {
        push('warn', tr`Schenkel ${n(i)} (${cm(s.L)} cm) liegt zwischen zwei gegensinnigen d1-Biegungen (Kröpfung, Schräge): Das gerade Stück zwischen den Bögen ist ${cm(s.L - space)} cm, verlangt sind mindestens ${cm(m.straight)} cm (C_min 18Ø, RL 3.2, Tabelle 2 und Figur 2) – Schenkel auf mindestens ${cm(m.need)} cm verlängern.`, i);
        return;
      }
      if (m.mixed) {
        // C_min 18Ø und D_min 8Ø gelten für das gerade Stück zwischen den Bögen (Figur 2), need/low enthalten die Bögen
        if (s.L + 1e-6 >= m.low) push('hint', tr`Schenkel ${n(i)} (${cm(s.L)} cm) liegt zwischen einer d1- und einer d3-Biegung, das gerade Stück zwischen den Bögen ist ${cm(s.L - space)} cm. Die RL regelt d1/d3 nicht ausdrücklich; nach RL 3.2, Tabelle 2/Figur 2 (C_min 18Ø, D_min 8Ø, gerades Stück) wären es mindestens ${cm(m.need)} cm (C) oder ${cm(m.low)} cm (D) – mit der Biegerei klären.`, i);
        else push('warn', tr`Schenkel ${n(i)} (${cm(s.L)} cm) liegt zwischen einer d1- und einer d3-Biegung, das gerade Stück zwischen den Bögen ist nur ${cm(s.L - space)} cm – weniger als D_min 8Ø = ${cm(m.straightLow)} cm. Die RL regelt d1/d3 nicht ausdrücklich; nach RL 3.2, Tabelle 2/Figur 2 wären es mindestens ${cm(m.low)} cm (D) oder ${cm(m.need)} cm (C) – Schenkel verlängern oder mit der Biegerei klären.`, i);
        return;
      }
      const r = minLegSource(m);
      push('warn', m.end
        ? tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als der Mindestschenkel ${cm(m.need)} cm für Anfangs- und Endschenkel (${r}).`
        : tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als der Mindestschenkel ${cm(m.need)} cm für Mittelschenkel (${r}).`, i);
    });
  }
  // Biegerollen: Rolle jeder Biegung (eigene Rolle der Biegung oder die der Position)
  const bentLegs = legs.slice(0, -1).map((s, i) => ({ i, A: s.A, roll: rollNorm(legRoll(s, rolle), ds) })).filter((b) => Math.abs(b.A) >= 0.5);
  const rolls = bentLegs.map((b) => b.roll);
  if (rolls.includes('d1') && ds > 0 && ds < 12) push('hint', tr`d1 bei Ø ${ds}: RL 3.2, Tabelle 2 beginnt erst bei Ø 12 – Mindestschenkel mit der Biegerei klären.`);
  const d1Hook = bentLegs.find((b) => b.roll === 'd1' && Math.abs(b.A) > 90 + 1e-6);
  if (d1Hook) push('warn', tr`Endhaken und spitze Abbiegungen mit d1 lassen sich nicht herstellen – d3 verwenden.`, d1Hook.i);
  if (rolls.includes('d2')) push('hint', tr`d2 kennt die Richtlinie 2025 nicht mehr: Bearbeitungsgrad S, Rolle an die Form schreiben.`);
  if (rolls.includes('d1')) push('hint', tr`Biegerolle ≠ d3: Bearbeitungsgrad S (RL 7.3).`);
  for (const r of [...new Set(rolls.filter(isCustomRoll))]) {
    const d3 = rollDiameter(ds, 'd3');
    const at = bentLegs.find((b) => b.roll === r).i;
    if (ds > 0 && r < d3) push('warn', tr`Biegerolle Ø ${r} mm ist kleiner als d3 = Ø ${d3} mm (RL 3.1.2) – so nur mit Nachweis.`, at);
    const table = rollTable(ds, r) || 'd3';
    const longer = ds > 0 && r > rollDiameter(ds, table) ? tr`, verlängert um den grösseren Anschnitt der Rolle` : '';
    push('hint', tr`Eigene Biegerolle Ø ${r} mm: Bearbeitungsgrad S (RL 7.3), Rolle an die Form schreiben (RL 4.3.3); Mindestschenkel nach RL 3.2, ${table === 'd1' ? 'Tabelle 2 für d1' : 'Tabelle 1 für d3'}${longer}.`);
  }
  if (new Set(rolls.map(String)).size > 1) push('hint', tr`Verschiedene Biegerollen in einer Position: In der Regel eine Biegerolle pro Position (RL 3.1.3) – Bearbeitungsgrad S, Rollen an die Form schreiben.`);

  // Grenzen für Herstellung und Transport (RL 3.3)
  if (f.lengthMm > 14000) push('warn', tr`Abgewickelte Länge ${f.lengthM.toFixed(2)} m über 14 m: auch ausnahmsweise höchstens 14 m (RL 3.3.2) – Stab teilen oder mit der Biegerei klären.`);
  else if (f.lengthMm > 12000) push('hint', tr`Abgewickelte Länge ${f.lengthM.toFixed(2)} m über 12 m: nur ausnahmsweise bis 14 m (RL 3.3.2).`);
  if (!fitsRectMm(legs)) push('warn', tr`Die Form passt nicht in ein Rechteck von 2.4 × 12 m: Spezialtransport nötig (RL 3.3.1) – oder die Form teilen.`);
  if (f.kgPiece > 60) push('warn', tr`Ein Stab wiegt ${f.kgPiece.toFixed(1)} kg – Stäbe über 60 kg vermeiden (RL 3.3.3).`);

  // Verrechnung (RL 7)
  if (ds > 0 && ds <= 16 && stk > 0 && stk % 2 === 1) push('hint', tr`Stk. ${stk} ist ungerade: Bis Ø 16 wird in geraden Stückzahlen produziert und verrechnet (RL 7.6).`);
  if (f.closed && f.lengthMm < 210) push('hint', tr`Geschlossener Bügel, abgewickelte Länge ${cm(f.lengthMm)} cm (unter 21 cm): Bearbeitungsgrad S (RL 7.4).`);
  if (!fromPalette && f.bends) push('hint', tr`Freie Form: Die Biegerei ordnet die Figur zu, eventuell Bearbeitungsgrad S.`);
  return out;
}

// ---------- Zusammenzug (RL 2025 Anhang A) ----------

export const DK_LAENGE_M = 2.5; // Distanzkorb, Länge pro Stück
export const DK_PRO_BUND = 10;

// Zusammenzug einer Liste: je Ø Länge und Gewicht, getrennt nach Fix-/Lagerlängen und bearbeitet
export function summarize(liste) {
  const positions = (liste && Array.isArray(liste.positionen)) ? liste.positionen : [];
  const fix = new Map();
  const bearb = new Map();
  for (const p of positions) {
    const f = positionFigures(p);
    if (!(f.ds > 0) || !(f.totalM > 0)) continue;
    const map = f.fix ? fix : bearb;
    map.set(f.ds, round((map.get(f.ds) || 0) + f.totalM, 2));
  }
  const rows = (map) => [...map.keys()].sort((a, b) => a - b) // auch ein Ø ausserhalb der Normreihe an seinem Platz
    .map((ds) => ({ ds, m: map.get(ds), kgm: kgPerM(ds), kg: round(map.get(ds) * kgPerM(ds), 2) }));
  const fixRows = rows(fix);
  const bearbRows = rows(bearb);
  const sum = (list, key) => round(list.reduce((acc, r) => acc + r[key], 0), 2);
  const zubehoer = summarizeAccessories(liste && liste.zubehoer);
  return {
    fix: fixRows,
    bearb: bearbRows,
    totalFixM: sum(fixRows, 'm'),
    totalFixKg: sum(fixRows, 'kg'),
    totalBearbM: sum(bearbRows, 'm'),
    totalBearbKg: sum(bearbRows, 'kg'),
    totalM: round(sum(fixRows, 'm') + sum(bearbRows, 'm'), 2),
    totalKg: round(sum(fixRows, 'kg') + sum(bearbRows, 'kg'), 2),
    anzahl: positions.length,
    zubehoer,
  };
}

// Zubehör: Distanzkörbe mit Länge (Stück × 2.50 m) und Bunden, übrige Teile nur mit Stückzahl
export function accessoryFigures(item) {
  const stk = Math.max(0, Math.round(Number(item && item.stk) || 0));
  const isDk = /^DK/.test(String(item && item.art));
  return {
    stk,
    isDk,
    bunde: isDk ? stk / DK_PRO_BUND : null,
    laengeM: isDk ? round(stk * DK_LAENGE_M, 2) : null,
  };
}

export function summarizeAccessories(list) {
  const items = Array.isArray(list) ? list : [];
  return items.map((item) => ({ ...item, ...accessoryFigures(item) }));
}
