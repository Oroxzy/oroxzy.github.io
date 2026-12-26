// Skizzen von Eisenlister Web: SVG-Strings ohne DOM (in Node testbar).
//
// geometry()    Stabachse mit Bögen (mm, y nach oben) aus der Schenkelliste – wie BenderPro
//               (MakeSkizzeRebarSegmentsSVG): Gerade = Aussenmass minus Anschnitte, Bogen um den Achsradius.
// editorSvg()   grosse Skizze im Editor: Stab massstäblich mit Ø, Masslinien mit den Schenkelmassen in cm,
//               Winkel ≠ 90°/180°, Griffe zum Ziehen (data-drag), Markierung von Schenkeln mit Warnung,
//               auf Wunsch die Biegerolle.
// compactSvg()  kleine Skizze für Liste, Druck, Excel und Formkacheln: feste Box, lange Schenkel gestaucht,
//               Beschriftung in cm (nicht mm wie in BenderPro), jedes Mass nur einmal.
// Farben stehen als Attribute im SVG (Export, Druck, Excel); Klassen erlauben Anpassungen im Dark Mode.
import { cleanLegs, rollDiameter, legRoll, rollLabel, rollFormLabel, isCustomRoll, rollNorm } from './rebar-core.js';

const r1 = (v) => Math.round(v * 10) / 10;
const DEG = Math.PI / 180;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const COLORS = { bar: '#4b5563', label: '#1f2933', angle: '#9a3412', bad: '#dc2626', sel: '#2563eb' };

// Betonstahl wie frisch aus dem Werk (Rippenstahl B500B): stahlgrauer Rundstab mit plastischem Glanz, sichelförmigen
// Querrippen in zwei Reihen, einer Längsrippe als Grat und gesägten Stabenden. Alles aus gewöhnlichen Linien und
// Flächen, ohne <defs>, Filter oder Verläufe – darum beliebig oft auf einer Seite verwendbar und schnell beim Ziehen.
//
// Aufbau (von unten nach oben):
//   1. Pfad class="bar": die Stabachse in der dunklen Kantenfarbe (volle Breite, ohne die beiden Stirnflächen).
//   2. Gruppe class="steel" (pointer-events="none", fängt also keine Klicks ab). Der Stab ist darin in Stücke
//      geteilt (Trennung mitten in jedem längeren geraden Abschnitt); spätere Stücke liegen über früheren, damit
//      ein Haken sauber ÜBER dem Schenkel liegt, den er kreuzt, und einen Schatten darauf wirft. Je Stück:
//      • Schlagschatten: mehrere immer schmalere, fast durchsichtige Linien mit runden Enden – weich, folgt der
//        Stabform und endet vor dem Stabende.
//      • Schattierung quer zum Stab als ineinander liegende Bänder (etwa eines je 1.3 px Breite, höchstens 34),
//        deren Mitte zur Lichtseite (oben links) versetzt ist – Parallelkurven der Achse, der Versatz hängt an jedem
//        Punkt von der Stabrichtung ab, darum wandert der Glanz in den Bögen richtig mit. Dazu Glanzlinie,
//        Gegenlicht und (ab 16 px) zwei feine Walzspuren.
//      • Rippen: ab 11 px gefüllte Sicheln (Schattenflanke, Rücken, Lichtflanke – die Lichtflanke in drei Stufen
//        je nach Lage zum Licht), darunter einfache schräge Striche mit Licht- und Schattenkante.
//      • Längsrippe: Schattenkante, Rücken, schmale Lichtkante.
//      • Stirnflächen an beiden Enden: schmale Ellipse (dunkle Schnittkante, gesägte Fläche, Schimmer, helle Kante
//        zum Mantel). Ihr Scheitel ist das Ende der Achse – der Stab wird nicht länger als sein Mass.
// Erst ab 6 px Stabbreite – darunter nur die graue Linie.
export const STEEL = {
  edge: '#2a3038',
  // Farbverlauf quer zum Stab, von der dunklen Kante (0) bis zum Glanzstreifen (1)
  ramp: ['#2a3038', '#414952', '#59616c', '#727b86', '#8c95a0', '#a8b0ba', '#c6ccd3', '#e8ebee'],
  glint: '#ffffff',
  bounce: '#8a94a0',
  ribDark: '#12161b',
  ribLight: '#f3f5f7',
  shadow: '#0f172a',
};

const hex2 = (v) => Math.round(v).toString(16).padStart(2, '0');
// Farbe des Verlaufs an der Stelle f (0 … 1)
function rampColor(f) {
  const stops = STEEL.ramp;
  const x = Math.min(1, Math.max(0, f)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const t = x - i;
  const ch = (c, k) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16);
  return '#' + [0, 1, 2].map((k) => hex2(ch(stops[i], k) + (ch(stops[i + 1], k) - ch(stops[i], k)) * t)).join('');
}

// Richtung zum Licht in Bildschirmkoordinaten (y nach unten): oben links
const LIGHT = { x: -0.6, y: -0.8 };

// points: Stabachse in px
export function steelBar(points, width, opts = null) {
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${r1(p.x)} ${r1(p.y)}`).join('');
  const w = r1(width);
  // Achse ohne doppelte Punkte (Schenkel ohne gerades Stück) und ohne ungültige Werte
  const pts = [];
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 0.05) pts.push({ x: p.x, y: p.y });
  }
  if (!(width >= 6) || pts.length < 2) return `<path class="bar" d="${d}" fill="none" stroke="${COLORS.bar}" stroke-width="${w}" stroke-linejoin="round"/>`;

  // Bogenlänge und Normalen (links der Laufrichtung); an den Punkten gemittelt, damit Parallelkurven glatt bleiben
  const n = pts.length;
  const cum = [0];
  const segN = [];
  for (let i = 1; i < n; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cum.push(cum[i - 1] + len);
    segN.push({ x: -(pts[i].y - pts[i - 1].y) / len, y: (pts[i].x - pts[i - 1].x) / len });
  }
  const total = cum[n - 1];
  const unit = (x, y, fallback) => {
    const len = Math.hypot(x, y);
    return len > 1e-6 ? { x: x / len, y: y / len } : fallback;
  };
  const vN = pts.map((_, i) => {
    const a = segN[Math.max(0, i - 1)];
    const b = segN[Math.min(n - 2, i)];
    return unit(a.x + b.x, a.y + b.y, a);
  });
  // Punkt der Achse bei Bogenlänge s, mit Normale
  const at = (s) => {
    const t = Math.min(total, Math.max(0, s));
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < t) lo = mid + 1; else hi = mid;
    }
    const f = (t - cum[lo]) / (cum[lo + 1] - cum[lo]);
    const nn = unit(vN[lo].x + (vN[lo + 1].x - vN[lo].x) * f, vN[lo].y + (vN[lo + 1].y - vN[lo].y) * f, segN[lo]);
    return { x: pts[lo].x + (pts[lo + 1].x - pts[lo].x) * f, y: pts[lo].y + (pts[lo + 1].y - pts[lo].y) * f, nx: nn.x, ny: nn.y };
  };
  // Teilstück der Achse zwischen zwei Bogenlängen
  const sub = (sa, sb) => {
    const list = [at(sa)];
    for (let i = 0; i < n; i++) if (cum[i] > sa + 0.05 && cum[i] < sb - 0.05) list.push({ x: pts[i].x, y: pts[i].y, nx: vN[i].x, ny: vN[i].y });
    list.push(at(sb));
    return list;
  };
  // Parallelkurve: Versatz quer zum Stab = Stabbreite × (kLight × Lichtanteil der Normale + kFix), dazu dx/dy im Bild
  const curve = (list, kLight, kFix = 0, dx = 0, dy = 0) => list.map((q, i) => {
    const o = width * (kLight * (q.nx * LIGHT.x + q.ny * LIGHT.y) + kFix);
    return `${i ? 'L' : 'M'}${r1(q.x + q.nx * o + dx)} ${r1(q.y + q.ny * o + dy)}`;
  }).join('');
  const line = (dd, color, sw, extra = '') => `<path d="${dd}" fill="none" stroke="${color}" stroke-width="${r1(sw)}" stroke-linejoin="round"${extra}/>`;

  // Stirnflächen: Der Stab endet wie gesägt in einer leicht gewölbten Stirnfläche (schmale Ellipse). Sie liegt
  // INNERHALB der Stablänge – ihr Scheitel ist das Ende der Achse (= Ende des Masses); Körper, Rippen und Schatten
  // hören um ihre Tiefe capE früher auf.
  const capE = Math.min(total * 0.2, Math.max(1, width * 0.14));
  const sA = capE;
  const sB = total - capE;
  // Polygon mit relativen Koordinaten (kürzer als absolute)
  const poly = (list) => {
    let px = r1(list[0].x);
    let py = r1(list[0].y);
    let s = `M${px} ${py}`;
    for (let i = 1; i < list.length; i++) {
      const x = r1(list[i].x);
      const y = r1(list[i].y);
      s += `l${r1(x - px)} ${r1(y - py)}`;
      px = x;
      py = y;
    }
    return `${s}z`;
  };
  // Punkt im Stab: Bogenlänge s, Lage quer u (−1 … 1, positiv = links der Laufrichtung), dazu Versatz im Bild
  const spot = (s, u, dx = 0, dy = 0) => {
    const q = at(s);
    return { x: q.x + q.nx * u * width / 2 + dx, y: q.y + q.ny * u * width / 2 + dy, lit: u * (q.nx * LIGHT.x + q.ny * LIGHT.y) };
  };

  // Trennstellen: Mitte jedes längeren geraden Abschnitts (nur wenn der Stab überhaupt gebogen ist)
  const cuts = [0];
  if (n > 2) for (let i = 1; i < n; i++) if (cum[i] - cum[i - 1] > 2.5 * width) cuts.push((cum[i] + cum[i - 1]) / 2);
  cuts.push(total);
  // opts.cuts: zusätzliche Trennstellen (Bogenlänge in px) – was dort beginnt, liegt über allem davor
  if (opts && opts.cuts) {
    for (const s of opts.cuts) if (Number.isFinite(s) && cuts.every((c) => Math.abs(c - s) > 2)) cuts.push(s);
    cuts.sort((p, q) => p - q);
  }
  // opts.pre: [{ s, svg }] – wird unmittelbar vor dem Stück gezeichnet, in dem s liegt (z. B. eine helle Fuge)
  const pre = opts && opts.pre ? opts.pre.slice().sort((p, q) => p.s - q.s) : [];

  const thick = width >= 10;
  const full = width >= 11; // sichelförmige Rippen als Flächen; darunter einfache Striche
  const period = Math.max(4.5, width * (full ? 0.64 : 0.66));
  const U0 = 0.34; // Lage der Längsrippe quer zum Stab (−1 … 1)
  const steps = width >= 28 ? 6 : width >= 20 ? 5 : width >= 14 ? 4 : width >= 10 ? 3 : 2;
  // --- einfache Rippen (dünner Stab): schräge Striche in ein bis zwei Reihen ---
  const reach = width * 0.3; // grösste Verschiebung längs des Stabs (Schräge)
  const rows = thick ? [{ ua: -0.8, ub: U0 - 0.13, phase: 0.5 }, { ua: U0 + 0.13, ub: 0.8, phase: 0 }] : [{ ua: -0.74, ub: 0.74, phase: 0.5 }];
  const ribW = Math.max(1, period * (thick ? 0.26 : 0.34));
  const lift = Math.max(0.35, ribW * 0.3); // Versatz von Licht- und Schattenkante
  const skew = (u) => reach * Math.asin(u) / (Math.PI / 2);
  const rib = (c, row, dx, dy) => {
    let s = '';
    for (let k = 0; k <= steps; k++) {
      const u = row.ua + (row.ub - row.ua) * k / steps;
      const q = spot(c + skew(u), u, dx, dy);
      s += `${k ? 'L' : 'M'}${r1(q.x)} ${r1(q.y)}`;
    }
    return s;
  };
  // --- Sichelrippen (dicker Stab) wie bei B500B: Zwei Reihen setzen versetzt an der Längsrippe an (dort spitz),
  // laufen schräg nach hinten um den Stab (Schraubenlinie: quer sin θ, längs proportional zu θ – darum gekrümmt),
  // sind in der Mitte am breitesten und verjüngen sich zum Rand hin, wo sie hinter dem Stab verschwinden. ---
  const thL = Math.asin(U0);
  const thGap = 0.07;
  const thEdge = Math.asin(0.975);
  const fullRows = [{ dir: -1, phase: 0 }, { dir: 1, phase: 0.5 }].map((row) => {
    const th0 = thL + row.dir * thGap;
    const th1 = row.dir * thEdge;
    const pts = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const th = th0 + (th1 - th0) * t;
      pts.push({ u: Math.sin(th), ds: -width * 0.46 * Math.abs(th - thL) / (Math.PI / 2), a: Math.sin(Math.PI * 0.84 * t) ** 0.85 * (row.dir > 0 ? 0.7 : 1), f: Math.cos(th) ** 1.5 });
    }
    return { ...row, pts, trail: -pts[steps].ds };
  });
  const aMax = period * 0.21; // halbe Breite der Rippe an der dicksten Stelle (längs des Stabs)
  const emb = Math.max(0.45, aMax * 0.42); // Versatz der Licht- und Schattenflanke
  // Fläche einer Rippe zwischen den Stützstellen k1 … k2: scale = Anteil der Breite, dx/dy = Versatz im Bild
  const crescent = (c, row, k1, k2, scale, dx, dy) => {
    const list = [];
    // der Versatz schrumpft zum Rand hin (Verkürzung am Zylinder) – nichts ragt über die Stabkante hinaus
    for (let k = k1; k <= k2; k++) list.push(spot(c + row.pts[k].ds + row.pts[k].a * aMax * scale, row.pts[k].u, dx * row.pts[k].f, dy * row.pts[k].f));
    for (let k = k2; k >= k1; k--) if (row.pts[k].a > 0) list.push(spot(c + row.pts[k].ds - row.pts[k].a * aMax * scale, row.pts[k].u, dx * row.pts[k].f, dy * row.pts[k].f));
    return poly(list);
  };

  // Anzahl Bänder an die Breite gekoppelt (etwa eines je 1.3 px Stabbreite, d. h. Stufen von gut einem halben
  // Pixel je Seite): keine sichtbaren Streifen, auch nicht in der Nahansicht
  const bandCount = Math.min(34, Math.max(4, Math.round(width / 1.3)));
  const sx = -LIGHT.x * width * 0.14 + 0.5;
  const sy = -LIGHT.y * width * 0.14 + 0.7;
  const out = [];
  // Stirnfläche bei Bogenlänge s (Mitte der Ellipse), sign = +1 am Ende, −1 am Anfang des Stabs
  const cap = (s, sign) => {
    const q = at(s);
    const dir = { x: q.ny * sign, y: -q.nx * sign }; // nach aussen (weg vom Stab)
    const deg = r1(Math.atan2(dir.y, dir.x) / DEG);
    const face = Math.min(1, Math.max(0, 0.5 + 0.5 * (dir.x * LIGHT.x + dir.y * LIGHT.y))); // Stirn zum Licht?
    const el = (rx, ry, ox, fill, extra = '') => `<ellipse cx="${r1(q.x + dir.x * ox)}" cy="${r1(q.y + dir.y * ox)}" rx="${r1(rx)}" ry="${r1(ry)}" transform="rotate(${deg} ${r1(q.x + dir.x * ox)} ${r1(q.y + dir.y * ox)})" fill="${fill}"${extra}/>`;
    // dunkler Rand (Schnittkante), gesägte Fläche, darauf ein heller Schimmer zur Lichtseite
    let s2 = el(capE, width / 2, 0, STEEL.edge);
    const rim = Math.max(0.5, width * 0.035);
    s2 += el(Math.max(0.3, capE - rim), width / 2 - rim, 0, rampColor(0.2 + 0.42 * face));
    if (width >= 9) {
      const ll = q.nx * LIGHT.x + q.ny * LIGHT.y;
      s2 += `<ellipse cx="${r1(q.x + q.nx * ll * width * 0.13)}" cy="${r1(q.y + q.ny * ll * width * 0.13)}" rx="${r1(Math.max(0.3, capE * 0.5))}" ry="${r1(width * 0.3)}" transform="rotate(${deg} ${r1(q.x + q.nx * ll * width * 0.13)} ${r1(q.y + q.ny * ll * width * 0.13)})" fill="${rampColor(0.42 + 0.45 * face)}" fill-opacity="0.7"/>`;
      // Kante zwischen Mantel und Stirnfläche fängt das Licht (innere Hälfte der Ellipse)
      let edge = '';
      for (let k = 0; k <= 8; k++) {
        const phi = (-90 + 180 * k / 8) * DEG;
        const ex = q.x - dir.x * Math.cos(phi) * (capE - rim * 0.5) + q.nx * Math.sin(phi) * (width / 2 - rim * 0.5);
        const ey = q.y - dir.y * Math.cos(phi) * (capE - rim * 0.5) + q.ny * Math.sin(phi) * (width / 2 - rim * 0.5);
        edge += `${k ? 'L' : 'M'}${r1(ex)} ${r1(ey)}`;
      }
      s2 += `<path d="${edge}" fill="none" stroke="${STEEL.ribLight}" stroke-opacity="${r1(0.25 + 0.4 * (1 - face))}" stroke-width="${r1(Math.max(0.5, width * 0.03))}"/>`;
    }
    return s2;
  };
  for (let c = 0; c < cuts.length - 1; c++) {
    const last = c === cuts.length - 2;
    const s0 = Math.max(cuts[c], sA);
    const s1 = Math.min(cuts[c + 1], sB);
    while (pre.length && (last || pre[0].s < cuts[c + 1] - 0.01)) out.push(pre.shift().svg);
    const piece = sub(s0, last ? s1 : s1 + 1);
    // Schlagschatten: weich (mehrere immer schmalere, fast durchsichtige Linien), folgt der Stabform. Er beginnt etwas
    // nach der Trennstelle (fällt nicht auf das eigene Vorgängerstück). An den Stabenden hören die breiten Linien
    // früher auf als die schmalen: Der Schatten läuft weich aus und ragt nicht hinter dem Ende hervor.
    const layers = full ? [[1.26, 0.018], [1.18, 0.022], [1.1, 0.026], [1.02, 0.03], [0.94, 0.034], [0.86, 0.04], [0.76, 0.05]] : [[1.2, 0.05], [0.88, 0.09]];
    for (const [f, op] of layers) {
      const trim = width * (0.22 + 1.1 * (f - 0.76));
      const shA = c ? s0 + 0.5 * width : sA + trim;
      const shB = last ? sB - trim : s1 + 0.5 * width;
      if (shB > shA + 1) out.push(line(curve(sub(shA, shB), 0, 0, sx, sy), STEEL.shadow, width * f, ` stroke-opacity="${op}"`));
    }
    // Rundstab: dunkle Kante, dann immer hellere Bänder zur Lichtseite hin
    out.push(line(curve(piece, 0), STEEL.edge, width));
    for (let k = 1; k <= bandCount; k++) {
      const f = k / bandCount;
      out.push(line(curve(piece, 0.225 * f ** 0.85), rampColor(f), width * (0.96 - 0.87 * f)));
    }
    // Glanzlinie (auch beim dünnen Stab, dort etwas zarter)
    out.push(line(curve(piece, 0.235), STEEL.glint, Math.max(0.6, width * 0.035), ` stroke-opacity="${thick ? 0.9 : 0.7}"`));
    if (thick) {
      // Gegenlicht vom Boden auf der Schattenseite
      out.push(line(curve(piece, -0.37), STEEL.bounce, Math.max(0.6, width * 0.05), ' stroke-opacity="0.55"'));
    }
    if (width >= 16) {
      // feine Walzspuren: zwei kaum sichtbare Längsstreifen
      out.push(line(curve(piece, 0.05, -0.2), STEEL.ribDark, Math.max(0.5, width * 0.02), ' stroke-opacity="0.13"'));
      out.push(line(curve(piece, 0.1, 0.36), STEEL.ribLight, Math.max(0.5, width * 0.018), ' stroke-opacity="0.16"'));
    }
    const lw = Math.max(0.9, width * (full ? 0.06 : 0.075));
    if (full) {
      // Rippen dieses Stücks (eine Rippe gehört zum Stück, in dem ihr Ansatz an der Längsrippe liegt)
      const mar = aMax + width * 0.07;
      let dark = '';
      let body = '';
      const light = ['', '', ''];
      for (const row of fullRows) {
        for (let j = 0; ; j++) {
          const pos = (j + row.phase) * period;
          if (pos > sB - mar || (!last && pos >= s1)) break;
          if (pos - row.trail < sA + mar || pos < s0) continue;
          dark += crescent(pos, row, 0, steps, 1.12, -LIGHT.x * emb, -LIGHT.y * emb);
          body += crescent(pos, row, 0, steps, 0.8, 0, 0);
          // Lichtflanke: zur Lichtseite des Stabs kräftig, zur Schattenseite schwach (in bis zu drei Stufen)
          let k1 = 0;
          let b1 = -1;
          for (let k = 0; k <= steps; k++) {
            let b = -1;
            if (k < steps) {
              const m = spot(pos + (row.pts[k].ds + row.pts[k + 1].ds) / 2, (row.pts[k].u + row.pts[k + 1].u) / 2);
              b = m.lit > 0.2 ? 0 : m.lit > -0.22 ? 1 : 2;
            }
            if (b !== b1) {
              if (b1 >= 0) light[b1] += crescent(pos, row, k1, k, 0.62, LIGHT.x * emb * 0.85, LIGHT.y * emb * 0.85);
              k1 = k;
              b1 = b;
            }
          }
        }
      }
      if (dark) {
        out.push(`<path class="ribs" d="${dark}" fill="${STEEL.ribDark}" fill-opacity="0.5"/>`);
        out.push(`<path d="${body}" fill="${STEEL.ramp[3]}" fill-opacity="0.5"/>`);
        [0.8, 0.5, 0.22].forEach((op, b) => { if (light[b]) out.push(`<path d="${light[b]}" fill="${STEEL.ribLight}" fill-opacity="${op}"/>`); });
      }
      // Längsrippe: schmaler Grat mit Schattenkante (vom Licht weg), Rücken und Lichtkante
      out.push(line(curve(piece, 0, U0 / 2, -LIGHT.x * lw * 0.55, -LIGHT.y * lw * 0.55), STEEL.ribDark, lw * 1.25, ' stroke-opacity="0.5"'));
      out.push(line(curve(piece, 0, U0 / 2), STEEL.ramp[4], lw * 0.9, ' stroke-opacity="0.85"'));
      out.push(line(curve(piece, 0, U0 / 2, LIGHT.x * lw * 0.28, LIGHT.y * lw * 0.28), STEEL.ribLight, lw * 0.4, ' stroke-opacity="0.75"'));
    } else {
      let dark = '';
      let light = '';
      for (const row of rows) {
        for (let j = 0; ; j++) {
          const pos = (j + row.phase) * period;
          const tail = pos + reach;
          if (tail > sB - ribW * 0.6 || (!last && tail > s1)) break;
          if (pos - reach < sA + ribW * 0.6 || tail <= s0) continue;
          dark += rib(pos, row, -LIGHT.x * lift, -LIGHT.y * lift);
          light += rib(pos, row, LIGHT.x * lift * 0.9, LIGHT.y * lift * 0.9);
        }
      }
      if (thick) {
        out.push(line(curve(piece, 0, U0 / 2, -LIGHT.x * lw * 0.45, -LIGHT.y * lw * 0.45), STEEL.ribDark, lw * 1.3, ' stroke-opacity="0.5"'));
        out.push(line(curve(piece, 0, U0 / 2, LIGHT.x * lw * 0.2, LIGHT.y * lw * 0.2), STEEL.ribLight, lw * 0.8, ' stroke-opacity="0.6"'));
      }
      if (dark) {
        out.push(`<path class="ribs" d="${dark}" fill="none" stroke="${STEEL.ribDark}" stroke-opacity="0.5" stroke-width="${r1(ribW)}" stroke-linecap="round" stroke-linejoin="round"/>`);
        out.push(`<path d="${light}" fill="none" stroke="${STEEL.ribLight}" stroke-opacity="0.7" stroke-width="${r1(Math.max(0.7, ribW * 0.38))}" stroke-linecap="round" stroke-linejoin="round"/>`);
      }
    }
    if (c === 0) out.push(cap(sA, -1));
    if (last) out.push(cap(sB, 1));
  }
  // Grundlinie: die Stabachse ohne die beiden Stirnflächen (sonst stünden an den Enden eckige Kanten vor)
  const dBody = sub(sA, sB).map((q, i) => `${i ? 'L' : 'M'}${r1(q.x)} ${r1(q.y)}`).join('');
  return `<path class="bar" d="${dBody}" fill="none" stroke="${STEEL.edge}" stroke-width="${w}" stroke-linejoin="round"/><g class="steel" pointer-events="none">${out.join('')}</g>`;
}

// Masszahl in cm (ganze cm ohne Dezimalen, sonst eine Dezimale)
export function cmText(mm) {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function setback(A, rOut) {
  const a = Math.abs(A);
  if (a < 1e-6) return 0;
  return a <= 90 ? rOut * Math.tan((a * DEG) / 2) : rOut;
}

// Geometrie der Stabachse. drawLen(L, i) erlaubt gestauchte Darstellung (kompakte Skizze).
export function geometry(schenkel, ds = 10, rolle = 'd3', { drawLen = (L) => L, rotate = null } = {}) {
  const legs = cleanLegs(schenkel);
  const d = ds > 0 ? ds : 10;
  const rIn = rollDiameter(d, rolle) / 2;
  const rAx = rIn + d / 2; // Achsradius der Rolle der Position
  // Radien je Biegung: eigene Rolle der Biegung (R am Schenkel davor) oder die der Position
  const rollAt = legs.map((s) => legRoll(s, rolle));
  const rAxAt = rollAt.map((r) => rollDiameter(d, r) / 2 + d / 2);
  const rOutAt = rAxAt.map((r) => r + d / 2);
  const path = [];
  const legInfo = [];
  const bendInfo = [];
  let x = 0;
  let y = 0;
  let h = 0; // Richtung in Grad, 0 = nach rechts, y nach oben
  let corner = { x, y };
  path.push({ x, y });
  legs.forEach((s, i) => {
    const L = drawLen(s.L, i);
    const tb = i > 0 ? setback(legs[i - 1].A, rOutAt[i - 1]) : 0;
    const ta = i < legs.length - 1 ? setback(s.A, rOutAt[i]) : 0;
    const straight = Math.max(0, L - tb - ta);
    const dir = { x: Math.cos(h * DEG), y: Math.sin(h * DEG) };
    const a = { x, y };
    const ia = path.length - 1;
    x += dir.x * straight;
    y += dir.y * straight;
    path.push({ x, y });
    const ib = path.length - 1;
    const b = { x, y };
    const start = corner;
    let end = b;
    if (i < legs.length - 1 && Math.abs(s.A) >= 0.5) {
      const A = s.A;
      const rA = rAxAt[i];
      const tc = Math.abs(A) <= 90 ? rA * Math.tan((Math.abs(A) * DEG) / 2) : rA;
      end = { x: b.x + dir.x * tc, y: b.y + dir.y * tc };
      const n = A > 0 ? { x: Math.sin(h * DEG), y: -Math.cos(h * DEG) } : { x: -Math.sin(h * DEG), y: Math.cos(h * DEG) };
      const c = { x: x + n.x * rA, y: y + n.y * rA };
      const vx = x - c.x;
      const vy = y - c.y;
      const steps = Math.max(4, Math.ceil(Math.abs(A) / 5));
      let mid = null;
      for (let k = 1; k <= steps; k++) {
        const phi = (-A * k / steps) * DEG;
        const px = c.x + vx * Math.cos(phi) - vy * Math.sin(phi);
        const py = c.y + vx * Math.sin(phi) + vy * Math.cos(phi);
        path.push({ x: px, y: py });
        if (k === Math.round(steps / 2)) mid = { x: px, y: py };
      }
      x = path[path.length - 1].x;
      y = path[path.length - 1].y;
      bendInfo.push({ i, A, c, mid, corner: end, ia: ib, ib: path.length - 1, rAx: rA, roll: rollAt[i] });
      h -= A;
    } else if (i < legs.length - 1) {
      h -= s.A;
    }
    legInfo.push({ i, L: s.L, a, b, dir, start, end, mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, ia, ib });
    corner = end;
  });
  // Ausrichtung: Der erste Schenkel liegt waagrecht – ist er ein Haken (kürzer als der nächste, Biegung über 90°,
  // z. B. beim Bügel), dann der zweite. Die Regel hängt nicht von den übrigen Winkeln ab: Wer einen Winkel ändert,
  // sieht genau diesen Winkel sich bewegen, und die Skizze kippt danach nicht. rotate (Grad) setzt sie fest.
  const bboxOf = (pts) => {
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    return { minX, maxX, minY, maxY };
  };
  const turn = (deg) => {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    return (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
  };
  let rotation = Number.isFinite(rotate) ? rotate : 0;
  if (!Number.isFinite(rotate) && legInfo.length > 1) {
    const startHook = Math.abs(legs[0].A) > 90 + 1e-6 && legs[0].L < legs[1].L;
    const ref = legInfo[startHook ? 1 : 0];
    rotation = Math.round((-Math.atan2(ref.dir.y, ref.dir.x) / DEG) * 1e6) / 1e6;
  }
  if (Math.abs(rotation) > 1e-9) {
    const r = turn(rotation);
    path.splice(0, path.length, ...path.map(r));
    for (const leg of legInfo) Object.assign(leg, { a: r(leg.a), b: r(leg.b), dir: r(leg.dir), start: r(leg.start), end: r(leg.end), mid: r(leg.mid) });
    for (const bend of bendInfo) Object.assign(bend, { c: r(bend.c), mid: r(bend.mid), corner: r(bend.corner) });
  }
  const b = bboxOf(path);
  const pad = d / 2;
  return { path, legs: legInfo, bends: bendInfo, ds: d, rAx, rotation, bbox: { minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad } };
}

// Abbildung mm → px (y gespiegelt), passend in die Box
export function fitView(bbox, width, height, pad, padY = pad) {
  const w = Math.max(1, bbox.maxX - bbox.minX);
  const h = Math.max(1, bbox.maxY - bbox.minY);
  const k = Math.min((width - 2 * pad) / w, (height - 2 * padY) / h);
  const offX = (width - w * k) / 2;
  const offY = (height - h * k) / 2;
  return { k, offX, offY, minX: bbox.minX, maxY: bbox.maxY, width, height };
}

export const toPx = (view, p) => ({ x: view.offX + (p.x - view.minX) * view.k, y: view.offY + (view.maxY - p.y) * view.k });
export const toMm = (view, px) => ({ x: (px.x - view.offX) / view.k + view.minX, y: view.maxY - (px.y - view.offY) / view.k });

const pathD = (points, view) => points.map((p, i) => {
  const q = toPx(view, p);
  return `${i ? 'L' : 'M'}${r1(q.x)} ${r1(q.y)}`;
}).join('');

// Lesbarer Textwinkel (nie auf dem Kopf)
export function readableAngle(deg) {
  let a = ((deg % 360) + 540) % 360 - 180; // (-180, 180]
  if (a > 90) a -= 180;
  if (a <= -90) a += 180;
  return a;
}

// Richtung nach aussen (weg vom Mittelpunkt der Form) für Beschriftungen eines Schenkels, in px-Koordinaten
function outwardNormal(p0, p1, center) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  let n = { x: -dy / len, y: dx / len };
  const mx = (p0.x + p1.x) / 2;
  const my = (p0.y + p1.y) / 2;
  if ((mx - center.x) * n.x + (my - center.y) * n.y < 0) n = { x: -n.x, y: -n.y };
  return n;
}

const label = (x, y, text, { size = 14, angle = 0, color = COLORS.label, cls = 'lbl', ref = '' } = {}) => {
  const rot = Math.abs(angle) > 0.5 ? ` transform="rotate(${r1(angle)} ${r1(x)} ${r1(y)})"` : '';
  return `<text class="${cls}"${ref ? ` data-ref="${ref}"` : ''} x="${r1(x)}" y="${r1(y)}" dy="0.35em" text-anchor="middle" font-size="${size}" fill="${color}" stroke="#ffffff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"${rot}>${esc(text)}</text>`;
};

const showAngle = (A) => {
  const a = Math.abs(A);
  return a >= 0.5 && Math.abs(a - 90) > 0.05 && Math.abs(a - 180) > 0.05;
};

const isSelected = (sel, i) => (sel instanceof Set ? sel.has(i) : sel === i);

// ---------- grosse Skizze im Editor ----------
// Vermassung:
//   • Masslinie parallel zum Schenkel, ausserhalb der Form, Länge = Aussenmass L im Massstab: von der Aussenkante
//     (Schnittpunkt der äusseren Tangenten bei Biegungen bis 90°, äussere Kante des Bogens bei Haken) bis zur
//     Aussenkante bzw. zum Stabende. Feine Linie mit Endpunkten, die Zahl (cm) als Pille darauf; gestrichelte
//     Hilfslinien beginnen an der Aussenkante des Stabs.
//   • Lage ohne Überschneidung: Für jede Masslinie werden beide Seiten, mehrere Abstände und «ganz aussen»
//     (jenseits der Nachbarschenkel, z. B. Steg einer Z-Form) bewertet – Stab, Griffe, andere Masse und Zahlen sind
//     Hindernisse (Kapseln = Strecken mit Radius). Findet sich kein freier Platz (kurzer Haken in einer Bügelecke),
//     steht die Zahl ohne Masslinie beim Schenkel. Gleiche, gegenüberliegende Schenkel (Bügel, Schlaufe) und die
//     beiden Haken einer Bügelecke werden nur einmal vermasst.
// Winkel ≠ 90°/180°: bis 90° als gefüllter Keil zwischen der Verlängerung des Schenkels und dem nächsten Schenkel,
//   darüber (Haken) als Band um die Biegung. Die Gradzahl sucht sich einen freien Platz.
// Nie übereinander: Zahlen-Pillen, Gradzahlen und die Beschriftung der Biegerolle überdecken weder einander noch die
//   Trefferkreise der Griffe oder die Winkelkeile (harte Hindernisse, siehe sketchParts). Reihenfolge: Griffe,
//   Gradzahlen, Masse (längster Schenkel zuerst), Biegerolle. Ausweichen: andere Seite, weiter aussen, auf der
//   Masslinie zur Seite, sonst ein freier Platz in der Nähe und als letzte Stufe kleiner.
// Biegerolle (opts.showRoll): Kreis mit dem Innenradius der Biegung um den Bogenmittelpunkt, einmal beschriftet.
// Griffe (opts.interactive): <g class="grip" data-drag="len|ang" data-leg|data-bend="i"> mit unsichtbarer
//   Trefferfläche (Ø 26), der Hervorhebung des Schenkels bzw. Winkels (class="hl", ohne CSS unsichtbar) und – beim
//   Ziehen (opts.active) – einer Anzeige des Werts. Die Griffe weichen einander aus (Mindestabstand): Längengriffe
//   rutschen auf ihrem Schenkel zurück, Winkelgriffe auf dem folgenden Schenkel weiter; nach einem Haken sitzt der
//   Winkelgriff aussen neben dem Bogen. Hover-Effekte stehen in eisenlister.css (.sketch-box .grip).
export const MIN_BAR_PX = 7;
const GRIP_OUT = 15; // Abstand des Längengriffs vor einem freien Stabende (px)
const SK = { pad: 80, padFlat: 46, off: 25, step: 27, gap: 5, size: 13.5, text: '#0f172a', len: '#2563eb', ang: '#ea580c', line: '#94a3b8', ext: '#cbd5e1', dot: '#475569', gripGap: 26, shortLeg: 48, shortMid: 56 };

const vAdd = (a, b, s = 1) => ({ x: a.x + b.x * s, y: a.y + b.y * s });
const vDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const vUnit = (x, y) => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
// Drehung im Bild im Uhrzeigersinn (y nach unten)
const vRot = (v, deg) => {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};
const P = (p) => `${r1(p.x)} ${r1(p.y)}`;

function ptSeg(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
// Abstand zweier Strecken (0, wenn sie sich schneiden)
function segSeg(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return 0;
  return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
}
// Gewicht einer Überschneidung: Kandidat (Zahl, Masslinie, Hilfslinie) gegen Hindernis (mark = Griff)
const HIT = {
  text: { bar: 100, text: 100, line: 70, ext: 35, mark: 90 },
  line: { bar: 80, text: 70, line: 25, ext: 5, mark: 40, roll: 30 },
  ext: { bar: 45, text: 35, line: 5, ext: 1, mark: 8, roll: 2 },
};
function hitCost(caps, obstacles) {
  let cost = 0;
  for (const c of caps) {
    const w = HIT[c.kind];
    for (const ob of obstacles) {
      const g = w[ob.kind];
      if (g && segSeg(c.a, c.b, ob.a, ob.b) < c.r + ob.r) cost += g;
    }
  }
  return cost;
}
// geschätzte Textbreite (Ziffern, Punkt, Grad)
const textW = (txt, size) => [...String(txt)].reduce((w, ch) => w + (ch === '.' || ch === ' ' || ch === '·' ? 0.3 : ch === '°' ? 0.42 : 0.6), 0) * size;
// waagrechter Text als Kapsel
const textCap = (T, w, h) => {
  const half = Math.max(0, w / 2 - h / 2);
  return { a: { x: T.x - half, y: T.y }, b: { x: T.x + half, y: T.y }, r: h / 2 + 2, kind: 'text' };
};
const vText = (T, txt, { size, color, weight = 500, cls = 'ms-text', ref = '', halo = 0 }) => {
  const hl = halo ? ` stroke="#ffffff" stroke-width="${halo}" stroke-linejoin="round" paint-order="stroke"` : '';
  return `<text class="${cls}"${ref ? ` data-ref="${ref}"` : ''} x="${r1(T.x)}" y="${r1(T.y)}" dy="0.35em" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${color}"${hl}>${esc(txt)}</text>`;
};
const vLine = (a, b, color, w, extra = '') => `<line x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(b.x)}" y2="${r1(b.y)}" stroke="${color}" stroke-width="${w}"${extra}/>`;
const pillW = (txt, size, h) => Math.max(h + 4, textW(txt, size) + 15);
// Klickfeld über einer Zahl (nur im Editor): data-edit="len" mit data-leg bzw. "ang" mit data-bend
const editHit = (T, w, h, attrs) => `<rect class="edit-hit" ${attrs} x="${r1(T.x - w / 2 - 2)}" y="${r1(T.y - h / 2 - 2)}" width="${r1(w + 4)}" height="${r1(h + 4)}" rx="${r1(h / 2 + 2)}" fill="#ffffff" fill-opacity="0" pointer-events="all"/>`;
const vPill = (T, txt, { size, color, fill = '#ffffff', stroke = '#cbd5e1', weight = 650, h = 21, w = pillW(txt, size, h), ref = '', cls = 'ms-text' }) => {
  return `<rect x="${r1(T.x - w / 2)}" y="${r1(T.y - h / 2)}" width="${r1(w)}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>${vText(T, txt, { size, color, weight, ref, cls })}`;
};

// opts: width, height, view (eingefroren beim Ziehen), bad (Set der Schenkel mit Warnung), selected, interactive,
//       active ({ kind: 'len' | 'ang', index } = Griff, der gerade gezogen wird), showRoll (Biegerolle zeigen)
export function editorSvg(position, opts = {}) {
  const width = opts.width || 760;
  const height = opts.height || 420;
  const ds = Number(position && position.ds) || 10;
  const rolle = (position && position.rolle) || 'd3';
  const schenkel = position && position.form ? position.form.schenkel : [];
  const legs = cleanLegs(schenkel);
  if (!legs.length) {
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="sketch"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#94a3b8" font-size="15">Keine Schenkel</text></svg>`, view: null };
  }
  const g = geometry(legs, ds, rolle, { rotate: opts.view ? opts.view.rotation : null });
  // Flache Formen (alle Schenkel waagrecht: gerader Stab, 180°-Haken, Schlaufe) haben links und rechts weder Masslinien
  // noch Zahlen – dort genügt ein schmaler Rand für die Griffe, der Stab wird länger gezeichnet.
  const flat = g.legs.every((leg) => Math.abs(leg.dir.y) < 0.02);
  const view = opts.view || { ...fitView(g.bbox, width, height, flat ? SK.padFlat : SK.pad, SK.pad), rotation: g.rotation };
  // gezeichnete Stabbreite: massstäblich, aber mindestens 7 px – so bleibt der Rippenstahl auch bei langen Stäben
  // (kleiner Massstab) erkennbar; die Masse stehen an den Masslinien
  const stroke = Math.max(MIN_BAR_PX, ds * view.k);
  const bad = opts.bad || new Set();
  // Überdeckungen des Stabs mit sich selbst (Bügelhaken, Übergreifung, Kreuzung): Die Teile werden nebeneinander
  // gezeichnet, siehe overlapParts(). opts.overlap === false schaltet das ab (Vergleich auf der Spielseite, Tests).
  const found = opts.overlap === false ? [] : overlaps(g, { width: stroke / view.k });
  const ov = found.length ? overlapParts(g, view, stroke, found) : null;
  const legShift = (ov && ov.legShift) || null;
  const extra = sketchParts(g, view, stroke, { width, height, bad, rolle, interactive: Boolean(opts.interactive), active: opts.active || null, showRoll: Boolean(opts.showRoll), barPx: ov && ov.barPx, gripShift: ov && ov.gripShift, legShift });
  const parts = [extra.under.join('')];
  if (ov) parts.push(steelBar(ov.barPx || g.path.map((p) => toPx(view, p)), stroke, ov.steel));
  else parts.push(steelBar(g.path.map((p) => toPx(view, p)), stroke));
  for (const leg of g.legs) {
    // (ein versetzt gezeichneter Schenkel wird auch dort angeklickt und markiert, wo er gezeichnet ist)
    const a = vAdd(toPx(view, leg.start), legShift ? legShift[leg.i] : { x: 0, y: 0 });
    const b = vAdd(toPx(view, leg.end), legShift ? legShift[leg.i] : { x: 0, y: 0 });
    const cls = ['leg', bad.has(leg.i) ? 'bad' : '', isSelected(opts.selected, leg.i) ? 'hl-sel' : ''].filter(Boolean).join(' ');
    if (isSelected(opts.selected, leg.i)) parts.push(`<line x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(b.x)}" y2="${r1(b.y)}" stroke="${COLORS.sel}" stroke-opacity="0.3" stroke-width="${r1(stroke + 10)}" stroke-linecap="round"/>`);
    if (bad.has(leg.i)) parts.push(`<line x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(b.x)}" y2="${r1(b.y)}" stroke="${COLORS.bad}" stroke-opacity="0.45" stroke-width="${r1(stroke + 8)}" stroke-linecap="round"/>`);
    parts.push(`<line class="${cls}" data-ref="L:${leg.i}" x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(b.x)}" y2="${r1(b.y)}" stroke="transparent" stroke-width="${r1(stroke + 16)}" stroke-linecap="round"/>`);
  }
  parts.push(extra.over.join(''), extra.grips.join(''));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="sketch" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${parts.join('')}</svg>`;
  return { svg, view, geometry: g, dims: extra.dims, grips: extra.gripPos, labels: extra.labels, overlaps: found };
}

// Ummass: nur der Stab und das Rechteck um seine Aussenkanten mit Gesamtbreite und Gesamthöhe in cm – zum Prüfen,
// ob er in die Schalung passt. Gleiche Lage wie die Editor-Skizze (rotation), ohne Griffe, Einzelmasse und Winkel.
// Ergebnis { svg, wMm, hMm } (Aussenmasse in der gezeichneten Lage).
export function envelopeSvg(position, opts = {}) {
  const width = opts.width || 760;
  const height = opts.height || 420;
  const ds = Number(position && position.ds) || 10;
  const rolle = (position && position.rolle) || 'd3';
  const legs = cleanLegs(position && position.form ? position.form.schenkel : []);
  if (!legs.length) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="sketch"></svg>`, wMm: 0, hMm: 0 };
  const g = geometry(legs, ds, rolle, { rotate: Number.isFinite(opts.rotation) ? opts.rotation : null });
  // Umriss des Stabs: Achse quer zur Laufrichtung um Ø/2 versetzt (an den freien Enden nicht verlängert – die
  // Schenkel sind Aussenmasse bis zum Stabende)
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const p = g.path;
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const t = vUnit(b.x - a.x, b.y - a.y);
    for (const s of [1, -1]) {
      const x = p[i].x - t.y * (g.ds / 2) * s;
      const y = p[i].y + t.x * (g.ds / 2) * s;
      box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y); box.maxY = Math.max(box.maxY, y);
    }
  }
  const wMm = box.maxX - box.minX;
  const hMm = box.maxY - box.minY;
  const view = fitView(g.bbox, width, height, 86, 74);
  const stroke = Math.max(MIN_BAR_PX, ds * view.k);
  const found = overlaps(g, { width: stroke / view.k });
  const ov = found.length ? overlapParts(g, view, stroke, found) : null;
  const bar = ov ? steelBar(ov.barPx || g.path.map((p) => toPx(view, p)), stroke, ov.steel) : steelBar(g.path.map((p) => toPx(view, p)), stroke);
  // Rechteck: Aussenkanten (bbox der Achse ± Ø/2); bei flachen Formen mindestens so hoch wie der gezeichnete Stab
  const tl = toPx(view, { x: box.minX, y: box.maxY });
  const br = toPx(view, { x: box.maxX, y: box.minY });
  const rw = Math.max(br.x - tl.x, 1);
  const rh = Math.max(br.y - tl.y, stroke);
  const ry = (tl.y + br.y) / 2 - rh / 2;
  const blue = '#2563eb';
  const parts = [`<rect x="${r1(tl.x)}" y="${r1(ry)}" width="${r1(rw)}" height="${r1(rh)}" fill="rgba(37, 99, 235, 0.07)" stroke="${blue}" stroke-width="1.6" stroke-dasharray="8 5"/>`, bar];
  // Masslinien oben (Breite; unten liegt die Leiste «geändert») und rechts (Höhe) mit Hilfslinien von den Ecken
  const yb = ry - 30;
  const xr = tl.x + rw + 30;
  const tick = (a, b) => vLine(a, b, SK.dot, 1.2);
  parts.push(vLine({ x: tl.x, y: ry - 4 }, { x: tl.x, y: yb - 6 }, SK.ext, 1), vLine({ x: tl.x + rw, y: ry - 4 }, { x: tl.x + rw, y: yb - 6 }, SK.ext, 1));
  parts.push(vLine({ x: tl.x, y: yb }, { x: tl.x + rw, y: yb }, SK.line, 1.4), tick({ x: tl.x - 5, y: yb + 5 }, { x: tl.x + 5, y: yb - 5 }), tick({ x: tl.x + rw - 5, y: yb + 5 }, { x: tl.x + rw + 5, y: yb - 5 }));
  parts.push(vLine({ x: tl.x + rw + 4, y: ry }, { x: xr + 6, y: ry }, SK.ext, 1), vLine({ x: tl.x + rw + 4, y: ry + rh }, { x: xr + 6, y: ry + rh }, SK.ext, 1));
  parts.push(vLine({ x: xr, y: ry }, { x: xr, y: ry + rh }, SK.line, 1.4), tick({ x: xr - 5, y: ry + 5 }, { x: xr + 5, y: ry - 5 }), tick({ x: xr - 5, y: ry + rh + 5 }, { x: xr + 5, y: ry + rh - 5 }));
  const size = 17;
  parts.push(vPill({ x: tl.x + rw / 2, y: yb }, cmText(wMm), { size, color: SK.text, stroke: blue, h: 26 }));
  parts.push(vPill({ x: xr, y: ry + rh / 2 }, cmText(hMm), { size, color: SK.text, stroke: blue, h: 26 }));
  parts.push(`<text x="${width - 14}" y="22" text-anchor="end" font-size="13" fill="#475569" font-weight="600">Ummass (Aussenkanten): ${esc(cmText(wMm))} × ${esc(cmText(hMm))} cm</text>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="sketch envelope" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${parts.join('')}</svg>`;
  return { svg, wMm, hMm };
}

function sketchParts(g, view, stroke, o) {
  const { width, height, bad } = o;
  const k = view.k;
  const n = g.legs.length;
  const A = new Array(n).fill(0);
  const bendC = new Array(n).fill(null);
  const px = (p) => toPx(view, p);
  // Achsradius je Biegung (eigene Biegerolle möglich), sonst der der Position
  const rAxAt = new Array(n).fill(g.rAx);
  for (const b of g.bends) {
    A[b.i] = b.A;
    bendC[b.i] = px(b.c);
    if (b.rAx) rAxAt[b.i] = b.rAx;
  }
  const rOutAt = (i) => (i >= 0 && i < n ? rAxAt[i] : g.rAx) + g.ds / 2;
  const rAxPxAt = (i) => (i >= 0 && i < n ? rAxAt[i] : g.rAx) * k;
  const hookRAt = (i) => Math.max(20, rOutAt(i) * k + 14); // Radius des Winkelbands um einen Haken (darauf sitzt der Winkelgriff)
  const center = px({ x: (g.bbox.minX + g.bbox.maxX) / 2, y: (g.bbox.minY + g.bbox.maxY) / 2 });
  const isHook = (a) => Math.abs(a) > 90.5;
  const legs = g.legs.map((leg, i) => {
    const tb = i > 0 ? setback(A[i - 1], rOutAt(i - 1)) : 0;
    const ta = i < n - 1 ? setback(A[i], rOutAt(i)) : 0;
    const p0 = px({ x: leg.a.x - leg.dir.x * tb, y: leg.a.y - leg.dir.y * tb });
    const p1 = px({ x: leg.b.x + leg.dir.x * ta, y: leg.b.y + leg.dir.y * ta });
    return {
      i, L: leg.L, p0, p1, lenPx: vDist(p0, p1),
      d: { x: leg.dir.x, y: -leg.dir.y }, // Laufrichtung in px
      left: { x: -leg.dir.y, y: -leg.dir.x }, // links der Laufrichtung in px
      start: px(leg.start), end: px(leg.end), a: px(leg.a), b: px(leg.b),
      sh: o.legShift ? o.legShift[i] : { x: 0, y: 0 }, // Versatz, mit dem der Schenkel gezeichnet ist (Überdeckung)
    };
  });
  // Schenkel, wie er gezeichnet ist (Hervorhebung beim Überfahren)
  const drawn = (L) => [vAdd(L.start, L.sh), vAdd(L.end, L.sh)];

  // ----- Hindernis Stab -----
  const obstacles = [];
  const barSeg = [];
  {
    const pts = o.barPx || g.path.map(px);
    let last = pts[0];
    for (let i = 1; i < pts.length; i++) {
      if (i < pts.length - 1 && vDist(pts[i], last) < 3) continue;
      barSeg.push([last, pts[i]]);
      obstacles.push({ a: last, b: pts[i], r: Math.max(1, stroke / 2 - 1.5), kind: 'bar' });
      last = pts[i];
    }
  }
  // grösste Ausdehnung der Stabachse quer (Richtung nv) im Streifen u0 … u1 längs t, gemessen ab Punkt p
  const extent = (p, t, nv, u0, u1) => {
    let best = -Infinity;
    for (const [q1, q2] of barSeg) {
      const ua = (q1.x - p.x) * t.x + (q1.y - p.y) * t.y;
      const ub = (q2.x - p.x) * t.x + (q2.y - p.y) * t.y;
      if ((ua < u0 && ub < u0) || (ua > u1 && ub > u1)) continue;
      const va = (q1.x - p.x) * nv.x + (q1.y - p.y) * nv.y;
      const vb = (q2.x - p.x) * nv.x + (q2.y - p.y) * nv.y;
      const at = (u) => (Math.abs(ub - ua) < 1e-9 ? Math.max(va, vb) : va + (vb - va) * (u - ua) / (ub - ua));
      best = Math.max(best, at(Math.max(u0, Math.min(ua, ub))), at(Math.min(u1, Math.max(ua, ub))));
    }
    return best;
  };
  const inBox = (p, m) => p.x >= m && p.x <= width - m && p.y >= m && p.y <= height - m;

  // ----- Lage der Griffe: jeder am liebsten an seinem Platz, aber mit Abstand zu den schon gesetzten -----
  const gripPos = { len: new Array(n).fill(null), ang: new Array(Math.max(0, n - 1)).fill(null) };
  if (o.interactive) {
    const placed = [];
    // Abstand eines Griffs neben dem Stab von der Stabachse: Auf dem Stab daneben hat noch ein Griff Platz
    const side = Math.max(SK.gripGap + 1, stroke / 2 + 19);
    // Abstand eines Punkts zur gezeichneten Stabachse
    const barDist = (q) => barSeg.reduce((m, [q1, q2]) => Math.min(m, ptSeg(q, q1, q2)), Infinity);
    // Der erste Platz mit Mindestabstand (SK.gripGap) zu den schon gesetzten Griffen gewinnt. Plätze neben dem Stab
    // (off) müssen zudem frei liegen: Der Knopf verdeckt keinen anderen Stabteil und bleibt im Bild. Geht keiner,
    // gilt der Platz mit dem grössten Abstand.
    const isFree = (c) => !c.off || (inBox(c, 14) && barDist(c) >= stroke / 2 + 10);
    const gap = (c) => placed.reduce((m, q) => Math.min(m, vDist(c, q)), Infinity);
    const pick = (cands) => {
      let best = null;
      let bestD = -Infinity;
      for (const c of cands) {
        const free = isFree(c);
        const d = gap(c);
        if (free && d >= SK.gripGap) { best = c; break; }
        const score = Math.min(d, 2 * SK.gripGap) - (free ? 0 : 2 * SK.gripGap);
        if (score > bestD) { best = c; bestD = score; }
      }
      // Auch der beste Platz liegt auf einem anderen Griff (sehr kurze Schenkel, kleine Skizze): ringsum ausweichen,
      // mit Verbindungslinie zum gemeinten Punkt – zwei Griffe übereinander liessen sich nicht mehr fassen
      if (best && gap(best) < SK.gripGap) {
        const foot = best.foot || { x: best.x, y: best.y };
        ring: for (const r of [SK.gripGap, 1.5 * SK.gripGap, 2.2 * SK.gripGap]) {
          for (let k = 0; k < 12; k++) {
            const q = { x: best.x + r * Math.cos(k * Math.PI / 6), y: best.y + r * Math.sin(k * Math.PI / 6), off: true, foot };
            if (isFree(q) && gap(q) >= SK.gripGap) { best = q; break ring; }
          }
        }
      }
      placed.push(best);
      return best;
    };
    // Länge: Der Griff verdeckt weder das Stabende noch die Ecke.
    //   • freies Stabende (letzter Schenkel): in der Verlängerung des Schenkels ein Stück vor dem Ende (GRIP_OUT px),
    //     eine feine Linie verbindet ihn mit dem Ende – das gesägte Stabende bleibt sichtbar.
    //   • Schenkel, dem ein weiterer folgt: auf dem geraden Stück kurz vor dem Bogen (Ecke und Bogen bleiben frei).
    //     Liegt dort schon ein Griff (zwei Schenkel an derselben Ecke: Bügel), rutscht er weiter zurück.
    //   • kurzer Schenkel (gerades Stück unter SK.shortLeg px: Haken am Stabanfang; unter SK.shortMid px, wenn auf
    //     ihm auch der Winkelgriff der Biegung davor sitzt: Schräge einer Kröpfung) oder kein Platz auf dem Stab:
    //     neben dem Schenkel, mit feiner Verbindungslinie zu seinem Fusspunkt (foot) – Haken und Biegung bleiben
    //     sichtbar. Als letzte Möglichkeit der Eckpunkt.
    for (const L of legs.slice().sort((p, q) => (q.i === n - 1) - (p.i === n - 1) || q.L - p.L || p.i - q.i)) {
      const cands = [];
      const on = (q) => cands.push(vAdd(q, L.sh));
      if (L.i === n - 1) {
        for (const dist of [GRIP_OUT, GRIP_OUT + 9, GRIP_OUT + 18]) on(vAdd(L.end, L.d, dist));
        on(L.end);
      } else {
        const straight = vDist(L.a, L.b);
        const onBar = [];
        const t0 = Math.min(12, 0.45 * straight);
        for (let t = t0, max = Math.max(t0, 0.5 * straight); t <= max; t += 6) onBar.push(vAdd(L.b, L.d, -t));
        // neben dem Schenkel: zuerst aussen (von der Mitte der Form weg), auf Höhe der Mitte bzw. der Enden des
        // geraden Stücks
        const beside = [];
        const m = { x: (L.a.x + L.b.x) / 2, y: (L.a.y + L.b.y) / 2 };
        const out = (m.x - center.x) * L.left.x + (m.y - center.y) * L.left.y >= 0 ? 1 : -1;
        for (const dist of [side, side + 10, side + 21, side + 33]) {
          for (const s of [out, -out]) {
            for (const foot of [m, L.b, L.a]) {
              const q = vAdd(vAdd(foot, L.left, s * dist), L.sh);
              beside.push({ x: q.x, y: q.y, off: true, foot: vAdd(foot, L.sh) });
            }
          }
        }
        const short = straight < (L.i > 0 && !isHook(A[L.i - 1]) ? SK.shortMid : SK.shortLeg);
        // 180°-Haken am Stabanfang: in der Verlängerung des Hakens vor dem Bogen (neben dem Haken liegt seine Masslinie)
        if (short && L.i === 0 && Math.abs(A[0]) > 170) {
          const q = vAdd(vAdd(L.b, L.d, rAxPxAt(0) + stroke / 2 + GRIP_OUT), L.sh);
          cands.push({ x: q.x, y: q.y, off: true, foot: vAdd(vAdd(L.b, L.d, rAxPxAt(0) * 0.4), L.sh) });
        }
        if (short) cands.push(...beside);
        for (const q of onBar) on(q);
        if (!short) cands.push(...beside);
        on(isHook(A[L.i]) ? vAdd(bendC[L.i], L.d, rAxPxAt(L.i)) : L.end);
      }
      gripPos.len[L.i] = pick(cands);
    }
    // Winkel: auf dem folgenden Schenkel (etwa 46 px nach der Ecke); nach einem Haken aussen neben dem Bogen, auf
    // dem Winkelband um die Biegung
    for (let i = 0; i < n - 1; i++) {
      const L = legs[i];
      const N = legs[i + 1];
      const cands = [];
      if (isHook(A[i])) {
        const c = bendC[i];
        const u0 = vUnit(L.b.x - c.x, L.b.y - c.y);
        for (const f of [0.5, 0.36, 0.64, 0.22, 0.78, 0.1, 0.9]) {
          const q = vAdd(c, vRot(u0, Math.sign(A[i]) * Math.abs(A[i]) * f), hookRAt(i));
          cands.push(o.gripShift ? o.gripShift(q) : q);
        }
        // kein Platz auf dem Band (zwei Haken an einer Ecke, kleine Skizze): weiter aussen, mit Verbindungslinie
        for (const f of [0.5, 0.25, 0.75, 0.05, 0.95]) {
          const u = vRot(u0, Math.sign(A[i]) * Math.abs(A[i]) * f);
          const q = vAdd(c, u, hookRAt(i) + 25);
          cands.push({ x: q.x, y: q.y, off: true, foot: vAdd(c, u, hookRAt(i)) });
        }
      } else {
        const len = vDist(N.start, N.end) || 1;
        const pref = Math.min(0.45 * len, 46);
        const lo = Math.min(pref, 16);
        const hi = Math.max(pref, 0.8 * len);
        const at = (t) => ({ x: N.start.x + (N.end.x - N.start.x) * t / len + N.sh.x, y: N.start.y + (N.end.y - N.start.y) * t / len + N.sh.y });
        cands.push(at(pref));
        for (let j = 1; j <= 14; j++) {
          if (pref + 8 * j <= hi) cands.push(at(pref + 8 * j));
          if (pref - 8 * j >= lo) cands.push(at(pref - 8 * j));
        }
        // kein Platz auf dem Schenkel (kurzer Haken, auf dem schon Griffe sitzen): daneben, mit Verbindungslinie
        for (const dist of [side, side + 11, side + 22]) {
          for (const sd of [-Math.sign(A[i]) || 1, Math.sign(A[i]) || -1]) {
            for (const t of [pref, hi, lo]) {
              const foot = at(t);
              cands.push({ x: foot.x + N.left.x * sd * dist, y: foot.y + N.left.y * sd * dist, off: true, foot });
            }
          }
        }
      }
      gripPos.ang[i] = pick(cands);
    }
    // Zahlen sollen nicht unter den Griffen liegen
    for (const q of placed) obstacles.push({ a: q, b: q, r: 7, kind: 'mark' });
  }

  // ----- harte Hindernisse für Beschriftungen -----
  // Pillen und Beschriftungen dürfen einander, die Trefferkreise der Griffe und die Winkelkeile NIE überdecken:
  // Jede gesetzte Beschriftung kommt als Rechteck in diese Liste und sperrt den Platz für alle späteren – so gilt
  // es in beide Richtungen, gleich in welcher Reihenfolge gesetzt wird. (Stab und Linien sind «weiche»
  // Hindernisse mit Gewicht, siehe HIT.)
  const hard = [];
  const labels = []; // für Tests: { kind: 'dim' | 'ang' | 'roll', i, x0, y0, x1, y1 }
  const rectOf = (T, w, h) => ({ x0: T.x - w / 2, y0: T.y - h / 2, x1: T.x + w / 2, y1: T.y + h / 2 });
  const hitsHard = (rc) => hard.some((ob) => {
    if (ob.r === undefined) return rc.x0 < ob.x1 + 2 && rc.x1 > ob.x0 - 2 && rc.y0 < ob.y1 + 2 && rc.y1 > ob.y0 - 2;
    const dx = Math.max(rc.x0 - ob.c.x, 0, ob.c.x - rc.x1);
    const dy = Math.max(rc.y0 - ob.c.y, 0, ob.c.y - rc.y1);
    return dx * dx + dy * dy < (ob.r + 1) * (ob.r + 1);
  });
  const keep = (kind, i, T, w, h) => {
    const rc = rectOf(T, w, h);
    hard.push(rc);
    labels.push({ kind, i, ...rc });
    obstacles.push(textCap(T, w, h));
  };
  for (const q of [...gripPos.len, ...gripPos.ang]) if (q) hard.push({ c: q, r: 13 });
  // Freier Platz für eine Beschriftung (w × h): zuerst die Wunschplätze cands [{ T, extra }]; sind alle verstellt,
  // ringsum um den Anker immer weiter aussen suchen; als letzte Stufe kleiner (small) statt überlappend.
  const freeSpot = (cands, w, h, anchor) => {
    const at = (T, extra, ww, hh, small) => {
      if (hitsHard(rectOf(T, ww, hh))) return null;
      return { T, w: ww, h: hh, small, cost: extra + hitCost([textCap(T, ww, hh)], obstacles) + (inBox(T, 12) ? 0 : 70) };
    };
    let best = null;
    const take = (e) => {
      if (e && (!best || e.cost < best.cost - 1e-9)) best = e;
    };
    for (const c of cands) take(at(c.T, c.extra, w, h, false));
    if (best && best.cost < 30) return best;
    for (const small of [false, true]) {
      const ww = small ? w * 0.82 : w;
      const hh = small ? h * 0.82 : h;
      for (let r = 12; r <= 130; r += 8) {
        for (let a = 0; a < 16; a++) {
          const phi = (a + (r % 16 ? 0.5 : 0)) * Math.PI / 8;
          take(at({ x: anchor.x + r * Math.cos(phi), y: anchor.y + r * Math.sin(phi) }, 10 + r * 0.5, ww, hh, small));
        }
        if (best && best.cost < 10 + (r + 8) * 0.5) break; // weiter aussen wird es nicht mehr besser
      }
      if (best) return best;
    }
    return { T: cands.length ? cands[0].T : anchor, w: w * 0.82, h: h * 0.82, small: true, cost: 1000 };
  };

  // ----- Biegerollen (o.showRoll): Scheiben unter dem Stab; Zahlen und Beschriftungen liegen nie darauf (hart),
  // Masslinien meiden sie (weich) -----
  // Ohne «Biegerolle zeigen» bekommen nur Biegungen mit einer anderen Rolle als die Position ein Schild (ohne Scheibe).
  const rolls = [];
  const posRoll = String(o.rolle || 'd3');
  for (const bend of g.bends) {
    const roll = bend.roll !== undefined ? bend.roll : o.rolle;
    const own = String(roll) !== posRoll;
    if (!o.showRoll && !own) continue;
    const c = px(bend.c);
    const rIn = ((bend.rAx || g.rAx) - g.ds / 2) * k;
    if (rolls.some((q) => vDist(q.c, c) < 1 && Math.abs(q.rIn - rIn) < 0.5)) continue; // zwei Haken um dieselbe Rolle (Bügelecke)
    const m = px(bend.mid);
    rolls.push({ c, rIn, roll, own, i: bend.i, inward: vUnit(c.x - m.x, c.y - m.y), disc: Boolean(o.showRoll) });
    if (o.showRoll) {
      hard.push({ c, r: rIn + 1 });
      obstacles.push({ a: c, b: c, r: rIn, kind: 'roll' });
    }
  }

  // ----- Winkel -----
  const under = [];
  const over = [];
  const marks = [];
  const angTxt = (a) => `${Math.round(Math.abs(a) * 10) / 10}°`;
  // Geometrie eines Winkels: bis 90° Ablenkwinkel am Eckpunkt, darüber Band um die Biegung
  const angleGeo = (bend) => {
    const L = legs[bend.i];
    const N = legs[bend.i + 1];
    const sweep = bend.A > 0 ? 1 : 0;
    const span = Math.abs(bend.A);
    if (!isHook(bend.A)) {
      const X = L.end;
      const R = Math.max(15, Math.min(stroke / 2 + 22, vDist(N.start, N.end) * 0.8));
      const S = vAdd(X, L.d, R);
      const E = vAdd(X, N.d, R);
      return { hook: false, X, R, sweep, span, bis: vUnit(L.d.x + N.d.x, L.d.y + N.d.y), d0: L.d, arc: `M${P(S)}A${r1(R)} ${r1(R)} 0 0 ${sweep} ${P(E)}`, sector: `M${P(X)}L${P(S)}A${r1(R)} ${r1(R)} 0 0 ${sweep} ${P(E)}Z` };
    }
    const c = px(bend.c);
    const m = px(bend.mid);
    const u0 = vUnit(L.b.x - c.x, L.b.y - c.y);
    const hookR = hookRAt(bend.i);
    const S = vAdd(c, u0, hookR);
    const E = vAdd(c, vUnit(N.a.x - c.x, N.a.y - c.y), hookR);
    return { hook: true, X: c, R: hookR, sweep, span, u0, bis: vUnit(m.x - c.x, m.y - c.y), arc: `M${P(S)}A${r1(hookR)} ${r1(hookR)} 0 ${span > 180 ? 1 : 0} ${sweep} ${P(E)}` };
  };
  // freier Platz für die Gradzahl
  const ANG_W = (txt) => pillW(txt, 12.5, 20);
  const angleSpot = (geo, txt) => {
    const w = ANG_W(txt);
    const cands = [];
    const add = (dir, dist, extra) => cands.push({ T: vAdd(geo.X, dir, dist), extra });
    const r0 = geo.R + 6 + Math.max(10, Math.abs(geo.bis.x) * w / 2);
    add(geo.bis, r0, 0);
    add(geo.bis, r0 + 12, 3);
    if (geo.hook) {
      for (const f of [0.5, -0.5, 1, -1]) add(vRot(geo.bis, f * 40), r0 + 2, 4 + Math.abs(f) * 2);
      add(geo.bis, r0 + 26, 8);
    } else {
      const sg = geo.sweep ? -1 : 1;
      add(vRot(geo.d0, sg * 16), geo.R + 10 + w / 2, 4); // jenseits der Verlängerung
      add(geo.bis, r0 + 26, 6);
      add(vRot(geo.d0, sg * 20), geo.R + 24 + w / 2, 8);
    }
    return freeSpot(cands, w, 20, vAdd(geo.X, geo.bis, r0));
  };
  const anglePill = (spot, txt) => vPill(spot.T, txt, { size: spot.small ? 10.5 : 12.5, color: '#9a3412', fill: '#fff7ed', stroke: '#fdba74', h: spot.small ? 16.4 : 20, w: spot.w, cls: 'ms-angle' });
  const geos = new Map();
  const shown = [];
  for (const bend of g.bends) {
    const geo = angleGeo(bend);
    geos.set(bend.i, geo);
    if (!showAngle(bend.A)) continue;
    const txt = angTxt(bend.A);
    // zwei gleiche Haken an derselben Ecke (Bügel): nur einmal
    if (marks.some((m) => m.txt === txt && vDist(m.X, geo.X) < Math.max(10, geo.R * 0.6))) {
      geo.labelled = true;
      continue;
    }
    marks.push({ txt, X: geo.X });
    shown.push({ bend, geo, txt });
    if (geo.hook) {
      over.push(`<path class="ms-arc" d="${geo.arc}" fill="none" stroke="${SK.ang}" stroke-opacity="0.2" stroke-width="7" stroke-linecap="round" pointer-events="none"/><path d="${geo.arc}" fill="none" stroke="${SK.ang}" stroke-width="1.6" stroke-linecap="round" pointer-events="none"/>`);
      // das Band als weiches Hindernis (Zahlen und Masslinien meiden es)
      let last = vAdd(geo.X, geo.u0, geo.R);
      for (let j = 1; j <= 4; j++) {
        const q = vAdd(geo.X, vRot(geo.u0, (geo.sweep ? 1 : -1) * geo.span * j / 4), geo.R);
        obstacles.push({ a: last, b: q, r: 3.5, kind: 'line' });
        last = q;
      }
    } else {
      // unter dem Stab: Der Keil beginnt optisch am Stabrand
      under.push(vLine(geo.X, vAdd(geo.X, geo.d0, geo.R + 9), SK.ang, 1.2, ' stroke-dasharray="3 3" stroke-opacity="0.8"')
        + `<path class="ms-arc" d="${geo.sector}" fill="${SK.ang}" fill-opacity="0.16"/><path d="${geo.arc}" fill="none" stroke="${SK.ang}" stroke-width="1.6"/>`);
      // der Keil selbst ist für Beschriftungen gesperrt, seine Verlängerung ein weiches Hindernis
      hard.push({ c: vAdd(geo.X, geo.bis, geo.R * 0.58), r: Math.min(geo.R * 0.42, geo.R * Math.sin(geo.span * DEG / 2) * 0.9) });
      obstacles.push({ a: vAdd(geo.X, geo.d0, stroke / 2 + 2), b: vAdd(geo.X, geo.d0, geo.R + 9), r: 1, kind: 'ext' });
    }
  }
  // Gradzahlen zuerst (sie hängen an einem Punkt), die Masslinien richten sich danach
  for (const { bend, geo, txt } of shown) {
    const spot = angleSpot(geo, txt);
    geo.labelled = true;
    keep('ang', bend.i, spot.T, spot.w, spot.h);
    // weit weg gerutscht: feine Linie zum Winkel
    const home = vAdd(geo.X, geo.bis, geo.R + 3);
    const lead = vDist(spot.T, home) > 36 ? vLine(home, spot.T, SK.ang, 1, ' stroke-opacity="0.55"') : '';
    over.push(`<g pointer-events="none">${lead}${anglePill(spot, txt)}</g>`);
    if (o.interactive) over.push(editHit(spot.T, spot.w, spot.h, `data-edit="ang" data-bend="${bend.i}"`));
  }

  // ----- Vermassung: Lage suchen -----
  const NUM_H = 21;
  const dimAt = (L, s, off) => {
    const nv = { x: L.left.x * s, y: L.left.y * s };
    const t = L.d;
    const A0 = vAdd(L.p0, nv, off);
    const A1 = vAdd(L.p1, nv, off);
    const caps = [{ a: A0, b: A1, r: 2.5, kind: 'line' }];
    let cost = 0;
    const ext = [null, null];
    [L.p0, L.p1].forEach((p, e) => {
      const bi = e === 0 ? L.i - 1 : L.i;
      const bendA = e === 0 ? (L.i > 0 ? A[L.i - 1] : 0) : (L.i < n - 1 ? A[L.i] : 0);
      // Haken: Die Hilfslinie berührt die äussere Kante des Bogens (liegt um den Achsradius neben der Schenkelachse)
      const base = isHook(bendA) ? ((bendA > 0 ? -1 : 1) === s ? rAxPxAt(bi) : -rAxPxAt(bi)) : stroke / 2;
      const hw = stroke / 2 + 0.5;
      const from = Math.max(base, extent(p, t, nv, -hw, hw) + stroke / 2) + SK.gap;
      if (from > off - 2) { cost += 40; return; }
      // Hilfslinie, die erst jenseits eines fremden Schenkels beginnt (dazwischen Luft): unklar, worauf sie zeigt
      if (from - SK.gap > base + 1) {
        // (die Luft aussen an der gerundeten Ecke zählt nicht)
        for (let v = base + 3 + (bendA && !isHook(bendA) ? 0.5 * rOutAt(bi) * k : 0); v < from - SK.gap - stroke - 3; v += 4) {
          const q = vAdd(p, nv, v);
          if (barSeg.every(([q1, q2]) => ptSeg(q, q1, q2) > stroke / 2 + 2)) { cost += 40; break; }
        }
      }
      ext[e] = { a: vAdd(p, nv, from), b: vAdd(p, nv, off) };
      caps.push({ a: ext[e].a, b: ext[e].b, r: 0.5, kind: 'ext' });
      cost += (off - from) * 0.02;
    });
    if (!inBox(A0, 4)) cost += 40;
    if (!inBox(A1, 4)) cost += 40;
    cost += hitCost(caps, obstacles);
    // die Zahl sitzt in der Mitte der Masslinie; ist dort etwas im Weg, rutscht sie auf der Linie zur Seite
    const txt = cmText(L.L);
    const w = pillW(txt, SK.size, NUM_H);
    const mid = { x: (A0.x + A1.x) / 2, y: (A0.y + A1.y) / 2 };
    const room = L.lenPx / 2 - w / 2 - 5;
    let pill = null;
    for (const f of room > 6 ? [0, -0.45, 0.45, -0.8, 0.8, -1, 1] : [0]) {
      const T = vAdd(mid, t, f * room);
      const c = (hitsHard(rectOf(T, w, NUM_H)) ? 1000 : 0) + hitCost([textCap(T, w, NUM_H)], obstacles) + Math.abs(f) * 3 + (inBox(T, 12) ? 0 : 70);
      if (!pill || c < pill.cost - 1e-9) pill = { T, cost: c };
      if (c < 0.5) break;
    }
    return { i: L.i, kind: 'dim', s, nv, t, off, A0, A1, ext, T: pill.T, txt, w, h: NUM_H, caps, cost: cost + pill.cost };
  };
  // Zahl ohne Masslinie: neben dem Schenkel (s = ±1) oder in der Verlängerung des freien Stabendes (s = 0)
  const labelAt = (L, s, dist) => {
    const nv = { x: L.left.x * s, y: L.left.y * s };
    const T = s ? vAdd({ x: (L.start.x + L.end.x) / 2, y: (L.start.y + L.end.y) / 2 }, nv, dist) : (L.i === 0 ? vAdd(L.p0, L.d, -dist) : vAdd(L.p1, L.d, dist));
    const txt = cmText(L.L);
    const w = pillW(txt, SK.size, NUM_H);
    const cost = (hitsHard(rectOf(T, w, NUM_H)) ? 1000 : 0) + hitCost([textCap(T, w, NUM_H)], obstacles) + (inBox(T, 12) ? 0 : 70);
    return { i: L.i, kind: 'label', s, nv, t: L.d, T, txt, w, h: NUM_H, caps: [], cost };
  };
  const hookAdj = (i) => (i > 0 && isHook(A[i - 1]) ? 1 : 0) + (i < n - 1 && isHook(A[i]) ? 1 : 0);
  const order = legs.slice().sort((p, q) => q.L - p.L || hookAdj(p.i) - hookAdj(q.i) || p.i - q.i);
  const dims = new Array(n).fill(null);
  const sameAs = (L, M) => {
    if (Math.abs(L.L - M.L) > 0.5) return '';
    if (Math.abs(L.d.x * M.d.y - L.d.y * M.d.x) < 0.02) {
      const u = [M.p0, M.p1].map((q) => (q.x - L.p0.x) * L.d.x + (q.y - L.p0.y) * L.d.y);
      const ov = Math.min(L.lenPx, Math.max(u[0], u[1])) - Math.max(0, Math.min(u[0], u[1]));
      if (ov >= 0.6 * L.lenPx) return 'par';
    }
    // die beiden Haken einer Bügelecke
    return n >= 3 && Math.min(L.i, M.i) === 0 && Math.max(L.i, M.i) === n - 1 && isHook(A[0])
      && Math.abs(Math.abs(A[0]) - Math.abs(A[n - 2])) < 0.05 && vDist(legs[0].end, legs[n - 2].end) < Math.max(40, 4 * stroke) ? 'hook' : '';
  };
  // bevorzugte Seite: aussen (von den Biegungen weg), sonst weg von der Mitte der Form
  const prefSide = (L) => {
    const sIn = L.i > 0 && Math.abs(A[L.i - 1]) >= 0.5 ? Math.sign(A[L.i - 1]) : 0;
    const sOut = L.i < n - 1 && Math.abs(A[L.i]) >= 0.5 ? Math.sign(A[L.i]) : 0;
    const pref = sIn && sOut ? (sIn === sOut ? sIn : 0) : sIn || sOut;
    if (pref) return pref;
    const dot = ((L.p0.x + L.p1.x) / 2 - center.x) * L.left.x + ((L.p0.y + L.p1.y) / 2 - center.y) * L.left.y;
    return Math.abs(dot) > 1 ? Math.sign(dot) : (L.left.y < 0 ? 1 : -1);
  };
  const twins = [];
  for (const L of order) {
    const twin = order.map((M) => (M !== L && dims[M.i] && dims[M.i].kind !== 'dup' ? sameAs(L, M) : '')).find(Boolean);
    if (twin) {
      dims[L.i] = { i: L.i, kind: 'dup' };
      if (twin === 'par') twins.push(L);
      continue;
    }
    const pref = prefSide(L);
    let best = null;
    for (const s of [pref, -pref]) {
      const nv = { x: L.left.x * s, y: L.left.y * s };
      const base = stroke / 2 + SK.off;
      const offs = [base, base + SK.step, base + 2 * SK.step];
      const far = extent(L.p0, L.d, nv, -stroke / 2, L.lenPx + stroke / 2) + stroke / 2 + SK.off;
      if (far > base + 6 && offs.every((x) => Math.abs(x - far) > 6)) offs.push(far);
      offs.forEach((off, level) => {
        const c = dimAt(L, s, off);
        c.cost += (s === pref ? 0 : 10) + (level < 3 ? level * 6 : 9 + (off - base) * 0.03);
        if (!best || c.cost < best.cost - 1e-9) best = c;
      });
    }
    if (best.cost >= 40) {
      let lab = null;
      for (const dist of [stroke / 2 + 15, stroke / 2 + 29]) {
        for (const s of [pref, -pref]) {
          const c = labelAt(L, s, dist);
          c.cost += (s === pref ? 0 : 2) + (dist > stroke / 2 + 16 ? 5 : 0);
          if (!lab || c.cost < lab.cost - 1e-9) lab = c;
        }
      }
      if (n > 1 && (L.i === 0 || L.i === n - 1)) {
        const c = labelAt(L, 0, 10 + pillW(cmText(L.L), SK.size, NUM_H) / 2 + (L.i === 0 ? 0 : 8));
        c.cost += 1;
        if (c.cost < lab.cost - 1e-9) lab = c;
      }
      if (lab.cost < best.cost) best = lab;
      // Haken am Stabende ohne guten Platz (Bügelecke): Die Masslinie stünde weit weg, jenseits fremder Schenkel.
      // Stattdessen die Zahl an einem freien Platz nahe beim Haken, mit kurzer Hinweislinie zum nächsten Punkt seines
      // geraden Stücks (liegt die Zahl vor dem Stabende, also zur Stabspitze).
      if (best.cost >= 40 && n > 1 && (L.i === 0 || L.i === n - 1)) {
        const sa = vAdd(L.a, L.sh);
        const sb = vAdd(L.b, L.sh);
        const anchor = { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 };
        const sl = vDist(sa, sb) || 1;
        let near = null;
        for (let r = stroke / 2 + 18; r <= 90 && !(near && near.cost < 12 + r * 0.4); r += 7) {
          for (let a = 0; a < 16; a++) {
            const T = vAdd(anchor, { x: Math.cos(a * Math.PI / 8), y: Math.sin(a * Math.PI / 8) }, r);
            if (hitsHard(rectOf(T, lab.w, NUM_H)) || !inBox(T, 12)) continue;
            const along = Math.min(sl, Math.max(0, ((T.x - sa.x) * (sb.x - sa.x) + (T.y - sa.y) * (sb.y - sa.y)) / sl));
            const foot = vAdd(sa, { x: (sb.x - sa.x) / sl, y: (sb.y - sa.y) / sl }, along);
            const u = vUnit(T.x - foot.x, T.y - foot.y);
            const lead = { a: vAdd(foot, u, stroke / 2 + 3), b: vAdd(T, u, -NUM_H / 2), r: 0.5, kind: 'ext' };
            const cost = 12 + r * 0.4 + hitCost([textCap(T, lab.w, NUM_H), lead], obstacles);
            if (!near || cost < near.cost - 1e-9) near = { ...lab, T, cost, caps: [lead], lead: [vAdd(foot, u, stroke / 2 + 1), T] };
          }
        }
        if (near && near.cost < best.cost) best = near;
      }
      // immer noch über einer anderen Beschriftung oder einem Griff: freien Platz in der Nähe suchen
      if (best.cost >= 1000) {
        const spot = freeSpot([], lab.w, NUM_H, { x: (L.start.x + L.end.x) / 2, y: (L.start.y + L.end.y) / 2 });
        best = { ...lab, T: spot.T, w: spot.w, h: spot.h, small: spot.small, cost: spot.cost };
      }
    }
    dims[L.i] = best;
    obstacles.push(...best.caps);
    keep('dim', L.i, best.T, best.w, best.h);
    // die Endpunkte einer Masslinie bleiben frei (keine spätere Zahl oder Gradzahl darauf)
    if (best.kind === 'dim') for (const q of [best.A0, best.A1]) hard.push({ c: q, r: 3.5 });
  }
  // Gleich langer Gegenschenkel offener Formen (U-Bügel, Schlaufe, Stützbügel): keine zweite Masslinie, aber ein
  // kleines «= Mass» neben dem Schenkel – sonst sieht es aus, als fehle ein Mass. Nur wo es frei steht. Am geschlossenen
  // Bügel nicht: Dort sind die Gegenseiten selbstverständlich gleich, die Pillen würden die kleine Skizze überladen.
  const closedShape = Math.abs(A.reduce((acc, a) => acc + a, 0)) >= 359;
  for (const L of closedShape ? [] : twins) {
    const txt = `= ${cmText(L.L)}`;
    const w = pillW(txt, 11.5, 18) - 3;
    const pref = prefSide(L);
    // Mitte des geraden Stücks (nach einem Haken liegt der Eckpunkt nicht auf der Schenkelachse)
    const m = vAdd({ x: (L.a.x + L.b.x) / 2, y: (L.a.y + L.b.y) / 2 }, L.sh);
    let eq = null;
    for (const dist of [stroke / 2 + 15, stroke / 2 + 28]) {
      for (const sgn of [pref, -pref]) {
        const T = vAdd(m, L.left, sgn * (dist + (Math.abs(L.left.x) * (w - 18)) / 2));
        if (eq || hitsHard(rectOf(T, w, 18)) || !inBox(T, 12) || hitCost([textCap(T, w, 18)], obstacles) > 0) continue;
        eq = { T, w, h: 18, txt };
      }
    }
    if (!eq) continue;
    dims[L.i].eq = eq;
    keep('eq', L.i, eq.T, eq.w, eq.h);
  }

  // Masszahlen ganz im Bild halten (bei sehr kleiner Skizze konnte eine Pille am Rand angeschnitten sein)
  const keepIn = (T, w, h) => {
    const x = Math.min(Math.max(T.x, w / 2 + 2), Math.max(w / 2 + 2, width - w / 2 - 2));
    const y = Math.min(Math.max(T.y, h / 2 + 2), Math.max(h / 2 + 2, height - h / 2 - 2));
    return { dx: x - T.x, dy: y - T.y };
  };
  for (const D of dims) {
    if (!D) continue;
    if (D.T && D.w) {
      const { dx, dy } = keepIn(D.T, D.w, D.h);
      if (dx || dy) {
        D.T = { ...D.T, x: D.T.x + dx, y: D.T.y + dy };
        if (D.lead) D.lead = [D.lead[0], { x: D.lead[1].x + dx, y: D.lead[1].y + dy }];
      }
    }
    if (D.eq && D.eq.T && D.eq.w) {
      const { dx, dy } = keepIn(D.eq.T, D.eq.w, D.eq.h);
      if (dx || dy) D.eq.T = { ...D.eq.T, x: D.eq.T.x + dx, y: D.eq.T.y + dy };
    }
  }

  // ----- Vermassung zeichnen -----
  // color gesetzt = Hervorhebung (nur Masslinie und Zahl)
  const drawDim = (D, color = null) => {
    const isBad = bad.has(D.i);
    const number = vPill(D.T, D.txt, { size: D.small ? 11 : SK.size, h: D.h, w: D.w, color: color || (isBad ? COLORS.bad : SK.text), stroke: color || (isBad ? COLORS.bad : '#cbd5e1'), fill: color ? '#eff6ff' : '#ffffff', ref: color ? '' : `T:${D.i}` });
    if (D.kind === 'label') return (D.lead ? vLine(D.lead[0], D.lead[1], color || SK.line, 1.2, ' stroke-linecap="round"') + `<circle cx="${r1(D.lead[0].x)}" cy="${r1(D.lead[0].y)}" r="2.2" fill="${color || SK.dot}"/>` : '') + number;
    let s = '';
    if (!color) for (const e of D.ext) if (e) s += vLine(e.a, e.b, SK.ext, 1, ' stroke-dasharray="2 3"');
    s += vLine(D.A0, D.A1, color || SK.line, 1.5, ' stroke-linecap="round"');
    for (const q of [D.A0, D.A1]) s += `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="2.6" fill="${color || SK.dot}"/>`;
    return s + number;
  };
  const drawEq = (D, on = false) => vPill(D.eq.T, D.eq.txt, { size: 11.5, h: D.eq.h, w: D.eq.w, weight: 550, color: on ? '#1d4ed8' : '#64748b', stroke: on ? '#1d4ed8' : '#e2e8f0', fill: on ? '#eff6ff' : '#ffffff', cls: 'ms-text ms-eq' });
  for (const D of dims) {
    if (D && D.kind !== 'dup') {
      over.push(`<g class="ms" data-leg="${D.i}" pointer-events="none">${drawDim(D)}</g>`);
      if (o.interactive) over.push(editHit(D.T, D.w, D.h, `data-edit="len" data-leg="${D.i}"`));
    } else if (D && D.eq) {
      over.push(`<g class="ms ms-twin" data-leg="${D.i}" pointer-events="none">${drawEq(D)}</g>`);
      if (o.interactive) over.push(editHit(D.eq.T, D.eq.w, D.eq.h, `data-edit="len" data-leg="${D.i}"`));
    }
  }

  // ----- Biegerolle -----
  if (rolls.length) {
    for (const { c, rIn, disc, i: bi } of rolls) {
      if (!disc) continue;
      // anklickbar (Editor): öffnet Winkel und Biegerolle dieser Biegung
      under.push(`<g class="roll"${o.interactive ? ` data-roll-bend="${bi}"` : ' pointer-events="none"'}><circle cx="${r1(c.x)}" cy="${r1(c.y)}" r="${r1(rIn)}" fill="#64748b" fill-opacity="0.1" stroke="#64748b" stroke-opacity="0.6" stroke-width="1" stroke-dasharray="3 3"/>`
        + `<path d="M${r1(c.x - 3)} ${r1(c.y)}h6M${r1(c.x)} ${r1(c.y - 3)}v6" fill="none" stroke="#64748b" stroke-opacity="0.7" stroke-width="1"/></g>`);
    }
    // eine Beschriftung je Rolle (gleiche Rolle an mehreren Biegungen: einmal): immer ausserhalb der Scheibe, innen
    // neben der Biegung; Rollen einzelner Biegungen, die von der Position abweichen, in der Farbe der Winkel
    const groups = new Map();
    for (const q of rolls) {
      const key = String(q.roll);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(q);
    }
    let gi = 0;
    for (const list of groups.values()) {
      const { roll, own, rIn } = list[0];
      const txt = isCustomRoll(roll) ? rollLabel(roll) : `${rollLabel(roll)} · Ø ${Math.round((2 * rIn) / k)} mm`;
      const w = textW(txt, 11.5) + 6;
      const cands = [];
      for (const q of list) {
        for (const [deg, extra] of [[0, 0], [40, 3], [-40, 3], [80, 6], [-80, 6]]) {
          const dir = vRot(q.inward, deg);
          cands.push({ T: vAdd(q.c, dir, q.rIn + 10 + Math.max(8, Math.abs(dir.x) * w / 2)), extra });
        }
      }
      const spot = freeSpot(cands, w, 14, vAdd(list[0].c, list[0].inward, list[0].rIn + 14));
      keep('roll', gi++, spot.T, spot.w, spot.h);
      over.push(`<g class="roll-label${own ? ' own' : ''}" pointer-events="none">${vText(spot.T, txt, { size: spot.small ? 9.5 : 11.5, color: own ? COLORS.angle : '#475569', weight: own ? 650 : 500, cls: 'ms-roll', halo: 3 })}</g>`);
    }
  }

  // ----- Griffe -----
  const grips = [];
  if (o.interactive) {
    const act = o.active || null;
    const bubble = (G, txt) => {
      const w = textW(txt, 13) + 18;
      const dir = vDist(G, center) > 4 ? vUnit(G.x - center.x, G.y - center.y) : { x: 0, y: -1 };
      const T = { x: Math.min(width - w / 2 - 4, Math.max(w / 2 + 4, G.x + dir.x * 38)), y: Math.min(height - 15, Math.max(15, G.y + dir.y * 34)) };
      return `<g class="bubble" pointer-events="none"><rect x="${r1(T.x - w / 2)}" y="${r1(T.y - 12)}" width="${r1(w)}" height="24" rx="12" fill="#0f172a" fill-opacity="0.92"/>${vText(T, txt, { size: 13, color: '#ffffff', weight: 650, cls: 'bubble-text' })}</g>`;
    };
    const shadow = '<circle cy="1.8" r="10.6" fill="#0f172a" fill-opacity="0.10"/><circle cy="1" r="9.8" fill="#0f172a" fill-opacity="0.16"/>';
    const wrap = (kind, idx, G, title, hl, color, icon, txt, link = '') => {
      const on = Boolean(act && act.kind === kind && act.index === idx);
      return `<g class="grip grip-${kind}${on ? ' active' : ''}" data-drag="${kind}" data-${kind === 'len' ? 'leg' : 'bend'}="${idx}"><title>${title}</title>`
        + `<g class="hl" opacity="${on ? 1 : 0}" pointer-events="none">${hl}</g>`
        + `${link}<circle class="hit" cx="${r1(G.x)}" cy="${r1(G.y)}" r="13" fill="#ffffff" fill-opacity="0"/>`
        + `<g transform="translate(${P(G)})"><g class="knob">${shadow}<circle r="9" fill="${color}" stroke="#ffffff" stroke-width="2"/>${icon}</g></g>${on ? bubble(G, txt) : ''}</g>`;
    };
    for (const L of legs) {
      const D = dims[L.i];
      const deg = r1(Math.atan2(L.d.y, L.d.x) / DEG);
      // Symbol ↔ in Richtung des Schenkels
      const icon = `<path d="M-4.6 0L4.6 0M-2.2 -2.4L-4.6 0L-2.2 2.4M2.2 -2.4L4.6 0L2.2 2.4" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" transform="rotate(${deg})"/>`;
      const [hs, he] = drawn(L);
      let hl = vLine(hs, he, SK.len, r1(stroke + 9), ' stroke-opacity="0.32" stroke-linecap="round"');
      if (D && D.kind !== 'dup') hl += drawDim(D, '#1d4ed8');
      else if (D && D.eq) hl += drawEq(D, true);
      // Griff vor dem freien Stabende: feine Linie vom Ende zum Griff
      const G = gripPos.len[L.i];
      const from = G.foot || he;
      const link = (G.foot || L.i === n - 1) && vDist(G, from) > 10 ? `<line class="grip-link" x1="${r1(from.x)}" y1="${r1(from.y)}" x2="${r1(G.x)}" y2="${r1(G.y)}" stroke="${SK.len}" stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="2 2.5" pointer-events="none"/>` : '';
      grips.push(wrap('len', L.i, G, `Ziehen: Länge von Schenkel ${L.i + 1}${o.bad && o.bad.has(L.i) ? ' · Doppelklick: auf den Mindestschenkel setzen' : ''}`, hl, SK.len, icon, `${cmText(L.L)} cm`, link));
    }
    for (const L of legs.slice(0, -1)) {
      const N = legs[L.i + 1];
      const G = gripPos.ang[L.i];
      const geo = geos.get(L.i);
      // Symbol ↻ quer zur Richtung, in der sich der Griff um die Ecke dreht
      const deg = r1(geo && geo.hook ? Math.atan2(G.y - geo.X.y, G.x - geo.X.x) / DEG : Math.atan2(N.d.y, N.d.x) / DEG);
      const icon = `<path d="M0 -4.8A4.6 4.6 0 0 1 0 4.8M-2.6 -4.9L0 -4.8L-0.4 -2.2M-2.6 4.9L0 4.8L-0.4 2.2" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" transform="rotate(${deg}) translate(-1.6 0)"/>`;
      // Hervorhebung: der Winkel selbst (auch 90° und 180°, die sonst nicht beschriftet sind)
      let hl = vLine(...drawn(N), SK.ang, r1(stroke + 9), ' stroke-opacity="0.22" stroke-linecap="round"');
      if (geo) {
        hl += geo.hook
          ? `<path d="${geo.arc}" fill="none" stroke="${SK.ang}" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round"/>`
          : `<path d="${geo.sector}" fill="${SK.ang}" fill-opacity="0.28"/>${vLine(geo.X, vAdd(geo.X, geo.d0, geo.R + 9), SK.ang, 1.2, ' stroke-dasharray="3 3"')}`;
        hl += `<path d="${geo.arc}" fill="none" stroke="${SK.ang}" stroke-width="1.8"/>`;
        if (!geo.labelled) hl += anglePill(angleSpot(geo, angTxt(A[L.i])), angTxt(A[L.i]));
      }
      const link = G.foot ? `<line class="grip-link" x1="${r1(G.foot.x)}" y1="${r1(G.foot.y)}" x2="${r1(G.x)}" y2="${r1(G.y)}" stroke="${SK.ang}" stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="2 2.5" pointer-events="none"/>` : '';
      grips.push(wrap('ang', L.i, G, `Ziehen: Winkel nach Schenkel ${L.i + 1}`, hl, SK.ang, icon, angTxt(A[L.i]), link));
    }
  }
  return { under, over, grips, dims, gripPos, labels };
}

// ---------- Überdeckungen: Stellen, an denen der Stab sich selbst überdeckt ----------
// Der Stab ist in der Skizze eine ebene Linie mit Breite. Beim Bügel (Haken an derselben Ecke), bei einer
// Übergreifung oder bei einer Schleife fallen Teile zusammen, die in Wirklichkeit neben- oder übereinander liegen.
//
// overlaps(g) findet diese Stellen (reine Rechnung in mm auf der Stabachse g.path):
//   • Zwei Punkte der Achse überdecken sich, wenn sie näher als die Stabbreite liegen (opts.width, sonst Ø) UND auf
//     dem Stab weit auseinander sind: mehr als 3 Breiten + ein halber Biegekreis. Nachbarn rund um eine gewöhnliche
//     Biegung zählen so nie, auch nicht bei übertrieben breit gezeichnetem Stab.
//   • Jedes Paar von Abschnitten (Geraden, Bogenstücke zu 5°) wird geprüft: das Stück des einen im Band des andern
//     (quer weniger als die Breite, längs innerhalb des Abschnitts). Nahe Nachbarn werden dafür in kurze Stücke
//     geteilt, damit die Regel «weit auseinander» Punkt für Punkt gilt.
//   • Zusammenhängende Treffer bilden eine Überdeckung. Liegen die Teile dort etwa gleich gerichtet, ist sie
//     'parallel' (mit Länge), kreuzen sie sich (über 25°), ist sie 'cross' (mit Kreuzungspunkt).
// Ergebnis, sortiert nach der Lage auf dem Stab:
//   { kind: 'parallel' | 'cross',
//     a: { leg, s0, s1 }, b: { leg, s0, s1 }   früheres (unten) und späteres Teil (oben): Schenkel in der Mitte des
//                                              Bereichs und Bogenlänge ab Stabanfang in mm
//     length_mm                                Länge der Überdeckung (Mittel beider Teile)
//     point                                    Kreuzungspunkt bzw. Mitte der Überdeckung (mm, wie g.path)
//     gap                                      mittlerer Abstand der Achsen in mm (0 = genau aufeinander)
//     same                                     true = beide Teile laufen in dieselbe Richtung
//     sin                                      Sinus des Winkels zwischen den Teilen an der engsten Stelle
//     pairs                                    die einzelnen Treffer [{ a0, a1, b0, b1 }] }
export function overlaps(g, opts = {}) {
  const P = g && g.path ? g.path : [];
  const n = P.length;
  if (n < 4) return [];
  const w = (opts.width > 0 ? opts.width : g.ds) * 0.999;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
  const segs = [];
  for (let i = 0; i < n - 1; i++) {
    const len = cum[i + 1] - cum[i];
    if (len > 1e-9) segs.push({ a: P[i], s: cum[i], len, ux: (P[i + 1].x - P[i].x) / len, uy: (P[i + 1].y - P[i].y) / len });
  }
  const minGap = 3 * w + Math.PI * g.rAx;
  const eps = 0.1 * w;
  const at = (S, t) => ({ x: S.a.x + S.ux * t, y: S.a.y + S.uy * t });
  const part = (S, t0, t1) => ({ a: at(S, t0), s: S.s + t0, len: t1 - t0, ux: S.ux, uy: S.uy });
  // Stück von A (als Bereich [t0, t1] längs A), das im Band von B liegt
  const clip = (A, B) => {
    const dx = A.a.x - B.a.x;
    const dy = A.a.y - B.a.y;
    let t0 = 0;
    let t1 = A.len;
    const slab = (v0, dv, lo, hi) => {
      if (Math.abs(dv) < 1e-12) return v0 > lo && v0 < hi;
      const ta = (lo - v0) / dv;
      const tb = (hi - v0) / dv;
      t0 = Math.max(t0, Math.min(ta, tb));
      t1 = Math.min(t1, Math.max(ta, tb));
      return t1 > t0;
    };
    if (!slab(B.ux * dy - B.uy * dx, B.ux * A.uy - B.uy * A.ux, -w, w)) return null;
    if (!slab(B.ux * dx + B.uy * dy, B.ux * A.ux + B.uy * A.uy, -eps, B.len + eps)) return null;
    return [t0, t1];
  };
  // Bereich iv von X auf Y gelotet
  const project = (X, Y, iv) => {
    const f = (t) => {
      const p = at(X, t);
      return Math.min(Y.len, Math.max(0, (p.x - Y.a.x) * Y.ux + (p.y - Y.a.y) * Y.uy));
    };
    const p = f(iv[0]);
    const q = f(iv[1]);
    return [Math.min(p, q), Math.max(p, q)];
  };
  const hits = [];
  const tryPair = (A, B) => {
    const ca = clip(A, B);
    const cb = clip(B, A);
    if (!ca && !cb) return;
    const ia = ca || project(B, A, cb);
    const ib = cb || project(A, B, ca);
    const h = { a0: A.s + ia[0], a1: A.s + ia[1], b0: B.s + ib[0], b1: B.s + ib[1] };
    if ((h.b0 + h.b1) / 2 - (h.a0 + h.a1) / 2 < minGap) return;
    h.d = segSeg(at(A, ia[0]), at(A, ia[1]), at(B, ib[0]), at(B, ib[1]));
    if (!(h.d < w)) return;
    h.sin = Math.abs(A.ux * B.uy - A.uy * B.ux);
    h.dot = A.ux * B.ux + A.uy * B.uy;
    h.A = A;
    h.B = B;
    hits.push(h);
  };
  const pieces = (S, from, to, step) => {
    const list = [];
    const count = Math.max(1, Math.ceil((to - from) / step - 1e-9));
    for (let q = 0; q < count; q++) list.push(part(S, from + (to - from) * q / count, from + (to - from) * (q + 1) / count));
    return list;
  };
  for (let i = 0; i < segs.length; i++) {
    const A = segs[i];
    const a2 = at(A, A.len);
    const ax0 = Math.min(A.a.x, a2.x) - w;
    const ax1 = Math.max(A.a.x, a2.x) + w;
    const ay0 = Math.min(A.a.y, a2.y) - w;
    const ay1 = Math.max(A.a.y, a2.y) + w;
    for (let j = i + 2; j < segs.length; j++) {
      const B = segs[j];
      if (B.s + B.len - A.s < minGap) continue;
      const b2 = at(B, B.len);
      if (Math.max(B.a.x, b2.x) < ax0 || Math.min(B.a.x, b2.x) > ax1 || Math.max(B.a.y, b2.y) < ay0 || Math.min(B.a.y, b2.y) > ay1) continue;
      if (segSeg(A.a, a2, B.a, b2) >= w) continue;
      const need = minGap - (B.s - (A.s + A.len));
      if (need <= 0) {
        tryPair(A, B);
        continue;
      }
      // nahe Nachbarn: das Ende von A und der Anfang von B in kurzen Stücken
      const la = [];
      const lb = [];
      const cutA = Math.max(0, A.len - need);
      if (cutA > 0) la.push(part(A, 0, cutA));
      la.push(...pieces(A, cutA, A.len, w / 2));
      const cutB = Math.min(B.len, need);
      lb.push(...pieces(B, 0, cutB, w / 2));
      if (cutB < B.len) lb.push(part(B, cutB, B.len));
      for (const pa of la) for (const pb of lb) tryPair(pa, pb);
    }
  }
  if (!hits.length) return [];

  // zusammenhängende Treffer sammeln
  const tol = 0.75 * w;
  const near = (c, h) => h.a0 <= c.a1 + tol && h.a1 >= c.a0 - tol && h.b0 <= c.b1 + tol && h.b1 >= c.b0 - tol;
  const join = (c, h) => {
    c.a0 = Math.min(c.a0, h.a0);
    c.a1 = Math.max(c.a1, h.a1);
    c.b0 = Math.min(c.b0, h.b0);
    c.b1 = Math.max(c.b1, h.b1);
  };
  let clusters = [];
  for (const h of hits) {
    let c = clusters.find((q) => near(q, h));
    if (!c) {
      c = { a0: h.a0, a1: h.a1, b0: h.b0, b1: h.b1, hits: [] };
      clusters.push(c);
    }
    join(c, h);
    c.hits.push(h);
  }
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < clusters.length && !changed; i++) {
      for (let j = i + 1; j < clusters.length && !changed; j++) {
        if (!near(clusters[i], clusters[j])) continue;
        join(clusters[i], clusters[j]);
        clusters[i].hits.push(...clusters[j].hits);
        clusters = clusters.filter((_, q) => q !== j);
        changed = true;
      }
    }
  }
  // Schenkel an der Stelle s: Grenze in der Mitte jeder Biegung
  const bound = g.legs.slice(0, -1).map((leg) => {
    const bend = g.bends.find((b) => b.i === leg.i);
    return bend ? cum[Math.round((bend.ia + bend.ib) / 2)] : cum[leg.ib];
  });
  const legAt = (s) => bound.reduce((k, v) => k + (s > v ? 1 : 0), 0);
  const pointAt = (s) => {
    let i = 1;
    while (i < n - 1 && cum[i] < s) i++;
    const f = cum[i] > cum[i - 1] ? Math.min(1, Math.max(0, (s - cum[i - 1]) / (cum[i] - cum[i - 1]))) : 0;
    return { x: P[i - 1].x + (P[i].x - P[i - 1].x) * f, y: P[i - 1].y + (P[i].y - P[i - 1].y) * f };
  };
  const round = (v) => Math.round(v * 100) / 100;
  return clusters.map((c) => {
    let best = c.hits[0];
    let sumLen = 0;
    let sumD = 0;
    let sumDot = 0;
    for (const h of c.hits) {
      if (h.d < best.d - 1e-9 || (Math.abs(h.d - best.d) <= 1e-9 && h.sin < best.sin)) best = h;
      const len = Math.max(1e-6, h.a1 - h.a0);
      sumLen += len;
      sumD += h.d * len;
      sumDot += h.dot * len;
    }
    const lenA = c.a1 - c.a0;
    const lenB = c.b1 - c.b0;
    const cross = best.sin > 0.42 && lenA < 2 * w / best.sin + 3 * w;
    let point = pointAt((c.a0 + c.a1) / 2);
    if (cross) {
      // Schnittpunkt der beiden Geraden
      const { A, B } = best;
      const t = ((B.a.x - A.a.x) * B.uy - (B.a.y - A.a.y) * B.ux) / (A.ux * B.uy - A.uy * B.ux);
      point = at(A, Math.min(A.len + w, Math.max(-w, t)));
    }
    return {
      kind: cross ? 'cross' : 'parallel',
      a: { leg: legAt((c.a0 + c.a1) / 2), s0: round(c.a0), s1: round(c.a1) },
      b: { leg: legAt((c.b0 + c.b1) / 2), s0: round(c.b0), s1: round(c.b1) },
      length_mm: round((lenA + lenB) / 2),
      point: { x: round(point.x), y: round(point.y) },
      gap: round(sumD / sumLen),
      same: sumDot >= 0,
      sin: round(best.sin),
      pairs: c.hits.map((h) => ({ a0: h.a0, a1: h.a1, b0: h.b0, b1: h.b1 })),
    };
  }).sort((p, q) => p.a.s0 - q.a.s0 || p.b.s0 - q.b.s0);
}

// Achse (Punkte in px oder mm) mit Bogenlänge und Normalen wie in steelBar(): at(s) = Punkt mit Normale links der
// Laufrichtung, sub(s0, s1) = Teilstück
function axisOf(points) {
  const pts = [];
  for (const p of points) {
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 0.05) pts.push({ x: p.x, y: p.y });
  }
  if (pts.length < 2) pts.push({ x: pts[0].x + 0.1, y: pts[0].y });
  const n = pts.length;
  const cum = [0];
  const segN = [];
  for (let i = 1; i < n; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cum.push(cum[i - 1] + len);
    segN.push({ x: -(pts[i].y - pts[i - 1].y) / len, y: (pts[i].x - pts[i - 1].x) / len });
  }
  const total = cum[n - 1];
  const vN = pts.map((_, i) => {
    const a = segN[Math.max(0, i - 1)];
    const b = segN[Math.min(n - 2, i)];
    const len = Math.hypot(a.x + b.x, a.y + b.y);
    return len > 1e-6 ? { x: (a.x + b.x) / len, y: (a.y + b.y) / len } : a;
  });
  const at = (s) => {
    const t = Math.min(total, Math.max(0, s));
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < t) lo = mid + 1; else hi = mid;
    }
    const f = (t - cum[lo]) / (cum[lo + 1] - cum[lo]);
    const nx = vN[lo].x + (vN[lo + 1].x - vN[lo].x) * f;
    const ny = vN[lo].y + (vN[lo + 1].y - vN[lo].y) * f;
    const len = Math.hypot(nx, ny) || 1;
    return { x: pts[lo].x + (pts[lo + 1].x - pts[lo].x) * f, y: pts[lo].y + (pts[lo + 1].y - pts[lo].y) * f, nx: nx / len, ny: ny / len, s: t };
  };
  const sub = (sa, sb) => {
    const list = [at(sa)];
    for (let i = 0; i < n; i++) if (cum[i] > sa + 0.05 && cum[i] < sb - 0.05) list.push({ x: pts[i].x, y: pts[i].y, nx: vN[i].x, ny: vN[i].y, s: cum[i] });
    list.push(at(sb));
    return list;
  };
  return { pts, cum, total, at, sub };
}
// Linienzug eines Teilstücks, um o quer versetzt
const dOf = (list, o = 0) => list.map((q, i) => `${i ? 'L' : 'M'}${r1(q.x + q.nx * o)} ${r1(q.y + q.ny * o)}`).join('');
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Versatz: Achse (mm), auf der überdeckte Teile seitlich ausweichen – wie auf dem Bewehrungsplan.
// Wer weicht aus? Ein Stabende, das an der Überdeckung beteiligt ist: das Endstück ab der letzten Biegung (bzw. das
// Anfangsstück bis zur ersten) rückt um eine Stabbreite zur Innenseite seiner Biegung, der Übergang liegt im Bogen
// (dort fällt er nicht auf). Beim Bügel weichen beide Haken aus und kreuzen sich in der Ecke – wie in Wirklichkeit.
// Liegt die Überdeckung fern von Anfangs- und Endbogen, rückt der ganze Abschnitt zwischen den Nachbarbögen daneben.
// Liefert { path, sMap(s) = Bogenlänge auf der neuen Achse, shift(p) = verschobener Punkt nahe der Achse,
// legOffset(leg) = Versatz eines Schenkels } oder null.
function offsetPath(g, list, w, clear) {
  const jobsFor = list.filter((o) => o.kind === 'parallel');
  if (!jobsFor.length || !g.bends.length) return null;
  const ax = axisOf(g.path);
  // (axisOf lässt doppelte Punkte weg – die Bogenlängen bleiben dieselben)
  const P = g.path;
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
  const total = cum[cum.length - 1];
  const first = g.bends[0];
  const last = g.bends[g.bends.length - 1];
  const f0 = cum[first.ia];
  const f1 = cum[first.ib];
  const l0 = cum[last.ia];
  const l1 = cum[last.ib];
  const reach = 2.5 * w;
  const mid = { x: (g.bbox.minX + g.bbox.maxX) / 2, y: (g.bbox.minY + g.bbox.maxY) / 2 };
  // Seite (±1 mal linke Normale), auf der q von der Achse bei s aus liegt
  const side = (s, q) => {
    const p = ax.at(s);
    return Math.sign((q.x - p.x) * p.nx + (q.y - p.y) * p.ny) || 1;
  };
  const jobs = [];
  for (const o of jobsFor) {
    const need = w + clear - o.gap;
    if (need < 0.15 * w) continue;
    const onTop = o.gap < 0.25 * w; // genau aufeinander: die Seite bestimmt die Biegung, sonst weg vom andern Teil
    const pa = ax.at((o.a.s0 + o.a.s1) / 2);
    const pb = ax.at((o.b.s0 + o.b.s1) / 2);
    let head = o.a.s0 <= f1 + 1e-6 && o.a.s1 >= f0 - reach;
    const tail = o.b.s1 >= l0 - 1e-6 && o.b.s0 <= l1 + reach;
    if (head && tail) {
      // weichen beide aus, müssen sie verschiedene Abschnitte der Überdeckung freimachen (sonst lägen sie wieder
      // aufeinander)
      let both = 0;
      for (const h of o.pairs) if ((h.a0 + h.a1) / 2 < (f0 + f1) / 2 && (h.b0 + h.b1) / 2 > (l0 + l1) / 2) both += h.a1 - h.a0;
      if (both > 1.5 * w || !onTop) head = false;
    }
    if (head) jobs.push({ up: null, down: [f0, f1], amt: need * (onTop ? side((f0 + f1) / 2, first.c) : -side(pa.s, pb)) });
    if (tail) jobs.push({ up: [l0, l1], down: null, amt: need * (onTop ? side((l0 + l1) / 2, last.c) : -side(pb.s, pa)) });
    if (!head && !tail) {
      // Überdeckung fern von Anfangs- und Endbogen: kein Knick im geraden Stück (sähe aus wie eine Kröpfung) – der
      // ganze Abschnitt zwischen den benachbarten Bögen liegt parallel daneben, die Übergänge liegen in den Bögen
      const arc = (b) => [cum[b.ia], cum[b.ib]];
      const before = (s) => g.bends.slice().reverse().find((b) => cum[b.ib] <= s + reach) || null;
      const after = (s) => g.bends.find((b) => cum[b.ia] >= s - reach) || null;
      const startA = o.a.s0 < 0.5 * w;
      const endB = o.b.s1 > total - 0.5 * w;
      const inner = (b, p, q) => (onTop ? (b ? side((cum[b.ia] + cum[b.ib]) / 2, b.c) : side(p.s, mid)) : -side(p.s, q));
      if (startA && !endB) {
        const b1 = after(o.a.s1);
        jobs.push({ up: null, down: b1 ? arc(b1) : [o.a.s1 - Math.min(8 * need, (o.a.s1 - o.a.s0) / 2), o.a.s1], amt: need * inner(b1, pa, pb) });
      } else {
        const b0 = before(o.b.s0);
        const b1 = endB ? null : after(o.b.s1);
        const long = Math.min(8 * need, (o.b.s1 - o.b.s0) / 2);
        jobs.push({ up: b0 ? arc(b0) : [o.b.s0, o.b.s0 + long], down: endB ? null : (b1 ? arc(b1) : [o.b.s1 - long, o.b.s1]), amt: need * inner(b0 || b1, pb, pa) });
      }
    }
  }
  if (!jobs.length) return null;
  const offAt = (s) => {
    let o = 0;
    for (const j of jobs) o += j.amt * (j.up ? smooth((s - j.up[0]) / Math.max(1e-6, j.up[1] - j.up[0])) : 1) * (j.down ? 1 - smooth((s - j.down[0]) / Math.max(1e-6, j.down[1] - j.down[0])) : 1);
    return o;
  };
  // Stützstellen: alle Punkte der Achse, dazu die Übergänge fein geteilt
  const S = ax.cum.slice();
  for (const j of jobs) for (const rg of [j.up, j.down]) if (rg) for (let q = 0; q <= 10; q++) S.push(rg[0] + (rg[1] - rg[0]) * q / 10);
  S.sort((p, q) => p - q);
  const stops = S.filter((s, i) => s >= 0 && s <= total && (i === 0 || s - S[i - 1] > 1e-4));
  const path = stops.map((s) => {
    const p = ax.at(s);
    const o = offAt(s);
    return { x: p.x + p.nx * o, y: p.y + p.ny * o };
  });
  const cumNew = [0];
  for (let i = 1; i < path.length; i++) cumNew.push(cumNew[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const sMap = (s) => {
    let i = 1;
    while (i < stops.length - 1 && stops[i] < s) i++;
    const f = Math.min(1, Math.max(0, (s - stops[i - 1]) / Math.max(1e-9, stops[i] - stops[i - 1])));
    return cumNew[i - 1] + (cumNew[i] - cumNew[i - 1]) * f;
  };
  // Punkt nahe der alten Achse (Griff): wandert mit dem Stab mit
  const rNear = g.rAx + g.ds;
  const shift = (p) => {
    let best = null;
    for (let i = 1; i < ax.pts.length; i++) {
      const a = ax.pts[i - 1];
      const b = ax.pts[i];
      const len = ax.cum[i] - ax.cum[i - 1];
      const t = Math.min(len, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len));
      const d = Math.hypot(p.x - a.x - (b.x - a.x) * t / len, p.y - a.y - (b.y - a.y) * t / len);
      // bei gleichem Abstand (Teile genau aufeinander) gilt das Teil, das stärker ausweicht
      const s = ax.cum[i - 1] + t;
      if (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && Math.abs(offAt(s)) > Math.abs(offAt(best.s)))) best = { d, s };
    }
    if (!best || best.d > rNear) return p;
    const q = ax.at(best.s);
    const o = offAt(best.s);
    return { x: p.x + q.nx * o, y: p.y + q.ny * o };
  };
  // Versatz eines Schenkels (in der Mitte seines geraden Stücks)
  const legOffset = (leg) => {
    const q = ax.at((cum[leg.ia] + cum[leg.ib]) / 2);
    const o = offAt(q.s);
    return { x: q.nx * o, y: q.ny * o };
  };
  return { path, sMap, shift, legOffset };
}

// Überdeckungen in editorSvg(): Die Teile weichen seitlich aus (offsetPath) und liegen sichtbar nebeneinander – die
// Masse bleiben die echten Masse; Kreuzungen bekommen eine helle Fuge um das obere Teil (wie eine unterbrochene
// Linie im Plan). Liefert die gezeichnete Achse (barPx), Trennstellen und Fugen für steelBar() sowie den Versatz
// für Griffe (gripShift) und Schenkel (legShift, px).
function overlapParts(g, view, stroke, list) {
  const k = view.k;
  const px = (p) => toPx(view, p);
  const out = { barPx: null, steel: { cuts: [], pre: [] }, gripShift: null, legShift: null };
  let pts = g.path.map(px);
  let sMap = (s) => s * k;
  const sh = offsetPath(g, list, stroke / k, 2 / k);
  if (sh) {
    pts = sh.path.map(px);
    out.barPx = pts;
    sMap = (s) => sh.sMap(s) * k;
    out.gripShift = (q) => px(sh.shift(toMm(view, q)));
    out.legShift = g.legs.map((leg) => {
      const v = sh.legOffset(leg);
      return { x: v.x * k, y: -v.y * k };
    });
  }
  const ax = axisOf(pts);
  for (const o of list) {
    if (o.kind !== 'cross') continue;
    const b0 = sMap(o.b.s0);
    out.steel.cuts.push(b0);
    out.steel.pre.push({ s: b0, svg: `<path class="ov-gap" d="${dOf(ax.sub(b0, sMap(o.b.s1)))}" fill="none" stroke="#ffffff" stroke-width="${r1(stroke + 5)}" stroke-linejoin="round"/>` });
  }
  return out;
}

// ---------- kleine Skizze ----------
// Lange Schenkel werden gestaucht (Beschriftung zeigt das echte Mass), sehr kurze etwas verlängert.
export function compressLen(L) {
  if (L > 1800) return 1800 + (L - 1800) * 0.18;
  return Math.max(L, 120);
}

// Miniskizze der Positionsliste am Bildschirm: 280 × 100 Einheiten, angezeigt LISTE_MINI_PX bis 208 px breit (Spalte
// «Form»: in der Tabelle mindestens 190 px abzüglich Rand, zweizeilig 208 px). Schrift 18 = mindestens 11 px, auch für
// Winkel und Rollen (minFont). Am Handy (zweizeilig, um 145 px) bleibt sie kleiner – siehe tests-sketch.js.
export const LISTE_MINI = { width: 280, height: 100, fontSize: 18, minFont: 18, fixedSize: false };
export const LISTE_MINI_PX = 172;

// opts.minFont: Winkel und Rollen (sonst 0.85 bzw. 0.8 der Masszahlen) nie kleiner als diese Schrift
export function compactSvg(schenkel, ds = 10, rolle = 'd3', opts = {}) {
  const width = opts.width || 420;
  const height = opts.height || 150;
  const labels = opts.labels !== false;
  const legs = cleanLegs(schenkel);
  const sw = opts.stroke || 2.2;
  if (!legs.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"></svg>`;
  let g = geometry(legs, ds, rolle, { drawLen: compressLen });
  // höher als breit: um 90° drehen (Liste und Excel haben breite Zellen)
  let rotate = false;
  if (opts.autoRotate !== false && (g.bbox.maxY - g.bbox.minY) > (g.bbox.maxX - g.bbox.minX) * 1.05) rotate = true;
  const rot = (p) => (rotate ? { x: -p.y, y: p.x } : p);
  if (rotate) {
    const map = (p) => rot(p);
    g = {
      ...g,
      path: g.path.map(map),
      legs: g.legs.map((leg) => ({ ...leg, start: map(leg.start), end: map(leg.end), a: map(leg.a), b: map(leg.b) })),
      bends: g.bends.map((b) => ({ ...b, c: map(b.c), mid: map(b.mid) })),
      bbox: { minX: -g.bbox.maxY, maxX: -g.bbox.minY, minY: g.bbox.minX, maxY: g.bbox.maxX },
    };
  }
  const pad = opts.pad || (labels ? Math.max(12, Math.min(30, Math.round(Math.min(width, height) * 0.2))) : 6);
  const bw = g.bbox.maxX - g.bbox.minX;
  const bh = g.bbox.maxY - g.bbox.minY;
  const view = fitView(g.bbox, width, height, pad);
  view.k = Math.min(view.k, opts.maxScale || 1.3);
  view.offX = (width - bw * view.k) / 2;
  view.offY = (height - bh * view.k) / 2;
  const center = toPx(view, { x: (g.bbox.minX + g.bbox.maxX) / 2, y: (g.bbox.minY + g.bbox.maxY) / 2 });
  const color = opts.color || COLORS.bar;
  // Überdeckungen (Bügelhaken auf der Seite, Übergreifung): die Teile nebeneinander wie im Editor (offsetPath), mit
  // fester kleiner Lücke, damit man auch klein (Liste, Druck, Excel) beide Stäbe sieht; Masse bleiben die echten.
  // opts.overlap === false zeichnet sie übereinander.
  let drawPath = g.path;
  let legShift = null;
  if (opts.overlap !== false && g.legs.length > 2) {
    const found = overlaps(g, { width: Math.max(sw, 1.5) / view.k });
    const sh = found.length ? offsetPath(g, found, sw / view.k, (opts.overlapGap ?? 2.6) / view.k) : null;
    if (sh) {
      drawPath = sh.path;
      legShift = g.legs.map((leg) => {
        const v = sh.legOffset(leg);
        return { x: v.x * view.k, y: -v.y * view.k };
      });
    }
  }
  const shiftOf = (i) => (legShift ? legShift[i] : { x: 0, y: 0 });
  const parts = [`<path d="${pathD(drawPath, view)}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`];
  if (labels) {
    const size = opts.fontSize || 15;
    const sA = Math.max(size * 0.85, opts.minFont || 0); // Winkel und Rollen an Biegungen
    const sR = Math.max(size * 0.8, opts.minFont || 0); // eigene Rolle der Position in der Ecke
    const grow = sA / (size * 0.85); // grösser als üblich: Winkel und Rolle rücken entsprechend weiter von der Biegung weg
    // gleiche Beschriftung dicht beieinander nur einmal (zwei Haken eines Bügels an derselben Ecke)
    const placed = [];
    const boxes = []; // Rechtecke der gesetzten Beschriftungen
    const boxAt = (x, y, txt, sz, angle = 0) => {
      const w = textW(txt, sz) + 2;
      const c = Math.abs(Math.cos(angle * DEG));
      const sn = Math.abs(Math.sin(angle * DEG));
      const bw2 = (w * c + sz * sn) / 2;
      const bh2 = (w * sn + sz * c) / 2;
      return { x0: x - bw2, y0: y - bh2, x1: x + bw2, y1: y + bh2 };
    };
    const once = (x, y, txt, o) => {
      if (placed.some((p) => p.txt === txt && Math.hypot(p.x - x, p.y - y) < size * 1.6)) return;
      placed.push({ x, y, txt });
      boxes.push(boxAt(x, y, txt, o.size, o.angle || 0));
      parts.push(label(x, y, txt, o));
    };
    const pathPx = drawPath.map((p) => toPx(view, p));
    // Gradzahlen: Lage vorab (die Masse weichen ihnen aus), gezeichnet werden sie nach den Massen
    const angles = [];
    for (const bend of g.bends) {
      if (!showAngle(bend.A)) continue;
      const c = toPx(view, bend.c);
      const m = toPx(view, bend.mid);
      const dx = m.x - c.x;
      const dy = m.y - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = size * 0.9 * grow;
      const txt = `${Math.round(Math.abs(bend.A) * 10) / 10}°`; // wie im Editor: 22.5° bleibt 22.5°
      const hw = textW(txt, sA) / 2 + 1;
      // im Bild halten (im Druck schneidet der Rand sonst «135°» an)
      const clampY = (v) => Math.min(height - Math.max(size * 0.45, sA * 0.5), Math.max(size * 0.55, sA * 0.55, v));
      const at = (o) => ({ x: Math.min(width - hw, Math.max(hw, m.x + (dx / len) * o)), y: clampY(m.y + (dy / len) * o) });
      let p = at(off);
      // Haken am Stabende: die Zahl ist breiter als der Abstand zur Biegung, und das Festhalten am Rand schiebt sie
      // zurück – sie läge auf dem Stab («135°» durchgestrichen, OZ-2). Dann weiter hinaus und, wo das nicht reicht, quer
      // dazu, bis sie frei neben dem Stab steht.
      const w2 = textW(txt, sA) / 2;
      const h2 = sA * 0.37; // Ziffernhöhe um die Mitte (dy 0.35em)
      const onBar = (q) => {
        const k = [{ x: q.x - w2, y: q.y - h2 }, { x: q.x + w2, y: q.y - h2 }, { x: q.x + w2, y: q.y + h2 }, { x: q.x - w2, y: q.y + h2 }];
        const inside = (pt) => pt.x > k[0].x && pt.x < k[2].x && pt.y > k[0].y && pt.y < k[2].y;
        return pathPx.some((pt, j) => j > 0 && (inside(pt) || k.some((e, i) => segSeg(e, k[(i + 1) % 4], pathPx[j - 1], pt) < sw / 2 + 1)));
      };
      if (onBar(p)) {
        const step = sA * 0.25;
        const tries = [];
        for (let k = 1; k <= 12; k++) tries.push(at(off + k * step));
        for (let k = 1; k <= 12; k++) tries.push({ x: p.x, y: clampY(p.y + (dy > 0 ? 1 : -1) * k * step) }, { x: p.x, y: clampY(p.y - (dy > 0 ? 1 : -1) * k * step) });
        p = tries.find((q) => !onBar(q)) || p;
      }
      angles.push({ x: p.x, y: p.y, txt });
    }
    // Biegungen mit einer anderen Rolle als die Position: Kurzbezeichnung innen an der Biegung («d1»; eigener Ø als
    // Biegerollenradius in cm, «r = 6», RL 4.3.3)
    const rollMarks = [];
    for (const bend of g.bends) {
      if (bend.roll === undefined || String(rollNorm(bend.roll, ds)) === String(rollNorm(rolle, ds))) continue;
      const c = toPx(view, bend.c);
      const m = toPx(view, bend.mid);
      const len = Math.hypot(c.x - m.x, c.y - m.y) || 1;
      const off = size * 0.75 * grow;
      rollMarks.push({ x: c.x + ((c.x - m.x) / len) * off, y: c.y + ((c.y - m.y) / len) * off, txt: rollFormLabel(bend.roll), ux: (c.x - m.x) / len, uy: (c.y - m.y) / len });
    }
    const overlap = (p, q, m = -1) => p.x0 < q.x1 + m && p.x1 > q.x0 - m && p.y0 < q.y1 + m && p.y1 > q.y0 - m;
    // grössere Winkel und Rollen (minFont): berührt eine Rolle eine Gradzahl (spitze Biegung), rückt sie weiter hinein
    if (grow > 1) {
      for (const q of rollMarks) {
        for (let k = 0; k < 8 && angles.some((p) => overlap(boxAt(q.x, q.y, q.txt, sA), boxAt(p.x, p.y, p.txt, sA), 1)); k++) {
          q.x += q.ux * sA * 0.25;
          q.y += q.uy * sA * 0.25;
        }
      }
    }
    const reserved = [...angles.map((q) => boxAt(q.x, q.y, q.txt, sA)), ...rollMarks.map((q) => boxAt(q.x, q.y, q.txt, sA))];
    // Masse: neben dem Schenkel, entlang des Schenkels gedreht – die langen zuerst. Läge ein Mass dort auf fremden
    // Stabteilen, einer Gradzahl oder einem anderen Mass (Haken in der Bügelecke: die Zahl klemmt zwischen den
    // Hakenstrichen; kurze Schräge einer Kröpfung), kommt es später waagrecht an einen freien Platz in der Nähe, mit
    // kurzer Hinweislinie zum Schenkel.
    const moved = [];
    const dims = []; // gesetzte Masse { idx, txt, x, y }
    const items = g.legs.map((leg, idx) => {
      // nach einem Haken liegt der Eckpunkt nicht auf der Schenkelachse: dort zählt der Anfang des geraden Stücks
      const a = vAdd(toPx(view, idx > 0 && Math.abs(legs[idx - 1].A) > 90.5 ? leg.a : leg.start), shiftOf(idx));
      const b = vAdd(toPx(view, leg.end), shiftOf(idx));
      const n = outwardNormal(a, b, center);
      const off = size * 0.75;
      const angle = readableAngle(Math.atan2(b.y - a.y, b.x - a.x) / DEG);
      return { leg, idx, txt: cmText(leg.L), angle, T: { x: (a.x + b.x) / 2 + n.x * off, y: (a.y + b.y) / 2 + n.y * off } };
    });
    for (const it of items.slice().sort((p, q) => q.leg.L - p.leg.L || p.idx - q.idx)) {
      const { leg, txt, angle, T } = it;
      // gleiche Zahl dicht daneben nur einmal – nur bei den zwei Haken an einer Bügelecke (erster und letzter Schenkel,
      // auch versetzt gezeichnet); gleich lange Nachbarn sonst (Treppe, Z 15/15/15) tragen jeder ihr Mass
      const hook = (k) => k === 0 || k === g.legs.length - 1;
      if (g.legs.length > 2 && hook(it.idx) && dims.some((p) => hook(p.idx) && p.idx !== it.idx && p.txt === txt && Math.hypot(p.x - T.x, p.y - T.y) < size * 2.6)) continue;
      dims.push({ idx: it.idx, txt, x: T.x, y: T.y });
      const box = boxAt(T.x, T.y, txt, size, angle);
      let clash = false;
      if (g.legs.length > 1) {
        const half = Math.max(0, (textW(txt, size) - size) / 2);
        const tv = { x: Math.cos(angle * DEG) * half, y: Math.sin(angle * DEG) * half };
        const ta = { x: T.x - tv.x, y: T.y - tv.y };
        const tb = { x: T.x + tv.x, y: T.y + tv.y };
        for (let j = 1; j < pathPx.length && !clash; j++) {
          if (j > leg.ia && j <= leg.ib) continue; // das eigene gerade Stück
          clash = segSeg(ta, tb, pathPx[j - 1], pathPx[j]) < size * 0.42 + sw / 2;
        }
        clash = clash || [...boxes, ...reserved].some((q) => overlap(box, q, size * 0.25)); // auch dicht daneben («10 30» läse sich als 1030)
      }
      if (clash) {
        placed.push({ x: T.x, y: T.y, txt });
        moved.push({ a: vAdd(toPx(view, leg.a), shiftOf(leg.i)), b: vAdd(toPx(view, leg.b), shiftOf(leg.i)), txt, T, angle });
      } else {
        once(T.x, T.y, txt, { size, angle });
      }
    }
    for (const q of angles) once(q.x, q.y, q.txt, { size: sA, color: COLORS.angle, cls: 'lbl angle' });
    for (const q of rollMarks) once(q.x, q.y, q.txt, { size: sA, color: COLORS.angle, cls: 'lbl roll' }); // so gross wie die Winkel
    if (opts.rollLabel !== false && rolle && rollNorm(rolle, ds) !== 'd3' && g.bends.length) {
      const rt = rollFormLabel(rolle);
      const x = width - 4 - textW(rt, sR) / 2;
      const y = height - Math.max(10, sR * 0.6);
      boxes.push(boxAt(x, y, rt, sR));
      parts.push(label(x, y, rt, { size: sR, color: COLORS.angle, cls: 'lbl roll' }));
    }
    for (const mv of moved) {
      const w = textW(mv.txt, size) + 2;
      const m = { x: (mv.a.x + mv.b.x) / 2, y: (mv.a.y + mv.b.y) / 2 };
      const sl = vDist(mv.a, mv.b) || 1;
      let best = null;
      for (let r = size * 1.1; r <= size * 6 && !(best && best.cost < r); r += size * 0.3) {
        for (let k = 0; k < 16; k++) {
          const T = { x: m.x + r * Math.cos(k * Math.PI / 8), y: m.y + r * Math.sin(k * Math.PI / 8) };
          const bx = boxAt(T.x, T.y, mv.txt, size);
          if (bx.x0 < 1 || bx.y0 < 1 || bx.x1 > width - 1 || bx.y1 > height - 1) continue;
          if (boxes.some((q) => overlap(bx, q, 1))) continue;
          const half = Math.max(0, (w - size) / 2);
          const ta = { x: T.x - half, y: T.y };
          const tb = { x: T.x + half, y: T.y };
          let free = true;
          for (let j = 1; j < pathPx.length && free; j++) free = segSeg(ta, tb, pathPx[j - 1], pathPx[j]) >= size / 2 + sw / 2 + 1;
          if (!free) continue;
          // Hinweislinie zum nächsten Punkt des Schenkels; kreuzt sie einen Stabteil, zählt der Platz als weiter weg
          const along = Math.min(sl, Math.max(0, ((T.x - mv.a.x) * (mv.b.x - mv.a.x) + (T.y - mv.a.y) * (mv.b.y - mv.a.y)) / sl));
          const foot = { x: mv.a.x + (mv.b.x - mv.a.x) * along / sl, y: mv.a.y + (mv.b.y - mv.a.y) * along / sl };
          const u = vUnit(T.x - foot.x, T.y - foot.y);
          const reach = Math.min(w / 2 / Math.max(1e-6, Math.abs(u.x)), size / 2 / Math.max(1e-6, Math.abs(u.y)));
          const la = vAdd(foot, u, sw / 2 + 1.5);
          const lb = vAdd(T, u, -reach - 1);
          let cross = 0;
          for (let j = 1; j < pathPx.length; j++) if (segSeg(la, lb, pathPx[j - 1], pathPx[j]) < sw / 2 + 0.5) cross++;
          const cost = r + cross * size * 2;
          if (!best || cost < best.cost - 1e-9) best = { T, cost, la, lb, bx };
        }
      }
      if (!best) { // kein freier Platz: wie bisher neben dem Schenkel
        parts.push(label(mv.T.x, mv.T.y, mv.txt, { size, angle: mv.angle }));
        continue;
      }
      boxes.push(best.bx);
      if (vDist(best.la, best.lb) > 2) parts.push(`<line class="lead" x1="${r1(best.la.x)}" y1="${r1(best.la.y)}" x2="${r1(best.lb.x)}" y2="${r1(best.lb.y)}" stroke="${COLORS.label}" stroke-width="${r1(Math.max(0.7, size * 0.055))}" stroke-linecap="round"/>`);
      parts.push(label(best.T.x, best.T.y, mv.txt, { size }));
    }
  }
  const size = opts.fixedSize === false ? '' : ` width="${width}" height="${height}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"${size} font-family="Arial, Helvetica, sans-serif">${parts.join('')}</svg>`;
}

// Form als Text wie in BenderPro: Schenkel in cm mit «-» verbunden (z. B. 45-15-54-50)
export function formText(schenkel) {
  return cleanLegs(schenkel).map((s) => cmText(s.L)).join('-');
}

// ---------- Ziehen in der Skizze (reine Rechnung, ohne DOM) ----------
// Länge: Verschiebung des Zeigers in Richtung des Schenkels, auf step mm gerundet (1 cm, mit Umschalt 5 cm).
// Liegt L0 nicht auf dem Raster (z. B. 1234 mm), springt der Wert nie gegen die Zugrichtung.
export function lengthFromDrag(L0, dir, p0, p, { step = 10, min = 10, max = Infinity } = {}) {
  const d = (p.x - p0.x) * dir.x + (p.y - p0.y) * dir.y;
  let L = Math.round((L0 + d) / step) * step;
  if ((L - L0) * d < 0) L = L0;
  return Math.min(Math.max(max, L0), Math.max(min, L));
}

// Winkel nach Schenkel i: Richtung vom Eckpunkt zum Zeiger gegenüber der Richtung des Schenkels.
// Positiv = im Uhrzeigersinn (y nach oben), auf step Grad gerundet (15°, mit Alt 1°), Bereich (−180, 180].
// offset (Grad) wird vor dem Runden addiert: der Startversatz aus angleDragOffset(), damit der Winkel beim Anfassen
// nicht springt, wenn der Griff nicht genau auf der Richtung des folgenden Schenkels liegt.
// from: Winkel beim Anfassen – liegt er nicht auf dem Raster (50°, 160°), springt der Wert nie gegen die Drehrichtung.
export function angleFromDrag(corner, dir, p, { step = 15, offset = 0, from = null } = {}) {
  const h = Math.atan2(dir.y, dir.x);
  const phi = Math.atan2(p.y - corner.y, p.x - corner.x);
  let raw = ((h - phi) / DEG + offset) % 360;
  if (raw > 180) raw -= 360;
  if (raw <= -180) raw += 360;
  let a = Math.round(raw / step) * step;
  if (from !== null) {
    // Seite behalten: 180° bekommt das Vorzeichen der Biegung beim Anfassen, und über 180° hinaus bleibt der Winkel
    // bei 180° stehen. Sonst kippte ein Haken gegen den Uhrzeigersinn bei 180° auf die andere Seite (+180°) bzw.
    // sprang weitergezogen dorthin (+165°) – eine Biegung über 180° gibt es nicht. Durch 0° (gerade) darf die
    // Biegung die Seite wechseln.
    const side = from < 0 ? -1 : 1;
    if (Math.abs(a) >= 180) a = 180 * side;
    else if (a && Math.sign(a) === -side && Math.abs(a) + Math.abs(from) > 180) a = 180 * side;
    const turn = (x) => { let v = (x - from) % 360; if (v > 180) v -= 360; if (v <= -180) v += 360; return v; };
    if (turn(a) * turn(raw) < 0) a = from;
  } else if (a === -180) {
    a = 180;
  }
  return a === 0 ? 0 : a; // kein −0
}

// Startversatz beim Anfassen eines Winkelgriffs: heutiger Winkel A minus der Winkel, den der Zeiger an der Stelle p
// (ungerundet) ergäbe. Mit diesem Versatz liefert angleFromDrag() am Startpunkt genau A.
export function angleDragOffset(corner, dir, p, A) {
  let o = (A - angleFromDrag(corner, dir, p, { step: 1e-9 })) % 360;
  if (o > 180) o -= 360;
  if (o <= -180) o += 360;
  return o;
}

// nächster erlaubter Wert (z. B. Hakenwinkel 90/135/180)
export function nearestChoice(value, choices) {
  if (!choices || !choices.length) return value;
  return choices.reduce((best, c) => (Math.abs(c - value) < Math.abs(best - value) ? c : best), choices[0]);
}
