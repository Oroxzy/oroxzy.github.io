// Seitenangaben für abgelesene Tabellenwerte im Lösungsweg (StatiCulator Web, BeamSmith Web),
// so wie die Musterlösungen der Bauschule zitieren: „C4/21 S. 39“, „C5/05 S. 24“, „HBT S. 52“.
// Reine Daten und kleine reine Funktionen, keine Imports.
//
// Grundsatz: lieber keine Seite als eine falsche. Jede Funktion gibt null zurück, wenn die Seite
// nicht belegt ist. Rückgabe sonst: { book: 'C4' | 'C5' | 'HBT', page: '39', what: 'HEB, S235, Knicken um y' }
// (page ist immer ein String, z. B. '38/39' oder '23 ff'). formatSource() macht daraus „C4/21 S. 39“.
//
// Geprüft (Nov. 2026) gegen:
//   C4: Auszug data/profile_table_pages/C4_21_6_relevante_Tabellenseiten.pdf (gedruckte S. 24–62 ohne S. 44,
//       S. 116–134 ohne S. 125), alle 1680 Reihen aus web/data/c4.js per Zahlenabgleich, Stichproben im Bild.
//   C5: SZS C5, Ausgabe 2005 (2. Auflage, Nachdruck 2007; gedruckte Seite = PDF-Seite), alle Profile der
//       beiden profiles.js gegen die Tabellen „Statische Werte“ und „Querschnittswiderstände“.
//   HBT: Musterlösungen und Skripte von M. Häfeli (Holzbautabellen HBT 1, Lignum 2021).

export const BOOKS = {
  C4: { short: 'C4/21', title: 'SZS C4/21, Bemessungstafeln (Stahlbau Zentrum Schweiz, Ausgabe 2021)' },
  C5: { short: 'C5/05', title: 'SZS C5/05, Konstruktionstabellen (Stahlbau Zentrum Schweiz, Ausgabe 2005)' },
  HBT: { short: 'HBT', title: 'Holzbautabellen HBT 1, Lignum 2021' },
};

// „C4/21 S. 38/39“, „HBT S. 23 ff“; null bleibt null
export function formatSource(ref) {
  if (!ref || !BOOKS[ref.book]) return null;
  return `${BOOKS[ref.book].short} S. ${ref.page}`;
}

// ---------------------------------------------------------------------------------------------
// C4/21: Knickwiderstände N_K,Rd
// ---------------------------------------------------------------------------------------------

// I- und H-Profile: jede Tabelle ist eine Doppelseite (links gerade, rechts ungerade Seite), oben Knicken
// um y, unten um z. Links stehen die kurzen Knicklängen, rechts die langen; die Grenze ist je Familie
// und Achse gleich für alle Güten (aus den Spaltenköpfen jeder Seite und dem Zahlenabgleich):
//   IPE:      y bis 5.5 m links, ab 6.0 m rechts;  z bis 3.2 m links, ab 3.4 m rechts
//   HEA/B/M:  y bis 4.0 m links, ab 4.5 m rechts;  z bis 3.4 m links, ab 3.6 m rechts
// max = längste Knicklänge der Tabelle. Zwischen den beiden Spalten an der Grenze interpoliert die App
// mit Werten von beiden Seiten, dann lautet die Angabe „links/rechts“ (z. B. '38/39').
// HEA S460: S. 44 (kurze Knicklängen) fehlt im Auszug und konnte nicht geprüft werden (sehr
// wahrscheinlich S. 44, nach dem Muster aller anderen Tabellen) – darum dort null.
const C4_I = {
  IPE: { y: { leftMax: 5.5, rightMin: 6.0, max: 15 }, z: { leftMax: 3.2, rightMin: 3.4, max: 7 },
    pages: { S235: ['24', '25'], S355: ['28', '29'], S460: ['32', '33'] } },
  HEA: { y: { leftMax: 4.0, rightMin: 4.5, max: 15 }, z: { leftMax: 3.4, rightMin: 3.6, max: 9 },
    pages: { S235: ['36', '37'], S355: ['40', '41'], S460: [null, '45'] } },
  HEB: { y: { leftMax: 4.0, rightMin: 4.5, max: 15 }, z: { leftMax: 3.4, rightMin: 3.6, max: 9 },
    pages: { S235: ['38', '39'], S355: ['42', '43'], S460: ['46', '47'] } },
  HEM: { y: { leftMax: 4.0, rightMin: 4.5, max: 15 }, z: { leftMax: 3.4, rightMin: 3.6, max: 9 },
    pages: { S235: ['48', '49'], S355: ['50', '51'], S460: ['56', '57'] } },
};

// Hohlprofile (nur S355 und S460 in C4): eine Seite je Profil, die Knicklänge spielt keine Rolle.
// RRW (warmgefertigt): kleine Profile (Knicklängen 0–8 m) und grosse Profile (0–15 m) auf zwei Seiten:
//   quadratisch h 40–140 erste, h 150–400 zweite Seite; rechteckig h 50–180 erste, h 200–500 zweite Seite.
//   Quadratische Rohre haben eine Tabelle für beide Achsen, rechteckige je eine für y und z.
// RRK (kaltgefertigt): alle Grössen einer Tabelle auf einer Seite.
// (S. 125 fehlt im Auszug, wird aber von keinem Profil der Apps gebraucht.)
const C4_RRW = {
  S355: { quadr: ['116', '117'], y: ['118', '119'], z: ['120', '121'] },
  S460: { quadr: ['126', '127'], y: ['128', '129'], z: ['130', '131'] },
};
const C4_RRW_H = { quadr: [[40, 140], [150, 400]], recht: [[50, 180], [200, 500]] }; // h-Bereiche je Seite in mm
const C4_RRW_MAX = [8, 15]; // längste Knicklänge auf der ersten / zweiten Seite
const C4_RRK = {
  S355: { quadr: '122', y: '123', z: '124' },
  S460: { quadr: '132', y: '133', z: '134' },
};
const C4_RRK_MAX = 15;

// Abmessungen aus dem Profilnamen: 'RRW 140x10' / 'RRW 140x140x10' / 'RRW 180×100×10' / 'RRK 100X50X3'
// → { h, b, t, square } oder null
export function hollowDims(name) {
  const m = String(name || '').trim().match(/^[A-Za-z]*\s*([\d.,]+(?:\s*[x×X*]\s*[\d.,]+){1,2})\s*$/);
  if (!m) return null;
  const d = m[1].split(/\s*[x×X*]\s*/).map((s) => Number(s.replace(',', '.')));
  if (d.some((v) => !(v > 0))) return null;
  const [h, b, t] = d.length === 2 ? [d[0], d[0], d[1]] : d;
  return { h, b, t, square: h === b };
}

const normFamily = (f) => {
  const s = String(f || '').trim().toUpperCase();
  return s === 'UNP' ? 'UPN' : s;
};
const normGrade = (g) => String(g || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 4);
const normAxis = (a) => String(a || '').trim().toLowerCase();

// C4: Seite je Tabelle. family wie in profiles.js, grade 'S235'/'S355'/'S460', axis 'y'/'z', lk in m,
// name = Profilname (nur für RRW/RRK nötig). Nur aufrufen, wenn der Wert wirklich aus der C4-Tabelle
// stammt (c4Lookup-Status 'found'); für Profile ohne C4-Reihe gilt die Formel, nicht das Buch.
export function c4Page(family, grade, axis, lk, name) {
  const fam = normFamily(family);
  const g = normGrade(grade);
  const ax = normAxis(axis);
  const L = Number(lk);
  if (!Number.isFinite(L) || L < 0 || (ax !== 'y' && ax !== 'z')) return null;
  const eps = 1e-9;

  const table = C4_I[fam];
  if (table) {
    const pages = table.pages[g];
    const lim = table[ax];
    if (!pages || L > lim.max + eps) return null;
    let page;
    if (L <= lim.leftMax + eps) page = pages[0];
    else if (L >= lim.rightMin - eps) page = pages[1];
    else page = pages[0] && pages[1] ? `${pages[0]}/${pages[1]}` : null;
    return page ? { book: 'C4', page, what: `${fam}, ${g}, Knicken um ${ax}` } : null;
  }

  if (fam === 'RRW' || fam === 'RRK') {
    const d = hollowDims(name);
    if (!d) return null;
    const shape = d.square ? 'quadratisch' : 'rechteckig';
    const what = d.square ? `${fam} ${shape}, ${g}` : `${fam} ${shape}, ${g}, Knicken um ${ax}`;
    if (fam === 'RRK') {
      const set = C4_RRK[g];
      if (!set || L > C4_RRK_MAX + eps) return null;
      return { book: 'C4', page: d.square ? set.quadr : set[ax], what };
    }
    const set = C4_RRW[g];
    if (!set) return null;
    const ranges = C4_RRW_H[d.square ? 'quadr' : 'recht'];
    const i = ranges.findIndex(([lo, hi]) => d.h >= lo && d.h <= hi);
    if (i < 0 || L > C4_RRW_MAX[i] + eps) return null;
    return { book: 'C4', page: (d.square ? set.quadr : set[ax])[i], what };
  }
  return null; // UPE, UPN, ROR …: keine Tabelle in den Apps
}

// ---------------------------------------------------------------------------------------------
// C5/05: Querschnittswerte und Querschnittswiderstände
// ---------------------------------------------------------------------------------------------

// Querschnittswerte (A, I, W_el, W_pl, i) – Tabelle „Statische Werte“; die Abmessungen (h, b, t_w, t_f, r)
// stehen auf der gegenüberliegenden Seite (jeweils +1), wurden aber nicht abgeglichen.
// Alle Profile beider Apps stimmen bis auf Rundung (Ausnahmen siehe C5_APP_ABWEICHUNGEN).
const C5_SECTION = { IPE: '26', UPN: '30', UPE: '32', HEA: '34', HEB: '36', HEM: '38' };

// Querschnittswiderstände N_Rd, V_Rd, M_y,Rd, M_z,Rd (γM1 = 1.05) nur für S235 und S355, beide Güten auf
// derselben Seite. Für UPE, UPN, RRW, RRK enthält C5/05 keine Rd-Tabelle.
// Gilt für den plastischen Widerstand (W_pl); rechnet die App elastisch, passt die Seite nicht.
const C5_RD = { IPE: '24', HEA: '24', HEB: '25', HEM: '25' };

// Rd-Werte, die in C5/05 anders stehen als die App rechnet → dort keine Seite
const C5_RD_AUSNAHMEN = {
  'HEA 260|S355': 'C5 rechnet elastisch (Querschnittsklasse 3): M_y,Rd 297,9 / M_z,Rd 95,3 kNm statt plastisch 311 / 145',
  'HEA 280|S355': 'C5 rechnet elastisch (Querschnittsklasse 3): M_y,Rd 358,4 / M_z,Rd 115,0 kNm statt plastisch 376 / 175',
  'HEA 300|S355': 'C5 rechnet elastisch (Querschnittsklasse 3): M_y,Rd 446,3 / M_z,Rd 142,3 kNm statt plastisch 468 / 217',
  'HEA 180|S235': 'C5 druckt M_y,Rd = 72,2 kNm; aus W_pl,y = 325·10³ mm³ (C5 S. 34) folgen 72,7 kNm (S355-Wert 109,8 passt)',
};

// IPE 750: C5/05 führt 750×137 statt 750×134; 750×147/173/196 weichen in A, I_y, W bis 0.7 % ab → keine Seite.
const C5_OHNE = { IPE: /^IPE\s*750/i };

// Hohlprofile: nur die hier aufgeführten Profile stehen in C5/05 und stimmen mit den App-Werten bis auf
// Rundung überein (RRW 212 von 557, RRK 107 von 190). Schreibweise h×b×t in mm, quadratisch h×t.
// RRK 300×200×12.5 steht in C5 (S. 59), weicht aber −1.2 … −2.4 % ab und fehlt darum.
const C5_HOLLOW = {
  RRW: {
    '60': '40x3.2 40x4 40x5 50x3.2 50x4 50x5 50x6.3 60x3.2 60x4 60x5 60x6.3 60x8 70x3.6 70x4 70x5 70x6.3 70x8 80x3.6 80x4.5 80x5 80x5.6 80x6.3 80x7.1 80x8 90x3.6 90x5 90x5.6 90x6.3 90x7.1 90x8 100x4 100x5 100x6.3 100x8 100x10 110x4 110x5 110x6.3 110x8 120x4.5 120x5 120x6.3 120x8 120x10 120x12.5 140x5 140x5.6 140x6.3 140x7.1 140x8 140x8.8 140x10 140x12.5',
    '61': '150x6.3 150x8 150x10 150x12.5 150x16 160x6.3 160x8 160x10 160x12.5 160x16 180x6.3 180x8 180x8.8 180x10 180x12.5 180x16 200x6.3 200x8 200x10 200x12.5 200x16 220x6.3 220x8 220x10 220x12.5 250x6.3 250x7.1 250x8 250x10 250x12.5 250x16 260x7.1 260x8.8 260x11 260x14.2 300x6.3 300x8 300x10 300x12.5 300x16 350x8 350x10 350x12.5 350x16 400x10 400x12.5 400x16',
    '62': '50x30x3.2 50x30x4 50x30x5 60x40x4 60x40x5 60x40x6.3 70x40x4 80x40x3.2 80x40x4 80x40x5 80x40x6.3 80x40x8 90x50x3.2 90x50x3.6 90x50x4 90x50x5 90x50x6.3 90x50x8 100x50x4 100x50x4.5 100x50x5 100x50x6.3 100x50x8 100x60x3.6 100x60x4.5 100x60x5 100x60x6.3 100x60x8 110x60x3.6 110x60x4.5 110x60x7.1 120x60x3.6 120x60x4 120x60x4.5 120x60x5 120x60x6.3 120x60x8 120x60x10 120x80x5 120x80x6.3 120x80x8 120x80x10 140x70x4 140x70x5 140x70x6.3 140x70x7.1 140x80x4 140x80x5 140x80x6.3 140x80x8 140x80x10',
    '63': '150x100x5 150x100x6.3 150x100x8 150x100x10 150x100x12.5 160x80x5 160x80x6.3 160x80x8 160x80x10 160x80x12.5 160x90x5.6 160x90x7.1 160x90x10 180x100x5.6 180x100x7.1 180x100x10 200x100x6.3 200x100x8 200x100x10 200x100x12.5 200x100x16 200x100x17.5 200x120x6.3 200x120x8 200x120x10 200x120x12.5 220x120x6.3 220x120x8 220x120x10 220x120x12.5 220x120x17.5 250x150x6.3 250x150x8 250x150x10 250x150x12.5 250x150x16 260x140x6.3 260x140x8 260x140x10 260x140x12.5 260x180x6.3 260x180x8 260x180x10 260x180x12.5 300x200x8 300x200x10 300x200x12.5 300x200x16 300x200x17.5 400x200x7.1 400x200x8 400x200x10 400x200x12.5 400x200x16 450x250x8 450x250x10 450x250x12.5 450x250x16 500x300x10 500x300x12.5 500x300x16',
  },
  RRK: {
    '58': '40x3 40x4 50x3 50x4 50x5 60x3 60x4 70x4 70x5 80x4 80x5 80x6 90x4 90x5 100x3 100x4 100x5 100x6 100x8 100x10 120x3 120x4 120x5 120x6 120x8 120x10 140x5 140x6 140x8 140x10 150x4 150x5 150x6 150x8 150x10 160x4 160x5 160x6 160x8 160x10 180x6 180x8 180x10 200x5 200x6 200x8 200x10 220x6 220x8 250x6 250x8 250x10 300x10 300x12.5',
    '59': '50x30x4 60x40x3 80x40x3 80x40x5 80x60x3 80x60x5 90x50x3 90x50x5 100x40x3 100x40x4 100x50x3 100x50x6 100x60x3 100x60x4 100x60x6 100x80x4 100x80x6 120x60x3 120x60x4 120x60x6 120x80x4 120x80x5 120x80x8 140x60x5 140x70x4 140x80x4 140x80x6 150x100x3 150x100x4 150x100x6 150x100x8 150x100x10 160x80x4 160x80x5 160x80x8 160x80x10 160x90x6 180x100x10 200x80x4 200x100x4 200x100x5 200x100x6 200x100x8 200x100x10 250x150x6 250x150x8 250x150x10 300x100x5 300x100x6 300x100x8 300x200x6 300x200x8 300x200x10',
  },
};

// Bekannte Abweichungen der App-Daten von C5/05 über die Rundung hinaus (nur zur Information; die
// Seitenangabe bleibt, weil die andere App bzw. das Buch den richtigen Wert hat – Daten korrigieren):
export const C5_APP_ABWEICHUNGEN = {
  BeamSmith: [
    'IPE 80 I_z 0.0842·10⁶ statt 0.085·10⁶ mm⁴ (−0.9 %)', 'IPE 140 I_z −0.6 %', 'IPE 160 I_z −0.4 %',
    'IPE 200 I_z 1.430 statt 1.42·10⁶ (+0.7 %)', 'IPE 240 I_z −0.4 %', 'IPE 270 I_z −0.3 %',
    'IPE 500 I_z 21.55 statt 21.4·10⁶ (+0.7 %)', 'IPE 550 I_z 26.54 statt 26.7·10⁶ (−0.6 %)',
    'HEB 280 I_z 66.05 statt 65.9·10⁶ mm⁴ (+0.2 %)',
  ],
  StatiCulator: [
    'HEB 220 W_pl,z 395.9 statt 394 cm³ (+0.5 %)',
    'HEM 500 W_pl,z 1940 statt 1930 cm³ (+0.5 %)',
  ],
};

function c5Name(fam, name) {
  const m = String(name || '').trim().toUpperCase().match(/^[A-Z]+\s*(\d+)$/);
  return m ? `${fam} ${m[1]}` : null;
}

// C5: kind 'section' (Querschnittswerte) oder 'resistance' (Querschnittswiderstände).
// name (Profilname wie in profiles.js) ist für RRW/RRK Pflicht und filtert sonst Profile, die in C5/05
// fehlen oder abweichen; grade ('S235'/'S355'/…) ist für 'resistance' empfohlen (S460 → null).
export function c5Page(family, kind, name, grade) {
  const fam = normFamily(family);
  if (name && C5_OHNE[fam] && C5_OHNE[fam].test(String(name).trim())) return null;
  if (kind === 'section') {
    if (C5_SECTION[fam]) return { book: 'C5', page: C5_SECTION[fam], what: `${fam}, Querschnittswerte` };
    if (fam === 'RRW' || fam === 'RRK') {
      const d = hollowDims(name);
      if (!d) return null;
      const key = d.square ? `${d.h}x${d.t}` : `${d.h}x${d.b}x${d.t}`;
      for (const [page, list] of Object.entries(C5_HOLLOW[fam])) {
        if (list.split(' ').includes(key)) {
          return { book: 'C5', page, what: `${fam} ${d.square ? 'quadratisch' : 'rechteckig'}, Querschnittswerte` };
        }
      }
    }
    return null;
  }
  if (kind === 'resistance') {
    const page = C5_RD[fam];
    if (!page) return null;
    const g = grade ? normGrade(grade) : '';
    if (g && g !== 'S235' && g !== 'S355') return null;
    if (g && name && C5_RD_AUSNAHMEN[`${c5Name(fam, name)}|${g}`]) return null;
    return { book: 'C5', page, what: `${fam}, Querschnittswiderstände ${g || 'S235/S355'}` };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// HBT (Holzbautabellen HBT 1, Lignum 2021)
// ---------------------------------------------------------------------------------------------
// Belegt in den Unterlagen von M. Häfeli:
//   'kc'        S. 52  Knickbeiwert k_c (C24 und BSH) – Lö Kap. 3 Knicken Holz, Kap3-Skript, LA-4
//   'roundwood' S. 54  Vorbemessung Rundholz – Lö Kap. 3 Knicken Holz
//   'strength'  S. 23 ff  Bemessungswerte f_m,d und f_v,d für BSH GL24h – Skript 2.4 (Fassung 2024-08-12),
//               handschriftlich „Annahme / HBT-2021; S. 23 ff“; nur für Brettschichtholz (grade 'GL…'),
//               für Vollholz C24 steht nirgends eine Seite.
// Ohne Beleg (→ null): f_c,0,d, f_c,90,d, η_w, E-Modul und alles andere.
const HBT = {
  kc: { page: '52', what: 'Knickbeiwert k_c' },
  roundwood: { page: '54', what: 'Vorbemessung Rundholz' },
};

export function hbtPage(topic, grade) {
  const t = String(topic || '').trim();
  if (HBT[t]) return { book: 'HBT', ...HBT[t] };
  if (t === 'strength' && /^GL/i.test(String(grade || '').trim())) {
    return { book: 'HBT', page: '23 ff', what: 'Bemessungswerte der Festigkeiten, Brettschichtholz' };
  }
  return null;
}
