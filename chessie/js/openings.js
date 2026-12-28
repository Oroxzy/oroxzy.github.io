// Bekannte Eröffnungen: deutscher Name, Züge (Zugschrift von chess.js) und die Idee in einem Satz. Erkannt wird die
// Stellung, nicht die Zugfolge: Wer die Züge anders ordnet, landet trotzdem bei der Italienischen Partie. Angezeigt wird
// die zuletzt erkannte Eröffnung (app.js, Tafel „Partie“), auch wenn die Partie danach eigene Wege geht.
// Selbst zusammengestellt für Chessie; geprüft in tests-core.js (alle Züge erlaubt, keine Stellung mit zwei Namen).
import { Chess, DEFAULT_POSITION } from '../vendor/chess.js/chess.js';
import { t, isEnglish } from './lang.js';

const LIST = [
  // erster Zug
  ['Königsbauer-Eröffnung', 'e4', 'Der Bauer besetzt die Mitte und macht Dame und Läufer den Weg frei.'],
  ['Damenbauer-Eröffnung', 'd4', 'Der Bauer besetzt die Mitte und ist von der Dame gedeckt.'],
  ['Englische Eröffnung', 'c4', 'Weiss kämpft vom Rand her um das Feld d5.'],
  ['Réti-Eröffnung', 'Nf3', 'Weiss entwickelt erst den Springer und schaut, was Schwarz macht.'],
  ['Bird-Eröffnung', 'f4', 'Weiss kämpft mit dem f-Bauern um das Feld e5.'],
  ['Larsen-Eröffnung', 'b3', 'Der Läufer kommt nach b2 und zielt über die lange Diagonale.'],
  // 1.e4 e5
  ['Offenes Spiel', 'e4 e5', 'Beide besetzen die Mitte mit dem Königsbauern.'],
  ['Königsspringerspiel', 'e4 e5 Nf3', 'Der Springer greift gleich den Bauern e5 an.'],
  ['Italienische Partie', 'e4 e5 Nf3 Nc6 Bc4', 'Der Läufer zielt auf f7, den schwächsten Punkt von Schwarz.'],
  ['Italienische Partie: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'Das ruhige Spiel: Beide Läufer zielen auf die Gegenseite.'],
  ['Evansgambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'Weiss opfert einen Bauern, um schneller anzugreifen.'],
  ['Zweispringerspiel im Nachzuge', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 'Schwarz greift gleich den Bauern e4 an.'],
  ['Fegatello-Angriff', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7', 'Weiss opfert den Springer auf f7 und lockt den König heraus.'],
  ['Ungarische Verteidigung', 'e4 e5 Nf3 Nc6 Bc4 Be7', 'Schwarz stellt den Läufer bescheiden nach e7.'],
  ['Blackburne-Schilling-Gambit', 'e4 e5 Nf3 Nc6 Bc4 Nd4', 'Eine Falle: Wer gierig auf e5 schlägt, gerät in Gefahr.'],
  ['Spanische Partie', 'e4 e5 Nf3 Nc6 Bb5', 'Der Läufer greift den Springer an, der e5 deckt.'],
  ['Spanische Partie: Morphy-Verteidigung', 'e4 e5 Nf3 Nc6 Bb5 a6', 'Schwarz fragt den Läufer gleich, wohin er will.'],
  ['Spanische Partie: Abtauschvariante', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6', 'Weiss tauscht den Läufer und verdirbt Schwarz die Bauern.'],
  ['Spanische Partie: Berliner Verteidigung', 'e4 e5 Nf3 Nc6 Bb5 Nf6', 'Schwarz greift gleich e4 an; sehr solide.'],
  ['Schottische Partie', 'e4 e5 Nf3 Nc6 d4', 'Weiss öffnet mit d4 sofort die Mitte.'],
  ['Schottisches Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4', 'Weiss lässt den Bauern d4 stehen und entwickelt schnell.'],
  ['Göring-Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 c3', 'Weiss opfert einen Bauern für schnelle Entwicklung.'],
  ['Dreispringerspiel', 'e4 e5 Nf3 Nc6 Nc3', 'Beide bringen zuerst die Springer heraus.'],
  ['Vierspringerspiel', 'e4 e5 Nf3 Nc6 Nc3 Nf6', 'Alle vier Springer stehen: ruhig und gesund.'],
  ['Ponziani-Eröffnung', 'e4 e5 Nf3 Nc6 c3', 'Mit c3 bereitet Weiss den Vorstoss d4 vor.'],
  ['Russische Verteidigung', 'e4 e5 Nf3 Nf6', 'Schwarz deckt e5 nicht, sondern greift e4 an.'],
  ['Philidor-Verteidigung', 'e4 e5 Nf3 d6', 'Schwarz deckt e5 mit dem Bauern; solide, aber eng.'],
  ['Damiano-Verteidigung', 'e4 e5 Nf3 f6', 'Schwarz deckt e5 mit f6 und schwächt damit den eigenen König.'],
  ['Elefantengambit', 'e4 e5 Nf3 d5', 'Schwarz öffnet früh die Mitte; riskant.'],
  ['Lettisches Gambit', 'e4 e5 Nf3 f5', 'Schwarz opfert früh einen Bauern; sehr riskant.'],
  ['Wiener Partie', 'e4 e5 Nc3', 'Weiss entwickelt zuerst den Springer und denkt an f4.'],
  ['Läuferspiel', 'e4 e5 Bc4', 'Der Läufer zielt sofort auf f7.'],
  ['Königsgambit', 'e4 e5 f4', 'Weiss opfert einen Bauern, um die Linie f für den Angriff zu öffnen.'],
  ['Angenommenes Königsgambit', 'e4 e5 f4 exf4', 'Schwarz nimmt den Bauern; jetzt zählt jedes Tempo.'],
  ['Falkbeer-Gegengambit', 'e4 e5 f4 d5', 'Schwarz antwortet auf das Gambit mit einem eigenen Bauernopfer.'],
  ['Mittelgambit', 'e4 e5 d4', 'Weiss öffnet sofort die Mitte.'],
  ['Nordisches Gambit', 'e4 e5 d4 exd4 c3', 'Weiss opfert Bauern für schnelle Entwicklung.'],
  ['Parham-Angriff', 'e4 e5 Qh5', 'Die Dame kommt sehr früh und zielt auf f7. Schwarz muss auf seinen Bauern f7 aufpassen!'],
  ['Schäfermatt', 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', 'Dame und Läufer schlagen zusammen auf f7: matt nach vier Zügen.'],
  ['Schäfermatt', 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#'],
  // 1.e4, andere Antworten
  ['Sizilianische Verteidigung', 'e4 c5', 'Schwarz kämpft vom Rand her um das Feld d4.'],
  ['Sizilianisch: Najdorf-Variante', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Mit a6 hält Schwarz das Feld b5 frei von weissen Figuren.'],
  ['Sizilianisch: Drachenvariante', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Der Läufer kommt nach g7 und zielt über die lange Diagonale.'],
  ['Sizilianisch: Sweschnikow-Variante', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', 'Schwarz vertreibt den Springer und nimmt Löcher in Kauf.'],
  ['Sizilianisch: Rossolimo-Variante', 'e4 c5 Nf3 Nc6 Bb5', 'Der Läufer stört den Springer, der d4 bewacht.'],
  ['Sizilianisch: Moskauer Variante', 'e4 c5 Nf3 d6 Bb5+', 'Weiss gibt Schach und will die Läufer tauschen.'],
  ['Sizilianisch: Geschlossene Variante', 'e4 c5 Nc3', 'Weiss hält die Mitte geschlossen und spielt später am Königsflügel.'],
  ['Sizilianisch: Alapin-Variante', 'e4 c5 c3', 'Mit c3 bereitet Weiss den Vorstoss d4 vor.'],
  ['Smith-Morra-Gambit', 'e4 c5 d4 cxd4 c3', 'Weiss opfert einen Bauern für schnelle Entwicklung.'],
  ['Französische Verteidigung', 'e4 e6', 'Schwarz bereitet d5 vor und baut eine feste Bauernkette.'],
  ['Französisch: Vorstossvariante', 'e4 e6 d4 d5 e5', 'Weiss schiebt den Bauern nach e5 und gewinnt Platz.'],
  ['Französisch: Abtauschvariante', 'e4 e6 d4 d5 exd5', 'Weiss tauscht in der Mitte; die Stellung wird offen und ruhig.'],
  ['Französisch: Winawer-Variante', 'e4 e6 d4 d5 Nc3 Bb4', 'Der Läufer fesselt den Springer, der e4 deckt.'],
  ['Französisch: Tarrasch-Variante', 'e4 e6 d4 d5 Nd2', 'Der Springer deckt e4. Kommt der Läufer nach b4, vertreibt ihn der c-Bauer.'],
  ['Caro-Kann-Verteidigung', 'e4 c6', 'Schwarz bereitet d5 vor, ohne den Läufer c8 einzusperren.'],
  ['Caro-Kann: Vorstossvariante', 'e4 c6 d4 d5 e5', 'Weiss schiebt den Bauern nach e5 und gewinnt Platz.'],
  ['Caro-Kann: Abtauschvariante', 'e4 c6 d4 d5 exd5 cxd5', 'Nach dem Tausch ist die Mitte offen und symmetrisch.'],
  ['Skandinavische Verteidigung', 'e4 d5', 'Schwarz greift den Bauern e4 sofort an.'],
  ['Pirc-Verteidigung', 'e4 d6', 'Schwarz lässt Weiss die Mitte und greift sie später an.'],
  ['Moderne Verteidigung', 'e4 g6', 'Schwarz stellt den Läufer nach g7 und wartet ab.'],
  ['Aljechin-Verteidigung', 'e4 Nf6', 'Der Springer lockt die weissen Bauern nach vorn, um sie später anzugreifen.'],
  ['Nimzowitsch-Verteidigung', 'e4 Nc6', 'Schwarz bringt zuerst den Springer und kämpft um d4.'],
  ['Owen-Verteidigung', 'e4 b6', 'Der Läufer kommt nach b7 und greift e4 von weitem an.'],
  // 1.d4
  ['Damengambit', 'd4 d5 c4', 'Weiss bietet den c-Bauern an, um die Mitte zu gewinnen.'],
  ['Angenommenes Damengambit', 'd4 d5 c4 dxc4', 'Schwarz nimmt den Bauern; Weiss holt ihn meist bald zurück.'],
  ['Abgelehntes Damengambit', 'd4 d5 c4 e6', 'Schwarz hält den Bauern d5 mit e6 fest.'],
  ['Slawische Verteidigung', 'd4 d5 c4 c6', 'Schwarz deckt d5 mit c6; der Läufer c8 bleibt frei.'],
  ['Albins Gegengambit', 'd4 d5 c4 e5', 'Schwarz opfert einen Bauern und drängt nach vorn.'],
  ['Tschigorin-Verteidigung', 'd4 d5 c4 Nc6', 'Schwarz kämpft mit den Figuren um die Mitte.'],
  ['Londoner System', 'd4 d5 Bf4', 'Weiss stellt den Läufer nach f4 und baut immer gleich auf.'],
  ['Londoner System', 'd4 Nf6 Bf4'],
  ['Londoner System', 'd4 d5 Nf3 Nf6 Bf4'],
  ['Blackmar-Diemer-Gambit', 'd4 d5 e4', 'Weiss opfert einen Bauern für schnellen Angriff.'],
  ['Indische Verteidigung', 'd4 Nf6', 'Der Springer hält Weiss vom Vorstoss e4 ab.'],
  ['Trompowsky-Angriff', 'd4 Nf6 Bg5', 'Der Läufer greift gleich den Springer f6 an.'],
  ['Königsindische Verteidigung', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'Schwarz lässt Weiss die Mitte und greift sie später mit e5 oder c5 an.'],
  ['Grünfeld-Verteidigung', 'd4 Nf6 c4 g6 Nc3 d5', 'Schwarz tauscht in der Mitte und greift d4 mit dem Läufer g7 an.'],
  ['Nimzowitsch-Indische Verteidigung', 'd4 Nf6 c4 e6 Nc3 Bb4', 'Der Läufer fesselt den Springer c3 und kämpft so um e4.'],
  ['Damenindische Verteidigung', 'd4 Nf6 c4 e6 Nf3 b6', 'Der Läufer kommt nach b7 und kämpft um das Feld e4.'],
  ['Katalanische Eröffnung', 'd4 Nf6 c4 e6 g3', 'Der weisse Läufer kommt nach g2 und zielt über die lange Diagonale.'],
  ['Benoni-Verteidigung', 'd4 Nf6 c4 c5 d5', 'Schwarz greift die Mitte mit c5 an und bekommt dafür Spiel am Damenflügel.'],
  ['Wolga-Gambit', 'd4 Nf6 c4 c5 d5 b5', 'Schwarz opfert einen Bauern für offene Linien am Damenflügel.'],
  ['Budapester Gambit', 'd4 Nf6 c4 e5', 'Schwarz opfert einen Bauern für schnelle Figuren.'],
  ['Holländische Verteidigung', 'd4 f5', 'Schwarz kämpft mit dem f-Bauern um das Feld e4.'],
  ['Alt-Benoni', 'd4 c5', 'Schwarz greift d4 sofort mit dem c-Bauern an.'],
  // andere
  ['Englisch: Symmetrische Variante', 'c4 c5', 'Schwarz spiegelt den weissen Zug.'],
  ['From-Gambit', 'f4 e5', 'Schwarz opfert einen Bauern gegen die Bird-Eröffnung.'],
  ['Narrenmatt', 'f3 e5 g4 Qh4#', 'Das schnellste Matt im Schach: Nach f3 und g4 steht der weisse König offen.'],
  ['Narrenmatt', 'f3 e6 g4 Qh4#'],
  ['Narrenmatt', 'f4 e6 g4 Qh4#'],
  ['Narrenmatt', 'f4 e5 g4 Qh4#'],
];
// Auf Englisch sind Name und Idee übersetzt, die Züge nie; opening-info.js übersetzt seine Schlüssel gleich
export const OPENINGS = isEnglish() ? LIST.map(([name, moves, idea]) => [t(name), moves, t(idea)]) : LIST;

// Der deutsche Name: Unter ihm merkt sich das Info-Feld, was schon einmal offen war, damit es nach einem Sprachwechsel noch gilt
const GERMAN = new Map(LIST.map(([name], i) => [OPENINGS[i][0], name]));
export const germanName = (name) => GERMAN.get(name) ?? name;

// Stellung ohne Zugzähler: Figuren, wer am Zug ist, Rochaderechte
const key = (fen) => fen.split(' ').slice(0, 3).join(' ');

let known = null;
// Stellung → { name, idea }; Zeilen ohne Idee übernehmen die Idee der ersten Zeile mit demselben Namen.
// clashes: Stellungen, die zwei verschiedene Namen bekämen (darf es nicht geben; tests-core.js)
export function openingTable() {
  if (known) return known;
  const ideas = new Map(), map = new Map(), clashes = [];
  for (const [name, moves, idea] of OPENINGS) {
    if (idea && !ideas.has(name)) ideas.set(name, idea);
    const chess = new Chess();
    for (const san of moves.split(' ')) chess.move(san);
    const at = key(chess.fen()), before = map.get(at);
    if (before && before.name !== name) clashes.push(`${before.name} / ${name}`);
    map.set(at, { name, idea: ideas.get(name) || '' });
  }
  known = { map, clashes };
  return known;
}

// Was die Stimme sagt, wenn eine neue Eröffnung erkannt ist (tools/stimme-texte.mjs nimmt alle Namen mit)
export const openingSaid = (name) => `${name}.`;
export const openingNames = () => [...new Set([...openingTable().map.values()].map(({ name }) => name))];

// wie openingOf, dazu ply: mit welchem Zug sie erreicht war (für das Info-Feld, opening-field.js)
export function openingAt(fens, upTo = fens.length - 1) {
  if (!fens.length || key(fens[0]) !== key(DEFAULT_POSITION)) return null;
  const { map } = openingTable();
  for (let i = Math.min(upTo, fens.length - 1); i > 0; i--) {
    const found = map.get(key(fens[i]));
    if (found) return { ...found, ply: i };
  }
  return null;
}

// fens: Stellungen der Partie (fens[0] = Anfang); Eröffnung der Stellung upTo oder der letzten erkannten davor.
// Nur für Partien aus der Grundstellung.
export function openingOf(fens, upTo = fens.length - 1) {
  if (!fens.length || key(fens[0]) !== key(DEFAULT_POSITION)) return null;
  const { map } = openingTable();
  for (let i = Math.min(upTo, fens.length - 1); i > 0; i--) {
    const found = map.get(key(fens[i]));
    if (found) return found;
  }
  return null;
}
