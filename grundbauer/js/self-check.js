// „Eigene Lösung prüfen“ (Grundbauer Web): Ergebnisse aus der Handrechnung eintragen und mit der Rechnung der App
// vergleichen. Rückmeldung je Wert: stimmt, fast (Rundung), Vorzeichen falsch oder daneben.
// Muster: Fachwerker Web js/self-check.js (judgeValue unverändert). Die Logik (Ziele, Bewertung, Zusammenfassung)
// läuft ohne DOM (js/tests-ui.js); initSelfCheck/updateSelfCheck/clearSelfCheck verbinden sie mit der Seite.
// Ziele: E_ah, E_ph, Ruhedruck E_0 und Wasserdruck W (je mit Angriffstiefe), E_ph/E_ah; bei der Spundwand H′, L, T,
// M_max, A, W_erf und der hydraulische Grundbruch; bei der Stützmauer Kippen, Gleiten, Sohldruck und Setzung; bei der
// Böschung F je Verfahren (dazu die freie Gleitfläche und der eigene Kreis, wenn eingeschaltet) und θ; beim Fundament σ_f, R_N,d,
// E_d,max und die Setzung s.
import { parseNumber, fixed, escapeHtml } from '../shared/format.js';
import { keepEntries } from '../shared/self-check.js';
import { L } from './i18n.js';
import { sigmaCaseOf } from './verdict.js';

// Bewertung eines eingetragenen Werts: 'good' (stimmt), 'near' (fast – Rundung?), 'flip' (Betrag stimmt, Vorzeichen
// falsch) oder 'off' (daneben). Toleranzen an die Dezimalstellen gebunden (1 bzw. 3 Einheiten der letzten Stelle,
// relativ 0.5 % bzw. 2 %). Das Vorzeichen zuerst: Auch ein kleiner Wert mit falscher Richtung ist falsch, nicht „fast“.
export function judgeValue(entered, value, decimals = 2) {
  const diff = entered - value;
  const step = Math.pow(10, -decimals);
  const tol = Math.max(step, Math.abs(value) * 0.005);
  const near = Math.max(3 * step, Math.abs(value) * 0.02);
  if (Math.abs(value) >= step / 2 && entered * value < 0 && Math.abs(entered + value) <= near) return { state: 'flip', diff };
  if (Math.abs(diff) <= tol) return { state: 'good', diff };
  if (Math.abs(diff) <= near) return { state: 'near', diff };
  return { state: 'off', diff };
}

// Felder aus dem Ergebnis EP (Schema in docs/web/ARCHITEKTUR.md): je Seite die Resultierende und ihre Tiefe ab
// OK Gelände der aktiven Seite. label ist HTML (Indizes), group ordnet die Felder für die Überschriften.
// extra = { sheetPile, wall }: Ergebnisse von computeSheetPile bzw. computeWall (wie drawFigure/renderSolution)
export function selfCheckTargets(model, ep, extra = {}) {
  const list = [];
  // other = { value, text }: Wert eines anderen Falls, den die Eingabe treffen kann, mit der Erklärung dazu
  const add = (key, group, label, unit, value, other = null) => {
    if (Number.isFinite(value)) list.push({ key, group, label, unit, value, ...(other && Number.isFinite(other.value) ? { other } : {}) });
  };
  // Böschung (kein Erddruck): F je Verfahren aus computeSlope (docs/web/schema-boeschung.md)
  if (model && model.mode === 'slope') {
    const sl = extra && extra.slope;
    if (!sl || !sl.ok) return list;
    const inf = sl.infinite && sl.infinite.governing;
    // mit Bemessungswerten nach SIA 267 (sl.design) sind es F_d: Index d an jeder Sicherheit
    const di = sl.design ? ',d' : '';
    // F∞ der App rechnet mit Kohäsion; die Formel aus dem Unterricht (tan φ / tan β, ohne c) ist auch richtig (also)
    if (inf) {
      const F0 = Math.min(...sl.infinite.rows.flatMap((r) => (r.parts || [r]).map((p) => p.F))); // mit Bermen je Böschungsteil
      add('slInf', 'slope', `F<sub>∞${di}</sub> =`, '', inf.F);
      if (inf.counts === false && Number.isFinite(F0) && Number.isFinite(inf.F)) list[list.length - 1].also = { value: F0, text: L('✓ stimmt (ohne Kohäsion)', '✓ correct (without cohesion)') };
    }
    if (sl.wedge) {
      add('slTheta', 'slope', 'θ =', '°', sl.wedge.theta);
      add('slWedge', 'slope', `F<sub>${L('Keil', 'wedge')}${di}</sub> =`, '', sl.wedge.F);
    }
    if (sl.circle) add('slBishop', 'slope', `F<sub>${L('Kreis', 'circle')}${di}</sub> =`, '', sl.circle.F);
    // freie Gleitfläche nach Spencer (nur eingeschaltet und gefunden): F_Spencer als zusätzliches Ziel
    if (sl.free) add('slFree', 'slope', `F<sub>Spencer${di}</sub> =`, '', sl.free.F);
    // eigener Gleitkreis (nur eingeschaltet und gültig): F_eigen als zusätzliches Ziel
    if (sl.ownCircle && sl.ownCircle.valid) add('slOwn', 'slope', `F<sub>${L('eigen', 'own')}${di}</sub> =`, '', sl.ownCircle.F);
    return list;
  }
  // Fundament (kein Erddruck): σ_f, R_N,d, Höchstlast E_d,max und Setzung s aus computeFooting
  // (docs/web/schema-fundament.md); Kräfte beim Streifen je Meter
  if (model && model.mode === 'footing') {
    const ft = extra && extra.footing;
    if (!ft || !ft.ok) return list;
    const force = ft.strip ? 'kN/m' : 'kN';
    add('ftSigma', 'footing', 'σ<sub>f</sub> =', 'kN/m²', ft.sigmaF);
    add('ftR', 'footing', 'R<sub>N,d</sub> =', force, ft.R);
    if (ft.maxLoad) add('ftEmax', 'footing', 'E<sub>d,max</sub> =', force, ft.maxLoad.Ed);
    if (ft.settlement) add('ftS', 'footing', 's =', 'cm', ft.settlement.sCm);
    return list;
  }
  if (!model || !ep || !ep.ok) return [];
  // Spundwand nach Kap. 8: Der geschichtete Erddruck spielt dort keine Rolle, darum nur ihre eigenen Werte
  if (model.mode === 'sheetPile') {
    const calc = extra && extra.sheetPile;
    if (!calc) return list;
    // überholter Grundwasserfall: geprüft wird gegen die gültigen Werte (tieferer Fall), die auch der Kopf nennt. Wer mit dem
    // Fall der eingegebenen Tiefe richtig gerechnet hat, bekommt das gesagt statt nur „daneben“
    const outdated = calc.caseOutdated && calc.adopted;
    const sp = outdated ? { ...calc, ...calc.adopted } : calc;
    const old = (value) => (outdated ? { value, text: L(`✕ Wert für Fall ${calc.case}: T reicht nicht, tiefer gilt Fall ${calc.adopted.case}`, `✕ value for case ${calc.case}: T is not enough, deeper down case ${calc.adopted.case} applies`) } : null);
    add('spHf', 'sheet', 'H′ =', 'm', sp.Hfict);
    if (!sp.beam) add('spL', 'sheet', `L<sub>${L('erf', 'req')}</sub> =`, 'm', sp.L, old(calc.L));
    if (!sp.beam || sp.beam.foot !== 'none') add('spT', 'sheet', `T<sub>${L('erf', 'req')}</sub> =`, 'm', sp.Treq, old(calc.Treq));
    add('spM', 'sheet', 'M<sub>max</sub> =', 'kNm/m', sp.M, old(calc.M));
    if (sp.beam && Array.isArray(sp.beam.maxA)) sp.beam.maxA.forEach((a) => add(`spA${a.nr}`, 'sheet', `A<sub>${a.nr},max</sub> =`, 'kN/m', a.A));
    else if (sp.anchored) add('spA', 'sheet', 'A =', 'kN/m', sp.A, old(calc.A));
    if (sp.W) add('spW', 'sheet', `W<sub>${L('erf', 'req')}</sub> (S355) =`, 'cm³/m', sp.W.S355, old(calc.W && calc.W.S355));
    const hyd = sp.hydraulic;
    if (hyd && hyd.needed) {
      add('hydG', 'hydraulic', 'G′ =', 'kN/m²', hyd.Gp);
      add('hydF', 'hydraulic', 'F =', '', hyd.F);
    }
    return list;
  }
  const side = (data, key, sym, group) => {
    if (!data || !Number.isFinite(data.E)) return;
    list.push({ key: `${key}E`, group, label: `${sym} =`, unit: 'kN/m', value: data.E });
    if (Number.isFinite(data.z) && Math.abs(data.E) > 0) list.push({ key: `${key}z`, group, label: `z(${sym}) =`, unit: 'm', value: data.z });
  };
  side(ep.active, 'a', 'E<sub>ah</sub>', 'earth');
  side(ep.passive, 'p', 'E<sub>ph</sub>', 'earth');
  side(ep.atRest, 'r', 'E<sub>0h</sub>', 'earth');
  side(ep.water, 'w', 'W', 'water');
  if (ep.ratio && ep.mode !== 'wall' && model.mode !== 'wall' && Number.isFinite(ep.ratio.value)) list.push({ key: 'ratio', group: 'check', label: 'E<sub>ph</sub> / E<sub>ah</sub> =', unit: '', value: ep.ratio.value });
  // Schlüssel mit m… (Mauer): w… ist schon der Wasserdruck
  const wall = model.mode === 'wall' && extra ? extra.wall : null;
  if (wall) {
    const tip = wall.tipping;
    if (tip && Number.isFinite(tip.S)) add('mTip', 'wall', 'F<sub>K</sub> =', '', tip.S);
    const sl = wall.sliding;
    // mit Schubnocke zählt der kleinste F_G aus Sohle, tieferer und waagrechter Fuge (Entscheide 08. und 26.12.2026, sliding.governing)
    const joint = sl && (sl.governing === 'deep' ? sl.deep : sl.governing === 'level' ? sl.level : null);
    const jointGov = Boolean(joint && Number.isFinite(joint.F));
    if (sl && (jointGov || !sl.trivial)) add('mSlide', 'wall', 'F<sub>G</sub> =', '', jointGov ? joint.F : sl.F);
    const sp = wall.soilPressure;
    if (sp && sp.valid) {
      add('mE', 'wall', 'e =', 'm', sp.e);
      add('mSmax', 'wall', 'σ<sub>max</sub> =', 'kN/m²', sigmaCaseOf(sp).sigmaMax);
    }
    const set = wall.settlement;
    if (set && set.valid) add('mSet', 'wall', 's =', 'cm', set.sCm);
  }
  return list;
}

// Bewertung aller Felder: { verdicts: { key: { state, text, solution } }, filled, right, near }
// near: Werte mit „≈ fast“ – sie zählen als richtig, aber ohne Lob (summaryText)
// state: '' (leer/nicht geprüft), 'good', 'near', 'bad'
export function evaluateEntries(targets, values, { decimals = 2, checked = false, shown = false } = {}) {
  const d = Math.max(2, decimals);
  const verdicts = {};
  let filled = 0;
  let right = 0;
  let near = 0;
  for (const t of targets) {
    const unit = t.unit === '°' ? '°' : t.unit ? ` ${t.unit}` : ''; // „23.37°“ wie im Lösungsweg
    const solution = `${fixed(t.value, d)}${unit}`;
    const entered = parseNumber(values[t.key] ?? '');
    let text = '';
    let state = '';
    if (entered === null || !checked) {
      text = '';
    } else if (Number.isNaN(entered)) {
      text = L('keine Zahl', 'not a number');
      state = 'bad';
    } else {
      filled++;
      const { state: verdict, diff } = judgeValue(entered, t.value, d);
      if (verdict !== 'good' && t.other && judgeValue(entered, t.other.value, d).state === 'good') {
        text = t.other.text;
        state = 'bad';
      } else if (verdict !== 'good' && t.also && judgeValue(entered, t.also.value, d).state === 'good') {
        text = t.also.text;
        state = 'good';
        right++;
      } else if (verdict === 'flip') {
        text = L('✕ Betrag stimmt, Vorzeichen falsch', '✕ magnitude right, sign wrong');
        state = 'bad';
      } else if (verdict === 'good') {
        text = L('✓ stimmt', '✓ correct');
        state = 'good';
        right++;
      } else if (verdict === 'near') {
        text = L('≈ fast – Rundung?', '≈ close – rounding?');
        state = 'near';
        right++;
        near++;
      } else {
        text = L(`✕ daneben um ${diff > 0 ? '+' : '−'}${fixed(Math.abs(diff), d)}${unit}`, `✕ off by ${diff > 0 ? '+' : '−'}${fixed(Math.abs(diff), d)}${unit}`);
        state = 'bad';
      }
    }
    verdicts[t.key] = { state, text, solution: shown ? solution : '' };
  }
  return { verdicts, filled, right, near };
}

// Lob nur, wenn jeder Wert stimmt; „≈ fast“ (bis 2 % daneben) bekommt keins (wie shared/self-check.js, RE-6)
export function summaryText(filled, right, near = 0) {
  if (!filled) return '';
  if (right === filled && !near) return L(`${right} von ${filled} ${filled === 1 ? 'Wert stimmt' : 'Werten stimmen'} – sauber gerechnet!`, `${right} of ${filled} ${filled === 1 ? 'value is' : 'values are'} correct – well done!`);
  return L(`${right} von ${filled} ${filled === 1 ? 'Wert stimmt' : 'Werten stimmen'}.`, `${right} of ${filled} ${filled === 1 ? 'value is' : 'values are'} correct.`);
}

export function groupTitle(group) {
  if (group === 'water') return L('Wasserdruck', 'Water pressure');
  if (group === 'sheet') return L('Spundwand (Kap. 8)', 'Sheet pile wall (chapter 8)');
  if (group === 'hydraulic') return L('Hydraulischer Grundbruch', 'Hydraulic heave');
  if (group === 'wall') return L('Stützmauer: Kippen, Gleiten, Sohldruck, Setzung', 'Retaining wall: overturning, sliding, base pressure, settlement');
  if (group === 'check') return L('Nachweis', 'Check');
  if (group === 'slope') return L('Böschung: Sicherheit F je Verfahren', 'Slope: factor of safety F per method');
  if (group === 'footing') return L('Fundament: Grundbruch und Setzung', 'Footing: bearing capacity failure and settlement');
  return L('Erddruck (z ab Oberkante Gelände)', 'Earth pressure (z from ground level)');
}

// ---------------------------------------------------------------- Seite

const $ = (id) => document.getElementById(id);
let ctx = null; // { getModel, getResult, getDecimals, onCover }
let values = {}; // Eingaben je Feld (bleiben beim Neuzeichnen stehen)
let shown = false; // Lösung eingeblendet
let checked = false; // schon einmal geprüft: dann bei jeder Änderung neu bewerten
let lastKeys = '';

export function initSelfCheck(context) {
  ctx = context;
  const fields = $('selfCheckFields');
  fields.addEventListener('input', (event) => {
    const input = event.target.closest('input[data-key]');
    if (!input) return;
    values[input.dataset.key] = input.value;
    if (checked) evaluate();
  });
  fields.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.closest('input[data-key]')) {
      event.preventDefault();
      checked = true;
      evaluate();
    }
  });
  $('selfCheckRun').addEventListener('click', () => {
    checked = true;
    evaluate();
  });
  $('selfCheckShow').addEventListener('click', () => {
    shown = !shown;
    evaluate();
  });
  $('selfCheckClear').addEventListener('click', clearSelfCheck);
  $('selfCheck').addEventListener('toggle', syncCover);
}

// Solange das Feld offen und noch nicht geprüft ist (und die Lösung nicht gezeigt), ist die Lösung verdeckt:
// Lösungsweg, Ergebnistabellen und Ergebniskopf (Klasse sc-cover auf <html>; shared/app.css und css/grundbauer.css)
function syncCover() {
  const panel = $('selfCheck');
  const cover = !!panel && !panel.hidden && panel.open && !checked && !shown;
  const before = document.documentElement.classList.contains('sc-cover');
  document.documentElement.classList.toggle('sc-cover', cover);
  if (before !== cover && ctx && typeof ctx.onCover === 'function') ctx.onCover(cover);
  const summary = $('selfCheckSummary');
  const hints = [L('Die Lösung ist verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.', 'The solution is hidden until you check or choose “Show solution”.'), 'Die Lösung ist verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.', 'The solution is hidden until you check or choose “Show solution”.'];
  if (cover && !summary.textContent) summary.textContent = hints[0];
  else if (!cover && hints.includes(summary.textContent)) summary.textContent = '';
  return cover;
}

export const isCovered = () => typeof document !== 'undefined' && document.documentElement.classList.contains('sc-cover');

// andere Aufgabe geladen: Eingaben gehören nicht mehr dazu
export function clearSelfCheck() {
  values = {};
  shown = false;
  checked = false;
  if (ctx) updateSelfCheck(true);
}

function targets() {
  return selfCheckTargets(ctx.getModel(), ctx.getResult(), typeof ctx.getExtra === 'function' ? ctx.getExtra() : {});
}

export function updateSelfCheck(force = false) {
  if (!ctx) return;
  keepEntries(values); // beim Sprachwechsel behält eine Eingabe ihren Wert („1,500“ ist auf Deutsch 1.5, auf Englisch 1500)
  const list = targets();
  $('selfCheck').hidden = !list.length;
  const keys = list.map((t) => `${t.key}:${t.label}`).join('|');
  if (force || keys !== lastKeys) {
    lastKeys = keys;
    const row = (t) => `<label class="self-check-row"><span class="self-check-name">${t.label}</span>`
      + `<input type="text" inputmode="decimal" data-key="${t.key}" value="${escapeHtml(values[t.key] || '')}" placeholder="?" autocomplete="off" spellcheck="false">`
      + `<span class="self-check-unit">${t.unit}</span><span class="self-check-verdict" data-verdict="${t.key}"></span></label>`;
    $('selfCheckFields').innerHTML = list.map(row).join('');
  }
  evaluate(list);
}

function evaluate(list = targets()) {
  const { verdicts, filled, right, near } = evaluateEntries(list, values, { decimals: ctx.getDecimals(), checked, shown });
  const box = $('selfCheckFields');
  const cells = new Map([...box.querySelectorAll('[data-verdict]')].map((element) => [element.dataset.verdict, element]));
  const inputs = new Map([...box.querySelectorAll('input[data-key]')].map((element) => [element.dataset.key, element]));
  for (const t of list) {
    const cell = cells.get(t.key);
    const input = inputs.get(t.key);
    if (!cell || !input) continue;
    const v = verdicts[t.key];
    let html = escapeHtml(v.text);
    if (v.solution) html += `${html ? ' ' : ''}<span class="sc-solution">${escapeHtml(v.text ? L(`richtig: ${v.solution}`, `correct: ${v.solution}`) : v.solution)}</span>`;
    if (cell.__html !== html) {
      cell.__html = html;
      cell.innerHTML = html;
    }
    cell.className = `self-check-verdict${v.state ? ` ${v.state}` : ''}`;
    input.classList.toggle('sc-good', v.state === 'good' || v.state === 'near');
    input.classList.toggle('sc-bad', v.state === 'bad');
  }
  $('selfCheckShow').textContent = shown ? L('Lösung verbergen', 'Hide solution') : L('Lösung zeigen', 'Show solution');
  $('selfCheckSummary').textContent = checked ? summaryText(filled, right, near) : '';
  syncCover();
}
