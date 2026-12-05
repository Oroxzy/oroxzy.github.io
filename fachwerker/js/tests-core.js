// Tests: Modell, Rechenkern (truss-core.js), Desktop-Dateien (bb2d.js) und die Unterrichtsbeispiele.
import { solveTruss, nodeBalance } from './truss-core.js';
import { sanitizeModel, inputIssues, loadComponents, normAngle, roman, romanName, nodeLabel, supportLetters, texLabel, clone } from './model.js';
import { fromBb2d, toBb2d, chooseRaster } from './bb2d.js';
import { EXAMPLES } from './examples.js';
import { messageText } from './messages.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

// Kleines Fachwerk aus Listen: nodes [[x, z]], bars [[a, b]], supports [[node, kind, side]], loads [[node, F, angle]]
export function makeModel({ nodes, bars, supports, loads }) {
  return {
    v: 1,
    title: '',
    nodes: nodes.map(([x, z], id) => ({ id, x, z, name: '' })),
    bars: bars.map(([a, b], id) => ({ id, a, b, name: '' })),
    supports: supports.map(([node, kind, side]) => ({ node, kind, side })),
    loads: loads.map(([node, F, angle], id) => ({ id, node, F, angle, name: '' })),
  };
}

// Zufallszahlen mit Startwert (MINSTD wie der Generator der Desktop-App)
export function rng(seed) {
  let state = seed % 2147483647 || 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

// Zufälliges einfaches Fachwerk: Dreieckskette mit Fest- und Loslager, Lasten in beliebiger Richtung
export function randomTruss(seed) {
  const random = rng(seed);
  const fields = 2 + Math.floor(random() * 6);
  const w = 1 + random() * 3;
  const h = 0.5 + random() * 3;
  const nodes = [];
  for (let i = 0; i <= fields; i++) nodes.push([i * w, 0]);
  for (let i = 0; i < fields; i++) nodes.push([(i + 0.5) * w + (random() - 0.5) * w * 0.3, h * (0.6 + random() * 0.8)]);
  const bars = [];
  for (let i = 0; i < fields; i++) bars.push([i, i + 1]);
  for (let i = 0; i < fields; i++) {
    const top = fields + 1 + i;
    bars.push([i, top], [top, i + 1]);
    if (i > 0) bars.push([top - 1, top]);
  }
  const loads = [];
  const count = 1 + Math.floor(random() * 4);
  for (let j = 0; j < count; j++) loads.push([Math.floor(random() * nodes.length), Math.round(1 + random() * 99), Math.round(random() * 360)]);
  return makeModel({ nodes, bars, supports: [[0, 'fest', 'unten'], [fields, 'los', 'unten']], loads });
}

function maxResidual(model, result) {
  let max = 0;
  for (const node of model.nodes) {
    const b = nodeBalance(model, result, node.id);
    max = Math.max(max, Math.abs(b.fx), Math.abs(b.fz));
  }
  return max;
}

function exampleGroup() {
  const checks = [];
  for (const ex of EXAMPLES) {
    const result = solveTruss(ex.model);
    if (ex.expected.mechanism) {
      checks.push({ ok: result.status === 'unstable' && !!result.mechanism, text: `${ex.title}: als labil erkannt (${result.status})` });
      continue;
    }
    checks.push({ ok: result.ok, text: `${ex.title}: gelöst (${result.status})` });
    if (!result.ok) continue;
    // Kurswerte (Handlösung, teils grafisch abgelesen und auf ganze kN gerundet): grob gleich
    if (ex.course && ex.course.N) {
      let off = 0;
      for (const [name, value] of Object.entries(ex.course.N)) {
        const i = ex.model.bars.findIndex((bar) => bar.name === name);
        if (i < 0) continue;
        if (Math.abs(result.N[i] - value) > Math.max(1, 0.1 * Math.abs(value))) off++;
      }
      checks.push({ ok: off === 0, text: `${ex.title}: Vergleichswerte der Handlösung innerhalb der Ablesegenauigkeit (${off} daneben)` });
    }
    let worst = 0;
    ex.model.bars.forEach((bar, i) => {
      worst = Math.max(worst, Math.abs(result.N[i] - ex.expected.N[bar.id]));
    });
    result.reactions.forEach((r) => {
      const [rx, rz] = ex.expected.R[r.node];
      worst = Math.max(worst, Math.abs((r.rx || 0) - rx), Math.abs((r.rz || 0) - rz));
    });
    checks.push({ ok: worst < 1e-6, text: `${ex.title}: Stab- und Lagerkräfte wie der unabhängige Gauss-Löser (grösste Abweichung ${worst.toExponential(1)} kN)` });
    const res = maxResidual(ex.model, result);
    checks.push({ ok: res < 1e-9, text: `${ex.title}: Probe an allen Knoten ΣFx = ΣFz = 0 (Rest ${res.toExponential(1)} kN)` });
  }
  return { title: 'Beispiele gegen Sollwerte', checks };
}

function statusGroup() {
  const checks = [];
  // Skript Kapitel 5, Bild 18: 4 Knoten, 5 Stäbe, stabil und bestimmt
  const square = (bars) => makeModel({ nodes: [[0, 0], [0, 1], [1, 1], [1, 0]], bars, supports: [[0, 'fest', 'unten'], [3, 'los', 'unten']], loads: [[2, 10, 270]] });
  const ok = solveTruss(square([[0, 3], [0, 1], [1, 2], [2, 3], [0, 2]]));
  checks.push({ ok: ok.status === 'ok', text: 'Quadrat mit einer Diagonale: 5 Stäbe, 4 Knoten → statisch bestimmt' });
  // Bild 19: 6 Stäbe → statisch unbestimmt
  const over = solveTruss(square([[0, 3], [0, 1], [1, 2], [2, 3], [0, 2], [1, 3]]));
  checks.push({ ok: over.status === 'indeterminate' && over.redundant && over.redundant.count === 1, text: 'Quadrat mit zwei Diagonalen: 6 Stäbe, 4 Knoten → statisch unbestimmt, 1 zu viel' });
  // Bild 20: 4 Stäbe → labil
  const under = solveTruss(square([[0, 3], [0, 1], [1, 2], [2, 3]]));
  checks.push({ ok: under.status === 'unstable' && under.errors[0].code === 'countLow', text: 'Quadrat ohne Diagonale: 4 Stäbe, 4 Knoten → labil (Zählregel)' });
  // Bild 21: 13 = 2·8 − 3, aber Feld 2 ohne Diagonale → labil, Mechanismus
  const n = { 1: [0, 1], 2: [1, 1], 3: [2, 1], 4: [3, 1], 5: [3, 0], 6: [2, 0], 7: [1, 0], 8: [0, 0] };
  const ids = [1, 2, 3, 4, 5, 6, 7, 8];
  const pick = (a) => ids.indexOf(a);
  const bars21 = [[8, 1], [8, 7], [2, 7], [1, 2], [1, 7], [8, 2], [7, 6], [2, 3], [3, 6], [6, 5], [4, 5], [3, 4], [6, 4]].map(([a, b]) => [pick(a), pick(b)]);
  const m21 = makeModel({ nodes: ids.map((i) => n[i]), bars: bars21, supports: [[pick(8), 'fest', 'unten'], [pick(5), 'los', 'unten']], loads: [[pick(3), 10, 270]] });
  const r21 = solveTruss(m21);
  checks.push({ ok: r21.status === 'unstable' && r21.errors[0].code === 'mechanism' && r21.mechanism.nodes.length > 0, text: `drei Felder, das mittlere ohne Diagonale: s = 2k − 3 erfüllt, Teilsystem labil → Mechanismus erkannt (bewegliche Knoten: ${r21.mechanism ? r21.mechanism.nodes.length : 0})` });
  // Desktop-Guard (sinngemäss): hängender V-Träger mit zwei Festlagern, N = +√50, R(K0) = (−5; +5), R(K2) = (+5; +5)
  const v = makeModel({ nodes: [[0, 0], [5, -5], [10, 0]], bars: [[0, 1], [1, 2]], supports: [[0, 'fest', 'unten'], [2, 'fest', 'unten']], loads: [[1, 10, 270]] });
  const rv = solveTruss(v);
  checks.push({ ok: rv.ok && close(rv.N[0], Math.sqrt(50)) && close(rv.N[1], Math.sqrt(50)) && close(rv.reactions[0].rx, -5) && close(rv.reactions[0].rz, 5) && close(rv.reactions[1].rx, 5) && close(rv.reactions[1].rz, 5), text: 'hängender V-Träger mit zwei Festlagern: N = +√50, R = (∓5; +5)' });
  // Kollineare Kette ohne Steifigkeit quer → Mechanismus
  const chain = makeModel({ nodes: [[0, 0], [1, 0], [2, 0]], bars: [[0, 1], [1, 2]], supports: [[0, 'fest', 'unten'], [2, 'fest', 'unten']], loads: [[1, 1, 270]] });
  checks.push({ ok: solveTruss(chain).status === 'unstable', text: 'Knoten auf einer Geraden zwischen zwei Stäben, Last quer dazu → labil' });
  // Dynamikbereich 1e12: 1e9 (Grenze der Eingabe, model.js LIMITS) neben 0.001 bleibt im Gleichgewicht
  const big = makeModel({ nodes: [[0, 0], [2, 0], [1, 1]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 1e9, 270], [2, 1e-3, 0]] });
  const rb = solveTruss(big);
  checks.push({ ok: rb.ok && maxResidual(big, rb) / 1e9 < 1e-11, text: 'Lasten 1e9 kN und 0.001 kN am selben Knoten: Gleichgewicht bleibt erfüllt' });
  const small = makeModel({ nodes: [[0, 0], [2, 0], [1, 1]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 1e-13, 270]] });
  const rs = solveTruss(small);
  checks.push({ ok: rs.ok && rs.N.some((value) => Math.abs(value) > 1e-14), text: 'sehr kleine Last 1e-13 kN: Stabkräfte werden nicht zu 0' });
  // Kurs Kap. 4, B10: A fest, B los mit nur einem senkrechten Stab → beweglich, aber im Gleichgewicht (Bx = 0)
  const b10 = clone(EXAMPLES.find((e) => e.id === 'kap4-b10').model);
  const bIndex = b10.supports.findIndex((sp) => sp.node === 2);
  b10.supports[bIndex] = { node: 2, kind: 'los', side: 'unten' };
  const r10 = solveTruss(b10);
  const ref10 = solveTruss(EXAMPLES.find((e) => e.id === 'kap4-b10').model);
  checks.push({ ok: r10.ok && r10.warnings.some((w) => w.code === 'mechanismUnloaded') && r10.mechanism && r10.N.every((v, i) => close(v, ref10.N[i])), text: 'Rechteck mit Diagonale, B als Loslager: gelöst mit Hinweis „beweglich, aber im Gleichgewicht“ (Bx = 0), Werte wie mit zwei Festlagern' });
  const b10x = clone(b10);
  b10x.loads.push({ id: 99, node: 2, F: 1, angle: 0, name: '' });
  checks.push({ ok: solveTruss(b10x).status === 'unstable', text: 'dieselbe Lagerung mit Last quer dazu → labil' });
  // Review: s + r > 2k und trotzdem beweglich (ein Feld mit zwei Diagonalen, daneben eines ohne) → eigener Text
  const mixed = makeModel({ nodes: [[0, 0], [2, 0], [4, 0], [0, 2], [2, 2], [4, 2]], bars: [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5], [0, 4], [1, 3]], supports: [[0, 'fest', 'unten'], [2, 'fest', 'unten']], loads: [[4, 10, 270]] });
  const rMixed = solveTruss(mixed);
  checks.push({ ok: rMixed.status === 'unstable' && rMixed.errors[0].code === 'mechanism' && rMixed.errors[0].params.extra === 1, text: 's + r > 2k, aber ein Feld beweglich → „labil“ mit Hinweis auf zu viele und zu wenige Stäbe' });
  // Wirkungslinie des Loslagers durch das Festlager: das ganze Fachwerk dreht → „Lager halten nicht“
  const rot = makeModel({ nodes: [[0, 0], [3, 0], [1.5, 2]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'links']], loads: [[2, 10, 270]] });
  const rRot = solveTruss(rot);
  checks.push({ ok: rRot.status === 'unstable' && rRot.errors[0].code === 'supportsMechanism', text: 'Loslager-Wirkungslinie durch das Festlager → „die Lager halten das Fachwerk nicht“' });
  // Knoten auf einem Stab, nicht angeschlossen → Eingabefehler
  const onBar = makeModel({ nodes: [[0, 0], [4, 0], [2, 2], [2, 0]], bars: [[0, 1], [1, 2], [2, 0], [2, 3]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  checks.push({ ok: inputIssues(onBar).some((i) => i.code === 'nodeOnBar' && i.id === 3) && solveTruss(onBar).status === 'invalid', text: 'Knoten liegt auf einem durchgehenden Stab → Eingabefehler „Stab dort teilen“' });
  // Sehr flach: Stabkräfte über 1000-mal die Last → Warnung
  const flat = makeModel({ nodes: [[0, 0], [10, 0], [5, 0.001]], bars: [[0, 1], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  const rFlat = solveTruss(flat);
  checks.push({ ok: rFlat.ok && rFlat.warnings.some((w) => w.code === 'nearlyUnstable'), text: 'sehr flaches Dreieck (1 mm Stich) → Warnung „nahezu labil“' });
  // Prüfrunde 05.12. (FW-8): langer Parallelgurtträger (99 Felder, 2 m hoch, Diagonalen 45°) ist nicht „nahezu labil“,
  // obwohl die Gurtkraft über 1000-mal so gross ist wie eine einzelne Last – Bezug ist die Summe der Lasten
  const long = { nodes: [], bars: [], supports: [[0, 'fest', 'unten'], [198, 'los', 'unten']], loads: [] };
  for (let i = 0; i <= 99; i++) long.nodes.push([2 * i, 0], [2 * i, 2]);
  for (let i = 0; i <= 99; i++) {
    long.bars.push([2 * i, 2 * i + 1]);
    if (i < 99) long.bars.push([2 * i, 2 * i + 2], [2 * i + 1, 2 * i + 3], [2 * i + 1, 2 * i + 2]);
  }
  for (let i = 1; i < 99; i++) long.loads.push([2 * i + 1, 10, 270]);
  const rLong = solveTruss(makeModel(long));
  const longRatio = rLong.ok ? Math.max(...rLong.N.map(Math.abs)) / 10 : 0;
  checks.push({ ok: rLong.ok && longRatio > 1000 && !rLong.warnings.some((w) => w.code === 'nearlyUnstable'), text: `langer Träger (99 Felder, Gurtkraft ${Math.round(longRatio)}-mal die Einzellast) → keine Warnung „nahezu labil“` });
  const flatWarn = rFlat.warnings.find((w) => w.code === 'nearlyUnstable');
  const flatText = flatWarn ? messageText(flatWarn) : '';
  checks.push({ ok: !!flatWarn && flatWarn.params.ratio > 1000 && /alle Lasten zusammen|all loads together/.test(flatText), text: `Warnung „nahezu labil“ vergleicht mit allen Lasten zusammen: „${flatText}“` });
  // Ohne Lager, ohne Stäbe, Eingabefehler
  checks.push({ ok: solveTruss(makeModel({ nodes: [[0, 0], [1, 0]], bars: [[0, 1]], supports: [], loads: [] })).status === 'noSupport', text: 'ohne Lager → Meldung noSupport' });
  checks.push({ ok: solveTruss(makeModel({ nodes: [[0, 0]], bars: [], supports: [], loads: [] })).status === 'empty', text: 'ohne Stäbe → leer' });
  const dbl = makeModel({ nodes: [[0, 0], [1, 0], [0.5, 1]], bars: [[0, 1], [1, 0], [1, 2], [2, 0]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [] });
  checks.push({ ok: solveTruss(dbl).status === 'invalid' && inputIssues(dbl).some((i) => i.code === 'barDouble'), text: 'doppelter Stab → Eingabefehler barDouble' });
  // Loslager links/rechts nimmt nur x auf (Wandlager), unten/oben nur z – Prüfungsaufgabe 2 hat ein Wandlager
  const exWall = EXAMPLES.find((e) => e.id === 'pruefung2-a2');
  const rw = solveTruss(exWall.model);
  const wallIndex = exWall.model.supports.findIndex((s) => s.kind === 'los');
  checks.push({ ok: rw.ok && exWall.model.supports[wallIndex].side === 'links' && rw.reactions[wallIndex].rz === null && rw.reactions[wallIndex].rx !== null, text: 'Wandlager (Loslager links) nimmt nur Rx auf' });
  // Wandlager an einem Knoten mit nur waagrechtem Stab: Knoten kann senkrecht ausweichen – ohne Last dort im
  // Gleichgewicht (Hinweis), mit senkrechter Last an diesem Knoten labil
  const wall = makeModel({ nodes: [[0, 0], [0, 2], [3, 0]], bars: [[0, 2], [1, 2]], supports: [[0, 'los', 'links'], [1, 'fest', 'links']], loads: [[2, 10, 270]] });
  const rWall = solveTruss(wall);
  checks.push({ ok: rWall.ok && rWall.warnings.some((w) => w.code === 'mechanismUnloaded') && rWall.mechanism.nodes.length === 1, text: 'Wandlager mit nur waagrechtem Stab, keine Last dort → im Gleichgewicht mit Hinweis' });
  wall.loads.push({ id: 5, node: 0, F: 1, angle: 270, name: '' });
  checks.push({ ok: solveTruss(wall).status === 'unstable', text: 'dieselbe Konsole mit Last quer am Wandlager → labil' });
  return { title: 'Bestimmtheit, Stabilität und Grenzfälle', checks };
}

function randomGroup() {
  const checks = [];
  let worst = 0;
  let failed = 0;
  let invariance = 0;
  let linear = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const model = randomTruss(seed);
    const r = solveTruss(model);
    if (!r.ok) {
      failed++;
      continue;
    }
    const scale = Math.max(...model.loads.map((l) => l.F));
    worst = Math.max(worst, maxResidual(model, r) / scale);
    // Verschieben und Drehen: Stabkräfte bleiben
    const turn = clone(model);
    const phi = (seed * 37) % 360;
    const c = Math.cos((phi * Math.PI) / 180);
    const s = Math.sin((phi * Math.PI) / 180);
    for (const node of turn.nodes) {
      const x = node.x;
      const z = node.z;
      node.x = 5 + c * x - s * z;
      node.z = -3 + s * x + c * z;
    }
    for (const load of turn.loads) load.angle = normAngle(load.angle + phi);
    // Lager drehen nicht mit: nur prüfen, wenn beide Lager weiter gleich wirken (Festlager + Loslager senkrecht → nur bei phi = 0/180)
    if (phi % 180 === 0) {
      const rt = solveTruss(turn);
      if (rt.ok) model.bars.forEach((bar, i) => { invariance = Math.max(invariance, Math.abs(rt.N[i] - r.N[i]) / scale); });
    } else {
      const moved = clone(model);
      for (const node of moved.nodes) { node.x += 7.25; node.z -= 1.5; }
      const rm = solveTruss(moved);
      if (rm.ok) model.bars.forEach((bar, i) => { invariance = Math.max(invariance, Math.abs(rm.N[i] - r.N[i]) / scale); });
    }
    // Linear in den Lasten
    const doubled = clone(model);
    for (const load of doubled.loads) load.F *= 2;
    const rd = solveTruss(doubled);
    model.bars.forEach((bar, i) => { linear = Math.max(linear, Math.abs(rd.N[i] - 2 * r.N[i]) / scale); });
  }
  checks.push({ ok: failed === 0, text: `300 Zufallsfachwerke alle lösbar (${failed} nicht)` });
  checks.push({ ok: worst < 1e-11, text: `Knotengleichgewicht, grösster Rest ${worst.toExponential(1)} · F` });
  checks.push({ ok: invariance < 1e-10, text: `Verschieben/Spiegeln ändert keine Stabkraft (${invariance.toExponential(1)} · F)` });
  checks.push({ ok: linear < 1e-10, text: `doppelte Lasten → doppelte Stabkräfte (${linear.toExponential(1)} · F)` });
  return { title: 'Zufallsfachwerke: Gleichgewicht, Verschieben, Linearität', checks };
}

function fileGroup() {
  const checks = [];
  for (const ex of EXAMPLES.filter((e) => !e.expected.mechanism)) {
    const { text } = toBb2d(ex.model, { rasterCm: ex.gridCm });
    const back = fromBb2d(JSON.parse(text)).model;
    let geo = 0;
    ex.model.nodes.forEach((node, i) => {
      geo = Math.max(geo, Math.abs(back.nodes[i].x - node.x), Math.abs(back.nodes[i].z - node.z));
    });
    const r1 = solveTruss(ex.model);
    const r2 = solveTruss(back);
    let diff = 0;
    r1.N.forEach((value, i) => { diff = Math.max(diff, Math.abs(value - r2.N[i])); });
    checks.push({ ok: geo < 1e-8 && diff < 1e-8 && back.loads.length === ex.model.loads.length, text: `${ex.title}: .bb2d schreiben und wieder lesen ändert nichts` });
  }
  const desk = '{"format":"BeamBro2DProjekt","version":1,"name":"t","rasterCm":100.0,"knoten":[{"id":0,"x":40.0,"z":80.0,"name":"","hatAnzeigeFarbe":false}],"staebe":[],"kraefte":[{"id":0,"knotenID":0,"betrag":80.0,"winkelGrad":90.0,"name":""}],"lager":[],"reaktionen":[]}';
  const one = fromBb2d(JSON.parse(desk)).model;
  checks.push({ ok: one.loads[0].angle === 270 && loadComponents(one.loads[0]).fz === -80, text: '.bb2d-Datei: Winkel 90° (Herkunft oben) → Last wirkt nach unten (270°)' });
  const neg = fromBb2d(JSON.parse(desk.replace('"betrag":80.0', '"betrag":-80.0'))).model;
  checks.push({ ok: neg.loads[0].F === 80 && neg.loads[0].angle === 90, text: 'negativer Betrag in der .bb2d-Datei kehrt die Richtung um' });
  const written = toBb2d(EXAMPLES[0].model, { rasterCm: 50 }).text;
  checks.push({ ok: /"rasterCm":50\.0/.test(written) && /"x":\d+\.0,/.test(written) && !/null/.test(written), text: 'Schreiben im .bb2d-Format (ganze Zahlen mit „.0“, kein null)' });
  const rasterModel = makeModel({ nodes: [[0, 0], [1.5, 0], [0.75, 2.25]], bars: [], supports: [], loads: [] });
  checks.push({ ok: chooseRaster(rasterModel).rasterCm === 25 && chooseRaster(rasterModel, 75).rasterCm === 75 && chooseRaster(rasterModel, 50).rasterCm === 25, text: 'Raster für die .bb2d-Datei: grösstes übliches Raster, auf dem alle Knoten liegen (25 cm; bevorzugt 75 cm, wenn es passt)' });
  const shifted = makeModel({ nodes: [[0.13, 0.07], [4.13, 0.07], [2.13, 2.57]], bars: [], supports: [], loads: [] });
  checks.push({ ok: chooseRaster(shifted).rasterCm === 50, text: 'Raster relativ zum linken/unteren Knoten (verschobenes Fachwerk 4.00 × 2.50 → 50 cm)' });
  const spaced = { ...EXAMPLES[0].model, nodes: EXAMPLES[0].model.nodes.map((n) => ({ ...n, name: n.name ? ` ${n.name} ` : '' })) };
  checks.push({ ok: (toBb2d(spaced).text.match(/"name":"[^"]*"/g) || []).every((m) => !/^"name":" |s"$/.test(m)), text: '.bb2d: Namen ohne Leerzeichen am Rand' });
  let broken = true;
  try {
    fromBb2d({ format: 'BeamBro2DProjekt', version: 1, rasterCm: 100, knoten: [null, { id: 0, x: 0, z: 0 }], staebe: 5, kraefte: [null], lager: [null], reaktionen: [] });
  } catch {
    broken = false;
  }
  checks.push({ ok: broken, text: '.bb2d: beschädigte Listen (null, Zahl statt Liste) werden übersprungen statt abzustürzen' });
  return { title: '.bb2d-Dateien', checks };
}

function modelGroup() {
  const checks = [];
  checks.push({ ok: roman(4) === 'IV' && roman(9) === 'IX' && roman(14) === 'XIV', text: 'römische Zahlen' });
  checks.push({ ok: romanName('3') === 'III' && romanName("12'") === "XII'" && romanName('K3') === 'K3' && romanName('0') === '0' && romanName('1000') === '1000', text: 'reine Zahlen als Knotennamen werden römisch (3 → III, 12′ → XII′), andere Namen nicht' });
  {
    const m = { nodes: [{ id: 0, name: '1' }, { id: 1, name: '2' }, { id: 2, name: '' }, { id: 3, name: 'A' }, { id: 4, name: 'IV' }, { id: 5, name: '4' }] };
    const shown = m.nodes.map((n) => nodeLabel(m, n.id, { roman: true })).join(',');
    const plain = m.nodes.map((n) => nodeLabel(m, n.id)).join(',');
    checks.push({ ok: shown === 'I,II,III,A,IV,4' && plain === '1,2,3,A,IV,4', text: `Knoten römisch auch bei Zahlennamen, ausdrücklich „IV“ hat Vorrang (${shown})` });
  }
  checks.push({ ok: normAngle(-90) === 270 && normAngle(450) === 90 && normAngle(359.9999999999) === 0, text: 'Winkel auf 0 … 360°' });
  const down = loadComponents({ F: 10, angle: 270 });
  checks.push({ ok: down.fx === 0 && down.fz === -10, text: 'Last nach unten exakt (0; −10)' });
  checks.push({ ok: texLabel('O1') === 'O_{1}' && texLabel("D1'") === "D_{1}'" && texLabel('130') === 'S_{130}' && texLabel('V12') === 'V_{12}', text: 'Stabnamen für Formeln (O_{1}, D_{1}′, S_{130})' });
  const ex = EXAMPLES.find((e) => e.id === 'trapez');
  const letters = supportLetters(ex.model);
  const left = ex.model.supports.findIndex((s) => ex.model.nodes.find((n) => n.id === s.node).x === 0);
  checks.push({ ok: letters[left] === 'A' && letters.includes('B'), text: 'Lager A links, B rechts' });
  const dirty = sanitizeModel({ title: 5, nodes: [{ id: 0, x: 0, z: 0 }, { id: 0, x: 1, z: 1 }, { id: 1, x: 'a', z: 0 }, { id: 2, x: 2, z: 0, name: 'Knoten2' }], bars: [{ id: 0, a: 0, b: 2 }, { id: 1, a: 0, b: 9 }], supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 0, kind: 'los', side: 'unten' }, { node: 2, kind: 'x', side: 'unten' }], loads: [{ id: 0, node: 2, F: 5, angle: -90 }] });
  checks.push({ ok: dirty.nodes.length === 2 && dirty.bars.length === 1 && dirty.supports.length === 1 && dirty.loads[0].angle === 270 && dirty.title === '', text: 'sanitizeModel nimmt nur gültige Einträge' });
  checks.push({ ok: sanitizeModel(null) === null && sanitizeModel([]) === null && sanitizeModel({ nodes: 1 }) === null, text: 'sanitizeModel lehnt Unsinn ab' });
  return { title: 'Datenmodell', checks };
}

export function testGroups() {
  return [modelGroup(), exampleGroup(), statusGroup(), randomGroup(), fileGroup()];
}
