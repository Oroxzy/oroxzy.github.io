// Tests für das Datenmodell (model.js) und die Meldungen (messages.js)
import { defaultModel, emptyModel, sanitizeModel, inputIssues, wallSuggestion, layerNumber, clone, nextId, deltaRatioValue } from './model.js';
import { MESSAGES, AREAS, message } from './messages.js';
// Meldungen der übrigen Bereiche: Sie melden sich beim Laden an (messages.js addMessages)
import './messages-sheet.js';
import './messages-wall.js';
import './messages-slope.js';
import './messages-footing.js';
import { setLanguage } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });

export function testGroups() {
  const groups = [];

  {
    const checks = [];
    const m = defaultModel();
    checks.push(check(m.layers.length === 2 && m.H === 7 && m.q === 10 && m.beta === 10, 'Startbeispiel wie Desktop (H 7, q 10, β 10, zwei Schichten)'));
    checks.push(check(inputIssues(m).length === 0, 'Startbeispiel ohne Eingabefehler'));
    const round = sanitizeModel(JSON.parse(JSON.stringify(m)));
    checks.push(check(JSON.stringify(round) === JSON.stringify(m), 'sanitizeModel lässt ein gültiges Modell unverändert'));
    const bad = sanitizeModel({ mode: 'xyz', H: '7,5', layers: [{ id: 3, h: '2', gamma: 'a' }, { id: 3, side: 'passive', h: 1 }], delta: 5, view: { decimals: 9 } });
    checks.push(check(bad.mode === 'earth' && bad.H === 7.5 && bad.delta === '2/3' && bad.view.decimals === 4, 'sanitizeModel: Modus, Komma, δ, Dezimalen'));
    checks.push(check(bad.layers.length === 2 && bad.layers[0].id !== bad.layers[1].id && bad.layers[0].gamma === null, 'sanitizeModel: doppelte IDs getrennt, ungültige Zahl → null'));
    checks.push(check(sanitizeModel(null).layers.length === 0 && sanitizeModel('x').mode === 'earth', 'sanitizeModel: Unsinn → leeres Modell'));
    // neue Felder: fehlen sie (ältere Datei, älterer Link), gilt der Standard
    const old = JSON.parse(JSON.stringify(m));
    delete old.betaAllLayers;
    delete old.wall.slidingCohesion;
    delete old.wall.pressureOn;
    const oldClean = sanitizeModel(old);
    checks.push(check(m.betaAllLayers === true && m.wall.slidingCohesion === false && oldClean.betaAllLayers === true && oldClean.wall.slidingCohesion === false
      && m.wall.pressureOn === 'heel' && oldClean.wall.pressureOn === 'heel',
    'Neue Felder: β in allen Schichten an, Kohäsion beim Gleiten aus, Erddruck auf die Ebene durch das Fersenende – auch für ältere Stände ohne die Felder'));
    const report = [];
    const odd = sanitizeModel({ ...old, betaAllLayers: 'ja', wall: { ...old.wall, slidingCohesion: 1, pressureOn: 'mitte' } }, report);
    const kept = sanitizeModel({ ...old, betaAllLayers: false, wall: { ...old.wall, slidingCohesion: true, pressureOn: 'back' } });
    checks.push(check(odd.betaAllLayers === true && odd.wall.slidingCohesion === false && odd.wall.pressureOn === 'heel'
      && kept.betaAllLayers === false && kept.wall.slidingCohesion === true && kept.wall.pressureOn === 'back'
      && report.includes('betaAllLayers') && report.includes('wall.slidingCohesion') && report.includes('wall.pressureOn'),
    'sanitizeModel: ungültige Haken und Wahl → Standard (gemeldet), gültige bleiben'));
    const issues = inputIssues(bad);
    checks.push(check(issues.some((i) => i.code === 'valueNotNumber' && i.field === 'layer.gamma'), 'inputIssues meldet fehlendes γ als „keine Zahl“'));
    checks.push(check(inputIssues(emptyModel()).some((i) => i.code === 'noActiveLayer'), 'inputIssues meldet fehlende aktive Schicht'));
    const s = wallSuggestion(4);
    checks.push(check(s.hW === 400 && s.bW === 80 && s.bWtop === 60 && s.bL === 40 && s.bR === 320 && s.hFM === 100, 'Vorschlagswerte Stützmauer wie Desktop (H 4 m)'));
    checks.push(check(layerNumber(m, 1) === 2 && nextId(m.layers) === 2 && clone(m) !== m, 'layerNumber, nextId, clone'));
    checks.push(check(Math.abs(deltaRatioValue('2/3') - 2 / 3) < 1e-15 && deltaRatioValue('0') === 0, 'δ/φ-Werte'));
    // Bermen der Böschung: fehlen in älteren Ständen, höchstens drei, unbrauchbare Einträge gemeldet
    const bermOld = JSON.parse(JSON.stringify(m));
    delete bermOld.slope.berms;
    const bermReport = [];
    const bermRaw = { ...m, slope: { ...m.slope, berms: [{ z: '2,5', b: 2, angle: null }, 'x', { z: 4, b: 1, angle: 30 }, { z: 5, b: 1 }, { z: 5.5, b: 1 }] } };
    const bermClean = sanitizeModel(bermRaw, bermReport);
    checks.push(check(Array.isArray(m.slope.berms) && m.slope.berms.length === 0 && sanitizeModel(bermOld).slope.berms.length === 0
      && bermClean.slope.berms.length === 3 && bermClean.slope.berms[0].z === 2.5 && bermClean.slope.berms[1].angle === 30 && bermClean.slope.berms[2].angle === null
      && bermReport.includes('slope.berms.1') && bermReport.includes('slope.berms.4'),
    'Bermen: Standard leer (auch ohne Feld), Komma gelesen, Unsinn und mehr als drei weggelassen und gemeldet'));
    // Nachweis der Böschung: Kap. 9 (char, Standard, auch ohne Feld) oder Bemessungswerte nach SIA 267
    const methodOld = JSON.parse(JSON.stringify(m));
    delete methodOld.slope.method;
    const methodReport = [];
    const methodOdd = sanitizeModel({ ...m, slope: { ...m.slope, method: 'eurocode' } }, methodReport);
    const methodSia = sanitizeModel({ ...m, slope: { ...m.slope, method: 'sia267' } });
    checks.push(check(m.slope.method === 'char' && sanitizeModel(methodOld).slope.method === 'char' && methodOdd.slope.method === 'char' && methodReport.includes('slope.method')
      && methodSia.slope.method === 'sia267' && JSON.stringify(sanitizeModel(methodSia)) === JSON.stringify(methodSia),
    'Böschung: method Standard „char“ (auch ohne Feld), unbekannter Wert → „char“ (gemeldet), „sia267“ bleibt'));
    // Freie Gleitfläche (Spencer): Standard aus (auch ohne Feld), nur true schaltet ein, Unsinn → aus (gemeldet); ein
    // altes Feld janbu der nie veröffentlichten Zwischenversion wird nicht gelesen
    const freeOld = JSON.parse(JSON.stringify(m));
    delete freeOld.slope.freeSurface;
    const freeReport = [];
    const freeOdd = sanitizeModel({ ...m, slope: { ...m.slope, freeSurface: 'ja' } }, freeReport);
    const freeOn = sanitizeModel({ ...m, slope: { ...m.slope, freeSurface: true } });
    const fromJanbu = sanitizeModel({ ...freeOld, slope: { ...freeOld.slope, janbu: true } });
    checks.push(check(m.slope.freeSurface === false && sanitizeModel(freeOld).slope.freeSurface === false && freeOdd.slope.freeSurface === false && freeReport.includes('slope.freeSurface')
      && freeOn.slope.freeSurface === true && JSON.stringify(sanitizeModel(freeOn)) === JSON.stringify(freeOn) && !('janbu' in m.slope)
      && fromJanbu.slope.freeSurface === false && !('janbu' in fromJanbu.slope)
      && inputIssues({ ...freeOn, mode: 'slope' }).every((i) => !String(i.field).startsWith('slope.freeSurface')),
    'Böschung: freeSurface Standard false (auch ohne Feld), kein Wahrheitswert → false (gemeldet), true bleibt; altes Feld janbu nicht gelesen; kein Eingabefehler'));
    // mit SIA 267 zählt F_erf nicht: kein Eingabefehler, auch wenn das Feld ungültig ist
    const freqBad = { ...m, mode: 'slope', slope: { ...m.slope, Freq: 0 } };
    const freqField = (model) => inputIssues(model).some((i) => String(i.field).startsWith('slope.Freq'));
    checks.push(check(freqField(freqBad) && !freqField({ ...freqBad, slope: { ...freqBad.slope, method: 'sia267' } }),
      'Böschung: F_erf = 0 ist ein Eingabefehler, mit SIA 267 nicht'));
    // eigener Gleitkreis: Standard aus (auch ohne Feld), Unsinn → aus (gemeldet), Zahlen gelesen, Lücken gemeldet
    const ownOld = JSON.parse(JSON.stringify(m));
    delete ownOld.slope.ownCircle;
    const ownWith = (oc, report) => sanitizeModel({ ...m, slope: { ...m.slope, ownCircle: oc } }, report);
    const ownReport = [];
    const ownText = ownWith('Kreis', ownReport);
    const ownEmpty = ownWith({}, ownReport);
    const ownArray = ownWith([1, 2, 3], ownReport);
    const ownGood = ownWith({ x: '-2,75', y: 8.5, R: 9.25 });
    const partReport = [];
    const ownPart = ownWith({ x: -1.5, y: 'hoch', R: undefined }, partReport);
    const ownNaN = ownWith({ x: NaN, y: 6.5, R: 7 });
    checks.push(check(m.slope.ownCircle === null && sanitizeModel(ownOld).slope.ownCircle === null && ownWith(null).slope.ownCircle === null
      && ownText.slope.ownCircle === null && ownEmpty.slope.ownCircle === null && ownArray.slope.ownCircle === null
      && ownReport.filter((p) => p === 'slope.ownCircle').length === 3,
    'eigener Kreis: Standard null (auch ohne Feld), Text, leeres Objekt und Liste → null (gemeldet)'));
    checks.push(check(JSON.stringify(ownGood.slope.ownCircle) === JSON.stringify({ x: -2.75, y: 8.5, R: 9.25 }) && JSON.stringify(sanitizeModel(ownGood)) === JSON.stringify(ownGood)
      && ownPart.slope.ownCircle.x === -1.5 && ownPart.slope.ownCircle.y === null && ownPart.slope.ownCircle.R === null
      && partReport.includes('slope.ownCircle.y') && partReport.includes('slope.ownCircle.R') && Number.isNaN(ownNaN.slope.ownCircle.x),
    'eigener Kreis: Komma gelesen, gültiger Kreis bleibt; unlesbare oder fehlende Zahl → null (gemeldet), getipptes NaN bleibt NaN'));
    const ownIssues = (oc, mode = 'slope') => inputIssues({ ...m, mode, slope: { ...m.slope, ownCircle: oc } }).filter((i) => String(i.field).startsWith('slope.ownCircle'));
    const okIssues = ownIssues({ x: -2.75, y: 8.5, R: 9.25 });
    const badIssues = ownIssues({ x: null, y: 2000, R: 0 });
    const negR = ownIssues({ x: 3, y: -4, R: -1.5 });
    checks.push(check(okIssues.length === 0 && ownIssues(null).length === 0 && ownIssues({ x: null, y: null, R: null }, 'earth').length === 0
      && badIssues.length === 3 && badIssues.some((i) => i.field === 'slope.ownCircle.x' && i.code === 'valueNotNumber')
      && badIssues.some((i) => i.field === 'slope.ownCircle.y' && i.code === 'valueRange') && badIssues.some((i) => i.field === 'slope.ownCircle.R' && i.code === 'valueRange' && i.params.min === 0.01)
      && negR.length === 1 && negR[0].field === 'slope.ownCircle.R',
    'eigener Kreis: inputIssues nur im Modus Böschung und nur eingeschaltet – Zahlen nötig, R > 0, Bereiche (Felder slope.ownCircle.x|y|R)'));
    groups.push({ title: 'Datenmodell', checks });
  }

  {
    const checks = [];
    const codes = new Map();
    for (const [area, table] of Object.entries(AREAS)) {
      for (const code of Object.keys(table)) {
        if (codes.has(code)) checks.push(check(false, `Meldung ${code} doppelt (${codes.get(code)} und ${area})`));
        codes.set(code, area);
      }
    }
    for (const [code, fn] of Object.entries(MESSAGES)) {
      const params = { min: 1, max: 2, unit: 'm', count: 2, value: 1.5, phi: 30, layer: 1, name: 'X', fall: 2, case: 2, steel: 'S355', depth: 3, from: 1.5, to: 1.35 };
      setLanguage('de', { store: false });
      const de = fn(params);
      setLanguage('en', { store: false });
      const en = fn(params);
      setLanguage('de', { store: false });
      checks.push(check(typeof de === 'string' && typeof en === 'string' && de.length > 0 && en.length > 0 && !/undefined|NaN/.test(de + en), `Meldung ${code} in DE und EN`));
    }
    checks.push(check(message({ code: 'unbekannt' }) === 'unbekannt', 'unbekannter Code bleibt sichtbar'));
    groups.push({ title: 'Meldungen', checks });
  }
  return groups;
}
