// Zwei Stände desselben Projekts zusammenführen (ohne DOM), für den Team-Ordner: Beim Speichern steht in der Datei
// inzwischen ein Stand von jemand anderem (theirs). basis = Stand beim Öffnen bzw. letzten Speichern (gemeinsamer
// Ursprung), mine = Stand hier. Zusammengeführt wird je Liste (nach id), der Projektkopf je Feld:
//   - nur eine Seite hat die Liste geändert, neu angelegt oder gelöscht → diese Seite gilt
//   - beide haben dieselbe Liste geändert → Konflikt; Wahl 'mine', 'theirs' oder 'both' (beide behalten: die Liste
//     von dort kommt als eigene Liste dazu, «… (Stand von MK)», mit herkunft «… (<herkunft>)»). Ohne Wahl: 'both' –
//     es geht nie etwas verloren.
//   - eine Seite hat gelöscht, die andere geändert → Konflikt; ohne Wahl bleibt die geänderte Liste
//   - Kopffeld auf beiden Seiten verschieden geändert → der Wert von hier gilt (wird gemeldet)
// Ohne basis (Datei vor dieser Fassung geöffnet) gilt jede Liste, die verschieden ist, als Konflikt.
// Der Status einer Liste (status, abgegebenAm, abgabeStand) ist dabei kein Inhalt: «MK markiert ab, LB ändert eine
// Position» gibt keinen Konflikt. Er wird danach für sich bestimmt: geändert hat ihn nur eine Seite → diese Seite;
// beide → «abgegeben» mit dem späteren Datum (what: 'status' in fromTheirs, wenn er von dort kommt).
import { sanitizeModel, newId, MAX_LISTEN } from './model.js';
import { contentStamp, textHash } from './revision.js';

const key = (x) => JSON.stringify(x);
const STATUS_FIELDS = ['status', 'abgegebenAm', 'abgabeStand'];
const statusOf = (l) => ({ status: l.status || '', abgegebenAm: l.abgegebenAm || '', abgabeStand: l.abgabeStand || '' });
// Inhalt einer Liste ohne Status
const content = (l) => {
  const out = { ...l };
  for (const f of STATUS_FIELDS) delete out[f];
  return key(out);
};

// Status einer Liste, die es auf beiden Seiten gibt: { value, from: 'mine' | 'theirs' }
function pickStatus(lb, lm, lt) {
  const sb = lb ? key(statusOf(lb)) : null;
  const sm = statusOf(lm);
  const st = statusOf(lt);
  if (key(sm) === key(st)) return { value: sm, from: 'mine' };
  if (sb !== null && key(sm) === sb) return { value: st, from: 'theirs' };
  if (sb !== null && key(st) === sb) return { value: sm, from: 'mine' };
  // beide geändert (oder ohne Basis): abgegeben vor in Arbeit, sonst das spätere Abgabedatum
  if (sm.status !== st.status) return sm.status === 'abgegeben' ? { value: sm, from: 'mine' } : { value: st, from: 'theirs' };
  return st.abgegebenAm > sm.abgegebenAm ? { value: st, from: 'theirs' } : { value: sm, from: 'mine' };
}
// Name der Liste von dort, wenn beide behalten werden: «Decke (Stand von MK)»
export const keptName = (l, who) => `${l.bauteil || l.listeNr || 'Liste'} (${who})`.slice(0, 200);

// Konfliktkopie nochmals zusammenführen: Listen der Kopie, die hier schon als «… (<herkunft>)» daneben stehen (gleicher
// Name wie beim ersten Mal, gleicher Inhalt – Status und Listen-Nr. zählen nicht, die ändert man danach gern), gelten
// als übernommen – sonst käme bei jedem Mal eine weitere Doppelliste dazu. Steht die Liste mit derselben id hier noch,
// gilt dort ihr Stand von hier; gibt es sie hier nicht mehr, fällt sie weg (sonst käme sie als «neu» wieder)
export function withoutKept(mine, theirs, herkunft) {
  const norm = (l) => {
    const out = { ...l, id: '', bauteil: '', listeNr: '' };
    for (const f of STATUS_FIELDS) delete out[f];
    return key(out);
  };
  const kept = new Map();
  for (const l of mine.projekt.listen) {
    const n = String(l.bauteil || '');
    if (!kept.has(n)) kept.set(n, new Set());
    kept.get(n).add(norm(l));
  }
  const byId = new Map(mine.projekt.listen.map((l) => [l.id, l]));
  const listen = [];
  let same = true;
  for (const l of theirs.projekt.listen) {
    const k = kept.get(keptName(l, herkunft));
    if (!k || !k.has(norm(l))) { listen.push(l); continue; }
    same = false;
    if (byId.has(l.id)) listen.push(byId.get(l.id));
  }
  return same ? theirs : { ...theirs, projekt: { ...theirs.projekt, listen } };
}

// Fingerabdruck eines Stands (JSON des Modells) für die Abstammung in der Datei (meta.kette); bereinigt, damit der
// gelesene und der geschriebene Text denselben Abdruck geben
export function standHash(json) {
  try { return textHash(key(sanitizeModel(typeof json === 'string' ? JSON.parse(json) : json))); } catch { return ''; }
}

// Basis nach Rückgängig (toward 'before') bzw. Wiederholen ('after') über eine Zusammenführung. before = Basis davor,
// after = der damals gelesene Dateistand. Was dort geändert war (Listen und Kopffelder, die in after anders sind als in
// before), kommt aus before bzw. after; alles andere bleibt wie in der jetzigen Basis cur – dort steht auch, was dieser
// Tab nach der Zusammenführung selbst in die Datei geschrieben hat. So kommen beim nächsten Speichern nur die
// Änderungen der anderen wieder, nicht die eigenen, die man eben zurückgenommen hat. Ohne Basis davor: 'null'.
// before === after (Konfliktkopie: von dort kam nichts): die Basis bleibt.
export function shiftBasis(cur, before, after, toward = 'before') {
  if (before === after) return cur;
  const parse = (j) => { try { const m = typeof j === 'string' && j !== 'null' ? JSON.parse(j) : null; return m && m.projekt ? sanitizeModel(m) : null; } catch { return null; } };
  const B = parse(before);
  const A = parse(after);
  const C = parse(cur);
  if (!B || !A) return toward === 'before' ? (before === null ? 'null' : before) : after;
  if (!C) return toward === 'before' ? before : after;
  const src = toward === 'before' ? B : A;
  const lists = (m) => new Map(m.projekt.listen.map((l) => [l.id, l]));
  const LB = lists(B);
  const LA = lists(A);
  const LC = lists(C);
  const LS = toward === 'before' ? LB : LA;
  const changed = (id) => key(LB.get(id)) !== key(LA.get(id));
  const listen = [];
  const seen = new Set();
  for (const l of [...C.projekt.listen, ...src.projekt.listen]) {
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    const pick = changed(l.id) ? LS.get(l.id) : LC.get(l.id);
    if (pick) listen.push(pick);
  }
  const head = { ...C.projekt };
  for (const f of new Set([...Object.keys(B.projekt), ...Object.keys(A.projekt)])) {
    if (f === 'id' || f === 'listen') continue;
    if (key(B.projekt[f]) !== key(A.projekt[f])) head[f] = src.projekt[f];
  }
  return key(sanitizeModel({ ...C, projekt: { ...head, id: C.projekt.id, listen } }));
}

const listTitle = (l, i) => [l.listeNr || `Liste ${i + 1}`, l.bauteil].filter(Boolean).join(' · ');

// Ergebnis { model, conflicts, fromTheirs, headFromTheirs, headKept, changed, overflow } (overflow: zusammen zu viele Listen)
//   conflicts: [{ id, kind: 'beide' | 'geloescht-dort' | 'geloescht-hier', title }] (mit der Wahl aus choices)
//   fromTheirs: Listen, die von dort übernommen wurden: [{ title, what: 'geaendert' | 'neu' | 'geloescht' }]
//   headFromTheirs: Kopffelder, die von dort kommen; headKept: Kopffelder, bei denen beide geändert haben (hier gilt)
// Listen, die ein Zusammenführen neu angelegt hat («… (Stand von …)»: weder hier noch in der Datei) – ids
export function neueKopien(mine, fileJson, merged) {
  const hier = new Set(sanitizeModel(mine).projekt.listen.map((l) => l.id));
  let dort = new Set();
  try { dort = new Set(sanitizeModel(JSON.parse(fileJson)).projekt.listen.map((l) => l.id)); } catch { /* keine Datei */ }
  return sanitizeModel(merged).projekt.listen.map((l) => l.id).filter((x) => !hier.has(x) && !dort.has(x));
}

// Strg+Z über ein Zusammenführen ({ before, after, kopien } aus dem Verlauf): Basis zurück (shiftBasis) und – wenn von
// dort etwas kam – ohne die Listen, die es als Kopie neu angelegt hat. So kommen sie beim nächsten Speichern aus der
// Datei wieder dazu, statt als «hier gelöscht» still aus der Datei zu fallen (Gesamtprüfung 26.12.2026, D-1). Bei
// before === after (Konfliktkopie zusammengeführt) gilt «zurückgenommen – auch in der Datei»: dort bleiben sie.
export function basisZurueck(cur, entry) {
  const b = shiftBasis(cur, entry.before, entry.after, 'before');
  if (entry.before === entry.after || !entry.kopien || !entry.kopien.length) return b;
  try {
    const x = JSON.parse(b);
    if (!x || !x.projekt || !Array.isArray(x.projekt.listen)) return b;
    const weg = new Set(entry.kopien);
    x.projekt.listen = x.projekt.listen.filter((l) => !weg.has(l && l.id));
    return key(x);
  } catch {
    return b;
  }
}

export function mergeProject(basis, mine, theirs, { choices = {}, von = '', herkunft = '' } = {}) {
  const b = basis ? sanitizeModel(basis) : null;
  const m = sanitizeModel(mine);
  const t = sanitizeModel(theirs);
  const B = new Map((b ? b.projekt.listen : []).map((l) => [l.id, l]));
  const M = new Map(m.projekt.listen.map((l) => [l.id, l]));
  const T = new Map(t.projekt.listen.map((l) => [l.id, l]));
  const conflicts = [];
  const fromTheirs = [];
  const decided = new Map(); // id → [Listen] an der Stelle dieser id
  const titleOf = (l) => listTitle(l, Math.max(0, [...M.keys(), ...T.keys()].indexOf(l.id)));

  for (const id of new Set([...M.keys(), ...T.keys()])) {
    const lb = B.get(id);
    const lm = M.get(id);
    const lt = T.get(id);
    if (lm && lt) {
      // Inhalt (ohne Status) entscheiden, danach den Status für sich
      const st = pickStatus(lb, lm, lt);
      // beide abgegeben: es gilt der Stempel, der zum zusammengeführten Inhalt passt (das Datum bleibt das spätere) –
      // sonst hiesse die Liste «seither geändert», obwohl eine der Abgaben genau diesen Inhalt deckt
      const withStatus = (l) => {
        const out = { ...l, ...st.value };
        if (out.status !== 'abgegeben' || lm.status !== 'abgegeben' || lt.status !== 'abgegeben') return out;
        const stamp = contentStamp(out);
        if (out.abgabeStand !== stamp && (lm.abgabeStand === stamp || lt.abgabeStand === stamp)) out.abgabeStand = stamp;
        return out;
      };
      let contentFrom = 'mine';
      if (content(lm) === content(lt)) decided.set(id, [withStatus(lm)]);
      else {
        const mChanged = !lb || content(lm) !== content(lb);
        const tChanged = !lb || content(lt) !== content(lb);
        if (!tChanged) decided.set(id, [withStatus(lm)]);
        else if (!mChanged) { decided.set(id, [withStatus(lt)]); contentFrom = 'theirs'; fromTheirs.push({ title: titleOf(lt), what: 'geaendert' }); }
        else {
          const choice = (Object.prototype.hasOwnProperty.call(choices, id) && choices[id]) || 'both';
          conflicts.push({ id, kind: 'beide', title: titleOf(lm), choice });
          if (choice === 'mine') decided.set(id, [withStatus(lm)]);
          else if (choice === 'theirs') { decided.set(id, [withStatus(lt)]); contentFrom = 'theirs'; }
          else {
            const copy = JSON.parse(JSON.stringify(lt));
            copy.id = newId();
            copy.bauteil = keptName(lt, herkunft || (von ? `Stand von ${von}` : 'Stand aus der Datei'));
            // beide behalten: jede Fassung mit ihrem eigenen Status
            decided.set(id, [lm, copy]);
            contentFrom = 'both';
          }
        }
      }
      if (st.from === 'theirs' && contentFrom === 'mine' && key(statusOf(lm)) !== key(st.value)) fromTheirs.push({ title: titleOf(lt), what: 'status' });
    } else if (lm) {
      // dort fehlt sie: dort gelöscht (war in der Basis) oder hier neu
      if (!lb) { decided.set(id, [lm]); continue; }
      if (key(lm) === key(lb)) { decided.set(id, []); fromTheirs.push({ title: titleOf(lm), what: 'geloescht' }); continue; }
      const choice = (Object.prototype.hasOwnProperty.call(choices, id) && choices[id]) || 'mine';
      conflicts.push({ id, kind: 'geloescht-dort', title: titleOf(lm), choice });
      decided.set(id, choice === 'theirs' ? [] : [lm]);
    } else {
      // hier fehlt sie: hier gelöscht (war in der Basis) oder dort neu
      if (!lb) { decided.set(id, [lt]); fromTheirs.push({ title: titleOf(lt), what: 'neu' }); continue; }
      if (key(lt) === key(lb)) { decided.set(id, []); continue; }
      const choice = (Object.prototype.hasOwnProperty.call(choices, id) && choices[id]) || 'theirs';
      conflicts.push({ id, kind: 'geloescht-hier', title: titleOf(lt), choice });
      decided.set(id, choice === 'mine' ? [] : [lt]);
    }
  }

  // Reihenfolge: wie hier; Listen, die es nur dort gibt, nach ihrem Vorgänger von dort (sonst ans Ende)
  const listen = [];
  for (const l of m.projekt.listen) listen.push(...(decided.get(l.id) || []));
  const tOrder = t.projekt.listen.map((l) => l.id);
  for (const [i, id] of tOrder.entries()) {
    if (M.has(id)) continue;
    const add = decided.get(id) || [];
    if (!add.length) continue;
    let at = listen.length;
    for (let j = i - 1; j >= 0; j--) {
      const k = listen.findIndex((l) => l.id === tOrder[j]);
      if (k >= 0) { at = k + 1; break; }
    }
    listen.splice(at, 0, ...add);
  }

  // Projektkopf je Feld (ohne id und Listen)
  const headKept = [];
  const headFromTheirs = [];
  const head = { ...m.projekt };
  for (const f of new Set([...Object.keys(m.projekt), ...Object.keys(t.projekt)])) {
    if (f === 'id' || f === 'listen') continue;
    const vb = b ? key(b.projekt[f]) : undefined;
    const vm = key(m.projekt[f]);
    const vt = key(t.projekt[f]);
    if (vm === vt) continue;
    if (b && vm === vb) { head[f] = t.projekt[f]; headFromTheirs.push(f); continue; } // nur dort geändert
    if (!b || vt !== vb) headKept.push(f); // beide geändert: hier gilt
  }
  // mehr Listen, als ein Projekt haben kann: sanitizeModel schnitte die letzten still ab – overflow = Anzahl, die App
  // speichert dann nicht
  const overflow = listen.length > MAX_LISTEN ? listen.length : 0;
  const model = sanitizeModel({ ...m, projekt: { ...head, id: m.projekt.id, listen: listen.length ? listen : m.projekt.listen } });
  return { model, conflicts, fromTheirs, headFromTheirs, headKept, changed: key(model) !== key(m), overflow };
}
