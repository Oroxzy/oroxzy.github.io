// Tests Zusammenführen zweier Stände (merge.js): je Liste, Projektkopf je Feld, Konflikte mit Wahl
import { createModel, createListe, sanitizeModel } from './model.js';
import { mergeProject, withoutKept } from './merge.js';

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
  return [{ title: 'Zusammenführen (Team-Ordner)', checks }];
}
