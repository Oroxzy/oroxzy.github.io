// Tests Rechenkern: Metergewicht, Biegerollen, Längen, Prüfungen nach RL 2025
import {
  kgPerM, kgPerMExact, rollDiameter, sumLegsMm, axisLengthMm, isFix, bends, envelopeMm, positionFigures,
  checkPosition, minLegs, minLegFor, DIAMETERS, sanitizeRoll, rollLabel, legMinDetail, minLegSource, rollText, cleanLegs,
} from './rebar-core.js';

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const pos = (schenkel, over = {}) => ({ stk: 2, ds: 12, rolle: 'd3', form: { schenkel }, ...over });
const levels = (list, level) => list.filter((m) => m.level === level);
const has = (list, part) => list.some((m) => m.text.includes(part));

export function testGroups() {
  const groups = [];

  {
    const checks = [];
    const rl = { 6: 0.222, 8: 0.395, 10: 0.617, 12: 0.888, 14: 1.21, 16: 1.58, 18: 2.0, 20: 2.47, 22: 2.98, 26: 4.17, 30: 5.55, 34: 7.13, 40: 9.87 };
    for (const ds of DIAMETERS) checks.push({ ok: kgPerM(ds) === rl[ds], text: `Metergewicht Ø ${ds} = ${rl[ds]} kg/m wie RL 2025 Anhang A (${kgPerM(ds)})` });
    for (const ds of DIAMETERS) {
      const diff = Math.abs(kgPerM(ds) - kgPerMExact(ds)) / kgPerMExact(ds);
      checks.push({ ok: diff < 0.006, text: `Ø ${ds}: Nennwert weicht weniger als 0.6 % von ρ·A ab (${(diff * 100).toFixed(2)} %)` });
    }
    checks.push({ ok: kgPerM(25) === 3.85, text: `Ø 25 (nicht in der Liste) aus ρ·A mit 3 Ziffern: 3.85 (${kgPerM(25)})` });
    checks.push({ ok: kgPerM(0) === 0 && kgPerM(-3) === 0, text: 'Ø 0 oder negativ: 0 kg/m' });
    groups.push({ title: 'Metergewicht', checks });
  }

  {
    const checks = [];
    checks.push({ ok: rollDiameter(12, 'd3') === 48, text: 'd3 Ø 12 = 4Ø = 48 mm' });
    checks.push({ ok: rollDiameter(16, 'd3') === 64, text: 'd3 Ø 16 = 4Ø = 64 mm' });
    checks.push({ ok: rollDiameter(18, 'd3') === 126, text: 'd3 Ø 18 = 7Ø = 126 mm' });
    checks.push({ ok: rollDiameter(20, 'd1') === 300, text: 'd1 Ø 20 = 15Ø = 300 mm' });
    checks.push({ ok: rollDiameter(20, 'd2') === 120 && rollDiameter(26, 'd2') === 208 && rollDiameter(34, 'd2') === 340, text: 'd2 (Sonderwahl) 6/8/10Ø' });
    checks.push({ ok: rollDiameter(12, 'xyz') === 48, text: 'unbekannte Rolle = d3' });
    groups.push({ title: 'Biegerollen', checks });
  }

  {
    const checks = [];
    const L = [{ L: 400, A: 90 }, { L: 600, A: 0 }];
    checks.push({ ok: sumLegsMm(L) === 1000, text: 'L-Form 400/600: abgewickelte Länge = Summe der Schenkel 1000 mm (wie BVBS-Beispiel l1000)' });
    const ax = axisLengthMm(L, 12, 'd3');
    checks.push({ ok: near(ax, 364 + 564 + Math.PI / 2 * 30, 1e-9), text: `L-Form Ø 12 d3: Achslänge 928 + π/2·30 = ${ax.toFixed(2)} mm (≈ 975)` });
    checks.push({ ok: near(axisLengthMm([{ L: 3000, A: 0 }], 10), 3000), text: 'gerader Stab: Achslänge = Länge' });
    const u = [{ L: 300, A: 180 }, { L: 300, A: 0 }];
    const rOut = 24 + 12;
    checks.push({ ok: near(axisLengthMm(u, 12), (300 - rOut) * 2 + Math.PI * 30), text: 'Schlaufe 180°: Anschnitt = Aussenradius, Bogen π·r_Achse' });
    checks.push({ ok: sumLegsMm([{ L: 1234, A: 0 }]) === 1230 && sumLegsMm([{ L: 1235, A: 0 }]) === 1240, text: 'Summe auf ganze cm gerundet' });
    checks.push({ ok: sumLegsMm([{ L: 0, A: 90 }, { L: 500, A: 0 }]) === 500, text: 'Schenkel ohne Länge zählen nicht' });
    checks.push({ ok: isFix([{ L: 5000, A: 0 }]) && !isFix(L), text: 'gerader Stab ist Fix-/Lagerlänge, L-Form bearbeitet' });
    checks.push({ ok: isFix([{ L: 5000, A: 90 }]), text: 'Winkel am letzten Schenkel zählt nicht' });
    checks.push({ ok: bends([{ L: 100, A: 135 }, { L: 300, A: 90 }, { L: 300, A: 90 }, { L: 300, A: 90 }, { L: 300, A: 135 }, { L: 100, A: 0 }]).length === 5, text: 'Bügel mit zwei 135°-Haken: 5 Biegungen' });
    const env = envelopeMm(L);
    checks.push({ ok: Math.abs(env.short - 400 * 600 / Math.hypot(400, 600)) < 5 && Math.abs(env.long - Math.hypot(400, 600)) < 5, text: `Hüllrechteck L-Form 400/600 schräg gelegt: ${env.long.toFixed(0)} × ${env.short.toFixed(0)} mm (≈ 721 × 333)` });
    const bar = envelopeMm([{ L: 5000, A: 0 }]);
    checks.push({ ok: near(bar.long, 5000, 1e-6) && near(bar.short, 0, 1e-6), text: 'Hüllrechteck gerader Stab 5000 × 0' });
    const f = positionFigures(pos(L, { stk: 10 }));
    checks.push({ ok: f.lengthM === 1 && f.totalM === 10 && f.kgTotal === 8.88 && near(f.kgPiece, 0.888), text: 'L-Form 10 Stk Ø 12: 1.00 m, 10.00 m, 8.88 kg (BVBS-Beispiel e0.888 je Stab)' });
    const rl = positionFigures({ stk: 20, ds: 14, form: { schenkel: [{ L: 4250, A: 0 }] } });
    checks.push({ ok: rl.lengthM === 4.25 && rl.totalM === 85 && rl.fix, text: 'RL Anhang A Pos. 1: 20 Stk Ø 14 à 4.25 m = 85.00 m, Fix' });
    const r35 = positionFigures({ stk: 1, ds: 14, form: { schenkel: [{ L: 3500, A: 0 }] } });
    checks.push({ ok: r35.kgTotal === 4.24, text: `kaufmännisch gerundet: 3.50 m × 1.21 kg/m = 4.235 → 4.24 kg (${r35.kgTotal})` });
    const stuetz = positionFigures(pos([{ L: 150, A: -90 }, { L: 200, A: 90 }, { L: 200, A: 90 }, { L: 200, A: -90 }, { L: 150, A: 0 }]));
    checks.push({ ok: !stuetz.closed, text: 'Stützbügel (−90/+90/+90/−90) ist kein geschlossener Bügel' });
    const bueg = positionFigures(pos([{ L: 100, A: 135 }, { L: 150, A: 90 }, { L: 150, A: 90 }, { L: 150, A: 90 }, { L: 150, A: 135 }, { L: 100, A: 0 }]));
    checks.push({ ok: bueg.closed, text: 'Bügel mit zwei 135°-Haken ist geschlossen' });
    groups.push({ title: 'Längen und Kennzahlen', checks });
  }

  {
    const checks = [];
    const m12 = minLegs(12, 'd3');
    const m20 = minLegs(20, 'd3');
    checks.push({ ok: m12.end === 96 && m12.middle === 120, text: 'Mindestschenkel d3 Ø 12: 8Ø = 96, 10Ø = 120 mm (RL Tabelle 1)' });
    checks.push({ ok: m20.end === 240 && m20.middle === 280, text: 'Mindestschenkel d3 Ø 20: 12Ø = 240, 14Ø = 280 mm' });
    checks.push({ ok: minLegs(20, 'd1').end === 360 && minLegs(20, 'd1').middle === 520, text: 'Mindestschenkel d1 Ø 20: 18Ø / 26Ø (RL Tabelle 2)' });
    checks.push({ ok: minLegs(20, 'd2') === null, text: 'd2: keine Mindestschenkel (nicht in der Richtlinie)' });
    const ok = checkPosition(pos([{ L: 100, A: 90 }, { L: 120, A: 90 }, { L: 100, A: 0 }]), { fromPalette: true });
    checks.push({ ok: levels(ok, 'warn').length === 0, text: `U Ø 12 mit 10/12/10 cm: genau an der Grenze, keine Warnung (${ok.map((m) => m.text).join(' | ')})` });
    const short = checkPosition(pos([{ L: 90, A: 90 }, { L: 110, A: 90 }, { L: 100, A: 0 }]), { fromPalette: true });
    checks.push({ ok: short.filter((m) => m.level === 'warn' && m.text.includes('Mindestschenkel')).length === 2, text: 'U Ø 12 mit 9/11/10 cm: zwei Schenkel zu kurz' });
    checks.push({ ok: short.find((m) => m.text.includes('Schenkel 1'))?.leg === 0, text: 'Warnung nennt den Schenkel (für die Markierung in der Skizze)' });
    const gerade = checkPosition(pos([{ L: 50, A: 0 }]));
    checks.push({ ok: !has(gerade, 'Mindestschenkel'), text: 'gerader Stab: keine Mindestschenkel' });
    checks.push({ ok: has(checkPosition(pos([{ L: 13000, A: 0 }])), 'über 12 m'), text: '13 m: Hinweis «nur ausnahmsweise»' });
    checks.push({ ok: levels(checkPosition(pos([{ L: 14500, A: 0 }])), 'warn').some((m) => m.text.includes('14 m')), text: '14.5 m: Warnung' });
    checks.push({ ok: has(checkPosition(pos([{ L: 3000, A: 90 }, { L: 3000, A: 90 }, { L: 3000, A: 0 }])), '2.4 × 12 m'), text: 'U 3 × 3 × 3 m passt nicht in 2.4 × 12 m' });
    checks.push({ ok: !has(checkPosition(pos([{ L: 3000, A: 90 }, { L: 3000, A: 0 }])), '2.4 × 12 m'), text: 'L 3 × 3 m passt schräg gelegt (2.12 m breit)' });
    checks.push({ ok: !has(checkPosition(pos([{ L: 2000, A: 90 }, { L: 9000, A: 0 }], { ds: 12 })), '2.4 × 12 m'), text: 'L 2 × 9 m passt' });
    checks.push({ ok: has(checkPosition(pos([{ L: 7000, A: 0 }], { ds: 40 })), '60 kg'), text: 'Ø 40 × 7 m = 69 kg: über 60 kg' });
    checks.push({ ok: has(checkPosition(pos([{ L: 3000, A: 0 }], { stk: 3, ds: 12 })), 'geraden Stückzahlen'), text: 'Ø 12, 3 Stk: Hinweis gerade Stückzahl' });
    checks.push({ ok: !has(checkPosition(pos([{ L: 3000, A: 0 }], { stk: 3, ds: 18 })), 'geraden Stückzahlen'), text: 'Ø 18, 3 Stk: kein Hinweis' });
    const hook = checkPosition(pos([{ L: 600, A: 180 }, { L: 2000, A: 0 }], { ds: 20, rolle: 'd1' }));
    checks.push({ ok: has(hook, 'nicht herstellen'), text: 'Endhaken mit d1: nicht herstellbar' });
    checks.push({ ok: has(checkPosition(pos([{ L: 600, A: 90 }, { L: 600, A: 0 }], { rolle: 'd2' })), 'd2'), text: 'd2: Hinweis BG S' });
    const buegel = [{ L: 30, A: 135 }, { L: 35, A: 90 }, { L: 35, A: 90 }, { L: 35, A: 90 }, { L: 35, A: 135 }, { L: 30, A: 0 }];
    checks.push({ ok: positionFigures(pos(buegel, { ds: 6 })).closed && has(checkPosition(pos(buegel, { ds: 6 })), '21 cm'), text: 'geschlossener Bügel unter 21 cm: BG S' });
    checks.push({ ok: has(checkPosition(pos([{ L: 600, A: 2 }, { L: 600, A: 0 }])), '4°'), text: 'Abbiegung 2°: nicht biegbar' });
    checks.push({ ok: has(checkPosition(pos([{ L: 600, A: 0 }, { L: 600, A: 0 }])), 'zusammenfassen'), text: 'Winkel 0 zwischen zwei Schenkeln: zusammenfassen' });
    checks.push({ ok: levels(checkPosition(pos([{ L: 0, A: 0 }])), 'error').length >= 1, text: 'Schenkel ohne Länge: Fehler' });
    checks.push({ ok: has(checkPosition(pos([{ L: 600, A: 90 }, { L: 600, A: 0 }])), 'Freie Form') && !has(checkPosition(pos([{ L: 600, A: 90 }, { L: 600, A: 0 }]), { fromPalette: true }), 'Freie Form'), text: 'Hinweis «Freie Form» nur ausserhalb der Palette' });
    const U = pos([{ L: 90, A: 90 }, { L: 110, A: 90 }, { L: 100, A: 0 }]);
    checks.push({ ok: minLegFor(U, 0) === 100 && minLegFor(U, 1) === 120 && minLegFor(U, 2) === 100, text: 'Mindestschenkel je Schenkel: Ø 12 Ende 9.6 → 10 cm, Mitte 12 cm (auf ganze cm aufgerundet)' });
    checks.push({ ok: minLegFor(pos([{ L: 3000, A: 0 }]), 0) === null && minLegFor(U, 5) === null, text: 'kein Mindestschenkel: gerader Stab, ungültiger Schenkel' });
    checks.push({ ok: minLegFor(pos([{ L: 600, A: 90 }, { L: 600, A: 0 }], { rolle: 'd2' }), 0) === 110 && minLegFor(pos([{ L: 1000, A: 90 }, { L: 50, A: 0 }, { L: 1000, A: 0 }]), 1) === null, text: 'd2 wie d3 plus grössere Rolle (Ø 12: 9.6 + 1.2 → 11 cm); Schenkel in einer Flucht: kein Mindestschenkel' });
    groups.push({ title: 'Prüfungen nach RL 2025', checks });
  }
  {
    const checks = [];
    checks.push({ ok: sanitizeRoll('120') === 120 && sanitizeRoll(95.6) === 96 && sanitizeRoll('d1') === 'd1' && sanitizeRoll('abc') === 'd3' && sanitizeRoll(5) === 'd3' && sanitizeRoll(null, null) === null, text: 'Rolle: d1/d2/d3 oder eigener Ø in mm (10–4000), sonst Standard' });
    checks.push({ ok: rollDiameter(12, 120) === 120 && rollLabel(120) === 'Ø 120 mm' && rollLabel('d1') === 'd1', text: 'eigener Ø: Durchmesser wie eingegeben, Bezeichnung «Ø 120 mm» (mit Einheit, TA-17/TA-18)' });
    const L = [{ L: 400, A: 90 }, { L: 600, A: 0 }];
    checks.push({ ok: near(axisLengthMm([{ L: 400, A: 90, R: 'd1' }, { L: 600, A: 0 }], 12, 'd3'), axisLengthMm(L, 12, 'd1')), text: 'Achslänge mit Rolle an der Biegung (R = d1) wie mit d1 für die ganze Position' });
    checks.push({ ok: minLegs(12, 150).end === 216 && minLegs(12, 60).end === 96, text: 'eigener Ø 150 (Ø 12) → Tabelle d1, Ø 60 → Tabelle d3 (Mitte zwischen d3 = 48 und d1 = 180)' });
    const u = [{ L: 300, A: 90, R: 'd1' }, { L: 400, A: 90 }, { L: 300, A: 0 }];
    const mid = legMinDetail(cleanLegs(u), 1, 12, 'd3');
    // AR-1: C_min 18Ø und D_min 8Ø gelten für das gerade Stück zwischen den Bögen (Figur 2), wie bei der Kröpfung
    checks.push({ ok: mid.mixed && near(mid.space, 138, 1e-6) && near(mid.need, 354, 1e-6) && near(mid.low, 234, 1e-6) && minLegFor(pos(u), 1) === 360 && minLegFor(pos(u), 2) === 100, text: `Mittelschenkel zwischen d1- und d3-Biegung, Ø 12: Bögen 10.2 + 3.6 cm, dazu C_min 18Ø = 35.4 cm (Doppelklick 36 cm) bzw. D_min 8Ø = 23.4 cm; Endschenkel an d3: 10 cm (need ${Math.round(mid.need)}, low ${Math.round(mid.low)})` });
    const between = checkPosition(pos([{ L: 300, A: 90, R: 'd1' }, { L: 250, A: 90 }, { L: 300, A: 0 }]));
    checks.push({ ok: between.some((m) => m.level === 'hint' && m.leg === 1 && m.text.includes('Figur 2')) && !between.some((m) => m.level === 'warn' && m.leg === 1), text: 'Schenkel 25 cm zwischen d1- und d3-Biegung (über 23.4 cm): Hinweis «mit der Biegerei klären», keine Warnung' });
    const big = minLegFor(pos([{ L: 300, A: 90 }, { L: 300, A: 0 }], { ds: 10, rolle: 1000 }), 0);
    checks.push({ ok: big === 610, text: 'eigene Rolle ⌀1000 bei Ø 10: Mindestschenkel 18Ø + (1000 − 150) / 2 = 60.5 → 61 cm' });
    const small = checkPosition(pos([{ L: 300, A: 90 }, { L: 300, A: 0 }], { rolle: 40 }));
    checks.push({ ok: has(small, 'kleiner als d3') && has(small, 'Eigene Biegerolle'), text: 'eigener Ø 40 bei Ø 12 (d3 = 48): Warnung kleiner als d3, Hinweis Bearbeitungsgrad S' });
    const mixed = checkPosition(pos(u));
    checks.push({ ok: has(mixed, 'Verschiedene Biegerollen') && has(mixed, 'Biegerolle ≠ d3') && positionFigures(pos(u)).mixedRolls, text: 'verschiedene Rollen in einer Position: Hinweis «in der Regel eine Biegerolle pro Position»' });
    const hook = checkPosition(pos([{ L: 150, A: 180, R: 'd1' }, { L: 900, A: 0 }]));
    checks.push({ ok: hook.some((m) => m.level === 'warn' && m.text.includes('Endhaken') && m.leg === 0), text: 'd1 nur am Haken: «Endhaken mit d1 nicht herstellbar» an dieser Biegung' });
    checks.push({ ok: rollText(pos(u)) === 'd3; Biegung 1 d1' && rollText(pos(L, { rolle: 'd1' })) === 'd1' && rollText(pos(L, { rolle: 120 })) === 'Ø 120 mm' && rollText(pos(L)) === '' && rollText(pos([{ L: 5000, A: 0 }], { rolle: 'd1' })) === '', text: 'Kurztext der Rollen: «d3; Biegung 1 d1», «d1», «Ø 120 mm», leer bei d3 oder geradem Stab' });
    groups.push({ title: 'Eigene Biegerollen', checks });
  }
  {
    // Rechnungsprüfung 23.12.2026, RA-1: überlappende Bögen sind ein Fehler (nicht herstellbar), bei jeder Rollenkombination
    const checks = [];
    const errAt = (list, leg) => list.some((m) => m.level === 'error' && m.leg === leg && m.text.includes('überlappen'));
    // Ø 12: d3-Bogen 24 + 12 = 36 mm, d1-Bogen 90 + 12 = 102 mm → zusammen 138 mm > 100 mm
    const mixed = checkPosition(pos([{ L: 300, A: 90 }, { L: 100, A: 90, R: 'd1' }, { L: 300, A: 0 }]));
    const mErr = mixed.find((m) => m.level === 'error' && m.leg === 1);
    checks.push({ ok: errAt(mixed, 1) && !mixed.some((m) => m.leg === 1 && m.level !== 'error') && mErr.text.includes('13.8 cm'), text: `d3/d1, Ø 12, Mittelschenkel 10 cm: Bögen 3.6 + 10.2 = 13.8 cm überlappen → Fehler statt Hinweis «mit der Biegerei klären» (${mixed.filter((m) => m.leg === 1).map((m) => m.text).join(' | ')})` });
    const mixedOk = checkPosition(pos([{ L: 300, A: 90, R: 'd1' }, { L: 150, A: 90 }, { L: 300, A: 0 }]));
    checks.push({ ok: !errAt(mixedOk, 1) && mixedOk.some((m) => m.level === 'warn' && m.leg === 1 && m.text.includes('Figur 2')), text: 'd1/d3, Ø 12, Mittelschenkel 15 cm (> 13.8 cm): kein Fehler; gerades Stück 1.2 cm unter D_min 8Ø: Warnung (AR-1)' });
    const d1d1 = checkPosition(pos([{ L: 600, A: 90 }, { L: 200, A: 90 }, { L: 600, A: 0 }], { rolle: 'd1' }));
    checks.push({ ok: errAt(d1d1, 1) && levels(d1d1, 'error').length === 1, text: 'd1/d1, Ø 12, Mittelschenkel 20 cm (Bögen 2 × 10.2 cm): Fehler' });
    const d3d3 = checkPosition(pos([{ L: 300, A: 90 }, { L: 70, A: 90 }, { L: 300, A: 0 }]));
    checks.push({ ok: errAt(d3d3, 1), text: 'd3/d3, Ø 12, Mittelschenkel 7 cm (Bögen 2 × 3.6 cm): Fehler' });
    const own = checkPosition(pos([{ L: 600, A: 90 }, { L: 300, A: 90 }, { L: 600, A: 0 }], { ds: 10, rolle: 400 }));
    checks.push({ ok: errAt(own, 1), text: 'eigene Rolle ⌀400, Ø 10, Mittelschenkel 30 cm (Bögen 2 × 21 cm): Fehler' });
    const hooks = checkPosition(pos([{ L: 100, A: 135 }, { L: 300, A: 90 }, { L: 300, A: 90 }, { L: 300, A: 90 }, { L: 300, A: 135 }, { L: 100, A: 0 }]));
    checks.push({ ok: levels(hooks, 'error').length === 0, text: 'Bügel 135° Ø 12 mit 30-cm-Seiten: kein Fehler' });
    groups.push({ title: 'Überlappende Bögen (RA-1)', checks });
  }
  {
    // RA-2: Kröpfung/Schräge mit zwei gegensinnigen d1-Biegungen: gerades Stück zwischen den Bögen ≥ C_min 18Ø (Tabelle 2, Figur 2)
    const checks = [];
    const kr = (L, a2 = -60, ds = 16) => pos([{ L: 1000, A: 60 }, { L, A: a2 }, { L: 1000, A: 0 }], { ds, rolle: 'd1' });
    const short = checkPosition(kr(420));
    const w = short.find((m) => m.leg === 1 && m.level === 'warn');
    checks.push({ ok: Boolean(w) && w.text.includes('28.8 cm') && w.text.includes('44.5 cm') && w.text.includes('Tabelle 2'), text: `Kröpfung Ø 16 d1, 60°, Schräge 42 cm: gerades Stück 26.3 < 28.8 cm (18Ø) → Warnung mit Mindestmass 44.5 cm und Quelle (${w ? w.text : 'keine Meldung'})` });
    checks.push({ ok: !checkPosition(kr(446)).some((m) => m.leg === 1 && m.level !== 'hint'), text: 'Kröpfung Ø 16 d1, 60°, Schräge 44.6 cm: keine Meldung' });
    checks.push({ ok: minLegFor(kr(420), 1) === 450, text: 'Mindestschenkel der Schräge (Doppelklick): 44.5 → 45 cm' });
    checks.push({ ok: !checkPosition(kr(420, 60)).some((m) => m.leg === 1 && m.level !== 'hint') && minLegFor(kr(420, 60), 1) === 420, text: 'gleichsinnige d1-Biegungen 60°: weiter A_min 26Ø = 41.6 cm, kein C_min' });
    const u = checkPosition(pos([{ L: 1000, A: 90 }, { L: 420, A: 90 }, { L: 1000, A: 0 }], { ds: 16, rolle: 'd1' }));
    checks.push({ ok: !u.some((m) => m.leg === 1 && m.level !== 'hint'), text: 'U mit zwei gleichsinnigen 90°-d1-Biegungen, 42 cm: A_min gilt, keine Meldung' });
    checks.push({ ok: !checkPosition(pos([{ L: 1000, A: 45 }, { L: 420, A: -45 }, { L: 1000, A: 0 }], { ds: 16, rolle: 'd1' })).some((m) => m.leg === 1 && m.level !== 'hint'), text: 'Kröpfung 45° (wie Figur 2): A_min 41.6 cm ist strenger als C_min (40.1 cm), keine Meldung' });
    groups.push({ title: 'Kröpfung mit d1: C_min (RA-2)', checks });
  }
  {
    // Abnahme AR-1: Mittelschenkel zwischen einer d1- und einer d3-Biegung – C_min 18Ø / D_min 8Ø für das gerade Stück
    // zwischen den Bögen (Tabelle 2, Figur 2); die RL regelt d1/d3 nicht ausdrücklich, darum Hinweis bzw. Warnung
    const checks = [];
    // Ø 16, Position d3, Biegung 1 mit d1: Bögen (120 + 16) + (32 + 16) = 184 mm
    const ex = (L, over = {}) => pos([{ L: 800, A: 90, R: 'd1' }, { L, A: 90 }, { L: 300, A: 0 }], { ds: 16, ...over });
    const m = legMinDetail(cleanLegs(ex(190).form.schenkel), 1, 16, 'd3');
    checks.push({ ok: m.mixed && near(m.space, 184, 1e-6) && near(m.need, 472, 1e-6) && near(m.low, 312, 1e-6), text: `Ø 16, 80/90° (d1) – 19/90° – 30 cm: Bögen 18.4 cm, C = 28.8 + 18.4 = 47.2 cm, D = 12.8 + 18.4 = 31.2 cm (${[m.space, m.need, m.low].map(Math.round).join(' / ')} mm)` });
    const rev = legMinDetail(cleanLegs([{ L: 800, A: 90 }, { L: 190, A: 90, R: 'd1' }, { L: 300, A: 0 }]), 1, 16, 'd3');
    checks.push({ ok: near(rev.need, 472, 1e-6) && near(rev.low, 312, 1e-6), text: 'd3 zuerst, dann d1: gleiche Werte' });
    const warn = checkPosition(ex(190)).filter((x) => x.leg === 1);
    const w = warn.find((x) => x.level === 'warn');
    checks.push({ ok: warn.length === 1 && Boolean(w) && w.text.includes('nur 0.6 cm') && w.text.includes('31.2 cm (D)') && w.text.includes('47.2 cm (C)') && w.text.includes('nicht ausdrücklich') && !w.text.includes('verlangt'), text: `19 cm (zwischen Bögen 18.4 cm und D 31.2 cm): Warnung mit geradem Stück und beiden Massen (${warn.map((x) => `${x.level}: ${x.text}`).join(' | ')})` });
    const hint = checkPosition(ex(350)).filter((x) => x.leg === 1);
    checks.push({ ok: hint.length === 1 && hint[0].level === 'hint' && hint[0].text.includes('gerade Stück zwischen den Bögen ist 16.6 cm') && hint[0].text.includes('47.2 cm (C) oder 31.2 cm (D)') && hint[0].text.includes('mit der Biegerei klären') && !hint[0].text.includes('verlangt'), text: `35 cm (über D 31.2 cm, unter C 47.2 cm): Hinweis «mit der Biegerei klären» (${hint.map((x) => `${x.level}: ${x.text}`).join(' | ')})` });
    checks.push({ ok: !checkPosition(ex(472)).some((x) => x.leg === 1), text: '47.2 cm: keine Meldung am Mittelschenkel' });
    const over = checkPosition(ex(180)).filter((x) => x.leg === 1);
    checks.push({ ok: over.length === 1 && over[0].level === 'error' && over[0].text.includes('überlappen') && over[0].text.includes('47.2 cm') && over[0].text.includes('nicht ausdrücklich') && !over[0].text.includes('je nach Lage'), text: `18 cm (kürzer als die Bögen 18.4 cm): Fehler, Zusatz nennt C 47.2 cm ohne «Tabelle 2 nennt» (${over.map((x) => x.text).join(' | ')})` });
    const src = minLegSource(m);
    checks.push({ ok: minLegFor(ex(190), 1) === 480 && src.includes('nicht ausdrücklich') && src.includes('28.8 cm') && src.includes('18.4 cm'), text: `Doppelklick «Mindestschenkel»: C (sichere Seite) 47.2 → 48 cm (${src})` });
    // eigene grössere Rolle: steckt schon im Platz der Bögen, extra nicht doppelt
    const own = pos([{ L: 3000, A: 90, R: 1000 }, { L: 800, A: 90 }, { L: 3000, A: 0 }], { ds: 10 });
    const mo = legMinDetail(cleanLegs(own.form.schenkel), 1, 10, 'd3');
    checks.push({ ok: mo.mixed && near(mo.space, 540, 1e-6) && near(mo.need, 720, 1e-6) && near(mo.low, 620, 1e-6) && minLegFor(own, 1) === 720, text: `eigene Rolle ⌀1000 (Tabelle d1) und d3, Ø 10: Bögen 51 + 3 cm, C = 18 + 54 = 72 cm – die grössere Rolle nicht doppelt (nicht 114.5 cm) (${Math.round(mo.need)} mm)` });
    groups.push({ title: 'Mittelschenkel zwischen d1 und d3 (AR-1)', checks });
  }
  return groups;
}
