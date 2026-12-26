// Tests zu recall.js (die Stelle von letztem Mal); läuft in tests-core.js mit
import { DAYS, LEAST, sound, recall, answer, verdict } from './recall.js';
import { RECALL, recallPhrases } from './phrases.js';
import { KEY, THEMES, Notebook, noteSpot, report } from './notebook.js';

export function recallTests(check) {
  const at = (d, h = 12, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const fen = 'rn1qkbnr/p2ppp2/6pp/2p1P3/8/N4b1N/PPPP2PP/R1BQK2R w KQkq - 0 8';
  const spot = { ply: 14, move: 8, theme: 'piece', fen, uci: 'd1e2', better: 'd1f3', loss: 54, when: at(24, 18, 10) };
  const game = (more = {}, id = at(24, 18)) => ({ id, spots: [{ ...spot, ...more }] });
  const asks = (games, now = at(25), current = 0) => Boolean(recall(games, { now, current }));
  const offer = recall([game()], { now: at(25) });
  check('Letztes Mal: am nächsten Tag wird die Stelle angeboten, mit Farbe und beiden Zügen', [offer.id, offer.color, offer.played.san, offer.better.san], [at(24, 18), 'w', 'Qe2', 'Qxf3']);
  check('Letztes Mal: leeres Heft, keine Stelle, Liste leer – kein Angebot', [[], [{ id: at(24) }], [{ id: at(24), spots: [] }]].map((games) => asks(games)), [false, false, false]);
  check('Letztes Mal: nie am selben Kalendertag, auch nicht spät am Abend; kurz nach Mitternacht schon', [asks([game()], at(24, 23, 59)), asks([game()], at(25, 0, 1))], [false, true]);
  check('Letztes Mal: Eine Partie über Mitternacht zählt zum Tag, an dem erklärt wurde', [asks([game({ when: at(25, 0, 10) }, at(24, 23, 50))], at(25, 9)), asks([game({ when: at(25, 0, 10) }, at(24, 23, 50))], at(26, 9))], [false, true]);
  check(`Letztes Mal: höchstens ${DAYS} Tage alt`, [asks([game()], spot.when + DAYS * 86400000), asks([game()], spot.when + DAYS * 86400000 + 1)], [true, false]);
  check('Letztes Mal: Die Uhr wurde zurückgestellt – kein Angebot', asks([game()], at(23)), false);
  check('Letztes Mal: nur aus der letzten Partie; hat sie keine Stelle, wird nicht weiter zurück gesucht', [asks([game(), { id: at(24, 20) }]), asks([{ id: at(23) }, game()])], [false, true]);
  check('Letztes Mal: Die offene Partie zählt nicht als letzte', [asks([game(), { id: at(25, 11) }]), asks([game(), { id: at(25, 11) }], at(25), at(25, 11))], [false, true]);
  check('Letztes Mal: jede Stelle nur einmal, höchstens eine Frage am Tag', (() => {
    const first = game(), second = game({ fen: fen.replace(' 0 8', ' 1 9') }, at(24, 20)), games = [first];
    answer(first, { fen, now: at(25, 9), result: 'no' });
    const again = [asks(games, at(25, 10)), asks(games, at(26))];
    games.push({ ...second, spots: [{ ...second.spots[0], when: at(24, 20) }] });
    return [...again, asks(games, at(25, 10)), asks(games, at(26)), first.spots[0].result];
  })(), [false, false, false, true, 'no']);
  check(`Letztes Mal: War die Partie schon entschieden (unter ${LEAST} Prozent), lohnt es nicht`, [asks([game({ loss: LEAST })]), asks([game({ loss: LEAST - 1 })])], [true, false]);
  const mate = { theme: 'missed', fen: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a7', better: 'a1a8', loss: 0 };
  check('Letztes Mal: Ein Matt in einem Zug lohnt immer', asks([game(mate)]), true);
  check('Letztes Mal: Kaputtes aus dem Speicher wird nie gezeigt', [{ fen: 'quatsch' }, { uci: 'd1d8' }, { better: 'a1a9' }, { better: 'd1e2' }, { ...mate, better: 'a1b1' }, { ...mate, uci: 'a1a8', better: 'a1b1', theme: 'piece', loss: 50 }].map((more) => asks([game(more)])), Array(6).fill(false));
  check('Letztes Mal: Schwarz bekommt seine Seite', sound({ fen: '4k3/8/8/3q4/4P3/8/8/4K3 b - - 0 1', uci: 'd5d8', better: 'd5e4', theme: 'free' }).color, 'b');
  check('Letztes Mal: Antwort auf eine Stelle, die es nicht mehr gibt, ändert nichts', (() => { const one = game(); answer(one, { fen: 'andere', now: at(25), result: 'no' }); answer({ id: 1 }, { fen, now: at(25), result: 'no' }); return one.spots[0].asked; })(), undefined);
  check('Letztes Mal: der bessere Zug, derselbe wie damals, ein anderer, ein verbotener', ['d1f3', 'd1e2', 'g2f3', 'd1d8'].map((uci) => verdict(spot, uci)), ['better', 'same', '', 'illegal']);
  check('Letztes Mal: jedes Matt gilt, auch ein anderes als das gemerkte', verdict({ fen: '6k1/5ppp/8/8/8/8/8/RR2K3 w - - 0 1', uci: 'a1a7', better: 'a1a8' }, 'b1b8'), 'mate');
  // das Heft trägt die Antwort und den Grund mit, und beides übersteht das Laden
  const shelf = (box = {}) => ({ getItem: (key) => box[key] ?? null, setItem: (key, text) => { box[key] = text; }, box });
  const slip = { ply: 14, move: 8, theme: 'piece', grade: 'blunder', depth: [15, 14], ms: 500, halt: 1 }, whole = { id: at(24, 18), level: 0, color: 'w', device: 'PC', voice: '', help: 'off', coach: true, moves: 20, end: 'win', tips: 0, lessons: [], depth: [1, 15, 14], wait: [500, 500], slips: [slip] };
  const noted = (more = {}) => { const one = { ...whole, slips: [{ ...slip }] }; noteSpot(one, { ply: 14, fen, uci: 'd1e2', betterUci: 'd1f3', loss: 54, when: spot.when, ...more }); return one; };
  const kept = (one) => new Notebook(() => shelf({ [KEY]: JSON.stringify({ v: 1, games: [one] }) })).games[0].spots;
  check('Letztes Mal: Die Stelle merkt sich, was Chessie zum besseren Zug sagte, und ob er nur ein Beispiel war', [noted({ why: [{ text: 'x', say: ['Damit gewinnst du einen Läufer.'] }], many: true }).spots[0], noted({ why: [{ text: 'nur Text' }] }).spots[0]].map(({ why, many }) => [why, many]), [[['Damit gewinnst du einen Läufer.'], 1], [undefined, undefined]]);
  const told = noted({ why: [{ say: ['Damit gewinnst du einen Läufer.'] }] });
  answer(told, { fen, now: at(25), result: 'solved' });
  check('Letztes Mal: Antwort und Grund überstehen das Laden; Kaputtes fällt weg', [kept(told)[0].result, kept(told)[0].why, ...[{ asked: 'x' }, { why: 'x' }, { why: [1] }].map((more) => kept({ ...told, spots: [{ ...told.spots[0], ...more }] }).length)], ['solved', ['Damit gewinnst du einen Läufer.'], 0, 0, 0]);
  check('Letztes Mal: „Für Claude kopieren“ nennt die Antwort', [report([told], { now: at(25) }).includes('am 25.12. angeboten: gefunden'), report([noted()], { now: at(25) }).includes('angeboten')], [true, false]);
  check('Letztes Mal: ein Satz zu jedem Thema mit Lektion', Object.keys(THEMES).filter((key) => THEMES[key].lesson).sort(), Object.keys(RECALL.theme).sort());
  check('Letztes Mal: so klingt es', recallPhrases(offer), ['Letztes Mal hast du hier so gezogen:', 'Dame e2.', 'Danach war eine deiner Figuren in Gefahr.', 'Findest du heute einen besseren Zug?']);
}
