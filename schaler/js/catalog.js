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

// Art des Dokuments in der Sprache der App; der Titel bleibt wie im Dokument (TA11/TB6, Prüfrunde 22.12.)
export const DOC_KIND = {
  userInfo: ['Anwenderinformation', 'user information'],
  auv: ['Aufbau- und Verwendungsanleitung', 'instructions for assembly and use'],
  brochure: ['Broschüre', 'brochure'],
  datasheet: ['Datenblatt', 'data sheet'],
  productDatasheet: ['Produktdatenblatt', 'product data sheet'],
  loadTables: ['Belastungstabellen', 'load tables'],
  productList: ['Produktverzeichnis', 'product list'],
  techInfo: ['Technische Information', 'technical information'],
  handbook: ['Handbuch', 'handbook'],
  catalogue: ['Katalog', 'catalogue'],
  dop: ['Leistungserklärung', 'declaration of performance'],
  excerpt: ['Auszug', 'excerpt'],
  overview: ['Produktübersicht, Webseite', 'product overview, web page'],
  approval: ['allgemeine bauaufsichtliche Zulassung', 'general technical approval'],
};

const escapeDoc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Eine Unterlage in einer Form: „Doka, Abstützbock AL (Anwenderinformation 999816201), Stand 10/2022“, undatiert
// „PERI, VT 20 Alpha 3S Träger (Datenblatt), ohne Datum, abgerufen 22.12.2026“ – nur eine Klammer. html: Titel kursiv
// und alles maskiert. Ältere Einträge mit name/stand (Normen, Bücher, Online-Hilfen) bleiben: „Name (Stand)“.
export function docLabel(d, html = false) {
  const esc = html ? escapeDoc : (s) => s;
  if (!d.by) return `${esc(nm(d.name))}${d.stand ? ` (${esc(nm(d.stand))})` : ''}`;
  // Nummer direkt hinter der Art („Anwenderinformation 999816201“), ein Zusatz mit Wörtern nach einem Komma
  const id = d.id ? nm(d.id) : '';
  const kind = [d.kind ? L(...DOC_KIND[d.kind]) : '', id].filter(Boolean).join(/\s/.test(id) ? ', ' : ' ');
  const extra = [kind, d.via ? L(`über ${d.via}`, `via ${d.via}`) : ''].filter(Boolean).join(', ');
  const title = html ? `<em>${esc(nm(d.title))}</em>` : nm(d.title);
  const date = d.stand ? L(`Stand ${nm(d.stand)}`, `edition ${nm(d.stand)}`) : L('ohne Datum', 'undated');
  const more = d.extra ? `, ${nm(d.extra)}` : '';
  const got = d.retrieved ? L(`, abgerufen ${d.retrieved}`, `, retrieved ${d.retrieved}`) : '';
  return `${esc(d.by)}, ${title}${extra ? ` (${esc(extra)})` : ''}, ${esc(date + more + got)}`;
}

// „S. 40–42“ / „pp. 40–42“, „S. 7“ / „p. 7“, „S. 3, 7“ / „pp. 3, 7“; „STB-87“ bleibt eine Seite
export const pageRef = (page) => `${L('S.', /\d\s*[–,]\s*\d|\d-\d/.test(String(page)) && !/^[A-Z]+-\d+$/.test(String(page)) ? 'pp.' : 'p.')} ${page}`;

// Unterlagen: Hersteller, Titel, Art, Stand, Adresse. Erscheinen in der Quellenliste der App.
export const DOCS = {
  dywidag: { by: 'DYWIDAG', title: 'FormTies, Schalungsankersysteme', kind: 'brochure', stand: '05/2026', url: 'https://concrete.dywidag.com/de/dateien/dywidag-formties-brochure' },
  dokaTop50: { by: 'Doka', title: 'Trägerschalung Top 50 CH', kind: 'userInfo', id: '999813801', stand: '03/2022', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999813801_2022_03_online.pdf' },
  dokaTop50w: { by: 'Doka', title: 'Trägerschalung Top 50', kind: 'userInfo', id: '999732001', stand: '02/2026', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999732001_2026_02_online.pdf' },
  periVarioList: { by: 'PERI', title: 'VARIO GT 24 – Product Brochure', kind: 'brochure', id: ['mit Teileliste', 'with parts list'], stand: '11/2017', url: 'https://www.peri.sg/dam/jcr:81897cfd-3d86-4968-8c6a-8ebfc52d4d1e/brochure_vario-gt-24_v2017-11.pdf' },
  dokaBeams: { by: 'Doka', title: 'Timber formwork beams', kind: 'userInfo', id: '999791002', stand: '12/2024', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999791002_2024_12_online.pdf' },
  periVT20: { by: 'PERI', title: 'VT 20 Alpha 3S Träger', kind: 'datasheet', stand: null, retrieved: '22.12.2026', url: 'https://shop.peri.de/media/51/af/9d/1747230308/VT%2020%20Alpha%203S%20Trger%20Datenblatt.pdf' },
  dokaVariabel: { by: 'Doka', title: 'Abstützbock Variabel', kind: 'userInfo', id: '999814001', stand: '11/2019', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999814001_2019_11_online.pdf' },
  dokaUniversal: { by: 'Doka', title: 'Ferme d’appui Universal', kind: 'userInfo', id: '999814103', stand: '04/2020', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999814103_2020_04_online.pdf' },
  dokaAL: { by: 'Doka', title: 'Abstützbock AL', kind: 'userInfo', id: '999816201', stand: '10/2022', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999816201_2022_10_online.pdf' },
  periTies: { by: 'PERI', title: 'Tie Technology DK, SK', kind: 'brochure', stand: '04/2019', url: 'https://www.peri.sg/dam/jcr:87113083-19c6-4dfd-8b90-559bc0d62e7c/brochure_tie-technology-dk-sk_v2019-04.pdf' },
  periGT24: { by: 'PERI', title: 'VARIO GT 24', kind: 'brochure', stand: '11/2017', url: 'https://peri.sg/dam/jcr:2b7d0dd2-3f87-399c-86fc-3f753d96e051/vario-gt-24.pdf' },
  periGT24old: { by: 'PERI', title: 'Poutrelle GT 24', kind: 'brochure', id: ['Zulassung Z-9.1-157', 'approval Z-9.1-157'], stand: null, extra: ['um 2005', 'about 2005'], retrieved: '22.12.2026', url: 'https://polyvert.iutrs.unistra.fr/wp-content/uploads/GT_24_Formwork_Girder_FRA_fr.pdf' },
  periSB: { by: 'PERI', title: 'Stützbock SB', kind: 'brochure', stand: '09/2018', url: 'https://www.peri.at/dam/jcr:149b4872-6611-4b12-ad6b-594dbe05cf3d/sb-st%C3%BCtzbock.pdf' },
  periSBauv: { by: 'PERI', title: 'SB Brace Frame – standard configuration', kind: 'auv', id: ['Version 2.0', 'version 2.0'], stand: null, retrieved: '22.12.2026', url: 'https://www.peri.ltd.uk/.rest/downloads/80463' },
  hbSB: { by: 'Hünnebeck', title: 'Stützböcke', kind: 'auv', stand: '02/2019', url: 'https://products.huennebeck.com/fileadmin/redakteur/bilder/produkte/wall_formwork/Support_frames/DE_stuetzboecke_aufbauanleitung.pdf' },
  hbH20: { by: 'Hünnebeck', title: 'H 20 Grossflächenschalung', kind: 'auv', stand: '12/2018', url: 'https://products.huennebeck.com/fileadmin/redakteur/bilder/produkte/wall_formwork/H_20_wall_formwork/DE_H20_aufbauanleitung.pdf' },
  ulmaBeams: { by: 'ULMA', title: 'Beams and Plywood', kind: 'catalogue', id: '10J092ENM', stand: null, retrieved: '22.12.2026', url: 'https://www.ulmaconstruction.com/en/ulma/media/products-catalogues/beams-and-plywood-catalogue/cat_beams-and-plywood_en.pdf/@@download/file_file/CAT_BEAMS%20and%20PLYWOOD_EN.pdf' },
  mevaSTB: { by: 'MEVA', title: 'Stützbock STB', kind: 'loadTables', stand: '11/2019', url: 'https://kenobi.meva.net/de-ch/wp-content/uploads/sites/29/2022/05/STB-Belastungstabelle-dt.pdf' },
  mevaSTBauv: { by: 'MEVA', title: 'Stützbock STB', kind: 'auv', stand: '11/2019', url: 'https://kenobi.meva.net/de-de/wp-content/uploads/sites/8/2022/01/stb-ava.pdf' },
  efcoFels: { by: 'EFCO/TILCA', title: 'Felsanker mit Schalungsankergewinde', kind: 'productDatasheet', stand: '08/2026', url: 'https://efco.swiss/de/spreizdubel-dywidag-felsanker.html' },
  efcoIG15: { by: 'EFCO/TILCA', title: 'IG 15 Betonankerhülse A2', kind: 'productDatasheet', stand: '08/2026', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/tilca-dywidag-innengewindehulse-ig-15.html' },
  efcoED15: { by: 'EFCO/TILCA', title: 'ED-DW15 Einschlaganker', kind: 'productDatasheet', stand: '04/2025', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/tilca-ed-dw-15-mit-dywidag-innengewindehulse-galvanisch-verzinkt.html' },
  efcoBA15: { by: 'EFCO', title: 'BA IG 15 Betonanker A2', kind: 'productDatasheet', stand: '08/2026', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/ig-15-a2.html' },
  dokaFramax: { by: 'Doka', title: 'Rahmenschalung Framax Xlife', kind: 'userInfo', id: '999764001', stand: '02/2026', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999764001_2026_02_online.pdf' },
  dokaFrami: { by: 'Doka', title: 'Rahmenschalung Frami Xlife', kind: 'userInfo', id: '999803001', stand: '08/2025', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999803001_2025_08_online.pdf' },
  periDomino: { by: 'PERI (UK)', title: 'DOMINO Panel Formwork', kind: 'auv', stand: null, retrieved: '22.12.2026', url: 'https://www.peri.ltd.uk/dam/jcr:4cc2d403-d990-4eab-a47a-c9a70b952243/domino-panel-formwork-instructions-for-assembly-and-use.pdf' },
  doka3SO: { by: 'Doka', title: 'Doka-Schalungsplatte 3-SO', kind: 'datasheet', id: '999640001', stand: '04/2025', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999640001_2025_04_online.pdf' },
  dokaSheets: { by: 'Doka', title: 'Formwork sheets', kind: 'userInfo', id: '999792002', stand: '07/2025', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999792002_2025_07_online.pdf' },
  upmWisa: { by: 'UPM', title: 'WISA Birkensperrholz', kind: 'dop', id: 'UPM007CPR', stand: '01/2026', url: 'https://www.wisa.com/siteassets/documents/dop/upm007cpr-2026-01-01-de.pdf' },
  dokaFramaxPlus: { by: 'Doka', title: 'Framax Xlife plus', kind: 'userInfo', id: '999811202', stand: '05/2026', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999811202_2026_05_online.pdf' },
  dokaXlight: { by: 'Doka', title: 'DokaXlight', kind: 'userInfo', id: '999816102', stand: '11/2025', url: 'https://direct.doka.com/_ext/downloads/downloadcenter/999816102_2025_11_online.pdf' },
  periMaximo: { by: 'PERI (UK)', title: 'MAXIMO MX 15', kind: 'auv', stand: '04/2018', url: 'https://www.peri.ltd.uk/dam/jcr:7307ab61-cbce-437c-8237-13c528d2ca91/maximo-mx-15.pdf' },
  periTrio: { by: 'PERI (UK)', title: 'TRIO Panel Formwork – Standard Configuration', kind: 'auv', stand: '01/2017', url: 'https://www.peri.ltd.uk/.rest/downloads/80531' },
  paschalLogo: { by: 'Paschal', title: 'LOGO.3 + alu', kind: 'techInfo', id: 'N953.002.0049', stand: '06/2021', url: 'https://www.paschal.de/dokumente/english/TechnischeInfos/Technical_information_LOGO.pdf' },
  paschalLogoHb: { by: 'Paschal', title: 'LOGO.3 Wandschalung', kind: 'handbook', stand: '2020', url: 'https://www.paschal.de/dokumente/deutsch/Handbuch/048-079-LOGO-2020-de.pdf' },
  noeTop: { by: 'NOE', title: 'NOEtop', kind: 'auv', stand: '05/2026', url: 'https://www.noe.eu/wp-content/uploads/2026/08/AuV-NOEtop-DE.pdf' },
  mevaMammutXT: { by: 'MEVA', title: 'Mammut XT', kind: 'auv', stand: '08/2023', url: 'https://www.meva.net/de-de/wp-content/uploads/sites/8/2022/03/MammutXT-TIM-DE.pdf' },
  mevaMammutXTList: { by: 'MEVA', title: 'Mammut XT', kind: 'productList', stand: '05/2023', url: 'https://www.meva.net/de-de/wp-content/uploads/sites/8/2022/01/MammutXT-Productlist-DE.pdf' },
  hbManto: { by: 'Hünnebeck', title: 'MANTO', kind: 'auv', stand: '01/2024', url: 'https://products.huennebeck.com/fileadmin/redakteur/bilder/produkte/wall_formwork/MANTO_G3/DE_MANTO_G3_aufbauanleitung.pdf' },
  efcoBA15GFK: { by: 'EFCO', title: 'BA IG 15x70 Betonanker GFK', kind: 'productDatasheet', stand: '08/2026', url: 'https://efco.swiss/de/produkte-shop/dubeltechnik/schalungsbefestigung-dywidag/ig-15-x-70.html' },
};

// Ankerstäbe: Durchmesser d [mm], Tragkraft F [kN] (zulässige Gebrauchslast, mit der charakteristischen Ankerkraft
// verglichen). DYWIDAG 26.5: Muttern und Muffen 26 E begrenzen auf 250 kN (Stab 283 kN).
export const TIES = {
  dw15: { name: 'DYWIDAG 15 FA (Ø 15 mm)', d: 15, F: 90, doc: 'dywidag', page: 3, quote: '15 FA 0105 … Bruchlast 190 kN, Tragkraft 90 kN' },
  dw20: { name: 'DYWIDAG 20 FA (Ø 20 mm)', d: 20, F: 160, doc: 'dywidag', page: 3, quote: '20 FA 0105 … Bruchlast 345 kN, Tragkraft 160 kN' },
  dw26: { name: 'DYWIDAG 26 FA (Ø 26.5 mm)', d: 26.5, F: 250, note: ['Muttern/Muffen 26 E: 250 kN (Stab 283 kN)', 'nuts/couplers 26 E: 250 kN (rod 283 kN)'], doc: 'dywidag', page: '3, 7', quote: '26 FA 0105 … Tragkraft 283 kN; Nutzlasten von Muttern und Muffen … 26 E…: 250 kN' },
  doka15: { name: ['Doka Ankerstab 15,0', 'Doka tie rod 15.0'], d: 15, F: 90, doc: 'dokaTop50', page: 15, quote: 'Zul. Tragkraft nach DIN 18216: 90 kN' },
  doka20: { name: ['Doka Ankerstab 20,0', 'Doka tie rod 20.0'], d: 20, F: 160, doc: 'dokaTop50', page: 16, quote: 'Zul. Tragkraft nach DIN 18216: 160 kN (Ausgabe 11/2017: 150 kN)' },
  peri15: { name: ['PERI Ankerstab DW 15', 'PERI tie rod DW 15'], d: 15, F: 90, doc: 'periTies', page: 28, quote: 'Permissible tension force 90 kN' },
  peri20: { name: ['PERI Ankerstab DW 20', 'PERI tie rod DW 20'], d: 20, F: 150, doc: 'periTies', page: 29, quote: 'Permissible tension force 150 kN' },
  peri26: { name: ['PERI Ankerstab DW 26', 'PERI tie rod DW 26'], d: 26.5, F: 250, doc: 'periTies', page: 29, quote: 'Permissible tension force 250 kN' },
  hb20: { name: ['Hünnebeck Ankerstab DW 20', 'Hünnebeck tie rod DW 20'], d: 20, F: 150, doc: 'hbManto', page: 236, quote: 'DW 20 … 150 kN' },
  // einseitig bedienbare Anker der Rahmenschalung (konisch, durch das Element): nur Wanddicken 15–40 cm, nur mit ihrem
// System (only) an der zweihäuptigen Wand
  dokaPlus20: { name: ['Doka Ankerstab 20,0 einseitig (Framax Xlife plus)', 'Doka form tie 20.0 one-sided (Framax Xlife plus)'], d: 20, F: 152, only: ['doka-framax-plus'], doc: 'dokaFramaxPlus', page: 54, quote: 'Permissible load-bearing capacity: 152 kN', note: ['nur Wanddicke 15 bis 40 cm', 'wall thickness 15 to 40 cm only'] },
  periMX15: { name: ['PERI MX 15 Anker (MAXIMO)', 'PERI MX 15 tie (MAXIMO)'], d: 15, F: 100, only: ['peri-maximo'], doc: 'periMaximo', page: '7, 31', quote: 'MX 15 … permissible tension force 100 kN; wall thickness ≤ 40 cm', note: ['nur Wanddicke bis 40 cm', 'wall thickness up to 40 cm only'] },
};

// Tragkraft eines DYWIDAG-Stabs zum Gewinde des Dübels (Stützbock: Stab passend zum Dübel)
// Ankerstab wählbar? Einseitige Anker nur mit ihrer Rahmenschalung an der zweihäuptigen Wand
export const tieAllowed = (id, m) => { const t = TIES[id]; return !!t && (!t.only || (m.system.form === 'panel' && m.system.kind === 'double' && m.pressure.plan.kind !== 'column' && t.only.includes(m.system.panel.type))); };

export const barForThread = (d) => Object.values(TIES).find((t) => t.doc === 'dywidag' && t.d === d);

// Holzschalungsträger: zulässige Werte M [kNm], Q [kN], Biegesteifigkeit EI [kNm²]; Masse für die Skizze [mm]
// (Höhe h, Gurt bf × tf, Steg tw). „h20“ = Musterlösung 4.1 (wie bisher).
export const BEAMS = {
  h20: { name: ['Holzschalungsträger H 20 (Musterlösung 4.1)', 'Timber formwork beam H 20 (model solution, task 4.1)'], M: 5, Q: 11, EI: 450, h: 200, bf: 80, tf: 40, tw: 27, doc: 'muster' },
  'doka-h20top': { name: ['Doka-Träger H20 top', 'Doka beam H20 top'], M: 5, Q: 11, EI: 450, kg: 4.4, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 17, quote: 'Permitted shear force Q 11.0 kN, permitted moment M 5.0 kNm, flexural stiffness EI 450 kNm2' },
  'doka-h20eco': { name: ['Doka-Träger H20 eco', 'Doka beam H20 eco'], M: 5, Q: 11, EI: 450, kg: 4.7, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 19, quote: 'Permitted shear force Q 11.0 kN, permitted moment M 5.0 kNm, flexural stiffness EI 450 kNm2' },
  'doka-h20pro': { name: ['Doka-Träger H20 pro', 'Doka beam H20 pro'], M: 5, Q: 11, EI: 450, kg: 4.4, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 18, quote: 'Permitted shear force Q 11.0 kN, permitted moment M 5.0 kNm, flexural stiffness EI 450 kNm2' },
  'doka-xt20': { name: ['Doka-Träger XT20', 'Doka beam XT20'], M: 7, Q: 15, EI: 585, kg: 5.0, h: 200, bf: 80, tf: 40, tw: 23.3, doc: 'dokaBeams', page: 16, quote: 'Perm. shear force Q 15.0 (16.5) kN, perm. moment M 7.0 kNm, flexural stiffness EI 585 kNm2', note: ['Q = 15 kN; 16.5 kN nur mit den Auflagerbedingungen der Zulassung Z-9.1-920', 'Q = 15 kN; 16.5 kN only with the support conditions of approval Z-9.1-920'] },
  // GT 24: Gitterträger (Gurte 80 × 60, Höhe 240). Q = 13 kN: die aktuelle Broschüre nennt 14 kN für Druckstreben,
  // die ältere für Zugstreben 13 kN – hier der kleinere Wert
  'peri-gt24': { name: 'PERI GT 24', M: 7, Q: 13, EI: 887, A: 28, kg: 5.9, h: 240, bf: 80, tf: 60, tw: 0, lattice: true, doc: 'periGT24', page: 11, quote: 'Perm. Q on the compression struts QD = 14 kN, perm. bending moment M = 7 kNm, flexural stiffness 887 kNm2; QZ adm. = 13,0 kN (ältere Broschüre)', note: ['zul Q = 13 kN: kleinerer Wert aus Druckstreben (14 kN) und Zugstreben (13 kN, ältere Broschüre); M und A gelten bei Auflagerung in den Knoten', 'perm. Q = 13 kN: smaller of compression struts (14 kN) and tension struts (13 kN, older brochure); M and A apply when supported at the nodes'] },
  'hb-h20': { name: 'Hünnebeck H 20', M: 5, Q: 11, EI: 500, kg: 5.0, h: 200, bf: 80, tf: 40, tw: 0, doc: 'hbH20', page: 6, quote: 'Mzul = 5 kNm, Qzul = 11 kN, E • I = 500 kNm²' },
  'ulma-vm20': { name: 'ULMA VM-20', M: 5, Q: 11, EI: 461, kg: 4.6, h: 200, bf: 80, tf: 40, tw: 26.8, doc: 'ulmaBeams', page: 4, quote: 'Q adm 11.0 kN, M adm 5.0 kNm, Ix 4.613 cm4, E 10.000 N/mm²', note: ['EI = E · Ix = 10 000 N/mm² · 4613 cm⁴ = 461 kNm² (berechnet, im Katalog nicht genannt)', 'EI = E · Ix = 10,000 N/mm² · 4613 cm⁴ = 461 kNm² (calculated, not stated in the catalogue)'] },
  'peri-vt20': { name: 'PERI VT 20 Alpha 3S', M: 5, Q: 11, EI: 460, A: 22, h: 200, bf: 80, tf: 40, tw: 27, doc: 'periVT20', quote: 'zul. M = 5,0 kNm, zul. Q = 11 kN, EIx = 460 kNm2, Masse 80 × 40/120/40, Steg 27' },
};
export const DESIGN_FACTOR = 1.5; // Bemessungswert = 1.5 · zulässiger Wert

// Schalhaut als Streifen 1 m: Dicke t [mm], Bemessungswerte f_m,d und f_v,d [N/mm²], E-Modul [N/mm²].
// „muster21“ = Mehrschichtenplatte 21 mm der Musterlösung 4.1 (wie bisher); eigene Werte unter „custom“.
// Platten der Hersteller: charakteristische Festigkeit f_m,k (parallel zur Faser der Decklage, Decklage quer zu den
// Trägern) und Rollschub f_r,k; Bemessungswert f_d = k_mod · f_k / γ_M mit k_mod = 0.9 und γ_M = 1.3 wie in den
// zulässigen Werten von Doka (Formwork sheets, S. 6). fv = null: kein freier Schubwert, Schub nicht nachgewiesen.
// E = mittlerer Biege-E-Modul; bei Doka 3-SO aus EI je m: E = EI / (t³/12).
export const SHEET_KMOD = 0.9;
export const SHEET_GAMMA_M = 1.3;
const sheetD = (fk) => (fk === null ? null : Math.round(((SHEET_KMOD * fk) / SHEET_GAMMA_M) * 100) / 100);
const eFromEI = (EI, t) => Math.round(EI / ((t / 1000) ** 3 / 12) / 1000);
export const SHEETS = {
  muster21: { name: ['Mehrschichtenplatte 21 mm (Musterlösung 4.1)', 'Multi-ply board 21 mm (model solution, task 4.1)'], t: 21, fm: 18.47, fv: 5.12, E: 6610, doc: 'muster' },
  'doka-3so21': { name: ['Doka-Schalungsplatte 3-SO 21 mm', 'Doka formwork sheet 3-SO 21 mm'], t: 21, fmk: 30, fvk: null, EI: 7.2, fm: sheetD(30), fv: null, E: eFromEI(7.2, 21), doc: 'doka3SO', page: 1, quote: 'fm 30 (charakteristische Biegefestigkeit), EI 7,2 kNm²/m, parallel zur Faserrichtung' },
  'doka-3so27': { name: ['Doka-Schalungsplatte 3-SO 27 mm', 'Doka formwork sheet 3-SO 27 mm'], t: 27, fmk: 25, fvk: null, EI: 14.0, fm: sheetD(25), fv: null, E: eFromEI(14.0, 27), doc: 'doka3SO', page: 1, quote: 'fm 25 (charakteristische Biegefestigkeit), EI 14,0 kNm²/m, parallel zur Faserrichtung' },
  'upm-birch21': { name: ['Birke-Filmsperrholz 21 mm (UPM WISA-Form Birch)', 'Birch film-faced plywood 21 mm (UPM WISA-Form Birch)'], t: 21, fmk: 39.4, fvk: 2.6, fm: sheetD(39.4), fv: sheetD(2.6), E: 9858, doc: 'upmWisa', page: 3, quote: 'fm ∥ 39,4, Rollschub fr ∥ 2,6 (charakteristisch), Em ∥ 9858 (Mittelwert), 15 Furniere', note: ['gleicher Wertesatz bei Doka Dokaplex und Xface 21 mm (f_m, E nach Handbuch für finnisches Sperrholz)', 'same set of values for Doka Dokaplex and Xface 21 mm (f_m, E per the Handbook of Finnish Plywood)'] },
};

// Rahmenschalung (Wand): Elemente des Herstellers mit festen Ankerstellen, ohne Träger und Gurte.
// pzul = zulässiger Frischbetondruck [kN/m²] nach Unterlage (gilt mit der dort genannten Ankerung und Ebenheit),
// heights: Elementhöhe h [m] mit den Ankerlagen z [m ab Unterkante des Elements], stack: Höhen, die aufgestockt
// werden dürfen (oben auf ein anderes Element), a = waagrechter Ankerabstand [m] bei Ankerung im Elementstoss bzw.
// im Raster der Unterlage, w = Breite des Standardelements [m] für die Ansicht, tie = Ankerstab nach Unterlage.
// Ankerlagen aus den bemassten Zeichnungen der Elementhöhen; Anker im Rahmenprofil am Elementstoss (Doka: „immer
// im grösseren Element ankern“), darum waagrecht a = Breite des Standardelements. Bewusst nicht aufgenommen (Prüfung
// 12.12., 14.12.): PERI TRIO 2.70 (ohne bemasste Ankerlagen; TRIO 330 siehe unten), Hünnebeck RASTO/TAKKO (Ankerhöhen nicht bemasst),
// ULMA ORMA/COMAIN und Alsina Alisply (nur Kataloge), RMD Kwikform (Unterlagen nur nach Formular), PERI DUO (p_zul
// fehlt), MEVA StarTec (gleiche Höhen wie StarTec XT, 60 kN/m² wie Framax).
// combos = stehende Aufstockungen [unten, oben], wenn die Unterlage nur diese zeigt (sonst jede Höhe aus stack auf
// ein gleich hohes oder höheres Element). xa = Anker im Element an diesen Stellen ab dem Elementrand (zwei je
// Element, a = w/2), look = Zeichenstil in der Skizze (figure-panel.js).
// lying = liegende Aufstockung: auf das stehende Element der Höhe on kommen liegende Elemente (Höhen b von unten nach
// oben). Ein liegendes Element ist so lang wie ein stehendes hoch (len) und hat seine Anker dort, wo das stehende sie
// in der Höhe hat: waagrecht xa ab dem Elementende, zwei je Element, darum Einflussbreite je Anker len/2. Ankerlage
// z ab Oberkante des stehenden Elements (leer: liegendes Element ohne Anker). Nur Aufbauten, die die Unterlage zeigt.
const FRAMAX_GEO = {
  a: 1.35, w: 1.35, heights: [{ h: 2.7, z: [0.575, 2.125] }, { h: 1.35, z: [0.575] }], stack: [1.35], doc: 'dokaFramax',
  // Doka S. 25 „Framax Xlife-Element 2,70m“: Schalungshöhe 300 cm (liegend 30, ohne Anker), 315, 330 und 360 cm
  // (liegend 45 bis 90, Anker an der Oberkante des liegenden Elements, waagrecht an seinen Ankerstellen 57,5/155)
  lying: {
    on: 2.7, len: 2.7, xa: [0.575, 2.125],
    sets: [{ b: [0.3], z: [] }, { b: [0.45], z: [0.45] }, { b: [0.6], z: [0.6] }, { b: [0.9], z: [0.9] }],
    quote: 'Schalungshöhe: 300 cm (30 / 270); Schalungshöhe: 315, 330 und 360 cm (45 – 90 / 270)',
  },
};
// MAXIMO: Elemente 2.40 breit, Anker im Element (S. 188, 195), stehend aufgestockt 2.70 + 2.70 und 3.30 + 3.30
const MAXIMO_GEO = {
  a: 1.2, w: 2.4, xa: [0.54, 1.86], look: 'domino', doc: 'periMaximo', page: '7, 137, 182, 188, 195',
  heights: [{ h: 3.3, z: [0.45, 1.65, 2.85] }, { h: 2.7, z: [0.6, 2.1] }], combos: [[2.7, 2.7], [3.3, 3.3]],
};
// TRIO 330 (UK): Elemente 2.40 breit, Anker im Element bei 54/186 cm ab Rand, Höhen 3.30 (Reihen 1 + 3) und 1.20
const TRIO_GEO = {
  a: 1.2, w: 2.4, xa: [0.54, 1.86], look: 'domino', doc: 'periTrio', page: '4, 23, 72, 74, 78, 83',
  heights: [{ h: 3.3, z: [0.575, 2.125] }, { h: 1.2, z: [0.2, 1.0] }], combos: [],
};
export const PANELS = {
  'doka-framax': { ...FRAMAX_GEO, name: 'Doka Framax Xlife', pzul: 60, tie: 'doka15', page: '16, 18, 25, 38', cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 7', 'with flatness to DIN 18202 table 3 line 7'], quote: '60 kN/m² vollflächiger Frischbetondruck … DIN 18202 Tabelle 3 Zeile 7; Elementhöhe 270: 57,5 / 155,0 / 57,5 cm' },
  'doka-framax80': { ...FRAMAX_GEO, name: ['Doka Framax Xlife, Ankersystem 20,0', 'Doka Framax Xlife, tie system 20.0'], pzul: 80, tie: 'doka20', page: '16, 18, 25, 38', cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 6, Ankersystem 20,0', 'with flatness to DIN 18202 table 3 line 6, tie system 20.0'], quote: '80 kN/m² vollflächiger Frischbetondruck … Tabelle 3 Zeile 6 (Ankersystem 20,0 verwenden)' },
  'doka-frami': { name: 'Doka Frami Xlife', pzul: 40, tie: 'doka15', a: 0.9, w: 0.9, heights: [{ h: 2.7, z: [0.45, 1.75] }, { h: 1.2, z: [0.385] }], stack: [1.2], doc: 'dokaFrami', page: '14, 16', cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 6, auch aufgestockt; schmalere Elemente laut Unterlage bis 70 kN/m²', 'with flatness to DIN 18202 table 3 line 6, also stacked; narrower panels up to 70 kN/m² per the document'], quote: 'σhk,max = 40 kN/m² … Ebenheitstoleranzen nach DIN 18202 Tabelle 3 Zeile 6; Elementhöhe 270: 45,0 / 130,0 cm' },
  'peri-domino': {
    name: 'PERI DOMINO D 250', pzul: 60, tie: 'peri15', a: 1.0, w: 1.0, heights: [{ h: 2.5, z: [0.53, 1.97] }], stack: [2.5], doc: 'periDomino', page: '7, 33, 56',
    // Anleitung A13 „Height Extensions“ (PDF-Seite 33, bis h = 5.00 m): Bild A13.01–A13.03 zwei stehende D 250
    // übereinander, jedes mit seinen Ankerstellen; Bild A13.05 2.50 m + liegend 100 cm + 25 cm = 3.75 m, Anker im
    // unteren Randprofil jedes liegenden Elements (am waagrechten Stoss), waagrecht 530/1970 mm ab Elementende
    // (Bild ohne Höhenmass: Lage am Stoss angenommen), Oberkante ohne Anker
    lying: { on: 2.5, len: 2.5, xa: [0.53, 1.97], sets: [{ b: [1.0, 0.25], z: [0, 1.0] }], quote: 'Extension guidelines for horizontal pre-assembly up to h = 5.00 m; Fig. A13.05: 2.50 m + 100 cm + 25 = 3.75 m' }, cond: ['Stahlelement, konstanter Druck', 'steel panel, constant pressure'], quote: 'DOMINO D 250 Steel … Constant pressure 60.0 kN/m²; Panel D 250 × 100: 530 / 1440 / 530',
  },
  // Framax Xlife plus: grosse Elemente 2.70 breit, Anker im Element (S. 21: 2.70 breit bei 57.5/215.5 cm ab Rand),
  // einseitig bedienbarer Ankerstab 20,0. Elemente 3.00 hoch nur bis 75 kN/m² und 1.35 hoch nur liegend: nicht
  // aufgenommen. Stehend aufgestockt nach S. 30, 46, 49, 50: 2.70 + 2.70, 3.30 + 2.70, 3.30 + 3.30.
  'doka-framax-plus': {
    name: 'Doka Framax Xlife plus', pzul: 80, tie: 'dokaPlus20', a: 1.35, w: 2.7, xa: [0.575, 2.125], look: 'framax',
    heights: [{ h: 3.3, z: [0.47, 1.65, 2.83] }, { h: 2.7, z: [0.575, 2.125] }], combos: [[2.7, 2.7], [3.3, 2.7], [3.3, 3.3]], doc: 'dokaFramaxPlus', page: '18, 21, 30, 46, 54',
    cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 6; Ankerstab 20,0 einseitig, Wanddicke 15 bis 40 cm', 'with flatness to DIN 18202 table 3 line 6; form tie 20.0 one-sided, wall thickness 15 to 40 cm'],
    quote: '80 kN/m² … DIN 18202 Table 3 line 6 (75 kN/m² in the case of 3.00 m high panels); 2.70 m: 57.5 / 155 / 57.5 cm, 3.30 m: 47 / 118 / 118 / 47 cm; centred form ties',
  },
  // MAXIMO MX 15: Anker im Element (S. 188, 195: 2.40 breit bei 54/186 cm ab Rand). 60 kN/m² gilt für gleichmässige
  // Last (bei Dreieckslast 67.5 bzw. 80) – hier der kleinere Wert. Stehend aufgestockt: 2.70 + 2.70 (S. 137),
  // 3.30 + 3.30 (S. 182). Mit Ankersystem DW 20 nach derselben Tabelle (S. 7) 80 kN/m² für 2.70 und 3.30, Ebenheit
  // Zeile 7, alle Wanddicken: der Stab DW 20 geht durch dieselben Ankerstellen im Element (S. 37, Bild A5.18, 150 kN);
  // nur der Einbau steht in der Anleitung MAXIMO MX 18, die Werte stehen hier. Der Anker MX 18 (140 kN) fehlt in der
  // Drucktabelle der MX-15-Elemente: nicht aufgenommen.
  'peri-maximo': {
    ...MAXIMO_GEO, name: 'PERI MAXIMO MX 15', pzul: 60, tie: 'periMX15',
    cond: ['gleichmässig verteilter Druck, Ebenheit nach DIN 18202 Tabelle 3 Zeile 7; MX 15 nur Wanddicke bis 40 cm', 'uniformly distributed pressure, flatness to DIN 18202 table 3 line 7; MX 15 wall thickness up to 40 cm only'],
    quote: 'MX 15 / DW 15: 60 kN/m² (constant load), DIN 18202 Table 3 line 7; MX 270×240: 600/1500/600, MX 330×240: 450/1200/1200/450; ties 540/1320/540',
  },
  'peri-maximo80': {
    ...MAXIMO_GEO, name: ['PERI MAXIMO, Ankersystem DW 20', 'PERI MAXIMO, tie system DW 20'], pzul: 80, tie: 'peri20', page: '7, 37, 137, 182, 188, 195',
    cond: ['gleichmässig verteilter Druck, Ebenheit nach DIN 18202 Tabelle 3 Zeile 7; Ankerstab DW 20 durch die Ankerstellen im Element (Einbau nach Anleitung MAXIMO MX 18)', 'uniformly distributed pressure, flatness to DIN 18202 table 3 line 7; tie rod DW 20 through the tie points in the panel (fitted per the MAXIMO MX 18 instructions)'],
    quote: 'Tie System DW 20: constant uniformly distributed load 2.70 m 80.0 kN/m², 3.30 m 80.0 kN/m²; DW20, permissible tie load = 150; Tie System DW 20 must be mounted as described in the MAXIMO MX 18 Instructions',
  },
  // TRIO 330 nach der UK-Anleitung 01/2017: Elemente 3.30 × 2.40 und 1.20 × 2.40 mit bemassten Ankerstellen im Element
  // (S. 78: 540/1320/540 breit, Reihen 575/1075/475/600/575 hoch; S. 83: 25/175/800/175/25). Bei 3.30 m Betonierhöhe
  // „only anchor rows 1 + 3“ (S. 72): z = 0.575 und 2.125. Druck nach S. 4 für TRIO 330: 82.5 hydrostatisch (Zeile 7),
  // konstant 75.0 (Zeile 7) und 83.0 kN/m² (Zeile 6); ab 61 kN/m² DW 20 (S. 23). Darum zwei Einträge wie bei Framax:
  // DW 15 bis 60 kN/m² (Zeile 7) und DW 20 mit 83 kN/m² (Zeile 6). Das Element 1.20 allein erreicht höchstens
  // 30 kN/m². DW 15 hat nach S. 23 100 kN, hier 90 kN nach der PERI-Ankerbroschüre (auf der sicheren Seite).
  // Aufstockungen nur nach dem „TRIO Poster 330“ (S. 74), das nicht vorliegt: nur einzelne Elemente. TRIO 2.70 ist in
  // dieser Ausgabe nicht bemasst (Druck 56/81 kN/m² nach S. 4): nicht aufgenommen.
  'peri-trio': {
    ...TRIO_GEO, name: ['PERI TRIO 330, Ankerstab DW 15', 'PERI TRIO 330, tie rod DW 15'], pzul: 60, tie: 'peri15',
    cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 7; Ankerstab DW 15, ab 61 kN/m² DW 20; nur einzelne Elemente (Aufstockung nach TRIO Poster 330)', 'with flatness to DIN 18202 table 3 line 7; tie rod DW 15, DW 20 from 61 kN/m²; single panels only (extensions per the TRIO poster 330)'],
    quote: 'For higher concrete pressures of 61 kN/m² and more, the DW 20 is used; TRIO 330 Constant pressure 75.0 kN/m² line 7; For concreting height 3.30 m, only anchor rows 1 + 3 are to be used',
  },
  'peri-trio83': {
    ...TRIO_GEO, name: ['PERI TRIO 330, Ankerstab DW 20', 'PERI TRIO 330, tie rod DW 20'], pzul: 83, tie: 'peri20',
    cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 6 (Zeile 7: 75 kN/m²), Ankerstab DW 20; nur einzelne Elemente (Aufstockung nach TRIO Poster 330)', 'with flatness to DIN 18202 table 3 line 6 (line 7: 75 kN/m²), tie rod DW 20; single panels only (extensions per the TRIO poster 330)'],
    quote: 'TRIO 330 Constant pressure 83.0 kN/m² line 6; Tie System DW 20 Permissible load 150 kN according to DIN 18216; Panel TR 330 x 240: 575/1075/475/600/575, 540/1320/540',
  },
  // Paschal LOGO.3: Anker im Element (S. 10: 2.40 breit bei 50/190 cm ab Rand, 2.70 hoch bei 56.5/213.5 cm).
  // Aufgestockt 2.70 + 2.70 (S. 100, 108); Elemente 1.35 hoch nicht aufgenommen (Anker „links oder rechts vom
  // Elementstoss“, ohne Mass). Ankerstab DW 15 mit 90 kN nach dem Handbuch (S. 2).
  'paschal-logo3': {
    name: 'Paschal LOGO.3', pzul: 70, tie: 'dw15', a: 1.2, w: 2.4, xa: [0.5, 1.9], look: 'framax',
    heights: [{ h: 2.7, z: [0.565, 2.135] }], combos: [[2.7, 2.7]], doc: 'paschalLogo', page: '6, 10, 100',
    cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 6; Ankerstab DW 15 (90 kN, Handbuch LOGO.3 S. 2)', 'with flatness to DIN 18202 table 3 line 6; tie rod DW 15 (90 kN, LOGO.3 manual p. 2)'],
    quote: 'maximum permissible fresh concrete pressure is 70 kN/m²; 270: 56.5 / 157 / 56.5 cm; 240 wide: 50 / 140 / 50 cm',
  },
  // NOEtop: Anker im Stoss („Verspannungsplatte muss die Last auf beide Tafelrahmen verteilen“, S. 25), Breite bis
  // 1.325 (S. 89/90). Ankerlagen S. 90. Aufgestockt 2.65 + 2.65 und 3.31 + 3.31 (S. 40), mit Tafel 1.325 (S. 39).
  // Eine Ebenheitszeile nennt die Anleitung nicht.
  'noe-top': {
    name: ['NOE NOEtop, Anker Ø15', 'NOE NOEtop, tie Ø15'], pzul: 60, tie: 'dw15', a: 1.325, w: 1.325, look: 'framax',
    heights: [{ h: 3.31, z: [0.55, 2.1, 3.0825] }, { h: 2.65, z: [0.55, 2.1] }, { h: 1.325, z: [0.2275, 1.0975] }],
    combos: [[2.65, 2.65], [3.31, 3.31], [2.65, 1.325], [3.31, 1.325]], doc: 'noeTop', page: '18, 25, 39, 40, 90',
    cond: ['Ankerstab Ø15 (91 kN massgebend, hier 90 kN); Ebenheit in der Anleitung nicht genannt', 'tie rod Ø15 (91 kN governing, 90 kN used here); flatness not stated in the instructions'],
    quote: 'Verspannung ø15 mm – zul. Betondruck 60 kN/m² nach DIN 18218; Zul. Belastung des Ankerstabes von 91 kN maßgebend; 2650: 550/1550/550, 3310: 550/1550/982,5/227,5',
  },
  'noe-top88': {
    name: ['NOE NOEtop, Anker Ø20', 'NOE NOEtop, tie Ø20'], pzul: 88, tie: 'dw20', a: 1.325, w: 1.325, look: 'framax',
    heights: [{ h: 3.31, z: [0.55, 2.1, 3.0825] }, { h: 2.65, z: [0.55, 2.1] }, { h: 1.325, z: [0.2275, 1.0975] }],
    combos: [[2.65, 2.65], [3.31, 3.31], [2.65, 1.325], [3.31, 1.325]], doc: 'noeTop', page: '18, 25, 39, 40, 90, 100',
    cond: ['Ankerstab Ø20 (160 kN nach DIN 18216, S. 100); Ebenheit in der Anleitung nicht genannt', 'tie rod Ø20 (160 kN to DIN 18216, p. 100); flatness not stated in the instructions'],
    quote: 'ø20 mm – 88 kN/m² nach DIN 18218; ø20: 160 kN nach DIN 18216',
  },
  // MEVA Mammut XT: 100 kN/m² mit Ankerstäben 160 kN (XT-27), Ebenheit Zeile 7 (XT-28). Masse aus dem
  // Produktverzeichnis (XT-88, XT-90): Anker im Element 55 cm ab jedem Rand. Aufstocken ist erlaubt (XT-12), aber
  // ohne gezeigte Kombination: nur einzelne Elemente aufgenommen.
  'meva-mammut-xt': {
    name: 'MEVA Mammut XT', pzul: 100, tie: 'dw20', a: 1.25, w: 2.5, xa: [0.55, 1.95], look: 'framax',
    heights: [{ h: 3.5, z: [0.55, 1.75, 2.95] }, { h: 2.5, z: [0.55, 1.95] }], combos: [], doc: 'mevaMammutXT', page: 'XT-27, XT-28; Produktverzeichnis XT-88, XT-90',
    cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 7, Ankerstäbe mit 160 kN; nur einzelne Elemente (Aufstockung nach der Unterlage)', 'with flatness to DIN 18202 table 3 line 7, tie rods of 160 kN; single panels only (extensions per the document)'],
    quote: '100 kN/m² (bei Verwendung von Ankerstäben mit einer zulässigen Gebrauchslast von 160 kN); 350: 55/175/295, 250: 55/195; 250 breit: Anker 55 cm ab Rand',
  },
  // Hünnebeck MANTO (G3): Anker im Stoss am langen Randprofil; Grosstafel 2.40 mit Ankern auch am Mittelprofil, also
  // waagrecht etwa alle 1.20 m (S. 49/52, 82). p_zul für konstanten Druck (aufgestockte Tafel) mit DW 20, Zeile 5/6
  // (S. 236). Oberster Anker der Tafeln 3.30 und 1.20 in der Öffnung an der Oberkante (Kette 24 mm, S. 49/52; ein
  // Detail nennt 28 mm). Aufgestockt 2.70 + 1.20, 2.70 + 2.70 (S. 84), 3.30 + 1.20 (S. 88).
  'hb-manto': {
    name: ['Hünnebeck MANTO, Ankerstab DW 20', 'Hünnebeck MANTO, tie rod DW 20'], pzul: 80, tie: 'hb20', a: 1.2, w: 1.2, look: 'framax',
    heights: [{ h: 3.3, z: [0.53, 2.17, 3.276] }, { h: 2.7, z: [0.53, 2.17] }, { h: 1.2, z: [0.53, 1.176] }],
    combos: [[2.7, 1.2], [2.7, 2.7], [3.3, 1.2]], doc: 'hbManto', page: '49, 52, 84, 88, 236',
    cond: ['konstanter Druck, Ebenheit nach DIN 18202 Tabelle 3 Zeile 5/6 (Zeile 7: 3.30 nur 65, 2.70 nur 63 kN/m²), Ankerstab DW 20', 'constant pressure, flatness to DIN 18202 table 3 line 5/6 (line 7: 3.30 only 65, 2.70 only 63 kN/m²), tie rod DW 20'],
    quote: 'Konstant (aufgestockte Tafel), DW 20: 80 kN/m² … Tabelle 3 Zeile 5/6; 2700: 530/1640/530, 3300: 530/1640/1106/24',
  },
  // DokaXlight: Aluminium, von Hand versetzbar, Anker im Stoss („always tie in the larger panel“), grösste Breite 0.75.
  // Element 1.00 hoch nicht aufgenommen (obere Ankerstelle in der Zeichnung unsicher). Aufgestockt: 1.50 + 1.50,
  // 3.00 + 1.50 (S. 43, 44).
  'doka-xlight': {
    name: 'DokaXlight', pzul: 50, tie: 'doka15', a: 0.75, w: 0.75, look: 'frami',
    heights: [{ h: 3.0, z: [0.385, 1.5, 2.615] }, { h: 1.5, z: [0.32, 1.18] }], stack: [1.5], doc: 'dokaXlight', page: '14, 15, 22, 43, 44',
    cond: ['bei Ebenheit nach DIN 18202 Tabelle 3 Zeile 6', 'with flatness to DIN 18202 table 3 line 6'],
    quote: '50 kN/m² … DIN 18202 Table 3 line 6; 3.00 m: 38.5 / 111.5 / 111.5 / 38.5 cm, 1.50 m: 32 / 86 / 32 cm; Always tie in the larger (wider) of the two panels',
  },
};

// Ankerstellen der Rahmenschalung längs der Wand: in jedem Elementstoss und an beiden Enden (Elemente der
// Standardbreite w, das letzte als Ausgleich kürzer)
export function panelTieRow(L, w) {
  const nE = Math.max(1, Math.ceil(L / w - 1e-9));
  const joints = Array.from({ length: nE - 1 }, (_, i) => Math.round((i + 1) * w * 1e6) / 1e6);
  // Ausgleich unter 5 cm am Ende: kein eigenes Element, der Anker im letzten Stoss genügt (sonst zwei Anker 1 cm nebeneinander)
  const tiny = nE > 1 && L - joints[joints.length - 1] < 0.05 - 1e-9;
  const xs = tiny ? [0, ...joints.slice(0, -1), L] : [0, ...joints, L];
  return { n: xs.length, nE, w, xs, joints, L, panel: true, s: w, r: 0, edge: Math.min(w, L) / 2 };
}

// Ankerstellen der Rahmenschalung: im Elementstoss (panelTieRow) oder im Element an den Stellen xa ab dem Elementrand
// (panel.xa; zwei je Element der Standardbreite w, Einflussbreite je Anker w/2 – gleiche Reihe wie liegende Elemente)
export function panelTies(L, panel) {
  if (!panel.xa) return panelTieRow(L, panel.w);
  return { ...lyingTieRow(L, { len: panel.w, xa: panel.xa }), w: panel.w, panel: true, inner: true };
}

// Ankerstellen liegender Elemente längs der Wand: Elemente der Länge len ab dem linken Ende, je Element zwei Anker
// an den Stellen xa (soweit mindestens 0.10 m vor dem Wandende). Das letzte Element ist als Ausgleich kürzer: Bleibt
// hinter dem letzten Anker mehr als der Randabstand xa[0], kommt einer im Randabstand vor dem Ende dazu. So trägt
// kein Anker mehr als die Einflussbreite len/2.
export function lyingTieRow(L, ly) {
  const nE = Math.max(1, Math.ceil(L / ly.len - 1e-9));
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const xs = [];
  for (let k = 0; k < nE; k++) for (const x of ly.xa) if (k * ly.len + x <= L - 0.1 + 1e-9) xs.push(r6(k * ly.len + x));
  if (!xs.length) xs.push(r6(L / 2));
  // Randanker nur, wenn er mindestens 0.10 m neben dem letzten liegt (sonst zwei Anker fast an derselben Stelle)
  else if (L - xs[xs.length - 1] > ly.xa[0] + 1e-9 && L - ly.xa[0] - xs[xs.length - 1] >= 0.1 - 1e-9) xs.push(r6(L - ly.xa[0]));
  const joints = Array.from({ length: nE - 1 }, (_, i) => Math.round((i + 1) * ly.len * 1e6) / 1e6);
  return { n: xs.length, nE, len: ly.len, xa: ly.xa, xs, joints, L, a: ly.len / 2 };
}

// Mögliche Aufbauten eines Systems: ein Element, zwei stehende übereinander (unten das höhere) oder ein stehendes mit
// liegender Aufstockung (panel.lying). Je Aufbau Gesamthöhe h, Teilhöhen parts (lying: welche liegen) und alle
// Ankerlagen z ab Unterkante; levels je Ankerlage: liegend (Anker an den Stellen des liegenden Elements) oder nicht.
// Liegende Teile haben im Schlüssel ein L: '2.70+L0.45'.
// Länge mit zwei Stellen, mit drei, wenn sie nicht auf den Zentimeter aufgeht (NOE-Element 1.325 m, Aufbau 3.975 m;
// Rechenrunde 24.12.: vorher „1.32“ bzw. „3.98“)
export const lenText = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? v.toFixed(2) : v.toFixed(3));
export function panelStacks(panel) {
  if (!panel) return [];
  const hs = panel.heights;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  // id: Elementhöhen mit den nötigen Stellen („2.65+1.325“); old: Kennung mit zwei Stellen aus älteren Dateien und Links
  const make = (parts, lying, z, lyingZ = []) => {
    const levels = [...z.map((x) => ({ z: x, lying: false })), ...lyingZ.map((x) => ({ z: x, lying: true }))].sort((p, q) => p.z - q.z);
    const idOf = (txt) => parts.map((h, i) => `${lying[i] ? 'L' : ''}${txt(h)}`).join('+');
    return { id: idOf(lenText), old: idOf((h) => h.toFixed(2)), parts, lying, h: r3(parts.reduce((s2, x) => s2 + x, 0)), z: levels.map((l) => l.z), levels };
  };
  const out = hs.map((e) => make([e.h], [false], [...e.z]));
  for (const lo of hs) {
    for (const up of hs) {
      if (panel.combos ? !panel.combos.some(([a, b]) => Math.abs(a - lo.h) < 1e-9 && Math.abs(b - up.h) < 1e-9) : up.h > lo.h + 1e-9 || !(panel.stack || []).includes(up.h)) continue;
      out.push(make([lo.h, up.h], [false, false], [...lo.z, ...up.z.map((z) => r3(lo.h + z))]));
    }
  }
  const ly = panel.lying;
  const base = ly ? hs.find((e) => Math.abs(e.h - ly.on) < 1e-9) : null;
  if (base) {
    for (const set of ly.sets) {
      out.push(make([base.h, ...set.b], [false, ...set.b.map(() => true)], [...base.z], set.z.map((z) => r3(base.h + z))));
    }
  }
  // nur Aufbauten mit mindestens zwei Ankerlagen: mit einer allein ist die Schalung in der Rechnung nicht gehalten
  // (der Fuss liegt frei); ein einzelnes niedriges Element braucht die Fussverankerung nach der Unterlage
  return out.filter((x) => x.z.length >= 2).sort((x, y) => x.h - y.h || x.parts.length - y.parts.length);
}

// Aufbau als Text: „2.70 + 1.35 m“, liegende Teile mit „liegend“
export function stackText(st) {
  const stand = st.parts.filter((_, i) => !st.lying[i]).map(lenText);
  const lie = st.parts.filter((_, i) => st.lying[i]).map(lenText);
  return `${stand.join(' + ')} m${lie.length ? ` + ${lie.join(' + ')} m ${L('liegend', 'horizontal')}` : ''}`;
}

// Aufbau aus der Eingabe: 'auto' = niedrigstes einzelnes Element, das die Betonierhöhe H erreicht, sonst der
// niedrigste aufgestockte Aufbau; sonst der gewählte (null: nicht vorhanden)
export function panelStack(panel, id, H) {
  const all = panelStacks(panel);
  if (id !== 'auto') return all.find((x) => x.id === id) || all.find((x) => x.old === id) || null;
  return all.find((x) => x.parts.length === 1 && x.h >= H - 1e-9) || all.find((x) => x.h >= H - 1e-9) || null;
}

// Rahmenschalung nur bei Wänden mit Ankern durch die Wand oder rückverankert (nicht mit Stützbock, nicht bei Stützen)
// Rahmenschalung an der Wand: zweihäuptig, rückverankert oder mit Stützböcken (dann Riegel auf Höhe der Ankerlagen)
export const usesPanel = (m) => m.system.form === 'panel' && m.pressure.plan.kind !== 'column' && !!PANELS[m.system.panel.type];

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
// Je Name gemerkt (die Profiltabelle ändert sich nicht; die Suche in fixit.js fragt jedes Profil hundertfach);
// zurück kommt jedes Mal eine eigene Kopie.
const sectionCache = new Map();
export function walerSection(name) {
  if (!familyOfName(name)) return null;
  if (!sectionCache.has(name)) {
    const s = readWalerSection(name);
    if (!s) return null;
    sectionCache.set(name, s);
  }
  return { ...sectionCache.get(name) };
}
function readWalerSection(name) {
  let r;
  try {
    r = profileRecord(name);
  } catch {
    return null;
  }
  if (!r || !Number.isFinite(r.Iy)) return null;
  return { name, h: r.h, b: r.b, tw: r.tw, tf: r.tf, s: r.tw, I: r.Iy / 1e4, W: r.Wy / 1e3, S: r.Wply / 2e3, A: r.A / 100 };
}

// Gurte der Hersteller (Stahlriegel aus zwei U-Profilen mit Lochung, je Element ein Riegel):
// - PERI SRZ (VARIO GT 24): Wy und Iy nach PERI (= 2 × UPN), Schub mit S und Stegdicke des UPN-Profils; zulässige
//   Werte veröffentlicht PERI nur in nicht öffentlichen Tabellen, darum Nachweis mit f_y,k und γ_M aus der Eingabe.
// - Doka Mehrzweckriegel WS10 und WU12 (Top 50): Tabelle „Doka-Riegel“ je Riegellänge und Ankeraufteilung mit
//   zulässiger Riegellast q_R,k und charakteristischer Ankerkraft N_R,k (einzelnes Element mit zwei Kragarmen).
export const MAKER_WALERS = {
  'PERI SRZ U100': { maker: 'PERI', profile: 'UPN 100', count: 2, W: 82.4, I: 412, lengths: [0.95, 1.2, 1.45, 1.825, 1.95, 2.45, 2.95], doc: 'periVarioList', page: 48, quote: 'Steel Waler SRZ U100, l = 0.95 … 2.95 m; U100: Wy = 82.4 cm³, Iy = 412 cm⁴' },
  'PERI SRZ U120': { maker: 'PERI', profile: 'UPN 120', count: 2, W: 121.4, I: 728, lengths: null, doc: 'periVarioList', page: 48, quote: 'Steel Walers SRZ spec. length; U120: Wy = 121.4 cm³, Iy = 728 cm⁴' },
  'PERI SRZ U140': { maker: 'PERI', profile: 'UPN 140', count: 2, W: 172.8, I: 1210, lengths: null, doc: 'periVarioList', page: 48, quote: 'Steel Walers SRZ spec. length; U140: Wy = 172.8 cm³, Iy = 1210 cm⁴' },
  'Doka WS10 Top50': { maker: 'Doka', table: 0, doc: 'dokaTop50w', page: '90, 91', quote: 'Doka-Riegel: Riegellänge, Ankeraufteilung bei Normelementen, zul. Riegellast q_R,k, charakteristische Ankerkraft N_R,k' },
  'Doka WU12 Top50': { maker: 'Doka', table: 1, doc: 'dokaTop50w', page: '90, 91', quote: 'Doka-Riegel: Riegellänge, Ankeraufteilung bei Normelementen, zul. Riegellast q_R,k, charakteristische Ankerkraft N_R,k' },
};
export const WALER_MAKERS = ['PERI', 'Doka'];
export const makerWalerNames = (maker) => Object.keys(MAKER_WALERS).filter((k) => MAKER_WALERS[k].maker === maker);
export const isDokaWaler = (name) => !!(MAKER_WALERS[name] && MAKER_WALERS[name].maker === 'Doka');

// Doka Top 50 S. 90–91 „Doka-Riegel“: [Riegellänge m, Ankeraufteilung mm, WS10 q_R,k kN/m, WS10 N_R,k kN,
// WU12 q_R,k, WU12 N_R,k] (null: in der Tabelle „-“). Gilt für ein einzelnes Element mit zwei Kragarmen; nicht
// berücksichtigt sind Durchlaufwirkungen, Elementkombinationen, Ausgleiche, Abschalungen.
export const DOKA_WALER_ROWS = [
  [0.5, '250-250', 307, 154, null, null],
  [0.75, '200-350-200', 376, 141, null, null], [0.75, '375-375', 163, 122, null, null],
  [1.0, '250-500-250', 271, 136, 395, 198], [1.0, '500-500', 97, 97, 144, 144],
  [1.25, '250-750-250', 214, 134, 306, 191], [1.25, '625-625', 63, 79, 94, 118],
  [1.5, '300-900-300', 182, 137, 260, 195], [1.5, '750-750', 43, 65, 65, 98],
  [1.75, '300-1150-300', 102, 89, 152, 133],
  [2.0, '400-1200-400', 123, 123, 177, 177], [2.0, '450-1100-450', 112, 112, 163, 163], [2.0, '500-1000-500', 97, 97, 144, 144],
  [2.0, '525-950-525', 89, 89, 131, 131], [2.0, '275-725-725-275', 205, 154, 292, 219],
  [2.25, '450-1350-450', 97, 109, null, null], [2.25, '500-1250-500', 93, 105, null, null], [2.25, '550-1150-550', 81, 91, null, null],
  [2.25, '330-795-795-330', 184, 145, null, null],
  [2.5, '450-1600-450', 56, 70, 83, 104], [2.5, '500-1500-500', 79, 99, 117, 146], [2.5, '550-1400-550', 79, 99, 115, 144],
  [2.5, '625-1250-625', 63, 79, 94, 118], [2.5, '360-890-890-360', 157, 140, 226, 202],
  [2.75, '450-925-925-450', 115, 111, null, null], [2.75, '500-875-875-500', 96, 100, null, null], [2.75, '550-825-825-550', 81, 92, null, null],
  [3.0, '450-1050-1050-450', 113, 116, 165, 169], [3.0, '500-1000-1000-500', 96, 102, 140, 149], [3.0, '550-950-950-550', 81, 93, 119, 136],
  [3.0, '625-1750-625', 61, 92, 90, 135],
  [3.5, '450-1300-1300-450', 62, 86, 94, 131], [3.5, '500-1250-1250-500', 74, 93, 112, 141], [3.5, '550-1200-1200-550', 80, 95, 118, 140],
  [4.0, '450-1030-1040-1030-450', 109, 111, 162, 165], [4.0, '500-1000-1000-1000-500', 96, 101, 141, 148], [4.0, '550-1000-900-1000-550', 81, 92, 119, 136],
  [4.5, '450-1200-1200-1200-450', 94, 115, null, null], [4.5, '500-1150-1200-1150-500', 95, 111, null, null], [4.5, '550-1120-1160-1120-550', 80, 92, null, null],
  [5.0, '450-1400-1300-1400-450', 73, 102, null, null], [5.0, '500-1340-1320-1340-500', 78, 105, null, null], [5.0, '550-1325-1250-1325-550', 79, 101, null, null],
  [5.5, '450-1150-1150-1150-1150-450', 90, 105, null, null], [5.5, '500-1150-1100-1100-1150-500', 94, 104, null, null], [5.5, '550-1050-1150-1150-1050-550', 80, 98, null, null],
  [6.0, '450-1250-1300-1300-1250-450', 71, 93, null, null], [6.0, '500-1250-1250-1250-1250-500', 76, 96, null, null], [6.0, '550-1250-1200-1200-1250-550', 80, 96, null, null],
];

// Gurt je Element: bei der Wand mit Ankern (zwei- oder einhäuptig rückverankert), Trägerschalung; Doka-Riegel immer
// (deren Tabelle gilt je Element), sonst wenn gewählt
export function walerByElement(model) {
  const w = model.members && model.members.waler;
  if (!w || usesPanel(model) || model.pressure.plan.kind === 'column') return false;
  if (model.system.kind !== 'double' && model.system.kind !== 'back') return false;
  return isDokaWaler(w.profile) || w.mode === 'element';
}

// Zeilen der Doka-Tabelle für einen Riegel (nur mit Werten): { len, layout, qR, NR }
export function dokaWalerRows(name) {
  const w = MAKER_WALERS[name];
  if (!w || w.maker !== 'Doka') return [];
  return DOKA_WALER_ROWS.filter((r) => r[2 + 2 * w.table] !== null).map((r) => ({ len: r[0], layout: r[1], qR: r[2 + 2 * w.table], NR: r[3 + 2 * w.table] }));
}

// Ankeraufteilung „400-1200-400“ (mm) → Ankerstellen im Riegel [m ab dem Riegelende]
export function layoutTies(layout) {
  const seg = String(layout).split('-').map((x) => Number(x) / 1000);
  const xs = [];
  let x = 0;
  for (let i = 0; i < seg.length - 1; i++) {
    x += seg[i];
    xs.push(Math.round(x * 1e6) / 1e6);
  }
  return { xs, len: Math.round(seg.reduce((a, b) => a + b, 0) * 1e6) / 1e6 };
}

// Ankerstellen eines Riegels mit n Ankern, Kragarm c an beiden Enden, Felder dazwischen gleich
export function evenTies(len, n, c) {
  if (n === 1) return [len / 2];
  const sp = (len - 2 * c) / (n - 1);
  return Array.from({ length: n }, (_, i) => Math.round((c + i * sp) * 1e6) / 1e6);
}

// Querschnitt eines Gurts: Walzprofil (n Stück) oder PERI-Riegel (W, I nach PERI; S, t aus dem UPN-Profil). Doka:
// keine Querschnittswerte veröffentlicht (Nachweis über die Tabelle).
export function walerCross(name, count) {
  const mk = MAKER_WALERS[name];
  if (mk && mk.maker === 'Doka') return null;
  const prof = walerSection(mk ? mk.profile : name);
  if (!prof) return null;
  const n = mk ? mk.count : count;
  return { prof, n, I: mk ? mk.I : n * prof.I, W: mk ? mk.W : n * prof.W, S: n * prof.S, t: n * prof.s, maker: mk ? mk.maker : null };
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
// 2 Anker je Bock unter 45°. Neigung nach den Unterlagen (Prüfung 14.12.2026): Doka „Anker im Winkel 45° einbauen!“
// (Variabel S. 46, AL S. 36: 10° steiler erhöht die Ankerlast um über 20 %), PERI V-Ankerhalter für 45°, andere
// Verankerungen „require separate static proof“ (SB V2.0, A3), MEVA Arretierungshilfen 45° (STB-18), Hünnebeck
// SB-Ankerlager für 35° bis 55° (S. 21) → angles. Senkrecht zeigt keine Unterlage: die App verankert immer
// schräg. ref: eine Zeile der Belastungstabelle (Druck p, Höhe H, Einflussbreite e → Ankerkraft
// Z_k und Abstützkraft V_k je Bock). Aus der Zeile rechnet die App den Hebelarm b = M/V_k zurück (Druckbild
// hydrostatisch bis p, darüber konstant, γ = 25 kN/m³); h_d (Strebenanschluss) steht nur in den Zeichnungen.
// geo: Systemmasse aus der Zeichnung des Herstellers [m], gemessen ab der Betonfläche: X = Austritt des Ankers aus
// der Bodenplatte, a = Abstützung hinten, doc: Unterlage der Zeichnung, falls nicht die des Bocks. Nur für die Skizze;
// gerechnet wird mit dem Hebelarm b.
// emax: grösste Einflussbreite je Bock laut Belastungstabelle, erste passende Zeile { H, p (optional), e }.
// shape: Umriss nachgezeichnet aus der Vektorzeichnung des Herstellers (Seite geo.page, massstäblich über das Mass a),
// in m ab dem Austritt des Ankers aus der Platte: x nach hinten, z nach oben. Boxen [x vorn, x hinten, z unten,
// z oben]; bars: Stäbe als Mittellinie Bolzen–Bolzen [x1, z1, x2, z2, Breite]; hd: Anschluss der (oberen) Strebe;
// rear: Abstützung hinten; plate/rod: Superplatte und Stabende längs des Ankers ab dem Austritt.
// gap: Abstand der beiden Anker je Bock [m], als Zahl oder je Stabdurchmesser (fehlt: nicht bemasst).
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
// PERI SB: Rahmen nach den Produktzeichnungen der Aufbauanleitung V2.0 (S. 85–86), je Rahmen in m ab Vorderkante
// Pfosten (u) und Unterkante Untergurt (v; SB-C ab Fuss des Pfostens). Lage zum Anker nach Bild A3.05a (S. 24,
// Rahmenschalung TRIO/MAXIMO/DOMINO: x = 17 cm, y = 31.5 cm bis Unterkante Untergurt; Pfosten 8 cm hinter dem
// Austritt). Gestapelt wie in Bild B2.01 (S. 31, SB-A0 + A + B + C nachgemessen): je Ebene 1.99 m höher, SB-C auf
// SB-B 2.666 m über dessen Untergurt. SB-C auf SB-A (1.867 m) aus den Bohrungen von SB-A, ohne Seitenansicht.
// hd: oberer Anschluss der Hauptstrebe des obersten Rahmens. Hinten steht jeder Bock auf der Fussspindel TR 60 (S. 85).
const PERI_EL = {
  A0: { boxes: [[0, 0.121, -0.121, 1.856], [0.121, 3.172, 1.729, 1.85], [0.121, 4.112, 0, 0.095]], bars: [[3.064, 1.79, 4.061, 0.048, 0.097], [0.612, 0.048, 2.062, 1.79, 0.102], [2.062, 0.048, 3.066, 1.79, 0.103]], hd: 1.79, rear: 4.061 },
  A: { boxes: [[0, 0.122, -0.122, 1.86], [0.122, 2.171, 1.728, 1.85], [0.122, 3.187, 0, 0.096]], bars: [[3.06, 0.048, 2.059, 1.789, 0.102], [0.606, 0.048, 2.064, 1.789, 0.101], [0.122, 0.615, 2.048, 1.728, 0.079]], hd: 1.789, rear: 3.06 },
  B: { boxes: [[0, 0.117, -0.122, 2.659], [0.117, 0.661, 2.587, 2.75], [0.117, 2.12, 0, 0.097], [0.117, 1.454, 0.991, 1.073]], bars: [[2.061, 0.048, 0.599, 2.587, 0.105], [1.436, 1.032, 0.581, 0.048, 0.08], [0.645, 2.669, 0.117, 1.216, 0.079]], hd: 2.587, rear: 2.061 },
  C: { boxes: [[0, 0.119, 0, 1.191]], bars: [[0.519, 0.047, 0.119, 0.737, 0.101]], hd: 0.737 },
};
const PERI_STEP = 1.99;
const PERI_C = { A: 1.867, B: 2.666 };
function periStack(names) {
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const boxes = [];
  const bars = [];
  let v0 = 0;
  let hd = 0;
  names.forEach((n, i) => {
    if (n === 'C') v0 += PERI_C[names[i - 1]] - PERI_STEP;
    const el = PERI_EL[n];
    const dz = 0.315 + v0;
    for (const [a, b, c, d] of el.boxes) boxes.push([r3(a + 0.08), r3(b + 0.08), r3(c + dz), r3(d + dz)]);
    for (const [x1, z1, x2, z2, w] of el.bars) bars.push([r3(x1 + 0.08), r3(z1 + dz), r3(x2 + 0.08), r3(z2 + dz), w]);
    hd = r3(el.hd + dz);
    v0 += PERI_STEP;
  });
  const rear = r3(PERI_EL[names[0]].rear + 0.08);
  bars.push([rear, 0.315, rear, 0, 0.06]); // hintere Fussspindel TR 60 bis auf die Platte
  return { boxes, bars, hd, rear, plate: 0.874, rod: 1.1 };
}
// PERI SB-2 nach Bild A3.06a (S. 24): x = 16 cm, y = 21 cm, Pfosten 20.8 cm hinter dem Austritt
const PERI_SB2 = {
  boxes: [[0.208, 0.335, 0.189, 4.864], [0.335, 2.878, 0.21, 0.328]],
  bars: [[2.824, 0.269, 0.335, 4.645, 0.119], [0.335, 1.661, 1.829, 1.874, 0.101], [2.824, 0.21, 2.824, 0, 0.06]],
  hd: 4.645, rear: 2.824, plate: 0.839, rod: 1.105,
};
const PERI_GEO = { X: 0.17, page: '24, 85', drawn: ['Rahmenschalung TRIO/MAXIMO/DOMINO, X = 17 cm', 'frame formwork TRIO/MAXIMO/DOMINO, X = 17 cm'] };
// Anker je Bock beidseits der Bockachse: Abstand der beiden Anker [m] (PERI je nach Stab, S. 22–23)
const PERI_GAP = { 15: 0.23, 20: 0.35, 26.5: 0.35 };
// Hünnebeck: Umriss nach der Aufbauanleitung 02/2019 (325: S. 15, 500 und Unterteil 200: S. 14, zusammengesetzt S. 19),
// Lage zum Anker nach S. 21/23 (Austritt des Ankers B = 4 bzw. 5 cm vor dem Pfosten, Spindel 8 bzw. 19 cm). Geschweisst: h_d, wo die
// Achse der Aussenstrebe die Rückseite des Pfostens trifft. Mit Innendiagonalen, Knagge (Auflager des Ankerbarrens),
// Spindeln und Fussplatten. X ist bei Hünnebeck nicht bemasst: gemessen in den massstäblichen Einsatzbildern (S. 16, 17, 19).
const HB_325 = {
  boxes: [[0.04, 0.139, 0.08, 2.806], [0.139, 1.515, 0.17, 0.35], [0.139, 0.304, 2.172, 2.329], [0.211, 0.329, 0, 0.012], [1.341, 1.459, 0, 0.012]],
  bars: [[0.139, 2.327, 1.279, 0.35, 0.12], [0.27, 0.17, 0.27, 0, 0.04], [1.4, 0.17, 1.4, 0, 0.04], [0.139, 0.661, 0.451, 0.35, 0.1]],
  hd: 2.327, rear: 1.4, plate: 0.786, rod: 1,
};
const HB_500 = {
  boxes: [[0.05, 0.171, 0.19, 3.993], [0.171, 1.909, 0.211, 0.311], [0.171, 0.68, 2.382, 2.447], [0.171, 1.288, 1.306, 1.372], [0.05, 0.17, 0, 0.012], [1.878, 2.078, 0, 0.015]],
  bars: [[0.171, 3.395, 1.973, 0.21, 0.091], [0.11, 0.19, 0.11, 0, 0.05], [1.978, 0.19, 1.978, 0, 0.05], [0.171, 1.413, 0.696, 2.355, 0.043], [1.304, 1.279, 0.512, 0.311, 0.042], [0.171, 0.542, 0.402, 0.311, 0.1]],
  hd: 3.395, rear: 1.978, plate: 0.844, rod: 1,
};
const HB_500U = {
  boxes: [[0.05, 0.209, 0.19, 2.189], [0.209, 3.023, 0.21, 0.35], [0.209, 1.966, 2.09, 2.189], [0.05, 0.171, 2.19, 5.993], [0.171, 1.909, 2.211, 2.311], [0.171, 0.68, 4.382, 4.447], [0.171, 1.288, 3.306, 3.372], [0.05, 0.17, 0, 0.012], [3.01, 3.21, 0, 0.015]],
  bars: [[0.171, 5.395, 3.098, 0.21, 0.1], [0.11, 0.19, 0.11, 0, 0.05], [3.11, 0.19, 3.11, 0, 0.05], [1.967, 2.078, 0.609, 0.35, 0.034], [0.209, 0.579, 0.438, 0.35, 0.1], [0.171, 3.413, 0.696, 4.355, 0.043], [1.304, 3.279, 0.512, 2.311, 0.042], [0.171, 2.542, 0.402, 2.311, 0.1]],
  hd: 5.395, rear: 3.11, plate: 0.898, rod: 1,
};
// MEVA STB: Umriss nach der Aufbau- und Verwendungsanleitung 11/2019 (STB 300: Abb. 23.1, STB 450: Abb. 25.1, beide
// über Elementbreiten massstäblich und an Abb. 35.1/38.1 nachgeprüft; STB 300 plus: Abb. 18.2, Massstab aus Abb. 18.1,
// Lage zum Anker aus Abb. 24.2, etwa ±2 %). STB 450 mit Riegeln und Innendiagonalen. Zwei Anker je Bock im Abstand
// 23 cm (STB 300, 300 plus: M-Querausrichter 44, Abb. 34.1/34.2), beim STB 450 nicht bemasst.
const MEVA_300 = {
  boxes: [[-0.055, 0.022, 0, 3.07], [0.022, 1.817, 0.07, 0.15], [1.707, 1.807, 0.06, 0.211], [1.733, 1.782, 0, 0.06]],
  bars: [[0.03, 2.049, 1.616, 0.158, 0.1], [0.022, 1.196, 0.746, 1.196, 0.045], [0.022, 0.324, 0.196, 0.15, 0.061]],
  hd: 2.049, rear: 1.757, plate: 0.377, rod: 0.546,
};
const MEVA_300P = {
  boxes: [[-0.02, 0.099, 0, 3.043], [0.099, 1.63, 0.153, 0.272], [1.652, 1.744, 0, 0.528]],
  bars: [[0.114, 2.33, 1.545, 0.287, 0.1], [0.099, 0.754, 1.218, 0.754, 0.092], [0.099, 0.697, 0.525, 0.272, 0.109]],
  hd: 2.33, rear: 1.698, plate: 0.72, rod: 0.85,
};
const MEVA_450 = {
  boxes: [[-0.088, 0.008, 0, 4.55], [0.008, 1.021, 4.417, 4.55], [0.189, 2.255, 0.149, 0.27], [2.111, 2.22, 0, 0.737]],
  bars: [[2.002, 0.279, 0.865, 4.417, 0.17], [0.008, 0.666, 0.404, 0.27, 0.12], [0.008, 2.55, 1.378, 2.55, 0.09], [0.008, 1.55, 1.653, 1.55, 0.09], [0.008, 3.55, 1.103, 3.55, 0.09], [0.055, 0.705, 1.595, 1.432, 0.09], [0.617, 0.271, 1.631, 1.299, 0.09]],
  hd: 4.417, rear: 2.166, plate: 0.777, rod: 1.063,
};
export const BRACE_FRAMES = {
  'doka-variabel-a': { name: ['Doka Abstützbock Variabel, Typ A', 'Doka brace frame Variabel, type A'], Hmax: 3.25, count: 2, angle: 45, doc: 'dokaVariabel', gap: 0.3, page: '12, 14', pmax: 50, emax: [{ H: 3.25, e: 1.25 }], geo: { X: 0.29, a: 2.47, page: 12, drawn: 'Framax Xlife plus, X = 22 cm, a = 240 cm' }, shape: VARIABEL_A, ref: { p: 40, H: 3.25, e: 1.0, Z: 139, V: 69 }, note: ['mit Trägerschalung', 'with timber-beam formwork'] },
  'doka-variabel-b': { name: ['Doka Abstützbock Variabel, Typ B (aufgestockt)', 'Doka brace frame Variabel, type B (extended)'], Hmax: 4.0, count: 2, angle: 45, doc: 'dokaVariabel', gap: 0.3, page: '12, 14', pmax: 50, emax: [{ H: 3.5, p: 40, e: 1.25 }, { H: 3.25, e: 1.25 }, { H: 4.0, e: 1.0 }], geo: { X: 0.29, a: 2.47, page: 12, drawn: 'Framax Xlife plus, X = 22 cm, a = 240 cm' }, shape: VARIABEL_B, ref: { p: 40, H: 4.0, e: 1.0, Z: 181, V: 116 }, note: ['mit Trägerschalung', 'with timber-beam formwork'] },
  // Universal: Belastungstabelle 999814103, 04/2020, S. 14 (Trägerschalung, ohne Betonaufkantung, Anker 45°), nur 40 und
  // 50 kN/m², Einflussbreite 1.00 und 1.25 m; Typ B bei 50 kN/m² und H = 6.00 m nur 1.00 m („-----, non admissible –
  // ferme d’appui surchargée“). Rechenrunde 24.12. (2), Punkt 3: vorher ohne pmax/emax („ohne Tabelle“). S. 16 (Rahmen-
  // schalung, e = 0.90 | 1.35 m) führt dieselben Lasten je m; die App nimmt für beide Schalungen die Grenzen von S. 14
  // (wie beim Variabel: mit Rahmenschalung höchstens 1.25 statt 1.35 m, sichere Seite).
  'doka-universal-a': { name: ['Doka Abstützbock Universal F 4,50m, Typ A', 'Doka brace frame Universal F 4.50m, type A'], Hmax: 4.5, count: 2, angle: 45, doc: 'dokaUniversal', gap: 0.3, page: 14, pmax: 50, emax: [{ H: 4.5, e: 1.25 }], geo: { X: 0.29, page: 12 }, ref: { p: 40, H: 4.5, e: 1.0, Z: 209, V: 150 } },
  'doka-universal-b': { name: ['Doka Abstützbock Universal F 4,50m + F 1,50m, Typ B', 'Doka brace frame Universal F 4.50m + F 1.50m, type B'], Hmax: 6.0, count: 2, angle: 45, doc: 'dokaUniversal', gap: 0.3, page: 14, pmax: 50, emax: [{ H: 6.0, p: 40, e: 1.25 }, { H: 5.5, e: 1.25 }, { H: 6.0, e: 1.0 }], geo: { X: 0.29, page: 12 }, ref: { p: 40, H: 6.0, e: 1.0, Z: 294, V: 206 } },
  'doka-al': { name: ['Doka Abstützbock AL (nur Rahmenschalung)', 'Doka brace frame AL (panel formwork only)'], panelOnly: true, Hmax: 3.0, count: 2, angle: 45, doc: 'dokaAL', gap: 0.3, page: 26, pmax: 40, emax: [{ H: 3.0, e: 0.9 }], geo: { X: 0.2, a: 1.57, page: 9, drawn: 'Frami Xlife, X = 17 cm, a = 154 cm' }, shape: AL, ref: { p: 40, H: 3.0, e: 0.9, Z: 112, V: 68 } },
  // MEVA STB: Belastungstabellen 11/2019, V = V2 (Auflager hinten); V1 (vorn) = H − V2 bei 45°. emax: Zeilen der Tabellen
  // für e = 1.35 / 1.25 m (STB-88 … 100); Hmin: die Tabelle des STB 450 beginnt bei 3.70 m (er ist höher als die Schalung)
  'meva-stb300': { name: 'MEVA STB 300', Hmax: 3.3, pmax: 68.75, count: 2, angle: 45, doc: 'mevaSTB', page: 'STB-88', gap: 0.23, emax: [{ H: 2.5, p: 62.5, e: 1.35 }, { H: 2.75, p: 60, e: 1.35 }, { H: 3, p: 40, e: 1.35 }, { H: 3.3, p: 30, e: 1.35 }, { H: 2.75, p: 68.75, e: 1.25 }, { H: 3, p: 50, e: 1.25 }, { H: 3.3, p: 40, e: 1.25 }], geo: { X: 0.15, doc: 'mevaSTBauv', page: 23, drawn: ['liegender Schalung (Rahmentiefe 12 cm), X = 15 cm', 'horizontal panels (frame depth 12 cm), X = 15 cm'] }, shape: MEVA_300, ref: { p: 60, H: 2.5, e: 1.25, Z: 137.89, V: 45.2, V1: 52.3 } },
  'meva-stb300plus': { name: 'MEVA STB 300 plus', Hmax: 3.25, pmax: 60, count: 2, angle: 45, doc: 'mevaSTB', page: 'STB-91', gap: 0.23, emax: [{ H: 3.25, p: 60, e: 1.35 }], geo: { X: 0.15, doc: 'mevaSTBauv', page: '18, 24', drawn: ['liegender Schalung (Rahmentiefe 12 cm), X = 15 cm', 'horizontal panels (frame depth 12 cm), X = 15 cm'] }, shape: MEVA_300P, ref: { p: 60, H: 3.25, e: 1.25, Z: 217.44, V: 113.59, V1: 40.16 } },
  'meva-stb450': { name: 'MEVA STB 450', Hmin: 3.7, Hmax: 5.2, pmax: 75, count: 2, angle: 45, doc: 'mevaSTB', page: 'STB-98', emax: [{ H: 4.9, p: 75, e: 1.35 }, { H: 5.2, p: 60, e: 1.35 }, { H: 5.2, p: 75, e: 1.25 }], geo: { X: 0.2, doc: 'mevaSTBauv', page: 25, drawn: ['liegender Schalung, X = 20 cm', 'horizontal panels, X = 20 cm'] }, shape: MEVA_450, ref: { p: 60, H: 5.2, e: 1.25, Z: 424.26, V: 287.71, V1: 12.29 } },
  // Hünnebeck: Lastangaben je m Wand (Z gesamt, V1 vorn, V2 hinten), Verankerungsaustritt unter 45°, bis 60 kN/m²
  'hb-sb325': { name: ['Hünnebeck Stützbock 325', 'Hünnebeck brace frame 325'], Hmax: 3.25, pmax: 60, count: 2, angle: 45, angles: [35, 55], doc: 'hbSB', page: 36, emax: [{ H: 2.5, p: 40, e: 1.87 }, { H: 2.5, p: 50, e: 1.7 }, { H: 2.5, p: 60, e: 1.63 }, { H: 2.75, p: 40, e: 1.63 }, { H: 2.75, p: 50, e: 1.45 }, { H: 2.75, p: 60, e: 1.37 }, { H: 3, p: 40, e: 1.45 }, { H: 3, p: 50, e: 1.27 }, { H: 3, p: 60, e: 1.18 }, { H: 3.25, p: 40, e: 1.24 }, { H: 3.25, p: 50, e: 1.13 }, { H: 3.25, p: 60, e: 1.03 }], geo: { X: 0.1, page: '15, 16', drawn: ['MANTO liegend, X = 10 cm im Bild gemessen, da nicht bemasst', 'MANTO horizontal, X = 10 cm measured in the drawing, as it is not dimensioned'] }, shape: HB_325, ref: { p: 40, H: 3.25, e: 1.0, Z: 138, V: 84, V1: 14 } },
  'hb-sb500': { name: ['Hünnebeck Stützbock 500', 'Hünnebeck brace frame 500'], Hmax: 5.0, pmax: 60, count: 2, angle: 45, angles: [35, 55], doc: 'hbSB', page: 37, emax: [{ H: 3.5, p: 40, e: 2.16 }, { H: 3.5, p: 50, e: 1.88 }, { H: 3.5, p: 60, e: 1.72 }, { H: 4, p: 40, e: 1.8 }, { H: 4, p: 50, e: 1.55 }, { H: 4, p: 60, e: 1.39 }, { H: 4.5, p: 40, e: 1.55 }, { H: 4.5, p: 50, e: 1.31 }, { H: 4.5, p: 60, e: 1.16 }, { H: 5, p: 40, e: 0.97 }, { H: 5, p: 50, e: 0.97 }, { H: 5, p: 60, e: 0.97 }], geo: { X: 0.29, page: '14, 17', drawn: ['Holzträgerschalung H 20, X = 29 cm im Bild gemessen, da nicht bemasst', 'H 20 timber beam formwork, X = 29 cm measured in the drawing, as it is not dimensioned'] }, shape: HB_500, ref: { p: 60, H: 5.0, e: 1.0, Z: 322, V: 226, V1: 2 } },
  'hb-sb500u': { name: ['Hünnebeck Stützbock 500 mit SB-Unterteil 200', 'Hünnebeck brace frame 500 with SB base section 200'], Hmax: 6.6, pmax: 60, count: 2, angle: 45, angles: [35, 55], doc: 'hbSB', page: 37, emax: [{ H: 5.5, p: 40, e: 1.74 }, { H: 5.5, p: 50, e: 1.45 }, { H: 5.5, p: 60, e: 1.27 }, { H: 6, p: 40, e: 1.56 }, { H: 6, p: 50, e: 1.3 }, { H: 6, p: 60, e: 1.13 }, { H: 6.6, p: 40, e: 0.97 }, { H: 6.6, p: 50, e: 0.97 }, { H: 6.6, p: 60, e: 0.97 }], geo: { X: 0.23, page: '14, 19', drawn: ['MANTO mit SB-Gurt 240, X = 23 cm im Bild gemessen, da nicht bemasst', 'MANTO with SB waler 240, X = 23 cm measured in the drawing, as it is not dimensioned'] }, shape: HB_500U, ref: { p: 40, H: 6.6, e: 1.0, Z: 328, V: 200, V1: 31 } },
  // PERI: Höhen nach der Montageanleitung V2.0 (S. 6), 60 kN/m² nach der Broschüre 09/2018 (S. 5); die
  // Belastungstabellen stehen in der „PERI Design Information Brace Frame SB“, die nicht frei abrufbar ist
  'peri-sb-a': { name: 'PERI SB-A', Hmax: 3.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['A']) },
  'peri-sb-b': { name: 'PERI SB-B', Hmax: 4.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['B']) },
  'peri-sb-ac': { name: 'PERI SB-A + SB-C', Hmax: 4.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['A', 'C']) },
  'peri-sb-bc': { name: 'PERI SB-B + SB-C', Hmax: 5.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['B', 'C']) },
  'peri-sb-ab': { name: 'PERI SB-A + SB-B', Hmax: 6.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['A', 'B']) },
  'peri-sb-abc': { name: 'PERI SB-A + SB-B + SB-C', Hmax: 6.75, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['A', 'B', 'C']) },
  'peri-sb-a0abc': { name: 'PERI SB-A0 + SB-A + SB-B + SB-C', Hmax: 8.75, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: PERI_GEO, shape: periStack(['A0', 'A', 'B', 'C']) },
  'peri-sb-2': { name: 'PERI SB-2', Hmax: 6.0, pmax: 60, count: 2, angle: 45, doc: 'periSBauv', page: 6, gap: PERI_GAP, geo: { X: 0.16, page: 24, drawn: ['Rahmenschalung TRIO/MAXIMO/DOMINO, X = 16 cm', 'panel formwork TRIO/MAXIMO/DOMINO, X = 16 cm'] }, shape: PERI_SB2 },
};

// Abstand der beiden Anker je Bock [m]: eine Zahl oder je Stabdurchmesser d (null: keine Angabe)
// Oberkante des nachgezeichneten Bocks [m über der Platte]: höchster Teil des Stiels. Gurte bzw. Riegel darüber
// sind nicht am Bock angeschlossen (null: Bock ohne Umriss, z. B. eigener Bock)
export const frameReach = (frame) => (frame && frame.shape ? Math.max(...frame.shape.boxes.map((b) => b[3])) : null);

export function frameGap(frame, d) {
  const g = frame && frame.gap;
  if (typeof g === 'number') return g;
  return g && d && g[d] ? g[d] : null;
}

// Druckbild der Belastungstabelle (hydrostatisch bis p, darüber konstant) je m: Resultierende F und Moment M um den Fuss
// Grösste Einflussbreite je Bock laut Belastungstabelle bei Betonierhöhe H und Druck p (null: keine Angabe)
export function frameEmax(frame, H, p) {
  if (!frame || !frame.emax) return null;
  const row = frameRow(frame, H, p);
  return row ? row.e : Math.min(...frame.emax.map((x) => x.e));
}

// Grösster Frischbetondruck, den die Belastungstabelle für die Höhe H noch führt (Prüfrunde 22.12., RA3): Der MEVA STB 300
// trägt 68.75 kN/m² nur bis H 2.75 m, bei H 3.30 m stehen höchstens 40. Zeilen ohne p gelten bis zum pmax des Bocks.
export function framePmax(frame, H) {
  if (!frame) return null;
  if (!frame.emax) return frame.pmax || null;
  const rows = frame.emax.filter((x) => H <= x.H + 1e-9);
  if (!rows.length) return frame.pmax || null;
  if (rows.some((x) => x.p === undefined)) return frame.pmax || null;
  const p = Math.max(...rows.map((x) => x.p));
  return frame.pmax ? Math.min(p, frame.pmax) : p;
}

// Zeile der Belastungstabelle für H und p (null: diese Kombination steht nicht in der Tabelle)
export function frameRow(frame, H, p) {
  if (!frame || !frame.emax) return null;
  return frame.emax.find((x) => H <= x.H + 1e-9 && (x.p === undefined || p <= x.p + 1e-9)) || null;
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
  return used.map(([, d]) => `${docLabel(d, true)}: <a href="${d.url}" rel="noopener">${new URL(d.url).hostname}</a>`);
}
