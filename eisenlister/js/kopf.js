// Firmenkopf im Druck (Teil des Profils, ohne DOM): welcher Kopf auf dem Deckblatt steht und ob jede Druckseite eine
// Fusszeile mit dem Kontakt bekommt. files.js prüft damit das Profil, print.js zeichnet danach, app.js zeigt die Wahl.
//   kopf { variante: 'A' | 'B' | 'C', logoHoehe: mm, firma: Text, kontakt: bis 3 Zeilen, fusszeile: true/false }
//   A  Logo links, Projektverfasser daneben (wie bis Dezember 2026), rechts Listen-/Plan-Nr.
//   B  Projektverfasser links, Logo rechts über der Listen-/Plan-Nr. (wie ein Briefkopf)
//   C  Kopfband: Logo und Firmenname gross links, Kontakt klein rechts; darunter Linie, dann wie A ohne Logo
//   fusszeile  links Firmenname und Kontakt in einer Zeile, rechts «Seite x/n» – auf jeder Seite, mit A, B oder C
// Ein Profil ohne kopf (älter) ergibt A mit 18 mm Logo und ohne Fusszeile: der Druck bleibt, wie er war.
// Der Projektverfasser gehört zum Projekt (projekt.verfasser), Logo und Kopf kommen aus dem Profil – nie aus der Liste.

export const KOPF_VARIANTEN = ['A', 'B', 'C'];
export const LOGO_HOEHE = Object.freeze({ min: 10, max: 35, standard: 18 }); // mm im Druck
export const FIRMA_MAX = 60; // Zeichen, eine Zeile
export const KONTAKT_ZEILEN = 3;
export const KONTAKT_ZEILE_MAX = 60; // Zeichen je Zeile

export function createKopf() {
  return { variante: 'A', logoHoehe: LOGO_HOEHE.standard, firma: '', kontakt: '', fusszeile: false };
}

const clean = (text) => String(text).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
const oneLine = (text) => (typeof text === 'string' ? clean(text).replace(/\s+/g, ' ').trim() : '');
// Kontakt: Zeilen ohne Leerzeilen, je Zeile Leerzeichen zusammengezogen
export const kontaktZeilen = (text) => (typeof text === 'string' ? clean(text).split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean) : []);

// Jeder Wert geprüft und begrenzt; Unbekanntes fällt weg, Ungültiges wird zum Standard (Zahlen ausserhalb: an die Grenze)
export function sanitizeKopf(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = createKopf();
  if (KOPF_VARIANTEN.includes(src.variante)) out.variante = src.variante;
  const h = typeof src.logoHoehe === 'number' || (typeof src.logoHoehe === 'string' && src.logoHoehe.trim()) ? Number(src.logoHoehe) : NaN;
  if (Number.isFinite(h)) out.logoHoehe = Math.min(LOGO_HOEHE.max, Math.max(LOGO_HOEHE.min, Math.round(h)));
  out.firma = oneLine(src.firma).slice(0, FIRMA_MAX).trim();
  out.kontakt = kontaktZeilen(src.kontakt).slice(0, KONTAKT_ZEILEN).map((x) => x.slice(0, KONTAKT_ZEILE_MAX).trim()).join('\n');
  out.fusszeile = src.fusszeile === true;
  return out;
}

// weicht der Kopf vom Standard ab? (Frage «Profil ersetzen?» zählt ihn dann mit)
export function kopfGewaehlt(kopf) {
  const k = sanitizeKopf(kopf);
  const d = createKopf();
  return Object.keys(d).some((key) => k[key] !== d[key]);
}

// Textbreite in Arial (Druckschrift, print.css) aus den Vorschüben der Schrift in Einheiten (2048 je em), in Chrome bei
// 2048 px gemessen (ganzzahlig, wie in der Schriftdatei): Zeichen 32–126 normal und fett, dazu gut 200 weitere (MEHR:
// Latein-1, Satz- und Rechenzeichen, Pfeile, Griechisch; was davon Arial nicht hat, nach ERSATZ); Buchstaben mit Akzent wie
// der Grundbuchstabe (ì í î ï ď ľ ť und andere breitere in MEHR). Chrome setzt den Text mit genau diesen Vorschüben (die
// Unterschneidung macht ihn nur schmaler) und rundet die Breite auf 1/64 px auf. textMm rechnet nach oben: Summe der
// Vorschübe, dazu jedes Zeichenpaar, das Arial breiter setzt als die Summe (ZUSCHLAG), und einmal RUND_MM für die Rundung;
// Unbekanntes so breit wie das breiteste Zeichen seines Blocks, mindestens 1 em (BLOCK) – lieber eine Zeile mehr gerechnet
// als eine zu wenig. textMmMin rechnet nach unten: mit der Unterschneidung jedes Zeichenpaars (Arial kennt sie für gut 400
// Paare, z. B. «P,» −0.129 em, «11» −0.074 em), mit der Schriftgrösse wie in Chrome auf 1/100 px abgerundet und 0.05 %
// Abschlag, Unbekanntes 0. Die wirkliche Breite liegt dazwischen.
const EM = 2048;
const ARIAL = [569, 569, 727, 1139, 1139, 1821, 1366, 391, 682, 682, 797, 1196, 569, 682, 569, 569, 1139, 1139, 1139, 1139,
  1139, 1139, 1139, 1139, 1139, 1139, 569, 569, 1196, 1196, 1196, 1139, 2079, 1366, 1366, 1479, 1479, 1366, 1251, 1593,
  1479, 569, 1024, 1366, 1139, 1706, 1479, 1593, 1366, 1593, 1479, 1366, 1251, 1479, 1366, 1933, 1366, 1366, 1251, 569, 569,
  569, 961, 1139, 682, 1139, 1139, 1024, 1139, 1139, 569, 1139, 1139, 455, 455, 1024, 455, 1706, 1139, 1139, 1139, 1139,
  682, 1024, 569, 1139, 1024, 1479, 1024, 1024, 1024, 684, 532, 684, 1196];
const ARIAL_FETT = [569, 682, 971, 1139, 1139, 1821, 1479, 487, 682, 682, 797, 1196, 569, 682, 569, 569, 1139, 1139, 1139,
  1139, 1139, 1139, 1139, 1139, 1139, 1139, 682, 682, 1196, 1196, 1196, 1251, 1997, 1479, 1479, 1479, 1479, 1366, 1251,
  1593, 1479, 569, 1139, 1479, 1251, 1706, 1479, 1593, 1366, 1593, 1479, 1366, 1251, 1479, 1366, 1933, 1366, 1366, 1251,
  682, 569, 682, 1196, 1139, 682, 1139, 1251, 1139, 1251, 1139, 682, 1251, 1251, 569, 569, 1139, 569, 1821, 1251, 1251,
  1251, 1251, 797, 1139, 682, 1251, 1139, 1593, 1139, 1139, 1024, 797, 573, 797, 1196];
const MEHR = '\u00a0¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÆÐ×ØÞßæìíîïð÷øþďĐđĦħĩīĭıĲĳĸľĿŀŁłŉŊŋŒœťŦŧſ‐‑‒–—―‖‗‘’‚‛“”„‟†‡•‣․‥…‧\u2028\u2029\u202f‰‱′″‴‵‶‷‸‹›※‼‽‾‿⁀⁁⁂⁃⁄€™←↑→↓↔⇒−≠≤≥∞≈⌀∅∆∑√№⅓⅔⅛⁰⁴⁵₀₁₂₃ƒˆˇ˘˙˚˛˜˝ẞΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩΪΫάέήίΰαβγδεζηθικλμνξοπρςστυφχψω';
const MEHR_N = [569, 682, 1139, 1139, 1139, 1139, 532, 1139, 682, 1509, 758, 1139, 1196, 1509, 1131, 819, 1124, 682, 682,
  682, 1180, 1100, 682, 682, 682, 748, 1139, 1708, 1708, 1708, 1251, 2048, 1479, 1196, 1593, 1366, 1251, 1821, 569, 569,
  569, 569, 1139, 1124, 1251, 1139, 1259, 1479, 1139, 1479, 1139, 569, 569, 569, 569, 1505, 909, 1024, 597, 1139, 684, 1139,
  455, 1237, 1481, 1139, 2048, 1933, 768, 1251, 569, 455, 682, 682, 1139, 1139, 2048, 2048, 846, 1131, 455, 455, 455, 455,
  682, 682, 682, 682, 1139, 1139, 717, 717, 682, 1364, 2048, 512, 569, 569, 410, 2048, 2713, 384, 725, 725, 448, 853, 853,
  639, 682, 682, 2048, 1024, 1139, 682, 1959, 1959, 668, 1923, 682, 342, 1139, 2048, 2048, 1024, 2048, 1024, 2048, 1773,
  1196, 1124, 1124, 1124, 1460, 1124, 1097, 1286, 1253, 1460, 1124, 2197, 1708, 1708, 1708, 682, 682, 682, 614, 614, 614,
  614, 1139, 682, 682, 682, 682, 682, 682, 682, 682, 1439, 1366, 1366, 1128, 1368, 1366, 1251, 1479, 1593, 569, 1366, 1368,
  1706, 1479, 1331, 1593, 1479, 1366, 1266, 1251, 1366, 1634, 1366, 1711, 1531, 569, 1366, 1184, 913, 1139, 455, 1120, 1184,
  1178, 1024, 1140, 913, 903, 1139, 1139, 455, 1024, 1024, 1180, 1024, 917, 1139, 1413, 1165, 987, 1264, 809, 1120, 1328,
  1075, 1460, 1599];
const MEHR_F = [569, 682, 1139, 1139, 1139, 1139, 573, 1139, 682, 1509, 758, 1139, 1196, 1509, 1131, 819, 1124, 682, 682,
  682, 1180, 1139, 682, 682, 682, 748, 1139, 1708, 1708, 1708, 1251, 2048, 1479, 1196, 1593, 1366, 1251, 1821, 569, 569,
  569, 569, 1251, 1124, 1251, 1251, 1472, 1479, 1251, 1479, 1251, 569, 569, 569, 569, 1607, 1139, 1139, 789, 1251, 981,
  1251, 569, 1451, 1481, 1251, 2048, 1933, 981, 1251, 682, 569, 682, 682, 1139, 1139, 2048, 2048, 1019, 1131, 569, 569, 569,
  569, 1024, 1024, 1024, 1024, 1139, 1139, 717, 717, 683, 1365, 2048, 512, 569, 569, 410, 2048, 2727, 491, 981, 981, 576,
  1016, 1131, 639, 682, 682, 2048, 1237, 1251, 682, 1959, 1959, 717, 1922, 682, 342, 1139, 2048, 2048, 1024, 2048, 1024,
  2048, 1814, 1196, 1124, 1124, 1124, 1460, 1124, 1138, 1327, 1253, 1460, 1124, 2283, 1708, 1708, 1708, 682, 682, 682, 614,
  614, 614, 614, 1139, 682, 682, 682, 682, 682, 682, 682, 682, 1465, 1479, 1479, 1231, 1472, 1366, 1251, 1479, 1593, 569,
  1479, 1366, 1706, 1479, 1318, 1593, 1479, 1366, 1229, 1251, 1366, 1681, 1366, 1657, 1642, 569, 1366, 1259, 924, 1251, 569,
  1192, 1259, 1250, 1139, 1242, 972, 943, 1251, 1107, 569, 1142, 1139, 1253, 1139, 912, 1251, 1568, 1267, 1065, 1401, 914,
  1192, 1465, 1179, 1543, 1730];
const MEHR_INDEX = new Map([...MEHR].map((c, i) => [c, i]));
// Zeichen aus MEHR, die Arial nicht hat (cmap von Arial 7.0, Windows 11): Chrome setzt sie aus einer Ersatzschrift, und die
// hängt vom Rechner ab (hier Times New Roman, für ∅ ⌀ ⇒ Cambria Math – diese bei 9, 9.5, 12 und 13 pt auf ganze Pixel
// gerundet, bis 0.1 em breiter als bei 2048 px). Darum nach oben grosszügig: so breit wie das Zeichen in der breitesten von
// gut 360 Schriften dieses Rechners (ohne Schriften mit fester Breite; auch chinesische und japanische, dort oft 1 em),
// mindestens wie in Chrome hier gemessen, dazu 0.15 em für Rundung und fetten Schnitt; nach unten 0. Ø (U+00D8) ist in Arial.
const ERSATZ = new Map([['‐', 2356], ['‑', 1308], ['‣', 1612], ['․', 1332], ['‥', 2356], ['‧', 974], ['‱', 4722], ['‵', 2356],
  ['‶', 2356], ['‷', 2356], ['‸', 1236], ['※', 2357], ['‿', 2269], ['⁀', 2269], ['⁁', 1618], ['⁂', 2772], ['⁃', 1191], ['⇒', 2356],
  ['⌀', 2034], ['∅', 2356], ['₀', 1532], ['₁', 1532], ['₂', 1532], ['₃', 1532]]);
// Unterschneidung in Arial (in Chrome gemessen, 1/1000 em, normal und fett): je erstes Zeichen die Folgezeichen nach Wert,
// «Wert:Zeichen» durch \u0001 getrennt, die ersten Zeichen durch \u0002 (z. B. «T» vor «,.:;aceos» −111). Gut 400 Paare je
// Schnitt; ein Folgezeichen ausserhalb der gemessenen (Latein bis U+017F, Satzzeichen U+2010–2044, Griechisch, MEHR) mit der
// grössten Unterschneidung nach diesem Zeichen
const paare = (text) => new Map(text.split('\u0002').map((e) => {
  const [c, ...rest] = [...e];
  const g = new Map();
  for (const grp of rest.join('').split('\u0001')) { const i = grp.indexOf(':'); for (const d of grp.slice(i + 1)) g.set(d, Number(grp.slice(0, i))); }
  return [c, { g, max: Math.max(...g.values()) }];
}));
const PAARE = paare('174:1\u0002 55:A\u0391\u0394\u039b\u000118:TY\u03a4\u03a5\u03ab\u0002A74:TVY\u2019\u000155: \u00a0\u2028\u2029'
  + '\u000137:W\u000118:vwy\u0002F111:,.\u000155:A\u0002L74:TVWY\u000155:\u2019\u000137: y\u00a0\u2028\u2029\u0002P'
  + '129:,.\u000174:A\u000118: \u00a0\u2028\u2029\u0002R18:TVWY\u0002T111:,.:;aceos\u000174:A\u000155:-wy\u000137:i'
  + 'ru\u000118: O\u00a0\u2028\u2029\u0002V92:,.\u000174:Aa\u000155:-eo\u000137::;ruy\u000118:i\u0002W55:,.\u000137'
  + ':Aa\u000118:-:;eoru\u00019:y\u0002Y129:,.\u000192:-eoq\u000174:Aap\u000165:;\u000155::uv\u000137:i\u000118: '
  + '\u00a0\u2028\u2029\u0002f18:f\u0002r55:,.\u0002v74:,.\u0002w55:,.\u0002y74:,.\u0002\u00a055:A\u0391\u0394'
  + '\u039b\u000118:TY\u03a4\u03a5\u03ab\u0002\u201818:\u2018\u0002\u201937: \u00a0\u2028\u2029\u000118:s\u2019'
  + '\u0002\u202855:A\u0391\u0394\u039b\u000118:TY\u03a4\u03a5\u03ab\u0002\u202955:A\u0391\u0394\u039b\u000118:TY'
  + '\u03a4\u03a5\u03ab\u0002\u039174:\u2019\u03a4\u03a5\u03ab\u000155: \u00a0\u2028\u2029\u000129:\u03a6\u000121:'
  + '\u0398\u039f\u000118:\u03b3\u03bd\u03c7\u0002\u0393110:,.\u000192:\u0391\u0394\u039b\u000143:\u03b9\u0002'
  + '\u039474:\u03a5\u03ab\u000158:\u03a4\u000155: \u00a0\u2028\u2029\u000121:\u0398\u039f\u0002\u039832:\u03a5'
  + '\u03ab\u000118:\u0391\u0394\u039b\u0002\u039a55:\u03a6\u000131:\u0398\u039f\u000112:\u03ac\u03b1\u03b4\u03b6'
  + '\u03b8\u03be\u03bf\u03c3\u03c6\u03c9\u0002\u039b74:\u03a4\u03a5\u03ab\u000155: \u00a0\u2028\u2029\u000121:'
  + '\u0398\u039f\u0002\u039f32:\u03a5\u03ab\u000121:\u0394\u000118:\u0391\u039b\u0002\u03a1128:,.\u000174:\u0391'
  + '\u0394\u039b\u000118: \u00a0\u2028\u2029\u0002\u03a348:\u03c0\u03c4\u0002\u03a4110:,.:;\u03ac\u03ad\u03b1'
  + '\u03b5\u03bf\u03c3\u03c6\u000187:\u03b0\u03b3\u000186:\u03c5\u000174:\u0391\u0394\u039b\u000173:\u03b7\u03bc'
  + '\u03c8\u000155:\u03bd\u03c7\u000137:\u03b9\u000118: \u00a0\u2028\u2029\u0398\u039f\u03a6\u03a9\u0002\u03a5128:'
  + ',.\u000191:-\u03b1\u03bf\u03c3\u03c6\u000174:\u0391\u0394\u039b\u03ae\u03b7\u03ba\u03bc\u000156:\u0398\u039f'
  + '\u03a6\u000155::;\u000148:\u03a9\u03b3\u000137:\u03af\u03b9\u000118: \u00a0\u2028\u2029\u0002\u03a632:\u03a5'
  + '\u03ab\u000129:\u0391\u0002\u03a838:\u03ac\u03b1\u03b4\u03bf\u03c3\u03c6\u03c9\u000119:\u03b8\u0002\u03a923:'
  + '\u03a5\u03ab\u0002\u03ab91:\u03b1\u03bf\u03c3\u03c6\u000174:\u0391\u0394\u039b\u03ae\u03b7\u03ba\u03bc\u000156'
  + ':\u0398\u039f\u03a6\u000148:\u03a9\u000137:\u03af\u03b9\u000118: \u00a0\u2028\u2029\u0002\u03b427:\u03c7\u0001'
  + '19:\u03bb\u000114:\u03c0\u03c4\u0002\u03b667:\u03ac\u03b1\u03bf\u03c3\u03c6\u03c9\u000148:\u03b8\u000142:'
  + '\u03b3\u03bd\u03c0\u03c4\u000137:\u03b4\u000118:\u03ae\u03b7\u03b9\u03ba\u0002\u03b819:\u03bb\u0002\u03ba12:'
  + '\u03ac\u03b1\u03b4\u03b6\u03b8\u03be\u03bf\u03c2\u03c3\u03c6\u03c9\u0002\u03bb24:\u03c5\u000123:\u03c2\u000118'
  + ':\u03c6\u000115:\u03ac\u03b1\u03b4\u03be\u03bf\u03c3\u03c9\u0002\u03be27:\u03ac\u03b1\u03b4\u03b6\u03be\u03bf'
  + '\u03c2\u03c3\u03c6\u0002\u03bf27:\u03c7\u000119:\u03bb\u000114:\u03c0\u03c4\u0002\u03c014:\u03ac\u03b1\u03b6'
  + '\u03bf\u03c2\u03c3\u03c6\u03c9\u0002\u03c119:\u03bb\u000114:\u03c0\u03c4\u0002\u03c414:\u03ac\u03b1\u03b4'
  + '\u03b6\u03bf\u03c2\u03c3\u03c6\u03c9\u0002\u03c627:\u03c7\u000119:\u03bb\u000114:\u03c0\u03c4\u0002\u03c727:'
  + '\u03ac\u03b1\u03b4\u03b6\u03bf\u03c2\u03c3\u03c6\u03c9\u0002\u03c927:\u03c7\u000119:\u03bb\u000114:\u03c0'
  + '\u03c4');
const PAARE_FETT = paare('155:1\u0002 37:A\u0391\u0394\u039b\u000118:Y\u03a5\u03ab\u0002A92:Y\u000174:TV\u000155:W\u2019\u000137: vy'
  + '\u00a0\u2028\u2029\u000118:w\u0002F111:,.\u000155:A\u0002L92:Y\u000174:TV\u000155:W\u2019\u000137:y\u000118: '
  + '\u00a0\u2028\u2029\u0002P129:,.\u000174:A\u000118: \u00a0\u2028\u2029\u0002R37:Y\u000118:VW\u0002T111:,.:;'
  + '\u000174:Aaceosuwy\u000155:-r\u000118:Oi\u0002V92:,.\u000174:Ao\u000155:-:;aer\u000137:uy\u000118:i\u0002W55:,'
  + '.A\u000137:a\u000120:-\u000118::;eoruy\u00019:i\u0002Y111:,.\u000192:A\u000174::;oq\u000155:-aepuv\u000137:i'
  + '\u000118: \u00a0\u2028\u2029\u0002r55:,.\u0002v74:,.\u0002w37:,.\u0002y74:,.\u0002\u00a037:A\u0391\u0394\u039b'
  + '\u000118:Y\u03a5\u03ab\u0002\u201837:\u2018\u0002\u201955: \u00a0\u2028\u2029\u000137:s\u2019\u0002\u202837:A'
  + '\u0391\u0394\u039b\u000118:Y\u03a5\u03ab\u0002\u202937:A\u0391\u0394\u039b\u000118:Y\u03a5\u03ab\u0002\u039191'
  + ':\u03a5\u03ab\u000183:\u03a4\u000155:\u2019\u000137:\u03b3\u03bd\u03c7\u000127:\u0398\u039f\u03a6\u0002\u03931'
  + '10:,.\u0001109:\u0391\u0394\u039b\u000132:\u03af\u03b9\u0002\u039491:\u03a5\u03ab\u000183:\u03a4\u000127:'
  + '\u0398\u039f\u0002\u039828:\u03a5\u03ab\u000127:\u0391\u0394\u039b\u0002\u039a46:\u0398\u039f\u03a6\u000123:'
  + '\u03ac\u03b1\u03b4\u03b6\u03b8\u03be\u03bf\u03c3\u03c6\u03c9\u0002\u039b91:\u03a5\u03ab\u000183:\u03a4\u000127'
  + ':\u0398\u039f\u0002\u039f28:\u03a5\u03ab\u000127:\u0391\u0394\u039b\u0002\u03a1128:,.\u000174:\u0391\u0394'
  + '\u039b\u0002\u03a317:\u03c0\u03c4\u0002\u03a4110:,.:;\u000180:\u0394\u000174:\u0391\u039b\u03ac\u03ad\u03b1'
  + '\u03b3\u03b5\u03b7\u03bc\u03bd\u03bf\u03c3\u03c5\u03c6\u03c8\u000160:\u03c7\u000155:-\u000141:\u03b4\u000127:'
  + '\u03a6\u000118:\u0398\u039f\u03a9\u03b9\u0002\u03a5110:,.\u000191:\u0391\u0394\u039b\u000174::;\u03ac\u03b1'
  + '\u03bf\u03c3\u03c6\u000155:-\u000141:\u03b3\u000138:\u0398\u039f\u03a6\u03a9\u000137:\u03ae\u03af\u03b4\u03b7'
  + '\u03b9\u03ba\u03bc\u0002\u03a628:\u03a5\u03ab\u000127:\u0391\u03a4\u0002\u03a713:\u03c9\u0002\u03a818:\u03ac'
  + '\u03b1\u03b4\u03bf\u03c3\u03c6\u03c9\u0002\u03a928:\u03a5\u03ab\u0002\u03ab91:\u0391\u0394\u039b\u000174:'
  + '\u03ac\u03b1\u03bf\u03c3\u03c6\u000138:\u0398\u039f\u03a6\u03a9\u000137:\u03ae\u03af\u03b4\u03b7\u03b9\u03ba'
  + '\u03bc\u0002\u03b436:\u03c7\u000128:\u03c0\u03c4\u0002\u03b656:\u03ac\u03b1\u03bf\u03c3\u03c6\u03c9\u000137:'
  + '\u03b4\u03b8\u03c0\u03c4\u000132:\u03b3\u03bd\u000124:\u03ae\u03b7\u03b9\u03ba\u0002\u03ba33:\u03ac\u03b1'
  + '\u03b4\u03b6\u03be\u03bf\u03c2\u03c3\u03c6\u03c9\u000114:\u03b8\u0002\u03bb15:\u03b0\u03c5\u000112:\u03ac'
  + '\u03b1\u03b4\u03b6\u03be\u03bf\u03c2\u03c3\u03c6\u03c9\u0002\u03be12:\u03ac\u03b1\u03b4\u03b6\u03be\u03bf'
  + '\u03c2\u03c3\u03c6\u0002\u03bf36:\u03c7\u000128:\u03c0\u03c4\u0002\u03c037:\u03bb\u000128:\u03ac\u03b1\u03b4'
  + '\u03b6\u03bf\u03c2\u03c3\u03c6\u03c9\u0002\u03c128:\u03c0\u03c4\u0002\u03c428:\u03ac\u03b1\u03b4\u03b6\u03bf'
  + '\u03c2\u03c3\u03c6\u03c9\u0002\u03c636:\u03c7\u000128:\u03c0\u03c4\u000112:\u03bb\u0002\u03c736:\u03ac\u03b1'
  + '\u03b4\u03b6\u03bf\u03c2\u03c3\u03c6\u000121:\u03c9\u0002\u03c928:\u03c0\u03c4\u000121:\u03c7');
const gemessen = (d) => { const cp = d.codePointAt(0); return (cp >= 32 && cp <= 0x17f) || (cp >= 0x2010 && cp <= 0x2044) || (cp >= 0x391 && cp <= 0x3c9) || MEHR_INDEX.has(d); };
const unterschneidung = (c, d, fett) => { const p = (fett ? PAARE_FETT : PAARE).get(c); return !p ? 0 : gemessen(d) ? p.g.get(d) || 0 : p.max; };
// breiter als 1 em: Emoji und Bildzeichen (1.37 em), Doppelbuchstaben wie Ǆ (bis 1.33 em), Pfeile und Zeichen wie ‱;
// römische Zahlzeichen (Ⅷ) bis 1.86 em
const BREIT = /\p{Extended_Pictographic}|[\u01c4-\u01cc\u01f1-\u01f6\u2030-\u20cf\u2100-\u21ff\u{1f000}-\u{1faff}]/u;
const ROEMISCH = /[\u2160-\u2188]/u;
// Zeichen ausserhalb der Tabellen: höchstens so breit wie das breiteste Zeichen ihres Blocks (je 256 Zeichen der Grundebene,
// in Chrome mit Arial und den Ersatzschriften gemessen, Einheiten normal | fett) – hier nur die Blöcke über 1 em (kyrillisch
// bis 1.34 em, indische Schriften bis 2.6 em, Ligatur ﷽ 6.3 em); ausserhalb der Grundebene: Emoji 1.4 em, Ebene 2 (seltene
// chinesische Zeichen) 1 em bzw. fett 1.02 em, sonst bis 4.64 em
const BLOCK = new Map([
  [0x1, [2730, 2730]], [0x2, [2059, 2479]], [0x3, [2048, 2050]], [0x4, [2740, 2621]], [0x5, [2723, 2973]],
  [0x6, [2366, 2366]], [0x7, [2474, 2474]], [0x8, [2681, 2681]], [0x9, [2474, 2762]], [0xa, [2679, 2793]],
  [0xb, [4360, 4658]], [0xc, [3858, 4062]], [0xd, [4907, 5244]], [0xe, [2311, 2796]], [0x10, [4689, 4689]],
  [0x12, [2583, 2744]], [0x13, [2840, 3038]], [0x14, [2075, 2075]], [0x15, [2215, 2289]], [0x16, [2692, 2851]],
  [0x17, [3300, 3900]], [0x18, [2537, 2537]], [0x19, [2323, 2650]], [0x1a, [2804, 2804]], [0x1b, [6704, 6704]],
  [0x1c, [3441, 3441]], [0x1f, [2093, 2182]], [0x20, [2713, 2727]], [0x21, [3427, 3809]], [0x22, [2633, 2674]],
  [0x23, [3047, 3088]], [0x24, [2720, 2720]], [0x25, [2812, 2812]], [0x26, [2812, 2812]], [0x27, [2812, 2812]],
  [0x29, [2495, 2536]], [0x2a, [3334, 3375]], [0x2b, [2867, 2867]], [0x2c, [2531, 2531]], [0x2d, [3121, 3322]],
  [0x2e, [6144, 6144]], [0x2f, [2048, 2088]], [0x31, [2048, 2088]], [0x32, [2048, 2088]], [0x33, [2048, 2088]],
  [0x4d, [2048, 2096]], [0xa4, [2048, 2058]], [0xa5, [3166, 3830]], [0xa6, [3007, 3251]], [0xa7, [2795, 2709]],
  [0xa8, [2109, 2201]], [0xa9, [4710, 4710]], [0xaa, [3421, 3421]], [0xab, [2754, 2932]], [0xf9, [2048, 2088]],
  [0xfa, [2048, 2088]], [0xfb, [2837, 3098]], [0xfd, [12447, 12999]], [0xfe, [2249, 2176]], [0xff, [2048, 2088]],
]);
export const PT_MM = 25.4 / 72;
// Breite eines Zeichens in Einheiten (EM je em): [nach unten, nach oben]
const zeichenE = (c, fett) => {
  const table = fett ? ARIAL_FETT : ARIAL;
  const code = c.charCodeAt(0);
  if (code >= 32 && code <= 126) return [table[code - 32], table[code - 32]];
  const ersatz = ERSATZ.get(c);
  if (ersatz !== undefined) return [0, ersatz];
  const i = MEHR_INDEX.get(c);
  if (i !== undefined) return fett ? [MEHR_F[i], MEHR_F[i]] : [MEHR_N[i], MEHR_N[i]];
  const d = c.normalize('NFD'); // ä → a, É → E
  const base = d.charCodeAt(0);
  if (base < 65 || base > 122) {
    const cp = c.codePointAt(0);
    if (cp > 0xffff) return [0, BREIT.test(c) ? Math.ceil(1.4 * EM) : cp >= 0x20000 ? (fett ? 2088 : EM) : 9500];
    const block = BLOCK.get(cp >> 8);
    return [0, Math.max(EM, block ? block[fett ? 1 : 0] : 0, ROEMISCH.test(c) ? 2 * EM : BREIT.test(c) ? Math.ceil(1.4 * EM) : 0)];
  }
  const lo = table[base - 32];
  let em = base === 105 ? Math.max(lo, 569) : lo; // i mit Akzent ist in Arial breiter als i (wie ì)
  if (d.includes('\u031b')) em += 277; // Horn (ơ, ư)
  else if (d.includes('\u030c') && 'dlt'.includes(d[0])) em += 308; // Hatschek als Apostroph
  return [/^[A-Za-z]$/.test(d[0]) ? lo : 0, em];
};
// Zeichenpaare, die Arial breiter setzt als die Summe ihrer Vorschübe (in Chrome gemessen, alle Paare der gemessenen Zeichen,
// normal | fett): «f’» +37, «r’» +76 Einheiten; ⌀ und ∅ neben U+03A2 (Ersatzschrift). Ein Folgezeichen ausserhalb der
// gemessenen mit dem grössten Zuschlag nach diesem Zeichen.
const zuschlaege = (list) => new Map(list.map(([c, pairs]) => { const g = new Map(pairs); return [c, { g, max: Math.max(...g.values()) }]; }));
const ZUSCHLAG = zuschlaege([['f', [['’', 37]]], ['r', [['’', 76]]], ['\u03a2', [['⌀', 439], ['∅', 250]]], ['⌀', [['\u03a2', 439]]], ['∅', [['\u03a2', 250]]]]);
const ZUSCHLAG_FETT = zuschlaege([['f', [['’', 37]]], ['r', [['’', 76]]], ['\u03a2', [['⌀', 398], ['∅', 209]]], ['⌀', [['\u03a2', 398]]], ['∅', [['\u03a2', 209]]]]);
const zuschlag = (c, d, fett) => { const p = (fett ? ZUSCHLAG_FETT : ZUSCHLAG).get(c); return !p ? 0 : gemessen(d) ? p.g.get(d) || 0 : p.max; };
// Einheiten eines Textes nach oben (ohne Unterschneidung, mit Zuschlag) und in mm; RUND_MM: Chrome rundet auf 1/64 px auf
// (0.0041 mm), einmal je Text bzw. Zeile
const RUND_MM = 0.005;
const einheiten = (text, fett) => {
  const chars = [...text];
  let u = 0;
  for (let i = 0; i < chars.length; i += 1) u += zeichenE(chars[i], fett)[1] + (i + 1 < chars.length ? zuschlag(chars[i], chars[i + 1], fett) : 0);
  return u;
};
const mmAus = (u, pt) => (u / EM) * pt * PT_MM;
// Leerraum (auch Tab, mehrere Leerzeichen) zählt wie im Browser als ein Leerzeichen
export function textMm(text, pt, fett = false) {
  const t = String(text || '').replace(/[ \t\n\r\f]+/g, ' ');
  return t ? mmAus(einheiten(t, fett), pt) + RUND_MM : 0;
}
// so schmal kann der Text höchstens werden (Leerraum zusammengezogen wie im Browser); Unterschneidung in 1/1000 em, auf
// Einheiten aufgerundet. Chrome setzt mit der Schriftgrösse auf 1/100 px abgerundet (8 pt = 10.667 px wird 10.66 px: der
// Text bis 0.07 % schmaler als gerechnet, gemessen), dazu 0.05 % Abschlag. danach: Zeichen, das im Absatz folgt (Leerzeichen
// oder der Rest des Wortes) – die Unterschneidung zu ihm macht schon das letzte Zeichen schmaler («P» vor « » −0.018 em)
const pxAb = (pt) => Math.floor(((pt * 96) / 72) * 100 + 1e-6) / 100;
export function textMmMin(text, pt, fett = false, danach = '') {
  const chars = [...String(text || '').replace(/[ \t\n\r\f]+/g, ' ').trim()];
  if (chars.length && danach) chars.push(danach);
  const n = chars.length - (chars.length && danach ? 1 : 0);
  let u = 0;
  for (let i = 0; i < n; i += 1) u += Math.max(0, zeichenE(chars[i], fett)[0] - (i < chars.length - 1 ? Math.ceil(unterschneidung(chars[i], chars[i + 1], fett) * EM / 1000) : 0));
  return (u / EM) * pxAb(pt) * (25.4 / 96) * 0.9995;
}
// längstes Stück, das der Browser nicht trennen kann (min-content), nach unten gerechnet: getrennt an jedem Leerraum und an
// jeder möglichen Trennstelle (trennt, eher zu viele); jedes Stück mit der Unterschneidung zu dem, was folgt (am Wortende ein
// Leerzeichen: «R+P AG» – «P» vor « » ist schmaler)
export function stueckMin(text, pt, fett = false) {
  let max = 0;
  for (const word of String(text || '').split(/[ \t\n\r\f]+/).filter(Boolean)) {
    const units = word.match(/\P{M}\p{M}*|\p{M}+/gu) || [word];
    const fest = units.map((u) => FEST.test(u) && !OHNE_LEER.test(u));
    let start = 0;
    for (let i = 1; i <= units.length; i += 1) {
      if (i < units.length && !trennt(units[i - 1], units[i], fest[i - 1], fest[i])) continue;
      max = Math.max(max, textMmMin(units.slice(start, i).join(''), pt, fett, i < units.length ? [...units[i]][0] : ' '));
      start = i;
    }
  }
  return max;
}
// längstes Stück, das der Browser nicht trennen kann (min-content), nach oben gerechnet: getrennt nur, wo er sicher trennt –
// an Leerraum und nach einem Bindestrich zwischen Buchstabe/Ziffer und Buchstabe («BP-UG2-Feld» → «BP-», «UG2-», «Feld»;
// nie vor einer Ziffer: «50127-101.1» bleibt ganz)
export function stueckMax(text, pt, fett = false) {
  let max = 0;
  for (const word of String(text || '').split(/[ \t\n\r\f]+/).filter(Boolean)) {
    for (const piece of word.split(/(?<=[\p{L}\p{N}]\p{M}*-)(?=\p{L})/u)) max = Math.max(max, textMm(piece, pt, fett));
  }
  return max;
}
// Zeilen eines Absatzes bei widthMm Spaltenbreite, sicher gerechnet (lieber eine Zeile zu viel als eine zu wenig):
// Umbruch an Leerraum; ein Wort, das allein breiter ist als die Spalte, nach wortZeilen, danach beginnt das nächste Wort
// auf einer neuen Zeile. Trennt der Browser auch innerhalb eines Wortes, das noch passt (nach «-» usw.), füllt er die
// Zeilen nur besser. startMm: die erste Zeile ist schon so weit belegt (z. B. «Bemerkung:» davor). ueberall: die Spalte
// bricht ein zu langes Wort auch mitten im Wort um (print.css overflow-wrap: anywhere); sonst (false) nur an seinen
// Trennstellen, und was dazwischen nicht passt, ragt hinaus (eine Zeile). Leerer Text: eine Zeile.
export function textZeilen(text, breiteMm, pt, fett = false, startMm = 0, ueberall = true) {
  const widthMm = breiteMm + 1e-6; // Rundung: ein Text in genau seiner eigenen Breite bricht nicht um
  const limit = ((widthMm - RUND_MM) / (pt * PT_MM)) * EM; // so viele Einheiten fasst eine Zeile
  const space = zeichenE(' ', fett)[1];
  let rows = startMm > 0 ? 1 : 0;
  let used = startMm > 0 ? (startMm / (pt * PT_MM)) * EM - space : Infinity;
  for (const word of String(text || '').split(/[ \t\n\r\f]+/).filter(Boolean)) {
    const w = einheiten(word, fett);
    if (used + space + w <= limit) { used += space + w; continue; }
    if (w <= limit) { rows += 1; used = w; continue; }
    rows += wortZeilen(word, widthMm, pt, fett, ueberall);
    used = Infinity;
  }
  return Math.max(1, rows);
}

// Zeilen eines Wortes, das breiter ist als die Spalte – gleich, wo der Browser trennt. Er trennt an Satzzeichen nach den
// Unicode-Regeln (UAX #14: nach «-», «/», «–», «?» …, nie zwischen zwei Buchstaben oder Ziffern) und, wo keine Stelle
// mehr passt, mitten im Wort (overflow-wrap: anywhere; dann ist die Zeile bis auf weniger als ein Zeichen voll) oder gar
// nicht (die Zeile ragt bis zur nächsten Trennstelle hinaus). Gerechnet wird der ungünstigste Fall: jede mögliche
// Trennstelle (trennt) kann der Browser nehmen oder nicht – nur eine sichere (nach «-» vor einem Buchstaben, wie stueckMax)
// nimmt er bestimmt, und er füllt jede Zeile bis zur letzten Stelle, die passt: die Zeile endet nie vor der letzten
// sicheren Stelle in Reichweite. f(s): höchste Zeilenzahl ab Zeichen s – je Zeile die ungünstigste Trennstelle, die so
// möglich ist; passt keine, mitten im Wort (ueberall) bzw. eine Trennstelle bis zur nächsten sicheren dahinter. Ein Akzent
// (Kombinationszeichen) bleibt bei seinem Buchstaben.
const FEST = /^[\p{L}\p{N}]\p{M}*$/u;
// mögliche Trennstellen – eher zu viele: vor und nach Zeichen aus Schriften ohne Leerzeichen (Chinesisch, Thai …),
// Vollbreite-Zeichen und Emoji; vor einem Geviertstrich oder Akzentzeichen (´); sonst nach jedem Zeichen, das weder
// Buchstabe noch Ziffer ist, ausser nach solchen, die nie trennen (wie Buchstaben: @ & _ # * = …; Anführungszeichen;
// geschützte Leer- und Bindestriche; öffnende Klammer), nach % + € … nicht vor Buchstabe oder Ziffer, nach . , : ; nicht
// vor einem Buchstaben oder einer Ziffer (info@muster.ch, «100.200.300»: UAX #14 LB25 IS × NU; nach «-» trennt Chrome auch
// vor einer Ziffer); nie vor ) ] } ! ? , . : ; / (UAX #14 LB13, «https://» bleibt zusammen). Ausnahme: nach " # & * = > ~
// vor ( < [ { trennt Chrome doch («Pos.12*(Tel.», «L=(2.50)», in Chrome gemessen).
// Mit jeder Stelle mehr wird das Ergebnis nur grösser, nie kleiner.
const OHNE_LEER = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Yi}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}\p{Extended_Pictographic}\u2e80-\ua4cf\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
const DAVOR = new Set([...'\u2014\u00b4\u02c8\u02cc\u02df']);
const NIE_DANACH = new Set([...'@&_#*=~^`\'"«»‹›„“”‘’·<>([{\u00a0\u202f\u2007\u2011\u2060\ufeff']);
const VOR_KLAMMER = new Set([...'"#&*=>~']);
const KLAMMER_AUF = new Set([...'(<[{']);
const VOR_WORT_NICHT = new Set([...'%‰+−€$£¥°\\']);
const VOR_BUCHSTABE_NICHT = new Set([...'.,:;']);
const NIE_DAVOR = new Set([...')]}!?,.:;/']); // UAX #14 LB13: nie vor schliessender Klammer, ! ? , . : ; /
function trennt(a, b, festA, festB) {
  if (NIE_DAVOR.has(b[0])) return false;
  if (OHNE_LEER.test(a) || OHNE_LEER.test(b) || DAVOR.has(b[0])) return true;
  if (festA) return false;
  const c = a[0];
  if (NIE_DANACH.has(c)) return VOR_KLAMMER.has(c) && KLAMMER_AUF.has(b[0]);
  if (VOR_WORT_NICHT.has(c)) return !festB;
  if (VOR_BUCHSTABE_NICHT.has(c)) return !(festB && /^[\p{L}\p{Nd}]/u.test(b));
  return true;
}
const wortCache = new Map();
function wortZeilen(word, widthMm, pt, fett, ueberall = true) {
  const key = `${pt}|${fett ? 1 : 0}|${ueberall ? 1 : 0}|${widthMm.toFixed(3)}|${word}`;
  const hit = wortCache.get(key);
  if (hit) return hit;
  const units = word.match(/\P{M}\p{M}*|\p{M}+/gu) || [word];
  const n = units.length;
  // Breite vor Zeichen i in Einheiten (mit dem Zuschlag zum nächsten Zeichen); eine Zeile fasst limit Einheiten
  const limit = ((widthMm - RUND_MM) / (pt * PT_MM)) * EM;
  const x = [0];
  units.forEach((u, i) => x.push(x[i] + einheiten(u, fett) + (i + 1 < n ? zuschlag([...u].pop(), [...units[i + 1]][0], fett) : 0)));
  const fest = units.map((u) => FEST.test(u) && !OHNE_LEER.test(u));
  const stelle = units.map((u, i) => i > 0 && trennt(units[i - 1], u, fest[i - 1], fest[i]));
  const sicher = units.map((u, i) => i > 1 && units[i - 1] === '-' && fest[i - 2] && /^\p{L}/u.test(u));
  const memo = new Array(n + 1).fill(0);
  for (let s = n - 1; s >= 0; s -= 1) {
    if (x[n] - x[s] <= limit) { memo[s] = 1; continue; }
    let r = s + 1; // weiteste Stelle, bis zu der die Zeile reicht (mindestens ein Zeichen)
    while (r < n && x[r + 1] - x[s] <= limit) r += 1;
    const passt = (e) => x[e] - x[s] <= limit;
    let von = s + 1; // die Zeile endet frühestens an der letzten sicheren Stelle, die passt
    for (let e = r; e > s; e -= 1) if (sicher[e] && passt(e)) { von = e; break; }
    const sicherPasst = sicher[von] && passt(von);
    let best = -1;
    for (let e = von; e <= r; e += 1) if (stelle[e] && passt(e) && memo[e] > best) best = memo[e];
    if (!sicherPasst) {
      if (ueberall) best = Math.max(best, memo[r]); // keine Stelle passt: mitten im Wort, so weit es geht
      else { // keine Stelle passt: die Zeile ragt hinaus bis zu einer Trennstelle, spätestens der nächsten sicheren
        let e = s + 1;
        for (; e < n && !sicher[e]; e += 1) if (stelle[e] && memo[e] > best) best = memo[e];
        best = Math.max(best, e < n ? memo[e] : 0);
      }
    }
    memo[s] = 1 + best;
  }
  if (wortCache.size > 2000) wortCache.clear();
  wortCache.set(key, memo[0]);
  return memo[0];
}

// Fusszeile (print.css .pp-foot-line, 7.5 pt): links Firmenname und Kontaktzeilen in einer Zeile, rechts «Seite x/n»
// (6 mm Abstand) auf 188 mm. Gekürzt wird nach der Breite, nicht nach Zeichen: rund 120 Zeichen passen.
export const FUSS_PT = 7.5;
export const FUSS_ZEICHEN = 120; // ungefähr, für den Hinweis im Profil
export function fussZeile(kopf, rechts = 'Seite 99/99') {
  const k = sanitizeKopf(kopf);
  const text = [k.firma, ...kontaktZeilen(k.kontakt)].filter(Boolean).join(' · ');
  const room = 188 - 6 - textMm(rechts, FUSS_PT);
  if (textMm(text, FUSS_PT) <= room) return { text, gekuerzt: false };
  const chars = [...text];
  let n = chars.length;
  while (n > 0 && textMm(`${chars.slice(0, n).join('').trimEnd()}…`, FUSS_PT) > room) n -= 1;
  return { text: `${chars.slice(0, n).join('').trimEnd()}…`, gekuerzt: true };
}
export const fussText = (kopf, rechts) => fussZeile(kopf, rechts).text;

// Grösse des Logos aus der data-URL, damit der Druck mit der wirklichen Darstellung rechnet (print.js logoMass: nie
// vergrössert, ein breites Logo bleibt flacher als gewählt): { r: Höhe/Breite, w, h: Bildmasse in px, wie der Browser sie
// zeigt } oder null, wenn nicht lesbar (dann rechnet print.js mit der vollen Box). PNG: IHDR, Drehung aus eXIf vor den
// Bilddaten; JPEG: SOF-Marke, aus EXIF Drehung (Orientation 5–8: hoch statt quer) und Dichte (Chrome zeigt ein Bild mit
// 144 dpi und passenden PixelX/YDimension halb so gross); SVG: width/height in absoluten Einheiten, em oder rem (eine davon mit
// viewBox genügt), sonst nur viewBox – dann nurVerhaeltnis: true, ohne w/h (die Grösse setzt print.js). unsicher: EXIF
// nicht lesbar – Lage und Dichte offen.
let ratioCache = { url: null, v: null };
export function logoVerhaeltnis(url) {
  if (typeof url !== 'string' || !url) return null;
  if (ratioCache.url === url) return ratioCache.v;
  let v = null;
  try {
    v = readLogo(url);
  } catch {
    v = null;
  }
  ratioCache = { url, v };
  return v;
}

const SVG_UNITS = { '': 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, q: 96 / 101.6, in: 96, em: 16, rem: 16 };
const masse = (w, h, extra = {}) => (w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h) ? { r: h / w, w, h, ...extra } : null);
// EXIF (TIFF): Orientation, Auflösung (ResolutionUnit, X/YResolution) und PixelX/YDimension
function exifLesen(bin, at, len) {
  const le = bin.slice(at, at + 2) === 'II';
  if (!le && bin.slice(at, at + 2) !== 'MM') throw new Error('EXIF');
  const end = at + len;
  const u16 = (i) => { if (i + 2 > end) throw new Error('EXIF'); const a = bin.charCodeAt(i); const b = bin.charCodeAt(i + 1); return le ? a + b * 256 : a * 256 + b; };
  const u32 = (i) => (le ? u16(i) + u16(i + 2) * 65536 : u16(i) * 65536 + u16(i + 2));
  const out = {};
  const ifd = (off, sub) => {
    const n = u16(at + off);
    for (let k = 0; k < n; k += 1) {
      const e = at + off + 2 + k * 12;
      const tag = u16(e);
      const type = u16(e + 2);
      const zahl = () => (type === 3 ? u16(e + 8) : u32(e + 8));
      const bruch = () => { const p = at + u32(e + 8); const d = u32(p + 4); return d ? u32(p) / d : 0; };
      if (!sub && tag === 0x0112) out.orientation = zahl();
      else if (!sub && tag === 0x0128) out.unit = zahl();
      else if (!sub && tag === 0x011a) out.xres = bruch();
      else if (!sub && tag === 0x011b) out.yres = bruch();
      else if (!sub && tag === 0x8769) out.sub = zahl();
      else if (sub && tag === 0xa002) out.px = zahl();
      else if (sub && tag === 0xa003) out.py = zahl();
    }
  };
  ifd(u32(at + 4), false);
  if (out.sub) ifd(out.sub, true);
  return out;
}
// Bildmasse nach EXIF: zuerst die Dichte (wie Chrome: nur in dpi und wenn PixelX/YDimension genau dazu passen), dann die Drehung
function nachExif(w, h, e) {
  let W = w;
  let H = h;
  if (e.unit === 2 && e.xres > 0 && e.yres > 0 && e.px && e.py && Math.round(w * 72 / e.xres) === e.px && Math.round(h * 72 / e.yres) === e.py) { W = e.px; H = e.py; }
  return e.orientation >= 5 && e.orientation <= 8 ? [H, W] : [W, H];
}
// SVG-Text ohne Kommentare: jedes «<!--» bis zum nächsten «-->»; fehlt das Ende, bleibt der Rest stehen (wie die Regex)
function svgOhneKommentare(s) {
  let out = '';
  let i = 0;
  for (;;) {
    const a = s.indexOf('<!--', i);
    if (a < 0) break;
    const e = s.indexOf('-->', a + 4);
    if (e < 0) break;
    out += s.slice(i, a);
    i = e + 3;
  }
  return out + s.slice(i);
}

// erstes «<!DOCTYPE …>» weg, mit internem Teil «[ … ]» (dessen ENTITY kann selbst «>» oder «<svg» enthalten)
function svgOhneDoctype(s) {
  const a = s.indexOf('<!DOCTYPE');
  if (a < 0) return s;
  let j = a + 9;
  while (j < s.length && s[j] !== '[' && s[j] !== '>') j++;
  if (s[j] === '[') {
    const ende = /\]\s*>/g;
    ende.lastIndex = j + 1;
    const m = ende.exec(s);
    if (m) return s.slice(0, a) + s.slice(m.index + m[0].length);
  }
  const e = s.indexOf('>', a + 9);
  return e < 0 ? s : s.slice(0, a) + s.slice(e + 1);
}

// Starttag des Wurzelelements «<svg …>» (Wortgrenze nach svg), '' ohne
function svgWurzel(s) {
  let i = 0;
  for (;;) {
    const a = s.indexOf('<svg', i);
    if (a < 0) return '';
    if (!/\w/.test(s[a + 4] || '')) {
      const e = s.indexOf('>', a + 4);
      return e < 0 ? '' : s.slice(a, e + 1);
    }
    i = a + 4;
  }
}

function readLogo(url) {
  const m = /^data:image\/(png|jpeg|svg\+xml);base64,/.exec(url);
  if (!m) return null;
  const bin = atob(url.slice(m[0].length));
  if (m[1] === 'png') {
    if (bin.slice(1, 4) !== 'PNG' || bin.slice(12, 16) !== 'IHDR') return null;
    const u32 = (i) => bin.charCodeAt(i) * 2 ** 24 + bin.charCodeAt(i + 1) * 2 ** 16 + bin.charCodeAt(i + 2) * 2 ** 8 + bin.charCodeAt(i + 3);
    let e = {};
    let unsicher = false;
    // eXIf zählt nur vor den Bilddaten (Chrome)
    for (let i = 8; i + 8 <= bin.length;) {
      const len = u32(i);
      const type = bin.slice(i + 4, i + 8);
      if (type === 'IDAT' || type === 'IEND') break;
      if (type === 'eXIf') { try { e = exifLesen(bin, i + 8, len); } catch { unsicher = true; } }
      i += 12 + len;
    }
    const [w, h] = nachExif(u32(16), u32(20), e);
    return masse(w, h, unsicher ? { unsicher } : {});
  }
  if (m[1] === 'jpeg') {
    if (bin.charCodeAt(0) !== 0xff || bin.charCodeAt(1) !== 0xd8) return null;
    const u16 = (i) => bin.charCodeAt(i) * 256 + bin.charCodeAt(i + 1);
    let e = {};
    let unsicher = false;
    for (let i = 2; i + 9 < bin.length;) {
      if (bin.charCodeAt(i) !== 0xff) return null;
      const mark = bin.charCodeAt(i + 1);
      if (mark === 0xff) { i += 1; continue; }
      if (mark === 0x01 || (mark >= 0xd0 && mark <= 0xd8)) { i += 2; continue; }
      if (mark === 0xd9 || mark === 0xda) return null; // Bilddaten ohne Grösse davor
      if (mark === 0xe1 && bin.slice(i + 4, i + 10) === 'Exif\0\0' && !e.gelesen) {
        try { e = { ...exifLesen(bin, i + 10, u16(i + 2) - 8), gelesen: true }; } catch { unsicher = true; }
      }
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
        const [w, h] = nachExif(u16(i + 7), u16(i + 5), e);
        return masse(w, h, unsicher ? { unsicher } : {});
      }
      i += 2 + u16(i + 2);
    }
    return null;
  }
  // SVG ist XML: Element- und Attributnamen wie im Browser genau so geschrieben (WIDTH, viewbox gelten nicht), das Wurzelelement
  // nach Kommentaren und DOCTYPE (dessen ENTITY kann selbst «<svg» enthalten); zwischen Zahl und Einheit kein Leerraum
  // («300 px» gilt im Browser nicht – das Bild hat dann keine eigene Breite)
  // linear gesucht (ohne Regex über die ganze Datei): ein Logo mit vielen «<!--» ohne Ende legte sonst den Tab für
  // Sekunden lahm (Gesamtprüfung 26.12.2026, X-1) – gleiche Regeln wie /<!--[\s\S]*?-->/g, /<!DOCTYPE(?:[^[>]*\[[\s\S]*?\]\s*>|[^>]*>)/
  // und /<svg\b[^>]*>/
  const ohne = svgOhneDoctype(svgOhneKommentare(bin));
  const tag = svgWurzel(ohne);
  const attr = (name) => {
    const a = new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag);
    return a ? a[1].trim() : '';
  };
  const length = (text) => {
    const x = /^([\d.]+(?:e[+-]?\d+)?)(px|pt|pc|mm|cm|q|in|em|rem)?$/i.exec(text);
    return x ? Number(x[1]) * SVG_UNITS[(x[2] || '').toLowerCase()] : NaN;
  };
  const w = length(attr('width'));
  const h = length(attr('height'));
  const size = masse(w, h);
  if (size) return size;
  // nur viewBox (Breite/Höhe fehlen oder in %): mit einer der beiden Grössen folgt die andere; ohne beide hat das Bild keine
  // eigene Grösse – im Druck zählt es dann für die Breite der Spalte nicht mit (Chrome), darum setzt print.js die Grösse
  // selbst (nurVerhaeltnis)
  const box = attr('viewBox').split(/[\s,]+/).map(Number);
  const v = box.length === 4 ? masse(box[2], box[3]) : null;
  if (!v) return null;
  if (w > 0 && Number.isFinite(w)) return masse(w, w * v.r);
  if (h > 0 && Number.isFinite(h)) return masse(h / v.r, h);
  // Breite oder Höhe in einer Einheit, die hier nicht gerechnet wird: nach der Schrift (ex, ch, lh, cap, ic) gibt der Browser
  // dem Bild eine eigene Grösse, nur hängt sie von der Schrift ab (eigeneGroesse); sonst (vw, vh …) womöglich keine – print.js
  // rechnet dann mit beiden Fällen (groesseOffen)
  const einheiten = [attr('width'), attr('height')].map((x) => /^([\d.]+(?:e[+-]?\d+)?)([a-z]+)$/i.exec(x)).filter(Boolean);
  if (!einheiten.length) return { r: v.r, nurVerhaeltnis: true };
  const eigen = einheiten.every((x) => Number(x[1]) > 0 && /^r?(?:ex|ch|lh|cap|ic)$/i.test(x[2]));
  // Breite und Höhe in derselben Einheit: ohne Inline-Stil (Kopf wie bisher) zeichnet Chrome das Bild in deren Verhältnis, nicht in
  // dem des viewBox – rBild (Höhe/Breite) für die Rechnung dort (Änderungsprüfung 7, Ä7-1: 100×300-viewBox mit 40ex×16ex war 45 statt 6 mm breit)
  const [ew, eh] = [attr('width'), attr('height')].map((x) => /^([\d.]+(?:e[+-]?\d+)?)([a-z]+)$/i.exec(x));
  // nur Einheiten, die Chrome kennt (sonst gilt das Attribut nicht und das viewBox-Verhältnis bleibt; Änderungsprüfung 8)
  const einheit = (u) => u.toLowerCase().replace(/^(r?)(?:ex|ch)$/, '$1ex'); // ex und ch sind etwa gleich gross (Ä8-1: 40ex×8ch)
  const css = (e) => /^(?:r?(?:ex|ch|lh|cap|ic)|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max))$/i.test(e[2]);
  const rBild = ew && eh && css(ew) && einheit(ew[2]) === einheit(eh[2]) && Number(ew[1]) > 0 && Number(eh[1]) > 0 ? Number(eh[1]) / Number(ew[1]) : 0;
  const rB = Number.isFinite(rBild) ? rBild : 0;
  return { r: v.r, nurVerhaeltnis: true, groesseOffen: true, ...(eigen ? { eigeneGroesse: true } : {}), ...(rB ? { rBild: rB } : {}) };
}

// Schriftstufe des Firmennamens im Kopfband nach der Länge: [CSS-Klasse, Schrift in pt]
export const firmaStufe = (firma) => {
  const n = String(firma || '').length;
  return n <= 24 ? ['', 16] : n <= 36 ? ['m', 13] : ['s', 11];
};
