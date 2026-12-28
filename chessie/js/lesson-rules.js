// Regeln des Lernens, rein (ohne DOM): Stellungen öffnen, Züge einer Aufgabe beurteilen, kürzester Weg zu den Sternen.
// Die Lektionen selbst stehen in lessons.js, den Ablauf auf dem Brett macht learn.js. Geprüft in tests-lessons.js.
import { Chess } from '../vendor/chess.js/chess.js';
import { uciOf, fromUci } from './game.js';
import { PIECE, VALUE } from './judge.js';
import { t, tr, T, isEnglish } from './lang.js';

// Was zu einem Schritt höchstens unter dem Text steht: [{ ask: Frage (nur „find“), reply: längster Satz im Meldefeld dazu }] –
// falsche Antwort, Begründung oder Tipp, und nach der Lösung das Lob mit der Auflösung (dann ohne Frage).
// Danach richtet sich, ob eine Lektion am Handy gleich beim Brett beginnt (learn.js tight)
export function longReplies(step) {
  const all = (texts) => (texts && typeof texts === 'object' ? Object.values(texts) : [texts]), longest = (texts) => texts.filter(Boolean).reduce((a, b) => (b.length > a.length ? b : a), '');
  const open = [...all(step.wrong), ...all(step.why), step.tip], asks = step.kind === 'find' ? step.ask : [{ say: '' }];
  return [...asks.map((ask) => ({ ask: ask.say, reply: longest([...open, ...all(ask.why)]) })), { ask: '', reply: step.done ? `${longest(SAYINGS.praise)} ${step.done}` : '' }].filter(({ ask, reply }) => ask || reply);
}

// Sätze, die in jeder Lektion vorkommen; vertont wie die Texte in lessons.js (tools/stimme-texte.mjs)
export const SAYINGS = T({
  // Begrüssungsfenster (app.js welcome): der erste Satz ist der Titel, die anderen stehen darunter
  welcome: ['Willkommen bei Chessie!', 'Hier lernst du Schach Schritt für Schritt: kurze Erklärungen, vorgelesen, und kleine Aufgaben auf dem Brett.', 'Kennst du die Schachregeln schon?'],
  praise: ['Richtig!', 'Genau!', 'Sehr gut!', 'Stark!'],
  done: 'Lektion geschafft!',
  stalemate: 'Das ist Patt: Der König steht nicht im Schach, hat aber kein Feld mehr. Dann gewinnt niemand.',
  limit: 'Das dauert zu lange. Fang noch einmal an, und hol dir unterwegs einen Tipp.',
  lost: 'Jetzt fehlt dir die Figur zum Mattsetzen. Versuch es noch einmal.',
  arrow: 'Der Pfeil zeigt einen guten Zug.',
  dead: 'Von hier aus gibt es keinen Weg mehr. Fang noch einmal an.',
  wrong: 'Das ist noch nicht der gesuchte Zug.',
  open: 'Fast geschafft. Ein paar Aufgaben sind noch offen.',
});

// Rückmeldungen mit Lücken; jede Fassung ist eine eigene Aufnahme (feedbackTexts zählt alle auf, die vorkommen können)
// falsches Feld auf dem leeren Brett: der Hinweis zum gesuchten Feld (gesprochen; „Das ist c4.“ steht nur auf dem Bildschirm)
export const squareHint = (square) => tr`Such zuerst die Linie ${square[0]}, dann die Reihe ${square[1]}.`;
// falsches Feld, wenn Figuren auf dem Brett stehen: was dort steht („Das ist ein weisser Turm.“; gesprochen kürzer: „Ein weisser Turm.“)
export const pieceName = (piece) => (!piece ? t('ein leeres Feld') : isEnglish() ? `a ${piece.color === 'w' ? 'white' : 'black'} ${PIECE[piece.type].name.toLowerCase()}` : `${piece.type === 'q' ? 'eine' : 'ein'} ${piece.color === 'w' ? 'weisse' : 'schwarze'}${piece.type === 'q' ? '' : 'r'} ${PIECE[piece.type].name}`);
export const pieceSaid = (piece) => `${pieceName(piece)[0].toUpperCase()}${pieceName(piece).slice(1)}.`;
// Sternaufgabe gelöst: auf dem kürzesten Weg oder mit Umweg
export const STARS_SHORT = t('Kürzer geht es nicht.');
export const starsPar = (par) => tr`Es geht auch in ${par} Zügen.`;
// Suchaufgabe: Stehen Figuren auf dem Brett, nennt die Rückmeldung die Figur, sonst hilft sie beim Finden des Felds
export const namesPieces = (chess) => chess.board().flat().some(Boolean);

export function feedbackTexts(lessons) {
  const texts = new Set();
  for (const step of lessons.flatMap((lesson) => lesson.steps)) {
    if (step.kind === 'find') {
      const chess = openPosition(step.fen), board = chess.board().flat();
      if (!namesPieces(chess)) for (const { squares } of step.ask) texts.add(squareHint(squares[0]));
      else for (const piece of board) texts.add(pieceSaid(piece));
    }
    if (step.kind === 'stars') { texts.add(STARS_SHORT); texts.add(starsPar(step.par)); }
  }
  return [...texts];
}

const other = (color) => (color === 'w' ? 'b' : 'w');
const attackers = (chess, square, color) => chess.attackers(square, color).map((from) => ({ from, to: square, kind: 'threat' }));

// Lernstellungen dürfen ohne Könige oder sonst unvollständig sein
export const openPosition = (fen) => new Chess(fen, { skipValidation: true });

// dieselbe Stellung mit der gewünschten Seite am Zug (beim Sammeln und Vorführen zieht oft nur eine Seite)
export function withTurn(chess, color) {
  if (chess.turn() === color) return chess;
  const parts = chess.fen().split(' ');
  parts[1] = color;
  parts[3] = '-';
  return openPosition(parts.join(' '));
}

// Zug spielen, egal wer gerade an der Reihe wäre. Ergebnis: { chess: Stellung danach, move }
export function playOn(chess, uci) {
  const piece = chess.get(uci.slice(0, 2));
  const next = openPosition(withTurn(chess, piece.color).fen());
  const move = next.move(fromUci(uci));
  return { chess: next, move };
}

// Stellung einer Aufgabe: fen, danach die Züge aus lead (der Gegner zieht zuerst, zum Beispiel vor en passant)
export function taskPosition(step) {
  let chess = openPosition(step.fen);
  for (const uci of step.lead || []) chess = playOn(chess, uci).chess;
  return chess;
}

// Was kann der Gegner der Seite color einfach wegnehmen? Eine Figur (nie der König), die angegriffen ist und die niemand beschützt
// oder die ein Angreifer von kleinerem Wert schlägt. Die wertvollste zuerst, by: ihr kleinster Angreifer. Mehr rechnet die Regel
// nicht (zwei Angreifer gegen einen Beschützer, Schach dazwischen): Die Stellungen der Lektion sind so gebaut, dass das genügt
export function loose(chess, color) {
  const worth = (square) => VALUE[chess.get(square).type];
  return chess.board().flat().filter((piece) => piece && piece.color === color && piece.type !== 'k').flatMap(({ square }) => {
    const by = chess.attackers(square, other(color)).sort((a, b) => worth(a) - worth(b))[0];
    return by && (!chess.attackers(square, color).length || worth(by) < worth(square)) ? [{ square, by }] : [];
  }).sort((a, b) => worth(b.square) - worth(a.square));
}

// Wer greift die Figur auf square an (rot), und wer beschützt sie (blau)?
export function guards(chess, square) {
  const { color } = chess.get(square);
  return [...attackers(chess, square, other(color)), ...chess.attackers(square, color).map((from) => ({ from, to: square, kind: 'rank1' }))];
}

// Erfüllt ein Zug das Ziel? goal: genau eine der Eigenschaften unten; move: Zug von chess.js, after: Stellung danach
export function meets(goal, move, after) {
  if (goal.moves) return goal.moves.includes(uciOf(move));
  if (goal.mate) return after.isCheckmate();
  if (goal.check) return after.inCheck();
  if (goal.capture) return Boolean(move.captured) && move.to === goal.capture;
  if (goal.attack) return goal.attack.every((square) => after.attackers(square, move.color).includes(move.to));
  if (goal.safe) return after.attackers(move.to, other(move.color)).length === 0;
  if (goal.keep) return loose(after, move.color).length === 0;   // nach dem Zug kann der Gegner nichts einfach wegnehmen
  if (goal.block) return move.piece !== 'k' && !move.captured;
  if (goal.castle) return move.flags.includes(goal.castle);
  if (goal.promote) return move.promotion === goal.promote;
  if (goal.enPassant) return move.flags.includes('e');
  return Boolean(goal.any);
}

// alle Züge, die eine Aufgabe lösen (uci)
export function solutions(step) {
  const chess = taskPosition(step);
  return chess.moves({ verbose: true }).filter((move) => meets(step.goal, move, openPosition(move.after))).map(uciOf);
}

// Warum war der Zug nicht richtig? step.wrong: Satz oder { zug: Satz, default: Satz }
export function wrongText(step, move, after) {
  const king = after.findPiece({ type: 'k', color: after.turn() }).length > 0;
  if (king && after.isStalemate()) return SAYINGS.stalemate;
  if (typeof step.wrong === 'string') return step.wrong;
  return step.wrong?.[uciOf(move)] || step.wrong?.default || SAYINGS.wrong;
}

// Pfeile aus lessons.js: [von, nach, art = 'threat']; '*' = Feld, auf dem die eben gezogene Figur steht. Rot: greift an oder
// schlägt, blau ('rank1'): geht dorthin
const arrowOf = (move) => ([from, to, kind = 'threat']) => ({ from: from === '*' ? move.to : from, to, kind });
const WORTH = 'pnbrqk';

// Was zeigt das Brett, solange ein falscher Zug steht? Der Satz sagt „Eine schwarze Figur nimmt dir die Dame“ – der Pfeil
// zeigt, welche. step.refute: { zug | default: [Pfeile und Felder] }; bei den Zielen safe, keep, mate und attack rechnet die Regel selbst.
// note: ein Satz zum Pfeil, nur auf dem Bildschirm (die Aufnahme sagt den Satz davor)
export function refutation(step, move, after) {
  const given = step.refute?.[uciOf(move)] || step.refute?.default;
  if (given) return { arrows: given.filter(Array.isArray).map(arrowOf(move)), hint: given.filter((item) => typeof item === 'string') };
  let arrows = [], note = '';
  // ein Pfeil genügt, der von der kleinsten Figur: Drei Spitzen auf einem Feld verdecken die Dame darauf
  if (step.goal?.safe) arrows = attackers(after, move.to, other(move.color)).sort((a, b) => WORTH.indexOf(after.get(a.from).type) - WORTH.indexOf(after.get(b.from).type)).slice(0, 1);
  // „nicht beide“: Was die Figur von dort aus doch angreift, bekommt einen Pfeil; so sieht man, wer fehlt
  if (step.goal?.attack) arrows = step.goal.attack.filter((square) => after.attackers(square, move.color).includes(move.to)).map((to) => ({ from: move.to, to, kind: 'threat' }));
  // „So schlägt Schwarz eine deiner Figuren“: die wertvollste, die jetzt verloren geht
  if (step.goal?.keep) arrows = loose(after, move.color).slice(0, 1).map(({ square, by }) => ({ from: by, to: square, kind: 'threat' }));
  if (step.goal?.mate && !after.isGameOver()) {
    // im Schach: irgendein Ausweg; ohne Schach nur, wohin der König gehen kann, ein fremder Bauernzug erklärt nichts
    const ways = after.moves({ verbose: true }), king = ways.filter((m) => m.piece === 'k');
    const out = king.find((m) => !m.captured) || (after.inCheck() ? ways.find((m) => m.captured) || ways[0] : king[0]);
    if (out) arrows = [{ from: out.from, to: out.to, kind: out.captured ? 'threat' : 'rank1' }];
    if (out?.piece === 'k') { const side = out.color === 'w' ? t('weisse') : t('schwarze'); note = out.captured ? tr`Der ${side} König kann noch auf ${out.to} schlagen.` : tr`Der ${side} König kann noch nach ${out.to}.`; }
  }
  return { arrows, hint: [], note };
}

// Pfeile nach der Lösung (bei Fragen ohne explain schon nach einer falschen Antwort): step.proof, bei Doppelangriff und Schach
// gerechnet, beim Ziel keep der Beschützer. move: der Lösungszug (fehlt bei Fragen)
export function proofArrows(step, move, after) {
  if (step.proof) return step.proof.map(arrowOf(move));
  if (step.goal?.attack) return step.goal.attack.map((to) => ({ from: move.to, to, kind: 'threat' }));
  // beschützt statt weggezogen: Die Figur steht noch da. Blau, wer jetzt zurückschlägt (nur das: Zwei Spitzen verdecken die Figur)
  if (step.goal?.keep) return loose(taskPosition(step), move.color).filter(({ square }) => after.get(square)?.color === move.color).flatMap(({ square }) => guards(after, square).filter((arrow) => arrow.kind === 'rank1'));
  if (step.goal?.check) return attackers(after, after.findPiece({ type: 'k', color: after.turn() })[0], move.color);
  return [];
}

// Kürzester Weg, auf dem die Figur von square alle Sterne einsammelt: Liste von Zügen (uci) oder null.
// Breitensuche; auch geschlagene Figuren (Sterne auf Figuren) zählen.
export function starPath(chess, square, stars) {
  const color = chess.get(square).color;
  let front = [{ chess: withTurn(chess, color), square, left: stars, path: [] }];
  const seen = new Set();
  for (let depth = 0; depth < 12 && front.length; depth++) {
    const next = [];
    for (const state of front) {
      for (const move of state.chess.moves({ square: state.square, verbose: true })) {
        const left = state.left.filter((star) => star !== move.to);
        const path = [...state.path, uciOf(move)];
        if (!left.length) return path;
        const after = withTurn(openPosition(move.after), color);
        const key = `${after.fen().split(' ')[0]} ${left.join()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ chess: after, square: move.to, left, path });
      }
    }
    front = next;
  }
  return null;
}

// Aufgaben sind alle Schritte, bei denen etwas zu tun ist
export const isTask = (step) => step.kind !== 'show';
export const taskIndexes = (lesson) => lesson.steps.flatMap((step, index) => (isTask(step) ? [index] : []));
// erledigt: alle Aufgaben gelöst. solved: gelöste Schritte dieser Lektion
export const isDone = (lesson, solved = []) => taskIndexes(lesson).every((index) => solved.includes(index));
