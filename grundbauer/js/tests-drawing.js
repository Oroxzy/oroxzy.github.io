// Zeichnungsregeln für alle Bilder (grosse Skizzen und Schrittskizzen), Prüfrunde 19.12.2026:
// Schrift mindestens 11 px (am Handy ist die Anzeige so gross wie gezeichnet), Linienstärken wie auf einem Bauplan,
// echtes Minuszeichen, kein roher Unterstrich.
import { EXAMPLES } from './examples.js';
import { drawFigure, LINE_WEIGHTS } from './figure.js';
import { drawSlopeFigure } from './slope-figure.js';
import { drawFootingFigure } from './footing-figure.js';
import { renderSolution } from './solution.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeSheetPile } from './sheet-pile.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { computeSlope } from './slope.js';
import { computeFooting } from './footing.js';
import { sanitizeModel, clone, activeLayers, passiveLayers, SKETCH_STYLES } from './model.js';
import { setLanguage, lang } from './i18n.js';
import { hatchPaths } from './print-hatch.js';
// Lösungswege und Skizzen von Spundwand und Stützmauer melden sich beim Laden an
import './solution-sheet.js';
import './solution-wall.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const MIN_FONT = 11;

export function solveAny(raw) {
  const model = sanitizeModel(clone(raw));
  if (model.mode === 'slope') return { model, calc: computeSlope(model) };
  if (model.mode === 'footing') return { model, calc: computeFooting(model) };
  const ep = model.mode === 'wall' ? computeEarthPressure(model, wallEarthPressureOptions(model)) : computeEarthPressure(model);
  return { model, ep, extra: {
    sheetPile: model.mode === 'sheetPile' ? computeSheetPile(model, ep) : undefined,
    wall: model.mode === 'wall' ? computeWall(model, ep) : undefined,
  } };
}

export function drawAny({ model, ep, extra, calc }, view = {}) {
  const order = [...activeLayers(model), ...passiveLayers(model)];
  const colorOf = (id) => { const at = order.findIndex((l) => l.id === id); return at < 0 ? 1 : (at % 8) + 1; };
  const v = { width: 700, decimals: 2, pressure: 'normal', colorOf, ...view };
  const out = model.mode === 'slope' ? drawSlopeFigure(model, calc, v) : model.mode === 'footing' ? drawFootingFigure(model, calc, v) : drawFigure(model, ep, extra, v);
  return typeof out === 'string' ? out : out.svg;
}

// Beschriftungen eines Bildes: Schriftgrösse und Text (Hoch- und Tiefstellung zählt nicht als eigene Beschriftung)
const labelsOf = (svg) => [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => ({
  size: Number((m[1].match(/font-size="([\d.]+)"/) || [])[1]), text: m[2].replace(/<[^>]+>/g, '').replace(/\u200b/g, ''),
}));
// Helligkeit der ersten Farbe #rrggbb in einer Regel (0 schwarz, 1 weiss)
const luminance = (body) => {
  const hex = (body.match(/#([0-9a-f]{6})/i) || [])[1];
  return hex ? [0, 2, 4].reduce((sum, i, n) => sum + (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][n], 0) : 1;
};
const strokes = (svg, cls) => [...svg.matchAll(new RegExp(`<(?:line|polyline|polygon|path)[^>]*class="${cls}(?: [^"]*)?"[^>]*>`, 'g'))]
  .filter((m) => !/stroke="none"/.test(m[0])).map((m) => Number((m[0].match(/stroke-width="([\d.]+)"/) || [])[1])).filter((w) => Number.isFinite(w));

async function readText(name) {
  if (typeof document === 'undefined') {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  }
  const response = await fetch(new URL(`../${name}`, import.meta.url));
  return response.text();
}
const rulesOf = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

export async function testGroups() {
  const groups = [];
  const before = lang();
  try {
    {
      const checks = [];
      const steps = { all: 0, small: 0 };
      for (const code of ['de', 'en']) {
        setLanguage(code, { store: false });
        for (const ex of EXAMPLES) {
          const solved = solveAny(ex.model);
          const bad = [];
          for (const width of [280, 322, 700, 1100]) {
            for (const l of labelsOf(drawAny(solved, { width, style: 'hatch' }))) if (!(l.size >= MIN_FONT)) bad.push(`${width} px: „${l.text}“ ${l.size}`);
          }
          const { model, ep, extra } = solved;
          const html = model.mode === 'slope' || model.mode === 'footing' ? '' : renderSolution(model, ep, extra, { mode: 'explain', decimals: 2, sketch: { style: 'hatch' } });
          for (const m of html.matchAll(/<figure class="sol-sk"[^>]*>([\s\S]*?)<\/figure>/g)) {
            for (const l of labelsOf(m[1])) { steps.all++; if (!(l.size >= MIN_FONT)) steps.small++; }
          }
          checks.push(check(!bad.length, `${code}, ${ex.id}: grosse Skizze mit Schrift ab ${MIN_FONT} px${bad.length ? ` – ${bad.slice(0, 3).join('; ')}` : ''}`));
        }
      }
      // In dicht beschrifteten Schrittskizzen darf eine Zahl kleiner stehen, statt ganz zu fehlen – aber nur selten.
      checks.push(check(steps.all > 500 && steps.small / steps.all < 0.06, `Schrittskizzen: ${steps.small} von ${steps.all} Beschriftungen unter ${MIN_FONT} px (höchstens 6 %)`));
      groups.push({ title: 'Zeichnungen: Schrift mindestens 11 px', checks });
    }
    setLanguage('de', { store: false });
    {
      const checks = [];
      const W = LINE_WEIGHTS;
      checks.push(check(W.ground > W.cut && W.cut > W.edge && W.edge > W.dim && W.dim > W.ext && W.ext > W.hatch, 'Stufen: Gelände > Schnitt > Kante > Masslinie > Hilfslinie > Schraffur'));
      for (const id of ['stuetzmauer', 'boeschung-gws-auflast', 'fundament-einzel-ausmitte']) {
        const solved = solveAny(EXAMPLES.find((e) => e.id === id).model);
        for (const style of SKETCH_STYLES) {
          for (const width of [322, 700]) {
            const svg = drawAny(solved, { width, style });
            const ground = strokes(svg, 'gb-terrain').filter((w) => w > 1.2); // ohne den Erdkamm
            const cut = strokes(svg, 'gb-concrete');
            const dim = [...strokes(svg, 'dim-line'), ...strokes(svg, 'dim-ext')];
            const ok = ground.length && dim.length && Math.max(...dim) <= 0.8 && Math.min(...ground) >= 2.4
              && (id === 'boeschung-gws-auflast' || (cut.length && Math.min(...cut) >= 1.5 && Math.min(...cut) > 1.8 * Math.max(...dim) && Math.min(...ground) > Math.max(...cut)));
            checks.push(check(ok, `${id}, ${style}, ${width} px: Gelände ${ground[0]}, Beton ${cut[0] ?? '–'}, Masse ${Math.max(...dim)}`));
          }
        }
      }
      groups.push({ title: 'Zeichnungen: Linienstärken wie auf einem Bauplan', checks });
    }
    {
      // Druck: jedes Muster der grossen Skizzen lässt sich als Linien auslegen (sonst legt Chrome ein Pixelbild ins PDF)
      const checks = [];
      const seen = new Map();
      for (const ex of EXAMPLES) {
        const solved = solveAny(ex.model);
        for (const style of SKETCH_STYLES) {
          for (const m of drawAny(solved, { width: 700, style, print: true }).matchAll(/<pattern id="([^"]+)" width="([^"]+)" height="([^"]+)"[^>]*?(?: patternTransform="([^"]+)")?>([\s\S]*?)<\/pattern>/g)) {
            seen.set(m[1], { width: Number(m[2]), height: Number(m[3]), transform: m[4] || '', body: m[5] });
          }
        }
      }
      const open = [...seen].filter(([, p]) => { const d = hatchPaths(p, { x: 40, y: 60, width: 420, height: 260 }); return !d || /NaN|undefined/.test(d); }).map(([id]) => id);
      checks.push(check(seen.size > 20 && !open.length, `${seen.size} Muster werden im Druck zu Linien${open.length ? ` – nicht: ${open.slice(0, 4).join(', ')}` : ''}`));
      const line = '<line class="gb-hatch" x1="-1" y1="2.5" x2="6" y2="2.5" stroke="#d0312d" stroke-width="0.6"/>';
      const flat = hatchPaths({ width: 5, height: 5, body: line }, { x: 0, y: 0, width: 50, height: 20 });
      const rows = [...flat.matchAll(/M(-?[\d.]+),(-?[\d.]+)H(-?[\d.]+)/g)].map((m) => m.slice(1).map(Number));
      checks.push(check([2.5, 7.5, 12.5, 17.5].every((y) => rows.some((r) => r[1] === y && r[0] <= 0 && r[2] >= 50)), 'Waagrechte Schraffur: durchgehende Linien im Abstand der Kachel über die ganze Fläche'));
      // um 45° gedreht: Die Ecken der Fläche liegen im ausgelegten Bereich
      const turned = [...hatchPaths({ width: 6, height: 6, body: line, transform: 'rotate(45)' }, { x: 100, y: 50, width: 80, height: 40 }).matchAll(/M(-?[\d.]+),(-?[\d.]+)H(-?[\d.]+)/g)].map((m) => m.slice(1).map(Number));
      const c = Math.SQRT1_2;
      const inside = [[100, 50], [180, 50], [100, 90], [180, 90]].every(([x, y]) => { const u = (x + y) * c; const v = (y - x) * c; return turned.some((r) => r[0] <= u && r[2] >= u) && Math.min(...turned.map((r) => r[1])) <= v && Math.max(...turned.map((r) => r[1])) >= v; });
      checks.push(check(inside, 'Schräge Schraffur deckt alle vier Ecken der Fläche'));
      checks.push(check(hatchPaths({ width: 5, height: 5, body: '<rect width="2" height="2" fill="red"/>' }, { x: 0, y: 0, width: 9, height: 9 }) === null, 'Unbekanntes Element: Das Muster bleibt stehen'));
      groups.push({ title: 'Zeichnungen: Schraffur im Druck als Linien statt als Pixelbild', checks });
    }
  } finally {
    setLanguage(before, { store: false });
  }
  {
    // Papierstile (Lehrbuch, Sepia, Tusche) bleiben im dunklen Farbschema hell: Keine dunkle Regel darf sie treffen,
    // ausser denen, die ihnen das helle Blatt geben.
    const checks = [];
    const figure = rulesOf(await readText('css/figure.css')).filter((r) => r.sel.includes('[data-theme="dark"]'));
    const sketch = rulesOf(await readText('css/solution-sketch.css')).filter((r) => r.sel.includes('[data-theme="dark"]'));
    const NOT_PAPER = /:not\([^)]*\.gb-style-book, \.gb-style-sepia, \.gb-style-accent\)/;
    const dark = [...figure, ...sketch].filter((r) => /gb-sketch|sol-sk|svg/.test(r.sel) && !NOT_PAPER.test(r.sel));
    const wrong = dark.filter((r) => {
      if (/^\s*(?:background: #ffffff; border-radius: 4px;|background: #ffffff;|background: color-mix\(in srgb, #ffffff 82%, transparent\);|color: #475569;)\s*$/.test(r.body)) return false;
      const back = r.sel.match(/\[(stroke|fill)="([^"]+)"\]\s*$/); // Gegenregel: gezeichnete Farbe bleibt
      if (back) return r.body.trim() !== `${back[1]}: ${back[2]};`;
      return !/\.dim-(?:line|ext|tick|text)\s*$/.test(r.sel) || !(luminance(r.body) < 0.45);
    });
    // shared/app.css hellt im Dunkeln in jedem Skizzenfeld Farben auf: zu jeder dieser Regeln braucht es eine Gegenregel
    const brightened = rulesOf(await readText('shared/app.css')).filter((r) => /data-theme="dark"\].*figure-box/.test(r.sel)).flatMap((r) => [...r.sel.matchAll(/\[(stroke|fill)="([^"]+)"\]/g)].map((m) => `[${m[1]}="${m[2]}"]`));
    const open = brightened.filter((part) => !dark.some((r) => r.sel.includes('gb-style-book, .gb-style-sepia, .gb-style-accent') && r.sel.trim().endsWith(part)));
    checks.push(check(brightened.length > 15 && !open.length, `Farben, die shared/app.css im Dunkeln aufhellt, bleiben auf dem hellen Blatt (${brightened.length})${open.length ? ` – ohne Gegenregel: ${open.slice(0, 4).join(', ')}` : ''}`));
    checks.push(check(figure.length > 20 && !wrong.length, `Dunkles Farbschema lässt Lehrbuch, Sepia und Tusche hell${wrong.length ? ` – ${wrong.slice(0, 2).map((r) => r.sel.slice(0, 120)).join('; ')}` : ''}`));
    checks.push(check(dark.some((r) => /gb-style-book, \.gb-style-accent/.test(r.sel) && /background: #ffffff/.test(r.body)), 'Lehrbuch und Tusche zeichnen im dunklen Farbschema auf weissem Blatt'));
    // auch die vorläufige Skizze (app.js, Klasse gb-fig-<Stil>): Lehrbuch und Tusche waren im Dunkeln helle Tinte auf dunkler
    // Karte (Änderungsprüfung 20.12.2026)
    const gbCss = await readText('css/grundbauer.css');
    const fbDark = rulesOf(gbCss).filter((r) => r.sel.includes('[data-theme="dark"]') && /\.gb-fig:is\(\.gb-fig-book, \.gb-fig-accent\)/.test(r.sel));
    const inkOf = (r) => (r.body.match(/--gb-fig-ink:\s*(#[0-9a-f]{6})/i) || [])[1];
    checks.push(check(fbDark.length > 0 && fbDark.every((r) => !inkOf(r) || luminance(inkOf(r)) < 0.2) && fbDark.some((r) => /background: #ffffff/.test(r.body) && inkOf(r)),
      'Vorläufige Skizze: Lehrbuch und Tusche im dunklen Farbschema mit dunkler Tinte auf weissem Blatt'));
    // Schrift der vorläufigen Skizze: aus der gezeigten Breite (app.js fbFont, --gb-fb), nicht mehr in Stufen nach der App-Breite
    // (neben der Eingabe und im Breitbild war sie unter 11 px, Änderungsprüfung 20.12.2026; Breiten in tests-ui.js)
    const fbRules = rulesOf(gbCss).filter((r) => /\.gb-fig text/.test(r.sel) && /font-size/.test(r.body));
    checks.push(check(fbRules.length >= 3 && fbRules.every((r) => /var\(--gb-fbm?, 1[12]\.5px\)/.test(r.body)) && !/@container app[^{]*\{\s*\.gb-fig text/.test(gbCss),
      `Vorläufige Skizze: Schrift aus --gb-fb (${fbRules.length} Regeln), keine Stufen nach der App-Breite`));
    // Saum wie die Texte der fertigen Skizzen (Kontrast der GWS-Kote, „Sohle“ und Schichtangaben auf dem Boden, 21.12.2026)
    const halo = rulesOf(gbCss).filter((r) => /^\.gb-fig(:is\([^)]*\))? text$/.test(r.sel.trim()));
    checks.push(check(halo.some((r) => /paint-order: stroke/.test(r.body) && /stroke: var\(--card\)/.test(r.body)) && halo.some((r) => /stroke: var\(--gb-fig-paper\)/.test(r.body)),
      'Vorläufige Skizze: Texte auf dem Boden mit Saum in Karten- bzw. Papierfarbe'));
    // .gb-muted (12.5 px) gilt nicht für Texte in Skizzen: deren Fusszeilen tragen die Klasse und sind mit ihrer eigenen
    // Schriftgrösse gemessen (Abnahme 21.12.2026: Fusszeile links abgeschnitten, Liste „passiv 1: …“ darunter)
    const mutedFont = rulesOf(gbCss).filter((r) => /\.gb-muted\b/.test(r.sel) && /font-size/.test(r.body));
    checks.push(check(mutedFont.length > 0 && mutedFont.every((r) => r.sel.split(',').every((part) => !/\.gb-muted\b/.test(part) || /\.gb-muted:not\(text\)/.test(part))),
      'Schrift von .gb-muted nicht für Texte in Skizzen (die Skizze misst mit ihrer eigenen Schriftgrösse)'));
    groups.push({ title: 'Zeichnungen: Papierstile bleiben im dunklen Farbschema hell', checks });
  }
  {
    // für .sol-eq und das Wurzelzeichen stehen die Regeln seit 24.12.2026 im gemeinsamen Teil
    const solution = rulesOf(await readText('css/solution.css'));
    const shared = rulesOf(await readText('shared/app.css'));
    groups.push({ title: 'Lösungsweg am Handy', checks: [
      check(solution.some((r) => r.sel === '#solution .sol-body .sol-res .tex-part' && /white-space: normal/.test(r.body)) && shared.some((r) => r.sel === '.sol-eq .tex-part' && /white-space: normal/.test(r.body)), 'Mehrere Werte in einer Zeile: ein zu breiter Wert bricht um, statt aus dem Bild zu laufen (UM-1)'),
    ] });
    // KaTeX legt das Wurzelzeichen (.hide-tail) über alles unter der Wurzel; ohne die Regel zeigen φ, δ, α, β in K_ah und
    // K_ph keine Erklärung (Meldung des Nutzers vom 21.12.2026). Sie muss nach der .vlist-Regel in shared/app.css laden.
    const html = await readText('index.html');
    // app.css macht aus jedem span im Titel eine eigene graue Zeile; „M_max = …“ gehört zum Urteil (24.12.2026)
    const title = rulesOf(await readText('css/grundbauer.css')).find((r) => r.sel === '.task-title .gb-nb');
    const app = await readText('js/app.js');
    groups.push({ title: 'Kopfzeile und Eingabe der Böschung', checks: [
      check(title && /display: inline/.test(title.body) && /color: inherit/.test(title.body) && html.indexOf('css/grundbauer.css') > html.indexOf('shared/app.css'), 'Urteil: „M_max = …“ steht in der Zeile und in der Farbe des Urteils'),
      check(app.includes("berms.length ? 'L<sub>1</sub>' : 'L'") && app.includes('L<sub>${k + 1}</sub>'), 'Teillängen im Formular: L_1, L_2 … wie in Skizze und Lösungsweg'),
    ] });
    groups.push({ title: 'Erklärung beim Überfahren: Wurzelzeichen fängt die Maus nicht ab', checks: [
      check(shared.some((r) => r.sel === '.katex .vlist > span > .hide-tail' && /pointer-events: none/.test(r.body)), 'shared/app.css: .hide-tail ohne Zeiger'),
      check(html.indexOf('shared/app.css') > 0 && html.indexOf('css/solution.css') > html.indexOf('shared/app.css'), 'css/solution.css lädt nach shared/app.css'),
    ] });
  }
  return groups;
}
