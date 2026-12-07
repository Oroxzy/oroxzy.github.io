// Spundwand-Beiwerte aus Grundbau Kap. 8 (Bauschule Aarau): α für die Länge, β für das Biegemoment und der
// Abstützkraft-Beiwert δ (in ‰) für die Ankerkraft – je Zeile ein Reibungswinkel φ, je Spalte ein Grundwasserfall 1–4.
// Die Werte gelten für einen einheitlichen, kohäsionslosen Boden und die Auflast 10 kN/m². Zwischen den Zeilen wird
// nicht interpoliert (wie in der Unterlage und in der Desktop-App).
// Seit 07.12.2026 mit OK des Nutzers im Web. Erzeugt von tools/build-kap8-table.mjs aus data/*.csv – nicht von Hand
// ändern; tools/check-web-data.mjs prüft, dass die Abschrift genau den Tabellen der Desktop-App entspricht.

export const KAP8 = Object.freeze({
  phi: [25, 27.5, 30, 32.5, 35, 37.5, 40],
  // unverankert
  cantilever: {
    alpha: [
      [2.43, 3.22, 4, 5.26],
      [2.24, 2.84, 3.51, 4.58],
      [2.06, 2.5, 3.08, 3.98],
      [1.9, 2.22, 2.72, 3.5],
      [1.77, 2.01, 2.44, 3.13],
      [1.67, 1.88, 2.25, 2.91],
      [1.61, 1.85, 2.18, 2.87],
    ],
    beta: [
      [1.112, 1.694, 3.118, 6.908],
      [0.897, 1.298, 2.408, 5.573],
      [0.711, 0.964, 1.806, 4.423],
      [0.558, 0.7, 1.327, 3.486],
      [0.445, 0.52, 0.993, 2.8],
      [0.378, 0.44, 0.832, 2.413],
      [0.368, 0.43, 0.815, 2.39],
    ],
  },
  // einfach verankert
  anchored: {
    alpha: [
      [1.58, 1.96, 2.39, 3.07],
      [1.47, 1.75, 2.17, 2.76],
      [1.39, 1.58, 1.97, 2.49],
      [1.31, 1.44, 1.81, 2.27],
      [1.26, 1.35, 1.68, 2.1],
      [1.23, 1.31, 1.6, 2],
      [1.23, 1.3, 1.58, 1.97],
    ],
    beta: [
      [0.141, 0.208, 0.498, 1.147],
      [0.114, 0.159, 0.398, 0.949],
      [0.091, 0.118, 0.312, 0.78],
      [0.072, 0.086, 0.243, 0.642],
      [0.058, 0.065, 0.193, 0.542],
      [0.051, 0.057, 0.167, 0.488],
      [0.051, 0.057, 0.167, 0.488],
    ],
  },
  // Abstützkraft-Beiwert δ in ‰ (einfach verankert)
  deltaPerMille: [
    [150, 170, 227, 404],
    [129, 143, 194, 359],
    [111, 119, 164, 319],
    [95, 100, 138, 285],
    [82, 85, 118, 258],
    [73, 75, 104, 239],
    [68, 72, 98, 231],
  ],
});
