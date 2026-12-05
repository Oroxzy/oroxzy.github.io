// Tests Oberflächenlogik ohne DOM: Rückgängig, Ziehen, Zuletzt
import { HistoryStack } from './history.js';
import { lengthFromDrag, angleFromDrag, nearestChoice } from './sketch.js';
import { applyLegLength, applyBendAngle } from './editor.js';
import { addRecent, RECENT_MAX, unsavedRecent, pruneHandles, saveWork, kvSet, storageLost } from './storage.js';
import { templateById, toSchenkel, defaultParams } from './shapes.js';

export async function testGroups() {
  const checks = [];
  const h = new HistoryStack();
  h.reset('a');
  h.record('b', null, 1000);
  h.record('c', 'stk', 5000);
  h.record('d', 'stk', 6000); // gleiches Feld innert 4 s: ein Schritt
  checks.push({ ok: h.undo() === 'b' && h.undo() === 'a' && !h.canUndo, text: 'Rückgängig: Tippen im selben Feld wird ein Schritt' });
  checks.push({ ok: h.redo() === 'b' && h.redo() === 'd' && !h.canRedo, text: 'Wiederholen' });
  h.record('e', null, 20000);
  h.record('f', 'drag', 20100); // schnelles Ziehen: zusammengefasst
  h.record('g', 'drag', 20200);
  checks.push({ ok: h.undo() === 'd', text: 'Ziehen in kurzen Abständen ergibt einen Schritt' });

  checks.push({ ok: lengthFromDrag(1000, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 234, y: 50 }) === 1230, text: 'Länge ziehen: nur die Richtung des Schenkels zählt, auf 1 cm gerundet' });
  checks.push({ ok: lengthFromDrag(1000, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 234, y: 0 }, { step: 50 }) === 1250, text: 'mit Umschalt auf 5 cm' });
  checks.push({ ok: lengthFromDrag(100, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: -500, y: 0 }) === 10, text: 'nicht kürzer als 1 cm' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -100 }) === 90, text: 'Winkel: nach unten gezogen = +90° (Uhrzeigersinn)' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 100 }) === -90, text: 'nach oben = −90°' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: -48 }) === 30, text: 'rastet auf 15° ein (25.6° → 30°)' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: -48 }, { step: 1 }) === 26, text: 'mit Alt frei in 1°' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -100, y: 0.001 }) === 180, text: 'zurück = 180°, nie −180°' });
  checks.push({ ok: nearestChoice(150, [90, 135, 180]) === 135 && nearestChoice(170, [90, 135, 180]) === 180, text: 'Hakenwinkel: nächster erlaubter Wert' });

  const b = templateById('buegel135');
  const form = { vorlage: b.id, params: defaultParams(b), schenkel: toSchenkel(b, defaultParams(b)) };
  const f1 = applyLegLength(form, 3, 350);
  checks.push({ ok: f1.vorlage === 'buegel135' && f1.params.A === 350 && f1.schenkel[1].L === 350 && f1.schenkel[3].L === 350, text: 'Bügel: Breite ziehen ändert beide Breiten, Vorlage bleibt' });
  const f2 = applyBendAngle(form, 1, 60);
  checks.push({ ok: f2.vorlage === null && f2.schenkel[1].A === 60, text: 'fester Winkel gezogen: wird freie Form' });
  const k = templateById('kroepfung');
  const kf = { vorlage: k.id, params: defaultParams(k), schenkel: toSchenkel(k, defaultParams(k)) };
  const f3 = applyBendAngle(kf, 0, -30);
  checks.push({ ok: f3.vorlage === 'kroepfung' && f3.params.α === 30 && f3.schenkel[1].A === 30, text: 'Kröpfung: Winkel-Parameter folgt mit Vorzeichen' });
  const hk = templateById('haken1');
  const hf = { vorlage: hk.id, params: defaultParams(hk), schenkel: toSchenkel(hk, defaultParams(hk)) };
  checks.push({ ok: applyBendAngle(hf, 0, 150).params.α === 135, text: 'Endhaken: 150° → 135° (erlaubte Werte)' });

  const hook = templateById('buegel135');
  const hf2 = { vorlage: hook.id, params: { ...defaultParams(hook), H: 60 }, schenkel: toSchenkel(hook, { ...defaultParams(hook), H: 60 }) };
  const fixed = applyLegLength(hf2, 0, 100);
  checks.push({ ok: fixed.vorlage === 'buegel135' && fixed.schenkel[0].L === 100 && fixed.schenkel[5].L === 100, text: 'Doppelklick-Korrektur am Bügel: beide Haken auf das Mindestmass (gleicher Parameter H)' });
  let list = [];
  for (let i = 0; i < RECENT_MAX + 2; i++) list = addRecent(list, { key: `k${i}`, title: `L${i}`, savedClean: true });
  checks.push({ ok: list.length === RECENT_MAX && list[0].key === `k${RECENT_MAX + 1}`, text: `Zuletzt: höchstens ${RECENT_MAX} gesicherte, neuster vorne` });
  list = addRecent(list, { key: 'k3', title: 'neu', savedClean: true });
  checks.push({ ok: list[0].title === 'neu' && list.filter((e) => e.key === 'k3').length === 1, text: 'Zuletzt: dieselbe Liste ersetzt ihren alten Eintrag' });
  return [{ title: 'Oberflächenlogik', checks }, await storageChecks()];
}

// Speicher im Browser: nichts Ungesichertes fällt still weg (Prüfrunde 5.12.2026)
async function storageChecks() {
  const checks = [];
  let list = [];
  for (let i = 0; i < RECENT_MAX + 3; i++) list = addRecent(list, { key: `u${i}`, title: `U${i}` });
  checks.push({ ok: list.length === RECENT_MAX + 3 && unsavedRecent(list) === RECENT_MAX + 3, text: 'Zuletzt: ungesicherte Projekte fallen nie weg, auch über die Grenze hinaus' });
  let mixed = [];
  mixed = addRecent(mixed, { key: 's-alt', savedClean: true });
  for (let i = 0; i < RECENT_MAX; i++) mixed = addRecent(mixed, { key: `u${i}` });
  checks.push({ ok: mixed.length === RECENT_MAX && !mixed.some((e) => e.key === 's-alt') && unsavedRecent(mixed) === RECENT_MAX, text: 'Zuletzt: ist die Liste voll, fällt zuerst das gesicherte Projekt' });

  const map = {};
  for (let i = 0; i < 40; i++) map[`p${i}`] = { at: i };
  const pruned = pruneHandles(map, new Set(['p0', 'p1']), 30);
  checks.push({ ok: Object.keys(pruned).length === 32 && pruned.p0 && pruned.p1 && pruned.p39 && !pruned.p2 && map.p2, text: 'Datei-Verweise: offenes Projekt und «Zuletzt» behalten ihren, sonst die 30 neusten (Eingabe unverändert)' });

  // nur ohne IndexedDB (Node): im Browser (tests.html) schrieben diese Prüfungen in die echte Arbeit unter «arbeit»
  if (typeof indexedDB !== 'undefined') return { title: 'Speicher im Browser', checks };
  // saveWork rechnet dann im Arbeitsspeicher, meldet aber ok = false (nicht dauerhaft gesichert)
  const proj = (id, objekt) => ({ format: 'eisenlister', v: 1, projekt: { id, objekt, listen: [{ listeNr: 'L-1', positionen: [] }] } });
  const toEntry = (w) => ({ key: w.model.projekt.id, title: w.model.projekt.objekt, model: w.model, savedClean: false });
  const a = await saveWork({ model: proj('tab-a', 'Projekt A') }, toEntry);
  const a2 = await saveWork({ model: proj('tab-a', 'Projekt A, geändert') }, toEntry);
  const b = await saveWork({ model: proj('tab-b', 'Projekt B') }, toEntry);
  checks.push({ ok: a.recent === null && a2.recent === null, text: 'Autosave: dasselbe Projekt verdrängt nichts' });
  checks.push({ ok: Array.isArray(b.recent) && b.recent[0].key === 'tab-a' && b.recent[0].title === 'Projekt A, geändert', text: 'Autosave: ein anderes Projekt (zweiter Tab) schiebt den letzten Stand des ersten nach «Zuletzt»' });
  const c = await saveWork({ model: proj('tab-c', 'Projekt C') }, () => null);
  checks.push({ ok: c.recent === null, text: 'Autosave: nichts zu retten (eigener Tab, leeres Projekt) – «Zuletzt» bleibt, wie es ist' });
  checks.push({ ok: a.ok === false && (await kvSet('test-x', 1)) === false && !storageLost(), text: 'Ohne Datenbank meldet die Sicherung false (die App warnt) statt still true' });
  return { title: 'Speicher im Browser', checks };
}
