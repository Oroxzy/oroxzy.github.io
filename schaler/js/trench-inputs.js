// Schaler – Eingabe der Grabenspriessung: Karten im Format von inputs.js (cardSpecs), in der Reihenfolge des
// Lösungswegs: Graben → Boden und Auflast → Lagen der Longarinen → Wand → Longarine und Spriess → Bemessung →
// Grundbruch. Die Liste der Lagen baut levelsHtml (Knöpfe add-level / del-level, trenchAction in trench.js).
import { plain, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import { STEEL_GRADES } from '../shared/steel-sections.js';
import { WALL_GRADES, POST_FAMILIES, WALER_FAMILIES, STRUT_FAMILIES, WALL_FAMILY_NAMES, wallFamilies, familyNames } from './trench.js';
import { BOXES } from './trench-boxes.js';

const num = (path, label, sym, unit, extra = {}) => ({ type: 'num', path, label, sym, unit, ...extra });
const sel = (path, label, options, extra = {}) => ({ type: 'select', path, label, options, ...extra });
const check = (path, label, extra = {}) => ({ type: 'check', path, label, ...extra });
const heading = (label, extra = {}) => ({ type: 'heading', label, ...extra });

const isTrench = (m) => m.mode === 'trench';
const isSheet = (m) => m.trench.wall === 'sheet';
const isBox = (m) => m.trench.wall === 'box';
const notBox = (m) => isTrench(m) && !isBox(m);
const fm = (v) => v.toFixed(2);
// Verbaubox: Systeme nach Namen, Plattenlängen mit L_c bzw. R_k, Grundplatten mit h_c, Aufsatzplatten
const boxSys = (m) => BOXES[m.trench.box.type];
const boxTypeOptions = () => Object.entries(BOXES).sort(([, a], [, b]) => L(...a.name).localeCompare(L(...b.name), 'de')).map(([id, x]) => [id, `${L(...x.name)} (bis ${fm(x.maxDepth)} m)`]);
const boxLengthOptions = (m) => boxSys(m).lengths.map((x) => [String(x.L), `L = ${fm(x.L)} m${x.Lc ? ` (L_c = ${fm(x.Lc)} m)` : ''}`]);
const boxBaseOptions = (m) => boxSys(m).base.map((x) => [String(x.H), `H = ${fm(x.H)} m (h_c = ${fm(x.hc)} m)`]);
const boxTopOptions = (m) => [['0', L('keine', 'none')], ...boxSys(m).top.map((H) => [String(H), `${fm(H)} m`])];
const names = (kind, family) => familyNames(kind, family).map((n) => [n, n]);
const grades = (list) => Object.keys(list).map((g) => [g, `${g} (f_y = ${list[g]} N/mm²)`]);

export function trenchCards() {
  return [
    {
      id: 'trenchCard',
      title: L('Graben', 'Trench'),
      show: isTrench,
      help: (m) => (isBox(m)
        ? L('Graben mit Verbaubox: Platten mit eingebauten Streben bzw. Spindeln, von der Sohle bis über das Gelände.', 'Trench with a trench box: plates with built-in struts or spindles, from the base up to above ground.')
        : L('Graben mit senkrechter Spriessung: Wand aus Kanaldielen, Spundbohlen oder als Rühlwand, gehalten von Longarinen (Gurten) und Spriessen.', 'Trench with vertical shoring: wall of trench sheets, sheet piles or a soldier pile wall, held by walers and struts.')),
      fields: [
        sel('trench.wall', L('Wand', 'Wall'), [['sheet', L('Kanaldielen oder Spundwand', 'Trench sheets or sheet piles')], ['soldier', L('Rühlwand (Träger mit Ausfachung)', 'Soldier pile wall (piles with lagging)')], ['box', L('Verbaubox (Platten mit Streben)', 'Trench box (plates with struts)')]]),
        num('trench.h', L('Grabentiefe ab Gelände', 'Trench depth below ground'), 'h', 'm'),
        num('trench.top', L('Wand über Gelände', 'Wall above ground'), '', 'm', { show: notBox }),
        num('trench.width', L('Lichte Grabenbreite', 'Clear trench width'), 'b', 'm', { show: notBox }),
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
        num('trench.p', L('Auflast neben dem Graben', 'Surcharge beside the trench'), 'p', 'kN/m²'),
        { type: 'note', text: () => L('Erddruck nach Lehmann: e_ah = (0.65 · γ · h + 1.3 · p) · K_ah, als Rechteck von Gelände bis Sohle.', 'Earth pressure after Lehmann: e_ah = (0.65 · γ · h + 1.3 · p) · K_ah, as a rectangle from ground level to the base.') },
      ],
    },
    {
      id: 'trenchLevelsCard',
      title: L('Lagen der Longarinen', 'Waler levels'),
      show: notBox,
      help: L('Tiefe ab Gelände; über Gelände negativ (z. B. −0.10 m am Wandkopf).', 'Depth below ground; negative above ground (e.g. −0.10 m at the top of the wall).'),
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
      title: L('Longarine und Spriess', 'Waler and strut'),
      show: notBox,
      fields: [
        num('trench.waler.a', L('Spriessabstand', 'Strut spacing'), 'a', 'm'),
        num('trench.waler.n', L('Felder der Longarine', 'Spans of the waler'), 'n', '', { int: true }),
        num('trench.waler.cL', L('Kragarm links', 'Cantilever left'), 'c<sub>l</sub>', 'm'),
        num('trench.waler.cR', L('Kragarm rechts', 'Cantilever right'), 'c<sub>r</sub>', 'm'),
        sel('trench.waler.family', L('Reihe Longarine', 'Waler series'), WALER_FAMILIES.map((x) => [x, x])),
        sel('trench.waler.profile', L('Profil Longarine', 'Waler section'), [], { optionsOf: (m) => names('rolled', m.trench.waler.family) }),
        num('trench.waler.count', L('Profile nebeneinander (z. B. 2 × UPN)', 'Sections side by side (e.g. 2 × UPN)'), 'n', L('Stück', 'pcs'), { int: true }),
        heading(L('Spriess', 'Strut')),
        sel('trench.strut.family', L('Reihe Spriess', 'Strut series'), STRUT_FAMILIES.map((x) => [x, x === 'ROR' ? L('ROR Rundrohr', 'ROR circular tube') : x])),
        sel('trench.strut.profile', L('Profil Spriess', 'Strut section'), [], { optionsOf: (m) => names('rolled', m.trench.strut.family) }),
        num('trench.strut.alpha', L('Neigung des Spriesses', 'Strut inclination'), 'α', '°'),
        check('trench.strut.buckling', L('Knicken nachweisen', 'Check buckling')),
        num('trench.strut.lk', L('Knicklänge (leer = b / cos α)', 'Buckling length (empty = b / cos α)'), 'l<sub>K</sub>', 'm', { nullable: true, placeholder: '= b / cos α', show: (m) => m.trench.strut.buckling }),
        sel('trench.grade', L('Stahlsorte Träger, Longarine, Spriess', 'Steel grade piles, waler, strut'), grades(STEEL_GRADES)),
      ],
    },
    {
      id: 'trenchDesignCard',
      title: L('Bemessung', 'Design'),
      show: isTrench,
      fields: [
        num('trench.gammaF', L('Lastbeiwert', 'Load factor'), 'γ<sub>F</sub>', ''),
        num('trench.gammaM', L('Widerstandsbeiwert Stahl', 'Resistance factor steel'), 'γ<sub>M</sub>', '', { show: notBox }),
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
        sel('trench.heave.ncMode', L('Tragfähigkeitsbeiwert', 'Bearing capacity factor'), [['skempton', L('N_c nach Skempton (langer Graben)', 'N_c after Skempton (long trench)')], ['input', L('N_c eingeben', 'enter N_c')]], { show: (m) => m.trench.heave.on }),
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
    const name = String.fromCharCode(65 + i);
    return `<tr><td class="label strong">${name}</td><td><label class="sch-inline"><span class="sch-sym">z</span><input type="text" inputmode="decimal" autocomplete="off" data-path="${path}" data-unit="m" value="${escapeHtml(text)}" aria-label="${escapeHtml(L(`Lage ${name}: Tiefe ab Gelände in m`, `Level ${name}: depth below ground in m`))}"><span class="sch-unit">m</span></label></td><td class="tools"><button type="button" class="small icon" data-action="del-level" data-index="${i}" title="${escapeHtml(L('Lage entfernen', 'Remove level'))}" aria-label="${escapeHtml(L('Lage entfernen', 'Remove level'))}"${t.levels.length <= 1 ? ' disabled' : ''}>✕</button></td></tr>`;
  }).join('');
  return `<div class="sch-gurts"><div class="sch-gurts-head"><span>${escapeHtml(L('Lagen (von oben)', 'Levels (from the top)'))}</span><button type="button" class="small" data-action="add-level">${escapeHtml(L('+ Lage', '+ Level'))}</button></div><table class="grid sch-grid">${rows}</table></div>`;
}
