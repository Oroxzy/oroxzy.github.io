// Selbsttest von Mauerwerker Web (Browser: tests.html, Node: tools/run-web-tests.mjs).
// testGroups(): [{ title, checks: [{ ok, text }] }]. Die Rechnungen laufen synchron mit dem übersetzten Rechenkern.
//
// Was geprüft wird:
//   Katalog, Einstellungen und Anfrage wie Window1 (UiState/RequestBuilder der .NET-Tests), Projektdatei .json,
//   Bedarfsliste (Spalten, Säcke), Beispiele (gültiger Plan), Regeln des README an den Ergebnissen
//   (Steine in der Wand, keine Überlappung, keine Steine in Öffnungen, Sturzauflager ≥ 12 cm, kein Teilplan),
//   Einrasten: Vorschau = Übernahme (wie DragSim jsVsXojoDiff), erneutes Einrasten ändert nichts (notIdempotent),
//   Urteil der Engine über eingerastete Züge (DragSim random: höchstens 10 % abgelehnt),
//   im Browser zusätzlich das Wandbild (Masse nur unten/links, Höhenkoten rechts, Führungslinien beim Ziehen).
import { calculateWithPlan } from './engine/api.js';
import { defaultCatalog, positiveNumber } from './catalog.js';
import { applyWallThicknessSelection, buildRequestData, defaultSettings, effectiveFine, joints, validateFine } from './settings.js';
import { BEARING, cellText, commitDrag, prepareDrag, previewDrag } from './snap.js';
import { mortarBags, requiredRows, typeColumns } from './required.js';
import { projectFromJson, projectFromOldStore, projectToJson } from './project-file.js';
import { EXAMPLES, exampleProject } from './examples.js';

const check = (ok, text) => ({ ok: !!ok, text });
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

/** kleiner Zufallsgenerator mit Startwert (mulberry32), damit jeder Lauf dieselben Züge macht */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function run(project) {
  const out = calculateWithPlan(buildRequestData(project, 1), { deadlineUs: 0 });
  return { ...out, req: requiredRows(out.result) };
}

// ---------------------------------------------------------------- Katalog, Einstellungen, Anfrage

function catalogGroup() {
  const rows = defaultCatalog();
  const groups = [...new Set(rows.map((r) => r.group))];
  return {
    title: 'Materialkatalog',
    checks: [
      check(rows.length === 241, `241 Materialien wie materials.csv (gefunden ${rows.length})`),
      check(rows.every((r) => r.article === ''), 'keine Artikelnummern im Web-Katalog'),
      check(groups.join(',') === 'Kalksandstein,Backstein,Betonsturz,Stahltonsturz', `Gruppen in Dateireihenfolge: ${groups.join(', ')}`),
      check(rows.every((r) => positiveNumber(r.lengthMm) > 0 && positiveNumber(r.heightMm) > 0 && positiveNumber(r.widthMm) > 0), 'alle Masse grösser als 0'),
      check(rows.every((r, i) => r.id === `M${i + 1}`), 'Ids M1 … M241 in Dateireihenfolge (Window1.LoadMaterialsFromCsv)'),
    ],
  };
}

function settingsGroup() {
  const s = defaultSettings();
  const j = joints(s);
  const project = { settings: s, materials: defaultCatalog(), geometry: [{ kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '4.00', height: '2.50' }, { kind: 'Öffnung', material: 'Auto', x: '1.20', y: '0.00', width: '0.90', height: '1.00' }] };
  const data = buildRequestData(project, 7);
  const o = data.Options;
  const free = buildRequestData(project, 7, { withoutOpenings: true });
  const s150 = { ...defaultSettings(), wallThicknessMm: 145 };
  const mats = defaultCatalog();
  applyWallThicknessSelection(s150, mats);
  const fineLintel = joints({ ...defaultSettings(), fine: { ...defaultSettings().fine, normalJointMaxMm: 20, lintelJointMaxMm: 12 } });
  return {
    title: 'Einstellungen und Anfrage (wie Window1 / UiState.cs)',
    checks: [
      check(j.normalMin === 8 && j.normalTarget === 10 && j.normalMax === 15, `Normalfugen 8/10/15 mm (${j.normalMin}/${j.normalTarget}/${j.normalMax})`),
      check(j.left === 20 && j.right === 20 && j.bottom === 20 && j.top === 0, 'Randfugen 20/20/20, oben aus'),
      check(j.topFillMin === 15 && j.topFillTarget === 20 && j.topFillMax === 30 && j.lintel === 30, 'Deckenfuge 15/20/30, Sturzfuge 30'),
      check(o.AdjustJoints === true && o.AdjustedJointMaxMm === 20 && o.CalculationProfileName === 'Ausgewogen' && o.WallThicknessMm === 0, 'Optionen der Anfrage: AdjustJoints, AdjustedJointMaxMm 20, Ausgewogen, Wandstärke Auto'),
      check(o.FirstCourseHalfSide === 'links' && o.TopFillJoint === false && o.BoundaryJointTopMaxMm === 0, 'Halbstein links, keine Deckenfuge'),
      check(data.Materials.length === 241 && data.Materials[0].SourceLine.startsWith('M1\tKalksandstein\t1\t'), 'Material-Schnappschuss mit SourceLine wie Window1.MaterialDataLine'),
      check(data.Geometry.length === 2 && data.Geometry[1].RowIndex === 1 && data.Geometry[1].XM === 1.2, 'Geometrie mit Zeilennummern'),
      check(free.Geometry.length === 1 && free.Geometry[0].RowIndex === 0, 'Plan ohne Öffnungen: Wände behalten ihre Zeilennummer'),
      check(mats.filter((m) => m.active).every((m) => Math.abs(Number(m.widthMm) - 145) <= 1) && mats.some((m) => m.active), 'Wandstärke 14.5 cm setzt die Häkchen nach Breite'),
      check(fineLintel.lintel === 20, `Sturzfuge nie unter dem Normalfugen-Maximum (12 → ${fineLintel.lintel})`),
      check(validateFine(effectiveFine(defaultSettings())).length === 0, 'Standardfugen sind gültig'),
      check(validateFine({ ...effectiveFine(defaultSettings()), normalJointMinMm: 20, normalJointMaxMm: 15 }).length > 0, 'Minimum über Maximum wird abgelehnt'),
    ],
  };
}

// ---------------------------------------------------------------- Projektdatei

function fileGroup() {
  const project = exampleProject('decke');
  project.title = 'Test «Wand A»';
  project.settings.fine.normalJointMaxMm = 18;
  const text = projectToJson(project);
  const root = JSON.parse(text);
  const back = projectFromJson(`﻿${text}`, 'Wand A.json');
  const fails = (source, name) => { try { projectFromJson(source, name); return ''; } catch (e) { return e.message; } };
  const unsupported = 'Das Format .mwjson wird nicht unterstützt – nur Projekte, die hier als .json gespeichert wurden.';
  // früheres Format (.mwjson): als Datei abgelehnt; so lag das Projekt bis Version 202612051811 im Browser-Speicher
  const oldText = JSON.stringify({
    format: 'mauerwerker-project', version: 2,
    materials: [{ group: 'Kalksandstein', active: true, type: 'Stein', article: '', name: 'Kalksandstein K 12 12x19x25cm Modul', lengthMm: '250', heightMm: '190', widthMm: '120', jointMm: '10', massKg: '9' }],
    geometry: [{ kind: 'Wand', material: 'Auto', x: '0.00', y: '0.00', width: '3.00', height: '2.00' }],
    options: {
      wallThicknessIndex: 4, wallThicknessText: '12 cm', wallThicknessStrict: true, calculationProfileIndex: 2, calculationProfileName: 'Schöne Fugen', firstCourseHalf: true, firstCourseHalfSideIndex: 1, firstCourseHalfSideText: 'rechts',
      perfectBond: false, compensationBottom: true, boundaryJointLeft: false, boundaryJointRight: true, boundaryJointTop: false, boundaryJointBottom: true, topFillJoint: false, topFillJointText: '', pdfHeaderText: 'Kopf',
      normalJointMinMm: 8, normalJointTargetMm: 10, normalJointMaxMm: 12, boundaryJointLeftMaxMm: 20, boundaryJointRightMaxMm: 20, boundaryJointBottomMaxMm: 20, boundaryJointTopMaxMm: 30,
      topFillJointMinMm: 15, topFillJointTargetMm: 20, topFillJointMaxMm: 30, lintelJointMaxMm: 30,
    },
  });
  const migrated = projectFromOldStore(oldText);
  const m = migrated && migrated.project;
  // eigene Datei mit unpassenden Werten: Standardwerte statt Absturz
  const odd = projectFromJson(JSON.stringify({ app: 'Mauerwerker Web', v: 1, model: { title: 7, settings: { profile: 'Quatsch', wallThicknessMm: 123, firstCourseHalfSide: 'oben', topFill: 'ja', fine: { ...effectiveFine(defaultSettings()), normalJointMinMm: 20, normalJointMaxMm: 12 } }, geometry: [{ kind: 'Wand', x: 0, y: 0, width: 3, height: null }, 'Zeile'] } }));
  return {
    title: 'Projektdatei .json (eigenes Format von Mauerwerker Web)',
    checks: [
      check(root.app === 'Mauerwerker Web' && root.v === 1 && Object.keys(root).join() === 'app,v,model', `Kennung app «Mauerwerker Web», v 1 (${root.app}, ${root.v})`),
      check(Object.keys(root.model).join() === 'title,settings,materials,geometry' && root.model.title === 'Test «Wand A»', 'Modell: Titel, Einstellungen, Material, Wände und Öffnungen'),
      check(root.model.settings.wallThicknessMm === 180 && root.model.settings.topFill === true && root.model.settings.fine.normalJointMaxMm === 18, 'Einstellungen wie auf der Seite (Wandstärke in mm, Deckenfuge, Fugen)'),
      check(JSON.stringify(back.project) === JSON.stringify(project) && !back.fineReset, 'Speichern → Öffnen gibt dasselbe Projekt (auch mit Byte-Order-Mark)'),
      check(projectToJson(back.project) === text, 'Speichern → Öffnen → Speichern gibt dieselbe Datei'),
      check(fails(oldText, 'Projekt.json') === unsupported && fails(text, 'Projekt.mwjson') === unsupported, 'früheres Format .mwjson wird abgelehnt (am Inhalt und an der Endung)'),
      check(fails('{"app":"StatiCulator Web","v":1,"model":{}}') === 'Die Datei ist kein Mauerwerker-Projekt.' && fails('{"model":{}}') === 'Die Datei ist kein Mauerwerker-Projekt.', 'Datei einer anderen App oder ohne Kennung wird abgelehnt'),
      check(fails(text.replace('"v": 1', '"v": 2')).includes('neueren Version'), 'neuere Version wird abgelehnt'),
      check(fails('kein JSON') === 'Die Datei ist kein gültiges Mauerwerker-Projekt.' && fails('[1, 2]') === 'Die Datei ist kein gültiges Mauerwerker-Projekt.', 'kein JSON-Objekt wird abgelehnt'),
      check(odd.fineReset && odd.project.settings.fine.normalJointMinMm === 0 && odd.project.settings.profile === 'Ausgewogen' && odd.project.settings.wallThicknessMm === 0 && odd.project.settings.firstCourseHalfSide === 'links' && odd.project.settings.topFill === false, 'unpassende Einstellungen und ungültige Fugen → Standardwerte (gemeldet)'),
      check(odd.project.title === '7' && odd.project.materials.length === 241 && odd.project.geometry.length === 1 && odd.project.geometry[0].width === '3' && odd.project.geometry[0].height === '2.50', 'ohne Material der Katalog, Zahlen als Text, fehlende Werte Standard'),
      check(m && m.title === 'Kopf' && m.settings.profile === 'Schöne Fugen' && m.settings.wallThicknessMm === 120 && m.settings.firstCourseHalf && m.settings.firstCourseHalfSide === 'rechts' && m.settings.compensationBottom && !m.settings.boundaryLeft && m.settings.boundaryRight, 'alter Browser-Speicher: Titel und Einstellungen übernommen'),
      check(m && m.settings.fine.normalJointMaxMm === 12 && m.settings.fine.lintelJointMaxMm === 30 && !migrated.fineReset && m.materials.length === 1 && m.materials[0].id === 'M1' && m.geometry[0].width === '3.00', 'alter Browser-Speicher: Fugen, Material und Wand übernommen'),
      check(m && JSON.stringify(projectFromJson(projectToJson(m)).project) === JSON.stringify(m) && projectFromOldStore(text) === null, 'alter Browser-Speicher → neues Format; nur das frühere Format wird übernommen'),
    ],
  };
}

// ---------------------------------------------------------------- Bedarfsliste

function listGroup() {
  const a = typeColumns('Zuschnitt 12.5 x 14 cm');
  const b = typeColumns('Halbstein/Schnitt 12,5 x 19 cm, aus Hauptstein');
  const c = typeColumns('Stein');
  const req = requiredRows({ StatusText: 'Fertig', Items: [['K 12', 'Stein', '10 Stk.', ''], ['Mörtel', 'Mörtel Richtwert', '31.2 l', ''], ['Hinweis', 'Warnung', '', 'Achtung']] });
  const bad = requiredRows({ StatusText: 'Fertig', Items: [['Berechnung', 'Fehler', '', 'Öffnung 2: …'], ['K 12', 'Stein', '10 Stk.', '']] });
  const cancelled = requiredRows({ StatusText: 'Hintergrundberechnung abgebrochen: Zeitlimit', Items: [] });
  return {
    title: 'Bedarfsliste (wie Window1.AddRequiredListDisplayRow)',
    checks: [
      check(a.art === 'Zuschnitt' && a.length === '12.5' && a.height === '14', 'Art «Zuschnitt 12.5 x 14 cm» → Zuschnitt | 12.5 | 14'),
      check(b.art === 'Halbstein/Schnitt, aus Hauptstein' && b.length === '12.5' && b.height === '19', 'Komma als Dezimalzeichen und Zusatz hinter cm'),
      check(c.art === 'Stein' && c.length === '' && c.height === '', 'Art ohne Mass bleibt'),
      check(mortarBags('Mörtel', 'Mörtel Richtwert', '31.2 l') === 3 && mortarBags('K 12', 'Stein', '10 Stk.') === 0, 'Säcke: 31.2 l / 15.5 l → 3, nur bei Mörtel'),
      check(req.valid && req.warnings.length === 1 && req.rows.length === 3, 'Warnung allein lässt den Plan gültig'),
      check(!bad.valid && bad.problems.length === 1, 'Fehler → kein gültiger Plan (R-P4-REP-004)'),
      check(!cancelled.valid && cancelled.cancelled, 'abgebrochene Berechnung ist kein gültiger Plan'),
    ],
  };
}

// ---------------------------------------------------------------- Regeln an Ergebnissen

const area = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), w, h } : null;
};
const cutouts = (p) => {
  const out = [];
  for (let i = 0; p.cut && i + 3 < p.cut.length; i += 4) out.push({ x: p.cut[i], y: p.cut[i + 1], w: p.cut[i + 2], h: p.cut[i + 3] });
  return out;
};
const insideAny = (r, rects, tol = 1e-6) => rects.some((c) => r.x >= c.x - tol && r.y >= c.y - tol && r.x + r.w <= c.x + c.w + tol && r.y + r.h <= c.y + c.h + tol);

/** Prüft einen gültigen Plan gegen die Geometrie; gibt die Verstösse als Text zurück */
export function planViolations(project, plan) {
  const out = [];
  const tol = 0.001;
  const walls = [], openings = [];
  project.geometry.forEach((row, i) => {
    const g = { row: i, x: Number(row.x), y: Number(row.y), w: Number(row.width), h: Number(row.height) };
    (row.kind === 'Wand' ? walls : openings).push(g);
  });
  const pieces = plan.pieces.filter((p) => p.w > 0 && p.h > 0);
  for (const p of pieces) {
    if (!walls.some((w) => p.x >= w.x - tol && p.y >= w.y - tol && p.x + p.w <= w.x + w.w + tol && p.y + p.h <= w.y + w.h + tol)) out.push(`${p.e} ${p.m} bei x ${p.x.toFixed(3)} y ${p.y.toFixed(3)} liegt nicht ganz in einer Wand`);
    for (const o of openings) {
      const hit = area(p, o);
      if (hit && hit.w > tol && hit.h > tol && !insideAny(hit, cutouts(p))) out.push(`${p.e} bei x ${p.x.toFixed(3)} y ${p.y.toFixed(3)} ragt in Öffnung ${o.row + 1}`);
    }
  }
  for (let i = 0; i < pieces.length; i++) {
    for (let k = i + 1; k < pieces.length; k++) {
      const hit = area(pieces[i], pieces[k]);
      if (hit && hit.w > tol && hit.h > tol && !insideAny(hit, cutouts(pieces[i])) && !insideAny(hit, cutouts(pieces[k]))) {
        out.push(`${pieces[i].e} x ${pieces[i].x.toFixed(3)} y ${pieces[i].y.toFixed(3)} überlappt ${pieces[k].e} x ${pieces[k].x.toFixed(3)} y ${pieces[k].y.toFixed(3)}`);
        if (out.length > 20) return out;
      }
    }
  }
  // Sturz über jeder Öffnung, die nicht bis zur Wandoberkante geht, mit mindestens 12 cm Auflager je Seite
  for (const o of openings) {
    const wall = walls.find((w) => o.x >= w.x - tol && o.x + o.w <= w.x + w.w + tol);
    if (!wall || o.y + o.h >= wall.y + wall.h - tol) continue;
    const lintel = pieces.find((p) => String(p.e).toLowerCase() === 'sturz' && p.y >= o.y + o.h - tol && p.y <= o.y + o.h + 0.05 && p.x <= o.x + tol && p.x + p.w >= o.x + o.w - tol);
    if (!lintel) { out.push(`kein Sturz über Öffnung ${o.row + 1}`); continue; }
    if (o.x - lintel.x < BEARING - tol || lintel.x + lintel.w - (o.x + o.w) < BEARING - tol) out.push(`Sturz über Öffnung ${o.row + 1}: Auflager unter 12 cm`);
  }
  return out;
}

function examplesGroup() {
  const checks = [];
  for (const ex of EXAMPLES) {
    const project = exampleProject(ex.key);
    const r = run(project);
    checks.push(check(r.req.valid, `Beispiel «${ex.title}»: gültiger Plan (${r.result.StoneCount} Steine, ${r.result.LintelCount} Stürze, ${r.ms.toFixed(0)} ms)`));
    if (!r.req.valid) {
      checks.push(check(false, `  Gründe: ${r.req.problems.map((p) => p.info).join(' | ')}`));
      continue;
    }
    const v = planViolations(project, r.plan);
    checks.push(check(v.length === 0, `  Plan: Steine in der Wand, keine Überlappung, nichts in Öffnungen, Sturzauflager ≥ 12 cm${v.length ? ` – ${v.slice(0, 4).join(' · ')}` : ''}`));
    checks.push(check(r.req.rows.some((row) => row.art === 'Stein') && r.req.rows.some((row) => row.bags > 0), '  Bedarfsliste mit Steinen und Mörtelsäcken'));
  }
  // Ohne Wand und mit unlösbarer Öffnung: kein Teilplan
  const narrow = exampleProject('fenster');
  narrow.geometry[1] = { kind: 'Öffnung', material: 'Auto', x: '0.05', y: '0.30', width: '3.90', height: '0.40' };
  const r = run(narrow);
  checks.push(check(!r.req.valid && r.req.problems.length > 0, `unlösbare Öffnung (3.90 m breit in 4.00 m Wand): kein gültiger Plan mit Gründen (${r.req.problems.length})`));
  return { title: 'Beispiele und Regeln an Ergebnissen (README)', checks };
}

// ---------------------------------------------------------------- Einrasten

const MODES = ['move', 'move', 'move', 'left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
const sameCell = (a, b) => cellText(a.x) === cellText(b.x) && cellText(a.y) === cellText(b.y) && cellText(a.w) === cellText(b.w) && cellText(a.h) === cellText(b.h);

/** Zufällige Züge aus gültigen Plänen; Vorschau = Übernahme, Idempotenz, wahlweise Urteil der Engine */
export function dragTrial({ seed = 77, dragsPerExample = 30, judge = 0 } = {}) {
  const random = rng(seed);
  const stats = { drags: 0, jsVsXojoDiff: 0, notIdempotent: 0, judged: 0, rejected: 0, examples: [], diffs: [] };
  for (const ex of EXAMPLES) {
    const project = exampleProject(ex.key);
    const base = run(project);
    if (!base.req.valid) continue;
    const plan = base.plan;
    const openings = project.geometry.map((g, i) => (g.kind === 'Öffnung' ? i : -1)).filter((i) => i >= 0);
    let judgedHere = 0;
    for (let n = 0; n < dragsPerExample; n++) {
      const row = openings[Math.floor(random() * openings.length)];
      const mode = MODES[Math.floor(random() * MODES.length)];
      const dx = (random() - 0.5) * 1.2, dy = (random() - 0.5) * 1.2;
      const prep = prepareDrag(plan, project, row);
      const preview = previewDrag(prep, mode, dx, dy);
      const o = commitDrag(plan, project, prep, mode, preview.g);
      stats.drags++;
      if (!sameCell(o, preview.g)) {
        stats.jsVsXojoDiff++;
        if (stats.diffs.length < 3) stats.diffs.push(`${ex.key} Zeile ${row + 1} ${mode}: Vorschau ${cellText(preview.g.x)}/${cellText(preview.g.y)}/${cellText(preview.g.w)}/${cellText(preview.g.h)} ≠ Übernahme ${cellText(o.x)}/${cellText(o.y)}/${cellText(o.w)}/${cellText(o.h)}`);
      }
      // übernommene Lage in die Tabelle schreiben, nochmals einrasten: darf sich nicht bewegen
      const moved = { ...project, geometry: project.geometry.map((g, i) => (i === row ? { ...g, x: cellText(o.x), y: cellText(o.y), width: cellText(o.w), height: cellText(o.h) } : g)) };
      const prep2 = prepareDrag(plan, moved, row);
      const again = commitDrag(plan, moved, prep2, 'move', previewDrag(prep2, 'move', 0, 0).g);
      if (!sameCell(again, o)) stats.notIdempotent++;
      if (judgedHere < judge) {
        judgedHere++;
        stats.judged++;
        const verdict = run(moved);
        if (!verdict.req.valid) stats.rejected++;
      }
    }
    stats.examples.push(ex.key);
  }
  return stats;
}

function snapGroup() {
  const s = dragTrial({ seed: 77, dragsPerExample: 40, judge: 0 });
  return {
    title: 'Einrasten beim Ziehen (wie DragSim: Vorschau = Übernahme)',
    checks: [
      check(s.drags === 40 * EXAMPLES.length, `${s.drags} zufällige Züge aus ${s.examples.length} gültigen Plänen`),
      check(s.jsVsXojoDiff === 0, `Vorschau (JavaScript des Wandbilds) = Übernahme (Window1): Abweichungen ${s.jsVsXojoDiff}${s.diffs.length ? ` – ${s.diffs.join(' · ')}` : ''}`),
      check(s.notIdempotent === 0, `nochmals Einrasten verschiebt nichts: ${s.notIdempotent}`),
    ],
  };
}

function judgeGroup() {
  const s = dragTrial({ seed: 505, dragsPerExample: 8, judge: 8 });
  const share = s.judged ? s.rejected / s.judged : 0;
  return {
    title: 'Urteil der Engine über eingerastete Züge (wie DragSim random)',
    checks: [
      check(s.judged >= 30, `${s.judged} übernommene Lagen neu gerechnet`),
      check(share <= 0.10, `höchstens 10 % abgelehnt wie in tests\\Run-AllTests.ps1: ${s.rejected} von ${s.judged} (${(share * 100).toFixed(0)} %)`),
    ],
  };
}

// ---------------------------------------------------------------- Wandbild (nur im Browser)

async function svgGroup() {
  if (typeof document === 'undefined') return null;
  const { PlanView } = await import('./plan-svg.js');
  const project = exampleProject('tuere-fenster');
  const r = run(project);
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:0;top:0;width:900px;opacity:0.01;pointer-events:auto';
  document.body.appendChild(host);
  const calls = { commit: null, previews: [] };
  const view = new PlanView(host, {
    prepareDrag: (row) => { const prep = prepareDrag(r.plan, project, row); prep.plan = r.plan; return prep; },
    onDragStart: () => {},
    preview: (prep, mode, dx, dy) => { const p = previewDrag(prep, mode, dx, dy); calls.previews.push(p); return p; },
    onCommit: (row, mode, prep, g) => { calls.commit = { row, mode, o: commitDrag(prep.plan, project, prep, mode, g), g }; },
    onCancel: () => {}, onSelect: () => {}, onNudge: () => {}, onDelete: () => {},
  });
  const checks = [];
  try {
    view.render({ project, plan: r.plan, valid: true, stale: false, selected: null });
    const svg = host.querySelector('svg');
    const L = view.L;
    const wallLeft = L.X(L.minX), wallBottom = L.Y(L.minY), wallRight = L.X(L.maxX);
    const dimTexts = [...svg.querySelectorAll('.dims .dim-text')];
    const offSides = dimTexts.filter((el) => {
      const b = el.getBBox();
      const vertical = el.classList.contains('vertical');
      return vertical ? !(b.x + b.width <= wallLeft + 1) : !(b.y >= wallBottom - 1);
    });
    checks.push(check(dimTexts.length >= 6 && offSides.length === 0, `Masse nur unten und links (R-P4-REP-002): ${dimTexts.length} Masse, ${offSides.length} daneben`));
    const elev = [...svg.querySelectorAll('.elev-text')];
    checks.push(check(elev.length >= 5 && elev.every((el) => el.getBBox().x >= wallRight), `rechts nur Höhenkoten (${elev.length})`));
    checks.push(check(svg.querySelectorAll('.piece').length === r.plan.pieces.filter((p) => p.w > 0 && p.h > 0).length, 'alle Steine und Stürze gezeichnet'));
    // Ziehen: Führungslinien gestrichelt (R-P4-REP-003), Übernahme = letzte Vorschau
    const main = svg.querySelector('.opening[data-row="2"] .opening-main');
    const rect = main.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    main.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, button: 0, pointerId: 9 }));
    host.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx - 70, clientY: cy + 30, pointerId: 9 }));
    const guides = [...host.querySelectorAll('#dragGuide line')];
    checks.push(check(guides.length === 4 && guides.every((l) => getComputedStyle(l).strokeDasharray !== 'none'), `beim Ziehen gestrichelte Führungslinien an allen Kanten (${guides.length})`));
    host.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx - 70, clientY: cy + 30, pointerId: 9 }));
    const last = calls.previews[calls.previews.length - 1];
    checks.push(check(calls.commit && last && sameCell(calls.commit.o, last.g), 'Loslassen übernimmt die zuletzt gezeigte Lage'));
    // Kein Teilplan ohne gültiges Ergebnis (R-P4-REP-004)
    view.render({ project, plan: r.plan, valid: false, stale: false, selected: null });
    checks.push(check(host.querySelectorAll('.piece').length === 0 && host.querySelectorAll('.opening').length === 2, 'ohne gültigen Plan: Wand und Öffnungen, aber keine Steine'));
  } finally {
    host.remove();
  }
  return { title: 'Wandbild (Browser)', checks };
}

export async function testGroups() {
  const groups = [catalogGroup(), settingsGroup(), fileGroup(), listGroup(), examplesGroup(), snapGroup(), judgeGroup()];
  const svg = await svgGroup();
  if (svg) groups.push(svg);
  return groups;
}

/** tests.html */
export async function renderTests(out) {
  const t0 = performance.now();
  const groups = await testGroups();
  let passed = 0, failed = 0;
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const html = groups.map((g) => {
    const items = g.checks.map((c) => { if (c.ok) passed++; else failed++; return `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${esc(c.text)}</li>`; }).join('');
    return `<h2>${esc(g.title)}</h2><ul>${items}</ul>`;
  }).join('');
  out.innerHTML = `<p id="summary" class="${failed ? 'bad' : 'ok'}">${failed ? 'FEHLER' : 'OK'}: ${passed} bestanden, ${failed} fehlgeschlagen (${((performance.now() - t0) / 1000).toFixed(1)} s)</p>${html}`;
  return { passed, failed };
}

export { near };
