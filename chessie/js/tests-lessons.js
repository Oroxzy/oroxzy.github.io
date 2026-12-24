// Tests zu lesson-rules.js und jeder einzelnen Aufgabe in lessons.js; läuft in tests-core.js mit
import { LESSONS } from './lessons.js';
import { PIECE, germanSan } from './judge.js';
import { openPosition, withTurn, taskPosition, playOn, solutions, starPath, meets, wrongText, refutation, proofArrows, taskIndexes, isDone } from './lesson-rules.js';

const SQUARE = /^[a-h][1-8]$/;

// Stimmt ein roter Pfeil? Die Figur auf from greift to an, auch durch eine Figur hindurch (Fesselung, Spiess); beim Spiess
// beginnt der zweite Pfeil bei der Figur, an der der erste endet. Ein blauer Pfeil ist ein erlaubter Zug
function arrowOk(chess, { from, to, kind }, before) {
  const piece = chess.get(from);
  if (!piece) return false;
  if (kind !== 'threat') return withTurn(chess, piece.color).moves({ verbose: true }).some((m) => m.from === from && m.to === to);
  if (before?.to === from) { const open = openPosition(chess.fen()); open.remove(from); return open.attackers(to, chess.get(before.from).color).includes(before.from); }
  if (chess.attackers(to, piece.color).includes(from)) return true;
  return chess.board().flat().filter((p) => p && p.square !== from && p.square !== to).some(({ square }) => {
    const open = openPosition(chess.fen());
    open.remove(square);
    return open.attackers(to, piece.color).includes(from);
  });
}

// Sätze, die von einer bestimmten Figur des Gegners reden: Das Brett muss sie zeigen
const NAMES_ENEMY = /schlägt zurück|gedeckt|setzt matt|wegnehmen|schlägt deinen|kostet/;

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
  for (const [square, name] of Object.entries(step.names || {})) if (square.length === 2) need(PIECE[chess.get(square)?.type]?.name === name, `${square} ist kein ${name}`);
  if (/^So stehen die Figuren/.test(step.text)) for (const type of 'rnb') need(chess.findPiece({ type, color: 'w' }).every((square) => step.names?.[square]), `${PIECE[type].name} ohne Namensschild`);
  runs(chess, step.demo, 'demo');
  need(!/\bMaus\b/.test(step.text), 'Maus: am Handy gibt es keine');
  need(!/^(Richtig|Genau|Sehr gut|Stark)\b/.test(step.done || ''), 'Lob steht schon vor dem Schlusssatz');
  const arrowsOk = (at, arrows, what) => arrows.forEach((arrow, i) => need(arrowOk(at, arrow, arrows[i - 1]), `${what}: Pfeil ${arrow.from}–${arrow.to} stimmt nicht`));
  arrowsOk(chess, (step.arrows || []).filter((a) => a[2] === 'threat').map(([from, to, kind]) => ({ from, to, kind })), 'arrows');
  if (step.kind === 'find') for (const { say, squares } of step.ask) need(/\.$/.test(say) && squares.every((s) => SQUARE.test(s)), `Frage ${say}`);
  if (step.kind === 'stars') {
    const path = starPath(chess, step.from, step.stars);
    need(path && path.length === step.par, `kürzester Weg ${path?.length} statt ${step.par}`);
    // „Hinter dem Bauern war der Weg sicher“: Wer den Wächter einfach schlägt, darf nicht ebenso schnell sein
    if (/bewacht/.test(step.text)) for (const { square, color } of chess.board().flat().filter(Boolean)) if (color !== chess.get(step.from).color) { const over = starPath(chess, step.from, [square, ...step.stars]); need(!over || over.length > step.par, `der Weg über ${square} ist gleich kurz`); }
  }
  if (step.kind === 'move') {
    const good = solutions(step);
    const all = chess.moves({ verbose: true }).length;
    need(good.includes(step.solution), `Lösung ${step.solution} fehlt in ${good}`);
    need(step.tip && step.done, 'Tipp oder Schlusssatz fehlt');
    need(step.goal.any || (step.wrong && good.length < all), 'kein falscher Zug möglich oder kein Satz dafür');
    if (typeof step.wrong === 'object') for (const uci of Object.keys(step.wrong)) if (uci !== 'default') { need(!good.includes(uci), `${uci} gilt als richtig`); runs(chess, [uci], 'wrong'); }
    runs(playOn(chess, step.solution).chess, step.then, 'then');
    // was das Brett zeigt: nach jeder Lösung und nach jedem falschen Zug
    for (const legal of chess.moves({ verbose: true })) {
      const uci = legal.from + legal.to + (legal.promotion || ''), { chess: at, move } = playOn(chess, uci);
      if (good.includes(uci)) { arrowsOk(at, proofArrows(step, move, at), `Lösung ${uci}`); continue; }
      const { arrows, note } = refutation(step, move, at), text = wrongText(step, move, at);
      // ein Pfeil verdeckt die Figur nicht; zum Pfeil des Königs steht ein Satz da, sonst hält man ihn für einen Tipp
      if (step.goal.safe) need(arrows.length === 1, `falsch ${uci}: ${arrows.length} Pfeile auf einem Feld`);
      if (step.goal.mate && arrows.length) need(note?.includes(` ${arrows[0].to}`), `falsch ${uci}: kein Satz zum Ausweg`);
      if (uci in (step.refute || {}) || step.goal.attack) arrowsOk(at, arrows, `falsch ${uci}`);
      const own = typeof step.wrong === 'string' ? step.goal.safe : step.wrong?.[uci];
      if (own && NAMES_ENEMY.test(text) && !step.refute?.[uci]?.length) need(arrows.length, `falsch ${uci}: „${text}“ ohne Pfeil`);
      if (step.goal.mate && !at.isGameOver()) {
        const ways = at.moves({ verbose: true }).filter((m) => at.inCheck() || m.piece === 'k');
        need(ways.length ? arrows.length === 1 && ways.some((m) => m.from === arrows[0].from && m.to === arrows[0].to) : !arrows.length, `falsch ${uci}: kein Ausweg gezeigt`);
      }
    }
  }
  if (step.kind === 'choice') {
    need(step.options.length === step.why.length && step.why.every((why, i) => Boolean(why) === (i !== step.answer)), 'Antworten und Begründungen passen nicht');
    const fact = step.fact || {};
    arrowsOk(chess, proofArrows(step, null, chess), 'proof');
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
  check('Lektionen: 21 Stück, jede Kennung einmal', [LESSONS.length, new Set(LESSONS.map((l) => l.id)).size], [21, 21]);
  for (const lesson of LESSONS) {
    check(`Lektion ${lesson.title}`, lesson.steps.flatMap((step, i) => problemsOf(step).map((text) => `Schritt ${i + 1}: ${text}`)), []);
    check(`Lektion ${lesson.title}: hat Aufgaben`, taskIndexes(lesson).length >= 2, true);
  }
  // Matt am Schluss einer Aufgabe: Kreuze und Pfeil zeigen, warum
  check('Lektionen: Jedes Matt wird gezeigt', LESSONS.flatMap(({ title, steps }) => steps.flatMap((step, i) => {
    const moves = [step.solution, ...(step.demo || step.then || [])].filter(Boolean);
    const mate = step.kind === 'play' || moves.reduce((at, uci) => playOn(at, uci).chess, taskPosition(step)).isCheckmate();
    return mate && !step.explain ? [`${title} ${i + 1}`] : [];
  })), []);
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
