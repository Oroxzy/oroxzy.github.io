// Schaler – Grabenverbaugeräte (Verbauboxen und Alu-Leichtverbau): Platten mit eingebauten Streben bzw. Spindeln.
// Werte nur aus frei zugänglichen Unterlagen der Schweizer Händler Robert Aebi AG (SBH, Ischebeck) und Bau Power Group
// AG (eigene Reihe BPG, Ischebeck GIGANT), je System mit Dokument, Stand, Seite. Alle Tabellen zweimal unabhängig
// abgelesen; die Datenblätter der Bau Power Group zusätzlich am Bildschirm gegengelesen.
//
// Nachweis wie in den Tabellen: Erddruck auf die Platte als Rechteck, Bemessungswert e_d = γ_F · e_ah ≤ R_k (SBH:
// „Bemessungserddruck e_d / char. Systemwiderstand R_k“ und daneben „zulässiger Erddruck“ = R_k / 1.5; BPG:
// „char. Systemwiderstand R_k“). R_k gilt je Plattenlänge L und, wo die Tabelle es so zeigt, je Plattenhöhe bzw.
// Rohrdurchlasshöhe h_c.
// Streben und Spindeln: Die Unterlagen geben die zulässige Kraft je Längenbereich, aber nicht, wie sich der Erddruck auf
// die Streben verteilt und wo sie über die Plattenhöhe sitzen (nur h_c, die lichte Höhe unter der unteren Strebe).
// Die App wählt die Strebe nach der lichten Breite und zeigt ihre zulässige Kraft; die Strebenkraft rechnet sie nicht.
//
// Nicht aufgenommen: Dielenkammer- und Gleitschienenverbau (Gurtlast bzw. Schienenmoment, Lastanteil nicht
// angegeben), KRINGS KS 60 (kein Händler in der Schweiz gefunden, keine Spindelkraft), BPG Leichtbox 100 mit
// Plattenhöhen 2.40/2.60 (die Rohrdurchlasshöhe 0.94 m gilt laut Fussnote nur für 1.60/2.00), BPG Vierkantstrebe
// (Option; die App nimmt je System einen Strebensatz), mehr als eine Aufsatzplatte.

// Hersteller, Titel, Art, Händler, Stand (Ausgabe: docLabel in catalog.js). Stand der SBH-Auszüge aus dem Dokumenttitel
// „SBH_Handbuch_Verbau_04-2020“, GIGANT aus dem Druckvermerk „März 2020“; undatiert mit Abrufdatum.
export const BOX_DOCS = {
  sbh100: { by: 'SBH Tiefbautechnik', title: 'Handbuch für Verbausysteme, Leichtverbau 100er Serie', kind: 'excerpt', via: 'Robert Aebi AG', stand: '04/2020', url: 'https://www.robert-aebi.ch/site/assets/files/5794/robert-aebi_sbh_de_100.pdf' },
  sbh300: { by: 'SBH Tiefbautechnik', title: 'Handbuch für Verbausysteme, Leichtbox 300er Serie', kind: 'excerpt', via: 'Robert Aebi AG', stand: '04/2020', url: 'https://www.robert-aebi.ch/site/assets/files/5795/robert-aebi_sbh_de_300.pdf' },
  sbh600: { by: 'SBH Tiefbautechnik', title: 'Handbuch für Verbausysteme, Standardbox 600er Serie mit Spindel 031/085', kind: 'excerpt', via: 'Robert Aebi AG', stand: '04/2020', url: 'https://www.robert-aebi.ch/site/assets/files/5797/robert-aebi_sbh_de_600.pdf' },
  gigant: { by: 'Friedr. Ischebeck GmbH', title: 'Alu-Leichtverbau GIGANT', kind: 'brochure', via: 'Robert Aebi AG', stand: '03/2020', url: 'https://www.robert-aebi.ch/site/assets/files/5804/robert-aebi_ischebeck_alu-leichtverbau_de.pdf' },
  bpg100: { by: 'Bau Power Group AG', title: 'Leichtbox Typ 100', kind: 'datasheet', stand: null, retrieved: '22.12.2026', url: 'https://www.baupowergroup.ch/wp-content/uploads/2026/03/07_de_compressed.pdf' },
  bpg300: { by: 'Bau Power Group AG', title: 'Leichtbox Typ 300', kind: 'datasheet', stand: null, retrieved: '22.12.2026', url: 'https://www.baupowergroup.ch/wp-content/uploads/2026/03/Leichtbox-Typ-300-de.pdf' },
  bpg600: { by: 'Bau Power Group AG', title: 'Standardbox Typ 600', kind: 'datasheet', stand: null, retrieved: '22.12.2026', url: 'https://www.baupowergroup.ch/wp-content/uploads/2026/03/Standardbox-Typ-600-de.pdf' },
  bpgAlu: { by: 'Bau Power Group AG', title: 'Alu-Leichtverbau (Ischebeck GIGANT)', kind: 'datasheet', stand: null, retrieved: '22.12.2026', url: 'https://www.baupowergroup.ch/wp-content/uploads/2026/03/Alu-Leichtverbau-de.pdf' },
  bpgList: { by: 'Bau Power Group AG', title: 'Grabenverbau', kind: 'overview', stand: null, retrieved: '22.12.2026', url: 'https://www.baupowergroup.ch/products/tiefbautechnik/grabenverbau/' },
};

// Streben und Spindeln je Längenbereich b_c (lichte Breite zwischen den Platten = Arbeitsbreite) mit zulässiger Kraft:
// F fest je Typ, bzw. [F bei kürzester, F bei längster Länge]; null = in der Unterlage keine Zahl. Bei zwei Werten
// gilt über den ganzen Bereich der kleinere (wie bei der Kanalstrebe Schake, trench-struts.js): Ischebeck GIGANT
// 03/2020, S. 18, nennt nur „zul. Belastung abh. von Spindelweg 103,5 – 56,4 kN“, keine Gerade – die Tragfähigkeit
// fällt mit der Länge gekrümmt, eine Gerade läge darüber (Rechenrunde 24.12., B-F5: b = 0.70 m vorher 81.1, jetzt 56.4 kN)
const SPINDLE_F = [468.0, 403.0, 348.0, 299.0, 254.0, 210.0, 165.0];
const spindles = (de, en, hi) => SPINDLE_F.map((F, n) => ({
  name: [`${de} mit ${n} Zwischenrohr${n === 1 ? '' : 'en'}`, `${en} with ${n} extension tube${n === 1 ? '' : 's'}`],
  bc: [0.98 + 0.5 * n, hi + 0.5 * n],
  F,
}));
const lightStruts = (de, en, rows) => rows.map(([n, lo, hi, F]) => ({ name: [`${de} ${n}`, `${en} ${n}`], bc: [lo, hi], F }));
export const BOX_STRUTS = {
  sbhLight: {
    name: ['SBH Leichtbaustrebe', 'SBH lightweight strut'],
    doc: 'sbh100', page: 38,
    list: lightStruts('Leichtbaustrebe', 'Lightweight strut', [['A', 0.53, 0.73, 160.0], ['B', 0.71, 1.07, 147.0], ['C', 1.05, 1.65, 124.0], ['D', 1.5, 2.1, 107.0], ['E', 1.88, 2.48, 92.0], ['F', 2.48, 3.08, 69.0]]),
  },
  // Tabelle im Handbuch der 600er Serie mit Spalten für Leichtbox (300er) und Standardbox (600er)
  sbhSpindle: { name: ['SBH Spindel 031/085', 'SBH spindle 031/085'], doc: 'sbh600', page: 47, list: spindles('Spindel 031/085', 'Spindle 031/085', 1.26) },
  // E und F: „s.d.“ statt einer Kraft (im Datenblatt nicht erklärt)
  bpgLight: {
    name: ['BPG Leichtverbaustrebe', 'BPG lightweight strut'],
    doc: 'bpg100', page: 7,
    list: lightStruts('Leichtverbaustrebe', 'Lightweight strut', [['A', 0.53, 0.73, 160], ['B', 0.71, 1.07, 147], ['C', 1.05, 1.65, 124], ['D', 1.5, 2.1, 107], ['E', 2.01, 2.61, null], ['F', 2.61, 3.21, null]]),
  },
  bpgSpindle: { name: ['BPG Standardspindel', 'BPG standard spindle'], doc: 'bpg300', page: 9, list: spindles('Standardspindel', 'Standard spindle', 1.27) },
  gigantGiA: {
    name: ['Ischebeck Kanalstrebe Gi-A', 'Ischebeck trench strut Gi-A'],
    doc: 'gigant', page: 18,
    // Bereiche (Opus-Prüfung 26.12.2026, Q1): Das BPG-Datenblatt (S. 25) nennt 0.60–0.81 / 0.80–1.21 / 1.29–2.18 m
    // „Arbeitsbreite“. Der Hersteller Ischebeck nennt dieselben Zahlen als Grabenbreite der Saumbohleneinheit ohne
    // Kupplung (S. 5, 12, 18) und für die gekuppelten Verbaueinheiten 0.68–0.89 / 0.88–1.29 / 1.37–2.26 m Grabenbreite.
    // Hersteller vor Händler: b_c = Grabenbreite − gb (0.10 m) = 0.58–0.79 / 0.78–1.19 / 1.27–2.16 m
    list: [['Gi-A/60-81', 0.58, 0.79, [103.5, 56.4]], ['Gi-A/80-121', 0.78, 1.19, [98.9, 56.1]], ['Gi-A/129-218', 1.27, 2.16, [84.3, 44.2]]]
      .map(([n, lo, hi, F]) => ({ name: [n, n], bc: [lo, hi], F })),
  },
};

// Systeme: Plattenlängen L (mit L_c, der lichten Länge zwischen den Streben) und R_k je Grundplattenhöhe H bzw.
// Aufsatzplatte; d Plattendicke [mm]; gb Zuschlag von der lichten Breite zur Grabenbreite nach Tabelle [m];
// maxDepth Einbautiefe nach Unterlage [m] mit Fundstelle (depth: Zitat deutsch wie in der Unterlage, en übersetzt);
// rkNote: wie die App die Tabelle liest
const depth = (doc, page, quote, en) => ({ doc, page, quote, en });
export const BOXES = {
  'sbh-100': {
    name: ['SBH Serie 100 Leichtverbau', 'SBH series 100 lightweight shoring'],
    doc: 'sbh100', page: '36–38', maxDepth: 3.0, d: 60, gb: 0.13, struts: 'sbhLight',
    base: [{ H: 1.6, hc: 0.94 }, { H: 2.0, hc: 0.94 }],
    top: [0.6, 1.0],
    // R_k je Länge, gleich für alle Plattenhöhen (zulässiger Erddruck 27.7 / 22.1 / 18.5 / 15.3 kN/m²)
    lengths: [[2.0, 1.6, 41.6], [2.5, 2.1, 33.2], [3.0, 2.6, 27.8], [3.5, 3.1, 23.0]].map(([L, Lc, Rk]) => ({ L, Lc, Rk: { all: Rk } })),
    depth: depth('sbh100', 36, 'Empfohlene Einbautiefe: bis 3,00 m', 'recommended installation depth: up to 3.00 m'),
  },
  'sbh-300': {
    name: ['SBH Serie 300 Leichtbox', 'SBH series 300 light box'],
    doc: 'sbh300', page: '40–42', maxDepth: 4.0, d: 60, gb: 0.13, struts: 'sbhSpindle',
    base: [{ H: 2.0, hc: 1.12 }, { H: 2.4, hc: 1.27 }, { H: 2.6, hc: 1.27 }],
    top: [1.4],
    // R_k je Länge für Grundplatte H 2.00 / 2.40 / 2.60 und Aufsatzplatte 1.40
    lengths: [[2.0, 1.6, [75.6, 57.8, 57.3, 75.6]], [2.5, 2.1, [49.1, 46.2, 45.9, 49.1]], [3.0, 2.6, [47.7, 39.0, 38.7, 47.7]], [3.5, 3.1, [34.1, 33.5, 33.2, 34.1]]]
      .map(([L, Lc, [a, b, c, top]]) => ({ L, Lc, Rk: { 2: a, 2.4: b, 2.6: c, top } })),
    depth: depth('sbh300', 40, 'Empfohlene Einbautiefe: bis 4,00 m', 'recommended installation depth: up to 4.00 m'),
  },
  'sbh-600': {
    name: ['SBH Serie 600 Standardbox', 'SBH series 600 standard box'],
    doc: 'sbh600', page: '46–47', maxDepth: 4.0, d: 107, gb: 0.22, struts: 'sbhSpindle',
    base: [{ H: 2.4, hc: 1.5 }, { H: 2.6, hc: 1.5 }],
    top: [1.4],
    // R_k je Länge, gleich für alle Plattenhöhen; Plattendicke 107 mm bis L = 4.00 m, 127 mm ab 4.50 m
    lengths: [[2.0, 1.6, 106.8], [2.5, 2.1, 85.4], [3.0, 2.6, 71.3], [3.5, 3.1, 61.1], [3.7, 3.3, 57.8], [4.0, 3.6, 53.4], [4.5, 4.1, 50.6], [5.0, 4.6, 45.5], [5.5, 5.1, 41.4], [6.0, 5.6, 36.8]]
      .map(([L, Lc, Rk]) => ({ L, Lc, Rk: { all: Rk }, ...(L >= 4.5 ? { d: 127 } : {}) })),
    depth: depth('sbh600', 44, 'Empfohlene Einbautiefe: bis 4,00 m', 'recommended installation depth: up to 4.00 m'),
  },
  'bpg-100': {
    name: ['BPG Leichtbox 100', 'BPG light box 100'],
    doc: 'bpg100', page: '7', maxDepth: 3.0, d: 60, gb: 0.13, struts: 'bpgLight',
    base: [{ H: 1.6, hc: 0.94 }, { H: 2.0, hc: 0.94 }],
    top: [0.6, 1.0],
    lengths: [[2.0, 1.6, 47.8], [2.5, 2.1, 38.3], [3.0, 2.6, 31.9], [3.5, 3.1, 27.3]].map(([L, Lc, Rk]) => ({ L, Lc, Rk: { all: Rk } })),
    depth: depth('bpgList', null, 'Leichtbox 100 | Grabentiefe max. 3,00 m', 'lightweight box 100: trench depth max. 3.00 m'),
  },
  'bpg-300': {
    name: ['BPG Leichtbox 300', 'BPG light box 300'],
    doc: 'bpg300', page: '9', maxDepth: 3.8, d: 60, gb: 0.13, struts: 'bpgSpindle',
    base: [{ H: 2.0, hc: 1.14 }, { H: 2.4, hc: 1.28 }, { H: 2.6, hc: 1.28 }],
    top: [1.4],
    // Grundplatten: zwei R_k („68,0 / 49,3 *“) zu drei RD-Höhen 1.14 / 1.28 / 1.28, ohne ausdrückliche Zuordnung
    // (Fussnote: R_k bezieht sich auf die angegebenen RD-Höhen). Die App nimmt für alle Grundplatten den kleineren Wert.
    lengths: [[2.0, 1.6, 49.3, 68.0], [2.5, 2.1, 39.4, 54.4], [3.0, 2.6, 32.9, 45.4], [3.5, 3.1, 28.2, 34.2]].map(([L, Lc, base, top]) => ({ L, Lc, Rk: { base, top } })),
    rkNote: ['Das Datenblatt nennt für die Grundplatten zwei Werte (der zweite mit *: „bezieht sich auf die angegebenen RD-Höhen“) ohne Zuordnung zu den Plattenhöhen; die App nimmt den kleineren', 'The data sheet gives two values for the base plates (the second with *: “refers to the stated pipe clearance heights”) without assigning them to the plate heights; the app uses the smaller one'],
    depth: depth('bpgList', null, 'Leichtbox 300 | Grabentiefe max. 3,80 m', 'lightweight box 300: trench depth max. 3.80 m'),
  },
  'bpg-600': {
    name: ['BPG Standardbox 600', 'BPG standard box 600'],
    doc: 'bpg600', page: '11', maxDepth: 5.2, d: 107, gb: 0.22, struts: 'bpgSpindle',
    // RD-Höhe 1.30 oder 1.50 mit R_k „76,3 / 65,7 *“: die App nimmt 1.50 m mit dem kleineren R_k
    base: [{ H: 2.4, hc: 1.5 }, { H: 2.6, hc: 1.5 }],
    top: [1.4],
    lengths: [[3.0, 2.6, 65.7], [3.5, 3.1, 56.3], [4.0, 3.6, 49.3]].map(([L, Lc, Rk]) => ({ L, Lc, Rk: { all: Rk } })),
    rkNote: ['Das Datenblatt nennt zwei Werte zu den Rohrdurchlasshöhen 1.30 / 1.50 m; die App nimmt h_c = 1.50 m mit dem kleineren Wert (*)', 'The data sheet gives two values for the pipe clearance heights 1.30 / 1.50 m; the app uses h_c = 1.50 m with the smaller value (*)'],
    depth: depth('bpgList', null, 'Standardbox 600 | Grabentiefe max. 5,20 m', 'standard box 600: trench depth max. 5.20 m'),
  },
  'gigant-alu': {
    name: ['Ischebeck Alu-Leichtverbau GIGANT', 'Ischebeck aluminium light shoring GIGANT'],
    doc: 'bpgAlu', page: '25', maxDepth: 3.0, d: 50, gb: 0.1, struts: 'gigantGiA',
    // Verbaueinheiten B bis E (Bohlen 0.50 m hoch übereinander), Rohrdurchlass 0.75 m. Grabentiefen über 3 m nur mit
    // weiteren Einheiten (Ischebeck S. 6: F bis K, Bohlen ≤ 2 m, Rohrdurchlass 0.50 m) – nicht aufgenommen.
    base: [{ H: 1.5, hc: 0.75 }, { H: 2.0, hc: 0.75 }, { H: 2.5, hc: 0.75 }, { H: 3.0, hc: 0.75 }],
    top: [],
    // R_k und RD-Länge nach dem Datenblatt der Bau Power Group; a: Achsabstand der Kanalstreben (Ischebeck S. 14).
    // R_k passt zu 1.5 · Erddruck nach TBG bei der zulässigen Grabentiefe der Bohle (Ischebeck S. 14: 6 / 4 / 3 m).
    lengths: [[0.91, 0.69, 0.76, 51.0], [1.55, 1.33, 1.4, 51.0], [2.0, 1.78, 1.85, 51.0], [2.55, 2.33, 2.4, 34.5], [3.0, 2.78, 2.85, 26.2]].map(([L, Lc, a, Rk]) => ({ L, Lc, a, Rk: { all: Rk } })),
    depth: depth('bpgAlu', 25, 'Maximale Einbautiefe: 3,00 m', 'maximum installation depth: 3.00 m'),
  },
};

export const BOX_IDS = Object.keys(BOXES);
const near = (a, b) => Math.abs(a - b) < 1e-6;

// Plattenlänge, Grundplatte und Aufsatz eines Systems (null, wenn es sie nicht gibt)
export const boxLength = (sys, L) => sys.lengths.find((x) => near(x.L, L)) || null;
export const boxBase = (sys, H) => sys.base.find((x) => near(x.H, H)) || null;
// R_k einer Platte: all = jede Platte, top = Aufsatzplatte, base = jede Grundplatte, sonst je Höhe H der Grundplatte
export function boxRk(sys, len, H, top = false) {
  const t = len.Rk;
  if (t.all !== undefined) return t.all;
  if (top) return t.top;
  if (t.base !== undefined) return t.base;
  const key = Object.keys(t).find((k) => k !== 'top' && near(Number(k), H));
  return key === undefined ? null : t[key];
}

// Streben, die zur lichten Breite b passen; die stärkste zuerst (bei Überlappung der Bereiche)
export function boxStrutsFor(sys, b) {
  const set = BOX_STRUTS[sys.struts];
  const fits = set.list.filter((s) => b >= s.bc[0] - 1e-9 && b <= s.bc[1] + 1e-9);
  const Fat = (s) => (Array.isArray(s.F) ? Math.min(...s.F) : s.F);
  // Reihenfolge bei Überlappung wie bisher nach der Lage im Längenbereich (kurz ausgefahren vor weit ausgefahren);
  // gezeigt wird der kleinere Tabellenwert
  const rank = (s) => (Array.isArray(s.F) ? s.F[0] + ((s.F[1] - s.F[0]) * (b - s.bc[0])) / (s.bc[1] - s.bc[0]) : s.F || 0);
  return fits.map((s) => ({ ...s, Fzul: s.F === null ? null : Fat(s) })).sort((x, y) => rank(y) - rank(x));
}

// Längenbereiche der Streben eines Systems als Text („0.98–1.26, 1.48–1.76 m“)
export const boxStrutRanges = (sys) => BOX_STRUTS[sys.struts].list.map((s) => `${s.bc[0].toFixed(2)}–${s.bc[1].toFixed(2)}`).join(', ');
