// Gleicher Lösungsweg für die Stütze in StatiCulator Web und BeamSmith Web: Für dieselben Fälle (gleiche Last, gleiche
// Länge, gleiches Profil) erwarten beide Apps dieselben Schritttitel, Bausteine, Nachweiszeilen und – über einen
// Fingerabdruck des ganzen Texts – Zeile für Zeile dieselben Formeln, Zahlen, Einheiten, Rundungen und Sätze. Jede App
// gibt eine Funktion mit, die einen Fall mit ihrem eigenen Formular rechnet und den Lösungsweg (HTML) liefert; die
// Erwartung steht nur hier.
import { stepOutline, outlineErrors } from './steps.js';
import { stepBlocks, textHash, explainErrors, relationErrors } from './tests-beam.js';

export { textHash };

// design: N (kN, von Hand), gamma (Lastbeiwert γ_F, ohne Angabe 1: N ist schon der Bemessungswert), L (m), euler oder
// beta (eigenes β); zOwn mit Lz, eulerZ bzw. betaZ (um die schwache Achse z anders gehalten); Stahl: family, profile,
// grade; Holz: timber, b, h, exposure ('dry' | 'partial' | 'wet'), table (Tabellenzeile k_c zur Erklärung; gerechnet wird genau, Entscheid G-A2/G-R2).
// Von Hand: HEB 200 S235, L_K = 5 m: λ_K,z = 500 / 5.07 = 98.7, λ_E = π √(210 000 / 235) = 93.9, λ̄_K,z = 1.051, Kurve c:
// Φ = 0.5 [1 + 0.49 · 0.851 + 1.105] = 1.261, χ = 1 / (1.261 + √(1.261² − 1.051²)) = 0.5109 (genau, gezeigt 0.511),
// N_K,Rd = 0.5109 · 78.08 · 23.5 / 1.05 = 892.8 kN.
// C24 140/240, L_K = 3.0 m: i_z = 140 / √12 = 40.4 mm, λ_z = 3000 / 40.41 = 74.23, λ_rel = 74.23 / 57 = 1.3023 (Zeile 1.30
// mit k_c = 0.482 nur zur Erklärung); genau k = 0.5 [1 + 0.2 · (1.3023 − 0.3) + 1.3023²] = 1.4482,
// k_c = 1 / (1.4482 + √(1.4482² − 1.3023²)) = 0.4804, N_K,Rd = 0.4804 · 12.4 · 33 600 = 200.1 kN, η = 150 / 200.1 = 0.75
// (eigene Handrechnung nach SIA 265).
export const COLUMN_OUTLINE_CASES = [
  {
    id: 'heb200', title: 'Stahl HEB 200 S235, N_d = 850 kN, L = 5 m, Fall 2 (Klasse 1)',
    design: { material: 'steel', family: 'HEB', profile: 'HEB 200', grade: 'S235', N: 850, L: 5, euler: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte HEB 200', 'Schlankheit', 'Knickspannungskurve und Abminderung', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', '0.95']],
    blocks: ['res', 'given res note', 'eq+src given note note note sketch', 'eq eq eq res res', 'given note eq res given note eq res note', 'eq+src eq+src res note', 'proof'],
  },
  {
    id: 'hea260', title: 'Stahl HEA 260 S355, N_d = 600 kN, L = 4 m, Fall 2 (Klasse 3 unter Druck)',
    design: { material: 'steel', family: 'HEA', profile: 'HEA 260', grade: 'S355', N: 600, L: 4, euler: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte HEA 260', 'Schlankheit', 'Knickspannungskurve und Abminderung', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', null]],
    blocks: ['res', 'given res note', 'eq+src given note note note sketch', 'eq eq eq res res', 'given note eq res given note eq res note', 'eq+src eq+src res note', 'proof'],
  },
  {
    id: 'ipe600', title: 'Stahl IPE 600 S460, N_d = 1000 kN, L = 4 m (Klasse 4, A_eff)',
    design: { material: 'steel', family: 'IPE', profile: 'IPE 600', grade: 'S460', N: 1000, L: 4, euler: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte IPE 600', 'Schlankheit', 'Knickspannungskurve und Abminderung', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', null]],
    blocks: ['res', 'given res note', 'eq+src given note given eq res note note sketch', 'eq eq eq res res note', 'given note eq res given note eq res note', 'eq+src eq+src res note', 'proof'],
  },
  {
    id: 'rrk200', title: 'Stahl RRK 200x5 S460, N_d = 500 kN, L = 3 m, Fall 3 (Hohlprofil Klasse 4)',
    design: { material: 'steel', family: 'RRK', profile: 'RRK 200x5', grade: 'S460', N: 500, L: 3, euler: 3 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte RRK 200x5', 'Schlankheit', 'Knickspannungskurve und Abminderung', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', null]],
    blocks: ['res', 'given res note', 'eq+src given note given eq eq res note note sketch', 'eq eq eq res res note', 'given note eq res given note eq res note', 'eq+src eq+src res note', 'proof'],
  },
  {
    id: 'c24-140', title: 'Holz C24 140/240, N_d = 150 kN, L = 3 m, mit Tabellenzeile k_c (von Hand: 200.1 kN)',
    design: { material: 'timber', timber: 'C24', b: 140, h: 240, exposure: 'dry', table: true, N: 150, L: 3, euler: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte', 'Schlankheit', 'Knickbeiwert kc', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', '0.75']],
    blocks: ['res', 'given res note', 'res res note sketch', 'res res note', 'given eq+src eq res eq+src eq res note', 'given+src eq eq res', 'proof'],
  },
  {
    id: 'gl24h-wet', title: 'Holz GL24h 160/200 bewittert (η_w = 0.8), N_d = 100 kN, L = 3.5 m, k_c nach Formel',
    design: { material: 'timber', timber: 'GL24h', b: 160, h: 200, exposure: 'partial', table: false, N: 100, L: 3.5, euler: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte', 'Schlankheit', 'Knickbeiwert kc', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', null]],
    blocks: ['res', 'given res note', 'res res note sketch', 'res res note', 'given eq res eq res note', 'given+src given eq eq eq res', 'proof'],
  },
  // Eingaben wie im Formular beider Apps: γ_F zu N von Hand, eigenes β, um z anders gehalten.
  // Von Hand: N_d = 1.35 · 600 = 810 kN; L_K,y = 0.8 · 5 = 4.00 m, L_K,z = 1 · 2.5 = 2.50 m; λ̄_K,y = 400 / 8.54 / 93.9
  // = 0.499 (Kurve b, χ = 0.8848), λ̄_K,z = 250 / 5.07 / 93.9 = 0.525 (Kurve c, χ = 0.8286, genau); N_K,Rd,z = 0.8286 ·
  // 78.08 · 23.5 / 1.05 = 1448.0 kN massgebend, 810 / 1448.0 = 0.56
  {
    id: 'heb200-z', title: 'Stahl HEB 200 S235, N = 600 kN mit γ_F = 1.35, L = 5 m, eigenes β = 0.8, um z L_z = 2.5 m, Fall 2',
    design: { material: 'steel', family: 'HEB', profile: 'HEB 200', grade: 'S235', N: 600, gamma: 1.35, L: 5, euler: 2, beta: 0.8, zOwn: true, Lz: 2.5, eulerZ: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte HEB 200', 'Schlankheit', 'Knickspannungskurve und Abminderung', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', '0.56']],
    blocks: ['res', 'given res res note', 'eq+src given note note note sketch', 'eq eq eq res res', 'given note eq res given note eq res note', 'eq+src eq+src res note', 'proof'],
  },
  // Von Hand: N_d = 1.5 · 100 = 150 kN; L_K,y = 3.00 m, L_K,z = 1.50 m; λ_y = 3000 / 63.5 = 47.2, λ_rel,y = 0.8287
  // (Zeile 0.84: k_c = 0.801 nur zur Erklärung), genau k_c = 0.8080; λ_z = 1500 / 34.6 = 43.3, λ_rel,z = 0.7597 (Zeile 0.76:
  // 0.847), genau k_c = 0.8475: jetzt knickt die Stütze um y, N_K,Rd,y = 0.8080 · 12.4 · 26 400 = 264.5 kN, 150 / 264.5 = 0.57
  {
    id: 'c24-z', title: 'Holz C24 120/220, N = 100 kN mit γ_F = 1.5, L = 3 m, um z L_z = 1.5 m (Knicken um y massgebend)',
    design: { material: 'timber', timber: 'C24', b: 120, h: 220, exposure: 'dry', table: true, N: 100, gamma: 1.5, L: 3, euler: 2, zOwn: true, Lz: 1.5, eulerZ: 2 },
    steps: ['Bemessungslast', 'Knicklänge', 'Querschnittswerte', 'Schlankheit', 'Knickbeiwert kc', 'Knickwiderstand', 'Nachweis'],
    proofs: [['', '0.57']],
    blocks: ['res', 'given res res note', 'res res note sketch', 'res res note', 'given eq+src eq res eq+src eq res note', 'given+src eq eq res', 'proof'],
  },
];

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const plain = (html) => decode(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
// TeX einer Formelzeile: ohne KaTeX aus <code>, im Browser aus der Annotation (gleicher Quelltext)
// (eine an „,\qquad“ geteilte Zeile, shared/steps.js tex: alle Teile wieder zusammen)
const texOf = (html) => {
  const parts = [...html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)].map((m) => decode(m[1]));
  if (parts.length) return parts.join('\\qquad ');
  const m = html.match(/<code>([\s\S]*?)<\/code>/);
  return m ? decode(m[1]) : '';
};
const SECTION = /<section class="sol-step[^"]*"[^>]*>\s*<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)<\/section>/g;

// TeX der Formel- und Ergebniszeilen je Schritt
export function stepFormulas(html) {
  const out = [];
  const re = new RegExp(SECTION.source, 'g');
  let m;
  while ((m = re.exec(String(html)))) {
    const lines = [];
    const line = /<div class="sol-(?:eq|res)[^"]*">([\s\S]*?)<\/div>/g;
    let l;
    while ((l = line.exec(m[2]))) {
      const tex = texOf(l[1]);
      if (tex) lines.push(tex);
    }
    out.push(lines);
  }
  return out;
}

// Alles, was im Lösungsweg steht, als Text je Schritt: Titel und Untertitel, Formeln (TeX) mit Bezeichnung und
// Seitenmarke, Angaben und Erklärungen, Bildunterschriften (ohne die Skizze selbst)
export function stepTexts(html) {
  const out = [];
  const re = new RegExp(SECTION.source, 'g');
  let m;
  while ((m = re.exec(String(html)))) {
    const lines = [plain(m[1].replace(/<span class="sol-hint">/, ' | '))];
    const block = /<div class="sol-(?:eq|res)[^"]*">([\s\S]*?)<\/div>|<p class="sol-note[^"]*">([\s\S]*?)<\/p>|<figcaption>([\s\S]*?)<\/figcaption>/g;
    let b;
    while ((b = block.exec(m[2]))) {
      if (b[1] !== undefined) {
        const label = b[1].match(/<span class="sol-proof-label">([^<]*)<\/span>/);
        const src = b[1].match(/<span class="sol-src"[^>]*>([^<]*)<\/span>/);
        lines.push([label ? decode(label[1]) : '', texOf(b[1]), src ? decode(src[1]) : ''].filter(Boolean).join(' '));
      } else lines.push(plain(b[2] !== undefined ? b[2] : b[3]));
    }
    out.push(lines);
  }
  return out;
}

// Sollwerte des Fingerabdrucks je Fall (Rechnung mit column-check.js, Lösungsweg mit column-steps.js); null = nicht prüfen
export const COLUMN_TEXT_HASH = {
  heb200: '0be889c4', hea260: '0a9f2602', ipe600: 'c018ad34', rrk200: '8b1a86d9', 'c24-140': 'b0a5f5ff', 'gl24h-wet': '896944e9',
  'heb200-z': '08852924', 'c24-z': '6166337d',
};

// Sollwerte des Fingerabdrucks im Erklärmodus („Warum?“-Boxen ohne die Absätze nur einer App, Begriffe); null = nicht prüfen
export const COLUMN_EXPLAIN_HASH = {
  heb200: 'ba97fc20', hea260: 'edb8c86a', ipe600: 'dc7e9d2d', rrk200: 'e2e668fa', 'c24-140': 'ad177b87', 'gl24h-wet': '2d6ee6fe',
  'heb200-z': '154c1e25', 'c24-z': 'b31edd7e',
};

// render(fall, { explain }) → HTML des Lösungswegs der App (explain: mit „Warum?“-Boxen und Begriffen)
export function columnOutlineChecks(render) {
  const checks = [];
  for (const c of COLUMN_OUTLINE_CASES) {
    let html = '';
    let explained = '';
    try {
      html = render(c, { explain: false });
      explained = render(c, { explain: true });
    } catch (error) {
      checks.push({ ok: false, text: `${c.title}: Fehler ${error && error.message}` });
      continue;
    }
    const outline = stepOutline(html);
    const titles = outline.steps.map((s) => s.title);
    const labels = outline.proofs.map((p) => p.label);
    const errors = outlineErrors(outline);
    if (titles.join(' · ') !== c.steps.join(' · ')) errors.push(`Schritte ${titles.join(' · ')} statt ${c.steps.join(' · ')}`);
    if (labels.join(' · ') !== c.proofs.map(([label]) => label).join(' · ')) errors.push(`Nachweiszeilen ${labels.join(' · ')} statt ${c.proofs.map(([label]) => label).join(' · ')}`);
    const blocks = stepBlocks(html);
    if (c.blocks) blocks.forEach((kinds, i) => { if (c.blocks[i] != null && kinds !== c.blocks[i]) errors.push(`Schritt ${i + 1}: Bausteine „${kinds}“ statt „${c.blocks[i]}“`); });
    for (const [label, value] of c.proofs) {
      if (value === null) continue;
      const line = outline.proofs.find((p) => p.label === label);
      if (!line || line.value !== value) errors.push(`${label || 'Nachweis'} ${line ? line.value : '–'} statt ${value}`);
    }
    const formulas = stepFormulas(html);
    const hash = textHash(stepTexts(html));
    const want = COLUMN_TEXT_HASH[c.id];
    if (want && hash !== want) errors.push(`Text und Formeln anders als erwartet (Fingerabdruck ${hash} statt ${want}): ${formulas.slice(1).map((lines) => lines[lines.length - 1]).filter(Boolean).join(' | ')}`);
    const explain = explainErrors(explained, COLUMN_EXPLAIN_HASH[c.id]);
    errors.push(...explain.errors);
    const signs = relationErrors(html);
    errors.push(...signs.errors);
    const result = formulas[5] && formulas[5][formulas[5].length - 1];
    const shown = result ? `${result.replace(/\\underline\{\\underline\{([^{}]*)\}\}/, '$1').replace(/\\,\\text\{kN\}/, ' kN')}; ` : '';
    checks.push({ ok: !errors.length, text: `${c.title}: ${titles.map((t, i) => `${i + 1}. ${t}`).join(', ')} – ${shown}${outline.proofs.map((p) => `${p.value} ${p.rel} 1.0`).join('; ')} [${hash}, Erklärt ${explain.hash}, ${signs.count}× „=“/„≈“ geprüft]${errors.length ? ` (${errors.join('; ')})` : ''}` });
  }
  return checks;
}

// ---------- Zugstab ----------
// Gleicher Lösungsweg ab dem zweiten Schritt: Den ersten (Stab mit der Last) zeigt jede App auf ihre Art (StatiCulator:
// Stab aus der Skizze, BeamSmith: Stab auf einem Lager, das den Träger nach unten zieht), danach sind Schritte, Formeln,
// Zahlen und Erklärungen gleich (shared/column-steps.js, shared/explain.js).
// system: Einfeldträger mit Kragarm, die Einzellast am Kragarm zieht Lager A nach unten:
// B = 30 · 6 / 4 = 45 kN, A = 30 − 45 = −15 kN; mit γ_F = 1.5 ist N_d = 22.5 kN Zug.
// Stahl HEA 100 S235: A = 21.2 cm², N_t,Rd = 21.2 · 23.5 / 1.05 = 474 kN. Holz C24 120/220: f_t,0,d = 14 / 1.7 = 8.2 N/mm²,
// N_t,Rd = 8.2 · 26 400 = 216.5 kN.
export const TENSION_CASES = [
  {
    id: 'steel', title: 'Zugstab Stahl HEA 100 S235, Lager A zieht nach unten (N_d = 1.5 · 15 = 22.5 kN)',
    system: { length: 6, supports: [['fest', 0], ['rolle', 4]], loads: [{ F: 30, x: 6 }] }, support: 'A', gamma: 1.5,
    design: { material: 'steel', family: 'HEA', profile: 'HEA 100', grade: 'S235' },
    steps: ['Erforderliche Querschnittsfläche', 'Gewählt: HEA 100', 'Nachweis'],
  },
  {
    id: 'timber', title: 'Zugstab Holz C24 120/220, Lager A zieht nach unten (N_d = 22.5 kN)',
    system: { length: 6, supports: [['fest', 0], ['rolle', 4]], loads: [{ F: 30, x: 6 }] }, support: 'A', gamma: 1.5,
    design: { material: 'timber', timber: 'C24', b: 120, h: 220, exposure: 'dry' },
    steps: ['Zugfestigkeit', 'Erforderliche Querschnittsfläche', 'Zugwiderstand', 'Nachweis'],
  },
];

// Sollwerte der Fingerabdrücke (Text ab Schritt 2, Erklärungen ab Schritt 2); null = nicht prüfen
export const TENSION_TEXT_HASH = { steel: '4730b5e8', timber: 'b891a7f5' };
export const TENSION_EXPLAIN_HASH = { steel: 'abf42e23', timber: 'f9702354' };

// render(fall, { explain }) → HTML des Lösungswegs der App
export function tensionOutlineChecks(render) {
  const checks = [];
  for (const c of TENSION_CASES) {
    let html = '';
    let explained = '';
    try {
      html = render(c, { explain: false });
      explained = render(c, { explain: true });
    } catch (error) {
      checks.push({ ok: false, text: `${c.title}: Fehler ${error && error.message}` });
      continue;
    }
    const outline = stepOutline(html);
    const titles = outline.steps.map((s) => s.title);
    const errors = outlineErrors(outline);
    const first = titles[0] || '';
    if (!/^Zugstab an Lager/.test(first)) errors.push(`erster Schritt „${first}“ statt „Zugstab an Lager …“`);
    if (titles.slice(1).join(' · ') !== c.steps.join(' · ')) errors.push(`Schritte ${titles.slice(1).join(' · ')} statt ${c.steps.join(' · ')}`);
    const texts = stepTexts(html).slice(1);
    const hash = textHash(texts);
    const want = TENSION_TEXT_HASH[c.id];
    if (want && hash !== want) errors.push(`Text und Formeln ab Schritt 2 anders als erwartet (Fingerabdruck ${hash} statt ${want})`);
    const explain = explainErrors(explained, TENSION_EXPLAIN_HASH[c.id], 1);
    errors.push(...explain.errors);
    const signs = relationErrors(html);
    errors.push(...signs.errors);
    checks.push({ ok: !errors.length, text: `${c.title}: ${titles.map((t, i) => `${i + 1}. ${t}`).join(', ')} – ${outline.proofs.map((p) => `${p.value} ${p.rel} 1.0`).join('; ')} [${hash}, Erklärt ${explain.hash}, ${signs.count}× „=“/„≈“ geprüft]${errors.length ? ` (${errors.join('; ')})` : ''}` });
  }
  return checks;
}
