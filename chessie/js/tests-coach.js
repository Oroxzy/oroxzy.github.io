// Tests zur Einstufung (judge.js), zu „Fehler erklären“ und zum Rückblick (coach.js); läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { gradeMove, tellable, stopsFor, keyMoments, GRADES, NOTABLE } from './judge.js';
import { explainMove, explainMistake, explainThreat, threatStays, moveCost, prizeOf } from './explain.js';
import { gradePhrases, gradeWords, movePhrase, inTheEnd, MORE, STILL, MISSED_MATE, REFUSE, HOW_IT_MOVES } from './phrases.js';
import { whyNot, whyIdle } from './refuse.js';
import { coachSteps, betterStep, feedbackTexts } from './coach.js';

export function coachTests(check, voiced) {
  const rate = (before, after, more) => gradeMove(before, after, more).grade;
  // ---------- Stufen ----------
  check('Stufen: bester, guter, ungenauer Zug, Fehler', [rate({ cp: 30 }, { cp: 25 }, { isBest: true }), rate({ cp: 30 }, { cp: 10 }), rate({ cp: 30 }, { cp: -50 }), rate({ cp: 30 }, { cp: -110 })], ['best', 'good', 'inaccuracy', 'mistake']);
  check('Stufen: Patzer nur, wenn wirklich etwas weg ist oder die Partie kippt', [rate({ cp: 30 }, { cp: -250 }, { lost: 0 }), rate({ cp: 30 }, { cp: -250 }, { lost: 3 }), rate({ cp: 30 }, { cp: -600 })], ['mistake', 'blunder', 'blunder']);
  check('Stufen: Matt zugelassen; in verlorener Stellung kein Patzer', [rate({ cp: 0 }, { mate: -2 }), rate({ cp: -800 }, { mate: -2 }), rate({ cp: -1500 }, { mate: -2 }), rate({ mate: -5 }, { mate: -2 })], ['blunder', 'mistake', 'inaccuracy', 'good']);
  check('Stufen: auch im Verlust kein Patzer', rate({ cp: -900 }, { cp: -1000 }), 'good');
  check('Stufen: ein langsameres Matt ist kein Fehler', rate({ mate: 2 }, { mate: 6 }), 'good');
  // der Gegner hat eben eine Dame hingestellt (vorher 50 %)
  check('Stufen: Geschenk übersehen, sonst nichts verdorben', rate({ cp: 900 }, { cp: 20 }, { earlier: 50 }), 'missed');
  check('Stufen: Geschenk übersehen und selbst etwas eingestellt', rate({ cp: 900 }, { cp: -400 }, { earlier: 50, lost: 5 }), 'blunder');
  check('Stufen: ohne Geschenk ist derselbe Verlust ein Patzer', rate({ cp: 900 }, { cp: 20 }, { earlier: 96 }), 'blunder');
  check('Stufen: Geschenk angenommen', [rate({ cp: 900 }, { cp: 890 }, { isBest: true, earlier: 50 }), rate({ cp: 900 }, { cp: 880 }, { earlier: 50 })], ['found', 'found']);
  check('Stufen: bester Zug ohne Geschenk', rate({ cp: 900 }, { cp: 900 }, { isBest: true, earlier: 95 }), 'best');
  check('Stufen: Dame weg in gewonnener Stellung ist nie „gut“, ein Springer nur „ungenau“', [rate({ cp: 2500 }, { cp: 1500 }, { lost: 9, hit: 9 }), rate({ cp: 2500 }, { cp: 2200 }, { lost: 3, hit: 3 })], ['mistake', 'inaccuracy']);
  // 12 Prozentpunkte: gegen „Anfänger“ noch ungenau, ab „Mittel“ ein Fehler; 17 mit verlorener Figur erst bei „Stark“ ein Patzer
  const strict = (before, after, more) => [0, 2, 4].map((level) => rate(before, after, { ...more, level }));
  check('Stufen: Strenge nach Spielstärke', [strict({ cp: 30 }, { cp: -100 }), strict({ cp: 30 }, { cp: -160 }, { lost: 3 })], [['inaccuracy', 'mistake', 'mistake'], ['mistake', 'mistake', 'blunder']]);
  check('Stufen: zu erklären sind nur drei', [NOTABLE.every((grade) => GRADES[grade]), NOTABLE], [true, ['missed', 'mistake', 'blunder']]);
  // ---------- verpasstes Matt, greifbarer Grund, grosser Gewinn ----------
  const mate = (n, after, level) => { const { grade, mate: left } = gradeMove({ mate: n }, after, { level }); return [grade, left]; };
  check('Stufen: verpasstes Matt in 1 und 2, auch wenn man weiter gewinnt', [mate(1, { cp: 1500 }, 0), mate(2, { cp: 1500 }, 0)], [['missed', 1], ['missed', 2]]);
  check('Stufen: Matt in 3 hört erst, wer gegen „Mittel“ oder stärker spielt', [mate(3, { cp: 1500 }, 0), mate(3, { cp: 1500 }, 2), mate(4, { cp: 1500 }, 5)], [['inaccuracy', 3], ['missed', 3], ['good', 0]]);
  check('Stufen: Matt verpasst und die Dame weg bleibt ein Patzer', mate(1, { cp: -800 }, 0), ['blunder', 1]);
  check('Stufen: ein langsameres Matt ist nicht verpasst', mate(2, { mate: 3 }, 0), ['good', 0]);
  check('Stufen: Matt in 1 ist auch verpasst, wenn danach noch eines bleibt', mate(1, { mate: 2 }, 0), ['missed', 1]);
  // die Turm-Leiter: Ta8 wäre matt, der Turm geht nach a7
  check('Stufen: eine Figur blieb umsonst stehen, auch in Gewinnstellung', [rate({ cp: 1300 }, { cp: 950 }, { offer: 3, level: 0 }), rate({ cp: 1300 }, { cp: 1250 }, { offer: 3, level: 0 }), rate({ cp: 1300 }, { cp: 950 }, { offer: 3, won: 1, level: 0 }), rate({ cp: 1300 }, { cp: 950 }, { offer: 1, level: 0 })], ['missed', 'good', 'good', 'good']);
  check('Stufen: wer schon verloren steht, wird für Kleines nicht mehr getadelt', [rate({ cp: -400 }, { cp: -1100 }, { lost: 3, level: 0 }), rate({ cp: -400 }, { cp: -1100 }, { lost: 3, hit: 3, level: 0 })], ['inaccuracy', 'mistake']);
  const ignored = { grade: 'missed', free: true }, halt = { grade: 'mistake', stopped: true };
  check('Anhalten: stehen gelassene Figur nicht kurz nach dem letzten Halt', [stopsFor({ 6: ignored }, 6), stopsFor({ 2: halt, 6: ignored }, 6), stopsFor({ 0: halt, 8: ignored }, 8), stopsFor({ 2: halt, 4: { grade: 'blunder' } }, 4), stopsFor({ 4: { grade: 'good' } }, 4)], [true, false, true, true, false]);
  check('Anhalten: stand der bessere Zug schon da, dann nur nach einem Fehler', [stopsFor({ 4: { grade: 'missed' } }, 4, true), stopsFor({ 4: { grade: 'mistake' } }, 4, true)], [false, true]);
  const sharp = [{ kind: 'wins' }], calm = [{ kind: 'quiet' }], told = { text: 'Das kann dich einen Turm kosten.' }, vague = { text: '' };
  check('Unterbrechen: Fehler mit Grund bleibt, ohne Grund nur ungenau', [tellable('mistake', { why: calm, reason: told, loss: 15 }), tellable('mistake', { why: calm, reason: vague, loss: 15 }), tellable('blunder', { why: calm, reason: vague, loss: 25 })], ['mistake', 'inaccuracy', 'inaccuracy']);
  check('Unterbrechen: droht nichts, war aber etwas zu holen, ist es eine verpasste Chance', [tellable('mistake', { why: sharp, reason: vague, loss: 15 }), tellable('blunder', { why: sharp, reason: vague, loss: 40 })], ['missed', 'missed']);
  check('Unterbrechen: verpasste Chance nur, wenn etwas zu holen war', [tellable('missed', { why: sharp }), tellable('missed', { why: calm }), tellable('missed', { why: calm, mate: 2 })], ['missed', 'inaccuracy', 'missed']);
  check('Unterbrechen: gekippte Partie und Patt bleiben Patzer', [tellable('blunder', { why: calm, reason: vague, loss: 45 }), tellable('blunder', { why: calm, reason: null, loss: 20 })], ['blunder', 'blunder']);
  check('Unterbrechen: Matt verpasst, sonst droht nichts', [tellable('mistake', { mate: 2, reason: vague }), tellable('mistake', { mate: 2, reason: told }), tellable('good')], ['missed', 'mistake', 'good']);
  check('Stufen: Dame gewonnen ist ein Lob wert, auch wenn man längst gewinnt', [rate({ cp: 2500 }, { cp: 2480 }, { isBest: true, earlier: 99, won: 9 }), rate({ cp: 2500 }, { cp: 2480 }, { earlier: 99, won: 3 }), rate({ cp: -2500 }, { mate: -2 }, { won: 9 })], ['found', 'good', 'inaccuracy']);
  check('Stufen: Opfer fürs Matt', [rate({ mate: 2 }, { mate: 1 }, { isBest: true, earlier: 98, hit: 4 }), rate({ mate: 2 }, { mate: 1 }, { isBest: true, earlier: 98, hit: 0 })], ['found', 'best']);
  const QUEEN = '3qk3/8/8/8/8/8/8/3RK3 w - - 0 20';
  check('Gewinn: Dame gegen Turm, Dame geschenkt, Damentausch', [prizeOf(QUEEN, 'd1d8', { pv: ['e8d8'] }), prizeOf(QUEEN, 'd1d8', { pv: ['e8e7'] }), prizeOf(QUEEN, 'd1d8', { pv: ['e8e7'] }, { captured: 'q' }), prizeOf(QUEEN, 'd1d2', { pv: ['d8d2'] })], [4, 9, 0, 0]);
  // ---------- was der Zug kostet ----------
  const HANG = 'r1bqkbnr/pppp1p1p/2n3p1/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4';     // weisse Dame h5 vom Bauern g6 angegriffen
  check('Kosten: Dame stehen gelassen', moveCost(HANG, 'b1c3', { pv: ['h5f3', 'g8f6', 'g1e2'] }, { pv: ['g6h5', 'g1f3', 'g8f6'] }), { lost: 9, hit: 9 });
  check('Kosten: Dame gerettet', moveCost(HANG, 'h5f3', { pv: ['h5f3'] }, { pv: ['g8f6'] }), { lost: 0, hit: 0 });
  check('Kosten: Partie zu Ende', moveCost(HANG, 'h5f3', { pv: ['h5f3'] }, null), { lost: 0, hit: 0 });
  // ---------- Erklärung ----------
  const moment = (fen, uci, before, reply, more) => {
    const game = new Chess(fen), move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) }), better = new Chess(fen).move({ from: before.pv[0].slice(0, 2), to: before.pv[0].slice(2, 4) });
    return { uci, san: 'Zug', before: fen, after: game.fen(), reply: reply?.pv[0] || '', reason: reply ? explainMistake(game.fen(), reply, move) : null, gift: null, better: 'besser', betterUci: before.pv[0], betterPhrase: movePhrase(better), why: explainMove(fen, before, { best: before }), still: false, ...more };
  };
  const hung = moment(HANG, 'b1c3', { cp: 0, pv: ['h5f3'] }, { cp: 900, pv: ['g6h5', 'g1f3', 'g8f6'] }, { grade: 'blunder', san: 'Sc3', better: 'Df3' });
  const steps = coachSteps(hung);
  check('Erklären: erst der eigene Zug, dann was droht', steps.map(({ title, text }) => [title, text]), [['Dein Zug: Sc3', 'Das war ein Patzer.'], ['Der Gegner kann jetzt gxh5 spielen', 'Der gegnerische Bauer schlägt deine Dame. Das kann dich deine Dame kosten.']]);
  check('Erklären: der bessere Zug wird dabei nicht verraten', JSON.stringify(steps).includes('Df3') || JSON.stringify(steps).includes('h5f3'), false);
  check('Erklären: Stellung, Pfeil und Geisterzug', [steps[1].fen === hung.after, steps[1].arrows, steps[1].move], [true, [{ from: 'g6', to: 'h5', kind: 'threat' }], { from: 'g6', to: 'h5' }]);
  check('Erklären: Trost, wenn man trotzdem gut steht', [coachSteps({ ...hung, still: true })[1].text.endsWith(STILL), coachSteps({ ...hung, still: true })[1].say.at(-1)], [true, STILL]);
  check('Erklären: der bessere Zug mit Grund, in der Stellung davor', [betterStep(hung).title, betterStep(hung).fen === HANG, betterStep(hung).text.length > 10, betterStep({ ...hung, betterUci: '' })], ['Besser wäre Df3 gewesen', true, true, null]);
  check('Erklären: Fehler, der die Partie mit Remis beendet', coachSteps({ ...hung, reply: '', reason: null }).map(({ text }) => text), ['Das war ein Patzer. Damit ist die Partie zu Ende, und niemand gewinnt.']);
  const GIFT = 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', gift = { uci: 'd8h4', san: 'Dh4' };
  const missed = moment(GIFT, 'd2d3', { cp: 1000, pv: ['f3h4', 'g8f6', 'h4f3'] }, { cp: 30, pv: ['h4d8'] }, { grade: 'missed', san: 'd3', better: 'Sxh4', gift, reason: null });
  check('Erklären: verpasste Chance zeigt zuerst den Fehler des Gegners', coachSteps(missed).map(({ title, arrows }) => [title, arrows[0].kind]), [['Der Gegner spielte Dh4', 'gift'], ['Du hast d3 gespielt', 'mine']]);
  check('Erklären: verpasste Chance ohne Zug davor', coachSteps({ ...missed, gift: null }).map(({ say }) => say), [[gradeWords('missed')[0]]]);
  check('Erklären: warum die Chance eine war', betterStep(missed).text, 'Dein Springer schlägt die gegnerische Dame. Damit gewinnst du eine Dame. Damit schützt du deinen Bauern auf e4.');
  const found = moment(GIFT, 'f3h4', { cp: 1000, pv: ['f3h4', 'g8f6', 'h4f3'] }, { cp: -1000, pv: ['g8f6'] }, { grade: 'found', san: 'Sxh4', gift, reason: null });
  check('Erklären: Lob', coachSteps(found).at(-1).text.startsWith('Gut gesehen! Dein Springer schlägt die gegnerische Dame.'), true);
  check('Erklären: Dame gegen Läufer heisst Dame', explainMistake('4k3/8/8/3b4/8/8/6Q1/7K b - - 0 1', { cp: 600, pv: ['d5g2', 'h1g2', 'e8e7', 'g2f3'] }).text, 'Der gegnerische Läufer schlägt deine Dame. Das kann dich deine Dame kosten. Du bekommst dafür nur den gegnerischen Läufer.');
  const left = { ...hung, mate: 1 }, idle = { ...missed, mate: 2, grade: 'missed' };
  check('Erklären: verpasstes Matt steht beim Patzer dabei', [coachSteps(left)[0].text, coachSteps(left)[0].say.at(-1), coachSteps(left).length], ['Das war ein Patzer. Du hättest sofort mattsetzen können.', MISSED_MATE[1], 2]);
  check('Erklären: verpasstes Matt allein, ohne den Zug zu verraten', coachSteps(idle).map(({ title, text }) => [title, text]), [['Du hast d3 gespielt', 'Da war mehr drin. Du hättest in zwei Zügen mattsetzen können.']]);
  check('Erklären: ohne Geschenk ist kein Fehler des Gegners die Rede', [coachSteps({ ...missed, gifted: false }).length, feedbackTexts({ ...missed, gifted: false }, true), gradeWords('missed', false).length, gradeWords('found', false).some((text) => /Gegner|Fehler/.test(text))], [1, ['Da war mehr drin.'], 2, false]);
  // ---------- Tafel und Stimme ----------
  check('Tafel: Patzer, verdeckt und offen', [feedbackTexts(hung, true).length, feedbackTexts(hung).at(-1)], [1, 'Darum wäre Df3 besser gewesen.']);
  check('Tafel: verpasste Chance, verdeckt und offen', [feedbackTexts(missed, true), feedbackTexts(missed).length], [['Der Gegner hat mit Dh4 einen Fehler gemacht.'], 2]);
  check('Tafel: Lob; zu guten Zügen steht nichts', [feedbackTexts(found).length, feedbackTexts({ ...found, grade: 'best' }), feedbackTexts({ ...found, grade: 'good' })], [1, [], []]);
  check('Stimme: Ungenaues bleibt unkommentiert', gradePhrases({ grade: 'inaccuracy', better: ['Dame f3.'] }), []);
  check('Stimme: verpasste Chance nennt den Zug und den Gewinn', gradePhrases({ grade: 'missed', better: missed.betterPhrase, why: missed.why[0].say }), ['Da hast du eine Chance verpasst.', 'Besser wäre gewesen:', 'Springer schlägt h4.', 'Damit gewinnst du eine Dame.']);
  check('Stimme: verpasstes Matt', [gradePhrases({ grade: 'missed', mate: 1, better: ['Dame h7.'] })[1], feedbackTexts(idle, true)], [MISSED_MATE[1], [MISSED_MATE[2]]]);
  const said = [left, idle, hung, { ...hung, still: true, grade: 'mistake' }, missed, found].flatMap((m) => [...coachSteps(m), betterStep(m)]).flatMap(({ say }) => say);
  check('Stimme: jeder Baustein der Erklärung hat eine Aufnahme', said.filter((text) => !voiced.has(text)), []);
  // ---------- Warum geht der Zug nicht? ----------
  const START = new Chess().fen(), no = (fen, ...pairs) => pairs.map((pair) => whyNot(new Chess(fen), pair.slice(0, 2), pair.slice(2)));
  check('Geht nicht: im Weg, falsche Gangart, erlaubt, fremde Figur', no(START, 'a1a4', 'c1e3', 'e2e5', 'g1g3', 'd1d2', 'e2e4', 'e7e5'), ['blocked', 'blocked', 'shape', 'shape', 'blocked', null, null]);
  check('Geht nicht: Bauer geradeaus blockiert, schräg ohne Beute, rückwärts', no('4k3/8/8/4p3/4P3/8/8/4K3 w - - 0 1', 'e4e5', 'e4d5', 'e4e3'), ['blocked', 'shape', 'shape']);
  check('Geht nicht: Schach zuerst abwehren; der König nicht auf ein angegriffenes Feld', no('4r1k1/8/8/8/8/8/P7/R3K3 w Q - 0 1', 'a2a3', 'e1e2', 'e1c1', 'e1d1'), ['check', 'exposed', 'check', null]);
  // Schwarz hat eben mit der Dame einen gedeckten Läufer geschlagen
  check('Erklären: Was man selbst dafür geschlagen hat, gehört dazu', explainMistake('4k3/8/8/8/8/3P4/4q3/4K3 w - - 0 1', { cp: 0, pv: ['e1e2', 'e8e7', 'e2e3', 'e7e6'] }, { captured: 'b', to: 'e2' }).text, 'Der gegnerische König schlägt deine Dame. Das kann dich deine Dame kosten. Du hast dafür nur den gegnerischen Läufer bekommen.');
  // der Bauer fällt sofort, der Läufer erst zwei Züge später
  check('Erklären: Kommt der Verlust später, stehen die Züge dazwischen da', explainMistake('rn4nr/4pkb1/2b2pp1/p2p2B1/3P3p/1PN2NPB/1P2PP1P/R3K2R b - - 1 16', { cp: 700, pv: ['h4g3', 'h2g3', 'f6g5', 'f3g5', 'f7f6', 'f2f4'] }).text, 'Der gegnerische Bauer schlägt deinen Bauern. Dann folgt zum Beispiel hxg3, fxg5. Am Ende verlierst du mehr, als du bekommst.');
  const stood = { grade: 'missed', free: true, gifted: false, uci: 'h2h3', san: 'h3', before: '4k3/8/8/8/8/1r6/PPP3PP/2KR3R w - - 2 2', after: '4k3/8/8/8/8/1r5P/PPP3P1/2KR3R b - - 0 2', better: 'cxb3', why: [] };
  check('Erklären: eine Figur blieb stehen', [coachSteps(stood)[0].text, coachSteps(stood)[0].say, feedbackTexts(stood, true), gradePhrases({ grade: 'missed', free: true, gifted: false })], ['Da war mehr drin. Du hättest eine Figur gewinnen können.', ['Da hast du eine Chance verpasst.', 'Du hättest eine Figur gewinnen können.'], ['Du hättest eine Figur gewinnen können.'], ['Da hast du eine Chance verpasst.', 'Du hättest eine Figur gewinnen können.']]);
  check('Sätze: der Verlust am Ende', [inTheEnd('eine Dame'), inTheEnd(MORE)], ['Am Ende kostet dich das deine Dame.', 'Am Ende verlierst du mehr, als du bekommst.']);
  // Bauer g6 droht die Dame h5 zu schlagen
  const hunted = 'rnbqkbnr/pp2pp1p/6p1/2ppP2Q/8/8/PPPP1PPP/RNB1KBNR w KQkq - 0 4';
  check('Drohung: bleibt nach einem Schach dazwischen, nicht nach dem Wegziehen', [threatStays(hunted, 'f1b5', 'g6h5'), threatStays(hunted, 'h5d1', 'g6h5')], [true, false]);
  check('Drohung: nur ein Bauer ist eine kleine', explainThreat('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', { cp: 60 }, { cp: 90, pv: ['d5e4', 'b1c3', 'g8f6', 'f1c4'] })?.small, true);
  check('Geht nicht: gefesselt', no('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1', 'e2c3', 'e2e4'), ['exposed', 'exposed']);
  check('Geht nicht: Rochade verstellt, verwirkt, durchs Schach', [no(START, 'e1g1'), no('4k3/8/8/8/8/8/8/4K2R w - - 0 1', 'e1g1'), no('4kr2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1'), no('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1', 'e1h1')].flat(), ['blocked', 'castle', 'castle', null, 'shape']);
  const idleAt = (fen, square) => whyIdle(new Chess(fen), square);
  check('Steht fest: im Schach, König ohne Ausweg, gefesselt, eingeklemmt', [idleAt('4r1k1/8/8/8/8/8/P7/R3K3 w Q - 0 1', 'a2'), idleAt('6k1/8/8/8/8/2n5/PP6/KR2R3 w - - 0 1', 'b1'), idleAt('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1', 'e2'), idleAt(START, 'a1'), idleAt('3rkr2/8/8/7b/8/8/8/2N1K1N1 w - - 0 1', 'e1')], ['check', null, 'exposed', null, 'exposed']);
  check('Steht fest: der König im Schach braucht Hilfe', idleAt('R5k1/3r1ppp/8/8/8/8/8/6K1 b - - 0 1', 'g8'), 'helpless');
  check('Geht nicht: jeder Grund hat einen Satz', ['check', 'helpless', 'exposed', 'blocked', 'castle'].every((why) => REFUSE[why]) && Object.keys(HOW_IT_MOVES).length === 6, true);
  // ---------- Rückblick ----------
  check('Rückblick: Beim Lob sagt die Stimme auch, wofür', coachSteps({ grade: 'found', uci: 'd1d8', san: 'Dd8', before: '3q2k1/8/8/8/8/8/8/3Q2K1 w - - 0 1', after: '3Q2k1/8/8/8/8/8/8/6K1 b - - 0 1', gifted: false, why: [{ text: 'x', say: ['Damit gewinnst du eine Dame.'] }] }).at(-1).say, ['Gut gesehen!', 'Damit gewinnst du eine Dame.']);
  const grades = { 0: { grade: 'good', loss: 1 }, 1: { grade: 'blunder', loss: 90 }, 2: { grade: 'mistake', loss: 12 }, 4: { grade: 'blunder', loss: 40 }, 6: { grade: 'missed', loss: 30 }, 8: { grade: 'found', loss: 0 }, 10: { grade: 'mistake', loss: 15 }, 12: { grade: 'blunder', loss: 60 } };
  const mine = (index) => index % 2 === 0;
  check('Rückblick: die drei teuersten eigenen Züge in der Reihenfolge der Partie', keyMoments(grades, 14, mine), [4, 6, 12]);
  check('Rückblick: nur bis zum Ende der Partie', keyMoments(grades, 5, mine), [2, 4]);
  check('Rückblick: bleibt Platz, kommt das Lob dazu', keyMoments({ 2: grades[2], 8: grades[8] }, 14, mine), [2, 8]);
  check('Rückblick: ein verpasstes Matt zählt mehr als ein kleiner Fehler, der grösste Gewinn kommt vor kleinen', [keyMoments({ 0: { grade: 'missed', loss: 0, mate: 1 }, 2: grades[2], 4: grades[2], 6: grades[6] }, 14, mine), keyMoments({ 0: { grade: 'found', won: 1 }, 2: { grade: 'found', won: 9 }, 4: { grade: 'found', won: 5 } }, 14, mine, 2)], [[0, 2, 6], [2, 4]]);
  check('Rückblick: nichts Besonderes', keyMoments({ 0: grades[0] }, 14, mine), []);
}
