// Schneideskizze (Trennplan) der Lagermatten-Zuschnitte von Eisenlister Web, ohne DOM (in Node testbar).
//
//   schnittPlan(liste)  Welche Zuschnitte aus welcher ganzen Matte kommen: je Mattentyp werden alle Zuschnitte
//                       (Stückzahl ausgerollt) in möglichst wenige ganze Matten gepackt. Geschnitten wird wie mit der
//                       Mattenschere: nur durchgehende Schnitte (Guillotine), ohne Schnittbreite. Gedreht wird ein Stück
//                       nur, wenn die Matte in beiden Richtungen gleiche Stäbe hat (K, HX) – oder wenn es nur quer in die
//                       Matte passt (so zeichnet es auch die Skizze, mattenLage). Mehrere Heuristiken (Sortierung,
//                       Platzwahl, Teilung des Rests) werden durchgerechnet; es gewinnt die mit den wenigsten Matten,
//                       dann mit dem grössten zusammenhängenden Rest, dann mit den wenigsten verschiedenen Schnittbildern.
//   schnittSvg(gruppe, bild, { width })  Zeichnung einer Matte: Format (Länge waagrecht), Stücke mit Pos. und Mass wie
//                       gezeichnet (cm), Reste schraffiert; dünn im Hintergrund die Stäbe des Formats.
//
// Längen in mm. Ganze Matten (auch quer gelegte ganze Matte) brauchen keinen Schnitt und stehen nur in der Übersicht.
import { katalogById } from './matten.js';
import { mattenLage } from './matten-svg.js';

export const MAX_TEILE = 1500; // je Mattentyp; darüber keine Skizze (Rechenzeit), nur ein Hinweis

const keyOf = (m) => (m.katalog && m.katalog !== 'frei' ? m.katalog : `frei|${m.typ}|${m.formatL}|${m.formatB}|${m.kgFormat}`);

// Stücke einer Liste je Mattentyp: { key, typ, FL, FB, kgFormat, drehbar, teile: [{ pos, id, L, B }], ganz }
export function zuschnitte(liste) {
  const gruppen = new Map();
  const passtNicht = [];
  for (const m of (liste && Array.isArray(liste.matten) ? liste.matten : [])) {
    if (m.art !== 'lager' || !(m.stk > 0) || !(m.L > 0) || !(m.B > 0) || !(m.formatL > 0) || !(m.formatB > 0)) continue;
    const key = keyOf(m);
    const k = katalogById(m.katalog);
    if (!gruppen.has(key)) {
      gruppen.set(key, { key, typ: m.typ || 'Lagermatte', FL: m.formatL, FB: m.formatB, kgFormat: m.kgFormat, drehbar: Boolean(k && k.laengs === k.quer), teile: [], n: 0, ganz: 0 });
    }
    const g = gruppen.get(key);
    const whole = (m.L === m.formatL && m.B === m.formatB) || (m.L === m.formatB && m.B === m.formatL);
    if (whole) { g.ganz += m.stk; continue; }
    const fits = (m.L <= m.formatL && m.B <= m.formatB) || (m.L <= m.formatB && m.B <= m.formatL);
    if (!fits) { passtNicht.push({ pos: m.pos, typ: g.typ }); continue; }
    g.n += m.stk; // ausgerollt höchstens bis über die Grenze (50 Pos. × 99 999 Stk. wären sonst Millionen Objekte)
    for (let i = 0; i < m.stk && g.teile.length <= MAX_TEILE; i++) g.teile.push({ pos: m.pos, id: m.id, L: m.L, B: m.B });
  }
  return { gruppen: [...gruppen.values()], passtNicht };
}

// Lagen eines Stücks in der Matte (w längs FL, h längs FB): ungedreht, sonst gedreht, wenn erlaubt bzw. nötig
function lagen(t, g) {
  const plain = t.L <= g.FL && t.B <= g.FB;
  const turned = t.B <= g.FL && t.L <= g.FB;
  const out = [];
  if (plain) out.push({ w: t.L, h: t.B, gedreht: false });
  if (turned && (g.drehbar || !plain) && t.L !== t.B) out.push({ w: t.B, h: t.L, gedreht: true });
  return out;
}

const SORT = {
  flaeche: (a, b) => b.L * b.B - a.L * a.B || Math.max(b.L, b.B) - Math.max(a.L, a.B),
  seite: (a, b) => Math.max(b.L, b.B) - Math.max(a.L, a.B) || b.L * b.B - a.L * a.B,
  breite: (a, b) => b.B - a.B || b.L - a.L, // Streifen über die Mattenbreite zuerst
  laenge: (a, b) => b.L - a.L || b.B - a.B,
};
const FIT = {
  flaeche: (f, w, h) => [f.w * f.h - w * h, Math.min(f.w - w, f.h - h)],
  kurz: (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)],
  ecke: (f) => [f.x, f.y], // links zuerst: Matte wird von einem Ende her aufgebraucht
};

// Rest eines freien Rechtecks nach dem Einsetzen teilen: quer (unten über die ganze Breite) oder längs
function teile(f, w, h, regel) {
  const rw = f.w - w, rh = f.h - h;
  const quer = regel === 'kurz' ? rw <= rh : regel === 'lang' ? rw > rh : regel === 'quer';
  const out = quer
    ? [{ x: f.x + w, y: f.y, w: rw, h }, { x: f.x, y: f.y + h, w: f.w, h: rh }]
    : [{ x: f.x + w, y: f.y, w: rw, h: f.h }, { x: f.x, y: f.y + h, w, h: rh }];
  return out.filter((r) => r.w > 0.5 && r.h > 0.5);
}

// freie Rechtecke mit gemeinsamer ganzer Kante zusammenlegen (für grosse Reste und eine ruhige Zeichnung)
function zusammen(free) {
  let list = free.slice();
  for (let changed = true; changed;) {
    changed = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let m = null;
        if (a.x === b.x && a.w === b.w && (a.y + a.h === b.y || b.y + b.h === a.y)) m = { x: a.x, y: Math.min(a.y, b.y), w: a.w, h: a.h + b.h };
        else if (a.y === b.y && a.h === b.h && (a.x + a.w === b.x || b.x + b.w === a.x)) m = { x: Math.min(a.x, b.x), y: a.y, w: a.w + b.w, h: a.h };
        if (m) { list = list.filter((_, k) => k !== i && k !== j); list.push(m); changed = true; break outer; }
      }
    }
  }
  return list;
}

// erste: Lage des ersten Stücks einer neuen Matte ('gerade' oder, wo erlaubt, 'gedreht' – z. B. 4 × 2.00×1.25 hochkant
// in eine K 188)
function packe(g, sortKey, fitKey, regel, erste = 'gerade') {
  const teileSortiert = g.teile.slice().sort(SORT[sortKey]);
  const bins = [];
  const score = FIT[fitKey];
  for (const t of teileSortiert) {
    let best = null;
    const opts = lagen(t, g);
    for (let bi = 0; bi < bins.length && !best; bi++) {
      // erste Matte mit Platz (First Fit), darin die beste Stelle – hält die Matten voll
      for (const [fi, f] of bins[bi].free.entries()) {
        for (const o of opts) {
          if (o.w > f.w + 1e-6 || o.h > f.h + 1e-6) continue;
          const sc = score(f, o.w, o.h);
          if (!best || sc[0] < best.sc[0] || (sc[0] === best.sc[0] && sc[1] < best.sc[1])) best = { bi, fi, o, sc };
        }
      }
    }
    if (!best) {
      bins.push({ free: [{ x: 0, y: 0, w: g.FL, h: g.FB }], teile: [] });
      best = { bi: bins.length - 1, fi: 0, o: erste === 'gedreht' ? opts[opts.length - 1] : opts[0] };
    }
    const bin = bins[best.bi];
    const f = bin.free[best.fi];
    bin.teile.push({ pos: t.pos, id: t.id, L: t.L, B: t.B, x: f.x, y: f.y, w: best.o.w, h: best.o.h, gedreht: best.o.gedreht });
    bin.free.splice(best.fi, 1, ...teile(f, best.o.w, best.o.h, regel));
    bin.free = zusammen(bin.free);
  }
  return bins.map((b) => ({ teile: b.teile, reste: zusammen(b.free) }));
}

const signatur = (bild) => bild.teile.map((t) => `${t.pos}:${t.x},${t.y},${t.w},${t.h}`).sort().join(';');

// gleiche Schnittbilder zusammenfassen: [{ anzahl, teile, reste, von, bis }] (von/bis = Nummer der Matte, ab 1)
function bilder(bins) {
  const map = new Map();
  for (const b of bins) {
    const s = signatur(b);
    if (map.has(s)) map.get(s).anzahl++;
    else map.set(s, { anzahl: 1, teile: b.teile.slice().sort((p, q) => p.x - q.x || p.y - q.y), reste: b.reste });
  }
  let n = 1;
  return [...map.values()].map((x) => { const out = { ...x, von: n, bis: n + x.anzahl - 1 }; n += x.anzahl; return out; });
}

// gerechnete Gruppen merken: die Skizze rechnet bei jeder Änderung neu, meist ändert sich nur ein Mattentyp
const memo = new Map();
export function packGruppe(g) {
  const sig = `${g.FL}x${g.FB}|${g.drehbar}|${g.teile.map((t) => `${t.pos},${t.id},${t.L},${t.B}`).join(';')}`;
  if (memo.has(sig)) return memo.get(sig);
  let best = null;
  for (const erste of g.drehbar ? ['gerade', 'gedreht'] : ['gerade']) {
  for (const sortKey of Object.keys(SORT)) {
    for (const fitKey of Object.keys(FIT)) {
      for (const regel of ['kurz', 'lang', 'quer', 'laengs']) {
        const bins = packe(g, sortKey, fitKey, regel, erste);
        const rest = Math.max(0, ...bins.map((b) => Math.max(0, ...b.reste.map((r) => r.w * r.h))));
        const arten = new Set(bins.map(signatur)).size;
        const sc = [bins.length, -rest, arten];
        if (!best || sc[0] < best.sc[0] || (sc[0] === best.sc[0] && (sc[1] < best.sc[1] || (sc[1] === best.sc[1] && sc[2] < best.sc[2])))) best = { bins, sc };
      }
    }
  }
  }
  memo.set(sig, best.bins);
  if (memo.size > 24) memo.delete(memo.keys().next().value);
  return best.bins;
}

// Plan einer Liste: { gruppen: [{ typ, FL, FB, kgFormat, drehbar, ganz, stueck, matten, bilder, flaecheTeile, verschnittM2,
//   verschnittKg, verschnittPct, zuViele }], passtNicht: [{ pos, typ }], hatZuschnitte }
export function schnittPlan(liste) {
  const { gruppen, passtNicht } = zuschnitte(liste);
  const out = [];
  for (const g of gruppen) {
    if (!g.teile.length) continue;
    const base = { typ: g.typ, key: g.key, FL: g.FL, FB: g.FB, kgFormat: g.kgFormat, drehbar: g.drehbar, ganz: g.ganz, stueck: g.n };
    if (g.n > MAX_TEILE) { out.push({ ...base, zuViele: true, matten: 0, bilder: [], flaecheTeile: 0, verschnittM2: 0, verschnittKg: 0, verschnittPct: 0 }); continue; }
    const bins = packGruppe(g);
    const fA = g.FL * g.FB;
    const teileA = g.teile.reduce((a, t) => a + t.L * t.B, 0);
    const restA = bins.length * fA - teileA;
    out.push({
      ...base,
      zuViele: false,
      matten: bins.length,
      bilder: bilder(bins),
      flaecheTeile: teileA / 1e6,
      verschnittM2: restA / 1e6,
      verschnittKg: fA > 0 ? (g.kgFormat * restA) / fA : 0,
      verschnittPct: bins.length ? (100 * restA) / (bins.length * fA) : 0,
    });
  }
  out.sort((a, b) => a.typ.localeCompare(b.typ, 'de', { numeric: true }));
  return { gruppen: out, passtNicht, hatZuschnitte: out.length > 0 || passtNicht.length > 0 };
}

// ---------------------------------------------------------------------------------------------------------------------
// Zeichnung einer Matte des Plans. Länge waagrecht wie die übrigen Mattenskizzen; Stücke hell mit Pos. und Mass wie
// gezeichnet (waagrecht × senkrecht in cm; «↻» = Stück einer Matte mit verschiedenen Stäben liegt quer), Reste
// schraffiert mit Mass, Stäbe des Formats dünn im Hintergrund.
// ---------------------------------------------------------------------------------------------------------------------
const r1 = (v) => Math.round(v * 10) / 10;
const cmT = (mm) => { const v = Math.round(mm) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Textbreite grob (Arial): Ziffern und Kleinbuchstaben ≈ 0.56 em
const textW = (s, size) => String(s).length * size * 0.56;

export function schnittSvg(gruppe, bild, { width = 560, id = 'sk', stab = true } = {}) {
  const pad = { l: 8, r: 8, t: 24, b: 8 };
  const k = (width - pad.l - pad.r) / gruppe.FL;
  const H = gruppe.FB * k;
  const height = r1(pad.t + H + pad.b);
  const X = (mm) => r1(pad.l + mm * k);
  const Y = (mm) => r1(pad.t + mm * k);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Arial, Helvetica, sans-serif">`;
  s += `<defs><pattern id="${id}-rest" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" stroke-width="1.2"/></pattern></defs>`;
  // Gesamtmass oben
  s += `<text x="${X(gruppe.FL / 2)}" y="${pad.t - 9}" font-size="11" text-anchor="middle" fill="#334155">${cmT(gruppe.FL)} × ${cmT(gruppe.FB)} cm</text>`;
  s += `<path d="M${X(0)} ${pad.t - 6}V${pad.t - 2}M${X(gruppe.FL)} ${pad.t - 6}V${pad.t - 2}M${X(0)} ${pad.t - 4}H${X(gruppe.FL)}" stroke="#94a3b8" stroke-width="0.8" fill="none"/>`;
  s += `<rect x="${X(0)}" y="${Y(0)}" width="${r1(gruppe.FL * k)}" height="${r1(H)}" fill="#ffffff"/>`;
  // Stäbe des Formats (Längsstäbe waagrecht), sehr hell
  if (stab) {
    const lay = mattenLage({ art: 'lager', katalog: gruppe.key, typ: gruppe.typ, L: gruppe.FL, B: gruppe.FB, formatL: gruppe.FL, formatB: gruppe.FB });
    // eigener Typ ohne Katalog: Ø und Teilung unbekannt – lieber keine Stäbe als erfundene
    const d = lay.schematisch ? '' : lay.ys.map((b) => `M${X(0)} ${Y(b.p)}H${X(gruppe.FL)}`).join('') + lay.xs.map((b) => `M${X(b.p)} ${Y(0)}V${Y(gruppe.FB)}`).join('');
    s += `<path d="${d}" stroke="#cbd5e1" stroke-width="0.6" fill="none"/>`;
  }
  // Reste
  for (const r of bild.reste) {
    s += `<rect x="${X(r.x)}" y="${Y(r.y)}" width="${r1(r.w * k)}" height="${r1(r.h * k)}" fill="url(#${id}-rest)" fill-opacity="0.9" stroke="#94a3b8" stroke-width="0.6"/>`;
    const t = `Rest ${cmT(r.w)} × ${cmT(r.h)}`;
    const cx = X(r.x + r.w / 2), cy = Y(r.y + r.h / 2);
    const halo = 'fill="#475569" paint-order="stroke" stroke="#ffffff" stroke-width="3"';
    if (r.w * k >= textW(t, 9.5) + 6 && r.h * k >= 14) s += `<text x="${cx}" y="${r1(cy + 3.3)}" font-size="9.5" text-anchor="middle" ${halo}>${t}</text>`;
    else if (r.h * k >= textW(t, 9.5) + 6 && r.w * k >= 13) s += `<text x="${r1(cx + 3.3)}" y="${cy}" font-size="9.5" text-anchor="middle" transform="rotate(-90 ${r1(cx + 3.3)} ${cy})" ${halo}>${t}</text>`;
  }
  // Stücke: Mass wie gezeichnet (waagrecht × senkrecht); ↻ = Stück einer Matte mit verschiedenen Stäben liegt quer
  for (const t of bild.teile) {
    const x = X(t.x), y = Y(t.y), w = r1(t.w * k), h = r1(t.h * k);
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#dbeafe" fill-opacity="0.82" stroke="#1e3a8a" stroke-width="1.1"/>`;
    const cx = r1(x + w / 2), cy = r1(y + h / 2);
    const titel = `Pos. ${t.pos}`;
    const mass = `${cmT(t.w)} × ${cmT(t.h)}${t.gedreht && !gruppe.drehbar ? ' ↻' : ''}`;
    const big = (a, b) => a >= textW(mass, 10) + 6 && b >= 30;
    const mid = (a, b) => a >= textW(titel, 10) + 4 && b >= 14;
    const two = (rot) => `<text x="${cx}" y="${r1(cy - 2)}" font-size="12" font-weight="700" text-anchor="middle" fill="#1e3a8a"${rot}>${esc(titel)}</text>`
      + `<text x="${cx}" y="${r1(cy + 11)}" font-size="10" text-anchor="middle" fill="#1e293b"${rot}>${esc(mass)}</text>`;
    const one = (rot) => `<text x="${cx}" y="${r1(cy + 3.5)}" font-size="10" font-weight="700" text-anchor="middle" fill="#1e3a8a"${rot}>${esc(titel)}</text>`;
    const rot = ` transform="rotate(-90 ${cx} ${cy})"`;
    if (big(w, h)) s += two('');
    else if (big(h, w)) s += two(rot); // hoch und schmal: Schrift senkrecht
    else if (mid(w, h)) s += one('');
    else if (mid(h, w)) s += one(rot);
    else if (w >= 12 && h >= 12) s += `<text x="${cx}" y="${r1(cy + 3.5)}" font-size="9" font-weight="700" text-anchor="middle" fill="#1e3a8a">${esc(t.pos)}</text>`;
  }
  s += `<rect x="${X(0)}" y="${Y(0)}" width="${r1(gruppe.FL * k)}" height="${r1(H)}" fill="none" stroke="#0f172a" stroke-width="1.4"/>`;
  return `${s}</svg>`;
}

// Text zu einem Schnittbild: «Matte 1–3 (3 ×): Pos. 2 (2 ×), Pos. 5»
export function bildText(bild) {
  const n = new Map();
  for (const t of bild.teile) n.set(t.pos, (n.get(t.pos) || 0) + 1);
  const teile = [...n.entries()].sort((a, b) => a[0] - b[0]).map(([p, c]) => `Pos. ${p}${c > 1 ? ` (${c} ×)` : ''}`).join(', ');
  const welche = bild.anzahl > 1 ? `Matte ${bild.von}–${bild.bis} (${bild.anzahl} ×)` : `Matte ${bild.von}`;
  return { welche, teile };
}

