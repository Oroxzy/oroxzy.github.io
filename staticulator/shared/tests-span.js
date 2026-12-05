// Tests für shared/span.js (Lager und Lasten nur auf dem Träger) – gleich in beiden Apps
import { fitToSpan, restoreFrom } from './span.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function spanChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok, text });
  const base = {
    supports: [{ x: 0 }, { x: 6 }, { x: 8, z: -2 }],
    loads: [
      { kind: 'F', x: 7 },
      { kind: 'q', x1: 2, x2: 7, value: 10 },
      { kind: 'q', x1: 4, x2: 8, value: 0, value2: 8 },
      { kind: 'q', x1: 6.5, x2: 7.5, value: 5 },
    ],
  };
  const m = clone(base);
  const moved = fitToSpan(m, 0, 5, base);
  add(m.supports[1].x === 5 && m.supports[2].x === 5 && m.supports[2].z === -2, 'Lager hinter dem Ende rücken ans Ende (Höhe z bleibt)');
  add(m.loads[0].x === 5, 'Einzellast hinter dem Ende rückt ans Ende');
  add(same(m.loads[1], { kind: 'q', x1: 2, x2: 5, value: 10 }), 'Gleichlast wird am Ende abgeschnitten');
  add(m.loads[2].x1 === 4 && m.loads[2].x2 === 5 && m.loads[2].value === 0 && m.loads[2].value2 === 2, 'Trapezlast behält beim Abschneiden ihre Neigung (0 → 2 kN/m bis 5 m)');
  add(same(m.loads[3], { kind: 'q', x1: 4, x2: 5, value: 5 }), 'Streckenlast ganz hinter dem Ende rückt mit ihrer Länge ans Ende');
  add(moved.length === 6, `Hinweis nennt alle verschobenen Elemente (${moved.length} von 6)`);
  restoreFrom(m, base);
  add(same(m, base), 'Zurücksetzen auf den Stand davor stellt alles wieder her');
  add(fitToSpan(clone(base), 0, 10, base).length === 0, 'Nichts ausserhalb: nichts verschoben');
  // umgekehrt eingegebene Trapezlast (x1 > x2) behält ihre Richtung, mit und ohne Stand davor
  const reversed = { supports: [], loads: [{ kind: 'q', x1: 9, x2: 7, value: 10, value2: 0 }] };
  const r1 = clone(reversed);
  fitToSpan(r1, 0, 5, clone(reversed));
  const r2 = clone(reversed);
  fitToSpan(r2, 0, 5);
  const want = { kind: 'q', x1: 3, x2: 5, value: 0, value2: 10 };
  add(same(r1.loads[0], want) && same(r2.loads[0], want), 'Umgekehrt eingegebene Trapezlast ganz draussen: 10 kN/m bleibt am rechten Ende');
  // Last zum Teil links vor dem Anfang (StatiCulator: Achse beginnt nicht bei 0)
  const left = { supports: [], loads: [{ kind: 'q', x1: 8, x2: 14, value: 0, value2: 6 }] };
  fitToSpan(left, 10, 20, clone(left));
  add(left.loads[0].x1 === 10 && left.loads[0].value === 2 && left.loads[0].value2 === 6, 'Trapezlast links vor dem Achsanfang: Anfang auf 10 m, Wert dort 2 kN/m');
  // Streckenlast mit Länge 0 („bis“ = „von“ getippt, BeamSmith-Prüfung BS-2): bleibt stehen, auch am Trägerende
  const demo = { supports: [{ x: 0 }, { x: 6 }], loads: [{ kind: 'q', x1: 3.4, x2: 6, value: 5 }] };
  const z1 = clone(demo);
  z1.loads[0].x2 = 3.4;
  const zMoved = fitToSpan(z1, 0, 6, demo);
  const z2 = clone(demo);
  z2.loads[0].x1 = 6;
  const zEnd = fitToSpan(z2, 0, 6, demo);
  add(zMoved.length === 0 && z1.loads[0].x1 === 3.4 && z1.loads[0].x2 === 3.4 && zEnd.length === 0 && z2.loads[0].x1 === 6 && z2.loads[0].x2 === 6,
    'Streckenlast mit Länge 0 auf dem Träger bleibt stehen (3.4 bis 3.4, 6 bis 6), nicht ans Trägerende geschoben');
  const z3 = { supports: [], loads: [{ kind: 'q', x1: 8, x2: 8, value: 5 }] };
  const zOut = fitToSpan(z3, 0, 6, { supports: [], loads: [{ kind: 'q', x1: 7, x2: 8, value: 5 }] });
  add(zOut.length === 1 && z3.loads[0].x1 === 5 && z3.loads[0].x2 === 6, 'Streckenlast mit Länge 0 hinter dem Ende: rückt mit der Länge davor (1 m) ans Ende');
  return checks;
}
