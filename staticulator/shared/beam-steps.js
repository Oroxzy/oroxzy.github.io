// Lösungsweg des Trägernachweises, gleich in StatiCulator Web und BeamSmith Web (Grundregel: gleiche Schritte,
// gleiche Formeln, gleiche Nachweiszeilen). Die Apps rechnen die Eingaben aus (beam-check.js) und geben ihre eigenen
// Schritt-Hüllen mit: hooks.step(nummer, titel, hinweis, inhalt) und hooks.proof(nummer, zeilen, extra) hängen
// „Warum?“-Boxen und Begriffe an (Erklärmodus), sonst wie shared/steps.js.
//   Stahl: 1 Bemessungsschnittgrössen · 2 Erforderliches Widerstandsmoment · 3 Gewählt: … · 4 Querkraft ·
//          5 Durchbiegung · (Grösste Spannweite) · Nachweis
//   Holz:  1 Bemessungsschnittgrössen · 2 Festigkeiten · 3 Erforderliche Höhe · 4 Biegung · 5 Schub ·
//          6 Querdruck am Auflager · 7 Durchbiegung · (Grösste Spannweite) · Nachweis
// Alle Werte sind selbst gerechnet (Profilwerte aus steel-sections.js, Holz aus timber-values.js); Seitenangaben
// (C5, HBT) stehen nur als Marke zum Nachschlagen an der Zeile. Profilwerte in den Einheiten von beam-check.js
// (A cm², I cm⁴, W cm³, Masse mm).
import { eq, res, note, given, givenSrc, eqSrc, resSrc, unit, underlined, checkMark, lookupRef, ratioText, percentText } from './steps.js';
import { fixed, escapeHtml, length } from './format.js';
import { c5Page, hbtPage } from './sources.js';
import { steelSectionSvg, timberSectionSvg } from './section-svg.js';
import { timberCharacteristic, GAMMA_M_TIMBER } from './timber-values.js';
import { GAMMA_M1, E_STEEL, maxSpan, governingDeflection, sectionKind } from './beam-check.js';
import { t, t_, tr } from './i18n.js';

const f = (value, digits) => fixed(value, digits);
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
// Verhältnis ergibt – z. B. 2.25 / 2.72 = 0.83 statt 2.3 / 2.7 = 0.83
export const proofItem = (label, numName, denName, num, den, eta, digits = 1) => {
  let d = digits;
  while (d < 3 && Number.isFinite(num) && Number.isFinite(den) && ratioText(Number(f(num, d)) / Number(f(den, d))) !== ratioText(eta)) d++;
  return { label, numName, denName, num: f(num, d), den: f(den, d), eta };
};

// Querschnittsskizze neben den Formeln (auf schmalen Bildschirmen darunter)
export function withSketch(svg, caption, body) {
  return `<div class="d-sec-wrap"><div class="d-sec-main">${body}</div><figure class="d-sec">${svg}<figcaption>${caption}</figcaption></figure></div>`;
}

// ---------- Ergebniskopf: kleine Bausteine ----------

// fails: Texte der nicht erfüllten Nachweise, schon übersetzt (die Apps bauen sie mit ihren Werten)
export function failText(fails) {
  return fails.length ? `<br><b class="d-warn">${tr`Nicht erfüllt: ${fails.join(', ')}`}</b>` : '';
}

// Nur die Durchbiegung fehlt (Biegung, Querkraft usw. erfüllt): Kopf orange statt rot, damit ein automatisch
// gewähltes Profil nicht wie ein Fehler aussieht. sls: serviceabilityChecks (eta der massgebenden Durchbiegung)
export function deflectionOnlyText(sls) {
  return tr`Tragsicherheit erfüllt, Durchbiegung ${percentText(sls.eta)} %`;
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
export function actionsStep(actions, decimals, step) {
  const mu = actions.perMetre ? 'kNm/m' : 'kNm';
  const vu = actions.perMetre ? 'kN/m' : 'kN';
  if (actions.manual) {
    return step(1, t_('Bemessungsschnittgrössen'), t_('von Hand'), res(`M_d = ${uu(f(actions.Md, decimals), mu)},\\qquad V_d = ${uu(f(actions.Vd, decimals), vu)}`));
  }
  const g = actions.gamma;
  const factor = Math.abs(g - 1) > 1e-9 ? `${f(g, 2)} \\cdot ` : '';
  const chain = (symbol, value, design, u) => (factor
    ? `\\gamma_F \\cdot |${symbol}|_{\\max} = ${factor}${f(Math.abs(value), decimals)} = ${uu(f(design, decimals), u)}`
    : `|${symbol}|_{\\max} = ${uu(f(design, decimals), u)}`);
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
    const direction = c.cantilever || c.up ? `\\ \\text{${c.up ? t('nach oben') : t('nach unten')}}` : '';
    body += res(`w_{\\text{${placeText(c.what)}}} = ${uu(f(c.w * 1000, 1), 'mm')}${direction}\\ {(x = ${f(c.x, 2)}\\,\\text{m})},\\qquad w_{zul} = \\dfrac{${c.cantilever ? `2 \\cdot ${f(c.length * 1000, 0)}` : f(c.length * 1000, 0)}}{${limit}} = ${length(c.allowed * 1000, 1)}${unit('mm')}`);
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
  return sls.checks.map((c) => proofItem(sls.checks.length > 1 ? deflectionLabel(c.what) : t_('Durchbiegung'), `w_{\\text{${placeText(c.what)}}}`, 'w_{zul}', c.w * 1000, c.allowed * 1000, c.w / c.allowed));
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
  if (vRd) body += eq(`l_V = \\dfrac{2 \\cdot V_{Rd}}{q_d} = \\dfrac{2 \\cdot ${f(vRd, 1)}}{${f(qd, 2)}} = ${f(s.lV, 2)}${unit('m')}`);
  body += eq(`l_M = \\sqrt{\\dfrac{8 \\cdot M_{Rd}}{q_d}} = \\sqrt{\\dfrac{8 \\cdot ${f(mRd, 1)}}{${f(qd, 2)}}} = ${f(s.lM, 2)}${unit('m')}`);
  body += res(`l_{\\max} = ${uu(f(s.l, 2), 'm')}\\quad (\\text{${s.governs === 'V' ? t('Schub massgebend') : t('Biegung massgebend')}})`);
  body += note(t('Aus V<sub>d</sub> = q<sub>d</sub>·l/2 ≤ V<sub>Rd</sub> und M<sub>d</sub> = q<sub>d</sub>·l²/8 ≤ M<sub>Rd</sub>. Die Durchbiegung ist dabei nicht berücksichtigt.'));
  return step(number, t_('Grösste Spannweite'), t_`Einfeldträger, q<sub>d</sub> = ${f(qd, 2)} kN/m`, body);
}

// ---------- Stahlträger ----------

// input: actions, decimals, profile (Profilwerte wie beam-check.js), name (Titel „Gewählt: …“, sonst profile.n),
// grade (für die Nachschlage-Marke C5), fy, chosen (steelBeam mit sls: serviceabilityChecks oder null), hint
// (Untertitel „Gewählt“), limit, qSpan, gradeNote (Hinweis zur Güte, BeamSmith: Profil ohne eigene Güte),
// sketch (eigene Querschnittsskizze, BeamSmith: Rundrohr, Katalogumriss), perMetre (Werte je Meter Wand),
// perMetreFrom ({ b mm, I cm⁴, W cm³, g kg/m } des Einzelprofils, das für die Spundwand je Meter umgerechnet ist)
export function steelBeamSteps(input, hooks) {
  const { actions, decimals, profile: p, chosen, grade, fy, hint, limit, qSpan = 0 } = input;
  const { step, proof } = hooks;
  const axis = chosen.axis === 'z' ? 'z' : 'y';
  const count = chosen.count > 1 ? chosen.count : 1;
  const tot = count > 1 ? ',tot' : '';
  const kind = chosen.plastic ? 'pl' : 'el';
  // Klasse 3, Doppel-T um y: W̄_y in Flanschmitte (beam-check.js)
  const bar = !!chosen.wBar;
  const W = bar ? `\\bar{W}_{y${tot}}` : `W_{${kind},${axis}${tot}}`;
  const wErfName = bar ? '\\bar{W}_{y,erf}' : `W_{${kind},${axis},erf}`;
  const wErf = chosen.wErf;
  const name = input.name || p.n;
  const perM = !!input.perMetre;
  const m = perM ? '/m' : '';
  const ref = lookupRef(c5Page(p.f, 'section', p.n, grade));
  // C5-Seite der Querschnittswiderstände zum Nachschlagen (M_Rd, V_Rd): C5 listet sie für ein Profil um y mit W_pl
  // (IPE, HEA, HEB, HEM je Güte, ohne die Klasse-3-Ausnahmen in sources.js)
  const rdRef = axis === 'y' && chosen.plastic && count === 1 && !input.perMetre ? lookupRef(c5Page(p.f, 'resistance', p.n, grade)) : null;
  const sketch = input.sketch || steelSectionSvg(p);
  let html = '';
  let n = 1;
  html += actionsStep({ ...actions, perMetre: perM }, decimals, step);
  n++;
  html += step(n++, t_('Erforderliches Widerstandsmoment'), '',
    given(`f<sub>y</sub> = ${fy} N/mm² = ${f(fy / 10, 1)} kN/cm², γ<sub>M1</sub> = ${GAMMA_M1} (SIA 263)`)
    + res(`${wErfName} = \\dfrac{M_d \\cdot \\gamma_{M1}}{f_y} = \\dfrac{${f(actions.Md * 100, 1)}\\,\\text{kNcm${m}} \\cdot ${GAMMA_M1}}{${f(fy / 10, 1)}\\,\\text{kN/cm}^2} = ${uu(f(wErf, 1), `cm^3${m}`)}`)
    + note(resistanceNote(chosen))
    + (input.gradeNote ? note(input.gradeNote) : ''));
  const enough = chosen.W >= wErf - 1e-9;
  const I = axis === 'z' ? p.Iz : p.Iy;
  const wEl = axis === 'z' ? p.Wz : p.Wy;
  const wPl = axis === 'z' ? p.Wplz : p.Wply;
  const values = [
    `I<sub>${axis}</sub> = ${f(I, 0)} cm⁴${m}`,
    `W<sub>el,${axis}</sub> = ${f(wEl, 1)} cm³${m}`,
    wPl > 0 ? `W<sub>pl,${axis}</sub> = ${f(wPl, 1)} cm³${m}` : '',
  ].filter(Boolean).join(', ');
  const per = perM ? t(' (je Meter Wand)') : count > 1 ? t(' (je Profil)') : '';
  const wLine = count > 1
    ? `${W} = ${count} \\cdot ${f(chosen.wOne, 2)} = ${f(chosen.W, 1)}${unit('cm^3')} ${enough ? '\\ge' : '<'} ${f(wErf, 1)}${unit('cm^3')}${checkMark(enough)}`
    : `${W} = ${f(chosen.W, 1)}${unit(`cm^3${m}`)} ${enough ? '\\ge' : '<'} ${f(wErf, 1)}${unit(`cm^3${m}`)}${checkMark(enough)}`;
  const cls = classLine(chosen);
  // Einzelprofil (Kanaldiele, Leichtprofil) in der Spundwand-Liste: auf 1 m Wand umgerechnet mit seiner Breite b
  const wall = input.perMetreFrom;
  const wallLine = wall
    ? given(tr`Einzelprofil, je Meter Wand umgerechnet mit der Breite b = ${f(wall.b, 0)} mm: I = ${f(wall.I, 1)} cm⁴ / ${f(wall.b / 1000, 3)} m = ${f(I, 1)} cm⁴/m, W<sub>el</sub> = ${f(wall.W, 2)} cm³ / ${f(wall.b / 1000, 3)} m = ${f(wEl, 1)} cm³/m, ${f(wall.g, 2)} kg/m / ${f(wall.b / 1000, 3)} m = ${f(p.g, 1)} kg/m²`)
    : '';
  const dims = `${sectionKind(p) === 'CHS' ? `D = ${mm(p.h)} mm, t = ${mm(p.t)} mm` : `h = ${f(p.h, 0)} mm, b = ${f(p.b, 0)} mm`}${bar ? `, t<sub>f</sub> = ${mm(p.tf)} mm` : ''}, ${values}, ${f(p.g, 1)} ${perM ? 'kg/m²' : 'kg/m'}`;
  html += step(n++, t_`Gewählt: ${escapeHtml(name)}`, hint,
    withSketch(sketch, axis === 'z' ? tr`${escapeHtml(p.n)} · Biegung um z (die schwache Achse). Masse in mm.` : tr`${escapeHtml(p.n)} · Biegung um y (die starke Achse). Masse in mm.`,
      givenSrc(tr`Profilwerte ${escapeHtml(p.n)}${per}: ${dims}`, ref)
      + wallLine
      + (cls ? given(chosen.class4 ? `<b class="d-warn">${cls}</b>` : cls) : '')
      + (bar ? eq(`\\bar{W}_y = \\dfrac{I_y}{(h - t_f)/2} = \\dfrac{${f(I, 0)}}{(${f(p.h / 10, 2)} - ${f(p.tf / 10, 2)})/2} = ${f(chosen.wBar, 1)}${unit('cm^3')}`) : '')
      + eq(wLine)
      // kNcm aus dem gezeigten W (eine Stelle), damit die Zeile mit den gezeigten Zahlen aufgeht
      + resRef(`M_{Rd} = \\dfrac{${W} \\cdot f_y}{\\gamma_{M1}} = \\dfrac{${f(chosen.W, 1)} \\cdot ${f(fy / 10, 1)}}{${GAMMA_M1}} = ${f((Number(f(chosen.W, 1)) * fy) / 10 / GAMMA_M1, 0)}\\,\\text{kNcm${m}} = ${uu(f(chosen.mRd, 1), `kNm${m}`)}`, rdRef)
      + (count > 1 ? note(tr`${count} gleiche Profile nebeneinander tragen gemeinsam: W, A<sub>v</sub>, I und das Eigengewicht zählen ${count}-fach.`) : '')
      + (perM ? note(t('Spundwand: Alle Querschnittswerte gelten für einen 1 m breiten Wandstreifen; die Lasten im System sind ebenfalls je Meter Wand.')) : '')));
  if (chosen.vRd) html += shearStep(n++, input, p, chosen, axis, count, ref, step, rdRef);
  if (limit && chosen.sls) {
    const EI = (count > 1 ? count : 1) * 2.1 * I;
    const EItext = count > 1
      ? `E \\cdot I_{${axis},tot} = ${f(E_STEEL / 10, 0)}\\,\\text{kN/cm}^2 \\cdot ${count} \\cdot ${f(I, 0)}\\,\\text{cm}^4 = ${f(EI, 0)}${unit('kNm^2')}`
      : `E \\cdot I_${axis} = ${f(E_STEEL / 10, 0)}\\,\\text{kN/cm}^2 \\cdot ${f(I, 0)}${unit(`cm^4${m}`)} = ${f(2.1 * I, 0)}${unit(`kNm^2${m}`)}`;
    html += deflectionStep(n++, chosen.sls, EItext, limit, 'steel', actions.gamma, step);
  }
  if (qSpan > 0) html += spanStep(n++, qSpan, chosen.mRd, chosen.vRd, step);
  const part = chosen.classPart;
  const noShear = !chosen.vRd && sectionKind(p) === null ? given(t('Querkraft: nicht nachgewiesen – für das Katalogprofil ist keine Schubfläche A<sub>v</sub> bekannt.')) : '';
  html += proof(n++, [
    proofItem(chosen.vRd || chosen.sls || chosen.class4 ? t_('Biegung') : '', 'M_d', 'M_{Rd}', actions.Md, chosen.mRd, chosen.etaM),
    chosen.vRd ? proofItem(t_('Querkraft'), 'V_d', 'V_{Rd}', actions.Vd, chosen.vRd, chosen.etaV) : null,
    ...deflectionProof(chosen.sls),
    chosen.class4 && part ? proofItem(t_('Querschnittsklasse'), part.tube ? '(d/t)' : '(c/t)', `(${part.tube ? 'd' : 'c'}/t)_{3}`, part.ratio, part.limit, chosen.classEta) : null,
  ], (limit && !chosen.sls ? deflectionMissing() : '') + noShear);
  return html;
}

// Querkraft: Schubfläche aus den Profilmassen (SIA 263 / EN 1993-1-1 6.2.6), A_v,erf und V_Rd
function shearStep(number, input, p, chosen, axis, count, ref, step, rdRef = null) {
  const { actions, decimals, fy } = input;
  const av = chosen.av;
  const avErf = (actions.Vd * GAMMA_M1 * Math.sqrt(3) * 10) / fy;
  const kind = sectionKind(p);
  const one = axis === 'z' && kind !== 'CHS' ? 'A_{v,y}' : 'A_v';
  const avName = count > 1 ? (axis === 'z' && kind !== 'CHS' ? 'A_{v,y,tot}' : 'A_{v,tot}') : one;
  const cm2 = `${f(chosen.avOne, 2)}${unit('cm^2')}`;
  let line;
  let how;
  if (kind === 'CHS') {
    line = `${one} = \\dfrac{2 \\cdot A}{\\pi} = \\dfrac{2 \\cdot ${f(p.A, 2)}}{\\pi} = ${cm2}`;
    how = t('Rundrohr: A<sub>v</sub> = 2 · A / π (SIA 263 / EN 1993-1-1 6.2.6).');
  } else if (kind === 'RHS') {
    line = axis === 'z'
      ? `${one} = \\dfrac{A \\cdot b}{b + h} = \\dfrac{${f(p.A, 2)} \\cdot ${f(p.b, 0)}}{${f(p.b, 0)} + ${f(p.h, 0)}} = ${cm2}`
      : `${one} = \\dfrac{A \\cdot h}{b + h} = \\dfrac{${f(p.A, 2)} \\cdot ${f(p.h, 0)}}{${f(p.b, 0)} + ${f(p.h, 0)}} = ${cm2}`;
    how = tr`Hohlprofil: Die beiden Wände in Richtung der Querkraft tragen, A<sub>v</sub> = A · ${axis === 'z' ? 'b' : 'h'} / (b + h) (SIA 263 / EN 1993-1-1 6.2.6).`;
  } else if (axis === 'z') {
    line = `${one} = 2 \\cdot b \\cdot t_f = 2 \\cdot ${mm(p.b)} \\cdot ${mm(p.tf)} = ${f(chosen.avOne * 100, 0)}\\,\\text{mm}^2 = ${cm2}`;
    how = t('Biegung um z: Die Querkraft wirkt parallel zu den Flanschen. Auf der sicheren Seite zählen nur die beiden Flansche, A<sub>v,y</sub> = 2 · b · t<sub>f</sub>.');
  } else {
    const r2 = kind === 'I' ? '2r' : 'r';
    line = `${one} = A - 2 \\cdot b \\cdot t_f + (t_w + ${r2}) \\cdot t_f = ${f(p.A * 100, 0)} - 2 \\cdot ${mm(p.b)} \\cdot ${mm(p.tf)} + (${mm(p.tw)} + ${kind === 'I' ? `2 \\cdot ${mm(p.r)}` : mm(p.r)}) \\cdot ${mm(p.tf)} = ${f(chosen.avOne * 100, 0)}\\,\\text{mm}^2 = ${cm2}`;
    how = kind === 'I'
      ? tr`A<sub>v</sub> nach SIA 263 / EN 1993-1-1 6.2.6 aus den Profilmassen: der Steg mit den Ausrundungen (t<sub>w</sub> + ${r2}).`
      : tr`A<sub>v</sub> nach SIA 263 / EN 1993-1-1 6.2.6 aus den Profilmassen: der Steg mit der Ausrundung (t<sub>w</sub> + ${r2}).`;
  }
  let area = kind === 'CHS' ? eq(line) : eqSrc(line, ref);
  if (count > 1) area += eq(`${avName} = ${count} \\cdot ${f(chosen.avOne, 2)} = ${f(av, 2)}${unit('cm^2')}`);
  const rolled = kind === 'I' || kind === 'U';
  const caption = axis === 'z'
    ? rolled
      ? tr`${escapeHtml(p.n)} · Biegung um z: die Flansche tragen die Querkraft. Masse in mm.`
      : tr`${escapeHtml(p.n)} · Biegung um z: die waagrechten Wände tragen die Querkraft. Masse in mm.`
    : rolled
      ? t('<b class="d-sec-hl-text">Gelb</b>: Schubfläche A<sub>v</sub> – vor allem der Steg trägt die Querkraft.')
      : kind === 'CHS' ? tr`${escapeHtml(p.n)} · die ganze Rohrwand trägt mit. Masse in mm.`
        : t('<b class="d-sec-hl-text">Gelb</b>: Schubfläche A<sub>v</sub> – die beiden senkrechten Wände tragen die Querkraft.');
  const sketch = input.sketch || steelSectionSvg(p, axis === 'z' ? {} : { highlight: 'shear' });
  return step(number, t_('Querkraft'), '', withSketch(sketch, caption,
    area
    + eq(`A_{v,erf} = \\dfrac{V_d \\cdot \\gamma_{M1} \\cdot \\sqrt{3}}{f_y} = \\dfrac{${f(actions.Vd, decimals)} \\cdot ${GAMMA_M1} \\cdot \\sqrt{3}}{${f(fy / 10, 1)}} = ${f(avErf, 2)}${unit('cm^2')}\\ ${av >= avErf - 1e-9 ? '\\le' : '>'}\\ ${avName} = ${f(av, 2)}${unit('cm^2')}`)
    + resRef(`V_{Rd} = \\dfrac{${avName} \\cdot f_y}{\\sqrt{3} \\cdot \\gamma_{M1}} = \\dfrac{${f(av, 2)} \\cdot ${f(fy / 10, 1)}}{\\sqrt{3} \\cdot ${GAMMA_M1}} = ${uu(f(chosen.vRd, 1), 'kN')}`, rdRef)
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
  let html = '';
  let n = 1;
  html += actionsStep(actions, decimals, step);
  n++;
  let body = givenSrc(timberStrengthText(grade, material), lookupRef(hbtStrength(grade)))
    + given(tr`η<sub>w</sub> = ${etaW < 1 ? etaW : '1.0'} (${exposureText}), η<sub>t</sub> = 1.0, k<sub>h</sub> nicht angesetzt`)
    + (etaW < 1
      ? res(`f_{m,d} = ${f(material.fmd, 1)} \\cdot ${etaW} = ${uu(f(fmd, 2), 'N/mm^2')},\\qquad f_{v,d} = ${f(material.fvd, 1)} \\cdot ${etaW} = ${uu(f(fvd, 2), 'N/mm^2')}`)
      : res(`f_{m,d} = ${uu(f(fmd, 2), 'N/mm^2')},\\qquad f_{v,d} = ${uu(f(fvd, 2), 'N/mm^2')}`));
  const moist = etaW < 1 ? t('; bei Feuchte mit η<sub>w</sub> abgemindert') : '';
  body += note(tr`Bemessungswerte nach SIA 265: f<sub>d</sub> = f<sub>k</sub> / γ<sub>M</sub> mit den charakteristischen Werten nach EN 338 (Vollholz, γ<sub>M</sub> = 1.7) bzw. EN 14080 (Brettschichtholz, γ<sub>M</sub> = 1.5); f<sub>v,d</sub> und f<sub>c,90,d</sub> sind Festwerte SIA 265 wie im Skript${moist}. Die Marke zeigt, wo man die Werte in den Holzbautabellen vergleichen kann.`);
  html += step(n++, t_('Festigkeiten'), escapeHtml(material.text), body);
  html += step(n++, t_('Erforderliche Höhe'), t_`b = ${f(b, 0)} mm angenommen`,
    eq(`h_M = \\sqrt{\\dfrac{6 \\cdot M_d}{f_{m,d} \\cdot b}} = \\sqrt{\\dfrac{6 \\cdot ${f(actions.Md, decimals)} \\cdot 10^6}{${f(fmd, 2)} \\cdot ${f(b, 0)}}} = ${f(hM, 1)}${unit('mm')}`)
    + eq(`h_V = \\dfrac{1.5 \\cdot V_d}{f_{v,d} \\cdot b} = \\dfrac{1.5 \\cdot ${f(actions.Vd, decimals)} \\cdot 10^3}{${f(fvd, 2)} \\cdot ${f(b, 0)}} = ${f(hV, 1)}${unit('mm')}`)
    + res(`\\text{${auto ? t('gewählt: ') : t('gewählt (von Hand): ')}} b/h = ${uu(`${f(b, 0)}/${f(h, 0)}`, 'mm')}`)
    + note(heightNote));
  const W = `W_${axis}`;
  html += step(n++, t_('Biegung'), '', withSketch(timberSectionSvg({ shape: 'rect', b, h }), tr`b/h = ${f(b, 0)}/${f(h, 0)} mm · Biegung um ${axis}: die Höhe h zählt im Quadrat.`,
    eq(`${W} = \\dfrac{b \\cdot h^2}{6} = \\dfrac{${f(b, 0)} \\cdot ${f(h, 0)}^2}{6} = ${f(r.W / 1e6, 3)} \\cdot 10^6${unit('mm^3')}`)
    + res(`M_{Rd} = ${W} \\cdot f_{m,d} = ${f(r.W / 1e6, 3)} \\cdot 10^6 \\cdot ${f(r.fmd, 2)}\\,\\text{Nmm} = ${uu(f(r.mRd, 1), 'kNm')}`)));
  html += step(n++, t_('Schub'), t_('am Auflager'),
    res(`V_{Rd} = \\dfrac{b \\cdot h \\cdot f_{v,d}}{1.5} = \\dfrac{${f(b, 0)} \\cdot ${f(h, 0)} \\cdot ${f(fvd, 2)}}{1.5}\\,\\text{N} = ${uu(f(r.vRd, 1), 'kN')}`)
    + note(t('Im Rechteck ist die Schubspannung τ<sub>d</sub> = 1.5 · V<sub>d</sub> / (b · h) in der Mitte am grössten; umgestellt nach V folgt V<sub>Rd</sub>.')));
  const bearingProofs = [];
  const bearings = bearing ? bearing.list : [];
  if (bearings.length) {
    const fc90d = bearings[0].fc90d;
    const lAGiven = bearing.lAGiven;
    let body2 = givenSrc(etaW < 1
      ? tr`f<sub>c,90,d</sub> = ${f(fc90d, 2)} N/mm² (Festwert SIA 265, „generell“, mit η<sub>w</sub> = ${etaW})`
      : tr`f<sub>c,90,d</sub> = ${f(fc90d, 2)} N/mm² (Festwert SIA 265, „generell“)`, lookupRef(hbtPlain()));
    if (lAGiven) {
      body2 += bearings.map((x) => res(`\\sigma_{c,90,d,${x.name}} = \\dfrac{${x.name}_d}{b \\cdot l_A} = \\dfrac{${f(x.Rd, decimals)} \\cdot 10^3}{${f(b, 0)} \\cdot ${f(input.lA, 0)}} = ${uu(f(x.sigma, 2), 'N/mm^2')}`)).join('');
      body2 += note(tr`Erforderlich wären l<sub>A</sub> ≥ ${f(bearing.lAerfMax, 0)} mm.`);
      bearings.forEach((x) => bearingProofs.push(proofItem(t_`Querdruck ${x.name}`, `\\sigma_{c,90,d,${x.name}}`, 'f_{c,90,d}', x.sigma, fc90d, x.eta, 2)));
    } else {
      body2 += bearings.map((x) => res(`l_{A,${x.name}} \\ge \\dfrac{${x.name}_d}{b \\cdot f_{c,90,d}} = \\dfrac{${f(x.Rd, decimals)} \\cdot 10^3}{${f(b, 0)} \\cdot ${f(fc90d, 2)}} = ${uu(f(x.lAerf, 0), 'mm')}`)).join('');
      body2 += note(t('Aus σ<sub>c,90,d</sub> = A<sub>d</sub> / (b · l<sub>A</sub>) ≤ f<sub>c,90,d</sub>: So lang muss das Auflager mindestens sein. Mit einer eingegebenen Auflagerlänge wird stattdessen die Pressung nachgewiesen.'));
    }
    if (input.bearingNote) body2 += note(input.bearingNote);
    html += step(n++, t_('Querdruck am Auflager'), lAGiven ? t_`l<sub>A</sub> = ${f(input.lA, 0)} mm` : t_('nötige Auflagerlänge'), body2);
  }
  if (limit && r.sls) {
    const EItext = `E_{0,mean} \\cdot I_${axis} = ${f(material.E, 0)}\\,\\text{N/mm}^2 \\cdot \\dfrac{${f(b, 0)} \\cdot ${f(h, 0)}^3}{12} = ${f(EI, 0)}${unit('kNm^2')}`;
    html += deflectionStep(n++, r.sls, EItext, limit, 'timber', actions.gamma, step);
  }
  if (qSpan > 0) html += spanStep(n++, qSpan, r.mRd, r.vRd, step);
  html += proof(n++, [
    proofItem(t_('Biegung'), 'M_d', 'M_{Rd}', actions.Md, r.mRd, r.etaM),
    proofItem(t_('Schub'), 'V_d', 'V_{Rd}', actions.Vd, r.vRd, r.etaV),
    ...bearingProofs,
    ...deflectionProof(r.sls),
  ], limit && !r.sls ? deflectionMissing() : '');
  return html;
}
