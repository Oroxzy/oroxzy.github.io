// Schaler – Lösungsweg (HTML mit KaTeX über shared/steps.js). Titel und Texte kommen schon übersetzt (L), die
// gemeinsamen Bausteine schlagen sie nur nach.
import { step, eq, res, note as noteRaw, given as givenRaw, underlined, unit, proofLine, why as whyRaw, relation, approxMark, roundingNote } from '../shared/steps.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import './shared-lang.js';
import { DIN_CLASSES, isFlowing, rateMethod } from './pressure.js';
import { TIES } from './formwork.js';
import { nm, docLabel, pageRef, DESIGN_FACTOR, DOCS, SHEETS, SHEET_KMOD, SHEET_GAMMA_M, refLoad, refLever, frameGap, frameReach, stackText, MAKER_WALERS } from './catalog.js';
import { G_ACC } from './buoyancy.js';
import { subs } from './result-kit.js';

const f = (v, d = 2) => fixed(v, d);
// Kraft, mit der ein Anker ausfiel (formwork.js tensionOnly), für Meldung und Lösungsweg: „−18.42“, Werte um null
// „unter 0.01“ statt „0.00“
export const dropValue = (R) => (Math.abs(R) < 0.005 ? L('unter 0.01', 'below 0.01') : f(R).replace(/^-/, '−'));

// Zahl als Glied einer Summe oder eines Produkts: negativ in Klammern („+ (−1.74)“ statt „+ -1.74“)
const fp = (v, d = 2) => (fixed(v, d).startsWith('-') ? `(${fixed(v, d)})` : fixed(v, d));
// Zeit mit vier gültigen Ziffern (T_b kann sehr klein sein: 0.05783 h statt 0.058 h)
// gezeigte Zahl als Wert, für relation(): „(-3.41)“ → −3.41
const sn = (s) => Number(String(s).replace(/[()]/g, ''));
export const sig4 = (v) => fixed(v, Math.min(6, Math.max(3, 3 - Math.floor(Math.log10(Math.abs(v) || 1)))));
// Eingabewert so genau wie getippt: mindestens d Stellen, mehr nur wenn nötig (höchstens 6). Angaben des Auftriebs
// (Opus-Prüfung 26.12., B1): vorher stand 0.125 als „0.13“ und g = 0.004 kg/m als „0.00“ da, die eingesetzten Zahlen
// ergaben die gezeigte Rechnung nicht.
export const fv = (v, d = 2) => {
  for (let k = d; k < 6; k++) if (Math.abs(Number(fixed(v, k)) - v) <= 1e-9 * Math.max(1, Math.abs(v))) return fixed(v, k);
  return fixed(v, 6);
};
// Länge in m: zwei Stellen, drei, wenn sie nicht auf den Zentimeter aufgeht (Ankerlage 0.575 m, Strebe h_d = 1.865 m).
// Sonst ergeben die eingesetzten Zahlen nicht die gezeigte Rechnung.
const fm = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? f(v, 2) : f(v, 3));

// Indizes im Fliesstext: „t_E“, „F_zul“, „f_m,d“ → t<sub>E</sub> … (nur in Texten der App, nicht in Namen)
// Fusszeiger der Formelzeichen: zulässig/erforderlich, auf Englisch permissible/required
// (aufrecht gesetzt wie alle Wort-Indizes: \max, \text{Schalhaut} …)
const ZUL = () => L('\\text{zul}', '\\text{lim}');
const ERF = () => L('\\text{erf}', '\\text{req}');
// Opus-Prüfung 26.12., F3: zulässige Herstellerwerte (Anker, Doka-Riegel, Stützbock, p_zul) enthalten γ_F = 1.5 – bei
// γ_F > 1.5 im Verhältnis 1.5/γ_F verschärft (k = γ_F/1.5). Im Nenner: Wert · 1.5/γ_F, Name mit Faktor
const sharp = (k) => k > 1 + 1e-9;
const zulDen = (value, name, k) => (sharp(k) ? { den: value / k, denName: `${name} \\cdot 1.5/\\gamma_F` } : { den: value, denName: name });
const ZUL_WHAT = { F: ['Die zulässige Tragkraft', 'permissible capacity'], p: ['Der zulässige Frischbetondruck', 'permissible fresh concrete pressure'], q: ['Die zulässige Riegellast', 'permissible waler load'] };
const zulNote = (k, gF, kind, value, unitText) => (sharp(k) ? note(L(`γ_F = ${f(gF)} &gt; 1.5: ${ZUL_WHAT[kind][0]} des Herstellers ist mit 1.5 ermittelt und wird im Verhältnis 1.5/γ_F verschärft: ${f(value, value % 1 ? 1 : 0)} · 1.5/${f(gF)} = ${f((value * 1.5) / gF)} ${unitText}.`, `γ_F = ${f(gF)} &gt; 1.5: the manufacturer’s ${ZUL_WHAT[kind][1]} is derived with 1.5 and is reduced in the ratio 1.5/γ_F: ${f(value, value % 1 ? 1 : 0)} · 1.5/${f(gF)} = ${f((value * 1.5) / gF)} ${unitText}.`)) : '');
export { subs };

// Abstand „rechnen“ durch Gurt bzw. Ebenheit verkleinert (byWaler aus formwork.js): Namen des Massgebenden und
// Auslastung beim Abstand aus dem Anker bzw. Bock
// Auf die Wandlänge begrenzter Ankerabstand (formwork.js capSpacing): der Abstand, den der Anker allein erlaubte, als
// Text – a_erf = F_zul / R, gerundet wie in der Formelzeile des Lösungswegs. Derselbe Text in Kopf, Meldung und
// Lösungsweg (Änderungsprüfung 5, Fund 3: dort standen 5.46, 14.89 und 14.85 m nebeneinander).
export const reqText = (v) => f(v);
export function byWalerText(bw) {
  const gw = bw.panel ? L('Riegel', 'waler') : L('Gurt', 'waler');
  const names = bw.by.map((k) => (k === 'waler' ? gw : L('Ebenheit', 'flatness'))).join(L(' und ', ' and '));
  const pc = (x) => `${Math.round(x * 100)} %`;
  const was = [`${gw} ${pc(bw.etaW0)}`, ...(bw.etaF0 !== null ? [`${L('Ebenheit', 'flatness')} ${pc(bw.etaF0)}`] : [])].join(', ');
  // TA10: ganze Sätze mit Artikel; die Ebenheit „hält“ nicht, sie ist eingehalten oder nicht. Genannt wird jedes Teil,
  // das beim Abstand aus dem Anker bzw. Bock durchfiele (auch das nicht massgebende)
  const wFails = bw.by.includes('waler') || bw.etaW0 > 1 + 1e-9;
  const fFails = bw.by.some((k) => k !== 'waler') || (bw.etaF0 !== null && bw.etaF0 > 1 + 1e-9);
  const fail = [wFails ? L(`hielte ${bw.panel ? 'der Riegel' : 'der Gurt'} nicht`, 'the waler would not hold') : '', fFails ? L('wäre die Ebenheit nicht eingehalten', 'the flatness would not be met') : ''].filter(Boolean).join(L(' und ', ' and '));
  const namesAcc = bw.by.map((k) => (k === 'waler' ? L(bw.panel ? 'den Riegel' : 'den Gurt', 'the waler') : L('die Ebenheit', 'the flatness'))).join(L(' und ', ' and '));
  return { gw, names, was, fail, namesAcc };
}
const given = (html) => givenRaw(subs(html));
// „Warum?“-Box: Absätze mit Indizes wie die Notizen
const why = (summary, paragraphs) => whyRaw(summary, paragraphs.map((p) => (typeof p === 'string' ? subs(p) : p)));
const note = (html) => noteRaw(subs(html));
const u = unit;

export const CONSISTENCY_NAMES = {
  fluid: ['flüssig', 'fluid'],
  softPlastic: ['weichplastisch', 'soft plastic'],
  plastic: ['plastisch', 'plastic'],
  stiffPlastic: ['steifplastisch', 'stiff plastic'],
  stiff: ['steif', 'stiff'],
};
export const consistencyName = (id) => L(...(CONSISTENCY_NAMES[id] || [id, id]));

export const METHOD_NAMES = {
  din: ['DIN 18218', 'DIN 18218'],
  es: ['Ertingshausen/Specht', 'Ertingshausen/Specht'],
  hydro: ['voll hydrostatisch', 'fully hydrostatic'],
  liquid: ['Flüssigkeit', 'Liquid'],
};
export const methodName = (id) => L(...(METHOD_NAMES[id] || [id, id]));
// Abhilfe bei zu hohem Druck: langsamer betonieren hilft nur, wo der Druck von v abhängt (DIN 18218,
// Ertingshausen/Specht); voll hydrostatisch nur niedrigere Abschnitte, bei Flüssigkeit weniger hoch füllen (TA1, TA8)
export const slowerText = (method) => (method === 'liquid' ? L('Weniger hoch füllen', 'Fill to a lower level')
  : rateMethod(method) ? L('Langsamer betonieren (kleineres v)', 'Pour more slowly (smaller v)')
  : L('In niedrigeren Abschnitten betonieren', 'Pour in lower lifts'));
export const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// ---------- Schalungsdruck ----------

export function pressureSolution(model, r, { explain = false } = {}) {
  const approx = approxMark();
  const parts = [];
  let n = 0;
  const add = (title, hint, body) => parts.push(step(++n, title, hint, body));
  const p = model.pressure;
  const pr = r.pressure;
  // Stütze: je m Seitenbreite (wie das Kurzergebnis), Wand: je m Wandlänge
  const perM = p.plan.kind === 'column' ? L('je m Seitenbreite', 'per m of side width') : L('je m Wandlänge', 'per m of wall length');

  // 1. Steiggeschwindigkeit
  if (r.rate && r.rate.mode !== 'direct') {
    let body = '';
    const plan = r.plan;
    if (r.rate.mode === 'bucket') {
      body += given(L(`Kübel ${f(p.rate.bucketVolume)} m³ alle ${f(p.rate.bucketMinutes, 0)} min`, `Bucket ${f(p.rate.bucketVolume)} m³ every ${f(p.rate.bucketMinutes, 0)} min`));
      body += eq(`Q_b = V_K \\cdot \\dfrac{60}{t_K} = ${f(p.rate.bucketVolume)} \\cdot \\dfrac{60}{${f(p.rate.bucketMinutes, 0)}} = ${f(r.rate.Q)}${u('m^3/h')}`);
    } else {
      body += given(L(`Betonierleistung Q_b = ${f(r.rate.Q)} m³/h`, `Placing rate Q_b = ${f(r.rate.Q)} m³/h`));
    }
    body += plan.kind === 'column'
      ? eq(`A = a \\cdot b = ${f(plan.a)} \\cdot ${f(plan.b)} = ${f(plan.A, 4)}${u('m^2')}`)
      : eq(`A = L \\cdot d = ${f(plan.L)} \\cdot ${f(plan.d)} = ${f(plan.A, 3)}${u('m^2')}`);
    body += eq(`V_b = A \\cdot H = ${f(plan.A, plan.kind === 'column' ? 4 : 3)} \\cdot ${f(r.H)} ${relation(sn(f(plan.A, plan.kind === 'column' ? 4 : 3)) * sn(f(r.H)), f(r.rate.V, 3))} ${f(r.rate.V, 3)}${u('m^3')}`);
    body += eq(`T_b = \\dfrac{V_b}{Q_b} = \\dfrac{${f(r.rate.V, 3)}}{${f(r.rate.Q)}} ${relation(Number(f(r.rate.V, 3)) / Number(f(r.rate.Q)), sig4(r.rate.T))} ${sig4(r.rate.T)}${u('h')}`);
    body += res(`v = \\dfrac{H}{T_b} = \\dfrac{${f(r.H)}}{${sig4(r.rate.T)}} ${relation(Number(f(r.H)) / Number(sig4(r.rate.T)), f(r.rate.v))} ${underlined(`${f(r.rate.v)}${u('m/h')}`)}`);
    add(L('Steiggeschwindigkeit', 'Rate of rise'), L('Betonmenge, Betonierdauer, v = H/T', 'Concrete volume, placing time, v = H/T'), body);
  }

  // 2. Maximaler Druck
  {
    let body = '';
    const cap = () => {
      if (pr.vOut) {
        // RA1: über 7 m/h gelten die Gleichungen für F1–F4 nicht mehr – der grösstmögliche Wert ist γ·H
        body += eq(`\\gamma \\cdot H = ${f(pr.gamma, 1)} \\cdot ${f(r.H)} = ${f(pr.hydro)}${u('kN/m^2')}`);
        body += note(L(`v = ${f(pr.v)} m/h > 7 m/h: Die Gleichungen für F1–F4 gelten nur bis 7 m/h (Leseprobe „Schalungsplanung“, Kap. 2.4, S. 36). Angesetzt ist der grösstmögliche Wert, der hydrostatische Druck γ·H (ebd., S. 37).`, `v = ${f(pr.v)} m/h > 7 m/h: the equations for F1–F4 apply only up to 7 m/h (sample chapter “Schalungsplanung”, ch. 2.4, p. 36). The largest possible value is used, the hydrostatic pressure γ·H (ibid., p. 37).`));
      } else if (pr.capped) {
        body += eq(`\\gamma \\cdot H = ${f(pr.gamma, 1)} \\cdot ${f(r.H)} = ${f(pr.hydro)}${u('kN/m^2')} < ${f(pr.raw)}${u('kN/m^2')}`);
        body += note(L('Der Druck kann nie grösser sein als hydrostatisch: Es gilt γ·H.', 'The pressure can never exceed the hydrostatic value: γ·H governs.'));
      } else if (p.method !== 'hydro' && p.method !== 'liquid') {
        body += note(L(`Höchstens hydrostatisch: γ·H = ${f(pr.gamma, 1)} · ${f(r.H)} = ${f(pr.hydro)} kN/m² – nicht massgebend.`, `At most hydrostatic: γ·H = ${f(pr.gamma, 1)} · ${f(r.H)} = ${f(pr.hydro)} kN/m² – does not govern.`));
      }
    };
    if (p.method === 'din') {
      const c = DIN_CLASSES[pr.cls];
      if (p.rate.mode === 'direct') body += given(`v = ${f(pr.v)} m/h`);
      body += given(isFlowing(pr.cls)
        ? L(`Konsistenz ${pr.cls}: C = ${f(c.C, 1)}, Mindestwert ${c.min} kN/m²`, `Consistency ${pr.cls === 'SVB' ? 'SCC' : pr.cls}: C = ${f(c.C, 1)}, minimum ${c.min} kN/m²`)
        : L(`Konsistenz ${pr.cls}: A = ${c.A}, B = ${c.B}, Mindestwert ${c.min} kN/m²`, `Consistency ${pr.cls}: A = ${c.A}, B = ${c.B}, minimum ${c.min} kN/m²`));
      const k1 = pr.k1;
      if (k1.how === 'table') body += given(L(`Erstarrungsende t_E = ${f(k1.tE, 0)} h → K₁ = ${f(k1.value)} (Tabellenwert)`, `Final setting time t_E = ${f(k1.tE, 0)} h → K₁ = ${f(k1.value)} (table value)`));
      else if (k1.how === 'below') body += given(L(`t_E = ${f(k1.tE, 1)} h < 5 h → K₁ = 1.00 (Wert für 5 h)`, `t_E = ${f(k1.tE, 1)} h < 5 h → K₁ = 1.00 (value for 5 h)`));
      else body += eq(isFlowing(pr.cls) ? `K_1 = \\dfrac{t_E}{5} = \\dfrac{${f(k1.tE, 1)}}{5} = ${f(k1.value, 3)}` : `K_1 = 1 + ${c.k} \\cdot (t_E - 5) = 1 + ${c.k} \\cdot (${f(k1.tE, 1)} - 5) = ${f(k1.value, 3)}`);
      const kText = f(k1.value, k1.how === 'table' || k1.how === 'below' ? 2 : 3);
      // „≈“, wenn die gezeigten Zahlen (v mit zwei Stellen) nicht genau das gezeigte Ergebnis geben (v = 0.5556 m/h)
      const vS = Number(f(pr.v));
      body += isFlowing(pr.cls)
        ? eq(`\\sigma_{hk} = ${c.B} + C \\cdot v \\cdot K_1 = ${c.B} + ${c.C} \\cdot ${f(pr.v)} \\cdot ${kText} ${relation(c.B + c.C * vS * Number(kText), f(pr.withK))} ${f(pr.withK)}${u('kN/m^2')}`)
        : eq(`\\sigma_{hk} = (A \\cdot v + B) \\cdot K_1 = (${c.A} \\cdot ${f(pr.v)} + ${c.B}) \\cdot ${kText} ${relation((c.A * vS + c.B) * Number(kText), f(pr.withK))} ${f(pr.withK)}${u('kN/m^2')}`);
      if (pr.atMin) body += note(L(`Kleiner als der Mindestwert: σ = ${c.min} kN/m².`, `Below the minimum: σ = ${c.min} kN/m².`));
      if (Math.abs(pr.lambda - 1) > 1e-9) body += eq(`\\lambda = \\dfrac{\\gamma_c}{25} = \\dfrac{${f(pr.gamma, 1)}}{25} = ${f(pr.lambda, 3)}`);
      const t = pr.temp;
      if (t && !t.off) {
        if (t.small) body += note(L(`Einbautemperatur weicht höchstens 1 K von der Referenz ab: keine Anpassung.`, `Placing temperature within 1 K of the reference: no adjustment.`));
        else if (t.dT > 0) body += eq(`f_T = 1 - 0.03 \\cdot ${f(t.dT, 1)} = ${f(1 - 0.03 * t.dT, 3)}${t.capped ? ' \\rightarrow 0.70' : ''}`);
        else body += eq(`f_T = 1 + ${f(t.rate, 2)} \\cdot ${f(-t.dT, 1)} = ${f(t.factor, 3)}`);
      }
      const factors = [];
      if (Math.abs(pr.lambda - 1) > 1e-9) factors.push(f(pr.lambda, 3));
      if (t && !t.off && !t.small) factors.push(f(t.factor, 3));
      const scaled = pr.tempMin ? pr.scaled : pr.raw;
      if (factors.length) body += eq(`\\sigma_{hk} = ${f(pr.sigma0)} \\cdot ${factors.join(' \\cdot ')} ${relation(factors.reduce((q, x) => q * sn(x), sn(f(pr.sigma0))), f(scaled))} ${f(scaled)}${u('kN/m^2')}`);
      // Rechenrunde 24.12. (2), Punkt 5: Mindestwert auch nach dem Abschlag (Annahme)
      if (pr.tempMin) body += note(L(`Annahme: Mindestwert auch nach Temperatur-Abschlag angenommen – σ = ${f(pr.raw)} kN/m²${Math.abs(pr.lambda - 1) > 1e-9 ? ` (${c.min} · λ)` : ''} statt ${f(scaled)} kN/m². Die Norm nennt den Mindestwert an der Grundformel; ob er nach dem Abschlag gilt, ist ohne Normtext nicht belegt (sichere Seite).`, `Assumption: the minimum is taken to apply after the temperature reduction as well – σ = ${f(pr.raw)} kN/m²${Math.abs(pr.lambda - 1) > 1e-9 ? ` (${c.min} · λ)` : ''} instead of ${f(scaled)} kN/m². The standard states the minimum at the basic formula; whether it applies after the reduction is not documented without the standard text (safe side).`));
      cap();
      if (explain) body += methodWhy('din');
      body += res(`\\sigma_{hk,\\max} = ${underlined(`${f(pr.sigma)}${u('kN/m^2')}`)}`);
      body += note(isFlowing(pr.cls)
        ? L('Formel nach DIN 18218:2010, Tabelle 1, wiedergegeben bei Schmitt 2017, Tab. 2-3, und Gamil et al. 2021, Gl. (6); K₁ nach Tabelle 2 (Leseprobe „Schalungsplanung“, Kap. 2.4).', 'Formula to DIN 18218:2010, table 1, as given by Schmitt 2017, tab. 2-3, and Gamil et al. 2021, eq. (6); K₁ to table 2 (sample chapter “Schalungsplanung”, ch. 2.4).')
        : L('Formeln und K₁ nach DIN 18218:2010, Tabellen 1 und 2 (Quelle: Leseprobe „Schalungsplanung“, Kap. 2.4).', 'Formulas and K₁ to DIN 18218:2010, tables 1 and 2 (source: sample chapter “Schalungsplanung”, ch. 2.4).'));
      add(L('Frischbetondruck nach DIN 18218', 'Fresh concrete pressure to DIN 18218'), L('Konsistenz, Erstarrungsende, Grenzen', 'Consistency, setting time, limits'), body);
    } else if (p.method === 'es') {
      if (p.rate.mode === 'direct') body += given(`v = ${f(pr.v)} m/h`);
      const k = pr.k;
      if (k.how === 'interp') {
        body += given(L(`${consistencyName(p.es.consistency)}, T = ${f(p.es.temp, 1)} °C (zwischen ${k.t0} und ${k.t1} °C)`, `${consistencyName(p.es.consistency)}, T = ${f(p.es.temp, 1)} °C (between ${k.t0} and ${k.t1} °C)`));
        body += eq(`K = ${f(k.k0)} + (${f(k.k1)} - ${f(k.k0)}) \\cdot \\dfrac{${f(p.es.temp, 1)} - ${k.t0}}{${k.t1 - k.t0}} = ${f(k.value, 3)}`);
      } else {
        body += given(L(`${consistencyName(p.es.consistency)}, T = ${f(p.es.temp, 1)} °C → K = ${f(k.value)}${k.how === 'table' ? '' : ' (Randwert der Tabelle)'}`, `${consistencyName(p.es.consistency)}, T = ${f(p.es.temp, 1)} °C → K = ${f(k.value)}${k.how === 'table' ? '' : ' (edge value of the table)'}`));
      }
      const kS = f(k.value, k.how === 'interp' ? 3 : 2);
      body += eq(`P = (7.5 \\cdot v + 21) \\cdot K = (7.5 \\cdot ${f(pr.v)} + 21) \\cdot ${kS} ${relation((7.5 * Number(f(pr.v)) + 21) * Number(kS), f(pr.raw))} ${f(pr.raw)}${u('kN/m^2')}`);
      cap();
      if (explain) body += methodWhy('es');
      body += res(`\\sigma_{\\max} = ${underlined(`${f(pr.sigma)}${u('kN/m^2')}`)}`);
      add(L('Frischbetondruck nach Ertingshausen/Specht', 'Fresh concrete pressure after Ertingshausen/Specht'), L('Konsistenz und Betontemperatur', 'Consistency and concrete temperature'), body);
    } else if (p.method === 'hydro') {
      body += note(L('Voller hydrostatischer Druck, z. B. bei Aussenrüttlern, von unten gepumptem Beton oder sehr schnellem Betonieren.', 'Full hydrostatic pressure, e.g. with external vibrators, concrete pumped from below or very fast placing.'));
      if (explain) body += methodWhy('hydro');
      body += res(`\\sigma_{\\max} = \\gamma_c \\cdot H = ${f(pr.gamma, 1)} \\cdot ${f(r.H)} = ${underlined(`${f(pr.sigma)}${u('kN/m^2')}`)}`);
      add(L('Hydrostatischer Frischbetondruck', 'Hydrostatic fresh concrete pressure'), '', body);
    } else {
      if (explain) body += methodWhy('liquid');
      body += res(`\\sigma_{\\max} = \\gamma \\cdot h_F = ${f(pr.gamma, 1)} \\cdot ${f(pr.level)} = ${underlined(`${f(pr.sigma)}${u('kN/m^2')}`)}`);
      add(L('Flüssigkeitsdruck', 'Liquid pressure'), L('linear bis zum Spiegel', 'linear up to the surface'), body);
    }
  }

  // 3. Druckbild und Resultierende
  {
    let body = '';
    const surface = p.method === 'liquid' ? pr.level : r.H;
    if (rateMethod(p.method)) {
      body += eq(`h_s = \\dfrac{\\sigma_{\\max}}{\\gamma} = \\dfrac{${f(pr.sigma)}}{${f(pr.gamma, 1)}} ${relation(sn(f(pr.sigma)) / sn(f(pr.gamma, 1)), f(pr.hs, 3))} ${f(pr.hs, 3)}${u('m')}`);
      if (p.method === 'din') {
        body += eq(`h_E = v \\cdot t_E = ${f(pr.v)} \\cdot ${f(p.din.tE, 1)} ${relation(Number(f(pr.v)) * Number(f(p.din.tE, 1)), f(pr.hE))} ${f(pr.hE)}${u('m')}`);
        body += note(pr.hE < r.H - 1e-9
          ? L('h_E < H: Das Druckbild wandert mit dem Betonspiegel nach oben. Bemessen wird mit der Umhüllenden (bis h_s linear, darunter konstant).', 'h_E < H: the pressure diagram moves up with the concrete surface. Design uses the envelope (linear down to h_s, constant below).')
          : L('h_E ≥ H: Der Beton erstarrt nicht vor dem Ende des Betonierens.', 'h_E ≥ H: the concrete does not set before placing ends.'));
      }
    }
    const parts2 = r.resultants.parts;
    const names = [];
    parts2.forEach((pt, i) => {
      const name = `F_{${i + 1}}`;
      names.push(name);
      const h = pt.y1 - pt.y0;
      if (pt.kind === 'rect') body += eq(`${name} = \\sigma \\cdot ${f(h, 3)} = ${f(pt.p0)} \\cdot ${f(h, 3)} ${relation(sn(f(pt.p0)) * sn(f(h, 3)), f(pt.F))} ${f(pt.F)}${u('kN/m')} \\qquad y = ${f(pt.y, 3)}${u('m')}`);
      else if (pt.kind === 'tri') body += eq(`${name} = \\dfrac{1}{2} \\cdot ${f(Math.max(pt.p0, pt.p1))} \\cdot ${f(h, 3)} ${relation(0.5 * sn(f(Math.max(pt.p0, pt.p1))) * sn(f(h, 3)), f(pt.F))} ${f(pt.F)}${u('kN/m')} \\qquad y = ${f(pt.y, 3)}${u('m')}`);
      else body += eq(`${name} = \\dfrac{${f(pt.p0)} + ${f(pt.p1)}}{2} \\cdot ${f(h, 3)} ${relation(((sn(f(pt.p0)) + sn(f(pt.p1))) / 2) * sn(f(h, 3)), f(pt.F))} ${f(pt.F)}${u('kN/m')} \\qquad y = ${f(pt.y, 3)}${u('m')}`);
    });
    if (names.length > 1) body += res(`F = ${names.join(' + ')} = ${underlined(`${f(r.resultants.F)}${u('kN/m')}`)}`);
    else body += res(`F = ${underlined(`${f(r.resultants.F)}${u('kN/m')}`)}`);
    body += note(L(`y: Lage der Teilkraft über der Unterkante der Schalung. ${p.method === 'liquid' ? 'Flüssigkeitsspiegel' : 'Betonspiegel'} bei y = ${f(surface)} m.`, `y: position of the force above the formwork base. Surface at y = ${f(surface)} m.`));
    add(L('Druckbild und Resultierende', 'Pressure diagram and resultant'), perM, body);
  }

  // 4. Lagerkräfte an den Gurten
  {
    let body = '';
    const R = r.reactions;
    if (r.gurtAuto) {
      const a = r.gurtAuto;
      body += given(L(`Gurte automatisch gelegt: n = ${a.n}, unterster Gurt u = ${fm(a.bottom)} m über der Unterkante, oberster o = ${fm(a.top)} m unter der Oberkante (y = ${fm(r.top)} − ${fm(a.top)} = ${fm(r.top - a.top)} m)`, `Walers placed automatically: n = ${a.n}, lowest waler u = ${fm(a.bottom)} m above the base, top waler o = ${fm(a.top)} m below the top (y = ${fm(r.top)} − ${fm(a.top)} = ${fm(r.top - a.top)} m)`));
      if (a.n > 2) body += note(L('Die Gurte dazwischen: Abstände nach oben gleich oder grösser (unten ist der Druck am grössten), auf 5 cm gerundet und so gewählt, dass die grösste Gurtkraft möglichst klein wird.', 'The walers in between: spacings equal or growing upwards (the pressure is largest at the bottom), rounded to 5 cm and chosen so that the largest waler force is as small as possible.'));
    }
    if (r.panel) {
      const pn = r.panel;
      const doc = DOCS[pn.doc];
      body += given(L(`Rahmenschalung ${nm(pn.name)}, Aufbau ${stackText(pn.stack)}${pn.auto ? ' (niedrigster Aufbau ≥ H)' : ''}: Die Anker sitzen an festen Stellen im Element (${doc ? `${docLabel(doc)}${pn.page ? `, ${pageRef(pn.page)}` : ''}` : 'Unterlage des Herstellers'}).`, `Panel formwork ${nm(pn.name)}, arrangement ${stackText(pn.stack)}${pn.auto ? ' (lowest arrangement ≥ H)' : ''}: the ties sit at fixed positions in the panel (${doc ? `${docLabel(doc)}${pn.page ? `, ${pageRef(pn.page)}` : ''}` : 'manufacturer’s document'}).`));
      if (pn.stack.lying.some((x) => x)) {
        const lyL = pn.stack.levels.filter((l) => l.lying);
        body += note(lyL.length
          ? L(`Liegend aufgestockt: Das liegende Element ist ein Element der Höhe ${f(pn.lying.len)} m, quer gelegt. Seine Anker sitzen dort, wo das stehende sie in der Höhe hat (${pn.lying.xa.map((x) => f(x, 3)).join(' / ')} m ab dem Elementende), in der Höhe an ${lyL.length === 1 ? 'der Lage' : 'den Lagen'} ${lyL.map((l) => f(l.z)).join(' und ')} m.`, `Horizontal extension: the horizontal panel is a panel of height ${f(pn.lying.len)} m laid crosswise. Its ties sit where the standing panel has them in height (${pn.lying.xa.map((x) => f(x, 3)).join(' / ')} m from the panel end), in height at the level${lyL.length === 1 ? '' : 's'} ${lyL.map((l) => f(l.z)).join(' and ')} m.`)
          : L('Liegend aufgestockt ohne eigene Anker (nach der Unterlage): Das liegende Element kragt über die oberste Ankerlage aus.', 'Horizontal extension without its own ties (per the document): the horizontal panel cantilevers above the top tie level.'));
      }
    }
    const gTxt = R.map((x) => `y_{${x.name}} = ${fm(x.s)}`).join(',\\quad ');
    body += eq(`${gTxt}${u('m')}`);
    // Anker als reine Zuglager (Rechenrunde 24.12. (5)): ausgefallene Gurte (out) tragen nicht mit; act: die tragenden
    const gone = R.filter((x) => x.out);
    const act = R.filter((x) => !x.out);
    // Fusslager (Rechenrunde 24.12. (6)): nur wenn das System ohne es nicht trägt
    const foot = r.foot || null;
    const FF = `F_{\\text{${L('Fuss', 'foot')}}}`;
    // in Notizen (Fliesstext, kein TeX): Klartext wie s_zul, p_zul (Änderungsprüfung 4, Fund 2)
    const FFtext = L('F_Fuss', 'F_foot');
    // Fusslager als Hülle (Rechenrunde 24.12. (9)): two – die Grenzfälle „Fuss fest“ und „Fuss nachgiebig“ sind
    // verschiedene Systeme. goneA, actA, footA: Gurte und Fusskraft im Fall „Fuss fest“ (ohne Hülle: wie gone, act, foot)
    const two = !!(foot && foot.soft && !foot.same);
    const goneA = two ? R.filter((x) => x.out || x.outFixed) : gone;
    const actA = two ? R.filter((x) => !x.out && !x.outFixed).map((x) => ({ ...x, R: x.fixed })) : act;
    const footA = two ? { ...foot, R: foot.fixed.R } : foot;
    // Rat nach der Ursache: Resultierende über dem obersten Gurt (Fusskraft im nachgiebigen Fall negativ) oder darunter
    const footUp = !!foot && (foot.soft ? foot.soft.R : foot.R) < 0;
    if (foot) {
      const top = p.method === 'liquid' ? L('Flüssigkeitsspiegel', 'liquid surface') : L('Betonspiegel', 'concrete surface');
      body += note(L(`Ein Anker nimmt nur Zug auf. Nur an den Gurten gelagert trägt das System hier nicht: ${foot.low ? `Der ${top} liegt tief, die Last greift unter dem untersten tragenden Gurt an – ` : 'Das liegt an der Lage der Gurte, auch voll gefüllt – '}mit allen Lagern gerechnet bekäme ein Gurt Druck, und ohne ihn bleiben zu wenige Lager für den Träger. In Wirklichkeit hält der Schalungsfuss am Anschluss (Kicker, Vorbetonage, Bodenplatte). Darum gerechnet mit einem waagrechten Fusslager bei y = 0 (hält in beide Richtungen, kein Moment); die Gurte bleiben Zuglager.`, `A tie takes tension only. Supported at the walers alone the system is not stable here: ${foot.low ? `the ${top} is low, the load acts below the lowest load-carrying waler – ` : 'this is due to the waler positions, also when filled to the top – '}with all supports a waler would get compression, and without it too few supports remain for the beam. In reality the formwork foot is held at the connection (kicker, earlier pour, base slab). So the calculation uses a horizontal foot support at y = 0 (holds in both directions, no moment); the walers remain tension-only supports.`));
      // Lage der Gurte ist die Ursache (Rechenrunde 24.12. (11)): ✕ – die Rechnung mit Fusslager ist nur Information
      const autoG = model.system.gurtMode === 'auto';
      if (!foot.low) body += `<div class="sol-res sol-proof bad"><span class="sol-proof-label">${L('Ohne Fusslager nicht tragfähig', 'Not stable without a foot support')}:</span> ${L(`Die Gurte tragen die Schalung auch voll gefüllt nicht allein; die ganze Schalung hängt an der nicht nachgewiesenen Fusskraft. ${footUp ? `Obersten Gurt höher setzen${autoG ? ' (Abstand o von der Oberkante kleiner wählen)' : ''}` : `Untersten Gurt tiefer setzen${autoG ? ' (Abstand u von der Unterkante kleiner wählen)' : ''}`} oder Fussanker/Anschluss nachweisen. Die folgenden Zahlen mit Fusslager sind Information.`, `The walers do not carry the formwork alone, also when filled to the top; the whole formwork depends on the unchecked foot force. ${footUp ? `Move the top waler up${autoG ? ' (choose a smaller distance o below the top)' : ''}` : `Lower the bottom waler${autoG ? ' (choose a smaller distance u above the base)' : ''}`} or verify the foot anchor/connection. The following values with the foot support are for information.`)} ✕</div>`;
    }
    if (two) body += note(L('Wie steif der Schalungsfuss hält, ist nicht bekannt. Darum zwei Grenzfälle; für jede Grösse gilt der ungünstigere.', 'How stiff the formwork foot is held is not known. So two limit cases are calculated; for each quantity the more unfavourable one applies.'))
      + given(L('Fall 1 – Fuss fest: Der Fuss ist ein festes Lager und trägt mit.', 'Case 1 – rigid foot: the foot is a rigid support and carries part of the load.'));
    if (goneA.length) {
      const many = goneA.length > 1;
      const names = goneA.map((x) => x.name).join(', ');
      const vals = goneA.map((x) => (Math.abs(x.Rdrop) < 0.005 ? `${x.name}: ${dropValue(x.Rdrop)} kN/m` : `${x.name} = ${dropValue(x.Rdrop)} kN/m`)).join(', ');
      const to = p.method === 'liquid' ? L('zur Flüssigkeit', 'liquid') : L('zum Beton', 'concrete');
      body += note(many
        ? L(`Ein Anker nimmt nur Zug auf. Die Gurte ${names} bekämen Druck (${vals}): Der Träger will dort ${to} hin, die Anker halten ihn nicht. Die Gurte ${names} fallen aus – der Träger ist ohne sie gerechnet, und zwar so lange neu, bis kein Gurt mehr Druck bekommt und kein ausgefallener Anker wieder straff würde.`, `A tie takes tension only. Walers ${names} would get compression (${vals}): the beam wants to move towards the ${to} there, the ties do not hold it. Walers ${names} drop out – the beam is calculated without them, repeated until no waler gets compression and no dropped tie would become taut again.`)
        : L(`Ein Anker nimmt nur Zug auf. Gurt ${names} bekäme Druck (${vals}): Der Träger will dort ${to} hin, der Anker hält ihn nicht. Gurt ${names} fällt aus – der Träger ist ohne ihn gerechnet, und zwar so lange neu, bis kein Gurt mehr Druck bekommt und kein ausgefallener Anker wieder straff würde.`, `A tie takes tension only. Waler ${names} would get compression (${vals}): the beam wants to move towards the ${to} there, the tie does not hold it. Waler ${names} drops out – the beam is calculated without it, repeated until no waler gets compression and no dropped tie would become taut again.`));
      body += given(foot
        ? L(`Es tragen das Fusslager und ${actA.length > 1 ? 'die Gurte' : 'Gurt'} ${actA.map((x) => x.name).join(', ')}.`, `The foot support and ${actA.length > 1 ? 'walers' : 'waler'} ${actA.map((x) => x.name).join(', ')} carry the load.`)
        : L(`Es tragen die Gurte ${actA.map((x) => x.name).join(', ')}.`, `Walers ${actA.map((x) => x.name).join(', ')} carry the load.`));
    }
    if (foot && actA.length === 1) {
      // Fusslager und ein Gurt: statisch bestimmt, Momente um den Fuss
      const [A] = actA;
      const parts2 = r.resultants.parts;
      const terms = parts2.map((pt, i) => `F_{${i + 1}} \\cdot ${f(pt.y, 3)}`).join(' + ');
      const nums = parts2.map((pt) => `${f(pt.F)} \\cdot ${f(pt.y, 3)}`).join(' + ');
      body += eq(`\\Sigma M_{\\text{${L('Fuss', 'foot')}}} = 0:\\quad ${A.name} \\cdot ${fm(A.s)} = ${terms}`);
      const aShown = parts2.reduce((s, pt) => s + Number(f(pt.F)) * Number(f(pt.y, 3)), 0) / Number(fm(A.s));
      body += eq(`${A.name} = \\dfrac{${nums}}{${fm(A.s)}} ${relation(aShown, f(A.R))} ${f(A.R)}${u('kN/m')}`);
      body += eq(`\\Sigma H = 0:\\quad ${FF} = F - ${A.name} = ${f(r.resultants.F)} - ${fp(A.R)} ${relation(Number(f(r.resultants.F)) - Number(f(A.R)), f(footA.R))} ${f(footA.R)}${u('kN/m')}`);
      body += res(`${A.name} = ${underlined(`${f(A.R)}${u('kN/m')}`)},\\qquad ${FF} = ${underlined(`${f(footA.R)}${u('kN/m')}`)}`);
    } else if (foot) {
      body += note(L(`Mit dem Fusslager und ${actA.length} tragenden Gurten ist der senkrechte Träger ein Durchlaufträger (statisch unbestimmt). Die Lagerkräfte kommen aus dem Weggrössenverfahren (Biegesteifigkeit konstant, Druckbild als Last).`, `With the foot support and ${actA.length} load-carrying walers the vertical beam is a continuous beam (statically indeterminate). The reactions come from the stiffness method (constant bending stiffness, pressure diagram as load).`));
      body += res([`${FF} = ${underlined(`${f(footA.R)}${u('kN/m')}`)}`, ...actA.map((x) => `${x.name} = ${underlined(`${f(x.R)}${u('kN/m')}`)}`)].join(',\\qquad '));
      const sum = actA.reduce((s, x) => s + x.R, footA.R);
      body += eq(`\\Sigma R = ${[foot, ...actA].map((x) => fp(x.R)).join(' + ')} ${relation([foot, ...actA].reduce((s, x) => s + sn(fp(x.R)), 0), f(sum))} ${f(sum)}${u('kN/m')} = F`);
    } else if (actA.length === 2) {
      const [A, B] = actA;
      const parts2 = r.resultants.parts;
      const terms = parts2.map((pt, i) => `F_{${i + 1}} \\cdot (${f(pt.y, 3)} - ${fm(A.s)})`).join(' + ');
      const nums = parts2.map((pt) => `${f(pt.F)} \\cdot ${fp(pt.y - A.s, 3)}`).join(' + ');
      body += eq(`\\Sigma M_{A} = 0:\\quad ${B.name} \\cdot (${fm(B.s)} - ${fm(A.s)}) = ${terms}`);
      const bShown = parts2.reduce((s, pt) => s + Number(f(pt.F)) * Number(f(pt.y - A.s, 3)), 0) / Number(f(B.s - A.s, 3));
      body += eq(`${B.name} = \\dfrac{${nums}}{${f(B.s - A.s, 3)}} ${relation(bShown, f(B.R))} ${f(B.R)}${u('kN/m')}`);
      body += eq(`\\Sigma H = 0:\\quad ${A.name} = F - ${B.name} = ${f(r.resultants.F)} - ${fp(B.R)} ${relation(Number(f(r.resultants.F)) - Number(f(B.R)), f(A.R))} ${f(A.R)}${u('kN/m')}`);
      body += res(`${A.name} = ${underlined(`${f(A.R)}${u('kN/m')}`)},\\qquad ${B.name} = ${underlined(`${f(B.R)}${u('kN/m')}`)}`);
    } else {
      body += r.panel
        ? note(L(`Mit ${R.length} Ankerlagen wirkt der Rahmen des Elements wie ein Durchlaufträger über die Anker (vereinfacht: Biegesteifigkeit konstant, Druckbild als Last, Weggrössenverfahren).`, `With ${R.length} tie levels the panel frame acts like a continuous beam over the ties (simplified: constant bending stiffness, pressure diagram as load, stiffness method).`))
        : note(L(`Mit ${actA.length} ${goneA.length ? 'tragenden ' : ''}Gurten ist der senkrechte Träger ein Durchlaufträger (statisch unbestimmt). Die Lagerkräfte kommen aus dem Weggrössenverfahren (Biegesteifigkeit konstant, Druckbild als Last).`, `With ${actA.length} ${goneA.length ? 'load-carrying ' : ''}walers the vertical beam is a continuous beam (statically indeterminate). The reactions come from the stiffness method (constant bending stiffness, pressure diagram as load).`));
      body += res(actA.map((x) => `${x.name} = ${underlined(`${f(x.R)}${u('kN/m')}`)}`).join(',\\qquad '));
      body += eq(`\\Sigma R = ${actA.map((x) => fp(x.R)).join(' + ')} ${relation(actA.reduce((s, x) => s + sn(fp(x.R)), 0), f(actA.reduce((s, x) => s + x.R, 0)))} ${f(actA.reduce((s, x) => s + x.R, 0))}${u('kN/m')} = F`);
    }
    if (two) {
      // Fall 2 – Fuss nachgiebig: Träger dreht um Gurt P, statisch bestimmt aus Fuss und P
      const P = foot.soft;
      const parts2 = r.resultants.parts;
      const to = p.method === 'liquid' ? L('zur Flüssigkeit', 'the liquid') : L('zum Beton', 'the concrete');
      const others = R.length > 1;
      body += given(L(`Fall 2 – Fuss nachgiebig: Der Fuss gibt nach, bis das Gleichgewicht stimmt. Der Träger dreht dabei als Ganzes um Gurt ${P.name}${others ? (P.R < 0 ? `, den obersten: Der Fuss will ${to} hin, alle Gurte darunter gehen mit und werden schlaff` : `, den untersten: Der Fuss weicht nach aussen, alle Gurte darüber gehen ${to} hin und werden schlaff`) : ''}. Es tragen nur der Fuss und Gurt ${P.name} – statisch bestimmt, unabhängig davon, wie weich der Fuss ist.`, `Case 2 – yielding foot: the foot yields until equilibrium is reached. The beam rotates as a whole about waler ${P.name}${others ? (P.R < 0 ? `, the top one: the foot wants to move towards ${to}, all walers below follow and go slack` : `, the lowest one: the foot moves outwards, all walers above move towards ${to} and go slack`) : ''}. Only the foot and waler ${P.name} carry – statically determinate, regardless of how soft the foot is.`));
      const terms = parts2.map((pt, i) => `F_{${i + 1}} \\cdot ${f(pt.y, 3)}`).join(' + ');
      const nums = parts2.map((pt) => `${f(pt.F)} \\cdot ${f(pt.y, 3)}`).join(' + ');
      body += eq(`\\Sigma M_{\\text{${L('Fuss', 'foot')}}} = 0:\\quad ${P.name} \\cdot ${fm(P.s)} = ${terms}`);
      const aShown = parts2.reduce((s, pt) => s + Number(f(pt.F)) * Number(f(pt.y, 3)), 0) / Number(fm(P.s));
      body += eq(`${P.name} = \\dfrac{${nums}}{${fm(P.s)}} ${relation(aShown, f(P.A))} ${f(P.A)}${u('kN/m')}`);
      body += eq(`\\Sigma H = 0:\\quad ${FF} = F - ${P.name} = ${f(r.resultants.F)} - ${fp(P.A)} ${relation(Number(f(r.resultants.F)) - Number(f(P.A)), f(P.R))} ${f(P.R)}${u('kN/m')}`);
      // Hülle: je Grösse der ungünstigere Fall
      const caseName = (k) => (k === 'soft' ? L('Fall 2', 'case 2') : L('Fall 1', 'case 1'));
      body += given(L('Massgebend – je Grösse der ungünstigere Fall:', 'Governing – for each quantity the more unfavourable case:'));
      body += res([...act.map((x) => `${x.name} = \\max(${f(x.fixed)};\\ ${f(x.soft)}) = ${underlined(`${f(x.R)}${u('kN/m')}`)}`), `${FF} = ${underlined(`${f(foot.R)}${u('kN/m')}`)}\\ \\text{(${caseName(foot.by)})}`].join(',\\qquad '));
      body += note(L('Die Gurtkräfte der beiden Fälle treten nicht zugleich auf; zusammen geben die massgebenden Werte darum mehr als die Resultierende F. Anker, Gurt, Träger und Ebenheit sind je mit ihrem ungünstigeren Fall nachgewiesen.', 'The waler forces of the two cases do not occur at the same time; so the governing values add up to more than the resultant F. Ties, waler, beam and flatness are each checked with their more unfavourable case.'));
    }
    if (gone.length) body += note(gone.length > 1
      ? L(`Ausgefallen: ${gone.map((x) => `${x.name} = 0`).join(', ')}. Anker trotzdem einbauen: Bei anderem Füllstand können sie Zug bekommen.`, `Dropped out: ${gone.map((x) => `${x.name} = 0`).join(', ')}. Install the ties anyway: at another fill level they can get tension.`)
      : L(`Ausgefallen: ${gone[0].name} = 0. Anker trotzdem einbauen: Bei anderem Füllstand kann er Zug bekommen.`, `Dropped out: ${gone[0].name} = 0. Install the ties anyway: at another fill level they can get tension.`));
    if (foot) body += note(L(`Die Fusskraft ${FFtext} = ${f(foot.R).replace(/^-/, '−')} kN/m${foot.R < 0 ? ` (negativ: der Fuss will ${p.method === 'liquid' ? 'zur Flüssigkeit' : 'zum Beton'} hin)` : ''} ist hier nicht nachgewiesen: ${foot.low ? 'Anschluss, Kicker oder Fussanker prüfen' : footUp ? 'Gurte weiter nach oben verteilen oder Fussanker/Anschluss nachweisen' : 'untersten Gurt tiefer setzen oder Fussanker/Anschluss nachweisen'}. ${two ? 'Alle Nachweise unten rechnen je Grösse mit dem ungünstigeren der beiden Fälle.' : 'Alle Nachweise unten rechnen mit diesem System.'}`, `The foot force ${FFtext} = ${f(foot.R).replace(/^-/, '−')} kN/m${foot.R < 0 ? ` (negative: the foot wants to move towards the ${p.method === 'liquid' ? 'liquid' : 'concrete'})` : ''} is not checked here: ${foot.low ? 'check the connection, kicker or foot anchor' : footUp ? 'spread the walers further up or verify the foot anchor/connection' : 'lower the bottom waler or verify the foot anchor/connection'}. ${two ? 'All checks below use, for each quantity, the more unfavourable of the two cases.' : 'All checks below use this system.'}`));
    if (r.panel) body += note(L('Gelagert nur an den Ankerlagen, unten ohne Auflager: Das liegt auf der sicheren Seite. Die Typenstatik des Herstellers darf günstiger rechnen und geht vor.', 'Supported only at the tie levels, no support at the bottom: this is on the safe side. The manufacturer’s type calculation may be more favourable and takes precedence.'));
    // Lage mit Ankern und Kraft um null (weder pushed noch coarse): kein Druck im Anker, nur Hinweis. Je Lage eine
    // Aussage (Änderungsprüfung 2, Fund 2): innerhalb der Toleranz „kaum Last“, sonst „Gurte anders verteilen“ bzw. bei
    // Rahmenschalung „Rechnung zu grob“
    const negR = R.filter((x) => x.R < -1e-9);
    const hardNames = [...(r.pushed || []), ...(r.coarse || [])].map((x) => x.name);
    const slightR = r.ties ? negR.filter((x) => !hardNames.includes(x.name)) : [];
    const hardR = negR.filter((x) => !slightR.includes(x));
    if (slightR.length) {
      const many = slightR.length > 1;
      const what = r.panel ? (many ? L('Ankerlagen', 'Tie levels') : L('Ankerlage', 'Tie level')) : (many ? L('Gurte', 'Walers') : L('Gurt', 'Waler'));
      body += note(L(`${what} ${slightR.map((x) => x.name).join(', ')} ${many ? 'bekommen' : 'bekommt'} rechnerisch kaum Last (Kraft um null): Das zählt nicht als Druck im Anker. Anker trotzdem einbauen, die übrigen Kräfte gelten.`, `${what} ${slightR.map((x) => x.name).join(', ')} ${many ? 'get' : 'gets'} hardly any load in the calculation (force around zero): this does not count as compression in the tie. Install the ties anyway, the other forces apply.`));
    }
    if (hardR.length) body += r.panel && !r.ties && hardR.every((x) => x.s > r.H - 1e-9)
      ? (r.brace
        ? note(L('Der Riegel über dem Betonspiegel bekommt rechnerisch einen kleinen Zug zur Wand: Riegel und Anschluss am Bock trotzdem einbauen. Das Kippmoment ΣR·y ist davon unabhängig gleich F mal Hebelarm der Resultierenden.', 'The waler above the concrete surface gets a small pull towards the wall: install the waler and its connection to the frame anyway. The overturning moment ΣR·y equals F times the lever arm of the resultant regardless.'))
        : note(L('Die Ankerlage über dem Betonspiegel bekommt rechnerisch einen kleinen Zug zur Wand: Anker trotzdem einbauen, die übrigen Kräfte gelten.', 'The tie level above the concrete surface gets a small pull towards the wall: install the ties anyway, the other forces apply.')))
      // Einzahl nur bei einer Lage (Änderungsprüfung 3, Fund 3); mit Ankern steht hier nur noch der Fall „System ohne
      // Druckanker nicht tragfähig“ (sonst fällt der Gurt aus, oben)
      : (r.panel
        ? note(hardR.length > 1
          ? L(`Mehrere ${r.brace ? 'Riegellagen' : 'Ankerlagen'} (${hardR.map((x) => x.name).join(', ')}) bekommen rechnerisch eine negative Kraft: Die Rechnung als Durchlaufträger über die Ankerlagen ist hier zu grob. Aufbau und Ankerung nach der Unterlage des Herstellers prüfen.`, `Several ${r.brace ? 'waler levels' : 'tie levels'} (${hardR.map((x) => x.name).join(', ')}) get a negative force in the calculation: the continuous-beam model over the tie levels is too coarse here. Check the arrangement and tie layout in the manufacturer’s document.`)
          : L(`Eine ${r.brace ? 'Riegellage' : 'Ankerlage'} bekommt rechnerisch eine negative Kraft: Die Rechnung als Durchlaufträger über die Ankerlagen ist hier zu grob. Aufbau und Ankerung nach der Unterlage des Herstellers prüfen.`, `A ${r.brace ? 'waler level' : 'tie level'} gets a negative force in the calculation: the continuous-beam model over the tie levels is too coarse here. Check the arrangement and tie layout in the manufacturer’s document.`))
        : r.unstable
          ? note(L(`Ein Anker nimmt nur Zug auf. ${hardR.length > 1 ? 'Die Gurte' : 'Gurt'} ${hardR.map((x) => x.name).join(', ')} ${hardR.length > 1 ? 'bekämen' : 'bekäme'} Druck, und ohne ${hardR.length > 1 ? 'sie' : 'ihn'} bleiben zu wenige Lager für den Träger: System ohne Druckanker nicht tragfähig. Die Lagerkräfte hier sind mit Druck im Anker gerechnet und gelten so nicht. Gurte anders verteilen.`, `A tie takes tension only. ${hardR.length > 1 ? 'Walers' : 'Waler'} ${hardR.map((x) => x.name).join(', ')} would get compression, and without ${hardR.length > 1 ? 'them' : 'it'} too few supports remain for the beam: system not stable without ties in compression. The reactions here are calculated with compression in the tie and do not hold as they stand. Rearrange the walers.`))
          : note(hardR.length > 1
            ? L(`Mehrere Lagerkräfte sind negativ (${hardR.map((x) => x.name).join(', ')}): Die Gurte ziehen die Schalung ${p.method === 'liquid' ? 'zur Flüssigkeit' : 'zum Beton'} hin. Gurte anders verteilen.`, `Several reactions are negative (${hardR.map((x) => x.name).join(', ')}): the walers pull the formwork towards the ${p.method === 'liquid' ? 'liquid' : 'concrete'}. Rearrange the walers.`)
            : L(`Eine Lagerkraft ist negativ: Der Gurt zieht die Schalung ${p.method === 'liquid' ? 'zur Flüssigkeit' : 'zum Beton'} hin. Gurte anders verteilen.`, `One reaction is negative: the waler pulls the formwork towards the ${p.method === 'liquid' ? 'liquid' : 'concrete'}. Rearrange the walers.`)));
    add(r.panel ? (r.brace ? L('Lagerkräfte an den Riegeln (Höhe der Ankerlagen)', 'Reactions at the walers (tie levels)') : L('Lagerkräfte an den Ankerlagen', 'Reactions at the tie levels')) : L('Lagerkräfte an den Gurten', 'Reactions at the walers'), perM, body);
  }

  // Rahmenschalung: Druck gegen den zulässigen Frischbetondruck des Systems
  if (r.panel) {
    const pn = r.panel;
    let body = '';
    body += given(L(`${nm(pn.name)}: zulässiger Frischbetondruck p_zul = ${pn.pzul} kN/m²${pn.cond ? ` (${nm(pn.cond)})` : ''}`, `${nm(pn.name)}: permissible fresh concrete pressure p_lim = ${pn.pzul} kN/m²${pn.cond ? ` (${nm(pn.cond)})` : ''}`));
    body += zulNote(pn.k, model.members.gammaF, 'p', pn.pzul, 'kN/m²');
    body += proofLine({ label: L('Rahmenschalung', 'Panel formwork'), num: r.pressure.sigma, ...zulDen(pn.pzul, `p_{${ZUL()}}`, pn.k), numName: '\\sigma_{\\max}', digits: 2 });
    body += r.brace
      ? note(L('Schalhaut und Rahmen sind vom Hersteller für p_zul bemessen, gelagert an den Ankerlagen. Mit Stützböcken liegen dort Riegel statt Anker: Das Element ist an denselben Stellen gelagert. Nachgewiesen werden der Druck, die Riegel und die Stützböcke.', 'Sheathing and frame are designed by the manufacturer for p_lim, supported at the tie levels. With brace frames, walers sit there instead of ties, so the panel is supported at the same places. The pressure, the walers and the brace frames are checked.'))
      : note(L('Schalhaut und Rahmen sind vom Hersteller für p_zul bemessen, mit seiner Ankerung und Ebenheit. Darum hier keine Nachweise von Schalhaut, Träger und Gurt; nachgewiesen werden der Druck und die Anker.', 'Sheathing and frame are designed by the manufacturer for p_lim, with the manufacturer’s tie arrangement and flatness. Hence no checks of sheathing, beam and waler here; the pressure and the ties are checked.'));
    add(L('Rahmenschalung', 'Panel formwork'), L('Druck gegen p<sub>zul</sub> des Systems', 'Pressure against the system’s p<sub>lim</sub>'), body);
  }

  // Nachweis Gurt (Trägerschalung) bzw. Riegel (Rahmenschalung mit Stützböcken): m = { waler, gammaF }
  const walerStep = (m, riegel = false) => {
    const mm = model.members;
    const w = m.waler;
    const mk = MAKER_WALERS[w.profile];
    const src = mk ? `${docLabel(DOCS[mk.doc])}, ${pageRef(mk.page)}` : '';
    const lastTxt = (ls) => L(`Ausgleich am Wandende: Riegel ℓ_A = ${f(ls.len)} m mit ${ls.n} Anker${ls.n > 1 ? 'n' : ''}`, `Filler at the wall end: waler ℓ_A = ${f(ls.len)} m with ${ls.n} tie${ls.n > 1 ? 's' : ''}`);
    let body = '';
    if (w.doka) {
      body += given(L(`${w.profile} je Element: Riegellänge ℓ = ${f(w.len)} m, Ankeraufteilung ${w.layout} mm (${w.n} Anker); zulässige Riegellast q_R,k = ${f(w.qR, 0)} kN/m, Ankerkraft N_R,k = ${f(w.NR, 0)} kN (${src})`, `${w.profile} per panel: waler length ℓ = ${f(w.len)} m, tie layout ${w.layout} mm (${w.n} ties); permissible waler load q_R,k = ${f(w.qR, 0)} kN/m, tie force N_R,k = ${f(w.NR, 0)} kN (${src})`));
      body += zulNote(w.k, m.gammaF, 'q', w.qR, 'kN/m');
      body += proofLine({ label: L('Riegellast', 'Waler load'), num: w.qk, ...zulDen(w.qR, 'q_{R,k}', w.k), numName: 'R_{\\max}', digits: 1 });
      if (w.last) {
        if (w.etaLast) {
          body += given(lastTxt(w.last) + L(' – nicht in der Tabelle; sein Moment je kN/m ist grösser als im Standardriegel, die Riegellast im Verhältnis der Momente abgemindert:', ' – not in the table; its moment per kN/m exceeds the standard waler, so the waler load is reduced in the ratio of the moments:'));
          body += eq(`\\eta_A = \\dfrac{R_{\\max}}{${sharp(w.k) ? 'q_{R,k} \\cdot 1.5/\\gamma_F' : 'q_{R,k}'}} \\cdot \\dfrac{\\hat M_A}{\\hat M} = ${f(w.eta0, 3)} \\cdot ${f(w.ratio, 3)} = ${f(w.etaLast, 3)}`);
        } else body += note(lastTxt(w.last) + L(' – nicht in der Tabelle; sein Moment je kN/m ist nicht grösser als im Standardriegel.', ' – not in the table; its moment per kN/m does not exceed the standard waler.'));
      }
      body += note(L('Die Tabelle des Herstellers gilt für ein einzelnes Element mit zwei Kragarmen; Durchlaufwirkung mit anderen Elementen, Elementkombinationen, Ausgleiche und Abschalungen deckt sie nicht ab. Verglichen wird die charakteristische Gurtkraft. Doka veröffentlicht für die Riegel keine Querschnittswerte, darum fehlt die Durchbiegung des Riegels in Σ w.', 'The manufacturer’s table applies to a single panel with two cantilevers; continuity with other panels, panel combinations, fillers and stop-ends are not covered. The characteristic waler force is compared. Doka publishes no section values for the walers, so the waler deflection is missing in Σ w.'));
      add(L('Nachweis Gurt', 'Check waler'), L('Riegellast nach der Tabelle des Herstellers', 'Waler load from the manufacturer’s table'), body);
    } else {
      const spanName = w.raised
        ? (r.ties ? L('Wand kürzer als zwei Ankerabstände, Spannweite = Abstand der beiden Anker', 'wall shorter than two tie spacings, span = spacing of the two ties') : L('Wand kürzer als zwei Bockabstände, Spannweite = Abstand der beiden Böcke', 'wall shorter than two frame spacings, span = spacing of the two frames'))
        : w.pair ? (r.ties ? L('zwei Anker in der Wand, Spannweite = ihr wirklicher Abstand', 'two ties in the wall, span = their actual spacing') : L('zwei Böcke an der Wand, Spannweite = ihr wirklicher Abstand', 'two frames at the wall, span = their actual spacing'))
        : r.ties ? L('Ankerabstand', 'tie spacing') : L('Abstand der Stützböcke', 'frame spacing');
      if (riegel) body += given(L(`Riegel auf Höhe der Ankerlagen von ${nm(r.panel.name)}: Dort ist das Element nach der Unterlage gelagert, die Riegel nehmen die Lagerkräfte statt der Anker auf und tragen sie zu den Stützböcken.`, `Walers at the tie levels of ${nm(r.panel.name)}: the panel is supported there per the document; the walers take the reactions instead of the ties and carry them to the brace frames.`));
      const head = mk ? `${w.profile} (${w.n} × ${w.prof.name}; W, I ${L('nach', 'per')} ${src})` : `${w.n} × ${w.profile}`;
      body += given(`${head}: I = ${f(w.I, 0)} cm⁴, W = ${f(w.W, 1)} cm³, S = ${f(w.S, 1)} cm³, t = ${f(w.t, 1)} mm; f_y,d = ${f(mm.waler.fyk, 0)}/${f(mm.waler.gammaM, 2)} = ${f(w.fyd, 1)} N/mm²${w.element ? '' : `; ${spanName} l = ${fm(w.l)} m`}`);
      if (w.element) {
        // je Grösse der massgebende Riegel (Standard oder Ausgleich), wie in der Rechnung (Prüfrunde 11.12.)
        const uw = w.last ? { M: Math.max(w.unit.M, w.last.unit.M), V: Math.max(w.unit.V, w.last.unit.V), w: Math.max(w.unit.w, w.last.unit.w) } : w.unit;
        const fields = w.xs.slice(1).map((x, i) => f(x - w.xs[i]));
        body += given(L(`Riegel je Element: ℓ = ${f(w.len)} m, ${w.ties} Anker, Kragarm c = ${f(w.c)} m${fields.length ? `, Feld${fields.length > 1 ? 'er' : ''} ${fields.join(' / ')} m` : ''}. Stabrechnung mit q = 1 kN/m (Durchlaufträger über die Anker): M̂, V̂, ŵ je kN/m Last.`, `Waler per panel: ℓ = ${f(w.len)} m, ${w.ties} ties, cantilever c = ${f(w.c)} m${fields.length ? `, span${fields.length > 1 ? 's' : ''} ${fields.join(' / ')} m` : ''}. Beam analysis with q = 1 kN/m (continuous over the ties): M̂, V̂, ŵ per kN/m of load.`));
        if (w.last) body += given(lastTxt(w.last) + (w.lastGoverns ? L(' – massgebend (grösseres Moment).', ' – governs (larger moment).') : L(' – kleineres Moment als der Standardriegel.', ' – smaller moment than the standard waler.')));
        body += eq(`q_d = \\gamma_F \\cdot R_{\\max} = ${f(m.gammaF)} \\cdot ${f(w.qk)} ${relation(sn(f(m.gammaF)) * sn(f(w.qk)), f(w.qd))} ${f(w.qd)}${u('kN/m')}`);
        body += eq(`M_d = q_d \\cdot \\hat M = ${f(w.qd)} \\cdot ${sig4(uw.M)} ${relation(sn(f(w.qd)) * sn(sig4(uw.M)), f(w.M, 3))} ${f(w.M, 3)}${u('kNm')},\\qquad \\sigma = \\dfrac{M_d}{W} = \\dfrac{${f(w.M, 3)}}{${f(w.W, 1)}} \\cdot 10^3 ${relation((sn(f(w.M, 3)) / sn(f(w.W, 1))) * 1e3, f(w.sigma, 1))} ${f(w.sigma, 1)}${u('N/mm^2')}`);
        body += eq(`V_d = q_d \\cdot \\hat V = ${f(w.qd)} \\cdot ${sig4(uw.V)} ${relation(sn(f(w.qd)) * sn(sig4(uw.V)), f(w.V, 3))} ${f(w.V, 3)}${u('kN')},\\qquad \\tau = \\dfrac{V_d \\cdot S}{I \\cdot t} = \\dfrac{${f(w.V, 3)} \\cdot ${f(w.S, 1)}}{${f(w.I, 0)} \\cdot ${f(w.t, 1)}} \\cdot 10^2 ${relation(((sn(f(w.V, 3)) * sn(f(w.S, 1))) / (sn(f(w.I, 0)) * sn(f(w.t, 1)))) * 1e2, f(w.tau, 1))} ${f(w.tau, 1)}${u('N/mm^2')}`);
        body += eq(`\\sigma_v = \\sqrt{${f(w.sigma, 1)}^2 + 3 \\cdot ${f(w.tau, 1)}^2} ${relation(Math.sqrt(sn(f(w.sigma, 1)) ** 2 + 3 * sn(f(w.tau, 1)) ** 2), f(w.sigmaV, 1))} ${f(w.sigmaV, 1)}${u('N/mm^2')}`);
        body += eq(`w = R_{\\max} \\cdot \\hat w = ${f(w.qk)} \\cdot ${sig4(uw.w * 1000)}${u('mm/(kN/m)')} ${relation(sn(f(w.qk)) * sn(sig4(uw.w * 1000)), f(w.w * 1000))} ${f(w.w * 1000)}${u('mm')}`);
      } else {
        body += eq(`q_d = \\gamma_F \\cdot R_{\\max} = ${f(m.gammaF)} \\cdot ${f(w.qk)} ${relation(sn(f(m.gammaF)) * sn(f(w.qk)), f(w.qd))} ${f(w.qd)}${u('kN/m')}`);
        const cM = w.cantM ? `\\dfrac{q_d \\cdot c^2}{2} = ${f(w.qd)} \\cdot \\dfrac{${f(w.c, 3)}^2}{2}` : `\\dfrac{q_d \\cdot l^2}{8} = \\dfrac{${f(w.qd)} \\cdot ${fm(w.l)}^2}{8}`;
        const relM = w.cantM ? relation((sn(f(w.qd)) * sn(f(w.c, 3)) ** 2) / 2, f(w.M, 3)) : relation((sn(f(w.qd)) * sn(fm(w.l)) ** 2) / 8, f(w.M, 3));
        const cV = w.cantV ? `q_d \\cdot c = ${f(w.qd)} \\cdot ${f(w.c, 3)}` : `1.25 \\cdot \\dfrac{q_d \\cdot l}{2} = 1.25 \\cdot \\dfrac{${f(w.qd)} \\cdot ${fm(w.l)}}{2}`;
        const relV = w.cantV ? relation(sn(f(w.qd)) * sn(f(w.c, 3)), f(w.V, 3)) : relation((1.25 * sn(f(w.qd)) * sn(fm(w.l))) / 2, f(w.V, 3));
        if (w.c > 0) body += given(L(`Kragarm am Wandende: Randabstand der äussersten ${r.ties ? 'Anker' : 'Stützböcke'} c = ${f(w.c, 3)} m. ${w.cantM || w.cantV || w.cantW ? `Er ist massgebend für ${[w.cantM && 'das Moment', w.cantV && 'die Querkraft', w.cantW && 'die Durchbiegung'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' und $1')}: Dort steht in der Formel c statt l.` : 'Er ist nicht massgebend (c ≤ l/2).'}`, `Cantilever at the wall end: edge distance of the outermost ${r.ties ? 'ties' : 'brace frames'} c = ${f(w.c, 3)} m. ${w.cantM || w.cantV || w.cantW ? `It governs ${[w.cantM && 'the moment', w.cantV && 'the shear', w.cantW && 'the deflection'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')}: there the formula uses c instead of l.` : 'It does not govern (c ≤ l/2).'}`));
        body += eq(`M_d = ${cM} ${relM} ${f(w.M, 3)}${u('kNm')},\\qquad \\sigma = \\dfrac{M_d}{W} = \\dfrac{${f(w.M, 3)}}{${f(w.W, 1)}} \\cdot 10^3 ${relation((sn(f(w.M, 3)) / sn(f(w.W, 1))) * 1e3, f(w.sigma, 1))} ${f(w.sigma, 1)}${u('N/mm^2')}`);
        body += eq(`V_d = ${cV} ${relV} ${f(w.V, 3)}${u('kN')},\\qquad \\tau = \\dfrac{V_d \\cdot S}{I \\cdot t} = \\dfrac{${f(w.V, 3)} \\cdot ${f(w.S, 1)}}{${f(w.I, 0)} \\cdot ${f(w.t, 1)}} \\cdot 10^2 ${relation(((sn(f(w.V, 3)) * sn(f(w.S, 1))) / (sn(f(w.I, 0)) * sn(f(w.t, 1)))) * 1e2, f(w.tau, 1))} ${f(w.tau, 1)}${u('N/mm^2')}`);
        body += eq(`\\sigma_v = \\sqrt{${f(w.sigma, 1)}^2 + 3 \\cdot ${f(w.tau, 1)}^2} ${relation(Math.sqrt(sn(f(w.sigma, 1)) ** 2 + 3 * sn(f(w.tau, 1)) ** 2), f(w.sigmaV, 1))} ${f(w.sigmaV, 1)}${u('N/mm^2')}`);
        // Rechenrunde 24.12. (2), Punkt 4: Durchbiegung am Wandende aus dem Durchlaufträger über die wirklichen Stellen
        if (w.contW) {
          const wField = (5 * w.qk * w.l ** 4) / (384 * w.EI);
          body += eq(`w = ${f(w.w * 1000)}${u('mm')}\\quad \\text{(${L(`am Wandende, Durchlaufträger über ${w.stations} ${r.ties ? 'Anker' : 'Stützböcke'}`, `at the wall end, continuous beam over ${w.stations} ${r.ties ? 'ties' : 'brace frames'}`)})}`);
          body += note(L(`Durchbiegung: Der ${riegel ? 'Riegel' : 'Gurt'} läuft über die ${r.ties ? 'Anker' : 'Stützböcke'} durch und kragt an beiden Wandenden aus. Das Endlager dreht sich mit (Verdrehung θ aus der Dreimomentengleichung): w = R_max · c⁴ / (8 · EI) − θ · c = ${f(w.w * 1000)} mm. Das ist mehr als im Feld als Einfeldträger (5 · R_max · l⁴ / (384 · EI) = ${f(wField * 1000)} mm) und als am eingespannten Kragarm (R_max · c⁴ / (8 · EI) = ${f(w.wc * 1000)} mm); der grösste Wert gilt.`, `Deflection: the waler runs continuously over the ${r.ties ? 'ties' : 'brace frames'} and cantilevers at both wall ends. The end support rotates (rotation θ from the three-moment equation): w = R_max · c⁴ / (8 · EI) − θ · c = ${f(w.w * 1000)} mm. That is more than in the span as a single-span beam (5 · R_max · l⁴ / (384 · EI) = ${f(wField * 1000)} mm) and than at the fixed cantilever (R_max · c⁴ / (8 · EI) = ${f(w.wc * 1000)} mm); the largest value applies.`));
        } else body += w.cantW
          ? eq(`w = \\dfrac{R_{\\max} \\cdot c^4}{8 \\cdot E I} = \\dfrac{${f(w.qk)} \\cdot ${f(w.c, 3)}^4}{8 \\cdot ${f(w.EI, 1)}} \\cdot 10^3 ${relation(((sn(f(w.qk)) * sn(f(w.c, 3)) ** 4) / (8 * sn(f(w.EI, 1)))) * 1e3, f(w.w * 1000))} ${f(w.w * 1000)}${u('mm')}`)
          : eq(`w = \\dfrac{5 \\cdot R_{\\max} \\cdot l^4}{384 \\cdot E I} = \\dfrac{5 \\cdot ${f(w.qk)} \\cdot ${fm(w.l)}^4}{384 \\cdot ${f(w.EI, 1)}} \\cdot 10^3 ${relation(((5 * sn(f(w.qk)) * sn(fm(w.l)) ** 4) / (384 * sn(f(w.EI, 1)))) * 1e3, f(w.w * 1000))} ${f(w.w * 1000)}${u('mm')}`);
      }
      body += proofLine({ label: L('Biegung', 'Bending'), num: w.sigma, den: w.fyd, numName: '\\sigma', denName: 'f_{y,d}', digits: 1 });
      body += proofLine({ label: L('Schub', 'Shear'), num: w.tau, den: w.tauRd, numName: '\\tau', denName: 'f_{y,d}/\\sqrt{3}', digits: 1 });
      body += proofLine({ label: L('Vergleichsspannung', 'Equivalent stress'), num: w.sigmaV, den: w.fyd, numName: '\\sigma_v', denName: 'f_{y,d}', digits: 1 });
      if (w.element) body += note(L('Gurtkraft als gleichmässige Last (Träger dicht nebeneinander). Jeder Riegel trägt für sich (keine Durchlaufwirkung über den Elementstoss).', 'Waler force as a uniform load (beams closely spaced). Each waler acts on its own (no continuity across the panel joint).'));
      else if (riegel) body += note(L('Lagerkraft als gleichmässige Last, vereinfacht: Die Elemente geben sie über ihre Rahmenprofile an die Riegel ab. Biegung als Einfeldträger, Schub als Zweifeldträger. Anschluss der Riegel an die Elemente und an die Böcke nach der Unterlage des Herstellers.', 'Reaction as a uniform load, simplified: the panels pass it to the walers through their frame profiles. Bending as single span, shear as two-span beam. Connection of the walers to the panels and to the frames per the manufacturer’s document.'));
      else body += note(L('Gurtkraft als gleichmässige Last (Träger dicht nebeneinander). Biegung als Einfeldträger, Schub als Zweifeldträger.', 'Waler force as a uniform load (beams closely spaced). Bending as single span, shear as two-span beam.'));
      if (mk) body += note(L('PERI veröffentlicht zulässige Werte der Riegel nur in seinen Bemessungstabellen; hier Nachweis mit W und I nach PERI und f_y,k, γ_M aus der Eingabe. Die Lochung der Riegel ist nicht abgezogen.', 'PERI publishes permissible values for the walers only in its design tables; here checked with W and I per PERI and f_y,k, γ_M from the input. The holes in the walers are not deducted.'));
      add(riegel ? L('Nachweis Riegel', 'Check waler') : L('Nachweis Gurt', 'Check waler'), L('Biegung, Schub, Durchbiegung', 'Bending, shear, deflection'), body);
    }
  };

  // 5. Teile entlang des Lastwegs wie unter der Skizze: Schalhaut, Träger, Gurte (Trägerschalung)
  if (r.members) {
    const m = r.members;
    const mm = model.members;
    // Schalhaut
    {
      const s = m.sheet;
      let body = '';
      const cat = SHEETS[mm.sheet.type];
      const fvTxt = mm.sheet.fv > 0 ? `${f(mm.sheet.fv)} N/mm²` : '–';
      body += given(L(`Schalhaut ${cat ? `${nm(cat.name)}: ` : ''}t = ${f(mm.sheet.t, 0)} mm, f_m,d = ${f(mm.sheet.fm)} N/mm², f_v,d = ${fvTxt}, E = ${f(mm.sheet.E, 0)} N/mm²; Spannweite = Trägerabstand l = ${f(s.l)} m`, `Sheathing ${cat ? `${nm(cat.name)}: ` : ''}t = ${f(mm.sheet.t, 0)} mm, f_m,d = ${f(mm.sheet.fm)} N/mm², f_v,d = ${fvTxt}, E = ${f(mm.sheet.E, 0)} N/mm²; span = beam spacing l = ${f(s.l)} m`));
      if (cat && cat.fmk) {
        // Bemessungswerte aus den charakteristischen Werten der Unterlage
        body += eq(`f_{m,d} = \\dfrac{k_{mod} \\cdot f_{m,k}}{\\gamma_M} = \\dfrac{${f(SHEET_KMOD, 1)} \\cdot ${f(cat.fmk, 1)}}{${f(SHEET_GAMMA_M, 1)}} = ${f(cat.fm)}${u('N/mm^2')}${cat.fvk ? `,\\qquad f_{v,d} = \\dfrac{${f(SHEET_KMOD, 1)} \\cdot ${f(cat.fvk, 1)}}{${f(SHEET_GAMMA_M, 1)}} = ${f(cat.fv)}${u('N/mm^2')}` : ''}`);
        if (cat.EI) body += eq(`E = \\dfrac{EI}{t^3/12} = \\dfrac{${f(cat.EI, 1)}}{${f(cat.t / 1000, 3)}^3/12} \\cdot 10^{-3} = ${f(cat.E, 0)}${u('N/mm^2')}`);
      }
      body += eq(`q_d = \\gamma_F \\cdot \\sigma_{\\max} = ${f(m.gammaF)} \\cdot ${f(m.sigma)} ${relation(sn(f(m.gammaF)) * sn(f(m.sigma)), f(s.qd))} ${f(s.qd)}${u('kN/m^2')}`);
      body += eq(`M_d = \\dfrac{q_d \\cdot l^2}{8} = \\dfrac{${f(s.qd)} \\cdot ${f(s.l)}^2}{8} ${relation((sn(f(s.qd)) * sn(f(s.l)) ** 2) / 8, f(s.M, 3))} ${f(s.M, 3)}${u('kNm/m')},\\qquad \\sigma_m = \\dfrac{M_d}{W} = \\dfrac{${f(s.M, 3)}}{${f(s.W * 1e6, 2)} \\cdot 10^{-6}} \\cdot 10^{-3} ${relation(sn(f(s.M, 3)) / sn(f(s.W * 1e6, 2)) * 1e3, f(s.sigmaM))} ${f(s.sigmaM)}${u('N/mm^2')}`);
      body += eq(`V_d = 1.25 \\cdot \\dfrac{q_d \\cdot l}{2} = 1.25 \\cdot \\dfrac{${f(s.qd)} \\cdot ${f(s.l)}}{2} ${relation((1.25 * sn(f(s.qd)) * sn(f(s.l))) / 2, f(s.V, 3))} ${f(s.V, 3)}${u('kN/m')},\\qquad \\tau = 1.5 \\cdot \\dfrac{V_d}{A} = 1.5 \\cdot \\dfrac{${f(s.V, 3)}}{${f(s.A, 3)}} \\cdot 10^{-3} = ${f(s.tau, 3)}${u('N/mm^2')}`);
      body += eq(`w = \\dfrac{5 \\cdot \\sigma_{\\max} \\cdot l^4}{384 \\cdot E I} = \\dfrac{5 \\cdot ${f(m.sigma)} \\cdot ${f(s.l)}^4}{384 \\cdot ${f(s.EI, 3)}} \\cdot 10^3 ${relation(((5 * sn(f(m.sigma)) * sn(f(s.l)) ** 4) / (384 * sn(f(s.EI, 3)))) * 1e3, f(s.w * 1000))} ${f(s.w * 1000)}${u('mm')}`);
      body += proofLine({ label: L('Biegung', 'Bending'), num: s.sigmaM, den: mm.sheet.fm, numName: '\\sigma_m', denName: 'f_{m,d}', digits: 2 });
      if (s.etaV !== null) body += proofLine({ label: L('Schub', 'Shear'), num: s.tau, den: mm.sheet.fv, numName: '\\tau', denName: 'f_{v,d}', digits: 3 });
      else body += note(L('Schub: Die freie Unterlage des Herstellers nennt keine Schubfestigkeit – hier nicht nachgewiesen (bei Bedarf eigene Werte eingeben).', 'Shear: the manufacturer’s free document gives no shear strength – not checked here (enter own values if needed).'));
      if (cat && cat.fmk) body += note(L(`k_mod = ${f(SHEET_KMOD, 1)} und γ_M = ${f(SHEET_GAMMA_M, 1)} wie in den zulässigen Werten von Doka (Formwork sheets, S. 6); Decklage quer zu den Trägern (Werte parallel zur Faser).`, `k_mod = ${f(SHEET_KMOD, 1)} and γ_M = ${f(SHEET_GAMMA_M, 1)} as in Doka’s permissible values (Formwork sheets, p. 6); face layer across the beams (values parallel to the grain).`));
      body += note(L('Streifen 1 m breit. Biegung als Einfeldträger, Schub als Zweifeldträger (1.25·q·l/2), Durchbiegung mit dem charakteristischen Druck.', 'Strip 1 m wide. Bending as single span, shear as two-span beam (1.25·q·l/2), deflection with the characteristic pressure.'));
      add(L('Nachweis Schalhaut', 'Check sheathing'), L('Biegung, Schub, Durchbiegung', 'Bending, shear, deflection'), body);
    }
    // Träger
    {
      const b = m.beam;
      let body = '';
      const typeText = b.cat ? `${b.cat.name} (${L('zul.', 'perm.')} M = ${f(b.cat.Mzul, 1)} kNm, ${L('zul. V', 'perm. V')} = ${f(b.cat.Qzul, 1)} kN; ${L('Bemessungswerte', 'design values')} × ${f(DESIGN_FACTOR, 1)})` : mm.beam.type === 'timber' ? L(`Kantholz ${f(mm.beam.b, 0)}/${f(mm.beam.h, 0)} mm`, `Timber ${f(mm.beam.b, 0)}/${f(mm.beam.h, 0)} mm`) : L('Träger mit eigenen Werten', 'Beam with own values');
      body += given(`${typeText}: M_Rd = ${f(b.MRd)} kNm, V_Rd = ${f(b.VRd)} kN, EI = ${f(b.EI, 1)} kNm²; ${L('Abstand', 'spacing')} a = ${f(b.a)} m`);
      if (b.ok) {
        body += eq(`q_k(y) = \\sigma(y) \\cdot a,\\qquad q_{k,\\max} = ${f(m.sigma)} \\cdot ${f(b.a)} ${relation(sn(f(m.sigma)) * sn(f(b.a)), f(m.sigma * b.a))} ${f(m.sigma * b.a)}${u('kN/m')}`);
        // Fusslager als Hülle (Rechenrunde 24.12. (9)): beide Grenzfälle, dann je Grösse der ungünstigere
        if (b.cases) {
          const c = b.cases;
          const caseLine = (name, v) => eq(`\\text{${name}:}\\quad M_k = ${f(v.Mk, 3)}${u('kNm')},\\quad V_k = ${f(v.Vk, 3)}${u('kN')},\\quad w_{\\max} = ${f(v.w * 1000)}${u('mm')}${f(v.wFlat * 1000) !== f(v.w * 1000) ? `,\\quad w_{\\max,\\,0 \\ldots ${f(r.level)}} = ${f(v.wFlat * 1000)}${u('mm')}` : ''}`);
          body += note(L(`Fusslager: beide Grenzfälle gerechnet (siehe Lagerkräfte). Fall 1 – Fuss fest: gelagert am Fuss (y = 0) und an den dort tragenden Gurten. Fall 2 – Fuss nachgiebig: gelagert am Fuss und an Gurt ${r.foot.soft.name}. ${r.foot.soft.touchName ? `Wie weit der Fuss nachgibt, ist offen; die Schiefstellung des ganzen Trägers ist keine Unebenheit. Die Durchbiegung gilt darum für die kleinste Nachgiebigkeit, bei der nur Fuss und Gurt ${r.foot.soft.name} tragen: Gurt ${r.foot.soft.touchName} liegt gerade wieder an (Kraft null), und sie zählt wie sonst gegenüber der Ebene der Anker (w = 0 an ${[r.foot.soft.name, r.foot.soft.touchName].sort().join(' und ')}).` : 'Die Durchbiegung zählt gegenüber der Geraden durch diese beiden Lager (die Schiefstellung des ganzen Trägers ist keine Unebenheit).'}`, `Foot support: both limit cases calculated (see reactions). Case 1 – rigid foot: supported at the foot (y = 0) and at the walers carrying there. Case 2 – yielding foot: supported at the foot and at waler ${r.foot.soft.name}. ${r.foot.soft.touchName ? `How far the foot yields is open; a tilt of the whole beam is no unevenness. So the deflection is given for the smallest yielding at which only the foot and waler ${r.foot.soft.name} carry: waler ${r.foot.soft.touchName} is just in contact again (zero force), and it counts as elsewhere relative to the plane of the ties (w = 0 at ${[r.foot.soft.name, r.foot.soft.touchName].sort().join(' and ')}).` : 'The deflection counts relative to the straight line through these two supports (a tilt of the whole beam is no unevenness).'}`));
          body += caseLine(L('Fall 1', 'Case 1'), c.fixed) + caseLine(L('Fall 2', 'Case 2'), c.soft);
          const nameOf = (k) => (c.by[k] === 'soft' ? L('Fall 2', 'case 2') : L('Fall 1', 'case 1'));
          body += note(L(`Massgebend: Moment ${nameOf('Mk')}, Querkraft ${nameOf('Vk')}, Durchbiegung ${nameOf('w')}${c.by.wFlat !== c.by.w ? `, Durchbiegung bis zum Spiegel ${nameOf('wFlat')}` : ''}.`, `Governing: moment ${nameOf('Mk')}, shear ${nameOf('Vk')}, deflection ${nameOf('w')}${c.by.wFlat !== c.by.w ? `, deflection up to the surface ${nameOf('wFlat')}` : ''}.`));
        }
        body += eq(`M_k = ${f(b.Mk, 3)}${u('kNm')}\\quad (y = ${f(b.MkAt.s)}${u('m')}),\\qquad V_k = ${f(b.Vk, 3)}${u('kN')}\\quad (y = ${f(b.VAt)}${u('m')})`);
        // K1 (Rechenrunde 24.12.): zulässige Herstellerwerte sind mit γ_F = 1.5 ermittelt – darunter wirkt γ_F nicht
        if (b.gammaFloor) body += note(L(`γ_F = ${f(m.gammaF)} &lt; ${f(b.gammaF, 1)}: Die zulässigen Werte des Herstellers (zul. M, zul. Q) sind mit γ_F = ${f(b.gammaF, 1)} ermittelt, M_Rd = ${f(b.gammaF, 1)} · zul. M. Ein kleinerer Lastbeiwert hebt sie nicht an – Träger gerechnet mit γ_F = ${f(b.gammaF, 1)} (gleich M_k ≤ zul. M, V_k ≤ zul. Q).`, `γ_F = ${f(m.gammaF)} &lt; ${f(b.gammaF, 1)}: the manufacturer’s permissible values (perm. M, perm. Q) are derived with γ_F = ${f(b.gammaF, 1)}, M_Rd = ${f(b.gammaF, 1)} · perm. M. A smaller load factor does not raise them – beam calculated with γ_F = ${f(b.gammaF, 1)} (same as M_k ≤ perm. M, V_k ≤ perm. Q).`));
        body += eq(`M_d = ${f(b.gammaF)} \\cdot ${f(b.Mk, 3)} ${relation(sn(f(b.gammaF)) * sn(f(b.Mk, 3)), f(b.Md, 3))} ${f(b.Md, 3)}${u('kNm')},\\qquad V_d = ${f(b.gammaF)} \\cdot ${f(b.Vk, 3)} ${relation(sn(f(b.gammaF)) * sn(f(b.Vk, 3)), f(b.Vd, 3))} ${f(b.Vd, 3)}${u('kN')}`);
        body += eq(`w_{\\max} = ${f(b.w * 1000)}${u('mm')}\\quad (y = ${f(b.wAt)}${u('m')})`);
        // Ebenheit: nur der Bereich mit Beton bzw. Flüssigkeit an der Schalhaut (Rechenrunde 24.12. (6))
        if (f(b.wFlat * 1000) !== f(b.w * 1000)) body += eq(`w_{\\max,\\,0 \\ldots ${f(r.level)}} = ${f(b.wFlat * 1000)}${u('mm')}\\quad (y = ${f(b.wFlatAt)}${u('m')})`)
          + note(L(`Die grösste Durchbiegung liegt über dem ${p.method === 'liquid' ? 'Flüssigkeitsspiegel' : 'Betonspiegel'} (y = ${f(r.level)} m) am unbelasteten Trägerende. Für die Ebenheit zählt der Wert bis zum Spiegel: Nur dort formt die Schalhaut eine Fläche.`, `The largest deflection lies above the ${p.method === 'liquid' ? 'liquid surface' : 'concrete surface'} (y = ${f(r.level)} m) at the unloaded beam end. For flatness the value up to the surface counts: only there does the sheathing form a face.`));
        if (r.foot && !b.cases) body += note(L('Gelagert am Fusslager (y = 0) und an den tragenden Gurten (siehe Lagerkräfte).', 'Supported at the foot support (y = 0) and at the load-carrying walers (see reactions).')
          // nur ein Gurt trägt: dieselbe Biegelinie, an die Ebene der Anker angelegt (formwork.js, softFoot: back)
          + (b.wLine && b.wLine.ref === 'back' && r.foot.soft && r.foot.soft.backName ? L(` Die Durchbiegung zählt gegenüber der Ebene der Anker (w = 0 an ${[r.foot.soft.name, r.foot.soft.backName].sort().join(' und ')}): Gurt ${r.foot.soft.backName} trägt nichts und liegt gerade an. Das ist dieselbe Biegelinie wie gegenüber der Geraden Fuss–${r.foot.soft.name}, nur um die Schiefstellung des ganzen Trägers gedreht – die ist keine Unebenheit.`, ` The deflection counts relative to the plane of the ties (w = 0 at ${[r.foot.soft.name, r.foot.soft.backName].sort().join(' and ')}): waler ${r.foot.soft.backName} carries nothing and is just in contact. It is the same deflection curve as relative to the line foot–${r.foot.soft.name}, only turned by the tilt of the whole beam – which is no unevenness.`) : ''));
        body += proofLine({ label: L('Biegung', 'Bending'), num: b.Md, den: b.MRd, numName: 'M_d', denName: 'M_{Rd}', digits: 2 });
        body += proofLine({ label: L('Querkraft', 'Shear'), num: b.Vd, den: b.VRd, numName: 'V_d', denName: 'V_{Rd}', digits: 2 });
        body += note(L('Durchlaufträger über die Gurte mit dem Druckbild als Last (Kragarme oben und unten eingeschlossen); grösste Werte aus der Stabrechnung.', 'Continuous beam over the walers with the pressure diagram as load (cantilevers at top and bottom included); largest values from the beam analysis.'));
        if (r.dropped && r.dropped.length) body += note(L(`Gelagert an den tragenden Gurten ${r.reactions.filter((x) => !x.out).map((x) => x.name).join(', ')}; ${r.dropped.length > 1 ? 'die Gurte' : 'Gurt'} ${r.dropped.map((x) => x.name).join(', ')} ${r.dropped.length > 1 ? 'fallen' : 'fällt'} aus (Anker nur auf Zug, siehe Lagerkräfte).`, `Supported at the load-carrying walers ${r.reactions.filter((x) => !x.out).map((x) => x.name).join(', ')}; ${r.dropped.length > 1 ? 'walers' : 'waler'} ${r.dropped.map((x) => x.name).join(', ')} ${r.dropped.length > 1 ? 'drop' : 'drops'} out (ties in tension only, see reactions).`));
      }
      add(L('Nachweis Träger', 'Check beam'), L('Durchlaufträger über die Gurte', 'Continuous beam over the walers'), body);
    }
    // Gurt
    walerStep(m);
  }
  // Rahmenschalung mit Stützböcken: Riegel zwischen den Böcken
  if (r.panelWaler) walerStep({ waler: r.panelWaler, gammaF: model.members.gammaF }, true);

  // 6. Anker oder Stützbock
  if (r.ties) {
    const tie = r.ties;
    const sys = model.system.tie;
    let body = '';
    const rodF = r.back ? r.back.barF : tie.F; // rückverankert: tie.F ist schon min(Stab, Dübel)
    body += given(sys.type === 'custom'
      ? L(`Anker: eigene Tragkraft F_zul = ${f(rodF, 1)} kN`, `Tie: own capacity F_lim = ${f(rodF, 1)} kN`)
      : L(`Anker ${nm(TIES[sys.type].name)}: Tragkraft F_zul = ${f(rodF, 0)} kN${TIES[sys.type].note ? ` (${nm(TIES[sys.type].note)})` : ''}`, `Tie ${nm(TIES[sys.type].name)}: capacity F_lim = ${f(rodF, 0)} kN${TIES[sys.type].note ? ` (${nm(TIES[sys.type].note)})` : ''}`));
    if (r.back) {
      const bk = r.back;
      body += given(L(`Einhäuptig, rückverankert: Der Anker geht durch Schalung und Frischbeton in den Dübel „${nm(bk.base.name)}“ (Richtwert des Herstellers N = ${f(bk.N, 1)} kN).`, `Single-sided, anchored back: the tie passes through formwork and fresh concrete into the anchor “${nm(bk.base.name)}” (manufacturer’s recommended load N = ${f(bk.N, 1)} kN).`));
      body += eq(`F_{${ZUL()}} = \\min(F_{\\text{${L('Stab', 'rod')}}};\\ N_{\\text{${L('Dübel', 'anchor')}}}) = \\min(${f(bk.barF, 1)};\\ ${f(bk.N, 1)}) = ${f(bk.F, 1)}${u('kN')}`);
    }
    const g = tie.governing;
    // Zeile eines Ankers ohne Nachweis „Z/F < 1.0 ✓“ (sonst ''): Lage mit Druck im nicht tragfähigen System (✕),
    // ausgefallener Anker (Hinweis), Rahmenschalung „zu grob“ bzw. Kraft um null – nie ein grüner Haken hinter einer
    // negativen Kraft, auch bei der Stütze nicht (Änderungsprüfung 3, Fund 2: „Anker D: −0.1/90.0 = 0.00 < 1.0 ✓“)
    const pushedNames = (r.pushed || []).map((x) => x.name);
    const coarseNames = (r.coarse || []).map((x) => x.name);
    const tieSpecial = (row) => {
      const label = r.panel ? L(`Ankerlage ${row.name}`, `Tie level ${row.name}`) : L(`Anker ${row.name}`, `Tie ${row.name}`);
      const val = `${row.name} = ${f(row.R).replace(/^-/, '−')} kN/m`;
      if (pushedNames.includes(row.name)) return `<div class="sol-res sol-proof bad"><span class="sol-proof-label">${label}:</span> ${val} &lt; 0 – ${L('Anker auf Druck: System ohne Druckanker nicht tragfähig', 'tie in compression: system not stable without ties in compression')} ✕</div>`;
      if (row.out) return `<div class="sol-res sol-proof"><span class="sol-proof-label">${label}:</span> ${L('fällt aus (würde Druck bekommen) – ohne diesen Anker gerechnet, kein Nachweis nötig; Anker trotzdem einbauen', 'drops out (would get compression) – calculated without this tie, no check needed; install the ties anyway')}</div>`;
      if (row.R < -1e-9) {
        const why = coarseNames.includes(row.name)
          ? L('rechnerisch negative Kraft: Rechnung als Durchlaufträger hier zu grob, es gilt die Unterlage des Herstellers – kein Nachweis aus dieser Rechnung', 'negative force in the calculation: the continuous-beam model is too coarse here, the manufacturer’s document applies – no check from this calculation')
          : L('kaum Last, kein Nachweis nötig; Anker trotzdem einbauen', 'hardly any load, no check needed; install the ties anyway');
        return `<div class="sol-res sol-proof"><span class="sol-proof-label">${label}:</span> ${val} – ${why}</div>`;
      }
      return '';
    };
    if (tie.column) {
      const w = r.length;
      body += given(L(`Stütze ${f(model.pressure.plan.a)} × ${f(model.pressure.plan.b)} m: je Gurtlage zwei Anker in jeder Richtung, aussen neben dem Beton. Die Gurtkraft wirkt auf der breiteren Seite w = ${f(w)} m, jeder Anker trägt die Hälfte.`, `Column ${f(model.pressure.plan.a)} × ${f(model.pressure.plan.b)} m: per waler level two ties in each direction, outside the concrete. The waler force acts on the wider side w = ${f(w)} m, each tie carries half.`));
      for (const row of tie.rows) {
        const special = tieSpecial(row);
        if (special) {
          body += special;
          continue;
        }
        body += eq(`Z_{${row.name}} = \\dfrac{${row.name} \\cdot w}{2} = \\dfrac{${f(row.R)} \\cdot ${f(w)}}{2} ${relation((sn(f(row.R)) * sn(f(w))) / 2, f(row.Z))} ${f(row.Z)}${u('kN')}`);
        body += proofLine({ label: L(`Anker ${row.name}`, `Tie ${row.name}`), num: row.Z, ...zulDen(tie.F, `F_{${ZUL()}}`, tie.k), numName: `Z_{${row.name}}` });
      }
      body += zulNote(tie.k, model.members.gammaF, 'F', tie.F, 'kN');
      body += res(`\\text{${L('Anker', 'Ties')}: }4 \\cdot ${r.gurts.length} = ${underlined(`${r.tieCount}`)}`);
      add(L('Anker der Stützenschalung', 'Ties of the column formwork'), L('Anker aussen, Ankerkraft', 'Ties outside, tie force'), body);
    } else {
      const we = r.tieRow && r.tieRow.element ? r.walerElement : null;
      if (we) {
        // Gurt je Element: Ankerstellen fest im Riegel, Einflussbreite = grösste Ankerkraft je kN/m Gurtkraft
        if (we.doka) {
          body += given(L(`Gurt je Element (${model.members.waler.profile}, ℓ = ${f(we.len)} m, ${we.layout} mm): Ankerkraft je kN/m Gurtkraft aus der Tabelle des Herstellers`, `Waler per panel (${model.members.waler.profile}, ℓ = ${f(we.len)} m, ${we.layout} mm): tie force per kN/m of waler force from the manufacturer’s table`));
          body += eq(`a = \\dfrac{N_{R,k}}{q_{R,k}} = \\dfrac{${f(we.NR, 0)}}{${f(we.qR, 0)}} = ${f(we.a, 3)}${u('m')}`);
        } else {
          body += given(L(`Gurt je Element (ℓ = ${f(we.len)} m, ${we.n} Anker): Lagerkräfte des Riegels für q = 1 kN/m: ${we.unit.R.map((x) => f(x, 3)).join(' · ')} kN`, `Waler per panel (ℓ = ${f(we.len)} m, ${we.n} ties): support reactions of the waler for q = 1 kN/m: ${we.unit.R.map((x) => f(x, 3)).join(' · ')} kN`));
          body += eq(`a = \\max R_i / q = ${f(we.a, 3)}${u('m')}`);
        }
        if (we.last && we.last.a > we.a + 1e-9) {
          body += given(L(`Ausgleich ℓ_A = ${f(we.last.len)} m mit ${we.last.n} Anker${we.last.n > 1 ? 'n' : ''}: grösste Lagerkraft je kN/m ${f(we.last.a, 3)} m – massgebend`, `Filler ℓ_A = ${f(we.last.len)} m with ${we.last.n} tie${we.last.n > 1 ? 's' : ''}: largest reaction per kN/m ${f(we.last.a, 3)} m – governs`));
        }
        body += res(`a = ${underlined(`${f(tie.a, 3)}${u('m')}`)}`);
      } else if (sharp(tie.k)) body += eq(`a_{${ERF()}} = \\dfrac{F_{${ZUL()}} \\cdot 1.5}{\\gamma_F \\cdot ${g.name}} = \\dfrac{${f(tie.F, 1)} \\cdot 1.5}{${f(model.members.gammaF)} \\cdot ${f(g.R)}} ${relation((sn(f(tie.F, 1)) * 1.5) / (sn(f(model.members.gammaF)) * sn(f(g.R))), f(tie.aReq, 3))} ${f(tie.aReq, 3)}${u('m')}`);
      else body += eq(`a_{${ERF()}} = \\dfrac{F_{${ZUL()}}}{${g.name}} = \\dfrac{${f(tie.F, 1)}}{${f(g.R)}} ${relation(sn(f(tie.F, 1)) / sn(f(g.R)), f(tie.aReq, 3))} ${f(tie.aReq, 3)}${u('m')}`);
      if (!we) body += note(L('Der Anker trägt die Lagerkraft seiner Einflussbreite a (so rechnen auch die Hersteller). Beim durchlaufenden Gurt kann die Kraft am Randanker etwas grösser sein, meist um rund 5 %, im ungünstigen Fall um bis zu 20 %.', 'Each tie carries the reaction of its tributary width a (manufacturers calculate the same way). With a continuous waler the force at the edge tie can be somewhat higher, usually by about 5 %, in unfavourable cases by up to 20 %.'));
      if (we) {
        // Abstand aus dem Riegel (oben)
      } else if (tie.mode === 'calc' && tie.byWaler && tie.byWaler.a !== null) {
        // Gurt bzw. Ebenheit verlangen einen kleineren Abstand als der Anker
        const bw = tie.byWaler;
        const t = byWalerText(bw);
        body += eq(tie.capped
          ? `a_{\\text{${L('Anker', 'tie')}}} = \\min(${reqText(tie.aReq)};\\ L) = ${f(bw.a0)}${u('m')}\\quad \\text{${L(`(begrenzt auf die Wandlänge L = ${f(r.length)} m)`, `(limited to the wall length L = ${f(r.length)} m)`)}}`
          : `a_{\\text{${L('Anker', 'tie')}}} = ${f(bw.a0)}${u('m')}\\quad \\text{${L('(abgerundet auf 5 cm)', '(rounded down to 5 cm)')}}`);
        body += note(L(`Mit a = ${f(bw.a0)} m ${t.fail} (${t.was}). Gewählt ist der grösste Abstand in 5-cm-Schritten, bei dem Anker${bw.etaF0 !== null ? `, ${t.gw} und Ebenheit` : ` und ${t.gw}`} halten (Nachweise unten).`, `With a = ${f(bw.a0)} m ${t.fail} (${t.was}). Chosen is the largest spacing in 5 cm steps at which the tie${bw.etaF0 !== null ? `, ${t.gw} and flatness` : ` and ${t.gw}`} hold (checks below).`));
        body += res(`a = ${underlined(`${f(tie.a)}${u('m')}`)}\\quad \\text{${L(`(massgebend: ${t.names})`, `(governing: ${t.names})`)}}`);
      } else if (tie.mode === 'calc' && tie.capped) body += res(`a = \\min(${reqText(tie.aReq)};\\ L) = ${underlined(`${f(tie.a)}${u('m')}`)}\\quad \\text{${L(`(begrenzt auf die Wandlänge L = ${f(r.length)} m; je Gurt zwei Anker)`, `(limited to the wall length L = ${f(r.length)} m; two ties per waler)`)}}`);
      else if (tie.mode === 'calc') body += res(`a = ${underlined(`${f(tie.a)}${u('m')}`)}\\quad \\text{${L('(abgerundet auf 5 cm)', '(rounded down to 5 cm)')}}`);
      else if (r.panel && Math.abs(tie.a - r.panel.a) < 1e-9) body += given(L(`Ankerabstand a = ${f(tie.a)} m nach der Unterlage von ${nm(r.panel.name)}`, `Tie spacing a = ${f(tie.a)} m per the ${nm(r.panel.name)} document`));
      else body += given(L(`Ankerabstand höchstens a = ${f(tie.a)} m (vorgegeben)`, `Tie spacing at most a = ${f(tie.a)} m (given)`));
      const lyRows = tie.lying ? tie.rows.filter((row) => row.own) : [];
      if (lyRows.length) {
        const gl = tie.lying.governing;
        body += given(L(`Ankerlage${lyRows.length > 1 ? 'n' : ''} ${lyRows.map((x) => x.name).join(', ')} im liegenden Element: zwei Anker je Element der Länge ℓ = ${f(r.lyingRow.len)} m, Einflussbreite a_L = ℓ/2 = ${f(tie.lying.a)} m`, `Tie level${lyRows.length > 1 ? 's' : ''} ${lyRows.map((x) => x.name).join(', ')} in the horizontal panel: two ties per panel of length ℓ = ${f(r.lyingRow.len)} m, tributary width a_L = ℓ/2 = ${f(tie.lying.a)} m`));
        if (gl.R > 0 && sharp(tie.k)) body += eq(`a_{L,${ERF()}} = \\dfrac{F_{${ZUL()}} \\cdot 1.5}{\\gamma_F \\cdot ${gl.name}} = \\dfrac{${f(tie.F, 1)} \\cdot 1.5}{${f(model.members.gammaF)} \\cdot ${f(gl.R)}} ${relation((sn(f(tie.F, 1)) * 1.5) / (sn(f(model.members.gammaF)) * sn(f(gl.R))), f(tie.lying.aReq, 3))} ${f(tie.lying.aReq, 3)}${u('m')}`);
        else if (gl.R > 0) body += eq(`a_{L,${ERF()}} = \\dfrac{F_{${ZUL()}}}{${gl.name}} = \\dfrac{${f(tie.F, 1)}}{${f(gl.R)}} ${relation(sn(f(tie.F, 1)) / sn(f(gl.R)), f(tie.lying.aReq, 3))} ${f(tie.lying.aReq, 3)}${u('m')}`);
        else body += note(L(`Lage ${gl.name} erhält keine Druckkraft (${gl.name} = ${f(gl.R).replace(/^-/, '−')} kN/m, z. B. über dem Beton): kein Abstand nötig.`, `Level ${gl.name} receives no pressure (${gl.name} = ${f(gl.R).replace(/^-/, '−')} kN/m, e.g. above the concrete): no spacing needed.`));
      }
      for (const row of tie.rows) {
        // kein „−0.21 < 1.0 ✓“ hinter einer negativen Kraft, ausgefallene Anker als ausgefallen (tieSpecial, oben)
        const special = tieSpecial(row);
        if (special) {
          body += special;
          continue;
        }
        body += proofLine({ label: r.panel ? L(`Ankerlage ${row.name}`, `Tie level ${row.name}`) : L(`Anker ${row.name}`, `Tie ${row.name}`), num: row.Z, ...zulDen(tie.F, `F_{${ZUL()}}`, tie.k), numName: `${row.name} \\cdot ${lyRows.includes(row) ? 'a_L' : 'a'}` });
      }
      body += zulNote(tie.k, model.members.gammaF, 'F', tie.F, 'kN');
      body += note(L('Tragkraft = zulässige Gebrauchslast des Herstellers; verglichen wird mit der charakteristischen Ankerkraft.', 'Capacity = manufacturer’s permissible working load; compared with the characteristic tie force.'));
      if (r.back) body += note(L('Dübel nach Datenblatt setzen: Bohrloch, Setztiefe, Rand- und Achsabstände, Betonfestigkeit bzw. Fels. Die Werte sind Richtwerte des Herstellers; im Fels die Tragfähigkeit vor Ort prüfen (Probebelastung). Der Anker nimmt nur Zug auf: Die Schalung muss oben und seitlich gegen Abheben und Verschieben gesichert sein.', 'Install the anchors as per the data sheet: drill hole, embedment, edge and axis distances, concrete strength or rock. The values are the manufacturer’s recommendations; in rock verify the capacity on site (proof load). The tie takes tension only: secure the formwork at the top and at the sides against lifting and sliding.'));
      add(r.back ? L('Rückverankerung (einhäuptige Schalung)', 'Back-anchoring (single-sided formwork)') : L('Anker (zweihäuptige Schalung)', 'Ties (double-sided formwork)'), L('Ankerabstand und Ankerkraft', 'Tie spacing and tie force'), body);
      if (r.tieRow.panel) {
        const tr = r.tieRow;
        let pb = '';
        if (tr.inner) {
          // Anker im Element (zwei je Element an den Stellen x ab dem Elementrand), Einflussbreite w/2
          const xs = tr.xa.map((x) => fm(x)).join(' / ');
          pb += given(L(`Anker im Element bei x = ${xs} m ab dem Elementrand, zwei je Element; Standardelement w = ${f(tr.w)} m ab dem Wandende, das letzte als Ausgleich: Bleibt hinter dem letzten Anker mehr als der Randabstand ${fm(tr.xa[0])} m, kommt einer im Randabstand vor dem Ende dazu. Jeder Anker trägt die Breite w/2 = ${f(tr.w / 2)} m.`, `Ties in the panel at x = ${xs} m from the panel edge, two per panel; standard panel w = ${f(tr.w)} m from the wall end, the last as a filler: if more than the edge distance ${fm(tr.xa[0])} m remains behind the last tie, one more is added at the edge distance before the end. Each tie carries the width w/2 = ${f(tr.w / 2)} m.`));
          pb += eq(`n_E = \\left\\lceil \\dfrac{L}{w} \\right\\rceil = \\left\\lceil \\dfrac{${f(tr.L)}}{${f(tr.w)}} \\right\\rceil = ${tr.nE},\\qquad n = ${tr.n}`);
        } else {
          pb += given(L(`Anker im Rahmenprofil an jedem Elementstoss und an beiden Enden der Wand; Standardelement w = ${f(tr.w)} m, das letzte Element als Ausgleich.`, `Ties in the frame profile at every panel joint and at both ends of the wall; standard panel w = ${f(tr.w)} m, the last panel as a filler.`));
          pb += eq(`n_E = \\left\\lceil \\dfrac{L}{w} \\right\\rceil = \\left\\lceil \\dfrac{${f(tr.L)}}{${f(tr.w)}} \\right\\rceil = ${tr.nE},\\qquad n = n_E + 1 = ${tr.n}`);
        }
        const ly = r.lyingRow;
        const kL = ly ? r.panel.stack.levels.filter((l) => l.lying).length : 0;
        const kS = r.gurts.length - kL;
        if (ly) {
          pb += given(L(`Liegende Elemente (ℓ = ${f(ly.len)} m) ab dem Wandende, je Element zwei Anker an seinen Ankerstellen; hinter dem letzten Anker höchstens der Randabstand ${f(ly.xa[0], 3)} m, sonst einer mehr.`, `Horizontal panels (ℓ = ${f(ly.len)} m) from the wall end, two ties per panel at its tie positions; behind the last tie at most the edge distance ${f(ly.xa[0], 3)} m, otherwise one more.`));
          pb += eq(`n_L = ${ly.n}`);
          pb += res(`${tr.n} \\cdot ${kS} + ${ly.n} \\cdot ${kL} = ${underlined(`${r.tieCount}`)}\\;\\text{${L('Anker', 'ties')}}`);
        } else pb += res(`${tr.n} \\cdot ${r.gurts.length} = ${underlined(`${tr.n * r.gurts.length}`)}\\;\\text{${L('Anker', 'ties')}}`);
        add(L('Ankerstellen entlang der Wand', 'Tie positions along the wall'), L('Elementstösse und Enden', 'Panel joints and ends'), pb);
      } else if (r.tieRow.element) {
        const tr = r.tieRow;
        const we = r.walerElement;
        let pb = '';
        pb += given(L(`Riegel der Länge ℓ = ${f(tr.len)} m ab dem Wandende, je Riegel ${we.n} Anker an den Stellen ${we.xs.map((x) => f(x, 3)).join(' · ')} m; der letzte Riegel als Ausgleich kürzer.`, `Walers of length ℓ = ${f(tr.len)} m from the wall end, ${we.n} ties per waler at ${we.xs.map((x) => f(x, 3)).join(' · ')} m; the last waler shorter as a filler.`));
        pb += eq(`n_E = \\left\\lceil \\dfrac{L}{\\ell} \\right\\rceil = \\left\\lceil \\dfrac{${f(tr.L)}}{${f(tr.len)}} \\right\\rceil = ${tr.nE}`);
        if (tr.last) {
          const prop = tr.last.n === we.n && tr.last.len >= tr.len / 2 - 1e-9;
          pb += eq(`\\ell_A = L - (n_E - 1) \\cdot \\ell = ${f(tr.L)} - ${tr.nE - 1} \\cdot ${f(tr.len)} = ${f(tr.last.len)}${u('m')}`);
          pb += given(prop
            ? L(`Ausgleich mit allen ${we.n} Ankern an den anteiligen Stellen.`, `Filler with all ${we.n} ties at the proportional positions.`)
            : L(`Ausgleich kürzer als ℓ/2: ${tr.last.n} Anker in gleichem Abstand, am Rand der halbe Abstand.`, `Filler shorter than ℓ/2: ${tr.last.n} ${tr.last.n === 1 ? 'tie' : 'ties'} at equal spacing, half the spacing at the edge.`));
        }
        pb += eq(`n = ${tr.last ? `(n_E - 1) \\cdot ${we.n} + ${tr.last.n}` : `n_E \\cdot ${we.n}`} = ${tr.n}`);
        pb += res(`${tr.n} \\cdot ${r.gurts.length} = ${underlined(`${r.tieCount}`)}\\;\\text{${L('Anker', 'ties')}}`);
        add(L('Ankerstellen entlang der Wand', 'Tie positions along the wall'), L('Riegel je Element', 'Walers per panel'), pb);
      } else add(L('Ankerstellen entlang der Wand', 'Tie positions along the wall'), L('Anzahl, Abstand, Randabstand', 'Number, spacing, edge distance'), spreadBody(r.tieRow, 'a', r.gurts.length, L('Anker', 'ties')));
    }
  } else if (r.brace) {
    const b = r.brace;
    let body = '';
    const frameText = b.frame ? `${nm(b.frame.name)}: ` : '';
    if (b.frame && b.frame.geo) {
      const g = b.frame.geo;
      const gd = g.doc && DOCS[g.doc] ? `${docLabel(DOCS[g.doc])}, ` : '';
      const parts = [g.X !== undefined ? `X = ${f(g.X)} m` : '', g.a ? `a = ${f(g.a)} m` : ''].filter(Boolean).join(', ');
      body += note(L(`Skizze nach der Zeichnung des Herstellers (${gd}S. ${g.page}), ab der Betonfläche: ${parts} (X Austritt des Ankers aus der Platte${g.a ? ', a Abstützung hinten' : ''}). Gerechnet wird mit dem Hebelarm b = ${fm(b.b)} m.`, `Sketch after the manufacturer’s drawing (${gd}p. ${g.page}), from the concrete face: ${parts} (X where the anchor leaves the slab${g.a ? ', a rear support' : ''}). The calculation uses the lever arm b = ${fm(b.b)} m.`));
      const gapA = frameGap(b.frame, b.cap && b.cap.base ? b.cap.base.d : null);
      if (b.frame.shape) body += note(L(`Der Bock ist massstäblich nach der Vektorzeichnung des Herstellers nachgezeichnet (S. ${g.page}, gezeichnet mit ${nm(g.drawn)}; der Bock selbst ist für jede Schalung gleich, nur seine Lage zur Schalung ändert sich). Daraus stammt auch h_d = ${fm(b.hd)} m (Anschluss der oberen Strebe). Der Hersteller sieht je Bock zwei Anker beidseits der Bockachse vor${gapA ? ` (Abstand ${f(gapA * 100, 0)} cm)` : ''}, die Kraft geht über den Ankerriegel in die Anker${b.count === 2 ? '' : b.count ? `; gerechnet ist mit ${b.count} Anker${b.count === 1 ? '' : 'n'} je Bock` : '; gerechnet ist mit der eingegebenen Tragkraft je Bock'}.`, `The frame is redrawn to scale from the manufacturer’s vector drawing (p. ${g.page}, drawn with ${nm(g.drawn)}; the frame itself is the same for every formwork, only its position relative to the formwork changes). h_d = ${fm(b.hd)} m (connection of the upper strut) also comes from it. The manufacturer specifies two anchors per frame either side of the frame axis${gapA ? ` (${f(gapA * 100, 0)} cm apart)` : ''}, loaded through the anchor waler${b.count === 2 ? '' : b.count ? `; the calculation uses ${b.count} anchor${b.count === 1 ? '' : 's'} per frame` : '; the calculation uses the entered capacity per frame'}.`));
      if (b.emax) body += note(L(`Einflussbreite je Bock laut Belastungstabelle höchstens ${f(b.emaxTab)} m (S. ${b.frame.page})${sharp(b.k) ? `, mit γ_F = ${f(model.members.gammaF)} verschärft: ${f(b.emaxTab)} · 1.5/${f(model.members.gammaF)} = ${f(b.emax)} m` : ''}; gewählt e = ${f(b.e)} m.`, `Tributary width per frame according to the load table at most ${f(b.emaxTab)} m (p. ${b.frame.page})${sharp(b.k) ? `, reduced with γ_F = ${f(model.members.gammaF)}: ${f(b.emaxTab)} · 1.5/${f(model.members.gammaF)} = ${f(b.emax)} m` : ''}; chosen e = ${f(b.e)} m.`));
    }
    if (b.frame && b.frame.ref) {
      const rf = b.frame.ref;
      const ld = refLoad(rf);
      const fa = (ld.F * rf.e) / Math.cos(Math.PI / 4);
      const doc = DOCS[b.frame.doc];
      body += note(L(`Belastungstabelle des Herstellers (${docLabel(doc)}, ${pageRef(b.frame.page)}): σ = ${f(rf.p, 0)} kN/m², H = ${f(rf.H)} m, e = ${f(rf.e)} m → Ankerkraft Z_k = ${f(rf.Z, 0)} kN, Abstützkraft V_k = ${f(rf.V, 0)} kN je Bock. Mit demselben Druckbild (hydrostatisch bis σ, darüber konstant) gibt die Formel unten F_A = F · e / cos 45° = ${f(ld.F, 1)} · ${f(rf.e)} / 0.707 = ${f(fa, 1)} kN; der Hebelarm zur Abstützung folgt aus b = M / V_k = ${f(ld.M * rf.e, 1)} / ${f(rf.V, 0)} = ${fm(refLever(rf))} m.${rf.V1 !== undefined ? ` Kontrolle vorderer Fuss: V_1 = F · e − V_k = ${f(ld.F * rf.e, 1)} − ${f(rf.V, 1)} = ${f(ld.F * rf.e - rf.V, 1)} kN (Tabelle: ${f(rf.V1, 1)} kN).` : ''}`, `Manufacturer’s load table (${docLabel(doc)}, ${pageRef(b.frame.page)}): σ = ${f(rf.p, 0)} kN/m², H = ${f(rf.H)} m, e = ${f(rf.e)} m → anchor force Z_k = ${f(rf.Z, 0)} kN, support force V_k = ${f(rf.V, 0)} kN per frame. With the same pressure diagram (hydrostatic up to σ, constant above) the formula below gives F_A = F · e / cos 45° = ${f(ld.F, 1)} · ${f(rf.e)} / 0.707 = ${f(fa, 1)} kN; the lever arm to the rear support follows from b = M / V_k = ${f(ld.M * rf.e, 1)} / ${f(rf.V, 0)} = ${fm(refLever(rf))} m.${rf.V1 !== undefined ? ` Check at the front foot: V_1 = F · e − V_k = ${f(ld.F * rf.e, 1)} − ${f(rf.V, 1)} = ${f(ld.F * rf.e - rf.V, 1)} kN (table: ${f(rf.V1, 1)} kN).` : ''}`));
    } else if (b.frame) {
      const doc = DOCS[b.frame.doc];
      body += note(L(`${nm(b.frame.name)} nach ${docLabel(doc)}, ${pageRef(b.frame.page)}: bis H = ${f(b.frame.Hmax)} m${b.frame.pmax ? `, Frischbetondruck bis ${f(b.frame.pmax, 0)} kN/m² (Broschüre 09/2018, S. 5)` : ''}, 2 Anker je Bock unter 45°. Die Belastungstabellen stehen in einer eigenen Bemessungsunterlage des Herstellers${b.frame.shape ? `, die nicht frei zugänglich ist. b ist mit dem Abstand vom Austritt des Ankers bis zur Abstützung hinten aus der Zeichnung vorbelegt (${f(b.frame.shape.rear)} m); eine Grenze für die Einflussbreite je Bock steht erst in dieser Unterlage.` : '; h_d und b nach dessen Zeichnung eingeben.'}`, `${nm(b.frame.name)} after ${docLabel(doc)}, ${pageRef(b.frame.page)}: up to H = ${f(b.frame.Hmax)} m${b.frame.pmax ? `, fresh concrete pressure up to ${f(b.frame.pmax, 0)} kN/m² (brochure 09/2018, p. 5)` : ''}, 2 anchors per frame at 45°. The load tables are in a separate design document of the manufacturer${b.frame.shape ? ` that is not freely available. b is preset to the distance from the anchor exit to the rear support taken from the drawing (${f(b.frame.shape.rear)} m); a limit for the tributary width per frame is only given in that document.` : '; enter h_d and b from its drawing.'}`));
    }
    body += given(L(`${frameText || 'Stützbock: '}Strebe in h_d = ${fm(b.hd)} m, Fussabstand b = ${fm(b.b)} m`, `${frameText || 'Brace frame: '}strut at h_d = ${fm(b.hd)} m, base b = ${fm(b.b)} m`));
    if (b.cap) {
      const c = b.cap;
      body += given(L(`Verankerung: ${b.count} × ${nm(c.base.name)}, je Anker ${f(c.N, 1)} kN${c.bar && c.barF < c.N ? `, Stab ${nm(c.bar.name)} ${f(c.barF, 0)} kN` : ''}`, `Anchorage: ${b.count} × ${nm(c.base.name)}, ${f(c.N, 1)} kN each${c.bar && c.barF < c.N ? `, rod ${c.bar.name} ${f(c.barF, 0)} kN` : ''}`));
      body += eq(`F_{${ZUL()}} = n_A \\cdot \\min(N;\\ F_{\\text{${L('Stab', 'rod')}}}) = ${b.count} \\cdot ${f(c.F, 1)} = ${f(b.anchorF, 1)}${u('kN')}`);
    } else body += given(L(`Tragkraft der Verankerung je Bock F_zul = ${f(b.anchorF, 1)} kN (eingegeben)`, `Anchorage capacity per frame F_lim = ${f(b.anchorF, 1)} kN (entered)`));
    const R = r.reactions;
    const mShown = R.reduce((s, x) => s + Number(f(x.R)) * Number(fm(x.s)), 0);
    body += eq(`M = \\Sigma R_i \\cdot y_i = ${R.map((x) => `${fp(x.R)} \\cdot ${fm(x.s)}`).join(' + ')} ${relation(mShown, f(b.M))} ${f(b.M)}${u('kNm/m')}`);
    body += eq(`S_h = \\dfrac{M}{h_d} = \\dfrac{${f(b.M)}}{${fm(b.hd)}} ${relation(Number(f(b.M)) / Number(fm(b.hd)), f(b.Sh))} ${f(b.Sh)}${u('kN/m')}`);
    body += eq(`S = S_h \\cdot \\dfrac{\\sqrt{b^2 + h_d^2}}{b} = ${f(b.Sh)} \\cdot \\dfrac{${f(b.len, 3)}}{${fm(b.b)}} ${relation((Number(f(b.Sh)) * Number(f(b.len, 3))) / Number(fm(b.b)), f(b.S))} ${f(b.S)}${u('kN/m')}`);
    body += eq(`Z = \\dfrac{M}{b} = \\dfrac{${f(b.M)}}{${fm(b.b)}} ${relation(Number(f(b.M)) / Number(fm(b.b)), f(b.Z))} ${f(b.Z)}${u('kN/m')},\\qquad H = \\Sigma R_i = ${f(b.H)}${u('kN/m')}`);
    const an = b.anchor;
    body += given(L(`Verankerung schräg: Ankerstab mit Ankerhülse in der Bodenplatte, Neigung φ = ${f(an.phi, 0)}°. Der Anker nimmt die Fussresultierende aus H und Z auf.`, `Inclined anchorage: anchor rod with anchor sleeve in the base slab, inclination φ = ${f(an.phi, 0)}°. The anchor takes the resultant of H and Z at the foot.`));
    // Bock aus dem Katalog: Neigung nach der Unterlage des Herstellers (Prüfung 14.12.2026, catalog.js)
    if (b.frame) body += note(b.frame.angles
      ? L(`Neigung nach der Unterlage des Herstellers: Mit dem SB-Ankerlager sind ${b.frame.angles[0]}° bis ${b.frame.angles[1]}° zulässig (Hünnebeck, Stützböcke, S. 21). Ein senkrechter Anker ist nicht vorgesehen.`, `Inclination per the manufacturer’s document: with the SB anchor bearing ${b.frame.angles[0]}° to ${b.frame.angles[1]}° are permitted (Hünnebeck, brace frames, p. 21). A vertical anchor is not provided for.`)
      : L('Neigung nach der Unterlage des Herstellers: Die Anker werden unter 45° eingebaut, ein senkrechter Anker ist nicht vorgesehen. Ein steilerer Anker nimmt mehr Last auf: Bei 55° statt 45° steigt die Ankerkraft um über 20 % (Doka, Abstützbock Variabel, „Einbau von Schrägankern“).', 'Inclination per the manufacturer’s document: the anchors are installed at 45°, a vertical anchor is not provided for. A steeper anchor carries more load: at 55° instead of 45° the anchor force rises by more than 20 % (Doka, brace frame Variabel, “installing inclined anchors”).'));
    body += eq(`\\alpha = \\arctan\\dfrac{Z}{H} = \\arctan\\dfrac{${f(b.Z)}}{${f(b.H)}} = ${f(an.alphaF, 1)}^\\circ`);
    if (an.flat) {
      body += eq(`\\alpha \\le \\varphi:\\quad F_A = \\dfrac{H}{\\cos\\varphi} = \\dfrac{${f(b.H)}}{\\cos ${f(an.phi, 0)}^\\circ} ${relation(sn(f(b.H)) / Math.cos((sn(f(an.phi, 0)) * Math.PI) / 180), f(an.FA))} ${f(an.FA)}${u('kN/m')}`);
      body += note(L(`Die Resultierende ist flacher als der Anker. Der Anker zieht den Fuss mit H · tan φ = ${f(b.H * Math.tan((an.phi * Math.PI) / 180))} kN/m nach unten, mehr als Z. Der Rest von ${f(an.press)} kN/m drückt den Fuss auf die Platte.`, `The resultant is flatter than the anchor. The anchor pulls the foot down with H · tan φ = ${f(b.H * Math.tan((an.phi * Math.PI) / 180))} kN/m, more than Z. The remaining ${f(an.press)} kN/m presses the foot onto the slab.`));
    } else {
      body += eq(`\\alpha > \\varphi:\\quad F_A = \\sqrt{H^2 + Z^2} = \\sqrt{${f(b.H)}^2 + ${f(b.Z)}^2} ${relation(Math.hypot(sn(f(b.H)), sn(f(b.Z))), f(an.FA))} ${f(an.FA)}${u('kN/m')}`);
      body += eq(`\\beta = \\alpha - \\varphi = ${f(an.beta, 1)}^\\circ,\\qquad U = 2 \\cdot F_A \\cdot \\sin\\dfrac{\\beta}{2} = ${f(an.U)}${u('kN/m')}`);
      body += eq(`\\gamma = 90^\\circ - \\dfrac{\\alpha + \\varphi}{2} = ${f(an.gamma, 1)}^\\circ:\\quad U_V = U \\cdot \\sin\\gamma = ${f(an.UV)}${u('kN/m')},\\quad U_H = U \\cdot \\cos\\gamma = ${f(an.UH)}${u('kN/m')}`);
      body += note(L('Die Resultierende steht steiler als der Anker. Der Stab knickt an der Plattenoberkante, die Umlenkkraft U geht in die Bodenplatte. Bewehrung der Platte für U_V und U_H prüfen.', 'The resultant is steeper than the anchor. The rod bends at the top of the slab and the deviation force U goes into the base slab. Check the slab reinforcement for U_V and U_H.'));
    }
    body += sharp(b.k)
      ? eq(`e_{${ERF()}} = \\dfrac{F_{${ZUL()}} \\cdot 1.5}{\\gamma_F \\cdot F_A} = \\dfrac{${f(b.anchorF, 1)} \\cdot 1.5}{${f(model.members.gammaF)} \\cdot ${f(an.FA)}} ${relation((sn(f(b.anchorF, 1)) * 1.5) / (sn(f(model.members.gammaF)) * sn(f(an.FA))), f(b.eReq, 3))} ${f(b.eReq, 3)}${u('m')}`)
      : eq(`e_{${ERF()}} = \\dfrac{F_{${ZUL()}}}{F_A} = \\dfrac{${f(b.anchorF, 1)}}{${f(an.FA)}} ${relation(sn(f(b.anchorF, 1)) / sn(f(an.FA)), f(b.eReq, 3))} ${f(b.eReq, 3)}${u('m')}`);
    // eigener Bock: warum schräg (senkrecht gibt es nicht mehr, 14.12.2026)
    if (!b.frame) body += note(L('Warum schräg: Ein senkrechter Anker nähme nur den Zug Z auf, die waagrechte Kraft H bliebe ohne Halt (Reibung unter dem Bock reicht dafür nicht). Darum verankern alle Hersteller ihre Böcke schräg, meist unter 45°.', 'Why inclined: a vertical anchor would take the tension Z only, the horizontal force H would have no support (friction under the frame is not enough). That is why all manufacturers anchor their frames inclined, mostly at 45°.'));
    if (b.mode === 'calc' && b.byWaler && b.byWaler.a !== null) {
      // Gurt bzw. Riegel (und Ebenheit) verlangen einen kleineren Bockabstand als Anker und Tabelle
      const bw = b.byWaler;
      const t = byWalerText(bw);
      body += eq(b.capped
        ? `e_{\\text{${L('Anker', 'anchor')}}} = \\min(${f(b.eFree)};\\ L) = ${f(bw.a0)}${u('m')}\\quad \\text{${L(`(begrenzt auf die Wandlänge L = ${f(r.length)} m)`, `(limited to the wall length L = ${f(r.length)} m)`)}}`
        : b.limited
          ? `e_{\\text{${L('Anker', 'anchor')}}} = \\min(${f(b.eCalc)};\\ ${sharp(b.k) ? 'e_{\\max} \\cdot 1.5/\\gamma_F' : 'e_{\\max}'}) = \\min(${f(b.eCalc)};\\ ${f(b.eLim)}) = ${f(bw.a0)}${u('m')}`
          : `e_{\\text{${L('Anker', 'anchor')}}} = ${f(bw.a0)}${u('m')}\\quad \\text{${L('(abgerundet auf 5 cm)', '(rounded down to 5 cm)')}}`);
      body += note(L(`Mit e = ${f(bw.a0)} m ${t.fail} (${t.was}). Gewählt ist der grösste Abstand in 5-cm-Schritten, bei dem alles hält (Nachweise unten).`, `With e = ${f(bw.a0)} m ${t.fail} (${t.was}). Chosen is the largest spacing in 5 cm steps at which everything holds (checks below).`));
      body += res(`e = ${underlined(`${f(b.e)}${u('m')}`)}\\quad \\text{${L(`(massgebend: ${t.names})`, `(governing: ${t.names})`)}}`);
    } else if (b.mode === 'calc' && b.capped) body += res(`e = \\min(${f(b.eFree)};\\ L) = ${underlined(`${f(b.e)}${u('m')}`)}\\quad \\text{${L(`(begrenzt auf die Wandlänge L = ${f(r.length)} m; zwei Böcke)`, `(limited to the wall length L = ${f(r.length)} m; two frames)`)}}`);
    else if (b.mode === 'calc' && b.limited) body += res(`e = \\min(${f(b.eCalc)};\\ ${sharp(b.k) ? 'e_{\\max} \\cdot 1.5/\\gamma_F' : 'e_{\\max}'}) = \\min(${f(b.eCalc)};\\ ${f(b.eLim)}) = ${underlined(`${f(b.e)}${u('m')}`)}\\quad \\text{${L('(auf 5 cm abgerundet, höchstens wie in der Belastungstabelle)', '(rounded down to 5 cm, at most as in the load table)')}}`);
    else if (b.mode === 'calc') body += res(`e = ${underlined(`${f(b.e)}${u('m')}`)}\\quad \\text{${L('(abgerundet auf 5 cm)', '(rounded down to 5 cm)')}}`);
    else body += given(L(`Abstand der Stützböcke höchstens e = ${f(b.e)} m (vorgegeben)`, `Frame spacing at most e = ${f(b.e)} m (given)`));
    body += eq(`\\text{${L('je Stützbock', 'per frame')}:}\\quad S = ${f(b.per.S)}${u('kN')},\\quad Z = ${f(b.per.Z)}${u('kN')},\\quad H = ${f(b.per.H)}${u('kN')},\\quad F_A = ${f(b.per.FA)}${u('kN')}${b.per.U !== undefined ? `,\\quad U = ${f(b.per.U)}${u('kN')}` : ''}`);
    body += zulNote(b.k, model.members.gammaF, 'F', b.anchorF, 'kN');
    body += proofLine({ label: L('Anker', 'Anchor'), num: b.per.FA, ...zulDen(b.anchorF, `F_{${ZUL()}}`, b.k), numName: 'F_A \\cdot e' });
    // Grenzen des Herstellers (Frischbetondruck, Einflussbreite bei vorgegebenem Abstand) als Nachweis
    if (b.limit) {
      for (const x of b.limit.parts) {
        body += x.kind === 'p'
          ? proofLine({ label: model.pressure.method === 'liquid' ? L('Druck am Bock', 'Pressure at the frame') : L('Frischbetondruck am Bock', 'Fresh concrete pressure at the frame'), num: x.value, ...zulDen(x.tab, 'p_{\\max}', b.k), numName: '\\sigma_{\\max}', digits: 2 })
          : proofLine({ label: L('Bockabstand', 'Frame spacing'), num: x.value, ...zulDen(x.tab, 'e_{\\max}', b.k), numName: 'e', digits: 2 });
      }
      body += note(L(`Grenzen des Herstellers für ${nm(b.frame.name)}: ${b.limit.parts.map((x) => (x.kind === 'p' ? `${model.pressure.method === 'liquid' ? 'Druck' : 'Frischbetondruck'} bis p_max = ${f(x.tab, x.tab % 1 ? 2 : 0)} kN/m²${x.byH ? ` (Belastungstabelle bei H = ${f(x.H)} m)` : ''}` : `Einflussbreite je Bock bis e_max = ${f(x.tab)} m (Belastungstabelle)`)).join(', ')}. Darüber ist der Bock nicht nachgewiesen: Böcke enger stellen, ${lowerFirst(slowerText(model.pressure.method))} oder einen anderen Bock wählen.`,
        `Manufacturer’s limits for ${nm(b.frame.name)}: ${b.limit.parts.map((x) => (x.kind === 'p' ? `${model.pressure.method === 'liquid' ? 'pressure' : 'fresh concrete pressure'} up to p_max = ${f(x.tab, x.tab % 1 ? 2 : 0)} kN/m²${x.byH ? ` (load table at H = ${f(x.H)} m)` : ''}` : `tributary width per frame up to e_max = ${f(x.tab)} m (load table)`)).join(', ')}. Beyond that the frame is not verified: place the frames closer, ${lowerFirst(slowerText(model.pressure.method))} or choose another frame.`));
    }
    body += note(L('Modell: Pfosten am Fuss gelenkig verankert (Zug Z und Schub H), Strebe von h_d zum hinteren Fusspunkt im Abstand b; hinten drückt der Stützbock mit Z auf die Platte. Gurtkräfte als Einzellasten am Pfosten. Die Bodenplatte muss Zug, Druck und Umlenkkraft aufnehmen; die Werte des Herstellers (Belastungstabellen des Stützbocks) gehen vor.', 'Model: post pinned and anchored at its foot (tension Z and shear H), strut from h_d to the rear base point at distance b; at the rear the frame presses on the slab with Z. Waler forces act as point loads on the post. The base slab must take tension, compression and the deviation force; the manufacturer’s values (load tables of the brace frame) take precedence.'));
    const gw = r.panel ? L('Riegel', 'Waler') : L('Gurt', 'Waler');
    // Gurte bzw. Riegel am Pfosten angeschlossen: keiner über der Oberkante des Bocks (sonst Eingabefehler)
    const reach = frameReach(b.frame);
    if (reach) body += given(L(`Oberster ${gw} bei y = ${fm(Math.max(...r.gurts))} m ≤ Oberkante des Bocks ${f(reach)} m: alle ${r.panel ? 'Riegel' : 'Gurte'} am Pfosten angeschlossen`, `Top waler at y = ${fm(Math.max(...r.gurts))} m ≤ top of the frame ${f(reach)} m: all walers connected to the post`));
    if (b.above.length) body += note(L(`${gw} ${b.above.join(', ')} liegt über dem Strebenanschluss: Der Pfosten kragt dort aus (Biegung im Pfosten prüfen).`, `Waler ${b.above.join(', ')} lies above the strut connection: the post cantilevers there (check bending in the post).`));
    add(L('Stützbock (einhäuptige Schalung)', 'Brace frame (single-sided formwork)'), L('Kippmoment, Strebe, Anker', 'Overturning moment, strut, anchor'), body);
    add(L('Stellen der Stützböcke', 'Positions of the brace frames'), L('Anzahl, Abstand, Randabstand', 'Number, spacing, edge distance'), spreadBody(r.braceRow, 'e', 1, L('Stützböcke', 'brace frames')));
  }

  // 7. Ebenheit (letzte Zeile der Schalungsteile)
  if (r.members) {
    const m = r.members;
    const mm = model.members;
    // Ebenheit
    {
      const fl = m.flatness;
      let body = '';
      const wt = (de, en) => `w_{\\text{${L(de, en)}}}`;
      body += eq(`\\Sigma w = ${wt('Schalhaut', 'sheathing')} + ${wt('Träger', 'beam')} + ${wt('Gurt', 'waler')} = ${f(m.sheet.w * 1000)} + ${f((m.beam.wFlat || 0) * 1000)} + ${f(m.waler.w * 1000)} ${relation(sn(f(m.sheet.w * 1000)) + sn(f((m.beam.wFlat || 0) * 1000)) + sn(f(m.waler.w * 1000)), f(fl.wSum * 1000))} ${f(fl.wSum * 1000)}${u('mm')}`);
      body += note(L('Jedes Teil biegt sich zwischen seinen Auflagern durch: die Schalhaut waagrecht zwischen den Trägern, der Träger senkrecht zwischen den Gurten (Biegelinie unter dem Schnitt), der Gurt waagrecht zwischen den Ankern bzw. Stützböcken. Die grössten Werte liegen nicht an derselben Stelle; die Summe liegt auf der sicheren Seite.', 'Each part deflects between its supports: the sheathing horizontally between the beams, the beam vertically between the walers (deflection line below the section), the waler horizontally between the ties or brace frames. The maxima do not occur at the same point; the sum is on the safe side.'));
      if (m.beam.ok && f(m.beam.wFlat * 1000) !== f(m.beam.w * 1000)) body += note(L(`Träger: Durchbiegung im Bereich mit ${p.method === 'liquid' ? 'Flüssigkeit' : 'Beton'} (y = 0 … ${f(r.level)} m); der grössere Wert ${f(m.beam.w * 1000)} mm liegt darüber am unbelasteten Trägerende und zählt für die Ebenheit nicht.`, `Beam: deflection in the range with ${p.method === 'liquid' ? 'liquid' : 'concrete'} (y = 0 … ${f(r.level)} m); the larger value ${f(m.beam.w * 1000)} mm lies above it at the unloaded beam end and does not count for flatness.`));
      body += proofLine({ label: L('Ebenheit', 'Flatness'), num: fl.wSum * 1000, den: mm.wLimit, numName: '\\Sigma w', denName: `s_{${ZUL()}}`, digits: 2 });
      body += note(L('Zulässiges Stichmass s_zul nach der verlangten Ebenheit wählen (DIN 18202:2019-07, Tabelle 3).', 'Choose the permissible deviation s_lim from the required flatness (DIN 18202:2019-07, table 3).'));
      add(L('Nachweis Ebenheit', 'Check flatness'), L('Summe der Durchbiegungen', 'Sum of deflections'), body);
    }
  }
  return roundingNote(approx) + parts.join('');
}

// Stellen über die Länge L verteilen (formwork.js spreadPoints): Rechnung für den Lösungsweg
function spreadBody(row, sym, rows, what) {
  let body = '';
  const Lw = row.L;
  // mindestens zwei Stellen (raised: Anker je Gurt, Böcke je Wand), sonst dreht die Schalung um die eine (Änderungsprüfung 26.12.)
  const nUp = Math.max(1, Math.ceil(Lw / row.amax - 1e-9));
  body += row.raised
    ? eq(`n = \\max\\left(2;\\ \\left\\lceil \\dfrac{L}{${sym}} \\right\\rceil\\right) = \\max\\left(2;\\ \\left\\lceil \\dfrac{${f(Lw)}}{${f(row.amax)}} \\right\\rceil\\right) = \\max(2;\\ ${nUp}) = ${row.n}`)
    : eq(`n = \\left\\lceil \\dfrac{L}{${sym}} \\right\\rceil = \\left\\lceil \\dfrac{${f(Lw)}}{${f(row.amax)}} \\right\\rceil = \\left\\lceil ${f(Lw / row.amax, 3)} \\right\\rceil = ${row.n}`);
  if (row.raised) body += note(L('Mindestens zwei Stellen, sonst dreht die Schalung um die eine.', 'At least two positions, otherwise the formwork rotates about the single one.'));
  if (row.n === 1) {
    body += eq(`r = \\dfrac{L}{2} = ${f(row.r, 3)}${u('m')}`);
  } else {
    // Opus-Prüfung 26.12., F2: auf- oder abgerundet, von zwei gültigen Varianten die mit dem kleineren Rand
    const upNo = row.upWhy === 'r' ? L('aufgerundet läge die letzte Stelle ausserhalb der Wand', 'rounded up, the last position would lie outside the wall')
      : row.upWhy === 'e' ? L('aufgerundet läge die letzte Stelle näher als s/4 am Ende', 'rounded up, the last position would be closer than s/4 to the end') : L(`aufgerundet wäre s grösser als ${sym}`, `rounded up, s would exceed ${sym}`);
    const cm = row.step === 0.05 ? '5' : '1';
    const why1 = L(`Mit 5 cm wäre s grösser als ${sym} oder der Rand zu breit.`, `With 5 cm, s would exceed ${sym} or the edge would get too wide.`);
    const how = row.raised
      ? L('s = L/n: je eine halbe Teilung vom Ende (r = s/2).', 's = L/n: half a spacing from each end (r = s/2).')
      : row.step === 0
      ? L(`s genau L/n: Auf 5 cm oder 1 cm gerundet wäre s grösser als ${sym} oder der Rand zu breit.`, `s exactly L/n: rounded to 5 cm or 1 cm, s would exceed ${sym} or the edge would get too wide.`)
      : `${row.round === 'up'
        ? L(`s auf ${cm} cm aufgerundet (s ≤ ${sym}): Der Rand wird kleiner als beim Abrunden.`, `s rounded up to ${cm} cm (s ≤ ${sym}): the edge gets smaller than when rounding down.`)
        : row.round === 'down'
          ? L(`s auf ${cm} cm abgerundet: ${upNo}.`, `s rounded down to ${cm} cm: ${upNo}.`)
          : L(`L/n liegt im ${cm}-cm-Raster.`, `L/n lies on the ${cm} cm grid.`)}${row.step === 0.01 ? ` ${why1}` : ''}`;
    body += eq(`s = \\dfrac{L}{n} = \\dfrac{${f(Lw)}}{${row.n}} = ${f(Lw / row.n, 3)} \\;\\rightarrow\\; s = ${fm(row.s)}${u('m')}`);
    body += note(how);
    body += row.step === 0
      ? eq(`r = \\dfrac{L - (n - 1) \\cdot s}{2} = \\dfrac{L}{2n} = \\dfrac{${f(Lw)}}{2 \\cdot ${row.n}} = ${fm(row.r)}${u('m')}`)
      : eq(`r = \\dfrac{L - (n - 1) \\cdot s}{2} = \\dfrac{${f(Lw)} - ${row.n - 1} \\cdot ${fm(row.s)}}{2} = ${fm(row.r)}${u('m')}`);
    body += eq(`\\text{${L('Einflussbreite am Rand', 'tributary width at the edge')}:}\\quad r + \\dfrac{s}{2} = ${fm(row.edge)}${u('m')} \\le ${sym} = ${f(row.amax)}${u('m')}\\;\\checkmark`);
  }
  body += res(rows > 1 ? `${row.n} \\cdot ${rows} = ${underlined(`${row.n * rows}`)}\\;\\text{${what}}` : `${underlined(`${row.n}`)}\\;\\text{${what}}`);
  body += note(L(`${row.n} Stellen je Reihe im Abstand s, am Anfang und am Ende im Randabstand r; keine Stelle trägt mehr als die Breite ${sym}.`, `${row.n} positions per row at spacing s, at the start and the end at edge distance r; no position carries more than the width ${sym}.`));
  return body;
}

// ---------- Auftrieb ----------

export function buoyancySolution(model, r, { explain = false } = {}) {
  const b = model.buoyancy;
  const approx = approxMark();
  const parts = [];
  let n = 0;
  const add = (title, hint, body) => parts.push(step(++n, title, hint, body));
  const manyParts = r.rows.reduce((sum, x) => sum + (x.item.n || 1), 0) > 1;
  // Name des Nutzers: „_“ als Zeichenreferenz, sonst macht subs() in given() daraus einen Index (Rohr_DN100)
  const label = (row, i) => (row.item.name ? escapeHtml(row.item.name).replace(/_/g, '&#95;') : `${L('Teil', 'Part')} ${i + 1}`);
  // Angaben so genau wie getippt (fv), Volumen mit vier gültigen Ziffern (sig4), „≈“ aus relation(), wo die gezeigten
  // Zahlen die Rechnung nicht genau ergeben (Opus-Prüfung 26.12., B1: vorher „0.13 · 0.13 · 1.00 · 1 = 0.0156“ für
  // b = h = 0.125 m und V = 0.000351 als „0.0003“)
  {
    let body = '';
    r.rows.forEach((row, i) => {
      const it = row.item;
      const D = fv(it.D, 3);
      const bt = fv(it.b);
      const ht = fv(it.h);
      const lt = fv(it.l);
      const V1 = fv(it.V, 3);
      const Vt = sig4(row.V);
      body += given(`${label(row, i)}: ${it.kind === 'pipe' ? L(`Rohr D = ${D} m`, `pipe D = ${D} m`) : it.kind === 'rect' ? L(`Querschnitt ${bt} × ${ht} m`, `cross-section ${bt} × ${ht} m`) : L(`Volumen ${V1} m³ je Stück`, `volume ${V1} m³ each`)}, n = ${it.n}${it.kind !== 'volume' ? `, l = ${lt} m` : ''}`);
      if (it.kind === 'pipe') body += eq(`V = \\dfrac{\\pi \\cdot D^2}{4} \\cdot l \\cdot n = \\dfrac{\\pi \\cdot ${D}^2}{4} \\cdot ${lt} \\cdot ${it.n} ${relation(((Math.PI * sn(D) * sn(D)) / 4) * sn(lt) * it.n, Vt)} ${Vt}${u('m^3')}`);
      else if (it.kind === 'rect') body += eq(`V = b \\cdot h \\cdot l \\cdot n = ${bt} \\cdot ${ht} \\cdot ${lt} \\cdot ${it.n} ${relation(sn(bt) * sn(ht) * sn(lt) * it.n, Vt)} ${Vt}${u('m^3')}`);
      else body += eq(`V = ${V1} \\cdot ${it.n} ${relation(sn(V1) * it.n, Vt)} ${Vt}${u('m^3')}`);
    });
    if (r.rows.length > 1) body += res(`V = ${underlined(`${sig4(r.V)}${u('m^3')}`)}`);
    add(L('Verdrängtes Volumen', 'Displaced volume'), manyParts ? L('Volumen der Teile im Medium', 'Volume of the parts in the medium') : L('Volumen des Teils im Medium', 'Volume of the part in the medium'), body);
  }
  {
    let body = '';
    const gt = fv(b.gamma, 1);
    body += given(L(`Wichte des Mediums γ = ${gt} kN/m³`, `Unit weight of the medium γ = ${gt} kN/m³`));
    if (explain) body += methodWhy('buoyancy');
    body += res(`F_A = \\gamma \\cdot V = ${gt} \\cdot ${sig4(r.V)} ${relation(sn(gt) * sn(sig4(r.V)), f(r.FA, 3))} ${underlined(`${f(r.FA, 3)}${u('kN')}`)}`);
    add(L('Auftrieb', 'Uplift'), L('Archimedes: Gewicht des verdrängten Mediums', 'Archimedes: weight of the displaced medium'), body);
  }
  {
    let body = '';
    r.rows.forEach((row, i) => {
      const it = row.item;
      const per = it.kind === 'volume' ? L('je Stück', 'each') : L('je m', 'per m');
      const kNu = it.kind === 'volume' ? 'kN' : 'kN/m';
      // g in kN (je m bzw. je Stück), wie es in die Zeile G eingesetzt wird
      let g = fv(it.g, 3);
      // TB13: auch Teile in kg mit Namen, dann die Umrechnung
      if (it.gUnit === 'kg') {
        const gk = fv(it.g, 2);
        g = sig4(row.g);
        body += given(`${label(row, i)}: g = ${gk} ${it.kind === 'volume' ? 'kg' : 'kg/m'} (${per})`) + eq(`g_{${i + 1}} = ${gk}${u(it.kind === 'volume' ? 'kg' : 'kg/m')} \\cdot ${G_ACC} / 1000 ${relation((sn(gk) * G_ACC) / 1000, g)} ${g}${u(kNu)}`);
      } else body += given(`${label(row, i)}: g = ${g} ${kNu} (${per})`);
      const lt = fv(it.l);
      body += eq(it.kind === 'volume' ? `G_{${i + 1}} = ${g} \\cdot ${it.n} ${relation(sn(g) * it.n, f(row.G, 3))} ${f(row.G, 3)}${u('kN')}` : `G_{${i + 1}} = ${g} \\cdot ${lt} \\cdot ${it.n} ${relation(sn(g) * sn(lt) * it.n, f(row.G, 3))} ${f(row.G, 3)}${u('kN')}`);
    });
    if (r.rows.length > 1) body += res(`G = ${underlined(`${f(r.G, 3)}${u('kN')}`)}`);
    add(L('Eigengewicht', 'Self-weight'), manyParts ? L('hält die Teile unten', 'holds the parts down') : L('hält das Teil unten', 'holds the part down'), body);
  }
  const rt = resText(r.res);
  {
    let body = '';
    const ga = fv(b.gammaA);
    const gg = fv(b.gammaG);
    body += eq(`F_{\\text{res}} = \\gamma_A \\cdot F_A - \\gamma_G \\cdot G = ${ga} \\cdot ${f(r.FA, 3)} - ${gg} \\cdot ${f(r.G, 3)} ${relation(sn(ga) * sn(f(r.FA, 3)) - sn(gg) * sn(f(r.G, 3)), rt)} ${rt}${u('kN')}`);
    body += res(r.floats
      ? `F_{\\text{res}} = ${underlined(`${rt}${u('kN')}`)}\\ \\text{${L('nach oben: halten!', 'upwards: hold down!')}}`
      : `F_{\\text{res}} = ${rt}${u('kN')} \\le 0\\ \\text{${L('– das Eigengewicht hält', '– the self-weight holds')}}`);
    // Vorgaben und Grund wie model.js GAMMA_A_OF (Opus-Prüfung 26.12., A1 und C6: vorher „frei wählbar“)
    body += note(L('γ_A, γ_G: Lastbeiwerte für den Auftrieb (ungünstig, 1 bis 2) und das Eigengewicht (günstig, 0 bis 1). Vorgabe nach DIN 1054:2010-12, Tab. A 2.1, Aufschwimmen (UPL) im Bauzustand: γ_A = 1.30 im Frischbeton, denn Frischbeton ist im Bauzustand eine veränderliche Einwirkung (EN 1991-1-6, SCI Advisory Desk AD 346); γ_A = 1.05 im Wasser (ständig); γ_G = 0.95.',
      'γ_A, γ_G: load factors for uplift (unfavourable, 1 to 2) and self-weight (favourable, 0 to 1). Default to DIN 1054:2010-12, table A 2.1, uplift (UPL) in the construction stage: γ_A = 1.30 in fresh concrete, because fresh concrete is a variable action during execution (EN 1991-1-6, SCI Advisory Desk AD 346); γ_A = 1.05 in water (permanent); γ_G = 0.95.'));
    add(L('Resultierende', 'Resultant'), L('Auftrieb gegen Eigengewicht', 'Uplift against self-weight'), body);
  }
  if (r.holder) {
    const h = r.holder;
    let body = '';
    const Ft = fv(h.F);
    body += given(L(`Zulässige Last je Halterung (Gebrauchslast laut Hersteller, nicht Bruchlast) F_zul = ${Ft} kN`, `Permissible load per hold-down (working load from the manufacturer, not breaking load) F_lim = ${Ft} kN`));
    body += eq(`n_{${ERF()}} = \\dfrac{F_{\\text{res}}}{F_{${ZUL()}}} = \\dfrac{${rt}}{${Ft}} ${countText(r.res / h.F, h.count, sn(rt) / sn(Ft))} \\rightarrow ${h.count}`);
    if (h.e) body += res(`e = \\dfrac{F_{${ZUL()}}}{F_{\\text{res}}/l} = \\dfrac{${Ft}}{${sig4(h.perM)}} ${relation(sn(Ft) / sn(sig4(h.perM)), f(h.e))} ${underlined(`${f(h.e)}${u('m')}`)}`);
    if (h.e && h.e >= h.l) body += note(L(`e ≥ l = ${fv(h.l)} m: Der zulässige Abstand ist grösser als das Teil lang ist, massgebend ist die Anzahl n = ${h.count}.`, `e ≥ l = ${fv(h.l)} m: the permissible spacing is larger than the part is long, the number n = ${h.count} governs.`));
    if (h.e && r.rows.reduce((s, x) => s + x.item.n, 0) > 1) body += note(L('Der Abstand gilt für Halterungen, die alle Teile gemeinsam halten (Bündel). Hält jede Halterung nur ein Teil, ist der Abstand je Teil grösser: e = F_zul / (F_res je Teil / l).', 'The spacing applies to hold-downs that hold all parts together (bundle). If each hold-down holds one part only, the spacing per part is larger: e = F_lim / (F_res per part / l).'));
    // C10 (Opus-Prüfung 26.12.): ohne Abstand ein Satz, warum (vorher fehlte er wortlos)
    if (!h.e) body += note(noSpacingText());
    add(L('Halterungen', 'Hold-downs'), h.e ? L('Anzahl und Abstand', 'Number and spacing') : L('Anzahl', 'Number'), body);
  }
  return roundingNote(approx) + parts.join('');
}

// F_res mit drei Stellen; schwimmt das Teil nur knapp auf (0 < F_res < 0.0005 kN), mit so vielen, dass nicht
// „0.000 kN nach oben“ dasteht (Opus-Prüfung 26.12., C2). Gleich in Kopf, Gruppe, Skizze und Lösungsweg.
export const resText = (v) => {
  let d = 3;
  while (d < 9 && v > 1e-9 && Number(fixed(v, d)) === 0) d++;
  return fixed(v, d);
};

// n_erf = F_res / F_zul mit Relation und Wert vor „→ n“: nie als ganze Zahl unter der Anzahl („2.00 → 3“, Opus-Prüfung
// 26.12., C1) – mehr Stellen, bis die Zahl über n − 1 liegt; bei einer Halterung und sehr kleinem Wert „< 0.0001“.
// calc: Quotient der gezeigten Zahlen (für „=“ oder „≈“)
export function countText(ratio, count, calc) {
  for (let d = 2; d <= (count > 1 ? 9 : 4); d++) {
    const t = f(ratio, d);
    if (Number(t) > count - 1) return `${relation(calc, t)} ${t}`;
  }
  return '< 0.0001';
}

// Halterungen ohne Abstand e (Opus-Prüfung 26.12., C10): ungleich lange Teile oder Teile als Volumen
export const noSpacingText = () => L('Kein Abstand e: Er gilt nur, wenn alle Teile Rohre oder Kästen gleicher Länge sind. Hier zählt nur die Anzahl n der Halterungen.', 'No spacing e: it applies only if all parts are pipes or boxes of the same length. Here only the number n of hold-downs counts.');

// „Warum?“-Box zum Verfahren (nur im Erklärmodus sichtbar)
export function methodWhy(method) {
  if (method === 'din') return why(L('Warum ist der Druck unten konstant?', 'Why is the pressure constant at the bottom?'), [L('Frischbeton verhält sich zuerst wie eine Flüssigkeit. Mit der Zeit steift er an und überträgt den Druck nicht mehr voll: Ab der hydrostatischen Druckhöhe h_s nimmt der Druck nicht weiter zu.', 'Fresh concrete first behaves like a liquid. Over time it stiffens and no longer transmits the full pressure: below the hydrostatic pressure height h_s the pressure does not increase further.'), L('Je schneller betoniert wird (v) und je flüssiger der Beton ist, desto grösser wird σ_hk,max.', 'The faster the placing (v) and the more fluid the concrete, the larger σ_hk,max.')]);
  if (method === 'hydro') return why(L('Warum voll hydrostatisch?', 'Why fully hydrostatic?'), [L('Solange der Beton über die ganze Höhe weich bleibt, trägt er sich nicht selbst und drückt wie eine Flüssigkeit: σ = γ_c · H. Das ist die obere Grenze jedes Ansatzes. Sie gilt zum Beispiel, wenn Aussenrüttler den ganzen Beton in Bewegung halten oder wenn von unten gepumpt wird.', 'As long as the concrete stays soft over the full height, it does not support itself and pushes like a liquid: σ = γ_c · H. This is the upper limit of every approach. It applies, for example, when external vibrators keep all the concrete moving or when it is pumped in from below.')]);
  if (method === 'liquid') return why(L('Warum steigt der Druck linear mit der Tiefe?', 'Why does the pressure rise linearly with depth?'), [L('Eine Flüssigkeit kann keine Schubspannung aufnehmen. Der Druck in der Tiefe z ist deshalb in alle Richtungen gleich gross und gleich dem Gewicht der Säule darüber: σ = γ · z. Am Spiegel ist er null, am Boden am grössten.', 'A liquid cannot carry shear stress. The pressure at depth z is therefore the same in all directions and equal to the weight of the column above: σ = γ · z. It is zero at the surface and largest at the bottom.')]);
  if (method === 'buoyancy') return why(L('Warum zählt das verdrängte Volumen?', 'Why does the displaced volume count?'), [L('Das Medium drückt von allen Seiten auf das Teil. Unten ist es tiefer und drückt stärker als oben. Die Summe dieser Drücke ist eine Kraft nach oben, so gross wie das Gewicht des verdrängten Mediums (Archimedes). Ein Leerrohr zählt mit dem Aussendurchmesser, weil das Medium nicht eindringt.', 'The medium presses on the part from all sides. At the bottom it is deeper and presses harder than at the top. The sum of these pressures is an upward force equal to the weight of the displaced medium (Archimedes). An empty duct counts with its outer diameter because the medium does not get in.')]);
  if (method === 'es') return why(L('Woher kommt K?', 'Where does K come from?'), [L('K berücksichtigt, wie schnell der Beton ansteift: Kalter und flüssiger Beton bleibt länger weich und drückt stärker.', 'K accounts for how fast the concrete stiffens: cold and fluid concrete stays soft longer and pushes harder.')]);
  return '';
}
