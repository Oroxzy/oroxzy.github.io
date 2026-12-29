// Selbsttest der reinen Rechenteile (ohne Brett und Engine). Läuft in tests.html und mit node tools/run-tests.mjs.
import { Chess } from '../vendor/chess.js/chess.js';
import { germanSan, findTypedMove, winChance, scoreText, scoreWords, gradeMove, pickMove, ratePromotions, queenFirst, promotionReason, LEVELS, flip, forWhite, forSide } from './judge.js';
import { allPhrases, movePhrase, gradePhrases, gainPhrase, attackPhrase, protectPhrase, LEADS, TAILS, OTHERS, WHY, THEIRS } from './phrases.js';
import { Variety } from './variety.js';
import { resultOf, eventOf } from './notice.js';
import { reasons, stopsMate, mateAnswer, parries, nullMoveFen, isHanging, captureGain, materialGain, lineText, explainMove, varyStarts, explainThreat, explainMistake } from './explain.js';
import { parseInfo, finalLines, Engine } from './engine.js';
import { measure, SOUNDS } from './sound.js';
import { encodeGame, decodeGame, readPosition, cleanStart, START_FEN } from './game.js';
import { planMotion, motionTiming, layered } from './board.js';
import { noticeTests } from './tests-notice.js';
import { whyTests } from './tests-why.js';
import { endgameTests } from './tests-endgame.js';
import { coachTests } from './tests-coach.js';
import { adviceTests } from './tests-advice.js';
import { lessonTests } from './tests-lessons.js';
import { glowTests } from './tests-glow.js';
import { keysTests } from './tests-keys.js';
import { openingTests } from './tests-opening.js';
import { danceTests } from './tests-dance.js';
import { SALUTE, SOLO, AIM, aimRow } from './salute.js';
import { saluteTests } from './tests-salute.js';
import { notebookTests } from './tests-notebook.js';
import { fullscreenTests } from './tests-fullscreen.js';
import { recallTests } from './tests-recall.js';
import { relationsTests } from './tests-relations.js';
import { joined, levels } from './voice.js';
import { VOICES } from './voices.js';
import { openingTable, openingOf } from './openings.js';
import { UNIT, SHEET, ANIM, LIMIT, DOWN, unitRow, idleFrame, idleShare, breathFrame, IDLE_PARTS, IDLE_FADE, squareSeed, animFrame, facing, homeFacing, planScene, actorAt, victimAt, mateAt, CHEER, CHEER_REST, cheerPlan, cheerAt, WEEP, PUDDLE, weepPeriod, weepPlan, weepAt, puddleAt } from './units.js';
import { snowing, onLight, makeFlake, fall, place, KINDS, BOARD, COUNT } from './snow.js';
import { emptyGame, seatFor, checkMove, canResign, CODE, ALPHABET } from './room-rules.js';
import { codeIn } from './online.js';
import { resignResult } from './notice.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export async function runTests() {
  const results = [];
  const check = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    results.push({ name, ok, got, want });
  };
  const kinds = (fen, uci, extra) => reasons(fen, uci, extra).map((r) => r.kind);
  const has = (name, fen, uci, kind, extra) => check(name, kinds(fen, uci, extra).includes(kind), true);
  const hasNot = (name, fen, uci, kind, extra) => check(name, kinds(fen, uci, extra).includes(kind), false);

  // Schreibweise
  const order = (...arrows) => layered(arrows.map((arrow) => ({ from: arrow.slice(0, 2), to: arrow.slice(2) }))).map(({ to, side }) => (side < 0 ? '-' : '') + to);
  check('Pfeile: der beste zuletzt (oben)', order('h5e5', 'e2e4', 'g1f3'), ['f3', 'e4', 'e5']);
  check('Pfeile: in dieselbe Richtung biegt sich der schwächere weg, der kürzere liegt über dem längeren', [order('h5e2', 'h5f3'), order('h5f3', 'h5e2'), order('g1f3', 'g1e2')], [['e2', '-f3'], ['-e2', 'f3'], ['e2', 'f3']]);
  check('Pfeile: eine nummerierte Zugfolge liegt der Reihe nach aufeinander', layered([{ from: 'd7', to: 'd2', n: 1 }, { from: 'c2', to: 'd4', n: 2 }, { from: 'd2', to: 'f2', n: 3 }]).map(({ n }) => n), [1, 2, 3]);
  check('Sf3', germanSan('Nf3'), 'Sf3');
  check('Läufer schlägt mit Schach', germanSan('Bxf7+'), 'Lxf7+');
  check('Umwandlung', germanSan('exd8=Q#'), 'exd8=D#');
  check('Rochade', germanSan('O-O-O'), '0-0-0');
  const startMoves = new Chess().moves({ verbose: true });
  check('tippen Sf3', findTypedMove('Sf3', startMoves)?.san, 'Nf3');
  check('tippen sf3 klein', findTypedMove('sf3', startMoves)?.san, 'Nf3');
  check('tippen e2e4', findTypedMove('e2e4', startMoves)?.san, 'e4');
  check('tippen e2-e4', findTypedMove('e2-e4', startMoves)?.san, 'e4');
  check('tippen Unsinn', findTypedMove('Dh5', startMoves), null);
  // „bxc3“ (Bauer) und „Bxc3“ gibt es deutsch nicht doppelt: Läufer heisst L
  const castle = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').moves({ verbose: true });
  check('tippen 0-0', findTypedMove('0-0', castle)?.san, 'O-O');
  check('tippen O-O-O', findTypedMove('O-O-O', castle)?.san, 'O-O-O');
  check('tippen Umwandlung ohne Figur', findTypedMove('a8', new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1').moves({ verbose: true }))?.promotion, 'q');

  // Bewertung
  check('0 = 50 %', winChance({ cp: 0 }), 50);
  // Eröffnungen: jede Zeile spielbar, keine Stellung mit zwei Namen, Zugumstellung erkannt, fremde Anfangsstellung nicht
  {
    const fensOf = (moves, fen) => { const c = new Chess(fen); return [c.fen(), ...moves.split(' ').map((m) => (c.move(m), c.fen()))]; };
    check('Eröffnungen ohne Doppelnamen', openingTable().clashes, []);
    check('Eröffnung erkannt', ['e4 e5 Nf3 Nc6 Bc4', 'Nf3 Nc6 e4 e5 Bc4', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6', 'a3 a6'].map((g) => openingOf(fensOf(g))?.name ?? null),
      ['Italienische Partie', 'Italienische Partie', 'Italienische Partie: Giuoco Piano', null]);
    check('Eröffnung bis zur gezeigten Stellung', openingOf(fensOf('e4 e5 Nf3 Nc6 Bc4'), 1)?.name, 'Königsbauer-Eröffnung');
    check('Eröffnung nur aus der Grundstellung', openingOf(fensOf('e5', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')), null);
  }
  check('Sicht drehen', [flip({ cp: 30 }), flip({ mate: -2 }), forWhite({ cp: 30 }, 'b')], [{ cp: -30 }, { mate: 2 }, { cp: -30 }]);
  check('Zahl', [scoreText({ cp: 34 }), scoreText({ cp: -250 }), scoreText({ cp: 3 }), scoreText({ mate: -3 })], ['+0,3', '−2,5', '0,0', '−M3']);
  check('Worte', [scoreWords({ cp: 20 }), scoreWords({ cp: 100 }), scoreWords({ cp: -300 }), scoreWords({ cp: 900 }), scoreWords({ mate: -2 })],
    ['Ausgeglichen', 'Weiss steht leicht besser', 'Schwarz steht klar besser', 'Weiss steht auf Gewinn', 'Schwarz setzt matt in 2']);
  check('aus deiner Sicht', [forSide({ cp: 30 }, 'w', 'b'), forSide({ cp: 30 }, 'b', 'b'), scoreText(forSide({ cp: -250 }, 'w', 'b'))], [{ cp: -30 }, { cp: 30 }, '+2,5']);
  check('Worte gegen Stockfish', [scoreWords({ cp: -300 }, 'b'), scoreWords({ cp: -300 }, 'w'), scoreWords({ mate: 2 }, 'w'), scoreWords({ cp: 100 }, 'b')],
    ['Du stehst klar besser', 'Chessie steht klar besser', 'Du setzt matt in 2', 'Chessie steht leicht besser']);

  // Stufen
  const lines = [{ cp: 50, pv: ['e2e4'] }, { cp: 40, pv: ['d2d4'] }, { cp: -400, pv: ['g2g4'] }];
  const seq = (...v) => () => v.shift();
  check('Stufe Voll spielt den besten', pickMove(LEVELS[5], lines, ['a2a3'], 'e2e4'), 'e2e4');
  check('Anfänger: Ausrutscher', pickMove(LEVELS[0], lines, ['a2a3', 'h2h4'], 'e2e4', seq(0.1, 0.9)), 'h2h4');
  check('Anfänger: sonst aus der Liste', pickMove(LEVELS[0], lines, ['a2a3'], 'e2e4', seq(0.9, 0)), 'e2e4');
  const count = (level) => { let bad = 0; for (let i = 0; i < 1000; i++) if (pickMove(level, lines, ['g2g4'], 'e2e4', seq(0.999, (i + 0.5) / 1000)) === 'g2g4') bad++; return bad; };
  check('je höher die Stufe, desto seltener der schlechte Zug', count(LEVELS[0]) > count(LEVELS[1]) && count(LEVELS[1]) > count(LEVELS[2]), true);

  // Gründe
  has('Matt', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7', 'mate');
  has('Gabel König und Turm', 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 20', 'd5c7', 'fork');
  hasNot('keine Gabel, wenn der Springer verloren geht', 'r2qk3/8/8/3N4/8/8/8/4K3 w - - 0 20', 'd5c7', 'fork');
  has('Fesselung', '4k3/8/8/4n3/8/8/8/R3K3 w Q - 0 20', 'a1a5', 'attack');
  has('Fesselung auf der Linie', '4k3/8/4n3/8/8/8/8/R5K1 w - - 0 20', 'a1e1', 'pin');
  has('Spiess', '4r3/8/8/4k3/8/8/8/R5K1 w - - 0 20', 'a1e1', 'skewer');
  has('Rochade', 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1g1', 'castle');
  has('Entwicklung', START, 'g1f3', 'develop');
  has('Zentrum', START, 'e2e4', 'center');
  has('Figur gewinnen', '4k3/8/8/3r4/8/8/8/3RK3 w - - 0 20', 'd1d5', 'wins', { pv: ['d1d5', 'e8e7'] });
  hasNot('Tausch ist kein Gewinn', '3rk3/8/8/3r4/8/8/8/3RK3 w - - 0 20', 'd1d5', 'wins', { pv: ['d1d5', 'd8d5'] });
  check('Variante endet im Schlagen: nichts behaupten', materialGain('3rk3/8/8/3r4/8/8/8/3RK3 w - - 0 20', ['d1d5']), 0);
  has('Rettung', '4k3/8/8/8/3p4/4N3/8/4K3 w - - 0 20', 'e3d5', 'rescue');
  has('aus dem Schach', '4k3/8/8/8/8/8/4r3/4K3 w - - 0 20', 'e1e2', 'evade');
  check('hängt: ungedeckt', isHanging(new Chess('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1'), 'd5'), true);
  check('hängt nicht: gedeckt', isHanging(new Chess('4k3/8/2p5/3n4/8/8/8/3RK3 w - - 0 1'), 'd5'), false);
  check('Nullzug', nullMoveFen('rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq e6 0 2'), 'rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 2');
  check('kein Nullzug im Schach', nullMoveFen('4k3/8/8/8/8/8/4r3/4K3 w - - 0 20'), null);
  check('Variante deutsch', lineText(START, ['e2e4', 'e7e5', 'g1f3']), '1. e4 e5 2. Sf3');
  check('Variante ab Schwarz', lineText('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['e7e5', 'g1f3']), '1… e5 2. Sf3');
  // Schäfermatt droht: Weiss hat Dh5 und Lc4, Schwarz am Zug
  const scholar = nullMoveFen('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3');
  check('Drohung Matt', explainThreat(scholar, { cp: 0 }, { mate: 1, pv: ['h5f7'] })?.uci, 'h5f7');
  check('g6 verhindert das Matt', stopsMate(nullMoveFen(scholar), 'g7g6', 'h5f7'), true);
  check('Sf6 verhindert es nicht', stopsMate(nullMoveFen(scholar), 'g8f6', 'h5f7'), false);
  // Ld6 hält Tb8 matt nur einen Zug auf: Lxb8, dann Td8 matt
  const doomed = '4kb2/8/2N5/2P1N3/7p/2P1BpP1/PR3P1P/3R2K1 b - - 0 36', faced = (fen, uci, score, mate) => ['', 'X'].map((san) => mateAnswer(fen, { ...score, pv: [uci] }, mate, san));
  check('Drohendes Matt: „verhinderst du“ nur, wenn es in der eigenen Variante ausbleibt', [faced(doomed, 'f8d6', { mate: -2 }, 'b2b8'), faced(nullMoveFen(scholar), 'g7g6', { cp: 20 }, 'h5f7'), faced(nullMoveFen(scholar), 'g8f6', { mate: -1 }, 'h5f7')], [['Damit hältst du länger durch.', 'Damit hältst du länger durch.'], ['Damit verhinderst du das Matt.', 'Damit verhinderst du das drohende Matt mit X.'], ['Vorsicht, das Matt droht trotzdem weiter.', 'Vorsicht, das Matt mit X droht trotzdem weiter.']]);
  check('keine Drohung ohne Unterschied', explainThreat(nullMoveFen(START), { cp: 30 }, { cp: 30, pv: ['e7e5'] }), null);
  check('Fällt ein Springer, nennt ihn auch die Stimme', (({ text, say }) => [text, say])(explainMistake('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 20', { cp: 300, pv: ['d1d5', 'e8e7'] })), ['Der gegnerische Turm schlägt deinen Springer. Niemand deckt ihn.', ['Das kann dich deinen Springer kosten.', 'Niemand deckt ihn.']]);
  check('Fehler erklärt', explainMistake('4k3/8/8/3r4/8/8/8/3RK3 w - - 0 20', { cp: 500, pv: ['d1d5', 'e8e7'] }).text, 'Der gegnerische Turm schlägt deinen Turm. Niemand deckt ihn.');

  check('Fehler erklärt: Angriff auf die Dame', explainMistake('rnbqkbnr/ppp1pppp/8/3p3Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2', { cp: 120, pv: ['g8f6', 'h5e5'] }).text, 'Der gegnerische Springer greift deine Dame auf h5 an.');

  // Zurückschlagen ist kein Gewinn: was der Gegner eben genommen hat, zählt mit
  const after = (...sans) => { const c = new Chess(); let last; for (const san of sans) last = c.move(san); return [c.fen(), last]; };
  const answer = (fen, last, pv) => reasons(fen, pv[0], { pv, score: { cp: 0 }, last }).filter((r) => ['wins', 'trade'].includes(r.kind)).map((r) => r.text).join(' ');
  const [spanish, bxc6] = after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6');
  check('Zurückschlagen: Läufer gegen Springer ist ein Tausch', answer(spanish, bxc6, ['d7c6', 'd2d3', 'f8d6']), 'Dein Bauer schlägt zurück, es ist also ein Tausch.');
  const [queens, qxd8] = after('e4', 'e5', 'd4', 'exd4', 'Qxd4', 'd6', 'Qxg7', 'Bxg7');
  check('Zurückschlagen: Dame für einen Bauern bleibt ein Gewinn', answer(new Chess(qxd8.before).fen(), after('e4', 'e5', 'd4', 'exd4', 'Qxd4', 'd6', 'Qxg7')[1], ['f8g7', 'g1f3', 'g8f6']), 'Dein Läufer schlägt die gegnerische Dame. Damit gewinnst du eine Dame.');
  check('Zurückschlagen: nur ein Teil kommt zurück', reasons('4k3/8/2p5/3N4/8/8/8/4K3 b - - 0 20', 'c6d5', { pv: ['c6d5', 'e1e2', 'e8e7'], score: { cp: 0 }, last: { captured: 'q', to: 'd5' } }).find((r) => r.kind === 'trade').say, [WHY.partly]);

  // Kommt der Gewinn erst viel später, sagt Chessie wenigstens, was geschlagen wird, und nicht „Ein ruhiger Zug“
  const taken = (fen, pv, last) => explainMove(fen, { cp: 60, pv }, { last }).map((r) => r.text).join(' ');
  check('Schlagzug ist nie ein ruhiger Zug', taken('r3kb1r/pppbpppp/2n2n2/6P1/3P1B2/2N4P/PqP1NP2/R2QKB1R b KQkq - 0 9', 'c6d4 d1d4 b2a1 e1d2 f6e4 c3e4 a1d4 e2d4'.split(' ')), 'Dein Springer schlägt den gegnerischen Bauern.');
  const [philidor, bxf6] = after('e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5', 'Bc4', 'Nf6', 'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5', 'b5', 'Bxf6');
  check('Zurückschlagen ist nie ein ruhiger Zug', taken(philidor, 'e7f6 c3b5 c6b5 c4b5 b8c6'.split(' '), bxf6), 'Deine Dame schlägt zurück, es ist also ein Tausch.');

  // schlechte Stellungen und schwache Züge nicht schönreden
  const why = (fen, line, options) => explainMove(fen, line, options).map((r) => r.kind);
  const calm = { cp: 20, pv: ['a1b1'] }, quietFen = '4k3/p4pp1/7p/8/8/7P/P4PP1/R5K1 w - - 0 30';
  check('Erklärung: ruhiger Zug je nach Stellung', [why(quietFen, calm), why(quietFen, { ...calm, cp: -700 }), why(quietFen, { ...calm, mate: -3 }), why(quietFen, { ...calm, cp: -300 }, { best: { cp: 20, pv: ['a1d1'] } }), why(quietFen, { ...calm, cp: -720 }, { best: { cp: -700, pv: ['a1d1'] } })], [['quiet'], ['lost'], ['doomed'], ['weaker'], ['lost']]);
  check('Erklärung: vor dem Matt wird nichts gelobt', why('5QNr/rb1kn2p/6p1/p1Q1P2P/3N4/1P6/P4PP1/2R3K1 b - - 0 26', { mate: -1, pv: ['b7c8', 'f8e7'] }), ['doomed']);
  check('Erklärung: Drohung lässt sich abwenden', explainThreat('8/4r3/p1kB3Q/4n3/7p/8/1p3PPP/3NK1R1 b - - 0 44', { cp: 600 }, { mate: 2, pv: ['e5f3', 'e1f1', 'e7e1'] }).text, 'Das führt zum Matt in 2 Zügen, wenn du nichts dagegen tust.');
  check('Erklärung: Matt nach dem eigenen Patzer', explainMistake('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', { mate: 1, pv: ['d8h4'] }).text, WHY.threatMate);
  check('Spiess nur, wenn die hintere Figur zu haben ist', reasons('2k2r2/4q3/8/2bp2pp/QpP5/7P/P2p2P1/2B4K w - - 0 35', 'a4a8').some((r) => r.kind === 'skewer'), false);
  check('Schlagfolge: zwei Angreifer gegen einen Verteidiger', [captureGain(new Chess('4k3/8/8/3p4/4n3/8/4R3/4RK2 w - - 0 1'), 'e4', 'w'), captureGain(new Chess('4k3/8/5n2/3n4/8/2N5/8/3RK3 w - - 0 1'), 'd5', 'w'), isHanging(new Chess('4k3/8/8/3p4/4n3/8/4R3/4RK2 w - - 0 1'), 'e4'), isHanging(new Chess('4k3/8/5n2/3n4/8/2N5/8/3RK3 w - - 0 1'), 'd5')], [0, 3, false, true]);
  check('Schlagfolge: der König schlägt nichts Gedecktes', [captureGain(new Chess('4k3/8/8/8/8/2p5/3n4/3K4 w - - 0 1'), 'd2', 'w'), captureGain(new Chess('4k3/8/8/8/8/8/3n4/3K4 w - - 0 1'), 'd2', 'w')], [0, 3]);
  check('Gewinn: genannt wird nur, was wirklich fällt', reasons('3qk3/8/8/8/8/8/8/3RK3 w - - 0 20', 'd1d8', { pv: ['d1d8', 'e8d8', 'e1e2', 'd8d7'] }).find((r) => r.kind === 'wins').text, 'Dein Turm schlägt die gegnerische Dame. Der Gegner bekommt dafür nur deinen Turm.');
  check('Umwandlung mit Schach: die Dame gibt Schach', reasons('6k1/3P4/8/8/8/8/8/6K1 w - - 0 50', 'd7d8q').find((r) => r.kind === 'check').text, 'Deine Dame gibt Schach, darum muss der Gegner sofort reagieren.');
  check('„Danach wird getauscht“ nur bei einem Rückschlag', [why('rnq1kbnr/1p3ppp/p3p3/3p1b2/3P1BP1/PQN5/1P2PP1P/R3KBNR b KQkq - 0 8', { cp: 0, pv: ['f5g4', 'c3a4', 'b8c6'] }).includes('trade'), why('3rk3/8/8/3r4/8/8/8/3RK3 w - - 0 20', { cp: 0, pv: ['d1d5', 'd8d5'] }).includes('trade')], [false, true]);

  // unmögliche Stellungen, an denen Stockfish abstürzt
  check('Stellung: Gegner im Schach, zu viele Figuren', [readPosition('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1'), readPosition('4k3/8/QQQQQQQQ/QQQQQQQQ/QQQQQQQQ/8/8/4K3 b - - 0 1'), decodeGame('fen=4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1')], [null, null, null]);
  check('Stellung: Rochaderecht ohne Turm fällt weg', cleanStart('r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1'), 'r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1');
  check('Stellung: Grundstellung bleibt', cleanStart(START), START);

  // Engine-Protokoll
  check('info lesen', parseInfo('info depth 12 seldepth 18 multipv 2 score cp -31 nodes 1 pv c2c4 e7e6'), { depth: 12, rank: 2, cp: -31, pv: ['c2c4', 'e7e6'] });
  check('Matt lesen', parseInfo('info depth 5 score mate -2 pv e8e7').mate, -2);
  check('Zwischenstand zählt nicht', parseInfo('info depth 12 multipv 1 score cp 31 lowerbound pv c2c4'), null);
  const sent = [];
  const fake = { postMessage: (text) => sent.push(text) };
  const engine = new Engine('x', () => fake);
  const say = (line) => fake.onmessage({ data: line });
  say('uciok'); say('readyok');
  const first = engine.search({ fen: 'A', multipv: 2 });
  await engine.ready; await 0;
  say('info depth 1 multipv 1 score cp 10 pv e2e4');
  const second = engine.search({ fen: 'B', depth: 5, elo: 1400 });
  check('neue Suche stoppt die alte', sent[sent.length - 1], 'stop');
  say('bestmove e2e4');
  check('alte Suche meldet Abbruch', (await first).aborted, true);
  await 0; await 0;
  check('Befehle der neuen Suche', sent.slice(-5), ['setoption name MultiPV value 1', 'setoption name UCI_LimitStrength value true', 'setoption name UCI_Elo value 1400', 'position fen B', 'go depth 5']);
  say('bestmove d2d4');
  check('neue Suche fertig', await second, { lines: [], best: 'd2d4', aborted: false });
  // Zeit um, während Rang 1 schon in Tiefe 3 steht: kein Zug zweimal, der verdrängte rückt nach
  const cut = engine.search({ fen: 'D', multipv: 3, movetime: 10 });
  await 0;
  for (const line of ['2 multipv 1 score cp 20 pv e2e4', '2 multipv 2 score cp 15 pv d2d4', '2 multipv 3 score cp 10 pv g1f3', '3 multipv 1 score cp 25 pv d2d4']) say(`info depth ${line}`);
  say('bestmove d2d4');
  check('Rangliste ohne doppelten Zug', (await cut).lines.map((line) => line.pv[0]), ['d2d4', 'e2e4', 'g1f3']);
  check('Rangliste ohne ganze Tiefe', finalLines([{ depth: 1, pv: ['a2a3'] }]).length, 1);
  engine.search({ fen: 'C', moves: ['e2e4', 'e7e5'], depth: 1 });
  await 0;
  check('Suche mit den Zügen bis zur Stellung', sent.at(-2), 'position fen C moves e2e4 e7e5');
  // Absturz mitten im Rechnen: neuer Worker, höchstens dreimal hintereinander; eine fertige Suche setzt die Zählung zurück
  let workers = 0;
  const shaky = new Engine('x', () => ({ postMessage: () => {}, number: ++workers }));
  const tell = (line) => shaky.worker.onmessage({ data: line });
  const crash = async () => { tell('readyok'); const lost = shaky.search({ fen: 'A' }).then(() => 'fertig', () => 'verworfen'); await shaky.ready; await 0; shaky.worker.onerror({ message: 'kaputt' }); return lost; };
  check('Absturz: Suche verworfen, neuer Worker, nicht ausgefallen', [await crash(), workers, shaky.failed], ['verworfen', 2, null]);
  await crash(); await crash();
  check('Absturz: nach dem vierten ist Schluss', [workers, shaky.failed, await crash(), workers, Boolean(shaky.failed)], [4, null, 'verworfen', 4, true]);
  // meldet sich nicht (WASM fehlt): nach der Frist ausgefallen, kommt er doch noch, geht es weiter
  const slow = new Engine('x', () => ({ postMessage: () => {} }), 5);
  let back = false;
  slow.onRecover = () => { back = true; };
  const waited = slow.search({ fen: 'A' }).then(() => 'fertig', (error) => error.message);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const early = await waited;
  slow.worker.onmessage({ data: 'readyok' });
  check('Stockfish meldet sich nicht, dann doch', [early, back, slow.failed], ['Stockfish meldet sich nicht', true, null]);
  // langsames Netz: Die WASM-Datei ist da, also warten statt einen Ausfall melden; ist sie weg oder reisst die Geduld, gilt er als ausgefallen
  let asked = 0;
  const late = new Engine('x', () => ({ postMessage: () => {} }), 5, async () => { asked++; return true; });
  const found = late.search({ fen: 'A' }).then((r) => r.best, (error) => error.message);
  await new Promise((resolve) => { const look = () => (asked >= 2 ? resolve() : setTimeout(look, 1)); look(); });
  const stillFine = late.failed;
  late.worker.onmessage({ data: 'readyok' });
  await Promise.resolve();
  late.worker.onmessage({ data: 'bestmove e2e4' });
  check('Langsames Netz: kein Ausfall, die Suche läuft weiter', [stillFine, await found, late.failed], [null, 'e2e4', null]);
  let tries = 0;
  const never = new Engine('x', () => ({ postMessage: () => {} }), 1, async () => { tries++; return true; });
  const hold = setInterval(() => {}, 5);     // die Fristen halten Node nicht wach (unref)
  const gone = await never.search({ fen: 'A' }).then(() => 'fertig', (error) => error.message);
  clearInterval(hold);
  check('Langsames Netz: nach neun Fristen ist Schluss', [gone, tries], ['Stockfish meldet sich nicht', 8]);

  // Klang: Stille abschneiden, gleich laut machen, leises Rauschen nicht hochziehen
  const tone = (amp) => Float32Array.from({ length: 3000 }, (_, i) => (i >= 1000 && i < 2000 ? (i % 2 ? amp : -amp) : 0));
  const loud = measure(tone(0.5), 1000);
  check('Klang: Grenzen', [loud.start, loud.length], [1, 1]);
  check('Klang: Lautheit', Math.round(loud.gain * 100) / 100, 0.4);
  check('Klang: leise höchstens vierfach', measure(tone(0.02), 1000).gain, 4);
  check('Klang: nur Stille', measure(new Float32Array(100), 1000).length, 0);
  check('Klänge für alle Ereignisse', Object.keys(SOUNDS).length, 26);

  // Speichern und Link
  const game = { startFen: START, moves: ['e2e4', 'e7e5'] };
  check('Link hin und zurück', decodeGame(encodeGame(game)), game);
  check('Link mit eigener Stellung', decodeGame(encodeGame({ startFen: '4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', moves: ['a1a8'] }))?.moves, ['a1a8']);
  check('kaputter Link', [decodeGame('z=e2e5'), decodeGame('fen=Unsinn'), decodeGame('')], [null, null, null]);
  check('abgebrochener Link: bis zum letzten ganzen Zug', [decodeGame('z=e2e4.e7'), decodeGame('z=e2e4.e7e5.g1f'), decodeGame('z=e2')], [{ startFen: START_FEN, moves: ['e2e4'], cut: true }, { startFen: START_FEN, moves: ['e2e4', 'e7e5'], cut: true }, null]);
  check('Zweimal „Damit“ hintereinander', varyStarts(['Damit gewinnst du eine Dame.', 'Damit bringst du deinen Läufer ins Spiel.', 'Damit deckst du deinen Bauern.', 'Damit ist der Sieg sicher.', 'So könnte es weitergehen: e4']), ['Damit gewinnst du eine Dame.', 'Ausserdem bringst du deinen Läufer ins Spiel.', 'Damit deckst du deinen Bauern.', 'Damit ist der Sieg sicher.', 'So könnte es weitergehen: e4']);

  // Zugbewegung des Bretts: was läuft von wo nach wo, was wird geschlagen (board.js, ohne DOM)
  const pieces = (fen) => new Map(new Chess(fen).board().flat().filter(Boolean).map((p) => [p.square, { color: p.color, type: p.type }]));
  const motion = (fen, san) => {
    const game = new Chess(fen), before = pieces(fen), move = game.move(san);
    return planMotion(before, pieces(game.fen()), [move.from, move.to]);
  };
  const short = (plan) => plan && { moves: plan.moves.map((m) => m.from + m.to + (m.was.type !== m.piece.type ? '=' + m.piece.type : '')), captured: plan.captured.map((c) => c.square + c.piece.type) };
  check('Bewegung: einfacher Zug', short(motion(START, 'Nf3')), { moves: ['g1f3'], captured: [] });
  check('Bewegung: Schlagen', short(motion('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5')), { moves: ['e4d5'], captured: ['d5p'] });
  check('Bewegung: Rochade bewegt König und Turm', short(motion('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O')).moves.sort(), ['e1g1', 'h1f1']);
  check('Bewegung: lange Rochade von Schwarz', short(motion('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'O-O-O')).moves.sort(), ['a8d8', 'e8c8']);
  check('Bewegung: en passant schlägt neben dem Zielfeld', short(motion('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6')), { moves: ['e5d6'], captured: ['d5p'] });
  check('Bewegung: Umwandlung, der Bauer kommt als Dame an', short(motion('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a8=Q')), { moves: ['a7a8=q'], captured: [] });
  check('Bewegung: Umwandlung mit Schlagen', short(motion('1r6/P6k/8/8/8/8/8/K7 w - - 0 1', 'axb8=N')), { moves: ['a7b8=n'], captured: ['b8r'] });
  const beforeTake = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', afterTake = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
  check('Bewegung: Zug zurück, die geschlagene Figur steht wieder', short(planMotion(pieces(afterTake), pieces(beforeTake), ['d7', 'd5'])), { moves: ['d5e4'], captured: [] });
  check('Bewegung: gleiche Stellung', planMotion(pieces(START), pieces(START), []), null);
  check('Bewegung: Sprung über viele Züge läuft nicht', planMotion(pieces(START), pieces('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'), ['g8', 'f6']), null);
  check('Bewegung: Gegnerzug dauert 500 bis 900 ms', [motionTiming('slow', 1).duration, motionTiming('slow', 2.2).duration, motionTiming('slow', 9.9).duration], [540, 612, 900]);
  check('Bewegung: eigener Zug ist schneller, ohne Vorlauf', [motionTiming('fast', 1), motionTiming('fast', 9.9).duration < motionTiming('slow', 1).duration], [{ delay: 0, duration: 266 }, true]);

  // Pixel-Figuren (units.js): Blatt, Bildwahl, Ablauf eines Zugs als Szene
  check('Figuren: Blatt hat 12 Zeilen Figuren und eine Zeile Schatten', [SHEET.width, SHEET.height, unitRow('w', 'p'), unitRow('w', 'k'), unitRow('b', 'p'), unitRow('b', 'k')], [UNIT.width * 30, UNIT.height * 13, 0, 5, 6, 11]);
  check('Figuren: jede Bewegung hat eigene Bilder', Object.values(ANIM).flat().sort((a, b) => a - b), [...Array(UNIT.frames).keys()]);
  const breath = (seed, lively) => [...Array(12).keys()].map((tick) => idleFrame(tick, seed, lively)).join('');
  check('Ruhe: zwei Bilder, 5 von 12 Ticks eingeatmet', breath(0), '111110000000');
  check('Ruhe: Nachbarn atmen zeitversetzt', breath(squareSeed('e1')) !== breath(squareSeed('d1')) && breath(squareSeed('e1')) !== breath(squareSeed('e2')), true);
  check('Ruhe: die gewählte Figur atmet lebhafter', breath(0, true), '110011001100');
  // weicher Wechsel: das Brett schaut IDLE_PARTS-mal je Tick nach; nach jedem Wechsel kommen Zwischenstufen
  const idleTicks = [...Array(12 * IDLE_PARTS).keys()].map((i) => i / IDLE_PARTS), idleSeeds = [...Array(12).keys()];
  check('Ruhe weich: nach jedem Wechsel drei Zwischenstufen, dann steht das neue Bild ganz da', [0, 0.25, 0.5, 0.75, 1, 4.75, 5, 5.25, 5.5, 5.75, 6, 11.75].map((tick) => idleShare(tick, 0)), [0.25, 0.5, 0.75, 1, 1, 1, 0.75, 0.5, 0.25, 0, 0, 0]);
  check('Ruhe weich: der Wechsel beginnt genau dann, wenn das Bild bisher hart wechselte, und geht zu diesem Bild', idleSeeds.filter((seed) => [false, true].some((lively) => idleTicks.some((tick) => {
    const back = tick - 1 / IDLE_PARTS + 12, before = idleShare(back, seed, lively), now = idleShare(tick, seed, lively), goal = idleFrame(tick, seed, lively);
    const starts = (before === 0 || before === 1) && now !== before, switched = idleFrame(back, seed, lively) !== goal;
    return starts !== switched || (now !== before && Math.sign(now - before) !== (goal ? 1 : -1));
  }))), []);
  check('Ruhe weich: nie ein Sprung, jede Stufe ist ein Viertel', idleSeeds.filter((seed) => [false, true].some((lively) => idleTicks.some((tick) => Math.abs(idleShare(tick + 1 / IDLE_PARTS, seed, lively) - idleShare(tick, seed, lively)) > 1 / IDLE_FADE + 1e-9))), []);
  check('Ruhe weich: jeder Übergang wird fertig, auch bei der gewählten Figur', [false, true].map((lively) => idleSeeds.every((seed) => { const all = idleTicks.map((tick) => idleShare(tick, seed, lively)); return all.includes(0) && all.includes(1); })), [true, true]);
  check('Ruhe weich: drei Teile nach dem Wechsel zeigt die Figur genau das Bild von idleFrame', idleSeeds.filter((seed) => [...Array(12).keys()].some((tick) => { const share = idleShare(tick + (IDLE_FADE - 1) / IDLE_PARTS, seed); return share !== idleFrame(tick, seed); })), []);
  check('Ruhe weich: jede Stufe hat ihr eigenes gezeichnetes Bild, aus- und eingeatmet sind die zwei Ruhebilder', [0, 0.25, 0.5, 0.75, 1].map(breathFrame), [0, 27, 28, 29, 1]);
  check('Ruhe weich: es gibt zu jeder Stufe ein Bild', idleSeeds.filter((seed) => [false, true].some((lively) => idleTicks.some((tick) => !Number.isInteger(breathFrame(idleShare(tick, seed, lively)))))), []);
  check('Ruhe weich: der Turm steht still', idleTicks.map((tick) => idleShare(tick, 3, true, 'r')).some(Boolean), false);
  check('Bildfolge: Gehen in zwei Schritten durchläuft die vier Bilder zweimal', [0, 0.13, 0.26, 0.38, 0.5, 0.63, 0.76, 0.88, 1].map((p) => animFrame('walk', p, 2)), [2, 3, 4, 5, 2, 3, 4, 5, 5]);
  check('Bildfolge: Schlag bleibt am Ende beim letzten Bild', [animFrame('strike', 0), animFrame('strike', 0.5), animFrame('strike', 1), animFrame('die', 1)], [6, 7, 8, DOWN]);
  check('Blick: in Zugrichtung, sonst wie die Seite steht', [facing(2, -1), facing(-1, 1), facing(0, 1), homeFacing('w', false), homeFacing('b', false), homeFacing('w', true)], [1, -1, 1, 1, -1, -1]);
  const screen = (square) => ['abcdefgh'.indexOf(square[0]), 8 - Number(square[1])];
  const scene = (fen, san, kind, extra) => planScene(motion(fen, san), kind, screen, extra);
  const cues = (s) => s.cues.map((c) => c.name + (c.sound ? ':' + c.sound : ''));
  const pawnMove = scene(START, 'e4', 'slow');
  check('Szene: Bauer marschiert, Schritte beim Losgehen, Aufsetzen am Ende', [cues(pawnMove), pawnMove.delay, pawnMove.landAt === pawnMove.total], [['walk', 'land'], 200, true]);
  check('Szene: Darsteller steht am Anfang auf dem Start-, am Ende auf dem Zielfeld', [actorAt(pawnMove.actors[0], 0), actorAt(pawnMove.actors[0], pawnMove.total)].map((s) => [s.x, s.y, s.frame]), [[4, 6, 0], [4, 4, 0]]);
  const knightMove = scene(START, 'Nf3', 'slow'), mid = (knightMove.actors[0].segments[0].t0 + knightMove.actors[0].segments[0].t1) / 2;
  check('Szene: Springer springt im Bogen, alle anderen bleiben am Boden', [cues(knightMove)[0], actorAt(knightMove.actors[0], mid).lift > 0.5, actorAt(pawnMove.actors[0], 500).lift], ['gallop', true, 0]);
  const longMove = scene('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8', 'slow');
  check('Szene: Gegnerzug ohne Schlagen dauert höchstens 900 ms, der Turm schiebt', [longMove.total <= LIMIT.slow.move, longMove.total, cues(longMove)[0]], [true, 900, 'grind']);
  const TAKES = { p: ['rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5'], n: ['4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1', 'Nxe5'], b: ['4k3/8/7p/8/8/8/8/2B1K3 w - - 0 1', 'Bxh6'], r: ['r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'Rxa8+'], q: ['4k3/8/8/8/8/8/8/q2QK3 w - - 0 1', 'Qxa1'], k: ['4k3/8/8/8/8/8/4p3/4K3 w - - 0 1', 'Kxe2'] };
  const takes = Object.fromEntries(Object.entries(TAKES).map(([type, [fen, san]]) => [type, scene(fen, san, 'slow')]));
  check('Szene: Schlagen dauert beim Gegner höchstens 1400 ms', Object.values(takes).every((s) => s.total <= LIMIT.slow.capture && s.total >= 900), true);
  check('Szene: eigene Züge sind rund ein Drittel schneller', Object.entries(TAKES).every(([type, [fen, san]]) => { const fast = scene(fen, san, 'fast'); return fast.delay === 0 && fast.total <= LIMIT.fast.capture && fast.total < takes[type].total * 0.75; }) && scene(START, 'e4', 'fast').total <= LIMIT.fast.move, true);
  check('Szene: Läufer und Dame zaubern, die anderen schlagen zu', Object.entries(takes).map(([type, s]) => type + ':' + s.cues.find((c) => c.name === 'hit').sound).join(' '), 'p:capture n:capture b:zap r:capture q:zap k:capture');
  const wooden = Object.entries(TAKES).map(([type, [fen, san]]) => [type, scene(fen, san, 'slow', { wood: true })]);
  check('Szene: Holzfiguren zaubern nicht, auch Läufer und Dame gehen bis zum Gegner und stossen ihn um', [new Set(wooden.map(([, s]) => s.cues.find((c) => c.name === 'hit').sound)).size, wooden.some(([, s]) => s.cues.some((c) => c.strike === 'magic')), wooden.every(([, s]) => s.total <= LIMIT.slow.capture), ['p', 'n', 'r', 'k'].every((type) => JSON.stringify(Object.fromEntries(wooden)[type]) === JSON.stringify(takes[type]))], [1, false, true, true]);
  check('Szene: Treffer liegt vor dem Aufsetzen, das Opfer steht bis dahin und ist am Ende weg', Object.values(takes).every((s) => { const v = s.victims[0]; return s.hitAt <= s.landAt && v.at === s.hitAt && victimAt(v, s.hitAt - 1).frame === 0 && victimAt(v, s.hitAt - 1).visible && victimAt(v, (v.at + v.until) / 2).frame >= ANIM.die[0] && !victimAt(v, v.until).visible; }), true);
  const stop = (s) => { const a = s.actors[0], strike = a.segments.find((g) => g.anim === 'strike'); return Math.hypot(strike.a[0] - screen(s.victims[0].square)[0], strike.a[1] - screen(s.victims[0].square)[1]); };
  check('Szene: Zauber aus der Ferne, Hieb aus der Nähe, Springer landet auf dem Gegner', [stop(takes.b) > 1, stop(takes.q) > 1, stop(takes.p) < 1, stop(takes.k) < 1, stop(takes.n)], [true, true, true, true, 0]);
  check('Szene: Sieger steht am Ende auf dem Feld', Object.values(takes).every((s) => { const a = s.actors[0], end = actorAt(a, s.total), to = screen(a.to); return end.x === to[0] && end.y === to[1] && end.lift === 0 && end.frame === 0; }), true);
  const passing = scene('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6', 'slow');
  check('Szene: en passant – der Bauer sticht vom Startfeld zur Seite und zieht dann', [passing.actors[0].segments.map((g) => g.anim), passing.victims[0].square, passing.actors[0].segments[0].a], [['strike', 'walk'], 'd5', [4, 3]]);
  const castling = scene('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O', 'slow');
  check('Szene: Rochade – König voran, der Turm folgt, beide in 900 ms', [castling.actors.map((a) => a.was.type), castling.actors[1].segments[0].t0 > castling.actors[0].segments[0].t0, castling.total <= 900, cues(castling)], [['k', 'r'], true, true, ['walk', 'land']]);
  const promo = scene('1r6/P6k/8/8/8/8/8/K7 w - - 0 1', 'axb8=Q', 'slow');
  check('Szene: Umwandlung – der Bauer schlägt, kommt an und verwandelt sich', [cues(promo), promo.actors[0].swapAt === promo.landAt, promo.total <= 1400], [['walk', 'hit:capture', 'promote', 'land'], true, true]);
  const dropped = scene('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5', 'drop');
  check('Szene: gezogen – die Figur steht schon und schlägt nur noch zu', [cues(dropped), dropped.actors[0].segments.map((g) => g.anim), actorAt(dropped.actors[0], 0).y, dropped.total <= LIMIT.drop.capture, cues(scene(START, 'e4', 'drop')), scene(START, 'e4', 'drop').total], [['hit:capture', 'land'], ['strike'], 3, true, ['land'], 0]);
  // bayrisch schlägt der Bauer mit dem Böller: Er zielt auf den Gegner, beim Knall kommt der Rückstoss, und er bleibt so stehen, bis das Feuer aus ist
  const SHOT = { ...SOLO, row: aimRow, at: AIM.at };
  const shots = ['slow', 'fast', 'drop'].flatMap((kind) => [TAKES.p, ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6'], ['1r6/P6k/8/8/8/8/8/K7 w - - 0 1', 'axb8=Q']].map(([fen, san]) => [kind, scene(fen, san, kind, { shot: SHOT })]));
  check('Szene mit Böller: Haltung und Rückstoss passen zum Knall, der Schütze steht, bis das Feuer aus ist', shots.map(([, s]) => { const at = (t) => actorAt(s.actors[0], s.hitAt + t), burnt = SALUTE.flame + SALUTE.embers; return [at(-SOLO.spark).aim >= 0, at(-1).kick, at(0).kick, at(SOLO.kick).kick, at(burnt).aim === at(-SOLO.spark).aim, at(SOLO.stay).aim, at(-SOLO.spark).x === at(burnt).x && at(-SOLO.spark).y === at(burnt).y].join(); }), shots.map(() => [true, false, true, false, true, -1, true].join()));
  // wohin er zielt: Der Gegner steht beim Knall dort, wohin der Lauf zeigt, auch wenn der Bauer gezogen wurde und schon auf dem Feld steht
  const aimed = ([, s]) => { const { x, y, face, aim } = actorAt(s.actors[0], s.hitAt), v = s.victims[0], pose = victimAt(v, s.hitAt), [ax, ay] = AIM.at[aim]; return Math.hypot(v.from[0] + pose.x - x - ax * face, v.from[1] + pose.y - y - ay) < 0.02; };
  check('Szene mit Böller: der Lauf zeigt auf den Gegner', shots.map(aimed), shots.map(() => true));
  check('Szene mit Böller: hinauf, zur Seite, hinunter', [shots[0], shots[1], ['', planScene(motion(...TAKES.p), 'slow', (square) => [7 - screen(square)[0], 7 - screen(square)[1]], { flipped: true, shot: SHOT })]].map(([, s]) => actorAt(s.actors[0], s.hitAt).aim), [0, 1, 2]);
  check('Szene mit Böller: der Ton erfährt vorher vom Knall, dann zündet es, dann der Treffer; nicht länger als sonst erlaubt', shots.every(([kind, s]) => { const when = (name) => s.cues.find((c) => c.name === name).at; return s.victims[0].at === s.hitAt && when('hit') === s.hitAt && when('spark') === s.hitAt - SOLO.spark && when('aim') === Math.max(0, s.hitAt - SOLO.ready) && s.total <= LIMIT[kind].capture; }), true);
  check('Szene mit Böller: nur Bauern schiessen', [scene(...TAKES.n, 'slow', { shot: SHOT }), scene(...TAKES.q, 'slow', { shot: SHOT }), scene(START, 'e4', 'slow', { shot: SHOT })].map(cues), [cues(takes.n), cues(takes.q), cues(pawnMove)]);
  const mated = scene('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8#', 'slow', { mate: 'g8' });
  check('Szene: Matt – erst setzt der Zug auf, dann fällt der König und der Sieger jubelt', [mated.mate.at > mated.landAt, mateAt(mated.mate, mated.landAt).king, mateAt(mated.mate, mated.mate.down).king, ANIM.cheer.includes(mateAt(mated.mate, mated.mate.at + 200).cheer), mateAt(mated.mate, mated.total).cheer, mated.total > mated.mate.down], [true, null, DOWN, true, null, true]);
  // grosser Jubel: Schäfermatt, die Dame auf f7 ist die Heldin
  const army = [['a1', 'r'], ['b1', 'n'], ['c1', 'b'], ['e1', 'k'], ['g1', 'n'], ['h1', 'r'], ['c4', 'b'], ['f7', 'q'], ['a2', 'p'], ['e4', 'p'], ['h2', 'p']].map(([square, type]) => ({ square, type }));
  const wave = cheerPlan(army, 'f7', screen), delayOf = (square) => wave.find((unit) => unit.square === square).delay;
  check('Jubel: die Heldin beginnt, dann springt er nach Abstand über', [wave[0].square, wave[0].delay, wave.length, delayOf('c4') < delayOf('e1'), delayOf('e1') < delayOf('a1'), wave.every((unit, i) => !i || unit.delay >= wave[i - 1].delay && unit.delay >= 240), wave.at(-1).delay < 1200], ['f7', 0, 11, true, true, true, true]);
  check('Jubel: nicht im Gleichschritt, jede Dauer nah am Mass ihrer Art', [new Set(wave.filter((unit) => unit.type === 'p').map((unit) => unit.period)).size > 1, wave.every((unit) => unit.period >= CHEER[unit.type].period * 0.9 && unit.period <= CHEER[unit.type].period * 1.13)], [true, true]);
  check('Jubel: ohne Held setzen alle nach und nach ein', cheerPlan(army, 'd5', screen).every((unit) => unit.delay <= 440), true);
  const samples = (type, quiet) => Array.from({ length: 50 }, (_, i) => cheerAt(type, i / 50, quiet));
  check('Jubel: jede Art beginnt am Boden mit dem Anlauf, hebt ab und landet wieder', Object.keys(CHEER).map((type) => { const all = samples(type, false); return [all[0].frame, all[0].lift, all.some((pose) => pose.air && pose.lift > 0.04), all.at(-1).lift, all.every((pose) => pose.frame === null || ANIM.jubel.includes(pose.frame)), CHEER[type].steps.at(-1)[0]].join(); }), Array(6).fill([ANIM.jubel[0], 0, true, 0, true, 1].join()));
  const peak = (type, quiet) => Math.max(...samples(type, quiet).map((pose) => pose.lift));
  check('Jubel: der Turm hüpft kurz und niedrig, der Bauer hoch; im ruhigen Teil alle niedriger', [peak('r', false) < peak('p', false) / 2, CHEER.r.hop[1] - CHEER.r.hop[0] < 0.3, peak('p', true) < peak('p', false), peak('q', true) < peak('q', false)], [true, true, true, true]);
  check('Jubel: in der Pause steht alles am Boden – nur das Banner des Turms weht', [cheerAt('p', 1.5, true), cheerAt('n', CHEER_REST - 0.01, true), cheerAt('r', 1.1, true).lift, new Set([1.1, 1.3, 1.5, 1.7, 1.9, 2.1].map((f) => cheerAt('r', f, true).frame)).size, ANIM.jubel.includes(cheerAt('r', 1.7, true).frame)], [{ frame: null, lift: 0, air: false }, { frame: null, lift: 0, air: false }, 0, 2, true]);
  // Weinen der Verlierer: dasselbe Heer, der König auf e1 ist matt
  const mourners = weepPlan(army, 'e1'), fallen = mourners.find((unit) => unit.square === 'e1');
  check('Weinen: der matte König beginnt sofort im Liegen, die andern setzen nach und nach ein', [mourners[0].square, fallen.delay, fallen.down, mourners.filter((unit) => unit.down).length, mourners.slice(1).every((unit) => unit.delay >= 120 && unit.delay <= 650), new Set(mourners.map((unit) => unit.delay)).size > 5, weepPlan(army).some((unit) => unit.down)], ['e1', 0, true, 1, true, true, false]);
  check('Weinen: nicht im Gleichschritt, jede Dauer nah am Mass ihrer Art', [new Set(mourners.filter((unit) => unit.type === 'p').map((unit) => unit.period)).size > 1, mourners.every((unit) => unit.period >= weepPeriod(unit.type) * 0.9 && unit.period <= weepPeriod(unit.type) * 1.13)], [true, true]);
  const tears = (type, down = false) => Array.from({ length: 100 }, (_, i) => weepAt(type, i / 100, down));
  check('Weinen: jede Art schluchzt mit hängendem Kopf, schnieft, heult kurz los und schluchzt ruhig weiter', Object.keys(WEEP).map((type) => {
    const all = tears(type), loud = all.filter((frame) => ANIM.howl.includes(frame)).length, first = all.findIndex((frame) => ANIM.howl.includes(frame)), calmly = [...all.slice(0, all.indexOf(ANIM.weep[3])), ...all.slice(first + loud)];
    return [all[0] === ANIM.weep[0], all[first - 1] === ANIM.weep[3], new Set(all.slice(first, first + loud)).size === 2 && !all.slice(first + loud).some((frame) => ANIM.howl.includes(frame)), loud / 100 < 0.28, new Set(calmly).size === 3 && !calmly.includes(ANIM.weep[3])].every(Boolean);
  }), [true, true, true, true, true, true]);
  check('Weinen: ruhig – kein Bild wechselt schneller als nach 150 ms', Object.keys(WEEP).every((type) => { const all = Array.from({ length: Math.floor(weepPeriod(type) / 10) }, (_, i) => weepAt(type, (i * 10) / weepPeriod(type))), cuts = all.flatMap((frame, i) => (i && frame !== all[i - 1] ? [i * 10] : [])); return cuts.every((at, i) => !i || at - cuts[i - 1] >= 150); }), true);
  check('Weinen: in der Pause hängt nur der Kopf, ab und zu ein Schluchzer; der matte König weint im Liegen und liegt in der Pause still', [new Set(Array.from({ length: 40 }, (_, i) => weepAt('p', 1 + i / 41))), new Set(tears('k', true)), weepAt('k', 1.4, true)].map((x) => (x instanceof Set ? [...x].sort((a, b) => a - b) : x)), [[ANIM.weep[0], ANIM.weep[1]], ANIM.sob, DOWN]);
  check('Weinen: die Pfütze kommt spät und bleibt klein; alle Bilder liegen im Blatt', [[0, 2000, 4000, 8000, 60000].map(puddleAt), PUDDLE.length, [...Object.values(ANIM).flat(), ...PUDDLE].every((frame) => frame < UNIT.frames), new Set(Object.values(ANIM).flat()).size === Object.values(ANIM).flat().length, SHEET.width === UNIT.width * UNIT.frames], [[-1, -1, 0, 1, 1], 2, true, true, true]);
  const flippedScene = planScene(motion(START, 'e4'), 'slow', (square) => [7 - screen(square)[0], 7 - screen(square)[1]], { flipped: true });
  check('Umwandlung: Dame bei Gleichstand', ratePromotions({ q: { mate: 9 }, r: { mate: 12 }, b: { cp: 20 }, n: { cp: 0 } }), { best: 'q', words: { q: 'Beste Wahl', r: 'Auch gut', b: 'Viel schwächer', n: 'Viel schwächer' } });
  check('Umwandlung: bei Gleichstand wie die Rangliste', ratePromotions({ q: { cp: 0 }, r: { cp: -300 }, b: { cp: -700 }, n: { cp: 0 } }, 'n').best, 'n');
  const ranked = (...lines) => queenFirst(lines.map(([move, score]) => ({ pv: [move], ...score }))).map(({ pv }) => pv[0]).join(' ');
  check('Umwandlung: Rat zur Dame, wenn sie gleich gut ist', [ranked(['d2c1b', { mate: 2 }], ['d2c1q', { mate: 2 }], ['f7a7', { mate: 2 }]), ranked(['b2b1n', { mate: -2 }], ['b2b1q', { mate: -2 }]), ranked(['g7g8r', { cp: 900 }], ['a1a2', { cp: 899 }], ['g7g8q', { cp: 890 }]), ranked(['g7g8r', { mate: 9 }], ['g7g8q', { mate: 11 }])], ['d2c1q d2c1b f7a7', 'b2b1q b2b1n', 'g7g8q g7g8r a1a2', 'g7g8q g7g8r']);
  check('Umwandlung: Rat bleibt, wenn die Dame schwächer ist, anderswo steht oder früher matt wird', [ranked(['g7g8n', { mate: 1 }], ['g7g8q', { cp: 900 }]), ranked(['g7g8r', { mate: 2 }], ['g7g8q', { mate: 4 }]), ranked(['g7g8r', { cp: 600 }], ['g7g8q', { cp: 0 }]), ranked(['g7h8n', { cp: 900 }], ['g7g8q', { cp: 900 }]), ranked(['g7g8n', { mate: -5 }], ['g7g8q', { mate: -2 }]), ranked(['g7g8n', { cp: -2500 }], ['g7g8q', { mate: -2 }]), ranked(['e2e4', { cp: 30 }], ['d2d4', { cp: 30 }]), queenFirst([]).length], ['g7g8n g7g8q', 'g7g8r g7g8q', 'g7g8r g7g8q', 'g7h8n g7g8q', 'g7g8n g7g8q', 'g7g8n g7g8q', 'e2e4 d2d4', 0]);
  check('Umwandlung: Springer setzt sofort matt', ratePromotions({ q: { cp: 500 }, r: { cp: 100 }, b: { cp: 0 }, n: { mate: 1 } }).best, 'n');
  check('Umwandlung: Dame wäre patt', ratePromotions({ q: { cp: 0, stalemate: true }, r: { mate: 6 }, b: { cp: 40 }, n: { cp: 0 } }), { best: 'r', words: { r: 'Beste Wahl', b: 'Viel schwächer', q: 'Patt!', n: 'Viel schwächer' } });
  const reasonOf = (best, scores) => promotionReason(best, scores);
  check('Umwandlung, warum: Dame setzt sofort matt', reasonOf('q', { q: { mate: 1 }, r: { cp: 500 }, b: { cp: 0 }, n: { cp: 0 } }), 'Mit der Dame ist der Gegner sofort matt.');
  check('Umwandlung, warum: nur der Springer setzt matt', reasonOf('n', { q: { cp: 800 }, r: { cp: 500 }, b: { cp: 0 }, n: { mate: 1 } }), 'Mit dem Springer ist der Gegner sofort matt. Mit einer Dame wäre er es nicht.');
  check('Umwandlung, warum: Dame wäre patt', reasonOf('r', { q: { cp: 0, stalemate: true }, r: { mate: 3 }, b: { cp: 0, stalemate: true }, n: { cp: 0 } }).startsWith('Eine Dame würde den Gegner patt setzen'), true);
  check('Umwandlung, warum: Springergabel', reasonOf('n', { q: { cp: 0 }, r: { cp: -200 }, b: { cp: -300 }, n: { cp: 900, check: true, forks: [{ type: 'q', square: 'd7' }] } }), 'Der Springer gibt Schach und greift zugleich die Dame auf d7 an. Sobald der König ausgewichen ist, schlägst du sie.');
  check('Umwandlung, warum: wird sofort geschlagen', reasonOf('q', Object.fromEntries(['q', 'r', 'b', 'n'].map((t) => [t, { cp: 0, taken: true }]))), 'Der Gegner kann die neue Figur gleich schlagen. Darum ist es fast egal, welche du nimmst.');
  check('Umwandlung, warum: gleich gut wie die Dame', reasonOf('n', { q: { cp: 0 }, r: { cp: -300 }, b: { cp: -500 }, n: { cp: 0 } }), 'Ein Springer ist hier genauso gut wie eine Dame. Chessie nimmt den Springer, du kannst aber auch die Dame nehmen.');
  check('Umwandlung, warum: Dame mit Matt in 3', reasonOf('q', { q: { mate: 3 }, r: { mate: 6 }, b: { cp: 0 }, n: { cp: 0 } }), 'Die Dame ist die stärkste Figur: Sie zieht wie Turm und Läufer zusammen. Mit ihr setzt du in 3 Zügen matt.');
  check('Umwandlung, warum: Stockfish findet etwas Besseres', reasonOf('r', { q: { cp: 50, reply: 'Txe8' }, r: { cp: 600 }, b: { cp: 0 }, n: { cp: 0 } }), 'Chessie hat alle vier Figuren durchgerechnet: Mit dem Turm stehst du hier besser als mit einer Dame. Nach einer Dame zieht der Gegner Txe8.');
  check('Umwandlung, warum: mit der Dame nur remis (Saavedra)', reasonOf('r', { q: { cp: 0, reply: 'Tc4+' }, r: { mate: 7 }, b: { mate: -19 }, n: { cp: -900 } }), 'Chessie hat alle vier Figuren durchgerechnet: Mit dem Turm stehst du hier besser als mit einer Dame. Nach einer Dame zieht der Gegner Tc4+, danach reicht es nur noch zum Remis.');
  noticeTests(check);

  // Bausteine der Stimme: Züge, Einstufung, und zu allem, was gesagt wird, gibt es eine Aufnahme
  const voiced = new Set(allPhrases().map(({ text }) => text));
  whyTests(check, voiced);
  endgameTests(check);
  coachTests(check, voiced);
  adviceTests(check, voiced);
  const phrase = (fen, san) => movePhrase(new Chess(fen).move(san)).join(' ');
  check('Stimme: Zug und Schlagen', [phrase(START, 'Nf3'), phrase('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5')], ['Springer f3.', 'Bauer schlägt d5.']);
  check('Stimme: zwei Springer können hin', phrase('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1', 'Nbd2'), 'Springer d2. Von der b-Linie aus.');
  check('Stimme: zwei Türme auf einer Linie', phrase('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1', 'R1a3'), 'Turm a3. Von der ersten Reihe aus.');
  check('Stimme: zwei Bauern können schlagen', phrase('4k3/8/8/3p4/2P1P3/8/8/4K3 w - - 0 1', 'cxd5'), 'Bauer schlägt d5. Von der c-Linie aus.');
  check('Stimme: Rochade, en passant, Umwandlung', [phrase('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'O-O-O'), phrase('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6'), phrase('1r6/P6k/8/8/8/8/8/K7 w - - 0 1', 'axb8=N')], ['Lange Rochade.', 'Bauer schlägt d6. En passant.', 'Bauer schlägt b8. Umwandlung zum Springer.']);
  const reply = explainMistake('4k3/8/8/3r4/8/8/8/3RK3 w - - 0 20', { cp: 500, pv: ['d1d5', 'e8e7'] });
  check('Stimme: Patzer mit Grund und besserem Zug', gradePhrases({ grade: 'blunder', better: ['Dame d2.'], reason: reply }), ['Das war ein Patzer.', 'Denn der Gegner kann darauf spielen:', 'Turm schlägt d5.', 'Das kann dich einen Turm kosten.', 'Niemand deckt ihn.', 'Darum wäre besser gewesen:', 'Dame d2.']);
  check('Stimme: guter Zug bleibt unkommentiert', gradePhrases({ grade: 'good' }), []);
  // Abwechslung: gleichwertige Sätze wechseln sich ab, Lehrsätze kommen von selbst in jeder Fassung höchstens einmal
  const variety = new Variety(() => 0);   // Zufall fest: bei Gleichstand der vordere
  const speak = (build) => { variety.begin(); const texts = build(); variety.note(texts); return texts.join(' '); };
  check('Abwechslung: jeder Anfang einmal, dann von vorn', Array.from({ length: LEADS.best.length + 1 }, () => speak(() => variety.frame(true)[0])), [...LEADS.best, LEADS.best[0]]);
  variety.clear();
  // gemischt, mal mit und mal ohne etwas davor: nie zweimal hintereinander dieselbe Einleitung
  const openings = Array.from({ length: 40 }, (_, i) => { const text = speak(() => variety.frame(i % 5 === 2 || i % 7 === 3).flat()); variety.turn++; return text; });
  check('Abwechslung: nie zweimal hintereinander dieselbe Einleitung', openings.filter((text, i) => text && text === openings[i - 1]), []);
  check('Abwechslung: alle Anfänge und Schlüsse kommen vor', new Set(openings).size, LEADS.best.length + TAILS.length);
  const gain = [{ kind: 'wins', say: [gainPhrase('einen Bauern')] }, { kind: 'center', say: [WHY.center] }], swap = [{ kind: 'trade', say: [WHY.trade] }];
  const won = Array.from({ length: 5 }, () => speak(() => variety.reasons(gain, false)));
  check('Abwechslung: ein Gewinn wird jedes Mal genannt, immer anders', [new Set(won).size, won[0] === won[3], won.every(Boolean)], [3, true, true]);
  const swaps = 1 + OTHERS[WHY.trade].length;
  check('Abwechslung: Lehrsatz in jeder Fassung einmal, dann nur noch auf Wunsch', [...Array(swaps + 1).fill(false), true].map((asked) => Boolean(speak(() => variety.reasons(swap, asked)))), [...Array(swaps).fill(true), false, true]);
  check('Abwechslung: in einer Ansage nicht zweimal derselbe Satz', new Set(speak(() => [...variety.vary(gain[0].say), '|', ...variety.reasons(gain, false)]).split(' | ')).size, 2);
  variety.clear();
  {
    const free = new Variety(() => 0.99);
    const once = Array.from({ length: LEADS.best.length * 3 }, () => { free.begin(); const [[text]] = free.frame(true); free.note([text]); return text; });
    check('Abwechslung: mit Zufall jeder Anfang einmal je Runde, keine feste Reihenfolge, nie zweimal hintereinander', [once[0], new Set(once.slice(0, LEADS.best.length)).size, once.slice(0, LEADS.best.length).join() === LEADS.best.join(), once.some((text, i) => text === once[i - 1])], [LEADS.best[0], LEADS.best.length, false, false]);
  }
  check('Abwechslung: neue Partie, wieder von vorn', [variety.frame(false), speak(() => variety.reasons(swap, false))], [[[LEADS.best[0]], []], WHY.trade]);
  check('Abwechslung: nach „Damit verhinderst du das Matt.“ kein zweites „Damit“', speak(() => variety.vary([protectPhrase('b')], WHY.stopsMate)), 'So rettest du deinen Läufer.');
  check('Abwechslung: zwei Gründe fangen verschieden an', new Set(speak(() => variety.vary([gainPhrase('einen Turm'), attackPhrase('q')])).split(/(?<=\.) /).map((text) => text.split(' ')[0])).size, 2);
  const known = new Set(allPhrases().map(({ text }) => text));
  check('Abwechslung: jede Fassung ist ein Baustein', [...Object.entries(OTHERS).flat(2), ...TAILS].filter((text) => !known.has(text)), []);
  check('Gabel mit zwei gleichen Figuren', reasons('r3r2k/8/8/3N4/8/8/8/6K1 w - - 0 20', 'd5c7').find((r) => r.kind === 'fork').text, 'Gabel! Dein Springer greift zwei Türme gleichzeitig an.');
  check('Schach der gezogenen Figur', reasons('4k3/8/8/8/8/8/8/R5K1 w - - 0 20', 'a1a8').find((r) => r.kind === 'check').text, 'Dein Turm gibt Schach, darum muss der Gegner sofort reagieren.');
  check('Abzugsschach: nicht die gezogene Figur gibt Schach', reasons('4k3/8/8/8/4B3/8/8/4R1K1 w - - 0 20', 'e4b1').find((r) => r.kind === 'check').text, WHY.discovered);
  // viele Stellungen: aus festen Partien je Zug die Gründe aller Züge, mit und ohne Matt in Sicht
  const missing = new Set();
  let luck = 7;
  const draw = (n) => { luck = (luck * 48271) % 2147483647; return luck % n; };
  for (const fen of [START, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1']) {
    const play = new Chess(fen);
    for (let ply = 0; ply < 40 && !play.isGameOver(); ply++) {
      const moves = play.moves({ verbose: true });
      for (const move of moves) {
        const uci = move.from + move.to + (move.promotion || '');
        const why = [{ cp: 40 }, { mate: 2 + draw(4) }, { mate: 9 }].flatMap((score) => [...reasons(play.fen(), uci, { score }), ...reasons(play.fen(), uci, { score, who: 'er' }).filter((r) => ['mate', 'forced-mate', 'fork', 'wins', 'promotion', 'pin', 'skewer', 'attack', 'check'].includes(r.kind))].flatMap((r) => r.say));
        for (const text of [...movePhrase(move), ...why]) if (!voiced.has(text)) missing.add(text);
      }
      const move = play.move(moves[draw(moves.length)]);
      for (const view of [{ mode: 'play', color: 'w' }, { mode: 'play', color: 'b' }, { mode: 'analyse' }]) {
        const event = eventOf(move, play, view);
        if (event) for (const text of [event.name, event.more]) if (!voiced.has(text)) missing.add(text);
      }
    }
  }
  check('Stimme: alles Gesagte ist vertont', [...missing], []);
  check('Stimme: Partieende ist vertont', [['7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', 'w'], ['7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', 'b'], ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'w'], ['7k/8/6K1/8/8/8/8/8 b - - 0 1', 'w'], ['7k/8/6K1/8/8/8/8/R7 b - - 100 80', 'w']].every(([fen, color]) => voiced.has(resultOf(new Chess(fen), { mode: 'play', color }).say)), true);
  // Satzbau: wessen Figur, Vorschlag ist nicht vorbei, Verbindung mit dem Satz davor
  const spokenReasons = [...Object.values(WHY), ...Object.values(THEIRS), ...Object.entries(OTHERS).flat(2)];
  check('Satzbau: keine Figur ohne Besitzer', spokenReasons.filter((text) => /\b(Der|der|den|Die|die|eine) (König|Figur|Dame|Läufer|Turm|Bauer)\b/.test(text) && !/Turm kommt ins Spiel|Grundreihe|dich eine Figur|eine Figur schützend|die Figur, die dir|(gewinnst|gewinnt|holst) (du )?(dir )?eine|verlierst du eine/.test(text) && !text.startsWith('Das gewinnt')), []);
  check('Satzbau: ein Vorschlag ist noch nicht passiert', spokenReasons.filter((text) => /\b(war|ist jetzt|steht jetzt|hat gewonnen)\b/.test(text)), []);
  const guard = (fen, uci, threatUci) => parries(fen, uci, threatUci);
  const before = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
  check('„Darum“ nur, wenn der Zug die Drohung abwehrt', [guard(before, 'g7g6', 'h5f7'), guard(before, 'g8f6', 'h5f7'), guard('4k3/8/8/3r4/8/8/8/3RK3 w - - 0 1', 'd1a1', 'd5d1'), guard('4k3/8/8/3r4/8/8/7P/3RK3 w - - 0 1', 'h2h3', 'd5d1'), guard('4k3/8/8/3r3N/8/8/7P/4K3 w - - 0 1', 'h2h3', 'd5h5')], [true, false, true, true, false]);
  check('Stimme: kein grosses „Der“ mitten im Satz', [...voiced].filter((text) => /[a-zäöü,] (Der|Die|Das|Den) /.test(text)), []);
  check('Stimme: kein Doppelpunkt vor einem ganzen Satz', [...voiced].filter((text) => /: [A-ZÄÖÜ]/.test(text)), []);
  check('Ruhe: der Turm steht still', [...Array(12).keys()].map((tick) => idleFrame(tick, 0, true, 'r')).join(''), '000000000000');
  lessonTests(check);
  await glowTests(check);
  keysTests(check);
  relationsTests(check);
  await openingTests(check);
  danceTests(check);
  saluteTests(check);
  notebookTests(check);
  fullscreenTests(check);
  recallTests(check);
  check('Stimme: jede hat eigenen Namen, eigenen Ordner und stellt sich vor', [new Set(VOICES.map((v) => v.id)).size, new Set(VOICES.map((v) => v.folder)).size, VOICES.every((v) => v.hello.includes(v.name) && v.label.includes(v.name) && v.folder.endsWith('/'))], [VOICES.length, VOICES.length, true]);
  // Stimme: zwei Sätze, der zweite doppelt so laut → am Schluss gleich laut
  const hum = (seconds, height) => Array.from({ length: seconds * 8000 }, (_, i) => height * Math.sin(i / 3));
  const parts = levels(Float32Array.from([...hum(1, 0.05), ...hum(0.5, 0), ...hum(1, 0.1)]), 8000);
  check('Stimme: jeder Satz für sich', parts.map((p) => [p.from, p.to]), [[0, 1], [1.5, 2.5]]);
  check('Stimme: danach gleich laut', parts.map((p, i) => (p.gain * [0.05, 0.1][i] / Math.SQRT2).toFixed(3)), ['0.080', '0.080']);
  // Teile: leise und laut, mit Stille darum, 0,5 s Pause → gleich laut, die Pause wie bestellt, Anfang und Ende weich
  const still = (seconds) => Array(seconds * 8000).fill(0), take = (height) => Float32Array.from([...still(0.3), ...hum(1, height), ...still(0.4)]);
  const line = joined([take(0.05), take(0.2)], [0.5], 8000), power = (from, to) => Math.sqrt(line.slice(from * 8000, to * 8000).reduce((sum, v) => sum + v * v, 0) / ((to - from) * 8000)).toFixed(3);
  check('Stimme: zwei Teile, Länge und Pause', [(line.length / 8000).toFixed(2), power(1.1, 1.5)], ['2.62', '0.000']);
  check('Stimme: beide Teile gleich laut', [power(0.2, 0.9), power(1.7, 2.4)], ['0.080', '0.080']);
  check('Stimme: Teile beginnen und enden still', [line[0], line.at(-1)].map(Math.abs), [0, 0]);
  check('Szene: Blick bei gedrehtem Brett', [pawnMove.actors[0].face, flippedScene.actors[0].face, takes.p.actors[0].face, takes.p.victims[0].face], [1, -1, -1, 1]);
  // Schnee (snow.js): nur wenn er zum Aussehen gehört, nur mit Bewegung, nur im sichtbaren Tab
  const winter = { snow: 'on', motion: 'on', hidden: false };
  check('Schnee: nur wenn er zum Aussehen gehört, mit Bewegung und im sichtbaren Tab', [winter, { ...winter, snow: undefined }, { ...winter, motion: 'off' }, { ...winter, hidden: true }, { ...winter, motion: undefined }].map(snowing), [true, false, false, false, true]);
  check('Schnee: solange die Figuren tanzen, stehen die Flocken still', [{ ...winter, dancing: true }, { ...winter, dancing: false }].map(snowing), [false, true]);
  check('Schnee: 10 bis 20 Flocken; Farbe nach dem Feld darunter (a8 und h1 hell, a1 dunkel)', [COUNT >= 10 && COUNT <= 20, onLight(0, 0), onLight(399, 399), onLight(0, 399), onLight(50, 0)], [true, true, true, false, false]);
  let dice = 1; const roll = () => (dice = (dice * 16807) % 2147483647) / 2147483647; // fester Zufall
  const flakes = Array.from({ length: 40 }, () => makeFlake(roll)), tops = flakes.map((f) => f.y);
  fall(flakes, 0.5, roll);
  check('Schnee: jede Flocke fällt, die fernen langsamer', [flakes.every((f, i) => f.y > tops[i] || f.y === -3), flakes.every((f) => f.speed >= KINDS[f.kind].speed[0] && f.speed <= KINDS[f.kind].speed[1]), KINDS.every((k, i) => !i || k.speed[0] > KINDS[i - 1].speed[0])], [true, true, true]);
  for (let i = 0; i < 400; i++) fall(flakes, 0.5, roll);
  check('Schnee: bleibt über dem Brett und auf ganzen Bildpunkten', [flakes.length, flakes.every((f) => f.y >= -3 && f.y <= BOARD + 3 + 11 && f.x >= 0 && f.x < BOARD), flakes.every((f) => place(f).every(Number.isInteger)), Math.abs(KINDS.reduce((sum, k) => sum + k.share, 0) - 1) < 1e-9], [40, true, true, true]);
  // Spielraum für Partien gegen ein Gegenüber (room-rules.js, gilt im Dienst worker/ und in der App)
  const seats0 = emptyGame(), tokenA = 'a'.repeat(24), tokenB = 'b'.repeat(24);
  seats0.seats.b = seatFor(seats0, tokenA, 'b') === 'b' ? tokenA : null;
  check('Spielraum: der Erste wählt, der Zweite nimmt die andere Farbe, ein Dritter bleibt draussen, Wiederkehr behält die Farbe', [seats0.seats.b === tokenA, seatFor(seats0, tokenB), (seats0.seats.w = tokenB, seatFor(seats0, 'c'.repeat(24))), seatFor(seats0, tokenA)], [true, 'w', null, 'b']);
  check('Spielraum: Züge nur zu zweit, nur wer dran ist, nur erlaubte, nur aktuelle', [checkMove({ ...emptyGame(), seats: { w: tokenA, b: null } }, 'w', 'e2e4', 0), checkMove(seats0, 'b', 'e7e5', 0), checkMove(seats0, 'w', 'e2e5', 0), checkMove(seats0, 'w', 'e2e4', 1), checkMove(seats0, 'w', 'e2e4x', 0), checkMove(seats0, 'w', 'e2e4', 0)], ['alone', 'turn', 'illegal', 'stale', 'form', null]);
  const roomMated = { ...seats0, moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] }, roomGaveUp = { ...seats0, moves: ['e2e4'], resigned: 'w' };
  check('Spielraum: nach Matt oder Aufgabe kein Zug und kein Aufgeben mehr', [checkMove(roomMated, 'w', 'a2a3', 4), canResign(roomMated), checkMove(roomGaveUp, 'b', 'e7e5', 1), canResign(roomGaveUp), canResign(seats0)], ['over', false, 'over', false, true]);
  check('Spielraum: Raumcode aus dem Link, nur gültige', [codeIn('#partie-ab2cd3ef'), codeIn('#partie-ab2cd3e'), codeIn('#partie-abcdef01'), codeIn('#z=e2e4'), CODE.test([...ALPHABET].slice(0, 8).join('')), /[ilo01]/.test(ALPHABET)], ['ab2cd3ef', null, null, null, true, false]);
  check('Aufgegeben: Sieg für die andere Seite, mit Satz für die Stimme', [resignResult('w', 'b').kind, resignResult('w', 'b').say, resignResult('b', 'b').kind, resignResult('b', 'b').title], ['win', 'Dein Gegenüber hat aufgegeben. Darum hast du gewonnen!', 'lose', 'Aufgegeben']);
  const foolsMate = new Chess(); for (const m of ['f3', 'e5', 'g4', 'Qh4']) foolsMate.move(m);
  check('Matt gegen ein Gegenüber: nicht Chessie hat gewonnen', [resultOf(foolsMate, { mode: 'play', color: 'w', rival: true }).text, resultOf(foolsMate, { mode: 'play', color: 'w' }).text.endsWith('Chessie gewonnen.')], ['Dein König ist angegriffen und hat keinen Ausweg mehr. Darum hat dein Gegenüber gewonnen.', true]);
  return results;
}
