// Tests ZIP: Prüfsumme, schreiben und wieder lesen
import { crc32, readZip, writeZip, utf8, text } from './zip.js';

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
  return [{ title: 'ZIP', checks }];
}
