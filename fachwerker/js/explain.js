// Stufe „Erklärt“ des Lösungswegs von Fachwerker Web: „Warum?“-Boxen (shared/steps.js why()) zu jedem Schritt,
// kurz und kursnah (Skript Kapitel 5: Bestimmtheit, Lagerkräfte, Nullstab-Regeln, Knotenverfahren, Ritterschnitt).
// Deutsch und Englisch mit L(de, en). Die Werte kommen fertig formatiert aus solution.js (Namen als HTML, Zahlen als
// Text), darum braucht dieses Modul kein Modell. Matrix und Cramer erscheinen nur hier als Zusatz („So rechnet ein
// Programm“), nie im Hauptweg.
import { why } from '../shared/steps.js';
import { L } from './i18n.js';

const typical = (de, en) => `<i>${L('Typischer Fehler', 'Typical mistake')}:</i> ${L(de, en)}`;
const list = (items) => items.filter(Boolean).join(', ');

// ---------------------------------------------------------------- 1. Bestimmtheit

// x: { k, s, r, form ('course' | 'general'), verdict, free (Knotennamen), redundant (Stabnamen), missing, extra }
export function whyDeterminacy(x) {
  const paragraphs = [
    L(`Jeder Knoten liefert zwei Gleichgewichtsbedingungen (ΣH = 0 und ΣV = 0), zusammen 2·k = ${2 * x.k} Gleichungen. Unbekannt sind die s = ${x.s} Stabkräfte und ${x.r === 1 ? 'die r = 1 Lagerkomponente' : `die r = ${x.r} Lagerkomponenten`}. Statisch bestimmt heisst: gleich viele Unbekannte wie Gleichungen, s + r = 2·k.`,
      `Every node gives two equilibrium conditions (ΣH = 0 and ΣV = 0), in total 2·k = ${2 * x.k} equations. Unknown are the s = ${x.s} bar forces and ${x.r === 1 ? 'the r = 1 support component' : `the r = ${x.r} support components`}. Statically determinate means: as many unknowns as equations, s + r = 2·k.`),
    x.form === 'course'
      ? L('Ein Festlager hält in zwei Richtungen (2 Komponenten), ein Loslager in einer (1 Komponente): r = 3. Daraus wird die bekannte Form s = 2·k − 3 für ein Fachwerk mit einem Fest- und einem Loslager.',
        'A pinned support holds in two directions (2 components), a roller support in one (1 component): r = 3. This gives the familiar form s = 2·k − 3 for a truss with one pinned and one roller support.')
      : L(`Hier ist r = ${x.r} (Festlager 2, Loslager 1 Komponente) – darum die allgemeine Form s + r = 2·k.`,
        `Here r = ${x.r} (pinned support 2, roller support 1 component) – hence the general form s + r = 2·k.`),
  ];
  if (x.verdict === 'mechanismUnloaded') {
    paragraphs.push(L(`Hier geht die Zählung nicht auf, das Fachwerk ist trotzdem im Gleichgewicht: Am Knoten ${x.free} liegen alle Stäbe und die Lagerrichtung auf einer Linie. Quer dazu hält ihn nichts – aber es wirkt auch keine Last in diese Richtung. Die Gleichung quer dazu heisst dann nur 0 = 0 (z. B. ist die waagrechte Lagerkraft 0, wenn an einem Lager nur ein senkrechter Stab hängt). Schon eine kleine Querlast würde das System bewegen.`,
      `Here the count does not work out, yet the truss is in equilibrium: at node ${x.free} all bars and the support direction lie on one line. Nothing holds it across that line – but no load acts in that direction either. The equation across it is just 0 = 0 (e.g. the horizontal support reaction is 0 when only a vertical bar is attached at a support). Even a small transverse load would move the system.`));
  } else if (x.verdict === 'supportsMechanism') {
    paragraphs.push(L('Die Zählregel ist nur eine notwendige Bedingung. Hier stimmt sie, und das Fachwerk ist in sich starr – aber die Lagerung hält es nicht. Die drei Lagerkomponenten müssen das Fachwerk gegen Verschieben in beide Richtungen und gegen Drehen halten. Gehen ihre Wirkungslinien durch einen Punkt (z. B. die des Loslagers durch das Festlager) oder sind alle parallel, kann es sich als Ganzes drehen oder verschieben. Abhilfe: ein Lager versetzen oder anders ausrichten.',
      'The counting rule is only a necessary condition. Here it holds and the truss itself is rigid – but the supports do not hold it. The three support components must hold the truss against shifting in both directions and against rotating. If their lines of action pass through one point (e.g. the roller’s through the pinned support) or are all parallel, it can rotate or shift as a whole. Remedy: move a support or turn it.'));
  } else if (x.verdict === 'mechanism') {
    paragraphs.push(L(`Die Zählregel ist nur eine notwendige Bedingung. Hier stimmt sie, trotzdem ist ein Teil beweglich (Knoten ${x.free}) – typisch ist ein Viereck ohne Diagonale, das sich zu einem Parallelogramm verschieben lässt. Abhilfe: eine Diagonale einsetzen bzw. einen Stab dorthin verschieben.`,
      `The counting rule is only a necessary condition. Here it holds, yet part of the truss can move (nodes ${x.free}) – typically a quadrilateral without a diagonal, which can shift into a parallelogram. Remedy: add a diagonal or move a bar there.`));
  } else if (x.verdict === 'under' || x.verdict === 'supports') {
    paragraphs.push(L(`Hier fehlen Bindungen: Mit weniger Stäben oder Lagerkomponenten als Gleichungen ist das Fachwerk labil – es kann sich bewegen${x.free ? ` (bewegliche Knoten ${x.free})` : ''}.`,
      `Here constraints are missing: with fewer bars or support components than equations, the truss is unstable – it can move${x.free ? ` (movable nodes ${x.free})` : ''}.`));
  } else if (x.verdict === 'over') {
    paragraphs.push(L(`Hier gibt es mehr Unbekannte als Gleichungen: Das Fachwerk ist statisch unbestimmt${x.redundant ? `, überzählig ist ${x.redundantOne ? `der Stab ${x.redundant}` : `ein Stab aus ${x.redundant}`}` : ''}. Solche Systeme rechnet man zusätzlich mit den Verformungen (z. B. Kraftgrössenverfahren); mit dem Gleichgewicht allein geht es nicht.`,
      `Here there are more unknowns than equations: the truss is statically indeterminate${x.redundant ? (x.redundantOne ? `, bar ${x.redundant} is redundant` : `, one of ${x.redundant} is redundant`) : ''}. Such systems are calculated with the deformations as well (e.g. the force method); equilibrium alone is not enough.`));
  } else {
    paragraphs.push(L('Die Zählregel ist nur eine notwendige Bedingung: Ein Feld ohne Diagonale (ein Viereck aus vier Stäben) macht ein Fachwerk trotz richtiger Zahl beweglich. Die App prüft das zusätzlich – hier ist kein Knoten beweglich.',
      'The counting rule is only a necessary condition: a panel without a diagonal (a quadrilateral of four bars) makes a truss movable despite the right count. The app checks this as well – here no node can move.'));
  }
  return why(x.form === 'course' ? L('Warum s = 2·k − 3?', 'Why s = 2·k − 3?') : L('Warum s + r = 2·k?', 'Why s + r = 2·k?'), paragraphs);
}

// ---------------------------------------------------------------- 2. Lagerkräfte

// x: { pivot, other, unknown (HTML), lever, zero (Namen ohne Hebelarm), loose (true: DP am Loslager) }
export function whyMoment(x) {
  return why(L(`Warum um ${x.pivot}?`, `Why about ${x.pivot}?`), [
    L(`Um den Drehpunkt ${x.pivot} drehen die Lagerkräfte in ${x.pivot} nicht – ihr Hebelarm ist 0. So bleibt in ΣM = 0 nur <b>${x.unknown}</b> als Unbekannte.`,
      `The support reactions at ${x.pivot} do not turn about the pivot ${x.pivot} – their lever arm is 0. So only <b>${x.unknown}</b> remains unknown in ΣM = 0.`),
    L(`Hebelarm = senkrechter Abstand der Wirkungslinie vom Drehpunkt: bei senkrechten Kräften der waagrechte Abstand, bei waagrechten Kräften der Höhenunterschied. ${x.unknown} hat den Hebelarm ${x.lever} m.${x.zero ? ` Keinen Hebelarm haben ${x.zero} (Wirkungslinie durch ${x.pivot}).` : ''}`,
      `Lever arm = perpendicular distance of the line of action from the pivot: the horizontal distance for vertical forces, the difference in height for horizontal forces. ${x.unknown} has the lever arm ${x.lever} m.${x.zero ? ` No lever arm: ${x.zero} (line of action through ${x.pivot}).` : ''}`),
    L('Vorzeichen: <span class="rot" data-rot="cw">↻</span> im Uhrzeigersinn positiv, <span class="rot" data-rot="ccw">↺</span> gegen den Uhrzeigersinn negativ. Man kann auch den Drehsinn des ersten Glieds als positiv festlegen – das Ergebnis ist dasselbe. <span class="no-print"><b>Fahre mit der Maus über ein Glied</b> (auf dem Handy: antippen): Die Skizze zeigt Kraft, Wirkungslinie, Hebelarm und Drehpunkt.</span>',
      'Signs: <span class="rot" data-rot="cw">↻</span> clockwise positive, <span class="rot" data-rot="ccw">↺</span> anticlockwise negative. You may also take the turning sense of the first term as positive – the result is the same. <span class="no-print"><b>Move the mouse over a term</b> (on a phone: tap it): the sketch shows the force, its line of action, the lever arm and the pivot.</span>'),
    x.loose
      ? L(`Der Drehpunkt darf auch am Loslager liegen (hier ${x.pivot}). Dann liefert ΣM die Festlagerkraft ${x.unknown}.`,
        `The pivot may also be at the roller support (here ${x.pivot}). Then ΣM gives the pinned support reaction ${x.unknown}.`)
      : '',
    typical('Hebelarm vom falschen Punkt aus gemessen oder schräg statt senkrecht zur Kraft.', 'lever arm measured from the wrong point, or along the slope instead of perpendicular to the force.'),
  ]);
}

// x: { unknown (HTML), support, loose (Name des Loslagers), axis ('H' | 'V'), hasLoads }
export function whyAxis(x) {
  if (x.axis === 'H') {
    return why(L('Warum ΣH?', 'Why ΣH?'), [
      L(`ΣH = 0 enthält alle waagrechten Kräfte, nach rechts positiv. ${x.loose ? `Das Loslager ${x.loose} rollt waagrecht weg und hält nur senkrecht – waagrecht hält nur das Festlager ${x.support}.` : ''} So steht in ΣH = 0 nur <b>${x.unknown}</b> als Unbekannte.`,
        `ΣH = 0 contains all horizontal forces, positive to the right. ${x.loose ? `The roller support ${x.loose} rolls away horizontally and only holds vertically – only the pinned support ${x.support} holds horizontally.` : ''} So only <b>${x.unknown}</b> is unknown in ΣH = 0.`),
      x.hasLoads
        ? L('Die Unbekannte wird nach rechts angesetzt; ein negatives Ergebnis zeigt nach links.', 'The unknown is assumed to act to the right; a negative result points to the left.')
        : L(`Ohne waagrechte Lasten ist ${x.unknown} = 0.`, `Without horizontal loads, ${x.unknown} = 0.`),
    ]);
  }
  return why(L('Warum jetzt ΣV?', 'Why ΣV now?'), [
    L(`ΣV = 0 enthält alle senkrechten Kräfte, nach oben positiv – Lasten nach unten zählen also negativ. Die schon bekannten Lagerkräfte setzt man mit ihrem Wert ein; offen bleibt nur <b>${x.unknown}</b>.`,
      `ΣV = 0 contains all vertical forces, positive upwards – loads acting downwards count negative. The support reactions already known are inserted with their value; only <b>${x.unknown}</b> remains open.`),
    L('Kommt eine Lagerkraft negativ heraus, zeigt sie nach unten: Das Lager hält das Fachwerk nach unten fest (z. B. bei einem Kragarm).',
      'If a support reaction comes out negative, it points downwards: the support holds the truss down (e.g. with a cantilever).'),
  ]);
}

// x: { point }
export function whyCheck(x) {
  return why(L('Wozu die Kontrolle?', 'Why the check?'), [
    L(`Zur Kontrolle bildet man ΣM um den <b>anderen</b> Punkt ${x.point} – mit allen Lasten und den gefundenen Lagerkräften. Diese Gleichung wurde zum Rechnen nicht gebraucht, sie prüft also wirklich. Kommt nicht 0 heraus, steckt ein Fehler in einem Vorzeichen oder Hebelarm.`,
      `As a check, take ΣM about the <b>other</b> point ${x.point} – with all loads and the support reactions found. This equation was not used for the calculation, so it is a real check. If it does not give 0, a sign or a lever arm is wrong.`),
    L('Mit gerundeten Zahlen bleibt oft ein kleiner Rest – dann steht „≈ 0“.', 'With rounded numbers a small remainder often stays – then it reads “≈ 0”.'),
  ]);
}

// x: { first (Schrittnummern der Lagerknoten als Text) }
export function whyFixedDirect(x) {
  return why(L('Warum hier noch keine Lagerkräfte?', 'Why no support reactions yet?'), [
    L('Zwei Festlager haben zusammen 4 Lagerkomponenten. Am ganzen Fachwerk gibt es aber nur 3 Gleichgewichtsbedingungen (ΣH, ΣV, ΣM) – die Lagerkräfte lassen sich so nicht bestimmen.',
      'Two pinned supports have 4 support components together. For the whole truss there are only 3 equilibrium conditions (ΣH, ΣV, ΣM) – the support reactions cannot be found this way.'),
    L(`Darum beginnt man an einem Knoten mit Last und höchstens 2 unbekannten Stäben. Sind alle Stabkräfte bekannt, folgen die Lagerkräfte aus ΣH = 0 und ΣV = 0 an den Lagerknoten${x.first ? ` (${x.first})` : ''}.`,
      `So you start at a node with a load and at most 2 unknown bars. Once all bar forces are known, the support reactions follow from ΣH = 0 and ΣV = 0 at the support nodes${x.first ? ` (${x.first})` : ''}.`),
  ]);
}

export function whyGlobal() {
  return why(L('Warum aus dem Gesamtsystem?', 'Why from the whole system?'), [
    L('Bei dieser Lagerung (mehr als zwei Lager oder nicht Fest + Los) reichen ΣH, ΣV und ΣM am Ganzen nicht. Die Lagerkräfte stammen deshalb aus allen Knotengleichungen zusammen – so rechnet ein Statikprogramm.',
      'With these supports (more than two, or not pinned + roller) ΣH, ΣV and ΣM for the whole truss are not enough. The support reactions therefore come from all node equations together – the way a structural analysis program works.'),
  ]);
}

// ---------------------------------------------------------------- 3. Nullstäbe

export function whyZeroBars() {
  return why(L('Woran erkennt man Nullstäbe?', 'How do you spot zero-force bars?'), [
    L('<b>Regel 1:</b> Ein unbelasteter Knoten mit zwei Stäben, die nicht auf einer Geraden liegen: Beide Stäbe sind Nullstäbe – zwei Kräfte in verschiedenen Richtungen heben sich nie auf.',
      '<b>Rule 1:</b> an unloaded node with two bars that do not lie on one line: both bars are zero-force bars – two forces in different directions never cancel.'),
    L('<b>Regel 2:</b> Ein Knoten mit zwei Stäben und einer Last in Richtung des einen Stabs: Der andere Stab ist ein Nullstab.',
      '<b>Rule 2:</b> a node with two bars and a load along one of the bars: the other bar is a zero-force bar.'),
    L('<b>Regel 3:</b> Ein unbelasteter Knoten mit drei Stäben, von denen zwei auf einer Geraden liegen: Der dritte Stab ist ein Nullstab (quer zur Geraden hält ihm nichts das Gleichgewicht).',
      '<b>Rule 3:</b> an unloaded node with three bars, two of them on one line: the third bar is a zero-force bar (nothing balances it across that line).'),
    L('Nullstäbe vorab markieren (in der Skizze „//“) spart Unbekannte. Überflüssig sind sie nicht: Sie halten das Fachwerk stabil und tragen bei anderen Lastfällen.',
      'Marking zero-force bars first (“//” in the sketch) saves unknowns. They are not useless: they keep the truss stable and carry load in other load cases.'),
  ]);
}

// ---------------------------------------------------------------- 4. Knotenverfahren

// x: { node, kind ('two' | 'one' | 'fixed'), unknowns (HTML-Liste), first (Achse der ersten Gleichung 'H'|'V'),
//      method ('direct' | 'express'), firstBar (HTML), angles (true: schräge Stäbe), program (HTML-Zusatz oder '') }
export function whyNode(x) {
  if (x.kind === 'fixed') {
    return why(L('Warum jetzt die Lagerkräfte?', 'Why the support reactions now?'), [
      L(`Am Lagerknoten ${x.node} sind alle Stabkräfte bekannt. Die Lagerkraft hält dem Rest das Gleichgewicht: aus ΣH = 0 die waagrechte, aus ΣV = 0 die senkrechte Komponente.`,
        `All bar forces at the support node ${x.node} are known. The support reaction balances the rest: the horizontal component from ΣH = 0, the vertical one from ΣV = 0.`),
      L('Die Lagerkraft wird nach rechts bzw. oben angesetzt; ein negatives Ergebnis zeigt nach links bzw. unten.', 'The support reaction is assumed to act to the right or upwards; a negative result points to the left or downwards.'),
    ]);
  }
  const paragraphs = [
    L(`Am Knoten ${x.node} ${x.kind === 'two' ? 'sind nur noch zwei Stabkräfte' : 'ist nur noch eine Stabkraft'} unbekannt (${x.unknowns}). Mit ΣH = 0 und ΣV = 0 hat man zwei Gleichungen – man geht immer zu einem Knoten mit höchstens 2 Unbekannten.`,
      `At node ${x.node} only ${x.kind === 'two' ? 'two bar forces are' : 'one bar force is'} unknown (${x.unknowns}). ΣH = 0 and ΣV = 0 give two equations – always go to a node with at most 2 unknowns.`),
    L('Unbekannte Stabkräfte setzt man als <b>Zug</b> an: Der Pfeil zeigt vom Knoten weg. Ein negatives Ergebnis heisst Druck. Bekannte Stabkräfte setzt man mit ihrem Vorzeichen ein – so stimmt die Richtung an jedem Knoten von selbst.',
      'Unknown bar forces are assumed as <b>tension</b>: the arrow points away from the node. A negative result means compression. Known bar forces are inserted with their sign – then the direction is right at every node automatically.'),
  ];
  if (x.angles) {
    paragraphs.push(L('Der Winkel α kommt aus dem Steigungsdreieck des Stabs: α = arctan(Δz/Δx). Waagrechter Anteil S·cos α, senkrechter Anteil S·sin α; das Vorzeichen folgt aus der Richtung vom Knoten zum Nachbarknoten (nach rechts bzw. oben positiv).',
      'The angle α comes from the slope triangle of the bar: α = arctan(Δz/Δx). Horizontal part S·cos α, vertical part S·sin α; the sign follows from the direction from the node to the neighbouring node (right and up positive).'));
  }
  if (x.kind === 'one') {
    paragraphs.push(L('Mit nur einer Unbekannten reicht eine Gleichung (die mit dem grösseren Anteil des Stabs). Die andere ist eine Kontrolle: Sie muss 0 = 0 ergeben.',
      'With only one unknown, one equation is enough (the one with the larger share of the bar). The other one is a check: it must give 0 = 0.'));
  } else if (x.method === 'cramer') {
    paragraphs.push(L('Cramer’sche Regel: ΣH und ΣV bilden ein lineares 2×2-System. Δ ist die Determinante der Beiwerte; für Δ₁ ersetzt man die erste Spalte durch die rechte Seite, für Δ₂ die zweite. Dann ist die erste Unbekannte Δ₁/Δ, die zweite Δ₂/Δ. Ist Δ = 0, liegen beide Stäbe auf einer Geraden – dann gibt es keine eindeutige Lösung.',
      'Cramer’s rule: ΣH and ΣV form a linear 2×2 system. Δ is the determinant of the coefficients; for Δ₁ the first column is replaced by the right-hand side, for Δ₂ the second. Then the first unknown is Δ₁/Δ, the second Δ₂/Δ. If Δ = 0, both bars lie on one line – then there is no unique solution.'));
    paragraphs.push(L(`<i>Von Hand oft schneller – Einsetzen:</i> Steht in einer Gleichung nur ${x.firstBar}, diese zuerst lösen und das Ergebnis in die andere einsetzen; sonst eine Gleichung nach einer Unbekannten auflösen und einsetzen. Beide Wege geben dasselbe Ergebnis.`,
      `<i>Often faster by hand – substitution:</i> if one equation contains only ${x.firstBar}, solve it first and insert the result in the other; otherwise solve one equation for one unknown and insert it. Both ways give the same result.`));
  } else if (x.method === 'express') {
    paragraphs.push(L(`Hier enthalten beide Gleichungen beide Unbekannten. Darum ΣH nach ${x.firstBar} auflösen, in ΣV einsetzen und zurückrechnen (Einsetzungsverfahren).`,
      `Here both equations contain both unknowns. So solve ΣH for ${x.firstBar}, insert it in ΣV and calculate back (substitution).`));
  } else {
    paragraphs.push(L(`Zuerst Σ${x.first}: Dort steht nur ${x.firstBar} als Unbekannte – direkt lösen, dann das Ergebnis in die andere Gleichung einsetzen.`,
      `First Σ${x.first}: only ${x.firstBar} is unknown there – solve it directly, then insert the result in the other equation.`));
  }
  if (x.program) paragraphs.push(x.program);
  paragraphs.push(typical('cos und sin vertauscht, oder eine bekannte Druckkraft ohne Minus eingesetzt.', 'cos and sin swapped, or a known compressive force inserted without its minus sign.'));
  return why(x.kind === 'one' ? L('Warum nur eine Gleichung?', 'Why only one equation?') : L('Warum so?', 'Why like this?'), paragraphs);
}

// Zusatz „So rechnet ein Programm“: 2×2-System mit Determinante (Cramer) – nur in der Stufe „Erklärt“.
// x: { rows: [[a, b, r], [c, d, s]] als Text, names: [S1, S2] (HTML), det, values: [v1, v2] }
export function programNote(x) {
  return L(`<i>Zusatz – so rechnet ein Programm:</i> Es schreibt beide Gleichungen als 2×2-Matrix (cos- bzw. sin-Werte der Stabrichtungen) und löst mit der Cramer’schen Regel: det = ${x.det}, ${x.names[0]} = ${x.values[0]}, ${x.names[1]} = ${x.values[1]}. Von Hand ist der Weg oben einfacher.`,
    `<i>Extra – how a program calculates:</i> it writes both equations as a 2×2 matrix (cos and sin values of the bar directions) and solves with Cramer’s rule: det = ${x.det}, ${x.names[0]} = ${x.values[0]}, ${x.names[1]} = ${x.values[1]}. By hand the way above is simpler.`);
}

// x: { open (Stabnamen), cut (Vorschlag als Text oder '') }
export function whyStuck(x) {
  return why(L('Warum geht es nicht weiter?', 'Why does it get stuck?'), [
    L('Ein einfaches Fachwerk entsteht, indem man an ein Dreieck immer wieder einen Knoten mit zwei Stäben anhängt. Dann gibt es stets einen Knoten mit höchstens 2 Unbekannten. Hier nicht: An jedem offenen Knoten sind 3 oder mehr Stabkräfte unbekannt.',
      'A simple truss is built by attaching a node with two bars to a triangle again and again. Then there is always a node with at most 2 unknowns. Not here: at every open node 3 or more bar forces are unknown.'),
    x.cut
      ? L(`Abhilfe: Ritterschnitt. Man schneidet genau 3 Stäbe und rechnet am abgeschnittenen Teil ΣM um den Schnittpunkt zweier Stäbe – so steht nur eine Unbekannte in der Gleichung. Vorschlag: ${x.cut}.`,
        `Remedy: method of sections. Cut exactly 3 bars and take ΣM about the intersection of two of them on the cut-off part – then only one unknown is in the equation. Suggestion: ${x.cut}.`)
      : L('Auch ein Ritterschnitt hilft hier nicht: Kein Schnitt durch 2 oder 3 Stäbe trennt das Fachwerk so, dass ein offener Stab dabei ist (komplexes Fachwerk). Für dieses Fachwerk braucht es das Gesamtsystem aller Knotengleichungen – mit ihm rechnet die App, daher stammen die Werte unten.',
        'A method-of-sections cut does not help here either: no cut through 2 or 3 bars splits the truss so that an open bar is among them (complex truss). This truss needs the whole system of all node equations – the app solves it, the values below come from it.'),
  ]);
}

export function whySummary() {
  return why(L('Wie liest man die Tabelle?', 'How do you read the table?'), [
    L('Zug positiv: Der Stab zieht am Knoten, in der Skizze zeigt der Pfeil vom Knoten weg. Druck negativ: Der Stab drückt auf den Knoten, der Pfeil zeigt zum Knoten hin. In der Spalte „Druck“ steht der Betrag ohne Minus. Ein Nullstab hat 0.',
      'Tension positive: the bar pulls on the node, in the sketch the arrow points away from the node. Compression negative: the bar pushes on the node, the arrow points towards it. The column “Compression” shows the magnitude without the minus. A zero-force bar has 0.'),
    L('Druckstäbe muss man zusätzlich auf Knicken nachweisen – lange, schlanke Druckstäbe sind kritisch.', 'Compression bars must also be checked for buckling – long, slender compression bars are critical.'),
  ]);
}

// ---------------------------------------------------------------- Ritterschnitt

// x: { bars (Namen), part ('links' …), reason, support (Lagerbuchstabe oder '') }
export function whyRitterCut(x) {
  return why(L('Warum genau drei Stäbe?', 'Why exactly three bars?'), [
    L(`Am abgeschnittenen Teil gelten drei Gleichgewichtsbedingungen (ΣH, ΣV, ΣM). Mehr als drei unbekannte Stabkräfte lassen sich damit nicht bestimmen – darum schneidet der Schnitt genau drei Stäbe (${x.bars}).`,
      `Three equilibrium conditions hold for the cut-off part (ΣH, ΣV, ΣM). More than three unknown bar forces cannot be found with them – that is why the section cuts exactly three bars (${x.bars}).`),
    x.support
      ? L(`Gerechnet wird am Teil mit Lager ${x.support}, dessen Lagerkräfte schon bekannt sind. Der andere Teil gibt dasselbe Ergebnis, braucht aber andere Kräfte.`,
        `The part with ${x.support.includes(',') ? 'supports' : 'support'} ${x.support} is used, whose support reactions are already known. The other part gives the same result but needs other forces.`)
      : L('Gerechnet wird am Teil, an dem weniger Kräfte angreifen; der andere Teil gibt dasselbe Ergebnis.', 'The part with fewer forces is used; the other part gives the same result.'),
    L('Die geschnittenen Stäbe werden als Zug angesetzt: Der Pfeil zeigt vom Teil weg. Ein negatives Ergebnis heisst Druck.', 'The cut bars are assumed in tension: the arrow points away from the part. A negative result means compression.'),
  ]);
}

// x: { bar (HTML), point (Text), others (HTML-Liste), lever, node (true: Knoten), zero (Namen ohne Hebelarm) }
export function whyRitterPoint(x) {
  return why(L(`Warum um ${x.point}?`, `Why about ${x.point}?`), [
    L(`Durch den Drehpunkt ${x.point} gehen die Wirkungslinien der beiden anderen geschnittenen Stäbe (${x.others}) – ihr Hebelarm ist 0. So steht in ΣM = 0 nur noch <b>${x.bar}</b> als Unbekannte.`,
      `The lines of action of the two other cut bars (${x.others}) pass through the pivot ${x.point} – their lever arm is 0. So only <b>${x.bar}</b> is unknown in ΣM = 0.`),
    x.node
      ? L(`Der Hebelarm von ${x.bar} ist der senkrechte Abstand seiner Wirkungslinie vom Drehpunkt: ${x.lever} m.${x.zero ? ` Ohne Hebelarm: ${x.zero}.` : ''}`,
        `The lever arm of ${x.bar} is the perpendicular distance of its line of action from the pivot: ${x.lever} m.${x.zero ? ` No lever arm: ${x.zero}.` : ''}`)
      : L(`Der Drehpunkt muss kein Knoten sein: Es ist der Schnittpunkt der verlängerten Wirkungslinien (Ritterpunkt). Der Hebelarm von ${x.bar} ist ${x.lever} m.`,
        `The pivot does not have to be a node: it is the intersection of the extended lines of action (Ritter point). The lever arm of ${x.bar} is ${x.lever} m.`),
    L('Vorzeichen: <span class="rot" data-rot="cw">↻</span> im Uhrzeigersinn positiv, <span class="rot" data-rot="ccw">↺</span> gegen den Uhrzeigersinn negativ.', 'Signs: <span class="rot" data-rot="cw">↻</span> clockwise positive, <span class="rot" data-rot="ccw">↺</span> anticlockwise negative.'),
  ]);
}

// x: { bar (HTML), others (HTML-Liste), axis ('V' | 'H' | 'P') }
export function whyRitterParallel(x) {
  const axisText = x.axis === 'V' ? L('senkrechten', 'vertical') : x.axis === 'H' ? L('waagrechten', 'horizontal') : L('dazu senkrechten', 'perpendicular');
  return why(L(`Warum Σ${x.axis === 'P' ? 'F⊥' : x.axis} statt ΣM?`, `Why Σ${x.axis === 'P' ? 'F⊥' : x.axis} instead of ΣM?`), [
    L(`Die beiden anderen Stäbe (${x.others}) sind parallel – sie schneiden sich nicht, es gibt keinen Drehpunkt. Sie haben aber keinen ${axisText} Anteil: In dieser Gleichung bleibt nur <b>${x.bar}</b>.`,
      `The two other bars (${x.others}) are parallel – they do not intersect, so there is no pivot. But they have no ${axisText} component: only <b>${x.bar}</b> remains in this equation.`),
    L('So rechnet man üblicherweise auch die Diagonalen zwischen parallelen Gurten.', 'This is also the usual way to calculate the diagonals between parallel chords.'),
  ]);
}

export { list as joinNames };

// ---------------------------------------------------------------- Erklärsätze

// Kurzer Erklärsatz unter der Rechnung eines Schritts, nur in der Stufe „Erklärt“ (solution.js ruft ihn nur dann auf):
// was der Schritt tut, in einem oder zwei Sätzen; das Warum steht in der Box darunter. Eigene Klasse fw-sol-explain,
// damit die Tests ihn von den Sätzen unterscheiden, die in allen Stufen stehen.
const explainNote = (de, en) => `<p class="sol-note fw-sol-explain">${L(de, en)}</p>`;

// x: { pivot (Lagerbuchstabe), unknown (HTML) }
export function noteMoment(x) {
  return explainNote(`Für die Lagerkräfte zählt das Fachwerk als Ganzes, wie ein starrer Körper; die Stabkräfte sind innere Kräfte und kommen hier nicht vor. Jede Kraft mal ihr Hebelarm um ${x.pivot}, alle zusammen ergeben null – daraus folgt ${x.unknown}.`,
    `For the support reactions the truss counts as a whole, like one rigid body; the bar forces are internal and do not appear here. Each force times its lever arm about ${x.pivot}, all added up, gives zero – this yields ${x.unknown}.`);
}

// x: { axis ('H' | 'V'), unknown (HTML) }
export function noteAxis(x) {
  return x.axis === 'H'
    ? explainNote(`Alle waagrechten Kräfte am ganzen Fachwerk ergeben zusammen null, nach rechts positiv. Unbekannt ist nur ${x.unknown}.`,
      `All horizontal forces on the whole truss add up to zero, positive to the right. Only ${x.unknown} is unknown.`)
    : explainNote(`Alle senkrechten Kräfte am ganzen Fachwerk ergeben zusammen null, nach oben positiv. Unbekannt ist nur ${x.unknown}.`,
      `All vertical forces on the whole truss add up to zero, positive upwards. Only ${x.unknown} is unknown.`);
}

// x: { r (Anzahl Lagerkomponenten) }
export function noteFixedDirect(x) {
  return explainNote(`${x.r} Lagerkomponenten, aber nur 3 Gleichungen am ganzen Fachwerk: Darum beginnt die Rechnung an einem Knoten statt bei den Lagern.`,
    `${x.r} support components but only 3 equations for the whole truss: so the calculation starts at a node instead of at the supports.`);
}

export function noteNoZeroBars() {
  return explainNote('Kein Knoten passt zu einer der Regeln 1–3. Alle Stäbe kommen in den Knotengleichungen vor; ein Stab kann dort trotzdem 0 ergeben.',
    'No node fits one of rules 1–3. All bars appear in the node equations; a bar may still come out as 0 there.');
}

// x: { node (HTML), kind ('two' | 'one' | 'fixed' | 'balance'), unknowns (HTML-Liste „D1 und U1“) }
export function noteNode(x) {
  if (x.kind === 'fixed') {
    return explainNote(`Am Lagerknoten ${x.node} sind alle Stabkräfte bekannt. Aus ΣH = 0 und ΣV = 0 folgen die beiden Lagerkräfte, nach rechts bzw. oben angesetzt.`,
      `All bar forces at the support node ${x.node} are known. ΣH = 0 and ΣV = 0 give the two support reactions, assumed to the right and upwards.`);
  }
  if (x.kind === 'balance') {
    return explainNote(`Am Knoten ${x.node} sind alle Kräfte schon bekannt. Beide Gleichungen müssen 0 ergeben – eine Kontrolle der Rechnung.`,
      `All forces at node ${x.node} are already known. Both equations must give 0 – a check of the calculation.`);
  }
  if (x.kind === 'one') {
    return explainNote(`Am Knoten ${x.node} ist nur noch ${x.unknowns} unbekannt, als Zug angesetzt. Eine Gleichung liefert die Stabkraft, die andere dient als Kontrolle.`,
      `At node ${x.node} only ${x.unknowns} is still unknown, assumed as tension. One equation gives the bar force, the other one serves as a check.`);
  }
  return explainNote(`Am Knoten ${x.node} sind nur noch ${x.unknowns} unbekannt. Beide werden als Zug angesetzt (Pfeil vom Knoten weg); ein negatives Ergebnis heisst Druck.`,
    `At node ${x.node} only ${x.unknowns} are still unknown. Both are assumed as tension (arrow away from the node); a negative result means compression.`);
}

// x: { list (true: Liste der Gründe je Knoten steht darüber) }
export function noteStuck(x) {
  return explainNote(`Das Knotenverfahren braucht einen Knoten, an dem sich die Unbekannten mit ΣH = 0 und ΣV = 0 bestimmen lassen. Einen solchen gibt es hier nicht mehr${x.list ? '; die Liste nennt den Grund je Knoten' : ''}.`,
    `The method of joints needs a node where the unknowns can be found from ΣH = 0 and ΣV = 0. There is no such node left here${x.list ? '; the list gives the reason for each node' : ''}.`);
}

export function noteSummary() {
  return explainNote('Alle Stabkräfte auf einen Blick: Ein Zugstab zieht am Knoten, ein Druckstab drückt auf ihn. Darunter die Lagerkräfte mit ihrer Richtung.',
    'All bar forces at a glance: a tension bar pulls on the node, a compression bar pushes on it. Below them the support reactions with their direction.');
}

export function noteRemaining() {
  return explainNote('Das Gesamtsystem löst alle Knotengleichungen auf einmal – so rechnet ein Statikprogramm.',
    'The whole system solves all node equations at once – the way a structural analysis program works.');
}

// x: { bar (HTML), point (Text, z. B. „Knoten 3“ oder „R“), others (HTML-Liste), single (true: Drehpunkt auf dem einen
//      anderen Stab, Schnitt durch zwei Stäbe) }
export function noteRitterPoint(x) {
  return x.single
    ? explainNote(`Drehpunkt ist ${x.point} auf ${x.others}: Dieser Stab hat keinen Hebelarm. In der Momentensumme bleibt nur ${x.bar} unbekannt.`,
      `The pivot is ${x.point} on ${x.others}: this bar has no lever arm. Only ${x.bar} remains unknown in the moment sum.`)
    : explainNote(`Drehpunkt ist ${x.point}, der Schnittpunkt von ${x.others}. Diese Stäbe haben dort keinen Hebelarm, unbekannt bleibt nur ${x.bar}.`,
      `The pivot is ${x.point}, the intersection of ${x.others}. These bars have no lever arm there; only ${x.bar} remains unknown.`);
}

// x: { bar (HTML), others (HTML-Liste), count (Anzahl der anderen Stäbe), axis ('H' | 'V' | 'P') }
export function noteRitterAxis(x) {
  const one = x.count === 1;
  if (x.axis === 'P') {
    return explainNote(`Gezählt werden nur die Kraftanteile quer zu ${x.others} (Zeichen ⊥). ${one ? 'Dieser Stab hat' : 'Diese Stäbe haben'} quer zu sich keinen Anteil, darum bleibt nur ${x.bar} unbekannt.`,
      `Only the force components across ${x.others} count (sign ⊥). ${one ? 'This bar has' : 'These bars have'} no component across ${one ? 'itself' : 'themselves'}, so only ${x.bar} remains unknown.`);
  }
  const de = x.axis === 'V' ? 'senkrechten' : 'waagrechten';
  const en = x.axis === 'V' ? 'vertical' : 'horizontal';
  return explainNote(`Nur die ${de} Kraftanteile zählen. ${x.others} ${one ? 'hat' : 'haben'} keinen ${de} Anteil, darum bleibt nur ${x.bar} unbekannt.`,
    `Only the ${en} force components count. ${x.others} ${one ? 'has' : 'have'} no ${en} component, so only ${x.bar} remains unknown.`);
}
