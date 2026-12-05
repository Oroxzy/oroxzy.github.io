// Kleines ZIP (für .xlsx) ohne Fremdbibliothek: lesen und schreiben mit der eingebauten Kompression des Browsers
// (CompressionStream / DecompressionStream «deflate-raw»; Chrome 103+, Firefox 113+, Safari 16.4+, Node 18+).
// Unterstützt: «stored» und «deflate», UTF-8-Namen. Kein ZIP64, keine Verschlüsselung (braucht .xlsx nicht).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export const inflateRaw = (bytes) => pipe(bytes, new DecompressionStream('deflate-raw'));
export const deflateRaw = (bytes) => pipe(bytes, new CompressionStream('deflate-raw'));

const enc = new TextEncoder();
const dec = new TextDecoder();
export const utf8 = (text) => enc.encode(text);
export const text = (bytes) => dec.decode(bytes);

// ZIP lesen: Map Name → Bytes (in der Reihenfolge des Archivs). Jeder Eintrag wird mit seiner Prüfsumme (CRC aus dem
// Verzeichnis) verglichen. errors: Liste – dann werden beschädigte Einträge übergangen und dort gemeldet
// ({ name, error }), statt dass das ganze Archiv scheitert (Sicherung mit einem kaputten Projekt)
export async function readZip(input, { errors = null } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Keine ZIP-Datei (Excel-Dateien sind ZIP-Archive).');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = new Map();
  const inRange = (a, n) => a >= 0 && a + n <= bytes.length;
  for (let n = 0; n < count; n++) {
    if (!inRange(p, 46) || view.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Verzeichnis beschädigt.');
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true);
    const csize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    if (!inRange(p + 46, nameLen)) throw new Error('ZIP-Verzeichnis beschädigt.');
    const name = text(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    try {
      if (!inRange(local, 30) || view.getUint32(local, true) !== 0x04034b50) throw new Error('beschädigt');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (!inRange(start, csize)) throw new Error('abgeschnitten');
      const data = bytes.subarray(start, start + csize);
      let out;
      if (method === 0) out = data.slice();
      else if (method === 8) {
        try { out = await inflateRaw(data); } catch { throw new Error('beschädigt (lässt sich nicht entpacken)'); }
      } else throw new Error(`Kompression ${method} wird nicht unterstützt`);
      if (crc32(out) !== crc) throw new Error('beschädigt (Prüfsumme stimmt nicht)');
      files.set(name, out);
    } catch (error) {
      const msg = (error && error.message) || 'beschädigt';
      if (!errors) throw new Error(`ZIP-Eintrag «${name}»: ${msg}.`);
      errors.push({ name, error: msg });
    }
  }
  return files;
}

// Zeit eines Eintrags im DOS-Format (Ortszeit, 2-s-Schritte); ohne Zeit fest 1.1.2026 12:00 (gleiche Eingabe, gleiche Datei)
function dosTime(ms) {
  const d = ms ? new Date(ms) : null;
  if (!d || !(d.getFullYear() >= 1980 && d.getFullYear() <= 2107)) return { time: 12 << 11, date: ((2026 - 1980) << 9) | (1 << 5) | 1 };
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

// ZIP schreiben: entries = Map oder [[Name, Bytes|Text, Zeit (ms, wahlweise)]]; [Content_Types].xml kommt zuerst (wie
// Excel es macht)
export async function writeZip(entries) {
  const list = [...(entries instanceof Map ? entries.entries() : entries)].map(([name, data, ms]) => [name, typeof data === 'string' ? utf8(data) : data, ms || 0]);
  list.sort((a, b) => (a[0] === '[Content_Types].xml' ? -1 : b[0] === '[Content_Types].xml' ? 1 : 0));
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, data, ms] of list) {
    const { time, date } = dosTime(ms);
    const nameBytes = utf8(name);
    const crc = crc32(data);
    let method = 8;
    let body = await deflateRaw(data);
    if (body.length >= data.length) { method = 0; body = data; }
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); // UTF-8
    head.setUint16(8, method, true);
    head.setUint16(10, time, true);
    head.setUint16(12, date, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, body.length, true);
    head.setUint32(22, data.length, true);
    head.setUint16(26, nameBytes.length, true);
    head.setUint16(28, 0, true);
    chunks.push(new Uint8Array(head.buffer), nameBytes, body);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, method, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, body.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const cdSize = central.reduce((acc, c) => acc + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, list.length, true);
  end.setUint16(10, list.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((acc, c) => acc + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
