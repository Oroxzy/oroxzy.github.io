// Tests Skizzen: Geometrie, grosse und kleine Skizze
import { MIN_BAR_PX, overlaps, geometry, editorSvg, steelBar, compactSvg, cmText, readableAngle, formText, fitView, toPx, toMm, compressLen, lengthFromDrag, angleFromDrag, angleDragOffset, envelopeSvg, LISTE_MINI, LISTE_MINI_PX } from './sketch.js';
import { TEMPLATES, toSchenkel, defaultParams } from './shapes.js';

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

export function testGroups() {
  const checks = [];
  const L = [{ L: 400, A: 90 }, { L: 600, A: 0 }];
  const g = geometry(L, 12, 'd3', { rotate: 0 });
  const last = g.path[g.path.length - 1];
  // Achse: erste Gerade 364, Bogen r = 30 im Uhrzeigersinn, dann 564 nach unten
  checks.push({ ok: near(g.path[1].x, 364) && near(g.path[1].y, 0), text: 'L-Form: erste Gerade 400 − 36 = 364 mm' });
  checks.push({ ok: near(last.x, 394, 1e-6) && near(last.y, -(30 + 564), 1e-6), text: `L-Form: Ende bei (394 | −594) (${last.x.toFixed(1)} | ${last.y.toFixed(1)})` });
  checks.push({ ok: g.bends.length === 1 && near(g.bends[0].c.x, 364) && near(g.bends[0].c.y, -30), text: 'Bogenmittelpunkt rechts der Laufrichtung (positiv = Uhrzeigersinn)' });
  checks.push({ ok: near(g.legs[0].end.x, 394) && near(g.legs[0].end.y, 0), text: 'Griff Schenkel 1 am Achs-Eckpunkt' });
  const gu = geometry([{ L: 300, A: 180 }, { L: 300, A: 0 }], 12, 'd3', { rotate: 0 });
  const end = gu.path[gu.path.length - 1];
  checks.push({ ok: near(end.x, 0, 1e-6) && near(end.y, -60, 1e-6), text: 'Schlaufe: zweiter Schenkel parallel zurück, Abstand 2·r_Achse' });

  const auto = geometry(L, 12, 'd3');
  checks.push({ ok: Math.abs(auto.rotation) < 1e-9, text: 'Ausrichtung: erster Schenkel waagrecht' });
  const zBefore = geometry([{ L: 1530, A: -90 }, { L: 990, A: 90 }, { L: 1460, A: 0 }], 10);
  const zAfter = geometry([{ L: 1530, A: -90 }, { L: 990, A: 45 }, { L: 1460, A: 0 }], 10);
  checks.push({ ok: Math.abs(zBefore.rotation) < 1e-9 && Math.abs(zAfter.rotation) < 1e-9 && Math.abs(zAfter.legs[0].dir.y) < 1e-9, text: 'oberen Winkel geändert: Skizze kippt nicht, der erste Schenkel bleibt waagrecht (Fehler: sonst sah es aus, als ändere sich der untere Winkel)' });
  const b135 = geometry(toSchenkel(TEMPLATES.find((x) => x.id === 'buegel135'), { A: 250, B: 400, H: 80 }), 8);
  const bw = b135.bbox.maxX - b135.bbox.minX;
  const bh = b135.bbox.maxY - b135.bbox.minY;
  checks.push({ ok: Math.abs(bw - 250) < 2 && Math.abs(bh - 400) < 2, text: `Bügel liegt gerade (Schenkel nach dem Haken waagrecht), nicht schräg (${bw.toFixed(0)} × ${bh.toFixed(0)} mm)` });
  const b135b = geometry(toSchenkel(TEMPLATES.find((x) => x.id === 'buegel135'), { A: 250, B: 600, H: 80 }), 8);
  checks.push({ ok: Math.abs(b135b.rotation - b135.rotation) < 1e-9, text: 'Bügel: andere Höhe, gleiche Ausrichtung' });
  checks.push({ ok: geometry(L, 12, 'd3', { rotate: 0 }).rotation === 0, text: 'feste Ausrichtung beim Ziehen' });
  const ed = editorSvg({ ds: 12, rolle: 'd3', form: { schenkel: L } }, { interactive: true, bad: new Set([1]) });
  checks.push({ ok: ed.svg.startsWith('<svg') && ed.svg.includes('>40<') && ed.svg.includes('>60<'), text: 'Editor: Masse in cm (40 und 60)' });
  checks.push({ ok: (ed.svg.match(/data-drag="len"/g) || []).length === 2 && (ed.svg.match(/data-drag="ang"/g) || []).length === 1, text: 'Editor: 2 Längengriffe, 1 Winkelgriff' });
  checks.push({ ok: ed.svg.includes('data-ref="L:1"') && ed.svg.includes('#dc2626'), text: 'Editor: Schenkel mit Warnung rot markiert' });
  checks.push({ ok: !editorSvg({ ds: 12, rolle: 'd3', form: { schenkel: L } }).svg.includes('90°') && (ed.svg.match(/90°/g) || []).length === 1, text: 'Editor: 90° wird nicht beschriftet (nur in der Hervorhebung des Winkelgriffs)' });
  const ang = editorSvg({ ds: 12, form: { schenkel: [{ L: 400, A: 45 }, { L: 600, A: 0 }] } });
  checks.push({ ok: ang.svg.includes('45°') && !ang.svg.includes('data-drag'), text: 'Editor: 45° beschriftet; ohne interactive keine Griffe' });
  const v = ed.view;
  const p = toMm(v, toPx(v, { x: 123, y: -45 }));
  checks.push({ ok: near(p.x, 123, 1e-9) && near(p.y, -45, 1e-9), text: 'Umrechnung mm ↔ px ist umkehrbar' });
  // Betonstahl: dünn = eine graue Linie, dick = plastischer Stab aus mehreren Ebenen
  const axis = geometry(toSchenkel(TEMPLATES.find((x) => x.id === 'buegel135'), { A: 250, B: 400, H: 80 }), 12).path.map((q) => ({ x: q.x * 1.2 + 50, y: 500 - q.y * 1.2 }));
  const thin = steelBar(axis, 4);
  const fat = steelBar(axis, 14);
  checks.push({ ok: (thin.match(/<path/g) || []).length === 1 && thin.startsWith('<path class="bar"') && !thin.includes('<g'), text: 'Betonstahl dünn (unter 6 px, nur noch direkt über steelBar): nur die graue Linie' });
  checks.push({ ok: fat.startsWith('<path class="bar"') && (fat.match(/<path/g) || []).length > 10 && fat.includes('class="ribs"') && fat.includes('pointer-events="none"'), text: 'Betonstahl dick: erster Pfad «bar», darüber Schattierung und Rippen, fängt keine Klicks ab' });
  const odd = steelBar([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 3 }, { x: 0, y: 3 }], 30) + steelBar([{ x: 5, y: 5 }, { x: 5, y: 5 }], 20) + steelBar([], 20);
  checks.push({ ok: ![thin, fat, odd].some((x) => /NaN|Infinity|undefined/.test(x)) && !fat.includes('<defs') && !fat.includes(' id='), text: 'Betonstahl: keine ungültigen Zahlen (auch bei doppelten Punkten und Kehrtwende), keine IDs/Filter' });
  checks.push({ ok: fat.length < 150000, text: `Betonstahl: grosser Bügel bleibt unter 150 KB (${(fat.length / 1024).toFixed(1)} KB)` });
  checks.push({ ok: editorSvg({ ds: 10, form: { schenkel: [] } }).view === null, text: 'Editor ohne Schenkel: Hinweis statt Absturz' });
  // Stabenden: gewölbte Stirnfläche innerhalb der Stablänge; Verlauf quer zum Stab fein abgestuft
  const straight = steelBar([{ x: 20, y: 50 }, { x: 320, y: 50 }], 20);
  const caps = [...straight.matchAll(/<ellipse cx="([\d.]+)" cy="[\d.]+" rx="([\d.]+)"/g)].map((mm) => [Number(mm[1]), Number(mm[2])]);
  const xs = [...straight.matchAll(/[ML](-?[\d.]+) /g)].map((mm) => Number(mm[1]));
  checks.push({ ok: caps.length >= 4 && caps.every(([cx, rx]) => cx - rx >= 19.9 && cx + rx <= 320.1) && Math.max(...xs) <= 320.1 && Math.min(...xs) >= 19.9, text: 'Betonstahl: Stirnflächen an beiden Enden, nichts ragt über das Ende der Achse hinaus (Ende = Mass)' });
  const layers = (wd) => (steelBar([{ x: 0, y: 0 }, { x: 300, y: 0 }], wd).match(/<(path|ellipse)/g) || []).length;
  checks.push({ ok: layers(10) < layers(20) && layers(20) < layers(40) && layers(40) <= 70, text: `Betonstahl: Ebenen wachsen mit der Breite (10/20/40 px: ${layers(10)}/${layers(20)}/${layers(40)})` });
  checks.push({ ok: fat.includes('class="ribs"') && /class="ribs" d="M[^"]*z" fill=/.test(steelBar(axis, 14)), text: 'Betonstahl ab 11 px: Rippen als gefüllte Sicheln' });

  // Grosse Skizze: Vermassung, Winkel, Griffe
  const uForm = { ds: 12, rolle: 'd3', form: { schenkel: [{ L: 450, A: 90 }, { L: 300, A: 90 }, { L: 500, A: 0 }] } };
  const kinds = [
    ['Bügel 135°', 12, toSchenkel(TEMPLATES.find((x) => x.id === 'buegel135'), { A: 300, B: 500, H: 100 })],
    ['Kröpfung', 20, toSchenkel(TEMPLATES.find((x) => x.id === 'kroepfung'), null)],
    ['Schlaufe', 26, toSchenkel(TEMPLATES.find((x) => x.id === 'schlaufe'), null)],
    ['Endhaken', 16, toSchenkel(TEMPLATES.find((x) => x.id === 'haken1'), null)],
    ['Stützbügel', 14, toSchenkel(TEMPLATES.find((x) => x.id === 'stuetzbuegel'), null)],
    ['Bügel 90°', 10, toSchenkel(TEMPLATES.find((x) => x.id === 'buegel90'), null)],
  ];
  const u = editorSvg(uForm, { interactive: true });
  checks.push({ ok: (u.svg.match(/data-drag="len"/g) || []).length === 3 && (u.svg.match(/data-drag="ang"/g) || []).length === 2 && u.svg.includes('data-leg="2"') && u.svg.includes('data-bend="1"'), text: 'Skizze: U-Bügel mit 3 Längengriffen und 2 Winkelgriffen (data-drag)' });
  checks.push({ ok: ['>45<', '>30<', '>50<'].every((x) => u.svg.includes(x)) && u.dims.every((dm) => dm.kind === 'dim'), text: 'Skizze: U-Bügel 45/30/50 – alle Masse in cm an einer Masslinie' });
  checks.push({ ok: u.dims.every((dm, i) => near(Math.hypot(dm.A1.x - dm.A0.x, dm.A1.y - dm.A0.y), uForm.form.schenkel[i].L * u.view.k, 1e-6)), text: 'Skizze: Masslinie = Aussenmass L im Massstab' });
  // Masslinien ausserhalb der Form: von der Bildmitte aus gesehen jenseits des Schenkels
  const mid = { x: 380, y: 210 };
  checks.push({ ok: u.dims.every((dm) => (dm.A0.x - mid.x) * dm.nv.x + (dm.A0.y - mid.y) * dm.nv.y > 0), text: 'Skizze: Masslinien liegen ausserhalb der Form' });
  const act = editorSvg(uForm, { interactive: true, active: { kind: 'len', index: 1 } });
  checks.push({ ok: act.svg.includes('class="grip grip-len active"') && act.svg.includes('>30 cm<') && !u.svg.includes('class="bubble"') && !editorSvg(uForm).svg.includes('data-drag'), text: 'Skizze: gezogener Griff zeigt den Wert (30 cm); ohne interactive keine Griffe' });
  const a45 = editorSvg({ ds: 12, form: { schenkel: [{ L: 400, A: 45 }, { L: 600, A: 0 }] } });
  checks.push({ ok: (a45.svg.match(/>45°</g) || []).length === 1 && /A[\d.]+ [\d.]+ 0 0 [01] /.test(a45.svg) && !editorSvg(uForm).svg.includes('°<'), text: 'Skizze: 45° mit Winkelbogen beschriftet, 90° nicht' });
  const all = kinds.map(([, ds, schenkel]) => editorSvg({ ds, form: { schenkel } }, { interactive: true, showRoll: true, bad: new Set([0]) }).svg).join('');
  checks.push({ ok: !/NaN|Infinity|undefined/.test(all) && !all.includes('<defs') && !/ id=/.test(all) && !all.includes('filter'), text: 'Skizze: Bügel, Kröpfung, Schlaufe, Endhaken, Stützbügel ohne ungültige Zahlen, ohne IDs/Filter' });
  const bgl = editorSvg({ ds: 12, form: { schenkel: kinds[0][2] } }, { interactive: true });
  const bglPlain = editorSvg({ ds: 12, form: { schenkel: kinds[0][2] } }).svg;
  checks.push({ ok: bgl.dims.filter((dm) => dm.kind === 'dup').length === 3 && (bgl.svg.match(/>135°</g) || []).length === 1 && (bglPlain.match(/>10</g) || []).length === 1, text: 'Skizze: Bügel – gleiche Seiten und die zwei Haken nur einmal vermasst, 135° einmal' });
  const stz = editorSvg({ ds: 14, form: { schenkel: kinds[4][2] } });
  checks.push({ ok: stz.dims[1].kind === 'dim' && stz.dims[1].off > 100, text: 'Skizze: Steg des Stützbügels wird ganz aussen vermasst (Masslinie nicht über dem Fuss)' });
  // Griffe weichen einander aus: kleinster Abstand zweier Griffe
  const gap = (out) => {
    const pts = [...out.grips.len, ...out.grips.ang];
    let min = Infinity;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) min = Math.min(min, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y));
    return min;
  };
  const b90 = editorSvg({ ds: 10, form: { schenkel: kinds[5][2] } }, { interactive: true });
  checks.push({ ok: gap(b90) >= 19 && gap(bgl) >= 19 && gap(u) >= 19, text: `Skizze: Griffe liegen nie übereinander, auch an der Hakenecke des Bügels (kleinster Abstand 90°-Bügel ${gap(b90).toFixed(0)} px, 135°-Bügel ${gap(bgl).toFixed(0)} px)` });
  // Winkelgriff nach einem Haken: aussen neben dem Bogen (weiter vom Bogenmittelpunkt entfernt als die Aussenkante)
  const hk1 = editorSvg({ ds: 16, form: { schenkel: kinds[3][2] } }, { interactive: true });
  const hkC = toPx(hk1.view, hk1.geometry.bends[0].c);
  const hkR = Math.hypot(hk1.grips.ang[0].x - hkC.x, hk1.grips.ang[0].y - hkC.y);
  checks.push({ ok: hkR > (hk1.geometry.rAx + 8) * hk1.view.k + 6, text: 'Skizze: Winkelgriff nach einem Haken sitzt aussen neben dem Bogen, nicht auf dem Hakenstück' });
  // Stahltextur auch bei sehr kleinem Massstab (langer Stab): Mindestbreite, Rippen sichtbar
  const long = editorSvg({ ds: 10, form: { schenkel: [{ L: 9000, A: 90 }, { L: 300, A: 0 }] } });
  checks.push({ ok: long.view.k * 10 < 1 && long.svg.includes('class="ribs"') && long.svg.includes(`stroke-width="${MIN_BAR_PX}"`), text: 'Skizze: auch ein 9 m langer Stab Ø 10 wird als Rippenstahl gezeichnet (Mindestbreite 7 px)' });
  checks.push({ ok: (steelBar([{ x: 0, y: 0 }, { x: 300, y: 0 }], 7).match(/<(path|ellipse)/g) || []).length <= 20, text: 'Betonstahl bei 7 px: höchstens 20 Ebenen' });
  // Biegerolle: Kreis um den Bogenmittelpunkt mit dem Innenradius im Massstab, einmal beschriftet
  const rollOn = editorSvg(uForm, { showRoll: true });
  const rollC = [...rollOn.svg.matchAll(/<g class="roll"[^>]*><circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((mm) => mm.slice(1).map(Number));
  const c0 = toPx(rollOn.view, rollOn.geometry.bends[0].c);
  checks.push({ ok: rollC.length === 2 && near(rollC[0][2], 24 * rollOn.view.k, 0.06) && near(rollC[0][0], c0.x, 0.06) && near(rollC[0][1], c0.y, 0.06), text: 'Biegerolle: Kreis je Biegung um den Bogenmittelpunkt, Radius = Innenradius (Ø 12, d3: 24 mm) im Massstab' });
  checks.push({ ok: (rollOn.svg.match(/>d3 · Ø 48 mm</g) || []).length === 1 && !editorSvg(uForm).svg.includes('class="roll"') && !editorSvg(uForm).svg.includes(' · Ø '), text: 'Biegerolle: einmal beschriftet («d3 · Ø 48 mm»); ohne showRoll kein Kreis' });
  checks.push({ ok: editorSvg({ ds: 20, rolle: 'd1', form: uForm.form }, { showRoll: true }).svg.includes('>d1 · Ø 300 mm<') && (editorSvg({ ds: 12, form: { schenkel: kinds[0][2] } }, { showRoll: true }).svg.match(/<g class="roll"/g) || []).length === 4, text: 'Biegerolle: d1 = 15 Ø; Bügel mit zwei Haken an einer Ecke zeigt dort eine Rolle (4 statt 5)' });
  // Ziehen am Winkel mit Startversatz: kein Sprung beim Anfassen
  const corner = { x: 100, y: 0 };
  const grab = { x: 140, y: -25 }; // Griff neben der Richtung des Schenkels (roh 32°)
  const off = angleDragOffset(corner, { x: 1, y: 0 }, grab, 45);
  checks.push({ ok: angleFromDrag(corner, { x: 1, y: 0 }, grab) === 30 && angleFromDrag(corner, { x: 1, y: 0 }, grab, { offset: off }) === 45 && angleFromDrag(corner, { x: 1, y: 0 }, { x: 140, y: -26 }, { offset: off }) === 45, text: 'Ziehen Winkel: mit Startversatz bleibt der Winkel beim Anfassen stehen (ohne spränge er von 45° auf 30°)' });
  checks.push({ ok: angleFromDrag(corner, { x: 1, y: 0 }, { x: 125, y: -40 }, { offset: off }) === 75 && angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -10, y: 0.1 }, { offset: 170 }) === -15, text: 'Ziehen Winkel: Versatz dreht mit dem Zeiger mit und bleibt im Bereich (−180°, 180°]' });

  // Nie übereinander: Rechtecke der Zahlen-Pillen, Gradzahlen und der Rollen-Beschriftung gegeneinander und gegen die
  // Trefferkreise der Griffe (Radius 13) – alle Palettenformen und freie Formen, drei Skizzengrössen, mit/ohne Rolle
  const clashes = (out) => {
    const list = [];
    const ls = out.labels || [];
    for (let i = 0; i < ls.length; i++) {
      for (let j = i + 1; j < ls.length; j++) {
        if (Math.min(ls[i].x1, ls[j].x1) - Math.max(ls[i].x0, ls[j].x0) > 0.5 && Math.min(ls[i].y1, ls[j].y1) - Math.max(ls[i].y0, ls[j].y0) > 0.5) list.push(`${ls[i].kind}${ls[i].i}×${ls[j].kind}${ls[j].i}`);
      }
      for (const q of [...out.grips.len, ...out.grips.ang]) {
        if (q && Math.hypot(Math.max(ls[i].x0 - q.x, 0, q.x - ls[i].x1), Math.max(ls[i].y0 - q.y, 0, q.y - ls[i].y1)) < 12.5) list.push(`${ls[i].kind}${ls[i].i}×Griff`);
      }
    }
    return list;
  };
  const freeForms = [];
  for (const a of [15, 30, 45, 60, 75, 120, 150]) {
    freeForms.push([`Z ${a}°`, [{ L: 400, A: a }, { L: 300, A: -a }, { L: 400, A: 0 }]]);
    freeForms.push([`Kröpfung ${a}°`, [{ L: 1500, A: -a }, { L: 200, A: a }, { L: 1500, A: 0 }]]);
    freeForms.push([`Winkel ${a}°`, [{ L: 500, A: a }, { L: 400, A: 0 }]]);
    freeForms.push([`kurze Haken ${a}°`, [{ L: 80, A: a }, { L: 600, A: -a }, { L: 80, A: 0 }]]);
    freeForms.push([`vier Schenkel ${a}°`, [{ L: 300, A: a }, { L: 150, A: a }, { L: 300, A: 90 }, { L: 200, A: 0 }]]);
  }
  freeForms.push(['9-m-Stab mit Haken 90°', [{ L: 9000, A: 90 }, { L: 300, A: 0 }]], ['9-m-Stab mit Haken 180°', [{ L: 9000, A: 180 }, { L: 150, A: 0 }]],
    ['Schlaufe ungleich', [{ L: 800, A: 180 }, { L: 600, A: 0 }]], ['Stützbügel', kinds[4][2]],
    ['45-15-54-50', [{ L: 450, A: 90 }, { L: 150, A: 45 }, { L: 540, A: -90 }, { L: 500, A: 0 }]],
    ['75° und 90°', [{ L: 300, A: 75 }, { L: 400, A: 90 }, { L: 250, A: 0 }]], ['eng 45°', [{ L: 100, A: 45 }, { L: 60, A: 45 }, { L: 60, A: 45 }, { L: 100, A: 0 }]]);
  const overlapCases = [];
  for (const tpl of TEMPLATES) for (const ds of [8, 12, 20, 26]) overlapCases.push([tpl.id, ds, toSchenkel(tpl, defaultParams(tpl))]);
  for (const [name, schenkel] of freeForms) for (const ds of [12, 20]) overlapCases.push([name, ds, schenkel]);
  let overlapCount = 0;
  let labelCount = 0;
  const overlapBad = [];
  for (const [name, ds, schenkel] of overlapCases) {
    for (const [width, height] of [[760, 420], [560, 340], [380, 300]]) {
      for (const showRoll of [false, true]) {
        const out = editorSvg({ ds, rolle: 'd3', form: { schenkel } }, { interactive: true, showRoll, width, height });
        overlapCount++;
        labelCount += out.labels.length;
        const list = clashes(out);
        if (list.length) overlapBad.push(`${name} Ø ${ds} ${width} px${showRoll ? ' Rolle' : ''}: ${list.join(' ')}`);
      }
    }
  }
  checks.push({ ok: !overlapBad.length && labelCount > 2 * overlapCount, text: `Skizze: Beschriftungen und Griffe überdecken sich nie (${overlapCount} Fälle, ${labelCount} Beschriftungen)${overlapBad.length ? ` – ${overlapBad.slice(0, 4).join('; ')}` : ''}` });
  // der Prüfer selbst erkennt eine Überdeckung
  checks.push({ ok: clashes({ labels: [{ kind: 'dim', i: 0, x0: 0, y0: 0, x1: 30, y1: 20 }, { kind: 'ang', i: 0, x0: 20, y0: 10, x1: 50, y1: 30 }], grips: { len: [{ x: 60, y: 20 }], ang: [] } }).length === 2, text: 'Skizze: Prüfung der Überdeckung erkennt Pille über Pille und Pille am Griff' });

  // Überdeckungen des Stabs mit sich selbst: Erkennung (reine Rechnung auf der Stabachse)
  const tplLegs = (id, params) => toSchenkel(TEMPLATES.find((x) => x.id === id), params);
  const lapRect = [{ L: 500, A: 90 }, { L: 350, A: 90 }, { L: 500, A: 90 }, { L: 350, A: 90 }, { L: 250, A: 0 }];
  const loop = [{ L: 600, A: 90 }, { L: 120, A: 90 }, { L: 200, A: 90 }, { L: 260, A: 0 }];
  const g135 = geometry(tplLegs('buegel135', { A: 300, B: 500, H: 100 }), 12);
  const o135 = overlaps(g135);
  const corner135 = g135.bends[0].c; // Biegerolle der Hakenecke
  checks.push({ ok: o135.length === 1 && o135[0].kind === 'parallel' && Math.hypot(o135[0].point.x - corner135.x, o135[0].point.y - corner135.y) < 45 && o135[0].length_mm > 60 && o135[0].length_mm < 160 && o135[0].a.s1 < o135[0].b.s0, text: `Überdeckung: Bügel 135° – eine Stelle an der Hakenecke (${o135.map((o) => `${o.kind} ${o.length_mm.toFixed(0)} mm`).join(', ')})` });
  const o90 = overlaps(geometry(tplLegs('buegel90', { A: 300, B: 500, H: 100 }), 12));
  checks.push({ ok: o90.length === 1 && o90[0].kind === 'parallel' && o90[0].gap < 0.5 && o90[0].length_mm > 150 && o90[0].length_mm < 200 && o90[0].a.s0 < 1, text: `Überdeckung: Bügel 90° – beide Haken liegen auf den Schenkeln (${o90.map((o) => o.length_mm.toFixed(0)).join(', ')} mm über die Ecke)` });
  const oLap = overlaps(geometry(lapRect, 12));
  checks.push({ ok: oLap.length === 1 && oLap[0].kind === 'parallel' && Math.abs(oLap[0].length_mm - 250) < 15 && oLap[0].a.leg === 0 && oLap[0].b.leg === 4 && oLap[0].same, text: `Überdeckung: Rechteck mit 25 cm Übergreifung – parallel, rund 250 mm (${oLap.map((o) => o.length_mm.toFixed(0)).join(', ')} mm), Schenkel 1 und 5` });
  const gLoop = geometry(loop, 12, 'd3', { rotate: 0 });
  const oLoop = overlaps(gLoop);
  checks.push({ ok: oLoop.length === 1 && oLoop[0].kind === 'cross' && oLoop[0].a.leg === 0 && oLoop[0].b.leg === 3 && Math.abs(oLoop[0].point.x - 406) < 1 && Math.abs(oLoop[0].point.y) < 1, text: `Überdeckung: Haken über den Stab – eine Kreuzung von Schenkel 1 und 4 bei (406 | 0) (${oLoop.map((o) => `${o.kind} ${o.point.x.toFixed(0)} | ${o.point.y.toFixed(0)}`).join(', ')})` });
  const none = TEMPLATES.filter((tpl) => !tpl.id.startsWith('buegel')).flatMap((tpl) => [8, 12, 26].map((ds) => [tpl.id, overlaps(geometry(toSchenkel(tpl, defaultParams(tpl)), ds)).length]));
  none.push(['Z 150°', overlaps(geometry([{ L: 400, A: 150 }, { L: 300, A: -150 }, { L: 400, A: 0 }], 12)).length], ['eng 45°', overlaps(geometry([{ L: 100, A: 45 }, { L: 60, A: 45 }, { L: 60, A: 45 }, { L: 100, A: 0 }], 12)).length]);
  checks.push({ ok: none.every(([, cnt]) => cnt === 0), text: `Überdeckung: U-Bügel, Winkel, Schlaufe, Haken und alle übrigen Palettenformen ohne Bügel liefern nichts${none.filter(([, cnt]) => cnt).map(([id]) => ` – ${id}`).join('')}` });
  // breit gezeichneter Stab (langer Stab, Mindestbreite): gewöhnliche Biegungen zählen nicht, eine enge Schlaufe schon
  const wide = (schenkel, ds) => editorSvg({ ds, form: { schenkel } }).overlaps;
  checks.push({ ok: wide([{ L: 9000, A: 90 }, { L: 300, A: 0 }], 10).length === 0 && wide([{ L: 9000, A: 135 }, { L: 600, A: 0 }], 10).length === 0 && wide([{ L: 6000, A: 180 }, { L: 6000, A: 0 }], 10).length === 1, text: 'Überdeckung: breit gezeichneter langer Stab – Biegung 90°/135° zählt nicht, Schlaufe mit dicht liegenden Schenkeln schon' });
  // Darstellung: überdeckte Teile liegen versetzt nebeneinander (overlap: false = ohne Versatz, zum Vergleich)
  const ovForms = [['Bügel 135°', 12, tplLegs('buegel135', { A: 300, B: 500, H: 100 })], ['Bügel 135° Ø 8', 8, tplLegs('buegel135', { A: 250, B: 400, H: 80 })], ['Bügel 90°', 16, tplLegs('buegel90', { A: 400, B: 600, H: 160 })],
    ['Übergreifung', 12, lapRect], ['Haken über Stab', 12, loop], ['Achterform', 12, [{ L: 400, A: 135 }, { L: 566, A: -135 }, { L: 400, A: -135 }, { L: 540, A: 0 }]], ['Schlaufe 6 m', 10, [{ L: 6000, A: 180 }, { L: 6000, A: 0 }]],
    ['Spirale', 10, [{ L: 400, A: 90 }, { L: 300, A: 90 }, { L: 400, A: 90 }, { L: 300, A: 90 }, { L: 400, A: 90 }, { L: 150, A: 0 }]],
    ['Stoss mitten im Stab', 10, [{ L: 300, A: 90 }, { L: 300, A: 90 }, { L: 600, A: 90 }, { L: 300, A: 90 }, { L: 600, A: 90 }, { L: 300, A: 90 }, { L: 300, A: 0 }]]];
  const plainU = editorSvg(uForm, { interactive: true });
  checks.push({ ok: editorSvg(uForm, { interactive: true, overlap: false }).svg === plainU.svg && plainU.overlaps.length === 0, text: 'Überdeckung: Form ohne Überdeckung wird gezeichnet wie ohne Versatz' });
  {
    const outs = ovForms.map(([, ds, schenkel]) => editorSvg({ ds, form: { schenkel } }, { interactive: true, showRoll: true }));
    const allSvg = outs.map((o) => o.svg).join('');
    const gripsOk = outs.every((o, i) => (o.svg.match(/data-drag="len"/g) || []).length === ovForms[i][2].length && (o.svg.match(/data-drag="ang"/g) || []).length === ovForms[i][2].length - 1 && [...o.grips.len, ...o.grips.ang].every((q) => q && Number.isFinite(q.x) && Number.isFinite(q.y)));
    const differs = outs.every((o, i) => o.overlaps.length > 0 && o.svg !== editorSvg({ ds: ovForms[i][1], form: { schenkel: ovForms[i][2] } }, { interactive: true, showRoll: true, overlap: false }).svg);
    const big = Math.max(...outs.map((o) => o.svg.length));
    checks.push({ ok: !/NaN|Infinity|undefined/.test(allSvg) && !allSvg.includes('<defs') && !/ id=/.test(allSvg) && !allSvg.includes('filter') && gripsOk && differs && big < 200000, text: `Überdeckung mit Versatz: ${ovForms.length} Formen ohne ungültige Zahlen, ohne IDs/Filter, alle Griffe da, Skizze unter 200 KB (${(big / 1024).toFixed(0)} KB)` });
  }
  // Übergreifung: das übergreifende Ende liegt eine Stabbreite + 2 px innen daneben; Griff, Klickfläche und Hervorhebung folgen
  const lapA = editorSvg({ ds: 12, form: { schenkel: lapRect } }, { interactive: true });
  const lap0 = editorSvg({ ds: 12, form: { schenkel: lapRect } }, { interactive: true, overlap: false });
  const lapShift = 12 * lap0.view.k + 2;
  const lapLeg = lapA.svg.match(/data-ref="L:4" x1="[\d.]+" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/);
  const lapHl = lapA.svg.match(/data-leg="4"><title>[^<]*<\/title><g class="hl"[^>]*><line x1="[\d.]+" y1="([\d.]+)"/);
  checks.push({ ok: Math.abs(lapA.grips.len[4].y - lap0.grips.len[4].y - lapShift) < 0.6 && Math.abs(lapA.grips.len[4].x - lap0.grips.len[4].x) < 0.6 && JSON.stringify(lapA.dims.map((dm) => dm.txt)) === JSON.stringify(lap0.dims.map((dm) => dm.txt)), text: 'Überdeckung: das übergreifende Ende liegt eine Stabbreite (+ 2 px) innen daneben, sein Griff wandert mit, die Masse bleiben' });
  checks.push({ ok: Boolean(lapLeg && lapHl) && Math.abs(Number(lapLeg[1]) - lapA.grips.len[4].y) < 0.2 && Math.abs(Number(lapLeg[2]) - lapA.grips.len[4].y) < 0.2 && Math.abs(Number(lapHl[1]) - lapA.grips.len[4].y) < 0.2, text: 'Überdeckung: Klickfläche und Hervorhebung des versetzten Schenkels liegen auf dem gezeichneten Stab (nicht eine Stabbreite daneben)' });
  // Stoss mitten im Stab (fern von Anfangs- und Endbogen): keine unechte Kröpfung – jede Gerade der Achse bleibt
  // parallel zu ihrem Schenkel, der Versatz geschieht in den Bögen
  const midLap = editorSvg({ ds: 10, form: { schenkel: ovForms[8][2] } }, { interactive: true });
  const midAxis = [...midLap.svg.match(/<path class="bar" d="([^"]+)"/)[1].matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((mm) => ({ x: Number(mm[1]), y: Number(mm[2]) }));
  let skew = 0;
  for (let i = 1; i < midAxis.length; i++) {
    const dx = midAxis[i].x - midAxis[i - 1].x;
    const dy = midAxis[i].y - midAxis[i - 1].y;
    if (Math.hypot(dx, dy) > 25 && Math.min(Math.abs(dx), Math.abs(dy)) > 0.6) skew++;
  }
  checks.push({ ok: midLap.overlaps.length >= 1 && midAxis.length > 20 && skew === 0, text: `Überdeckung: Stoss mitten im Stab – der Abschnitt liegt parallel daneben, kein Knick in einer Geraden (${skew} schräge Stücke)` });
  const loopA = editorSvg({ ds: 12, form: { schenkel: loop } }, { interactive: true });
  checks.push({ ok: (loopA.svg.match(/class="ov-gap"/g) || []).length === 1 && !editorSvg({ ds: 12, form: { schenkel: loop } }, { overlap: false }).svg.includes('ov-gap') && !lapA.svg.includes('ov-gap'), text: 'Überdeckung: Kreuzung mit heller Fuge um das obere Teil' });
  // Längengriff verdeckt weder das Stabende noch die Ecke
  const edTip = toPx(ed.view, ed.geometry.path[ed.geometry.path.length - 1]);
  const edCorner = toPx(ed.view, ed.geometry.legs[0].end);
  const tipDist = Math.hypot(ed.grips.len[1].x - edTip.x, ed.grips.len[1].y - edTip.y);
  const freeEnds = [...kinds, ['Winkel', 12, L], ['gerade', 12, [{ L: 3000, A: 0 }]], ...ovForms].map(([, ds, schenkel]) => {
    const out = editorSvg({ ds, form: { schenkel } }, { interactive: true, overlap: false });
    const tip = toPx(out.view, out.geometry.path[out.geometry.path.length - 1]);
    const q = out.grips.len[out.grips.len.length - 1];
    return Math.hypot(q.x - tip.x, q.y - tip.y);
  });
  checks.push({ ok: tipDist >= 12 && tipDist <= 20 && Math.abs(ed.grips.len[1].x - edTip.x) < 0.01 && ed.grips.len[1].y > edTip.y && Math.min(...freeEnds) >= 12 && ed.svg.includes('class="grip-link"'), text: `Skizze: Längengriff sitzt vor dem freien Stabende in der Verlängerung des Schenkels, das Stabende bleibt sichtbar (Abstand ${tipDist.toFixed(0)} px, kleinster über alle Formen ${Math.min(...freeEnds).toFixed(0)} px)` });
  checks.push({ ok: Math.abs(ed.grips.len[0].y - edCorner.y) < 0.01 && edCorner.x - ed.grips.len[0].x >= 12 + ed.geometry.rAx * ed.view.k - 0.01, text: 'Skizze: Längengriff vor einer Ecke sitzt auf dem geraden Stück vor dem Bogen (Ecke und Bogen bleiben sichtbar)' });
  // Ziehen am versetzten Griff: Es zählt die Bewegung in Richtung des Schenkels ab dem Anfasspunkt, nicht die Lage des Griffs
  const grabTip = toMm(ed.view, ed.grips.len[1]);
  const legDir = ed.geometry.legs[1].dir;
  {
    const o = { x: 0, y: 0 };
    const at = (d) => ({ x: d, y: 0 });
    checks.push({ ok: lengthFromDrag(1234, { x: 1, y: 0 }, o, at(0.5)) === 1234 && lengthFromDrag(1234, { x: 1, y: 0 }, o, at(-2)) === 1230 && lengthFromDrag(1234, { x: 1, y: 0 }, o, at(10)) === 1240, text: 'Ziehen Länge: 1234 mm springt nie gegen die Zugrichtung (kleiner Zug vorwärts bleibt 1234, nicht 1230)' });
    const ray = (deg) => ({ x: Math.cos(-deg * Math.PI / 180), y: Math.sin(-deg * Math.PI / 180) });
    checks.push({ ok: angleFromDrag(o, { x: 1, y: 0 }, ray(51), { from: 50 }) === 50 && angleFromDrag(o, { x: 1, y: 0 }, ray(58), { from: 50 }) === 60 && angleFromDrag(o, { x: 1, y: 0 }, ray(51)) === 45, text: 'Ziehen Winkel: 50° wird beim Weiterdrehen 60°, nie 45° (ohne «from» wie bisher aufs Raster)' });
    checks.push({ ok: angleFromDrag(o, { x: 1, y: 0 }, ray(158), { from: 160 }) === 160 && angleFromDrag(o, { x: 1, y: 0 }, ray(154), { from: 160 }) === 150, text: 'Ziehen Winkel: Haken 160° (nicht auf dem Raster) bleibt bei kleiner Gegendrehung, weiter gedreht 150°' });
  }
  checks.push({ ok: lengthFromDrag(600, legDir, grabTip, grabTip) === 600 && lengthFromDrag(600, legDir, grabTip, { x: grabTip.x + legDir.x * 70 + 33, y: grabTip.y + legDir.y * 70 }) === 670 && lengthFromDrag(600, legDir, grabTip, { x: grabTip.x - legDir.x * 148, y: grabTip.y - legDir.y * 148 }) === 450, text: 'Ziehen Länge: am Griff vor dem Stabende angefasst bleibt die Länge stehen, 70 mm ziehen gibt 67 cm (quer zählt nicht)' });
  // Beschriftungen und Griffe überdecken sich auch bei den Formen mit Überdeckung nie
  let ovCount = 0;
  const ovBad = [];
  for (const [name, ds, schenkel] of [...ovForms, ...ovForms.map(([name, , schenkel]) => [name, 20, schenkel])]) {
    for (const [width, height] of [[760, 420], [560, 340], [380, 300]]) {
      for (const showRoll of [false, true]) {
        const out = editorSvg({ ds, rolle: 'd3', form: { schenkel } }, { interactive: true, showRoll, width, height });
        ovCount++;
        const list = clashes(out);
        if (list.length) ovBad.push(`${name} Ø ${ds} ${width} px${showRoll ? ' Rolle' : ''}: ${list.join(' ')}`);
      }
    }
  }
  checks.push({ ok: !ovBad.length, text: `Überdeckung: Beschriftungen und Griffe überdecken sich auch bei Formen mit Überdeckung nie (${ovCount} Skizzen)${ovBad.length ? ` – ${ovBad.slice(0, 5).join('; ')}` : ''}` });

  // ----- Anordnung: Griffe, Biegerolle, «=», Hakenmass, flache Formen -----
  const sizes = [[760, 420], [343, 300]];
  // Mindestabstand der Griffe bei allen Palettenformen (Desktop und Handy): Knöpfe drängen sich nicht
  let gripMin = Infinity;
  let gripWorst = '';
  for (const tpl of TEMPLATES) {
    for (const ds of [8, 12, 16, 26]) {
      for (const [width, height] of sizes) {
        const d = gap(editorSvg({ ds, form: { schenkel: toSchenkel(tpl, defaultParams(tpl)) } }, { interactive: true, showRoll: true, width, height }));
        if (d < gripMin) { gripMin = d; gripWorst = `${tpl.id} Ø ${ds} ${width} px`; }
      }
    }
  }
  checks.push({ ok: gripMin >= 25, text: `Anordnung: Griffe halten bei allen Palettenformen mindestens 25 px Abstand (kleinster ${gripMin.toFixed(1)} px: ${gripWorst})` });
  // kurzer Schenkel: Längengriff neben dem Stab mit Verbindungslinie, Haken und Schräge bleiben frei
  const besideOk = (out, i) => {
    const q = out.grips.len[i];
    if (!q || !q.off || !q.foot) return false;
    const stroke = Math.max(MIN_BAR_PX, out.geometry.ds * out.view.k);
    const pts = out.geometry.path.map((pt) => toPx(out.view, pt));
    let dist = Infinity;
    for (let j = 1; j < pts.length; j++) {
      const dx = pts[j].x - pts[j - 1].x;
      const dy = pts[j].y - pts[j - 1].y;
      const t = Math.min(1, Math.max(0, ((q.x - pts[j - 1].x) * dx + (q.y - pts[j - 1].y) * dy) / (dx * dx + dy * dy || 1)));
      dist = Math.min(dist, Math.hypot(q.x - pts[j - 1].x - dx * t, q.y - pts[j - 1].y - dy * t));
    }
    return dist >= stroke / 2 + 9;
  };
  const tplOut = (id, ds, params, o = {}) => editorSvg({ ds, form: { schenkel: toSchenkel(TEMPLATES.find((x) => x.id === id), { ...defaultParams(TEMPLATES.find((x) => x.id === id)), ...(params || {}) }) } }, { interactive: true, ...o });
  const hk2 = tplOut('haken2', 12);
  const krp = tplOut('kroepfung', 16);
  const bg135 = tplOut('buegel135', 12);
  checks.push({ ok: besideOk(hk2, 0) && besideOk(krp, 1) && besideOk(bg135, 0) && (hk2.svg.match(/class="grip-link"/g) || []).length === 2 && !hk2.grips.len[1].off && !u.grips.len.some((q) => q.off), text: 'Anordnung: Längengriff eines kurzen Schenkels (Anfangshaken, Schräge der Kröpfung, Bügelhaken) sitzt neben dem Stab mit Verbindungslinie; lange Schenkel behalten ihn auf dem Stab' });
  // Stab mit zwei Endhaken: beide Hakenmasse auf gleicher Höhe (der Griff links verdrängt die Masslinie nicht)
  checks.push({ ok: hk2.dims[0].kind === 'dim' && hk2.dims[2].kind === 'dim' && Math.abs(hk2.dims[0].T.y - hk2.dims[2].T.y) < 0.5, text: 'Anordnung: Stab mit zwei Endhaken – die beiden Hakenmasse stehen gleich hoch' });
  // Biegerolle: keine Zahl, keine Gradzahl und kein Rollenschild auf einer Rollenscheibe; kein Endpunkt einer Masslinie darin
  let rollCount = 0;
  const rollBad = [];
  for (const tpl of TEMPLATES) {
    for (const ds of [8, 12, 16, 26]) {
      for (const [width, height] of sizes) {
        const out = editorSvg({ ds, form: { schenkel: toSchenkel(tpl, defaultParams(tpl)) } }, { interactive: true, showRoll: true, width, height });
        const disks = [...out.svg.matchAll(/<g class="roll"[^>]*><circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/g)].map((mm) => ({ x: Number(mm[1]), y: Number(mm[2]), r: Number(mm[3]) }));
        rollCount += disks.length;
        for (const dk of disks) {
          for (const lb of out.labels) if (Math.hypot(Math.max(lb.x0 - dk.x, 0, dk.x - lb.x1), Math.max(lb.y0 - dk.y, 0, dk.y - lb.y1)) < dk.r - 0.2) rollBad.push(`${tpl.id} Ø ${ds} ${width} px: ${lb.kind}${lb.i}`);
          for (const dm of out.dims) if (dm.kind === 'dim' && [dm.A0, dm.A1].some((q) => Math.hypot(q.x - dk.x, q.y - dk.y) < dk.r - 0.2)) rollBad.push(`${tpl.id} Ø ${ds} ${width} px: Masslinie ${dm.i}`);
        }
      }
    }
  }
  checks.push({ ok: rollCount > 100 && !rollBad.length, text: `Anordnung: Rollenschild, Zahlen und Endpunkte der Masslinien liegen nie auf einer Rollenscheibe (${rollCount} Scheiben)${rollBad.length ? ` – ${rollBad.slice(0, 4).join('; ')}` : ''}` });
  // Winkel überfahren: die Gradzahl (90°) liegt nicht auf dem Endpunkt einer Masslinie
  const uEq = tplOut('u', 12);
  const hov = uEq.svg.match(/data-bend="0"><title>[^<]*<\/title><g class="hl"[^>]*>.*?<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
  const hovRect = hov ? { x0: Number(hov[1]), y0: Number(hov[2]), x1: Number(hov[1]) + Number(hov[3]), y1: Number(hov[2]) + Number(hov[4]) } : null;
  checks.push({ ok: Boolean(hovRect) && uEq.dims.filter((dm) => dm.kind === 'dim').every((dm) => [dm.A0, dm.A1].every((q) => Math.hypot(Math.max(hovRect.x0 - q.x, 0, q.x - hovRect.x1), Math.max(hovRect.y0 - q.y, 0, q.y - hovRect.y1)) >= 3)), text: 'Anordnung: Gradzahl beim Überfahren des Winkelgriffs (U-Bügel 90°) hält Abstand zu den Endpunkten der Masslinien' });
  // gleich lange Gegenschenkel: «= Mass» statt einer zweiten Masslinie
  const schl = tplOut('schlaufe', 12);
  checks.push({ ok: uEq.dims[2].kind === 'dup' && Boolean(uEq.dims[2].eq) && uEq.svg.includes('>= 50<') && schl.svg.includes('>= 80<') && !u.svg.includes('>= ') && !bg135.svg.includes('>= '), text: 'Anordnung: U-Bügel 50/30/50 und Schlaufe zeigen am zweiten Schenkel «= 50» bzw. «= 80»; ungleiche Schenkel und geschlossene Bügel nicht' });
  // Bügel 135°: Hakenmass als Zahl nahe beim Haken mit kurzer Hinweislinie, keine Masslinie weit ausserhalb
  {
    const D = bg135.dims[0];
    const tip = toPx(bg135.view, bg135.geometry.path[0]);
    checks.push({ ok: D.kind === 'label' && Array.isArray(D.lead) && Math.hypot(D.T.x - tip.x, D.T.y - tip.y) < 60 && Math.hypot(D.lead[0].x - D.lead[1].x, D.lead[0].y - D.lead[1].y) < 50, text: `Anordnung: Bügel 135° – Hakenmass steht nahe beim Haken mit kurzer Hinweislinie (${D.kind}, ${D.T ? Math.hypot(D.T.x - tip.x, D.T.y - tip.y).toFixed(0) : '?'} px vom Hakenende)` });
  }
  // flache Formen nutzen die Breite; mit festgehaltener Abbildung (Ziehen) ändert sich der Massstab nicht
  const flatBar = editorSvg({ ds: 12, form: { schenkel: [{ L: 3000, A: 0 }] } }, { interactive: true });
  const flatDrag = editorSvg({ ds: 12, form: { schenkel: [{ L: 2400, A: 0 }] } }, { interactive: true, view: flatBar.view });
  const w90 = tplOut('winkel90', 12);
  checks.push({ ok: flatBar.view.k * 3000 >= 760 - 2 * 50 && tplOut('schlaufe', 12).view.k * 800 > 600 && Math.abs(w90.view.k * (w90.geometry.bbox.maxX - w90.geometry.bbox.minX) - 600) < 1 && flatDrag.view.k === flatBar.view.k, text: `Anordnung: gerader Stab und Schlaufe nutzen die Breite (Stab ${(flatBar.view.k * 3000).toFixed(0)} von 760 px), Formen mit Schenkeln zur Seite behalten den Rand für die Masse; beim Ziehen bleibt der Massstab` });
  // Miniskizze: Hakenmass des Bügels waagrecht an freiem Platz (nicht gedreht zwischen den Hakenstrichen)
  {
    const mini = compactSvg(toSchenkel(TEMPLATES.find((x) => x.id === 'buegel135'), { A: 250, B: 400, H: 80 }), 8, 'd3', { width: 280, height: 100, fontSize: 14, fixedSize: false });
    const hook = mini.match(/<text class="lbl"[^>]*>8<\/text>/g) || [];
    const kr = compactSvg(toSchenkel(TEMPLATES.find((x) => x.id === 'kroepfung'), null), 12, 'd3', { width: 280, height: 100, fontSize: 14, fixedSize: false });
    const b90m = compactSvg(toSchenkel(TEMPLATES.find((x) => x.id === 'buegel90'), null), 12, 'd3', { width: 380, height: 110, fontSize: 15, fixedSize: false });
    checks.push({ ok: hook.length === 1 && !hook[0].includes('transform') && kr.includes('class="lead"') && /<text class="lbl"[^>]*>20<\/text>/.test(kr) && (b90m.match(/>10</g) || []).length === 1 && !/NaN|undefined/.test(mini + kr + b90m), text: 'kompakt: eingeklemmtes Mass (Bügelhaken, Schräge der Kröpfung) steht waagrecht an freiem Platz, bei Bedarf mit Hinweislinie' });
    const h1 = compactSvg(toSchenkel(TEMPLATES.find((x) => x.id === 'haken1'), null), 12, 'd3');
    checks.push({ ok: /<text class="lbl"[^>]*>15<\/text>/.test(h1) && !(h1.match(/<text class="lbl"[^>]*>15<\/text>/) || [''])[0].includes('transform'), text: 'kompakt: Mass eines 180°-Hakens steht gerade (nicht schräg über dem Bogen)' });
  }

  const c = compactSvg([{ L: 3500, A: 90 }, { L: 150, A: 0 }], 12, 'd3');
  checks.push({ ok: c.includes('width="420"') && c.includes('>350<') && c.includes('>15<'), text: 'kompakt: 420 × 150, Masse in cm' });
  checks.push({ ok: compressLen(3800) === 1800 + 2000 * 0.18 && compressLen(50) === 120 && compressLen(900) === 900, text: 'lange Schenkel gestaucht, kurze verlängert' });
  const hk = compactSvg(toSchenkel(TEMPLATES.find((t) => t.id === 'haken1'), { A: 2000, H: 150, α: 135 }), 12, 'd3');
  checks.push({ ok: (hk.match(/>135°</g) || []).length === 1, text: 'Hakenwinkel nur einmal beschriftet' });
  checks.push({ ok: compactSvg([{ L: 600, A: 90 }, { L: 600, A: 0 }], 20, 'd1').includes('>d1<'), text: 'Rolle ≠ d3 steht an der Form' });
  const bg = compactSvg(toSchenkel(TEMPLATES.find((x) => x.id === 'buegel135'), { A: 400, B: 250, H: 80 }), 8, 'd3');
  checks.push({ ok: (bg.match(/>135°</g) || []).length === 1 && (bg.match(/>8</g) || []).length === 1 && (bg.match(/>40</g) || []).length === 2, text: 'Bügel: Haken an derselben Ecke nur einmal beschriftet, Breite oben und unten' });
  checks.push({ ok: !compactSvg([{ L: 600, A: 0 }], 10, 'd3', { labels: false }).includes('<text'), text: 'Kachel ohne Beschriftung' });
  {
    // Miniskizze der Positionsliste (LISTE_MINI): jede Beschriftung – Masse, Winkel, Rollen – mindestens 11 px, wenn die
    // Skizze so schmal wie möglich angezeigt wird (LISTE_MINI_PX); keine ragt aus der Skizze, keine liegt auf einer anderen.
    // Am Handy (zweizeilige Liste, um 145 px breit) bleibt sie kleiner: dafür bräuchte die Liste eine eigene Skizze.
    const tw = (t, s) => [...t].reduce((w, ch) => w + (ch === '.' || ch === ' ' || ch === '·' ? 0.3 : ch === '°' ? 0.42 : 0.6), 0) * s;
    const boxes = (svg) => [...svg.matchAll(/<text class="[^"]+" x="([-\d.]+)" y="([-\d.]+)"[^>]*font-size="([\d.]+)"[^>]*?(?:transform="rotate\(([-\d.]+)[^"]*")?>([^<]*)<\/text>/g)].map(([, x, y, s, a, t]) => {
      const S = Number(s), rad = (Number(a) || 0) * Math.PI / 180, w = tw(t, S), h = S * 0.8; // Ziffernhöhe mit etwas Luft
      const bw = (w * Math.abs(Math.cos(rad)) + h * Math.abs(Math.sin(rad))) / 2, bh = (w * Math.abs(Math.sin(rad)) + h * Math.abs(Math.cos(rad))) / 2;
      return { t, S, x0: Number(x) - bw, x1: Number(x) + bw, y0: Number(y) - bh, y1: Number(y) + bh };
    });
    const cases = [];
    for (const tpl of TEMPLATES) for (const ds of [8, 12, 20, 26]) for (const rolle of ['d3', 'd1']) cases.push([`${tpl.id} Ø ${ds} ${rolle}`, toSchenkel(tpl, defaultParams(tpl)), ds, rolle]);
    for (const [name, schenkel] of freeForms) cases.push([name, schenkel, 12, 'd3']);
    for (const a of [120, 150]) cases.push([`eigene Rolle ${a}°`, [{ L: 300, A: a }, { L: 150, A: a, R: 'd1' }, { L: 300, A: 90 }, { L: 200, A: 0 }], 12, 140]);
    const px = LISTE_MINI_PX / LISTE_MINI.width;
    let n = 0, minPx = Infinity;
    const bad = [];
    for (const [name, schenkel, ds, rolle] of cases) {
      const B = boxes(compactSvg(schenkel, ds, rolle, LISTE_MINI));
      B.forEach((a, i) => {
        n++;
        minPx = Math.min(minPx, a.S * px);
        if (a.x0 < -0.5 || a.y0 < -0.5 || a.x1 > LISTE_MINI.width + 0.5 || a.y1 > LISTE_MINI.height + 0.5) bad.push(`${name}: «${a.t}» ragt hinaus`);
        for (const c of B.slice(i + 1)) if (Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 0.5 && Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 0.5) bad.push(`${name}: «${a.t}» × «${c.t}»`);
      });
    }
    const alt = [...compactSvg([{ L: 600, A: 45 }, { L: 600, A: 0 }], 12, 'd1', { width: 280, height: 100, fontSize: 17, fixedSize: false }).matchAll(/font-size="([\d.]+)"/g)].map((x) => Math.round(x[1] * 100) / 100).join();
    checks.push({ ok: !bad.length && minPx >= 11 && n > 2 * cases.length && alt === '17,17,14.45,13.6', text: `Liste: Miniskizze mit Schrift mindestens 11 px bei ${LISTE_MINI_PX} px Breite (kleinste ${minPx.toFixed(2)} px, ${n} Beschriftungen in ${cases.length} Formen), nichts ragt hinaus oder liegt übereinander; ohne minFont (Druck, Excel) wie bisher${bad.length ? ` – ${bad.slice(0, 4).join('; ')}` : ''}` });
  }
  for (const tpl of TEMPLATES) {
    const s = compactSvg(toSchenkel(tpl, defaultParams(tpl)), 10, 'd3');
    checks.push({ ok: /^<svg[^>]*>.*<\/svg>$/.test(s) && !s.includes('NaN'), text: `${tpl.id}: kompakte Skizze ohne NaN` });
  }
  checks.push({ ok: cmText(4250) === '425' && cmText(125) === '12.5' && cmText(0) === '0', text: 'Masszahlen in cm' });
  checks.push({ ok: readableAngle(170) === -10 && readableAngle(-100) === 80 && readableAngle(90) === 90, text: 'Text nie auf dem Kopf' });
  checks.push({ ok: formText([{ L: 450, A: 90 }, { L: 150, A: 45 }, { L: 540, A: -90 }, { L: 500, A: 0 }]) === '45-15-54-50', text: 'Form als Text: 45-15-54-50' });
  const fv = fitView({ minX: 0, maxX: 100, minY: 0, maxY: 50 }, 200, 100, 0);
  checks.push({ ok: fv.k === 2, text: 'Einpassen: Massstab aus der knapperen Richtung' });
  {
    // eigene Biegerollen: Radius je Biegung, Schilder an abweichenden Biegungen
    const u = [{ L: 500, A: 90 }, { L: 300, A: 90, R: 'd1' }, { L: 500, A: 0 }];
    const gu = geometry(u, 12, 'd3', { rotate: 0 });
    checks.push({ ok: gu.bends[0].rAx === 30 && gu.bends[1].rAx === 96 && gu.bends[1].roll === 'd1', text: 'Geometrie: Achsradius je Biegung (d3 30 mm, d1 96 mm bei Ø 12)' });
    const plain = editorSvg({ ds: 12, rolle: 'd3', form: { schenkel: u } }, { width: 760, height: 420 }).svg;
    checks.push({ ok: (plain.match(/class="roll-label own"/g) || []).length === 1 && plain.includes('d1 · Ø 180 mm') && !plain.includes('class="roll"'), text: 'Editor ohne «Biegerolle zeigen»: nur die abweichende Biegung mit Schild «d1 · Ø 180 mm», keine Scheibe' });
    const shown = editorSvg({ ds: 12, rolle: 'd3', form: { schenkel: u } }, { width: 760, height: 420, showRoll: true }).svg;
    checks.push({ ok: (shown.match(/class="roll"/g) || []).length === 2 && shown.includes('d3 · Ø 48 mm') && shown.includes('d1 · Ø 180 mm'), text: 'mit «Biegerolle zeigen»: zwei Scheiben, ein Schild je Rolle' });
    const live = editorSvg({ ds: 12, rolle: 'd3', form: { schenkel: u } }, { width: 760, height: 420, showRoll: true, interactive: true }).svg;
    checks.push({ ok: live.includes('data-roll-bend="0"') && live.includes('data-roll-bend="1"') && !shown.includes('data-roll-bend'), text: 'Editor: Rollenscheiben anklickbar (data-roll-bend), ohne Bedienung nicht' });
    const custom = editorSvg({ ds: 12, rolle: 140, form: { schenkel: [{ L: 500, A: 90 }, { L: 500, A: 0 }] } }, { width: 760, height: 420, showRoll: true }).svg;
    checks.push({ ok: custom.includes('>Ø 140 mm<') && !custom.includes('140 · '), text: 'eigener Ø im Editor: Schild «Ø 140 mm» (mit Einheit, ohne doppelte Angabe)' });
    const mini = compactSvg(u, 12, 'd3', { width: 280, height: 100, fontSize: 14 });
    checks.push({ ok: /class="lbl roll"[^>]*>d1</.test(mini) && !/class="lbl roll"[^>]*>d3</.test(mini), text: 'Miniskizze: «d1» an der abweichenden Biegung, d3 bleibt ohne Angabe' });
    // TA-18: in der Biegeform steht bei speziellen Abbiegeradien der Biegerollenradius in cm (RL 4.3.3, Anhang A «r = 30»)
    const own140 = compactSvg([{ L: 500, A: 90 }, { L: 500, A: 0 }], 12, 140, { width: 280, height: 100 });
    checks.push({ ok: /class="lbl roll"[^>]*>r = 7</.test(own140) && !own140.includes('⌀') && !/>[^<]*140</.test(own140), text: 'Miniskizze (Biegeform): eigene Rolle Ø 140 mm der Position als Radius in cm «r = 7» in der Ecke, nicht «⌀140»' });
    const ownBend = compactSvg([{ L: 500, A: 90 }, { L: 300, A: 90, R: 125 }, { L: 500, A: 0 }], 12, 'd3', { width: 380, height: 110, fontSize: 15, fixedSize: false, rollLabel: false });
    checks.push({ ok: /class="lbl roll"[^>]*>r = 6\.25</.test(ownBend) && !ownBend.includes('⌀'), text: 'Druck (Biegeform): eigene Rolle Ø 125 mm an einer Biegung als «r = 6.25» (cm), nicht «⌀125»' });
  }
  {
    // Haken gegen den Uhrzeigersinn (negativ) auf 180° ziehen: bleibt auf seiner Seite, über 180° hinaus stehen
    const o = { x: 0, y: 0 };
    const d = { x: 1, y: 0 };
    const ray = (deg) => ({ x: Math.cos(-deg * Math.PI / 180), y: Math.sin(-deg * Math.PI / 180) });
    const at = (deg, from) => angleFromDrag(o, d, ray(deg), { from });
    checks.push({ ok: at(-178, -165) === -180 && at(178, 165) === 180, text: 'Ziehen auf 180°: −165° wird −180° (nicht +180°), +165° wird +180°' });
    checks.push({ ok: at(170, -165) === -180 && at(150, -165) === -180 && at(-150, 165) === 180, text: 'über 180° hinaus gezogen: bleibt bei 180° auf derselben Seite (kein Sprung auf +165°)' });
    checks.push({ ok: at(-30, 30) === -30 && at(-15, 0) === -15 && at(-165, 90) === 180, text: 'durch 0° darf die Biegung die Seite wechseln; von 90° über 180° hinaus bleibt sie bei 180°' });
    // Ziehen wie im Editor: jeder Schritt geht vom zuletzt gezeigten Winkel aus (editor.js drag.lastA)
    const sweep = (start, end) => {
      let last = start;
      const dir = Math.sign(end - start);
      for (let deg = start + dir * 5; dir > 0 ? deg <= end : deg >= end; deg += dir * 5) last = at(deg, last) || last;
      return last;
    };
    checks.push({ ok: sweep(90, -120) === -120 && sweep(135, -60) === -60 && sweep(-90, 120) === 120 && sweep(150, 200) === 180, text: 'Ziehen 90° stetig durch 0° bis −120° bleibt −120° (früher Sprung auf 180°); 135° → −60°; über 180° hinaus bleibt 180°' });
    checks.push({ ok: angleFromDrag(o, d, ray(-180)) === 180, text: 'ohne Anfangswinkel weiterhin 180° statt −180°' });
  }
  {
    // Zahlen antippen und eintippen: Klickfelder über Massen, «= …» und Winkeln, nur im Editor
    const pos = { ds: 12, rolle: 'd3', form: { schenkel: [{ L: 500, A: 90 }, { L: 300, A: 45 }, { L: 500, A: 0 }] } };
    const live = editorSvg(pos, { width: 760, height: 420, interactive: true }).svg;
    const still = editorSvg(pos, { width: 760, height: 420 }).svg;
    checks.push({ ok: live.includes('data-edit="len" data-leg="0"') && live.includes('data-edit="len" data-leg="2"') && live.includes('data-edit="ang" data-bend="1"') && !still.includes('data-edit'), text: 'Editor: jede Masszahl und Winkelzahl ist anklickbar (data-edit), ohne Bedienung nicht' });
    checks.push({ ok: live.lastIndexOf('edit-hit') < live.indexOf('data-drag'), text: 'Klickfelder liegen unter den Griffen (Ziehen hat Vorrang)' });
    const twin = editorSvg({ ds: 12, rolle: 'd3', form: { schenkel: [{ L: 500, A: 90 }, { L: 300, A: 90 }, { L: 500, A: 0 }] } }, { width: 760, height: 420, interactive: true }).svg;
    checks.push({ ok: (twin.match(/data-edit="len"/g) || []).length === 3, text: 'U-Bügel: auch «= 50» am zweiten Schenkel ist anklickbar' });
  }
  {
    // Miniskizzen: Überdeckungen (Bügelhaken auf der Seite) versetzt wie im Editor, ohne Überdeckung unverändert
    const b90 = toSchenkel(TEMPLATES.find((x) => x.id === 'buegel90'), null);
    const on = compactSvg(b90, 12, 'd3', { width: 380, height: 110, fontSize: 15, fixedSize: false });
    const off = compactSvg(b90, 12, 'd3', { width: 380, height: 110, fontSize: 15, fixedSize: false, overlap: false });
    const u = toSchenkel(TEMPLATES.find((x) => x.id === 'u'), null);
    const pathOf = (svg) => /<path d="([^"]+)"/.exec(svg)[1];
    checks.push({ ok: pathOf(on) !== pathOf(off) && compactSvg(u, 12, 'd3', { width: 280, height: 100 }) === compactSvg(u, 12, 'd3', { width: 280, height: 100, overlap: false }), text: 'kompakt: Bügelhaken versetzt gezeichnet (wie im Editor), Formen ohne Überdeckung unverändert' });
  }
  {
    // Ummass: Aussenmasse der gezeichneten Form (Schenkel sind Aussenmasse) – L 60/40 = 60 × 40 cm, U 50/30/50 = 50 × 30
    const L = envelopeSvg({ ds: 12, rolle: 'd3', form: { schenkel: [{ L: 600, A: 90 }, { L: 400, A: 0 }] } });
    const U = envelopeSvg({ ds: 10, rolle: 'd3', form: { schenkel: [{ L: 500, A: 90 }, { L: 300, A: 90 }, { L: 500, A: 0 }] } });
    const dimsL = [L.wMm, L.hMm].map(Math.round).sort((a, b) => a - b).join('×');
    const dimsU = [U.wMm, U.hMm].map(Math.round).sort((a, b) => a - b).join('×');
    checks.push({ ok: dimsL === '400×600' && dimsU === '300×500' && L.svg.includes('Ummass (Aussenkanten)') && !L.svg.includes('data-drag') && !L.svg.includes('data-edit'), text: `Ummass: Winkel 60/40 = ${dimsL.replace('×', ' × ')} mm, U-Bügel 50/30/50 = ${dimsU.replace('×', ' × ')} mm; ohne Griffe und Klickfelder` });
  }
  return [{ title: 'Skizzen', checks }];
}
