// Schaler – Herstellerkatalog: Ankerstäbe, Holzschalungsträger, Gurte (Longarinen) aus Walzprofilen, Stützböcke und
// Dübel für die Verankerung in Fels, Bestand oder Bodenplatte. Nur Werte aus frei zugänglichen Herstellerunterlagen;
// jede Zeile nennt ihre Unterlage (doc) mit Stand und Seite. Herstellerunterlagen und Typenstatik gehen immer vor.
//
// „zul“ = zulässige Last (Gebrauchslast) wie in den Unterlagen. Bemessungswert = 1.5 · zul: Doka rechnet so aus den
// zulässigen Werten zurück (γ_F = 1.5, Top 50 CH, Abschnitt Eurocode), PERI ermittelt die zulässigen Werte des VT 20 mit γ_F = 1.5.
import { L } from './i18n.js';
import { profileRecord, rolledNames } from '../shared/steel-sections.js';

// Texte im Katalog: Zeichenkette oder [deutsch, englisch]
export const nm = (text) => (Array.isArray(text) ? L(text[0], text[1]) : text);

// Unterlagen: Name, Stand, Adresse. Erscheinen in der Quellenliste der App.
export const DOCS = {
  dywidag: { name: 'DYWIDAG FormTies, Schalungsankersysteme (Broschüre)', stand: '05/2026', url: 'https://concrete.dywidag.com/de/dateien/dywidag-formties-brochure' },
  dokaTop50: { name: 'Doka Anwenderinformation Trägerschalung Top 50 CH (999813801)', stand: '03/2022', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999813801_2022_03_online.pdf' },
  dokaBeams: { name: 'Doka User Information Timber formwork beams (999791002)', stand: '12/2024', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999791002_2024_12_online.pdf' },
  periVT20: { name: 'PERI VT 20 Alpha 3S Träger, Datenblatt', stand: ['ohne Datum, abgerufen 12/2026', 'undated, retrieved 12/2026'], url: 'https://shop.peri.de/media/51/af/9d/1747230308/VT%2020%20Alpha%203S%20Trger%20Datenblatt.pdf' },
  dokaVariabel: { name: 'Doka Anwenderinformation Abstützbock Variabel (999814001)', stand: '11/2019', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999814001_2019_11_online.pdf' },
  dokaUniversal: { name: 'Doka Information à l’attention de l’utilisateur Ferme d’appui Universal (999814103)', stand: '04/2020', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999814103_2020_04_online.pdf' },
  dokaAL: { name: 'Doka Anwenderinformation Abstützbock AL (999816201)', stand: '10/2022', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999816201_2022_10_online.pdf' },
  periTies: { name: 'PERI Tie Technology DK, SK (Brochure)', stand: '04/2019', url: 'https://www.peri.sg/dam/jcr:87113083-19c6-4dfd-8b90-559bc0d62e7c/brochure_tie-technology-dk-sk_v2019-04.pdf' },
  periGT24: { name: 'PERI VARIO GT 24 (Brochure)', stand: '11/2017', url: 'https://peri.sg/dam/jcr:2b7d0dd2-3f87-399c-86fc-3f753d96e051/vario-gt-24.pdf' },
  periGT24old: { name: 'PERI Poutrelle GT 24 (brochure, Zulassung Z-9.1-157)', stand: ['ohne Datum, um 2005', 'undated, about 2005'], url: 'https://polyvert.iutrs.unistra.fr/wp-content/uploads/GT_24_Formwork_Girder_FRA_fr.pdf' },
  periSB: { name: 'PERI Stützbock SB (Broschüre)', stand: '09/2018', url: 'https://www.peri.at/dam/jcr:149b4872-6611-4b12-ad6b-594dbe05cf3d/sb-st%C3%BCtzbock.pdf' },
  periSBauv: { name: 'PERI SB Brace Frame, Instructions for Assembly and Use – standard configuration', stand: 'Version 2.0', url: 'https://www.peri.ltd.uk/.rest/downloads/80463' },
  hbSB: { name: 'Hünnebeck Stützböcke, Aufbau- und Verwendungsanleitung', stand: '02/2019', url: 'https://products.huennebeck.com/fileadmin/redakteur/bilder/produkte/wall_formwork/Support_frames/DE_stuetzboecke_aufbauanleitung.pdf' },
  hbH20: { name: 'Hünnebeck H 20 Grossflächenschalung, Aufbau- und Verwendungsanleitung', stand: '12/2018', url: 'https://products.huennebeck.com/fileadmin/redakteur/bilder/produkte/wall_formwork/H_20_wall_formwork/DE_H20_aufbauanleitung.pdf' },
  ulmaBeams: { name: 'ULMA Beams and Plywood (Katalog 10J092ENM)', stand: ['ohne Datum, abgerufen 12/2026', 'undated, retrieved 12/2026'], url: 'https://www.ulmaconstruction.com/en/ulma/media/products-catalogues/beams-and-plywood-catalogue/cat_beams-and-plywood_en.pdf/@@download/file_file/CAT_BEAMS%20and%20PLYWOOD_EN.pdf' },
  mevaSTB: { name: 'MEVA Stützbock STB – Belastungstabellen', stand: '11/2019', url: 'https://kenobi.meva.net/de-ch/wp-content/uploads/sites/29/2022/05/STB-Belastungstabelle-dt.pdf' },
  efcoFels: { name: 'EFCO/TILCA Felsanker mit Schalungsankergewinde, Produktdatenblatt', stand: '08/2026', url: 'https://efco.swiss/de/spreizdubel-dywidag-felsanker.html' },
  efcoIG15: { name: 'EFCO/TILCA IG 15 Betonankerhülse A2, Produktdatenblatt', stand: '08/2026', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/tilca-dywidag-innengewindehulse-ig-15.html' },
  efcoED15: { name: 'EFCO/TILCA ED-DW15 Einschlaganker, Produktdatenblatt', stand: '04/2025', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/tilca-ed-dw-15-mit-dywidag-innengewindehulse-galvanisch-verzinkt.html' },
  efcoBA15: { name: 'EFCO BA IG 15 Betonanker A2, Produktdatenblatt', stand: '08/2026', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/ig-15-a2.html' },
  efcoBA15GFK: { name: 'EFCO BA IG 15x70 Betonanker GFK, Produktdatenblatt', stand: '08/2026', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/ig-15-x-70.html' },
};

// Ankerstäbe: Durchmesser d [mm], Tragkraft F [kN] (zulässige Gebrauchslast, mit der charakteristischen Ankerkraft
// verglichen). DYWIDAG 26.5: Muttern und Muffen 26 E begrenzen auf 250 kN (Stab 283 kN).
export const TIES = {
  dw15: { name: 'DYWIDAG 15 FA (Ø 15 mm)', d: 15, F: 90, doc: 'dywidag', page: 3, quote: '15 FA 0105 … Bruchlast 190 kN, Tragkraft 90 kN' },
  dw20: { name: 'DYWIDAG 20 FA (Ø 20 mm)', d: 20, F: 160, doc: 'dywidag', page: 3, quote: '20 FA 0105 … Bruchlast 345 kN, Tragkraft 160 kN' },
  dw26: { name: 'DYWIDAG 26 FA (Ø 26.5 mm)', d: 26.5, F: 250, note: ['Muttern/Muffen 26 E: 250 kN (Stab 283 kN)', 'nuts/couplers 26 E: 250 kN (rod 283 kN)'], doc: 'dywidag', page: '3, 7', quote: '26 FA 0105 … Tragkraft 283 kN; Nutzlasten von Muttern und Muffen … 26 E…: 250 kN' },
  doka15: { name: 'Doka Ankerstab 15,0', d: 15, F: 90, doc: 'dokaTop50', page: 15, quote: 'Zul. Tragkraft nach DIN 18216: 90 kN' },
  doka20: { name: 'Doka Ankerstab 20,0', d: 20, F: 160, doc: 'dokaTop50', page: 16, quote: 'Zul. Tragkraft nach DIN 18216: 160 kN (Ausgabe 11/2017: 150 kN)' },
  peri15: { name: 'PERI Tie Rod DW 15', d: 15, F: 90, doc: 'periTies', page: 28, quote: 'Permissible tension force 90 kN' },
  peri20: { name: 'PERI Tie Rod DW 20', d: 20, F: 150, doc: 'periTies', page: 29, quote: 'Permissible tension force 150 kN' },
  peri26: { name: 'PERI Tie Rod DW 26', d: 26.5, F: 250, doc: 'periTies', page: 29, quote: 'Permissible tension force 250 kN' },
};

// Tragkraft eines DYWIDAG-Stabs zum Gewinde des Dübels (Stützbock: Stab passend zum Dübel)
export const barForThread = (d) => Object.values(TIES).find((t) => t.doc === 'dywidag' && t.d === d);

// Holzschalungsträger: zulässige Werte M [kNm], Q [kN], Biegesteifigkeit EI [kNm²]; Masse für die Skizze [mm]
// (Höhe h, Gurt bf × tf, Steg tw). „h20“ = Musterlösung 4.1 (wie bisher).
export const BEAMS = {
  h20: { name: ['Holzschalungsträger H 20 (Musterlösung 4.1)', 'Timber formwork beam H 20 (worked solution 4.1)'], M: 5, Q: 11, EI: 450, h: 200, bf: 80, tf: 40, tw: 27, doc: 'muster' },
  'doka-h20top': { name: 'Doka-Träger H20 top', M: 5, Q: 11, EI: 450, kg: 4.4, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 17, quote: 'Permitted shear force Q 11.0 kN, permitted moment M 5.0 kNm, flexural stiffness EI 450 kNm2' },
  'doka-h20eco': { name: 'Doka-Träger H20 eco', M: 5, Q: 11, EI: 450, kg: 4.7, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 19, quote: 'Permitted shear force Q 11.0 kN, permitted moment M 5.0 kNm, flexural stiffness EI 450 kNm2' },
  'doka-h20pro': { name: 'Doka-Träger H20 pro', M: 5, Q: 11, EI: 450, kg: 4.4, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 18, quote: 'Permitted shear force Q 11.0 kN, permitted moment M 5.0 kNm, flexural stiffness EI 450 kNm2' },
  'doka-xt20': { name: 'Doka-Träger XT20', M: 7, Q: 15, EI: 585, kg: 5.0, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 16, quote: 'Perm. shear force Q 15.0 (16.5) kN, perm. moment M 7.0 kNm, flexural stiffness EI 585 kNm2', note: ['Q = 15 kN; 16.5 kN nur mit den Auflagerbedingungen der Zulassung Z-9.1-920', 'Q = 15 kN; 16.5 kN only with the support conditions of approval Z-9.1-920'] },
  // GT 24: Gitterträger (Gurte 80 × 60, Höhe 240). Q = 13 kN: die aktuelle Broschüre nennt 14 kN für Druckstreben,
  // die ältere für Zugstreben 13 kN – hier der kleinere Wert
  'peri-gt24': { name: 'PERI GT 24', M: 7, Q: 13, EI: 887, A: 28, kg: 5.9, h: 240, bf: 80, tf: 60, tw: 0, lattice: true, doc: 'periGT24', page: 11, quote: 'Perm. Q on the compression struts QD = 14 kN, perm. bending moment M = 7 kNm, flexural stiffness 887 kNm2; QZ adm. = 13,0 kN (ältere Broschüre)', note: ['zul Q = 13 kN: kleinerer Wert aus Druckstreben (14 kN) und Zugstreben (13 kN, ältere Broschüre); M und A gelten bei Auflagerung in den Knoten', 'perm. Q = 13 kN: smaller of compression struts (14 kN) and tension struts (13 kN, older brochure); M and A apply when supported at the nodes'] },
  'hb-h20': { name: 'Hünnebeck H 20', M: 5, Q: 11, EI: 500, kg: 5.0, h: 200, bf: 80, tf: 40, tw: 0, doc: 'hbH20', page: 6, quote: 'Mzul = 5 kNm, Qzul = 11 kN, E • I = 500 kNm²' },
  'ulma-vm20': { name: 'ULMA VM-20', M: 5, Q: 11, EI: 461, kg: 4.6, h: 200, bf: 80, tf: 40, tw: 26.8, doc: 'ulmaBeams', page: 4, quote: 'Q adm 11.0 kN, M adm 5.0 kNm, Ix 4.613 cm4, E 10.000 N/mm²', note: ['EI = E · Ix = 10 000 N/mm² · 4613 cm⁴ = 461 kNm² (berechnet, im Katalog nicht genannt)', 'EI = E · Ix = 10,000 N/mm² · 4613 cm⁴ = 461 kNm² (calculated, not stated in the catalogue)'] },
  'peri-vt20': { name: 'PERI VT 20 Alpha 3S', M: 5, Q: 11, EI: 460, A: 22, h: 200, bf: 80, tf: 40, tw: 27, doc: 'periVT20', quote: 'zul. M = 5,0 kNm, zul. Q = 11 kN, EIx = 460 kNm2, Masse 80 × 40/120/40, Steg 27' },
};
export const DESIGN_FACTOR = 1.5; // Bemessungswert = 1.5 · zulässiger Wert

// Werte eines Katalogträgers für die Bemessung
export function beamValues(type) {
  const b = BEAMS[type];
  if (!b) return null;
  return { MRd: DESIGN_FACTOR * b.M, VRd: DESIGN_FACTOR * b.Q, EI: b.EI, Mzul: b.M, Qzul: b.Q, name: nm(b.name), geo: { h: b.h, bf: b.bf, tf: b.tf, tw: b.tw } };
}

// Gurte (Longarinen): Walzprofile aus der gemeinsamen Profiltabelle (wie StatiCulator und BeamSmith), n Stück
// nebeneinander. Offene Profile; Schub τ = V·S/(I·t) mit S = W_pl/2 und t = Stegdicke.
export const WALER_FAMILIES = ['UPN', 'UPE', 'IPE', 'HEA', 'HEB'];
export const walerNames = (family) => (WALER_FAMILIES.includes(family) ? rolledNames(family) : []);
export const familyOfName = (name) => WALER_FAMILIES.find((f) => typeof name === 'string' && name.startsWith(`${f} `)) || null;

// Querschnittswerte eines Profils in cm-Einheiten wie bisher: I [cm⁴], W [cm³], S [cm³], s (Steg) [mm]
export function walerSection(name) {
  if (!familyOfName(name)) return null;
  let r;
  try {
    r = profileRecord(name);
  } catch {
    return null;
  }
  if (!r || !Number.isFinite(r.Iy)) return null;
  return { name, h: r.h, b: r.b, tw: r.tw, tf: r.tf, s: r.tw, I: r.Iy / 1e4, W: r.Wy / 1e3, S: r.Wply / 2e3, A: r.A / 100 };
}

// Alte Dateien: „U120“ → „UPN 120“
export function legacyWaler(name) {
  const m = /^U(\d+)$/.exec(String(name || ''));
  return m ? `UPN ${m[1]}` : name;
}

// Verankerung in Bodenplatte, Fels oder Bestand: Tragkraft N [kN] je Stelle (Richtwert bzw. zulässige Last des
// Herstellers), Gewinde d [mm]. Massgebend ist min(N, Tragkraft des Stabs).
export const ANCHOR_BASES = {
  cast15: { name: ['DW 15 gerade einbetoniert', 'DW 15 straight, cast in'], d: 15, N: 90, doc: 'mevaSTB', page: 'STB-86', kind: 'cast' },
  loop15: { name: ['DW 15 Ankerschlaufe einbetoniert', 'DW 15 anchor loop, cast in'], d: 15, N: 85, doc: 'mevaSTB', page: 'STB-86', kind: 'cast' },
  cast20: { name: ['DW 20 gerade einbetoniert', 'DW 20 straight, cast in'], d: 20, N: 160, doc: 'mevaSTB', page: 'STB-86', kind: 'cast' },
  loop20: { name: ['DW 20 Ankerschlaufe einbetoniert', 'DW 20 anchor loop, cast in'], d: 20, N: 150, doc: 'mevaSTB', page: 'STB-86', kind: 'cast' },
  cast26: { name: ['DW 26.5 gerade einbetoniert', 'DW 26.5 straight, cast in'], d: 26.5, N: 250, doc: 'mevaSTB', page: 'STB-86', kind: 'cast' },
  loop26: { name: ['DW 26.5 Ankerschlaufe einbetoniert', 'DW 26.5 anchor loop, cast in'], d: 26.5, N: 245, doc: 'mevaSTB', page: 'STB-86', kind: 'cast' },
  ba15: { name: ['EFCO BA IG 15 Betonanker A2 (einbetoniert)', 'EFCO BA IG 15 concrete anchor A2 (cast in)'], d: 15, N: 60, doc: 'efcoBA15', kind: 'cast' },
  ba15gfk: { name: ['EFCO BA IG 15x70 Betonanker GFK (einbetoniert)', 'EFCO BA IG 15x70 concrete anchor GRP (cast in)'], d: 15, N: 32, doc: 'efcoBA15GFK', kind: 'cast' },
  fels15: { name: ['TILCA Felsanker DW 15 (Fels oder Stahlbeton)', 'TILCA rock anchor DW 15 (rock or reinforced concrete)'], d: 15, N: 95, doc: 'efcoFels', kind: 'rock', drill: 32, hef: 200 },
  fels20: { name: ['TILCA Felsanker DW 20 (Fels oder Stahlbeton)', 'TILCA rock anchor DW 20 (rock or reinforced concrete)'], d: 20, N: 120, doc: 'efcoFels', kind: 'rock', drill: 40, hef: 430 },
  ig15: { name: ['TILCA IG 15 Ankerhülse eingeklebt (Beton C20/25)', 'TILCA IG 15 sleeve, bonded (concrete C20/25)'], d: 15, N: 60, doc: 'efcoIG15', kind: 'bonded', drill: 25, hef: 160 },
  ed15: { name: ['TILCA ED-DW15 Einschlaganker (Beton C20/25)', 'TILCA ED-DW15 drop-in anchor (concrete C20/25)'], d: 15, N: 18.3, doc: 'efcoED15', kind: 'dropin', drill: 22, hef: 80, note: ['kleinster Wert der Tabelle über alle Lastwinkel', 'smallest value of the table over all load angles'] },
};

// Tragkraft je Stelle: kleinere von Dübel und Stab (Stab: eigener Typ oder DYWIDAG mit passendem Gewinde)
export function anchorCapacity(baseId, tie = null) {
  const base = ANCHOR_BASES[baseId];
  if (!base) return null;
  const bar = tie || barForThread(base.d);
  const barF = bar ? bar.F : Infinity;
  return { base, bar, N: base.N, barF, F: Math.min(base.N, barF), governs: base.N <= barF ? 'base' : 'bar' };
}

// Stützböcke der Hersteller: grösste Betonierhöhe Hmax [m], grösster Frischbetondruck pmax [kN/m²] (falls genannt),
// 2 Anker je Bock unter 45°. ref: eine Zeile der Belastungstabelle (Druck p, Höhe H, Einflussbreite e → Ankerkraft
// Z_k und Abstützkraft V_k je Bock). Aus der Zeile rechnet die App den Hebelarm b = M/V_k zurück (Druckbild
// hydrostatisch bis p, darüber konstant, γ = 25 kN/m³); h_d (Strebenanschluss) steht nur in den Zeichnungen.
// geo: Systemmasse aus der Zeichnung des Herstellers [m], gemessen ab der Betonfläche: X = Austritt des Ankers aus
// der Bodenplatte, a = Abstützung hinten. Nur für die Skizze; gerechnet wird mit dem Hebelarm b.
// emax: grösste Einflussbreite je Bock laut Belastungstabelle, erste passende Zeile { H, p (optional), e }.
// shape: Umriss nachgezeichnet aus der Vektorzeichnung des Herstellers (Seite geo.page, massstäblich über das Mass a),
// in m ab dem Austritt des Ankers aus der Platte: x nach hinten, z nach oben. Boxen [x vorn, x hinten, z unten,
// z oben]; bars: Stäbe als Mittellinie Bolzen–Bolzen [x1, z1, x2, z2, Breite]; hd: Anschluss der (oberen) Strebe;
// rear: Abstützung hinten; plate/rod: Superplatte und Stabende längs des Ankers ab dem Austritt.
const VARIABEL_A = {
  boxes: [[0.039, 0.17, 0, 2.512], [0.17, 2.181, 0.022, 0.122]],
  bars: [[0.211, 1.865, 1.645, 0.206, 0.07]],
  hd: 1.865, rear: 2.13, plate: 0.44, rod: 0.64,
};
const VARIABEL_B = {
  boxes: [...VARIABEL_A.boxes, [0.035, 0.134, 2.512, 3.511]],
  bars: [...VARIABEL_A.bars, [0.078, 2.98, 1.921, 0.08, 0.07]],
  hd: 2.98, rear: 2.13, plate: 0.44, rod: 0.64,
};
const AL = {
  boxes: [[-0.071, 0.023, 0, 2.444], [0.023, 0.274, 0.006, 0.194], [1.1, 1.33, 0.14, 0.36], [1.256, 1.372, 0, 0.03]],
  bars: [[-0.04, 1.884, 1.161, 0.342, 0.1], [0.274, 0.084, 1.1, 0.2, 0.1], [1.316, 0.25, 1.316, 0.03, 0.04]],
  hd: 1.884, rear: 1.316, plate: 0.4, rod: 0.64,
};
export const BRACE_FRAMES = {
  'doka-variabel-a': { name: ['Doka Abstützbock Variabel, Typ A', 'Doka brace frame Variabel, type A'], Hmax: 3.25, count: 2, angle: 45, doc: 'dokaVariabel', page: '12, 14', pmax: 50, emax: [{ H: 3.25, e: 1.25 }], geo: { X: 0.29, a: 2.47, page: 12, drawn: 'Framax Xlife plus, X = 22 cm, a = 240 cm' }, shape: VARIABEL_A, ref: { p: 40, H: 3.25, e: 1.0, Z: 139, V: 69 }, note: ['mit Trägerschalung', 'with timber-beam formwork'] },
  'doka-variabel-b': { name: ['Doka Abstützbock Variabel, Typ B (aufgestockt)', 'Doka brace frame Variabel, type B (extended)'], Hmax: 4.0, count: 2, angle: 45, doc: 'dokaVariabel', page: '12, 14', pmax: 50, emax: [{ H: 3.5, p: 40, e: 1.25 }, { H: 3.25, e: 1.25 }, { H: 4.0, e: 1.0 }], geo: { X: 0.29, a: 2.47, page: 12, drawn: 'Framax Xlife plus, X = 22 cm, a = 240 cm' }, shape: VARIABEL_B, ref: { p: 40, H: 4.0, e: 1.0, Z: 181, V: 116 }, note: ['mit Trägerschalung', 'with timber-beam formwork'] },
  'doka-universal-a': { name: ['Doka Abstützbock Universal F 4,50m, Typ A', 'Doka brace frame Universal F 4.50m, type A'], Hmax: 4.5, count: 2, angle: 45, doc: 'dokaUniversal', page: 14, geo: { X: 0.29, page: 12 }, ref: { p: 40, H: 4.5, e: 1.0, Z: 209, V: 150 } },
  'doka-universal-b': { name: ['Doka Abstützbock Universal F 4,50m + F 1,50m, Typ B', 'Doka brace frame Universal F 4.50m + F 1.50m, type B'], Hmax: 6.0, count: 2, angle: 45, doc: 'dokaUniversal', page: 14, geo: { X: 0.29, page: 12 }, ref: { p: 40, H: 6.0, e: 1.0, Z: 294, V: 206 } },
  'doka-al': { name: ['Doka Abstützbock AL (nur Rahmenschalung)', 'Doka brace frame AL (frame formwork only)'], Hmax: 3.0, count: 2, angle: 45, doc: 'dokaAL', page: 26, pmax: 40, emax: [{ H: 3.0, e: 0.9 }], geo: { X: 0.2, a: 1.57, page: 9, drawn: 'Frami Xlife, X = 17 cm, a = 154 cm' }, shape: AL, ref: { p: 40, H: 3.0, e: 0.9, Z: 112, V: 68 } },
  // MEVA STB: Belastungstabellen 11/2019, V = V2 (Auflager hinten); V1 (vorn) = H − V2 bei 45°
  'meva-stb300': { name: 'MEVA STB 300', Hmax: 3.3, count: 2, angle: 45, doc: 'mevaSTB', page: 'STB-88', ref: { p: 60, H: 2.5, e: 1.25, Z: 137.89, V: 45.2, V1: 52.3 } },
  'meva-stb300plus': { name: 'MEVA STB 300 plus', Hmax: 3.25, count: 2, angle: 45, doc: 'mevaSTB', page: 'STB-91', ref: { p: 60, H: 3.25, e: 1.25, Z: 217.44, V: 113.59, V1: 40.16 } },
  'meva-stb450': { name: 'MEVA STB 450', Hmax: 5.2, count: 2, angle: 45, doc: 'mevaSTB', page: 'STB-98', ref: { p: 60, H: 5.2, e: 1.25, Z: 424.26, V: 287.71, V1: 12.29 } },
  // Hünnebeck: Lastangaben je m Wand (Z gesamt, V1 vorn, V2 hinten), Verankerungsaustritt unter 45°, bis 60 kN/m²
  'hb-sb325': { name: 'Hünnebeck Stützbock 325', Hmax: 3.25, pmax: 60, count: 2, angle: 45, doc: 'hbSB', page: 36, ref: { p: 40, H: 3.25, e: 1.0, Z: 138, V: 84, V1: 14 } },
  'hb-sb500': { name: 'Hünnebeck Stützbock 500', Hmax: 5.0, pmax: 60, count: 2, angle: 45, doc: 'hbSB', page: 37, ref: { p: 60, H: 5.0, e: 1.0, Z: 322, V: 226, V1: 2 } },
  'hb-sb500u': { name: 'Hünnebeck Stützbock 500 mit SB-Unterteil 200', Hmax: 6.6, pmax: 60, count: 2, angle: 45, doc: 'hbSB', page: 37, ref: { p: 40, H: 6.6, e: 1.0, Z: 328, V: 200, V1: 31 } },
  // PERI: Höhen nach der Montageanleitung V2.0 (S. 6), 60 kN/m² nach der Broschüre 09/2018 (S. 5); die
  // Belastungstabellen stehen in der „PERI Design Information Brace Frame SB“, die nicht frei abrufbar ist
  'peri-sb-a': { name: 'PERI SB-A', Hmax: 3.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-b': { name: 'PERI SB-B', Hmax: 4.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-ac': { name: 'PERI SB-A + SB-C', Hmax: 4.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-bc': { name: 'PERI SB-B + SB-C', Hmax: 5.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-ab': { name: 'PERI SB-A + SB-B', Hmax: 6.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-abc': { name: 'PERI SB-A + SB-B + SB-C', Hmax: 6.75, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-a0abc': { name: 'PERI SB-A0 + SB-A + SB-B + SB-C', Hmax: 8.75, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
  'peri-sb-2': { name: 'PERI SB-2', Hmax: 6.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6 },
};

// Druckbild der Belastungstabelle (hydrostatisch bis p, darüber konstant) je m: Resultierende F und Moment M um den Fuss
// Grösste Einflussbreite je Bock laut Belastungstabelle bei Betonierhöhe H und Druck p (null: keine Angabe)
export function frameEmax(frame, H, p) {
  if (!frame || !frame.emax) return null;
  const row = frame.emax.find((x) => H <= x.H + 1e-9 && (x.p === undefined || p <= x.p + 1e-9));
  return row ? row.e : frame.emax[frame.emax.length - 1].e;
}

export function refLoad({ p, H }, gamma = 25) {
  const hs = Math.min(H, p / gamma);
  const pm = Math.min(p, gamma * H);
  const F = pm * (H - hs) + (pm * hs) / 2;
  const M = (pm * (H - hs) ** 2) / 2 + ((pm * hs) / 2) * (H - hs + hs / 3);
  return { F, M, hs };
}

// Hebelarm zur Abstützung aus der Tabellenzeile: b = M / V_k (je m)
export function refLever(ref) {
  if (!ref || !ref.V) return null;
  const { M } = refLoad(ref);
  return (M * ref.e) / ref.V;
}

// Quellenliste der Herstellerunterlagen (HTML-Liste)
export function catalogSourcesHtml() {
  const used = Object.entries(DOCS);
  return used.map(([, d]) => `<em>${nm(d.name)}</em>, ${L('Stand', 'edition')} ${nm(d.stand)}: <a href="${d.url}" rel="noopener">${new URL(d.url).hostname}</a>`);
}
