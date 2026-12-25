// Tests der Skizze (figure.js): alle Beispiele in jeder Breite, Druckansicht und Sprache, Inhalt je Modus,
// „Eigene Lösung prüfen“ (cover) ohne Ergebnisse, Lage der Flächen und Koten, Netto-Verlauf, Extremfälle.
// Die Beiwerte der Spundwand in diesen Tests sind frei erfundene runde Zahlen, keine Tabellenwerte.
import { drawFigure, netSegments, levelText, COLORS, FIGURE_STYLES, FIGURE_STYLE_DEFS, soilKind } from './figure.js';
import { renderSolution } from './solution.js';
import { EXAMPLES } from './examples.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeSheetPile, coefSituationKey } from './sheet-pile.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { sanitizeModel, emptyModel, clone, activeLayers, passiveLayers, SKETCH_STYLES } from './model.js';
import { setLanguage, lang } from './i18n.js';
import { fixed } from '../shared/format.js';
// Lösungswege und Skizzen von Spundwand und Stützmauer melden sich beim Laden an
import './solution-sheet.js';
import './solution-wall.js';

const WIDTHS = [322, 700, 1400]; // 322 px: Skizzenbreite auf einem Handy mit 375 px
const VIEWS = ['normal', 'overlay', 'cohesion'];
const BAD = /NaN|undefined|Infinity|\[object/;
const check = (ok, text) => ({ ok: Boolean(ok), text });
const count = (text, needle) => text.split(needle).length - 1;
const byId = (id) => EXAMPLES.find((e) => e.id === id);

// Farbkennung wie in der Oberfläche: Platz in der Tabelle (aktiv, dann passiv)
const colorOfFor = (model) => (id) => {
  const order = [...activeLayers(model), ...passiveLayers(model)];
  const at = order.findIndex((layer) => layer.id === id);
  return at < 0 ? 1 : (at % 8) + 1;
};

// Rechnet ein Modell wie die Oberfläche: Erddruck (Stützmauer mit abgeleiteter Einbindetiefe), Spundwand, Stützmauer
function solve(raw) {
  const model = sanitizeModel(clone(raw));
  const ep = model.mode === 'wall' ? computeEarthPressure(model, wallEarthPressureOptions(model)) : computeEarthPressure(model);
  const extra = {
    sheetPile: model.mode === 'sheetPile' ? computeSheetPile(model, ep) : undefined,
    wall: model.mode === 'wall' ? computeWall(model, ep) : undefined,
  };
  return { model, ep, extra };
}

function draw(solved, view = {}) {
  return drawFigure(solved.model, solved.ep, solved.extra, { width: 700, decimals: 2, pressure: 'normal', colorOf: colorOfFor(solved.model), ...view });
}

// Sichtbarer Text einer Skizze (ohne Markup)
const textOf = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replace(/​/g, '')).join(' | ');

// Punkte aller Vielecke mit einer Klasse: [[x, y], …]
function polygonPoints(svg, cls) {
  const out = [];
  for (const m of svg.matchAll(new RegExp(`<polygon class="[^"]*\\b${cls}\\b[^"]*" points="([^"]+)"`, 'g'))) {
    out.push(m[1].split(' ').map((pair) => pair.split(',').map(Number)));
  }
  return out;
}

// deutsche Wörter, die im englischen Bild nicht stehen dürfen
const GERMAN = /[äöüÄÖÜß]|GWS|Sohle|Kippachse|Anker|Raumseite|Koten|Masse|Drücke|verkleinert|Mindest|Skizze|\berf\b|\bund\b|\bunter\b|\büber\b/;

function withLanguage(code, fn) {
  const before = lang();
  setLanguage(code, { store: false });
  try {
    return fn();
  } finally {
    setLanguage(before, { store: false });
  }
}

export function testGroups() {
  const groups = [];
  // Böschungen und Fundamente zeichnen eigene Module (eigene Tests), hier nur die Beispiele mit Erddruck
  const solvedAll = EXAMPLES.filter((ex) => !['slope', 'footing'].includes(ex.model.mode)).map((ex) => ({ ex, solved: solve(ex.model) }));

  // ---------------------------------------------------------------- alle Beispiele, Breiten, Ansichten
  {
    const checks = [];
    for (const { ex, solved } of solvedAll) {
      for (const width of WIDTHS) {
        for (const pressure of VIEWS) {
          let out = null;
          let error = null;
          try {
            out = draw(solved, { width, pressure });
          } catch (e) {
            error = e;
          }
          if (error || !out) {
            checks.push(check(false, `${ex.id} @${width} ${pressure}: Absturz ${error && error.stack}`));
            continue;
          }
          const { svg, frame } = out;
          const box = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
          const ok = svg.startsWith('<svg') && svg.endsWith('</svg>') && !BAD.test(svg) && !frame.failed
            && box && Number(box[1]) === frame.width && Number(box[2]) === frame.height && frame.width === width && frame.height > 120 && frame.height < 1400
            && count(svg, '<g') === count(svg, '</g>') && frame.results === true && frame.scale > 0;
          checks.push(check(ok, `${ex.id} @${width} ${pressure}: gültiges SVG ${frame.width}×${frame.height}, ohne NaN/undefined, mit Ergebnissen`));
        }
      }
    }
    groups.push({ title: 'Skizze: alle Beispiele in jeder Breite und Druckansicht', checks });
  }

  // ---------------------------------------------------------------- Inhalt je Beispiel
  {
    const checks = [];
    for (const { ex, solved } of solvedAll) {
      const { model, ep } = solved;
      const { svg, frame } = draw(solved, { width: 1000 });
      const text = textOf(svg);
      const act = activeLayers(model);
      checks.push(check(text.includes('±0.00') && text.includes(levelText(model.H)), `${ex.id}: Koten ±0.00 und Sohle ${levelText(model.H)}`));
      checks.push(check(act.every((layer) => text.includes(`γ = ${layer.gamma}`)) && act.every((layer) => svg.includes(`var(--gb-layer-${colorOfFor(model)(layer.id)},`)),
        `${ex.id}: jede aktive Schicht mit γ beschriftet und in ihrer Farbkennung`));
      checks.push(check(model.q > 0 ? text.includes(`q = ${model.q} kN/m²`) && svg.includes('gb-load-arrow') : !svg.includes('gb-load-arrow'), `${ex.id}: Auflast q als Lastpfeile`));
      if (model.gws !== null) checks.push(check(text.includes(`GWS ${levelText(model.gws)}`) && svg.includes('gb-water-line') && svg.includes('gb-water-mark'), `${ex.id}: GWS mit Kotensymbol`));
      else checks.push(check(!svg.includes('gb-water-line'), `${ex.id}: ohne Grundwasser keine Wasserlinie`));
      const side = ep.active || ep.atRest;
      const areas = polygonPoints(svg, 'gb-area-active');
      checks.push(check(side && areas.length === side.parts.length, `${ex.id}: eine Druckfläche je Teilschicht (${areas.length})`));
      const last = side.parts[side.parts.length - 1];
      checks.push(check(text.includes(fixed(last.eBottom, 2)) && text.includes(`= ${fixed(side.E, 2)} kN/m`) && text.includes(`z = ${fixed(side.z, 2)} m`),
        `${ex.id}: Randwert ${fixed(last.eBottom, 2)}, Resultierende ${fixed(side.E, 2)} und Lage z = ${fixed(side.z, 2)}`));
      checks.push(check(ep.passive ? polygonPoints(svg, 'gb-area-passive').length === ep.passive.parts.length && text.includes(`= ${fixed(ep.passive.E, 2)} kN/m`) : !svg.includes('gb-area-passive'),
        `${ex.id}: Erdwiderstand ${ep.passive ? 'als Fläche links der Achse mit Resultierender' : 'fehlt'}`));
      // Wasser nur unter der Sohle (Fall 2 der Spundwand): Wasserdruck ohne Teilflächen, nichts zu zeichnen
      const water = ep.water && ep.water.parts.length ? ep.water : null;
      checks.push(check(water ? polygonPoints(svg, 'gb-area-water').length === water.parts.length && text.includes(`W = ${fixed(water.E, 2)}`) : !svg.includes('gb-area-water'),
        `${ex.id}: Wasserdruck ${water ? 'auf eigener Achse' : 'fehlt'}`));
      checks.push(check(svg.includes(`gb-mode-${model.mode}`) && frame.wallX < frame.sectionRight && frame.axisX > frame.sectionRight, `${ex.id}: Modus ${model.mode}, Achse rechts vom Schnitt`));
    }
    // Modus-Besonderheiten
    {
      const rest = draw(solve(byId('ruhedruck').model)).svg;
      checks.push(check(textOf(rest).includes('Raumseite') && !rest.includes('gb-sole') && /e<tspan[^>]*>0<\/tspan>/.test(rest), 'Ruhedruck: Raumseite ohne Boden, Fläche heisst e0'));
      const free = draw(solve(byId('spundwand-frei').model)).svg;
      const anch = draw(solve(byId('spundwand-anker').model)).svg;
      checks.push(check(free.includes('gb-pile') && !free.includes('gb-anchor') && anch.includes('gb-anchor-head') && textOf(anch).includes('A = ') && textOf(anch).includes(' kN/m'), 'Spundwand: Bohle, Anker nur wenn verankert (mit der Ankerkraft aus den Tabellenbeiwerten)'));
      const ankerY = Number(anch.match(/class="gb-anchor gb-anchor-head" x="[-\d.]+" y="([-\d.]+)"/)[1]) + 8;
      const frame = draw(solve(byId('spundwand-anker').model)).frame;
      checks.push(check(Math.abs(ankerY - frame.toY(0.2 * 6)) < 0.2, 'Spundwand: Anker auf 0.2·H'));
      checks.push(check(textOf(anch).includes('T = 4.90') && textOf(anch).includes('H = 6.00') && textOf(anch).includes('10.90'), 'Spundwand: Masskette H, T und Gesamtlänge'));
      const wallSolved = solve(byId('stuetzmauer').model);
      const wall = draw(wallSolved, { width: 1000 });
      const wt = textOf(wall.svg);
      checks.push(check(count(wall.svg, 'class="gb-concrete"') === 2 && wall.svg.includes('class="gb-axis"') && wt.includes('Kippachse'), 'Stützmauer: Wand und Fundament, Kippachse markiert'));
      checks.push(check(count(wall.svg, 'class="gb-earth-load"') === 2 && wt.includes('0.40') && wt.includes('0.80') && wt.includes('3.20') && wt.includes('4.40'), 'Stützmauer: Erdlasten über Ferse und Sporn, Masskette b_L, b_W, b_R und b'));
      {
        // Boden vor der Mauer über dem Sporn reicht bis zur geneigten Wandvorderseite (früher leerer Keil zur Spornspitze).
        // Zweiter Fall (Meldung 07.12.2026): h_W + h_FM = 6.00 m, OK Fundament D − h_FM = 4.9 – zurück gerechnet
        // 1.0999999999999996 < 1.1, die Kantensuche fand die Wand nicht; dazu geneigte Sohle, Nocke, schräge Krone
        const cases = [
          { name: 'Anzug', H: 6, alpha: 0, wall: { hW: 675, bWtop: 120, bW: 345, bL: 190, bR: 570, hFL: 150, hFM: 150, hFR: 120, crown: 45 } },
          { name: 'Wand geneigt, Sohle 5°, h_FM = 110', H: 3.5, alpha: 15, wall: { hW: 490, bWtop: 45, bW: 70, bL: 35, bR: 280, hFL: 70, hFM: 110, hFR: 60, crown: 30, crownDrop: 10, soleAngle: 5, keyX: 35, keyB: 70, keyT: 40 } },
        ];
        for (const c of cases) {
          const raw = clone(byId('stuetzmauer').model);
          raw.H = c.H;
          raw.alpha = c.alpha;
          Object.assign(raw.wall, c.wall);
          const svg = draw(solve(raw), { width: 1000 }).svg;
          // Wand = der Betonkörper, der am höchsten reicht (vor ihm stehen Nocke und Fundament)
          const stem = polygonPoints(svg, 'gb-concrete').sort((a, b) => Math.min(...a.map((p) => p[1])) - Math.min(...b.map((p) => p[1])))[0] || [];
          const yFoot = Math.max(...stem.map((p) => p[1]));
          const foot = stem.filter((p) => Math.abs(p[1] - yFoot) < 0.01).sort((a, b) => a[0] - b[0])[0];
          const reaches = foot && polygonPoints(svg, 'gb-layer').some((poly) => poly.some((p) => Math.hypot(p[0] - foot[0], p[1] - foot[1]) < 0.6)
            && poly.some((p) => p[1] < foot[1] - 5));
          checks.push(check(reaches, `Stützmauer (${c.name}): Boden über dem Sporn reicht bis zum Fuss der geneigten Wandvorderseite`));
        }
      }
      const spr = wallSolved.extra.wall.soilPressure;
      checks.push(check(wall.svg.includes('gb-base-pressure') && wt.includes(`σ = ${fixed(spr.sigmaMax, 2)}`) && wt.includes(`= ${fixed(wallSolved.extra.wall.bodies.total.G, 2)}`), 'Stützmauer: Sohldruck und Gewichte als Ergebnis'));
      // Ebene des Erddrucks: lotrecht bei x = Fersenende, von der Sohle bis zum Gelände (mit β über OK Gelände an der Wand)
      {
        const sloped = solve({ ...byId('stuetzmauer').model, beta: 12 });
        const out = draw(sloped, { width: 1000 });
        const pl = sloped.extra.wall.pressurePlane;
        const m = out.svg.match(/<line class="gb-pressure-plane" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/);
        const ok = m && pl && pl.heel && Number(m[1]) === Number(m[3]) && Math.abs(Number(m[2]) - out.frame.toY(sloped.extra.wall.geometry.D)) < 0.6
          && Math.abs(Number(m[4]) - out.frame.toY(sloped.extra.wall.geometry.D - pl.topY)) < 0.6 && textOf(out.svg).includes('Ebene');
        checks.push(check(ok, 'Stützmauer: Ebene durch das Fersenende von der Sohle bis zum Gelände'));
        const noHeel = byId('stuetzmauer').model;
        const nh = draw(solve({ ...noHeel, wall: { ...noHeel.wall, bR: 0, hFR: noHeel.wall.hFM } }), { width: 1000 });
        checks.push(check(!nh.svg.includes('gb-pressure-plane'), 'Stützmauer ohne Ferse: keine Ebene'));
        // Wahl „Wandrücken“: keine Ebene; die Erdlast über der Ferse endet waagrecht auf OK Gelände an der Wand
        const backSolved = solve({ ...byId('stuetzmauer').model, beta: 12, wall: { ...byId('stuetzmauer').model.wall, pressureOn: 'back' } });
        const bk = draw(backSolved, { width: 1000 });
        const region = backSolved.extra.wall.earthLoads.regions.active;
        const topY = Math.max(...region.map((p) => p.y));
        checks.push(check(!bk.svg.includes('gb-pressure-plane') && backSolved.extra.wall.pressurePlane.route === 'back'
          && Math.abs(topY - backSolved.extra.wall.geometry.D) < 1e-9 && region.filter((p) => Math.abs(p.y - topY) < 1e-9).length >= 2,
        'Stützmauer, Wahl „Wandrücken“: keine Ebene, Erdlast über der Ferse nur bis OK Gelände an der Wand'));
      }
    }
    groups.push({ title: 'Skizze: Inhalt (Schichten, Koten, Lasten, Flächen, Bauteile)', checks });
  }

  // ---------------------------------------------------------------- Lage: nichts überdeckt ein Bauteil
  {
    const checks = [];
    // dazu geneigte Fälle: Stützmauer mit steilem Gelände (Druckfigur beginnt über ±0.00), geneigter Sohle und Nocke;
    // Erddruck mit Wand- und Geländeneigung
    const tilted = (id, top, wall) => ({ ex: { id: `${id} ${JSON.stringify({ ...top, ...wall })}` }, solved: solve({ ...byId(id).model, ...top, ...(wall ? { wall: { ...byId(id).model.wall, ...wall } } : {}) }) });
    const tiltedAll = [
      tilted('stuetzmauer', { alpha: -12, beta: 30, betaP: -20 }, { soleAngle: 15, keyX: 100, keyB: 50, keyT: 60 }),
      tilted('stuetzmauer', { alpha: 8, beta: 20 }, { crownDrop: -15 }),
      tilted('passiv', { alpha: 10, beta: 15, alphaP: -20, betaP: -10 }),
    ];
    for (const { ex, solved } of [...solvedAll, ...tiltedAll]) {
      for (const width of WIDTHS) {
        for (const pressure of VIEWS) {
          const { svg, frame } = draw(solved, { width, pressure });
          const areas = polygonPoints(svg, 'gb-area');
          const concrete = [...polygonPoints(svg, 'gb-concrete'), ...polygonPoints(svg, 'gb-pile')];
          // gestapelt: auch Sohldruck und Masskette unter der Mauer gehören zum Schnitt (geneigte Sohle: unter dem tiefsten Punkt)
          const below = frame.stacked ? [...polygonPoints(svg, 'gb-base-pressure').flat().map((p) => p[1]),
            ...[...svg.matchAll(/<text class="gb-t gb-res-text" x="[-\d.]+" y="([-\d.]+)"/g)].map((m) => Number(m[1]))] : [];
          const maxY = Math.max(...concrete.flat().map((p) => p[1]), ...below);
          const maxX = Math.max(...concrete.flat().map((p) => p[0]));
          const clear = areas.length > 0 && areas.every((poly) => poly.every((p) => (frame.stacked ? p[1] > maxY + 10 : p[0] > maxX + 4 && p[0] >= frame.sectionRight)));
          const inside = areas.every((poly) => poly.every((p) => p[0] >= 0 && p[0] <= frame.width && p[1] >= 0 && p[1] <= frame.height));
          const levels = [...svg.matchAll(/class="gb-t gb-level-text" x="([-\d.]+)"/g)].map((m) => Number(m[1]));
          const minX = Math.min(...concrete.flat().map((p) => p[0]));
          checks.push(check(clear && inside && levels.length >= 2 && levels.every((x) => x > 0 && x < minX),
            `${ex.id} @${width} ${pressure}: Druckflächen ${frame.stacked ? 'unter' : 'rechts neben'} dem Schnitt, Koten im Korridor links der Wand`));
        }
      }
    }
    const texts = [];
    for (const { solved } of solvedAll) {
      for (const width of WIDTHS) {
        const { svg, frame } = draw(solved, { width });
        for (const m of svg.matchAll(/<text[^>]* x="([-\d.]+)" y="([-\d.]+)"[^>]*text-anchor="(\w+)"/g)) {
          if (Number(m[1]) < -1 || Number(m[1]) > frame.width + 1 || Number(m[2]) < 0 || Number(m[2]) > frame.height) texts.push(`${width}: ${m[0]}`);
        }
      }
    }
    checks.push(check(texts.length === 0, `Kein Text ausserhalb des Bildes${texts.length ? `: ${texts[0]}` : ''}`));
    const wide = draw(solve(byId('stuetzmauer').model), { width: 1000 }).frame;
    const phone = draw(solve(byId('stuetzmauer').model), { width: 322 }).frame;
    checks.push(check(!wide.stacked && phone.stacked && phone.scale > 25, `Stützmauer auf dem Handy: Druckflächen unter dem Schnitt, Mauer bleibt lesbar (${fixed(phone.scale, 1)} px/m)`));
    groups.push({ title: 'Skizze: Flächen überdecken keine Bauteile, Koten im Korridor', checks });
  }

  // ---------------------------------------------------------------- Druckansichten
  {
    const checks = [];
    const koh = solve(byId('kohaesion-gws').model);
    const normal = draw(koh, { pressure: 'normal' }).svg;
    const integrated = draw(koh, { pressure: 'cohesion' }).svg;
    const overlay = draw(koh, { pressure: 'overlay' }).svg;
    const p2 = koh.ep.active.parts[1];
    checks.push(check(count(normal, 'gb-area-cohesion') === 2 && count(textOf(normal), `ec = ${fixed(p2.sigmaC, 2)}`) === 1 && textOf(normal).includes(fixed(p2.eTop, 2)),
      'normal: Brutto-Fläche, Kohäsion als schraffierter Streifen (einmal beschriftet)'));
    checks.push(check(!integrated.includes('gb-area-cohesion') && textOf(integrated).includes(fixed(p2.pTop, 2)) && !textOf(integrated).includes(fixed(p2.eTop, 2)),
      `Kohäsion integriert: Netto-Randwert ${fixed(p2.pTop, 2)} statt brutto ${fixed(p2.eTop, 2)}`));
    checks.push(check(overlay.includes('gb-area-net') && !overlay.includes('gb-area-water') && normal.includes('gb-area-water') && !normal.includes('gb-area-net'),
      'überlagert: eine Netto-Fläche, Wasser nicht mehr getrennt'));
    const lastA = koh.ep.active.parts[koh.ep.active.parts.length - 1];
    const lastW = koh.ep.water.parts[koh.ep.water.parts.length - 1];
    checks.push(check(textOf(overlay).includes(fixed(lastA.pBottom + lastW.eBottom, 2)), `überlagert: unterster Randwert = Erddruck + Wasser = ${fixed(lastA.pBottom + lastW.eBottom, 2)}`));
    // Startbeispiel mit β nur in der obersten Schicht: dort ist in Schicht 2 der Mindesterddruck massgebend
    const startTop = { ...byId('start').model, betaAllLayers: false };
    const start = draw(solve(startTop), { pressure: 'normal' }).svg;
    checks.push(check(start.includes('gb-min-line') && textOf(draw(solve(startTop), { pressure: 'cohesion', width: 1200 }).svg).includes('Mindesterddruck'),
      'Mindesterddruck: normal als gestrichelte Linie, integriert als Fläche mit Namen'));

    // Netto-Verlauf rechnerisch
    const pas = solve(byId('passiv').model);
    const segs = netSegments(pas.ep.active, pas.ep.passive, pas.ep.water);
    const area = segs.reduce((sum, s) => sum + ((s.v0 + s.v1) / 2) * (s.z1 - s.z0), 0);
    checks.push(check(Math.abs(area - (pas.ep.active.E - pas.ep.passive.E)) < 1e-6, `Netto-Fläche = E_ah − E_ph = ${fixed(area, 3)} kN/m`));
    checks.push(check(segs.every((s) => s.z1 > s.z0 && s.v0 * s.v1 >= -1e-9) && segs.some((s) => s.v1 < -1) && segs.some((s) => s.v0 > 1), 'Netto-Verlauf: jedes Stück mit einem Vorzeichen, Nulldurchgang als Teilung'));
    const lastSeg = segs[segs.length - 1];
    const ap = pas.ep.active.parts[pas.ep.active.parts.length - 1];
    const pp = pas.ep.passive.parts[pas.ep.passive.parts.length - 1];
    checks.push(check(Math.abs(lastSeg.v1 - (ap.pBottom - pp.pBottom)) < 1e-9, `Netto am Wandfuss = ${fixed(lastSeg.v1, 2)} kN/m²`));
    const segsW = netSegments(koh.ep.active, null, koh.ep.water);
    const areaW = segsW.reduce((sum, s) => sum + ((s.v0 + s.v1) / 2) * (s.z1 - s.z0), 0);
    checks.push(check(Math.abs(areaW - (koh.ep.active.E + koh.ep.water.E)) < 1e-6, `Netto-Fläche mit Wasser = E_ah + W = ${fixed(areaW, 3)} kN/m`));
    checks.push(check(netSegments(null, null, null).length === 0, 'Netto-Verlauf ohne Eingaben ist leer'));
    const ov = draw(pas, { pressure: 'overlay' });
    const pos = polygonPoints(ov.svg, 'gb-area-active');
    const neg = polygonPoints(ov.svg, 'gb-area-passive');
    checks.push(check(pos.length > 0 && neg.length > 0 && pos.every((poly) => poly.every((p) => p[0] >= ov.frame.axisX - 0.1)) && neg.every((poly) => poly.every((p) => p[0] <= ov.frame.axisX + 0.1)),
      'überlagert: Belastung rechts der Achse, Überschuss des Erdwiderstands links'));
    checks.push(check(draw(pas, { pressure: 'unbekannt' }).svg.includes('gb-view-normal'), 'Unbekannte Druckansicht gilt als normal'));
    groups.push({ title: 'Skizze: Druckansichten normal, überlagert, Kohäsion integriert', checks });
  }

  // ---------------------------------------------------------------- Eigene Lösung prüfen: keine Ergebnisse
  {
    const checks = [];
    for (const { ex, solved } of solvedAll) {
      const { model, ep, extra } = solved;
      for (const pressure of VIEWS) {
        const { svg, frame } = draw(solved, { cover: true, pressure, width: 1000 });
        const text = textOf(svg);
        const side = ep.active || ep.atRest;
        const numbers = [side.E, side.z, side.parts[0].eBottom, ep.passive && ep.passive.E, ep.water && ep.water.E,
          extra.wall && extra.wall.soilPressure && extra.wall.soilPressure.sigmaMax, extra.wall && extra.wall.bodies && extra.wall.bodies.total.G]
          .filter((v) => Number.isFinite(v) && Math.abs(v) > 0.005).map((v) => fixed(v, 2)); // 0.00 steckt in der Kote ±0.00
        const leaked = numbers.filter((n) => text.includes(n) && !text.includes(`${n} m`) && ![levelText(model.H).slice(1), fixed(model.H, 2), fixed(model.T, 2)].includes(n));
        checks.push(check(!svg.includes('gb-res') && !svg.includes('gb-area') && !svg.includes('gb-results') && frame.results === false && leaked.length === 0 && svg.includes('gb-cover'),
          `${ex.id} ${pressure}: abgedeckt ohne Druckflächen, Kräfte und Hebel${leaked.length ? ` (sichtbar: ${leaked.join(', ')})` : ''}`));
        checks.push(check(text.includes('±0.00') && text.includes(`γ = ${activeLayers(model)[0].gamma}`) && (model.q > 0 ? text.includes(`q = ${model.q}`) : true) && !BAD.test(svg),
          `${ex.id} ${pressure}: abgedeckt bleiben Koten, Schichten und Lasten`));
      }
    }
    // Spundwand mit Beiwerten: Länge und Ankerkraft sind Ergebnisse
    const raw = clone(byId('spundwand-anker').model);
    Object.assign(raw.sheetPile, { coefAlpha: 2, coefBeta: 1, coefDelta: 0.5 });
    raw.sheetPile.coefFor = coefSituationKey(sanitizeModel(raw));
    const sheet = solve(raw);
    const open = draw(sheet, { width: 1000 });
    const shut = draw(sheet, { width: 1000, cover: true });
    const sp = sheet.extra.sheetPile;
    checks.push(check(Number.isFinite(sp.length) && Number.isFinite(sp.A) && open.svg.includes('gb-sheet-result') && textOf(open.svg).includes(`LProfil = ${fixed(sp.length, 2)} m`) && textOf(open.svg).includes(`Tmassg = ${fixed(sp.Tgov, 2)} m`) && textOf(open.svg).includes(`A = ${fixed(sp.A, 2)} kN/m`),
      `Spundwand mit Beiwerten: Länge L_Profil = ${fixed(sp.length, 2)} m und T_massg als Masskette (Zeichen wie im Lösungsweg), Ankerkraft A = ${fixed(sp.A, 2)} kN/m`));
    checks.push(check(open.frame.toY(sp.H + sp.Tgov) < open.frame.height - 20 && open.svg.includes('gb-foot-required'), 'Spundwand: die Skizze reicht bis zur massgebenden Tiefe'));
    checks.push(check(!shut.svg.includes('gb-sheet-result') && !textOf(shut.svg).includes(fixed(sp.A, 2)) && textOf(shut.svg).includes('Anker') && !shut.svg.includes('gb-res'),
      'Spundwand abgedeckt: ohne Länge und Ankerkraft, Anker bleibt als Angabe'));
    groups.push({ title: 'Skizze: „Eigene Lösung prüfen“ zeigt nur die Angaben', checks });
  }

  // ---------------------------------------------------------------- Sprache
  {
    const checks = [];
    const collect = () => solvedAll.flatMap(({ solved }) => VIEWS.flatMap((pressure) => [322, 1000].map((width) => textOf(draw(solved, { width, pressure }).svg)))).join(' | ');
    const de = withLanguage('de', collect);
    const en = withLanguage('en', collect);
    const found = [...new Set([...en.matchAll(new RegExp(GERMAN.source, 'g'))].map((m) => m[0]))];
    checks.push(check(found.length === 0, `Englisch ohne deutsche Wörter${found.length ? `: ${found.join(', ')}` : ''}`));
    // „Anker“ steht nur ohne Ankerkraft da (abgedeckt); offen heisst es A = … kN/m, seit die Beiwerte aus der Tabelle kommen
    const cover = withLanguage('en', () => solvedAll.map(({ solved }) => textOf(draw(solved, { cover: true }).svg)).join(' | '));
    const coverDe = withLanguage('de', () => solvedAll.map(({ solved }) => textOf(draw(solved, { cover: true }).svg)).join(' | '));
    checks.push(check(['GWS', 'Kippachse', 'Raumseite', 'Koten', 'verkleinert'].every((word) => de.includes(word)) && coverDe.includes('Anker'), 'Deutsch: GWS, Kippachse, Anker, Raumseite, Koten'));
    checks.push(check(['GWL', 'overturning axis', 'room side', 'levels', 'reduced scale'].every((word) => en.includes(word)) && cover.includes('anchor'), 'Englisch: GWL, overturning axis, anchor, room side, levels'));
    checks.push(check(!GERMAN.test(cover), 'Englisch abgedeckt ohne deutsche Wörter'));
    const out = withLanguage('en', () => drawFigure(null, null, null, null));
    checks.push(check(lang() === 'de' || lang() === 'en', 'Sprache nach dem Test wiederhergestellt'));
    checks.push(check(out.svg.startsWith('<svg') && !GERMAN.test(textOf(out.svg)), 'Englisch ohne Modell: gültiges Bild'));
    groups.push({ title: 'Skizze: Deutsch und Englisch', checks });
  }

  // ---------------------------------------------------------------- Extremfälle
  {
    const checks = [];
    const sound = (name, model, { ep, extra, view = {}, solved = true, expect = null } = {}) => {
      for (const width of [322, 900]) {
        for (const pressure of VIEWS) {
          let out = null;
          let error = null;
          try {
            if (solved) out = draw(solve(model), { width, pressure, ...view });
            else out = drawFigure(model, ep, extra, { width, pressure, decimals: 2, ...view });
          } catch (e) {
            error = e;
          }
          const ok = !error && out && typeof out.svg === 'string' && out.svg.startsWith('<svg') && out.svg.endsWith('</svg>') && !BAD.test(out.svg) && !out.frame.failed
            && out.frame.width > 0 && out.frame.height > 0 && (!expect || expect(out));
          checks.push(check(ok, `${name} @${width} ${pressure}${error ? `: ${error.stack}` : out && out.frame.failed ? `: ${out.frame.error && out.frame.error.stack}` : ''}`));
        }
      }
    };
    const base = (id, changes = {}, edit = null) => {
      const model = clone(byId(id).model);
      Object.assign(model, changes);
      if (edit) edit(model);
      return model;
    };
    sound('Einbindung ohne passive Schicht', base('passiv', {}, (m) => { m.layers = m.layers.filter((l) => l.side !== 'passive'); }));
    sound('Passiv aus dem aktiven Profil', base('passiv', { passiveFromActive: true }, (m) => { m.layers = m.layers.filter((l) => l.side !== 'passive'); }));
    sound('GWS über dem Gelände', base('kohaesion-gws', { gws: -1 }));
    sound('GWS auf dem Gelände', base('kohaesion-gws', { gws: 0 }), { expect: (out) => out.svg.includes('gb-water-line') });
    sound('GWS unter der Sohle', base('passiv', { gws: 6 }), { expect: (out) => out.svg.includes('gb-water-line') });
    sound('GWS unter der Wand', base('passiv', { gws: 40 }), { expect: (out) => !out.svg.includes('gb-water-line') && textOf(out.svg).includes('GWS −40.00') });
    sound('Kohäsion mit Druckbeginn t0', base('kohaesion-gws', { gws: null, minPressure: false }, (m) => { m.layers[0].c = 25; m.layers[1].c = 40; }));
    sound('Kohäsion passiv', base('passiv', {}, (m) => { m.layers[2].c = 15; }), { expect: (out) => out.frame.results !== true || !out.svg.includes('gb-view-normal') || out.svg.includes('gb-area-cohesion') });
    sound('Leere Eingabe', emptyModel(), { expect: (out) => out.frame.results === false });
    sound('Eine sehr dünne und eine sehr dicke Schicht', base('start', { H: 40 }, (m) => { m.layers[0].h = 0.05; m.layers[1].h = 60; }));
    sound('30 Schichten', base('start', { H: 15 }, (m) => { m.layers = Array.from({ length: 30 }, (_, id) => ({ id, side: 'active', h: 0.5, gamma: 18 + (id % 5), phi: 25 + (id % 4) * 2.5, c: id % 3 ? 0 : 5, ME: null })); }));
    sound('Wand- und Geländeneigung positiv', base('start', { alpha: 15, beta: 20 }), { expect: (out) => textOf(out.svg).includes('α = 15°') && textOf(out.svg).includes('β = 20°') });
    sound('Wand- und Geländeneigung negativ', base('passiv', { alpha: -15, beta: -15, alphaP: -10, betaP: -20 }));
    sound('Steile Neigungen', base('start', { alpha: 45, beta: 45 }));
    sound('Auflast an der Sohle', base('passiv', { pSole: 20 }), { expect: (out) => out.svg.includes('gb-load-sole') && textOf(out.svg).includes('p = 20') });
    sound('Ohne Auflast', base('passiv', { q: 0 }));
    sound('Spundwand mit Kopfüberstand', base('spundwand-frei', {}, (m) => { m.sheetPile.u = 0.6; }), { expect: (out) => textOf(out.svg).includes('+0.60') });
    sound('Spundwand mit Beiwerten', base('spundwand-frei', {}, (m) => { Object.assign(m.sheetPile, { coefAlpha: 2, coefBeta: 1 }); }));
    sound('Spundwand: massgebende Tiefe weit unter der Eingabe', base('spundwand-frei', { T: 0.2 }, (m) => { Object.assign(m.sheetPile, { coefAlpha: 9, coefBeta: 1 }); }));
    sound('Stützmauer mit Grundwasser', base('stuetzmauer', { gws: 2 }));
    sound('Stützmauer mit Wandneigung und Geländekeil', base('stuetzmauer', { alpha: 8, beta: 15 }, (m) => { m.wall.terrainWedge = true; m.wall.crown = 30; }));
    for (const axis of ['wallL', 'wallR', 'heelR']) sound(`Stützmauer Kippachse ${axis}`, base('stuetzmauer', {}, (m) => { m.wall.axis = axis; }), { expect: (out) => out.svg.includes('class="gb-axis"') });
    sound('Stützmauer ohne Sporn und Ferse', base('stuetzmauer', {}, (m) => { m.wall.bL = 0; m.wall.bR = 0; }));
    sound('Stützmauer mit ungültigen Massen', base('stuetzmauer', {}, (m) => { m.wall.bW = 0; m.wall.hW = -5; }));
    sound('Stützmauer abgedeckt', base('stuetzmauer'), { view: { cover: true } });
    sound('Druckansicht für den Ausdruck', base('passiv'), { view: { print: true }, expect: (out) => /class="figure gb-sketch[^"]* print/.test(out.svg) });
    for (const decimals of [0, 1, 3, 4]) sound(`${decimals} Dezimalen`, base('kohaesion-gws'), { view: { decimals } });

    // ohne Ergebnisse, mit halben Ergebnissen, mit Unsinn
    const pas = solve(byId('passiv').model);
    const wallSolved = solve(byId('stuetzmauer').model);
    const sheetSolved = solve(byId('spundwand-anker').model);
    sound('Ohne Erddruck-Ergebnis', pas.model, { solved: false, ep: undefined, extra: undefined, expect: (out) => out.frame.results === false && textOf(out.svg).includes('±0.00') });
    sound('Erddruck null, extra leer', pas.model, { solved: false, ep: null, extra: {} });
    sound('Erddruck mit Fehlern ohne Seiten', pas.model, { solved: false, ep: { ok: false, errors: [{ code: 'x' }], active: null, passive: null, water: null }, extra: {} });
    sound('Erddruck mit kaputten Teilschichten', pas.model, { solved: false, ep: { active: { kind: 'active', parts: [{ top: 0, bottom: 2 }, null, { top: 1, bottom: 1, eTop: 1, eBottom: 2 }], E: NaN, z: null }, passive: { parts: 'x' }, water: { parts: [] } }, extra: {} });
    sound('Stützmauer ohne extra', wallSolved.model, { solved: false, ep: wallSolved.ep, extra: undefined, expect: (out) => !out.svg.includes('class="gb-axis"') });
    sound('Stützmauer mit Fehlerergebnis', wallSolved.model, { solved: false, ep: wallSolved.ep, extra: { wall: { ok: false, errors: [{ code: 'wallNoGeometry' }], geometry: null } } });
    sound('Stützmauer nur mit Geometrie', wallSolved.model, { solved: false, ep: null, extra: { wall: { geometry: wallSolved.extra.wall.geometry } }, expect: (out) => count(out.svg, 'class="gb-concrete"') === 2 });
    sound('Stützmauer mit halber Geometrie', wallSolved.model, { solved: false, ep: wallSolved.ep, extra: { wall: { geometry: { b: 4, D: 5, footing: [{ x: 0, y: 0 }], wall: null } } } });
    sound('Spundwand ohne extra', sheetSolved.model, { solved: false, ep: sheetSolved.ep, extra: undefined, expect: (out) => out.svg.includes('gb-anchor') });
    sound('Spundwand mit unendlicher Tiefe', sheetSolved.model, { solved: false, ep: sheetSolved.ep, extra: { sheetPile: { Tgov: Infinity, length: Infinity, A: NaN, anchorDepth: null } } });
    sound('Modell null', null, { solved: false, ep: null, extra: null });
    sound('Modell mit Unsinn', { mode: 'x', H: 'a', q: -5, gws: 'tief', alpha: NaN, beta: Infinity, T: -3, layers: [null, 5, { h: -1 }, { h: 2, gamma: 'x', phi: null, c: NaN, id: 'a', side: 7 }], sheetPile: 3, wall: null, view: 1 }, { solved: false, ep: 'x', extra: 5 });
    sound('Modell ohne Schichten', { mode: 'sheetPile', H: 4, T: 2, layers: [], sheetPile: { anchored: true } }, { solved: false, ep: null, extra: null });

    // Ansicht fehlt, Breite ausserhalb
    let out = null;
    let error = null;
    try {
      out = drawFigure(pas.model, pas.ep, pas.extra);
    } catch (e) {
      error = e;
    }
    checks.push(check(!error && out && out.svg.startsWith('<svg') && out.frame.width === 700 && !BAD.test(out.svg), 'Ohne Ansicht: Standardbreite 700'));
    const tiny = drawFigure(pas.model, pas.ep, pas.extra, { width: 10 });
    const huge = drawFigure(pas.model, pas.ep, pas.extra, { width: 99999, colorOf: () => 99 });
    checks.push(check(tiny.frame.width === 240 && huge.frame.width === 2400 && !BAD.test(tiny.svg + huge.svg) && !tiny.frame.failed && !huge.frame.failed && huge.svg.includes('--gb-layer-8'), 'Breite und Farbkennung werden begrenzt'));
    const broken = drawFigure(pas.model, pas.ep, pas.extra, { width: 700, colorOf: () => { throw new Error('kaputt'); } });
    checks.push(check(broken.frame.failed === true && broken.svg.startsWith('<svg') && broken.svg.endsWith('</svg>') && !BAD.test(broken.svg), 'Fehler beim Zeichnen: Notbild statt Ausnahme'));
    groups.push({ title: 'Skizze: Extremfälle werfen nicht', checks });
  }

  // ---------------------------------------------------------------- Farben, Abbildung
  {
    const checks = [];
    const pas = solve(byId('passiv').model);
    const { svg, frame } = draw(pas, { width: 900 });
    checks.push(check([COLORS.active, COLORS.passive, COLORS.load, COLORS.layerLine, COLORS.concrete].every((color) => svg.includes(`"${color}"`)), 'Helle Farben stehen als Attribut am Element (Bild ohne CSS)'));
    checks.push(check(!/style="[^"]*(?:#1f2933|#d0312d)/.test(svg) && count(svg, 'var(--gb-layer-') >= 3, 'Schichtfarben über die Variablen --gb-layer-N'));
    checks.push(check(!draw(pas).svg.includes(' print') && draw(pas, { print: true }).svg.includes(' print'), 'Klasse print nur für den Ausdruck'));
    checks.push(check(Math.abs(frame.toY(pas.model.H) - frame.toY(0) - pas.model.H * frame.scale) < 1e-9 && frame.toY(1) > frame.toY(0), 'Abbildung: Tiefe z nach unten im Massstab'));
    checks.push(check(frame.levels.includes(0) && frame.levels.includes(5) && frame.levels.includes(7.5) && frame.levels.includes(3), 'Koten: ±0.00, Schichtgrenze, Sohle und Wandfuss'));
    const close = clone(byId('passiv').model);
    close.layers[0].h = 4.95; // Schichtgrenze 5 cm über der Sohle
    const near = draw(solve(close), { width: 900 });
    const xs = [...near.svg.matchAll(/class="gb-t gb-level-text" x="([-\d.]+)" y="([-\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const sameLane = xs.some((a, i) => xs.some((b, j) => j > i && Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 12));
    checks.push(check(near.frame.lanes === 2 && !sameLane && xs.length === 4, 'Koten auf fast gleicher Höhe staffeln in eine zweite Spur, die Höhe bleibt exakt'));
    checks.push(check(levelText(0) === '±0.00' && levelText(5) === '−5.00' && levelText(-0.5) === '+0.50' && levelText(NaN) === '–', 'Kotentext: ±0.00, −5.00, +0.50'));
    groups.push({ title: 'Skizze: Farben, Abbildung, Koten', checks });
  }

  // ---------------------------------------------------------------- Stil „Schraffur“ (view.style = 'hatch')
  {
    const checks = [];
    const patternIds = (svg) => [...svg.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
    const patternRefs = (svg) => [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    let drawn = 0;
    const bad = [];
    for (const { ex, solved } of solvedAll) {
      for (const width of WIDTHS) {
        for (const pressure of VIEWS) {
          for (const print of [false, true]) {
            const plain = draw(solved, { width, pressure, print });
            const out = draw(solved, { width, pressure, print, style: 'hatch' });
            const ids = patternIds(out.svg);
            drawn++;
            const ok = !out.frame.failed && !BAD.test(out.svg) && out.svg.includes('gb-textbook gb-style-hatch') && ids.length > 0 && new Set(ids).size === ids.length
              && patternRefs(out.svg).every((ref) => ids.includes(ref)) && ids.every((id) => id.startsWith(print ? 'gbp-ap-' : 'gbp-a-'))
              // gleiche Rechnung, gleiche Lage: Texte und Rahmen wie in der einfachen Skizze
              && textOf(out.svg) === textOf(plain.svg) && out.frame.height === plain.frame.height && out.frame.scale === plain.frame.scale && out.frame.axisX === plain.frame.axisX && out.frame.stacked === plain.frame.stacked;
            if (!ok) bad.push(`${ex.id}/${width}/${pressure}${print ? '/Druck' : ''}`);
          }
        }
      }
    }
    checks.push(check(bad.length === 0, `Schraffur: ${drawn} Bilder gültig, Muster eindeutig und aufgelöst, Texte und Rahmen wie einfach${bad.length ? ` – ${bad.slice(0, 4).join(', ')}` : ''}`));
    const koh = solve(byId('kohaesion-gws').model);
    const simple = draw(koh);
    checks.push(check(FIGURE_STYLES.join() === 'simple,hatch,book,sepia,accent' && FIGURE_STYLES.join() === SKETCH_STYLES.join() && simple.svg === draw(koh, { style: 'simple' }).svg && simple.svg === draw(koh, { style: 'gibtsnicht' }).svg
      && !simple.svg.includes('gbp-') && !simple.svg.includes('gb-textbook') && simple.svg.includes('id="gbHatch"'), 'Ohne Stil, mit „simple“ und mit unbekanntem Stil: die einfache Skizze'));
    const hatch = draw(koh, { style: 'hatch', width: 900 }).svg;
    checks.push(check(hatch.includes('gbp-a-sand0') && hatch.includes('gbp-a-silt0') && hatch.includes('gbp-a-wasser') && hatch.includes('gbp-a-beton') && hatch.includes('gbp-a-h0-active') && hatch.includes('gbp-a-h0-water') && hatch.includes('gbp-a-coh')
      && hatch.includes('gb-comb') && count(hatch, 'gb-soil-edge') >= 1 && hatch.includes('font-style="italic"'), 'Schraffur: Signaturen Sand und Silt, Wasserbereich, Beton, Druckflächen, Kohäsion, Erdkamm, kursive Formelzeichen'));
    checks.push(check(!/<pattern[^>]*>(?:(?!<\/pattern>).)*(?:var\(|currentColor)/.test(hatch) && /<pattern id="gbp-a-sand0"[^>]*><circle[^>]* fill="#5c4708"/.test(hatch), 'Schraffur: Farben der Muster als Attribut (Bild ohne CSS)'));
    const kind = (phi, c) => soilKind({ phi, c });
    checks.push(check(kind(30, 0) === 'sand' && kind(32.5, 0) === 'gsand' && kind(35, 0) === 'gravel' && kind(15, 5) === 'clay' && kind(25, 8) === 'silt' && kind(30, 2) === 'sandsilt' && kind(undefined, undefined) === 'sand',
      'Bodensignatur aus φ und c: Sand, kiesiger Sand, Kies, Ton, Silt, sandiger Silt'));
    const twin = clone(byId('kohaesion-gws').model);
    twin.layers[1].phi = 30;
    twin.layers[1].c = 0;
    const twinSvg = draw(solve(twin), { style: 'hatch' }).svg;
    checks.push(check(twinSvg.includes('gbp-a-sand0') && twinSvg.includes('gbp-a-sand1'), 'Zwei gleiche Bodenarten übereinander: zweite Variante der Signatur'));
    const uid = draw(koh, { style: 'hatch', uid: 'x7', print: true }).svg;
    checks.push(check(patternIds(uid).every((id) => id.startsWith('gbp-apx7-')) && patternRefs(uid).every((ref) => patternIds(uid).includes(ref)), 'Muster-IDs tragen Druck-Kennung und view.uid'));
    const wall = draw(solve(byId('stuetzmauer').model), { style: 'hatch', width: 1000 }).svg;
    const pile = draw(solve(byId('spundwand-anker').model), { style: 'hatch', width: 1000 }).svg;
    checks.push(check(count(wall, 'gb-concrete-hatch') === 2 && wall.includes('gbp-a-h90-result') && pile.includes('class="gb-pile"') && !pile.includes('gb-concrete-hatch') && pile.includes('gbp-a-gsand0'),
      'Schraffur: Mauer und Fundament schraffiert, Sohldruck senkrecht schraffiert, Spundwand als Linie'));
    const cover = draw(koh, { style: 'hatch', cover: true }).svg;
    checks.push(check(!cover.includes('gb-res') && cover.includes('gbp-a-sand0') && !cover.includes('gbp-a-h0-active'), 'Schraffur verdeckt: Signaturen ja, Druckflächen nein'));
    groups.push({ title: 'Skizze: Stil „Schraffur“', checks });
  }

  // ---------------------------------------------------------------- Stil „Tusche“ (view.style = 'accent')
  {
    const checks = [];
    const patternIds = (svg) => [...svg.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
    const patternRefs = (svg) => [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    let drawn = 0;
    const bad = [];
    for (const { ex, solved } of solvedAll) {
      for (const width of WIDTHS) {
        for (const pressure of VIEWS) {
          for (const print of [false, true]) {
            const plain = draw(solved, { width, pressure, print });
            const out = draw(solved, { width, pressure, print, style: 'accent' });
            const ids = patternIds(out.svg);
            drawn++;
            const ok = !out.frame.failed && !BAD.test(out.svg) && out.svg.includes('gb-textbook gb-style-accent') && ids.length > 0 && new Set(ids).size === ids.length
              && patternRefs(out.svg).every((ref) => ids.includes(ref)) && ids.every((id) => id.startsWith(print ? 'gbp-dp-' : 'gbp-d-'))
              // gleiche Rechnung, gleiche Lage: Texte und Rahmen wie in der einfachen Skizze
              && textOf(out.svg) === textOf(plain.svg) && out.frame.height === plain.frame.height && out.frame.scale === plain.frame.scale && out.frame.axisX === plain.frame.axisX && out.frame.stacked === plain.frame.stacked
              // Schnitt ohne Schichtfarben
              && !out.svg.includes('--gb-layer-') && !out.svg.includes('gb-soil-tint');
            if (!ok) bad.push(`${ex.id}/${width}/${pressure}${print ? '/Druck' : ''}`);
          }
        }
      }
    }
    checks.push(check(bad.length === 0, `Tusche: ${drawn} Bilder gültig, Muster eindeutig und aufgelöst, Texte und Rahmen wie einfach, keine Schichtfarben${bad.length ? ` – ${bad.slice(0, 4).join(', ')}` : ''}`));
    const koh = solve(byId('kohaesion-gws').model);
    const ink = draw(koh, { style: 'accent', width: 900 }).svg;
    checks.push(check(ink.includes('gbp-d-sand0') && ink.includes('gbp-d-silt0') && ink.includes('gbp-d-wasser') && ink.includes('gbp-d-beton') && ink.includes('gbp-d-h0-active') && ink.includes('gbp-d-h0-water') && ink.includes('gbp-d-coh')
      && ink.includes('gb-comb') && count(ink, 'gb-soil-edge') >= 1 && count(ink, 'gb-soil-paper') >= 2 && ink.includes('font-style="italic"'),
    'Tusche: Boden auf Papier mit Signaturen Sand und Silt, Wasserbereich, Beton, Druckflächen, Kohäsion, Erdkamm, kursive Formelzeichen'));
    // Schnitt in Tinte, Druckfiguren in den vollen Farben der einfachen Skizze; Farben als Attribut (Bild ohne CSS)
    checks.push(check(/<pattern id="gbp-d-sand0"[^>]*><circle[^>]* fill="#1f2933"/.test(ink) && /class="gb-terrain" [^>]*stroke="#1f2933"/.test(ink) && /<g class="gb-load"><g class="gb-load-arrow"><line[^>]* stroke="#1f2933"/.test(ink)
      && !ink.includes(COLORS.layerLine) && !ink.includes(COLORS.load) && /class="gb-soil-paper" points="[^"]+" fill="#ffffff"/.test(ink),
    'Tusche: Signaturen, Gelände, Schichtgrenzen und Auflast in Tinte, Boden ohne Farbe'));
    checks.push(check(new RegExp(`<pattern id="gbp-d-h0-active"[^>]*><line[^>]* stroke="${COLORS.active}"`).test(ink) && new RegExp(`<pattern id="gbp-d-h0-water"[^>]*><line[^>]* stroke="${COLORS.water}"`).test(ink)
      && new RegExp(`<pattern id="gbp-d-coh"[^>]*><line[^>]* stroke="${COLORS.cohesion}"`).test(ink) && /class="gb-res gb-area gb-tint gb-area-active" points="[^"]+" fill="#d0312d" fill-opacity="0.13"/.test(ink)
      && !/<pattern[^>]*>(?:(?!<\/pattern>).)*(?:var\(|currentColor)/.test(ink),
    'Tusche: Druckflächen getönt und schraffiert in den vollen Farben (Erddruck, Wasser, Kohäsion), Muster mit Farben als Attribut'));
    const wall = draw(solve(byId('stuetzmauer').model), { style: 'accent', width: 1000 }).svg;
    const pile = draw(solve(byId('spundwand-anker').model), { style: 'accent', width: 1000 }).svg;
    checks.push(check(count(wall, 'gb-concrete-hatch') === 2 && /class="gb-concrete" points="[^"]+" fill="#e2e5ea" stroke="#1f2933"/.test(wall) && wall.includes('gbp-d-h90-result')
      && /class="gb-pile" points="[^"]+" fill="#1f2933"/.test(pile) && !pile.includes('gb-concrete-hatch') && pile.includes('gbp-d-gsand0') && pile.includes('gb-anchor'),
    'Tusche: Mauer und Fundament hellgrau schraffiert, Sohldruck senkrecht schraffiert, Spundwand als Linie mit Anker'));
    const cover = draw(koh, { style: 'accent', cover: true }).svg;
    checks.push(check(!cover.includes('gb-res') && cover.includes('gbp-d-sand0') && !cover.includes('gbp-d-h0-active'), 'Tusche verdeckt: Signaturen ja, Druckflächen nein'));
    // Schraffur und Tusche auf derselben Seite: verschiedene Muster-IDs
    const hatchIds = patternIds(draw(koh, { style: 'hatch' }).svg);
    checks.push(check(patternIds(ink).every((id) => !hatchIds.includes(id)), 'Schraffur und Tusche teilen keine Muster-ID'));
    // geneigtes Gelände und Wand, Kohäsion, Grundwasser, schmal und gestapelt
    const lean = clone(byId('kohaesion-gws').model);
    Object.assign(lean, { alpha: -10, beta: 20 });
    const leanOut = draw(solve(lean), { style: 'accent', width: 844 });
    const narrow = draw(solve(byId('spundwand-anker').model), { style: 'accent', width: 322 });
    checks.push(check(!leanOut.frame.failed && /β = 20°/.test(textOf(leanOut.svg)) && leanOut.svg.includes('gb-comb') && leanOut.svg.includes('gbp-d-wasser')
      && narrow.frame.stacked && narrow.svg.includes('gb-stacked') && narrow.svg.includes('gbp-d-gsand0'),
    'Tusche: geneigtes Gelände mit Erdkamm, Grundwasser, schmal (322 px) mit Druckflächen unter dem Schnitt'));
    // β < 0 mit Auflast: Beschriftung unter der Geländelinie (über dem Gelände stehen die Pfeile der Auflast)
    for (const id of ['start', 'stuetzmauer', 'spundwand-anker']) {
      const fall = clone(byId(id).model);
      Object.assign(fall, { beta: -10, q: 10 });
      const svgFall = draw(solve(fall), { width: 844 }).svg;
      const line = svgFall.match(/<line class="gb-terrain" x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/);
      const lab = svgFall.match(/<text class="gb-t gb-angle-text[^"]*" x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"[^>]*>β = −10°/);
      let below = false;
      if (line && lab) {
        const [x1, y1, x2, y2] = line.slice(1).map(Number);
        const [lx, ly, fs] = lab.slice(1).map(Number);
        const yAt = (x) => y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
        below = ly - fs > yAt(lx + fs * 4);
      }
      checks.push(check(below, `${id}, β = −10° mit Auflast: Beschriftung „β = −10°“ unter der Geländelinie, nicht zwischen den Pfeilen`));
    }
    // Passivseite: β_p und α_p beschriftet wie β und α; die Schicht behält ihr Schild (auch auf der kleinen Passivseite der Stützmauer)
    {
      const pTilt = clone(byId('passiv').model);
      Object.assign(pTilt, { alpha: 10, beta: 15, alphaP: -20, betaP: -10 });
      const pSvg = draw(solve(pTilt), { width: 844 }).svg;
      const pText = textOf(pSvg);
      checks.push(check(count(pSvg, 'gb-angle-p') === 2 && /βp = −10°/.test(pText) && /αp = −20°/.test(pText),
        'Passivseite geneigt: „β_p = −10°“ und „α_p = −20°“ in der Skizze'));
      const wTilt = clone(byId('stuetzmauer').model);
      Object.assign(wTilt, { alphaP: -10, betaP: -20 });
      const wSvg = draw(solve(wTilt), { width: 844 }).svg;
      const wText = textOf(wSvg);
      checks.push(check(count(wSvg, 'gb-angle-p') === 1 && /βp = −20°/.test(wText) && /1: γ = 20/.test(wText),
        'Stützmauer, β_p = −20°: Winkel beschriftet und Schicht 1 der Passivseite behält ihr Schild'));
      const flatSvg = draw(solve(clone(byId('passiv').model)), { width: 844 }).svg;
      checks.push(check(!flatSvg.includes('gb-angle-p'), 'Passivseite waagrecht und senkrecht: keine Winkelbeschriftung'));
    }
    // Gelände steiler als φ: K nicht definiert – roter Hinweis in der leeren Schicht statt einer stillen Lücke
    const steep = clone(byId('start').model);
    Object.assign(steep, { alpha: -10, beta: 30 });
    const steepSolved = solve(steep);
    const steepSvg = draw(steepSolved, { width: 844 }).svg;
    const okSvg = draw(solve(clone(byId('start').model)), { width: 844 }).svg;
    checks.push(check(steepSolved.ep.errors.some((e) => e.code === 'epKUndefined') && count(steepSvg, 'gb-k-missing') === 1 && />K<tspan[^>]*>ah<\/tspan><tspan[^>]*> nicht definiert/.test(steepSvg) && !okSvg.includes('gb-k-missing'),
      'β = 30° > φ = 25°: in Schicht 1 „K_ah nicht definiert“ (rot) statt leer; ohne Fehler kein Hinweis'));
    // Erdkamm dreht mit dem Gelände: Strich 45° gegen die Linie, ins Erdreich (Wunsch des Nutzers 06.12.2026)
    const ticksOf = (svg) => [...svg.matchAll(/<path class="gb-terrain gb-comb" d="([^"]+)"/g)]
      .map((m) => [...m[1].matchAll(/l(-?[\d.]+),(-?[\d.]+)/g)].map((t) => [Number(t[1]), Number(t[2])]));
    const slope = clone(byId('start').model);
    Object.assign(slope, { beta: 25 });
    const slopeTicks = ticksOf(draw(solve(slope), { style: 'hatch', width: 844 }).svg);
    const pas = clone(byId('passiv').model);
    Object.assign(pas, { betaP: -20 });
    const pasTicks = ticksOf(draw(solve(pas), { style: 'hatch', width: 844 }).svg);
    const angle = ([x, y]) => Math.atan2(y, x) * 180 / Math.PI;
    const near = (t, deg) => Math.abs(angle(t) - deg) < 1.2;
    const flatStart = clone(byId('start').model);
    Object.assign(flatStart, { beta: 0 });
    const level = ticksOf(draw(solve(flatStart), { style: 'hatch', width: 844 }).svg);
    checks.push(check(level.length && level.every((g) => g.every(([x, y]) => x === -5.5 && y === 5.5)), 'Erdkamm auf waagrechtem Gelände: Striche wie bisher (−5.5, 5.5)'));
    checks.push(check(slopeTicks.length && slopeTicks[0].length && slopeTicks[0].every((t) => near(t, 135 - 25)), `Erdkamm auf Böschung β = 25°: Striche drehen mit (${slopeTicks[0] && slopeTicks[0].length ? Math.round(angle(slopeTicks[0][0])) : '–'}° statt 135°)`));
    checks.push(check(pasTicks.some((g) => g.length && g.every((t) => near(t, 135 - 20))), 'Erdkamm auf der passiven Böschung (β_p = −20°, Gelände steigt zur Wand hin): Striche drehen mit'));
    // Beschriftungen im Boden (Gewichte, Kippachse, Schichten, GWS): Schild in Papierfarbe, voll deckend, auch am
    // Bildschirm – die dunklen Signaturen laufen nicht durch die Schrift. Schraffur behält Saum und Schild 0.86.
    const halos = (svg) => count(svg, ' gb-halo"');
    // Hebelzeile „z = …“ der Kraftbeschriftung: steht mit der Kraftzeile auf einem gemeinsamen Schild (kein eigenes)
    const levers = (svg) => count(svg, ' gb-lever gb-halo"');
    const plated = (svg) => (svg.match(/class="gb-plate"[^>]*fill-opacity="1"\/><text class="gb-t[^"]* gb-halo"/g) || []).length;
    const opacities = (svg) => [...svg.matchAll(/class="gb-plate"[^>]*fill-opacity="([^"]+)"/g)].map((m) => m[1]);
    const layerPlates = (svg) => (svg.match(/class="gb-plate"[^>]*fill-opacity="1"\/><text class="gb-t gb-in"/g) || []).length;
    const wallPrint = draw(solve(byId('stuetzmauer').model), { style: 'accent', width: 1000, print: true }).svg;
    const inked = [wall, pile, ink, wallPrint, leanOut.svg, narrow.svg];
    const hatchWall = draw(solve(byId('stuetzmauer').model), { style: 'hatch', width: 1000 }).svg;
    checks.push(check(inked.every((svg) => halos(svg) > 2 && plated(svg) === halos(svg) - levers(svg) && !svg.includes('paint-order') && opacities(svg).every((o) => o === '1') && layerPlates(svg) >= 1)
      && /class="gb-plate"[^>]*\/><text class="gb-t gb-axis-text/.test(wall) && /class="gb-plate"[^>]*\/><text class="gb-t gb-res-text[^"]*"[^>]*><tspan font-style="italic">G</.test(wall)
      && hatchWall.includes('paint-order') && hatchWall.includes('fill-opacity="0.86"/><text class="gb-t gb-in"') && !/class="gb-plate"[^>]*\/><text class="gb-t gb-axis-text/.test(hatchWall),
    'Tusche: Beschriftungen im Boden auf einem deckenden Schild in Papierfarbe (Bildschirm und Druck); Schraffur unverändert mit Saum'));
    groups.push({ title: 'Skizze: Stil „Tusche“', checks });
  }

  // ---------------------------------------------------------------- Stile „Lehrbuch“ und „Sepia“ (view.style = 'book' | 'sepia')
  {
    const checks = [];
    const patternIds = (svg) => [...svg.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
    const patternRefs = (svg) => [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    const SERIF_ROOT = /^<svg [^>]*font-family="'Times New Roman', Times, [^"]*serif"/;
    // Ohne Browser schätzt figure.js die Textbreiten unabhängig von der Schrift: Texte und Rahmen wie in der einfachen
    // Skizze. Im Browser misst es die Serifenschrift, Beschriftungen setzen sich dort um wenige Pixel anders; gleich
    // bleiben dann Lehrbuch und Sepia untereinander (dieselbe Schrift).
    const estimated = typeof document === 'undefined';
    let drawn = 0;
    const bad = [];
    for (const { ex, solved } of solvedAll) {
      for (const width of WIDTHS) {
        for (const pressure of VIEWS) {
          for (const print of [false, true]) {
            const plain = draw(solved, { width, pressure, print });
            const book = draw(solved, { width, pressure, print, style: 'book' });
            const sepia = draw(solved, { width, pressure, print, style: 'sepia' });
            const ref = estimated ? plain : book;
            for (const [style, key, out] of [['book', 'b', book], ['sepia', 'c', sepia]]) {
              const ids = patternIds(out.svg);
              drawn++;
              const ok = !out.frame.failed && !BAD.test(out.svg) && out.svg.includes(`gb-textbook gb-style-${style}`) && ids.length > 0 && new Set(ids).size === ids.length
                && patternRefs(out.svg).every((r) => ids.includes(r)) && ids.every((id) => id.startsWith(print ? `gbp-${key}p-` : `gbp-${key}-`))
                && textOf(out.svg) === textOf(ref.svg) && out.frame.height === ref.frame.height && out.frame.scale === ref.frame.scale && out.frame.axisX === ref.frame.axisX && out.frame.stacked === ref.frame.stacked
                // Boden ohne Schichtfarben, Druckflächen und Wasser ohne Tönung, Serifenschrift
                && !out.svg.includes('--gb-layer-') && !out.svg.includes('gb-soil-tint') && !out.svg.includes('gb-tint') && !out.svg.includes('gb-wet-tint') && SERIF_ROOT.test(out.svg)
                // Sepia: Papier als Hintergrund der ganzen Skizze, vor allem anderen gezeichnet
                && (style === 'sepia'
                  ? out.svg.includes(`</defs><rect class="gb-paper-bg" width="${out.frame.width}" height="${out.frame.height}" fill="#f6eedb"/><g class="gb-soil">`)
                  : !out.svg.includes('gb-paper-bg'));
              if (!ok) bad.push(`${style}/${ex.id}/${width}/${pressure}${print ? '/Druck' : ''}`);
            }
          }
        }
      }
    }
    checks.push(check(bad.length === 0, `Lehrbuch und Sepia: ${drawn} Bilder gültig, Muster eindeutig und aufgelöst, Texte und Rahmen wie einfach, keine Flächenfarben, Serifenschrift${bad.length ? ` – ${bad.slice(0, 4).join(', ')}` : ''}`));
    const koh = solve(byId('kohaesion-gws').model);
    const book = draw(koh, { style: 'book', width: 900 }).svg;
    const sepia = draw(koh, { style: 'sepia', width: 900 }).svg;
    const has = (svg, key) => ['sand0', 'silt0', 'wasser', 'beton', 'h0-active', 'h0-water', 'coh'].every((part) => svg.includes(`gbp-${key}-${part}`))
      && svg.includes('gb-comb') && count(svg, 'gb-soil-edge') >= 1 && count(svg, 'gb-soil-paper') >= 2 && svg.includes('font-style="italic"');
    checks.push(check(has(book, 'b') && has(sepia, 'c'),
      'Lehrbuch und Sepia: Boden auf Papier mit Signaturen Sand und Silt, Wasserbereich, Beton, Druckflächen, Kohäsion, Erdkamm, kursive Formelzeichen'));
    // Lehrbuch: Tinte auf weissem Papier, Farbe nur gedämpft für die Druckfiguren, Wasser blau wie in der einfachen Skizze
    const B = FIGURE_STYLE_DEFS.book.colors;
    checks.push(check(/<pattern id="gbp-b-sand0"[^>]*><circle[^>]* fill="#1f2933"/.test(book) && /class="gb-terrain" [^>]*stroke="#1f2933"/.test(book) && /<g class="gb-load"><g class="gb-load-arrow"><line[^>]* stroke="#1f2933"/.test(book)
      && /class="gb-soil-paper" points="[^"]+" fill="#ffffff"/.test(book) && new RegExp(`<pattern id="gbp-b-h0-active"[^>]*><line[^>]* stroke="${B.active}"`).test(book)
      && new RegExp(`<pattern id="gbp-b-h0-water"[^>]*><line[^>]* stroke="${COLORS.water}"`).test(book) && new RegExp(`<pattern id="gbp-b-coh"[^>]*><line[^>]* stroke="${B.cohesion}"`).test(book)
      && [COLORS.active, COLORS.passive, COLORS.cohesion, COLORS.result, COLORS.load, COLORS.layerLine].every((color) => !book.includes(color))
      && [B.active, B.passive, B.cohesion, B.result].every((color) => !Object.values(COLORS).includes(color))
      && !/<pattern[^>]*>(?:(?!<\/pattern>).)*(?:var\(|currentColor)/.test(book),
    'Lehrbuch: Signaturen, Gelände und Auflast in Tinte auf weissem Papier, Druckfiguren in gedämpften eigenen Farben, Wasser blau; Farben als Attribut'));
    // Sepia: dunkelbraune Tinte auf Elfenbein, keine Farbe der einfachen Skizze bleibt stehen
    const C = FIGURE_STYLE_DEFS.sepia.colors;
    checks.push(check(/<pattern id="gbp-c-sand0"[^>]*><circle[^>]* fill="#3b2a1a"/.test(sepia) && /class="gb-terrain" [^>]*stroke="#3b2a1a"/.test(sepia) && /class="gb-soil-paper" points="[^"]+" fill="#f6eedb"/.test(sepia)
      && /class="gb-t gb-level-text"[^>]* fill="#3b2a1a"/.test(sepia) && new RegExp(`<pattern id="gbp-c-h0-water"[^>]*><line[^>]* stroke="${C.water}"`).test(sepia)
      && [COLORS.ink, COLORS.paper, COLORS.active, COLORS.passive, COLORS.water, COLORS.cohesion, COLORS.result, COLORS.load, COLORS.layerLine, COLORS.guide].every((color) => !sepia.includes(color))
      && !/<pattern[^>]*>(?:(?!<\/pattern>).)*(?:var\(|currentColor)/.test(sepia),
    'Sepia: Tinte dunkelbraun, Papier elfenbein, Wasser gedämpft blau; keine Farbe der einfachen Skizze'));
    const wallB = draw(solve(byId('stuetzmauer').model), { style: 'book', width: 1000 }).svg;
    const wallC = draw(solve(byId('stuetzmauer').model), { style: 'sepia', width: 1000 }).svg;
    const pileB = draw(solve(byId('spundwand-anker').model), { style: 'book', width: 1000 }).svg;
    const pileC = draw(solve(byId('spundwand-anker').model), { style: 'sepia', width: 1000 }).svg;
    checks.push(check(count(wallB, 'gb-concrete-hatch') === 2 && /class="gb-concrete" points="[^"]+" fill="#ffffff" stroke="#1f2933"/.test(wallB) && wallB.includes('gbp-b-h90-result')
      && count(wallC, 'gb-concrete-hatch') === 2 && /class="gb-concrete" points="[^"]+" fill="#f6eedb" stroke="#3b2a1a"/.test(wallC) && wallC.includes('gbp-c-h90-result')
      && /class="gb-pile" points="[^"]+" fill="#1f2933"/.test(pileB) && /class="gb-pile" points="[^"]+" fill="#3b2a1a"/.test(pileC)
      && [pileB, pileC].every((svg) => !svg.includes('gb-concrete-hatch') && svg.includes('gb-anchor')) && pileB.includes('gbp-b-gsand0') && pileC.includes('gbp-c-gsand0'),
    'Lehrbuch und Sepia: Mauer und Fundament auf Papier schraffiert, Sohldruck senkrecht schraffiert, Spundwand als Linie mit Anker'));
    const coverB = draw(koh, { style: 'book', cover: true }).svg;
    const coverC = draw(koh, { style: 'sepia', cover: true }).svg;
    checks.push(check(!coverB.includes('gb-res') && coverB.includes('gbp-b-sand0') && !coverB.includes('gbp-b-h0-active') && !coverC.includes('gb-res') && coverC.includes('gbp-c-sand0') && coverC.includes('gb-paper-bg'),
      'Lehrbuch und Sepia verdeckt: Signaturen ja, Druckflächen nein (Sepia mit Papier)'));
    // vier Stile auf derselben Seite: verschiedene Muster-IDs
    const idsOf = (style) => patternIds(draw(koh, { style }).svg);
    const all = ['hatch', 'book', 'sepia', 'accent'].map(idsOf);
    checks.push(check(all.every((ids, i) => ids.length > 0 && all.every((other, j) => i === j || ids.every((id) => !other.includes(id)))), 'Schraffur, Lehrbuch, Sepia und Tusche teilen keine Muster-ID'));
    // geneigtes Gelände und Wand, Grundwasser, schmal und gestapelt
    const lean = clone(byId('kohaesion-gws').model);
    Object.assign(lean, { alpha: -10, beta: 20 });
    const leanB = draw(solve(lean), { style: 'book', width: 844 });
    const narrowC = draw(solve(byId('spundwand-anker').model), { style: 'sepia', width: 322 });
    checks.push(check(!leanB.frame.failed && /β = 20°/.test(textOf(leanB.svg)) && leanB.svg.includes('gb-comb') && leanB.svg.includes('gbp-b-wasser')
      && narrowC.frame.stacked && narrowC.svg.includes('gb-stacked') && narrowC.svg.includes('gbp-c-gsand0') && narrowC.svg.includes(`height="${narrowC.frame.height}" fill="#f6eedb"`),
    'Lehrbuch geneigt mit Erdkamm und Grundwasser; Sepia schmal (322 px) gestapelt, Papier über die ganze Höhe'));
    // Beschriftungen mit Saum auf einem deckenden Schild in Papierfarbe (wie Tusche): Die Signaturen in Tinte laufen
    // nicht durch die Schrift
    const halos = (svg) => count(svg, ' gb-halo"');
    // Hebelzeile „z = …“ der Kraftbeschriftung: steht mit der Kraftzeile auf einem gemeinsamen Schild (kein eigenes)
    const levers = (svg) => count(svg, ' gb-lever gb-halo"');
    const plated = (svg, paper) => (svg.match(new RegExp(`class="gb-plate"[^>]*fill="${paper}" fill-opacity="1"/><text class="gb-t[^"]* gb-halo"`, 'g')) || []).length;
    const wallPrint = draw(solve(byId('stuetzmauer').model), { style: 'sepia', width: 1000, print: true }).svg;
    checks.push(check([book, wallB, pileB, leanB.svg].every((svg) => halos(svg) > 2 && plated(svg, '#ffffff') === halos(svg) - levers(svg) && !svg.includes('paint-order'))
      && [sepia, wallC, pileC, narrowC.svg, wallPrint].every((svg) => halos(svg) > 2 && plated(svg, '#f6eedb') === halos(svg) - levers(svg) && !svg.includes('paint-order')),
    'Lehrbuch und Sepia: Beschriftungen auf einem deckenden Schild in Papierfarbe (Bildschirm und Druck)'));
    // Skizzen im Lösungsweg: dieselbe Schrift, Sepia auf Papier
    const solved = solve(byId('stuetzmauer').model);
    const sketches = (style) => {
      const made = renderSolution(solved.model, solved.ep, solved.extra, { mode: 'exam', decimals: 2, sketch: { style } });
      return [...String(typeof made === 'string' ? made : made.html).matchAll(/<svg class="gb-sketch sol-sk-svg[^"]*"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
    };
    const solB = sketches('book');
    const solC = sketches('sepia');
    const solA = sketches('accent');
    checks.push(check(solB.length > 2 && solB.length === solC.length && solB.every((svg) => SERIF_ROOT.test(svg) && svg.includes('gb-style-book') && !svg.includes('gb-paper-bg'))
      && solC.every((svg) => SERIF_ROOT.test(svg) && svg.includes('gb-style-sepia') && /^<svg [^>]*viewBox="0 0 (\d+) (\d+)"[^>]*>(?:<defs>[\s\S]*?<\/defs>)?<rect class="gb-paper-bg" width="\1" height="\2" fill="#f6eedb"\/>/.test(svg))
      && solA.every((svg) => !SERIF_ROOT.test(svg) && !svg.includes('gb-paper-bg')),
    'Skizzen im Lösungsweg: Lehrbuch und Sepia in Serifenschrift, Sepia auf Papier über das ganze Bild; Tusche unverändert'));
    groups.push({ title: 'Skizze: Stile „Lehrbuch“ und „Sepia“', checks });
  }

  // ---------------------------------------------------------------- Prüfrunde 3: Darstellungsfehler
  {
    const checks = [];
    for (const style of FIGURE_STYLES) {
      const name = { simple: 'einfach', hatch: 'Schraffur', book: 'Lehrbuch', sepia: 'Sepia', accent: 'Tusche' }[style];
      const plateStyle = !!(FIGURE_STYLE_DEFS[style] && FIGURE_STYLE_DEFS[style].plate);
      // schmal: Druckflächen unter dem Schnitt, nichts ragt hinaus
      const anchorNarrow = draw(solve(byId('spundwand-anker').model), { width: 322, style });
      const passiveNarrow = draw(solve(byId('passiv').model), { width: 322, style });
      const plainNarrow = draw(solve(byId('kohaesion-gws').model), { width: 322, style });
      const areasBelow = (out) => polygonPoints(out.svg, 'gb-area-active').every((poly) => poly.every((p) => p[1] > out.frame.toY(solve(byId('passiv').model).model.H) && p[0] >= 0 && p[0] <= 322));
      const areaWidth = (out) => { const xs = polygonPoints(out.svg, 'gb-area-active').flat().map((p) => p[0]); return Math.max(...xs) - Math.min(...xs); };
      checks.push(check(anchorNarrow.frame.stacked && passiveNarrow.frame.stacked && !plainNarrow.frame.stacked && anchorNarrow.svg.includes('gb-stacked') && areasBelow(passiveNarrow)
        && areaWidth(anchorNarrow) > 40 && areaWidth(passiveNarrow) > 60, `${name}, 322 px: Spundwand und Erddruck mit passiver Seite stellen die Druckflächen unter den Schnitt`));
      checks.push(check(!draw(solve(byId('spundwand-anker').model), { width: 700, style }).frame.stacked && !draw(solve(byId('passiv').model), { width: 1000, style }).frame.stacked, `${name}, breit: Druckflächen bleiben neben dem Schnitt`));
      // niedrige Wand: genug Höhe, Fusszeile frei
      const low = clone(byId('kohaesion-gws').model);
      Object.assign(low, { H: 0.5, q: 0, gws: 0 });
      low.layers[0].h = 0.2;
      low.layers[1].h = 0.3;
      const lowOut = draw(solve(low), { width: 844, style });
      const foot = lowOut.svg.match(/class="gb-t gb-muted gb-foot" x="[-\d.]+" y="([-\d.]+)"/);
      const ys = [...lowOut.svg.matchAll(/class="gb-t gb-res-text gb-(?:force|lever)[^"]*" x="[-\d.]+" y="([-\d.]+)"/g)].map((m) => Number(m[1]));
      checks.push(check(lowOut.frame.scale > 250 && foot && ys.length >= 2 && ys.every((yy) => yy < Number(foot[1]) - 10), `${name}, H = 0.5 m: grösserer Massstab, Kraft und Hebelarm stehen über der Fusszeile`));
      // Stützmauer: Pfeil und Beschriftung der Gewichte bleiben zusammen
      const thin = clone(byId('stuetzmauer').model);
      thin.wall.bR = 0;
      let together = true;
      for (const model of [byId('stuetzmauer').model, thin]) {
        for (const width of [600, 700, 1000, 1920]) {
          for (const print of [false, true]) {
            const out = draw(solve(model), { width, style, print }).svg;
            if (count(out, 'gb-res gb-weight') !== count(out, '>G</tspan><tspan dy="2.6"') + count(out, '>G<tspan dy="2.6"')) together = false;
          }
        }
      }
      checks.push(check(together, `${name}, Stützmauer: jede Gewichtskraft trägt ihre Beschriftung (notfalls mit Führungslinie)`));
      // Druck: Schild statt Saum
      const printed = draw(solve(byId('stuetzmauer').model), { width: 700, style, print: true }).svg;
      const screen = draw(solve(byId('stuetzmauer').model), { width: 700, style }).svg;
      // (Lehrbuch, Sepia und Tusche: Schild auch am Bildschirm, STYLES.<Stil>.plate; sonst am Bildschirm Saum)
      const screenOk = plateStyle ?!screen.includes('paint-order') && /class="gb-plate"[^>]*\/><text class="gb-t gb-axis-text/.test(screen) : screen.includes('paint-order');
      checks.push(check(!printed.includes('paint-order') && count(printed, 'gb-plate') > 4 && screenOk && /class="gb-plate"[^>]*\/><text class="gb-t gb-axis-text/.test(printed), `${name}, Druck: Beschriftungen auf einem Schild in Papierfarbe statt mit Saum`));
      // Schichtbeschriftung auch bei geneigter Wand und geneigtem Gelände; auf einem Schild
      const lean = clone(byId('kohaesion-gws').model);
      Object.assign(lean, { alpha: -20, beta: -25, gws: null });
      const leanText = textOf(draw(solve(lean), { width: 844, style }).svg);
      checks.push(check(/1: γ = 19/.test(leanText) && /2: γ = 20/.test(leanText) && count(screen, 'gb-plate') >= 2, `${name}: Schichtbeschriftung bei α = −20°, β = −25°, jeweils auf einem Schild`));
      // Grundwasserlinie mit Saum
      checks.push(check(count(draw(solve(byId('kohaesion-gws').model), { style }).svg, 'gb-water-case') === count(draw(solve(byId('kohaesion-gws').model), { style }).svg, 'class="gb-water-line"'), `${name}: Grundwasserlinie mit hellem Saum`));
    }
    groups.push({ title: 'Skizze: Prüfrunde 3 (schmal, Druck, Beschriftung)', checks });
  }

  // ---------------------------------------------------------------- Stützmauer: schräge Krone, geneigte Sohle, Schubnocke
  {
    const checks = [];
    const baseModel = byId('stuetzmauer').model;
    const withWall = (wall, top = {}) => {
      const m = clone(baseModel);
      Object.assign(m, top);
      Object.assign(m.wall, wall);
      return solve(m);
    };
    const plain = withWall({});
    const shaped = withWall({ crownDrop: 15, soleAngle: 8, keyX: 40, keyB: 80, keyT: 50 }, { alpha: 5 });
    const svg0 = draw(plain).svg;
    const svg1 = draw(shaped).svg;
    const c0 = polygonPoints(svg0, 'gb-concrete');
    const c1 = polygonPoints(svg1, 'gb-concrete');
    const maxY = (polys) => Math.max(...polys.flat().map((p) => p[1]));
    const height = (svg) => Number((svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/) || [])[1]);
    checks.push(check(c0.length === 2 && c1.length === 3 && count(svg1, '<polygon class="gb-concrete"') === 3 && c1.some((poly) => poly.length === 4 && Math.min(...poly.map((p) => p[1])) > Math.min(...c1.flat().map((p) => p[1])) + 50),
      'Schubnocke: eigenes Betonvieleck unter der Sohle (ohne Nocke zwei Vielecke wie bisher)'));
    const geo = shaped.extra.wall.geometry;
    checks.push(check(geo.special && geo.y.low < geo.y.heelBase - 1e-9 && geo.y.heelBase < 0 && maxY(c1) > maxY(c0) + 20 && height(svg1) > height(svg0) + 20 && !BAD.test(svg1),
      'Geneigte Sohle und Nocke reichen unter die Spornspitze: die Skizze wird höher, nichts wird abgeschnitten'));
    const base1 = polygonPoints(svg1, 'gb-base-pressure');
    const dims1 = [...svg1.matchAll(/<text class="[^"]*dim-text"[^>]*>/g)].map((m) => Number((m[0].match(/ y="([\d.]+)"/) || [])[1]));
    checks.push(check(base1.length >= 1 && Math.min(...base1.flat().map((p) => p[1])) > maxY(c1) && dims1.filter((yy) => yy > maxY(c1)).length >= 3,
      'Sohldruck und Masskette stehen unter dem tiefsten Punkt der Mauer'));
    // Wandkrone: vordere Ecke tiefer (Bild-y grösser) als die hintere
    const stem = c1.reduce((best, poly) => (Math.min(...poly.map((p) => p[1])) < Math.min(...best.map((p) => p[1])) ? poly : best));
    const tops = [...stem].sort((a, b) => a[1] - b[1]).slice(0, 2).sort((a, b) => a[0] - b[0]);
    const scale = (Math.max(...c1.flat().map((p) => p[0])) - Math.min(...c1[1].map((p) => p[0]))) / geo.b;
    checks.push(check(tops[0][1] > tops[1][1] + 2, `Schräge Krone: die luftseitige Ecke liegt tiefer (${fixed(tops[0][1] - tops[1][1], 1)} px, Massstab ${fixed(scale, 0)} px/m)`));
    // Erddruck bis Fersenunterkante, Erdwiderstand bis Unterkante Nocke
    const depths = wallEarthPressureOptions(shaped.model);
    checks.push(check(Math.abs(depths.activeBottom - (geo.D - geo.y.heelBase)) < 1e-6 && Math.abs(depths.passiveBottom - (geo.D - geo.y.keyBase)) < 1e-6
      && depths.activeBottom > geo.D && depths.passiveBottom > geo.D,
    'Erddruck bis zur Fersenunterkante, Erdwiderstand bis zur Unterkante der Nocke (Kote am Verlauf)'));
    const heel = withWall({ soleAngle: 10, axis: 'heelR' });
    const svgH = draw(heel).svg;
    const axisY = Number((svgH.match(/<g class="gb-axis"><circle cx="[\d.]+" cy="([\d.]+)"/) || [])[1]);
    const axisY0 = Number((draw(withWall({ axis: 'heelR' })).svg.match(/<g class="gb-axis"><circle cx="[\d.]+" cy="([\d.]+)"/) || [])[1]);
    checks.push(check(axisY > axisY0 + 10 && Math.abs(axisY - maxY(polygonPoints(svgH, 'gb-concrete'))) < 1.5, 'Kippachse am Fersenende liegt auf der geneigten Sohle (tiefer als die Spornspitze)'));
    let allOk = true;
    for (const style of SKETCH_STYLES) {
      for (const width of WIDTHS) {
        for (const code of ['de', 'en']) {
          const svg = withLanguage(code, () => draw(shaped, { width, style }).svg);
          allOk = allOk && !BAD.test(svg) && count(svg, '<polygon class="gb-concrete"') === 3 && (code === 'de' || !GERMAN.test(textOf(svg)));
        }
      }
    }
    checks.push(check(allOk, `Alle Formen in jedem Stil (${SKETCH_STYLES.length}), jeder Breite und beiden Sprachen: gezeichnet, ohne ungültige Werte`));
    checks.push(check(draw(plain).svg === svg0 && !/NaN/.test(draw(withWall({ keyX: 0, keyB: 440, keyT: 30 })).svg), 'Ohne neue Form bleibt die Skizze wie bisher; Nocke über die ganze Sohle wird gezeichnet'));
    groups.push({ title: 'Skizze: Stützmauer mit schräger Krone, geneigter Sohle und Schubnocke', checks });
  }

  // ---------------------------------------------------------------- Sichtprüfung der Hauptskizze im Modus Spundwand
  // (Bericht vom 07.12.2026; Modelle: die App-Beispiele bzw. frei gewählte Werte)
  {
    const checks = [];
    const anchored = byId('spundwand-anker').model; // H 6, T 4.9, q 10, GWS 4, γ 20, φ 32.5°, verankert
    const variant = (change, layersOf = null) => {
      const model = clone(anchored);
      Object.assign(model, change);
      if (change.sheetPile) model.sheetPile = { ...anchored.sheetPile, ...change.sheetPile };
      if (layersOf) model.layers = layersOf;
      return solve(model);
    };
    const attr = (tag, name) => {
      const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
      return m ? m[1] : null;
    };
    const numAttr = (tag, name) => Number(attr(tag, name));
    const rectsOf = (svg, cls) => [...svg.matchAll(new RegExp(`<rect class="${cls}"[^>]*>`, 'g'))].map((m) => {
      const x = numAttr(m[0], 'x');
      const y = numAttr(m[0], 'y');
      return { x0: x, y0: y, x1: x + numAttr(m[0], 'width'), y1: y + numAttr(m[0], 'height'), at: m.index, end: m.index + m[0].length };
    });
    // Texte einer Klasse: Lage, Inhalt und ein Kasten aus der geschätzten Breite (je Zeichen wie figure.js ohne Browser)
    const estWidth = (text, size, bold) => {
      let w = 0;
      for (const ch of text) w += /[0-9]/.test(ch) ? 0.56 : /[.,:;'°· ]/.test(ch) ? 0.3 : /[+=−\-–±]/.test(ch) ? 0.6 : /[A-ZÄÖÜ]/.test(ch) ? 0.66 : 0.54;
      return w * size * (bold ? 1.05 : 1);
    };
    const textsOf = (svg, cls) => [...svg.matchAll(new RegExp(`<text class="[^"]*\\b${cls}\\b[^"]*"[^>]*>(.*?)</text>`, 'g'))].map((m) => {
      const x = numAttr(m[0], 'x');
      const y = numAttr(m[0], 'y');
      const size = numAttr(m[0], 'font-size');
      const text = m[1].replace(/<[^>]+>/g, '').replace(/​/g, '');
      const w = estWidth(text, size, Number(attr(m[0], 'font-weight')) >= 600);
      const anchor = attr(m[0], 'text-anchor');
      const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
      return { x, y, size, text, at: m.index, end: m.index + m[0].length, box: { x0, y0: y - size * 0.82, x1: x0 + w, y1: y + size * 0.24 } };
    });
    const linesOf = (svg, cls) => [...svg.matchAll(new RegExp(`<line class="${cls}"[^>]*>`, 'g'))].map((m) => [numAttr(m[0], 'x1'), numAttr(m[0], 'y1'), numAttr(m[0], 'x2'), numAttr(m[0], 'y2')]);
    const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    // Strecke gegen Kasten: dicht abgetastet (genügt für die Prüfung)
    const segmentIn = (seg, box) => {
      for (let i = 0; i <= 200; i++) {
        const px = seg[0] + ((seg[2] - seg[0]) * i) / 200;
        const py = seg[1] + ((seg[3] - seg[1]) * i) / 200;
        if (px > box.x0 && px < box.x1 && py > box.y0 && py < box.y1) return true;
      }
      return false;
    };
    const STYLES_ALL = ['simple', 'hatch', 'book', 'sepia', 'accent'];

    // Kraftbeschriftung: ein Schild hinter beiden Zeilen (Kraft und Hebel), kein Schild zwischen den Zeilen; kein
    // Schild liegt quer über einer Bezugsachse. Gilt in jedem Stil mit Schraffur und im Druck.
    const forceLabels = (svg) => {
      const plates = rectsOf(svg, 'gb-plate');
      const levers = textsOf(svg, 'gb-lever');
      return textsOf(svg, 'gb-force').map((force) => {
        const plate = plates.find((p) => p.end === force.at) || null;
        const lever = levers.find((l) => l.at === force.end) || null;
        return { force, plate, lever };
      });
    };
    const axisLines = (svg) => linesOf(svg, 'gb-res gb-axis-line');
    const shieldOk = (svg, twoLines) => {
      const list = forceLabels(svg);
      return list.length >= 2 && list.every(({ force, plate, lever }) => plate && (!twoLines || lever)
        && plate.y0 <= force.y - force.size * 0.8 && plate.y1 >= (lever ? lever.y : force.y) + force.size * 0.24 + 1
        && plate.x0 <= force.x + 1 && plate.x1 >= force.x - 1 && plate.x1 - plate.x0 > force.size * 3); // ohne geschätzte Textbreite: im Browser wird gemessen
    };
    const offAxis = (svg) => {
      const axes = axisLines(svg);
      return axes.length >= 2 && forceLabels(svg).every(({ plate }) => plate && axes.every((l) => !(l[0] > plate.x0 && l[0] < plate.x1 && Math.max(l[1], l[3]) > plate.y0 && Math.min(l[1], l[3]) < plate.y1)));
    };
    const example = solve(anchored);
    for (const width of [724, 321]) {
      const svg = draw(example, { style: 'hatch', width }).svg;
      checks.push(check(shieldOk(svg, width > 520), `Schraffur ${width} px: Kraft und Hebel stehen auf einem Schild in Papierfarbe (keine Schraffurlinie in den Lücken der Schrift)`));
      checks.push(check(offAxis(svg), `Schraffur ${width} px: keine Kraftbeschriftung liegt quer über einer Bezugsachse (auch nicht die der Wasserfigur)`));
    }
    // Stil „Schraffur“: Randwert bzw. e_c auf einer schraffierten Fläche bekommt ein Schild, Zahlen neben der Fläche nicht
    {
      const svg = draw(solve(byId('kohaesion-gws').model), { style: 'hatch', width: 724 }).svg;
      const plates = rectsOf(svg, 'gb-plate');
      const ords = textsOf(svg, 'gb-ordinate');
      const plated = ords.filter((t) => plates.some((p) => p.end === t.at));
      checks.push(check(plated.some((t) => /^ec = /.test(t.text)) && plated.length < ords.length && svg.includes('paint-order'),
        `Schraffur: e_c im Streifen auf einem Schild (${plated.length} von ${ords.length} Zahlen), die übrigen mit Saum`));
    }
    checks.push(check(['book', 'sepia', 'accent'].every((style) => shieldOk(draw(example, { style, width: 724 }).svg, true)),
      'Lehrbuch, Sepia, Tusche: ein gemeinsames Schild für «E… = …» und «z = …» – das Schild der zweiten Zeile schneidet den Index der ersten nicht mehr ab'));
    checks.push(check(['book', 'sepia', 'accent'].every((style) => offAxis(draw(example, { style, width: 724 }).svg)),
      'Lehrbuch, Sepia, Tusche: keine Kraftbeschriftung liegt quer über einer Bezugsachse'));
    checks.push(check(STYLES_ALL.every((style) => shieldOk(draw(example, { style, width: 724, print: true }).svg, true)),
      'Druck aller Stile: ein gemeinsames Schild für «E… = …» und «z = …»'));
    checks.push(check(STYLES_ALL.every((style) => {
      const svg = draw(example, { style, width: 724 }).svg;
      const levers = textsOf(svg, 'gb-lever');
      const plates = rectsOf(svg, 'gb-plate');
      return levers.length >= 2 && levers.every((l) => !plates.some((p) => p.end === l.at));
    }), 'Hebelzeile ohne eigenes Schild (alle Stile)'));
    checks.push(check(forceLabels(draw(example, { style: 'simple', width: 724 }).svg).length >= 2 && forceLabels(draw(example, { style: 'simple', width: 724 }).svg).every(({ plate }) => plate),
      'einfache Skizze am Bildschirm: Kraftbeschriftung auf einem Schild wie in den anderen Stilen (Kanten der Druckfigur strichen sie durch)'));

    // GWS-Zeichen und Kote: nicht auf dem Anker (Zugglied, Verpresskörper), nicht auf der Beschriftung A
    const waterMark = (svg) => {
      const m = /<g class="gb-water-mark"><path d="M([-\d.]+),([-\d.]+)h10/.exec(svg);
      const label = textsOf(svg, 'gb-water-text')[0];
      if (!m || !label) return null;
      const xg = Number(m[1]) + 5;
      const yg = Number(m[2]) + 8;
      return { xg, yg, mark: { x0: xg - 6, y0: yg - 8.5, x1: xg + 6, y1: yg + 7 }, label: label.box, text: label.text };
    };
    const anchorSegment = (svg) => linesOf(svg, 'gb-anchor')[0];
    const anchorLabel = (svg) => [...textsOf(svg, 'gb-res-text'), ...textsOf(svg, 'gb-anchor-text')].find((t) => /^A = /.test(t.text) || t.text === 'Anker');
    const bad = [];
    for (const gws of [2, 1.2, 1, 0.6, 3]) {
      const solved = variant({ gws });
      for (const style of STYLES_ALL) {
        for (const width of [724, 1000, 321]) {
          const svg = draw(solved, { style, width }).svg;
          const mark = waterMark(svg);
          const seg = anchorSegment(svg);
          const label = anchorLabel(svg);
          const ok = mark && seg && label && !segmentIn(seg, mark.mark) && !segmentIn(seg, mark.label) && !overlap(mark.label, label.box) && !overlap(mark.mark, label.box)
            && !segmentIn(seg, label.box) && !(mark.yg > label.box.y0 + 1 && mark.yg < label.box.y1 - 1 && mark.xg < label.box.x1);
          if (!ok) bad.push(`GWS ${gws} ${style} ${width}`);
        }
      }
    }
    checks.push(check(bad.length === 0, `verankert, GWS −0.60 bis −3.00: GWS-Zeichen und Kote frei von Zugglied, Verpresskörper und der Beschriftung A; A nicht auf Anker oder Wasserlinie${bad.length ? ` (${bad.slice(0, 4).join('; ')})` : ''}`));
    {
      const svg = draw(variant({ gws: 2 }), { style: 'hatch', width: 724 }).svg;
      checks.push(check(textOf(svg).includes('GWS −2.00') && textOf(svg).includes('A = ') && svg.includes('gb-anchor-body'), 'verankert, GWS −2.00: Kote, Ankerkraft und Verpresskörper gezeichnet'));
    }

    // GWS am Gelände: Kote nicht in den Pfeilen der Auflast und nicht auf der Geländelinie
    const badTop = [];
    for (const gws of [0, 0.5]) {
      const solved = variant({ gws, sheetPile: { anchored: false } });
      for (const style of ['simple', 'hatch']) {
        for (const width of [724, 321]) {
          const out = draw(solved, { style, width });
          const mark = waterMark(out.svg);
          const arrows = [...out.svg.matchAll(/<g class="gb-load-arrow"><line x1="([-\d.]+)" y1="([-\d.]+)" x2="[-\d.]+" y2="([-\d.]+)"/g)].map((m) => ({ x: Number(m[1]), y0: Number(m[2]), y1: Number(m[3]) + 6 }));
          const terrain = out.frame.top;
          const ok = mark && arrows.length >= 3
            && arrows.every((a) => !(a.x > mark.label.x0 && a.x < mark.label.x1 && a.y1 > mark.label.y0 && a.y0 < mark.label.y1))
            && !(terrain > mark.label.y0 && terrain < mark.label.y1)
            && arrows.every((a) => !(a.y1 > mark.mark.y0 && Math.abs(a.x - mark.xg) < 8));
          if (!ok) badTop.push(`GWS ${gws} ${style} ${width}`);
        }
      }
    }
    checks.push(check(badTop.length === 0, `GWS ±0.00 und −0.50 mit Auflast: Kote nicht in den Lastpfeilen und nicht auf der Geländelinie, Dreieck zwischen den Pfeilen${badTop.length ? ` (${badTop.join('; ')})` : ''}`));

    // Schichtschild nicht auf dem Anker (zwei Schichten gleicher Kennwerte, Grenze bei −3.00)
    {
      const two = variant({}, [{ ...anchored.layers[0], h: 3 }, { ...anchored.layers[0], id: 1, h: 10 }]);
      const badLayer = [];
      for (const style of STYLES_ALL) {
        for (const width of [724, 1000, 321]) {
          const svg = draw(two, { style, width }).svg;
          const seg = anchorSegment(svg);
          const plates = rectsOf(svg, 'gb-plate').filter((p) => svg.startsWith('<text class="gb-t gb-in"', p.end));
          if (!(seg && plates.length >= 2 && plates.every((p) => !segmentIn(seg, p)))) badLayer.push(`${style} ${width}`);
        }
      }
      checks.push(check(badLayer.length === 0, `zwei Schichten, verankert: kein Schichtschild auf Zugglied oder Verpresskörper${badLayer.length ? ` (${badLayer.join('; ')})` : ''}`));
    }

    // T = 0: Boden der Baugrubenseite unter der Sohle bis zur massgebenden Tiefe, keine graue Leerfläche
    {
      const zero = variant({ T: 0 });
      const tGov = zero.extra.sheetPile.Tgov;
      const okSoil = ['simple', 'hatch'].every((style) => {
        const out = draw(zero, { style, width: 724 });
        const polys = polygonPoints(out.svg, style === 'simple' ? 'gb-layer' : 'gb-soil-sig');
        const left = polys.filter((poly) => Math.min(...poly.map((p) => p[0])) < out.frame.wallX - 20);
        const yNeed = out.frame.toY(zero.model.H + tGov);
        return left.some((poly) => Math.max(...poly.map((p) => p[1])) >= yNeed - 0.5 && Math.min(...poly.map((p) => p[1])) <= out.frame.toY(zero.model.H) + 0.5)
          && !out.svg.includes('gb-soil-rest') && !out.svg.includes('gb-plain');
      });
      const wet = draw(zero, { style: 'hatch', width: 724 });
      const wetLeft = polygonPoints(wet.svg, 'gb-wet').some((poly) => Math.max(...poly.map((p) => p[0])) < wet.frame.wallX + 1);
      checks.push(check(Number.isFinite(tGov) && tGov > 1 && okSoil && wetLeft, `T = 0 (T_massg = ${fixed(tGov, 2)} m): links der Wand Boden von der Sohle bis zur massgebenden Tiefe, unter der Sohle nass wie bei T > 0`));
    }

    // Einfache Skizze: keine Nahtlinie auf Höhe Wandfuss und keine senkrechte Naht darunter
    {
      const out = draw(example, { style: 'simple', width: 724 });
      const yFoot = out.frame.toY(10);
      // Kanten mit Umriss: die offenen Umrisse (gb-layer-edge) und die Flächen, die ihren Umriss selbst tragen
      const pathEdges = (svg) => [...svg.matchAll(/<path class="gb-layer-edge" d="([^"]+)"/g)].flatMap((m) => [...m[1].matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((e) => e.slice(1).map(Number)));
      const polyEdges = (svg) => [...svg.matchAll(/<polygon class="gb-layer" points="([^"]+)"/g)].flatMap((m) => {
        const pts = m[1].split(' ').map((pair) => pair.split(',').map(Number));
        return pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]]);
      });
      const edges = [...pathEdges(out.svg), ...polyEdges(out.svg)];
      const atFoot = edges.filter((e) => Math.abs(e[1] - yFoot) < 0.6 && Math.abs(e[3] - yFoot) < 0.6);
      const below = edges.filter((e) => Math.abs(e[0] - e[2]) < 0.6 && Math.min(e[1], e[3]) > yFoot - 0.6 && e[0] < out.frame.wallX + 1 && e[0] > out.frame.wallX - 30);
      checks.push(check(out.svg.includes('gb-layer-open') && edges.length >= 4 && atFoot.length === 0 && below.length === 0,
        `einfache Skizze: Umriss des Bodens ohne Naht am Wandfuss (${edges.length} Kanten, ${atFoot.length} auf Höhe Fuss, ${below.length} darunter)`));
      // eigene passive Schichten: Die Senkrechte unter dem Fuss ist dort eine echte Grenze und bleibt
      const own = clone(anchored);
      own.layers = [...own.layers, { ...own.layers[0], id: 1, side: 'passive', h: 8, gamma: 21, phi: 35 }];
      const ownOut = draw(solve(own), { style: 'simple', width: 724 });
      const ownEdges = [...pathEdges(ownOut.svg), ...polyEdges(ownOut.svg)];
      const yFootOwn = ownOut.frame.toY(10);
      checks.push(check(ownEdges.some((e) => Math.abs(e[0] - e[2]) < 0.6 && Math.min(e[1], e[3]) > yFootOwn - 0.6 && e[0] < ownOut.frame.wallX + 1), 'einfache Skizze mit eigener passiver Schicht: Grenze unter dem Wandfuss bleibt gezeichnet'));
    }

    // Kraftbeschriftung: am Pfeil (E_ah links der Achse an der Spitze), sonst eine Hinweislinie vom Pfeil zum Schild, die
    // keine andere Beschriftung kreuzt
    {
      const far = variant({ gws: 0, sheetPile: { anchored: false } });
      const svg = draw(far, { style: 'hatch', width: 724 }).svg;
      const leaders = linesOf(svg, 'gb-res gb-leader gb-force-leader');
      const labels = forceLabels(svg);
      const others = [...textsOf(svg, 'gb-ordinate'), ...textsOf(svg, 'gb-head')];
      const arrowsAt = [...svg.matchAll(/<g class="gb-res gb-resultant">(<line[^>]*>)/g)].map((m) => ['x1', 'y1', 'x2', 'y2'].map((n) => numAttr(m[1], n)));
      const near = labels.every(({ plate }) => plate && arrowsAt.some((l) => (Math.max(plate.y0 - l[1], l[1] - plate.y1) < 40 && Math.max(plate.x0 - Math.max(l[0], l[2]), Math.min(l[0], l[2]) - plate.x1) < 20)
        || leaders.some((q) => q[0] > plate.x0 && q[0] < plate.x1)));
      checks.push(check(labels.length >= 1 && arrowsAt.length >= labels.length && near && leaders.every((l) => Math.abs(l[0] - l[2]) < 0.1 && Math.abs(l[1] - l[3]) > 16
        && labels.some(({ plate }) => plate && l[0] > plate.x0 && l[0] < plate.x1 && (Math.abs(l[3] - plate.y0) < 1.5 || Math.abs(l[3] - plate.y1) < 1.5))
        && others.every((t) => !segmentIn(l, t.box))),
      `kleine Druckfigur (GWS ±0.00): jede Kraft steht an ihrem Pfeil oder hat eine Hinweislinie (${leaders.length})`));
      checks.push(check(linesOf(draw(example, { style: 'hatch', width: 724 }).svg, 'gb-res gb-leader gb-force-leader').length === 0, 'Beschriftung am Pfeil: keine Hinweislinie'));
    }

    // Spundwand mit α ≠ 0 bzw. α_p ≠ 0 (Eingabefehler): Bohle lotrecht mit gleicher Dicke, kein Keil
    {
      const free = byId('spundwand-frei').model;
      const widths = [{ alpha: 5 }, { alpha: -8 }, { alphaP: 8 }, { alpha: 5, alphaP: -6 }].map((change) => {
        const model = clone(free);
        Object.assign(model, change);
        const solved = solve(model);
        const out = draw(solved, { style: 'hatch', width: 724 });
        const pile = polygonPoints(out.svg, 'gb-pile')[0] || [];
        const xs = [...new Set(pile.map((p) => p[0]))];
        const errors = (solved.extra.sheetPile.errors || []).map((e) => e.code);
        return { n: xs.length, w: Math.max(...xs) - Math.min(...xs), errors, text: textOf(out.svg) };
      });
      checks.push(check(widths.every((item) => item.n === 2 && Math.abs(item.w - 6) < 0.11 && item.errors.includes('spAnglesNotZero') && !/α/.test(item.text)),
        `Spundwand mit α bzw. α_p ≠ 0: Bohle lotrecht, oben und unten gleich breit (${widths.map((item) => fixed(item.w, 1)).join(', ')} px), die Bemessung meldet den Winkel`));
      // andere Modi zeichnen die geneigte Wand weiter
      const earth = clone(byId('kohaesion-gws').model);
      earth.alpha = 5;
      const tilt = polygonPoints(draw(solve(earth), { width: 724 }).svg, 'gb-concrete')[0] || [];
      checks.push(check(new Set(tilt.map((p) => p[0])).size > 2 && /α = 5°/.test(textOf(draw(solve(earth), { width: 724 }).svg)), 'Modus Erddruck: geneigte Wand und α bleiben gezeichnet'));
    }

    // Handy: jede Masskette trägt ihre Zahl (die graue ohne Zahlen entfällt), die Fusszeile nennt die Krafteinheit
    {
      const out = draw(example, { style: 'hatch', width: 321 });
      const text = textOf(out.svg);
      const wide = draw(example, { style: 'hatch', width: 724 });
      checks.push(check(count(out.svg, 'class="dim-line"') === 0 && count(out.svg, 'class="dim-line-color"') === 1 && /LProfil = 10\.86 m/.test(text)
        && count(wide.svg, 'class="dim-line"') === 1 && /H = 6\.00/.test(textOf(wide.svg)) && /T = 4\.90/.test(textOf(wide.svg)),
      'Handy (321 px): nur die grüne Kette mit L_Profil · T_massg, keine graue Kette ohne Zahlen; breit beide Ketten mit Zahlen'));
      checks.push(check(/Eah = 289\.12(?! kN)/.test(text) && text.includes('Kräfte in kN/m') && !textOf(wide.svg).includes('Kräfte in kN/m') && /Eah = 289\.12 kN\/m/.test(textOf(wide.svg)),
        'Handy: Kräfte ohne Einheit an den Pfeilen, die Fusszeile nennt «Kräfte in kN/m»; breit steht die Einheit an der Kraft'));
      const en = withLanguage('en', () => textOf(draw(example, { style: 'hatch', width: 321 }).svg));
      checks.push(check(en.includes('forces in kN/m') && !GERMAN.test(en), 'Handy englisch: «forces in kN/m»'));
      const footFits = [240, 280, 321].every((width) => {
        const o = draw(example, { style: 'hatch', width });
        const foot = textsOf(o.svg, 'gb-foot')[0];
        return foot && foot.box.x0 >= 0;
      });
      checks.push(check(footFits, 'Fusszeile passt auch bei 240 px ins Bild'));
    }

    // Kleinigkeiten: e_ph ohne Fläche wird nicht beschriftet; sehr kurze Wand trägt L_Profil an der grünen Kette;
    // β steht nicht auf dem Erdkamm
    {
      const slope = clone(anchored);
      slope.beta = 10;
      const out = draw(solve(slope), { style: 'hatch', width: 724 });
      const label = textsOf(out.svg, 'gb-angle-text')[0];
      const comb = /<path class="gb-terrain gb-comb" d="M([-\d.]+),/.exec(out.svg);
      checks.push(check(label && comb && Number(comb[1]) > label.box.x1 - label.size, `geneigtes Gelände: Erdkamm beginnt hinter «${label ? label.text : '–'}»`));
      const low = clone(byId('spundwand-frei').model);
      Object.assign(low, { H: 0.3, T: 4 });
      const lowSolved = solve(low);
      const lowOut = draw(lowSolved, { style: 'hatch', width: 724 });
      const hasGov = Number.isFinite(lowSolved.extra.sheetPile.Tgov) && lowOut.svg.includes('gb-sheet-result');
      checks.push(check(!hasGov || /LProfil = /.test(textOf(lowOut.svg)), `sehr niedrige Wand (H = 0.30 m): L_Profil steht an der grünen Kette${hasGov ? '' : ' (hier ohne Bemessungswert)'}`));
    }
    groups.push({ title: 'Skizze: Spundwand – Sichtprüfung der Hauptskizze (Schilder, GWS-Zeichen, Anker, T = 0, lotrechte Bohle, Handy)', checks });
  }

  // ---------------------------------------------------------------- freie Höhe auf grossen Bildschirmen (10.12.2026)
  {
    const checks = [];
    // Erddruck mit zwei Schichten: bei 1600 px Breite begrenzt die Höhe (Stützmauer und Spundwand füllen eher die Breite)
    const ex = EXAMPLES.find((e) => e.id === 'start');
    const solved = solve(ex.model);
    const base = draw(solved, { width: 1600 });
    const same = draw(solved, { width: 1600, height: undefined });
    const small = draw(solved, { width: 1600, height: 400 });
    const mid = draw(solved, { width: 1600, height: 700 });
    const tall = draw(solved, { width: 1600, height: 900 });
    const print = draw(solved, { width: 700, print: true });
    const printTall = draw(solved, { width: 700, print: true, height: 1000 });
    checks.push(check(same.svg === base.svg && small.svg === base.svg, 'ohne oder mit wenig freier Höhe (≤ 500 px) genau wie bisher'));
    checks.push(check(tall.frame.height > base.frame.height * 1.3 && !BAD.test(tall.svg) && count(tall.svg, '<g') === count(tall.svg, '</g>'),
      `900 px frei: Skizze höher (${base.frame.height} → ${tall.frame.height} px), gültiges SVG`));
    // app.js gibt bei zu hohem Bild um den Überstand weniger Höhe vor: Das Bild muss dann auch niedriger werden
    checks.push(check(base.frame.height < mid.frame.height && mid.frame.height < tall.frame.height,
      `weniger freie Höhe, niedrigeres Bild (${base.frame.height} < ${mid.frame.height} < ${tall.frame.height} px)`));
    checks.push(check(printTall.svg === print.svg, 'Druck: freie Höhe ohne Wirkung'));
    groups.push({ title: 'Skizze: freie Fensterhöhe (view.height) auf grossen Bildschirmen', checks });
  }

  // Prüfrunde 10.12.2026 (Erddruck F1): α_p ≠ 0 bei kleiner Einbindung – keine Stelle für die Beschriftung im Bild,
  // vorher „Reduce of empty array“ und Notbild. Jetzt fehlt höchstens die Beschriftung α_p.
  {
    const checks = [];
    const start = EXAMPLES.find((e) => e.id === 'start');
    const fails = [];
    for (const T of [0, 0.1, 0.2, 0.3, 0.5]) {
      for (const alphaP of [-10, 10]) {
        for (const width of [700, 1400]) {
          try {
            const { svg } = draw(solve({ ...clone(start.model), T, alphaP }), { width });
            if (!svg.includes('<svg') || /NaN/.test(svg)) fails.push(`T ${T}, α_p ${alphaP}, ${width} px: kein Bild`);
          } catch (error) {
            fails.push(`T ${T}, α_p ${alphaP}, ${width} px: ${error.message}`);
          }
        }
      }
    }
    checks.push(check(!fails.length, `Erddruck mit α_p = ±10° und T = 0 … 0.5 m: Skizze ohne Absturz${fails.length ? ` – ${fails.slice(0, 3).join('; ')}` : ''}`));
    const minimal = solve({ ...clone(start.model), mode: 'earth', H: 4, T: 0, q: 10, alphaP: -10, passiveFromActive: true });
    let ok = false;
    try { ok = draw(minimal).svg.includes('<svg'); } catch { ok = false; }
    checks.push(check(ok, 'Minimalfall des Prüfberichts (H 4, T 0, α_p −10°) zeichnet'));
    groups.push({ title: 'Skizze: α_p bei kleiner Einbindung (Prüfrunde 5)', checks });
  }

  // Abnahme 20.12.2026: Beschriftungen, die am Handy abgeschnitten waren, am falschen Ort standen oder die falsche Kraft nannten
  {
    const checks = [];
    const texts = (svg, cls) => [...svg.matchAll(new RegExp(`<text class="[^"]*\\b${cls}\\b[^"]*"([^>]*)>(.*?)</text>`, 'g'))].map((m) => {
      const at = (key) => Number((m[1].match(new RegExp(`(?:^| )${key}="([-0-9.]+)"`)) || [])[1]);
      return { x: at('x'), y: at('y'), size: at('font-size') || 12, end: /text-anchor="end"/.test(m[1]), text: m[2].replace(/<[^>]*>/g, '') };
    });
    const start = byId('start').model;
    // Mauer ohne Ferse: Die Last ist nur ein Streifen am rechten Bildrand, ihre Beschriftung muss ganz im Bild stehen
    const wallBase = clone(byId('stuetzmauer').model);
    const heavy = solve({ ...wallBase, H: 1.1, q: 45, gws: null, wall: { ...wallBase.wall, hW: 110, bWtop: 45, bW: 130, bL: 0, bR: 0, hFL: 30, hFM: 30, hFR: 30, crown: 20 } });
    for (const width of [270, 322]) {
      const { svg } = draw(heavy, { width });
      const q = texts(svg, 'gb-load-text').find((t) => t.text.startsWith('q'));
      checks.push(check(q && q.x >= 0 && q.x + q.text.length * q.size * 0.48 <= width, `Mauer ohne Ferse, ${width} px: „${q && q.text}“ steht ganz im Bild (x = ${q && q.x})`));
    }
    // gestapelt: Die Kraft steht in der Druckfigur, nie oben im Schnitt
    const low = [];
    for (const [H, T, q, gws] of [[16, 3.5, 60, 1.5], [18, 4, 75, 2], [14, 4, 60, 3], [12, 3, 80, 1]]) {
      const { svg, frame } = draw(solve({ ...clone(byId('spundwand-anker').model), H, T, q, gws }), { width: 322 });
      const base = Math.min(...polygonPoints(svg, 'gb-area').flat().map((p) => p[1]));
      const force = texts(svg, 'gb-force');
      if (!frame.stacked || force.length < 2 || !force.every((t) => t.y > base - 20)) low.push(`H ${H}: ${force.map((t) => `${t.text}@${t.y}`).join(' ')} (Figur ab ${base})`);
    }
    checks.push(check(!low.length, `Spundwand gestapelt: Kräfte stehen in der Druckfigur${low.length ? ` – ${low.join('; ')}` : ''}`));
    // Ruhedruck: gezeichnet ist die waagrechte Bodenkraft E_0h (E_0 heisst im Lösungsweg die Resultierende mit Wasser)
    const rest = { ...clone(byId('ruhedruck').model), gws: 1 };
    const restSvg = draw(solve(rest)).svg;
    checks.push(check(texts(restSvg, 'gb-force').some((t) => t.text.startsWith('E0h')) && !texts(restSvg, 'gb-force').some((t) => /^E0 /.test(t.text)), 'Ruhedruck: Pfeil heisst E_0h'));
    const tilted = draw(solve({ ...rest, alpha: 10, beta: 8 })).svg;
    checks.push(check(tilted === restSvg || texts(tilted, 'gb-angle-text').length === 0, 'Ruhedruck: ausgeblendete Werte α und β werden nicht gezeichnet'));
    // Beiwert einer Schicht nicht definiert: keine Gesamtkraft, die nur die übrigen Schichten zählt
    const undef = solve({ ...clone(start), beta: 28, layers: clone(start).layers.map((l, i) => (i === 0 ? { ...l, phi: 22 } : l)) });
    checks.push(check(undef.ep.errors.some((e) => e.code === 'epKUndefined') && !texts(draw(undef).svg, 'gb-force').some((t) => t.text.startsWith('Eah'))
      && texts(draw(solve(start)).svg, 'gb-force').some((t) => t.text.startsWith('Eah')), 'K_ah einer Schicht nicht definiert: kein Pfeil E_ah'));
    // Stützmauer mit fallendem Gelände: β und das GWS-Zeichen übereinander
    const wallDown = { ...clone(wallBase), H: 8.5, q: 15, wall: { ...clone(wallBase).wall, hW: 850, bWtop: 25, bW: 25, bL: 380, bR: 60, hFL: 40, hFM: 100, hFR: 60 } };
    const over = [];
    for (const gws of [1.5, 1.8, 2.1, 2.5]) {
      const { svg } = draw(solve({ ...wallDown, beta: -14, gws }), { width: 322 });
      const b = texts(svg, 'gb-angle-text')[0];
      const w = texts(svg, 'gb-water-text')[0];
      if (!b || !w || (Math.abs(b.y - w.y) < b.size && b.x + 40 > w.x - 14)) over.push(`GWS ${gws}: β y ${b && b.y}, GWS y ${w && w.y}`);
    }
    checks.push(check(!over.length, `Stützmauer, β < 0: β-Beschriftung und GWS-Zeichen getrennt${over.length ? ` – ${over.join('; ')}` : ''}`));
    // ungültige Höhe: kein erfundenes Mass „H = 1.00“, keine Kote −1.00
    for (const value of [-5, 0, NaN]) {
      const raw = { ...clone(start), H: value };
      const words = textOf(drawFigure(raw, null, {}, { width: 700, decimals: 2, pressure: 'normal', colorOf: () => 1 }).svg);
      checks.push(check(words.includes('H = –') && !/H = 1\.00|−1\.00/.test(words), `H = ${value}: Bild ohne erfundene Höhe`));
      // auch das Gesamtmass H + T und T der Stützmauer folgen aus H (Änderungsprüfung 20.12.2026: „3.50“ und „T = 4.00“)
      const total = { ...clone(start), H: value, T: 2.5 };
      const sum = textOf(drawFigure(total, null, {}, { width: 1200, decimals: 2, pressure: 'normal', colorOf: () => 1 }).svg);
      checks.push(check(sum.includes('T = 2.50') && !sum.includes('3.50'), `H = ${value}: kein Gesamtmass aus der Ersatzhöhe`));
      if (Number.isNaN(value)) continue; // solve() kopiert über JSON: NaN würde zur Vorgabe
      const wall = { ...clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model), H: value };
      const sizes = textOf(draw({ ...solve(wall), ep: null }, { width: 1200 }).svg);
      checks.push(check(sizes.includes('H = –') && sizes.includes('T = –') && !/T = \d/.test(sizes), `Stützmauer, H = ${value}: T ohne erfundenen Wert`));
    }
    // Hohe verankerte Spundwand im schmalen Schnitt (Handy 320 px, Schrift 150 %): Ankerkraft und GWS ganz im Bild
    {
      const m = { ...clone(EXAMPLES.find((e) => e.id === 'spundwand-anker').model), H: 15, T: 3, gws: 14.4 };
      m.sheetPile.u = 0.5; // mit Überstand rückt der Schnitt nach rechts
      const cut = [];
      for (const width of [264, 276, 331]) {
        const { svg } = draw(solve(m), { width });
        for (const t of [...texts(svg, 'gb-res-text'), ...texts(svg, 'gb-water-text')]) {
          const w = 0.54 * t.size * t.text.length;
          if (/^(A|GWS)/.test(t.text) && (t.end ? t.x : t.x + w) > width + 1) cut.push(`${t.text} bei ${width}`);
        }
      }
      checks.push(check(!cut.length, `Hohe Spundwand am Handy: Ankerkraft und GWS im Bild${cut.length ? `, nicht ${cut.join('; ')}` : ''}`));
    }
    // Wand zur Luftseite geneigt und fallendes Gelände: α und β lagen am Handy aufeinander
    {
      const near = [];
      for (const a of [-5, -10, -15, -20]) for (const b of [-5, -10, -15, -20]) for (const width of [276, 331, 700]) {
        const { svg } = draw(solve({ ...clone(EXAMPLES.find((e) => e.id === 'passiv').model), alpha: a, beta: b }), { width });
        const [p, r] = ['α', 'β'].map((name) => texts(svg, 'gb-angle-text').find((t) => t.text.startsWith(name)));
        if (!p || !r || (Math.abs(p.y - r.y) < p.size && p.x < r.x + 0.56 * r.size * r.text.length && r.x < p.x + 0.56 * p.size * p.text.length)) near.push(`α ${a}, β ${b}, ${width}: ${p && p.y} / ${r && r.y}`);
      }
      checks.push(check(!near.length, `Beschriftungen von α und β getrennt${near.length ? ` – ${near.slice(0, 4).join('; ')}` : ''}`));
    }
    // Wasser auf der Höhe des Fundaments und kurze Ferse: Kote des GWS ganz im Bild (war rechts abgeschnitten)
    for (const [name, change] of [['GWS −4.40', (m) => { m.gws = 4.4; }], ['Ferse 15 cm', (m) => { m.gws = 0.5; m.wall.bR = 0.15; }]]) {
      for (const width of [276, 331, 700]) {
        const m = clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model);
        change(m);
        const { svg } = draw(solve(m), { width });
        const t = texts(svg, 'gb-water-text')[0];
        const full = Number((svg.match(/viewBox="0 0 ([\d.]+)/) || [])[1]) || width;
        const x1 = t ? (t.end ? t.x : t.x + 0.56 * t.size * t.text.length) : NaN;
        checks.push(check(t && x1 <= full + 0.5, `Stützmauer, ${name}, Breite ${width}: Kote des GWS im Bild (${t && x1.toFixed(0)} von ${full})`));
      }
    }
    // Kote des GWS breiter als der Schnitt (Änderungsprüfung 20.12.2026): Sie wich nach rechts unten aus und lag dort auf
    // „α = 3°“ bzw. auf der Schichtgrenze darunter. Sie darf keinen anderen Text und keine Schichtgrenze berühren
    const allTexts = (svg) => [...svg.matchAll(/<text([^>]*)>(.*?)<\/text>/g)].map((m) => {
      const at = (key) => Number((m[1].match(new RegExp(`(?:^| )${key}="([-0-9.]+)"`)) || [])[1]);
      const size = at('font-size') || 12;
      const text = m[2].replace(/<[^>]*>/g, '').replace(/​/g, '');
      const w = 0.5 * size * text.length;
      const anchor = (m[1].match(/text-anchor="(\w+)"/) || [])[1] || 'start';
      const x0 = anchor === 'end' ? at('x') - w : anchor === 'middle' ? at('x') - w / 2 : at('x');
      return { cls: (m[1].match(/class="([^"]*)"/) || [])[1] || '', text, x0, x1: x0 + w, y0: at('y') - 0.72 * size, y1: at('y') + 0.12 * size };
    }).filter((t) => t.text.trim() && Number.isFinite(t.x0) && Number.isFinite(t.y0));
    const hits = (p, q) => p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;
    const narrowCases = [
      ['wandneigung-gelaende, α 3°, β 5°, GWS 0.6', (m) => { m.alpha = 3; m.beta = 5; m.gws = 0.6; }, 'wandneigung-gelaende'],
      ['Ruhedruck, GWS 1.0', (m) => { m.gws = 1; }, 'ruhedruck'],
    ];
    for (const [name, change, id] of narrowCases) {
      const m = clone(byId(id).model);
      change(m);
      const solved = solve(m);
      let z = 0;
      const levels = activeLayers(solved.model).map((layer) => (z += layer.h)).filter((v) => v < solved.model.H + (solved.model.T || 0) - 1e-6);
      for (const code of ['de', 'en']) {
        withLanguage(code, () => {
          for (const style of FIGURE_STYLES) {
            for (const width of [276, 322, 331]) {
              const { svg, frame } = draw(solved, { width, style });
              const all = allTexts(svg);
              const water = all.find((t) => /gb-water-text/.test(t.cls));
              if (!water) { checks.push(check(false, `${name}, ${code}, ${style}, ${width} px: Kote des GWS fehlt`)); continue; }
              const touched = all.filter((t) => t !== water && hits(water, t)).map((t) => t.text);
              const line = levels.map((v) => frame.toY(v)).find((yl) => yl > water.y0 + 0.5 && yl < water.y1 - 0.5);
              checks.push(check(!touched.length && line === undefined,
                `${name}, ${code}, ${style}, ${width} px: Kote „${water.text}“ frei${touched.length ? ` (berührt „${touched[0]}“)` : ''}${line !== undefined ? ` (Schichtgrenze bei y = ${line.toFixed(1)})` : ''}`));
            }
          }
        });
      }
    }
    groups.push({ title: 'Skizze: Abnahme 20.12.2026 (Beschriftung am Rand, gestapelt, Ruhedruck)', checks });
  }

  return groups;
}
