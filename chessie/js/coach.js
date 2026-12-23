// „Fehler erklären“ und der Rückblick auf die wichtigsten Momente: was nach einem Fehler, einem Patzer, einer verpassten
// Chance oder einem ausgenutzten Fehler des Gegners auf dem Brett zu zeigen ist (Vorführung: coach-show.js) und was in der
// Tafel „Dein letzter Zug“ steht. Rein, ohne DOM; geprüft in tests-coach.js.
// moment: { grade, uci, san, before, after (FEN vor und nach dem Zug), reply (uci), reason (explainMistake), gift: { uci, san }
// (der Zug des Gegners davor) oder null, better, betterUci, betterPhrase, why (Gründe aus explainMove), still (steht trotzdem
// gut) } – app.js legt ihn aus der Einstufung an. pick, vary: Abwechslung der Stimme (variety.js).
import { varyStarts } from './explain.js';
import { LEADS, STILL, gradeWords } from './phrases.js';

const square = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
const field = (uci) => [uci.slice(0, 2), uci.slice(2, 4)];
const texts = (why = []) => varyStarts(why.map(({ text }) => text)).join(' ');
const plain = { pick: (list) => list[0], vary: (list) => list };

// Schritte { title, text, say, fen, last, arrows, move }. arrows: Pfeile auf dem Brett, mine eigener Zug, gift Fehler des
// Gegners, threat was er jetzt kann, rank1 der bessere Zug; move: Den Zug macht eine durchscheinende Figur vor
export function coachSteps(moment, { pick, vary } = plain) {
  const { grade, uci, san, before, after, reply, reason, gift, still } = moment;
  const own = { fen: after, last: field(uci), move: null }, mine = { ...square(uci), kind: 'mine' }, words = pick(gradeWords(grade));
  if (grade === 'missed' || grade === 'found') {
    const missed = grade === 'missed', steps = [];
    if (gift) steps.push({ title: `Der Gegner spielte ${gift.san}`, text: missed ? 'Das war ein Fehler. Den hättest du ausnutzen können.' : 'Das war ein Fehler.', say: missed ? [words] : [], fen: before, last: field(gift.uci), arrows: [{ ...square(gift.uci), kind: 'gift' }], move: null });
    steps.push(missed
      ? { title: `Du hast ${san} gespielt`, text: 'Das ist nicht schlimm, aber da war mehr drin.', say: gift ? [] : [words], ...own, arrows: [mine] }
      : { title: `Du hast ${san} gespielt`, text: `Gut gesehen! ${texts(moment.why)}`.trim(), say: [words], ...own, arrows: [{ ...mine, kind: 'rank1' }] });
    return steps;
  }
  const first = { title: `Dein Zug: ${san}`, text: grade === 'blunder' ? 'Das war ein Patzer.' : 'Das war ein Fehler.', say: [words], ...own, arrows: [mine] };
  // ohne Antwort ist die Partie mit dem Zug zu Ende, und zwar remis
  if (!reply || !reason) return [{ ...first, text: `${first.text} Damit ist die Partie zu Ende, und niemand gewinnt.` }];
  return [first, {
    title: `${reason.text ? 'Jetzt droht' : 'Beste Antwort:'} ${reason.san}`, text: `${reason.text || 'Danach stehst du schlechter als vorher.'}${still ? ` ${STILL}` : ''}`,
    say: [pick(LEADS.answer), ...reason.phrase, ...vary(reason.say), ...(still ? [STILL] : [])], ...own, arrows: [{ ...square(reply), kind: 'threat' }], move: square(reply),
  }];
}

// der bessere Zug, in der Stellung vor dem eigenen; null, wenn er nicht bekannt ist
export function betterStep({ before, better, betterUci, betterPhrase = [], why = [], gift }, { pick, vary } = plain) {
  if (!betterUci) return null;
  return { title: `Besser wäre ${better} gewesen`, text: texts(why) || 'Danach stehst du besser.', say: [pick(LEADS.better), ...betterPhrase, ...vary(why.flatMap(({ say }) => say))],
    fen: before, last: gift ? field(gift.uci) : [], arrows: [{ ...square(betterUci), kind: 'rank1' }], move: square(betterUci) };
}

// Absätze der Tafel „Dein letzter Zug“; secret: der bessere Zug bleibt noch verdeckt (die Erklärung läuft, vielleicht
// versucht man es nochmals)
export function feedbackTexts({ grade, reason, better, gift, why }, secret = false) {
  if (grade === 'found') return [gift ? `Der Gegner hat mit ${gift.san} einen Fehler gemacht, und du hast ihn ausgenutzt.` : 'Du hast einen Fehler des Gegners ausgenutzt.'];
  if (grade === 'missed') return [gift ? `Der Gegner hat mit ${gift.san} einen Fehler gemacht.` : 'Der Gegner hat einen Fehler gemacht.', !secret && better && `Besser wäre ${better} gewesen. ${texts(why)}`.trim()].filter(Boolean);
  if (!['inaccuracy', 'mistake', 'blunder'].includes(grade)) return [];
  return [reason && (reason.text ? `Denn jetzt kann der Gegner ${reason.san} spielen. ${reason.text}` : `Am besten antwortet der Gegner darauf mit ${reason.san}.`),
    !secret && better && (reason?.text ? `Darum wäre ${better} besser gewesen.` : `Besser wäre ${better} gewesen.`)].filter(Boolean);
}
