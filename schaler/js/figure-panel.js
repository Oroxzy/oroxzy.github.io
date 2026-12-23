// Schaler – Rahmenschalung in den Skizzen des Schalungsdrucks (figure.js): die Elemente der Hersteller so gezeichnet,
// dass man das System erkennt – im Schnitt senkrecht zur Wand (panelSection) und in der Ansicht von aussen
// (panelFront, panelTie), dazu der Riegel der Rahmenschalung mit Stützböcken im Schnitt (panelWaler).
// Eigene Zeichnungen: Formen nur nachempfunden (keine Logos, keine Schriftzüge), Masse schematisch:
//   Doka Framax Xlife  grauer Rahmen, gelbe Plattenrückseite; Rahmentiefe rund 12 cm; breites Randprofil mit Nut und
//                      Lochreihe, Querprofile als Hohlkasten etwa alle 30 cm, an den Ankerlagen paarweise mit der
//                      Ankerhülse dazwischen; grosse runde Ankerplatte mit Flügelmutter; Spanner als Block mit Keil
//   Doka Frami Xlife   silbrig heller, schlanker Rahmen, gelbe Platte; Rahmentiefe rund 9 cm; dünne offene
//                      Querprofile alle 30 cm (Felder 0.9 × 0.3 m), Anker im Randprofil zwischen zwei Querprofilen;
//                      kleine Ankerplatte mit Sechskantmutter; kleine Keilklemmen, drei je Stoss
//   PERI DOMINO        roter Rahmen, dunkelbraune Platte; Rahmentiefe 10 cm; wenige kräftige Querprofile in weitem
//                      Abstand, Randprofil mit abgeschrägter Kante; Ankerstellen in den Rahmen eingelassen (Tasche),
//                      Mutter rot; lange Richtklemmen über den Stoss
// Andere Hersteller (Zeichenstil wie Framax, Farben nach ihren Unterlagen und Fotos, abgerufen 23.12.2026):
//   Paschal LOGO.3     orange lackierter Flachstahlrahmen, dunkle filmbeschichtete Birkensperrholzplatte (paschal.de,
//                      Produktseite LOGO.3; es gibt auch eine feuerverzinkte Ausführung)
//   Hünnebeck MANTO    Rahmen vollständig feuerverzinkt, Sperrholz 18 mm mit Phenolharzfilm (dunkelbraun; Aufbau- und
//                      Verwendungsanleitung MANTO)
//   NOE NOEtop         Rahmen innen und aussen feuerverzinkt, filmbeschichtete Schalhaut dunkelbraun (noe.eu)
//   MEVA Mammut XT     Rahmen feuerverzinkt, graue alkus-Vollkunststoffplatte – ohne Holzfasern (meva.net, AuV)
// In den Papierstilen (Lehrbuch, Sepia, Tusche) ohne Farbe: das System zeigt sich an Profilen, Abständen, Lochreihe,
// Taschen und Klemmen; die dunkle Platte von DOMINO ist dicht schraffiert. K = drawKit(…).
import { r1, clamp } from './figure-kit.js';
import { PANELS } from './catalog.js';
import { sheathingV, walerU, walerSingle, wingNutFront } from './figure-parts.js';

// Kennwerte je System [m]: depth Rahmentiefe, edge Breite des Randprofils, pitch Abstand der Querprofile, rib deren
// Breite, tieRib Querprofil an der Ankerlage ('pair' zwei Profile mit Hülse, 'wide' ein breites, '' keines),
// holes Lochabstand im Randprofil (Ansicht) bzw. secHoles (Schnitt), clampPitch Abstand der Klemmen am Stoss
const SYSTEMS = {
  framax: { key: 'framax', depth: 0.123, edge: 0.06, pitch: 0.3, rib: 0.05, tieRib: 'pair', holes: 0.15, secHoles: 0.15, clampPitch: 1.35, plateH: 16 },
  frami: { key: 'frami', depth: 0.092, edge: 0.04, pitch: 0.3, rib: 0.026, tieRib: '', holes: 0, secHoles: 0.3, clampPitch: 0.9, plateH: 12 },
  domino: { key: 'domino', depth: 0.1, edge: 0.055, pitch: 0.48, rib: 0.065, tieRib: 'wide', holes: 0, secHoles: 0, clampPitch: 0.85, plateH: 10 },
};
// Systeme anderer Hersteller: Zeichenstil nach panel.look ('framax' Stahlrahmen, 'frami' leichter Rahmen, 'domino'
// flacher Kasten), sonst wie Framax
// tone: Farben eines anderen Herstellers (COLORS) bei gleichem Zeichenstil
const TONES = [[/^paschal-/, 'paschal'], [/^(hb|noe)-/, 'zinc'], [/^meva-/, 'alkus']];
const toned = new Map();
export function panelSystem(id) {
  const sys = SYSTEMS[PANELS[id] && PANELS[id].look] || (/frami/.test(id || '') ? SYSTEMS.frami : /domino/.test(id || '') ? SYSTEMS.domino : SYSTEMS.framax);
  const t = TONES.find(([re]) => re.test(id || ''));
  if (!t) return sys;
  const k = `${sys.key}/${t[1]}`;
  if (!toned.has(k)) toned.set(k, { ...sys, tone: t[1] });
  return toned.get(k);
}

// Rahmentiefe im Schnitt [px]: massstäblich, bei kleinem Massstab nicht dünner als 13 px (Framax) im Verhältnis
export const panelDepthPx = (sys, sc) => Math.max(sys.depth * sc, (sys.depth / 0.123) * 13);
// Schalhaut [px] und Tiefe der eingelassenen Ankerstelle [px] (DOMINO, nur mit Ankern) bei der Rahmentiefe depth
const skinPx = (depth) => clamp(depth * 0.17, 2.2, 3.6);
export const panelInsetPx = (sys, depth) => (sys.key === 'domino' ? (depth - skinPx(depth)) * 0.42 : 0);

// Farben je System: farbige Stile gedämpft in den Farben des Herstellers, Papierstile auf Papier (dunkle Gegenstücke
// der Farbwerte im Block .sk-fw von css/schaler.css). hatch: Plattenrückseite – Holzfasern, DOMINO dicht schraffiert
const COLORS = {
  framax: { frame: '#b3bac4', plate: '#ecd27a', line: '#334155' },
  frami: { frame: '#e6ebf0', plate: '#f1df94', line: '#334155' },
  domino: { frame: '#d9857a', plate: '#7b5b45', line: '#7a2a23' },
  // andere Hersteller (sys.tone): dark = dunkle Platte (dicht schraffiert), plastic = Kunststoffplatte ohne Fasern
  paschal: { frame: '#eda25e', plate: '#7b5b45', line: '#8a4a12', dark: true },
  zinc: { frame: '#b3bac4', plate: '#7b5b45', line: '#334155', dark: true },
  alkus: { frame: '#b3bac4', plate: '#dbe1e8', line: '#334155', plastic: true },
};
function panelColors(K, sys) {
  const { S, pal, lw } = K;
  const { dark = sys.key === 'domino', plastic = false, ...c } = COLORS[sys.tone] || COLORS[sys.key];
  if (S.paper) return { frame: pal.paper, plate: pal.paper, line: pal.steelLine, nut: pal.react, hatch: plastic ? null : dark ? S.lines('pnl-dunkel', pal.steelLine, 2.4, lw.hatch * 0.85, 45, 0.8) : S.hatch('timberLong') };
  return { ...c, nut: pal.react, hatch: !S.hatched || plastic ? null : dark ? S.lines('pnl-dunkel', '#3b2a1f', 3, lw.hatch, 45, 0.55) : S.hatch('timberLong') };
}

// Lage der Querprofile längs eines Elements der Länge h [m] ab seinem Ende; ties: Ankerstellen des Elements. Das
// Querprofil an einer Ankerlage ersetzt das nächste im Raster.
export function ribLevels(sys, h, ties = []) {
  const n = Math.max(1, Math.round(h / sys.pitch));
  const out = [];
  for (let j = 1; j < n; j++) out.push({ z: (h * j) / n, tie: false });
  if (sys.tieRib) {
    for (const z of ties) {
      if (z < 0.1 || z > h - 0.1) continue;
      let k = -1;
      out.forEach((q, i) => { if (!q.tie && (k < 0 || Math.abs(q.z - z) < Math.abs(out[k].z - z))) k = i; });
      if (k >= 0 && Math.abs(out[k].z - z) < sys.pitch * 0.45) out[k] = { z, tie: true };
      else out.push({ z, tie: true });
    }
  }
  return out.sort((a, b) => a.z - b.z);
}

// Ankerstellen eines Elements längs seiner Länge: stehend aus der Elementhöhe, liegend aus der Aufstockung
function tiesOfPart(pn, h, lying) {
  if (lying) return pn.lying && pn.lying.xa ? pn.lying.xa : [];
  const e = (pn.heights || []).find((q) => Math.abs(q.h - h) < 1e-9);
  return e ? e.z : [];
}

// ---------- Schnitt senkrecht zur Wand ----------
// Element im Feld geschnitten: Schalhaut, das obere und untere Rahmenprofil und die Querprofile als Querschnitte
// (Framax Hohlkasten, an der Ankerlage paarweise; Frami offenes Profil an der Platte; DOMINO flacher Kasten,
// Rahmenprofil mit Schrägkante), dahinter das senkrechte Randprofil in Ansicht mit Nut und Lochreihe. Liegende
// Elemente: Querprofil in Ansicht (läuft senkrecht). pn: r.panel; face: Betonfläche, dir: nach aussen (±1);
// depth: Tiefe [px]; Y: m → px; sc: px/m; pockets: Höhen [px] der Ankerstellen (eingelassen: Tasche im Randprofil).
// Zurück: wood (Schalhaut), steel (Rahmen), inset (Tiefe der Ankertasche in px, sonst 0)
export function panelSection(K, sys, { pn, face, dir, yT, y0, depth, Y, sc, pockets = [] }) {
  const { S, pal, w } = K;
  const col = panelColors(K, sys);
  const tS = skinPx(depth);
  const wood = sheathingV(K, face, face + dir * tS, yT, y0);
  const xa = face + dir * tS;
  const xb = face + dir * depth;
  const dF = depth - tS;
  const sw = w.thin + 0.3;
  const wall = dF >= 9 ? 1.4 : 1.1; // Blechdicke der Profile
  // Hohlprofil zwischen y und y + h, Tiefe d ab der Schalhaut; cut: 'groove' Nut an der Aussenfläche (oben/unten),
  // 'bevel' abgeschrägte Aussenkante hinten; out: Aussenfläche oben (−1) oder unten (+1)
  const hollow = (y, h, d, cut = '', out = 0) => {
    const x1 = xa + dir * d;
    let p;
    if (cut === 'bevel' && out) {
      const c = Math.min(h * 0.45, d * 0.3);
      const yo = out < 0 ? y : y + h; // Aussenfläche
      const yi = out < 0 ? y + h : y;
      p = `M${r1(xa)},${r1(yo)} H${r1(x1 - dir * c)} L${r1(x1)},${r1(yo - out * c)} V${r1(yi)} H${r1(xa)} Z`;
    } else if (cut === 'groove' && out && d >= 9) {
      const yo = out < 0 ? y : y + h;
      const yi = out < 0 ? y + h : y;
      const g = Math.min(1.6, h * 0.3);
      const xm = xa + dir * d * 0.55;
      p = `M${r1(xa)},${r1(yo)} H${r1(xm - dir * 2.2)} L${r1(xm)},${r1(yo - out * g)} L${r1(xm + dir * 2.2)},${r1(yo)} H${r1(x1)} V${r1(yi)} H${r1(xa)} Z`;
    } else {
      p = `M${r1(xa)},${r1(y)} H${r1(x1)} V${r1(y + h)} H${r1(xa)} Z`;
    }
    let b = S.area('steel', { d: p }, { cls: 'sk-steel', width: sw });
    const g = cut === 'groove' && out ? 1.2 : 0;
    const ih = h - 2 * wall - g;
    if (ih >= 1.2 && d - 2 * wall >= 2) b += K.box(xa + dir * wall, x1 - dir * (wall + (cut === 'bevel' ? 1 : 0)), y + wall + (out < 0 ? g : 0), ih, { fill: pal.paper, stroke: 'none', cls: 'sk-paper' });
    return b;
  };
  // offenes Profil (Hut): Steg hinten, Schenkel zur Platte
  const hat = (yc, h, d) => {
    const x1 = xa + dir * d;
    const t = wall;
    const p = `M${r1(xa)},${r1(yc - h / 2)} H${r1(x1)} V${r1(yc + h / 2)} H${r1(xa)} V${r1(yc + h / 2 - t)} H${r1(x1 - dir * t)} V${r1(yc - h / 2 + t)} H${r1(xa)} Z`;
    return S.area('steel', { d: p }, { cls: 'sk-steel', width: sw });
  };
  let steel = '';
  let z = 0;
  const parts = pn.stack.parts;
  parts.forEach((h, j) => {
    const lying = !!pn.stack.lying[j];
    const ya = Y(z + h);
    const yb = Y(z);
    // senkrechtes Randprofil in Ansicht (hinter dem Schnitt), je Element
    steel += K.box(xa, xb, ya, yb - ya, { fill: col.frame, stroke: col.line, width: w.edge, cls: `sk-panel-frame sk-panel-${sys.key}` });
    const hp = Math.min(clamp(sys.edge * sc, 4.2, 8), (yb - ya) / 3);
    if (sys.key === 'framax' && dF >= 8) steel += K.line(xa + dir * dF * 0.72, ya, xa + dir * dF * 0.72, yb, col.line, w.thin, { cls: 'sk-panel-groove' });
    // Lochreihe im Randprofil
    if (sys.secHoles && !lying && dF >= 7) {
      let d = '';
      for (let q = sys.secHoles / 2; q < h - 0.01; q += sys.secHoles) d += `M${r1(xa + dir * dF * 0.4)},${r1(Y(z + q))}h0.01`;
      steel += K.path(d, { stroke: col.line, width: clamp(0.022 * sc, 1.2, 2.2), cap: 'round', cls: 'sk-panel-holes' });
    }
    if (lying) {
      // liegend: Querprofile laufen senkrecht – eines in Ansicht zwischen den Rahmenprofilen
      steel += K.box(xa, xa + dir * dF * (sys.key === 'framax' ? 0.86 : 0.66), ya + hp, yb - ya - 2 * hp, { fill: col.frame, stroke: col.line, width: w.thin, cls: 'sk-panel-rib-view' });
    } else {
      const hr = sys.key === 'framax' ? clamp(sys.rib * sc, 3.6, 6.5) : sys.key === 'frami' ? clamp(0.045 * sc, 3.6, 6) : clamp(sys.rib * sc, 4.6, 8.5);
      for (const q of ribLevels(sys, h, tiesOfPart(pn, h, false))) {
        const yc = Y(z + q.z);
        if (yc - hr < ya + hp || yc + hr > yb - hp) continue;
        let rib;
        if (sys.key === 'frami') rib = hat(yc, hr, dF * 0.7);
        else if (sys.key === 'domino') rib = hollow(yc - (hr * (q.tie ? 1.35 : 1)) / 2, hr * (q.tie ? 1.35 : 1), dF * 0.62);
        else if (q.tie) rib = hollow(yc - 2.6 - hr, hr, dF * 0.86) + hollow(yc + 2.6, hr, dF * 0.86);
        else rib = hollow(yc - hr / 2, hr, dF * 0.86);
        steel += `<g class="sk-panel-rib">${rib}</g>`;
      }
    }
    // Rahmenprofil unten und oben, im Schnitt
    const cut = sys.key === 'framax' ? 'groove' : sys.key === 'domino' ? 'bevel' : '';
    steel += hollow(yb - hp, hp, dF, cut, 1) + hollow(ya, hp, dF, cut, -1);
    z += h;
    if (j < parts.length - 1) steel += K.line(xa, Y(z), xb, Y(z), col.line, w.mid, { cls: 'sk-panel-joint' });
  });
  // eingelassene Ankerstelle: Tasche im Randprofil, die Ankerplatte sitzt am Taschengrund
  let inset = 0;
  if (sys.key === 'domino' && pockets.length) {
    inset = panelInsetPx(sys, depth);
    for (const y of pockets) steel += K.box(xb - dir * inset, xb + dir * 0.6, y - 7, 14, { fill: pal.paper, stroke: 'none', cls: 'sk-paper' }) + K.path(`M${r1(xb)},${r1(y - 7)} H${r1(xb - dir * inset)} V${r1(y + 7)} H${r1(xb)}`, { stroke: col.line, width: w.thin + 0.3, cls: 'sk-panel-pocket', join: 'miter' });
  }
  return { wood, steel, inset };
}

// Riegel der Rahmenschalung mit Stützböcken im Schnitt: auf Höhe y zwischen Rahmenrückseite xa und Stiel xb, wie der
// Gurt der Trägerschalung (zwei U mit Spalt bzw. ein Profil); im Spalt die Klemme mit Keil, die ihn am Randprofil hält
export function panelWaler(K, xa, xb, y, { bU, gap, t, one = 0, isU = true }) {
  const { S, pal, w } = K;
  const dir = Math.sign(xb - xa) || 1;
  const d = Math.abs(xb - xa);
  let s = one ? walerSingle(K, xa, xb, y, { bU: one, t, isU }) : walerU(K, xa, xb, y, { bU, gap, t });
  if (!one && d >= 6) {
    const c = Math.min(d * 0.55, 9);
    s += K.box(xa - dir * 2.5, xa + dir * c, y - 1.1, 2.2, { fill: S.paper ? pal.steelLine : pal.steel, stroke: pal.steelLine, width: w.thin, cls: 'sk-waler-clamp' });
    s += K.path(`M${r1(xa + dir * c)},${r1(y - gap / 2 - 2.2)} L${r1(xa + dir * (c - 2))},${r1(y + gap / 2 + 2.2)} H${r1(xa + dir * c)} Z`, { fill: pal.steelLine, stroke: pal.steelLine, width: w.thin, cls: 'sk-steel-dark' });
  }
  return `<g class="sk-panel-waler">${s}</g>`;
}

// ---------- Ansicht von aussen ----------

// Klemme am Elementstoss bei (x, y); vert: Stoss senkrecht. Framax: Block mit Keil, Frami: kleine Keilklemme,
// DOMINO: lange Richtklemme
function clampMark(K, sys, col, x, y, sc, vert = true) {
  const { S, pal, w } = K;
  const s = clamp(0.1 * sc, 5.5, 10);
  const fill = S.paper ? pal.paper : S.base('steelView');
  let g;
  if (sys.key === 'domino') {
    g = K.rect(x - 1.7 * s, y - 0.26 * s, 3.4 * s, 0.52 * s, { fill, stroke: pal.steelLine, width: w.thin + 0.3, rx: 1 })
      + K.rect(x - 0.22 * s, y - 0.6 * s, 0.44 * s, 1.2 * s, { fill: pal.steelLine, stroke: pal.steelLine, width: w.thin });
  } else if (sys.key === 'frami') {
    g = K.rect(x - 0.5 * s, y - 0.3 * s, s, 0.6 * s, { fill, stroke: pal.steelLine, width: w.thin + 0.3 })
      + K.path(`M${r1(x - 0.6 * s)},${r1(y - 0.08 * s)} L${r1(x + 0.65 * s)},${r1(y - 0.22 * s)} V${r1(y + 0.22 * s)} L${r1(x - 0.6 * s)},${r1(y + 0.08 * s)} Z`, { fill: pal.steelLine, stroke: pal.steelLine, width: w.thin });
  } else {
    g = K.rect(x - 0.8 * s, y - 0.45 * s, 1.6 * s, 0.9 * s, { fill, stroke: pal.steelLine, width: w.thin + 0.4, rx: 1 })
      + K.path(`M${r1(x + 0.12 * s)},${r1(y - 0.85 * s)} H${r1(x + 0.5 * s)} L${r1(x + 0.36 * s)},${r1(y + 0.85 * s)} H${r1(x + 0.26 * s)} Z`, { fill: pal.steelLine, stroke: pal.steelLine, width: w.thin });
  }
  return `<g class="sk-panel-clamp"${vert ? '' : ` transform="rotate(90 ${r1(x)} ${r1(y)})"`}>${g}</g>`;
}

// Rahmenelemente von aussen (Rückseite): je Element das Randprofil ringsum (am Stoss liegen zwei nebeneinander),
// dazwischen die Plattenrückseite und die Querprofile im Muster des Systems – stehend waagrecht, liegend senkrecht.
// Lochreihe im Randprofil (Framax), Ankerhülsen bzw. Ankertaschen an den Ankerstellen des Elements, Klemmen an den
// Stössen (nicht auf den Ankerlagen). pn: r.panel, r: Rechenergebnis, X: m → px (null im Bruch), Y: m → px,
// sc: px/m, pieces(a, b): sichtbare Teilstücke
export function panelFront(K, { pn, r, Lw, X, Y, sc, pieces }) {
  const { w } = K;
  const sys = panelSystem(pn.id);
  const col = panelColors(K, sys);
  let s = '';
  const xsStand = [0, ...r.panelRow.xs, Lw];
  // liegende Elemente: Stösse im Raster ihrer Länge (so lang wie ein stehendes hoch)
  const lyLen = pn.lying ? pn.lying.len : Lw;
  const xsLying = [0, ...Array.from({ length: Math.max(0, Math.ceil(Lw / lyLen - 1e-9) - 1) }, (_, k) => (k + 1) * lyLen), Lw];
  const zs = [0];
  for (const h of pn.stack.parts) zs.push(zs[zs.length - 1] + h);
  const e = Math.max(sys.edge, 2.6 / sc); // Randprofil [m], mindestens 2.6 px
  const rb = Math.max(sys.rib, 1.5 / sc); // Querprofil [m]
  const thin = w.thin + 0.2;
  for (let j = 0; j < zs.length - 1; j++) {
    const lying = !!pn.stack.lying[j];
    const xs = lying ? xsLying : xsStand;
    const hPart = zs[j + 1] - zs[j];
    for (let i = 0; i < xs.length - 1; i++) {
      const wEl = xs[i + 1] - xs[i];
      if (wEl < 1e-6) continue;
      // Länge (längs der Querprofil-Teilung) und Breite des Elements
      const Lm = lying ? wEl : hPart;
      const Cm = lying ? hPart : wEl;
      const ties = tiesOfPart(pn, lying ? lyLen : hPart, lying).filter((t) => t < Lm - 0.05);
      const ribs = ribLevels(sys, Lm, ties);
      for (const [a, b] of pieces(xs[i], xs[i + 1])) {
        const xa = X(a);
        const xb = X(b);
        if (xa === null || xb === null || xb - xa < 0.5) continue;
        const x0 = xa - (a - xs[i]) * sc; // Elementanfang in px (im Bruch ausserhalb)
        const yb = Y(zs[j]);
        // Rechteck im Element: l längs, c quer [m]; auf das sichtbare Stück beschnitten
        const R = (l0, l1, c0, c1, opts) => {
          let px0 = lying ? x0 + l0 * sc : x0 + c0 * sc;
          let px1 = lying ? x0 + l1 * sc : x0 + c1 * sc;
          const py0 = lying ? yb - c1 * sc : yb - l1 * sc;
          const py1 = lying ? yb - c0 * sc : yb - l0 * sc;
          px0 = Math.max(px0, xa);
          px1 = Math.min(px1, xb);
          return px1 - px0 > 0.3 && py1 - py0 > 0.3 ? K.rect(px0, py0, px1 - px0, py1 - py0, opts) : '';
        };
        const P = (l, c) => (lying ? [x0 + l * sc, yb - c * sc] : [x0 + c * sc, yb - l * sc]);
        const seen = (p) => p[0] >= xa - 0.01 && p[0] <= xb + 0.01;
        let g = R(0, Lm, 0, Cm, { fill: col.frame, stroke: col.line, width: w.edge, cls: 'sk-panel-frame' });
        if (Lm > 2 * e + 0.02 && Cm > 2 * e + 0.02) {
          g += R(e, Lm - e, e, Cm - e, { fill: col.plate, stroke: col.hatch ? 'none' : col.line, width: thin, cls: 'sk-panel-plate' });
          if (col.hatch) g += R(e, Lm - e, e, Cm - e, { fill: col.hatch, stroke: col.line, width: thin, cls: 'sk-panel-plate-hatch' });
          for (const q of ribs) {
            const o = { fill: col.frame, stroke: col.line, width: thin, cls: 'sk-panel-rib' };
            if (q.z - rb < e || q.z + rb > Lm - e) continue;
            if (q.tie && sys.tieRib === 'pair') g += R(q.z - rb * 1.15, q.z - rb * 0.15, e, Cm - e, o) + R(q.z + rb * 0.15, q.z + rb * 1.15, e, Cm - e, o);
            else if (q.tie) g += R(q.z - rb * 0.72, q.z + rb * 0.72, e, Cm - e, o);
            else g += R(q.z - rb / 2, q.z + rb / 2, e, Cm - e, o);
          }
        }
        // Lochreihe in den langen Randprofilen
        if (sys.holes && e * sc >= 3) {
          let d = '';
          for (let q = sys.holes / 2; q < Lm - 0.01; q += sys.holes) {
            for (const c of [e / 2, Cm - e / 2]) {
              const p = P(q, c);
              if (seen(p)) d += `M${r1(p[0])},${r1(p[1])}h0.01`;
            }
          }
          if (d) g += K.path(d, { stroke: col.line, width: clamp(e * sc * 0.26, 0.9, 1.7), cap: 'round', cls: 'sk-panel-holes' });
        }
        // Ankerstellen des Elements in beiden langen Randprofilen: Hülse (Ring) bzw. eingelassene Tasche
        for (const t of ties) {
          if (t < 0.05) continue;
          for (const c of [e / 2, Cm - e / 2]) {
            const p = P(t, c);
            if (!seen(p)) continue;
            if (sys.key === 'domino') {
              const hw = Math.max(e * sc * 0.5 - 0.6, 0.8);
              const hl = clamp(0.06 * sc, 3, 6);
              g += K.rect(p[0] - (lying ? hl : hw), p[1] - (lying ? hw : hl), 2 * (lying ? hl : hw), 2 * (lying ? hw : hl), { fill: col.plate, stroke: col.line, width: w.thin, rx: 1, cls: 'sk-panel-pocket' });
            } else {
              g += K.circle(p[0], p[1], clamp(e * sc * 0.3, 1, 2.2), { fill: K.pal.paper, stroke: col.line, width: w.thin + 0.1, cls: 'sk-panel-sleeve' });
            }
          }
        }
        s += `<g class="sk-panel sk-panel-${sys.key}${lying ? ' sk-panel-lying' : ''}">${g}</g>`;
      }
    }
  }
  // Klemmen an den senkrechten Stössen (zwischen den Ankerlagen) und am waagrechten Stoss der Aufstockung
  const busy = r.gurts || [];
  const clear = Math.max(0.3, 17 / sc); // Abstand der Klemme von einer Ankerlage [m]
  for (let j = 0; j < zs.length - 1; j++) {
    const lying = !!pn.stack.lying[j];
    const xs = lying ? xsLying : xsStand;
    const h = zs[j + 1] - zs[j];
    const n = Math.max(1, Math.round(h / sys.clampPitch));
    for (let i = 1; i < xs.length - 1; i++) {
      if (X(xs[i]) === null || h < 0.25) continue;
      for (let k = 0; k < n; k++) {
        let z = zs[j] + ((k + 0.5) * h) / n;
        // nicht auf eine Ankerlage bzw. einen Riegel: zur Feldmitte hin ausweichen
        for (const gz of busy) if (Math.abs(gz - z) < clear) z = gz + (z >= gz ? clear : -clear);
        if (z < zs[j] + 0.08 || z > zs[j + 1] - 0.08) continue;
        s += clampMark(K, sys, col, X(xs[i]), Y(z), sc, true);
      }
    }
    if (j > 0) {
      // waagrechter Stoss: eine Klemme je stehendem Element darunter
      for (let i = 0; i < xsStand.length - 1; i++) {
        const xm = (xsStand[i] + xsStand[i + 1]) / 2;
        if (X(xm) === null || xsStand[i + 1] - xsStand[i] < 0.4) continue;
        if (busy.some((gz) => Math.abs(gz - zs[j]) < 0.05)) continue; // Ankerlage im Stoss
        s += clampMark(K, sys, col, X(xm), Y(zs[j]), sc, false);
      }
    }
  }
  return s;
}

// Ankerstelle der Rahmenschalung von aussen, im Elementstoss: Framax grosse runde Ankerplatte mit Flügelmutter,
// Frami kleine Platte mit Sechskantmutter, DOMINO Mutter mit Scheibe in der Tasche des Rahmens (Mutter rot)
export function panelTie(K, sys, cx, cy, ps) {
  const { S, pal, w } = K;
  const nut = pal.react;
  const rod = `<path d="M${r1(cx)},${r1(cy)} h0.01" fill="none" stroke="${nut}" stroke-width="2.6" stroke-linecap="round"/>`;
  let g;
  if (sys.key === 'frami') {
    const rr = 3.3;
    const hex = Array.from({ length: 6 }, (_, i) => `${r1(cx + rr * Math.cos((i * Math.PI) / 3))},${r1(cy + rr * Math.sin((i * Math.PI) / 3))}`).join(' ');
    g = K.circle(cx, cy, ps * 0.44, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-tie-plate' })
      + `<polygon class="sk-tie-hex" points="${hex}" fill="${pal.paper}" stroke="${nut}" stroke-width="1.3" stroke-linejoin="round"/>` + rod;
  } else if (sys.key === 'domino') {
    g = wingNutFront(K, cx, cy, ps * 0.4, nut);
  } else {
    g = K.circle(cx, cy, ps * 0.62, { fill: S.base('steelView'), stroke: pal.steelLine, width: w.edge, cls: 'sk-tie-plate' })
      + K.circle(cx, cy, ps * 0.4, { fill: 'none', stroke: pal.steelLine, width: w.thin, cls: 'sk-tie-ring' })
      + wingNutFront(K, cx, cy, 3.4, nut);
  }
  return `<g class="sk-tie" data-sys="${sys.key}">${g}</g>`;
}

// ---------- Grundriss (Schnitt waagrecht durch die Schalung) ----------
// Rahmenelemente von oben geschnitten zwischen der Betonfläche y0 und der Rahmenrückseite: Schalhaut, dahinter der
// Rahmen mit den Randprofilen an jedem Elementstoss (zwei nebeneinander) und einem Querprofil in Ansicht.
// xs: Elementstösse [m] samt 0 und L; X: m → px (null im Bruch); pieces(a, b): sichtbare Stücke; sc: px/m
export function panelPlan(K, sys, { xs, X, pieces, y0, sc }) {
  const { pal, w } = K;
  const col = panelColors(K, sys);
  const dpx = sys.depth * sc;
  const tS = clamp(dpx * 0.17, 1.2, 3);
  const e = Math.max(sys.edge * sc, 1.6);
  let s = '';
  for (let i = 0; i < xs.length - 1; i++) {
    for (const [a, b] of pieces(xs[i], xs[i + 1])) {
      const xa = X(a);
      const xb = X(b);
      if (xa === null || xb === null || xb - xa < 0.5) continue;
      let g = K.patRect(xa, y0, xb - xa, tS, pal.plywood, K.pats.plyH(), 'sk-wood') + K.rect(xa, y0, xb - xa, tS, { fill: 'none', stroke: pal.woodLine, width: w.thin + 0.2 });
      g += K.rect(xa, y0 + tS, xb - xa, dpx - tS, { fill: col.plate, stroke: col.line, width: w.thin + 0.2, cls: 'sk-panel-plate' });
      // Querprofil in Ansicht (unter dem Schnitt), Randprofile im Schnitt an den Elementenden
      g += K.rect(xa, y0 + tS + (dpx - tS) * 0.18, xb - xa, (dpx - tS) * 0.82, { fill: col.frame, stroke: col.line, width: w.thin, cls: 'sk-panel-rib' });
      if (a === xs[i]) g += K.rect(xa, y0 + tS, Math.min(e, xb - xa), dpx - tS, { fill: K.S.base('steel'), stroke: col.line, width: w.thin + 0.3, cls: 'sk-steel' });
      if (b === xs[i + 1]) g += K.rect(Math.max(xa, xb - e), y0 + tS, Math.min(e, xb - xa), dpx - tS, { fill: K.S.base('steel'), stroke: col.line, width: w.thin + 0.3, cls: 'sk-steel' });
      s += `<g class="sk-panel sk-panel-${sys.key}">${g}${K.rect(xa, y0 + tS, xb - xa, dpx - tS, { fill: 'none', stroke: col.line, width: w.edge, cls: 'sk-panel-frame' })}</g>`;
    }
  }
  return s;
}
