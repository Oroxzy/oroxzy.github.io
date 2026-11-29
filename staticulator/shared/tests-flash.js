// Tests zum Aufleuchten (shared/flash.js), gleich in beiden Apps: erkennt changedItems genau das, was sich durch eine
// Aktion geändert hat – und nicht, was nur umsortiert wurde?
import { changedItems } from './flash.js';

export function flashChecks() {
  const checks = [];
  const base = {
    axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
    supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }],
    loads: [{ kind: 'q', value: 10, x1: 0, x2: 6 }, { kind: 'F', value: 20, x: 3 }],
    beam: { E: 210000, I: 8360, A: 53.8, g: null, selfWeight: false, profile: '' },
  };
  const copy = () => JSON.parse(JSON.stringify(base));

  // Lager B gezogen: nur B
  const dragged = copy();
  dragged.supports[1].x = 5;
  let c = changedItems(base, dragged);
  checks.push({ ok: c.supports.length === 1 && c.supports[0] === dragged.supports[1] && !c.loads.length && !c.axis.length && !c.beam.length, text: 'Lager B verschoben: nur seine Zeile leuchtet auf' });

  // Trägerende gekürzt, die Streckenlast wandert mit: Achspunkt und Last, die Einzellast nicht
  const shortened = copy();
  shortened.axis[1].x = 5;
  shortened.loads[0].x2 = 5;
  c = changedItems(base, shortened);
  checks.push({ ok: c.axis.length === 1 && c.loads.length === 1 && c.loads[0] === shortened.loads[0], text: 'Träger gekürzt: Trägerende und die mitgenommene Streckenlast, nicht die Einzellast' });

  // Lager umsortiert (gleicher Inhalt, andere Reihenfolge): keine Änderung
  const sorted = copy();
  sorted.supports.reverse();
  c = changedItems(base, sorted);
  checks.push({ ok: !c.supports.length, text: 'nur umsortierte Lager zählen nicht als Änderung' });

  // Profil übernommen: die geänderten Felder des Trägers
  const applied = copy();
  Object.assign(applied.beam, { E: 210000, I: 11770, A: 62.6, g: 0.491, profile: 'IPE 300 S235' });
  c = changedItems(base, applied);
  checks.push({ ok: c.beam.sort().join(',') === 'A,I,g,profile' && !c.supports.length && !c.loads.length, text: `Profil übernommen: Felder ${c.beam.join(', ')} (E gleich, darum nicht)` });

  // neue Last (Rückgängig einer Löschung): die neue Zeile
  const added = copy();
  added.loads.push({ kind: 'F', value: 5, x: 1 });
  c = changedItems(base, added);
  checks.push({ ok: c.loads.length === 1 && c.loads[0] === added.loads[2], text: 'neue Last: nur die neue Zeile' });

  // ohne Stand davor nichts
  c = changedItems(null, base);
  checks.push({ ok: !c.axis.length && !c.supports.length && !c.loads.length && !c.beam.length, text: 'ohne Stand davor leuchtet nichts auf' });
  return checks;
}
