// Was die Stimme zu einem Zug der Rangliste sagt: Anfang, Zug, Grund. Rein, ohne DOM (tests-advice.js); app.js gibt die Stellung dazu.
// Regeln aus den 600 Testpartien vom 27.12.2026 (docs/konzept.md): kein Lob, wenn man in höchstens drei Zügen matt ist; fällt trotz
// des besten Zugs eine Figur, steht das vor dem Rat; „der beste Zug“ nur, wenn er es ist
import { Chess } from '../vendor/chess.js/chess.js';
import { VALUE, winChance } from './judge.js';
import { explainMove, mateAnswer, threatStays, parries, stillFalls } from './explain.js';
import { LEADS, TAILS, GRIM_TAILS, OTHERS, WHY, lookAt, movePhrase, takePhrase, tipPhrase } from './phrases.js';
import { isSharp } from './variety.js';
import { isEnglish } from './lang.js';

const NEAR = 3;                           // Matt in so vielen Zügen
const LOSING = 10;                        // Gewinnchance (%), unter der kein Zug mehr „stark“ ist
const CLOSE = 1;                          // Prozentpunkte: Ist ein anderer Zug um so viel besser, ist es nicht „der beste“
const PRAISE = isEnglish() ? /strong|good move/i : /st[aä]rk|Gut wäre/i, BEST = isEnglish() ? /best|strongest|nothing better/i : /best|stärkster|Etwas Besseres/i;
// so nah steht der Gegner vor dem Matt, was man auch zieht
export const nearMate = (line) => line?.mate < 0 && line.mate >= -NEAR;

// line: Zug, den Chessie rät; lines: Rangliste. Dieselben Anfänge und Schlüsse, ohne die, die hier nicht stimmen
export function fittingLeads(line, lines, all = LEADS.best) {
  const losing = line.mate < 0 || winChance(line) < LOSING, second = lines.some((other) => winChance(other) - winChance(line) >= CLOSE);
  const fits = (text) => !(losing && PRAISE.test(text)) && !(second && BEST.test(text)), worse = line.mate != null ? line.mate < 0 : line.cp <= -150;
  const leads = all.filter(fits);
  return { leads: leads.length ? leads : all, tails: TAILS.filter((tail) => fits(tail) && (worse || !GRIM_TAILS.has(tail))) };
}

// kurz vor dem Matt: beim nächsten Zug des Gegners warnt sie, sonst sagt sie, wozu der Zug noch gut ist. „Nicht mehr verhindern“ nur im
// Wechsel: Schwache Stufen übersehen das Matt oft, und dann stimmt es nicht
const grim = (line, variety) => [line.mate === -1 ? WHY.mateStays : variety.pick([WHY.delays, WHY.doomed])];

// Tipp, erster Schritt: nur das Feld und die Figur; „hat einen guten Zug“ nicht, wenn man in höchstens drei Zügen matt ist
export function hintPhrases(square, type, line, step) {
  const words = tipPhrase(type), all = [words, ...(OTHERS[words] || [])];
  return [lookAt(square), ...(nearMate(line) ? (line.mate < -1 ? [WHY.delays] : []) : [all[step % all.length]])];
}

// Bausteine zum Zug rank. threat: Drohung aus app.js oder null; warned: Sie ist schon gesagt; side: 'w' | 'b' in der Analyse;
// asked, after, brief: siehe movePhrases in app.js
export function advice({ fen, lines, rank = 0, last = null, threat = null, warned = false, asked = true, after = false, brief = false, side = '' }, variety) {
  const line = lines[rank], uci = line.pv[0], why = explainMove(fen, line, { best: lines[0], last }), near = nearMate(line), sharp = isSharp(why);
  const mate = threat?.mate ? [mateAnswer(fen, line, threat.uci)] : [], stays = !near && warned && threat && !threat.mate && !sharp && threatStays(fen, uci, threat.uci) ? [WHY.threatStays] : [];
  // eine Figur fällt trotz des Rats, und gewarnt hat noch niemand
  const falls = rank || line.mate < 0 || sharp || warned || threat || side ? null : stillFalls(fen, line);
  const warning = falls ? [variety.pick(LEADS.threat), ...falls.phrase, ...variety.vary(falls.say)] : [];
  // („Das verhinderst du mit …“ passt nicht, wenn das Matt nur später kommt)
  const leads = warned && threat && mate[0] !== WHY.delays && parries(fen, uci, threat.uci) ? LEADS.against : null, own = fittingLeads(line, lines, LEADS[side || 'best']);
  const [before, behind] = rank ? [[], []] : variety.frame(asked || after || sharp || falls, leads || own.leads, own.tails);
  // die Drohung ist schon gesagt: vom Zug nur noch, was er schlägt
  const move = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }), short = VALUE[move.captured] >= 3 ? variety.vary([takePhrase(move.captured)]) : [];
  const reasons = near ? (mate[0] === WHY.mateStays ? [] : mate.length && line.mate < -1 ? [] : grim(line, variety)) : brief && !sharp ? short : variety.reasons(why, asked, mate[0]);
  return [...warning, ...before, ...movePhrase(move), ...(mate.length || stays.length || near || sharp ? [] : behind), ...mate, ...reasons, ...stays];
}
