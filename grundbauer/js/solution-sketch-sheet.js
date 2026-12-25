// Skizzen im Lösungsweg der Spundwand: System, Grundwasserfälle, Tabellenschema, fiktive Höhe, Einbindetiefe, Moment,
// Anker, Profil, hydraulischer Grundbruch und erforderliche Tiefe. Bausteine, Stile und Einbau stehen in
// solution-sketch.js; hier melden sich die Skizzen beim Laden an (unten). solution-sheet.js importiert dieses Modul.
// Läuft ohne DOM (Node-Tests: tests-sketch.js).
import { L } from './i18n.js';
import { fixed } from '../shared/format.js';
import { KAP8 } from './kap8-table.js';
import { fixedUp } from './verdict.js';
import {
  DEG, EPS, fin, num, r1, clamp, minus, nf, ang, P, S, HL, SKETCH_MIN_FONT, readable, viewWidth, richWidth, txt,
  Labels, ln, ptsText, pg, rectPts, arrow, dimV, dimVLabel, soilFill, restFill, waterTint, terrain, waterMark,
  loadArrows, svgRoot, soilBook, skg, labIn, registerSketches,
} from './solution-sketch.js';
const nfUp = (v, d) => minus(fixedUp(v, d)); // Mindestmass (T_massg, L_Profil, t_hyd) aufgerundet wie Kopf und Karte

// Hinweis unter dem Bild: bricht am Wort um, statt in kleiner Schrift auf einer Zeile zu stehen (oder zu entfallen)
function putNote(lab, x, y, content, opts = {}) {
  const size = readable(opts.size || 10);
  const lines = [];
  for (const word of String(content).split(/ (?!(?:%|kN|MN|cm|m\b))/)) { // Zahl und Einheit bleiben beisammen
    const last = lines.length - 1;
    if (last >= 0 && x + richWidth(`${lines[last]} ${word}`, size, opts.weight) <= lab.W - 6) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  lines.forEach((line, i) => lab.put([{ x, y: y + i * (size + 2.5) }], line, { ...opts, size }));
  return lines.length * (size + 2.5);
}
// Umriss eines Bodenbands als offener Linienzug (Farbe und Stärke wie der Umriss in soilFill)
const soilEdge = (list) => `<polyline class="${S ? 'gb-soil-edge' : 'gb-layer'}" points="${ptsText(list)}" fill="none" stroke="${P.layerLine}" stroke-width="${S ? 0.7 : 0.6}" stroke-opacity="${S ? 0.55 : 0.4}" stroke-linejoin="round"/>`;
// Spundbohle
const pileRect = (x, y1, y2) => pg(rectPts(x - 1.6, y1, x + 1.6, y2), { fill: P.pile, stroke: P.ink, w: 0.6, cls: 'gb-pile' });

// ---------------------------------------------------------------- Spundwand

// Rahmen: Tiefe z (ab OK Gelände nach unten) → y
function sheetFrame(W, { top, zTop, zBot, maxH, xWall }) {
  const s = maxH / Math.max(zBot - zTop, EPS);
  const Y = (z) => top + (z - zTop) * s;
  return { s, Y, xp: W * xWall, yBot: Y(zBot) };
}
// Bodenprofil der Spundwand (sheet.profile) als Flächen: rechts aktiv ab OK Gelände, links ab der Sohle
function sheetSoil(sheet, model, F, W, zBot) {
  const book = soilBook(model);
  const prof = Array.isArray(sheet.profile) ? sheet.profile.filter((l) => l && fin(l.top) && fin(l.bottom) && l.bottom > l.top) : [];
  const H = num(sheet.H);
  const act = prof.filter((l) => l.side !== 'passive');
  const pas = prof.filter((l) => l.side === 'passive');
  const left = pas.length ? pas : act;
  let out = '';
  // Jedes Band endet spätestens am Bildrand zBot (eine tiefere Schicht lief sonst unten aus dem Bild, über Einheitenzeile,
  // Knopf und die folgenden Schritte; Prüfung 07.12.2026, A1); das letzte reicht genau bis zBot, Schichten darunter
  // entfallen. Der Umriss lässt die Seite an der Wandachse offen: Unter dem Wandfuss wirkte die Kante zwischen dem
  // linken und dem rechten Band wie eine Verlängerung der Wand (B11).
  const band = (l, xOut, z1, z2) => {
    const a = Math.min(z1, zBot);
    const b = Math.min(z2, zBot);
    if (!(b - a > EPS)) return '';
    return soilFill(rectPts(Math.min(xOut, F.xp), F.Y(a), Math.max(xOut, F.xp), F.Y(b)), book(l.layerId, l), { op: 0.75, edge: false })
      + soilEdge([[F.xp, F.Y(a)], [xOut, F.Y(a)], [xOut, F.Y(b)], [F.xp, F.Y(b)]]);
  };
  act.forEach((l, i) => { out += band(l, W - 4, Math.max(0, l.top), i === act.length - 1 ? zBot : l.bottom); });
  left.forEach((l, i) => { out += band(l, 4, Math.max(H, l.top), i === left.length - 1 ? zBot : l.bottom); });
  if (!act.length) out += restFill(rectPts(F.xp, F.Y(0), W - 4, F.Y(zBot)));
  if (!left.length) out += restFill(rectPts(4, F.Y(H), F.xp, F.Y(zBot)));
  return out;
}
// Ränder des Bodens sperren (Unterkante, rechter und linker Rand): Eine Beschriftung steht ganz im Boden oder ganz
// darunter, nie quer über der Kante („G′ = 40.00 kN/m²“ halb im Boden, „T_massg“ auf dem rechten Rand; Prüfung
// 07.12.2026, B1/B2). H: Tiefe der Sohle (linker Rand erst ab dort)
function sheetGuard(lab, F, W, H) {
  lab.block(0, F.yBot - 1.5, W, F.yBot + 1.5);
  lab.block(W - 5, F.Y(0), W, F.yBot);
  lab.block(0, F.Y(H), 5, F.yBot);
}
// Waagrechte Linie sperren (Gelände, Sohle, Wasserspiegel, Hilfslinie); comb: Erdkamm unter der Linie mit sperren
const blockH = (lab, x1, x2, y, comb = false) => lab.block(x1, y - 1.5, x2, y + (comb && S ? 5 : 1.5));
// Zwischenwert wie im Rechenweg (solution-base.js midText ab 2 Stellen): eine Stelle mehr, glatte Werte ohne die Null
const midNum = (v, d) => {
  const more = fixed(v, Math.min(d + 1, 5));
  return minus(more.endsWith('0') ? fixed(v, d) : more);
};
// Beiwert aus Kap. 8 mit mindestens d Stellen (2.1 → 2.10, 0.17 → 0.170; Entscheid 07.12.2026: α 2, β 3, δ 3 Stellen);
// mehr nur, wenn ein eingegebener Wert sie hat (höchstens 6)
const coefText = (v, d) => {
  const plain = String(Math.round(v * 1e6) / 1e6);
  const have = plain.includes('.') && !plain.includes('e') ? plain.length - plain.indexOf('.') - 1 : 0;
  return minus(fixed(v, Math.max(d, Math.min(6, have))));
};
// δ in ‰ als ganze Zahl (eingegebene Werte mit mehr Stellen ungekürzt: 123.456)
const perMilleText = (delta) => minus(String(Math.round(delta * 1e6) / 1e3));
function sheetBase(sheet, model, F, W, zBot, { water = false } = {}) {
  const H = num(sheet.H);
  let out = sheetSoil(sheet, model, F, W, zBot);
  if (water && fin(sheet.gws) && sheet.gws < zBot) {
    out += waterTint(rectPts(F.xp, F.Y(Math.max(0, sheet.gws)), W - 4, F.Y(zBot)));
    out += waterTint(rectPts(4, F.Y(H), F.xp, F.Y(zBot)));
  }
  out += terrain(F.xp, F.Y(0), W - 4, F.Y(0));
  out += terrain(4, F.Y(H), F.xp, F.Y(H));
  return out;
}

// Fiktive Höhe: H′ ab der Oberkante der Ersatzschicht p/γ (aus sheet.Hfict), der Rest bis zur Sohle als Mass
function sheetHeightSketch(d) {
  const sh = d.sheet;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const q = Math.max(0, num(sh.q));
  const gamma = num(sh.gamma);
  // p = 10 kN/m² (sheet.qStandard): H′ = H ohne Ersatzschicht, die Auflast steht nur als Pfeile auf dem Gelände
  const standard = Boolean(sh.qStandard);
  const pgH = !standard && q > EPS && gamma > EPS ? q / gamma : 0;
  const Hf = sh.Hfict;
  const zTopF = -pgH; // Oberkante der Ersatzschicht
  const zEndF = zTopF + Hf; // Ende von H′
  const W = viewWidth(250);
  const size = 9.5;
  // der Wandkopf (Überstand u) gehört ins Bild: Er ragte oben hinaus (Prüfung 07.12.2026, A2)
  const u = Math.max(0, num(sh.u));
  const zTop = Math.min(standard || !(pgH > EPS) ? -0.02 * (H + T) : Math.min(-pgH - 0.02 * (H + T), zTopF), -u - 0.02 * (H + T));
  const zBot = Math.max(H + T, zEndF) + 0.04 * (H + T);
  const F = sheetFrame(W, { top: 40, zTop, zBot, maxH: 142, xWall: 0.4 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  body += pileRect(F.xp, F.Y(-u) - 3, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, F.Y(H + T));
  const yG = F.Y(0);
  const xR = W - 4;
  const pgText = midNum(pgH, m); // wie in der Formel des Schritts (1.429, nicht 1.43; B5a)
  // Auflast und Ersatzschicht p/γ
  if (pgH > EPS) {
    const yF = F.Y(-pgH);
    body += skg('pg', pg(rectPts(F.xp + 2, yF, xR, yG), { fill: P.load, op: 0.12, stroke: P.load, w: 1, dash: '4 2' }) + ln(F.xp - 4, yF, F.xp + 2, yF, P.load, { w: 0.8 }));
    body += skg('p', loadArrows(F.xp + 10, xR - 8, yF, { n: 6, len: 11 }));
    // zuerst die Beschriftung, dann den Kasten der Pfeile sperren (sonst fiel „p = …“ immer weg)
    labIn(lab, 'p', () => lab.put([{ x: xR - 4, y: yF - 15, anchor: 'end' }, { x: F.xp + 10, y: yF - 15 }, { x: F.xp - 6, y: yF - 8, anchor: 'end' }], `p = ${ang(q)} kN/m²`, { size, color: P.load, weight: 600 }));
    lab.block(F.xp + 10, yF - 12, xR - 8, yF + 1); // nur die Pfeile: In der Ersatzschicht darunter darf „H′ = …“ stehen
    // mit Abstand zum Wandkopf (die Schrift berührte ihn; B5)
    // die Masslinie von H (links der Wand) und ihre Hilfslinie am Gelände zuerst sperren: Bei kleinem p/γ lag die Zahl darauf
    lab.block(F.xp - 28, yG, F.xp - 24, F.Y(H));
    blockH(lab, F.xp - 30, F.xp - 3, yG);
    labIn(lab, 'pg', () => lab.put([{ x: F.xp - 12, y: (yF + yG) / 2 + 3, anchor: 'end' }, { x: F.xp - 12, y: yF + 3, anchor: 'end' }, { x: F.xp - 12, y: yF - 6, anchor: 'end' }, { x: F.xp - 12, y: yG - 7, anchor: 'end' }, { x: F.xp - 12, y: yG - 12, anchor: 'end' }], `p/γ = ${pgText} m`, { size: size - 0.5, color: P.load, weight: 600 }));
  } else if (standard && q > EPS) {
    body += skg('p', loadArrows(F.xp + 10, xR - 8, yG, { n: 6, len: 11 }));
    labIn(lab, 'p', () => lab.put([{ x: xR - 4, y: yG - 15, anchor: 'end' }, { x: F.xp + 10, y: yG - 15 }], `p = ${ang(q)} kN/m²`, { size, color: P.load, weight: 600 }));
    lab.block(F.xp + 10, yG - 12, xR - 8, yG);
  } else {
    body += skg('p pg', ln(F.xp + 10, yG, xR - 8, yG, P.load, { w: 1.6 }));
    labIn(lab, 'p pg', () => lab.put([{ x: xR - 4, y: yG - 5, anchor: 'end' }, { x: F.xp + 10, y: yG - 5 }], 'p = 0', { size, color: P.load, weight: 600 }));
  }
  // Ende von H′
  const yE = F.Y(zEndF);
  body += ln(F.xp + 2, yE, xR, yE, HL(), { w: 0.9, dash: '4 2' });
  // Geländelinie, Ende von H′ und Hilfslinie der Sohle sperren: „0.50 m“ stand in der schmalen Lücke auf beiden Linien,
  // „H′ = …“ quer über der Sohlenlinie (B5)
  const xd = xR - 16;
  const gap = H - zEndF;
  // H′ auf 0 begrenzt (H − 0.5 + p/γ < 0): Der Rest bis zur Sohle ist dann nicht der Abzug und wird nicht bemasst (B5b)
  const clamped = !standard && H - 0.5 + pgH < -1e-6;
  const cut = Math.abs(gap) > 0.005 && !clamped;
  blockH(lab, F.xp, xR, yG);
  blockH(lab, F.xp + 2, xR, yE);
  if (cut) blockH(lab, F.xp + 2, xd + 3, F.Y(H));
  // H links (grau), H′ rechts (hervorgehoben)
  const xH = F.xp - 26;
  body += dimV(xH, yG, F.Y(H), { ext: [[F.xp - 3, yG]] });
  lab.block(xH - 2, yG, xH + 2, F.Y(H));
  dimVLabel(lab, xH, yG, F.Y(H), `H = ${nf(H, m)}`, { size: size - 0.5, side: 'left' });
  const yTopF = F.Y(zTopF);
  // ohne eigenes Mass für den Rest (H′ auf 0 begrenzt oder Rest 0) steht die Zeile «Hf cut» der Rechnung nur für H′
  const hfIds = !standard && !cut ? 'Hf cut' : 'Hf';
  body += skg(hfIds, dimV(xd, yTopF, yE, { color: HL() }));
  lab.block(xd - 2, yTopF, xd + 2, yE);
  const hfText = `H′ = ${nf(Hf, dd)}`;
  labIn(lab, hfIds, () => dimVLabel(lab, xd, yTopF, yE, hfText, { color: HL(), size, side: 'left' })
    || lab.put([{ x: xd - 5, y: yE + size + 4, anchor: 'end' }, { x: F.xp + 8, y: yE + size + 4 }, { x: xR - 4, y: F.yBot + size + 3, anchor: 'end' }], hfText, { size, color: HL() }));
  if (cut) {
    const x2 = xd;
    const yH = F.Y(H);
    body += skg('cut', dimV(x2, yE, yH, { color: P.muted })) + ln(F.xp + 2, yH, x2 + 3, yH, P.muted, { w: 0.6, dash: '2 2' });
    // der Rest bis zur Sohle: bei p = 0 genau der Abzug 0.50 m, sonst 0.50 − p/γ
    const gapText = !standard && !(pgH > EPS) ? `${L('Abzug', 'minus')} ${nf(Math.abs(gap), m)} m` : `${nf(Math.abs(gap), m)} m`;
    const yMid = (yE + yH) / 2;
    const lo = Math.max(yE, yH);
    const hi = Math.min(yE, yH);
    // in der Lücke, wenn sie die Schrift fasst; sonst daneben (unter der unteren bzw. über der oberen Linie) mit einer
    // kurzen Führungslinie von der Masslinie zur Schrift
    labIn(lab, 'cut', () => {
      const at = lab.put([{ x: x2 - 5, y: yMid + 3, anchor: 'end' }, { x: x2 - 9, y: lo + size + 4, anchor: 'end', lead: true }, { x: x2 - 9, y: hi - 7, anchor: 'end', lead: true },
        { x: F.xp + 8, y: lo + size + 4, lead: true }], gapText, { size: size - 1, color: P.muted });
      if (at && at.lead) lab.svg += ln(x2 - 1.5, yMid, at.anchor === 'end' ? at.x + 2 : at.x + at.w + 2, at.y - (size - 1) * 0.32, P.muted, { w: 0.6 });
    });
  }
  const aria = `${L('Skizze zur fiktiven Höhe', 'Sketch of the fictitious height')}: H = ${nf(H, m)} m${pgH > EPS ? `, p = ${ang(q)} kN/m², p/γ = ${pgText} m` : standard && q > EPS ? `, p = ${ang(q)} kN/m²` : ''}, H′ = ${nf(Hf, dd)} m${cut ? `, ${L('Abstand zur Sohle', 'distance to the excavation base')} ${nf(Math.abs(gap), m)} m` : ''}.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Ankerkraft A auf der Ankerlage (sheet.anchorDepth)
function anchorSketch(d) {
  const sh = d.sheet;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const za = fin(sh.anchorDepth) ? sh.anchorDepth : 0.2 * H;
  const W = viewWidth(250);
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zBot = H + T + 0.04 * (H + T);
  const F = sheetFrame(W, { top: 16, zTop: -u - 0.06 * (H + T), zBot, maxH: 150, xWall: 0.38 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  body += pileRect(F.xp, F.Y(-u) - 3, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, F.Y(H + T));
  const ya = F.Y(za);
  // Zugglied mit Verpressstrecke, schräg nach unten in den Boden
  const lenA = (W - F.xp) * 0.72;
  const t = 12 * DEG;
  const end = [F.xp + lenA * Math.cos(t), ya + lenA * Math.sin(t)];
  const mid = [F.xp + lenA * 0.62 * Math.cos(t), ya + lenA * 0.62 * Math.sin(t)];
  body += ln(F.xp, ya, end[0], end[1], P.ink, { w: 1 });
  body += ln(mid[0], mid[1], end[0], end[1], P.ink, { w: 3.6, cap: 'round' });
  body += `<rect x="${r1(F.xp - 4)}" y="${r1(ya - 3)}" width="4" height="6" fill="${P.ink}"/>`;
  // Zugglied stückweise sperren (der umschreibende Kasten wäre zu gross)
  for (let i = 0; i < 6; i++) {
    const a = [F.xp + (end[0] - F.xp) * (i / 6), ya + (end[1] - ya) * (i / 6)];
    const b = [F.xp + (end[0] - F.xp) * ((i + 1) / 6), ya + (end[1] - ya) * ((i + 1) / 6)];
    lab.block(a[0], Math.min(a[1], b[1]) - 3, b[0], Math.max(a[1], b[1]) + 3);
  }
  // Kraft A an der Wand (zieht zum Anker)
  const la = 52;
  body += skg('A', arrow(F.xp + 3, ya - 7, F.xp + 3 + la * Math.cos(t), ya - 7 + la * Math.sin(t), P.result, { w: 2.2, head: 8 }));
  lab.block(F.xp + 3, ya - 11, F.xp + 3 + la * Math.cos(t), ya - 3 + la * Math.sin(t));
  lab.block(F.xp, F.Y(0) - 2, W - 4, F.Y(0) + 2); // Geländelinie: keine Schrift darauf
  labIn(lab, 'A', () => lab.put([{ x: F.xp + 8, y: ya + 26 }, { x: F.xp + 8, y: ya + 38 }, { x: F.xp + 60, y: ya - 4 }, { x: F.xp + 8, y: F.Y(0) - 6 }], `A = ${nf(sh.A, dd)} kN/m`, { size, color: P.result, weight: 700 }));
  // H an der Wand, die Ankerlage z_A weiter aussen (ihre Zahl steht links daneben)
  const x1 = F.xp - 40;
  const x2 = F.xp - 18;
  body += skg('a', dimV(x1, F.Y(0), ya, { color: HL(), ext: [[F.xp - 3, F.Y(0)], [F.xp - 3, ya]] }));
  lab.block(x1 - 2, F.Y(0), x1 + 2, ya);
  labIn(lab, 'a', () => dimVLabel(lab, x1, F.Y(0), ya, `z_A = ${nf(za, m)}`, { color: HL(), size: size - 0.5, side: 'left' }));
  body += dimV(x2, F.Y(0), F.Y(H));
  lab.block(x2 - 2, F.Y(0), x2 + 2, F.Y(H));
  dimVLabel(lab, x2, F.Y(0), F.Y(H), `H = ${nf(H, m)}`, { size: size - 0.5, side: 'left' });
  const aria = `${L('Skizze zur Ankerkraft', 'Sketch of the anchor force')}: ${L('Anker in der Tiefe', 'anchor at the depth')} z_A = ${nf(za, m)} m ${L('unter OK Gelände', 'below ground level')} (H = ${nf(H, m)} m), A = ${nf(sh.A, dd)} kN/m.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Hydraulischer Grundbruch: Wasserspiegel, Stromlinie unter dem Wandfuss, Bodenprisma G′
function heaveSketch(d) {
  const sh = d.sheet;
  const hyd = sh.hydraulic;
  if (!(hyd && hyd.needed && hyd.valid)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = num(hyd.H, sh.H);
  const T = Math.max(0, num(hyd.T, sh.T));
  const gws = num(hyd.gws, sh.gws);
  const hw = num(hyd.hw, H - gws);
  const W = viewWidth(260);
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zTop = Math.min(0, gws, -u) - 0.08 * (H + T); // mit Wandkopf (A2)
  const zBot = H + T + Math.max(0.12 * (H + T), 0.3);
  const F = sheetFrame(W, { top: 14, zTop, zBot, maxH: 156, xWall: 0.5 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot, { water: true });
  sheetGuard(lab, F, W, H);
  const yH = F.Y(H);
  const yW = F.Y(gws);
  const yToe = F.Y(H + T);
  body += pileRect(F.xp, F.Y(-u) - 3, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, yToe);
  // Gelände, Wasserspiegel und Sohle sperren: Bei kleinen Massen stand die Schrift auf den Linien (B8)
  blockH(lab, F.xp, W - 4, F.Y(0));
  blockH(lab, F.xp + 2, W - 4, yW);
  blockH(lab, 4, F.xp - 2, yH, true);
  // Bodenprisma vor dem Wandfuss (Breite T/2)
  const wP = Math.min(F.xp - 30, Math.max(8, (T / 2) * F.s));
  const hLayers = Array.isArray(d.layers) && d.layers.length > 1 ? d.layers : null;
  if (T > EPS && hLayers) {
    hLayers.forEach((l, i) => { body += skg(`g${i + 1}`, pg(rectPts(F.xp - wP, F.Y(l.top), F.xp - 1.6, F.Y(l.bottom)), { fill: P.result, op: 0.16, stroke: P.result, w: 1.2, dash: '4 2' })); });
  } else if (T > EPS) {
    body += skg('G', pg(rectPts(F.xp - wP, yH, F.xp - 1.6, yToe), { fill: P.result, op: 0.16, stroke: P.result, w: 1.2, dash: '4 2' }));
  }
  // Wasserspiegel hinter der Wand und in der Baugrube
  const xr = F.xp + Math.min(26, (W - F.xp) * 0.3);
  const xd = W - 14;
  body += ln(F.xp + 2, yW, W - 4, yW, P.water, { w: 1.2 });
  body += waterMark((xr + xd) / 2, yW);
  lab.block((xr + xd) / 2 - 5, yW - 8, (xr + xd) / 2 + 5, yW + 6);
  body += ln(4, yH, F.xp - 2, yH, P.water, { w: 1.2 });
  body += waterMark(Math.max(12, (F.xp - wP) / 2), yH);
  // Stromlinie: hinter der Wand hinab, unter dem Fuss durch, vor der Wand hinauf
  const xl = F.xp - wP * 0.55;
  const yUnder = yToe + Math.min(10, (F.yBot - yToe) * 0.7);
  body += `<path d="M${r1(xr)},${r1(yW + 8)} C${r1(xr)},${r1(yUnder)} ${r1(F.xp + 8)},${r1(yUnder)} ${r1(F.xp)},${r1(yUnder)} S${r1(xl)},${r1(yUnder)} ${r1(xl)},${r1(Math.min(yH + 14, yUnder - 2))}" fill="none" stroke="${P.water}" stroke-width="1.3" stroke-dasharray="5 3"/>`;
  // Stromlinie sperren: „G′ = …“ stand auf ihr (Fable-Prüfung O4); die beiden Bögen als Punktfolge
  const cubic = (p0, c1, c2, p3) => Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * p3[k]);
  });
  lab.blockLine([...cubic([xr, yW + 8], [xr, yUnder], [F.xp + 8, yUnder], [F.xp, yUnder]),
    ...cubic([F.xp, yUnder], [F.xp - 8, yUnder], [xl, yUnder], [xl, Math.min(yH + 14, yUnder - 2)])]);
  // Kräfte am Prisma: G′ nach unten (Gewicht unter Auftrieb), γ_w · h_w nach oben (Strömung)
  if (T > EPS && yToe - yH > 20) {
    const xg = F.xp - wP * 0.3;
    const xu = F.xp - wP * 0.72;
    const yc = (yH + yToe) / 2;
    const half = Math.min(13, (yToe - yH) / 2 - 3);
    body += skg('G', arrow(xg, yc - half, xg, yc + half, P.result, { w: 2, head: 6 })) + skg('W', arrow(xu, yc + half, xu, yc - half, P.water, { w: 2, head: 6 }));
  }
  // das ganze Prisma sperren, nicht nur die Pfeile: „γ_w · h_w = …“ lief hinein (B8)
  if (T > EPS) lab.block(F.xp - wP - 1, yH, F.xp, yToe + 1);
  // h_w und T
  body += skg('hw', dimV(xd, yW, yH, { color: P.water, ext: [[xd - 12, yH]] }));
  body += ln(F.xp + 2, yH, xd + 2, yH, P.water, { w: 0.75, dash: '2 2' });
  blockH(lab, F.xp + 2, xd + 2, yH);
  lab.block(xd - 2, Math.min(yW, yH), xd + 2, Math.max(yW, yH));
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  const hwText = `h_w = ${nf(hw, m)}`;
  labIn(lab, 'hw', () => dimVLabel(lab, xd, yW, yH, hwText, { color: P.water, size, side: 'left' })
    || lab.put([{ x: xd - 4, y: Math.max(yW, yH) + size + 4, anchor: 'end' }, { x: F.xp + 8, y: Math.max(yW, yH) + size + 4 }, { x: W - 6, y: yB, anchor: 'end' }], hwText, { size, color: P.water }));
  if (T > EPS) {
    body += dimV(10, yH, yToe);
    lab.block(8, yH, 12, yToe);
    dimVLabel(lab, 10, yH, yToe, `T = ${nf(T, m)}`, { size: size - 0.5, side: 'right' });
    if (hLayers) hLayers.forEach((l, i) => labIn(lab, `g${i + 1}`, () => lab.put([{ x: F.xp - wP - 4, y: (F.Y(l.top) + F.Y(l.bottom)) / 2 + 3, anchor: 'end' }], `γ′ = ${ang(l.gammaEff)}`, { size: 8.5, color: P.ink })));
  }
  // G′ und γ_w · h_w: links neben dem Prisma (im Boden), sonst unter dem Wandfuss, sonst ganz unter dem Boden – nie
  // quer über der Bodenunterkante (B2). Beide stehen immer da, auch ohne Einbindung (T = 0: G′ = 0; die Zeilen der
  // Rechnung hätten sonst kein Gegenstück, B13); G′ ist das Ergebnis und wird zuletzt unter dem Boden erzwungen
  {
    const xL = F.xp - wP - 4;
    const yMid = yH + (yToe - yH) * 0.62;
    const roomy = yToe - yH >= 2 * size + 12 && !hLayers;
    const gText = `G′ = ${nf(num(hyd.Gp), dd)} kN/m²`;
    const wText = `γ_w · h_w = ${nf(num(hyd.gammaW, 10) * hw, dd)} kN/m²`;
    const gCands = [roomy ? { x: xL, y: yMid - 2, anchor: 'end' } : null, { x: F.xp - 4, y: Math.max(yToe, yUnder) + size + 4, anchor: 'end' }, { x: F.xp - 4, y: yB, anchor: 'end' }, { x: F.xp + 6, y: yB }];
    const gAt = labIn(lab, 'G', () => lab.put(gCands, gText, { size, color: P.result, weight: 700 }) || lab.put([{ x: F.xp - 4, y: yB, anchor: 'end' }], gText, { size, color: P.result, weight: 700, force: true }));
    const under = gAt ? gAt.y + size + 2.5 : yB;
    labIn(lab, 'W', () => lab.put([{ x: gAt ? gAt.x : F.xp - 4, y: under, anchor: gAt ? gAt.anchor : 'end' }, { x: F.xp - 4, y: yB, anchor: 'end' }, { x: F.xp - 4, y: yB + size + 2.5, anchor: 'end' }, { x: F.xp + 6, y: yB },
      { x: F.xp + 6, y: yB + size + 2.5 }, { x: W - 6, y: yB + 2 * size + 5, anchor: 'end' }], wText, { size: size - 0.5, color: P.water, weight: 600 }));
  }
  const aria = `${L('Skizze zum hydraulischen Grundbruch', 'Sketch of hydraulic heave')}: ${L('Das Grundwasser fliesst unter dem Wandfuss durch und drückt den Boden vor der Wand nach oben; das Gewicht unter Auftrieb G′ hält dagegen', 'the groundwater flows below the toe and pushes the soil in front of the wall upward; the buoyant weight G′ resists')}. h_w = ${nf(hw, m)} m, T = ${nf(T, m)} m, G′ = ${nf(hyd.Gp, dd)} kN/m².`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Einbindetiefe: which 'length' (L = γ_G·α·H′, T_erf, eingegebenes T) oder 'governing' (T_erf, t_hyd, T_massg, Profillänge)
function embedmentSketch(d) {
  const sh = d.sheet;
  const which = d.which === 'governing' ? 'governing' : 'length';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const u = Math.max(0, num(sh.u));
  const Treq = fin(sh.Treq) ? Math.max(0, sh.Treq) : null;
  const hyd = sh.hydraulic;
  const TreqText = Treq === null ? '' : (sh.method === 'beam' ? nfUp : nf)(Treq, dd); // beim Durchlaufträger aufgerundet wie im Lösungsweg
  const treq = which === 'governing' && hyd && hyd.needed && hyd.valid && fin(hyd.treq) ? Math.max(0, hyd.treq) : null;
  const Tgov = which === 'governing' && fin(sh.Tgov) ? Math.max(0, sh.Tgov) : null;
  if (which === 'governing' && Tgov === null) return '';
  if (which === 'length' && (Treq === null || !fin(sh.L))) return '';
  const Lh = which === 'length' ? sh.L : null;
  const deep = Math.max(H + T, H + num(Treq), H + num(treq), H + num(Tgov), num(Lh));
  const W = viewWidth(266);
  const size = 9;
  // unter der tiefsten Marke bleibt eine Schriftzeile Boden (rund 19 von 160 Einheiten): Die Beschriftung der unteren
  // Marke steht dann im Boden und nicht quer über seiner Unterkante (B2, B9)
  const zBot = deep + Math.max(0.1 * deep, 0.3, 0.135 * (u + 1.07 * deep));
  const F = sheetFrame(W, { top: 18, zTop: -u - 0.07 * deep, zBot, maxH: 160, xWall: 0.4 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  const yG = F.Y(0);
  const yH = F.Y(H);
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  blockH(lab, F.xp, W - 4, yG, true); // Geländelinie: „u = 0.2500“ und „T_erf = 0.00“ standen auf ihr (B8, B9)
  // Wand: eingegeben (voll), fehlender Teil gestrichelt
  const zNeed = which === 'governing' ? H + Tgov : H + num(Treq);
  body += pileRect(F.xp, F.Y(-u) - 2, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, F.Y(H + T));
  const lacking = zNeed > H + T + 0.005;
  if (lacking) {
    body += ln(F.xp, F.Y(H + T), F.xp, F.Y(zNeed), P.active, { w: 2.4, dash: '4 3' });
    lab.block(F.xp - 2, F.Y(H + T), F.xp + 2, F.Y(zNeed));
  }
  // links: H und das eingegebene T
  const xl1 = F.xp - 16;
  // L_Profil weiter links, wenn H oder T aufrecht neben ihrer Masslinie stehen: „T = 1.00“ lag sonst auf seiner Linie
  const upright = [[H, `H = ${nf(H, m)}`], [T, `T = ${nf(T, m)}`]].map(([len, t]) => [F.Y(len) - yG, richWidth(t, readable(size))]).filter(([px, w]) => px > 0.5 && w + 6 > px).map(([, w]) => w);
  const xl2 = Math.max(18, Math.min(F.xp - 56, xl1 - 8.5 - Math.max(0, ...upright)));
  // Sohllinie vor der Wand sperren: „L_Profil“ stand quer über ihr (Fable-Prüfung O4)
  lab.block(0, yH - 1, F.xp - 2, yH + 1);
  body += dimV(xl1, yG, yH, { ext: [[F.xp - 3, yG]] });
  lab.block(xl1 - 2, yG, xl1 + 2, yH);
  dimVLabel(lab, xl1, yG, yH, `H = ${nf(H, m)}`, { size, side: 'left' });
  if (T > EPS) {
    body += skg('Tin', dimV(xl1, yH, F.Y(H + T), { ext: [[F.xp - 3, F.Y(H + T)]] }));
    lab.block(xl1 - 2, yH, xl1 + 2, F.Y(H + T));
    labIn(lab, 'Tin', () => dimVLabel(lab, xl1, yH, F.Y(H + T), `T = ${nf(T, m)}`, { size, side: 'left' }));
  } else {
    // ohne Einbindung: „T = 0.00“ an der Sohle (die Zeile „T ≥ T_erf“ der Rechnung hätte sonst kein Gegenstück, B13)
    labIn(lab, 'Tin', () => lab.put([{ x: F.xp - 6, y: yH + size + 7, anchor: 'end' }, { x: xl1 - 6, y: yH + size + 7, anchor: 'end' }], `T = ${nf(T, m)}`, { size }));
  }
  // rechts: was der Schritt bestimmt. Die Masslinie T_massg steht weiter innen: Ihre Zahl (gedreht rechts daneben) lag
  // sonst auf dem rechten Bodenrand und berührte den Bildrand (B1)
  const xr = (i) => W - (which === 'governing' ? 28 : 14) - i * 26;
  body += ln(F.xp + 2, yH, xr(0) + 3, yH, P.muted, { w: 0.6, dash: '2 2' });
  blockH(lab, F.xp + 2, xr(0) + 3, yH); // Hilfslinie der Sohle: „L_erf“ kreuzte sie (B9)
  if (which === 'length') {
    // T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10): Mit H′ < H steht die fiktive Wand der Höhe H′ auf der Sohle,
    // L_erf beginnt bei H − H′ und endet wie T_erf am Fuss
    const zL = fin(sh.Hfict) && sh.Hfict < H - EPS ? H - sh.Hfict : 0;
    const cols = [
      { id: 'L', z1: zL, z2: zL + Lh, text: `L_{${L('erf', 'req')}} = ${nf(Lh, dd)}`, color: HL() },
      { id: 'T', z1: H, z2: H + Treq, text: `T_{${L('erf', 'req')}} = ${nf(Treq, dd)}`, color: P.active },
    ];
    cols.forEach((c, i) => {
      const x = xr(i);
      const y1 = F.Y(c.z1);
      const y2 = F.Y(c.z2);
      body += skg(c.id, dimV(x, y1, y2, { color: c.color, ext: [[F.xp + 3, y2]] }));
      lab.block(x - 2, Math.min(y1, y2), x + 2, Math.max(y1, y2));
    });
    // H′ blass: darauf bezieht sich L_erf = γ_G · α · H′
    if (fin(sh.Hfict) && sh.Hfict > EPS) {
      const x = xr(2);
      const yF = F.Y(zL);
      body += dimV(x, yF, F.Y(zL + sh.Hfict), { color: P.muted });
      lab.block(x - 2, yF, x + 2, F.Y(zL + sh.Hfict));
      dimVLabel(lab, x, yF, F.Y(zL + sh.Hfict), `H′ = ${nf(sh.Hfict, dd)}`, { color: P.muted, size: size - 0.5, side: 'left' });
    }
    cols.forEach((c, i) => {
      const x = xr(i);
      labIn(lab, c.id, () => {
        const placed = dimVLabel(lab, x, F.Y(c.z1), F.Y(c.z2), c.text, { color: c.color, size, side: 'left' });
        if (!placed) lab.put([{ x: x - 3, y: F.Y(c.z2) + size + 3, anchor: 'end' }, { x: W - 6, y: yB, anchor: 'end' }, { x: W - 6, y: yB + size + 3, anchor: 'end' }], c.text, { size, color: c.color });
      });
    });
  } else {
    // eine Masslinie T_massg; die beiden erforderlichen Tiefen als Marken darauf (T_erf aus Kap. 8, t_hyd aus dem
    // hydraulischen Grundbruch), die Zahl links daneben
    const x = xr(0);
    const yGov = F.Y(H + Tgov);
    body += skg('Tg', dimV(x, yH, yGov, { color: HL(), ext: [[F.xp + 3, yGov]] }));
    lab.block(x - 2, Math.min(yH, yGov), x + 2, Math.max(yH, yGov));
    const marks = [];
    if (Treq !== null) marks.push({ z: H + Treq, text: `T_{${L('erf', 'req')}} = ${TreqText}`, color: P.active });
    if (treq !== null) marks.push({ z: H + treq, text: `t_{hyd} = ${nfUp(treq, dd)}`, color: P.water });
    marks.forEach((k) => {
      const y = F.Y(k.z);
      body += ln(F.xp + 3, y, x - 6, y, k.color, { w: 0.8, dash: '3 2' }) + ln(x - 6, y, x + 6, y, k.color, { w: 1.6 });
      lab.block(x - 6, y - 1.5, x + 6, y + 1.5);
      lab.block(F.xp + 3, y - 1, x - 6, y + 1);
    });
    // Marken: jede bekommt ihre Beschriftung (B9). Liegen zwei nah beieinander, steht die obere über ihrer Linie und
    // die untere unter ihrer – die Zahl der unteren stand sonst über der Linie der oberen, und diese blieb unbeschriftet.
    // Mit Abstand zur gestrichelten Linie: der Index „erf“ stand auf ihr (Fable-Prüfung O4)
    marks.sort((a, b) => a.z - b.z);
    const near = marks.length === 2 && F.Y(marks[1].z) - F.Y(marks[0].z) < 2 * size + 10;
    const markLabel = (k, i) => {
      const y = F.Y(k.z);
      const above = [{ x: x - 8, y: y - 6, anchor: 'end' }, { x: F.xp + 8, y: y - 6 }];
      const below = [{ x: x - 8, y: y + size + 3, anchor: 'end' }, { x: F.xp + 8, y: y + size + 3 }];
      const first = near ? (i === 0 ? above : below) : [above[0], below[0], above[1], below[1]];
      const rest = near ? (i === 0 ? [{ x: x - 8, y: y - 16, anchor: 'end' }] : [{ x: x - 8, y: yB, anchor: 'end' }, { x: F.xp + 8, y: yB }]) : [{ x: x - 8, y: y - 16, anchor: 'end' }, { x: x - 8, y: yB, anchor: 'end' }];
      return lab.put([...first, ...rest], k.text, { size, color: k.color }) || lab.put([first[0]], k.text, { size, color: k.color, force: true });
    };
    // zuerst die Marken (ihr Platz hängt an ihrer Linie; die tiefere zuerst), dann T_massg
    for (let i = marks.length - 1; i >= 0; i--) markLabel(marks[i], i);
    const tgText = `T_{${L('massg', 'gov')}} = ${nfUp(Tgov, dd)}`;
    // gedreht rechts der Masslinie; passt das nicht, aufrecht links daneben, sonst ganz unter dem Boden – nicht mehr quer
    // über der Bodenunterkante (B1)
    labIn(lab, 'Tg', () => dimVLabel(lab, x, yH, yGov, tgText, { color: HL(), size, side: 'right' })
      || lab.put([{ x: x - 8, y: (yH + yGov) / 2 + 3, anchor: 'end' }, { x: x - 8, y: yH + size + 4, anchor: 'end' }, { x: W - 6, y: yB, anchor: 'end' }, { x: W - 6, y: yB + size + 3, anchor: 'end' }], tgText, { size, color: HL(), weight: 700 })
      || lab.put([{ x: W - 6, y: yB, anchor: 'end' }], tgText, { size, color: HL(), weight: 700, force: true }));  }
  // Profillänge u + H + T_massg
  if (which === 'governing' && fin(sh.length)) {
    const x = xl2;
    body += skg('Lp', dimV(x, F.Y(-u), F.Y(H + Tgov), { color: HL(), ext: [[F.xp - 3, F.Y(-u)], [F.xp - 3, F.Y(H + Tgov)]] }));
    lab.block(x - 2, F.Y(-u), x + 2, F.Y(H + Tgov));
    const lpText = `L_{${L('Profil', 'section')}} = ${nfUp(sh.length, dd)}`;
    labIn(lab, 'Lp', () => dimVLabel(lab, x, F.Y(-u), F.Y(H + Tgov), lpText, { color: HL(), size, side: 'left' }) || lab.put([{ x: 3, y: F.Y(-u) - 5 }], lpText, { color: HL(), size }));
  }
  if (u > EPS) lab.put([{ x: F.xp + 5, y: F.Y(-u) + 3 }, { x: F.xp + 5, y: yG - 5 }, { x: F.xp - 5, y: F.Y(-u) + 1, anchor: 'end' }, { x: F.xp + 5, y: F.Y(-u) - 5 }], `u = ${nf(u, m)}`, { size: size - 0.5, color: P.muted });
  // Legende zur gestrichelten Wandverlängerung
  if (lacking) {
    const yL = Math.max(F.yBot + 6, lab.bottom) + 11;
    body += ln(8, yL - 3, 26, yL - 3, P.active, { w: 2.4, dash: '4 3' });
    lab.put([{ x: 31, y: yL }], L('fehlende Einbindung', 'missing embedment'), { size: 8.5, color: P.active });
  }

  const aria = which === 'length'
    ? `${L('Skizze zur Länge und Einbindetiefe', 'Sketch of the length and embedment depth')}: L_${L('erf', 'req')} = ${nf(Lh, dd)} m ${fin(sh.Hfict) && sh.Hfict < H - EPS ? L(`ab der fiktiven Oberkante ${nf(H - sh.Hfict, dd)} m unter OK Gelände`, `from the fictitious top ${nf(H - sh.Hfict, dd)} m below ground level`) : L('ab OK Gelände', 'from ground level')}, H = ${nf(H, m)} m, T_${L('erf', 'req')} = ${nf(Treq, dd)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m.`
    : `${L('Skizze zur massgebenden Einbindetiefe', 'Sketch of the governing embedment depth')}: T_${L('massg', 'gov')} = ${nfUp(Tgov, dd)} m${Treq !== null ? `, T_${L('erf', 'req')} = ${TreqText} m` : ''}${treq !== null ? `, t_hyd = ${nfUp(treq, dd)} m` : ''}, H = ${nf(H, m)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m${fin(sh.length) ? `, ${L('Profillänge', 'section length')} ${nfUp(sh.length, dd)} m` : ''}.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- Spundwand: System, Grundwasserfälle, Tabellenschema, Moment, Profil

// Systemskizze: Wand, H, T, Sohle, Auflast, GWS, Anker, Boden
function sheetSystemSketch(d) {
  const sh = d.sheet;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const u = Math.max(0, num(sh.u));
  const D = H + T;
  const W = viewWidth(266);
  const size = 9.5;
  const zBot = D + Math.max(0.08 * D, 0.2);
  const F = sheetFrame(W, { top: 26, zTop: -u - 0.04 * D, zBot, maxH: 150, xWall: 0.4 });
  const lab = new Labels(W);
  const wet = fin(sh.gws) && sh.gws < zBot;
  let body = sheetBase(sh, d.model, F, W, zBot, { water: wet });
  sheetGuard(lab, F, W, H);
  if (wet && !S) body += pg(rectPts(F.xp, F.Y(Math.max(0, sh.gws)), W - 4, F.Y(zBot)), { fill: P.water, op: 0.12 });
  const yG = F.Y(0);
  const yH = F.Y(H);
  const yToe = F.Y(D);
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  body += pileRect(F.xp, F.Y(-u) - 2, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, yToe);
  lab.block(F.xp, yG - 1, W - 4, yG + 1);
  blockH(lab, 4, F.xp, yH, true);
  const xR = W - 4;
  // Kap. 8 verlangt senkrechte Wand und waagrechtes Gelände: eingegebene Neigungen rot gestrichelt darüber. Die Linien
  // stehen fest, bevor die Beschriftungen ihren Platz suchen: Die Linie β kreuzte sonst „q = 10 kN/m²“ (B6)
  const tilt = (Array.isArray(sh.errors) ? sh.errors : []).find((e) => e && e.code === 'spAnglesNotZero');
  const mdl = d.model || {};
  const tilts = [];
  let tiltSvg = '';
  if (tilt) {
    const tan = (deg) => Math.tan(Math.max(-60, Math.min(60, num(deg))) * Math.PI / 180);
    const yIn = (v) => Math.max(4, Math.min(F.yBot - 2, v));
    // Linie stückweise belegen (nicht ihr ganzes Rechteck: sonst fände die Beschriftung keinen Platz)
    const lineBlock = (xa, ya, xb, yb) => {
      for (let i = 0; i < 8; i += 1) {
        const [p0, p1] = [i / 8, (i + 1) / 8].map((t) => [xa + (xb - xa) * t, ya + (yb - ya) * t]);
        lab.block(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]) - 1.5, Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]) + 1.5);
      }
    };
    if (Math.abs(num(mdl.beta)) > EPS) {
      // Erdseite: β > 0 steigt von der Wand weg nach rechts
      const x1 = xR - 2;
      const y1 = yIn(yG - tan(mdl.beta) * (x1 - F.xp));
      tiltSvg += ln(F.xp + 2, yG, x1, y1, P.active, { w: 1.5, dash: '5 3' });
      lineBlock(F.xp + 2, yG, x1, y1);
      const xm = (F.xp + x1) / 2;
      const ym = (yG + y1) / 2;
      tilts.push({ text: `β = ${ang(mdl.beta)}°`, at: [{ x: x1 - 2, y: y1 + size + 4, anchor: 'end' }, { x: x1 - 2, y: y1 - 5, anchor: 'end' }, { x: xm, y: ym + size + 5, anchor: 'middle' }, { x: xm, y: ym - 6, anchor: 'middle' }, { x: F.xp + 4, y: yG - 14 }, { x: F.xp + 4, y: yG - 26 }, { x: F.xp - 6, y: yG - 8, anchor: 'end' }] });
    }
    if (Math.abs(num(mdl.betaP)) > EPS) {
      // Luftseite: β_p > 0 steigt von der Wand weg nach links
      const x1 = 6;
      const y1 = yIn(yH - tan(mdl.betaP) * (F.xp - x1));
      tiltSvg += ln(F.xp - 2, yH, x1, y1, P.active, { w: 1.5, dash: '5 3' });
      lineBlock(x1, y1, F.xp - 2, yH);
      tilts.push({ text: `β_{p} = ${ang(mdl.betaP)}°`, at: [{ x: x1 + 2, y: Math.max(yH, y1) + size + 5, anchor: 'start' }, { x: x1 + 2, y: Math.max(yH, y1) + 2 * size + 9, anchor: 'start' }, { x: x1 + 2, y: Math.min(yH, y1) - 6, anchor: 'start' }] });
    }
    for (const [key, sub] of [['alpha', ''], ['alphaP', '_{p}']]) {
      const ya = key === 'alpha' ? yG : yH;
      if (Math.abs(num(mdl[key])) > EPS) tilts.push({ text: `α${sub} = ${ang(mdl[key])}°`, at: [{ x: F.xp + 6, y: ya + size + 6 }, { x: F.xp + 6, y: ya + 2 * size + 10 }, { x: F.xp - 6, y: ya + size + 6, anchor: 'end' }] });
    }
  }
  // Wasserspiegel: Linie und Zeichen sperren, bevor Anker und Auflast beschriftet werden („0.2 · H“ war vom Strich des
  // Wasserspiegels durchgestrichen, B6). Das Zeichen steht zwischen zwei Lastpfeilen, nicht auf dem letzten.
  const loaded = num(sh.q) > EPS;
  const yw = wet ? F.Y(Math.max(0, sh.gws)) : 0;
  const xMark = loaded ? xR - 8 - (xR - 8 - (F.xp + 12)) / 10 : xR - 14;
  if (wet) {
    body += ln(F.xp + 2, yw, xR, yw, P.water, { w: 1.1, dash: '5 3' }) + waterMark(xMark, yw);
    blockH(lab, F.xp + 2, xR, yw);
    lab.block(xMark - 5.5, yw - 8, xMark + 5.5, yw + 6);
  }
  if (loaded) {
    body += loadArrows(F.xp + 12, xR - 8, yG, { n: 6, len: 10 });
    lab.put([{ x: xR - 4, y: yG - 14, anchor: 'end' }, { x: F.xp + 12, y: yG - 14 }, { x: F.xp + 12, y: yG - 23 }, { x: xR - 4, y: yG - 23, anchor: 'end' }, { x: F.xp - 6, y: yG - 14, anchor: 'end' }], `q = ${ang(sh.q)} kN/m²`, { size: size - 0.5, color: P.load });
    lab.block(F.xp + 12, yG - 11, xR - 8, yG);
  }
  if (sh.anchored) {
    const ya = F.Y(fin(sh.anchorDepth) ? sh.anchorDepth : 0.2 * H);
    const end = [F.xp + 78, ya + 16];
    body += ln(F.xp, ya, end[0], end[1], P.ink, { w: 1 }) + ln(F.xp + 48, ya + 9.8, end[0], end[1], P.ink, { w: 3.4, cap: 'round' });
    body += `<rect x="${r1(F.xp - 4)}" y="${r1(ya - 3)}" width="4" height="6" fill="${P.ink}"/>`;
    for (let i = 0; i < 4; i++) lab.block(F.xp + i * 19.5, ya + i * 4 - 3, F.xp + (i + 1) * 19.5, ya + (i + 1) * 4 + 3);
    // Tiefe des Ankerkopfs als Mass an der Wand: Am Ende des Verpresskörpers las sich „0.2 · H“ als dessen Tiefe
    body += dimV(F.xp + 8, yG, ya, { color: P.muted });
    lab.block(F.xp + 5, yG, F.xp + 11, ya);
    lab.put([{ x: F.xp + 14, y: (yG + ya) / 2 + 4 }, { x: F.xp + 14, y: ya - 3 }, { x: F.xp + 30, y: ya - 3 }, { x: F.xp + 14, y: ya + 22 }, { x: F.xp + 30, y: ya + 22 }], '0.2 · H', { size: 8.5, color: P.muted });
  }
  if (wet) {
    // über der Linie mit Abstand (der Index stand auf ihr, das z war angeschnitten), sonst darunter
    const xl = xMark - 8;
    lab.put([{ x: xl, y: yw - 6, anchor: 'end' }, { x: xl, y: yw + size + 2, anchor: 'end' }, { x: F.xp + 8, y: yw - 6 }, { x: F.xp + 8, y: yw + size + 2 }, { x: xl - 40, y: yw - 6, anchor: 'end' }, { x: xl - 40, y: yw + size + 2, anchor: 'end' }],
      `z_{${L('GWS', 'GWL')}} = ${nf(sh.gws, m)}`, { size: 8.5, color: P.water });
  }
  // H und T links der Wand
  const xd = F.xp - 18;
  body += skg('H', dimV(xd, yG, yH, { color: HL(), ext: [[F.xp - 3, yG]] }));
  lab.block(xd - 2, yG, xd + 2, yToe);
  labIn(lab, 'H', () => dimVLabel(lab, xd, yG, yH, `H = ${nf(H, m)}`, { color: HL(), size, side: 'left' }));
  if (T > EPS) {
    body += skg('T', dimV(xd, yH, yToe, { color: HL(), ext: [[F.xp - 3, yToe]] }));
    labIn(lab, 'T', () => dimVLabel(lab, xd, yH, yToe, `T = ${nf(T, m)}`, { color: HL(), size, side: 'left' }));
  } else {
    // ohne Einbindung: „T = 0.00“ an der Sohle (die Zeile mit H und T hätte sonst nur ein halbes Gegenstück, B13)
    labIn(lab, 'T', () => lab.put([{ x: F.xp - 6, y: yH + size + 7, anchor: 'end' }, { x: F.xp - 6, y: yB, anchor: 'end' }], `T = ${nf(T, m)}`, { color: HL(), size }));
  }
  lab.put([{ x: 8, y: yH - 5 }, { x: 8, y: yH + size + 7 }], L('Sohle', 'base'), { size: 8.5, color: P.muted });
  // Boden: einheitlich (φ, γ) oder Hinweis, dass Kap. 8 nicht passt. Kennwerte mit Komma getrennt: „·“ liest sich als
  // Malzeichen (Entscheid 07.12.2026). Im Boden, sonst ganz darunter (B2)
  const ySoil = Math.min(yToe - 6, Math.max(yH + 16, yG + 44));
  if (sh.soil) {
    body += skg('soil', pg(rectPts(F.xp + 3, yG + 1, xR - 1, yToe), { stroke: HL(), w: 1, dash: '2 3' }));
    labIn(lab, 'soil', () => lab.put([{ x: xR - 6, y: ySoil, anchor: 'end' }, { x: xR - 6, y: ySoil + 14, anchor: 'end' }, { x: xR - 6, y: ySoil - 14, anchor: 'end' }, { x: xR - 6, y: yToe + size + 2, anchor: 'end' }, { x: xR - 6, y: yB, anchor: 'end' }],
      `φ = ${ang(sh.phi)}°, γ = ${ang(sh.gamma)}, c = 0`, { size, color: P.ink, weight: 600 }));
  } else {
    body += skg('soil', pg(rectPts(F.xp + 3, yG + 1, xR - 1, yToe), { stroke: P.active, w: 1.3, dash: '5 3' }));
    labIn(lab, 'soil', () => lab.put([{ x: xR - 6, y: ySoil, anchor: 'end' }, { x: xR - 6, y: ySoil - 14, anchor: 'end' }, { x: xR - 6, y: yToe + size + 2, anchor: 'end' }, { x: xR - 6, y: yB, anchor: 'end' }], L('Boden nicht einheitlich', 'soil not uniform'), { size, color: P.active, weight: 700 }));
  }
  if (tiltSvg) body += skg('tilt', tiltSvg);
  if (tilts.length) labIn(lab, 'tilt', () => tilts.forEach((t) => lab.put(t.at, t.text, { size, color: P.active, weight: 700 })));
  const aria = `${L('Systemskizze der Spundwand', 'System sketch of the sheet pile wall')}: H = ${nf(H, m)} m, T = ${nf(T, m)} m, ${L('Wandfuss', 'toe')} ${nf(D, m)} m ${L('unter OK Gelände', 'below ground level')}`
    + (tilts.length ? `; ${L('geneigt (Kap. 8 verlangt 0)', 'inclined (chapter 8 requires 0)')}: ${tilts.map((t) => t.text.replace(/_\{p\}/, '_p')).join(', ')}` : '')
    + `${num(sh.q) > EPS ? `, q = ${ang(sh.q)} kN/m²` : ''}${wet ? `, ${L('Grundwasserspiegel', 'groundwater level')} ${nf(sh.gws, m)} m` : ''}${sh.anchored ? `, ${L('Anker auf', 'anchor at')} 0.2 · H` : ''}; `
    + (sh.soil ? `${L('einheitlicher Boden', 'uniform soil')} φ = ${ang(sh.phi)}°, γ = ${ang(sh.gamma)} kN/m³, c = 0.` : `${L('der Boden ist nicht einheitlich: Kap. 8 gilt nicht', 'the soil is not uniform: chapter 8 does not apply')}.`);
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Grundwasserfälle 1–4 nebeneinander: je Fall der Bereich, in dem der Wasserspiegel liegt; der geltende hervorgehoben
function sheetCaseSketch(d) {
  const sh = d.sheet;
  const kase = sh.case;
  if (!(kase >= 1 && kase <= 4)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const D = H + T;
  const W = viewWidth(266);
  const x0 = 36;
  const pw = 54;
  const gap = 3.5;
  const top = 34;
  const zBot = D * 1.22;
  const s = 118 / zBot;
  const Y = (z) => top + z * s;
  const lab = new Labels(W);
  const ranges = { 1: [D, zBot], 2: [H, D], 3: [H / 2, H], 4: [0, H / 2] };
  const book = soilBook(d.model);
  const first = Array.isArray(sh.profile) && sh.profile[0] ? sh.profile[0] : null;
  const soil = first ? book(first.layerId, first) : { n: 1, kind: 'sand', variant: 0 };
  let body = '';
  // Grenzen links beschriften. Liegen sie nah beieinander (T = 0, sehr kleines oder sehr grosses T), rücken die
  // Beschriftungen auseinander und zeigen mit einem kurzen Strich auf ihre Linie – „H“ oder „H + T“ fiel sonst
  // stillschweigend weg (B7)
  let yLast = -Infinity;
  [['H/2', H / 2], ['H', H], ['H + T', D]].forEach(([text, z]) => {
    body += ln(x0 - 4, Y(z), W - 4, Y(z), P.muted, { w: 0.6, dash: '2 3' });
    const y = Math.max(Y(z) + 3, yLast + 12);
    yLast = y;
    if (y - (Y(z) + 3) > 0.5) body += ln(x0 - 5.5, y - 3, x0 - 1, Y(z), P.muted, { w: 0.6 });
    lab.put([{ x: x0 - 6, y, anchor: 'end' }], text, { size: SKETCH_MIN_FONT, color: P.muted, force: true });
  });
  // Wasser steht nie in der Luft: Unter dem Spiegel ist der Boden bis ganz unten nass. Jeder Fall zeigt einen Spiegel
  // in seinem Bereich (der gültige Fall den echten), die Baugrube ist bis zur Aushubsohle H trocken gehalten. Die
  // Klammer am rechten Rand zeigt den Bereich, in dem der Spiegel für den Fall liegen kann.
  const caseIds = fin(sh.gws) ? 'case gws' : 'case';
  const levelOf = (k) => {
    if (k === kase) return fin(sh.gws) && sh.gws >= 0 ? sh.gws : null;
    const [z1, z2] = ranges[k];
    return (z1 + z2) / 2;
  };
  for (let k = 1; k <= 4; k++) {
    const xa = x0 + (k - 1) * (pw + gap);
    const xw = xa + pw * 0.44;
    const on = k === kase;
    // Umriss ohne die Kante an der Wandachse (unter dem Fuss wirkte sie wie eine Verlängerung der Wand, B11)
    let panel = soilFill(rectPts(xw, Y(0), xa + pw, Y(zBot)), soil, { op: 0.6, edge: false }) + soilFill(rectPts(xa, Y(H), xw, Y(zBot)), soil, { op: 0.6, edge: false })
      + soilEdge([[xw, Y(0)], [xa + pw, Y(0)], [xa + pw, Y(zBot)], [xw, Y(zBot)]]) + soilEdge([[xw, Y(H)], [xa, Y(H)], [xa, Y(zBot)], [xw, Y(zBot)]]);
    const [z1, z2] = ranges[k];
    const zw = levelOf(k);
    if (zw !== null && zw < zBot - EPS) {
      const op = on ? 0.4 : 0.28;
      const zl = Math.max(zw, H);
      panel += pg(rectPts(xw + 1.3, Y(zw), xa + pw, Y(zBot)), { fill: P.water, op })
        + pg(rectPts(xa, Y(zl), xw - 1.3, Y(zBot)), { fill: P.water, op });
      if (!on) panel += ln(xw + 1.3, Y(zw), xa + pw, Y(zw), P.water, { w: 1 });
    }
    const xr = xa + pw - 2.2;
    const yr2 = Y(Math.min(z2, zBot));
    panel += ln(xr, Y(z1) + 0.6, xr, yr2 - (z2 < zBot ? 0.6 : 0), P.water, { w: 1.6 }) + ln(xr - 3, Y(z1) + 0.6, xr, Y(z1) + 0.6, P.water, { w: 1.2 })
      + (z2 < zBot ? ln(xr - 3, yr2 - 0.6, xr, yr2 - 0.6, P.water, { w: 1.2 }) : '');
    panel += ln(xw, Y(0), xa + pw, Y(0), P.layerLine, { w: 1 }) + ln(xa, Y(H), xw, Y(H), P.layerLine, { w: 1 });
    panel += pg(rectPts(xw - 1.3, Y(0) - 3, xw + 1.3, Y(D)), { fill: P.pile, stroke: P.ink, w: 0.5 });
    if (on) {
      // Rahmen und Name des Falls gehören auch zur Zeile mit dem Wasserspiegel: sie bleiben beim Darüberfahren stehen.
      // Ohne Grundwasser gibt es diese Zeile nicht: dann nur „case“ (B13). Der Name steht höher als früher: Das Zeichen
      // des Wasserspiegels berührte ihn bei Fall 4 mit Wasser auf OK Gelände (B7)
      body += skg(caseIds, panel + pg(rectPts(xa - 1, top - 21, xa + pw + 1, Y(zBot) + 2), { stroke: HL(), w: 1.6 }));
      labIn(lab, caseIds, () => lab.put([{ x: xa + pw / 2, y: top - 11, anchor: 'middle' }], `${L('Fall', 'Case')} ${k}`, { size: 10, color: HL(), weight: 700 }));
      if (fin(sh.gws) && sh.gws < zBot) {
        const yw = Y(Math.max(0, sh.gws));
        body += skg('gws', ln(xw + 1, yw, xa + pw, yw, P.water, { w: 1.6 }) + waterMark(xa + pw - 12, yw));
      }
    } else {
      body += `<g opacity="0.6">${panel}</g>`;
      lab.put([{ x: xa + pw / 2, y: top - 11, anchor: 'middle' }], String(k), { size: 9.5, color: P.muted, weight: 600 });
    }
  }
  // Wertezeile mit Komma: „·“ liest sich als Malzeichen (Entscheid 07.12.2026)
  const gText = fin(sh.gws) ? `z_{${L('GWS', 'GWL')}} = ${nf(sh.gws, m)}` : L('kein Grundwasser', 'no groundwater');
  labIn(lab, fin(sh.gws) ? 'gws' : 'case', () => lab.put([{ x: W - 4, y: Y(zBot) + 14, anchor: 'end' }], `${gText}, H = ${nf(H, m)}, T = ${nf(T, m)}`, { size: 9, color: P.water, weight: 600 }));
  const aria = `${L('Skizze der vier Grundwasserfälle', 'Sketch of the four groundwater cases')}: ${L('je Fall der Bereich, in dem der Wasserspiegel liegt (Grenzen H/2, H und H + T), darunter Wasser bis unten, die Baugrube bis zur Sohle trocken; es gilt Fall', 'for each case the range in which the water level lies (boundaries H/2, H and H + T), water below it all the way down, the excavation kept dry down to its base; case')} ${kase}${L('', ' applies')}`
    + ` (${fin(sh.gws) ? `${L('Grundwasserspiegel', 'groundwater level')} ${nf(sh.gws, m)} m, ` : ''}H = ${nf(H, m)} m, T = ${nf(T, m)} m).`;
  return svgRoot(W, Math.max(Y(zBot) + 20, lab.bottom + 4), body + lab.svg, aria);
}

// Ausschnitt der Tabelle Kap. 8 (coef.source 'table'): drei Zeilen φ um die gültige, Spalten Fall 1–4, je Zelle α und
// β (verankert auch δ in ‰); markiert ist die Zelle, aus der die Beiwerte stammen, der Pfeil führt zu den Werten
function sheetTableValuesSketch(d) {
  const sh = d.sheet;
  const kase = sh.case;
  const coef = sh.coef || {};
  const t = coef.table;
  const K = KAP8;
  if (!t || !(t.row >= 0) || !(kase >= 1 && kase <= 4)) return '';
  const anchored = Boolean(t.anchored);
  const tab = anchored ? K.anchored : K.cantilever;
  const W = viewWidth(276);
  const x0 = 69;
  const cw = (W - x0 - 4) / 4;
  const y0 = 38;
  const line = 12;
  const rh = anchored ? 3 * line + 6 : 2 * line + 6;
  const first = Math.max(0, Math.min(t.row - 1, K.phi.length - 3));
  const rows = [first, first + 1, first + 2].filter((i) => i < K.phi.length);
  const lab = new Labels(W);
  let body = '';
  const title = anchored ? L('Tabelle Kap. 8 „einfach verankert“ mit δ', 'chapter-8 table “single-anchored” with δ') : L('Tabelle Kap. 8 „unverankert“', 'chapter-8 table “cantilever”');
  lab.put([{ x: 6, y: 14 }], title, { size: 9.5, color: P.ink, weight: 600 });
  for (let k = 1; k <= 4; k++) {
    const x = x0 + (k - 1) * cw;
    lab.put([{ x: x + cw / 2, y: y0 - 6, anchor: 'middle' }], `${L('Fall', 'Case')} ${k}`, { size: 9, color: k === kase ? HL() : P.muted, weight: k === kase ? 700 : 0 });
  }
  // α mit 2, β mit 3 Stellen, δ als ganze ‰-Zahl (Entscheid 07.12.2026: „2.10“ statt „2.1“)
  const valueText = (name, i, k) => {
    if (name === 'delta') return `δ ${K.deltaPerMille[i][k - 1]} ‰`;
    return name === 'alpha' ? `α ${coefText(tab.alpha[i][k - 1], 2)}` : `β ${coefText(tab.beta[i][k - 1], 3)}`;
  };
  const names = anchored ? ['alpha', 'beta', 'delta'] : ['alpha', 'beta'];
  let cell = '';
  rows.forEach((i, r) => {
    const y = y0 + r * rh;
    const on = i === t.row;
    lab.put([{ x: x0 - 6, y: y + rh / 2 + 3, anchor: 'end' }], `φ = ${ang(K.phi[i])}°`, { size: 9, color: on ? HL() : P.muted, weight: on ? 700 : 0 });
    for (let k = 1; k <= 4; k++) {
      const x = x0 + (k - 1) * cw;
      const mark = on && k === kase;
      body += pg(rectPts(x, y, x + cw, y + rh), { stroke: P.guide, w: 0.8 });
      const texts = names.map((name, j) => txt(x + cw / 2, y + 3 + line * (j + 0.5) + 3, valueText(name, i, k), { size: SKETCH_MIN_FONT, color: mark ? HL() : P.muted, anchor: 'middle', weight: mark ? 700 : 0, halo: false })).join('');
      if (mark) cell += pg(rectPts(x, y, x + cw, y + rh), { fill: HL(), op: 0.12, stroke: HL(), w: 1.8 }) + texts;
      else body += texts;
      lab.block(x + 2, y + 2, x + cw - 2, y + rh - 2);
    }
  });
  const r = rows.indexOf(t.row);
  const xc = x0 + (kase - 1) * cw;
  const yBottom = y0 + rows.length * rh;
  const yVal = yBottom + 24;
  // Pfeil erst unter der Tabelle: durch die Zelle darunter liefe er über deren Zahlen
  cell += arrow(xc + cw / 2, yBottom + 2, xc + cw / 2, yVal - 13, HL(), { w: 1.3, head: 5 });
  body += skg('cell', cell);
  lab.block(xc + cw / 2 - 2, yBottom, xc + cw / 2 + 2, yVal - 12);
  const values = [`α = ${coefText(t.alpha, 2)}`, `β = ${coefText(t.beta, 3)}`];
  if (anchored) values.push(`δ = ${t.deltaPerMille} ‰ = ${coefText(t.delta, 3)}`);
  const vText = values.join(', '); // Komma: „·“ liest sich als Malzeichen (Entscheid 07.12.2026)
  labIn(lab, 'cell', () => lab.put([{ x: Math.min(W - 6, Math.max(xc + cw / 2, 100)), y: yVal, anchor: 'middle' }, { x: W - 6, y: yVal, anchor: 'end' }, { x: 6, y: yVal }], vText, { size: 10, color: HL(), weight: 700 }));
  putNote(lab, 6, yVal + 17, L('Ausschnitt · Tabelle φ = 25–40°, Auflast 10 kN/m²', 'excerpt · table φ = 25–40°, surcharge 10 kN/m²'), { size: 8.5, color: P.muted });
  const aria = `${L('Ausschnitt der Tabelle Kap. 8', 'Excerpt of the chapter-8 table')} (${anchored ? L('einfach verankert', 'single-anchored') : L('unverankert', 'cantilever')}): ${L('Zeilen', 'rows')} φ = ${rows.map((i) => ang(K.phi[i])).join(', ')}°, ${L('Spalten Fall 1 bis 4; markiert Zeile', 'columns case 1 to 4; marked row')} φ = ${ang(K.phi[t.row])}°, ${L('Fall', 'case')} ${kase}: ${values.join(', ')}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Schema der Tabelle Kap. 8, wenn φ keine Tabellenzeile ist (Beiwerte selbst eingegeben): Zeile φ, Spalte Fall, die
// Zellen bleiben leer; markiert ist die Zelle, für die die eingegebenen Beiwerte gelten
function sheetTableSketch(d) {
  const sh = d.sheet;
  const kase = sh.case;
  if (!(kase >= 1 && kase <= 4) || !fin(sh.phi)) return '';
  const coef = sh.coef || {};
  if (coef.source === 'table') return sheetTableValuesSketch(d);
  const need = Array.isArray(sh.need) ? sh.need : ['alpha', 'beta'];
  const GREEK = { alpha: 'α', beta: 'β', delta: 'δ' };
  const W = viewWidth(266);
  const x0 = 70;
  const cw = 46;
  const y0 = 34;
  const rh = 19;
  const lab = new Labels(W);
  let body = '';
  const title = sh.anchored ? L('Tabelle „einfach verankert“', 'table “single-anchored”') : L('Tabelle „unverankert“', 'table “cantilever”');
  lab.put([{ x: 6, y: 14 }], title, { size: 9.5, color: P.ink, weight: 600 });
  // Kopfzeile und Raster
  for (let k = 1; k <= 4; k++) {
    const x = x0 + (k - 1) * cw;
    lab.put([{ x: x + cw / 2, y: y0 - 6, anchor: 'middle' }], `${L('Fall', 'Case')} ${k}`, { size: 9, color: k === kase ? HL() : P.muted, weight: k === kase ? 700 : 0 });
  }
  const rows = ['…', `φ = ${ang(sh.phi)}°`, '…'];
  rows.forEach((text, i) => {
    const y = y0 + i * rh;
    lab.put([{ x: x0 - 6, y: y + rh / 2 + 3, anchor: 'end' }], text, { size: 9, color: i === 1 ? HL() : P.muted, weight: i === 1 ? 700 : 0 });
    for (let k = 1; k <= 4; k++) {
      const x = x0 + (k - 1) * cw;
      body += pg(rectPts(x, y, x + cw, y + rh), { stroke: P.guide, w: 0.8 });
      // Punkte „· · ·“ für leere Zellen; die Zelle unter der markierten nur links und rechts – dort läuft der Pfeil
      // zu den Werten durch (Fable-Prüfung O4)
      const dots = i === 2 && k === kase ? [0.24, 0.76] : [0.34, 0.5, 0.66];
      if (!(i === 1 && k === kase)) body += dots.map((t) => `<circle cx="${r1(x + cw * t)}" cy="${r1(y + rh / 2)}" r="0.9" fill="${P.muted}"/>`).join('');
    }
  });
  // frühere Situation (Beiwerte für einen anderen Fall eingegeben): graue, gestrichelte Zelle – erklärt in der Unterzeile
  const old = coef.stale && typeof coef.forKey === 'string' ? Number((coef.forKey.match(/(?:Fall|case)\s*(\d)/i) || [])[1]) : NaN;
  const stale = old >= 1 && old <= 4 && old !== kase;
  if (stale) {
    const x = x0 + (old - 1) * cw;
    body += pg(rectPts(x + 1.5, y0 + rh + 1.5, x + cw - 1.5, y0 + 2 * rh - 1.5), { stroke: P.muted, w: 1.2, dash: '3 2' });
  }
  // markierte Zelle mit den Namen der Beiwerte, Pfeil zu den eingegebenen Werten
  const xc = x0 + (kase - 1) * cw;
  const yc = y0 + rh;
  const names = need.map((n) => GREEK[n] || n).join(' ');
  let cell = pg(rectPts(xc, yc, xc + cw, yc + rh), { fill: HL(), op: 0.14, stroke: HL(), w: 1.8 });
  const yVal = y0 + 3 * rh + 30;
  cell += arrow(xc + cw / 2, yc + rh + 2, xc + cw / 2, yVal - 13, HL(), { w: 1.3, head: 5 });
  // eingegebene Werte wie im Tabellenausschnitt: α mit 2, β mit 3 Stellen, δ in ‰ und als Zahl mit 3 Stellen
  // („170 ‰ = 0.170“; Entscheid 07.12.2026, B10), mit Komma getrennt
  const have = need.filter((n) => fin(coef[n]));
  const values = have.map((n) => (n === 'delta' ? `δ = ${perMilleText(coef[n])} ‰ = ${coefText(coef[n], 3)}` : `${GREEK[n]} = ${coefText(coef[n], n === 'alpha' ? 2 : 3)}`));
  // verknüpft mit der Zeile der Rechnung nur, wenn es sie gibt (sie fehlt, solange kein Beiwert eingegeben ist; B13)
  const inCell = (fn) => (values.length ? labIn(lab, 'cell', fn) : fn());
  body += values.length ? skg('cell', cell) : cell;
  lab.block(xc + cw / 2 - 2, yc + rh, xc + cw / 2 + 2, yVal - 12);
  inCell(() => lab.put([{ x: xc + cw / 2, y: yc + rh / 2 + 3.5, anchor: 'middle' }], names, { size: 9.5, color: HL(), weight: 700 }));
  const xMid = Math.min(W - 6, Math.max(xc + cw / 2, 90));
  const spots = (y) => [{ x: xMid, y, anchor: 'middle' }, { x: W - 6, y, anchor: 'end' }, { x: 6, y }];
  const style = { size: 10, color: HL(), weight: 700 };
  inCell(() => {
    if (!values.length) return lab.put(spots(yVal), L('noch nicht eingegeben', 'not entered yet'), style);
    // lange eingegebene Werte: δ auf eine zweite Zeile, wenn eine nicht reicht
    return lab.put(spots(yVal), values.join(', '), style)
      || (lab.put(spots(yVal), values.slice(0, -1).join(', '), style), lab.put(spots(yVal + 13), values[values.length - 1], style));
  });
  // Unterzeile nach Zustand: „selbst eingegeben“ nur, wenn alle Beiwerte da sind (B10)
  const note = !values.length
    ? L('φ ist keine Tabellenzeile – Beiwerte fehlen noch', 'φ is not a table row – coefficients still missing')
    : values.length < need.length
      ? L('φ ist keine Tabellenzeile – noch nicht alle Beiwerte eingegeben', 'φ is not a table row – not all coefficients entered yet')
      : L('φ ist keine Tabellenzeile – Werte selbst eingegeben', 'φ is not a table row – user-defined values');
  const yNote = Math.max(yVal, lab.bottom - 3) + 16;
  const noteH = putNote(lab, 6, yNote, note, { size: 8.5, color: P.muted });
  // gestrichelte Zelle erklären (B10a)
  if (stale) putNote(lab, 6, yNote + noteH, L(`gestrichelt: Fall ${old}, dafür waren die Beiwerte eingegeben`, `dashed: case ${old}, the coefficients were entered for it`), { size: 8.5, color: P.muted });
  const aria = `${L('Schema der Tabelle Kap. 8', 'Layout of the chapter-8 table')} (${sh.anchored ? L('einfach verankert', 'single-anchored') : L('unverankert', 'cantilever')}): ${L('Zeile', 'row')} φ = ${ang(sh.phi)}°, ${L('Spalte Fall', 'column case')} ${kase}; `
    + `${L('die Zellen sind leer, markiert ist die Zelle für', 'the cells are empty, marked is the cell for')} ${names}${values.length ? `: ${values.join(', ')}` : ''}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Grösstes Biegemoment: Momentenfläche nur qualitativ (Kap. 8 liefert die Grösse, nicht Ort und Verlauf)
function sheetMomentSketch(d) {
  const sh = d.sheet;
  if (!fin(sh.M)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const u = Math.max(0, num(sh.u));
  const D = H + T;
  const W = viewWidth(266);
  const size = 9.5;
  const zBot = D + Math.max(0.06 * D, 0.2);
  const F = sheetFrame(W, { top: 16, zTop: -u - 0.05 * D, zBot, maxH: 150, xWall: 0.52 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  const yToe = F.Y(D);
  const yH = F.Y(H);
  body += pileRect(F.xp, F.Y(-u) - 2, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, yToe);
  // Sohlenlinie samt Erdkamm sperren: „M_max = …“ lag unverankert auf ihr (das Maximum liegt knapp unter der Sohle; B3)
  blockH(lab, 4, F.xp, yH, true);
  const anchored = !!sh.anchored;
  const ta = anchored ? clamp((fin(sh.anchorDepth) ? sh.anchorDepth : 0.2 * H) / Math.max(D, EPS), 0.02, 0.6) : 0;
  // Form der Momentenlinie (ohne Massstab): unverankert Kragträger, verankert Feldmoment zwischen Anker und Einbindung
  const shape = (t) => {
    if (!anchored) return 6.75 * t * t * (1 - t);
    if (t <= ta) return -0.2 * (t / ta);
    const q = (t - ta) / (1 - ta);
    return -0.2 * (1 - q) ** 3 + 6.75 * q * (1 - q) ** 2;
  };
  const amp = Math.min(46, F.xp - 60);
  const pts = [];
  let best = { t: 0, v: 0 };
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const v = shape(t);
    if (v > best.v) best = { t, v };
    pts.push([F.xp - 2 - v * amp, F.Y(t * D)]);
  }
  const area = [[F.xp - 2, F.Y(0)], ...pts, [F.xp - 2, yToe]];
  const yM = F.Y(best.t * D);
  const xM = F.xp - 2 - best.v * amp;
  body += skg('M', pg(area, { fill: P.result, op: 0.16, stroke: P.result, w: 1.4, dash: '5 3' }) + ln(xM, yM, F.xp - 2, yM, P.result, { w: 1.2 }) + `<circle cx="${r1(xM)}" cy="${r1(yM)}" r="2.4" fill="${P.result}"/>`);
  lab.block(xM - 3, yM - 3, F.xp, yM + 3);
  lab.blockLine(pts, 2); // Umriss der Momentenfläche: keine Schrift darauf
  if (anchored) {
    const ya = F.Y(ta * D);
    body += ln(F.xp, ya, F.xp + 54, ya + 11, P.ink, { w: 1 }) + ln(F.xp + 34, ya + 7, F.xp + 54, ya + 11, P.ink, { w: 3.2, cap: 'round' });
    lab.block(F.xp, ya - 2, F.xp + 54, ya + 13);
  }
  // Erddruck qualitativ: Pfeile von der Erdseite
  for (let i = 1; i <= 4; i++) {
    const z = (H * i) / 4.4;
    const len = 8 + i * 5;
    body += arrow(F.xp + 6 + len, F.Y(z), F.xp + 4, F.Y(z), P.active, { w: 1, head: 4 });
  }
  labIn(lab, 'M', () => lab.put([{ x: xM - 5, y: yM + 3, anchor: 'end' }, { x: xM - 5, y: yH + size + 8, anchor: 'end' }, { x: xM - 5, y: yH - 5, anchor: 'end' }, { x: xM - 5, y: yM - 6, anchor: 'end' }, { x: 8, y: yH + size + 8 }, { x: 8, y: yH - 5 }, { x: 8, y: 14 }],
    `M_{max} = ${nf(sh.M, dd)}`, { size, color: P.result, weight: 700 }));
  lab.put([{ x: W - 6, y: 12, anchor: 'end' }], 'kNm/m', { size: 8.5, color: P.muted });
  const yNote = Math.max(F.yBot + 6, lab.bottom) + 12;
  putNote(lab, 6, yNote, L('qualitativ: Kap. 8 liefert nur die Grösse von M_max, nicht den Ort und nicht den Verlauf', 'qualitative: chapter 8 only gives the size of M_max, neither its position nor the shape of the diagram'), { size: 8.5, color: P.muted, weight: 600 });
  const aria = `${L('Skizze zum grössten Biegemoment', 'Sketch of the maximum bending moment')} (${anchored ? L('verankerte Wand', 'anchored wall') : L('unverankerte Wand', 'cantilever wall')}): M_max = ${nf(sh.M, dd)} kNm/m; `
    + `${L('die Momentenfläche ist nur qualitativ gezeichnet – Kap. 8 liefert die Grösse, nicht den Ort und nicht den Verlauf', 'the moment diagram is drawn qualitatively only – chapter 8 gives the size, neither the position nor the shape')}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Profilvorschlag: je Stahlsorte die Ausnutzung W_erf / W als Balken
// d: { sheet, best: { S240: Profil | null, … }, decimals }
function sheetProfileSketch(d) {
  const sh = d.sheet;
  const best = d.best && typeof d.best === 'object' ? d.best : {};
  const steels = sh.W && typeof sh.W === 'object' ? Object.keys(sh.W).filter((k) => fin(sh.W[k])) : [];
  if (!steels.length) return '';
  const W = viewWidth(266);
  const x0 = 10;
  const wB = 190;
  const row1 = 40; // Abstand der Balken: zwischen zweien stehen die Zusatzangabe und der Name des nächsten Profils
  const size = 9.5;
  const lab = new Labels(W);
  let body = '';
  const list = [];
  steels.forEach((steel, i) => {
    const p = best[steel];
    const y = 24 + i * row1;
    const ok = !!(p && fin(p.W) && p.W > 0);
    const eta = ok ? sh.W[steel] / p.W : NaN;
    let row = pg(rectPts(x0, y, x0 + wB, y + 11), { fill: P.paper, stroke: ok ? P.muted : P.active, w: 1, dash: ok ? '' : '4 3' });
    if (ok) row += pg(rectPts(x0, y, x0 + wB * clamp(eta, 0, 1), y + 11), { fill: P.result, op: 0.45, stroke: P.result, w: 1 });
    body += skg(steel, row);
    lab.block(x0, y, x0 + wB, y + 11);
    labIn(lab, steel, () => {
      lab.put([{ x: x0, y: y - 5 }], ok ? `${steel} · ${p.name}` : `${steel} · ${L('kein Profil reicht', 'no section is enough')}`, { size, color: ok ? P.ink : P.active, weight: 600 });
      if (ok) lab.put([{ x: x0 + wB + 6, y: y + 9 }], `${nf(eta * 100, 1)} %`, { size: 10, color: P.result, weight: 700 });
    });
    // nur beim Hervorheben: W_erf und W in Zahlen
    if (ok) labIn(lab, steel, () => lab.put([{ x: x0, y: y + 11 + size + 1 }], `W_{${L('erf', 'req')}} = ${nf(sh.W[steel], 0)}, W = ${ang(p.W)} cm³/m`, { size: 8.5, color: P.muted }), true);
    list.push(ok ? `${steel}: ${p.name}, ${nf(eta * 100, 1)} %` : `${steel}: ${L('kein Profil reicht', 'no section is enough')}`);
  });
  // Höhe aus der Zeilenzahl: unter dem letzten Balken nur die Zeile der Zusatzangabe, dann die Legende (B16; daneben,
  // in derselben Zeile, steht der Knopf „gross zeigen“ – css/solution-sketch.css)
  const yEnd = 24 + (steels.length - 1) * row1 + 11 + size + 4;
  putNote(lab, x0, yEnd + 13, L('Balken: Ausnutzung W_erf / W (voll = 100 %)', 'bar: utilisation W_req / W (full = 100 %)'), { size: 8.5, color: P.muted });
  const aria = `${L('Skizze zum Profilvorschlag: Ausnutzung des gewählten Profils je Stahlsorte', 'Sketch of the suggested section: utilisation of the chosen section per steel grade')} – ${list.join('; ')}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Erforderliche Einbindetiefe aus dem Grundbruch: Prisma bis t_hyd, vorhandener Teil und fehlender Teil
// d: { sheet, pieces: [{ top, bottom, gammaEff }], decimals }
function heaveDepthSketch(d) {
  const sh = d.sheet;
  const hyd = sh.hydraulic;
  if (!(hyd && hyd.needed && hyd.valid && fin(hyd.treq) && fin(hyd.Greq))) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = num(hyd.H, sh.H);
  const T = Math.max(0, num(hyd.T, sh.T));
  const treq = Math.max(0, hyd.treq);
  const gws = num(hyd.gws, sh.gws);
  const deep = H + Math.max(T, treq);
  const W = viewWidth(266);
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zTop = Math.min(0, gws, -u) - 0.06 * deep; // mit Wandkopf (A2)
  // unter dem Prisma bleibt Boden für den Pfeil G′_erf und seine Zahl (rund 26 von 156 Einheiten): Die Zahl stand quer
  // über der Bodenunterkante (B2)
  const zBot = deep + Math.max(0.12 * deep, 0.3, 0.2 * (deep - zTop));
  const F = sheetFrame(W, { top: 14, zTop, zBot, maxH: 156, xWall: 0.56 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot, { water: true });
  sheetGuard(lab, F, W, H);
  const yH = F.Y(H);
  const yW = F.Y(gws);
  const yToe = F.Y(H + T);
  const yReq = F.Y(H + treq);
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  body += pileRect(F.xp, F.Y(-u) - 3, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, Math.max(yToe, yReq));
  // Gelände, Wasserspiegel und Sohle sperren: „t_hyd = 0.09“ und „T = 0.50“ waren von ihnen durchgestrichen (B8)
  blockH(lab, F.xp, W - 4, F.Y(0));
  blockH(lab, F.xp + 2, W - 4, yW);
  blockH(lab, 4, F.xp - 2, yH, true);
  const missing = treq > T + 0.005;
  if (missing) body += ln(F.xp, yToe, F.xp, yReq, P.active, { w: 2.4, dash: '4 3' });
  body += ln(F.xp + 2, yW, W - 4, yW, P.water, { w: 1.2 }) + waterMark(W - 30, yW) + ln(4, yH, F.xp - 2, yH, P.water, { w: 1.2 });
  lab.block(W - 35, yW - 8, W - 25, yW + 6);
  // Prisma vor der Wand bis t_hyd: vorhanden (bis T) voll, fehlend gestrichelt; Stücke mit eigenem γ′ als Teile
  const wP = Math.min(F.xp - 58, Math.max(14, (Math.max(T, treq) / 2) * F.s));
  const xP = F.xp - 1.6 - wP;
  const pieces = Array.isArray(d.pieces) && d.pieces.length ? d.pieces.filter((p) => fin(p.top) && fin(p.bottom)) : [{ top: H, bottom: H + treq, gammaEff: NaN }];
  pieces.forEach((p, i) => {
    const z1 = Math.max(H, p.top);
    const z2 = Math.min(H + treq, p.bottom);
    if (!(z2 - z1 > EPS)) return;
    let piece = '';
    const zHave = Math.min(z2, H + T);
    if (zHave - z1 > EPS) piece += pg(rectPts(xP, F.Y(z1), F.xp - 1.6, F.Y(zHave)), { fill: P.passive, op: 0.22, stroke: P.passive, w: 1.2 });
    if (z2 - Math.max(z1, H + T) > EPS) piece += pg(rectPts(xP, F.Y(Math.max(z1, H + T)), F.xp - 1.6, F.Y(z2)), { fill: P.active, op: 0.12, stroke: P.active, w: 1.2, dash: '4 3' });
    if (pieces.length > 1) {
      body += skg(`g${i + 1}`, piece);
      if (fin(p.gammaEff)) labIn(lab, `g${i + 1}`, () => lab.put([{ x: xP + wP / 2, y: (F.Y(z1) + F.Y(z2)) / 2 + 3, anchor: 'middle' }], `γ′ = ${ang(p.gammaEff)}`, { size: 8.5, color: P.ink }));
    } else body += piece;
  });
  // G′_erf ist ein Gewicht: Pfeil nach unten, in der Farbe von G′ (Skizze zum Grundbruch)
  const xA = xP + wP / 2;
  body += skg('Greq', arrow(xA, yReq + 2, xA, yReq + 20, P.result, { w: 2, head: 7 }));
  lab.block(xA - 3, yReq, xA + 3, yReq + 20);
  const gqText = `G′_{${L('erf', 'req')}} = ${nf(hyd.Greq, dd)}`;
  // Hilfslinie des eingegebenen T vorher sperren: «G′_erf = …» lag sonst auf ihr, wenn der Fuss knapp unter t_hyd liegt
  if (T > EPS) blockH(lab, 32, xP, yToe);
  // dazu knapp über und unter dieser Hilfslinie, bevor die Zahl unter den Rahmen ausweicht (T = 4.90: 33 px vom Pfeil, A32O)
  const nearToe = T > EPS ? [yToe - 3, yToe + size + 3].filter((y) => y > yReq + 4 && y < yB - 2).flatMap((y) => [{ x: xA + 6, y }, { x: xA - 6, y, anchor: 'end' }]) : [];
  labIn(lab, 'Greq', () => lab.put([{ x: xA + 6, y: yReq + 15 }, { x: xA - 6, y: yReq + 15, anchor: 'end' }, { x: 8, y: yReq + 15 }, ...nearToe, { x: xA + 6, y: yB }, { x: xA - 6, y: yB, anchor: 'end' }], gqText, { size, color: P.result, weight: 700 })
    || lab.put([{ x: xA + 6, y: yB }], gqText, { size, color: P.result, weight: 700, force: true }));
  // t_hyd (links aussen) und eingegebenes T (daneben)
  const x1 = 12;
  const x2 = 32;
  body += skg('t', dimV(x1, yH, yReq, { color: HL(), ext: [[xP, yReq]] }));
  lab.block(x1 - 2, yH, x1 + 2, yReq);
  // beide Masslinien und ihre Hilfslinien sperren, bevor die Zahlen gesetzt werden («t_hyd = …» lag auf der Masslinie
  // von T, «T = …» auf der Hilfslinie von t_hyd)
  blockH(lab, x1, xP, yReq);
  if (T > EPS) {
    lab.block(x2 - 2, yH, x2 + 2, yToe);
    blockH(lab, x2, xP, yToe);
  }
  const tText = `t_{hyd} = ${nfUp(treq, dd)}`;
  labIn(lab, 't', () => dimVLabel(lab, x1, yH, yReq, tText, { color: HL(), size, side: 'right' })
    || lab.put([{ x: x1 - 6, y: yReq + size + 4 }, { x: x1 - 6, y: yH - 6 }, { x: x1 - 6, y: yB }], tText, { size, color: HL(), weight: 700 })
    || lab.put([{ x: x1 - 6, y: yB }], tText, { size, color: HL(), weight: 700, force: true }));
  if (T > EPS) {
    body += skg('Tin', dimV(x2, yH, yToe, { ext: [[xP, yToe]] }));
    lab.block(x2 - 2, yH, x2 + 2, yToe);
    labIn(lab, 'Tin', () => dimVLabel(lab, x2, yH, yToe, `T = ${nf(T, m)}`, { size: size - 0.5, side: 'right' }));
  } else {
    // ohne Einbindung: „T = 0.00“ über der Sohle (die Zeile „T ≥ t_hyd“ der Rechnung hätte sonst kein Gegenstück, B13)
    labIn(lab, 'Tin', () => lab.put([{ x: x2 + 4, y: yH - 6 }, { x: xP - 4, y: yH - 6, anchor: 'end' }], `T = ${nf(T, m)}`, { size: size - 0.5 }));
  }
  // h_w rechts
  const xd = W - 12;
  body += dimV(xd, yW, yH, { color: P.water }) + ln(F.xp + 2, yH, xd + 2, yH, P.water, { w: 0.75, dash: '2 2' });
  blockH(lab, F.xp + 2, xd + 2, yH);
  lab.block(xd - 2, Math.min(yW, yH), xd + 2, Math.max(yW, yH));
  const hwText = `h_w = ${nf(num(hyd.hw), m)}`;
  if (!dimVLabel(lab, xd, yW, yH, hwText, { color: P.water, size: size - 0.5, side: 'left' })) {
    lab.put([{ x: xd - 4, y: Math.max(yW, yH) + size + 4, anchor: 'end' }, { x: F.xp + 8, y: Math.max(yW, yH) + size + 4 }, { x: W - 6, y: yB, anchor: 'end' }], hwText, { size: size - 0.5, color: P.water });
  }
  if (missing) lab.put([{ x: F.xp + 6, y: (yToe + yReq) / 2 + 3 }, { x: F.xp + 6, y: yReq + 12 }], L('fehlt', 'missing'), { size: 8.5, color: P.active, weight: 600 });
  const aria = `${L('Skizze zur erforderlichen Einbindetiefe aus dem hydraulischen Grundbruch', 'Sketch of the required embedment depth from hydraulic heave')}: t_hyd = ${nfUp(treq, dd)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m`
    + `${missing ? ` (${L('der fehlende Teil ist gestrichelt', 'the missing part is dashed')})` : ''}, G′_${L('erf', 'req')} = ${nf(hyd.Greq, dd)} kN/m², h_w = ${nf(num(hyd.hw), m)} m.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}
const sheetData = (data) => !!(data && data.sheet && fin(data.sheet.H) && data.sheet.H > 0 && fin(data.sheet.T) && data.sheet.T >= 0);

registerSketches({
  sheetHeight: (data) => (sheetData(data) && fin(data.sheet.Hfict) ? sheetHeightSketch(data) : ''),
  anchor: (data) => (sheetData(data) && fin(data.sheet.A) ? anchorSketch(data) : ''),
  heave: (data) => (sheetData(data) && data.sheet.hydraulic ? heaveSketch(data) : ''),
  embedment: (data) => (sheetData(data) ? embedmentSketch(data) : ''),
  sheetSystem: (data) => (sheetData(data) ? sheetSystemSketch(data) : ''),
  sheetCase: (data) => (sheetData(data) ? sheetCaseSketch(data) : ''),
  sheetTable: (data) => (sheetData(data) ? sheetTableSketch(data) : ''),
  sheetMoment: (data) => (sheetData(data) ? sheetMomentSketch(data) : ''),
  sheetProfile: (data) => (sheetData(data) ? sheetProfileSketch(data) : ''),
  heaveDepth: (data) => (sheetData(data) && data.sheet.hydraulic ? heaveDepthSketch(data) : ''),
});
