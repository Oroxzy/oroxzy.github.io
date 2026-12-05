// Tests der Dreiecksskizze (js/figure.js): gültiges SVG ohne NaN/Infinity, data-key, Beschriftungen ohne
// Überdeckung, Fokus beim Überfahren, Spiegeln und Drehen, Guards wie im Desktop, Bedienung (mit Attrappe).
// Die Lösungen entstehen hier aus a, b, c (Kosinussatz, Heron), unabhängig vom Rechenkern.
import {
  renderTriangleSvg, computeTriangleLayout, bindFigureInteractions, canvasHoverKey, zoomAt, stepFontSize,
  FIGURE_KEYS, BADGE_COLORS, textWidth, clampOffset,
} from './figure.js';

// Lösung wie TriangleSolution (Winkel in Radiant) aus drei Seiten.
export function solutionFromSides(a, b, c) {
  const alpha = Math.acos(Math.max(-1, Math.min(1, (b * b + c * c - a * a) / (2 * b * c))));
  const beta = Math.acos(Math.max(-1, Math.min(1, (a * a + c * c - b * b) / (2 * a * c))));
  const gamma = Math.PI - alpha - beta;
  const s = (a + b + c) / 2;
  const area = Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)));
  return {
    success: true, a, b, c, alpha, beta, gamma, area, perimeter: 2 * s, semiperimeter: s,
    heightA: (2 * area) / a, heightB: (2 * area) / b, heightC: (2 * area) / c,
    inradius: area / s, circumradius: area > 0 ? (a * b * c) / (4 * area) : 0,
  };
}

// Zahlenformat wie AngleConverter.FormatNumber (nur für die Erwartung im Test): Punkt, höchstens n Stellen ohne
// Nullen am Ende, ' als Tausendertrenner, kein „-0“.
function expectedNumber(value, decimals) {
  const factor = 10 ** decimals;
  const rounded = Math.round(Math.abs(value) * factor * (1 + 1e-12)) / factor;
  let [integer, fraction = ''] = rounded.toFixed(decimals).split('.');
  fraction = fraction.replace(/0+$/, '');
  integer = integer.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const textValue = fraction ? `${integer}.${fraction}` : integer;
  return value < 0 && rounded !== 0 ? `-${textValue}` : textValue;
}

const CASES = [
  ['rechtwinklig 3-4-5', 3, 4, 5],
  ['gleichseitig', 1, 1, 1],
  ['stumpf 2-3-4.5', 2, 3, 4.5],
  ['stumpf bei B 6-2.5-4.2', 6, 2.5, 4.2],
  ['sehr flach 10-10-19.9', 10, 10, 19.9],
  ['fast entartet 1-1-1.9999', 1, 1, 1.9999],
  ['schmal 1-10-10', 1, 10, 10],
  ['riesig 3e6-4e6-5e6', 3e6, 4e6, 5e6],
  ['winzig 3e-6-4e-6-5e-6', 3e-6, 4e-6, 5e-6],
  ['Tausender 1234.5-2000-1500', 1234.5, 2000, 1500],
];

const BASE = { width: 640, height: 420 };

// ---------- Prüfhilfen ----------

// Wohlgeformtheit ohne DOM: Tags paarweise, Attribute in Anführungszeichen, & nur als Entität.
function xmlProblem(svg) {
  if (!svg.startsWith('<svg ') || !svg.endsWith('</svg>')) return 'beginnt nicht mit <svg bzw. endet nicht mit </svg>';
  const stack = [];
  const tag = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g;
  let last = 0;
  let match;
  while ((match = tag.exec(svg))) {
    const between = svg.slice(last, match.index);
    if (between.includes('<') || between.includes('>')) return `unerwartetes Zeichen bei ${last}: ${between.slice(0, 40)}`;
    if (/&(?!amp;|lt;|gt;|quot;|#\d+;)/.test(between)) return `rohes & bei ${last}`;
    last = tag.lastIndex;
    const [, close, name, , self] = match;
    if (close) {
      if (stack.pop() !== name) return `</${name}> passt nicht`;
    } else if (!self) {
      stack.push(name);
    }
  }
  if (last !== svg.length) return `Rest nach Index ${last}: ${svg.slice(last, last + 40)}`;
  if (stack.length) return `nicht geschlossen: ${stack.join(', ')}`;
  return '';
}

const BAD = /NaN|Infinity|undefined|\[object|null/;
const validSvg = (svg) => !xmlProblem(svg) && !BAD.test(svg);
const decode = (svg) => svg.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const keysIn = (svg) => new Set([...svg.matchAll(/data-key="([^"]*)"/g)].map((m) => m[1]));
const boxes = (svg) => [...svg.matchAll(/data-bbox="([^"]+)"/g)].map((m) => m[1].split(',').map(Number));
const overlaps = (p, q) => p[0] < q[0] + q[2] && p[0] + p[2] > q[0] && p[1] < q[1] + q[3] && p[1] + p[3] > q[1];
function overlapPairs(svg) {
  const list = boxes(svg);
  const pairs = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (overlaps(list[i], list[j])) pairs.push([list[i], list[j]]);
  return pairs;
}
// Klassen der Gruppe, die als Erstes data-key="key" trägt und eine der Klassen hat
function groupClasses(svg, cls, key) {
  const match = svg.match(new RegExp(`<g class="([^"]*\\b${cls}\\b[^"]*)" data-key="${key}"`));
  return match ? match[1].split(/\s+/) : null;
}
const close = (p, q, eps = 1e-6) => Math.abs(p.x - q.x) < eps && Math.abs(p.y - q.y) < eps;

async function readCss() {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL('../css/figure.css', import.meta.url), 'utf8');
    }
    const response = await fetch(new URL('../css/figure.css', import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

// Attrappe für bindFigureInteractions: Container mit Ereignissen, SVG halb so gross dargestellt (Faktor 2).
function mockContainer() {
  const listeners = {};
  const classes = new Set();
  const svg = {
    attributes: { 'data-rotation': '30' },
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 320, height: 210 }),
    viewBox: { baseVal: { x: 0, y: 0, width: 640, height: 420 } },
    getAttribute(name) { return this.attributes[name] ?? null; },
  };
  return {
    classes,
    svg,
    count: (type) => (listeners[type] || []).length,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    querySelector: (selector) => (selector === 'svg' ? svg : null),
    contains: () => true,
    setPointerCapture() {},
    releasePointerCapture() {},
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    fire(type, props = {}) {
      const event = { type, cancelable: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...props };
      for (const fn of listeners[type] || []) fn(event);
      return event;
    },
  };
}
const target = (key) => ({ closest: () => (key ? { getAttribute: () => key } : null) });

// ---------- Tests ----------

export async function testGroups() {
  const groups = [];
  const group = (title) => {
    const g = { title, checks: [] };
    groups.push(g);
    return (ok, textValue) => g.checks.push({ ok: !!ok, text: textValue });
  };

  // 1. Gültiges SVG für viele Dreiecke und Ansichten
  {
    const check = group('Skizze: gültiges SVG ohne NaN/Infinity');
    const variants = [
      ['Standard', {}],
      ['gespiegelt', { mirror: true }],
      ['gedreht 37°', { rotationDegrees: 37 }],
      ['gedreht −200°', { rotationDegrees: -200 }],
      ['Zoom 0.3', { zoom: 0.3 }],
      ['Zoom 3 und verschoben', { zoom: 3, offsetX: 220, offsetY: -140 }],
      ['nur Kerndreieck', { coreOnly: true }],
      ['Schrift 10', { labelFontSize: 10 }],
      ['Schrift 30', { labelFontSize: 30 }],
      ['0 Dezimalen', { decimals: 0 }],
      ['8 Dezimalen', { decimals: 8 }],
      ['Gon/Radiant/DMS', { angleUnits: { alpha: { name: 'Gon' }, beta: { name: 'Radiant' }, gamma: { name: 'Grad, Minute, Sekunde' } } }],
      ['klein 140×110', { width: 140, height: 110 }],
      ['breit 1200×380', { width: 1200, height: 380 }],
      ['hoch 360×700', { width: 360, height: 700 }],
      ['alle Höhen, Lageangabe', { showConstruction: true, showHints: true }],
    ];
    for (const [name, a, b, c] of CASES) {
      const solution = solutionFromSides(a, b, c);
      let bad = '';
      let count = 0;
      for (const [variantName, extra] of variants) {
        for (const hoverKey of ['', ...FIGURE_KEYS]) {
          const svg = renderTriangleSvg({ ...BASE, solution, hoverKey, ...extra });
          count++;
          if (!validSvg(svg) && !bad) bad = `${variantName}, hover „${hoverKey}“: ${xmlProblem(svg) || svg.match(BAD)[0]}`;
        }
      }
      check(!bad, `${name}: ${count} Ansichten gültig${bad ? ` – ${bad}` : ''}`);
    }
  }

  // 2. Guards wie im Desktop
  {
    const check = group('Skizze: Guards (ohne Lösung, ungültige Werte, zu kleine Fläche)');
    const ok = solutionFromSides(3, 4, 5);
    const empty = renderTriangleSvg({ ...BASE, solution: null, texts: { empty: 'Hinweis ohne Lösung', controls: 'Ziehen: verschieben' } });
    check(validSvg(empty) && empty.includes('data-status="empty"') && empty.includes('Hinweis ohne Lösung') && empty.includes('Ziehen: verschieben'), 'ohne Lösung: Hinweis und Bedienung in der Mitte');
    // Prüfrunde 2 (TB2-10): ohne Angabe kein Wasserzeichen (wirkte wie Schmutz), auf Wunsch weiterhin
    check(!empty.includes('tri-watermark') && renderTriangleSvg({ ...BASE, solution: null, watermarkText: 'TrigoBro' }).includes('>TrigoBro<'), 'TB2-10: Wasserzeichen nur, wenn watermarkText gesetzt ist');
    check(!renderTriangleSvg({ ...BASE, solution: null, watermarkText: '' }).includes('tri-watermark'), 'leeres watermarkText: kein Wasserzeichen');
    // Prüfrunde 2 (TB2-4): „Nicht lösbar“ – eigener Text, keine Bedienhinweise
    const failed = renderTriangleSvg({ ...BASE, solution: null, failure: true, texts: { failure: 'Kein Dreieck möglich – siehe Meldung oben.', controls: 'Ziehen: verschieben' } });
    check(failed.includes('data-status="failure"') && failed.includes('Kein Dreieck möglich') && !failed.includes('Ziehen: verschieben') && !failed.includes('Noch kein Dreieck'),
      'TB2-4: Nicht lösbar: „Kein Dreieck möglich – siehe Meldung oben.“ ohne Bedienhinweise');
    check(renderTriangleSvg({ ...BASE, solution: { ...ok, success: false } }).includes('data-status="empty"'), 'success = false gilt als keine Lösung');
    const invalid = [
      ['Seite NaN', { solution: { ...ok, a: NaN } }],
      ['Winkel Infinity', { solution: { ...ok, beta: Infinity } }],
      ['Seite 0', { solution: { ...ok, c: 0 } }],
      ['Seite negativ', { solution: { ...ok, b: -4 } }],
      ['Zoom 0', { solution: ok, zoom: 0 }],
      ['Zoom NaN', { solution: ok, zoom: NaN }],
      ['Versatz Infinity', { solution: ok, offsetX: Infinity }],
      ['Drehung NaN', { solution: ok, rotationDegrees: NaN }],
      ['Fläche 50×50 (Rand 30)', { solution: ok, width: 50, height: 50 }],
      ['Seiten 5e-324 (Massstab unendlich)', { solution: { ...ok, a: 5e-324, b: 5e-324, c: 5e-324 } }],
    ];
    for (const [name, extra] of invalid) {
      const svg = renderTriangleSvg({ ...BASE, ...extra });
      check(validSvg(svg) && svg.includes('data-status="invalid"') && !svg.includes('tri-shapes'), `${name}: nichts gezeichnet, SVG gültig`);
    }
    for (const [name, size] of [['Breite 0', { width: 0 }], ['Höhe NaN', { height: NaN }], ['Breite negativ', { width: -5 }]]) {
      const svg = renderTriangleSvg({ ...BASE, solution: ok, ...size });
      check(validSvg(svg) && svg.includes('viewBox="0 0 '), `${name}: leeres gültiges SVG`);
    }
    check(validSvg(renderTriangleSvg()) && validSvg(renderTriangleSvg(null)), 'ohne state: gültiges SVG');
    const huge = renderTriangleSvg({ ...BASE, solution: { ...ok, a: 3e307, b: 4e307, c: 5e307, area: Infinity, inradius: Infinity, circumradius: Infinity, heightA: Infinity }, hoverKey: 'incircle' });
    check(validSvg(huge) && huge.includes('data-status="ok"'), 'Seiten 3e307 … (Fläche überläuft): gezeichnet, ohne NaN/Infinity');
    // fast entartet: Umkreis riesig → nicht gezeichnet (Schutz vor Millionen Strichen), Rest schon
    const flat = renderTriangleSvg({ ...BASE, solution: solutionFromSides(1, 1, 1.99999999) });
    const radii = [...flat.matchAll(/<circle class="tri-circle-line"[^>]* r="([^"]+)"/g)].map((m) => Number(m[1]));
    check(validSvg(flat) && flat.includes('data-status="ok"') && radii.every((v) => v <= 20 * 640), `entartet 1-1-1.99999999: gezeichnet, kein Kreis grösser als 20 × Bildbreite (${radii.map((v) => Math.round(v)).join(', ') || 'keiner'})`);
    const degenerate = renderTriangleSvg({ ...BASE, solution: { ...solutionFromSides(1, 1, 2), area: 0, inradius: 0, circumradius: 0 }, hoverKey: 'area' });
    check(validSvg(degenerate) && !/data-key="circumcircle"/.test(degenerate) && !/data-key="incircle"/.test(degenerate), 'entartet 1-1-2 (Fläche 0): ohne Kreise, ohne Flächen-Badge, gültig');
  }

  // 3. data-key
  {
    const check = group('Skizze: data-key (Schlüssel wie Lösungsweg)');
    for (const [name, a, b, c] of CASES) {
      const solution = solutionFromSides(a, b, c);
      const svg = renderTriangleSvg({ ...BASE, solution });
      const keys = keysIn(svg);
      const layout = computeTriangleLayout({ ...BASE, solution });
      // Radius-Pfeil erst ab einigen Pixeln (fast entartet: Inkreis unter 1 px)
      const expected = ['a', 'b', 'c', 'alpha', 'beta', 'gamma', 'area', 'incircle', 'circumcircle', 'circumradius', ...(layout.incircle.r > 8 ? ['inradius'] : [])];
      const missing = expected.filter((k) => !keys.has(k));
      check(!missing.length, `${name}: Grundschlüssel vorhanden${missing.length ? ` – fehlt ${missing.join(', ')}` : ''}`);
      const unknown = [...keys].filter((k) => !FIGURE_KEYS.includes(k));
      check(!unknown.length, `${name}: nur bekannte Schlüssel${unknown.length ? ` – ${unknown.join(', ')}` : ''}`);
    }
    const solution = solutionFromSides(3, 4, 5);
    const hoverExpect = {
      heightA: ['heightA'], heightB: ['heightB'], heightC: ['heightC'],
      area: ['area'], perimeter: ['perimeter', 'semiperimeter'], semiperimeter: ['perimeter', 'semiperimeter'],
      incircle: ['incircle', 'inradius', 'incircleDiameter', 'incircleCircumference', 'incircleArea'],
      incircleArea: ['incircleDiameter', 'incircleCircumference', 'incircleArea'],
      circumcircle: ['circumcircle', 'circumradius', 'circumcircleDiameter', 'circumcircleCircumference', 'circumcircleArea'],
      circumradius: ['circumcircleDiameter', 'circumcircleArea'],
    };
    for (const [hoverKey, wanted] of Object.entries(hoverExpect)) {
      const keys = keysIn(renderTriangleSvg({ ...BASE, solution, hoverKey }));
      const missing = wanted.filter((k) => !keys.has(k));
      check(!missing.length, `Hover „${hoverKey}“: ${wanted.join(', ')}${missing.length ? ` – fehlt ${missing.join(', ')}` : ''}`);
    }
    const plain = keysIn(renderTriangleSvg({ ...BASE, solution }));
    check(!plain.has('heightA') && !plain.has('perimeter') && !plain.has('incircleDiameter'), 'ohne Hover: keine Höhen, keine Ergänzungs-Badges (wie Desktop)');
    const all = keysIn(renderTriangleSvg({ ...BASE, solution, showConstruction: true }));
    check(['heightA', 'heightB', 'heightC'].every((k) => all.has(k)), 'showConstruction = true: alle drei Höhen');
    const core = renderTriangleSvg({ ...BASE, solution, coreOnly: true, hoverKey: 'incircle' });
    const coreKeys = keysIn(core);
    check(!coreKeys.has('incircle') && !coreKeys.has('circumcircle') && !core.includes('tri-bounds') && !coreKeys.has('incircleDiameter'), 'nur Kerndreieck: ohne Kreise, Hilfsrahmen und Badges');
    const coreHeight = keysIn(renderTriangleSvg({ ...BASE, solution, coreOnly: true, hoverKey: 'heightA' }));
    check(!coreHeight.has('heightA'), 'nur Kerndreieck: keine Höhe beim Überfahren');
    check(canvasHoverKey('incircleDiameter') === 'incircle' && canvasHoverKey('semiperimeter') === 'perimeter' && canvasHoverKey(' a ') === 'a' && canvasHoverKey('triangleKind') === '', 'canvasHoverKey: feine Schlüssel → Canvas-Schlüssel');
  }

  // 4. Beschriftungen überdecken sich nicht
  {
    const check = group('Skizze: Beschriftungen ohne Überdeckung');
    const sizes = [[640, 420], [1000, 520], [480, 360], [820, 460]];
    const hovers = ['', 'a', 'alpha', 'heightA', 'heightB', 'heightC', 'area', 'perimeter', 'incircle', 'circumcircle'];
    const views = [{}, { mirror: true }, { rotationDegrees: 90 }, { rotationDegrees: 213 }, { showConstruction: true }];
    for (const [name, a, b, c] of CASES) {
      const solution = solutionFromSides(a, b, c);
      let bad = '';
      let outside = '';
      let count = 0;
      for (const [width, height] of sizes) {
        for (const hoverKey of hovers) {
          for (const view of views) {
            const svg = renderTriangleSvg({ width, height, solution, hoverKey, ...view });
            count++;
            const pairs = overlapPairs(svg);
            if (pairs.length && !bad) bad = `${width}×${height}, hover „${hoverKey}“, ${JSON.stringify(view)}: ${JSON.stringify(pairs[0])}`;
            const out = boxes(svg).find((q) => q[0] < 0 || q[1] < 0 || q[0] + q[2] > width + 0.1 || q[1] + q[3] > height + 0.1);
            if (out && !outside) outside = `${width}×${height}: ${out.join(',')}`;
          }
        }
      }
      check(!bad, `${name}: ${count} Ansichten ohne Überdeckung${bad ? ` – ${bad}` : ''}`);
      check(!outside, `${name}: alle Beschriftungen in der Fläche${outside ? ` – ${outside}` : ''}`);
    }
    const big = renderTriangleSvg({ width: 640, height: 420, solution: solutionFromSides(3, 4, 5), labelFontSize: 22, hoverKey: 'incircle' });
    check(!overlapPairs(big).length, 'Schrift 22 mit Inkreis-Badge: ohne Überdeckung');
  }

  // 5. Fokus beim Überfahren (CanvasFocusActive/Includes)
  {
    const check = group('Skizze: Hover-Key ändert Klassen');
    const solution = solutionFromSides(3, 4, 5);
    const plain = renderTriangleSvg({ ...BASE, solution });
    check(!plain.includes('is-dim') && !plain.includes('is-focus') && !plain.includes('has-focus'), 'ohne Hover: nichts abgeblendet');
    const hoverA = renderTriangleSvg({ ...BASE, solution, hoverKey: 'a' });
    check(hoverA.includes('class="tri-figure has-focus"'), 'Hover a: Wurzel hat has-focus');
    check((groupClasses(hoverA, 'tri-side', 'a') || []).includes('is-focus'), 'Hover a: Seite a hervorgehoben');
    check((groupClasses(hoverA, 'tri-side', 'b') || []).includes('is-dim') && (groupClasses(hoverA, 'tri-angle', 'alpha') || []).includes('is-dim'), 'Hover a: Seite b und Winkel α abgeblendet');
    check((groupClasses(hoverA, 'tri-badge', 'a') || []).includes('is-focus') && (groupClasses(hoverA, 'tri-badge', 'c') || []).includes('is-dim'), 'Hover a: Badge a hervorgehoben, Badge c abgeblendet');
    const widthA = (svg) => Number((svg.match(/data-key="a"[^>]*><line class="tri-line"[^>]* stroke-width="([^"]+)"/) || [])[1]);
    check(widthA(plain) === 1.5 && widthA(hoverA) === 2.4, `Hover a: Linienstärke 1.5 → 2.4 (CanvasPenSize; ${widthA(plain)} → ${widthA(hoverA)})`);
    const hoverAlpha = renderTriangleSvg({ ...BASE, solution, hoverKey: 'alpha' });
    check(['b', 'c'].every((k) => (groupClasses(hoverAlpha, 'tri-side', k) || []).includes('is-focus')) && (groupClasses(hoverAlpha, 'tri-side', 'a') || []).includes('is-dim'), 'Hover α: Seiten b, c hervorgehoben, a abgeblendet');
    const hoverArea = renderTriangleSvg({ ...BASE, solution, hoverKey: 'area' });
    check(['a', 'b', 'c'].every((k) => (groupClasses(hoverArea, 'tri-side', k) || []).includes('is-focus')) && /class="tri-area c-area is-focus is-filled"/.test(hoverArea), 'Hover Fläche: alle Seiten hervorgehoben, Fläche gefüllt');
    const hoverIn = renderTriangleSvg({ ...BASE, solution, hoverKey: 'incircleDiameter' });
    check(hoverIn.includes('data-hover="incircle"') && (groupClasses(hoverIn, 'tri-circle', 'incircle') || []).includes('is-focus') && (groupClasses(hoverIn, 'tri-circle', 'circumcircle') || []).includes('is-dim'), 'Hover d_i: Inkreis hervorgehoben, Umkreis abgeblendet');
    check((groupClasses(hoverIn, 'tri-badge', 'incircle') || []).includes('c-incircleDiameter'), 'Hover d_i: Badge in der Farbe des Durchmessers (SupplementBadgeColor)');
    const viaSource = renderTriangleSvg({ ...BASE, solution, hoverKey: 'perimeter', hoverSourceName: 'InputSemiperimeter' });
    check((groupClasses(viaSource, 'tri-badge', 'perimeter') || []).includes('c-semiperimeter'), 'hoverSourceName InputSemiperimeter: Badge in der Farbe von s');
    const coreArea = renderTriangleSvg({ ...BASE, solution, coreOnly: true, hoverKey: 'area' });
    check(!coreArea.includes('is-dim'), 'nur Kerndreieck, Hover Fläche: kein Fokus (Desktop: nur a–γ)');
    check(!renderTriangleSvg({ ...BASE, solution, hoverKey: 'triangleKind' }).includes('is-dim'), 'unbekannter Schlüssel: kein Fokus');
    const hoverH = renderTriangleSvg({ ...BASE, solution, hoverKey: 'heightB' });
    check((groupClasses(hoverH, 'tri-height', 'heightB') || []).includes('is-focus') && (groupClasses(hoverH, 'tri-side', 'b') || []).includes('is-focus') && (groupClasses(hoverH, 'tri-side', 'a') || []).includes('is-dim'), 'Hover h_b: Höhe und Seite b hervorgehoben, a abgeblendet');
  }

  // 6. Spiegeln, Drehen, Zoom, Verschieben
  {
    const check = group('Skizze: Spiegeln, Drehen, Zoom, Verschieben');
    const solution = solutionFromSides(3, 4, 5);
    const base = computeTriangleLayout({ ...BASE, solution });
    const mirrored = computeTriangleLayout({ ...BASE, solution, mirror: true });
    const g = base.centroid;
    check(base.ok && mirrored.ok && close(mirrored.A, { x: 2 * g.x - base.A.x, y: base.A.y }) && close(mirrored.B, { x: 2 * g.x - base.B.x, y: base.B.y }), 'Spiegeln: Ecken um den Schwerpunkt gespiegelt');
    const turned = computeTriangleLayout({ ...BASE, solution, rotationDegrees: 90 });
    check(close(turned.A, { x: g.x - (base.A.y - g.y), y: g.y + (base.A.x - g.x) }), 'Drehen 90°: A um den Schwerpunkt gedreht (im Uhrzeigersinn)');
    const full = computeTriangleLayout({ ...BASE, solution, rotationDegrees: 360 });
    check(close(full.A, base.A, 1e-9) && close(full.C, base.C, 1e-9), 'Drehen 360° = 0°');
    const points = (svg) => (svg.match(/class="tri-area[^"]*" data-key="area" points="([^"]+)"/) || [])[1];
    const p0 = points(renderTriangleSvg({ ...BASE, solution }));
    check(p0 && p0 !== points(renderTriangleSvg({ ...BASE, solution, mirror: true })) && p0 !== points(renderTriangleSvg({ ...BASE, solution, rotationDegrees: 30 })), 'SVG: Spiegeln und Drehen verändern die Lage');
    const shifted = computeTriangleLayout({ ...BASE, solution, offsetX: 25, offsetY: -12 });
    check(close(shifted.A, { x: base.A.x + 25, y: base.A.y - 12 }), 'Verschieben: Versatz in Pixeln');
    check(Math.abs(base.scale - (360 / 5) * 0.9) < 1e-9, `Massstab wie Desktop: min(Breite, Höhe − 60) / längste Seite · Zoom (${base.scale})`);
    const anchor = base.A;
    const next = zoomAt({ zoom: 0.9, offsetX: 0, offsetY: 0, width: 640, height: 420 }, 1.5, anchor.x, anchor.y);
    const zoomed = computeTriangleLayout({ ...BASE, solution, ...next });
    check(Math.abs(next.zoom - 1.35) < 1e-12 && close(zoomed.A, anchor, 1e-6), 'zoomAt: Punkt unter dem Zeiger bleibt stehen');
    check(zoomAt({ zoom: 2.9, width: 640, height: 420 }, 2).zoom === 3 && zoomAt({ zoom: 0.35, width: 640, height: 420 }, 0.5).zoom === 0.3, 'zoomAt: Zoom 0.3 … 3 (Desktop)');
    check(stepFontSize(14, 1) === 15 && stepFontSize(30, 1) === 30 && stepFontSize(10, -1) === 10, 'stepFontSize: 10 … 30 (Desktop)');
    const turnedSvg = renderTriangleSvg({ ...BASE, solution, rotationDegrees: 30 });
    check(/data-key="a"[^>]*><line class="tri-line"(?![^>]*crispEdges)/.test(turnedSvg) && /data-key="a"[^>]*><line class="tri-line"[^>]*crispEdges/.test(renderTriangleSvg({ ...BASE, solution })), 'waagrechte Seite scharf (crispEdges), schräg geglättet');

    // Nur Web (Prüfrunde 05.12., TB-9): Umkreis mit „In- und Umkreis“ ganz in der Fläche; Prüfrunde 2 (TB2-5): nur, solange
    // das Dreieck dabei höchstens 15 % kleiner wird (bis etwa 122° beim grössten Winkel)
    const inside = (layout) => {
      const cc = layout.circumcircle;
      return cc.x - cc.R >= 29.9 && cc.x + cc.R <= layout.width - 29.9 && cc.y - cc.R >= 29.9 && cc.y + cc.R <= layout.height - 29.9;
    };
    const obtuse = (degrees) => solutionFromSides(1, 1, 2 * Math.sin((degrees / 2) * (Math.PI / 180)));
    const fits = [['gleichseitig', solutionFromSides(5, 5, 5)], ['γ = 120°', obtuse(120)], ['3-4-5', solution], ['spitz 6-7-8', solutionFromSides(6, 7, 8)]]
      .map(([name, value]) => [name, computeTriangleLayout({ ...BASE, solution: value, zoom: 1 })]);
    const outside = fits.filter(([, layout]) => !inside(layout)).map(([name]) => name);
    check(!outside.length, `TB-9: Umkreis ganz sichtbar (Zoom 1): ${fits.map(([name]) => name).join(', ')}${outside.length ? ` – abgeschnitten: ${outside.join(', ')}` : ''}`);
    const equilateral = solutionFromSides(5, 5, 5);
    const plain = computeTriangleLayout({ ...BASE, solution: equilateral, showCircles: false });
    const steep = computeTriangleLayout({ ...BASE, solution: obtuse(160) });
    check(Math.abs(plain.scale - (360 / 5) * 0.9) < 1e-9 && Math.abs(steep.scale - (360 / steep.cOrig) * 0.9) < 1e-9 && base.scale === computeTriangleLayout({ ...BASE, solution, showCircles: false }).scale,
      'TB-9: ohne Kreise und ab 150° Massstab wie Desktop; 3-4-5 (Umkreis = Hypotenuse) unverändert');
    const blunt = computeTriangleLayout({ ...BASE, solution: obtuse(150) });
    const bluntSvg = renderTriangleSvg({ ...BASE, solution: obtuse(150), texts: { circleCut: 'Umkreis angeschnitten' } });
    check(Math.abs(blunt.scale - (360 / blunt.cOrig) * 0.9) < 1e-9 && !blunt.circleFitted && bluntSvg.includes('class="tri-circle-cut"') && bluntSvg.includes('>Umkreis angeschnitten<')
      && !renderTriangleSvg({ ...BASE, solution, texts: { circleCut: 'Umkreis angeschnitten' } }).includes('tri-circle-cut'),
    'TB2-5: γ = 150°: Dreieck im Desktop-Massstab, Umkreis angeschnitten und vermerkt (3-4-5 ohne Vermerk)');
    // Prüfrunde 2 (TB2-1): Verschieben begrenzt, ein Drittel des Dreiecks bleibt sichtbar
    const far = clampOffset({ ...BASE, solution, offsetX: 5000, offsetY: -5000 });
    const farLayout = computeTriangleLayout({ ...BASE, solution, ...far });
    const xs = [farLayout.A.x, farLayout.B.x, farLayout.C.x];
    const ys = [farLayout.A.y, farLayout.B.y, farLayout.C.y];
    const visibleX = Math.min(640, Math.max(...xs)) - Math.max(0, Math.min(...xs));
    const visibleY = Math.min(420, Math.max(...ys)) - Math.max(0, Math.min(...ys));
    check(far.offsetX < 5000 && far.offsetY > -5000 && visibleX >= (Math.max(...xs) - Math.min(...xs)) / 3 - 1e-6 && visibleY >= (Math.max(...ys) - Math.min(...ys)) / 3 - 1e-6
      && JSON.stringify(clampOffset({ ...BASE, solution, offsetX: 25, offsetY: -12 })) === '{"offsetX":25,"offsetY":-12}',
    `TB2-1: Verschieben begrenzt (${Math.round(far.offsetX)} / ${Math.round(far.offsetY)}), kleine Verschiebung unverändert`);
  }

  // 7. Texte und Zahlen
  {
    const check = group('Skizze: Beschriftung, Zahlenformat, Einheiten');
    const solution = solutionFromSides(1234.5, 2000, 1500);
    const svg = decode(renderTriangleSvg({ ...BASE, solution, decimals: 2 }));
    check(svg.includes(`a = ${expectedNumber(1234.5, 2)}`) && svg.includes(`b = ${expectedNumber(2000, 2)}`), `Seiten mit formatNumber (a = ${expectedNumber(1234.5, 2)})`);
    const alphaDeg = (solution.alpha * 180) / Math.PI;
    check(svg.includes(`α = ${expectedNumber(alphaDeg, 2)}°`), `Winkel in Grad (α = ${expectedNumber(alphaDeg, 2)}°)`);
    const gon = renderTriangleSvg({ ...BASE, solution: solutionFromSides(3, 4, 5), angleUnits: { gamma: { name: 'Gon', symbol: 'gon' } } });
    check(gon.includes('γ = 100 gon'), 'Winkel in Gon (γ = 100 gon), rechter Winkel');
    check(/class="tri-arc-dot"/.test(gon), 'rechter Winkel: Punkt im Bogen (Desktop)');
    const rad = renderTriangleSvg({ ...BASE, solution: solutionFromSides(3, 4, 5), angleUnits: { gamma: { name: 'Radiant' } } });
    check(rad.includes(`γ = ${expectedNumber(Math.PI / 2, 3)} rad`), 'Winkel in Radiant mit Symbol aus angle.js');
    const heightSvg = renderTriangleSvg({ ...BASE, solution: solutionFromSides(3, 4, 5), hoverKey: 'heightC' });
    check(heightSvg.includes('h<tspan') && heightSvg.includes(`= ${expectedNumber(2.4, 3)}`), 'Höhe h_c = 2.4 mit tiefgestelltem Index');
    const inSvg = renderTriangleSvg({ ...BASE, solution: solutionFromSides(3, 4, 5), hoverKey: 'incircle', texts: { incircle: 'Inkreis' } });
    check(inSvg.includes('>Inkreis<') && inSvg.includes(`r = ${expectedNumber(1, 3)}`) && inSvg.includes(`= ${expectedNumber(2 * Math.PI, 3)}`), 'Inkreis-Badge: Titel, r, U_i = 2πr');
    check(/>A<\/text>/.test(svg) && />B<\/text>/.test(svg) && />C<\/text>/.test(svg), 'Ecken A, B, C beschriftet');
    check(!/class="dim-(tick|ext|line)"/.test(svg) && !svg.includes('tri-dim'), 'keine Masslinien: Seiten tragen ihre Beschriftung direkt (wie Desktop)');
    const hints = renderTriangleSvg({ ...BASE, solution, showHints: true, offsetX: -3, rotationDegrees: 12.5 });
    check(hints.includes('Lage −3 / 0 · Drehung 13°') || hints.includes('Lage −3 / 0 · Drehung 12°'), 'showHints: Lageangabe deutsch und ganzzahlig („Lage −3 / 0 · Drehung 13°“, TB2-9)');
    // Lageangabe als belegtes Rechteck: auf schmalen Skizzen (375 px) liegt kein Badge darüber
    {
      let covered = 0;
      let movedAway = 0;
      let views = 0;
      for (const [width, height] of [[375, 260], [375, 320], [343, 300]]) {
        for (const [, a, b, c] of CASES) {
          for (const hoverKey of ['', 'area', 'perimeter', 'incircle', 'circumcircle']) {
            const state = { ...BASE, solution: solutionFromSides(a, b, c), width, height, hoverKey, offsetX: 12.5, offsetY: -40, rotationDegrees: 33 };
            const w = textWidth('Lage 13 / −40 · Drehung 33°', 12) + 4;
            const hintRect = [width - 10 - w, height - 22, w, 16];
            const on = boxes(renderTriangleSvg({ ...state, showHints: true })).filter((box) => overlaps(box, hintRect)).length;
            const off = boxes(renderTriangleSvg({ ...state, showHints: false })).filter((box) => overlaps(box, hintRect)).length;
            views++;
            covered += on;
            if (off && !on) movedAway++;
          }
        }
      }
      check(!covered && movedAway > 0, `showHints auf 375 px: kein Badge über der Lageangabe (${views} Ansichten, ${movedAway} Badges ausgewichen, ${covered} überdeckt)`);
    }
    const escaped = renderTriangleSvg({ ...BASE, solution: null, texts: { empty: 'a < b & "c"' }, watermarkText: '<x>' });
    check(validSvg(escaped) && escaped.includes('a &lt; b &amp; &quot;c&quot;'), 'Texte werden maskiert');
  }

  // 8. Farben: figure.css kennt alle Badge-Farben
  {
    const check = group('Skizze: Farben (figure.css)');
    const css = await readCss();
    check(css.length > 0, 'figure.css lesbar');
    if (css) {
      const missing = Object.entries(BADGE_COLORS).filter(([key, color]) => !css.includes(`.tri-figure .c-${key} { --tri-bg: ${color};`));
      check(!missing.length, `helle Badge-Farben in figure.css wie im SVG${missing.length ? ` – fehlt ${missing.map(([k]) => k).join(', ')}` : ''}`);
      const darkMissing = Object.keys(BADGE_COLORS).filter((key) => !css.includes(`html[data-theme="dark"] .tri-figure .c-${key} {`));
      check(!darkMissing.length, `dunkle Gegenstücke für alle Badge-Farben${darkMissing.length ? ` – fehlt ${darkMissing.join(', ')}` : ''}`);
      check(/@media screen\s*{\s*html\[data-theme="dark"\]/.test(css) && /@media print/.test(css), 'Dunkel nur am Bildschirm, Druck hell');
    }
  }

  // 9. Bedienung (Attrappe statt DOM)
  {
    const check = group('Skizze: bindFigureInteractions');
    const log = [];
    const box = mockContainer();
    const unbind = bindFigureInteractions(box, {
      onHover: (key) => log.push(['hover', key]),
      onPan: (dx, dy) => log.push(['pan', dx, dy]),
      onZoom: (factor, x, y) => log.push(['zoom', factor, x, y]),
      onFontSize: (delta) => log.push(['font', delta]),
      onReset: () => log.push(['reset']),
      onMirror: () => log.push(['mirror']),
      onRotate: (degrees) => log.push(['rotate', degrees]),
    });
    const last = () => log[log.length - 1];
    box.fire('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 50, clientY: 60, target: target('b') });
    box.fire('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 51, clientY: 60, target: target('b') });
    check(JSON.stringify(log) === '[["hover","b"]]', 'Hover: data-key einmal gemeldet');
    box.fire('pointerleave', { pointerId: 1, pointerType: 'mouse' });
    check(JSON.stringify(last()) === '["hover",""]', 'Verlassen: Hover gelöscht');
    log.length = 0;
    box.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100, target: target('') });
    check(box.classes.has('tri-dragging'), 'Ziehen: Container mit tri-dragging');
    box.fire('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 105, clientY: 97, target: target('a') });
    box.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 105, clientY: 97, target: box });
    check(JSON.stringify(log) === '[["pan",10,-6]]' && !box.classes.has('tri-dragging'), `Ziehen: onPan in SVG-Pixeln (Darstellung halb so gross), kein Hover dabei (${JSON.stringify(log)})`);
    log.length = 0;
    const wheel = box.fire('wheel', { deltaY: -100, deltaMode: 0, clientX: 170, clientY: 125 });
    check(wheel.defaultPrevented && last()[0] === 'zoom' && last()[1] > 1.08 && last()[1] < 1.12 && last()[2] === 320 && last()[3] === 210, `Mausrad: onZoom(≈1.1, Mitte) (${JSON.stringify(last())})`);
    box.fire('wheel', { deltaY: 100, deltaMode: 0, shiftKey: true, clientX: 170, clientY: 125 });
    box.fire('wheel', { deltaY: 0, deltaX: -100, deltaMode: 0, shiftKey: true, clientX: 170, clientY: 125 });
    check(JSON.stringify(log.slice(-2)) === '[["font",-1],["font",1]]', 'Shift + Mausrad: Schrift −1 bzw. +1 (auch als deltaX)');
    box.fire('dblclick', { ctrlKey: true });
    box.fire('dblclick', {});
    check(JSON.stringify(log.slice(-2)) === '[["reset"],["mirror"]]', 'Strg + Doppelklick: zurücksetzen, Doppelklick: spiegeln');
    log.length = 0;
    box.fire('pointerdown', { pointerId: 2, pointerType: 'mouse', button: 2, clientX: 100, clientY: 100, target: target('') });
    box.fire('pointermove', { pointerId: 2, pointerType: 'mouse', clientX: 100, clientY: 110, target: target('') });
    box.fire('pointermove', { pointerId: 2, pointerType: 'mouse', clientX: 100, clientY: 112, shiftKey: true, target: target('') });
    box.fire('pointerup', { pointerId: 2, pointerType: 'mouse', clientX: 100, clientY: 112, target: box });
    check(JSON.stringify(log) === '[["rotate",40],["rotate",45]]', `rechte Maustaste: Drehung ab data-rotation, Shift rastet auf 45° (${JSON.stringify(log)})`);
    check(box.fire('contextmenu', {}).defaultPrevented, 'Kontextmenü unterdrückt, solange onRotate gesetzt ist');
    log.length = 0;
    // Prüfrunde 2 (TB2-1): ein Finger verschiebt nicht und hält die Seite nicht an (sie scrollt)
    box.fire('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 200, target: target('') });
    const swipe = box.fire('pointermove', { pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 20, target: target('') });
    box.fire('pointercancel', { pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 20, target: box });
    check(!log.length && !swipe.defaultPrevented, `TB2-1: ein Finger wischt: kein Verschieben, Seite scrollt (${JSON.stringify(log)})`);
    const twoFingers = box.fire('touchmove', { touches: [{}, {}] });
    const oneFinger = box.fire('touchmove', { touches: [{}] });
    check(twoFingers.defaultPrevented && !oneFinger.defaultPrevented, 'TB2-1: touchmove mit zwei Fingern hält die Seite an, mit einem nicht');
    log.length = 0;
    box.fire('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 100, clientY: 100, target: target('') });
    box.fire('pointerdown', { pointerId: 4, pointerType: 'touch', clientX: 140, clientY: 100, target: target('') });
    box.fire('pointermove', { pointerId: 4, pointerType: 'touch', clientX: 180, clientY: 100, target: target('') });
    const pinch = log.find((entry) => entry[0] === 'zoom');
    check(pinch && Math.abs(pinch[1] - 2) < 1e-9 && log.some((entry) => entry[0] === 'pan'), `zwei Finger: Zoom mit dem Abstandsverhältnis und Verschieben der Mitte (${JSON.stringify(log)})`);
    box.fire('pointerup', { pointerId: 4, pointerType: 'touch', clientX: 180, clientY: 100, target: box });
    log.length = 0;
    box.fire('pointermove', { pointerId: 3, pointerType: 'touch', clientX: 110, clientY: 104, target: box });
    check(JSON.stringify(log) === '[["pan",20,8]]', 'ein Finger nach dem Zoomen: weiter verschieben');
    box.fire('pointerup', { pointerId: 3, pointerType: 'touch', clientX: 110, clientY: 104, target: box });
    log.length = 0;
    box.fire('pointerdown', { pointerId: 5, pointerType: 'touch', clientX: 60, clientY: 60, target: target('gamma') });
    box.fire('pointerup', { pointerId: 5, pointerType: 'touch', clientX: 61, clientY: 60, target: box });
    check(JSON.stringify(log.filter((entry) => entry[0] === 'hover')) === '[["hover","gamma"]]', 'Tippen ohne onClick: Hover auf das getippte Element');
    unbind();
    log.length = 0;
    box.fire('wheel', { deltaY: -100, deltaMode: 0, clientX: 0, clientY: 0 });
    box.fire('pointermove', { pointerId: 9, pointerType: 'mouse', clientX: 1, clientY: 1, target: target('a') });
    check(!log.length && box.count('pointermove') === 0 && box.count('wheel') === 0, 'Lösen entfernt alle Ereignisse');
    const passive = mockContainer();
    const off = bindFigureInteractions(passive, { onHover: () => {} });
    check(!passive.fire('wheel', { deltaY: 100, deltaMode: 0 }).defaultPrevented && !passive.fire('contextmenu', {}).defaultPrevented, 'ohne onZoom/onRotate: Seite rollt, Kontextmenü bleibt');
    off();
    check(typeof bindFigureInteractions(null) === 'function', 'ohne Container: harmlose Lösefunktion');
  }

  return groups;
}
