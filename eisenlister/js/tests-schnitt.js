// Tests Schneideskizze der Lagermatten-Zuschnitte: Packen, Drehregel, ganze Matten, Reste, Schnittbilder, Zeichnung,
// Karte der Oberfläche und Druckseiten mit Seitenumbruch
import { schnittPlan, schnittSvg, bildText, zuschnitte, MAX_TEILE, SCHNITT_BILDSCHIRM } from './matten-schnitt.js';
import { sanitizeMatte } from './matten.js';
import { createModel } from './model.js';
import { renderPrint, planCutPages } from './print.js';

const lager = (pos, stk, katalog, L, B) => sanitizeMatte({ pos, stk, art: 'lager', katalog, L, B }, pos - 1);
const liste = (...matten) => ({ art: 'matten', matten });
const EPS = 1e-6;

// Kein Stück ragt aus dem Format, keine zwei überlappen, Stücke und Reste füllen die Matte genau
function geometrieOk(g) {
  for (const b of g.bilder) {
    const all = [...b.teile, ...b.reste];
    for (const r of all) if (r.x < -EPS || r.y < -EPS || r.x + r.w > g.FL + EPS || r.y + r.h > g.FB + EPS || !(r.w > 0) || !(r.h > 0)) return false;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], c = all[j];
        if (a.x < c.x + c.w - EPS && c.x < a.x + a.w - EPS && a.y < c.y + c.h - EPS && c.y < a.y + a.h - EPS) return false;
      }
    }
    const area = all.reduce((s, r) => s + r.w * r.h, 0);
    if (Math.abs(area - g.FL * g.FB) > 1) return false;
  }
  return true;
}

// Guillotine: jedes Schnittbild lässt sich mit durchgehenden Schnitten rekursiv zerlegen
function guillotine(rects, x0, y0, w, h) {
  if (rects.length <= 1) return true;
  const inside = (r) => r.x >= x0 - EPS && r.y >= y0 - EPS && r.x + r.w <= x0 + w + EPS && r.y + r.h <= y0 + h + EPS;
  const cuts = [];
  for (const r of rects) { cuts.push(['x', r.x], ['x', r.x + r.w], ['y', r.y], ['y', r.y + r.h]); }
  for (const [ax, c] of cuts) {
    if (ax === 'x' && (c <= x0 + EPS || c >= x0 + w - EPS)) continue;
    if (ax === 'y' && (c <= y0 + EPS || c >= y0 + h - EPS)) continue;
    const a = [], b = [];
    let ok = true;
    for (const r of rects) {
      const lo = ax === 'x' ? r.x + r.w <= c + EPS : r.y + r.h <= c + EPS;
      const hi = ax === 'x' ? r.x >= c - EPS : r.y >= c - EPS;
      if (lo) a.push(r); else if (hi) b.push(r); else { ok = false; break; }
    }
    if (!ok || !a.length || !b.length) continue;
    const [w1, h1, x2, y2, w2, h2] = ax === 'x' ? [c - x0, h, c, y0, x0 + w - c, h] : [w, c - y0, x0, c, w, y0 + h - c];
    if (a.every(inside) && guillotine(a, x0, y0, w1, h1) && guillotine(b, x2, y2, w2, h2)) return true;
  }
  return false;
}

export function testGroups() {
  const checks = [];

  // Vier halbe K 188 (2.40 × 2.00 m) passen zu zweit in eine Matte 5.00 × 2.00 m
  const p1 = schnittPlan(liste(lager(1, 4, 'K188', 2400, 2000)));
  const g1 = p1.gruppen[0];
  checks.push({ ok: p1.gruppen.length === 1 && g1.matten === 2 && g1.bilder.length === 1 && g1.bilder[0].anzahl === 2 && g1.bilder[0].teile.length === 2, text: `4 × 2.40 × 2.00 m aus K 188: ${g1.matten} Matten, ein Schnittbild «2 ×» mit je zwei Stücken` });
  checks.push({ ok: Math.abs(g1.verschnittM2 - 0.8) < 1e-9 && Math.abs(g1.verschnittPct - 4) < 1e-9 && Math.abs(g1.verschnittKg - g1.kgFormat * 0.8 / 10) < 1e-9 && Math.abs(g1.flaecheTeile - 19.2) < 1e-9, text: `Reste: 2 × 0.20 × 2.00 m = ${g1.verschnittM2.toFixed(2)} m² (${g1.verschnittPct.toFixed(1)} %), Gewicht nach Fläche` });
  checks.push({ ok: bildText(g1.bilder[0]).welche === 'Matte 1–2 (2 ×)' && bildText(g1.bilder[0]).teile === 'Pos. 1 (2 ×)', text: 'Bildtext: «Matte 1–2 (2 ×): Pos. 1 (2 ×)»' });

  // Ganze Matten (auch quer eingetragen) brauchen keinen Schnitt; ohne Zuschnitte kein Plan
  const p2 = schnittPlan(liste(lager(1, 3, 'K188', 5000, 2000), sanitizeMatte({ pos: 2, stk: 2, art: 'lager', katalog: 'K188', L: 2000, B: 5000 }, 1)));
  checks.push({ ok: !p2.hatZuschnitte && p2.gruppen.length === 0, text: 'Nur ganze Matten (auch quer eingetragen): keine Schneideskizze' });
  const z = zuschnitte(liste(lager(1, 3, 'K188', 5000, 2000), lager(2, 2, 'K188', 1000, 1000)));
  checks.push({ ok: z.gruppen.length === 1 && z.gruppen[0].ganz === 3 && z.gruppen[0].teile.length === 2, text: 'Ganze Matten zählen nur als «dazu ganze», Zuschnitte werden je Stück ausgerollt' });
  const p3 = schnittPlan(liste(sanitizeMatte({ pos: 1, stk: 1, art: 'lager', katalog: 'frei', typ: 'X', formatL: 3000, formatB: 1000, kgFormat: 20, L: 3000, B: 1500 }, 0)));
  checks.push({ ok: p3.hatZuschnitte && p3.passtNicht.length === 1 && p3.passtNicht[0].pos === 1 && p3.gruppen.length === 0, text: 'Zuschnitt grösser als die ganze Matte: Hinweis statt Plan' });
  checks.push({ ok: !schnittPlan(liste()).hatZuschnitte && !schnittPlan({}).hatZuschnitte && !schnittPlan(liste(sanitizeMatte({ pos: 1, stk: 2, art: 'liste', L: 2000, B: 1000 }, 0))).hatZuschnitte, text: 'Leere Liste, kein Mattenarray, nur Listenmatten: kein Plan' });

  // Drehen: K hat in beiden Richtungen gleiche Stäbe (darf drehen), Z nicht – ausser das Stück passt nur quer
  const pk = schnittPlan(liste(lager(1, 5, 'K188', 800, 1900)));
  const turnedK = pk.gruppen[0].bilder.flatMap((b) => b.teile).filter((t) => t.gedreht).length;
  checks.push({ ok: pk.gruppen[0].drehbar && pk.gruppen[0].matten === 1, text: `K 188, 5 × 0.80 × 1.90 m: in einer Matte (drehbar: ${pk.gruppen[0].drehbar}, gedreht: ${turnedK})` });
  const pz = schnittPlan(liste(lager(1, 2, 'Z348.5', 2000, 1000), lager(2, 1, 'Z348.5', 1500, 3000)));
  const tz = pz.gruppen[0].bilder.flatMap((b) => b.teile);
  checks.push({ ok: !pz.gruppen[0].drehbar && tz.filter((t) => t.pos === 1).every((t) => !t.gedreht) && tz.filter((t) => t.pos === 2).every((t) => t.gedreht && t.w === 3000 && t.h === 1500), text: 'Z 348.5: Stücke bleiben längs; nur das Stück 1.50 × 3.00 m (passt nur quer) liegt gedreht' });
  const svgZ = schnittSvg(pz.gruppen[0], pz.gruppen[0].bilder[0]);
  const svgK = schnittSvg(pk.gruppen[0], pk.gruppen[0].bilder[0]);
  checks.push({ ok: svgZ.includes('300 × 150 ↻') && !svgK.includes('↻'), text: 'Zeichnung: «↻» nur bei gedrehtem Stück einer Matte mit verschiedenen Stäben, Mass wie gezeichnet (300 × 150)' });

  // Gemischte Liste: Geometrie, Guillotine, Reihenfolge der Typen, gleiche Bilder zusammengefasst
  const mix = liste(
    lager(1, 4, 'K188', 2400, 2000), lager(2, 5, 'K188', 1200, 800), lager(3, 2, 'K188', 3000, 1500), lager(4, 3, 'K188', 5000, 2000),
    lager(5, 14, 'K335', 900, 650), lager(6, 3, 'K335', 4100, 350), lager(7, 7, 'HX257.63', 6300, 600), lager(8, 2, 'HX257.63', 2500, 2100),
    lager(9, 2, 'Z348.5', 2000, 1000), lager(10, 1, 'Z348.5', 1500, 3000),
  );
  const pm = schnittPlan(mix);
  const geo = pm.gruppen.every(geometrieOk);
  const gui = pm.gruppen.every((g) => g.bilder.every((b) => guillotine([...b.teile, ...b.reste], 0, 0, g.FL, g.FB)));
  checks.push({ ok: geo, text: 'Alle Schnittbilder: Stücke und Reste innerhalb des Formats, ohne Überlappung, Fläche = Format' });
  checks.push({ ok: gui, text: 'Alle Schnittbilder lassen sich mit durchgehenden Schnitten (Guillotine) zerlegen' });
  const count = (g) => g.bilder.reduce((s, b) => s + b.anzahl * b.teile.length, 0);
  checks.push({ ok: pm.gruppen.every((g) => count(g) === g.stueck && g.bilder.reduce((s, b) => s + b.anzahl, 0) === g.matten), text: 'Jeder Zuschnitt kommt genau einmal vor; Matten der Bilder = Anzahl Matten' });
  checks.push({ ok: pm.gruppen.map((g) => g.typ).join('|') === 'HX 257.63|K 188|K 335|Z 348.5', text: `Typen sortiert: ${pm.gruppen.map((g) => g.typ).join(', ')}` });
  const k188 = pm.gruppen.find((g) => g.typ === 'K 188');
  checks.push({ ok: k188.matten === 4 && k188.ganz === 3 && k188.stueck === 11, text: `K 188 gemischt: 11 Zuschnitte in ${k188.matten} Matten, dazu 3 ganze` });
  const hx = pm.gruppen.find((g) => g.typ === 'HX 257.63');
  checks.push({ ok: hx.matten === 4 && hx.bilder.some((b) => b.anzahl === 2), text: `HX 257.63: 7 Streifen 6.30 × 0.60 und 2 × 2.50 × 2.10 m in ${hx.matten} Matten (gleiche Bilder zusammengefasst)` });
  const svgs = pm.gruppen.flatMap((g) => g.bilder.map((b, i) => schnittSvg(g, b, { width: 340, id: `t${i}` })));
  checks.push({ ok: svgs.every((s) => s.startsWith('<svg') && s.endsWith('</svg>') && !/NaN|undefined|Infinity/.test(s)), text: `${svgs.length} Zeichnungen ohne NaN/undefined` });

  // Bildschirm: jede Beschriftung mindestens 11 px in der schmalsten Spalte (SCHNITT_BILDSCHIRM.anzeige), ganz in ihrem
  // Stück bzw. Rest, keine auf einer anderen – auch mit vielen kleinen Zuschnitten; zu kleine Felder bleiben leer
  {
    const S = SCHNITT_BILDSCHIRM;
    const AW = { '.': 0.278, ' ': 0.278, '×': 0.584, '↻': 1 }; // Arial-Breiten (em), Buchstaben fett grosszügig 0.611
    const tw = (t, s) => [...t].reduce((a, c) => a + (AW[c] ?? (/\d/.test(c) ? 0.556 : 0.611)), 0) * s;
    const texts = (svg) => [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="([\d.]+)"([^>]*)>([^<]*)<\/text>/g)].map(([, x, y, s, rest, t]) => {
      x = +x; y = +y; s = +s;
      const w = tw(t, s);
      let b = { x0: x - w / 2, x1: x + w / 2, y0: y - 0.72 * s, y1: y + 0.05 * s }; // Ziffern: Versalhöhe über der Grundlinie
      const r = /rotate\(-90 ([\d.]+) ([\d.]+)\)/.exec(rest);
      if (r) {
        const cx = +r[1], cy = +r[2];
        const p = [[b.x0, b.y0], [b.x1, b.y1]].map(([px, py]) => [cx + (py - cy), cy - (px - cx)]);
        b = { x0: Math.min(p[0][0], p[1][0]), x1: Math.max(p[0][0], p[1][0]), y0: Math.min(p[0][1], p[1][1]), y1: Math.max(p[0][1], p[1][1]) };
      }
      return { t, s, ...b };
    });
    const felder = (svg) => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="(?:#dbeafe|url\([^)]*\))"/g)].map(([, x, y, w, h]) => ({ x0: +x, y0: +y, x1: +x + +w, y1: +y + +h }));
    const klein = liste(...Array.from({ length: 12 }, (_, i) => lager(100 + i, 2, 'K188', 150 + i * 37, 120 + i * 23)), lager(7, 30, 'K188', 400, 300), lager(1, 25, 'K335', 300, 250), lager(2, 9, 'K335', 120, 4800), lager(3, 6, 'K335', 5000, 140), lager(8, 12, 'Z348.5', 250, 2000));
    let n = 0, minPx = Infinity, bilder = 0;
    const bad = [];
    const viele = liste(...Array.from({ length: 40 }, (_, i) => lager(20 + i, 1 + (i % 3), 'K283', 1100 + ((i * 370) % 3300), 400 + ((i * 230) % 1500))));
    for (const l of [mix, viele, klein]) {
      for (const g of schnittPlan(l).gruppen) {
        g.bilder.forEach((b, i) => {
          bilder++;
          const svg = schnittSvg(g, b, { ...S, id: `s${i}` });
          const [vw, vh] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);
          const T = texts(svg), F = felder(svg);
          T.forEach((a, k) => {
            n++;
            minPx = Math.min(minPx, (a.s * S.anzeige) / S.width);
            if (a.x0 < -0.5 || a.y0 < -0.5 || a.x1 > vw + 0.5 || a.y1 > vh + 0.5) bad.push(`${a.t} ragt hinaus`);
            if (k > 0) { // ausser dem Gesamtmass oben: ganz im eigenen Stück bzw. Rest
              const cx = (a.x0 + a.x1) / 2, cy = (a.y0 + a.y1) / 2;
              const f = F.find((q) => cx >= q.x0 && cx <= q.x1 && cy >= q.y0 && cy <= q.y1);
              if (!f || a.x0 < f.x0 - 0.5 || a.x1 > f.x1 + 0.5 || a.y0 < f.y0 - 0.5 || a.y1 > f.y1 + 0.5) bad.push(`${a.t} über den Rand des Felds`);
            }
            for (const c of T.slice(k + 1)) if (Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 0.5 && Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 0.5) bad.push(`${a.t} × ${c.t}`);
          });
        });
      }
    }
    checks.push({ ok: !bad.length && minPx >= 11 && n > 3 * bilder, text: `Bildschirm: Schrift der Schneideskizze mindestens 11 px bei ${S.anzeige} px Breite (kleinste ${minPx.toFixed(2)} px, ${n} Beschriftungen in ${bilder} Bildern), jede ganz in ihrem Feld, keine über einer anderen${bad.length ? ` – ${bad.slice(0, 4).join('; ')}` : ''}` });
    // Druck unverändert: ohne anzeige/minPx die bisherigen Grössen (Rest 9.5, Pos. 12, Mass 10)
    const druck = new Set(svgs.join('').match(/font-size="[\d.]+"/g));
    checks.push({ ok: [...druck].every((x) => /^font-size="(9|9\.5|10|11|12)"$/.test(x)) && druck.has('font-size="9.5"') && druck.has('font-size="10"') && druck.has('font-size="12"'), text: 'Druck: Schneideskizze mit den bisherigen Schriftgrössen (am Bildschirm grösser)' });
  }

  // Grenze der Rechenzeit
  const big = schnittPlan(liste(lager(1, MAX_TEILE + 1, 'K188', 500, 500)));
  checks.push({ ok: big.gruppen[0].zuViele && big.gruppen[0].bilder.length === 0, text: `Mehr als ${MAX_TEILE} Zuschnitte eines Typs: keine Skizze, nur Hinweis` });

  // Druck: Seiten «Schneideskizze» nach den Mattenseiten, Seitenzahlen stimmen, Kopf nie allein unten
  const model = createModel();
  const l = model.projekt.listen[0];
  l.art = 'matten';
  l.matten = mix.matten;
  const html = renderPrint(model, {});
  const pageNos = [...html.matchAll(/class="pp-page-no">(\d+)\/(\d+)</g)].map((m) => [Number(m[1]), Number(m[2])]);
  const total = pageNos.length ? pageNos[0][1] : 0;
  const sections = (html.match(/<section class="pp-page/g) || []).length;
  checks.push({ ok: html.includes('Schneideskizze Lagermatten') && sections === total && pageNos.every(([n, t], i) => t === total && n === i + 2), text: `Druck: ${sections} Seiten, die letzten mit Schneideskizze, Seitenzahlen 2/${total} … ${total}/${total}` });
  const many = liste(...Array.from({ length: 40 }, (_, i) => lager(20 + i, 1 + (i % 3), 'K283', 1100 + ((i * 370) % 3300), 400 + ((i * 230) % 1500))));
  const pages = planCutPages(schnittPlan(many));
  const noLonelyHead = pages.every((p) => p[p.length - 1].kind === 'row');
  const conts = pages.slice(1).every((p) => p[0].kind === 'head' && p[0].cont);
  checks.push({ ok: pages.length >= 3 && noLonelyHead && conts && pages.every((p) => p.filter((x) => x.kind === 'row').length <= 4), text: `40 verschiedene Zuschnitte K 283: ${pages.length} Seiten, höchstens 4 Bildzeilen je Seite, Kopf «Fortsetzung» oben, nie allein unten` });
  // kurze Liste: Matten und Schneideskizze auf dem Deckblatt statt drei fast leerer Blätter
  model.projekt.listen[0].matten = [lager(1, 2, 'K188', 5000, 2000), lager(2, 3, 'K188', 2400, 1200)];
  const short = renderPrint(model, {});
  const shortSecs = (short.match(/<section class="pp-page/g) || []).length;
  checks.push({ ok: shortSecs === 1 && short.includes('<h2>Matten</h2>') && short.includes('pp-cut-inline') && short.includes('Seite 1/1'), text: 'Mattenliste mit 2 Positionen: Zusammenzug, Matten und Schneideskizze auf einem Blatt (Seite 1/1)' });
  const ten = Array.from({ length: 12 }, (_, i) => lager(i + 1, 2, i % 2 ? 'K335' : 'K188', 1000 + i * 300, 800 + i * 100));
  model.projekt.listen[0].matten = ten;
  const long = renderPrint(model, {});
  const longNos = [...long.matchAll(/class="pp-page-no">(\d+)\/(\d+)</g)].map((m) => [Number(m[1]), Number(m[2])]);
  const longSecs = (long.match(/<section class="pp-page/g) || []).length;
  checks.push({ ok: !long.includes('<h2>Matten</h2>') && longSecs === longNos[0][1] && longNos.every(([n], i) => n === i + 2) && long.includes('pp-cut-inline'), text: `12 Matten: eigene Mattenseiten, Schneideskizze beginnt unter der letzten Matte, Seiten 2 … ${longSecs} stimmen` });
  model.projekt.listen[0].matten = [lager(1, 2, 'K188', 5000, 2000)];
  checks.push({ ok: !renderPrint(model, {}).includes('Schneideskizze'), text: 'Druck ohne Zuschnitte: keine Seite Schneideskizze' });

  return [{ title: 'Schneideskizze Matten', checks }];
}
