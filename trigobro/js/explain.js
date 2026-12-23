// TrigoBro Web – Stufe „Erklärt“: zu jedem Schritt des Lösungswegs eine „Warum?“-Box (shared/steps.js why()) mit
// den Zahlen der aktuellen Aufgabe, kurz und schülergerecht wie die Musterlösungen in StatiCulator Web
// (shared/explain.js dort). Deutsch und Englisch über text(de, en).
//
// explainStep(item, x) → HTML der Box (nie leer: unbekannte Schritte bekommen eine allgemeine Box)
// explainKind(item, x) → Art der Box (für die Tests; 'generic' = allgemeine Box)
//   item: { title (deutsch wie aus dem Rechenkern), detail, symbolicFormula, substitutedFormula }
//   x: { section ('calculation' | 'classification' | 'formulas' | 'other' | 'status' | 'direct' | 'circle'),
//        solution (Dreieck, zu dem der Schritt gehört; bei einer Fehlerseite ggf. das gescheiterte), given (Eingaben
//        wie ctx.given), units, decimals, right, message (Fehlermeldung), values (Direktwerte: { a, b, c, area,
//        perimeter, semiperimeter, heightA …, inradius, circumradius } bzw. Kreiswerte: { inCircle, kind, source,
//        radius }), manualPerimeterSourceValue }
//
// Die Art eines Schritts folgt aus seinem Titel (deutsch, wie im Desktop) und seiner allgemeinen Formel. Werte kommen
// aus dem gelösten Dreieck, bei einer Fehlerseite nur aus den Eingaben, bei den Direktwerten aus x.values.
import { why } from '../shared/steps.js';
import { text, auto } from './i18n.js';
import { formatMeasure, fromRadians, shortSymbol } from './angle.js';
import { relativeTolerance } from './trig-math.js';

const L = (de, en) => text(de, en);
const lower = (value) => String(value ?? '').toLowerCase();
const has = (value, part) => lower(value).includes(lower(part));
const DEG = 180 / Math.PI;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

const ANGLE_OF = { a: 'alpha', b: 'beta', c: 'gamma' };
const SIDE_OF = { alpha: 'a', beta: 'b', gamma: 'c' };
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ' };
const NAME = {
  a: 'a', b: 'b', c: 'c', alpha: 'α', beta: 'β', gamma: 'γ', heightA: 'h<sub>a</sub>', heightB: 'h<sub>b</sub>', heightC: 'h<sub>c</sub>',
  area: 'F', perimeter: 'U', semiperimeter: 's', inradius: 'r', circumradius: 'R',
};
const HEIGHT_OF = { a: 'heightA', b: 'heightB', c: 'heightC' };
const ANGLE_KEYS = new Set(['alpha', 'beta', 'gamma']);

// ---------- Werte der Aufgabe ----------

function values(x) {
  const d = Number.isInteger(x.decimals) ? x.decimals : 3;
  const s = x.solution && x.solution.success ? x.solution : null;
  const g = x.given || {};
  const v = x.values || {};
  const get = (key) => {
    for (const source of [s, v, g]) {
      if (source && finite(source[key]) && source[key] > 0) return source[key];
    }
    return null;
  };
  // Prüfrunde 3 (T4): negative Zahlen mit echtem Minus („cos α = −0.458“)
  const num = (value, digits = d) => (finite(value) ? formatMeasure(value, digits).replace(/-/g, '−') : '–');
  const deg = (radians) => (finite(radians) ? `${formatMeasure(radians * DEG, d)}°` : '–');
  // „a = 3“ bzw. „α = 30°“; null, wenn der Wert fehlt
  const eq = (key) => {
    const value = get(key);
    if (value === null) return null;
    return `${NAME[key]} = ${ANGLE_KEYS.has(key) ? deg(value) : num(value)}`;
  };
  const list = (keys) => keys.map(eq).filter(Boolean).join(', ');
  // Zahl mit Mindeststellen (Verhältnisse wie sin β = 0.667)
  // Prüfrunde 3 (T1): Rundungsrauschen wie cos γ = −2.96e-16 bei γ = 90° ist 0
  const ratio = (value) => num(finite(value) && Math.abs(value) < 1e-12 ? 0 : value, Math.max(d, 3));
  return { d, s, g, v, get, num, deg, eq, list, ratio, solved: Boolean(s) };
}

const sinDeg = (radians) => Math.sin(radians);
const plainTitle = (title) => String(title ?? '').trim();

// Satz „Hier: …“ bzw. „Here: …“
const here = (content) => (content ? `${L('Hier', 'Here')}: ${content}` : '');
const mistake = (de, en) => `<i>${L('Typischer Fehler', 'Typical mistake')}:</i> ${L(de, en)}`;
const mistakes = (de, en) => `<i>${L('Typische Fehler', 'Typical mistakes')}:</i> ${L(de, en)}`;
const check = (de, en) => `<i>${L('Kontrolle', 'Check')}:</i> ${L(de, en)}`;

const CALC_MODE = () => mistake(
  'Taschenrechner im Bogenmass (RAD) statt in Grad (DEG) – dann stimmen sin, cos und tan von Gradwerten nicht.',
  'calculator in radian mode (RAD) instead of degrees (DEG) – then sin, cos and tan of degree values are wrong.',
);

// Werte, die in der eingesetzten Formel stehen (\text{3}, 36.87^{\circ}), in Reihenfolge
function formulaNumbers(substituted) {
  const out = [];
  const re = /\\text\{([-+]?[\d.']+)\}|([-+]?[\d.']+)\^\{\\circ\}/g;
  let m;
  while ((m = re.exec(String(substituted ?? '')))) out.push(m[1] !== undefined ? m[1] : `${m[2]}°`);
  return out;
}

// ---------- Erkennen der Art ----------

// Winkel der zweiten Lösung heissen in den Formeln \beta_2 usw.; (?:_2)? lässt das zu
const P = {
  angleSum: /^\\(alpha|beta|gamma)=(?:\\pi|180\^\{\\circ\})-\\(alpha|beta|gamma)(?:_2)?-\\(alpha|beta|gamma)(?:_2)?/,
  complement: /^\\(alpha|beta)=(?:\\frac\{\\pi\}\{2\}|90\^\{\\circ\})-\\(alpha|beta)/,
  sineSide: /^([abc])=([abc])\\frac\{\\sin\(\\(alpha|beta|gamma)(?:_2)?\)\}\{\\sin\(\\(alpha|beta|gamma)(?:_2)?\)\}/,
  ssa: /^\\(alpha|beta|gamma)=\\arcsin\\left\(\\frac\{([abc])\\sin\(\\(alpha|beta|gamma)\)\}\{([abc])\}\\right\)/,
  cosSide: /^([abc])=\\sqrt\{([abc])\^2\+([abc])\^2-2[abc][abc]\\cos\(\\(alpha|beta|gamma)(?:_2)?\)\}/,
  cosAngle: /^\\(alpha|beta|gamma)=\\arccos/,
  rightSide: /^([abc])=([abc])\\?(sin|cos|tan)\(\\(alpha|beta)\)$/,
  rightHyp: /^c=\\frac\{([ab])\}\{\\(sin|cos)\(\\(alpha|beta)\)\}$/,
  rightAsin: /^\\(alpha|beta)=\\arcsin\\left\(\\frac\{([ab])\}\{c\}\\right\)/,
  pythagoras: /^([abc])=\\sqrt\{([abc])\^2[+-]([abc])\^2\}$/,
  circumSide: /^([abc])=2R\\sin\(\\(alpha|beta|gamma)\)/,
  circumAngle: /^\\(alpha|beta|gamma)=\\arcsin\\left\(\\frac\{([abc])\}\{2R\}\\right\)/,
  heightSide: /^([abc])=\\frac\{h_([abc])\}\{\\sin\(\\(alpha|beta|gamma)\)\}/,
  heightAngle: /^\\(alpha|beta|gamma)=\\arcsin\\left\(\\frac\{h_([abc])\}\{([abc])\}\\right\)/,
  heightFromArea: /^h_([abc])=\\frac\{2F\}\{([abc])\}/,
  sideFromHeight: /^([abc])=\\frac\{2F\}\{h_([abc])\}/,
  areaFromHeight: /^F=\\frac\{([abc])\\cdot h_([abc])\}\{2\}/,
  legFromArea: /^([ab])=\\frac\{2F\}\{([ab])\}/,
  areaAngle: /^\\(alpha|beta|gamma)=\\arcsin\\left\(\\frac\{2F\}\{([abc])([abc])\}\\right\)/,
  perimeterSide: /^([abc])=U-([abc])-([abc])$/,
  sumProduct: /S\^2-(?:4P|8F)|\\pm\\sqrt/,
  supplement: /^\\(alpha|beta|gamma)_2=180\^\{\\circ\}-\\(alpha|beta|gamma)/,
};

// Art eines Schritts: { kind, m (Treffer der Formel) }
function classify(item, x) {
  const title = plainTitle(item.title);
  const symbolic = String(item.symbolicFormula ?? '').trim();
  const T = (part) => has(title, part);
  const section = x.section || '';
  const match = (name) => P[name].exec(symbolic);
  let m;

  // Lage, Fehler und Sonderschritte über den Titel
  if (T('Winkelangaben normalisieren')) return { kind: 'units' };
  if (T('Halbumfang in Umfang umrechnen')) return { kind: 'semiToPerimeter' };
  if (T('radius normalisieren')) return { kind: 'circleNormalize' };
  if (T('Dreiecksungleichung')) return { kind: 'triangleInequality' };
  if (T('Euler-Ungleichung') || T('Kreisprüfung')) return { kind: 'euler' };
  if (T('Umfang und Halbumfang')) return { kind: 'perimeterPair' };
  if (T('Seite und Umkreisradius')) return { kind: 'sideCircumradius' };
  if (T('Seite kleiner als Halbumfang')) return { kind: 'sideSemiperimeter' };
  if (T('Maximale Fläche bei gegebenem Umfang') || T('Maximaler Inkreisradius bei gegebenem Umfang')) return { kind: 'maxForPerimeter' };
  if (T('Maximale Fläche im Umkreis')) return { kind: 'maxForCircumradius' };
  if (T('Kein eindeutiger Rechenweg') || T('Eingabe prüfen')) return { kind: 'impossible' };
  if (T('Direkt lösbar') || T('Vollständiges Dreieck')) return { kind: 'complete' };
  if (T('Numerischer Lösungsweg') || T('numerischer Lösung')) return { kind: 'numeric' };
  if (T('Seitenart')) return { kind: 'sideKind' };
  if (T('Winkelart über längste Seite') || T('Grösster Gegenwinkel')) return { kind: 'angleKind' };
  if (T('Gleichseitiges Dreieck aus R = 2r')) return { kind: 'equilateralRr' };
  if (T('zweite Lösung mit dem Supplementwinkel')) return { kind: 'supplement', m: P.supplement.exec(symbolic) };
  if (T('vertauscht beschriftet')) return { kind: 'swapLegs' };
  if (T('Rechter Winkel')) return { kind: 'rightAngle' };
  if (T('Kreisbezug')) return { kind: 'circleRelation' };
  if (T('Sinussatz-Faktor') || T('Seiten aus Sinussatz') || (title === 'Sinussatz' && section === 'formulas')) return { kind: 'sineRule' };
  if (title === 'Kosinussatz') return { kind: 'cosineRule' };
  if (T('Gegenwinkel über Sinussatz') || T('Zweiter möglicher Gegenwinkel')) return { kind: 'ssaGeneral' };
  if (title === 'Winkelsumme') return { kind: 'angleSumAll' };
  if (T('aus drei Höhen') || T('aus den drei Höhen') || T('aus den Höhen zu a, b und c')) return { kind: 'threeHeights' };

  // Kreisgrössen (Direktwerte der Kreise und Zusatzwerte)
  if (/^[dUF]_[iu]=/.test(symbolic) || /^(Inkreis|Umkreis)(durchmesser|umfang|fläche)$/i.test(title)) return { kind: 'circleSize' };
  if (/^(In|Um)kreisradius aus (Durchmesser|Kreisumfang|Kreisfläche)$/.test(title)) return { kind: 'circleFromSize' };
  if (/^[rR]$/.test(symbolic) && /kreisradius$/i.test(title)) return { kind: 'circleGiven' };

  // über die Formel
  if ((m = match('complement'))) return { kind: 'complement', m };
  if ((m = match('angleSum'))) return { kind: 'angleSum', m };
  if ((m = match('ssa'))) return { kind: 'ssa', m };
  if ((m = match('sineSide'))) return { kind: 'sineSide', m };
  if ((m = match('cosSide'))) return { kind: 'cosSide', m };
  if ((m = match('cosAngle'))) return { kind: 'cosAngle', m };
  if ((m = match('pythagoras'))) return { kind: 'pythagoras', m };
  if ((m = match('rightAsin'))) return { kind: 'rightAsin', m };
  if ((m = match('rightHyp'))) return { kind: 'rightHyp', m };
  if ((m = match('circumSide'))) return { kind: 'circumSide', m };
  if ((m = match('circumAngle'))) return { kind: 'circumAngle', m };
  if ((m = match('heightSide'))) return { kind: 'heightSide', m };
  if ((m = match('heightAngle'))) return { kind: 'heightAngle', m };
  if ((m = match('heightFromArea'))) return { kind: 'heightFromArea', m };
  if ((m = match('sideFromHeight'))) return { kind: 'sideFromHeight', m };
  if ((m = match('areaFromHeight'))) return { kind: 'areaFromHeight', m };
  if ((m = match('areaAngle'))) return { kind: 'areaAngle', m };
  if ((m = match('legFromArea'))) return { kind: 'legFromArea', m };
  if (T('und Winkeln') || T('den Winkeln') || (T('Hypotenuse c aus') && T('und α') && !T('Inkreisradius'))) {
    return { kind: 'scale' };
  }
  if (match('sumProduct')) return { kind: 'sumProduct' };
  if (T('Inkreisradius r und α') || T('Inkreisradius r und Kathete') || T('Inkreisradius r und Hypotenuse')) return { kind: 'rightInradius' };
  if (T('Hypotenuse c aus Fläche F und Umfang U')) return { kind: 'rightAreaPerimeter' };
  if ((m = match('rightSide'))) return { kind: 'rightSide', m };
  if (T('Hypotenuse c aus Umkreisradius R') || symbolic === 'c=2R') return { kind: 'thales' };
  if (T('Hypotenuse c aus Umfang U und Kathete')) return { kind: 'rightPerimeterLeg' };
  if ((m = match('perimeterSide')) || T('aus Umfang U, Seite') || /=U-\(/.test(symbolic) || T('Seite a aus Umfang') || T('Seite b aus Umfang') || T('Seite c aus Umfang')) {
    return { kind: 'perimeterSide', m: m || null };
  }
  if (T('Umkreisradius R und den Seiten') || T('Fläche F, Umkreisradius R')) return { kind: 'areaCircumradius' };

  // Fläche, Umfang, Höhen, Kreise
  if (T('Heron') || T('Fläche aus drei Seiten') || /^F=\\sqrt\{s\(s-a\)/.test(symbolic)) return { kind: 'heron' };
  if (/^F=\\frac\{1\}\{2\}/.test(symbolic)) return { kind: 'areaSas' };
  if (/^F=\\frac\{[abc]\\cdot h_[abc]\}\{2\}/.test(symbolic) || T('Fläche über Seite und Höhe')) return { kind: 'areaFromHeight' };
  if (/^h_[abc]=\\frac\{2F\}/.test(symbolic) || /^Höhe zu [abc]( aus Fläche)?$/.test(title)) return { kind: 'heightFromArea' };
  if (/^[abc]=\\frac\{2F\}\{h_/.test(symbolic)) return { kind: 'sideFromHeight' };
  if (/^r=\\frac\{F\}\{s\}/.test(symbolic) || /^F=r\\cdot s/.test(symbolic) || /^s=\\frac\{F\}\{r\}/.test(symbolic) || /^U=2\\cdot\\frac\{F\}\{r\}/.test(symbolic)
    || T('Inkreisradius aus Fläche') || T('aus Inkreisradius') || T('Fläche und Inkreisradius')) return { kind: 'inradius' };
  if (/^R=\\frac\{a\}\{2\\sin/.test(symbolic) || title === 'Umkreisradius') return { kind: 'circumradius' };
  if (/^U=a\+b\+c/.test(symbolic) || /^s=\\frac\{a\+b\+c\}\{2\}/.test(symbolic) || /^s=\\frac\{U\}\{2\}/.test(symbolic) || /^U=2s/.test(symbolic)
    || T('Umfang aus') || T('Halbumfang aus') || title === 'Umfang' || title === 'Halbumfang') return { kind: 'perimeter' };
  if (/^\\alpha=\\arccos/.test(symbolic)) return { kind: 'cosAngle', m: ['', 'alpha'] };
  return { kind: 'generic' };
}

// ---------- Boxen ----------

const BUILDERS = {
  units(item, x, V) {
    const units = x.units || {};
    const lines = [];
    for (const key of ['alpha', 'beta', 'gamma']) {
      const radians = V.g[key];
      const unit = units[key] || 'Grad';
      if (!(radians > 0) || unit === 'Grad') continue;
      const symbol = shortSymbol(unit);
      const input = formatMeasure(fromRadians(radians, unit), V.d);
      lines.push(`${GREEK[key]} = ${input}${symbol === '°' || symbol === "'" || symbol === "''" ? symbol : ` ${symbol}`} = ${V.deg(radians)}`);
    }
    return why(L('Warum zuerst in Grad umrechnen?', 'Why convert to degrees first?'), [
      L('Alle Formeln im Lösungsweg rechnen mit Grad. Andere Einheiten werden darum zuerst umgerechnet. Ein Vollkreis hat 360° = 400 gon = 2π rad, also gilt Grad = gon · 0.9 und Grad = rad · 180°/π.',
        'All formulas in the worked solution use degrees, so other units are converted first. A full circle is 360° = 400 gon = 2π rad, so degrees = gon · 0.9 and degrees = rad · 180°/π.'),
      here(lines.join('; ')) || L('Hier sind alle Winkel schon in Grad.', 'Here all angles are already in degrees.'),
      mistake('Der Taschenrechner steht im falschen Modus (DEG, RAD oder GRAD). Wer sin 50 im Modus DEG rechnet, obwohl 50 gon gemeint sind, bekommt ein falsches Ergebnis – entweder den Modus passend stellen oder vorher umrechnen.',
        'the calculator is in the wrong mode (DEG, RAD or GRAD). Calculating sin 50 in DEG mode when 50 gon is meant gives a wrong result – either set the matching mode or convert first.'),
    ]);
  },

  semiToPerimeter(item, x, V) {
    const s = x.manualPerimeterSourceValue > 0 ? x.manualPerimeterSourceValue : V.g.semiperimeter;
    return why(L('Warum mit dem Umfang?', 'Why use the perimeter?'), [
      L('Der Halbumfang ist der halbe Umfang: s = U/2. Die Formeln für Umfangsbeziehungen arbeiten mit U, darum wird ein eingegebenes s zuerst verdoppelt.',
        'The semiperimeter is half the perimeter: s = U/2. The perimeter relations work with U, so an entered s is doubled first.'),
      here(`U = 2 · ${V.num(s)} = ${V.num(2 * s)}`),
    ]);
  },

  circleNormalize(item, x, V) {
    const inCircle = has(item.title, 'Inkreis');
    const g = V.g;
    const kind = inCircle ? g.inradiusSourceKind : g.circumradiusSourceKind;
    const source = inCircle ? g.inradiusSourceValue : g.circumradiusSourceValue;
    const radius = inCircle ? g.inradius : g.circumradius;
    const r = inCircle ? 'r' : 'R';
    const ix = inCircle ? 'i' : 'u';
    const formula = { d: `${r} = d<sub>${ix}</sub>/2 = ${V.num(source)}/2`, u: `${r} = U<sub>${ix}</sub>/(2π) = ${V.num(source)}/(2π)`, f: `${r} = √(F<sub>${ix}</sub>/π) = √(${V.num(source)}/π)` }[kind] || r;
    return why(L('Warum zuerst den Radius?', 'Why the radius first?'), [
      circleFacts(r),
      L('Der Rechenkern arbeitet mit dem Radius. Eine Angabe als Durchmesser, Kreisumfang oder Kreisfläche wird darum zuerst in den Radius umgerechnet.',
        'The solver works with the radius, so a diameter, circumference or circle area is converted to the radius first.'),
      here(`${formula} = ${V.num(radius)}`),
      mistake('den Durchmesser als Radius einsetzen (Faktor 2) oder bei der Kreisfläche die Wurzel vergessen.',
        'using the diameter as the radius (factor 2) or forgetting the square root for the circle area.'),
    ]);
  },

  circleGiven(item, x, V) {
    const inCircle = has(item.title, 'Inkreis');
    const radius = x.values && x.values.radius;
    return why(inCircle ? L('Was ist der Inkreis?', 'What is the incircle?') : L('Was ist der Umkreis?', 'What is the circumcircle?'), [
      inCircle ? INCIRCLE_DEF() : CIRCUMCIRCLE_DEF(),
      here(`${inCircle ? 'r' : 'R'} = ${V.num(radius)}`),
      L('Ein Kreiswert allein legt die Grösse fest, aber noch nicht die Form: Dazu braucht es weitere Angaben wie zwei Winkel.',
        'A circle value alone fixes the size, but not yet the shape: that needs more data such as two angles.'),
    ]);
  },

  circleFromSize(item, x, V) {
    const inCircle = has(item.title, 'Inkreis');
    const values = x.values || {};
    const r = inCircle ? 'r' : 'R';
    const ix = inCircle ? 'i' : 'u';
    const source = V.num(values.source);
    const formula = { d: `${r} = d<sub>${ix}</sub>/2 = ${source}/2`, u: `${r} = U<sub>${ix}</sub>/(2π) = ${source}/(2π)`, f: `${r} = √(F<sub>${ix}</sub>/π) = √(${source}/π)` }[values.kind] || r;
    return why(L('Wie kommt man auf den Radius?', 'How do you get the radius?'), [
      circleFacts(r),
      here(`${formula} = ${V.num(values.radius)}`),
      mistake('den Durchmesser als Radius einsetzen (Faktor 2) oder bei der Kreisfläche die Wurzel vergessen.',
        'using the diameter as the radius (factor 2) or forgetting the square root for the circle area.'),
    ]);
  },

  circleSize(item, x, V) {
    const title = plainTitle(item.title);
    const inCircle = /^Inkreis/i.test(title) || /_i=/.test(item.symbolicFormula);
    const r = inCircle ? 'r' : 'R';
    const ix = inCircle ? 'i' : 'u';
    const radius = x.values && finite(x.values.radius) ? x.values.radius : V.get(inCircle ? 'inradius' : 'circumradius');
    let line = '';
    if (has(title, 'durchmesser') || /^d_/.test(item.symbolicFormula)) line = `d<sub>${ix}</sub> = 2 · ${V.num(radius)} = ${V.num(2 * radius)}`;
    else if (has(title, 'umfang') || /^U_/.test(item.symbolicFormula)) line = `U<sub>${ix}</sub> = 2 · π · ${V.num(radius)} = ${V.num(2 * Math.PI * radius)}`;
    else line = `F<sub>${ix}</sub> = π · ${V.num(radius)}² = ${V.num(Math.PI * radius * radius)}`;
    return why(L('Welche Kreisformel?', 'Which circle formula?'), [
      circleFacts(r),
      here(`${r} = ${V.num(radius)}, ${line}`),
      mistake('Kreisumfang und Kreisfläche verwechseln: Der Umfang ist eine Länge (2πr), die Fläche wächst mit r² (πr²).',
        'mixing up circumference and area: the circumference is a length (2πr), the area grows with r² (πr²).'),
    ]);
  },

  angleSum(item, x, V, c) {
    const [, target, one, two] = c.m;
    const known = V.get(one);
    const other = V.get(two);
    let line = '';
    if (known !== null && other !== null) {
      const rest = Math.PI - known - other;
      line = `${GREEK[target]} = 180° − ${V.deg(known)} − ${V.deg(other)} = ${V.deg(rest)}`;
      if (!(rest > 0)) line += L(' – kein positiver Winkel übrig, also kein Dreieck.', ' – no positive angle left, so there is no triangle.');
    }
    return why(L('Warum 180°?', 'Why 180°?'), [
      L('In jedem Dreieck ergeben die drei Innenwinkel zusammen α + β + γ = 180°. Sind zwei Winkel bekannt, ist der dritte der Rest bis 180°.',
        'In every triangle the three interior angles add up to α + β + γ = 180°. If two angles are known, the third is what is left up to 180°.'),
      here(line) || here(V.list([one, two])),
      check('Sind die beiden gegebenen Winkel zusammen schon 180° oder mehr, gibt es kein Dreieck.', 'if the two given angles already add up to 180° or more, there is no triangle.'),
    ]);
  },

  angleSumAll(item, x, V) {
    return why(L('Warum 180°?', 'Why 180°?'), [
      L('In jedem Dreieck ergeben die drei Innenwinkel zusammen 180°. Das ist eine gute Kontrolle am Schluss jeder Rechnung.',
        'In every triangle the three interior angles add up to 180°. That makes a good check at the end of every calculation.'),
      here(`${V.deg(V.get('alpha'))} + ${V.deg(V.get('beta'))} + ${V.deg(V.get('gamma'))} = 180°`),
    ]);
  },

  complement(item, x, V, c) {
    const [, target, known] = c.m;
    const k = V.get(known);
    return why(L('Warum 90° − α?', 'Why 90° − α?'), [
      L('Im rechtwinkligen Dreieck ist γ = 90°. Für die beiden anderen Winkel bleiben 180° − 90° = 90°, also α + β = 90°.',
        'In a right triangle γ = 90°. That leaves 180° − 90° = 90° for the other two angles, so α + β = 90°.'),
      here(k !== null ? `${GREEK[target]} = 90° − ${V.deg(k)} = ${V.deg(Math.PI / 2 - k)}` : V.list([known])),
    ]);
  },

  rightAngle(item, x, V) {
    return why(L('Warum γ = 90°?', 'Why γ = 90°?'), [
      L('Mit dem Haken „rechtwinklig“ ist γ = 90° vorgegeben. Damit ist c die Hypotenuse, und es gelten Pythagoras (c² = a² + b²) sowie sin, cos und tan im rechtwinkligen Dreieck.',
        'The “right-angled” option fixes γ = 90°. Then c is the hypotenuse, and Pythagoras (c² = a² + b²) as well as sin, cos and tan in the right triangle apply.'),
      here(V.list(['gamma', 'c'])),
    ]);
  },

  sineSide(item, x, V, c) {
    const [, target, knownSide, targetAngle, knownAngle] = c.m;
    const ks = V.get(knownSide);
    const ta = V.get(targetAngle);
    const ka = V.get(knownAngle);
    const line = ks !== null && ta !== null && ka !== null
      ? `${L('bekanntes Paar', 'known pair')} ${knownSide} = ${V.num(ks)} ${L('und', 'and')} ${GREEK[knownAngle]} = ${V.deg(ka)}: ${target} = ${V.num(ks)} · sin ${V.deg(ta)} / sin ${V.deg(ka)} = ${V.num(ks * sinDeg(ta) / sinDeg(ka))}`
      : V.list([knownSide, knownAngle, targetAngle]);
    return why(L('Warum der Sinussatz?', 'Why the sine rule?'), [
      L('Der Sinussatz verbindet jede Seite mit ihrem Gegenwinkel: a / sin α = b / sin β = c / sin γ. Kennt man ein Paar aus Seite und Gegenwinkel und dazu einen weiteren Winkel, folgt jede andere Seite.',
        'The sine rule links each side with its opposite angle: a / sin α = b / sin β = c / sin γ. If you know one pair of side and opposite angle plus another angle, every other side follows.'),
      here(line),
      mistakes('Seite und Winkel falsch gepaart – immer die Seite mit dem gegenüberliegenden Winkel zusammennehmen (a mit α, b mit β, c mit γ) – oder der Taschenrechner steht im Bogenmass (RAD) statt in Grad (DEG).',
        'pairing a side with the wrong angle – always take the side together with its opposite angle (a with α, b with β, c with γ) – or the calculator is in radian mode (RAD) instead of degrees (DEG).'),
    ]);
  },

  sineRule(item, x, V) {
    const a = V.get('a');
    const alpha = V.get('alpha');
    const ratio = a !== null && alpha !== null ? a / sinDeg(alpha) : null;
    return why(L('Was sagt der Sinussatz?', 'What does the sine rule say?'), [
      L('Das Verhältnis Seite / Sinus des Gegenwinkels ist im ganzen Dreieck gleich: a / sin α = b / sin β = c / sin γ. Es ist genau der Durchmesser des Umkreises, 2R.',
        'The ratio side / sine of the opposite angle is the same throughout the triangle: a / sin α = b / sin β = c / sin γ. It equals the diameter of the circumcircle, 2R.'),
      here(ratio !== null ? `a / sin α = ${V.num(a)} / sin ${V.deg(alpha)} = ${V.num(ratio)} = 2R` : V.list(['a', 'alpha'])),
      L('Damit rechnet man Seiten aus Winkeln (a = 2R · sin α) und Winkel aus Seiten (sin α = a / 2R).',
        'This gives sides from angles (a = 2R · sin α) and angles from sides (sin α = a / 2R).'),
    ]);
  },

  ssa(item, x, V, c) {
    return ssaBox(V, x, c.m);
  },

  ssaGeneral(item, x, V) {
    const step = (x.solution && Array.isArray(x.solution.traceSteps) ? x.solution.traceSteps : []).find((s) => s && has(s.title, 'SSA:'));
    const m = step ? P.ssa.exec(String(step.symbolicFormula ?? '').trim()) : null;
    if (m) return ssaBox(V, x, m);
    return why(L('Warum kann es zwei Lösungen geben?', 'Why can there be two solutions?'), [
      L('Zu einem Sinuswert gibt es zwischen 0° und 180° zwei Winkel: θ und 180° − θ, denn sin(180° − θ) = sin θ. Der zweite Winkel zählt nur, wenn mit ihm noch ein positiver dritter Winkel übrig bleibt.',
        'For a sine value there are two angles between 0° and 180°: θ and 180° − θ, because sin(180° − θ) = sin θ. The second angle only counts if it still leaves a positive third angle.'),
      here(V.list(['alpha', 'beta', 'gamma'])),
    ]);
  },

  cosSide(item, x, V, c) {
    const [, target, s1, s2, angle] = c.m;
    const p = V.get(s1);
    const q = V.get(s2);
    const w = V.get(angle);
    let line = V.list([s1, s2, angle]);
    if (p !== null && q !== null && w !== null) {
      const square = p * p + q * q - 2 * p * q * Math.cos(w);
      line = `${target}² = ${V.num(p)}² + ${V.num(q)}² − 2 · ${V.num(p)} · ${V.num(q)} · cos ${V.deg(w)} = ${V.num(square)}, ${target} = √${V.num(square)} = ${V.num(Math.sqrt(Math.max(0, square)))}`;
    }
    return why(L('Warum der Kosinussatz?', 'Why the cosine rule?'), [
      L(`Bekannt sind zwei Seiten und der Winkel dazwischen (SWS). Dazu gibt es kein Paar aus Seite und Gegenwinkel, der Sinussatz hilft also nicht. Der Kosinussatz ${target}² = ${s1}² + ${s2}² − 2·${s1}·${s2}·cos ${GREEK[angle]} liefert die dritte Seite direkt.`,
        `Two sides and the angle between them are known (SAS). There is no pair of side and opposite angle, so the sine rule does not help. The cosine rule ${target}² = ${s1}² + ${s2}² − 2·${s1}·${s2}·cos ${GREEK[angle]} gives the third side directly.`),
      here(line),
      L(`Bei ${GREEK[angle]} = 90° ist cos ${GREEK[angle]} = 0, und es bleibt Pythagoras.`, `For ${GREEK[angle]} = 90°, cos ${GREEK[angle]} = 0 and Pythagoras remains.`),
      mistakes('Taschenrechner im Bogenmass (cos 60 ergibt dort −0.95 statt 0.5) oder am Schluss die Wurzel vergessen.',
        'calculator in radian mode (cos 60 then gives −0.95 instead of 0.5) or forgetting the square root at the end.'),
    ]);
  },

  cosineRule(item, x, V) {
    return why(L('Was sagt der Kosinussatz?', 'What does the cosine rule say?'), [
      L('Der Kosinussatz a² = b² + c² − 2bc · cos α verallgemeinert Pythagoras auf beliebige Dreiecke: Das Glied −2bc · cos α korrigiert, wenn α nicht 90° ist. Er braucht drei Seiten oder zwei Seiten mit dem eingeschlossenen Winkel.',
        'The cosine rule a² = b² + c² − 2bc · cos α extends Pythagoras to any triangle: the term −2bc · cos α corrects for α not being 90°. It needs three sides, or two sides with the included angle.'),
      here(V.list(['a', 'b', 'c', 'alpha'])),
    ]);
  },

  cosAngle(item, x, V, c) {
    const target = c.m[1];
    const opposite = SIDE_OF[target];
    const [p, q] = ['a', 'b', 'c'].filter((s) => s !== opposite);
    const A = V.get(opposite);
    const B = V.get(p);
    const C = V.get(q);
    let line = V.list([p, q, opposite]);
    if (A !== null && B !== null && C !== null) {
      const cos = (B * B + C * C - A * A) / (2 * B * C);
      line = `cos ${GREEK[target]} = (${V.num(B)}² + ${V.num(C)}² − ${V.num(A)}²) / (2 · ${V.num(B)} · ${V.num(C)}) = ${V.ratio(cos)}, ${GREEK[target]} = ${V.deg(Math.acos(Math.max(-1, Math.min(1, cos))))}`;
    }
    return why(L('Warum arccos?', 'Why arccos?'), [
      L(`Sind alle drei Seiten bekannt (SSS), stellt man den Kosinussatz nach dem Winkel um: cos ${GREEK[target]} = (${p}² + ${q}² − ${opposite}²) / (2·${p}·${q}). Die Seite gegenüber dem gesuchten Winkel kommt mit Minus.`,
        `If all three sides are known (SSS), you solve the cosine rule for the angle: cos ${GREEK[target]} = (${p}² + ${q}² − ${opposite}²) / (2·${p}·${q}). The side opposite the angle you want gets the minus sign.`),
      here(line),
      L('Der Kosinus ist zwischen 0° und 180° eindeutig: Anders als beim Sinus gibt es keine zweite Lösung, und ein negativer Kosinus zeigt sofort einen stumpfen Winkel an.',
        'The cosine is unique between 0° and 180°: unlike the sine there is no second solution, and a negative cosine immediately shows an obtuse angle.'),
    ]);
  },

  pythagoras(item, x, V, c) {
    const [, target, p, q] = c.m;
    const P1 = V.get(p);
    const Q1 = V.get(q);
    let line = V.list([p, q]);
    if (P1 !== null && Q1 !== null) {
      const value = target === 'c' ? Math.sqrt(P1 * P1 + Q1 * Q1) : Math.sqrt(Math.max(0, P1 * P1 - Q1 * Q1));
      line = `${target} = √(${V.num(P1)}² ${target === 'c' ? '+' : '−'} ${V.num(Q1)}²) = ${V.num(value)}`;
    }
    return why(L('Warum Pythagoras?', 'Why Pythagoras?'), [
      L('Im rechtwinkligen Dreieck (γ = 90°) gilt c² = a² + b²: Das Quadrat über der Hypotenuse c – sie liegt dem rechten Winkel gegenüber und ist die längste Seite – ist so gross wie die beiden Kathetenquadrate zusammen.',
        'In a right triangle (γ = 90°) c² = a² + b²: the square on the hypotenuse c – opposite the right angle and the longest side – equals the two squares on the legs together.'),
      here(line),
      mistake('bei einer gesuchten Kathete addieren statt subtrahieren: Die Kathete ist immer kürzer als die Hypotenuse, also b = √(c² − a²).',
        'adding instead of subtracting when a leg is wanted: a leg is always shorter than the hypotenuse, so b = √(c² − a²).'),
    ]);
  },

  rightSide(item, x, V, c) {
    const [, target, base, fn, angle] = c.m;
    const B = V.get(base);
    const w = V.get(angle);
    const f = { sin: Math.sin, cos: Math.cos, tan: Math.tan }[fn];
    const line = B !== null && w !== null ? `${target} = ${V.num(B)} · ${fn} ${V.deg(w)} = ${V.num(B * f(w))}` : V.list([base, angle]);
    return rightTrigBox(line);
  },

  rightHyp(item, x, V, c) {
    const [, leg, fn, angle] = c.m;
    const B = V.get(leg);
    const w = V.get(angle);
    const f = { sin: Math.sin, cos: Math.cos }[fn];
    const line = B !== null && w !== null ? `c = ${V.num(B)} / ${fn} ${V.deg(w)} = ${V.num(B / f(w))}` : V.list([leg, angle]);
    return rightTrigBox(line);
  },

  rightAsin(item, x, V, c) {
    const [, angle, leg] = c.m;
    const A = V.get(leg);
    const C = V.get('c');
    const line = A !== null && C !== null ? `sin ${GREEK[angle]} = ${leg} / c = ${V.num(A)} / ${V.num(C)} = ${V.ratio(A / C)}, ${GREEK[angle]} = ${V.deg(Math.asin(Math.min(1, A / C)))}` : V.list([leg, 'c']);
    return rightTrigBox(line, L('Im rechtwinkligen Dreieck sind beide übrigen Winkel spitz – hier ist der Wert von arcsin eindeutig.',
      'In a right triangle both other angles are acute – here the arcsin value is unique.'));
  },

  thales(item, x, V) {
    const R = V.get('circumradius');
    return why(L('Warum c = 2R?', 'Why c = 2R?'), [
      L('Thaleskreis: Im rechtwinkligen Dreieck liegt der Mittelpunkt des Umkreises genau in der Mitte der Hypotenuse. Die Hypotenuse ist also ein Durchmesser des Umkreises.',
        'Thales’ circle: in a right triangle the centre of the circumcircle lies exactly at the midpoint of the hypotenuse, so the hypotenuse is a diameter of the circumcircle.'),
      here(R !== null ? `c = 2 · ${V.num(R)} = ${V.num(2 * R)}` : V.list(['circumradius'])),
    ]);
  },

  circumSide(item, x, V, c) {
    const [, side, angle] = c.m;
    const R = V.get('circumradius');
    const w = V.get(angle);
    const line = R !== null && w !== null ? `2R = ${V.num(2 * R)}, ${side} = ${V.num(2 * R)} · sin ${V.deg(w)} = ${V.num(2 * R * Math.sin(w))}` : V.list(['circumradius', angle]);
    return why(L('Was hat der Umkreis mit dem Sinussatz zu tun?', 'What does the circumcircle have to do with the sine rule?'), [
      L('Der Sinussatz lässt sich erweitern: a / sin α = b / sin β = c / sin γ = 2R, wobei R der Umkreisradius ist. Darum ist jede Seite das 2R-fache des Sinus ihres Gegenwinkels: a = 2R · sin α.',
        'The sine rule can be extended: a / sin α = b / sin β = c / sin γ = 2R, where R is the circumradius. So every side is 2R times the sine of its opposite angle: a = 2R · sin α.'),
      here(line),
      CALC_MODE(),
    ]);
  },

  circumAngle(item, x, V, c) {
    const [, angle, side] = c.m;
    const S = V.get(side);
    const R = V.get('circumradius');
    const t = GREEK[angle];
    // Winkel und Seite des Schritts; arcsin gibt den spitzen Wert, im stumpfen Zweig steht 180° − … dahinter (wie bei
    // der Höhen-Box)
    let line = V.list([side, 'circumradius']);
    let acute = null;
    if (S !== null && R !== null) {
      acute = Math.asin(Math.min(1, S / (2 * R)));
      line = `sin ${t} = ${V.num(S)} / (2 · ${V.num(R)}) = ${V.ratio(S / (2 * R))}, ${t} = arcsin(${V.ratio(S / (2 * R))}) = ${V.deg(acute)}`
        + (chosenObtuse(V, angle, acute) ? `, ${L('stumpf', 'obtuse')}: ${t} = 180° − ${V.deg(acute)} = ${V.deg(Math.PI - acute)}` : '');
    }
    return why(L(`Warum sin ${t} = ${side} / 2R?`, `Why sin ${t} = ${side} / 2R?`), [
      L(`Aus dem erweiterten Sinussatz ${side} / sin ${t} = 2R folgt sin ${t} = ${side} / 2R. Jede Seite ist eine Sehne des Umkreises, darum gilt immer ${side} ≤ 2R.`,
        `The extended sine rule ${side} / sin ${t} = 2R gives sin ${t} = ${side} / 2R. Every side is a chord of the circumcircle, so ${side} ≤ 2R always holds.`),
      here(line),
      asinNote(V, angle, acute, x),
    ]);
  },

  heightFromArea(item, x, V) {
    const m = P.heightFromArea.exec(String(item.symbolicFormula ?? '').trim()) || /zu ([abc])/.exec(plainTitle(item.title));
    const side = m ? m[1] : 'a';
    const F = V.get('area');
    const S = V.get(side);
    const h = F !== null && S !== null ? 2 * F / S : V.get(HEIGHT_OF[side]);
    // Kontrolle über Seite · sin (rechtwinkliges Teildreieck)
    const [p, q] = ['a', 'b', 'c'].filter((s) => s !== side);
    const P1 = V.get(p);
    const angleQ = V.get(ANGLE_OF[q]);
    const control = P1 !== null && angleQ !== null
      ? L(`Ohne Fläche geht es auch mit einer Seite und einem Winkel: h<sub>${side}</sub> = ${p} · sin ${GREEK[ANGLE_OF[q]]} = ${V.num(P1)} · sin ${V.deg(angleQ)} = ${V.num(P1 * Math.sin(angleQ))}.`,
        `Without the area it also works with a side and an angle: h<sub>${side}</sub> = ${p} · sin ${GREEK[ANGLE_OF[q]]} = ${V.num(P1)} · sin ${V.deg(angleQ)} = ${V.num(P1 * Math.sin(angleQ))}.`)
      : L('Ohne Fläche geht es auch mit einer Seite und einem Winkel, z. B. h<sub>a</sub> = b · sin γ (die Höhe ist Gegenkathete im rechtwinkligen Teildreieck).',
        'Without the area it also works with a side and an angle, e.g. h<sub>a</sub> = b · sin γ (the height is the opposite leg in the right sub-triangle).');
    return why(L('Warum h = 2F / Seite?', 'Why h = 2F / side?'), [
      L(`Die Fläche ist halbe Grundseite mal Höhe: F = ${side} · h<sub>${side}</sub> / 2. Nach der Höhe umgestellt: h<sub>${side}</sub> = 2F / ${side}. Die Höhe steht senkrecht auf der Seite ${side} (oder ihrer Verlängerung) und geht durch die gegenüberliegende Ecke.`,
        `The area is half the base times the height: F = ${side} · h<sub>${side}</sub> / 2. Solved for the height: h<sub>${side}</sub> = 2F / ${side}. The height is perpendicular to side ${side} (or its extension) and passes through the opposite vertex.`),
      here(F !== null && S !== null ? `h<sub>${side}</sub> = 2 · ${V.num(F)} / ${V.num(S)} = ${V.num(h)}` : V.list(['area', side])),
      control,
      mistake('das „/2“ der Flächenformel vergessen – dann ist die Höhe nur halb so gross.', 'forgetting the “/2” of the area formula – then the height comes out half as big.'),
    ]);
  },

  sideFromHeight(item, x, V, c) {
    const m = c.m || P.sideFromHeight.exec(String(item.symbolicFormula ?? '').trim()) || [];
    const side = m[1] || 'a';
    const F = V.get('area');
    const h = V.get(HEIGHT_OF[side]);
    return why(L('Warum Seite = 2F / h?', 'Why side = 2F / h?'), [
      L(`Aus F = ${side} · h<sub>${side}</sub> / 2 folgt umgestellt ${side} = 2F / h<sub>${side}</sub>: Seite und zugehörige Höhe gehören immer zusammen.`,
        `From F = ${side} · h<sub>${side}</sub> / 2 it follows that ${side} = 2F / h<sub>${side}</sub>: a side and its own height always belong together.`),
      here(F !== null && h !== null ? `${side} = 2 · ${V.num(F)} / ${V.num(h)} = ${V.num(2 * F / h)}` : V.list(['area', HEIGHT_OF[side]])),
      mistake('eine Höhe mit der falschen Seite kombinieren – h<sub>a</sub> gehört nur zu a.', 'combining a height with the wrong side – h<sub>a</sub> belongs to a only.'),
    ]);
  },

  areaFromHeight(item, x, V) {
    const m = P.areaFromHeight.exec(String(item.symbolicFormula ?? '').trim()) || /Seite ([abc])/.exec(plainTitle(item.title));
    const side = m ? m[1] : 'a';
    const S = V.get(side);
    const h = V.get(HEIGHT_OF[side]);
    return why(L('Warum F = Seite · Höhe / 2?', 'Why F = side · height / 2?'), [
      L('Ein Dreieck ist die Hälfte eines Parallelogramms mit gleicher Grundseite und Höhe. Darum ist F = Grundseite · Höhe / 2 – mit jeder Seite und ihrer eigenen Höhe.',
        'A triangle is half a parallelogram with the same base and height. So F = base · height / 2 – with any side and its own height.'),
      here(S !== null && h !== null ? `F = ${V.num(S)} · ${V.num(h)} / 2 = ${V.num(S * h / 2)}` : V.list([side, HEIGHT_OF[side]])),
    ]);
  },

  legFromArea(item, x, V, c) {
    const [, target, other] = c.m;
    const F = V.get('area');
    const O = V.get(other);
    return why(L('Warum a = 2F / b?', 'Why a = 2F / b?'), [
      L('Im rechtwinkligen Dreieck stehen die Katheten senkrecht aufeinander: Jede ist die Höhe zur anderen. Darum ist F = a · b / 2 und eine Kathete folgt aus der Fläche und der anderen.',
        'In a right triangle the legs are perpendicular: each is the height to the other. So F = a · b / 2, and one leg follows from the area and the other leg.'),
      here(F !== null && O !== null ? `${target} = 2 · ${V.num(F)} / ${V.num(O)} = ${V.num(2 * F / O)}` : V.list(['area', other])),
    ]);
  },

  heightSide(item, x, V, c) {
    const [, target, heightSide, angle] = c.m;
    const h = V.get(HEIGHT_OF[heightSide]);
    const w = V.get(angle);
    return heightTrigBox(V, heightSide, angle, target,
      h !== null && w !== null ? `${target} = ${V.num(h)} / sin ${V.deg(w)} = ${V.num(h / Math.sin(w))}` : V.list([HEIGHT_OF[heightSide], angle]), false);
  },

  heightAngle(item, x, V, c) {
    const [, angle, heightSide, side] = c.m;
    const h = V.get(HEIGHT_OF[heightSide]);
    const S = V.get(side);
    if (h === null || S === null) return heightTrigBox(V, heightSide, angle, side, V.list([HEIGHT_OF[heightSide], side]), asinNote(V, angle, null, x));
    const acute = Math.asin(Math.min(1, h / S));
    const obtuse = chosenObtuse(V, angle, acute);
    const t = GREEK[angle];
    const line = `sin ${t} = ${V.num(h)} / ${V.num(S)} = ${V.ratio(h / S)}, ${t} = arcsin(${V.ratio(h / S)}) = ${V.deg(acute)}`
      + (obtuse ? `, ${L('stumpf', 'obtuse')}: ${t} = 180° − ${V.deg(acute)} = ${V.deg(Math.PI - acute)}` : '');
    return heightTrigBox(V, heightSide, angle, side, line, asinNote(V, angle, acute, x));
  },

  areaAngle(item, x, V, c) {
    const [, angle, p, q] = c.m;
    const F = V.get('area');
    const A = V.get(p);
    const B = V.get(q);
    const t = GREEK[angle];
    let line = V.list(['area', p, q]);
    if (F !== null && A !== null && B !== null) {
      // immer der Wert von arcsin (spitz, wie im Schritt); rechnet diese Lösung mit dem stumpfen Winkel, steht das dahinter
      const ratio = 2 * F / (A * B);
      const acute = Math.asin(Math.min(1, ratio));
      const current = V.get(angle);
      line = `sin ${t} = 2 · ${V.num(F)} / (${V.num(A)} · ${V.num(B)}) = ${V.ratio(ratio)}, ${t} = arcsin(${V.ratio(ratio)}) = ${V.deg(acute)}`;
      if (current !== null && current > Math.PI / 2 && Math.abs(current - acute) > relativeTolerance(Math.PI)) {
        line += L(`; diese Lösung rechnet mit ${t}₂ = 180° − ${V.deg(acute)} = ${V.deg(Math.PI - acute)}`,
          `; this solution uses ${t}₂ = 180° − ${V.deg(acute)} = ${V.deg(Math.PI - acute)}`);
      }
    }
    return why(L('Warum sin = 2F / (Seite · Seite)?', 'Why sin = 2F / (side · side)?'), [
      L(`Aus der Flächenformel F = ½ · ${p} · ${q} · sin ${GREEK[angle]} folgt sin ${GREEK[angle]} = 2F / (${p} · ${q}).`,
        `The area formula F = ½ · ${p} · ${q} · sin ${GREEK[angle]} gives sin ${GREEK[angle]} = 2F / (${p} · ${q}).`),
      here(line),
      L(`Achtung: Auch 180° − ${GREEK[angle]} hat diesen Sinus – ein spitzes und ein stumpfes Dreieck mit diesen zwei Seiten haben dieselbe Fläche.`,
        `Careful: 180° − ${GREEK[angle]} has the same sine – an acute and an obtuse triangle with these two sides have the same area.`),
    ]);
  },

  areaSas(item, x, V) {
    const b = V.get('b');
    const c = V.get('c');
    const alpha = V.get('alpha');
    return why(L('Warum ½ · b · c · sin α?', 'Why ½ · b · c · sin α?'), [
      L('Grundformel: F = ½ · Grundseite · Höhe. Nimmt man c als Grundseite, ist die Höhe darauf h<sub>c</sub> = b · sin α (Gegenkathete im rechtwinkligen Teildreieck). So wird F = ½ · b · c · sin α – zwei Seiten und der eingeschlossene Winkel genügen.',
        'Basic formula: F = ½ · base · height. With c as the base, the height on it is h<sub>c</sub> = b · sin α (opposite leg in the right sub-triangle). So F = ½ · b · c · sin α – two sides and the included angle are enough.'),
      here(b !== null && c !== null && alpha !== null ? `F = ½ · ${V.num(b)} · ${V.num(c)} · sin ${V.deg(alpha)} = ${V.num(0.5 * b * c * Math.sin(alpha))}` : V.list(['b', 'c', 'alpha'])),
      CALC_MODE(),
    ]);
  },

  heron(item, x, V) {
    const a = V.get('a');
    const b = V.get('b');
    const c = V.get('c');
    let line = V.list(['a', 'b', 'c']);
    if (a !== null && b !== null && c !== null) {
      const s = (a + b + c) / 2;
      const product = s * (s - a) * (s - b) * (s - c);
      line = `s = (${V.num(a)} + ${V.num(b)} + ${V.num(c)}) / 2 = ${V.num(s)}, F = √(${V.num(s)} · ${V.num(s - a)} · ${V.num(s - b)} · ${V.num(s - c)}) = ${V.num(Math.sqrt(Math.max(0, product)))}`;
    }
    return why(L('Was rechnet die Heron-Formel?', 'What does Heron’s formula do?'), [
      L('Mit Heron braucht man für die Fläche nur die drei Seiten, keinen Winkel und keine Höhe: zuerst den Halbumfang s = (a + b + c) / 2, dann F = √(s(s − a)(s − b)(s − c)).',
        'With Heron’s formula the area needs only the three sides, no angle and no height: first the semiperimeter s = (a + b + c) / 2, then F = √(s(s − a)(s − b)(s − c)).'),
      here(line),
      check('Ist einer der Faktoren s − a, s − b oder s − c null oder negativ, verletzen die Seiten die Dreiecksungleichung – dann gibt es kein Dreieck.',
        'if one of the factors s − a, s − b or s − c is zero or negative, the sides violate the triangle inequality – then there is no triangle.'),
    ]);
  },

  perimeter(item, x, V) {
    const a = V.get('a');
    const b = V.get('b');
    const c = V.get('c');
    const U = V.get('perimeter');
    const s = V.get('semiperimeter');
    let line = '';
    const half = /^s=/.test(String(item.symbolicFormula ?? '').trim());
    if (half && U !== null) line = `s = ${V.num(U)} / 2 = ${V.num(U / 2)}`;
    else if (a !== null && b !== null && c !== null) line = `U = ${V.num(a)} + ${V.num(b)} + ${V.num(c)} = ${V.num(a + b + c)}, s = ${V.num((a + b + c) / 2)}`;
    else if (U !== null) line = `U = ${V.num(U)}, s = U / 2 = ${V.num(U / 2)}`;
    else if (s !== null) line = `s = ${V.num(s)}, U = 2s = ${V.num(2 * s)}`;
    if (half) {
      return why(L('Wozu der Halbumfang?', 'Why the semiperimeter?'), [
        L('Der Halbumfang ist der halbe Umfang: s = U / 2 = (a + b + c) / 2. Er kommt in mehreren Formeln vor: in der Heron-Formel F = √(s(s − a)(s − b)(s − c)) und beim Inkreis F = r · s.',
          'The semiperimeter is half the perimeter: s = U / 2 = (a + b + c) / 2. It appears in several formulas: in Heron’s formula F = √(s(s − a)(s − b)(s − c)) and for the incircle F = r · s.'),
        here(line) || here(V.list(['perimeter', 'semiperimeter'])),
      ]);
    }
    return why(L('Wozu Umfang und Halbumfang?', 'Why perimeter and semiperimeter?'), [
      L('Der Umfang ist die Summe der drei Seiten: U = a + b + c. Der halbe Umfang s = U / 2 kommt in vielen Formeln vor: in der Heron-Formel und beim Inkreis (F = r · s).',
        'The perimeter is the sum of the three sides: U = a + b + c. Half of it, the semiperimeter s = U / 2, appears in many formulas: in Heron’s formula and for the incircle (F = r · s).'),
      here(line) || here(V.list(['perimeter', 'semiperimeter'])),
    ]);
  },

  perimeterSide(item, x, V, c) {
    const symbolic = String(item.symbolicFormula ?? '').trim();
    const target = (/^([abc])=/.exec(symbolic) || /(?:Seite|Kathete) ([abc])/.exec(plainTitle(item.title)) || [])[1] || 'c';
    const others = ['a', 'b', 'c'].filter((s) => s !== target);
    const U = V.get('perimeter');
    const p = V.get(others[0]);
    const q = V.get(others[1]);
    const simple = /^[abc]=U-[abc]-[abc]$/.test(symbolic) || /^[abc]=U-\(/.test(symbolic) || !symbolic;
    if (simple) {
      const line = U !== null && p !== null && q !== null ? `${target} = ${V.num(U)} − ${V.num(p)} − ${V.num(q)} = ${V.num(U - p - q)}` : V.list(['perimeter', ...others]);
      return why(L('Warum Umfang minus die anderen Seiten?', 'Why perimeter minus the other sides?'), [
        L('Der Umfang ist a + b + c. Sind der Umfang und zwei Seiten bekannt, bleibt für die dritte Seite genau der Rest.',
          'The perimeter is a + b + c. If the perimeter and two sides are known, exactly the rest is left for the third side.'),
        here(line),
        check(`Die Seite muss kürzer sein als die beiden anderen zusammen (${target} < ${others[0]} + ${others[1]}), sonst schliesst sich das Dreieck nicht.`,
          `the side must be shorter than the other two together (${target} < ${others[0]} + ${others[1]}), otherwise the triangle does not close.`),
      ]);
    }
    return why(L('Wie helfen Umfang und Winkel zusammen?', 'How do perimeter and angle work together?'), [
      L('Hier sind zwei Seiten unbekannt. Der Umfang liefert ihre Summe (x + y = U − bekannte Seite), der Kosinussatz mit dem gegebenen Winkel eine zweite Gleichung. Setzt man die Summe in den Kosinussatz ein, bleibt eine Gleichung mit nur einer Unbekannten.',
        'Two sides are unknown here. The perimeter gives their sum (x + y = U − known side), the cosine rule with the given angle a second equation. Substituting the sum into the cosine rule leaves an equation with one unknown.'),
      here(V.list(['perimeter', ...others, target, 'alpha', 'beta', 'gamma'].filter((key, i, all) => all.indexOf(key) === i))),
    ]);
  },

  rightPerimeterLeg(item, x, V) {
    const a = V.get('a') !== null && has(item.title, 'Kathete a') ? V.get('a') : V.get('b');
    const leg = has(item.title, 'Kathete a') ? 'a' : 'b';
    const other = leg === 'a' ? 'b' : 'a';
    const U = V.get('perimeter');
    let line = V.list(['perimeter', leg]);
    if (U !== null && a !== null) {
      const sum = U - a;
      line = `${other} + c = ${V.num(U)} − ${V.num(a)} = ${V.num(sum)}, c − ${other} = ${V.num(a)}² / ${V.num(sum)} = ${V.num(a * a / sum)}, c = ${V.num((sum + a * a / sum) / 2)}`;
    }
    return why(L('Wie kommt man ohne Winkel auf die Hypotenuse?', 'How do you get the hypotenuse without an angle?'), [
      L(`Der Umfang liefert die Summe ${other} + c = U − ${leg}. Pythagoras umgestellt gibt c² − ${other}² = ${leg}², also (c − ${other})(c + ${other}) = ${leg}² und damit die Differenz c − ${other}. Aus Summe und Differenz folgt c.`,
        `The perimeter gives the sum ${other} + c = U − ${leg}. Pythagoras rearranged gives c² − ${other}² = ${leg}², i.e. (c − ${other})(c + ${other}) = ${leg}², which gives the difference c − ${other}. Sum and difference give c.`),
      here(line),
    ]);
  },

  sumProduct(item, x, V) {
    const sub = String(item.substitutedFormula ?? '');
    // Wert am Ende der Teile „S=…“ und „P=…“ (der Rechenkern setzt die Herleitung davor: S=\text{20}-\text{5}=\text{15})
    const S = /(?:^|,\\quad )S(?:=|\\approx )(?:[^,]*?(?:=|\\approx ))?\\text\{([^{}]+)\}(?=,|$)/.exec(sub);
    const Pm = /(?:^|,\\quad )P(?:=|\\approx )(?:[^,]*?(?:=|\\approx ))?\\text\{([^{}]+)\}(?=,|$)/.exec(sub);
    const target = (/^([abc])=/.exec(String(item.symbolicFormula ?? '').trim()) || [])[1];
    const result = target ? V.eq(target) : '';
    const title = plainTitle(item.title);
    // Die Herleitung von S und P mit Zahlen steht in der Formel darüber (Rechenkern); hier die Begründung und die Werte
    // Rechtwinklig mit der Fläche: P = a · b = 2F, darum steht in der Formel S² − 8F statt S² − 4P
    const withArea = /S\^2-8F/.test(String(item.symbolicFormula ?? ''));
    const Fm = /(?:^|,\\quad )F(?:=|\\approx )\\text\{([^{}]+)\}(?=,|$)/.exec(sub);
    const parts = [];
    if (S) parts.push(`S = ${S[1]}`);
    if (Pm) parts.push(`P = ${Pm[1]}`);
    if (withArea && Fm) parts.push(`F = ${Fm[1]}`);
    if (result) parts.push(result);
    const source = sumProductSource(title);
    return why(L('Zwei Seiten aus Summe und Produkt?', 'Two sides from their sum and product?'), [
      L('Hier sind zwei Seiten unbekannt, aber ihre Summe S und ihr Produkt P lassen sich aus den Angaben berechnen (z. B. Summe aus dem Umfang, Produkt aus der Fläche). Zwei Zahlen mit Summe S und Produkt P sind die Lösungen von x² − S·x + P = 0, also x = (S ± √(S² − 4P)) / 2.',
        'Two sides are unknown here, but their sum S and their product P follow from the data (e.g. the sum from the perimeter, the product from the area). Two numbers with sum S and product P are the solutions of x² − S·x + P = 0, i.e. x = (S ± √(S² − 4P)) / 2.'),
      withArea ? L('Im rechtwinkligen Dreieck ist das Produkt der Katheten P = a · b = 2F (die Fläche ist F = a · b / 2), darum S² − 4P = S² − 8F.',
        'In a right triangle the product of the legs is P = a · b = 2F (the area is F = a · b / 2), so S² − 4P = S² − 8F.') : '',
      source,
      here(parts.join(', ')) || here(V.list(['a', 'b', 'c'])),
      withArea ? check('S² − 8F darf nicht negativ sein, sonst gibt es keine solchen Katheten. Das Plus gibt die längere, das Minus die kürzere der beiden Katheten.',
        'S² − 8F must not be negative, otherwise no such legs exist. The plus sign gives the longer, the minus sign the shorter of the two legs.')
        : check('S² − 4P darf nicht negativ sein, sonst gibt es keine solchen Seiten. Das Plus gibt die längere, das Minus die kürzere der beiden Seiten.',
          'S² − 4P must not be negative, otherwise no such sides exist. The plus sign gives the longer, the minus sign the shorter of the two sides.'),
    ]);
  },

  rightAreaPerimeter(item, x, V) {
    const U = V.get('perimeter');
    const F = V.get('area');
    let line = V.list(['area', 'perimeter']);
    if (U !== null && F !== null) line = `s = ${V.num(U / 2)}, r = F / s = ${V.num(F / (U / 2))}, c = s − r = ${V.num(U / 2 - F / (U / 2))}`;
    return why(L('Warum c = s − r?', 'Why c = s − r?'), [
      L('Im rechtwinkligen Dreieck gilt für den Inkreis r = (a + b − c) / 2. Mit a + b = U − c wird daraus c = U/2 − r = s − r, und r = F / s kennt man aus Fläche und Umfang.',
        'In a right triangle the incircle satisfies r = (a + b − c) / 2. With a + b = U − c this becomes c = U/2 − r = s − r, and r = F / s follows from area and perimeter.'),
      here(line),
    ]);
  },

  rightInradius(item, x, V) {
    return why(L('Was gilt für den Inkreis im rechtwinkligen Dreieck?', 'What holds for the incircle of a right triangle?'), [
      L('Im rechtwinkligen Dreieck berührt der Inkreis die Katheten so, dass r = (a + b − c) / 2 gilt. Zusammen mit Pythagoras (bzw. sin und cos des Winkels) lassen sich daraus die fehlenden Seiten bestimmen.',
        'In a right triangle the incircle touches the legs so that r = (a + b − c) / 2. Together with Pythagoras (or sin and cos of the angle) this gives the missing sides.'),
      here(V.list(['inradius', 'a', 'b', 'c', 'alpha'])),
    ]);
  },

  scale(item, x, V) {
    const title = plainTitle(item.title);
    let how = '';
    let measure = 'perimeter';
    if (has(title, 'Inkreisradius')) {
      measure = 'inradius';
      how = L('Mit dem Inkreisradius: Aus F = r · s folgt m = r · (sin α + sin β + sin γ) / (sin α · sin β · sin γ).',
        'With the inradius: F = r · s gives m = r · (sin α + sin β + sin γ) / (sin α · sin β · sin γ).');
    } else if (has(title, 'Fläche')) {
      measure = 'area';
      how = L('Mit der Fläche: F = ½ · m² · sin α · sin β · sin γ, also m = √(2F / (sin α · sin β · sin γ)). Die Fläche wächst mit dem Quadrat des Massstabs – darum die Wurzel.',
        'With the area: F = ½ · m² · sin α · sin β · sin γ, so m = √(2F / (sin α · sin β · sin γ)). The area grows with the square of the scale – hence the square root.');
    } else if (has(title, 'Halbumfang')) {
      measure = 'semiperimeter';
      how = L('Mit dem Halbumfang: 2s = m · (sin α + sin β + sin γ), also m = 2s / (sin α + sin β + sin γ).',
        'With the semiperimeter: 2s = m · (sin α + sin β + sin γ), so m = 2s / (sin α + sin β + sin γ).');
    } else {
      how = L('Mit dem Umfang: U = m · (sin α + sin β + sin γ), also m = U / (sin α + sin β + sin γ).',
        'With the perimeter: U = m · (sin α + sin β + sin γ), so m = U / (sin α + sin β + sin γ).');
    }
    if (x.right || has(title, 'Hypotenuse') || has(title, 'Kathete')) {
      how += ` ${L('Im rechtwinkligen Dreieck ist m = c (die Hypotenuse), denn sin γ = 1: a = c · sin α, b = c · cos α.', 'In a right triangle m = c (the hypotenuse), because sin γ = 1: a = c · sin α, b = c · cos α.')}`;
    }
    // Steht der Massstab mit Zahlen schon in der Formel des Rechenkerns (m=…=\text{8.01},\quad a=…), nennt die Box nur
    // noch m und die Seite; sonst (rechtwinklige Hypotenuse) rechnet scaleLine die Zeile selbst.
    const coreScale = /^m=.*?(?:=|\\approx )\\text\{([^{}]+)\},\\quad /.exec(String(item.substitutedFormula ?? '').trim());
    const target = (/(?:Seite|Kathete|Hypotenuse) ([abc])/.exec(title) || [])[1];
    const line = coreScale ? [`m = ${coreScale[1]}`, target ? V.eq(target) : ''].filter(Boolean).join(', ') : scaleLine(title, measure, V);
    return why(L('Warum reichen Winkel und eine Grösse?', 'Why are angles plus one measure enough?'), [
      L('Die Winkel legen die Form fest, aber nicht die Grösse: Alle Dreiecke mit diesen Winkeln sind ähnlich, ihre Seiten verhalten sich wie sin α : sin β : sin γ. Eine einzige Grösse bestimmt den Massstab m, dann ist a = m · sin α, b = m · sin β, c = m · sin γ.',
        'The angles fix the shape, but not the size: all triangles with these angles are similar, their sides are in the ratio sin α : sin β : sin γ. A single measure fixes the scale m, then a = m · sin α, b = m · sin β, c = m · sin γ.'),
      how,
      here(line),
    ]);
  },

  threeHeights(item, x, V) {
    const ha = V.get('heightA');
    const hb = V.get('heightB');
    const hc = V.get('heightC');
    const F = V.get('area');
    const parts = [];
    const side = (/Seite ([abc])/.exec(plainTitle(item.title)) || [])[1] || 'a';
    const h = V.get(HEIGHT_OF[side]);
    if (ha !== null && hb !== null && hc !== null) parts.push(`1/h<sub>a</sub> : 1/h<sub>b</sub> : 1/h<sub>c</sub> = ${V.ratio(1 / ha)} : ${V.ratio(1 / hb)} : ${V.ratio(1 / hc)}`);
    if (F !== null && h !== null) parts.push(`F = ${V.num(F)}, ${side} = 2 · ${V.num(F)} / ${V.num(h)} = ${V.num(2 * F / h)}`);
    return why(L('Wie kommt man von drei Höhen auf die Seiten?', 'How do three heights give the sides?'), [
      L('Für jede Seite gilt 2F = a · h<sub>a</sub> = b · h<sub>b</sub> = c · h<sub>c</sub>. Die Seiten verhalten sich darum wie die Kehrwerte der Höhen: a : b : c = 1/h<sub>a</sub> : 1/h<sub>b</sub> : 1/h<sub>c</sub>. Je kürzer die Höhe, desto länger die Seite.',
        'For every side 2F = a · h<sub>a</sub> = b · h<sub>b</sub> = c · h<sub>c</sub>. So the sides are in the ratio of the reciprocal heights: a : b : c = 1/h<sub>a</sub> : 1/h<sub>b</sub> : 1/h<sub>c</sub>. The shorter the height, the longer the side.'),
      L('Mit diesem Verhältnis baut man ein Hilfsdreieck, berechnet seine Fläche mit Heron und skaliert es dann so, dass a · h<sub>a</sub> = 2F stimmt.',
        'With this ratio you build a helper triangle, compute its area with Heron’s formula and then scale it so that a · h<sub>a</sub> = 2F holds.'),
      here(parts.join('; ')) || here(V.list(['heightA', 'heightB', 'heightC'])),
    ]);
  },

  inradius(item, x, V) {
    const F = V.get('area');
    const s = V.get('semiperimeter') ?? (V.get('perimeter') !== null ? V.get('perimeter') / 2 : null);
    const r = V.get('inradius');
    const symbolic = String(item.symbolicFormula ?? '');
    let line = V.list(['area', 'semiperimeter', 'inradius']);
    if (/^F=r/.test(symbolic) && r !== null && s !== null) line = `F = ${V.num(r)} · ${V.num(s)} = ${V.num(r * s)}`;
    else if (/^s=\\frac\{F\}\{r\}/.test(symbolic) && F !== null && r !== null) line = `s = ${V.num(F)} / ${V.num(r)} = ${V.num(F / r)}`;
    else if (/^U=2/.test(symbolic) && F !== null && r !== null) line = `U = 2 · ${V.num(F)} / ${V.num(r)} = ${V.num(2 * F / r)}`;
    else if (F !== null && s !== null) line = `r = ${V.num(F)} / ${V.num(s)} = ${V.num(F / s)}`;
    return why(L('Warum F = r · s?', 'Why F = r · s?'), [
      INCIRCLE_DEF(),
      L('Verbindet man den Inkreismittelpunkt mit den Ecken, zerfällt das Dreieck in drei Teildreiecke mit den Grundseiten a, b, c und der gemeinsamen Höhe r: F = ½·r·a + ½·r·b + ½·r·c = r · s. Daraus r = F / s.',
        'Joining the incentre to the vertices splits the triangle into three parts with bases a, b, c and the common height r: F = ½·r·a + ½·r·b + ½·r·c = r · s. Hence r = F / s.'),
      here(line),
    ]);
  },

  circumradius(item, x, V) {
    const a = V.get('a');
    const alpha = V.get('alpha');
    const right = x.right || (V.get('gamma') !== null && Math.abs(V.get('gamma') - Math.PI / 2) < 1e-9);
    return why(L('Warum R = a / (2 sin α)?', 'Why R = a / (2 sin α)?'), [
      CIRCUMCIRCLE_DEF(),
      L('Nach dem erweiterten Sinussatz ist a / sin α = 2R, also R = a / (2 sin α) – mit jedem Paar aus Seite und Gegenwinkel gleich.',
        'By the extended sine rule a / sin α = 2R, so R = a / (2 sin α) – the same with every pair of side and opposite angle.'),
      here(a !== null && alpha !== null ? `R = ${V.num(a)} / (2 · sin ${V.deg(alpha)}) = ${V.num(a / (2 * Math.sin(alpha)))}` : V.list(['a', 'alpha'])),
      right
        ? L('Im rechtwinkligen Dreieck liegt der Mittelpunkt in der Mitte der Hypotenuse (Thaleskreis): R = c / 2.', 'In a right triangle the centre lies at the midpoint of the hypotenuse (Thales’ circle): R = c / 2.')
        : L('Für jedes Dreieck gilt R ≥ 2r; gleich sind die beiden nur beim gleichseitigen Dreieck.', 'Every triangle has R ≥ 2r; equality holds only for the equilateral triangle.'),
    ]);
  },

  circleRelation(item, x, V) {
    return why(L('Warum zwei Formeln für F?', 'Why two formulas for F?'), [
      L('F = r · s kommt vom Inkreis (drei Teildreiecke mit der Höhe r), F = a·b·c / (4R) vom Umkreis (aus F = ½·b·c·sin α und sin α = a / 2R). Beide müssen dieselbe Fläche ergeben – eine gute Kontrolle.',
        'F = r · s comes from the incircle (three parts with height r), F = a·b·c / (4R) from the circumcircle (from F = ½·b·c·sin α and sin α = a / 2R). Both must give the same area – a good check.'),
      here(V.list(['area', 'inradius', 'semiperimeter', 'circumradius'])),
    ]);
  },

  equilateralRr(item, x, V) {
    const R = V.get('circumradius');
    return why(L('Warum gleichseitig?', 'Why equilateral?'), [
      L('Für jedes Dreieck gilt R ≥ 2r. Gleichheit R = 2r tritt nur beim gleichseitigen Dreieck ein. Dort ist jede Seite a = √3 · R.',
        'Every triangle has R ≥ 2r. Equality R = 2r only occurs for the equilateral triangle, where each side is a = √3 · R.'),
      here(R !== null ? `a = √3 · ${V.num(R)} = ${V.num(Math.sqrt(3) * R)}` : V.list(['inradius', 'circumradius'])),
    ]);
  },

  supplement(item, x, V, c) {
    const angle = c.m ? c.m[1] : 'beta';
    const t = GREEK[angle];
    const second = V.get(angle);
    const fromArea = has(item.title, 'Fläche');
    const others = ['alpha', 'beta', 'gamma'].filter((key) => key !== angle).map((key) => V.get(key)).filter((v) => v !== null);
    const lines = [];
    if (second !== null) lines.push(`${t}₂ = 180° − ${V.deg(Math.PI - second)} = ${V.deg(second)}`);
    if (second !== null && others.length === 2) lines.push(`${L('Winkelsumme', 'angle sum')} ${V.deg(second)} + ${V.deg(others[0])} + ${V.deg(others[1])} = 180°`);
    // Quelle des Sinuswerts: Fläche, Höhe und Seite, Seite und Umkreisradius oder Sinussatz (SSA)
    let source = L(`Der Sinussatz liefert nur sin ${t}.`, `The sine rule only gives sin ${t}.`);
    if (has(item.title, 'Höhe und Seite')) source = L(`Höhe und Seite liefern nur sin ${t} = Höhe / Seite.`, `Height and side only give sin ${t} = height / side.`);
    else if (has(item.title, 'Umkreisradius und Seite')) source = L(`Der erweiterte Sinussatz liefert nur sin ${t} = Seite / 2R.`, `The extended sine rule only gives sin ${t} = side / 2R.`);
    return why(L(`Warum 180° − ${t}?`, `Why 180° − ${t}?`), [
      fromArea
        ? L(`Die Flächenformel liefert nur sin ${t}. Ein Winkel und sein Supplementwinkel 180° − ${t} haben denselben Sinus – ein spitzes und ein stumpfes Dreieck mit diesen Seiten haben dieselbe Fläche.`,
          `The area formula only gives sin ${t}. An angle and its supplement 180° − ${t} have the same sine – an acute and an obtuse triangle with these sides have the same area.`)
        : L(`${source} Ein Winkel und sein Supplementwinkel 180° − ${t} haben denselben Sinus; der Taschenrechner zeigt mit arcsin nur den spitzen. Die zweite Lösung nimmt den stumpfen.`,
          `${source} An angle and its supplement 180° − ${t} have the same sine; arcsin on a pocket calculator only shows the acute one. The second solution takes the obtuse one.`),
      here(lines.join('; ')),
      fromArea
        ? L('Bei zwei Seiten und eingeschlossenem Winkel sind beide Winkel möglich – ausser bei 90°, wo sie zusammenfallen.',
          'With two sides and the included angle, both angles are possible – except at 90°, where they coincide.')
        : L('Gültig ist diese zweite Lösung nur, weil mit ihr noch ein positiver dritter Winkel übrig bleibt.', 'This second solution is only valid because it still leaves a positive third angle.'),
    ]);
  },

  swapLegs(item, x, V) {
    return why(L('Warum gibt es zwei Lösungen?', 'Why are there two solutions?'), [
      L('Die Angaben behandeln die beiden Katheten gleich (z. B. Fläche und Umfang): Sie sagen nicht, welche Kathete a und welche b heisst. Beide Beschriftungen ergeben dasselbe Dreieck, nur gespiegelt – a und b sowie α und β tauschen die Rollen.',
        'The data treat the two legs the same way (e.g. area and perimeter): they do not say which leg is a and which is b. Both labellings give the same triangle, just mirrored – a and b as well as α and β swap roles.'),
      here(V.list(['a', 'b', 'alpha', 'beta'])),
      L('Wer eine eindeutige Beschriftung will, gibt zusätzlich eine Kathete oder einen der Winkel α, β an.', 'For a unique labelling, also enter one leg or one of the angles α, β.'),
    ]);
  },

  areaCircumradius(item, x, V) {
    return why(L('Warum F = a·b·c / (4R)?', 'Why F = a·b·c / (4R)?'), [
      L('Aus F = ½ · b · c · sin α und sin α = a / 2R (erweiterter Sinussatz) folgt F = a·b·c / (4R). Umgestellt liefert das eine Seite aus der Fläche, dem Umkreisradius und den beiden anderen Seiten.',
        'From F = ½ · b · c · sin α and sin α = a / 2R (extended sine rule) it follows that F = a·b·c / (4R). Rearranged, this gives one side from the area, the circumradius and the other two sides.'),
      here(V.list(['area', 'circumradius', 'a', 'b', 'c'])),
    ]);
  },

  numeric(item, x, V) {
    const given = givenList(V);
    const solved = V.solved ? V.list(['a', 'b', 'c']) : '';
    const taken = has(item.title, 'übernommen');
    return why(L('Wann und warum numerisch?', 'When and why numerically?'), [
      L('Für diese Kombination hat die App keinen direkten Formelweg hinterlegt – die Angaben stecken gleichzeitig in mehreren Gleichungen, die sich nicht einfach nacheinander auflösen lassen (z. B. zwei Seiten und der Inkreisradius).',
        'For this combination the app has no direct formula path stored – the data sit in several equations at once that cannot simply be solved one after the other (e.g. two sides and the inradius).'),
      L('Die App sucht darum Seiten a, b, c, bei denen alle Angaben gleichzeitig stimmen: Sie startet mit Schätzwerten und verbessert sie schrittweise, bis die Abweichung E praktisch 0 ist. Von Hand löst man so etwas mit einem Gleichungssystem oder durch geschicktes Probieren.',
        'So the app searches for sides a, b, c for which all data hold at once: it starts with estimates and improves them step by step until the deviation E is practically 0. By hand you would use a system of equations or clever trial and error.'),
      here([given ? `${L('Angaben', 'data')} ${given}` : '', solved ? `${L('gefunden', 'found')} ${solved}` : ''].filter(Boolean).join('; ')),
      taken ? L('Dieser Wert stammt aus der Suche; die folgenden Schritte rechnen mit ihm weiter wie in einer normalen Aufgabe.', 'This value comes from the search; the following steps continue with it as in a normal exercise.') : '',
    ]);
  },

  sideKind(item, x, V) {
    // nur die Seitenart („gleichschenklig“ aus „gleichschenklig, rechtwinklig“); die Winkelart hat ihre eigene Box
    const sidePart = x.solution && x.solution.triangleKind ? String(x.solution.triangleKind).split(',')[0].trim() : '';
    const kind = sidePart ? auto(sidePart) : '';
    return why(L('Wie erkennt man die Seitenart?', 'How do you recognise the side type?'), [
      L('Gleichseitig: alle drei Seiten gleich (dann sind auch alle Winkel 60°). Gleichschenklig: zwei Seiten gleich – die Winkel gegenüber auch. Sonst ungleichseitig.',
        'Equilateral: all three sides equal (then all angles are 60° too). Isosceles: two sides equal – and so are the angles opposite them. Otherwise scalene.'),
      here(`${V.list(['a', 'b', 'c'])}${kind ? ` → ${kind}` : ''}`),
    ]);
  },

  angleKind(item, x, V) {
    const sides = ['a', 'b', 'c'].map((key) => [key, V.get(key)]).filter(([, value]) => value !== null);
    let line = '';
    let largest = null;
    if (sides.length === 3) {
      const [longest, ...rest] = [...sides].sort((p, q) => q[1] - p[1]);
      rest.sort((p, q) => p[0].localeCompare(q[0]));
      largest = ANGLE_OF[longest[0]];
      const sum = rest[0][1] ** 2 + rest[1][1] ** 2;
      line = `${longest[0]}² = ${V.num(longest[1] ** 2)}, ${rest[0][0]}² + ${rest[1][0]}² = ${V.num(sum)}; ${V.eq(largest) || ''}`;
    }
    if (has(item.title, 'Gegenwinkel')) {
      return why(L('Warum entscheidet der grösste Winkel?', 'Why does the largest angle decide?'), [
        L('Weil die Winkelsumme 180° ist, kann ein Dreieck höchstens einen rechten oder stumpfen Winkel haben – und das ist immer der grösste, gegenüber der längsten Seite. Unter 90° → spitzwinklig, genau 90° → rechtwinklig, über 90° → stumpfwinklig.',
          'Since the angles add up to 180°, a triangle can have at most one right or obtuse angle – and that is always the largest one, opposite the longest side. Below 90° → acute, exactly 90° → right-angled, above 90° → obtuse.'),
        here(largest ? V.eq(largest) : V.list(['alpha', 'beta', 'gamma'])),
      ]);
    }
    return why(L('Warum genügt die längste Seite?', 'Why is the longest side enough?'), [
      L('Der grösste Winkel liegt der längsten Seite gegenüber. Vergleicht man ihr Quadrat mit der Summe der beiden anderen Quadrate, zeigt der Kosinussatz die Art: gleich → genau 90° (rechtwinklig), kleiner → alle Winkel spitz (spitzwinklig), grösser → der grösste Winkel ist stumpf (stumpfwinklig).',
        'The largest angle is opposite the longest side. Comparing its square with the sum of the other two squares, the cosine rule shows the type: equal → exactly 90° (right-angled), smaller → all angles acute, larger → the largest angle is obtuse.'),
      here(line) || here(V.list(['alpha', 'beta', 'gamma'])),
    ]);
  },

  complete(item, x, V) {
    return why(L('Was ist hier gegeben?', 'What is given here?'), [
      L('Sind drei Seiten und drei Winkel bekannt, ist das Dreieck vollständig; alle weiteren Grössen folgen aus den Formeln für Fläche, Umfang, Höhen und Kreise.',
        'Once three sides and three angles are known, the triangle is complete; everything else follows from the formulas for area, perimeter, heights and circles.'),
      here(V.list(['a', 'b', 'c', 'alpha', 'beta', 'gamma'])),
    ]);
  },

  triangleInequality(item, x, V) {
    return why(L('Warum ist das kein Dreieck?', 'Why is this not a triangle?'), triangleInequalityParagraphs(V));
  },

  euler(item, x, V) {
    // Direktwerte (Vorschau) vor den Eingaben der letzten Rechnung
    const pick = (key) => (x.values && x.values[key] > 0 ? x.values[key] : V.g[key] > 0 ? V.g[key] : null);
    const r = pick('inradius');
    const R = pick('circumradius');
    let verdict = '';
    if (r && R) {
      if (R < 2 * r * (1 - 1e-9)) verdict = L('R ist kleiner als 2r – so ein Dreieck gibt es nicht.', 'R is smaller than 2r – no such triangle exists.');
      else if (Math.abs(R - 2 * r) <= 2 * r * 1e-9) verdict = L('R = 2r: Das geht nur beim gleichseitigen Dreieck.', 'R = 2r: this is only possible for the equilateral triangle.');
      else verdict = L('R > 2r ist möglich, aber r und R allein legen die Form nicht fest – es passen unendlich viele Dreiecke. Es braucht noch eine Seite, einen Winkel, die Fläche oder den Umfang.',
        'R > 2r is possible, but r and R alone do not fix the shape – infinitely many triangles fit. A side, an angle, the area or the perimeter is still needed.');
    }
    return why(L('Warum R ≥ 2r?', 'Why R ≥ 2r?'), [
      L('Für jedes Dreieck ist der Umkreisradius mindestens doppelt so gross wie der Inkreisradius (Eulersche Ungleichung R ≥ 2r). Gleichheit gilt nur beim gleichseitigen Dreieck.',
        'In every triangle the circumradius is at least twice the inradius (Euler’s inequality R ≥ 2r). Equality holds only for the equilateral triangle.'),
      here(r && R ? `R = ${V.num(R)}, 2r = 2 · ${V.num(r)} = ${V.num(2 * r)}` : ''),
      verdict,
    ]);
  },

  perimeterPair(item, x, V) {
    return why(L('Warum widersprechen sich U und s?', 'Why do U and s contradict each other?'), [
      L('Der Halbumfang ist genau der halbe Umfang: U = 2s. Sind beide eingegeben, müssen sie dazu passen.', 'The semiperimeter is exactly half the perimeter: U = 2s. If both are entered, they must agree.'),
      here(`U = ${V.num(V.g.perimeter)}, 2s = 2 · ${V.num(V.g.semiperimeter)} = ${V.num(2 * V.g.semiperimeter)}`),
    ]);
  },

  sideCircumradius(item, x, V) {
    return why(L('Warum höchstens 2R?', 'Why at most 2R?'), [
      L('Jede Seite ist eine Sehne des Umkreises. Die längste mögliche Sehne ist der Durchmesser 2R – eine längere Seite passt nicht in den Kreis.',
        'Every side is a chord of the circumcircle. The longest possible chord is the diameter 2R – a longer side does not fit into the circle.'),
      here(`${V.list(['a', 'b', 'c'])}${V.g.circumradius > 0 ? `, 2R = ${V.num(2 * V.g.circumradius)}` : ''}`),
    ]);
  },

  sideSemiperimeter(item, x, V) {
    const s = V.g.semiperimeter > 0 ? V.g.semiperimeter : V.g.perimeter / 2;
    return why(L('Warum ist jede Seite kürzer als s?', 'Why is every side shorter than s?'), [
      L('Aus der Dreiecksungleichung a < b + c folgt 2a < a + b + c = 2s, also a < s: Jede Seite ist kürzer als der halbe Umfang.',
        'The triangle inequality a < b + c gives 2a < a + b + c = 2s, so a < s: every side is shorter than half the perimeter.'),
      here(`${V.list(['a', 'b', 'c'])}, s = ${V.num(s)}`),
    ]);
  },

  maxForPerimeter(item, x, V) {
    const s = V.g.semiperimeter > 0 ? V.g.semiperimeter : V.g.perimeter / 2;
    return why(L('Warum gibt es eine grösste Fläche?', 'Why is there a largest area?'), [
      L('Bei gegebenem Umfang hat das gleichseitige Dreieck die grösste Fläche: F ≤ s² / (3√3). Damit ist auch der Inkreisradius begrenzt: r = F / s ≤ s / (3√3).',
        'For a given perimeter the equilateral triangle has the largest area: F ≤ s² / (3√3). That also limits the inradius: r = F / s ≤ s / (3√3).'),
      here(`s = ${V.num(s)}, F<sub>max</sub> = ${V.num(s * s / (3 * Math.sqrt(3)))}, r<sub>max</sub> = ${V.num(s / (3 * Math.sqrt(3)))}${V.g.area > 0 ? `, F = ${V.num(V.g.area)}` : ''}${V.g.inradius > 0 ? `, r = ${V.num(V.g.inradius)}` : ''}`),
    ]);
  },

  maxForCircumradius(item, x, V) {
    const R = V.g.circumradius;
    return why(L('Warum gibt es eine grösste Fläche?', 'Why is there a largest area?'), [
      L('Im Kreis mit Radius R hat das gleichseitige Dreieck die grösste Fläche: F ≤ 3√3/4 · R².', 'In a circle of radius R the equilateral triangle has the largest area: F ≤ 3√3/4 · R².'),
      here(`R = ${V.num(R)}, F<sub>max</sub> = ${V.num(3 * Math.sqrt(3) / 4 * R * R)}, F = ${V.num(V.g.area)}`),
    ]);
  },

  impossible(item, x, V) {
    return impossibleBox(x, V);
  },

  generic(item, x, V) {
    const numbers = formulaNumbers(item.substitutedFormula);
    return why(L('Was passiert in diesem Schritt?', 'What happens in this step?'), [
      L('Die Formel oben verbindet die gesuchte Grösse mit Werten, die schon bekannt sind. Man setzt die bekannten Werte ein und löst nach der gesuchten Grösse auf.',
        'The formula above links the wanted value with values that are already known. Insert the known values and solve for the wanted one.'),
      here(numbers.length ? `${L('eingesetzt', 'inserted')} ${numbers.join(', ')}` : givenList(V)),
    ]);
  },
};

// ---------- gemeinsame Teile ----------

const ANGLE_FROM_GREEK = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma' };

// Massstab mit eingesetzten Werten: „m = √(2 · 20 / (sin 50° · sin 60° · sin 70°)) = 8.01, a = m · sin 50° = 6.136“
// (Seite aus dem Titel; measure: area, perimeter, semiperimeter oder inradius)
function scaleLine(title, measure, V) {
  const angles = ['alpha', 'beta', 'gamma'].map((key) => V.get(key));
  const M = V.get(measure);
  if (angles.includes(null) || M === null) return [V.eq(measure), V.list(['a', 'b', 'c'])].filter(Boolean).join(', ');
  const n = V.num;
  const product = angles.reduce((total, w) => total * Math.sin(w), 1);
  const sum = angles.reduce((total, w) => total + Math.sin(w), 0);
  const productText = angles.map((w) => `sin ${V.deg(w)}`).join(' · ');
  const sumText = angles.map((w) => `sin ${V.deg(w)}`).join(' + ');
  let m;
  let line;
  if (measure === 'area') {
    m = Math.sqrt(2 * M / product);
    line = `m = √(2 · ${n(M)} / (${productText})) = ${n(m)}`;
  } else if (measure === 'inradius') {
    m = M * sum / product;
    line = `m = ${n(M)} · (${sumText}) / (${productText}) = ${n(m)}`;
  } else if (measure === 'semiperimeter') {
    m = 2 * M / sum;
    line = `m = 2 · ${n(M)} / (${sumText}) = ${n(m)}`;
  } else {
    m = M / sum;
    line = `m = ${n(M)} / (${sumText}) = ${n(m)}`;
  }
  const target = (/(?:Seite|Kathete|Hypotenuse) ([abc])/.exec(title) || [])[1];
  if (target) {
    const w = V.get(ANGLE_OF[target]);
    line += `, ${target} = m · sin ${V.deg(w)} = ${n(m * Math.sin(w))}`;
  }
  return line;
}

// Warum S und P so aussehen (Schritte von addSumProductSideStep/addSumAreaSideStep im Rechenkern), allgemein in
// Worten. Die Herleitung mit den Zahlen der Aufgabe steht seit Kern-Runde 1 in der eingesetzten Formel des Schritts
// (trig-core.js: areaPerimeterSideSumProductTex usw.), darum hier nur noch die Begründung.
function sumProductSource(title) {
  const pair = (known) => ['a', 'b', 'c'].filter((side) => side !== known);
  let m;
  // Umfang, eine Seite und ihr Gegenwinkel: S = U − a, P = (S² − a²) / (2(1 + cos α))
  if ((m = /aus Umfang U, Seite ([abc]) und ([αβγ]) berechnet/.exec(title))) {
    const [known, greek] = [m[1], m[2]];
    const [p, q] = pair(known);
    const source = L(`Der Umfang liefert die Summe der beiden gesuchten Seiten: S = ${p} + ${q} = U − ${known}. Im Kosinussatz ${known}² = ${p}² + ${q}² − 2${p}${q} · cos ${greek} ist ${p}² + ${q}² = S² − 2P, also ${known}² = S² − 2P(1 + cos ${greek}) und damit P = (S² − ${known}²) / (2(1 + cos ${greek})).`,
      `The perimeter gives the sum of the two unknown sides: S = ${p} + ${q} = U − ${known}. In the cosine rule ${known}² = ${p}² + ${q}² − 2${p}${q} · cos ${greek}, ${p}² + ${q}² = S² − 2P, so ${known}² = S² − 2P(1 + cos ${greek}) and therefore P = (S² − ${known}²) / (2(1 + cos ${greek})).`);
    return source;
  }
  // Fläche, Umfang und eine Seite: S = U − a, P = s(s − a) + F² / (s(s − a))
  if ((m = /aus Fläche F, Umfang U und Seite ([abc]) berechnet/.exec(title))) {
    const known = m[1];
    const [p, q] = pair(known);
    const source = L(`Der Umfang liefert S = ${p} + ${q} = U − ${known}. In der Heron-Formel F² = s(s − ${known})(s − ${p})(s − ${q}) ist (s − ${p})(s − ${q}) = s² − s · S + P = P − s(s − ${known}) (wegen S = 2s − ${known}). Daraus folgt P = s(s − ${known}) + F² / (s(s − ${known})).`,
      `The perimeter gives S = ${p} + ${q} = U − ${known}. In Heron’s formula F² = s(s − ${known})(s − ${p})(s − ${q}), (s − ${p})(s − ${q}) = s² − s · S + P = P − s(s − ${known}) (because S = 2s − ${known}). This gives P = s(s − ${known}) + F² / (s(s − ${known})).`);
    return source;
  }
  // Fläche, eine Seite und ihr Gegenwinkel: P = 2F / sin α, S = √(a² + 2P(1 + cos α))
  if ((m = /aus Fläche F, Seite ([abc]) und ([αβγ]) berechnet/.exec(title))) {
    const [known, greek] = [m[1], m[2]];
    const [p, q] = pair(known);
    const source = L(`Aus F = ½ · ${p} · ${q} · sin ${greek} folgt P = ${p} · ${q} = 2F / sin ${greek}. Der Kosinussatz ${known}² = ${p}² + ${q}² − 2${p}${q} · cos ${greek} = S² − 2P(1 + cos ${greek}) liefert dann S = √(${known}² + 2P(1 + cos ${greek})).`,
      `F = ½ · ${p} · ${q} · sin ${greek} gives P = ${p} · ${q} = 2F / sin ${greek}. The cosine rule ${known}² = ${p}² + ${q}² − 2${p}${q} · cos ${greek} = S² − 2P(1 + cos ${greek}) then gives S = √(${known}² + 2P(1 + cos ${greek})).`);
    return source;
  }
  // Fläche, Umfang und der Winkel zwischen den gesuchten Seiten: P = 2F / sin α, S = (U² + 2P(1 + cos α)) / (2U)
  if ((m = /aus Fläche F, Umfang U und Winkel ([αβγ]) berechnet/.exec(title))) {
    const greek = m[1];
    const opposite = SIDE_OF[ANGLE_FROM_GREEK[greek]];
    const [p, q] = pair(opposite);
    const source = L(`Aus F = ½ · ${p} · ${q} · sin ${greek} folgt P = ${p} · ${q} = 2F / sin ${greek}. Mit ${opposite} = U − S wird der Kosinussatz zu (U − S)² = S² − 2P(1 + cos ${greek}), also S = (U² + 2P(1 + cos ${greek})) / (2U).`,
      `F = ½ · ${p} · ${q} · sin ${greek} gives P = ${p} · ${q} = 2F / sin ${greek}. With ${opposite} = U − S the cosine rule becomes (U − S)² = S² − 2P(1 + cos ${greek}), so S = (U² + 2P(1 + cos ${greek})) / (2U).`);
    return source;
  }
  // rechtwinklig
  if (has(title, 'Inkreisradius')) {
    const source = L('Im rechtwinkligen Dreieck gilt für den Inkreis r = (a + b − c) / 2, also S = a + b = c + 2r; das Produkt folgt mit Pythagoras: P = a · b = ((a + b)² − c²) / 2 = 2r(c + r).',
      'In a right triangle the incircle gives r = (a + b − c) / 2, so S = a + b = c + 2r; the product follows with Pythagoras: P = a · b = ((a + b)² − c²) / 2 = 2r(c + r).');
    return source;
  }
  if (has(title, 'Hypotenuse c und Fläche')) {
    const source = L('Im rechtwinkligen Dreieck ist a · b = 2F, und aus (a + b)² = a² + b² + 2ab = c² + 4F folgt die Summe a + b = √(c² + 4F).',
      'In a right triangle a · b = 2F, and (a + b)² = a² + b² + 2ab = c² + 4F gives the sum a + b = √(c² + 4F).');
    return source;
  }
  if (has(title, 'Fläche F und Umfang U')) {
    const source = L('Im rechtwinkligen Dreieck ist das Produkt der Katheten a · b = 2F, ihre Summe a + b = U − c.',
      'In a right triangle the product of the legs is a · b = 2F, their sum a + b = U − c.');
    return source;
  }
  if (has(title, 'Umfang U und Hypotenuse c')) {
    const source = L('Im rechtwinkligen Dreieck ist die Summe der Katheten a + b = U − c, und mit Pythagoras a² + b² = c² folgt das Produkt P = a · b = ((a + b)² − c²) / 2.',
      'In a right triangle the sum of the legs is a + b = U − c, and Pythagoras a² + b² = c² gives the product P = a · b = ((a + b)² − c²) / 2.');
    return source;
  }
  return '';
}

function circleFacts(r) {
  return L(`Für jeden Kreis mit Radius ${r} gilt: Durchmesser d = 2${r}, Umfang U = 2π${r} = πd, Fläche F = π${r}². Umgekehrt: ${r} = d/2 = U/(2π) = √(F/π).`,
    `For every circle with radius ${r}: diameter d = 2${r}, circumference U = 2π${r} = πd, area F = π${r}². Conversely: ${r} = d/2 = U/(2π) = √(F/π).`);
}

const INCIRCLE_DEF = () => L('Der Inkreis berührt alle drei Seiten von innen. Sein Mittelpunkt ist der Schnittpunkt der Winkelhalbierenden und hat zu jeder Seite den Abstand r.',
  'The incircle touches all three sides from the inside. Its centre is where the angle bisectors meet, at distance r from every side.');
const CIRCUMCIRCLE_DEF = () => L('Der Umkreis geht durch alle drei Ecken. Sein Mittelpunkt ist der Schnittpunkt der Mittelsenkrechten der Seiten.',
  'The circumcircle passes through all three vertices. Its centre is where the perpendicular bisectors of the sides meet.');

function rightTrigBox(line, extra = '') {
  return why(L('Welche Winkelfunktion?', 'Which trig function?'), [
    L('Im rechtwinkligen Dreieck gilt für den Winkel α: sin α = Gegenkathete / Hypotenuse = a / c, cos α = Ankathete / Hypotenuse = b / c, tan α = Gegenkathete / Ankathete = a / b. Man nimmt die Funktion, in der die bekannte und die gesuchte Grösse vorkommen.',
      'In a right triangle, for the angle α: sin α = opposite / hypotenuse = a / c, cos α = adjacent / hypotenuse = b / c, tan α = opposite / adjacent = a / b. Use the function that contains the known and the wanted value.'),
    here(line),
    extra,
    mistakes('Gegen- und Ankathete vertauscht – sie hängen vom Winkel ab: Für β ist b die Gegenkathete und a die Ankathete. Oder der Taschenrechner steht im Bogenmass (RAD).',
      'opposite and adjacent leg swapped – they depend on the angle: for β, b is the opposite and a the adjacent leg. Or the calculator is in radian mode (RAD).'),
  ]);
}

// note: Absatz zum arcsin (asinNote) bei einem gesuchten Winkel, sonst '' (dann der Hinweis zum Taschenrechner)
function heightTrigBox(V, heightSide, angle, side, line, note = '') {
  const t = GREEK[angle];
  const h = `h<sub>${heightSide}</sub>`;
  return why(L('Warum h = Seite · sin(Winkel)?', 'Why h = side · sin(angle)?'), [
    L(`Die Höhe ${h} bildet mit der Seite ${side} ein rechtwinkliges Dreieck (bei stumpfem ${t} liegt es ausserhalb, mit dem Winkel 180° − ${t}; der Sinus ist derselbe). Darin ist ${side} die Hypotenuse und ${h} die Gegenkathete: sin ${t} = ${h} / ${side}, also ${h} = ${side} · sin ${t}.`,
      `The height ${h} forms a right triangle with side ${side} (for an obtuse ${t} it lies outside, with the angle 180° − ${t}; the sine is the same). In it ${side} is the hypotenuse and ${h} the opposite leg: sin ${t} = ${h} / ${side}, so ${h} = ${side} · sin ${t}.`),
    here(line),
    note || CALC_MODE(),
  ]);
}

// Rechnet die Lösung mit dem stumpfen Winkel statt mit dem Wert von arcsin (acute)?
function chosenObtuse(V, angle, acute) {
  const current = V.get(angle);
  return acute !== null && current !== null && current > Math.PI / 2 && Math.abs(current - acute) > relativeTolerance(Math.PI);
}

// arcsin bei Höhen- und Umkreisrouten: Der Rechenkern rechnet den spitzen und den stumpfen Winkel; passen beide, sind
// es Lösung 1 und 2 (die andere Lösung hat dann den anderen Winkel mit demselben Sinus), sonst gilt der passende
function asinNote(V, angle, acute, x) {
  const t = GREEK[angle];
  const current = V.get(angle);
  const other = x && x.solution ? x.solution.alternativeSolution : null;
  const otherAngle = other ? other[angle] : null;
  const pair = current !== null && otherAngle != null && Math.abs(otherAngle - current) > relativeTolerance(Math.PI)
    && Math.abs(Math.sin(otherAngle) - Math.sin(current)) <= 0.000001;
  if (pair) {
    return current > Math.PI / 2
      ? L(`Achtung: arcsin liefert nur den spitzen Winkel. Auch 180° − ${t} hat denselben Sinus und ergibt hier ein zweites Dreieck: Diese Lösung rechnet mit dem stumpfen, die andere mit dem spitzen.`,
        `Careful: arcsin only gives the acute angle. 180° − ${t} has the same sine and gives a second triangle here: this solution uses the obtuse one, the other solution the acute one.`)
      : L(`Achtung: arcsin liefert nur den spitzen Winkel. Auch 180° − ${t} hat denselben Sinus und ergibt hier ein zweites Dreieck: Diese Lösung rechnet mit dem spitzen, die andere mit dem stumpfen.`,
        `Careful: arcsin only gives the acute angle. 180° − ${t} has the same sine and gives a second triangle here: this solution uses the acute one, the other solution the obtuse one.`);
  }
  if (chosenObtuse(V, angle, acute)) {
    return L(`Achtung: arcsin liefert nur den spitzen Winkel. Mit ihm passt hier kein Dreieck zu den übrigen Angaben, darum gilt der stumpfe 180° − ${t}; er hat denselben Sinus.`,
      `Careful: arcsin only gives the acute angle. With it no triangle fits the other data here, so the obtuse 180° − ${t} applies; it has the same sine.`);
  }
  return L(`Achtung: arcsin liefert nur den spitzen Winkel. Auch 180° − ${t} hat denselben Sinus; mit den übrigen Angaben ergibt er hier aber kein passendes Dreieck.`,
    `Careful: arcsin only gives the acute angle. 180° − ${t} has the same sine, but with the other data it gives no matching triangle here.`);
}

function ssaBox(V, x, m) {
  const [, target, knownSide, knownAngle, oppositeSide] = m;
  const ks = V.get(knownSide);
  const ka = V.get(knownAngle);
  const os = V.get(oppositeSide);
  const paragraphs = [
    L(`Gegeben sind zwei Seiten und ein Winkel, der nicht zwischen ihnen liegt (SSW). Der Sinussatz liefert sin ${GREEK[target]} = ${knownSide} · sin ${GREEK[knownAngle]} / ${oppositeSide}.`,
      `Two sides and an angle that is not between them are given (SSA). The sine rule gives sin ${GREEK[target]} = ${knownSide} · sin ${GREEK[knownAngle]} / ${oppositeSide}.`),
  ];
  if (ks !== null && ka !== null && os !== null) {
    const value = ks * Math.sin(ka) / os;
    const first = Math.asin(Math.max(-1, Math.min(1, value)));
    const second = Math.PI - first;
    const t = GREEK[target];
    paragraphs.push(here(`sin ${t} = ${V.num(ks)} · sin ${V.deg(ka)} / ${V.num(os)} = ${V.ratio(value)}`));
    const current = V.get(target);
    const two = Boolean(x.solution && x.solution.alternativeSolution);
    // sin = 1 wie im Rechenkern: beide Winkel fallen zusammen, wenn sie sich um höchstens relativeTolerance(π)
    // unterscheiden (dann rechnet er keine zweite Lösung)
    const coincide = !two && value <= 1 + relativeTolerance(1) && Math.abs(second - first) <= relativeTolerance(Math.PI);
    if (value > 1 + 1e-12 && !coincide) {
      paragraphs.push(L(`Ein Sinus grösser als 1 ist unmöglich: Die Seite ${oppositeSide} ist zu kurz, um das Dreieck zu schliessen.`, `A sine greater than 1 is impossible: side ${oppositeSide} is too short to close the triangle.`));
    } else if (coincide) {
      // Grenzfall: nur ein Winkel, weder „spitz“ noch „stumpf“; bei vielen Dezimalstellen zeigt der Kern z. B.
      // 89.99999915°, darum dann „bis auf Rundung“
      const exact = V.deg(current ?? first) === '90°';
      paragraphs.push(L(`sin ${t} = 1, also ${t} = 90°${exact ? '' : ' (bis auf Rundung)'} – genau ein rechtwinkliges Dreieck.`,
        `sin ${t} = 1, so ${t} = 90°${exact ? '' : ' (up to rounding)'} – exactly one right triangle.`));
    } else {
      paragraphs.push(L(`Zu einem Sinuswert gibt es zwischen 0° und 180° zwei Winkel: ${t}₁ = arcsin(${V.ratio(value)}) = ${V.deg(first)} (spitz) und ${t}₂ = 180° − ${t}₁ = ${V.deg(second)} (stumpf), denn sin(180° − ${t}) = sin ${t}. Der Taschenrechner zeigt nur den spitzen.`,
        `For a sine value there are two angles between 0° and 180°: ${t}₁ = arcsin(${V.ratio(value)}) = ${V.deg(first)} (acute) and ${t}₂ = 180° − ${t}₁ = ${V.deg(second)} (obtuse), because sin(180° − ${t}) = sin ${t}. A pocket calculator's arcsin only shows the acute one.`));
      if (two) {
        paragraphs.push(L(`Hier passen beide: Auch mit ${t}₂ bleibt ${GREEK[knownAngle]} + ${t}₂ = ${V.deg(ka + second)} unter 180°, also ein positiver dritter Winkel. Darum gibt es zwei Dreiecke (Lösung 1 und 2)${current !== null ? `; dieses rechnet mit ${t} = ${V.deg(current)}` : ''}.`,
          `Here both fit: with ${t}₂ too, ${GREEK[knownAngle]} + ${t}₂ = ${V.deg(ka + second)} stays below 180°, leaving a positive third angle. So there are two triangles (solution 1 and 2)${current !== null ? `; this one uses ${t} = ${V.deg(current)}` : ''}.`));
      } else if (ka + second >= Math.PI - 1e-9) {
        paragraphs.push(L(`Hier passt nur ${t}₁: Mit ${t}₂ wäre ${GREEK[knownAngle]} + ${t}₂ = ${V.deg(ka + second)} – für den dritten Winkel bliebe nichts übrig. Faustregel: Liegt der gegebene Winkel der längeren oder gleich langen der beiden Seiten gegenüber, gibt es nur eine Lösung.`,
          `Here only ${t}₁ fits: with ${t}₂, ${GREEK[knownAngle]} + ${t}₂ = ${V.deg(ka + second)} – nothing would be left for the third angle. Rule of thumb: if the given angle is opposite the longer of the two sides (or one of equal length), there is only one solution.`));
      } else {
        paragraphs.push(L(`Rechnerisch wären beide Winkel möglich; die übrigen Angaben lassen hier nur ${t} = ${V.deg(current ?? first)} zu.`, `Both angles would be possible on their own; the other data only allow ${t} = ${V.deg(current ?? first)} here.`));
      }
    }
  } else {
    paragraphs.push(here(V.list([knownSide, knownAngle, oppositeSide])));
  }
  paragraphs.push(mistake(`nur den Wert des Taschenrechners nehmen und die stumpfe Lösung 180° − ${GREEK[target]} übersehen – oder nicht merken, dass sin > 1 herauskommt (dann gibt es gar kein Dreieck).`,
    `taking only the calculator value and missing the obtuse solution 180° − ${GREEK[target]} – or not noticing that sin > 1 comes out (then there is no triangle at all).`));
  return why(L('Warum kann es zwei Lösungen geben?', 'Why can there be two solutions?'), paragraphs);
}

function triangleInequalityParagraphs(V) {
  const a = V.g.a;
  const b = V.g.b;
  const c = V.g.c;
  let line = '';
  if (a > 0 && b > 0 && c > 0) {
    const sides = [['a', a], ['b', b], ['c', c]].sort((p1, q1) => q1[1] - p1[1]);
    const [longest, ...shorter] = sides;
    const [p, q] = shorter.sort((p1, q1) => p1[0].localeCompare(q1[0]));
    line = `${p[0]} + ${q[0]} = ${V.num(p[1])} + ${V.num(q[1])} = ${V.num(p[1] + q[1])}, ${longest[0]} = ${V.num(longest[1])}`;
    line += p[1] + q[1] <= longest[1] ? L(' – die beiden kürzeren Seiten reichen nicht bis zu den Enden der längsten.', ' – the two shorter sides do not reach the ends of the longest one.') : '';
  }
  return [
    L('In jedem Dreieck ist jede Seite kürzer als die beiden anderen zusammen (Dreiecksungleichung): a + b > c, a + c > b, b + c > a. Sonst schliessen sich die Seiten nicht zu einem Dreieck; bei a + b = c liegt alles auf einer Geraden.',
      'In every triangle each side is shorter than the other two together (triangle inequality): a + b > c, a + c > b, b + c > a. Otherwise the sides do not close into a triangle; with a + b = c everything lies on one straight line.'),
    here(line) || here(V.list(['a', 'b', 'c'])),
    check('Es genügt, die längste Seite mit der Summe der beiden anderen zu vergleichen.', 'it is enough to compare the longest side with the sum of the other two.'),
  ];
}

function givenList(V) {
  const g = V.g;
  const keys = ['a', 'b', 'c', 'alpha', 'beta', 'gamma', 'heightA', 'heightB', 'heightC', 'area', 'perimeter', 'semiperimeter', 'inradius', 'circumradius'];
  return keys.filter((key) => g[key] > 0).map((key) => `${NAME[key]} = ${ANGLE_KEYS.has(key) ? V.deg(g[key]) : V.num(g[key])}`).join(', ');
}

// Unmögliche SSW-Angabe mit den Zahlen: „sin β = 8 · sin 30° / 3 = 1.333 > 1“; bei einem stumpfen Winkel gegenüber
// der kürzeren Seite „… schon α + β = 182.02° ≥ 180°“. '' ohne reine SSW-Angabe (ein Winkel, seine Gegenseite und
// eine zweite Seite).
function impossibleSsaLine(V) {
  const g = V.g;
  const angles = ['alpha', 'beta', 'gamma'].filter((key) => g[key] > 0);
  if (angles.length !== 1) return '';
  const angle = angles[0];
  const opposite = SIDE_OF[angle];
  const others = ['a', 'b', 'c'].filter((side) => side !== opposite && g[side] > 0);
  if (!(g[opposite] > 0) || others.length !== 1) return '';
  const other = others[0];
  const t = GREEK[ANGLE_OF[other]];
  const value = g[other] * Math.sin(g[angle]) / g[opposite];
  const base = `sin ${t} = ${V.num(g[other])} · sin ${V.deg(g[angle])} / ${V.num(g[opposite])} = ${V.ratio(value)}`;
  if (value > 1) return `${base} > 1 – ${L('kein Winkel hat diesen Sinus', 'no angle has this sine')}`;
  const first = Math.asin(value);
  if (g[angle] + first < Math.PI - 1e-9) return base;
  return `${base}, ${t} = ${V.deg(first)} ${L('oder', 'or')} ${V.deg(Math.PI - first)}; ${L('schon', 'even')} ${GREEK[angle]} + ${t} = ${V.deg(g[angle] + first)} ≥ 180°`;
}

// Drei Höhen: Die Seiten verhalten sich wie 1/h, also muss der grösste Kehrwert kleiner sein als die Summe der
// beiden anderen (für alle drei Kombinationen genügt dieser eine Vergleich)
function heightReciprocalLine(V) {
  const g = V.g;
  const items = [['a', g.heightA], ['b', g.heightB], ['c', g.heightC]].map(([side, h]) => ({ side, h, inv: 1 / h }));
  const [largest, ...rest] = [...items].sort((p, q) => q.inv - p.inv);
  rest.sort((p, q) => p.side.localeCompare(q.side));
  const sum = rest[0].inv + rest[1].inv;
  const hs = (side) => `h<sub>${side}</sub>`;
  const left = `1/${hs(largest.side)} = 1/${V.num(largest.h)} = ${V.ratio(largest.inv)}`;
  const right = `1/${hs(rest[0].side)} + 1/${hs(rest[1].side)} = ${V.ratio(rest[0].inv)} + ${V.ratio(rest[1].inv)} = ${V.ratio(sum)}`;
  if (largest.inv < sum) return `${left}, ${right}`;
  return L(`${left} ist nicht kleiner als ${right} (Dreiecksungleichung der Kehrwerte)`, `${left} is not smaller than ${right} (triangle inequality of the reciprocals)`);
}

// Box zu „Kein eindeutiger Rechenweg“: warum die Eingabe unmöglich bzw. nicht eindeutig ist
function impossibleBox(x, V) {
  const message = String(x.message ?? '');
  const given = givenList(V);
  const M = (part) => has(message, part);
  const g = V.g;
  if (M('Dreiecksungleichung')) {
    const [, values] = triangleInequalityParagraphs(V);
    return why(L('Warum gibt es keinen Rechenweg?', 'Why is there no calculation path?'), [
      L('Bevor gerechnet wird, prüft der Rechenkern die Dreiecksungleichung. Ist sie verletzt, gibt es kein Dreieck – also auch keine Winkel, keine Fläche und keinen Rechenweg.',
        'Before calculating, the solver checks the triangle inequality. If it is violated there is no triangle – so no angles, no area and no calculation path either.'),
      values,
      L('Abhilfe: die längste Seite verkürzen oder eine der beiden anderen verlängern.', 'Remedy: shorten the longest side or lengthen one of the other two.'),
    ]);
  }
  if (M('Kein Dreieck möglich')) {
    return why(L('Warum gibt es kein Dreieck?', 'Why is there no triangle?'), [
      L('Bei zwei Seiten und einem Winkel, der nicht dazwischen liegt (SSW), muss die Seite gegenüber dem Winkel lang genug sein. Der Sinussatz gibt sin = (andere Seite) · sin(Winkel) / (Gegenseite); ist das grösser als 1, gibt es keinen solchen Winkel. Einem stumpfen Winkel muss ausserdem die längste Seite gegenüberliegen.',
        'With two sides and an angle that is not between them (SSA), the side opposite the angle must be long enough. The sine rule gives sin = (other side) · sin(angle) / (opposite side); if that is greater than 1, no such angle exists. An obtuse angle must also be opposite the longest side.'),
      here(impossibleSsaLine(V) || given),
    ]);
  }
  if (M('drei Höhen ergeben') && g.heightA > 0 && g.heightB > 0 && g.heightC > 0) {
    return why(L('Warum passen die drei Höhen nicht zusammen?', 'Why do the three heights not fit together?'), [
      L('Aus 2F = a · h<sub>a</sub> = b · h<sub>b</sub> = c · h<sub>c</sub> folgt: Die Seiten verhalten sich wie die Kehrwerte der Höhen, a : b : c = 1/h<sub>a</sub> : 1/h<sub>b</sub> : 1/h<sub>c</sub>. Darum muss für die Kehrwerte dieselbe Dreiecksungleichung gelten wie für die Seiten: Jeder ist kleiner als die Summe der beiden anderen. Es genügt, den grössten Kehrwert (zur kleinsten Höhe) zu prüfen.',
        'From 2F = a · h<sub>a</sub> = b · h<sub>b</sub> = c · h<sub>c</sub> it follows that the sides are in the ratio of the reciprocal heights, a : b : c = 1/h<sub>a</sub> : 1/h<sub>b</sub> : 1/h<sub>c</sub>. So the reciprocals must satisfy the same triangle inequality as the sides: each is smaller than the sum of the other two. It is enough to check the largest reciprocal (of the smallest height).'),
      here(heightReciprocalLine(V) || given),
      L('Abhilfe: die kleinste Höhe vergrössern oder eine der beiden anderen verkleinern.', 'Remedy: increase the smallest height or decrease one of the other two.'),
    ]);
  }
  if (M('mindestens drei') || M('mindestens zwei') || M('mindestens eine passende Seite')) {
    return why(L('Warum reicht das nicht?', 'Why is this not enough?'), [
      L('Ein Dreieck ist erst durch drei voneinander unabhängige Angaben festgelegt, darunter mindestens eine Länge (sonst fehlt die Grösse). Im rechtwinkligen Dreieck ist der rechte Winkel schon eine davon – dort genügen zwei weitere.',
        'A triangle is fixed only by three independent values, at least one of them a length (otherwise the size is missing). In a right triangle the right angle is already one of them – two more are enough there.'),
      here(given || L('noch keine verwertbaren Angaben', 'no usable data yet')),
    ]);
  }
  if ((M('Winkel') || M('Alpha und Beta')) && (M('180') || M('Winkelsumme') || M('gültiges Dreieck') || M('90°'))) {
    const sum = [g.alpha, g.beta, g.gamma].filter((v) => v > 0).reduce((total, v) => total + v, 0);
    return why(L('Warum passen die Winkel nicht?', 'Why do the angles not fit?'), [
      L('In jedem Dreieck ergeben die drei Winkel zusammen genau 180°, jeder einzelne ist also kleiner als 180°. Im rechtwinkligen Dreieck müssen α und β zusammen 90° ergeben.',
        'In every triangle the three angles add up to exactly 180°, so each one is smaller than 180°. In a right triangle α and β must add up to 90°.'),
      here(`${given}${sum > 0 ? `; ${L('Summe der gegebenen Winkel', 'sum of the given angles')} ${V.deg(sum)}` : ''}`),
    ]);
  }
  if (M('nicht eindeutig') || M('mehrere')) {
    return why(L('Warum nicht eindeutig?', 'Why not unique?'), [
      L('Die Angaben passen zu mehr als einem Dreieck: Sie legen zum Beispiel die Grösse fest, aber nicht die Form (nur Kreis- oder Flächenwerte), oder sie hängen voneinander ab (Seite, Gegenwinkel und Umkreisradius sagen dasselbe).',
        'The data fit more than one triangle: for example they fix the size but not the shape (only circle or area values), or they depend on each other (side, opposite angle and circumradius say the same thing).'),
      here(given),
      L('Abhilfe: eine formbestimmende Angabe ergänzen, z. B. eine Seite plus zwei Winkel, drei Seiten oder zwei Seiten mit dem eingeschlossenen Winkel.',
        'Remedy: add a shape-defining value, e.g. one side plus two angles, three sides, or two sides with the included angle.'),
    ]);
  }
  // Prüfrunde 3 (T10): auch „muss grösser als 0 sein“ (getippte 0) ist eine ungültige Eingabe, kein Widerspruch
  if (M('negativ') || M('gültiger Zahlenwert') || M('ungültig') || M('Maximalwert') || M('grösser als 0')) {
    return why(L('Warum kann nicht gerechnet werden?', 'Why can it not be calculated?'), [
      L('Eine Eingabe ist keine gültige Zahl: Längen, Flächen und Kreiswerte müssen positiv sein, Winkel zwischen 0 und dem Vollkreis liegen. Das rot markierte Feld zeigt, welche Eingabe betroffen ist.',
        'One input is not a valid number: lengths, areas and circle values must be positive, angles must lie between 0 and a full circle. The field marked in red shows which input is affected.'),
      here(given || L('die Eingabe im rot markierten Feld', 'the input in the field marked in red')),
    ]);
  }
  return why(L('Warum geht die Rechnung nicht auf?', 'Why does the calculation not work out?'), [
    L('Mindestens eine Angabe ist mit den anderen unvereinbar: Rechnet man aus einem Teil der Angaben das Dreieck, passt eine weitere Angabe nicht dazu. Lässt man testweise den zuletzt ergänzten Wert weg, sieht man, welche Angaben zusammenpassen.',
      'At least one value is incompatible with the others: computing the triangle from part of the data, another value does not fit. Leaving out the most recently added value shows which data fit together.'),
    here(given),
  ]);
}

// ---------- Erklärsatz (Stufe „Erklärt“) ----------
// Ein kurzer Satz je Schritt: was er ausrechnet und woraus. Er steht unter den Formeln, vor der Box „Begriffe“ und
// der „Warum?“-Box; die Zahlen der Aufgabe stehen in der Formel und in der Box, hier nicht. Die gesuchte Grösse
// kommt aus der linken Seite der allgemeinen Formel (sonst aus dem Titel, „Seite a aus den drei Höhen“), die Art
// des Schritts aus classify() wie bei der Box.

// Gesuchte Grösse (Akkusativ: „Dieser Schritt berechnet den Winkel α …“) bzw. englisch
function targetNoun(item) {
  const title = plainTitle(item.title);
  const symbolic = String(item.symbolicFormula ?? '').trim();
  const lhs = /^(\\alpha|\\beta|\\gamma|[A-Za-z])(?:_\{?([A-Za-z0-9]+)\}?)?\s*=/.exec(symbolic);
  let base = lhs ? lhs[1].replace('\\', '') : '';
  let sub = lhs && lhs[2] ? lhs[2] : '';
  const fromTitle = /^(?:Seite|Kathete|Hypotenuse) ([abc])\b/.exec(title);
  if ((!base || base === 'm' || base === 'S' || base === 'P' || base === 'x') && fromTitle) {
    base = fromTitle[1];
    sub = '';
  }
  if (/^[abc]$/.test(base) && !sub) {
    if (/^Hypotenuse/.test(title)) return [`die Hypotenuse ${base}`, `the hypotenuse ${base}`];
    if (/^Kathete/.test(title)) return [`die Kathete ${base}`, `leg ${base}`];
    return [`die Seite ${base}`, `side ${base}`];
  }
  if (GREEK[base]) {
    const sign = sub ? `${GREEK[base]}<sub>${sub}</sub>` : GREEK[base];
    if (sub === '2') return [`den zweiten möglichen Winkel ${sign}`, `the second possible angle ${sign}`];
    return [`den Winkel ${sign}`, `angle ${sign}`];
  }
  if (base === 'h' && /^[abc]$/.test(sub)) return [`die Höhe h<sub>${sub}</sub>`, `the height h<sub>${sub}</sub>`];
  if (/^[iu]$/.test(sub) && /^[dUF]$/.test(base)) {
    const sign = `${base}<sub>${sub}</sub>`;
    const circle = sub === 'i' ? ['des Inkreises', 'incircle'] : ['des Umkreises', 'circumcircle'];
    if (base === 'd') return [`den Durchmesser ${sign} ${circle[0]}`, `the ${circle[1]} diameter ${sign}`];
    if (base === 'U') return [`den Umfang ${sign} ${circle[0]}`, `the ${circle[1]} circumference ${sign}`];
    return [`die Fläche ${sign} ${circle[0]}`, `the ${circle[1]} area ${sign}`];
  }
  if (sub) return null;
  return {
    F: ['die Fläche F', 'the area F'],
    U: ['den Umfang U', 'the perimeter U'],
    s: ['den Halbumfang s', 'the semiperimeter s'],
    r: ['den Inkreisradius r', 'the inradius r'],
    R: ['den Umkreisradius R', 'the circumradius R'],
  }[base] || null;
}

const FN = { sin: ['Sinus', 'sine'], cos: ['Kosinus', 'cosine'], tan: ['Tangens', 'tangent'] };

// Woraus die gesuchte Grösse folgt: [de, en], angehängt an „Dieser Schritt berechnet … “
const HOW = {
  cosAngle: () => ['aus den drei Seiten mit dem Kosinussatz, umgestellt nach dem Winkel', 'from the three sides with the cosine rule, solved for the angle'],
  cosSide: (c) => (c.m
    ? [`aus den Seiten ${c.m[2]} und ${c.m[3]} und dem Winkel ${GREEK[c.m[4]]} dazwischen (Kosinussatz)`, `from sides ${c.m[2]} and ${c.m[3]} and the angle ${GREEK[c.m[4]]} between them (cosine rule)`]
    : ['aus zwei Seiten und dem Winkel dazwischen (Kosinussatz)', 'from two sides and the angle between them (cosine rule)']),
  sineSide: (c) => [`aus der Seite ${c.m[2]} und den Winkeln ${GREEK[c.m[3]]} und ${GREEK[c.m[4]]} (Sinussatz: jede Seite gehört zu ihrem Gegenwinkel)`,
    `from side ${c.m[2]} and the angles ${GREEK[c.m[3]]} and ${GREEK[c.m[4]]} (sine rule: each side belongs to its opposite angle)`],
  ssa: (c) => [`aus den Seiten ${c.m[2]} und ${c.m[4]} und dem Winkel ${GREEK[c.m[3]]} (Sinussatz, umgestellt nach dem Sinus)`,
    `from sides ${c.m[2]} and ${c.m[4]} and angle ${GREEK[c.m[3]]} (sine rule, solved for the sine)`],
  angleSum: () => ['als Rest bis 180°: Die drei Winkel ergeben zusammen 180°', 'as what is left up to 180°: the three angles add up to 180°'],
  complement: () => ['als Ergänzung zu 90°: Neben dem rechten Winkel ergeben die beiden anderen Winkel zusammen 90°', 'as the complement to 90°: next to the right angle, the other two angles add up to 90°'],
  pythagoras: (c) => [`aus ${c.m[2]} und ${c.m[3]} mit dem Satz des Pythagoras`, `from ${c.m[2]} and ${c.m[3]} with the Pythagorean theorem`],
  rightSide: (c) => {
    const known = c.m[2] === 'c' ? ['der Hypotenuse c', 'the hypotenuse c'] : [`der Kathete ${c.m[2]}`, `leg ${c.m[2]}`];
    return [`aus ${known[0]} und dem Winkel ${GREEK[c.m[4]]} (${FN[c.m[3]][0]} im rechtwinkligen Dreieck)`, `from ${known[1]} and angle ${GREEK[c.m[4]]} (${FN[c.m[3]][1]} in the right triangle)`];
  },
  rightHyp: (c) => [`aus der Kathete ${c.m[1]} und dem Winkel ${GREEK[c.m[3]]} (${FN[c.m[2]][0]}, umgestellt nach der Hypotenuse)`, `from leg ${c.m[1]} and angle ${GREEK[c.m[3]]} (${FN[c.m[2]][1]}, solved for the hypotenuse)`],
  rightAsin: (c) => [`aus dem Verhältnis der Kathete ${c.m[2]} zur Hypotenuse c (arcsin)`, `from the ratio of leg ${c.m[2]} to the hypotenuse c (arcsin)`],
  thales: () => ['aus dem Umkreisradius: Im rechtwinkligen Dreieck ist die Hypotenuse ein Durchmesser des Umkreises (c = 2R)', 'from the circumradius: in a right triangle the hypotenuse is a diameter of the circumcircle (c = 2R)'],
  circumSide: (c) => [`aus dem Umkreisradius R und dem Gegenwinkel ${GREEK[c.m[2]]} (Seite = 2R · sin Gegenwinkel)`, `from the circumradius R and the opposite angle ${GREEK[c.m[2]]} (side = 2R · sin of the opposite angle)`],
  circumAngle: (c) => [`aus der Gegenseite ${c.m[2]} und dem Umkreisradius R (sin ${GREEK[c.m[1]]} = ${c.m[2]} / 2R)`, `from the opposite side ${c.m[2]} and the circumradius R (sin ${GREEK[c.m[1]]} = ${c.m[2]} / 2R)`],
  heightFromArea: () => ['aus der Fläche F und der Seite, auf der die Höhe senkrecht steht (h = 2F / Seite)', 'from the area F and the side the height is perpendicular to (h = 2F / side)'],
  sideFromHeight: () => ['aus der Fläche F und der Höhe auf dieser Seite (Seite = 2F / h)', 'from the area F and the height on this side (side = 2F / h)'],
  areaFromHeight: () => ['aus einer Seite und der Höhe darauf (F = Seite · Höhe / 2)', 'from a side and the height on it (F = side · height / 2)'],
  legFromArea: (c) => [`aus der Fläche F und der anderen Kathete ${c.m[2]}: Im rechtwinkligen Dreieck ist F = a · b / 2`, `from the area F and the other leg ${c.m[2]}: in a right triangle F = a · b / 2`],
  heightSide: (c) => [`aus der Höhe h<sub>${c.m[2]}</sub> und dem Winkel ${GREEK[c.m[3]]} (Sinus im rechtwinkligen Teildreieck, das die Höhe abschneidet)`,
    `from the height h<sub>${c.m[2]}</sub> and angle ${GREEK[c.m[3]]} (sine in the right-angled part cut off by the height)`],
  heightAngle: (c) => [`aus der Höhe h<sub>${c.m[2]}</sub> und der Seite ${c.m[3]} (Sinus im rechtwinkligen Teildreieck, das die Höhe abschneidet)`,
    `from the height h<sub>${c.m[2]}</sub> and side ${c.m[3]} (sine in the right-angled part cut off by the height)`],
  areaAngle: (c) => [`aus der Fläche F und den Seiten ${c.m[2]} und ${c.m[3]}, die den Winkel einschliessen`, `from the area F and the sides ${c.m[2]} and ${c.m[3]} that enclose the angle`],
  areaSas: () => ['aus zwei Seiten und dem Winkel dazwischen: halbes Produkt der beiden Seiten mal Sinus des Winkels', 'from two sides and the angle between them: half the product of the two sides times the sine of the angle'],
  heron: () => ['nur aus den drei Seiten, mit der Formel von Heron über den Halbumfang s', 'from the three sides only, with Heron’s formula via the semiperimeter s'],
  perimeter: (c, item) => {
    const symbolic = String(item.symbolicFormula ?? '').trim();
    if (/^U=2s/.test(symbolic)) return ['aus dem Halbumfang: U = 2s', 'from the semiperimeter: U = 2s'];
    if (/^s=/.test(symbolic)) return ['als Hälfte des Umfangs', 'as half the perimeter'];
    return ['als Summe der drei Seiten', 'as the sum of the three sides'];
  },
  perimeterSide: (c) => (c.m
    ? ['aus dem Umfang minus die beiden anderen Seiten', 'from the perimeter minus the other two sides']
    : ['aus dem Umfang U, einer bekannten Seite und einem Winkel', 'from the perimeter U, a known side and an angle']),
  rightPerimeterLeg: () => ['aus dem Umfang und einer Kathete, zusammen mit dem Satz des Pythagoras', 'from the perimeter and one leg, together with the Pythagorean theorem'],
  sumProduct: () => ['aus Summe S und Produkt P der beiden gesuchten Seiten (quadratische Gleichung)', 'from the sum S and the product P of the two unknown sides (quadratic equation)'],
  rightAreaPerimeter: () => ['aus Halbumfang und Inkreisradius: Im rechtwinkligen Dreieck gilt c = s − r', 'from the semiperimeter and the inradius: in a right triangle c = s − r'],
  rightInradius: () => ['mit dem Inkreisradius: Im rechtwinkligen Dreieck gilt r = s − c', 'with the inradius: in a right triangle r = s − c'],
  scale: () => ['aus den Winkeln und einer bekannten Grösse: Die Winkel legen die Form fest, die Grösse den Massstab', 'from the angles and one known measure: the angles fix the shape, the measure fixes the scale'],
  threeHeights: () => ['aus den drei Höhen: Die Seiten verhalten sich wie die Kehrwerte der Höhen, weil Seite · Höhe = 2F für jede Seite gilt', 'from the three heights: the sides are proportional to the reciprocals of the heights, because side · height = 2F for every side'],
  inradius: () => ['mit F = r · s: Fläche gleich Inkreisradius mal Halbumfang', 'with F = r · s: area equals inradius times semiperimeter'],
  circumradius: () => ['aus einer Seite und ihrem Gegenwinkel (Sinussatz: a / sin α = 2R)', 'from a side and its opposite angle (sine rule: a / sin α = 2R)'],
  circleSize: (c, item) => {
    const symbolic = String(item.symbolicFormula ?? '').trim();
    const title = plainTitle(item.title);
    const outer = /^[dUF]_u/.test(symbolic) || /^Umkreis/i.test(title);
    const r = outer ? 'R' : 'r';
    const radius = outer ? ['aus dem Umkreisradius R', 'from the circumradius R'] : ['aus dem Inkreisradius r', 'from the inradius r'];
    if (/^d_/.test(symbolic) || /durchmesser/i.test(title)) return [`${radius[0]}: Der Durchmesser ist doppelt so lang, d = 2${r}`, `${radius[1]}: the diameter is twice as long, d = 2${r}`];
    if (/^U_/.test(symbolic) || /umfang/i.test(title)) return [`${radius[0]} mit der Formel für den Kreisumfang, 2π${r}`, `${radius[1]} with the formula for the circumference, 2π${r}`];
    return [`${radius[0]} mit der Formel für die Kreisfläche, π${r}²`, `${radius[1]} with the formula for the circle area, π${r}²`];
  },
  circleNormalize: () => ['aus der eingegebenen Kreisangabe; gerechnet wird mit dem Radius', 'from the entered circle value; the calculation uses the radius'],
  circleFromSize: () => ['aus der eingegebenen Kreisangabe (Durchmesser, Umfang oder Fläche)', 'from the entered circle value (diameter, circumference or area)'],
  semiToPerimeter: () => ['aus dem eingegebenen Halbumfang (U = 2s), weil die Formeln mit U rechnen', 'from the entered semiperimeter (U = 2s), because the formulas work with U'],
  supplement: (c) => [`als 180° minus ${c.m ? GREEK[c.m[2]] : 'den ersten Winkel'}: Ein Winkel und seine Ergänzung zu 180° haben denselben Sinus`,
    `as 180° minus ${c.m ? GREEK[c.m[2]] : 'the first angle'}: an angle and its supplement to 180° have the same sine`],
  areaCircumradius: () => ['aus der Fläche F, dem Umkreisradius R und den beiden anderen Seiten (F = a · b · c / 4R)', 'from the area F, the circumradius R and the other two sides (F = a · b · c / 4R)'],
  generic: () => ['aus den Werten der Schritte davor', 'from the values of the previous steps'],
};

// Ganze Sätze für Schritte ohne eine einzelne gesuchte Grösse (Prüfungen, Dreiecksart, Formelsammlung): [de, en]
const STATEMENT = {
  units: () => ['Die Winkel werden zuerst in Grad umgerechnet, weil alle Formeln im Lösungsweg mit Grad rechnen.', 'The angles are converted to degrees first, because all formulas in the worked solution use degrees.'],
  rightAngle: () => ['Im rechtwinkligen Dreieck ist γ = 90°; die Hypotenuse c liegt diesem Winkel gegenüber.', 'In the right triangle γ = 90°; the hypotenuse c lies opposite this angle.'],
  sineRule: () => ['Sinussatz: Jede Seite geteilt durch den Sinus ihres Gegenwinkels ergibt dieselbe Zahl, nämlich 2R.', 'Sine rule: each side divided by the sine of its opposite angle gives the same number, namely 2R.'],
  cosineRule: () => ['Kosinussatz: Er verbindet die drei Seiten mit einem Winkel; bei 90° wird er zum Satz des Pythagoras.', 'Cosine rule: it links the three sides with one angle; at 90° it becomes the Pythagorean theorem.'],
  ssaGeneral: () => ['Bei SSW liefert der Sinussatz nur den Sinus des Gegenwinkels. Dazu passen zwei Winkel: ein spitzer und 180° minus diesen; beide werden geprüft.',
    'For SSA the sine rule only gives the sine of the opposite angle. Two angles fit: an acute one and 180° minus that one; both are checked.'],
  angleSumAll: () => ['Kontrolle: Die drei Winkel ergeben zusammen 180°.', 'Check: the three angles add up to 180°.'],
  circleRelation: () => ['Zwei weitere Formeln für die Fläche: mit dem Inkreis (F = r · s) und mit dem Umkreis (F = a · b · c / 4R). Beide geben dieselbe Fläche.',
    'Two more formulas for the area: with the incircle (F = r · s) and with the circumcircle (F = a · b · c / 4R). Both give the same area.'],
  equilateralRr: () => ['R = 2r gilt nur im gleichseitigen Dreieck; damit ist die Form festgelegt.', 'R = 2r only holds in an equilateral triangle, so the shape is fixed.'],
  swapLegs: () => ['Die zweite Lösung ist dasselbe Dreieck mit vertauschten Katheten: a und b sowie α und β tauschen die Plätze.', 'The second solution is the same triangle with the legs swapped: a and b as well as α and β change places.'],
  numeric: () => ['Hier gibt es keinen direkten Weg: Gesucht sind Seiten, die alle Angaben zugleich erfüllen; das Fehlermass E soll dafür null werden.', 'There is no direct way here: the sides must satisfy all inputs at once; the error measure E should become zero.'],
  sideKind: () => ['Die Seitenart folgt aus dem Vergleich der drei Seiten: alle gleich, zwei gleich oder alle verschieden.', 'The side type follows from comparing the three sides: all equal, two equal or all different.'],
  angleKind: (c, item) => (has(item.title, 'Grösster Gegenwinkel')
    ? ['Der grösste Winkel liegt der längsten Seite gegenüber und entscheidet: genau 90° heisst rechtwinklig, weniger spitzwinklig, mehr stumpfwinklig.', 'The largest angle lies opposite the longest side and decides: exactly 90° means right-angled, less acute, more obtuse.']
    : ['Das Quadrat der längsten Seite wird mit der Summe der Quadrate der beiden anderen verglichen: gleich heisst rechtwinklig, kleiner spitzwinklig, grösser stumpfwinklig.', 'The square of the longest side is compared with the sum of the squares of the other two: equal means right-angled, smaller acute, larger obtuse.']),
  complete: () => ['Seiten und Winkel stehen fest; hier sind sie zusammengestellt.', 'The sides and angles are known; here they are listed together.'],
  triangleInequality: () => ['Jede Seite muss kürzer sein als die beiden anderen zusammen, sonst schliesst sich das Dreieck nicht.', 'Each side must be shorter than the other two together, otherwise the triangle does not close.'],
  euler: () => ['Der Umkreisradius ist immer mindestens doppelt so gross wie der Inkreisradius (R ≥ 2r).', 'The circumradius is always at least twice the inradius (R ≥ 2r).'],
  perimeterPair: () => ['Umfang und Halbumfang müssen zusammenpassen: U = 2s.', 'Perimeter and semiperimeter must match: U = 2s.'],
  sideCircumradius: () => ['Keine Seite kann länger sein als der Durchmesser des Umkreises (2R).', 'No side can be longer than the diameter of the circumcircle (2R).'],
  sideSemiperimeter: () => ['Jede Seite ist kürzer als der Halbumfang s, weil sie kürzer ist als die beiden anderen zusammen.', 'Each side is shorter than the semiperimeter s, because it is shorter than the other two together.'],
  maxForPerimeter: () => ['Bei gegebenem Umfang hat das gleichseitige Dreieck die grösste Fläche und den grössten Inkreis.', 'For a given perimeter the equilateral triangle has the largest area and the largest incircle.'],
  maxForCircumradius: () => ['Im gegebenen Umkreis hat das gleichseitige Dreieck die grösste Fläche.', 'Within a given circumcircle the equilateral triangle has the largest area.'],
  impossible: () => ['Mit diesen Angaben lässt sich kein vollständiges Dreieck aufbauen.', 'These inputs do not give a complete triangle.'],
  circleGiven: (c, item) => (has(item.title, 'Inkreis')
    ? ['Der Inkreisradius r ist eingegeben; aus ihm folgen Durchmesser, Umfang und Fläche des Inkreises.', 'The inradius r is entered; the diameter, circumference and area of the incircle follow from it.']
    : ['Der Umkreisradius R ist eingegeben; aus ihm folgen Durchmesser, Umfang und Fläche des Umkreises.', 'The circumradius R is entered; the diameter, circumference and area of the circumcircle follow from it.']),
};

// Erklärsatz als HTML-Absatz (<p class="sol-note">), schon in der gültigen Sprache
export function explainSentence(item, x = {}) {
  const step = item || {};
  const context = x || {};
  const found = classify(step, context);
  let pair;
  if (STATEMENT[found.kind]) {
    pair = STATEMENT[found.kind](found, step);
  } else {
    const noun = targetNoun(step) || ['die gesuchten Werte', 'the unknown values'];
    let how;
    try {
      how = (HOW[found.kind] || HOW.generic)(found, step);
    } catch {
      how = HOW.generic(found, step); // Formel ohne die erwarteten Teile (found.m fehlt)
    }
    pair = [`Dieser Schritt berechnet ${noun[0]} ${how[0]}.`, `This step calculates ${noun[1]} ${how[1]}.`];
    // Zusätzliche Formeln: dieselbe Rechnung noch einmal mit den fertigen Werten
    if (context.section === 'formulas') {
      pair = [`${pair[0]} Zur Kontrolle: Das Ergebnis muss zum Lösungsweg passen.`, `${pair[1]} As a check: the result must match the worked solution.`];
    }
  }
  return `<p class="sol-note">${L(pair[0], pair[1])}</p>`;
}

// ---------- öffentlich ----------

export function explainKind(item, x = {}) {
  return classify(item || {}, x || {}).kind;
}

export function explainStep(item, x = {}) {
  const step = item || {};
  const context = x || {};
  const found = classify(step, context);
  const V = values(context);
  const build = BUILDERS[found.kind] || BUILDERS.generic;
  let html;
  try {
    html = build(step, context, V, found);
  } catch (error) {
    if (typeof console !== 'undefined') console.error(error);
    html = BUILDERS.generic(step, context, V, found);
  }
  // Vergleiche im Text („a < b + c“) als HTML-Zeichen; die Tags der Box (<sub>, <i>, <svg>) haben keine Leerzeichen
  // um < und >
  return html.replace(/ < /g, ' &lt; ').replace(/ > /g, ' &gt; ');
}
