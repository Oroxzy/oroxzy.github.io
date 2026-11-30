// Biegelinie des Systems aus dem Rechenkern (Polynome je Abschnitt, EI aus der Karte „Träger“).
// Liefert die Daten für renderDeflection (diagrams.js) und die Werte für den Cursor.
// Einheiten: x in m, w in m (nach unten positiv), EI in kNm².

import { t_ } from '../shared/i18n.js';

const SAMPLES_PER_SECTION = 24;

export function buildBeamLine(result, model) {
  if (!result || !result.ok || !result.core) return null;
  const core = result.core;
  const xmin = Math.min(...result.resolved.axis.map((p) => p.x));
  const points = [];
  for (const section of core.deflectionSections) {
    const n = Math.max(2, Math.min(SAMPLES_PER_SECTION, Math.ceil((section.length / core.model.length) * 160)));
    for (let i = points.length ? 1 : 0; i <= n; i++) {
      const local = (section.length * i) / n;
      points.push([xmin + section.startPosition + local, section.valueAtLocal(local)]);
    }
  }
  if (points.length < 2) return null;

  // Marken: Extremwerte im Feld (w' = 0) und freie Trägerenden (Kragarme), wie in der Desktop-App
  const supportsX = result.reactions.map((r) => r.x);
  const marks = [];
  const add = (x, what) => {
    const w = core.deflectionAt(x - xmin);
    if (Math.abs(w) < 1e-9 || marks.some((m) => Math.abs(m.x - x) < 1e-6)) return;
    marks.push({ what, x, w: Math.abs(w), up: w < 0, allowed: null, signed: w });
  };
  for (const position of core.deflectionTurningPointPositions()) add(xmin + position, 'Feld');
  const L = core.model.length;
  if (!supportsX.some((x) => Math.abs(x - xmin) < 1e-6)) add(xmin, 'Kragarm');
  if (!supportsX.some((x) => Math.abs(x - (xmin + L)) < 1e-6)) add(xmin + L, 'Kragarm');
  marks.sort((a, b) => a.x - b.x);

  const maxPosition = core.maxDeflectionPosition();
  const section = model && model.beam ? model.beam : {};
  return {
    line: { points, max: { x: xmin + Math.max(0, maxPosition), w: core.signedMaxDeflection } },
    checks: marks,
    name: section.profile ? section.profile : `I = ${formatInt(section.I)} cm⁴`,
    EI: core.model.E * core.model.I,
    maxAbs: core.maxDeflection,
    xmin,
    core,
  };
}

function formatInt(value) {
  return Number.isFinite(value) ? String(Math.round(value * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : '–';
}

// Durchbiegung w [m] an der Stelle x (genau aus dem Rechenkern), sonst null
export function lineDeflectionAt(beamLine, x) {
  if (!beamLine) return null;
  const local = x - beamLine.xmin;
  if (local < -1e-9 || local > beamLine.core.model.length + 1e-9) return null;
  return beamLine.core.deflectionAt(Math.max(0, Math.min(beamLine.core.model.length, local)));
}

// Felder und Kragarme für den Nachweis der Durchbiegung (shared/beam-check.js, serviceabilityChecks): je Feld zwischen
// zwei Lagern (Einspannungen zählen als Lager) die grösste Durchbiegung nach unten (max) und nach oben (maxUp), je
// Kragarm w am freien Ende. Genau aus dem Rechenkern: Extremwerte liegen bei w' = 0 innerhalb eines Abschnitts oder
// an einer Abschnittsgrenze (Einzellast). Ein einziges Feld heisst „Feld“ (wie in StatiCulator Web), mehrere
// „Feld A–B“. w in m (nach unten positiv) mit der Steifigkeit des Systems EI (kNm²).
export function deflectionSpans(result) {
  if (!result || !result.ok || !result.core) return null;
  const core = result.core;
  const xmin = Math.min(...result.resolved.axis.map((p) => p.x));
  const L = core.model.length;
  const supports = [];
  for (const r of [...result.reactions].sort((a, b) => a.x - b.x)) {
    const at = Math.max(0, Math.min(L, r.x - xmin));
    if (!supports.length || at - supports[supports.length - 1].at > 1e-6) supports.push({ name: r.name, at });
  }
  if (!supports.length) return null;
  const candidates = [...core.deflectionTurningPointPositions(), ...core.deflectionSections.map((s) => s.startPosition)];
  const raw = [];
  for (let i = 1; i < supports.length; i++) {
    const a = supports[i - 1];
    const b = supports[i];
    if (b.at - a.at <= 1e-6) continue;
    let max = { w: 0, x: xmin + a.at };
    let maxUp = { w: 0, x: xmin + a.at };
    const consider = (at) => {
      const w = core.deflectionAt(at);
      if (w > max.w) max = { w, x: xmin + at };
      if (w < maxUp.w) maxUp = { w, x: xmin + at };
    };
    for (const at of candidates) if (at > a.at + 1e-9 && at < b.at - 1e-9) consider(at);
    raw.push({ left: a.name, right: b.name, length: b.at - a.at, max, maxUp });
  }
  // what: deutsch (daran hängen Logik und Tests), nur markiert – die Ausgabestellen rufen t(what) auf
  const fields = raw.map((s) => ({ ...s, what: raw.length > 1 ? t_`Feld ${s.left}–${s.right}` : t_('Feld') }));
  // Kragarm: grösster Betrag über den ganzen Kragarm (meist am freien Ende; bei gleichem Betrag gilt das Ende)
  const cantilever = (side, tip, from, to) => {
    let best = { w: core.deflectionAt(tip), at: tip };
    for (const at of candidates) {
      if (at <= from + 1e-9 || at >= to - 1e-9) continue;
      const w = core.deflectionAt(at);
      if (Math.abs(w) > Math.abs(best.w) + 1e-12) best = { w, at };
    }
    return { side, length: to - from, w: best.w, x: xmin + best.at, tip: Math.abs(best.at - tip) < 1e-9 };
  };
  const cantilevers = [];
  const first = supports[0];
  const last = supports[supports.length - 1];
  if (first.at > 1e-6) cantilevers.push(cantilever('links', 0, 0, first.at));
  if (L - last.at > 1e-6) cantilevers.push(cantilever('rechts', L, last.at, L));
  return { fields, cantilevers, EI: core.model.E * core.model.I };
}

// Markierte Stellen wie in der Grafik: x und w (m, nach unten positiv)
export function lineMarks(beamLine) {
  if (!beamLine) return [];
  return beamLine.checks.map((c) => ({ x: c.x, w: c.signed }));
}
