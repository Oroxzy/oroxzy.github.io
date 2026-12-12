// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js), Foto-Import
// (js/photo-task.js), Griff des Breitbilds (js/wide.js), Gruppen der Beispielauswahl (js/examples.js); dazu nur im
// Browser die Höhe der Skizzen-Spalte im Breitbild (wideHeightChecks)
import { parseFileText, looksLikeModel, beamSmithFile, isForeignFormat, droppedText } from './file-check.js';
import { emptyModel, EXAMPLES, EXAMPLE_GROUPS, deletionPlan } from './examples.js';
import { isPhotoTask, photoTaskModel } from './photo-task.js';
import { solve, internalForces, resolveModel } from './statik.js';
import { computeLayout } from './figure.js';
import { renderDiagrams } from '../shared/diagrams.js';
import { setZoomStyle } from '../shared/ui-prefs.js';
import { splitValue, clampSplit, splitShares, splitRatioAt, stepSplit, splitPlay, shownSplit, splitBounds, clampToBounds, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_GRIP, SPLIT_GAP, SKETCH_MIN, RESULTS_MIN, SPLIT_PLAY_MIN } from './wide.js';

// Entf in der Skizze (wie BeamSmith Web, Prüfrunde 05.12.): welche Lasten der Auswahl gelöscht werden (examples.js)
export function deleteChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const model = EXAMPLES.find((e) => e.id === 'uebung1').model;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const plan = deletionPlan(model, ['L:0', 'L:3', 'S:1', 'L:0', 'P:1']);
  add(same(plan.loads, [3, 0]) && plan.supports.length === 0 && plan.keptSupport, `Lasten der Auswahl absteigend und ohne Doppel (${plan.loads}), Lager bleiben mit Hinweis`);
  const supports = deletionPlan(model, ['S:0', 'S:1']);
  add(supports.loads.length === 0 && supports.keptSupport, 'Nur Lager gewählt: nichts gelöscht, Hinweis „Die Lager A und B bleiben“');
  const other = deletionPlan(model, ['P:0', 'A:0', 'L:99', 'S:7', 'L:x', '']);
  add(other.loads.length === 0 && !other.keptSupport, 'Achspunkte, Abschnitte, nicht vorhandene und kaputte Verweise: nichts gelöscht, kein Hinweis');
  return checks;
}

// V- und M-Fläche (shared/diagrams.js, Prüfrunde 05.12., BS-11 und BS-20): Schriftfaktor am Handy und „V = 0 bei x“
// auf Papierfarbe
export function diagramChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const model = EXAMPLES.find((e) => e.id === 'trapez2').model;
  const result = solve(model);
  const forces = internalForces(result);
  const layout = computeLayout(result.resolved || resolveModel(model), 440);
  const plain = renderDiagrams(forces, layout, result, 2);
  add(plain === renderDiagrams(forces, layout, result, 2, { textScale: 1 }) && !plain.includes('dg-scaled'), 'Ohne Schriftfaktor (oder 1) wie bisher');
  const big = renderDiagrams(forces, layout, result, 2, { textScale: 1.4 });
  const sizes = (svg) => [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  const heights = (svg) => [...svg.matchAll(/viewBox="0 0 [\d.]+ ([\d.]+)"/g)].map((m) => Number(m[1]));
  add(Math.min(...sizes(big)) >= 14.7 - 1e-9 && Math.min(...sizes(plain)) === 10.5, `Faktor 1.4: kleinste Schrift ${Math.min(...sizes(big))} statt ${Math.min(...sizes(plain))} (bei 0.7-fach verkleinertem Bild rund 10 px)`);
  // Faktor 1.4: 1.4-fache Höhe und dazu der Kopf 18 · 1.4 = 25.2 (SC2-23), die Fläche beginnt um so viel tiefer
  const bases = (svg) => [...svg.matchAll(/data-base="([\d.]+)"/g)].map((m) => Number(m[1]));
  add(same(heights(big), heights(plain).map((h, i) => (i ? 294 + 26 : 294) + 25.2)) && big.includes('dg-scaled'), `Bild höher: ${heights(plain).join('/')} → ${heights(big).join('/')}, Klasse dg-scaled (CSS lässt den Untertitel dann in Ruhe)`);
  add(bases(big).length === 2 && bases(big).every((b, i) => Math.abs(b - (bases(plain)[i] * 1.4 + 25.2)) < 0.15), `Achse mit Faktor 1.4 tiefer: ${bases(plain).join('/')} → ${bases(big).join('/')}`);
  add(renderDiagrams(forces, layout, result, 2, { textScale: 3 }) === big && renderDiagrams(forces, layout, result, 2, { textScale: 0.5 }) === plain, 'Faktor begrenzt auf 1 bis 1.4');
  const zero = plain.match(/<rect class="dg-paper"[^>]*\/><text[^>]*>V = 0 bei x = [^<]*<\/text>/);
  add(zero, `„V = 0 bei x“ auf einer Fläche in Papierfarbe${zero ? '' : ' – fehlt'}`);
  // „V = 0 bei x“ bleibt im Feld seiner Nullstelle: zwischen Punkt und Textanfang (Anker) liegt kein Lager
  let labels = 0;
  const astray = [];
  for (const e of EXAMPLES) {
    const r = solve(e.model);
    const f = r.ok ? internalForces(r) : null;
    if (!f || !f.ok) continue;
    const lay = computeLayout(r.resolved || resolveModel(e.model), 440);
    const supportX = r.reactions.map((s) => lay.X(s.x));
    const zeros = f.zeroCrossings.filter((z) => z.inSegment);
    for (const k of [1, 1.4]) {
      const svg = renderDiagrams(f, lay, r, 2, { textScale: k });
      for (const m of svg.matchAll(/<text x="([\d.-]+)"[^>]*>V = 0 bei x = ([^<]*)<\/text>/g)) {
        const z = zeros.find((c) => Math.abs(c.x - Number(m[2])) < 0.01);
        if (!z) continue;
        labels++;
        const dot = lay.X(z.x);
        const at = Number(m[1]);
        if (supportX.some((s) => (s - dot) * (s - at) < 0 && Math.abs(s - dot) > 0.5)) astray.push(`${e.id} (${k}) x = ${m[2]}`);
      }
    }
  }
  add(labels > 10 && !astray.length, `„V = 0 bei x“ im eigenen Feld, kein Lager zwischen Punkt und Text (${labels} Texte in allen Beispielen, Faktor 1 und 1.4)${astray.length ? ' – daneben: ' + astray.join(', ') : ''}`);
  return checks;
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Breitbild (js/wide.js): Anteil der Skizze zwischen 25 und 75 %, gespeicherte Werte prüfen, Pfeiltasten, Zeiger
export function wideChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-9;
  add(SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_DEFAULT === 0.5, 'Grenzen 25 % und 75 %, Standard halb und halb (gleich wie im Skript im Kopf von index.html)');
  add([null, undefined, '', 'abc', true, NaN, Infinity, 0, 0.2499, 0.7501, 1, -0.5].every((v) => splitValue(v) === null),
    'Ungültige gespeicherte Anteile (leer, Text, ausserhalb 25–75 %) gelten als Standard');
  add(splitValue('0.25') === 0.25 && splitValue(0.75) === 0.75 && splitValue('0.412') === 0.412, 'Gültige Anteile, auch als Text aus dem Speicher, bleiben genau');
  add(clampSplit(0.1) === SPLIT_MIN && clampSplit(0.9) === SPLIT_MAX && clampSplit(0.4) === 0.4 && clampSplit(-Infinity) === SPLIT_MIN,
    'Begrenzen auf 25–75 %');
  const shares = splitShares(0.4);
  add(shares && shares.sketch === '40.0fr' && shares.results === '60.0fr' && splitShares('x') === null && splitShares(0.8) === null,
    'Spaltenanteile 40.0fr / 60.0fr (Summe über 1fr), ungültig: keine');
  // Raster 1000 CSS-px ab x = 500: Griff mittig unter dem Zeiger, Platz für die Spalten 1000 − 20 − 2·6
  add(SPLIT_GRIP === 20 && SPLIT_GAP === 6, 'Griff 20 px, Abstände je 6 px (wie Eisenlister und css/staticulator.css)');
  add(splitRatioAt(500 + 16 + 484, { left: 500, width: 1000, cssWidth: 1000 }) === 0.5, 'Griffmitte 16 px nach dem Ende der Skizze, Platz 968 px: halb und halb');
  const avail = 1000 - SPLIT_GRIP - 2 * SPLIT_GAP;
  const at = (r, zoom = 1) => 500 + (SPLIT_GRIP / 2 + SPLIT_GAP + r * avail) * zoom;
  add(near(splitRatioAt(at(0.5), { left: 500, width: 1000, cssWidth: 1000 }), 0.5)
    && near(splitRatioAt(at(0.62), { left: 500, width: 1000, cssWidth: 1000 }), 0.62),
    'Zeiger auf dem Griff: Anteil 50 % bzw. 62 %');
  add(near(splitRatioAt(at(0.4, 1.2), { left: 500, width: 1200, cssWidth: 1000 }), 0.4), 'Mit Schrift-Zoom 120 %: Anteil aus CSS-Pixeln (40 %)');
  add(splitRatioAt(0, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MIN && splitRatioAt(5000, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MAX,
    'Zeiger weit links oder rechts: 25 % bzw. 75 %');
  add(splitRatioAt(700, { left: 500, width: 0, cssWidth: 0 }) === SPLIT_DEFAULT, 'Raster ohne Breite (ausgeblendet): Standard');
  add(stepSplit(null, 1) === 0.53 && stepSplit(null, -1) === 0.47 && stepSplit('0.6', 1) === 0.63, 'Pfeiltasten: 3 % je Schritt, ohne gespeicherten Anteil ab 50 %');
  let r = SPLIT_DEFAULT;
  for (let i = 0; i < 3; i++) r = stepSplit(r, 1);
  add(r === 0.59, `Drei Schritte nach rechts: genau 0.59 (ohne Rundungsreste, ${r})`);
  add(stepSplit(0.74, 1) === SPLIT_MAX && stepSplit(0.26, -1) === SPLIT_MIN && stepSplit(SPLIT_MAX, 1) === SPLIT_MAX, 'Pfeiltasten bleiben in 25–75 %');
  // Spielraum (Prüfrunde: bei 1400 px bewegte der Griff die Skizze nur von 480 auf 482 px)
  add(SKETCH_MIN === 480 && RESULTS_MIN === 400 && SPLIT_PLAY_MIN === 60, 'Mindestbreiten 480 und 400 px (wie css/staticulator.css), Griff erst ab 60 px Spielraum');
  add(splitPlay(480 + 402 + SPLIT_GRIP + 2 * SPLIT_GAP) === 2 && splitPlay(1014) === 102 && splitPlay(800) === 0 && splitPlay(NaN) === 0,
    'Spielraum: 1400 px Fenster (Raster 914 px) 2 px – gesperrt; 1500 px (1014 px) 102 px');
  add(shownSplit(480, 402) === 0.544 && shownSplit(582, 400) === 0.593 && shownSplit(100, 900) === SPLIT_MIN && shownSplit(0, 400) === null && shownSplit(500, undefined) === null,
    'Anteil für aria-valuenow aus den gezeigten Spaltenbreiten (480/402: 54 %), begrenzt auf 25–75 %');
  add(stepSplit(shownSplit(582, 400), -1) === 0.563, 'Pfeiltaste vom gezeigten Anteil aus: steht die Skizze an der Grenze (59 %), wirkt schon der erste Schritt zurück');
  // Grenzen für Griff und Tasten aus den Mindestbreiten (Prüfrunde 2: Ende und Pfeiltasten liefen ins Leere)
  const b1014 = splitBounds(1014);
  add(b1014.min === 0.489 && b1014.max === 0.593, `Raster 1014 px: Griff zwischen 48.9 und 59.3 % (${b1014.min}–${b1014.max}), wie die Mindestbreiten 480 und 400 px`);
  const b2000 = splitBounds(2000);
  add(b2000.min === SPLIT_MIN && b2000.max === SPLIT_MAX, `Breites Raster (2000 px): die festen Grenzen 25–75 % (${b2000.min}–${b2000.max})`);
  const b800 = splitBounds(800);
  add(b800.min === b800.max && b800.min === 0.552, `Zu schmal für beide Mindestbreiten (800 px): beide Grenzen in der Mitte (${b800.min})`);
  add(same(splitBounds(0), { min: SPLIT_MIN, max: SPLIT_MAX }) && same(splitBounds(NaN), { min: SPLIT_MIN, max: SPLIT_MAX }), 'Raster ohne Breite: feste Grenzen');
  add(clampToBounds(0.3, b1014) === 0.489 && clampToBounds(0.7, b1014) === 0.593 && clampToBounds(0.55, b1014) === 0.55, 'Pfeiltasten und Ende bleiben in den Grenzen des Rasters');
  return checks;
}

// Breitbild, nur im Browser (tests.html; Node rechnet keine Stile): Die Skizzen-Spalte ist so hoch wie die Eingabe,
// auch mit Schrift-Zoom (Nutzer 11.12.: bei A− endete sie über dem Fensterrand, bei A+ ragte sie darunter) und oben
// auf der Seite (--inputs-drop). Markup und Stile von index.html stehen dazu ohne Skripte in einem unsichtbaren Rahmen
// (die App liest und schreibt dort keinen Speicher), 1700 px breit, mit Breitbild; den Zoom setzt setZoomStyle wie in
// der App.
export async function wideHeightChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 1700px; height: 900px; border: 0;';
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    // ohne <script> und Modul-Vorladen (srcdoc löst Adressen wie tests.html auf, liegt im selben Ordner)
    frame.srcdoc = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<link rel="modulepreload"[^>]*>/gi, '');
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument;
    const root = doc.documentElement;
    root.classList.add('wide');
    const maxHeight = (selector) => getComputedStyle(doc.querySelector(selector)).maxHeight;
    const sketch = {};
    for (const [label, zoom, drop] of [['90 %', 0.9, ''], ['100 %', 1, ''], ['110 %', 1.1, ''], ['100 %, oben auf der Seite (--inputs-drop 30 px)', 1, '30px']]) {
      setZoomStyle(root, zoom);
      if (drop) root.style.setProperty('--inputs-drop', drop);
      else root.style.removeProperty('--inputs-drop');
      const fig = maxHeight('.wide-figures');
      const inputs = maxHeight('.inputs');
      sketch[label] = parseFloat(fig);
      add(fig === inputs && fig !== 'none', `${label}: Skizzen-Spalte ${fig}, Eingabe ${inputs}`);
    }
    add(sketch['90 %'] > sketch['100 %'] && sketch['100 %'] > sketch['110 %'] && sketch['100 %'] - sketch['100 %, oben auf der Seite (--inputs-drop 30 px)'] === 30,
      'Höhe in Pixeln der Seite folgt dem Zoom (bei A− höher, bei A+ niedriger) und ist oben auf der Seite kürzer');
  } catch (error) {
    add(false, `Rahmen mit index.html: ${error && error.message ? error.message : error}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Beispielauswahl in zwei Gruppen (Prüfrunde 2, X-20): jedes Beispiel in genau einer bekannten Gruppe
export function exampleGroupChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const ids = EXAMPLE_GROUPS.map((g) => g.id);
  add(same(ids, ['uebungen', 'lernaufgaben', 'pruefungen', 'trapez']) && EXAMPLE_GROUPS.every((g) => typeof g.label === 'string' && g.label), `Gruppen ${ids.join(', ')} mit Namen`);
  const stray = EXAMPLES.filter((e) => !ids.includes(e.group)).map((e) => e.id);
  add(!stray.length, stray.length ? `ohne Gruppe: ${stray.join(', ')}` : 'Jedes Beispiel hat eine Gruppe');
  for (const g of EXAMPLE_GROUPS) {
    const n = EXAMPLES.filter((e) => e.group === g.id).length;
    add(n > 0, `Gruppe ${g.id}: ${n} Beispiele`);
  }
  const groupOf = (id) => EXAMPLES.find((e) => e.id === id).group;
  add(groupOf('uebung1') === 'uebungen' && groupOf('la2a4') === 'lernaufgaben' && groupOf('ss23a2') === 'pruefungen' && groupOf('dreieck') === 'trapez' && groupOf('trapez3') === 'trapez',
    'Übung 1, Lernaufgabe 2/4, Semesterprüfung 2023/2 und die Dreieckslast je in ihrer Gruppe');
  // Reihenfolge der Liste: Gruppen hintereinander, innerhalb einer Gruppe wie in EXAMPLES
  const order = EXAMPLE_GROUPS.flatMap((g) => EXAMPLES.filter((e) => e.group === g.id).map((e) => e.id));
  add(order.length === EXAMPLES.length && order[0] === 'uebung1' && order[order.length - 1] === 'trapez3', `Liste mit ${order.length} Beispielen, von uebung1 bis trapez3`);
  return checks;
}

export function uiFileChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });

  let parsed = null;
  try { parsed = parseFileText('﻿  \n{"app":"StatiCulator Web","v":1}'); } catch (error) { parsed = null; }
  add(parsed && parsed.app === 'StatiCulator Web', 'Datei mit Byte-Order-Mark und Leerraum vorne wird gelesen');

  add(!looksLikeModel({}) && !looksLikeModel([]) && !looksLikeModel({ v: 1 }) && !looksLikeModel(null) && !looksLikeModel('x'),
    'Kein System: {}, [], {"v":1}, null und Text werden abgelehnt');
  add(looksLikeModel(emptyModel()) && EXAMPLES.every((e) => looksLikeModel(e.model)), 'Neu und alle Beispiele gelten als System');

  // eigene Dateien sind keine BeamSmith-Dateien
  add(EXAMPLES.every((e) => beamSmithFile({ app: 'StatiCulator Web', v: 1, model: e.model }) === null), 'StatiCulator-Dateien: nicht als BeamSmith erkannt');

  // BeamSmith Web: .json mit { app: 'BeamSmith Web', v: 1, model, decimals, design }
  const bsFile = (supports, beam = {}) => ({
    app: 'BeamSmith Web', v: 1, model: { title: 'Aus BeamSmith', axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], beam, supports, loads: [{ kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }], pivot: 'B' }, decimals: 2, design: true,
  });
  const two = beamSmithFile(bsFile([{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }], { selfWeight: true, g: 0.3, profile: 'IPE 200' }));
  add(two && two.model && two.model.supports.length === 2 && two.model.loads.length === 1 && two.model.title === 'Aus BeamSmith', 'BeamSmith-Datei mit zwei Lagern wird übernommen');
  add(two && two.notes.join(',') === 'Eigengewicht g,Profil IPE 200', 'BeamSmith-Datei: Eigengewicht und Profil als Hinweis (nicht übernommen)');
  const three = beamSmithFile(bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 3 }, { type: 'rolle', x: 6 }]));
  add(three && !three.model && /3 Lagern.*BeamSmith Web öffnen/.test(three.message), 'BeamSmith-Datei mit drei Lagern: Meldung statt Unsinn');
  const clamped = beamSmithFile(bsFile([{ type: 'einspannung', x: 0 }, { type: 'rolle', x: 6 }]));
  add(clamped && !clamped.model && /Einspannung/.test(clamped.message), 'BeamSmith-Datei mit Einspannung: Meldung statt Unsinn');
  add(beamSmithFile({ app: 'BeamSmith Web', v: 1 }) === null && beamSmithFile({ app: 'BeamSmith Web', v: 1, model: [] }) === null, 'BeamSmith-Datei ohne Modell: nicht als BeamSmith erkannt');
  // fremdes Format (Feld „format“, z. B. das ältere BeamSmith-Format .bmxj, auch mit dem Modell unter web.model): abgelehnt
  const oldFile = { format: 'BeamSmithXojo', version: 1, length: 6, supports: [{ kind: 1, position: 0 }, { kind: 2, position: 6 }], loads: [], web: { app: 'BeamSmith Web', v: 1, model: bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 6 }]).model } };
  add(isForeignFormat(oldFile) && beamSmithFile(oldFile) === null, 'Datei in fremdem Format (z. B. .bmxj): abgelehnt statt Unsinn, nicht als BeamSmith-Datei übernommen');
  add(!isForeignFormat(bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 6 }])) && EXAMPLES.every((e) => !isForeignFormat({ app: 'StatiCulator Web', v: 1, model: e.model }) && !isForeignFormat(e.model)) && !isForeignFormat(null) && !isForeignFormat([]),
    'Eigene Dateien, BeamSmith-Dateien und Beispiele gelten nicht als fremdes Format');
  // eigene JSON-Datei: was beim Übernehmen wegfällt, steht in der Meldung (app.js sanitizeModel zählt es)
  const lost = droppedText({ supports: 1, values: 2, dirs: 1 });
  add(droppedText({}) === '' && droppedText(null) === '' && lost === '1 Lager, 2 Werte (keine Zahlen), 1 unbekannte Richtung (↓ angenommen)',
    `Datei gekürzt: „Nicht übernommen: ${lost}“`);
  add(droppedText({ loads: 3, points: 1, types: 2 }) === '3 Lasten, 1 Achspunkt, 2 unbekannte Lagerarten (Festlager angenommen)', 'Einzahl und Mehrzahl je Art');
  return checks;
}

// Foto-Import (js/photo-task.js): Antwort des Foto-Workers ohne Netz ins System übernehmen und nachrechnen
export function photoTaskChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-6;
  add(isPhotoTask({ axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }] }) && !isPhotoTask({ axis: [{ x: 0, z: 0 }] }) && !isPhotoTask({}) && !isPhotoTask(null),
    'Trägeraufgabe nur mit einer Achse aus mindestens zwei Punkten');
  // Kragarmträger mit Gleich- und Horizontallast, wie ihn der Worker liefert (worker/src/prompt.js, TASK_SCHEMA)
  const answer = {
    erkannt: true, title: '  Aufgabe 1 – Kragarm  ',
    axis: [{ x: 0, z: 0 }, { x: 8, z: 0 }],
    supports: [{ type: 'fest', x: 0, z: null }, { type: 'rolle', x: 6, z: null }],
    loads: [{ kind: 'q', name: 'q', dir: 'down', value: 5, value2: null, x1: 0, x2: 8 }, { kind: 'F', name: 'H', dir: 'left', value: 3, x: 8, z: null }],
    hinweise: [],
  };
  const { model, lost } = photoTaskModel(answer);
  add(model.title === 'Aufgabe 1 – Kragarm' && model.pivot === 'B' && model.axis === answer.axis && model.supports === answer.supports && model.loads === answer.loads && !lost.length,
    'Titel getrimmt, Achse, Lager und Lasten unverändert, Drehpunkt B');
  add(photoTaskModel({ ...answer, title: '' }).model.title === 'Aufgabe aus Foto', 'Ohne Titel: „Aufgabe aus Foto“');
  const named = { ...model, supports: model.supports.map((s, i) => ({ ...s, name: 'AB'[i] })) };
  const result = solve(named);
  // ΣM um A: B · 6 = 40 · 4 → B = 26.67 kN, A = 40 − 26.67 = 13.33 kN, A_x = 3 kN (gegen die Horizontallast)
  const byName = (name) => (result.ok ? result.reactions.find((r) => r.name === name) : {}) || {};
  add(result.ok && close(byName('B').Rz, 80 / 3) && close(byName('A').Rz, 40 / 3) && close(Math.abs(byName('A').Rx), 3),
    `Nachgerechnet: A_z = 13.33 kN, B_z = 26.67 kN, |A_x| = 3 kN${result.ok ? '' : ` (${result.error})`}`);
  return checks;
}
