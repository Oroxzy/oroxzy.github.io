// Tests Team-Ordner (folder.js) mit nachgebautem Verzeichnis (dieselbe Schnittstelle wie File System Access/OPFS):
// Tiefe, Übersprungenes, Zwischenspeicher, kaputte Datei, Konfliktkopie, Hinweisdatei
import { createModel, sanitizeModel } from './model.js';
import { serializeModel } from './files.js';
import { listFolder, scanFolder, readLock, writeLock, removeLock, lockActive, resolvePath, LOCK_STALE_MS } from './folder.js';

const clock = { t: 1000 };

function mockFile(name, text) {
  const f = { kind: 'file', name, text, t: ++clock.t };
  f.getFile = async () => ({ name, size: f.text.length, lastModified: f.t, text: async () => f.text });
  f.createWritable = async () => {
    let buf = '';
    return { write: async (s) => { buf += s; }, close: async () => { f.text = buf; f.t = ++clock.t; } };
  };
  return f;
}

function notFound(n) {
  const e = new Error(`${n} nicht gefunden`);
  e.name = 'NotFoundError';
  return e;
}

// tree: { 'Datei': 'Text', 'Ordner': { … } }
function mockDir(name, tree = {}) {
  const children = new Map();
  const dir = {
    kind: 'directory',
    name,
    children,
    async *entries() {
      for (const [n, h] of [...children]) yield [n, h];
    },
    async getFileHandle(n, { create = false } = {}) {
      let h = children.get(n);
      if (!h && create) {
        h = mockFile(n, '');
        children.set(n, h);
      }
      if (!h || h.kind !== 'file') throw notFound(n);
      return h;
    },
    async getDirectoryHandle(n) {
      const h = children.get(n);
      if (!h || h.kind !== 'directory') throw notFound(n);
      return h;
    },
    async removeEntry(n) {
      if (!children.delete(n)) throw notFound(n);
    },
  };
  for (const [n, v] of Object.entries(tree)) children.set(n, typeof v === 'string' ? mockFile(n, v) : mockDir(n, v));
  return dir;
}

const project = (objekt, extra = {}) => {
  const m = createModel();
  m.projekt.objekt = objekt;
  Object.assign(m.projekt, extra);
  return sanitizeModel(m);
};

export async function testGroups() {
  const checks = [];
  const a = project('MFH Sonnenhalde');
  const b = project('Schulhaus Au');
  const textA = serializeModel(a, { gespeichert: '2026-12-05T14:00:00.000Z', von: 'MK' });
  const root = mockDir('Team', {
    'Sonnenhalde.eisenliste': textA,
    'Sonnenhalde.eisenliste.lock': JSON.stringify({ von: 'MK', seit: new Date().toISOString(), erneuert: new Date().toISOString(), tab: 't-mk' }),
    '~$Sonnenhalde.eisenliste': 'Office-Zwischendatei',
    'Sonnenhalde.eisenliste.crswap': 'Chrome-Zwischendatei',
    '.versteckt.eisenliste': textA,
    'Notiz.txt': 'nichts',
    Projekte: { '2026': { Au: { Plaene: { 'Au.eisenliste': serializeModel(b), Zutief: { 'Tief.eisenliste': serializeModel(b) } } } } },
    '.git': { 'X.eisenliste': textA },
    node_modules: { 'Y.eisenliste': textA },
    Kaputt: { 'Defekt.eisenliste': '{ kaputt' },
  });

  const { files, locks } = await listFolder(root);
  const paths = files.map((f) => f.path).sort();
  checks.push({
    ok: paths.join('|') === 'Kaputt/Defekt.eisenliste|Projekte/2026/Au/Plaene/Au.eisenliste|Sonnenhalde.eisenliste' && locks.length === 1,
    text: 'Einlesen: bis Tiefe 4, ohne Versteckte, ~$-, .crswap-, .git- und node_modules-Dateien; Hinweisdatei erkannt',
  });

  const s1 = await scanFolder(root);
  const ok1 = s1.items.filter((it) => it.entry);
  const ea = ok1.find((it) => it.entry.id === a.projekt.id);
  checks.push({
    ok: s1.read === 3 && ok1.length === 2 && ea && ea.entry.von === 'MK' && ea.entry.gespeichert === '2026-12-05T14:00:00.000Z' && ea.entry.pfad === 'Sonnenhalde.eisenliste' && ea.entry.quelle === 'ordner' && ea.entry.gesichert,
    text: 'Einlesen: Indexeintrag mit Pfad, «gespeichert von» und Quelle Ordner',
  });
  const bad = s1.items.find((it) => it.path === 'Kaputt/Defekt.eisenliste');
  checks.push({ ok: bad && !bad.entry && bad.error.length > 0, text: 'Kaputte Datei wird markiert, die anderen kommen trotzdem' });
  checks.push({ ok: s1.locks['Sonnenhalde.eisenliste'] && s1.locks['Sonnenhalde.eisenliste'].von === 'MK', text: 'Hinweisdatei «wird bearbeitet von» gehört zur Liste daneben' });

  const s2 = await scanFolder(root, s1.cache);
  checks.push({ ok: s2.read === 0 && s2.items.filter((it) => it.entry).length === 2, text: 'Zweites Einlesen: unveränderte Dateien kommen aus dem Zwischenspeicher (nichts gelesen)' });
  const fa = await root.getFileHandle('Sonnenhalde.eisenliste');
  const w = await fa.createWritable();
  await w.write(serializeModel(project('MFH Sonnenhalde Ost', { id: a.projekt.id }), { von: 'LB', gespeichert: '2026-12-05T15:00:00.000Z' }));
  await w.close();
  const s3 = await scanFolder(root, s2.cache);
  const ea3 = s3.items.find((it) => it.path === 'Sonnenhalde.eisenliste');
  checks.push({ ok: s3.read === 1 && ea3.entry.objekt === 'MFH Sonnenhalde Ost' && ea3.entry.von === 'LB', text: 'Geänderte Datei (Grösse/Zeit) wird neu gelesen' });

  // Konfliktkopie: dieselbe id zweimal (OneDrive: «Sonnenhalde-PC-MK.eisenliste»)
  root.children.set('Sonnenhalde-PC-MK.eisenliste', mockFile('Sonnenhalde-PC-MK.eisenliste', textA));
  const s4 = await scanFolder(root, s3.cache);
  const copy = s4.items.find((it) => it.path === 'Sonnenhalde-PC-MK.eisenliste');
  const orig = s4.items.find((it) => it.path === 'Sonnenhalde.eisenliste');
  checks.push({ ok: copy.entry.konflikt === 'Sonnenhalde.eisenliste' && !orig.entry.konflikt, text: 'Zwei Dateien mit derselben Projekt-id: die ältere ist «Konfliktkopie?» und zeigt aufs Original' });

  // Hinweisdatei
  const plan = await root.getDirectoryHandle('Projekte');
  const { dir, name, handle } = await resolvePath(root, 'Projekte/2026/Au/Plaene/Au.eisenliste');
  checks.push({ ok: name === 'Au.eisenliste' && handle.kind === 'file' && dir.name === 'Plaene' && plan.kind === 'directory', text: 'Pfad im Ordner wird aufgelöst' });
  const seit = await writeLock(dir, name, { von: 'LB', tab: 't-lb' });
  const l1 = await readLock(dir, name);
  checks.push({ ok: l1 && l1.von === 'LB' && l1.seit === seit && lockActive(l1, 't-mk') && !lockActive(l1, 't-lb'), text: 'Hinweis schreiben: gilt für andere Tabs, nicht für den eigenen' });
  await writeLock(dir, name, { von: 'LB', tab: 't-lb', seit: '2026-12-05T13:00:00.000Z' });
  const l2 = await readLock(dir, name);
  checks.push({ ok: l2.seit === '2026-12-05T13:00:00.000Z' && l2.erneuert !== l2.seit, text: 'Hinweis erneuern: «seit» bleibt, «erneuert» rückt nach' });
  checks.push({ ok: !lockActive({ ...l2, geaendert: 0 }, 't-mk', Date.parse(l2.erneuert) + LOCK_STALE_MS + 1) && !lockActive(null, 't-mk'), text: 'Hinweis älter als 5 min gilt als verwaist' });
  const now5 = Date.parse('2026-12-05T14:00:00.000Z');
  checks.push({ ok: lockActive({ von: 'MK', erneuert: new Date(now5 - 6 * 60000).toISOString(), tab: 'x', geaendert: now5 - 30000 }, 't-lb', now5) && !lockActive({ von: 'MK', erneuert: new Date(now5 - 6 * 60000).toISOString(), tab: 'x', geaendert: now5 - 6 * 60000 }, 't-lb', now5) && typeof l2.geaendert === 'number', text: 'Hinweis: gilt auch, wenn nur die Dateizeit frisch ist (Uhr des anderen Rechners geht nach)' });
  checks.push({ ok: !(await removeLock(dir, name, 't-mk')) && (await readLock(dir, name)) && (await removeLock(dir, name, 't-lb')) && !(await readLock(dir, name)), text: 'Fremden Hinweis nie löschen, eigenen schon' });
  // Ordner weg (Laufwerk getrennt): Fehler, nicht «leer» – sonst verschwänden alle Projekte aus «Zuletzt»
  const gone = { kind: 'directory', name: 'weg', async *entries() { throw notFound('weg'); } };
  let goneErr = '';
  try { await scanFolder(gone); } catch (e) { goneErr = e.name; }
  checks.push({ ok: goneErr === 'NotFoundError', text: 'Ordner selbst nicht lesbar (Laufwerk getrennt): Fehler statt leerer Liste' });
  return [{ title: 'Team-Ordner', checks }];
}
