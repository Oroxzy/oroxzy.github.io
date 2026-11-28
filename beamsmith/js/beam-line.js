// Biegelinie des Systems aus dem Rechenkern (Polynome je Abschnitt, EI aus der Karte „Träger“).
// Liefert die Daten für renderDeflection (diagrams.js) und die Werte für den Cursor.
// Einheiten: x in m, w in m (nach unten positiv), EI in kNm².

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

// Markierte Stellen wie in der Grafik: x und w (m, nach unten positiv)
export function lineMarks(beamLine) {
  if (!beamLine) return [];
  return beamLine.checks.map((c) => ({ x: c.x, w: c.signed }));
}
