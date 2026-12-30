// Meldungen des Bereichs "sheet" (siehe messages.js): code: (params) => L('Deutsch', 'English')
// Spundwand Kap. 8, hydraulischer Grundbruch und Profilwahl. Alle Codes beginnen mit "sp".
// Die Texte vertragen fehlende Parameter (dann „–“), damit nie „undefined“ oder „NaN“ erscheint.
import { L } from './i18n.js';
import { addMessages } from './messages.js';
import { fixed } from '../shared/format.js';
import { verdictDigits, fixedUp, exactDigits, betweenText } from './verdict.js';

// Zahl für den Text: höchstens d Nachkommastellen, Minus als „−“, ∞ für unendlich, „–“ wenn keine Zahl (Eingaben)
const n = (value, d = 2) => {
  if (value === Infinity) return '∞';
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  return String(Number(value.toFixed(d))).replace('-', '−');
};
// Ergebnis (Tiefe, Länge) wie im Ergebniskopf und in der Karte: Nachkommastellen der Darstellung (o.decimals, sonst 2)
const r = (value, o = {}) => {
  if (value === Infinity) return '∞';
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  const d = o && Number.isInteger(o.decimals) ? Math.min(4, Math.max(0, o.decimals)) : 2;
  return fixed(value, d).replace('-', '−');
};
// Erddruckbeiwert wie im Lösungsweg: immer 3 Stellen
const k3 = (value) => r(value, { decimals: 3 });
// Sicherheit wie in der Karte: immer 2 Stellen („1.00“, nicht „1“)
const f2 = (value) => r(value, { decimals: 2 });
// Mindestmass aufgerundet (erforderliche Tiefe): die gezeigte Zahl reicht immer (Prüfrunde 10.12.2026)
const rUp = (value, o = {}) => {
  if (value === Infinity) return '∞';
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  const d = o && Number.isInteger(o.decimals) ? Math.min(4, Math.max(0, o.decimals)) : 2;
  return fixedUp(value, d).replace('-', '−');
};
// Eingegebene Tiefe, die nicht reicht: so viele Stellen, dass sie sichtbar unter der aufgerundeten liegt („3.4199“ statt „3.42“)
const under = (value, need, o = {}) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return n(value);
  let d = 3;
  while (d < 6 && !(Number(value.toFixed(d)) < Number(rUp(need, o)))) d += 1;
  return n(value, d);
};
// Zwei Zahlen für „a ist tiefer als b“: a aufgerundet, b gerundet; sähen sie gleich aus, stehen beide mit mehr Stellen da
const above = (a, b, o = {}) => {
  const d0 = o && Number.isInteger(o.decimals) ? Math.min(4, Math.max(0, o.decimals)) : 2;
  if (![a, b].every((v) => typeof v === 'number' && Number.isFinite(v))) return [rUp(a, o), r(b, o)];
  for (let d = d0; d < 6; d++) if (Number(fixedUp(a, d)) > Number(fixed(b, d))) return [fixedUp(a, d), fixed(b, d)];
  return [fixedUp(a, 6), fixed(b, 6)];
};
// Zwei Zahlen für „a ist nicht länger als b“: a als Mindestmass aufgerundet, b gerundet; passen die gezeigten Zahlen
// nicht zum Satz (a knapp unter b), stehen beide mit mehr Stellen da
const notAbove = (a, b, o = {}) => {
  const ta = rUp(a, o);
  const tb = r(b, o);
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return [ta, tb];
  const d0 = o && Number.isInteger(o.decimals) ? Math.min(4, Math.max(0, o.decimals)) : 2;
  if (Number(fixedUp(a, d0)) <= Number(fixed(b, d0))) return [ta, tb];
  for (let d = d0 + 1; d < 6; d++) if (Number(fixed(a, d)) <= Number(fixed(b, d))) return [fixed(a, d).replace('-', '−'), fixed(b, d).replace('-', '−')];
  return [fixed(a, 6).replace('-', '−'), fixed(b, 6).replace('-', '−')];
};
// „a ist kleiner als limit“: a aufgerundet wie überall, mit so vielen Stellen, dass die gezeigte Zahl auch kleiner ist
const rUnder = (a, limit, o = {}) => {
  if (typeof a !== 'number' || !Number.isFinite(a)) return '–';
  const d0 = o && Number.isInteger(o.decimals) ? Math.min(4, Math.max(0, o.decimals)) : 2;
  for (let d = d0; d < 6; d++) if (Number(fixedUp(a, d)) < limit) return fixedUp(a, d);
  return fixed(a, 6);
};
// Zwei stimmige Einbindetiefen nach Kap. 8 (sheet-pile.js twoDepths)
const twoText = (p, o) => L(
  `Nach Kap. 8 stimmen hier zwei Einbindetiefen: ${rUp(p.T1, o)} m mit Fall 1 (Wandfuss über dem Grundwasser) und ${rUp(p.T2, o)} m mit Fall 2 (Wandfuss im Grundwasser). Gerechnet ist der Fall der eingegebenen Tiefe, sicherer ist die grössere.`,
  `By chapter 8 two embedment depths are consistent here: ${rUp(p.T1, o)} m with case 1 (toe above the groundwater) and ${rUp(p.T2, o)} m with case 2 (toe in the groundwater). The case of the entered depth is calculated, the larger depth is safer.`);
// F_min mit seinen eigenen Stellen (1.78, 1.781), mindestens 2 – wie Karte und Lösungsweg
const fMin = (value) => (typeof value === 'number' && Number.isFinite(value) ? fixed(value, exactDigits(value)).replace('-', '−') : f2(value));
const s = (value) => (value === null || value === undefined || value === '' ? '–' : String(value));
// F unter F_min: so viele Stellen, dass die Zahl sichtbar kleiner ist (keine „F = 1.78 < F_min = 1.78“)
const fBelow = (F, Fmin) => (typeof F === 'number' && Number.isFinite(F) && typeof Fmin === 'number' && Number.isFinite(Fmin)
  ? fixed(F, verdictDigits(F, Fmin, false, 2, 'ge', 'exact')).replace('-', '−') : f2(F));

const GREEK = { alpha: 'α', beta: 'β', delta: 'δ' };
const coefList = (names, fallback = ['alpha', 'beta']) => {
  const list = (Array.isArray(names) && names.length ? names : fallback).map((name) => GREEK[name] || String(name));
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} ${L('und', 'and')} ${list[list.length - 1]}`;
};

const sideText = (side) => (side === 'passive' ? L('passive Seite', 'passive side') : L('aktive Seite', 'active side'));
const layerText = (p) => `${L('Schicht', 'Layer')} ${s(p.layer)} (${sideText(p.side)})`;

const VALUE_NAMES = {
  H: () => L('Wandhöhe H', 'wall height H'),
  T: () => L('Einbindetiefe T', 'embedment depth T'),
  gws: () => L('Grundwasserspiegel', 'groundwater level'),
  q: () => L('Auflast q', 'surcharge q'),
  u: () => L('Kopfüberstand u', 'head projection u'),
  gammaG: () => L('Teilsicherheitsbeiwert γ_G', 'partial factor γ_G'),
};
const valueName = (name) => (VALUE_NAMES[name] ? VALUE_NAMES[name]() : s(name));

// „Anker 2 und 3“, „Bauzustand 1 und 2“
const listOf = (value) => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).map(String);
const count = (value) => listOf(value).length;
const joined = (value) => { const all = listOf(value); return all.length < 2 ? all[0] || '–' : `${all.slice(0, -1).join(', ')} ${L('und', 'and')} ${all[all.length - 1]}`; };
const anchorNames = (value) => `${L('Anker', count(value) > 1 ? 'Anchors' : 'Anchor')} ${joined(value)}`;
const stageNames = (value) => `${L(count(value) > 1 ? 'den Bauzuständen' : 'Bauzustand', count(value) > 1 ? 'stages' : 'stage')} ${joined(value)}`;

// ohne Fussauflager gibt es nur den Endzustand
const inStages = (p) => (p.free ? L('im Endzustand', 'in the final stage') : `in ${stageNames(p.stages)}`);

const ANGLE_NAMES = { alpha: 'α', beta: 'β', alphaP: 'α_p', betaP: 'β_p' };

// Situation der Beiwerte aus dem Schlüssel 'unverankert|Fall 3|phi 30' (sheet-pile.js coefSituationKey)
export function situationText(key) {
  const parts = typeof key === 'string' ? key.split('|') : [];
  if (parts.length !== 3) return '–';
  const anchored = parts[0] === 'verankert';
  const kase = parts[1].replace(/^Fall\s*/, '');
  const phi = parts[2].replace(/^phi\s*/, '');
  return `${anchored ? L('einfach verankert', 'single-anchored') : L('unverankert', 'cantilever')}, ${L('Fall', 'case')} ${kase}, ${/\d/.test(phi) ? `φ = ${phi}°` : L('φ fehlt', 'φ missing')}`;
}

// Regel des Grundwasserfalls (sheet-pile.js sheetPileCase)
const caseRule = (kase) => ({
  1: () => L('GWS > H + T oder kein GWS', 'GWL > H + T or no GWL'),
  2: () => L('H ≤ GWS ≤ H + T', 'H ≤ GWL ≤ H + T'),
  3: () => L('H/2 ≤ GWS < H', 'H/2 ≤ GWL < H'),
  4: () => L('GWS < H/2', 'GWL < H/2'),
}[kase] || (() => '–'))();

const anchoredText = (anchored) => (anchored ? L('einfach verankerte', 'single-anchored') : L('unverankerte', 'cantilever'));

const REASONS = {
  spLayered: () => L('anderer Boden', 'different soil'),
  spCohesion: () => L('Kohäsion', 'cohesion'),
  spProfileGap: () => L('Schichten reichen nicht so tief', 'layers do not reach that deep'),
};

export const MESSAGES = {
  // ---------- Eingaben ----------
  spValueInvalid: (p) => L(`Ungültiger Wert für ${valueName(p.name)}.`, `Invalid value for ${valueName(p.name)}.`),
  spNoLayers: () => L('Keine Bodenschicht auf der aktiven Seite – die Spundwand kann nicht bemessen werden.', 'No soil layer on the active side – the sheet pile cannot be designed.'),
  spLayerInvalid: (p) => L(`${layerText(p)}: Höhe, Wichte, Reibungswinkel oder Kohäsion fehlt oder ist ungültig.`, `${layerText(p)}: height, unit weight, friction angle or cohesion is missing or invalid.`),
  spAnglesNotZero: (p) => L(
    `Die Spundwand nach Kap. 8 gilt für eine senkrechte Wand und waagrechtes Gelände. Bitte auf 0 setzen: ${Array.isArray(p.names) && p.names.length ? p.names.map((k) => ANGLE_NAMES[k] || k).join(', ') : 'α, β'}.`,
    `The sheet-pile method of chapter 8 assumes a vertical wall and horizontal ground. Please set to 0: ${Array.isArray(p.names) && p.names.length ? p.names.map((k) => ANGLE_NAMES[k] || k).join(', ') : 'α, β'}.`),
  // ---------- Mehrfach verankert (anchored-wall.js) ----------
  spAnchorCount: (p) => L(`Die Wand braucht 1 bis ${s(p.max)} Ankerlagen.`, `The wall needs 1 to ${s(p.max)} anchor levels.`),
  spAnchorInvalid: (p) => L(`Tiefe von Anker ${s(p.nr)} fehlt oder ist ungültig.`, `The depth of anchor ${s(p.nr)} is missing or invalid.`),
  spAnchorBelowBase: (p) => L(
    `Anker ${s(p.nr)} liegt auf ${n(p.z)} m: Er muss mindestens ${n(p.min)} m über der Baugrubensohle (H = ${n(p.H)} m) sitzen.`,
    `Anchor ${s(p.nr)} is at ${n(p.z)} m: it must sit at least ${n(p.min)} m above the excavation level (H = ${n(p.H)} m).`),
  spAnchorOrder: (p) => L(
    `Anker ${s(p.nr)} (${n(p.z)} m) muss mindestens ${n(p.min)} m unter Anker ${n(p.nr - 1)} (${n(p.above)} m) liegen. Die Lagen von oben nach unten eingeben.`,
    `Anchor ${s(p.nr)} (${n(p.z)} m) must be at least ${n(p.min)} m below anchor ${n(p.nr - 1)} (${n(p.above)} m). Enter the levels from top to bottom.`),
  spAnchorAngles: (p) => L(
    `Die mehrfach verankerte Wand gilt für eine senkrechte Wand und waagrechtes Gelände. Bitte auf 0 setzen: ${Array.isArray(p.names) && p.names.length ? p.names.map((k) => ANGLE_NAMES[k] || k).join(', ') : 'α, β'}.`,
    `The multi-anchored wall assumes a vertical wall and horizontal ground. Please set to 0: ${Array.isArray(p.names) && p.names.length ? p.names.map((k) => ANGLE_NAMES[k] || k).join(', ') : 'α, β'}.`),
  spAnchorNoPressure: () => L(
    'Mit dieser Kohäsion gibt es rechnerisch keinen Erddruck auf die Wand. Daraus lässt sich keine Baugrube bemessen: „Mindesterddruck“ einschalten oder c kleiner ansetzen.',
    'With this cohesion there is no calculated earth pressure on the wall. An excavation cannot be designed from that: switch on “Minimum earth pressure” or use a smaller c.'),
  spAnchorNoZero: () => L(
    'Der Boden unter der Sohle ist zu weich für das Fussauflager: Der Erdwiderstand kommt nirgends sicher über den Druck von hinten hinaus. Boden und Grundwasser prüfen; das gehört in die Hände einer Fachperson.',
    'The soil below the base is too soft for the toe support: nowhere does the passive resistance safely exceed the pressure from behind. Check soil and groundwater; this is a case for a specialist.'),
  spAnchorSoilShort: (p, o) => L(
    `Die massgebende Einbindetiefe reicht bis ${above(p.depth, p.covered, o)[0]} m unter Gelände, der eingegebene Boden${p.side === 'behind' ? ' hinter der Wand' : p.side === 'front' ? ' vor der Wand' : ''} aber nur bis ${above(p.depth, p.covered, o)[1]} m. Die unterste Schicht${p.side ? ' dort' : ''} verlängern oder „Unterste Schicht fortsetzen“ einschalten.`,
    `The governing embedment depth reaches ${above(p.depth, p.covered, o)[0]} m below ground, but the soil entered${p.side === 'behind' ? ' behind the wall' : p.side === 'front' ? ' in front of the wall' : ''} only reaches ${above(p.depth, p.covered, o)[1]} m. Extend the lowest layer${p.side ? ' there' : ''} or switch on “Continue the lowest layer”.`),
  spAnchorPreDig: (p, o) => L(
    `Beim Voraushub auf ${r(p.h, o)} m steht die Wand ohne Anker nicht: Der Boden darunter hält sie nicht. Den obersten Anker höher setzen oder weniger tief vorausheben.`,
    `With the initial excavation to ${r(p.h, o)} m the wall does not stand without an anchor: the soil below does not hold it. Place the top anchor higher or excavate less at first.`),
  spAnchorNoSupport: (p, o) => (p.short
    ? L('Der eingegebene Boden reicht nicht so tief, wie die Wand im Boden Halt braucht. Die unterste Schicht verlängern oder „Unterste Schicht fortsetzen“ einschalten.',
      'The soil entered does not reach as deep as the wall needs support in the ground. Extend the lowest layer or switch on “Continue the lowest layer”.')
    : p.stage === 0
      ? L(`Beim Voraushub steht die Wand ohne Anker nicht: Der Boden hält sie auch ${r(p.depth, { ...o, decimals: 0 })} m unter der Sohle nicht. Den obersten Anker höher setzen oder weniger tief vorausheben; sonst eine Fachperson beiziehen.`,
        `During the initial excavation the wall does not stand without an anchor: the soil does not hold it even ${r(p.depth, { ...o, decimals: 0 })} m below the base. Place the top anchor higher or excavate less at first; otherwise consult a specialist.`)
      : L(`Der Boden unter der Sohle hält das Fussauflager auch in ${r(p.depth, { ...o, decimals: 0 })} m Tiefe nicht. Einen Anker tiefer setzen${p.water === false ? '' : ' oder das Grundwasser absenken'}; sonst eine Fachperson beiziehen.`,
        `The soil below the base does not hold the toe support even at a depth of ${r(p.depth, { ...o, decimals: 0 })} m. Place an anchor lower${p.water === false ? '' : ' or lower the groundwater'}; otherwise consult a specialist.`)),
  // fallen die Anker nicht in denselben Bauzuständen aus, steht bei jedem, in welchen („Anker 1 (Bauzustand 2) und …“)
  spAnchorSlack: (p) => {
    const each = !p.free && Array.isArray(p.each) && new Set(p.each.map((e) => listOf(e.stages).join())).size > 1 ? p.each : null;
    const own = (e) => `${L('Anker', 'Anchor')} ${s(e.nr)} (${L(count(e.stages) > 1 ? 'Bauzustände' : 'Bauzustand', count(e.stages) > 1 ? 'stages' : 'stage')} ${joined(e.stages)})`;
    return L(
      `${each ? joined(each.map(own)) : anchorNames(p.nr)} ${count(p.nr) > 1 ? 'bekommen' : 'bekommt'} ${each ? '' : `${inStages(p)} `}rechnerisch Druck. Ein Anker kann nur ziehen, darum trägt er dort nicht mit. ${count(p.nr) > 1 ? 'Ihre Lagen prüfen' : 'Seine Lage prüfen'}.`,
      `${each ? joined(each.map(own)) : anchorNames(p.nr)} ${count(p.nr) > 1 ? 'are' : 'is'} calculated to be in compression${each ? '' : ` ${inStages(p)}`}. An anchor can only pull, so it does not carry load there. ${count(p.nr) > 1 ? 'Check their levels' : 'Check its level'}.`);
  },
  spAnchorFootPull: (p) => L(
    `In ${stageNames(p.stages)} drückt die Wand am Fuss nicht gegen den Boden davor (Fusskraft B negativ): Der unterste tragende Anker bekommt rechnerisch zu viel Kraft. Ihn höher setzen oder die Lagen besser verteilen.`,
    `In ${stageNames(p.stages)} the wall does not press against the soil in front at the toe (toe force B negative): the lowest anchor carrying load is calculated to take too much force. Place it higher or spread the levels better.`),
  // behind/front: Kohäsion hinter bzw. vor der Wand; less: sie hält auch den Fuss im massgebenden Zustand (Rechenprüfung 26.12.2026)
  spAnchorCohesion: (p, o) => {
    const front = !p.free && p.front !== false;
    const both = front && p.behind !== false;
    const less = front && p.less !== false;
    const care = ['Bei einer offenen Baugrube nur ansetzen, wenn sie nachgewiesen ist und erhalten bleibt.', 'For an open excavation only use it if it is proven and lasts.'];
    // little: E_ah unter 10 % des Werts ohne Kohäsion (Entscheid 26.12.2026)
    if (p.little) return L(`Kohäsion trägt hier fast alles: Der Erddruck bis zur Sohle ist nur noch E_ah = ${r(p.little.E, o)} statt ${r(p.little.E0, o)} kN/m ohne Kohäsion. Ankerkräfte${p.free ? '' : ', Einbindetiefe'} und Moment können darum viel zu klein sein: „Mindesterddruck“ einschalten. Kohäsion bei einer offenen Baugrube nur ansetzen, wenn sie nachgewiesen ist und erhalten bleibt.`,
      `Cohesion carries almost everything here: the earth pressure down to the base is only E_ah = ${r(p.little.E, o)} instead of ${r(p.little.E0, o)} kN/m without cohesion. Anchor forces${p.free ? '' : ', embedment'} and moment can therefore be far too small: switch on “Minimum earth pressure”. For an open excavation only use cohesion if it is proven and lasts.`);
    if (p.raised) return L(`Mit Kohäsion gilt hinter der Wand der Mindesterddruck (φ = 40°). Ab φ = 40° ist er nicht kleiner als der Druck ohne Kohäsion.${front ? ' Vor der Wand erhöht sie den Erdwiderstand.' : ''} ${care[0]}`,
      `With cohesion the minimum earth pressure (φ = 40°) applies behind the wall. For φ of 40° or more it is not smaller than the pressure without cohesion.${front ? ' In front of the wall cohesion raises the passive resistance.' : ''} ${care[1]}`);
    if (p.mixed) return L(`Kohäsion senkt den Erddruck nur in Schichten mit φ unter 40°. Sonst gilt der Mindesterddruck (φ = 40°), und der ist dort nicht kleiner als der Druck ohne Kohäsion.${front ? ' Vor der Wand erhöht sie den Erdwiderstand.' : ''} ${care[0]}`,
      `Cohesion lowers the earth pressure only in layers with φ below 40°. Otherwise the minimum earth pressure (φ = 40°) applies, and there it is not smaller than the pressure without cohesion.${front ? ' In front of the wall cohesion raises the passive resistance.' : ''} ${care[1]}`);
    return L(
      `Kohäsion ${both || !front ? 'senkt den Erddruck' : ''}${both ? ' und ' : ''}${front ? 'erhöht den Erdwiderstand' : ''}${less ? ', darum genügt rechnerisch meist eine kleinere Einbindetiefe' : ''}. Bei einer offenen Baugrube nur ansetzen, wenn sie nachgewiesen ist und erhalten bleibt.`,
      `Cohesion ${both || !front ? 'lowers the earth pressure' : ''}${both ? ' and ' : ''}${front ? 'raises the passive resistance' : ''}${less ? ', so a smaller embedment is usually enough by calculation' : ''}. For an open excavation only use it if it is proven and lasts.`);
  },
  // T nur nennen, wenn es sich in der Anzeige unterscheidet (der Voraushub kann bei beiden Auflagern massgebend sein)
  spAnchorSole: (p, o, sameT = Number.isFinite(p.Tsole) && rUp(p.T, o) === rUp(p.Tsole, o)) => L(
    `Das Fussauflager in der Sohle gilt nur, wenn der Boden darunter fest ist. Mit dem Auflager im Lastnullpunkt wären es A_max = ${r(p.A, o)} kN/m, M_max = ${r(p.M, o)} kNm/m${Number.isFinite(p.T) && !sameT ? ` und T_erf = ${rUp(p.T, o)} m${Number.isFinite(p.Tsole) ? ` statt ${rUp(p.Tsole, o)} m` : ''}` : ''}.`,
    `The toe support at the base only applies if the soil below it is firm. With the support at the point of zero load it would be A_max = ${r(p.A, o)} kN/m, M_max = ${r(p.M, o)} kNm/m${Number.isFinite(p.T) && !sameT ? ` and T_req = ${rUp(p.T, o)} m${Number.isFinite(p.Tsole) ? ` instead of ${rUp(p.Tsole, o)} m` : ''}` : ''}.`),
  // ohne Fussauflager (Entscheid des Nutzers 25.12.2026: nur der Endzustand, mit diesem Hinweis)
  spAnchorFree: () => L(
    'Ohne Auflager im Boden braucht die Wand mindestens zwei Lagen. Eine Lage dazunehmen oder unter „Annahmen der Vorbemessung“ ein Fussauflager wählen.',
    'Without a support in the ground the wall needs at least two levels. Add a level or choose a toe support under “Assumptions of the preliminary design”.'),
  spAnchorFreeTip: (p) => L(
    `Ohne Auflager im Boden kippt die Wand: Die Last greift ${p.below ? 'unter der untersten' : 'über der obersten'} Lage an. Die ${p.below ? 'unterste Lage tiefer' : 'oberste Lage höher'} setzen oder unter „Annahmen der Vorbemessung“ ein Fussauflager wählen.`,
    `Without a support in the ground the wall tips over: the load acts ${p.below ? 'below the lowest' : 'above the top'} level. Place the ${p.below ? 'lowest level lower' : 'top level higher'} or choose a toe support under “Assumptions of the preliminary design”.`),
  spAnchorFreeOnly: (p) => L(
    `Gerechnet ist nur der Endzustand: Alle Lagen sitzen, der Boden unter der Sohle stützt die Wand nicht. Die Bauzustände davor sind nicht nachgewiesen und können grössere Werte geben.${p.water ? ' Das Grundwasser steht über der Sohle: Wegen des hydraulischen Grundbruchs muss die Wand tiefer reichen. Der Druck auf dieses Stück ist nicht angesetzt, Ankerkräfte und Moment können darum zu klein sein.' : ''}`,
    `Only the final stage is calculated: all levels are installed, the soil below the base does not support the wall. The stages before are not checked and can give larger values.${p.water ? ' The groundwater is above the base: because of hydraulic heave the wall must reach deeper. The pressure on that part is not included, so anchor forces and moment can be too small.' : ''}`),
  spAnchorDigHigh: (p, o) => L(
    `Der Voraushub von ${r(p.h, o)} m ohne Anker ist gross: Unverankerte Spundwände eignen sich nur bis etwa ${n(p.max, 0)} m. Den obersten Anker höher setzen.`,
    `The initial excavation of ${r(p.h, o)} m without an anchor is large: cantilever sheet piles only suit up to about ${n(p.max, 0)} m. Place the top anchor higher.`),
  // z: Tiefen aller genannten Bauzustände; gerundet gleiche nur einmal
  spAnchorThin: (p, o, z = joined([...new Set([].concat(p.z).sort((a, b) => a - b).map((value) => r(value, o)))])) => L(
    `In ${stageNames(p.stages)} stützt sich die Wand auf eine feste Lage, unter der der Boden in ${z} m Tiefe wieder weicher wird. Ist die Lage dünner als eingegeben, können Kräfte und Einbindetiefe deutlich grösser werden: Schichtgrenze prüfen.`,
    `In ${stageNames(p.stages)} the wall is supported by a firm layer below which the soil gets softer again at a depth of ${z} m. If the layer is thinner than entered, forces and embedment can become clearly larger: check the layer boundary.`),
  spAnchorSkip: (p, o) => L(
    `In ${stageNames(p.stages)} ist eine feste Lage unter der Sohle zu dünn, um die Wand zu halten. Gerechnet ist mit dem nächsten Halt darunter (Fussauflager bis ${r(p.z, o)} m Tiefe): Schichtgrenzen prüfen.`,
    `In ${stageNames(p.stages)} a firm layer below the base is too thin to hold the wall. The calculation uses the next support below it (toe support down to a depth of ${r(p.z, o)} m): check the layer boundaries.`),
  spAnchorSoft: (p) => (p.behind ? L(
    `Boden mit kleinem Reibungswinkel hinter der Wand (φ = ${n(p.phi)}°): Die Umlagerung des Erddrucks auf die Anker gilt dort nicht, und der Druck kann grösser werden. Das gehört in die Hände einer Fachperson.`,
    `Soil with a low friction angle behind the wall (φ = ${n(p.phi)}°): the redistribution of the earth pressure to the anchors does not hold there, and the pressure can be larger. This is a case for a specialist.`) : L(
    `Boden mit kleinem Reibungswinkel unter der Sohle (φ = ${n(p.phi)}°): Die Sohle kann aufbrechen, und die Umlagerung des Erddrucks auf die Anker stimmt dort nicht.${p.softer ? ' Auch im unteren Drittel der Wand ist der Boden deutlich weicher als darüber: Ankerkräfte und Moment können zu klein sein.' : ''} Das gehört in die Hände einer Fachperson.`,
    `Soil with a low friction angle below the base (φ = ${n(p.phi)}°): the base can heave, and the redistribution of the earth pressure to the anchors does not hold there.${p.softer ? ' In the lowest third of the wall the soil is also clearly softer than above: anchor forces and moment can be too small.' : ''} This is a case for a specialist.`)),
  // K_ah im unteren Drittel mehr als 1.5-mal so gross wie im Mittel darüber (Entscheid 26.12.2026)
  spAnchorSofter: (p) => L(
    `Im unteren Drittel ist der Boden hinter der Wand deutlich weicher als darüber (φ = ${n(p.phi)}°: K_ah = ${k3(p.K)}, darüber im Mittel ${k3(p.above)}). Die Umlagerung verteilt seinen grösseren Erddruck auf die ganze Höhe: ${p.n > 1 ? 'Die Kräfte der unteren Anker' : 'Die Ankerkraft'} und das Moment können zu klein sein. Das gehört in die Hände einer Fachperson.`,
    `In the lowest third the soil behind the wall is clearly softer than above (φ = ${n(p.phi)}°: K_ah = ${k3(p.K)}, above it ${k3(p.above)} on average). The redistribution spreads its larger earth pressure over the whole height: ${p.n > 1 ? 'the forces in the lower anchors' : 'the anchor force'} and the moment can be too small. This is a case for a specialist.`),
  // nur eine Lage (Entscheid 26.12.2026)
  spAnchorOne: (p) => L(
    `Bei nur einer Lage mit Kap. 8 vergleichen: Das Moment kann hier zu klein sein, vor allem mit tiefem Anker oder Grundwasser hinter der Wand, bei tiefem Anker auch die Einbindetiefe. Kap. 8 gilt für den Anker auf 0.2 · H = ${n(0.2 * p.H)} m und einheitlichen Boden ohne Kohäsion.`,
    `With only one level, compare with chapter 8: the moment can be too small here, especially with a low anchor or groundwater behind the wall, and with a low anchor the embedment as well. Chapter 8 applies to an anchor at 0.2 · H = ${n(0.2 * p.H)} m and uniform soil without cohesion.`),
  spAnchorDeepToe: (p, o) => L(
    `Das Fussauflager braucht T = ${rUp(p.T, o)} m, mehr als die Baugrube tief ist.${p.more || p.water ? ` Weniger wird es meist mit ${[p.more ? 'einem zusätzlichen Anker' : '', p.water ? 'abgesenktem Grundwasser' : ''].filter(Boolean).join(' oder ')}.` : ''}`,
    `The toe support needs T = ${rUp(p.T, o)} m, more than the depth of the excavation.${p.more || p.water ? ` ${[p.more ? 'an additional anchor' : '', p.water ? 'a lowered groundwater level' : ''].filter(Boolean).join(' or ').replace(/^a/, 'A')} usually reduces it.` : ''}`),
  spAnchorLarge: (p) => L(
    `${p.H > 10 ? `Bei ${n(p.H)} m Tiefe` : `Bei ${s(p.n)} Ankerlagen`} reicht diese Vorbemessung nicht: Verformungen und Bodensteifigkeit zählen mit. Das gehört in die Hände einer Fachperson.`,
    `${p.H > 10 ? `At a depth of ${n(p.H)} m` : `With ${s(p.n)} anchor levels`} this preliminary design is not enough: deformations and soil stiffness matter. This is a case for a specialist.`),
  spSigmaInvalid: (p) => L(`Die zulässige Spannung für ${s(p.steel)} muss grösser als 0 sein.`, `The allowable stress for ${s(p.steel)} must be greater than 0.`),
  // Anwendungsbereich der Tabelle Kap. 8 (Hinweise, die Rechnung läuft weiter)
  spCantileverHigh: (p) => L(
    `Unverankerte Spundwände eignen sich nur für kleine Höhen (etwa 3 bis ${n(p.max, 0)} m). Bei H = ${n(p.H, 2)} m eine Verankerung oder Abstützung prüfen („verankert“ einschalten).`,
    `Cantilever sheet piles only suit small heights (about 3 to ${n(p.max, 0)} m). With H = ${n(p.H, 2)} m consider an anchor or a prop (switch on “anchored”).`),
  spGammaOutside: (p) => L(
    `Die Beiwerte der Tabelle Kap. 8 gelten für Böden mit γ etwa ${n(p.min, 0)} bis ${n(p.max, 0)} kN/m³; hier ist γ = ${n(p.gamma, 2)} kN/m³. Die Werte sind dann nur eine Näherung.`,
    `The chapter-8 table coefficients apply to soils with γ of about ${n(p.min, 0)} to ${n(p.max, 0)} kN/m³; here γ = ${n(p.gamma, 2)} kN/m³. The values are then only an approximation.`),

  // ---------- Boden ----------
  spProfileGap: (p, o) => L(
    `Die Bodenschichten reichen nicht bis zum Spundwandfuss (Tiefe ${r(p.depth, o)} m). Unterste Schicht verlängern oder „Unterste Schicht fortsetzen“ einschalten.`,
    `The soil layers do not reach the toe of the sheet pile (depth ${r(p.depth, o)} m). Extend the lowest layer or switch on “Continue the lowest layer”.`),
  spCohesion: (p) => L(
    `Die Bemessung nach Kap. 8 kennt keine Kohäsion: ${layerText(p)} hat c > 0. Mit α und β lässt sich nur kohäsionsloser Boden bemessen; der Erddruck bleibt schichtweise zu rechnen.`,
    `The chapter-8 design has no cohesion term: ${layerText(p)} has c > 0. α and β only apply to cohesionless soil; the earth pressure must still be calculated layer by layer.`),
  spLayered: (p) => L(
    `Die Bemessung nach Kap. 8 gilt nur für einen einheitlichen Boden (ein φ und eine Wichte γ) bis zum Spundwandfuss. ${layerText(p)} weicht ab (φ = ${n(p.phi, 3)}°, γ = ${n(p.gamma, 3)} kN/m³).`,
    `The chapter-8 design only applies to uniform soil (one φ and one unit weight γ) down to the toe. ${layerText(p)} differs (φ = ${n(p.phi, 3)}°, γ = ${n(p.gamma, 3)} kN/m³).`),

  // ---------- Beiwerte ----------
  // nennt nur die fehlenden Beiwerte; was ohne sie fehlt: ohne α keine Länge, ohne β kein Moment und kein Profil, ohne δ
  // keine Ankerkraft, ohne alle nur der Grundbruch
  spCoefMissing: (p) => {
    const missing = Array.isArray(p.missing) && p.missing.length ? p.missing : p.names;
    const list = Array.isArray(missing) ? missing : [];
    const one = list.length === 1;
    const head = L(
      `Für die ${anchoredText(p.anchored)} Spundwand, Fall ${s(p.case)}, φ = ${n(p.phi, 3)}° ${one ? 'den Beiwert' : 'die Beiwerte'} ${coefList(missing)} selbst eingeben.`,
      `For the ${anchoredText(p.anchored)} sheet pile, case ${s(p.case)}, φ = ${n(p.phi, 3)}°, enter the ${one ? 'coefficient' : 'coefficients'} ${coefList(missing)} yourself.`);
    // was fehlt, je Beiwert; ohne einen einzigen Beiwert bleibt nur der Grundbruch (α allein sperrt M und Profil nicht)
    const have = (Array.isArray(p.names) ? p.names : []).filter((name) => !list.includes(name));
    const tail = !list.length || !have.length
      ? L('Bis dahin rechnet nur der hydraulische Grundbruch.', 'Until then only hydraulic heave is calculated.')
      : list.includes('alpha')
        ? L(`Bis dahin fehlen Länge und Einbindetiefe${list.includes('beta') ? ', dazu Moment und Profil' : ''}${list.includes('delta') ? ', dazu die Ankerkraft' : ''}.`, `Until then the length and the embedment depth are missing${list.includes('beta') ? ', also the moment and the section' : ''}${list.includes('delta') ? ', also the anchor force' : ''}.`)
        : list.includes('beta')
          ? L(`Bis dahin fehlen Moment und Profil${list.includes('delta') ? ', dazu die Ankerkraft' : ''}.`, `Until then the moment and the section are missing${list.includes('delta') ? ', also the anchor force' : ''}.`)
          : L('Bis dahin fehlt die Ankerkraft.', 'Until then the anchor force is missing.');
    return `${head} ${tail}`;
  },
  // φ liegt zwischen den Zeilen der Tabelle Kap. 8 (Desktop: keine Bemessung, Web: Beiwerte selbst eingeben)
  spCoefNotInTable: (p) => {
    const rows = Array.isArray(p.rows) ? p.rows : [];
    const lo = rows.length ? Math.min(...rows) : NaN;
    const hi = rows.length ? Math.max(...rows) : NaN;
    // ausserhalb der Tabelle (φ < 25° oder > 40°): nicht „zwischen den Zeilen“, sondern ausserhalb des Bereichs
    if (Number.isFinite(lo) && typeof p.phi === 'number' && (p.phi < lo || p.phi > hi)) {
      return L(
        `φ = ${n(p.phi, 3)}° liegt ausserhalb der Tabelle Kap. 8 (φ = ${n(lo, 3)} bis ${n(hi, 3)}°). Für so ${p.phi < lo ? 'lockeren' : 'dichten'} Boden gibt das Skript keine Beiwerte; ${p.entered ? 'gerechnet ist mit den eingegebenen' : 'gib sie selbst ein, wenn du eine Quelle dafür hast'}.`,
        `φ = ${n(p.phi, 3)}° lies outside the chapter-8 table (φ = ${n(lo, 3)} to ${n(hi, 3)}°). The course notes give no coefficients for such ${p.phi < lo ? 'loose' : 'dense'} soil; ${p.entered ? 'the entered ones are used' : 'enter them yourself if you have a source'}.`);
    }
    // sind alle Beiwerte da, rät die Meldung nicht mehr zum Eingeben (Rechenprüfung 26.12.2026)
    return L(
      `φ = ${n(p.phi, 3)}° ist keine Zeile der Tabelle Kap. 8 (φ = ${rows.map((v) => n(v, 3)).join(', ')}°), und Zwischenwerte sieht das Skript nicht vor. ${p.entered ? 'Gerechnet ist mit den eingegebenen Beiwerten' : 'Nimm φ aus der Tabelle oder gib die Beiwerte selbst ein'}.`,
      `φ = ${n(p.phi, 3)}° is not a row of the chapter-8 table (φ = ${rows.map((v) => n(v, 3)).join(', ')}°), and the course notes give no in-between values. ${p.entered ? 'The entered coefficients are used' : 'Use a φ from the table or enter the coefficients yourself'}.`);
  },
  // eingegebener Beiwert ausserhalb der Werte der Nachbarzeilen (bzw. der ganzen Spalte); δ in ‰ wie in der Tabelle
  spCoefImplausible: (p) => {
    const name = GREEK[p.name] || s(p.name);
    const show = (v) => (p.perMille ? `${n(v * 1000, 1)} ‰` : n(v, p.name === 'beta' ? 3 : 2));
    const range = p.between
      ? L(`zwischen den Tabellenwerten für φ = ${n(p.phiLo, 3)}° und φ = ${n(p.phiHi, 3)}° (${show(p.lo)} bis ${show(p.hi)})`, `between the table values for φ = ${n(p.phiLo, 3)}° and φ = ${n(p.phiHi, 3)}° (${show(p.lo)} to ${show(p.hi)})`)
      : L(`im Bereich der Tabelle Kap. 8 (${show(p.lo)} bis ${show(p.hi)})`, `within the range of the chapter-8 table (${show(p.lo)} to ${show(p.hi)})`);
    const extra = p.name === 'alpha' && p.value < 1 && p.tooShort !== false
      ? L(' Mit α < 1 wäre die Wand kürzer als die Baugrube tief ist.', ' With α < 1 the wall would be shorter than the excavation is deep.')
      : p.perMille && p.value < 0.01 ? L(' δ bis 1 gilt als Zahl, grössere Werte als ‰ (z. B. 111 = 0.111).', ' δ up to 1 counts as a number, larger values as ‰ (e.g. 111 = 0.111).') : '';
    return L(
      `Der eingegebene Beiwert ${name} = ${show(p.value)} liegt nicht ${range} – bitte prüfen.${extra}`,
      `The entered coefficient ${name} = ${show(p.value)} is not ${range} – please check.${extra}`);
  },
  spCoefNeed: (p) => L(
    `Gebraucht: ${coefList(p.names)} für ${anchoredText(p.anchored)} Spundwand, Fall ${s(p.case)}, φ = ${n(p.phi, 3)}°.`,
    `Needed: ${coefList(p.names)} for ${anchoredText(p.anchored)} sheet pile, case ${s(p.case)}, φ = ${n(p.phi, 3)}°.`),
  spCoefInvalid: (p) => L(
    `Der Beiwert ${GREEK[p.name] || s(p.name)} muss eine Zahl grösser als 0 sein (δ bis 1 gilt als Zahl, grössere Werte als ‰, z. B. 111 = 0.111).`,
    `Coefficient ${GREEK[p.name] || s(p.name)} must be a number greater than 0 (δ up to 1 counts as a number, larger values as ‰, e.g. 111 = 0.111).`),
  spCoefStale: (p) => {
    const names = String(p.expected || '').startsWith('verankert') ? 'α, β und δ' : 'α und β';
    const namesEn = String(p.expected || '').startsWith('verankert') ? 'α, β and δ' : 'α and β';
    return L(
      `Die Beiwerte wurden für „${situationText(p.given)}“ eingegeben, jetzt gilt „${situationText(p.expected)}“. Bitte ${names} für diese Situation prüfen oder neu eingeben und bestätigen.`,
      `The coefficients were entered for “${situationText(p.given)}”, now “${situationText(p.expected)}” applies. Please check or re-enter ${namesEn} for this situation and confirm.`);
  },
  spCoefUnconfirmed: (p) => L(
    `Bitte bestätigen, dass die eingegebenen Beiwerte für „${situationText(p.expected)}“ gelten.`,
    `Please confirm that the entered coefficients apply to “${situationText(p.expected)}”.`),

  // T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10): Mit H′ < H (q < 10 kN/m²) ist die Grenze H′, sonst H
  spWallTooShort: (p, o) => {
    const de = [p.qLow ? 'mit der Auflast der Tabelle rechnen (q = 10 kN/m², dann H′ = H)' : '', p.input ? 'die Beiwerte prüfen' : ''].filter(Boolean).join(' oder ');
    const en = [p.qLow ? 'use the surcharge of the table (q = 10 kN/m², then H′ = H)' : '', p.input ? 'check the coefficients' : ''].filter(Boolean).join(' or ');
    const byHf = typeof p.Hfict === 'number' && typeof p.H === 'number' && p.Hfict < p.H - 1e-9;
    // H′ < 0.5 m (und < H): fiktive Wand zu niedrig für die Tabellen (A32R1)
    if (byHf && p.small) {
      // so viele Stellen, dass H′ sichtbar zwischen 0 und 0.5 m liegt (0.4999 nicht als „0.5“, 0.0004 nicht als „0“),
      // ohne Nullen am Ende; bei 4 Stellen wie der Lösungsweg
      const hf = betweenText(p.Hfict, 0.5, Math.max(3, o && Number.isInteger(o.decimals) ? Math.min(4, o.decimals) : 3)).replace(/\.?0+$/, '');
      return L(
        `Keine Bemessung: Mit kleiner Auflast (q/γ unter 0.5 m) zieht die Umrechnung 0.5 m − q/γ von der Wandhöhe ab; übrig bleibt eine fiktive Wand von nur H′ = ${hf} m, niedriger als 0.5 m. Für eine so verkürzte Wand tragen die Tabellen nach Kap. 8 nicht: ${p.anchored ? 'Moment und Ankerkraft gingen' : 'Das Moment ginge'} gegen null.${de ? ` Abhilfe: ${de}.` : ''}`,
        `No design: with a small surcharge (q/γ below 0.5 m) the conversion takes 0.5 m − q/γ off the wall height, leaving a fictitious wall of only H′ = ${hf} m, lower than 0.5 m. The chapter-8 tables do not apply to a wall shortened this much: ${p.anchored ? 'moment and anchor force would' : 'the moment would'} tend to zero.${en ? ` Remedy: ${en}.` : ''}`);
    }
    if (byHf) {
      const [Lt, Ht] = notAbove(p.L, p.Hfict, o);
      return L(
        `Keine Bemessung: L_erf = ${Lt} m ist nicht länger als die fiktive Höhe H′ = ${Ht} m. Mit H′ kleiner als H = ${n(p.H, 3)} m gilt T_erf = L_erf − H′: Die Wand hätte keine Einbindung und am Fuss kein Auflager.${de ? ` Abhilfe: ${de}.` : ''}`,
        `No design: L_req = ${Lt} m is not longer than the fictitious height H′ = ${Ht} m. With H′ smaller than H = ${n(p.H, 3)} m, T_req = L_req − H′: the wall would have no embedment and no support at the toe.${en ? ` Remedy: ${en}.` : ''}`);
    }
    return L(
      `Keine Bemessung: L_erf = ${rUp(p.L, o)} m ist nicht länger als die Wandhöhe H = ${n(p.H, 3)} m. Die Wand hätte keine Einbindung und am Fuss kein Auflager.${de ? ` Abhilfe: ${de}.` : ''}`,
      `No design: L_req = ${rUp(p.L, o)} m is not longer than the wall height H = ${n(p.H, 3)} m. The wall would have no embedment and no support at the toe.${en ? ` Remedy: ${en}.` : ''}`);
  },

  // ---------- Fälle (für die Anzeige) ----------
  spCase1: () => L('Fall 1: kein Grundwasser oder Grundwasser unter dem Spundwandfuss', 'Case 1: no groundwater or groundwater below the toe'),
  spCase2: () => L('Fall 2: Grundwasser zwischen Sohle und Spundwandfuss', 'Case 2: groundwater between base and toe'),
  spCase3: () => L('Fall 3: Grundwasser zwischen H/2 und der Sohle', 'Case 3: groundwater between H/2 and the base'),
  spCase4: () => L('Fall 4: Grundwasser höher als H/2', 'Case 4: groundwater above H/2'),

  // ---------- Ergebnis, massgebende Tiefe ----------
  spGovUndetermined: () => L(
    'Die massgebende Einbindetiefe ist nicht bestimmbar, weil der nötige Nachweis gegen hydraulischen Grundbruch nicht gerechnet werden kann.',
    'The governing embedment depth cannot be determined because the required check against hydraulic heave cannot be calculated.'),
  spTargetInvalid: (p, o) => L(
    `Die massgebende Einbindetiefe reicht bis ${r(p.depth, o)} m unter Gelände; bis dorthin erfüllt das Bodenprofil die Bedingungen von Kap. 8 nicht (${REASONS[p.reason] ? REASONS[p.reason]() : '–'}). Keine Länge bestimmbar.`,
    `The governing embedment depth reaches ${r(p.depth, o)} m below ground; down to there the soil profile does not satisfy the chapter-8 conditions (${REASONS[p.reason] ? REASONS[p.reason]() : '–'}). No length can be determined.`),
  spCaseChangesAtTgov: (p, o) => {
    if (!p.table) {
      return L(
        `Mit der massgebenden Einbindetiefe ${rUp(p.depth, o)} m gilt Fall ${s(p.caseNew)} statt Fall ${s(p.case)}: Einbindetiefe übernehmen und die Beiwerte für Fall ${s(p.caseNew)} eingeben.`,
        `With the governing embedment depth of ${rUp(p.depth, o)} m, case ${s(p.caseNew)} applies instead of case ${s(p.case)}: adopt the embedment depth and enter the coefficients for case ${s(p.caseNew)}.`);
    }
    const head = L(
      `Die massgebende Einbindetiefe ${rUp(p.depth, o)} m gilt noch für Fall ${s(p.case)}; so tief gilt aber Fall ${s(p.caseNew)}.`,
      `The governing embedment depth of ${rUp(p.depth, o)} m still belongs to case ${s(p.case)}; at that depth, however, case ${s(p.caseNew)} applies.`);
    if (p.blocked) {
      const why = REASONS[p.blocked.reason];
      const to = typeof p.blocked.depth === 'number' ? r(p.blocked.depth, o) : '';
      if (p.blocked.reason === 'spProfileGap' && to) {
        return `${head} ${L(`Mit Fall ${s(p.caseNew)} muss die Wand bis ${to} m unter Gelände reichen; so tief sind keine Bodenschichten eingegeben. Bitte die Schichten tiefer eingeben.`, `With case ${s(p.caseNew)} the wall has to reach ${to} m below ground; no soil layers are entered down to there. Please enter the layers deeper.`)}`;
      }
      return `${head} ${why && to
        ? L(`Mit Fall ${s(p.caseNew)} muss die Wand bis ${to} m unter Gelände reichen; bis dorthin gilt Kap. 8 nicht (${why()}).`, `With case ${s(p.caseNew)} the wall has to reach ${to} m below ground; chapter 8 does not apply down to there (${why()}).`)
        : L(`Mit Fall ${s(p.caseNew)} ergibt sich keine gültige Bemessung.`, `Case ${s(p.caseNew)} does not give a valid design.`)}`;
    }
    return typeof p.adopt === 'number'
      ? `${head} ${L(`Mit den Beiwerten für Fall ${s(p.caseAdopted || p.caseNew)} aus der Tabelle Kap. 8 ergibt sich T = ${f2(p.adopt)} m${typeof p.M === 'number' ? `, L_Profil = ${rUp(p.length, o)} m und M_max = ${f2(p.M)} kNm/m` : ''} – Einbindetiefe übernehmen.`, `With the case-${s(p.caseAdopted || p.caseNew)} coefficients from the chapter-8 table this gives T = ${f2(p.adopt)} m${typeof p.M === 'number' ? `, L_section = ${rUp(p.length, o)} m and M_max = ${f2(p.M)} kNm/m` : ''} – adopt the embedment depth.`)}`
      : `${head} ${L(`Einbindetiefe übernehmen: Die App rechnet dann mit Fall ${s(p.caseNew)} weiter.`, `Adopt the embedment depth: the app then continues with case ${s(p.caseNew)}.`)}`;
  },
  spCaseNearBoundary: (p) => {
    const dist = typeof p.gws === 'number' && typeof p.depth === 'number' ? Math.abs(p.gws - p.depth) : NaN;
    const cm = Number.isFinite(dist) ? Math.round(dist * 100) : NaN;
    const above = typeof p.gws === 'number' && typeof p.depth === 'number' && p.gws < p.depth;
    const name = p.boundary === 'H+T' ? 'H + T' : s(p.boundary);
    let where = L('nahe an', 'close to');
    // genau auf der Grenze (so zeichnet das Skript die Fälle 2 und 3: GWS auf der Sohle bzw. auf H/2): die Regel
    // entscheidet eindeutig, kein „prüfen“
    if (Number.isFinite(dist) && dist < 1e-6) {
      return L(
        `GWS ${n(p.gws, 3)} m liegt genau auf der Fallgrenze ${name}: Nach der Regel gilt Fall ${s(p.case)} (${caseRule(p.case)}). Schon wenig daneben gälte Fall ${s(p.caseOther)} mit anderen Beiwerten.`,
        `GWL ${n(p.gws, 3)} m lies exactly at the case boundary ${name}: by the rule, case ${s(p.case)} applies (${caseRule(p.case)}). Slightly off, case ${s(p.caseOther)} would apply with different coefficients.`);
    }
    if (Number.isFinite(cm)) where = `${cm < 1 ? L('weniger als 1', 'less than 1') : cm} cm ${above ? L('über', 'above') : L('unter', 'below')}`;
    return L(
      `GWS ${n(p.gws, 3)} m liegt ${where} der Fallgrenze ${name} = ${n(p.depth, 3)} m: Die App wählt Fall ${s(p.case)} (${caseRule(p.case)}). Läge der Wasserspiegel auf der anderen Seite der Grenze, gälte Fall ${s(p.caseOther)} mit anderen Beiwerten – die Lage des GWS prüfen.`,
      `GWL ${n(p.gws, 3)} m lies ${where} the case boundary ${name} = ${n(p.depth, 3)} m: the app chooses case ${s(p.case)} (${caseRule(p.case)}). If the water level were on the other side of the boundary, case ${s(p.caseOther)} would apply with different coefficients – check the groundwater level.`);
  },
  // H′ < H: Die Einbindetiefe zählt von H′ aus, T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10)
  spQNotStandard: (p, o) => {
    const below = typeof p.H === 'number' && typeof p.Hfict === 'number' && p.Hfict < p.H - 1e-9;
    const tDe = below ? ' Die Einbindetiefe ist dann T_erf = L_erf − H′ (nicht L_erf − H).' : '';
    const tEn = below ? ' The embedment depth is then T_req = L_req − H′ (not L_req − H).' : '';
    // low: Wand unter 3 m mit Auflast unter 10 kN/m² (Entscheid 26.12.2026)
    const lowDe = p.low ? ` Bei Wänden unter 3 m können ${p.low === 'anchored' ? 'Länge, Moment und Ankerkraft' : 'Länge und Moment'} so zu klein sein; sicherer ist q = 10 kN/m².` : '';
    const lowEn = p.low ? ` For walls below 3 m ${p.low === 'anchored' ? 'length, moment and anchor force' : 'length and moment'} can come out too small this way; q = 10 kN/m² is safer.` : '';
    return p.q === 0
      ? L(
        `Ohne Auflast (q = 0): Die Beiwerte aus Kap. 8 gelten für eine Auflast von 10 kN/m². Die App rechnet darum mit der fiktiven Höhe H′ = H − 0.5 m = ${r(p.Hfict, o)} m.${tDe} Ist eine Auflast vorgesehen, q = 10 kN/m² eingeben (dann H′ = H).${lowDe}`,
        `No surcharge (q = 0): the coefficients from chapter 8 apply to a surcharge of 10 kN/m². The app therefore uses the fictitious height H′ = H − 0.5 m = ${r(p.Hfict, o)} m.${tEn} If a surcharge is intended, enter q = 10 kN/m² (then H′ = H).${lowEn}`)
      : L(
        `Auflast q = ${n(p.q, 2)} kN/m² statt 10 kN/m²: Die Beiwerte aus Kap. 8 gelten für 10 kN/m². Die App rechnet mit der fiktiven Höhe H′ = H − 0.5 m + q/γ = ${r(p.Hfict, o)} m.${below ? ' H′ ist damit kleiner als H: Länge und Moment fallen kleiner aus als mit 10 kN/m².' : ''}${tDe}${lowDe}`,
        `Surcharge q = ${n(p.q, 2)} kN/m² instead of 10 kN/m²: the coefficients from chapter 8 apply to 10 kN/m². The app uses the fictitious height H′ = H − 0.5 m + q/γ = ${r(p.Hfict, o)} m.${below ? ' H′ is therefore smaller than H: length and moment come out smaller than with 10 kN/m².' : ''}${tEn}${lowEn}`);
  },
  // 30.12.2026: F zählt den Boden bis zum Wandfuss; eine dichte Schicht darüber kann vorher aufbrechen. So viele Stellen, dass
  // Druck und Gewicht verschieden dastehen
  spHydLayer: (p, o) => {
    const d = [0, 1, 2].find((k) => r(p.u, { decimals: k }) !== r(p.G, { decimals: k })) ?? 3;
    const u = r(p.u, { decimals: d });
    const G = r(p.G, { decimals: d });
    return L(
      `Schichtgrenze ${r(p.z, o)} m unter Gelände: Ist die Schicht darüber dichter als die darunter, drückt das Wasser von unten gegen sie (${u} kN/m² gegen ${G} kN/m² Gewicht). Die Sohle kann dann aufbrechen, auch wenn F erfüllt ist: Wasser unter dieser Schicht entspannen.`,
      `Layer boundary ${r(p.z, o)} m below ground: if the layer above is tighter than the one below, the water pushes up against it (${u} kN/m² against ${G} kN/m² weight). The base can then heave even if F is satisfied: relieve the water below this layer.`);
  },
  spTBelowGov: (p, o) => `${L(
    `Die eingegebene Einbindetiefe T = ${under(p.T, p.Tgov, o)} m ist kleiner als die massgebende Einbindetiefe ${rUp(p.Tgov, o)} m.`,
    `The entered embedment depth T = ${under(p.T, p.Tgov, o)} m is smaller than the governing embedment depth of ${rUp(p.Tgov, o)} m.`)}${p.two ? ` ${twoText(p.two, o)}` : ''}`,
  // zwei stimmige Tiefen nach Kap. 8, die eingegebene reicht für die kleinere (Entscheid 26.12.2026: Rechnung lassen, ein Satz dazu)
  spTwoDepths: (p, o) => twoText(p, o),
  spDepthSmall: (p, o) => L(
    `Die massgebende Einbindetiefe von ${rUnder(p.T, p.limit, o)} m ist sehr klein (unter ${p.byH ? `0.10 · H = ${n(p.limit, 3)}` : n(p.limit)} m). Wird vor der Wand etwas zu tief ausgehoben oder ist der Boden dort lockerer, verliert der Fuss seinen Halt. Die App erzwingt keine Mindesttiefe: T grösser wählen.`,
    `The governing embedment depth of ${rUnder(p.T, p.limit, o)} m is very small (below ${p.byH ? `0.10 · H = ${n(p.limit, 3)}` : n(p.limit)} m). If the soil in front of the wall is excavated a little too deep or is looser there, the toe loses its support. The app does not enforce a minimum depth: choose a larger T.`),
  spSoleLoad: (p) => (p.counts ? L(
    `Die Auflast auf der Sohle (${n(p.value)} kN/m²) erhöht den Erdwiderstand vor der Wand, darum kann die Einbindetiefe kleiner werden. Nur ansetzen, wenn sie dauernd da ist.`,
    `The surcharge at excavation level (${n(p.value)} kN/m²) raises the passive resistance in front of the wall, so the embedment can become smaller. Only use it if it is always there.`) : L(
    `Die Auflast auf der Sohle (${n(p.value)} kN/m²) erhöht nur den gezeigten Erdwiderstand E_ph, in die Bemessung der Wand geht sie nicht ein. Nur ansetzen, wenn sie dauernd da ist.`,
    `The surcharge at excavation level (${n(p.value)} kN/m²) only raises the passive resistance E_ph shown; it is not part of the wall design. Only use it if it is always there.`)),
  spSoilBehindShort: (p, o) => L(
    `Mit der massgebenden Einbindetiefe reicht die Wand bis ${above(p.depth, p.covered, o)[0]} m unter Gelände, der Boden hinter der Wand ist aber nur bis ${above(p.depth, p.covered, o)[1]} m eingegeben. Vor dem Übernehmen die unterste Schicht dort verlängern oder „Unterste Schicht fortsetzen“ einschalten, sonst lässt sich der Erddruck nicht rechnen.`,
    `With the governing embedment depth the wall reaches ${above(p.depth, p.covered, o)[0]} m below ground, but the soil behind the wall is only entered down to ${above(p.depth, p.covered, o)[1]} m. Before adopting it, extend the lowest layer there or switch on “Continue the lowest layer”, otherwise the earth pressure cannot be calculated.`),
  spDepthConvergence: () => L(
    'Die Einbindetiefe wurde nicht automatisch übernommen, weil sie sich nicht eindeutig einpendelt. Bitte Eingaben und Beiwerte prüfen.',
    'The embedment depth was not adopted automatically because it does not settle to a unique value. Please check the inputs and coefficients.'),
  // Mit eingegebenen Beiwerten übernimmt der Knopf T_massg (aufgerundet) ohne Weiterrechnen; die Beiwerte des neuen
  // Falls gibt der Nutzer danach ein (Prüfrunde 10.12.2026: vorher bot der Knopf die Tiefe an und lehnte dann ab)
  spDepthCaseChanged: (p, o) => L(
    `Einbindetiefe T = ${r(p.T, o)} m übernommen. Damit gilt Fall ${s(p.caseNew)} statt Fall ${s(p.case)}: bitte die Beiwerte für Fall ${s(p.caseNew)} eingeben.`,
    `Embedment depth T = ${r(p.T, o)} m adopted. Case ${s(p.caseNew)} now applies instead of case ${s(p.case)}: please enter the coefficients for case ${s(p.caseNew)}.`),
  spDepthValidation: () => L(
    'Mit der grösseren Einbindetiefe ergibt sich keine gültige Bemessung; die Eingabe bleibt unverändert.',
    'The greater embedment depth does not give a valid design; the input remains unchanged.'),

  // ---------- Hydraulischer Grundbruch ----------
  spHydFminInvalid: () => L('Der eigene Wert F_min muss grösser als 0 sein.', 'The custom value F_min must be greater than 0.'),
  spHydInsufficient: (p, o) => L(
    `Hydraulischer Grundbruch: F = ${fBelow(p.F, p.Fmin)} < F_min = ${fMin(p.Fmin)} mit T = ${n(p.T, 3)} m – die Einbindetiefe muss mindestens ${rUp(p.treq, o)} m sein.`,
    `Hydraulic heave: F = ${fBelow(p.F, p.Fmin)} < F_min = ${fMin(p.Fmin)} with T = ${n(p.T, 3)} m – the embedment depth must be at least ${rUp(p.treq, o)} m.`),
  spHydTreqInfinite: () => L(
    'Unter der Sohle fehlt Boden mit γ′ > 0: Keine Einbindetiefe sichert gegen hydraulischen Grundbruch.',
    'There is no soil with γ′ > 0 below the base: no embedment depth secures against hydraulic heave.'),
  spHydWeightNonPositive: () => L(
    'Der Boden unter der Sohle hat unter Auftrieb kein positives Gewicht (γ′ ≤ 0).',
    'The soil below the base has no positive weight under buoyancy (γ′ ≤ 0).'),

};

addMessages('sheet', MESSAGES);
