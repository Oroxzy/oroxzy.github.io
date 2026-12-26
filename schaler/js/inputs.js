// Schaler – Eingabe als Beschreibung (Felder mit Pfad im Modell, Einheit, Sichtbarkeit) und ihr HTML: links die
// Karten Bauteil, Frischbeton (Steiggeschwindigkeit, Kennwerte) und Gurte in der Reihenfolge des Lösungswegs, unter der Skizze die Schalungsteile entlang des Lastwegs (partsHtml).
// app.js baut beides neu, wenn sich Aufbau oder Sprache ändern; beim Tippen bleiben die Felder stehen.
import { plain, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import { getPath, BACK_BASES, topInput } from './model.js';
import { DIN_CLASS_IDS, rateMethod } from './pressure.js';
import { gurtName } from './formwork.js';
import { TIES, tieAllowed, BEAMS, SHEETS, ANCHOR_BASES, BRACE_FRAMES, PANELS, WALER_FAMILIES, walerNames, nm, panelStacks, stackText, usesPanel, MAKER_WALERS, WALER_MAKERS, makerWalerNames, isDokaWaler, dokaWalerRows, walerByElement } from './catalog.js';
import { consistencyName, subs } from './solution.js';
import { trenchCards } from './trench-inputs.js';

const num = (path, label, sym, unit, extra = {}) => ({ type: 'num', path, label, sym, unit, ...extra });
const sel = (path, label, options, extra = {}) => ({ type: 'select', path, label, options, ...extra });
const check = (path, label, extra = {}) => ({ type: 'check', path, label, ...extra });
const heading = (label, extra = {}) => ({ type: 'heading', label, ...extra });

const isPressure = (m) => m.mode === 'pressure';
const usesRate = (m) => isPressure(m) && rateMethod(m.pressure.method);
const isDin = (m) => m.pressure.method === 'din';
const isEs = (m) => m.pressure.method === 'es';
const isWall = (m) => m.pressure.plan.kind !== 'column';
const isDouble = (m) => m.system.kind === 'double';
const hasTies = (m) => m.system.kind === 'double' || m.system.kind === 'back';
const isBrace = (m) => m.system.kind === 'single';
// Dübel für die Rückverankerung: BACK_BASES in model.js (dort hält syncCatalog die Wahl in dieser Liste)
const baseText = (id) => `${nm(ANCHOR_BASES[id].name)} – ${ANCHOR_BASES[id].N} kN`;

// Karten: { id, title, show, help?, fields, extra? }
export function cardSpecs() {
  return [
    // 1. Bauteil: was geschalt wird (Grundriss, Höhe, Bauart) – gilt für Druck, Skizze, Anker und Ansicht
    {
      id: 'memberCard',
      title: L('Bauteil', 'Member'),
      show: isPressure,
      help: L('Die Teile der Schalung (Schalhaut, Träger, Gurte, Anker, Stützbock) wählst du unter der Skizze.', 'Choose the formwork parts (sheathing, beams, walers, ties, brace frame) below the sketch.'),
      fields: [
        sel('pressure.plan.kind', L('Bauteil', 'Member'), [['wall', L('Wand', 'Wall')], ['column', L('Stütze', 'Column')]]),
        // Stütze: nur zweihäuptig (einhäuptige Arten ausgegraut)
        sel('system.kind', L('Bauart', 'Type'), [], { optionsOf: (m) => { const col = m.pressure.plan.kind === 'column'; return [['double', L('zweihäuptig (Anker durch die Wand)', 'double-sided (ties through the wall)')], ['single', L('einhäuptig mit Stützbock', 'single-sided with brace frames'), col], ['back', L('einhäuptig, rückverankert in Fels oder Bestand', 'single-sided, anchored back into rock or existing concrete'), col]]; } }),
        num('pressure.plan.L', L('Länge des Betonierabschnitts', 'Length of the pour section'), 'L', 'm', { show: (m) => isWall(m) && m.pressure.method !== 'liquid' }),
        num('pressure.plan.L', L('Länge der Wand', 'Wall length'), 'L', 'm', { show: (m) => isWall(m) && m.pressure.method === 'liquid', key: 'L-liquid' }),
        num('pressure.plan.d', L('Wanddicke', 'Wall thickness'), 'd', 'm', { show: isWall }),
        num('pressure.plan.a', L('Seite', 'Side'), 'a', 'm', { show: (m) => !isWall(m) }),
        num('pressure.plan.b', L('Seite', 'Side'), 'b', 'm', { show: (m) => !isWall(m) }),
        num('pressure.H', L('Betonierhöhe', 'Pour height'), 'H', 'm', { show: (m) => m.pressure.method !== 'liquid' }),
        num('pressure.H', L('Schalungshöhe', 'Formwork height'), 'H', 'm', { show: (m) => m.pressure.method === 'liquid', key: 'H-liquid' }),
        num('pressure.top', L('Schalungshöhe (leer = H)', 'Formwork height (empty = H)'), 'H<sub>S</sub>', 'm', { nullable: true, placeholder: '= H', show: (m) => m.pressure.method !== 'liquid' && !usesPanel(m) }),
        { type: 'note', show: usesPanel, text: (m) => (isBrace(m)
          ? L(`Rahmenschalung ${nm(PANELS[m.system.panel.type].name)} mit Stützböcken: Riegel auf Höhe der Ankerlagen der Elemente tragen den Druck zu den Böcken. System, Aufbau, Riegel und Bock wählst du unter der Skizze.`, `Panel formwork ${nm(PANELS[m.system.panel.type].name)} with brace frames: walers at the tie levels of the panels carry the pressure to the frames. Choose system, arrangement, waler and frame below the sketch.`)
          : L(`Rahmenschalung ${nm(PANELS[m.system.panel.type].name)}: Die Anker sitzen an festen Stellen im Element, darum keine Gurte. System und Aufbau wählst du unter der Skizze.`, `Panel formwork ${nm(PANELS[m.system.panel.type].name)}: the ties sit at fixed positions in the panel, so there are no walers. Choose the system and arrangement below the sketch.`)) },
      ],
    },
    // 2. Frischbeton: Verfahren, dann wie im Lösungsweg erst die Steiggeschwindigkeit, dann die Kennwerte des Betons
    {
      id: 'concreteCard',
      title: (m) => (m.pressure.method === 'liquid' ? L('Flüssigkeit', 'Liquid') : L('Frischbeton', 'Fresh concrete')),
      show: isPressure,
      fields: [
        sel('pressure.method', L('Verfahren', 'Method'), [
          ['din', L('Frischbeton nach DIN 18218', 'Fresh concrete to DIN 18218')],
          ['es', L('Frischbeton nach Ertingshausen/Specht', 'Fresh concrete after Ertingshausen/Specht')],
          ['hydro', L('Frischbeton voll hydrostatisch', 'Fresh concrete fully hydrostatic')],
          ['liquid', L('Flüssigkeit (Wasser …)', 'Liquid (water …)')],
        ]),
        heading(L('Steiggeschwindigkeit', 'Rate of rise'), { show: usesRate }),
        sel('pressure.rate.mode', L('Angabe', 'Input'), [
          ['direct', L('v direkt', 'v directly')],
          ['output', L('aus Betonierleistung', 'from placing rate')],
          ['bucket', L('aus Kübel und Takt', 'from bucket and cycle')],
        ], { show: usesRate }),
        num('pressure.rate.v', L('Steiggeschwindigkeit', 'Rate of rise'), 'v', 'm/h', { show: (m) => usesRate(m) && m.pressure.rate.mode === 'direct' }),
        num('pressure.rate.Q', L('Betonierleistung', 'Placing rate'), 'Q<sub>b</sub>', 'm³/h', { show: (m) => usesRate(m) && m.pressure.rate.mode === 'output' }),
        num('pressure.rate.bucketVolume', L('Kübelinhalt', 'Bucket volume'), 'V<sub>K</sub>', 'm³', { show: (m) => usesRate(m) && m.pressure.rate.mode === 'bucket' }),
        num('pressure.rate.bucketMinutes', L('ein Kübel alle', 'one bucket every'), 't<sub>K</sub>', 'min', { show: (m) => usesRate(m) && m.pressure.rate.mode === 'bucket' }),
        heading(L('Beton', 'Concrete'), { show: usesRate }),
        sel('pressure.din.cls', L('Konsistenzklasse', 'Consistency class'), DIN_CLASS_IDS.map((c) => [c, c === 'SVB' ? L('SVB (selbstverdichtend)', 'SCC (self-compacting)') : c]), { show: isDin }),
        num('pressure.din.tE', L('Erstarrungsende', 'Final setting time'), 't<sub>E</sub>', 'h', { show: isDin }),
        check('pressure.din.useTemp', L('Einbautemperatur berücksichtigen', 'Consider placing temperature'), { show: isDin }),
        num('pressure.din.tPlace', L('Frischbetontemperatur beim Einbau', 'Concrete temperature at placing'), 'T<sub>c</sub>', '°C', { show: (m) => isDin(m) && m.pressure.din.useTemp }),
        num('pressure.din.tRef', L('Referenztemperatur zum Erstarrungsende', 'Reference temperature for the end of setting'), 'T<sub>ref</sub>', '°C', { show: (m) => isDin(m) && m.pressure.din.useTemp }),
        sel('pressure.es.consistency', L('Konsistenz', 'Consistency'), ['stiff', 'stiffPlastic', 'plastic', 'softPlastic', 'fluid'].map((id) => [id, consistencyName(id)]), { show: isEs }),
        num('pressure.es.temp', L('Betontemperatur', 'Concrete temperature'), 'T', '°C', { show: isEs }),
        num('pressure.gamma', L('Wichte Frischbeton', 'Unit weight of fresh concrete'), 'γ<sub>c</sub>', 'kN/m³', { show: (m) => m.pressure.method !== 'liquid' }),
        num('pressure.liquid.gamma', L('Wichte der Flüssigkeit', 'Unit weight of the liquid'), 'γ', 'kN/m³', { show: (m) => m.pressure.method === 'liquid' }),
        num('pressure.liquid.level', L('Füllhöhe ab Unterkante', 'Fill height above the base'), 'h<sub>F</sub>', 'm', { show: (m) => m.pressure.method === 'liquid' }),
      ],
    },
    // 3. Gurte (nur Trägerschalung): Lager des senkrechten Trägers
    {
      id: 'gurtCard',
      title: L('Gurte', 'Walers'),
      show: (m) => isPressure(m) && !usesPanel(m),
      help: L('Höhe über der Unterkante der Schalung. Die Gurte sind die Lager des senkrechten Trägers; das Profil wählst du unter der Skizze.', 'Height above the formwork base. The walers support the vertical beam; choose the section below the sketch.'),
      fields: [
        sel('system.gurtMode', L('Lage der Gurte', 'Waler positions'), [['manual', L('Höhen eingeben', 'enter heights')], ['auto', L('automatisch legen', 'place automatically')]]),
        num('system.auto.n', L('Anzahl Gurte', 'Number of walers'), 'n', '', { show: (m) => m.system.gurtMode === 'auto', int: true }),
        num('system.auto.bottom', L('Unterster Gurt über der Unterkante', 'Lowest waler above the base'), 'u', 'm', { show: (m) => m.system.gurtMode === 'auto' }),
        num('system.auto.top', L('Oberster Gurt unter der Oberkante', 'Top waler below the top'), 'o', 'm', { show: (m) => m.system.gurtMode === 'auto' }),
      ],
      extra: 'gurts',
    },
    {
      id: 'buoyCard',
      title: L('Auftrieb', 'Uplift'),
      show: (m) => m.mode === 'buoyancy',
      help: L('Teile, die im Frischbeton oder Wasser stecken: Leerrohre, Aussparungskästen, Einbauteile.', 'Parts embedded in fresh concrete or water: ducts, recess boxes, inserts.'),
      fields: [
        sel('buoyancy.medium', L('Medium', 'Medium'), [['concrete', L('Frischbeton', 'Fresh concrete')], ['water', L('Wasser', 'Water')], ['custom', L('eigene Wichte', 'own unit weight')]]),
        num('buoyancy.gamma', L('Wichte des Mediums', 'Unit weight of the medium'), 'γ', 'kN/m³'),
        num('buoyancy.gammaA', L('Lastbeiwert Auftrieb', 'Load factor for uplift'), 'γ<sub>A</sub>', ''),
        num('buoyancy.gammaG', L('Lastbeiwert Eigengewicht', 'Load factor for self-weight'), 'γ<sub>G</sub>', ''),
      ],
      extra: 'items',
      after: [
        check('buoyancy.holder.on', L('Halterungen bemessen', 'Design hold-downs')),
        // zulässige Last (Gebrauchslast), nicht Bruchlast: F_res mit γ_A, γ_G wird damit ohne γ_M verglichen (Opus-Prüfung 26.12., C8)
        num('buoyancy.holder.F', L('Zulässige Last je Halterung (Gebrauchslast laut Hersteller, nicht Bruchlast)', 'Permissible load per hold-down (working load from the manufacturer, not breaking load)'), L('F<sub>zul</sub>', 'F<sub>lim</sub>'), 'kN', { show: (m) => m.buoyancy.holder.on }),
      ],
    },
    // Grabenverbau (trench-inputs.js)
    ...trenchCards(),
  ];
}

// Eingabefeld-HTML (Wert aus dem Modell; text: Rohtext, falls ein Feld gerade ungültig ist)
function fieldHtml(field, model, raw) {
  if (field.type === 'heading') return `<h3 class="sch-sub">${escapeHtml(field.label)}</h3>`;
  // Hinweis: Text escaped, Formelzeichen x_y tiefgestellt
  if (field.type === 'note') return `<p class="help sch-note">${subs(escapeHtml(field.text(model)))}</p>`;
  const value = getPath(model, field.path);
  const id = `f-${(field.key || field.path).replace(/\./g, '-')}`;
  if (field.type === 'check') {
    return `<label class="sch-check"><input type="checkbox" id="${id}" data-path="${field.path}"${value ? ' checked' : ''}> ${escapeHtml(field.label)}</label>`;
  }
  const label = `<span class="sch-label">${escapeHtml(field.label)}${field.sym ? ` <span class="sch-sym">${field.sym}</span>` : ''}</span>`;
  if (field.type === 'select') {
    const opts = (field.optionsOf ? field.optionsOf(model) : field.options).map(([v, text, off]) => `<option value="${escapeHtml(v)}"${String(v) === String(value) ? ' selected' : ''}${off ? ' disabled' : ''}>${escapeHtml(text)}</option>`).join('');
    return `<label class="sch-field" for="${id}">${label}<span class="sch-input"><select id="${id}" data-path="${field.path}">${opts}</select></span></label>`;
  }
  // leer auch bei NaN ohne Rohtext (leeres Pflichtfeld aus Datei oder Link, L-6) – nie „NaN“ im Feld
  const text = raw && raw[field.path] !== undefined ? raw[field.path] : value === null || value === undefined || Number.isNaN(value) ? '' : plain(value);
  return `<label class="sch-field" for="${id}">${label}<span class="sch-input"><input type="text" id="${id}" inputmode="decimal" autocomplete="off" data-path="${field.path}" data-unit="${escapeHtml(field.unit || '')}"${field.nullable ? ' data-nullable="1"' : ''}${field.int ? ' data-int="1"' : ''} value="${escapeHtml(text)}"${field.placeholder ? ` placeholder="${escapeHtml(field.placeholder)}"` : ''}><span class="sch-unit">${escapeHtml(field.unit || '')}</span></span></label>`;
}

// Höhe für „+ Gurt“ (app.js): 0.6 m über dem obersten, höchstens an der Oberkante; ist dort kein Platz mehr, in der
// Mitte der grössten Lücke zwischen Unterkante, Gurten und Oberkante (wie „+ Lage“ beim Graben) – nicht ein zweiter
// Gurt auf derselben Höhe (Prüfrunde 12.12.)
export function newGurtHeight(model) {
  const t = topInput(model) === null ? model.pressure.H : topInput(model);
  const top = Number.isFinite(t) && t > 0 ? t : 3;
  const known = model.system.gurts.filter((y) => Number.isFinite(y) && y >= 0 && y <= top).sort((a, b) => a - b);
  const last = known.length ? known[known.length - 1] : 0;
  let y = Math.min(top, last + 0.6);
  if (known.length && y - last < 0.05) {
    const marks = [0, ...known, top];
    let gap = { size: -1, mid: top / 2 };
    for (let k = 1; k < marks.length; k++) if (marks[k] - marks[k - 1] > gap.size) gap = { size: marks[k] - marks[k - 1], mid: (marks[k] + marks[k - 1]) / 2 };
    y = gap.mid;
  }
  return Math.round(y * 100) / 100;
}

function gurtsHtml(model, raw) {
  const rows = model.system.gurts.map((y, i) => {
    const path = `system.gurts.${i}`;
    const text = raw && raw[path] !== undefined ? raw[path] : plain(y);
    return `<tr><td class="label strong">${gurtName(i)}</td><td><label class="sch-inline"><span class="sch-sym">y</span><input type="text" inputmode="decimal" autocomplete="off" data-path="${path}" data-unit="m" value="${escapeHtml(text)}" aria-label="${escapeHtml(L(`Gurt ${gurtName(i)}: Höhe in m`, `Waler ${gurtName(i)}: height in m`))}"><span class="sch-unit">m</span></label></td><td class="tools"><button type="button" class="small icon" data-action="del-gurt" data-index="${i}" title="${escapeHtml(L('Gurt entfernen', 'Remove waler'))}" aria-label="${escapeHtml(L('Gurt entfernen', 'Remove waler'))}"${model.system.gurts.length <= 2 ? ' disabled' : ''}>✕</button></td></tr>`;
  }).join('');
  return `<div class="sch-gurts"><div class="sch-gurts-head"><span>${escapeHtml(L('Gurte (von unten)', 'Walers (from below)'))}</span><button type="button" class="small" data-action="add-gurt">${escapeHtml(L('+ Gurt', '+ Waler'))}</button></div><table class="grid sch-grid">${rows}</table></div>`;
}

function itemsHtml(model, raw) {
  return `<div class="sch-items">${model.buoyancy.items.map((it, i) => {
    const p = `buoyancy.items.${i}`;
    const f = (key, label, sym, unit, extra = {}) => fieldHtml(num(`${p}.${key}`, label, sym, unit, extra), model, raw);
    const kind = fieldHtml(sel(`${p}.kind`, L('Form', 'Shape'), [['pipe', L('Rohr (rund)', 'Pipe (round)')], ['rect', L('Rechteck', 'Rectangle')], ['volume', L('Volumen', 'Volume')]]), model, raw);
    let body = kind;
    body += `<label class="sch-field"><span class="sch-label">${escapeHtml(L('Bezeichnung', 'Name'))}</span><span class="sch-input"><input type="text" data-path="${p}.name" data-text="1" value="${escapeHtml(it.name)}" maxlength="60"></span></label>`;
    body += f('n', L('Anzahl', 'Count'), 'n', '', { int: true });
    if (it.kind === 'pipe') body += f('D', L('Aussendurchmesser', 'Outer diameter'), 'D', 'm');
    if (it.kind === 'rect') body += f('b', L('Breite', 'Width'), 'b', 'm') + f('h', L('Höhe', 'Height'), 'h', 'm');
    if (it.kind === 'volume') body += f('V', L('Volumen je Stück', 'Volume each'), 'V', 'm³');
    if (it.kind !== 'volume') body += f('l', L('Länge', 'Length'), 'l', 'm');
    const gUnit = it.kind === 'volume' ? (it.gUnit === 'kg' ? 'kg' : 'kN') : it.gUnit === 'kg' ? 'kg/m' : 'kN/m';
    body += f('g', it.kind === 'volume' ? L('Eigengewicht je Stück', 'Self-weight each') : L('Eigengewicht je m', 'Self-weight per m'), 'g', gUnit);
    body += fieldHtml(sel(`${p}.gUnit`, L('Einheit Eigengewicht', 'Unit of self-weight'), [['kg', it.kind === 'volume' ? 'kg' : 'kg/m'], ['kN', it.kind === 'volume' ? 'kN' : 'kN/m']]), model, raw);
    return `<fieldset class="sch-item"><legend>${escapeHtml(it.name || `${L('Teil', 'Part')} ${i + 1}`)} <button type="button" class="small icon" data-action="del-item" data-index="${i}" title="${escapeHtml(L('Teil entfernen', 'Remove part'))}" aria-label="${escapeHtml(L('Teil entfernen', 'Remove part'))}"${model.buoyancy.items.length <= 1 ? ' disabled' : ''}>✕</button></legend>${body}</fieldset>`;
  }).join('')}<button type="button" class="small" data-action="add-item">${escapeHtml(L('+ Teil', '+ Part'))}</button></div>`;
}

// Alle sichtbaren Karten. raw: { pfad: Rohtext } für Felder, deren Text gerade ungültig ist
export function cardsHtml(model, raw = {}) {
  return cardSpecs().filter((c) => c.show(model)).map((c) => {
    const fields = (list) => list.filter((fl) => !fl.show || fl.show(model)).map((fl) => fieldHtml(fl, model, raw)).join('');
    let body = fields(c.fields);
    if (c.extra === 'gurts' && model.system.gurtMode !== 'auto' && !usesPanel(model)) body += gurtsHtml(model, raw);
    if (c.extra === 'items') body += itemsHtml(model, raw);
    if (typeof c.extra === 'function') body += c.extra(model, raw);
    if (c.after) body += fields(c.after);
    const help = typeof c.help === 'function' ? c.help(model) : c.help;
    return `<section class="card sch-card" id="${c.id}"><div class="card-head"><h2>${escapeHtml(typeof c.title === 'function' ? c.title(model) : c.title)}</h2></div>${help ? `<p class="help">${escapeHtml(help)}</p>` : ''}<div class="sch-fields">${body}</div></section>`;
  }).join('');
}

// ---------- Schalungsteile unter der Skizze ----------
// Zeilen entlang des Lastwegs: Schalhaut → Träger → Gurte → Anker bzw. Stützbock → Verankerung in der Platte →
// Ebenheit. Je Zeile die Auswahl aus dem Katalog, die wenigen nötigen Zahlen und rechts das Ergebnis (app.js füllt
// [data-result] nach jeder Rechnung). Selten Gebrauchtes steht zugeklappt unter „Weitere Werte“.
const frameOf = (m) => BRACE_FRAMES[m.system.brace.frame] || null;
const hidden = { hideLabel: true };
// Lastbeiwert mit einer Zeile Hilfe (Opus-Prüfung 26.12., F3): Er gilt für alle Nachweise, auch für die zulässigen
// Werte der Hersteller (Anker, Doka-Riegel, Stützbock, p_zul der Rahmenschalung)
const gammaFFields = (key, show) => [
  num('members.gammaF', L('Lastbeiwert (alle Nachweise)', 'Load factor (all checks)'), 'γ<sub>F</sub>', '', { ...(key ? { key } : {}), ...(show ? { show } : {}) }),
  { type: 'note', key: `${key || 'flat-gammaF'}-help`, ...(show ? { show } : {}), text: () => L('Zulässige Herstellerwerte enthalten 1.5; darüber werden sie im Verhältnis γ_F/1.5 verschärft.', 'Permissible manufacturer values contain 1.5; above it they are reduced in the ratio γ_F/1.5.') },
];

export function partSpecs(model) {
  const m = model;
  const rows = [];
  if (usesPanel(m)) {
    const pd = PANELS[m.system.panel.type];
    rows.push({
      key: 'panel',
      title: L('Rahmenelemente', 'Panels'),
      main: [
        sel('system.panel.type', L('Rahmenschalung', 'Panel formwork'), Object.entries(PANELS).sort(([, p], [, q]) => nm(p.name).localeCompare(nm(q.name), 'de')).map(([id, x]) => [id, L(`${nm(x.name)} – zulässig ${x.pzul} kN/m²`, `${nm(x.name)} – permissible ${x.pzul} kN/m²`)]), hidden),
        sel('system.panel.stack', L('Aufbau', 'Arrangement'), [['auto', L('passend zu H', 'to suit H')], ...panelStacks(pd).map((st) => [st.id, stackText(st)])]),
      ],
      // ohne Stützbock gibt es keine Zeile Riegel: Lastbeiwert hier (verschärft p_zul und die Anker, F3)
      more: gammaFFields('panel-gammaF', (x) => !isBrace(x)),
    });
  } else rows.push({
    key: 'sheet',
    title: L('Schalhaut', 'Sheathing'),
    main: [sel('members.sheet.type', L('Schalhaut', 'Sheathing'), [...Object.entries(SHEETS).map(([id, sh]) => [id, nm(sh.name)]), ['custom', L('eigene Werte', 'own values')]], hidden)],
    extra: [
      num('members.sheet.t', L('Dicke', 'Thickness'), 't', 'mm'),
      num('members.sheet.fm', L('Biegefestigkeit', 'Bending strength'), 'f<sub>m,d</sub>', 'N/mm²'),
      num('members.sheet.fv', L('Schubfestigkeit', 'Shear strength'), 'f<sub>v,d</sub>', 'N/mm²'),
      num('members.sheet.E', L('E-Modul', 'Modulus'), 'E', 'N/mm²'),
    ].map((fl) => ({ ...fl, show: (x) => x.members.sheet.type === 'custom' })),
  });
  const timber = (x) => x.members.beam.type === 'timber';
  const ownBeam = (x) => x.members.beam.type === 'custom';
  if (!usesPanel(m)) rows.push({
    key: 'beam',
    title: L('Träger', 'Beams'),
    main: [
      sel('members.beam.type', L('Träger', 'Beam'), [...Object.entries(BEAMS).map(([id, b]) => [id, L(`${nm(b.name)} – zul. M = ${b.M} kNm, zul. V = ${b.Q} kN`, `${nm(b.name)} – perm. M = ${b.M} kNm, perm. V = ${b.Q} kN`)]), ['timber', L('Kantholz', 'Squared timber')], ['custom', L('eigene Werte', 'own values')]], hidden),
      num('members.beam.spacing', L('Abstand', 'Spacing'), 'a<sub>T</sub>', 'm'),
    ],
    extra: [
      num('members.beam.b', L('Breite', 'Width'), 'b', 'mm', { show: timber }),
      num('members.beam.h', L('Höhe', 'Depth'), 'h', 'mm', { show: timber }),
      num('members.beam.fm', L('Biegefestigkeit', 'Bending strength'), 'f<sub>m,d</sub>', 'N/mm²', { show: timber }),
      num('members.beam.fv', L('Schubfestigkeit', 'Shear strength'), 'f<sub>v,d</sub>', 'N/mm²', { show: timber }),
      num('members.beam.E', L('E-Modul', 'Modulus'), 'E', 'N/mm²', { show: timber }),
      num('members.beam.MRd', L('Biegewiderstand', 'Bending resistance'), 'M<sub>Rd</sub>', 'kNm', { show: ownBeam }),
      num('members.beam.VRd', L('Querkraftwiderstand', 'Shear resistance'), 'V<sub>Rd</sub>', 'kN', { show: ownBeam }),
      num('members.beam.EI', L('Biegesteifigkeit', 'Bending stiffness'), 'EI', 'kNm²', { show: ownBeam }),
    ],
  });
  // Gurt: Walzprofil oder Riegel eines Herstellers; an der Wand mit Ankern wahlweise je Element (Doka immer)
  const wMaker = (x) => MAKER_WALERS[x.members.waler.profile];
  const wDoka = (x) => isDokaWaler(x.members.waler.profile);
  const canElement = (x) => hasTies(x) && isWall(x) && !usesPanel(x);
  const byElement = (x) => canElement(x) && (wDoka(x) || x.members.waler.mode === 'element');
  const periList = (x) => byElement(x) && !wDoka(x) && wMaker(x) && wMaker(x).lengths;
  const lenText = (v) => `${plain(v)} m`;
  // Rahmenschalung mit Stützböcken: Riegel auf Höhe der Ankerlagen, gespannt zwischen den Böcken
  const panelBrace = usesPanel(m) && isBrace(m);
  if (!usesPanel(m) || panelBrace) rows.push({
    key: 'waler',
    title: panelBrace ? L('Riegel', 'Walers') : L('Gurte', 'Walers'),
    main: [
      { type: 'select', path: 'members.waler.profile', label: L('Gurtprofil', 'Waler section'), groups: () => [...WALER_FAMILIES.map((fam) => [fam, walerNames(fam)]), ...WALER_MAKERS.map((mk) => [L(`Riegel ${mk}`, `${mk} walers`), makerWalerNames(mk)])], hideLabel: true },
      num('members.waler.count', L('nebeneinander', 'side by side'), 'n', L('Stück', 'pcs'), { int: true, show: (x) => !wMaker(x) }),
      sel('members.waler.mode', L('Gurt', 'Waler'), [['span', L('durchgehend', 'continuous')], ['element', L('je Element', 'per panel')]], { show: (x) => canElement(x) && !wDoka(x) }),
      sel('members.waler.length', L('Riegellänge', 'Waler length'), [], { key: 'waler-len-doka', show: wDoka, optionsOf: (x) => [...new Set(dokaWalerRows(x.members.waler.profile).map((r) => r.len))].map((v) => [String(v), lenText(v)]) }),
      sel('members.waler.layout', L('Ankeraufteilung', 'Tie layout'), [], { show: wDoka, optionsOf: (x) => dokaWalerRows(x.members.waler.profile).filter((r) => Math.abs(r.len - x.members.waler.length) < 1e-9).map((r) => [r.layout, L(`${r.layout} mm · ${r.layout.split('-').length - 1} Anker · qR,k = ${r.qR} kN/m`, `${r.layout} mm · ${r.layout.split('-').length - 1} ties · qR,k = ${r.qR} kN/m`)]) }),
      sel('members.waler.length', L('Riegellänge', 'Waler length'), [], { key: 'waler-len-list', show: periList, optionsOf: (x) => wMaker(x).lengths.map((v) => [String(v), lenText(v)]) }),
      num('members.waler.length', L('Riegellänge', 'Waler length'), 'ℓ', 'm', { show: (x) => byElement(x) && !wDoka(x) && !periList(x) }),
      num('members.waler.ties', L('Anker je Riegel', 'Ties per waler'), 'n', L('Stück', 'pcs'), { int: true, show: (x) => byElement(x) && !wDoka(x) }),
      num('members.waler.edge', L('Kragarm', 'Cantilever'), 'c', 'm', { show: (x) => byElement(x) && !wDoka(x) }),
    ],
    more: [
      num('members.waler.fyk', L('Streckgrenze', 'Yield strength'), 'f<sub>y,k</sub>', 'N/mm²', { show: (x) => !wDoka(x) }),
      num('members.waler.gammaM', L('Widerstandsbeiwert Stahl', 'Resistance factor for steel'), 'γ<sub>M</sub>', '', { show: (x) => !wDoka(x) }),
      ...gammaFFields('waler-gammaF', usesPanel),
    ],
  });
  if (hasTies(m)) {
    const back = m.system.kind === 'back';
    rows.push({
      key: 'tie',
      title: back ? L('Anker und Dübel', 'Ties and anchors') : L('Anker', 'Ties'),
      main: [
        sel('system.tie.type', L('Ankerstab', 'Tie rod'), [...Object.entries(TIES).filter(([id]) => tieAllowed(id, m)).map(([id, t]) => [id, `${nm(t.name)} – ${t.F} kN`]), ['custom', L('eigene Tragkraft', 'own capacity')]], hidden),
        sel('system.back.base', L('Dübel im Fels oder Bestand', 'Anchor in rock or existing concrete'), BACK_BASES.map((id) => [id, baseText(id)]), { hideLabel: true, show: () => back }),
        // Gurt je Element: Ankerstellen aus dem Riegel, kein Abstand einzugeben
        sel('system.tie.spacingMode', L('Abstand', 'Spacing'), [['calc', L('berechnen', 'calculate')], ['given', L('höchstens', 'at most')]], { show: (x) => isWall(x) && !usesPanel(x) && !walerByElement(x) }),
        num('system.tie.spacing', L('höchstens', 'at most'), 'a', 'm', { show: (x) => isWall(x) && !usesPanel(x) && !walerByElement(x) && x.system.tie.spacingMode === 'given' }),
      ],
      extra: [num('system.tie.F', L('Tragkraft je Anker', 'Capacity per tie'), L('F<sub>zul</sub>', 'F<sub>lim</sub>'), 'kN', { show: (x) => x.system.tie.type === 'custom' })],
    });
  }
  if (isBrace(m)) {
    const own = (x) => !frameOf(x);
    rows.push({
      key: 'frame',
      title: L('Stützbock', 'Brace frame'),
      main: [
        sel('system.brace.frame', L('Stützbock', 'Brace frame'), [['custom', L('eigene Geometrie', 'own geometry')], ...Object.entries(BRACE_FRAMES).map(([id, fr]) => [id, L(`${nm(fr.name)} – bis ${fr.Hmax} m`, `${nm(fr.name)} – up to ${fr.Hmax} m`)])], hidden),
        sel('system.brace.spacingMode', L('Abstand', 'Spacing'), [['calc', L('berechnen', 'calculate')], ['given', L('höchstens', 'at most')]]),
        num('system.brace.spacing', L('höchstens', 'at most'), 'e', 'm', { show: (x) => x.system.brace.spacingMode === 'given' }),
      ],
      extra: [
        num('system.brace.hd', L('Strebe greift an in Höhe', 'Strut connects at height'), 'h<sub>d</sub>', 'm', { show: (x) => !(frameOf(x) && frameOf(x).shape) }),
        num('system.brace.b', L('Hebelarm bis zur Abstützung hinten', 'Lever arm to the rear support'), 'b', 'm', { show: own, key: 'brace-b-own' }),
      ],
      more: [num('system.brace.b', L('Hebelarm bis zur Abstützung hinten (aus der Unterlage vorbelegt)', 'Lever arm to the rear support (preset from the document)'), 'b', 'm', { show: (x) => !own(x) })],
    });
    rows.push({
      key: 'slab',
      title: L('Anker in der Bodenplatte', 'Anchors in the base slab'),
      main: [
        sel('system.brace.anchor', L('Anker in der Bodenplatte', 'Anchor in the base slab'), [...Object.keys(ANCHOR_BASES).map((id) => [id, baseText(id)]), ['custom', L('eigene Tragkraft je Bock', 'own capacity per frame')]], hidden),
        num('system.brace.count', L('je Bock', 'per frame'), 'n<sub>A</sub>', L('Stück', 'pcs'), { show: (x) => x.system.brace.anchor !== 'custom', int: true }),
        num('system.brace.anchorF', L('Tragkraft je Bock', 'Capacity per frame'), L('F<sub>zul</sub>', 'F<sub>lim</sub>'), 'kN', { show: (x) => x.system.brace.anchor === 'custom' }),
      ],
      more: [
        // Anker immer schräg; beim Bock aus dem Katalog Neigung wie beim Hersteller, nur bei Hünnebeck wählbar (35° bis 55°)
        num('system.brace.anchorAngle', L('Neigung des Ankers', 'Anchor inclination'), 'φ', '°', { show: (x) => own(x) || !!(frameOf(x) && frameOf(x).angles) }),
      ],
    });
  }
  if (!usesPanel(m)) rows.push({
    key: 'flat',
    title: L('Ebenheit', 'Flatness'),
    main: [num('members.wLimit', L('zulässiges Stichmass', 'permissible deviation'), L('s<sub>zul</sub>', 's<sub>lim</sub>'), 'mm')],
    more: gammaFFields(null),
  });
  return rows;
}

// Feld in einer Zeile der Schalungsteile: Beschriftung über bzw. vor dem Wert, kompakt
function partFieldHtml(field, model, raw) {
  if (field.type === 'note') return `<p class="help sch-note sch-pf-note">${subs(escapeHtml(field.text(model)))}</p>`;
  const value = getPath(model, field.path);
  const id = `p-${(field.key || field.path).replace(/\./g, '-')}`;
  const lab = `${escapeHtml(field.label)}${field.sym ? ` <span class="sch-sym">${field.sym}</span>` : ''}`;
  const label = field.hideLabel ? '' : `<span class="sch-pf-label">${lab}</span>`;
  const aria = field.hideLabel ? ` aria-label="${escapeHtml(field.label)}"` : '';
  if (field.type === 'select') {
    const option = ([v, text, off]) => `<option value="${escapeHtml(v)}"${String(v) === String(value) ? ' selected' : ''}${off ? ' disabled' : ''}>${escapeHtml(text)}</option>`;
    const opts = field.groups
      ? field.groups(model).map(([g, names]) => `<optgroup label="${escapeHtml(g)}">${names.map((n) => option([n, n])).join('')}</optgroup>`).join('')
      : (field.optionsOf ? field.optionsOf(model) : field.options).map(option).join('');
    return `<label class="sch-pf sch-pf-sel${field.hideLabel || field.wide ? ' sch-pf-main' : ''}" for="${id}">${label}<select id="${id}" data-path="${field.path}"${aria}>${opts}</select></label>`;
  }
  const text = raw && raw[field.path] !== undefined ? raw[field.path] : value === null || value === undefined || Number.isNaN(value) ? '' : plain(value);
  return `<label class="sch-pf" for="${id}">${label}<span class="sch-input"><input type="text" id="${id}" inputmode="decimal" autocomplete="off" data-path="${field.path}" data-unit="${escapeHtml(field.unit || '')}"${field.int ? ' data-int="1"' : ''} value="${escapeHtml(text)}"><span class="sch-unit">${escapeHtml(field.unit || '')}</span></span></label>`;
}

// Liste der Schalungsteile (nur Schalungsdruck). open: Schlüssel der aufgeklappten „Weitere Werte“
export function partsHtml(model, raw = {}, open = []) {
  if (model.mode !== 'pressure') return '';
  const list = (fields) => (fields || []).filter((fl) => !fl.show || fl.show(model)).map((fl) => partFieldHtml(fl, model, raw)).join('');
  const rows = partSpecs(model).map((row, i) => {
    const extra = list(row.extra);
    const more = list(row.more);
    const isOpen = open.includes(row.key);
    return `<div class="sch-part" id="part-${row.key}" data-part="${row.key}">`
      + `<div class="sch-part-name"><span class="sch-part-num" aria-hidden="true">${i + 1}</span><span>${escapeHtml(row.title)}</span></div>`
      + `<div class="sch-part-ctl">${list(row.main)}${extra}</div>`
      + `<div class="sch-part-res" data-result="${row.key}"></div>`
      + (more ? `<details class="sch-part-more" data-more="${row.key}"${isOpen ? ' open' : ''}><summary>${escapeHtml(L('Weitere Werte', 'More values'))}</summary><div class="sch-part-ctl">${more}</div></details>` : '')
      + '</div>';
  }).join('');
  const canPanel = model.pressure.plan.kind !== 'column';
  const form = canPanel ? partFieldHtml(sel('system.form', L('Schalungsart', 'Formwork type'), [['girder', L('Trägerschalung', 'Timber-beam formwork')], ['panel', L('Rahmenschalung', 'Panel formwork')]], { key: 'form-head' }), model, raw) : '';
  return `<div class="sch-parts-head"><h3>${escapeHtml(L('Schalungsteile', 'Formwork parts'))}</h3><span>${escapeHtml(L('entlang des Lastwegs – von der Schalhaut bis zur Verankerung', 'along the load path – from the sheathing to the anchorage'))}</span>${form ? `<div class="sch-parts-form">${form}</div>` : ''}</div>${rows}`;
}
