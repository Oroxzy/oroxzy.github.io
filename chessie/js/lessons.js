// Die 22 Lektionen (die letzten vier: Taktik und Mattbilder): nur Inhalt, keine Logik (Regeln: lesson-rules.js, Ablauf: learn.js, Prüfung: tests-lessons.js).
// Lektion: id, title, learned (Satz am Schluss), piece (Figur im Schlussfenster, sonst der König), steps.
// Schritt: { kind, text, fen, … }; text und done (Satz nach der Lösung) liest die Stimme vor, darum ganze, kurze Sätze.
//   explain Kreuze auf den Feldern, auf die der König am Zug nicht darf, roter Pfeil vom Schach; bei Fragen und Aufgaben erst
//           nach der Lösung, beim Vorführen erst am Schluss ('immer': von Anfang an)
//   proof   Pfeile nach der Lösung: ['*' = gezogene Figur | von, nach, 'threat' | 'rank1']; ohne: Doppelangriff, Schach und (Ziel keep)
//           Angreifer und Beschützer von selbst
//   refute  was das Brett zu einem falschen Zug zeigt: { zug | default: [Pfeile, leuchtende Felder] } (Ziele safe, mate, attack: von selbst)
//   names   Namensschilder: { Feld: Name }, zwei Felder am Stück = in ihrer Mitte
//   show    zeigen: select (Figur mit ihren Punkten), hint (Felder leuchten), arrows ([von, nach] | [von, nach, 'threat']),
//           demo (Züge laufen von selbst)
//   find    Felder anklicken: ask = [{ say, squares, why }]; say steht in der Aufgabe, why: { Feld: Satz } für ein Feld, das fast stimmt
//           (das Brett zeigt dazu, wer die Figur dort angreift und wer sie beschützt)
//   stars   eine Figur sammelt Sterne: from, stars, par (kürzester Weg)
//   move    ein Zug: goal (siehe meets in lesson-rules.js), solution, tip, wrong, lead (Züge davor), then (Züge danach)
//   choice  Frage: options, answer, why (Satz je falscher Antwort), fact (Behauptung, die der Test nachrechnet), then (Züge danach)
// notation: Zugschrift, steht gross auf der Karte und wird nicht vorgelesen; der Test vergleicht sie mit dem Zug
//   play    bis zum Matt gegen Stockfish: limit = höchstens so viele eigene Züge
import { T, isEnglish } from './lang.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const STRONGEST = 'Wähl die Dame, sie ist die stärkste Figur.';
const TAKEN = 'Schau auf den roten Pfeil: So schlägt Schwarz eine deiner Figuren.';
const PAWN_GUARDS = 'Dieses Feld bewacht ein Bauer. Er schlägt deinen Springer.';
const file = (letter) => [1, 2, 3, 4, 5, 6, 7, 8].map((rank) => letter + rank);
const rank = (number) => [...'abcdefgh'].map((letter) => letter + number);

const GERMAN = [
  {
    id: 'brett', title: 'Das Brett', learned: 'Du findest jedes Feld und kennst die Aufstellung.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/8/8/8/8 w - - 0 1', text: 'Das ist das Schachbrett. Es hat 64 Felder, abwechselnd hell und dunkel. Zwei Seiten spielen gegeneinander: Weiss und Schwarz.' },
      { kind: 'show', fen: '8/8/8/8/8/8/8/8 w - - 0 1', hint: file('e'), text: 'Die senkrechten Streifen heissen Linien. Sie tragen die Buchstaben a bis h. Hier leuchtet die e-Linie.' },
      { kind: 'show', fen: '8/8/8/8/8/8/8/8 w - - 0 1', hint: rank(4), text: 'Die waagrechten Streifen heissen Reihen. Sie tragen die Zahlen 1 bis 8. Hier leuchtet die vierte Reihe.' },
      { kind: 'show', fen: '8/8/8/8/8/8/8/8 w - - 0 1', hint: ['e4'], text: 'Jedes Feld hat einen Namen: zuerst der Buchstabe der Linie, dann die Zahl der Reihe. Das hier ist e4.' },
      {
        kind: 'find', fen: '8/8/8/8/8/8/8/8 w - - 0 1', text: 'Jetzt du. Such das Feld, das in der Aufgabe steht, und klick es an.',
        ask: ['c3', 'f6', 'a8', 'h2', 'd5'].map((square) => ({ say: `Klick auf ${square}.`, squares: [square] })), done: 'So liest man das Brett. Das brauchst du ab jetzt ständig.',
      },
      { kind: 'show', fen: START, names: { a1: 'Turm', b1: 'Springer', c1: 'Läufer', f1: 'Läufer', g1: 'Springer', h1: 'Turm', d3e3: 'Bauern' }, text: 'So stehen die Figuren am Anfang, Weiss unten und Schwarz oben. Aussen stehen die Türme, daneben die Springer, dann die Läufer. Davor stehen acht Bauern.' },
      { kind: 'show', fen: START, hint: ['d1', 'd8'], names: { d1: 'Dame', e1: 'König' }, text: 'In der Mitte stehen Dame und König. Die Dame steht immer auf ihrer eigenen Farbe: die weisse auf einem hellen Feld, die schwarze auf einem dunklen.' },
      {
        kind: 'find', fen: START, text: 'Erkennst du die Figuren? Klick die Figur an, die in der Aufgabe steht.',
        ask: [
          { say: 'Klick auf die weisse Dame.', squares: ['d1'] },
          { say: 'Klick auf einen weissen Springer.', squares: ['b1', 'g1'] },
          { say: 'Klick auf den schwarzen König.', squares: ['e8'] },
          { say: 'Klick auf einen weissen Läufer.', squares: ['c1', 'f1'] },
          { say: 'Klick auf einen schwarzen Turm.', squares: ['a8', 'h8'] },
        ],
        done: 'Damit kennst du alle sechs Figuren: Bauer, Springer, Läufer, Turm, Dame und König.',
      },
      { kind: 'show', fen: START, demo: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], text: 'Weiss macht immer den ersten Zug. Danach ziehen beide abwechselnd, jedes Mal genau eine Figur. Auf einem Feld hat nur eine Figur Platz.' },
      { kind: 'show', fen: START, hint: ['e1', 'e8'], text: 'Es geht um den König. Wer den gegnerischen König so angreift, dass er nicht mehr entkommt, gewinnt die Partie. Das heisst Matt, und dahin führen dich die nächsten Lektionen.' },
    ],
  },
  {
    id: 'turm', title: 'Der Turm', piece: 'r', learned: 'Der Turm zieht gerade, so weit der Weg frei ist.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/3R4/8/8/8 w - - 0 1', select: 'd4', text: 'Der Turm zieht gerade: nach oben, unten, links und rechts. Er darf so weit, wie der Weg frei ist. Die Punkte zeigen alle Felder, die er erreicht.' },
      { kind: 'stars', fen: '8/8/8/8/8/8/8/R7 w - - 0 1', from: 'a1', stars: ['a5', 'f5', 'f2'], par: 3, text: 'Sammle mit dem Turm alle Sterne ein. Klick auf einen Punkt, oder zieh den Turm dorthin.', done: 'Immer schön geradeaus.' },
      { kind: 'show', fen: '8/8/3P4/8/1P1R4/8/8/8 w - - 0 1', select: 'd4', text: 'Der Turm kann nicht über andere Figuren springen. Steht eine eigene Figur im Weg, ist davor Schluss.' },
      { kind: 'show', fen: '8/3p4/8/8/3R2n1/8/8/8 w - - 0 1', select: 'd4', text: 'Steht eine gegnerische Figur im Weg, darf der Turm sie schlagen. Er zieht auf ihr Feld, und sie kommt vom Brett. Ein roter Rahmen zeigt, was er schlagen kann.' },
      { kind: 'move', fen: '8/2n5/8/8/7p/2R5/8/8 w - - 0 1', goal: { capture: 'c7' }, solution: 'c3c7', text: 'Schlag mit dem Turm eine schwarze Figur.', tip: 'Schau die c-Linie hinauf.', wrong: 'Da steht niemand. Such eine schwarze Figur, zu der ein gerader Weg führt.', done: 'Der Springer ist weg, und der Turm steht jetzt auf seinem Feld.' },
      { kind: 'stars', fen: '8/8/8/3P4/8/8/P7/R7 w - - 0 1', from: 'a1', stars: ['d3', 'd7'], par: 5, text: 'Jetzt stehen dir eigene Bauern im Weg. Finde mit dem Turm einen Weg zu beiden Sternen.', done: 'Manchmal ist der Umweg der kürzeste Weg.' },
    ],
  },
  {
    id: 'laeufer', title: 'Der Läufer', piece: 'b', learned: 'Der Läufer zieht schräg und bleibt auf seiner Farbe.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/3B4/8/8/8 w - - 0 1', select: 'd4', text: 'Der Läufer zieht schräg, so weit der Weg frei ist. Im Schach sagt man dazu: diagonal.' },
      { kind: 'show', fen: '8/8/8/8/8/8/8/2B2B2 w - - 0 1', hint: ['c1', 'f1'], text: 'Ein Läufer bleibt immer auf seiner Farbe. Der linke steht auf einem dunklen Feld und kommt nie auf ein helles. Darum hat jede Seite zwei: einen für die dunklen und einen für die hellen Felder.' },
      { kind: 'stars', fen: '8/8/8/8/8/8/8/2B5 w - - 0 1', from: 'c1', stars: ['f4', 'd6', 'b4'], par: 3, text: 'Sammle mit dem Läufer alle Sterne ein.', done: 'Alle Sterne lagen auf dunklen Feldern, genau wie der Läufer.' },
      { kind: 'move', fen: '7r/8/8/4p3/8/8/1B6/8 w - - 0 1', goal: { capture: 'e5' }, solution: 'b2e5', text: 'Auch der Läufer springt nicht. Schlag die schwarze Figur, die er erreichen kann.', tip: 'Folge der Diagonale nach rechts oben, bis jemand im Weg steht.', wrong: 'Dort ist niemand. Du sollst eine schwarze Figur schlagen.', done: 'Der Bauer stand vor dem Turm. Darum war der Turm noch sicher.' },
      { kind: 'stars', fen: '8/8/8/8/8/4P3/8/2B5 w - - 0 1', from: 'c1', stars: ['h6', 'e7'], par: 4, text: 'Dein Bauer versperrt den direkten Weg. Wie kommt der Läufer trotzdem zu den Sternen?', done: 'Ein eigener Bauer kann einen Läufer ganz schön einsperren.' },
    ],
  },
  {
    id: 'dame', title: 'Die Dame', piece: 'q', learned: 'Die Dame zieht gerade und schräg. Sie ist die stärkste Figur.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1', select: 'd4', text: 'Die Dame ist die stärkste Figur. Sie kann alles, was Turm und Läufer können: gerade und schräg ziehen, so weit der Weg frei ist.' },
      { kind: 'stars', fen: '8/8/8/8/8/8/8/3Q4 w - - 0 1', from: 'd1', stars: ['h5', 'e8', 'a4'], par: 3, text: 'Sammle mit der Dame alle Sterne ein.', done: 'Drei Züge für das halbe Brett. So beweglich ist nur die Dame.' },
      { kind: 'move', fen: '8/3p4/8/7r/n7/3P4/2P5/3Q4 w - - 0 1', goal: { capture: 'h5' }, solution: 'd1h5', text: 'Über Figuren springen kann auch die Dame nicht. Nur eine der drei schwarzen Figuren ist erreichbar. Schlag sie.', tip: 'Zwei Wege sind durch deine Bauern versperrt. Schau nach rechts oben.', wrong: 'Noch niemand geschlagen. Prüf jeden Weg: Wo steht kein eigener Bauer dazwischen?', done: 'Der Weg zum Turm war frei.' },
      { kind: 'move', fen: '8/1n6/8/6n1/8/8/8/3Q4 w - - 0 1', goal: { attack: ['b7', 'g5'] }, solution: 'd1d5', text: 'Zieh die Dame so, dass sie beide Springer gleichzeitig angreift. Schlagen darfst du noch nicht.', tip: 'Such ein Feld, von dem aus sie beide Springer sieht, zum Beispiel in der Mitte der d-Linie.', wrong: 'Von dort greift die Dame nicht beide Springer an.', done: 'Nur einer der beiden kann weglaufen, den anderen bekommst du. So etwas heisst Doppelangriff.' },
      { kind: 'move', fen: '3rk3/1b4p1/5n2/8/3Q4/8/8/8 w - - 0 1', arrows: [['d8', 'd4', 'threat']], goal: { safe: true }, solution: 'd4b6', text: 'Der Turm greift deine Dame an. Bring sie auf ein Feld, auf dem sie niemand schlagen kann.', tip: 'Geh von der d-Linie weg und prüf, ob Läufer und Springer das neue Feld erreichen.', wrong: 'Dort kann dir eine schwarze Figur die Dame wegnehmen.', done: 'Die Dame ist wertvoll. Schau darum vor jedem Zug, ob sie jemand angreift.' },
    ],
  },
  {
    id: 'koenig', title: 'Der König', learned: 'Der König geht ein Feld weit und nie auf ein angegriffenes Feld.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/3K4/8/8/8 w - - 0 1', select: 'd4', text: 'Der König geht nur ein Feld weit, aber in jede Richtung. Er ist langsam und trotzdem die wichtigste Figur. Ohne König ist die Partie verloren.' },
      { kind: 'stars', fen: '8/8/8/8/8/8/8/4K3 w - - 0 1', from: 'e1', stars: ['f2', 'e3', 'd4'], par: 3, text: 'Geh mit dem König zu allen Sternen.', done: 'Schritt für Schritt kommt auch der König ans Ziel.' },
      { kind: 'show', fen: '4r3/8/8/8/3K4/8/8/8 w - - 0 1', select: 'd4', arrows: [['e8', 'e1', 'threat']], text: 'Der König darf nie auf ein Feld gehen, das der Gegner angreift. Dieser Turm bewacht die ganze e-Linie. Darum fehlen dort die Punkte.' },
      { kind: 'stars', fen: '8/8/8/8/8/r3P3/8/3K4 w - - 0 1', from: 'd1', stars: ['d5'], par: 4, arrows: [['a3', 'e3', 'threat']], text: 'Der Turm bewacht die dritte Reihe, aber nur bis zu deinem Bauern. Bring den König zum Stern.', done: 'Hinter dem Bauern war der Weg sicher.' },
      { kind: 'move', fen: '1b6/8/8/4r3/3K4/3b4/8/8 w - - 0 1', goal: { capture: 'd3' }, solution: 'd4d3', text: 'Der König darf auch schlagen, aber nur Figuren, die niemand beschützt. Eine der beiden Figuren neben ihm ist ungeschützt. Schlag sie.', tip: 'Der Turm wird vom Läufer auf b8 beschützt. Und der Läufer auf d3?', wrong: 'Der König soll schlagen. Schau die zwei schwarzen Figuren direkt neben ihm an.', refute: { default: ['d3', 'e5'] }, done: 'Im Schach nennt man eine beschützte Figur gedeckt. Der Läufer war ungedeckt.' },
    ],
  },
  {
    id: 'springer', title: 'Der Springer', piece: 'n', learned: 'Der Springer zieht wie ein L und springt über andere hinweg.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', select: 'd4', hint: ['d5', 'd6', 'e6'], text: 'Der Springer zieht anders als alle anderen: zwei Felder geradeaus und dann eines zur Seite, wie ein grosses L.' },
      { kind: 'show', fen: START, demo: ['g1f3', 'b8c6', 'b1c3', 'g8f6'], text: 'Er ist die einzige Figur, die über andere springen darf. Darum kann er schon im ersten Zug über die Bauern hinweg.' },
      { kind: 'stars', fen: '8/8/8/8/8/8/8/1N6 w - - 0 1', from: 'b1', stars: ['c3', 'd5', 'e7'], par: 3, text: 'Sammle mit dem Springer alle Sterne ein.', done: 'Hast du es gemerkt? Bei jedem Sprung wechselt er die Feldfarbe.' },
      { kind: 'stars', fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', from: 'd4', stars: ['d5'], par: 3, text: 'Der Stern liegt direkt daneben. Trotzdem braucht der Springer mehrere Sprünge. Wie kommt er hin?', done: 'Was nah aussieht, ist für den Springer oft weit weg.' },
      { kind: 'move', fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', goal: { attack: ['e8', 'a8'] }, solution: 'd5c7', then: ['e8d7', 'c7a8'], text: 'Zieh den Springer so, dass er König und Turm gleichzeitig angreift.', tip: 'Such ein Feld auf der siebten Reihe, zwischen Turm und König.', wrong: 'Von dort greift der Springer nicht beide an.', done: 'Das heisst Gabel. Der König muss ausweichen, und du schlägst den Turm.' },
    ],
  },
  {
    id: 'bauer', title: 'Der Bauer', piece: 'p', learned: 'Der Bauer zieht geradeaus und schlägt schräg.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/4P3/8/8/8 w - - 0 1', select: 'e4', text: 'Der Bauer geht nur vorwärts, immer ein Feld geradeaus. Zurück kann er nie.' },
      { kind: 'show', fen: '8/8/8/8/8/8/4P3/8 w - - 0 1', select: 'e2', text: 'Steht er noch auf seinem Startfeld, darf er auch zwei Felder auf einmal gehen. Danach geht es nur noch in Einerschritten.' },
      { kind: 'move', fen: '8/8/8/8/8/8/3P4/8 w - - 0 1', goal: { moves: ['d2d4'] }, solution: 'd2d4', text: 'Zieh den Bauern zwei Felder vor.', tip: 'Von d2 nach d4.', wrong: 'Das war ein Feld. Vom Startfeld aus darf er zwei.', done: 'Mit diesem Zug beginnen viele Partien.' },
      { kind: 'show', fen: '8/8/8/3pp3/4P3/8/8/8 w - - 0 1', select: 'e4', text: 'Schlagen darf der Bauer nur schräg nach vorn. Geradeaus schlägt er nie. Steht dort jemand direkt vor ihm, kommt er nicht vorbei.' },
      { kind: 'move', fen: '8/8/8/8/1bn2r2/1P3P2/7P/8 w - - 0 1', goal: { capture: 'c4' }, solution: 'b3c4', text: 'Schlag mit einem deiner Bauern eine schwarze Figur.', tip: 'Schräg nach vorn: Welcher Bauer hat dort jemanden stehen?', wrong: 'Das war kein Schlagzug. Bauern schlagen schräg nach vorn.', done: 'Geradeaus standen Läufer und Turm, die waren sicher. Der Springer nicht.' },
      { kind: 'stars', fen: '8/8/8/4p3/3n4/2b5/1P6/8 w - - 0 1', from: 'b2', stars: ['c3', 'd4', 'e5'], par: 3, text: 'Schlag dich mit dem Bauern durch alle drei Figuren.', done: 'Schräg, schräg, schräg. Im echten Spiel würde der Gegner dazwischen natürlich auch ziehen.' },
    ],
  },
  {
    id: 'schach', title: 'Schach!', learned: 'Aus dem Schach führen drei Wege: weggehen, dazwischenstellen, schlagen.',
    steps: [
      { kind: 'show', fen: '4k3/8/8/8/8/8/8/4RK2 b - - 0 1', arrows: [['e1', 'e8', 'threat']], text: 'Greift eine Figur den König an, heisst das Schach. Wer im Schach steht, muss seinen König sofort retten. Ein anderer Zug ist nicht erlaubt.' },
      { kind: 'move', fen: '4r1k1/8/8/8/8/8/8/4K3 w - - 0 1', goal: { any: true }, solution: 'e1d2', arrows: [['e8', 'e1', 'threat']], text: 'Es gibt drei Wege aus dem Schach. Der erste: Der König geht weg. Bring ihn in Sicherheit.', tip: 'Geh von der e-Linie herunter.', done: 'Auf dem neuen Feld erreicht ihn der Turm nicht mehr.' },
      { kind: 'move', fen: '4r1k1/8/8/8/8/8/5P2/2B1K3 w - - 0 1', goal: { block: true }, solution: 'c1e3', arrows: [['e8', 'e1', 'threat']], text: 'Der zweite Weg: Stell eine Figur dazwischen. Schütz deinen König mit dem Läufer.', tip: 'Der Läufer kommt auf e3 in die Linie des Turms.', wrong: 'Auch das rettet den König. Versuch es jetzt mit einer Figur dazwischen.', done: 'Der Läufer fängt den Angriff ab, und der Bauer beschützt ihn.' },
      { kind: 'move', fen: '4r1k1/8/8/1B6/8/8/8/4K3 w - - 0 1', goal: { capture: 'e8' }, solution: 'b5e8', arrows: [['e8', 'e1', 'threat']], text: 'Der dritte Weg ist oft der beste: Schlag die Figur, die Schach gibt.', tip: 'Der Läufer sieht den Turm schon, schräg nach oben.', wrong: 'Auch das rettet den König. Es geht aber besser: Schlag den Turm.', done: 'Das Schach ist weg und der Turm auch.' },
      { kind: 'move', fen: '4k3/8/8/8/8/8/8/R5K1 w - - 0 1', goal: { check: true }, solution: 'a1a8', text: 'Jetzt greifst du an. Gib mit dem Turm Schach.', tip: 'Stell den Turm auf dieselbe Reihe oder Linie wie den König.', wrong: 'Von dort greift der Turm den König nicht an.', done: 'Schach! Schwarz muss jetzt den König retten.' },
    ],
  },
  {
    id: 'matt', title: 'Matt und Patt', learned: 'Schachmatt, kurz matt: Schach ohne Ausweg, verloren. Patt: kein Schach und kein Zug, unentschieden.',
    steps: [
      { kind: 'show', fen: '3R2k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', explain: true, text: 'Steht der König im Schach und hilft keiner der drei Wege, ist er schachmatt, kurz matt. Wer matt ist, hat verloren. Der rote Pfeil zeigt das Schach, die Kreuze die gesperrten Felder.' },
      { kind: 'move', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', explain: true, goal: { mate: true }, solution: 'd1d8', text: 'Setz matt in einem Zug.', tip: 'Der König kann nicht nach vorn. Greif ihn auf seiner eigenen Reihe an.', wrong: 'Das ist noch kein Matt. Der König muss angegriffen sein und darf nicht entkommen.', done: 'Schachmatt! Dieses Matt heisst Grundreihenmatt und kommt sehr oft vor.' },
      { kind: 'move', fen: '6k1/8/6K1/8/8/8/8/1Q6 w - - 0 1', explain: true, goal: { mate: true }, solution: 'b1b8', text: 'Hier hilft dein König mit: Er nimmt dem schwarzen König drei Felder weg. Setz matt mit der Dame.', tip: 'Der schwarze König klebt am Rand. Greif ihn auf der achten Reihe an.', wrong: 'Der König kommt noch weg. Welcher Zug nimmt ihm alle Felder?', done: 'Schachmatt! Dame und König zusammen sind stark.' },
      { kind: 'show', fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', explain: true, text: 'Vergleich zwei fast gleiche Bilder. Die Dame auf g7 gibt Schach, und dein König schützt sie. Der schwarze König hat kein Feld mehr: matt, Weiss gewinnt.' },
      { kind: 'show', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', explain: true, text: 'Nun steht die Dame ein Feld daneben: kein roter Pfeil, kein Schach. Trotzdem hat der König kein Feld, und Schwarz kann nicht ziehen. Das ist Patt: unentschieden.' },
      { kind: 'choice', fen: 'R5k1/5pp1/7p/8/8/8/8/6K1 b - - 0 1', explain: true, options: ['Nur Schach', 'Matt', 'Patt'], answer: 0, proof: [['g8', 'h7', 'rank1']], fact: { check: true, mate: false }, text: 'Schwarz ist am Zug. Was ist das?', why: ['', 'Schau noch einmal: Der König hat ein Feld, auf das er fliehen kann.', 'Der Turm greift den König an, also kann es kein Patt sein.'], done: 'Der König schlüpft nach h7 hinaus. Wie gut, dass der Bauer dort Platz gemacht hat.' },
      { kind: 'choice', fen: '6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1', explain: true, options: ['Nur Schach', 'Matt', 'Patt'], answer: 1, fact: { mate: true }, text: 'Und hier? Schwarz ist am Zug.', why: ['Such ein Feld für den König. Es gibt keines, und den Springer kann niemand schlagen.', '', 'Der Springer greift den König an, also kann es kein Patt sein.'], done: 'Der König ist von seinen eigenen Figuren eingesperrt. Das nennt man ersticktes Matt.' },
      { kind: 'choice', fen: '7k/5Q2/8/6K1/8/8/8/8 b - - 0 1', explain: true, options: ['Nur Schach', 'Matt', 'Patt'], answer: 2, fact: { stalemate: true }, text: 'Noch eines. Schwarz ist am Zug.', why: ['Niemand greift den König an, also ist es kein Schach.', 'Für ein Matt müsste der König angegriffen sein.', ''], done: 'Der König steht nicht im Schach, hat aber kein Feld mehr. Die Partie endet unentschieden, man sagt auch Remis.' },
      { kind: 'move', fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', explain: true, goal: { mate: true }, solution: 'g1g7', text: 'Setz matt, und pass auf, dass es kein Patt wird.', tip: 'Stell die Dame direkt vor den König. Dein König beschützt sie.', wrong: 'Noch kein Matt. Die Dame darf ganz nah heran, wenn dein König sie beschützt.', done: 'Schachmatt! Einen Schritt daneben wäre es Patt gewesen.' },
    ],
  },
  {
    id: 'rochade', title: 'Die Rochade', learned: 'Mit der Rochade bringst du König und Turm in einem Zug in Stellung.',
    steps: [
      { kind: 'show', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', demo: ['e1g1'], text: 'Die Rochade ist der einzige Zug, bei dem zwei Figuren auf einmal ziehen. Der König geht zwei Felder zum Turm, und der Turm stellt sich auf die andere Seite neben ihn.' },
      { kind: 'show', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', demo: ['e1c1'], text: 'Das geht auch zum anderen Turm. Weil er weiter weg steht, heisst das die lange Rochade. Die andere ist die kurze.' },
      { kind: 'move', fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5', goal: { castle: 'k' }, solution: 'e1g1', text: 'Mach die kurze Rochade. Zieh dazu den König zwei Felder nach rechts.', tip: 'Klick auf den König und dann auf g1. Der Turm kommt von selbst mit.', wrong: 'Das war keine Rochade. Nimm den König und geh zwei Felder zum Turm.', done: 'Der König steht jetzt sicher hinter seinen Bauern.' },
      { kind: 'show', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/RN2K2R w KQkq - 0 1', select: 'e1', hint: ['b1'], text: 'Die Rochade hat Bedingungen. König und Turm dürfen noch nie gezogen haben, und zwischen ihnen muss alles frei sein. Hier steht links ein Springer im Weg.' },
      { kind: 'show', fen: '4kr2/pppp2pp/8/8/8/8/PPPP2PP/R3K2R w KQ - 0 1', arrows: [['f8', 'f1', 'threat']], select: 'e1', text: 'Der König darf auch nicht im Schach stehen, und er darf nicht über ein angegriffenes Feld gehen. Hier bewacht der Turm das Feld f1, darum fällt die kurze Rochade weg.' },
      { kind: 'move', fen: '4kr2/pppp2pp/8/8/8/8/PPPP2PP/R3K2R w KQ - 0 1', arrows: [['f8', 'f1', 'threat']], goal: { castle: 'q' }, solution: 'e1c1', text: 'Kurz geht es nicht. Mach die lange Rochade.', tip: 'Zieh den König von e1 nach c1.', wrong: 'Das war keine Rochade. Geh mit dem König zwei Felder nach links.', done: 'König und Turm haben wieder in einem einzigen Zug gezogen.' },
      { kind: 'choice', fen: '4k3/pppp1ppp/8/8/4r3/8/PPPP1PPP/R3K2R w KQ - 0 1', options: ['Ja', 'Nein'], answer: 1, proof: [['e4', 'e1', 'threat']], fact: { legal: 'e1g1', is: false }, text: 'Darf Weiss hier rochieren?', why: ['Schau auf die e-Linie: Dort steht ein schwarzer Turm.', ''], done: 'Der König steht im Schach. Mit der Rochade darf man nicht aus dem Schach fliehen.' },
      { kind: 'show', fen: 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQ1RK1 w - - 8 6', hint: ['g1', 'f1', 'g8', 'f8'], text: 'Warum das Ganze? In der Mitte wird gekämpft, dort lebt der König gefährlich. Rochiere darum früh, am besten in den ersten zehn Zügen.' },
    ],
  },
  {
    id: 'sonderzuege', title: 'Umwandlung und en passant', piece: 'p', learned: 'Bauern werden am Ende zur Dame, und sie können im Vorbeigehen schlagen.',
    steps: [
      { kind: 'show', fen: '8/P5k1/8/8/8/8/8/K7 w - - 0 1', demo: ['a7a8q'], text: 'Erreicht ein Bauer die letzte Reihe, verwandelt er sich. Du darfst wählen: Dame, Turm, Läufer oder Springer. Fast immer nimmt man die Dame.' },
      { kind: 'move', fen: '8/4P3/6k1/8/8/8/8/4K3 w - - 0 1', goal: { promote: 'q' }, solution: 'e7e8q', text: 'Zieh den Bauern auf die letzte Reihe und mach eine Dame daraus.', tip: 'Zieh nach e8 und wähl dann die Dame.', wrong: { e7e8r: STRONGEST, e7e8b: STRONGEST, e7e8n: STRONGEST, default: 'Zieh nach e8 und wähl dann die Dame.' }, done: 'Aus dem kleinsten wird die stärkste. Darum sind Bauern kurz vor dem Ziel so gefährlich.' },
      { kind: 'move', fen: '8/2q1P1k1/8/8/8/8/8/4K3 w - - 0 1', goal: { promote: 'n' }, solution: 'e7e8n', proof: [['*', 'g7', 'threat'], ['*', 'c7', 'threat']], then: ['g7f7', 'e8c7'], text: 'Manchmal ist eine andere Figur besser. Welche greift von e8 aus König und Dame gleichzeitig an?', tip: 'Hier schafft die Gabel nur der Springer.', wrong: 'Damit greifst du nicht König und Dame zugleich an. Denk an die Gabel.', done: 'Der Springer gibt Schach und holt sich danach die Dame.' },
      { kind: 'show', fen: '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', demo: ['d7d5', 'e5d6'], text: 'En passant heisst: im Vorbeigehen. Geht ein Bauer zwei Felder vor und landet genau neben deinem Bauern, darfst du ihn schlagen, als wäre er nur ein Feld gegangen.' },
      { kind: 'move', fen: '4k3/2p5/8/3P4/8/8/8/4K3 b - - 0 1', lead: ['c7c5'], goal: { enPassant: true }, solution: 'd5c6', text: 'Der schwarze Bauer ist eben zwei Felder gegangen. Schlag ihn en passant.', tip: 'Zieh schräg auf das Feld hinter ihm, nach c6.', wrong: 'Das geht auch, aber schlag jetzt den Bauern im Vorbeigehen.', done: 'Das ist nur sofort erlaubt. Einen Zug später wäre die Gelegenheit vorbei.' },
      { kind: 'choice', fen: '4k3/8/3p4/4P3/8/8/8/4K3 b - - 0 1', lead: ['d6d5'], options: ['Ja', 'Nein'], answer: 1, fact: { legal: 'e5d6', is: false }, text: 'Der schwarze Bauer ist eben von d6 nach d5 gegangen. Darfst du ihn en passant schlagen?', why: ['Zähl nach: Wie viele Felder ist er in diesem Zug gegangen?', ''], done: 'Er ist nur ein Feld gegangen. En passant gilt nur nach einem Doppelschritt.' },
    ],
  },
  {
    id: 'lesen', title: 'Züge lesen', piece: 'n', learned: 'Zuerst die Figur, dann das Feld. So liest du jeden Zug.',
    steps: [
      { kind: 'show', fen: START, notation: 'Sf3', demo: ['g1f3'], text: 'Jeder Zug hat eine Kurzschrift. Zuerst steht ein Buchstabe für die Figur, dann das Feld, auf das sie zieht. Das hier heisst Springer nach f3.' },
      { kind: 'show', fen: '8/8/8/8/1KQRBN2/8/8/8 w - - 0 1', notation: 'K D T L S', text: 'K ist der König, D die Dame, T der Turm, L der Läufer und S der Springer. Nur der Bauer hat keinen Buchstaben.' },
      { kind: 'move', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', notation: 'Lc4', goal: { moves: ['f1c4'] }, solution: 'f1c4', text: 'Lies den Zug, und spiel ihn.', tip: 'Das ist ein Zug des Läufers. Nur einer der beiden kommt auf dieses Feld.', wrong: 'Lies noch einmal. Zuerst steht die Figur, dann das Feld.', done: 'Läufer nach c4. Genau das stand da.' },
      { kind: 'move', fen: START, notation: 'd4', goal: { moves: ['d2d4'] }, solution: 'd2d4', text: 'Hier steht vorne kein grosser Buchstabe, also zieht ein Bauer. Spiel den Zug.', tip: 'Such den Bauern, der geradeaus auf d4 kommt.', wrong: 'Gesucht ist ein Bauernzug, und zwar auf das Feld, das da steht.', done: 'Bauer nach d4. Bei Bauern reicht das Feld.' },
      { kind: 'move', fen: 'rnbqkbnr/pppp2pp/8/4pp2/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3', notation: 'Sxe5', goal: { moves: ['f3e5'] }, solution: 'f3e5', text: 'Ein x heisst, dass geschlagen wird. Spiel den Zug.', tip: 'Der Springer schlägt den Bauern auf e5.', wrong: { e4f5: 'Das war ein Bauer. Gesucht ist ein Zug des Springers.', default: 'Vorne steht der Springer, und das x heisst, dass er etwas schlägt.' }, done: 'Springer schlägt e5. So liest man das x.' },
      { kind: 'move', fen: '4k3/8/8/3p4/2P1P3/8/8/4K3 w - - 0 1', notation: 'cxd5', goal: { moves: ['c4d5'] }, solution: 'c4d5', text: 'Schlägt ein Bauer, steht vorne der Buchstabe seiner Linie. Zwei Bauern könnten hier schlagen. Spiel den Zug, der da steht.', tip: 'Nimm den Bauern von der c-Linie.', wrong: { e4d5: 'Das war der Bauer von der e-Linie. Gesucht ist der andere.', default: 'Das x heisst, dass geschlagen wird, und zwar von einem Bauern.' }, done: 'Der Bauer von der c-Linie schlägt auf d5.' },
      { kind: 'show', fen: '4k3/8/8/8/8/8/8/R5K1 w - - 0 1', notation: 'Ta8+', demo: ['a1a8'], text: 'Steht am Ende ein Plus, ist es Schach. Steht dort ein Doppelkreuz, ist es matt.' },
      { kind: 'choice', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', explain: true, notation: 'Dxf7#', then: ['h5f7'], options: ['Schach', 'Matt', 'Patt'], answer: 1, text: 'Die Dame schlägt auf f7. Was sagt das Zeichen ganz am Ende?', why: ['Für ein Schach stünde dort ein Plus.', '', 'Für Patt gibt es kein eigenes Zeichen.'], done: 'Das Doppelkreuz heisst matt. Schau, der König kommt nicht mehr weg.' },
      { kind: 'move', fen: '4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1', notation: 'Sbd2', goal: { moves: ['b1d2'] }, solution: 'b1d2', text: 'Können zwei gleiche Figuren auf dasselbe Feld, nennt ein zweiter Buchstabe die Linie, von der sie kommt. Spiel den Zug.', tip: 'Nimm den Springer von der b-Linie.', wrong: { f3d2: 'Das war der Springer von der f-Linie. Gesucht ist der andere.', default: 'Gesucht ist ein Zug des Springers, und zwar auf d2.' }, done: 'Der Springer von der b-Linie geht nach d2. Jetzt ist klar, wer gemeint ist.' },
      { kind: 'show', fen: 'r3k2r/pppp1ppp/8/8/8/8/PPPP1PPP/R3K2R w KQkq - 0 1', notation: '0-0 und 0-0-0', demo: ['e1g1', 'e8c8'], text: 'Die Rochade hat ein eigenes Zeichen. Zwei Nullen stehen für die kurze, drei Nullen für die lange.' },
      { kind: 'move', fen: '8/1P6/6k1/8/8/8/8/K7 w - - 0 1', notation: 'b8=D', goal: { promote: 'q' }, solution: 'b7b8q', text: 'Wird ein Bauer umgewandelt, steht hinten die neue Figur. Spiel den Zug.', tip: 'Zieh den Bauern nach b8, und wähl die Dame.', wrong: 'Gesucht ist der Bauer. Er wird auf b8 zur Dame.', done: 'Damit kannst du jeden Zug lesen. In der Liste der Züge steht genau diese Schrift.' },
    ],
  },
  {
    id: 'werte', title: 'Was Figuren wert sind', learned: 'Tausch nur, wenn du mindestens so viel bekommst, wie du hergibst.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/1PNBRQ2/8/8/8 w - - 0 1', notation: '1 3 3 5 9', text: 'Figuren sind verschieden stark, und man misst das in Bauern. Ein Bauer zählt 1, Springer und Läufer zählen 3, der Turm 5 und die Dame 9. Der König bekommt keine Zahl, denn er darf nie verloren gehen. Was deine Figuren zusammen wert sind, nennt man Material.' },
      { kind: 'choice', fen: '8/8/8/8/2N1R3/8/8/8 w - - 0 1', options: ['Der Springer', 'Der Turm', 'Beide gleich'], answer: 1, text: 'Welche der beiden Figuren ist mehr wert?', why: ['Der Springer zählt 3. Und der Turm?', '', 'Springer 3, Turm 5: Das ist nicht gleich viel.'], done: 'Der Turm zählt 5, der Springer nur 3.' },
      { kind: 'move', fen: '6k1/5ppp/4p3/3n4/n7/1B6/5PPP/3R2K1 w - - 0 1', goal: { capture: 'a4' }, solution: 'b3a4', text: 'Eine ungedeckte Figur bekommst du geschenkt. Einer der beiden Springer ist ungedeckt. Schlag ihn.', tip: 'Der Springer in der Mitte wird von einem Bauern gedeckt.', refute: { b3d5: [['e6', 'd5']], d1d5: [['e6', 'd5']] }, wrong: { b3d5: 'Dieser Springer ist gedeckt, der Bauer schlägt zurück. Den anderen bekommst du ganz umsonst.', d1d5: 'Dieser Springer ist gedeckt: Der Bauer schlägt deinen Turm. Du gibst 5 und bekommst 3.', default: 'Schau, welcher Springer keinen Beschützer hat.' }, done: 'Drei Punkte geschenkt. Schau bei jedem Zug, ob irgendwo eine Figur ungedeckt steht.' },
      { kind: 'choice', fen: '6k1/5ppp/4p3/3n4/8/8/5PPP/3R2K1 w - - 0 1', options: ['Ja', 'Nein'], answer: 1, proof: [['e6', 'd5', 'threat']], text: 'Lohnt es sich, mit dem Turm den Springer zu schlagen?', why: ['Der Bauer auf e6 schlägt zurück. Rechne: Was gibst du her, was bekommst du?', ''], done: 'Du bekommst 3 und verlierst 5. Das ist ein schlechter Tausch.' },
      { kind: 'move', fen: '6k1/5ppp/3p4/2p1p3/3r4/5N2/PPP2PPP/R5K1 w - - 0 1', goal: { capture: 'd4' }, solution: 'f3d4', text: 'Such einen guten Tausch: Schlag mit dem Springer die Figur, die mehr wert ist als er selbst.', tip: 'Der Springer zählt 3. Such eine 5.', refute: { f3e5: [['d6', 'e5']] }, wrong: { f3e5: 'Der Bauer ist gedeckt. Du bekommst 1 und verlierst 3.', default: 'Such den Turm: Er zählt 5.' }, done: 'Auch wenn ein Bauer zurückschlägt: Du bekommst 5 und gibst 3.' },
      { kind: 'move', fen: '3r2k1/5ppp/8/3n4/8/8/3R1PPP/3R2K1 w - - 0 1', goal: { capture: 'd5' }, solution: 'd2d5', then: ['d8d5', 'd1d5'], text: 'Zähl Angreifer und Verteidiger: Zwei Türme greifen den Springer an, nur einer deckt ihn. Dann darfst du zuschlagen.', tip: 'Schlag mit dem vorderen Turm auf d5.', wrong: 'Schlag den Springer auf d5. Du hast dort einen Angreifer mehr.', done: 'Zusammengezählt hast du 8 bekommen und 5 gegeben.' },
    ],
  },
  {
    id: 'sicher', title: 'Ist meine Figur sicher?', piece: 'n', learned: 'Frag dich vor jedem Zug: Sind meine Figuren sicher?',
    steps: [
      { kind: 'show', fen: '3r2k1/8/8/8/3N4/2P5/8/6K1 w - - 0 1', arrows: [['d8', 'd4', 'threat'], ['c3', 'd4']], text: 'Eine Figur ist angegriffen, wenn der Gegner sie schlagen kann. Sie ist beschützt oder gedeckt, wenn du danach zurückschlagen kannst. Der rote Pfeil zeigt: Der Turm greift deinen Springer an. Der blaue Pfeil zeigt: Dein Bauer beschützt ihn.' },
      {
        kind: 'find', fen: '4r1k1/2p2pp1/3p3p/n7/4N3/1B6/P4PPP/R5K1 w - - 0 1', proof: [['e8', 'e4', 'threat']], text: 'Schwarz greift zwei deiner Figuren an. Eine ist beschützt, die andere nicht.',
        ask: [{ say: 'Klick die angegriffene Figur an, die niemand beschützt.', squares: ['e4'], why: { b3: 'Der Läufer ist angegriffen, aber dein Bauer beschützt ihn. Such die Figur ohne Beschützer.' } }],
        done: 'Niemand beschützt diesen Springer. Der schwarze Turm kann ihn umsonst schlagen.',
      },
      { kind: 'move', fen: '4r1k1/2p2pp1/3p3p/n7/4N3/1B6/P4PPP/R5K1 w - - 0 1', arrows: [['e8', 'e4', 'threat']], goal: { keep: true }, solution: 'e4c3', text: 'Du bist am Zug. Bring den Springer in Sicherheit. Pass auf: Die schwarzen Bauern bewachen einige Felder.', tip: 'Geh mit dem Springer zurück, auf die zweite oder dritte Reihe.', wrong: { e4d6: 'Der Bauer war gedeckt. Ein anderer Bauer schlägt jetzt deinen Springer.', e4f6: 'Das ist Schach, aber der Bauer schlägt deinen Springer.', e4c5: PAWN_GUARDS, e4g5: PAWN_GUARDS, default: TAKEN }, done: 'Jetzt kann Schwarz keine Figur mehr umsonst schlagen.' },
      { kind: 'move', fen: 'r5k1/5pp1/4b2p/4p3/8/P6N/1PP2P1P/3R2K1 w - - 0 1', arrows: [['e6', 'h3', 'threat']], goal: { keep: true }, solution: 'g1g2', text: 'Der Läufer greift deinen Springer an. Der Springer kann nur auf zwei Felder springen, und dort schlagen ihn die Bauern. Beschütz ihn mit einer anderen Figur.', tip: 'Dein König kann sich neben den Springer stellen. Auch der Turm kann ihn beschützen.', wrong: { h3f4: PAWN_GUARDS, h3g5: PAWN_GUARDS, default: TAKEN }, done: 'Wenn der Läufer jetzt schlägt, schlägst du zurück. Springer und Läufer zählen beide 3, das ist ein fairer Tausch.' },
      { kind: 'choice', fen: '6k1/1b3ppp/8/3p4/8/8/5PPP/3Q2K1 w - - 0 1', options: ['Ja', 'Nein'], answer: 1, proof: [['b7', 'd5', 'rank1']], fact: { gives: 'd1d5' }, text: 'Deine Dame kann den Bauern in der Mitte schlagen. Ist das ein guter Zug?', why: ['Schau, wer den Bauern beschützt: Der Läufer würde deine Dame schlagen.', ''], done: 'Der Läufer beschützt den Bauern von weitem. Du würdest 1 bekommen und 9 verlieren.' },
      { kind: 'move', fen: '5rk1/p4p1p/1np3p1/8/8/3B1N1P/1P3PP1/R5K1 b - - 0 1', lead: ['f8d8'], goal: { keep: true }, solution: 'd3e4', text: 'Jetzt wie in einer Partie: Schwarz hat gerade gezogen. Frag dich zuerst: Sind meine Figuren sicher? Mach dann deinen Zug.', tip: 'Der Turm greift deinen Läufer an. Zieh ihn weg, oder beschütz ihn.', wrong: { a1a7: 'Der Bauer war umsonst. Aber jetzt schlägt der schwarze Turm deinen Läufer. Du bekommst 1 und verlierst 3.', d3c4: 'Dort schlägt der Springer deinen Läufer.', d3b5: 'Dort schlägt ein Bauer deinen Läufer.', d3f5: 'Dort schlägt ein Bauer deinen Läufer.', d3g6: 'Der Bauer war gedeckt. Ein anderer Bauer schlägt jetzt deinen Läufer.', default: TAKEN }, done: 'Du hast die Gefahr gesehen. Frag dich das vor jedem Zug.' },
    ],
  },
  {
    id: 'anfang', title: 'Gut anfangen', learned: 'Zentrum besetzen, Figuren entwickeln, König in Sicherheit bringen.',
    steps: [
      { kind: 'show', fen: START, hint: ['d4', 'e4', 'd5', 'e5'], text: 'Für den Anfang reichen drei einfache Regeln. Die erste: Kämpf um die Mitte. Von dort aus erreichen deine Figuren das ganze Brett.' },
      { kind: 'move', fen: START, goal: { moves: ['e2e4', 'd2d4'] }, solution: 'e2e4', text: 'Stell mit deinem ersten Zug einen Bauern in die Mitte.', tip: 'Zieh den Bauern vor dem König oder den vor der Dame zwei Felder vor.', refute: { default: ['d4', 'e4', 'd5', 'e5'] }, wrong: 'Damit steht noch kein Bauer in der Mitte. Gemeint sind die vier Felder, die eben geleuchtet haben.', done: 'Ein starker Anfang. Der Bauer macht ausserdem den Weg für Läufer und Dame frei.' },
      { kind: 'show', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', demo: ['g1f3', 'b8c6', 'f1c4', 'f8c5'], text: 'Die zweite Regel: Entwickle deine Figuren. Bring zuerst Springer und Läufer ins Spiel, dorthin, wo sie auf die Mitte zielen. Zieh nicht zweimal mit derselben Figur.' },
      { kind: 'move', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', goal: { moves: ['g1f3'] }, solution: 'g1f3', text: 'Entwickle einen Springer, und greif dabei den schwarzen Bauern an.', tip: 'Der rechte Springer gehört nach f3.', wrong: { b1c3: 'Auch ein guter Zug. Er greift den Bauern aber nicht an. Versuch es mit dem anderen Springer.', g1h3: 'Am Rand hat der Springer wenig zu tun. Er soll zur Mitte.', g1e2: 'Hier steht er dem Läufer im Weg. Es gibt ein besseres Feld.', d1h5: 'Die Dame greift zwar an, aber so früh wird sie leicht gejagt. Nimm einen Springer.', default: 'Nimm einen Springer, und such das Feld, von dem er auf e5 zielt.' }, done: 'Entwickelt und gleich etwas angegriffen. So gewinnst du Zeit.' },
      { kind: 'move', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', goal: { castle: 'k' }, solution: 'e1g1', text: 'Die dritte Regel: Bring deinen König früh in Sicherheit. Wie macht man das in einem Zug?', tip: 'Mit der kurzen Rochade: König von e1 nach g1.', wrong: 'Noch nicht. Such den Zug, der den König in Sicherheit bringt.', done: 'Mitte besetzt, Figuren entwickelt, König sicher. Mehr braucht es am Anfang nicht.' },
      { kind: 'show', fen: START, explain: true, demo: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'], text: 'Vorsicht, Falle! Am Anfang ist f7 der schwächste Punkt, denn nur der König deckt ihn. Dame und Läufer zielen gemeinsam darauf, und schon ist es matt. Das ist das Schäfermatt.' },
      { kind: 'move', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', goal: { moves: ['g7g6', 'd8e7', 'd8f6'] }, solution: 'g7g6', arrows: [['h5', 'f7', 'threat'], ['c4', 'f7', 'threat']], refute: { g8f6: [['h5', 'f7']], d7d5: [['e4', 'd5']], g8h6: [], default: [['h5', 'f7']] }, text: 'Jetzt spielst du Schwarz. Weiss droht das Schäfermatt auf f7. Verhindere es.', tip: 'Vertreib die Dame mit einem Bauern, oder deck f7 mit deiner Dame.', wrong: { g8f6: 'Das greift die Dame an, aber sie schlägt auf f7 und setzt matt.', g8h6: 'Das deckt f7 zwar, aber es geht besser, ohne den Springer an den Rand zu stellen.', d7d5: 'Das hält das Matt auf, kostet aber einen Bauern. Es geht besser.', default: 'Danach schlägt die Dame auf f7. Schau, wie du das Feld deckst oder die Dame vertreibst.' }, done: 'Abgewehrt. Das Matt auf f7 geht jetzt nicht mehr.' },
    ],
  },
  {
    id: 'remis', title: 'Remis', learned: 'Stehst du auf Gewinn, vermeide ein Remis. Stehst du schlecht, such eins.',
    steps: [
      { kind: 'show', fen: '8/8/3k4/8/8/3K4/8/8 w - - 0 1', text: 'Nicht jede Partie hat einen Sieger. Endet sie unentschieden, sagt man Remis. Patt kennst du schon, es gibt aber noch andere Wege dahin.' },
      { kind: 'show', fen: '8/8/3k4/8/8/3KN3/8/8 w - - 0 1', text: 'Reichen die Figuren nicht mehr zum Mattsetzen, ist sofort Schluss. Ein einzelner Springer schafft es nicht, ein einzelner Läufer auch nicht.' },
      { kind: 'choice', fen: '8/8/3k4/8/8/3K4/4P3/8 w - - 0 1', options: ['Ja', 'Nein'], answer: 1, fact: { material: false }, text: 'Weiss hat nur noch einen Bauern. Ist die Partie schon remis?', why: ['Überleg, was aus dem Bauern noch werden kann.', ''], done: 'Der Bauer kann zur Dame werden, also geht es weiter.' },
      { kind: 'show', fen: START, demo: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'], text: 'Kommt dreimal dieselbe Stellung aufs Brett, ist die Partie auch remis. Hier ziehen beide nur hin und her.' },
      { kind: 'move', fen: '6k1/6p1/4p3/7Q/8/8/rq6/7K w - - 0 1', goal: { moves: ['h5e8'] }, solution: 'h5e8', arrows: [['b2', 'g2', 'threat']], proof: [['*', 'g8', 'threat']], then: ['g8h7', 'e8h5', 'h7g8', 'h5e8'], text: 'Schwarz droht matt und hat viel mehr Figuren. Rette dich mit einem Schach, das nie aufhört. Das nennt man Dauerschach.', tip: 'Gib mit der Dame auf e8 Schach. Der König hat dann nur ein Feld.', wrong: 'Damit verlierst du. Gib Schach, und zwar so, dass der König deine Dame nicht schlagen kann.', done: 'Der König kann nur hin und her, und du gibst immer wieder Schach. Aus einer verlorenen Partie wird ein Remis.' },
      { kind: 'move', fen: '7k/6pp/1p6/p7/8/6q1/Q7/7K w - - 0 1', goal: { moves: ['a2g8'] }, solution: 'a2g8', explain: 'immer', then: ['h8g8'], text: 'Auch ein Patt kann dich retten. Dein König hat kein Feld mehr, nur deine Dame kann noch ziehen. Werde sie los.', tip: 'Stell die Dame direkt neben den schwarzen König. Er muss sie schlagen.', wrong: 'Damit gewinnt Schwarz in Ruhe. Such ein Schach, bei dem der König deine Dame schlagen muss.', done: 'Er muss schlagen, und du hast keinen Zug mehr. Das ist Patt, also remis.' },
      { kind: 'show', fen: '8/8/3k4/8/8/3K4/8/7R w - - 0 1', text: 'Es gibt noch eine letzte Regel. Wird 50 Züge lang nichts geschlagen und kein Bauer gezogen, ist die Partie remis. Darum lernst du gleich, wie man mit Dame oder Turm mattsetzt.' },
    ],
  },
  {
    id: 'damenmatt', title: 'Matt mit der Dame', piece: 'q', learned: 'Dame und König setzen gemeinsam matt. Achte dabei auf Patt.',
    steps: [
      { kind: 'show', fen: '4k3/4Q3/4K3/8/8/8/8/8 b - - 0 1', explain: true, text: 'Mit Dame und König kannst du einen einzelnen König immer mattsetzen. Allein schafft es die Dame nicht: Dein König muss sie beschützen, so wie hier.' },
      { kind: 'show', fen: '8/8/8/3k4/8/4Q3/8/K7 b - - 0 1', demo: ['d5d6', 'e3e4', 'd6d7', 'e4e5', 'd7d8', 'e5g7'], text: 'Zuerst treibst du den König an den Rand. Die Dame folgt ihm mit etwas Abstand und nimmt ihm Feld um Feld. Steht er am Rand, sperrt sie ihn dort ein.' },
      { kind: 'move', fen: '3k4/6Q1/3K4/8/8/8/8/8 w - - 0 1', explain: true, goal: { mate: true }, solution: 'g7d7', text: 'Der König sitzt am Rand fest, und dein König ist da. Setz matt.', tip: 'Stell die Dame direkt vor den König, oder greif auf der achten Reihe an.', wrong: 'Das ist noch kein Matt. Dein König steht schon richtig, es fehlt nur die Dame.', done: 'Schachmatt! Genau auf dieses Bild arbeitest du immer hin.' },
      { kind: 'play', fen: '4k3/6Q1/8/8/4K3/8/8/8 w - - 0 1', explain: true, limit: 12, text: 'Jetzt am Stück: Der König ist schon eingesperrt. Lass die Dame stehen, hol deinen König heran, und setz dann matt.', done: 'Erst einsperren, dann den König holen, dann matt. So geht es immer.' },
      { kind: 'play', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', explain: true, limit: 30, text: 'Und nun von Anfang an. Treib den König an den Rand, hol deinen König, und setz matt. Pass auf: Lass ihm immer ein Feld, sonst ist es Patt.', done: 'Hast du in einer Partie eine Dame mehr, bringst du sie jetzt zu Ende.' },
    ],
  },
  {
    id: 'turmmatt', title: 'Matt mit dem Turm', piece: 'r', learned: 'Türme sperren den König Reihe um Reihe ein.',
    steps: [
      { kind: 'show', fen: '8/8/8/4k3/R7/8/8/1R5K w - - 0 1', explain: true, demo: ['b1b5', 'e5e6', 'a4a6', 'e6e7', 'b5b7', 'e7e8', 'a6a8'], text: 'Am einfachsten geht es mit zwei Türmen. Einer sperrt eine Reihe ab, der andere gibt auf der nächsten Schach. So steigen sie wie auf einer Leiter nach oben, bis zum Matt.' },
      { kind: 'play', fen: '8/8/8/4k3/8/8/R7/1R5K w - - 0 1', explain: true, limit: 20, text: 'Probier die Leiter selbst. Kommt der König einem Turm zu nahe, geh mit dem Turm auf die andere Seite des Bretts.', done: 'Dafür brauchst du nicht einmal deinen König.' },
      { kind: 'show', fen: '8/8/4k3/R7/4K3/8/8/8 w - - 0 1', demo: ['a5a6', 'e6f7', 'e4e5', 'f7e7', 'a6a7', 'e7d8'], text: 'Mit nur einem Turm muss dein König helfen. Stehen sich die Könige genau gegenüber, gib mit dem Turm Schach. Dann muss der andere König eine Reihe zurück.' },
      { kind: 'move', fen: '8/8/8/3k4/R7/3K4/8/8 w - - 0 1', goal: { moves: ['a4a5'] }, solution: 'a4a5', refute: { a4d4: [['d5', 'e5', 'rank1']] }, text: 'Die Könige stehen sich gegenüber. Dräng den schwarzen König eine Reihe zurück.', tip: 'Gib mit dem Turm Schach auf der fünften Reihe.', wrong: { a4d4: 'Auch das ist Schach, aber der König muss dabei nicht zurück.', default: 'Nutz den Moment: Ein Schach auf seiner Reihe drängt ihn zurück.' }, done: 'Dein König nimmt ihm die Felder vorn, der Turm die ganze Reihe.' },
      { kind: 'move', fen: '4k3/8/4K3/8/8/8/8/7R w - - 0 1', explain: true, goal: { mate: true }, solution: 'h1h8', text: 'So sieht das Ende aus. Setz matt.', tip: 'Die Könige stehen sich gegenüber. Gib Schach auf der achten Reihe.', wrong: 'Noch kein Matt. Wo gibt der Turm Schach, ohne dass der König wegkommt?', done: 'Schachmatt! Der König am Rand, deiner gegenüber, der Turm auf der Reihe.' },
      { kind: 'play', fen: '4k3/7R/8/8/4K3/8/8/8 w - - 0 1', explain: true, limit: 16, text: 'Der Turm hat den König schon am Rand eingesperrt. Hol deinen König, und warte auf den Moment, in dem sie sich gegenüberstehen.', done: 'Manchmal braucht es einen Wartezug mit dem Turm. Das hast du gut gelöst.' },
      { kind: 'play', fen: '8/8/8/3k4/8/8/8/R3K3 w - - 0 1', explain: true, limit: 50, text: 'Die Meisterprüfung: Matt mit einem Turm, vom Anfang an. Das ist schwer. Nimm dir Zeit, und hol dir einen Tipp, wenn du nicht weiterweisst.', done: 'Damit kennst du die wichtigsten Regeln und Matts. Jetzt noch ein paar Tricks!' },
    ],
  },
  {
    id: 'gabel', title: 'Die Gabel', piece: 'n', learned: 'Eine Gabel greift zwei Figuren auf einmal an. Der Gegner kann nur eine retten.',
    steps: [
      { kind: 'show', fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', arrows: [['c7', 'e8', 'threat'], ['c7', 'a8', 'threat']], text: 'Greift eine Figur zwei gegnerische Figuren auf einmal an, nennt man das eine Gabel. Der Gegner kann nur eine davon retten. Hier gibt der Springer Schach und greift zugleich den Turm an.' },
      { kind: 'move', fen: 'r3k3/pp3ppp/8/1N6/8/8/PP3PPP/4K3 w - - 0 1', goal: { moves: ['b5c7'] }, solution: 'b5c7', proof: [['*', 'e8'], ['*', 'a8']], then: ['e8d7', 'c7a8'], text: 'Jetzt du: Such einen Springerzug, der König und Turm zugleich angreift.', tip: 'Gib mit dem Springer Schach.', wrong: { b5d6: 'Auch Schach, aber danach gewinnst du höchstens einen Bauern. Such ein Feld, von dem aus der Springer auch den Turm angreift.', default: 'Der Springer soll König und Turm zugleich angreifen. Such das Feld dafür.' }, done: 'Schach und Angriff auf den Turm. Der König muss weg, dann fällt der Turm.' },
      { kind: 'move', fen: '6k1/pp3ppp/2p5/2b1n3/8/2N1P3/PP1PBPPP/6K1 w - - 0 1', goal: { moves: ['d2d4'] }, solution: 'd2d4', proof: [['*', 'c5'], ['*', 'e5']], then: ['c5b4', 'd4e5'], text: 'Auch ein Bauer kann gabeln. Zieh einen Bauern so, dass er Läufer und Springer zugleich angreift.', tip: 'Ein Bauer greift die beiden Felder schräg vor sich an.', wrong: 'Damit greifst du nicht beide an. Such den Bauernzug, nach dem Läufer und Springer schräg vor dem Bauern stehen.', done: 'Beide Figuren sind angegriffen. Eine davon verliert Schwarz.' },
      { kind: 'move', fen: 'r5k1/6pp/8/8/8/8/6PP/3Q2K1 w - - 0 1', goal: { moves: ['d1d5'] }, solution: 'd1d5', proof: [['*', 'g8'], ['*', 'a8']], then: ['g8f8', 'd5a8'], text: 'Die Dame ist die beste Gabelfigur, denn sie greift in alle Richtungen an. Gib Schach, und greif dabei den Turm an.', tip: 'Such ein Feld, das schräg zum König und schräg zum Turm liegt.', refute: { d1d8: [['a8', 'd8']] }, wrong: { d1b3: 'Schach, aber den Turm greifst du von dort nicht an.', d1d8: 'Das ist Schach, aber der Turm schlägt deine Dame.', default: 'Die Dame soll Schach geben und zugleich den Turm angreifen.' }, done: 'Der König muss ausweichen, und die Dame schlägt den Turm.' },
    ],
  },
  {
    id: 'fesselung', title: 'Die Fesselung', piece: 'b', learned: 'Eine gefesselte Figur kann nicht fliehen. Greif sie an, am besten mit etwas Kleinem.',
    steps: [
      { kind: 'show', fen: '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1', arrows: [['b5', 'e8', 'threat']], text: 'Der Läufer zielt auf den König, doch der Springer steht dazwischen. Zöge der Springer weg, stünde sein König im Schach. Das ist verboten. Man sagt: Der Springer ist gefesselt.' },
      { kind: 'choice', fen: '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1', options: ['Ja', 'Nein'], answer: 1, proof: [['b5', 'e8', 'threat']], fact: { legal: 'c6d4', is: false }, text: 'Darf der Springer jetzt nach d4 ziehen?', why: ['Dann stünde sein König im Schach. Einen solchen Zug gibt es nicht.', ''], done: 'Solange der König hinter ihm steht, darf der Springer nicht weg.' },
      { kind: 'move', fen: '4k3/ppp2ppp/8/4q3/8/2N5/PPP2KPP/3R4 w - - 0 1', goal: { moves: ['d1e1'] }, solution: 'd1e1', proof: [['*', 'e8']], then: ['e5e1', 'f2e1'], text: 'Fessle die schwarze Dame an ihren König. Dann kann sie nicht mehr weg.', tip: 'Dame und König stehen auf derselben Linie. Stell deinen Turm auch dorthin.', wrong: 'Damit ist die Dame nicht gefesselt. Der Turm muss auf die Linie, auf der Dame und König stehen.', done: 'Die Dame konnte nicht weg. Sie schlägt den Turm, aber dafür bekommst du die Dame: 9 gegen 5.' },
      { kind: 'move', fen: '4k2r/pp3ppp/2n5/1B6/3P4/8/PP3PPP/R3K3 w - - 0 1', goal: { moves: ['d4d5', 'a1c1'] }, solution: 'd4d5', arrows: [['b5', 'e8', 'threat']], proof: [['*', 'c6'], ['b5', 'c6']], text: 'Der Springer ist gefesselt und kann nicht fliehen. Greif ihn ein zweites Mal an.', tip: 'Am besten greifst du mit dem Bauern an, denn er ist am wenigsten wert.', wrong: { b5c6: 'Läufer gegen Springer ist nur ein Tausch. Greif den Springer lieber noch einmal an.', b5a4: 'Der Läufer greift den Springer schon an. Nimm eine zweite Figur dazu.', default: 'Damit greifst du den Springer nicht an. Such einen Zug, der ihn ein zweites Mal angreift.' }, done: 'Der Springer kann nicht fliehen. Im nächsten Zug schlägst du ihn.' },
    ],
  },
  {
    id: 'spiess', title: 'Der Spiess', piece: 'r', learned: 'Beim Spiess steht die wertvollere Figur vorne. Weicht sie aus, fällt die dahinter.',
    steps: [
      { kind: 'show', fen: '8/8/8/8/R1k3q1/8/6PP/7K b - - 0 1', arrows: [['a4', 'c4', 'threat'], ['c4', 'g4', 'threat']], text: 'Beim Spiess ist es umgekehrt als bei der Fesselung: Vorne steht die wertvollere Figur. Hier gibt der Turm dem König Schach. Der König muss weg, und dann schlägt der Turm die Dame dahinter.' },
      { kind: 'move', fen: '8/8/8/8/2k3q1/8/6PP/R6K w - - 0 1', goal: { moves: ['a1a4'] }, solution: 'a1a4', proof: [['*', 'c4'], ['c4', 'g4']], then: ['c4d5', 'a4g4'], text: 'Gib mit dem Turm Schach, und zwar so, dass hinter dem König die Dame steht.', tip: 'König und Dame stehen auf derselben Reihe.', wrong: { a1c1: 'Schach, aber hinter dem König steht nichts. Such das Schach auf der Reihe von König und Dame.', default: 'Hinter dem König soll die Dame stehen. Such das Schach auf ihrer gemeinsamen Reihe.' }, done: 'Der König musste weg, und der Turm schlägt die Dame.' },
      { kind: 'move', fen: '6r1/8/8/3k4/8/8/P5PP/3B3K w - - 0 1', goal: { moves: ['d1b3'] }, solution: 'd1b3', proof: [['*', 'd5'], ['d5', 'g8']], then: ['d5e5', 'b3g8'], text: 'Auch der Läufer kann aufspiessen. Gib Schach, sodass hinter dem König der Turm steht.', tip: 'König und Turm stehen schräg hintereinander.', wrong: { d1f3: 'Schach, aber hinter dem König steht von dort aus nichts.', default: 'Such das Schach auf der Schräge, auf der König und Turm stehen.' }, done: 'Der König weicht aus, und der Läufer holt sich den Turm.' },
      { kind: 'choice', fen: '8/8/8/8/R1k3q1/8/6PP/7K b - - 0 1', options: ['Eine Fesselung', 'Ein Spiess'], answer: 1, proof: [['a4', 'c4', 'threat'], ['c4', 'g4', 'threat']], fact: { check: true }, text: 'Schau, was vorne steht und was dahinter. Ist das eine Fesselung oder ein Spiess?', why: ['Bei der Fesselung steht die wertvollere Figur hinten. Hier steht der König vorne.', ''], done: 'Ein Spiess: Vorne steht der König, und er muss weg.' },
    ],
  },
  {
    id: 'mattbilder', title: 'Mattbilder', piece: 'q', learned: 'Manche Matts kommen immer wieder. Wer sie kennt, sieht sie auch in der Partie.',
    steps: [
      { kind: 'show', fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', explain: true, demo: ['e1e8'], text: 'Manche Matts sieht man immer wieder. Das erste: Der König steht hinter seinen eigenen Bauern. Ein Turm auf der letzten Reihe setzt ihn matt, denn er kommt nicht heraus. Man nennt das Grundreihenmatt.' },
      { kind: 'move', fen: '6k1/5ppp/8/8/8/8/1q3PPP/3R2K1 w - - 0 1', explain: true, goal: { mate: true }, solution: 'd1d8', text: 'Setz den König auf der Grundreihe matt.', tip: 'Der Turm muss auf die letzte Reihe.', wrong: 'Noch kein Matt. Der Turm muss auf die Reihe des Königs.', done: 'Grundreihenmatt! Die eigenen Bauern versperren dem König den Weg.' },
      { kind: 'move', fen: '6k1/5p1p/5PpQ/8/8/8/5PPP/6K1 w - - 0 1', explain: true, goal: { mate: true }, solution: 'h6g7', text: 'Die Dame setzt matt, wenn eine andere Figur sie deckt. Hier hilft ein Bauer. Setz matt.', tip: 'Der Bauer auf f6 deckt ein Feld direkt neben dem König.', wrong: 'Noch kein Matt. Stell die Dame auf das Feld, das dein Bauer deckt.', done: 'Matt! Der König kann die Dame nicht schlagen, weil der Bauer sie deckt.' },
      { kind: 'move', fen: '5rk1/5pp1/8/7Q/8/3B4/5PPP/6K1 w - - 0 1', explain: true, goal: { mate: true }, solution: 'h5h7', text: 'Dame und Läufer arbeiten zusammen: Der Läufer deckt das Feld, auf das die Dame zieht. Setz matt.', tip: 'Schau, welches Feld neben dem König dein Läufer deckt.', wrong: 'Noch kein Matt. Die Dame braucht ein Feld neben dem König, das der Läufer deckt.', done: 'Matt! Der Läufer deckt die Dame, und der König hat kein Feld mehr.' },
      { kind: 'move', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', explain: true, goal: { mate: true }, solution: 'g5f7', text: 'Der schwarze König ist von seinen eigenen Figuren eingesperrt. Setz ihn mit dem Springer matt.', tip: 'Der Springer springt über andere Figuren hinweg.', wrong: 'Noch kein Matt. Such ein Feld, von dem aus der Springer den König angreift.', done: 'Man nennt das ersticktes Matt: Der König hat wegen seiner eigenen Figuren keinen Platz.' },
    ],
  },
];

// Auf Englisch: nur die Textfelder übersetzen (Wörterbuch en/lessons.js); FEN, Felder, Züge und Kennungen bleiben.
// notation bekommt die englischen Buchstaben und O statt 0
const TEXTS = new Set(['title', 'learned', 'text', 'done', 'tip', 'wrong', 'say', 'why', 'options', 'names']);
const letters = (notation) => notation.replace(/[SLTD0]/g, (sign) => 'NBRQO'['SLTD0'.indexOf(sign)]).replace(' und ', ' and ');
const inEnglish = (value) => (Array.isArray(value) ? value.map(inEnglish) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, key === 'notation' ? letters(one) : TEXTS.has(key) ? T(one) : inEnglish(one)])) : value);
export const LESSONS = isEnglish() ? inEnglish(GERMAN) : GERMAN;
