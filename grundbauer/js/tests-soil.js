// Bodenklassen (js/soil-classes.js, js/soil-dialog.js): Klassierung im Plastizitätsdiagramm, Schätzwerte einer Schicht,
// Modell und Link, Foto, Skizze, Hinweise in beiden Sprachen. Die Werte je Klasse kommen aus dem Modul, nicht als
// Zahlen; tools/check-web-data.mjs vergleicht sie mit data/baugrundwerte_uscs.csv.
import {
  SOIL_CLASSES, EST_FIELDS, PHI_TOLERANCE, A_LINE_FLAT, soilClass, soilName, classifyPlasticity, soilsFromText, isEstimated, chooseSoil,
  ownValue, refillEstimate, soilLayers, countedSoilLayers, prefillSoil, soilFieldText, soilHelp, soilNote, soilAssumption, soilPhotoNote,
} from './soil-classes.js';
import { plasticityChart, plasticityPoint, plasticityText, labProblem } from './soil-dialog.js';
import { emptyModel, sanitizeModel, inputIssues, LIMITS, MODES, clone } from './model.js';
import { encodeLink, decodeLink, soilRowHtml } from './app.js';
import { photoTaskModel } from './photo-task.js';
import { soilKind, withSoil } from './figure.js';
import { fieldPathText } from './messages.js';
import { setLanguage, lang } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const layerOf = (parts = {}) => ({ id: 0, side: 'active', h: 3, gamma: null, phi: null, c: 0, ME: null, ...parts });
const CM = soilClass('CM');
const GP = soilClass('GP');

function tableGroup() {
  const checks = [];
  checks.push(check(SOIL_CLASSES.length === 14 && new Set(SOIL_CLASSES.map((s) => s.key)).size === 14, '14 Klassen, jede einmal'));
  checks.push(check(SOIL_CLASSES.every((s) => s.phi - PHI_TOLERANCE >= LIMITS.phi[0] && s.phi + PHI_TOLERANCE <= LIMITS.phi[1] && s.gammaMin >= LIMITS.gamma[0] && s.gammaMax <= LIMITS.gamma[1]
    && s.gammaMin < s.gamma && s.gamma < s.gammaMax), 'φ ± Toleranz und γ liegen in den Grenzen der Eingabe, γ ist die Mitte des Bereichs'));
  checks.push(check(SOIL_CLASSES.every((s) => s.de && s.en && s.de !== s.en || s.key === 'ML'), 'Name in beiden Sprachen'));
  checks.push(check(soilClass('XY') === null && soilClass(undefined) === null && soilName('XY') === '', 'Unbekannte Klasse: null, kein Name'));
  return { title: 'Bodenklassen: Tabelle', checks };
}

function chartGroup() {
  const checks = [];
  const cases = [
    [29, 12, 'CL'], [24, 18, 'CL-ML'], [38, 17, 'CM'], [71, 26, 'CH'], [44, 34, 'ML'], [66, 45, 'MH'], [18, 15, 'ML'],
    // Grenzen nach SN 670 004-2b-NA: 50 % gehört noch zu CM und ML, I_P = 7 noch zu CL-ML
    [30, 15, 'CM'], [50, 20, 'CM'], [50, 40, 'ML'], [50.1, 20, 'CH'], [50.1, 40, 'MH'], [29.8, 22.8, 'ML'], [28, 21, 'CL-ML'], [28, 20.9, 'CL'], [23, 19, 'CL-ML'],
  ];
  for (const [wl, wp, key] of cases) checks.push(check(classifyPlasticity(wl, wp).key === key, `w_L ${wl}, w_P ${wp} → ${key} (${classifyPlasticity(wl, wp).key})`));
  checks.push(check(classifyPlasticity(22.1, 15.1).key === 'CL-ML' && classifyPlasticity(22.1, 15.1).ip === 7 && 22.1 - 15.1 > 7, 'I_P = 7 genau zählt als CL-ML, auch mit Rundungsrest (22.1 − 15.1 = 7.000…002)'));
  checks.push(check(classifyPlasticity(24, 20).key === 'CL-ML' && classifyPlasticity(24, 20.1).key === 'ML', 'Waagrechter Teil bei I_P = 4: darauf CL-ML, darunter ML'));
  // Genau auf der A-Linie zählt der Punkt als darüber
  checks.push(check([35, 60, 80].every((wl) => classifyPlasticity(wl, wl - 0.73 * (wl - 20)).above && !classifyPlasticity(wl, wl - 0.73 * (wl - 20) + 0.01).above), 'Auf der A-Linie: Ton, knapp darunter: Silt'));
  checks.push(check(Math.abs(0.73 * (A_LINE_FLAT - 20) - 4) < 0.02, 'Knick der A-Linie bei I_P = 4'));
  checks.push(check(SOIL_CLASSES.some((s) => s.key === 'CL-ML') && ['CL-ML', 'CL', 'CM', 'CH', 'ML', 'MH'].every(soilClass), 'Jede Klasse des Diagramms steht in der Tabelle'));

  for (const width of [230, 320, 440, 560]) {
    const svg = plasticityChart(41, 18, { width });
    const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    checks.push(check(!/NaN|undefined|Infinity/.test(svg) && svg.includes('class="dot"') && Math.min(...sizes) >= 11, `Diagramm ${width} px: Punkt da, Schrift ab 11 px, keine kaputten Zahlen`));
  }
  // Klick: der angeklickte Ort als ganze Laborwerte. Jeder ganze Punkt kommt genau zurück, jeder andere bleibt in seinem
  // Feld (ganz schmale Zwickel ohne ganzen Punkt ausgenommen)
  for (const width of [230, 299, 440, 560]) {
    const sx = (width - 58) / 100;
    const sy = Math.min(4, Math.max(3.1, sx));
    const at = (wl, ip) => plasticityPoint(44 + wl * sx, 14 + (60 - ip) * sy, width);
    let off = '';
    let points = 0;
    let other = 0;
    for (let wl = 3; wl <= 100; wl += 1) for (let ip = 1; ip <= Math.min(60, wl - 2); ip += 1) {
      points += 1;
      if (!same(at(wl, ip), [wl, wl - ip])) off += ` ${wl}/${wl - ip}`;
    }
    for (let wl = 5.3; wl < 100; wl += 0.7) for (let ip = 1.2; ip < Math.min(60, wl - 2); ip += 0.7) {
      const [l, p] = at(wl, ip);
      if (labProblem(l, p, String(l), String(p)) || Math.abs(l - wl) >= 1 || Math.abs(l - p - ip) >= 1) off += ` ${wl.toFixed(1)}/${ip.toFixed(1)} → ${l}/${p}`;
      if (classifyPlasticity(l, p).key !== classifyPlasticity(wl, wl - ip).key) other += 1;
    }
    checks.push(check(points > 4000 && !off && other < 5, `Klick bei ${width} px: ${points} ganze Punkte genau, andere höchstens 1 % daneben und im selben Feld (${other} Ausnahmen)${off.slice(0, 160)}`));
    checks.push(check(at(20, 40) === null && at(120, 30) === null && at(60, 75) === null && at(60, -20) === null && same(at(101, 30), [100, 70]) && same(at(80, -1), [80, 79]) && same(at(10, 9.9), [10, 2]),
      `Klick bei ${width} px: neben den Feldern nichts, knapp am Rand der Rand`));
  }
  // „CL-ML“ steht neben seinem Feld: Die waagrechte Hilfslinie läuft bei keiner Plastizitätszahl hindurch
  let crossed = '';
  let loose = ''; // und die Hinweislinie beginnt immer gleich unter dem Kürzel
  for (const width of [230, 299, 440, 560]) for (let ip = 5; ip <= 60; ip += 0.5) {
    const svg = plasticityChart(80, 80 - ip, { width });
    const label = Number(svg.match(/<text class="h-out" x="[^"]+" y="([^"]+)"/)[1]) - 4.5;
    if (Math.abs(label - Number(svg.match(/class="dot" cx="[^"]+" cy="([^"]+)"/)[1])) < 8) crossed += ` ${ip} bei ${width} px`;
    const gap = Number(svg.match(/<line class="l-k" x1="[^"]+" y1="([^"]+)"[^>]* stroke-width="1"\/>/)[1]) - label;
    if (gap < 6 || gap > 24) loose += ` ${ip} bei ${width} px: ${gap.toFixed(1)}`;
  }
  checks.push(check(!crossed, `Keine Hilfslinie durch „CL-ML“${crossed.slice(0, 160)}`));
  checks.push(check(!loose, `Hinweislinie beginnt gleich unter „CL-ML“${loose.slice(0, 160)}`));
  // Kürzel eines Felds: Die Hilfslinien des Punkts laufen nicht hindurch, solange im Feld Platz ist
  for (const [wl, wp] of [[38, 28], [41, 30], [66, 20], [74, 60], [40, 15]]) {
    const s = plasticityChart(wl, wp, { width: 288 });
    const guides = [...s.matchAll(/<line class="l-o" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)].map((m) => m.slice(1).map(Number));
    const names = [...s.matchAll(/<text class="h-(ml|mh|cm|ch)" x="([^"]+)" y="([^"]+)"/g)].map((m) => ({ name: m[1], x: Number(m[2]), y: Number(m[3]) - 4.5 }));
    const hit = names.filter((n) => guides.some(([x1, y1, x2, y2]) => Math.max(x1, x2) > n.x - 10 && Math.min(x1, x2) < n.x + 10 && Math.max(y1, y2) > n.y - 5 && Math.min(y1, y2) < n.y + 5));
    checks.push(check(guides.length === 2 && names.length === 4 && !hit.length, `w_L ${wl}, w_P ${wp}: keine Hilfslinie durch ein Kürzel${hit.length ? ` – ${hit.map((n) => n.name).join(', ')}` : ''}`));
  }
  checks.push(check(!plasticityChart(null, null).includes('class="dot"') && !plasticityChart(20, 30).includes('class="dot"'), 'Ohne gültige Werte kein Punkt'));
  checks.push(check(/<path class="dot"/.test(plasticityChart(95, 25)) && plasticityText(95, 25).includes('über dem Bildrand'), 'I_P über 60: Pfeil am Rand und Hinweis'));
  // Liegt der Punkt auf dem Kürzel eines Felds, rückt es zur Seite
  // Mitte jedes Kürzels, zurückgerechnet auf w_L und I_P, bleibt in seinem Feld und frei vom Punkt – bei jeder Breite
  const home = { CL: [20, 11.5], CM: [40, 25], CH: [66, 45], ML: [41, 6], MH: [74, 16] };
  let lost = '';
  let moved = 0;
  for (const width of [230, 280, 440]) {
    const sx = (width - 58) / 100;
    const sy = Math.min(4, Math.max(3.1, sx));
    for (let wl = 4; wl <= 100; wl += 3) for (let ip = 1; ip < Math.min(wl, 60); ip += 3) {
      const svg = plasticityChart(wl, wl - ip, { width });
      for (const [name, [x0, y0]] of Object.entries(home)) {
        const m = svg.match(new RegExp(`x="([\\d.]+)" y="([\\d.]+)"[^>]*>${name}</text>`));
        const at = [(Number(m[1]) - 44) / sx, 60 - (Number(m[2]) - 4.5 - 14) / sy];
        const away = Math.hypot((at[0] - x0) * sx, (at[1] - y0) * sy) > 1;
        if (away) moved += 1;
        if (away && classifyPlasticity(at[0], at[0] - at[1]).key !== name) lost += ` ${name} bei ${wl}/${wl - ip}, ${width} px;`;
      }
    }
  }
  checks.push(check(!lost && moved > 50, `Kürzel weicht dem Punkt aus und bleibt im eigenen Feld (${moved} Lagen)${lost.slice(0, 200)}`));
  const text = (wl, wp) => plasticityText(wl, wp).replace(/\u00a0/g, ' ');
  checks.push(check(labProblem(null, null, '', '') && labProblem(40, null, '40', '') && labProblem(null, 20, 'x', '20') && labProblem(120, 20, '120', '20') && labProblem(20, 30, '20', '30')
    && labProblem(20, 20, '20', '20') && labProblem(41, 18, '41', '18') === '', 'Fehlende oder unmögliche Laborwerte: Meldung statt Klasse'));
  checks.push(check(/Prozent/.test(labProblem(0.6, 0.25, '0.6', '0.25')) && /Prozent/.test(labProblem(60, 0.25, '60', '0.25')), 'Laborwerte als Anteil (0.6 statt 60): Meldung statt „ML“ mit φ ≈ 30°'));
  checks.push(check(text(49.99, 20).includes('49.99 − 20 = <b>29.99 %</b>') && text(41, 18).includes('= <b>23 %</b>') && text(41.5, 18).includes('= <b>23.5 %</b>'), 'Differenz mit so vielen Stellen wie die Laborwerte (49.99 − 20 ist nicht 30)'));
  checks.push(check(text(41, 18).includes('= <b>23 %</b>') && text(41, 18).includes('0.73 · (41 − 20) = 15.3 %') && plasticityText(41, 18).includes('CM · ') && text(41, 18).includes('von 30 bis 50 %'), 'Rechenweg mit I_P, A-Linie, Grenze und Klasse'));
  checks.push(check(text(40, 25.4).includes('Punkt auf der Linie: <b>Ton</b>') && text(41, 18).includes('Punkt darüber: <b>Ton</b>'), 'Punkt genau auf der A-Linie heisst nicht „darüber“'));
  checks.push(check(!plasticityText(24, 18).includes('<b>Ton</b>') && text(24, 18).includes('≤ 7 %') && text(50, 20).includes('30 bis 50 %') && text(50, 40).includes('bis 50 %: nicht') && text(51, 20).includes('über 50 %'), 'CL-ML: nicht „Ton“, sondern Übergang mit I_P ≤ 7 %; 50 % ist noch nicht hochplastisch'));
  checks.push(check(text(31, 23).includes('= 8.03 %') && plasticityText(31, 23).includes('<b>Silt</b>') && text(25, 21.04).includes('3.96 %'), 'Knapp neben der A-Linie mehr Stellen statt „8 %“ unter „8 %“'));
  checks.push(check(text(27.5, 20.55).includes('= <b>6.95 %</b>') && text(27.5, 20.46).includes('= <b>7.04 %</b>') && text(27, 20).includes('= <b>7 %</b>') && text(29.996, 12).includes('29.996 −'), 'Knapp neben 7 % und 30 %: mehr Stellen'));
  // Was „übernehmen“ einsetzt, steht im Fenster: φ und γ der Klasse; dazu der Hinweis auf organische Böden im selben Feld
  checks.push(check([[41, 18], [66, 44], [24, 18], [71, 26], [44, 34], [29, 12]].every(([wl, wp]) => {
    const soil = soilClass(classifyPlasticity(wl, wp).key);
    return text(wl, wp).includes(`φ ≈ ${soil.phi}° ± ${PHI_TOLERANCE}° · γ ≈ ${soil.gamma} kN/m³`);
  }), 'Ergebnis nennt φ und γ, die übernommen werden'));
  checks.push(check(text(50, 30).includes('organisch (OL)') && text(50.1, 30).includes('organisch (OH)') && text(24, 18).includes('organisch (OL)'), 'Hinweis auf organischen Boden: OL bis w_L = 50 %, darüber OH'));
  return { title: 'Bodenklassen: Plastizitätsdiagramm', checks };
}

function estimateGroup() {
  const checks = [];
  const a = layerOf();
  chooseSoil(a, 'CM');
  checks.push(check(a.phi === CM.phi && a.gamma === CM.gamma && a.c === 0 && a.ME === null && same(a.est, ['phi', 'gamma']), 'Leere Schicht: φ und γ geschätzt, c und M_E bleiben'));
  chooseSoil(a, 'GP');
  checks.push(check(a.phi === GP.phi && a.gamma === GP.gamma && a.soil === 'GP', 'Andere Klasse: Schätzwerte folgen'));
  a.phi = 27.5;
  ownValue(a, 'phi');
  chooseSoil(a, 'CM');
  checks.push(check(a.phi === 27.5 && a.gamma === CM.gamma && same(a.est, ['gamma']), 'Eigener Wert bleibt bei neuer Klasse stehen'));
  a.phi = null;
  checks.push(check(refillEstimate(a, 'phi') && a.phi === CM.phi && same(a.est, ['phi', 'gamma']), 'Geleertes Feld: wieder der Schätzwert'));
  checks.push(check(!refillEstimate(a, 'c') && !refillEstimate(layerOf(), 'phi'), 'Kein Schätzwert für c und ohne Klasse'));
  chooseSoil(a, '');
  checks.push(check(a.phi === null && a.gamma === null && !('soil' in a) && !('est' in a), 'Klasse abgewählt: Schätzwerte weg, Felder leer'));
  const own = layerOf({ gamma: 21, phi: 33, c: 5 });
  chooseSoil(own, 'SM');
  checks.push(check(own.gamma === 21 && own.phi === 33 && own.c === 5 && own.soil === 'SM' && !('est' in own), 'Werte vom Blatt bleiben, nur die Klasse kommt dazu'));
  chooseSoil(own, '');
  checks.push(check(own.gamma === 21 && own.phi === 33, 'Klasse abgewählt: eigene Werte bleiben'));
  // Neue Schicht: Vorgaben der App gelten, bis sie jemand selbst ausfüllt – auch nach Neuladen, Datei, Link und ↶
  const fresh = layerOf({ gamma: 20, phi: 30, pre: ['phi', 'gamma'] });
  chooseSoil(fresh, 'CM');
  checks.push(check(fresh.phi === CM.phi && fresh.gamma === CM.gamma && !('pre' in fresh), 'Vorgefüllte neue Schicht: Klasse ersetzt die Vorgaben'));
  const loaded = sanitizeModel(JSON.parse(JSON.stringify({ ...emptyModel(), layers: [layerOf({ gamma: 20, phi: 30, pre: ['gamma', 'phi', 'c'] })] }))).layers[0];
  checks.push(check(same(loaded.pre, ['phi', 'gamma']), 'Vorgabe übersteht das Neuladen'));
  loaded.phi = 33;
  ownValue(loaded, 'phi');
  chooseSoil(loaded, 'CM');
  checks.push(check(loaded.phi === 33 && loaded.gamma === CM.gamma && same(loaded.est, ['gamma']), '… und endet beim eigenen Wert'));
  const undrained = layerOf({ gamma: 19, phi: 0, c: 40 });
  chooseSoil(undrained, 'CM');
  checks.push(check(undrained.phi === 0 && !('est' in undrained), 'φ = 0 mit c_u (undrainiert) bleibt in jeder Berechnung'));
  const typo = layerOf({ gamma: 19, phi: 0, c: NaN });
  chooseSoil(typo, 'CL');
  checks.push(check(typo.phi === 0, '… auch solange c gerade keine Zahl ist („4o“)'));
  // Feld nach der Wahl: abgewählte Klasse leert es, eine unlesbare Eingabe bleibt stehen
  const off = layerOf({ gamma: 20 });
  chooseSoil(off, 'CM');
  chooseSoil(off, '');
  checks.push(check(off.phi === null && soilFieldText(off.phi, 24) === '' && soilFieldText(off.gamma, 20) === null && soilFieldText(24, null) === '24' && soilFieldText(NaN, null) === null, 'Klasse abgewählt: Feld wieder leer'));
  // Neue Schicht wie die darüber: gleiche Schlüsselfolge wie nach dem Laden, sonst steht die Aufgabe doppelt in „Zuletzt“
  const above = layerOf({ gamma: 20 });
  chooseSoil(above, 'CM');
  const below = layerOf({ id: 1, gamma: above.gamma, phi: above.phi });
  prefillSoil(below, above);
  const twice = { ...emptyModel(), layers: [above, below] };
  checks.push(check(same(below.est, ['phi']) && same(below.pre, ['phi', 'gamma']) && JSON.stringify(sanitizeModel(clone(twice)).layers) === JSON.stringify(twice.layers), 'Neue Schicht mit Klasse: nach dem Laden gleiches JSON'));
  checks.push(check(soilHelp(below).includes('γ: Vorgabe') && !soilHelp(below).includes('Dein Wert'), '… und ihre Vorgabe heisst nicht „Dein Wert“'));
  const bad = layerOf({ id: 2, gamma: 20, phi: 30 });
  prefillSoil(bad, { ...above, phi: NaN });
  checks.push(check(bad.phi === CM.phi && same(bad.est, ['phi']), '… φ darüber keine Zahl: Schätzwert der Klasse, nicht 30°'));
  const drop = layerOf({ id: 3, gamma: above.gamma, phi: above.phi });
  prefillSoil(drop, above);
  chooseSoil(drop, '');
  checks.push(check(drop.phi === null && same(drop.pre, ['gamma']) && JSON.stringify(sanitizeModel(clone({ ...emptyModel(), layers: [{ ...drop, id: 0 }] })).layers) === JSON.stringify([{ ...drop, id: 0 }]), '… kopierte Klasse abgewählt: nach dem Laden gleiches JSON'));
  chooseSoil(below, 'GP');
  checks.push(check(below.gamma === soilClass('GP').gamma && !('pre' in below), '… eine andere Klasse ersetzt sie'));
  const zero = layerOf({ gamma: 19, phi: 0, c: 0 });
  chooseSoil(zero, 'CM');
  checks.push(check(zero.phi === CM.phi && isEstimated(zero, 'phi') && !isEstimated(zero, 'gamma'), 'φ = 0 ohne Kohäsion gilt als fehlend'));
  return { title: 'Bodenklassen: Schätzwerte', checks };
}

function modelGroup() {
  const checks = [];
  const model = { ...emptyModel(), mode: 'footing', layers: [layerOf({ h: 4 }), layerOf({ id: 1, gamma: 21, phi: 35 })] };
  chooseSoil(model.layers[0], 'CM');
  model.layers[1].soil = 'GP';
  const clean = sanitizeModel(model);
  checks.push(check(same(clean.layers, model.layers), 'Klasse und Markierung überstehen sanitizeModel'));
  checks.push(check(same(decodeLink(encodeLink(clean)).model.layers, clean.layers), '… und den Link'));
  checks.push(check(emptyModel().layers.every((l) => !('soil' in l)) && sanitizeModel({ ...emptyModel(), layers: [layerOf({ gamma: 20, phi: 30 })] }).layers.every((l) => !('soil' in l) && !('est' in l)),
    'Ohne Klasse keine neuen Felder (alte Stände bleiben gleich)'));
  const warn = [];
  const odd = sanitizeModel({ ...emptyModel(), layers: [
    { ...layerOf({ gamma: 20, phi: 30 }), soil: 'ZZ', est: ['phi'] }, { ...layerOf({ id: 1, gamma: 20, phi: 30.5 }), soil: 'CM', est: ['phi', 'gamma', 'c'] },
    { ...layerOf({ id: 2, gamma: 20, phi: 30 }), soil: { a: 1 }, est: 'phi' }, { ...layerOf({ id: 3, gamma: CM.gamma, phi: CM.phi }), soil: 'CM', est: ['gamma', 'phi', 'phi'] },
  ] }, warn);
  checks.push(check(!('soil' in odd.layers[0]) && !('est' in odd.layers[0]) && !('soil' in odd.layers[2]), 'Unbekannte Klasse fällt weg'));
  checks.push(check(odd.layers[1].soil === 'CM' && !('est' in odd.layers[1]), 'Markierung nur, solange der Wert der Klasse im Feld steht'));
  checks.push(check(same(odd.layers[3].est, ['phi', 'gamma']), 'Markierung in fester Reihenfolge, nichts doppelt'));
  const blank = sanitizeModel({ ...emptyModel(), layers: [layerOf({ gamma: 20, soil: 'CM' })] }).layers[0];
  const left = sanitizeModel({ ...emptyModel(), layers: [layerOf({ gamma: null, phi: 30, soil: 'CM' })] }).layers[0];
  checks.push(check(left.gamma === CM.gamma && left.phi === 30 && same(left.est, ['gamma']), 'Geleertes Feld im Speicher (null): beim Laden der Schätzwert'));
  const typo = sanitizeModel({ ...emptyModel(), layers: [layerOf({ gamma: 20, phi: NaN, soil: 'CM' })] }).layers[0];
  checks.push(check(Number.isNaN(typo.phi) && !('est' in typo), 'Eingabe, die keine Zahl ist („12a“): bleibt nach dem Neuladen ein Fehler, kein stiller Schätzwert'));
  checks.push(check(blank.phi === CM.phi && blank.gamma === 20 && same(blank.est, ['phi']), 'Leeres Feld mit Klasse: beim Laden der Schätzwert'));
  checks.push(check(fieldPathText('layers.0.soil') === 'Schicht 1: Bodenklasse', `Meldung nennt das Feld: ${fieldPathText('layers.0.soil')}`));
  checks.push(check(MODES.every((mode) => {
    const m = { ...emptyModel(), mode, layers: SOIL_CLASSES.slice(0, 5).map((s, id) => { const l = layerOf({ id }); chooseSoil(l, s.key); return l; }) };
    return !inputIssues(sanitizeModel(m)).some((issue) => /^layer\.(phi|gamma)$/.test(issue.field || ''));
  }), 'Schätzwerte sind in jeder Berechnung gültige Eingaben'));
  const both = { ...emptyModel(), mode: 'wall', layers: [layerOf(), layerOf({ id: 1, side: 'passive' }), layerOf({ id: 2 })] };
  checks.push(check(same(soilLayers(both).map((x) => [x.layer.id, x.nr, x.side]), [[0, 1, ''], [2, 2, ''], [1, 1, 'passiv']]), 'Nummer und Seite wie in der Eingabe'));
  const counted = (patch, sides = 'ap') => { const m = { ...both, H: 6, T: 0, ...patch, layers: [...sides].map((s, i) => layerOf({ id: i, side: s === 'a' ? 'active' : 'passive', h: 3, soil: 'CM' })) }; return countedSoilLayers(m).map((x) => `${x.side ? 'p' : 'a'}${x.nr}`).join(' '); };
  checks.push(check(counted({ mode: 'earth' }, 'aaapp') === 'a1 a2' && counted({ mode: 'earth', T: 2 }, 'aaapp') === 'a1 a2 a3 p1' && counted({ mode: 'atRest', T: 2 }, 'aaap') === 'a1 a2' && counted({ mode: 'earth', T: 3.5 }, 'app') === 'a1 p1 p2', 'Hinweis nur für Schichten, die mitrechnen (Tiefe, passive Seite erst ab T > 0)'));
  checks.push(check(counted({ mode: 'sheetPile' }, 'aaap') === 'a1 a2 a3 p1' && counted({ mode: 'slope' }, 'aaa') === 'a1 a2 a3' && counted({ mode: 'earth', H: NaN }, 'aap') === 'a1 a2 p1', '… Spundwand, Böschung und ohne H: alle'));
  checks.push(check(['atRest', 'slope', 'footing'].every((mode) => soilLayers({ ...both, mode }).length === 2), 'Berechnungen ohne passive Seite zählen nur die aktiven Schichten'));
  return { title: 'Bodenklassen: Modell, Datei und Link', checks };
}

function photoGroup() {
  const checks = [];
  const read = (text) => { const s = soilsFromText(text)[0]; return s ? s.key : null; };
  checks.push(check(read('CL / CM') === 'CM' && read('CM/CL') === 'CM' && read('GW - GP') === 'GP', 'Zwei Klassen: die mit dem kleineren φ'));
  checks.push(check(read('CL-ML') === 'CL-ML' && read('CL–ML') === 'CL-ML' && read('cl') === 'CL', 'CL-ML bleibt eine Klasse, Strich und Schreibweise egal'));
  checks.push(check(read('SC-SM') === (soilClass('SC').phi < soilClass('SM').phi ? 'SC' : 'SM'), 'Doppelklasse ausserhalb der Tabelle: ihre zwei Teile'));
  checks.push(check([null, undefined, '', 'Sand', 'Kies, siltig', 'SMALL', 'Humus'].every((text) => read(text) === null), 'Namen und Fremdes sind keine Klasse'));

  checks.push(check(read('SC / ML') === read('ML / SC') && read('GP / SW') === read('SW / GP') && soilClass(read('ML / SC')).gamma === Math.max(soilClass('ML').gamma, soilClass('SC').gamma), 'Gleiches φ: Reihenfolge egal, die schwerere Klasse'));

  const answer = (aufgabe, layers, werte = []) => ({ aufgabe, title: '', layers, werte, optionen: [], bermen: [], nicht_uebertragen: [], hinweise: [] });
  const sheetLayer = (parts) => ({ seite: 'aktiv', h: 5, gamma: 19, phi: 0, c: 0, ME: 20, ...parts });
  const ft = photoTaskModel(answer('fundament', [sheetLayer({ boden: 'CL / CM' })]));
  checks.push(check(ft.model.layers[0].phi === CM.phi && ft.model.layers[0].gamma === 19 && ft.model.layers[0].soil === 'CM' && same(ft.model.layers[0].est, ['phi']), 'Foto ohne φ: Schätzwert der Klasse, γ vom Blatt'));
  checks.push(check(ft.lost.some((text) => text.includes('Bodenklasse') && text.includes('Schicht 1 (CM)')), 'Der Hinweis nennt den Schätzwert'));
  const ep = photoTaskModel(answer('erddruck', [sheetLayer({ boden: 'GM' })]));
  checks.push(check(ep.model.layers[0].phi === soilClass('GM').phi && !ep.lost.some((text) => text.includes('φ = 0')), 'Erddruck: Schätzwert statt φ = 0.1°'));
  const old = photoTaskModel(answer('erddruck', [sheetLayer({ phi: 32 })]));
  checks.push(check(!('soil' in old.model.layers[0]) && old.model.layers[0].phi === 32 && !old.lost.some((text) => text.includes('Bodenklasse')), 'Antwort ohne das Feld (älterer Worker) geht wie bisher'));
  const given = photoTaskModel(answer('fundament', [sheetLayer({ phi: 28, boden: 'CM' })]));
  checks.push(check(given.model.layers[0].phi === 28 && given.model.layers[0].soil === 'CM' && !('est' in given.model.layers[0]) && !given.lost.some((text) => text.includes('geschätzt')), 'φ auf dem Blatt geht vor'));
  checks.push(check(ft.lost.some((text) => text.includes('CL / CM → CM')) && !ep.lost.some((text) => text.includes('Mehrere')), 'Zwei Klassen auf dem Blatt: im Hinweis genannt'));
  // Gleiches φ, verschiedenes γ: Keine Wahl ist immer sicher, der Nutzer entscheidet
  const tie = (aufgabe, extra = {}) => photoTaskModel(answer(aufgabe, [sheetLayer({ phi: -1, gamma: -1, boden: 'ML / SC', ...extra })]));
  checks.push(check(['fundament', 'boeschung', 'erddruck', 'spundwand', 'stuetzmauer'].every((a) => { const r = tie(a); return !('soil' in r.model.layers[0]) && r.model.layers[0].phi === null && r.model.layers[0].gamma === null
    && r.lost.some((s) => s.includes('dasselbe φ') && s.includes('ML / SC')); }), 'ML / SC ohne γ: Klasse bleibt offen und wird genannt'));
  checks.push(check(tie('erddruck', { gamma: 20 }).model.layers[0].phi === 30 && !tie('erddruck', { gamma: 20 }).lost.some((s) => s.includes('dasselbe φ')), '… mit γ auf dem Blatt genügt φ'));
  checks.push(check(!tie('erddruck', { gamma: 20 }).lost.some((s) => s.includes('kleineren φ')) && tie('erddruck', { gamma: 20, boden: 'SC / ML / SM' }).lost.some((s) => s.includes('kleineren φ')), '… „kleineres φ“ steht nur da, wenn es eines gibt'));
  checks.push(check(tie('fundament', { phi: 0, c: 45 }).lost.some((s) => s.includes('undrainiert')), '… φ = 0 mit c_u wird auch bei offener Klasse genannt'));
  checks.push(check(tie('erddruck', { boden: 'SC / ML / SM' }).lost.some((s) => s.includes('Schicht 1 ML / SC –')), '… nur die mit dem kleinsten φ stehen zur Wahl'));
  const cu = photoTaskModel(answer('fundament', [sheetLayer({ c: 45, boden: 'CH' })]));
  checks.push(check(cu.model.layers[0].phi === 0 && cu.model.layers[0].c === 45 && cu.lost.some((text) => text.includes('undrainiert')), 'Undrainiert (c_u, φ = 0) bleibt und wird genannt'));
  const slopeCu = photoTaskModel(answer('boeschung', [sheetLayer({ c: 25, boden: 'CH' })]));
  checks.push(check(slopeCu.model.layers[0].phi === LIMITS.phi[0] && !('est' in slopeCu.model.layers[0]) && slopeCu.lost.some((text) => text.includes('undrainiert')), 'Böschung undrainiert: kein φ der Klasse zu c_u dazu'));
  const minus = photoTaskModel(answer('fundament', [sheetLayer({ phi: -1, gamma: -1, c: 6, boden: 'CM' })]));
  checks.push(check(minus.model.layers[0].phi === CM.phi && minus.model.layers[0].gamma === CM.gamma && minus.model.layers[0].c === 6, 'Neuer Worker: −1 heisst „fehlt“, auch mit c′'));
  for (const phi of [0, -1]) {
    const none = photoTaskModel(answer('erddruck', [sheetLayer({ phi })]));
    checks.push(check(none.model.layers[0].phi === null && none.lost.some((text) => text.includes('φ (Schicht 1)')) && !none.lost.some((text) => text.includes('undrainiert')), `φ fehlt und keine Klasse (${phi}): Feld leer und genannt, nicht 0.1°`));
    chooseSoil(none.model.layers[0], 'CL');
    checks.push(check(none.model.layers[0].phi === soilClass('CL').phi, '… die Klasse von Hand füllt es'));
  }
  return { title: 'Bodenklassen: Aus Foto', checks };
}

function figureGroup() {
  const checks = [];
  checks.push(check(soilKind({ phi: 26, c: 0, soil: 'CL' }) === 'clay' && soilKind({ phi: 26, c: 0 }) !== 'clay', 'Signatur kommt aus der Klasse, ohne Klasse aus φ und c'));
  const kinds = new Set(['gravel', 'sand', 'sandsilt', 'silt', 'clay']);
  checks.push(check(SOIL_CLASSES.every((s) => kinds.has(soilKind({ soil: s.key }))), 'Jede Klasse hat eine Signatur'));
  const model = { layers: [{ id: 4, soil: 'CL' }, { id: 5 }] };
  const list = [{ id: 4, phi: 1 }, { id: 5, phi: 2 }];
  checks.push(check(same(withSoil(list, model), [{ id: 4, phi: 1, soil: 'CL' }, { id: 5, phi: 2 }]) && withSoil(list, { layers: [] }) === list && withSoil(list, null) === list, 'Schichten der Rechenkerne bekommen die Klasse über die id'));
  return { title: 'Bodenklassen: Skizze', checks };
}

function textGroup() {
  const checks = [];
  const before = lang();
  try {
    const one = layerOf({ gamma: 20 });
    chooseSoil(one, 'CM');
    const two = layerOf({ id: 1, side: 'passive' });
    chooseSoil(two, 'GP');
    const model = { ...emptyModel(), mode: 'wall', layers: [one, two] };
    for (const [code, words] of [['de', ['Schätzwerte', 'passiv', 'Annahme', 'Quelle', 'Dein Wert für γ bleibt', 'Aus der Bodenklasse']], ['en', ['Estimates', 'passive', 'Assumption', 'Source', 'Your value for γ is kept', 'Estimated from']]]) {
      setLanguage(code);
      const list = soilLayers(model);
      const all = [soilNote(list), soilAssumption(list), soilHelp(one), soilPhotoNote(list)].join(' ');
      checks.push(check(words.every((word) => all.includes(word)) && !/undefined|NaN|null/.test(all), `${code}: Hinweise vollständig (${soilNote(list)})`));
      checks.push(check(all.includes(`φ = ${CM.phi}° ± ${PHI_TOLERANCE}°`.replace(/ /g, '\u00a0')) && all.includes('SN 670 010b'), `${code}: φ mit Toleranz und Quelle`));
      const row = soilRowHtml(one, 7, code === 'de' ? 'Schicht 1' : 'layer 1');
      checks.push(check((row.match(/<option/g) || []).length === 15 && row.includes('value="CM" selected') && row.includes('data-action="soil-find"'), `${code}: Auswahl mit allen Klassen und Knopf`));
      checks.push(check(!labProblem(41, 18, '41', '18') && plasticityText(41, 18).includes(soilName('CM')) && plasticityChart(41, 18).includes(code === 'de' ? 'Fliessgrenze' : 'Liquid limit')
        && plasticityText(41, 18).includes(code === 'de' ? 'wohl organisch (OL)' : 'probably organic (OL)'), `${code}: Diagramm und Rechenweg`));
    }
    setLanguage('de');
    checks.push(check(soilHelp({ ...one, est: ['phi'] }).startsWith('Schätzwert für') && soilHelp(two).startsWith('Schätzwerte für'), 'Zeile „Boden“: Einzahl und Mehrzahl'));
    checks.push(check(soilHelp(layerOf({ gamma: 20, soil: 'CM' })).includes('φ: noch kein gültiger Wert') && !soilHelp(layerOf({ gamma: 20, soil: 'CM' })).includes('für φ bleibt'), 'Leeres Feld heisst nicht „Dein Wert“'));
    checks.push(check(!soilHelp(layerOf({ gamma: 20, phi: 95, soil: 'CM' }), ['phi']).includes('φ bleibt') && soilHelp(layerOf({ gamma: 20, phi: 95, soil: 'CM' }), ['phi']).includes('φ: noch kein'), 'Rotes Feld: nicht „Dein Wert bleibt“'));
    const mixed = { ...one, c: 5 };
    checks.push(check(!soilHelp(mixed, [], 'atRest').includes('c′') && !soilNote([{ layer: mixed, nr: 1, side: '' }], 'atRest').includes('c′'), 'Ruhedruck rechnet ohne c: kein Satz zu c′'));
    checks.push(check(soilHelp(mixed).includes('c′ (drainiert), nicht c_u') && soilNote([{ layer: mixed, nr: 1, side: '' }]).includes('c′ (drainiert), nicht c_u') && !soilNote([{ layer: one, nr: 1, side: '' }]).includes('c_u'), 'Schätzwert φ mit Kohäsion: Hinweis auf c′'));
    const single = soilNote([{ layer: { ...one, est: ['phi'] }, nr: 1, side: '' }]);
    checks.push(check(single.startsWith('Schätzwert aus der Bodenklasse, kein Messwert'), 'Ein einzelner Wert: Einzahl'));
    const own = layerOf({ gamma: 20, phi: 30, soil: 'CM' });
    checks.push(check(soilNote([{ layer: own, nr: 1, side: '' }]) === '' && soilAssumption([{ layer: own, nr: 1, side: '' }]) === '' && soilHelp(own).startsWith('Deine Werte') && soilHelp(layerOf()) === '', 'Ohne Schätzwert kein Hinweis'));
    checks.push(check(EST_FIELDS.length === 2, 'Geschätzt werden nur φ und γ'));
  } finally {
    setLanguage(before);
  }
  return { title: 'Bodenklassen: Texte DE/EN', checks };
}

export function testGroups() {
  return [tableGroup(), chartGroup(), estimateGroup(), modelGroup(), photoGroup(), figureGroup(), textGroup()];
}
