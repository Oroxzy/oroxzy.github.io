// TrigoBro Web – Formelzeichen des Lösungswegs in einfachen Worten (Stufe „Erklärt“). Dieselbe Liste liefert die
// blaue Box „Begriffe“ (shared/design-terms.js termsBox, jeder Begriff nur beim ersten Schritt) und die Erklärung
// beim Überfahren und Antippen der Zeichen (shared/term-tips.js initTermTips).
//
// Aufbau wie in shared/design-terms.js: { re, sym, text: { de, en }, keys? }
//   re    erkennt das Zeichen im TeX-Quelltext der Formel (Inhalt von \text{…} zählt nicht)
//   sym   angezeigtes Zeichen (HTML); daraus liest term-tips.js die Zeichen der KaTeX-Ausgabe ab (a, h_a, d_i …)
//   keys  nur, wenn sich das Zeichen nicht aus sym ablesen lässt
// Die gemeinsame Liste TERMS gilt hier nicht: Dort heissen β, F, s … etwas anderes (Statik und Bemessung).
//
// Einzelne Buchstaben (a, b, c, F, s, r, R …) dürfen nicht in TeX-Befehlen gefunden werden (\frac, \sin, \cdot,
// \right, \Rightarrow …) und nicht als Index (h_a, d_i): daher die Vorbedingung „kein Backslash, Buchstabe oder _ davor“.

// einzelnes Zeichen im TeX: davor kein Backslash, kein Buchstabe, kein Index-Strich (auch nicht „_{“), danach kein
// Buchstabe; noIndex: danach auch kein Index (U, aber nicht U_i)
const single = (letters, noIndex = false) => new RegExp(`(?<![\\\\A-Za-z_])(?<!_\\{)[${letters}](?![A-Za-z${noIndex ? '_' : ''}])`);

const GREEK_PAIRS = [['alpha', 'α'], ['beta', 'β'], ['gamma', 'γ']];

export const TRIGO_TERMS = [
  {
    re: single('abc'),
    sym: 'a, b, c',
    text: {
      de: 'Seiten des Dreiecks. Jede Seite liegt dem Winkel mit dem gleichen Buchstaben gegenüber: a gegenüber α, b gegenüber β, c gegenüber γ.',
      en: 'Sides of the triangle. Each side lies opposite the angle with the same letter: a opposite α, b opposite β, c opposite γ.',
    },
  },
  {
    re: /\\(?:alpha|beta|gamma)(?![a-z])/,
    sym: 'α, β, γ',
    text: {
      de: 'Innenwinkel des Dreiecks: α liegt bei der Ecke A, β bei B, γ bei C. Zusammen ergeben sie immer 180°.',
      en: 'Interior angles of the triangle: α is at corner A, β at B, γ at C. Together they always add up to 180°.',
    },
  },
  ...GREEK_PAIRS.map(([name, letter]) => ({
    re: new RegExp(`\\\\${name}_\\{?[12]`),
    sym: `${letter}<sub>1</sub>, ${letter}<sub>2</sub>`,
    text: {
      de: `Die zwei möglichen Werte von ${letter}, wenn zwei Seiten und ein nicht eingeschlossener Winkel gegeben sind (SSW): ein Winkel und 180° minus diesen Winkel haben denselben Sinus.`,
      en: `The two possible values of ${letter} when two sides and an angle that is not between them are given (SSA): an angle and 180° minus that angle have the same sine.`,
    },
  })),
  {
    re: /\\rightarrow/,
    sym: '°, gon, rad',
    text: {
      de: 'Winkeleinheiten: Ein Vollkreis hat 360° (Grad) = 400 gon = 2π rad (Radiant). Der Lösungsweg rechnet mit Grad.',
      en: 'Angle units: a full circle is 360° (degrees) = 400 gon = 2π rad (radians). The worked solution uses degrees.',
    },
  },
  {
    re: /h_\{?[abc]/,
    sym: 'h<sub>a</sub>, h<sub>b</sub>, h<sub>c</sub>',
    text: {
      de: 'Höhen: der senkrechte Abstand einer Ecke von der gegenüberliegenden Seite. h<sub>a</sub> steht senkrecht auf der Seite a.',
      en: 'Heights: the perpendicular distance from a corner to the opposite side. h<sub>a</sub> is perpendicular to side a.',
    },
  },
  {
    re: single('F', true),
    sym: 'F',
    text: {
      de: 'Fläche des Dreiecks, z. B. Seite mal zugehörige Höhe durch 2.',
      en: 'Area of the triangle, e.g. a side times its height divided by 2.',
    },
  },
  {
    re: single('U', true),
    sym: 'U',
    text: {
      de: 'Umfang: alle drei Seiten zusammen, U = a + b + c.',
      en: 'Perimeter: all three sides together, U = a + b + c.',
    },
  },
  {
    re: single('s', true),
    sym: 's',
    text: {
      de: 'Halbumfang: der halbe Umfang, s = U / 2. Er steht in der Formel von Heron und beim Inkreis (F = r · s).',
      en: 'Semiperimeter: half the perimeter, s = U / 2. It appears in Heron’s formula and for the incircle (F = r · s).',
    },
  },
  {
    re: single('r', true),
    sym: 'r',
    text: {
      de: 'Inkreisradius: Radius des grössten Kreises im Dreieck. Der Inkreis berührt alle drei Seiten.',
      en: 'Inradius: radius of the largest circle inside the triangle. The incircle touches all three sides.',
    },
  },
  {
    re: single('R', true),
    sym: 'R',
    text: {
      de: 'Umkreisradius: Radius des Kreises, der durch alle drei Ecken geht.',
      en: 'Circumradius: radius of the circle that passes through all three corners.',
    },
  },
  {
    re: /(?<![\\A-Za-z])[dUF]_\{?i(?![A-Za-z])/,
    sym: 'd<sub>i</sub>, U<sub>i</sub>, F<sub>i</sub>',
    text: {
      de: 'Durchmesser, Umfang und Fläche des Inkreises: d<sub>i</sub> = 2r, U<sub>i</sub> = 2πr, F<sub>i</sub> = πr².',
      en: 'Diameter, circumference and area of the incircle: d<sub>i</sub> = 2r, U<sub>i</sub> = 2πr, F<sub>i</sub> = πr².',
    },
  },
  {
    re: /(?<![\\A-Za-z])[dUF]_\{?u(?![A-Za-z])/,
    sym: 'd<sub>u</sub>, U<sub>u</sub>, F<sub>u</sub>',
    text: {
      de: 'Durchmesser, Umfang und Fläche des Umkreises: d<sub>u</sub> = 2R, U<sub>u</sub> = 2πR, F<sub>u</sub> = πR².',
      en: 'Diameter, circumference and area of the circumcircle: d<sub>u</sub> = 2R, U<sub>u</sub> = 2πR, F<sub>u</sub> = πR².',
    },
  },
  {
    re: /\\pi(?![a-z])/,
    sym: 'π',
    text: {
      de: 'Kreiszahl π ≈ 3.1416: So oft passt der Durchmesser in den Umfang eines Kreises.',
      en: 'The circle constant π ≈ 3.1416: how many times the diameter fits into the circumference of a circle.',
    },
  },
  {
    re: /\\sin(?![a-z])/,
    sym: 'sin',
    text: {
      de: 'Sinus eines Winkels. Im rechtwinkligen Dreieck: Gegenkathete durch Hypotenuse. Der Taschenrechner muss dafür auf Grad (DEG) stehen.',
      en: 'Sine of an angle. In a right triangle: opposite side divided by hypotenuse. The calculator must be set to degrees (DEG).',
    },
  },
  {
    re: /\\cos(?![a-z])/,
    sym: 'cos',
    text: {
      de: 'Kosinus eines Winkels. Im rechtwinkligen Dreieck: Ankathete durch Hypotenuse.',
      en: 'Cosine of an angle. In a right triangle: adjacent side divided by hypotenuse.',
    },
  },
  {
    re: /\\tan(?![a-z])/,
    sym: 'tan',
    text: {
      de: 'Tangens eines Winkels. Im rechtwinkligen Dreieck: Gegenkathete durch Ankathete.',
      en: 'Tangent of an angle. In a right triangle: opposite side divided by adjacent side.',
    },
  },
  {
    re: /\\arcsin/,
    sym: 'arcsin',
    text: {
      de: 'Umkehrung des Sinus: gibt zum Sinuswert den Winkel (Taste sin⁻¹). Sie liefert nur den spitzen Winkel; 180° minus diesen Winkel hat denselben Sinus.',
      en: 'Inverse of the sine: gives the angle for a sine value (key sin⁻¹). It only returns the acute angle; 180° minus that angle has the same sine.',
    },
  },
  {
    re: /\\arccos/,
    sym: 'arccos',
    text: {
      de: 'Umkehrung des Kosinus: gibt zum Kosinuswert den Winkel (Taste cos⁻¹), eindeutig zwischen 0° und 180°.',
      en: 'Inverse of the cosine: gives the angle for a cosine value (key cos⁻¹), unique between 0° and 180°.',
    },
  },
  {
    re: single('S', true),
    sym: 'S',
    text: {
      de: 'Hilfswert: Summe der zwei gesuchten Seiten.',
      en: 'Helper value: sum of the two unknown sides.',
    },
  },
  {
    re: single('P', true),
    sym: 'P',
    text: {
      de: 'Hilfswert: Produkt der zwei gesuchten Seiten. Aus Summe und Produkt folgen beide Seiten (quadratische Gleichung).',
      en: 'Helper value: product of the two unknown sides. Sum and product give both sides (quadratic equation).',
    },
  },
  {
    re: /\\lambda(?![a-z])/,
    sym: 'λ',
    text: {
      de: 'Massstab: Faktor, mit dem die Kehrwerte der Höhen zu den Seiten werden.',
      en: 'Scale: the factor that turns the reciprocals of the heights into the sides.',
    },
  },
];
