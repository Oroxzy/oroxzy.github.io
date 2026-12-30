// Tests zu relations.js und relation-words.js („Angriff und Deckung zeigen“); läuft in tests-core.js mit.
// Der Abgleich mit chess.js in zufälligen Stellungen steht in tools/figuren-abgleich.mjs
import { Chess } from '../vendor/chess.js/chess.js';
import { relations, landing } from './relations.js';
import { relationWords, landingWords } from './relation-words.js';
import { RelationMemo, KEPT } from './relation-memo.js';
import { HoverView, ICONS, outline, paceOf, RUSH, REST_MS } from './hover-view.js';

export function relationsTests(checkAll) {
  const check = (name, got, want) => checkAll(`Angriff und Deckung: ${name}`, got, want);
  const open = (fen) => new Chess(fen, { skipValidation: true }), at = (list) => list.map(({ square }) => square).sort();
  const r = (fen, square) => relations(open(fen), square), l = (fen, from, to) => landing(open(fen), from, to);
  const words = (fen, square) => relationWords(r(fen, square), 'w'), row = (fen, square, kind) => words(fen, square).rows.filter((one) => one.kind === kind).map(({ label, text }) => `${label}: ${text}`);
  const START = new Chess().fen();

  let x = r(START, 'e2');
  check('Bauer am Anfang geht ein oder zwei Felder', x.moves.sort(), ['e3', 'e4']);
  check('Bauer schlägt schräg, dort steht niemand', x.aims.sort(), ['d3', 'f3']);
  check('Bauer e2 ist vierfach gedeckt, niemand greift an', [at(x.defenders), x.attackers, x.level], [['d1', 'e1', 'f1', 'g1'], [], 'none']);
  check('Randbauer hat nur ein schräges Feld', r(START, 'a2').aims, ['b3']);
  check('Turm h1 deckt Springer und Bauer', at(r(START, 'h1').guards), ['g1', 'h2']);
  check('auf einem leeren Feld ist nichts', r(START, 'e4'), null);

  // Bauern: gerade ziehen, schräg schlagen
  x = r('4k3/8/8/3p1p2/4P3/8/8/4K3 w - - 0 1', 'e4');
  check('Bauer zieht gerade und schlägt schräg, zwei Bauern greifen ihn an', [x.moves, at(x.takes), at(x.attackers), x.level], [['e5'], ['d5', 'f5'], ['d5', 'f5'], 'free']);
  x = r('4k3/8/8/4p3/4P3/8/8/4K3 w - - 0 1', 'e4');
  check('blockierter Bauer: kein Zug, kein Schlagen, kein Angreifer', [x.moves, x.takes, x.attackers, x.idle], [[], [], [], null]);

  // Fesselung
  check('Springer zwischen Läufer und König ist gefesselt', r('4k3/8/8/8/1b6/2N5/8/4K3 w - - 0 1', 'c3').pin, { by: 'b4', type: 'b', king: 'e1' });
  check('zwei Figuren dazwischen: keine Fesselung', r('4k3/8/8/8/1b6/2N5/3P4/4K3 w - - 0 1', 'c3').pin, null);
  x = r('4r1k1/8/8/8/8/3p4/4N3/4K3 w - - 0 1', 'e2');
  check('gefesselter Springer: kein Zug, zwei Angreifer, der König darf nicht zurückschlagen', [x.moves, x.idle, x.pin?.by, at(x.attackers), x.defenders, x.level], [[], 'exposed', 'e8', ['d3', 'e8'], [], 'free']);
  x = r('4r1k1/8/8/8/4R3/8/8/4K3 w - - 0 1', 'e4');
  check('gefesselter Turm darf auf der Linie ziehen und den Fessler schlagen', [x.moves.sort(), x.takes.map(({ to }) => to), x.pin?.by], [['e2', 'e3', 'e5', 'e6', 'e7'], ['e8'], 'e8']);
  check('ein gefesselter Springer greift nicht an', r('4k3/4n3/8/3P4/8/8/8/4RK2 w - - 0 1', 'd5').attackers, []);
  x = r('4r1k1/8/8/2b5/3P4/8/4N3/4K3 w - - 0 1', 'd4');
  check('ein gefesselter Springer deckt nicht', [x.defenders, at(x.heldDefenders), x.level], [[], ['e2'], 'free']);
  check('der König deckt die Dame', at(r('4k3/4r3/8/8/8/8/3Q4/4K3 w - - 0 1', 'd2').defenders), ['e1']);

  // verdeckte Deckung: Der Turm hinter dem Angreifer schlägt zurück
  x = r('6k1/8/8/P7/r7/8/8/R5K1 w - - 0 1', 'a5');
  check('Turm a1 deckt a5 hinter dem Angreifer a4, und er sagt dasselbe', [at(x.attackers), at(x.defenders), x.level, at(r('6k1/8/8/P7/r7/8/8/R5K1 w - - 0 1', 'a1').guards)], [['a4'], ['a1'], 'covered', ['a5']]);
  x = r('7k/8/2p5/3Q4/4P3/8/8/6K1 w - - 0 1', 'd5');
  check('Dame gedeckt, aber ein Bauer greift an', [at(x.attackers), at(x.defenders), x.level], [['c6'], ['e4'], 'cheaper']);
  // Beim Zurückschlagen zählt jede Figur, nicht nur die billigste
  check('Turm nach d4: Läufer schlägt, Läufer schlägt zurück, das kostet zwei Punkte', l('1r1kb2r/6b1/6Nn/ppPp1p1p/2P1pP1p/P2RB1PN/4K1R1/2Q2B2 w - - 0 1', 'd3', 'd4').net, -2);

  // König
  x = r('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', 'e1');
  check('König im Schach: ein Angreifer, niemand deckt, er kann ihn schlagen', [at(x.attackers), x.defenders, x.takes.map(({ to, free }) => [to, free])], [['e2'], [], [['e2', true]]]);
  x = r('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', 'e2');
  check('der schachbietende Turm muss warten, der König greift ihn an', [x.hold, x.moves, at(x.attackers), x.level], [true, [], ['e1'], 'free']);
  check('einen gedeckten Turm darf der König nicht schlagen', r('4k3/8/8/8/8/3b4/4r3/4K3 w - - 0 1', 'e2').attackers, []);
  check('auch eine gefesselte Figur gibt Schach', at(r('3qk3/8/8/8/8/4n3/6K1/4R3 w - - 0 1', 'g2').attackers), ['e3']);
  x = r('4k3/8/8/8/8/8/3qr3/4K2R w K - 0 1', 'h1');
  check('Matt: niemand zieht mehr', [x.moves, x.takes], [[], []]);

  // Rochade, im Vorbeigehen, Umwandlung
  check('Rochade ist ein Zug des Königs, aber nicht über ein bewachtes Feld', ['4k3/8/8/8/8/8/8/4K2R w K - 0 1', '4kr2/8/8/8/8/8/8/4K2R w K - 0 1'].map((fen) => r(fen, 'e1').moves.includes('g1')), [true, false]);
  const EP = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
  x = r(EP, 'e5');
  check('im Vorbeigehen: Zielfeld d6, geschlagen wird d5, f6 bleibt leer', [x.takes, x.aims], [[{ to: 'd6', square: 'd5', type: 'p', free: true }], ['f6']]);
  check('im Vorbeigehen: Der andere Bauer ist angegriffen', [at(r(EP, 'd5').attackers), r(EP, 'd5').level], [['e5'], 'free']);
  x = r('1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7');
  check('Umwandlung: jedes Feld einmal', [x.moves, x.takes.map(({ to }) => to)], [['a8'], ['b8']]);
  x = r('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd5');
  check('fremder Springer: seine Züge, wäre er dran', [x.turn, x.moves.length, at(x.attackers), x.level], [false, 8, ['d1'], 'free']);

  // Zielfeld
  check('Zielfeld: ein Bauer schlägt', l('4k3/8/2p5/8/8/4N3/8/4K3 w - - 0 1', 'e3', 'd5').takers, [{ square: 'c6', type: 'p', free: true }]);
  check('Zielfeld: gedeckt, aber weniger wert; sicher', [l('4k3/8/2p5/8/4P3/4N3/8/4K3 w - - 0 1', 'e3', 'd5').level, l('4k3/8/2p5/8/8/4N3/8/4K3 w - - 0 1', 'e3', 'f5').level], ['cheaper', 'none']);
  check('Zielfeld: kein erlaubter Zug', l('4k3/8/2p5/8/8/4N3/8/4K3 w - - 0 1', 'e3', 'e4'), null);
  check('Zielfeld: Doppelschritt, im Vorbeigehen geschlagen', l('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'e2', 'e4').takers, [{ square: 'd4', type: 'p', free: true }]);
  check('Zielfeld: matt', l('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1', 'd8').mate, true);

  // Gedächtnis: einmal je Stellung für alle Figuren, in Stücken, und danach dasselbe Ergebnis wie frisch gerechnet
  {
    let game = open('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 w kq - 6 5'), time = 0, moving = false;
    const jobs = [], memo = new RelationMemo({ chess: () => game, busy: () => moving, later: (run) => jobs.push(run), cancel: () => { jobs.length = 0; }, clock: () => (time += 3) });
    const run = (limit = 999) => { let n = 0; while (jobs.length && n < limit) { jobs.shift()(); n++; } return n; }, first = game.fen(), squares = game.board().flat().filter(Boolean).map(({ square }) => square);
    memo.warm();
    moving = true; run(3); const during = memo.here.pieces.size; moving = false;
    run(1); const slice = memo.here.pieces.size; run();
    check('Gedächtnis: Solange ein Zug läuft, wird nicht gerechnet, danach in kleinen Stücken alle Figuren', [during, slice > 0 && slice < 5, memo.here.pieces.size, jobs.length], [0, true, 32, 0]);
    check('Gedächtnis: dasselbe wie frisch gerechnet, und beim zweiten Mal nichts Neues', [squares.every((square) => JSON.stringify(memo.piece(square)) === JSON.stringify(relations(game, square))), memo.piece('f3') === memo.piece('f3')], [true, true]);
    memo.aim('f3'); run();
    check('Gedächtnis: Zielfelder der gewählten Figur im Voraus', [[...memo.here.lands.keys()].sort().join(' '), JSON.stringify(memo.landing('f3', 'g5')) === JSON.stringify(landing(game, 'f3', 'g5'))], [[...r(first, 'f3').moves, ...r(first, 'f3').takes.map(({ to }) => to)].map((to) => `f3${to}`).sort().join(' '), true]);
    const old = memo.piece('e4');
    game.move('d3'); memo.warm(); run();
    const after = [memo.piece('d3')?.type, memo.piece('d2'), memo.piece('e4').defenders.some(({ square }) => square === 'd3')];
    game.undo(); memo.warm();
    check('Gedächtnis: nach einem Zug neu, zurück ist alles noch da', [...after, memo.piece('e4') === old, jobs.length], ['p', null, true, true, 0]);
    // dieselbe FEN, einmal durch dreimalige Wiederholung zu Ende (kein Zug mehr), einmal nicht
    const play = (line) => { game = new Chess(); for (const move of line.split(' ')) game.move(move); return [game.fen(), memo.piece('e2').moves.length]; };
    const drawn = play('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'), other = play('Nf3 Nf6 Nd4 Nd5 Nf3 Nf6 Ng1 Ng8');
    check('Gedächtnis: gleiche FEN, andere Zugfolge: Nach einem Remis durch Wiederholung zieht niemand, sonst schon', [drawn[0] === other[0], drawn[1], other[1]], [true, 0, 2]);
    for (let n = 1; n < 40; n++) { game = open(`4k3/8/8/8/8/8/8/4K3 w - - 0 ${n}`); memo.warm(); run(); }
    check('Gedächtnis: höchstens so viele Stellungen, die älteste fällt weg', [memo.kept.size, memo.kept.has(first)], [KEPT, false]);
  }

  // Tempo der Maus: sofort zeigen, ausser sie fliegt vorbei
  const ride = (fields) => [0, 16, 32, 48].map((at) => ({ x: fields * at / 1000, y: 0, at }));
  check('Maus: Beim Ankommen und beim langsamen Fahren (8 Felder je Sekunde) wird sofort gezeigt, beim Vorbeifliegen (20) nicht',
    [[], ride(8).slice(0, 1), ride(8), ride(20)].map((trail) => paceOf(trail) < RUSH), [true, true, true, false]);
  const now = performance.now(), view = (square, rests) => { const one = Object.assign(Object.create(HoverView.prototype), { rested: null, spot: { at: now - rests }, shown: { square, source: 'hover' }, board: () => ({ pieces: new Map([['c6', 1]]) }) }); one.settle(now); return one.anchor; };
  check('Maus: Die Tafel kehrt zur Figur zurück, auf der die Maus geruht hat, nicht zu einer gestreiften und nicht zu einer, die nicht mehr dasteht', [view('c6', REST_MS), view('c6', REST_MS - 20), view('d6', REST_MS)], ['c6', null, null]);

  // Sätze
  const W = (fen, square) => { const { verdict, why } = words(fen, square); return [verdict.label, verdict.sign, verdict.tone, verdict.text, why]; };
  check('Satz: deine Figur steht umsonst da', W('4k3/8/8/3p1p2/4N3/8/8/4K3 w - - 0 1', 'e4'), ['Vorsicht', 'care', 'bad', 'Der Bauer auf d5 könnte ihn schlagen, und du kannst nicht zurückschlagen.', '']);
  check('Satz: deine Dame ist gedeckt, der Angreifer weniger wert', W('7k/8/2p5/3Q4/4P3/8/8/6K1 w - - 0 1', 'd5'), ['Vorsicht', 'care', 'warn', 'Sie ist zwar gedeckt, aber der Angreifer ist weniger wert.', '']);
  check('Satz: gefesselt', W('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1', 'e2'), ['Gedeckt', 'covered', 'warn', 'Er ist angegriffen, aber du könntest zurückschlagen.', 'Er ist gefesselt: Ginge er weg, stünde dein König im Schach.']);
  check('Satz: gefesselt, während dein König oder der gegnerische im Schach steht', [W('1n2kbnr/4r1pp/2p5/1B3p1P/p4N2/2P5/1P1P1PP1/1NBQK3 w k - 1 15', 'c6').at(-1), W('1nbqk3/1p1p1pp1/2p5/P4n2/1b3P1p/2P5/4R1PP/1N2KBNR b K - 1 15', 'c3').at(-1), W('4r1k1/8/8/8/4N2q/8/8/4K3 w - - 0 1', 'e4').at(-1)], ['Der Bauer ist gefesselt: Er steht zwischen deinem Läufer auf b5 und dem gegnerischen König.', 'Der Gegner steht im Schach und muss zuerst antworten. Der Bauer ist gefesselt: Er steht zwischen dem gegnerischen Läufer auf b4 und deinem König.', 'Dein König steht im Schach, und diese Figur kann ihm gerade nicht helfen. Der Springer ist gefesselt: Er steht zwischen dem gegnerischen Turm auf e8 und deinem König.']);
  check('Zeilen: gefesselte Figuren schlagen und decken nicht wirklich', [row('4r1k1/8/8/2b5/3P4/8/4N3/4K3 w - - 0 1', 'd4', 'held'), row('4k3/8/8/3p4/1b6/2N5/8/4K3 w - - 0 1', 'd5', 'held')], [['gefesselt: Springer e2 kann ihn nicht decken'], ['gefesselt: Springer c3 kann ihn nicht schlagen']]);
  check('Zeilen: Deckung nur beim Schlagen im Vorbeigehen', [row('rnbqkbnr/pp1ppppp/8/2pP4/8/8/PPP1PPPP/RNBQKBNR w KQkq c6 0 3', 'c5', 'defender'), row('rnbqkbnr/ppp2ppp/8/3pP3/8/8/PPP2PPP/RNBQKBNR w KQkq d6 0 4', 'd5', 'defender')], [['gedeckt von: Bauer b7, Bauer d7, Springer b8 (nur beim Schlagen im Vorbeigehen)'], ['gedeckt von: Dame d8, beim Schlagen im Vorbeigehen auch Bauer c7, Läufer f8']]);
  check('Zeilen: Ohne Deckung steht „niemandem“ da, beim König keine Zeile', [row('4k3/8/8/8/4N3/8/8/K7 w - - 0 1', 'e4', 'defender'), row('4k3/8/8/8/4N3/8/8/K7 w - - 0 1', 'a1', 'defender')], [['gedeckt von: niemandem'], []]);
  const V = (fen, from, to) => { const { title, label, sign, text } = landingWords(l(fen, from, to)); return [title, label, sign, text]; };
  check('Zielfeld in Worten: Rochade, Matt, Umwandlung, Schlagen ohne Antwort', [V('4k3/8/8/8/8/8/6PP/4K2R w K - 0 1', 'e1', 'g1'), V('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1', 'd8'), V('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7', 'b8'), V('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5')], [
    ['Rochade: König nach g1', 'Feld sicher', 'safe', 'Der Turm springt mit. Niemand greift deinen König dort an.'],
    ['Turm nach d8', 'Matt', 'safe', 'Das ist matt. Damit gewinnst du die Partie.'],
    ['Bauer nach b8, wird zur Dame', 'Feld sicher', 'safe', 'Dein Bauer wird zur Dame. Dort kann sie niemand schlagen. Das gibt Schach.'],
    ['Bauer nach d5', 'Ungedeckt', 'open', 'Du schlägst den Springer, und niemand schlägt zurück.'],
  ]);

  // Zeichen auf dem Brett (hover-view.js ICONS): glatte Formen im Raster. Die Platzrechnung (Kästchen, Spitzen, Klötze) rechnet mit w und h
  check('Zeichen: jedes braucht so viel Platz wie bisher', Object.entries(ICONS).map(([name, { w, h }]) => `${name} ${w}×${h}`).join(', '),
    'sword 12×12, shield 11×12, outline 11×12, chain 15×8, safe 12×10, covered 11×12, open 13×14, swap 14×14, care 13×12');
  // Ausdehnung eines Pfads samt halber Strichbreite; Bögen (Kette): Halbkreise, also Mitte ± Halbachsen
  const reach = (d, half) => {
    const xs = [], ys = [];
    let x = 0, y = 0;
    for (const [, sign, rest] of d.matchAll(/([MLHVQaZ])([^MLHVQaZ]*)/g)) {
      const n = (rest.match(/-?\d*\.?\d+/g) || []).map(Number);
      if (sign === 'H') x = n[0]; else if (sign === 'V') y = n[0];
      else if (sign === 'a') { const mx = x + n[5] / 2, my = y + n[6] / 2; xs.push(mx - n[0], mx + n[0]); ys.push(my - n[1], my + n[1]); x += n[5]; y += n[6]; }
      else for (let i = 0; i + 1 < n.length; i += 2) { [x, y] = [n[i], n[i + 1]]; xs.push(x); ys.push(y); }
      xs.push(x); ys.push(y);
    }
    return [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half];
  };
  check('Zeichen: Mit dem dunklen Rand (eine Einheit) ragt keine Form aus ihrem Platz', Object.entries(ICONS).filter(([, { w, h, parts }]) => parts.some(([tone, d, width = 0]) => {
    const [x0, y0, x1, y1] = reach(d, width / 2 + (tone[0] === '+' ? 0 : 1));
    return x0 < -0.05 || y0 < -0.05 || x1 > w + 0.05 || y1 > h + 0.05;
  })).map(([name]) => name), []);
  check('Zeichen: zuerst der Rand, dann die Farben; jede Linie liegt auf einem Rand, der zwei Einheiten breiter ist', Object.keys(ICONS).filter((name) => {
    const { nodes } = outline(name), edges = nodes.filter(([cls]) => cls.startsWith('hv-edge')), tones = nodes.filter(([cls]) => cls.startsWith('hv-c-'));
    const lines = ICONS[name].parts.filter(([tone, , width]) => width && tone[0] !== '+');
    return !edges.length || nodes.indexOf(tones[0]) < edges.length || edges.length + tones.length !== nodes.length || lines.some(([, d, width]) => !edges.some(([, at, wide]) => at === d && wide === width + 2));
  }), []);
  check('Zeichen: Zu jedem Urteil gibt es eines', ['safe', 'covered', 'care', 'open', 'swap'].filter((sign) => !ICONS[sign]), []);
}
