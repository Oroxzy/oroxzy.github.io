// Lösungsweg des Trägernachweises, gleich in StatiCulator Web und BeamSmith Web (Grundregel: gleiche Schritte,
// gleiche Formeln, gleiche Nachweiszeilen). Die Apps rechnen die Eingaben aus (beam-check.js) und geben ihre eigenen
// Schritt-Hüllen mit: hooks.step(nummer, titel, hinweis, inhalt) und hooks.proof(nummer, zeilen, extra) hängen
// „Warum?“-Boxen und Begriffe an (Erklärmodus), sonst wie shared/steps.js.
//   Stahl: 1 Bemessungsschnittgrössen · 2 Erforderliches Widerstandsmoment · 3 Gewählt: … · 4 Querkraft ·
//          5 Durchbiegung · (Grösste Spannweite) · Nachweis
//   Holz:  1 Bemessungsschnittgrössen · 2 Festigkeiten · 3 Erforderliche Höhe · 4 Biegung · 5 Schub ·
//          6 Querdruck am Lager · 7 Durchbiegung · (Grösste Spannweite) · Nachweis
// Alle Werte sind selbst gerechnet (Profilwerte aus steel-sections.js, Holz aus timber-values.js); Seitenangaben
// (C5, HBT) stehen nur als Marke zum Nachschlagen an der Zeile. Profilwerte in den Einheiten von beam-check.js
// (A cm², I cm⁴, W cm³, Masse mm).
import { eq, res, note, given, givenSrc, eqSrc, resSrc, unit, underlined, checkMark, lookupRef, compareRef, ratioText, contradictsVerdict, percentText, relation, subReq, subLim } from './steps.js';
import { fixed, escapeHtml, length } from './format.js';
import { c5Page, hbtPage } from './sources.js';
import { steelSectionSvg, timberSectionSvg } from './section-svg.js';
import { timberCharacteristic, GAMMA_M_TIMBER } from './timber-values.js';
import { GAMMA_M1, E_STEEL, maxSpan, governingDeflection, sectionKind } from './beam-check.js';
import { t, t_, tr, isEnglish } from './i18n.js';

const f = (value, digits) => fixed(value, digits);
// „=“ nur, wenn die gezeigten Zahlen (calc: mit ihnen gerechnet) gerundet das gezeigte Ergebnis (Text) ergeben, sonst
// „≈“ – gleiche Regel wie im Statik-Teil (steps.js relation). Gerechnet wird weiter mit den genauen Werten.
const rel = (calc, shown) => relation(calc, shown);
// dasselbe in HTML-Text (Angaben, Hinweise)
const relText = (calc, shown) => (relation(calc, shown) === '=' ? '=' : '≈');
const num = (text) => Number(text);
// mindestens sig gültige Stellen (aber nie weniger als digits Dezimalen): kleine Werte wie beim Flachstahl
// (I = 0.417 cm⁴, M_Rd = 0.280 kNm) bleiben lesbar
export function sigFixed(value, digits, sig = 3) {
  if (!Number.isFinite(value) || Math.abs(value) < 1e-12) return f(value, digits);
  const need = sig - 1 - Math.floor(Math.log10(Math.abs(value)));
  return f(value, Math.min(6, Math.max(digits, need)));
}
// Erforderliche Werte (W_erf, A_v,erf, A_erf, h_M, h_V) aufgerundet zeigen: ein Mindestwert darf in der Anzeige nicht
// kleiner werden (2.9022 → 2.91, nicht 2.90; BeamSmith G-R3/G-A1). sig: wie sigFixed mindestens drei geltende Ziffern
export function upFixed(value, digits, sig = 0) {
  if (!Number.isFinite(value)) return f(value, digits);
  const need = sig && Math.abs(value) > 1e-12 ? sig - 1 - Math.floor(Math.log10(Math.abs(value))) : digits;
  const d = Math.min(6, Math.max(digits, need));
  const scale = 10 ** d;
  return f(Math.ceil(value * scale * (1 - 1e-12) - 1e-9) / scale, d);
}
// Widerstände und zulässige Werte (M_Rd, V_Rd, N_Rd, w_zul) abgerundet zeigen: in der Anzeige nie grösser als gerechnet
// (98.75 kN → 98.7, nicht 98.8; Abnahme BR-1). Gegenstück zu upFixed.
export function downFixed(value, digits, sig = 0) {
  if (!Number.isFinite(value)) return f(value, digits);
  const need = sig && Math.abs(value) > 1e-12 ? sig - 1 - Math.floor(Math.log10(Math.abs(value))) : digits;
  const d = Math.min(6, Math.max(digits, need));
  const scale = 10 ** d;
  return f(Math.floor(value * scale * (1 + 1e-12) + 1e-9) / scale, d);
}
// Schnittgrössen in der Bemessung mit mindestens zwei Dezimalen (mit einer gehen die Zeilen danach selten auf)
export const designDigits = (decimals) => Math.max(2, Number.isFinite(decimals) ? decimals : 2);
// Nötige Auflagerlänge: aufgerundet auf ganze mm (ein Mindestmass darf nicht abgerundet werden)
export const ceilMm = (value) => Math.ceil(value - 1e-9);
// Profilmass in mm ohne überflüssige Nullen (t_f = 10.7, r = 15, UPN r = 11.5)
const mm = (value) => fixed(value, 2).replace(/0+$/, '').replace(/\.$/, '');
// Ergebnis doppelt unterstrichen mit Einheit (TeX)
const uu = (value, u) => underlined(`${value}${unit(u)}`);
// Ergebnis mit Seitenangabe, falls es eine gibt (sonst wie res)
const resRef = (source, ref) => (ref ? resSrc(source, ref) : res(source));

// Ort einer Durchbiegung: „Feld“, „Feld A–B“ (BeamSmith js/beam-line.js), „Kragarm links“ / „Kragarm rechts“
// (beam-check.js). Er bleibt dort deutsch, weil Tests und diagrams.js ihn vergleichen; übersetzt wird erst hier.
function placeText(what) {
  if (what === 'Feld') return t('Feld');
  if (what === 'Kragarm links') return t('Kragarm links');
  if (what === 'Kragarm rechts') return t('Kragarm rechts');
  const span = /^Feld (.+)$/.exec(what);
  return span ? tr`Feld ${span[1]}` : t(what);
}

// Nachweiszeile „Durchbiegung Feld A–B“ (mehrere Stellen): deutsch wie alle Nachweiszeilen, proofTex übersetzt sie
// als Ganzes – darum je Ort ein eigener Text statt „Durchbiegung“ plus Ort
function deflectionLabel(what) {
  if (what === 'Feld') return t_('Durchbiegung Feld');
  if (what === 'Kragarm links') return t_('Durchbiegung Kragarm links');
  if (what === 'Kragarm rechts') return t_('Durchbiegung Kragarm rechts');
  const span = /^Feld (.+)$/.exec(what);
  return span ? t_`Durchbiegung Feld ${span[1]}` : `Durchbiegung ${what}`;
}

// Nachschlage-Marken für Holzwerte: f_m,d und f_v,d von Brettschichtholz mit Seite (sources.js), sonst nur „HBT“.
// Die Werte selbst rechnen die Apps (timber-values.js); die Marke zeigt, wo man sie im Buch vergleichen kann.
// HBT_PLAIN.what nur markiert (Modulebene); hbtPlain() übersetzt es beim Gebrauch – wie sources.js liefern die Marken
// what schon in der Sprache der App (steps.js src gibt es unverändert aus)
export const HBT_PLAIN = { book: 'HBT', page: null, what: t_('Bemessungswerte der Festigkeiten') };
export const hbtPlain = () => ({ ...HBT_PLAIN, what: t(HBT_PLAIN.what) });
export const hbtStrength = (grade) => hbtPage('strength', grade) || hbtPlain();

// Zeile des Schritts „Nachweis“ (proofTex): Werte als Text, Verhältnis exakt
// Zähler und Nenner mit so vielen Stellen (mindestens digits, höchstens 3), dass die gezeigte Division das gezeigte
// Verhältnis ergibt – z. B. 2.25 / 2.72 = 0.83 statt 2.3 / 2.7 = 0.83. down: Nenner ist ein Widerstand und wird wie im
// Schritt davor abgerundet (M_Rd 98.75 stand dort als 98.7, hier als 98.8; Prüfrunde 12.12., N_K,Rd 892.7/892.8).
// Widersprechen die gerundeten Zahlen dem Urteil (331.90 / 331.89 bei η ≤ 1), beide mit mehr Stellen (contradictsVerdict)
export const proofItem = (label, numName, denName, num, den, eta, digits = 1, down = false) => {
  const denText = (d) => (down ? downFixed(den, d) : f(den, d));
  const finite = Number.isFinite(num) && Number.isFinite(den);
  let d = digits;
  while (d < 3 && finite && ratioText(Number(f(num, d)) / Number(denText(d))) !== ratioText(eta)) d++;
  while (d < 6 && finite && contradictsVerdict(f(num, d), denText(d), eta)) d++;
  return { label, numName, denName, num: f(num, d), den: denText(d), eta };
};

// Querschnittsskizze neben den Formeln (auf schmalen Bildschirmen darunter)
export function withSketch(svg, caption, body) {
  return `<div class="d-sec-wrap"><div class="d-sec-main">${body}</div><figure class="d-sec">${svg}<figcaption>${caption}</figcaption></figure></div>`;
}

// ---------- Ergebniskopf: kleine Bausteine ----------

// Was der Trägernachweis nicht abdeckt, als ganzer Satz (schon übersetzt): im Nachweis-Schritt als Angabe (sichtbar in
// jeder Stufe, auch „Prüfung“) und im Ergebniskopf. timber: Holz (dazu Kriechen, wenn die Durchbiegung gerechnet ist)
export function notCheckedText(timber = false, deflection = false) {
  if (!timber) return t('Nicht nachgewiesen: Kippen (Druckgurt seitlich gehalten angenommen).');
  return deflection
    ? t('Nicht nachgewiesen: Kippen (Träger seitlich gehalten angenommen) und Kriechen (Durchbiegung ohne Kriechen).')
    : t('Nicht nachgewiesen: Kippen (Träger seitlich gehalten angenommen).');
}

// fails: Texte der nicht erfüllten Nachweise, schon übersetzt (die Apps bauen sie mit ihren Werten)
// Im Englischen klein nach dem Doppelpunkt („Not satisfied: bending, shear force“), deutsche Nomen bleiben gross
export function failText(fails) {
  const list = isEnglish() ? fails.map((x) => x.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase())) : fails;
  return fails.length ? `<br><b class="d-warn">${tr`Nicht erfüllt: ${list.join(', ')}`}</b>` : '';
}

// Nur die Durchbiegung fehlt (Biegung, Querkraft usw. erfüllt): Kopf orange statt rot, damit ein automatisch
// gewähltes Profil nicht wie ein Fehler aussieht. sls: serviceabilityChecks (eta der massgebenden Durchbiegung)
export function deflectionOnlyText(sls) {
  return tr`Tragsicherheit erfüllt, Durchbiegung nicht erfüllt (${percentText(sls.eta)} %)`;
}

// Knopf darunter: „mit Durchbiegung wählen → IPE 300“ (die Apps setzen damit „auch nach Durchbiegung wählen“)
export function deflectionChoice(name = '') {
  return `<br><button type="button" class="small" data-sls-choose title="${t('Profil so wählen, dass auch die Durchbiegung eingehalten ist')}">${name ? tr`mit Durchbiegung wählen → ${escapeHtml(name)}` : t('mit Durchbiegung wählen')}</button>`;
}

// Massgebender Nachweis: der mit der grössten Ausnutzung. list: [[Name, η], …]; Name deutsch wie die Nachweiszeilen
// („Biegung“, „Querkraft“ …, die Apps vergleichen ihn), übersetzt wird erst hier
export function governingText(list) {
  const valid = list.filter(([, eta]) => Number.isFinite(eta));
  if (!valid.length) return '';
  const [name] = valid.reduce((a, b) => (b[1] > a[1] ? b : a));
  return tr`${t(name)} massgebend`;
}

// Richtung einer Durchbiegung: im Feld nur „nach oben“ (nach unten ist der Normalfall), am Kragarm immer
export function deflectionText(check) {
  if (!check) return '';
  if (check.cantilever) {
    const where = placeText(check.what);
    return check.up ? tr`w = ${f(check.w * 1000, 1)} mm (${where}, nach oben)` : tr`w = ${f(check.w * 1000, 1)} mm (${where}, nach unten)`;
  }
  return check.up ? tr`w = ${f(check.w * 1000, 1)} mm nach oben` : `w = ${f(check.w * 1000, 1)} mm`;
}

// Zelle „w [mm]“ der Profilliste: massgebende Durchbiegung, K = am Kragarm
export function deflectionCell(sls) {
  const w = governingDeflection(sls);
  return w ? `${f(w.w * 1000, 1)}${w.cantilever ? ' K' : ''}` : '–';
}

// Querschnittsklasse 3 oder 4 als Angabe (Klasse 1 und 2 stehen nicht im Lösungsweg). part.name („Steg“, „Flansch“
// … aus steel-sections.js) bleibt dort deutsch (Vergleiche) und wird hier übersetzt
export function classLine(chosen) {
  const part = chosen.classPart;
  if (!part || !(chosen.cls >= 3)) return '';
  const info = chosen.classInfo;
  const what = part.tube ? 'd/t' : 'c/t';
  const eps = part.tube ? `${f(part.k, 0)} ε²` : `${f(part.k, 0)} ε`;
  const result = chosen.cls === 3
    ? chosen.wBar ? t('elastisch mit W̄<sub>y</sub> (Spannung in Flanschmitte)') : t('elastisch mit W<sub>el</sub>')
    : t('der Querschnitt beult vor dem Fliessen, W<sub>eff</sub> (EN 1993-1-5) wäre nötig – hier nicht nachgewiesen');
  return tr`Querschnittsklasse ${chosen.cls} (Biegung um ${chosen.axis === 'z' ? 'z' : 'y'}): ${escapeHtml(t(part.name))} ${what} = ${f(part.ratio, 2)} &gt; ${eps} = ${f(part.limit, 2)} (ε = √(235 / f<sub>y</sub>) = ${f(info.eps, 2)}) → ${result}`;
}

// Warum elastisch (beam-check.js steelBeam: elastic), Hinweis im Schritt „Erforderliches Widerstandsmoment“
function resistanceNote(chosen) {
  if (chosen.plastic) return t('Plastischer Widerstand W<sub>pl</sub> (Querschnittsklasse 1 oder 2).');
  if (!chosen.plasticRequested) return t('Elastischer Widerstand W<sub>el</sub>.');
  if (chosen.elastic === 'class3' && chosen.wBar) {
    return t('Querschnittsklasse 3 → elastisch (plastisch erst bei Klasse 1 oder 2). Bei Doppel-T-Profilen begrenzt man die Spannung wie SIA 263 in der Flanschmitte (SZS C5 führt W̄<sub>y</sub> als eigene Spalte): Der Flansch ist dünn, seine Spannung ändert sich über die Dicke kaum. Darum W̄<sub>y</sub> = I<sub>y</sub> / ((h − t<sub>f</sub>)/2) statt W<sub>el,y</sub> = I<sub>y</sub> / (h/2), rund 5 % mehr.');
  }
  return t({
    class3: t_('Querschnittsklasse 3 → elastisch mit W<sub>el</sub>: Nur die äusserste Faser darf die Fliessgrenze erreichen (plastisch erst bei Klasse 1 oder 2).'),
    class4: t_('Querschnittsklasse 4: Der Querschnitt beult schon vor dem Fliessen. Nötig wäre W<sub>eff</sub> (EN 1993-1-5); gerechnet wird hier nur mit W<sub>el</sub> als obere Grenze – die Biegung ist nicht nachgewiesen.'),
    catalog: t_('Katalogprofil (Spundwand, Kanaldiele, Leichtprofil): Die Querschnittsklasse lässt sich ohne Geometrie nicht bestimmen, darum elastisch mit W<sub>el</sub> aus dem Katalog statt plastisch.'),
    unknown: t_('Querschnittsklasse bei Biegung um z nicht bestimmt (U-Profil) → elastisch mit W<sub>el</sub>.'),
    noWpl: t_('Kein W<sub>pl</sub> vorhanden → elastisch mit W<sub>el</sub>.'),
  }[chosen.elastic] || t_('Elastischer Widerstand W<sub>el</sub>.'));
}

// ---------- Schritte ----------

// 1 Bemessungsschnittgrössen. actions: { Md, Vd, M, V, xM, xV, gamma } aus dem System oder { Md, Vd, manual: true };
// actions.given: Angaben davor (BeamSmith: Eigengewicht des Profils); actions.perMetre: je Meter Wand (Spundwand)
// M_d und V_d mit mindestens zwei Dezimalen (designDigits); die Schritte danach setzen genau diese Werte ein
export function actionsStep(actions, decimals, step) {
  const d = designDigits(decimals);
  const mu = actions.perMetre ? 'kNm/m' : 'kNm';
  const vu = actions.perMetre ? 'kN/m' : 'kN';
  if (actions.manual) {
    return step(1, t_('Bemessungsschnittgrössen'), t_('von Hand'), res(`M_d = ${uu(f(actions.Md, d), mu)},\\qquad V_d = ${uu(f(actions.Vd, d), vu)}`));
  }
  const g = actions.gamma;
  const gText = f(g, 2);
  const factor = Math.abs(g - 1) > 1e-9 ? `${gText} \\cdot ` : '';
  const chain = (symbol, value, design, u) => {
    const shown = f(Math.abs(value), d);
    const result = f(design, d);
    return factor
      ? `\\gamma_F \\cdot |${symbol}|_{\\max} = ${factor}${shown} ${rel(num(gText) * num(shown), result)} ${uu(result, u)}`
      : `|${symbol}|_{\\max} = ${uu(result, u)}`;
  };
  return step(1, t_('Bemessungsschnittgrössen'), t_('aus dem System oben'),
    (actions.given || '')
    + res(`M_d = ${chain('M', actions.M, actions.Md, mu)}\\quad {(x = ${f(actions.xM, 2)}\\,\\text{m})}`)
    + res(`V_d = ${chain('V', actions.V, actions.Vd, vu)}\\quad {(x = ${f(actions.xV, 2)}\\,\\text{m})}`)
    + (factor ? '' : note(t('Lastbeiwert γ<sub>F</sub> = 1: Die Lasten im System sind schon Bemessungswerte. Für charakteristische Lasten γ<sub>F</sub> eintragen (z. B. 1.5).'))));
}

// Durchbiegung: je Stelle (Feld, Kragarm) w mit Ort, Richtung und w_zul; der Vergleich steht im Schritt „Nachweis“.
// Ohne Biegelinie (Schnittgrössen von Hand) kein Schritt – der Nachweis sagt dann, dass sie fehlt.
export function deflectionStep(number, sls, EItext, limit, material, gamma, step) {
  let body = eq(EItext);
  for (const c of sls.checks) {
    // Richtung und Ort dürfen unter den Wert rutschen (\allowbreak, steps.js): am Handy und bei grosser Schrift war die
    // Zeile sonst rechts abgeschnitten (Prüfrunde 12.12., U5)
    const direction = c.cantilever || c.up ? `\\allowbreak\\ \\text{${c.up ? t('nach oben') : t('nach unten')}}` : '';
    const span = f(c.length * 1000, 0);
    const allowed = length(c.allowed * 1000, 1);
    const allowedCalc = ((c.cantilever ? 2 : 1) * num(span)) / num(limit);
    body += res(`w_{\\text{${placeText(c.what)}}} = ${uu(f(c.w * 1000, 1), 'mm')}${direction}\\allowbreak\\ {(x = ${f(c.x, 2)}\\,\\text{m})},\\qquad w_{${subLim()}} = \\dfrac{${c.cantilever ? `2 \\cdot ${span}` : span}}{${limit}} ${rel(allowedCalc, allowed)} ${allowed}${unit('mm')}`);
  }
  const loads = Math.abs((gamma || 1) - 1) > 1e-9
    ? t('mit den Lasten des Systems ohne Lastbeiwert (charakteristisch)')
    : t('mit den Lasten des Systems. Sind es Bemessungswerte, liegt w auf der sicheren Seite (Gebrauchslasten sind rund 1.4-mal kleiner)');
  const creep = material === 'timber' ? t(', ohne Kriechen') : '';
  body += note(tr`Biegelinie aus EI·w″ = −M ${loads}${creep}. Einfeldträger zum Vergleich: w = 5·q·l⁴ / (384·E·I). Kragarm: w ≤ 2·c / ${limit} (c = Kraglänge), der grösste Wert über den ganzen Kragarm.`);
  return step(number, t_('Durchbiegung'), t_('Gebrauchstauglichkeit'), body);
}

// Nachweiszeilen der Durchbiegung (Feld, Kragarme)
export function deflectionProof(sls) {
  if (!sls) return [];
  return sls.checks.map((c) => proofItem(sls.checks.length > 1 ? deflectionLabel(c.what) : t_('Durchbiegung'), `w_{\\text{${placeText(c.what)}}}`, `w_{${subLim()}}`, c.w * 1000, c.allowed * 1000, c.w / c.allowed));
}

// Hinweis ohne Biegelinie: DEFLECTION_MISSING bleibt deutsch (Modulebene, Tests); im Lösungsweg deflectionMissing()
const DEFLECTION_MISSING_TEXT = t_('Durchbiegung: nur mit Schnittgrössen aus dem System oben – die Biegelinie wird aus der Momentenlinie gerechnet.');
export const DEFLECTION_MISSING = given(DEFLECTION_MISSING_TEXT);
const deflectionMissing = () => given(t(DEFLECTION_MISSING_TEXT));

// Umkehraufgabe: grösste Spannweite eines Einfeldträgers mit Gleichlast q_d
export function spanStep(number, qd, mRd, vRd, step) {
  if (!(qd > 0)) return '';
  const s = maxSpan(mRd, vRd, qd);
  let body = '';
  // unter 1 kN bzw. 1 kNm (Flachstahl) mit drei gültigen Stellen
  const small = (v) => (Math.abs(v) < 1 ? sigFixed(v, 1) : f(v, 1));
  const vText = small(vRd);
  const mText = small(mRd);
  const qText = f(qd, 2);
  // zulässige Längen abgerundet (G-A13: l_max = 6.6155 m stand als 6.62, damit wäre η = 1.001)
  const lV = downFixed(s.lV, 2);
  const lM = downFixed(s.lM, 2);
  if (vRd) body += eq(`l_V = \\dfrac{2 \\cdot V_{Rd}}{q_d} = \\dfrac{2 \\cdot ${vText}}{${qText}} ${rel((2 * num(vText)) / num(qText), lV)} ${lV}${unit('m')}`);
  body += eq(`l_M = \\sqrt{\\dfrac{8 \\cdot M_{Rd}}{q_d}} = \\sqrt{\\dfrac{8 \\cdot ${mText}}{${qText}}} ${rel(Math.sqrt((8 * num(mText)) / num(qText)), lM)} ${lM}${unit('m')}`);
  body += res(`l_{\\max} = ${uu(downFixed(s.l, 2), 'm')}\\quad (\\text{${s.governs === 'V' ? t('Schub massgebend') : t('Biegung massgebend')}})`);
  body += note(t('Aus V<sub>d</sub> = q<sub>d</sub>·l/2 ≤ V<sub>Rd</sub> und M<sub>d</sub> = q<sub>d</sub>·l²/8 ≤ M<sub>Rd</sub>. Die Durchbiegung ist dabei nicht berücksichtigt.'));
  return step(number, t_('Grösste Spannweite'), t_`Einfeldträger, q<sub>d</sub> = ${f(qd, 2)} kN/m`, body);
}

// ---------- Stahlträger ----------

// Klasse 3, Doppel-T um y: W̄_y = I_y / ((h − t_f)/2), h und t_f in cm
function wBarLine(I, p, wBar) {
  const iText = f(I, 0);
  const hText = f(p.h / 10, 2);
  const tfText = f(p.tf / 10, 2);
  const result = f(wBar, 1);
  const calc = num(iText) / ((num(hText) - num(tfText)) / 2);
  return eq(`\\bar{W}_y = \\dfrac{I_y}{(h - t_f)/2} = \\dfrac{${iText}}{(${hText} - ${tfText})/2} ${rel(calc, result)} ${result}${unit('cm^3')}`);
}

// Flachstahl, Blech: Querschnittswerte aus b und h (mm) mit Formel, dann in cm. Um y ist h die Höhe in Lastrichtung,
// um z (BeamSmith: Achse z) tauschen b und h die Rollen. fv: Zahlen mit drei gültigen Stellen (steelBeamSteps)
function flatValues(p, axis, chosen, count, fv) {
  const z = axis === 'z';
  const [across, along] = z ? [p.h, p.b] : [p.b, p.h];
  const [nAcross, nAlong] = z ? ['h', 'b'] : ['b', 'h'];
  const aText = mm(across);
  const lText = mm(along);
  const iMm = (num(aText) * num(lText) ** 3) / 12;
  const iMmText = f(iMm, 0);
  const iText = fv(z ? p.Iz : p.Iy, 0);
  const den = chosen.plastic ? 4 : 6;
  const wMm = (num(aText) * num(lText) ** 2) / den;
  const wMmText = f(wMm, 0);
  const wText = fv(chosen.wOne, 1);
  const kind = chosen.plastic ? 'pl' : 'el';
  return given(tr`Flachstahl / Blech, Vollquerschnitt b × h = ${mm(p.b)} × ${mm(p.h)} mm, Eigengewicht ${fv(p.g, 1)} kg/m${count > 1 ? t(' (je Profil)') : ''}`)
    + eq(`I_${axis} = \\dfrac{${nAcross} \\cdot ${nAlong}^3}{12} = \\dfrac{${aText} \\cdot ${lText}^3}{12} ${rel(iMm, iMmText)} ${iMmText}\\,\\text{mm}^4 ${rel(num(iMmText) / 1e4, iText)} ${iText}${unit('cm^4')}`)
    + eq(`W_{${kind},${axis}} = \\dfrac{${nAcross} \\cdot ${nAlong}^2}{${den}} = \\dfrac{${aText} \\cdot ${lText}^2}{${den}} ${rel(wMm, wMmText)} ${wMmText}\\,\\text{mm}^3 ${rel(num(wMmText) / 1000, wText)} ${wText}${unit('cm^3')}`)
    + given(t('Vollquerschnitt: Er beult nicht örtlich, Querschnittsklasse 1.'));
}

// input: actions, decimals, profile (Profilwerte wie beam-check.js), name (Titel „Gewählt: …“, sonst profile.n),
// grade (für die Nachschlage-Marke C5), fy, chosen (steelBeam mit sls: serviceabilityChecks oder null), hint
// (Untertitel „Gewählt“), limit, qSpan, gradeNote (Hinweis zur Güte, BeamSmith: Profil ohne eigene Güte),
// sketch (eigene Querschnittsskizze, BeamSmith: Rundrohr, Katalogumriss), perMetre (Werte je Meter Wand),
// perMetreFrom ({ b mm, I cm⁴, W cm³, g kg/m } des Einzelprofils, das für die Spundwand je Meter umgerechnet ist)
export function steelBeamSteps(input, hooks) {
  const { actions, decimals, profile: p, chosen, grade, hint, limit, qSpan = 0 } = input;
  const { step, proof } = hooks;
  // f_y wie gerechnet (Flachstahl über 40 mm Dicke abgemindert, beam-check.js)
  const fy = chosen.fy || input.fy;
  // Flachstahl, Blech: Vollquerschnitt mit Formeln statt Profilwerten, kleine Werte mit drei gültigen Stellen
  const flat = sectionKind(p) === 'RECT';
  const fv = (value, digits) => (flat ? sigFixed(value, digits) : f(value, digits));
  const axis = chosen.axis === 'z' ? 'z' : 'y';
  const count = chosen.count > 1 ? chosen.count : 1;
  const tot = count > 1 ? ',tot' : '';
  const kind = chosen.plastic ? 'pl' : 'el';
  // Klasse 3, Doppel-T um y: W̄_y in Flanschmitte (beam-check.js)
  const bar = !!chosen.wBar;
  const W = bar ? `\\bar{W}_{y${tot}}` : `W_{${kind},${axis}${tot}}`;
  const wErfName = bar ? `\\bar{W}_{y,${subReq()}}` : `W_{${kind},${axis},${subReq()}}`;
  const wErf = chosen.wErf;
  const name = input.name || p.n;
  const perM = !!input.perMetre;
  const m = perM ? '/m' : '';
  const ref = lookupRef(c5Page(p.f, 'section', p.n, grade));
  // C5-Seite der Querschnittswiderstände zum Nachschlagen (M_Rd, V_Rd): C5 listet sie für ein Profil um y mit W_pl
  // (IPE, HEA, HEB, HEM je Güte, ohne die Klasse-3-Ausnahmen in sources.js)
  const rdRef = axis === 'y' && chosen.plastic && count === 1 && !input.perMetre ? compareRef(c5Page(p.f, 'resistance', p.n, grade)) : null;
  const sketch = input.sketch || steelSectionSvg(p);
  let html = '';
  let n = 1;
  html += actionsStep({ ...actions, perMetre: perM }, decimals, step);
  n++;
  // M_d in kNcm aus dem Wert, der in Schritt 1 steht (6.60 kNm → 660.0 kNcm, nicht 659.6)
  const mdKncm = f(num(f(actions.Md, designDigits(decimals))) * 100, 1);
  const fyText = f(fy / 10, 1);
  const wErfText = upFixed(wErf, 1, flat ? 3 : 0);
  html += step(n++, t_('Erforderliches Widerstandsmoment'), '',
    given(`f<sub>y</sub> = ${fy} N/mm² = ${fyText} kN/cm², γ<sub>M1</sub> = ${GAMMA_M1} (SIA 263)`)
    + (chosen.fyReduced ? note(tr`Dicke t = ${f(chosen.thickness, 0)} mm &gt; 40 mm: f<sub>y</sub> von ${grade} abgemindert von ${chosen.fyNominal} auf ${fy} N/mm² (EN 1993-1-1 Tab. 3.1, SIA 263 Tab. 1).`) : '')
    + (chosen.tooThick ? note(`<b class="d-warn">${tr`Dicke t = ${f(chosen.thickness, 0)} mm &gt; 80 mm: Für f<sub>y</sub> nennt EN 1993-1-1 Tab. 3.1 keinen Wert (Liefervereinbarung) – nicht nachgewiesen.`}</b>`) : '')
    + res(`${wErfName} = \\dfrac{M_d \\cdot \\gamma_{M1}}{f_y} = \\dfrac{${mdKncm}\\,\\text{kNcm${m}} \\cdot ${GAMMA_M1}}{${fyText}\\,\\text{kN/cm}^2} ${rel((num(mdKncm) * GAMMA_M1) / num(fyText), wErfText)} ${uu(wErfText, `cm^3${m}`)}`)
    + note(resistanceNote(chosen))
    + (input.gradeNote ? note(input.gradeNote) : ''));
  const enough = chosen.W >= wErf - 1e-9;
  const I = axis === 'z' ? p.Iz : p.Iy;
  const wEl = axis === 'z' ? p.Wz : p.Wy;
  const wPl = axis === 'z' ? p.Wplz : p.Wply;
  const values = [
    `I<sub>${axis}</sub> = ${fv(I, 0)} cm⁴${m}`,
    `W<sub>el,${axis}</sub> = ${fv(wEl, 1)} cm³${m}`,
    wPl > 0 ? `W<sub>pl,${axis}</sub> = ${fv(wPl, 1)} cm³${m}` : '',
  ].filter(Boolean).join(', ');
  const per = perM ? t(' (je Meter Wand)') : count > 1 ? t(' (je Profil)') : '';
  const wOneText = fv(chosen.wOne, 2);
  const wText = fv(chosen.W, 1);
  const wLine = count > 1
    ? `${W} = ${count} \\cdot ${wOneText} ${rel(count * num(wOneText), wText)} ${wText}${unit('cm^3')} ${enough ? '\\ge' : '<'} ${wErfText}${unit('cm^3')}${checkMark(enough)}`
    : `${W} = ${wText}${unit(`cm^3${m}`)} ${enough ? '\\ge' : '<'} ${wErfText}${unit(`cm^3${m}`)}${checkMark(enough)}`;
  const cls = classLine(chosen);
  // Einzelprofil (Kanaldiele, Leichtprofil) in der Spundwand-Liste: auf 1 m Wand umgerechnet mit seiner Breite b
  const wall = input.perMetreFrom;
  let wallLine = '';
  if (wall) {
    const width = f(wall.b / 1000, 3);
    const perWall = (value, digits, result, resultDigits) => {
      const a = f(value, digits);
      const b = f(result, resultDigits);
      return [a, relText(num(a) / num(width), b), b];
    };
    const [i1, iRel, i2] = perWall(wall.I, 1, I, 1);
    const [w1, wRel, w2] = perWall(wall.W, 2, wEl, 1);
    const [g1, gRel, g2] = perWall(wall.g, 2, p.g, 1);
    wallLine = given(tr`Einzelprofil, je Meter Wand umgerechnet mit der Breite b = ${f(wall.b, 0)} mm: I = ${i1} cm⁴ / ${width} m ${iRel} ${i2} cm⁴/m, W<sub>el</sub> = ${w1} cm³ / ${width} m ${wRel} ${w2} cm³/m, ${g1} kg/m / ${width} m ${gRel} ${g2} kg/m²`);
  }
  const dims = `${sectionKind(p) === 'CHS' ? `D = ${mm(p.h)} mm, t = ${mm(p.t)} mm` : `h = ${f(p.h, 0)} mm, b = ${f(p.b, 0)} mm`}${bar ? `, t<sub>f</sub> = ${mm(p.tf)} mm` : ''}, ${values}, ${f(p.g, 1)} ${perM ? 'kg/m²' : 'kg/m'}`;
  const mRdKncm = fv((num(wText) * num(fyText)) / GAMMA_M1, 0);
  const mRdText = downFixed(chosen.mRd, 1, flat ? 3 : 0);
  html += step(n++, t_`Gewählt: ${escapeHtml(name)}`, hint,
    withSketch(sketch, flat
      ? tr`${escapeHtml(p.n)} · Vollquerschnitt b × h, h in Lastrichtung. Masse in mm.`
      : axis === 'z' ? tr`${escapeHtml(p.n)} · Biegung um z (die schwache Achse). Masse in mm.` : tr`${escapeHtml(p.n)} · Biegung um y (die starke Achse). Masse in mm.`,
      (flat ? flatValues(p, axis, chosen, count, fv) : givenSrc(tr`Profilwerte ${escapeHtml(p.n)}${per}: ${dims}`, ref))
      + wallLine
      + (cls ? given(chosen.class4 ? `<b class="d-warn">${cls}</b>` : cls) : '')
      + (bar ? wBarLine(I, p, chosen.wBar) : '')
      + eq(wLine)
      // kNcm aus dem gezeigten W (eine Stelle), damit die Zeile mit den gezeigten Zahlen aufgeht
      + resRef(`M_{Rd} = \\dfrac{${W} \\cdot f_y}{\\gamma_{M1}} = \\dfrac{${wText} \\cdot ${fyText}}{${GAMMA_M1}} = ${mRdKncm}\\,\\text{kNcm${m}} ${rel(num(mRdKncm) / 100, mRdText)} ${uu(mRdText, `kNm${m}`)}`, rdRef)
      + (count > 1 ? note(tr`${count} gleiche Profile nebeneinander tragen gemeinsam: W, A<sub>v</sub>, I und das Eigengewicht zählen ${count}-fach.`) : '')
      + (perM ? note(t('Spundwand: Alle Querschnittswerte gelten für einen 1 m breiten Wandstreifen; die Lasten im System sind ebenfalls je Meter Wand.')) : '')));
  if (chosen.vRd) html += shearStep(n++, input, p, chosen, axis, count, ref, step, rdRef);
  if (limit && chosen.sls) {
    const EI = (count > 1 ? count : 1) * 2.1 * I;
    // kN/cm² · cm⁴ = kNcm² = 10⁻⁴ kNm²
    const eText = f(E_STEEL / 10, 0);
    const iText = fv(I, 0);
    const eiText = fv(EI, 0);
    const eiCalc = (num(eText) * count * num(iText)) / 1e4;
    const EItext = count > 1
      ? `E \\cdot I_{${axis},tot} = ${eText}\\,\\text{kN/cm}^2 \\cdot ${count} \\cdot ${iText}\\,\\text{cm}^4 \\cdot 10^{-4} ${rel(eiCalc, eiText)} ${eiText}${unit('kNm^2')}`
      : `E \\cdot I_${axis} = ${eText}\\,\\text{kN/cm}^2 \\cdot ${iText}${unit(`cm^4${m}`)} \\cdot 10^{-4} ${rel(eiCalc, eiText)} ${eiText}${unit(`kNm^2${m}`)}`;
    html += deflectionStep(n++, chosen.sls, EItext, limit, 'steel', actions.gamma, step);
  }
  if (qSpan > 0) html += spanStep(n++, qSpan, chosen.mRd, chosen.vRd, step);
  const part = chosen.classPart;
  const noShear = !chosen.vRd && sectionKind(p) === null ? given(t('Querkraft: nicht nachgewiesen – für das Katalogprofil ist keine Schubfläche A<sub>v</sub> bekannt.')) : '';
  html += proof(n++, [
    proofItem(chosen.vRd || chosen.sls || chosen.class4 ? t_('Biegung') : '', 'M_d', 'M_{Rd}', actions.Md, chosen.mRd, chosen.etaM, 1, true),
    chosen.vRd ? proofItem(t_('Querkraft'), 'V_d', 'V_{Rd}', actions.Vd, chosen.vRd, chosen.etaV, 1, true) : null,
    ...deflectionProof(chosen.sls),
    chosen.class4 && part ? proofItem(t_('Querschnittsklasse'), part.tube ? '(d/t)' : '(c/t)', `(${part.tube ? 'd' : 'c'}/t)_{3}`, part.ratio, part.limit, chosen.classEta) : null,
  ], (limit && !chosen.sls ? deflectionMissing() : '') + noShear + given(notCheckedText()));
  return html;
}

// Querkraft: Schubfläche aus den Profilmassen (SIA 263 / EN 1993-1-1 6.2.6), A_v,erf und V_Rd
function shearStep(number, input, p, chosen, axis, count, ref, step, rdRef = null) {
  const { actions, decimals } = input;
  const fy = chosen.fy || input.fy;
  const av = chosen.av;
  const avErf = (actions.Vd * GAMMA_M1 * Math.sqrt(3) * 10) / fy;
  const kind = sectionKind(p);
  const one = axis === 'z' && kind !== 'CHS' ? 'A_{v,y}' : 'A_v';
  const avName = count > 1 ? (axis === 'z' && kind !== 'CHS' ? 'A_{v,y,tot}' : 'A_{v,tot}') : one;
  const avOneText = f(chosen.avOne, 2);
  const cm2 = `${avOneText}${unit('cm^2')}`;
  // Schubfläche in mm² aus den gezeigten Massen, dann in cm²
  const mm2 = f(chosen.avOne * 100, 0);
  const viaMm2 = (calc) => `${rel(calc, mm2)} ${mm2}\\,\\text{mm}^2 ${rel(num(mm2) / 100, avOneText)} ${cm2}`;
  let line;
  let how;
  if (kind === 'CHS') {
    const aText = f(p.A, 2);
    line = `${one} = \\dfrac{2 \\cdot A}{\\pi} = \\dfrac{2 \\cdot ${aText}}{\\pi} ${rel((2 * num(aText)) / Math.PI, avOneText)} ${cm2}`;
    how = t('Rundrohr: A<sub>v</sub> = 2 · A / π (SIA 263 / EN 1993-1-1 6.2.6).');
  } else if (kind === 'RHS') {
    const [aText, bText, hText] = [f(p.A, 2), f(p.b, 0), f(p.h, 0)];
    const along = axis === 'z' ? bText : hText;
    const calc = (num(aText) * num(along)) / (num(bText) + num(hText));
    line = axis === 'z'
      ? `${one} = \\dfrac{A \\cdot b}{b + h} = \\dfrac{${aText} \\cdot ${bText}}{${bText} + ${hText}} ${rel(calc, avOneText)} ${cm2}`
      : `${one} = \\dfrac{A \\cdot h}{b + h} = \\dfrac{${aText} \\cdot ${hText}}{${bText} + ${hText}} ${rel(calc, avOneText)} ${cm2}`;
    how = tr`Hohlprofil: Die beiden Wände in Richtung der Querkraft tragen, A<sub>v</sub> = A · ${axis === 'z' ? 'b' : 'h'} / (b + h) (SIA 263 / EN 1993-1-1 6.2.6).`;
  } else if (kind === 'RECT') {
    const [bText, hText] = [mm(p.b), mm(p.h)];
    line = `${one} = A = b \\cdot h = ${bText} \\cdot ${hText} ${viaMm2(num(bText) * num(hText))}`;
    how = t('Flachstahl, Blech (Vollquerschnitt): Der ganze Querschnitt trägt die Querkraft, A<sub>v</sub> = A (EN 1993-1-1 6.2.6(3)h).');
  } else if (axis === 'z') {
    line = `${one} = 2 \\cdot b \\cdot t_f = 2 \\cdot ${mm(p.b)} \\cdot ${mm(p.tf)} ${viaMm2(2 * num(mm(p.b)) * num(mm(p.tf)))}`;
    how = t('Biegung um z: Die Querkraft wirkt parallel zu den Flanschen. Auf der sicheren Seite zählen nur die beiden Flansche, A<sub>v,y</sub> = 2 · b · t<sub>f</sub>.');
  } else {
    const r2 = kind === 'I' ? '2r' : 'r';
    const aMm2 = f(p.A * 100, 0);
    const calc = num(aMm2) - 2 * num(mm(p.b)) * num(mm(p.tf)) + (num(mm(p.tw)) + (kind === 'I' ? 2 : 1) * num(mm(p.r))) * num(mm(p.tf));
    line = `${one} = A - 2 \\cdot b \\cdot t_f + (t_w + ${r2}) \\cdot t_f = ${aMm2} - 2 \\cdot ${mm(p.b)} \\cdot ${mm(p.tf)} + (${mm(p.tw)} + ${kind === 'I' ? `2 \\cdot ${mm(p.r)}` : mm(p.r)}) \\cdot ${mm(p.tf)} ${viaMm2(calc)}`;
    how = kind === 'I'
      ? tr`A<sub>v</sub> nach SIA 263 / EN 1993-1-1 6.2.6 aus den Profilmassen: der Steg mit den Ausrundungen (t<sub>w</sub> + ${r2}).`
      : tr`A<sub>v</sub> nach SIA 263 / EN 1993-1-1 6.2.6 aus den Profilmassen: der Steg mit der Ausrundung (t<sub>w</sub> + ${r2}).`;
  }
  let area = kind === 'CHS' || kind === 'RECT' ? eq(line) : eqSrc(line, ref);
  const avText = f(av, 2);
  if (count > 1) area += eq(`${avName} = ${count} \\cdot ${avOneText} ${rel(count * num(avOneText), avText)} ${avText}${unit('cm^2')}`);
  const vdText = f(actions.Vd, designDigits(decimals));
  const fyText = f(fy / 10, 1);
  const avErfText = upFixed(avErf, 2);
  const vRdText = downFixed(chosen.vRd, 1);
  const rolled = kind === 'I' || kind === 'U';
  const caption = kind === 'RECT'
    ? t('<b class="d-sec-hl-text">Gelb</b>: Schubfläche A<sub>v</sub> = A – der ganze Querschnitt trägt die Querkraft.')
    : axis === 'z'
    ? rolled
      ? tr`${escapeHtml(p.n)} · Biegung um z: die Flansche tragen die Querkraft. Masse in mm.`
      : tr`${escapeHtml(p.n)} · Biegung um z: die waagrechten Wände tragen die Querkraft. Masse in mm.`
    : rolled
      ? t('<b class="d-sec-hl-text">Gelb</b>: Schubfläche A<sub>v</sub> – vor allem der Steg trägt die Querkraft.')
      : kind === 'CHS' ? tr`${escapeHtml(p.n)} · die ganze Rohrwand trägt mit. Masse in mm.`
        : t('<b class="d-sec-hl-text">Gelb</b>: Schubfläche A<sub>v</sub> – die beiden senkrechten Wände tragen die Querkraft.');
  const sketch = input.sketch || steelSectionSvg(p, axis === 'z' && kind !== 'RECT' ? {} : { highlight: 'shear' });
  return step(number, t_('Querkraft'), '', withSketch(sketch, caption,
    area
    + eq(`A_{v,${subReq()}} = \\dfrac{V_d \\cdot \\gamma_{M1} \\cdot \\sqrt{3}}{f_y} = \\dfrac{${vdText} \\cdot ${GAMMA_M1} \\cdot \\sqrt{3}}{${fyText}} ${rel((num(vdText) * GAMMA_M1 * Math.sqrt(3)) / num(fyText), avErfText)} ${avErfText}${unit('cm^2')}\\ ${av >= avErf - 1e-9 ? '\\le' : '>'}\\ ${avName} = ${avText}${unit('cm^2')}`)
    + resRef(`V_{Rd} = \\dfrac{${avName} \\cdot f_y}{\\sqrt{3} \\cdot \\gamma_{M1}} = \\dfrac{${avText} \\cdot ${fyText}}{\\sqrt{3} \\cdot ${GAMMA_M1}} ${rel((num(avText) * num(fyText)) / (Math.sqrt(3) * GAMMA_M1), vRdText)} ${uu(vRdText, 'kN')}`, rdRef)
    + note(tr`${how} Querdruck und Kippen werden hier nicht untersucht (Druckgurt gehalten angenommen).`)));
}

// ---------- Holzträger ----------

// f_m,d = f_m,k / γ_M (EN 338 / EN 14080) und f_v,d (Festwert SIA 265) als Angabe; Werte aus timber-values.js
export function timberStrengthText(grade, material) {
  const k = timberCharacteristic(grade);
  const fm = k
    ? tr`f<sub>m,d</sub> = f<sub>m,k</sub> / γ<sub>M</sub> = ${k.fmk} / ${GAMMA_M_TIMBER[k.kind]} = ${f(material.fmd, 1)} N/mm² (${material.glulam ? 'EN 14080' : 'EN 338'}, auf 0.1 N/mm² gerundet)`
    : `f<sub>m,d</sub> = ${f(material.fmd, 1)} N/mm²`;
  return tr`${escapeHtml(grade)}: ${fm}, f<sub>v,d</sub> = ${f(material.fvd, 1)} N/mm² (Festwert SIA 265)`;
}

// input: actions, decimals, material (TIMBER_BEAM-Eintrag), grade ('GL24h' …, Nachschlage-Marke HBT), etaW,
// exposureText (z. B. „Feuchteklasse 1“), b und h in mm (Biegung um axis: bei 'z' liegt der Balken flach, b und h
// sind dann schon vertauscht), hM, hV (timberHeights), auto (Höhe nicht von Hand), heightNote (Hinweis unter
// „gewählt“), r (timberBeam mit sls), EI (kNm²), bearing (timberBearings), lA, limit, qSpan
export function timberBeamSteps(input, hooks) {
  const { actions, decimals, material, grade, etaW, exposureText, b, h, hM, hV, auto, heightNote, r, EI, bearing, limit, qSpan = 0 } = input;
  const axis = input.axis === 'z' ? 'z' : 'y';
  const { step, proof } = hooks;
  const fmd = material.fmd * etaW;
  const fvd = material.fvd * etaW;
  // Werte, wie sie im Lösungsweg stehen (die Zeilen danach rechnen mit genau diesen Zahlen)
  const d = designDigits(decimals);
  const [fmd1, fvd1, fmd2, fvd2] = [f(material.fmd, 1), f(material.fvd, 1), f(fmd, 2), f(fvd, 2)];
  const [bText, hText] = [f(b, 0), f(h, 0)];
  let html = '';
  let n = 1;
  html += actionsStep(actions, decimals, step);
  n++;
  let body = givenSrc(timberStrengthText(grade, material), lookupRef(hbtStrength(grade)))
    + given(tr`η<sub>w</sub> = ${etaW < 1 ? etaW : '1.0'} (${exposureText}), η<sub>t</sub> = 1.0, k<sub>h</sub> nicht angesetzt`)
    + (etaW < 1
      ? res(`f_{m,d} = ${fmd1} \\cdot ${etaW} ${rel(num(fmd1) * etaW, fmd2)} ${uu(fmd2, 'N/mm^2')},\\qquad f_{v,d} = ${fvd1} \\cdot ${etaW} ${rel(num(fvd1) * etaW, fvd2)} ${uu(fvd2, 'N/mm^2')}`)
      : res(`f_{m,d} = ${uu(fmd2, 'N/mm^2')},\\qquad f_{v,d} = ${uu(fvd2, 'N/mm^2')}`));
  const moist = etaW < 1 ? t('; bei Feuchte mit η<sub>w</sub> abgemindert') : '';
  body += note(tr`Bemessungswerte nach SIA 265: f<sub>d</sub> = f<sub>k</sub> / γ<sub>M</sub> mit den charakteristischen Werten nach EN 338 (Vollholz, γ<sub>M</sub> = 1.7) bzw. EN 14080 (Brettschichtholz, γ<sub>M</sub> = 1.5); f<sub>v,d</sub> und f<sub>c,90,d</sub> sind Festwerte SIA 265 wie im Skript${moist}. Die Marke zeigt, wo man die Werte in den Holzbautabellen vergleichen kann.`);
  html += step(n++, t_('Festigkeiten'), escapeHtml(material.text), body);
  const mdText = f(actions.Md, d);
  const vdText = f(actions.Vd, d);
  const [hMText, hVText] = [upFixed(hM, 1), upFixed(hV, 1)];
  html += step(n++, t_('Erforderliche Höhe'), t_`b = ${bText} mm angenommen`,
    eq(`h_M = \\sqrt{\\dfrac{6 \\cdot M_d}{f_{m,d} \\cdot b}} = \\sqrt{\\dfrac{6 \\cdot ${mdText} \\cdot 10^6}{${fmd2} \\cdot ${bText}}} ${rel(Math.sqrt((6 * num(mdText) * 1e6) / (num(fmd2) * num(bText))), hMText)} ${hMText}${unit('mm')}`)
    + eq(`h_V = \\dfrac{1.5 \\cdot V_d}{f_{v,d} \\cdot b} = \\dfrac{1.5 \\cdot ${vdText} \\cdot 10^3}{${fvd2} \\cdot ${bText}} ${rel((1.5 * num(vdText) * 1e3) / (num(fvd2) * num(bText)), hVText)} ${hVText}${unit('mm')}`)
    + res(`\\text{${auto ? t('gewählt: ') : t('gewählt (von Hand): ')}} b/h = ${uu(`${bText}/${hText}`, 'mm')}`)
    + note(heightNote));
  const W = `W_${axis}`;
  const wText = f(r.W / 1e6, 3);
  const fmdR = f(r.fmd, 2);
  const mRdText = downFixed(r.mRd, 1);
  const vRdText = downFixed(r.vRd, 1);
  // W in 10⁶ mm³ mal f_m,d in N/mm² gibt 10⁶ Nmm = kNm; b · h · f_v,d / 1.5 in N, durch 1000 in kN
  html += step(n++, t_('Biegung'), '', withSketch(timberSectionSvg({ shape: 'rect', b, h }), tr`b/h = ${bText}/${hText} mm · Biegung um ${axis}: die Höhe h zählt im Quadrat.`,
    eq(`${W} = \\dfrac{b \\cdot h^2}{6} = \\dfrac{${bText} \\cdot ${hText}^2}{6} ${rel((num(bText) * num(hText) ** 2) / 6 / 1e6, wText)} ${wText} \\cdot 10^6${unit('mm^3')}`)
    + res(`M_{Rd} = ${W} \\cdot f_{m,d} = ${wText} \\cdot 10^6 \\cdot ${fmdR}\\,\\text{Nmm} ${rel(num(wText) * num(fmdR), mRdText)} ${uu(mRdText, 'kNm')}`)));
  html += step(n++, t_('Schub'), t_('am Lager'),
    res(`V_{Rd} = \\dfrac{b \\cdot h \\cdot f_{v,d}}{1.5} = \\dfrac{${bText} \\cdot ${hText} \\cdot ${fvd2}}{1.5}\\,\\text{N} ${rel((num(bText) * num(hText) * num(fvd2)) / 1.5 / 1000, vRdText)} ${uu(vRdText, 'kN')}`)
    + note(t('Im Rechteck ist die Schubspannung τ<sub>d</sub> = 1.5 · V<sub>d</sub> / (b · h) in der Mitte am grössten; umgestellt nach V folgt V<sub>Rd</sub>.')));
  const bearingProofs = [];
  const bearings = bearing ? bearing.list : [];
  if (bearings.length) {
    const fc90d = bearings[0].fc90d;
    const lAGiven = bearing.lAGiven;
    let body2 = givenSrc(etaW < 1
      ? tr`f<sub>c,90,d</sub> = ${f(fc90d, 2)} N/mm² (Festwert SIA 265, „generell“, mit η<sub>w</sub> = ${etaW})`
      : tr`f<sub>c,90,d</sub> = ${f(fc90d, 2)} N/mm² (Festwert SIA 265, „generell“)`, hbtPlain());
    const fcText = f(fc90d, 2);
    if (lAGiven) {
      const lAText = f(input.lA, 0);
      body2 += bearings.map((x) => {
        const rdText = f(x.Rd, d);
        const sigma = f(x.sigma, 2);
        return res(`\\sigma_{c,90,d,${x.name}} = \\dfrac{${x.name}_d}{b \\cdot l_A} = \\dfrac{${rdText} \\cdot 10^3}{${bText} \\cdot ${lAText}} ${rel((num(rdText) * 1e3) / (num(bText) * num(lAText)), sigma)} ${uu(sigma, 'N/mm^2')}`);
      }).join('');
      body2 += note(tr`Erforderlich wären l<sub>A</sub> ≥ ${ceilMm(bearing.lAerfMax)} mm.`);
      bearings.forEach((x) => bearingProofs.push(proofItem(t_`Querdruck ${x.name}`, `\\sigma_{c,90,d,${x.name}}`, 'f_{c,90,d}', x.sigma, fc90d, x.eta, 2)));
    } else {
      // nötige Länge mit einer Stelle, dann auf ganze mm aufgerundet (ein Mindestmass rundet man nicht ab)
      body2 += bearings.map((x) => {
        const rdText = f(x.Rd, d);
        const need = f(x.lAerf, 1);
        return res(`l_{A,${x.name}} \\ge \\dfrac{${x.name}_d}{b \\cdot f_{c,90,d}} = \\dfrac{${rdText} \\cdot 10^3}{${bText} \\cdot ${fcText}} ${rel((num(rdText) * 1e3) / (num(bText) * num(fcText)), need)} ${need}\\,\\text{mm} \\;\\rightarrow\\; ${uu(String(ceilMm(x.lAerf)), 'mm')}`);
      }).join('');
      body2 += note(t('Aus σ<sub>c,90,d</sub> = A<sub>d</sub> / (b · l<sub>A</sub>) ≤ f<sub>c,90,d</sub>: So lang muss der Balken mindestens aufliegen, aufgerundet auf ganze mm. Mit einer eingegebenen Auflagerlänge wird stattdessen die Pressung nachgewiesen.'));
    }
    if (input.bearingNote) body2 += note(input.bearingNote);
    html += step(n++, t_('Querdruck am Lager'), lAGiven ? t_`l<sub>A</sub> = ${f(input.lA, 0)} mm` : t_('nötige Auflagerlänge'), body2);
  }
  if (limit && r.sls) {
    // N/mm² · mm⁴ = Nmm² = 10⁻⁹ kNm²
    const eText = f(material.E, 0);
    const eiText = f(EI, 0);
    const eiCalc = (num(eText) * num(bText) * num(hText) ** 3) / 12 / 1e9;
    const EItext = `E_{0,mean} \\cdot I_${axis} = ${eText}\\,\\text{N/mm}^2 \\cdot \\dfrac{${bText} \\cdot ${hText}^3}{12} \\cdot 10^{-9} ${rel(eiCalc, eiText)} ${eiText}${unit('kNm^2')}`;
    html += deflectionStep(n++, r.sls, EItext, limit, 'timber', actions.gamma, step);
  }
  if (qSpan > 0) html += spanStep(n++, qSpan, r.mRd, r.vRd, step);
  html += proof(n++, [
    proofItem(t_('Biegung'), 'M_d', 'M_{Rd}', actions.Md, r.mRd, r.etaM, 1, true),
    proofItem(t_('Schub'), 'V_d', 'V_{Rd}', actions.Vd, r.vRd, r.etaV, 1, true),
    ...bearingProofs,
    ...deflectionProof(r.sls),
  ], (limit && !r.sls ? deflectionMissing() : '') + given(notCheckedText(true, !!r.sls)));
  return html;
}
