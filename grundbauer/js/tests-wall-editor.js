// Tests für den Editor der Stützmauer (wall-editor.js) ohne Browser: Schalter „Wand gleich dick“ / „Fundament eben“,
// Geometrie gegen den Rechenkern, Raster, Rasten und Grenzen beim Ziehen, Pfeiltasten, Zeichnung (Griffe als Schieber,
// Masszahlen, Kippachse, rote Masse), ein Zug = ein Schritt im Verlauf, Felder ↔ Zeichnung, DE und EN.
import {
  WALL_DIMENSIONS, WALL_SNAP, WALL_SNAP_FINE, wallLinks, keepWallLinks, wallLinkedKeys, applyWallValue, equalizeWall,
  wallFieldGroups, wallVisibleKeys, wallRange, snapWallValue, stepWallValue, wallShape, wallAxisValid, gridSteps, gridText,
  fitWallView, editorHeight, drawWallEditor, dragWallValue, keyDirection, wallDimName, wallDimSymbol, wallDimSymbolHtml,
  wallEditorAria, GRID_MIN_PX, TOUCH_HOLD_MS,
} from './wall-editor.js';
import { HistoryStack, gestureStep, encodeLink, decodeLink, modelFileText, parseModelFile, uiTextTable } from './app.js';
import { LIMITS, WALL_AXES, WALL_CM_FIELDS, emptyModel, defaultWall, wallSuggestion, sanitizeModel, modelKey, clone } from './model.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { EXAMPLES } from './examples.js';
import { setLanguage, lang } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

function wallModel(wall = {}, top = {}) {
  const model = emptyModel();
  Object.assign(model, { mode: 'wall', H: 4, ...top });
  model.layers = [{ id: 0, side: 'active', h: 8, gamma: 20, phi: 30, c: 0, ME: 30 }];
  model.wall = { ...defaultWall(4), ...wall };
  return model;
}
const RECT = { hW: 400, bW: 40, bWtop: 40, bL: 60, bR: 200, hFL: 50, hFM: 50, hFR: 50, crown: 0 };
const attrs = (html, name) => [...html.matchAll(new RegExp(` ${name}="([^"]*)"`, 'g'))].map((m) => m[1]);
// Elemente <g … role="slider" …> mit ihren Attributen
const elements = (html, marker) => [...html.matchAll(new RegExp(`<g class="[^"]*"[^>]*${marker}[^>]*>`, 'g'))].map((m) => {
  const out = {};
  for (const a of m[0].matchAll(/ ([a-z-]+)="([^"]*)"/g)) out[a[1]] = a[2];
  return out;
});

async function readWebFile(name) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const { readFileSync } = await import('node:fs');
      return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(`../${name}`, import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

function linkGroup() {
  const checks = [];
  const suggested = wallSuggestion(4);
  checks.push(check(!wallLinks(suggested).uniform && !wallLinks(suggested).flat, 'Vorschlagswerte (b_Wo ≠ b_W, drei Fundamenthöhen): beide Schalter aus'));
  checks.push(check(wallLinks(RECT).uniform && wallLinks(RECT).flat, 'Gleiche Werte beim Laden: „Wand gleich dick“ und „Fundament eben“ an'));
  checks.push(check(wallLinks({ ...RECT, hFR: 40 }).uniform && !wallLinks({ ...RECT, hFR: 40 }).flat && !wallLinks({ ...RECT, bWtop: 30 }).uniform,
    'Schalter einzeln: eine abweichende Fundamenthöhe schaltet nur „Fundament eben“ aus'));
  const all = wallFieldGroups({});
  const few = wallFieldGroups({ uniform: true, flat: true });
  checks.push(check(all.length === 2 && all[0].keys.join() === 'hW,bW,bWtop,crown' && all[1].keys.join() === 'bL,bR,hFL,hFM,hFR',
    'Zwei Gruppen: Wand (h_W, b_W, b_Wo, ü) und Fundament (b_L, b_R, h_FL, h_FM, h_FR)'));
  checks.push(check(wallVisibleKeys({}).length === 9 && wallVisibleKeys({ uniform: true, flat: true }).length === 6 && few[0].keys.join() === 'hW,bW,crown' && few[1].keys.join() === 'bL,bR,hFM',
    'Häufigster Fall: 6 statt 9 Felder (b_Wo und die Fundamenthöhen links/rechts ausgeblendet)'));
  checks.push(check([...wallVisibleKeys({})].sort().join() === [...WALL_CM_FIELDS].sort().join() && WALL_DIMENSIONS.length === 9, 'Ohne Schalter stehen alle neun Masse des Modells in den Feldern'));
  const w = { ...RECT };
  const set = applyWallValue(w, 'bW', 55, { uniform: true });
  checks.push(check(set.join() === 'bW,bWtop' && w.bW === 55 && w.bWtop === 55, '„Wand gleich dick“: b_W setzt auch b_Wo'));
  applyWallValue(w, 'hFM', 70, { flat: true });
  checks.push(check(w.hFL === 70 && w.hFM === 70 && w.hFR === 70, '„Fundament eben“: das eine Feld setzt h_FL = h_FM = h_FR'));
  applyWallValue(w, 'bW', 30, {});
  applyWallValue(w, 'hFM', 80, {});
  checks.push(check(w.bW === 30 && w.bWtop === 55 && w.hFM === 80 && w.hFL === 70 && wallLinkedKeys('hW', { uniform: true, flat: true }).join() === 'hW',
    'Ohne Schalter setzt jedes Feld nur sein Mass'));
  const off = { ...RECT };
  checks.push(check(JSON.stringify(off) === JSON.stringify(RECT) && wallFieldGroups({}).flatMap((g) => g.keys).every((key) => off[key] === RECT[key]),
    'Ausschalten zeigt die einzelnen Felder mit den gleichen Werten (Modell unverändert)'));
  const uneven = { ...wallSuggestion(4) };
  const changedU = equalizeWall(uneven, 'uniform');
  const changedF = equalizeWall(uneven, 'flat');
  checks.push(check(changedU && changedF && uneven.bWtop === uneven.bW && uneven.hFL === uneven.hFM && uneven.hFR === uneven.hFM && !equalizeWall(uneven, 'flat'),
    'Einschalten bei ungleichen Werten gleicht an (b_Wo = b_W, h_FL = h_FR = h_FM); bei gleichen ändert sich nichts'));
  const kept = keepWallLinks(wallSuggestion(4), { uniform: true, flat: true });
  const typing = keepWallLinks({ ...RECT, hFL: NaN, hFM: NaN, hFR: NaN }, { uniform: true, flat: true });
  checks.push(check(!kept.uniform && !kept.flat && typing.flat && typing.uniform && !keepWallLinks(RECT, {}).flat,
    'Nach Rückgängig oder Vorschlagswerten mit ungleichen Werten gehen die Schalter aus; ein leeres Feld beim Tippen lässt sie an'));
  // nicht im Modell: Datei, Link und „unverändert“ kennen nur die neun Masse
  const model = wallModel(RECT);
  const before = modelKey(model);
  applyWallValue(model.wall, 'hFM', 60, { flat: true });
  const file = modelFileText(model);
  const reread = parseModelFile(file).model;
  const linked = decodeLink(encodeLink(model)).model;
  const wallKeys = Object.keys(sanitizeModel(model).wall).join();
  checks.push(check(before !== modelKey(model) && !/uniform|flat|link/i.test(JSON.stringify(JSON.parse(file).model.wall)) && Object.keys(reread.wall).join() === wallKeys
    && Object.keys(linked.wall).join() === wallKeys && reread.wall.hFL === 60 && linked.wall.hFR === 60 && wallLinks(reread.wall).flat,
  'Schalter sind Oberflächenzustand: Datei und Link enthalten nur die Masse; nach dem Öffnen ergeben sie sich aus den Werten'));
  return { title: 'Stützmauer-Editor: Schalter und Feldgruppen', checks };
}

async function geometryGroup() {
  const checks = [];
  let earth = null;
  try {
    earth = await import('./earth-pressure.js');
  } catch {
    earth = null;
  }
  const cases = [
    ['Beispiel Winkelstützmauer', clone(EXAMPLES.find((item) => item.id === 'stuetzmauer').model)],
    ['schiefe Wand mit Kronenüberstand', wallModel({ ...wallSuggestion(4), crown: 30 }, { alpha: 8 })],
    ['ohne Sporn', wallModel({ ...RECT, bL: 0 })],
    ['ohne Ferse', wallModel({ ...RECT, bR: 0 })],
  ];
  for (const [name, model] of cases) {
    const shape = wallShape(model.wall, model.alpha);
    let ok = shape.footing.length === 6 && shape.wall.length === 4;
    if (earth) {
      const result = computeWall(model, earth.computeEarthPressure(model, wallEarthPressureOptions(model)));
      const g = result.geometry;
      const sameList = (mine, theirs) => mine.length === theirs.length && mine.every((p, i) => near(p.x / 100, theirs[i].x, 1e-9) && near(p.y / 100, theirs[i].y, 1e-9));
      ok = ok && !!g && sameList(shape.footing, g.footing) && sameList([shape.topL, shape.topR], [g.wallTop.left, g.wallTop.right])
        && sameList([shape.terrainL, shape.terrainR], [g.terrainAtWall.left, g.terrainAtWall.right]) && WALL_AXES.every((key) => near(shape.axisX[key] / 100, g.x[key]));
    }
    checks.push(check(ok, `Geometrie wie im Rechenkern (x ab Spornspitze, y ab Sohle): ${name}`));
  }
  const rough = wallShape({ hW: NaN, bW: -5, bWtop: 1e9, bL: null, bR: 'x', hFL: 20, hFM: 40, hFR: 20, crown: undefined }, 95);
  checks.push(check([rough.xR, rough.topR.x, rough.topR.y, rough.topL.x].every(Number.isFinite) && rough.bW === 0 && rough.bWtop === LIMITS.cm[1],
    'Halbfertige Eingaben (keine Zahl, negativ, über der Grenze, unmögliche Neigung) geben endliche Punkte'));
  return { title: 'Stützmauer-Editor: Geometrie', checks };
}

function gridGroup() {
  const checks = [];
  checks.push(check(gridSteps(0.5).fine === 10 && gridSteps(0.5).coarse === 100, 'Raster: feine Linien alle 10 cm, kräftige jeden Meter'));
  checks.push(check(gridSteps(0.3).fine === 20 && gridSteps(0.3).coarse === 100 && gridSteps(0.1).fine === 50 && gridSteps(0.1).coarse === 500 && gridSteps(0.05).fine === 100 && gridSteps(0.05).coarse === 500,
    'Grosse Mauern: gröberes Raster (20 cm, 50 cm, 1 m), damit es nicht zu dicht wird'));
  const steps = [5, 0.5, 0.3, 0.1, 0.05, 0.02, 0.006];
  checks.push(check(steps.every((s) => gridSteps(s).fine * s >= GRID_MIN_PX || gridSteps(s).fine === 2000) && gridSteps(NaN).fine === 10,
    `Feine Linien liegen mindestens ${GRID_MIN_PX} px auseinander`));
  const before = lang();
  setLanguage('de', { store: false });
  const de = gridText(gridSteps(0.5));
  setLanguage('en', { store: false });
  const en = gridText(gridSteps(0.05));
  setLanguage(before, { store: false });
  checks.push(check(de === 'Raster 10 cm · 1 m' && en === 'Grid 1 m · 5 m', `Rasterangabe in der Zeichnung: „${de}“, „${en}“`));
  const small = drawWallEditor(wallModel({ hW: 20, bW: 5, bWtop: 5, bL: 0, bR: 0, hFL: 5, hFM: 5, hFR: 5, crown: 0 }), { links: { uniform: true, flat: true } });
  const big = drawWallEditor(wallModel({ hW: 9000, bW: 800, bWtop: 500, bL: 1000, bR: 6000, hFL: 900, hFM: 1000, hFR: 800, crown: 200 }));
  const count = (drawing) => (drawing.html.match(/M[\d.-]+ 0V|M0 [\d.-]+H/g) || []).length;
  checks.push(check(small.grid.fine === 10 && big.grid.fine >= 100 && count(small) > 4 && count(big) > 4 && count(big) < 250 && count(small) < 250,
    `Sehr kleine und sehr grosse Mauer: Raster passt sich an (${small.grid.fine} cm bzw. ${big.grid.fine} cm, ${count(small)} und ${count(big)} Linien)`));
  for (const [name, drawing] of [['klein', small], ['gross', big]]) {
    const bounds = drawing.handles.every((h) => h.x > -1 && h.x < drawing.width + 1 && h.y > -1 && h.y < drawing.height + 1);
    checks.push(check(bounds && !/NaN|Infinity|undefined/.test(drawing.html), `Mauer ${name}: alle Griffe liegen in der Zeichnung, keine ungültigen Koordinaten`));
  }
  const shape = wallShape(wallSuggestion(4));
  const view = fitWallView(shape, 340, editorHeight(340));
  const again = drawWallEditor(wallModel({ ...wallSuggestion(4), bR: 900 }), { view });
  checks.push(check(again.view === view && near(view.s * shape.topR.y, editorHeight(340) - 30 - 46, 1) && editorHeight(200) === 230 && editorHeight(1000) === 360,
    'Massstäblich eingepasst; beim Ziehen bleibt die Ansicht stehen (kein Springen)'));
  return { title: 'Stützmauer-Editor: Raster und Massstab', checks };
}

function snapGroup() {
  const checks = [];
  const wall = { ...wallSuggestion(4) }; // hW 400, bWtop 60, bW 80, bL 40, bR 320, hFL 90, hFM 100, hFR 80
  checks.push(check(WALL_SNAP === 5 && WALL_SNAP_FINE === 1 && snapWallValue(wall, 'bR', 322.4) === 320 && snapWallValue(wall, 'bR', 322.6) === 325 && snapWallValue(wall, 'bR', 322.4, { fine: true }) === 322,
    'Ziehen rastet auf 5 cm, mit Umschalt auf 1 cm'));
  checks.push(check(snapWallValue(wall, 'bL', -80) === 0 && snapWallValue(wall, 'bR', 1e9) === LIMITS.cm[1] && snapWallValue(wall, 'crown', -3) === 0,
    `Grenzen aus LIMITS: 0 … ${LIMITS.cm[1]} cm`));
  checks.push(check(snapWallValue(wall, 'hW', -50) === 5 && snapWallValue(wall, 'hW', 0.2, { fine: true }) === 1 && snapWallValue(wall, 'hFM', 0, { links: { flat: true } }) === 5,
    'Wandhöhe, Wandbreite und Fundamenthöhe bleiben beim Ziehen grösser als 0 (kleinster Rasterwert)'));
  checks.push(check(snapWallValue(wall, 'bWtop', 200) === 80 && snapWallValue(wall, 'bW', 10) === 60 && snapWallValue(wall, 'bW', 10, { links: { uniform: true } }) === 10,
    'Form: b_Wo höchstens b_W, b_W mindestens b_Wo (bei „gleich dick“ frei)'));
  checks.push(check(snapWallValue(wall, 'hFL', 500) === 100 && snapWallValue(wall, 'hFR', 500) === 100 && snapWallValue(wall, 'hFM', 20) === 90 && snapWallValue(wall, 'hFM', 20, { links: { flat: true } }) === 20,
    'Form: h_FL und h_FR höchstens h_FM, h_FM mindestens die grössere der beiden (bei „eben“ frei)'));
  checks.push(check(wallRange({ ...wall, bW: NaN }, 'bWtop').join() === LIMITS.cm.join() && wallRange({ ...wall, bWtop: 50000 }, 'bW').join() === `${LIMITS.cm[1]},${LIMITS.cm[1]}`
    && wallRange(wall, 'hW')[0] === 1 && wallRange(wall, 'bL').join() === LIMITS.cm.join(), 'Bereich je Mass, auch wenn ein anderes Mass gerade ungültig ist'));
  // Zug an einem Griff: Weg in px → cm im Massstab
  const model = wallModel(wall);
  const drawing = drawWallEditor(model, { width: 340 });
  const s = drawing.view.s;
  const h = (key) => drawing.handles.find((item) => item.key === key);
  checks.push(check(dragWallValue(wall, h('bL'), -20, 3, s) === snapWallValue(wall, 'bL', 40 + 20 / s) && dragWallValue(wall, h('bL'), 30 / 1, 0, s) < 40,
    'Spornspitze: nach links ziehen verlängert den Sporn, nach rechts verkürzt ihn'));
  checks.push(check(dragWallValue(wall, h('bR'), 25, 0, s) === snapWallValue(wall, 'bR', 320 + 25 / s) && dragWallValue(wall, h('hW'), 4, -30, s) === snapWallValue(wall, 'hW', 400 + 30 / s)
    && dragWallValue(wall, h('hFR'), 0, 10, s) === snapWallValue(wall, 'hFR', 80 - 10 / s) && dragWallValue(wall, h('bWtop'), -10, 0, s) === snapWallValue(wall, 'bWtop', 60 + 10 / s),
  'Fersenende, Wandkrone, Fundamentoberkante und obere Wandkante folgen dem Zeiger'));
  checks.push(check(dragWallValue(wall, h('hW'), 0, 100000, s) === 5 && dragWallValue(wall, h('bR'), 1e9, 0, s) === LIMITS.cm[1] && dragWallValue(wall, h('bWtop'), -1e6, 0, s) === 80,
    'Ziehen über die Grenze hinaus hält am Grenzwert'));
  checks.push(check(dragWallValue(wall, h('bR'), 3 * s, 0, s, { fine: true }) === 323 && dragWallValue(wall, h('bR'), 3 * s, 0, s) === 325 && dragWallValue(wall, h('bR'), 2 * s, 0, s) === 320,
    'Die Masszahl läuft in Rasterschritten mit: 3 cm Weg → 325 (5 cm) bzw. 323 (Umschalt)'));
  return { title: 'Stützmauer-Editor: Rasten und Grenzen beim Ziehen', checks };
}

function keyboardGroup() {
  const checks = [];
  const wall = { ...wallSuggestion(4) };
  checks.push(check(stepWallValue(wall, 'hW', 1) === 405 && stepWallValue(wall, 'hW', -1) === 395 && stepWallValue(wall, 'hW', 1, { fine: true }) === 401 && stepWallValue(wall, 'hW', -1, { fine: true }) === 399,
    'Pfeiltasten: ±5 cm, mit Umschalt ±1 cm'));
  checks.push(check(stepWallValue({ ...wall, bR: 322 }, 'bR', 1) === 325 && stepWallValue({ ...wall, bR: 322 }, 'bR', -1) === 320 && stepWallValue(wall, 'hW', 1, { page: true }) === 450,
    'Krumme Werte gehen zum nächsten Rasterwert (322 → 325 / 320); Bild auf/ab ±50 cm'));
  checks.push(check(stepWallValue({ ...wall, bL: 0 }, 'bL', -1) === 0 && stepWallValue({ ...wall, bR: LIMITS.cm[1] }, 'bR', 1) === LIMITS.cm[1] && stepWallValue({ ...wall, hW: 5 }, 'hW', -1) === 5
    && stepWallValue({ ...wall, hW: 5 }, 'hW', -1, { fine: true }) === 4 && stepWallValue({ ...wall, hW: 1 }, 'hW', -1, { fine: true }) === 1,
  'Pfeiltasten halten an den Grenzen (0, Höchstwert, kleinste Wandhöhe)'));
  checks.push(check(stepWallValue(wall, 'bWtop', 1) === 65 && stepWallValue({ ...wall, bWtop: 80 }, 'bWtop', 1) === 80 && stepWallValue({ ...wall, hFL: 100 }, 'hFL', 1) === 100 && stepWallValue(wall, 'hFM', -1) === 95
    && stepWallValue({ ...wall, hFM: 90 }, 'hFM', -1) === 90 && stepWallValue({ ...wall, hFM: 90 }, 'hFM', -1, { links: { flat: true } }) === 85,
  'Pfeiltasten beachten die Form (b_Wo ≤ b_W, h_FL ≤ h_FM ≥ h_FR)'));
  checks.push(check(stepWallValue({ ...wall, bL: NaN }, 'bL', 1) === 5 && stepWallValue({ ...wall, hW: 0.30000000000000004 }, 'hW', 1, { fine: true }) === 1, 'Kein Wert oder Rundungsrest: sauberer nächster Schritt'));
  const drawing = drawWallEditor(wallModel(wall));
  const h = (key) => drawing.handles.find((item) => item.key === key);
  checks.push(check(keyDirection(h('bL'), 'ArrowLeft') === 1 && keyDirection(h('bL'), 'ArrowRight') === -1 && keyDirection(h('bR'), 'ArrowRight') === 1 && keyDirection(h('bR'), 'ArrowLeft') === -1,
    'Waagrechte Griffe: die Pfeiltaste schiebt den Griff in ihre Richtung (← verlängert den Sporn, → die Ferse)'));
  checks.push(check(keyDirection(h('hW'), 'ArrowUp') === 1 && keyDirection(h('hW'), 'ArrowDown') === -1 && keyDirection(h('hW'), 'ArrowRight') === 1 && keyDirection(h('bL'), 'ArrowUp') === 1
    && keyDirection(h('bL'), 'ArrowDown') === -1 && keyDirection(h('hW'), 'PageDown') === -1 && keyDirection(h('hW'), 'a') === 0 && keyDirection(h('hW'), 'Tab') === 0,
  'Senkrechte Griffe: ↑ mehr, ↓ weniger; quer dazu wie ein Schieber; andere Tasten bleiben frei'));
  return { title: 'Stützmauer-Editor: Tastatur', checks };
}

function drawingGroup() {
  const checks = [];
  const before = lang();
  setLanguage('de', { store: false });
  const model = wallModel(wallSuggestion(4));
  const full = drawWallEditor(model);
  const sliders = elements(full.html, 'role="slider"');
  checks.push(check(sliders.length === 9 && sliders.map((s) => s['data-handle']).join() === WALL_DIMENSIONS.join() && sliders.every((s) => s.tabindex === '0'),
    'Neun Griffe als Schieber (role="slider"), per Tab erreichbar, in der Reihenfolge der Felder'));
  const hW = sliders.find((s) => s['data-handle'] === 'hW');
  checks.push(check(hW['aria-valuenow'] === '400' && hW['aria-valuemin'] === '1' && hW['aria-valuemax'] === String(LIMITS.cm[1]) && hW['aria-valuetext'] === '400 cm'
    && hW['aria-label'] === 'Wandhöhe h_W' && hW['aria-orientation'] === 'vertical' && sliders.find((s) => s['data-handle'] === 'bL')['aria-orientation'] === 'horizontal',
  'Schieber mit Namen, aria-valuenow, -min, -max, -valuetext und Richtung'));
  const top = sliders.find((s) => s['data-handle'] === 'bWtop');
  checks.push(check(top['aria-valuemax'] === '80' && sliders.find((s) => s['data-handle'] === 'hFL')['aria-valuemax'] === '100' && sliders.find((s) => s['data-handle'] === 'hFM')['aria-valuemin'] === '90',
    'aria-valuemin/-max folgen der Form (b_Wo bis b_W, h_FL bis h_FM)'));
  const edits = attrs(full.html, 'data-edit');
  checks.push(check([...edits].sort().join() === [...WALL_DIMENSIONS].sort().join() && full.dims.every((d) => d.text === String(model.wall[d.key])) && />400</.test(full.html) && />320</.test(full.html),
    'Massketten für alle neun Masse mit Masszahlen in cm, jede anklickbar (Feld in der Zeichnung)'));
  const few = drawWallEditor(wallModel(RECT), { links: { uniform: true, flat: true } });
  const fewHandles = attrs(few.html, 'data-handle');
  checks.push(check(fewHandles.join() === 'hW,bW,crown,bL,bR,hFM' && attrs(few.html, 'data-edit').sort().join() === ['bL', 'bR', 'bW', 'crown', 'hFM', 'hW'].join()
    && wallDimSymbol('hFM', { flat: true }).join('') === 'hF' && wallDimName('hFM', { flat: true }) === 'Fundamenthöhe' && wallDimName('bW', { uniform: true }) === 'Wandbreite'
    && wallDimSymbolHtml('hFM', {}) === 'h<sub>FM</sub>',
  '„Gleich dick“ und „eben“: ein Griff für die Wandbreite, einer für die Fundamenthöhe (h_F), keine Griffe für ausgeblendete Masse'));
  for (const links of [{}, { uniform: true }, { flat: true }, { uniform: true, flat: true }]) {
    const drawing = drawWallEditor(wallModel(RECT), { links });
    const keys = wallVisibleKeys(links).slice().sort().join();
    const ok = attrs(drawing.html, 'data-handle').sort().join() === keys && attrs(drawing.html, 'data-edit').sort().join() === keys && drawing.dims.map((d) => d.key).sort().join() === keys;
    checks.push(check(ok, `Felder ↔ Zeichnung: dieselben Masse (${wallVisibleKeys(links).length}) als Feld, Masszahl und Griff – Schalter ${JSON.stringify(links)}`));
  }
  const hot = drawWallEditor(model, { hot: 'bR' });
  const hotOnes = elements(hot.html, 'data-key="bR"');
  checks.push(check(hotOnes.length === 2 && hotOnes.every((el) => / is-hot/.test(el.class)) && (hot.html.match(/ is-hot/g) || []).length === 2 && !/ is-hot/.test(full.html),
    'Fokus oder Zeigen auf ein Feld hebt Masskette und Griff dieses Masses hervor (und nur diese)'));
  const flatHot = drawWallEditor(wallModel(RECT), { links: { flat: true }, hot: 'hFM' });
  checks.push(check(elements(flatHot.html, 'data-key="hFM"').every((el) => / is-hot/.test(el.class)) && attrs(flatHot.html, 'data-key').every((key) => wallVisibleKeys({ flat: true }).includes(key)),
    'Jedes Mass der Zeichnung (data-key) hat sein Feld (data-row="wall.…")'));
  // Kippachse
  const axes = elements(full.html, 'role="radio"');
  checks.push(check(axes.length === 4 && axes.map((a) => a['data-axis']).join() === WALL_AXES.join() && axes.filter((a) => a['aria-checked'] === 'true').map((a) => a['data-axis']).join() === 'toeL'
    && axes.filter((a) => a.tabindex === '0').length === 1 && /role="radiogroup" aria-label="Kippachse"/.test(full.html),
  'Kippachse: vier Punkte auf der Sohle als Radiogruppe, der gewählte markiert (ein Tab-Stopp)'));
  const heel = drawWallEditor(wallModel({ ...wallSuggestion(4), axis: 'heelR' }));
  const heelAxes = elements(heel.html, 'role="radio"');
  checks.push(check(heelAxes.find((a) => a['aria-checked'] === 'true')['data-axis'] === 'heelR' && / is-on/.test(heelAxes.find((a) => a['data-axis'] === 'heelR').class)
    && near(heel.axes.find((a) => a.key === 'heelR').x, heel.handles.find((h) => h.key === 'bR').x, 0.01) && near(heel.axes[0].x, heel.handles.find((h) => h.key === 'bL').x, 0.01),
  'Gewählte Kippachse synchron mit dem Modell (wall.axis), Punkte an Spornspitze, Wandkanten und Fersenende'));
  const noToe = drawWallEditor(wallModel({ ...RECT, bL: 0, axis: 'wallL' }));
  const noToeStale = drawWallEditor(wallModel({ ...RECT, bL: 0, axis: 'toeL' }));
  const noHeel = drawWallEditor(wallModel({ ...RECT, bR: 0 }));
  checks.push(check(noToe.axes.map((a) => a.key).join() === 'wallL,wallR,heelR' && noToeStale.axes.map((a) => a.key).join() === 'toeL,wallR,heelR' && noHeel.axes.map((a) => a.key).join() === 'toeL,wallL,wallR'
    && !wallAxisValid({ ...RECT, bL: 0 }, 'toeL') && wallAxisValid(RECT, 'heelR'),
  'Ohne Sporn bzw. ohne Ferse: je Stelle nur ein Punkt, die gewählte Achse bleibt sichtbar'));
  // ungültige Masse rot
  const bad = drawWallEditor(wallModel({ ...wallSuggestion(4), bWtop: 120 }), { bad: ['bWtop'] });
  const badOnes = elements(bad.html, 'data-key="bWtop"');
  checks.push(check(badOnes.length === 2 && badOnes.every((el) => / is-bad/.test(el.class)) && /class="gb-we-body is-bad"/.test(bad.html) && !/is-bad/.test(full.html)
    && elements(bad.html, 'data-key="bW"').every((el) => !/ is-bad/.test(el.class)),
  'Unmögliches Mass (b_Wo > b_W) rot in der Zeichnung: Masskette, Griff und Umriss'));
  const badFlat = drawWallEditor(wallModel({ ...RECT, hFL: NaN, hFM: NaN, hFR: NaN }), { links: { flat: true }, bad: ['hFL'] });
  checks.push(check(elements(badFlat.html, 'data-key="hFM"').every((el) => / is-bad/.test(el.class)) && />\?</.test(badFlat.html) && /aria-valuetext="keine Zahl"/.test(badFlat.html) && !/NaN/.test(badFlat.html),
    'Keine Zahl: „?“ statt der Masszahl, rot; ein Fehler an einem ausgeblendeten Mass zeigt sich am sichtbaren'));
  // Randfälle zeichnen
  const edge = [
    ['ohne Sporn', wallModel({ ...RECT, bL: 0 })], ['ohne Ferse', wallModel({ ...RECT, bR: 0 })], ['schiefe Wand', wallModel({ ...wallSuggestion(4), crown: 40 }, { alpha: -10, beta: 20 })],
    ['Wand oben spitz', wallModel({ ...wallSuggestion(4), bWtop: 0 })], ['alles 0', wallModel({ hW: 0, bW: 0, bWtop: 0, bL: 0, bR: 0, hFL: 0, hFM: 0, hFR: 0, crown: 0 })],
  ];
  for (const [name, m] of edge) {
    const d = drawWallEditor(m, { width: 375 });
    const labels = d.dims.filter((item) => ['bL', 'bW', 'bR'].includes(item.key)).sort((a, b) => a.x - b.x);
    const apart = labels.every((item, i) => i === 0 || item.x - labels[i - 1].x >= (item.size + labels[i - 1].size) / 2);
    checks.push(check(!/NaN|Infinity|undefined/.test(d.html) && d.handles.length === 9 && apart && d.width === 375, `Randfall „${name}“: gezeichnet, Masszahlen unten überdecken sich nicht`));
  }
  setLanguage('en', { store: false });
  const en = drawWallEditor(model);
  const enText = [...attrs(en.html, 'aria-label'), ...attrs(en.html, 'aria-valuetext'), wallEditorAria(en.grid), ...wallFieldGroups({ uniform: true, flat: true }).flatMap((g) => [g.title, g.linkText]),
    ...WALL_DIMENSIONS.map((key) => wallDimName(key)), wallDimName('hFM', { flat: true }), wallDimName('bW', { uniform: true }), ...[...en.html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1])].join(' | ');
  setLanguage(before, { store: false });
  const german = enText.replace(/(^|[ >])ü(?=[ :|]|$)/g, '$1').match(/[äöüÄÖÜß]|\b(?:Wand|Fundament|Kippachse|Raster|Ziehen|Sporn|Ferse|und|der|mit|oder)\b/g);
  checks.push(check(!german && /Wall height h_W/.test(enText) && /Axis of overturning: toe, outer edge/.test(enText) && /Flat footing/.test(enText) && /Wall of uniform thickness/.test(enText),
    `Englisch: Namen, Schieber, Kippachse und Schalter ohne deutsche Reste${german ? ` – ${[...new Set(german)].join(', ')}` : ''}`));
  checks.push(check(TOUCH_HOLD_MS >= 200 && TOUCH_HOLD_MS <= 500 && /class="gb-we-hit gb-we-coarse"[^>]* r="22"/.test(full.html),
    'Handy: Griffe mit 44 px Trefferfläche (Kreis r = 22), Ziehen erst nach kurzem Halten'));
  return { title: 'Stützmauer-Editor: Zeichnung, Griffe, Kippachse', checks };
}

function historyGroup() {
  const checks = [];
  const stack = new HistoryStack();
  const gesture = gestureStep(stack);
  const model = wallModel(wallSuggestion(4));
  const snap = () => JSON.stringify(model.wall);
  stack.record(snap(), null, 0);
  const start = snap();
  gesture.begin(snap());
  const drawing = drawWallEditor(model);
  const handle = drawing.handles.find((h) => h.key === 'bR');
  let steps = 0;
  for (let dx = 1; dx <= 120; dx++) {
    const value = dragWallValue(model.wall, handle, dx, 0, drawing.view.s, { start: 320 });
    if (value !== model.wall.bR) steps++;
    applyWallValue(model.wall, 'bR', value, {});
    // die Seite rechnet während des Zugs, legt aber keinen Schritt an
    if (!gesture.open) stack.record(snap(), null);
  }
  checks.push(check(gesture.open && steps > 10 && model.wall.bR > 320 && stack.undoList.length === 0, `Während des Zugs (${steps} Zwischenwerte) entsteht kein Schritt im Verlauf`));
  const made = gesture.end(snap());
  checks.push(check(made && !gesture.open && stack.undoList.length === 1 && stack.undo() === start && stack.redo() === snap(), 'Ein Zug = ein Eintrag: Rückgängig führt zum Stand vor dem Zug, Wiederholen zum Ende'));
  // gleich danach ein Feld: eigener Schritt (kein Zusammenfassen mit dem Zug)
  applyWallValue(model.wall, 'hW', 410, {});
  stack.record(snap(), 'wall.hW:');
  checks.push(check(stack.undoList.length === 2, 'Die nächste Eingabe direkt nach dem Zug ist ein eigener Schritt'));
  // getippte, noch nicht gerechnete Eingabe vor dem Zug bleibt ein eigener Schritt
  const typed = new HistoryStack();
  const g2 = gestureStep(typed);
  typed.record('a', null, 0);
  g2.begin('b', 'wall.bL:');
  const mid = g2.end('c');
  checks.push(check(mid && typed.undoList.join() === 'a,b' && typed.current === 'c', 'Offene Eingabe vor dem Zug wird zuerst festgehalten, der Zug kommt danach'));
  const none = new HistoryStack();
  const g3 = gestureStep(none);
  none.record('a', null, 0);
  g3.begin('a');
  checks.push(check(!g3.end('a') && !none.canUndo, 'Zug ohne Änderung (zurück am Ausgangswert oder Escape): kein Schritt'));
  // Pfeiltasten am selben Griff: wie Tippen im selben Feld ein Schritt, anderer Griff ein neuer
  const keys = new HistoryStack();
  keys.record('0', null, 0);
  keys.record('1', 'wall.hW:', 10000);
  keys.record('2', 'wall.hW:', 10400);
  keys.record('3', 'wall.hW:', 10800);
  keys.record('4', 'wall.bL:', 11200);
  checks.push(check(keys.undoList.join() === '0,3', 'Pfeiltasten am selben Griff fassen sich wie Tippen im Feld zusammen; ein anderer Griff ist ein neuer Schritt'));
  return { title: 'Stützmauer-Editor: Verlauf (Rückgängig)', checks };
}

async function pageGroup() {
  const checks = [];
  const html = await readWebFile('index.html');
  if (html) {
    const card = html.slice(html.indexOf('id="wallInputCard"'), html.indexOf('id="viewCard"'));
    checks.push(check(card.includes('<div class="gb-wall-editor" id="wallEditor"></div>') && !card.includes('gb-wall-sketch') && !card.includes('<svg') && card.indexOf('id="wallEditor"') < card.indexOf('id="wallTable"'),
      'index.html: Zeichnung im Massstab (#wallEditor) statt des festen Schemas, über den Feldern'));
    const details = /<details class="gb-more" id="wallChecks">\s*<summary data-l10n="wallChecks">Nachweise<\/summary>\s*<table class="grid gb-form" id="wallOptionTable"><\/table>\s*<\/details>/.test(card);
    checks.push(check(details && card.indexOf('id="wallChecks"') > card.indexOf('id="wallTable"') && card.indexOf('id="wallFactors"') > card.indexOf('id="wallChecks"') && card.includes('data-action="wall-suggest"'),
      'index.html: Kippachse, „Erddruck auf“, Gleiten und Setzung im aufklappbaren Teil „Nachweise“; Vorschlagswerte bleiben'));
    checks.push(check(/<link rel="stylesheet" href="css\/wall-editor\.css(\?v=\d+)?">/.test(html) && html.includes('"./js/wall-editor.js": "./js/wall-editor.js?v=') && html.includes('<link rel="modulepreload" href="./js/wall-editor.js?v='),
      'index.html: Stylesheet, Import-Map und modulepreload kennen den Editor'));
  }
  const sw = await readWebFile('sw.js');
  if (sw) checks.push(check(sw.includes('"./js/wall-editor.js?v=') && sw.includes('"./css/wall-editor.css?v='), 'sw.js: Editor im Offline-Speicher'));
  const table = uiTextTable();
  checks.push(check(table.wallChecks && table.wallChecks[0] === 'Nachweise' && table.wallChecks[1] === 'Checks' && !table.wallSketchAria && /Griffen ziehen/.test(table.wallHelp[0]) && /drag the handles/.test(table.wallHelp[1]),
    'Texte: „Nachweise“ / „Checks“, Hilfe nennt Ziehen und Anklicken'));
  return { title: 'Stützmauer-Editor: Seite', checks };
}

export async function testGroups() {
  return [linkGroup(), await geometryGroup(), gridGroup(), snapGroup(), keyboardGroup(), drawingGroup(), historyGroup(), await pageGroup()];
}
