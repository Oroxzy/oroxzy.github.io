// Tests SSHV-Figur und Bearbeitungsgrad (RL 2025 Anhang B und Ziff. 7)
import { sshvFigure, figureText, weightByBg, checkWithFigure } from './figure.js';
import { TEMPLATES, templateById, toSchenkel, defaultParams } from './shapes.js';
import { summarize } from './rebar-core.js';
import { exampleModel } from './example.js';

const pos = (id, over = {}, extra = {}) => {
  const tpl = templateById(id);
  const params = { ...defaultParams(tpl), ...over };
  return { stk: 2, ds: 12, rolle: 'd3', form: { vorlage: id, params, schenkel: toSchenkel(tpl, params) }, ...extra };
};
const free = (schenkel, extra = {}) => ({ stk: 2, ds: 12, rolle: 'd3', form: { vorlage: null, params: null, schenkel }, ...extra });

export function testGroups() {
  const checks = [];
  const expect = { gerade: 'Fix/Fix', winkel90: '103/1', winkel: '104/1', u: '205/1', z: '231/2', kroepfung: '209/1', buegel135: '553/2', buegel90: '501/1', haken1: '101/1', haken2: '201/1', schlaufe: '101/1', stuetzbuegel: '433/2' };
  const got = TEMPLATES.map((t) => { const f = sshvFigure(pos(t.id)); return [t.id, `${f.nr}/${f.bg}`]; });
  const wrong = got.filter(([id, v]) => expect[id] !== v);
  checks.push({ ok: wrong.length === 0 && got.length === 12, text: `alle 12 Palettenformen: Nummer und BG nach Figurenliste${wrong.length ? ` (falsch: ${wrong.map((w) => w.join(' ')).join(', ')})` : ''}` });
  checks.push({ ok: sshvFigure(pos('winkel', { α: 120 })).nr === '105' && sshvFigure(pos('winkel', { α: 90 })).nr === '103' && sshvFigure(pos('winkel90', { A: 400, B: 400 })).nr === '102' && sshvFigure(pos('winkel90', { A: 400, B: 403 })).nr === '102' && sshvFigure(pos('u', { C: 200 })).nr === '206', text: 'Winkel 90° mit gleich langen Schenkeln = 102 (auf 5 mm), sonst 103; Winkel schräg spitz = 105; U mit ungleichen Schenkeln = 206' });
  checks.push({ ok: sshvFigure(pos('haken1', { α: 135 })).nr === '105' && sshvFigure(pos('haken1', { α: 90 })).nr === '103' && sshvFigure(pos('haken2', { α: 135 })).nr === '221' && sshvFigure(pos('haken2', { α: 90 })).nr === '205', text: 'Hakenwinkel: Endhaken 135° = 105, 90° = 103 (ungleiche Schenkel); zwei Haken 135° = 221, 90° = 205' });
  const z = sshvFigure(free([{ L: 300, A: -90 }, { L: 400, A: 90 }, { L: 300, A: 0 }]));
  const hookFirst = sshvFigure(free([{ L: 150, A: 180 }, { L: 2000, A: 0 }]));
  checks.push({ ok: z.nr === '231' && z.bg === '2' && hookFirst.nr === '101', text: 'auch ohne Vorlage erkannt: gespiegelte Z-Form = 231 (BG 2), Haken am Anfang = 101' });
  const d1 = sshvFigure(pos('u', {}, { rolle: 'd1' }));
  const own = sshvFigure(pos('schlaufe', {}, { rolle: 300 }));
  checks.push({ ok: d1.nr === '205' && d1.bg === 'S' && /≠ d3/.test(d1.reasons[0]) && own.nr === '184' && own.bg === 'S', text: 'Biegerolle d1: Figur bleibt 205, BG S (RL 7.3); Schlaufe mit eigener Rolle = 184 (BG S)' });
  const tiny = sshvFigure(pos('buegel135', { A: 30, B: 30, H: 40 }));
  checks.push({ ok: tiny.nr === '553' && tiny.bg === 'S' && tiny.reasons.some((r) => /21 cm/.test(r)), text: 'geschlossener Bügel unter 21 cm: BG S (RL 7.4)' });
  const odd = sshvFigure(free([{ L: 600, A: 45 }, { L: 400, A: -30 }, { L: 500, A: 0 }]));
  checks.push({ ok: odd.nr === null && odd.bg === 'S' && !odd.known && figureText(odd) === 'freie Form · BG S?' && figureText(sshvFigure(pos('z'))) === 'SSHV 231 · BG 2', text: 'freie Form ausserhalb der Palette: keine Nummer, «BG S?» (die Biegerei ordnet zu)' });
  const l = exampleModel({ today: '01.12.2026' }).projekt.listen[0];
  const w = weightByBg(l);
  const s = summarize(l);
  const sum = Math.round((w.Fix + w[1] + w[2] + w.S) * 100) / 100;
  checks.push({ ok: Math.abs(sum - s.totalKg) < 0.05 && Math.abs(w.Fix - s.totalFixKg) < 0.05 && w[2] > 0 && w.S > 0, text: `Beispielliste: Gewicht je BG (Fix ${w.Fix}, 1: ${w[1]}, 2: ${w[2]}, S: ${w.S} kg) ergibt das Gesamttotal ${s.totalKg} kg` });
  // Rechnungsprüfung 23.12.2026, RA-6: frei erfasste Form, die als SSHV-Figur erkannt wird – kein Hinweis «Freie Form»
  const freiZ = { stk: 2, ds: 12, rolle: 'd3', form: { vorlage: null, params: null, schenkel: [{ L: 300, A: -90 }, { L: 400, A: 90 }, { L: 300, A: 0 }] } };
  const zHints = checkWithFigure(freiZ).filter((m) => m.text.includes('Freie Form'));
  checks.push({ ok: figureText(sshvFigure(freiZ)) === 'SSHV 231 · BG 2' && zHints.length === 0, text: `freie Form Z gespiegelt (30 / −90° / 40 / 90° / 30 cm): «SSHV 231 · BG 2» ohne widersprüchlichen Hinweis «Freie Form» (${zHints.map((m) => m.text).join(' | ') || 'kein Hinweis'})` });
  const wirr = { stk: 2, ds: 12, rolle: 'd3', form: { vorlage: null, params: null, schenkel: [{ L: 300, A: 30 }, { L: 400, A: 70 }, { L: 250, A: -110 }, { L: 300, A: 0 }] } };
  checks.push({ ok: !sshvFigure(wirr).known && checkWithFigure(wirr).some((m) => m.text.includes('Freie Form')), text: 'Form ausserhalb der Figurenliste: Hinweis «Freie Form» bleibt' });
  return [{ title: 'SSHV-Figur und Bearbeitungsgrad', checks }];
}
