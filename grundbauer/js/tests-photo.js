// Tests des Foto-Imports ohne Netz: Antworten im Format des Foto-Workers (Repo StatiCulator, worker/src/prompt.js,
// Auftrag „grundbauer“) gehen durch js/photo-task.js ins Modell. Die Antworten sind frei gewählte Aufgaben (keine
// Kursunterlagen); geprüft wird, dass jede Grösse am richtigen Ort landet, das Modell ohne Eingabefehler rechnet und
// der Hinweis nennt, was fehlt, ergänzt oder weggelassen wurde.
import { PHOTO_APP, PHOTO_MODES, isPhotoTask, photoTaskModel } from './photo-task.js';
import { sanitizeModel, inputIssues, emptyModel, wallSuggestion, suggestAnchors, isBeamWall } from './model.js';
import { computeSheetPile } from './sheet-pile.js';
import { newModel, modeAssumptions, setPath, slopeAngleOf } from './app.js';
import { setLanguage, lang } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= tol;

// Ausgangsmodell wie in app.js (photoBase): „Neu“ im Modus samt dessen Vorgaben
function base(mode) {
  const model = newModel({ ...emptyModel(), mode });
  for (const item of modeAssumptions(mode)) setPath(model, item.path, item.value);
  return model;
}

const answer = (aufgabe, parts = {}) => ({
  aufgabe, title: parts.title ?? '', layers: parts.layers ?? [], werte: parts.werte ?? [], optionen: parts.optionen ?? [],
  bermen: parts.bermen ?? [], nicht_uebertragen: parts.nicht_uebertragen ?? [], hinweise: parts.hinweise ?? [],
});
const layer = (seite, h, gamma, phi, c = 0, ME = 0) => ({ seite, h, gamma, phi, c, ME });
const w = (feld, wert) => ({ feld, wert });

function run(task) {
  const result = photoTaskModel(task, base);
  const model = sanitizeModel(result.model);
  return { ...result, model, issues: inputIssues(model, { coefFromTable: true }) };
}

// Ankerlagen der Spundwand (Feld anker, Worker seit 24.12.2026)
function anchorGroup() {
  const checks = [];
  const sheet = (anker, extra = {}) => run({ ...answer('spundwand', { layers: [layer('aktiv', 3, 19, 31), layer('aktiv', 4.5, 21, 36)], werte: [w('H', 7.5), w('q', 10)], optionen: [w('sheetPile.anchored', 'ja')], ...extra }), ...(anker ? { anker } : {}) });
  const two = sheet([1.5, 4.5]);
  checks.push(check(isBeamWall(two.model) && two.model.sheetPile.anchors.join() === '1.5,4.5' && !two.lost.length && !two.issues.length && two.given.includes('sheetPile.anchors'),
    `zwei Lagen 1.50 und 4.50 m: Durchlaufträger mit den Tiefen vom Blatt, nichts zu melden (${two.lost.join(' | ')})`));
  const result = computeSheetPile(two.model);
  checks.push(check(result.method === 'beam' && !result.errors.length && result.beam.anchors.length === 2, `zwei Lagen rechnen ohne Fehler (${result.errors.map((e) => e.code).join()})`));
  const mixed = sheet([4.5, 1.5], { optionen: [w('sheetPile.anchored', 'nein')] });
  checks.push(check(mixed.model.sheetPile.anchored && mixed.model.sheetPile.anchors.join() === '1.5,4.5', 'Lagen nach der Tiefe geordnet, die Liste zählt vor der Auswahl „nein“'));
  // älterer Worker ohne das Feld, unverankert: alles wie bisher
  const old = sheet(null);
  const free = sheet([], { optionen: [w('sheetPile.anchored', 'nein')] });
  checks.push(check(old.model.sheetPile.method === 'kap8' && old.model.sheetPile.anchored && !old.model.sheetPile.anchors.length && !free.model.sheetPile.anchored && free.model.sheetPile.method === 'kap8',
    'ohne das Feld (älterer Worker) bzw. mit leerer Liste: Kap. 8 bzw. unverankert wie bisher'));
  // ein Anker: Kap. 8 auf 0.2 · H = 1.50 m; woanders mit Hinweis, die Tiefe steht für „1 bis 5 Anker“ bereit
  const at = sheet([1.6]);
  const off = sheet([2.5]);
  const unknown = sheet([-1]);
  checks.push(check(at.model.sheetPile.method === 'kap8' && !at.lost.length && off.model.sheetPile.method === 'kap8' && off.model.sheetPile.anchors.join() === '2.5'
    && off.lost.length === 1 && off.lost[0].includes('2.5 m unter OK Gelände') && off.lost[0].includes('0.2 · H = 1.5 m'), `ein Anker bleibt bei Kap. 8; auf 2.50 m statt 1.50 m mit Hinweis (${off.lost.join(' | ')})`));
  checks.push(check(unknown.model.sheetPile.method === 'kap8' && unknown.model.sheetPile.anchored && !unknown.model.sheetPile.anchors.length && unknown.lost.length === 1 && unknown.lost[0].includes('0.2 · H = 1.5 m'), `ein Anker ohne Tiefe: Kap. 8 mit Hinweis, ohne erfundene Tiefe (${unknown.lost.join(' | ')})`));
  // fehlende Tiefen: verteilt und genannt, bekannte bleiben
  const none = sheet([-1, -1]);
  checks.push(check(none.model.sheetPile.anchors.join() === suggestAnchors(7.5, 2).join() && none.lost.length === 1 && none.lost[0].includes(suggestAnchors(7.5, 2).map((z, i) => `Anker ${i + 1}: ${z} m`).join(', ')) && !none.lost[0].includes('-1'),
    `beide Tiefen fehlen: Vorschlag der App, genannt (${none.lost.join(' | ')})`));
  const gap = sheet([1, -1, -1, 5.5]);
  const low = sheet([1.5, -1]);
  const top = sheet([-1, 4]);
  checks.push(check(gap.model.sheetPile.anchors.join() === '1,2.5,4,5.5' && gap.lost[0].includes('Anker 2: 2.5 m, Anker 3: 4 m') && !gap.lost[0].includes('Anker 1') && low.model.sheetPile.anchors.join() === '1.5,4.5' && top.model.sheetPile.anchors.join() === '2,4',
    `einzelne Tiefen fehlen: gleichmässig zwischen den Nachbarn, OK Gelände und Sohle (${gap.model.sheetPile.anchors.join(', ')})`));
  // mehr als 5 Lagen, Unsinn, andere Aufgabe
  const six = sheet([1, 2, 3, 4, 5, 6]);
  checks.push(check(six.model.sheetPile.anchors.join() === '1,2,3,4,5' && six.lost.some((t) => t.includes('6 Ankerlagen') && t.includes('nicht für die ganze Wand')), 'sechs Lagen: die obersten fünf, mit deutlichem Hinweis'));
  const sixOpen = sheet([1, -1, -1, -1, -1, -1]);
  const sixNone = sheet([-1, -1, -1, -1, -1, -1]);
  checks.push(check(sixOpen.model.sheetPile.anchors.length === 5 && near(sixOpen.model.sheetPile.anchors[1], 1 + 6.5 / 6, 0.06) && sixOpen.model.sheetPile.anchors[4] < 5.5 && sixNone.model.sheetPile.anchors.length === 5 && sixNone.model.sheetPile.anchors[4] < 5.5 && !sixNone.issues.length,
    `sechs Lagen mit fehlenden Tiefen: zuerst alle verteilt, dann die obersten fünf (${sixOpen.model.sheetPile.anchors.join(', ')})`));
  const deep = sheet([1.5, 9]);
  checks.push(check(deep.model.sheetPile.anchors.join() === '1.5,9' && computeSheetPile(deep.model).errors.some((e) => e.code === 'spAnchorBelowBase'), 'Lage unter der Sohle: bleibt stehen, die Rechnung meldet sie'));
  const junk = sheet(['x', null, 2, 5]);
  checks.push(check(junk.model.sheetPile.anchors.join() === '2,5' && sheet('1.5').model.sheetPile.method === 'kap8', 'keine Zahlen in der Liste: übergangen'));
  const other = run({ ...answer('erddruck', { layers: [layer('aktiv', 5, 19, 30)], werte: [w('H', 4)] }), anker: [1, 2.5] });
  checks.push(check(other.lost.length === 1 && other.lost[0].includes('2 Ankerlagen') && !other.model.sheetPile.anchored, `Erddruck mit Ankern: genannt, nicht übernommen (${other.lost.join(' | ')})`));
  return { title: 'Foto-Import: Ankerlagen der Spundwand', checks };
}

function mappingGroup() {
  const checks = [];
  checks.push(check(PHOTO_APP === 'grundbauer' && Object.keys(PHOTO_MODES).length === 6, 'Auftrag „grundbauer“ und sechs Aufgaben'));
  checks.push(check(isPhotoTask({ aufgabe: 'keine' }) && !isPhotoTask(null) && !isPhotoTask('x'),
    'jede Antwort geht an photoTaskModel (eigene Meldung statt „keine Trägeraufgabe“ des gemeinsamen Dialogs)'));

  // Erddruck mit Einbindung: aktive und passive Schichten, Neigungen, Wandreibung
  const ep = run(answer('erddruck', {
    title: 'Aufgabe 1 – Wand mit Einbindung',
    layers: [layer('aktiv', 3, 19, 30), layer('aktiv', 4, 20, 27.5, 5, 0), layer('passiv', 3, 20, 32.5)],
    werte: [w('H', 6), w('q', 10), w('gws', 4), w('beta', 15), w('alpha', -5), w('T', 2), w('betaP', -10), w('footing.b', 3)],
    optionen: [w('delta', '1/3'), w('footing.shape', 'rect')],
  }));
  const em = ep.model;
  checks.push(check(em.mode === 'earth' && em.title === 'Aufgabe 1 – Wand mit Einbindung' && em.H === 6 && em.q === 10 && em.gws === 4
    && em.beta === 15 && em.alpha === -5 && em.T === 2 && em.betaP === -10 && em.delta === '1/3',
  'Erddruck: Titel, H, q, GWS, β, α, T, β_p und δ/φ am richtigen Ort'));
  checks.push(check(em.layers.length === 3 && em.layers.filter((l) => l.side === 'active').length === 2 && em.layers[2].side === 'passive'
    && em.layers[1].c === 5 && em.layers[1].ME === null && em.layers.map((l) => l.id).join() === '0,1,2',
  'Erddruck: Schichten aktiv/passiv, c übernommen, M_E 0 → ohne'));
  checks.push(check(em.footing.b === emptyModel().footing.b && em.footing.shape === emptyModel().footing.shape,
    'Angaben einer anderen Aufgabe (Fundament) bleiben weg'));
  // Prüfrunde 10.12.2026: Fremdes bleibt weg, wird aber mit Wert genannt (vorher still verworfen)
  checks.push(check(!ep.issues.length && ep.lost.length === 1 && ep.lost[0].includes('Breite b = 3 m') && ep.lost[0].includes('Form = Rechteck') && ep.given.includes('delta') && ep.given.includes('alpha'),
    `Erddruck: ohne Eingabefehler, nur die fremden Angaben genannt (${ep.lost.join(' | ')}), δ/φ und α vom Foto${ep.issues.length ? ` – ${ep.issues.map((i) => i.code).join(', ')}` : ''}`));
  {
    // Ruhedruck: β, α, δ und c wirken nicht – genannt statt still verworfen
    const r0 = run(answer('ruhedruck', { layers: [layer('aktiv', 5, 19, 30, 10)], werte: [w('H', 3), w('beta', 15), w('alpha', 5)], optionen: [w('delta', '1/3')] }));
    const text = r0.lost.join(' | ');
    checks.push(check(r0.model.beta === 0 && text.includes('Geländeneigung β = 15°') && text.includes('Wandneigung α = 5°') && text.includes('Wandreibung δ/φ = 1/3') && text.includes('Ruhedruck nicht') && text.includes('Kohäsion c'),
      `Ruhedruck: β, α, δ und c im Hinweis genannt (${text})`));
    // Stützmauer: Nocke ohne Lage vorn bündig, genannt; β_p und p_Sohle kommen an
    const r1 = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 30)], werte: [w('H', 4), w('wall.hW', 400), w('wall.bL', 40), w('wall.keyT', 40), w('wall.keyB', 40), w('betaP', -10), w('pSole', 5)] }));
    checks.push(check(r1.model.wall.keyX === 40 && r1.lost.some((t) => t.includes('Schubnocke') && t.includes('40 cm')) && r1.model.betaP === -10 && r1.model.pSole === 5,
      `Stützmauer: Nocke ohne Lage bei x = b_L, genannt; β_p und p_Sohle übernommen (keyX ${r1.model.wall.keyX})`));
    // Prüfrunde 5, O1: Mauermasse in Metern → cm, genannt; ohne H gilt dann H = h_W = 4 m
    const r2 = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 30)], werte: [w('wall.hW', 4), w('wall.bW', 0.4), w('wall.bL', 0.6), w('wall.bR', 1.8), w('wall.hFM', 0.5)] }));
    checks.push(check(r2.model.wall.hW === 400 && r2.model.wall.bW === 40 && r2.model.wall.bR === 180 && r2.model.wall.hFM === 50 && r2.model.H === 4 && r2.lost.some((t) => t.includes('Metern') && t.includes('400 cm')),
      `Stützmauer: Masse in m erkannt und in cm umgerechnet (h_W ${r2.model.wall.hW}, H ${r2.model.H}; ${r2.lost.join(' | ')})`));
    const r3 = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 30)], werte: [w('H', 4), w('wall.hW', 400), w('wall.bW', 15), w('wall.keyT', 15), w('wall.keyB', 10)] }));
    const r4 = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 30)], werte: [w('H', 4), w('wall.keyT', 15), w('wall.keyB', 10)] }));
    checks.push(check(r3.model.wall.bW === 15 && r3.model.wall.keyT === 15 && r4.model.wall.keyT === 15 && !r3.lost.concat(r4.lost).some((t) => t.includes('Metern')),
      'Stützmauer: Masse in cm bleiben (b_W 15 cm mit h_W 400; Nocke 15 cm allein)'));
    // Prüfrunde 5, O2: φ = 0 ausserhalb des Fundaments → 0.1°, genannt; beim Fundament bleibt 0
    const s0 = run(answer('boeschung', { layers: [layer('aktiv', 10, 19, 0, 25)], werte: [w('H', 4), w('slope.angle', 30)] }));
    const f0 = run(answer('fundament', { layers: [layer('aktiv', 10, 19, 0, 25)], werte: [w('footing.b', 2), w('footing.t', 1), w('footing.VG', 300)] }));
    checks.push(check(s0.model.layers[0].phi === 0.1 && s0.lost.some((t) => t.includes('φ = 0') && t.includes('0.1°')) && !s0.issues.some((i) => i.field && i.field.includes('phi')) && f0.model.layers[0].phi === 0,
      `φ = 0: Böschung mit 0.1° und genannt, Fundament bleibt 0 (${s0.lost.join(' | ')})`));
  }

  // Ruhedruck: passive Schicht fällt weg und wird genannt
  const ar = run(answer('ruhedruck', { layers: [layer('aktiv', 3.5, 18, 28), layer('passiv', 1, 18, 28)], werte: [w('H', 3.2), w('q', 5)] }));
  checks.push(check(ar.model.mode === 'atRest' && ar.model.layers.length === 1 && ar.lost.some((t) => t.includes('passive Seite')) && !ar.issues.length,
    'Ruhedruck: Schicht vor der Wand weggelassen und im Hinweis genannt'));
  checks.push(check(ar.model.title === 'Aufgabe aus Foto', 'ohne Titel: „Aufgabe aus Foto“'));

  // Spundwand: verankert, grobkörnig, Kopfüberstand; ohne q die Vorgabe 10 kN/m² (Kap. 8) mit Hinweis, δ/φ = 1/3 aus dem Modus
  const sp = run(answer('spundwand', {
    layers: [layer('aktiv', 10, 19, 30)], werte: [w('H', 4.5), w('sheetPile.u', 0.5), w('T', 3)],
    optionen: [w('sheetPile.anchored', 'ja'), w('sheetPile.soil', 'coarse')],
  }));
  const sm = sp.model;
  checks.push(check(sm.mode === 'sheetPile' && sm.sheetPile.anchored === true && sm.sheetPile.soil === 'coarse' && sm.sheetPile.u === 0.5
    && sm.H === 4.5 && sm.T === 0 && sm.delta === '1/3' && sm.q === 10,
  'Spundwand: verankert, grobkörnig, u, H; T ist Ergebnis und bleibt weg; δ/φ = 1/3 aus dem Modus'));
  checks.push(check(sp.lost.some((t) => t.includes('Auflast q = 10 kN/m²')) && !sp.issues.length,
    'Spundwand ohne q: Vorgabe 10 kN/m² im Hinweis genannt'));
  const sp2 = run(answer('spundwand', { layers: [layer('aktiv', 10, 19, 30)], werte: [w('H', 4), w('q', 0)], optionen: [w('sheetPile.anchored', 'nein')] }));
  checks.push(check(sp2.model.q === 0 && sp2.model.sheetPile.anchored === false && !sp2.lost.length, 'Spundwand mit q = 0 vom Blatt: kein Hinweis'));

  // Stützmauer vollständig: konstante Wanddicke und gleich dickes Fundament aus wenigen Massen
  const wa = run(answer('stuetzmauer', {
    layers: [layer('aktiv', 6, 19, 32)],
    werte: [w('H', 4), w('wall.hW', 400), w('wall.bW', 40), w('wall.bL', 60), w('wall.bR', 180), w('wall.hFM', 50), w('wall.keyT', 30), w('wall.keyB', 40), w('wall.keyX', 50)],
    optionen: [w('qCategory', 'G'), w('delta', '2/3')],
  }));
  const ww = wa.model.wall;
  checks.push(check(wa.model.mode === 'wall' && ww.hW === 400 && ww.bW === 40 && ww.bWtop === 40 && ww.hFL === 50 && ww.hFR === 50 && ww.hFM === 50
    && ww.bL === 60 && ww.bR === 180 && ww.crown === 0 && ww.keyT === 30 && wa.model.qCategory === 'G' && !wa.lost.length && !wa.issues.length,
  'Stützmauer: Wand gleich dick (b_W oben = unten), Fundament gleich dick (h_FL = h_FR = h_FM), Nocke, Kategorie G – nichts zu melden'));
  // Stützmauer nur mit H: Masse aus dem Vorschlag, im Hinweis genannt
  const wb = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 32)], werte: [w('H', 3)] }));
  const sug = wallSuggestion(3);
  checks.push(check(['hW', 'bWtop', 'bW', 'bL', 'bR', 'hFL', 'hFM', 'hFR'].every((k) => wb.model.wall[k] === sug[k]) && wb.model.wall.crown === 0
    && wb.lost.some((t) => t.includes('aus dem Vorschlag zur Wandhöhe') && t.includes(`h_W = ${sug.hW} cm, b_Wo = ${sug.bWtop} cm`)),
  `Stützmauer nur mit H = 3 m: Masse aus dem Vorschlag (h_W ${sug.hW} cm …) und genannt`));
  // nur h_W: H = Wandhöhe
  const wc = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 32)], werte: [w('wall.hW', 350)] }));
  checks.push(check(wc.model.H === 3.5 && wc.lost.some((t) => t.includes('gleich der Wandhöhe')), 'Stützmauer ohne H: H = h_W / 100 mit Hinweis'));

  // Böschung: 1 : n in Grad, Berme mit eigener Neigung, SIA 267, Auflast mit Abstand
  const sl = run(answer('boeschung', {
    layers: [layer('aktiv', 3, 19, 30, 5), layer('passiv', 2, 19, 30)],
    werte: [w('H', 8), w('slope.n', 1.5), w('q', 20), w('slope.qDist', 2), w('gws', 3), w('wall.hW', 300)],
    optionen: [w('slope.water', 'level'), w('slope.method', 'sia267')],
    bermen: [{ z: 6, b: 1.5, neigung: 0, n: 0 }, { z: 4, b: 2, neigung: 0, n: 1.25 }],
  }));
  const ss = sl.model.slope;
  checks.push(check(sl.model.mode === 'slope' && near(ss.angle, slopeAngleOf(1.5)) && ss.method === 'sia267' && ss.water === 'level' && ss.qDist === 2
    && sl.model.q === 20 && sl.model.gws === 3 && sl.model.wall.hW === emptyModel().wall.hW,
  `Böschung: 1 : 1.5 → β = ${ss.angle}°, SIA 267, Auflast mit Abstand, GWS; Angabe der Stützmauer bleibt weg`));
  checks.push(check(ss.berms.length === 2 && ss.berms[0].z === 4 && near(ss.berms[0].angle, slopeAngleOf(1.25)) && ss.berms[1].z === 6 && ss.berms[1].angle === null,
    'Böschung: Bermen nach der Höhe geordnet, 1 : 1.25 → Grad, ohne Neigung „wie β“'));
  checks.push(check(sl.model.layers.length === 1 && sl.lost.some((t) => t.includes('passiven Seite') && !t.includes('Wand')) && !sl.issues.length,
    'Böschung: Schicht vor der Wand weggelassen und genannt, ohne Eingabefehler'));
  const sl4 = run(answer('boeschung', {
    layers: [layer('aktiv', 3, 19, 30, 5)], werte: [w('H', 12), w('slope.angle', 40)],
    bermen: [1, 2, 3, 4].map((i) => ({ z: i * 2.5, b: 1, neigung: 0, n: 0 })),
  }));
  checks.push(check(sl4.model.slope.berms.length === 3 && sl4.model.slope.angle === 40 && sl4.lost.some((t) => t.includes('3 Bermen')),
    'Böschung mit 4 Bermen: die untersten 3 übernommen und genannt'));
  // Koten auf dem Blatt (Worker seit 10.12.2026): Kote des Fusses → Koten-Eingabe, H und z bleiben über dem Fuss
  const slk = run(answer('boeschung', {
    layers: [layer('aktiv', 8, 20, 30, 5)], werte: [w('H', 6), w('slope.n', 1), w('slope.toeLevel', 399.12)],
    bermen: [{ z: 2.75, b: 2, neigung: 0, n: 0.7 }],
  }));
  const sk = slk.model.slope;
  checks.push(check(sk.heights === 'levels' && sk.toeLevel === 399.12 && slk.model.H === 6 && sk.berms.length === 1 && sk.berms[0].z === 2.75 && !slk.issues.length,
    'Böschung mit Koten: Kote des Fusses übernommen, Eingabe als Koten, H und Berme über dem Fuss, ohne Eingabefehler'));
  const slr = run(answer('boeschung', { layers: [layer('aktiv', 8, 20, 30, 5)], werte: [w('H', 6), w('slope.n', 1)] }));
  checks.push(check(slr.model.slope.heights === 'relative', 'Böschung ohne Kote: Höhen über dem Fuss wie bisher'));
  const sl0 = run(answer('boeschung', { layers: [layer('aktiv', 3, 19, 30, 5)], werte: [w('H', 5)] }));
  checks.push(check(sl0.lost.some((t) => t.includes('Neigung β = 33.7°')), 'Böschung ohne Neigung: Vorgabe 33.7° genannt'));

  // Fundament: Einzelfundament ohne Länge → quadratisch; Streifen aus fehlender Länge
  const ft = run(answer('fundament', {
    layers: [layer('aktiv', 2, 19, 32, 0, 40), layer('passiv', 1, 19, 32)],
    werte: [w('footing.b', 2), w('footing.t', 1.2), w('footing.VG', 800), w('footing.VQ', 200), w('footing.eb', 0.1), w('footing.zs', 4), w('H', 9)],
    optionen: [w('footing.shape', 'rect')],
  }));
  const ff = ft.model.footing;
  checks.push(check(ft.model.mode === 'footing' && ff.shape === 'rect' && ff.b === 2 && ff.l === 2 && ff.t === 1.2 && ff.VG === 800 && ff.VQ === 200
    && ff.eb === 0.1 && ff.zs === 4 && ft.model.H === emptyModel().H && ft.model.layers[0].ME === 40,
  'Fundament: b, t, V_G, V_Q, e_b, z_s, M_E; quadratisch ohne Länge; H gehört nicht zum Fundament'));
  checks.push(check(ft.lost.some((t) => t.includes('quadratisch')) && ft.lost.some((t) => t.includes('passiven Seite')) && !ft.issues.length,
    'Fundament: quadratisch und weggelassene Schicht genannt, ohne Eingabefehler'));
  const fs = run(answer('fundament', { layers: [layer('aktiv', 2, 19, 32)], werte: [w('footing.b', 1.2), w('footing.t', 0.8), w('footing.VQ', 50)] }));
  checks.push(check(fs.model.footing.shape === 'strip' && fs.model.footing.VG === 0 && fs.model.footing.VQ === 50 && !fs.lost.length,
    'Fundament ohne Form und Länge: Streifen; nur V_Q gegeben: V_G = 0 statt der Vorgabe 1000'));
  const fn = run(answer('fundament', { layers: [layer('aktiv', 2, 19, 32)], werte: [w('footing.b', 1.2)] }));
  checks.push(check(fn.model.footing.VG === 0 && fn.lost.some((t) => t.includes('Keine Last')) && fn.lost.some((t) => t.includes('Einbindetiefe t = 1 m')),
    'Fundament ohne Last und ohne t: Last 0 und Vorgabe t = 1 m genannt'));

  // keine Aufgabe: eigene Meldung mit den Hinweisen der KI
  let message = '';
  try {
    photoTaskModel(answer('keine', { hinweise: ['Auf dem Foto ist ein Fachwerk zu sehen.'] }), base);
  } catch (error) {
    message = error.message;
  }
  checks.push(check(message === 'Auf dem Foto wurde keine Grundbau-Aufgabe erkannt. Auf dem Foto ist ein Fachwerk zu sehen.',
    '„keine“: Meldung „keine Grundbau-Aufgabe erkannt“ samt Hinweis der KI'));
  let unknown = '';
  try {
    photoTaskModel({ aufgabe: 'fachwerk' });
  } catch (error) {
    unknown = error.message;
  }
  checks.push(check(unknown.startsWith('Auf dem Foto wurde keine Grundbau-Aufgabe erkannt.'), 'unbekannte Aufgabe ebenso'));

  // ohne Schichten, unbrauchbare Werte, Hinweise der KI im Abschnitt „nicht übertragen“
  const empty = run(answer('erddruck', {
    werte: [w('H', 5), w('beta', 'steil'), w('nichtDa', 3)], optionen: [w('delta', '1/2')],
    nicht_uebertragen: ['Linienlast 50 kN/m im Abstand 2 m'],
  }));
  checks.push(check(empty.model.layers.length === 0 && empty.model.beta === emptyModel().beta && empty.model.delta === emptyModel().delta
    && empty.lost[0] === 'Linienlast 50 kN/m im Abstand 2 m' && empty.lost.some((t) => t.includes('Keine Bodenschicht')),
  'ohne Schichten: Hinweis; unbrauchbare Zahl, unbekanntes Feld und unbekannte Auswahl bleiben weg; „nicht übertragen“ der KI zuerst'));
  // ohne Ausgangsmodell (Aufruf ohne base): leeres Modell im Modus
  const bare = photoTaskModel(answer('erddruck', { layers: [layer('aktiv', 3, 19, 30)], werte: [w('H', 3)] }));
  checks.push(check(bare.model.mode === 'earth' && bare.model.H === 3, 'ohne base: emptyModel im Modus'));
  return { title: 'Foto-Import: Antwort des Foto-Workers ins Modell (photo-task.js)', checks };
}

// Bodenart für den hydraulischen Grundbruch aus der Bodenklasse (Fund des Nutzers 28.12.2026: SM wurde „grobkörnig“)
function heaveGroup() {
  const checks = [];
  const soil = (seite, h, boden) => ({ ...layer(seite, h, 20, 31), boden });
  const sheet = (layers, option, gws = 2) => run(answer('spundwand', { layers, werte: [w('H', 5), w('q', 10), ...(gws === null ? [] : [w('gws', gws)])], optionen: [w('sheetPile.anchored', 'nein'), ...(option ? [w('sheetPile.soil', option)] : [])] }));
  const kind = (r) => r.model.sheetPile.soil;
  const note = (r) => r.lost.filter((t) => t.includes('hydraulischen Grundbruch'));
  const sm = sheet([soil('aktiv', 9, 'SM')], 'coarse');
  checks.push(check(kind(sm) === 'fine' && note(sm).length === 1 && note(sm)[0].includes('„feinkörnig“') && note(sm)[0].includes('(SM)') && sm.given.includes('sheetPile.soil') && !sm.issues.length,
    `SM (siltiger Sand) mit der Antwort „grobkörnig“: feinkörnig, mit Hinweis (${note(sm).join(' | ')})`));
  const heave = computeSheetPile(sm.model).hydraulic;
  checks.push(check(heave.Fmin === 1.78 && near(heave.treq, 1.78 * 10 * 3 / 10, 1e-6), `gerechnet mit F_min = 1.78: t_erf = 1.78 · 10 · 3 / 10 = 5.34 m (${heave.treq})`));
  const same = sheet([soil('aktiv', 9, 'SM')], 'fine');
  const none = sheet([soil('aktiv', 9, 'SM')]);
  const dry = sheet([soil('aktiv', 9, 'SM')], 'coarse', null);
  checks.push(check([same, none, dry].every((r) => kind(r) === 'fine' && !note(r).length), 'schon feinkörnig, ohne Antwort oder ohne Grundwasser: feinkörnig ohne Hinweis'));
  const kinds = { GW: 'coarse', GP: 'coarse', GM: 'fine', GC: 'fine', SM: 'fine', SC: 'fine', ML: 'fine', 'CL-ML': 'fine', CL: 'fine', CM: 'fine', CH: 'fine', MH: 'fine', SW: 'coarse', SP: 'coarse', '': 'coarse' };
  const wrong = Object.entries(kinds).filter(([key, want]) => kind(sheet([soil('aktiv', 9, key)], 'coarse')) !== want).map(([key]) => key || '–');
  checks.push(check(!wrong.length, `Antwort „grobkörnig“: bleibt bei sauberem Kies, bei Sand ohne Feinanteil und ohne Klasse, sonst feinkörnig (falsch: ${wrong.join(', ') || 'keine'})`));
  checks.push(check(kind(sheet([soil('aktiv', 9, 'GW')])) === 'coarse' && kind(sheet([soil('aktiv', 9, 'GW')], 'fine')) === 'fine' && kind(sheet([soil('aktiv', 9, 'SP')])) === 'fine' && kind(sheet([soil('aktiv', 9, '')])) === 'fine',
    'GW ohne Antwort: grobkörnig; eine Antwort „feinkörnig“ bleibt; SP oder keine Klasse ohne Antwort: Vorgabe feinkörnig'));
  // nur der Boden unter der Sohle (H = 5 m) zählt; vor der Wand angegebene Schichten gehen vor
  const above = sheet([soil('aktiv', 5, 'SM'), soil('aktiv', 6, 'GP')], 'coarse');
  const under = sheet([soil('aktiv', 3, 'GP'), soil('aktiv', 4, 'GP'), soil('aktiv', 3, 'SM / ML')], 'coarse');
  const front = sheet([soil('aktiv', 9, 'SM'), soil('passiv', 6, 'GW')], 'coarse');
  checks.push(check(kind(above) === 'coarse' && !note(above).length && kind(under) === 'fine' && note(under)[0].includes('ML') && kind(front) === 'coarse',
    'Silt über der Sohle zählt nicht, darunter schon; Schichten vor der Wand gehen vor'));
  const other = run(answer('stuetzmauer', { layers: [soil('aktiv', 6, 'SM')], werte: [w('H', 3), w('gws', 1)] }));
  checks.push(check(!other.lost.some((t) => t.includes('hydraulisch')), 'andere Aufgaben: nichts zum hydraulischen Grundbruch'));
  return { title: 'Foto-Import: Bodenart für den hydraulischen Grundbruch aus der Bodenklasse', checks };
}

function languageGroup() {
  const checks = [];
  const keep = lang();
  try {
    setLanguage('en', { store: false });
    const fn = run(answer('fundament', { layers: [layer('aktiv', 2, 19, 32), layer('passiv', 1, 19, 32)], werte: [w('footing.b', 1.2)], optionen: [w('footing.shape', 'rect')] }));
    const wb = run(answer('stuetzmauer', { layers: [layer('aktiv', 6, 19, 32)], werte: [w('H', 3)] }));
    const sheet = (anker) => run({ ...answer('spundwand', { layers: [layer('aktiv', 8, 19, 31)], werte: [w('H', 6), w('q', 10)] }), anker }).lost;
    const anchors = [sheet([3]), sheet([-1]), sheet([-1, -1]), sheet([1, 2, 3, 4, 5, 5.6]), run({ ...answer('erddruck', { layers: [layer('aktiv', 5, 19, 30)], werte: [w('H', 4)] }), anker: [1] }).lost];
    checks.push(check(anchors.every((lost) => lost.length === 1), `Englisch: je ein Hinweis zu den Ankern (${anchors.flat().join(' | ')})`));
    const heave = run(answer('spundwand', { layers: [{ ...layer('aktiv', 8, 19, 31), boden: 'SM' }], werte: [w('H', 4), w('q', 10), w('gws', 1)], optionen: [w('sheetPile.soil', 'coarse')] })).lost;
    checks.push(check(heave.length === 1 && heave[0].includes('fine-grained') && heave[0].includes('hydraulic heave'), `Englisch: Bodenart für den hydraulischen Grundbruch (${heave.join(' | ')})`));
    const texts = [...fn.lost, ...wb.lost, ...anchors.flat(), ...heave, fn.model.title];
    let message = '';
    try {
      photoTaskModel(answer('keine'));
    } catch (error) {
      message = error.message;
    }
    const german = [...texts, message].join(' ').match(/[äöüÄÖÜß]|\b(Ohne|Angabe|Vorgabe|Schicht|Länge|quadratisch|Masse|Keine|Anker|Ankerlagen|Sohle|unter)\b/);
    checks.push(check(!german && fn.model.title === 'Task from photo' && message === 'No geotechnical task was recognised in the photo.',
      `Englisch: Hinweise, Titel und Meldung ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Foto-Import: Hinweise auf Englisch', checks };
}

export function testGroups() {
  return [mappingGroup(), anchorGroup(), heaveGroup(), languageGroup()];
}
