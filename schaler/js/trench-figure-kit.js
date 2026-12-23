// Schaler – Werkzeug der Skizzen zum Grabenverbau (trench-figure.js, trench-figure-front.js):
// Zeichenstil aus sketch-style.js (Farben, Linienstärken, Schraffuren, Papier), dazu
//   Text mit Schild in Papierfarbe, Pfeile, Massketten, Bruchlinien
//   Bauteile mit Klassen sk-* (dunkles Farbschema der Stile „Einfach“ und „Schraffur“, css/schaler.css)
//   Bodensignatur aus φ (wie bei Grundbauer: Ton, Schluff, Sand, kiesiger Sand, Kies)
//   Verbau im Grundriss (waagrechter Schnitt): Dielen bzw. Spundbohlen als gekantetes Profil, Rühlwandträger mit
//   Holzbohlen, Longarine in Draufsicht, Spriesse abgebrochen
// Linienstärken wie im Plan: geschnitten breit (lw.cut), Ansicht mittel (lw.edge), Masse und Hilfslinien fein.
// Die Profile sind überhöht gezeichnet (sonst wären sie im Massstab des Grabens nur Striche).
import { fixed, escapeHtml } from '../shared/format.js';
import { dimLine, dimSlash, extLine, DIM_STYLE } from '../shared/dimension.js';
import { profileGeometry } from '../shared/steel-sections.js';
import { sketchKit } from './sketch-style.js';
import { thinDims } from './figure-kit.js';
import { wallValues } from './trench.js';
import { channelStrut, channelTubeD, slabProp, PROP_TUBE_D, timberStrut } from './trench-struts.js';
import { L } from './i18n.js';

export const r1 = (v) => Math.round(v * 10) / 10;
export const f = (v, d = 2) => fixed(v, d);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const textWidth = (s, size) => String(s).replace(/_/g, '').length * size * 0.56;
// Ein Massstab für alle Querschnitte einer Skizze (Wand, Träger, Longarine, Spriess): gegenüber Tiefe und Breite des
// Grabens überhöht (gain · k), untereinander aber im richtigen Verhältnis (Wunsch des Nutzers vom 12.12.2026; vorher
// hatte jedes Bauteil eigene Grenzen, und alle Rundrohre ab ROR 159 sahen gleich aus). Das grösste Bauteil wird
// höchstens maxPx gross, das kleinste mindestens minPx; geht beides nicht, gilt maxPx. Gibt mm → px zurück.
export function memberScale(sizes, k, { gain, minPx, maxPx }) {
  const v = sizes.filter((x) => Number.isFinite(x) && x > 0);
  const e0 = (k * gain) / 1000;
  const e = v.length ? Math.min(Math.max(e0, minPx / Math.min(...v)), maxPx / Math.max(...v)) : e0;
  return (mm) => mm * e;
}
export const unitsOf = (r) => (r.soldier ? { R: 'kN', M: 'kNm', per: L('je Träger', 'per pile') } : { R: 'kN/m', M: 'kNm/m', per: L('je m Wand', 'per m of wall') });

// Bodenart für die Signatur: weicher bindiger Boden (Grundbruch gerechnet) als Ton, sonst nach dem Reibungswinkel
export function soilKindOf(t) {
  if (t.heave && t.heave.on) return 'clay';
  if (t.kMode !== 'phi' || !Number.isFinite(t.phi)) return 'sand';
  return t.phi >= 35 ? 'gravel' : t.phi >= 32.5 ? 'gsand' : t.phi < 20 ? 'clay' : t.phi < 27.5 ? 'silt' : 'sand';
}

// Abmessungen der Bauteile in mm (mit Ersatzwerten, falls ein Profil fehlt)
export function memberGeo(t) {
  const w = profileGeometry(t.waler.profile) || { kind: 'I', h: 160, b: 160, tw: 8, tf: 13 };
  // Kanalstrebe: Stellrohr und Spindel; Deckenstütze: Aussenrohr (Durchmesser für die Skizze, trench-struts.js)
  const cs = channelStrut(t.strut.profile);
  const sp = !cs && slabProp(t.strut.profile);
  // Holz: Rundholz (d) bzw. Kantholz (b), ohne Kopfplatten
  const ts = !cs && !sp && timberStrut(t.strut.profile);
  const s = cs ? { kind: 'CHS', special: 'channel', h: channelTubeD(cs), b: channelTubeD(cs), D: channelTubeD(cs), t: 4, spindle: cs.d }
    : sp ? { kind: 'CHS', special: 'prop', h: PROP_TUBE_D, b: PROP_TUBE_D, D: PROP_TUBE_D, t: 3 }
    : ts ? { kind: ts.shape === 'round' ? 'CHS' : 'RECT', special: 'timber', shape: ts.shape, h: ts.d || ts.b, b: ts.d || ts.b, D: ts.d || ts.b, t: (ts.d || ts.b) / 2 }
    : profileGeometry(t.strut.profile) || { kind: 'CHS', h: 160, b: 160, D: 160, t: 5 };
  const p = profileGeometry(t.post.profile) || { kind: 'I', h: 200, b: 200, tw: 9, tf: 15 };
  const v = wallValues(t.sheet.profile) || { h: 80, b: 600, t: 6, family: 'KD' };
  // Kanaldielen und Leichtprofile: Tröge gleich gerichtet; Spundbohlen (U, Z): Wellen abwechselnd
  return { waler: w, strut: s, post: p, sheet: { h: v.h, b: v.b, t: v.t, wave: ['LARSSEN', 'HOESCH', 'VL', 'ZZ'].includes(v.family) } };
}

// Zahlenschilder ohne Überdeckung: gesetzte Kästen merken
export function overlaps(placed, box) {
  return placed.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3]);
}

// Extremwerte je Feld (Buckel) und Werte an den Stützen
export function keyValues(pts, keys, vmax, atSupports) {
  const small = (v) => Math.abs(v) < 0.03 * vmax;
  const found = [];
  if (atSupports) for (const k of keys) {
    const q = pts.find((x) => Math.abs(x.s - k) < 1e-9);
    if (q && !small(q.v)) found.push(q);
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const inside = pts.filter((q) => q.s > keys[i] + 1e-6 && q.s < keys[i + 1] - 1e-6);
    if (!inside.length) continue;
    const ends = pts.filter((q) => Math.abs(q.s - keys[i]) < 1e-9 || Math.abs(q.s - keys[i + 1]) < 1e-9).map((q) => q.v);
    const hi = inside.reduce((m, q) => (q.v > m.v ? q : m));
    const lo = inside.reduce((m, q) => (q.v < m.v ? q : m));
    const tol = 0.02 * vmax;
    if (!small(hi.v) && hi.v > Math.max(...ends) + tol) found.push(hi);
    if (!small(lo.v) && lo.v < Math.min(...ends) - tol) found.push(lo);
  }
  return found;
}

export function trenchKit(id) {
  const S = sketchKit(id);
  const { pal, lw } = S;
  const sig = S.def.sig;
  const sigOp = S.def.sigOp;

  // ---------- Text ----------
  const ital = (a) => (S.italic ? `<tspan font-style="italic">${a}</tspan>` : a);
  // Index nach „_“ tiefgestellt, Formelzeichen kursiv (auch ein einzelnes Zeichen vor „ = “)
  // Minuszeichen statt Bindestrich vor einer Zahl (TB11: „R_A = −150.27 kN/m“)
  const rich = (s) => escapeHtml(s).replace(/(^|[\s=(])-(?=\.?\d)/g, '$1−')
    .replace(/([A-Za-zσγ])_([A-Za-z0-9]+)/g, (m, a, b) => `${ital(a)}<tspan dy="3" font-size="0.75em">${b}</tspan><tspan dy="-3">​</tspan>`)
    .replace(/(^|[ (])([A-Za-zαℓ])(?= = )/g, (m, a, b) => `${a}${ital(b)}`);
  const txt = (x, y, s, { anchor = 'start', size = 11, color = pal.ink, cls = 'sk-text', weight = '' } = {}) => `<text class="${cls}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}>${rich(s)}</text>`;
  const boxOf = (x, y, s, size, anchor) => {
    const w = textWidth(s, size) + 6;
    return [anchor === 'end' ? x - w + 3 : anchor === 'middle' ? x - w / 2 : x - 3, y - size * 0.95, w, size * 1.3];
  };
  const plate = (x, y, s, size = 11, anchor = 'start') => {
    const b = boxOf(x, y, s, size, anchor);
    return `<rect class="sk-paper" x="${r1(b[0])}" y="${r1(b[1])}" width="${r1(b[2])}" height="${r1(b[3])}" rx="2" fill="${pal.paper}" fill-opacity="0.92"/>`;
  };
  const label = (x, y, s, opts = {}) => plate(x, y, s, opts.size || 11, opts.anchor || 'start') + txt(x, y, s, opts);
  // Schild nur, wenn der Platz frei ist (placed: Liste der gesetzten Kästen)
  const labelFree = (placed, x, y, s, opts = {}) => {
    const b = boxOf(x, y, s, opts.size || 11, opts.anchor || 'start');
    if (overlaps(placed, b)) return '';
    placed.push(b);
    return label(x, y, s, opts);
  };
  // Farben und Klassen der Beschriftung je Grösse
  const T = {
    ink: { color: pal.ink, cls: 'sk-text' },
    muted: { color: pal.muted, cls: 'sk-muted' },
    load: { color: pal.load, cls: 'sk-load-text' },
    earth: { color: pal.earth, cls: 'sk-moment-text' },
    react: { color: pal.react, cls: 'sk-react-text' },
    brace: { color: pal.brace, cls: 'sk-brace-text' },
    shear: { color: pal.shear, cls: 'sk-shear-text' },
    moment: { color: pal.moment, cls: 'sk-moment-text' },
  };

  // ---------- Linien, Pfeile ----------
  const line = (x1, y1, x2, y2, { color = pal.ink, width = lw.thin, cls = 'sk-beam', dash = '', cap = '' } = {}) => `<line class="${cls}" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}/>`;
  function arrow(x1, y1, x2, y2, color, { width = 1.5, head = 7, cls = '' } = {}) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const hx1 = x2 - head * Math.cos(a - 0.4);
    const hy1 = y2 - head * Math.sin(a - 0.4);
    const hx2 = x2 - head * Math.cos(a + 0.4);
    const hy2 = y2 - head * Math.sin(a + 0.4);
    return `<g class="${cls}"><line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2 - 0.6 * head * Math.cos(a))}" y2="${r1(y2 - 0.6 * head * Math.sin(a))}" stroke="${color}" stroke-width="${width}"/><path d="M${r1(x2)},${r1(y2)} L${r1(hx1)},${r1(hy1)} L${r1(hx2)},${r1(hy2)} Z" fill="${color}"/></g>`;
  }
  // Wellenlinie von (xa, y) nach (xb, y) als Fortsetzung eines Pfads (Bruchkante, Unterkante des Bodens)
  const wavy = (xa, xb, y, amp = 2.6, step = 16) => {
    const n = Math.max(2, Math.round(Math.abs(xb - xa) / step));
    const dx = (xb - xa) / n;
    let d = '';
    for (let i = 0; i < n; i++) d += ` Q${r1(xa + (i + 0.5) * dx)},${r1(y + (i % 2 ? -amp : amp) * 2)} ${r1(xa + (i + 1) * dx)},${r1(y)}`;
    return d;
  };
  // Bruchlinie (Bauteil läuft weiter): feine Linie mit Zacke
  const breakV = (x, y1, y2) => {
    const ym = (y1 + y2) / 2;
    return `<path class="sk-break" d="M${r1(x)},${r1(y1 - 7)} V${r1(ym - 7)} l-4.5,4 l9,6 l-4.5,4 V${r1(y2 + 7)}" fill="none" stroke="${pal.muted}" stroke-width="${lw.thin + 0.2}" stroke-linejoin="round"/>`;
  };
  // Gelände bzw. Sohle: Linie mit Erdkamm
  const comb = (x0, x1, y) => {
    let d = '';
    for (let x = x0 + 5; x <= x1 - 2; x += 9) d += `M${r1(x)},${r1(y + 1)} l-5.5,5.5`;
    return d ? `<path class="sk-comb" d="${d}" fill="none" stroke="${pal.ground}" stroke-width="${r1(lw.hatch + 0.3)}" stroke-opacity="0.8"/>` : '';
  };
  const ground = (x0, x1, y, withComb = true) => `<line class="sk-ground" x1="${r1(x0)}" y1="${r1(y)}" x2="${r1(x1)}" y2="${r1(y)}" stroke="${pal.ground}" stroke-width="${lw.ground}"/>${withComb ? comb(x0, x1, y) : ''}`;

  // ---------- Flächen ----------
  const geom = (shape) => (shape.d !== undefined ? ['path', `d="${shape.d}"`]
    : shape.points ? ['polygon', `points="${shape.points.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}"`]
      : shape.r !== undefined ? ['circle', `cx="${r1(shape.cx)}" cy="${r1(shape.cy)}" r="${r1(shape.r)}"`]
        : ['rect', `x="${r1(shape.x)}" y="${r1(shape.y)}" width="${r1(Math.max(0, shape.w))}" height="${r1(Math.max(0, shape.h))}"`]);
  // Bauteile: Material (Grundfarbe, Schraffur), Klassen für Fläche und Umriss, Linie
  const MAT = {
    steel: { mat: 'steel', fill: 'sk-steel', edge: 'sk-brace-out', stroke: pal.steelLine, w: lw.cut },
    steelView: { mat: 'steelView', fill: 'sk-old', edge: 'sk-brace-out', stroke: pal.steelLine, w: lw.edge },
    timber: { mat: 'timber', fill: 'sk-wood', edge: 'sk-wood-line', stroke: pal.woodLine, w: lw.cut },
    timberLong: { mat: 'timberLong', fill: 'sk-wood-face', edge: 'sk-wood-line', stroke: pal.woodLine, w: lw.edge },
    strut: { mat: 'steelView', fill: 'sk-old', edge: 'sk-brace-in', stroke: pal.brace, w: lw.edge + 0.2 },
    strutCut: { mat: 'steel', fill: 'sk-steel', edge: 'sk-brace-in', stroke: pal.brace, w: lw.edge + 0.2 },
  };
  // fill, stroke: eigene Farben statt der des Materials (Bauteil in der Farbe des Herstellers, trench-figure-box.js)
  function part(kind, shape, { width = null, hatch = true, fill = null, stroke = null } = {}) {
    const m = MAT[kind];
    const [tag, a] = geom(shape);
    const h = hatch ? S.hatch(m.mat) : null;
    const sw = width === null ? m.w : width;
    return `<${tag} class="${m.fill}" ${a} fill="${fill || S.base(m.mat)}" stroke-width="0"/>`
      + (h ? `<${tag} ${a} fill="${h}"/>` : '')
      + (sw ? `<${tag} class="${m.edge}" ${a} fill="none" stroke="${stroke || m.stroke}" stroke-width="${r1(sw)}" stroke-linejoin="round"/>` : '');
  }
  // Sechskantmutter von der Seite auf der Spindel (Achse waagrecht bei cy): Ecken gefast, die drei sichtbaren Flächen
  // durch zwei feine Linien getrennt; x0..x0 + len, Höhe h
  // handle: Knebel quer durch die Mutter (Stellmutter der Spindel, von Hand bzw. mit dem Hammer gedreht), Enden rund
  function nutSide(x0, cy, len, h, { handle = false } = {}) {
    const c = Math.min(1.2, len * 0.2, h * 0.15);
    const x1 = x0 + len;
    const d = `M${r1(x0 + c)},${r1(cy - h / 2)} H${r1(x1 - c)} L${r1(x1)},${r1(cy - h / 2 + c)} V${r1(cy + h / 2 - c)} L${r1(x1 - c)},${r1(cy + h / 2)} H${r1(x0 + c)} L${r1(x0)},${r1(cy + h / 2 - c)} V${r1(cy - h / 2 + c)} Z`;
    const xm = (x0 + x1) / 2;
    const e = h * 0.5 + clamp(h * 0.24, 2.2, 4.5);
    return (handle ? `<path class="sk-brace-out sk-nut-handle" d="M${r1(xm)},${r1(cy - e)} V${r1(cy + e)}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(clamp(len * 0.34, 1.5, 2.4))}" stroke-linecap="round"/>` : '')
      + part('steelView', { d }, { width: lw.edge })
      + `<path class="sk-brace-out" d="M${r1(x0 + 0.6)},${r1(cy - h / 4)} H${r1(x1 - 0.6)} M${r1(x0 + 0.6)},${r1(cy + h / 4)} H${r1(x1 - 0.6)}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.hatch}"/>`;
  }
  // Spindel von der Seite (Achse waagrecht bei cy) von x0 bis x1, Aussendurchmesser d: Trapezgewinde – der Umriss
  // zeigt die Gänge als flache Zähne (oben und unten um eine halbe Steigung versetzt), dazwischen die Flanken als
  // feine schräge Striche. dir −1: Linksgewinde. Eigene Zeichnung, Steigung nur angedeutet.
  function spindle(x0, x1, cy, d, { dir = 1 } = {}) {
    const len = x1 - x0;
    if (len < 3 || d < 2) return '';
    const n = Math.max(2, Math.round(len / clamp(d * 0.4, 2.3, 3.6)));
    const p = len / n;
    const ro = d / 2;
    const rc = ro - clamp(d * 0.11, 0.55, 1.3);
    const sh = dir > 0 ? 0 : p / 2;
    const edge = (yc, yo, off) => {
      const pts = [];
      for (let i = -1; i <= n; i++) {
        const x = x0 + i * p + off;
        for (const [u, y] of [[0.1, yc], [0.3, yo], [0.7, yo], [0.9, yc]]) pts.push([clamp(x + u * p, x0, x1), y]);
      }
      return pts;
    };
    const top = edge(cy - rc, cy - ro, sh);
    const bot = edge(cy + rc, cy + ro, p / 2 - sh).reverse();
    const P = (q) => q.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' L');
    let fl = '';
    for (let i = -1; i <= n; i++) {
      const xt = x0 + i * p + sh + 0.5 * p;
      const xb = xt + dir * p / 2;
      if (Math.min(xt, xb) > x0 + 0.4 && Math.max(xt, xb) < x1 - 0.4) fl += `M${r1(xt)},${r1(cy - ro)} L${r1(xb)},${r1(cy + ro)}`;
    }
    return part('steelView', { d: `M${r1(x0)},${r1(cy - rc)} L${P(top)} L${r1(x1)},${r1(cy - rc)} V${r1(cy + rc)} L${P(bot)} L${r1(x0)},${r1(cy + rc)} Z` }, { width: lw.thin + 0.2 })
      + (fl ? `<path class="sk-brace-out sk-thread-line" d="${fl}" fill="none" stroke="${pal.steelLine}" stroke-width="${lw.hatch}"/>` : '');
  }
  // Kopfplatte eines Spriesses von der Seite an der Stelle x (Dicke pw, Höhe h um cy), geschnitten gezeichnet (dunkel),
  // Ecken leicht gerundet; neck > 0: Aufnahme (kurzer Bund) zwischen Platte und Spindel bzw. Rohr, Richtung dir
  function headPlate(x, cy, pw, h, { neck = 0, dir = 1, dn = 0 } = {}) {
    let g = '';
    if (neck > 0 && dn > 0) g += part('steelView', { x: dir > 0 ? x + pw : x - neck, y: cy - dn / 2, w: neck, h: dn }, { width: lw.thin + 0.2 });
    return g + `<rect class="sk-steel" x="${r1(x)}" y="${r1(cy - h / 2)}" width="${r1(pw)}" height="${r1(h)}" rx="0.8" fill="${S.base('steel')}" stroke-width="0"/>`
      + `<rect class="sk-brace-out" x="${r1(x)}" y="${r1(cy - h / 2)}" width="${r1(pw)}" height="${r1(h)}" rx="0.8" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(lw.thin + 0.3)}" stroke-linejoin="round"/>`;
  }
  // Rohr in Ansicht: feine Lichtkante im oberen Drittel (rund statt flach), in der Farbe des Umrisses
  const tubeShine = (x0, x1, cy, d, color = pal.brace, cls = 'sk-brace-in') => (d >= 7 && x1 - x0 > 10 ? `<path class="${cls} sk-tube-shine" d="M${r1(x0 + 3)},${r1(cy - d * 0.24)} H${r1(x1 - 3)}" fill="none" stroke="${color}" stroke-width="${lw.hatch}" stroke-opacity="0.55" stroke-linecap="round"/>` : '');
  // Bodensignatur (eigene Muster für kiesigen Sand und Schluff, sonst die des Stils)
  const dot = (x, y, r = 0.85) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="${sig}" fill-opacity="${sigOp}"/>`;
  const ring = (x, y, r) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="none" stroke="${sig}" stroke-width="${r1(lw.hatch + 0.25)}" stroke-opacity="${sigOp}"/>`;
  const dash = (x1, y1, x2, y2) => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${sig}" stroke-width="${r1(lw.hatch + 0.25)}" stroke-opacity="${sigOp}" stroke-linecap="round"/>`;
  function soilHatch(kind) {
    if (!S.hatched) return null;
    if (kind === 'gravel') return S.hatch('gravel');
    if (kind === 'clay') return S.hatch('clay');
    if (kind === 'gsand') {
      const t = 30;
      return S.pattern('kiessand', t, t, [[0.3, 0.3, 2.1], [0.76, 0.74, 1.8]].map(([x, y, r]) => ring(x * t, y * t, r)).join('')
        + [[0.1, 0.12], [0.62, 0.1], [0.86, 0.36], [0.5, 0.48], [0.1, 0.62], [0.34, 0.8], [0.6, 0.92], [0.9, 0.9]].map(([x, y]) => dot(x * t, y * t)).join(''));
    }
    if (kind === 'silt') {
      const u = 20;
      const v = 13;
      return S.pattern('schluff', u, v, dash(1.5, v * 0.25, u * 0.5 - 2, v * 0.25) + dash(u * 0.5 + 1.5, v * 0.75, u - 2, v * 0.75), 'rotate(-45)');
    }
    return S.hatch('soil');
  }
  function soil(kind, shape) {
    const [tag, a] = geom(shape);
    const h = soilHatch(kind);
    return `<${tag} class="sk-rock" ${a} fill="${S.base('soil')}" stroke-width="0"/>` + (h ? `<${tag} ${a} fill="${h}"/>` : '');
  }
  // Kraftfläche auf Papier (darunterliegende Signatur abgedeckt)
  const force = (kind, points, cls, angle = 0) => `<polygon class="sk-paper" points="${points.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}" fill="${pal.paper}"/>` + S.force(kind, { points }, { cls, angle });

  // ---------- Masse ----------
  const dimText = (x, y, text, rot = false) => `<text class="dim-text" x="${r1(x)}" y="${r1(y)}" font-size="${DIM_STYLE.size}" text-anchor="middle" fill="${DIM_STYLE.text}"${rot ? ` transform="rotate(-90 ${r1(x)} ${r1(y)})"` : ''}>${escapeHtml(text).replace(/([A-Za-zσγ])_([A-Za-z0-9]+)/g, (m, a, b) => `${ital(a)}<tspan dy="3" font-size="0.75em">${b}</tspan><tspan dy="-3">​</tspan>`)}</text>`;
  // senkrechte Masskette an x über die Stellen ys (px), Texte je Abschnitt; xFrom: Hilfslinien von dort
  function vChain(x, ys, texts, xFrom = null) {
    let s = dimLine(x, ys[0] - DIM_STYLE.lineOver, x, ys[ys.length - 1] + DIM_STYLE.lineOver);
    ys.forEach((y) => {
      s += dimSlash(x, y, true);
      if (xFrom !== null) s += extLine(xFrom - DIM_STYLE.gap, y, x - DIM_STYLE.extOver, y);
    });
    // Zahl im Feld, wenn sie zwischen die Schrägstriche passt. Ein zu kleines Endfeld (z. B. 0.30 Wandkopf über
    // Gelände) trägt seine Zahl ausserhalb der Kette; ein zu kleines Feld in der Mitte bleibt ohne Zahl.
    const last = ys.length - 2;
    for (let i = 0; i <= last; i++) {
      const tw = textWidth(texts[i], DIM_STYLE.size) * 0.85;
      const d = ys[i + 1] - ys[i];
      let ym = null;
      if (d >= tw + 2 || (last === 0 && d >= 15)) ym = (ys[i] + ys[i + 1]) / 2;
      else if (d >= 6 && i === 0 && ys[0] - DIM_STYLE.lineOver - tw - 2 >= 3) ym = ys[0] - DIM_STYLE.lineOver - tw / 2 - 2;
      else if (d >= 6 && i === last && last > 0) ym = ys[i + 1] + DIM_STYLE.lineOver + tw / 2 + 2;
      if (ym !== null) s += dimText(x - DIM_STYLE.textGap, ym, texts[i], true);
    }
    return s;
  }
  // waagrechte Masskette an y über die Stellen xs (px); yFrom: Hilfslinien von dort (Zahl oder Funktion von x)
  function hChain(y, xs, texts, yFrom = null) {
    let s = dimLine(xs[0] - DIM_STYLE.lineOver, y, xs[xs.length - 1] + DIM_STYLE.lineOver, y);
    xs.forEach((x) => {
      s += dimSlash(x, y);
      if (yFrom !== null) {
        const y0 = typeof yFrom === 'function' ? yFrom(x) : yFrom;
        s += y0 < y ? extLine(x, y0 + DIM_STYLE.gap, x, y + DIM_STYLE.extOver) : extLine(x, y0 - DIM_STYLE.gap, x, y - DIM_STYLE.extOver);
      }
    });
    for (let i = 0; i < xs.length - 1; i++) if (xs[i + 1] - xs[i] >= textWidth(texts[i], DIM_STYLE.size) + 4) s += dimText((xs[i] + xs[i + 1]) / 2, y - DIM_STYLE.textGap, texts[i]);
    return s;
  }

  // ---------- Verbau im Grundriss (waagrechter Schnitt), Boden oben, Graben unten ----------
  // Linienzug bei x > xMax abschneiden
  const clipX = (pts, xMax) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p[0] <= xMax + 1e-6) { out.push(p); continue; }
      const q = pts[i - 1];
      if (q && q[0] < xMax - 1e-6) out.push([xMax, q[1] + ((p[1] - q[1]) * (xMax - q[0])) / (p[0] - q[0])]);
      break;
    }
    return out;
  };
  // Dielen bzw. Bohlen: Linienzüge je Profil zwischen yA (Bodenseite) und yB (Grabenseite), Breite bPx, ab xa
  function sheetRuns(xa, xb, bPx, yA, yB, wave) {
    const runs = [];
    const ym = (yA + yB) / 2;
    for (let i = 0, x = xa; x < xb - 0.5 && i < 400; i++, x += bPx) {
      const pts = wave
        ? (i % 2 ? [[0, ym], [0.2, yB], [0.8, yB], [1, ym]] : [[0, ym], [0.2, yA], [0.8, yA], [1, ym]])
        : [[0.02, yB], [0.1, yB], [0.24, yA], [0.76, yA], [0.9, yB], [0.98, yB]];
      const run = clipX(pts.map(([u, y]) => [x + u * bPx, y]), xb);
      if (run.length > 1) runs.push(run);
    }
    return runs;
  }
  // opts: X (m → px), x0, x1 dargestellter Bereich der Wand [m], y oben, soilH, t (Eingaben), r (Ergebnis), G (Profile),
  // k (px/m), posts (Lage der Träger [m]), struts (Lage der Spriesse [m]), wal [von, bis] Longarine [m], stub
  function planStrip({ X, x0, x1, y, soilH, t, r, G, k, posts, struts, wal, stub = 26 }) {
    const kind = soilKindOf(t);
    const xa = X(x0);
    const xb = X(x1);
    const yW = y + soilH; // Bodenseite der Wand
    let s = '';
    let yFace;
    const wallParts = [];
    // ein Massstab für Wand bzw. Träger, Longarine und Spriess (memberScale)
    const mp = memberScale([...(r.soldier ? [G.post.h, G.post.b] : [G.sheet.h]), G.waler.h, G.strut.h], k, { gain: 1.5, minPx: 5, maxPx: 24 });
    if (r.soldier) {
      const hp = Math.max(8, mp(G.post.h));
      const bp = Math.max(6, mp(G.post.b));
      const tf = clamp(hp * 0.16, 1.4, 3.4);
      const tw = Math.max(1.8, tf * 0.7);
      const bt = clamp(hp * 0.3, 3.5, 6);
      yFace = yW + hp;
      const yBoard = yFace - tf - bt;
      s += soil(kind, { x: xa, y, w: xb - xa, h: yBoard - y });
      // Holzbohlen der Ausfachung (längs geschnitten), hinter den grabenseitigen Flanschen
      const px = posts.map(X);
      const edges = [xa, ...px, xb];
      for (let i = 0; i < edges.length - 1; i++) {
        const a = edges[i] + (i === 0 ? 0 : tw / 2);
        const b = edges[i + 1] - (i === edges.length - 2 ? 0 : tw / 2);
        if (b - a > 1) wallParts.push(part('timberLong', { x: a, y: yBoard, w: b - a, h: bt }, { width: lw.edge }));
      }
      for (const xc of px) {
        const H = [[-bp / 2, 0], [bp / 2, 0], [bp / 2, tf], [tw / 2, tf], [tw / 2, hp - tf], [bp / 2, hp - tf], [bp / 2, hp], [-bp / 2, hp], [-bp / 2, hp - tf], [-tw / 2, hp - tf], [-tw / 2, tf], [-bp / 2, tf]];
        wallParts.push(part('steel', { points: H.map(([u, v]) => [xc + u, yW + v]) }, { width: lw.edge, hatch: false }));
      }
    } else {
      const dW = Math.max(4, mp(G.sheet.h));
      const bPx = Math.max(14, (G.sheet.b / 1000) * k);
      yFace = yW + dW + 1;
      const runs = sheetRuns(xa, xb, bPx, yW, yW + dW, G.sheet.wave);
      // Boden bis an die Wand: Unterkante folgt den Profilen
      const lower = runs.flat();
      s += soil(kind, { points: [[xa, y], [xb, y], [xb, lower.length ? lower[lower.length - 1][1] : yW], ...lower.slice().reverse(), [xa, lower.length ? lower[0][1] : yW]] });
      for (const run of runs) wallParts.push(`<polyline class="sk-brace-out" points="${run.map(([px, py]) => `${r1(px)},${r1(py)}`).join(' ')}" fill="none" stroke="${pal.steelLine}" stroke-width="${r1(lw.cut + 0.5)}" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
    s += wallParts.join('');
    // Longarine in Draufsicht: Flansche als Kanten
    const hw = Math.max(5, mp(G.waler.h));
    const tfw = clamp(hw * 0.14, 1.2, 3);
    const wa = X(Math.max(wal[0], x0));
    const wb = X(Math.min(wal[1], x1));
    s += part('steelView', { x: wa, y: yFace, w: wb - wa, h: hw });
    if (G.waler.kind !== 'U') s += line(wa, yFace + tfw, wb, yFace + tfw, { color: pal.steelLine, cls: 'sk-brace-out' });
    s += line(wa, yFace + hw - tfw, wb, yFace + hw - tfw, { color: pal.steelLine, cls: 'sk-brace-out' });
    // Spriesse: Kopfplatte, Rohr bzw. Profil, abgebrochen
    const ds = Math.max(4, mp(G.strut.h));
    const yP = yFace + hw;
    const yEnd = yP + 3 + stub;
    for (const xs of struts) {
      const xc = X(xs);
      s += part(G.strut.special === 'timber' ? 'timberLong' : 'strut', { d: `M${r1(xc - ds / 2)},${r1(yP + 3)} V${r1(yEnd)}${wavy(xc - ds / 2, xc + ds / 2, yEnd, 1.6, ds / 2)} V${r1(yP + 3)} Z` });
      if (G.strut.kind !== 'CHS' && !G.strut.special) {
        const tfs = clamp(ds * 0.16, 1.6, 2.6);
        s += line(xc - ds / 2 + tfs, yP + 3, xc - ds / 2 + tfs, yEnd, { color: pal.brace, cls: 'sk-brace-in' }) + line(xc + ds / 2 - tfs, yP + 3, xc + ds / 2 - tfs, yEnd, { color: pal.brace, cls: 'sk-brace-in' });
      }
      if (G.strut.special !== 'timber') s += part('steel', { x: xc - ds / 2 - 3.5, y: yP, w: ds + 7, h: 3 }, { width: lw.thin, hatch: false });
      s += line(xc, yFace - 3, xc, yEnd + 6, { color: pal.muted, cls: 'sk-level', dash: lw.axis });
    }
    return { svg: s, yWall: yW, yFace, yWaler: yFace + hw / 2, yPlate: yP, yEnd, hw, ds };
  }

  // ---------- <svg> ----------
  // Muster mit Klassen versehen (dunkles Farbschema der Stile ohne Papier: css/schaler.css färbt Linien um)
  function defs() {
    let d = S.defs();
    if (S.paper || !d) return d;
    const tag = (attr, color, cls) => { d = d.split(` ${attr}="${color}"`).join(` class="${cls}" ${attr}="${color}"`); };
    tag('stroke', pal.woodLine, 'sk-wood-line');
    tag('stroke', pal.steelLine, 'sk-brace-out');
    tag('stroke', pal.shear, 'sk-hatch-shear');
    tag('stroke', pal.moment, 'sk-hatch-moment');
    tag('stroke', pal.load, 'sk-hatch-load');
    if (sig !== pal.woodLine) {
      tag('stroke', sig, 'sk-comb');
      tag('fill', sig, 'sk-muted');
    }
    return d;
  }
  const open = (cls, W, H, aria) => `<svg class="diagram sk ${cls} sk-hatched${S.svgClass ? ` ${S.svgClass}` : ''}" data-style="${S.style}" viewBox="0 0 ${r1(W)} ${r1(H)}" style="--sk-w:${r1(W)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(aria)}" ${S.svgAttrs()}>${S.background(W, H)}`;
  // Papierstile bleiben im dunklen Farbschema hell: Die gemeinsame app.css färbt in .figure-box Elemente nach dem
  // Wert des Attributs um ([fill="#ffffff"] usw.) und hellt die Masse auf (line.dim-line, text.dim-text …). Gross
  // geschriebene Farbwerte und eigene Klassennamen der Masse (pdim-*) treffen diese Regeln nicht.
  const svg = (cls, W, H, aria, body) => {
    const out = thinDims(`${open(cls, W, H, aria)}${body}${defs()}</svg>`, lw);
    return S.paper ? out.replace(/="(#[0-9a-f]{6})"/g, (m, c) => `="${c.toUpperCase()}"`).replace(/class="dim-(line|tick|ext|text)"/g, 'class="pdim-$1"') : out;
  };

  return { S, pal, lw, T, txt, label, labelFree, plate, boxOf, line, arrow, wavy, breakV, comb, ground, part, nutSide, spindle, headPlate, tubeShine, soil, force, dimText, vChain, hChain, planStrip, svg };
}
