// Schaler – Bauteile der Schalungs-Skizzen, gezeichnet mit dem Werkzeugkasten aus figure-kit.js:
//   im Schnitt senkrecht zur Wand: Schalhaut, Träger längs geschnitten (Gurte und Steg bzw. Gitterstreben), Gurt aus
//   zwei U mit Spalt, Anker mit Hüllrohr, Ankerplatte und Flügelmutter, Rahmenelement mit Hohlprofilen, Stützbock
//   (nach der Zeichnung des Herstellers oder als Dreiecksrahmen), Anker in der Bodenplatte;
//   im Querschnitt: Holzträger als I, Walzprofile (U mit Flanschneigung und Rundungen, I mit Ausrundung).
// Eigene Zeichnungen: Formen nur nachempfunden, Masse aus catalog.js. K = drawKit(…).
import { r1, clamp } from './figure-kit.js';

// ---------- Farben der Schalungsträger ----------
// Träger der Hersteller in ihrer Farbe wie die Rahmenschalung (figure-panel.js), nach Herstellerfotos (abgerufen
// 23.12.2026, Farbwert nach Augenmass); chord: Gurte, web: Steg (wie bisher heller als die Gurte, damit man die Teile
// unterscheidet; Gitterträger: Strebe in Ansicht):
//   Doka H20 top/eco/pro  gelb lasiert (doka.com, Broschüre LL_Traeger_H20_top_de_210309_web.pdf)
//   Doka XT20             Gurte gelb, Steg grau beschichtet (direct.doka.com, PR_Holzschalungstraeger_XT20.pdf)
//   PERI GT 24            goldgelb lasiert (peri.ltd.uk, products/gt24-formwork-girder)
//   PERI VT 20 Alpha 3S   gelb lasiert (peri.ltd.uk, products/vt20-alpha-3s)
//   Hünnebeck H 20        gelb lasiert, wärmer (huennebeck.com, H 20 und GF 24 Grossflächenschalung)
//   ULMA VM-20            zitronengelb lasiert (ulmaconstruction.com, timber-beams-vm-20)
// Musterlösung H 20 (kein Produkt) und Kantholz bleiben naturholzfarben. Holzmaserung und Jahresringe bleiben (lasiertes
// Holz). In den Papierstilen ohne Farbe; dunkle Gegenstücke im Block .sk-fw von css/schaler.css.
const BEAM_TONES = [
  [/^doka-h20/, { chord: '#f7d308', web: '#fbe984' }],
  [/^doka-xt20$/, { chord: '#f7d308', web: '#b9bbbb' }],
  [/^peri-gt24$/, { chord: '#f5b800', web: '#fadc80' }],
  [/^peri-vt20$/, { chord: '#f2c618', web: '#f9e38c' }],
  [/^hb-h20$/, { chord: '#e8bc20', web: '#f4de90' }],
  [/^ulma-vm20$/, { chord: '#f2df1f', web: '#f9ef8f' }],
];
export const beamTone = (id) => (BEAM_TONES.find(([re]) => re.test(id || '')) || [null, null])[1];
// Farben eines Trägers (beam aus beamOf in figure.js, mit tone) im Stil von K: Herstellerfarbe nur in den farbigen
// Stilen, sonst Holz. chord: Gurte, web: Steg im Querschnitt, face: Steg im Längsschnitt; tone: null = Holz
export function beamColors(K, beam) {
  const { S, pal } = K;
  const t = !S.paper && beam && beam.tone ? beam.tone : null;
  return t ? { chord: t.chord, web: t.web, face: t.web, tone: t } : { chord: pal.wood, web: pal.plywood, face: pal.woodFace, tone: null };
}

// ---------- Schnitt senkrecht zur Wand ----------

// Schalhaut (Mehrschichtplatte) im Schnitt, senkrecht stehend zwischen xa und xb
export const sheathingV = (K, xa, xb, yT, y0) => K.S.area('plywood', { x: Math.min(xa, xb), y: yT, w: Math.abs(xb - xa), h: y0 - yT }, { cls: 'sk-wood', width: Math.abs(xb - xa) < 3 ? K.w.thin + 0.2 : K.w.edge });

// Senkrechter Träger längs geschnitten zwischen xa (Schalhaut) und xb (Gurtseite): zwei Gurte, dazwischen der Steg
// (Vollwand) oder die Gitterstreben (Gitterträger); Kantholz als ein Stück. kind: { lattice, rect, tone }
export function beamLong(K, xa, xb, yT, y0, kind = {}) {
  const { pal, w } = K;
  const col = beamColors(K, kind);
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
    s += K.path(d, { stroke: pal.woodLine, width: t + 1, join: 'miter' }) + K.path(d, { stroke: col.chord, width: Math.max(0.6, t - 0.4), join: 'miter', cls: 'sk-wood-in' });
  } else {
    s += K.rect(a + c, yT, wd - 2 * c, H, { fill: col.face, stroke: 'none', cls: 'sk-wood-face' });
  }
  // Gurte: Holz längs geschnitten
  for (const x of [a, a + wd - c]) {
    s += K.patRect(x, yT, c, H, col.chord, wd >= 12 ? K.pats.grainV() : null, 'sk-wood');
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

// Spritzbetonschale an der senkrechten Baugrubenwand, das Erdreich links davon (einhäuptig): glatte Vorderseite bei
// xF (dagegen wird betoniert), Rückseite rau, weil der Spritzbeton dem Aushub folgt, dahinter der Erdkamm. Darin die
// Körnung (Material „shotcrete“) und eine Baustahlmatte (Längsstab, Querstäbe im Schnitt als Punkte). Oben
// abgebrochen (die Baugrubenwand geht weiter), unten bis yBot (Unterkante Bodenplatte). Dicke t in px – nur
// Darstellung, geht nicht in die Rechnung ein. back(y): x der Rückseite, für den Erdkamm unter der Platte.
export function shotcreteV(K, xF, yTop, yBot, t) {
  const { S, pal, w, lw } = K;
  const back = (y) => xF - t + 1.2 * Math.sin(y * 0.21) + 0.8 * Math.sin(y * 0.57 + 1.1);
  const ys = [];
  for (let y = yBot; y > yTop + 1.5; y -= 3) ys.push(y);
  ys.push(yTop);
  const rough = ys.map((y) => [back(y), y]);
  // Bruchkante oben: kleiner Zickzack von der Rückseite zur Vorderseite
  const xb = back(yTop);
  const zig = [[xb + (xF - xb) * 0.35, yTop - 2.6], [xb + (xF - xb) * 0.66, yTop + 2.6]];
  let s = S.area('shotcrete', { points: [[xF, yBot], ...rough, ...zig, [xF, yTop]] }, { cls: 'sk-shot', width: 0 });
  // Baustahlmatte etwas vor der Mitte: Längsstab, Querstäbe alle 8 px
  const xm = xF - t * 0.42;
  s += K.line(xm, yTop + 4, xm, yBot - 3, pal.steelLine, w.thin + 0.1, { cls: 'sk-shot-mesh' });
  let dots = '';
  for (let y = yTop + 7; y <= yBot - 4; y += 8) dots += `M${r1(xm)},${r1(y)}h0`;
  s += K.path(dots, { stroke: pal.steelLine, width: 2, cap: 'round', cls: 'sk-shot-mesh' });
  // Kanten: Vorderseite und Unterkante als Schnittkante, Rückseite als Erdlinie mit Erdkamm, oben Bruchlinie
  s += K.path(`M${r1(xF)},${r1(yTop)} V${r1(yBot)} H${r1(back(yBot))}`, { stroke: pal.concreteLine, width: w.cut, cls: 'sk-shot-edge', join: 'miter' });
  s += K.path(`M${rough.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' L')}`, { stroke: pal.ground, width: w.edge + 0.25, cls: 'sk-ground' });
  let comb = '';
  for (let y = yTop + 6; y <= yBot - 3; y += 9) comb += `M${r1(back(y) - 1)},${r1(y)} l-5.5,5.5`;
  s += K.path(comb, { stroke: pal.ground, width: lw.hatch + 0.3, cls: 'sk-comb' });
  s += K.path(`M${r1(xb)},${r1(yTop)} L${zig.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' L')} L${r1(xF)},${r1(yTop)}`, { stroke: pal.muted, width: w.thin + 0.4, cls: 'sk-break sk-shot-break', join: 'miter' });
  return { s, back };
}

// Flügelmutter von der Seite, längs der Stabachse: at(t, n) → [x, y] mit t längs des Stabs ab der Auflage nach aussen
// und n quer dazu (px); sc vergrössert alles (Querschnitt des Gurts). Mutter als Kegel mit gefaster Stirn, zwei
// Flügel als Lappen quer zum Stab (ein Element sk-steel-wing), dazu das Stabende mit Gewinde von der Mutter bis
// t = stub (der rote Stab selbst kommt vom Aufrufer). Eigene Zeichnung, Form nur nachempfunden.
export const NUT_L = 5.5;
export function wingNutSide(K, at, { sc = 1, stub = 0, rod = 2 } = {}) {
  const { pal, w } = K;
  const P = (t, n) => at(t * sc, n * sc).map(r1).join(',');
  const L = NUT_L;
  const h0 = 4.6;
  const h1 = 3;
  const c = 0.7;
  let s = '';
  if (stub > (L + 1.6) * sc) {
    let th = '';
    for (let t = L + 1.2; t * sc < stub - 1; t += 1.6) th += `M${P(t, -rod / 2 / sc)} L${P(t + 0.8, rod / 2 / sc)}`;
    if (th) s += `<path class="sk-thread" d="${th}" fill="none" stroke="${pal.paper}" stroke-width="${r1(0.5 * Math.sqrt(sc))}"/>`;
  }
  s += `<path class="sk-steel-dark" d="M${P(0, -h0)} L${P(L - c, -h1)} L${P(L, c - h1)} L${P(L, h1 - c)} L${P(L - c, h1)} L${P(0, h0)} Z" fill="${pal.steelLine}" stroke="${pal.steelLine}" stroke-width="${r1(w.thin * Math.sqrt(sc))}" stroke-linejoin="round"/>`;
  // Flügel: am Hals schmaler, nach aussen breiter mit rundem Rand (wie die Ohren einer Flügelmutter)
  const lobe = (g) => `M${P(1.3, g * 3.6)} L${P(0.7, g * 7.8)} Q${P(0.6, g * 10)} ${P(2.6, g * 10)} Q${P(4.7, g * 10)} ${P(4.6, g * 7.8)} L${P(4, g * 3.2)} Z`;
  s += `<path class="sk-steel-wing" d="${lobe(-1)} ${lobe(1)}" fill="${pal.steelLine}" stroke="${pal.steelLine}" stroke-width="${r1(0.6 * Math.sqrt(sc))}" stroke-linejoin="round"/>`;
  return s;
}

// Flügelmutter von vorn (Blick auf die Ankerplatte): zwei Lappen links und rechts, die Mutter als Ring um den Stab
// (Radius r) und das Stabende als Punkt; Farbe der Anker. Die Klassen tragen das dunkle Thema (schaler.css).
export function wingNutFront(K, cx, cy, r, color) {
  const { pal } = K;
  const tip = r + 3.6;
  const lobe = (g) => `M${r1(cx + g * r * 0.75)},${r1(cy - r * 0.7)} L${r1(cx + g * (tip - 1))},${r1(cy - 1.6)} Q${r1(cx + g * (tip + 0.6))},${r1(cy)} ${r1(cx + g * (tip - 1))},${r1(cy + 1.6)} L${r1(cx + g * r * 0.75)},${r1(cy + r * 0.7)} Z`;
  return `<path class="sk-tie-wing" d="${lobe(-1)} ${lobe(1)}" fill="${color}" stroke="${color}" stroke-width="0.6" stroke-linejoin="round"/>`
    + `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${pal.paper}" stroke="${color}" stroke-width="1.6"/>`
    + `<path d="M${r1(cx)},${r1(cy)} h0.01" fill="none" stroke="${color}" stroke-width="${r1(Math.max(2.4, r * 0.75))}" stroke-linecap="round"/>`;
}

// Ankerplatte mit Flügelmutter an der Fläche x (dir: nach aussen), Plattenhöhe plateH: Platte mit gerundeten Ecken,
// davor der flache Kragen (Superplatte), dann die Mutter; der Stab steht bis x + dir · stub mit Gewinde darüber hinaus
export function tieHead(K, x, y, dir, plateH = 18, { stub = 0, rod = 2 } = {}) {
  const { S, pal, w } = K;
  const p = 2.6;
  const kr = 1.6;
  let s = K.box(x, x + dir * p, y - plateH / 2, plateH, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel', rx: 0.7 });
  const a = x + dir * p;
  const hk = Math.max(5.6, plateH * 0.3);
  s += K.path(`M${r1(a)},${r1(y - hk)} L${r1(a + dir * kr)},${r1(y - 5.2)} V${r1(y + 5.2)} L${r1(a)},${r1(y + hk)} Z`, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.2, cls: 'sk-steel sk-tie-collar' });
  const b = a + dir * kr;
  return s + wingNutSide(K, (t, n) => [b + dir * t, y + n], { stub: stub - p - kr, rod });
}

// Rahmenschalung (Element im Schnitt und in der Ansicht, Riegel): figure-panel.js

// Stützbock (Bock, Anschlüsse, Anker in der Platte): figure-brace.js

// ---------- Querschnitte ----------

// Abbildung lokaler Koordinaten (u quer, v in die Tiefe) auf das Bild: o = { x, y, ux, uy, vx, vy }
const mapper = (o) => (u, v) => [o.x + u * o.ux + v * o.vx, o.y + u * o.uy + v * o.vy];
const arc = (cx, cy, r, a0, a1, n = 4) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
});

// Holzträger im Querschnitt (I aus zwei Gurten und Steg, Gitterträger, Kantholz). o: Ursprung in der Mitte der
// Gurtfläche an der Schalhaut, u quer, v vom Beton weg; k px/mm. beam: { h, bf, tf, tw, lattice, rect, tone }
export function beamCross(K, o, k, beam, { fine = true } = {}) {
  const { S, pal, w } = K;
  const col = beamColors(K, beam);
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
    s += S.area('timberLong', { points: pts }, { cls: 'sk-wood-face', width: w.thin + 0.2, fill: col.tone ? col.web : null });
  } else {
    const pts = poly([[-tw / 2, tf], [tw / 2, tf], [tw / 2, h - tf], [-tw / 2, h - tf]]);
    s += `<polygon class="sk-wood" points="${pts.map((p) => p.map(r1).join(',')).join(' ')}" fill="${col.web}"/>`;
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
    s += S.area(fine ? 'timber' : 'timberLong', { points: poly(pts) }, { cls: 'sk-wood', width: sw, fill: col.tone ? col.chord : null });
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
