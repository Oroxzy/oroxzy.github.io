// Spundwandprofile für den Profilvorschlag (Spundwand Kap. 8). Läuft ohne DOM.
//
// PROFILES = [{ series, name, W, unit: 'cm³/m', source }], Schlüssel Serie + Name (profileKey).
// W ist das elastische Widerstandsmoment je Meter Wand [cm³/m]. Gleiche Namen kommen in verschiedenen Serien vor
// (Larssen 607 und Larssen 628 bei Hirnböck und bei Hoesch 2023 sind verschiedene Profile) – darum nie nur nach dem
// Namen suchen.
//
// Herkunft (öffentlich zugängliche Herstellerkataloge, keine Kursunterlagen):
// - Larssen, VL, ZZ, ZP, Kanaldielen CR/KD: Hirnböck Stabau 2022, übernommen aus BeamSmith Web
//   (BeaMaxDeluxe web/data/profiles.js; Herleitung dort in docs/profil-daten.md).
//   - Larssen (Hirnböck) gilt je Meter Wand (BeamSmith: per_m_wall; z. B. Larssen 22 = 1260 cm³/m). Der Hinweis der
//     Desktop-App „Larssen-Werte je Einzelbohle“ ist falsch und wird nicht übernommen.
//   - Larssen 628 (Hirnböck, 2775 cm³/m) fehlt in BeamSmith Web, weil BeamSmith ihn mit dem fast gleichen Hoesch-Profil
//     zusammenlegt; der Wert stammt aus BeamSmith data/profile_imports/Hirnboeck_Stabau_2022_profiles.csv (S. 6).
//   - ZP und Kanaldielen führt BeamSmith je Einzelprofil; hier je Meter Wand: W/m = W_Profil / Baubreite b.
//   - Kanaldielen: Hirnböck 2022 druckt in der W-Spalte das Trägheitsmoment I [cm⁴/m]; wie BeamSmith gilt
//     W = I / (h/2) (z. B. KD 750-5: 745 / 4.55 = 163.7 cm³/m). Die Desktop-App rechnet mit der älteren Tabelle
//     (Abweichung höchstens 2.5 %).
// - Hoesch (Z-Profile) und „Larssen Hoesch 2023“: Hoesch Spundwand 2023, übernommen aus BeamSmith Web.
// - AU, PU, GU (Z- und U-Profile) und Kanaldielen RC: ArcelorMittal Commercial RPS, Stahlspundwände 2025
//   (Werte wie in der Desktop-Datei data/Spundwandprofile_Biegemomente.csv, mit dem Katalog identisch).
// Zahl der Profile wie in der Desktop-App: 196 in 10 Serien.

export const PROFILE_UNIT = 'cm³/m';

export const PROFILE_SOURCES = {
  H6: 'Hirnböck Stabau 2022, S. 6',
  H7: 'Hirnböck Stabau 2022, S. 7',
  H8: 'Hirnböck Stabau 2022, S. 8',
  H18: 'Hirnböck Stabau 2022, S. 18 (W = I / (h/2))',
  H21: 'Hirnböck Stabau 2022, S. 21',
  O: 'Hoesch Spundwand 2023',
  A: 'ArcelorMittal Commercial RPS, Stahlspundwände 2025',
};

// Serie → { source (Standard der Serie), rows: [[Name, W cm³/m, Quelle falls abweichend]] }
// Reihenfolge der Serien alphabetisch wie die Tabelle der Desktop-App, innerhalb der Serie wie im Katalog.
// Bei gleichem W gilt beim Vorschlag das zuerst aufgeführte Profil (die übrigen stehen in equal).
const DATA = {
  AU: {
    source: 'A',
    rows: [['AU 14', 1405], ['AU 16', 1600], ['AU 18', 1780], ['AU 20', 2000], ['AU 23', 2270], ['AU 25', 2500]],
  },
  GU: {
    source: 'A',
    rows: [
      ['GU 6N', 625], ['GU 7N', 675], ['GU 7S', 740], ['GU 7HWS', 745], ['GU 8N', 770], ['GU 8S', 820],
      ['GU 10N', 995], ['GU 11N', 1095], ['GU 12N', 1200], ['GU 13N', 1270], ['GU 14N', 1400], ['GU 15N', 1530],
      ['GU 16-400', 1560], ['GU 16N', 1670], ['GU 18-400', 1785], ['GU 18N', 1800], ['GU 20N', 1920],
      ['GU 21N', 2060], ['GU 22N', 2200], ['GU 23N', 2335], ['GU 27N', 2680], ['GU 28N', 2840], ['GU 30N', 3000],
      ['GU 31N', 3065], ['GU 32N', 3200], ['GU 33N', 3340],
    ],
  },
  Hoesch: {
    source: 'O',
    rows: [
      ['HOESCH 1208', 1301], ['HOESCH 1308', 1357], ['HOESCH 1408', 1412], ['HOESCH 1707', 1731],
      ['HOESCH 1807', 1804], ['HOESCH 1907', 1878], ['HOESCH 2007', 1951], ['HOESCH 2407', 2432],
      ['HOESCH 2607', 2606], ['HOESCH 2807', 2779], ['HOESCH 3607', 3600], ['HOESCH 3807', 3800],
      ['HOESCH 4007', 3999], ['HOESCH 4807', 4760], ['HOESCH 5007', 4959], ['HOESCH 5207', 5158],
    ],
  },
  Kanaldiele: {
    source: 'H18',
    rows: [
      ['CR 430', 40], ['CR 435', 45.1], ['CR 440', 52], ['CR 450', 63.3], ['KD 400-5', 84.9], ['KD 400-6', 100],
      ['KD 500-5', 87.8], ['KD 500-6', 103.2], ['KD 600-6', 184.1], ['KD 600-8', 236.8], ['KD 600-9', 263.2],
      ['KD 750-5', 163.7], ['KD 750-6', 194.1], ['KD 750-7', 224.1], ['KD 750-8', 254.7], ['KD 750-9', 283.4],
      ['RC8400', 132, 'A'], ['RC8500', 163, 'A'], ['RC8600', 194, 'A'], ['RC8700', 224, 'A'], ['RC8800', 254, 'A'],
    ],
  },
  Larssen: {
    source: 'H6',
    rows: [
      ['Larssen 22', 1260], ['Larssen 23', 2000], ['Larssen 24', 2500], ['Larssen 25', 3040], ['Larssen 600', 510],
      ['Larssen 601', 745], ['Larssen 602', 830], ['Larssen 603', 1200], ['Larssen 604', 1620],
      ['Larssen 604n', 1600], ['Larssen 605', 2020], ['Larssen 606', 2500], ['Larssen 606n', 2500],
      ['Larssen 607', 3200], ['Larssen 607n', 3200], ['Larssen 628', 2775], ['Larssen 703', 1210],
      ['Larssen 716', 1600], ['Larssen 720', 2000],
    ],
  },
  'Larssen Hoesch 2023': {
    source: 'O',
    rows: [
      ['Larssen 408', 874], ['Larssen 413', 1340], ['Larssen 422', 2270], ['Larssen 607', 754], ['Larssen 608', 810],
      ['Larssen 609', 904], ['Larssen 610', 1037], ['Larssen 611', 1100], ['Larssen 612', 1204],
      ['Larssen 612C', 1269], ['Larssen 613', 1328], ['Larssen 614', 1408], ['Larssen 615', 1540],
      ['Larssen 616', 1605], ['Larssen 617', 1690], ['Larssen 618', 1817], ['Larssen 618C', 1800],
      ['Larssen 619', 1920], ['Larssen 620', 2005], ['Larssen 621 T', 2067], ['Larssen 621C', 2146],
      ['Larssen 622 T', 2206], ['Larssen 623', 2343], ['Larssen 624', 2424], ['Larssen 625', 2512],
      ['Larssen 626', 2660], ['Larssen 627', 2701], ['Larssen 627C', 2700], ['Larssen 628', 2823],
      ['Larssen 630', 2976], ['Larssen 631', 3073], ['Larssen 632', 3200], ['Larssen 633', 3340],
      ['Larssen 723', 2254], ['Larssen 725', 2502],
    ],
  },
  PU: {
    source: 'A',
    rows: [
      ['PU 12', 1200], ['PU 12S', 1260], ['PU 18-1', 1670], ['PU 18', 1800], ['PU 18+1', 1920], ['PU 22-1', 2060],
      ['PU 22', 2200], ['PU 22+1', 2335], ['PU 28-1', 2680], ['PU 28', 2840], ['PU 28+1', 3000], ['PU 32-1', 3065],
      ['PU 32', 3200], ['PU 32+1', 3340],
    ],
  },
  VL: {
    source: 'H7',
    rows: [
      ['VL 601', 744], ['VL 601FP', 745], ['VL 601K', 775], ['VL 602', 842], ['VL 602A', 806], ['VL 602K', 877],
      ['VL 603', 1200], ['VL 603A', 1138], ['VL 603K', 1241], ['VL 603KN', 1230], ['VL 603N', 1273],
      ['VL 603Z', 1300], ['VL 603Z11', 1404], ['VL 604', 1618], ['VL 604A', 1564], ['VL 604K', 1672],
      ['VL 605A', 1821], ['VL 605KN', 2117], ['VL 605N', 2019], ['VL 606A', 2205], ['VL 606AN', 2355],
      ['VL 606N', 2502], ['VL 607', 3211], ['VL 607A', 3006], ['VL 607K', 3365], ['VL 628', 2841],
      ['VL 628-1,5', 2607], ['VL 628A', 2809], ['VL 628AN', 2701], ['VL 628K', 2903],
    ],
  },
  ZP: {
    source: 'H21',
    rows: [
      ['ZP 700-6', 1289], ['ZP 700-7', 1500], ['ZP 700-8', 1709], ['ZP 774-6', 982], ['ZP 774-7', 1142],
      ['ZP 774-8', 1300], ['ZP 809-6', 830], ['ZP 809-7', 965], ['ZP 809-8', 1100],
    ],
  },
  ZZ: {
    source: 'H8',
    rows: [
      ['ZZ12-770', 1252], ['ZZ13-770', 1304], ['ZZ14-770', 1357], ['ZZ17-700', 1735], ['ZZ18-700', 1807],
      ['ZZ19-700', 1880], ['ZZ20-700', 1953], ['ZZ24-700', 2437], ['ZZ26-700', 2601], ['ZZ27-700', 2676],
      ['ZZ28-700', 2764], ['ZZ36-700', 3596], ['ZZ38-700', 3798], ['ZZ40-700', 3999], ['ZZ42-700', 4228],
      ['ZZ44-700', 4436], ['ZZ46-700', 4635], ['ZZ48-700', 4788], ['ZZ50-700', 4973], ['ZZ52-700', 5162],
    ],
  },
};

export const PROFILE_SERIES = Object.keys(DATA);

export const PROFILES = Object.freeze(
  PROFILE_SERIES.flatMap((series) =>
    DATA[series].rows.map(([name, W, source]) =>
      Object.freeze({ series, name, W, unit: PROFILE_UNIT, source: PROFILE_SOURCES[source || DATA[series].source] }),
    ),
  ),
);

export const profileKey = (profile) => `${profile.series}|${profile.name}`;

export function findProfile(series, name) {
  return PROFILES.find((profile) => profile.series === series && profile.name === name) || null;
}
