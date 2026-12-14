// Meldungen von Kern, Lösungsweg-Planer, Ritterschnitt, Cremonaplan und Eingabeprüfung, zweisprachig.
// Die Rechenmodule liefern nur { code, params }; der Text entsteht hier. Neue Codes hier ergänzen
// (tests-messages.js prüft, dass jeder Code beider Sprachen einen Text hat).
import { L } from './i18n.js';
import { LIMITS } from './model.js';

// params.nodes / params.bars sind fertige Namenslisten (die Oberfläche setzt sie mit model.nodeLabel/barLabel ein)
// Namen wie in Skizze und Tabelle (TX-17): Strich als ′ direkt am Buchstaben – „O1'“ → „O′1“, „3'“ → „3′“
export const shownName = (name) => {
  const t = String(name ?? '');
  const m = /^([A-Za-z]+)(\d+)(['′]+)$/.exec(t);
  return m ? `${m[1]}${'′'.repeat(m[3].length)}${m[2]}` : t.replace(/'+$/, (q) => '′'.repeat(q.length));
};
const list = (items) => (Array.isArray(items) ? items.map(shownName).join(', ') : shownName(items));

export const MESSAGES = {
  // Eingabe (model.inputIssues)
  nodeCoord: (p) => L(`${p.field === 'z' ? 'z' : 'x'} fehlt oder ist keine Zahl – Lage in m eingeben`, `${p.field === 'z' ? 'z' : 'x'} is missing or not a number – enter the position in m`),
  nodeSame: (p) => L(`Knoten liegt auf Knoten ${p.otherName ?? ''} – einen der beiden verschieben oder löschen`, `Node lies on node ${p.otherName ?? ''} – move or delete one of them`),
  barNode: () => L('Stab verweist auf einen fehlenden Knoten – Knoten wählen', 'Bar refers to a missing node – choose a node'),
  barSelf: () => L('Stab beginnt und endet im selben Knoten – anderen Endknoten wählen', 'Bar starts and ends at the same node – choose another end node'),
  barZero: () => L('Stab hat die Länge 0 – einen seiner Knoten verschieben', 'Bar has zero length – move one of its nodes'),
  barDouble: (p) => L(`Stab doppelt (gleich wie ${p.otherName ?? ''}) – einen der beiden löschen`, `Duplicate bar (same as ${p.otherName ?? ''}) – delete one of them`),
  nodeOnBar: (p) => L(`Knoten liegt auf Stab ${p.otherName ?? ''}, ist aber nicht angeschlossen – Stab dort teilen (zwei Stäbe bis zu diesem Knoten).`, `Node lies on bar ${p.otherName ?? ''} but is not connected to it – split the bar there (two bars meeting at this node).`),
  supportNode: () => L('Lager an einem fehlenden Knoten – Knoten wählen', 'Support at a missing node – choose a node'),
  supportDouble: () => L('Zwei Lager am selben Knoten – eines entfernen', 'Two supports at the same node – remove one'),
  loadNode: () => L('Last an einem fehlenden Knoten – Knoten wählen', 'Load at a missing node – choose a node'),
  loadValue: () => L('Betrag fehlt oder ist keine Zahl – Wert in kN eingeben', 'Magnitude is missing or not a number – enter a value in kN'),
  loadAngle: () => L('Winkel α ungültig – Grad von 0 bis 90 oder Steigung wie 3:2 eingeben', 'Angle α not valid – enter degrees from 0 to 90 or a slope such as 3:2'),
  // Grenzen aus model.js LIMITS (coord 1e5 m, force 1e9 kN)
  nodeRange: () => L('Wert zu gross (höchstens 100 000 m)', 'Value too large (at most 100 000 m)'),
  loadRange: () => L('Wert zu gross (höchstens 10⁹ kN)', 'Value too large (at most 10⁹ kN)'),

  // Kern (truss-core.js)
  noNodes: () => L('Noch keine Knoten – Knoten in der Tabelle oder in der Skizze setzen.', 'No nodes yet – add nodes in the table or in the sketch.'),
  noBars: () => L('Noch keine Stäbe – zwei Knoten mit einem Stab verbinden.', 'No bars yet – connect two nodes with a bar.'),
  inputErrors: (p) => L(`${p.count} Eingabefehler – die Felder sind rot markiert.`, `${p.count} input ${p.count === 1 ? 'error' : 'errors'} – the fields are marked red.`),
  noSupport: () => L('Kein Lager – das Fachwerk braucht ein Festlager und ein Loslager.', 'No support – the truss needs a pinned and a roller support.'),
  noLoads: () => L('Keine Last – alle Kräfte sind 0.', 'No load – all forces are 0.'),
  supportTooFew: (p) => L(`Die Lager halten das Fachwerk nicht: nur ${p.r === 1 ? 'eine Lagerkomponente' : `${p.r} Lagerkomponenten`}, nötig sind 3 (Festlager + Loslager).`, `The supports do not hold the truss: only ${p.r === 1 ? 'one support component' : `${p.r} support components`}, 3 are needed (pinned + roller).`),
  countLow: (p) => L(`Labil: s + r = ${p.s} + ${p.r} = ${p.s + p.r} < 2·k = ${2 * p.k} – es ${p.missing === 1 ? 'fehlt ein Stab oder eine Lagerkomponente' : `fehlen ${p.missing} Stäbe oder Lagerkomponenten`}.`, `Unstable: s + r = ${p.s} + ${p.r} = ${p.s + p.r} < 2·k = ${2 * p.k} – ${p.missing === 1 ? 'one bar or support component is' : `${p.missing} bars or support components are`} missing.`),
  countHigh: (p) => L(`Statisch unbestimmt: s + r = ${p.s} + ${p.r} = ${p.s + p.r} > 2·k = ${2 * p.k} – ${p.extra === 1 ? 'ein Stab oder eine Lagerkomponente' : `${p.extra} Stäbe oder Lagerkomponenten`} zu viel. Mit den Gleichgewichtsbedingungen allein nicht lösbar.`, `Statically indeterminate: s + r = ${p.s} + ${p.r} = ${p.s + p.r} > 2·k = ${2 * p.k} – ${p.extra === 1 ? 'one bar or support component' : `${p.extra} bars or support components`} too many. Not solvable by equilibrium alone.`),
  mechanism: (p) => (p.extra > 0
    ? L(`Labil: s + r = ${p.s + p.r} ist sogar grösser als 2·k = ${2 * p.k}, trotzdem ist ein Teil des Fachwerks beweglich${p.nodes ? ` (Knoten ${list(p.nodes)})` : ''} – an einer Stelle sind Stäbe zu viel, an einer anderen fehlen welche.`, `Unstable: s + r = ${p.s + p.r} is even larger than 2·k = ${2 * p.k}, yet part of the truss can move${p.nodes ? ` (nodes ${list(p.nodes)})` : ''} – one part has too many bars, another too few.`)
    : L(`Labil: Die Zählregel stimmt, aber ein Teil des Fachwerks ist beweglich${p.nodes ? ` (Knoten ${list(p.nodes)})` : ''}.`, `Unstable: the count is right, but part of the truss can move${p.nodes ? ` (nodes ${list(p.nodes)})` : ''}.`)),
  // TX-19: Ursache und Abhilfe in einem Kasten (vorher sagte ein zweiter Hinweis darunter fast dasselbe)
  supportsMechanism: () => L('Die Lager halten das Fachwerk nicht: Es ist in sich starr, kann sich aber als Ganzes drehen oder verschieben, weil sich die Wirkungslinien der Lagerkräfte in einem Punkt schneiden oder parallel sind (z. B. geht die Wirkungslinie des Loslagers durch das Festlager). Ein Lager versetzen oder anders ausrichten.', 'The supports do not hold the truss: it is rigid in itself but can rotate or shift as a whole, because the lines of action of the support reactions meet in one point or are parallel (e.g. the line of action of the roller passes through the pinned support). Move a support or turn it.'),
  residual: () => L('Die Kontrolle an den Knoten geht nicht genau auf (Rundung). Ergebnisse prüfen.', 'The check at the nodes does not close exactly (rounding). Please check the results.'),
  nearlyUnstable: (p) => L(`Das Fachwerk ist nahezu labil (sehr flache Winkel)${p.ratio >= 1000 ? `: Die grösste Stabkraft ist rund ${Math.round(p.ratio)}-mal so gross wie alle Lasten zusammen` : ''} – die Stabkräfte sind sehr empfindlich auf kleine Änderungen der Geometrie.`, `The truss is nearly unstable (very flat angles)${p.ratio >= 1000 ? `: the largest bar force is about ${Math.round(p.ratio)} times all loads together` : ''} – the bar forces are very sensitive to small changes in geometry.`),
  mechanismUnloaded: (p) => L(`Beweglich, aber im Gleichgewicht: ${p.nodes ? `Knoten ${list(p.nodes)} ist` : 'ein Knoten ist'} nur in einer Richtung gehalten, und keine Last wirkt in die freie Richtung (z. B. ist die waagrechte Lagerkraft 0 bei einem Lager mit nur senkrechtem Stab). Schon eine kleine Last quer dazu würde das System bewegen.${p.compressed ? ' Der haltende Stab ist hier gedrückt: Dieses Gleichgewicht ist labil – weicht der Knoten nur wenig seitlich aus, drückt ihn die Stabkraft weiter weg.' : ''}`, `Movable, but in equilibrium: ${p.nodes ? `node ${list(p.nodes)} is` : 'a node is'} held in one direction only, and no load acts in the free direction (e.g. the horizontal support reaction is 0 at a support with only a vertical bar). Even a small load across it would move the system.${p.compressed ? ' The holding bar is in compression here: this equilibrium is unstable – if the node moves slightly sideways, the bar force pushes it further away.' : ''}`),

  // Lösungsweg-Planer (truss-plan.js). Wie bei cremona.js: params.node/nodes/bars sind schon Namen,
  // nodeId/nodeIds/barIds die IDs für Markierungen.
  // p.cut === false: kein Ritterschnitt durch 2 oder 3 Stäbe trifft einen offenen Stab (solution.js stuckStep)
  planStuck: (p) => (p.cut === false
    ? L(`Das Knotenverfahren bleibt stecken: An jedem noch offenen Knoten sind mehr als 2 Stabkräfte unbekannt (kein einfaches Fachwerk). Offen: ${list(p.bars ?? p.barIds)}. Auch ein Ritterschnitt hilft hier nicht weiter: Für dieses Fachwerk braucht es das Gesamtsystem aller Knotengleichungen, aus ihm stammen die Stabkräfte.`, `The method of joints gets stuck: every remaining node has more than 2 unknown bar forces (not a simple truss). Open: ${list(p.bars ?? p.barIds)}. A method-of-sections cut does not help here either: this truss needs the whole system of all node equations, the bar forces come from it.`)
    : L(`Das Knotenverfahren bleibt stecken: An jedem noch offenen Knoten sind mehr als 2 Stabkräfte unbekannt (kein einfaches Fachwerk). Offen: ${list(p.bars ?? p.barIds)}. Die Stabkräfte stammen aus dem Gesamtsystem; ein Ritterschnitt kann weiterhelfen.`, `The method of joints gets stuck: every remaining node has more than 2 unknown bar forces (not a simple truss). Open: ${list(p.bars ?? p.barIds)}. The bar forces come from the whole system; a method-of-sections cut can help.`)),
  planMismatch: (p) => L(`Der Lösungsweg weicht an ${p.count} ${p.count === 1 ? 'Stelle' : 'Stellen'} vom Gesamtergebnis ab – bitte melden.`, `The worked solution differs from the overall result in ${p.count} ${p.count === 1 ? 'place' : 'places'} – please report this.`),
  planSingular: (p) => L(`Knoten ${p.node ?? p.nodeId}: Die beiden unbekannten Stäbe ${list(p.bars ?? p.barIds)} liegen auf einer Geraden – hier keine eindeutige Lösung, der Knoten wird übersprungen.`, `Node ${p.node ?? p.nodeId}: the two unknown bars ${list(p.bars ?? p.barIds)} lie on one line – no unique solution here, the node is skipped.`),
  planNotParallel: (p) => L(`Knoten ${p.node ?? p.nodeId}: Die Restkraft ist nicht parallel zum einzigen unbekannten Stab ${list(p.bars ?? p.barIds)} – der Knoten wird übersprungen.`, `Node ${p.node ?? p.nodeId}: the resulting force is not parallel to the only unknown bar ${list(p.bars ?? p.barIds)} – the node is skipped.`),
  planNoResult: () => L('Erst muss das Fachwerk lösbar sein (siehe Meldung oben).', 'The truss must be solvable first (see the message above).'),
  planNoNode: (p) => L(`Knoten ${p.node ?? p.nodeId} gibt es nicht.`, `Node ${p.node ?? p.nodeId} does not exist.`),
  planNodeBars: (p) => L(`Die Stäbe ${list(p.bars ?? p.barIds)} sind nicht alle am Knoten ${p.node ?? p.nodeId} angeschlossen.`, `Not all of the bars ${list(p.bars ?? p.barIds)} are connected to node ${p.node ?? p.nodeId}.`),
  planTooMany: (p) => L(`Am Knoten ${p.node ?? p.nodeId} lassen sich mit ΣH = 0 und ΣV = 0 höchstens 2 Stabkräfte bestimmen, gewählt sind ${p.count}.`, `At node ${p.node ?? p.nodeId}, ΣH = 0 and ΣV = 0 determine at most 2 bar forces; ${p.count} are selected.`),
  planStuckFixed: (p) => L(`Das Knotenverfahren bleibt stecken: Bei zwei Festlagern sind die Lagerkräfte unbekannt, an ${p.nodes ? `den Lagerknoten ${list(p.nodes)}` : 'den Lagerknoten'} kommen sie zu den Stabkräften dazu, und kein anderer Knoten hat höchstens 2 Unbekannte. Offen: ${list(p.bars ?? p.barIds)}. Die Werte stammen aus dem Gesamtsystem.`, `The method of joints gets stuck: with two pinned supports the support reactions are unknown, at ${p.nodes ? `the support nodes ${list(p.nodes)}` : 'the support nodes'} they add to the bar forces, and no other node has at most 2 unknowns. Open: ${list(p.bars ?? p.barIds)}. The values come from the whole system.`),
  planStuckSingular: (p) => L(`Das Knotenverfahren bleibt stecken: An ${p.nodes ? `Knoten ${list(p.nodes)}` : 'den offenen Knoten'} liegen die beiden unbekannten Stäbe auf einer Geraden, die übrigen Knoten haben mehr als 2 Unbekannte. Offen: ${list(p.bars ?? p.barIds)}. Die Werte stammen aus dem Gesamtsystem.`, `The method of joints gets stuck: at ${p.nodes ? `node ${list(p.nodes)}` : 'the open nodes'} the two unknown bars lie on one line, the other nodes have more than 2 unknowns. Open: ${list(p.bars ?? p.barIds)}. The values come from the whole system.`),

  // Ritterschnitt (ritter.js). params.bars = Namen, barIds = IDs
  ritterCount: (p) => L(`Für den Ritterschnitt 2 oder 3 Stäbe wählen (gewählt: ${p.count}).`, `Select 2 or 3 bars for the method of sections (selected: ${p.count}).`),
  ritterNode: (p) => L(`Die 3 Stäbe ${list(p.bars ?? p.barIds)} hängen alle am Knoten ${p.node ?? p.nodeId ?? ''} – das ist das Knotengleichgewicht mit 3 Unbekannten, kein Ritterschnitt.`, `The 3 bars ${list(p.bars ?? p.barIds)} all meet at node ${p.node ?? p.nodeId ?? ''} – that is the node equilibrium with 3 unknowns, not a section.`),
  ritterBars: (p) => L(`Unbekannter oder doppelt gewählter Stab im Schnitt: ${list(p.bars ?? p.barIds)}.`, `Unknown or repeated bar in the cut: ${list(p.bars ?? p.barIds)}.`),
  ritterNoSeparation: (p) => L(`Die Stäbe ${list(p.bars ?? p.barIds)} trennen das Fachwerk nicht in zwei Teile – ein Ritterschnitt muss genau diese Stäbe durchschneiden und sonst keinen.`, `The bars ${list(p.bars ?? p.barIds)} do not split the truss into two parts – a section must cut exactly these bars and no other.`),
  ritterParallel: () => L('Alle 3 geschnittenen Stäbe sind parallel – damit lassen sich die Stabkräfte nicht bestimmen.', 'All 3 cut bars are parallel – the bar forces cannot be determined this way.'),
  ritterCollinear: () => L('Zwei der geschnittenen Stäbe liegen auf einer Geraden – ihre Kräfte lassen sich nicht trennen.', 'Two of the cut bars lie on one line – their forces cannot be separated.'),
  ritterConcurrent: () => L('Die Wirkungslinien der 3 Stäbe schneiden sich in einem Punkt – um diesen Punkt gibt es keine Momentengleichung, die Stabkräfte bleiben unbestimmt.', 'The lines of action of the 3 bars meet in one point – there is no moment equation about it, the bar forces stay undetermined.'),
  ritterNoResult: () => L('Erst muss das Fachwerk lösbar sein (siehe Meldung oben).', 'The truss must be solvable first (see the message above).'),
  ritterOnly: (p) => L(`Nur Stäbe aus dem Schnitt lassen sich berechnen – ${list(p.bars ?? p.barIds)} gehört nicht dazu.`, `Only bars of the cut can be calculated – ${list(p.bars ?? p.barIds)} is not part of it.`),
  ritterNoCut: (p) => L(`Durch Stab ${list(p.bars ?? p.barIds)} gibt es keinen Ritterschnitt mit 2 oder 3 Stäben – hier hilft das Knotenverfahren.`, `There is no section through bar ${list(p.bars ?? p.barIds)} that cuts 2 or 3 bars – use the method of joints here.`),

  // Krafteck und Cremonaplan (cremona.js). params.node/bar/bars/name sind schon Namen; nodeId/barIds für Markierungen.
  polygonNotSolved: () => L('Krafteck: Erst muss das Fachwerk lösbar sein (siehe Meldung oben).', 'Force polygon: the truss must be solvable first (see the message above).'),
  polygonNoNode: (p) => L(`Knoten ${p.node ?? ''} gibt es nicht.`, `Node ${p.node ?? ''} does not exist.`),
  polygonNoForces: (p) => L(`Am Knoten ${p.node ?? ''} wirken keine Kräfte (nur Nullstäbe, keine Last) – es gibt kein Krafteck.`, `No forces act at node ${p.node ?? ''} (zero-force bars only, no load) – there is no force polygon.`),
  cremonaNotSolved: () => L('Cremonaplan: Erst muss das Fachwerk lösbar sein (siehe Meldung oben).', 'Cremona diagram: the truss must be solvable first (see the message above).'),
  cremonaCrossing: (p) => L(`Cremonaplan nicht möglich: Die Stäbe ${list(p.bars ?? p.barIds)} kreuzen sich. Der Plan braucht ein Fachwerk ohne Kreuzungen; die Kraftecke der einzelnen Knoten gehen trotzdem.`, `Cremona diagram not possible: bars ${list(p.bars ?? p.barIds)} cross each other. The diagram needs a truss without crossing bars; the force polygons of single nodes still work.`),
  cremonaNodeOnBar: (p) => L(`Cremonaplan nicht möglich: Knoten ${shownName(p.node)} liegt auf Stab ${shownName(p.bar)}, ohne angeschlossen zu sein.`, `Cremona diagram not possible: node ${shownName(p.node)} lies on bar ${shownName(p.bar)} without being connected to it.`),
  cremonaDisconnected: (p) => L(`Cremonaplan nicht möglich: Das Fachwerk besteht aus ${p.count} getrennten Teilen.`, `Cremona diagram not possible: the truss consists of ${p.count} separate parts.`),
  cremonaInteriorLoad: (p) => L(`Cremonaplan nicht möglich: ${p.name ?? ''} greift am inneren Knoten ${p.node ?? ''} an. Äussere Kräfte (Lasten und Lagerkräfte) müssen am Rand des Fachwerks angreifen.`, `Cremona diagram not possible: ${p.name ?? ''} acts at the inner node ${p.node ?? ''}. External forces (loads and reactions) must act at the boundary of the truss.`),
  cremonaLoadInward: (p) => L(`Cremonaplan nicht möglich: ${p.name ?? ''} am Knoten ${p.node ?? ''} lässt sich nicht aussen am Fachwerk ansetzen – ihre Wirkungslinie führt auf beiden Seiten ins Fachwerk hinein.`, `Cremona diagram not possible: ${p.name ?? ''} at node ${p.node ?? ''} cannot be drawn outside the truss – its line of action enters the truss on both sides.`),
  cremonaNoForces: () => L('Cremonaplan: Keine äusseren Kräfte – alle Stabkräfte sind 0.', 'Cremona diagram: no external forces – all bar forces are 0.'),
  cremonaCheck: () => L('Der Cremonaplan schliesst nicht genau (Rundung) – bitte melden.', 'The Cremona diagram does not close exactly (rounding) – please report this.'),
};

// Grenze der Eingabe erreicht (Knopf „+ Knoten“ und Skizze sagen dasselbe; model.js LIMITS)
const LIMIT_WORDS = { nodes: ['Knoten', 'nodes'], bars: ['Stäbe', 'bars'], loads: ['Lasten', 'loads'] };
export function limitText(kind) {
  const [de, en] = LIMIT_WORDS[kind];
  return L(`Höchstens ${LIMITS[kind]} ${de}.`, `At most ${LIMITS[kind]} ${en}.`);
}

export function messageText(message) {
  const fn = MESSAGES[message.code];
  return fn ? fn(message.params || {}) : message.code;
}
