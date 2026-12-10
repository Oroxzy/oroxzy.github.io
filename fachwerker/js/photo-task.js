// Foto-Import (Dialog: shared/photo-import.js, gemeinsam mit StatiCulator, BeamSmith und Grundbauer): Antwort des
// Foto-Workers in ein Fachwerk von Fachwerker übertragen. Ohne Seite und ohne Netz, damit die Tests es prüfen
// (js/tests-ui.js). Auftrag und Antwortformat stehen im Worker (Repo StatiCulator, worker/src/prompt.js, Auftrag
// „fachwerker“: FACHWERKER_PROMPT, FACHWERKER_SCHEMA):
//   { fachwerk: true | false, title,
//     knoten: [{ id, name, x, z }],                     id: Kennung für die Verweise, name '' = automatisch; m, z oben
//     staebe: [{ name, von, bis }],                     von, bis: id der Knoten
//     lager: [{ knoten, art: 'fest' | 'los', seite: 'unten' | 'oben' | 'links' | 'rechts' }],
//     lasten: [{ knoten, name, wert, richtung, alpha, zieht }],  richtung ↓ ↑ → ← als down/up/right/left, schräg
//                                                       down_right ↘, down_left ↙, up_right ↗, up_left ↖ mit α zur
//                                                       Horizontalen; zieht: Pfeil beginnt am Knoten (nur Zeichnung)
//     schnitt: [Stabname],                              Ritterschnitt, den die Aufgabe verlangt (2 oder 3 Stäbe)
//     nicht_uebertragen: [Text], hinweise: [Text] }
// Statt "erkannt" sagt "fachwerk": false, dass kein Fachwerk zu sehen ist: Die gemeinsame Meldung des Dialogs spricht
// von einer Trägeraufgabe, darum nimmt isPhotoTask jede Antwort an und photoTaskModel wirft eine eigene Meldung.
// Was die KI falsch zusammensetzt, richtet die Übernahme, wo es eindeutig ist (doppelte Knoten, Gurt ohne Teilung an
// den Knoten), und nennt es; sonst fällt es weg und wird ebenfalls genannt.
import { L } from './i18n.js';
import { LIMITS, SUPPORT_KINDS, SIDES, normAngle } from './model.js';

// Auftrag an den Worker
export const PHOTO_APP = 'fachwerker';

// Richtungen der Antwort → Wirkrichtung (Grad ab +x, z oben; wie angleFrom in app.js); schräg mit α zur Horizontalen
const STRAIGHT = { down: 270, up: 90, right: 0, left: 180 };
const OBLIQUE = { up_right: (a) => a, up_left: (a) => 180 - a, down_left: (a) => 180 + a, down_right: (a) => 360 - a };
// Knoten näher als 0.5 mm gelten als derselbe Punkt (die KI gibt Koordinaten auf mm genau)
export const MERGE_DISTANCE = 5e-4;
// Knoten näher als 1 mm an einem Stab, der nicht an ihm hängt: der Stab läuft durch den Knoten und wird dort geteilt
export const ON_BAR_DISTANCE = 1e-3;

const SIDE_EN = { unten: 'bottom', oben: 'top', links: 'left', rechts: 'right' };

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);
const texts = (value) => (Array.isArray(value) ? value.filter((text) => typeof text === 'string' && text.trim()).map((text) => text.trim()) : []);
const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);
const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max).trim() : '');
const key = (value) => (typeof value === 'string' || isNum(value) ? String(value).trim().slice(0, 40) : '');
const round = (value, digits = 6) => Math.round(value * 10 ** digits) / 10 ** digits;
const quote = (text) => L(`„${text}“`, `“${text}”`);
const join = (items) => items.join(', ');

// Ist die Antwort eine Aufgabe? Fachwerker nimmt jede Antwort an und meldet „kein Fachwerk“ selbst (photoTaskModel)
export function isPhotoTask(task) {
  return !!task && typeof task === 'object';
}

// Wirkrichtung einer Last in Grad; null bei unbekannter Richtung
export function photoLoadAngle(richtung, alpha) {
  if (Object.hasOwn(STRAIGHT, richtung)) return STRAIGHT[richtung];
  if (!Object.hasOwn(OBLIQUE, richtung)) return null;
  const a = isNum(alpha) ? Math.min(90, Math.max(0, alpha)) : 45;
  return normAngle(OBLIQUE[richtung](a));
}

// { model, lost, cut }: model ist roh (app.js gibt es an sanitizeModel), lost sind kurze Texte für den Abschnitt
// „Nicht übernommen oder ergänzt“ des Hinweises, cut die IDs der Stäbe eines verlangten Ritterschnitts (sonst leer).
// Wirft, wenn die Antwort kein Fachwerk ist oder sich keines daraus bauen lässt.
export function photoTaskModel(task) {
  const notes = texts(task && task.hinweise);
  const withNotes = (text) => `${text}${notes.length ? ` ${notes.join(' ')}` : ''}`;
  if (!task || typeof task !== 'object' || task.fachwerk === false) {
    throw new Error(withNotes(L('Auf dem Foto wurde kein Fachwerk erkannt.', 'No truss was recognised in the photo.')));
  }
  const lost = texts(task.nicht_uebertragen);
  const title = str(task.title, LIMITS.title) || L('Fachwerk aus Foto', 'Truss from photo');

  // Knoten: Kennung → Index im Modell (die ID im Modell ist der Index)
  const nodes = [];
  const byKey = new Map();
  const badNodes = [];
  const merged = [];
  let tooMany = 0;
  for (const raw of list(task.knoten)) {
    const id = key(raw.id) || key(raw.name);
    const x = raw.x;
    const z = raw.z;
    if (!id || byKey.has(id)) {
      if (id) badNodes.push(L(`${quote(id)} doppelt`, `${quote(id)} twice`));
      continue;
    }
    if (!isNum(x) || !isNum(z) || Math.abs(x) > LIMITS.coord || Math.abs(z) > LIMITS.coord) {
      badNodes.push(L(`${quote(id)} ohne gültige Lage`, `${quote(id)} without a valid position`));
      continue;
    }
    // derselbe Punkt unter zweitem Namen: zusammenlegen, Verweise auf beide Namen gehen an den ersten Knoten
    const same = nodes.find((node) => Math.hypot(node.x - x, node.z - z) <= MERGE_DISTANCE);
    if (same) {
      byKey.set(id, same.id);
      merged.push(`${quote(id)} → ${quote(same.key)}`);
      continue;
    }
    if (nodes.length >= LIMITS.nodes) {
      tooMany++;
      continue;
    }
    const node = { id: nodes.length, x: round(x), z: round(z), name: str(raw.name, LIMITS.name), key: id };
    nodes.push(node);
    byKey.set(id, node.id);
  }
  if (badNodes.length) lost.push(L(`Knoten weggelassen: ${join(badNodes)}.`, `Nodes left out: ${join(badNodes)}.`));
  if (merged.length) lost.push(L(`Knoten am selben Ort zusammengelegt: ${join(merged)}.`, `Nodes at the same place merged: ${join(merged)}.`));
  if (tooMany) lost.push(L(`Nur die ersten ${LIMITS.nodes} Knoten übernommen.`, `Only the first ${LIMITS.nodes} nodes adopted.`));
  const nodeOf = (value) => (byKey.has(key(value)) ? byKey.get(key(value)) : null);
  const label = (node) => node.name || node.key;

  // Stäbe
  let bars = [];
  const badBars = [];
  const pairs = new Set();
  const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const barText = (raw) => str(raw.name, LIMITS.name) || `${key(raw.von) || '?'}–${key(raw.bis) || '?'}`;
  for (const raw of list(task.staebe)) {
    const a = nodeOf(raw.von);
    const b = nodeOf(raw.bis);
    if (a === null || b === null) {
      badBars.push(L(`${quote(barText(raw))} (Knoten fehlt)`, `${quote(barText(raw))} (node missing)`));
      continue;
    }
    if (a === b) {
      badBars.push(L(`${quote(barText(raw))} (beide Enden am selben Knoten)`, `${quote(barText(raw))} (both ends at the same node)`));
      continue;
    }
    if (pairs.has(pairKey(a, b))) {
      badBars.push(L(`${quote(barText(raw))} (doppelt)`, `${quote(barText(raw))} (twice)`));
      continue;
    }
    pairs.add(pairKey(a, b));
    bars.push({ a, b, name: str(raw.name, LIMITS.name) });
  }
  // Ein Stab läuft durch einen Knoten, ohne dort zu enden (Gurt in einem Stück): an den Knoten teilen
  const split = [];
  const pieces = bars.flatMap((bar) => {
    const inner = nodesOnBar(nodes, bar);
    if (!inner.length) return [bar];
    split.push(`${quote(bar.name || `${label(nodes[bar.a])}–${label(nodes[bar.b])}`)} ${L('bei', 'at')} ${join(inner.map((id) => label(nodes[id])))}`);
    const chain = [bar.a, ...inner, bar.b];
    return chain.slice(1).map((b, i) => ({ a: chain[i], b, name: '', piece: true }));
  });
  // ein Teil, den es schon als eigenen Stab gibt (oder aus zwei Teilungen), nur einmal; der gegebene Stab hat Vorrang
  const best = new Map();
  pieces.forEach((bar, order) => {
    const k = pairKey(bar.a, bar.b);
    const before = best.get(k);
    if (!before) best.set(k, { bar, order });
    else if (before.bar.piece && !bar.piece) best.set(k, { bar, order: before.order });
  });
  bars = [...best.values()].sort((p, q) => p.order - q.order).map(({ bar }) => ({ a: bar.a, b: bar.b, name: bar.name }));
  if (split.length) {
    lost.push(L(`Stab durch einen Knoten gezeichnet, dort geteilt (die Teile ohne Namen): ${join(split)}.`,
      `Bar drawn through a node, split there (the parts without names): ${join(split)}.`));
  }
  if (badBars.length) lost.push(L(`Stäbe weggelassen: ${join(badBars)}.`, `Bars left out: ${join(badBars)}.`));
  if (bars.length > LIMITS.bars) {
    lost.push(L(`Nur die ersten ${LIMITS.bars} Stäbe übernommen.`, `Only the first ${LIMITS.bars} bars adopted.`));
    bars = bars.slice(0, LIMITS.bars);
  }
  if (nodes.length < 2 || !bars.length) {
    throw new Error(withNotes(L('Aus dem Foto liess sich kein Fachwerk übernehmen: keine Stäbe zwischen erkannten Knoten.',
      'No truss could be adopted from the photo: no bars between recognised nodes.')));
  }

  // Lager (höchstens eines je Knoten)
  const supports = [];
  const badSupports = [];
  for (const raw of list(task.lager)) {
    const node = nodeOf(raw.knoten);
    const name = key(raw.knoten) || '?';
    if (node === null) {
      badSupports.push(L(`am Knoten ${quote(name)} (Knoten fehlt)`, `at node ${quote(name)} (node missing)`));
      continue;
    }
    if (supports.some((s) => s.node === node)) {
      badSupports.push(L(`zweites Lager am Knoten ${quote(label(nodes[node]))}`, `second support at node ${quote(label(nodes[node]))}`));
      continue;
    }
    const kind = SUPPORT_KINDS.includes(raw.art) ? raw.art : 'fest';
    const side = SIDES.includes(raw.seite) ? raw.seite : 'unten';
    if (kind !== raw.art || side !== raw.seite) {
      lost.push(L(`Lager am Knoten ${quote(label(nodes[node]))}: Art oder Seite unklar, als ${kind === 'fest' ? 'Festlager' : 'Loslager'} ${side} übernommen.`,
        `Support at node ${quote(label(nodes[node]))}: type or side unclear, adopted as ${kind === 'fest' ? 'pinned' : 'roller'} support (${SIDE_EN[side]}).`));
    }
    if (supports.length >= LIMITS.supports) continue;
    supports.push({ node, kind, side });
  }
  if (badSupports.length) lost.push(L(`Lager weggelassen: ${join(badSupports)}.`, `Supports left out: ${join(badSupports)}.`));
  if (!supports.length) lost.push(L('Keine Lager erkannt – bitte die Lager setzen.', 'No supports recognised – please add the supports.'));

  // Lasten
  const loads = [];
  const badLoads = [];
  for (const raw of list(task.lasten)) {
    const node = nodeOf(raw.knoten);
    const name = str(raw.name, LIMITS.name);
    const shown = name || L(`am Knoten ${quote(key(raw.knoten) || '?')}`, `at node ${quote(key(raw.knoten) || '?')}`);
    let angle = photoLoadAngle(raw.richtung, raw.alpha);
    if (node === null || angle === null || !isNum(raw.wert) || raw.wert === 0 || Math.abs(raw.wert) > LIMITS.force) {
      const why = node === null ? L('Knoten fehlt', 'node missing') : angle === null ? L('Richtung unklar', 'direction unclear') : L('Betrag ungültig', 'invalid magnitude');
      badLoads.push(`${shown} (${why})`);
      continue;
    }
    // negativer Betrag: Pfeil umdrehen wie in der Eingabe von Fachwerker
    if (raw.wert < 0) angle = normAngle(angle + 180);
    if (loads.length >= LIMITS.loads) continue;
    const load = { id: loads.length, node, F: Math.abs(raw.wert), angle, name };
    if (raw.zieht === true) load.pull = true;
    loads.push(load);
  }
  if (badLoads.length) lost.push(L(`Lasten weggelassen: ${join(badLoads)}.`, `Loads left out: ${join(badLoads)}.`));
  if (!loads.length) lost.push(L('Keine Lasten erkannt – bitte die Knotenlasten eingeben.', 'No loads recognised – please enter the node loads.'));

  const model = {
    v: 1,
    title,
    nodes: nodes.map(({ id, x, z, name }) => ({ id, x, z, name })),
    bars: bars.map((bar, id) => ({ id, a: bar.a, b: bar.b, name: bar.name })),
    supports,
    loads,
  };

  // Ritterschnitt, den die Aufgabe verlangt: Stäbe nach Namen
  const wanted = texts(task.schnitt);
  let cut = [];
  if (wanted.length) {
    const ids = wanted.map((name) => model.bars.findIndex((bar) => bar.name === name));
    if (ids.every((id) => id >= 0) && new Set(ids).size === ids.length && (ids.length === 2 || ids.length === 3)) cut = ids;
    else lost.push(L(`Ritterschnitt durch ${join(wanted)} nicht gesetzt (Stäbe nicht eindeutig gefunden) – mit dem Werkzeug „Schnitt“ wählen.`,
      `Section through ${join(wanted)} not set (bars not found unambiguously) – choose it with the “Section” tool.`));
  }
  return { model, lost, cut };
}

// Knoten, die innen auf dem Stab liegen (ohne seine Enden), in der Reihenfolge von a nach b
function nodesOnBar(nodes, bar) {
  const A = nodes[bar.a];
  const B = nodes[bar.b];
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const L2 = dx * dx + dz * dz;
  if (!(L2 > 0)) return [];
  const length = Math.sqrt(L2);
  const inner = [];
  for (const node of nodes) {
    if (node.id === bar.a || node.id === bar.b) continue;
    const t = ((node.x - A.x) * dx + (node.z - A.z) * dz) / L2;
    if (t * length <= ON_BAR_DISTANCE || (1 - t) * length <= ON_BAR_DISTANCE) continue;
    const dist = Math.abs((node.x - A.x) * dz - (node.z - A.z) * dx) / length;
    if (dist <= ON_BAR_DISTANCE) inner.push({ id: node.id, t });
  }
  return inner.sort((p, q) => p.t - q.t).map((entry) => entry.id);
}

// Rasterweite, auf der alle Knoten liegen (die grösste aus steps), sonst null: Danach rastet das Zeichnen dort ein
export function photoGridStep(model, steps) {
  const fits = (step) => model.nodes.every((n) => [n.x, n.z].every((v) => Math.abs(v / step - Math.round(v / step)) < 1e-6));
  return [...steps].sort((a, b) => b - a).find(fits) || null;
}
