// Tests Oberflächenlogik ohne DOM: Rückgängig, Ziehen (Bibliothek und «Zuletzt»: tests-library.js)
import { HistoryStack } from './history.js';
import { lengthFromDrag, angleFromDrag, nearestChoice } from './sketch.js';
import { applyLegLength, applyBendAngle } from './editor.js';
import { templateById, toSchenkel, defaultParams } from './shapes.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function eigenesCss() {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL('../css/eisenlister.css', import.meta.url), 'utf8');
  }
  return (await fetch('css/eisenlister.css', { cache: 'no-store' })).text();
}

export async function testGroups() {
  const checks = [];
  const h = new HistoryStack();
  h.reset('a');
  h.record('b', null, 1000);
  h.record('c', 'stk', 5000);
  h.record('d', 'stk', 6000); // gleiches Feld innert 4 s: ein Schritt
  checks.push({ ok: h.undo() === 'b' && h.undo() === 'a' && !h.canUndo, text: 'Rückgängig: Tippen im selben Feld wird ein Schritt' });
  checks.push({ ok: h.redo() === 'b' && h.redo() === 'd' && !h.canRedo, text: 'Wiederholen' });
  h.record('e', null, 20000);
  h.record('f', 'drag', 20100); // schnelles Ziehen: zusammengefasst
  h.record('g', 'drag', 20200);
  checks.push({ ok: h.undo() === 'd', text: 'Ziehen in kurzen Abständen ergibt einen Schritt' });

  checks.push({ ok: lengthFromDrag(1000, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 234, y: 50 }) === 1230, text: 'Länge ziehen: nur die Richtung des Schenkels zählt, auf 1 cm gerundet' });
  checks.push({ ok: lengthFromDrag(1000, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 234, y: 0 }, { step: 50 }) === 1250, text: 'mit Umschalt auf 5 cm' });
  checks.push({ ok: lengthFromDrag(100, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: -500, y: 0 }) === 10, text: 'nicht kürzer als 1 cm' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -100 }) === 90, text: 'Winkel: nach unten gezogen = +90° (Uhrzeigersinn)' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 100 }) === -90, text: 'nach oben = −90°' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: -48 }) === 30, text: 'rastet auf 15° ein (25.6° → 30°)' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: -48 }, { step: 1 }) === 26, text: 'mit Alt frei in 1°' });
  checks.push({ ok: angleFromDrag({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -100, y: 0.001 }) === 180, text: 'zurück = 180°, nie −180°' });
  checks.push({ ok: nearestChoice(150, [90, 135, 180]) === 135 && nearestChoice(170, [90, 135, 180]) === 180, text: 'Hakenwinkel: nächster erlaubter Wert' });

  const b = templateById('buegel135');
  const form = { vorlage: b.id, params: defaultParams(b), schenkel: toSchenkel(b, defaultParams(b)) };
  const f1 = applyLegLength(form, 3, 350);
  checks.push({ ok: f1.vorlage === 'buegel135' && f1.params.A === 350 && f1.schenkel[1].L === 350 && f1.schenkel[3].L === 350, text: 'Bügel: Breite ziehen ändert beide Breiten, Vorlage bleibt' });
  const f2 = applyBendAngle(form, 1, 60);
  checks.push({ ok: f2.vorlage === null && f2.schenkel[1].A === 60, text: 'fester Winkel gezogen: wird freie Form' });
  const k = templateById('kroepfung');
  const kf = { vorlage: k.id, params: defaultParams(k), schenkel: toSchenkel(k, defaultParams(k)) };
  const f3 = applyBendAngle(kf, 0, -30);
  checks.push({ ok: f3.vorlage === 'kroepfung' && f3.params.α === 30 && f3.schenkel[1].A === 30, text: 'Kröpfung: Winkel-Parameter folgt mit Vorzeichen' });
  const hk = templateById('haken1');
  const hf = { vorlage: hk.id, params: defaultParams(hk), schenkel: toSchenkel(hk, defaultParams(hk)) };
  checks.push({ ok: applyBendAngle(hf, 0, 150).params.α === 135, text: 'Endhaken: 150° → 135° (erlaubte Werte)' });

  const hook = templateById('buegel135');
  const hf2 = { vorlage: hook.id, params: { ...defaultParams(hook), H: 60 }, schenkel: toSchenkel(hook, { ...defaultParams(hook), H: 60 }) };
  const fixed = applyLegLength(hf2, 0, 100);
  checks.push({ ok: fixed.vorlage === 'buegel135' && fixed.schenkel[0].L === 100 && fixed.schenkel[5].L === 100, text: 'Doppelklick-Korrektur am Bügel: beide Haken auf das Mindestmass (gleicher Parameter H)' });

  // Schrift in eisenlister.css nie unter 11 px: Einheiten in Beschriftungen («cm», «°», «nur in diesem Browser» – Standard
  // «smaller» gäbe 10.4 px), Abzeichen «Matten» in der Listenübersicht, Taste «U» beim Ummass
  const css = await eigenesCss();
  const klein = [...css.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map((x) => Number(x[1])).filter((v) => v < 11);
  const regel = (sel) => { const i = css.indexOf(`\n${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  const px11 = (body) => /font(?:-size)?:[^;]*\b11px/.test(body);
  checks.push({ ok: klein.length === 0 && /max\(11px,/.test(regel('label small, th small')) && px11(regel('.lists-table .list-art')) && px11(regel('.sketch-roll kbd')), text: `CSS: Schrift überall mindestens 11 px – Einheiten in Beschriftungen und Tabellenköpfen, Abzeichen «Matten», Taste «U»${klein.length ? ` (kleiner: ${klein.join(', ')} px)` : ''}` });
  return [{ title: 'Oberflächenlogik', checks }];
}
