// Tests ohne Werte aus gekauften Tabellenwerken (gleich in StatiCulator Web und BeamSmith Web):
//   Seitenangaben  Die Zitate aus den Musterlösungen der Bauschule („C4/21 S. 39“, „C5/05 S. 24“, „HBT S. 52“) und
//                  die Abdeckung der C4-Seiten über die Knicklängen – nur Seitenzahlen, keine Tabellenwerte.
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
    ['C5/05 S. 24 (Rd-Werte HEA 400 S355)', page(c5Page('HEA', 'resistance', 'HEA 400', 'S355')), '24'],
    ['C5/05 S. 36 (Querschnittswerte HEB)', page(c5Page('HEB', 'section', 'HEB 200')), '36'],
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
