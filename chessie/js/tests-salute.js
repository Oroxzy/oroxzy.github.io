// Tests zu salute.js (Böllersalut im bayrischen Aussehen); läuft in tests-core.js mit
import { FX, SALUTE, AIM, aimAt, salutePlan, shooterAt, smokeAt, flashAt } from './salute.js';
import { ANIM } from './units.js';

export function saluteTests(check) {
  const row = (color, cols, at) => cols.map((col) => ({ square: `${'abcdefgh'[col]}${8 - at}`, color, col, row: at })), all = [0, 1, 2, 3, 4, 5, 6, 7];
  const full = salutePlan([...row('b', all, 1), ...row('w', [...all].reverse(), 6)]), side = (plan, color) => plan.shots.filter((shot) => shot.color === color);
  const times = []; for (let t = -50; t <= full.end + 100; t += 5) times.push(t);
  check('Salut: 16 Bauern, 16 Schüsse, erst Weiss, dann Schwarz, je von links nach rechts', [full.shots.length, full.shots.map(({ color }) => color).join(''), side(full, 'w').map(({ col }) => col), side(full, 'b').map(({ col }) => col)], [16, 'wwwwwwwwbbbbbbbb', all, all]);
  check('Salut: eine schnelle Reihe im gewählten Takt von 70 ms', [side(full, 'w').map(({ at }) => at), full.shots[8].at - full.shots[7].at, full.end < 3000], [all.map((n) => 420 + n * 70), 130, true]);
  // genau so viele Schüsse wie Bauern, ohne Lücke für fehlende; Bauern dürfen überall stehen
  const some = salutePlan([...row('w', [6], 6), ...row('w', [1], 4), ...row('w', [4], 2), ...row('b', [7, 3], 3)]);
  check('Salut: fehlende Bauern lassen keine Lücke', some.shots.map(({ color, col, n, at }) => [color, col, n, at]), [['w', 1, 0, 420], ['w', 4, 1, 490], ['w', 6, 2, 560], ['b', 3, 0, 690], ['b', 7, 1, 760]]);
  check('Salut: nur Schwarz hat Bauern, dann schiesst Schwarz gleich; ohne Bauern nichts', [salutePlan(row('b', [2], 1)).shots[0].at, salutePlan([])], [420, { shots: [], end: 0 }]);
  check('Salut: zwei Bauern auf derselben Linie schiessen beide', salutePlan([...row('w', [3], 6), ...row('w', [3], 4)]).shots.map(({ row: r, at }) => [r, at]), [[4, 420], [6, 490]]);
  // jeder Bauer: Ruhe, heben, Schuss, heben, absetzen, Ruhe – genau einmal
  const poses = (shot) => times.map((t) => shooterAt(shot, t).frame).filter((frame, i, list) => frame !== list[i - 1]);
  check('Salut: jeder hebt, schiesst einmal und setzt ab', [...new Set(full.shots.map((shot) => poses(shot).join()))], [[ANIM.idle[0], ANIM.strike[0], ANIM.strike[1], ANIM.strike[0], ANIM.strike[2], ANIM.idle[0]].join()]);
  // es zündet kurz vorher, die grosse Flamme und der Rückstoss kommen genau mit dem Knall; je Bauer einmal: kein Flackern
  const fires = (shot) => times.filter((t) => FX.fire.includes(flashAt(shot, t).front)), onsets = (shot) => times.filter((t) => FX.fire.includes(flashAt(shot, t).front) && !FX.fire.includes(flashAt(shot, t - 5).front));
  check('Salut: jeder Bauer zündet einmal, kurz vor dem Knall', full.shots.every((shot) => onsets(shot).length === 1 && onsets(shot)[0] === shot.at - SALUTE.spark && fires(shot).length === (SALUTE.spark + SALUTE.flame + SALUTE.embers) / 5), true);
  check('Salut: grosse Flamme und Rückstoss beginnen genau mit dem Knall', full.shots.every((shot) => times.find((t) => flashAt(shot, t).front === FX.fire[1]) === shot.at && times.find((t) => shooterAt(shot, t).kick) === shot.at), true);
  check('Salut: Feuer nur im Schussbild, sonst sässe es neben der Mündung', full.shots.every((shot) => fires(shot).every((t) => shooterAt(shot, t).frame === ANIM.strike[1])), true);
  check('Salut: bei jedem Knall brennt die grosse Flamme nur beim Schützen', full.shots.every((shot) => full.shots.filter((other) => flashAt(other, shot.at).front === FX.fire[1]).length === 1), true);
  check('Salut: heller Schein nur einmal je Bauer und nur im Feuer', full.shots.every((shot) => { const lit = times.filter((t) => flashAt(shot, t).glow >= 0); return lit.length === SALUTE.flame / 5 && lit.every((t) => fires(shot).includes(t)); }), true);
  const seen = full.shots.flatMap((shot) => times.flatMap((t) => [smokeAt(shot, t).frame, flashAt(shot, t).front, flashAt(shot, t).glow]));
  check('Salut: jedes Bild des Blatts kommt vor, keines daneben', [[...new Set(seen)].sort((a, b) => a - b).join(), FX.smoke + FX.clouds * FX.puffs], [[-1, ...Array(FX.frames).keys()].join(), FX.frames]);
  check('Salut: vor dem Heben und am Ende ist alles wie vorher', [0, full.end].map((t) => full.shots.every((shot) => shooterAt(shot, t).frame === ANIM.idle[0] && !shooterAt(shot, t).kick && smokeAt(shot, t).frame < 0 && flashAt(shot, t).front < 0)), [true, true]);
  // Schuss auf den Gegner: dieselben Zeiten wie beim Salut, am Ende ist alles weg
  const solo = Array.from({ length: 1100 }, (_, i) => [i - 100, aimAt(i - 100)]), first = (key, column) => solo.find(([, now]) => now[key] === column)?.[0];
  check('Böller auf den Gegner: es zündet kurz vorher, grosse Flamme und Schein genau mit dem Knall', [first('front', AIM.fire[0]), first('front', AIM.fire[1]), first('glow', AIM.glow), first('front', AIM.fire[2])], [-SALUTE.spark, 0, 0, SALUTE.flame]);
  check('Böller auf den Gegner: jedes Bild kommt vor, am Ende ist der Dampf weg', [[...new Set(solo.flatMap(([, now]) => Object.values(now)))].sort((a, b) => a - b), Object.values(aimAt(AIM.after))], [[-1, ...Array(AIM.columns).keys()].filter((column) => !Object.values(AIM.shooter).includes(column)), [-1, -1, -1]]);
  check('Salut: der Ton erfährt vom ersten Schuss früh genug', SALUTE.first >= SALUTE.ready + 100, true);
}
