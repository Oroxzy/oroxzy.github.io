// Tests ohne Werte aus gekauften Tabellenwerken (gleich in StatiCulator Web und BeamSmith Web):
//   Seitenangaben  Die Zitate aus den Musterlösungen der Bauschule („C4/21 S. 39“, „HBT S. 52“), die Seiten der
//                  C5/18 (im Buch geprüft) und die Abdeckung der C4-Seiten über die Knicklängen – nur Seitenzahlen,
//                  keine Tabellenwerte.
//   Näherungen     Die Näherungsformeln der Profiltabellen für Doppel-T mit Ausrundung (A, I, W_pl mit den
//                  Zwickelbeiwerten 0.03, 0.2146, 0.4468) gegen die eigene Rechnung (shared/steel-sections.js).
// Der Vergleich der eigenen Rechnung mit den Tabellenwerten von SZS C4, SZS C5 und den Holzbautabellen läuft nur
// privat im BeamSmith-Repo (tools/abgleich-tabellen.mjs, Bericht data/abgleich/bericht.html).
import { rolledNames, profileGeometry, sectionValues } from './steel-sections.js';

// Doppel-T mit Ausrundung r, Näherung der Profiltabellen (EN 10365 / Katalog)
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

const pct = (x) => `${(x * 100).toFixed(2)} %`;

// Näherungsformeln gegen die eigene Rechnung, je Wert die grösste Abweichung über alle Doppel-T-Profile
export function formulaChecks() {
  const names = rolledNames().filter((n) => /^(IPE|IPEA|HEA|HEB|HEM) /.test(n));
  const checks = [];
  for (const key of ['A', 'Iy', 'Iz', 'Wply', 'Wplz']) {
    let worst = { rel: 0, name: '' };
    for (const name of names) {
      const rel = Math.abs(iSectionValues(profileGeometry(name))[key] / sectionValues(name)[key] - 1);
      if (rel > worst.rel) worst = { rel, name };
    }
    checks.push({ ok: worst.rel <= 0.0005, text: `${key}: Näherung der Profiltabellen = eigene Rechnung, ${names.length} Profile, grösste Abweichung ${pct(worst.rel)}${worst.name ? ` (${worst.name})` : ''} – Grenze 0.05 %` });
  }
  return checks;
}

// Seitenangaben (shared/sources.js): die Zitate aus den Musterlösungen und die Abdeckung der C4-Seiten
// profiles: Profile der App (Name n, Familie f)
export function sourceChecks(sources, profiles) {
  const { c4Page, c5Page, hbtPage } = sources;
  const page = (ref) => (ref ? ref.page : null);
  const cases = [
    ['C4/21 S. 39 (HEB S235, Knicken um y, l_K 5 m)', page(c4Page('HEB', 'S235', 'y', 5, 'HEB 200')), '39'],
    ['C4/21 S. 38 (HEB S235, Knicken um z, l_K 3 m)', page(c4Page('HEB', 'S235', 'z', 3, 'HEB 200')), '38'],
    ['C4/21 S. 37 (HEA S235, Knicken um z, l_K 4 m)', page(c4Page('HEA', 'S235', 'z', 4, 'HEA 200')), '37'],
    ['C4/21 S. 38/39 an der Seitengrenze (HEB S235 y, l_K 4.2 m)', page(c4Page('HEB', 'S235', 'y', 4.2, 'HEB 200')), '38/39'],
    ['C4/21 S. 116 (RRW quadratisch S355)', page(c4Page('RRW', 'S355', 'y', 3, 'RRW 140x10')), '116'],
    ['C4/21 S. 120 (RRW rechteckig S355, Knicken um z)', page(c4Page('RRW', 'S355', 'z', 3, 'RRW 180x100x10')), '120'],
    ['keine C4-Seite über der längsten Knicklänge (HEB S235 z, 9.5 m)', page(c4Page('HEB', 'S235', 'z', 9.5, 'HEB 200')), null],
    // RRK: oben die kleinen Profile bis 8 m, unten die grossen bis 15 m; Hohlprofile, die nicht in C4/21 stehen: keine Seite
    ['C4/21 S. 122 (RRK 100x5 S355, kleine Tabelle, l_K 8 m)', page(c4Page('RRK', 'S355', 'y', 8, 'RRK 100x5')), '122'],
    ['keine C4-Seite für RRK 100x5 über 8 m (kleine Tabelle)', page(c4Page('RRK', 'S355', 'y', 9, 'RRK 100x5')), null],
    ['C4/21 S. 122 (RRK 160x8 S355, grosse Tabelle, l_K 12 m)', page(c4Page('RRK', 'S355', 'z', 12, 'RRK 160x8')), '122'],
    ['C4/21 S. 123 (RRK 160x80x5, um y grosse Tabelle, 10 m)', page(c4Page('RRK', 'S355', 'y', 10, 'RRK 160x80x5')), '123'],
    ['keine C4-Seite für RRK 160x80x5 um z über 8 m (kleine Tabelle)', page(c4Page('RRK', 'S355', 'z', 10, 'RRK 160x80x5')), null],
    ['keine C4-Seite für ein Hohlprofil, das nicht in C4/21 steht (RRW 100x4.5)', page(c4Page('RRW', 'S355', 'y', 3, 'RRW 100x4.5')), null],
    ['keine C4-Seite für ein Hohlprofil, das nicht in C4/21 steht (RRK 100x8)', page(c4Page('RRK', 'S460', 'y', 3, 'RRK 100x8')), null],
    // C5/18: Querschnittswerte, Hohlprofile und Querschnittswiderstände je Güte (Seiten im Buch geprüft)
    ['C5/18 S. 30 (Querschnittswerte IPE, auch IPE 750×134)', page(c5Page('IPE', 'section', 'IPE 750x134')), '30'],
    ['C5/18 S. 34 (Querschnittswerte UPE)', page(c5Page('UPE', 'section', 'UPE 200')), '34'],
    ['C5/18 S. 36 (Querschnittswerte UPN)', page(c5Page('UPN', 'section', 'UPN 200')), '36'],
    ['C5/18 S. 38 (Querschnittswerte HEA)', page(c5Page('HEA', 'section', 'HEA 260')), '38'],
    ['C5/18 S. 40 (Querschnittswerte HEB)', page(c5Page('HEB', 'section', 'HEB 200')), '40'],
    ['C5/18 S. 44 (Querschnittswerte HEM)', page(c5Page('HEM', 'section', 'HEM 300')), '44'],
    ['C5/18 S. 66 (RRK quadratisch)', page(c5Page('RRK', 'section', 'RRK 100x5')), '66'],
    ['C5/18 S. 67 (RRK rechteckig)', page(c5Page('RRK', 'section', 'RRK 200x100x6')), '67'],
    ['C5/18 S. 68 (RRW quadratisch bis 140)', page(c5Page('RRW', 'section', 'RRW 140x10')), '68'],
    ['C5/18 S. 69 (RRW quadratisch ab 150)', page(c5Page('RRW', 'section', 'RRW 200x10')), '69'],
    ['C5/18 S. 70 (RRW rechteckig bis 140)', page(c5Page('RRW', 'section', 'RRW 120x60x5')), '70'],
    ['C5/18 S. 71 (RRW rechteckig ab 150)', page(c5Page('RRW', 'section', 'RRW 300x200x10')), '71'],
    ['keine C5-Seite für RRK 300×200×12.5 (weicht in C5 ab)', page(c5Page('RRK', 'section', 'RRK 300x200x12.5')), null],
    ['keine C5-Seite für ein Hohlprofil, das nicht in C5 steht (RRW 40x2.9)', page(c5Page('RRW', 'section', 'RRW 40x2.9')), null],
    ['C5/18 S. 26 (Rd-Werte HEA S235, auch HEA 180)', page(c5Page('HEA', 'resistance', 'HEA 180', 'S235')), '26'],
    ['C5/18 S. 27 (Rd-Werte HEB S235)', page(c5Page('HEB', 'resistance', 'HEB 200', 'S235')), '27'],
    ['C5/18 S. 28 (Rd-Werte HEA 400 S355)', page(c5Page('HEA', 'resistance', 'HEA 400', 'S355')), '28'],
    ['C5/18 S. 29 a (Rd-Werte HEM S460)', page(c5Page('HEM', 'resistance', 'HEM 300', 'S460')), '29 a'],
    ['keine Rd-Seite bei Querschnittsklasse 3 (HEA 260 S355, App mit W̄_y)', page(c5Page('HEA', 'resistance', 'HEA 260', 'S355')), null],
    ['keine Rd-Seite bei Querschnittsklasse 3 (HEA 340 S460)', page(c5Page('HEA', 'resistance', 'HEA 340', 'S460')), null],
    ['Rd-Seite bei Klasse 2 (HEA 360 S460)', page(c5Page('HEA', 'resistance', 'HEA 360', 'S460')), '28 a'],
    ['keine Rd-Seite ohne Güte', page(c5Page('IPE', 'resistance', 'IPE 300')), null],
    ['HBT S. 52 (Knickbeiwert k_c)', page(hbtPage('kc')), '52'],
    ['keine Seite ohne Beleg (HBT f_c,0,d Vollholz)', page(hbtPage('strength', 'C24')), null],
  ];
  const checks = cases.map(([text, got, want]) => ({ ok: got === want, text: `${text}: ${got === null ? 'keine Seite' : `S. ${got}`}` }));
  const ref = c4Page('HEB', 'S235', 'y', 5, 'HEB 200');
  checks.push({ ok: !!ref && ref.lookup === true, text: 'C4-Seiten sind Nachschlage-Hinweise (lookup): der Wert der Zeile ist selbst gerechnet' });
  // jede Knicklänge der Doppel-T-Tafeln (0 bis 15 m um y, 0 bis 7 bzw. 9 m um z, Schritt 0.1 m) bekommt eine Seite,
  // ausser HEA S460 bei kurzen Knicklängen (S. 44 fehlt im Auszug)
  const MAX = { IPE: { y: 15, z: 7 }, HEA: { y: 15, z: 9 }, HEB: { y: 15, z: 9 }, HEM: { y: 15, z: 9 } };
  let rows = 0;
  let missing = 0;
  const families = [...new Set(profiles.map((p) => p.f))].filter((f) => MAX[f]);
  for (const f of families) {
    const name = profiles.find((p) => p.f === f).n;
    for (const grade of ['S235', 'S355', 'S460']) {
      for (const axis of ['y', 'z']) {
        if (f === 'HEA' && grade === 'S460') continue;
        rows++;
        for (let k = 0; k <= MAX[f][axis] * 10; k++) {
          if (!c4Page(f, grade, axis, k / 10, name)) { missing++; break; }
        }
      }
    }
  }
  checks.push({ ok: rows > 0 && missing === 0, text: `C4-Seite für jede Knicklänge der Doppel-T-Tafeln (Schritt 0.1 m): ${rows - missing} von ${rows} Familien × Güten × Achsen` });
  return checks;
}
