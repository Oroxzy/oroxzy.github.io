// Schaler – Eingabekarten als Beschreibung (Felder mit Pfad im Modell, Einheit, Sichtbarkeit) und ihr HTML.
// app.js baut daraus die Karten neu, wenn sich Aufbau oder Sprache ändern; beim Tippen bleiben die Felder stehen.
import { plain, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import { getPath } from './model.js';
import { DIN_CLASS_IDS } from './pressure.js';
import { gurtName } from './formwork.js';
import { TIES, BEAMS, ANCHOR_BASES, BRACE_FRAMES, WALER_FAMILIES, walerNames, nm } from './catalog.js';
import { consistencyName } from './solution.js';

const num = (path, label, sym, unit, extra = {}) => ({ type: 'num', path, label, sym, unit, ...extra });
const sel = (path, label, options, extra = {}) => ({ type: 'select', path, label, options, ...extra });
const check = (path, label, extra = {}) => ({ type: 'check', path, label, ...extra });

const isPressure = (m) => m.mode === 'pressure';
const usesRate = (m) => isPressure(m) && (m.pressure.method === 'din' || m.pressure.method === 'es');
// Grundriss steht in der Karte „Steiggeschwindigkeit“, solange er dort gebraucht wird, sonst bei der Schalung
const planInRate = (m) => usesRate(m) && m.pressure.rate.mode !== 'direct';
const isWall = (m) => m.pressure.plan.kind !== 'column';
const isDouble = (m) => m.system.kind === 'double';
const hasTies = (m) => m.system.kind === 'double' || m.system.kind === 'back';
const isBrace = (m) => m.system.kind === 'single';
// Dübel für die Rückverankerung in Fels oder Bestand (ohne die Anker der Bodenplatte aus den Stützbock-Tabellen)
const BACK_BASES = ['fels15', 'fels20', 'ig15', 'ed15', 'ba15', 'ba15gfk'];
const baseText = (id) => `${nm(ANCHOR_BASES[id].name)} – ${ANCHOR_BASES[id].N} kN`;

// Karten: { id, title, show, help?, fields, extra? }
export function cardSpecs() {
  return [
    {
      id: 'pressureCard',
      title: L('Druck', 'Pressure'),
      show: isPressure,
      fields: [
        sel('pressure.method', L('Verfahren', 'Method'), [
          ['din', L('Frischbeton nach DIN 18218', 'Fresh concrete to DIN 18218')],
          ['es', L('Frischbeton nach Ertingshausen/Specht', 'Fresh concrete after Ertingshausen/Specht')],
          ['hydro', L('Frischbeton voll hydrostatisch', 'Fresh concrete fully hydrostatic')],
          ['liquid', L('Flüssigkeit (Wasser …)', 'Liquid (water …)')],
        ]),
        num('pressure.H', L('Betonierhöhe', 'Pour height'), 'H', 'm', { show: (m) => m.pressure.method !== 'liquid' }),
        num('pressure.H', L('Schalungshöhe', 'Formwork height'), 'H', 'm', { show: (m) => m.pressure.method === 'liquid', key: 'H-liquid' }),
        num('pressure.top', L('Schalungshöhe (leer = H)', 'Formwork height (empty = H)'), 'H<sub>S</sub>', 'm', { nullable: true, placeholder: '= H', show: (m) => m.pressure.method !== 'liquid' }),
        num('pressure.gamma', L('Wichte Frischbeton', 'Unit weight of fresh concrete'), 'γ<sub>c</sub>', 'kN/m³', { show: (m) => m.pressure.method !== 'liquid' }),
        num('pressure.liquid.gamma', L('Wichte der Flüssigkeit', 'Unit weight of the liquid'), 'γ', 'kN/m³', { show: (m) => m.pressure.method === 'liquid' }),
        num('pressure.liquid.level', L('Füllhöhe ab Unterkante', 'Fill height above the base'), 'h<sub>F</sub>', 'm', { show: (m) => m.pressure.method === 'liquid' }),
      ],
    },
    {
      id: 'rateCard',
      title: L('Steiggeschwindigkeit', 'Rate of rise'),
      show: usesRate,
      fields: [
        sel('pressure.rate.mode', L('Angabe', 'Input'), [
          ['direct', L('v direkt', 'v directly')],
          ['output', L('aus Betonierleistung', 'from placing rate')],
          ['bucket', L('aus Kübel und Takt', 'from bucket and cycle')],
        ]),
        num('pressure.rate.v', L('Steiggeschwindigkeit', 'Rate of rise'), 'v', 'm/h', { show: (m) => m.pressure.rate.mode === 'direct' }),
        sel('pressure.plan.kind', L('Bauteil', 'Member'), [['wall', L('Wand', 'Wall')], ['column', L('Stütze', 'Column')]], { show: (m) => m.pressure.rate.mode !== 'direct' }),
        num('pressure.plan.L', L('Länge des Abschnitts', 'Length of the section'), 'L', 'm', { show: (m) => m.pressure.rate.mode !== 'direct' && m.pressure.plan.kind === 'wall' }),
        num('pressure.plan.d', L('Wanddicke', 'Wall thickness'), 'd', 'm', { show: (m) => m.pressure.rate.mode !== 'direct' && m.pressure.plan.kind === 'wall' }),
        num('pressure.plan.a', L('Seite', 'Side'), 'a', 'm', { show: (m) => m.pressure.rate.mode !== 'direct' && m.pressure.plan.kind === 'column' }),
        num('pressure.plan.b', L('Seite', 'Side'), 'b', 'm', { show: (m) => m.pressure.rate.mode !== 'direct' && m.pressure.plan.kind === 'column' }),
        num('pressure.rate.Q', L('Betonierleistung', 'Placing rate'), 'Q<sub>b</sub>', 'm³/h', { show: (m) => m.pressure.rate.mode === 'output' }),
        num('pressure.rate.bucketVolume', L('Kübelinhalt', 'Bucket volume'), 'V<sub>K</sub>', 'm³', { show: (m) => m.pressure.rate.mode === 'bucket' }),
        num('pressure.rate.bucketMinutes', L('ein Kübel alle', 'one bucket every'), 't<sub>K</sub>', 'min', { show: (m) => m.pressure.rate.mode === 'bucket' }),
      ],
    },
    {
      id: 'dinCard',
      title: 'DIN 18218',
      show: (m) => isPressure(m) && m.pressure.method === 'din',
      fields: [
        sel('pressure.din.cls', L('Konsistenzklasse', 'Consistency class'), DIN_CLASS_IDS.map((c) => [c, c === 'SVB' ? L('SVB (selbstverdichtend)', 'SCC (self-compacting)') : c])),
        num('pressure.din.tE', L('Erstarrungsende', 'Final setting time'), 't<sub>E</sub>', 'h'),
        check('pressure.din.useTemp', L('Einbautemperatur berücksichtigen', 'Consider placing temperature')),
        num('pressure.din.tPlace', L('Frischbetontemperatur beim Einbau', 'Concrete temperature at placing'), 'T<sub>c</sub>', '°C', { show: (m) => m.pressure.din.useTemp }),
        num('pressure.din.tRef', L('Referenztemperatur zu t_E', 'Reference temperature for t_E'), 'T<sub>ref</sub>', '°C', { show: (m) => m.pressure.din.useTemp }),
      ],
    },
    {
      id: 'esCard',
      title: 'Ertingshausen/Specht',
      show: (m) => isPressure(m) && m.pressure.method === 'es',
      fields: [
        sel('pressure.es.consistency', L('Konsistenz', 'Consistency'), ['stiff', 'stiffPlastic', 'plastic', 'softPlastic', 'fluid'].map((id) => [id, consistencyName(id)])),
        num('pressure.es.temp', L('Betontemperatur', 'Concrete temperature'), 'T', '°C'),
      ],
    },
    {
      id: 'systemCard',
      title: L('Schalung und Gurte', 'Formwork and walers'),
      show: isPressure,
      help: L('Gurte: Höhe über der Unterkante der Schalung. Sie sind die Lager des senkrechten Trägers. Anker- und Bockstellen verteilt die App gleichmässig über die Länge der Schalung.', 'Walers: height above the formwork base. They support the vertical beam. The app spreads ties and brace frames evenly over the formwork length.'),
      fields: [
        sel('system.kind', L('Bauart', 'Type'), [['double', L('zweihäuptig (Anker durch die Wand)', 'double-sided (ties through the wall)')], ['single', L('einhäuptig mit Stützbock', 'single-sided with brace frames')], ['back', L('einhäuptig, rückverankert in Fels oder Bestand', 'single-sided, anchored back into rock or existing concrete')]]),
        sel('pressure.plan.kind', L('Bauteil', 'Member'), [['wall', L('Wand', 'Wall')], ['column', L('Stütze', 'Column')]], { show: (m) => !planInRate(m), key: 'plan-kind-system' }),
        num('pressure.plan.L', L('Länge der Schalung', 'Formwork length'), 'L', 'm', { show: (m) => !planInRate(m) && isWall(m), key: 'plan-L-system' }),
        num('pressure.plan.a', L('Seite', 'Side'), 'a', 'm', { show: (m) => !planInRate(m) && !isWall(m), key: 'plan-a-system' }),
        num('pressure.plan.b', L('Seite', 'Side'), 'b', 'm', { show: (m) => !planInRate(m) && !isWall(m), key: 'plan-b-system' }),
        sel('system.gurtMode', L('Lage der Gurte', 'Waler positions'), [['manual', L('Höhen eingeben', 'enter heights')], ['auto', L('automatisch legen', 'place automatically')]]),
        num('system.auto.n', L('Anzahl Gurte', 'Number of walers'), 'n', '', { show: (m) => m.system.gurtMode === 'auto', int: true }),
        num('system.auto.bottom', L('Unterster Gurt über der Unterkante', 'Lowest waler above the base'), 'u', 'm', { show: (m) => m.system.gurtMode === 'auto' }),
        num('system.auto.top', L('Oberster Gurt unter der Oberkante', 'Top waler below the top'), 'o', 'm', { show: (m) => m.system.gurtMode === 'auto' }),
      ],
      extra: 'gurts',
      after: [
        sel('system.tie.type', L('Ankerstab', 'Tie rod'), [...Object.entries(TIES).map(([id, t]) => [id, `${t.name} – ${t.F} kN`]), ['custom', L('eigene Tragkraft', 'own capacity')]], { show: hasTies }),
        num('system.tie.F', L('Tragkraft je Anker', 'Capacity per tie'), 'F<sub>zul</sub>', 'kN', { show: (m) => hasTies(m) && m.system.tie.type === 'custom' }),
        sel('system.back.base', L('Dübel im Fels oder Bestand', 'Anchor in rock or existing concrete'), BACK_BASES.map((id) => [id, baseText(id)]), { show: (m) => m.system.kind === 'back' }),
        sel('system.tie.spacingMode', L('Ankerabstand', 'Tie spacing'), [['calc', L('berechnen', 'calculate')], ['given', L('höchstens', 'at most')]], { show: (m) => hasTies(m) && isWall(m) }),
        num('system.tie.spacing', L('Ankerabstand höchstens', 'Tie spacing at most'), 'a', 'm', { show: (m) => hasTies(m) && isWall(m) && m.system.tie.spacingMode === 'given' }),
        sel('system.brace.frame', L('Stützbock', 'Brace frame'), [['custom', L('eigene Geometrie', 'own geometry')], ...Object.entries(BRACE_FRAMES).map(([id, fr]) => [id, L(`${nm(fr.name)} – bis ${fr.Hmax} m`, `${nm(fr.name)} – up to ${fr.Hmax} m`)])], { show: isBrace }),
        num('system.brace.hd', L('Strebe greift an in Höhe', 'Strut connects at height'), 'h<sub>d</sub>', 'm', { show: (m) => isBrace(m) && !(BRACE_FRAMES[m.system.brace.frame] && BRACE_FRAMES[m.system.brace.frame].shape) }),
        num('system.brace.b', L('Fusspunkt der Strebe hinter der Schalung (Hebelarm zur Abstützung)', 'Strut base behind the formwork (lever arm to the rear support)'), 'b', 'm', { show: isBrace }),
        sel('system.brace.anchorMode', L('Verankerung am Fuss', 'Anchorage at the foot'), [['inclined', L('schräg (Anker in der Bodenplatte)', 'inclined (anchor in the base slab)')], ['vertical', L('senkrecht (nur Zug)', 'vertical (tension only)')]], { show: isBrace }),
        num('system.brace.anchorAngle', L('Neigung des Ankers', 'Anchor inclination'), 'φ', '°', { show: (m) => isBrace(m) && m.system.brace.anchorMode === 'inclined' }),
        sel('system.brace.anchor', L('Anker in der Bodenplatte', 'Anchor in the base slab'), [...Object.keys(ANCHOR_BASES).map((id) => [id, baseText(id)]), ['custom', L('eigene Tragkraft je Bock', 'own capacity per frame')]], { show: isBrace }),
        num('system.brace.count', L('Anker je Bock', 'Anchors per frame'), 'n<sub>A</sub>', '', { show: (m) => isBrace(m) && m.system.brace.anchor !== 'custom', int: true }),
        num('system.brace.anchorF', L('Tragkraft der Verankerung je Bock', 'Anchorage capacity per frame'), 'F<sub>zul</sub>', 'kN', { show: (m) => isBrace(m) && m.system.brace.anchor === 'custom' }),
        sel('system.brace.spacingMode', L('Abstand der Stützböcke', 'Brace spacing'), [['calc', L('berechnen', 'calculate')], ['given', L('höchstens', 'at most')]], { show: isBrace }),
        num('system.brace.spacing', L('Abstand der Stützböcke höchstens', 'Brace spacing at most'), 'e', 'm', { show: (m) => isBrace(m) && m.system.brace.spacingMode === 'given' }),
      ],
    },
    {
      id: 'membersCard',
      title: L('Bauteilnachweise', 'Member checks'),
      show: isPressure,
      fields: [
        check('members.on', L('Schalhaut, Träger und Gurt nachweisen', 'Check sheathing, beam and waler')),
        num('members.gammaF', L('Teilsicherheitsbeiwert Einwirkung', 'Partial factor on the action'), 'γ<sub>F</sub>', '', { show: (m) => m.members.on }),
        { type: 'heading', label: L('Schalhaut (Streifen 1 m)', 'Sheathing (1 m strip)'), show: (m) => m.members.on },
        num('members.sheet.t', L('Dicke', 'Thickness'), 't', 'mm', { show: (m) => m.members.on }),
        num('members.sheet.fm', L('Biegefestigkeit (Bemessung)', 'Bending strength (design)'), 'f<sub>m,d</sub>', 'N/mm²', { show: (m) => m.members.on }),
        num('members.sheet.fv', L('Schubfestigkeit (Bemessung)', 'Shear strength (design)'), 'f<sub>v,d</sub>', 'N/mm²', { show: (m) => m.members.on }),
        num('members.sheet.E', L('E-Modul', 'Modulus of elasticity'), 'E', 'N/mm²', { show: (m) => m.members.on }),
        { type: 'heading', label: L('Senkrechte Träger', 'Vertical beams'), show: (m) => m.members.on },
        sel('members.beam.type', L('Träger', 'Beam'), [...Object.entries(BEAMS).map(([id, b]) => [id, `${nm(b.name)} – zul M = ${b.M} kNm, zul Q = ${b.Q} kN`]), ['timber', L('Kantholz', 'Squared timber')], ['custom', L('eigene Werte', 'own values')]], { show: (m) => m.members.on }),
        num('members.beam.spacing', L('Trägerabstand', 'Beam spacing'), 'a<sub>T</sub>', 'm', { show: (m) => m.members.on }),
        num('members.beam.b', L('Breite', 'Width'), 'b', 'mm', { show: (m) => m.members.on && m.members.beam.type === 'timber' }),
        num('members.beam.h', L('Höhe', 'Depth'), 'h', 'mm', { show: (m) => m.members.on && m.members.beam.type === 'timber' }),
        num('members.beam.fm', L('Biegefestigkeit (Bemessung)', 'Bending strength (design)'), 'f<sub>m,d</sub>', 'N/mm²', { show: (m) => m.members.on && m.members.beam.type === 'timber' }),
        num('members.beam.fv', L('Schubfestigkeit (Bemessung)', 'Shear strength (design)'), 'f<sub>v,d</sub>', 'N/mm²', { show: (m) => m.members.on && m.members.beam.type === 'timber' }),
        num('members.beam.E', L('E-Modul', 'Modulus of elasticity'), 'E', 'N/mm²', { show: (m) => m.members.on && m.members.beam.type === 'timber' }),
        num('members.beam.MRd', L('Biegewiderstand', 'Bending resistance'), 'M<sub>Rd</sub>', 'kNm', { show: (m) => m.members.on && m.members.beam.type === 'custom' }),
        num('members.beam.VRd', L('Querkraftwiderstand', 'Shear resistance'), 'V<sub>Rd</sub>', 'kN', { show: (m) => m.members.on && m.members.beam.type === 'custom' }),
        num('members.beam.EI', L('Biegesteifigkeit', 'Bending stiffness'), 'EI', 'kNm²', { show: (m) => m.members.on && m.members.beam.type === 'custom' }),
        { type: 'heading', label: L('Gurt (Stahl)', 'Waler (steel)'), show: (m) => m.members.on },
        sel('members.waler.family', L('Profilreihe', 'Section series'), WALER_FAMILIES.map((f) => [f, f]), { show: (m) => m.members.on }),
        { type: 'select', path: 'members.waler.profile', label: L('Profil', 'Section'), options: [], optionsOf: (m) => walerNames(m.members.waler.family).map((p) => [p, p]), show: (m) => m.members.on },
        num('members.waler.count', L('Anzahl Profile', 'Number of sections'), 'n', '', { show: (m) => m.members.on, int: true }),
        num('members.waler.fyk', L('Streckgrenze', 'Yield strength'), 'f<sub>y,k</sub>', 'N/mm²', { show: (m) => m.members.on }),
        num('members.waler.gammaM', L('Teilsicherheitsbeiwert Stahl', 'Partial factor steel'), 'γ<sub>M</sub>', '', { show: (m) => m.members.on }),
        num('members.wLimit', L('Zulässiges Stichmass (Ebenheit)', 'Permissible deviation (flatness)'), 's<sub>zul</sub>', 'mm', { show: (m) => m.members.on }),
      ],
    },
    {
      id: 'buoyCard',
      title: L('Auftrieb', 'Uplift'),
      show: (m) => m.mode === 'buoyancy',
      help: L('Teile, die im Frischbeton oder Wasser stecken: Leerrohre, Aussparungskästen, Einbauteile.', 'Parts embedded in fresh concrete or water: ducts, recess boxes, inserts.'),
      fields: [
        sel('buoyancy.medium', L('Medium', 'Medium'), [['concrete', L('Frischbeton', 'Fresh concrete')], ['water', L('Wasser', 'Water')], ['custom', L('eigene Wichte', 'own unit weight')]]),
        num('buoyancy.gamma', L('Wichte des Mediums', 'Unit weight of the medium'), 'γ', 'kN/m³'),
        num('buoyancy.gammaA', L('Lastfaktor Auftrieb', 'Load factor uplift'), 'γ<sub>A</sub>', ''),
        num('buoyancy.gammaG', L('Lastfaktor Eigengewicht', 'Load factor self-weight'), 'γ<sub>G</sub>', ''),
      ],
      extra: 'items',
      after: [
        check('buoyancy.holder.on', L('Halterungen bemessen', 'Design hold-downs')),
        num('buoyancy.holder.F', L('Tragkraft je Halterung', 'Capacity per holder'), 'F<sub>zul</sub>', 'kN', { show: (m) => m.buoyancy.holder.on }),
      ],
    },
  ];
}

// Eingabefeld-HTML (Wert aus dem Modell; text: Rohtext, falls ein Feld gerade ungültig ist)
function fieldHtml(field, model, raw) {
  if (field.type === 'heading') return `<h3 class="sch-sub">${escapeHtml(field.label)}</h3>`;
  const value = getPath(model, field.path);
  const id = `f-${(field.key || field.path).replace(/\./g, '-')}`;
  if (field.type === 'check') {
    return `<label class="sch-check"><input type="checkbox" id="${id}" data-path="${field.path}"${value ? ' checked' : ''}> ${escapeHtml(field.label)}</label>`;
  }
  const label = `<span class="sch-label">${escapeHtml(field.label)}${field.sym ? ` <span class="sch-sym">${field.sym}</span>` : ''}</span>`;
  if (field.type === 'select') {
    const opts = (field.optionsOf ? field.optionsOf(model) : field.options).map(([v, text]) => `<option value="${escapeHtml(v)}"${v === value ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('');
    return `<label class="sch-field" for="${id}">${label}<span class="sch-input"><select id="${id}" data-path="${field.path}">${opts}</select></span></label>`;
  }
  const text = raw && raw[field.path] !== undefined ? raw[field.path] : value === null || value === undefined ? '' : plain(value);
  return `<label class="sch-field" for="${id}">${label}<span class="sch-input"><input type="text" id="${id}" inputmode="decimal" autocomplete="off" data-path="${field.path}" data-unit="${escapeHtml(field.unit || '')}"${field.nullable ? ' data-nullable="1"' : ''}${field.int ? ' data-int="1"' : ''} value="${escapeHtml(text)}"${field.placeholder ? ` placeholder="${escapeHtml(field.placeholder)}"` : ''}><span class="sch-unit">${escapeHtml(field.unit || '')}</span></span></label>`;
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
    if (c.extra === 'gurts' && model.system.gurtMode !== 'auto') body += gurtsHtml(model, raw);
    if (c.extra === 'items') body += itemsHtml(model, raw);
    if (c.after) body += fields(c.after);
    return `<section class="card sch-card" id="${c.id}"><div class="card-head"><h2>${escapeHtml(c.title)}</h2></div>${c.help ? `<p class="help">${escapeHtml(c.help)}</p>` : ''}<div class="sch-fields">${body}</div></section>`;
  }).join('');
}
