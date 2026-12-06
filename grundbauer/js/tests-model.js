// Tests für das Datenmodell (model.js) und die Meldungen (messages.js)
import { defaultModel, emptyModel, sanitizeModel, inputIssues, wallSuggestion, layerNumber, clone, nextId, deltaRatioValue } from './model.js';
import { MESSAGES, AREAS, message } from './messages.js';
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
      const params = { min: 1, max: 2, unit: 'm', count: 2, value: 1.5, phi: 30, layer: 1, name: 'X', fall: 2, case: 2, steel: 'S355', depth: 3 };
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
