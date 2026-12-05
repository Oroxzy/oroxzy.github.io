// Projektdateien der Desktop-App BeamBro2D (.bb2d, JSON, Version 1) lesen und schreiben.
// Desktop: Koordinaten in Pixeln, z nach UNTEN, 40 px = 1 Rasterfeld = rasterCm cm. Kraftwinkel = Herkunftsrichtung
// (die Kraft wirkt in Richtung winkelGrad + 180°: 90° drückt nach unten). Lagertypen festlager_/loslager_ + Seite.
// Der Desktop-Leser ist streng (nur bekannte Felder, kein null); darum schreibt toBb2d genau sein Format und
// legt Web-eigene Angaben (Ansicht, Schnitt …) nicht in die Datei.
import { emptyModel, normAngle, SIDES } from './model.js';

const GRID_PX = 40;
const FORMATS = ['BeamBro2DProjekt', 'NodeBroProjekt'];

export function isBb2d(data) {
  return !!data && typeof data === 'object' && FORMATS.includes(data.format) && Array.isArray(data.knoten);
}

// Desktop-Datei → { model, notes: [{ code, params }] }
// Koordinaten werden so verschoben, dass der linke und der untere Knoten bei 0 liegen (in m, auf 1e-12 gerundet):
// Das Format kennt keinen Ursprung (der Desktop-Leser nimmt keine zusätzlichen Felder an); darauf weist der Hinweis
// nach dem Speichern hin (app.js bb2dSavedText), und „Zuletzt“ hält verschobene Fassungen für dasselbe Fachwerk.
export function fromBb2d(data) {
  if (!isBb2d(data)) throw new Error('keine BeamBro2D-Datei');
  const notes = [];
  if (data.version !== 1) notes.push({ code: 'bb2dVersion', params: { version: data.version } });
  const raster = Number(data.rasterCm) > 0 ? Number(data.rasterCm) : 100;
  const metre = raster / 100 / GRID_PX; // m pro Pixel
  const model = emptyModel();
  model.title = typeof data.name === 'string' ? data.name : '';
  const list = (value) => (Array.isArray(value) ? value.filter((e) => e && typeof e === 'object') : []);
  const raw = list(data.knoten).filter((k) => Number.isInteger(k.id) && Number.isFinite(k.x) && Number.isFinite(k.z));
  const minX = Math.min(...raw.map((k) => k.x));
  const maxZ = Math.max(...raw.map((k) => k.z));
  const round = (v) => {
    const r = Math.round(v * 1e12) / 1e12;
    return Object.is(r, -0) ? 0 : r;
  };
  for (const k of raw) model.nodes.push({ id: k.id, x: round((k.x - minX) * metre), z: round((maxZ - k.z) * metre), name: typeof k.name === 'string' ? k.name : '' });
  for (const s of list(data.staebe)) {
    if (!Number.isInteger(s.id)) continue;
    model.bars.push({ id: s.id, a: s.startKnotenID, b: s.endKnotenID, name: typeof s.name === 'string' ? s.name : '' });
  }
  for (const l of list(data.lager)) {
    const match = /^(fest|los)lager_(oben|unten|links|rechts)$/i.exec(String(l.lagerTyp || '').trim());
    if (!match) {
      notes.push({ code: 'bb2dSupportType', params: { type: l.lagerTyp } });
      continue;
    }
    model.supports.push({ node: l.knotenID, kind: match[1].toLowerCase(), side: match[2].toLowerCase() });
    if (l.istDrehpunkt) notes.push({ code: 'bb2dPivotIgnored' });
  }
  for (const f of list(data.kraefte)) {
    if (!Number.isFinite(f.betrag) || !Number.isFinite(f.winkelGrad)) continue;
    let F = f.betrag;
    let angle = f.winkelGrad + 180;
    if (F < 0) {
      F = -F;
      angle += 180;
    }
    // auf 1e-9° runden: 33.3° kommt sonst als 33.30000000000001 zurück (213.3 + 180 − 360)
    const a = Math.round(normAngle(angle) * 1e9) / 1e9;
    model.loads.push({ id: model.loads.length, node: f.knotenID, F, angle: a >= 360 ? 0 : a, name: typeof f.name === 'string' ? f.name : '' });
  }
  if (Array.isArray(data.reaktionen) && data.reaktionen.length) notes.push({ code: 'bb2dResultsIgnored' });
  return { model, notes, rasterCm: raster };
}

// Raster der Desktop-Datei: das grösste übliche Raster (zuerst das bevorzugte, sonst 100, 50, 25, 20, 10, 5, 2, 1 cm),
// auf dem alle Knoten liegen – die Desktop-App rastet die Knoten beim Öffnen auf ihr Raster ein. Gemessen wird wie in
// toBb2d relativ zum linken bzw. unteren Knoten. exact = false: Knoten liegen nicht auf ganzen Zentimetern.
export function chooseRaster(model, prefer = 0) {
  if (!model.nodes.length) return { rasterCm: prefer > 0 ? prefer : 100, exact: true };
  const minX = Math.min(...model.nodes.map((n) => n.x));
  const minZ = Math.min(...model.nodes.map((n) => n.z));
  const values = [];
  let exact = true;
  for (const n of model.nodes) {
    for (const v of [n.x - minX, n.z - minZ]) {
      const cm = v * 100;
      const r = Math.round(cm);
      if (Math.abs(cm - r) > 1e-6) exact = false;
      values.push(Math.abs(r));
    }
  }
  const preferred = Number.isInteger(prefer) && prefer >= 1 && prefer <= 1000 ? prefer : 0;
  if (!exact) return { rasterCm: preferred || 100, exact };
  const candidates = [preferred, 100, 50, 25, 20, 10, 5, 2, 1].filter((c) => c > 0);
  const raster = candidates.find((c) => values.every((v) => v % c === 0)) || 1;
  return { rasterCm: raster, exact };
}

// Zahl wie Xojo-JSON: ganze Doubles mit „.0“
const dbl = (v) => {
  const value = Object.is(v, -0) ? 0 : v;
  return Number.isInteger(value) ? `${value}.0` : String(value);
};
// Namen ohne Leerzeichen am Rand: der Desktop-Leser weist die ganze Datei sonst ab
const jsonString = (text) => JSON.stringify(String(text || '').trim());

// Web-Modell → Text einer .bb2d-Datei. Optional rasterCm (sonst passend gewählt).
// Liefert { text, rasterCm, offGrid } – offGrid: Knoten liegen nicht auf ganzen cm (Desktop rastet beim Öffnen ein).
export function toBb2d(model, { name, rasterCm, prefer } = {}) {
  const choice = chooseRaster(model, prefer);
  const raster = rasterCm || choice.rasterCm;
  const px = GRID_PX / (raster / 100); // Pixel pro m
  const minX = model.nodes.length ? Math.min(...model.nodes.map((n) => n.x)) : 0;
  const maxZ = model.nodes.length ? Math.max(...model.nodes.map((n) => n.z)) : 0;
  // Ursprung 1 Feld vom Rand, damit die Desktop-Ansicht nicht am Rand klebt
  const ox = GRID_PX;
  const oz = GRID_PX;
  const fix = (v) => Math.round(v * 1e9) / 1e9;
  const knoten = model.nodes.map((n) => `{"id":${n.id},"x":${dbl(fix(ox + (n.x - minX) * px))},"z":${dbl(fix(oz + (maxZ - n.z) * px))},"name":${jsonString(String(n.name || '').trim())},"hatAnzeigeFarbe":false}`);
  const staebe = model.bars.map((b) => `{"id":${b.id},"startKnotenID":${b.a},"endKnotenID":${b.b},"name":${jsonString(b.name)},"profilName":"","eModul":0.0,"flaeche":0.0,"hatStabkraft":false,"stabkraft":0.0,"istNullstab":false,"berechnetAnKnotenID":-1}`);
  // Kraft-IDs müssen je Knoten eindeutig sein: fortlaufend je Knoten
  const perNode = new Map();
  const kraefte = model.loads.map((l) => {
    const id = perNode.get(l.node) || 0;
    perNode.set(l.node, id + 1);
    return `{"id":${id},"knotenID":${l.node},"betrag":${dbl(l.F)},"winkelGrad":${dbl(normAngle(l.angle + 180))},"name":${jsonString(l.name)}}`;
  });
  const lager = model.supports.map((s) => `{"knotenID":${s.node},"lagerTyp":"${s.kind}lager_${SIDES.includes(s.side) ? s.side : 'unten'}","istDrehpunkt":false}`);
  const title = name !== undefined ? name : model.title;
  const text = `{"format":"BeamBro2DProjekt","version":1,"name":${jsonString(title)},"rasterCm":${dbl(raster)},"knoten":[${knoten.join(',')}],"staebe":[${staebe.join(',')}],"kraefte":[${kraefte.join(',')}],"lager":[${lager.join(',')}],"reaktionen":[]}`;
  return { text, rasterCm: raster, offGrid: !choice.exact && !rasterCm };
}
