// Tests ZIP: Prüfsumme, schreiben und wieder lesen
import { crc32, readZip, writeZip, utf8, text } from './zip.js';

// Stellen in einer ZIP von writeZip: lokale Köpfe, Einträge im Verzeichnis, Endeintrag
function layout(zip) {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  const local = [];
  const central = [];
  let p = dv.getUint32(end + 16, true);
  for (let n = 0; n < dv.getUint16(end + 10, true); n++) {
    central.push(p);
    local.push(dv.getUint32(p + 42, true));
    p += 46 + dv.getUint16(p + 28, true);
  }
  return { dv, end, local, central };
}

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of parts) { out.set(c, p); p += c.length; }
  return out;
};

const fails = async (fn) => {
  try { await fn(); } catch (error) { return error.message; }
  return '';
};

export async function testGroups() {
  const checks = [];
  checks.push({ ok: crc32(utf8('123456789')) === 0xcbf43926, text: 'CRC32 Prüfwert «123456789» = CBF43926' });
  checks.push({ ok: crc32(new Uint8Array(0)) === 0, text: 'CRC32 leer = 0' });
  const big = 'Eisenliste '.repeat(500);
  const zip = await writeZip([['[Content_Types].xml', '<Types/>'], ['xl/a.xml', big], ['xl/ü.bin', new Uint8Array([1, 2, 3])]]);
  checks.push({ ok: zip[0] === 0x50 && zip[1] === 0x4b && zip.length < big.length, text: `ZIP geschrieben, komprimiert (${zip.length} Bytes für ${big.length} Zeichen)` });
  const files = await readZip(zip);
  checks.push({ ok: files.size === 3 && text(files.get('xl/a.xml')) === big, text: 'gelesen: Inhalt gleich' });
  checks.push({ ok: [...files.get('xl/ü.bin')].join(',') === '1,2,3', text: 'Umlaut im Namen und kleine Datei (unkomprimiert)' });
  checks.push({ ok: [...files.keys()][0] === '[Content_Types].xml', text: '[Content_Types].xml zuerst' });
  const again = await writeZip(files);
  checks.push({ ok: again.length === zip.length && again.every((b, i) => b === zip[i]), text: 'gleiche Eingabe ergibt die gleiche Datei' });
  let err = '';
  try { await readZip(utf8('kein zip')); } catch (e) { err = e.message; }
  checks.push({ ok: err.includes('Keine ZIP'), text: 'keine ZIP-Datei: verständliche Meldung' });

  // ---------- Prüfrunde 5: fremd gepackte und abgeschnittene ZIPs ----------
  const bs = await readZip(await writeZip([['X\\Papierkorb\\A.eisenliste', 'a'], ['Leer\\', new Uint8Array(0)], ['B.eisenliste', 'b']]));
  checks.push({ ok: [...bs.keys()].join('|') === 'X/Papierkorb/A.eisenliste|B.eisenliste', text: 'Rückstrich im Pfad (Compress-Archive, .NET) wird «/», leerer Ordner «Leer\\» fällt weg' });

  const z3 = await writeZip([['a.eisenliste', '{"a":1}'], ['b.eisenliste', 'x'.repeat(400)], ['c.eisenliste', '{"c":3}']]);
  const L3 = layout(z3);
  const cut = z3.slice(0, L3.local[2] + 44); // mitten in den Daten des dritten Eintrags
  const cutStrict = await fails(() => readZip(cut));
  const cutErr = [];
  const cutMap = await readZip(cut, { errors: cutErr });
  const whole = cutErr.find((e) => e.unvollstaendig);
  checks.push({
    ok: /unvollständig \(Download abgebrochen\?\)/.test(cutStrict) && !/Excel/.test(cutStrict) && [...cutMap.keys()].join('|') === 'a.eisenliste|b.eisenliste' && text(cutMap.get('b.eisenliste')) === 'x'.repeat(400)
      && Boolean(whole) && /unvollständig/.test(whole.error) && whole.gerettet.join('|') === 'a.eisenliste|b.eisenliste' && cutErr.some((e) => e.name === 'c.eisenliste' && /abgeschnitten/.test(e.error)),
    text: `abgeschnittene ZIP: eigene Meldung ohne Excel-Hinweis («${cutStrict}»); die vollständigen Einträge davor werden gerettet und gemeldet`,
  });
  const cutFirst = await fails(() => readZip(z3.slice(0, 40), { errors: [] }));
  const cutDirErr = [];
  const cutDir = await readZip(z3.slice(0, z3.length - 30), { errors: cutDirErr });
  checks.push({ ok: /unvollständig/.test(cutFirst) && cutDir.size === 3 && cutDirErr.length === 1 && cutDirErr[0].unvollstaendig, text: 'abgeschnittene ZIP: nichts zu retten → Meldung; nur das Verzeichnis fehlt → alle Einträge' });
  // Data-Descriptor (z. B. tar.exe): Prüfsumme und Grössen erst nach den Daten
  const dd = concat(L3.local.flatMap((at) => {
    const nl = L3.dv.getUint16(at + 26, true);
    const cs = L3.dv.getUint32(at + 18, true);
    const head = z3.slice(at, at + 30 + nl);
    const hv = new DataView(head.buffer);
    const desc = new DataView(new ArrayBuffer(16));
    desc.setUint32(0, 0x08074b50, true);
    desc.setUint32(4, hv.getUint32(14, true), true);
    desc.setUint32(8, cs, true);
    desc.setUint32(12, hv.getUint32(22, true), true);
    hv.setUint16(6, hv.getUint16(6, true) | 8, true);
    for (const o of [14, 18, 22]) hv.setUint32(o, 0, true);
    return [head, z3.slice(at + 30 + nl, at + 30 + nl + cs), new Uint8Array(desc.buffer)];
  }));
  const ddMap = await readZip(dd.slice(0, dd.length - 5), { errors: [] });
  checks.push({ ok: [...ddMap.keys()].join('|') === 'a.eisenliste|b.eisenliste' && text(ddMap.get('b.eisenliste')) === 'x'.repeat(400), text: 'abgeschnittene ZIP mit Data-Descriptor: vollständige Einträge gerettet' });

  const z64 = z3.slice();
  const v64 = new DataView(z64.buffer);
  v64.setUint16(L3.end + 8, 0xffff, true);
  v64.setUint16(L3.end + 10, 0xffff, true);
  v64.setUint32(L3.end + 16, 0xffffffff, true);
  const m64 = await fails(() => readZip(z64, { errors: [] }));
  const e64 = z3.slice();
  new DataView(e64.buffer).setUint32(L3.central[1] + 20, 0xffffffff, true);
  const e64err = [];
  const e64map = await readZip(e64, { errors: e64err });
  checks.push({ ok: /ZIP64 wird nicht unterstützt/.test(m64) && e64map.size === 2 && e64err.length === 1 && e64err[0].name === 'b.eisenliste' && /ZIP64/.test(e64err[0].error), text: `ZIP64 wird erkannt und so genannt («${m64}»), auch je Eintrag` });

  const nz = await writeZip([['Haus Mxller.eisenliste', 'a'], ['Haus Müller.txt', 'b']]);
  const NL = layout(nz);
  for (const at of NL.local) NL.dv.setUint16(at + 6, 0, true);
  for (const at of NL.central) NL.dv.setUint16(at + 8, 0, true);
  for (const at of [NL.local[0] + 30, NL.central[0] + 46]) nz[at + 6] = 0x81; // «x» → ü in CP437, als UTF-8 ungültig
  const nm = await readZip(nz);
  checks.push({ ok: [...nm.keys()].join('|') === 'Haus Müller.eisenliste|Haus Müller.txt', text: `Namen ohne UTF-8-Kennung: gültiges UTF-8 als UTF-8, sonst CP437 (${[...nm.keys()].join(', ')})` });

  const dz = await readZip(await writeZip([['x.eisenliste', '1'], ['x.eisenliste', '2'], ['P/y', '3'], ['P/y', '4'], ['x.eisenliste', '5']]));
  checks.push({ ok: [...dz.keys()].join('|') === 'x.eisenliste|x (2).eisenliste|P/y|P/y (2)|x (3).eisenliste' && text(dz.get('x (2).eisenliste')) === '2' && text(dz.get('x (3).eisenliste')) === '5', text: `gleicher Pfad zweimal: beide bleiben, der zweite mit « (2)» (${[...dz.keys()].join(', ')})` });

  const cz = z3.slice();
  const cv = new DataView(cz.buffer);
  cv.setUint16(L3.end + 8, 2, true);
  cv.setUint16(L3.end + 10, 2, true);
  checks.push({ ok: [...(await readZip(cz)).keys()].join('|') === 'a.eisenliste|b.eisenliste|c.eisenliste', text: 'Zähler im Endeintrag zu klein: das Verzeichnis wird bis zu seinem Ende gelesen' });
  return [{ title: 'ZIP', checks }];
}
