// Abgleich der Tabellenwerte mit eigener Rechnung (gleich in StatiCulator Web und BeamSmith Web):
// Lassen sich die Werte aus C5, C4 und HBT selbst rechnen? Die Tests rechnen nach und zeigen, wie gut es passt.
//   C5  Querschnittswerte der Walzprofile (IPE, HEA, HEB, HEM) aus Höhe, Breite, Stegdicke, Flanschdicke und
//       Ausrundung (Formeln wie in den Profiltabellen).
//   C4  Knickwiderstände N_K,Rd = χ_K · A · f_y / γ_M1 mit den Knickspannungskurven von SIA 263. Querschnitte
//       der Klasse 4 (dünne Bleche, örtliches Beulen) rechnet C4 mit wirksamer Fläche; dort reicht die Formel
//       nicht, die Tabelle liegt tiefer.
//   HBT Bemessungswerte f_m,d, f_c,0,d, f_t,0,d = charakteristischer Wert (EN 338, EN 14080) / γ_M (1.7 Vollholz,
//       1.5 Brettschichtholz); Knickbeiwert k_c nach SIA 265 (265.30/31), geprüft an den Beispielen der HBT.
// Die Profile kommen in mm (A mm², I mm⁴, W mm³); jede App rechnet ihre Daten vorher um.

const E_STEEL = 210000;
const FY = { S235: 235, S355: 355, S460: 460 };
const ALPHA = { a: 0.21, b: 0.34, c: 0.49, d: 0.76 };

// Doppel-T mit Ausrundung r (EN 10365 / Profiltabellen)
export function iSectionValues({ h, b, tw, tf, r }) {
  const hw = h - 2 * tf;
  return {
    A: 2 * b * tf + hw * tw + (4 - Math.PI) * r * r,
    Iy: (b * h ** 3 - (b - tw) * hw ** 3) / 12 + 0.03 * r ** 4 + 0.2146 * r * r * (hw - 0.4468 * r) ** 2,
    Iz: (2 * tf * b ** 3 + hw * tw ** 3) / 12 + 0.03 * r ** 4 + 0.2146 * r * r * (tw + 0.4468 * r) ** 2,
    Wply: (tw * hw * hw) / 4 + b * tf * (h - tf) + ((4 - Math.PI) / 2) * r * r * (hw - 0.4468 * r),
    Wplz: (b * b * tf) / 2 + (hw * tw * tw) / 4 + ((4 - Math.PI) / 2) * r * r * (tw + 0.4468 * r),
  };
}

// Knickspannungskurve wie in C4 (Walzprofile: h/b > 1.2 und t_f ≤ 40 mm → y a, z b; sonst y b, z c;
// t_f > 100 mm → d; warmgefertigte Hohlprofile a, kaltgefertigte c).
export function bucklingCurve(p, axis) {
  if (p.f === 'RRW') return 'a';
  if (p.f === 'RRK') return 'c';
  if (p.tf > 100) return 'd';
  if (p.h / p.b > 1.2 && p.tf <= 40) return axis === 'y' ? 'a' : 'b';
  return axis === 'y' ? 'b' : 'c';
}

// Querschnittsklasse 4 unter Druck (SIA 263 / EN 1993-1-1 Tab. 5.2): Flansch c/t > 14 ε oder Steg c/t > 42 ε
export function classFour(p, fy) {
  const eps = Math.sqrt(235 / fy);
  if (p.f === 'RRW' || p.f === 'RRK') {
    const t = p.t || p.tw;
    return (Math.max(p.h, p.b) - 3 * t) / t > 42 * eps;
  }
  const flange = (p.b - p.tw - 2 * p.r) / 2 / p.tf;
  const web = (p.h - 2 * p.tf - 2 * p.r) / p.tw;
  return flange > 14 * eps || web > 42 * eps;
}

export function bucklingResistance(p, grade, axis, lk) {
  const fy = FY[grade];
  const I = axis === 'y' ? p.Iy : p.Iz;
  const i = Math.sqrt(I / p.A);
  let chi = 1;
  if (lk > 0) {
    const lambda = (lk * 1000) / i / (Math.PI * Math.sqrt(E_STEEL / fy));
    const phi = 0.5 * (1 + ALPHA[bucklingCurve(p, axis)] * (lambda - 0.2) + lambda * lambda);
    chi = lambda <= 0.2 ? 1 : Math.min(1, 1 / (phi + Math.sqrt(phi * phi - lambda * lambda)));
  }
  return (chi * p.A * fy) / 1.05 / 1000;
}

const pct = (x) => `${(x * 100).toFixed(1)} %`;

// C5: je Grösse die grösste Abweichung über alle Doppel-T-Profile
export function sectionChecks(profiles) {
  const list = profiles.filter((p) => ['IPE', 'HEA', 'HEB', 'HEM'].includes(p.f) && [p.h, p.b, p.tw, p.tf, p.r].every((v) => v > 0));
  const checks = [];
  for (const key of ['A', 'Iy', 'Iz', 'Wply', 'Wplz']) {
    let worst = { rel: 0, name: '' };
    for (const p of list) {
      if (!(p[key] > 0)) continue;
      const rel = Math.abs(iSectionValues(p)[key] / p[key] - 1);
      if (rel > worst.rel) worst = { rel, name: p.n };
    }
    checks.push({ ok: worst.rel <= 0.01, text: `C5 ${key} aus der Geometrie: ${list.length} Profile, grösste Abweichung ${pct(worst.rel)} (${worst.name}) – Grenze 1 %` });
  }
  return checks;
}

// Ausnahmen, die C4 anders rechnet (Abweichung über 2 %, die Tabelle gilt): HEM 340 und HEM 360 (t_f = 40 mm)
// rechnet C4 mit den Kurven b/c statt a/b – die Formel liegt dort bis 12 % zu hoch; IPE 750×134 passt in den
// Profilwerten nicht zur Tabelle.
export const C4_KNOWN = ['HEM 340', 'HEM 360', 'IPE 750X134'];

// C4: Klasse 1–3 muss passen; Klasse 4 darf die Tabelle nur tiefer liegen (wirksame Fläche)
export function bucklingChecks(profiles, GRIDS, TABLE) {
  const byName = new Map(profiles.map((p) => [p.n.toUpperCase().replace(/\s+/g, ' '), p]));
  let n13 = 0;
  let within1 = 0;
  let within2 = 0;
  let n4 = 0;
  let unsafe4 = 0;
  const off = new Map();
  for (const [key, row] of Object.entries(TABLE)) {
    const [name, grade, axis] = key.split('|');
    const p = byName.get(name);
    if (!p || !FY[grade]) continue;
    const k4 = classFour(p, FY[grade]);
    row.slice(1).forEach((value, k) => {
      if (!(value > 0)) return;
      const rel = bucklingResistance(p, grade, axis, GRIDS[row[0]][k]) / value - 1;
      if (k4) {
        n4++;
        if (rel < -0.02) unsafe4++; // Tabelle über der Formel wäre bei Klasse 4 unerwartet
        return;
      }
      if (C4_KNOWN.includes(name)) return;
      n13++;
      if (Math.abs(rel) <= 0.01) within1++;
      if (Math.abs(rel) <= 0.02) within2++;
      else off.set(name, Math.max(off.get(name) || 0, Math.abs(rel)));
    });
  }
  const share1 = within1 / n13;
  const share2 = within2 / n13;
  const examples = [...off].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, r]) => `${n} ${pct(r)}`).join(', ');
  return [
    { ok: share2 >= 0.99, text: `C4 Klasse 1–3: ${n13} Werte, ${pct(share1)} auf 1 % und ${pct(share2)} auf 2 % gleich wie die Formel${examples ? ` (grösste Abweichung: ${examples})` : ''} – Grenze 99 % auf 2 %` },
    { ok: unsafe4 === 0, text: `C4 Klasse 4: ${n4} Werte, Tabelle nie über der Formel (wirksame Fläche wegen örtlichem Beulen) – ${unsafe4} Ausreisser` },
  ];
}

// HBT: charakteristische Werte (EN 338:2016, EN 14080:2013) in N/mm²: f_m,k, f_c,0,k, f_t,0,k
const TIMBER_K = {
  C16: [16, 17, 8.5], C24: [24, 21, 14.5], C30: [30, 24, 19], D30: [30, 24, 18],
  GL20h: [20, 20, 16], GL24c: [24, 21.5, 17], GL24h: [24, 24, 19.2], GL28c: [28, 24, 19.5], GL28h: [28, 28, 22.3],
  GL32c: [32, 24.5, 19.5], GL32h: [32, 32, 25.6],
};

// materials: { id: { fmd, fc0d, ft0d? } }
export function timberChecks(materials, timberKc) {
  const checks = [];
  const bad = [];
  let count = 0;
  for (const [id, t] of Object.entries(materials)) {
    const k = TIMBER_K[id];
    if (!k) continue;
    const gamma = id.startsWith('GL') ? 1.5 : 1.7;
    [['f_m,d', t.fmd, k[0]], ['f_c,0,d', t.fc0d, k[1]], ['f_t,0,d', t.ft0d, k[2]]].forEach(([what, value, fk]) => {
      if (!(value > 0)) return;
      count++;
      if (Math.abs(fk / gamma - value) > 0.06) bad.push(`${id} ${what} ${value} statt ${(fk / gamma).toFixed(2)}`);
    });
  }
  checks.push({ ok: !bad.length && count > 0, text: `HBT-Festigkeiten = f_k / γ_M: ${count} Werte gleich auf 0.05 N/mm²${bad.length ? ` – abweichend: ${bad.join(', ')}` : ''}` });
  if (timberKc) {
    // Anwendungsbeispiele der Holzbautabellen (Knickbeiwert): C24 120/120, l_K = 4.0 m → λ_rel 2.04, k_c 0.217;
    // GL24h 160/160, l_K = 5.52 m → λ_rel 1.90, k_c 0.261
    const c24 = timberKc(2.04, 0.2).kc;
    const gl = timberKc(1.9, 0.1).kc;
    checks.push({ ok: Math.abs(c24 - 0.217) < 0.0006 && Math.abs(gl - 0.261) < 0.0006, text: `k_c nach SIA 265 wie in den HBT-Beispielen: C24 λ_rel 2.04 → ${c24.toFixed(3)} (HBT 0.217), GL24h λ_rel 1.90 → ${gl.toFixed(3)} (HBT 0.261)` });
  }
  return checks;
}

// Seitenangaben (shared/sources.js): die Zitate aus den Musterlösungen und Abdeckung der C4-Tabelle
export function sourceChecks(sources, GRIDS, TABLE, profiles) {
  const { c4Page, c5Page, hbtPage } = sources;
  const page = (ref) => (ref ? ref.page : null);
  const cases = [
    ['C4/21 S. 39 (HEB S235, Knicken um y, l_K 5 m)', page(c4Page('HEB', 'S235', 'y', 5, 'HEB 200')), '39'],
    ['C4/21 S. 38 (HEB S235, Knicken um z, l_K 3 m)', page(c4Page('HEB', 'S235', 'z', 3, 'HEB 200')), '38'],
    ['C4/21 S. 37 (HEA S235, Knicken um z, l_K 4 m)', page(c4Page('HEA', 'S235', 'z', 4, 'HEA 200')), '37'],
    ['C4/21 S. 38/39 an der Seitengrenze (HEB S235 y, l_K 4.2 m)', page(c4Page('HEB', 'S235', 'y', 4.2, 'HEB 200')), '38/39'],
    ['C4/21 S. 116 (RRW quadratisch S355)', page(c4Page('RRW', 'S355', 'y', 3, 'RRW 140x10')), '116'],
    ['C4/21 S. 120 (RRW rechteckig S355, Knicken um z)', page(c4Page('RRW', 'S355', 'z', 3, 'RRW 180x100x10')), '120'],
    ['C5/05 S. 24 (Rd-Werte HEA 400 S355)', page(c5Page('HEA', 'resistance', 'HEA 400', 'S355')), '24'],
    ['C5/05 S. 36 (Querschnittswerte HEB)', page(c5Page('HEB', 'section', 'HEB 200')), '36'],
    ['HBT S. 52 (Knickbeiwert k_c)', page(hbtPage('kc')), '52'],
    ['keine Seite ohne Beleg (HBT f_c,0,d Vollholz)', page(hbtPage('strength', 'C24')), null],
  ];
  const checks = cases.map(([text, got, want]) => ({ ok: got === want, text: `${text}: ${got === null ? 'keine Seite' : `S. ${got}`}` }));
  // jede C4-Reihe der Doppel-T-Profile bekommt eine Seite (ausser HEA S460 bei kurzen Knicklängen: S. 44 fehlt im Auszug)
  const byName = new Map(profiles.map((p) => [p.n.toUpperCase().replace(/\s+/g, ' '), p]));
  let rows = 0;
  let missing = 0;
  for (const [key, row] of Object.entries(TABLE)) {
    const [name, grade, axis] = key.split('|');
    const p = byName.get(name);
    if (!p || !['IPE', 'HEA', 'HEB', 'HEM'].includes(p.f) || (p.f === 'HEA' && grade === 'S460')) continue;
    rows++;
    const lengths = GRIDS[row[0]].filter((L, k) => row[k + 1] > 0);
    if (lengths.some((L) => !c4Page(p.f, grade, axis, L, p.n))) missing++;
  }
  checks.push({ ok: rows > 0 && missing === 0, text: `C4-Seite für jede Knicklänge der Doppel-T-Tabellen: ${rows - missing} von ${rows} Reihen` });
  return checks;
}
