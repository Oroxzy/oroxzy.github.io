// Schaler – Eingabe des Grabenverbaus: Karten im Format von inputs.js (cardSpecs), in der Reihenfolge des
// Lösungswegs: Graben → Boden und Auflast → Lagen der Longarinen → Wand → Longarine und Spriess → Bemessung →
// Grundbruch. Die Liste der Lagen baut levelsHtml (Knöpfe add-level / del-level, trenchAction in trench.js).
import { plain, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import { STEEL_GRADES } from '../shared/steel-sections.js';
import { WALL_GRADES, POST_FAMILIES, WALER_FAMILIES, STRUT_FAMILIES, ROLLED_STRUT_FAMILIES, STRUT_FAMILY_NAMES, WALL_FAMILY_NAMES, wallFamilies, familyNames, strutKind, levelName } from './trench.js';
import { BOXES } from './trench-boxes.js';
import { CHANNEL_STRUTS, SLAB_PROPS, channelRangeText, TIMBER_STRUTS } from './trench-struts.js';

const num = (path, label, sym, unit, extra = {}) => ({ type: 'num', path, label, sym, unit, ...extra });
const sel = (path, label, options, extra = {}) => ({ type: 'select', path, label, options, ...extra });
const check = (path, label, extra = {}) => ({ type: 'check', path, label, ...extra });
const heading = (label, extra = {}) => ({ type: 'heading', label, ...extra });

const isTrench = (m) => m.mode === 'trench';
const isSheet = (m) => m.trench.wall === 'sheet';
const isBox = (m) => m.trench.wall === 'box';
const notBox = (m) => isTrench(m) && !isBox(m);
const isPit = (m) => isTrench(m) && m.trench.layout === 'pit';
const isDitch = (m) => notBox(m) && m.trench.layout !== 'pit';
// Spriess: Rohr bzw. Walzprofil (Knicknachweis), Kanalstrebe (Last aus der Prüfung) oder Deckenstütze (nicht zugelassen)
const strutIs = (kind) => (m) => strutKind(m.trench.strut.family) === kind;
const isRolledStrut = strutIs('rolled');
const fmKN = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const fm = (v) => v.toFixed(2);
// Verbaubox: Systeme nach Namen, Plattenlängen mit L_c bzw. R_k, Grundplatten mit h_c, Aufsatzplatten
const boxSys = (m) => BOXES[m.trench.box.type];
const boxTypeOptions = () => Object.entries(BOXES).sort(([, a], [, b]) => L(...a.name).localeCompare(L(...b.name), 'de')).map(([id, x]) => [id, `${L(...x.name)} (${L('bis', 'up to')} ${fm(x.maxDepth)} m)`]);
const boxLengthOptions = (m) => boxSys(m).lengths.map((x) => [String(x.L), `L = ${fm(x.L)} m${x.Lc ? ` (${L('Rohrdurchlass', 'pipe clearance')} ${fm(x.Lc)} m)` : ''}`]);
const boxBaseOptions = (m) => boxSys(m).base.map((x) => [String(x.H), `H = ${fm(x.H)} m (${L('Durchlasshöhe', 'clearance height')} ${fm(x.hc)} m)`]);
const boxTopOptions = (m) => [['0', L('keine', 'none')], ...boxSys(m).top.map((H) => [String(H), `${fm(H)} m`])];
const names = (kind, family) => familyNames(kind, family).map((n) => [n, n]);
const grades = (list) => Object.keys(list).map((g) => [g, `${g} (fy = ${list[g]} N/mm²)`]);

export function trenchCards() {
  return [
    {
      id: 'trenchCard',
      title: (m) => (isPit(m) ? L('Baugrube', 'Excavation pit') : L('Graben', 'Trench')),
      show: isTrench,
      help: (m) => (isPit(m)
        ? L('Einseitige Baugrube: eine Verbauwand mit Longarinen, schräg abgestützt mit Steifen auf Betonfundamenten (Widerlager) in der Sohle.', 'One-sided excavation pit: one retaining wall with walers, braced by inclined rakers bearing on concrete footings (abutments) in the base.')
        : isBox(m)
        ? L('Graben mit Verbaubox: Platten mit eingebauten Streben bzw. Spindeln, von der Sohle bis über das Gelände.', 'Trench with a trench box: plates with built-in struts or spindles, from the base up to above ground.')
        : L('Graben mit senkrechter Spriessung: Wand aus Kanaldielen, Spundbohlen oder als Rühlwand, gehalten von Longarinen (Gurten) und Spriessen.', 'Trench with vertical shoring: wall of trench sheets, sheet piles or a soldier pile wall, held by walers and struts.')),
      fields: [
        sel('trench.layout', L('Querschnitt', 'Cross-section'), [['trench', L('Graben: zwei Wände, Spriesse', 'Trench: two walls, struts')], ['pit', L('Baugrube einseitig: Schrägsteifen auf Fundamenten', 'One-sided pit: rakers on footings')]]),
        sel('trench.wall', L('Wand', 'Wall'), [], { optionsOf: (m) => [['sheet', L('Kanaldielen oder Spundwand', 'Trench sheets or sheet piles')], ['soldier', L('Rühlwand (Träger mit Ausfachung)', 'Soldier pile wall (piles with lagging)')], ...(isPit(m) ? [] : [['box', L('Verbaubox (Platten mit Streben)', 'Trench box (plates with struts)')]])] }),
        num('trench.h', L('Grabentiefe ab Gelände', 'Trench depth below ground'), 'h', 'm', { show: (m) => !isPit(m) }),
        num('trench.h', L('Tiefe der Baugrube ab Gelände', 'Pit depth below ground'), 'h', 'm', { key: 'trench.pitDepth', show: isPit }),
        num('trench.top', L('Wand über Gelände', 'Wall above ground'), '', 'm', { show: notBox }),
        num('trench.width', L('Lichte Grabenbreite', 'Clear trench width'), 'b', 'm', { show: isDitch }),
        num('trench.width', L('Breite der Baugrube vor der Wand', 'Pit width in front of the wall'), 'B', 'm', { key: 'trench.pitWidth', show: isPit }),
        num('trench.width', L('Lichte Breite zwischen den Platten', 'Clear width between the plates'), 'b', 'm', { key: 'trench.boxWidth', show: isBox }),
        sel('trench.foot', L('Fuss der Wand an der Sohle', 'Toe of the wall at the base'), [['free', L('frei (Kragarm unter der untersten Lage)', 'free (cantilever below the lowest level)')], ['pinned', L('gelenkig gestützt', 'pinned')], ['fixed', L('eingespannt (Rühlwandträger)', 'fixed (soldier pile)')]], { show: notBox }),
      ],
    },
    {
      id: 'trenchSoilCard',
      title: L('Boden und Auflast', 'Soil and surcharge'),
      show: isTrench,
      fields: [
        num('trench.gamma', L('Wichte des Bodens', 'Unit weight of the soil'), 'γ', 'kN/m³'),
        sel('trench.kMode', L('Erddruckbeiwert', 'Earth pressure coefficient'), [['phi', L('aus dem Reibungswinkel', 'from the friction angle')], ['k', L('direkt eingeben', 'enter directly')]]),
        num('trench.phi', L('Reibungswinkel', 'Friction angle'), 'φ', '°', { show: (m) => m.trench.kMode === 'phi' }),
        num('trench.kah', L('Erddruckbeiwert', 'Earth pressure coefficient'), 'K<sub>ah</sub>', '', { show: (m) => m.trench.kMode === 'k' }),
        num('trench.p', L('Auflast neben dem Graben', 'Surcharge beside the trench'), 'p', 'kN/m²', { show: (m) => !isPit(m) }),
        num('trench.p', L('Auflast hinter der Wand', 'Surcharge behind the wall'), 'p', 'kN/m²', { key: 'trench.pitP', show: isPit }),
        { type: 'note', text: () => L('Erddruck nach Lehmann: e_ah = (0.65 · γ · h + 1.3 · p) · K_ah, als Rechteck von Gelände bis Sohle.', 'Earth pressure after Lehmann: e_ah = (0.65 · γ · h + 1.3 · p) · K_ah, as a rectangle from ground level to the base.') },
      ],
    },
    {
      id: 'trenchLevelsCard',
      title: L('Lagen der Longarinen', 'Waler levels'),
      show: notBox,
      help: (m) => (isPit(m) ? L('Tiefe ab Gelände; über Gelände negativ. Je Lage eine Schrägsteife zum Fundament.', 'Depth below ground; negative above ground. One raker per level down to the footing.') : L('Tiefe ab Gelände; über Gelände negativ (z. B. −0.10 m am Wandkopf).', 'Depth below ground; negative above ground (e.g. −0.10 m at the top of the wall).')),
      fields: [],
      extra: levelsHtml,
    },
    {
      id: 'trenchWallCard',
      title: (m) => (isBox(m) ? L('Verbaubox', 'Trench box') : isSheet(m) ? L('Dielen / Spundwand', 'Sheets / sheet piles') : L('Rühlwandträger', 'Soldier piles')),
      show: isTrench,
      help: (m) => (isBox(m) ? L('Werte nach den Herstellertabellen (Quellen unten). Die Strebe wählt die App nach der lichten Breite.', 'Values from the manufacturer tables (sources below). The app chooses the strut from the clear width.') : ''),
      fields: [
        sel('trench.box.type', L('System', 'System'), [], { show: isBox, optionsOf: boxTypeOptions }),
        sel('trench.box.L', L('Plattenlänge', 'Plate length'), [], { show: isBox, optionsOf: boxLengthOptions }),
        sel('trench.box.H', L('Grundplatte', 'Base plate'), [], { show: isBox, optionsOf: boxBaseOptions }),
        sel('trench.box.top', L('Aufsatzplatte', 'Top plate'), [], { show: (m) => isBox(m) && boxSys(m).top.length > 0, optionsOf: boxTopOptions }),
        sel('trench.sheet.family', L('Reihe', 'Series'), wallFamilies().map((fam) => [fam, L(...WALL_FAMILY_NAMES[fam])]), { show: isSheet }),
        sel('trench.sheet.profile', L('Profil', 'Section'), [], { show: isSheet, optionsOf: (m) => names('sheet', m.trench.sheet.family) }),
        sel('trench.sheet.grade', L('Stahlsorte', 'Steel grade'), grades(WALL_GRADES), { show: isSheet }),
        sel('trench.post.family', L('Reihe', 'Series'), POST_FAMILIES.map((x) => [x, x]), { show: (m) => m.trench.wall === 'soldier' }),
        sel('trench.post.profile', L('Profil', 'Section'), [], { show: (m) => m.trench.wall === 'soldier', optionsOf: (m) => names('rolled', m.trench.post.family) }),
        num('trench.post.spacing', L('Trägerabstand (Einflussbreite)', 'Pile spacing (tributary width)'), 'b<sub>T</sub>', 'm', { show: (m) => m.trench.wall === 'soldier' }),
      ],
    },
    {
      id: 'trenchWalerCard',
      title: (m) => (isPit(m) ? L('Longarine und Schrägsteife', 'Waler and raker') : L('Longarine und Spriess', 'Waler and strut')),
      show: notBox,
      fields: [
        num('trench.waler.a', L('Spriessabstand', 'Strut spacing'), 'a', 'm', { show: (m) => !isPit(m) }),
        num('trench.waler.a', L('Steifenabstand längs der Wand', 'Raker spacing along the wall'), 'a', 'm', { key: 'trench.rakerSpacing', show: isPit }),
        num('trench.waler.n', L('Felder der Longarine', 'Spans of the waler'), 'n', '', { int: true }),
        num('trench.waler.cL', L('Kragarm links', 'Cantilever left'), 'c<sub>l</sub>', 'm'),
        num('trench.waler.cR', L('Kragarm rechts', 'Cantilever right'), 'c<sub>r</sub>', 'm'),
        sel('trench.waler.family', L('Reihe Longarine', 'Waler series'), WALER_FAMILIES.map((x) => [x, x])),
        sel('trench.waler.profile', L('Profil Longarine', 'Waler section'), [], { optionsOf: (m) => names('rolled', m.trench.waler.family) }),
        num('trench.waler.count', L('Profile nebeneinander (z. B. 2 × UPN)', 'Sections side by side (e.g. 2 × UPN)'), 'n', L('Stück', 'pcs'), { int: true }),
        heading(L('Spriess', 'Strut'), { show: (m) => !isPit(m) }),
        heading(L('Schrägsteife (Stahlträger oder Rohr)', 'Raker (steel beam or tube)'), { key: 'trench.rakerHead', show: isPit }),
        // Baugrube: Kanalstrebe und Deckenstütze ausgegraut (normalizeTrench setzt dort ein Rohr)
        sel('trench.strut.family', L('Reihe', 'Series'), [], { optionsOf: (m) => STRUT_FAMILIES.map((x) => [x, STRUT_FAMILY_NAMES[x] ? L(...STRUT_FAMILY_NAMES[x]) : x, isPit(m) && !ROLLED_STRUT_FAMILIES.includes(x)]) }),
        sel('trench.strut.profile', L('Profil', 'Section'), [], { show: isRolledStrut, optionsOf: (m) => names('rolled', m.trench.strut.family) }),
        sel('trench.strut.profile', L('Grösse (Länge, zulässige Kraft)', 'Size (length, permissible force)'), [], { key: 'trench.channelSize', show: strutIs('channel'), optionsOf: () => CHANNEL_STRUTS.map((x) => [x.name, L(`${x.name} · ${channelRangeText(x)} · zul. ${fmKN(x.Fzul)} kN`, `${x.name.replace(/Gr\. (\w+)$/, (g, n) => `${g} (size ${n})`)} · ${channelRangeText(x)} · perm. ${fmKN(x.Fzul)} kN`)]) }),
        { type: 'note', show: strutIs('channel'), text: () => L('Kanalstrebe nach DIN 4124, typgeprüft: zulässige Kraft F_zul aus der Herstelleranleitung (Gebrauchslast), kein Knicknachweis aus Profilwerten. Die Grösse muss zur Länge von Longarine zu Longarine passen.', 'Trench strut to DIN 4124, type-tested: permissible force F_lim from the manufacturer’s instructions (working load), no buckling check from section values. The size must fit the length from waler to waler.') },
        sel('trench.strut.profile', L('Querschnitt', 'Section'), [], { key: 'trench.timberSize', show: strutIs('timber'), optionsOf: () => TIMBER_STRUTS.map((x) => [x.name, x.shape === 'round' ? L(`${x.name} cm (Zopf)`, `${x.name.replace('Rundholz', 'Round timber')} cm (top end)`) : L(`${x.name} cm`, `${x.name.replace('Kantholz', 'Squared timber')} cm`)]) }),
        { type: 'note', show: strutIs('timber'), text: () => L('Nadelholz C24, Knicknachweis nach EN 1995-1-1 (k_c). Im Graben feucht: Nutzungsklasse 3, Lasteinwirkungsdauer „mittel“ (1 Woche bis 6 Monate), also k_mod = 0.65 und γ_M = 1.3. Rundholz: d = kleinster Durchmesser (Zopf).', 'Softwood C24, buckling check to EN 1995-1-1 (k_c). Wet in the trench: service class 3, load duration “medium” (1 week to 6 months), so k_mod = 0.65 and γ_M = 1.3. Round timber: d = smallest diameter (top end).') },
        sel('trench.strut.profile', L('Stütze', 'Prop'), [], { key: 'trench.propType', show: strutIs('prop'), optionsOf: () => SLAB_PROPS.map((x) => [x.name, x.name]) }),
        { type: 'note', show: strutIs('prop'), text: () => L('Deckenstützen nach EN 1065 sind vom Hersteller nur lotrecht zugelassen. Als Spriess rechnet die App sie nicht – sie zeigt nur, warum.', 'Slab props to EN 1065 are approved by the manufacturer for vertical use only. The app does not calculate them as a strut – it only shows why.') },
        num('trench.strut.alpha', L('Neigung des Spriesses', 'Strut inclination'), 'α', '°', { show: (m) => !isPit(m) }),
        check('trench.strut.buckling', L('Knicken nachweisen', 'Check buckling'), { show: isRolledStrut }),
        num('trench.strut.lk', L('Knicklänge (leer = Spriesslänge zwischen den Longarinen)', 'Buckling length (empty = strut length between the walers)'), 'l<sub>K</sub>', 'm', { nullable: true, placeholder: L('= Spriesslänge', '= strut length'), show: (m) => ((isRolledStrut(m) && m.trench.strut.buckling) || strutIs('timber')(m)) && !isPit(m) }),
        num('trench.strut.lk', L('Knicklänge (leer = Steifenlänge)', 'Buckling length (empty = raker length)'), 'l<sub>K</sub>', 'm', { key: 'trench.rakerLk', nullable: true, placeholder: L('= Länge', '= length'), show: (m) => m.trench.strut.buckling && isPit(m) }),
        // TB4: nur die Stahlteile nennen, für die die Sorte gilt (Kanaldielen haben ihr eigenes Feld; Holz, Kanalstrebe
        // und Deckenstütze rechnen nicht mit f_y)
        ...[[true, true], [true, false], [false, true], [false, false]].map(([post, steel]) => sel('trench.grade',
          post ? (steel ? L('Stahlsorte Träger, Longarine, Spriess', 'Steel grade of piles, waler and strut') : L('Stahlsorte Träger und Longarine', 'Steel grade of piles and waler'))
            : steel ? L('Stahlsorte Longarine und Spriess', 'Steel grade of waler and strut') : L('Stahlsorte Longarine', 'Steel grade of the waler'),
          grades(STEEL_GRADES), { key: post && steel ? undefined : `trench.grade-${post ? 'p' : ''}${steel ? 's' : ''}`, show: (m) => !isPit(m) && (m.trench.wall === 'soldier') === post && (strutKind(m.trench.strut.family) === 'rolled') === steel })),
        sel('trench.grade', L('Stahlsorte Träger, Longarine, Steife', 'Steel grade of piles, waler and raker'), grades(STEEL_GRADES), { key: 'trench.pitGrade', show: (m) => isPit(m) && m.trench.wall === 'soldier' }),
        sel('trench.grade', L('Stahlsorte Longarine und Steife', 'Steel grade of waler and raker'), grades(STEEL_GRADES), { key: 'trench.pitGrade-s', show: (m) => isPit(m) && m.trench.wall !== 'soldier' }),
      ],
    },
    {
      id: 'trenchAbutCard',
      title: L('Schrägsteifen und Widerlager', 'Rakers and abutment'),
      show: isPit,
      help: L('Jede Steife hat ihr eigenes Betonfundament in der Sohle, alle Steifen sind gleich geneigt. Die Steife drückt auf eine Lagerfläche rechtwinklig zu ihr an der wandseitigen Oberkante.', 'Each raker has its own concrete footing in the base, all rakers are equally inclined. The raker presses on a bearing face perpendicular to it at the top edge facing the wall.'),
      fields: [
        sel('trench.rake.mode', L('Lage des Fundaments', 'Position of the footing'), [['alpha', L('aus der Neigung der Steifen', 'from the inclination of the rakers')], ['dist', L('Abstand Wand – Fundament der untersten Steife', 'distance wall – footing of the lowest raker')]]),
        num('trench.rake.alpha', L('Neigung der Steifen (alle gleich)', 'Inclination of the rakers (all equal)'), 'α', '°', { show: (m) => m.trench.rake.mode === 'alpha' }),
        num('trench.rake.dist', L('Abstand Wand – Vorderkante des untersten Fundaments', 'Distance wall – front of the lowest footing'), 'c', 'm', { show: (m) => m.trench.rake.mode === 'dist' }),
        heading(L('Betonfundament', 'Concrete footing')),
        num('trench.abut.l', L('Länge in Steifenrichtung', 'Length in raker direction'), 'l<sub>F</sub>', 'm'),
        num('trench.abut.b', L('Breite längs der Wand', 'Width along the wall'), 'b<sub>F</sub>', 'm'),
        num('trench.abut.d', L('Höhe', 'Height'), 'd<sub>F</sub>', 'm'),
        num('trench.abut.emb', L('davon unter der Sohle', 'of which below the base'), 't<sub>F</sub>', 'm'),
        num('trench.abut.gc', L('Wichte des Betons', 'Unit weight of concrete'), 'γ<sub>c</sub>', 'kN/m³'),
        sel('trench.abut.deltaMode', L('Reibung in der Sohlfuge', 'Friction in the base joint'), [['phi', L('δ = φ (Ortbeton, wie DIN 1054)', 'δ = φ (cast in situ, as DIN 1054)')], ['input', L('δ eingeben (z. B. φcv nach EN 1997-1)', 'enter δ (e.g. φcv to EN 1997-1)')]]),
        num('trench.abut.delta', L('Reibungswinkel der Sohlfuge', 'Base friction angle'), 'δ', '°', { show: (m) => m.trench.abut.deltaMode === 'input' }),
        num('trench.abut.gRh', L('Teilbeiwert Gleiten', 'Partial factor for sliding'), 'γ<sub>R,h</sub>', ''),
        check('trench.abut.passive', L('Erdwiderstand vor dem eingebundenen Teil ansetzen', 'Include passive resistance in front of the embedded part')),
        num('trench.abut.gRe', L('Teilbeiwert Erdwiderstand', 'Partial factor for passive resistance'), 'γ<sub>R,e</sub>', '', { show: (m) => m.trench.abut.passive }),
        num('trench.abut.sigR', L('Sohlwiderstand (Bemessungswert, aus dem Baugrundgutachten)', 'Bearing resistance (design value, from the geotechnical report)'), 'σ<sub>R,d</sub>', 'kN/m²'),
      ],
    },
    {
      id: 'trenchDesignCard',
      title: L('Bemessung', 'Design'),
      show: isTrench,
      fields: [
        num('trench.gammaF', L('Lastbeiwert', 'Load factor'), 'γ<sub>F</sub>', ''),
        num('trench.gammaM', L('Widerstandsbeiwert Stahl', 'Resistance factor for steel'), 'γ<sub>M</sub>', '', { show: notBox }),
      ],
    },
    {
      id: 'trenchHeaveCard',
      title: L('Grundbruch', 'Base heave'),
      show: isTrench,
      help: L('Nur bei weichen bindigen Böden (Reibungswinkel unter 25°): Die Sohle bricht unter dem Gewicht der seitlichen Erdmassen auf.', 'Only for soft cohesive soils (friction angle below 25°): the base heaves under the weight of the soil beside the trench.'),
      fields: [
        check('trench.heave.on', L('Grundbruch nach Skempton nachweisen', 'Check base heave after Skempton')),
        num('trench.heave.c', L('Scherfestigkeit (Kohäsion)', 'Shear strength (cohesion)'), 'c', 'kN/m²', { show: (m) => m.trench.heave.on }),
        num('trench.heave.q', L('Last auf der Sohle', 'Load on the base'), 'q', 'kN/m²', { show: (m) => m.trench.heave.on }),
        sel('trench.heave.ncMode', L('Tragfähigkeitsbeiwert', 'Bearing capacity factor'), [['skempton', L('nach Skempton (langer Graben)', 'after Skempton (long trench)')], ['input', L('von Hand eingeben', 'enter by hand')]], { show: (m) => m.trench.heave.on }),
        num('trench.heave.nc', L('Tragfähigkeitsbeiwert', 'Bearing capacity factor'), 'N<sub>c</sub>', '', { show: (m) => m.trench.heave.on && m.trench.heave.ncMode === 'input' }),
        num('trench.heave.Freq', L('Geforderte Sicherheit', 'Required safety factor'), L('F<sub>erf</sub>', 'F<sub>req</sub>'), '', { show: (m) => m.trench.heave.on }),
      ],
    },
  ];
}

// Lagen der Longarinen: eine Zeile je Lage (A, B, C … von oben), Tiefe ab Gelände
function levelsHtml(model, raw) {
  const t = model.trench;
  const rows = t.levels.map((z, i) => {
    const path = `trench.levels.${i}`;
    const text = raw && raw[path] !== undefined ? raw[path] : plain(z);
    const name = levelName(i);
    return `<tr><td class="label strong">${name}</td><td><label class="sch-inline"><span class="sch-sym">z</span><input type="text" inputmode="decimal" autocomplete="off" data-path="${path}" data-unit="m" value="${escapeHtml(text)}" aria-label="${escapeHtml(L(`Lage ${name}: Tiefe ab Gelände in m`, `Level ${name}: depth below ground in m`))}"><span class="sch-unit">m</span></label></td><td class="tools"><button type="button" class="small icon" data-action="del-level" data-index="${i}" title="${escapeHtml(L('Lage entfernen', 'Remove level'))}" aria-label="${escapeHtml(L('Lage entfernen', 'Remove level'))}"${t.levels.length <= 1 ? ' disabled' : ''}>✕</button></td></tr>`;
  }).join('');
  return `<div class="sch-gurts"><div class="sch-gurts-head"><span>${escapeHtml(L('Lagen (von oben)', 'Levels (from the top)'))}</span><button type="button" class="small" data-action="add-level">${escapeHtml(L('+ Lage', '+ Level'))}</button></div><table class="grid sch-grid">${rows}</table></div>`;
}
