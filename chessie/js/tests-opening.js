// Tests zum Info-Feld der Eröffnungen (opening-field.js, opening-info.js); läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { OPENING_INFO } from './opening-info.js';
import { OpeningField, infoOf, PARTS, SEEN, GLOW_PLIES } from './opening-field.js';
import { openingNames, openingOf, openingAt, openingSaid } from './openings.js';
import { SPOTS, glow, glowing } from './glow.js';
import { quiet, tell, told, onTale } from './talk.js';
import { OPENING_SHOW } from './opening-show.js';
import { OpeningStage, scenesOf } from './opening-stage.js';

export async function openingTests(check) {
  const names = Object.keys(OPENING_INFO), tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  check('Info-Feld: zu jeder Eröffnung aus openings.js gibt es genau einen Eintrag', [names.length, [...names].sort()], [85, openingNames().sort()]);
  check('Info-Feld: jeder Eintrag hat drei Abschnitte mit Text', names.filter((name) => PARTS.some((id) => typeof OPENING_INFO[name][id] !== 'string' || OPENING_INFO[name][id].length < 20)), []);
  check('Info-Feld: leise sind nur die fünf, die fast in jeder Partie vorkommen', names.filter((name) => OPENING_INFO[name].leise), ['Königsbauer-Eröffnung', 'Damenbauer-Eröffnung', 'Offenes Spiel', 'Königsspringerspiel', 'Dreispringerspiel']);
  check('Info-Feld: eigener Speicherschlüssel, den „Alles zurücksetzen“ erfasst', SEEN.startsWith('chessie-'), true);
  const chess = new Chess(), fens = [chess.fen()];
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'a6']) { chess.move(san); fens.push(chess.fen()); }
  check('Info-Feld: mit welchem Zug die Eröffnung erreicht war', [openingAt(fens).name, openingAt(fens).ply, openingAt(fens, 4).name, openingAt(fens, 4).ply, openingAt(fens, 0), openingAt(fens).name === openingOf(fens).name], ['Italienische Partie', 5, 'Königsspringerspiel', 3, null, true]);

  // eine Stimme, die auf Zuruf fertig wird: done(true) = zu Ende gesprochen, done(false) = still geblieben oder abgebrochen
  const stage = ({ voiced = true, stored = null } = {}) => {
    const spoken = [], data = new Map(stored ? [[SEEN, stored]] : []), room = { spoken, hushed: 0, done: null, voiced, data };
    room.field = new OpeningField({ voiced: () => room.voiced, who: () => 'Magnus', said: openingSaid, hush: () => { room.hushed++; }, store: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
      speak: (text) => new Promise((resolve) => { spoken.push(text); room.done = resolve; }) });
    return room;
  };
  const italian = infoOf('Italienische Partie'), piano = infoOf('Italienische Partie: Giuoco Piano');
  let room = stage(), { field } = room;
  check('Info-Feld: ohne Eröffnung kein Knopf', [field.view(), field.wantsGlow], [null, false]);
  field.update(italian, 5, 5);
  check('Info-Feld: Der Knopf erscheint mit dem Namen und leuchtet, das Feld bleibt zu', [field.view().name, field.view().ask, field.view().open, field.wantsGlow], ['Italienische Partie', 'Was ist das?', false, true]);
  field.update(italian, 5, 5 + GLOW_PLIES - 1);
  const still = field.wantsGlow;
  field.update(italian, 5, 5 + GLOW_PLIES);
  check('Info-Feld: Er leuchtet zwei Züge lang', [still, field.wantsGlow, field.view().name], [true, false, 'Italienische Partie']);
  check('Info-Feld: Ohne Klick wird nichts erzählt und nichts unterbrochen', [room.spoken, room.hushed, field.telling], [[], 0, false]);
  room = stage(); field = room.field;
  field.update(infoOf('Königsbauer-Eröffnung'), 1, 1);
  check('Info-Feld: Ein leiser Eintrag hat den Knopf, leuchtet aber nicht', [field.view().name, field.wantsGlow], ['Königsbauer-Eröffnung', false]);

  room = stage(); field = room.field;
  field.update(italian, 5, 5);
  field.toggle();
  const heard = [];
  for (let i = 0; i < 4; i++) { heard.push(field.view().part); room.done(true); await tick(); }
  check('Info-Feld: Der Klick öffnet das Feld und erzählt Name, was, woher, Tipp der Reihe nach', [room.spoken, heard], [[openingSaid(italian.name), italian.was, italian.woher, italian.tipp], ['name', 'was', 'woher', 'tipp']]);
  check('Info-Feld: fertig erzählt, das Feld bleibt offen', [field.telling, field.view().open, field.view().part, field.view().status, field.view().button, field.view().texts], [false, true, '', 'Fertig erzählt', 'again', [italian.was, italian.woher, italian.tipp]]);
  field.update(piano, 6, 6);
  check('Info-Feld: neue Eröffnung bei offenem Feld: Es bleibt, unten steht die neue', [field.view().name, field.view().newer, field.wantsGlow], [italian.name, piano.name, false]);
  field.update(piano, 6, 9);
  field.close();
  const fresh = [field.view().name, field.view().open, field.wantsGlow];
  field.update(piano, 6, 10);
  field.update(piano, 6, 11);
  check('Info-Feld: nach dem Schliessen zeigt der Knopf die neue und leuchtet ab dann zwei Züge', [fresh, field.wantsGlow], [[piano.name, false, true], false]);
  field.update(italian, 5, 5);
  check('Info-Feld: Was schon offen war, leuchtet nicht mehr und ist gemerkt', [field.wantsGlow, field.view().ask, JSON.parse(room.data.get(SEEN))], [false, 'Nochmals ansehen', [italian.name]]);
  check('Info-Feld: gemerkt bleibt es über das Neuladen', (() => { const next = stage({ stored: JSON.stringify([italian.name]) }).field; next.update(italian, 5, 5); return next.wantsGlow; })(), false);

  // quiet() und Ansagen (talk.js)
  room = stage(); field = room.field;
  onTale({ busy: () => field.telling, stop: () => field.stop() });
  field.update(italian, 5, 5);
  field.toggle();
  room.done(true);
  await tick();
  const before = [field.telling, field.view().part, field.view().status, field.view().button];
  tell('Lob, das verfallen darf.', 0.2, undefined, 2);
  const praised = [field.telling, told(['Lob, das verfallen darf.'])];
  const hushed = room.hushed;
  quiet();
  check('Info-Feld: Ein Lob oder ein Name fällt weg, solange erzählt wird', praised, [true, false]);
  check('Info-Feld: quiet() beendet die Erzählung sofort, das Feld bleibt offen', [before, field.telling, room.hushed > hushed, field.view().open, field.view().part, field.view().button], [[true, 'was', 'Magnus erzählt …', 'stop'], false, true, true, '', 'again']);
  room.done(false);
  await tick();
  check('Info-Feld: Danach kommt kein weiterer Abschnitt', [room.spoken.length, field.telling], [2, false]);
  field.tell();
  field.update(italian, 5, 4);
  check('Info-Feld: Zug zurück schliesst das Feld und stoppt die Stimme', [field.view().open, field.telling], [false, false]);
  field.update(null, 0, 0);
  check('Info-Feld: neue Partie: Der Knopf ist weg', field.view(), null);
  onTale(null);

  room = stage({ voiced: false }); field = room.field;
  field.update(italian, 5, 5);
  field.toggle();
  check('Info-Feld: stumm zeigt es nur den Text, ohne „erzählt“ und ohne Knopf zum Stoppen', [field.view().open, field.view().texts.length, field.view().status, field.view().button, field.telling, room.spoken], [true, 3, '', '', false, []]);
  room = stage(); field = room.field;
  field.update(italian, 5, 5);
  field.toggle();
  room.done(false);
  await tick();
  check('Info-Feld: Lässt sich die Aufnahme nicht laden, bleibt nur der Text stehen', [field.view().open, field.telling, field.view().part, field.view().status, room.spoken.length], [true, false, '', '', 1]);

  const knob = () => { const on = new Set(); return { on, classList: { add: (name) => on.add(name), remove: (name) => on.delete(name) }, style: { setProperty() {} }, contains: () => false }; };
  const fresher = knob(), opening = knob();
  glow('opening', opening, { key: 'Italienische Partie|5' });
  const alone = glowing();
  glow('fresh', fresher, { key: 'e2e4' });
  check('Leuchten: Die Eröffnung steht zuhinterst, alles andere geht vor', [SPOTS.at(-1), alone, glowing(), opening.on.has('glow')], ['opening', 'opening', 'fresh', false]);
  glow('fresh', null);
  glow('opening', null);

  // ---------- Vorführung auf dem Brett (opening-stage.js, opening-show.js) ----------
  const men = (chess) => chess.board().flat().filter(Boolean).map((p) => p.square + p.color + p.type).sort().join(), menOf = (step) => [...step.men].map(([square, man]) => square + man.color + man.type).sort().join();
  const every = (test) => names.flatMap((name) => ['was', 'woher', 'tipp'].flatMap((part) => scenesOf(name)[part].flatMap((scene, i, all) => (test(scene, all[i + 1], name, part) ? [] : [`${name} ${part} ${i}`]))));
  check('Vorführung: zu jeder Eröffnung gibt es eine', Object.keys(OPENING_SHOW).sort(), [...names].sort());
  check('Vorführung: Sie endet in der Stellung, an der Chessie die Eröffnung erkennt', names.filter((name) => {
    const game = new Chess(), seen = [game.fen()];
    for (const move of OPENING_SHOW[name].line.split(' ')) { game.move({ from: move.slice(0, 2), to: move.slice(2, 4) }); seen.push(game.fen()); }
    return openingOf(seen)?.name !== name || menOf(scenesOf(name).line.at(-1)) !== men(game);
  }), []);
  check('Vorführung: „was“ zeigt die Züge bis zur fertigen Eröffnung', names.filter((name) => { const { line, from, was } = scenesOf(name), end = menOf(line.at(-1)); return from < line.length - 1 && !was.some(({ steps }) => steps.some((step) => menOf(step) === end)); }), []);
  // jeder Zug ist einer: spielt ihn mit chess.js nach; setzt eine Seite aus, ist die andere noch einmal dran
  check('Vorführung: Jeder Zug ist erlaubt, Schach und Matt stimmen', names.flatMap((name) => ['was', 'woher', 'tipp'].filter((part) => {
    const { line, from } = scenesOf(name);
    let now = line[part === 'was' ? from : line.length - 1];
    return scenesOf(name)[part].some(({ steps }) => steps.some((step) => {
      const before = now;
      now = step;
      if (step.jump) return false;
      const fen = (turn) => { const game = new Chess(); game.clear(); for (const [square, man] of before.men) game.put({ ...man }, square); const home = (king, rook) => before.men.get(king)?.type === 'k' && before.men.get(rook)?.type === 'r'; return `${game.fen().split(' ')[0]} ${turn} ${[home('e1', 'h1') && 'K', home('e1', 'a1') && 'Q', home('e8', 'h8') && 'k', home('e8', 'a8') && 'q'].filter(Boolean).join('') || '-'} - 0 1`; };
      try { const game = new Chess(fen(before.men.get(step.last[0]).color)); game.move({ from: step.last[0], to: step.last[1] }); return men(game) !== menOf(step) || game.inCheck() !== Boolean(step.check) || game.isCheckmate() !== Boolean(step.mate); } catch { return true; }
    }));
  }).map((part) => `${name} ${part}`)), []);
  check('Vorführung: Jeder Pfeil geht von einer Figur aus, jedes Feld liegt auf dem Brett', names.flatMap((name) => ['was', 'woher', 'tipp'].filter((part) => {
    const { line, from } = scenesOf(name);
    let now = line[part === 'was' ? from : line.length - 1];
    return scenesOf(name)[part].some(({ steps, marks }) => { now = steps.at(-1) || now; return marks.some(({ sort, a, b }) => (b ? !now.men.has(a) || !/^[a-h][1-8]$/.test(b) || a === b : sort === '|' ? !/^[a-h]+$/.test(a) : !/^[a-h][1-8]$/.test(a))); });
  }).map((part) => `${name} ${part}`)), []);
  check('Vorführung: Die Zeitpunkte steigen, bei beiden Stimmen', every(({ at }, next) => at.every((time, i) => time >= 0 && (!next || next.at[i] >= time))), []);

  // Brett und Schild ohne Seite: merkt sich nur, was darauf steht
  const stand = ({ free = true } = {}) => {
    const board = { pieces: new Map([['a1', { color: 'w', type: 'k' }]]), marks: { last: ['a2', 'a1'], hint: ['a1'] }, shownFen: 'Partie', arrows: [], flipped: false, svg: { parentElement: null }, settle() {}, setArrows(arrows) { this.arrows = arrows; },
      setPosition([list], { onLand, ...marks }) { this.pieces = new Map(list.map(({ square, color, type }) => [square, { color, type }])); this.marks = marks; onLand?.(); } };
    const log = [], show = new OpeningStage({ board: () => board, free: () => free, onBegin: () => log.push('begin'), onEnd: () => log.push('end') });
    show.open = () => {}; show.fill = (square, cls) => log.push(`${cls} ${square}`); show.beam = (a, b, cls) => log.push(`${cls} ${a}${b}`); show.cross = (square) => log.push(`kreuz ${square}`);
    return { board, log, show };
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let { board, log, show } = stand();
  show.begin('Italienische Partie');
  show.part('was');
  await wait(5);
  const first = [board.pieces.has('c4'), board.pieces.get('c6')?.type, board.shownFen === 'Partie'];
  show.clock = () => 3.5;
  await wait(600);
  check('Vorführung: Vor der Stimme steht die Stellung davor, zum Wort kommen Zug und Pfeil', [first, board.pieces.get('c4')?.type, board.marks.last, log], [[false, 'n', false], 'b', ['f1', 'c4'], ['begin', 'stage-goal hit f7', 'stage hit c4f7']]);
  show.end();
  check('Vorführung: Danach steht die Partie wieder da, samt dem letzten Zug', [[...board.pieces.keys()], board.marks.last, board.shownFen, show.on, log.at(-1)], [['a1'], ['a2', 'a1'], 'Partie', false, 'end']);
  show.part('tipp');
  await show.settled();
  check('Vorführung: beendet zeigt sie nichts mehr', board.shownFen, 'Partie');
  ({ board, log, show } = stand());
  show.begin('Italienische Partie');
  board.shownFen = 'Erklärtafel';
  show.part('was');
  await show.settled();
  check('Vorführung: Nimmt die Erklärtafel das Brett, gibt sie es ohne Zurückstellen her', [show.on, board.shownFen, log], [false, 'Erklärtafel', ['begin', 'end']]);
  // Ton bleibt aus oder steht: Die Partie bekommt das Brett zurück
  const patient = async (clock) => { const it = stand(); it.show.patience = { start: 300, stall: 300 }; it.show.begin('Italienische Partie'); it.show.part('was'); it.show.clock = clock; await wait(250); const still = it.show.on; await wait(650); const ended = !it.show.on; it.show.end(); return [still, ended, it.board.shownFen]; };
  const since = performance.now();
  check('Vorführung: Kommt kein Ton, steht er, läuft er', await Promise.all([null, () => 1.2, () => (performance.now() - since) / 1000].map(patient)), [[true, true, 'Partie'], [true, true, 'Partie'], [true, false, 'Partie']]);
  ({ show } = stand({ free: false }));
  show.begin('Italienische Partie');
  check('Vorführung: Ist das Brett gerade nicht frei, bleibt sie weg', show.on, false);

  // Feld und Vorführung zusammen
  const calls = [], fake = { on: false, begin() { this.on = true; calls.push('begin'); }, part(id) { calls.push(id); }, async settled() {}, async finish() { this.on = false; calls.push('finish'); }, end() { if (this.on) calls.push('end'); this.on = false; }, pace: async (id) => { calls.push(`still ${id}`); return true; } };
  room = stage(); field = room.field; field.stage = fake;
  field.update(italian, 5, 5);
  field.toggle();
  for (let i = 0; i < 4; i++) { room.done(true); await tick(); }
  await tick();
  check('Info-Feld: Das Brett zeigt jeden Abschnitt mit und gibt am Schluss die Partie zurück', [calls, field.view().status], [['begin', 'name', 'was', 'woher', 'tipp', 'finish'], 'Fertig erzählt']);
  calls.length = 0;
  field.tell();
  room.done(true);
  await tick();
  field.stop();
  check('Info-Feld: Stimme stoppen beendet auch die Vorführung', [calls, field.telling], [['begin', 'name', 'was', 'end'], false]);
  calls.length = 0;
  field.tell();
  fake.on = false;                                          // Klick aufs Brett
  room.done(true);
  await tick();
  check('Info-Feld: Nach einem Klick aufs Brett erzählt die Stimme weiter', [field.telling, field.view().part, room.spoken.at(-1)], [true, 'was', italian.was]);
  field.stop();
  // die Stimme kommt erst mitten in einer stummen Vorführung dazu (Liste der Aufnahmen lädt noch): Das Feld bleibt dabei
  let ready = false;
  room = stage(); field = room.field; field.voiced = () => ready; field.stage = { ...fake, pace: () => new Promise(() => {}) };
  field.update(italian, 5, 5);
  field.toggle();
  ready = true;
  check('Info-Feld: Eine stumme Vorführung bleibt eine, auch wenn die Stimme jetzt bereit ist', [field.view().status, field.view().voiced], ['Das Brett zeigt es vor', false]);
  field.stop();
  check('Info-Feld: danach bietet es die Stimme an', [field.view().voiced, field.view().button], [true, 'again']);
  // Klick aufs Brett ohne Stimme, während der Name läuft
  room = stage({ voiced: false }); field = room.field; field.stage = { ...fake, on: false, pace: async () => { field.stage.on = false; return true; } };
  field.update(italian, 5, 5);
  field.toggle();
  await tick();
  check('Info-Feld: Ohne Stimme ist mit einem Klick aufs Brett alles zu Ende', [field.telling, field.view().status, field.view().button], [false, '', 'again']);
  calls.length = 0;
  room = stage({ voiced: false }); field = room.field; field.stage = fake;
  field.update(italian, 5, 5);
  field.toggle();
  const quietly = [field.view().status, field.view().button];
  await wait(20);
  check('Info-Feld: Ohne Stimme zeigt es das Brett trotzdem vor', [quietly, calls, room.spoken, room.hushed, field.view().status, field.view().button], [['Das Brett zeigt es vor', 'stop'], ['begin', 'name', 'still name', 'was', 'still was', 'woher', 'still woher', 'tipp', 'still tipp', 'finish'], [], 0, '', 'again']);
}
