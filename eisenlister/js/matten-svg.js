// Zeichnung der Bewehrungsmatten im Stahl-Look (Entwurf Fable 02.12.2026, Galerie web/varianten/matten.html), ohne DOM.
//
//   mattenLage(m)  Lage aller Stäbe (mm): Listenmatte nach barLayout(), Lagermatten nach der Händlerliste Debrunner Acifer
//                  (Stückzahlen aus kg/Matte nachgerechnet; Z-Matten mit Randsparzone, Lage der 30-cm-Felder quer angenommen)
//   matteSvg(m, { width, height, small })  grosse Skizze: ab 420 px «Übersicht und Lupe» (Variante B), schmaler «Matte im
//                  Massrahmen» (Variante A); small = Miniskizze für Liste und Druck (reine Linien, schwarz-weiss druckbar)
import { katalogById, barLayout } from './matten.js';

const r1 = (v) => Math.round(v * 10) / 10;
const cmT = (mm) => { const v = Math.round(mm) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const mT = (mm) => (mm / 1000).toFixed(2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// =====================================================================================================================
// 1. Stablage einer Matte (mm). ys = Längsstäbe (Lage über die Breite B), xs = Querstäbe (Lage über die Länge L).
//    Listenmatte: barLayout() der App. Lagermatten nach Händlerliste Debrunner Acifer (Stückzahlen aus kg/Matte
//    nachgerechnet, Z-Matten zusätzlich aus Stossskizze und Mattenbild der Liste):
//      K 100er   n = Format / 100, Überstand 50 (K 196: 20 + 50 Stäbe = 200 m × 0.154 = 30.8 kg ✓)
//      K 150er   längs 14 Stäbe (Überstand 25), quer 33 Stäbe (Überstand 100): 136 m × 0.222 = 30.2 kg ✓
//      HX        n = Format / 150, Überstand 75 in beiden Richtungen (HX 257.63: 14 × 6.3 + 42 × 2.1 = 176.4 m ✓)
//      Z         längs 18 Stäbe: je Rand 4 dünne Stäbe im Abstand 100 (Randsparzone), dazwischen 10 dicke Stäbe
//                150/150/150/100/100/50/100/100/150/150/150 – Summe mit 2 × 25 Überstand = 2000 ✓;
//                quer 30 Stäbe (5 m), Teilung 150 mit vier 300er-Feldern. Deren Lage ist NICHT belegt (sicher: false).
// =====================================================================================================================
const Z_LAENGS = [25, 125, 225, 325, 475, 625, 775, 875, 975, 1025, 1125, 1225, 1375, 1525, 1675, 1775, 1875, 1975];
const run = (start, gaps) => { const out = [start]; for (const g of gaps) out.push(out[out.length - 1] + g); return out; };
const rep = (n, v) => Array(n).fill(v);
export function mattenLage(m) {
  const uni = (n, ue, e, ds) => Array.from({ length: n }, (_, i) => ({ p: ue + i * e, ds }));
  if (m.art === 'liste') {
    const l = barLayout(m.B, m.laengs.e);
    const q = barLayout(m.L, m.quer.e);
    return { FL: m.L, FB: m.B, ys: uni(l.n, l.ue, m.laengs.e, m.laengs.ds), xs: uni(q.n, q.ue, m.quer.e, m.quer.ds), sicher: true, cut: false,
      txtL: `Ø ${m.laengs.ds} / ${m.laengs.e}`, txtQ: `Ø ${m.quer.ds} / ${m.quer.e}` };
  }
  const k = katalogById(m.katalog);
  const FL = m.formatL, FB = m.formatB;
  const dsOf = (s) => s.replace(/^Ø\s*/, '').split(' / ')[0].split('/').map(Number);
  let xs, ys, sicher = true, txtL, txtQ;
  if (k && k.familie.startsWith('Z')) {
    const [dick, duenn] = dsOf(k.laengs);
    const dq = dsOf(k.quer)[0];
    ys = Z_LAENGS.map((p, i) => ({ p, ds: i < 4 || i > 13 ? duenn : dick, rand: i < 4 || i > 13 }));
    const gaps = FL === 5000 ? [...rep(3, 150), 300, 300, ...rep(19, 150), 300, 300, ...rep(3, 150)] : [...rep(3, 150), 300, ...rep(14, 150), 300, ...rep(13, 150), 300, ...rep(3, 150)];
    xs = run(FL === 5000 ? 25 : 75, gaps).map((p) => ({ p, ds: dq }));
    sicher = false;
    txtL = `Ø ${dick}/${duenn} / 100/150`;
    txtQ = `Ø ${dq} / 150`;
  } else {
    const e = k ? k.e : 150;
    const d = k ? dsOf(k.laengs)[0] : 6;
    const dq = k ? dsOf(k.quer)[0] : d;
    if (k && k.familie.startsWith('K') && e === 150) { ys = uni(14, 25, 150, d); xs = uni(33, 100, 150, dq); }
    else { const n = (len) => Math.max(1, Math.floor(len / e)); ys = uni(n(FB), (FB - (n(FB) - 1) * e) / 2, e, d); xs = uni(n(FL), (FL - (n(FL) - 1) * e) / 2, e, dq); }
    txtL = `Ø ${d} / ${e}`;
    txtQ = `Ø ${dq} / ${e}`;
  }
  const cut = m.L !== FL || m.B !== FB;
  return { FL, FB, ys, xs, sicher, cut, txtL, txtQ };
}

// =====================================================================================================================
// 2. Stahl-Look für gerade Stäbe – leicht: je Stabdicke und Richtung wenige <path> mit allen Stäben (M…H… M…H…),
//    Rippen als gestrichelte Linie. 150 Stäbe ergeben so rund 20 Elemente statt Tausender wie mit steelBar().
//    Farben wie STEEL in sketch.js, Licht von oben links.
// =====================================================================================================================
const ST = { edge: '#2a3038', body: '#69727d', light: '#aab2bc', glint: '#f3f5f7', rib: '#12161b', shadow: '#0f172a' };
// segs: [{ a, b, c }] Stab von a bis b (längs) an der Stelle c (quer), w = Breite px
function steelLines(segs, w, horiz, { ribs = true, shadow = true } = {}) {
  if (!segs.length) return '';
  const d = (o = 0) => segs.map((s) => (horiz ? `M${r1(s.a)} ${r1(s.c + o)}H${r1(s.b)}` : `M${r1(s.c + o)} ${r1(s.a)}V${r1(s.b)}`)).join('');
  const P = (o, col, sw, extra = '') => `<path d="${d(o)}" fill="none" stroke="${col}" stroke-width="${r1(sw)}"${extra}/>`;
  let s = '';
  if (shadow) s += `<path d="${d()}" fill="none" stroke="${ST.shadow}" stroke-opacity="0.16" stroke-width="${r1(w + 0.6)}" transform="translate(${r1(Math.max(0.6, w * 0.22))} ${r1(Math.max(0.9, w * 0.36))})"/>`;
  s += P(0, ST.edge, w);
  if (w < 1.7) return s + P(-w * 0.12, ST.light, w * 0.4);
  s += P(-w * 0.05, ST.body, w * 0.74) + P(-w * 0.15, ST.light, w * 0.4);
  if (ribs && w >= 2.1) {
    const p = Math.max(2.3, w * 0.9);
    s += P(0, ST.rib, w * 0.84, ` stroke-opacity="0.5" stroke-dasharray="${r1(p * 0.26)} ${r1(p * 0.74)}"`);
    s += P(-w * 0.1, '#ffffff', w * 0.5, ` stroke-opacity="0.4" stroke-dasharray="${r1(p * 0.22)} ${r1(p * 0.78)}" stroke-dashoffset="${r1(-p * 0.28)}"`);
  }
  return s + P(-w * 0.23, ST.glint, Math.max(0.4, w * 0.13), ' stroke-opacity="0.9"');
}
// Gitter: xs/ys [{ p, ds }] in mm, Ausschnitt [mx0, mx1] × [my0, my1] in mm, abgebildet ab (x0, y0) mit Massstab k.
// wOf(ds) = Stabbreite px. Die Längsstäbe liegen oben (oben = 'laengs') und werfen an jeder Kreuzung einen
// Kontaktschatten auf den Querstab – als EINE gestrichelte Linie je Stabdicke (Strichfolge aus den Querstab-Lagen).
function steelGrid({ xs, ys, mx0 = 0, my0 = 0, mx1, my1, x0, y0, k, wOf, oben = 'laengs', ribs = true }) {
  const X = (p) => x0 + (p - mx0) * k;
  const Y = (p) => y0 + (p - my0) * k;
  const inX = xs.filter((b) => b.p >= mx0 && b.p <= mx1);
  const inY = ys.filter((b) => b.p >= my0 && b.p <= my1);
  const groups = (list) => { const g = new Map(); for (const b of list) { if (!g.has(b.ds)) g.set(b.ds, []); g.get(b.ds).push(b); } return [...g.entries()]; };
  const layer = (list, horiz) => groups(list).map(([ds, bars]) => steelLines(bars.map((b) => (horiz ? { a: X(mx0), b: X(mx1), c: Y(b.p) } : { a: Y(my0), b: Y(my1), c: X(b.p) })), wOf(ds), horiz, { ribs })).join('');
  const lower = oben === 'laengs' ? inX : inY;
  const upper = oben === 'laengs' ? inY : inX;
  const upH = oben === 'laengs';
  let contact = '';
  const along = (b) => (upH ? X(b.p) - X(mx0) : Y(b.p) - Y(my0));
  if (lower.length && upper.length && lower.length * upper.length < 6000) {
    const dash = [0];
    let pos = 0;
    for (const b of lower) { const on = wOf(b.ds) + 1.4; const c = along(b); dash.push(r1(Math.max(0, c - on / 2 - pos)), r1(on)); pos = c + on / 2; }
    dash.push(0, 99999);
    contact = groups(upper).map(([ds, bars]) => {
      const w = wOf(ds);
      if (w < 1.7) return '';
      const d = bars.map((b) => (upH ? `M${r1(X(mx0))} ${r1(Y(b.p) + 0.3)}H${r1(X(mx1))}` : `M${r1(X(b.p) + 0.3)} ${r1(Y(my0))}V${r1(Y(my1))}`)).join('');
      return `<path d="${d}" fill="none" stroke="#0b0f14" stroke-opacity="0.5" stroke-width="${r1(w + 2)}" stroke-dasharray="${dash.join(' ')}"/>`;
    }).join('');
  }
  return layer(lower, !upH) + contact + layer(upper, upH);
}

// =====================================================================================================================
// 3. Masse im Stil des Editors: weisse Pille mit Zahl auf feiner Masslinie
// =====================================================================================================================
const FONT = 'font-family="Arial, Helvetica, sans-serif"';
const tw = (t, size) => String(t).length * size * 0.56;
function pill(x, y, txt, { size = 13, h = 21, color = '#1f2933', stroke = '#cbd5e1', fill = '#ffffff', weight = 650 } = {}) {
  const w = Math.max(h + 4, tw(txt, size) + 14);
  return `<rect x="${r1(x - w / 2)}" y="${r1(y - h / 2)}" width="${r1(w)}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}"/><text x="${r1(x)}" y="${r1(y + size * 0.35)}" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(txt)}</text>`;
}
const DIM = '#64748b';
function dimH(xa, xb, y, txt, o = {}) {
  return `<path d="M${r1(xa)} ${r1(y)}H${r1(xb)}M${r1(xa)} ${r1(y - 5)}v10M${r1(xb)} ${r1(y - 5)}v10" fill="none" stroke="${o.line || DIM}" stroke-width="1"/>${pill((xa + xb) / 2 + (o.dx || 0), y + (o.dy || 0), txt, o)}`;
}
function dimV(x, ya, yb, txt, o = {}) {
  return `<path d="M${r1(x)} ${r1(ya)}V${r1(yb)}M${r1(x - 5)} ${r1(ya)}h10M${r1(x - 5)} ${r1(yb)}h10" fill="none" stroke="${o.line || DIM}" stroke-width="1"/>${pill(x + (o.dx || 0), (ya + yb) / 2 + (o.dy || 0), txt, o)}`;
}
const label = (x, y, txt, { size = 11.5, color = '#526071', anchor = 'start', weight = 400 } = {}) => `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(txt)}</text>`;
// sichtbare Stabbreite: massstäblich, aber mindestens so breit, dass man Stahl sieht; dickere Ø bleiben dicker;
// nie mehr als 45 % der kleinsten Teilung (dichte Matten laufen sonst zu)
const widthFn = (k, lay, min = 1.9) => {
  const gaps = (list) => { let g = Infinity; for (let i = 1; i < list.length; i++) g = Math.min(g, list[i].p - list[i - 1].p); return g; };
  const cap = Math.max(0.9, Math.min(gaps(lay.xs), gaps(lay.ys)) * k * 0.45);
  return (ds) => Math.min(cap, Math.max(ds * k, min + 0.3 * (ds - 4)));
};
const RUST = '#c2410c';
const svgOpen = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${FONT}>`;
const titleOf = (m) => (m.art === 'liste' ? 'Listenmatte' : m.typ);

// Zuschnitt: ganze Matte als blasse Strichzeichnung, Schnittkanten rostfarben gestrichelt
function ghost(lay, m, x0, y0, k) {
  const X = (p) => r1(x0 + p * k), Y = (p) => r1(y0 + p * k);
  let d = '';
  for (const b of lay.ys) d += b.p <= m.B ? `M${X(m.L)} ${Y(b.p)}H${X(lay.FL)}` : `M${X(0)} ${Y(b.p)}H${X(lay.FL)}`;
  for (const b of lay.xs) d += b.p <= m.L ? (m.B < lay.FB ? `M${X(b.p)} ${Y(m.B)}V${Y(lay.FB)}` : '') : `M${X(b.p)} ${Y(0)}V${Y(lay.FB)}`;
  let cutLine = '';
  if (m.L < lay.FL) cutLine += `M${X(m.L)} ${r1(y0 - 7)}V${r1(y0 + Math.min(m.B, lay.FB) * k + 7)}`;
  if (m.B < lay.FB) cutLine += `M${r1(x0 - 7)} ${Y(m.B)}H${r1(x0 + m.L * k + 7)}`;
  return `<path d="${d}" fill="none" stroke="#c3ccd6" stroke-width="1"/><rect x="${X(0)}" y="${Y(0)}" width="${r1(lay.FL * k)}" height="${r1(lay.FB * k)}" fill="none" stroke="#94a3b8" stroke-dasharray="4 3"/>`
    + `<path d="${cutLine}" fill="none" stroke="${RUST}" stroke-width="1.4" stroke-dasharray="6 3"/>`;
}
const pieceLayout = (lay, m) => ({ xs: lay.xs.filter((b) => b.p <= m.L), ys: lay.ys.filter((b) => b.p <= m.B) });
const ueText = (lay, m) => {
  const p = pieceLayout(lay, m);
  const f = (list, len) => (list.length ? [list[0].p, len - list[list.length - 1].p] : [0, 0]);
  const [a, b] = f(p.xs, m.L); const [c, d] = f(p.ys, m.B);
  const two = (u, v) => (Math.abs(u - v) < 0.5 ? cmT(u) : `${cmT(u)}/${cmT(v)}`);
  return `Überstand Längsstäbe ${two(a, b)} · Querstäbe ${two(c, d)} cm`;
};

// =====================================================================================================================
// Variante A – «Matte im Massrahmen»: die ganze Matte gross im Stahl-Look, Masse als Pillen, eine Zeile Kennwerte
// =====================================================================================================================
function varA(m, { width = 560, height = 360 } = {}) {
  const lay = mattenLage(m);
  const padL = 26, padR = 58, padT = 50, padB = 46;
  const k = Math.min((width - padL - padR) / lay.FL, (height - padT - padB) / lay.FB);
  const x0 = padL + (width - padL - padR - lay.FL * k) / 2;
  const y0 = padT + (height - padT - padB - lay.FB * k) / 2;
  const wOf = widthFn(k, lay);
  const p = pieceLayout(lay, m);
  let s = svgOpen(width, height);
  if (lay.cut) s += ghost(lay, m, x0, y0, k);
  s += steelGrid({ xs: p.xs, ys: p.ys, mx1: m.L, my1: m.B, x0, y0, k, wOf });
  // Kennwerte oben: Richtung als kleines Zeichen, Text wie in der Liste (Ø / Teilung in mm)
  const yT = 20;
  s += `<path d="M${padL} ${yT - 4}h16" stroke="${ST.edge}" stroke-width="3"/>` + label(padL + 22, yT, `längs ${p.ys.length} × ${lay.txtL}`, { color: '#1f2933', size: 12 });
  const xq = padL + 22 + tw(`längs ${p.ys.length} × ${lay.txtL}`, 12) + 22;
  s += `<path d="M${r1(xq + 2)} ${yT - 12}v16" stroke="${ST.edge}" stroke-width="3"/>` + label(xq + 10, yT, `quer ${p.xs.length} × ${lay.txtQ}`, { color: '#1f2933', size: 12 });
  s += label(padL, yT + 16, (lay.cut ? `Zuschnitt aus ${m.typ} ${mT(lay.FL)} × ${mT(lay.FB)} m · ` : '') + ueText(lay, m) + (lay.sicher ? '' : ' · Lage der vier 30-cm-Felder quer angenommen'), { size: 11 });
  // Masse des Stücks: dicht am Stück (beim Zuschnitt über der blassen ganzen Matte)
  const yb = y0 + m.B * k + 26;
  const xr = x0 + m.L * k + 30;
  s += dimH(x0, x0 + m.L * k, yb, cmT(m.L), { size: 14, h: 24 }) + dimV(xr, y0, y0 + m.B * k, cmT(m.B), { size: 14, h: 24 });
  return `${s}</svg>`;
}

// =====================================================================================================================
// Variante B – «Übersicht und Lupe»: links die Matte klein, rechts eine Ecke vergrössert und massstäblich (Ø, Teilung,
// Überstand in cm ablesbar). Bei dichten Matten bleibt die Übersicht ruhig, die Lupe zeigt, was zählt.
// =====================================================================================================================
function varB(m, { width = 560, height = 360 } = {}) {
  const lay = mattenLage(m);
  const p = pieceLayout(lay, m);
  const D = 236; // Lupe
  const dx0 = width - D - 14, dy0 = (height - D) / 2 + 12;
  const padL = 16, padT = 56, padB = 52;
  const availW = dx0 - padL - 66;
  const k = Math.min(availW / lay.FL, (height - padT - padB) / lay.FB);
  const x0 = padL, y0 = padT + (height - padT - padB - lay.FB * k) / 2;
  const wOf = widthFn(k, lay, 1.5);
  let s = svgOpen(width, height);
  if (lay.cut) s += ghost(lay, m, x0, y0, k);
  s += steelGrid({ xs: p.xs, ys: p.ys, mx1: m.L, my1: m.B, x0, y0, k, wOf, ribs: false });
  s += dimH(x0, x0 + m.L * k, y0 + m.B * k + 24, cmT(m.L), { size: 14, h: 24 }) + dimV(x0 + m.L * k + 28, y0, y0 + m.B * k, cmT(m.B), { size: 14, h: 24 });
  s += label(padL, 20, lay.cut ? `${m.typ} · Zuschnitt` : titleOf(m), { size: 13, weight: 700, color: '#1f2933' });
  s += label(padL, 36, lay.cut ? `aus ${mT(lay.FL)} × ${mT(lay.FB)} m` : `${mT(m.L)} × ${mT(m.B)} m`, { size: 11.5 });
  // Lupe: Ecke unten rechts des Stücks (beim Zuschnitt die Schnittecke), mindestens zwei Felder je Richtung
  const nb = (list, n) => list.slice(Math.max(0, list.length - n));
  const lx = nb(p.xs, 3), ly = nb(p.ys, lay.sicher ? 3 : 6);
  const side = Math.max(m.L - (lx[0] ? lx[0].p : 0), m.B - (ly[0] ? ly[0].p : 0)) * 1.12;
  const kd = Math.min(1.4, D / side);
  const mx0 = m.L - D / kd, my0 = m.B - D / kd;
  const wD = (ds) => Math.max(ds * kd, 2.2);
  // Rahmen in der Übersicht und Verbindung
  const fx = x0 + Math.max(0, mx0) * k, fy = y0 + Math.max(0, my0) * k;
  const fw = x0 + m.L * k - fx, fh = y0 + m.B * k - fy;
  s += `<rect x="${r1(fx - 2)}" y="${r1(fy - 2)}" width="${r1(fw + 4)}" height="${r1(fh + 4)}" fill="none" stroke="#2563eb" stroke-width="1.2"/>`
    + `<path d="M${r1(fx + fw + 2)} ${r1(fy - 2)}L${dx0} ${dy0}M${r1(fx + fw + 2)} ${r1(fy + fh + 2)}L${dx0} ${dy0 + D}" fill="none" stroke="#2563eb" stroke-width="0.8" stroke-dasharray="3 3"/>`;
  s += `<rect x="${dx0}" y="${dy0}" width="${D}" height="${D}" rx="6" fill="#ffffff" stroke="#2563eb" stroke-width="1.2"/>`;
  // Stäbe in der Lupe: Ausschnitt [mx0, L] × [my0, B], 12 px Rand unten/rechts für die Mattenkante
  const E = 34; // Platz für Masse an der Kante
  const kx = (D - E) / (D / kd);
  const gx0 = dx0, gy0 = dy0;
  s += steelGrid({ xs: p.xs, ys: p.ys, mx0: Math.max(0, m.L - (D - E) / kx), my0: Math.max(0, m.B - (D - E) / kx), mx1: m.L, my1: m.B, x0: gx0 + Math.max(0, (D - E) - m.L * kx), y0: gy0 + Math.max(0, (D - E) - m.B * kx), k: kx, wOf: (ds) => Math.max(ds * kx, 2.2) });
  const X = (pmm) => gx0 + (D - E) - (m.L - pmm) * kx;
  const Y = (pmm) => gy0 + (D - E) - (m.B - pmm) * kx;
  // Masse in der Lupe (cm): letzte Teilung und Überstand je Richtung, Ø als Text am Stab
  const small = { size: 11, h: 17, weight: 600 };
  const xa = lx[lx.length - 2], xb = lx[lx.length - 1];
  const ya = ly[ly.length - 2], yb = ly[ly.length - 1];
  const yDim = gy0 + D - 12, xDim = gx0 + D - 13;
  const ueStyle = { ...small, line: RUST, stroke: '#fdba74', color: '#9a3412', fill: '#fff7ed' };
  if (xa && xb) s += dimH(X(xa.p), X(xb.p), yDim, cmT(xb.p - xa.p), small);
  if (xb && m.L - xb.p > 0) { const span = X(m.L) - X(xb.p); const t = cmT(m.L - xb.p); const pw = Math.max(21, tw(t, 11) + 14); s += dimH(X(xb.p), X(m.L), yDim, t, { ...ueStyle, dx: span >= pw + 6 ? 0 : span / 2 + pw / 2 + 3 }); }
  if (ya && yb) s += dimV(xDim, Y(ya.p), Y(yb.p), cmT(yb.p - ya.p), small);
  if (yb && m.B - yb.p > 0) { const span = Y(m.B) - Y(yb.p); const t = cmT(m.B - yb.p); const pw = Math.max(21, tw(t, 11) + 14); s += dimV(xDim, Y(yb.p), Y(m.B), t, { ...ueStyle, dx: span >= 21 ? 0 : -(pw / 2 + 9) }); }
  // Randzone der Z-Matte: Teilungen der dünnen Stäbe mitbemassen
  if (!lay.sicher && ly.length >= 5) for (let i = ly.length - 2; i >= 1 && i >= ly.length - 5; i--) if (Y(ly[i - 1].p) > gy0 + 8) s += dimV(xDim, Y(ly[i - 1].p), Y(ly[i].p), cmT(ly[i].p - ly[i - 1].p), small);
  const tag = (x, y, txt) => `<rect x="${r1(x - 3)}" y="${r1(y - 11)}" width="${r1(tw(txt, 11) + 8)}" height="15" rx="3" fill="#ffffff" fill-opacity="0.92"/>` + label(x, y, txt, { size: 11, color: '#1f2933', weight: 600 });
  if (yb) s += tag(gx0 + 8, Y(yb.p) - 6, `längs Ø ${yb.ds}`);
  if (!lay.sicher && ly.length > 4) { const t = ly[ly.length - 5]; if (Y(t.p) > gy0 + 20) s += tag(gx0 + 8, Y(t.p) - 6, `längs Ø ${t.ds}`); }
  if (xb) s += tag(X(xa ? xa.p : xb.p) + 6, gy0 + 16, `quer Ø ${xb.ds}`);
  s += label(dx0, dy0 - 7, `Ecke vergrössert · Masse in cm` + (lay.cut ? ' · Schnittkante' : ''), { size: 11 });
  s += label(padL, height - 12, ueText(lay, m), { size: 11 });
  return `${s}</svg>`;
}

// =====================================================================================================================
// Miniskizzen (Liste 150 × 64, Druck 300 × 80): schwarz-weiss druckbar, ohne Text
//   'strich'  reine Linien in Schwarz, Stabdicke nach Ø (zwei Stufen sichtbar bei Z-Matten), dichte Matten ausgedünnt
//   'stahl'   zwei Töne (dunkle Kante, heller Kern) – wirkt wie die grosse Skizze, bleibt im Druck lesbar
// =====================================================================================================================
function mini(m, { width = 150, height = 64, stil = 'strich' } = {}) {
  const lay = mattenLage(m);
  const p = pieceLayout(lay, m);
  const pad = 5;
  const k = Math.min((width - 2 * pad) / lay.FL, (height - 2 * pad) / lay.FB);
  const x0 = (width - lay.FL * k) / 2, y0 = (height - lay.FB * k) / 2;
  // ausdünnen: höchstens ein Stab je 2.6 px (jeder n-te), damit das Gitter nicht zuläuft
  const thin = (list) => { if (list.length < 2) return list; const e = (list[list.length - 1].p - list[0].p) / (list.length - 1) * k; const n = Math.max(1, Math.ceil(2.6 / e)); return list.filter((_, i) => i % n === 0 || i === list.length - 1); };
  const xs = thin(p.xs), ys = thin(p.ys);
  let s = svgOpen(width, height);
  if (lay.cut) s += `<rect x="${r1(x0)}" y="${r1(y0)}" width="${r1(lay.FL * k)}" height="${r1(lay.FB * k)}" fill="none" stroke="#64748b" stroke-width="0.7" stroke-dasharray="2.5 2"/>`;
  const dsMax = Math.max(...p.xs.map((b) => b.ds), ...p.ys.map((b) => b.ds), 1);
  if (stil === 'stahl') {
    const wOf = (ds) => Math.max(1.1, Math.min(2, 1.7 * ds / dsMax));
    s += steelGrid({ xs, ys, mx1: m.L, my1: m.B, x0, y0, k, wOf: (ds) => wOf(ds), ribs: false }).replace(/<path[^>]*stroke-opacity="0\.16"[^>]*\/>/g, '');
  } else {
    const groups = new Map();
    const add = (ds, d) => groups.set(ds, (groups.get(ds) || '') + d);
    for (const b of ys) add(b.ds, `M${r1(x0)} ${r1(y0 + b.p * k)}H${r1(x0 + m.L * k)}`);
    for (const b of xs) add(b.ds, `M${r1(x0 + b.p * k)} ${r1(y0)}V${r1(y0 + m.B * k)}`);
    for (const [ds, d] of groups) s += `<path d="${d}" fill="none" stroke="#111827" stroke-width="${r1(Math.max(0.55, 1.15 * ds / dsMax))}"/>`;
  }
  return `${s}</svg>`;
}

// Skizze einer Matte: small = Miniskizze; sonst ab 420 px Breite Variante B (Übersicht und Lupe), schmaler A
export function matteSvg(m, { width = 560, height = 360, small = false } = {}) {
  if (small) return mini(m, { width, height });
  return width >= 420 ? varB(m, { width, height }) : varA(m, { width, height });
}
