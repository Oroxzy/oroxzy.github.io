// Regeln des Lernens, rein (ohne DOM): Stellungen öffnen, Züge einer Aufgabe beurteilen, kürzester Weg zu den Sternen.
// Die Lektionen selbst stehen in lessons.js, den Ablauf auf dem Brett macht learn.js. Geprüft in tests-lessons.js.
import { Chess } from '../vendor/chess.js/chess.js';
import { uciOf, fromUci } from './game.js';

// Sätze, die in jeder Lektion vorkommen; vertont wie die Texte in lessons.js (tools/stimme-texte.mjs)
export const SAYINGS = {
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
};

const other = (color) => (color === 'w' ? 'b' : 'w');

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

// Erfüllt ein Zug das Ziel? goal: genau eine der Eigenschaften unten; move: Zug von chess.js, after: Stellung danach
export function meets(goal, move, after) {
  if (goal.moves) return goal.moves.includes(uciOf(move));
  if (goal.mate) return after.isCheckmate();
  if (goal.check) return after.inCheck();
  if (goal.capture) return Boolean(move.captured) && move.to === goal.capture;
  if (goal.attack) return goal.attack.every((square) => after.attackers(square, move.color).includes(move.to));
  if (goal.safe) return after.attackers(move.to, other(move.color)).length === 0;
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
