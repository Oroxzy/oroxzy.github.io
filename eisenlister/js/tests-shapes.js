// Tests Formpalette: Vorlagen → Schenkel, Erkennen, Parameter für das Ziehen
import { TEMPLATES, templateById, toSchenkel, defaultParams, matchTemplate, recognize, legParam, bendParam, paramsFromSchenkel } from './shapes.js';
import { sumLegsMm, checkPosition, isFix } from './rebar-core.js';

import { paletteIcon, freeFormIcon } from './palette-icons.js';

export function testGroups() {
  const checks = [];
  checks.push({ ok: TEMPLATES.length >= 10 && TEMPLATES.length <= 15, text: `Palette mit ${TEMPLATES.length} Formen (10–15)` });
  checks.push({ ok: new Set(TEMPLATES.map((t) => t.id)).size === TEMPLATES.length, text: 'eindeutige ids' });
  for (const tpl of TEMPLATES) {
    const s = toSchenkel(tpl, defaultParams(tpl));
    const back = matchTemplate(tpl, s);
    checks.push({ ok: s.length === tpl.legs.length && s.every((x) => x.L > 0) && back !== null, text: `${tpl.id}: Standardform hat ${s.length} Schenkel und passt zurück zur Vorlage` });
    const msgs = checkPosition({ stk: 2, ds: 10, rolle: 'd3', form: { schenkel: s } }, { fromPalette: true }).filter((m) => m.level !== 'hint');
    checks.push({ ok: msgs.length === 0, text: `${tpl.id}: Standardform Ø 10 ohne Warnung${msgs.length ? ` (${msgs.map((m) => m.text).join(' | ')})` : ''}` });
  }
  const b = templateById('buegel135');
  const bs = toSchenkel(b, { A: 250, B: 400, H: 80 });
  checks.push({ ok: sumLegsMm(bs) === 2 * 250 + 2 * 400 + 2 * 80, text: 'Bügel 135°: Länge = 2A + 2B + 2H (Haken zählen mit)' });
  checks.push({ ok: bs.map((x) => x.A).join(',') === '135,90,90,90,135,0', text: 'Bügel 135°: Winkel 135/90/90/90/135' });
  checks.push({ ok: isFix(toSchenkel(templateById('gerade'), { A: 6000 })), text: 'gerader Stab ist Fix' });
  const k = toSchenkel(templateById('kroepfung'), { A: 1000, B: 200, C: 1000, α: 30 });
  checks.push({ ok: k[0].A === -30 && k[1].A === 30, text: 'Kröpfung: Winkel −α / +α' });
  checks.push({ ok: matchTemplate(templateById('u'), [{ L: 500, A: 90 }, { L: 300, A: 90 }, { L: 400, A: 0 }]).C === 400, text: 'U-Bügel mit ungleichen Schenkeln passt (C eigener Parameter)' });
  checks.push({ ok: matchTemplate(templateById('buegel135'), [{ L: 80, A: 135 }, { L: 250, A: 90 }, { L: 400, A: 90 }, { L: 260, A: 90 }, { L: 400, A: 135 }, { L: 80, A: 0 }]) === null, text: 'Bügel mit ungleichen Breiten passt nicht mehr (wird freie Form)' });
  checks.push({ ok: matchTemplate(templateById('haken1'), [{ L: 2000, A: 120 }, { L: 150, A: 0 }]) === null, text: 'Endhaken nur mit 90/135/180°' });
  const r = recognize([{ L: 700, A: 90 }, { L: 300, A: 0 }]);
  checks.push({ ok: r && r.tpl.id === 'winkel90' && !r.mirrored && r.params.A === 700, text: 'erkennt Winkel 90°' });
  const m = recognize([{ L: 500, A: -90 }, { L: 300, A: -90 }, { L: 500, A: 0 }]);
  checks.push({ ok: m && m.tpl.id === 'u' && m.mirrored, text: 'erkennt U-Bügel auch gespiegelt' });
  checks.push({ ok: recognize([{ L: 500, A: 33 }, { L: 300, A: 71 }, { L: 500, A: 0 }]) === null, text: 'Fantasieform: keine Vorlage' });
  checks.push({ ok: legParam(b, 3) === 'A' && legParam(b, 0) === 'H', text: 'Bügel: Schenkel 4 hängt an A, Schenkel 1 an H (Ziehen ändert beide)' });
  checks.push({ ok: bendParam(templateById('kroepfung'), 0).sign === -1 && bendParam(templateById('kroepfung'), 1).key === 'α' && bendParam(b, 0) === null, text: 'Winkel-Parameter mit Vorzeichen, feste Winkel ohne' });
  checks.push({ ok: paramsFromSchenkel(b, [{ L: 1, A: 0 }]) === null, text: 'falsche Schenkelzahl: keine Parameter' });
  const icons = TEMPLATES.map((t) => [t.id, paletteIcon(t.id)]);
  const badIcons = icons.filter(([, s]) => !s.startsWith('<svg') || s.includes('NaN') || s.length < 400).map(([id]) => id);
  checks.push({ ok: badIcons.length === 0 && paletteIcon('gibtsnicht') === '' && freeFormIcon().includes('stroke-dasharray'), text: `Palette: Stahl-Piktogramm für alle ${TEMPLATES.length} Formen${badIcons.length ? ` (fehlerhaft: ${badIcons.join(', ')})` : ''}` });
  return [{ title: 'Formpalette', checks }];
}
