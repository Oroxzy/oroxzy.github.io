// Tests Zusammenführen zweier Stände (merge.js): je Liste, Projektkopf je Feld, Konflikte mit Wahl
import { createModel, createListe, sanitizeModel } from './model.js';
import { mergeProject, withoutKept, standHash, shiftBasis, keptName } from './merge.js';
import { serializeModel, parseFile } from './files.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

function base() {
  const m = createModel();
  m.projekt.objekt = 'MFH Sonnenhalde';
  m.projekt.adresse = 'Hangweg 3';
  m.projekt.listen = [
    createListe({ listeNr: 'B-001', bauteil: 'Bodenplatte' }),
    createListe({ listeNr: 'B-002', bauteil: 'Wände UG' }),
    createListe({ listeNr: 'B-003', bauteil: 'Decke' }),
  ];
  m.projekt.listen.forEach((l, i) => { l.id = `L${i + 1}`; });
  return sanitizeModel(m);
}
const list = (model, id) => model.projekt.listen.find((l) => l.id === id);

export function testGroups() {
  const checks = [];
  const b = base();

  // nur dort geändert → übernommen; nur hier geändert → bleibt
  const mine = clone(b);
  list(mine, 'L1').bemerkung = 'hier';
  const theirs = clone(b);
  list(theirs, 'L2').bemerkung = 'dort';
  let r = mergeProject(b, mine, theirs);
  checks.push({ ok: !r.conflicts.length && list(r.model, 'L1').bemerkung === 'hier' && list(r.model, 'L2').bemerkung === 'dort' && r.fromTheirs.length === 1 && r.fromTheirs[0].what === 'geaendert' && r.fromTheirs[0].title === 'B-002 · Wände UG' && r.changed, text: 'Verschiedene Listen geändert: beide Änderungen kommen zusammen' });

  // gleiche Liste beidseitig geändert → Konflikt, ohne Wahl beide behalten
  const m2 = clone(b);
  list(m2, 'L3').bemerkung = 'hier';
  const t2 = clone(b);
  list(t2, 'L3').bemerkung = 'dort';
  r = mergeProject(b, m2, t2, { von: 'MK' });
  const kept = r.model.projekt.listen;
  checks.push({ ok: r.conflicts.length === 1 && r.conflicts[0].kind === 'beide' && kept.length === 4 && list(r.model, 'L3').bemerkung === 'hier' && kept[3].bemerkung === 'dort' && kept[3].id !== 'L3' && kept[3].bauteil === 'Decke (Stand von MK)', text: 'Dieselbe Liste beidseitig geändert: ohne Wahl bleiben beide (die von dort als eigene Liste)' });
  r = mergeProject(b, m2, t2, { choices: { L3: 'theirs' } });
  checks.push({ ok: r.model.projekt.listen.length === 3 && list(r.model, 'L3').bemerkung === 'dort', text: 'Wahl «Ihre»: Liste von dort ersetzt die eigene' });
  r = mergeProject(b, m2, t2, { choices: { L3: 'mine' } });
  checks.push({ ok: r.model.projekt.listen.length === 3 && list(r.model, 'L3').bemerkung === 'hier', text: 'Wahl «Meine»: eigene Liste bleibt' });

  // neu angelegt dort / gelöscht dort
  const t3 = clone(b);
  const neu = createListe({ listeNr: 'B-004', bauteil: 'Treppe' });
  neu.id = 'L4';
  t3.projekt.listen.splice(2, 0, neu); // nach B-002
  t3.projekt.listen = t3.projekt.listen.filter((l) => l.id !== 'L1');
  r = mergeProject(b, clone(b), t3);
  const ids = r.model.projekt.listen.map((l) => l.id);
  checks.push({ ok: !r.conflicts.length && ids.join() === 'L2,L4,L3' && r.fromTheirs.map((x) => x.what).sort().join() === 'geloescht,neu', text: 'Dort neu angelegte Liste kommt an ihre Stelle, dort gelöschte (hier unverändert) fällt weg' });

  // dort gelöscht, hier geändert → Konflikt, ohne Wahl bleibt sie
  const m4 = clone(b);
  list(m4, 'L1').bemerkung = 'hier geändert';
  r = mergeProject(b, m4, t3);
  checks.push({ ok: r.conflicts.some((c) => c.id === 'L1' && c.kind === 'geloescht-dort') && list(r.model, 'L1') && list(r.model, 'L4'), text: 'Dort gelöscht, hier geändert: Konflikt, die geänderte Liste bleibt' });
  // hier gelöscht, dort geändert → Konflikt, ohne Wahl kommt sie zurück
  const m5 = clone(b);
  m5.projekt.listen = m5.projekt.listen.filter((l) => l.id !== 'L2');
  const t5 = clone(b);
  list(t5, 'L2').bemerkung = 'dort geändert';
  r = mergeProject(b, m5, t5);
  checks.push({ ok: r.conflicts.some((c) => c.id === 'L2' && c.kind === 'geloescht-hier') && list(r.model, 'L2').bemerkung === 'dort geändert', text: 'Hier gelöscht, dort geändert: Konflikt, die Liste von dort kommt zurück' });
  r = mergeProject(b, m5, t5, { choices: { L2: 'mine' } });
  checks.push({ ok: !list(r.model, 'L2'), text: 'Wahl «Meine» beim Löschen: bleibt gelöscht' });

  // Projektkopf je Feld
  const m6 = clone(b);
  m6.projekt.objekt = 'MFH Sonnenhalde Ost';
  const t6 = clone(b);
  t6.projekt.adresse = 'Hangweg 5';
  r = mergeProject(b, m6, t6);
  checks.push({ ok: r.model.projekt.objekt === 'MFH Sonnenhalde Ost' && r.model.projekt.adresse === 'Hangweg 5' && !r.headKept.length && r.headFromTheirs.join() === 'adresse', text: 'Projektkopf: verschiedene Felder geändert – beide gelten' });
  t6.projekt.objekt = 'MFH Sonnenhalde West';
  r = mergeProject(b, m6, t6);
  checks.push({ ok: r.model.projekt.objekt === 'MFH Sonnenhalde Ost' && r.headKept.includes('objekt'), text: 'Projektkopf: dasselbe Feld beidseitig geändert – der Wert von hier gilt und wird gemeldet' });

  // ohne Basis: verschiedene Listen = Konflikt, nichts geht verloren
  r = mergeProject(null, m2, t2);
  checks.push({ ok: r.conflicts.length === 1 && r.model.projekt.listen.length === 4, text: 'Ohne Basis (Datei vor dem Team-Ordner geöffnet): Unterschiede als Konflikt, beide bleiben' });
  // Konfliktkopie ins Original: ohne Basis; «Beide behalten» nennt die Herkunft, nur dort vorhandene Listen kommen dazu
  const cm = clone(m2);
  const ct = clone(t2);
  ct.projekt.listen.push(createListe({ listeNr: 'B-009', bauteil: 'Nur in der Kopie' }));
  ct.projekt.adresse = 'Andere Adresse';
  r = mergeProject(null, cm, ct, { herkunft: 'Stand aus der Kopie' });
  const dup = r.model.projekt.listen.filter((l) => l.bauteil.endsWith(' (Stand aus der Kopie)'));
  checks.push({
    ok: r.conflicts.length === 1 && r.conflicts[0].kind === 'beide' && dup.length === 1 && r.model.projekt.listen.some((l) => l.bauteil === 'Nur in der Kopie') && r.fromTheirs.some((x) => x.what === 'neu') && r.headKept.includes('adresse') && r.model.projekt.adresse === cm.projekt.adresse,
    text: 'Konfliktkopie: verschiedene Liste fragt (beide behalten heisst «… (Stand aus der Kopie)»), Liste nur in der Kopie kommt dazu, im Kopf gilt das Original',
  });
  const once = mergeProject(null, cm, ct, { herkunft: 'Stand aus der Kopie', choices: { [r.conflicts[0].id]: 'both' } }).model;
  const twice = mergeProject(null, once, withoutKept(once, ct, 'Stand aus der Kopie'), { herkunft: 'Stand aus der Kopie' });
  const plain = mergeProject(null, cm, withoutKept(cm, ct, 'Stand aus der Kopie'), { herkunft: 'Stand aus der Kopie' });
  checks.push({
    ok: !twice.changed && !twice.conflicts.length && twice.model.projekt.listen.length === once.projekt.listen.length && plain.conflicts.length === 1,
    text: 'Konfliktkopie zweimal zusammengeführt: keine neue Frage und keine zweite Doppelliste (beim ersten Mal wird gefragt)',
  });
  r = mergeProject(b, clone(b), clone(b));
  checks.push({ ok: !r.changed && !r.conflicts.length && !r.fromTheirs.length && r.model.projekt.id === b.projekt.id, text: 'Gleiche Stände: nichts zu tun, id bleibt' });

  // ---------- Prüfrunde 5: Abstammung, Rückgängig, Konfliktkopien ----------
  // Abdruck: der geschriebene und der wieder gelesene Stand geben denselben (die Kette in der Datei passt dazu)
  const bJson = JSON.stringify(b);
  const text = serializeModel(b, { gespeichert: '2026-12-05T10:00:00.000Z', von: 'LB', kette: [standHash(bJson), 'abcd1234'] });
  const back = parseFile(text, 'MFH.eisenliste');
  checks.push({
    ok: standHash(JSON.stringify(back.model)) === standHash(bJson) && back.meta.kette.join() === `${standHash(bJson)},abcd1234` && standHash(JSON.stringify(mine)) !== standHash(bJson) && standHash('kein JSON') === '',
    text: 'Abstammung: geschriebener und gelesener Stand haben denselben Abdruck, die Kette kommt aus der Datei zurück',
  });

  // Strg+Z über eine gespeicherte Zusammenführung: was man selbst zurücknimmt, bleibt zurückgenommen; die Liste der
  // Kollegin kommt beim nächsten Speichern wieder (Ablauf A)
  const B = clone(b);
  const A = clone(b);
  const neuL = createListe({ listeNr: 'B-010', bauteil: 'Neu von MK' });
  neuL.id = 'L10';
  A.projekt.listen.push(neuL);
  const C = clone(A); // zusammengeführt und gespeichert: eigene Änderung an L1 und die neue Liste
  list(C, 'L1').bemerkung = 'Tippfehler 50';
  const undone = shiftBasis(JSON.stringify(C), JSON.stringify(B), JSON.stringify(A), 'before');
  const ub = JSON.parse(undone);
  const mineUndone = clone(b); // Strg+Z ×2: eigene Änderung und Zusammenführung zurück
  r = mergeProject(ub, mineUndone, C);
  checks.push({
    ok: list(ub, 'L1').bemerkung === 'Tippfehler 50' && !list(ub, 'L10') && !r.conflicts.length && list(r.model, 'L1').bemerkung === '' && Boolean(list(r.model, 'L10')),
    text: 'Rückgängig über die Zusammenführung: eigene Rücknahme kommt in die Datei, die neue Liste von dort wieder dazu',
  });
  const redone = JSON.parse(shiftBasis(undone, JSON.stringify(B), JSON.stringify(A), 'after'));
  checks.push({
    ok: JSON.stringify(redone) === JSON.stringify(sanitizeModel(C)) && shiftBasis('X', 'gleich', 'gleich') === 'X' && shiftBasis(JSON.stringify(C), null, JSON.stringify(A)) === 'null' && shiftBasis(undone, null, JSON.stringify(A), 'after') === JSON.stringify(A),
    text: 'Wiederholen stellt die Basis wieder her; Konfliktkopie (vorher = nachher) lässt sie stehen; ohne Basis davor: «null»',
  });

  // Konfliktkopie: Liste ohne Bauteil, Bauteil schon mit «(Stand aus der Kopie)», behaltene Liste danach angefasst
  const H = 'Stand aus der Kopie';
  const orig = clone(b);
  orig.projekt.listen.push(Object.assign(createListe({ listeNr: '101', bauteil: '' }), { id: 'L5' }));
  orig.projekt.listen.push(Object.assign(createListe({ listeNr: '102', bauteil: 'Decke (Stand aus der Kopie)' }), { id: 'L6' }));
  const cop = clone(orig);
  list(cop, 'L5').bemerkung = 'Kopie 5';
  list(cop, 'L6').bemerkung = 'Kopie 6';
  const both = (m, t) => { const x = mergeProject(null, m, t, { herkunft: H }); return mergeProject(null, m, t, { herkunft: H, choices: Object.fromEntries(x.conflicts.map((c) => [c.id, 'both'])) }); };
  const first = both(orig, withoutKept(orig, cop, H));
  const names = first.model.projekt.listen.map((l) => l.bauteil);
  const again = mergeProject(null, first.model, withoutKept(first.model, cop, H), { herkunft: H });
  checks.push({
    ok: first.conflicts.length === 2 && names.includes('101 (Stand aus der Kopie)') && names.includes('Decke (Stand aus der Kopie) (Stand aus der Kopie)') && !again.changed && !again.conflicts.length,
    text: 'Konfliktkopie nochmals zusammengeführt: Liste ohne Bauteil und Bauteil mit Zusatz werden nicht wieder gefragt',
  });
  const touched = sanitizeModel(clone(first.model));
  const kept5 = touched.projekt.listen.find((l) => l.bauteil === keptName(list(cop, 'L5'), H));
  kept5.status = 'abgegeben';
  kept5.abgegebenAm = '2026-12-05';
  kept5.listeNr = '101a';
  touched.projekt.listen = touched.projekt.listen.filter((l) => l.id !== 'L6'); // Original gelöscht, Kopie behalten
  const third = mergeProject(null, touched, withoutKept(touched, cop, H), { herkunft: H });
  checks.push({
    ok: !third.conflicts.length && !third.changed && third.model.projekt.listen.length === touched.projekt.listen.length,
    text: 'Behaltene Liste abgegeben und umnummeriert, Original gelöscht: nochmals zusammenführen fragt nicht und legt nichts dazu',
  });
  return [{ title: 'Zusammenführen (Team-Ordner)', checks }];
}
