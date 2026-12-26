// Schaler – Skizzen des Schalungsdrucks als SVG, gezeichnet wie ein Werkplan in den Stilen aus sketch-style.js
// (Einfach, Schraffur, Lehrbuch, Sepia, Tusche; Menü „Stil“ an der Skizze):
//   pressureFigure       Schnitt senkrecht zur Wand – Frischbeton, Schalhaut, Träger längs geschnitten, Gurte aus zwei U,
//                        Anker mit Platte und Flügelmutter bzw. Stützbock mit Anker in der Platte; daneben das
//                        Druckbild am Träger mit Lagern und Lagerkräften
//   beamFigure           Querkraft, Moment und Biegelinie im Höhenmassstab des Schnitts
//   frontFigure          Ansicht von aussen – Träger, Gurte, Ankerstellen bzw. Stützböcke, vermasst
//   columnPlanFigure     Stütze: Grundriss auf Höhe eines Gurts
//   slabPlanFigure       einhäuptig: Grundriss der Bodenplatte mit Böcken und Ankern
//   memberSectionFigure  Querschnitte von Träger und Gurt aus den Datenblättern
//   buoyancyFigure       Auftrieb – Querschnitt mit Auftrieb und Eigengewicht
// Linienstärken wie im Plan: Geschnittenes breit umrandet und schraffiert, Teile in Ansicht mittel, Masse und Achsen
// fein; verdeckte Kanten gestrichelt, Achsen strichpunktiert. Zahlen stehen auf Schildern in Papierfarbe.
// Helfer in figure-kit.js, Bauteile in figure-parts.js. Lage, Koten und Zahlen kommen aus der Rechnung.
import { L } from './i18n.js';
import { pressureAt } from './pressure.js';
import { COLUMN_TIE_CLEAR, spreadPoints } from './formwork.js';
import { BEAMS, TIES, nm, frameGap, walerCross } from './catalog.js';
import { drawKit, lengthAxis, textWidth, r1, f, fm, clamp, DIM_STYLE } from './figure-kit.js';
import { dimLine, dimSlash, extLine } from '../shared/dimension.js';
import { sheathingV, beamLong, walerU, walerSingle, tieSleeve, tieHead, wingNutSide, wingNutFront, beamCross, steelCross, shotcreteV, beamTone, beamColors } from './figure-parts.js';
import { panelSystem, panelDepthPx, panelInsetPx, panelSection, panelWaler, panelFront, panelTie, panelPlan } from './figure-panel.js';
import { anchorKind, slabAnchor, genericFrame, braceShape, shapeBackAt, topBar, anchorSeat } from './figure-brace.js';
import { resText } from './solution.js';

// Tiefe der Trägerschalung im Schnitt [px]: Schalhaut 4, Träger 22, Gurt 14
const DEPTH = 40;
// Rahmenschalung: Rahmentiefe je System aus figure-panel.js (panelDepthPx); mit Stützböcken dahinter der Riegel im
// wahren Massstab (panelBraceGeo)

// Träger der Eingabe: Art für den Längsschnitt und Masse für den Querschnitt, tone: Farbe des Herstellers (figure-parts.js)
function beamOf(model) {
  const m = model.members;
  const type = m && m.beam ? m.beam.type : null;
  const cat = BEAMS[type];
  if (cat) return { name: nm(cat.name), h: cat.h, bf: cat.bf, tf: cat.tf, tw: cat.tw, lattice: !!cat.lattice, tone: beamTone(type) };
  if (type === 'timber') return { name: L('Kantholz', 'Timber'), h: m.beam.h, bf: m.beam.b, rect: true };
  return null;
}
// Gurt der Eingabe: Flanschlänge b und Blechdicke [mm], Anzahl Profile
function walerOf(model) {
  const m = model.members;
  const wc = m && m.waler ? walerCross(m.waler.profile, m.waler.count) : null;
  return wc ? { b: wc.prof.b, h: wc.prof.h || 120, t: wc.prof.tw, n: wc.n, isU: /^U/.test(wc.prof.name) } : { b: 55, h: 120, t: 6, n: 2, isU: true };
}
// Rahmenschalung mit Stützböcken: Aufbau quer zur Wand im wahren Massstab [m] ab der Betonfläche – Rahmentiefe des
// Systems (dP), dahinter der Riegel in der Höhe seines Profils (dW); an seiner Rückseite (zF) steht die Vorderkante
// des Stiels. Daraus folgt die Lage des Bocks: zE = Austritt des Ankers (X ab der Betonfläche), dX = Verschiebung
// gegenüber dem X des Katalogs. Das X im Katalog gilt für die Zeichnung des Herstellers mit dessen Schalungsaufbau;
// gerechnet wird mit dem Hebelarm b, nicht mit X – die Skizze zeigt darum X und a der gezeichneten Lage.
// Schnitt (pressureFigure) und Grundriss (slabPlanFigure) nehmen dieselben Werte.
function panelBraceGeo(model, r) {
  if (!r.panel || !r.brace || model.system.kind !== 'single') return null;
  const sys = panelSystem(r.panel.id);
  const dW = walerOf(model).h / 1000;
  const zF = sys.depth + dW;
  const fr = r.brace.frame;
  const geo = fr && fr.geo && fr.geo.X !== undefined ? fr.geo : null;
  const shp = geo && fr.shape ? fr.shape : null;
  // Bock nach Zeichnung: Vorderkante aller Kästen an zF; nur mit X: Austritt 5 cm hinter der Stielvorderkante
  const zE = shp ? zF - Math.min(...shp.boxes.map((b) => b[0])) : geo ? zF + 0.05 : null;
  return { sys, dP: sys.depth, dW, zF, zE, dX: zE !== null ? zE - geo.X : 0 };
}
const polyPts = (pts) => pts.map((p) => p.map(r1).join(',')).join(' ');

// ---------- Schalungsdruck: Schnitt ----------
// Höhenmassstab des Schnitts: Querkraft und Moment daneben (beamFigure) nehmen denselben, damit die Lager auf
// einer Höhe liegen
export function sectionFrame(model, r) {
  const single = model.system.kind === 'single';
  const br = single ? r.brace : null;
  const Hpx = 360;
  // Bock aus dem Katalog mit Systemmassen (X, a ab Betonfläche): zwei Masslinien unter der Bodenplatte; mit Umriss
  // aus der Zeichnung des Herstellers (shape) massstäblich nachgezeichnet
  const geoF = br && br.frame && br.frame.geo ? br.frame.geo : null;
  const shp = br && br.frame && br.frame.shape && geoF && geoF.X !== undefined ? br.frame.shape : null;
  // Bock höher als die Schalung (MEVA STB 450 ab 3.70 m): ganz zeigen, das Bild wächst nach oben
  const zDraw = Math.max(r.top, shp ? Math.max(...shp.boxes.map((b) => b[3]), ...shp.bars.flatMap((b) => [b[1], b[3]])) : 0);
  // Massstab: Schalungshöhe auf 360 px, bei niedrigen Wänden höchstens 240 px/m (sonst wüchsen Anker und Bock aus dem Bild)
  const scaleY = Math.min(Hpx / zDraw, 240);
  const top = 44 + (zDraw - r.top) * scaleY;
  // Bodenplatte so dick, dass der schräge Anker (unter φ) darin Platz hat
  const embed = br && br.anchor ? anchorKind(br.cap ? br.cap.base : null) : null;
  const phi = br ? br.anchor.phi : 90;
  // Einhäuptig (Stützbock): Platte mindestens 30 cm wie eine übliche Bodenplatte, in der die Böcke verankert werden,
  // darunter 5 cm Magerbeton (LEAN) – beides massstäblich, nur Darstellung, nicht in der Rechnung
  const single30 = single ? Math.ceil(0.3 * scaleY) : 0;
  const SLAB = Math.max(26, single30, embed ? Math.ceil(embed.len * Math.sin((phi * Math.PI) / 180) * scaleY + 10) : 26);
  const LEAN = single ? Math.max(4, 0.05 * scaleY) : 0;
  const bottom = SLAB + LEAN + 44 + (geoF ? 34 : 0);
  const total = r.top * scaleY + top + bottom;
  return { br, geoF, shp, scaleY, top, embed, SLAB, LEAN, total };
}

// Zwei Felder auf gleicher Höhe wie im Lehrbuch: links der Schnitt, rechts das Druckbild am Träger mit Lagern und
// Lagerkräften. Punktierte Höhenlinien verbinden Spiegel und Gurte.
export function pressureFigure(model, r) {
  const K = drawKit('sec');
  const { S, pal, w } = K;
  const single = model.system.kind === 'single';
  const back = model.system.kind === 'back' && r.back ? r.back : null; // rückverankert in Fels oder Bestand
  const liquid = model.pressure.method === 'liquid';
  const plan = model.pressure.plan;
  const column = plan.kind === 'column';
  const { br, geoF, shp, scaleY, top, SLAB, LEAN, total } = sectionFrame(model, r);
  const SUB = SLAB + LEAN; // Unterkante Magerbeton bzw. Platte ab y0
  const Y = (y) => top + (r.top - y) * scaleY;
  const surface = liquid ? r.pressure.level : r.H;
  const yS = Y(surface);
  const y0 = Y(0);
  const yT = Y(r.top);
  const levels = r.reactions.map((q) => Y(q.s));
  let s = ''; // Schnitt
  let over = ''; // Beschriftung zuoberst

  // ----- Feld 1: Schnitt -----
  const beam = beamOf(model);
  const wal = walerOf(model);
  const tie = TIES[model.system.tie && model.system.tie.type];
  const rodW = clamp(((tie ? tie.d : 15) / 1000) * scaleY, 1.6, 2.4);
  const HEAD = 17; // Ankerplatte, Kragen, Mutter und Stabüberstand mit Gewinde
  const thick = column ? plan.a : plan.d;
  const wc = Math.min(90, Math.max(46, (thick || 0.25) * scaleY));
  // Bock mit Systemmass X: Schalung so tief, dass der Anker bei X aus der Platte tritt (Stiel direkt am Gurt)
  const geoX = !shp && geoF && geoF.X !== undefined ? geoF.X * scaleY : null;
  // Rahmenschalung: Rahmentiefe des Systems. Mit Stützböcken liegt hinter dem Element an jeder Ankerlage ein Riegel,
  // beides im wahren Massstab (panelBraceGeo); depthR = Betonfläche bis Rückseite der Riegel. Der Bock rückt an die
  // Riegel: Vorderkante des Stiels genau bei xc1 + depthR (Block „Stützbock“ unten).
  const pSys = r.panel ? panelSystem(r.panel.id) : null;
  const pbg = br ? panelBraceGeo(model, r) : null;
  let pDepth = pSys ? panelDepthPx(pSys, scaleY) : 0;
  let depthR;
  if (pbg) {
    pDepth = pbg.dP * scaleY;
    depthR = pbg.zF * scaleY;
  } else {
    depthR = shp ? Math.min(DEPTH, Math.max(10, (geoF.X + shp.boxes[0][0]) * scaleY)) : geoX !== null ? Math.min(DEPTH, Math.max(10, geoX - 6)) : DEPTH;
  }
  const pInset = pSys && !single ? panelInsetPx(pSys, pDepth) : 0;
  const outL = single || back ? 0 : (pSys ? pDepth - pInset : DEPTH) + (column ? 6 : HEAD);
  // einhäuptig: links die Baugrubenwand mit Spritzbetonschale (Dicke nur Darstellung, nicht in der Rechnung)
  const SHOT = single ? 16 : 0;
  const xc0 = single ? 74 + SHOT : back ? 110 : 60 + outL; // linke Betonseite
  const xc1 = xc0 + wc; // rechte Betonseite
  const xSecL = single ? xc0 - SHOT - 12 : back ? xc0 - 45 : xc0 - outL - 5;
  // Schalung je Seite: Schalhaut, Träger längs geschnitten, Gurte (zwei U), Ankerplatte und Flügelmutter;
  // Rahmenschalung: Element mit Hohlprofilen. dir = +1 rechts, −1 links
  const side = (face, dir, ties, depth) => {
    if (pSys) {
      const ps = panelSection(K, pSys, { pn: r.panel, face, dir, yT, y0, depth: pDepth, Y, sc: scaleY, pockets: ties ? levels : [] });
      const xr = face + dir * pDepth; // Rahmenrückseite
      if (br) {
        // mit Stützböcken: Riegel auf jeder Ankerlage zwischen Rahmenrückseite und Stiel
        const bU = clamp((wal.b / 1000) * scaleY, 7, 10);
        const gap = clamp(0.05 * scaleY, 5, 7);
        const t = clamp((wal.t / 1000) * scaleY, 1.8, 2.4);
        const one = wal.n === 1 ? clamp((wal.b / 1000) * scaleY, 8, 18) : 0;
        const steel = levels.map((y) => panelWaler(K, xr, face + dir * depth, y, { bU, gap, t, one, isU: wal.isU })).join('');
        return { wood: ps.wood + ps.steel, steel, heads: '', body: pDepth, out: depth };
      }
      // Ankerplatte an der Rahmenrückseite bzw. am Grund der Ankertasche
      const out = pDepth - ps.inset;
      return { wood: ps.wood + ps.steel, steel: '', heads: ties ? levels.map((y) => tieHead(K, face + dir * out, y, dir, pSys.plateH, { stub: HEAD - 1, rod: rodW })).join('') : '', body: out, out };
    }
    const q = depth / DEPTH;
    const tS = clamp(4 * q, 1.2, 4.5);
    const hB = 22 * q;
    const bU = clamp((wal.b / 1000) * scaleY, 7, 10) * Math.max(q, 0.6);
    const gap = clamp(0.05 * scaleY, 5, 7) * Math.max(q, 0.6);
    const t = clamp((wal.t / 1000) * scaleY, 1.8, 2.4);
    const xa = face + dir * (tS + hB);
    const xb = face + dir * depth;
    const wood = sheathingV(K, face, face + dir * tS, yT, y0) + beamLong(K, face + dir * tS, xa, yT, y0, beam || {});
    // ein einzelnes Profil (z. B. HEB): der Anker läuft daneben vorbei
    const one = wal.n === 1 ? clamp((wal.b / 1000) * scaleY, 8, 18) * Math.max(q, 0.6) : 0;
    const steel = levels.map((y) => (one ? walerSingle(K, xa, xb, y, { bU: one, t, isU: wal.isU }) : walerU(K, xa, xb, y, { bU, gap, t }))).join('');
    const heads = ties ? levels.map((y) => tieHead(K, xb, y, dir, one ? one + 4 : 2 * bU + gap - 1, { stub: HEAD - 1, rod: rodW })).join('') : '';
    return { wood, steel, heads, body: tS + hB, out: depth };
  };
  const right = side(xc1, 1, !single && !column, depthR);
  const left = single || back ? null : side(xc0, -1, !column, DEPTH);
  const outR = right.out + (single ? 0 : column ? 6 : HEAD);

  // Frischbeton bzw. Wasser im Schnitt, Spiegel
  s += liquid
    ? S.area('water', { x: xc0, y: yS, w: wc, h: y0 - yS }, { cls: 'sk-water', width: 0, opacity: 0.14 })
    : S.area('concrete', { x: xc0, y: yS, w: wc, h: y0 - yS }, { cls: 'sk-conc', width: 0 });
  s += K.line(xc0, yS, xc1, yS, liquid ? pal.water : pal.concreteLine, w.edge, { cls: 'sk-surface' });
  // Betonflächen an der Schalhaut: Schnittkante breit
  if (!liquid) s += K.path(`M${r1(xc0)},${r1(yS)} V${r1(y0)} M${r1(xc1)},${r1(yS)} V${r1(y0)}`, { stroke: pal.concreteLine, width: w.cut, cls: 'sk-conc-edge', join: 'miter' });
  s += K.levelMark((xc0 + xc1) / 2, yS, liquid ? pal.water : pal.muted);

  let shot = null;
  if (single) {
    // einhäuptig: Beton gegen die Baugrubenwand – Spritzbetonschale, dahinter das Erdreich; sie reicht bis unter den
    // Magerbeton, Platte und Magerbeton enden bündig an ihr. Ohne Beschriftung (nur Optik)
    shot = shotcreteV(K, xc0, yT - 4, y0 + SUB, SHOT);
    s += shot.s;
  } else if (back) {
    // Fels oder Bestand hinter dem Beton (oben abgebrochen), Anker durch die Wand bis in den Dübel
    const rock = back.base.kind === 'rock';
    const xb0 = xc0 - 40;
    const yb = yT - 4;
    const band = `M${r1(xc0)},${r1(y0 + SLAB)} V${r1(yb)} H${r1(xb0 + 22)} L${r1(xb0 + 17)},${r1(yb - 4)} L${r1(xb0 + 9)},${r1(yb + 4)} L${r1(xb0 + 4)},${r1(yb)} H${r1(xb0)} V${r1(y0 + SLAB)} Z`;
    s += S.area(rock ? 'rock' : 'concreteOld', { d: band }, { cls: rock ? 'sk-rock' : 'sk-old', width: w.thin + 0.3 });
    s += K.line(xc0, yb, xc0, y0 + SLAB, rock ? pal.rockLine : pal.concreteLine, w.cut, { cls: 'sk-contact' });
    for (const y of levels) {
      // Dübel: Spreizhülse (Fels), Hülse im Mörtel (eingeklebt) oder Hülse (eingeschlagen, einbetoniert)
      if (back.base.kind === 'bonded') s += K.rect(xc0 - 33, y - 5.5, 33, 11, { fill: pal.paper, stroke: pal.concreteLine, width: w.thin + 0.1, cls: 'sk-mortar' });
      s += tieSleeve(K, xc0, xc1, y);
      s += K.line(xc0 - 27, y, xc1 + outR - 1, y, pal.react, rodW, { cls: 'sk-tie-rod' });
      s += K.rect(xc0 - 30, y - 3.5, 29, 7, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel' });
      if (rock) s += K.path(`M${r1(xc0 - 30)},${r1(y - 3.5)} l-4,-2 v11 l4,-2 Z`, { fill: pal.steelLine, stroke: pal.steelLine, width: w.thin, cls: 'sk-steel-dark' });
    }
    const bl = rock ? L('Fels', 'Rock') : L('Bestand', 'Existing');
    // Name senkrecht im Band, zwischen den zwei untersten Gurten
    over += K.vLabel(xb0 + 24, levels.length > 1 ? (levels[0] + levels[1]) / 2 : (yb + y0) / 2, bl);
    const kindDe = back.base.kind === 'rock' ? 'Felsanker' : back.base.kind === 'bonded' ? 'Hülse eingeklebt' : back.base.kind === 'dropin' ? 'Einschlaganker' : 'Betonanker einbetoniert';
    const kindEn = back.base.kind === 'rock' ? 'rock anchor' : back.base.kind === 'bonded' ? 'bonded sleeve' : back.base.kind === 'dropin' ? 'drop-in anchor' : 'cast-in anchor';
    const fB = f(back.F, back.F % 1 ? 1 : 0);
    over += K.txt(xb0, 32, L(`Rückverankert: ${kindDe}, ${fB} kN je Anker`, `Anchored back: ${kindEn}, ${fB} kN per tie`), { size: 10.5, color: pal.muted, cls: 'sk-muted', ital: false });
  } else if (column) {
    // Stütze: Anker aussen an den Ecken (hinter dem Schnitt, verdeckt)
    for (const y of levels) s += K.line(xc0 - outL, y, xc1 + outR, y, pal.react, 1.4, { dash: K.lw.hidden, cls: 'sk-tie-hidden' });
  } else {
    // Ankerstäbe im Hüllrohr durch die Wand
    for (const y of levels) s += tieSleeve(K, xc0, xc1, y) + K.line(xc0 - outL + 1, y, xc1 + outR - 1, y, pal.react, rodW, { cls: 'sk-tie-rod' });
  }
  s += right.wood + (left ? left.wood : '');
  // Ankerstab hinter dem geschnittenen Träger: verdeckt
  if (!single && !column) {
    for (const y of levels) for (const [face, dir, sd] of [[xc1, 1, right], ...(left ? [[xc0, -1, left]] : [])]) {
      s += K.line(face, y, face + dir * sd.body, y, pal.react, 1.1, { dash: '3 2.2', cls: 'sk-tie-hid' });
    }
  }
  s += right.steel + (left ? left.steel : '') + right.heads + (left ? left.heads : '');

  // Stützbock direkt hinter den Gurten: Stiel, Strebe, Fussträger; Kräfte je m Wand
  let xSecR = xc1 + outR + 20;
  let strutX = () => xc1 + outR + 4;
  let hdDim = null; // Mass h_d: Höhenlinien lassen dort eine Lücke
  if (br) {
    const an = br.anchor;
    const base = br.cap ? br.cap.base : null;
    const phi = an.phi;
    const frName = br.frame ? nm(br.frame.name) : L('Stützbock', 'Brace frame');
    over += K.txt(xc1 + 48, 32, L(`${frName}: Kräfte je m Wandlänge in kN/m`, `${frName}: forces per m of wall length in kN/m`), { size: 10.5, color: pal.muted, cls: 'sk-muted', ital: false });
    // Bock nach der Zeichnung des Herstellers (massstäblich, Austritt des Ankers in X ab der Betonfläche) oder als
    // Dreiecksrahmen: Stiel direkt hinter den Gurten, Strebe in h_d, Fussträger bis b, Fussspindel hinten
    const xPost = xc1 + depthR; // Hinterkante der Gurte
    let fr;
    let xE; // Austritt des Ankers aus der Platte
    let PX;
    if (shp) {
      fr = shp;
      // Rahmenschalung: Bock an die Riegel gerückt (Austritt des Ankers bei zE statt beim X des Katalogs)
      xE = xc1 + (pbg ? pbg.zE : geoF.X) * scaleY;
      PX = (x) => xE + x * scaleY;
    } else {
      const fz = clamp(0.12 * scaleY, 7, 13) / (0.12 * scaleY); // Profile nicht dicker als 13 px
      const bM = Math.min(240, Math.max(70, br.b * scaleY)) / scaleY;
      fr = genericFrame(r.top, br.hd, bM, fz, phi);
      PX = (x) => xPost + x * scaleY;
      // Austritt des Ankers bei X bzw. in der Stielachse
      xE = geoX !== null ? xc1 + (pbg ? pbg.zE * scaleY : geoX) : PX(fr.boxes[0][1] * 0.5);
    }
    const PZ = (z) => Y(z);
    // Anschluss an die Gurte bzw. Riegel: Lasche, die in den Gurt greift und auf dem Stiel liegt, je ein Bolzen im
    // Gurt und im Stiel (auf der Höhe jeder Lage, die der Stiel erreicht)
    const xFront = PX(Math.min(...fr.boxes.map((b) => b[0])));
    const zPost = Math.max(...fr.boxes.map((b) => b[3]));
    const pw = (fr.boxes[0][1] - fr.boxes[0][0]) * scaleY;
    let conn = '';
    for (const q of r.reactions) {
      if (q.s > zPost + 1e-9) continue;
      const y = Y(q.s);
      const xa = Math.min(xPost, xFront) - 4.5;
      const xb = Math.max(xPost, xFront) + Math.min(7, pw * 0.7);
      conn += K.rect(xa, y - 3.6, xb - xa, 7.2, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel-view sk-brace-conn', rx: 1.2 });
      conn += K.bolt(xa + 2.3, y, 1.3, pal.steelLine, 'sk-bolt-waler');
      conn += K.bolt(xb - Math.min(3.2, pw * 0.35), y, 1.7, pal.steelLine, 'sk-bolt');
    }
    // Auflage der Ankerplatte am Bock (Konsole, Fläche senkrecht zum Stab)
    const seat = anchorSeat(fr, phi, { x0: (xE - PX(0)) / scaleY, waler: !!shp });
    // Ankerstab mit Ankerplatte und Mutter, beim Bock aus dem Katalog mit dem Ankerriegel auf der Konsole; in der
    // Platte der gewählte Anker (gerade, Schlaufe, Hülse eingeklebt, Einschlaganker, Felsanker). Der Stab läuft durch
    // den Fuss: unter dem Bock gezeichnet, im Fuss als verdeckte Kante darüber
    const ax = slabAnchor(K, { xE, yE: y0, phi, k: scaleY, t1: fr.plate, t2: fr.rod, base, waler: !!shp, seat });
    s += `<g class="sk-anchor-set sk-anchor-under">${ax.under}</g>`;
    s += `<g class="sk-brace-h${shp ? ' sk-brace-shape' : ''}">${braceShape(K, fr, PX, PZ, scaleY, { seat })}${conn}</g>`;
    s += `<g class="sk-anchor-set sk-anchor-over">${ax.over}</g>`;
    const xBack = PX(Math.max(...fr.boxes.map((b) => b[1]), ...fr.bars.flatMap((b) => [b[0], b[2]])));
    const xRear = PX(fr.rear);
    strutX = (y) => {
      const x = shapeBackAt(fr, y);
      return (Number.isFinite(x) ? PX(x) : xPost) + 7;
    };
    const tb = topBar(fr);
    const sMid = [(PX(tb[0]) + PX(tb[2])) / 2, (PZ(tb[1]) + PZ(tb[3])) / 2];
    const hdTop = PZ(fr.hd);
    // Kraft auf den Fuss: parallel zum Stab, seitlich versetzt, in die Platte hinein
    const ph = (an.phi * Math.PI) / 180;
    const sx = xE + Math.sin(ph) * 10;
    const sy = y0 + Math.cos(ph) * 10;
    s += K.arrow(sx, sy, sx - Math.cos(ph) * 26, sy + Math.sin(ph) * 26, pal.react, { width: 2, head: 7, cls: 'sk-react' });
    over += K.label(xE + 8, y0 + SUB + 20, `F_A = ${f(an.FA)}`, { color: pal.react, cls: 'sk-react-text', size: 11 });
    s += K.arrow(xRear, y0 + SUB + 10, xRear, y0 + 1, pal.up, { width: 2, head: 7, cls: 'sk-up' });
    const dx = Math.max(xRear + 6, xE + 8 + textWidth(`F_A = ${f(an.FA)}`, 11) + 14);
    over += K.label(dx, y0 + SUB + 20, `D = ${f(br.D)}`, { color: pal.up, cls: 'sk-up-text', size: 11 });
    over += K.label(sMid[0] + 10, sMid[1], `S = ${f(br.S)}`, { color: pal.brace, cls: 'sk-brace-text', size: 11 });
    const xh = xBack + 22;
    s += K.vDim(xh, hdTop, y0, `h_d = ${f(br.hd)}`, xBack - 30);
    hdDim = { x: xh, y: br.hd };
    if (geoF) {
      // Systemmasse des Herstellers ab der Betonfläche: X (Ankeraustritt), a (Abstützung hinten). Rahmenschalung:
      // die gezeichnete Lage (Bock an den Riegeln, um dX gegenüber dem Katalog verschoben; siehe panelBraceGeo)
      const yd1 = y0 + SUB + 40;
      const yd2 = y0 + SUB + 62;
      const ext = (x, y2) => extLine(x, y0 + SUB + 3, x, y2 + DIM_STYLE.extOver);
      const dX = pbg ? pbg.dX : 0;
      const xR = geoF.a ? xc1 + (geoF.a + dX) * scaleY : xRear;
      if (geoF.a) s += ext(xc1, yd2) + ext(xR, yd2) + K.hDim(xc1, xR, yd2, `a = ${f(geoF.a + dX)}`);
      if (geoF.X !== undefined) {
        const xX = xc1 + (geoF.X + dX) * scaleY;
        if (!geoF.a) s += ext(xc1, yd1);
        s += ext(xX, yd1);
        s += dimLine(xc1 - DIM_STYLE.lineOver, yd1, xX + DIM_STYLE.lineOver, yd1) + dimSlash(xc1, yd1) + dimSlash(xX, yd1);
        s += K.dimText(xX + 10, yd1 + 3.5, `X = ${f(geoF.X + dX)}`, { anchor: 'start' });
      }
    }
    xSecR = Math.max(xBack, xRear) + 44 + (shp ? 8 : 0);
  }
  // H links am Schnitt
  s += K.vDim(26, yS, y0, liquid ? `h_F = ${f(surface)} m` : `H = ${f(r.H)} m`, xSecL);
  if (r.top > surface + 1e-6) s += K.vDim(26, yT, yS, `${fm(Math.round((r.top - surface) * 1e6) / 1e6)} m`, xSecL); // 3.975 − 2.65 = 1.325, nicht „1.32“
  // Bodenplatte unter dem Schnitt (Bestand: engere Kreuzschraffur), rechts abgebrochen, darunter Erdkamm – zuunterst
  // gezeichnet; die Oberkante ist die Arbeitsfuge. Links endet sie bündig an der Baugrubenwand (einhäuptig: an der
  // Spritzbetonschale, deren Erdkamm unter der Platte weiterläuft) bzw. am Fels; zweihäuptig ist sie abgebrochen
  const gx0 = back || single ? xc0 : xSecL - 16;
  const gx1 = xSecR - 8;
  let slab = S.area('concreteOld', { x: gx0, y: y0, w: gx1 - gx0, h: SLAB }, { cls: 'sk-slab', width: 0 });
  slab += K.path(`M${r1(gx0)},${r1(y0)} H${r1(gx1)} M${r1(gx0)},${r1(y0 + SLAB)} H${r1(gx1)}`, { stroke: pal.concreteLine, width: w.cut, cls: 'sk-slab-line', join: 'miter' });
  if (LEAN) {
    // Magerbeton unter der Platte: dünne Schicht, feine Körnung, Unterkante als sichtbare Kante
    slab += S.area('lean', { x: gx0, y: y0 + SLAB, w: gx1 - gx0, h: LEAN }, { cls: 'sk-lean', width: 0 });
    slab += K.line(gx0, y0 + SUB, gx1, y0 + SUB, pal.concreteLine, w.edge, { cls: 'sk-lean-line' });
  }
  slab += (back || single ? '' : K.brk(gx0, y0 - 5, y0 + SUB + 5)) + K.brk(gx1, y0 - 5, y0 + SUB + 5);
  slab += S.comb((shot ? shot.back(y0 + SUB) - 2 : gx0) + 4, gx1 - 4, y0 + SUB);
  s = slab + s;
  over += K.title(xSecL, L('Schnitt', 'Section'));

  // ----- Feld 2: Druckbild am Träger, Lager und Lagerkräfte -----
  const XB = xSecR + 214;
  const sigmaMax = Math.max(...r.profile.map((p) => p.p), 1e-9);
  const scaleX = 180 / sigmaMax;
  const X = (p) => XB - p * scaleX;
  // Höhenlinien vom Schnitt zum Druckbild (Spiegel und Gurte)
  for (const y of [surface, ...r.reactions.map((q) => q.s)]) {
    const xa = Math.max(xc1 + outR + 4, strutX(y));
    const xe = X(pressureAt(r.profile, y)) - 4;
    const segs = hdDim && y <= hdDim.y + 1e-9 && xa < hdDim.x - 14 ? [[xa, hdDim.x - 14], [hdDim.x + 4, xe]] : [[xa, xe]];
    for (const [x1, x2] of segs) if (x2 > x1 + 6) s += K.line(x1, Y(y), x2, Y(y), pal.muted, w.thin + 0.2, { dash: '2 3', cls: 'sk-level' });
  }
  const pts = [[XB, Y(r.profile[0].y)], ...r.profile.map((p) => [X(p.p), Y(p.y)]), [XB, Y(r.profile[r.profile.length - 1].y)]];
  s += `<polygon class="sk-paper" points="${polyPts(pts)}" fill="${pal.paper}"/>`;
  s += S.force(liquid ? 'water' : 'load', { points: pts }, { cls: 'sk-load-hatch' });
  const knee = r.profile.find((p, i) => i > 0 && p.p === sigmaMax && r.profile[i + 1] && r.profile[i + 1].p < p.p) || r.profile[0];
  const lowKnee = knee.y < 0.12 * r.top;
  over += K.label(X(sigmaMax) + 6, lowKnee ? y0 - 8 : Y(knee.y) + 17, `σ_max = ${f(sigmaMax)} kN/m²`, { color: liquid ? pal.water : pal.load, cls: 'sk-load-text', weight: '600' });
  if (knee.y > 1e-6 && model.pressure.method !== 'hydro') s += K.vDim(XB - 196, yS, Y(knee.y), `h_s = ${f(surface - knee.y)} m`, X(sigmaMax), { plate: true });
  // Träger mit Lagern (Gurte) und Lagerkräften
  s += K.line(XB, yT, XB, y0, pal.ink, 3, { cls: 'sk-beam', cap: 'square' });
  // ausgefallener Anker (Zuglager, formwork.js tensionOnly): Lager gestrichelt, kein Pfeil, „A fällt aus“
  for (const g of r.reactions) if (g.out) {
    const y = Y(g.s);
    s += `<g class="sk-support-out"><path d="M${XB + 2},${r1(y)} L${XB + 14},${r1(y - 7)} L${XB + 14},${r1(y + 7)} Z" fill="${pal.paper}" stroke="${pal.muted}" stroke-width="${r1(w.thin + 0.3)}" stroke-dasharray="3 2" stroke-linejoin="round"/></g>`;
  }
  for (const y of r.reactions.filter((g) => !g.out).map((g) => Y(g.s))) s += `<g class="sk-support"><path d="M${XB + 2},${r1(y)} L${XB + 14},${r1(y - 7)} L${XB + 14},${r1(y + 7)} Z" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${r1(w.edge + 0.2)}" stroke-linejoin="round"/><line x1="${XB + 17}" y1="${r1(y - 9)}" x2="${XB + 17}" y2="${r1(y + 9)}" stroke="${pal.ink}" stroke-width="${r1(w.edge + 0.2)}"/></g>`;
  const xr = XB + 22;
  // Fusslager (formwork.js, out.foot): Lager am Schalungsfuss mit der Fusskraft
  if (r.foot) {
    s += `<g class="sk-support sk-support-foot"><path d="M${XB + 2},${r1(y0)} L${XB + 14},${r1(y0 - 7)} L${XB + 14},${r1(y0 + 7)} Z" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${r1(w.edge + 0.2)}" stroke-linejoin="round"/><line x1="${XB + 17}" y1="${r1(y0 - 9)}" x2="${XB + 17}" y2="${r1(y0 + 9)}" stroke="${pal.ink}" stroke-width="${r1(w.edge + 0.2)}"/></g>`;
    s += K.arrow(xr + 56, y0, xr, y0, pal.react, { width: 2, head: 8, cls: 'sk-react' });
    over += K.label(xr + 62, y0 + 4, `${L('Fuss', 'Foot')} = ${f(r.foot.R).replace('-', '−')}`, { color: pal.react, cls: 'sk-react-text', weight: '600' });
  }
  r.reactions.forEach((g) => {
    const y = Y(g.s);
    if (g.out) {
      over += K.label(xr + 4, y + 4, L(`${g.name} fällt aus`, `${g.name} drops out`), { color: pal.muted, cls: 'sk-muted', weight: '600' });
      return;
    }
    s += K.arrow(xr + 56, y, xr, y, pal.react, { width: 2, head: 8, cls: 'sk-react' });
    over += K.label(xr + 62, y + 4, `${g.name} = ${f(g.R).replace('-', '−')}`, { color: pal.react, cls: 'sk-react-text', weight: '600' });
  });
  over += K.txt(xr + 62, yT - 6, L('Lagerkräfte, kN/m', 'Reactions, kN/m'), { size: 10.5, color: pal.muted, cls: 'sk-muted', ital: false });
  // Lage der Gurte als Masskette
  const xd2 = XB + 176;
  const ys = [0, ...r.reactions.map((g) => g.s), r.top];
  for (let i = 0; i < ys.length - 1; i++) {
    if (ys[i + 1] - ys[i] < 1e-6) continue;
    s += K.vDim(xd2, Y(ys[i + 1]), Y(ys[i]), fm(ys[i + 1] - ys[i]), null, { out: 1 });
  }
  for (const y of ys) s += extLine(XB + 22, Y(y), xd2 + DIM_STYLE.extOver, Y(y));
  over += K.title(XB - 180, L('Druck und Lagerkräfte', 'Pressure and reactions'));

  // enge Felder tragen ihre Zahl waagrecht rechts der Kette: dafür etwas mehr Rand
  const tight = ys.some((y, i) => i > 0 && Math.abs(Y(y) - Y(ys[i - 1])) >= 12 && Math.abs(Y(y) - Y(ys[i - 1])) < textWidth(fm(y - ys[i - 1]), DIM_STYLE.size) * 0.85 + 2);
  const W = xd2 + 24 + (tight ? 16 : 0);
  const aria = r.column ? L('Schnitt mit Schalung, Druckbild mit Lagerkräften je m Seitenbreite', 'Section with formwork, pressure diagram with reactions per m of side width') : L('Schnitt mit Schalung, Druckbild mit Lagerkräften je m Wandlänge', 'Section with formwork, pressure diagram with reactions per m of wall length');
  return K.open('sk-section sk-hatched', W, total, aria) + K.close(s + over);
}

// ---------- Träger je m: Querkraft, Moment, Biegelinie ----------
// Derselbe Durchlaufträger wie im Schnitt (Last = Druckbild, Lager = Gurte bzw. Ankerlagen): V und M je m Wand. Die
// Biegelinie gilt für einen senkrechten Träger (Last = Druck · Trägerabstand, EI des gewählten Trägers, Lösung aus
// memberChecks). Schalhaut und Gurt spannen waagrecht, quer zum Schnitt: ihre Durchbiegung steht bei der Ebenheit.
// Rahmenschalung: ohne Biegelinie (der Hersteller nennt kein EI, die Ebenheit sichert er selbst zu).
export function beamFigure(model, r) {
  const sm = (r && r.beam && r.beam.samples) || [];
  if (!sm.length) return '';
  const K = drawKit('bm');
  const { S, pal, w } = K;
  const bs = r.members && r.members.beam && r.members.beam.ok ? r.members.beam : null;
  // Biegelinie: die des Falls, aus dem die Durchbiegung für die Ebenheit kommt (formwork.js, beam.wLine)
  const nodes = bs && bs.wLine ? bs.wLine.nodes : bs && bs.solution ? bs.solution.nodes : null;
  // gleicher Höhenmassstab wie der Schnitt: neben ihm liegen die Lager auf einer Höhe
  const { scaleY, top, total } = sectionFrame(model, r);
  const Y = (y) => top + (r.top - y) * scaleY;
  const yT = Y(r.top);
  const y0 = Y(0);
  const HALF = 48;
  const GAP = 80; // Platz zwischen zwei Flächen für die Zahlen rechts der einen und links der nächsten
  const PITCH = 2 * HALF + GAP;
  const xd = 4;
  let s = '';
  let over = '';
  const keys = [0, ...r.reactions.map((g) => g.s), r.top];
  // Fusslager als Hülle (formwork.js): Die Flächen zeigen den Grenzfall mit dem grösseren Moment (foot.shown) – der
  // Name steht unter dem Titel; slack: Gurt, der in diesem Fall nichts trägt (hohler Knoten)
  const envelope = !!(r.foot && r.foot.soft && !r.foot.same);
  const caseName = (k) => (k === 'soft' ? L('Fall Fuss nachgiebig', 'case yielding foot') : L('Fall Fuss fest', 'case rigid foot'));
  const caseSub = envelope ? caseName(r.foot.shown) : '';
  // Biegelinie: Fall, der für die Ebenheit massgebend ist – er kann ein anderer sein als der von V und M
  const wCase = envelope && bs && bs.wLine && bs.wLine.case ? bs.wLine.case : null;
  // Bezug der Biegelinie, wenn er nicht die Lager des Stabs sind: Ebene der Anker durch Gurt P und den Gurt, der
  // gerade anliegt (formwork.js, softFoot) – dann ist w am Fuss nicht null (Änderungsprüfung 7, Fund 4)
  const wPlane = bs && bs.wLine && r.foot && r.foot.soft ? (bs.wLine.ref === 'back' ? r.foot.soft.backName : bs.wLine.ref === 'touch' ? r.foot.soft.touchName : null) : null;
  const wRef = wPlane ? L(`bezogen auf Ankerebene ${[r.foot.soft.name, wPlane].sort().join('–')}`, `relative to tie plane ${[r.foot.soft.name, wPlane].sort().join('–')}`) : '';
  const slack = (g, k = r.foot && r.foot.shown) => g.out || (envelope && !(g[k] > 1e-9));
  const panels = [
    { key: 'V', kind: 'shear', sub: caseSub, title: L('Querkraft V, kN/m', 'Shear V, kN/m'), pts: sm.map((q) => ({ s: q.s, v: q.V })), color: pal.shear, cls: 'sk-shear' },
    { key: 'M', kind: 'moment', sub: caseSub, title: L('Moment M, kNm/m', 'Moment M, kNm/m'), pts: sm.map((q) => ({ s: q.s, v: q.M })), color: pal.moment, cls: 'sk-moment' },
  ];
  if (nodes) panels.push({ key: 'w', title: L('Biegelinie Träger w, mm', 'Deflection of a beam w, mm'), sub: `${wCase ? `${caseName(wCase)} · ` : ''}${wRef ? `${wRef} · ` : ''}a_T = ${f(bs.a)} m, EI = ${f(bs.EI, 0)} kNm²`, caseKey: wCase, pts: nodes.map((q) => ({ s: q.s, v: q.w * 1000 })), color: pal.defl, cls: 'sk-defl' });
  const X0 = xd + 64;
  const placed = []; // belegte Schilder [x, y, b, h]
  // die Zeile unter dem letzten Titel (Fallname und Träger) darf rechts nicht aus dem Bild laufen
  const lastSub = panels[panels.length - 1].sub || '';
  const W = X0 + panels.length * PITCH - GAP + Math.max(52, Math.ceil(textWidth(lastSub, 10) / 2 - HALF + 6));
  // Namen der Lager und punktierte Linien über alle Felder (die Masskette steht im Schnitt daneben)
  for (const g of r.reactions) {
    const y = Y(g.s);
    s += K.line(xd + 8, y, W - 8, y, pal.muted, w.thin + 0.2, { dash: '2 3', cls: 'sk-level' });
    over += K.label(xd + 10, y - 4, g.name, { size: 11, color: pal.react, cls: 'sk-react-text', weight: '600' });
    placed.push([xd + 7, y - 14.5, textWidth(g.name, 11) + 6, 14.3]);
  }
  // Zahlen: die grössten zuerst; eine Zahl, die eine schon gesetzte überdecken würde, entfällt
  const number = (x, y, v, color, cls) => {
    const t = f(v).replace('-', '−'); // echtes Minus (Abnahme 15.12., TA-4)
    const xx = x + (v >= 0 ? 4 : -4);
    const anchor = v >= 0 ? 'start' : 'end';
    const tw = textWidth(t, 10) + 6;
    const bx = [anchor === 'end' ? xx - tw + 3 : xx - 3, y - 9.5, tw, 13];
    if (placed.some((b) => bx[0] < b[0] + b[2] && b[0] < bx[0] + bx[2] && bx[1] < b[1] + b[3] && b[1] < bx[1] + bx[3])) return '';
    placed.push(bx);
    return K.label(xx, y, t, { anchor, size: 10, color, cls: `${cls}-text`, ital: false });
  };
  panels.forEach((pn, i) => {
    const xc = X0 + HALF + i * PITCH;
    const vmax = Math.max(...pn.pts.map((q) => Math.abs(q.v)), 1e-9);
    const sc = HALF / vmax;
    const Xv = (v) => xc + v * sc;
    const linePts = pn.pts.map((q) => [Xv(q.v), Y(q.s)]);
    const poly = [[xc, Y(pn.pts[0].s)], ...linePts, [xc, Y(pn.pts[pn.pts.length - 1].s)]];
    s += `<polygon class="sk-paper" points="${polyPts(poly)}" fill="${pal.paper}"/>`;
    if (pn.key === 'w') s += `<polyline class="sk-defl-line" points="${polyPts(linePts)}" fill="none" stroke="${pn.color}" stroke-width="${r1(w.edge + 0.7)}" stroke-linejoin="round"/>`;
    else s += S.force(pn.kind, { points: poly }, { cls: `${pn.cls}-hatch` });
    s += K.line(xc, yT, xc, y0, pal.ink, w.cut, { cls: 'sk-beam' });
    if (r.foot) s += `<circle class="sk-node sk-node-foot" cx="${r1(xc)}" cy="${r1(Y(0))}" r="2.6" fill="${pal.ink}"/>`;
    // ausgefallener Anker: hohler Knoten (dort ist der Träger nicht gehalten)
    for (const g of r.reactions) s += slack(g, pn.caseKey || (r.foot && r.foot.shown))
      ? `<circle class="sk-node-out" cx="${r1(xc)}" cy="${r1(Y(g.s))}" r="2.6" fill="${pal.paper}" stroke="${pal.muted}" stroke-width="1"/>`
      : `<circle class="sk-node" cx="${r1(xc)}" cy="${r1(Y(g.s))}" r="2.6" fill="${pal.ink}"/>`;
    over += K.txt(xc, 16, pn.title, { anchor: 'middle', size: 11.5, color: pal.muted, cls: 'sk-muted', weight: '600', ital: false });
    if (pn.sub) over += K.txt(xc, 31, pn.sub, { anchor: 'middle', size: 10, color: pal.muted, cls: 'sk-muted' });
    const small = (v) => Math.abs(v) < 0.03 * vmax;
    const cand = [];
    if (pn.key === 'V') {
      // Werte unter und über den Sprüngen an den Lagern
      for (const g of r.reactions) {
        const at = pn.pts.filter((q) => Math.abs(q.s - g.s) < 1e-9);
        if (at.length < 2) continue;
        for (const [q, dy] of [[at[0], 12], [at[1], -5]]) if (!small(q.v)) cand.push({ q, dy });
      }
    } else {
      // Werte an den Lagern und das grösste Moment bzw. die grösste Durchbiegung je Feld
      const found = [];
      if (pn.key === 'M') for (const g of r.reactions) {
        const q = pn.pts.find((x) => Math.abs(x.s - g.s) < 1e-9);
        if (q && !small(q.v)) found.push(q);
      }
      for (let k = 0; k < keys.length - 1; k++) {
        const inside = pn.pts.filter((q) => q.s > keys[k] + 1e-6 && q.s < keys[k + 1] - 1e-6);
        if (!inside.length) continue;
        // Extremwert im Feld: grösster bzw. kleinster Wert, der über beide Feldenden hinausgeht (echter Buckel)
        const ends = pn.pts.filter((q) => Math.abs(q.s - keys[k]) < 1e-9 || Math.abs(q.s - keys[k + 1]) < 1e-9).map((q) => q.v);
        const hi = inside.reduce((m, q) => (q.v > m.v ? q : m));
        const lo = inside.reduce((m, q) => (q.v < m.v ? q : m));
        const tol = 0.02 * vmax;
        if (!small(hi.v) && hi.v > Math.max(...ends) + tol) found.push(hi);
        if (!small(lo.v) && lo.v < Math.min(...ends) - tol) found.push(lo);
      }
      // freie Enden (Kragarm oben und unten) bei der Biegelinie
      if (pn.key === 'w') for (const q of [pn.pts[0], pn.pts[pn.pts.length - 1]]) if (!small(q.v) && !found.includes(q)) found.push(q);
      for (const q of found) cand.push({ q, dy: 4 });
    }
    cand.sort((a, b) => Math.abs(b.q.v) - Math.abs(a.q.v));
    for (const { q, dy } of cand) over += number(Xv(q.v), Y(q.s) + dy, q.v, pn.color, pn.cls);
  });
  const aria = nodes ? L('Querkraft und Moment je m Wandlänge, Biegelinie eines senkrechten Trägers', 'Shear and moment per m of wall length, deflection of one vertical beam') : r.column ? L('Querkraft und Moment je m Seitenbreite', 'Shear and moment per m of side width') : L('Querkraft und Moment je m Wandlänge', 'Shear and moment per m of wall length');
  return K.open('sk-beamfig sk-hatched', W, total, aria) + K.close(s + over);
}

// Ankerstelle von aussen: runde Ankerplatte (Superplatte, Durchmesser ps) mit Kragen, Flügelmutter, Stabende
// (Ansicht und Grundriss der Stütze)
function tieMark(K, cx, cy, ps) {
  const { S, pal, w } = K;
  return `<g class="sk-tie">${K.circle(cx, cy, ps / 2, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-tie-plate' })}`
    + K.circle(cx, cy, ps * 0.33, { fill: 'none', stroke: pal.steelLine, width: w.thin, cls: 'sk-tie-ring' })
    + wingNutFront(K, cx, cy, 3.2, pal.react) + '</g>';
}

// ---------- Stütze: Grundriss auf Höhe eines Gurts ----------
// Beton a × b im Schnitt, ringsum Schalhaut und senkrechte Träger (geschnitten, als I), aussen die Gurte
// (Säulenriegel) als Rahmen in Ansicht, die vier Anker an den Ecken, wo sich die Gurte kreuzen. Spannweite des Gurts
// ℓ = Seite + 2·c mit c = COLUMN_TIE_CLEAR. Tiefen von Schalhaut und Träger schematisch, damit die Gurtachse bei c liegt.
export function columnPlanFigure(model, r) {
  const K = drawKit('pln');
  const { S, pal, w } = K;
  const { a, b } = model.pressure.plan;
  const c = COLUMN_TIE_CLEAR;
  const W = 640;
  const span = Math.max(a, b) + 2 * c + 0.2;
  const sc = Math.min(300 / span, 900);
  const padT = 40;
  const H = padT + (b + 2 * c + 0.2) * sc + 96;
  const x0 = (W - a * sc) / 2 - 30; // Betonkante links
  const y0 = padT + (c + 0.1) * sc; // Betonkante oben
  const X = (x) => x0 + x * sc;
  const Y = (y) => y0 + y * sc;
  const tS = 0.021; // Schalhaut
  const dB = c - 0.05 - tS; // Träger bis kurz vor die Gurtachse (schematisch)
  const hG = 0.05; // halbe Gurtbreite im Grundriss
  let s = '';
  let lab = '';
  // Beton im Schnitt
  s += S.area('concrete', { x: X(0), y: Y(0), w: a * sc, h: b * sc }, { cls: 'sk-conc' });
  // Schalhaut und Träger je Seite; Träger nach spreadPoints über die Seite verteilt
  const aT = model.members && model.members.beam.spacing > 0 ? model.members.beam.spacing : 0.4;
  const beam = beamOf(model) || { h: 200, bf: 80, tf: 40, tw: 25 };
  const kB = (dB * sc) / beam.h; // px/mm so, dass der Träger die schematische Tiefe füllt
  const faces = [
    { len: a, o: (t) => ({ x: X(t), y: Y(-tS), ux: 1, uy: 0, vx: 0, vy: -1 }), sh: [X(0), Y(-tS), a * sc, tS * sc], horiz: true }, // oben
    { len: a, o: (t) => ({ x: X(t), y: Y(b + tS), ux: 1, uy: 0, vx: 0, vy: 1 }), sh: [X(0), Y(b), a * sc, tS * sc], horiz: true }, // unten
    { len: b, o: (t) => ({ x: X(-tS), y: Y(t), ux: 0, uy: 1, vx: -1, vy: 0 }), sh: [X(-tS), Y(0), tS * sc, b * sc], horiz: false }, // links
    { len: b, o: (t) => ({ x: X(a + tS), y: Y(t), ux: 0, uy: 1, vx: 1, vy: 0 }), sh: [X(a), Y(0), tS * sc, b * sc], horiz: false }, // rechts
  ];
  for (const fc of faces) {
    const [sx, sy, sw, sh] = fc.sh;
    s += K.patRect(sx, sy, sw, sh, pal.plywood, fc.horiz ? K.pats.plyH() : S.hatch('plywood'), 'sk-wood') + K.rect(sx, sy, sw, sh, { fill: 'none', stroke: pal.woodLine, width: w.edge });
    for (const t of spreadPoints(fc.len, aT).xs) s += beamCross(K, fc.o(t), kB, { ...beam, bf: Math.min(beam.bf, (0.09 * sc) / kB) }, { fine: kB * beam.bf >= 14 });
  }
  // Gurte (Säulenriegel, 2 U) als Rahmen in Ansicht; Achse im Abstand c von der Betonkante, etwas über die Anker
  // hinaus. Das Paar links/rechts liegt unter dem Paar oben/unten: seine Kanten sind an den Kreuzungen verdeckt
  const ov = 0.07;
  const wal = (xa, ya, xb, yb, horiz) => {
    const [px, py, pw, ph] = [X(xa), Y(ya), (xb - xa) * sc, (yb - ya) * sc];
    let g = K.rect(px, py, pw, ph, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-view' });
    // Spalt zwischen den beiden U
    const gp = Math.max(1.2, 0.012 * sc);
    g += horiz ? K.path(`M${r1(px)},${r1(py + ph / 2 - gp)} H${r1(px + pw)} M${r1(px)},${r1(py + ph / 2 + gp)} H${r1(px + pw)}`, { stroke: pal.steelLine, width: w.thin, cls: 'sk-steel-line' })
      : K.path(`M${r1(px + pw / 2 - gp)},${r1(py)} V${r1(py + ph)} M${r1(px + pw / 2 + gp)},${r1(py)} V${r1(py + ph)}`, { stroke: pal.steelLine, width: w.thin, cls: 'sk-steel-line' });
    return g;
  };
  s += wal(-c - hG, -c - ov, -c + hG, b + c + ov, false) + wal(a + c - hG, -c - ov, a + c + hG, b + c + ov, false);
  s += wal(-c - ov, -c - hG, a + c + ov, -c + hG, true) + wal(-c - ov, b + c - hG, a + c + ov, b + c + hG, true);
  for (const xg of [-c, a + c]) for (const yg of [-c, b + c]) {
    s += K.hidden(X(xg - hG), Y(yg - hG), X(xg - hG), Y(yg + hG), pal.steelLine) + K.hidden(X(xg + hG), Y(yg - hG), X(xg + hG), Y(yg + hG), pal.steelLine);
  }
  // Achsen: Stütze und Gurte
  s += K.axis(X(a / 2), Y(-c - ov) - 12, X(a / 2), Y(b + c + ov) + 12) + K.axis(X(-c - ov) - 12, Y(b / 2), X(a + c + ov) + 12, Y(b / 2));
  for (const yg of [-c, b + c]) s += K.axis(X(-c - ov) - 12, Y(yg), X(a + c + ov) + 12, Y(yg));
  for (const xg of [-c, a + c]) s += K.axis(X(xg), Y(-c - ov) - 12, X(xg), Y(b + c + ov) + 12);
  // Anker an den Ecken: Ankerplatte mit Flügelmutter
  for (const [tx, ty] of [[-c, -c], [a + c, -c], [-c, b + c], [a + c, b + c]]) s += tieMark(K, X(tx), Y(ty), clamp(0.12 * sc, 12, 18));
  // Beschriftung
  lab += K.label(X(a / 2), Y(b / 2) + 4, `${L('Stütze', 'Column')} ${f(a)} × ${f(b)} m`, { anchor: 'middle', weight: '600', cls: 'sk-plan-label', ital: false });
  lab += K.txt(X(a + c) + 14, Y(-c - hG) - 10, L('Anker', 'Tie'), { size: 11, color: pal.react, cls: 'sk-react-text' });
  lab += K.label(X(a / 2), Y(-c - hG) - 6, L('Gurt (2 U)', 'Waler (2 U)'), { anchor: 'middle', size: 11, color: pal.muted, cls: 'sk-muted' });
  // Masse: unten c | a | c und ℓ, rechts c | b | c und ℓ
  const yA = Y(b + c) + 30;
  const yB = yA + DIM_STYLE.chainGap;
  s += dimLine(X(-c) - DIM_STYLE.lineOver, yA, X(a + c) + DIM_STYLE.lineOver, yA);
  for (const x of [-c, 0, a, a + c]) s += dimSlash(X(x), yA) + extLine(X(x), (x === -c || x === a + c ? Y(b + c) : Y(b)) + DIM_STYLE.gap, X(x), yA + DIM_STYLE.extOver);
  s += K.hText((X(-c) + X(0)) / 2, yA, f(c)) + K.hText((X(0) + X(a)) / 2, yA, `a = ${f(a)}`) + K.hText((X(a) + X(a + c)) / 2, yA, f(c));
  s += K.hDim(X(-c), X(a + c), yB, `ℓ = ${f(a + 2 * c)}`);
  s += extLine(X(-c), yA + DIM_STYLE.extOver, X(-c), yB + DIM_STYLE.extOver) + extLine(X(a + c), yA + DIM_STYLE.extOver, X(a + c), yB + DIM_STYLE.extOver);
  const xR = X(a + c) + 34;
  s += dimLine(xR, Y(-c) - DIM_STYLE.lineOver, xR, Y(b + c) + DIM_STYLE.lineOver);
  for (const y of [-c, 0, b, b + c]) s += dimSlash(xR, Y(y), true) + extLine((y === -c || y === b + c ? X(a + c) : X(a)) + DIM_STYLE.gap, Y(y), xR + DIM_STYLE.extOver, Y(y));
  const vt = (y1, y2, t, x = xR) => K.dimText(x - DIM_STYLE.textGap, (Y(y1) + Y(y2)) / 2, t, { rot: -90 });
  s += vt(-c, 0, f(c)) + vt(0, b, `b = ${f(b)}`) + vt(b, b + c, f(c));
  const xR2 = xR + DIM_STYLE.chainGap;
  s += dimLine(xR2, Y(-c) - DIM_STYLE.lineOver, xR2, Y(b + c) + DIM_STYLE.lineOver) + dimSlash(xR2, Y(-c), true) + dimSlash(xR2, Y(b + c), true);
  s += extLine(xR + DIM_STYLE.extOver, Y(-c), xR2 + DIM_STYLE.extOver, Y(-c)) + extLine(xR + DIM_STYLE.extOver, Y(b + c), xR2 + DIM_STYLE.extOver, Y(b + c));
  s += vt(-c, b + c, `ℓ = ${f(b + 2 * c)}`, xR2);
  const aria = L('Grundriss der Stützenschalung mit Gurten und Ankern', 'Plan of the column formwork with walers and ties');
  return K.open('sk-front sk-plan sk-hatched', W, H, aria) + K.close(s + lab);
}

// ---------- Schalungsdruck: Ansicht von aussen ----------
// Von aussen gesehen liegen hintereinander: Schalhaut, senkrechte Träger, Gurte (zwei U mit Spalt), Ankerplatten
// bzw. Stützböcke. Träger hinter den Gurten verdeckt (gestrichelt), Achsen der Ankerlagen und Böcke strichpunktiert.
export function frontFigure(model, r) {
  if (r.column) return columnPlanFigure(model, r);
  const K = drawKit('frt');
  const { S, pal, w } = K;
  const single = model.system.kind === 'single';
  const Lw = r.length;
  const Ht = r.top;
  const W = 760;
  const padL = 74;
  const padR = 104;
  const lyRow = r.panel && r.lyingRow ? r.lyingRow : null; // Anker in liegenden Elementen: eigene Kette oben
  const padT = lyRow ? 52 + DIM_STYLE.chainGap : 52;
  const elRow = !r.panel && r.tieRow && r.tieRow.element && r.tieRow.nE > 1 ? r.tieRow : null; // Riegel je Element: eigene Kette
  const padB = elRow ? 92 + DIM_STYLE.chainGap : 92;
  const availW = W - padL - padR;
  const over = 0.06; // Gurte stehen etwas über
  // Reihe für Bruch und Kette: Anker (Wand) oder Stützböcke; lange Wände mit Bruch, Ansicht nicht flacher als 170 px
  const row = single ? r.braceRow : r.tieRow;
  const { sc, brk, X, pieces, xMin, xMax } = lengthAxis({ Lw, over, availW, padL, row, minSc: 170 / Ht, maxSc: 300 / Ht });
  const Y = (y) => padT + (Ht - y) * sc;
  const total = padT + Ht * sc + padB;
  const y0 = Y(0);
  const yT = Y(Ht);
  let s = '';
  let lab = '';

  // Schalhaut (Rückseite) bzw. Rahmenelemente je System (figure-panel.js: Randprofile, Querprofile, Plattenrückseite,
  // Lochreihe, Klemmen an den Stössen; liegende Aufstockung mit gedrehten Querprofilen)
  const pn = r.panel;
  const pSys = pn ? panelSystem(pn.id) : null;
  if (pn) s += panelFront(K, { pn, r, Lw, X, Y, sc, pieces });
  else for (const [a, b] of pieces(0, Lw)) s += S.area('timberLong', { x: X(a), y: yT, w: X(b) - X(a), h: y0 - yT }, { cls: 'sk-wood-face', width: w.edge });
  // Betonspiegel bzw. Füllhöhe (hinter der Schalung)
  const liquid = model.pressure.method === 'liquid';
  const surface = liquid ? r.pressure.level : r.H;
  if (Ht > surface + 1e-6) {
    for (const [a, b] of pieces(0, Lw)) s += K.line(X(a), Y(surface), X(b), Y(surface), liquid ? pal.water : pal.muted, w.thin + 0.4, { dash: '6 4', cls: 'sk-level' });
  }
  // Träger in Ansicht (Gurtfläche), in der Farbe des Herstellers
  const beam = beamOf(model);
  const beamFill = beamColors(K, beam).chord;
  const bw = Math.max(3, ((beam ? beam.bf : 80) / 1000) * sc);
  const xsB = r.beamRow.xs.filter((x) => X(x) !== null);
  for (const x of xsB) s += K.rect(X(x) - bw / 2, yT, bw, y0 - yT, { fill: beamFill, stroke: pal.woodLine, width: w.thin + 0.35, cls: 'sk-wood' });
  // Gurte (Rahmenschalung mit Ankern: keine, nur die Namen der Ankerlagen; Rahmenschalung mit Stützböcken: Riegel
  // durchlaufend auf den Ankerlagen der Elemente); je Element: ein Riegel je Element, Stoss mit Fuge
  const panelWalers = !!pn && single && !!r.brace;
  const wal = walerOf(model);
  const bU = clamp((wal.b / 1000) * sc, 4.5, 8);
  const gap = clamp(0.05 * sc, 2.5, 5);
  const walerParts = !pn && r.tieRow && r.tieRow.element ? r.tieRow.parts : [[xMin, xMax]];
  const jointGap = walerParts.length > 1 ? 1.5 : 0; // halbe Fuge in px
  const pitch = xsB.length > 1 ? Math.min(...xsB.slice(1).map((x, i) => X(x) - X(xsB[i])).filter((v) => v > 0)) : 99;
  r.gurts.forEach((g, i) => {
    const y = Y(g);
    if (!pn || panelWalers) for (const [p0, p1] of walerParts) for (const [a, b] of pieces(p0, p1)) {
      const xa = X(a) + (a === p0 && p0 > xMin + 1e-9 ? jointGap : 0);
      const xb = X(b) - (b === p1 && p1 < xMax - 1e-9 ? jointGap : 0);
      if (xb - xa < 1) continue; // Rest am Bruch: zu kurz zum Zeichnen
      for (const yy of [y - gap / 2 - bU, y + gap / 2]) {
        s += `<rect class="sk-steel" x="${r1(xa)}" y="${r1(yy)}" width="${r1(xb - xa)}" height="${r1(bU)}" fill="${S.base('steelView')}" stroke="${pal.steelLine}" stroke-width="${w.edge}"/>`;
      }
      // Träger hinter dem Gurt: verdeckte Kanten
      if (pitch >= 12 && bU >= 4) {
        let d = '';
        for (const x of xsB) {
          if (X(x) - bw / 2 < xa || X(x) + bw / 2 > xb) continue;
          for (const xx of [X(x) - bw / 2, X(x) + bw / 2]) d += `M${r1(xx)},${r1(y - gap / 2 - bU + 0.8)} V${r1(y - gap / 2 - 0.8)} M${r1(xx)},${r1(y + gap / 2 + 0.8)} V${r1(y + gap / 2 + bU - 0.8)}`;
        }
        if (d) s += K.path(d, { stroke: pal.woodLine, width: w.thin, dash: '2 1.6', cls: 'sk-hidden' });
      }
    }
    // Achse der Ankerlage
    for (const [a, b] of pieces(xMin, xMax)) s += K.axis(X(a) - (a === xMin ? 10 : 0), y, X(b) + (b === xMax ? 6 : 0), y);
    lab += K.txt(X(xMax) + 10, y + 4, r.reactions[i] ? r.reactions[i].name : '', { weight: '700', size: 12 });
  });
  // Stützböcke vor den Gurten: von aussen gesehen Schalhaut, Träger, Gurt (Longarine), aussen daran der Bock
  if (single && r.braceRow) {
    // Bock so hoch wie in der Zeichnung des Herstellers (höchstens bis zur Oberkante der Schalung); Anker je Bock
    // im Abstand nach dem Hersteller (Doka 0.30 m, PERI je nach Stab), sonst 0.30 m
    const br = r.brace;
    const shp = br && br.frame && br.frame.shape ? br.frame.shape : null;
    const zTop = shp ? Math.min(Ht, Math.max(...shp.boxes.map((b) => b[3]))) : Ht;
    const nA = br && br.count ? br.count : 1;
    const gapA = frameGap(br && br.frame, br && br.cap && br.cap.base ? br.cap.base.d : null) || 0.3;
    const offs = Array.from({ length: nA }, (_, i) => (i - (nA - 1) / 2) * gapA);
    const pw = clamp(0.1 * sc, 6, 9);
    // Höhe der Ankerplatte über der Bodenplatte (längs des Stabs bis zur Platte, wie im Schnitt)
    const phiA = br ? br.anchor.phi : 90;
    const sinA = Math.sin((phiA * Math.PI) / 180);
    const zPlate = (shp ? shp.plate : (0.17 + 0.095 * Math.cos((phiA * Math.PI) / 180)) / sinA + 0.02) * sinA;
    const ps = clamp(0.09 * sc, 5, 8); // Ankerplatte
    for (const x of r.braceRow.xs) {
      if (X(x) === null) continue;
      const cx = X(x);
      s += K.axis(cx, Y(zTop) - 9, cx, y0 + 9);
      s += `<rect class="sk-post" x="${r1(cx - pw / 2)}" y="${r1(Y(zTop))}" width="${r1(pw)}" height="${r1(y0 - Y(zTop))}" fill="${K.braceFill}" stroke="${pal.brace}" stroke-width="${w.edge}"/>`;
      s += K.path(`M${r1(cx - pw / 2 + 1.6)},${r1(Y(zTop))} V${r1(y0)} M${r1(cx + pw / 2 - 1.6)},${r1(Y(zTop))} V${r1(y0)}`, { stroke: pal.brace, width: w.thin, cls: 'sk-brace-line' });
      // Anschluss an die Gurte bzw. Riegel: Lasche quer über den Stiel, beidseits ein Bolzen im Gurt
      for (const g of r.gurts) {
        if (g > zTop + 1e-9) continue;
        s += K.rect(cx - pw / 2 - 4, Y(g) - 3.6, pw + 8, 7.2, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel-view sk-brace-conn', rx: 1.2 });
        for (const sg of [-1, 1]) s += K.bolt(cx + sg * (pw / 2 + 1.9), Y(g), 1.2, pal.steelLine, 'sk-bolt-brace');
      }
      // Fuss: Fussplatte auf der Bodenplatte; darüber der Ankerriegel quer vor dem Stiel (auf der Konsole des Bocks),
      // die Anker beidseits des Stiels: Stab von der Bodenplatte herauf, Ankerplatte mit Mutter auf dem Riegel
      const yP = Math.min(y0 - 7, Y(zPlate));
      const half = Math.max(pw / 2 + 4, ((nA - 1) / 2) * gapA * sc + ps / 2 + 2.5);
      s += K.rect(cx - pw / 2 - 3, y0 - 2.5, pw + 6, 2.5, { fill: K.braceFill, stroke: pal.brace, width: w.edge, cls: 'sk-brace-foot' });
      const xsA = offs.map((o) => X(x + o)).filter((xx) => xx !== null);
      for (const xx of xsA) s += K.line(xx, yP, xx, y0, pal.react, 1.7, { cls: 'sk-tie-rod sk-anchor-rod' });
      if (nA > 1) {
        const hR = clamp(0.1 * sc, 4.5, 8);
        s += K.rect(cx - half, yP - hR / 2, 2 * half, hR, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-view sk-anchor-waler' });
        // Gurt bzw. Riegel auf fast gleicher Höhe liegt hinter dem Ankerriegel: seine Kanten laufen dort verdeckt
        // (gestrichelt) durch, darüber und darunter bleibt er sichtbar; sonst die Fuge der zwei U des Ankerriegels
        let hid = '';
        for (const g of r.gurts) for (const e of [-gap / 2 - bU, -gap / 2, gap / 2, gap / 2 + bU]) {
          const ye = Y(g) + e;
          if (ye > yP - hR / 2 + 0.6 && ye < yP + hR / 2 - 0.6) hid += `M${r1(cx - half + 0.8)},${r1(ye)} H${r1(cx + half - 0.8)}`;
        }
        if (hid) s += K.path(hid, { stroke: pal.steelLine, width: w.thin, dash: '2 1.6', cls: 'sk-hidden sk-waler-hid' });
        else if (hR >= 6) s += K.line(cx - half, yP, cx + half, yP, pal.steelLine, w.thin, { cls: 'sk-steel-line' });
      }
      for (const xx of xsA) {
        s += K.rect(xx - ps / 2, yP - ps / 2, ps, ps, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel sk-anchor-plate' });
        s += `<circle class="sk-anchor" cx="${r1(xx)}" cy="${r1(yP)}" r="${r1(Math.min(2.2, ps / 2 - 0.8))}" fill="${pal.react}"/>`;
      }
    }
  }
  // Anker: Ankerplatte mit Flügelmutter
  if (!single && r.tieRow) {
    const ps = clamp(0.12 * sc, 10, 13);
    // Achsen der Ankerstellen (stehende Elemente bzw. Trägerschalung)
    for (const x of r.tieRow.xs) if (X(x) !== null) s += K.axis(X(x), yT - 7, X(x), y0 + 7);
    r.gurts.forEach((g, i) => {
      const lying = r.panel && r.panel.stack.levels[i] && r.panel.stack.levels[i].lying;
      for (const x of lying ? lyRow.xs : r.tieRow.xs) {
        if (X(x) === null) continue;
        // Rahmenschalung: Ankerplatte und Mutter des Systems im Elementstoss
        s += pSys ? panelTie(K, pSys, X(x), Y(g), ps) : tieMark(K, X(x), Y(g), ps);
      }
    });
  }
  // Bruch
  if (brk) {
    const xm = X(brk.xa) + brk.gapPx / 2;
    const ym = (yT + y0) / 2;
    s += K.path(`M${r1(xm - 3)},${r1(yT - 12)} L${r1(xm - 3)},${r1(ym - 8)} L${r1(xm + 4)},${r1(ym - 3)} L${r1(xm - 4)},${r1(ym + 3)} L${r1(xm + 3)},${r1(ym + 8)} L${r1(xm + 3)},${r1(y0 + 12)}`, { stroke: pal.muted, width: w.thin + 0.6, cls: 'sk-break', join: 'miter' });
  }
  // Boden
  for (const [a, b] of pieces(xMin - 0.1, xMax + 0.1)) s += K.ground(X(a), X(b), y0);

  // Masse unten: Anker- bzw. Bockstellen, darunter die Länge
  const yA = y0 + 30;
  const yB = yA + DIM_STYLE.chainGap;
  if (row) {
    s += K.hChain(yA, row.panel && !row.inner ? row.xs : [0, ...row.xs, Lw], X, y0);
    // Riegel je Element: Stösse der Riegel als zweite Kette, die Länge darunter
    const yL = elRow ? yB + DIM_STYLE.chainGap : yB;
    if (elRow) s += K.hChain(yB, [0, ...elRow.joints, Lw], X, null);
    s += K.hDim(X(0), X(Lw), yL, `L = ${f(Lw)}`);
    s += extLine(X(0), yA + DIM_STYLE.extOver, X(0), yL + DIM_STYLE.extOver) + extLine(X(Lw), yA + DIM_STYLE.extOver, X(Lw), yL + DIM_STYLE.extOver);
  }
  // Masse oben: Träger bzw. Elemente
  const yTop = yT - 22;
  const xLab = Math.max(6, X(xMin) - 96);
  s += K.hChain(yTop, [0, ...(pn ? r.panelRow.xs : r.beamRow.xs), Lw], X, yT - 2 * DIM_STYLE.gap);
  lab += K.txt(xLab, yTop + 4, pn ? L('Elemente', 'Panels') : L('Träger', 'Beams'), { size: 11, color: pal.muted, cls: 'sk-muted' });
  if (lyRow) {
    const yLy = yTop - DIM_STYLE.chainGap;
    s += K.hChain(yLy, [0, ...lyRow.xs, Lw], X, null);
    lab += K.txt(xLab, yLy + 4, L('Anker liegend', 'Ties (horizontal panel)'), { size: 11, color: pal.muted, cls: 'sk-muted' });
  }
  lab += K.txt(xLab, yA + 4, single ? L('Böcke', 'Frames') : L('Anker', 'Ties'), { size: 11, color: pal.muted, cls: 'sk-muted' });
  if (elRow) lab += K.txt(xLab, yB + 4, L('Riegel', 'Walers'), { size: 11, color: pal.muted, cls: 'sk-muted' });
  // rechts: Lage der Gurte
  const xd = X(xMax) + 48;
  const ys = [0, ...r.gurts, Ht];
  for (let i = 0; i < ys.length - 1; i++) {
    if (ys[i + 1] - ys[i] < 1e-6) continue;
    s += K.vDim(xd, Y(ys[i + 1]), Y(ys[i]), fm(ys[i + 1] - ys[i]), null, { out: 1 });
  }
  for (const y of ys) s += extLine(X(xMax) + 24, Y(y), xd + DIM_STYLE.extOver, Y(y));
  // links: Höhe
  s += K.vDim(X(xMin) - 30, yT, y0, `${fm(Ht)}`, X(xMin)); // NOE 2.65 + 1.325 = 3.975, nicht „3.98“

  const aria = panelWalers ? L('Ansicht der Rahmenschalung mit Elementen, Riegeln und Stützböcken', 'Elevation of the panel formwork with panels, walers and brace frames') : pn ? L('Ansicht der Rahmenschalung mit Elementen und Ankerstellen', 'Elevation of the panel formwork with panels and tie positions') : L('Ansicht der Schalung mit Trägern, Gurten und Ankerstellen', 'Elevation of the formwork with beams, walers and tie positions');
  return K.open('sk-front sk-hatched', W, total, aria) + K.close(s + lab);
}

// ---------- Einhäuptige Wand: Grundriss der Bodenplatte ----------
// Draufsicht: Wand (Beton, geschnitten) gegen das Erdreich, davor die Schalung (Schalhaut und Träger geschnitten,
// Gurt in Ansicht), senkrecht dazu die Stützböcke an ihren Stellen, je Bock der Ankerriegel mit den Ankern in der
// Bodenplatte und hinten die Abstützung. Quer zur Wand z ab der Betonfläche: Anker bei X (Systemmass des Herstellers),
// Abstützung hinten bei X + b. Der schräge Anker läuft in der Platte zur Wand hin (verdeckt, gestrichelt), über der
// Platte zum Bock. Masse: längs der Wand Rand – Bockabstände – Rand und L, quer Wanddicke, X und Abstand bis zur
// Abstützung. Bock mit eigener Geometrie: Lage des Ankers schematisch (ohne Mass X).
export function slabPlanFigure(model, r) {
  const br = r.brace;
  const row = r.braceRow;
  if (!br || !row) return '';
  const K = drawKit('slb');
  const { S, pal, w } = K;
  const Lw = r.length;
  const d = model.pressure.plan.d > 0 ? model.pressure.plan.d : 0.25;
  const fr = br.frame;
  const geo = fr && fr.geo && fr.geo.X !== undefined ? fr.geo : null;
  const shp = fr && fr.shape && geo ? fr.shape : null;
  // zF: Hinterkante der Schalung (Bock steht daran), zE: Austritt des Ankers, zR: Abstützung hinten, zB: Ende des Bocks
  let zF;
  let zE;
  let zR;
  let zB;
  // Rahmenschalung: Element und Riegel im wahren Massstab, der Bock steht an den Riegeln (wie im Schnitt)
  const pbg = panelBraceGeo(model, r);
  if (pbg) {
    zF = pbg.zF;
    zE = pbg.zE !== null ? pbg.zE : zF + 0.05;
    // Abstützung hinten wie im Schnitt: Systemmass a des Herstellers (ab Betonfläche, verschoben um dX)
    zR = geo && geo.a ? geo.a + pbg.dX : shp ? zE + shp.rear : zE + br.b;
    zB = shp ? zE + Math.max(...shp.boxes.map((b) => b[1]), ...shp.bars.flatMap((b) => [b[0], b[2]])) : zR + 0.05;
  } else if (shp) {
    zE = geo.X;
    zF = Math.max(0.06, geo.X + Math.min(...shp.boxes.map((b) => b[0])));
    zR = geo.a ? geo.a : geo.X + shp.rear; // wie im Schnitt: a des Herstellers

    zB = geo.X + Math.max(...shp.boxes.map((b) => b[1]), ...shp.bars.flatMap((b) => [b[0], b[2]]));
  } else if (geo) {
    zE = geo.X;
    zF = Math.max(0.06, geo.X - 0.05);
    zR = geo.a ? geo.a : zE + br.b;
    zB = zR + 0.05;
  } else {
    zF = 0.3;
    zE = zF + 0.05;
    zR = zE + br.b;
    zB = zR + 0.05;
  }
  const margin = 0.35; // Platte über die Böcke hinaus
  const W = 760;
  const padL = 40;
  const padR = 164; // Platz für „bis Abstützung 2.18“ / „to rear support 2.18“ auch in breiterer Schrift (Android)
  const availW = W - padL - padR;
  const depth = d + zB + margin;
  const maxSc = Math.min(150, 330 / depth);
  // lange Wände mit Bruch: mindestens 70 px/m, damit die Ankerpaare je Bock lesbar bleiben
  const ax = lengthAxis({ Lw, over: margin, availW, padL, row, minSc: Math.min(70, maxSc), maxSc });
  const { sc, X, pieces } = ax;
  const padT = 26;
  const Y = (z) => padT + (d + z) * sc;
  const yW = Y(-d);
  const y0 = Y(0);
  const ySlab = Y(zB + margin);
  let s = '';
  let lab = '';
  // Bodenplatte (Ansicht von oben, ohne Schraffur), Wand im Schnitt, Erdreich dahinter
  for (const [a, b] of pieces(-margin, Lw + margin)) s += K.rect(X(a), y0, X(b) - X(a), ySlab - y0, { fill: pal.concrete, stroke: pal.concreteLine, width: w.edge, cls: 'sk-slab-top' });
  for (const [a, b] of pieces(0, Lw)) {
    s += S.area('concrete', { x: X(a), y: yW, w: X(b) - X(a), h: y0 - yW }, { cls: 'sk-conc' });
    s += K.ground(X(a), X(b), yW, false);
  }
  // Schalung: Schalhaut und Träger im Schnitt, Gurt in Ansicht – in der Tiefe bis zF wie im Schnitt
  const k = zF / DEPTH;
  const zS = 4 * k;
  const zG = pbg ? pbg.dP : 26 * k;
  // Rahmenschalung: Elemente im Schnitt (Randprofile an den Stössen), dahinter der Riegel statt des Gurts
  if (pbg) s += panelPlan(K, pbg.sys, { xs: [0, ...r.panelRow.xs, Lw], X, pieces, y0, sc });
  else for (const [a, b] of pieces(0, Lw)) s += K.patRect(X(a), y0, X(b) - X(a), zS * sc, pal.plywood, K.pats.plyH(), 'sk-wood') + K.rect(X(a), y0, X(b) - X(a), zS * sc, { fill: 'none', stroke: pal.woodLine, width: zS * sc < 3 ? w.thin + 0.2 : w.edge });
  const beam = beamOf(model) || { h: 200, bf: 80, tf: 40, tw: 25 };
  const kB = ((zG - zS) * sc) / beam.h;
  for (const x of r.beamRow.xs) {
    if (X(x) === null) continue;
    s += beamCross(K, { x: X(x), y: Y(zS), ux: 1, uy: 0, vx: 0, vy: 1 }, kB, { ...beam, bf: Math.min(beam.bf, (0.09 * sc) / kB) }, { fine: false });
  }
  for (const [a, b] of pieces(-0.06, Lw + 0.06)) {
    const yg = Y(zG);
    const hg = Y(zF) - yg;
    s += K.rect(X(a), yg, X(b) - X(a), hg, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-view' });
    if (hg >= 5) s += K.line(X(a), yg + hg * 0.3, X(b), yg + hg * 0.3, pal.steelLine, w.thin, { cls: 'sk-steel-line' });
  }
  // Böcke, Abstützung hinten, Anker
  const nA = br.count || 1;
  const gapA = frameGap(fr, br.cap && br.cap.base ? br.cap.base.d : null) || 0.3;
  const offs = Array.from({ length: nA }, (_, i) => (i - (nA - 1) / 2) * gapA);
  const an = br.anchor;
  const ph = (an.phi * Math.PI) / 180;
  const embed = anchorKind(br.cap ? br.cap.base : null).len * Math.cos(ph);
  // Ankerplatte und Stabende über der Platte, im Grundriss ab dem Austritt (wie im Schnitt: plate, rod längs des Stabs)
  const above = (shp ? shp.plate : 0.11) * Math.cos(ph);
  const rodEnd = (shp ? shp.rod : 0.16) * Math.cos(ph);
  const half = Math.max(0.05, 2.8 / sc);
  const foot = Math.max(7, 0.12 * sc);
  const ps = clamp(0.1 * sc, 6, 10);
  for (const x of row.xs) {
    if (X(x) === null) continue;
    const cx = X(x);
    const xa = X(x - half);
    const pw = X(x + half) - xa;
    // Achse des Bocks, Bock von oben (zwei Profile nebeneinander), Fussplatte der Spindel hinten
    s += K.axis(cx, Y(zF) - 4, cx, Y(zB) + 12);
    s += `<rect class="sk-post" x="${r1(xa)}" y="${r1(Y(zF))}" width="${r1(pw)}" height="${r1(Y(zB) - Y(zF))}" fill="${K.braceFill}" stroke="${pal.brace}" stroke-width="${w.edge}"/>`;
    if (pw >= 5) s += K.line(cx, Y(zF), cx, Y(zB), pal.brace, w.thin, { cls: 'sk-brace-line' });
    s += K.rect(cx - foot, Y(zR) - 3.5, 2 * foot, 7, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-view' });
    // Ankerriegel quer über die Anker des Bocks
    if (nA > 1) {
      const xl = X(x + offs[0]);
      const xr = X(x + offs[nA - 1]);
      if (xl !== null && xr !== null) s += K.rect(xl - ps / 2 - 3, Y(zE + above) - 3.5, xr - xl + ps + 6, 7, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-view' });
    }
    for (const o of offs) {
      const ox = X(x + o);
      if (ox === null) continue;
      s += K.line(ox, Y(zE), ox, Y(zE - embed), pal.react, 1.3, { dash: '4 3', cls: 'sk-tie-hidden' });
      s += K.line(ox, Y(zE), ox, Y(zE + rodEnd), pal.react, 2, { cls: 'sk-tie-rod' });
      s += K.rect(ox - ps / 2, Y(zE + above) - ps / 2, ps, ps, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.thin + 0.3, cls: 'sk-steel-view' });
      s += `<circle class="sk-anchor" cx="${r1(ox)}" cy="${r1(Y(zE))}" r="3.2" fill="${pal.react}"/>`;
    }
  }
  if (ax.brk) s += K.brk(ax.X(ax.brk.xa) + ax.brk.gapPx / 2, yW - 10, ySlab + 6);
  // Beschriftung
  lab += K.label(X(0) + 8, (yW + y0) / 2 + 4, L(`Wand d = ${f(d)}`, `Wall d = ${f(d)}`), { size: 11, weight: '600', cls: 'sk-plan-label', ital: false });
  const xEnd = X(Lw + margin);
  // mit Schild: die Hilfslinie des Wandendes läuft sonst durch das Wort
  lab += K.label(xEnd - 6, ySlab - 6, L('Bodenplatte', 'Base slab'), { anchor: 'end', size: 11, color: pal.muted, cls: 'sk-muted' });
  // Masse längs der Wand: Rand – Böcke – Rand, darunter L
  const yA = ySlab + 28;
  const yB = yA + DIM_STYLE.chainGap;
  s += K.hChain(yA, [0, ...row.xs, Lw], X, Y(zB));
  s += K.hDim(X(0), X(Lw), yB, `L = ${f(Lw)}`);
  s += extLine(X(0), y0 + DIM_STYLE.gap, X(0), yB + DIM_STYLE.extOver) + extLine(X(Lw), y0 + DIM_STYLE.gap, X(Lw), yB + DIM_STYLE.extOver);
  // Masse quer zur Wand rechts: Wanddicke, X (nur mit Systemmass), Abstand bis zur Abstützung; Zahlen waagrecht daneben
  const xd = xEnd + 26;
  const marks = [[-d, 0, `d = ${f(d)}`], ...(geo ? [[0, zE, `X = ${f(zE)}`]] : []), [zE, zR, L(`bis Abstützung ${f(zR - zE)}`, `to rear support ${f(zR - zE)}`)]];
  const zs = [...new Set(marks.flatMap((mk) => [mk[0], mk[1]]))];
  s += dimLine(xd, Y(Math.min(...zs)) - DIM_STYLE.lineOver, xd, Y(Math.max(...zs)) + DIM_STYLE.lineOver);
  for (const z of zs) s += dimSlash(xd, Y(z), true) + extLine(xEnd - 14, Y(z), xd + DIM_STYLE.extOver, Y(z));
  // Masszahlen nicht übereinander: jede mindestens 13 px unter der vorigen
  let yPrev = -Infinity;
  for (const [za, zb, t] of marks) {
    const yt = Math.max((Y(za) + Y(zb)) / 2 + 4, yPrev + 13);
    lab += K.dimText(xd + 8, yt, t, { anchor: 'start' });
    yPrev = yt;
  }
  // Legende: Anker je Bock, Abstand, Lage
  const name = br.cap ? nm(br.cap.base.name) : L('Anker', 'anchor');
  const where = geo ? L(`Austritt X = ${f(zE)} m vor der Betonfläche`, `exit X = ${f(zE)} m in front of the concrete face`) : L('Lage am Fuss schematisch (eigener Bock)', 'position at the foot schematic (own frame)');
  const leg1 = L(`${row.n} Böcke, je ${nA} × ${name}${nA > 1 ? ` im Abstand s = ${f(gapA)} m` : ''}`, `${row.n} frames, each ${nA} × ${name}${nA > 1 ? ` at s = ${f(gapA)} m` : ''}`);
  const leg2 = `${where}${L(`, unter ${f(an.phi, 0)}° zur Wand hin (gestrichelt: in der Platte)`, `, at ${f(an.phi, 0)}° towards the wall (dashed: inside the slab)`)}`;
  const yL = yB + 30;
  lab += K.txt(padL, yL, leg1, { size: 11.5, ital: false });
  lab += K.txt(padL, yL + 16, leg2, { size: 11, color: pal.muted, cls: 'sk-muted', ital: false });
  const aria = L('Grundriss der Bodenplatte mit Stützböcken und Ankern', 'Plan of the base slab with brace frames and anchors');
  return K.open('sk-front sk-plan sk-slabplan sk-hatched', W, yL + 26, aria) + K.close(s + lab);
}
// ---------- Auftrieb ----------
// Querschnitt durch das Medium (Frischbeton im Schnitt in der Schalung bzw. Wasser im Graben), darin die Teile: Rohre
// als Ring mit Achsenkreuz, Aussparungen und Einbauteile als Körper mit Diagonalkreuz; Auftrieb und Eigengewicht als
// Pfeile. Opus-Prüfung 26.12., C4 und C11:
//   - Teile links (x 40 … 450), die Pfeile rechts in einem eigenen Bereich: Sie laufen nie durch ein Teil (vorher bei
//     4, 6, 7 … Symbolen gleicher Grösse mitten durch das 2. und 3. Rohr).
//   - Je Teil mindestens ein Symbol, darunter „× n“; höchstens 12 Symbole (je Teil höchstens 6) und 12 Teile, ein Satz
//     nennt die nicht gezeichneten (vorher fehlten Teile wortlos, n = 50 zeigte 6 Kreise ohne „50“).
//   - Massstab nur aus den gezeichneten Teilen, für alle gleich.
//   - Wasser im Graben: seitlich und unten Boden statt Sperrholzschalung.
export const BUOY_FIG = { W: 640, H: 300, partsX: [40, 450], arrowUp: 480, arrowDown: 595, maxSymbols: 12, maxPerPart: 6 };
export function buoyancyFigure(model, r) {
  const K = drawKit('buo');
  const { S, pal, w, lw } = K;
  const b = model.buoyancy;
  const { W, H } = BUOY_FIG;
  let s = '';
  let over = '';
  const water = b.medium === 'water';
  const [bx, by, bw, bh] = [20, 60, W - 40, H - 90];
  s += water ? S.area('water', { x: bx, y: by, w: bw, h: bh }, { cls: 'sk-water', width: 0, opacity: 0.14 }) : S.area('concrete', { x: bx, y: by, w: bw, h: bh }, { cls: 'sk-conc', width: 0 });
  // Spiegel oben; Frischbeton (und eigene Wichte): Schalhaut seitlich und unten im Schnitt; Wasser: Grabenwände und Sohle
  s += K.line(bx, by, bx + bw, by, water ? pal.water : pal.concreteLine, w.edge, { cls: 'sk-surface' }) + K.levelMark(bx + bw - 30, by, water ? pal.water : pal.muted);
  if (water) {
    s += K.groundV(bx, by - 8, by + bh) + K.ground(bx, bx + bw, by + bh);
    let d = '';
    for (let y = by - 4; y <= by + bh - 4; y += 9) d += `M${r1(bx + bw + 1)},${r1(y)} l5.5,5.5`;
    s += K.line(bx + bw, by - 8, bx + bw, by + bh, pal.ground, w.ground, { cls: 'sk-ground' }) + K.path(d, { stroke: pal.ground, width: lw.hatch + 0.3, cls: 'sk-comb' });
  } else {
    for (const x of [bx - 5, bx + bw]) s += K.patRect(x, by - 8, 5, bh + 13, pal.plywood, S.hatch('plywood'), 'sk-wood') + K.rect(x, by - 8, 5, bh + 13, { fill: 'none', stroke: pal.woodLine, width: w.edge });
    s += K.patRect(bx, by + bh, bw, 5, pal.plywood, K.pats.plyH(), 'sk-wood') + K.rect(bx, by + bh, bw, 5, { fill: 'none', stroke: pal.woodLine, width: w.edge });
  }
  over += K.txt(28, 50, water ? L(`Wasser γ = ${f(b.gamma, 1)} kN/m³`, `Water γ = ${f(b.gamma, 1)} kN/m³`) : b.medium === 'custom' ? L(`Medium γ = ${f(b.gamma, 1)} kN/m³`, `Medium γ = ${f(b.gamma, 1)} kN/m³`) : L(`Frischbeton γ = ${f(b.gamma, 1)} kN/m³`, `Fresh concrete γ = ${f(b.gamma, 1)} kN/m³`), { color: pal.muted, cls: 'sk-muted' });
  // Teile nebeneinander, je Teil eine Gruppe gleicher Symbole
  const layout = buoyancyLayout(r.rows);
  const cy = by + 90;
  layout.groups.forEach((g) => {
    const it = g.row.item;
    g.xs.forEach((cx) => {
      if (it.kind === 'pipe') {
        const rr = Math.max((it.D * layout.scale) / 2, 2.5);
        // Rohr: Wand im Schnitt, innen leer; Achsenkreuz
        s += `<circle class="sk-part" cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(rr)}" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${w.cut}"/>`;
        if (rr > 9) s += K.circle(cx, cy, rr - Math.max(2.2, rr * 0.1), { fill: 'none', stroke: pal.ink, width: w.thin + 0.2, cls: 'sk-part-line' });
        s += K.axis(cx - rr - 6, cy, cx + rr + 6, cy) + K.axis(cx, cy - rr - 6, cx, cy + rr + 6);
      } else {
        const wd = Math.max((it.kind === 'rect' ? it.b : Math.cbrt(it.V)) * layout.scale, 4);
        const h = Math.max((it.kind === 'rect' ? it.h : Math.cbrt(it.V)) * layout.scale, 4);
        // Aussparung bzw. Einbauteil: Körper mit Diagonalkreuz
        s += `<rect class="sk-part" x="${r1(cx - wd / 2)}" y="${r1(cy - h / 2)}" width="${r1(wd)}" height="${r1(h)}" fill="${pal.paper}" stroke="${pal.ink}" stroke-width="${w.cut}"/>`;
        s += K.path(`M${r1(cx - wd / 2)},${r1(cy - h / 2)} L${r1(cx + wd / 2)},${r1(cy + h / 2)} M${r1(cx + wd / 2)},${r1(cy - h / 2)} L${r1(cx - wd / 2)},${r1(cy + h / 2)}`, { stroke: pal.ink, width: w.thin, cls: 'sk-part-line' });
      }
    });
    // Anzahl unter der Gruppe: bei mehreren Teilen immer, sonst wenn mehr als ein Stück
    if (layout.groups.length > 1 || it.n > 1) over += K.label(g.mid, cy + g.half + (it.kind === 'pipe' ? 22 : 16), `× ${it.n}`, { anchor: 'middle', size: 11, color: pal.muted, cls: 'sk-muted sk-count', ital: false });
  });
  if (layout.missing) over += K.label(40, by + bh - 9, L(`+ ${layout.missing} weitere${layout.missing === 1 ? 's Teil' : ' Teile'} nicht gezeichnet (gerechnet mit allen)`, `+ ${layout.missing} more part${layout.missing === 1 ? '' : 's'} not drawn (all are in the calculation)`), { size: 11, color: pal.muted, cls: 'sk-muted sk-missing', ital: false });
  // Kräfte im eigenen Bereich rechts: Auftrieb nach oben, Eigengewicht nach unten, versetzt, damit keine Beschriftung
  // den anderen Pfeil kreuzt
  const xu = BUOY_FIG.arrowUp;
  const xd = BUOY_FIG.arrowDown;
  s += K.arrow(xu, 200, xu, 80, pal.up, { width: 2.4, head: 9, cls: 'sk-up' });
  over += K.label(xu + 7, 96, `F_A = ${f(r.FA, 3)} kN`, { color: pal.up, cls: 'sk-up-text', weight: '600' });
  s += K.arrow(xd, 130, xd, 250, pal.react, { width: 2.4, head: 9, cls: 'sk-react' });
  over += K.label(xd - 7, 246, `G = ${f(r.G, 3)} kN`, { anchor: 'end', color: pal.react, cls: 'sk-react-text', weight: '600' });
  over += K.txt(W / 2, 22, r.floats ? L(`F_res = ${resText(r.res)} kN nach oben – halten`, `F_res = ${resText(r.res)} kN upwards – hold down`) : L(`F_res = ${resText(r.res)} kN – Eigengewicht hält`, `F_res = ${resText(r.res)} kN – self-weight holds`), { anchor: 'middle', size: 14, weight: '700', color: r.floats ? pal.react : pal.up, cls: r.floats ? 'sk-react-text' : 'sk-up-text' });
  const aria = L('Auftrieb und Eigengewicht', 'Uplift and self-weight');
  return K.open(`sk-buoy sk-hatched${water ? ' sk-buoy-water' : ''}`, W, H, aria) + K.close(s + over);
}

// Lage der Symbole im Bereich der Teile (für die Skizze und die Tests): groups [{ row, xs (Mitten), mid, half (halbe
// Höhe in px) }], scale (px je m, aus den gezeichneten Teilen), missing (Zahl der nicht gezeichneten Teile)
export function buoyancyLayout(rows) {
  const { partsX: [x0, x1], maxSymbols, maxPerPart } = BUOY_FIG;
  const shown = rows.slice(0, maxSymbols);
  // je Teil so viele Symbole wie möglich: höchstens 6 und höchstens n, zusammen höchstens 12
  let cap = maxPerPart;
  while (cap > 1 && shown.reduce((sum, row) => sum + Math.min(row.item.n, cap), 0) > maxSymbols) cap--;
  const counts = shown.map((row) => Math.max(1, Math.min(row.item.n, cap)));
  const gap = 0.5; // Lücke zwischen den Gruppen in Feldbreiten
  const units = counts.reduce((sum, c) => sum + c, 0) + gap * (counts.length - 1);
  const slot = (x1 - x0) / Math.max(units, 1);
  const dim = (it) => (it.kind === 'pipe' ? it.D : it.kind === 'rect' ? Math.max(it.b, it.h) : Math.cbrt(it.V));
  const maxDim = Math.max(...shown.map((row) => dim(row.item)), 1e-6);
  const scale = Math.min(slot * 0.7, 110) / maxDim;
  let x = x0;
  const groups = shown.map((row, i) => {
    const xs = Array.from({ length: counts[i] }, (_, k) => x + slot * (k + 0.5));
    const it = row.item;
    const hm = it.kind === 'pipe' ? Math.max(it.D * scale, 5) : Math.max((it.kind === 'rect' ? it.h : Math.cbrt(it.V)) * scale, 4);
    const g = { row, xs, mid: x + (slot * counts[i]) / 2, half: hm / 2 };
    x += slot * (counts[i] + gap);
    return g;
  });
  return { groups, scale, slot, missing: rows.length - shown.length };
}

// ---------- Querschnitte Träger und Gurt (Masse aus den Datenblättern) ----------
// Links der Träger im waagrechten Schnitt hinter der Schalhaut (I aus zwei Holzgurten und Steg, Gitterträger mit
// Strebe in Ansicht, Kantholz), rechts der Gurt im senkrechten Schnitt: n Profile übereinander, Steg waagrecht
// (Biegung um die starke Achse), bei zwei Profilen Rücken an Rücken mit Spalt für den Ankerstab. Massstäblich in mm;
// Flanschneigung und Rundungen angedeutet, der Spalt zwischen den Profilen ist schematisch.
export function memberSectionFigure(model, r) {
  const K = drawKit('mem');
  const { S, pal, w } = K;
  const m = model.members;
  const t = Math.max(m.sheet.t || 21, 1);
  const beam = beamOf(model);
  // Gurt: Walzprofil oder PERI-Riegel (2 × UPN); Doka-Riegel ohne veröffentlichten Querschnitt: nicht gezeichnet
  const wc = walerCross(m.waler.profile, m.waler.count);
  const wl = wc ? wc.prof : null;
  const n = wc ? wc.n : 1;
  const tied = model.system.kind !== 'single';
  const tie = TIES[model.system.tie && model.system.tie.type];
  const d = tie ? tie.d : 15;
  const gap = n > 1 ? Math.max(40, d + 20) : 0;
  const wlStack = wl ? n * wl.b + (n - 1) * gap : 0;
  const bh = beam ? beam.h : 200;
  const k = Math.min(0.9, 190 / Math.max(bh + t, wl ? wl.h : 0, wlStack, 120));
  const top = 34;
  let s = '';
  let over = '';
  const note = (x, y, text, opts = {}) => K.txt(x, y, text, { size: 10, color: pal.muted, cls: 'sk-muted', ...opts });

  // --- Träger: Schalhaut oben (Betonseite), Träger darunter ---
  const cx = 120;
  const yA = top + 26;
  let x1 = 250;
  let textBottom = 0; // tiefste Schriftzeile unter dem Träger (Höhe der Skizze)
  over += K.title(16, L('Träger – Schnitt waagrecht', 'Beam – horizontal section'));
  if (beam) {
    const bf = beam.bf * k;
    const ww = Math.max(bf * 2.4, 150);
    // Beton über der Schalhaut (abgebrochen), Schalhaut im Schnitt
    s += S.area('concrete', { x: cx - ww / 2, y: yA - 12, w: ww, h: 12 }, { cls: 'sk-conc', width: 0 });
    s += K.patRect(cx - ww / 2, yA, ww, t * k, pal.plywood, K.pats.plyH(), 'sk-wood') + K.rect(cx - ww / 2, yA, ww, t * k, { fill: 'none', stroke: pal.woodLine, width: w.cut });
    over += note(cx + ww / 2 + 4, yA + (t * k) / 2 + 4, L(`Schalhaut ${f(t, 0)} mm`, `sheathing ${f(t, 0)} mm`));
    const yb = yA + t * k;
    const h = beam.h * k;
    s += beamCross(K, { x: cx, y: yb, ux: 1, uy: 0, vx: 0, vy: 1 }, k, beam);
    s += K.axis(cx, yb - 4, cx, yb + h + 8);
    if (!beam.rect) {
      const tf = beam.tf * k;
      const tw = (beam.tw || 25) * k;
      if (beam.tw) over += note(cx + tw / 2 + 5, yb + h / 2 + 4, `t_w = ${f(beam.tw, 1).replace(/\.0$/, '')}`);
      over += note(cx + bf / 2 + 6, yb + tf / 2 + 4, f(beam.tf, 0));
    }
    s += K.hDim(cx - bf / 2, cx + bf / 2, yb + h + 16, f(beam.bf, 0));
    s += K.vDim(Math.max(16, cx - ww / 2 + 2), yb, yb + h, `h = ${f(beam.h, 0)}`, cx - bf / 2); // Masszahl nicht über den linken Rand
    const hint = beam.lattice ? L('Gitterträger: Gurte im Schnitt, Strebe in Ansicht', 'lattice girder: chords in section, strut in elevation') : !beam.rect && !beam.tw ? L('Stegdicke im Datenblatt nicht angegeben', 'web thickness not given in the data sheet') : '';
    over += K.txt(16, yb + h + 40, beam.name, { size: 10.5, weight: '600', ital: false });
    if (hint) over += note(16, yb + h + 54, hint);
    textBottom = yb + h + (hint ? 54 : 40);
    x1 = Math.max(250, cx + ww / 2 + 100);
  } else {
    over += K.txt(16, yA + 20, L('eigene Werte: kein Querschnitt', 'custom values: no cross-section'), { size: 10.5, color: pal.muted, cls: 'sk-muted' });
  }

  // --- Gurt: Schalhaut und Träger links (senkrecht, Träger längs geschnitten), Profile rechts davon ---
  const x0 = x1 + 20;
  over += K.title(x0, L('Gurt – Schnitt senkrecht', 'Waler – vertical section'));
  let W = x0 + 200;
  let Hh = Math.max(yA + bh * k + 70, textBottom + 8);
  if (wl) {
    const hw = wl.h * k;
    const span = Math.max(wlStack * k + 50, 120);
    const yTop = yA;
    const xs = x0 + 10;
    s += sheathingV(K, xs, xs + t * k, yTop, yTop + span);
    s += beamLong(K, xs + t * k, xs + t * k + bh * k, yTop, yTop + span, beam || {});
    const xw = xs + t * k + bh * k;
    const yc = yTop + span / 2;
    const y0w = yc - (wlStack * k) / 2;
    const isU = /^U/.test(wl.name);
    let tieLabel = null;
    // Ankerstab: hinter dem Träger verdeckt, im Spalt zwischen den Profilen und dahinter sichtbar
    const yt = n > 1 ? y0w + wl.b * k + (gap * k) / 2 : yc;
    const xe = xw + hw;
    const sw = r1(Math.min(Math.max(2, d * k), gap * k * 0.6 || 6));
    if (tied) {
      s += K.line(xs - 14, yt, xw, yt, pal.react, 1.4, { dash: K.lw.hidden, cls: 'sk-tie-hidden' });
      s += K.line(xw, yt, xe + 36, yt, pal.react, sw, { cls: 'sk-tie-rod' });
      // Gewinderippen des Ankerstabs (grobes Gewinde über die ganze Länge), im Spalt zwischen den Profilen sichtbar
      let th = '';
      for (let x = xw + 3; x < xe - 2; x += 3.5) th += `M${r1(x)},${r1(yt - sw / 2)} l1.7,${sw}`;
      if (th) s += `<path class="sk-thread sk-thread-rod" d="${th}" fill="none" stroke="${pal.paper}" stroke-width="0.75"/>`;
    }
    for (let i = 0; i < n; i++) {
      const ya = y0w + i * (wl.b + gap) * k;
      const bpx = wl.b * k;
      if (isU) {
        // obere Hälfte: Flansche nach oben, Steg unten am Spalt; untere Hälfte umgekehrt
        const up = i < n / 2 || n === 1;
        s += steelCross(K, up ? { x: xw, y: ya + bpx, ux: 1, uy: 0, vx: 0, vy: -1 } : { x: xw, y: ya, ux: 1, uy: 0, vx: 0, vy: 1 }, k, wl);
      } else {
        s += steelCross(K, { x: xw, y: ya + bpx / 2, ux: 1, uy: 0, vx: 0, vy: 1 }, k, wl);
      }
    }
    if (tied) {
      // Ankerplatte und Flügelmutter
      s += K.rect(xe, yt - 22, 5, 44, { fill: S.base('steel'), stroke: pal.steelLine, width: w.edge, cls: 'sk-steel-plate', rx: 1.2 });
      // flacher Kragen der Ankerplatte (wie im Schnitt), darauf sitzt die Mutter
      s += K.path(`M${r1(xe + 5)},${r1(yt - 13)} L${r1(xe + 8)},${r1(yt - 10.5)} V${r1(yt + 10.5)} L${r1(xe + 5)},${r1(yt + 13)} Z`, { fill: S.base('steel'), stroke: pal.steelLine, width: w.thin + 0.4, cls: 'sk-steel sk-tie-collar' });
      // Flügelmutter wie im Schnitt, gross; Stabende mit Gewinde bis xe + 36
      s += wingNutSide(K, (t, nn) => [xe + 8 + t, yt + nn], { sc: 2.2, stub: 28, rod: Number(sw) });
      tieLabel = { y: yt + 4, text: tie ? nm(tie.name) : L('Ankerstab', 'tie rod') };
    }
    s += K.hDim(xw, xw + hw, y0w - 14, f(wl.h, 0));
    const xd = xw + hw + (tied ? 52 : 18);
    s += K.vDim(xd, y0w, y0w + wl.b * k, f(wl.b, 0), xw + hw);
    // Name des Ankerstabs rechts vom Mass, damit nichts überlappt
    let xr = xd + 8;
    if (tieLabel) {
      over += K.txt(xd + 10, tieLabel.y, tieLabel.text, { size: 10, color: pal.react, cls: 'sk-react-text', ital: false });
      xr = xd + 14 + textWidth(tieLabel.text, 10);
    }
    const labT = `${wc.maker ? `${m.waler.profile} = ` : ''}${n > 1 ? `${n} × ` : ''}${wl.name}: h = ${f(wl.h, 0)}, b = ${f(wl.b, 0)}, t_w = ${f(wl.tw, 1).replace(/\.0$/, '')}, t_f = ${f(wl.tf, 1).replace(/\.0$/, '')} mm`;
    over += K.txt(x0, yTop + span + 22, labT, { size: 10.5, weight: '600', ital: false });
    const simp = L('Flanschneigung und Rundungen angedeutet, Spalt schematisch', 'flange taper and radii indicated, gap schematic');
    over += note(x0, yTop + span + 39, simp);
    W = Math.max(xr + 12, x0 + textWidth(labT, 10.5) + 10, x0 + textWidth(simp, 10) + 10);
    Hh = Math.max(Hh, yTop + span + 49);
  } else {
    const doka = /^Doka /.test(m.waler.profile);
    over += K.txt(x0, yA + 20, doka ? L(`${m.waler.profile}: kein Querschnitt veröffentlicht`, `${m.waler.profile}: no section published`) : L('Profil nicht gefunden', 'profile not found'), { size: 10.5, color: pal.muted, cls: 'sk-muted', ital: false });
  }
  const aria = L('Querschnitte von Träger und Gurt mit Massen aus den Datenblättern', 'Cross-sections of beam and waler with dimensions from the data sheets');
  return K.open('sk-members sk-hatched', Math.ceil(W), Hh, aria) + K.close(s + over);
}
