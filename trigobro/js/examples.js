// Beispiele für das Auswahlmenü „Beispiel“: typische Aufgaben aus dem Unterricht, mit Sollwerten für die Tests
// (js/tests-ui.js). Eingaben wie in der Desktop-App: Feldnamen von MainWindow (InputSideA …), Text wie getippt,
// Winkeleinheiten mit den deutschen Desktop-Namen (js/angle.js). calculated: gleich rechnen (wie Enter).
// expect: success, Anzahl Lösungen und Werte (Seiten in Längeneinheiten, Winkel in Grad, Toleranz 1e-4).
// Titel einheitlich „Fall bzw. Thema: gegebene Werte“ (Deutsch und Englisch gleich aufgebaut, kurz genug für die
// Auswahlliste in der Kopfzeile). Indizes nur als echte
// Tiefstellung, wo Unicode sie für alle Zeichen der Gruppe hat (dᵢ, Uᵤ); die Höhen darum als h(a), h(b), h(c).

const model = (fields, extra = {}) => ({
  title: '',
  fields,
  units: { alpha: 'Grad', beta: 'Grad', gamma: 'Grad', ...(extra.units || {}) },
  right: Boolean(extra.right),
  coreOnly: false,
  calculated: true,
  solutionIndex: 1,
});

export const EXAMPLES = [
  {
    id: 'sss-345',
    title: 'SSS: a = 3, b = 4, c = 5',
    titleEn: 'SSS: a = 3, b = 4, c = 5',
    source: 'Klassiker: Die Winkel folgen aus dem Kosinussatz; das Dreieck ist rechtwinklig.',
    sourceEn: 'Classic: the angles follow from the law of cosines; the triangle is right-angled.',
    model: model({ InputSideA: '3', InputSideB: '4', InputSideC: '5' }),
    expect: { success: true, solutions: 1, a: 3, b: 4, c: 5, alpha: 36.869898, beta: 53.130102, gamma: 90, area: 6 },
  },
  {
    id: 'sas',
    title: 'SWS: a = 7, b = 5, γ = 60°',
    titleEn: 'SAS: a = 7, b = 5, γ = 60°',
    source: 'a = 7, b = 5, γ = 60°: c mit dem Kosinussatz, danach die übrigen Winkel.',
    sourceEn: 'a = 7, b = 5, γ = 60°: c from the law of cosines, then the remaining angles.',
    model: model({ InputSideA: '7', InputSideB: '5', InputAngleGamma: '60' }),
    expect: { success: true, solutions: 1, c: 6.244998, gamma: 60, area: 15.155445 },
  },
  {
    id: 'asa',
    title: 'WSW: c = 10, α = 45°, β = 60°',
    titleEn: 'ASA: c = 10, α = 45°, β = 60°',
    source: 'c = 10, α = 45°, β = 60°: γ aus der Winkelsumme, a und b mit dem Sinussatz.',
    sourceEn: 'c = 10, α = 45°, β = 60°: γ from the angle sum, a and b from the law of sines.',
    model: model({ InputSideC: '10', InputAngleAlpha: '45', InputAngleBeta: '60' }),
    expect: { success: true, solutions: 1, gamma: 75, a: 7.320508, b: 8.965755 },
  },
  {
    id: 'ssa-two',
    title: 'SSW, 2 Lösungen: a = 6, b = 8, α = 30°',
    titleEn: 'SSA, 2 solutions: a = 6, b = 8, α = 30°',
    source: 'Der Winkel liegt der kürzeren Seite gegenüber: β ist spitz oder stumpf, beide Dreiecke passen.',
    sourceEn: 'The angle is opposite the shorter side: β can be acute or obtuse, both triangles fit.',
    model: model({ InputSideA: '6', InputSideB: '8', InputAngleAlpha: '30' }),
    expect: { success: true, solutions: 2, beta: 41.810315, betaOther: 138.189685 },
  },
  {
    id: 'right-area-perimeter',
    title: 'Rechtwinklig: F = 6, U = 12',
    titleEn: 'Right triangle: F = 6, U = 12',
    source: 'γ = 90°, F = 6, U = 12: Katheten aus a + b und a · b, die Hypotenuse aus Pythagoras.',
    sourceEn: 'γ = 90°, F = 6, U = 12: legs from a + b and a · b, the hypotenuse from Pythagoras.',
    model: model({ InputArea: '6', InputPerimeter: '12' }, { right: true }),
    expect: { success: true, c: 5, gamma: 90, area: 6, perimeter: 12 },
  },
  {
    id: 'right-hyp-angle',
    title: 'Rechtwinklig: c = 10, α = 30°',
    titleEn: 'Right triangle: c = 10, α = 30°',
    source: 'γ = 90°, c = 10, α = 30°: a = c · sin α, b = c · cos α.',
    sourceEn: 'γ = 90°, c = 10, α = 30°: a = c · sin α, b = c · cos α.',
    model: model({ InputSideC: '10', InputAngleAlpha: '30' }, { right: true }),
    expect: { success: true, solutions: 1, a: 5, b: 8.660254, beta: 60, gamma: 90 },
  },
  {
    id: 'three-heights',
    title: 'Höhen: h(a) = 4, h(b) = 3, h(c) = 2.4',
    titleEn: 'Heights: h(a) = 4, h(b) = 3, h(c) = 2.4',
    source: 'Die Seiten verhalten sich wie die Kehrwerte der Höhen; die Fläche liefert den Massstab.',
    sourceEn: 'The sides are proportional to the reciprocals of the heights; the area gives the scale.',
    model: model({ InputHeightA: '4', InputHeightB: '3', InputHeightC: '2.4' }),
    expect: { success: true, a: 3, b: 4, c: 5, area: 6 },
  },
  {
    id: 'circumcircle',
    title: 'Umkreis: R = 5, α = 40°, β = 60°',
    titleEn: 'Circumcircle: R = 5, α = 40°, β = 60°',
    source: 'Erweiterter Sinussatz: a = 2R · sin α, b = 2R · sin β, c = 2R · sin γ.',
    sourceEn: 'Extended law of sines: a = 2R · sin α, b = 2R · sin β, c = 2R · sin γ.',
    model: model({ InputCircumradius: '5', InputAngleAlpha: '40', InputAngleBeta: '60' }),
    expect: { success: true, a: 6.427876, b: 8.660254, c: 9.848078, gamma: 80 },
  },
  {
    id: 'incircle',
    title: 'Inkreis: dᵢ = 2, α = 60°, β = 60°',
    titleEn: 'Incircle: dᵢ = 2, α = 60°, β = 60°',
    source: 'Der Durchmesser wird zum Radius r = 1; mit zwei Winkeln ist das Dreieck gleichseitig.',
    sourceEn: 'The diameter becomes the radius r = 1; with two angles the triangle is equilateral.',
    model: model({ InputIncircleDiameter: '2', InputAngleAlpha: '60', InputAngleBeta: '60' }),
    expect: { success: true, a: 3.464102, b: 3.464102, c: 3.464102, inradius: 1 },
  },
  {
    id: 'perimeter',
    title: 'Umfang: U = 24, a = 8, b = 6',
    titleEn: 'Perimeter: U = 24, a = 8, b = 6',
    source: 'Die dritte Seite folgt direkt aus dem Umfang: c = U − a − b.',
    sourceEn: 'The third side follows directly from the perimeter: c = U − a − b.',
    model: model({ InputSideA: '8', InputSideB: '6', InputPerimeter: '24' }),
    expect: { success: true, c: 10, gamma: 90 },
  },
  {
    id: 'units',
    title: 'Einheiten: a = 5, β = 50 gon, γ = π/3 rad',
    titleEn: 'Units: a = 5, β = 50 gon, γ = π/3 rad',
    source: 'a = 5, β = 50 gon, γ = π/3 rad: die Winkel werden zuerst in Grad umgerechnet.',
    sourceEn: 'a = 5, β = 50 gon, γ = π/3 rad: the angles are converted to degrees first.',
    model: model({ InputSideA: '5', InputAngleBeta: '50', InputAngleGamma: 'π/3' }, { units: { beta: 'Gon', gamma: 'Radiant' } }),
    expect: { success: true, alpha: 75, b: 3.660254, c: 4.482877 },
  },
  {
    id: 'impossible',
    title: 'Unmöglich: a = 2, b = 3, c = 10',
    titleEn: 'Impossible: a = 2, b = 3, c = 10',
    source: 'Die Dreiecksungleichung ist verletzt: 2 + 3 ist kleiner als 10.',
    sourceEn: 'The triangle inequality is violated: 2 + 3 is less than 10.',
    model: model({ InputSideA: '2', InputSideB: '3', InputSideC: '10' }),
    expect: { success: false },
  },
];

export function exampleById(id) {
  return EXAMPLES.find((example) => example.id === id) || null;
}

// Leeres Dreieck („Neu“)
export function emptyModel() {
  return { ...model({}), calculated: false };
}
