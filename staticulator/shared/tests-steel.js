// Tests für shared/steel-sections.js und shared/steel-buckling.js (gleich in beiden Apps). Ohne Werte aus gekauften
// Tabellenwerken: geschlossene Formeln, Normformeln (EN 10219-2 Anhang B, EN 1993-1-1/-1-5), Handrechnungen,
// Plausibilität und die Profiltabelle der App (muss genau die eigene Rechnung enthalten).
// profiles: Profile der App in mm (A mm², I mm⁴, W mm³, i mm, g kg/m).
import {
  sectionValues, profileGeometry, sectionOutline, outlineIntegrals, plasticModulus, iSectionFormulas, roundedPolygon,
  crossSectionClass, rolledNames, hollowCornerRadii, profileRecord, familyOf, parseRoundName,
} from './steel-sections.js';
import { bucklingResistance, bucklingCurve, reductionFactor, effectiveArea, ALPHA, yieldStrength } from './steel-buckling.js';

const pct = (x) => `${(x * 100).toFixed(2)} %`;
const rel = (a, b) => Math.abs(a / b - 1);

export function steelSectionChecks(profiles = []) {
  const checks = [];
  const add = (ok, text) => checks.push({ ok, text });

  // 1 Doppel-T: geschlossene Formeln (Profiltabellen) = Integration über den Umriss
  let worst = { d: 0, n: '' };
  for (const name of rolledNames().filter((n) => /^(IPE|IPEA|HEA|HEB|HEM) /.test(n))) {
    const g = profileGeometry(name);
    const c = sectionOutline(g, 96);
    const s = outlineIntegrals(c);
    const f = iSectionFormulas(g);
    const pairs = [[s.A, f.A], [s.Iy, f.Iy], [s.Iz, f.Iz], [plasticModulus(c, 'y').W, f.Wply], [plasticModulus(c, 'z').W, f.Wplz]];
    for (const [a, b] of pairs) if (rel(a, b) > worst.d) worst = { d: rel(a, b), n: name };
  }
  add(worst.d < 1e-4, `Doppel-T: Formeln mit Ausrundung = Umriss-Integration (A, I_y, I_z, W_pl,y, W_pl,z), grösste Abweichung ${pct(worst.d)} (${worst.n})`);

  // 2 Rechteck und Rohr ohne Rundung: bekannte Formeln
  const box = { kind: 'RHS', family: 'RRW', name: 'Kasten 200×100×10', h: 200, b: 100, t: 10, ro: 0, ri: 0 };
  const vb = sectionValues(box);
  const IyBox = (100 * 200 ** 3 - 80 * 180 ** 3) / 12;
  const WplBox = (100 * 200 ** 2 - 80 * 180 ** 2) / 4;
  add(rel(vb.A, 5600) < 1e-9 && rel(vb.Iy, IyBox) < 1e-9 && rel(vb.Wply, WplBox) < 1e-6, `Kasten ohne Rundung: A = 5600 mm², I_y = b h³/12 − b_i h_i³/12, W_pl = b h²/4 − b_i h_i²/4 (${pct(rel(vb.Wply, WplBox))})`);
  const rect = [{ hole: false, points: roundedPolygon([{ y: 0, z: 0 }, { y: 60, z: 0 }, { y: 60, z: 200 }, { y: 0, z: 200 }]) }];
  add(rel(plasticModulus(rect, 'y').W, (60 * 200 ** 2) / 4) < 1e-6 && Math.abs(plasticModulus(rect, 'y').axis - 100) < 1e-6, 'Rechteck 60 × 200: W_pl = b h²/4, Nulllinie in der Mitte');

  // 3 U ohne Rundung und Neigung: Nulllinie für W_pl,z im Flansch (nicht konvexer Umriss)
  const chan = { kind: 'U', family: 'UPE', name: 'U 200×80×6×11 scharf', h: 200, b: 80, tw: 6, tf: 11, r: 0, r2: 0, slope: 0, tAt: 40 };
  const vc = sectionValues(chan);
  const Ac = 200 * 6 + 2 * 74 * 11;
  const c = 6 + (Ac / 2 - 200 * 6) / (2 * 11); // Nulllinie im Flansch
  const WplzExact = 200 * 6 * (c - 3) + 2 * 11 * ((c - 6) ** 2 / 2 + (80 - c) ** 2 / 2);
  const e = (200 * 6 * 3 + 2 * 74 * 11 * 43) / Ac;
  add(rel(vc.A, Ac) < 1e-9 && rel(vc.e, e) < 1e-9 && rel(vc.Wplz, WplzExact) < 1e-6, `U ohne Rundung: A, Schwerpunkt e = ${e.toFixed(2)} mm, W_pl,z mit Nulllinie im Flansch (${pct(rel(vc.Wplz, WplzExact))})`);

  // 4 Hohlprofile: Fläche nach EN 10219-2 Anhang B bzw. EN 10210-2, Eckradien nach Wanddicke
  worst = { d: 0, n: '' };
  for (const [family, h, b, t] of [['RRW', 100, 100, 10], ['RRW', 200, 100, 8], ['RRK', 100, 100, 3], ['RRK', 200, 100, 8], ['RRK', 300, 200, 12.5], ['RRW', 400, 200, 16]]) {
    const { ro, ri } = hollowCornerRadii(family, t);
    const A = 2 * t * (b + h - 2 * t) - (4 - Math.PI) * (ro * ro - ri * ri);
    const v = sectionValues(`${family} ${h}x${b}x${t}`);
    if (rel(v.A, A) > worst.d) worst = { d: rel(v.A, A), n: `${family} ${h}×${b}×${t}` };
  }
  add(worst.d < 2e-5, `Hohlprofile: A = 2t(b + h − 2t) − (4 − π)(r_o² − r_i²) nach EN 10219-2 Anhang B, grösste Abweichung ${pct(worst.d)} (${worst.n})`);
  const r6 = hollowCornerRadii('RRK', 6);
  const r8 = hollowCornerRadii('RRK', 8);
  const r12 = hollowCornerRadii('RRK', 12.5);
  const rw = hollowCornerRadii('RRW', 10);
  add(r6.ro === 12 && r8.ro === 20 && r12.ro === 37.5 && r12.ri === 25 && rw.ro === 15 && rw.ri === 10, 'Eckradien: RRK r_o = 2 t / 2.5 t / 3 t (t ≤ 6 / ≤ 10 / > 10 mm), r_i = r_o − t; RRW r_o = 1.5 t, r_i = t');

  // 5 Plausibilität aller Tabellenprofile
  let bad = [];
  for (const name of rolledNames()) {
    const v = sectionValues(name);
    const ok = v.A > 0 && v.Iy > v.Iz && v.Wply > v.Wy && v.Wplz > v.Wz && v.iy > v.iz && v.Avz > 0 && Math.abs(v.g - v.A * 0.00785) < 1e-9;
    if (!ok) bad.push(name);
  }
  add(!bad.length, `Alle ${rolledNames().length} Walzprofile: I_y > I_z, W_pl > W_el, g = A · 7850 kg/m³${bad.length ? ` – auffällig: ${bad.join(', ')}` : ''}`);

  // 6 Profiltabelle der App: Abmessungen und Werte genau die eigene Rechnung (profileRecord, 5 gültige Stellen)
  if (profiles.length) {
    let n = 0;
    let max = { d: 0, n: '' };
    let bad = [];
    for (const p of profiles) {
      if (!familyOf(p.n)) continue;
      const own = profileRecord(p.n, 'mm');
      if (!own) { bad.push(p.n); continue; }
      n++;
      for (const key of ['A', 'Iy', 'Iz', 'Wy', 'Wz', 'Wply', 'Wplz', 'iy', 'iz', 'Avz', 'g', 'h', 'b', 'tw', 'tf', 't']) {
        if (own[key] === undefined) continue;
        if (!(p[key] > 0)) { bad.push(`${p.n} ${key} fehlt`); continue; }
        const d = rel(p[key], own[key]);
        if (d > max.d) max = { d, n: `${p.n} ${key}` };
      }
    }
    add(n > 0 && !bad.length && max.d < 1e-9 + 1e-12, `Profiltabelle der App: ${n} Profile genau wie die eigene Rechnung (Abmessungen und Werte), grösste Abweichung ${pct(max.d)}${max.n ? ` (${max.n})` : ''}${bad.length ? ` – fehlt: ${bad.slice(0, 3).join(', ')}` : ''}`);
  }

  // 6b Rundrohre (ROR): geschlossene Formeln = Umriss-Integration, A_v = 2 A / π, Klassen d/t ≤ 50/70/90 ε²
  const tube = profileGeometry('ROR 159x10');
  const tv = sectionValues(tube);
  const ring = outlineIntegrals(sectionOutline(tube, 256));
  const plast = plasticModulus(sectionOutline(tube, 256), 'y').W;
  add(tube.D === 159 && tube.t === 10 && rel(tv.A, ring.A) < 1e-4 && rel(tv.Iy, ring.Iy) < 1e-4 && rel(tv.Wply, plast) < 1e-4 && rel(tv.Avz, (2 * tv.A) / Math.PI) < 1e-12 && parseRoundName('ROR 10x6') === null,
    `ROR 159×10: A = π (D² − d²)/4 = ${tv.A.toFixed(1)} mm², I und W_pl wie die Umriss-Integration (${pct(rel(tv.Iy, ring.Iy))}, ${pct(rel(tv.Wply, plast))}), A_v = 2 A / π`);
  const kt = (name, grade) => crossSectionClass(name, grade, 'N').cls;
  add(kt('ROR 159x10', 'S355') === 1 && kt('ROR 1016x10', 'S235') === 4 && kt('ROR 159x4', 'S460') === 3 && effectiveArea('ROR 1016x10', 235).Aeff === null && Number.isNaN(bucklingResistance('ROR 1016x10', { grade: 'S235', Lk: 3 }).NRd),
    'Rundrohr: d/t 15.9 Klasse 1, ROR 1016×10 S235 (d/t = 101.6 > 90) Klasse 4 – ohne A_eff (EN 1993-1-6), N_K,Rd nicht gerechnet');

  // 7 Querschnittsklassen (c/t nach EN 1993-1-1 Tab. 5.2)
  const k = (name, grade, load) => crossSectionClass(name, grade, load).cls;
  add(k('HEA 300', 'S235', 'My') === 1 && k('HEA 300', 'S355', 'My') === 3, 'HEA 300 Biegung um y: Flansch c/t = 8.5 → Klasse 1 in S235, Klasse 3 in S355 (9 ε = 7.3, 14 ε = 11.4)');
  add(k('IPE 600', 'S235', 'N') === 4 && k('IPE 600', 'S235', 'My') === 1, 'IPE 600 S235: Steg c/t = 42.8 > 42 → Druck Klasse 4, Biegung Klasse 1');
  add(k('RRK 300x6', 'S355', 'N') === 4 && k('RRW 100x10', 'S460', 'N') === 1, 'Hohlprofile: RRK 300×6 S355 (c/t = 47) Klasse 4, RRW 100×10 Klasse 1');
  return checks;
}

export function steelBucklingChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok, text });
  // Abminderungsfaktor: bekannte Werte der Normformel bei λ̄ = 1.0 und 0.5
  const chi = (l, c) => reductionFactor(l, ALPHA[c]).chi;
  const want = { a0: 0.7253, a: 0.6656, b: 0.5970, c: 0.5399, d: 0.4671 };
  const got = Object.fromEntries(Object.keys(want).map((c) => [c, chi(1, c)]));
  add(Object.keys(want).every((c) => Math.abs(got[c] - want[c]) < 5e-5) && Math.abs(chi(0.5, 'b') - 0.8842) < 5e-5 && chi(0.2, 'd') === 1,
    `χ_K bei λ̄ = 1.0: a0 ${got.a0.toFixed(4)}, a ${got.a.toFixed(4)}, b ${got.b.toFixed(4)}, c ${got.c.toFixed(4)}, d ${got.d.toFixed(4)}; b bei λ̄ = 0.5: ${chi(0.5, 'b').toFixed(4)}; χ = 1 bis λ̄ = 0.2`);
  add([1.5, 2, 3].every((l) => chi(l, 'c') < 1 / (l * l)), 'χ_K bleibt unter der Eulerlast (χ_K < 1/λ̄²)');
  // Kurven nach SIA 263 Figur 7 bzw. EN 1993-1-1 Tab. 6.2
  const cv = (n, axis, grade = 'S235', rule) => bucklingCurve(n, axis, grade, rule);
  add(cv('HEM 340', 'y') === 'b' && cv('HEM 340', 'z') === 'c' && cv('HEM 340', 'y', 'S235', 'EN') === 'a' && cv('HEM 340', 'z', 'S235', 'EN') === 'b',
    'HEM 340: (h − t_f)/b = 1.09 → b/c nach SIA 263; h/b = 1.22 → a/b nach EN 1993-1-1');
  add(cv('IPE 300', 'y') === 'a' && cv('IPE 300', 'z') === 'b' && cv('HEB 300', 'y') === 'b' && cv('HEB 300', 'z') === 'c' && cv('UPE 200', 'y') === 'c' && cv('RRW 100x10', 'z') === 'a' && cv('RRK 100x10', 'z') === 'c' && cv('IPE 300', 'z', 'S460', 'EN') === 'a0',
    'Kurven: IPE a/b, HEB 300 b/c, U c, RRW a, RRK c; EN mit S460: IPE a0');
  // Streckgrenze nach Dicke
  add(yieldStrength('S235', 40) === 235 && yieldStrength('S235', 41) === 215 && yieldStrength('S355', 60) === 335 && yieldStrength('S355', 90) === null, 'f_y: Nennwert bis 40 mm, 40–80 mm 215/335 N/mm², darüber keine Angabe');
  // l_K = 0: N_pl,Rd = A f_y / γ_M1; Abnahme mit der Knicklänge
  const hea = bucklingResistance('HEA 200', { grade: 'S235', axis: 'z', Lk: 0 });
  add(Math.abs(hea.NRd - (hea.A * 235) / 1.05 / 1000) < 1e-9, `HEA 200 S235, l_K = 0: N_K,Rd = A f_y / γ_M1 = ${hea.NRd.toFixed(1)} kN`);
  let monotone = true;
  for (const name of ['IPE 300', 'HEB 200', 'UPN 200', 'RRW 200x100x8', 'RRK 300x6', 'IPE 600']) {
    for (const axis of ['y', 'z']) {
      let last = Infinity;
      for (let L = 0; L <= 15; L += 0.5) {
        const n = bucklingResistance(name, { grade: 'S355', axis, Lk: L, method: 'C4' }).NRd;
        if (n > last + 1e-9) monotone = false;
        last = n;
      }
    }
  }
  add(monotone, 'N_K,Rd nimmt mit der Knicklänge ab (auch Klasse 4 mit veränderlicher wirksamer Fläche)');
  // Hand-Rechnung λ̄, χ: HEB 200 S235, z, 4 m
  const hb = bucklingResistance('HEB 200', { grade: 'S235', axis: 'z', Lk: 4 });
  const lb = 4000 / hb.i / (Math.PI * Math.sqrt(210000 / 235));
  const phi = 0.5 * (1 + 0.49 * (lb - 0.2) + lb * lb);
  const chiHand = 1 / (phi + Math.sqrt(phi * phi - lb * lb));
  add(Math.abs(hb.NRd - (chiHand * hb.A * 235) / 1.05 / 1000) < 1e-9, `HEB 200 S235 um z, l_K = 4 m: λ̄ = ${lb.toFixed(3)}, χ = ${chiHand.toFixed(4)}, N_K,Rd = ${hb.NRd.toFixed(0)} kN (Hand-Rechnung gleich)`);
  // Klasse 4: wirksame Fläche nach EN 1993-1-5 von Hand
  const t = 6.3;
  const c = 300 - 3 * t;
  const A = 2 * t * (600 - 2 * t) - (4 - Math.PI) * ((1.5 * t) ** 2 - t * t);
  const lp = c / t / (28.4 * Math.sqrt(235 / 355) * 2);
  const rho = (lp - 0.22) / (lp * lp);
  const aeff = A - 4 * (1 - rho) * c * t;
  const eff = effectiveArea('RRW 300x6.3', 355);
  add(rel(eff.Aeff, aeff) < 1e-4 && eff.cls === 4, `RRW 300×6.3 S355: λ̄_p = ${lp.toFixed(3)}, ρ = ${rho.toFixed(3)}, A_eff = ${aeff.toFixed(0)} mm² (von Hand nach EN 1993-1-5, ${pct(rel(eff.Aeff, aeff))})`);
  const web = 600 - 2 * 19 - 2 * 24;
  const lpw = web / 12 / (28.4 * 2);
  const ipe = effectiveArea('IPE 600', 235);
  const lost = (1 - (lpw - 0.22) / lpw ** 2) * web * 12;
  add(Math.abs(ipe.A - ipe.Aeff - lost) < 1e-6, `IPE 600 S235: Steg c/t = ${(web / 12).toFixed(1)}, ρ = ${((lpw - 0.22) / lpw ** 2).toFixed(3)}, A − A_eff = ${lost.toFixed(0)} mm²`);
  // Methoden: bei l_K = 0 gleich, sonst EN ≤ C4 ≤ reduziert
  let order = true;
  for (const L of [0, 3, 6, 9]) {
    const [en, c4, red] = ['EN', 'C4', 'reduziert'].map((method) => bucklingResistance('RRK 260x6', { grade: 'S355', axis: 'y', Lk: L, method }).NRd);
    if (L === 0 ? !(Math.abs(en - c4) < 1e-9 && Math.abs(c4 - red) < 1e-9) : !(en <= c4 + 1e-9 && c4 <= red + 1e-9)) order = false;
  }
  add(order, 'Klasse 4: bei l_K = 0 alle Methoden gleich, sonst EN ≤ C4-Nachbildung ≤ reduzierte Spannung');
  return checks;
}
