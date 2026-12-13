// Gleicher Lösungsweg für den Träger in StatiCulator Web und BeamSmith Web: Für dieselben Fälle (gleiches System,
// also gleiche Schnittgrössen, gleiches Profil) erwarten beide Apps dieselben Schritttitel, dieselben
// Nachweiszeilen und – wo hier angegeben – dieselben Verhältnisse. Jede App gibt eine Funktion mit, die einen Fall
// mit ihrem eigenen Formular rechnet und den Lösungsweg (HTML) liefert; die Erwartung steht nur hier.
import { stepOutline, outlineErrors, relation } from './steps.js';
import { TIMBER_BEAM } from './beam-check.js';

// „=“ nur, wenn die gezeigten Zahlen aufgehen (sonst „≈“, steps.js relation): prüft im Lösungsweg alle Stellen, an denen
// nur Zahlen stehen – Brüche \dfrac{a · b}{c} und Produkte = a · b · c (in N, Ergebnis in kN) vor „=“ bzw. „\approx“.
// Liefert { errors, count } (count: geprüfte Stellen).
const decodeTex = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const NUM = String.raw`-?\d+(?:\.\d+)?`;
const product = (text) => {
  const parts = text.split(/\s*\\cdot\s*/).map((p) => p.trim());
  return parts.every((p) => new RegExp(`^${NUM}$`).test(p)) ? parts.reduce((a, p) => a * Number(p), 1) : NaN;
};
export function relationErrors(html) {
  const sources = [...String(html).matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>|<code>([\s\S]*?)<\/code>/g)].map((m) => decodeTex(m[1] || m[2]));
  const errors = [];
  let count = 0;
  const result = String.raw`(=|\\approx) (?:\\underline\{\\underline\{)?(${NUM})`;
  const fraction = new RegExp(String.raw`\\dfrac\{([^{}]+)\}\{([^{}]+)\} ${result}`, 'g');
  const times = new RegExp(String.raw`= ((?:${NUM} \\cdot )+${NUM})(\\,\\text\{N\})? ${result}`, 'g');
  const test = (calc, sign, shown, where) => {
    if (!Number.isFinite(calc)) return;
    count++;
    const want = relation(calc, shown) === '=' ? '=' : '\\approx';
    if (sign !== want) errors.push(`„${sign === '=' ? '=' : '≈'}“ falsch in ${where} (gerechnet ${calc.toPrecision(8)}, gezeigt ${shown})`);
  };
  for (const tex of sources) {
    for (const m of tex.matchAll(fraction)) test(product(m[1]) / product(m[2]), m[3], m[4], m[0]);
    for (const m of tex.matchAll(times)) test(product(m[1]) / (m[2] ? 1000 : 1), m[3], m[4], m[0]);
  }
  return { errors, count };
}

// system: Länge in m, Lager [Art, x], Gleichlasten q in kN/m von x1 bis x2 (nach unten)
// design: material 'steel' (family, profile, grade, plastic) oder 'timber' (timber, b, h, exposure, lA); gamma, limit
// blocks: Bausteine je Schritt (stepBlocks) – gleiche Zeilenarten und Nachschlage-Marken in beiden Apps. Im Nachweis
// zuletzt die Angabe „Nicht nachgewiesen: Kippen …“ (given, in jeder Stufe sichtbar).
// proofs: [Bezeichnung, Verhältnis oder null]. Verhältnisse von Hand: IPE 300 S235 W_pl,y = 628 cm³,
// M_Rd = 628 · 23.5 / 1.05 = 14 055 kNcm = 140.6 kNm; A_v = 25.7 cm², V_Rd = 25.7 · 23.5 / (√3 · 1.05) = 332 kN;
// W_el,y = 557 cm³, M_Rd = 124.7 kNm. GL24h 160/400: W = 160 · 400² / 6 = 4.27 · 10⁶ mm³, M_Rd = 4.27 · 16 = 68.3 kNm,
// V_Rd = 160 · 400 · 1.8 / 1.5 = 76.8 kN; mit η_w = 0.8 M_Rd = 54.6 kNm, V_Rd = 61.4 kN, f_c,90,d = 1.9 · 0.8 = 1.52.
export const BEAM_OUTLINE_CASES = [
  {
    id: 'steel', title: 'Stahl IPE 300 S235, Einfeldträger 6 m, q = 10 kN/m (M = 45 kNm, V = 30 kN), l/400',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'steel', family: 'IPE', profile: 'IPE 300', grade: 'S235', plastic: true, gamma: 1, limit: 400 },
    steps: ['Bemessungsschnittgrössen', 'Erforderliches Widerstandsmoment', 'Gewählt: IPE 300', 'Querkraft', 'Durchbiegung', 'Nachweis'],
    // 45 / 140.6 = 0.32; 30 / 332 = 0.09; w = 5 · 10 · 6⁴ / (384 · 17 550) = 9.6 mm, 9.6 / 15 = 0.64
    proofs: [['Biegung', '0.32'], ['Querkraft', '0.09'], ['Durchbiegung', '0.64']],
    blocks: ["res res note", "given res note", "given+src eq res+src sketch", "eq+src eq res+src note sketch", "eq res note", "proof proof proof given"],
  },
  {
    id: 'steel-cantilever', title: 'Stahl IPE 300 S235, Feld 6 m und Kragarm 2 m, q = 10 kN/m (M_Feld = 35.6 kNm), l/400',
    system: { length: 8, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 8 }] },
    design: { material: 'steel', family: 'IPE', profile: 'IPE 300', grade: 'S235', plastic: true, gamma: 1, limit: 400 },
    steps: ['Bemessungsschnittgrössen', 'Erforderliches Widerstandsmoment', 'Gewählt: IPE 300', 'Querkraft', 'Durchbiegung', 'Nachweis'],
    // A = 26.67 kN, M_max bei x = 2.67 m: 26.67 · 2.67 − 10 · 2.67² / 2 = 35.6 kNm → 35.6 / 140.6 = 0.25
    proofs: [['Biegung', '0.25'], ['Querkraft', null], ['Durchbiegung Feld', null], ['Durchbiegung Kragarm rechts', null]],
    blocks: ["res res note", "given res note", "given+src eq res+src sketch", "eq+src eq res+src note sketch", "eq res res note", "proof proof proof proof given"],
  },
  {
    id: 'steel-elastic', title: 'Stahl IPE 300 S235 elastisch, γ_F = 1.5, ohne Durchbiegung',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'steel', family: 'IPE', profile: 'IPE 300', grade: 'S235', plastic: false, gamma: 1.5, limit: 0 },
    steps: ['Bemessungsschnittgrössen', 'Erforderliches Widerstandsmoment', 'Gewählt: IPE 300', 'Querkraft', 'Nachweis'],
    // M_d = 1.5 · 45 = 67.5 kNm, 67.5 / 124.7 = 0.54; V_d = 45 kN, 45 / 332 = 0.14
    proofs: [['Biegung', '0.54'], ['Querkraft', '0.14']],
    blocks: ["res res", "given res note", "given+src eq res sketch", "eq+src eq res note sketch", "proof proof given"],
  },
  {
    id: 'steel-span', title: 'Stahl IPE 300 S235, Einfeldträger 6 m, dazu grösste Spannweite für q_d = 20 kN/m',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'steel', family: 'IPE', profile: 'IPE 300', grade: 'S235', plastic: true, gamma: 1, limit: 400, qSpan: 20 },
    steps: ['Bemessungsschnittgrössen', 'Erforderliches Widerstandsmoment', 'Gewählt: IPE 300', 'Querkraft', 'Durchbiegung', 'Grösste Spannweite', 'Nachweis'],
    // l_V = 2 · 332 / 20 = 33.2 m, l_M = √(8 · 140.6 / 20) = 7.50 m → l_max = 7.50 m (Biegung massgebend)
    proofs: [['Biegung', '0.32'], ['Querkraft', '0.09'], ['Durchbiegung', '0.64']],
    blocks: ["res res note", "given res note", "given+src eq res+src sketch", "eq+src eq res+src note sketch", "eq res note", "eq eq res note", "proof proof proof given"],
  },
  {
    // Schnittgrössen von Hand: ohne System keine Durchbiegung (und beim Holz kein Querdruck)
    id: 'steel-manual', title: 'Stahl IPE 300 S235, Schnittgrössen von Hand M_d = 80 kNm, V_d = 40 kN',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'steel', family: 'IPE', profile: 'IPE 300', grade: 'S235', plastic: true, gamma: 1, limit: 400, source: 'manual', M: 80, V: 40 },
    steps: ['Bemessungsschnittgrössen', 'Erforderliches Widerstandsmoment', 'Gewählt: IPE 300', 'Querkraft', 'Nachweis'],
    // 80 / 140.6 = 0.57; 40 / 332 = 0.12
    proofs: [['Biegung', '0.57'], ['Querkraft', '0.12']],
    blocks: null,
  },
  {
    id: 'steel-class3', title: 'Stahl HEA 260 S355, plastisch gewählt: Querschnittsklasse 3 → elastisch',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'steel', family: 'HEA', profile: 'HEA 260', grade: 'S355', plastic: true, gamma: 1, limit: 400 },
    steps: ['Bemessungsschnittgrössen', 'Erforderliches Widerstandsmoment', 'Gewählt: HEA 260', 'Querkraft', 'Durchbiegung', 'Nachweis'],
    // Flansch c/t = (260 − 7.5 − 2 · 24) / 2 / 12.5 = 8.18 > 10 ε = 8.14 (ε = 0.81) → Klasse 3, elastisch mit der
    // Spannung in Flanschmitte (SIA 263, C5): W̄_y = I_y / ((h − t_f)/2) = 10 455 / ((25.0 − 1.25)/2) = 880.4 cm³,
    // M_Rd = 880.4 · 35.5 / 1.05 = 29 767 kNcm = 297.7 kNm (W_el,y = 836.4 gäbe 282.8,
    // plastisch mit W_pl,y = 919.8 wären es 311.0), 45 / 297.7 = 0.15
    proofs: [['Biegung', '0.15'], ['Querkraft', null], ['Durchbiegung', null]],
    blocks: ["res res note", "given res note", "given+src given eq eq res sketch", "eq+src eq res note sketch", "eq res note", "proof proof proof given"],
  },
  {
    id: 'timber', title: 'Holz GL24h 160/400, Einfeldträger 6 m, q = 10 kN/m, l/400',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'timber', timber: 'GL24h', b: 160, h: 400, exposure: 'dry', lA: null, gamma: 1, limit: 400 },
    steps: ['Bemessungsschnittgrössen', 'Festigkeiten', 'Erforderliche Höhe', 'Biegung', 'Schub', 'Querdruck am Lager', 'Durchbiegung', 'Nachweis'],
    // 45 / 68.3 = 0.66; 30 / 76.8 = 0.39
    proofs: [['Biegung', '0.66'], ['Schub', '0.39'], ['Durchbiegung', null]],
    blocks: ["res res note", "given+src given res note", "eq eq res note", "eq res sketch", "res note", "given+src res res note", "eq res note", "proof proof proof given"],
  },
  {
    id: 'timber-bearing', title: 'Holz GL24h 160/400 bewittert (η_w = 0.8), Auflagerlänge 100 mm',
    system: { length: 6, supports: [['fest', 0], ['rolle', 6]], loads: [{ q: 10, x1: 0, x2: 6 }] },
    design: { material: 'timber', timber: 'GL24h', b: 160, h: 400, exposure: 'partial', lA: 100, gamma: 1, limit: 400 },
    steps: ['Bemessungsschnittgrössen', 'Festigkeiten', 'Erforderliche Höhe', 'Biegung', 'Schub', 'Querdruck am Lager', 'Durchbiegung', 'Nachweis'],
    // 45 / 54.6 = 0.82; 30 / 61.4 = 0.49; σ_c,90,d = 30 000 / (160 · 100) = 1.88, 1.88 / 1.52 = 1.23 > 1.0
    proofs: [['Biegung', '0.82'], ['Schub', '0.49'], ['Querdruck A', '1.23'], ['Querdruck B', '1.23'], ['Durchbiegung', null]],
    blocks: ["res res note", "given+src given res note", "eq eq res note", "eq res sketch", "res note", "given+src res res note", "eq res note", "proof proof proof proof proof given"],
  },
];

// Bausteine je Schritt in der Reihenfolge, in der sie stehen: given, eq, res, note, proof, sketch; „+src“ mit
// Nachschlage-Marke. Zwei Apps mit gleicher Folge zeigen denselben Lösungsweg (gleiche Zeilenarten, gleiche Marken).
const BLOCKS = /<(?:p|div|figure) class="(sol-note sol-given|sol-eq sol-with-src|sol-eq|sol-res sol-with-src|sol-res sol-proof[^"]*|sol-res|sol-note|d-sec)"/g;
export function stepBlocks(html) {
  const out = [];
  const re = /<section class="sol-step[^"]*"[^>]*>\s*<h3[^>]*>[\s\S]*?<\/h3>([\s\S]*?)<\/section>/g;
  let m;
  while ((m = re.exec(String(html)))) {
    const body = m[1];
    const kinds = [];
    let b;
    BLOCKS.lastIndex = 0;
    while ((b = BLOCKS.exec(body))) {
      const cls = b[1];
      if (cls === 'sol-note sol-given') {
        const end = body.indexOf('</p>', b.index);
        kinds.push(body.slice(b.index, end).includes('class="sol-src"') ? 'given+src' : 'given');
      } else if (cls.startsWith('sol-res sol-proof')) kinds.push('proof');
      else kinds.push({ 'sol-eq sol-with-src': 'eq+src', 'sol-eq': 'eq', 'sol-res sol-with-src': 'res+src', 'sol-res': 'res', 'sol-note': 'note', 'd-sec': 'sketch' }[cls]);
    }
    out.push(kinds.join(' '));
  }
  return out;
}

// Kurzer Fingerabdruck (FNV-1a, 32 bit) eines Texts je Schritt: gleich in beiden Apps, wenn jede Zahl, jede Einheit,
// jede Rundung und jeder Satz übereinstimmt
export function textHash(texts) {
  let h = 0x811c9dc5;
  const text = texts.map((lines) => lines.join('\n')).join('\n--\n');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const decodeHtml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const plainText = (html) => decodeHtml(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// Erklärmodus („Erklärt“) je Schritt: Titel der „Warum?“-Box, ihre Absätze (ohne die Absätze nur einer App,
// class="why-app") und die Begriffe. Liefert [{ title, why: [Zeilen] | null, terms: [Zeilen] }].
export function explainTexts(html) {
  const out = [];
  const re = /<section class="sol-step[^"]*"[^>]*>\s*<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)<\/section>/g;
  let m;
  while ((m = re.exec(String(html)))) {
    const body = m[2];
    const box = body.match(/<details class="why"><summary>[\s\S]*?<span>([\s\S]*?)<\/span><\/summary>([\s\S]*?)<\/details>/);
    let why = null;
    if (box) {
      why = [plainText(box[1])];
      const para = /<p>([\s\S]*?)<\/p>/g;
      let p;
      while ((p = para.exec(box[2]))) why.push(plainText(p[1]));
    }
    const terms = [];
    const term = /<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g;
    let t;
    while ((t = term.exec(body))) terms.push(`${plainText(t[1])}: ${plainText(t[2])}`);
    out.push({ title: plainText(m[1].replace(/<span class="sol-hint">[\s\S]*$/, '')), why, terms });
  }
  return out;
}

// Erklärmodus gleich in beiden Apps: jeder Schritt mit „Warum?“-Box, Fingerabdruck von Boxen und Begriffen
// (want: Sollwert oder null; from: erst ab diesem Schritt, z. B. 1 beim Zugstab, dessen erster Schritt der App gehört).
// Liefert die Fehler und den Fingerabdruck.
export function explainErrors(html, want, from = 0) {
  const steps = explainTexts(html).slice(from);
  const errors = [];
  const missing = steps.filter((s) => !s.why).map((s) => s.title);
  if (missing.length) errors.push(`ohne „Warum?“-Box: ${missing.join(', ')}`);
  const hash = textHash(steps.map((s) => [s.title, ...(s.why || []), ...s.terms]));
  if (want && hash !== want) errors.push(`Erklärungen anders als erwartet (Fingerabdruck ${hash} statt ${want}): ${steps.map((s) => (s.why ? s.why[0] : '–')).join(' | ')}`);
  return { errors, hash };
}

// Sollwerte des Fingerabdrucks im Erklärmodus je Fall; null = nicht prüfen (Prüfrunde 2, X-9: „am Lager“, „Lagerkraft“)
export const BEAM_EXPLAIN_HASH = {
  steel: '9580a896', 'steel-cantilever': '10295002', 'steel-elastic': '2140f512', 'steel-span': '8bbe74b8', 'steel-manual': '5c6b7a74', 'steel-class3': 'a8c4dc7e', timber: 'a8688341', 'timber-bearing': 'a8688341',
};

// render(fall, { explain }) → HTML des Lösungswegs der App (explain: mit „Warum?“-Boxen und Begriffen)
export function beamOutlineChecks(render) {
  const checks = [];
  for (const c of BEAM_OUTLINE_CASES) {
    let html = '';
    let explained = '';
    try {
      html = render(c, { explain: false });
      explained = render(c, { explain: true });
    } catch (error) {
      checks.push({ ok: false, text: `${c.title}: Fehler ${error && error.message}` });
      continue;
    }
    const explain = explainErrors(explained, BEAM_EXPLAIN_HASH[c.id]);
    const outline = stepOutline(html);
    const titles = outline.steps.map((s) => s.title);
    const labels = outline.proofs.map((p) => p.label);
    const errors = outlineErrors(outline);
    if (titles.join(' · ') !== c.steps.join(' · ')) errors.push(`Schritte ${titles.join(' · ')} statt ${c.steps.join(' · ')}`);
    if (labels.join(' · ') !== c.proofs.map(([label]) => label).join(' · ')) errors.push(`Nachweiszeilen ${labels.join(' · ')} statt ${c.proofs.map(([label]) => label).join(' · ')}`);
    const blocks = stepBlocks(html);
    blocks.forEach((kinds, i) => { if (c.blocks && kinds !== c.blocks[i]) errors.push(`Schritt ${i + 1}: Bausteine „${kinds}“ statt „${c.blocks[i]}“`); });
    for (const [label, value] of c.proofs) {
      if (value === null) continue;
      const line = outline.proofs.find((p) => p.label === label);
      if (!line || line.value !== value) errors.push(`${label} ${line ? line.value : '–'} statt ${value}`);
    }
    errors.push(...explain.errors);
    const signs = relationErrors(html);
    errors.push(...signs.errors);
    checks.push({ ok: !errors.length, text: `${c.title}: ${titles.map((t, i) => `${i + 1}. ${t}`).join(', ')} – ${outline.proofs.map((p) => `${p.label} ${p.value} ${p.rel} 1.0`).join('; ')} [Erklärt ${explain.hash}, ${signs.count}× „=“/„≈“ geprüft]${errors.length ? ` (${errors.join('; ')})` : ''}` });
  }
  return checks;
}

// Holzwerte der App gegen die gemeinsame Tabelle für Träger (timber-values.js): f_m,d, E und, wo die App sie führt, f_v,d
// und f_c,90,d. materials: { C24: { fmd, E, fvd?, fc90d? }, … }
export function timberBeamTableChecks(materials) {
  const bad = [];
  let count = 0;
  for (const [id, shared] of Object.entries(TIMBER_BEAM)) {
    const own = materials[id];
    if (!own) { bad.push(`${id} fehlt`); continue; }
    for (const key of ['fmd', 'E', 'fvd', 'fc90d']) {
      if (own[key] === undefined && (key === 'fvd' || key === 'fc90d')) continue;
      count++;
      if (own[key] !== shared[key]) bad.push(`${id} ${key} ${own[key]} statt ${shared[key]}`);
    }
  }
  return [{ ok: !bad.length && count > 0, text: `Holz für Träger (shared/beam-check.js): ${count} Werte gleich wie in der App${bad.length ? ` – abweichend: ${bad.join(', ')}` : ''}` }];
}
