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
// Kurzbezeichnung für Liste, Skizze, Druck: d3, d1, d2 bzw. ⌀120
export const rollLabel = (rolle) => (isCustomRoll(rolle) ? `⌀${rolle}` : String(rolle || 'd3'));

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
// 'd1', '⌀120' bzw. bei verschiedenen Rollen 'd3; B2 d1; B4 ⌀120' (B = Biegung in der Reihenfolge der Schenkel)
export function rollText(position) {
  const rolle = (position && position.rolle) || 'd3';
  const legs = cleanLegs(position && position.form ? position.form.schenkel : []);
  const rolls = legs.slice(0, -1).filter((s) => Math.abs(s.A) >= 0.5).map((s) => legRoll(s, rolle));
  if (!rolls.length) return '';
  if (new Set(rolls.map(String)).size === 1) return rolls[0] === 'd3' ? '' : rollLabel(rolls[0]);
  const parts = [rollLabel(rolle)];
  rolls.forEach((r, k) => { if (String(r) !== String(rolle)) parts.push(`B${k + 1} ${rollLabel(r)}`); });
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

// Passt die Form in irgendeiner Lage in ein Rechteck short × long [mm] (RL 3.3: 2.4 × 12 m)? Gedreht in 0.5°-Schritten.
// Nicht die schmalste Lage allein: ein Winkel 11.95 × 1.50 m passt achsparallel, schräg gelegt wäre er länger als 12 m.
export function fitsRectMm(schenkel, short = 2400, long = 12000) {
  const pts = outlinePoints(schenkel);
  if (pts.length < 2) return true;
  for (let i = 0; i < 360; i++) {
    const c = Math.cos((i * Math.PI) / 360);
    const s = Math.sin((i * Math.PI) / 360);
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const p of pts) {
      const rx = p.x * c - p.y * s;
      const ry = p.x * s + p.y * c;
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
      minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
    }
    const w = maxX - minX;
    const h = maxY - minY;
    if (Math.min(w, h) <= short + 1e-6 && Math.max(w, h) <= long + 1e-6) return true;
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
// einer d3-Biegung bekommt C_min 18Ø bzw. D_min 8Ø (Figur 2) als Hinweis (legMinDetail).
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
// d3-Biegung: { mixed, need = C_min 18Ø, low = D_min 8Ø } – welcher gilt, zeigt nur Figur 2. null, wo keiner gilt
// (gerader Stab, ungültiger Schenkel, Schenkel in einer Flucht mit dem nächsten).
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
    return { need: 18 * ds + extra, low: 8 * ds + extra, roll: 'd1', table: 'd1', end, mixed: true };
  }
  const top = sides.reduce((a, s) => (s.need > a.need ? s : a));
  return { need: top.need + extra, roll: top.r, table: top.table, end };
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

export function checkPosition(position, { fromPalette = false } = {}) {
  const out = [];
  const push = (level, text, leg = null) => out.push({ level, text, leg });
  const raw = position && position.form && Array.isArray(position.form.schenkel) ? position.form.schenkel : [];
  const ds = Number(position && position.ds) || 0;
  const rolle = (position && position.rolle) || 'd3';
  const stk = Math.round(Number(position && position.stk) || 0);

  if (!(ds > 0)) push('error', tr`Durchmesser fehlt.`);
  if (!(stk > 0)) push('error', tr`Stückzahl fehlt.`);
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

  // Winkel
  legs.slice(0, -1).forEach((s, i) => {
    const a = Math.abs(s.A);
    if (a < 0.5) push('warn', tr`Zwischen Schenkel ${n(i)} und ${n(i + 1)} ist kein Winkel – zu einem Schenkel zusammenfassen.`, i);
    else if (a < 4) push('warn', tr`Abbiegung ${n(i)} unter 4° lässt sich nicht biegen (RL 3.1.5).`, i);
    else if (a > 180) push('error', tr`Abbiegung ${n(i)} über 180°.`, i);
  });

  // Mindestschenkel (je Schenkel die strengere Rolle der beiden Biegungen daneben)
  if (ds > 0 && legs.length > 1) {
    legs.forEach((s, i) => {
      const m = legMinDetail(legs, i, ds, rolle);
      if (!m || s.L + 1e-6 >= m.need) return;
      if (m.mixed) {
        if (s.L + 1e-6 >= m.low) push('hint', tr`Schenkel ${n(i)} (${cm(s.L)} cm) liegt zwischen einer d1- und einer d3-Biegung: Tabelle 2 verlangt je nach Lage (Figur 2) mindestens ${cm(m.need)} cm (C) oder ${cm(m.low)} cm (D) – mit der Biegerei klären.`, i);
        else push('warn', tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als der kleinste Mittelschenkel ${cm(m.low)} cm zwischen einer d1- und einer d3-Biegung (RL 3.2, Tabelle 2).`, i);
        return;
      }
      const r = isCustomRoll(m.roll) ? `${rollLabel(m.roll)} ≈ ${m.table}` : m.roll;
      push('warn', m.end
        ? tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als der Mindestschenkel ${cm(m.need)} cm für Anfangs- und Endschenkel (RL 3.2, ${r}).`
        : tr`Schenkel ${n(i)} (${cm(s.L)} cm) ist kürzer als der Mindestschenkel ${cm(m.need)} cm für Mittelschenkel (RL 3.2, ${r}).`, i);
    });
  }
  // Biegerollen: Rolle jeder Biegung (eigene Rolle der Biegung oder die der Position)
  const bentLegs = legs.slice(0, -1).map((s, i) => ({ i, A: s.A, roll: legRoll(s, rolle) })).filter((b) => Math.abs(b.A) >= 0.5);
  const rolls = bentLegs.map((b) => b.roll);
  if (rolls.includes('d1') && ds > 0 && ds < 12) push('hint', tr`d1 ist in der Richtlinie erst ab Ø 12 tabelliert.`);
  const d1Hook = bentLegs.find((b) => b.roll === 'd1' && Math.abs(b.A) > 90 + 1e-6);
  if (d1Hook) push('warn', tr`Endhaken und spitze Abbiegungen mit d1 lassen sich nicht herstellen – d3 verwenden.`, d1Hook.i);
  if (rolls.includes('d2')) push('hint', tr`d2 kennt die Richtlinie 2025 nicht mehr: Bearbeitungsgrad S, Rolle an die Form schreiben.`);
  if (rolls.includes('d1')) push('hint', tr`Biegerolle ≠ d3: Bearbeitungsgrad S (RL 7.3).`);
  for (const r of [...new Set(rolls.filter(isCustomRoll))]) {
    const d3 = rollDiameter(ds, 'd3');
    const at = bentLegs.find((b) => b.roll === r).i;
    if (ds > 0 && r < d3) push('warn', tr`Biegerolle ⌀${r} mm ist kleiner als d3 = ⌀${d3} mm (RL 3.1.2) – so nur mit Nachweis.`, at);
    push('hint', tr`Eigene Biegerolle ⌀${r} mm: Bearbeitungsgrad S, Rolle an die Form schreiben; Mindestschenkel nach Tabelle ${rollTable(ds, r) || 'd3'}, verlängert um den grösseren Anschnitt der Rolle.`);
  }
  if (new Set(rolls.map(String)).size > 1) push('hint', tr`Verschiedene Biegerollen in einer Position: In der Regel eine Biegerolle pro Position (RL 3.1.3) – Bearbeitungsgrad S, Rollen an die Form schreiben.`);

  // Grenzen für Herstellung und Transport (RL 3.3)
  if (f.lengthMm > 14000) push('warn', tr`Abgewickelte Länge ${f.lengthM.toFixed(2)} m über 14 m – so nicht lieferbar.`);
  else if (f.lengthMm > 12000) push('hint', tr`Abgewickelte Länge ${f.lengthM.toFixed(2)} m über 12 m: nur ausnahmsweise bis 14 m.`);
  if (!fitsRectMm(legs)) push('warn', tr`Die Form passt nicht in ein Rechteck von 2.4 × 12 m (RL 3.3).`);
  if (f.kgPiece > 60) push('warn', tr`Ein Stab wiegt ${f.kgPiece.toFixed(1)} kg – Stäbe über 60 kg vermeiden (RL 3.3).`);

  // Verrechnung (RL 7)
  if (ds > 0 && ds <= 16 && stk > 0 && stk % 2 === 1) push('hint', tr`Bis Ø 16 wird in geraden Stückzahlen produziert und verrechnet (RL 7.6).`);
  if (f.closed && f.lengthMm < 210) push('hint', tr`Geschlossener Bügel unter 21 cm: Bearbeitungsgrad S (RL 7.4).`);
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
