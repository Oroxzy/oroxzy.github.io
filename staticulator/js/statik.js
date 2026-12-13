// StatiCulator Web – Rechenkern
//
// Einheiten: Kräfte in kN, Streckenlasten in kN/m, Längen in m.
// Koordinaten: x nach rechts, z nach oben.
// Kräfte intern: Fx positiv nach rechts, Fz positiv nach oben.
// Momente im Lösungsweg: im Uhrzeigersinn positiv (↻), wie in den Musterlösungen.
// Schnittgrössen (gerader Träger): V positiv, wenn die Kräfte links vom Schnitt nach oben
// zeigen; M positiv bei Zug unten (Feldmoment).

import { t, tr } from '../shared/i18n.js';

// Meldungen (warnings, notes, error, reason) und Namen geteilter Lasten entstehen schon übersetzt; app.js und
// solution.js geben sie unverändert aus

export const EPS = 1e-9;

const DIRECTIONS = {
  down: { fx: 0, fz: -1, opposite: 'up' },
  up: { fx: 0, fz: 1, opposite: 'down' },
  right: { fx: 1, fz: 0, opposite: 'left' },
  left: { fx: -1, fz: 0, opposite: 'right' },
};

// Grösster Betrag einer Last (kN, kN/m), wie die Bemessung (höchstens 1 000 000): darüber ist es ein Tippfehler oder die
// falsche Einheit, und die Ergebnisse wären unlesbar (Prüfrunde 12.12., R-A8)
export const MAX_LOAD = 1e6;
const tooBig = (value) => isNum(value) && Math.abs(value) > MAX_LOAD;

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
  if (axis.length < 2) warnings.push(t('Die Trägerachse braucht mindestens zwei Punkte.'));

  const supports = (model.supports || []).map((s, index) => {
    const name = (s.name || String.fromCharCode(65 + index)).trim() || String.fromCharCode(65 + index);
    const axisZ = axisZAt(axis, s.x);
    let z = isNum(s.z) ? s.z : axisZ;
    if (!isNum(z)) {
      z = nearestEndZ(axis, s.x);
      if (isNum(s.x)) warnings.push(tr`Lager ${name} liegt ausserhalb der Trägerachse; angenommen wird die Höhe des nächsten Achsendes (z = ${z}).`);
    }
    return {
      name,
      type: s.type === 'rolle' ? 'rolle' : 'fest',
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
        warnings.push(tr`${label}: Bereich oder Wert fehlt oder ist ungültig, die Last wird nicht berücksichtigt.`);
        return;
      }
      if (tooBig(load.value) || tooBig(load.value2)) {
        warnings.push(tr`${label}: Wert über 1 000 000 – die Last wird nicht berücksichtigt (Eingabe und Einheit prüfen).`);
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
      // Teil einer geteilten Last: englisch „q1 (part 1)“ (solution.js erkennt beide Formen)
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
        // Vorzeichenwechsel (z. B. 6 → −6): an der Nullstelle in zwei Dreiecke teilen, eines in Pfeilrichtung, eines
        // entgegen; zusammen genau die lineare Last (wie BeamSmith Web und die BeamSmith-Desktop-App)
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
      warnings.push(tr`${label}: Wert oder Position fehlt oder ist ungültig, die Last wird nicht berücksichtigt.`);
      return;
    }
    if (tooBig(load.value)) {
      warnings.push(tr`${label}: Wert über 1 000 000 – die Last wird nicht berücksichtigt (Eingabe und Einheit prüfen).`);
      return;
    }
    const { direction, magnitude } = normalizeDirection(load.dir, load.value);
    const d = DIRECTIONS[direction];
    const axisZ = axisZAt(axis, load.x);
    let z = isNum(load.z) ? load.z : axisZ;
    if (!isNum(z)) {
      z = nearestEndZ(axis, load.x);
      warnings.push(tr`${label} liegt ausserhalb der Trägerachse; angenommen wird die Höhe des nächsten Achsendes (z = ${z}).`);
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

// Lagerkräfte aus ΣH = 0, ΣM = 0 (Drehpunkt) und ΣV = 0, mit allen Schritten.
export function solve(model) {
  const resolved = resolveModel(model);
  const { supports, points, qloads } = resolved;
  const warnings = [...resolved.warnings];
  const notes = [];
  // Ohne Rechnung keine Warnungen: „angenommen wird …“ gilt für eine Rechnung, die es dann nicht gibt (bei Länge 0
  // stünde sonst unter der roten Meldung jedes Lager und jede Last als „ausserhalb der Trägerachse“). Was in der
  // Eingabe fehlt, zeigen die Tabellen ohnehin (app.js checkInputs).
  const fail = (error) => ({ ok: false, error, warnings: [], notes, resolved });

  // Achspunkt leer oder mit Text (rot markiert): keine Rechnung. Sonst stünden weiter die Lagerkräfte da – beim leeren
  // Punkt einer zweipunktigen Achse die eines Trägers, den es nicht gibt, bei mehr Punkten die einer anderen Achse.
  const badAxis = (model.axis || []).findIndex((p) => !p || !isNum(p.x) || !isNum(p.z));
  if (badAxis >= 0) {
    const field = model.axis[badAxis] && isNum(model.axis[badAxis].x) ? 'z' : 'x';
    return fail(tr`Trägerachse unvollständig: P${badAxis + 1} braucht ein gültiges ${field} (rot markiert).`);
  }
  if (resolved.axis.length < 2) return fail(t('Die Trägerachse braucht mindestens zwei Punkte.'));
  // Achse ohne Länge (z. B. Länge 0 getippt): keine Rechnung, sonst stünde die Lösung eines Trägers da, den es nicht gibt
  if (resolved.axis.length >= 2) {
    const { xmin, xmax } = axisRange(resolved.axis);
    if (!(xmax - xmin > EPS)) return fail(t('Die Achse hat keine Länge: alle Punkte haben dasselbe x.'));
  }
  if (supports.length !== 2) return fail(t('Es braucht genau zwei Lager.'));
  if (!supports.every((s) => isNum(s.x))) return fail(t('Beide Lager brauchen eine x-Position.'));
  // z mit Text statt Zahl: nicht still auf der Achse rechnen (leer heisst „auf der Achse“, das ist gültig)
  const badZ = (model.supports || []).findIndex((s) => s && Number.isNaN(s.z));
  if (badZ >= 0) return fail(tr`Lager ${supports[badZ] ? supports[badZ].name : String.fromCharCode(65 + badZ)}: z ist keine gültige Zahl.`);
  if ((model.loads || []).some((l) => l && Number.isNaN(l.z))) return fail(t('Eine Last hat bei z keine gültige Zahl (rot markiert).'));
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
      return fail(t('Beide Lager sind Loslager: Das System ist waagrecht verschieblich und kann die waagrechten Kräfte nicht aufnehmen. Ein Lager muss ein Festlager sein.'));
    }
    notes.push(t('Beide Lager sind Loslager. Ohne waagrechte Kräfte ist das System im Gleichgewicht, waagrecht aber verschieblich.'));
  } else if (fixed.length === 1) {
    hSupport = fixed[0];
  } else {
    hSupport = fixed.find((s) => s.takesH) || fixed[0];
    if (Math.abs(sumFx) > 1e-9) {
      notes.push(tr`Beide Lager sind Festlager. Die waagrechte Lagerkraft ist damit statisch unbestimmt und wird hier vereinfachend ganz im Lager ${hSupport.name} angesetzt.`);
    } else {
      notes.push(t('Beide Lager sind Festlager. Ohne waagrechte Kräfte sind beide waagrechten Lagerkräfte null.'));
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
    // zwei Festlager mit waagrechter Last: H ist statisch unbestimmt und hier ganz diesem Lager zugewiesen; die
    // Bemessung der Stütze am anderen Festlager meldet, dass ihr H-Anteil fehlt (Prüfrunde 12.12., Abnahme AR-2)
    hAssumedIn: fixed.length > 1 && hSupport && Math.abs(sumFx) > 1e-9 ? hSupport.name : null,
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
    // outside: Kennung für die Bemessung (design-ui.js), der Text kann englisch sein
    return { ok: false, outside: true, reason: tr`Ausserhalb des Trägers: ${outside.join(', ')}. Bitte Positionen prüfen.` };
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

  const candidates = [];
  for (const e of events) {
    candidates.push({ x: e.x, m: e.mLeft });
    candidates.push({ x: e.x, m: e.mRight });
  }
  for (const z of zeroCrossings) candidates.push({ x: z.x, m: z.m });
  let mMax = candidates[0];
  let mMin = candidates[0];
  for (const c of candidates) {
    if (c.m > mMax.m + 1e-9) mMax = c;
    if (c.m < mMin.m - 1e-9) mMin = c;
  }
  let vMax = { x: xmin, v: 0 };
  let vMin = { x: xmin, v: 0 };
  for (const e of events) {
    for (const v of [e.vLeft, e.vRight]) {
      if (v > vMax.v) vMax = { x: e.x, v };
      if (v < vMin.v) vMin = { x: e.x, v };
    }
  }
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

// Eingabemeldung an einem Feld mit dem eingegebenen Text und der Abhilfe ergänzen (app.js, showInputIssues):
// „F2: Wert ist keine gültige Zahl.“ → „F2: Wert ist keine gültige Zahl („abc“). Bitte eine Zahl in kN eingeben.“;
// mit fremder Einheit dazu der Grund („12.5 m“, Einheit passt nicht: erwartet kN); leeres Feld („… fehlt.“) nur die
// Abhilfe. reason: Grund aus numberIssue (shared/format.js) oder ''. raw: Text im Feld.
export function issueWithValue(text, raw, unit, reason = '') {
  const entered = String(raw ?? '').trim();
  const fix = tr`Bitte eine Zahl in ${unit} eingeben.`;
  if (!entered) return `${text} ${fix}`;
  const shown = entered.length > 24 ? `${entered.slice(0, 23)}…` : entered;
  const detail = reason ? tr`(„${shown}“, ${reason})` : tr`(„${shown}“)`;
  return `${text.replace(/\.$/, '')} ${detail}. ${fix}`;
}
