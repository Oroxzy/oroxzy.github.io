// Schaler – Zeichenstile der Skizzen wie bei Grundbauer (Menü „Stil“ an der Skizze; Einstellung im Browser, gilt
// für alle Aufgaben, Bildschirm und Druck):
//   simple  „Einfach“    Farbflächen, keine Materialschraffur
//   hatch   „Schraffur“  (Vorgabe) farbig, Materialschraffuren wie im Plan, Bodensignaturen wie im Lehrbuch
//   book    „Lehrbuch“   schwarzweiss auf weissem Papier, Serifenschrift; Farbe nur gedämpft für Druck und Kräfte
//   sepia   „Sepia“      wie Lehrbuch auf Elfenbein-Papier in dunkelbrauner Tinte
//   accent  „Tusche“     Schnitt schwarzweiss mit kräftigen Linien, Druckflächen und Kräfte in vollen Farben
// Der Stil ändert nur, wie Flächen und Linien gezeichnet werden; Lage, Grösse, Zahlen und Koten bleiben gleich.
//
// Linienstärken wie in Plänen, die früher mit Tusche gezeichnet wurden (DIN ISO 128 / SIA 400, Liniengruppe 0.5):
//   cut    breit   geschnittene Kanten (Schnittfläche umrandet: Beton, Schalhaut, Träger, Gurt im Schnitt)
//   edge   mittel  sichtbare Kanten in Ansicht (dahinter liegende Teile)
//   thin   fein    Mass-, Hilfs- und Bezugslinien, Kanten kleiner Teile
//   hatch  fein    Schraffur und Signaturen
//   hidden fein gestrichelt (dash) verdeckte Kanten
//   axis   fein strichpunktiert (dashDot) Achsen und Symmetrielinien
//
// Materialien (fill): Schraffuren nach SIA 400 bzw. DIN 1356 / DIN 4023:
//   concrete     Beton im Schnitt (Ortbeton, auch Frischbeton): weite Kreuzschraffur ±45°
//   concreteOld  Beton Bestand bzw. Bodenplatte: Kreuzschraffur auf dunklerem Grund
//   concreteView Beton in Ansicht: nur Tönung
//   timber       Holz im Schnitt (Querschnitt): Jahresringe
//   timberLong   Holz längs geschnitten oder in Ansicht: Faserlinien
//   plywood      Schalhaut (Mehrschichtplatte) im Schnitt: feine Lagen
//   steel        Stahl im Schnitt: geschwärzt (Lehrbuch, Sepia, Tusche) bzw. dunkel getönt
//   steelView    Stahl in Ansicht: helle Tönung
//   soil         Boden, Sand (Punkte) · gravel Kies (Kreise) · clay Ton/Lehm (waagrechte Striche) · fill Auffüllung
//   rock         Fels: kurze Striche in wechselnder Richtung
//   shotcrete    Spritzbeton (Baugrubenwand): Körnung aus Punkten verschiedener Grösse und kleinen Kieskörnern
//   lean         Magerbeton unter der Bodenplatte: Grundfarbe wie Spritzbeton, feine Punkte (dünne Schicht)
//   water        Wasser: kurze waagrechte Striche
//   load, earth, shear, moment, react, brace, up: Druck- und Kraftflächen, Schraffur in der Farbe der Grösse
//
// Gebrauch in einer Skizze:
//   const S = sketchKit('sec');               // Kennung je Skizze (Muster-IDs; zwei Skizzen auf einer Seite)
//   S.pal.ink, S.lw.cut, S.font               // Farben, Linienstärken, Schrift des Stils
//   `<rect … fill="${S.fill('concrete')}" stroke="${S.pal.concreteLine}" stroke-width="${S.lw.cut}"/>`
//   S.pattern(key, w, h, body, transform)     // eigenes Muster (gibt url(#…) zurück)
//   svgOpen: S.svgAttrs (Schrift), erstes Kind S.background(W, H), vor </svg> S.defs()
// Farben stehen als Attribut (Druck, Bild ohne CSS). Im dunklen Farbschema der App bleiben die Papierstile
// (Lehrbuch, Sepia, Tusche) hell auf ihrem Papier; nur „Einfach“ und „Schraffur“ passt css/schaler.css an
// (Klasse sk-paperstyle am <svg> schaltet die Anpassung ab).

export const SKETCH_STYLES = ['simple', 'hatch', 'book', 'sepia', 'accent'];
export const DEFAULT_SKETCH_STYLE = 'hatch';
export const SKETCH_STYLE_KEY = 'schaler-sketch-style';

const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
// Times New Roman hat Tabellenziffern (Georgia nicht); gilt auch für den Druck
const SERIF = "'Times New Roman', Times, 'Liberation Serif', 'Nimbus Roman', serif";

// Grundfarben (Stil „Schraffur“, hell); die anderen Stile überschreiben einzelne Werte
const BASE = {
  ink: '#1f2933', // Linien, Beschriftung
  muted: '#526071', // Nebentexte, Hilfslinien
  paper: '#ffffff', // Papier, Saum und Schilder hinter Text
  guide: '#cbd5e1',
  concrete: '#e4e7eb',
  concreteLine: '#4b5563',
  concreteOld: '#d3d8de',
  wood: '#ecd3a3',
  woodFace: '#f6ead0',
  woodLine: '#8a6a3a',
  plywood: '#e9c98f',
  steel: '#9aa7b8',
  steelView: '#dbe1e8',
  steelLine: '#334155',
  soil: '#efe2bf',
  soilLine: '#5c4708',
  rock: '#e9dfcc',
  rockLine: '#6b5a3e',
  shotcrete: '#dcd7cb', // Spritzbeton, etwas wärmer als Beton
  water: '#1d6fb8',
  ground: '#5c4708', // Gelände, Erdkamm
  load: '#2563eb', // Frischbetondruck
  earth: '#c2410c', // Erddruck
  react: '#b91c1c', // Lagerkräfte, Anker
  brace: '#7c3aed', // Stützbock, Spriess
  up: '#15803d', // Auftrieb, nach oben
  shear: '#0f766e',
  moment: '#c2410c',
  defl: '#7c3aed',
};

// Stile: colors überschreibt BASE; paper: Papierstil (Boden und Flächen auf Papier statt getönt), bg: Papierfarbe
// als Hintergrund der ganzen Skizze, font, italic: Formelzeichen kursiv, lw: Linienstärken, sig: Farbe der
// Signaturen (Boden, Holz), sigOp: deren Deckkraft, tint: Tönung unter Schraffuren der Kraftflächen,
// steelSolid: Stahl im Schnitt geschwärzt, hatched: Materialschraffuren
// Linienhierarchie wie auf einem Bauplan (Wunsch des Nutzers, 22.12.2026, Vorbild Grundbauer): geschnittene Bauteile
// und Umrisse kräftig (cut), Gelände (ground) und sichtbare Kanten (edge) mittel, Masslinien (dim), Hilfslinien (ext),
// feine Kanten (thin) und Schraffuren (hatch) dünn. In px der gezeichneten Skizze.
const LW = { cut: 2.4, ground: 1.7, edge: 1.2, thin: 0.6, dim: 0.75, ext: 0.5, hatch: 0.5, hidden: '5 3', axis: '12 3 2 3' };
const DEFS = {
  simple: {
    label: ['Einfach', 'Simple'], hint: ['Farbflächen', 'colour fills'],
    hatched: false, paper: false, bg: false, font: SANS, italic: false, sig: BASE.soilLine, sigOp: 0.5, tint: 0.18, steelSolid: false,
    lw: { ...LW, cut: 1.9, ground: 1.5, edge: 1.05 }, colors: {},
  },
  hatch: {
    label: ['Schraffur', 'Hatching'], hint: ['farbig, Schraffuren wie im Plan', 'colour, hatching as on drawings'],
    hatched: true, paper: false, bg: false, font: SANS, italic: true, sig: '#5c4708', sigOp: 0.62, tint: 0.07, steelSolid: false,
    lw: LW, colors: {},
  },
  book: {
    label: ['Lehrbuch', 'Textbook'], hint: ['schwarzweiss, Serifenschrift', 'black and white, serif'],
    hatched: true, paper: true, bg: true, font: SERIF, italic: true, sig: '#1f2933', sigOp: 0.72, tint: 0, steelSolid: true,
    lw: { ...LW, cut: 2.5, ground: 1.8, edge: 1.15 },
    colors: { concrete: '#ffffff', concreteLine: '#1f2933', concreteOld: '#f1f1f1', wood: '#ffffff', woodFace: '#ffffff', woodLine: '#1f2933', plywood: '#ffffff', steel: '#1f2933', steelView: '#ffffff', steelLine: '#1f2933', soil: '#ffffff', soilLine: '#1f2933', rock: '#ffffff', rockLine: '#1f2933', shotcrete: '#ffffff', ground: '#1f2933', load: '#2f4f86', earth: '#9a3a34', react: '#9a3a34', brace: '#1f2933', up: '#2f6f4a', shear: '#285e63', moment: '#8a4a22', defl: '#5d4b8c', water: '#2f5f8f' },
  },
  sepia: {
    label: ['Sepia', 'Sepia'], hint: ['getöntes Papier, braune Tinte', 'tinted paper, brown ink'],
    hatched: true, paper: true, bg: true, font: SERIF, italic: true, sig: '#3b2a1a', sigOp: 0.72, tint: 0, steelSolid: true,
    lw: { ...LW, cut: 2.5, ground: 1.8, edge: 1.15 },
    colors: { ink: '#3b2a1a', muted: '#7a6650', paper: '#f6eedb', guide: '#cdbf9f', concrete: '#f6eedb', concreteLine: '#3b2a1a', concreteOld: '#ece0c4', wood: '#f6eedb', woodFace: '#f6eedb', woodLine: '#3b2a1a', plywood: '#f6eedb', steel: '#3b2a1a', steelView: '#f6eedb', steelLine: '#3b2a1a', soil: '#f6eedb', soilLine: '#3b2a1a', rock: '#f6eedb', rockLine: '#3b2a1a', shotcrete: '#f6eedb', ground: '#3b2a1a', load: '#3f5f84', earth: '#8f3b2e', react: '#8f3b2e', brace: '#3b2a1a', up: '#4d6b3a', shear: '#2f5d58', moment: '#8a4f24', defl: '#6b4f7a', water: '#3f6f94' },
  },
  accent: {
    label: ['Tusche', 'Ink'], hint: ['Schnitt schwarzweiss, Kräfte farbig', 'section in ink, forces in colour'],
    hatched: true, paper: true, bg: true, font: SANS, italic: true, sig: '#1f2933', sigOp: 0.85, tint: 0.13, steelSolid: true,
    lw: { ...LW, cut: 2.9, ground: 2.0, edge: 1.4, thin: 0.7, dim: 0.85, ext: 0.6, hatch: 0.65 },
    colors: { concrete: '#ffffff', concreteLine: '#1f2933', concreteOld: '#eceef1', wood: '#ffffff', woodFace: '#ffffff', woodLine: '#1f2933', plywood: '#ffffff', steel: '#1f2933', steelView: '#ffffff', steelLine: '#1f2933', soil: '#ffffff', soilLine: '#1f2933', rock: '#ffffff', rockLine: '#1f2933', shotcrete: '#ffffff', ground: '#1f2933', brace: '#1f2933' },
  },
};
export const SKETCH_STYLE_DEFS = DEFS;

// ---------- gewählter Stil (Einstellung im Browser) ----------
let current = DEFAULT_SKETCH_STYLE;
export const sketchStyle = () => current;
export function setSketchStyle(style, { store = true } = {}) {
  current = SKETCH_STYLES.includes(style) ? style : DEFAULT_SKETCH_STYLE;
  if (store) {
    try { window.localStorage.setItem(SKETCH_STYLE_KEY, current); } catch { /* ohne Speicher */ }
  }
  return current;
}
export function loadSketchStyle() {
  let v = null;
  try { v = window.localStorage.getItem(SKETCH_STYLE_KEY); } catch { /* ohne Speicher */ }
  return setSketchStyle(v, { store: false });
}

const r1 = (v) => Math.round(v * 10) / 10;

// ---------- Werkzeugkasten einer Skizze ----------
// id: Kennung der Skizze (Muster-IDs eindeutig, auch bei mehreren Skizzen auf einer Seite); style: sonst der gewählte
export function sketchKit(id, style = current) {
  const key = SKETCH_STYLES.includes(style) ? style : DEFAULT_SKETCH_STYLE;
  const def = DEFS[key];
  const pal = { ...BASE, ...def.colors };
  const lw = def.lw;
  const pats = new Map();
  const prefix = `skp-${key}-${String(id).replace(/[^A-Za-z0-9_-]/g, '')}`;
  const pattern = (name, w, h, body, transform = '') => {
    const pid = `${prefix}-${name}`;
    if (!pats.has(pid)) pats.set(pid, `<pattern id="${pid}" width="${r1(w)}" height="${r1(h)}" patternUnits="userSpaceOnUse"${transform ? ` patternTransform="${transform}"` : ''}>${body}</pattern>`);
    return `url(#${pid})`;
  };
  // parallele Linien: waagrecht (0), senkrecht (90), schräg (45, −45)
  const lines = (name, color, gap, width, angle = 0, opacity = 1) => pattern(name, gap, gap,
    `<line x1="-1" y1="${r1(gap / 2)}" x2="${r1(gap + 1)}" y2="${r1(gap / 2)}" stroke="${color}" stroke-width="${width}"${opacity < 1 ? ` stroke-opacity="${opacity}"` : ''}/>`, angle ? `rotate(${angle})` : '');
  const sig = def.sig;
  const sigOp = def.sigOp;
  const dot = (t, x, y, r = 0.85) => `<circle cx="${r1(x * t)}" cy="${r1(y * t)}" r="${r}" fill="${sig}" fill-opacity="${sigOp}"/>`;
  const ring = (t, x, y, r) => `<circle cx="${r1(x * t)}" cy="${r1(y * t)}" r="${r}" fill="none" stroke="${sig}" stroke-width="${lw.hatch + 0.25}" stroke-opacity="${sigOp}"/>`;
  const dash = (x1, y1, x2, y2, color = sig, op = sigOp) => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${lw.hatch + 0.25}" stroke-opacity="${op}" stroke-linecap="round"/>`;

  // Fläche je Material: Wert für das Attribut fill (Farbe oder url(#Muster)). Schraffur-Stile legen das Muster über
  // die Grundfarbe: base(material) zeichnet man darunter (siehe area()).
  const flat = {
    concrete: pal.concrete, concreteOld: pal.concreteOld, concreteView: pal.concrete, timber: pal.wood, timberLong: pal.woodFace,
    plywood: pal.plywood, steel: def.steelSolid ? pal.steel : pal.steel, steelView: pal.steelView, soil: pal.soil, gravel: pal.soil,
    clay: pal.soil, fill: pal.soil, rock: pal.rock, shotcrete: pal.shotcrete, lean: pal.shotcrete, water: pal.water,
  };
  const hatchOf = {
    // SIA 400: Beton im Schnitt weite Kreuzschraffur ±45°
    concrete: () => pattern('beton', 10, 10, `<path d="M-1,5H11M5,-1V11" fill="none" stroke="${pal.concreteLine}" stroke-width="${lw.hatch}"/>`, 'rotate(45)'),
    concreteOld: () => pattern('bestand', 7, 7, `<path d="M-1,3.5H8M3.5,-1V8" fill="none" stroke="${pal.concreteLine}" stroke-width="${lw.hatch}"/>`, 'rotate(45)'),
    concreteView: () => null,
    // Holz im Querschnitt: Jahresringe (Bögen) wie DIN 1356
    timber: () => pattern('holzq', 18, 18, `<path d="M0,18A18,18 0 0 1 18,0M0,12A12,12 0 0 1 12,0M0,6A6,6 0 0 1 6,0" fill="none" stroke="${pal.woodLine}" stroke-width="${lw.hatch}" stroke-opacity="0.8"/>`),
    // Holz längs: Faserlinien, leicht versetzt
    timberLong: () => pattern('holzl', 46, 8, `<path d="M0,2H30M14,6H46" fill="none" stroke="${pal.woodLine}" stroke-width="${lw.hatch}" stroke-opacity="0.55" stroke-linecap="round"/>`),
    // Mehrschichtplatte: feine Lagen längs
    plywood: () => lines('platte', pal.woodLine, 2.6, lw.hatch * 0.8, 90, 0.7),
    steel: () => (def.steelSolid ? null : pattern('stahl', 4, 4, `<path d="M-1,2H5" stroke="${pal.steelLine}" stroke-width="${lw.hatch}"/>`, 'rotate(45)')),
    steelView: () => null,
    soil: () => { const t = 24; return pattern('sand', t, t, [[0.12, 0.18], [0.58, 0.08], [0.85, 0.36], [0.36, 0.44], [0.08, 0.7], [0.62, 0.66], [0.9, 0.88], [0.34, 0.9]].map((p) => dot(t, ...p)).join('')); },
    gravel: () => { const t = 28; return pattern('kies', t, t, [[0.2, 0.24, 2.6], [0.68, 0.16, 2], [0.44, 0.56, 2.9], [0.84, 0.62, 2.1], [0.16, 0.8, 2.2], [0.62, 0.88, 1.8]].map((p) => ring(t, ...p)).join('') + [[0.42, 0.2], [0.12, 0.5], [0.66, 0.4], [0.38, 0.86], [0.88, 0.9]].map((p) => dot(t, ...p)).join('')); },
    clay: () => { const w = 28; const h = 13; return pattern('ton', w, h, dash(2, h * 0.25, 13, h * 0.25) + dash(16, h * 0.75, w - 2, h * 0.75)); },
    fill: () => { const t = 26; return pattern('auff', t, t, dash(3, 5, 9, 3) + dash(15, 14, 21, 17) + ring(t, 0.3, 0.75, 1.8) + dot(t, 0.75, 0.35) + dot(t, 0.55, 0.85)); },
    rock: () => pattern('fels', 30, 24, `<path d="M3,6l7,-3M15,10l5,5M24,3l2,7M5,17l8,2M19,20l7,-3M11,1l-2,4" fill="none" stroke="${pal.rockLine}" stroke-width="${lw.hatch + 0.2}" stroke-linecap="round"/>`),
    // Spritzbeton: gespritzte Körnung – Punkte in drei Grössen, dazwischen kleine Kieskörner (Dreiecke). Punkte als
    // Striche der Länge 0 mit runder Kappe, damit sie im dunklen Farbschema mit der Linienfarbe umschlagen
    shotcrete: () => {
      const dots = (pts, d) => `<path d="${pts.map(([x, y]) => `M${x},${y}h0`).join('')}" stroke="${pal.concreteLine}" stroke-width="${d}" stroke-linecap="round" stroke-opacity="0.8"/>`;
      return pattern('spritz', 26, 22, dots([[2.5, 3], [15.5, 4.6], [12.4, 11.2], [2.8, 15.6], [22.4, 19.2], [24.4, 12.6]], 2)
        + dots([[22.5, 2.4], [5.2, 9.4], [9.2, 18.6], [19.6, 9.8], [16.4, 16.4]], 1.3)
        + dots([[9.5, 1.8], [13.6, 20.9], [7.3, 13.6], [20.4, 14.6], [0.9, 20.7], [18.2, 1.2], [5.6, 19.8]], 0.9)
        + `<path d="M6.2,4.4l1.4,2.4h-2.8ZM17.2,6.4l2.8,0.5l-1.8,2.1ZM10.2,16.8l1.7,-2.3l1.1,2.6ZM21.6,16.9l1.3,-2.3l1.3,2.2Z" fill="none" stroke="${pal.concreteLine}" stroke-width="${lw.hatch + 0.1}" stroke-linejoin="round"/>`);
    },
    // Magerbeton: feine Punkte, dicht genug für eine Schicht von wenigen Pixeln
    lean: () => pattern('mager', 15, 6, `<path d="M2,1.6h0M9.5,4.3h0M5.6,3.6h0M13,1.2h0" stroke="${pal.concreteLine}" stroke-width="1.2" stroke-linecap="round" stroke-opacity="0.75"/>`),
    water: () => pattern('wasser', 64, 18, `<path d="M4,4.5h13M38,13.5h10" fill="none" stroke="${pal.water}" stroke-width="${lw.hatch + 0.2}" stroke-opacity="0.6" stroke-linecap="round"/>`),
  };
  // Kraft- und Druckflächen: Schraffur in der Farbe der Grösse (angle 0 = waagrecht, d. h. senkrecht zu einer
  // senkrechten Wand); im Stil „Einfach“ Farbfläche
  const forceColors = { load: pal.load, earth: pal.earth, shear: pal.shear, moment: pal.moment, react: pal.react, brace: pal.brace, up: pal.up, water: pal.water, defl: pal.defl };
  const S = {
    style: key,
    def,
    pal,
    lw,
    font: def.font,
    hatched: def.hatched,
    paper: def.paper,
    italic: def.italic,
    svgClass: def.paper ? 'sk-paperstyle' : '',
    pattern,
    lines,
    // Grundfarbe eines Materials (unter der Schraffur)
    base: (material) => flat[material] || pal.paper,
    // Schraffur eines Materials oder null (Stil ohne Schraffur bzw. Material ohne Schraffur)
    hatch: (material) => (def.hatched && hatchOf[material] ? hatchOf[material]() : null),
    // Fläche eines Materials als SVG: Grundfarbe, darüber Schraffur, Umriss (stroke, width) – shape: 'rect' mit
    // { x, y, w, h } oder 'poly' mit points [[x, y], …] oder 'path' mit d; fill: eigene Grundfarbe statt der des
    // Materials (Bauteil in der Farbe des Herstellers, Schraffur bleibt die des Materials)
    area(material, shape, { stroke = null, width = null, cls = '', opacity = null, fill = null } = {}) {
      const geom = shape.d !== undefined ? ['path', `d="${shape.d}"`]
        : shape.points ? ['polygon', `points="${shape.points.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}"`]
          : ['rect', `x="${r1(shape.x)}" y="${r1(shape.y)}" width="${r1(Math.max(0, shape.w))}" height="${r1(Math.max(0, shape.h))}"`];
      const [tag, attrs] = geom;
      const c = cls ? ` class="${cls}"` : '';
      const baseFill = fill || S.base(material);
      const h = S.hatch(material);
      const sw = width === null ? lw.cut : width;
      const st = stroke === null ? (material.startsWith('steel') ? pal.steelLine : material.startsWith('timber') || material === 'plywood' ? pal.woodLine : material === 'rock' ? pal.rockLine : material.startsWith('concrete') ? pal.concreteLine : pal.ink) : stroke;
      return `<${tag}${c} ${attrs} fill="${baseFill}"${opacity !== null ? ` fill-opacity="${opacity}"` : ''}/>`
        + (h ? `<${tag}${c ? ` class="${cls}-hatch"` : ''} ${attrs} fill="${h}"/>` : '')
        + (st && sw ? `<${tag}${c ? ` class="${cls}-edge"` : ''} ${attrs} fill="none" stroke="${st}" stroke-width="${sw}" stroke-linejoin="round"/>` : '');
    },
    // Kraftfläche (Druckbild, Querkraft, Moment …): Farbfläche bzw. Tönung + Schraffur + kräftiger Umriss
    force(kind, shape, { angle = 0, cls = '', width = null } = {}) {
      const color = forceColors[kind] || pal.ink;
      const geom = shape.d !== undefined ? ['path', `d="${shape.d}"`]
        : ['polygon', `points="${shape.points.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}"`];
      const [tag, attrs] = geom;
      const c = cls ? ` class="${cls}"` : '';
      if (!def.hatched) return `<${tag}${c} ${attrs} fill="${color}" fill-opacity="${def.tint}" stroke="${color}" stroke-width="${width || lw.edge}" stroke-linejoin="round"/>`;
      return (def.tint ? `<${tag}${c} ${attrs} fill="${color}" fill-opacity="${def.tint}"/>` : '')
        + `<${tag}${c} ${attrs} fill="${lines(`f-${kind}-${angle}`, color, 5, lw.hatch + 0.15, angle)}" stroke="${color}" stroke-width="${width || lw.edge + 0.2}" stroke-linejoin="round"/>`;
    },
    // Erdkamm: kurze Schrägstriche unter einer Geländelinie (y), von x0 bis x1; down = Striche nach unten
    comb(x0, x1, y, { step = 9, len = 5.5, down = true } = {}) {
      let d = '';
      for (let x = x0 + 4; x <= x1 - 4; x += step) d += `M${r1(x)},${r1(y + (down ? 1 : -1))} l-${len},${down ? len : -len}`;
      return `<path d="${d}" fill="none" stroke="${pal.ground}" stroke-width="${lw.hatch + 0.3}" stroke-opacity="0.8"/>`;
    },
    // Hintergrund (Papierstile): erstes Kind im <svg>
    background: (W, H) => (def.bg ? `<rect class="sk-paper-bg" x="0" y="0" width="${r1(W)}" height="${r1(H)}" fill="${pal.paper}"/>` : ''),
    // Attribute für <svg>: Schrift
    svgAttrs: () => `font-family="${def.font}"`,
    // Formelzeichen kursiv (nur der Buchstabe, Indizes gerade): z. B. S.sym('F', 'A')
    sym: (letter, index = '') => (def.italic ? `<tspan font-style="italic">${letter}</tspan>` : letter) + (index ? `<tspan dy="3" font-size="0.75em">${index}</tspan><tspan dy="-3">​</tspan>` : ''),
    // <defs> mit allen benutzten Mustern: vor </svg>
    defs: () => (pats.size ? `<defs>${[...pats.values()].join('')}</defs>` : ''),
  };
  return S;
}
