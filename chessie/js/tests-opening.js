// Tests zum Info-Feld der Eröffnungen (opening-field.js, opening-info.js); läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { OPENING_INFO } from './opening-info.js';
import { OpeningField, infoOf, PARTS, SEEN, GLOW_PLIES } from './opening-field.js';
import { openingNames, openingOf, openingAt, openingSaid } from './openings.js';
import { SPOTS, glow, glowing } from './glow.js';
import { quiet, tell, told, onTale } from './talk.js';

export async function openingTests(check) {
  const names = Object.keys(OPENING_INFO), tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  check('Info-Feld: zu jeder Eröffnung aus openings.js gibt es genau einen Eintrag', [names.length, [...names].sort()], [85, openingNames().sort()]);
  check('Info-Feld: jeder Eintrag hat drei Abschnitte mit Text', names.filter((name) => PARTS.some((id) => typeof OPENING_INFO[name][id] !== 'string' || OPENING_INFO[name][id].length < 20)), []);
  check('Info-Feld: leise sind nur die fünf, die fast in jeder Partie vorkommen', names.filter((name) => OPENING_INFO[name].leise), ['Königsbauer-Eröffnung', 'Damenbauer-Eröffnung', 'Offenes Spiel', 'Königsspringerspiel', 'Dreispringerspiel']);
  check('Info-Feld: eigener Speicherschlüssel, den „Alles zurücksetzen“ erfasst', SEEN.startsWith('chessie-'), true);
  const chess = new Chess(), fens = [chess.fen()];
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'a6']) { chess.move(san); fens.push(chess.fen()); }
  check('Info-Feld: mit welchem Zug die Eröffnung erreicht war', [openingAt(fens).name, openingAt(fens).ply, openingAt(fens, 4).name, openingAt(fens, 4).ply, openingAt(fens, 0), openingAt(fens).name === openingOf(fens).name], ['Italienische Partie', 5, 'Königsspringerspiel', 3, null, true]);

  // eine Stimme, die auf Zuruf fertig wird: done(true) = zu Ende gesprochen, done(false) = still geblieben oder abgebrochen
  const stage = ({ voiced = true, stored = null } = {}) => {
    const spoken = [], data = new Map(stored ? [[SEEN, stored]] : []), room = { spoken, hushed: 0, done: null, voiced, data };
    room.field = new OpeningField({ voiced: () => room.voiced, who: () => 'Magnus', said: openingSaid, hush: () => { room.hushed++; }, store: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
      speak: (text) => new Promise((resolve) => { spoken.push(text); room.done = resolve; }) });
    return room;
  };
  const italian = infoOf('Italienische Partie'), piano = infoOf('Italienische Partie: Giuoco Piano');
  let room = stage(), { field } = room;
  check('Info-Feld: ohne Eröffnung kein Knopf', [field.view(), field.wantsGlow], [null, false]);
  field.update(italian, 5, 5);
  check('Info-Feld: Der Knopf erscheint mit dem Namen und leuchtet, das Feld bleibt zu', [field.view().name, field.view().ask, field.view().open, field.wantsGlow], ['Italienische Partie', 'Was ist das?', false, true]);
  field.update(italian, 5, 5 + GLOW_PLIES - 1);
  const still = field.wantsGlow;
  field.update(italian, 5, 5 + GLOW_PLIES);
  check('Info-Feld: Er leuchtet zwei Züge lang', [still, field.wantsGlow, field.view().name], [true, false, 'Italienische Partie']);
  check('Info-Feld: Ohne Klick wird nichts erzählt und nichts unterbrochen', [room.spoken, room.hushed, field.telling], [[], 0, false]);
  room = stage(); field = room.field;
  field.update(infoOf('Königsbauer-Eröffnung'), 1, 1);
  check('Info-Feld: Ein leiser Eintrag hat den Knopf, leuchtet aber nicht', [field.view().name, field.wantsGlow], ['Königsbauer-Eröffnung', false]);

  room = stage(); field = room.field;
  field.update(italian, 5, 5);
  field.toggle();
  const heard = [];
  for (let i = 0; i < 4; i++) { heard.push(field.view().part); room.done(true); await tick(); }
  check('Info-Feld: Der Klick öffnet das Feld und erzählt Name, was, woher, Tipp der Reihe nach', [room.spoken, heard], [[openingSaid(italian.name), italian.was, italian.woher, italian.tipp], ['name', 'was', 'woher', 'tipp']]);
  check('Info-Feld: fertig erzählt, das Feld bleibt offen', [field.telling, field.view().open, field.view().part, field.view().status, field.view().button, field.view().texts], [false, true, '', 'Fertig erzählt', 'again', [italian.was, italian.woher, italian.tipp]]);
  field.update(piano, 6, 6);
  check('Info-Feld: neue Eröffnung bei offenem Feld: Es bleibt, unten steht die neue', [field.view().name, field.view().newer, field.wantsGlow], [italian.name, piano.name, false]);
  field.update(piano, 6, 9);
  field.close();
  const fresh = [field.view().name, field.view().open, field.wantsGlow];
  field.update(piano, 6, 10);
  field.update(piano, 6, 11);
  check('Info-Feld: nach dem Schliessen zeigt der Knopf die neue und leuchtet ab dann zwei Züge', [fresh, field.wantsGlow], [[piano.name, false, true], false]);
  field.update(italian, 5, 5);
  check('Info-Feld: Was schon offen war, leuchtet nicht mehr und ist gemerkt', [field.wantsGlow, field.view().ask, JSON.parse(room.data.get(SEEN))], [false, 'Nochmals ansehen', [italian.name]]);
  check('Info-Feld: gemerkt bleibt es über das Neuladen', (() => { const next = stage({ stored: JSON.stringify([italian.name]) }).field; next.update(italian, 5, 5); return next.wantsGlow; })(), false);

  // quiet() und Ansagen (talk.js)
  room = stage(); field = room.field;
  onTale({ busy: () => field.telling, stop: () => field.stop() });
  field.update(italian, 5, 5);
  field.toggle();
  room.done(true);
  await tick();
  const before = [field.telling, field.view().part, field.view().status, field.view().button];
  tell('Lob, das verfallen darf.', 0.2, undefined, 2);
  const praised = [field.telling, told(['Lob, das verfallen darf.'])];
  const hushed = room.hushed;
  quiet();
  check('Info-Feld: Ein Lob oder ein Name fällt weg, solange erzählt wird', praised, [true, false]);
  check('Info-Feld: quiet() beendet die Erzählung sofort, das Feld bleibt offen', [before, field.telling, room.hushed > hushed, field.view().open, field.view().part, field.view().button], [[true, 'was', 'Magnus erzählt …', 'stop'], false, true, true, '', 'again']);
  room.done(false);
  await tick();
  check('Info-Feld: Danach kommt kein weiterer Abschnitt', [room.spoken.length, field.telling], [2, false]);
  field.tell();
  field.update(italian, 5, 4);
  check('Info-Feld: Zug zurück schliesst das Feld und stoppt die Stimme', [field.view().open, field.telling], [false, false]);
  field.update(null, 0, 0);
  check('Info-Feld: neue Partie: Der Knopf ist weg', field.view(), null);
  onTale(null);

  room = stage({ voiced: false }); field = room.field;
  field.update(italian, 5, 5);
  field.toggle();
  check('Info-Feld: stumm zeigt es nur den Text, ohne „erzählt“ und ohne Knopf zum Stoppen', [field.view().open, field.view().texts.length, field.view().status, field.view().button, field.telling, room.spoken], [true, 3, '', '', false, []]);
  room = stage(); field = room.field;
  field.update(italian, 5, 5);
  field.toggle();
  room.done(false);
  await tick();
  check('Info-Feld: Lässt sich die Aufnahme nicht laden, bleibt nur der Text stehen', [field.view().open, field.telling, field.view().part, field.view().status, room.spoken.length], [true, false, '', '', 1]);

  const knob = () => { const on = new Set(); return { on, classList: { add: (name) => on.add(name), remove: (name) => on.delete(name) }, style: { setProperty() {} }, contains: () => false }; };
  const fresher = knob(), opening = knob();
  glow('opening', opening, { key: 'Italienische Partie|5' });
  const alone = glowing();
  glow('fresh', fresher, { key: 'e2e4' });
  check('Leuchten: Die Eröffnung steht zuhinterst, alles andere geht vor', [SPOTS.at(-1), alone, glowing(), opening.on.has('glow')], ['opening', 'opening', 'fresh', false]);
  glow('fresh', null);
  glow('opening', null);
}
