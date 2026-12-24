// Tests für das Laden der Module: Der Start lädt nur, was die erste Berechnung braucht (js/mode-modules.js); alles
// andere kommt später, steht aber in der Import-Map und im Offline-Speicher. Gelesen werden die Dateien selbst.
import { MODE_MODULES, START_MODE } from './mode-modules.js';
import { MODES, sanitizeModel, clone } from './model.js';
import { EXAMPLES } from './examples.js';
import { compute, MODULE_PARTS } from './app.js';
import { AREAS } from './messages.js';
import { AREA_SOLUTIONS } from './solution-base.js';
import { SKETCH_KINDS, hasSketch } from './solution-sketch.js';
import * as earth from './earth-pressure.js';
import * as sheet from './sheet-pile.js';
import * as wall from './retaining-wall.js';
import * as slope from './slope.js';
import * as footing from './footing.js';
import './solution-sheet.js';
import './solution-wall.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });

// Datei unter web/ als Text (Node: vom Datenträger, Browser: vom Server); null, wenn es sie nicht gibt
async function readWebFile(name) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const { readFile } = await import('node:fs/promises');
      return (await readFile(new URL(`../${name}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
    }
    const response = await fetch(new URL(`../${name}`, import.meta.url), { cache: 'no-cache' });
    return response.ok ? (await response.text()).replace(/\r\n/g, '\n') : null;
  } catch {
    return null;
  }
}

// Adresse unter web/ aus einem Import in der Datei `from` ('js/app.js' + '../shared/flash.js' → 'shared/flash.js')
const resolve = (from, path) => new URL(path, `http://x/${from}`).pathname.slice(1);
const staticImports = (from, text) => [...text.matchAll(/^(?:import|export)\s(?:[^'";]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)].map((m) => resolve(from, m[1]));

// Alles, was die Dateien `roots` fest importieren, mit ihnen selbst
const texts = new Map();
async function closure(roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    if (!texts.has(name)) texts.set(name, await readWebFile(name));
    if (texts.get(name) !== null) queue.push(...staticImports(name, texts.get(name)));
  }
  return seen;
}
const inJs = (paths) => paths.map((path) => resolve('js/app.js', path));

async function loadGroup() {
  const checks = [];
  const start = await closure(['js/app.js', ...inJs(MODE_MODULES[START_MODE])]);
  const lost = [...start].filter((name) => texts.get(name) === null);
  checks.push(check(start.size > 20 && !lost.length, `Start: ${start.size} Module gelesen${lost.length ? ` – fehlt: ${lost.join(', ')}` : ''}`));
  checks.push(check(MODES.every((mode) => Array.isArray(MODE_MODULES[mode])) && Object.keys(MODE_MODULES).every((mode) => MODES.includes(mode)), 'Jede Berechnung hat ihre Liste (mode-modules.js)'));

  // Was der Start nicht mehr lädt
  const others = MODES.flatMap((mode) => inJs(MODE_MODULES[mode])).filter((name) => !inJs(MODE_MODULES[START_MODE]).includes(name));
  const late = [...new Set([...others, 'shared/photo-import.js', 'js/photo-task.js', 'js/soil-dialog.js', 'shared/i18n-en.js'])];
  const early = late.filter((name) => start.has(name));
  checks.push(check(!early.length, `Start ohne die Module der anderen Berechnungen, ohne Foto-Dialog und ohne englisches Wörterbuch${early.length ? ` – lädt aber ${early.join(', ')}` : ''}`));

  // Je Berechnung in einer Runde: Was ihre Module fest importieren, steht in ihrer Liste oder gehört zum Start
  for (const mode of MODES) {
    const listed = inJs(MODE_MODULES[mode]);
    const gap = [...await closure(listed)].filter((name) => !start.has(name) && !listed.includes(name));
    checks.push(check(!gap.length, `${mode}: Liste vollständig, nichts kommt erst in einer zweiten Runde${gap.length ? ` – es fehlt ${gap.join(', ')}` : ''}`));
  }

  // Was sich beim Laden anmeldet (Lösungsweg, Meldungen, Skizzen eines Bereichs), muss in der Liste der Berechnung stehen:
  // Diese Tests importieren solche Module selbst, darum fiele ein fehlender Eintrag hier sonst nicht auf. Gesucht wird in
  // allen Modulen der Import-Map (tools/stamp-web-version.mjs nimmt jedes Modul unter js/ und shared/ auf), also auch in
  // solchen, die in keiner Liste stehen
  const areaOf = { sheetPile: 'sheet', wall: 'wall', slope: 'slope', footing: 'footing' };
  const mapHtml = await readWebFile('index.html');
  const mapped = mapHtml ? [...mapHtml.matchAll(/"\.\/((?:js|shared)\/[^"?]+\.js)": "\.\/[^"]+\?v=/g)].map((m) => m[1]) : [];
  const every = await closure(['js/app.js', ...MODES.flatMap((mode) => inJs(MODE_MODULES[mode])), ...mapped]);
  const registers = [...every].flatMap((name) => {
    const text = texts.get(name) || '';
    const areas = [...text.matchAll(/\b(?:registerSolution|addMessages)\(\s*'(\w+)'/g)].map((m) => m[1]);
    const sketch = /^js\/solution-sketch-(\w+)\.js$/.exec(name);
    if (sketch && /\bregisterSketches\(/.test(text)) areas.push(sketch[1]);
    return areas.map((area) => [name, area]);
  });
  checks.push(check(['sheet', 'wall', 'slope', 'footing'].every((area) => registers.some(([, a]) => a === area)) && registers.some(([n]) => n === 'js/solution-sketch-wall.js'),
    `Anmeldungen gefunden: ${registers.map(([n, a]) => `${n.replace('js/', '')} (${a})`).join(', ')}`));
  for (const mode of MODES) {
    const reach = await closure([...start, ...inJs(MODE_MODULES[mode])]);
    const absent = registers.filter(([name, area]) => area === areaOf[mode] && !reach.has(name)).map(([name]) => name);
    checks.push(check(!absent.length, `${mode}: alles, was sich für diese Berechnung anmeldet, wird mitgeladen${absent.length ? ` – fehlt: ${absent.join(', ')}` : ''}`));
  }

  // Seite und Offline-Speicher (tools/stamp-web-version.mjs)
  const all = await closure(['js/app.js', ...MODES.flatMap((mode) => inJs(MODE_MODULES[mode])), 'shared/photo-import.js', 'js/photo-task.js', 'js/soil-dialog.js', 'shared/i18n-en.js']);
  const html = await readWebFile('index.html');
  if (html) {
    const preload = [...html.matchAll(/<link rel="modulepreload" href="\.\/([^"?]+)\?v=\d+">/g)].map((m) => m[1]);
    const wanted = [...start].filter((name) => name !== 'js/app.js');
    const missing = wanted.filter((name) => !preload.includes(name));
    const extra = preload.filter((name) => !start.has(name));
    checks.push(check(!missing.length && !extra.length && new Set(preload).size === preload.length,
      `index.html: modulepreload genau für den Start (${preload.length})${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}${extra.length ? ` – zu viel: ${extra.join(', ')}` : ''}`));
    const unmapped = [...all].filter((name) => !html.includes(`"./${name}": "./${name}?v=`));
    checks.push(check(!unmapped.length, `index.html: Import-Map kennt alle ${all.size} Module${unmapped.length ? ` – fehlt: ${unmapped.join(', ')}` : ''}`));
    checks.push(check(/if \(document\.documentElement\.lang === 'en'\) \{[^<]*'\.\/shared\/i18n-en\.js\?v=\d+'/.test(html), 'index.html: Auf Englisch kommt das gemeinsame Wörterbuch gleich mit'));
  }
  const sw = await readWebFile('sw.js');
  if (sw) {
    const unsaved = [...all].filter((name) => !sw.includes(`"./${name}?v=`));
    checks.push(check(!unsaved.length, `sw.js: alle ${all.size} Module im Offline-Speicher${unsaved.length ? ` – fehlt: ${unsaved.join(', ')}` : ''}`));
  }
  return { title: 'Laden: Start nur mit den Modulen der ersten Berechnung', checks };
}

async function partsGroup() {
  const checks = [];
  // Plätze in app.js: Funktion vorhanden, Pfad in den Listen
  const listed = new Set(Object.values(MODE_MODULES).flat());
  for (const [path, [part, fn]] of Object.entries(MODULE_PARTS)) {
    const module = await import(path);
    checks.push(check(listed.has(path) && typeof module[fn] === 'function', `${path}: ${fn}() für „${part}“`));
  }
  // Jede Berechnung rechnet mit genau den Rechenkernen ihrer Liste (wie die Seite mit readyMods)
  const firstOf = (mode) => EXAMPLES.find((example) => example.model.mode === mode);
  const mainOf = { earth: 'ep', atRest: 'ep', sheetPile: 'sheet', wall: 'wall', slope: 'slope', footing: 'footing' };
  for (const mode of MODES) {
    const own = {};
    for (const path of MODE_MODULES[mode]) if (MODULE_PARTS[path]) own[MODULE_PARTS[path][0]] = await import(path);
    const example = firstOf(mode);
    const result = example ? compute(sanitizeModel(clone(example.model)), own) : null;
    checks.push(check(result && result[mainOf[mode]] && !(result.crashed || []).length, `${mode}: rechnet allein mit den Modulen seiner Liste (${example ? example.id : 'kein Beispiel'})`));
  }
  checks.push(check(typeof AREA_SOLUTIONS.sheet === 'function' && typeof AREA_SOLUTIONS.wall === 'function', 'Lösungswege von Spundwand und Stützmauer melden sich an'));
  const undrawn = SKETCH_KINDS.filter((kind) => !hasSketch(kind));
  checks.push(check(!undrawn.length, `Alle Schrittskizzen angemeldet${undrawn.length ? ` – fehlt: ${undrawn.join(', ')}` : ''}`));

  // Meldungen: Jeder Rechenkern bringt seine Texte selbst mit, und kein Ergebnis braucht Texte einer anderen Berechnung
  const cores = { sheet: 'js/sheet-pile.js', wall: 'js/retaining-wall.js', slope: 'js/slope.js', footing: 'js/footing.js' };
  for (const [area, name] of Object.entries(cores)) {
    const text = await readWebFile(name);
    if (text !== null) checks.push(check(staticImports(name, text).includes(`js/messages-${area}.js`) && AREAS[area], `${name} importiert messages-${area}.js`));
  }
  const areaOf = { sheetPile: 'sheet', wall: 'wall', slope: 'slope', footing: 'footing' };
  const foreign = new Set();
  const changes = [() => {}, (m) => { m.q = 500; }, (m) => { m.gws = 0.1; }, (m) => { m.layers.forEach((l) => { l.c = 5; l.phi = 15; }); }, (m) => { m.T = 0.3; m.H = 9; }];
  for (const example of EXAMPLES) {
    for (const change of changes) {
      const model = sanitizeModel(clone(example.model));
      change(model);
      const result = compute(model, { earth, sheet, wall, slope, footing });
      const known = { ...AREAS.model, ...AREAS.earth, ...AREAS[areaOf[model.mode]] };
      for (const part of [result.ep, result.sheet, result.wall, result.slope, result.footing]) {
        for (const item of part ? [...(part.errors || []), ...(part.warnings || [])] : []) if (!known[item.code]) foreign.add(`${model.mode}: ${item.code}`);
      }
    }
  }
  checks.push(check(!foreign.size, `Meldungen jeder Berechnung aus ihrem eigenen Bereich${foreign.size ? ` – fremd: ${[...foreign].join(', ')}` : ''}`));
  return { title: 'Laden: Module, die sich selbst anmelden', checks };
}

export async function testGroups() {
  return [await loadGroup(), await partsGroup()];
}
