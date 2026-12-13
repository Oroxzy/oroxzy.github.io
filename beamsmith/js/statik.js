// BeamSmith Web – Statik: Eingabemodell, Lagerkräfte und Schritte für den Lösungsweg
//
// Einheiten: Kräfte in kN, Streckenlasten in kN/m, Längen in m.
// Koordinaten: x nach rechts, z nach oben.
// Kräfte intern: Fx positiv nach rechts, Fz positiv nach oben.
// Momente im Lösungsweg: im Uhrzeigersinn positiv (↻), wie in den Musterlösungen.
// Schnittgrössen (gerader Träger): V positiv, wenn die Kräfte links vom Schnitt nach oben
// zeigen; M positiv bei Zug unten (Feldmoment).
//
// Die Lagerkräfte rechnet der Kern der Desktop-App (beam-core.js, Übertragungsverfahren) für beliebig viele
// Lager und Einspannungen an den Trägerenden. Der Lösungsweg folgt dem System:
//   – Träger auf zwei Lagern: Gleichgewicht ΣH, ΣM, ΣV wie in StatiCulator,
//   – Kragarm (eine Einspannung): ΣV und ΣM um die Einspannung,
//   – statisch unbestimmt: Dreimomentengleichung (three-moment.js).
import { runAnalysis, modelProblems, normalizePositionOnBeam, normalizeRangeOnBeam } from './beam-core.js';
import { threeMomentSteps } from './three-moment.js';
import { t, t_, tr } from '../shared/i18n.js';

export const EPS = 1e-9;
// Lagerarten: Einspannung, Festlager (Gelenklager), Loslager (Rollenlager)
export const SUPPORT_TYPES = ['einspannung', 'fest', 'rolle'];
// Texte nur markiert (Modulebene): bei der Ausgabe t(SUPPORT_TEXT[type])
export const SUPPORT_TEXT = { einspannung: t_('Einspannung'), fest: t_('Festlager'), rolle: t_('Loslager') };
// Unbekannte Lagerreaktionen je Lagerart (nur senkrechte Lasten: Einspannung V und M, sonst V)
const SUPPORT_UNKNOWNS = { einspannung: 2, fest: 1, rolle: 1 };
// Vorgaben für den Querschnitt (wie das Startmodell der Desktop-App: E = 210 000 N/mm², I = 8356 cm⁴, A = 53.8 cm²)
export const DEFAULT_BEAM = { E: 210000, I: 8360, A: 53.8 };

const DIRECTIONS = {
  down: { fx: 0, fz: -1, opposite: 'up' },
  up: { fx: 0, fz: 1, opposite: 'down' },
  right: { fx: 1, fz: 0, opposite: 'left' },
  left: { fx: -1, fz: 0, opposite: 'right' },
};

export function isNum(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// z der Trägerachse an der Stelle x (erster nicht senkrechter Abschnitt, der x enthält).
// Höhe des nächstgelegenen Achsendes (für Lasten oder Lager knapp ausserhalb der Achse).
function nearestEndZ(axis, x) {
  if (!Array.isArray(axis) || !axis.length || !isNum(x)) return 0;
  let best = axis[0];
  for (const p of axis) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
  return best.z;
}

export function axisZAt(axis, x) {
  if (!Array.isArray(axis) || axis.length === 0 || !isNum(x)) return null;
  for (let i = 1; i < axis.length; i++) {
    const p0 = axis[i - 1];
    const p1 = axis[i];
    const dx = p1.x - p0.x;
    if (Math.abs(dx) <= EPS) continue;
    const lo = Math.min(p0.x, p1.x) - 1e-7;
    const hi = Math.max(p0.x, p1.x) + 1e-7;
    if (x >= lo && x <= hi) {
      const t = (x - p0.x) / dx;
      return p0.z + (p1.z - p0.z) * Math.min(1, Math.max(0, t));
    }
  }
  for (const p of axis) {
    if (Math.abs(p.x - x) <= 1e-7) return p.z;
  }
  return null;
}

export function axisRange(axis) {
  if (!Array.isArray(axis) || axis.length === 0) return null;
  let xmin = Infinity;
  let xmax = -Infinity;
  for (const p of axis) {
    xmin = Math.min(xmin, p.x);
    xmax = Math.max(xmax, p.x);
  }
  return { xmin, xmax };
}

export function isStraightAxis(axis) {
  if (!Array.isArray(axis) || axis.length < 2) return false;
  const z0 = axis[0].z;
  if (!axis.every((p) => Math.abs(p.z - z0) <= 1e-9)) return false;
  const range = axisRange(axis);
  return range.xmax - range.xmin > EPS;
}

// Moment einer Kraft (fx, fz) im Punkt (x, z) um den Punkt (px, pz), im Uhrzeigersinn positiv.
export function momentClockwise(x, z, fx, fz, px, pz) {
  return (z - pz) * fx - (x - px) * fz;
}

function normalizeDirection(dir, value) {
  let direction = DIRECTIONS[dir] ? dir : 'down';
  let magnitude = value;
  if (magnitude < 0) {
    magnitude = -magnitude;
    direction = DIRECTIONS[direction].opposite;
  }
  return { direction, magnitude };
}

// Eingabemodell → aufgelöste Grössen (Lager mit Höhe, Punktkräfte, Streckenlasten).
export function resolveModel(model) {
  const warnings = [];
  const axis = (model.axis || []).map((p, index) => ({ x: p.x, z: p.z, source: index })).filter((p) => isNum(p.x) && isNum(p.z));
  // ohne gültige Länge (axis < 2 Punkte) meldet solve() „Die Trägerlänge fehlt oder ist zu klein“; Achspunkte und Höhen wie in
  // StatiCulator gibt es in BeamSmith nicht, darum hier keine Warnungen dazu (Lagen ausserhalb prüft app.js checkInputs)

  const supports = (model.supports || []).map((s, index) => {
    const name = (s.name || String.fromCharCode(65 + index)).trim() || String.fromCharCode(65 + index);
    const axisZ = axisZAt(axis, s.x);
    let z = isNum(s.z) ? s.z : axisZ;
    if (!isNum(z)) {
      z = nearestEndZ(axis, s.x);
    }
    return {
      name,
      type: SUPPORT_TYPES.includes(s.type) ? s.type : 'fest',
      x: s.x,
      z,
      axisZ: isNum(axisZ) ? axisZ : z,
      takesH: !!s.takesH,
    };
  });

  const points = [];
  const qloads = [];
  let verticalCount = 0;
  let horizontalCount = 0;
  let qCount = 0;

  (model.loads || []).forEach((load, source) => {
    if (load.kind === 'q') {
      qCount += 1;
      const label = (load.name || '').trim() || `q${qCount}`;
      if (!isNum(load.x1) || !isNum(load.x2) || !isNum(load.value)) {
        warnings.push(tr`${label}: Bereich oder Wert fehlt, die Last wird nicht berücksichtigt.`);
        return;
      }
      const x1 = Math.min(load.x1, load.x2);
      const x2 = Math.max(load.x1, load.x2);
      if (x2 - x1 <= EPS) {
        warnings.push(tr`${label}: Die Streckenlast hat keine Länge und wird nicht berücksichtigt.`);
        return;
      }
      // Trapez- bzw. Dreieckslast: value gilt am Anfang (x1 der Eingabe), value2 am Ende (leer = gleichmässig).
      // Das Vorzeichen des ersten Werts ungleich 0 bestimmt die Richtung (Minus kehrt sie um, wie bisher).
      const raw1 = load.value;
      const raw2 = isNum(load.value2) ? load.value2 : load.value;
      const lead = Math.abs(raw1) > EPS ? raw1 : raw2;
      const { direction } = normalizeDirection(load.dir === 'up' ? 'up' : 'down', lead);
      const flip = lead < 0 ? -1 : 1;
      let m1 = flip * raw1;
      let m2 = flip * raw2;
      // „von“ grösser als „bis“: die Werte gehören dann zum anderen Ende
      if (load.x1 > load.x2) [m1, m2] = [m2, m1];
      const pushQ = (xa, xb, a, b, dir, part) => {
        const sign = dir === 'up' ? 1 : -1;
        const length = xb - xa;
        // Resultierende im Schwerpunkt des Trapezes (beim Rechteck in der Mitte)
        const xc = a + b > EPS ? xa + (length * (a + 2 * b)) / (3 * (a + b)) : (xa + xb) / 2;
        const zc = axisZAt(axis, xc);
        qloads.push({
          source, label: part ? tr`${label} (Teil ${part})` : label, part, x1: xa, x2: xb, value: a, value2: b, trapez: Math.abs(a - b) > EPS, dir,
          qz: sign * a, qz2: sign * b, length, resultant: (sign * (a + b) * length) / 2, xc, z: isNum(zc) ? zc : 0,
        });
      };
      if ((m1 > EPS && m2 < -EPS) || (m1 < -EPS && m2 > EPS)) {
        // Vorzeichenwechsel (wie in der Desktop-App erlaubt): an der Nullstelle in zwei Dreiecke teilen,
        // eines in Pfeilrichtung, eines entgegen; zusammen genau die lineare Last
        const xs = x1 + ((x2 - x1) * m1) / (m1 - m2);
        const opposite = DIRECTIONS[direction].opposite;
        pushQ(x1, xs, Math.abs(m1), 0, m1 > 0 ? direction : opposite, 1);
        pushQ(xs, x2, 0, Math.abs(m2), m2 > 0 ? direction : opposite, 2);
        return;
      }
      pushQ(x1, x2, Math.max(0, m1), Math.max(0, m2), direction, 0);
      return;
    }

    // Automatische Namen zählen nach Position in der Liste (wie in der Eingabetabelle),
    // unabhängig davon, ob eine Last einen eigenen Namen hat oder unvollständig ist.
    const horizontal = load.dir === 'left' || load.dir === 'right';
    let label = (load.name || '').trim();
    if (horizontal) {
      horizontalCount += 1;
      if (!label) label = `H${horizontalCount}`;
    } else {
      verticalCount += 1;
      if (!label) label = `F${verticalCount}`;
    }
    if (!isNum(load.x) || !isNum(load.value)) {
      warnings.push(tr`${label}: Wert oder Position fehlt, die Last wird nicht berücksichtigt.`);
      return;
    }
    const { direction, magnitude } = normalizeDirection(load.dir, load.value);
    const d = DIRECTIONS[direction];
    const axisZ = axisZAt(axis, load.x);
    let z = isNum(load.z) ? load.z : axisZ;
    if (!isNum(z)) {
      z = nearestEndZ(axis, load.x);
    }
    points.push({
      source,
      label,
      x: load.x,
      z,
      axisZ: isNum(axisZ) ? axisZ : z,
      dir: direction,
      value: magnitude,
      fx: d.fx * magnitude,
      fz: d.fz * magnitude,
      horizontal,
    });
  });

  // Eigengewicht g über die ganze Trägerlänge (Haken in der Karte „Träger“), wie in der Desktop-App vorne
  const beam = model.beam || {};
  if (beam.selfWeight && isNum(beam.g) && Math.abs(beam.g) > EPS && axis.length >= 2) {
    const { xmin, xmax } = axisRange(axis);
    const magnitude = Math.abs(beam.g);
    const sign = beam.g > 0 ? -1 : 1;
    const length = xmax - xmin;
    qloads.unshift({
      source: 'g', label: 'g', selfWeight: true, x1: xmin, x2: xmax, value: magnitude, value2: magnitude, trapez: false,
      dir: beam.g > 0 ? 'down' : 'up', qz: sign * magnitude, qz2: sign * magnitude, length, resultant: sign * magnitude * length, xc: (xmin + xmax) / 2, z: 0,
    });
  }

  return { axis, supports, points, qloads, warnings };
}

// Teile einer Streckenlast für den Lösungsweg (wie im Unterricht): gleichmässig als ein Rechteck,
// Trapez als Rechteck (kleinerer Wert, Resultierende in der Mitte) plus Dreieck (Differenz, Resultierende
// im Drittelspunkt auf der Seite des grösseren Werts). force mit Vorzeichen (nach oben positiv).
export function qParts(q) {
  const sign = q.dir === 'up' ? 1 : -1;
  const middle = (q.x1 + q.x2) / 2;
  if (!q.trapez) return [{ part: 'rect', q: q.value, force: sign * q.value * q.length, x: middle }];
  const parts = [];
  const small = Math.min(q.value, q.value2);
  const diff = Math.abs(q.value2 - q.value);
  if (small > EPS) parts.push({ part: 'rect', q: small, force: sign * small * q.length, x: middle });
  parts.push({ part: 'tri', q: diff, force: (sign * diff * q.length) / 2, x: q.value2 > q.value ? q.x1 + (2 * q.length) / 3 : q.x1 + q.length / 3 });
  return parts;
}

// Lagerkräfte aus ΣH = 0, ΣM = 0 (Drehpunkt) und ΣV = 0, mit allen Schritten (Träger auf zwei Lagern).
function twoSupportSolve(model, resolved) {
  const { supports, points, qloads } = resolved;
  const warnings = [...resolved.warnings];
  const notes = [];
  const fail = (error) => ({ ok: false, error, warnings, notes, resolved });

  if (supports.length !== 2) return fail(t('Es braucht genau zwei Lager.'));
  if (!supports.every((s) => isNum(s.x))) return fail(t('Beide Lager brauchen eine x-Position.'));
  if (Math.abs(supports[0].x - supports[1].x) <= EPS) {
    return fail(t('Die beiden Lager liegen senkrecht übereinander. Dann lassen sich die senkrechten Lagerkräfte nicht bestimmen.'));
  }

  const sumFx = points.reduce((s, p) => s + p.fx, 0);
  const sumFzPoints = points.reduce((s, p) => s + p.fz, 0);
  const sumFzQ = qloads.reduce((s, q) => s + q.resultant, 0);
  const sumFz = sumFzPoints + sumFzQ;

  // Welches Lager nimmt die Horizontalkraft auf?
  const fixed = supports.filter((s) => s.type === 'fest');
  let hSupport = null;
  if (fixed.length === 0) {
    if (Math.abs(sumFx) > 1e-9) {
      return fail(t('Beide Lager sind Loslager: Das System ist waagrecht verschieblich und kann waagrechte Lasten nicht aufnehmen. Ein Lager muss ein Festlager sein.'));
    }
    notes.push(t('Nur Loslager: Für senkrechte Lasten geht die Rechnung, waagrecht wäre das System aber verschieblich. Ein Lager als Festlager wählen.'));
  } else if (fixed.length === 1) {
    hSupport = fixed[0];
  } else {
    hSupport = fixed.find((s) => s.takesH) || fixed[0];
    if (Math.abs(sumFx) > 1e-9) {
      notes.push(tr`Beide Lager sind Festlager. Die Horizontalkraft ist damit statisch unbestimmt und wird hier vereinfachend ganz im Lager ${hSupport.name} angesetzt.`);
    } else {
      notes.push(t('Beide Lager sind Festlager. Ohne waagrechte Lasten sind beide waagrechten Lagerkräfte null.'));
    }
  }

  const reactions = supports.map((s) => ({ name: s.name, type: s.type, x: s.x, z: s.z, axisZ: s.axisZ, Rx: 0, Rz: 0, hasRx: s.type === 'fest' }));
  const hReaction = hSupport ? reactions[supports.indexOf(hSupport)] : null;
  if (hReaction) hReaction.Rx = -sumFx;

  // Drehpunkt: gewähltes Lager, sonst das Lager mit der Horizontalkraft, sonst A.
  let pivotIndex = supports.findIndex((s) => s.name === model.pivot);
  if (pivotIndex < 0) pivotIndex = hSupport ? supports.indexOf(hSupport) : 0;
  const otherIndex = pivotIndex === 0 ? 1 : 0;
  const pivot = supports[pivotIndex];
  const other = supports[otherIndex];

  // ΣM um den Drehpunkt: bekannte Glieder.
  const momentTerms = [];
  for (const p of points) {
    const lever = p.horizontal ? Math.abs(p.z - pivot.z) : Math.abs(p.x - pivot.x);
    const m = momentClockwise(p.x, p.z, p.fx, p.fz, pivot.x, pivot.z);
    momentTerms.push({ kind: p.horizontal ? 'h' : 'v', label: p.label, force: p.value, dir: p.dir, lever, moment: m, ref: `L:${p.source}`, x: p.x, z: p.z });
  }
  for (const q of qloads) {
    // Trapezlast: Rechteck und Dreieck je mit eigener Resultierender und eigenem Hebelarm
    for (const part of qParts(q)) {
      const lever = Math.abs(part.x - pivot.x);
      const m = momentClockwise(part.x, q.z, 0, part.force, pivot.x, pivot.z);
      momentTerms.push({ kind: 'q', part: q.trapez ? part.part : null, label: q.label, force: Math.abs(part.force), q: part.q, half: part.part === 'tri', length: q.length, dir: q.dir, lever, moment: m, ref: `L:${q.source}`, x: part.x, z: q.z, x1: q.x1, x2: q.x2 });
    }
  }
  const otherReaction = reactions[otherIndex];
  if (otherReaction === hReaction && Math.abs(otherReaction.Rx) > 1e-12) {
    const lever = Math.abs(other.z - pivot.z);
    const m = momentClockwise(other.x, other.z, otherReaction.Rx, 0, pivot.x, pivot.z);
    momentTerms.push({
      kind: 'rx',
      label: `${other.name}_x`,
      force: Math.abs(otherReaction.Rx),
      dir: otherReaction.Rx > 0 ? 'right' : 'left',
      lever,
      moment: m,
      ref: `S:${otherIndex}`,
      x: other.x,
      z: other.z,
    });
  }
  const knownMoment = momentTerms.reduce((s, t) => s + t.moment, 0);
  // Unbekannte vertikale Reaktion des anderen Lagers: Moment = -(xo - xp) · Rz (Uhrzeigersinn).
  const unknownFactor = -(other.x - pivot.x);
  otherReaction.Rz = -knownMoment / unknownFactor;

  // ΣV: vertikale Reaktion im Drehpunkt.
  const pivotReaction = reactions[pivotIndex];
  pivotReaction.Rz = -sumFz - otherReaction.Rz;

  // Kontrolle: ΣM um das andere Lager mit allen Kräften.
  let checkMoment = 0;
  for (const p of points) checkMoment += momentClockwise(p.x, p.z, p.fx, p.fz, other.x, other.z);
  for (const q of qloads) checkMoment += momentClockwise(q.xc, q.z, 0, q.resultant, other.x, other.z);
  for (const r of reactions) checkMoment += momentClockwise(r.x, r.z, r.Rx, r.Rz, other.x, other.z);

  for (const r of reactions) {
    if (Math.abs(r.Rx) < 1e-10) r.Rx = 0;
    if (Math.abs(r.Rz) < 1e-10) r.Rz = 0;
  }

  return {
    ok: true,
    warnings,
    notes,
    resolved,
    reactions,
    pivotName: pivot.name,
    otherName: other.name,
    sums: { fx: sumFx, fz: sumFz, downward: -sumFz },
    steps: {
      h: {
        terms: points.filter((p) => p.horizontal).map((p) => ({ label: p.label, value: p.fx, ref: `L:${p.source}` })),
        unknown: hReaction ? `${hReaction.name}_x` : null,
        result: hReaction ? hReaction.Rx : 0,
        supportName: hReaction ? hReaction.name : null,
      },
      m: {
        pivot: pivot.name,
        terms: momentTerms,
        known: knownMoment,
        unknown: `${other.name}_z`,
        unknownLever: Math.abs(other.x - pivot.x),
        unknownSense: unknownFactor > 0 ? 1 : -1,
        // Lage für die Erklärung (Hebelarm in der Skizze)
        pivotRef: `S:${pivotIndex}`,
        pivotX: pivot.x,
        pivotZ: pivot.z,
        unknownRef: `S:${otherIndex}`,
        unknownX: other.x,
        unknownZ: other.z,
        result: otherReaction.Rz,
      },
      v: {
        terms: [
          ...points.filter((p) => !p.horizontal).map((p) => ({ label: p.label, value: p.fz, ref: `L:${p.source}` })),
          ...qloads.flatMap((q) => qParts(q).map((part) => ({ label: q.label, part: q.trapez ? part.part : null, value: part.force, q: part.q, half: part.part === 'tri', length: q.length, ref: `L:${q.source}`, x: part.x }))),
        ],
        known: otherReaction.Rz,
        knownName: `${other.name}_z`,
        knownRef: `S:${otherIndex}`,
        unknownRef: `S:${pivotIndex}`,
        unknown: `${pivot.name}_z`,
        downward: -sumFz,
        result: pivotReaction.Rz,
      },
      check: { pivot: other.name, residual: checkMoment },
    },
  };
}

// Querschnittswerte des Modells (Eingabe in N/mm², cm⁴, cm²), ungültige Werte bleiben NaN
export function beamSection(model) {
  const beam = (model && model.beam) || {};
  const value = (v, fallback) => (v === undefined ? fallback : isNum(v) ? v : NaN);
  return { E: value(beam.E, DEFAULT_BEAM.E), I: value(beam.I, DEFAULT_BEAM.I), A: value(beam.A, DEFAULT_BEAM.A) };
}

// Eingabemodell → Modell des Rechenkerns (Einheiten der Desktop-Datei: E kN/m², I m⁴, A m², Lasten nach unten positiv)
export function coreModel(model, resolved = resolveModel(model)) {
  const range = axisRange(resolved.axis) || { xmin: 0, xmax: 0 };
  const section = beamSection(model);
  const kind = { einspannung: 'fixed', fest: 'hinge', rolle: 'roller' };
  // wie die Desktop-App beim Anlegen (NormalizePositionOnBeam/NormalizeRangeOnBeam): bis 1e-6 an die Trägerenden
  const length = range.xmax - range.xmin;
  const at = (x) => { const v = normalizePositionOnBeam({ length }, x); return v === null ? x : v; };
  const span = (x, l) => { const v = normalizeRangeOnBeam({ length }, x, l); return v === null ? { position: x, length: l } : v; };
  return {
    length: range.xmax - range.xmin,
    E: section.E * 1000,
    I: section.I * 1e-8,
    A: section.A * 1e-4,
    supports: resolved.supports.map((s) => ({ kind: kind[s.type] || 'hinge', position: at(s.x - range.xmin), name: tr`Lager ${s.name}` })),
    loads: [
      ...resolved.points.filter((p) => !p.horizontal).map((p) => ({ kind: 'point', position: at(p.x - range.xmin), value: -p.fz, valueEnd: -p.fz, length: 0, name: p.label })),
      ...resolved.qloads.map((q) => ({ kind: 'distributed', ...span(q.x1 - range.xmin, q.x2 - q.x1), value: -q.qz, valueEnd: -(q.qz2 ?? q.qz), name: q.label })),
    ],
  };
}

// Grad der statischen Unbestimmtheit bei senkrechten Lasten: Unbekannte minus zwei Gleichgewichtsbedingungen
export function indeterminacy(supports) {
  return supports.reduce((sum, s) => sum + (SUPPORT_UNKNOWNS[s.type] || 1), 0) - 2;
}

// Lagerkräfte für beliebige Systeme (Rechenkern der Desktop-App) und die Schritte des passenden Lösungswegs.
export function solve(model) {
  const resolved = resolveModel(model);
  const { supports, points } = resolved;
  const warnings = [...resolved.warnings];
  const notes = [];
  const fail = (error) => ({ ok: false, error, warnings, notes, resolved });

  if (!supports.length) return fail(t('Es gibt noch kein Lager.'));
  if (!supports.every((s) => isNum(s.x))) return fail(t('Jedes Lager braucht eine x-Position.'));
  // z mit Text statt Zahl: nicht still auf der Achse rechnen (leer heisst „auf der Achse“), wie StatiCulator Web
  const badZ = (model.supports || []).findIndex((s) => s && Number.isNaN(s.z));
  if (badZ >= 0) return fail(tr`Lager ${supports[badZ] ? supports[badZ].name : String.fromCharCode(65 + badZ)}: z ist keine gültige Zahl.`);
  if (points.some((p) => p.horizontal)) warnings.push(t('Horizontalkräfte werden in BeamSmith nicht berücksichtigt.'));
  const section = beamSection(model);
  const badSection = [['E', section.E], ['I', section.I], ['A', section.A]].filter(([, v]) => !(isNum(v) && v > 0)).map(([name]) => name);
  if (badSection.length) {
    return fail(badSection.length === 1
      ? tr`Träger: ${badSection[0]} fehlt oder ist nicht grösser als 0 – Wert in der Karte „Träger“ eintragen.`
      : tr`Träger: ${badSection.join(', ')} fehlen oder sind nicht grösser als 0 – Werte in der Karte „Träger“ eintragen.`);
  }

  const beam = coreModel(model, resolved);
  const problems = modelProblems(beam);
  if (problems.length) return fail(problems[0]);
  const core = runAnalysis(beam);
  if (!core) return fail(t('Das System lässt sich so nicht berechnen: Es ist verschieblich oder die Lager liegen ungünstig.'));

  const xmin = axisRange(resolved.axis).xmin;
  // Einspannmoment als äusseres Moment auf den Träger, im Uhrzeigersinn positiv (wie im Lösungsweg):
  // links gleich dem inneren Moment M(0+), rechts mit umgekehrtem Vorzeichen (siehe beam-core.js)
  const reactions = supports.map((s) => {
    const position = beam.supports[resolved.supports.indexOf(s)].position;
    const clamp = s.type === 'einspannung';
    const inner = clamp ? core.supportMoments.get(position) || 0 : 0;
    const M = clamp ? (position < beam.length / 2 ? inner : -inner) : 0;
    const Rz = core.supportReactions.get(position) || 0;
    return { name: s.name, type: s.type, x: s.x, z: s.z, axisZ: s.axisZ, Rx: 0, Rz: Math.abs(Rz) < 1e-10 ? 0 : Rz, M: Math.abs(M) < 1e-10 ? 0 : M, hasRx: s.type !== 'rolle', hasM: clamp };
  });

  const degree = indeterminacy(supports);
  const clamps = supports.filter((s) => s.type === 'einspannung');
  const base = { ok: true, warnings, notes, resolved, reactions, core, beam, degree, sums: { fz: 0, downward: core.loadSum } };
  if (degree === 0 && !clamps.length && supports.length === 2) {
    const two = twoSupportSolve(model, resolved);
    if (!two.ok) return { ...two, warnings: [...warnings, ...(two.warnings || [])] };
    return { ...base, kind: 'simple', notes: [...notes, ...two.notes], pivotName: two.pivotName, otherName: two.otherName, sums: two.sums, steps: two.steps };
  }
  if (degree === 0 && clamps.length === 1) {
    return { ...base, kind: 'cantilever', steps: cantileverSteps(resolved, reactions) };
  }
  return { ...base, kind: 'continuous', steps: threeMomentSteps(resolved, reactions, beam) };
}

// Kragarm mit Einspannung: ΣV = 0 liefert die Lagerkraft, ΣM = 0 um die Einspannung das Einspannmoment.
function cantileverSteps(resolved, reactions) {
  const clamp = reactions.find((r) => r.type === 'einspannung');
  const terms = [];
  for (const p of resolved.points) {
    if (p.horizontal) continue;
    terms.push({ kind: 'v', label: p.label, force: p.value, dir: p.dir, lever: Math.abs(p.x - clamp.x), moment: momentClockwise(p.x, 0, 0, p.fz, clamp.x, 0), value: p.fz, ref: `L:${p.source}`, x: p.x });
  }
  for (const q of resolved.qloads) {
    for (const part of qParts(q)) {
      terms.push({ kind: 'q', part: q.trapez ? part.part : null, label: q.label, force: Math.abs(part.force), q: part.q, half: part.part === 'tri', length: q.length, dir: q.dir, lever: Math.abs(part.x - clamp.x), moment: momentClockwise(part.x, 0, 0, part.force, clamp.x, 0), value: part.force, ref: `L:${q.source}`, x: part.x, x1: q.x1, x2: q.x2 });
    }
  }
  const sumFz = terms.reduce((s, t) => s + t.value, 0);
  const known = terms.reduce((s, t) => s + t.moment, 0);
  return {
    clamp: clamp.name,
    clampX: clamp.x,
    terms,
    v: { result: -sumFz, downward: -sumFz },
    m: { known, result: -known },
  };
}

// Schnittgrössen V und M für einen geraden, waagrechten Träger.
// Kräfte ausserhalb der Achse (Stiel, Konsole, Stütze) wirken als Einzelmoment Fx · Δz.
export function internalForces(result) {
  if (!result || !result.ok) return { ok: false, reason: t('Keine gültigen Lagerkräfte.') };
  const { axis, points, qloads } = result.resolved;
  if (!isStraightAxis(axis)) {
    return { ok: false, reason: t('Querkraft- und Momentenfläche werden nur für gerade, waagrechte Träger gezeichnet. Bei geknickten oder abgestuften Trägern berechnet die App nur die Lagerkräfte.') };
  }
  const z0 = axis[0].z;
  const { xmin, xmax } = axisRange(axis);
  const inRange = (x) => x >= xmin - 1e-7 && x <= xmax + 1e-7;

  const forces = []; // vertikale Einzelkräfte auf dem Träger
  const couples = []; // Einzelmomente (Uhrzeigersinn positiv)
  const outside = [];
  for (const p of points) {
    if (!inRange(p.x)) { outside.push(p.label); continue; }
    if (Math.abs(p.fz) > 0) forces.push({ x: p.x, fz: p.fz, label: p.label });
    if (Math.abs(p.fx) > 0 && Math.abs(p.z - z0) > 1e-9) couples.push({ x: p.x, c: p.fx * (p.z - z0), label: p.label });
  }
  for (const r of result.reactions) {
    if (!inRange(r.x)) { outside.push(tr`Lager ${r.name}`); continue; }
    if (Math.abs(r.Rz) > 0) forces.push({ x: r.x, fz: r.Rz, label: `${r.name}_z`, reaction: true });
    if (Math.abs(r.Rx) > 0 && Math.abs(r.z - z0) > 1e-9) couples.push({ x: r.x, c: r.Rx * (r.z - z0), label: `${r.name}_x`, reaction: true });
    // Einspannmoment (äusseres Moment, im Uhrzeigersinn positiv): M springt dort um diesen Betrag
    if (r.hasM && Math.abs(r.M) > 0) couples.push({ x: r.x, c: r.M, label: `M_${r.name}`, reaction: true, clamp: true });
  }
  // Streckenlasten linear veränderlich (Trapez): q(x) = q0 + k · (x − a) im Bereich a … b
  const qs = [];
  for (const q of qloads) {
    const a = Math.max(q.x1, xmin);
    const b = Math.min(q.x2, xmax);
    const k = q.x2 - q.x1 > EPS ? ((q.qz2 ?? q.qz) - q.qz) / (q.x2 - q.x1) : 0;
    if (b - a > EPS) qs.push({ a, b, q0: q.qz + k * (a - q.x1), k });
    if (q.x1 < xmin - 1e-7 || q.x2 > xmax + 1e-7) outside.push(q.label);
  }
  if (outside.length) {
    return { ok: false, reason: tr`Ausserhalb des Trägers: ${outside.join(', ')}. Bitte Positionen prüfen.` };
  }

  const shearAt = (x, inclusive) => {
    let v = 0;
    for (const f of forces) if (inclusive ? f.x <= x + 1e-9 : f.x < x - 1e-9) v += f.fz;
    for (const q of qs) {
      const len = Math.min(q.b, x) - q.a;
      if (len > 0) v += q.q0 * len + (q.k * len * len) / 2;
    }
    return v;
  };
  const momentAt = (x, inclusive) => {
    let m = 0;
    for (const f of forces) if (f.x < x - 1e-9) m += f.fz * (x - f.x);
    for (const c of couples) if (inclusive ? c.x <= x + 1e-9 : c.x < x - 1e-9) m += c.c;
    for (const q of qs) {
      // ∫ q(s) · (x − s) ds über a … min(b, x)
      const len = Math.min(q.b, x) - q.a;
      const d = x - q.a;
      if (len > 0) m += q.q0 * (d * len - (len * len) / 2) + q.k * ((d * len * len) / 2 - (len * len * len) / 3);
    }
    return m;
  };

  const raw = [xmin, xmax];
  for (const f of forces) raw.push(f.x);
  for (const c of couples) raw.push(c.x);
  for (const q of qs) raw.push(q.a, q.b);
  raw.sort((a, b) => a - b);
  const xs = [];
  for (const x of raw) if (!xs.length || x - xs[xs.length - 1] > 1e-7) xs.push(x);

  const events = xs.map((x) => ({
    x,
    vLeft: x > xmin + 1e-9 ? shearAt(x, false) : 0,
    vRight: x < xmax - 1e-9 ? shearAt(x, true) : 0,
    mLeft: x > xmin + 1e-9 ? momentAt(x, false) : 0,
    mRight: x < xmax - 1e-9 ? momentAt(x, true) : 0,
  }));

  const segments = [];
  const zeroCrossings = [];
  const vInner = []; // Extremwerte von V innerhalb eines Abschnitts (nur bei veränderlichem q)
  for (let i = 1; i < events.length; i++) {
    const a = events[i - 1];
    const b = events[i];
    // im Abschnitt: q(t) = q + k · t (t ab Abschnittsanfang), V quadratisch, M kubisch
    let q = 0;
    let k = 0;
    const mid = (a.x + b.x) / 2;
    for (const load of qs) {
      if (mid > load.a && mid < load.b) {
        q += load.q0 + load.k * (a.x - load.a);
        k += load.k;
      }
    }
    const seg = { a: a.x, b: b.x, q, k, v0: a.vRight, v1: b.vLeft, m0: a.mRight, m1: b.mLeft };
    segments.push(seg);
    const span = b.x - a.x;
    const mAt = (t) => seg.m0 + seg.v0 * t + (q * t * t) / 2 + (k * t * t * t) / 6;
    if (Math.abs(k) <= EPS) {
      // nur echt im Inneren: endet eine Last am freien Ende, ist V dort 0 bis auf Rundungsrauschen (z. B. −5e-14)
      const t = Math.abs(q) > EPS ? -seg.v0 / q : NaN;
      if (seg.v0 * seg.v1 < 0 && t > 1e-9 && t < span - 1e-9) {
        zeroCrossings.push({ x: a.x + t, m: mAt(t), inSegment: true });
      }
    } else {
      // Extremwert von V im Abschnitt, wo q = 0 wird (Trapezlast gegen eine entgegengerichtete Last)
      const tq = -q / k;
      if (tq > 1e-9 && tq < span - 1e-9) vInner.push({ x: a.x + tq, v: seg.v0 + q * tq + (k * tq * tq) / 2 });
      // V(t) = v0 + q·t + k·t²/2 = 0: bis zu zwei Nullstellen im Abschnitt (eine doppelte Nullstelle berührt
      // die Achse nur, dort hat M kein Extremum)
      const disc = q * q - 2 * k * seg.v0;
      if (disc > 1e-12) {
        const root = Math.sqrt(disc);
        const ts = [(-q - root) / k, (-q + root) / k].sort((u, w) => u - w);
        for (const t of ts) {
          if (t > 1e-9 && t < span - 1e-9 && !zeroCrossings.some((z) => Math.abs(z.x - (a.x + t)) < 1e-9)) {
            zeroCrossings.push({ x: a.x + t, m: mAt(t), inSegment: true });
          }
        }
      }
    }
  }
  // Vorzeichenwechsel von V an einer Einzelkraft
  for (const e of events) {
    if (e.x <= xmin + 1e-9 || e.x >= xmax - 1e-9) continue;
    if (e.vLeft * e.vRight < 0 || (Math.abs(e.vRight) < 1e-9 && Math.abs(e.vLeft) > 1e-9)) {
      zeroCrossings.push({ x: e.x, m: e.mLeft, inSegment: false, signChange: e.vLeft * e.vRight < 0 });
    }
  }

  // wie bei V unten: links vom Trägeranfang und rechts vom Trägerende ist M = 0 nur künstlich – nicht als Kandidat
  // (sonst M_max = 0.00 kNm bei x = 0.00 m beim Kragarm mit Einspannung links, wo dort −F · l wirkt; Abnahme 2)
  const candidates = [];
  for (const e of events) {
    if (e.x > xmin + 1e-9) candidates.push({ x: e.x, m: e.mLeft });
    if (e.x < xmax - 1e-9) candidates.push({ x: e.x, m: e.mRight });
  }
  for (const z of zeroCrossings) candidates.push({ x: z.x, m: z.m });
  let mMax = candidates[0];
  let mMin = candidates[0];
  for (const c of candidates) {
    if (c.m > mMax.m + 1e-9) mMax = c;
    if (c.m < mMin.m - 1e-9) mMin = c;
  }
  // Nur Werte auf dem Träger: links vom Trägeranfang und rechts vom Trägerende ist V = 0, das zählt nicht (sonst
  // V_min = 0.00 kN beim Kragarm mit Einzellast am freien Ende, wo V nirgends 0 ist – Prüfrunde 12.12.)
  let vMax = null;
  let vMin = null;
  for (const e of events) {
    const sides = [];
    if (e.x > xmin + 1e-9) sides.push(e.vLeft);
    if (e.x < xmax - 1e-9) sides.push(e.vRight);
    for (const v of sides) {
      if (!vMax || v > vMax.v) vMax = { x: e.x, v };
      if (!vMin || v < vMin.v) vMin = { x: e.x, v };
    }
  }
  if (!vMax) vMax = { x: xmin, v: 0 };
  if (!vMin) vMin = { x: xmin, v: 0 };
  for (const c of vInner) {
    if (c.v > vMax.v) vMax = c;
    if (c.v < vMin.v) vMin = c;
  }

  const valueAt = (x) => {
    const seg = segments.find((s) => x >= s.a - 1e-9 && x <= s.b + 1e-9);
    if (!seg) return { v: 0, m: 0 };
    const t = x - seg.a;
    const k = seg.k || 0;
    return { v: seg.v0 + seg.q * t + (k * t * t) / 2, m: seg.m0 + seg.v0 * t + (seg.q * t * t) / 2 + (k * t * t * t) / 6 };
  };

  return {
    ok: true,
    xmin,
    xmax,
    z0,
    events,
    segments,
    zeroCrossings: zeroCrossings.sort((a, b) => a.x - b.x),
    mMax,
    mMin,
    vMax,
    vMin,
    vInner,
    couples,
    valueAt,
  };
}
