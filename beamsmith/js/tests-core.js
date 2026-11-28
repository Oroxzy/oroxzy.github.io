// Prüft den Rechenkern (beam-core.js) gegen die Referenzfälle der Desktop-App
// (BeamAnalysisSelfTest.Run und ReferenceBeamCasesMessage, Lehrbuchformeln, EI = 210 GPa · 8356 cm⁴).
import { runAnalysis } from './beam-core.js';

const E = 210000.0 * 1000.0; // kN/m²
const I = 0.00008356; // m⁴
const A = 0.00538; // m²

function beam(length, supports, loads, inertia = I) {
  return {
    length,
    E,
    I: inertia,
    A,
    supports: supports.map(([kind, position]) => ({ kind, position })),
    loads: loads.map((load) => (load.length === undefined
      ? { kind: 'point', position: load.x, value: load.P, valueEnd: load.P, length: 0 }
      : { kind: 'distributed', position: load.x, value: load.q, valueEnd: load.q2 ?? load.q, length: load.length })),
  };
}

const FORCE = 0.001;
const DEFLECTION = 0.000001;
const POSITION = 0.0001;

// Jeder Fall: Modell und Sollwerte als Funktion des Ergebnisses (wie in der Desktop-App).
export const CORE_CASES = [
  {
    title: 'Einfeldträger mit Einzellast (Selbsttest Run)',
    model: beam(10, [['hinge', 0], ['roller', 10]], [{ x: 5, P: 10 }], 0.0000836),
    expect: (r) => [
      ['A', r.reactionLeft, 5, FORCE],
      ['B', r.reactionRight, 5, FORCE],
      ['V(4)', r.shearAt(4), 5, FORCE],
      ['V(6)', r.shearAt(6), -5, FORCE],
      ['M(5)', r.momentAt(5), 25, FORCE],
      ['w(5) > 0', r.deflectionAt(5) > 0 ? 1 : 0, 1, 0],
    ],
  },
  {
    title: 'Einfeldträger mit Gleichlast: qL²/8, 5qL⁴/(384EI)',
    model: beam(6, [['hinge', 0], ['roller', 6]], [{ x: 0, q: 10, length: 6 }]),
    expect: (r, ei) => [
      ['A', r.reactionLeft, 30, FORCE],
      ['B', r.reactionRight, 30, FORCE],
      ['Mmax', r.signedMaxMoment, 45, FORCE],
      ['x(Mmax)', r.maxMomentPosition(), 3, POSITION],
      ['wmax', r.maxDeflection, (5 * 10 * 6 ** 4) / (384 * ei), DEFLECTION],
      ['x(wmax)', r.maxDeflectionPosition(), 3, POSITION],
    ],
  },
  {
    title: 'Einfeldträger mit Einzellast P = 20 bei a = 2',
    model: beam(6, [['hinge', 0], ['roller', 6]], [{ x: 2, P: 20 }]),
    expect: (r, ei) => [
      ['A', r.reactionLeft, 40 / 3, FORCE],
      ['B', r.reactionRight, 20 / 3, FORCE],
      ['Mmax', r.signedMaxMoment, 80 / 3, FORCE],
      ['x(Mmax)', r.maxMomentPosition(), 2, POSITION],
      ['wmax', r.maxDeflection, (20 * 2 * 32 ** 1.5) / (9 * Math.sqrt(3) * 6 * ei), DEFLECTION],
      ['x(wmax)', r.maxDeflectionPosition(), 6 - Math.sqrt(32 / 3), POSITION],
    ],
  },
  {
    title: 'Kragarm links eingespannt, Einzellast am Ende: −PL, PL³/(3EI)',
    model: beam(6, [['fixed', 0]], [{ x: 6, P: 20 }]),
    expect: (r, ei) => [
      ['A', r.reactionLeft, 20, FORCE],
      ['M(0)', r.momentAt(0), -120, FORCE],
      ['Einspannmoment', r.supportMoments.get(0), -120, FORCE],
      ['w(6)', r.deflectionAt(6), (20 * 6 ** 3) / (3 * ei), DEFLECTION],
    ],
  },
  {
    title: 'Kragarm links eingespannt, Gleichlast: −qL²/2, qL⁴/(8EI)',
    model: beam(6, [['fixed', 0]], [{ x: 0, q: 10, length: 6 }]),
    expect: (r, ei) => [
      ['A', r.reactionLeft, 60, FORCE],
      ['M(0)', r.momentAt(0), -180, FORCE],
      ['w(6)', r.deflectionAt(6), (10 * 6 ** 4) / (8 * ei), DEFLECTION],
    ],
  },
  {
    title: 'Kragarm rechts eingespannt, Einzellast am freien Ende',
    model: beam(6, [['fixed', 6]], [{ x: 0, P: 20 }]),
    expect: (r, ei) => [
      ['B', r.reactionRight, 20, FORCE],
      ['M(6)', r.momentAt(6), -120, FORCE],
      ['w(0)', r.deflectionAt(0), (20 * 6 ** 3) / (3 * ei), DEFLECTION],
    ],
  },
  {
    title: 'Zweifeldträger, beide Felder belastet: 3qL/8, 10qL/8, −qL²/8',
    model: beam(12, [['hinge', 0], ['roller', 6], ['roller', 12]], [{ x: 0, q: 10, length: 12 }]),
    expect: (r, ei) => {
      const t = (1 + Math.sqrt(33)) / 16;
      const wmax = (10 * 6 ** 4 * t * (1 - 3 * t ** 2 + 2 * t ** 3)) / 48 / ei;
      const x = r.maxDeflectionPosition();
      return [
        ['A', r.supportReactions.get(0), 22.5, FORCE],
        ['B', r.supportReactions.get(6), 75, FORCE],
        ['C', r.supportReactions.get(12), 22.5, FORCE],
        ['Mmax (Stütze)', r.signedMaxMoment, -45, FORCE],
        ['x(Mmax)', r.maxMomentPosition(), 6, POSITION],
        ['M(2.25)', r.momentAt(2.25), 25.3125, FORCE],
        ['wmax', r.maxDeflection, wmax, DEFLECTION],
        ['x(wmax) in einem der Felder', Math.min(Math.abs(x - 6 * t), Math.abs(x - (12 - 6 * t))), 0, 0.001],
      ];
    },
  },
  {
    title: 'Einspannung und Rolle, Gleichlast',
    model: beam(6, [['fixed', 0], ['roller', 6]], [{ x: 0, q: 10, length: 6 }]),
    expect: (r, ei) => {
      const t = (1 + Math.sqrt(33)) / 16;
      return [
        ['A', r.reactionLeft, 37.5, FORCE],
        ['B', r.reactionRight, 22.5, FORCE],
        ['M(0)', r.momentAt(0), -45, FORCE],
        ['M(3.75)', r.momentAt(3.75), 25.3125, FORCE],
        ['wmax', r.maxDeflection, (10 * 6 ** 4 * t * (1 - 3 * t ** 2 + 2 * t ** 3)) / 48 / ei, DEFLECTION],
        ['x(wmax)', r.maxDeflectionPosition(), 6 - 6 * t, POSITION],
      ];
    },
  },
  {
    title: 'Beidseitig eingespannt, Gleichlast: −qL²/12, qL²/24, qL⁴/(384EI)',
    model: beam(6, [['fixed', 0], ['fixed', 6]], [{ x: 0, q: 10, length: 6 }]),
    expect: (r, ei) => [
      ['A', r.reactionLeft, 30, FORCE],
      ['B', r.reactionRight, 30, FORCE],
      ['M(0)', r.momentAt(0), -30, FORCE],
      ['M(6)', r.momentAt(6), -30, FORCE],
      ['M(3)', r.momentAt(3), 15, FORCE],
      ['w(3)', r.deflectionAt(3), (10 * 6 ** 4) / (384 * ei), DEFLECTION],
    ],
  },
  {
    title: 'Einfeldträger mit Dreieckslast 0 → q0',
    model: beam(6, [['hinge', 0], ['roller', 6]], [{ x: 0, q: 0, q2: 10, length: 6 }]),
    expect: (r, ei) => {
      const t = Math.sqrt(1 - Math.sqrt(8 / 15));
      return [
        ['A', r.reactionLeft, 10, FORCE],
        ['B', r.reactionRight, 20, FORCE],
        ['Mmax', r.signedMaxMoment, 360 / (9 * Math.sqrt(3)), FORCE],
        ['x(Mmax)', r.maxMomentPosition(), 6 / Math.sqrt(3), POSITION],
        ['wmax', r.maxDeflection, (10 * 6 ** 4 * t * (7 - 10 * t ** 2 + 3 * t ** 4)) / (360 * ei), DEFLECTION],
        ['x(wmax)', r.maxDeflectionPosition(), 6 * t, POSITION],
      ];
    },
  },
  {
    title: 'Einfeldträger mit Teil-Gleichlast auf 1 … 4',
    model: beam(6, [['hinge', 0], ['roller', 6]], [{ x: 1, q: 10, length: 3 }]),
    expect: (r) => [
      ['A', r.reactionLeft, 17.5, FORCE],
      ['B', r.reactionRight, 12.5, FORCE],
      ['Mmax', r.signedMaxMoment, 32.8125, FORCE],
      ['x(Mmax)', r.maxMomentPosition(), 2.75, POSITION],
    ],
  },
  {
    title: 'Zweifeldträger, nur Feld 1 belastet: Stützmoment −qL²/16',
    model: beam(12, [['hinge', 0], ['roller', 6], ['roller', 12]], [{ x: 0, q: 10, length: 6 }]),
    expect: (r) => [
      ['A', r.supportReactions.get(0), 26.25, FORCE],
      ['B', r.supportReactions.get(6), 37.5, FORCE],
      ['C', r.supportReactions.get(12), -3.75, FORCE],
      ['M(6)', r.momentAt(6), -22.5, FORCE],
      ['Mmax', r.signedMaxMoment, 34.453125, FORCE],
      ['x(Mmax)', r.maxMomentPosition(), 2.625, POSITION],
      ['V(9)', r.shearAt(9), 3.75, FORCE],
    ],
  },
  {
    title: 'Kragarm über Rolle: Gelenk 0, Rolle 4, P = 20 bei 6',
    model: beam(6, [['hinge', 0], ['roller', 4]], [{ x: 6, P: 20 }]),
    expect: (r, ei) => [
      ['A', r.supportReactions.get(0), -10, FORCE],
      ['B', r.supportReactions.get(4), 30, FORCE],
      ['Mmax', r.signedMaxMoment, -40, FORCE],
      ['x(Mmax)', r.maxMomentPosition(), 4, POSITION],
      ['w(6)', r.deflectionAt(6), (20 * 2 ** 2 * (4 + 2)) / (3 * ei), DEFLECTION],
      ['w(4/√3)', r.deflectionAt(4 / Math.sqrt(3)), (-20 * 2 * 4 ** 2) / (9 * Math.sqrt(3) * ei), DEFLECTION],
    ],
  },
];

export function runCoreTests() {
  return CORE_CASES.map((testCase) => {
    const result = runAnalysis(testCase.model);
    if (!result) return { title: testCase.title, checks: [{ ok: false, text: 'Rechnung nicht möglich' }] };
    const ei = testCase.model.E * testCase.model.I;
    const checks = [{ ok: result.equilibriumChecksPass(), text: `Gleichgewicht (Kräfte ${result.equilibriumError.toExponential(1)}, Momente ${result.momentEquilibriumError.toExponential(1)})` }];
    for (const [name, actual, expected, tolerance] of testCase.expect(result, ei)) {
      const ok = Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
      checks.push({ ok, text: `${name} = ${fmt(actual)} (soll ${fmt(expected)})` });
    }
    return { title: testCase.title, checks };
  });
}

function fmt(value) {
  if (!Number.isFinite(value)) return String(value);
  if (value !== 0 && Math.abs(value) < 0.01) return value.toExponential(4);
  return String(Math.round(value * 10000) / 10000);
}
