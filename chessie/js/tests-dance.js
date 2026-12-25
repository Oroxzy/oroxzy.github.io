// Tests zu dance.js (Tanz auf Knopfdruck); läuft in tests-core.js mit
import { TRACK, MAX_BPM, MAX_RATE, STEPS, MIN_GAP, MIN_PART, SPINNERS, LIMITS, danceSeconds, wildParts, dancePlan, danceAt, arc, beatKeeper } from './dance.js';
import { UNIT } from './units.js';

export function danceTests(check) {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', files = 'abcdefgh';
  const pieces = START.split('/').flatMap((row, r) => [...row].flatMap((sign, f) => (sign === '8' ? [] : [{ square: files[f] + (8 - r), type: sign.toLowerCase(), color: sign === sign.toLowerCase() ? 'b' : 'w' }])));
  const cast = dancePlan(pieces, { seed: 11 }), types = ['p', 'n', 'b', 'r', 'q', 'k'], end = TRACK.beats + TRACK.tail;
  const steps = [];                                              // alle 1/16 Schläge vom Anfang bis nach dem Ausklang
  for (let beat = -1; beat <= end + 1; beat += 1 / 16) steps.push(beat);
  const poses = (unit, track = TRACK) => steps.map((beat) => danceAt(unit.type, beat, track, unit));
  const rests = (pose, unit) => pose.x === 0 && pose.y === 0 && pose.lift === 0 && pose.turn === 0 && pose.face === unit.home;
  const plain = (square) => ({ ...cast.find((one) => one.square === square), spins: [] }), first = (type) => ({ ...cast.find((one) => one.type === type), spins: [] });
  const look = (pose) => JSON.stringify([pose.x, pose.y, pose.lift, pose.frame, pose.face, pose.turn]);
  // key: nur die Haltungen genau auf dem Schlag (ein Bild je Schlag); danceAt ohne Angabe: mit den Zwischenbildern (STEPS je Schlag)
  const key = (type, beat, track, unit) => danceAt(type, beat, track, unit, 1);
  const fine = [];                                               // feines Raster, in dem jedes Zwischenbild genau getroffen wird
  for (let i = -STEPS * 8; i <= (end + 1) * STEPS * 8; i++) fine.push(i / (STEPS * 8));

  check('Tanz: rund zehn Sekunden', danceSeconds() >= 9 && danceSeconds() <= 12.5, true);
  check('Tanz: das Stück endet mit Anlauf und Schlusssprung, davor läuft der volle Beat', [wildParts().at(-1)[1], wildParts()[0][0]], [TRACK.beats - 2, TRACK.drop]);
  check('Tanz: vor dem ersten und nach dem letzten Schlag steht jede Figur genau auf ihrem Feld, im Ruhebild',
    cast.filter((unit) => ![-1, -0.01, end, end + 5].every((beat) => { const pose = danceAt(unit.type, beat, TRACK, unit); return rests(pose, unit) && pose.frame === null; })).map((unit) => unit.square), []);
  check('Tanz: auf dem Schlussschlag sind alle gelandet und stehen auf ihrem Feld', cast.filter((unit) => !rests(danceAt(unit.type, TRACK.beats, TRACK, unit), unit)).map((unit) => unit.square), []);
  check('Tanz: der Schlusssprung geht für alle gleich hoch', [...new Set(cast.map((unit) => key(unit.type, TRACK.beats - 0.5, TRACK, unit).lift))], [LIMITS.lift]);
  check('Tanz: niemand tanzt weiter weg oder springt höher als erlaubt, jedes Bild gibt es im Blatt',
    cast.filter((unit) => poses(unit).some((pose) => Math.hypot(pose.x, pose.y) > LIMITS.reach || pose.lift < 0 || pose.lift > LIMITS.lift + 1e-9 || !(pose.turn > -1 && pose.turn < 4) || ![1, -1].includes(pose.face) || !(pose.frame === null || (Number.isInteger(pose.frame) && pose.frame >= 0 && pose.frame < UNIT.frames)))).map((unit) => unit.square), []);
  // Bild für Bild: Gewechselt wird nur im Raster (STEPS Bilder je Schlag), dazwischen steht das Bild still
  const moments = (unit, at = danceAt, grid = fine) => { const out = []; let before = null; for (const beat of grid) { const now = look(at(unit.type, beat, TRACK, unit)); if (before !== null && now !== before) out.push(beat); before = now; } return out; };
  const onGrid = (beat, parts) => Math.abs(beat * parts - Math.round(beat * parts)) < 1e-9;
  check('Tanz: die Haltungen auf dem Schlag wechseln nur genau auf einem Schlag', cast.filter((unit) => moments(unit, key, steps).some((beat) => !Number.isInteger(beat))).map((unit) => unit.square), []);
  check('Tanz: mit den Zwischenbildern wechselt jede Figur nur im Raster von sechs Bildern je Schlag, dazwischen ändert sich nichts', cast.filter((unit) => moments(unit).some((beat) => !onGrid(beat, STEPS))).map((unit) => unit.square), []);
  check('Tanz: höchstens 18 Bilder je Sekunde (sechs je Schlag, Tempo höchstens 180) – dafür ist das Flimmern gemessen', [TRACK.bpm <= MAX_BPM, STEPS, (MAX_BPM / 60) * STEPS <= MAX_RATE, MAX_RATE], [true, 6, true, 18]);
  // Zwischenbilder: zur Seite gleich grosse Schritte von der Haltung auf dem Schlag zur nächsten, die Höhe im Bogen (arc);
  // Bild aus dem Blatt, Blick und Staub nur auf dem Schlag
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  check('Tanz: ein Zwischenbild liegt genau auf dem Weg zur nächsten Haltung (Ort gerade, Höhe im Bogen), Bild und Blick bleiben bis zum Schlag', cast.filter((unit) => { for (let n = 0; n < end; n++) { const a = key(unit.type, n, TRACK, unit), b = key(unit.type, n + 1, TRACK, unit); for (let k = 1; k < STEPS; k++) { const p = danceAt(unit.type, n + k / STEPS, TRACK, unit), w = k / STEPS; if (!near(p.x, a.x + (b.x - a.x) * w) || !near(p.y, a.y + (b.y - a.y) * w) || !near(p.lift, arc(a.lift, b.lift, w)) || p.frame !== a.frame || p.face !== a.face || p.thud) return true; } } return false; }).map((unit) => unit.square), []);
  // Sprung im Bogen: nach oben werden die Schritte kleiner, nach unten grösser; Scheitel und Aufsetzen liegen auf dem Schlag
  const sixths = [...Array(STEPS + 1).keys()].map((k) => k / STEPS), strides = (a, b) => sixths.slice(1).map((p, i) => Math.abs(arc(a, b, p) - arc(a, b, sixths[i])));
  const falling = (list) => list.every((value, i) => !i || value < list[i - 1] - 1e-9), growing = (list) => list.every((value, i) => !i || value > list[i - 1] + 1e-9);
  check('Tanz: ein Sprung geht im Bogen – nach oben immer langsamer, nach unten immer schneller, an beiden Enden genau die Haltung auf dem Schlag',
    [falling(strides(0, 0.24)), growing(strides(0.24, 0)), arc(0, 0.24, 0), arc(0, 0.24, 1), arc(0.24, 0, 0), arc(0.24, 0, 1), arc(0.3, 0.3, 0.5)], [true, true, 0, 0.24, 0.24, 0, 0.3]);
  check('Tanz: hoch und wieder herunter ist derselbe Bogen (Wurfparabel über zwei Schläge)', sixths.every((p) => near(arc(0, 0.4, p), arc(0.4, 0, 1 - p))), true);
  check('Tanz: der König ist in jedem Zwischenbild zwischen Boden und Scheitel, nie darüber oder darunter', (() => { const unit = first('k'), wild = wildParts()[0]; for (let n = wild[0]; n + 1 < wild[1]; n++) for (let k = 1; k < STEPS; k++) { const a = key('k', n, TRACK, unit).lift, b = key('k', n + 1, TRACK, unit).lift, lift = danceAt('k', n + k / STEPS, TRACK, unit).lift; if (lift < Math.min(a, b) - 1e-9 || lift > Math.max(a, b) + 1e-9) return false; } return true; })(), true);
  check('Tanz: genau auf dem Schlag sind die Bilder mit und ohne Zwischenbilder dieselben', cast.filter((unit) => { for (let n = -1; n <= end; n++) if (JSON.stringify(danceAt(unit.type, n, TRACK, unit)) !== JSON.stringify(key(unit.type, n, TRACK, unit))) return true; return false; }).map((unit) => unit.square), []);
  const between = (beat) => beat - Math.floor(beat) > 1 / STEPS - 1e-9;      // fällt in ein Zwischenbild, nicht ins Bild auf dem Schlag
  check('Tanz: Staub gibt es nur im Bild auf dem Schlag, nie in einem Zwischenbild', [cast.some((unit) => fine.some((beat) => !between(beat) && danceAt(unit.type, beat, TRACK, unit).thud)), cast.filter((unit) => fine.some((beat) => between(beat) && danceAt(unit.type, beat, TRACK, unit).thud)).length], [true, 0]);
  // Hüter des Takts: Uhr der Musik in Schlägen, Uhr der Seite in ms; Bild um Bild wie im Browser (60 je Sekunde)
  const BEAT = 60000 / TRACK.bpm, FRAME = 1000 / 60;
  const kept = (clock, beats = 14, parts = 1, frame = FRAME) => { const keep = beatKeeper(TRACK, parts), seen = []; let last = null; for (let i = 0, now = -200; now < beats * BEAT; now = -200 + ++i * frame) { const n = keep(clock(now), now); if (n !== last) { seen.push([n, now]); last = n; } } return seen; };
  const rising = (seen) => seen.every(([n], i) => !i || n > seen[i - 1][0]), gaps = (seen) => seen.filter(([n]) => n >= 0).map(([, now], i, list) => (i ? now - list[i - 1][1] : Infinity));
  const steady = kept((now) => now / BEAT), onBeat = ([n, now], shift = 0) => n < 0 || (now - (n - shift) * BEAT > -0.001 && now - (n - shift) * BEAT < FRAME + 0.001);
  check('Tanz, Hüter des Takts: bei ruhiger Uhr kommt jeder Schlag genau einmal, im ersten Bild nach dem Schlag', [steady.map(([n]) => n).join(), steady.every((entry) => onBeat(entry))], [[-1, ...Array.from({ length: 14 }, (_, n) => n)].join(), true]);
  // die Uhr springt zurück (der Browser merkt, dass man den Ton später hört): Die Figuren warten, statt zurückzuspringen
  const back = kept((now) => now / BEAT - (now > 2.5 * BEAT ? 0.7 : 0));
  check('Tanz, Hüter des Takts: springt die Uhr zurück, geht kein Schlag zurück, und danach sitzt jeder Wechsel wieder auf dem Schlag', [rising(back), back.filter(([n]) => n > 2).every((entry) => onBeat(entry, -0.7)), Math.min(...gaps(back)) >= BEAT - FRAME - 0.001], [true, true, true]);
  // die Uhr springt vor: nie schneller als der Takt, der Tanz holt Schlag um Schlag auf
  const ahead = kept((now) => now / BEAT + (now > 2.1 * BEAT ? 0.6 : 0)), least = Math.min(...gaps(ahead));
  check('Tanz, Hüter des Takts: springt die Uhr vor, liegen zwei Wechsel trotzdem nie näher beisammen als fast ein ganzer Schlag', [rising(ahead), least >= MIN_GAP * BEAT - 0.001, MIN_GAP >= 0.9 && MIN_GAP < 1], [true, true, true]);
  check('Tanz, Hüter des Takts: nach dem Sprung holt der Tanz auf und sitzt wieder auf dem Schlag', onBeat(ahead.at(-1), 0.6), true);
  // unruhige Uhr (hin und her um bis zu 40 ms) und ruckelnde Bilder: weder zurück noch schneller als der Takt
  const noise = (i) => (((Math.imul(i + 1, 2654435761) >>> 0) / 4294967296) - 0.5) * 80, shaky = kept((now) => (now + noise(Math.round(now / FRAME))) / BEAT, 36);
  check('Tanz, Hüter des Takts: bei unruhiger Uhr kein Schlag zurück, keiner doppelt, nie schneller als der Takt', [rising(shaky), shaky.length <= 38, Math.min(...gaps(shaky)) >= MIN_GAP * BEAT - 0.001], [true, true, true]);
  check('Tanz, Hüter des Takts: der erste Schlag wartet nicht, auch wenn die Seite kurz vorher zu zählen begann', steady.find(([n]) => n === 0)[1] < FRAME, true);
  // dasselbe mit Zwischenbildern: jedes Bild genau einmal, nie zurück, nie schneller als das Raster
  const PART = BEAT / STEPS, third = kept((now) => now / BEAT, 14, STEPS), thirdShaky = kept((now) => (now + noise(Math.round(now / FRAME)) / 2) / BEAT, 36, STEPS), thirdBack = kept((now) => now / BEAT - (now > 2.5 * BEAT ? 0.7 : 0), 14, STEPS);
  check('Tanz, Hüter des Takts: mit Zwischenbildern kommt bei ruhiger Uhr jedes Bild genau einmal, im ersten Bild der Seite danach', [third.filter(([n]) => n >= 0).map(([n]) => Math.round(n * STEPS)).join(), third.filter(([n]) => n >= 0).every(([n, now]) => now - n * BEAT > -0.001 && now - n * BEAT < FRAME + 0.001)], [Array.from({ length: 14 * STEPS }, (_, n) => n).join(), true]);
  check('Tanz, Hüter des Takts: mit Zwischenbildern nie zurück und nie schneller als gut eine halbe Bildlänge, auch bei unruhiger oder springender Uhr', [rising(thirdShaky), Math.min(...gaps(thirdShaky)) >= MIN_PART * PART - 0.001, rising(thirdBack), Math.min(...gaps(thirdBack)) >= MIN_PART * PART - 0.001, thirdShaky.filter(([n]) => n >= 0).length <= 36 * STEPS + 1, MIN_PART > 0.5 && MIN_PART < 0.9], [true, true, true, true, true, true]);
  // zeichnet der Bildschirm langsam oder ungerade zum Takt (20 bis 144 Bilder je Sekunde), fällt trotzdem kein Bild aus und keines kommt mehr als ein Bild des Bildschirms zu spät
  const rates = [144, 90, 60, 50, 32, 30, 24, 20];
  check('Tanz, Hüter des Takts: bei jedem üblichen Bildschirmtempo kommt jedes Zwischenbild, keines mehr als ein Bild des Bildschirms zu spät', rates.filter((rate) => { const seen = kept((now) => now / BEAT, 14, STEPS, 1000 / rate).filter(([n]) => n >= 0); return seen.length !== 14 * STEPS || !seen.every(([n, now]) => now - n * BEAT > -0.001 && now - n * BEAT < 1000 / rate + 0.001); }), []);
  const wild = wildParts()[0], mid = wild[0] + 4;
  check('Tanz: im vollen Beat bewegt sich jede Figurenart auf jedem Schlag', types.filter((type) => { const unit = first(type); for (let n = wild[0]; n + 1 < wild[1]; n++) if (look(danceAt(type, n, TRACK, unit)) === look(danceAt(type, n + 1, TRACK, unit))) return true; return false; }), []);
  check('Tanz: Bauer und König stehen auf jedem zweiten Schlag am Boden, dazwischen sind sie in der Luft', ['p', 'k'].map((type) => [0, 1, 2, 3].map((n) => danceAt(type, mid + n, TRACK, { ...first(type), off: 0 }).lift > 0)), [[true, false, true, false], [true, false, true, false]]);
  check('Tanz: Nachbarn tanzen versetzt – springt der eine, landet der daneben', [mid, mid + 1].map((beat) => ['a2', 'b2', 'c2'].map((square) => danceAt('p', beat, TRACK, plain(square)).lift > 0)), [[false, true, false], [true, false, true]]);
  check('Tanz: jede Figurenart hat ihren eigenen Schritt', new Set(types.map((type) => { const unit = { ...first(type), off: 0 }; return JSON.stringify([0, 1, 2, 3].map((n) => { const { x, y, lift, frame } = danceAt(type, mid + n, TRACK, unit); return [x.toFixed(2), y.toFixed(2), lift.toFixed(2), frame]; })); })).size, 6);
  check('Tanz: Weiss und Schwarz tanzen spiegelbildlich', ['b2', 'a7'].map((square) => Math.sign(danceAt('p', mid, TRACK, plain(square)).x)), [1, -1]);
  // Drehungen: zufällig, aber nie viele zugleich, nie im Schluss, und danach steht die Figur wieder aufrecht
  const turning = (plan, beat) => plan.filter((unit) => unit.spins.some(({ at, len }) => beat >= at && beat < at + len)).length;
  const most = (plan) => Math.max(...steps.map((beat) => turning(plan, beat))), spins = cast.flatMap((unit) => unit.spins);
  check('Tanz: es drehen sich Figuren, aber nie mehr als ein paar zugleich', [spins.length > 0, most(cast) <= SPINNERS, most(dancePlan(pieces.slice(0, 3), { seed: 3 })) <= 1], [true, true, true]);
  check('Tanz: Drehungen nur im vollen Beat, nie im Anlauf oder Schlusssprung', spins.filter(({ at, len }) => !Number.isInteger(at) || !wildParts().some(([from, to]) => at >= from && at + len <= to)), []);
  const rolls = cast.flatMap((unit) => unit.spins.filter(({ kind }) => kind === 'roll').map((spin) => ({ unit, spin })));
  check('Tanz: ein Überschlag geht Viertel um Viertel, je eines pro Schlag, danach steht die Figur wieder aufrecht', rolls.filter(({ unit, spin }) => { const turns = [0, 1, 2, 3].map((q) => key(unit.type, spin.at + q + 0.5, TRACK, unit).turn); return JSON.stringify(turns) !== JSON.stringify(spin.dir > 0 ? [1, 2, 3, 0] : [3, 2, 1, 0]); }).map(({ unit }) => unit.square), []);
  // mit Zwischenbildern dreht sich die Figur in gleichen Schritten einmal ganz herum, immer in dieselbe Richtung
  const around = ({ unit, spin }) => { const list = []; for (let j = 0; j <= 4 * STEPS; j++) list.push(danceAt(unit.type, spin.at - 1 + j / STEPS, TRACK, unit).turn); return list.slice(1).map((turn, j) => (((turn - list[j]) * spin.dir) % 4 + 4) % 4); };
  check('Tanz: im Überschlag dreht jedes Zwischenbild ein Sechstel-Viertel (15 Grad) weiter, einmal ganz herum', rolls.filter((roll) => !around(roll).every((part) => near(part, 1 / STEPS))).map(({ unit }) => unit.square), []);
  const tilted = (plan) => Math.max(...fine.map((beat) => plan.filter((unit) => danceAt(unit.type, beat, TRACK, unit).turn % 4 !== 0).length));
  check('Tanz: auch samt Ein- und Ausdrehen sind nie mehr als ein paar Figuren zugleich gedreht', [1, 2, 3, 11, 12, 99].map((seed) => tilted(dancePlan(pieces, { seed })) <= SPINNERS), Array(6).fill(true));
  check('Tanz: Turm und Dame überschlagen sich nur; wer sich um sich selbst dreht, schaut mit jedem Schlag in die andere Richtung', [
    cast.filter((unit) => 'rq'.includes(unit.type)).flatMap((unit) => unit.spins).every(({ kind }) => kind === 'roll'), rolls.length > 0,
    cast.flatMap((unit) => unit.spins.filter(({ kind }) => kind === 'twirl').map(({ at }) => [0, 1, 2, 3].map((q) => danceAt(unit.type, at + q, TRACK, unit).face * unit.home).join())).every((faces) => faces === '-1,1,-1,1'),
  ], [true, true, true]);
  const spinsOf = (seed) => JSON.stringify(dancePlan(pieces, { seed }).map((unit) => unit.spins));
  check('Tanz: derselbe Zufall gibt denselben Tanz, ein anderer andere Drehungen', [spinsOf(5) === spinsOf(5), spinsOf(5) === spinsOf(6)], [true, false]);
  check('Tanz: gedrehtes Brett, die Figuren schauen wie in Ruhe', [dancePlan(pieces, { flipped: false })[0].home, dancePlan(pieces, { flipped: true })[0].home], [-1, 1]);
  // ein Stück mit Vorspiel und einer Pause ohne Trommel: dort wird nur gewippt, vor dem Einsatz gehen alle in die Knie
  const other = { ...TRACK, bpm: 180, beats: 32, drop: 8, rests: [[16, 20]] }, pawn = first('p');
  check('Tanz: Abschnitte mit vollem Beat um Vorspiel und Pause herum', wildParts(other), [[8, 16], [20, 30]]);
  check('Tanz: im Vorspiel und in der Pause wippen die Figuren auf ihrem Feld', [2.5, 5.25, 17.5, 18.75].map((beat) => { const pose = danceAt('p', beat, other, pawn); return [pose.x, pose.y, pose.lift <= 0.05]; }), Array(4).fill([0, 0, true]));
  check('Tanz: auf dem letzten Schlag vor dem Einsatz gehen sie in die Knie', [7.5, 19.5].map((beat) => key('p', beat, other, pawn).lift), [0, 0]);
}
