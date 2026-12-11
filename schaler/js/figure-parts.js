// Schaler – Bauteile der Schalungs-Skizzen, gezeichnet mit dem Werkzeugkasten aus figure-kit.js:
//   im Schnitt senkrecht zur Wand: Schalhaut, Träger längs geschnitten (Gurte und Steg bzw. Gitterstreben), Gurt aus
//   zwei U mit Spalt, Anker mit Hüllrohr, Ankerplatte und Flügelmutter, Rahmenelement mit Hohlprofilen, Stützbock
//   (nach der Zeichnung des Herstellers oder als Dreiecksrahmen), Anker in der Bodenplatte;
//   im Querschnitt: Holzträger als I, Walzprofile (U mit Flanschneigung und Rundungen, I mit Ausrundung).
// Eigene Zeichnungen: Formen nur nachempfunden, Masse aus catalog.js. K = drawKit(…).
import { r1, clamp } from './figure-kit.js';

// ---------- Schnitt senkrecht zur Wand ----------

// Schalhaut (Mehrschichtplatte) im Schnitt, senkrecht stehend zwischen xa und xb
export const sheathingV = (K, xa, xb, yT, y0) => K.S.area('plywood', { x: Math.min(xa, xb), y: yT, w: Math.abs(xb - xa), h: y0 - yT }, { cls: 'sk-wood', width: Math.abs(xb - xa) < 3 ? K.w.thin + 0.2 : K.w.edge });

// Senkrechter Träger längs geschnitten zwischen xa (Schalhaut) und xb (Gurtseite): zwei Gurte, dazwischen der Steg
// (Vollwand) oder die Gitterstreben (Gitterträger); Kantholz als ein Stück. kind: { lattice, rect }
export function beamLong(K, xa, xb, yT, y0, kind = {}) {
  const { pal, w } = K;
  const a = Math.min(xa, xb);
  const wd = Math.abs(xb - xa);
  const H = y0 - yT;
  if (wd < 1 || H < 1) return '';
  let s = '';
  if (kind.rect) {
    s += K.patRect(a, yT, wd, H, pal.wood, K.pats.grainV(), 'sk-wood');
    return s + K.rect(a, yT, wd, H, { fill: 'none', stroke: pal.woodLine, width: w.mid });
  }
  const c = clamp(wd * (kind.lattice ? 0.25 : 0.2), Math.min(2, wd * 0.3), wd * 0.32);
  // Steg bzw. Feld zwischen den Gurten
  if (kind.lattice) {
    s += K.rect(a + c, yT, wd - 2 * c, H, { fill: pal.paper, stroke: 'none', cls: 'sk-paper' });
    // Gitterstreben im Zickzack
    const p = Math.max(8, (wd - 2 * c) * 1.5);
    let d = `M${r1(a + c)},${r1(y0)}`;
    let left = true;
    for (let y = y0 - p; y > yT - p; y -= p) {
      left = !left;
      d += ` L${r1(left ? a + c : a + wd - c)},${r1(Math.max(y, yT))}`;
    }
    const t = clamp(wd * 0.1, 1.4, 3);
    s += K.path(d, { stroke: pal.woodLine, width: t + 1, join: 'miter' }) + K.path(d, { stroke: pal.wood, width: Math.max(0.6, t - 0.4), join: 'miter', cls: 'sk-wood-in' });
  } else {
    s += K.rect(a + c, yT, wd - 2 * c, H, { fill: pal.woodFace, stroke: 'none', cls: 'sk-wood-face' });
  }
  // Gurte: Holz längs geschnitten
  for (const x of [a, a + wd - c]) {
    s += K.patRect(x, yT, c, H, pal.wood, wd >= 12 ? K.pats.grainV() : null, 'sk-wood');
  }
  if (wd >= 8) s += K.path(`M${r1(a + c)},${r1(yT)} V${r1(y0)} M${r1(a + wd - c)},${r1(yT)} V${r1(y0)}`, { stroke: pal.woodLine, width: w.thin + 0.2, cls: 'sk-wood-line' });
  return s + K.rect(a, yT, wd, H, { fill: 'none', stroke: pal.woodLine, width: wd < 8 ? w.edge : w.mid });
}

// Gurt im Schnitt: zwei U-Profile Rücken an Rücken (Steg waagrecht), Spalt für den Ankerstab um y. xa = Trägerseite,
// xb = Aussenseite; bU: Flanschlänge, gap: Spalt, t: Blechdicke (alles in px). Sehr schmal: zwei volle Riegel.
export function walerU(K, xa, xb, y, { bU = 6.5, gap = 5, t = 1.9 } = {}) {
  const { S, pal, w } = K;
  const a = Math.min(xa, xb);
  const b = Math.max(xa, xb);
  const wd = b - a;
  const sw = w.thin + 0.25;
  if (wd < 7.5 || bU < 4.5) {
    return K.rect(a, y - gap / 2 - bU, wd, bU, { fill: S.base('steel'), stroke: pal.steelLine, width: sw, cls: 'sk-steel' })
      + K.rect(a, y + gap / 2, wd, bU, { fill: S.base('steel'), stroke: pal.steelLine, width: sw, cls: 'sk-steel' });
  }
  const u = (yw, dy) => `M${r1(a)},${r1(yw)} H${r1(b)} V${r1(yw + dy * bU)} H${r1(b - t)} V${r1(yw + dy * t)} H${r1(a + t)} V${r1(yw + dy * bU)} H${r1(a)} Z`;
  return S.area('steel', { d: u(y - gap / 2, -1) }, { cls: 'sk-steel', width: sw }) + S.area('steel', { d: u(y + gap / 2, 1) }, { cls: 'sk-steel', width: sw });
}

// Gurt aus einem einzelnen Profil im Schnitt: U (Steg unten, Flansche nach oben) oder I (Flansche an Träger- und
// Aussenseite, Steg waagrecht auf der Achse y)
export function walerSingle(K, xa, xb, y, { bU = 12, t = 2, isU = false } = {}) {
  const { S, pal, w } = K;
  const a = Math.min(xa, xb);
  const b = Math.max(xa, xb);
  const sw = w.thin + 0.25;
  if (b - a < 7.5) return K.rect(a, y - bU / 2, b - a, bU, { fill: S.base('steel'), stroke: pal.steelLine, width: sw, cls: 'sk-steel' });
  const h = bU / 2;
  const d = isU
    ? `M${r1(a)},${r1(y + h)} H${r1(b)} V${r1(y - h)} H${r1(b - t)} V${r1(y + h - t)} H${r1(a + t)} V${r1(y - h)} H${r1(a)} Z`
    : `M${r1(a)},${r1(y - h)} H${r1(a + t)} V${r1(y - t / 2)} H${r1(b - t)} V${r1(y - h)} H${r1(b)} V${r1(y + h)} H${r1(b - t)} V${r1(y + t / 2)} H${r1(a + t)} V${r1(y + h)} H${r1(a)} Z`;
  return S.area('steel', { d }, { cls: 'sk-steel', width: sw });
}

// Hüllrohr mit Konen in der Wand (zwischen den Betonflächen xa und xb) – der Stab liegt darin
export function tieSleeve(K, xa, xb, y) {
  const { pal, w } = K;
  const a = Math.min(xa, xb);
  const b = Math.max(xa, xb);
  if (b - a < 16) return '';
  const cone = (x, d) => K.path(`M${r1(x)},${r1(y - 4.2)} L${r1(x + d * 4.5)},${r1(y - 2.4)} V${r1(y + 2.4)} L${r1(x)},${r1(y + 4.2)} Z`, { fill: pal.paper, stroke: pal.concreteLine, width: w.thin + 0.15, cls: 'sk-mortar' });
  return K.rect(a + 4.5, y - 2.4, b - a - 9, 4.8, { fill: pal.paper, stroke: pal.concreteLine, width: w.thin + 0.15, cls: 'sk-mortar' }) + cone(a, 1) + cone(b, -1);
}

// Ankerplatte mit Flügelmutter an der Fläche x (dir: nach aussen), Plattenhöhe plateH; der Stab steht darüber hinaus
export function tieHead(K, x, y, dir, plateH = 18) {
  const { S, pal, w } = K;
  const p = 2.6;
  let s = K.box(x, x + dir * p, y - plateH / 2, plateH, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel' });
  const a = x + dir * p;
  // Mutter (Kegel) und zwei Flügel
  s += K.path(`M${r1(a)},${r1(y - 4.6)} L${r1(a + dir * 5.5)},${r1(y - 3)} V${r1(y + 3)} L${r1(a)},${r1(y + 4.6)} Z`, { fill: pal.steelLine, stroke: pal.steelLine, width: w.thin, cls: 'sk-steel-dark' });
  s += K.path(`M${r1(a + dir * 2.2)},${r1(y - 4)} L${r1(a + dir * 4.4)},${r1(y - 8.4)} M${r1(a + dir * 2.2)},${r1(y + 4)} L${r1(a + dir * 4.4)},${r1(y + 8.4)}`, { stroke: pal.steelLine, width: 2, cap: 'round', cls: 'sk-steel-wing' });
  return s;
}

// Rahmenschalung im Schnitt durch das Elementfeld: Schalhaut, dahinter das senkrechte Randprofil in Ansicht, im
// Schnitt die waagrechten Rahmen- und Querprofile als Hohlprofile. parts: Elementhöhen [m] von unten, Y: m → px,
// sc: px/m. Lage der Querprofile schematisch (gleichmässig, höchstens alle 0.35 m).
export function panelSection(K, face, dir, yT, y0, depth, parts, Y, sc) {
  const { S, pal, w } = K;
  const tS = clamp(depth * 0.2, 2.4, 4.5);
  let wood = sheathingV(K, face, face + dir * tS, yT, y0);
  const xa = face + dir * tS;
  const xb = face + dir * depth;
  let steel = K.box(xa, xb, yT, y0 - yT, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-view sk-panel-frame' });
  // Nut des Randprofils (Ansicht)
  steel += K.line(xa + dir * (depth - tS) * 0.62, yT, xa + dir * (depth - tS) * 0.62, y0, pal.steelLine, w.thin, { cls: 'sk-steel-line' });
  const hollow = (yc, h, d) => {
    const x1 = xa + dir * d;
    let b = K.box(xa, x1, yc - h / 2, h, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel' });
    if (h >= 4.4 && Math.abs(d) >= 7) b += K.box(xa + dir * 1.5, x1 - dir * 1.5, yc - h / 2 + 1.5, h - 3, { fill: pal.paper, stroke: 'none', cls: 'sk-paper' });
    return b;
  };
  const dF = depth - tS;
  let z = 0;
  parts.forEach((h, i) => {
    const hp = clamp(0.06 * sc, 4.4, 7);
    // Rahmenprofil unten und oben, dazwischen Querprofile
    steel += hollow(Y(z) - hp / 2, hp, dF) + hollow(Y(z + h) + hp / 2, hp, dF);
    const n = Math.max(1, Math.round(h / 0.35));
    for (let j = 1; j < n; j++) steel += hollow(Y(z + (h * j) / n), clamp(0.04 * sc, 3.4, 5), dF * 0.82);
    z += h;
    if (i < parts.length - 1) steel += K.line(xa, Y(z), xb, Y(z), pal.steelLine, w.mid, { cls: 'sk-panel-joint' });
  });
  return { wood, steel, tS };
}

// ---------- Stützbock ----------

// Anker je Art (Katalog): gerade einbetoniert, Schlaufe, Betonanker mit Innengewinde, Hülse eingeklebt,
// Einschlaganker, Felsanker. len: Einbindung längs des Stabs [m] – Setztiefe h_ef aus dem Katalog, bei
// einbetonierten Stäben Richtmass für die Skizze.
export function anchorKind(base) {
  if (!base) return { kind: 'cast', len: 0.4 };
  const de = Array.isArray(base.name) ? base.name[0] : String(base.name || '');
  if (base.kind === 'cast') {
    if (/schlaufe/i.test(de)) return { kind: 'loop', len: 0.36 };
    if (/Betonanker/.test(de)) return { kind: 'sleeve', len: 0.12 };
    return { kind: 'cast', len: 0.4 };
  }
  if (base.kind === 'bonded') return { kind: 'bonded', len: (base.hef || 160) / 1000 };
  if (base.kind === 'dropin') return { kind: 'dropin', len: (base.hef || 80) / 1000 };
  if (base.kind === 'rock') return { kind: 'rock', len: (base.hef || 200) / 1000 };
  return { kind: 'cast', len: 0.4 };
}

// Ankerstab schräg unter φ: Austritt aus der Platte bei (xE, yE), k px/m. Über der Platte bis t2 [m] längs des Stabs,
// bei t1 Ankerplatte und Mutter, darunter auf Wunsch der Ankerriegel (zwei U quer zum Stab, im Schnitt); in der
// Platte der Anker nach Art (Stab mit Mutter, Schlaufe, Hülse im Mörtel, Spreizhülse).
export function slabAnchor(K, { xE, yE, phi, k, t1, t2, base, waler }) {
  const { S, pal, w } = K;
  const ph = (phi * Math.PI) / 180;
  const ux = Math.cos(ph);
  const uy = -Math.sin(ph); // längs des Stabs nach oben (zur Bockseite hin)
  const nx = Math.sin(ph);
  const ny = Math.cos(ph); // quer zum Stab
  const pt = (t, n = 0) => [xE + ux * t * k + nx * n, yE + uy * t * k + ny * n];
  const P = (t, n = 0) => pt(t, n).map(r1).join(',');
  // Rechteck längs des Stabs von ta bis tb [m], halbe Breite hw [px]
  const box = (ta, tb, hw, cls, fill, stroke, sw = w.thin + 0.3) => `<path class="${cls}" d="M${P(ta, -hw)} L${P(tb, -hw)} L${P(tb, hw)} L${P(ta, hw)} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  const steel = S.base('steel');
  const a = anchorKind(base);
  const te = -a.len; // Ende in der Platte
  const rodW = clamp(((base && base.d) || 15) / 1000 * k, 1.8, 3);
  let s = '';
  // in der Platte: Bohrloch bzw. Mörtel, dann Hülse oder Stab
  if (a.kind === 'bonded' || a.kind === 'rock' || a.kind === 'dropin') s += box(te - 0.01, 0, 4.2, 'sk-mortar', pal.paper, pal.concreteLine, w.thin + 0.1);
  if (a.kind === 'bonded' || a.kind === 'dropin' || a.kind === 'sleeve') {
    s += box(te, 0, 2.8, 'sk-steel', steel, pal.steelLine);
    if (a.kind === 'sleeve') s += box(te, te + 0.02, 5.5, 'sk-steel-dark', pal.steelLine, pal.steelLine); // Ankerteller
  } else if (a.kind === 'rock') {
    s += `<path class="sk-tie-rod" d="M${P(te)} L${P(0)}" stroke="${pal.react}" stroke-width="${r1(rodW)}"/>`;
    s += box(te, te + Math.min(0.08, a.len * 0.4), 3.6, 'sk-steel', steel, pal.steelLine); // Spreizhülse
  } else {
    s += `<path class="sk-tie-rod" d="M${P(te)} L${P(0)}" stroke="${pal.react}" stroke-width="${r1(rodW)}"/>`;
    if (a.kind === 'loop') {
      // Schlaufe am Ende
      const [cx, cy] = pt(te - 0.035);
      s += `<ellipse class="sk-tie-rod" cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(0.035 * k + 1)}" ry="4" transform="rotate(${r1(-phi)} ${r1(cx)} ${r1(cy)})" fill="none" stroke="${pal.react}" stroke-width="1.6"/>`;
    } else {
      s += box(te, te + 0.015, 3.2, 'sk-steel-dark', pal.steelLine, pal.steelLine); // Mutter am Ende
    }
  }
  // über der Platte: Stab, Ankerriegel (zwei U im Schnitt), Ankerplatte, Flügelmutter
  s += `<path class="sk-tie-rod" d="M${P(0)} L${P(t2)}" stroke="${pal.react}" stroke-width="${r1(rodW + 0.2)}"/>`;
  if (waler) {
    const hw = 0.075 * k;
    const g = Math.max(2.4, rodW + 1.2);
    if (hw - g > 2.5) {
      s += box(t1 - 0.075, t1 - 0.005, hw, 'sk-paper', pal.paper, 'none', 0);
      for (const sg of [-1, 1]) s += `<path class="sk-steel" d="M${P(t1 - 0.075, sg * g)} L${P(t1 - 0.005, sg * g)} L${P(t1 - 0.005, sg * hw)} L${P(t1 - 0.075, sg * hw)} Z" fill="${steel}" stroke="${pal.steelLine}" stroke-width="${w.thin + 0.3}" stroke-linejoin="round"/>`;
    } else {
      s += box(t1 - 0.075, t1 - 0.005, hw, 'sk-steel', steel, pal.steelLine);
    }
  }
  s += box(t1, t1 + 0.02, Math.max(5, 0.06 * k), 'sk-steel', steel, pal.steelLine);
  s += box(t1 + 0.02, t1 + 0.055, 3.2, 'sk-steel-dark', pal.steelLine, pal.steelLine);
  // Flügel der Mutter
  s += `<path class="sk-steel-wing" d="M${P(t1 + 0.03, 3)} L${P(t1 + 0.05, 7)} M${P(t1 + 0.03, -3)} L${P(t1 + 0.05, -7)}" fill="none" stroke="${pal.steelLine}" stroke-width="1.8" stroke-linecap="round"/>`;
  return { s, depth: a.len * Math.sin(ph) * k, kind: a.kind };
}

// Dreiecksrahmen ohne Zeichnung des Herstellers, in m ab der Vorderkante des Stiels (x nach hinten, z nach oben):
// Stiel, Fussträger, Hauptstrebe vom Anschluss h_d zum hinteren Fuss, dazu Füllstäbe und die Fussspindel hinten.
// fz staucht die Profilmasse (niedrige Wände in grossem Massstab), phi: Winkel des Ankers (Lage der Ankerplatte
// über dem Fussträger).
export function genericFrame(top, hd, b, fz = 1, phi = 45) {
  const p = 0.12 * fz; // Stielbreite
  const zc = 0.11 * fz; // Achse des Fussträgers
  const hz = Math.max(Math.min(hd, top), zc);
  const boxes = [[0, p, 0, top], [p, b + 0.1 * fz, 0.05 * fz, 0.17 * fz]];
  const bars = [[p / 2, hz, b, zc, 0.09 * fz]];
  if (hz > 0.9 && b > 0.9) {
    // Füllstäbe: Riegel in halber Höhe bis zur Strebe, von dort Pfosten auf den Fussträger
    const xm = p / 2 + (b - p / 2) * 0.5;
    const zm = zc + (hz - zc) * 0.5;
    bars.push([p / 2, zm, xm, zm, 0.06 * fz], [xm, zm, xm, zc, 0.06 * fz]);
  }
  // Fussspindel und Fussplatte hinten
  bars.push([b, zc, b, 0.02 * fz, 0.04 * fz]);
  boxes.push([b - 0.09 * fz, b + 0.09 * fz, 0, 0.02 * fz]);
  const plate = (0.17 * fz) / Math.sin((phi * Math.PI) / 180) + 0.035;
  return { boxes, bars, hd: hz, rear: b, plate, rod: plate + 0.1 };
}

// Bock im Schnitt (Ansicht von der Seite): Kästen (Stiel, Aufstockung, Fussträger, Fuss) als Profile mit
// Flanschlinien und Lochreihe, Stäbe (Streben, Spindeln) als Rohre mit Bolzen an den Enden. PX, PZ: m → px; k px/m.
export function braceShape(K, shp, PX, PZ, k) {
  const { pal, w } = K;
  let s = '';
  for (const [xa, xb, za, zb] of shp.boxes) {
    const y = PZ(zb);
    const h = PZ(za) - y;
    if (h < 0.8) continue;
    const wd = (xb - xa) * k;
    const x = PX(xa);
    s += `<rect class="sk-post" x="${r1(x)}" y="${r1(y)}" width="${r1(wd)}" height="${r1(h)}" fill="${K.braceFill}" stroke="${pal.brace}" stroke-width="${w.edge}" stroke-linejoin="round"/>`;
    // Flanschlinien des Profils längs der langen Seite
    const tall = h >= wd;
    const short = tall ? wd : h;
    if (short >= 6) {
      const o = clamp(short * 0.2, 1.4, 3);
      s += tall
        ? K.path(`M${r1(x + o)},${r1(y)} V${r1(y + h)} M${r1(x + wd - o)},${r1(y)} V${r1(y + h)}`, { stroke: pal.brace, width: w.thin, cls: 'sk-brace-line' })
        : K.path(`M${r1(x)},${r1(y + o)} H${r1(x + wd)} M${r1(x)},${r1(y + h - o)} H${r1(x + wd)}`, { stroke: pal.brace, width: w.thin, cls: 'sk-brace-line' });
    }
    // Lochreihe in Stiel und Aufstockung (hohe Kästen)
    if (h > 1.0 * k && wd >= 6) {
      const cx = PX((xa + xb) / 2);
      for (let z = za + 0.15; z < zb - 0.08; z += 0.25) {
        if (PZ(z) < y + 3) break;
        s += K.circle(cx, PZ(z), 1.2, { fill: pal.paper, stroke: pal.brace, width: w.thin, cls: 'sk-pin' });
      }
    }
  }
  for (const [x1, z1, x2, z2, bw] of shp.bars) {
    const wp = Math.max(3.4, bw * k);
    const d = `x1="${r1(PX(x1))}" y1="${r1(PZ(z1))}" x2="${r1(PX(x2))}" y2="${r1(PZ(z2))}"`;
    s += `<line class="sk-brace-out" ${d} stroke="${pal.brace}" stroke-width="${r1(wp)}" stroke-linecap="round"/>`;
    s += `<line class="sk-brace-in" ${d} stroke="${K.braceFill}" stroke-width="${r1(Math.max(1, wp - 2 * w.edge))}" stroke-linecap="round"/>`;
    // Mittellinie (Systemlinie des Stabs)
    if (wp >= 6) s += `<line class="sk-brace-axis" ${d} stroke="${pal.brace}" stroke-width="${w.thin}" stroke-dasharray="${K.lw.axis}" stroke-opacity="0.75"/>`;
  }
  for (const [x1, z1, x2, z2] of shp.bars) {
    for (const [x, z] of [[x1, z1], [x2, z2]]) s += K.circle(PX(x), PZ(z), 2.2, { fill: pal.paper, stroke: pal.brace, width: w.edge, cls: 'sk-pin' });
  }
  return s;
}

// Hinterkante des Bocks in Höhe z [m] (für Höhenlinien rechts davon)
export function shapeBackAt(shp, z) {
  let x = -Infinity;
  for (const [xa, xb, za, zb] of shp.boxes) if (z >= za - 1e-9 && z <= zb + 1e-9) x = Math.max(x, xb);
  for (const [x1, z1, x2, z2] of shp.bars) {
    const lo = Math.min(z1, z2);
    const hi = Math.max(z1, z2);
    if (z < lo - 1e-9 || z > hi + 1e-9 || hi - lo < 1e-9) continue;
    x = Math.max(x, x1 + ((z - z1) / (z2 - z1)) * (x2 - x1));
  }
  return x;
}

// Strebe mit dem höchsten Anschluss (Beschriftung S, Mass h_d)
export const topBar = (shp) => shp.bars.reduce((a, b) => (Math.max(b[1], b[3]) > Math.max(a[1], a[3]) ? b : a));

// ---------- Querschnitte ----------

// Abbildung lokaler Koordinaten (u quer, v in die Tiefe) auf das Bild: o = { x, y, ux, uy, vx, vy }
const mapper = (o) => (u, v) => [o.x + u * o.ux + v * o.vx, o.y + u * o.uy + v * o.vy];
const arc = (cx, cy, r, a0, a1, n = 4) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
});

// Holzträger im Querschnitt (I aus zwei Gurten und Steg, Gitterträger, Kantholz). o: Ursprung in der Mitte der
// Gurtfläche an der Schalhaut, u quer, v vom Beton weg; k px/mm. beam: { h, bf, tf, tw, lattice, rect }
export function beamCross(K, o, k, beam, { fine = true } = {}) {
  const { S, pal, w } = K;
  const M = mapper(o);
  const poly = (pts) => pts.map(([u, v]) => M(u * k, v * k));
  const bf = beam.bf;
  const h = beam.h;
  const sw = fine ? w.cut : w.edge;
  if (beam.rect) return S.area('timber', { points: poly([[-bf / 2, 0], [bf / 2, 0], [bf / 2, h], [-bf / 2, h]]) }, { cls: 'sk-wood', width: sw });
  const tf = beam.tf;
  const tw = beam.tw || 25;
  let s = '';
  // Steg zuerst (greift in die Gurte ein), dann die Gurte
  if (beam.lattice) {
    // Gitterträger: Strebe in Ansicht (hinter dem Schnitt)
    const pts = poly([[-tw / 2, tf], [tw / 2, tf], [tw / 2, h - tf], [-tw / 2, h - tf]]);
    s += S.area('timberLong', { points: pts }, { cls: 'sk-wood-face', width: w.thin + 0.2 });
  } else {
    const pts = poly([[-tw / 2, tf], [tw / 2, tf], [tw / 2, h - tf], [-tw / 2, h - tf]]);
    s += `<polygon class="sk-wood" points="${pts.map((p) => p.map(r1).join(',')).join(' ')}" fill="${pal.plywood}"/>`;
    if (fine && S.hatched) {
      // Lagen des Stegs längs
      const [p1, p2] = [M(0, (tf + 2) * k), M(0, (h - tf - 2) * k)];
      const n = M(k * tw * 0.22, 0);
      const dx = n[0] - o.x;
      const dy = n[1] - o.y;
      s += K.path(`M${r1(p1[0] - dx)},${r1(p1[1] - dy)} L${r1(p2[0] - dx)},${r1(p2[1] - dy)} M${r1(p1[0] + dx)},${r1(p1[1] + dy)} L${r1(p2[0] + dx)},${r1(p2[1] + dy)}`, { stroke: pal.woodLine, width: K.lw.hatch, cls: 'sk-wood-line' });
    }
    s += `<polygon class="sk-wood-edge" points="${pts.map((p) => p.map(r1).join(',')).join(' ')}" fill="none" stroke="${pal.woodLine}" stroke-width="${fine ? w.mid : w.thin + 0.2}"${beam.tw ? '' : ` stroke-dasharray="${K.lw.hidden}"`} stroke-linejoin="round"/>`;
  }
  // Gurte: Holz im Querschnitt, Kanten gefast
  const c = fine ? Math.min(3, tf * 0.1) : 0;
  for (const v0 of [0, h - tf]) {
    const pts = c ? [[-bf / 2 + c, v0], [bf / 2 - c, v0], [bf / 2, v0 + c], [bf / 2, v0 + tf - c], [bf / 2 - c, v0 + tf], [-bf / 2 + c, v0 + tf], [-bf / 2, v0 + tf - c], [-bf / 2, v0 + c]] : [[-bf / 2, v0], [bf / 2, v0], [bf / 2, v0 + tf], [-bf / 2, v0 + tf]];
    s += S.area(fine ? 'timber' : 'timberLong', { points: poly(pts) }, { cls: 'sk-wood', width: sw });
    // Zapfen des Stegs im Gurt (verdeckt)
    if (fine && !beam.lattice) {
      const e = tf * 0.45;
      const [va, vb] = v0 === 0 ? [tf - e, tf] : [h - tf, h - tf + e];
      const q = poly([[-tw / 2, vb], [-tw / 2, va], [tw / 2, va], [tw / 2, vb]]);
      s += K.path(`M${q.map((p) => p.map(r1).join(',')).join(' L')}`, { stroke: pal.woodLine, width: w.thin, dash: '3 2', cls: 'sk-wood-line' });
    }
  }
  return s;
}

// Walzprofil im Schnitt. U: Steg aussen bei v = 0, Flansche in +v, Flanschneigung (UPN) und Rundungen angedeutet.
// I: Flansche bei u = 0 und u = h, Steg in der Mitte, Ausrundung. o: Ursprung, u längs der Profilhöhe h; k px/mm.
export function steelCross(K, o, k, prof, { cls = 'sk-steel' } = {}) {
  const M = mapper(o);
  const { h, b, tw, tf } = prof;
  let pts;
  if (/^U/.test(prof.name)) {
    const tap = /^UPN/.test(prof.name) ? 0.22 : 0;
    const tT = tf * (1 - tap);
    const tR = tf * (1 + tap);
    const r2 = Math.min(prof.r2 || tf / 2, tT * 0.8);
    const rr = Math.min(prof.r || tf, (h - 2 * tR) / 2, (b - tw) / 2);
    pts = [[0, 0], [h, 0], [h, b],
      ...arc(h - tT + r2, b - r2, r2, 90, 180), ...arc(h - tR - rr, tw + rr, rr, 0, -90),
      ...arc(tR + rr, tw + rr, rr, -90, -180), ...arc(tT - r2, b - r2, r2, 0, 90), [0, b]];
  } else {
    const rr = Math.min(prof.r || tf, (h - 2 * tf) / 2, (b - tw) / 2);
    const hb = b / 2;
    const hw = tw / 2;
    pts = [[0, -hb], [0, hb], [tf, hb],
      ...arc(tf + rr, hw + rr, rr, 180, 270), ...arc(h - tf - rr, hw + rr, rr, 270, 360), [h - tf, hb], [h, hb], [h, -hb], [h - tf, -hb],
      ...arc(h - tf - rr, -hw - rr, rr, 0, 90), ...arc(tf + rr, -hw - rr, rr, 90, 180), [tf, -hb]];
  }
  const d = `M${pts.map(([u, v]) => M(u * k, v * k).map(r1).join(',')).join(' L')} Z`;
  return K.S.area('steel', { d }, { cls, width: K.w.edge });
}
