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

// ZIP lesen: Map Name → Bytes (in der Reihenfolge des Archivs)
export async function readZip(input) {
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
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Verzeichnis beschädigt.');
    const method = view.getUint16(p + 10, true);
    const csize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = text(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (view.getUint32(local, true) !== 0x04034b50) throw new Error(`ZIP-Eintrag beschädigt: ${name}`);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + csize);
    if (name.endsWith('/')) continue;
    if (method === 0) files.set(name, data.slice());
    else if (method === 8) files.set(name, await inflateRaw(data));
    else throw new Error(`ZIP-Kompression ${method} wird nicht unterstützt: ${name}`);
  }
  return files;
}

// ZIP schreiben: entries = Map oder [[Name, Bytes|Text]]; [Content_Types].xml kommt zuerst (wie Excel es macht)
export async function writeZip(entries) {
  const list = [...(entries instanceof Map ? entries.entries() : entries)].map(([name, data]) => [name, typeof data === 'string' ? utf8(data) : data]);
  list.sort((a, b) => (a[0] === '[Content_Types].xml' ? -1 : b[0] === '[Content_Types].xml' ? 1 : 0));
  const chunks = [];
  const central = [];
  let offset = 0;
  const time = (12 << 11) | (0 << 5); // 12:00
  const date = ((2026 - 1980) << 9) | (1 << 5) | 1; // 1.1.2026 (feste Zeit: gleiche Eingabe, gleiche Datei)
  for (const [name, data] of list) {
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
