// Zeichnung der Bewehrungsmatten im Stahl-Look (Entwurf Fable 02.12.2026, Galerie web/varianten/matten.html), ohne DOM.
//
//   mattenLage(m)  Lage aller Stäbe (mm): Listenmatte nach barLayout(), Lagermatten nach der Händlerliste Debrunner Acifer
//                  (Stückzahlen aus kg/Matte nachgerechnet; Z-Matten mit Randsparzone, Lage der 30-cm-Felder quer angenommen)
//   eckMasse(lay)  Teilung und Überstand an der Ecke unten rechts des Stücks (was die Lupe bemasst)
//   matteSvg(m, { width, height, small })  grosse Skizze: ab 420 px «Übersicht und Lupe» (Variante B), schmaler «Matte im
//                  Massrahmen» (Variante A); small = Miniskizze für Liste und Druck (reine Linien, schwarz-weiss druckbar)
//   biegeProfilSvg(m, { width, height })  gebogene Matte: Biegeform im Schnitt (wie ein Stab, Aussenmasse in cm);
//                  in Skizze und Miniskizze stehen die Knicke als gestrichelte Linien quer über die Matte
//   matteZoomSvg(m, { width, height, view })  Editor am Bildschirm: zoomen und schieben, bemasst wird, was im Bild ist
//                  (zoomRahmen, fitView, clampView, zoomUm, schiebeView rechnen die Ansicht; matten-ui.js bedient sie)
import { katalogById, barLayout, biegeStellen, biegeDs, mMass } from './matten.js';
import { compactSvg } from './sketch.js';

const r1 = (v) => Math.round(v * 10) / 10;
const cmT = (mm) => { const v = Math.round(mm) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const mT = (mm) => mMass(mm); // «2.405» statt abgeschnitten «2.40», wie Liste und Text
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pos = (v, def) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : def);

// =====================================================================================================================
// 1. Stablage einer Matte (mm). ys = Längsstäbe (Lage über die Breite B), xs = Querstäbe (Lage über die Länge L).
//    Listenmatte: barLayout() der App. Lagermatten nach Händlerliste Debrunner Acifer (Stückzahlen aus kg/Matte
//    nachgerechnet, Z-Matten zusätzlich aus Stossskizze und Mattenbild der Liste):
//      K 100er   n = Format / 100, Überstand 50 (K 196: 20 + 50 Stäbe = 200 m × 0.154 = 30.8 kg ✓)
//      K 150er   längs 14 Stäbe (Überstand 25), quer 33 Stäbe (Überstand 100): 136 m × 0.222 = 30.2 kg ✓
//      HX        n = Format / 150, Überstand 75 in beiden Richtungen (HX 257.63: 14 × 6.3 + 42 × 2.1 = 176.4 m ✓)
//      Z         längs 18 Stäbe: je Rand 4 dünne Stäbe im Abstand 100 (Randsparzone), dazwischen 10 dicke Stäbe
//                150/150/150/100/100/50/100/100/150/150/150 – Summe mit 2 × 25 Überstand = 2000 ✓;
//                quer 30 Stäbe (5 m) bzw. 37 (6 m), Teilung 150 mit 300er-Feldern. Deren Lage ist NICHT belegt
//                (sicher: false).
//    Ergebnis: { FL, FB  Format, wie es gezeichnet wird (Länge waagrecht)
//                xs, ys  alle Stäbe des Formats [{ p, ds }]
//                L, B    das Stück (ganze Matte oder Zuschnitt, höchstens das Format), px, py seine Stäbe
//                cut     Zuschnitt; gedreht = das Stück liegt quer in der Matte (L des Stücks längs der Mattenbreite):
//                        dann sind Format und Stäbe schon mitgedreht – ys laufen immer parallel zu L des Stücks
//                sicher  false = Lage der Querstäbe angenommen (Z-Matten); schematisch = Typ ohne Katalog (Ø unbekannt)
//                zmatte, txtL, txtQ  Text «Ø / Teilung» der Stäbe parallel zu L bzw. quer dazu }
// =====================================================================================================================
const Z_LAENGS = [25, 125, 225, 325, 475, 625, 775, 875, 975, 1025, 1125, 1225, 1375, 1525, 1675, 1775, 1875, 1975];
const run = (start, gaps) => { const out = [start]; for (const g of gaps) out.push(out[out.length - 1] + g); return out; };
const rep = (n, v) => Array(n).fill(v);
export function mattenLage(m) {
  const uni = (n, ue, e, ds) => Array.from({ length: n }, (_, i) => ({ p: ue + i * e, ds }));
  const L0 = pos(m && m.L, 1000), B0 = pos(m && m.B, 1000);
  if (m && m.art === 'liste') {
    const eL = pos(m.laengs && m.laengs.e, 150), eQ = pos(m.quer && m.quer.e, 150);
    const dL = pos(m.laengs && m.laengs.ds, 8), dQ = pos(m.quer && m.quer.ds, 8);
    const l = barLayout(B0, eL);
    const q = barLayout(L0, eQ);
    const ys = uni(l.n, l.ue, eL, dL), xs = uni(q.n, q.ue, eQ, dQ);
    return { FL: L0, FB: B0, L: L0, B: B0, ys, xs, py: ys, px: xs, sicher: true, cut: false, gedreht: false, schematisch: false, zmatte: false,
      txtL: `Ø ${dL} / ${eL}`, txtQ: `Ø ${dQ} / ${eQ}` };
  }
  const k = katalogById(m && m.katalog);
  let FL = pos(m && m.formatL, L0), FB = pos(m && m.formatB, B0);
  const dsOf = (s) => s.replace(/^Ø\s*/, '').split(' / ')[0].split('/').map(Number);
  let xs, ys, sicher = true, zmatte = false, txtL, txtQ;
  if (k && k.familie.startsWith('Z')) {
    const [dick, duenn] = dsOf(k.laengs);
    const dq = dsOf(k.quer)[0];
    ys = Z_LAENGS.map((p, i) => ({ p, ds: i < 4 || i > 13 ? duenn : dick, rand: i < 4 || i > 13 }));
    const gaps = FL === 5000 ? [...rep(3, 150), 300, 300, ...rep(19, 150), 300, 300, ...rep(3, 150)] : [...rep(3, 150), 300, ...rep(14, 150), 300, ...rep(13, 150), 300, ...rep(3, 150)];
    xs = run(FL === 5000 ? 25 : 75, gaps).map((p) => ({ p, ds: dq }));
    sicher = false;
    zmatte = true;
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
  // Zuschnitt, der nur quer in die Matte passt (checkMatte lässt das zu): Format und Stäbe mitdrehen
  const gedreht = !(L0 <= FL && B0 <= FB) && L0 <= FB && B0 <= FL;
  if (gedreht) { [FL, FB] = [FB, FL]; [xs, ys] = [ys, xs]; [txtL, txtQ] = [txtQ, txtL]; }
  const L = Math.min(L0, FL), B = Math.min(B0, FB);
  const cut = L !== FL || B !== FB;
  // Stäbe des Stücks: was ganz im Stück liegt (ein Stab genau auf der Schnittkante fällt weg)
  const px = xs.filter((b) => b.p + b.ds / 2 <= L + 1e-6), py = ys.filter((b) => b.p + b.ds / 2 <= B + 1e-6);
  // Zuschnitt grösser als die Matte (checkMatte: Fehler): gezeichnet wird nur die Matte – L0/B0 für den Hinweis
  return { FL, FB, L, B, ys, xs, px, py, sicher, cut, gedreht, schematisch: !k, zmatte, txtL, txtQ, zuGross: L0 > L || B0 > B, L0, B0 };
}

// Ecke unten rechts des Stücks: letzte Teilung (e) und Überstand (ue) je Richtung in mm; x = längs L (Querstäbe),
// y = über die Breite (Längsstäbe). null, wo es keinen bzw. nur einen Stab gibt.
export function eckMasse(lay) {
  const f = (list, len) => {
    const b = list[list.length - 1], a = list[list.length - 2];
    return { e: a && b ? b.p - a.p : null, ue: b ? len - b.p : null, ue0: list.length ? list[0].p : null };
  };
  return { x: f(lay.px, lay.L), y: f(lay.py, lay.B) };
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
  if (shadow) s += `<path d="${d()}" fill="none" stroke="${ST.shadow}" stroke-opacity="0.16" stroke-width="${r1(w + 0.6)}" transform="translate(${r1(clamp(w * 0.22, 0.6, 1.8))} ${r1(clamp(w * 0.36, 0.9, 2.6))})"/>`;
  s += P(0, ST.edge, w);
  if (w < 1.7) return s + P(-w * 0.12, ST.light, w * 0.4);
  s += P(-w * 0.05, ST.body, w * 0.74);
  if (w >= 6) s += P(w * 0.27, ST.edge, w * 0.2, ' stroke-opacity="0.45"');
  s += P(-w * 0.15, ST.light, w * 0.4);
  if (ribs && w >= 2.1) {
    const p = Math.max(2.3, w * 0.9);
    s += P(0, ST.rib, w * 0.84, ` stroke-opacity="0.5" stroke-dasharray="${r1(p * 0.26)} ${r1(p * 0.74)}"`);
    s += P(-w * 0.1, '#ffffff', w * 0.5, ` stroke-opacity="0.4" stroke-dasharray="${r1(p * 0.22)} ${r1(p * 0.78)}" stroke-dashoffset="${r1(-p * 0.28)}"`);
  }
  return s + P(-w * 0.23, ST.glint, Math.max(0.4, w * 0.13), ' stroke-opacity="0.9"');
}
// Strichfolge für die Kontaktschatten: an jeder Stelle c (px ab Stabanfang) ein Strich der Länge on. Die Lücken werden
// gegen die Summe der schon ausgegebenen (gerundeten) Werte gerechnet – sonst läuft die Folge bei vielen Stäben weg.
export function kontaktFolge(stellen) {
  const dash = [0];
  let sum = 0;
  for (const { c, on } of stellen) {
    const gap = r1(Math.max(0, c - on / 2 - sum));
    const len = r1(Math.max(0.1, c + on / 2 - (sum + gap)));
    dash.push(gap, len);
    sum = r1(sum + gap + len);
  }
  dash.push(0, 99999);
  return dash;
}
// Gitter: xs/ys [{ p, ds }] in mm, Ausschnitt [mx0, mx1] × [my0, my1] in mm, abgebildet ab (x0, y0) mit Massstab k.
// wOf(ds) = Stabbreite px. Die Längsstäbe liegen oben (oben = 'laengs') und werfen an jeder Kreuzung einen
// Kontaktschatten auf den Querstab – als EINE gestrichelte Linie je Stabdicke (Strichfolge aus den Querstab-Lagen).
// pad (mm): auch Stäbe knapp ausserhalb des Ausschnitts zeichnen (ihre halbe Dicke ragt noch hinein – Zoom-Ansicht)
function steelGrid({ xs, ys, mx0 = 0, my0 = 0, mx1, my1, x0, y0, k, wOf, oben = 'laengs', ribs = true, pad = 0 }) {
  const X = (p) => x0 + (p - mx0) * k;
  const Y = (p) => y0 + (p - my0) * k;
  const inX = xs.filter((b) => b.p >= mx0 - pad && b.p <= mx1 + pad);
  const inY = ys.filter((b) => b.p >= my0 - pad && b.p <= my1 + pad);
  const groups = (list) => { const g = new Map(); for (const b of list) { if (!g.has(b.ds)) g.set(b.ds, []); g.get(b.ds).push(b); } return [...g.entries()]; };
  const layer = (list, horiz) => groups(list).map(([ds, bars]) => steelLines(bars.map((b) => (horiz ? { a: X(mx0), b: X(mx1), c: Y(b.p) } : { a: Y(my0), b: Y(my1), c: X(b.p) })), wOf(ds), horiz, { ribs })).join('');
  const lower = oben === 'laengs' ? inX : inY;
  const upper = oben === 'laengs' ? inY : inX;
  const upH = oben === 'laengs';
  let contact = '';
  const along = (b) => (upH ? X(b.p) - X(mx0) : Y(b.p) - Y(my0));
  if (lower.length && upper.length && lower.length * upper.length < 6000) {
    const dash = kontaktFolge(lower.map((b) => ({ c: along(b), on: wOf(b.ds) + 1.4 })));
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
const pillW = (txt, { size = 13, h = 21, padX = 14 } = {}) => Math.max(h + 4, tw(txt, size) + padX);
function pill(x, y, txt, o = {}) {
  const { size = 13, h = 21, color = '#1f2933', stroke = '#cbd5e1', fill = '#ffffff', weight = 650 } = o;
  const w = pillW(txt, o);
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
// Textstücke [{ t, icon?: 'h' | 'v', strong?, join? }] auf Zeilen der Breite maxW verteilen (ein Stück bricht nie um).
// join: Fortsetzung des vorigen Stücks – passt sie noch auf dessen Zeile, steht sie mit einem Leerschlag dahinter im
// selben Text (nach der geschätzten Breite blieb sonst eine breite Lücke, als fehle ein Wert: «Zuschnitt grösser als
// die Matte: … gezeichnet 5.00 × 2.00 m», AO-8), sonst beginnt sie die nächste Zeile
function flow(items, maxW, size = 11.5, gap = 14) {
  const lines = [[]];
  let x = 0;
  for (const it of items) {
    const line = lines[lines.length - 1], prev = line[line.length - 1];
    if (it.join && prev && !prev.icon && prev.x + tw(`${prev.t} ${it.t}`, size) <= maxW) {
      prev.t = `${prev.t} ${it.t}`;
      prev.w = tw(prev.t, size);
      x = prev.x + prev.w + gap;
      continue;
    }
    const w = (it.icon ? 22 : 0) + tw(it.t, size);
    if (x > 0 && x + w > maxW) { lines.push([]); x = 0; }
    lines[lines.length - 1].push({ ...it, x, w });
    x += w + gap;
  }
  return lines;
}
const drawFlow = (lines, x0, y0, { size = 11.5, lh = 15 } = {}) => lines.map((line, i) => line.map((it) => {
  const y = y0 + i * lh;
  const icon = it.icon === 'h' ? `<path d="M${r1(x0 + it.x)} ${r1(y - 4)}h16" stroke="${ST.edge}" stroke-width="3"/>` : it.icon === 'v' ? `<path d="M${r1(x0 + it.x + 8)} ${r1(y - 11)}v14" stroke="${ST.edge}" stroke-width="3"/>` : '';
  return icon + label(x0 + it.x + (it.icon ? 22 : 0), y, it.t, { size, color: it.strong ? '#1f2933' : '#526071' });
}).join('')).join('');
// sichtbare Stabbreite: massstäblich, aber mindestens so breit, dass man Stahl sieht; dickere Ø bleiben dicker.
// Bei dichten Matten werden ALLE Stäbe im gleichen Verhältnis schmaler (dickster Stab höchstens 45 % der engen
// Teilung) – so bleiben verschiedene Ø unterscheidbar. Die eine 5-cm-Teilung der Z-Matte zählt dabei nicht.
const widthFn = (k, lay, min = 1.9) => {
  const gaps = (list) => { const g = []; for (let i = 1; i < list.length; i++) g.push(list[i].p - list[i - 1].p); g.sort((a, b) => a - b); return g.length ? g[Math.min(1, g.length - 1)] : Infinity; };
  const base = (ds) => Math.max(ds * k, min + 0.3 * (ds - 4));
  const dsMax = Math.max(1, ...lay.xs.map((b) => b.ds), ...lay.ys.map((b) => b.ds));
  const cap = Math.max(0.9, Math.min(gaps(lay.xs), gaps(lay.ys)) * k * 0.45);
  const f = Math.min(1, cap / base(dsMax));
  return (ds) => Math.max(0.6, base(ds) * f);
};
const RUST = '#c2410c';
const svgOpen = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${FONT}>`;
const titleOf = (m) => (m.art === 'liste' ? 'Listenmatte' : (m.typ || 'Lagermatte'));

// Zuschnitt: ganze Matte als blasse Strichzeichnung, Schnittkanten rostfarben gestrichelt
function ghost(lay, x0, y0, k) {
  const { L, B } = lay;
  const X = (p) => r1(x0 + p * k), Y = (p) => r1(y0 + p * k);
  const inY = new Set(lay.py), inX = new Set(lay.px);
  let d = '';
  for (const b of lay.ys) { if (!inY.has(b)) d += `M${X(0)} ${Y(b.p)}H${X(lay.FL)}`; else if (L < lay.FL) d += `M${X(L)} ${Y(b.p)}H${X(lay.FL)}`; }
  for (const b of lay.xs) { if (!inX.has(b)) d += `M${X(b.p)} ${Y(0)}V${Y(lay.FB)}`; else if (B < lay.FB) d += `M${X(b.p)} ${Y(B)}V${Y(lay.FB)}`; }
  let cutLine = '';
  if (L < lay.FL) cutLine += `M${X(L)} ${r1(y0 - 7)}V${r1(y0 + B * k + 7)}`;
  if (B < lay.FB) cutLine += `M${r1(x0 - 7)} ${Y(B)}H${r1(x0 + L * k + 7)}`;
  return `<path d="${d}" fill="none" stroke="#c3ccd6" stroke-width="1"/><rect x="${X(0)}" y="${Y(0)}" width="${r1(lay.FL * k)}" height="${r1(lay.FB * k)}" fill="none" stroke="#94a3b8" stroke-dasharray="4 3"/>`
    + `<path d="${cutLine}" fill="none" stroke="${RUST}" stroke-width="1.4" stroke-dasharray="6 3"/>`;
}
// Überstände als Textstücke: Längsstäbe über den ersten/letzten Querstab hinaus, Querstäbe ebenso
const ueTeile = (lay) => {
  const e = eckMasse(lay);
  const two = (o) => (o.ue === null ? null : Math.abs(o.ue0 - o.ue) < 0.5 ? cmT(o.ue) : `${cmT(o.ue0)}/${cmT(o.ue)}`);
  const a = two(e.x), b = two(e.y);
  const out = [];
  if (a !== null) out.push({ t: `Überstand Längsstäbe ${a} cm` });
  if (b !== null) out.push({ t: `${a !== null ? '' : 'Überstand '}Querstäbe ${b} cm` });
  if (!out.length) out.push({ t: 'Kein Stab im Stück' });
  return out;
};
// m: gebogene Matte – Knicke ausserhalb des gezeichneten Stücks nennen, statt sie still wegzulassen (OZ-3)
const knickeAusserhalb = (m, lay) => (m && m.biegung ? biegeStellen(m.biegung).map((p, i) => [p, i + 1]).filter(([p]) => p >= (m.biegung.stab === 'quer' ? lay.B : lay.L)).map(([, n]) => n) : []);
const hinweise = (lay, m = null) => [
  ...(lay.zuGross ? [{ t: 'Zuschnitt grösser als die Matte:' }, { t: `gezeichnet ${mT(lay.L)} × ${mT(lay.B)} m`, join: true }] : []),
  ...(knickeAusserhalb(m, lay).length ? [{ t: `${knickeAusserhalb(m, lay).length > 1 ? 'Knicke' : 'Knick'} ${knickeAusserhalb(m, lay).join(', ')} ausserhalb der Matte` }] : []),
  ...(lay.gedreht ? [{ t: 'Stück liegt quer in der Matte' }] : []),
  ...(lay.sicher ? [] : [{ t: 'Querfelder 30 cm: Lage angenommen' }]),
  ...(lay.schematisch ? [{ t: 'Stäbe schematisch (Typ ohne Katalog)' }] : []),
];

// =====================================================================================================================
// Variante A – «Matte im Massrahmen»: die ganze Matte gross im Stahl-Look, Masse als Pillen, oben die Kennwerte
// (auf so viele Zeilen verteilt, wie die Breite verlangt)
// =====================================================================================================================
function varA(m, { width = 560, height = 360 } = {}) {
  const lay = mattenLage(m);
  const { L, B } = lay;
  const padL = 26, padR = 58, padB = 46;
  const kenn = lay.schematisch ? [] : [{ icon: 'h', strong: true, t: `längs ${lay.py.length} × ${lay.txtL}` }, { icon: 'v', strong: true, t: `quer ${lay.px.length} × ${lay.txtQ}` }];
  const items = [...kenn, ...(lay.cut ? [{ t: `Zuschnitt aus ${titleOf(m)} ${mT(lay.gedreht ? lay.FB : lay.FL)} × ${mT(lay.gedreht ? lay.FL : lay.FB)} m` }] : []), ...(lay.schematisch ? [] : ueTeile(lay)), ...hinweise(lay, m)];
  const lines = flow(items, width - padL - 12);
  const padT = 10 + lines.length * 15 + 12;
  const k = Math.max(1e-4, Math.min((width - padL - padR) / lay.FL, (height - padT - padB) / lay.FB));
  const x0 = padL + (width - padL - padR - lay.FL * k) / 2;
  const y0 = padT + Math.max(0, (height - padT - padB - lay.FB * k) / 2);
  const wOf = widthFn(k, lay);
  let s = svgOpen(width, height);
  if (lay.cut) s += ghost(lay, x0, y0, k);
  s += steelGrid({ xs: lay.px, ys: lay.py, mx1: L, my1: B, x0, y0, k, wOf });
  s += drawFlow(lines, padL, 20);
  // Masse des Stücks: dicht am Stück (beim Zuschnitt über der blassen ganzen Matte)
  s += dimH(x0, x0 + L * k, y0 + B * k + 26, cmT(L), { size: 14, h: 24 }) + dimV(x0 + L * k + 30, y0, y0 + B * k, cmT(B), { size: 14, h: 24 });
  return `${s}</svg>`;
}

// =====================================================================================================================
// Variante B – «Übersicht und Lupe»: die Matte klein und ruhig, daneben (bei hoher Fläche darunter) eine Ecke
// massstäblich vergrössert: Ø, Teilung und Überstand stimmen dort und sind in cm bemasst. Die Lupe zeigt die Ecke unten
// rechts des Stücks – beim Zuschnitt die Schnittecke (Schnittkanten rostfarben gestrichelt).
// =====================================================================================================================
function varB(m, { width = 560, height = 360 } = {}) {
  const lay = mattenLage(m);
  const { L, B } = lay;
  const head = 44;
  const footLines = flow([...ueTeile(lay), ...hinweise(lay, m)], width - 32, 11);
  const foot = 8 + footLines.length * 14;
  // Unterschrift der Lupe: Ø je Richtung (eine Zeile, wenn sie unter die Lupe passt)
  const dsList = (list) => [...new Set(list.map((b) => b.ds))];
  const dsY = dsList(lay.py), dsX = dsList(lay.px);
  const capL = lay.zmatte && dsY.length > 1 ? `längs Ø ${Math.max(...dsY)}, Rand Ø ${Math.min(...dsY)}` : `längs Ø ${dsY.join('/')}`;
  const capItems = lay.schematisch ? [{ t: 'Stäbe schematisch' }] : [...(dsY.length ? [{ icon: 'h', strong: true, t: capL }] : []), ...(dsX.length ? [{ icon: 'v', strong: true, t: `quer Ø ${dsX.join('/')}` }] : [])];
  const stacked = height >= width * 0.8;
  const padL = 54; // Platz für das Breitenmass links der Matte
  let D, dx0, dy0, ox0, oy0, ow, oh, capLines;
  if (!stacked) {
    const dMax = Math.min(width * 0.42, 440);
    capLines = flow(capItems, dMax, 11, 12);
    const capH = 6 + capLines.length * 14;
    D = clamp(Math.min(dMax, height - foot - 20 - capH), 110, 440);
    capLines = flow(capItems, D, 11, 12);
    dx0 = width - D - 12;
    dy0 = Math.max(4, (height - foot - (16 + D + 6 + capLines.length * 14)) / 2) + 16;
    ox0 = padL; ow = Math.max(20, dx0 - 22 - ox0); oy0 = head + 4; oh = Math.max(20, height - foot - 36 - oy0);
  } else {
    ox0 = padL; ow = width - 16 - ox0; oy0 = head + 4;
    oh = Math.min((height - head - foot) * 0.4, lay.FB * (ow / lay.FL));
    const lupeTop = oy0 + oh + 36 + 20;
    capLines = flow(capItems, width - 32, 11, 12);
    D = clamp(Math.min(width - 32, height - foot - (6 + capLines.length * 14) - lupeTop), 110, 520);
    capLines = flow(capItems, D, 11, 12);
    dx0 = (width - D) / 2; dy0 = lupeTop;
  }
  const k = Math.max(1e-4, Math.min(ow / lay.FL, oh / lay.FB));
  const x0 = stacked ? ox0 + (ow - lay.FL * k) / 2 : ox0;
  const y0 = oy0 + (oh - lay.FB * k) / 2;
  const wOf = widthFn(k, lay, 1.5);
  // Ausschnitt der Lupe: mindestens zwei Felder je Richtung (Z-Matte: die ganze Randzone), als Quadrat in mm
  const nb = (list, n) => list.slice(Math.max(0, list.length - n));
  const lx = nb(lay.px, 3), ly = nb(lay.py, lay.zmatte ? 6 : 3);
  const side = Math.max(lx.length > 1 ? L - lx[0].p : Math.min(L, 400), ly.length > 1 ? B - ly[0].p : Math.min(B, 400), 60) * 1.12;
  const E = D < 170 ? 30 : 34; // Rand unten/rechts in der Lupe für die Masse
  const kx = Math.min(1.4, (D - E) / side);
  const R = (D - E) / kx; // Seitenlänge des Ausschnitts in mm
  const mx0 = Math.max(0, L - R), my0 = Math.max(0, B - R);
  const X = (p) => dx0 + (D - E) - (L - p) * kx;
  const Y = (p) => dy0 + (D - E) - (B - p) * kx;

  let s = svgOpen(width, height);
  if (lay.cut) s += ghost(lay, x0, y0, k);
  s += steelGrid({ xs: lay.px, ys: lay.py, mx1: L, my1: B, x0, y0, k, wOf, ribs: false });
  // Rahmen des Ausschnitts in der Übersicht und Verbindung zur Lupe (unter den Massen, damit keine Linie durch eine
  // Pille läuft; das Breitenmass steht darum links der Matte)
  const fx = x0 + mx0 * k, fy = y0 + my0 * k;
  const fw = Math.max(4, x0 + L * k - fx), fh = Math.max(4, y0 + B * k - fy);
  const link = stacked
    ? `M${r1(fx - 2)} ${r1(fy + fh + 2)}L${r1(dx0)} ${r1(dy0)}M${r1(fx + fw + 2)} ${r1(fy + fh + 2)}L${r1(dx0 + D)} ${r1(dy0)}`
    : `M${r1(fx + fw + 2)} ${r1(fy - 2)}L${r1(dx0)} ${r1(dy0)}M${r1(fx + fw + 2)} ${r1(fy + fh + 2)}L${r1(dx0)} ${r1(dy0 + D)}`;
  s += `<path d="${link}" fill="none" stroke="#2563eb" stroke-width="0.8" stroke-dasharray="3 3"/>`
    + `<rect x="${r1(fx - 2)}" y="${r1(fy - 2)}" width="${r1(fw + 4)}" height="${r1(fh + 4)}" fill="none" stroke="#2563eb" stroke-width="1.2"/>`;
  s += dimH(x0, x0 + L * k, y0 + B * k + 22, cmT(L), { size: 14, h: 24 }) + dimV(x0 - 26, y0, y0 + B * k, cmT(B), { size: 14, h: 24 });
  s += label(16, 20, lay.cut ? `${titleOf(m)} · Zuschnitt` : titleOf(m), { size: 13, weight: 700, color: '#1f2933' });
  s += label(16, 36, lay.cut ? `aus ${mT(lay.gedreht ? lay.FB : lay.FL)} × ${mT(lay.gedreht ? lay.FL : lay.FB)} m` : `${mT(L)} × ${mT(B)} m`, { size: 11.5 });

  // Lupe
  s += `<rect x="${r1(dx0)}" y="${r1(dy0)}" width="${r1(D)}" height="${r1(D)}" rx="6" fill="#ffffff" stroke="#2563eb" stroke-width="1.2"/>`;
  s += steelGrid({ xs: lay.px, ys: lay.py, mx0, my0, mx1: L, my1: B, x0: X(mx0), y0: Y(my0), k: kx, wOf: (ds) => Math.max(ds * kx, 2.2) });
  let cutD = '';
  if (L < lay.FL) cutD += `M${r1(X(L))} ${r1(Math.max(dy0 + 3, Y(my0) - 6))}V${r1(Y(B) + 5)}`;
  if (B < lay.FB) cutD += `M${r1(Math.max(dx0 + 3, X(mx0) - 6))} ${r1(Y(B))}H${r1(X(L) + 5)}`;
  if (cutD) s += `<path d="${cutD}" fill="none" stroke="${RUST}" stroke-width="1.4" stroke-dasharray="6 3"/>`;
  // Masse in der Lupe (cm): letzte Teilung und Überstand je Richtung
  const small = { size: 11, h: 17, weight: 600, padX: 10 };
  const ueStyle = { ...small, line: RUST, stroke: '#fdba74', color: '#9a3412', fill: '#fff7ed' };
  const xa = lx[lx.length - 2], xb = lx[lx.length - 1];
  const ya = ly[ly.length - 2], yb = ly[ly.length - 1];
  const yDim = dy0 + D - 12, xDim = dx0 + D - 13;
  if (xa && xb && X(xa.p) >= dx0 + 4) s += dimH(X(xa.p), X(xb.p), yDim, cmT(xb.p - xa.p), small);
  if (xb && L - xb.p > 0.5) { const span = X(L) - X(xb.p); const t = cmT(L - xb.p); const pw = pillW(t, small); s += dimH(X(xb.p), X(L), yDim, t, { ...ueStyle, dx: span >= pw + 6 ? 0 : span / 2 + Math.min(pw / 2 + 3, E - pw / 2 - 2) }); }
  if (ya && yb && Y(ya.p) >= dy0 + 4) s += dimV(xDim, Y(ya.p), Y(yb.p), cmT(yb.p - ya.p), small);
  if (yb && B - yb.p > 0.5) { const span = Y(B) - Y(yb.p); const t = cmT(B - yb.p); const pw = pillW(t, small); s += dimV(xDim, Y(yb.p), Y(B), t, { ...ueStyle, dx: span >= 21 ? 0 : -(pw / 2 + 9) }); }
  // Randzone der Z-Matte: auch die Teilungen darüber bemassen
  if (lay.zmatte) for (let i = ly.length - 2; i >= 1; i--) if (Y(ly[i - 1].p) >= dy0 + 12) s += dimV(xDim, Y(ly[i - 1].p), Y(ly[i].p), cmT(ly[i].p - ly[i - 1].p), small);
  s += label(dx0, dy0 - 6, D >= 190 ? 'Ecke vergrössert · Masse in cm' : 'Ecke vergrössert', { size: 11 });
  s += drawFlow(capLines, dx0, dy0 + D + 16, { size: 11, lh: 14 });
  s += drawFlow(footLines, 16, height - foot + 9, { size: 11, lh: 14 });
  return `${s}</svg>`;
}

// =====================================================================================================================
// Zoom-Ansicht (Editor am Bildschirm, ersetzt dort die Lupe): die Matte eingepasst; mit Mausrad, zwei Fingern oder
// Knöpfen zoomen und schieben (matten-ui.js). Bemasst wird, was man gerade sieht:
//   unten        Teilungen der sichtbaren Querstäbe, Überstände an sichtbaren Rändern (rostfarben)
//   rechts       dasselbe für die Längsstäbe
//   oben, links  Länge und Breite des Stücks, sobald beide Enden im Bild sind
// Liegt der Rand der Matte ausserhalb, kleben die Massketten am Bildrand (heller Streifen dahinter). Kopf: Typ, Grösse
// und Stäbe, beim Zoomen rechts ein Kärtchen mit dem Ausschnitt; Fuss: Überstände und Hinweise als Text.
// view = { cx, cy, k }: Bildmitte in mm (im Format, Länge waagrecht) und Massstab px/mm; null = eingepasst.
// =====================================================================================================================
const ZPAD = { l: 58, r: 62, t: 42, b: 50 }; // Platz um die Matte für die Masse (px)
const Z_DETAIL = 30; // ab dieser Teilung (px) werden Teilungen und Überstände bemasst
const Z_MIN_MM = 120; // so weit hinein zoomen, bis die kürzere Bildseite noch 12 cm zeigt
const mitteAbst = (list) => { const g = []; for (let i = 1; i < list.length; i++) g.push(list[i].p - list[i - 1].p); g.sort((a, b) => a - b); return g.length ? g[Math.floor((g.length - 1) / 2)] : Infinity; };
const kopfTitel = (m, lay) => `${titleOf(m)}${lay.cut ? ' · Zuschnitt' : ''}`;
const kopfGroesse = (lay) => `${mT(lay.L)} × ${mT(lay.B)} m${lay.cut ? ` aus ${mT(lay.gedreht ? lay.FB : lay.FL)} × ${mT(lay.gedreht ? lay.FL : lay.FB)} m` : ''}`;
export function zoomRahmen(m, { width = 560, height = 360 } = {}) {
  const lay = mattenLage(m);
  const mapW = width >= 420 ? 120 : 76;
  const textW = width - 32 - mapW - 12;
  const titel = kopfTitel(m, lay), groesse = kopfGroesse(lay);
  const groesseOben = tw(titel, 13) * 1.06 + 12 + tw(groesse, 11.5) <= textW; // Grösse neben dem Titel, sonst darunter
  const kenn = lay.schematisch ? [{ t: 'Stäbe schematisch (Typ ohne Katalog)' }] : [{ icon: 'h', strong: true, t: `längs ${lay.py.length} × ${lay.txtL}` }, { icon: 'v', strong: true, t: `quer ${lay.px.length} × ${lay.txtQ}` }];
  const headLines = flow([...(groesseOben ? [] : [{ t: groesse }]), ...kenn], textW);
  const head = 31 + headLines.length * 15;
  const footLines = flow([...(lay.schematisch ? [] : ueTeile(lay)), ...hinweise(lay, m)], width - 32, 11);
  const foot = 10 + footLines.length * 14;
  const area = { x0: 0, y0: head, x1: width, y1: Math.max(head + 60, height - foot) };
  const aw = area.x1 - area.x0, ah = area.y1 - area.y0;
  const kMin = Math.max(1e-4, Math.min(Math.max(20, aw - ZPAD.l - ZPAD.r) / lay.FL, Math.max(20, ah - ZPAD.t - ZPAD.b) / lay.FB));
  const kMax = Math.max(kMin, Math.min(aw, ah) / Z_MIN_MM);
  return { lay, width, height, mapW, titel, groesse, groesseOben, headLines, footLines, head, foot, area, kMin, kMax };
}
// Ansicht begrenzen: Massstab zwischen eingepasst und kMax; nicht weiter schieben, als Matte und Masse reichen
const achse = (c, span, sicht, a, b) => (sicht >= span + a + b ? (span + b - a) / 2 : clamp(c, sicht / 2 - a, span + b - sicht / 2));
export function clampView(view, fr) {
  const k = clamp(Number(view && view.k) || fr.kMin, fr.kMin, fr.kMax);
  const aw = fr.area.x1 - fr.area.x0, ah = fr.area.y1 - fr.area.y0;
  const cx = Number.isFinite(view && view.cx) ? view.cx : fr.lay.FL / 2, cy = Number.isFinite(view && view.cy) ? view.cy : fr.lay.FB / 2;
  return { k, cx: achse(cx, fr.lay.FL, aw / k, ZPAD.l / k, ZPAD.r / k), cy: achse(cy, fr.lay.FB, ah / k, ZPAD.t / k, ZPAD.b / k) };
}
// eingepasst: die ganze Matte – ein kleiner Zuschnitt (unter einem Viertel der Matte) füllt dagegen selbst das Bild
export function fitView(fr) {
  const { lay, area } = fr;
  const klein = lay.cut && lay.L * lay.B < 0.25 * lay.FL * lay.FB;
  if (!klein) return clampView({ k: fr.kMin }, fr);
  const aw = area.x1 - area.x0, ah = area.y1 - area.y0;
  const k = clamp(Math.min((aw - ZPAD.l - ZPAD.r) / lay.L, (ah - ZPAD.t - ZPAD.b) / lay.B), fr.kMin, fr.kMax);
  return clampView({ k, cx: lay.L / 2 + (ZPAD.r - ZPAD.l) / 2 / k, cy: lay.B / 2 + (ZPAD.b - ZPAD.t) / 2 / k }, fr);
}
// zoomen um einen Punkt (px in der Zeichnung): der Punkt bleibt unter dem Zeiger
export function zoomUm(view, faktor, sx, sy, fr) {
  const v = view ? clampView(view, fr) : fitView(fr);
  const acx = (fr.area.x0 + fr.area.x1) / 2, acy = (fr.area.y0 + fr.area.y1) / 2;
  const mx = v.cx + (sx - acx) / v.k, my = v.cy + (sy - acy) / v.k;
  const k = clamp(v.k * faktor, fr.kMin, fr.kMax);
  return clampView({ k, cx: mx - (sx - acx) / k, cy: my - (sy - acy) / k }, fr);
}
export function schiebeView(view, dx, dy, fr) {
  const v = view ? clampView(view, fr) : fitView(fr);
  return clampView({ k: v.k, cx: v.cx - dx / v.k, cy: v.cy - dy / v.k }, fr);
}
// Doppelklick in eine Ecke: ein Rand, der knapp im Bild oder knapp daneben liegt, rückt so weit herein, dass seine Masse
// Platz haben (wie ganz an den Rand geschoben) – sonst klebt die Masskette über der Matte
export function randFang(view, fr) {
  const v = clampView(view, fr);
  const { area, lay } = fr;
  const acx = (area.x0 + area.x1) / 2, acy = (area.y0 + area.y1) / 2;
  const X = (p) => acx + (p - v.cx) * v.k, Y = (p) => acy + (p - v.cy) * v.k;
  const nah = (d, pad) => d > 0.5 && d < 2 * pad;
  let dx = 0, dy = 0;
  if (nah(X(lay.L) - (area.x1 - ZPAD.r), ZPAD.r)) dx = area.x1 - ZPAD.r - X(lay.L);
  else if (nah(area.x0 + ZPAD.l - X(0), ZPAD.l)) dx = area.x0 + ZPAD.l - X(0);
  if (nah(Y(lay.B) - (area.y1 - ZPAD.b), ZPAD.b)) dy = area.y1 - ZPAD.b - Y(lay.B);
  else if (nah(area.y0 + ZPAD.t - Y(0), ZPAD.t)) dy = area.y0 + ZPAD.t - Y(0);
  return dx || dy ? schiebeView(v, dx, dy, fr) : v;
}
// Ist die Ansicht gegenüber «eingepasst» gezoomt oder verschoben?
export function istGezoomt(view, fr) {
  if (!view) return false;
  const v = clampView(view, fr), f = fitView(fr);
  return v.k > f.k * 1.02 || Math.hypot(v.cx - f.cx, v.cy - f.cy) * v.k > 3;
}
export function matteZoomSvg(m, { width = 560, height = 360, view = null, id = 'mz' } = {}) {
  const fr = zoomRahmen(m, { width, height });
  const { lay, area } = fr;
  const { L, B } = lay;
  const v = view ? clampView(view, fr) : fitView(fr);
  const k = v.k;
  const acx = (area.x0 + area.x1) / 2, acy = (area.y0 + area.y1) / 2;
  const X = (p) => acx + (p - v.cx) * k, Y = (p) => acy + (p - v.cy) * k;
  const vis = { x0: v.cx - (acx - area.x0) / k, x1: v.cx + (area.x1 - acx) / k, y0: v.cy - (acy - area.y0) / k, y1: v.cy + (area.y1 - acy) / k };
  const wOf = widthFn(k, lay, 1.5);
  const dsMax = Math.max(1, ...lay.px.map((b) => b.ds), ...lay.py.map((b) => b.ds));
  const mx0 = clamp(vis.x0, 0, L), mx1 = clamp(vis.x1, 0, L), my0 = clamp(vis.y0, 0, B), my1 = clamp(vis.y1, 0, B);
  const aw = area.x1 - area.x0, ah = area.y1 - area.y0;
  let s = svgOpen(width, height);
  s += `<defs><clipPath id="${id}-clip"><rect x="${r1(area.x0)}" y="${r1(area.y0)}" width="${r1(aw)}" height="${r1(ah)}"/></clipPath></defs><g clip-path="url(#${id}-clip)">`;
  if (lay.cut) s += ghost(lay, X(0), Y(0), k);
  s += steelGrid({ xs: lay.px, ys: lay.py, mx0, my0, mx1, my1, x0: X(mx0), y0: Y(my0), k, wOf, ribs: wOf(dsMax) >= 3.2, pad: wOf(dsMax) / 2 / k + 1 });
  s += knickLinien(m, X, Y, L, B, { width: 1.6, label: true });
  s += '</g>';

  // ---- Masse ----
  const small = { size: 11, h: 17, weight: 600, padX: 10 };
  const ueStyle = { ...small, line: RUST, stroke: '#fdba74', color: '#9a3412', fill: '#fff7ed' };
  const sichtbar = X(0) < area.x1 && X(L) > area.x0 && Y(0) < area.y1 && Y(B) > area.y0;
  const det = (list, len) => !lay.schematisch && sichtbar && list.length > 0 && (list.length > 1 ? mitteAbst(list) * k >= Z_DETAIL : len * k >= 60);
  const detX = det(lay.px, L), detY = det(lay.py, B);
  const yK = clamp(Y(B) + 26, area.y0 + 16, area.y1 - 14); // Kette unten
  const xK = clamp(X(L) + 30, area.x0 + 26, area.x1 - 26); // Kette rechts
  const klebtX = yK < Y(B) + 25, klebtY = xK < X(L) + 29;
  // beide Ketten am Bildrand: die Ecke unten rechts gehört keiner (sonst überdecken sich die Pillen)
  const xGrenze = detY && klebtY && detX && klebtX ? xK - 24 : area.x1 - 2;
  const yGrenze = detX && klebtX && detY && klebtY ? yK - 16 : area.y1 - 2;
  let bands = '', linien = '', pillen = '';
  if (detX && klebtX) bands += `<rect x="${r1(area.x0)}" y="${r1(yK - 13)}" width="${r1(aw)}" height="26" fill="#f8fafc" fill-opacity="0.68"/>`;
  if (detY && klebtY) bands += `<rect x="${r1(xK - 22)}" y="${r1(area.y0)}" width="44" height="${r1(ah)}" fill="#f8fafc" fill-opacity="0.68"/>`;
  const linieH = (xa, xb, y, col = DIM) => `<path d="M${r1(xa)} ${r1(y)}H${r1(xb)}M${r1(xa)} ${r1(y - 5)}v10M${r1(xb)} ${r1(y - 5)}v10" fill="none" stroke="${col}" stroke-width="1"/>`;
  const linieV = (x, ya, yb, col = DIM) => `<path d="M${r1(x)} ${r1(ya)}V${r1(yb)}M${r1(x - 5)} ${r1(ya)}h10M${r1(x - 5)} ${r1(yb)}h10" fill="none" stroke="${col}" stroke-width="1"/>`;
  // Pillen nie übereinander: jede gesetzte Pille belegt ihren Platz; eine Teilung ohne Platz behält nur ihre Linie,
  // ein Überstand probiert der Reihe nach andere Plätze (innen, aussen, seitlich)
  const belegt = [];
  const pille = (cx, cy, txt, o) => {
    const w = pillW(txt, o), h = o.h;
    if (cx - w / 2 < area.x0 + 1 || cx + w / 2 > area.x1 - 1 || cy - h / 2 < area.y0 + 1 || cy + h / 2 > area.y1 - 1) return false;
    if (!belegt.every((r) => Math.abs(r.cx - cx) * 2 >= r.w + w + 2 || Math.abs(r.cy - cy) * 2 >= r.h + h + 2)) return false;
    belegt.push({ cx, cy, w, h });
    pillen += pill(cx, cy, txt, o);
    return true;
  };
  // Länge oben und Breite links, wenn beide Enden im Bild sind
  const gross = { size: 14, h: 24 };
  if (X(0) >= area.x0 + 2 && X(L) <= area.x1 - 2 && X(L) - X(0) >= pillW(cmT(L), gross) + 8 && pille((X(0) + X(L)) / 2, Y(0) - 22, cmT(L), gross)) linien += linieH(X(0), X(L), Y(0) - 22);
  if (Y(0) >= area.y0 + 2 && Y(B) <= area.y1 - 2 && Y(B) - Y(0) >= 32 && pille(X(0) - 28, (Y(0) + Y(B)) / 2, cmT(B), gross)) linien += linieV(X(0) - 28, Y(0), Y(B));
  // Überstände (rostfarben): erst innen, dann aussen daneben, dann auf der anderen Seite
  const ueH = (a, b, aussen, txt) => {
    const pw = pillW(txt, ueStyle), m = (a + b) / 2, d = (b - a) / 2 + pw / 2 + 4;
    const plaetze = [...(b - a >= pw + 6 ? [0] : []), aussen * d, -aussen * d];
    if (plaetze.some((dx) => pille(m + dx, yK, txt, ueStyle))) linien += linieH(a, b, yK, RUST);
  };
  const ueV = (a, b, aussen, txt) => {
    const pw = pillW(txt, ueStyle), m = (a + b) / 2, side = pw / 2 + 9, d = (b - a) / 2 + ueStyle.h / 2 + 4;
    const plaetze = [...(b - a >= 23 ? [[0, 0]] : []), [side, 0], [-side, 0], [0, aussen * d], [0, -aussen * d]];
    if (plaetze.some(([dx, dy]) => pille(xK + dx, m + dy, txt, ueStyle))) linien += linieV(xK, a, b, RUST);
  };
  if (detX) {
    const a = lay.px[0], b = lay.px[lay.px.length - 1];
    if (a.p > 0.5 && X(0) >= area.x0 + 2 && X(a.p) <= xGrenze) ueH(X(0), X(a.p), -1, cmT(a.p));
    if (L - b.p > 0.5 && X(b.p) >= area.x0 + 2 && X(L) <= xGrenze) ueH(X(b.p), X(L), 1, cmT(L - b.p));
  }
  if (detY) {
    const a = lay.py[0], b = lay.py[lay.py.length - 1];
    if (a.p > 0.5 && Y(0) >= area.y0 + 2 && Y(a.p) <= yGrenze) ueV(Y(0), Y(a.p), -1, cmT(a.p));
    if (B - b.p > 0.5 && Y(b.p) >= area.y0 + 2 && Y(B) <= yGrenze) ueV(Y(b.p), Y(B), 1, cmT(B - b.p));
  }
  // Teilungen der sichtbaren Stäbe
  if (detX) {
    const P = lay.px;
    for (let i = 0; i + 1 < P.length; i++) {
      const xa = X(P[i].p), xb = X(P[i + 1].p), t = cmT(P[i + 1].p - P[i].p);
      if (xa >= area.x0 + 2 && xb <= xGrenze && xb - xa >= pillW(t, small) + 6) { linien += linieH(xa, xb, yK); pille((xa + xb) / 2, yK, t, small); }
    }
  }
  if (detY) {
    const P = lay.py;
    for (let i = 0; i + 1 < P.length; i++) {
      const ya = Y(P[i].p), yb = Y(P[i + 1].p);
      if (ya >= area.y0 + 2 && yb <= yGrenze && yb - ya >= small.h + 6) { linien += linieV(xK, ya, yb); pille(xK, (ya + yb) / 2, cmT(P[i + 1].p - P[i].p), small); }
    }
  }
  s += bands + linien + pillen;

  // ---- Kopf: Titel, Grösse, Stäbe; beim Zoomen das Kärtchen mit dem Ausschnitt ----
  s += label(16, 20, fr.titel, { size: 13, weight: 700, color: '#1f2933' });
  if (fr.groesseOben) s += label(16 + tw(fr.titel, 13) * 1.06 + 12, 20, fr.groesse, { size: 11.5 });
  s += drawFlow(fr.headLines, 16, 36);
  if (istGezoomt(view, fr)) {
    const ms = Math.min(fr.mapW / lay.FL, (fr.head - 14) / lay.FB);
    const mw = lay.FL * ms, mh = lay.FB * ms, mx = width - 12 - mw, my = (fr.head - mh) / 2;
    const vx0 = clamp(vis.x0, 0, lay.FL), vx1 = clamp(vis.x1, 0, lay.FL), vy0 = clamp(vis.y0, 0, lay.FB), vy1 = clamp(vis.y1, 0, lay.FB);
    const rw = Math.max(3, (vx1 - vx0) * ms), rh = Math.max(3, (vy1 - vy0) * ms);
    const rx = clamp(mx + vx0 * ms, mx, mx + mw - rw), ry = clamp(my + vy0 * ms, my, my + mh - rh);
    s += `<rect x="${r1(mx)}" y="${r1(my)}" width="${r1(mw)}" height="${r1(mh)}" fill="#ffffff" stroke="#94a3b8"${lay.cut ? ' stroke-dasharray="3 2"' : ''}/>`
      + `<rect x="${r1(mx)}" y="${r1(my)}" width="${r1(L * ms)}" height="${r1(B * ms)}" fill="#cbd5e1"/>`
      + `<rect x="${r1(rx)}" y="${r1(ry)}" width="${r1(rw)}" height="${r1(rh)}" fill="#2563eb" fill-opacity="0.15" stroke="#2563eb" stroke-width="1.5"/>`;
  }
  s += drawFlow(fr.footLines, 16, height - fr.foot + 14, { size: 11, lh: 14 });
  return `${s}</svg>`;
}

// =====================================================================================================================
// Miniskizzen (Liste 150 × 64, Druck 300 × 80): schwarz-weiss druckbar, ohne Text
//   'strich'  reine Linien in Schwarz, Stabdicke nach Ø (zwei Stufen sichtbar bei Z-Matten), dichte Matten ausgedünnt
//   'stahl'   zwei Töne (dunkle Kante, heller Kern) – wirkt wie die grosse Skizze, bleibt im Druck lesbar
// =====================================================================================================================
// ausdünnen: bei dichten Matten nur jeder n-te Stab (mindestens minPx Abstand), gleichmässig und symmetrisch – eine
// ungleiche Auswahl gäbe sichtbare Streifen. Die Randstäbe können dabei wegfallen (Miniskizze ohne Masse).
export function ausduennen(list, k, minPx = 2.6) {
  if (list.length < 3) return list;
  const e = (list[list.length - 1].p - list[0].p) * k / (list.length - 1);
  const n = Math.ceil(minPx / Math.max(1e-9, e) - 1e-9);
  if (n <= 1) return list;
  const off = Math.floor(((list.length - 1) % n) / 2);
  return list.filter((_, i) => i >= off && (i - off) % n === 0);
}
function mini(m, { width = 150, height = 64, stil = 'strich', planAnteil = 0.48, profilFont = 13 } = {}) {
  if (m && m.biegung) return miniGebogen(m, { width, height, stil, planAnteil, profilFont });
  return miniFlach(m, { width, height, stil });
}
// gebogen: links die Matte mit den Knicken (Anteil planAnteil), rechts die Biegeform; profilFont = Schrift der Masse
function miniGebogen(m, { width, height, stil, planAnteil, profilFont }) {
  const wl = Math.round(width * planAnteil);
  const flat = miniFlach(m, { width: wl, height, stil, knicke: true });
  const prof = biegeProfilSvg(m, { width: width - wl, height, labels: width >= 250, fontSize: profilFont });
  // verschachtelte SVG brauchen Breite und Höhe (sonst füllen sie das ganze Bild)
  const inner = (svg, x, w) => svg.replace(/^<svg/, `<svg x="${x}" y="0" width="${w}" height="${height}"`);
  return `${svgOpen(width, height)}${inner(flat, 0, wl)}<path d="M${wl + 0.5} 6V${height - 6}" stroke="#cbd5e1" stroke-width="0.8"/>${inner(prof, wl, width - wl)}</svg>`;
}
function miniFlach(m, { width = 150, height = 64, stil = 'strich', knicke = false } = {}) {
  const lay = mattenLage(m);
  const { L, B } = lay;
  const pad = 5;
  const k = Math.max(1e-4, Math.min((width - 2 * pad) / lay.FL, (height - 2 * pad) / lay.FB));
  const x0 = (width - lay.FL * k) / 2, y0 = (height - lay.FB * k) / 2;
  const xs = ausduennen(lay.px, k), ys = ausduennen(lay.py, k);
  let s = svgOpen(width, height);
  if (lay.cut) s += `<rect x="${r1(x0)}" y="${r1(y0)}" width="${r1(lay.FL * k)}" height="${r1(lay.FB * k)}" fill="none" stroke="#64748b" stroke-width="0.7" stroke-dasharray="2.5 2"/>`;
  const dsMax = Math.max(1, ...lay.px.map((b) => b.ds), ...lay.py.map((b) => b.ds));
  if (stil === 'stahl') {
    const wOf = (ds) => Math.max(1.1, Math.min(2, 1.7 * ds / dsMax));
    s += steelGrid({ xs, ys, mx1: L, my1: B, x0, y0, k, wOf, ribs: false }).replace(/<path[^>]*stroke-opacity="0\.16"[^>]*\/>/g, '');
  } else {
    const groups = new Map();
    const add = (ds, d) => groups.set(ds, (groups.get(ds) || '') + d);
    for (const b of ys) add(b.ds, `M${r1(x0)} ${r1(y0 + b.p * k)}H${r1(x0 + L * k)}`);
    for (const b of xs) add(b.ds, `M${r1(x0 + b.p * k)} ${r1(y0)}V${r1(y0 + B * k)}`);
    for (const [ds, d] of groups) s += `<path d="${d}" fill="none" stroke="#111827" stroke-width="${r1(Math.max(0.55, 1.15 * ds / dsMax))}"/>`;
  }
  if (knicke) s += knickLinien(m, (p) => x0 + p * k, (p) => y0 + p * k, L, B, { width: 1.1 });
  return `${s}</svg>`;
}

// Knicke einer gebogenen Matte: gestrichelt quer über die Matte (Längsstäbe gebogen: senkrechte Linien bei den
// Schenkelsummen; Querstäbe gebogen: waagrechte); label = Nummer des Knicks am Rand
function knickLinien(m, X, Y, L, B, { width = 1.4, label = false } = {}) {
  if (!m || !m.biegung) return '';
  const quer = m.biegung.stab === 'quer';
  let s = '';
  // Längsstäbe gebogen: Beschriftungen nebeneinander – zu eng für «Knick n», dann nur die Nummer, sehr eng versetzt
  const stellen = biegeStellen(m.biegung);
  const gaps = stellen.slice(1).map((p, i) => Math.abs(X(p) - X(stellen[i])));
  const eng = !quer && gaps.some((g) => g < 46);
  stellen.forEach((p, i) => {
    if (quer ? p >= B : p >= L) return;
    const d = quer ? `M${r1(X(0))} ${r1(Y(p))}H${r1(X(L))}` : `M${r1(X(p))} ${r1(Y(0))}V${r1(Y(B))}`;
    s += `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="${r1(width + 2)}" stroke-opacity="0.75"/><path d="${d}" fill="none" stroke="${RUST}" stroke-width="${width}" stroke-dasharray="${r1(width * 4)} ${r1(width * 2.5)}"/>`;
    if (label) {
      const [x, y] = quer ? [X(0) + 12, Y(p) - 5] : [X(p) + 4, Y(0) + 14 + (eng && i % 2 && gaps[i - 1] < 14 ? 13 : 0)];
      // auf hellem Grund: nur mit dem weissen Rand um die Buchstaben kreuzten die Stäbe die Schrift (AO-8)
      const txt = `${eng ? '' : 'Knick '}${i + 1}`;
      s += `<rect x="${r1(x - 2)}" y="${r1(y - 10)}" width="${r1(tw(txt, 11) + 3)}" height="13" rx="2" fill="#ffffff" fill-opacity="0.94"/>`
        + `<text x="${r1(x)}" y="${r1(y)}" font-size="11" font-weight="700" fill="${RUST}">${txt}</text>`;
    }
  });
  return s;
}

// Biegeform einer gebogenen Matte im Schnitt: gezeichnet wie ein Stab (Biegerolle d3 des gebogenen Stabs),
// Schenkel in cm aussen; ohne Biegung ein leeres Bild
export function biegeProfilSvg(m, { width = 420, height = 150, labels = true, fontSize = 15 } = {}) {
  if (!m || !m.biegung) return svgOpen(width, height) + '</svg>';
  const ds = biegeDs(m) || 8;
  return compactSvg(m.biegung.schenkel, ds, 'd3', { width, height, labels, fontSize, fixedSize: false, rollLabel: false });
}

// Skizze einer Matte: small = Miniskizze; sonst ab 420 px Breite Variante B (Übersicht und Lupe), schmaler A
export function matteSvg(m, { width = 560, height = 360, small = false, stil = 'strich', planAnteil, profilFont } = {}) {
  if (small) return mini(m, { width, height, stil, planAnteil, profilFont });
  // Typ ohne Katalog: Ø und Teilung sind unbekannt – keine Lupe mit erfundenen Massen, nur die Matte schematisch
  return width >= 420 && !mattenLage(m).schematisch ? varB(m, { width, height }) : varA(m, { width, height });
}
