// Schaler – Spriesse ausser Rohr und Walzprofil (Reihen „KS“, „PROP“ und „HOLZ“ in trench.js).
//
// Kanalstrebe (Reihe KS): typgeprüfte Grabenstrebe mit zwei Spindeln (Rechts- und Linksgewinde) und Stellrohr, für den
// Graben nach DIN 4124. Werte nur aus der frei zugänglichen Aufbau- und Verwendungsanleitung von Schake „Perfekt“
// (Tabelle „Technische Daten“: je Grösse Längenbereich, Gebrauchslast am kurzen und am langen Ende, Gewicht), am
// Textauszug der PDF gegengelesen (14.12.2026). Dieselben Werte nennt der Schake-Katalog „tiefbau 2018“, S. 88–91.
//   Nachweis: N ≤ F_zul (Gebrauchslast, die Sicherheit steckt im Wert). DIN 4124:1981-08, 9.4.4: Bei stählernen
//   Kanalstreben gelten die bei der Prüfung festgestellten Nutzlasten. Zwischen den beiden Enden nennt die Anleitung
//   keine Werte; die Tragfähigkeit fällt mit der Länge eher gekrümmt ab, eine Gerade läge darüber. Die App nimmt darum
//   auf der sicheren Seite den kleineren der beiden Werte für den ganzen Bereich (Entscheid 14.12.2026).
//   Länge L: von Anlagefläche zu Anlagefläche, im Graben L = (b − 2 · h_Longarine) / cos α (trench.js, strutLength).
//
// Deckenstütze (Reihe PROP): Stützen nach EN 1065 sind von den Herstellern nur lotrecht zugelassen. Die App rechnet sie
// nicht, sondern meldet „nicht zugelassen“ mit der Fundstelle – damit sichtbar ist, warum eine Deckenstütze kein
// Spriess ist (Recherche 14.12.2026: Doka, PERI und Hünnebeck verbieten den waagrechten Einsatz ausdrücklich).

// Herstellerunterlagen mit Hersteller, Titel, Art, Stand (Ausgabe: docLabel in catalog.js); Normen, Buch und Online-Hilfe mit
// Name und Stand: Zeichenkette oder [deutsch, englisch]; stand null, wenn das Datum schon im Namen steht (DIN 4124:1981-08)
export const STRUT_DOCS = {
  schake: { by: 'Schake GmbH', title: 'Kanalstreben „Perfekt“ Ø32, Ø48 und Ø60 (DIN 4124, Prüfzeichen TBG-4P 48)', kind: 'auv', stand: '13.05.2020', url: 'https://www.bobbie.de/media/uattachments/260/SCHA20211/SCHAaufbauanleitung_kanalstreben.pdf' },
  din4124: { name: ['DIN 4124:1981-08 Baugruben und Gräben, Abschnitt 9.4.4 (zurückgezogen, frei lesbar bei umwelt-online)', 'DIN 4124:1981-08 Baugruben und Gräben, section 9.4.4 (withdrawn, freely readable at umwelt-online)'], stand: null, url: 'https://umwelt-online.de/recht/bau/din/4124b.htm' },
  dokaZ: { by: 'DIBt', title: 'Doka-Deckenstützen Eurex 20 top und Eurex 30 top', kind: 'approval', id: 'Z-8.311-905', stand: '2023', url: 'https://www.dibt.de/pdf_storage/2023/Z-8.311-905(1.8.311-48!22).pdf' },
  dokaAI: { by: 'Doka', title: 'Doka-Deckenstütze Eurex 20 top 700', kind: 'userInfo', id: '999800801', stand: '09/2025', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999800801_2025_09_online.pdf' },
  peri: { by: 'PERI', title: 'PEP Ergo, PEP 10/20/30 Slab Props', kind: 'auv', stand: null, retrieved: '22.12.2026', url: 'https://peri.pt/dam/jcr:1c2c9f78-d5b7-3aac-982c-d2c0702a1bae/pep-ergo-pep-10-pep-20-pep-30-slab-props-instructions-for-assembly-and-use.pdf' },
  din4124a: { name: ['DIN 4124:1981-08 Baugruben und Gräben, Tabelle 3 (Normverbau; zurückgezogen, frei lesbar bei umwelt-online)', 'DIN 4124:1981-08 Baugruben und Gräben, table 3 (standard shoring; withdrawn, freely readable at umwelt-online)'], stand: null, url: 'https://umwelt-online.de/recht/bau/din/4124a.htm' },
  kit: { name: 'H. J. Blaß, C. Sandhaas: Ingenieurholzbau – Grundlagen der Bemessung, KIT Scientific Publishing, ISBN 978-3-7315-0512-9', stand: ['2016, frei zugänglich', '2016, open access'], url: 'https://publikationen.bibliothek.kit.edu/1000054023/3862874' },
  staad: { name: 'Bentley, STAAD.Pro Help v21, EC5 Timber Design – D5.C.2 Analysis Methodology, D5.C.2.9 Stability check', stand: ['abgerufen 22.12.2026', 'retrieved 22.12.2026'], url: 'https://docs.bentley.com/LiveContent/web/STAAD.Pro%20Help-v21/en/GUID-CDCFB52D-87C5-483B-AC6E-4A884F859BD7.html' },
  huennebeckZ: { by: 'DIBt', title: 'Hünnebeck Baustützen EUROPLUS new', kind: 'approval', id: 'Z-8.311-1007', stand: '2024', url: 'https://www.dibt.de/pdf_storage/2024/Z-8.311-1007(1.8.311-9!22).pdf' },
};

// Schake „Perfekt“: Spindel Ø d [mm], Grösse, L [min, max] in m, F [am kurzen, am langen Ende] in kN (Gebrauchslast),
// Gewicht g in kg, Artikelnummer. Seite 2 der Anleitung (Tabelle „Technische Daten“).
const SCHAKE = [
  [32, 'Gr. 1', 0.5, 0.8, 39.9, 37.2, 5.2, '20211'],
  [32, 'Gr. 1a', 0.6, 0.9, 39.9, 34.1, 5.5, '20212'],
  [32, 'Gr. 2', 0.8, 1.1, 39.5, 29.4, 6.2, '20213'],
  [32, 'Gr. 3', 1.1, 1.4, 37.7, 29.3, 7.0, '20214'],
  [32, 'Gr. 4', 1.4, 1.7, 31.7, 26.5, 8.0, '20215'],
  [48, 'Gr. 1', 0.7, 1.17, 65.5, 61.1, 8.0, '20231'],
  [48, 'Gr. 2', 0.9, 1.5, 65.5, 59.9, 10.0, '20232'],
  [48, 'Gr. 3', 1.2, 2.1, 60.1, 51.7, 13.0, '20233'],
  [60, 'Gr. 1', 0.9, 1.5, 100.0, 100.0, 17.0, '20241'],
  [60, 'Gr. 2', 1.4, 2.0, 100.0, 96.9, 20.0, '20242'],
  [60, 'Gr. 3', 1.9, 2.5, 98.8, 83.9, 23.0, '20243'],
  [60, 'Gr. 4', 2.4, 3.0, 80.8, 75.3, 26.0, '20244'],
];
export const CHANNEL_STRUTS = SCHAKE.map(([d, size, lo, hi, f1, f2, g, art]) => ({
  name: `Perfekt Ø${d} ${size}`, d, size, L: [lo, hi], F: [f1, f2], Fzul: Math.min(f1, f2), g, art, doc: 'schake', page: 2,
}));
export const CHANNEL_RANGE = [Math.min(...CHANNEL_STRUTS.map((s) => s.L[0])), Math.max(...CHANNEL_STRUTS.map((s) => s.L[1]))];

// Durchmesser für die Skizze (nicht in der Anleitung): Stellrohr etwa 1.3 × Spindel (Annahme der App)
export const channelTubeD = (s) => Math.round(s.d * 1.3);

export const channelStrut = (name) => CHANNEL_STRUTS.find((s) => s.name === name) || null;
export const channelFits = (s, L) => L >= s.L[0] - 1e-9 && L <= s.L[1] + 1e-9;
// Grössen, die bei der Länge L passen: die mit der grössten zulässigen Kraft zuerst, bei gleicher die leichtere
export const channelsFor = (L) => CHANNEL_STRUTS.filter((s) => channelFits(s, L)).sort((a, b) => b.Fzul - a.Fzul || a.g - b.g);
export const channelRangeText = (s) => `${s.L[0].toFixed(2)}–${s.L[1].toFixed(2)} m`;

// Deckenstützen nach EN 1065: Fundstelle, die den waagrechten Einsatz ausschliesst – Zitat in der Sprache des Dokuments
// (lang) und übersetzt (de bzw. en), dazu Seite
const VERT = { text: 'lotrecht stehend unter lotrechten Lasten', lang: 'de', en: 'standing vertically under vertical loads' };
export const SLAB_PROPS = [
  { name: 'Doka Eurex 20 top', doc: 'dokaZ', page: 3, quote: VERT, also: { doc: 'dokaAI', page: 14, quote: { text: 'Nur lotrechter Einsatz gestattet', lang: 'de', en: 'only vertical use permitted' } } },
  { name: 'Doka Eurex 30 top', doc: 'dokaZ', page: 3, quote: VERT },
  { name: 'PERI PEP Ergo', doc: 'peri', page: 8, quote: { text: 'not suitable for a planned transfer of horizontal loads', lang: 'en', de: 'für eine planmässige Übertragung waagrechter Lasten nicht geeignet' } },
  { name: 'Hünnebeck Europlus new', doc: 'huennebeckZ', page: 3, quote: VERT },
];
export const slabProp = (name) => SLAB_PROPS.find((p) => p.name === name) || null;
// Aussenrohr für die Skizze (Annahme der App, typische Deckenstütze)
export const PROP_TUBE_D = 60;

// ---------- Holzspriess (Reihe HOLZ, Phase 2, 14.12.2026) ----------
// Rundholz und Kantholz aus Nadelholz C24. Rundholz wie Vollholz C24 gerechnet (ohne Erhöhung für Rundholz – sichere
// Seite), d = kleinster Durchmesser (Zopf). Knicknachweis nach EN 1995-1-1, 6.3.2 (Ersatzstab, Gl. 6.21–6.29):
//   λ_rel = λ / π · √(f_c,0,k / E_0,05), k = 0.5 · (1 + β_c · (λ_rel − 0.3) + λ_rel²), k_c = 1 / (k + √(k² − λ_rel²)),
//   β_c = 0.2 (Vollholz), N_Rd = k_c · f_c,0,d · A mit f_c,0,d = k_mod · f_c,0,k / γ_M.
// Werte aus dem frei zugänglichen Lehrbuch Blaß/Sandhaas (KIT 2016), am Textauszug der PDF gegengelesen (14.12.2026):
//   Tab. B6-2 (EN 338, Nadelholz C24): f_c,0,k = 21 N/mm², f_m,k = 24 N/mm² (Biegung, Eigengewicht des Spriesses),
//   E_0,05 = 7.4 kN/mm², ρ_mean = 420 kg/m³
//   Tab. C1-3: γ_M = 1.3 (Holz); Tab. C1-4: k_mod = 0.65 für Vollholz in Nutzungsklasse 3 (im Graben feucht) und
//   Lasteinwirkungsdauer „mittel“ (1 Woche bis 6 Monate); Abschnitt D2: β_c = 0.2 für Vollholz.
//   Formeln λ_rel, k, k_c und β_c = 0.2 auch in der STAAD.Pro-Hilfe (EC5, D5.C.2.9).
// Kontrolle: DIN 4124:1981, Tab. 3 (Normverbau), Rundholzsteifen Ø10 cm: Knicklänge s_k und zulässige Steifenkraft P.
export const TIMBER = { grade: 'C24', fc0k: 21, fmk: 24, E005: 7400, rhoMean: 420, kmod: 0.65, gammaM: 1.3, betaC: 0.2 };
const ROUND_CM = [10, 12, 14, 16, 18, 20];
const SQUARE_CM = [10, 12, 14, 16, 20];
// A [mm²], i [mm] (kleinster Trägheitsradius), g [kg/m] mit ρ_mean
export const TIMBER_STRUTS = [
  ...ROUND_CM.map((c) => ({ name: `Rundholz Ø${c}`, shape: 'round', d: c * 10, A: (Math.PI * (c * 10) ** 2) / 4, i: (c * 10) / 4 })),
  ...SQUARE_CM.map((c) => ({ name: `Kantholz ${c}/${c}`, shape: 'square', b: c * 10, A: (c * 10) ** 2, i: (c * 10) / Math.sqrt(12) })),
].map((x) => ({ ...x, g: (x.A / 1e6) * TIMBER.rhoMean }));
export const timberStrut = (name) => TIMBER_STRUTS.find((x) => x.name === name) || null;
// Knickwiderstand N_Rd [kN] bei der Knicklänge Lk [m]
export function timberResistance(name, Lk) {
  const s = timberStrut(name);
  if (!s) return null;
  const T = TIMBER;
  const lambda = (Lk * 1000) / s.i;
  const lamRel = (lambda / Math.PI) * Math.sqrt(T.fc0k / T.E005);
  const k = 0.5 * (1 + T.betaC * (lamRel - 0.3) + lamRel ** 2);
  const kc = lamRel <= 0.3 ? 1 : Math.min(1, 1 / (k + Math.sqrt(k * k - lamRel * lamRel)));
  const fc0d = (T.kmod * T.fc0k) / T.gammaM;
  return { kind: 'timber', name, s, A: s.A, i: s.i, g: s.g, Lk, lambda, lamRel, k, kc, fc0d, NRd: (kc * fc0d * s.A) / 1000, unsupported: '' };
}
// DIN 4124:1981, Tab. 3, Zeilen 7 und 8: Rundholzsteife Ø10 cm, grösste Knicklänge s_k [m] und Steifenkraft P [kN]
export const DIN4124_ROUND10 = [[1.65, 31], [1.55, 34], [1.5, 37], [1.45, 40], [1.35, 43]];
