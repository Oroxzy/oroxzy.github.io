// Tests Zusammenzug: je Ø getrennt nach Fix-/Lagerlängen und bearbeitet, Zubehör (RL 2025 Anhang A)
import { summarize, accessoryFigures } from './rebar-core.js';

const straight = (stk, ds, mm) => ({ stk, ds, rolle: 'd3', form: { schenkel: [{ L: mm, A: 0 }] } });
const bent = (stk, ds, a, b) => ({ stk, ds, rolle: 'd3', form: { schenkel: [{ L: a, A: 90 }, { L: b, A: 0 }] } });

export function testGroups() {
  const checks = [];
  // Fix-Teil des Musters in RL 2025 Anhang A: Ø 10 120.00 m = 74.04 kg, Ø 14 85.00 m = 102.85 kg, Total 176.89 kg
  const rl = summarize({ positionen: [straight(20, 14, 4250), straight(40, 10, 3000)], zubehoer: [] });
  const fix10 = rl.fix.find((r) => r.ds === 10);
  const fix14 = rl.fix.find((r) => r.ds === 14);
  checks.push({ ok: fix10 && fix10.m === 120 && fix10.kg === 74.04, text: `RL Anhang A: Ø 10 120.00 m = 74.04 kg (${fix10 && fix10.kg})` });
  checks.push({ ok: fix14 && fix14.m === 85 && fix14.kg === 102.85, text: `RL Anhang A: Ø 14 85.00 m = 102.85 kg (${fix14 && fix14.kg})` });
  checks.push({ ok: rl.totalFixKg === 176.89, text: `RL Anhang A: Total Fix- und Lagerlängen 176.89 kg (${rl.totalFixKg})` });
  checks.push({ ok: rl.bearb.length === 0 && rl.anzahl === 2, text: 'keine bearbeiteten Stäbe, 2 Positionen' });

  // Bearbeitet-Teil (Werte aus dem Muster, die sich eindeutig zuordnen lassen)
  const b = summarize({ positionen: [bent(10, 8, 1700, 1700), bent(20, 26, 3800, 3800)] });
  const b8 = b.bearb.find((r) => r.ds === 8);
  const b26 = b.bearb.find((r) => r.ds === 26);
  checks.push({ ok: b8 && b8.m === 34 && b8.kg === 13.43, text: `RL Anhang A: Ø 8 34.00 m = 13.43 kg (${b8 && b8.kg})` });
  checks.push({ ok: b26 && b26.m === 152 && b26.kg === 633.84, text: `RL Anhang A: Ø 26 152.00 m = 633.84 kg (${b26 && b26.kg})` });
  checks.push({ ok: b.totalKg === 647.27 && b.totalBearbKg === 647.27 && b.totalFixKg === 0, text: `Totale bearbeitet und gesamt (${b.totalKg})` });

  const mixed = summarize({ positionen: [straight(2, 12, 6000), bent(2, 12, 1000, 1000), straight(2, 12, 6000)] });
  checks.push({ ok: mixed.fix.length === 1 && mixed.fix[0].m === 24 && mixed.bearb[0].m === 4, text: 'gleicher Ø: Fix und bearbeitet getrennt, gleiche Positionen addiert' });
  checks.push({ ok: mixed.fix[0].kgm === 0.888, text: 'Zeile trägt das Metergewicht' });
  const order = summarize({ positionen: [straight(2, 20, 1000), straight(2, 8, 1000), straight(2, 12, 1000)] });
  checks.push({ ok: order.fix.map((r) => r.ds).join(',') === '8,12,20', text: 'Zeilen nach Ø aufsteigend' });
  checks.push({ ok: summarize({ positionen: [straight(0, 12, 1000)] }).fix.length === 0, text: 'Position mit 0 Stück zählt nicht' });
  checks.push({ ok: summarize(null).anzahl === 0 && summarize({}).totalKg === 0, text: 'leere Liste' });

  const dk = accessoryFigures({ art: 'DK mit Fuss', hoehe: 180, stk: 60 });
  checks.push({ ok: dk.isDk && dk.laengeM === 150 && dk.bunde === 6, text: 'RL Anhang A: 60 DK à 2.50 m = 150 m, 6 Bunde' });
  const stb = accessoryFigures({ art: 'Stützbügel', hoehe: 420, stk: 10 });
  checks.push({ ok: !stb.isDk && stb.laengeM === null && stb.stk === 10, text: 'Stützbügel: nur Stückzahl' });
  const withAcc = summarize({ positionen: [straight(2, 12, 1000)], zubehoer: [{ art: 'DK ohne Fuss', hoehe: 200, stk: 70 }] });
  checks.push({ ok: withAcc.zubehoer.length === 1 && withAcc.zubehoer[0].laengeM === 175 && withAcc.totalKg === 1.78, text: 'Zubehör separat, zählt nicht zum Stahlgewicht (70 DK = 175 m wie in der Praxisliste)' });
  const odd = summarize({ positionen: [straight(2, 12, 1000), straight(2, 11, 1000), straight(2, 8, 1000)], zubehoer: [] });
  checks.push({ ok: odd.fix.map((r) => r.ds).join(',') === '8,11,12', text: 'Ø ausserhalb der Normreihe (11) steht an seinem Platz zwischen 8 und 12' });
  return [{ title: 'Zusammenzug', checks }];
}
