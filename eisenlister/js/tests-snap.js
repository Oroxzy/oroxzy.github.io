// Tests Einrasten beim Ziehen einer Länge (snap.js)
import { snapLength } from './snap.js';
import { geometry } from './sketch.js';

const near = (a, b, tol) => Math.abs(a - b) <= tol;

export function testGroups() {
  const checks = [];
  // U: unten 1000 nach rechts, 500 nach unten, oben zurück 900 – der dritte Schenkel ist parallel zum ersten
  const u = geometry([{ L: 1000, A: 90 }, { L: 500, A: 90 }, { L: 900, A: 0 }], 12, 'd3', { rotate: 0 });
  const eq = snapLength(u, 2, 900, 990, 0.5);
  checks.push({ ok: eq.L === 1000 && eq.guide && eq.guide.kind === 'gleich' && eq.guide.leg === 0, text: `gleich lang: 990 mm rastet auf 1000 mm ein (wie der parallele Schenkel) – ${eq.L}` });
  const far = snapLength(u, 2, 900, 700, 0.5);
  checks.push({ ok: far.L === 700 && far.guide === null, text: 'weit weg: kein Einrasten' });
  const shared = snapLength(u, 2, 900, 990, 0.5, { sameParam: (j) => j === 0 });
  checks.push({ ok: !(shared.guide && shared.guide.kind === 'gleich'), text: 'gleicher Vorlagen-Parameter: nicht auf sich selbst einrasten' });

  // 1000 nach rechts, 700 schräg nach rechts unten, 500 nach rechts, dann senkrecht nach oben (gezogen) – kein
  // paralleler Schenkel, das Ende soll bündig mit der Unterkante des ersten Schenkels (y = −6) einrasten
  const z = geometry([{ L: 1000, A: 45 }, { L: 700, A: -45 }, { L: 500, A: -90 }, { L: 300, A: 0 }], 12, 'd3', { rotate: 0 });
  const leg = z.legs[3];
  // Länge, bei der die Achse des Endes auf der Unterkante des ersten Schenkels (y = −6) liegt
  const tEnd0 = (leg.end.x - leg.start.x) * leg.dir.x + (leg.end.y - leg.start.y) * leg.dir.y;
  const target = 300 + ((-6 - leg.start.y) * leg.dir.y - tEnd0);
  const fl = snapLength(z, 3, 300, Math.round(target / 10) * 10 + 10, 0.5);
  checks.push({ ok: fl.guide && ['kante', 'achse'].includes(fl.guide.kind) && fl.L % 10 === 0, text: `bündig: Ende rastet auf Kante/Achse des ersten Schenkels ein (${fl.guide && fl.guide.kind}, ${fl.L} mm)` });
  checks.push({ ok: fl.guide && [0, 6, -6].some((y) => near(fl.guide.to.y, y, 1e-6)), text: 'Hilfslinie endet genau auf der Kante bzw. Achse' });
  const moving = snapLength(z, 3, 300, Math.round(target / 10) * 10 + 10, 0.5, { earlierMoves: true });
  checks.push({ ok: !moving.guide || moving.guide.kind === 'gleich', text: 'wandert der Anfang mit (Vorlagen-Parameter), kein bündiges Einrasten' });
  checks.push({ ok: snapLength(z, 3, 300, 330, 0).guide === null, text: 'ohne Massstab: kein Einrasten' });
  // Schlaufe (180°): der Hinweis liegt auf dem anderen Schenkel, nicht schräg durch die Form
  const loop = geometry([{ L: 550, A: 180 }, { L: 550, A: 0 }], 10, 'd1', { rotate: 0 });
  const lg = snapLength(loop, 0, 550, 545, 0.5);
  checks.push({ ok: lg.guide && lg.guide.kind === 'gleich' && near(lg.guide.from.y, lg.guide.to.y, 1e-6) && near(lg.guide.from.y, loop.legs[1].a.y, 1e-6), text: 'Schlaufe: «gleich lang»-Hinweis waagrecht auf dem zweiten Schenkel (nicht schräg)' });
  return [{ title: 'Einrasten beim Ziehen', checks }];
}
