// Tests zu lesson-rules.js und jeder einzelnen Aufgabe in lessons.js; läuft in tests-core.js mit
import { LESSONS } from './lessons.js';
import { germanSan } from './judge.js';
import { openPosition, taskPosition, playOn, solutions, starPath, meets, wrongText, taskIndexes, isDone } from './lesson-rules.js';

const SQUARE = /^[a-h][1-8]$/;

// Fehler in einem Schritt als Liste von Sätzen; leer = alles in Ordnung
export function problemsOf(step) {
  const bad = [];
  const need = (ok, text) => { if (!ok) bad.push(text); };
  const runs = (chess, moves, what) => {
    for (const uci of moves || []) { try { chess = playOn(chess, uci).chess; } catch { bad.push(`${what}: ${uci} geht nicht`); return chess; } }
    return chess;
  };
  need(step.text && /[.?!]$/.test(step.text), 'Text endet nicht mit einem Satzzeichen');
  need(!/ß/.test(JSON.stringify(step)), 'ß statt ss');
  const chess = taskPosition(step);
  for (const square of [...(step.hint || []), ...(step.arrows || []).flatMap((a) => a.slice(0, 2)), ...(step.stars || [])]) need(SQUARE.test(square), `Feld ${square}`);
  if (step.select) need(chess.get(step.select), 'select ohne Figur');
  runs(chess, step.demo, 'demo');
  if (step.kind === 'find') for (const { say, squares } of step.ask) need(/\.$/.test(say) && squares.every((s) => SQUARE.test(s)), `Frage ${say}`);
  if (step.kind === 'stars') {
    const path = starPath(chess, step.from, step.stars);
    need(path && path.length === step.par, `kürzester Weg ${path?.length} statt ${step.par}`);
  }
  if (step.kind === 'move') {
    const good = solutions(step);
    const all = chess.moves({ verbose: true }).length;
    need(good.includes(step.solution), `Lösung ${step.solution} fehlt in ${good}`);
    need(step.tip && step.done, 'Tipp oder Schlusssatz fehlt');
    need(step.goal.any || (step.wrong && good.length < all), 'kein falscher Zug möglich oder kein Satz dafür');
    if (typeof step.wrong === 'object') for (const uci of Object.keys(step.wrong)) if (uci !== 'default') { need(!good.includes(uci), `${uci} gilt als richtig`); runs(chess, [uci], 'wrong'); }
    runs(playOn(chess, step.solution).chess, step.then, 'then');
  }
  if (step.kind === 'choice') {
    need(step.options.length === step.why.length && step.why.every((why, i) => Boolean(why) === (i !== step.answer)), 'Antworten und Begründungen passen nicht');
    const fact = step.fact || {};
    if ('check' in fact) need(chess.inCheck() === fact.check, 'Behauptung check');
    if ('mate' in fact) need(chess.isCheckmate() === fact.mate, 'Behauptung mate');
    runs(chess, step.then, 'then');
    if ('material' in fact) need(chess.isInsufficientMaterial() === fact.material, 'Behauptung material');
    if ('stalemate' in fact) need(chess.isStalemate() === fact.stalemate, 'Behauptung stalemate');
    if (fact.legal) need(chess.moves({ verbose: true }).some((m) => m.from + m.to === fact.legal) === fact.is, 'Behauptung legal');
  }
  // Zugschrift: genau die der App für den gezeigten oder gesuchten Zug; ohne Zug nur Buchstaben
  const shown = step.solution ? [step.solution] : step.then || step.demo;
  if (step.notation && shown) {
    let at = chess;
    const sans = shown.map((uci) => { const { chess: after, move } = playOn(at, uci); at = after; return germanSan(move.san); });
    need(step.notation === sans.join(' und '), `Zugschrift ${step.notation} statt ${sans.join(' und ')}`);
  }
  if (step.kind === 'play') need(step.limit > 0 && chess.turn() === 'w' && !chess.isGameOver(), 'Spielstellung');
  return bad;
}

export function lessonTests(check) {
  check('Lektionen: 17 Stück, jede Kennung einmal', [LESSONS.length, new Set(LESSONS.map((l) => l.id)).size], [17, 17]);
  for (const lesson of LESSONS) {
    check(`Lektion ${lesson.title}`, lesson.steps.flatMap((step, i) => problemsOf(step).map((text) => `Schritt ${i + 1}: ${text}`)), []);
    check(`Lektion ${lesson.title}: hat Aufgaben`, taskIndexes(lesson).length >= 2, true);
  }
  // die Regeln selbst
  const rook = openPosition('8/8/8/8/8/8/8/R7 w - - 0 1');
  check('Sterne: kürzester Weg des Turms', starPath(rook, 'a1', ['h8']).length, 2);
  check('Sterne: unerreichbar für den Läufer', starPath(openPosition('8/8/8/8/8/8/8/2B5 w - - 0 1'), 'c1', ['e4']), null);
  const twice = playOn(playOn(rook, 'a1a5').chess, 'a5f5').chess;
  check('eine Seite zieht zweimal', twice.get('f5').type, 'r');
  const { chess, move } = playOn(openPosition('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'), 'g1g6');
  check('Patt statt Matt: falsch und erklärt', [meets({ mate: true }, move, chess), wrongText({ wrong: 'x' }, move, chess).startsWith('Das ist Patt')], [false, true]);
  // Remis: Der Patt-Trick endet wirklich im Patt, das Dauerschach führt zur selben Stellung zurück, dreimal ist Remis
  const draw = LESSONS.find((l) => l.id === 'remis').steps;
  const after = (step) => [step.solution, ...(step.then || [])].reduce((at, uci) => playOn(at, uci).chess, taskPosition(step));
  const trick = draw.find((s) => s.solution === 'a2g8'), forever = draw.find((s) => s.solution === 'h5e8');
  check('Remis: Patt-Trick', after(trick).isStalemate(), true);
  check('Remis: Dauerschach wiederholt sich', after(forever).fen().split(' ')[0], playOn(taskPosition(forever), 'h5e8').chess.fen().split(' ')[0]);
  const thrice = openPosition(draw.find((s) => s.demo).fen);
  for (const uci of draw.find((s) => s.demo).demo) thrice.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  check('Remis: dreimal dieselbe Stellung', thrice.isThreefoldRepetition(), true);
  const lesson = { steps: [{ kind: 'show' }, { kind: 'move' }, { kind: 'stars' }] };
  check('erledigt erst mit allen Aufgaben', [isDone(lesson, [1]), isDone(lesson, [1, 2])], [false, true]);
}
