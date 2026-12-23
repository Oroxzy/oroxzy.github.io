// Tests zur Einstufung (judge.js), zu „Fehler erklären“ und zum Rückblick (coach.js); läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { gradeMove, keyMoments, GRADES, NOTABLE } from './judge.js';
import { explainMove, explainMistake, moveCost } from './explain.js';
import { gradePhrases, gradeWords, movePhrase, STILL } from './phrases.js';
import { coachSteps, betterStep, feedbackTexts } from './coach.js';

export function coachTests(check, voiced) {
  const rate = (before, after, more) => gradeMove(before, after, more).grade;
  // ---------- Stufen ----------
  check('Stufen: bester, guter, ungenauer Zug, Fehler', [rate({ cp: 30 }, { cp: 25 }, { isBest: true }), rate({ cp: 30 }, { cp: 10 }), rate({ cp: 30 }, { cp: -50 }), rate({ cp: 30 }, { cp: -110 })], ['best', 'good', 'inaccuracy', 'mistake']);
  check('Stufen: Patzer nur, wenn wirklich etwas weg ist oder die Partie kippt', [rate({ cp: 30 }, { cp: -250 }, { lost: 0 }), rate({ cp: 30 }, { cp: -250 }, { lost: 3 }), rate({ cp: 30 }, { cp: -600 })], ['mistake', 'blunder', 'blunder']);
  check('Stufen: Matt zugelassen; in verlorener Stellung kein Patzer', [rate({ cp: 0 }, { mate: -2 }), rate({ cp: -800 }, { mate: -2 }), rate({ cp: -1500 }, { mate: -2 }), rate({ mate: -5 }, { mate: -2 })], ['blunder', 'mistake', 'inaccuracy', 'good']);
  check('Stufen: auch im Verlust kein Patzer', rate({ cp: -900 }, { cp: -1000 }), 'good');
  check('Stufen: ein langsameres Matt ist kein Fehler', rate({ mate: 1 }, { mate: 6 }), 'good');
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
  check('Erklären: erst der eigene Zug, dann was droht', steps.map(({ title, text }) => [title, text]), [['Dein Zug: Sc3', 'Das war ein Patzer.'], ['Jetzt droht gxh5', 'Der gegnerische Bauer schlägt deine Dame. Das kann dich deine Dame kosten.']]);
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
  // ---------- Tafel und Stimme ----------
  check('Tafel: Patzer, verdeckt und offen', [feedbackTexts(hung, true).length, feedbackTexts(hung).at(-1)], [1, 'Darum wäre Df3 besser gewesen.']);
  check('Tafel: verpasste Chance, verdeckt und offen', [feedbackTexts(missed, true), feedbackTexts(missed).length], [['Der Gegner hat mit Dh4 einen Fehler gemacht.'], 2]);
  check('Tafel: Lob; zu guten Zügen steht nichts', [feedbackTexts(found).length, feedbackTexts({ ...found, grade: 'best' }), feedbackTexts({ ...found, grade: 'good' })], [1, [], []]);
  check('Stimme: Ungenaues bleibt unkommentiert', gradePhrases({ grade: 'inaccuracy', better: ['Dame f3.'] }), []);
  check('Stimme: verpasste Chance nennt den Zug und den Gewinn', gradePhrases({ grade: 'missed', better: missed.betterPhrase, why: missed.why[0].say }), ['Da hast du eine Chance verpasst.', 'Besser wäre gewesen:', 'Springer schlägt h4.', 'Damit gewinnst du eine Dame.']);
  const said = [hung, { ...hung, still: true, grade: 'mistake' }, missed, found].flatMap((m) => [...coachSteps(m), betterStep(m)]).flatMap(({ say }) => say);
  check('Stimme: jeder Baustein der Erklärung hat eine Aufnahme', said.filter((text) => !voiced.has(text)), []);
  // ---------- Rückblick ----------
  const grades = { 0: { grade: 'good', loss: 1 }, 1: { grade: 'blunder', loss: 90 }, 2: { grade: 'mistake', loss: 12 }, 4: { grade: 'blunder', loss: 40 }, 6: { grade: 'missed', loss: 30 }, 8: { grade: 'found', loss: 0 }, 10: { grade: 'mistake', loss: 15 }, 12: { grade: 'blunder', loss: 60 } };
  const mine = (index) => index % 2 === 0;
  check('Rückblick: die drei teuersten eigenen Züge in der Reihenfolge der Partie', keyMoments(grades, 14, mine), [4, 6, 12]);
  check('Rückblick: nur bis zum Ende der Partie', keyMoments(grades, 5, mine), [2, 4]);
  check('Rückblick: bleibt Platz, kommt das Lob dazu', keyMoments({ 2: grades[2], 8: grades[8] }, 14, mine), [2, 8]);
  check('Rückblick: nichts Besonderes', keyMoments({ 0: grades[0] }, 14, mine), []);
}
