// Schaler – Spriesse mit Last aus der Herstellerprüfung statt aus Profilwerten (Reihen „KS“ und „PROP“ in trench.js).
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

export const STRUT_DOCS = {
  schake: { name: 'Schake GmbH, Kanalstreben „Perfekt“ Ø32, Ø48 und Ø60 – Aufbau- und Verwendungsanleitung (DIN 4124, Prüfzeichen TBG-4P)', stand: '13.05.2020', url: 'https://www.bobbie.de/media/uattachments/260/SCHA20211/SCHAaufbauanleitung_kanalstreben.pdf' },
  din4124: { name: 'DIN 4124:1981-08 Baugruben und Gräben, Abschnitt 9.4.4 (zurückgezogen, frei lesbar bei umwelt-online)', stand: '1981', url: 'https://umwelt-online.de/recht/bau/din/4124b.htm' },
  dokaZ: { name: 'DIBt, allgemeine bauaufsichtliche Zulassung Z-8.311-905, Doka-Deckenstützen Eurex 20 top und Eurex 30 top', stand: '2023', url: 'https://www.dibt.de/pdf_storage/2023/Z-8.311-905(1.8.311-48!22).pdf' },
  dokaAI: { name: 'Doka, Anwenderinformation Doka-Deckenstütze Eurex 20 top 700 (999800801)', stand: '09/2025', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999800801_2025_09_online.pdf' },
  peri: { name: 'PERI, PEP Ergo, PEP 10/20/30 Slab Props – Instructions for Assembly and Use', stand: 'abgerufen 12/2026', url: 'https://peri.pt/dam/jcr:1c2c9f78-d5b7-3aac-982c-d2c0702a1bae/pep-ergo-pep-10-pep-20-pep-30-slab-props-instructions-for-assembly-and-use.pdf' },
  huennebeckZ: { name: 'DIBt, allgemeine bauaufsichtliche Zulassung Z-8.311-1007, Hünnebeck Baustützen EUROPLUS new', stand: '2024', url: 'https://www.dibt.de/pdf_storage/2024/Z-8.311-1007(1.8.311-9!22).pdf' },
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
