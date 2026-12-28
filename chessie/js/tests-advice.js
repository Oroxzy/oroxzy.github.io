// Tests zu den Tipps (advice.js) und zu den Funden aus den 600 Testpartien vom 27.12.2026; läuft in tests-core.js mit. Die Stellungen
// stammen aus diesen Partien
import { advice, fittingLeads, hintPhrases, nearMate } from './advice.js';
import { coachSteps, feedbackTexts } from './coach.js';
import { explainMove, explainMistake, freeFirst, asRated, mainReason, priceOf, stillFalls, threatStays } from './explain.js';
import { MEANS } from './judge.js';
import { LEADS, OTHERS, WHY, gradePhrases, movePhrase } from './phrases.js';
import { Variety } from './variety.js';
import { whyOver } from './why.js';
import { Chess } from '../vendor/chess.js/chess.js';

const line = (score, moves) => ({ ...score, pv: moves.split(' ') });
const PRAISE = /st[aä]rk|Gut wäre|guten Zug/i;

export function adviceTests(check, voiced) {
  const tell = (fen, lines, more = {}, variety = new Variety(() => 0)) => advice({ fen, lines: [lines].flat(), ...more }, variety);
  // jede Fassung, die in einer Partie vorkommen kann
  const often = (fen, lines, more) => { const variety = new Variety(() => 0.4); return Array.from({ length: 30 }, () => { variety.begin(); const texts = tell(fen, lines, more, variety); variety.note(texts); variety.turn++; return texts; }); };

  // ---------- 1: kurz vor dem Matt ----------
  const LAST = 'r1b1kbnr/pp2qppp/2n5/3p4/3p4/N5P1/PPPPKP1P/R1BQ1B1R w kq - 2 8', SOON = '1nb1k1nR/3pB1p1/r7/pBb1pNQ1/P2NP3/1PP5/5PP1/R4K2 b - - 0 25';
  const last = line({ mate: -1 }, 'e2f3 e7e4'), soon = line({ mate: -3 }, 'e5d4 h8g8 e8f7 g8f8 f7e6 f5g7');
  check('Tipp: Matt im nächsten Zug des Gegners, Chessie sagt es', tell(LAST, last), ['Dein bester Zug ist:', 'König f3.', WHY.mateStays]);
  check('Tipp: kein Lob bei Matt in höchstens drei Zügen, und nie ohne ein Wort dazu', [[LAST, last], [SOON, soon]].map(([fen, one]) => often(fen, one).concat(often(fen, one, { asked: false })).filter((texts) => PRAISE.test(texts.join(' ')) || !/Matt|länger durch/.test(texts.join(' '))).length), [0, 0]);
  check('Tipp: der erste Schritt lobt dann auch nicht', [last, soon, line({ cp: 40 }, 'e2f3')].map((one) => hintPhrases('e2', 'k', one, 0)), [['Schau auf e2.'], ['Schau auf e2.', WHY.delays], ['Schau auf e2.', 'Dein König dort hat einen guten Zug.']]);
  check('Tipp: Was als nahes Matt zählt', [-1, -3, -4, 2].map((mate) => nearMate({ mate })), [true, true, false, false]);
  check('Tipp: „stark“ nicht in verlorener Stellung, „der beste“ nicht, wenn ein anderer besser ist', [fittingLeads({ cp: -900 }, [{ cp: -900 }]), fittingLeads({ cp: 300 }, [{ cp: 300 }, { cp: 400 }]), fittingLeads({ cp: 300 }, [{ cp: 300 }, { cp: 290 }])].map(({ leads, tails }) => [leads.some((text) => PRAISE.test(text)), [...leads, ...tails].some((text) => /best|Besseres/.test(text)), leads.length > 4]), [[false, true, true], [true, false, true], [true, true, true]]);

  // ---------- 2: Chance verpasst, und eine Figur fällt ----------
  const OPEN = '4k3/8/2p5/8/B7/8/8/4K3 w - - 0 1', TRADE = '4k3/8/2p5/1n6/B7/8/8/4K3 w - - 0 1', played = new Chess(OPEN).move('Bb5'), lost = { kind: 'wins', falls: 'b', text: 'x' };
  check('Verpasst: was der Gegner jetzt holt, gehört dazu; nicht nach gleichem Tausch und nicht, wenn man selbst mattsetzt', [
    priceOf('missed', lost, OPEN, 'a4b5', line({ cp: 300 }, 'c6b5 e1e2 e8e7')) === lost, priceOf('blunder', lost, OPEN, 'a4b5', line({ cp: 300 }, 'c6b5 e1e2 e8e7')), priceOf('missed', lost, TRADE, 'a4b5', line({ cp: 0 }, 'c6b5 e1e2 e8e7')), priceOf('missed', lost, OPEN, 'a4b5', line({ mate: -2 }, 'c6b5 e1e2 e8e7'))], [true, null, null, null]);
  const price = explainMistake(played.after, line({ cp: 300 }, 'c6b5 e1e2 e8e7'), played), moment = { grade: 'missed', uci: 'a4b5', san: 'Lb5', phrase: movePhrase(played), before: OPEN, after: played.after, reply: 'c6b5', better: 'Txd4', loss: 12, gifted: false, why: [], letters: true };
  check('Verpasst mit Verlust: Die Tafel zeigt danach den Zug des Gegners', coachSteps({ ...moment, price }).map(({ title, text }) => [title, text.slice(0, 40)]), [['Du hast Lb5 gespielt', 'Da hast du eine Chance verpasst.'], ['Der Gegner kann jetzt cxb5 spielen', 'Das kann dich deinen Läufer kosten. Niem']]);
  check('Verpasst mit Verlust, kurz: beides in einem Schritt', coachSteps({ ...moment, price, short: 'chance' }).map(({ title, say }) => [title, say]), [['Der Gegner kann jetzt cxb5 spielen', ['Da hast du eine Chance verpasst.', 'Achtung, der Gegner droht:', 'Bauer schlägt b5.', 'Das kann dich deinen Läufer kosten.', 'Niemand deckt ihn.']]]);
  check('Verpasst ohne Verlust: ein Schritt wie bisher', coachSteps(moment).length, 1);
  const gift = { uci: 'd8d4', san: 'Dd4', phrase: ['Dame d4.'] };
  check('Verpasst mit Verlust nach einem Geschenk: nie „Das ist nicht schlimm“', [{}, { free: true }].flatMap((more) => coachSteps({ ...moment, ...more, price, gift, gifted: true })).some(({ text }) => /nicht schlimm/.test(text)), false);
  check('Verpasst mit Verlust: auch „Dein letzter Zug“ und die Stimme sagen es', [feedbackTexts({ ...moment, price })[1], gradePhrases({ grade: 'missed', better: ['Turm schlägt d4.'], reason: price, gifted: false }).slice(1, 4)], ['Und jetzt kann der Gegner cxb5 spielen. ' + price.text, [LEADS.threat[0], ...price.phrase, price.say[0]]]);
  check('Verpasst: Die Erklärung zum Stern behauptet nicht, der Zug mache nichts kaputt', /kaputt/.test(MEANS.missed), false);

  // ---------- 4: eine Figur fällt trotz des Tipps ----------
  const CORNER = 'rnb1kb1r/pp3p1p/6p1/2p1BP2/1P6/2N5/1PPQ1PPP/R3KBNR b KQkq - 0 10', corner = line({ cp: -2307 }, 'b8c6 e5h8 c8f5 h8f6 a7a6 b4c5');
  check('Tipp: Fällt trotzdem ein Turm, steht die Gefahr vor dem Rat', tell(CORNER, corner).slice(0, 5), [LEADS.threat[0], 'Läufer schlägt h8.', 'Das kann dich einen Turm kosten.', 'Dein bester Zug ist:', 'Springer c6.']);
  check('Tipp: aber nicht zweimal, und nicht in der Analyse', [{ warned: true }, { side: 'b' }, { threat: { uci: 'e5h8', mate: false } }].map((more) => tell(CORNER, corner, more).includes('Läufer schlägt h8.')), [false, false, false]);
  check('Tipp: Schiebt der Gegner zuerst Schach ein, fällt der Turm trotzdem; ist er gedeckt, droht nichts', [stillFalls('rnb1kb1r/pp3p1p/6p1/2p1BP2/1P6/2N5/1PPQ1PPP/R3KBNR b KQkq - 0 10', line({ cp: -2037 }, 'c8f5 f1b5 f5d7 e5h8 c5b4 b5d7 b8d7 c3d5 f8c5 d5f6'))?.san, stillFalls('r4rk1/p3bppp/2q1bn2/P3p3/3p3P/4P1P1/1P2KP2/RBB4R w - - 0 17', line({ cp: -2376 }, 'h1g1 e6g4 e2f1 c6c1 f1g2 c1c6'))], ['Lxh8', null]);
  check('Tipp: Wer selbst eine Figur dafür schlägt, tauscht nur; auch im Schach fällt die Dame', [stillFalls('r1b1k1n1/2pqbpp1/2n1p3/1P1P3p/p1p1PP2/P1P2N1r/4Q2P/R1B1K2R b KQq - 1 18', line({ cp: 756 }, 'h3f3 b5c6 e7h4 e1d1 d7d6 h1g1')), stillFalls('1nb3k1/rpp1b2p/4p1p1/p2Q2P1/3Pp3/P1P5/1P2P2P/2BRKrNR w K - 0 18', line({ cp: 190 }, 'e1f1 e6d5 h2h4 b8d7 f1f2 d7b6'))?.san], [null, 'exd5']);
  check('„Kümmere dich im nächsten Zug darum“ nur nach einem Schach', ['f1b5', 'a2a3'].map((uci) => threatStays('rnbqkbnr/ppp1pp1p/3p2p1/7Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 3', uci, 'g6h5')), [true, false]);

  // ---------- 5: was der Tipp schlägt ----------
  const says = (fen, one, more) => explainMove(fen, one, more).map(({ say }) => say.join(' '));
  check('Tipp: „König schlägt e8“ sagt, dass dort die Dame stand', says('1n2Q2N/4k3/r6p/1p3Bp1/3p4/4bPP1/PPK4n/6N1 b - - 0 36', line({ cp: 747 }, 'e7e8 g1e2 h2f3 h8g6 b8c6'), { last: { from: 'e2', to: 'e8', captured: 'q' } }), ['Damit schlägst du die gegnerische Dame.', 'Denn dein König muss aus dem Schach.']);
  check('Tipp: Wird zurückgeschlagen, ist es ein Tausch, oder man bekommt mehr', [says('3rkbnr/6pp/p3n3/4pqN1/P5bP/NPP1pP2/2Q3P1/R1B1K2R w k - 7 25', line({ cp: -161 }, 'g5e6 f5e6'))[0], says('8/7r/3bpkpP/p1pp4/qr3PB1/3NP1P1/3R1K2/2B4R w - - 4 54', line({ cp: -222 }, 'd3b4 c5b4 e3e4 d6c5 f2g2'))[0]], [WHY.trade, 'Damit schlägst du den gegnerischen Turm. Damit bekommst du mehr, als du hergibst.']);
  check('Tipp: ein Bauer ist keine Rede wert', says('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', line({ cp: 200 }, 'e4d5 e8e7')).some((text) => /schlägst du/.test(text)), false);
  check('Tipp: nach der Warnung nur noch, was der Zug schlägt', tell('1k1r3r/1pq2p2/4bn1p/3pB1p1/PPp5/6NP/2Q2PP1/RN3RK1 b - - 0 23', line({ cp: 275 }, 'c7e5 b1a3 d5d4 a3c4 e5c7'), { warned: true, brief: true, after: true, asked: false, threat: { uci: 'e5c7', mate: false } }), [LEADS.against[0], 'Dame schlägt e5.', 'Damit gewinnst du einen Läufer.', 'Niemand deckt ihn.']);
  check('Tipp: … auch wenn der Zug nur zurückschlägt', tell('2bk1bnr/r4p2/1p1P3p/pBP1P1P1/1pq1PB2/P4N2/6P1/RN2K2R w - - 0 26', line({ cp: 1002 }, 'b5c4 b6c5 a3b4 f8g7 b1d2 a5a4'), { last: { from: 'c8', to: 'c4', captured: 'b' }, warned: true, brief: true, after: true, asked: false, threat: { uci: 'c4b5', mate: false } }).slice(1), ['Läufer schlägt c4.', 'Damit gewinnst du eine Dame.']);

  // ---------- 6: die freie Figur ----------
  const first = (fen, ...lines) => freeFirst(fen, lines)[0].pv[0], LIB = '4k3/2BN4/8/4P3/2p4p/P7/1P1R4/1b1RK3 w - - 1 43';
  check('Rat: Eine Figur steht frei, und der ruhige Zug ist kaum besser: zuerst nehmen', [first(LIB, line({ cp: 2877 }, 'd2f2 b1d3 d7c5 d3f5'), line({ cp: 2036 }, 'd1b1 e8f7 c7d6 h4h3')), first('2rq3k/8/4B1RP/2pR4/5P2/p5P1/8/2B3K1 w - - 0 70', line({ cp: 963 }, 'c1d2 a3a2 d5d8 h8h7'), line({ cp: 884 }, 'd5d8 c8d8 c1a3 d8d1'))], ['d1b1', 'd5d8']);
  check('Rat: nicht, wenn der andere Zug klar besser ist, bald mattsetzt oder eine Gabel ist', [
    first(LIB, line({ cp: 500 }, 'd2f2 b1d3'), line({ cp: 200 }, 'd1b1 e8f7 c7d6 h4h3')), first(LIB, line({ mate: 3 }, 'd2f2 b1d3'), line({ cp: 2036 }, 'd1b1 e8f7 c7d6 h4h3')), first(LIB, line({ mate: 4 }, 'd2f2 b1d3'), line({ mate: 8 }, 'd1b1 e8f7 c7d6 h4h3')),
    first('r2qbk2/2p4p/1pn1pPr1/p5N1/1bPp2nP/3Q4/PB1PBP2/R2N1K1R w - - 0 24', line({ cp: 597 }, 'g5e6 f8g8 e6d8 a8d8'), line({ cp: 537 }, 'e2g4 d8d6 g5h7 f8g8'))], ['d2f2', 'd2f2', 'd2f2', 'g5e6']);
  const same = [line({ cp: 30 }, 'e2e4'), line({ cp: 25 }, 'd2d4')];
  const rated = [line({ cp: 2877 }, 'd2f2 b1d3 d7c5 d3f5'), line({ cp: 2036 }, 'd2b2 b1d3'), line({ cp: 2036 }, 'd2d1 e8f7 c7d6 h4h3 e1f2 f7g7')], lifted = freeFirst('4k3/2BN4/8/4P3/2p4p/P7/3R4/3bK3 w - - 1 43', rated);
  check('Rat: Eingestuft wird nach Stockfishs Reihenfolge, ausser man spielt den vorgerückten Zug', [lifted, asRated(lifted), asRated(lifted, 'd2d1'), asRated(rated), asRated([])].map((lines) => lines.map(({ pv }) => pv[0])), [['d2d1', 'd2f2', 'd2b2'], ['d2f2', 'd2b2', 'd2d1'], ['d2d1', 'd2f2', 'd2b2'], ['d2f2', 'd2b2', 'd2d1'], []]);
  // derselbe Schlag, nur später: dann gleich, auch wenn der Springer in der Ecke danach verloren geht
  check('Rat: den Turm gleich nehmen statt drei Züge später', first('r1bqk1nr/pppp1pb1/8/4p1pp/2P1P3/BP3N2/P1nPKPPP/RN3B1R b kq - 1 9', line({ cp: 1136 }, 'g5g4 f3e1 c2a1 e2d1 h8h6 a3b2'), line({ cp: 1126 }, 'd7d6 e2d1 c2a1 a3b2 g5g4 f3e1'), line({ cp: 1125 }, 'c2a1 e2d1 g5g4 f3e1 h8h6 a3b2')), 'c2a1');
  check('Rat: den Springer gleich nehmen statt nach der Rochade', first('r1bqk2r/3nb3/pp1pPnp1/2p1p2p/B1P1P3/2N4P/PP3PP1/R1BQK2R w KQkq - 1 14', line({ cp: 166 }, 'e1g1 e8g8 e6d7 c8d7'), line({ cp: 160 }, 'e6d7 c8d7 e1g1 e8g8')), 'e6d7');
  check('Rat: sonst bleibt die Reihenfolge, wie sie ist', freeFirst('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', same) === same, true);

  // ---------- 8: Kleines ----------
  check('Tipp: Ein Abzug auf die Dame ist kein ruhiger Zug', says('4k2r/2pq3p/Q1nr3p/5p2/P4n1P/1PP1P1b1/5PP1/R2NKB1R b KQk - 0 20', line({ cp: 492 }, 'c6b4 f1b5 f4d3 e1e2 b4a6'))[0], 'Damit greifst du die gegnerische Dame an.');
  check('Hauptgrund: Nimmt der bessere Zug umsonst einen Turm, sagt das mehr als „behältst du deinen Läufer“', mainReason('4r3/8/6Pk/2KP4/B4p2/5P2/8/5q2 w - - 0 87', 'a4b3', line({ cp: -773 }, 'a4e8 f1f3 e8d7 f3e3 c5c6'), line({ cp: 1538 }, 'f1c1 b3c2 c1c2 c5d6 h6g6')).kind, 'wins');
  const other = { pick: (list) => list.at(-1), vary: (list) => list.map((words) => OTHERS[words]?.at(-1) || words) };
  check('Kurz: „Dann verlierst du …“ nie ohne den Zug des Gegners davor', coachSteps({ ...moment, grade: 'mistake', reason: price, short: 'reply' }, other).map(({ say }) => say.some((text) => /^Dann /.test(text))), [false]);
  check('Kurz: auch nach „Chance verpasst“ kein „Dann verlierst du …“ gleich hinter dem Urteil', coachSteps({ ...moment, price, short: 'reply' }, other).map(({ text, say }) => [text, ...say].some((words) => /(^|[.!] )Dann /.test(words))), [false]);
  check('Matt: „die übrigen Fluchtfelder“ bewacht erst der letzte', whyOver(new Chess('1k2r3/ppp2pp1/7p/5b2/P7/1Pbq3P/2K2R2/4r3 w - - 0 34'), { mode: 'play', color: 'w' }).steps.flatMap(({ say }) => say).filter((text) => /Fluchtfelder/.test(text)), ['Sie bewacht auch die Fluchtfelder.', 'Er bewacht auch die Fluchtfelder.', 'Der Läufer dort bewacht die übrigen Fluchtfelder.']);

  // alles, was hier gesagt wird, gibt es als Aufnahme
  const all = [[LAST, last], [SOON, soon], [CORNER, corner]].flatMap(([fen, one]) => [...often(fen, one), ...often(fen, one, { asked: false })]).flat();
  check('Tipps: jeder Satz ist vertont', [...new Set(all)].filter((text) => !voiced.has(text)), []);
}
