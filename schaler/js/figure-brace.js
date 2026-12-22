// Schaler – Stützbock in den Skizzen des Schalungsdrucks (Schnitt senkrecht zur Wand, gezeichnet mit figure-kit.js):
//   der Bock nach dem Umriss des Herstellers (catalog.js, shape) oder als Dreiecksrahmen, der Anker in der Platte.
// Kein Teil hängt lose: braceJoints sucht zu jedem Stabende den Anschluss (Bolzen im Profil, auf einem anderen Stab
// oder in einem Knotenblech am nächsten Profil), stösst gestapelte Stiele mit Laschen, koppelt übereinander liegende
// Riegel und stellt den Bock vorn und hinten mit Spindel und Fussplatte auf die Platte. anchorSeat legt die Auflage
// der Ankerplatte fest: eine Konsole am Bock, deren Fläche senkrecht zum Ankerstab steht.
// Eigene Zeichnung: Formen nur nachempfunden; Lage und Massstab aus shape. K = drawKit(…).
import { r1, clamp } from './figure-kit.js';
import { wingNutSide, NUT_L } from './figure-parts.js';

// ---------- Geometrie in m (x nach hinten, z nach oben) ----------
const TOL = 0.015;
const inBox = (b, x, z, tol = 0) => x >= b[0] - tol && x <= b[1] + tol && z >= b[2] - tol && z <= b[3] + tol;
const nearBox = (b, x, z) => [clamp(x, b[0], b[1]), clamp(z, b[2], b[3])];
const distBox = (b, x, z) => Math.hypot(x - clamp(x, b[0], b[1]), z - clamp(z, b[2], b[3]));
// nächster Punkt auf der Achse eines Stabs
function nearSeg(s, x, z) {
  const dx = s[2] - s[0];
  const dz = s[3] - s[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 < 1e-12 ? 0 : clamp(((x - s[0]) * dx + (z - s[1]) * dz) / l2, 0, 1);
  return [s[0] + t * dx, s[1] + t * dz];
}
const distSeg = (s, x, z) => {
  const [qx, qz] = nearSeg(s, x, z);
  return Math.hypot(x - qx, z - qz);
};
// Punkt in einem Teil des Bocks (Kasten oder Stab in seiner Breite)?
export const insideFrame = (shp, x, z, tol = 0) => shp.boxes.some((b) => inBox(b, x, z, tol)) || shp.bars.some((s) => distSeg(s, x, z) <= s[4] / 2 + tol);
const isPost = (b) => b[3] - b[2] > 2 * (b[1] - b[0]);

// Anschlüsse des Bocks:
//   ends     je Stabende { bar, end, x, z, on: 'box' | 'bar' | 'ground' | 'gusset', ref, q } – q: Fusspunkt des
//            Knotenblechs auf dem nächsten Profil (kind: 'box' | 'bar')
//   splices  Stoss zweier Stiele übereinander { x0, x1, z }
//   couplers Koppelstück zwischen zwei Riegeln übereinander { x, za, zb }
//   feet     Spindel mit Fussplatte bis auf die Platte { x, z, w } (z: Unterkante des Profils darüber)
//   loose    Teile ohne Verbindung zum Boden (soll leer sein)
export function braceJoints(shp) {
  const { boxes, bars } = shp;
  const ends = [];
  const feet = [];
  const splices = [];
  const couplers = [];
  // Verbindungen: Knoten 0 … nb−1 Kästen, nb … nb+ns−1 Stäbe, zuletzt der Boden
  const nb = boxes.length;
  const G = nb + bars.length;
  const link = Array.from({ length: G + 1 }, () => new Set());
  const join = (a, b) => {
    link[a].add(b);
    link[b].add(a);
  };
  bars.forEach((s, i) => {
    [[s[0], s[1]], [s[2], s[3]]].forEach(([x, z], end) => {
      const e = { bar: i, end, x, z };
      const bi = boxes.findIndex((b) => inBox(b, x, z, TOL));
      const si = bi >= 0 ? -1 : bars.findIndex((q, j) => j !== i && distSeg(q, x, z) <= q[4] / 2 + TOL);
      if (bi >= 0) {
        Object.assign(e, { on: 'box', ref: bi });
        join(nb + i, bi);
      } else if (si >= 0) {
        Object.assign(e, { on: 'bar', ref: si });
        join(nb + i, nb + si);
      } else if (z <= 0.005) {
        Object.assign(e, { on: 'ground' });
        feet.push({ x, z: 0, w: 0.16 });
        join(nb + i, G);
      } else {
        // Knotenblech am nächsten Profil
        let best = null;
        boxes.forEach((b, j) => {
          const d = distBox(b, x, z);
          if (!best || d < best.d) best = { d, kind: 'box', ref: j, q: nearBox(b, x, z) };
        });
        bars.forEach((q, j) => {
          if (j === i) return;
          const p = nearSeg(q, x, z);
          const dist = Math.hypot(x - p[0], z - p[1]);
          const d = dist - q[4] / 2;
          if (!best || d < best.d) best = { d, kind: 'bar', ref: j, q: [p[0] + ((x - p[0]) / dist) * (q[4] / 2), p[1] + ((z - p[1]) / dist) * (q[4] / 2)] };
        });
        Object.assign(e, { on: 'gusset', kind: best.kind, ref: best.ref, q: best.q, dist: best.d });
        join(nb + i, best.kind === 'box' ? best.ref : nb + best.ref);
      }
      ends.push(e);
    });
    // Stab läuft durch ein Profil
    boxes.forEach((b, j) => {
      for (let t = 0; t <= 1; t += 0.025) if (distBox(b, s[0] + t * (s[2] - s[0]), s[1] + t * (s[3] - s[1])) <= s[4] / 2) return join(nb + i, j);
      return null;
    });
  });
  boxes.forEach((a, i) => {
    if (a[2] <= 0.005) join(i, G);
    boxes.forEach((b, j) => {
      if (j <= i) return;
      const gx = Math.max(a[0] - b[1], b[0] - a[1], 0);
      const gz = Math.max(a[2] - b[3], b[2] - a[3], 0);
      if (Math.hypot(gx, gz) <= 0.02) join(i, j);
      // übereinander: lo unten, hi oben
      const [lo, hi] = a[3] <= b[2] + 0.03 ? [a, b] : b[3] <= a[2] + 0.03 ? [b, a] : [null, null];
      if (!lo) return;
      const x0 = Math.max(lo[0], hi[0]);
      const x1 = Math.min(lo[1], hi[1]);
      const gap = hi[2] - lo[3];
      if (isPost(lo) && isPost(hi) && Math.abs(gap) <= 0.03 && x1 - x0 >= 0.5 * Math.min(lo[1] - lo[0], hi[1] - hi[0])) {
        splices.push({ x0, x1, z: (hi[2] + lo[3]) / 2 });
        join(i, j);
      } else if (!isPost(lo) && !isPost(hi) && gap > 0.02 && gap <= 0.2 && x1 - x0 >= 0.3) {
        couplers.push({ x: x1 - 0.12, za: lo[3], zb: hi[2] });
        if (x1 - x0 > 1.2) couplers.push({ x: x0 + 0.25, za: lo[3], zb: hi[2] });
        join(i, j);
      }
    });
  });
  // Abstützung hinten und Fuss vorn: steht dort nichts auf der Platte, eine Spindel mit Fussplatte
  const grounded = (xa, xb) => boxes.some((b) => b[2] <= 0.005 && b[1] >= xa && b[0] <= xb) || ends.some((e) => e.z <= 0.005 && e.x >= xa && e.x <= xb);
  const under = (x) => {
    // unterstes Profil über x
    let best = -1;
    boxes.forEach((b, j) => {
      if (x >= b[0] - 1e-9 && x <= b[1] + 1e-9 && (best < 0 || b[2] < boxes[best][2])) best = j;
    });
    return best;
  };
  const rear = shp.rear;
  if (rear !== undefined && !grounded(rear - 0.12, rear + 0.12)) {
    const j = under(rear);
    if (j >= 0) {
      feet.push({ x: rear, z: boxes[j][2], w: 0.16 });
      join(j, G);
    }
  }
  const xLim = Math.max(0.3, (rear || 1) * 0.4);
  if (!grounded(-Infinity, xLim)) {
    let j = -1;
    boxes.forEach((b, q) => {
      if (isPost(b) && b[0] < xLim && (j < 0 || b[2] < boxes[j][2])) j = q;
    });
    if (j >= 0) {
      feet.push({ x: (boxes[j][0] + boxes[j][1]) / 2, z: boxes[j][2], w: 0.16 });
      join(j, G);
    }
  }
  // alles am Boden angeschlossen?
  const seen = new Set([G]);
  const todo = [G];
  while (todo.length) for (const n of link[todo.pop()]) if (!seen.has(n)) {
    seen.add(n);
    todo.push(n);
  }
  const loose = [];
  for (let n = 0; n < G; n++) if (!seen.has(n)) loose.push(n < nb ? `box ${n}` : `bar ${n - nb}`);
  return { ends, splices, couplers, feet, loose };
}

// Auflage der Ankerplatte: Der Stab tritt bei (x0, 0) aus der Platte und läuft unter φ nach hinten oben, die
// Ankerplatte sitzt bei t = shape.plate längs des Stabs. Darunter liegt der Ankerriegel (zwei U quer zum Stab), wo
// der Bock dafür Platz lässt. Die Auflagefläche steht senkrecht zum Stab (bei ts, halbe Breite hs); von ihren Rändern
// und der Mitte läuft die Konsole parallel zum Stab zurück bis auf das nächste Profil des Bocks.
//   pts: Umriss der Konsole [m]; tm: Austritt des Stabs aus dem Bock; fixed: Konsole sitzt am Bock
export function anchorSeat(shp, phi, { x0 = 0, waler = false } = {}) {
  const ph = (phi * Math.PI) / 180;
  const u = [Math.cos(ph), Math.sin(ph)];
  const d = [-Math.sin(ph), Math.cos(ph)];
  const t1 = shp.plate;
  const hs = 0.095;
  const WAL = 0.08;
  const P = (t, n = 0) => [x0 + t * u[0] + n * d[0], t * u[1] + n * d[1]];
  // von t = from längs des Stabs zurück bis auf den Bock
  const hit = (n, from) => {
    for (let t = from; t >= -0.3; t -= 0.002) {
      const [x, z] = P(t, n);
      if (z < 0) return null;
      if (insideFrame(shp, x, z)) return t;
    }
    return null;
  };
  const tm = hit(0, t1);
  const withWaler = waler && tm !== null && tm <= t1 - WAL + 0.012;
  const ts = withWaler ? t1 - WAL : t1;
  const leg = (n) => {
    for (const q of [1, 0.75, 0.5, 0.25]) {
      const h = hit(n * q, ts);
      if (h !== null) return [h, n * q];
    }
    return null;
  };
  const a = leg(hs);
  const b = leg(-hs);
  const mid = tm === null ? null : Math.min(tm, ts);
  const pts = [P(ts, hs), P(ts, -hs)];
  if (b) pts.push(P(b[0], b[1]));
  // Mitte nur als Ecke, wenn sie hinter der Geraden zwischen den beiden Fusspunkten liegt (Ecke Stiel/Fussträger);
  // sonst gäbe es eine Kerbe im Keil – die gerade Kante liegt dann im Profil
  const tLine = a && b ? b[0] + ((a[0] - b[0]) * -b[1]) / (a[1] - b[1]) : Infinity;
  if (mid !== null && mid < tLine - 1e-6) pts.push(P(mid, 0));
  if (a) pts.push(P(a[0], a[1]));
  return { t1, ts, tm, hs, waler: withWaler, pts, fixed: mid !== null && !!(a || b), x0 };
}

// ---------- Anker in der Platte ----------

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

// Ankerstab schräg unter φ: Austritt aus der Platte bei (xE, yE), k px/m. Zwei Lagen:
//   under  (unter dem Bock gezeichnet) in der Platte der Anker nach Art (Stab mit Mutter, Schlaufe, Hülse im Mörtel,
//          Spreizhülse), darüber der Stab bis t2 – der Bock verdeckt ihn, wo er durch den Fuss läuft
//   over   (über dem Bock) der Stab im Fuss als verdeckte Kante, ab der Auflage ts sichtbar; Ankerriegel (zwei U
//          quer zum Stab, im Schnitt) zwischen Auflage und Ankerplatte, Ankerplatte bei t1, Flügelmutter
// seat: Auflage aus anchorSeat (ts, waler); ohne seat liegt der Ankerriegel wie bisher unter der Platte.
export function slabAnchor(K, { xE, yE, phi, k, t1, t2, base, waler, seat = null }) {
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
  const ts = seat ? seat.ts : t1;
  const hasWaler = seat ? seat.waler : !!waler;
  let under = '';
  // in der Platte: Bohrloch bzw. Mörtel, dann Hülse oder Stab
  if (a.kind === 'bonded' || a.kind === 'rock' || a.kind === 'dropin') under += box(te - 0.01, 0, 4.2, 'sk-mortar', pal.paper, pal.concreteLine, w.thin + 0.1);
  if (a.kind === 'bonded' || a.kind === 'dropin' || a.kind === 'sleeve') {
    under += box(te, 0, 2.8, 'sk-steel', steel, pal.steelLine);
    if (a.kind === 'sleeve') under += box(te, te + 0.02, 5.5, 'sk-steel-dark', pal.steelLine, pal.steelLine); // Ankerteller
  } else if (a.kind === 'rock') {
    under += `<path class="sk-tie-rod" d="M${P(te)} L${P(0)}" stroke="${pal.react}" stroke-width="${r1(rodW)}"/>`;
    under += box(te, te + Math.min(0.08, a.len * 0.4), 3.6, 'sk-steel', steel, pal.steelLine); // Spreizhülse
  } else {
    under += `<path class="sk-tie-rod" d="M${P(te)} L${P(0)}" stroke="${pal.react}" stroke-width="${r1(rodW)}"/>`;
    if (a.kind === 'loop') {
      // Schlaufe am Ende
      const [cx, cy] = pt(te - 0.035);
      under += `<ellipse class="sk-tie-rod" cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(0.035 * k + 1)}" ry="4" transform="rotate(${r1(-phi)} ${r1(cx)} ${r1(cy)})" fill="none" stroke="${pal.react}" stroke-width="1.6"/>`;
    } else {
      under += box(te, te + 0.015, 3.2, 'sk-steel-dark', pal.steelLine, pal.steelLine); // Mutter am Ende
    }
  }
  // über der Platte: Stab (der Bock deckt ihn im Fuss zu)
  under += `<path class="sk-tie-rod" d="M${P(0)} L${P(t2)}" stroke="${pal.react}" stroke-width="${r1(rodW + 0.2)}"/>`;
  // im Fuss verdeckt, ab der Auflage sichtbar
  let over = '';
  if (ts > 0.01) over += `<path class="sk-anchor-hid" d="M${P(0)} L${P(ts)}" fill="none" stroke="${pal.react}" stroke-width="${r1(Math.max(1, rodW - 0.9))}" stroke-dasharray="3 2.2"/>`;
  over += `<path class="sk-tie-rod" d="M${P(ts)} L${P(t2)}" stroke="${pal.react}" stroke-width="${r1(rodW + 0.2)}"/>`;
  if (hasWaler) {
    // Ankerriegel: zwei U im Schnitt beidseits des Stabs
    const hw = 0.075 * k;
    const g = Math.max(2.4, rodW + 1.2);
    const ta = seat ? ts : t1 - 0.075;
    if (hw - g > 2.5) {
      over += box(ta, t1 - 0.005, hw, 'sk-paper', pal.paper, 'none', 0);
      for (const sg of [-1, 1]) over += `<path class="sk-steel sk-anchor-waler" d="M${P(ta, sg * g)} L${P(t1 - 0.005, sg * g)} L${P(t1 - 0.005, sg * hw)} L${P(ta, sg * hw)} Z" fill="${steel}" stroke="${pal.steelLine}" stroke-width="${w.thin + 0.3}" stroke-linejoin="round"/>`;
    } else {
      over += box(ta, t1 - 0.005, hw, 'sk-steel sk-anchor-waler', steel, pal.steelLine);
    }
  }
  over += box(t1, t1 + 0.02, Math.max(5, 0.06 * k), 'sk-steel sk-anchor-plate', steel, pal.steelLine);
  // Flügelmutter wie am Wandanker (figure-parts.js), Länge etwa 35 mm; der Stab steht mit Gewinde bis t2 darüber
  const sc = clamp((0.035 * k) / NUT_L, 0.9, 1.5);
  over += wingNutSide(K, (tp, n) => pt(t1 + 0.02 + tp / k, n), { sc, stub: (t2 - t1 - 0.02) * k, rod: rodW + 0.2 });
  return { under, over, s: under + over, depth: a.len * Math.sin(ph) * k, kind: a.kind };
}

// ---------- Bock ----------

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
  // Ankerplatte so weit über dem Fussträger, dass die ganze Auflagefläche (halbe Breite 0.095 m, senkrecht zum
  // Stab) frei über dessen Oberkante liegt: darunter ein Keil ohne Kerbe
  const ph = (phi * Math.PI) / 180;
  const plate = (0.17 * fz + 0.095 * Math.cos(ph)) / Math.sin(ph) + 0.02;
  return { boxes, bars, hd: hz, rear: b, plate, rod: plate + 0.1 };
}

// Bock im Schnitt (Ansicht von der Seite): Kästen (Stiel, Aufstockung, Fussträger, Fuss) als Profile mit
// Flanschlinien und Lochreihe, Stäbe (Streben, Spindeln) als Rohre. Jedes Stabende sitzt mit einem Bolzen im Profil
// oder in einem Knotenblech am nächsten Profil; Stiele übereinander sind mit Laschen gestossen, Riegel übereinander
// gekoppelt, vorn und hinten steht der Bock mit Spindel und Fussplatte auf der Platte. seat: Konsole unter der
// Ankerplatte (anchorSeat), liegt hinter den Profilen. PX, PZ: m → px; k px/m.
export function braceShape(K, shp, PX, PZ, k, { seat = null } = {}) {
  const { pal, w } = K;
  const J = braceJoints(shp);
  const fill = K.braceFill;
  const poly = (pts, cls, sw = w.edge) => `<path class="${cls}" d="M${pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' L')} Z" fill="${fill}" stroke="${pal.brace}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  let s = '';
  // Konsole der Ankerplatte: hinter den Profilen, die Auflagefläche als breite Kante
  if (seat && seat.pts.length >= 3) {
    const pp = seat.pts.map(([x, z]) => [PX(x), PZ(z)]);
    s += poly(pp, 'sk-brace-seat');
    s += `<line class="sk-brace-seat-face" x1="${r1(pp[0][0])}" y1="${r1(pp[0][1])}" x2="${r1(pp[1][0])}" y2="${r1(pp[1][1])}" stroke="${pal.brace}" stroke-width="${r1(w.edge + 0.8)}" stroke-linecap="round"/>`;
  }
  for (const [xa, xb, za, zb] of shp.boxes) {
    const y = PZ(zb);
    const h = PZ(za) - y;
    if (h < 0.8) continue;
    const wd = (xb - xa) * k;
    const x = PX(xa);
    s += `<rect class="sk-post" x="${r1(x)}" y="${r1(y)}" width="${r1(wd)}" height="${r1(h)}" fill="${fill}" stroke="${pal.brace}" stroke-width="${w.edge}" stroke-linejoin="round"/>`;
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
  // Spindel mit Fussplatte bis auf die Platte
  for (const ft of J.feet) {
    const cx = PX(ft.x);
    const yb = PZ(0);
    const ph = Math.max(2, 0.015 * k);
    const hw = Math.max(4.5, (ft.w / 2) * k);
    const ya = PZ(ft.z);
    if (yb - ph - ya > 0.3) {
      const sw = clamp(0.05 * k, 2.4, 5);
      s += `<rect class="sk-brace-spindle" x="${r1(cx - sw / 2)}" y="${r1(ya)}" width="${r1(sw)}" height="${r1(yb - ph - ya)}" fill="${fill}" stroke="${pal.brace}" stroke-width="${w.thin + 0.3}"/>`;
      // Gewinde: Gänge leicht schräg (Steigung), darüber die Stellmutter mit Knebel knapp unter dem Riegel
      let d = '';
      for (let y = ya + 2; y < yb - ph - 1.6; y += 2.2) d += `M${r1(cx - sw / 2)},${r1(y)} l${r1(sw)},0.9`;
      if (d) s += K.path(d, { stroke: pal.brace, width: w.thin, cls: 'sk-brace-line' });
      if (yb - ph - ya > 7) {
        const nh = Math.min(3.2, (yb - ph - ya) * 0.35);
        s += K.path(`M${r1(cx - sw / 2 - 3.2)},${r1(ya + nh / 2)} H${r1(cx + sw / 2 + 3.2)}`, { stroke: pal.brace, width: 1.3, cap: 'round', cls: 'sk-brace-line sk-nut-handle' });
        s += `<rect class="sk-brace-spindle sk-brace-nut" x="${r1(cx - sw / 2 - 1.3)}" y="${r1(ya)}" width="${r1(sw + 2.6)}" height="${r1(nh)}" rx="0.6" fill="${fill}" stroke="${pal.brace}" stroke-width="${w.thin + 0.4}"/>`;
      }
    }
    s += `<rect class="sk-brace-footplate" x="${r1(cx - hw)}" y="${r1(yb - ph)}" width="${r1(2 * hw)}" height="${r1(ph)}" fill="${fill}" stroke="${pal.brace}" stroke-width="${w.edge}" stroke-linejoin="round"/>`;
  }
  // Koppelstück zwischen zwei Riegeln übereinander
  for (const c of J.couplers) {
    const cx = PX(c.x);
    const hw = Math.max(2.5, 0.04 * k);
    const ya = PZ(c.zb) - 2.5;
    const yb = PZ(c.za) + 2.5;
    s += `<rect class="sk-brace-coupler" x="${r1(cx - hw)}" y="${r1(ya)}" width="${r1(2 * hw)}" height="${r1(yb - ya)}" fill="${fill}" stroke="${pal.brace}" stroke-width="${w.edge}" stroke-linejoin="round"/>`;
    s += K.bolt(cx, ya + 1.7, 1.05, pal.brace, 'sk-bolt-brace') + K.bolt(cx, yb - 1.7, 1.05, pal.brace, 'sk-bolt-brace');
  }
  const wpOf = (bw) => Math.max(3.4, bw * k);
  for (const [x1, z1, x2, z2, bw] of shp.bars) {
    const wp = wpOf(bw);
    const d = `x1="${r1(PX(x1))}" y1="${r1(PZ(z1))}" x2="${r1(PX(x2))}" y2="${r1(PZ(z2))}"`;
    s += `<line class="sk-brace-out" ${d} stroke="${pal.brace}" stroke-width="${r1(wp)}" stroke-linecap="round"/>`;
    s += `<line class="sk-brace-in" ${d} stroke="${fill}" stroke-width="${r1(Math.max(1, wp - 2 * w.edge))}" stroke-linecap="round"/>`;
    // Mittellinie (Systemlinie des Stabs)
    if (wp >= 6) s += `<line class="sk-brace-axis" ${d} stroke="${pal.brace}" stroke-width="${w.thin}" stroke-dasharray="${K.lw.axis}" stroke-opacity="0.75"/>`;
  }
  // Stoss der Stiele: Lasche über die Fuge, je Seite ein Bolzen
  for (const sp of J.splices) {
    const xa = PX(sp.x0);
    const wd = (sp.x1 - sp.x0) * k;
    const o = wd >= 7 ? 1.4 : 0;
    const hh = clamp(0.14 * k, 6, 16);
    const y = PZ(sp.z);
    s += `<rect class="sk-brace-splice" x="${r1(xa + o)}" y="${r1(y - hh)}" width="${r1(wd - 2 * o)}" height="${r1(2 * hh)}" fill="${fill}" stroke="${pal.brace}" stroke-width="${w.edge}" stroke-linejoin="round"/>`;
    s += K.line(xa + o, y, xa + wd - o, y, pal.brace, w.thin, { cls: 'sk-brace-line' });
    for (const dy of [-hh * 0.55, hh * 0.55]) s += K.bolt(xa + wd / 2, y + dy, 1.35, pal.brace, 'sk-bolt-brace');
  }
  // Knotenblech: Lasche am Profil, die das Stabende mit dem Bolzen fasst
  for (const e of J.ends) {
    if (e.on !== 'gusset') continue;
    const wp = wpOf(shp.bars[e.bar][4]);
    const Pp = [PX(e.x), PZ(e.z)];
    const Q = [PX(e.q[0]), PZ(e.q[1])];
    let n = [Pp[0] - Q[0], Pp[1] - Q[1]];
    const len = Math.hypot(n[0], n[1]);
    if (len < 0.5) {
      // Bolzen auf der Kante: Blech in Richtung des Stabs
      const o = shp.bars[e.bar];
      const far = e.end === 0 ? [PX(o[2]), PZ(o[3])] : [PX(o[0]), PZ(o[1])];
      n = [far[0] - Pp[0], far[1] - Pp[1]];
    }
    const nl = Math.hypot(n[0], n[1]) || 1;
    n = [n[0] / nl, n[1] / nl];
    const t = [-n[1], n[0]];
    const rt = wp / 2 + 1.8;
    const g = rt + Math.min(len * 0.45, 3 * rt);
    let b0 = [Q[0] - t[0] * g - n[0], Q[1] - t[1] * g - n[1]];
    let b1 = [Q[0] + t[0] * g - n[0], Q[1] + t[1] * g - n[1]];
    if (e.kind === 'box') {
      // Fuss des Blechs bleibt auf dem Profil
      const b = shp.boxes[e.ref];
      const cl = (p) => [clamp(p[0], PX(b[0]), PX(b[1])), clamp(p[1], PZ(b[3]), PZ(b[2]))];
      b0 = cl(b0);
      b1 = cl(b1);
    }
    const pts = [b0];
    for (let i = 0; i <= 8; i++) {
      const a = (Math.PI * i) / 8;
      pts.push([Pp[0] + rt * (-Math.cos(a) * t[0] + Math.sin(a) * n[0]), Pp[1] + rt * (-Math.cos(a) * t[1] + Math.sin(a) * n[1])]);
    }
    pts.push(b1);
    s += poly(pts, 'sk-brace-gusset');
  }
  for (const e of J.ends) {
    if (e.on === 'ground') continue;
    s += K.circle(PX(e.x), PZ(e.z), 2.2, { fill: pal.paper, stroke: pal.brace, width: w.edge, cls: 'sk-pin' });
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
